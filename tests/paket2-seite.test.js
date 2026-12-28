// Paket 2 (08.12.2026), Seite EDSF: Zeitstrahl «Prognose nächste 6 h» und Verlauf am Platz, beide im Wetter-Panel.
// Einbindung (HTML, Aufrufe), Daten aus dem einen Open-Meteo-Abruf (23 Felder), Start aus dem Speicher, Minutentakt, Bänder
// Thermik (briefing.thermik), DABS (gleich aiDabsAmpel des KI-Fensters) und ED-R 132 (gleich aiHeuberg), Tipp-Verhalten,
// Fehler in einem Band oder im Zeitstrahl lassen die Ampel stehen, Verlauf aus data/gauge_verlauf.json plus Stand der Station,
// Notschalter P2.an. Das ganze Hauptskript läuft mit gestelltem DOM, gestellter Uhr, localStorage und Netz (Aufbau wie
// tests/paket1-seite.test.js, Export interner Funktionen über window.__t nur im ausgewerteten Text). Die Daten sind
// eingefroren (tests/fixtures/paket2/: echte Open-Meteo-Antwort, dabs.json und ai_status.json vom 08.12.2026, erzeugter
// Verlauf; Station wie in paket1-seite.test.js), nie data/*.json oder gauge-data.txt. Die Tests setzen keine «Jetzt»-Zeile voraus.
// Nachtrag 09.12.2026 (Plan «Zeile Tag»): Zeile «Tag» mit Flächen und Textfeldern statt Strichen (Zeiten wie die Sonnenzeile),
// «jetzt» als Zeile über «Tag» und als Strich in jeder Spur; die Legende nennt weiter immer Sonnenuntergang und Ende (Entscheid
// Hubert 09.12.2026).
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
function cut(from, to) {
  const a = SRC.indexOf(from);
  if (a < 0 || SRC.indexOf(from, a + 1) >= 0) throw new Error('Anker in index.html fehlt oder ist nicht eindeutig: ' + from);
  const b = SRC.indexOf(to, a);
  if (b < 0) throw new Error('Endanker in index.html fehlt: ' + to);
  return SRC.slice(a, b);
}
const datei = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const clone = (o) => JSON.parse(JSON.stringify(o));
const MIN = 60000, ROT = '#ef4444', GRUEN = '#10b981';
const NOW = Date.parse('2026-12-08T13:40:00Z');                 // 14:40 in Hütten
const tick = async (n) => { for (let i = 0; i < (n || 30); i++) await new Promise((r) => setImmediate(r)); };
function mkStore(init) {
  const m = new Map(Object.entries(init || {}));
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
const eintrag = (t, d) => JSON.stringify({ v: 1, t, d });

/* ── Daten: eingefroren ── */
const FIX = (p) => JSON.parse(datei('tests/fixtures/' + p));
const OM = FIX('paket2/open_meteo_48h.json');
const AI = FIX('paket2/ai_status.json');
const DABS = FIX('paket2/dabs.json');
const VERLAUF = FIX('paket2/gauge_verlauf.json');
const CAM = FIX('paket1/cam-status.json');
// Station: Datei vom 08.12.2026, 13:30 UTC (SensorContactLost «1»); für den Normalbetrieb dieselbe Datei mit Werten
// (20 km/h aus 212°, Böe 30 km/h, -0,5 °C, Taupunkt -1,4 °C), wie in tests/paket1-seite.test.js
const GAUGE_AUSFALL = FIX('gauge_sensorausfall_2026-12-08.json');
const GAUGE_OK = Object.assign(clone(GAUGE_AUSFALL), { SensorContactLost: '0', temp: '-0,5', hum: '93', dew: '-1,4', wspeed: '20', wgust: '30',
  wlatest: '18', bearing: '205', avgbearing: '212' });
const OM_FELDER = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'precipitation_probability', 'precipitation', 'cloud_cover', 'cape',
  'weather_code', 'temperature_2m', 'dew_point_2m', 'temperature_850hPa', 'temperature_700hPa', 'temperature_500hPa',
  'geopotential_height_850hPa', 'geopotential_height_700hPa', 'geopotential_height_500hPa',
  'visibility', 'cloud_cover_low', 'freezing_level_height', 'wind_speed_850hPa', 'wind_direction_850hPa', 'wind_speed_700hPa', 'wind_direction_700hPa'];
function netzVon(over) {
  over = over || {};
  const liste = [['gauge-data.txt?t=', 'gauge', GAUGE_OK], ['https://api.open-meteo.com/', 'om', OM], ['data/cam-status.json?t=', 'cam', CAM],
    ['data/ai_status.json?t=', 'ai', AI], ['data/dabs.json?t=', 'dabs', DABS], ['data/gauge_verlauf.json?t=', 'verlauf', VERLAUF]];
  return (url) => {
    for (const [vor, name, wert] of liste) if (url.startsWith(vor)) return Object.prototype.hasOwnProperty.call(over, name) ? over[name] : wert;
    return null;
  };
}
function spaeter() { let ja; const p = new Promise((r) => { ja = r; }); return { p, ja }; }

/* ── Hauptskript mit gestelltem DOM ── */
const MAIN_RAW = cut('  (function () {\n    /* ── Dropdown Menü', '\n  // ===== OGN Fluganalyse');
const ENDE = MAIN_RAW.lastIndexOf('  })();');
const EXPORT = '    window.__t = { renderBriefing: renderBriefing, briefing: function () { return briefing; }, ai: function () { return ai; },' +
  ' loadAi: loadAi, aiDabs: aiDabs, aiDabsAmpel: aiDabsAmpel, aiHwMarke: aiHwMarke, aiHeuberg: aiHeuberg, AI_GREY: AI_GREY,' +
  ' AI_LAGE: AI_LAGE, AI_ZIEL: AI_ZIEL, p2Morgen: p2Morgen, p2Tag: p2Tag };\n';
const MAIN = MAIN_RAW.slice(0, ENDE) + EXPORT + MAIN_RAW.slice(ENDE);
const ZIEL_TOP = { 'ai-ziel-dabs': 640, 'ai-ziel-hb': 900 };   // Lage der Abschnitte im KI-Fenster (Rumpf oben bei 100)

function seite(o) {
  o = o || {};
  const ids = {}, klassen = {};
  for (const m of SRC.slice(0, SRC.indexOf('<script>')).matchAll(/<([a-z0-9]+)\b([^>]*?)\bid="([^"]+)"([^>]*)>/g)) {
    ids[m[3]] = m[1];
    const c = /\bclass="([^"]*)"/.exec(m[2] + ' ' + m[4]);
    klassen[m[3]] = c ? c[1] : '';
  }
  const els = {}, log = [];
  function mkEl(id, tag, cls) {
    const attrs = {}, set = new Set(String(cls || '').split(/\s+/).filter(Boolean)), lst = {};
    let html = '';
    const el = {
      id, nodeType: 1, tagName: String(tag || 'div').toUpperCase(), textContent: '', title: '', dataset: {}, style: { setProperty() {} },
      scrollTop: 0, top: 0, parentNode: null, listeners: lst, schreib: 0,       // schreib: Zahl der Schreibvorgänge auf innerHTML
      get className() { return [...set].join(' '); },
      set className(v) { set.clear(); String(v).split(/\s+/).filter(Boolean).forEach((x) => set.add(x)); },
      get innerHTML() { return html; }, set innerHTML(v) { html = String(v); el.schreib++; },
      classList: {
        add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)), contains: (c) => set.has(c),
        toggle: (c, f) => { const on = f === undefined ? !set.has(c) : !!f; if (on) set.add(c); else set.delete(c); return on; }
      },
      setAttribute: (n, v) => { attrs[n] = String(v); }, getAttribute: (n) => (n in attrs ? attrs[n] : null), removeAttribute: (n) => { delete attrs[n]; },
      addEventListener: (ev, f) => { (lst[ev] = lst[ev] || []).push(f); },
      appendChild() {}, focus() {}, closest: () => null, scrollIntoView: () => { log.push('scrollIntoView ' + id); },
      getBoundingClientRect: () => ({ top: el.top }),
      querySelector: (sel) => (id === 'ai-modal' && sel === '.brf-modal-body' ? rumpf : mkEl(null)), querySelectorAll: () => []
    };
    return el;
  }
  const rumpf = mkEl(null, 'div', 'brf-modal-body');            // Rumpf des KI-Fensters (ohne id)
  rumpf.top = 100;
  function getElementById(id) {
    if (Object.prototype.hasOwnProperty.call(ids, id)) {
      if (!els[id]) {
        els[id] = mkEl(id, ids[id], klassen[id]);
        if (id === 'ai-modal-content') els[id].parentNode = rumpf;
      }
      return els[id];
    }
    const inhalt = els['ai-modal-content'];                       // Abschnitte im KI-Fenster, nur wenn gezeichnet
    if (inhalt && inhalt.innerHTML.includes(' id="' + id + '"')) {
      const z = mkEl(id, 'div', 'ai-sub-head');
      z.parentNode = inhalt;
      z.top = ZIEL_TOP[id] || 0;
      return z;
    }
    return null;
  }
  const listeners = {};
  const document = {
    hidden: false, readyState: 'complete', head: mkEl(null), body: mkEl(null), documentElement: mkEl(null), getElementById,
    querySelectorAll: () => [], querySelector: () => null, getElementsByClassName: () => [],
    addEventListener: (ev, f) => { listeners[ev] = f; }, createElement: () => mkEl(null)
  };
  const clock = { now: o.now || NOW };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  const fetched = [], errors = [], intervals = [], netz = { f: o.netz || netzVon() };
  const console = { warn: (...a) => errors.push('warn ' + a.join(' ')), error: (...a) => errors.push('error ' + a.join(' ')), log() {} };
  const fetch = (url) => {
    fetched.push(url);
    const antwort = (v) => {
      if (v === 'haengt') return new Promise(() => {});
      if (v === null || v === undefined) return Promise.reject(new Error('kein Netz: ' + url));
      if (v.__status) return Promise.resolve({ ok: false, status: v.__status, json: () => Promise.reject(new Error('kein JSON')), text: () => Promise.resolve('') });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(clone(v)), text: () => Promise.resolve(JSON.stringify(v)) });
    };
    const v = netz.f(url);
    return v instanceof Promise ? v.then(antwort) : antwort(v);
  };
  const window = { console, matchMedia: () => ({ matches: false }), open() {}, addEventListener() {} };
  const store = o.store || mkStore();
  const env = {
    window, document, fetch, console, Date: FakeDate, localStorage: store,
    setInterval: (f, ms) => { intervals.push({ f, ms }); return intervals.length; }, setTimeout: () => 0, clearTimeout() {},
    IntersectionObserver: class { observe() {} }, requestAnimationFrame: () => 0, Image: class {}, Blob: class {}, URL: { createObjectURL: () => 'blob:x' }
  };
  new Function(...Object.keys(env), 'with (window) {\n' + (o.main || MAIN) + '\n}')(...Object.values(env));
  return { window, document, els, el: getElementById, rumpf, fetched, errors, store, clock, intervals, listeners, log, netz, t: window.__t,
    zeit: () => getElementById('p2-zeit'), bar: () => getElementById('briefing-bar').innerHTML,
    takt: (ms) => intervals.find((x) => x.ms === (ms || 60000)).f() };
}

/* ── Zerlegen des Zeitstrahls (wie im Kerntest) ── */
// Strich «jetzt» (seit 09.12.2026): letztes Kind jeder Spur, nur in der Ansicht nächste 6 h
const NOW_RE = '<div class="p2-now" style="left:([0-9.]+)%"></div>';
const BAND = new RegExp('(?:<button type="button" class="p2-l"(?: data-p2-ziel="([a-z]+)")?>(.*?)</button>|<div class="p2-l">(.*?)</div>)' +
  '<div class="p2-spur"(?: data-p2-ziel="([a-z]+)")?>((?:<div class="p2-balken(?: p2-th)?" style="left:[0-9.]+%;width:[0-9.]+%"></div>)*)' +
  '(?:<span class="p2-hin">([^<]*)</span>)?(?:' + NOW_RE + ')?</div>', 'g');
// Zeile «Tag»: Zeile .p2-jz (leer oder «jetzt HH:MM»), dann Beschriftung und Spur p2-tag (role und aria-label nur mit
// Sonnenzeiten) mit Flächen, Textfeldern und als letztem Kind dem Strich «jetzt»
const FL_RE = /<div class="p2-fl p2-(hell|daemm|nfl)" style="left:([0-9.]+)%;width:([0-9.]+)%"><\/div>/g;
const TX_RE = new RegExp('<div class="p2-tx p2-(t[tn])( p2-re)?" style="left:([0-9.]+)%;width:([0-9.]+)%"><span class="p2-ft p2-lang"><span>([^<]*)</span>' +
  '</span><span class="p2-ft p2-kurz"><span>([^<]*)</span></span></div>', 'g');
const TAG = new RegExp('<div class="p2-jz">(?:<span class="p2-jm" style="left:([0-9.]+)%">jetzt ([0-9]{2}:[0-9]{2})</span>)?</div>' +
  '<div class="p2-l">Tag</div><div class="p2-spur p2-tag"(?: role="img" aria-label="([^"]*)")?>((?:' + FL_RE.source + ')*(?:' +
  TX_RE.source + ')*(?:' + NOW_RE + ')?)</div>');
function zerlege(html) {
  const k = /^<button type="button" class="p2-kopf" aria-expanded="(true|false)"><span>(.*?)<\/span><span class="p2-auf">(.*?)<\/span><\/button><div class="p2-raster( p2-alt)?">/.exec(html);
  assert.ok(k, 'Kopf: ' + html.slice(0, 300));
  const r = { offen: k[1] === 'true', kopf: k[2], auf: k[3], alt: !!k[4], labels: [], zeilen: {}, tag: null, jetzt: null, aria: null, now: null,
    flaechen: [], felder: [], baender: [], weiter: null, leg: [] };
  for (const m of html.matchAll(/<div class="p2-l">([^<]*)<\/div>((?:<div class="p2-z[^"]*"(?: style="color:#[0-9a-f]{6}")?>[^<]*<\/div>){6})/g)) {
    r.labels.push(m[1]);
    r.zeilen[m[1]] = [...m[2].matchAll(/<div class="p2-z([^"]*)"(?: style="color:(#[0-9a-f]{6})")?>([^<]*)<\/div>/g)]
      .map((c) => ({ cls: c[1].trim(), farbe: c[2] || null, text: c[3] }));
  }
  assert.equal(html.split('<div class="p2-jz">').length - 1, 1, 'Zeile «jetzt» genau einmal');
  const tag = TAG.exec(html);
  assert.ok(tag, 'Zeile «Tag» fehlt');
  Object.assign(r, { tag: tag[4], jetzt: tag[1] === undefined ? null : { l: tag[1], hm: tag[2] }, aria: tag[3] === undefined ? null : tag[3],
    now: tag[14] === undefined ? null : tag[14],
    flaechen: [...tag[4].matchAll(FL_RE)].map((m) => ({ art: m[1], l: m[2], w: m[3] })),
    felder: [...tag[4].matchAll(TX_RE)].map((m) => ({ cls: m[1], re: !!m[2], l: m[3], w: m[4], lang: m[5], kurz: m[6] })) });
  for (const m of html.slice(tag.index + tag[0].length).matchAll(BAND)) {
    const label = m[2] !== undefined ? m[2] : m[3];
    r.baender.push({ titel: label.replace(/<[^>]*>/g, ''), label, ziel: m[1] || null, spurZiel: m[4] || null,
      balken: [...m[5].matchAll(/<div class="p2-balken( p2-th)?" style="left:([0-9.]+)%;width:([0-9.]+)%"><\/div>/g)]
        .map((b) => ({ th: !!b[1], l: b[2], w: b[3] })),
      hin: m[6] === undefined ? null : m[6], now: m[7] === undefined ? null : m[7] });
  }
  const w = [...html.matchAll(/<button type="button" class="p2-weiter" data-p2-ab="([^"]*)">([^<]*)<\/button>/g)];
  assert.equal(w.length, 1, 'genau ein Umschalter der Ansicht');
  r.weiter = { ab: w[0][1], text: w[0][2] };
  r.leg = [...html.matchAll(/<div class="p2-leg">(.*?)<\/div>/g)].map((m) => m[1]);
  return r;
}
// Legende seit 09.12.2026 kurz, mit Link zu Open-Meteo, ohne Zahlen und Höhen (Wortlaut im Kerntest)
const LINK_OM = '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>';
const LEG = 'Prognose von ' + LINK_OM + ' für den Platz, keine Messung. Gelber Balken: Luftraum aktiv gemeldet, antippen für ' +
  'Einzelheiten. Ersetzt keine Flugplanung.';
const LEG_TH = LEG.replace('Ersetzt keine', 'Blauer Balken: Thermik erwartet. Ersetzt keine');
const strahl = (s) => zerlege(s.zeit().innerHTML);
const band = (s, titel) => strahl(s).baender.find((b) => b.titel === titel);
const texte = (z, l) => z.zeilen[l].map((c) => c.text);
function achse(now) { const t0 = Math.floor((now + 1800000) / 3600000) * 3600000; return { a: t0 - 1800000, b: t0 + 19800000 }; }
const lage = (t, now) => { const A = achse(now); return ((t - A.a) / (A.b - A.a) * 100).toFixed(1); };
// Breite zwischen zwei auf 0,1 % gerundeten Kanten (wie die Flächen und Textfelder der Zeile «Tag»)
const breite = (von, bis) => ((Math.round(bis * 10) - Math.round(von * 10)) / 10).toFixed(1);

/* ════════ Einbindung ════════ */
test('Einbindung: #p2-zeit nur im Wetter-Panel (Wunsch 08.12.2026), nach der Karte Verlauf, direkt vor #thermik-card (die Karte ' +
  'mit den 12 h von Open-Meteo entfiel am 09.12.2026); Startbildschirm wie vor Paket 2; kein Knopf im Kopf', () => {
  assert.equal(SRC.split('id="p2-zeit"').length - 1, 1);
  const perf = SRC.indexOf('<details class="perf-box"'), panel = SRC.indexOf('<div class="wx-panel" id="wx-panel">');
  const box = SRC.indexOf('<div id="p2-zeit"'), vl = SRC.indexOf('<div class="wx-card" id="p2-verlauf-card"');
  const th = SRC.indexOf('<div class="wx-card" id="thermik-card"');
  assert.ok(perf > 0 && panel > perf && vl > panel && box > vl && th > box, 'Reihenfolge Rechner, Wetter-Panel, Verlauf, Zeitstrahl, Thermik');
  assert.ok(SRC.includes('  </details>\n\n  <div class="wx-panel" id="wx-panel">'), 'zwischen Rechner und Wetter-Panel nichts mehr');
  assert.ok(SRC.includes('    <div class="wx-card" id="p2-verlauf-card" style="display:none;">\n' +
    '      <div class="wx-card-title" id="p2-verlauf-titel">Verlauf am Platz – letzte 3 h</div>\n      <div id="p2-verlauf"></div>\n' +
    '    </div>\n\n    <!-- Paket 2: Zeitstrahl «Prognose nächste 6 h» (Open-Meteo, Tagesgrenzen, DABS, ED-R 132, Thermik), nur hier im\n' +
    '         Wetter-Panel (Wunsch 08.12.2026); Antippen klappt auf, ein Band springt zu den Einzelheiten, der Knopf unter dem\n' +
    '         Raster schaltet auf die Stunden 6 bis 12. Die Karte mit den 12 h von Open-Meteo entfiel am 09.12.2026.\n' +
    '         Gezeichnet von p2Zeigen (aus renderBriefing). -->\n' +
    '    <div id="p2-zeit" style="display:none;"></div>\n\n    <div class="wx-card" id="thermik-card" style="display:none;">'));
  // das Panel schliesst erst nach dem Zeitstrahl: #p2-zeit liegt im Element #wx-panel (gleiche Tiefe wie die Karten)
  let tiefe = 0;
  for (const m of SRC.slice(panel, box).matchAll(/<(\/?)div\b/g)) tiefe += m[1] ? -1 : 1;
  assert.equal(tiefe, 1, '#p2-zeit direkt im Wetter-Panel');
  const kopf = SRC.slice(SRC.indexOf('<header'), SRC.indexOf('</header>'));
  assert.ok(kopf.length > 0 && !/p2|Prognose nächste/.test(kopf), 'kein neuer Knopf im Seitenkopf');
});

test('Einbindung im Skript: p2Zeigen als erste Anweisung nach if (!bar) return; in renderBriefing, p2Fc in omZeigen, Haken in loadAi, Verlauf in loadWetter und wxZeigen', () => {
  assert.ok(SRC.includes("      var bar = document.getElementById('briefing-bar');\n      if (!bar) return;\n" +
    '      try { p2Zeigen(Date.now()); } catch (e) {}   // Paket 2: Zeitstrahl im Wetter-Panel; ein Fehler dort lässt die Ampel stehen\n'));
  assert.ok(SRC.includes('    function omZeigen(r, now) {\n      p2Fc = r;'));
  assert.ok(SRC.includes('          if (aiModalOpen()) renderAiModal();\n          try { p2Zeigen(Date.now()); } catch (e) {}'));
  assert.ok(SRC.includes('      p2VlLaden();                         // Paket 2: Verlauf der Platzstation, gleichzeitig\n' +
    "      return p1Quelle('gauge', p1Json('gauge-data.txt?t=' + Date.now(), P1.ms), gaugeObjekt)"));
  assert.ok(SRC.includes("p1Quelle('verlauf', p1Json('data/gauge_verlauf.json?t=' + Date.now(), P1.ms), p2VlOk)"));
  assert.ok(SRC.includes("    var P1_GRUPPEN = [['Messwerte', ['gauge']], ['Prognose', ['fc']], ['Briefing', ['ai']], ['DABS', ['dabs']], ['Kameras', ['cam']]];"),
    "'verlauf' in keiner Gruppe der Verbindungszeile");
  assert.ok(SRC.includes("    var p2Box = document.getElementById('p2-zeit');") && SRC.includes("    if (p2Box) p2Box.addEventListener('click', p2Klick);"));
  assert.equal(SRC.split('p2Zeigen(Date.now())').length - 1, 3, 'renderBriefing, loadAi und Tipp');
  // Ansicht 6 bis 12 h (09.12.2026): Zustand nur in der Seite, nicht gespeichert; p2Zeigen gibt ihn dem Kern mit
  assert.ok(SRC.includes('    var p2Ab = 0;'));
  assert.ok(SRC.includes('baender: p2Baender(now, p2Morgen(now, tag.sun)), offen: p2Offen,\n                              ab: p2Ab }, now);'));
  assert.ok(!/store(Set|Get)\([^)]*(p2Ab|-p2-ab)/.test(SRC), 'Ansicht nicht gespeichert');
});

test('Karte «Trend nächste 12 h» entfernt (09.12.2026): kein #om-card und #om-content, keine Regel .om-*, kein renderOpenMeteo; ' +
  'omAmpelWerte füllt die Ampel aus den 12 h des Zeitstrahls (omAmpel, auch im Minutentakt); Thermik ab 00:00; der Link zu ' +
  'Open-Meteo steht nur noch in der Legende', () => {
  assert.ok(!/om-card|om-content|renderOpenMeteo|\.om-[a-z]|om-table|om-arrow|Trend nächste 12 h|12-h-Trend/.test(SRC), 'keine Reste der Karte');
  assert.ok(SRC.includes('      var th = p1Stunden(r.d, p1Tag(now) + \'T00:00\', 24);\n      omAmpel(now);\n'), 'omZeigen: Thermik wie bisher, Ampel');
  assert.ok(SRC.includes('    function omAmpel(now) {\n      var d = p2Fc ? p2Fc.d : null, om = p1Stunden(d, p2Key(d, p2Achse(now, 0).t0), 12);\n' +
    '      if (om) omAmpelWerte(om);\n      else {\n        delete briefing.capeMax; delete briefing.hasTs; delete briefing.rainProb;\n      }\n    }\n'));
  assert.ok(SRC.includes('      if (document.hidden) return;\n      omAmpel(Date.now());\n      renderBriefing();\n      renderSun();\n    }, 60000);'),
    'Minutentakt');
  assert.equal(SRC.split('omAmpel(').length - 1, 3, 'Funktion, omZeigen und Minutentakt');
  assert.equal(SRC.split('    function omAmpelWerte(d) {\n').length - 1, 1);
  assert.equal(SRC.split('https://open-meteo.com/').length - 1, 1, 'Link zu Open-Meteo nur in der Legende (Kern)');
  assert.ok(SRC.indexOf('https://open-meteo.com/') > SRC.indexOf('// ── Paket-2-Kern') && SRC.indexOf('https://open-meteo.com/') < SRC.indexOf('// ── Ende Paket-2-Kern'));
});

/* ════════ Rauchtest ════════ */
test('Rauchtest: ein Open-Meteo-Abruf mit 23 Feldern; Zeitstrahl mit den Werten der Antwort, Tag nach der Sonnenzeile, Bänder Thermik, DABS, ED-R 132; Verlauf', async () => {
  const rej = [], onRej = (e) => rej.push(e);
  process.on('unhandledRejection', onRej);
  try {
    const s = seite();
    await tick();
    assert.deepEqual([s.errors, rej], [[], []]);
    const om = s.fetched.filter((u) => u.startsWith('https://api.open-meteo.com/'));
    assert.equal(om.length, 1, om.join('\n'));
    assert.deepEqual(/hourly=([^&]+)/.exec(om[0])[1].split(',').sort(), OM_FELDER.slice().sort());
    assert.ok(om[0].includes('&forecast_days=2&wind_speed_unit=kn&timezone=Europe%2FBerlin'));
    assert.equal(s.zeit().style.display, 'block');
    const z = strahl(s);
    assert.deepEqual([z.kopf, z.offen, z.alt], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40', false, false]);
    assert.deepEqual(z.labels, ['Zeit', 'Wind kt', 'Böen kt', 'Seitenw.', 'Regen %', 'Regen mm', 'Sicht km', 'Tief %']);
    assert.deepEqual(texte(z, 'Zeit'), ['15', '16', '17', '18', '19', '20']);
    // Werte aus der Antwort (Stunden 15 bis 20), unabhängig nachgerechnet
    const i0 = OM.hourly.time.indexOf('2026-12-08T15:00'), h = (k) => OM.hourly[k].slice(i0, i0 + 6);
    assert.deepEqual(texte(z, 'Böen kt'), h('wind_gusts_10m').map((g) => String(Math.round(g))));
    assert.deepEqual(texte(z, 'Sicht km'), h('visibility').map((v) => (v >= 20000 ? '&gt;20' : (v < 5000 ? (Math.floor(v / 100) / 10).toFixed(1).replace('.', ',')
      : String(Math.floor(v / 1000))))));
    assert.deepEqual(texte(z, 'Tief %'), h('cloud_cover_low').map((v) => String(Math.round(v))));
    assert.deepEqual(texte(z, 'Regen %'), h('precipitation_probability').map((v) => String(Math.round(v))));
    // Tag (seit 09.12.2026 Flächen und Textfelder): Grenzen bei Sonnenuntergang und «Flugtag bis» wie die Sonnenzeile, das Feld
    // des Sonnenuntergangs vom Strich «jetzt» bis zur Grenze, das des Endes bis zum Ende der Achse
    const sonne = /Untergang (\d\d):(\d\d) \(Lokal\) · Flugtag bis (\d\d):(\d\d)/.exec(s.el('sunrise-bar').textContent);
    assert.ok(sonne, s.el('sunrise-bar').textContent);
    const lt = (hh, mm) => Date.UTC(2026, 11, 8, +hh - 1, +mm);
    const pu = lage(lt(sonne[1], sonne[2]), NOW), pe = lage(lt(sonne[3], sonne[4]), NOW), hu = sonne[1] + ':' + sonne[2], he = sonne[3] + ':' + sonne[4];
    assert.deepEqual(z.flaechen, [{ art: 'hell', l: '0.0', w: pu }, { art: 'daemm', l: pu, w: breite(pu, pe) }, { art: 'nfl', l: pe, w: breite(pe, 100) }]);
    assert.deepEqual(z.felder, [{ cls: 'tt', re: true, l: '2.8', w: breite(2.8, pu), lang: 'Sonnenuntergang ' + hu, kurz: 'SU ' + hu },
      { cls: 'tn', re: false, l: pe, w: breite(pe, 100), lang: 'Flugtag bis ' + he, kurz: 'bis ' + he }]);
    assert.deepEqual([z.jetzt, z.now, z.aria], [{ l: '2.8', hm: '14:40' }, '2.8', 'Tag, Sonnenuntergang ' + hu + ', Flugtag bis ' + he]);
    assert.deepEqual(z.baender.map((b) => b.now), ['2.8', '2.8', '2.8'], 'Strich «jetzt» in jeder Bandspur');
    // Bänder: Thermik (aus briefing.thermik), DABS, ED-R 132 in dieser Reihenfolge, nie Rot
    assert.notEqual(s.t.briefing().thermik, undefined, 'Thermik gerechnet');
    assert.deepEqual(z.baender.map((b) => [b.titel, b.ziel]), [['Thermik', 'wx'], ['DABS', 'dabs'], ['ED-R 132', 'hb']]);
    const dabs = z.baender[1], hb = z.baender[2];
    assert.deepEqual([dabs.balken, dabs.hin], [[], 'in den nächsten 6 h nichts aktiv'], 'DABS des Tages: alles ausserhalb oder ohne Kartengebiet');
    assert.ok(dabs.label.startsWith('<span class="brf-dot" style="background:' + s.t.AI_GREY + '"></span>'));
    assert.deepEqual([hb.balken, hb.hin], [[{ th: false, l: '0.0', w: '100.0' }], null], 'ED-R 132: A bis 11.12., B bis 16:15');
    assert.ok(hb.label.startsWith(s.t.aiHwMarke(2, s.t.AI_GREY)), 'gefülltes gelbes Dreieck');
    const ohneRot = s.zeit().innerHTML.replace(/<div class="p2-l">(Böen kt|Seitenw\.)<\/div>(?:<div class="p2-z[^"]*"(?: style="color:#[0-9a-f]{6}")?>[^<]*<\/div>){6}/g, '');
    assert.ok(!ohneRot.includes(ROT), 'Rot nur in Zellen von Böen und Seitenwind');
    // Verlauf: Datei (Punkte ab 10:35 UTC) plus Stand der Station um 13:30 UTC
    assert.equal(s.el('p2-verlauf-card').style.display, '');
    assert.equal(s.el('p2-verlauf-titel').textContent, 'Verlauf am Platz – letzte 3 h');
    const vl = s.el('p2-verlauf').innerHTML;
    assert.deepEqual([...vl.matchAll(/<polyline class="(p2-vl-[wbs])" points="([^"]*)"\/>/g)].map((m) => [m[1], m[2].split(' ').length]),
      [['p2-vl-b', 35], ['p2-vl-w', 36], ['p2-vl-s', 35]], '35 Punkte der Datei (einer ohne Böe, einer ohne Temperatur) und der Stand');
    assert.ok(vl.includes('<div class="p2-vl-text">zuletzt 14:30: Wind 11 kt, Böen 16 kt, Spread 0,9 K</div>'), vl.slice(-300));
    assert.ok(s.store.m.has('edsf-p1-verlauf'), 'Verlauf im Speicher');
    assert.ok(!s.bar().includes('brf-netz'), 'keine Verbindungszeile');
  } finally {
    process.removeListener('unhandledRejection', onRej);
  }
});

test('Zeitstrahl erscheint nach omZeigen: vorher «keine aktuellen Daten», nach der Antwort die Werte; Notschalter P2.an aus', async () => {
  const om = spaeter();
  const s = seite({ netz: netzVon({ om: om.p }) });
  await tick();
  assert.equal(strahl(s).kopf, '<b>Prognose: keine aktuellen Daten</b>');
  om.ja(OM);
  await tick();
  assert.equal(strahl(s).kopf, '<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40');
  // P2.an false: nichts gezeichnet, Karte Verlauf aus; Ampel und Abruf wie bisher
  const aus = seite({ main: MAIN.replace("    var P2 = { an: true, hoehe: 'm',", "    var P2 = { an: false, hoehe: 'm',") });
  await tick();
  assert.deepEqual([aus.zeit().innerHTML, aus.zeit().style.display, aus.el('p2-verlauf-card').style.display], ['', 'none', 'none']);
  assert.ok(aus.bar().length > 0, 'Ampel gezeichnet');
  assert.equal(aus.fetched.filter((u) => u.startsWith('https://api.open-meteo.com/')).length, 1);
});

test('Start aus dem Speicher: Zeitstrahl sofort mit der gespeicherten Prognose (Zeit des Abrufs), aufgeklappt wie zuletzt', () => {
  const store = mkStore({ 'edsf-p1-fc': eintrag(NOW - 20 * MIN, OM), 'edsf-p2-offen': '1' });
  const s = seite({ store, netz: () => 'haengt' });
  const z = strahl(s);
  assert.deepEqual([z.kopf, z.offen, z.auf], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:20', true, 'Weniger ▴']);
  assert.deepEqual(z.labels.slice(-4), ['Piste', '850 hPa', '700 hPa', '0 °C m'], 'EDSF: Nullgradgrenze in m');
  const i0 = OM.hourly.time.indexOf('2026-12-08T15:00');
  assert.deepEqual(texte(z, '0 °C m'), OM.hourly.freezing_level_height.slice(i0, i0 + 6)
    .map((m) => String(Math.round(m / 50) * 50).replace(/\B(?=(\d{3})+(?!\d))/g, '.')));
  // Legende: erste Zeile mit Sonnenuntergang und Ende wie die Sonnenzeile, immer (Entscheid Hubert 09.12.2026, auch wenn beide
  // im Band ein Textfeld haben), dann der Satz
  const sonne = /Untergang (\d\d:\d\d) \(Lokal\) · Flugtag bis (\d\d:\d\d)/.exec(s.el('sunrise-bar').textContent);
  assert.ok(sonne, s.el('sunrise-bar').textContent);
  assert.deepEqual(z.leg, ['Sonnenuntergang ' + sonne[1] + ' · Flugtag bis ' + sonne[2], LEG_TH],
    'kurze Legende mit Link (Thermik-Band da, darum mit blauem Balken), seit 09.12.2026 ohne Höhen');
  assert.ok(!/\d/.test(z.leg[1]), 'keine Zahl in der Legende, also auch keine Höhe');
  assert.deepEqual(z.baender.map((b) => [b.titel, b.hin]), [['Thermik', 'heute keine erwartet']],
    'Thermik aus der gespeicherten Prognose; ohne Briefing und DABS (Abruf hängt) keine weiteren Bänder');
});

test('Minutentakt: Spalten rücken weiter, ab 60 min grau («veraltet»), nach 180 min keine Wetterzeilen; ohne neuen Abruf', async () => {
  const s = seite();
  await tick();
  s.netz.f = () => 'haengt';
  s.clock.now = NOW + 50 * MIN;
  s.takt();
  let z = strahl(s);
  assert.deepEqual([texte(z, 'Zeit'), z.alt, z.kopf], [['16', '17', '18', '19', '20', '21'], false, '<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40']);
  s.clock.now = NOW + 60 * MIN;
  s.takt();
  z = strahl(s);
  assert.deepEqual([z.alt, z.kopf], [true, '<b>Prognose nächste 6 h</b> · Open-Meteo, veraltet, Stand 14:40']);
  assert.ok(Object.values(z.zeilen).every((c) => c.every((x) => x.farbe === null)), 'grau ohne Ampelfarben');
  s.clock.now = NOW + 181 * MIN;
  s.takt();
  z = strahl(s);
  assert.deepEqual([z.kopf, z.labels], ['<b>Prognose: keine aktuellen Daten</b>', ['Zeit']]);
  assert.equal(z.baender.length, 3, 'Bänder bleiben');
});

test('Zeitstrahl schreibt nur bei geändertem Text: neue Minute ein Schreibvorgang, gleiche Uhr (renderBriefing, Minutentakt) keiner', async () => {
  const s = seite();
  await tick();
  const z = s.zeit();
  s.netz.f = () => 'haengt';
  const vorher = z.schreib;
  assert.ok(vorher >= 1, 'beim Start gezeichnet');
  s.clock.now = NOW + MIN;
  s.t.renderBriefing();
  assert.equal(z.schreib, vorher + 1, 'neue Minute: Strich «jetzt» rückt, ein Schreibvorgang');
  s.t.renderBriefing();
  s.takt();
  assert.equal(z.schreib, vorher + 1, 'gleiche Uhr: kein Schreiben (Fokus im Zeitstrahl bleibt)');
  s.clock.now = NOW + 2 * MIN;
  s.takt();
  s.takt();
  assert.equal(z.schreib, vorher + 2);
});

/* ════════ Bänder ════════ */
const dabsMit = (f) => { const d = clone(DABS); f(d.eintraege, d); return d; };
const LSR9 = (e) => e.find((x) => x.gebiet === 'LSR9');
const V_DABS = {
  wieGeholt: DABS,
  innen: dabsMit((e) => { LSR9(e).ausserhalb = null; }),                          // 07:00–16:30 UTC im Fluggebiet
  unlesbar: dabsMit((e) => { LSR9(e).ausserhalb = null; LSR9(e).fenster = []; }),
  nachFlugtag: dabsMit((e) => {                                                   // zweites Fenster nach flugtag_bis_utc (16:07 UTC)
    LSR9(e).ausserhalb = null;
    LSR9(e).fenster = [['2026-12-08T07:00:00+00:00', '2026-12-08T09:00:00+00:00'], ['2026-12-08T17:00:00+00:00', '2026-12-08T18:00:00+00:00']];
  })
};
test('DABS-Band gleich aiDabsAmpel: Marke wie im KI-Fenster, Balken über «jetzt» genau bei lvl 2 (alle 10 min von 04:00 bis 18:50 UTC, vier Fassungen)', async () => {
  const s = seite();
  await tick();
  const zeiten = [];
  for (let t = Date.parse('2026-12-08T04:00:00Z'); t <= Date.parse('2026-12-08T18:50:00Z'); t += 10 * MIN) zeiten.push(t);
  zeiten.push(Date.parse('2026-12-08T06:59:00Z'), Date.parse('2026-12-08T16:29:00Z'));
  const gesehen = {};
  for (const [name, d] of Object.entries(V_DABS)) {
    s.t.ai().dabs = clone(d);
    for (const now of zeiten) {
      s.clock.now = now;
      s.t.renderBriefing();
      const amp = s.t.aiDabsAmpel(s.t.aiDabs(s.t.ai().data, new Date(now))), b = band(s, 'DABS'), pos = +lage(now, now);
      const wo = name + ' ' + new Date(now).toISOString().slice(11, 16) + ' UTC (' + amp.txt + ')';
      assert.ok(b, wo + ': Band fehlt');
      assert.ok(b.label.startsWith(s.t.aiHwMarke(amp.lvl, amp.c)), wo + ': Marke');
      const ueber = b.balken.some((x) => +x.l - 0.05 <= pos && pos < +x.l + +x.w);
      assert.equal(ueber, amp.lvl === 2, wo + ': Balken über jetzt');
      assert.ok(!b.label.includes(ROT), wo + ': nie Rot');
      gesehen[name + amp.lvl] = true;
    }
  }
  assert.deepEqual(Object.keys(gesehen).sort(), ['innen0', 'innen1', 'innen2', 'nachFlugtag0', 'nachFlugtag1', 'nachFlugtag2', 'unlesbar1', 'wieGeholt0'],
    'jede Fassung mit den erwarteten Stufen');
  // Hinweise: «Zeit nicht lesbar» auch neben Balken; nach dem Flugtag: Balken im dunklen Teil, Marke ohne Dreieck
  s.t.ai().dabs = clone(V_DABS.unlesbar); s.clock.now = NOW; s.t.renderBriefing();
  assert.deepEqual([band(s, 'DABS').balken, band(s, 'DABS').hin], [[], 'Zeit nicht lesbar']);
  s.t.ai().dabs = dabsMit((e) => { LSR9(e).ausserhalb = null; e.push(Object.assign(clone(LSR9(e)), { notam: 'W9/26', fenster: [['x', 'y']] })); });
  s.t.renderBriefing();
  assert.deepEqual([band(s, 'DABS').balken, band(s, 'DABS').hin], [[{ th: false, l: '0.0', w: '50.0' }], 'Zeit nicht lesbar']);
  s.t.ai().dabs = clone(V_DABS.nachFlugtag); s.clock.now = Date.parse('2026-12-08T13:00:00Z'); s.t.renderBriefing();
  assert.deepEqual([band(s, 'DABS').balken, band(s, 'DABS').hin], [[{ th: false, l: '75.0', w: '16.7' }], null], '18:00–19:00 Ortszeit');
  assert.ok(band(s, 'DABS').label.startsWith('<span class="brf-dot" style="background:' + s.t.AI_GREY + '"></span>'), 'beendet · wieder ab 18:00');
  const dunkel = /<div class="p2-fl p2-nfl" style="left:([0-9.]+)%;width:([0-9.]+)%"><\/div>/.exec(strahl(s).tag);
  assert.ok(dunkel && +dunkel[1] < 75 && +dunkel[1] + +dunkel[2] > 91.6, 'Balken im dunklen Teil (Nacht): ' + strahl(s).tag);
});

test('DABS-Hinweise: Speicher leer, nur Briefing, Auszug von gestern, unlesbar; solange beides lädt kein Band', async () => {
  const s = seite();
  await tick();
  const mit = (dabs, data) => { s.t.ai().dabs = dabs; if (data !== undefined) s.t.ai().data = data; s.t.renderBriefing(); return band(s, 'DABS'); };
  let b = mit(Object.assign(clone(DABS), { leer: true, eintraege: [] }));
  assert.deepEqual([b.balken, b.hin], [[], 'keine Einträge']);
  assert.ok(b.label.startsWith('<span class="brf-dot" style="background:' + GRUEN + '"></span>'), 'DABS leer: grüner Punkt');
  b = mit(null);
  assert.deepEqual([b.balken, b.hin], [[], 'Zeiten im Briefing']);
  const gestern = clone(AI);
  gestern.dabs.datum = '2026-12-07';
  b = mit(null, gestern);
  assert.equal(b.hin, 'kein Auszug von heute');
  const kaputt = clone(AI);
  kaputt.dabs.ok = false;
  b = mit(null, kaputt);
  assert.equal(b.hin, 'nicht auswertbar');
  b = mit(Object.assign(clone(DABS), { datum: '2026-12-07' }), clone(AI));
  assert.equal(b.hin, 'Zeiten im Briefing', 'Speicher von gestern: Rückfall auf das Briefing');
  const ohneDabs = clone(AI);
  delete ohneDabs.dabs;
  assert.equal(mit(null, ohneDabs), undefined, 'weder Speicher noch DABS-Feld: kein Band (wie im KI-Fenster)');
  // lädt: weder Briefing noch DABS da
  const l = seite({ netz: netzVon({ ai: 'haengt', dabs: 'haengt' }) });
  await tick();
  assert.deepEqual(strahl(l).baender.map((x) => x.titel), ['Thermik']);
});

const hbMit = (a, b, abg) => {
  const d = clone(AI);
  if (a !== undefined) d.heuberg.a = a;
  if (b !== undefined) d.heuberg.b = b;
  if (abg) d.heuberg.abgerufen_utc = abg;
  return d;
};
const A_HEUTE = (x) => ({ ok: true, quelle: 'https://www.stetten-akm.de/', heute: Object.assign({ datum: '2026-12-08', unsicher: false }, x), folgetage: [] });
const A_OHNE = { ok: true, quelle: 'https://www.stetten-akm.de/', heute: null, folgetage: [] };          // für heute keine Meldung
const B_NICHTS = { ok: true, quelle: 'https://airspace.xcontest.org/', heute: [], naechstes: '', fenster_utc: [] };
const B_JETZT = Object.assign({}, B_NICHTS, { fenster_utc: [['2026-12-08T13:00:00+00:00', '2026-12-08T15:00:00+00:00']] });   // 14–16 Uhr
const B_ALT = (heute) => ({ ok: true, quelle: 'https://airspace.xcontest.org/', heute, naechstes: '' });      // Altformat
// Marken fest erwartet (Markup von aiHwMarke wie im KI-Fenster), nicht mit derselben Formel wie der Code gerechnet
const HW_VOLL = '<svg class="ai-hw" viewBox="0 0 12 11" aria-hidden="true"><path d="M6 1.2 L11 10 H1 Z" fill="#f59e0b" stroke="#f59e0b" ' +
  'stroke-width="1.5" stroke-linejoin="round"/></svg>';
const HW_LEER = HW_VOLL.replace('fill="#f59e0b"', 'fill="none"');
const PUNKT_GRAU = '<span class="brf-dot" style="background:#64748b"></span>', PUNKT_GRUEN = '<span class="brf-dot" style="background:#10b981"></span>';
test('ED-R 132: Fixture, A ohne fenster_utc (von–bis, bis 24:00, nicht aktiv, von gestern), B jetzt aktiv, Auszug von gestern, unlesbar; Marke fest erwartet', async () => {
  const s = seite();
  await tick();
  const mit = (data) => { s.t.ai().data = data; s.t.renderBriefing(); return band(s, 'ED-R 132'); };
  const so = (b, balken, hin, marke) => assert.deepEqual([b.balken, b.hin, b.label], [balken, hin, marke + 'ED-R 132']);
  const B = (l, w) => [{ th: false, l, w }];
  let b = mit(clone(AI));
  so(b, B('0.0', '100.0'), null, HW_VOLL);                         // Fixture: A (XContest) und B jetzt aktiv
  assert.equal(b.ziel, 'hb');
  // A aus der Gemeinde ohne fenster_utc: heute 15:00–16:00 Ortszeit; B ohne Fenster: leeres Dreieck (heute noch)
  so(mit(hbMit(A_HEUTE({ von: '15:00', bis: '16:00' }), B_NICHTS)), B('8.3', '16.7'), null, HW_LEER);
  // bis 24:00: Balken bis Mitternacht (in der Achse bis 20:30)
  so(mit(hbMit(A_HEUTE({ von: '20:00', bis: '24:00' }), B_NICHTS)), B('91.7', '8.3'), null, HW_LEER);
  // beide klar nicht aktiv: grüner Punkt mit Hinweis
  so(mit(hbMit(A_HEUTE({ kein_schiessen: true }), B_NICHTS)), [], 'nicht aktiv gemeldet', PUNKT_GRUEN);
  // A mit Meldung von gestern (für heute keine Meldung), B ohne Fenster: grauer Punkt
  so(mit(hbMit(A_HEUTE({ datum: '2026-12-07', von: '15:00', bis: '16:00' }), B_NICHTS)), [], 'in den nächsten 6 h nichts gemeldet', PUNKT_GRAU);
  // B jetzt aktiv (14–16 Uhr): gefülltes Dreieck, auch wenn A nichts oder erst später meldet
  so(mit(hbMit(A_OHNE, B_JETZT)), B('0.0', '25.0'), null, HW_VOLL);
  so(mit(hbMit(A_HEUTE({ von: '16:00', bis: '18:00' }), B_JETZT)), B('0.0', '58.3'), null, HW_VOLL);   // B bis 16, A ab 16: ein Balken
  so(mit(hbMit(A_HEUTE({ kein_schiessen: true }), B_JETZT)), B('0.0', '25.0'), null, HW_VOLL);
  // Auszug von gestern: grauer Punkt, «kein Auszug von heute»
  so(mit(hbMit(undefined, undefined, '2026-12-07T13:31:02+00:00')), [], 'kein Auszug von heute', PUNKT_GRAU);
  // B unlesbar: Hinweis «nicht auswertbar» auch neben dem Balken von A (A jetzt aktiv: gefülltes Dreieck)
  so(mit(hbMit(undefined, { ok: true, heute: [], fenster_utc: [['x', 'y']] })), B('0.0', '100.0'), 'nicht auswertbar', HW_VOLL);
  // B mit einem Fenster der Länge 0: ebenfalls nicht auswertbar
  so(mit(hbMit(undefined, Object.assign({}, B_NICHTS, { fenster_utc: [['2026-12-08T15:00:00+00:00', '2026-12-08T15:00:00+00:00']] }))),
    B('0.0', '100.0'), 'nicht auswertbar', HW_VOLL);
  // A nicht auswertbar (ok false): B bleibt (bis 16:15 Ortszeit, jetzt aktiv), Marke aus B
  so(mit(hbMit({ ok: false, fehler: 'x' })), B('0.0', '29.2'), 'nicht auswertbar', HW_VOLL);
  so(mit(hbMit({ ok: false, fehler: 'x' }, B_NICHTS)), [], 'nicht auswertbar', PUNKT_GRAU);
  so(mit(hbMit(A_HEUTE({ von: '15', bis: '16:00' }), B_NICHTS)), [], 'nicht auswertbar', PUNKT_GRAU);   // A Zeit unlesbar
  // B im Altformat (wie in EDTR): «von–bis» von heute, auch bis 24:00; vorbei grau; mehrtägig: Marke aus aiHbB, kein Balken
  so(mit(hbMit(A_OHNE, B_ALT(['15:00–16:00']))), B('8.3', '16.7'), null, HW_LEER);
  so(mit(hbMit(A_OHNE, B_ALT(['13:00–15:00']))), B('0.0', '8.3'), null, HW_VOLL);
  so(mit(hbMit(A_OHNE, B_ALT(['20:00–24:00']))), B('91.7', '8.3'), null, HW_LEER);
  so(mit(hbMit(A_OHNE, B_ALT(['06:45–09:00']))), [], 'in den nächsten 6 h nichts gemeldet', PUNKT_GRAU);
  so(mit(hbMit(A_OHNE, B_ALT(['08.12. 01:00 bis 11.12. 01:00']))), [], 'nicht auswertbar', HW_VOLL);
  // ohne Briefing kein Band
  assert.equal(mit(null), undefined);
});

test('Thermik-Band aus briefing.thermik: Spalten der ersten bis letzten nutzbaren Stunde (± 30 min), ausserhalb, keine, nicht gerechnet; Legende', async () => {
  const s = seite({ store: mkStore({ 'edsf-p2-offen': '1' }) });
  await tick();
  const mit = (th) => { if (th === undefined) delete s.t.briefing().thermik; else s.t.briefing().thermik = th; s.t.renderBriefing(); return band(s, 'Thermik'); };
  let b = mit({ von: '15:00', bis: '17:00', dauer: 3 });
  assert.deepEqual([b.balken, b.hin, b.ziel, b.label], [[{ th: true, l: '0.0', w: '50.0' }], null, 'wx', 'Thermik'], '14:30–17:30');
  assert.deepEqual(mit({ von: '16:00', bis: '18:00', dauer: 3 }).balken, [{ th: true, l: '16.7', w: '50.0' }], '15:30–18:30: Spalten 16 bis 18');
  assert.deepEqual(mit({ von: '16:00', bis: '17:00', dauer: 2 }).balken, [{ th: true, l: '16.7', w: '33.3' }], 'zwei Stunden: zwei Spalten');
  assert.deepEqual(mit({ von: '15:00', bis: '15:00', dauer: 1 }).balken, [{ th: true, l: '0.0', w: '16.7' }], 'eine Stunde: Spalte 15');
  assert.deepEqual(mit({ von: '20:00', bis: '21:00', dauer: 2 }).balken, [{ th: true, l: '83.3', w: '16.7' }], 'am Ende beschnitten');
  for (const th of [{ von: '10:00', bis: '12:00', dauer: 3 }, { von: '14:00', bis: '14:00', dauer: 1 }, { von: '17:00', bis: '15:00', dauer: 1 }]) {
    b = mit(th);
    assert.deepEqual([b.balken, b.hin], [[], 'nicht im Zeitraum'], th.von + '–' + th.bis);
  }
  assert.equal(strahl(s).leg[1], LEG_TH, 'Legende mit Thermik-Band');
  b = mit(null);
  assert.deepEqual([b.balken, b.hin], [[], 'heute keine erwartet']);
  assert.equal(strahl(s).leg[1], LEG_TH, 'auch ohne Balken');
  assert.equal(mit(undefined), undefined, 'ohne Rechnung kein Band');
  assert.deepEqual(strahl(s).baender.map((x) => x.titel), ['DABS', 'ED-R 132']);
  assert.equal(strahl(s).leg[1], LEG, 'ohne Thermik-Band ohne den Satz zum blauen Balken');
});

test('Tipp: Kopf und Zeile «Tag» klappen auf und zu (gemerkt), DABS und ED-R 132 öffnen das KI-Fenster beim Abschnitt, Thermik das Wetter-Panel', async () => {
  const s = seite();
  await tick();
  const box = s.zeit();
  assert.equal((box.listeners.click || []).length, 1, 'ein delegierter Hörer');
  const klick = (target) => box.listeners.click[0]({ target });
  const kind = (ziel, parent) => ({ nodeType: 1, getAttribute: (n) => (n === 'data-p2-ziel' ? ziel : null), parentNode: parent || box });
  klick({ nodeType: 3, parentNode: kind(null) });                 // Text im Kopf
  let z = strahl(s);
  assert.deepEqual([z.offen, z.auf, s.store.m.get('edsf-p2-offen')], [true, 'Weniger ▴', '1']);
  assert.deepEqual(z.labels.slice(-4), ['Piste', '850 hPa', '700 hPa', '0 °C m']);
  assert.equal(z.leg.length, 2);
  klick(kind(null));                                              // Zeile «Tag» (ohne Ziel)
  z = strahl(s);
  assert.deepEqual([z.offen, s.store.m.has('edsf-p2-offen'), z.leg.length], [false, false, 0]);
  // DABS: KI-Fenster offen, Abschnitt nach oben (Rumpf oben bei 100, Abschnitt bei 640)
  klick({ nodeType: 3, parentNode: kind('dabs') });
  assert.ok(s.el('ai-modal').classList.contains('open'));
  assert.ok(s.el('ai-modal-content').innerHTML.includes(' id="ai-ziel-dabs"'));
  assert.equal(s.rumpf.scrollTop, 540);
  klick(kind('hb'));
  assert.equal(s.rumpf.scrollTop, 800, 'ED-R 132 (Abschnitt bei 900)');
  assert.equal(strahl(s).offen, false, 'Bänder klappen nicht auf');
  // Thermik: Wetter-Panel auf (nicht wieder zu) und Karte zeigen
  assert.equal(s.el('wx-panel').classList.contains('open'), false);
  klick(kind('wx'));
  klick(kind('wx'));
  assert.equal(s.el('wx-panel').classList.contains('open'), true);
  assert.deepEqual(s.log.filter((x) => x === 'scrollIntoView thermik-card').length, 2);
  // fehlt der Abschnitt im KI-Fenster, bleibt es oben
  s.el('ai-modal-content').innerHTML = '';
  const ohne = s.t.ai().data;
  s.t.ai().data = null;
  s.t.ai().dabs = null;
  klick(kind('dabs'));
  assert.equal(s.rumpf.scrollTop, 0);
  s.t.ai().data = ohne;
});

test('Tipp auf die Zeile «jetzt» (09.12.2026): klappt auf und zu wie die Zeile «Tag» (gemerkt); der Strich in einer Bandspur ' +
  'springt wie die Spur', async () => {
  const s = seite();
  await tick();
  const box = s.zeit(), klick = (target) => box.listeners.click[0]({ target });
  const el = (cls, attrs, parentNode) => ({ nodeType: 1, tagName: 'DIV', className: cls,
    getAttribute: (n) => (n === 'class' ? cls : (attrs[n] === undefined ? null : attrs[n])), parentNode });
  let z = strahl(s);
  assert.deepEqual([z.offen, z.jetzt], [false, { l: '2.8', hm: '14:40' }]);
  const jz = el('p2-jz', {}, box);
  klick({ nodeType: 3, parentNode: el('p2-jm', {}, jz) });        // Text «jetzt 14:40»
  z = strahl(s);
  assert.deepEqual([z.offen, s.store.m.get('edsf-p2-offen')], [true, '1'], 'auf');
  klick(jz);                                                      // leere Stelle der Zeile
  assert.deepEqual([strahl(s).offen, s.store.m.has('edsf-p2-offen')], [false, false], 'zu');
  klick(el('p2-now', {}, el('p2-spur p2-tag', { role: 'img' }, box)));  // Strich in der Zeile «Tag»
  assert.equal(strahl(s).offen, true, 'Strich in «Tag»: klappt wie die Zeile');
  klick(el('p2-now', {}, el('p2-spur', { 'data-p2-ziel': 'dabs' }, box)));
  assert.ok(s.el('ai-modal').classList.contains('open'), 'Strich in der DABS-Spur: KI-Fenster wie die Spur');
  assert.equal(strahl(s).offen, true, 'Bänder klappen nicht');
});

/* ════════ Link in der Legende und Ansicht «6 bis 12 h» (09.12.2026) ════════ */
// Attrappen für ev.target: Element mit Tag und Attributen, Textknoten darin
const knoten = (tagName, attrs, parentNode) => ({ nodeType: 1, tagName, getAttribute: (n) => (n in attrs ? attrs[n] : null), parentNode });
const text = (parentNode) => ({ nodeType: 3, parentNode });
const LT = (h, m, d) => Date.UTC(2026, 11, 8 + (d || 0), h - 1, m || 0);   // Ortszeit (MEZ) am 08.12.2026, d Tage später
test('Tipp auf den Link in der Legende (Open-Meteo): nur der Browser öffnet ihn; der Zeitstrahl klappt nicht, speichert nichts, ' +
  'zeichnet nicht neu und springt nicht; fett gesetzter Text im Kopf klappt weiter', async () => {
  const s = seite({ store: mkStore({ 'edsf-p2-offen': '1' }) });
  await tick();
  const box = s.zeit(), klick = (target) => box.listeners.click[0]({ target });
  assert.ok(box.innerHTML.includes('<div class="p2-leg">' + LEG_TH + '</div>'), 'Link in der aufgeklappten Legende');
  const leg = knoten('DIV', { class: 'p2-leg' }, box);
  const vorher = [box.innerHTML, box.schreib, [...s.store.m.entries()]];
  for (const tag of ['A', 'a']) {
    const a = knoten(tag, { href: 'https://open-meteo.com/', target: '_blank' }, leg);
    klick(a);
    klick(text(a));
  }
  // ein Link in einem Element mit Ziel oder Umschalter: der Link geht vor
  klick(knoten('A', {}, knoten('BUTTON', { 'data-p2-ab': '6' }, box)));
  klick(knoten('A', {}, knoten('DIV', { 'data-p2-ziel': 'hb' }, box)));
  assert.deepEqual([box.innerHTML, box.schreib, [...s.store.m.entries()]], vorher, 'nichts geändert, nichts gespeichert, nicht neu gezeichnet');
  assert.deepEqual([s.el('ai-modal').classList.contains('open'), s.el('wx-panel').classList.contains('open')], [false, false], 'kein Sprung');
  // Gegenprobe: <b> im Kopf ist kein Link, der Tipp klappt zu
  klick(text(knoten('B', {}, knoten('SPAN', {}, knoten('BUTTON', { class: 'p2-kopf' }, box)))));
  assert.deepEqual([strahl(s).offen, s.store.m.has('edsf-p2-offen')], [false, false]);
  assert.deepEqual(s.errors, []);
});

test('Umschalter «6 bis 12 h ▸» und «◂ nächste 6 h»: zeichnet neu, klappt nicht, speichert nichts; nur «6» ergibt 6; die Ansicht ' +
  'bleibt beim Minutentakt und beim Klappen; nach dem Neuladen wieder die nächsten 6 h', async () => {
  const store = mkStore();
  const s = seite({ store });
  await tick();
  const box = s.zeit(), klick = (target) => box.listeners.click[0]({ target });
  const knopf = (ab) => knoten('BUTTON', { class: 'p2-weiter', 'data-p2-ab': ab }, box);
  let z = strahl(s);
  assert.deepEqual([z.kopf, z.weiter, z.offen], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40', { ab: '6', text: '6 bis 12 h ▸' }, false]);
  const gespeichert = [...store.m.entries()], schreib = box.schreib;
  klick(text(knopf('6')));                                       // Text im Knopf
  z = strahl(s);
  assert.deepEqual([z.kopf, texte(z, 'Zeit'), z.weiter, z.offen], ['<b>Prognose in 6 bis 12 h</b> · Open-Meteo, abgerufen 14:40',
    ['21', '22', '23', '00', '01', '02'], { ab: '0', text: '◂ nächste 6 h' }, false]);
  assert.ok(!z.zeilen.Zeit[0].cls.includes('p2-jetzt') && !z.tag.includes('p2-now'), 'kein «jetzt» in der Ansicht 6 bis 12 h');
  assert.deepEqual([z.jetzt, z.baender.filter((b) => b.now !== null)], [null, []], 'Zeile «jetzt» leer, kein Strich in den Bändern');
  assert.equal(box.schreib, schreib + 1, 'einmal neu gezeichnet');
  assert.deepEqual([...store.m.entries()], gespeichert, 'nichts gespeichert');
  klick(knopf('6'));
  assert.equal(box.schreib, schreib + 1, 'noch einmal 6: gleicher Text, kein Schreiben');
  s.clock.now = NOW + MIN;
  s.takt();
  assert.equal(strahl(s).kopf, '<b>Prognose in 6 bis 12 h</b> · Open-Meteo, abgerufen 14:40', 'Minutentakt behält die Ansicht');
  klick(knoten('SPAN', {}, knoten('BUTTON', { class: 'p2-kopf' }, box)));
  z = strahl(s);
  assert.deepEqual([z.offen, z.kopf.startsWith('<b>Prognose in 6 bis 12 h</b>'), store.m.get('edsf-p2-offen')], [true, true, '1'],
    'Klappen behält die Ansicht');
  assert.ok(s.zeit().innerHTML.includes('◂ nächste 6 h</button><div class="p2-leg">'), 'aufgeklappt: Umschalter vor der Legende');
  klick(knopf('0'));
  z = strahl(s);
  assert.deepEqual([z.kopf, texte(z, 'Zeit')[0], z.weiter.ab, z.offen], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40', '15', '6', true]);
  for (const ab of ['12', '', 'x', '06', ' 6', '6.0']) {
    klick(knopf('6'));
    klick(knopf(ab));
    assert.ok(strahl(s).kopf.startsWith('<b>Prognose nächste 6 h</b>'), JSON.stringify(ab) + ' ergibt 0');
  }
  klick(knopf('6'));
  assert.deepEqual([...store.m.keys()].filter((k) => !gespeichert.some(([g]) => g === k)), ['edsf-p2-offen'],
    'seit dem ersten Umschalten kam nur «offen» dazu, kein Schlüssel für die Ansicht');
  const neu = seite({ store, netz: () => 'haengt' });
  z = strahl(neu);
  assert.deepEqual([z.kopf, z.weiter.ab, z.offen], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40', '6', true], 'neu geladen');
  assert.deepEqual([s.errors, neu.errors], [[], []]);
});

test('Ansicht «6 bis 12 h» fällt beim nächsten Zeichnen nach mehr als 10 min ohne Umschalten zurück (nach 9 und 10 min bleibt sie, ' +
  'nach 10 min und 1 ms und nach 11 min nicht); erneutes Umschalten startet die Frist neu, Klappen nicht; nichts gespeichert', async () => {
  const store = mkStore();
  const s = seite({ store });
  await tick();
  s.netz.f = () => 'haengt';
  const box = s.zeit(), umschalten = (ab) => box.listeners.click[0]({ target: knoten('BUTTON', { 'data-p2-ab': ab }, box) });
  const ansicht = () => (strahl(s).weiter.ab === '0' ? 6 : 0);    // in der Ansicht 6 bis 12 h führt der Umschalter zurück
  const nach = (t) => { s.clock.now = t; s.takt(); return ansicht(); };
  const gespeichert = [...store.m.entries()];
  assert.match(SRC, /\n    var P2_ZURUECK_MIN = 10;\n/, 'Konstante 10 min');
  umschalten('6');
  assert.equal(ansicht(), 6);
  assert.deepEqual([nach(NOW + 9 * MIN), nach(NOW + 10 * MIN), nach(NOW + 11 * MIN)], [6, 6, 0], 'Minutentakt nach 9, 10 und 11 min');
  assert.deepEqual([strahl(s).kopf, texte(strahl(s), 'Zeit')[0]], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40', '15']);
  // Grenze: 10 min und 1 ms; auch renderBriefing zeichnet (nicht nur der Minutentakt)
  s.clock.now = NOW + 20 * MIN; umschalten('6');
  s.clock.now = NOW + 30 * MIN; s.t.renderBriefing();
  assert.equal(ansicht(), 6, 'genau 10 min');
  s.clock.now = NOW + 30 * MIN + 1; s.t.renderBriefing();
  assert.equal(ansicht(), 0, '10 min und 1 ms');
  // erneutes Umschalten (zurück und wieder auf 6 bis 12 h nach 8 min) startet die Frist neu
  s.clock.now = NOW + 40 * MIN; umschalten('6');
  s.clock.now = NOW + 48 * MIN; umschalten('0'); umschalten('6');
  assert.deepEqual([nach(NOW + 57 * MIN), nach(NOW + 58 * MIN), nach(NOW + 59 * MIN)], [6, 6, 0], 'Frist ab dem zweiten Umschalten');
  // Klappen (Mehr/Weniger) startet die Frist nicht neu
  s.clock.now = NOW + 60 * MIN; umschalten('6');
  s.clock.now = NOW + 68 * MIN;
  box.listeners.click[0]({ target: knoten('SPAN', {}, knoten('BUTTON', { class: 'p2-kopf' }, box)) });
  assert.deepEqual([ansicht(), strahl(s).offen], [6, true]);
  assert.equal(nach(NOW + 71 * MIN), 0, 'Klappen zählt nicht als Umschalten');
  assert.deepEqual([...store.m.keys()].filter((k) => !gespeichert.some(([g]) => g === k)), ['edsf-p2-offen'], 'nur «offen» gespeichert');
  assert.deepEqual(s.errors, []);
});

// Nachbesserung 09.12.2026 (Befund S2): der Regen-Chip zeigt das Maximum der Zeile «Regen %» über beide Ansichten, vor und ab
// Minute 30 und nach dem Minutentakt ohne neuen Abruf. Spitzen knapp ausserhalb und am Rand: 13:00 97 %, 14:00 91 %, 02:00 93 %,
// 03:00 99 %, sonst höchstens 50 %
const regenChip = (s) => { const m = /<span class="brf-chip"><span[^>]*><\/span>Regen (\d+) %<\/span>/.exec(s.bar()); return m ? +m[1] : null; };
test('Regen-Chip gleich dem höchsten Wert der Zeile «Regen %» über beide Ansichten: um 14:20 (14:00 bis 01:00), um 14:40 (15:00 ' +
  'bis 02:00) und um 14:30 nach dem Minutentakt ohne neuen Abruf', async () => {
  const om = clone(OM), t = om.hourly.time, p = om.hourly.precipitation_probability;
  p.forEach((v, k) => { p[k] = Math.min(v, 50); });
  [['2026-12-08T13:00', 97], ['2026-12-08T14:00', 91], ['2026-12-09T02:00', 93], ['2026-12-09T03:00', 99]].forEach(([x, v]) => { p[t.indexOf(x)] = v; });
  const pruefe = (s, soll, wo) => {
    const box = s.zeit(), umschalten = (ab) => box.listeners.click[0]({ target: knoten('BUTTON', { 'data-p2-ab': ab }, box) });
    const werte = [];
    for (const ab of ['0', '6']) { umschalten(ab); werte.push(...texte(strahl(s), 'Regen %').map(Number)); }
    umschalten('0');
    assert.equal(werte.filter((w) => Number.isFinite(w)).length, 12, wo + ': 12 Werte');
    assert.deepEqual([Math.max(...werte), regenChip(s)], [soll, soll], wo);
  };
  for (const [now, soll, wo] of [[NOW - 20 * MIN, 91, '14:20'], [NOW, 93, '14:40']]) {
    const s = seite({ now, netz: netzVon({ om }) });
    await tick();
    pruefe(s, soll, wo);
    assert.deepEqual(s.errors, []);
  }
  const s = seite({ now: NOW - 20 * MIN, netz: netzVon({ om }) });
  await tick();
  s.netz.f = () => 'haengt';
  const n = s.fetched.length;
  s.clock.now = NOW - 10 * MIN;
  s.takt();
  pruefe(s, 93, '14:30 nach dem Minutentakt');
  assert.equal(s.fetched.length, n, 'ohne neuen Abruf');
});

test('Hinweise je Ansicht: DABS «in 6 bis 12 h nichts aktiv», ED-R 132 «in 6 bis 12 h nichts gemeldet», Balken folgen der Achse; ' +
  'Thermik von heute liegt vor der Achse 6 bis 12 h; Störungshinweise in beiden Ansichten gleich', async () => {
  const s = seite();
  await tick();
  const box = s.zeit(), umschalten = (ab) => box.listeners.click[0]({ target: knoten('BUTTON', { 'data-p2-ab': ab }, box) });
  const neu = () => s.t.renderBriefing();
  assert.equal(band(s, 'DABS').hin, 'in den nächsten 6 h nichts aktiv', 'Fixture: alles ausserhalb');
  s.t.ai().dabs = clone(V_DABS.innen); neu();
  assert.deepEqual([band(s, 'DABS').balken, band(s, 'DABS').hin], [[{ th: false, l: '0.0', w: '50.0' }], null], 'LSR9 bis 17:30');
  umschalten('6');
  assert.deepEqual([band(s, 'DABS').balken, band(s, 'DABS').hin], [[], 'in 6 bis 12 h nichts aktiv']);
  const hb = (data) => { s.t.ai().data = data; neu(); const b = band(s, 'ED-R 132'); return [b.balken, b.hin]; };
  const B = (l, w) => [{ th: false, l, w }];
  assert.deepEqual(hb(clone(AI)), [B('0.0', '100.0'), null], 'Fixture: A bis 11.12., auch in den Stunden 6 bis 12');
  assert.deepEqual(hb(hbMit(A_HEUTE({ datum: '2026-12-07', von: '15:00', bis: '16:00' }), B_NICHTS)), [[], 'in 6 bis 12 h nichts gemeldet']);
  assert.deepEqual(hb(hbMit(A_HEUTE({ von: '15:00', bis: '16:00' }), B_NICHTS)), [[], 'in 6 bis 12 h nichts gemeldet'], 'heute vor der Achse');
  assert.deepEqual(hb(hbMit(A_HEUTE({ von: '20:00', bis: '24:00' }), B_NICHTS)), [B('0.0', '58.3'), null], '20:30 bis Mitternacht');
  assert.deepEqual(hb(hbMit(A_HEUTE({ kein_schiessen: true }), B_NICHTS)), [[], 'nicht aktiv gemeldet']);
  assert.deepEqual(hb(hbMit(undefined, undefined, '2026-12-07T13:31:02+00:00')), [[], 'kein Auszug von heute']);
  assert.deepEqual(hb(hbMit({ ok: false, fehler: 'x' }, B_NICHTS)), [[], 'nicht auswertbar']);
  umschalten('0');
  assert.deepEqual(hb(hbMit(A_HEUTE({ datum: '2026-12-07', von: '15:00', bis: '16:00' }), B_NICHTS)), [[], 'in den nächsten 6 h nichts gemeldet']);
  assert.deepEqual(hb(hbMit(A_HEUTE({ von: '15:00', bis: '16:00' }), B_NICHTS)), [B('8.3', '16.7'), null]);
  assert.deepEqual(hb(hbMit(A_HEUTE({ kein_schiessen: true }), B_NICHTS)), [[], 'nicht aktiv gemeldet']);
  s.t.ai().data = clone(AI);
  s.t.briefing().thermik = { von: '15:00', bis: '17:00', dauer: 3 }; neu();
  assert.deepEqual([band(s, 'Thermik').balken.length, band(s, 'Thermik').hin], [1, null]);
  umschalten('6');
  assert.deepEqual([band(s, 'Thermik').balken, band(s, 'Thermik').hin], [[], 'nicht im Zeitraum']);
  s.t.briefing().thermik = null; neu();
  assert.equal(band(s, 'Thermik').hin, 'heute keine erwartet');
  for (const ab of ['6', '0']) {
    umschalten(ab);
    s.t.ai().dabs = clone(V_DABS.unlesbar); neu();
    assert.equal(band(s, 'DABS').hin, 'Zeit nicht lesbar', ab);
    s.t.ai().dabs = Object.assign(clone(DABS), { leer: true, eintraege: [] }); neu();
    assert.equal(band(s, 'DABS').hin, 'keine Einträge', ab);
    s.t.ai().dabs = null; neu();
    assert.equal(band(s, 'DABS').hin, 'Zeiten im Briefing', ab);
    s.t.ai().dabs = clone(DABS);
  }
  assert.deepEqual(s.errors, []);
});

test('Regel «morgen»: reicht die Achse über den Sonnenaufgang von morgen, sagen DABS und ED-R 132 «morgen noch nicht bekannt» (auch ' +
  'neben Balken) und Thermik «nur für heute berechnet»; Störungshinweise gehen vor; Grenzen knapp vor und nach dem Aufgang', async () => {
  const s = seite();
  await tick();
  // die Ansicht fällt nach 10 min ohne Umschalten zurück (09.12.2026): hin() schaltet nach dem Stellen der Uhr wieder um
  let ansicht = '0';
  const box = s.zeit(), umschalten = (ab) => { ansicht = ab; box.listeners.click[0]({ target: knoten('BUTTON', { 'data-p2-ab': ab }, box) }); };
  const sonne = (rise) => ({ rise, set: '16:42' });
  umschalten('6');
  assert.deepEqual(['07:31', '07:30', '07:29'].map((r) => s.t.p2Morgen(LT(20, 0), sonne(r))), [false, false, true],
    'Achsenende 07:30 genau auf dem Aufgang zählt noch nicht');
  assert.deepEqual([s.t.p2Morgen(LT(20, 0), null), s.t.p2Morgen(LT(20, 0), { rise: '--:--', set: '--:--' })], [false, false], 'ohne Aufgang nie');
  umschalten('0');
  assert.equal(s.t.p2Morgen(LT(20, 0), sonne('07:29')), false, 'nächste 6 h um 20:00: Achse bis 01:30');
  umschalten('6');
  const auf = s.t.p2Tag(LT(20, 0)).sun.rise;
  assert.ok(auf > '07:30' && auf < '08:30', 'Aufgang ' + auf);
  s.t.briefing().thermik = { von: '12:00', bis: '14:00', dauer: 3 };
  s.t.ai().dabs = clone(V_DABS.innen);
  s.t.ai().data = hbMit(A_HEUTE({ datum: '2026-12-07', von: '15:00', bis: '16:00' }), B_NICHTS);
  const hin = (t) => {
    s.clock.now = t; umschalten(ansicht); s.t.renderBriefing();
    return ['DABS', 'ED-R 132', 'Thermik'].map((x) => band(s, x).hin);
  };
  const MORGEN = ['morgen noch nicht bekannt', 'morgen noch nicht bekannt', 'nur für heute berechnet'];
  assert.deepEqual(hin(LT(20, 29)), ['in 6 bis 12 h nichts aktiv', 'in 6 bis 12 h nichts gemeldet', 'nicht im Zeitraum'], '20:29: Achse bis 07:30');
  assert.deepEqual(hin(LT(20, 30)), MORGEN, '20:30: Achse bis 08:30');
  assert.deepEqual(hin(LT(23, 59)), MORGEN);
  // ED-R 132: auch «nicht aktiv gemeldet» gilt nur für heute; mit Balken (Fixture: A bis 11.12.) steht der Hinweis daneben
  s.t.ai().data = hbMit(A_HEUTE({ kein_schiessen: true }), B_NICHTS);
  assert.equal(hin(LT(20, 30))[1], 'morgen noch nicht bekannt');
  s.t.ai().data = clone(AI);
  hin(LT(20, 30));
  assert.deepEqual([band(s, 'ED-R 132').balken, band(s, 'ED-R 132').hin], [[{ th: false, l: '0.0', w: '100.0' }], 'morgen noch nicht bekannt']);
  // DABS ebenso neben einem Balken: ein Fenster von heute, das bis morgen 03:00 reicht (Achse 02:30 bis 08:30)
  s.t.ai().dabs = dabsMit((e) => { LSR9(e).ausserhalb = null; LSR9(e).fenster = [['2026-12-08T22:00:00+00:00', '2026-12-09T02:00:00+00:00']]; });
  hin(LT(20, 30));
  assert.deepEqual([band(s, 'DABS').balken, band(s, 'DABS').hin], [[{ th: false, l: '0.0', w: '8.3' }], 'morgen noch nicht bekannt'],
    'DABS: Hinweis auch neben dem Balken');
  s.t.ai().dabs = clone(V_DABS.innen);
  s.t.ai().data = hbMit(undefined, undefined, '2026-12-07T13:31:02+00:00');
  assert.equal(hin(LT(20, 30))[1], 'kein Auszug von heute', 'Vorrang');
  s.t.ai().data = hbMit({ ok: false, fehler: 'x' }, B_NICHTS);
  assert.equal(hin(LT(20, 30))[1], 'nicht auswertbar', 'Vorrang');
  // DABS: Vorrang der Störungshinweise; «keine Einträge» weicht dem Hinweis auf morgen
  const mit = (dabs, data) => { s.t.ai().dabs = dabs; s.t.ai().data = data; return hin(LT(20, 30))[0]; };
  const gestern = clone(AI); gestern.dabs.datum = '2026-12-07';
  const kaputt = clone(AI); kaputt.dabs.ok = false;
  assert.equal(mit(clone(V_DABS.unlesbar), clone(AI)), 'Zeit nicht lesbar');
  assert.equal(mit(null, clone(AI)), 'Zeiten im Briefing');
  assert.equal(mit(null, gestern), 'kein Auszug von heute');
  assert.equal(mit(null, kaputt), 'nicht auswertbar');
  assert.equal(mit(Object.assign(clone(DABS), { leer: true, eintraege: [] }), clone(AI)), 'morgen noch nicht bekannt');
  s.t.ai().dabs = clone(DABS);
  umschalten('0');
  s.t.ai().data = hbMit(A_HEUTE({ datum: '2026-12-07', von: '15:00', bis: '16:00' }), B_NICHTS);
  assert.deepEqual(hin(LT(20, 30)), ['in den nächsten 6 h nichts aktiv', 'in den nächsten 6 h nichts gemeldet', 'nicht im Zeitraum'],
    'nächste 6 h um 20:30: nichts von morgen');
  assert.deepEqual(s.errors, []);
});

test('Regel «morgen» in der Ansicht nächste 6 h: am 08.12. den ganzen Tag nie; vor Mitternacht an keinem Tag des Jahres ' +
  '(frühester Aufgang in Hütten nach 05:30)', async () => {
  const s = seite();
  await tick();
  s.t.briefing().thermik = { von: '12:00', bis: '14:00', dauer: 3 };
  const MORGEN = ['morgen noch nicht bekannt', 'nur für heute berechnet'];
  for (let t = LT(0, 0); t < LT(0, 0, 1); t += 10 * MIN) {
    s.clock.now = t;
    s.t.renderBriefing();
    const wo = new Date(t).toISOString();
    assert.equal(s.t.p2Morgen(t, s.t.p2Tag(t).sun), false, wo);
    assert.ok(['DABS', 'ED-R 132', 'Thermik'].every((x) => !MORGEN.includes(band(s, x).hin)), wo);
  }
  const tage = [];
  for (let d = 0; d < 365; d++) {
    const t = Date.UTC(2026, 0, 1 + d, 21, 45);                 // Sommer 23:45, Winter 22:45 Ortszeit
    s.clock.now = t;
    if (s.t.p2Morgen(t, s.t.p2Tag(t).sun)) tage.push(new Date(t).toISOString().slice(5, 10));
  }
  assert.deepEqual(tage, []);
});

test('Robust: kaputtes ai.dabs lässt nur das DABS-Band weg; ein Fehler beim Schreiben des Zeitstrahls lässt die Ampel stehen', async () => {
  const s = seite();
  await tick();
  const vorher = s.bar();
  assert.ok(vorher.length > 0);
  Object.defineProperty(s.t.ai(), 'dabs', { get() { throw new Error('kaputt'); }, configurable: true });
  s.zeit().innerHTML = '';
  s.els['briefing-bar'].innerHTML = '';
  s.t.renderBriefing();
  assert.equal(s.bar(), vorher, 'Ampel unverändert gezeichnet');
  assert.deepEqual(strahl(s).baender.map((b) => b.titel), ['Thermik', 'ED-R 132'], 'nur das DABS-Band fehlt');
  // Zeitstrahl wirft beim Schreiben: Ampel trotzdem
  Object.defineProperty(s.zeit(), 'innerHTML', { get() { return ''; }, set() { throw new Error('DOM'); }, configurable: true });
  s.els['briefing-bar'].innerHTML = '';
  s.clock.now += MIN;
  s.t.renderBriefing();
  assert.ok(s.bar().length > 0, 'Ampel gezeichnet');
  assert.deepEqual(s.errors, []);
});

test('loadAi zeichnet die Bänder mit den neuen Daten (DABS aus dem Speicher, nicht aus dem Briefing)', async () => {
  const ai = spaeter(), dabs = spaeter();
  const s = seite({ netz: netzVon({ ai: ai.p, dabs: dabs.p }) });
  await tick();
  assert.deepEqual(strahl(s).baender.map((b) => b.titel), ['Thermik']);
  ai.ja(AI);
  dabs.ja(V_DABS.innen);
  await tick();
  const b = band(s, 'DABS');
  assert.deepEqual([b.balken, b.hin], [[{ th: false, l: '0.0', w: '50.0' }], null], 'LSR9 bis 17:30 Ortszeit aus dem Speicher');
  assert.ok(band(s, 'ED-R 132'));
});

/* ════════ Verlauf ════════ */
test('Verlauf: ohne Datei (404) oder mit falschem Schema Karte aus und keine Verbindungszeile; Sensorausfall und unmögliche Werte ohne Stand; ' +
  'Speicher bei Fehlabruf', async () => {
  let s = seite({ netz: netzVon({ verlauf: { __status: 404 } }) });
  await tick();
  assert.equal(s.el('p2-verlauf-card').style.display, 'none');
  assert.equal(s.store.m.has('edsf-p1-verlauf'), false);
  assert.ok(!s.bar().includes('brf-netz'), 'keine Verbindungszeile');
  s = seite({ netz: netzVon({ verlauf: { schema_version: 2, punkte: [] } }) });
  await tick();
  assert.equal(s.el('p2-verlauf-card').style.display, 'none');
  // Station meldet Sensorausfall: nur die Punkte der Datei (letzter 13:25 UTC)
  s = seite({ netz: netzVon({ gauge: GAUGE_AUSFALL }) });
  await tick();
  assert.equal(s.el('p2-verlauf-card').style.display, '');
  assert.ok(s.el('p2-verlauf').innerHTML.includes('<div class="p2-vl-text">zuletzt 14:25: Wind 6 kt, Böen 14 kt, Spread 1,3 K</div>'));
  // Stand mit unmöglichem Wind (wspeed «999» bzw. «-3» km/h): weggelassen (Bereich im Kern); unmögliche Böe: Stand ohne Böe
  for (const wspeed of ['999', '-3']) {
    s = seite({ netz: netzVon({ gauge: Object.assign(clone(GAUGE_OK), { wspeed }) }) });
    await tick();
    assert.ok(s.el('p2-verlauf').innerHTML.includes('<div class="p2-vl-text">zuletzt 14:25: Wind 6 kt, Böen 14 kt, Spread 1,3 K</div>'), wspeed);
    assert.ok(s.el('p2-verlauf').innerHTML.includes('>15 kt</text>'), wspeed + ': Skala der Datei');
  }
  s = seite({ netz: netzVon({ gauge: Object.assign(clone(GAUGE_OK), { wgust: '999' }) }) });
  await tick();
  assert.ok(s.el('p2-verlauf').innerHTML.includes('<div class="p2-vl-text">zuletzt 14:30: Wind 11 kt, Spread 0,9 K</div>'));
  // Fehlabruf: der gespeicherte Stand (keep.verlauf 240 min) gilt
  s = seite({ store: mkStore({ 'edsf-p1-verlauf': eintrag(NOW - 230 * MIN, VERLAUF) }), netz: netzVon({ verlauf: null }) });
  await tick();
  assert.equal(s.el('p2-verlauf-card').style.display, '');
  s = seite({ store: mkStore({ 'edsf-p1-verlauf': eintrag(NOW - 241 * MIN, VERLAUF) }), netz: netzVon({ verlauf: null }) });
  await tick();
  assert.equal(s.el('p2-verlauf-card').style.display, 'none', 'älter als 240 min: verworfen');
  // ohne Datei, aber mit Station: keine Karte (ein Punkt allein ist kein Verlauf)
  s = seite({ netz: netzVon({ verlauf: null }) });
  await tick();
  assert.equal(s.el('p2-verlauf-card').style.display, 'none');
});

test('KI-Fenster schliessen: Fokus zurück auf den Knopf im Kopf, ohne die Seite zu rollen (Zeitstrahl im Wetter-Panel)', () => {
  ['closeAiModal', 'closeDaModal'].forEach((name) => {            // closeDaModal: Rechenweg Dichtehöhe (28.12.2026), Knopf in der Kachel
    const i = SRC.indexOf('    function ' + name + '() {'), j = SRC.indexOf('\n    }\n', i);
    assert.ok(i >= 0 && j > i, name);
    const f = SRC.slice(i, j);
    assert.equal(f.split("      if (b) b.focus({ preventScroll: true });").length, 2, f);
    assert.ok(!/\.focus\(\)/.test(f), 'kein focus() ohne preventScroll: ' + f);
  });
  assert.equal(SRC.split('      if (x) x.focus({ preventScroll: true });').length, 2, 'openDaModal: Fokus auf das ×');
  assert.equal(SRC.split('.focus({ preventScroll: true })').length, 4, 'nur in closeAiModal, openDaModal und closeDaModal');
});
