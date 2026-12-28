// Paket 1 (08.12.2026), Seite EDSF: Kameras (Status vor Bild, Adresse mit t=lastChange, Statusausfall, Ladefehler,
// Erstladung, Flugzeughalle), Lader mit letztem gutem Stand (Start aus dem Speicher, Fehlabruf, Schnittstelle des
// Rechners, eine Open-Meteo-Abfrage), Pistendiagramm, Verbindungszeile,
// Minutentakt, Rückkehr in den Tab, Sonnenzeile mit «Flugtag bis», Punkt 13 (avgbearing), Punkt 15 (Sensorausfall,
// Entscheid E2) mit der Stationsdatei vom 08.12.2026 als Fixture, Schrift; dazu Mutationsproben. Nachbesserung
// (08.12.2026): keine «Jetzt»-Zeile mehr, wieder der Böen-Chip (nicht veraltet, nicht bei Sensorausfall); Erstladung
// wartet höchstens 300 ms, kein Bild wird beim Start zweimal geladen.
// Vorbild: tests/paket1-seite.test.js im Repo LSZK-Webcams (gleicher Aufbau; ohne Wangen-Lachen, EDSF hat keine Karte
// im 5-Minuten-Raster). Kamerateil: Ausschnitt der Seite mit gestelltem DOM, Bildern, Zeitgebern und fetch. Übriges: das
// ganze Hauptskript mit gestelltem DOM (Rauchtest), gestellter Uhr, localStorage und Netz; für den Test hängt es eine
// Liste interner Funktionen an window.__t (nur im ausgewerteten Text, nicht in der Datei).
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
function cut(from, to, src) {
  src = src || SRC;
  const a = src.indexOf(from);
  if (a < 0 || src.indexOf(from, a + 1) >= 0) throw new Error('Anker in index.html fehlt oder ist nicht eindeutig: ' + from);
  const b = src.indexOf(to, a);
  if (b < 0) throw new Error('Endanker in index.html fehlt: ' + to);
  return src.slice(a, b);
}
const datei = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const clone = (o) => JSON.parse(JSON.stringify(o));
const MIN = 60000;
const NOW = Date.parse('2026-12-08T13:40:00Z');                 // 14:40 in Hütten; Datendateien des Repos vom selben Tag
const GRAU = '#64748b', GRUEN = '#10b981', GELB = '#f59e0b', ROT = '#ef4444';
const tick = async (n) => { for (let i = 0; i < (n || 8); i++) await new Promise((r) => setImmediate(r)); };
function mkStore(init) {
  const m = new Map(Object.entries(init || {}));
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
const eintrag = (t, d) => JSON.stringify({ v: 1, t, d });

/* ════════ Kameras ════════ */
const CAM_CODE = cut('    var P1 = { ', '    /* ── Sonnenzeile mit Restzeit');
const K1 = 'https://wsrv.nl/?url=www.lgh-platz.de/cam/cam21.jpg', K2 = 'https://wsrv.nl/?url=www.lgh-platz.de/cam/cam51.jpg';
const ANZEIGE = '&w=900&h=506&fit=cover&output=webp&q=75';
function classes(init) {
  const s = new Set(init);
  return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), contains: (c) => s.has(c), list: () => [...s].sort() };
}
function camEnv(o) {
  o = o || {};
  const clock = { now: o.now || NOW };
  class TickDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  function card(attrs) {
    const dot = { classList: classes(['status-dot']), title: '' };
    const header = { dot, ts: null };
    header.querySelector = (sel) => (sel === '.cam-timestamp' ? header.ts : (sel === '.status-dot' ? dot : null));
    header.insertBefore = (span) => { header.ts = span; };
    header.appendChild = (span) => { header.ts = span; };
    const container = { classList: classes(['media-container']) };
    const c = { querySelector: header.querySelector };
    const img = {
      tagName: 'IMG', attrs: Object.assign({}, attrs), dataset: {}, style: {},
      classList: classes(['live-cam']), src: 'data:image/gif;base64,R0lG',
      getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; },
      setAttribute(n, v) { this.attrs[n] = v; },
      closest(sel) { return sel === '.cam-card' ? c : (sel === '.media-container' ? container : null); }
    };
    return { img, header, dot, container };
  }
  const cams = [card({ 'data-src': K1 }), card({ 'data-src': K2 })];
  if (o.halle) cams.push(card({ 'data-status-key': 'halle' }));  // Flugzeughalle, gesperrt (ohne data-src)
  const created = [], pending = [], intervals = [], timers = [], listeners = {}, calls = [];
  class FakeImage { constructor() { this.srcs = []; created.push(this); } set src(v) { this.srcs.push(v); } get src() { return this.srcs[this.srcs.length - 1]; } }
  let ioCb = null;
  class IO { constructor(cb) { ioCb = cb; } observe() {} }
  const lastEl = { textContent: '–' };
  const document = {
    hidden: false, getElementById: (id) => (id === 'last-refresh' ? lastEl : null), createElement: () => ({ className: '', textContent: '', title: '' }),
    querySelectorAll: (sel) => (sel === '.cam-header' ? cams.map((c) => c.header) : (sel === 'img.live-cam' ? cams.map((c) => c.img) : [])),
    addEventListener: (ev, f) => { listeners[ev] = f; }
  };
  const store = o.store || mkStore();
  const env = {
    Image: FakeImage, Date: TickDate, IntersectionObserver: IO, document, localStorage: store,
    fetch: (url) => new Promise((res, rej) => pending.push({ url, res, rej })),
    setInterval: (f, ms) => intervals.push({ f, ms }),
    setTimeout: (f, ms) => { timers.push({ f, ms, an: clock.now + ms, aktiv: true }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].aktiv = false; },
    ai: { loadedAt: clock.now }, wxLoadedAt: o.wxLoadedAt || 0,
    loadAi: () => calls.push('loadAi'), loadWetter: () => calls.push('loadWetter'), loadOpenMeteo: () => calls.push('loadOpenMeteo'),
    renderBriefing: () => calls.push('renderBriefing'), renderSun: () => calls.push('renderSun')
  };
  new Function(...Object.keys(env), o.code || CAM_CODE).call({}, ...Object.values(env));
  const api = {
    clock, cams, created, pending, intervals, timers, listeners, lastEl, store, calls, document,
    img: (i) => cams[i].img, ts: (i) => (cams[i].header.ts ? cams[i].header.ts.textContent : null), dot: (i) => cams[i].dot,
    show: () => ioCb(cams.map((c) => ({ isIntersecting: true, target: c.img }))),
    hide: (i) => ioCb([{ isIntersecting: false, target: cams[i].img }]),   // Karte i verlässt den sichtbaren Bereich
    zeig: (i) => ioCb([{ isIntersecting: true, target: cams[i].img }]),
    // Statusabfrage beantworten: Objekt = HTTP 200, null = HTTP 503 (status: die nächste; antwort: eine bestimmte)
    antwort: async (p, s) => {
      assert.ok(p && p.url.startsWith('data/cam-status.json?t='), 'erwartet Statusabfrage, nicht ' + (p && p.url));
      p.res(s === null ? { ok: false, status: 503, json: () => Promise.reject(new Error('503')) } : { ok: true, status: 200, json: () => Promise.resolve(clone(s)) });
      await tick();
    },
    status: (s) => api.antwort(pending.shift(), s),
    takt: async (s) => { intervals.find((x) => x.ms === 90000).f(); await api.status(s); },
    fire: async (ms) => { timers.forEach((t) => { if (t.aktiv && t.ms === ms) { t.aktiv = false; t.f(); } }); await tick(); },
    // Uhr um ms vorstellen; fällige Zeitgeber laufen nach ihrer Fälligkeit, die Uhr steht dabei auf ihrer Zeit
    laufe: async (ms) => {
      const bis = clock.now + ms;
      for (let t; (t = timers.filter((x) => x.aktiv && x.an <= bis).sort((a, b) => a.an - b.an)[0]);) {
        clock.now = Math.max(clock.now, t.an);
        t.aktiv = false;
        t.f();
        await tick();
      }
      clock.now = bis;
      await tick();
    }
  };
  return api;
}
const ST = (a, b, h) => Object.assign({ [K1]: { hash: 'a', lastChange: a, source: 'origin' }, [K2]: { hash: 'b', lastChange: b, source: 'origin' } },
  h ? { halle: { hash: 'h', lastChange: h, source: 'origin' } } : {});
const T1 = NOW - 12 * MIN, T2 = NOW - 3 * MIN;
const WARTE = 300;                                              // CAM_WARTE_MS der Seite; im Test fest (Mutationsprobe 2000 ms)

async function camStatusVorBild(code) {
  const e = camEnv({ code });
  e.show();
  await tick();
  assert.equal(e.created.length, 0, 'kein Bild vor dem Status');
  await e.status(ST(T1, T2));
  assert.equal(e.created.length, 2);
  assert.equal(e.created[0].src, K1 + ANZEIGE + '&t=' + T1, 'Adresse mit der Änderungszeit');
  assert.equal(e.created[1].src, K2 + ANZEIGE + '&t=' + T2);
  e.created.forEach((i) => i.onload());
  assert.deepEqual([e.img(0).src, e.img(0).dataset.loadedChange, e.ts(0), e.dot(0).classList.list()],
    [e.created[0].src, String(T1), 'vor 12 min', ['age-yellow', 'status-dot']]);
  assert.notEqual(e.lastEl.textContent, '–', 'Letzter Refresh gesetzt');
  assert.ok(e.store.m.has('edsf-p1-cam'), 'Status gespeichert');
  // unveränderter Status: kein neues Bild, nur das Alter
  e.clock.now += 2 * MIN;
  await e.takt(ST(T1, T2));
  assert.equal(e.created.length, 2, 'unverändert: kein neues Bild');
  assert.equal(e.ts(0), 'vor 14 min');
  return e;
}
test('Kameras: erst der Status, dann das Bild; Adresse endet auf &t=<lastChange>; unveränderter Status lädt nicht', () => camStatusVorBild());

async function camStatusFehler(code) {
  const e = await camStatusVorBild(code);
  e.lastEl.textContent = 'MARKE';
  for (let n = 1; n <= 2; n++) {
    e.clock.now += 90000;
    await e.takt(null);
    assert.equal(e.created.length, 2, n + '. Statusfehler: kein Bild lädt');
    assert.equal(e.lastEl.textContent, 'MARKE', 'Letzter Refresh bleibt');
    assert.equal(e.img(0).src, e.created[0].src, 'Bild bleibt');
  }
  assert.equal(e.ts(0), 'vor 17 min', 'Alter neu gerechnet');
  // dritter Fehlschlag in Folge: wieder zeitgesteuert mit frischer Adresse
  e.clock.now += 90000;
  await e.takt(null);
  assert.equal(e.created.length, 4, 'dritter Fehler lädt zeitgesteuert');
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + e.clock.now);
  assert.equal(e.lastEl.textContent, 'MARKE');
  e.created.slice(2).forEach((i) => i.onload());
  // jeder weitere Fehlschlag lädt wieder mit der Uhrzeit, auch wenn das Rückfallbild schon da ist (Prüfung, Punkt 2)
  e.clock.now += 90000;
  await e.takt(null);
  assert.deepEqual(adressen(e).slice(4), [K1 + ANZEIGE + '&t=' + e.clock.now, K2 + ANZEIGE + '&t=' + e.clock.now], 'vierter Fehler lädt wieder');
  const S = e.clock.now;
  e.created.slice(4).forEach((i) => i.onload());
  // Status wieder da: Zähler zurück. Er ist nach dem Rückfallbild (Uhrzeit S) abgerufen: ein anderer Stand als der
  // angezeigte lädt einmal mit t=lastChange, auch wenn lastChange vor S liegt (Nachbesserung); der gleiche nicht
  e.clock.now += 90000;
  await e.takt(ST(T1 + 9 * MIN, T2));
  assert.equal(e.created.length, 7, 'anderer Stand lädt einmal, gleicher nicht');
  assert.equal(e.created[6].src, K1 + ANZEIGE + '&t=' + (T1 + 9 * MIN));
  e.created[6].onload();
  assert.deepEqual([e.img(0).dataset.loadedChange, e.ts(0)], [String(T1 + 9 * MIN), 'vor 12 min']);
  assert.notEqual(e.lastEl.textContent, 'MARKE');
  e.clock.now += 90000;
  await e.takt(ST(S + MIN, T2));
  assert.equal(e.created.length, 8, 'jüngerer Stand: lädt');
  assert.equal(e.created[7].src, K1 + ANZEIGE + '&t=' + (S + MIN));
}
test('Kameras: Statusausfall lädt kein Bild, «Letzter Refresh» bleibt, Alter neu; ab dem dritten Fehlschlag zeitgesteuert', () => camStatusFehler());

async function camLadefehler(code) {
  const e = await camStatusVorBild(code);
  const alt = e.created[0].src;
  e.clock.now += 90000;
  const T3 = e.clock.now - MIN;
  await e.takt(ST(T3, T2));
  assert.equal(e.created.length, 3);
  const f = e.created[2];
  assert.equal(f.src, K1 + ANZEIGE + '&t=' + T3);
  assert.ok(e.img(0).classList.contains('loaded'), 'angezeigtes Bild bleibt beim Nachladen');
  f.onerror();
  assert.deepEqual(f.srcs, [K1 + ANZEIGE + '&t=' + T3, K1 + ANZEIGE + '&t=' + e.clock.now], 'einmal sofort mit frischer Adresse nachgefasst');
  f.onerror();
  assert.equal(e.img(0).src, alt, 'altes Bild bleibt');
  assert.equal(e.img(0).dataset.loadError, '1');
  assert.deepEqual(e.dot(0).classList.list(), ['age-red', 'status-dot'], 'Punkt rot');
  assert.equal(e.dot(0).title, 'Bild konnte nicht geladen werden – angezeigt wird das Bild von 14:28');
  assert.equal(e.ts(0), 'vor 15 min', 'Alter des angezeigten Bildes (14:28), nicht des Status (14:40)');
  // nächster Takt: erneuter Versuch, Erfolg löscht den Fehler
  e.clock.now += 90000;
  await e.takt(ST(T3, T2));
  assert.equal(e.created.length, 4);
  e.created[3].onload();
  assert.deepEqual([e.img(0).dataset.loadError, e.dot(0).title, e.ts(0), e.img(0).dataset.loadedChange], ['', '', 'vor 2 min', String(T3)]);
  // ohne angezeigtes Bild: Ersatzbild wie bisher
  const n = camEnv({ code });
  n.show();
  await n.status(ST(T1, T2));
  n.created[0].onerror();
  n.created[0].onerror();
  assert.ok(n.img(0).src.startsWith('data:image/svg+xml'), 'Ersatzbild');
  assert.notEqual(n.img(0).dataset.loadError, '1');
}
test('Kameras: Ladefehler fasst einmal nach; altes Bild bleibt, Punkt rot mit Hinweis, Alter des angezeigten Bildes; ohne Bild Ersatzbild', () => camLadefehler());

test('Kameras ohne Statuseintrag wie bisher: Adresse mit der Uhrzeit, Alter unbekannt; Notschalter bildZeit; Ausschnitt (data-crop) bleibt', async () => {
  const e = camEnv();
  e.show();
  await e.status({});
  assert.equal(e.created[0].src, K1 + ANZEIGE + '&t=' + NOW);
  e.created[0].onload();
  assert.deepEqual([e.ts(0), e.dot(0).classList.list()], ['', ['age-unknown', 'status-dot']]);
  // P1.bildZeit = false: Adresse mit der Uhrzeit, Alter weiter aus dem Status
  const b = camEnv({ code: CAM_CODE.replace('speicher: true, bildZeit: true,', 'speicher: true, bildZeit: false,') });
  b.show();
  await b.status(ST(T1, T2));
  assert.equal(b.created[0].src, K1 + ANZEIGE + '&t=' + NOW);
  b.created[0].onload();
  assert.deepEqual([b.ts(0), b.img(0).dataset.loadedChange], ['vor 12 min', String(T1)]);
  // Panorama-Ausschnitt: Adresse mit Ausschnitt, auch beim Nachfassen
  const c = camEnv();
  c.img(0).dataset.crop = 'cx=770&cy=0&cw=800&ch=450&precrop';
  c.show();
  await c.status(ST(T1, T2));
  c.created[0].onerror();
  assert.deepEqual(c.created[0].srcs, [K1 + '&cx=770&cy=0&cw=800&ch=450&precrop' + ANZEIGE + '&t=' + T1,
    K1 + '&cx=770&cy=0&cw=800&ch=450&precrop' + ANZEIGE + '&t=' + NOW]);
});

test('Kameras: Erstladung mit gespeichertem Status bis 15 min sofort, älter nach 300 ms mit dem gespeicherten, ohne Speicher mit der Uhrzeit', async () => {
  const T0 = NOW - 20 * MIN;                                   // Statusdatei lebt (jüngstes lastChange bis 30 min)
  const frisch = camEnv({ store: mkStore({ 'edsf-p1-cam': eintrag(NOW - 10 * MIN, ST(T0, T0)) }) });
  frisch.show();
  await tick();
  assert.equal(frisch.created.length, 2, 'sofort, vor der Antwort');
  assert.equal(frisch.created[0].src, K1 + ANZEIGE + '&t=' + T0);
  frisch.created[0].onload();
  assert.equal(frisch.ts(0), 'vor 20 min', 'Alter aus dem gespeicherten Status');
  const alt = camEnv({ store: mkStore({ 'edsf-p1-cam': eintrag(NOW - 20 * MIN, ST(T0, T0)) }) });
  alt.show();
  await alt.laufe(WARTE - 1);
  assert.equal(alt.created.length, 0, 'wartet auf den Status');
  await alt.laufe(1);
  assert.equal(alt.created.length, 2, 'nach 300 ms');
  assert.equal(alt.created[0].src, K1 + ANZEIGE + '&t=' + T0, 'mit dem gespeicherten Status jeden Alters');
  const ohne = camEnv();
  ohne.show();
  await ohne.laufe(WARTE);
  assert.equal(ohne.created[0].src, K1 + ANZEIGE + '&t=' + (NOW + WARTE), 'ohne Speicher wie bisher mit der Uhrzeit');
  // kommt der Status später doch noch (sein Abruf begann vor dem Bild): übernommen statt ein zweites Mal geladen
  // (Nachbesserung)
  await ohne.status(ST(T1, T2));
  assert.equal(ohne.created.length, 2);
});

async function camSperre(code) {
  const e = await camStatusVorBild(code);
  e.clock.now += 90000;
  await e.takt(ST(NOW, T2));
  assert.equal(e.created.length, 3);
  e.clock.now += 30000;
  await e.takt(ST(NOW, T2));
  assert.equal(e.created.length, 3, 'derselbe Stand: unter 60 s kein zweiter Versuch');
  e.clock.now += 5000;
  await e.takt(ST(NOW + MIN, T2));
  assert.equal(e.created.length, 4, 'neuerer Stand: sofort ein neuer Versuch, auch unter 60 s');
  assert.equal(e.created[3].src, K1 + ANZEIGE + '&t=' + (NOW + MIN));
  e.created[2].onload();                                      // überholte Antwort
  assert.equal(e.img(0).src, e.created[0].src, 'überholte Antwort ohne Wirkung');
  e.created[3].onload();
  assert.equal(e.img(0).dataset.loadedChange, String(NOW + MIN));
  e.created[2].onerror();                                     // überholter Fehlschlag
  e.created[2].onerror();
  assert.deepEqual([e.img(0).dataset.loadError, e.img(0).src], ['', e.created[3].src], 'überholter Fehlschlag ohne Wirkung');
  return e;
}
async function camRueckkehr(code) {
  const e = await camSperre(code);
  // Rückkehr: Kameras, Prognose, Ampel und Sonnenzeile; Messwerte erst nach 5 min, das Briefing nach 10 min
  e.calls.length = 0;
  e.listeners.visibilitychange();
  assert.ok(e.pending.some((p) => p.url.startsWith('data/cam-status.json?t=')));
  assert.deepEqual(e.calls, ['loadOpenMeteo', 'renderBriefing', 'renderSun']);
  e.clock.now = NOW + 10 * MIN + 1;                           // ai.loadedAt = NOW
  e.calls.length = 0;
  e.listeners.visibilitychange();
  assert.deepEqual(e.calls, ['loadAi', 'loadOpenMeteo', 'renderBriefing', 'renderSun']);
  // Messwerte: geladen vor mehr als 5 min -> neu; vor 5 min oder weniger -> nicht
  const w = camEnv({ code, wxLoadedAt: NOW - 5 * MIN - 1 });
  w.listeners.visibilitychange();
  assert.deepEqual(w.calls, ['loadWetter', 'loadOpenMeteo', 'renderBriefing', 'renderSun']);
  const v = camEnv({ code, wxLoadedAt: NOW - 5 * MIN });
  v.listeners.visibilitychange();
  assert.deepEqual(v.calls, ['loadOpenMeteo', 'renderBriefing', 'renderSun']);
  // Tab geht in den Hintergrund: nichts
  const h = camEnv({ code, wxLoadedAt: NOW - 60 * MIN });
  h.clock.now += 20 * MIN;
  h.document.hidden = true;
  const vorher = h.pending.length;
  h.listeners.visibilitychange();
  assert.deepEqual([h.pending.length, h.calls], [vorher, []]);
}
test('Kameras: Laufnummer gegen überholte Antworten; Sperre 60 s nur für denselben Stand; Rückkehr in den Tab (Briefing nach 10 min, Messwerte nach 5 min)', () => camRueckkehr());

test('Kameras: gespeicherter Status A lädt noch, Status B mit neuerem Stand kommt: sofort ein neuer Versuch', async () => {
  const T0 = NOW - 5 * MIN;
  const e = camEnv({ store: mkStore({ 'edsf-p1-cam': eintrag(NOW - 2 * MIN, ST(T0, T0)) }) });
  e.show();
  await tick();
  assert.equal(e.created.length, 2, 'sofort mit dem gespeicherten Status');
  await e.status(ST(T0 + 3 * MIN, T0));
  assert.equal(e.created.length, 3, 'neuer Stand für K1: nicht bis zum nächsten Takt warten');
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + (T0 + 3 * MIN));
  e.created[0].onload();
  assert.equal(e.img(0).dataset.p1Bild, undefined, 'überholt');
  e.created[2].onload();
  assert.equal(e.img(0).dataset.loadedChange, String(T0 + 3 * MIN));
  // K2 lädt noch mit demselben Stand: der Takt startet keinen zweiten Versuch
  e.clock.now += 30000;
  await e.takt(ST(T0 + 3 * MIN, T0));
  assert.equal(e.created.length, 3);
});

async function camUeberholt(code) {
  const e = await camStatusVorBild(code);
  e.clock.now += 90000;
  e.intervals.find((x) => x.ms === 90000).f();                 // Takt: Abruf A
  e.clock.now += 5000;
  e.listeners.visibilitychange();                              // Rückkehr: Abruf B
  const [a, b] = [e.pending.shift(), e.pending.shift()];
  await e.antwort(b, ST(T1 + 10 * MIN, T2));
  assert.equal(e.created.length, 3);
  e.created[2].onload();
  await e.antwort(a, ST(T1, T2));                              // die ältere Antwort zuletzt
  assert.equal(e.created.length, 3, 'kein Bild mit dem älteren Stand');
  assert.equal(e.img(0).dataset.loadedChange, String(T1 + 10 * MIN));
  assert.equal(JSON.parse(e.store.m.get('edsf-p1-cam')).d[K1].lastChange, T1 + 10 * MIN, 'Speicher hält den neueren Status');
  e.clock.now += 90000;
  await e.takt(ST(T1 + 10 * MIN, T2));
  assert.equal(e.created.length, 3, 'camStatus nicht zurückgefallen: nichts nachzuladen');
  assert.equal(e.ts(0), 'vor 7 min');
}
test('Kameras: Takt und Rückkehr überlappen, die ältere Antwort kommt zuletzt: Status und Speicher fallen nicht zurück', () => camUeberholt());

async function camRueckfall(code) {
  const e = camEnv({ code });
  e.show();
  await e.status(null);                                        // Erstabruf scheitert
  assert.equal(e.lastEl.textContent, '–', '«Letzter Refresh» bleibt beim gescheiterten Erstabruf');
  assert.equal(e.created.length, 2, 'gescheiterter Erstabruf: Bilder sofort mit der Uhrzeit');
  e.created.forEach((i) => i.onload());
  // dreimal kurz nacheinander in den Tab zurück, alles scheitert: kein Rückfall nach Sekunden
  for (let n = 0; n < 3; n++) {
    e.clock.now += 5000;
    e.listeners.visibilitychange();
    await e.status(null);
  }
  assert.equal(e.created.length, 2, 'vier Fehlschläge in 15 s: kein Rückfall');
  // zwei Takte nach dem ersten Fehlschlag: Rückfall mit frischer Adresse
  e.clock.now = NOW + 2 * 90000;
  await e.takt(null);
  assert.equal(e.created.length, 4, 'nach zwei Takten');
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + e.clock.now);
  e.created.slice(2).forEach((i) => i.onload());
  // Erfolg setzt den Zähler zurück: danach erst wieder drei Fehlschläge über zwei Takte. Der Status ist nach dem
  // zeitgesteuerten Bild abgerufen: seine Stände laden, auch wenn sie älter sind als das Bild (Nachbesserung)
  e.clock.now += 90000;
  await e.takt(ST(T1, T2));
  assert.equal(e.created.length, 6);
  e.created.slice(4).forEach((i) => i.onload());
  assert.notEqual(e.lastEl.textContent, '–');
  for (let n = 1; n <= 2; n++) {
    e.clock.now += 90000;
    await e.takt(null);
    assert.equal(e.created.length, 6, n + '. Fehlschlag nach einem Erfolg: kein Rückfall');
  }
  e.clock.now += 90000;
  await e.takt(null);
  assert.equal(e.created.length, 8, 'dritter Fehlschlag, zwei Takte nach dem ersten: Rückfall');
}
test('Kameras: Rückfall erst nach drei Fehlschlägen über mindestens 1,5 Takte (Rückkehr zählt, löst ihn nicht nach Sekunden aus); Erfolg setzt zurück', () => camRueckfall());

// Grenze 1,5 Takte: der dritte Fehlschlag im Takt zählt auch, wenn er etwas früher eintrifft (Zeitlimit 15 s gegen
// sofortigen Netzfehler); drei Fehlschläge in rascher Folge lösen keinen Rückfall aus
async function camGeladen(code) {
  const e = camEnv({ code });
  e.show();
  await e.status(ST(T1, T2));
  e.created.forEach((i) => i.onload());
  return e;
}
async function camRueckfallGrenze(code) {
  // (a) Fehlschläge bei t0, t0 + ein Takt, t0 + zwei Takte − 10 s: Rückfall
  const a = await camGeladen(code);
  const t0 = NOW + 90000;
  a.clock.now = t0; await a.takt(null);
  a.clock.now = t0 + 90000; await a.takt(null);
  assert.equal(a.created.length, 2, 'zwei Fehlschläge: kein Rückfall');
  a.clock.now = t0 + 2 * 90000 - 10000; await a.takt(null);
  assert.equal(a.created.length, 4, 'dritter Fehlschlag 10 s vor zwei Takten: Rückfall');
  assert.equal(a.created[2].src, K1 + ANZEIGE + '&t=' + a.clock.now, 'frische Adresse');
  // genau 1,5 Takte nach dem ersten Fehlschlag: Rückfall; 1 ms davor: keiner
  for (const [d, n, txt] of [[135000 - 1, 2, '1 ms vor 1,5 Takten: kein Rückfall'], [135000, 4, 'genau 1,5 Takte: Rückfall']]) {
    const g = await camGeladen(code);
    g.clock.now = t0; await g.takt(null);
    g.clock.now = t0 + 60000; await g.takt(null);
    g.clock.now = t0 + d; await g.takt(null);
    assert.equal(g.created.length, n, txt);
  }
  // (b) drei Fehlschläge innerhalb von 60 s (Takt und zweimal Rückkehr in den Tab): kein Rückfall
  const b = await camGeladen(code);
  b.clock.now = t0; await b.takt(null);
  for (const d of [20000, 59000]) {
    b.clock.now = t0 + d;
    b.listeners.visibilitychange();
    await b.status(null);
  }
  assert.equal(b.created.length, 2, 'drei Fehlschläge in 59 s: kein Rückfall');
  // (c) zwei Fehlschläge über drei Takte: kein Rückfall; erst der dritte löst ihn aus
  const c = await camGeladen(code);
  c.clock.now = t0; await c.takt(null);
  c.clock.now = t0 + 3 * 90000; await c.takt(null);
  assert.equal(c.created.length, 2, 'zwei Fehlschläge über drei Takte: kein Rückfall');
  c.clock.now = t0 + 4 * 90000; await c.takt(null);
  assert.equal(c.created.length, 4, 'dritter Fehlschlag: Rückfall');
  // (d) drei Fehlschläge über 90 s (Takt, Rückkehr in den Tab nach 30 s, nächster Takt): unter 1,5 Takten kein Rückfall
  const d = await camGeladen(code);
  d.clock.now = t0; await d.takt(null);
  d.clock.now = t0 + 30000;
  d.listeners.visibilitychange();
  await d.status(null);
  d.clock.now = t0 + 90000; await d.takt(null);
  assert.equal(d.created.length, 2, 'drei Fehlschläge über 90 s: kein Rückfall');
}
test('Kameras: Rückfallgrenze 1,5 Takte (dritter Fehlschlag 10 s vor zwei Takten zählt; drei in 60 s, drei über 90 s und zwei über drei Takte nicht)', () => camRueckfallGrenze());

// N04: Der Statusabruf beim Start hängt, ein späterer Abruf liefert den neueren Stand B; die Antwort A des Startabrufs
// kommt danach und darf B nicht verdrängen. B ist nach den Bildern mit der Uhrzeit vom Start abgerufen und lädt
// deshalb (Nachbesserung)
async function camReadyUeberholt(code) {
  const TA = NOW - 20 * MIN, TB = NOW + MIN;
  const e = camEnv({ code });
  e.show();
  await tick();
  const a = e.pending.shift();                                 // Startabruf hängt
  await e.laufe(WARTE);                                        // nach 300 ms ohne Status: Adresse mit der Uhrzeit
  assert.equal(e.created.length, 2);
  e.created.forEach((i) => i.onload());
  e.clock.now += 90000;
  await e.takt(ST(TB, TB));                                    // Takt liefert B
  assert.equal(e.created.length, 4);
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + TB);
  e.created.slice(2).forEach((i) => i.onload());
  await e.antwort(a, ST(TA, TA));                              // Antwort A des Startabrufs zuletzt
  assert.equal(e.created.length, 4, 'kein Bild lädt mit dem Stand A');
  assert.deepEqual([e.img(0).src, e.img(0).dataset.loadedChange], [K1 + ANZEIGE + '&t=' + TB, String(TB)], 'Bildadresse behält t=<lastChange B>');
  assert.equal(JSON.parse(e.store.m.get('edsf-p1-cam')).d[K1].lastChange, TB, 'Speicher hält B');
  // Status bleibt B: der nächste Takt mit B lädt nichts
  e.clock.now += 90000;
  await e.takt(ST(TB, TB));
  assert.equal(e.created.length, 4, 'camStatus nicht auf A zurückgefallen');
  assert.equal(e.ts(0), 'vor 2 min');
}
test('Kameras: Startabruf hängt, späterer Abruf liefert B, Antwort A kommt danach: B bleibt gültig', () => camReadyUeberholt());

// N07: Ladevorgang hängt (weder onload noch onerror), gleicher Stand: innerhalb von 60 s kein neues Bild, danach ein neuer Versuch
async function camHaengt(code) {
  const e = await camStatusVorBild(code);
  e.clock.now += 90000;
  const T3 = e.clock.now - MIN, t = e.clock.now;
  await e.takt(ST(T3, T2));
  assert.equal(e.created.length, 3, 'Laden mit T3 beginnt und hängt');
  for (const d of [30000, 59999]) {
    e.clock.now = t + d;
    await e.takt(ST(T3, T2));
    assert.equal(e.created.length, 3, 'gleicher Stand nach ' + d + ' ms: kein neues Bild');
  }
  e.clock.now = t + 60000;
  await e.takt(ST(T3, T2));
  assert.equal(e.created.length, 4, 'gleicher Stand nach 60 s: neuer Versuch');
  assert.equal(e.created[3].src, K1 + ANZEIGE + '&t=' + T3);
  e.created[2].onload();                                      // der hängende Versuch kommt doch noch: überholt
  assert.equal(e.img(0).src, e.created[0].src);
  e.created[3].onload();
  assert.equal(e.img(0).dataset.loadedChange, String(T3));
}
test('Kameras: gleicher Stand, Laden hängt: unter 60 s kein neues Bild, nach 60 s ein neuer Versuch', () => camHaengt());

// K15: Das geladene Bild gehört zum Stand, mit dem es angefordert wurde, nicht zum Status beim Eintreffen.
// Bild lädt, Karte verlässt den sichtbaren Bereich, Status wechselt, Bild kommt; wieder sichtbar: Nachladen im Takt.
async function camStandBeimAnfordern(code) {
  const e = camEnv({ code });
  e.show();
  await e.status(ST(T1, T2));                                  // angefordert mit T1 und T2
  e.created[1].onload();                                       // Karte 1 fertig; Karte 0 lädt noch
  e.hide(0);
  e.clock.now += 90000;
  const T3 = e.clock.now - MIN;
  await e.takt(ST(T3, T2));                                    // Karte 0 unsichtbar: kein neuer Versuch
  assert.equal(e.created.length, 2);
  e.created[0].onload();                                       // jetzt kommt das Bild von T1
  assert.deepEqual([e.img(0).dataset.loadedChange, e.ts(0)], [String(T1), 'vor 13 min'], 'Alter vom angeforderten Stand T1');
  e.zeig(0);
  await tick();
  e.clock.now += 90000;
  await e.takt(ST(T3, T2));
  assert.equal(e.created.length, 3, 'wieder sichtbar: der Takt lädt T3 nach');
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + T3);
  e.created[2].onload();
  assert.deepEqual([e.img(0).dataset.loadedChange, e.ts(0)], [String(T3), 'vor 2 min']);
}
test('Kameras: Bild kommt erst nach einem Statuswechsel an: Alter vom angeforderten Stand, Nachladen beim nächsten Durchgang', () => camStandBeimAnfordern());

// K18: Eine Statusdatei als Liste gilt nicht als Erfolg (kein Neuladen, «Letzter Refresh» bleibt, Speicher bleibt)
async function camStatusListe(code) {
  for (const liste of [[], [ST(NOW, NOW)]]) {
    const e = camEnv({ code });
    e.show();
    await e.status(ST(T1, T2));
    e.created.forEach((i) => i.onload());
    e.lastEl.textContent = 'MARKE';
    e.clock.now += 90000;
    await e.takt(liste);
    const label = 'Status ' + JSON.stringify(liste).slice(0, 20);
    assert.equal(e.created.length, 2, label + ': kein Bild lädt');
    assert.equal(e.lastEl.textContent, 'MARKE', label + ': «Letzter Refresh» bleibt');
    assert.equal(e.ts(0), 'vor 13 min', label + ': Alter aus dem letzten guten Status');
    assert.equal(JSON.parse(e.store.m.get('edsf-p1-cam')).d[K1].lastChange, T1, label + ': Speicher hält den letzten guten Status');
  }
  // beim Start: Liste wie ein Fehlschlag, Bilder sofort mit der Uhrzeit
  const s = camEnv({ code });
  s.show();
  await s.status([]);
  assert.equal(s.lastEl.textContent, '–');
  assert.equal(s.created[0].src, K1 + ANZEIGE + '&t=' + NOW);
  assert.equal(s.store.m.has('edsf-p1-cam'), false, 'Liste nicht gespeichert');
}
test('Kameras: Statusdatei als Liste gilt als Fehlschlag (kein Neuladen, «Letzter Refresh» und Speicher bleiben)', () => camStatusListe());

async function camStehend(code) {
  const alt = NOW - 180 * MIN;
  const e = camEnv({ code });
  e.show();
  await e.status(ST(alt, alt - MIN));
  assert.equal(e.created[0].src, K1 + ANZEIGE + '&t=' + NOW, 'Statusdatei steht: Adresse mit der Uhrzeit');
  e.created.forEach((i) => i.onload());
  assert.deepEqual([e.ts(0), e.dot(0).classList.list()], ['vor 3 h', ['age-red', 'status-dot']], 'Alter bleibt ehrlich');
  e.clock.now += 90000;
  await e.takt(ST(alt, alt - MIN));
  assert.equal(e.created.length, 2, 'kein zusätzliches Laden im Takt');
  // Grenze: jüngstes lastChange genau 30 min alt -> lebt (eine lebende Kamera genügt); 1 ms älter -> steht
  const g = camEnv({ code });
  g.show();
  await g.status(ST(NOW - 30 * MIN, NOW - 90 * MIN));
  assert.deepEqual([g.created[0].src, g.created[1].src], [K1 + ANZEIGE + '&t=' + (NOW - 30 * MIN), K2 + ANZEIGE + '&t=' + (NOW - 90 * MIN)]);
  const h = camEnv({ code });
  h.show();
  await h.status(ST(NOW - 30 * MIN - 1, NOW - 90 * MIN));
  assert.deepEqual([h.created[0].src, h.created[1].src], [K1 + ANZEIGE + '&t=' + NOW, K2 + ANZEIGE + '&t=' + NOW]);
  h.created[0].onload();
  assert.equal(h.ts(0), 'vor 30 min');
  // auch der Eintrag der Flugzeughalle zählt als Lebenszeichen der Statusdatei
  const k = camEnv({ code });
  k.show();
  await k.status(ST(NOW - 90 * MIN, NOW - 90 * MIN, NOW - 2 * MIN));
  assert.equal(k.created[0].src, K1 + ANZEIGE + '&t=' + (NOW - 90 * MIN));
  // Erstladung aus dem Speicher mit stehendem Status: ebenfalls mit der Uhrzeit
  const s = camEnv({ code, store: mkStore({ 'edsf-p1-cam': eintrag(NOW - 5 * MIN, ST(alt, alt)) }) });
  s.show();
  await tick();
  assert.equal(s.created[0].src, K1 + ANZEIGE + '&t=' + NOW);
  s.created[0].onload();
  assert.equal(s.ts(0), 'vor 3 h');
}
test('Kameras: stehende Statusdatei (jüngstes lastChange über 30 min): Adresse mit der Uhrzeit, Alter ehrlich, kein Nachladen im Takt', () => camStehend());

async function camHalle(code) {
  // gesperrte Flugzeughalle: nie ein Bild; Alter und Punkt aus «halle»; ein Statusausfall lässt den Punkt stehen
  const e = camEnv({ code, halle: true });
  e.show();
  await e.status(ST(T1, T2, NOW - 4 * MIN));
  assert.equal(e.created.length, 2, 'Halle gesperrt: kein Bild');
  assert.deepEqual([e.ts(2), e.dot(2).classList.list()], ['vor 4 min', ['status-dot']]);
  e.created.forEach((i) => i.onload());
  e.clock.now += 90000;
  await e.takt(ST(T1, T2, e.clock.now - MIN));
  assert.deepEqual([e.created.length, e.ts(2)], [2, 'vor 1 min'], 'Takt: Punkt folgt dem Status');
  for (let n = 1; n <= 2; n++) { e.clock.now += 90000; await e.takt(null); }
  assert.deepEqual([e.created.length, e.ts(2)], [2, 'vor 4 min'], 'Statusausfall: Alter der Halle neu gerechnet');
  e.clock.now += 90000;
  await e.takt(null);
  assert.equal(e.created.length, 4, 'Rückfall nach drei Fehlschlägen: nur die Kameras mit Adresse');
  assert.deepEqual([e.ts(2), e.dot(2).classList.list()], ['vor 5 min', ['status-dot']], 'Halle: Alter aus dem letzten guten Status');
}
test('Flugzeughalle gesperrt: kein Bild, auch nicht im Rückfall; Alter und Punkt aus «halle», bei Statusausfall aus dem letzten guten Status', () => camHalle());

/* ── Nachbesserung Paket 1: Erstladung höchstens 300 ms nach dem Start, kein Bild wird zweimal geladen ── */
const adressen = (e) => e.created.map((i) => i.srcs.join(' + '));
// Kaltstart ohne Speicher, der Status kommt erst nach 1 s und das Bild lädt noch: jedes Bild genau einmal angefordert,
// nach 300 ms mit der Uhrzeit; nach dem Laden gilt der Stand des Status (übernommen); der Takt lädt nichts nach
async function camKaltStatusSpaet(code) {
  const e = camEnv({ code });
  e.show();
  await e.laufe(WARTE - 1);
  assert.equal(e.created.length, 0, 'vor 300 ms noch kein Bild');
  await e.laufe(1);
  assert.deepEqual(adressen(e), [K1 + ANZEIGE + '&t=' + (NOW + WARTE), K2 + ANZEIGE + '&t=' + (NOW + WARTE)], 'nach 300 ms mit der Uhrzeit');
  await e.laufe(1000 - WARTE);
  await e.status(ST(T1, T2));                                   // Status nach 1 s, beide Stände älter als der Abruf
  assert.equal(e.created.length, 2, 'kein zweiter Abruf');
  e.created.forEach((i) => i.onload());
  assert.deepEqual(adressen(e), [K1 + ANZEIGE + '&t=' + (NOW + WARTE), K2 + ANZEIGE + '&t=' + (NOW + WARTE)], 'je Bild genau eine Adresse');
  assert.deepEqual([e.img(0).dataset.loadedChange, e.img(1).dataset.loadedChange, e.ts(0)], [String(T1), String(T2), 'vor 12 min']);
  e.clock.now += 90000;
  await e.takt(ST(T1, T2));
  assert.equal(e.created.length, 2, 'Takt: nichts nachzuladen');
}
test('Kameras (Nachbesserung): Kaltstart, Status nach 1 s während des Ladens: Abruf nach 300 ms, je Bild genau einer, danach Stand des Status', () => camKaltStatusSpaet());

// dasselbe, die Bilder sind aber schon da, wenn der Status kommt (angezeigtes Bild mit der Uhrzeit)
async function camKaltBildVorStatus(code) {
  const e = camEnv({ code });
  e.show();
  await e.laufe(WARTE);
  e.created.forEach((i) => i.onload());
  assert.deepEqual([e.img(0).dataset.loadedChange, e.ts(0), e.dot(0).classList.list()], ['', '', ['age-unknown', 'status-dot']], 'ohne Status: Alter unbekannt');
  await e.laufe(700);
  await e.status(ST(T1, T2));
  assert.equal(e.created.length, 2, 'kein zweiter Abruf');
  assert.deepEqual([e.img(0).dataset.loadedChange, e.ts(0), e.dot(0).classList.list()], [String(T1), 'vor 12 min', ['age-yellow', 'status-dot']]);
  assert.notEqual(e.lastEl.textContent, '–', 'Letzter Refresh gesetzt');
}
test('Kameras (Nachbesserung): Kaltstart, Bilder schon geladen, Status nach 1 s: kein zweiter Abruf, Alter aus dem Status', () => camKaltBildVorStatus());

// Kaltstart, der Status kommt nach 100 ms (vor Ablauf der Wartezeit): Adresse mit t=lastChange, je Bild ein Abruf
async function camKaltStatusFrueh(code) {
  const e = camEnv({ code });
  e.show();
  await e.laufe(100);
  assert.equal(e.created.length, 0);
  await e.status(ST(T1, T2));
  assert.deepEqual(adressen(e), [K1 + ANZEIGE + '&t=' + T1, K2 + ANZEIGE + '&t=' + T2]);
  await e.laufe(2000);                                          // Ablauf der Wartezeit ändert nichts
  assert.equal(e.created.length, 2);
  e.created.forEach((i) => i.onload());
  assert.equal(e.img(0).dataset.loadedChange, String(T1));
}
test('Kameras (Nachbesserung): Kaltstart, Status nach 100 ms: Adresse mit t=lastChange, je Bild ein Abruf', () => camKaltStatusFrueh());

// Prüfung der Nachbesserung, Punkt 1: Übernommen wird nur ein Status, dessen Abruf vor dem Bild (Uhrzeit S) begann;
// verglichen werden Zeiten der Geräteuhr, nie lastChange (Serveruhr) mit S.
// (c) Status vor S abgerufen, lastChange nach S (Geräteuhr geht 10 min nach): übernommen, kein zweiter Abruf; Grenze:
// Statusabruf und Bild in derselben Millisekunde (gespeicherter Status unter 15 min, Statusdatei steht) gilt als vorher
async function camKaltVorS(code) {
  const e = camEnv({ code });
  e.show();
  await e.laufe(WARTE);
  const S = NOW + WARTE;
  await e.laufe(700);
  await e.status(ST(S + 10 * MIN, S - MIN));                    // Startabruf (ab NOW, vor S)
  assert.equal(e.created.length, 2, 'kein zweiter Abruf');
  e.created.forEach((i) => i.onload());
  assert.deepEqual([e.img(0).dataset.loadedChange, e.img(1).dataset.loadedChange], [String(S + 10 * MIN), String(S - MIN)]);
  e.clock.now += 90000;
  await e.takt(ST(S + 10 * MIN, S - MIN));
  assert.equal(e.created.length, 2, 'danach nichts mehr');
  const alt = NOW - 180 * MIN;
  const g = camEnv({ code, store: mkStore({ 'edsf-p1-cam': eintrag(NOW - 5 * MIN, ST(alt, alt)) }) });
  g.show();
  await tick();
  assert.deepEqual(adressen(g), [K1 + ANZEIGE + '&t=' + NOW, K2 + ANZEIGE + '&t=' + NOW], 'sofort mit der Uhrzeit');
  await g.status(ST(alt + MIN, alt));                           // Abruf ab NOW, K1 mit anderem Stand
  assert.equal(g.created.length, 2, 'gleiche Millisekunde: übernommen');
  g.created[0].onload();
  assert.equal(g.img(0).dataset.loadedChange, String(alt + MIN));
}
test('Kameras (Prüfung Nachbesserung): Status vor dem Bild abgerufen: übernommen, auch mit lastChange nach S und in derselben Millisekunde', () => camKaltVorS());

// (a) Status nach S abgerufen, beide Stände mit lastChange vor S: nicht sicher im Bild (Last-Modified kann vor der
// Bereitstellung liegen), also einmal mit t=lastChange nachladen; danach nichts mehr
async function camNachSAbgerufen(code) {
  const e = camEnv({ code });
  e.show();
  e.pending.shift();                                            // Startabruf hängt
  await e.laufe(WARTE);
  const S = NOW + WARTE;
  e.created.forEach((i) => i.onload());
  e.clock.now += 90000;
  await e.takt(ST(S - MIN, S - 2 * MIN));
  assert.deepEqual(adressen(e).slice(2), [K1 + ANZEIGE + '&t=' + (S - MIN), K2 + ANZEIGE + '&t=' + (S - 2 * MIN)], 'einmal nachgeladen');
  e.created.slice(2).forEach((i) => i.onload());
  assert.deepEqual([e.img(0).dataset.loadedChange, e.img(1).dataset.loadedChange], [String(S - MIN), String(S - 2 * MIN)]);
  e.clock.now += 90000;
  await e.takt(ST(S - MIN, S - 2 * MIN));
  assert.equal(e.created.length, 4, 'danach nichts mehr');
}
test('Kameras (Prüfung Nachbesserung): Status nach dem Bild abgerufen, lastChange vor S: einmal nachgeladen', () => camNachSAbgerufen());

// (b) Geräteuhr 10 min vor: auch der Stand eines neuen Bildes liegt dann vor S (Serveruhr). Der nächste Takt lädt ihn
// trotzdem (vorher hing das Bild, bis lastChange S überholte)
async function camUhrVor(code) {
  const VOR = 10 * MIN;
  const e = camEnv({ code });
  e.show();
  await e.laufe(WARTE);
  await e.laufe(700);
  await e.status(ST(NOW - VOR - 3 * MIN, NOW - VOR - 4 * MIN));  // Startabruf vor S: übernommen
  assert.equal(e.created.length, 2);
  e.created.forEach((i) => i.onload());
  e.clock.now += 90000;
  const neu = e.clock.now - VOR - 30000;                        // Bildwechsel vor 30 s (Serveruhr), vor S
  assert.ok(neu < NOW + WARTE);
  await e.takt(ST(neu, NOW - VOR - 4 * MIN));
  assert.equal(e.created.length, 3, 'neuer Stand lädt im nächsten Takt');
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + neu);
}
test('Kameras (Prüfung Nachbesserung): Geräteuhr 10 min vor: ein neuer Stand lädt im nächsten Takt, das Bild hängt nicht', () => camUhrVor());

// Rückkehr in den Tab 100 ms nach dem Start: ihr Abruf überholt den Startabruf und begann vor den Bildern (300 ms):
// übernommen, kein zweiter Abruf
async function camRueckkehrStart(code) {
  const e = camEnv({ code });
  e.show();
  const start = e.pending.shift();
  await e.laufe(100);
  e.listeners.visibilitychange();
  await e.laufe(WARTE - 100);
  assert.equal(e.created.length, 2, 'nach 300 ms mit der Uhrzeit');
  await e.laufe(700);
  await e.status(ST(T1, T2));                                   // Abruf der Rückkehr (ab 100 ms)
  assert.equal(e.created.length, 2, 'übernommen');
  await e.antwort(start, ST(T1, T2));                           // überholte Startantwort
  assert.equal(e.created.length, 2);
}
test('Kameras (Prüfung Nachbesserung): Rückkehr in den Tab kurz nach dem Start: ihr Status übernimmt, kein zweiter Abruf', () => camRueckkehrStart());

// Der Status wird abgerufen, während das Bild (Uhrzeit S) noch lädt; das Bild kommt vor der Antwort an. Massgebend ist S,
// nicht die Ankunft des Bildes: der Abruf begann nach S, ein anderer Stand lädt einmal nach
async function camAnkunft(code) {
  const e = camEnv({ code });
  e.show();
  e.pending.shift();                                            // Startabruf hängt
  await e.laufe(WARTE);                                         // Bilder mit der Uhrzeit S (300 ms)
  await e.laufe(700);
  e.listeners.visibilitychange();                               // Statusabruf ab 1 s
  await e.laufe(1000);
  e.created.forEach((i) => i.onload());                         // Bilder kommen nach 2 s an
  await e.laufe(1000);
  await e.status(ST(T1, T2));                                   // Antwort nach 3 s
  assert.deepEqual(adressen(e).slice(2), [K1 + ANZEIGE + '&t=' + T1, K2 + ANZEIGE + '&t=' + T2], 'einmal nachgeladen');
}
test('Kameras (Prüfung Nachbesserung): Status nach S abgerufen, Bild vor der Antwort da: massgebend ist S, nicht die Ankunft', () => camAnkunft());

// Start mit gespeichertem Status unter 15 min: sofort mit t=lastChange; gleicher Stand im frischen Status lädt nicht
// nochmals (geladen oder noch am Laden), ein anderer Stand genau einmal
async function camSpeicherFrisch(code) {
  const T0 = NOW - 8 * MIN;
  const e = camEnv({ code, store: mkStore({ 'edsf-p1-cam': eintrag(NOW - 5 * MIN, ST(T0, T0)) }) });
  e.show();
  await tick();
  assert.deepEqual(adressen(e), [K1 + ANZEIGE + '&t=' + T0, K2 + ANZEIGE + '&t=' + T0], 'sofort, ohne Wartezeit');
  e.created[0].onload();                                        // K1 ist da, K2 lädt noch
  await e.laufe(1000);
  await e.status(ST(T0, T0 + MIN));                             // K1 gleich, K2 neuer
  assert.equal(e.created.length, 3, 'nur K2 ein zweites Mal');
  assert.equal(e.created[2].src, K2 + ANZEIGE + '&t=' + (T0 + MIN));
  e.created[1].onload();                                        // überholt
  e.created[2].onload();
  assert.deepEqual([e.img(0).dataset.loadedChange, e.img(1).dataset.loadedChange], [String(T0), String(T0 + MIN)]);
  const f = camEnv({ code, store: mkStore({ 'edsf-p1-cam': eintrag(NOW - 5 * MIN, ST(T0, T0)) }) });
  f.show();
  await f.laufe(1000);
  await f.status(ST(T0, T0));                                   // gleicher Stand, beide laden noch
  assert.equal(f.created.length, 2, 'gleicher Stand: kein zweiter Abruf');
}
test('Kameras (Nachbesserung): Start mit gespeichertem Status unter 15 min: sofort mit t=lastChange; gleicher Stand lädt nicht nochmals, anderer einmal', () => camSpeicherFrisch());

// Statusabruf scheitert (HTTP 503 nach 100 ms) oder hängt: die Bilder laden trotzdem, spätestens nach 300 ms, mit der Uhrzeit
async function camStatusWeg(code) {
  const a = camEnv({ code });
  a.show();
  await a.laufe(100);
  await a.status(null);
  assert.deepEqual(adressen(a), [K1 + ANZEIGE + '&t=' + (NOW + 100), K2 + ANZEIGE + '&t=' + (NOW + 100)], '503: gleich danach');
  await a.laufe(1000);
  assert.equal(a.created.length, 2);
  const b = camEnv({ code });
  b.show();
  await b.laufe(WARTE);
  assert.deepEqual(adressen(b), [K1 + ANZEIGE + '&t=' + (NOW + WARTE), K2 + ANZEIGE + '&t=' + (NOW + WARTE)], 'hängt: nach 300 ms');
  b.created.forEach((i) => i.onload());
  await b.status(null);                                         // scheitert spät: nichts nachzuladen
  assert.deepEqual([b.created.length, b.lastEl.textContent], [2, '–']);
}
test('Kameras (Nachbesserung): Statusabruf scheitert oder hängt: Bilder spätestens nach 300 ms mit der Uhrzeit', () => camStatusWeg());

// Nachfassen mit frischer Adresse zählt als neuer Abruf mit der Uhrzeit S: ein Status, dessen Abruf vor S begann, lädt
// nicht nochmals (übernommen). Prüfung Punkt 3: die Sperre von 60 s gilt ab dem Nachfassen; scheitert der erste Versuch
// nach 50 s, löst ein Status 15 s nach dem Nachfassen keinen zweiten Abruf aus
async function camNachfassen(code) {
  const T0 = NOW - 8 * MIN;
  const e = camEnv({ code, store: mkStore({ 'edsf-p1-cam': eintrag(NOW - 5 * MIN, ST(T0, T0)) }) });
  e.show();
  await tick();
  const f = e.created[0];
  e.clock.now += 2000;
  f.onerror();                                                  // t=T0 scheitert: sofort mit frischer Adresse
  assert.equal(f.src, K1 + ANZEIGE + '&t=' + (NOW + 2000));
  await e.status(ST(T0 + MIN, T0));                             // Startabruf (vor dem Nachfassen): neuerer Stand
  assert.equal(e.created.length, 2, 'kein neuer Abruf');
  f.onload();
  assert.equal(e.img(0).dataset.loadedChange, String(T0 + MIN));
  const g = camEnv({ code, store: mkStore({ 'edsf-p1-cam': eintrag(NOW - 5 * MIN, ST(T0, T0)) }) });
  g.show();
  await tick();
  await g.status(ST(T0, T0));                                   // Startabruf: gleicher Stand, beide laden weiter
  g.created[1].onload();
  g.clock.now += 50000;
  g.created[0].onerror();                                       // erster Versuch scheitert nach 50 s
  g.clock.now += 15000;
  g.listeners.visibilitychange();                               // Rückkehr 15 s nach dem Nachfassen
  await g.status(ST(T0, T0));
  assert.equal(g.created.length, 2, 'kein zweiter Abruf 15 s nach dem Nachfassen');
}
test('Kameras (Nachbesserung): Nachfassen gilt als neuer Abruf mit der Uhrzeit (Übernahme; Sperre 60 s ab dem Nachfassen)', () => camNachfassen());

// Nach einem Ladefehler übernimmt der Status nichts: ein neuer Versuch mit t=lastChange löscht den roten Punkt
async function camFehlerNeuerVersuch(code) {
  const e = camEnv({ code });
  e.show();
  await e.status(null);                                         // Erstabruf scheitert: Bilder mit der Uhrzeit (NOW)
  e.created.forEach((i) => i.onload());
  e.clock.now += 90000;
  await e.takt(null);
  e.clock.now += 90000;
  await e.takt(null);                                           // dritter Fehlschlag nach zwei Takten: zeitgesteuert
  assert.equal(e.created.length, 4);
  e.created.slice(2).forEach((i) => { i.onerror(); i.onerror(); });   // scheitert samt Nachfassen: altes Bild, Punkt rot
  assert.deepEqual([e.img(0).dataset.loadError, e.dot(0).classList.list()], ['1', ['age-red', 'status-dot']]);
  e.clock.now += 90000;
  await e.takt(ST(T1, T2));                                     // Stände älter als das angezeigte Bild
  assert.equal(e.created.length, 6, 'neuer Versuch statt Übernahme');
  assert.equal(e.created[4].src, K1 + ANZEIGE + '&t=' + T1);
  e.created[4].onload();
  assert.deepEqual([e.img(0).dataset.loadError, e.dot(0).title, e.img(0).dataset.loadedChange], ['', '', String(T1)]);
}
test('Kameras (Nachbesserung): nach einem Ladefehler neuer Versuch mit t=lastChange statt Übernahme', () => camFehlerNeuerVersuch());

/* ════════ Hauptskript (Rauchtest mit Speicher) ════════ */
const MAIN_RAW = cut('  (function () {\n    /* ── Dropdown Menü', '\n  // ===== OGN Fluganalyse');
const ENDE = MAIN_RAW.lastIndexOf('  })();');
const EXPORT = '    window.__t = { renderWetter: renderWetter, renderBriefing: renderBriefing, briefing: function () { return briefing; },' +
  ' renderSun: renderSun, openBrfModal: openBrfModal, loadWetter: loadWetter, loadOpenMeteo: loadOpenMeteo,' +
  ' loadAi: loadAi, ai: function () { return ai; } };\n';
const MAIN = MAIN_RAW.slice(0, ENDE) + EXPORT + MAIN_RAW.slice(ENDE);
const p2 = (n) => String(n).padStart(2, '0');
// Stationsdatei vom 08.12.2026, 13:30 UTC (14:30 in Hütten): die Station meldete SensorContactLost «1» (Fixture,
// bytegleich mit gauge-data.txt des Klons vom 08.12.2026). Für den Normalbetrieb dieselbe Datei mit Werten:
// 20 km/h aus 212° (avgbearing; Momentanwert bearing 205°), Böe 30 km/h, QNH 1036,5
const GAUGE_AUSFALL = JSON.parse(datei('tests/fixtures/gauge_sensorausfall_2026-12-08.json'));
const GAUGE_OK = Object.assign(clone(GAUGE_AUSFALL), { SensorContactLost: '0', temp: '-0,5', hum: '93', dew: '-1,4', wspeed: '20', wgust: '30',
  wlatest: '18', bearing: '205', avgbearing: '212' });
const gauge = (over) => Object.assign(clone(GAUGE_OK), over);
// Open-Meteo wie mit forecast_days=2 und den 16 Feldern aus Paket 1, 48 h ab 08.12. 00:00 Ortszeit (die sieben Felder
// aus Paket 2 fehlen hier; der Zeitstrahl zeigt dafür «–», geprüft in tests/paket2-seite.test.js)
function omAntwort(wind) {
  const time = [];
  for (let i = 0; i < 48; i++) time.push('2026-12-' + (i < 24 ? '08' : '09') + 'T' + p2(i % 24) + ':00');
  const v = { wind_speed_10m: wind || 5, wind_direction_10m: 200, wind_gusts_10m: 9, precipitation_probability: 10, precipitation: 0, cloud_cover: 30,
    cape: 20, weather_code: 1, temperature_2m: 6, dew_point_2m: 1, temperature_850hPa: 2, temperature_700hPa: -7, temperature_500hPa: -24,
    geopotential_height_850hPa: 1520, geopotential_height_700hPa: 3050, geopotential_height_500hPa: 5640 };
  const hourly = { time };
  Object.keys(v).forEach((k) => { hourly[k] = time.map(() => v[k]); });
  return { latitude: 47.63, longitude: 7.94, utc_offset_seconds: 3600, timezone: 'Europe/Berlin', elevation: 880, hourly_units: {}, hourly };
}
const OM_FELDER = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'precipitation_probability', 'precipitation', 'cloud_cover', 'cape',
  'weather_code', 'temperature_2m', 'dew_point_2m', 'temperature_850hPa', 'temperature_700hPa', 'temperature_500hPa',
  'geopotential_height_850hPa', 'geopotential_height_700hPa', 'geopotential_height_500hPa',
  // Paket 2 (08.12.2026): Zeitstrahl «Prognose nächste 6 h»
  'visibility', 'cloud_cover_low', 'freezing_level_height', 'wind_speed_850hPa', 'wind_direction_850hPa', 'wind_speed_700hPa',
  'wind_direction_700hPa'];
// Netz des Repos: Datendateien vom 08.12.2026, Messwerte der Station bis 13:30 UTC. Die Dateien, die der Job schreibt,
// sind eingefroren (tests/fixtures/paket1/, Stand d1d04d6): der Test hängt nicht am aktuellen Datenstand des Repos
const FIXTURE = (name) => JSON.parse(datei('tests/fixtures/paket1/' + name));
function netzOk(url, g) {
  if (url.startsWith('gauge-data.txt?t=')) return g || GAUGE_OK;
  if (url.startsWith('https://api.open-meteo.com/')) return omAntwort();
  for (const [vor, f] of [['data/cam-status.json?t=', 'cam-status.json'], ['data/ai_status.json?t=', 'ai_status.json'],
    ['data/dabs.json?t=', 'dabs.json']]) {
    if (url.startsWith(vor)) return FIXTURE(f);
  }
  return null;
}
function smoke(o) {
  o = o || {};
  const ids = {};
  for (const m of SRC.slice(0, SRC.indexOf('<script>')).matchAll(/<([a-z0-9]+)\b([^>]*?)\bid="([^"]+)"([^>]*)>/g)) ids[m[3]] = m[1];
  const els = {};
  function elem(id) {
    const attrs = {}, cls = new Set();
    let html = '';
    return {
      id, tagName: ((ids[id]) || 'div').toUpperCase(), textContent: '', title: '', dataset: {}, style: { setProperty() {} },
      get innerHTML() { return html; }, set innerHTML(v) { html = String(v); },
      classList: {
        add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c),
        toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : !!f; if (on) cls.add(c); else cls.delete(c); return on; }
      },
      setAttribute: (n, v) => { attrs[n] = String(v); }, getAttribute: (n) => (n in attrs ? attrs[n] : null), removeAttribute: (n) => { delete attrs[n]; },
      addEventListener() {}, appendChild() {}, focus() {}, scrollIntoView() {}, closest: () => null,
      querySelector: () => elem(null), querySelectorAll: () => []
    };
  }
  const listeners = {};
  const document = {
    hidden: false, readyState: 'complete', head: elem(null), body: elem(null), documentElement: elem(null),
    getElementById: (id) => (Object.prototype.hasOwnProperty.call(ids, id) ? (els[id] = els[id] || elem(id)) : null),
    querySelectorAll: () => [], querySelector: () => null, getElementsByClassName: () => [],
    addEventListener: (ev, f) => { listeners[ev] = f; }, createElement: () => elem(null)
  };
  const clock = { now: o.now || NOW };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  const fetched = [], errors = [], intervals = [], limits = [];
  let letzteMs = null;                                         // p1Abruf stellt den Zeitgeber unmittelbar vor fetch
  const console = { warn: (...a) => errors.push('warn ' + a.join(' ')), error: (...a) => errors.push('error ' + a.join(' ')), log() {} };
  const netz = o.netz || netzOk;
  const fetch = (url) => {
    fetched.push(url);
    limits.push([url, letzteMs]);
    letzteMs = null;
    const antwort = (v) => {
      if (v === 'haengt') return new Promise(() => {});
      if (v === null || v === undefined) return Promise.reject(new Error('kein Netz: ' + url));
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(typeof v === 'string' ? JSON.parse(v) : clone(v)),
        text: () => Promise.resolve(typeof v === 'string' ? v : JSON.stringify(v)) });
    };
    const v = netz(url);
    return v instanceof Promise ? v.then(antwort) : antwort(v);
  };
  const window = { console, matchMedia: () => ({ matches: false }), open() {}, addEventListener() {} };
  const store = o.store || mkStore();
  const env = {
    window, document, fetch, console, Date: FakeDate, localStorage: store,
    setInterval: (f, ms) => { intervals.push({ f, ms }); return intervals.length; }, setTimeout: (f, ms) => { letzteMs = ms; return 0; }, clearTimeout() {},
    IntersectionObserver: class { observe() {} }, requestAnimationFrame: () => 0, Image: class {}, Blob: class {}, URL: { createObjectURL: () => 'blob:x' }
  };
  // im Browser sind Eigenschaften von window globale Namen (etwa toggleWx), hier über with (window)
  new Function(...Object.keys(env), 'with (window) {\n' + (o.main || MAIN) + '\n}')(...Object.values(env));
  return { window, document, els, fetched, limits, errors, store, clock, intervals, listeners, t: window.__t,
    bar: () => (els['briefing-bar'] ? els['briefing-bar'].innerHTML : ''), wx: () => els['wx-content'].innerHTML };
}
const txt = (h) => h.replace(/<[^>]*>/g, '');
function jetzt(bar) {
  const m = /<div class="(brf-jetzt(?: brf-alt)?)"><span class="brf-dot" style="background:(#[0-9a-f]{6})"><\/span>(.*?)<\/div>/.exec(bar);
  return m ? { cls: m[1], dot: m[2], text: txt(m[3]), html: m[3] } : null;
}
const netzZeile = (bar) => { const m = /<div class="brf-netz">(.*?)<\/div>/.exec(bar); return m ? m[1] : ''; };
const chipsVon = (bar) => [...bar.matchAll(/<span class="brf-chip">.*?<\/span>(.*?)<\/span>/g)].map((m) => txt(m[1]));
// Nachbesserung Paket 1: Böen wieder als Chip («Böen 16 kt») statt in der «Jetzt»-Zeile
function windChip(bar) {
  const m = /<span class="brf-chip"><span class="brf-dot" style="background:(#[0-9a-f]{6})"><\/span>((?:Böen|Wind)\b[^<]*)<\/span>/.exec(bar);
  return m ? { dot: m[1], text: m[2] } : null;
}
// Beschriftungen aller Kacheln, auch der Dichtehöhe mit ihrem Knopf "?" dahinter (Klasse da-label, seit 28.12.2026)
const kacheln = (html) => [...html.matchAll(/<div class="wx-stat-label(?: da-label)?">([^<]*)/g)].map((m) => m[1]);
const MESS_ZEIT = Date.parse('2026-12-08T13:30:00Z');
const BOE = { dot: GELB, text: 'Böen 16 kt' };                // Böe 30 km/h der Station, gelb ab 15 kt
const ALLE = '(Messwerte, Prognose, Briefing, DABS, Kameras)';
// Die Karte «Trend nächste 12 h» entfiel am 09.12.2026. Die Prognose beobachten die Tests seither am Kopf des Zeitstrahls
// (#p2-zeit, Zeit des Abrufs) und an den Chips der Ampel aus demselben 12-h-Fenster (CAPE bzw. Gewitter, Regenwahrscheinlichkeit).
const zsKopf = (s) => { const m = /^<button type="button" class="p2-kopf" aria-expanded="(?:true|false)"><span>(.*?)<\/span>/.exec(s.els['p2-zeit'] ? s.els['p2-zeit'].innerHTML : ''); return m ? m[1] : null; };
const omChips = (s) => [...s.bar().matchAll(/<span class="brf-chip"><span[^>]*><\/span>((?:CAPE |Gewitter!|Regen \d)[^<]*)<\/span>/g)].map((m) => m[1]);
const OM_CHIPS = ['CAPE 20', 'Regen 10 %'];                     // aus omAntwort(): CAPE 20, Regenwahrscheinlichkeit 10 %
const SONNE = /^☀ Aufgang (\d\d:\d\d) {2}· {2}Untergang (\d\d):(\d\d) \(Lokal\) · Flugtag bis (\d\d):(\d\d)(, noch (\d+) h (\d\d)|, noch (\d+) min|, beendet)?$/;

test('Rauchtest: Start ohne Speicher, alles geladen: Schnittstelle, Böen-Chip statt «Jetzt»-Zeile, keine Verbindungszeile, ein Open-Meteo-Abruf, Speicher gefüllt', async () => {
  const rej = [], onRej = (e) => rej.push(e);
  process.on('unhandledRejection', onRej);
  try {
    const s = smoke({ store: mkStore({ 'edsf-wx-open': '1' }) });       // Panel offen: toggleWx ruft loadOpenMeteo ebenfalls
    assert.ok(s.wx().includes('Lade Wetterdaten…'), 'ohne Speicher wie bisher');
    await tick(20);
    assert.deepEqual(s.errors, []);
    assert.deepEqual(rej, []);
    const w = s.window.EDSF_WX;
    assert.deepEqual([w.src, w.time, w.ageMin, w.stale, Math.round(w.windKt * 10) / 10, w.windDir, w.qnhHpa], ['edsf', MESS_ZEIT, 10, false, 10.8, 212, 1036.5]);
    assert.equal(jetzt(s.bar()), null, 'keine «Jetzt»-Zeile mehr');
    assert.deepEqual(windChip(s.bar()), BOE, 'Böen-Chip mit Einheit');
    assert.equal(netzZeile(s.bar()), '', 'alles geglückt: keine Verbindungszeile');
    // Chips mit Böen-Chip; Erklärfenster mit dem Eintrag «Wind / Böen am Platz»
    const chips = chipsVon(s.bar());
    assert.ok(chips.length >= 4, chips.join(' | '));
    assert.ok(chips.includes('Böen 16 kt'), 'Böen-Chip: ' + chips.join(' | '));
    assert.ok(chips.some((c) => c.startsWith('CAPE')) && chips.some((c) => c.startsWith('Thermik')) && chips.some((c) => c.startsWith('Regen')), chips.join(' | '));
    s.t.openBrfModal();
    assert.ok(s.els['brf-modal-content'].innerHTML.includes('Wind / Böen am Platz') && s.els['brf-modal-content'].innerHTML.includes('16 kt Böenspitze'),
      'Böen-Eintrag im Erklärfenster');
    // genau ein Open-Meteo-Abruf mit allen 23 Feldern (seit Paket 2) und 48 h
    const om = s.fetched.filter((u) => u.startsWith('https://api.open-meteo.com/'));
    assert.equal(om.length, 1, om.join('\n'));
    assert.ok(om[0].includes('?latitude=47.63387&longitude=7.94123&') && om[0].includes('&forecast_days=2&wind_speed_unit=kn&timezone=Europe%2FBerlin') &&
      !om[0].includes('forecast_hours'), om[0]);
    assert.deepEqual(/hourly=([^&]+)/.exec(om[0])[1].split(',').sort(), OM_FELDER.slice().sort());
    // Fenster der Ampel: eigene Tests «Ampel aus den 12 h des Zeitstrahls» und «Minutentakt»; frisch: «abgerufen», kein «Stand»
    assert.deepEqual([zsKopf(s), omChips(s)], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40', OM_CHIPS]);
    assert.equal(s.els['thermik-card'].style.display, '');
    assert.ok(!s.els['thermik-content'].innerHTML.includes('Stand'), 'frisch ohne «Stand»');
    // Speicher: je Quelle ein Eintrag; die Stationsdatei ganz
    for (const k of ['cam', 'ai', 'dabs', 'gauge', 'fc']) assert.ok(s.store.m.has('edsf-p1-' + k), k);
    assert.deepEqual(JSON.parse(s.store.m.get('edsf-p1-gauge')).d, GAUGE_OK);
    assert.deepEqual([...s.store.m.keys()].filter((k) => k.includes('-p1-')).sort(), ['edsf-p1-ai', 'edsf-p1-cam', 'edsf-p1-dabs', 'edsf-p1-fc', 'edsf-p1-gauge']);
    // Sonnenzeile mit «Flugtag bis» (Sonnenuntergang + 30 min) und Restzeit; der Wetterteil schreibt sie nicht mehr selbst
    const sonne = SONNE.exec(s.els['sunrise-bar'].textContent);
    assert.ok(sonne && sonne[7], s.els['sunrise-bar'].textContent);
    const bis = (+sonne[2]) * 60 + (+sonne[3]) + 30;
    assert.equal((+sonne[4]) * 60 + (+sonne[5]), bis, 'Flugtag bis = Untergang + 30 min');
    assert.equal((+sonne[7]) * 60 + (+sonne[8]), bis - (14 * 60 + 40), 'Restzeit ab 14:40');
    assert.equal(s.els['sunrise-bar'].innerHTML, '', 'keine zweite Schreibstelle (innerHTML)');
  } finally {
    process.removeListener('unhandledRejection', onRej);
  }
});

async function startSpeicher(main) {
  const a = smoke({ main });
  await tick(20);
  // Neustart 5 min später, Netz hängt: alles steht sofort aus dem Speicher da
  const b = smoke({ main, store: a.store, now: NOW + 5 * MIN, netz: () => 'haengt' });
  assert.ok(!b.wx().includes('Lade Wetterdaten'), 'kein «Lade Wetterdaten…»');
  assert.ok(b.wx().includes('Wetterstation EDSF:</a>') && b.wx().includes('Bevorzugte Piste'), 'Messwerte aus dem Speicher');
  assert.deepEqual([b.window.EDSF_WX.src, b.window.EDSF_WX.time, b.window.EDSF_WX.ageMin, b.window.EDSF_WX.stale], ['edsf', MESS_ZEIT, 15, false]);
  assert.deepEqual(windChip(b.bar()), BOE);
  assert.equal(netzZeile(b.bar()), 'Gespeicherter Stand 14:40 – wird aktualisiert …');
  assert.deepEqual([zsKopf(b), omChips(b)], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40', OM_CHIPS],
    'Prognose aus dem Speicher: Zeitstrahl mit der Zeit des Abrufs, Chips der Ampel');
  assert.ok(b.els['thermik-content'].innerHTML.includes('Vorhersage: Open-Meteo · Stand 14:40'), 'Thermikkarte aus dem Speicher mit Stand');
  // Neustart, Netz weg: Werte bleiben, Verbindungszeile nennt alle Gruppen
  const c = smoke({ main, store: a.store, now: NOW + 5 * MIN, netz: () => null });
  await tick(20);
  assert.deepEqual(c.errors, []);
  assert.deepEqual([c.window.EDSF_WX.src, c.window.EDSF_WX.time], ['edsf', MESS_ZEIT]);
  assert.deepEqual(windChip(c.bar()), BOE);
  assert.equal(netzZeile(c.bar()), '⚠ Keine Verbindung – Stand 14:40 ' + ALLE);
  assert.ok(c.wx().includes('Wetterstation EDSF:</a>') && !c.wx().includes('konnten nicht geladen'));
  assert.deepEqual([zsKopf(c), omChips(c), c.els['thermik-card'].style.display], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40',
    OM_CHIPS, ''], 'Prognose bleibt');
  // laufende Seite: ein Fehlabruf lässt die Anzeige stehen
  let aus = false;
  const d = smoke({ main, netz: (u) => (aus ? null : netzOk(u)) });
  await tick(20);
  aus = true;
  d.clock.now += 6 * MIN;
  await d.t.loadWetter();
  await tick(20);
  assert.ok(d.wx().includes('Wetterstation EDSF:</a>') && !d.wx().includes('konnten nicht geladen'), 'Messwerte bleiben');
  assert.deepEqual([d.window.EDSF_WX.src, d.window.EDSF_WX.time, d.window.EDSF_WX.ageMin], ['edsf', MESS_ZEIT, 16]);
  assert.deepEqual(windChip(d.bar()), BOE);
  assert.equal(netzZeile(d.bar()), '⚠ Keine Verbindung – Stand 14:40 (Messwerte)');
  aus = false;
  d.clock.now += MIN;
  await d.t.loadWetter();
  await tick(20);
  assert.equal(netzZeile(d.bar()), '', 'wieder da: Zeile weg');
  // Fehlabruf ohne Speicher (abgelaufen): wie bisher «konnten nicht geladen werden», kein Böen-Chip
  const f = smoke({ main, netz: () => null });
  await tick(20);
  assert.ok(f.wx().includes('Wetterdaten konnten nicht geladen werden.'));
  assert.deepEqual([f.window.EDSF_WX.src, windChip(f.bar()), jetzt(f.bar())], [null, null, null]);
  assert.equal(netzZeile(f.bar()), '⚠ Keine Verbindung ' + ALLE);
}
test('Start aus dem Speicher vor dem ersten Abruf; Fehlabruf behält den Stand mit «Keine Verbindung»; Messzeit bleibt die echte', () => startSpeicher());

async function veraltet(main) {
  const a = smoke({ main });
  await tick(20);
  // Neustart nach 40 min (Messung 50 min alt), Netz weg
  const b = smoke({ main, store: a.store, now: NOW + 40 * MIN, netz: () => null });
  await tick(20);
  assert.deepEqual([b.window.EDSF_WX.src, b.window.EDSF_WX.time, b.window.EDSF_WX.ageMin, b.window.EDSF_WX.stale], ['edsf', MESS_ZEIT, 50, true]);
  assert.deepEqual([windChip(b.bar()), jetzt(b.bar())], [null, null], 'veraltet: kein Böen-Chip mit altem Wert');
  assert.ok(b.wx().includes('⚠ Daten evtl. veraltet'), 'Wetterfeld ab 30 min wie bisher');
  // nach Ablauf von keep (120 min ab dem Abruf) gibt es keinen Stand mehr
  const e = smoke({ main, store: a.store, now: NOW + 121 * MIN, netz: () => 'haengt' });
  assert.ok(e.wx().includes('Lade Wetterdaten…'));
  assert.equal(e.store.m.has('edsf-p1-gauge'), false, 'abgelaufener Eintrag gelöscht');
  assert.equal(windChip(e.bar()), null, 'kein Böen-Chip bis zur Antwort');
  // frisch geladene, aber alte Datei (Station steht seit gestern): kein Chip
  const g = smoke({ main, netz: (u) => netzOk(u, gauge({ timeUTC: '2026,12,07,13,30,00', date: '2026.12.07 14:30' })) });
  await tick(20);
  assert.equal(windChip(g.bar()), null, 'Datei von gestern');
  assert.equal(g.window.EDSF_WX.stale, true);
  // ohne lesbare Messzeit: gilt als veraltet (wie EDSF_WX: stale)
  const u = smoke({ main, netz: (x) => netzOk(x, gauge({ timeUTC: 'kaputt' })) });
  await tick(20);
  assert.equal(windChip(u.bar()), null, 'ohne Messzeit');
  assert.equal(u.window.EDSF_WX.stale, true);
}
test('Veraltet: Schnittstelle des Rechners wird stale, kein Böen-Chip mit altem Wert (auch Datei von gestern, ohne Messzeit); keep 120 min', () => veraltet());

async function minutentakt(main) {
  const m = smoke({ main });
  await tick(20);
  const takt = m.intervals.find((x) => x.ms === 60000);
  assert.ok(takt, 'Minutentakt');
  const sonne = () => SONNE.exec(m.els['sunrise-bar'].textContent);
  const rest0 = (+sonne()[7]) * 60 + (+sonne()[8]);
  m.clock.now = NOW + 6 * MIN;
  takt.f();
  assert.equal((+sonne()[7]) * 60 + (+sonne()[8]), rest0 - 6, 'Minutentakt zeichnet die Sonnenzeile: ' + m.els['sunrise-bar'].textContent);
  assert.deepEqual(windChip(m.bar()), BOE);
  const auf = (ms) => { m.clock.now = ms; takt.f(); return windChip(m.bar()); };
  assert.deepEqual(auf(MESS_ZEIT + 45 * MIN - 1), BOE, 'knapp unter 45 min: Chip');
  assert.equal(auf(MESS_ZEIT + 45 * MIN), null, 'genau 45 min: veraltet, kein Chip');
  assert.equal(auf(MESS_ZEIT + 100 * MIN), null, 'die laufende Seite zeigt keinen alten Wert');
  const n = m.fetched.length;
  takt.f();
  assert.equal(m.fetched.length, n, 'Minutentakt ohne Netz');
}
test('Minutentakt: Sonnenzeile neu; Böen-Chip genau ab 45 min weg (Uhr von jetzt, ohne neuen Abruf)', () => minutentakt());

test('Rückkehr in den Tab: Kameras, Messwerte nach 5 min, Prognose mit eigener Sperre; Laufnummer der Messwerte', async () => {
  const s = smoke();
  await tick(20);
  const zaehle = (p) => s.fetched.filter((u) => u.startsWith(p)).length;
  assert.deepEqual([zaehle('data/cam-status.json'), zaehle('gauge-data.txt'), zaehle('https://api.open-meteo.com/')], [1, 1, 1]);
  s.clock.now += 4 * MIN;
  s.listeners.visibilitychange();
  await tick(20);
  assert.deepEqual([zaehle('data/cam-status.json'), zaehle('gauge-data.txt'), zaehle('https://api.open-meteo.com/')], [2, 1, 1], 'nach 4 min: nur die Kameras');
  s.clock.now += 2 * MIN;
  s.listeners.visibilitychange();
  await tick(20);
  assert.deepEqual([zaehle('data/cam-status.json'), zaehle('gauge-data.txt'), zaehle('https://api.open-meteo.com/')], [3, 2, 1], 'nach 6 min auch die Messwerte');
  s.clock.now += 10 * MIN;
  s.listeners.visibilitychange();
  await tick(20);
  assert.deepEqual([zaehle('gauge-data.txt'), zaehle('https://api.open-meteo.com/'), zaehle('data/ai_status.json')], [3, 2, 2], 'nach 16 min auch Prognose und Briefing');
  await wxLaufnummer();
});
async function wxLaufnummer(main) {
  // zwei Abrufe überlappen: die ältere Antwort überschreibt die neuere nicht
  let n = 0, freigeben;
  const gehalten = new Promise((r) => { freigeben = r; });
  const t = smoke({ main, netz: (u) => (u.startsWith('gauge-data.txt') && n++ === 0
    ? gehalten.then(() => gauge({ avgbearing: '90', timeUTC: '2026,12,08,13,35,00' })) : netzOk(u)) });
  await tick(20);
  assert.equal(t.window.EDSF_WX, undefined, 'erster Abruf hängt noch');
  t.clock.now += MIN;
  await t.t.loadWetter();
  await tick(20);
  assert.deepEqual([t.window.EDSF_WX.windDir, t.window.EDSF_WX.time], [212, MESS_ZEIT]);
  freigeben();
  await tick(20);
  assert.deepEqual([t.window.EDSF_WX.windDir, t.window.EDSF_WX.time], [212, MESS_ZEIT], 'überholte Antwort ohne Wirkung');
  assert.deepEqual(windChip(t.bar()), BOE);
  assert.equal(JSON.parse(t.store.m.get('edsf-p1-gauge')).d.avgbearing, '212', 'Speicher hält den neueren Stand');
}

/* ── Briefing, DABS und Prognose (Speicher, Fehlabruf, Laufnummern, Chips), Zeitlimits ── */
const AI_REPO = FIXTURE('ai_status.json'), DABS_REPO = FIXTURE('dabs.json');
async function briefingSpeicher(main) {
  const a = smoke({ main });
  await tick(20);
  assert.deepEqual([a.t.ai().data, a.t.ai().dabs], [AI_REPO, DABS_REPO]);
  // Start aus dem Speicher, Netz hängt: Briefing und DABS stehen sofort da
  const b = smoke({ main, store: a.store, now: NOW + 5 * MIN, netz: () => 'haengt' });
  assert.deepEqual([b.t.ai().data, b.t.ai().dabs], [AI_REPO, DABS_REPO], 'Briefing und DABS aus dem Speicher');
  // Fehlabruf ohne Speicher (Eintrag abgelaufen oder gesperrt): der angezeigte Stand bleibt
  let aus = false;
  const c = smoke({ main, netz: (u) => (aus ? null : netzOk(u)) });
  await tick(20);
  c.store.m.delete('edsf-p1-ai');
  c.store.m.delete('edsf-p1-dabs');
  aus = true;
  c.clock.now += 11 * MIN;
  await c.t.loadAi();
  await tick(20);
  assert.deepEqual([c.t.ai().data, c.t.ai().dabs], [AI_REPO, DABS_REPO], 'Fehlabruf verwirft den Stand nicht');
}
test('Briefing und DABS: Start aus dem Speicher; ein Fehlabruf ohne Speicher verwirft den angezeigten Stand nicht', () => briefingSpeicher());

async function laufnummern(main) {
  // je Quelle hält das Netz die erste Antwort zurück; sie kommt erst nach der zweiten und darf nichts ändern
  const frei = {}, n = {};
  const alt = { ai: Object.assign(clone(AI_REPO), { generated_utc: '2026-12-08T05:00:00Z', alt: true }), dabs: Object.assign(clone(DABS_REPO), { alt: true }) };
  const halten = (key, url, wert) => {
    n[key] = (n[key] || 0) + 1;
    return n[key] === 1 ? new Promise((r) => { frei[key] = () => r(wert); }) : netzOk(url);
  };
  const s = smoke({ main, netz: (u) => (u.startsWith('data/ai_status.json') ? halten('ai', u, alt.ai)
    : u.startsWith('data/dabs.json') ? halten('dabs', u, alt.dabs)
      : u.startsWith('https://api.open-meteo.com/') ? halten('fc', u, omAntwort(30)) : netzOk(u)) });
  await tick(20);
  s.clock.now += 61000;
  await s.t.loadAi();
  await s.t.loadOpenMeteo();
  await tick(20);
  assert.deepEqual([s.t.ai().data, s.t.ai().dabs], [AI_REPO, DABS_REPO]);
  const om = s.els['p2-zeit'].innerHTML;                       // Zeitstrahl mit dem Wind der neueren Antwort (5 kt; die ältere hat 30 kt)
  assert.ok(om.includes('<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen ') && om.includes('>200/5</div>') && !om.includes('>200/30<'));
  frei.ai(); frei.dabs(); frei.fc();
  await tick(20);
  assert.deepEqual([s.t.ai().data, s.t.ai().dabs], [AI_REPO, DABS_REPO], 'ältere Antworten ohne Wirkung');
  assert.equal(s.els['p2-zeit'].innerHTML, om, 'Prognose bleibt beim neueren Stand');
  assert.deepEqual([JSON.parse(s.store.m.get('edsf-p1-ai')).d, JSON.parse(s.store.m.get('edsf-p1-fc')).d.hourly.wind_speed_10m[0]], [AI_REPO, 5]);
}
test('Laufnummern Briefing, DABS und Prognose: eine ältere Antwort, die zuletzt kommt, ändert weder Anzeige noch Speicher', () => laufnummern());

async function prognoseWeg(main) {
  let aus = false;
  const s = smoke({ main, netz: (u) => (aus ? null : netzOk(u)) });
  await tick(20);
  let chips = chipsVon(s.bar());
  assert.ok(chips.some((c) => c.startsWith('CAPE')) && chips.some((c) => c.startsWith('Regen')) && chips.some((c) => c.startsWith('Thermik')), chips.join(' | '));
  s.store.m.delete('edsf-p1-fc');                              // ohne gespeicherten Stand
  aus = true;
  s.clock.now += 16 * MIN;
  await s.t.loadOpenMeteo();
  await tick(20);
  chips = chipsVon(s.bar());
  assert.ok(!chips.some((c) => /^(CAPE|Gewitter|Regen|Thermik)/.test(c)), 'Prognose weg: ihre Chips auch: ' + chips.join(' | '));
  assert.deepEqual([zsKopf(s), s.els['thermik-card'].style.display], ['<b>Prognose: keine aktuellen Daten</b>', 'none']);
  assert.deepEqual(windChip(s.bar()), BOE, 'Böen-Chip bleibt');
  assert.equal(netzZeile(s.bar()), '⚠ Keine Verbindung (Prognose)');
}
test('Prognose fällt ohne Speicher weg: Thermikkarte und die Chips der Prognose (CAPE, Regen, Thermik) verschwinden, der Zeitstrahl ' +
  'sagt «keine aktuellen Daten», der Böen-Chip bleibt', () => prognoseWeg());

function zeitlimits(main) {
  const s = smoke({ main, netz: () => 'haengt' });
  const ms = (vor) => s.limits.filter(([u]) => u.startsWith(vor)).map(([, m]) => m);
  // seit Paket 2 dazu data/gauge_verlauf.json (Verlauf am Platz, eigener Abruf neben gauge-data.txt)
  for (const vor of ['data/cam-status.json', 'data/ai_status.json', 'data/dabs.json', 'gauge-data.txt', 'data/gauge_verlauf.json',
    'https://api.open-meteo.com/']) {
    assert.deepEqual(ms(vor), [15000], vor + ': 15 s');
  }
  assert.equal(s.limits.length, 6, s.limits.map(([u]) => u).join(' '));
}
test('Zeitlimits in der Seite: eigene Dateien und Open-Meteo 15 s (EDSF hat keine Quelle mit 8 s)', () => zeitlimits());

async function startOhneWerte(main) {
  // Speicher mit einem Eintrag, aus dem keine Anzeige entsteht (keine Stationsdatei): Start wie ohne Speicher
  const s = smoke({ main, store: mkStore({ 'edsf-p1-gauge': eintrag(NOW - 5 * MIN, [1, 2]) }), netz: () => 'haengt' });
  assert.ok(s.wx().includes('Lade Wetterdaten…') && !s.wx().includes('konnten nicht geladen'), s.wx().slice(0, 120));
  assert.equal(windChip(s.bar()), null);
  assert.equal(s.window.EDSF_WX, undefined);
}
test('Start mit unbrauchbarem Messwert-Speicher: wie ohne Speicher (kein «konnten nicht geladen werden» vor der Antwort)', () => startOhneWerte());

/* ── Böen-Chip (Nachbesserung) und Pistendiagramm; Punkt 13 (avgbearing) ── */
// Böen-Chip wie vor Paket 1 (ab 15 kt gelb, ab 25 kt rot), keine «Jetzt»-Zeile; Pfeil und Windkachel mit avgbearing.
// Zuletzt: Messung veraltet und sonst nichts da, dann ist die Leiste leer und verborgen (kein alter Chip bleibt stehen)
async function rasterDiagramm(main) {
  const s = smoke({ main, netz: () => 'haengt' });
  const el = s.els['wx-content'];
  for (let dir = 10; dir <= 360; dir += 25) {
    for (const kmh of [0.5, 2.6, 3.2, 5.6, 10, 15.2, 22.8, 33.3, 50, 74]) {
      for (const gust of [0, kmh + 11]) {
        s.t.renderWetter(el, gauge({ avgbearing: String(dir), bearing: String((dir + 180) % 360), wspeed: String(kmh), wgust: String(gust) }));
        const svg = el.innerHTML, label = dir + '°/' + kmh + '/' + gust, g = Math.round(gust / 1.852);
        assert.deepEqual(windChip(s.bar()), { dot: g < 15 ? GRUEN : (g < 25 ? GELB : ROT), text: 'Böen ' + g + ' kt' }, label);
        assert.equal(jetzt(s.bar()), null, label + ': keine «Jetzt»-Zeile');
        const pref = /Bevorzugte Piste: <span style="color:var\(--text\);">(.*?)<\/span>/.exec(svg)[1];
        if (pref === 'Windstill') continue;
        const pfeil = /fill="#[0-9a-f]{6}">(\d+)°<\/text><text [^>]*fill="#[0-9a-f]{6}">(\d+) kt<\/text>/.exec(svg);
        assert.equal(+pfeil[1], dir, label + ' Pfeil zeigt avgbearing');
        assert.ok(svg.includes('aus ' + dir + '°</span>'), label + ' Windkachel mit avgbearing');
      }
    }
  }
  s.clock.now = MESS_ZEIT + 45 * MIN;
  s.t.renderBriefing();
  assert.deepEqual([s.bar(), s.els['briefing-bar'].style.display], ['', 'none'], 'Leiste leer und verborgen');
  s.clock.now = NOW;
  s.t.renderBriefing();
  assert.deepEqual([windChip(s.bar()), s.els['briefing-bar'].style.display], [{ dot: ROT, text: 'Böen 46 kt' }, 'block'], 'wieder frisch');
}
test('Böen-Chip (Nachbesserung): Wert und Farbe wie vor Paket 1 für ein Raster aus Richtung (avgbearing) und Stärke; veraltet ohne Chip', () => rasterDiagramm());

async function punkt13(main) {
  const s = smoke({ main, netz: () => 'haengt' });
  const el = s.els['wx-content'];
  // avgbearing gilt, nicht bearing (Momentanwert): Diagramm, Kachel und «Bevorzugte Piste»
  s.t.renderWetter(el, gauge({ bearing: '90', avgbearing: '212' }));
  let svg = el.innerHTML;
  assert.ok(/fill="#[0-9a-f]{6}">212°<\/text>/.test(svg) && !/>90°<\/text>/.test(svg), 'Pfeil aus 212°');
  assert.ok(svg.includes('aus 212°</span>') && !svg.includes('aus 90°'), 'Windkachel');
  assert.ok(svg.includes('Bevorzugte Piste: <span style="color:var(--text);">29</span>'), 'aus 212° (Gegenwind auf 29)');
  assert.deepEqual(windChip(s.bar()), BOE);
  // aus 90° gemittelt, Momentanwert 212°: Piste 11
  s.t.renderWetter(el, gauge({ bearing: '212', avgbearing: '90' }));
  svg = el.innerHTML;
  assert.ok(svg.includes('Bevorzugte Piste: <span style="color:var(--text);">11</span>') && svg.includes('aus 90°</span>'));
  // keine mittlere Richtung (0 oder fehlend) ab 2 kt: kein Diagramm, Kachel ohne Richtung; der Böen-Chip bleibt
  for (const avg of ['0', undefined, '---']) {
    s.t.renderWetter(el, gauge({ bearing: '270', avgbearing: avg }));
    svg = el.innerHTML;
    assert.ok(svg.includes('Keine aktuellen<br>Winddaten') && !svg.includes('Bevorzugte Piste'), String(avg));
    assert.ok(!/aus \d+°/.test(svg) && !svg.includes('270°'), 'keine Richtung aus bearing: ' + avg);
    assert.deepEqual(windChip(s.bar()), BOE, String(avg));
  }
  // windstill ohne Richtung: Diagramm mit «Windstill»; Chip wie vor Paket 1 mit der Böe 0
  s.t.renderWetter(el, gauge({ avgbearing: '0', wspeed: '2', wgust: '0' }));
  assert.ok(el.innerHTML.includes('Bevorzugte Piste: <span style="color:var(--text);">Windstill</span>'));
  assert.deepEqual(windChip(s.bar()), { dot: GRUEN, text: 'Böen 0 kt' });
  // ohne Windwert: kein Böen-Chip
  s.t.renderWetter(el, gauge({ wspeed: '   - -' }));
  assert.equal(windChip(s.bar()), null);
  // Schnittstelle des Rechners unverändert: avgbearing wie bisher
  s.t.renderWetter(el, gauge({ bearing: '90', avgbearing: '212' }));
  assert.equal(s.window.EDSF_WX.windDir, 212);
}
test('Punkt 13: Pistendiagramm, «Bevorzugte Piste» und Windkachel mit avgbearing; ohne Richtung kein Diagramm, der Böen-Chip bleibt', () => punkt13());

/* ── Punkt 15: Sensorausfall (Entscheid E2) mit der Stationsdatei vom 08.12.2026 ── */
async function sensorausfall(main) {
  assert.equal(GAUGE_AUSFALL.SensorContactLost, '1', 'Fixture: Ausfallstand');
  assert.deepEqual([GAUGE_AUSFALL.timeUTC, GAUGE_AUSFALL.wspeed, GAUGE_AUSFALL.temp, GAUGE_AUSFALL.avgbearing, GAUGE_AUSFALL.press],
    ['2026,12,08,13,30,00', '   - -', '   - -', '102', '1036,5']);
  const s = smoke({ main, netz: (u) => netzOk(u, GAUGE_AUSFALL) });
  await tick(20);
  assert.deepEqual(s.errors, []);
  const wx = s.wx();
  assert.ok(wx.includes('<div class="wx-subheader" style="border-color:#f87171;">'), 'Kopfzeile rot');
  assert.ok(wx.includes('<span style="color:#f87171;font-weight:600;white-space:nowrap;">⚠ Kontakt zum Aussensensor verloren</span>'), 'Kopfzeile mit Meldung');
  assert.ok(wx.includes('Station meldet:<br>Kontakt zum<br>Aussensensor verloren</div>') && !wx.includes('Bevorzugte Piste') && !wx.includes('Keine aktuellen'), 'Platzhalter');
  assert.deepEqual(kacheln(wx), ['QNH', 'Niederschlag heute'], 'Entscheid E2: nur QNH und Niederschlag heute');
  assert.ok(wx.includes('1036,5&nbsp;hPa') && wx.includes('0,6&nbsp;mm') && !wx.includes('Daten evtl. veraltet'));
  assert.deepEqual([windChip(s.bar()), jetzt(s.bar())], [null, null], 'kein Böen-Chip, keine «Jetzt»-Zeile');
  assert.deepEqual([s.window.EDSF_WX.src, s.window.EDSF_WX.stale, s.window.EDSF_WX.windKt, s.window.EDSF_WX.qnhHpa], [null, true, null, null]);
  s.t.openBrfModal();
  assert.ok(!s.els['brf-modal-content'].innerHTML.includes('Wind / Böen am Platz'), 'kein Böen-Eintrag');
  // auch wenn die Station bei Sensorausfall noch Windwerte und Regen liefert: keine davon in Feld oder Chips
  const w = smoke({ main, netz: (u) => netzOk(u, Object.assign(clone(GAUGE_AUSFALL), { wspeed: '30', wgust: '45', temp: '2,0', dew: '1,0', rrate: '1,2', bearing: '200' })) });
  await tick(20);
  assert.deepEqual(kacheln(w.wx()), ['QNH', 'Niederschlag heute']);
  assert.ok(!w.wx().includes('Bevorzugte Piste') && !w.wx().includes('Wolkenbasis') && !w.wx().includes('Dichtehöhe'));
  assert.equal(windChip(w.bar()), null);
  assert.ok(!chipsVon(w.bar()).some((c) => /^(Regen jetzt|Böen)/.test(c)), chipsVon(w.bar()).join(' | '));
  w.t.openBrfModal();
  assert.ok(!w.els['brf-modal-content'].innerHTML.includes('Wind / Böen am Platz') && !w.els['brf-modal-content'].innerHTML.includes('es regnet aktuell'));
  // Start aus dem Speicher mit dem Ausfallstand: Meldung sofort; nach dem Ende des Ausfalls wieder Werte
  const b = smoke({ main, store: s.store, now: NOW + 5 * MIN, netz: () => 'haengt' });
  assert.equal(windChip(b.bar()), null);
  assert.ok(b.wx().includes('Station meldet:<br>Kontakt zum<br>Aussensensor verloren'));
  const c = smoke({ main, store: s.store, now: NOW + 5 * MIN });
  await tick(20);
  assert.deepEqual(windChip(c.bar()), BOE, 'nach dem Ausfall wieder der Böen-Chip');
  assert.ok(kacheln(c.wx()).includes('Temperatur') && c.wx().includes('Bevorzugte Piste'));
  // Sensorausfall und alt
  const d = smoke({ main, netz: (u) => netzOk(u, Object.assign(clone(GAUGE_AUSFALL), { timeUTC: '2026,12,07,13,30,00' })) });
  await tick(20);
  assert.equal(windChip(d.bar()), null);
  // Kopfzeile: die Sensormeldung hat Vorrang vor «Daten evtl. veraltet» (Datei über 30 min alt)
  assert.ok(d.wx().includes('>⚠ Kontakt zum Aussensensor verloren</span>') && !d.wx().includes('Daten evtl. veraltet'), 'Vorrang der Sensormeldung');
  assert.ok(d.wx().includes('<div class="wx-subheader" style="border-color:#f87171;">'));
}
test('Punkt 15: Sensorausfall (gauge-data.txt vom 08.12.2026): Meldung im Wetterfeld, kein Böen-Chip, Kacheln nach E2, keine Windwerte', () => sensorausfall());

/* ── Sonnenzeile EDSF: «Flugtag bis» = Sonnenuntergang + 30 min ── */
async function sonnenzeile(main) {
  const s = smoke({ main, netz: () => 'haengt' });
  const bar = () => s.els['sunrise-bar'].textContent;
  const at = (ms) => { s.clock.now = ms; s.t.renderSun(); return SONNE.exec(bar()); };
  let m = at(NOW);
  assert.ok(m && m[7] !== undefined, bar());
  const bis = (+m[4]) * 60 + (+m[5]);
  assert.equal(bis, (+m[2]) * 60 + (+m[3]) + 30);
  // Ortszeit Hütten (UTC+1 im Dezember) -> Zeitpunkt
  const lt = (min) => Date.UTC(2026, 11, 8, 0, min) - 60 * MIN;
  m = at(lt(bis - 60));
  assert.equal(m[6], ', noch 1 h 00');
  m = at(lt(bis - 59));
  assert.equal(m[6], ', noch 59 min');
  m = at(lt(bis - 1));
  assert.equal(m[6], ', noch 1 min');
  m = at(lt(bis));
  assert.equal(m[6], ', beendet');
  m = at(lt(23 * 60 + 50));
  assert.equal(m[6], ', beendet');
  // vor Sonnenaufgang ohne Restzeit; ab Sonnenaufgang mit
  const auf = /^☀ Aufgang (\d\d):(\d\d)/.exec(bar());
  const aufMin = (+auf[1]) * 60 + (+auf[2]);
  m = at(lt(aufMin - 1));
  assert.equal(m[6], undefined, 'vor Sonnenaufgang: ' + bar());
  m = at(lt(aufMin));
  assert.ok(m[6] && m[6].startsWith(', noch '), bar());
  m = at(lt(30));
  assert.equal(m[6], undefined, '00:30');
}
test('Sonnenzeile: «Flugtag bis» Untergang + 30 min, Restzeit erst ab Sonnenaufgang, «beendet» danach', () => sonnenzeile());

test('Punkt 9, Gerüst: Systemschrift; CSS der neuen Zeilen; keine Thermik-Abfrage mehr; Messwerte nur über den Kern; P1; Hallenfreigabe mit Date.now()', () => {
  assert.ok(SRC.includes("      --font:        system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;\n"));
  for (const css of ['    .brf-jetzt { ', '    .brf-jetzt.brf-alt { ', '    .brf-teil { white-space: nowrap; }', '    .brf-netz { ']) assert.ok(SRC.includes(css), css);
  assert.ok(!/loadThermik|TH_URL|thLastLoad|forecast_hours/.test(SRC));
  assert.ok(!/\bfetch\(/.test(cut('    function loadWetter() {', '    function renderWetter(')), 'Messwerte nur über den Kern');
  assert.ok(SRC.includes("    var P1 = { site: 'edsf', tz: 'Europe/Berlin', rwy: { deg: 110, lo: '11', hi: '29' }, ms: 15000,"));
  // Hallenfreigabe (reveal) lädt weiter mit der Uhrzeit; Status-Schlüssel der Halle unverändert
  assert.ok(cut('      function reveal(o) {', '      function setBusy(on) {').includes('        loadImg(img, Date.now());\n'));
  assert.ok(SRC.includes("      return img.getAttribute('data-status-key') || img.getAttribute('data-src');\n"));
  // eine Schreibstelle der Sonnenzeile
  assert.equal(SRC.split("getElementById('sunrise-bar')").length - 1, 1);
  // DABS und ED-R 132 nie rot: keine neue Farbe in der Verbindungszeile ausser Gelb
  assert.ok(SRC.includes('    .brf-netz { margin: 4px 6px 2px; font-size: 0.75rem; color: #f59e0b; line-height: 1.4; }'));
});

/* ── Nachbesserungen nach dem Review: Böe ohne Richtung, veraltete Messwerte in den Chips, Testlücken ── */
// Windstille ohne Richtung mit Böe (Probe des Prüfers): keine «Böen quer» gegen eine erfundene Richtung 0°
async function boeOhneRichtung(main) {
  const s = smoke({ main, netz: () => 'haengt' });
  const el = s.els['wx-content'];
  s.t.renderWetter(el, gauge({ avgbearing: '0', wspeed: '2', wgust: '15' }));
  const wx = el.innerHTML;
  assert.ok(wx.includes('Bevorzugte Piste: <span style="color:var(--text);">Windstill</span>'), 'Diagramm «Windstill»');
  assert.ok(!wx.includes('Böen quer'), 'keine Zeile «Böen quer»');
  assert.equal(s.t.briefing().rwy.hasGust, false, 'p1Rwy ohne Böe');
  assert.ok(kacheln(wx).includes('Böen') && wx.includes('15&nbsp;km/h'), 'Böen-Kachel bleibt');
  assert.deepEqual(windChip(s.bar()), { dot: GRUEN, text: 'Böen 8 kt' }, 'der Böen-Chip nennt die Böe weiter');
  // mit Richtung bleibt «Böen quer»
  s.t.renderWetter(el, gauge({ avgbearing: '212', wspeed: '2', wgust: '15' }));
  assert.ok(el.innerHTML.includes('Böen quer'), 'mit Richtung: «Böen quer»');
}
test('Pistendiagramm: Windstille ohne Richtung mit Böe 15 km/h ergibt keine «Böen quer»; Böen-Kachel und Böen-Chip «Böen 8 kt» bleiben', () => boeOhneRichtung());

// Veraltete Messwerte: kein «Regen jetzt», kein Böen-Chip und kein Böen-Eintrag mehr (Nachbesserung: dieselbe Regel für den Chip)
async function chipsVeraltet(main) {
  const m = smoke({ main, netz: (u) => netzOk(u, gauge({ rrate: '1,2' })) });
  await tick(20);
  const takt = m.intervals.find((x) => x.ms === 60000);
  const modal = () => { m.t.openBrfModal(); return m.els['brf-modal-content'].innerHTML; };
  const frisch = (label) => {
    const chips = chipsVon(m.bar());
    assert.ok(chips.includes('Regen jetzt') && !chips.some((c) => /^Regen \d/.test(c)), label + ': ' + chips.join(' | '));
    assert.deepEqual(windChip(m.bar()), BOE, label + ': Böen-Chip');
    assert.ok(modal().includes('16 kt Böenspitze') && modal().includes('es regnet aktuell'), label + ': Erklärfenster');
  };
  frisch('frisch');
  m.clock.now = MESS_ZEIT + 45 * MIN - 1;
  takt.f();
  frisch('44 min');
  const n = m.fetched.length;
  m.clock.now = MESS_ZEIT + 50 * MIN;
  takt.f();
  assert.equal(m.fetched.length, n, 'Minutentakt ohne Netz');
  const chips = chipsVon(m.bar());
  assert.ok(!chips.includes('Regen jetzt') && chips.includes('Regen 10 %'), '50 min: Regenwahrscheinlichkeit statt «Regen jetzt»: ' + chips.join(' | '));
  const h = modal();
  assert.ok(!h.includes('Wind / Böen am Platz') && !h.includes('Böenspitze') && !h.includes('es regnet aktuell') && h.includes('Regenwahrscheinlichkeit'), 'Erklärfenster ohne Böen-Eintrag');
  assert.equal(windChip(m.bar()), null, '50 min: kein Böen-Chip');
  // frisch geladen, aber die Datei ist 180 min alt; ohne lesbare Messzeit: von Anfang an ohne
  for (const [label, over] of [['180 min alt', { timeUTC: '2026,12,08,10,40,00' }], ['ohne Messzeit', { timeUTC: 'kaputt' }]]) {
    const g = smoke({ main, netz: (u) => netzOk(u, gauge(Object.assign({ rrate: '1,2' }, over))) });
    await tick(20);
    const c = chipsVon(g.bar());
    assert.ok(!c.includes('Regen jetzt') && c.includes('Regen 10 %'), label + ': ' + c.join(' | '));
    assert.equal(windChip(g.bar()), null, label + ': kein Böen-Chip');
    g.t.openBrfModal();
    assert.ok(!g.els['brf-modal-content'].innerHTML.includes('Wind / Böen am Platz'), label + ': kein Böen-Eintrag');
  }
}
test('Veraltete Messwerte: kein «Regen jetzt», kein Böen-Chip und kein Böen-Eintrag im Erklärfenster (Minutentakt, 180 min alt, ohne Messzeit)', () => chipsVeraltet());

// L16: Die Verbindungszeile folgt auch Kamera- und Briefing-Abrufen (P1.nachAbruf)
async function nachAbruf(main) {
  const aus = new Set();
  const s = smoke({ main, netz: (u) => ([...aus].some((p) => u.startsWith(p)) ? null : netzOk(u)) });
  await tick(20);
  assert.equal(netzZeile(s.bar()), '');
  const camTakt = s.intervals.find((x) => x.ms === 90000);
  aus.add('data/cam-status.json');
  s.clock.now += 2 * MIN;
  camTakt.f();
  await tick(20);
  assert.equal(netzZeile(s.bar()), '⚠ Keine Verbindung – Stand 14:40 (Kameras)', 'nach dem Kamera-Fehlabruf');
  aus.clear();
  s.clock.now += MIN;
  camTakt.f();
  await tick(20);
  assert.equal(netzZeile(s.bar()), '', 'Kameras wieder da');
  aus.add('data/ai_status.json');
  aus.add('data/dabs.json');
  s.clock.now += MIN;
  await s.t.loadAi();
  await tick(20);
  assert.equal(netzZeile(s.bar()), '⚠ Keine Verbindung – Stand 14:40 (Briefing, DABS)', 'nach dem Briefing-Fehlabruf');
}
test('Verbindungszeile wird nach einem Kamera- oder Briefing-Abruf nachgeführt (ohne eigenen Aufruf der Leiste)', () => nachAbruf());

// L20: Ein Fehlabruf der Prognose sperrt nur 60 s, nicht 15 min
async function prognoseSperre(main) {
  let aus = false;
  const s = smoke({ main, netz: (u) => (aus ? null : netzOk(u)) });
  await tick(20);
  const om = () => s.fetched.filter((u) => u.startsWith('https://api.open-meteo.com/')).length;
  assert.equal(om(), 1);
  aus = true;
  s.clock.now += 16 * MIN;
  await s.t.loadOpenMeteo();
  await tick(20);
  assert.equal(om(), 2, 'nach 16 min ein Abruf (scheitert)');
  assert.deepEqual([zsKopf(s), s.els['thermik-content'].innerHTML.includes('Stand 14:40')],
    ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:40', true], 'gespeicherter Stand');
  aus = false;
  s.clock.now += 59999;
  await s.t.loadOpenMeteo();
  assert.equal(om(), 2, 'unter 60 s kein neuer Versuch');
  s.clock.now += 1;
  await s.t.loadOpenMeteo();
  await tick(20);
  assert.equal(om(), 3, '60 s nach dem Fehlabruf: neuer Versuch');
  assert.deepEqual([zsKopf(s), s.els['thermik-content'].innerHTML.includes('Stand'), omChips(s)],
    ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:57', false, OM_CHIPS], 'wieder frisch: Zeitstrahl mit dem neuen Abruf, Thermik ohne «Stand»');
  s.clock.now += 14 * MIN;
  await s.t.loadOpenMeteo();
  assert.equal(om(), 3, 'nach dem Erfolg wieder 15 min Ruhe');
}
test('Prognose: ein Fehlabruf sperrt 60 s, ein Erfolg 15 min', () => prognoseSperre());

// Ampel aus den 12 Stunden des Zeitstrahls (seit 09.12.2026, omAmpel): 12 Stempel ab der ersten Spalte der Ansicht «nächste 6 h»,
// vor Minute 30 ab der laufenden Stunde, ab Minute 30 ab der nächsten; gesucht über den Versatz der Antwort (p2Key). Um 14:20
// zählen 14:00 bis 01:00, um 14:40 15:00 bis 02:00, die Stunde knapp davor und knapp danach nie. In jedem Fall trägt ein
// einziger Stempel das Maximum (bis 09.12.2026 prüfte der Test die beiden Ränder nicht einzeln, Befund S3 der Prüfung).
function omMit(f) {
  const d = omAntwort();
  f(d.hourly, (hhmm, tag) => d.hourly.time.indexOf('2026-12-' + (tag || '08') + 'T' + hhmm));
  return d;
}
const VOR_30 = NOW - 20 * MIN;                                   // 14:20 (NOW ist 14:40)
// [jetzt, Uhrzeit, erster Stempel, letzter Stempel, knapp davor, knapp danach]
const FENSTER = [[VOR_30, '14:20', ['14:00'], ['01:00', '09'], ['13:00'], ['02:00', '09']],
  [NOW, '14:40', ['15:00'], ['02:00', '09'], ['14:00'], ['03:00', '09']]];
const spitze = (wo, cape, regen) => (h, i) => { h.cape[i(...wo)] = cape; h.precipitation_probability[i(...wo)] = regen; };
const gewitter = (wo, code) => (h, i) => { h.weather_code[i(...wo)] = code; };
// Antwort vom Samstag 24.10.2026 (MESZ, Versatz 7200, Stempel ab 24.10. 00:00), Werte wie omAntwort
function omOktober(f) {
  const d = omAntwort();
  d.utc_offset_seconds = 7200;
  d.hourly.time = d.hourly.time.map((t, k) => new Date(Date.UTC(2026, 9, 24, k)).toISOString().slice(0, 16));
  f(d.hourly, (stempel) => d.hourly.time.indexOf(stempel));
  return d;
}
async function ampelFenster(main) {
  const mit = async (now, d) => {
    const s = smoke({ main, now, netz: (u) => (u.startsWith('https://api.open-meteo.com/') ? d : netzOk(u)) });
    await tick(20);
    return omChips(s);
  };
  for (const [now, uhr, erster, letzter, davor, danach] of FENSTER) {
    assert.deepEqual(await mit(now, omMit(spitze(erster, 900, 70))), ['CAPE 900', 'Regen 70 %'], uhr + ': allein der erste Stempel ' + erster[0]);
    assert.deepEqual(await mit(now, omMit(spitze(letzter, 800, 60))), ['CAPE 800', 'Regen 60 %'], uhr + ': allein der letzte Stempel ' + letzter[0]);
    assert.deepEqual(await mit(now, omMit(gewitter(erster, 95))), ['Gewitter!', 'Regen 10 %'], uhr + ': Gewitter allein am ersten Stempel');
    assert.deepEqual(await mit(now, omMit(gewitter(letzter, 99))), ['Gewitter!', 'Regen 10 %'], uhr + ': Gewitter allein am letzten Stempel');
    for (const aussen of [davor, danach]) {                      // je eine Spitze knapp ausserhalb, vorne und hinten
      assert.deepEqual(await mit(now, omMit(spitze(aussen, 2000, 90))), OM_CHIPS, uhr + ': ' + aussen[0] + ' zählt nicht');
      assert.deepEqual(await mit(now, omMit(gewitter(aussen, 96))), OM_CHIPS, uhr + ': Gewitter um ' + aussen[0] + ' zählt nicht');
    }
  }
  // Umstellungsnacht 25.10.2026, 02:40 MESZ (00:40 UTC), Antwort vom Samstag (Versatz 7200): die erste Spalte (01:00 UTC,
  // 02:00 MEZ) hat in der Antwort den Stempel «03:00»; die «02:00» der Antwort (00:00 UTC) liegt davor und zählt nicht
  const NACHT = Date.UTC(2026, 9, 25, 0, 40);
  const okt = (stempel) => (h, i) => { h.cape[i(stempel)] = 900; h.precipitation_probability[i(stempel)] = 70; };
  assert.deepEqual(await mit(NACHT, omOktober(okt('2026-10-25T03:00'))), ['CAPE 900', 'Regen 70 %'], 'Umstellung: «03:00» der Antwort zählt');
  assert.deepEqual(await mit(NACHT, omOktober(okt('2026-10-25T02:00'))), OM_CHIPS, 'Umstellung: «02:00» der Antwort zählt nicht');
}
test('Ampel aus den 12 h des Zeitstrahls: um 14:20 14:00 bis 01:00, um 14:40 15:00 bis 02:00; je allein der erste und der letzte ' +
  'Stempel zählt, die Stunde knapp davor und danach nicht (CAPE, Regen, Gewitter); Umstellungsnacht über den Versatz der Antwort',
  () => ampelFenster());
// Minutentakt: das Fenster rückt ab Minute 30 ohne neuen Abruf mit dem Zeitstrahl weiter (omAmpel im Minutentakt)
async function ampelTakt(main) {
  const d = omMit(spitze(['14:00'], 900, 70));
  const s = smoke({ main, now: VOR_30, netz: (u) => (u.startsWith('https://api.open-meteo.com/') ? d : netzOk(u)) });
  await tick(20);
  const takt = s.intervals.find((x) => x.ms === 60000), n = s.fetched.length;
  assert.deepEqual(omChips(s), ['CAPE 900', 'Regen 70 %'], '14:20: 14:00 zählt');
  s.clock.now = VOR_30 + 9 * MIN;
  takt.f();
  assert.deepEqual(omChips(s), ['CAPE 900', 'Regen 70 %'], '14:29: 14:00 zählt noch');
  s.clock.now = VOR_30 + 10 * MIN;
  takt.f();
  assert.deepEqual(omChips(s), OM_CHIPS, '14:30: Fenster ab 15:00');
  assert.equal(s.fetched.length, n, 'ohne neuen Abruf');
}
test('Minutentakt: das 12-h-Fenster der Ampel rückt ab Minute 30 ohne neuen Abruf mit dem Zeitstrahl weiter', () => ampelTakt());

// L25: Der 10-Minuten-Takt holt auch die Messwerte
async function zehnMinutenTakt(main) {
  const s = smoke({ main });
  await tick(20);
  const gz = () => s.fetched.filter((u) => u.startsWith('gauge-data.txt')).length;
  assert.equal(gz(), 1);
  const takt = s.intervals.find((x) => x.ms === 600000);
  assert.ok(takt, '10-Minuten-Takt');
  s.clock.now += 10 * MIN;
  takt.f();
  await tick(20);
  assert.equal(gz(), 2, 'der Takt holt die Messwerte');
  assert.deepEqual(windChip(s.bar()), BOE);
}
test('10-Minuten-Takt: holt die Messwerte (Stationsdatei) neu', () => zehnMinutenTakt());

// A07: briefing.rwy (dieselbe Rechnung wie das Diagramm) gilt nur für die eben gezeichnete Lage
async function rwyNeu(main) {
  const s = smoke({ main, netz: () => 'haengt' });
  const el = s.els['wx-content'];
  s.t.renderWetter(el, gauge());
  assert.equal(s.t.briefing().rwy.pref, '29');
  for (const [label, over] of [['ohne Richtung', { avgbearing: '0' }], ['ohne Windwert', { wspeed: '   - -' }], ['Sensorausfall', { SensorContactLost: '1' }]]) {
    s.t.renderWetter(el, gauge());
    s.t.renderWetter(el, gauge(over));
    assert.equal(s.t.briefing().rwy, null, label + ': keine Piste vom letzten Mal');
  }
}
test('Pistenwahl (briefing.rwy) entfällt ohne Diagramm; kein Wert vom letzten Mal', () => rwyNeu());

// A06 und A08: Windstille-Grenze unter 2 kt; Richtung der Windkachel gerundet
async function grenzenKachel(main) {
  const s = smoke({ main, netz: () => 'haengt' });
  const el = s.els['wx-content'];
  s.t.renderWetter(el, gauge({ avgbearing: '0', wspeed: '2,7', wgust: '0' }));     // 1,46 kt -> 1 kt: windstill, Diagramm
  assert.ok(el.innerHTML.includes('Bevorzugte Piste: <span style="color:var(--text);">Windstill</span>'), '1 kt ohne Richtung: Windstill');
  s.t.renderWetter(el, gauge({ avgbearing: '0', wspeed: '3', wgust: '0' }));       // 1,62 kt -> 2 kt: Richtung fehlt
  assert.ok(el.innerHTML.includes('Keine aktuellen<br>Winddaten') && !el.innerHTML.includes('Bevorzugte Piste'), '2 kt ohne Richtung: kein Diagramm');
  s.t.renderWetter(el, gauge({ avgbearing: '0', wspeed: '8', wgust: '0' }));       // 4,3 kt -> 4 kt
  assert.ok(el.innerHTML.includes('Keine aktuellen<br>Winddaten'), '4 kt ohne Richtung: kein Diagramm');
  s.t.renderWetter(el, gauge({ avgbearing: '212,6' }));
  assert.ok(el.innerHTML.includes('aus 213°</span>') && !/aus 212[.,]6/.test(el.innerHTML), 'Windkachel gerundet');
}
test('Windstille-Grenze fürs Diagramm unter 2 kt; Richtung in der Windkachel gerundet', () => grenzenKachel());

// C16: Hallenfreigabe lädt das Bild mit der Uhrzeit (gemerkter Schlüssel und Code-Eingabe; Krypto nachgebaut)
const HALLE_CODE = cut('    /* ── Flugzeughalle: Sichtschutz', '\n  })();\n\n  // ===== OGN Fluganalyse');
function halleEnv(o) {
  o = o || {};
  const clock = { now: NOW };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  const el = (extra) => Object.assign({ style: {}, textContent: '', value: '', disabled: false, ls: {}, addEventListener(ev, f) { this.ls[ev] = f; }, focus() {} }, extra);
  const img = { dataset: {}, attrs: { 'data-status-key': 'halle' }, setAttribute(n, v) { this.attrs[n] = v; }, getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; } };
  const link = el({ attrs: {}, setAttribute(n, v) { this.attrs[n] = v; } });
  const box = el();
  const overlay = el({ querySelector: () => box });
  const card = { querySelector: (sel) => (sel === 'img.live-cam' ? img : (sel === '.cam-header a' ? link : null)) };
  const ids = { 'halle-card': card, 'halle-lock': overlay, 'halle-input': el(), 'halle-btn': el(), 'halle-err': el() };
  const store = new Map(Object.entries(o.store || {}));
  const nutzlast = JSON.stringify({ src: 'https://wsrv.nl/?url=x.example/h.jpg', href: 'https://x.example/' });
  const subtle = { importKey: () => Promise.resolve({}), deriveBits: () => Promise.resolve(new Uint8Array(32).buffer),
    decrypt: () => Promise.resolve(new TextEncoder().encode(nutzlast).buffer) };
  const calls = [];
  const env = { document: { getElementById: (id) => ids[id] || null }, window: { crypto: { subtle } }, Date: FakeDate,
    storeGet: (k) => (store.has(k) ? store.get(k) : null), storeSet: (k, v) => { if (v === null) store.delete(k); else store.set(k, v); },
    loadImg: (...a) => calls.push(a) };
  new Function(...Object.keys(env), o.code || HALLE_CODE)(...Object.values(env));
  return { clock, img, ids, store, calls, overlay };
}
async function halleFreigabe(code) {
  // gemerkter Schlüssel: still entsperrt, Bild mit der Uhrzeit
  const a = halleEnv({ code, store: { 'edsf-halle-key': Buffer.alloc(32).toString('base64') } });
  await tick(20);
  assert.deepEqual(a.calls.map((c) => c.slice(1)), [[NOW]], 'gemerkter Schlüssel: loadImg(img, Uhrzeit)');
  assert.equal(a.calls[0][0], a.img);
  assert.deepEqual([a.img.attrs['data-src'], a.img.dataset.initialized, a.overlay.style.display], ['https://wsrv.nl/?url=x.example/h.jpg', '1', 'none']);
  // Code-Eingabe einige Minuten später: ebenfalls mit der Uhrzeit von jetzt
  const b = halleEnv({ code });
  b.clock.now = NOW + 7 * MIN;
  b.ids['halle-input'].value = '1234';
  b.ids['halle-btn'].ls.click();
  await tick(20);
  assert.deepEqual(b.calls.map((c) => c.slice(1)), [[NOW + 7 * MIN]], 'Code-Eingabe: loadImg(img, Uhrzeit)');
  assert.ok(b.store.has('edsf-halle-key'), 'Schlüssel gemerkt');
}
test('Flugzeughalle: Freigabe lädt das Bild mit der Uhrzeit (gemerkter Schlüssel und Code-Eingabe)', () => halleFreigabe());

/* ── Mutationsproben am Hauptskript ── */
function mainMutiert(from, to) {
  assert.equal(MAIN.split(from).length - 1, 1, 'Mutationsstelle nicht eindeutig: ' + from);
  return MAIN.replace(from, to);
}
test('Mutationsproben Hauptskript: Speicher, Fehlabruf, Laufnummern, Chips, Zeitlimits, veraltet, Punkt 13, Punkt 15, Sonnenzeile', async () => {
  const cases = [
    ['Start: Briefing und DABS nicht aus dem Speicher', mainMutiert('      if (g && aiObj(g.d)) ai.data = g.d;\n', ''), briefingSpeicher],
    ['Fehlabruf Briefing verwirft den Stand', mainMutiert('if (r.d) ai.data = r.d; else if (ai.data === undefined) ai.data = null;', 'ai.data = r.d;'), briefingSpeicher],
    ['Fehlabruf DABS verwirft den Stand', mainMutiert('if (r.d) ai.dabs = r.d; else if (ai.dabs === undefined) ai.dabs = null;', 'ai.dabs = r.d;'), briefingSpeicher],
    ['ohne Laufnummer Briefing', mainMutiert('if (seq === aiSeq) {', 'if (true) {'), laufnummern],
    ['ohne Laufnummer DABS', mainMutiert('if (seq !== dabsSeq) return; ', ''), laufnummern],
    ['ohne Laufnummer Prognose', mainMutiert('        if (seq !== omSeq) return;\n', ''), laufnummern],
    ['ohne Laufnummer Messwerte', mainMutiert('        if (seq !== wxSeq) return;         // überholt\n', ''), wxLaufnummer],
    ['Prognose weg: Chips bleiben', mainMutiert('delete briefing.capeMax; delete briefing.hasTs; delete briefing.rainProb;', ''), prognoseWeg],
    ['Prognose weg: Thermik-Chip bleibt', mainMutiert('        delete briefing.thermik;\n', ''), prognoseWeg],
    ['Ampel: 13 h statt 12 h', mainMutiert('p2Key(d, p2Achse(now, 0).t0), 12)', 'p2Key(d, p2Achse(now, 0).t0), 13)'), ampelFenster],
    ['Ampel: ab der Stunde davor', mainMutiert('p2Achse(now, 0).t0), 12)', 'p2Achse(now, 0).t0 - 3600000), 12)'), ampelFenster],
    ['Ampel: ganze Antwort statt 12 h', mainMutiert('if (om) omAmpelWerte(om);', 'if (om) omAmpelWerte(d);'), ampelFenster],
    // Nachbesserung 09.12.2026 (Befunde S1 bis S3 der Prüfung): Anfang des Fensters, Versatz der Antwort, Minutentakt
    ['Ampel: ab der nächsten Stunde mit 11 Stempeln', mainMutiert('p2Achse(now, 0).t0), 12)', 'p2Achse(now, 0).t0 + 3600000), 11)'), ampelFenster],
    ['Ampel: erste Stunde übersprungen', mainMutiert('for (var j = 0; j < h.time.length; j++) {', 'for (var j = 1; j < h.time.length; j++) {'), ampelFenster],
    ['Ampel: Gewitter nicht in der ersten Stunde', mainMutiert('if (wc !== null && wc >= 95) hasTs = true;', 'if (wc !== null && wc >= 95 && j > 0) hasTs = true;'), ampelFenster],
    ['Ampel: ab der laufenden Stunde (bis 09.12.2026)', mainMutiert('p2Key(d, p2Achse(now, 0).t0)', 'p1Stunde(now)'), ampelFenster],
    ['Ampel: Ortszeit statt Versatz der Antwort', mainMutiert('p2Key(d, p2Achse(now, 0).t0)', 'p1Stunde(p2Achse(now, 0).t0)'), ampelFenster],
    ['Ampel: Minutentakt ohne neues Fenster', mainMutiert('      omAmpel(Date.now());\n', ''), ampelTakt],
    ['Stationsdatei mit 1 h', mainMutiert("p1Json('gauge-data.txt?t=' + Date.now(), P1.ms)", "p1Json('gauge-data.txt?t=' + Date.now(), 3600000)"), zeitlimits],
    ['Start: Messwerte nicht aus dem Speicher', mainMutiert('      wxAusSpeicher(now);\n', ''), startSpeicher],
    ['«Lade Wetterdaten…» bei jedem Abruf', mainMutiert("if (!wxLoadedAt) el.innerHTML = '<div", "el.innerHTML = '<div"), startSpeicher],
    ['Fehlabruf zeigt trotz Speicher «konnten nicht geladen werden»', mainMutiert('      if (r.d) {\n        try { renderWetter(el, r.d); return; }', '      if (r.ok) {\n        try { renderWetter(el, r.d); return; }'), startSpeicher],
    ['Start zeichnet jeden gespeicherten Eintrag', mainMutiert('      if (!g || !gaugeObjekt(g.d)) return false;\n', '      if (!g) return false;\n'), startOhneWerte],
    ['veraltet erst über 45 min', mainMutiert('return alter === null || alter >= EDSF_WX_STALE_MIN;', 'return alter === null || alter > EDSF_WX_STALE_MIN;'), minutentakt],
    ['Alter vom Ladezeitpunkt', mainMutiert('var alter = (!w || w.zeit === null) ? null : (now - w.zeit) / 60000;', 'var alter = (!w || w.zeit === null) ? null : (wxLoadedAt - w.zeit) / 60000;'), minutentakt],
    ['ohne lesbare Messzeit frisch', mainMutiert('return alter === null || alter >= EDSF_WX_STALE_MIN;', 'return alter !== null && alter >= EDSF_WX_STALE_MIN;'), veraltet],
    ['Minutentakt ohne Sonnenzeile', mainMutiert('      renderBriefing();\n      renderSun();\n    }, 60000);', '      renderBriefing();\n    }, 60000);'), minutentakt],
    ['Punkt 13: Richtung aus bearing', mainMutiert('var avgDir = edsfNum(d.avgbearing)', 'var avgDir = edsfNum(d.bearing)'), punkt13],
    ['Punkt 13: Kachel mit bearing', mainMutiert("var windDir = hasDir ? Math.round(avgDir) + '°' : '';", "var windDir = d.bearing ? d.bearing + '°' : '';"), punkt13],
    ['Punkt 13: Diagramm ohne Richtung', mainMutiert('} else if (hasWind && (hasDir || Math.round(wspeed / 1.852) < 2)) {', '} else if (hasWind) {'), punkt13],
    ['Punkt 13: Raster mit bearing', mainMutiert('var avgDir = edsfNum(d.avgbearing)', 'var avgDir = edsfNum(d.bearing)'), rasterDiagramm],
    ['Punkt 15: Platzhalter ohne Meldung', mainMutiert("      if (sensorLost) {\n        platzhalter =", "      if (false) {\n        platzhalter ="), sensorausfall],
    ['Punkt 15: Kopfzeile ohne Meldung', mainMutiert("var warnung = sensorLost ? '⚠ Kontakt zum Aussensensor verloren' : ", 'var warnung = '), sensorausfall],
    ['Punkt 15: alle Kacheln', mainMutiert("(sensorLost ? '' : stat('Temperatur', tempVal, tempSub))", "stat('Temperatur', tempVal, tempSub)"), sensorausfall],
    ['Punkt 15: Regen jetzt aus dem Aussensensor', mainMutiert('briefing.rainNow = (isNaN(rrNow) || sensorLost) ? 0 : rrNow;', 'briefing.rainNow = isNaN(rrNow) ? 0 : rrNow;'), sensorausfall],
    ['Punkt 15: Böen aus dem Aussensensor', mainMutiert('briefing.gustKt  = (hasWind && !sensorLost) ? gustKt : null;', 'briefing.gustKt  = hasWind ? gustKt : null;'), sensorausfall],
    ['Sonnenzeile ohne +30 min', mainMutiert("{ wort: 'Flugtag bis', min: set + 30 }", "{ wort: 'Flugtag bis', min: set }"), sonnenzeile],
    ['Wetterteil überschreibt die Sonnenzeile', mainMutiert('      renderSun();                         // Sonnenzeile mit Restzeit (Paket 1, Punkt 8)\n',
      "      document.getElementById('sunrise-bar').innerHTML = 'x';\n"), sonnenWetter],
    ['Böe ohne Richtung im Diagramm', mainMutiert('var diagWgst = (isStrictlyVariable || !hasDir) ? 0 : wgust;', 'var diagWgst = isStrictlyVariable ? 0 : wgust;'), boeOhneRichtung],
    ['veraltete Messwerte: «Regen jetzt» bleibt', mainMutiert('if (!wxAlt && briefing.rainNow > 0) {', 'if (briefing.rainNow > 0) {'), chipsVeraltet],
    ['veraltete Messwerte: Böen-Eintrag bleibt', mainMutiert('if (!wxAlt && briefing.gustKt !== undefined', 'if (briefing.gustKt !== undefined'), chipsVeraltet],
    // Nachbesserung Paket 1: Böen-Chip statt «Jetzt»-Zeile, leere Leiste ohne alten Chip
    ['Böen-Chip nur im Erklärfenster (wie Paket 1)', mainMutiert('        out.push({\n          color: g < 15 ? G : (g < 25 ? Y : R),',
      '        out.push({\n          nurDetail: true,\n          color: g < 15 ? G : (g < 25 ? Y : R),'), rasterDiagramm],
    ['«Jetzt»-Zeile wieder in der Leiste', mainMutiert('      data.forEach(function (d) { if (!d.nurDetail) html += brfChip(d.color, d.chip); });',
      '      html += p1Jetzt(null, now);\n      data.forEach(function (d) { if (!d.nurDetail) html += brfChip(d.color, d.chip); });'), rasterDiagramm],
    ['leere Leiste behält den alten Chip', mainMutiert("if (!html) { bar.innerHTML = ''; bar.style.display = 'none'; return; }", 'if (!html) return;'), rasterDiagramm],
    ['L16 Verbindungszeile nicht nachgeführt', mainMutiert('P1.nachAbruf = function () { renderBriefing(); };', 'P1.nachAbruf = function () {};'), nachAbruf],
    ['L20 Prognose: Fehlabruf sperrt 15 min', mainMutiert('if (r.ok) omLastLoad = r.t;', 'omLastLoad = Date.now();'), prognoseSperre],
    ['L25 10-min-Takt ohne Messwerte', mainMutiert('      loadOpenMeteo();\n      loadWetter();\n      loadAi();\n    }, 600000);', '      loadOpenMeteo();\n      loadAi();\n    }, 600000);'), zehnMinutenTakt],
    ['A07 briefing.rwy bleibt stehen', mainMutiert('      var diagramHtml, platzhalter = null;\n      briefing.rwy = null;\n', '      var diagramHtml, platzhalter = null;\n'), rwyNeu],
    ['S08 Kopfzeile: «veraltet» vor Sensorausfall', mainMutiert("var warnung = sensorLost ? '⚠ Kontakt zum Aussensensor verloren' : (stationStale ? '⚠ Daten evtl. veraltet' : '');",
      "var warnung = stationStale ? '⚠ Daten evtl. veraltet' : (sensorLost ? '⚠ Kontakt zum Aussensensor verloren' : '');"), sensorausfall],
    ['A06 Windstille-Grenze 5 kt', mainMutiert('(hasDir || Math.round(wspeed / 1.852) < 2)', '(hasDir || Math.round(wspeed / 1.852) < 5)'), grenzenKachel],
    ['A08 Kachel: Richtung ungerundet', mainMutiert("var windDir = hasDir ? Math.round(avgDir) + '°' : '';", "var windDir = hasDir ? avgDir + '°' : '';"), grenzenKachel],
    ['C16 Hallenfreigabe ohne Date.now()', (() => {
      assert.equal(HALLE_CODE.split('        loadImg(img, Date.now());').length - 1, 1);
      return HALLE_CODE.replace('        loadImg(img, Date.now());', '        loadImg(img);');
    })(), halleFreigabe]
  ];
  for (const [label, code, check] of cases) {
    let caught = false;
    try { await check(code); } catch (err) { caught = true; }
    assert.ok(caught, 'Mutante nicht erkannt: ' + label);
  }
});
async function sonnenWetter(main) {
  const s = smoke({ main });
  await tick(20);
  assert.ok(SONNE.test(s.els['sunrise-bar'].textContent), s.els['sunrise-bar'].textContent);
  assert.equal(s.els['sunrise-bar'].innerHTML, '');
}

/* ── Mutationsproben der Kameras: jede Änderung muss ein Test bemerken ── */
function camMutiert(from, to) {
  assert.equal(CAM_CODE.split(from).length - 1, 1, 'Mutationsstelle nicht eindeutig: ' + from);
  return CAM_CODE.replace(from, to);
}
test('Mutationsproben Kameras: t=lastChange, Statusfehler, Ersatzbild, Alter, Rückfall, Laufnummern, Sperre, stehende Statusdatei, Halle, Wartezeit, Übernahme', async () => {
  const cases = [
    ['t=lastChange zurück auf Date.now()', camMutiert('? e.lastChange : now);', '? now : now);'), camStatusVorBild],
    ['Statusfehler liefert {}', camMutiert("return p1Quelle('cam', p1Json('data/cam-status.json?t=' + Date.now(), P1.ms), camObjekt);",
      "return fetch('data/cam-status.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; })" +
      ".catch(function () { return {}; }).then(function (d) { return { d: d, t: Date.now(), ok: true }; });"), camStatusFehler],
    ['onerror setzt immer das Ersatzbild', camMutiert("if (img.dataset.p1Bild === '1') {\n          img.dataset.loadError = '1';", "if (false) {\n          img.dataset.loadError = '1';"), camLadefehler],
    ['Alter aus dem Status statt aus dem angezeigten Bild', camMutiert('var lc = shown || (entry && entry.lastChange) || 0;', 'var lc = (entry && entry.lastChange) || 0;'), camLadefehler],
    ['zeitgesteuert schon nach dem ersten Fehler', camMutiert('return camFehler >= 3 && Date.now() - camFehlerSeit >= 1.5 * REFRESH_MS;', 'return camFehler >= 1;'), camStatusFehler],
    ['Rückfall ohne Zeitbedingung', camMutiert('return camFehler >= 3 && Date.now() - camFehlerSeit >= 1.5 * REFRESH_MS;', 'return camFehler >= 3;'), camRueckfall],
    ['Rückfall ohne Zeitbedingung (Grenze)', camMutiert('return camFehler >= 3 && Date.now() - camFehlerSeit >= 1.5 * REFRESH_MS;', 'return camFehler >= 3;'), camRueckfallGrenze],
    ['Rückfall erst nach 2 Takten', camMutiert('>= 1.5 * REFRESH_MS;', '>= 2 * REFRESH_MS;'), camRueckfallGrenze],
    ['Rückfall erst nach 20 Takten', camMutiert('>= 1.5 * REFRESH_MS;', '>= 20 * REFRESH_MS;'), camRueckfallGrenze],
    ['Rückfall schon nach 1 Takt', camMutiert('>= 1.5 * REFRESH_MS;', '>= 1 * REFRESH_MS;'), camRueckfallGrenze],
    ['K15 loadedChange aus dem Status beim Eintreffen', camMutiert('        img.dataset.loadedChange = img.p1LaeuftStand;',
      "        var e2 = camStatus[statusKey(img)];\n        img.dataset.loadedChange = (e2 && e2.lastChange) ? String(e2.lastChange) : '';"), camStandBeimAnfordern],
    ['K18 Status als Liste gilt als gültig', camMutiert("function camObjekt(d) { return !!d && typeof d === 'object' && !Array.isArray(d); }",
      "function camObjekt(d) { return !!d && typeof d === 'object'; }"), camStatusListe],
    ['N04 camReady ohne Laufnummer', camMutiert('        if (seq !== camSeq) { resolve(); return; }   // überholt\n', ''), camReadyUeberholt],
    ['N07 Sperre gleicher Stand ohne 60-s-Grenze', camMutiert('if (img.p1Laeuft && now - img.p1Laeuft < 60000 && img.p1LaeuftStand === stand) return;',
      'if (img.p1Laeuft && img.p1LaeuftStand === stand) return;'), camHaengt],
    ['Fehlerzähler wird nie zurückgesetzt', camMutiert('if (r.ok) { camStatus = r.d; camStatusAb = ab; camFehler = 0; camFehlerSeit = 0; }', 'if (r.ok) { camStatus = r.d; camStatusAb = ab; }'), camRueckfall],
    ['gescheiterter Erstabruf setzt «Letzter Refresh»', camMutiert('        if (r.ok && lastEl) lastEl.textContent = nowStr();\n      });\n    });',
      '        if (lastEl) lastEl.textContent = nowStr();\n      });\n    });'), camRueckfall],
    ['kein Nachfassen', camMutiert('if (!nachgefasst) {', 'if (false) {'), camLadefehler],
    ['onerror ohne Prüfung der Laufnummer', camMutiert('        if (img.p1Nr !== nr) return;\n        if (!nachgefasst)', '        if (!nachgefasst)'), camSperre],
    ['Sperre 60 s auch bei neuerem Stand', camMutiert(' && img.p1LaeuftStand === stand) return;', ') return;'), camSperre],
    ['Rückkehr lädt das Briefing nie', camMutiert('      if (Date.now() - ai.loadedAt > 600000) loadAi();\n', ''), camRueckkehr],
    ['Rückkehr lädt die Messwerte nie', camMutiert('      if (wxLoadedAt && Date.now() - wxLoadedAt > 300000) loadWetter();\n', ''), camRueckkehr],
    ['ohne Laufnummer des Kamerastatus', camMutiert('        if (seq !== camSeq) return;        // überholt\n', ''), camUeberholt],
    ['stehende Statusdatei nicht erkannt', camMutiert(' && camLebt(now)) ? e.lastChange', ') ? e.lastChange'), camStehend],
    ['Grenze 30 min verschoben', camMutiert('now - neu <= CAM_LEBT_MIN * 60000', 'now - neu < CAM_LEBT_MIN * 60000'), camStehend],
    ['Bild verschwindet beim Nachladen', camMutiert("      img.p1LaeuftStand = stand;\n\n      var container = img.closest('.media-container');\n      if (img.dataset.p1Bild !== '1') {",
      "      img.p1LaeuftStand = stand;\n\n      var container = img.closest('.media-container');\n      if (true) {"), camLadefehler],
    ['Statusfehler: Halle ohne Punkt', camMutiert('          } else {\n            applyStatusToCam(img);\n          }\n        });\n        if (r.ok && lastEl)',
      '          }\n        });\n        if (r.ok && lastEl)'), camHalle],
    // Nachbesserung Paket 1: Wartezeit, Übernahme statt zweitem Laden; nach der Prüfung: Regel camStatusAb <= S (statt
    // lastChange <= S), Rückfall lädt jeden Takt, Sperre ab dem Nachfassen
    ['Wartezeit zurück auf 2000 ms', camMutiert('var CAM_WARTE_MS = 300;', 'var CAM_WARTE_MS = 2000;'), camKaltStatusSpaet],
    ['Wartezeit zurück auf 2000 ms (Status hängt)', camMutiert('var CAM_WARTE_MS = 300;', 'var CAM_WARTE_MS = 2000;'), camStatusWeg],
    ['Übernahme entfernt (laufender Abruf)', camMutiert('      if ((ts === undefined || ts === null) && camSchonDa(img, e, now)) return;\n', ''), camKaltStatusSpaet],
    ['Übernahme entfernt (angezeigtes Bild)', camMutiert('      if ((ts === undefined || ts === null) && camSchonDa(img, e, now)) return;\n', ''), camKaltBildVorStatus],
    ['Übernahme auch mit erzwungener Zeit (Rückfall)', camMutiert('      if ((ts === undefined || ts === null) && camSchonDa(img, e, now)) return;', '      if (camSchonDa(img, e, now)) return;'), camStatusFehler],
    ['Bedingung camStatusAb <= S umgekehrt', camMutiert('camStatusAb > s) return false;', 'camStatusAb <= s) return false;'), camKaltStatusSpaet],
    ['Regel wieder auf lastChange <= S (a: Status nach S)', camMutiert('camStatusAb > s) return false;', 'e.lastChange > s) return false;'), camNachSAbgerufen],
    ['Regel wieder auf lastChange <= S (b: Uhr vor)', camMutiert('camStatusAb > s) return false;', 'e.lastChange > s) return false;'), camUhrVor],
    ['Regel wieder auf lastChange <= S (c: Uhr nach)', camMutiert('camStatusAb > s) return false;', 'e.lastChange > s) return false;'), camKaltVorS],
    ['Regel wieder auf lastChange <= S (Rückfall)', camMutiert('camStatusAb > s) return false;', 'e.lastChange > s) return false;'), camStatusFehler],
    ['Bedingung camStatusAb < S statt <= S', camMutiert('camStatusAb > s) return false;', 'camStatusAb >= s) return false;'), camKaltVorS],
    ['Startabruf: Zeit der Antwort statt des Abrufs', camMutiert('        if (seq !== camSeq) { resolve(); return; }   // überholt\n        camStatusNeu(r, ab);',
      '        if (seq !== camSeq) { resolve(); return; }   // überholt\n        camStatusNeu(r, Date.now());'), camKaltStatusSpaet],
    ['Takt: Zeit der Antwort statt des Abrufs', camMutiert('        if (seq !== camSeq) return;        // überholt\n        camStatusNeu(r, ab);',
      '        if (seq !== camSeq) return;        // überholt\n        camStatusNeu(r, Date.now());'), camRueckkehrStart],
    ['Takt: ohne Zeit des Abrufs', camMutiert('        if (seq !== camSeq) return;        // überholt\n        camStatusNeu(r, ab);',
      '        if (seq !== camSeq) return;        // überholt\n        camStatusNeu(r, 0);'), camNachSAbgerufen],
    ['Übernahme nur beim laufenden Abruf', camMutiert("((img.dataset.p1Bild === '1' && img.dataset.loadError !== '1') ? img.p1BildS : 0)", '0'), camKaltBildVorStatus],
    ['S des angezeigten Bildes = Ankunftszeit', camMutiert('        img.p1BildS = img.p1LaeuftS;', '        img.p1BildS = Date.now();'), camAnkunft],
    ['onload ohne übernommenen Stand', camMutiert('        img.dataset.loadedChange = img.p1LaeuftStand;', '        img.dataset.loadedChange = stand;'), camKaltStatusSpaet],
    ['Nachfassen ohne Uhrzeit', camMutiert('img.p1Laeuft = img.p1LaeuftS = Date.now(); fresh.src = adresse(img.p1LaeuftS);', 'img.p1Laeuft = Date.now(); fresh.src = adresse(Date.now());'), camNachfassen],
    ['Nachfassen ohne neue Sperrzeit', camMutiert('img.p1Laeuft = img.p1LaeuftS = Date.now();', 'img.p1LaeuftS = Date.now();'), camNachfassen]
  ];
  for (const [label, code, check] of cases) {
    let caught = false;
    try { await check(code); } catch (err) { caught = true; }
    assert.ok(caught, 'Mutante nicht erkannt: ' + label);
  }
});
