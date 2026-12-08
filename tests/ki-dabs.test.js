// DABS im KI-Fenster (Wunsch 08.12.2026): Ampelzeile oben, je Eintrag im Fluggebiet ein Kasten wie ED-R 132, die übrigen
// Einträge aufklappbar. Quelle ist der DABS-Speicher data/dabs.json (Schema 2, je Eintrag «ausserhalb»), ohne brauchbaren
// Speicher von heute der Auszug des Briefings (d.dabs.treffer). Geprüft wird der Seitenkern (in EDSF, EDTR und LSZK wortgleich,
// festgehalten über SHA-256) mit gestellter Uhr, gestelltem DOM und fetch:
// – Quelle (Schema 2 / Rückfall), Zeitgrenzen, Ampel je Zeile der Tabelle im Plan, Kästen, aufklappbarer Rest, XSS,
//   «evtl. überholt», Hinweis unter dem KI-Text, Laden (loadAi -> loadDabs), aufgeklapptes <details> bleibt offen,
//   langer Text ungekürzt, Höhenformat der Seite, Vertrag mit dem Job (Speicher-Fixture aus dem
//   EDTR-Rauchtest, SITE.fixture), Mutationsproben.
// Der Teil zwischen «SEITE» und «Ende SEITE» ist je Repo verschieden, der Rest in allen drei Repos gleich.
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const RAW = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SRC = RAW.replace(/\r\n/g, '\n');
function cut(from, to) {
  const a = SRC.indexOf(from);
  if (a < 0 || SRC.indexOf(from, a + 1) >= 0) throw new Error('Anker in index.html fehlt oder ist nicht eindeutig: ' + from);
  const b = SRC.indexOf(to, a);
  if (b < 0) throw new Error('Endanker in index.html fehlt: ' + to);
  return SRC.slice(a, b);
}
const NB = ' ';

/* ── SEITE (EDSF) ── */
const SITE = {
  name: 'EDSF',
  // seit Paket 1 (08.12.2026) mit P1 und dem Paket-1-Kern (loadAi und loadDabs laden über p1Quelle)
  code: cut('    var P1 = { ', '    /* ── Kamera-Refresh') + cut('    function escHtml(s) {', '    /* ── Wetterdaten EDSF'),
  // Höhenband von unten «GND», oben «3000m / 9850ft»: wie bisher in m und ft mit MSL, Tausenderpunkt
  band: 'GND bis 3.000m / 9.850ft MSL',
  head: '<div class="ai-sub-head" id="ai-ziel-dabs">DABS Schweiz (Nordschweiz und Jura)</div>',
  link: ' · <a href="https://www.skybriefing.com/o/dabs?today" target="_blank" rel="noopener noreferrer">Original-DABS (PDF)</a>',
  key: 'edsf-ai-seen',
  sperre: null,                     // keine Platzsperre im Datensatz (nur LSZK)
  // Kopie der EDTR-Fixture tests/fixtures/ki/dabs_speicher.json (vom Rauchtest dort geschrieben)
  fixture: ['fixtures', 'dabs_speicher_edtr.json']
};
/* ── Ende SEITE ── */
// Höhenband im HTML: escHtml macht aus dem Apostroph (LSZK) &#39;
const BAND = SITE.band.replace(/'/g, '&#39;');

// Fingerabdruck des Seitenkerns (LF), in allen drei Repos dieselbe Konstante
const KERN_SHA = '90166c31d82f04fa98036e160b25ddf492638237acf87139c6086273bcd17e22';
const KERN_START = '    // ── DABS im KI-Fenster (Wunsch 08.12.2026)';
const KERN_END = '    // ── Ende DABS-Kern (in allen drei Dashboards wortgleich, Test mit SHA-256) ──\n';
const RED = '#ef4444', GELB = '#f59e0b', GREEN = '#10b981', GREY = '#64748b';
// Hinweis-Dreieck (Wunsch 08.12. abends): gefüllt = jetzt aktiv, leer = heute noch aktiv; sonst runder Punkt
const AKTIV = 'Dreieck gefüllt', SPAETER = 'Dreieck leer';
const T = (s) => Date.parse(s);
// Di 08.12.2026 (Winterzeit, LT = UTC+1); U('10:30') = 10:30 Lokalzeit als ISO-UTC, U('02:00', 1) = am Folgetag
const U = (hm, d) => new Date(Date.UTC(2026, 11, 8 + (d || 0), +hm.slice(0, 2) - 1, +hm.slice(3))).toISOString().replace('.000Z', '+00:00');
const LT = (hm, d) => T(U(hm, d));
const W = (a, b, d) => [U(a), U(b, d)];
const NOW = LT('10:30');
const FGZO = 'https://fgzo.ch/status/';                    // FGZO_URL der LSZK-Seite (in den übrigen Seiten ohne Wirkung)

function fakeDoc() {
  const els = {};
  const mk = (id) => {
    const cls = new Set(), attrs = {};
    let inner = '', dets = null;
    // nur das, was renderAiModal braucht: die <details> im Inhalt (Klasse, offen, Titel), neu bei jedem innerHTML
    const details = () => dets || (dets = [...inner.matchAll(/<details(?: class="([^"]*)")?[^>]*><summary[^>]*>(.*?)<\/summary>/g)]
      .map((m) => ({ className: m[1] || '', open: false, querySelector: (s) => (s === 'summary' ? { textContent: m[2].replace(/<[^>]*>/g, '') } : null) })));
    return {
      id, hidden: id === 'ai-new', textContent: '', title: '', style: {},
      get innerHTML() { return inner; },
      set innerHTML(v) { inner = String(v); dets = null; },
      get className() { return [...cls].join(' '); },
      set className(v) { cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c) },
      setAttribute: (n, v) => { attrs[n] = String(v); }, getAttribute: (n) => (n in attrs ? attrs[n] : null), focus() {},
      querySelector: (sel) => (sel === 'details.ai-dabs-rest' ? details().find((d) => d.className === 'ai-dabs-rest') || null : null),
      querySelectorAll: (sel) => (sel === 'details' ? details() : [])
    };
  };
  return { els, body: { style: {} }, getElementById: (id) => (els[id] = els[id] || mk(id)) };
}
function makeEnv(code, nowMs, opts) {
  opts = opts || {};
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(nowMs); }
    static now() { return nowMs; }
  }
  const doc = fakeDoc(), store = {}, fetched = [];
  const api = new Function('Date', 'storeGet', 'storeSet', 'document', 'window', 'fetch', 'briefing', 'FGZO_FRESH_MIN', 'calcSunTimes', 'FGZO_URL', code +
    '\nreturn { ai: ai, html: aiModalHtml, aiDabs: aiDabs, oben: aiDabsZeileOben, rumpf: aiDabsRumpf, ampel: aiDabsAmpel,' +
    ' hinweis: aiDabsTextHinweis, load: loadAi, loadDabs: loadDabs, modal: renderAiModal, band: aiDabsBand, marke: aiHwMarke,' +
    ' stZeile: aiStZeile, hatZiel: aiHatZiel, sprung: aiSprung, ZIEL: AI_ZIEL };')(
    FakeDate, (k) => (k in store ? store[k] : null), (k, v) => { store[k] = v; }, doc, opts.window || {},
    (u, o) => { fetched.push(u); return opts.fetch ? opts.fetch(u, o) : Promise.reject(new Error('kein Netz')); },
    opts.briefing || {}, 45, () => ({ rise: '08:10', set: '16:30' }), FGZO);
  return Object.assign(api, { doc, store, fetched });
}
const KI = SITE.code;
const env = (nowMs, opts) => makeEnv(KI, nowMs, opts);

// Eintrag und Speicher (Schema 2) wie der Job sie schreibt
const E = (o) => Object.assign({ sec: 1, notam: 'W1/26', gebiet: 'LSR1', fenster: [W('10:00', '12:00')], zeit_roh: '0900 - 1100',
  unten: 'GND', oben: '3000m / 9850ft', unten_ft: 0, mitte: [47, 8], radius_km: 5, text: 'R-AREA LSR1 ACT.', unsicher: false, ausserhalb: null }, o);
const C = (ein, o) => Object.assign({ schema_version: 2, parser: 2, quelle: 'https://www.skybriefing.com/o/dabs?today',
  abgerufen_utc: U('09:02'), datum: '2026-12-08', version: 2, stand_utc: U('08:45'), filter: 'Filtertext', leer: false, fehler: null, eintraege: ein }, o);
// Datensatz des Briefings (Rückfall): ein Treffer «heute gemeldet»
const TREFFER = { gebiet: 'LSR5', notam: 'W5/26', zeit: '13:00–15:00 LT', unten: 'GND', oben: '3000m / 9850ft', text: 'BRIEFING-TREFFER',
  karte: true, unsicher: false, beendet: false };
const BDABS = (o) => Object.assign({ ok: true, datum: '2026-12-08', version: 1, stand_utc: '2026-12-07T14:33:00+00:00', abgerufen_utc: U('07:31'),
  quelle: 'https://www.skybriefing.com/o/dabs?today', filter: 'Filter des Briefings', eintraege_total: 6, leer: false, treffer: [TREFFER] }, o);
const REC = (o) => Object.assign({ ok: true, generated_at_utc: U('10:02'), slot: '11:00', slot_planned_utc: U('10:00'),
  briefing: { lage: 'gut', headline: 'Gute Sicht', text: 'Laut DABS ist LSR5 aktiv.' }, dabs: BDABS() }, o);
const clone = (o) => JSON.parse(JSON.stringify(o));
// Modell und HTML-Teile bei gesetztem Speicher und Datensatz
function model(cache, rec, nowMs) {
  const e = env(nowMs || NOW);
  e.ai.dabs = cache;
  const d = rec === undefined ? REC() : rec;
  const m = e.aiDabs(d, new Date(nowMs || NOW));
  return { e, m, oben: m ? e.oben(m) : '', rumpf: m ? e.rumpf(m) : '', ampel: m ? e.ampel(m) : null };
}
function page(cache, rec, nowMs) {
  const e = env(nowMs || NOW);
  e.ai.dabs = cache;
  e.ai.data = rec === undefined ? REC() : rec;
  return e.html();
}
const has = (h, s) => assert.ok(h.includes(s), 'fehlt: ' + JSON.stringify(s) + '\nin: ' + h);
const hasNot = (h, s) => assert.ok(!h.includes(s), 'unerwartet: ' + JSON.stringify(s) + '\nin: ' + h);
const dot = (c) => '<span class="brf-dot" style="background:' + c + '"></span>';
const TRI = (voll) => '<svg class="ai-hw" viewBox="0 0 12 11" aria-hidden="true"><path d="M6 1.2 L11 10 H1 Z" fill="' + (voll ? GELB : 'none') +
  '" stroke="' + GELB + '" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const mark = (x) => (x === AKTIV ? TRI(true) : x === SPAETER ? TRI(false) : dot(x));
// Statuszeile oben; mit sprung als Link zum DABS-Abschnitt (Wunsch 08.12. abends): ganze Zeile <a>, Pfeil «↓» mit geschütztem Leerzeichen
const PFEIL = (p) => '<span class="ai-st-pfeil" aria-hidden="true">' + NB + p + '</span>';
const zeile = (m, txt, zus, sprung) => (sprung ? '<a class="ai-st-row ai-st-link ai-st-sprung" href="#ai-ziel-dabs">' : '<div class="ai-st-row">') + mark(m) +
  '<span>DABS: ' + txt + (zus ? ' <span class="ai-muted">·' + NB + zus + '</span>' : '') + (sprung ? PFEIL('↓') + '</span></a>' : '</span></div>');
// Marke als Text: Dreieck gefüllt/leer oder die Farbe des Punkts
const MARKE = '(<span class="brf-dot" style="background:#[0-9a-f]{6}"><\\/span>|<svg class="ai-hw" viewBox="0 0 12 11" aria-hidden="true"><path d="M6 1\\.2 L11 10 H1 Z" fill="(?:#f59e0b|none)" stroke="#f59e0b" stroke-width="1\\.5" stroke-linejoin="round"\\/><\\/svg>)';
const markeVon = (s) => (s === TRI(true) ? AKTIV : s === TRI(false) ? SPAETER : /background:(#[0-9a-f]{6})/.exec(s)[1]);
// Kästen im Abschnitt: [Zusatzklasse, Randfarbe, Marke, Statuszeile, Zusatzzeilen]
const kaesten = (h) => [...h.matchAll(new RegExp('<div class="ai-status ai-hb([^"]*)"(?: style="border-left-color:(#[0-9a-f]{6})")?><div class="ai-st-row">' + MARKE +
  '<span>(.*?)<\\/span><\\/div>((?:<div class="ai-hb-zusatz">.*?<\\/div>)*)<\\/div>', 'g'))]
  .map((m) => [m[1], m[2] || null, markeVon(m[3]), m[4], [...m[5].matchAll(/<div class="ai-hb-zusatz">(.*?)<\/div>/g)].map((x) => x[1])]);
const rest = (h) => { const m = /<details class="ai-dabs-rest"><summary class="ai-sub-head">(.*?)<\/summary>(.*?)<\/details>/.exec(h); return m ? { titel: m[1], rows: [...m[2].matchAll(/<div class="(ai-row[^"]*)">(.*?)<\/div>/g)].map((x) => [x[1], x[2]]) } : null; };
const quelle = (h) => /<div class="brf-src">(.*?)<\/div>$/.exec(h)[1];
const ohneTags = (h) => h.replace(/<[^>]+>/g, '');

test('Seitenkern: in allen drei Seiten wortgleich (SHA-256 über LF), ES5 ohne Lookbehind; CSS und Laden vorhanden', () => {
  const a = SRC.indexOf(KERN_START), b = SRC.indexOf(KERN_END);
  assert.ok(a > 0 && b > a && SRC.indexOf(KERN_START, a + 1) < 0, 'Kern fehlt oder doppelt');
  const kern = SRC.slice(a, b + KERN_END.length);
  assert.equal(crypto.createHash('sha256').update(kern).digest('hex'), KERN_SHA);
  assert.ok(!/\(\?<[=!]/.test(kern) && !/=>|\blet\s|\bconst\s|`/.test(kern), 'ES5 ohne Lookbehind, Pfeil, let/const, Template');
  for (const css of ['    .ai-status.ai-dabs-done { opacity: 0.7; }', '    .ai-hb-zusatz .ai-prob { color: #fcd34d; }', '    .ai-dabs-rest { margin-top: 8px; }',
    '    .ai-dabs-rest summary { cursor: pointer; }', '    .ai-status.ai-hb { margin: 6px 0 0; }', '    .ai-sub-head {',
    // Hinweis statt Ampel (Wunsch 08.12. abends): jetzt aktiv gelblich hinterlegt, Dreieck so breit wie der Punkt (10 px, mobil 8 px)
    '    .ai-status.ai-hb-aktiv { background: rgba(245, 158, 11, 0.14); }',
    '    .ai-hw { width: 12px; height: 11px; flex-shrink: 0; margin: 0 -1px; transform: translateY(1px); }',
    '    @media (max-width: 600px) { .ai-hw { width: 10px; height: 9px; } }',
    // Statuszeilen als Link (Wunsch 08.12. abends): Text wie bisher, unterstrichen bei Hover und Tastaturfokus, gedämpfter Pfeil
    '    a.ai-st-link { text-decoration: none; cursor: pointer; }',
    '    a.ai-st-link:hover > span { text-decoration: underline; } a.ai-st-link:focus-visible > span { text-decoration: underline; }',
    '    .ai-st-pfeil { color: var(--text-muted); font-weight: 400; }',
    // ein delegierter Handler am Fensterinhalt (bleibt beim Neuzeichnen, das nur innerHTML ersetzt)
    "      document.getElementById('ai-modal-content').addEventListener('click', aiSprung);"]) {
    assert.ok(SRC.includes(css), css);
  }
  assert.equal(SRC.split("addEventListener('click', aiSprung)").length - 1, 1, 'Handler genau einmal registriert');
  // «heute noch» ohne eigene Hinterlegung, kein rötlicher Kasten mehr
  assert.ok(!/\.ai-hb-spaeter\s*\{/.test(SRC) && !SRC.includes('rgba(239, 68, 68, 0.16)'), 'keine Hinterlegung für «heute noch», kein Rot');
  assert.ok(SRC.includes("    var ai = { data: undefined, dabs: undefined, loadedAt: 0 };"));
  // seit Paket 1 (08.12.2026): Abruf über den Paket-1-Kern (Zeitlimit, letzter guter Stand), gleichzeitig mit dem Briefing
  assert.ok(SRC.includes("      return p1Quelle('dabs', p1Json('data/dabs.json?t=' + Date.now(), P1.ms), aiObj)"));
  assert.ok(SRC.includes('      var pDabs = loadDabs();'));
  // die alte Funktion mit Trefferliste ist weg, der Kopf aiDabsKopf und die grüne Zeile bleiben
  assert.ok(!SRC.includes('Keine DABS-Einträge im Filter') && SRC.includes('    function aiDabsKopf(x, tag, stand) {') && SRC.includes('    var AI_DABS_LEER = '));
});

test('Quelle: Speicher Schema 2 von heute; Schema 1, fehlend, null, Liste, gestern, Stand unlesbar -> Rückfall aufs Briefing; ohne beides nichts', () => {
  const s = model(C([E()]));
  assert.equal(s.m.art, 'speicher');
  has(s.oben, '·' + NB + 'Version' + NB + '2</span>');
  for (const [label, c] of [['Schema 1', C([E()], { schema_version: 1 })], ['ohne Schema', C([E()], { schema_version: undefined })],
    ['Schema als Text', C([E()], { schema_version: '2' })], ['fehlend', undefined], ['null', null], ['Liste', [C([E()])]],
    ['gestern', C([E()], { datum: '2026-12-07' })], ['Stand unlesbar', C([E()], { stand_utc: 'kaputt' })],
    ['Einträge kein Array', C({ 0: E() })]]) {
    const r = model(c);
    assert.equal(r.m.art, 'briefing', label);
    assert.equal(r.oben, zeile(SPAETER, '1 Eintrag im Fluggebiet heute gemeldet', 'Stand' + NB + 'Briefing'), label);
    has(r.rumpf, 'LSR5 · W5/26: heute gemeldet');
    hasNot(r.rumpf, 'ai-dabs-rest');
    has(quelle(r.rumpf), 'Stand des Briefings, übrige Einträge nur im Original');
  }
  // weder Speicher noch DABS-Feld: keine Zeile, kein Abschnitt
  const rec = REC();
  delete rec.dabs;
  assert.equal(model(null, rec).m, null);
  const h = page(null, rec);
  hasNot(h, '<span>DABS: ');
  hasNot(h, SITE.head);
  // Speicher von heute, Datensatz ohne DABS-Feld: Zeile und Abschnitt aus dem Speicher
  const p = page(C([E()]), rec);
  has(p, zeile(AKTIV, '1 Eintrag im Fluggebiet jetzt aktiv', 'Version' + NB + '2', true));
  has(p, SITE.head);
});

test('Zeitgrenzen: Beginn zählt als aktiv, Ende als beendet; zwei, anschliessende und überlappende Fenster; Mitternacht; Zeit unlesbar', () => {
  const st = (fenster, nowMs, o) => { const m = model(C([E(Object.assign({ fenster }, o))]), undefined, nowMs).m; return m.innen[0] || m.aussen[0]; };
  const f = [W('10:00', '12:00')];
  assert.equal(st(f, LT('10:00')).status, 'aktiv bis 12:00 LT');
  assert.equal(st(f, LT('10:00') - 1).status, 'aktiv ab 10:00 LT (bis 12:00)');
  assert.equal(st(f, LT('12:00') - 1).status, 'aktiv bis 12:00 LT');
  const end = st(f, LT('12:00'));
  assert.deepEqual([end.status, end.beendet, end.lvl], ['beendet', true, 0]);
  assert.equal(st(f, LT('10:00')).zeit, '10:00–12:00 LT');
  // zwei Fenster (unsortiert geliefert): dazwischen «aktiv ab» dem zweiten, Zeit zeigt beide
  const two = [W('13:00', '15:00'), W('08:00', '10:00')];
  assert.deepEqual([st(two, LT('11:00')).status, st(two, LT('11:00')).zeit], ['aktiv ab 13:00 LT (bis 15:00)', '08:00–10:00, 13:00–15:00 LT']);
  assert.equal(st(two, LT('09:00')).status, 'aktiv bis 10:00 LT');
  // anschliessend oder überlappend: für den Status ein Fenster
  assert.equal(st([W('08:00', '10:00'), W('10:00', '12:00')], LT('09:00')).status, 'aktiv bis 12:00 LT');
  assert.equal(st([W('08:00', '11:00'), W('10:00', '12:00')], LT('09:00')).status, 'aktiv bis 12:00 LT');
  // ein enthaltenes Fenster verkürzt das Ende nicht (K07 des Prüfers)
  assert.equal(st([W('09:00', '12:00'), W('10:00', '11:00')], LT('10:30')).status, 'aktiv bis 12:00 LT');
  // Fenster mit Ende = Beginn gilt als unlesbar (K01)
  assert.deepEqual([st([W('10:00', '10:00')], LT('10:30')).status, st([W('10:00', '10:00')], LT('10:30')).lvl], ['Zeit nicht lesbar', 1]);
  // über Mitternacht und «24:00»
  const nacht = st([W('22:00', '02:00', 1)], LT('23:00'));
  assert.deepEqual([nacht.status, nacht.zeit], ['aktiv bis 02:00 (+1) LT', '22:00–02:00 (+1) LT']);
  assert.equal(st([W('20:00', '00:00', 1)], LT('21:00')).status, 'aktiv bis 24:00 LT');
  assert.equal(st([W('20:00', '00:00', 1)], LT('21:00')).zeit, '20:00–24:00 LT');
  assert.equal(st([W('01:00', '00:59', 1)], LT('10:00')).status, 'aktiv bis 00:59 (+1) LT');
  // Sommerzeit (LT = UTC+2): 22:00 UTC ist 24:00 LT
  const sommer = model(C([E({ fenster: [['2026-07-01T06:00:00+00:00', '2026-07-01T22:00:00+00:00']] })],
    { datum: '2026-07-01', stand_utc: '2026-07-01T06:45:00+00:00', abgerufen_utc: '2026-07-01T07:02:00+00:00' }), undefined, T('2026-07-01T12:00:00Z')).m.innen[0];
  assert.deepEqual([sommer.status, sommer.zeit], ['aktiv bis 24:00 LT', '08:00–24:00 LT']);
  // Zeit unlesbar: «heute noch» (gelb), Rohzeit in UTC
  for (const [fenster, roh, zeit] of [[[], '0700 - 1100', '0700 - 1100 UTC'], [[null], '07OO - 1100', '07OO - 1100 UTC'],
    [[W('12:00', '10:00')], '', 'Zeit unlesbar'], [[W('10:00', '12:00'), null], '1000', '1000 UTC'], ['kaputt', '', 'Zeit unlesbar']]) {
    const r = st(fenster, NOW, { zeit_roh: roh });
    assert.deepEqual([r.status, r.lvl, r.beendet, r.zeit], ['Zeit nicht lesbar', 1, false, zeit], JSON.stringify(fenster));
  }
  const u = model(C([E({ fenster: [] })]));
  assert.equal(u.oben, zeile(SPAETER, '1 Eintrag im Fluggebiet heute noch aktiv', 'Version' + NB + '2'));
});

test('Zeile oben: jede Zeile der Tabelle mit Marke; Hinweise ohne Dreieck; Grün nur beim leeren DABS', () => {
  const A = (ein, o, nowMs) => { const r = model(C(ein, o), undefined, nowMs); return [r.ampel.lvl === 2 ? AKTIV : r.ampel.lvl === 1 ? SPAETER : r.ampel.c, r.ampel.txt]; };
  const spaet = E({ gebiet: 'LSR2', fenster: [W('14:00', '16:00')] }), done = E({ gebiet: 'LSR3', fenster: [W('07:00', '08:00')] });
  const hw = E({ sec: 2, gebiet: '', notam: 'W0022/26', fenster: [W('01:00', '00:59', 1)], unten: 'FL130', oben: 'FL150' });
  const aus = E({ gebiet: 'LSR9', ausserhalb: 'ort' });
  assert.deepEqual(A([E(), spaet, done, aus]), [AKTIV, '1 Eintrag im Fluggebiet jetzt aktiv, 1 später']);
  assert.deepEqual(A([E(), E({ gebiet: 'LSR4' }), E({ gebiet: 'LSR6' }), hw, hw]), [AKTIV, '3 Einträge im Fluggebiet jetzt aktiv · 2 Hinweise ohne Kartengebiet']);
  assert.deepEqual(A([spaet, E({ fenster: [W('13:00', '14:00')] }), aus]), [SPAETER, '2 Einträge im Fluggebiet heute noch aktiv (ab 13:00 LT)']);
  assert.deepEqual(A([spaet, hw]), [SPAETER, '1 Eintrag im Fluggebiet heute noch aktiv (ab 14:00 LT) · 1 Hinweis ohne Kartengebiet']);
  assert.deepEqual(A([done, E({ fenster: [W('08:00', '09:00')] }), aus]), [GREY, 'keine weiteren Einträge im Fluggebiet (2 beendet)']);
  assert.deepEqual(A([hw]), [GREY, 'kein Gebiet im Fluggebiet gemeldet · 1 Hinweis ohne Kartengebiet']);
  assert.deepEqual(A([aus, E({ ausserhalb: 'hoehe' }), E({ ausserhalb: 'zeit' })]), [GREY, 'kein Eintrag im Fluggebiet gefunden · 3 ausserhalb']);
  assert.deepEqual(A([]), [GREY, 'kein Eintrag im Fluggebiet gefunden']);
  assert.deepEqual(A([], { leer: true }), [GREEN, 'keine Einträge – keine Einschränkung durch das DABS']);
  // leer, aber der Stand kann überholt sein (M2 des Prüfers): grauer Punkt, ohne «keine Einschränkung», grauer Kasten unten
  const lu = model(C([], { leer: true, version: 1, abgerufen_utc: U('04:31'), stand_utc: U('14:33', -1) }), undefined, LT('09:30'));
  assert.equal(lu.oben, zeile(GREY, 'keine Einträge', 'Version' + NB + '1, evtl. überholt'));
  has(lu.rumpf, '<div class="ai-status ai-hb"><div class="ai-st-row">' + dot(GREY) + '<span>Keine Einträge im DABS (Stand evtl. überholt).</span></div></div>');
  hasNot(lu.rumpf, 'Einschränkung');
  hasNot(lu.rumpf, GREEN);
  // sec fehlt oder unbekannt: vorsichtig als Gebiet (N2); nur sec 2 ist ein Hinweis ohne Kartengebiet
  for (const sec of [undefined, null, 3, '2', 1]) assert.deepEqual(A([E({ sec })]), [AKTIV, '1 Eintrag im Fluggebiet jetzt aktiv'], String(sec));
  // kein Grün: «leer» als Text, als Zahl, oder Einträge trotz «leer»
  assert.deepEqual(A([], { leer: 'true' }), [GREY, 'kein Eintrag im Fluggebiet gefunden']);
  assert.deepEqual(A([], { leer: 1 }), [GREY, 'kein Eintrag im Fluggebiet gefunden']);
  assert.deepEqual(A([aus], { leer: true }), [GREY, 'kein Eintrag im Fluggebiet gefunden · 1 ausserhalb']);
  // Rückfall: leeres Dreieck «heute gemeldet», nie gefüllt; nicht auswertbar und nicht von heute grau ohne Zusatz
  const fb = (b) => model(null, REC({ dabs: b }));
  assert.equal(fb(BDABS()).oben, zeile(SPAETER, '1 Eintrag im Fluggebiet heute gemeldet', 'Stand' + NB + 'Briefing'));
  assert.equal(fb(BDABS({ treffer: [Object.assign({}, TREFFER, { karte: false })] })).oben,
    zeile(GREY, 'kein Gebiet im Fluggebiet gemeldet · 1 Hinweis ohne Kartengebiet', 'Stand' + NB + 'Briefing'));
  assert.equal(fb(BDABS({ treffer: [], eintraege_total: 0, leer: true })).oben,
    zeile(GREEN, 'keine Einträge – keine Einschränkung durch das DABS', 'Stand' + NB + 'Briefing'));
  assert.equal(fb(BDABS({ treffer: [], eintraege_total: 0, leer: 'true' })).ampel.c, GREY);
  assert.equal(fb(BDABS({ ok: false })).oben, zeile(GREY, 'nicht auswertbar – bitte das Original öffnen'));
  assert.equal(fb(BDABS({ stand_utc: null })).oben, zeile(GREY, 'nicht auswertbar – bitte das Original öffnen'));
  assert.equal(fb(BDABS({ datum: '2026-12-07' })).oben, zeile(GREY, 'kein Auszug von heute'));
  assert.equal(fb(BDABS({ datum: '<b>' })).oben, zeile(GREY, 'nicht auswertbar – bitte das Original öffnen'));
  // Treffer ohne «karte» zählt als Gebiet (K12); Datensatz ohne «ok» ist nicht auswertbar (K21)
  const ohneKarte = Object.assign({}, TREFFER);
  delete ohneKarte.karte;
  assert.equal(fb(BDABS({ treffer: [ohneKarte] })).oben, zeile(SPAETER, '1 Eintrag im Fluggebiet heute gemeldet', 'Stand' + NB + 'Briefing'));
  const ohneOk = BDABS();
  delete ohneOk.ok;
  assert.equal(fb(ohneOk).oben, zeile(GREY, 'nicht auswertbar – bitte das Original öffnen'));
});

test('Kästen im Fluggebiet: Klasse und Farbe je Zustand, «· beendet» gedämpft, Hinweis grau ohne Hinterlegung, Reihenfolge', () => {
  const r = model(C([
    E({ gebiet: 'LSR3', notam: 'W3/26', fenster: [W('07:00', '08:00')] }),
    E({ sec: 2, gebiet: '', notam: 'W0022/26', fenster: [W('01:00', '00:59', 1)], unten: 'FL130', oben: 'FL150', text: 'MIL ON' }),
    E({ gebiet: 'LSR2', notam: 'W2/26', fenster: [W('14:00', '16:00')], unsicher: true }),
    E({ gebiet: 'LSR7', notam: 'W7/26', fenster: [], zeit_roh: '07OO', text: '' }),
    E({ gebiet: 'LSR1', notam: 'W1/26', fenster: [W('09:00', '12:00')] })
  ]));
  const k = kaesten(r.rumpf);
  assert.deepEqual(k.map((x) => [x[0], x[1], x[2], x[3]]), [
    [' ai-hb-aktiv', GELB, AKTIV, 'LSR1 · W1/26: aktiv bis 12:00 LT'],
    [' ai-hb-spaeter', GELB, SPAETER, 'LSR7 · W7/26: Zeit nicht lesbar'],
    [' ai-hb-spaeter', GELB, SPAETER, 'LSR2 · W2/26: aktiv ab 14:00 LT (bis 16:00)'],
    ['', GREY, GREY, 'W0022/26: aktiv bis 00:59 (+1) LT'],
    [' ai-dabs-done', GREY, GREY, 'LSR3 · W3/26 · beendet']
  ]);
  assert.deepEqual(k[0][4], ['09:00–12:00 LT · ' + BAND, 'R-AREA LSR1 ACT.']);
  assert.deepEqual(k[1][4], ['07OO UTC · ' + BAND]);                                   // ohne Text keine zweite Zeile
  assert.equal(k[2][4][0], '14:00–16:00 LT · ' + BAND + ' ⚠ <span class="ai-prob">nicht eindeutig lesbar</span>');
  assert.equal(k[3][4][1], 'MIL ON · nicht auf der DABS-Karte');
  assert.equal(k[4][4][0], '07:00–08:00 LT · ' + BAND);
  // Kopf, Kästen, keine Sammelzeile (nicht alles beendet), Quellenzeile
  assert.ok(r.rumpf.startsWith('<div class="ai-row"><b>Gültig für heute, Di 08.12.</b> · Version 2, herausgegeben 08:45 LT</div><div class="ai-status ai-hb ai-hb-aktiv"'), r.rumpf);
  assert.equal(quelle(r.rumpf), '5 von 5 Einträgen im Fluggebiet (1 beendet) · Filtertext · abgerufen 09:02 LT · neue Versionen um 09:00, 13:00 und 16:00 LT · LT = Lokalzeit' + SITE.link);
  // alle beendet: Sammelzeile; nichts im Fluggebiet: grauer Kasten; leer: grüner Kasten ohne Zähler und Filter
  const alle = model(C([E({ fenster: [W('07:00', '08:00')] })])).rumpf;
  has(alle, '<div class="ai-row">Keine weiteren DABS-Einträge im Fluggebiet bis 30 min nach Sonnenuntergang.</div><div class="brf-src">');
  const nichts = model(C([E({ ausserhalb: 'ort' })])).rumpf;
  has(nichts, '<div class="ai-status ai-hb"><div class="ai-st-row">' + dot(GREY) + '<span>Keine DABS-Einträge im Fluggebiet gefunden.</span></div></div><details');
  const leer = model(C([], { leer: true })).rumpf;
  has(leer, '<span>Keine Einträge im DABS – keine Einschränkung durch das DABS.</span>');
  assert.equal(quelle(leer), 'abgerufen 09:02 LT · neue Versionen um 09:00, 13:00 und 16:00 LT · LT = Lokalzeit' + SITE.link);
  // Rückfall: unlesbar und nicht von heute als grauer Kasten ohne Kopf
  const bad = model(null, REC({ dabs: BDABS({ ok: false }) })).rumpf;
  assert.equal(bad, '<div class="ai-status ai-hb"><div class="ai-st-row">' + dot(GREY) + '<span>DABS nicht auswertbar – bitte das Original öffnen.</span></div></div>');
  assert.ok(model(null, REC({ dabs: BDABS({ datum: '2026-12-07' }) })).rumpf.includes('<span>Der Auszug ist nicht von heute und wird nicht mehr angezeigt.</span>'));
});

test('Hinweis statt Ampel (Wunsch 08.12. abends): Dreieck gefüllt/leer, gelber Rand, kein Rot; Kopf und NOTAM gekürzt', () => {
  // aiHwMarke (auch für ED-R 132): lvl 2 gefüllt, 1 leer, sonst Punkt in der übergebenen festen Farbe
  const mk = env(NOW).marke;
  assert.deepEqual([mk(2, GREY), mk(1, GREY), mk(0, GREEN), mk(undefined, GREY), mk('2', GREY)], [TRI(true), TRI(false), dot(GREEN), dot(GREY), dot(GREY)]);
  const r = model(C([E(), E({ gebiet: 'LSR2', fenster: [W('14:00', '16:00')] }), E({ gebiet: 'LSR3', fenster: [W('07:00', '08:00')] }),
    E({ sec: 2, gebiet: '', notam: 'W0022/26' })]));
  for (const h of [r.oben, r.rumpf]) {
    hasNot(h, RED);
    hasNot(h, 'ai-hb-rot');
  }
  has(r.oben, TRI(true));
  const k = kaesten(r.rumpf);
  assert.deepEqual(k.map((x) => [x[0], x[1], x[2]]), [[' ai-hb-aktiv', GELB, AKTIV], [' ai-hb-spaeter', GELB, SPAETER], ['', GREY, GREY], [' ai-dabs-done', GREY, GREY]]);
  // in jedem Zustand höchstens Gelb, Grün oder Grau
  for (const c of [C([E()]), C([E({ fenster: [W('14:00', '16:00')] })]), C([]), C([], { leer: true }), C([E({ fenster: [] })])]) {
    const x = model(c);
    for (const h of [x.oben, x.rumpf]) assert.ok(!/#ef4444|239, 68, 68/.test(h), h);
  }
  hasNot(model(null, REC()).rumpf, RED);
  // Kopf: Gebiet auf 40, NOTAM auf 20 Zeichen gekürzt (K45 des Prüfers)
  const lang = kaesten(model(C([E({ gebiet: 'G'.repeat(50), notam: 'N'.repeat(25) })])).rumpf)[0][3];
  assert.equal(lang, 'G'.repeat(39) + '… · ' + 'N'.repeat(19) + '…: aktiv bis 12:00 LT');
});

test('Tag- und Nachtfenster (M1 des Prüfers): Fenster ab dem Ende des Flugtags zählen im Fluggebiet nicht; Feld fehlt -> wie bisher', () => {
  // echt: R-Area Amlikon, zeit_roh «0000 - 0400, 2230 - 2359» -> 01:00–05:00 und 23:30–00:59 (+1) LT
  const F = [W('01:00', '05:00'), W('23:30', '00:59', 1)];
  const bis = U('17:00');                                   // Sonnenuntergang 16:30 + 30 min (vom Job)
  const eintrag = (o, c, nowMs) => { const m = model(C([E(Object.assign({ fenster: F }, o))], c), undefined, nowMs).m; return m.innen[0] || m.aussen[0]; };
  const st = (c, nowMs, o) => { const x = eintrag(o, c, nowMs); return [x.status, x.lvl, x.beendet, x.wieder]; };
  const fb = { flugtag_bis_utc: bis };
  assert.deepEqual(st(fb, LT('00:30')), ['aktiv ab 01:00 LT (bis 05:00)', 1, false, '']);
  assert.deepEqual(st(fb, LT('03:00')), ['aktiv bis 05:00 LT', 2, false, '']);
  assert.deepEqual(st(fb, LT('10:30')), ['beendet', 0, true, 'wieder ab 23:30 LT']);
  assert.equal(eintrag({}, fb, LT('10:30')).zeit, '01:00–05:00, 23:30–00:59 (+1) LT');   // die Zeit nennt alle Fenster
  // Kasten, Zeile oben und Zähler
  const r = model(C([E({ fenster: F })], fb));
  assert.deepEqual(kaesten(r.rumpf).map((x) => [x[0], x[2], x[3]]), [[' ai-dabs-done', GREY, 'LSR1 · W1/26 · beendet · wieder ab 23:30 LT']]);
  assert.equal(r.oben, zeile(GREY, 'keine weiteren Einträge im Fluggebiet (1 beendet)', 'Version' + NB + '2'));
  has(quelle(r.rumpf), '1 von 1 Einträgen im Fluggebiet (1 beendet)');
  // Grenze: Beginn genau am Ende des Flugtags zählt nicht, eine Minute früher zählt
  assert.deepEqual(st({ flugtag_bis_utc: U('23:30') }, LT('10:30')), ['beendet', 0, true, 'wieder ab 23:30 LT']);
  assert.deepEqual(st({ flugtag_bis_utc: U('23:31') }, LT('10:30')), ['aktiv ab 23:30 LT (bis 00:59 (+1))', 1, false, '']);
  // Feld fehlt oder unlesbar: wie bisher (nächstes Fenster zählt)
  for (const c of [{}, { flugtag_bis_utc: null }, { flugtag_bis_utc: 'kaputt' }, { flugtag_bis_utc: 5 }]) {
    assert.deepEqual(st(c, LT('10:30')), ['aktiv ab 23:30 LT (bis 00:59 (+1))', 1, false, ''], JSON.stringify(c));
  }
  // nur Fenster nach dem Flugtag (kommt vom Job nicht ins Fluggebiet): wie bisher
  assert.deepEqual(st(fb, LT('10:30'), { fenster: [W('23:30', '00:59', 1)] }), ['aktiv ab 23:30 LT (bis 00:59 (+1))', 1, false, '']);
  // im aufklappbaren Rest wie bisher
  assert.deepEqual(st(fb, LT('10:30'), { ausserhalb: 'ort' }), ['aktiv ab 23:30 LT (bis 00:59 (+1))', 1, false, '']);
  // Runde 3 (N-A): läuft das Nachtfenster, ist das Gebiet jetzt aktiv (nie «beendet» für einen aktiven Luftraum), zählt oben mit
  assert.deepEqual(st(fb, LT('23:45')), ['aktiv bis 00:59 (+1) LT', 2, false, '']);
  const spaet = model(C([E({ fenster: F })], Object.assign({ abgerufen_utc: U('23:40'), stand_utc: U('15:45') }, fb)), undefined, LT('23:45'));
  assert.deepEqual(kaesten(spaet.rumpf).map((x) => [x[0], x[1], x[2], x[3]]), [[' ai-hb-aktiv', GELB, AKTIV, 'LSR1 · W1/26: aktiv bis 00:59 (+1) LT']]);
  assert.equal(spaet.oben, zeile(AKTIV, '1 Eintrag im Fluggebiet jetzt aktiv', 'Version' + NB + '2'));
  // nach dem Ende des Nachtfensters: «beendet» ohne «wieder ab»
  const F2 = [W('01:00', '05:00'), W('22:00', '23:00')];
  assert.deepEqual(st(fb, LT('22:30'), { fenster: F2 }), ['aktiv bis 23:00 LT', 2, false, '']);
  assert.deepEqual(st(fb, LT('23:30'), { fenster: F2 }), ['beendet', 0, true, '']);
  // zwei Fenster nach dem Flugtag, das erste vorbei: «wieder ab» nennt das zweite (N-B, Mutante R15)
  const F3 = [W('08:00', '10:00'), W('18:00', '19:00'), W('21:00', '22:00')];
  assert.deepEqual(st(fb, LT('19:30'), { fenster: F3 }), ['beendet', 0, true, 'wieder ab 21:00 LT']);
  assert.deepEqual(st(fb, LT('18:30'), { fenster: F3 }), ['aktiv bis 19:00 LT', 2, false, '']);
  assert.deepEqual(st(fb, LT('12:00'), { fenster: F3 }), ['beendet', 0, true, 'wieder ab 18:00 LT']);
  // überlappend über die Grenze (Fall des Prüfers): 15:00–18:00 und 17:30–23:00 LT, Flugtag bis 17:10 -> eine Kette bis 23:00
  const F4 = [W('15:00', '18:00'), W('17:30', '23:00')], fb4 = { flugtag_bis_utc: U('17:10') };
  assert.deepEqual(st(fb4, LT('14:00'), { fenster: F4 }), ['aktiv ab 15:00 LT (bis 23:00)', 1, false, '']);
  assert.deepEqual(st(fb4, LT('17:20'), { fenster: F4 }), ['aktiv bis 23:00 LT', 2, false, '']);
  assert.deepEqual(st(fb4, LT('18:05'), { fenster: F4 }), ['aktiv bis 23:00 LT', 2, false, '']);
  assert.deepEqual(st(fb4, LT('23:05'), { fenster: F4 }), ['beendet', 0, true, '']);
  // heute noch aktiv nur mit einem künftigen Fenster vor dem Ende des Flugtags
  assert.deepEqual(st(fb, LT('06:00'), { fenster: [W('01:00', '05:00'), W('09:00', '10:00'), W('23:30', '00:59', 1)] }),
    ['aktiv ab 09:00 LT (bis 10:00)', 1, false, '']);
  // «wieder ab» ist fester Text, kein Datensatzinhalt
  assert.ok(!/[<>"]/.test(st(fb, LT('10:30'))[3]));
});

test('Übrige Einträge: <details> zu, Anzahl im Titel, Grund aus fester Map, beendet gedämpft; unbekannter Grund zählt ins Fluggebiet', () => {
  const r = model(C([E(), E({ gebiet: 'LSR9', ausserhalb: 'ort' }), E({ gebiet: '', notam: 'W9/26', ausserhalb: 'hoehe', unten: 'FL150', oben: 'FL195' }),
    E({ gebiet: 'LSR8', ausserhalb: 'zeit', fenster: [W('17:30', '20:00')] }), E({ gebiet: 'LSR6', ausserhalb: 'ort', fenster: [W('07:00', '08:00')] }),
    E({ gebiet: 'X1', ausserhalb: 'unbekannt' }), E({ gebiet: 'X2', ausserhalb: 5 }), E({ gebiet: 'X3', ausserhalb: 'toString' })]));
  assert.ok(r.rumpf.includes('<details class="ai-dabs-rest"><summary class="ai-sub-head">Übrige DABS-Einträge (4)</summary>'), r.rumpf);
  assert.ok(!/<details[^>]*\bopen\b/.test(r.rumpf), 'zu Beginn zu');
  const x = rest(r.rumpf);
  assert.deepEqual(x.rows.map((z) => z[0]), ['ai-row', 'ai-row', 'ai-row', 'ai-row ai-done']);
  assert.equal(x.rows[0][1], '<b>LSR9 · W1/26</b> 10:00–12:00 LT · ' + BAND + ' <span class="ai-muted">· ausserhalb des Fluggebiets</span><br>R-AREA LSR1 ACT.');
  assert.ok(x.rows[1][1].startsWith('<b>W9/26</b> 10:00–12:00 LT · ') && x.rows[1][1].includes('<span class="ai-muted">· Untergrenze ab FL150</span>'), x.rows[1][1]);
  assert.ok(x.rows[2][1].startsWith('<b>LSR8 · W1/26</b> 17:30–20:00 LT · ') && x.rows[2][1].includes('· erst nach dem Flugtag</span>'), x.rows[2][1]);
  assert.ok(x.rows[3][1].startsWith('<b>LSR6 · W1/26</b> 07:00–08:00 LT · beendet · '), x.rows[3][1]);
  // die drei mit unbekanntem Grund stehen als Kästen im Fluggebiet
  assert.deepEqual(kaesten(r.rumpf).map((k) => k[3].split(':')[0]), ['LSR1 · W1/26', 'X1 · W1/26', 'X2 · W1/26', 'X3 · W1/26']);
  assert.equal(r.ampel.txt, '4 Einträge im Fluggebiet jetzt aktiv');
  has(quelle(r.rumpf), '4 von 8 Einträgen im Fluggebiet · ');
  // ohne Rest kein <details>; Hinweis ohne Kartengebiet im Rest mit Vermerk
  hasNot(model(C([E()])).rumpf, '<details');
  has(rest(model(C([E({ sec: 2, ausserhalb: 'hoehe', text: '' })])).rumpf).rows[0][1], '<br> <span class="ai-muted">· nicht auf der DABS-Karte</span>');
  assert.ok(!rest(model(C([E({ ausserhalb: 'ort', text: '' })])).rumpf).rows[0][1].includes('<br>'), 'ohne Text kein Umbruch');
});

// Erlaubte Tags und Attribute; alles andere wäre eingeschleust
function badTags(html) {
  const bad = [];
  for (const m of html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g)) {
    const tag = m[1].toLowerCase(), attrs = m[2];
    if (!['div', 'span', 'b', 'br', 'dl', 'dt', 'dd', 'details', 'summary', 'a', 'svg', 'path'].includes(tag) || /\bon\w+\s*=|javascript:/i.test(attrs)) bad.push(m[0]);
    if ((tag === 'svg' || tag === 'path') && m[0] !== '</svg>' && !TRI(true).includes(m[0]) && !TRI(false).includes(m[0])) bad.push(m[0]);   // nur das feste Dreieck
    if (tag === 'svg' || tag === 'path' || m[0] === '<span class="ai-st-pfeil" aria-hidden="true">') continue;   // fester Pfeil
    for (const a of attrs.matchAll(/\s([a-zA-Z-]+)=/g)) if (!['class', 'style', 'href', 'target', 'rel', 'id'].includes(a[1].toLowerCase())) bad.push(m[0]);
    for (const a of attrs.matchAll(/\sid="([^"]*)"/g)) if (!['ai-ziel-dabs', 'ai-ziel-hb'].includes(a[1])) bad.push(m[0]);   // ids nur fest
  }
  return bad;
}
test('XSS: gebiet, notam, unten, oben, text, zeit_roh, filter, version, ausserhalb, datum und Rückfall maskiert; nur feste Tags und Farben', () => {
  const x = (k) => '<i>' + k + '</i>';                    // kurz: Kopf und Höhen kürzt der Kern (40/20/30 Zeichen)
  const esc = (k) => '&lt;i&gt;' + k + '&lt;/i&gt;';
  const c = C([E({ gebiet: x('gebiet'), notam: x('notam'), unten: x('unten'), oben: x('oben'), text: x('text'), fenster: [], zeit_roh: x('zeitroh') }),
    E({ ausserhalb: 'ort', text: x('resttext'), gebiet: x('restgebiet') }), E({ ausserhalb: x('ausserhalb') }), null, 5, 'x', [1],
    E({ ausserhalb: 'ort', fenster: [], zeit_roh: x('restzeit') })],              // Zeit der Rest-Zeile (K32 des Prüfers)
  { filter: x('filter'), version: x('version') });
  const h = page(c, REC({ briefing: { lage: 'gut', headline: 'H', text: 'DABS' } }));
  assert.deepEqual(badTags(h), [], 'eingeschleuste Tags');
  for (const k of ['gebiet', 'notam', 'unten', 'oben', 'text', 'zeitroh', 'filter', 'resttext', 'restgebiet', 'restzeit']) has(h, esc(k));
  hasNot(h, esc('version'));                     // Version nur als Zahl
  assert.ok(!/style="[^"]*(?:&lt;|<i)/.test(h));
  // Datum und Felder des Rückfalls
  const f = page(C([E()], { datum: x('datum') }), REC({ dabs: BDABS({ treffer: [{ gebiet: x('fbgebiet'), notam: x('fbnotam'), zeit: x('fbzeit'),
    unten: x('fbunten'), oben: x('fboben'), text: x('fbtext'), karte: x('karte'), beendet: x('beendet') }], filter: x('fbfilter') }) }));
  assert.deepEqual(badTags(f), []);
  for (const k of ['fbgebiet', 'fbnotam', 'fbzeit', 'fbtext', 'fbfilter']) has(f, esc(k));
  hasNot(f, esc('datum'));
});

test('«evtl. überholt»: ab 09:20/13:20/16:20 ohne Abruf seit der Ausgabezeit und ohne deren Version; Hinweis gelb im Abschnitt', () => {
  const u = (abg, stand, nowHm) => model(C([E()], { abgerufen_utc: U(abg), stand_utc: U(stand) }), undefined, LT(nowHm)).m.ueberholt;
  assert.equal(u('07:02', '07:40', '09:19'), false);
  assert.equal(u('07:02', '07:40', '09:20'), true);
  assert.equal(u('08:59', '07:40', '09:20'), true);
  assert.equal(u('09:00', '07:40', '09:20'), false);
  assert.equal(u('08:59', '08:45', '09:20'), false);       // Version der 09:00-Ausgabe (Stand ab 08:00)
  assert.equal(u('08:59', '07:59', '09:20'), true);
  assert.equal(u('09:03', '08:45', '13:19'), false);
  assert.equal(u('09:03', '08:45', '13:20'), true);
  assert.equal(u('13:01', '08:45', '16:25'), true);
  assert.equal(u('16:00', '08:45', '16:25'), false);
  assert.equal(u('07:02', '07:40', '08:00'), false);       // vor der ersten Ausgabezeit nie
  assert.equal(u('07:59', '08:00', '09:20'), false);       // Stand genau 08:00 ist die Version der 09:00-Ausgabe (K19)
  // Abruf von gestern zählt nicht als aktuell, auch wenn die Uhrzeit nach der Ausgabezeit liegt (K17)
  assert.equal(model(C([E()], { abgerufen_utc: U('23:00', -1), stand_utc: U('14:33', -1) }), undefined, LT('09:30')).m.ueberholt, true);
  // Stand vom Vortag (Version 1), abgerufen 04:31: um 09:30 überholt
  const v1 = model(C([E()], { version: 1, abgerufen_utc: U('04:31'), stand_utc: '2026-12-07T14:33:00+00:00' }), undefined, LT('09:30'));
  assert.equal(v1.oben, zeile(SPAETER, '1 Eintrag im Fluggebiet heute noch aktiv (ab 10:00 LT)', 'Version' + NB + '1, evtl. überholt'));
  has(v1.rumpf, '<div class="ai-row"><span class="ai-prob">⚠ Seit der letzten Ausgabezeit nicht mehr abgerufen (zuletzt 04:31 LT) – der Stand kann überholt sein.</span></div>');
  has(model(C([E()], { version: 'x', abgerufen_utc: U('04:31'), stand_utc: '2026-12-07T14:33:00+00:00' }), undefined, LT('09:30')).oben, '<span class="ai-muted">·' + NB + 'evtl. überholt</span>');
  hasNot(model(C([E()])).rumpf, 'überholt');
});

test('Hinweis unter dem KI-Text: nur Speicher von heute, Briefing-DABS ok, gleiches Datum, höhere Version, Text nennt «DABS»', () => {
  const TXT = '<div class="ai-text ai-small" style="margin:-6px 0 12px;">Der Text nennt das DABS Version 1; inzwischen gilt Version 2 (siehe DABS unten).</div>';
  const h = page(C([E()]), REC());
  has(h, '</div>' + TXT);
  assert.ok(h.indexOf(TXT) < h.indexOf('<div class="ai-sec">'), 'direkt unter dem Text');
  for (const [label, cache, rec] of [
    ['Rückfall (kein Speicher)', null, REC()],
    ['Briefing-DABS nicht ok', C([E()]), REC({ dabs: BDABS({ ok: false }) })],
    ['anderes Datum', C([E()]), REC({ dabs: BDABS({ datum: '2026-12-07' }) })],
    ['gleiche Version', C([E()], { version: 1 }), REC()],
    ['ältere Version im Speicher', C([E()], { version: 1 }), REC({ dabs: BDABS({ version: 2 }) })],
    ['Version als Text', C([E()], { version: '3' }), REC()],
    ['Text ohne «DABS»', C([E()]), REC({ briefing: { lage: 'gut', headline: 'H', text: 'Keine Einschränkungen.' } })],
    ['Datensatz ohne DABS', C([E()]), Object.assign(REC(), { dabs: undefined })]]) {
    hasNot(page(cache, rec), 'Der Text nennt das DABS', label);
  }
});

test('Laden: loadAi holt data/ai_status.json, danach data/dabs.json; 404, Netzfehler und Liste behalten den Stand; <details> bleibt offen', async () => {
  const resp = (ok, body) => Promise.resolve({ ok, status: ok ? 200 : 404, json: () => Promise.resolve(body) });
  const byUrl = (ai, dabs) => (u) => (u.startsWith('data/ai_status.json') ? ai() : dabs());
  let e = env(NOW, { fetch: byUrl(() => resp(true, REC()), () => resp(true, C([E()]))) });
  await e.load();
  assert.equal(e.fetched.length, 2);
  assert.ok(e.fetched[0].startsWith('data/ai_status.json?t=') && e.fetched[1].startsWith('data/dabs.json?t='), e.fetched.join(' '));
  assert.equal(e.ai.dabs.version, 2);
  // Aussetzer: erster Abruf ohne Speicher -> null, danach bleibt ein geladener Stand
  for (const bad of [() => resp(false, null), () => Promise.reject(new Error('weg')), () => resp(true, [1]), () => Promise.resolve({ ok: true, json: () => Promise.reject(new Error('JSON')) })]) {
    const f = env(NOW, { fetch: byUrl(() => resp(true, REC()), bad) });
    await f.load();
    assert.equal(f.ai.dabs, null);
  }
  let n = 0;
  e = env(NOW, { fetch: byUrl(() => resp(true, REC()), () => (n++ ? Promise.reject(new Error('weg')) : resp(true, C([E()])))) });
  await e.load();
  await e.load();
  assert.equal(e.ai.dabs.version, 2, 'Stand bleibt');
  assert.equal(n, 2);
  // fehlt ai_status.json, wird der Speicher trotzdem geladen
  e = env(NOW, { fetch: byUrl(() => resp(false, null), () => resp(true, C([E()]))) });
  await e.load();
  assert.equal(e.ai.data, null);
  assert.equal(e.ai.dabs.version, 2);
  // offenes Fenster: nach dem Speicher neu gezeichnet; aufgeklappte übrige Einträge bleiben offen
  e = env(NOW, { fetch: byUrl(() => resp(true, REC()), () => resp(true, C([E(), E({ ausserhalb: 'ort' })]))) });
  e.doc.getElementById('ai-modal').classList.add('open');
  await e.load();
  const c = e.doc.getElementById('ai-modal-content');
  has(c.innerHTML, '<details class="ai-dabs-rest">');
  assert.equal(c.querySelector('details.ai-dabs-rest').open, false, 'zu Beginn zu');
  c.querySelector('details.ai-dabs-rest').open = true;
  e.modal();
  assert.equal(c.querySelector('details.ai-dabs-rest').open, true, 'bleibt offen');
  e.doc.getElementById('ai-modal').classList.remove('open');   // geschlossenes Fenster: beim Öffnen wieder zu
  e.modal();
  assert.equal(c.querySelector('details.ai-dabs-rest').open, false);
  // N5 des Prüfers: auch «Kameras» und alle anderen aufgeklappten <details> bleiben offen, auch wenn sich die Anzahl ändert
  const cams = [{ titel: 'Kamera A', satz: 'klar' }, { titel: 'Kamera B', satz: 'klar' }];
  let runde = 0;
  e = env(NOW, { fetch: byUrl(() => resp(true, REC({ kameras: runde ? cams.concat([{ titel: 'Kamera C', satz: 'klar' }]) : cams })),
    () => resp(true, C([E(), E({ ausserhalb: 'ort' })].concat(runde ? [E({ ausserhalb: 'hoehe' })] : [])))) });
  e.doc.getElementById('ai-modal').classList.add('open');
  await e.load();
  const k = e.doc.getElementById('ai-modal-content');
  const offen = () => k.querySelectorAll('details').map((x) => x.className + '=' + x.open).join(' ');
  assert.equal(offen(), 'ai-dabs-rest=false ai-cams=false');
  k.querySelectorAll('details').forEach((x) => { x.open = true; });
  runde = 1;
  await e.load();                                             // zeichnet zweimal neu (nach ai_status.json und nach dabs.json)
  has(k.innerHTML, 'Kameras (3)');
  has(k.innerHTML, 'Übrige DABS-Einträge (2)');
  assert.equal(offen(), 'ai-dabs-rest=true ai-cams=true');
  k.querySelectorAll('details').filter((x) => x.className === 'ai-cams').forEach((x) => { x.open = false; });
  e.modal();
  assert.equal(offen(), 'ai-dabs-rest=true ai-cams=false', 'zugeklappte bleiben zu');
});

test('Langer Text: ungekürzt bis 2000 Zeichen (das Wichtige steht oft am Ende), darüber «…»; Rückfall-Text wie vom Job', () => {
  const lang = 'R-AREA LSR1 ACT DUE TO FRNG. ' + 'X'.repeat(400) + ' ENTRY PROHIBITED. CTC 123.45';
  const k = kaesten(model(C([E({ text: lang })])).rumpf)[0];
  assert.equal(k[4][1], lang);
  assert.ok(lang.length > 400);
  has(rest(model(C([E({ ausserhalb: 'ort', text: lang })])).rumpf).rows[0][1], 'ENTRY PROHIBITED. CTC 123.45');
  const sehr = 'A'.repeat(2500);
  assert.equal(kaesten(model(C([E({ text: sehr })])).rumpf)[0][4][1], 'A'.repeat(1999) + '…');
  assert.equal(kaesten(model(C([E({ text: '  A \n  B  ' })])).rumpf)[0][4][1], 'A B');
  const fb = model(null, REC({ dabs: BDABS({ treffer: [Object.assign({}, TREFFER, { text: lang })] }) }));
  assert.equal(kaesten(fb.rumpf)[0][4][1], lang);
});

test('Seite: Überschrift, Höhenband und Zeitzone; Zeile im Statuskasten oben, Abschnitt im Luftraum bzw. am Ende', () => {
  const h = page(C([E(), E({ gebiet: 'LSR9', ausserhalb: 'ort' })]));
  has(h, SITE.head + '<div class="ai-row"><b>Gültig für heute, Di 08.12.</b>');
  has(h, '<div class="ai-hb-zusatz">10:00–12:00 LT · ' + BAND + '</div>');
  const oben = h.slice(h.indexOf('<div class="ai-status"'), h.indexOf('<div class="ai-text">'));
  has(oben, zeile(AKTIV, '1 Eintrag im Fluggebiet jetzt aktiv', 'Version' + NB + '2', true) + '</div>');
  assert.equal((h.match(/<span>DABS: /g) || []).length, 1);
  // Gegenrichtung (N-C): nur Lufträume bekommen das Dreieck; Flugwetter, Lage, Platz und Thermik behalten den runden Punkt
  for (const lage of ['gut', 'maessig', 'schlecht']) {
    const o = page(C([E()]), REC({ briefing: Object.assign({}, REC().briefing, { lage }) }));
    const kasten = o.slice(o.indexOf('<div class="ai-status"'), o.indexOf('<div class="ai-text">'));
    const rows = kasten.split(/<(?:div|a) class="ai-st-row[^"]*"[^>]*>/).slice(1);   // Zeilen auch als Link
    const andere = rows.filter((r) => !/^<svg[^>]*>.*?<\/svg><span>(?:DABS|ED-R 132)/.test(r) && !/^<span class="brf-dot"[^>]*><\/span><span>(?:DABS|ED-R 132)/.test(r));
    assert.ok(andere.length >= 1, lage + ': keine weitere Zeile im Statuskasten: ' + kasten);
    for (const r of andere) assert.ok(r.startsWith('<span class="brf-dot" style="background:#'), lage + ': ' + r.slice(0, 120));
    assert.equal((kasten.match(/<svg class="ai-hw"/g) || []).length, (kasten.match(/<svg class="ai-hw"[^>]*>.*?<\/svg><span>(?:DABS|ED-R 132)/g) || []).length, kasten);
  }
  // ein Briefing von gestern: Zeile und Abschnitt aus dem Speicher von heute
  const alt = page(C([E()]), REC({ generated_at_utc: '2026-12-07T10:02:00+00:00', slot_planned_utc: '2026-12-07T10:00:00+00:00', dabs: BDABS({ datum: '2026-12-07' }) }));
  has(alt, zeile(AKTIV, '1 Eintrag im Fluggebiet jetzt aktiv', 'Version' + NB + '2', true));
  has(alt, 'LSR1 · W1/26: aktiv bis 12:00 LT');
  assert.equal(env(NOW).band({ unten: 'GND', oben: '3000m / 9850ft' }), SITE.band);
  assert.equal(env(NOW).band({ unten: '', oben: '' }), '? bis ?');
  // Platz gesperrt (nur LSZK, SITE.sperre): keine Zeile oben (kein Statuskasten), der Abschnitt unten bleibt
  if (SITE.sperre) {
    const z = page(C([E()]), REC(SITE.sperre));
    assert.equal((z.match(/<span>DABS: /g) || []).length, 0, z);
    has(z, SITE.head);
    has(z, 'LSR1 · W1/26: aktiv bis 12:00 LT');
  }
});

test('Vertrag mit dem Job: der Speicher Schema 2 aus dem Rauchtest (SITE.fixture) wird vollständig dargestellt', () => {
  const F = JSON.parse(fs.readFileSync(path.join(__dirname, ...SITE.fixture), 'utf8'));
  assert.equal(F.schema_version, 2);
  const now = T('2026-12-01T13:30:00Z');                     // 14:30 LT, Version 4 von 15:45 LT ist schon da
  const e = env(now);
  e.ai.dabs = F;
  const m = e.aiDabs({}, new Date(now));
  assert.equal(m.art, 'speicher');
  const innen = F.eintraege.filter((x) => x.ausserhalb === null), aussen = F.eintraege.filter((x) => x.ausserhalb !== null);
  assert.deepEqual([m.innen.length, m.aussen.length], [innen.length, aussen.length]);
  assert.ok(innen.length >= 1 && aussen.length >= 1, 'Fixture mit Einträgen innen und aussen');
  const h = e.rumpf(m);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  for (const x of F.eintraege) {
    has(h, esc([x.gebiet, x.notam].filter(Boolean).join(' · ')));
    has(h, esc(x.text));
  }
  assert.ok(F.eintraege.every((x) => ['ort', 'hoehe', 'zeit', null].includes(x.ausserhalb)));
  has(h, 'Übrige DABS-Einträge (' + aussen.length + ')');
  assert.equal(kaesten(h).length, innen.length);
  has(quelle(h), innen.length + ' von ' + F.eintraege.length + ' Einträgen im Fluggebiet');
  has(quelle(h), esc(F.filter));
  assert.deepEqual(badTags(h), []);
});

// Statuszeilen als Link (Wunsch 08.12. abends): DABS -> Abschnitt DABS, ED-R 132 A/B -> Abschnitt Heuberg, LSZK-Platz -> Statusseite
const hrefs = (h) => [...h.matchAll(/\shref="([^"]*)"/g)].map((x) => x[1]);
const ids = (h) => [...h.matchAll(/\sid="([^"]*)"/g)].map((x) => x[1]);
const anzahl = (h, x) => h.split(x).length - 1;
const statusKasten = (h) => h.slice(h.indexOf('<div class="ai-status"'), h.indexOf('<div class="ai-text">'));
// Heuberg von heute (EDSF, EDTR): A aus XContest aktiv, B später
const HB = { abgerufen_utc: U('10:00'), a: { ok: true, fenster_utc: [[U('09:00'), U('12:00')]], rueckfall: true }, b: { ok: true, fenster_utc: [[U('13:00'), U('14:00')]] } };
test('Statuszeilen als Link: DABS und ED-R 132 springen zum Abschnitt, LSZK-Platz öffnet die Statusseite; ohne Ziel kein Link; böse Daten', () => {
  const h = page(C([E()]));
  const k = statusKasten(h);
  has(k, zeile(AKTIV, '1 Eintrag im Fluggebiet jetzt aktiv', 'Version' + NB + '2', true));
  assert.equal(anzahl(h, ' id="ai-ziel-dabs"'), 1, 'Ziel genau einmal');
  assert.equal(anzahl(h, 'href="#ai-ziel-dabs"'), 1, 'genau ein Sprung zum DABS');
  assert.ok(h.indexOf('href="#ai-ziel-dabs"') < h.indexOf(' id="ai-ziel-dabs"'), 'Sprung oben, Ziel unten');
  // ohne Ziel: Zeile bleibt <div>, ohne Pfeil
  const e = env(NOW);
  e.ai.dabs = C([E()]);
  const m = e.aiDabs(REC(), new Date(NOW));
  assert.equal(e.oben(m), zeile(AKTIV, '1 Eintrag im Fluggebiet jetzt aktiv', 'Version' + NB + '2'));
  assert.equal(e.oben(m, false), e.oben(m));
  assert.equal(e.stZeile('M', 'T', '', false), '<div class="ai-st-row">M<span>T</span></div>');
  assert.equal(e.stZeile('M', 'T', '', true), '<div class="ai-st-row">M<span>T</span></div>');
  assert.equal(e.stZeile('M', 'T', '#ai-ziel-hb', false), '<a class="ai-st-row ai-st-link ai-st-sprung" href="#ai-ziel-hb">M<span>T' + PFEIL('↓') + '</span></a>');
  assert.equal(e.stZeile('M', 'T', FGZO, true), '<a class="ai-st-row ai-st-link ai-st-extern" href="' + FGZO + '" target="_blank" rel="noopener">M<span>T' + PFEIL('↗') + '</span></a>');
  assert.deepEqual(e.ZIEL, { dabs: 'ai-ziel-dabs', hb: 'ai-ziel-hb' });
  // Ziel nur als echtes Attribut: maskierter Text oder ein anderes Attribut zählt nicht
  assert.equal(e.hatZiel('<div class="ai-sub-head" id="ai-ziel-dabs">', 'ai-ziel-dabs'), true);
  assert.equal(e.hatZiel('<div>&quot; id=&quot;ai-ziel-dabs&quot;</div>', 'ai-ziel-dabs'), false);
  assert.equal(e.hatZiel('<div data-id="ai-ziel-dabs">', 'ai-ziel-dabs'), false);
  assert.equal(e.hatZiel('', 'ai-ziel-dabs'), false);
  assert.equal(e.hatZiel(null, 'ai-ziel-dabs'), false);
  // böse Daten im Speicher und im Datensatz: hrefs und ids bleiben die festen
  const boese = '" id="ai-ziel-dabs" href="javascript:alert(1)" x="';
  const b = page(C([E({ gebiet: boese, text: boese, notam: boese }), E({ ausserhalb: 'ort', gebiet: boese })], { filter: boese }),
    REC({ briefing: { lage: 'gut', headline: boese, text: boese }, heuberg: SITE.name === 'LSZK' ? undefined : HB }));
  assert.deepEqual(badTags(b), []);
  assert.equal(anzahl(b, ' id="ai-ziel-dabs"'), 1);
  hasNot(b, 'href="javascript');
  const kb = statusKasten(b);
  for (const x of hrefs(kb)) assert.ok(['#ai-ziel-dabs', '#ai-ziel-hb', FGZO].includes(x), 'href im Statuskasten: ' + x);
  for (const x of ids(b)) assert.ok(['ai-ziel-dabs', 'ai-ziel-hb'].includes(x), 'id: ' + x);
  if (SITE.name !== 'LSZK') {
    // ED-R 132 A und B: beide Zeilen springen zum Abschnitt Heuberg, Ziel genau einmal
    const p = page(C([E()]), REC({ heuberg: HB }));
    const kp = statusKasten(p);
    const hb = [...kp.matchAll(new RegExp('<a class="ai-st-row ai-st-link ai-st-sprung" href="#ai-ziel-hb">' + MARKE + '<span>(ED-R 132 [AB]): .*?<\\/span><\\/a>', 'g'))].map((x) => x[2]);
    assert.deepEqual(hb, ['ED-R 132 A', 'ED-R 132 B'], kp);
    assert.equal(anzahl(p, ' id="ai-ziel-hb"'), 1);
    assert.equal(anzahl(kp, PFEIL('↓')), 3, 'DABS, A und B mit Pfeil');
    assert.equal(anzahl(p, 'ai-st-extern'), 0, 'kein Link nach aussen');
  } else {
    // LSZK: Platzzeile öffnet die Statusseite in neuem Tab
    const p = page(C([E()]), REC({ platz: { flaeche: 'offen', grund: null, text: 'Platz offen, LOW TRAFFIC (FGZO-Stand 08.12.2026, 07:17)' } }));
    const kp = statusKasten(p);
    has(kp, '<a class="ai-st-row ai-st-link ai-st-extern" href="' + FGZO + '" target="_blank" rel="noopener">');
    assert.equal(anzahl(kp, 'ai-st-extern'), 1);
    assert.equal(anzahl(kp, PFEIL('↗')), 1);
    assert.ok(/<a class="ai-st-row ai-st-link ai-st-extern"[^>]*>.*?Platz offen.*?<\/a>/.test(kp), kp);
    assert.equal(anzahl(p, 'ai-ziel-hb'), 0);
  }
});

test('Klick-Handler: rollt den Fensterinhalt zum Ziel (weich, ruhig bei reduzierter Bewegung, sonst scrollTop), ohne die Adresse zu ändern', () => {
  const stelle = (opts, mitDe, ohneScrollTo) => {
    const e = env(NOW, opts);
    const calls = [];
    const body = { nodeType: 1, className: 'ai-text brf-modal-body', scrollTop: 100, parentNode: null,
      getBoundingClientRect: () => ({ top: 50 }) };
    if (!ohneScrollTo) body.scrollTo = (o) => calls.push(o);
    const mitte = { nodeType: 1, className: 'x', parentNode: body };
    const ziel = { nodeType: 1, className: 'ai-sub-head', parentNode: mitte, getBoundingClientRect: () => ({ top: 350 }) };
    e.doc.els['ai-ziel-dabs'] = ziel;
    if (mitDe) e.doc.documentElement = { style: { scrollBehavior: '' } };
    return { e, body, calls };
  };
  const link = (cls, href) => {
    const a = { nodeType: 1, tagName: 'A', className: cls, getAttribute: (n) => (n === 'href' ? href : null), parentNode: null };
    const span = { nodeType: 1, tagName: 'SPAN', className: 'ai-st-pfeil', parentNode: { nodeType: 1, tagName: 'SPAN', className: '', parentNode: a } };
    return { a, span };
  };
  const klick = (e, target) => { const ev = { target, prevented: 0, preventDefault() { this.prevented++; } }; e.sprung(ev); return ev; };
  // weich rollen, Ziel oben: 100 + 350 - 50
  let s = stelle({}, true);
  let ev = klick(s.e, link('ai-st-row ai-st-link ai-st-sprung', '#ai-ziel-dabs').span);
  assert.equal(ev.prevented, 1, 'Adresse bleibt (preventDefault)');
  assert.deepEqual(s.calls, [{ top: 400, behavior: 'smooth' }]);
  // reduzierte Bewegung: sofort
  s = stelle({ window: { matchMedia: (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) } }, true);
  klick(s.e, link('ai-st-row ai-st-link ai-st-sprung', '#ai-ziel-dabs').a);
  assert.deepEqual(s.calls, [{ top: 400, behavior: 'auto' }]);
  // ohne scroll-behavior (ältere Browser) oder ohne scrollTo: scrollTop
  for (const [de, ohne] of [[false, false], [true, true]]) {
    s = stelle({}, de, ohne);
    ev = klick(s.e, link('ai-st-row ai-st-link ai-st-sprung', '#ai-ziel-dabs').a);
    assert.equal(ev.prevented, 1);
    assert.deepEqual(s.calls, []);
    assert.equal(s.body.scrollTop, 400);
  }
  // nie über den Anfang hinaus
  s = stelle({}, true);
  s.e.doc.els['ai-ziel-dabs'].getBoundingClientRect = () => ({ top: -500 });
  klick(s.e, link('ai-st-row ai-st-link ai-st-sprung', '#ai-ziel-dabs').a);
  assert.deepEqual(s.calls, [{ top: 0, behavior: 'smooth' }]);
  // Link nach aussen, andere Zeile, Text ohne Link, leerer Klick: nichts verhindert, nichts gerollt
  for (const t of [link('ai-st-row ai-st-link ai-st-extern', FGZO).span, link('ai-st-row', '#ai-ziel-dabs').a,
    link('ai-st-sprungX', '#ai-ziel-dabs').a, { nodeType: 1, tagName: 'SPAN', className: '', parentNode: null }, null]) {
    s = stelle({}, true);
    ev = klick(s.e, t);
    assert.equal(ev.prevented, 0, JSON.stringify(t && t.className));
    assert.deepEqual(s.calls, []);
    assert.equal(s.body.scrollTop, 100);
  }
  // Ziel fehlt (nicht gezeichnet) oder liegt nicht im Fensterinhalt: Klick verhindert, nichts gerollt, kein Fehler
  s = stelle({}, true);
  s.e.doc.els['ai-ziel-dabs'] = { nodeType: 1, className: 'ai-sub-head', parentNode: { nodeType: 9, parentNode: null }, getBoundingClientRect: () => ({ top: 0 }) };
  assert.equal(klick(s.e, link('ai-st-row ai-st-link ai-st-sprung', '#ai-ziel-dabs').a).prevented, 1);
  assert.deepEqual(s.calls, []);
  delete s.e.doc.els['ai-ziel-hb'];
  assert.doesNotThrow(() => klick(s.e, link('ai-st-row ai-st-link ai-st-sprung', '#ai-ziel-hb').a));
  // die Adresse (location, history) kommt im Handler nicht vor
  const a0 = KI.indexOf('    function aiSprung(');
  const fn = KI.slice(a0, KI.indexOf('\n    }\n', a0));
  assert.ok(fn.length > 300 && fn.includes('preventDefault'), fn);
  assert.ok(!/location|history|\.hash|pushState/.test(fn), 'Adresse unberührt');
});

/* ── Mutationsproben: jede Änderung muss ein Test bemerken ── */
function mutated(from, to) {
  assert.equal(KI.split(from).length - 1, 1, 'Mutationsstelle nicht eindeutig: ' + from);
  return KI.replace(from, to);
}
test('Mutationsproben: Fensterbeginn, Schema-Schwelle, Grün-Bedingung, Hinweis färbt nicht, Rest, Maskierung, Kürzung, Laden', async () => {
  const chk = (code, cache, nowMs) => { const e = makeEnv(code, nowMs || NOW); e.ai.dabs = cache; const m = e.aiDabs(REC(), new Date(nowMs || NOW)); return { e, m, a: m && e.ampel(m), h: m && e.rumpf(m) }; };
  const cases = [
    ['Fensterbeginn zählt nicht als aktiv', mutated('else if (offen[0] <= t) {', 'else if (offen[0] < t) {'),
      (code) => assert.equal(chk(code, C([E()]), LT('10:00')).m.innen[0].status, 'aktiv bis 12:00 LT')],
    ['Schema 1 gilt als Speicher', mutated('!(c.schema_version >= 2)', '!(c.schema_version >= 1)'),
      (code) => assert.equal(chk(code, C([E()], { schema_version: 1 })).m.art, 'briefing')],
    ['Grün schon bei «leer» trotz Einträgen', mutated('m.leer = c.leer === true && c.eintraege.length === 0;', 'm.leer = c.leer === true;'),
      (code) => assert.equal(chk(code, C([E({ ausserhalb: 'ort' })], { leer: true })).a.c, GREY)],
    ['Grün bei «leer» als Text', mutated('m.leer = c.leer === true && c.eintraege.length === 0;', 'm.leer = !!c.leer && c.eintraege.length === 0;'),
      (code) => assert.equal(chk(code, C([], { leer: 'true' })).a.c, GREY)],
    ['Hinweis ohne Kartengebiet färbt die Ampel', mutated("        else if (!r.karte) m.nHinweis++;", "        else if (false) m.nHinweis++;"),
      (code) => assert.equal(chk(code, C([E({ sec: 2 })])).a.c, GREY)],
    ['Grund unbekannt als ausserhalb', mutated('grund: aiHas(AI_DABS_AUSSEN, e.ausserhalb) ? e.ausserhalb : null,', 'grund: e.ausserhalb || null,'),
      (code) => assert.equal(chk(code, C([E({ ausserhalb: 'x' })])).m.innen.length, 1)],
    ['Rest offen', mutated('<details class="ai-dabs-rest">', '<details class="ai-dabs-rest" open>'),
      (code) => assert.ok(chk(code, C([E({ ausserhalb: 'ort' })])).h.includes('<details class="ai-dabs-rest"><summary'))],
    ['Text im Kasten ohne escHtml', mutated("'<div class=\"ai-hb-zusatz\">' + escHtml(r.text)", "'<div class=\"ai-hb-zusatz\">' + r.text"),
      (code) => assert.deepEqual(badTags(chk(code, C([E({ text: '<img src=x onerror=1>' })])).h), [])],
    ['Text wieder auf 300 Zeichen gekürzt', mutated('text: aiClip(e.text, 2000)', 'text: aiClip(e.text, 300)'),
      (code) => assert.ok(chk(code, C([E({ text: 'Y'.repeat(500) + ' ENDE' })])).h.includes(' ENDE</div>'))],
    ['Speicher von gestern gilt', mutated("return (aiStr(c.datum) === aiDay(now) && aiDate(c.stand_utc)) ? c : null;", "return aiDate(c.stand_utc) ? c : null;"),
      (code) => assert.equal(chk(code, C([E()], { datum: '2026-12-07' })).m.art, 'briefing')],
    ['Speicher wird nicht geladen', mutated('var pDabs = loadDabs();', 'var pDabs = null;'),
      async (code) => {
        const e = makeEnv(code, NOW, { fetch: (u) => Promise.resolve({ ok: true, json: () => Promise.resolve(u.startsWith('data/dabs') ? C([E()]) : REC()) }) });
        await e.load();
        assert.equal(e.ai.dabs && e.ai.dabs.version, 2);
      }],
    ['Nachtfenster zählt im Fluggebiet', mutated('var z = (fb !== null && !r.grund)', 'var z = (false && !r.grund)'),
      (code) => assert.equal(chk(code, C([E({ fenster: [W('01:00', '05:00'), W('23:30', '00:59', 1)] })], { flugtag_bis_utc: U('17:00') }), LT('10:30')).m.innen[0].status, 'beendet')],
    ['laufendes Nachtfenster als «beendet»', mutated('if (offen && grenze && offen[0] > t && offen[0] >= fb)', 'if (offen && grenze && offen[0] >= fb)'),
      (code) => assert.equal(chk(code, C([E({ fenster: [W('01:00', '05:00'), W('23:30', '00:59', 1)] })], { flugtag_bis_utc: U('17:00') }), LT('23:45')).m.innen[0].status, 'aktiv bis 00:59 (+1) LT')],
    ['Kette nur über die Fenster vor dem Flugtag', mutated('      w.forEach(function (x) {\n        var l = zus[zus.length - 1];', '      z.forEach(function (x) {\n        var l = zus[zus.length - 1];'),
      (code) => assert.equal(chk(code, C([E({ fenster: [W('15:00', '18:00'), W('17:30', '23:00')] })], { flugtag_bis_utc: U('17:10') }), LT('18:05')).m.innen[0].status, 'aktiv bis 23:00 LT')],
    ['Grün trotz «evtl. überholt»', mutated('if (m.leer && m.ueberholt) return', 'if (false) return'),
      (code) => assert.equal(chk(code, C([], { leer: true, version: 1, abgerufen_utc: U('04:31'), stand_utc: U('14:33', -1) }), LT('09:30')).a.c, GREY)],
    ['Dreieck immer gefüllt', mutated("fill=\"' + (lvl === 2 ? AI_HW : 'none')", "fill=\"' + (AI_HW)"),
      (code) => assert.equal(makeEnv(code, NOW).marke(1, GREY), TRI(false))],
    ['sec fehlt gilt nicht als Kartengebiet', mutated('karte: e.sec !== 2,', 'karte: e.sec === 1,'),
      (code) => assert.equal(chk(code, C([E({ sec: undefined })])).m.innen[0].karte, true)],
    ['Ziel auch in einem fremden Attribut', mutated("html.indexOf(' id=\"' + ziel + '\"') >= 0", "html.indexOf('id=\"' + ziel) >= 0"),
      (code) => assert.equal(makeEnv(code, NOW).hatZiel('<div data-id="ai-ziel-dabs">', 'ai-ziel-dabs'), false)],
    ['Sprung ohne preventDefault (Adresse ändert sich)', mutated('    ev.preventDefault();\n', '\n'),
      (code) => { const ev = { target: { nodeType: 1, tagName: 'A', className: 'ai-st-row ai-st-link ai-st-sprung', getAttribute: () => '#ai-ziel-dabs' }, n: 0, preventDefault() { this.n++; } };
        makeEnv(code, NOW).sprung(ev); assert.equal(ev.n, 1); }],
    ['weich trotz reduzierter Bewegung', mutated("behavior: ruhig ? 'auto' : 'smooth'", "behavior: 'smooth'"),
      (code) => { const e = makeEnv(code, NOW, { window: { matchMedia: () => ({ matches: true }) } }), calls = [];
        const body = { nodeType: 1, className: 'brf-modal-body', scrollTop: 0, getBoundingClientRect: () => ({ top: 0 }), scrollTo: (o) => calls.push(o) };
        e.doc.els['ai-ziel-dabs'] = { nodeType: 1, className: '', parentNode: body, getBoundingClientRect: () => ({ top: 80 }) };
        e.doc.documentElement = { style: { scrollBehavior: '' } };
        e.sprung({ target: { nodeType: 1, tagName: 'A', className: 'ai-st-row ai-st-link ai-st-sprung', getAttribute: () => '#ai-ziel-dabs' }, preventDefault() {} });
        assert.deepEqual(calls, [{ top: 80, behavior: 'auto' }]); }],
    ['nur das DABS-<details> bleibt offen', mutated('if (x.open) offen[aiDetailsKey(x)] = true;', "if (x.open && x.className === 'ai-dabs-rest') offen[aiDetailsKey(x)] = true;"),
      async (code) => {
        const e = makeEnv(code, NOW, { fetch: (u) => Promise.resolve({ ok: true, json: () => Promise.resolve(u.startsWith('data/dabs')
          ? C([E(), E({ ausserhalb: 'ort' })]) : REC({ kameras: [{ titel: 'Kamera A', satz: 'klar' }] })) }) });
        e.doc.getElementById('ai-modal').classList.add('open');
        await e.load();
        const k = e.doc.getElementById('ai-modal-content');
        k.querySelectorAll('details').forEach((x) => { x.open = true; });
        e.modal();
        assert.equal(k.querySelectorAll('details').map((x) => x.className + '=' + x.open).join(' '), 'ai-dabs-rest=true ai-cams=true');
      }]
  ];
  for (const [label, code, check] of cases) {
    let caught = false;
    try { await check(code); } catch (err) { caught = true; }
    assert.ok(caught, 'Mutante nicht erkannt: ' + label);
    await check(KI);                                        // das Original besteht dieselbe Probe
  }
});
