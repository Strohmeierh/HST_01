// Anzeigetests für den Start-/Landestreckenrechner EDSF (perf/perf-ui.js VERSION 11 mit kurzen Kartentexten, Tabellenausschnitt und Std-Erklärzeile im Rechenweg, Fork der LSZK-Anzeige VERSION 7):
// Adapter für window.EDSF_WX, Nässe nur bei Regen laut Station EDSF, Kartentexte je Muster mit den neuen Kernstufen
// (Druckhöhe in m, Standardtemperatur der Tabelle, Gegenwind in der Tabelle bzw. als Faktortabelle, Belag je Strecke,
// Faustregel, Landung nach Gewicht, Landung fehlt im AFM), Gewichtsfeld, Fehlertexte und der Browserteil boot().
// Sollwerte der Strecken aus der unabhängigen Handrechnung der Hauptsitzung (scratchpad/datencheck/handrechnung.js,
// 20.11.2026), nicht aus dem Rechenkern.
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ui = require(path.join(ROOT, 'perf', 'perf-ui.js'));
const core = require(path.join(ROOT, 'perf', 'perf.js'));
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const DR400 = readJson('perf/aircraft/dr400.json');
const HK36R = readJson('perf/aircraft/hk36r.json');
const EV97 = readJson('perf/aircraft/ev97.json');
const ARCUS = readJson('perf/aircraft/arcusm.json');
const AF = readJson('perf/airfields/edsf.json');
const INDEX_RAW = readJson('perf/aircraft/index.json');
const LIST = ui.parseIndex(INDEX_RAW).list;
const clone = (o) => JSON.parse(JSON.stringify(o));

// 20.11.2026, 11:45 Uhr in Hütten (MEZ)
const NOW = Date.UTC(2026, 10, 20, 10, 45);
const MIN = 60000;

// Referenzfall wie gauge-data.txt vom 20.11.2026, 10:40 UTC: QNH 1010, 5,6 °C, 269° / 26 km/h, Böe 48 km/h, kein Regen.
// Handrechnung: Druckhöhe 2974 ft = 907 m, Piste 29 mit 13 kt Gegenwind.
function wxEdsf(over) {
  return Object.assign({
    src: 'edsf', srcLabel: 'Station EDSF', time: NOW - 5 * MIN, ageMin: 5, stale: false,
    windKt: 26 / 1.852, windDir: 269, gustKt: 48 / 1.852, tempC: 5.6, dewC: 3.3, humPct: 85, qnhHpa: 1010,
    rainMmH: 0, rainTodayMm: 0.6
  }, over);
}
function ctxOf(wx, over) {
  return Object.assign({ dataState: 'ready', list: LIST, aircraft: DR400, airfield: AF, wx, nowMs: NOW, detailsOpen: false, afmTag: false }, over);
}
const render = (wx, over) => ui.renderHtml(ctxOf(wx, over));
const parts = (wx, over) => ui.renderParts(ctxOf(wx, over));
// Sichtbarer Text: Tags weg, Entities auflösen, Leerraum zusammenfassen
function text(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
}
function block(html, id) {
  const start = html.indexOf('<section class="perf-block" aria-label="Piste ' + id + '">');
  if (start < 0) return null;
  return html.slice(start, html.indexOf('</section>', start) + 10);
}
function details(html) {
  const a = html.indexOf('<details class="perf-details"');
  return a < 0 ? null : html.slice(a, html.indexOf('</details>', a) + 10);
}
function assertClean(html, label) {
  ['NaN', 'undefined', 'null', 'Infinity', '[object'].forEach((w) => assert.ok(!html.includes(w), (label || '') + ': enthält ' + w));
}
function assertNoResult(html, label) {
  ['perf-grid', 'perf-table', 'perf-block', 'perf-details', 'perf-meas', '&nbsp;m<'].forEach((w) => {
    assert.ok(!html.includes(w), (label || '') + ': Ergebnisblock (' + w + ')');
  });
  assert.ok(html.includes('class="perf-foot"'), (label || '') + ': Fusszeile fehlt');
}
const has = (html, s) => text(html).includes(s);

/* Tabellenausschnitte des Rechenwegs (VERSION 10) im Kurzformat der unabhängigen Handrechnung
   (scratchpad/tools/afm-hand.js, 21.11.2026, rechnet mit exakten Brüchen nur aus den Flugzeugdaten):
   «Kopf ‖ Spalten ‖ Zeile: Zellen ‖ …»; [x] = blaue Linie, *a/b* = Schnittpunkt (fett), ~ = leere blaue Zelle,
   ~a/b = Tabellenwert auf der blauen Linie, a/b = übriger Tabellenwert (oben Rollstrecke, unten über 15 m).
   Streng: Kopf, Zeilen und Zellen müssen genau einer dieser Formen entsprechen, dazwischen steht nichts. */
const AFM_TABLE = /<tr class="perf-steps-afm"><td colspan="3">((?:<table class="perf-afm">[\s\S]*?<\/table>)+)<\/td><\/tr>/g;
function afmGrids(html) {
  const out = [];
  for (const row of html.matchAll(AFM_TABLE)) {
    const tables = row[1].split('</table>').slice(0, -1);
    tables.forEach((t) => {
      const m = /^<table class="perf-afm"><thead><tr><th class="perf-afm-cap" scope="col">([^<]*)<\/th>((?:<th scope="col"(?: class="perf-afm-in")?>[^<]*<\/th>)+)<\/tr><\/thead><tbody>((?:<tr>[\s\S]*?<\/tr>)+)<\/tbody>$/.exec(t);
      assert.ok(m, 'Ausschnitt: ' + t);
      const cols = [...m[2].matchAll(/<th scope="col"( class="perf-afm-in")?>([^<]*)<\/th>/g)].map((c) => (c[1] ? '[' + text(c[2]).trim() + ']' : text(c[2]).trim()));
      const rows = m[3].split('</tr>').slice(0, -1).map((r) => {
        const rm = /^<tr><th scope="row"( class="perf-afm-in")?>([^<]*)<\/th>((?:<td(?: class="perf-afm-(?:in|x)")?>[^<]*(?:<span class="perf-afm-2">[^<]*<\/span>)?<\/td>)+)$/.exec(r);
        assert.ok(rm, 'Zeile: ' + r);
        // Zeile «Faktor» der Gegenwind-Faktortabelle: je Zelle ein Wert; sonst je Zelle zwei (oben Rollstrecke, unten 15 m)
        const single = text(m[1]).trim() === 'Gegenwind' && text(rm[2]).trim() === 'Faktor';
        const cells = [...rm[3].matchAll(/<td( class="perf-afm-(in|x)")?>([^<]*)(?:<span class="perf-afm-2">([^<]*)<\/span>)?<\/td>/g)].map((c) => {
          if (c[3] === '' && c[4] === undefined) { assert.equal(c[2], 'in', 'leer nur auf der blauen Linie: ' + r); return '~'; }
          assert.ok(c[3] !== '' && (single ? c[4] === undefined : (c[4] !== undefined && c[4] !== '')), 'Zelle: ' + r);
          const v = single ? c[3] : c[3] + '/' + c[4];
          return c[2] === 'x' ? '*' + v + '*' : (c[2] === 'in' ? '~' : '') + v;
        });
        assert.equal(cells.length, cols.length, 'Zellen je Zeile: ' + r);
        return (rm[1] ? '[' + text(rm[2]).trim() + ']' : text(rm[2]).trim()) + ': ' + cells.join(' | ');
      });
      out.push([text(m[1]).trim() + ' ‖ ' + cols.join(' | ')].concat(rows).join(' ‖ '));
    });
  }
  // nichts ausserhalb erkannter Ausschnitte: jede Tabelle perf-afm steht in einer Zeile perf-steps-afm
  assert.equal((html.match(/<table class="perf-afm">/g) || []).length, out.length, 'Ausschnitte ausserhalb der Zeile perf-steps-afm');
  return out;
}
const AFM_LEGEND = 'AFM-Tabelle in m: oben Rollstrecke, unten über 15 m, blau die Eingabe oder der abgelesene Wert';
// Landung (VERSION 13): ihre Legende
const AFM_LEGEND_LDG = 'AFM-Tabelle in m: oben Rollstrecke, unten gesamt ab 15 m Höhe, blau die Eingabe oder der abgelesene Wert';
// Spaltentitel direkt über der ersten Wertzeile nach einem Ausschnitt (VERSION 14)
const COLS_START = 'Rollstrecke über 15 m ', COLS_LDG = 'Rollstrecke gesamt ab 15 m Höhe ';
// Gegenwind-Faktortabelle der DR400 (E4, Stützpunkte 0/10/20/30 kt): Ausschnitt bei 13 kt
const DR400_FACTOR_13 = 'Gegenwind ‖ 10 kt | [13 kt] | 20 kt ‖ [Faktor]: ~0,85 | *0,79* | ~0,65';

/* ── Adapter window.EDSF_WX ────────────────────────────────── */

test('adaptEdsfWx: gültige Werte der Station EDSF, Böe nur Anzeige, Regenrate', () => {
  const a = ui.adaptEdsfWx(wxEdsf({ rainMmH: 1.2 }), NOW);
  assert.equal(a.ok, true);
  assert.deepEqual(a.wx, { tempC: 5.6, qnhHpa: 1010, windDirTrue: 269, windKt: 26 / 1.852 });
  assert.deepEqual([a.gustKt, a.rainMmH, a.srcLabel, a.ageMin], [48 / 1.852, 1.2, 'Station EDSF', 5]);
  [null, undefined, 'x', NaN, -1].forEach((g) => {
    const b = ui.adaptEdsfWx(wxEdsf({ gustKt: g }), NOW);
    assert.equal(b.ok, true, 'Böe ' + g);
    assert.equal(b.gustKt, null);
  });
  [[null, null], [undefined, null], ['0.4', null], [-0.1, null], [0, 0], [2.5, 2.5], [NaN, null]].forEach(([v, exp]) => {
    assert.equal(ui.adaptEdsfWx(wxEdsf({ rainMmH: v }), NOW).rainMmH, exp, 'Regen ' + v);
  });
  assert.equal('rain1hMm' in ui.adaptEdsfWx(wxEdsf(), NOW), false, 'keine Stundensumme (die Station EDSF liefert die Rate)');
});

test('adaptEdsfWx: nur Station EDSF, frisch und vollständig; Alter selbst gerechnet', () => {
  const code = (w) => ui.adaptEdsfWx(w, NOW).code;
  assert.equal(code(undefined), 'no-data');
  assert.equal(code('x'), 'no-data');
  ['pfa', 'speck', null, undefined, 'EDSF', ''].forEach((src) => assert.equal(code(wxEdsf({ src })), 'no-source', 'src ' + src));
  assert.equal(code(wxEdsf({ time: null })), 'no-time');
  assert.equal(code(wxEdsf({ time: '2026-11-20' })), 'no-time');
  assert.equal(code(wxEdsf({ stale: true })), 'stale');
  assert.equal(code(wxEdsf({ time: NOW - 46 * MIN, ageMin: 0, stale: false })), 'stale');
  assert.equal(ui.adaptEdsfWx(wxEdsf({ time: NOW - 45 * MIN, ageMin: 99 }), NOW).ok, true);
  assert.equal(ui.adaptEdsfWx(wxEdsf({ time: NOW + 6 * MIN }), NOW).future, true);
  assert.equal(ui.adaptEdsfWx(wxEdsf({ time: NOW + 4 * MIN }), NOW).ok, true);
  assert.deepEqual(ui.adaptEdsfWx(wxEdsf({ qnhHpa: null, windKt: '8' }), NOW).fields, ['qnhHpa', 'windKt']);
  assert.deepEqual(ui.adaptEdsfWx(wxEdsf({ tempC: '5,6' }), NOW).fields, ['tempC']);
  assert.deepEqual(ui.adaptEdsfWx(wxEdsf({ windDir: '269' }), NOW).fields, ['windDir']);
  [[null, 8], [undefined, 2]].forEach(([dir, kt]) => {
    const w = wxEdsf({ windKt: kt });
    if (dir === undefined) delete w.windDir; else w.windDir = dir;
    assert.equal(ui.adaptEdsfWx(w, NOW).wx.windDirTrue, null);
  });
});

// Schnittstelle der Seite: edsfWx aus index.html herausgeschnitten (wie in tests/seite.test.js), dann in die Anzeige
const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const WX_CODE = (() => {
  const a = SRC.indexOf('    var EDSF_WX_STALE_MIN = 45;');
  const b = SRC.indexOf('    // Rechner über neue Werte informieren', a);
  if (a < 0 || b < 0) throw new Error('edsfWx in index.html nicht gefunden');
  return SRC.slice(a, b);
})();
const edsfWx = new Function(WX_CODE + '\nreturn edsfWx;')();
function gauge(over) {
  return Object.assign({
    timeUTC: '2026,11,20,10,40,00', SensorContactLost: '0', windunit: 'km/h', temp: '5,6', hum: '85', dew: '3,3',
    press: '1010,0', rfall: '0.6', rrate: '0.0', wspeed: '26', wgust: '48', bearing: '270', avgbearing: '269'
  }, over);
}

test('Seite → Anzeige: gauge-data.txt über window.EDSF_WX bis zur Karte (Kommazahlen, Sensorausfall, Alter, Richtung 0)', () => {
  let p = parts(edsfWx(gauge(), NOW));
  assert.equal(p.kind, 'result');
  assert.ok(has(p.body, 'Station EDSF 11:40 (vor 5 min): 5,6 °C · QNH 1010,0 hPa · Wind 269°/14,0 kt, Böen 26 kt · Druckhöhe 2.974 ft'), text(p.body));
  assert.ok(!has(p.body, '(907 m)'), 'Meterwert der Druckhöhe nur im Rechenweg');
  assert.ok(has(block(p.body, '29'), 'Start 237 m 466 m 760 m'));
  // Sensorausfall: keine Zahlen
  p = parts(edsfWx(gauge({ SensorContactLost: '1' }), NOW));
  assert.equal(p.kind, 'no-wx');
  assert.ok(has(p.body, 'Keine aktuellen Messwerte – keine Berechnung.'));
  assertNoResult(p.body, 'Sensorausfall');
  // Messzeit unlesbar oder 45 min alt: keine Zahlen
  p = parts(edsfWx(gauge({ timeUTC: 'x' }), NOW));
  assert.equal(p.kind, 'no-wx');
  p = parts(edsfWx(gauge(), Date.UTC(2026, 10, 20, 11, 25)), { nowMs: Date.UTC(2026, 10, 20, 11, 25) });
  assert.ok(has(p.body, 'Messwerte veraltet (11:40, vor 45 min) – keine Berechnung.'), text(p.body));
  // Richtung 0 (Cumulus: keine Richtung) bei 14 kt: Gegenwindpiste nicht bestimmbar; bei 2 km/h windstill
  p = parts(edsfWx(gauge({ avgbearing: '0' }), NOW));
  assert.equal(p.kind, 'no-direction');
  assert.ok(has(p.body, ui.TEXT.noDirection));
  p = parts(edsfWx(gauge({ avgbearing: '0', wspeed: '1,5' }), NOW));
  assert.equal(p.kind, 'result');
  assert.ok(has(p.teaser, 'windstill'), text(p.teaser));
  p = parts(edsfWx(gauge({ avgbearing: '0', wspeed: '5' }), NOW));            // 2,7 kt ohne Richtung: beide Pisten
  assert.ok(has(p.teaser, 'ohne Windrichtung'), text(p.teaser));
  assert.ok(has(p.body, 'Wind 2,6 kt ohne Richtung'), text(p.body));
  // Messwert fehlt: Text nennt ihn
  p = parts(edsfWx(gauge({ press: '---' }), NOW));
  assert.ok(has(p.body, 'Messwert fehlt (QNH) – keine Berechnung.'), text(p.body));
  // Regenrate mit Komma macht nass
  p = parts(edsfWx(gauge({ rrate: '0,2' }), NOW));
  assert.ok(has(p.body, 'Nass (Regen 0,2 mm/h):'), text(p.body));
});

/* ── Nässe: nur Regen laut Station EDSF ────────────────────── */

test('Nässe: nass genau bei Regenrate > 0; ohne Regenwert unbekannt und trocken gerechnet', () => {
  const st = (r) => ui.wetState(ui.rainState({ rainMmH: r }));
  const pick = (w) => [w.wet, w.byRain, w.unknown];
  assert.deepEqual(pick(st(0)), [false, false, false], 'kein Regen');
  assert.deepEqual(pick(st(0.1)), [true, true, false], 'Regen');
  assert.deepEqual(pick(st(12)), [true, true, false]);
  [null, undefined, -0.1, NaN, '0.4'].forEach((r) => assert.deepEqual(pick(st(r)), [false, false, true], 'unbekannt ' + r));
  assert.deepEqual(ui.rainState(null), { rain: false, known: false, mmH: null });
  // Karte: Rechnung mit runwayWet wie die Nässe
  const spy = [];
  const orig = core.compute;
  try {
    core.compute = (ac, af, inp) => { spy.push(inp.runwayWet); return orig(ac, af, inp); };
    [0, 0.3, null].forEach((r) => render(wxEdsf({ rainMmH: r })));
  } finally {
    core.compute = orig;
  }
  assert.deepEqual(spy, [false, true, false]);
});

test('Pistenzustand-Texte (kurz): trocken gedämpft, nass im gelben Kasten mit Folge je Phase, Regenwert fehlt in der Hinweisfarbe', () => {
  // trocken: eine gedämpfte Zeile mit Vorbehalt Tau/Nässe, kein Hinweis
  let html = render(wxEdsf(), { detailsOpen: true });
  const cond = /<div class="perf-cond">([^<]*)<\/div>/.exec(html);
  assert.ok(cond, html);
  assert.equal(text(cond[1]), 'Trocken gerechnet (Station: kein Regen). Tau und Nässe nach Regen erkennt die Karte nicht.');
  assert.ok(!html.includes('perf-warn') && !html.includes('class="perf-note"'));
  assert.ok(has(html, '5,6 °C · trocken'));
  // nass (DR400: das AFM nennt für nasses Gras keinen Wert, Start und Landung)
  html = render(wxEdsf({ rainMmH: 1.4 }), { detailsOpen: true });
  const warn = /<div class="perf-cond perf-warn" role="note"><div>(.*?)<\/div><\/div>/.exec(html);
  assert.ok(warn, html);
  assert.equal(text(warn[1]), 'Nass (Regen 1,4 mm/h): kein AFM-Wert für nasses Gras – Strecken können deutlich länger sein.');
  assert.ok(!html.includes('<div class="perf-cond">'), 'bei Nässe keine gedämpfte Zeile');
  assert.ok(has(html, '5,6 °C · nass') && has(html, 'nass: kein AFM-Wert, ohne Zuschlag'));
  // Zahlen unverändert (kein Nässewert im AFM)
  assert.ok(has(block(html, '29'), 'Start 237 m 466 m 760 m'));
  // Regenwert fehlt: Hinweis in der Hinweisfarbe, trocken gerechnet, Vorbehalt bleibt
  html = render(wxEdsf({ rainMmH: null }), { detailsOpen: true });
  assert.ok(html.includes('<div class="perf-note">Regenwert fehlt: trocken gerechnet, Pistenzustand unbekannt.</div>' +
    '<div class="perf-cond">Tau und Nässe nach Regen erkennt die Karte nicht.</div>'), html);
  assert.ok(!has(html, 'kein Regen'));
  assert.ok(has(html, '5,6 °C · trocken'));
  assert.ok(has(block(html, '29'), 'Start 237 m 466 m 760 m'));
  // Texte ohne LSZK-Bezug
  ['FGZO', 'MeteoSchweiz', 'Speck', 'Stundensumme'].forEach((w) => {
    [render(wxEdsf(), { detailsOpen: true }), render(wxEdsf({ rainMmH: 1 }), { detailsOpen: true }), render(wxEdsf({ rainMmH: null }))].forEach((h) => {
      assert.ok(!h.includes(w), 'enthält ' + w);
    });
  });
});

test('Nässe je Muster: Eurostar «Start ca. +15 % (AFM)», Landung ohne AFM-Wert; Super Dimona und Arcus nur der Start', () => {
  // Handrechnung 22,3 °C, nass: Eurostar 402/610 und 258/649, Super Dimona 159/253, Arcus 345/613
  const wx = wxEdsf({ tempC: 22.3, rainMmH: 1.4 });
  let html = render(wx, { aircraft: EV97, detailsOpen: true });
  // Das AFM nennt den Zuschlag nur ungefähr («ca. 15 %»): Zuschläge ohne «mindestens» stehen mit «ca.»
  assert.ok(has(html, 'Nass (Regen 1,4 mm/h): Start ca. +15 % (AFM). Landung ohne AFM-Wert – kann deutlich länger sein.'), text(html));
  assert.ok(has(html, 'nass: Faktor 1,15 (AFM, ca.)') && has(html, 'nass: kein AFM-Wert, ohne Zuschlag'), text(details(html)));
  // mit minimum: true «mind.» statt «ca.»
  const minEv = clone(EV97);
  minEv.charts.takeoff.corrections.forEach((c) => { if (c.kind === 'factor') c.minimum = true; });
  const hm = render(wx, { aircraft: minEv, detailsOpen: true });
  assert.ok(has(hm, 'Start mind. +15 % (AFM).') && has(hm, 'nass: Faktor mind. 1,15 (AFM)') && !has(hm, 'ca. +15'), text(hm));
  assert.ok(has(block(html, '29'), 'Start 402 m 610 m 760 m Landung 258 m 649 m gesamt ab 15 m Höhe 760 m'), text(block(html, '29')));
  html = render(wx, { aircraft: HK36R });
  assert.ok(has(html, 'Nass (Regen 1,4 mm/h): Start ohne AFM-Wert – kann deutlich länger sein.'), text(html));
  assert.ok(!has(html, 'Landung ohne AFM-Wert'), 'Landung fehlt im AFM: kein Nässesatz');
  assert.ok(has(block(html, '29'), 'Start 159 m 253 m 760 m'));
  html = render(wx, { aircraft: ARCUS });
  assert.ok(has(html, 'Nass (Regen 1,4 mm/h): Start ohne AFM-Wert – kann deutlich länger sein.'), text(html));
  assert.ok(has(block(html, '29'), 'Start 345 m 613 m 760 m'));
});

/* ── Referenzfall je Muster ────────────────────────────────── */

test('Referenzfall: Zahlen aller Muster wie die Handrechnung, nur Piste 29, Unterzeile, Eingaben und Pflichthinweis', () => {
  const exp = [
    [DR400, 'Start 237 m 466 m 760 m Landung 171 m 404 m gesamt ab 15 m Höhe 760 m', 'D-ESIA · max. 1.100 kg', '1.100 kg, Landung 1.100 kg', 'Start Klappen 1, Landung Klappen 2'],
    [HK36R, 'Start 130 m 209 m 760 m Landung – – 760 m', 'D-KBKB · max. 770 kg', '770 kg (einzige AFM-Tabelle)', 'Vollast, Propeller Automatik, Asphalt'],
    [EV97, 'Start 309 m 469 m 760 m Landung 242 m 609 m gesamt ab 15 m Höhe 760 m', 'D-MZWH · max. 600 kg', '600 kg (einzige AFM-Tabelle)', 'Start Klappen 1, Landung Klappen 2, Gras'],
    [ARCUS, 'Start 303 m 539 m 760 m Landung – – 760 m', 'D-KHSM · D-KXHW · max. 800 kg', '800 kg (einzige AFM-Tabelle)', '800 kg, Windstille, Hartbelag']
  ];
  exp.forEach(([ac, s, sub, mass, afm]) => {
    const html = render(wxEdsf(), { aircraft: ac, detailsOpen: true });
    assertClean(html, ac.id);
    assert.equal(block(html, '11'), null, ac.id + ': Rückenwindpiste gezeigt');
    assert.ok(has(block(html, '29'), s), ac.id + ': ' + text(block(html, '29')));
    assert.ok(html.endsWith('<div class="perf-foot">' + ui.TEXT.advice + '</div>'), ac.id + ': Pflichthinweis');
    const m = /<div class="perf-ac-sub" id="perf-ac-sub">(.*?)<\/div>/.exec(html);
    assert.equal(text(m[1]).trim(), sub, ac.id + ': Unterzeile');
    // keine Kopfzeile mehr (Höchstgewicht in lb, Technik, Variante)
    assert.ok(!html.includes('perf-head') && !has(html, 'Maximales Abfluggewicht') && !has(html, ' lb)') && !has(html, ac.variantDe), ac.id);
    assert.ok(has(html, 'Eingaben: ' + mass + ' · Druckhöhe 2.974 ft = 907 m (QNH 1010,0, Platz 2.885 ft) · 5,6 °C · trocken'), ac.id + ': Eingaben');
    assert.ok(has(html, 'AFM: ' + afm), ac.id + ': Bedingungen');
    assert.equal(ac.techniqueDe, afm, ac.id + ': techniqueDe gekürzt');
    assert.ok(has(html, 'Piste 29 (290°) · Gegenwind 13,10 kt → 13 kt'), ac.id);
  });
  // Piste 11 bei Wind aus 100°, 15 °C, QNH 1020: Handrechnung DR400 281/551 und 206/486, Eurostar 319/484 und 245/618
  const wx = wxEdsf({ windDir: 100, windKt: 8, tempC: 15, qnhHpa: 1020 });
  assert.ok(has(block(render(wx), '11'), 'Start 281 m 551 m 760 m Landung 206 m 486 m gesamt ab 15 m Höhe 760 m'));
  assert.ok(has(block(render(wx, { aircraft: EV97 }), '11'), 'Start 319 m 484 m 760 m Landung 245 m 618 m gesamt ab 15 m Höhe 760 m'));
  assert.ok(has(block(render(wx, { aircraft: HK36R }), '11'), 'Start 187 m 285 m 760 m'));
  assert.ok(has(block(render(wx, { aircraft: ARCUS }), '11'), 'Start 321 m 572 m 760 m'));
});

test('Robin DR400: Rechenweg kurz – Std, Ausschnitt mit Std-Spalten, Faktortabelle, Gras je Strecke, Lesehilfe mit Zusatz «Std»', () => {
  const html = render(wxEdsf(), { detailsOpen: true });
  const d = text(details(html));
  // Ausschnitte laut Handrechnung: Zeilen 2.500 / 2.974 / 5.000 ft, Spalten Std / Std+0,1168 °C / Std+20 °C; je Phase danach
  // die Gegenwind-Faktortabelle (13 kt zwischen 10 und 20 kt: 0,85 + 3/10 · (0,65 − 0,85) = 0,79)
  assert.deepEqual(afmGrids(details(html)), [
    ' ‖ Std | [Std+0,1168 °C] | Std+20 °C ‖ 2.500 ft: 250/490 | ~ | 290/570 ‖ [2.974 ft]: ~ | *≈260,67/≈512,29* | ~ ‖ 5.000 ft: 305/605 | ~ | 355/705',
    DR400_FACTOR_13,
    ' ‖ Std | [Std+0,1168 °C] | Std+20 °C ‖ 2.500 ft: 185/440 | ~ | 215/510 ‖ [2.974 ft]: ~ | *≈188,02/≈444,21* | ~ ‖ 5.000 ft: 200/460 | ~ | 235/535',
    DR400_FACTOR_13
  ]);
  assert.ok(d.includes('interpoliert ≈260,67 m ≈512,29 m Gegenwind 10 kt 13 kt 20 kt Faktor 0,85 0,79 0,65 ' + COLS_START + 'Gegenwind 13 kt × 0,79 (AFM, linear)'), d);
  [
    'Start · AFM S. 5.03 · 1.100 kg',
    'Start · AFM S. 5.03 · 1.100 kg Std = Standardtemperatur laut AFM: 7 °C auf 2.500 ft, −1 °C auf 5.000 ft, auf 2.974 ft 5,4832 °C. ' +
      'Die gemessenen 5,6 °C liegen 0,1168 °C darüber. ' + AFM_LEGEND,
    COLS_START + 'interpoliert ≈260,67 m ≈512,29 m',
    'Gegenwind 13 kt × 0,79 (AFM, linear) ≈205,93 m ≈404,71 m',
    'Gras × 1,15 236,83 m 465,42 m',
    'aufgerundet 237 m 466 m',
    'Landung · AFM S. 5.08 · 1.100 kg',
    COLS_LDG + 'interpoliert ≈188,02 m ≈444,21 m',
    COLS_LDG + 'Gegenwind 13 kt × 0,79 (AFM, linear)',
    'Gras × 1,15 170,83 m 403,57 m',
    'aufgerundet 171 m 404 m',
    'Linear interpoliert; unter der Tabelle gilt der kleinste Wert, darüber gibt es keinen. Immer zur längeren Strecke gerundet. ' +
      'Nicht berücksichtigt: Pistenneigung, Sicherheitszuschlag. Std = Standardtemperatur der AFM-Tabelle.'
  ].forEach((s) => assert.ok(d.includes(s), 'fehlt: ' + s + '\n' + d));
  assert.ok(!d.includes('Tabelle 2.500') && !d.includes('Flughandbuch') && !d.includes('Faktortabelle'), d);
  // Gegenwind genau auf einem Stützpunkt (10 kt), dazwischen (7 kt: 0,895) und über dem letzten (35 kt)
  const at = (dir, kt) => text(details(render(wxEdsf({ windDir: dir, windKt: kt }), { detailsOpen: true })));
  assert.ok(at(290, 10.4).includes('Gegenwind 10 kt × 0,85 (AFM)'), at(290, 10.4));
  assert.ok(at(290, 7.9).includes('Gegenwind 7 kt × 0,895 (AFM, linear)'));
  assert.ok(at(290, 35).includes('Gegenwind 35 kt × 0,55 (AFM, ab 30 kt)'), at(290, 35));
  // Faktortabelle als Ausschnitt: genau auf 10 kt nur dieser Stützpunkt, 7 kt zwischen 0 und 10 kt, über 30 kt dessen Wert
  const factorGrid = (dir, kt) => afmGrids(details(render(wxEdsf({ windDir: dir, windKt: kt }), { detailsOpen: true })))[1];
  assert.equal(factorGrid(290, 10.4), 'Gegenwind ‖ [10 kt] ‖ [Faktor]: *0,85*');
  assert.equal(factorGrid(290, 7.9), 'Gegenwind ‖ 0 kt | [7 kt] | 10 kt ‖ [Faktor]: ~1 | *0,895* | ~0,85');
  assert.equal(factorGrid(290, 35), 'Gegenwind ‖ [30 kt] ‖ [Faktor]: *0,55*');
});

test('Super Dimona: m-Achse und Wind in der Tabelle (je Tabellenwind ein Ausschnitt), Gras «mind.», Landung «kein AFM-Wert», Zusatz 15-kt-Wert', () => {
  const html = render(wxEdsf(), { aircraft: HK36R, detailsOpen: true });
  const d = text(details(html));
  // 13 kt zwischen 10 und 15 kt: zwei Ausschnitte mit zusammen acht Tabellenzellen (Handrechnung)
  assert.deepEqual(afmGrids(details(html)), [
    'Gegenwind 10 kt ‖ 0 °C | [5,6 °C] | 15 °C ‖ 800 m: 113/190 | ~ | 135/226 ‖ [907 m]: ~ | *124,5232/≈208,99* | ~ ‖ 1.200 m: 125/210 | ~ | 148/248',
    'Gegenwind 15 kt ‖ 0 °C | [5,6 °C] | 15 °C ‖ 800 m: 88/156 | ~ | 105/185 ‖ [907 m]: ~ | *96,9539/≈171,51* | ~ ‖ 1.200 m: 97/172 | ~ | 116/205'
  ]);
  [
    'Start · AFM S. 5-7 ' + AFM_LEGEND,
    COLS_START + 'interpoliert für 13 kt ≈107,98 m ≈186,5 m Gegenwind 13 kt: in der AFM-Tabelle',
    'Gegenwind 13 kt: in der AFM-Tabelle',
    'Gras mind. +20 % der Rollstrecke (≈+21,6 m) 129,58 m 208,1 m',
    'aufgerundet 130 m 209 m',
    'Landung kein AFM-Wert',
    'Über 15 kt Gegenwind gilt der 15-kt-Wert.'
  ].forEach((s) => assert.ok(d.includes(s), 'fehlt: ' + s + '\n' + d));
  assert.ok(!d.includes('Faktortabelle') && !d.includes('nicht angerechnet') && !d.includes('Std ='));
  // über dem grössten Tabellenwind: nur der Ausschnitt für 15 kt, Zeile «interpoliert» (nur in Höhe und Temperatur)
  const h2 = details(render(wxEdsf({ windDir: 290, windKt: 18 }), { aircraft: HK36R, detailsOpen: true }));
  const d2 = text(h2);
  assert.deepEqual(afmGrids(h2), [
    'Gegenwind 15 kt ‖ 0 °C | [5,6 °C] | 15 °C ‖ 800 m: 88/156 | ~ | 105/185 ‖ [907 m]: ~ | *96,9539/≈171,51* | ~ ‖ 1.200 m: 97/172 | ~ | 116/205'
  ]);
  assert.ok(d2.includes('interpoliert 96,9539 m ≈171,51 m Gegenwind 18 kt: in der AFM-Tabelle (Wert für 15 kt)'), d2);
});

test('Zuschlag «mindestens» ohne Aufklappen sichtbar: «Start: Gras mind. +20 % – kann länger sein.», nicht in der Kurzzeile', () => {
  const NOTE = '<div class="perf-finding perf-min">Start: Gras mind. +20&nbsp;% – kann länger sein.</div>';
  let p = parts(wxEdsf(), { aircraft: HK36R });
  const b = block(p.body, '29');
  assert.ok(b.includes(NOTE), b);
  assert.ok(p.body.indexOf(NOTE) < p.body.indexOf('<details'), 'vor dem Rechenweg');
  assert.ok(!has(p.teaser, 'mind') && !p.teaser.includes('perf-min'), 'nicht in der Kurzzeile');
  // windstill: an beiden Pistenblöcken
  p = parts(wxEdsf({ windKt: 0.6 }), { aircraft: HK36R });
  assert.ok(block(p.body, '11').includes(NOTE) && block(p.body, '29').includes(NOTE));
  // Zuschläge ohne «mindestens» (DR400 je Strecke, Arcus aus der Rollstrecke): kein Satz
  [DR400, ARCUS, EV97].forEach((ac) => assert.ok(!parts(wxEdsf(), { aircraft: ac }).body.includes('perf-min'), ac.id));
  // Zuschlag je Strecke mit «mindestens»: gleicher kurzer Satz
  const dr = clone(DR400);
  dr.charts.takeoff.corrections.forEach((c) => { if (c.kind === 'surface') c.minimum = true; });
  const pd = parts(wxEdsf(), { aircraft: dr, detailsOpen: true });
  assert.ok(block(pd.body, '29').includes('<div class="perf-finding perf-min">Start: Gras mind. +15&nbsp;% – kann länger sein.</div>'));
  assert.ok(has(pd.body, 'Gras mind. × 1,15'), text(details(pd.body)));
  // kein Wert (Gegenwind über 40 kt): kein Satz
  assert.ok(!parts(wxEdsf({ windDir: 290, windKt: 45 }), { aircraft: HK36R }).body.includes('perf-min'));
  assert.ok(ui.CSS.includes('.perf-min { color: #fcd34d; }'));
});

test('Eurostar: Faustregel deutlich – Kasten ohne Aufklappen, markierte Zeilen im Rechenweg, Element «Faustregel» in der Kurzzeile', () => {
  const p = parts(wxEdsf(), { aircraft: EV97, detailsOpen: true });
  const box = /<div class="perf-cond perf-rule" role="note">(.*?)<\/div>/.exec(p.body);
  assert.ok(box, p.body);
  assert.equal(text(box[1]).trim(), 'Faustregel UK CAA, nicht aus dem AFM: AFM-Werte nur für Meereshöhe und 15 °C. ' +
    'Zuschlag Start +10 %, Landung +5 % je 1000 ft und je 10 °C über Standard.');
  assert.ok(box[1].startsWith('<b>Faustregel UK CAA, nicht aus dem AFM:</b>'));
  assert.ok(p.body.indexOf('perf-rule') < p.body.indexOf('perf-grid'), 'Kasten vor den Pistenblöcken');
  assert.ok(p.body.indexOf('perf-rule') < p.body.indexOf('<details'), 'Kasten ausserhalb des Rechenwegs');
  const d = details(p.body);
  // Kopf der Regelzeilen ohne Doppelung der Quelle
  assert.equal((d.match(/<tr class="perf-steps-rule-h"><td class="perf-steps-note" colspan="3">Faustregel UK CAA \(nicht AFM\)<\/td><\/tr>/g) || []).length, 2);
  assert.ok(!d.includes('Safety Sense Leaflet'), 'keine Doppelung «UK CAA Safety Sense Leaflet 7, nicht aus dem Handbuch»');
  assert.equal((d.match(/<tr class="perf-steps-rule">/g) || []).length, 4, 'je Phase zwei Regelzeilen');
  [
    'AFM 0 ft / 15 °C 238 m 361 m',
    'Druckhöhe 2.974 ft: × 1,2974 308,7812 m 468,3614 m',
    'Temperatur 5,6 °C, Std ≈9,11 °C: × 1 308,79 m 468,37 m',
    'Gegenwind: nicht angerechnet (kein AFM-Wert)',
    'aufgerundet 309 m 469 m',
    'AFM 0 ft / 15 °C 210 m 530 m',
    'Druckhöhe 2.974 ft: × 1,1487 241,227 m 608,811 m',
    'aufgerundet 242 m 609 m',
    'Immer zur längeren Strecke gerundet. Nicht berücksichtigt: Pistenneigung, Sicherheitszuschlag. Höhe und Temperatur nach Faustregel UK CAA.'
  ].forEach((s) => assert.ok(text(d).includes(s), 'fehlt: ' + s + '\n' + text(d)));
  assert.ok(!text(d).includes('Linear interpoliert'), 'keine Tabellenachsen: ohne Satz zur Interpolation');
  // Kurzzeile: Kopf, Element «Faustregel» (title und Screenreader: «Faustregel UK CAA, nicht aus dem AFM»), Zeile wie bei den
  // anderen Mustern (unverändert)
  assert.equal(p.teaser, '<span class="perf-t-head">Eurostar SLW-Sport · Piste&nbsp;29</span>' +
    '<span class="perf-t-tag perf-t-rule" title="Faustregel UK CAA, nicht aus dem AFM">Faustregel<span class="perf-sr"> UK CAA, nicht aus dem AFM</span></span>' +
    '<span class="perf-t-row">Rollstrecke: <span class="perf-nw">Start <b>309&nbsp;m</b></span> · <span class="perf-nw">Landung <b>242&nbsp;m</b></span></span>');
  // Temperatur über der Standardtemperatur: Faktor angenähert mit «≈»
  const w = text(details(render(wxEdsf({ tempC: 15 }), { aircraft: EV97, detailsOpen: true })));
  assert.ok(w.includes('Temperatur 15,0 °C, Std ≈9,11 °C: × ≈1,0589'), w);
  // Andere Muster ohne Faustregel
  [DR400, HK36R, ARCUS].forEach((ac) => {
    const q = parts(wxEdsf(), { aircraft: ac, detailsOpen: true });
    assert.ok(!q.body.includes('perf-rule') && !has(q.body, 'Faustregel') && !has(q.teaser, 'Faustregel'), ac.id);
  });
});

test('Arcus M: keine Windkorrektur im AFM – «(nicht angerechnet)»; Gras aus der Rollstrecke; Landung «kein AFM-Wert»', () => {
  const html = render(wxEdsf(), { aircraft: ARCUS, detailsOpen: true });
  assert.ok(has(block(html, '29'), 'Piste 29 · Gegenwind 13 kt (nicht angerechnet)'), text(block(html, '29')));
  const d = text(details(html));
  assert.deepEqual(afmGrids(details(html)), [
    ' ‖ 0 °C | [5,6 °C] | 15 °C ‖ 500 m: 225/435 | ~ | 253/490 ‖ [907 m]: ~ | *≈252,34/≈488,49* | ~ ‖ 1.000 m: 245/474 | ~ | 275/533'
  ]);
  [
    'Start · AFM S. 5.2.3 ' + AFM_LEGEND,
    COLS_START + 'interpoliert ≈252,34 m ≈488,49 m',
    'Gegenwind: nicht angerechnet (kein AFM-Wert)',
    'Gras +20 % der Rollstrecke (≈+50,47 m) 302,81 m 538,97 m',
    'aufgerundet 303 m 539 m',
    'Landung kein AFM-Wert',
    'Nicht berücksichtigt: Pistenneigung, Sicherheitszuschlag.'
  ].forEach((s) => assert.ok(d.includes(s), 'fehlt: ' + s + '\n' + d));
  // Lesehilfe ohne Zusatz (kein «Std», kein Tabellenwind, keine Faustregel)
  assert.ok(d.trim().endsWith('Nicht berücksichtigt: Pistenneigung, Sicherheitszuschlag.'), d.slice(-200));
  // Muster mit Windkorrektur: Titel ohne «(nicht angerechnet)»
  [DR400, HK36R].forEach((ac) => assert.ok(has(block(render(wxEdsf(), { aircraft: ac }), '29'), 'Piste 29 · Gegenwind 13 kt Rollstrecke'), ac.id));
});

test('Landung fehlt im AFM: Zeile «–», «Landung: kein AFM-Wert.» gedämpft statt Rechenfehler, Kurzzeile «Landung –» unverändert', () => {
  [HK36R, ARCUS].forEach((ac) => {
    const p = parts(wxEdsf(), { aircraft: ac, detailsOpen: true });
    const b = block(p.body, '29');
    assert.ok(b.includes('<tr><th scope="row">Landung</th><td>–</td><td>–</td><td>760&nbsp;m</td></tr>'), b);
    assert.ok(b.includes('<div class="perf-finding perf-absent">Landung: kein AFM-Wert.</div>'), b);
    assert.ok(!b.includes('perf-nov') && !has(b, 'Rechenfehler'), ac.id);
    assert.ok(p.teaser.includes('<span class="perf-nw" title="Das AFM nennt keine Landestrecke">Landung –<span class="perf-sr"> (Das AFM nennt keine Landestrecke)</span></span>'), p.teaser);
    assert.ok(!has(p.teaser, 'kein Wert'));
    // windstill: beide Pisten, je «–»
    const c = parts(wxEdsf({ windKt: 0.6 }), { aircraft: ac });
    assert.ok(has(c.teaser, 'windstill') && has(c.teaser, 'Landung –'), text(c.teaser));
    assert.ok(has(block(c.body, '11'), 'Landung – – 760 m') && has(block(c.body, '29'), 'Landung – – 760 m'));
  });
  assert.ok(ui.CSS.includes('.perf-absent { color: var(--text-muted); }'));
});

/* ── Gewicht ───────────────────────────────────────────────── */

test('Gewichtsfeld nur beim DR400: «Zwischen 1.000 und 1.100 kg interpoliert (darunter 1.000 kg), Landung mit gleichem Gewicht.»', () => {
  let html = render(wxEdsf());
  const hint = /<div class="perf-mass-hint" id="perf-mass-hint">(.*?)<\/div>/.exec(html);
  assert.ok(hint, html);
  assert.equal(text(hint[1]), 'Zwischen 1.000 und 1.100 kg interpoliert (darunter 1.000 kg), Landung mit gleichem Gewicht.');
  assert.ok(html.includes('<input id="perf-mass-in"'));
  // Muster mit einer Tabelle: kein Feld und kein Satz (das Gewicht steht im Rechenweg unter «Eingaben»)
  [[HK36R, 770], [EV97, 600], [ARCUS, 800]].forEach(([ac, kg]) => {
    html = render(wxEdsf(), { aircraft: ac, detailsOpen: true });
    assert.ok(!html.includes('<input') && !html.includes('perf-mass-one') && !has(html, 'das AFM hat nur diese Starttabelle'), ac.id);
    assert.ok(has(html, 'Eingaben: ' + ui.fmtInt(kg) + ' kg (einzige AFM-Tabelle)'), ac.id);
    // eine Eingabe gilt bei einer Tabelle nicht
    assert.equal(text(render(wxEdsf(), { aircraft: ac, massText: '500' })), text(render(wxEdsf(), { aircraft: ac })), ac.id);
  });
});

test('parseMass und massIncomplete: Tausenderpunkt («1.050») und Apostroph gelten, angefangene Punkte sind «noch am Tippen»', () => {
  const kg = (t) => ui.parseMass(t, DR400).kg;
  [['1050', 1050], ['1.050', 1050], ["1'050", 1050], ['1 050', 1050], ['1.100', 1100], ['550', 550], [' 1.000 ', 1000]].forEach(([t, v]) => {
    assert.equal(kg(t), v, t);
  });
  ['1.05', '1.0500', '10.50', '1,050', '1.050.', '.1050', '1..050', 'abc', '1050kg'].forEach((t) => {
    assert.equal(ui.parseMass(t, DR400).error, ui.TEXT.massNotInt, t);
  });
  // Fehlertexte mit geschütztem Leerzeichen vor «kg» (kein Umbruch zwischen Zahl und Einheit)
  const err = (t) => ui.parseMass(t, DR400).error.replace(/ /g, ' ');
  assert.equal(err('1.101'), '1.101 kg: über dem Höchstgewicht von 1.100 kg – keine Berechnung.');
  assert.equal(err('549'), '549 kg: unplausibel tief (unter 550 kg) – keine Berechnung.');
  assert.ok(ui.parseMass('1.101', DR400).error.includes('1.101 kg'));
  assert.equal(ui.parseMass('', DR400).error, ui.TEXT.massEmpty);
  assert.equal(ui.TEXT.massEmpty, 'Bitte Gewicht in kg eingeben.');
  assert.equal(ui.TEXT.massNotInt, 'Bitte ganze kg eingeben, z. B. 1050.');
  // noch am Tippen: leer, Ziffern unter der Untergrenze, angefangener Tausenderpunkt
  ['', '1', '11', '115', '1.', '1.0', '1.05', "1'"].forEach((t) => assert.equal(ui.massIncomplete(t, DR400), true, t));
  ['1.050', '1050', '1.0500', '1,0', 'x', '1101', '1.101'].forEach((t) => assert.equal(ui.massIncomplete(t, DR400), false, t));
});

test('DR400 mit 1.050 kg: Start und Landung zwischen den Tabellen interpoliert (Eingaben, Rechenweg, Kurzzeile)', () => {
  const p = parts(wxEdsf(), { massText: '1050', detailsOpen: true });
  // Handrechnung: 209/417 und 164/389
  assert.ok(has(block(p.body, '29'), 'Start 209 m 417 m 760 m Landung 164 m 389 m gesamt ab 15 m Höhe 760 m'), text(block(p.body, '29')));
  assert.ok(!has(p.body, 'Abfluggewicht 1.050 kg:'), 'keine Kopfzeile mehr');
  const d = text(details(p.body));
  // je Phase zuerst der Ausschnitt der schwereren, dann der leichteren Tabelle (Kopf = Gewicht), ohne eigene Wertzeile
  assert.deepEqual(afmGrids(details(p.body)), [
    '1.100 kg ‖ Std | [Std+0,1168 °C] | Std+20 °C ‖ 2.500 ft: 250/490 | ~ | 290/570 ‖ [2.974 ft]: ~ | *≈260,67/≈512,29* | ~ ‖ 5.000 ft: 305/605 | ~ | 355/705',
    '1.000 kg ‖ Std | [Std+0,1168 °C] | Std+20 °C ‖ 2.500 ft: 190/370 | ~ | 220/430 ‖ [2.974 ft]: ~ | *≈198,72/≈405,47* | ~ ‖ 5.000 ft: 235/555 | ~ | 275/650',
    DR400_FACTOR_13,
    '1.100 kg ‖ Std | [Std+0,1168 °C] | Std+20 °C ‖ 2.500 ft: 185/440 | ~ | 215/510 ‖ [2.974 ft]: ~ | *≈188,02/≈444,21* | ~ ‖ 5.000 ft: 200/460 | ~ | 235/535',
    '1.000 kg ‖ Std | [Std+0,1168 °C] | Std+20 °C ‖ 2.500 ft: 170/405 | ~ | 200/470 ‖ [2.974 ft]: ~ | *172,0712/≈410,13* | ~ ‖ 5.000 ft: 180/430 | ~ | 210/500',
    DR400_FACTOR_13
  ]);
  [
    'Eingaben: 1.050 kg, Landung 1.050 kg · Druckhöhe 2.974 ft',
    'Start · AFM S. 5.03 · 1.100 und 1.000 kg',
    'Landung · AFM S. 5.08 · 1.100 und 1.000 kg',
    'interpoliert für 1.050 kg ≈229,7 m ≈458,88 m',
    'interpoliert für 1.050 kg ≈180,05 m ≈427,17 m'
  ].forEach((s) => assert.ok(d.includes(s), 'fehlt: ' + s + '\n' + d));
  assert.ok(!d.includes('kg · interpoliert') && !d.includes('kg · Tabellenwert'), 'keine Wertzeile je Gewichtstabelle');
  assert.equal(text(p.teaser).trim(), 'Robin DR400/200R · 1.050 kg · Piste 29 Rollstrecke: Start 209 m · Landung 164 m');
  // unter der leichtesten Tabelle: deren Werte (Handrechnung 900 kg: 181/369 und 157/373)
  const q = parts(wxEdsf(), { massText: '900', detailsOpen: true });
  assert.ok(has(block(q.body, '29'), 'Start 181 m 369 m 760 m Landung 157 m 373 m gesamt ab 15 m Höhe 760 m'), text(block(q.body, '29')));
  assert.ok(text(details(q.body)).includes('Eingaben: 900 kg (Tabelle 1.000 kg), Landung 900 kg (Tabelle 1.000 kg)'), text(details(q.body)));
  assert.ok(text(details(q.body)).includes('Start · AFM S. 5.03 · 1.000 kg'));
  // genau eine Tabelle (1.000 kg)
  const r = parts(wxEdsf(), { massText: '1.000', detailsOpen: true });
  assert.ok(text(details(r.body)).includes('Eingaben: 1.000 kg, Landung 1.000 kg'));
  assert.ok(text(details(r.body)).includes('Landung · AFM S. 5.08 · 1.000 kg'));
  // ungültig: keine Zahlen
  const e = parts(wxEdsf(), { massText: '1.05' });
  assert.equal(e.kind, 'mass-error');
  assertNoResult(e.body, 'Gewicht ungültig');
});

/* ── Fehler und Pistenwahl ─────────────────────────────────── */

test('Fehlertexte kurz: Temperatur über Std + 20 °C (DR400) bzw. über 30 °C, unplausible Messwerte', () => {
  let html = render(wxEdsf({ tempC: 31 }));
  assert.ok(has(html, 'Temperatur 31,0 °C über dem AFM-Bereich (bis 25,4 °C = Std +20 °C) – kein Wert.'), text(html));
  assertNoResult(html, 'DR400 31 °C');
  assert.equal(render(wxEdsf({ tempC: 25.4 })).includes('perf-grid'), true, '25,4 °C rechnet noch');
  [HK36R, ARCUS].forEach((ac) => {
    html = render(wxEdsf({ tempC: 31 }), { aircraft: ac });
    assert.ok(has(html, 'Temperatur 31,0 °C über dem AFM-Bereich (bis 30 °C) – kein Wert.'), ac.id + ': ' + text(html));
  });
  assert.ok(render(wxEdsf({ tempC: 39.9 }), { aircraft: EV97 }).includes('perf-grid'), 'Faustregel ohne Temperaturgrenze');
  html = render(wxEdsf({ qnhHpa: 850 }));
  assert.ok(has(html, 'Messwert unplausibel (QNH 850,0 hPa) – keine Berechnung.'), text(html));
  html = render(wxEdsf({ windDir: 400 }));
  assert.ok(has(html, 'Messwert unplausibel (Windrichtung 400°) – keine Berechnung.'), text(html));
  // über 40 kt Gegenwind: kein Wert, kurzer Satz mit der Grenze des Rechners (nicht «AFM-Bereich»),
  // Blockkopf ohne «(nicht angerechnet)», weil es gar keinen Wert gibt
  html = render(wxEdsf({ windDir: 290, windKt: 45 }));
  assert.ok(has(block(html, '29'), 'Gegenwind 45 kt: über 40 kt – kein Wert.'), text(html));
  assert.ok(!has(block(html, '29'), 'AFM-Bereich'), text(html));
  assert.ok(!has(block(html, '29'), 'nicht angerechnet'), text(html));
  // Arcus M ohne Windregel, 20 kt: Wert vorhanden, Gegenwind «(nicht angerechnet)» bleibt
  html = render(wxEdsf({ windDir: 290, windKt: 20 }), { aircraft: ARCUS });
  assert.ok(has(block(html, '29'), 'Gegenwind 20 kt (nicht angerechnet)'), text(html));
});

test('Pistenwahl: windstill, ohne Richtung, quer – beide Pisten ohne Windkorrektur; Richtung fehlt bei starkem Wind', () => {
  // windstill: Handrechnung DR400 300/590 und 217/511 auf beiden Pisten
  let html = render(wxEdsf({ windKt: 0.6 }), { detailsOpen: true });
  assert.ok(has(html, 'Windstill (unter 1 kt): beide Pisten ohne Wind gerechnet, mit Rückenwind länger.'));
  ['11', '29'].forEach((id) => assert.ok(has(block(html, id), 'Start 300 m 590 m 760 m Landung 217 m 511 m gesamt ab 15 m Höhe 760 m'), id));
  ['11', '29'].forEach((id) => assert.ok(has(block(html, id), 'Piste ' + id + ' · ohne Windkorrektur'), id));
  assert.ok(has(html, 'Pisten 11 und 29 · windstill'), 'eine Tabelle für beide Pisten');
  html = render(wxEdsf({ windDir: null, windKt: 2.5 }), { detailsOpen: true });
  assert.ok(has(html, 'Ohne Windrichtung: beide Pisten ohne Wind gerechnet, mit Rückenwind länger.') && block(html, '11') && block(html, '29'));
  assert.ok(has(html, 'Pisten 11 und 29 · ohne Windrichtung'));
  html = render(wxEdsf({ windDir: 200, windKt: 12 }), { detailsOpen: true });
  assert.ok(has(html, 'Wind quer: beide Pisten ohne Wind gerechnet, mit Rückenwind länger.') && block(html, '11') && block(html, '29'));
  assert.ok(has(html, 'Pisten 11 und 29 · Wind quer'));
  html = render(wxEdsf({ windDir: null, windKt: 6 }));
  assert.ok(has(html, 'Windrichtung fehlt (über 3 kt) – keine Berechnung.'));
  assertNoResult(html, 'Richtung fehlt');
});

test('Zustände ohne Wert: Laden, Datenfehler (Schema 3 nur mit gültigen Daten), alte Messwerte; Text, Unterzeile, Pflichthinweis', () => {
  let html = render(wxEdsf(), { dataState: 'loading', aircraft: null, selectedId: 'ev97' });
  assert.ok(has(html, ui.TEXT.loading) && has(html, 'D-MZWH') && !has(html, 'max.'), text(html));
  assertNoResult(html, 'Laden');
  html = render(wxEdsf(), { dataState: 'error', aircraft: null });
  assert.ok(has(html, 'Flugzeug- oder Platzdaten fehlen – keine Berechnung.'));
  // kaputte Schema-3-Daten (Faustregel ohne Temperaturregel): Datenfehler statt Zahlen
  const bad = clone(EV97);
  bad.charts.takeoff.corrections = bad.charts.takeoff.corrections.filter((c) => c.kind !== 'temperatureRule');
  html = render(wxEdsf(), { aircraft: bad });
  assert.ok(has(html, ui.TEXT.dataError), text(html));
  assertNoResult(html, 'kaputte Daten');
  // Landung «absent» beim Start ist nicht erlaubt
  const bad2 = clone(HK36R);
  bad2.charts.takeoff = { absent: true, reasonDe: 'x' };
  assert.ok(has(render(wxEdsf(), { aircraft: bad2 }), ui.TEXT.dataError));
  html = render(wxEdsf({ time: NOW - 50 * MIN }));
  assert.ok(has(html, 'Messwerte veraltet (10:55, vor 50 min) – keine Berechnung.'), text(html));
  assert.ok(has(html, 'D-ESIA · max. 1.100 kg'));
  assertNoResult(html, 'veraltet');
  html = render(wxEdsf({ time: NOW + 10 * MIN }));
  assert.ok(has(html, 'Messzeit in der Zukunft (11:55) – keine Berechnung.'), text(html));
});

/* ── Formate, Version, Code ────────────────────────────────── */

test('Formate wie die EDSF-Seite: Tausenderpunkt, Dezimalkomma, echtes Minus; Faktoren der Faustregel exakt oder «≈»', () => {
  assert.equal(ui.fmtInt(2885), '2.885');
  assert.equal(ui.fmtInt(1234567), '1.234.567');
  assert.equal(ui.fmtInt(-1500), '−1.500');
  assert.equal(ui.fmtInt(-0.4), '0');
  assert.equal(ui.fmtDec(1010, 1), '1.010,0');
  assert.equal(ui.fmtExact(1234.5), '1.234,5');
  assert.equal(ui.fmtExact(2 / 3), '≈0,67');
  // Grenze für Gleitkommareste 1e-10 (VERSION 11, vorher 1e-7): echte Nachkommastellen ab der achten zählen, Rechenreste nicht.
  // 8e-10 ist der kleinste echte Abstand in den DR400-Gewichtszeilen (Vollsuche); 1,5e-10 und 3e-11 legen die Grenze eng fest.
  assert.deepEqual([ui.fmtExact(380.84800008), ui.fmtExact(380.848 + 2e-9), ui.fmtExact(380.848 + 8e-10), ui.fmtExact(380.848 + 1.5e-10),
    ui.fmtExact(380.848 + 3e-11), ui.fmtExact(0.1 + 0.2), ui.fmtExact(1234.5678 - 4e-11)],
    ['≈380,85', '≈380,85', '≈380,85', '≈380,85', '380,848', '0,3', '1.234,5678']);
  assert.equal(ui.fmtUp2(236.8211), '236,83');
  assert.equal(ui.fmtFactorExact(1.2974), '1,2974');
  assert.equal(ui.fmtFactorExact(1.1088258), '≈1,1088');
  assert.equal(ui.fmtFactorExact(1), '1');
  // QNH ohne Tausendertrenner
  assert.ok(has(render(wxEdsf()), 'QNH 1010,0 hPa'));
});

/* ── Tabellenausschnitt im Rechenweg (VERSION 10, Variante A vom 21.11.2026) ── */

test('Tabellenausschnitt: Beispiel des Benutzers – Dimona 822 m, 4,3 °C, 6 kt Gegenwind', () => {
  // QNH 1020,2 → 2.696 ft = 822 m; Wind 6,5 kt genau aus 290° auf Piste 29 → 6 kt
  const h = details(render(wxEdsf({ qnhHpa: 1020.2, tempC: 4.3, windDir: 290, windKt: 6.5 }), { aircraft: HK36R, detailsOpen: true }));
  const d = text(h);
  assert.ok(d.includes('Druckhöhe 2.696 ft = 822 m') && d.includes('Gegenwind 6,50 kt → 6 kt'), d);
  assert.deepEqual(afmGrids(h), [
    'Gegenwind 5 kt ‖ 0 °C | [4,3 °C] | 15 °C ‖ 800 m: 142/229 | ~ | 168/269 ‖ [822 m]: ~ | *150,2391/≈241,74* | ~ ‖ 1.200 m: 156/251 | ~ | 183/295',
    'Gegenwind 10 kt ‖ 0 °C | [4,3 °C] | 15 °C ‖ 800 m: 113/190 | ~ | 135/226 ‖ [822 m]: ~ | *≈119,98/≈201,45* | ~ ‖ 1.200 m: 125/210 | ~ | 148/248'
  ]);
  assert.ok(d.includes('interpoliert für 6 kt ≈144,19 m ≈233,68 m Gegenwind 6 kt: in der AFM-Tabelle'), d);
  // Reihenfolge: Kopf der Phase, Legende, Ausschnitte, Wertzeile
  const i = ['Start <span', ui.TEXT.calcAfm, '<tr class="perf-steps-afm">', 'interpoliert für 6'].map((s) => h.indexOf(s));
  assert.ok(i[0] >= 0 && i[0] < i[1] && i[1] < i[2] && i[2] < i[3], i.join(' '));
  assert.equal(ui.TEXT.calcAfm, 'oben Rollstrecke, unten über 15&nbsp;m, blau die Eingabe oder der abgelesene Wert');
});

test('Tabellenausschnitt: Spalte oder Zelle direkt abgelesen, Temperatur unter der Tabelle, Faustregel ohne Ausschnitt', () => {
  // Arcus M bei 880 m und genau 15 °C: nur die Spalte 15 °C (blau), die Zeilen interpoliert
  let h = details(render(wxEdsf({ qnhHpa: 1013.25, tempC: 15, windKt: 0.5 }), { aircraft: ARCUS, detailsOpen: true }));
  assert.deepEqual(afmGrids(h), [' ‖ [15 °C] ‖ 500 m: ~253/490 ‖ [880 m]: *269,72/522,68* ‖ 1.000 m: ~275/533']);
  assert.ok(text(h).includes('interpoliert 269,72 m 522,68 m'), text(h));
  // genau 1.000 m und 15 °C: eine Zelle, Wertzeile «Tabellenwert»
  h = details(render(wxEdsf({ qnhHpa: 998.9, tempC: 15, windKt: 0.5 }), { aircraft: ARCUS, detailsOpen: true }));
  assert.ok(text(h).includes('Druckhöhe 3.280 ft = 1.000 m'), text(h));
  assert.deepEqual(afmGrids(h), [' ‖ [15 °C] ‖ [1.000 m]: *275/533*']);
  assert.ok(text(h).includes('Tabellenwert 275 m 533 m'), text(h));
  // ganze Temperatur zwischen zwei Spalten: Eingabe mit einer Nachkommastelle wie in den Eingaben («5,0 °C»)
  h = details(render(wxEdsf({ tempC: 5 }), { aircraft: ARCUS, detailsOpen: true }));
  assert.ok(text(h).includes('· 5,0 °C ·'), text(h));
  assert.deepEqual(afmGrids(h), [' ‖ 0 °C | [5,0 °C] | 15 °C ‖ 500 m: 225/435 | ~ | 253/490 ‖ [907 m]: ~ | *251,156/≈486,16* | ~ ‖ 1.000 m: 245/474 | ~ | 275/533']);
  // Dimona bei −5 °C (Tabelle ab 0 °C): Spalte 0 °C abgelesen, je Tabellenwind ein Ausschnitt
  h = details(render(wxEdsf({ tempC: -5 }), { aircraft: HK36R, detailsOpen: true }));
  assert.deepEqual(afmGrids(h), [
    'Gegenwind 10 kt ‖ [0 °C] ‖ 800 m: ~113/190 ‖ [907 m]: *116,21/195,35* ‖ 1.200 m: ~125/210',
    'Gegenwind 15 kt ‖ [0 °C] ‖ 800 m: ~88/156 ‖ [907 m]: *90,4075/160,28* ‖ 1.200 m: ~97/172'
  ]);
  assert.ok(text(h).includes('interpoliert für 13 kt 100,7285 m 174,308 m'), text(h));
  // Faustregel-Punkt (Eurostar): kein Ausschnitt, keine Legende
  h = details(render(wxEdsf(), { aircraft: EV97, detailsOpen: true }));
  assert.deepEqual(afmGrids(h), []);
  assert.ok(!h.includes(ui.TEXT.calcAfm) && !h.includes('perf-afm'), 'Punkt-Tabelle ohne Ausschnitt');
});

// Achsenwert aus einer Beschriftung: «2.500 ft» → 2500, «−15 °C» → −15, «Std» → 0, «Std+0,1168 °C» → 0,1168, «Gegenwind 10 kt» → 10
function afmNum(label) {
  const s = label.replace(/^\[|\]$/g, '').replace(/^Gegenwind /, '');
  if (s === 'Std') return 0;
  const m = /^(?:Std)?([+−]?)(\d{1,3}(?:\.\d{3})*(?:,\d+)?) (?:ft|m|°C|kt|kg)$/.exec(s);
  assert.ok(m, 'Beschriftung «' + label + '»');
  return (m[1] === '−' ? -1 : 1) * Number(m[2].replace(/\./g, '').replace(',', '.'));
}

test('Tabellenausschnitt: jede Zelle gleich der AFM-Tabelle, Grenzen benachbart, Schnittpunkt nachgerechnet (alle Muster, viele Lagen)', () => {
  const WX = [{}, { tempC: -5 }, { tempC: 0 }, { tempC: 15 }, { tempC: 24 }, { qnhHpa: 1035 }, { qnhHpa: 985 }, { windKt: 0.5 },
    { windDir: 290, windKt: 18 }, { windDir: 290, windKt: 6.5 }, { windDir: 110, windKt: 9 }, { windDir: 290, windKt: 10.2 }];
  const fx = ui.fmtExact;
  let grids = 0, cells = 0, xs = 0, factors = 0;
  [[DR400, ['', '1050', '900', '1000']], [HK36R, ['']], [ARCUS, ['']]].forEach(([ac, masses]) => {
    masses.forEach((massText) => WX.forEach((over) => {
      const p = parts(wxEdsf(over), { aircraft: ac, detailsOpen: true, massText });
      if (p.kind !== 'result') return;
      const label = ac.id + ' ' + JSON.stringify(over) + ' ' + massText;
      const h = details(p.body);
      // je Phase ihre Ausschnitte (geteilt am Kopf der Phase; die Ausschnitte haben eigene tbody); Tabelle nach dem
      // Gewicht im Kopf, sonst die Haupttabelle
      h.split('<tbody><tr class="perf-steps-ph">').slice(1).forEach((tb) => {
        const ph = /^<th colspan="3" scope="rowgroup">(Start|Landung)/.exec(tb);
        assert.ok(ph, label);
        const ch = ac.charts[ph[1] === 'Start' ? 'takeoff' : 'landing'];
        const gs = afmGrids(tb);
        if (ch.absent) { assert.equal(gs.length, 0); return; }
        assert.ok(gs.length >= 1 && has(tb, ph[1] === 'Start' ? AFM_LEGEND : AFM_LEGEND_LDG), label + ' Legende');
        // eine Gewichtstabelle (unter der leichtesten, genau auf einer): ihr Gewicht steht nur im Kopf der Phase
        const src = /<span class="perf-steps-src">([^<]*)<\/span>/.exec(tb)[1];
        const one = /· ([\d.]+)&nbsp;kg$/.exec(src);
        const headKg = one ? afmNum(one[1] + ' kg') : undefined;
        gs.forEach((g) => {
          const parts_ = g.split(' ‖ ');
          // Gegenwind-Faktortabelle (E4): Stützpunkte aus den Daten benachbart, Werte gleich, Faktor nachgerechnet und wie im
          // AFM-Wert verwendet auf drei Dezimalen aufgerundet; genau auf einem Stützpunkt bzw. über dem letzten nur dieser
          if (parts_[0] === 'Gegenwind') {
            factors++;
            const hw = ch.corrections.find((c) => c.kind === 'headwind' && c.type === 'factorTable');
            assert.ok(hw && parts_.length === 3 && parts_[2].startsWith('[Faktor]: '), label + ' Faktortabelle ' + g);
            const kts = hw.points.map((pt) => pt[0]);
            const fcols = parts_[1].split(' | '), fcells = parts_[2].slice('[Faktor]: '.length).split(' | ');
            if (fcols.length === 1) {
              const pt = hw.points.find((q) => q[0] === afmNum(fcols[0]));
              assert.ok(/^\[/.test(fcols[0]) && pt, label + ' Stützpunkt ' + fcols[0]);
              assert.deepEqual(fcells, ['*' + fx(pt[1]) + '*'], label + ' Faktor');
            } else {
              const [k0, k, k1] = fcols.map(afmNum), j = kts.indexOf(k0);
              assert.ok(fcols.length === 3 && /^\[/.test(fcols[1]) && j >= 0 && kts[j + 1] === k1 && k0 < k && k < k1, label + ' Grenzen ' + fcols);
              const raw = hw.points[j][1] + (k - k0) * (hw.points[j + 1][1] - hw.points[j][1]) / (k1 - k0);
              assert.deepEqual(fcells, ['~' + fx(hw.points[j][1]), '*' + fx(Math.ceil(raw * 1000 - 1e-9) / 1000) + '*', '~' + fx(hw.points[j + 1][1])], label + ' Faktoren');
            }
            return;
          }
          grids++;
          const caps = parts_[0].split(' · ').filter(Boolean);
          const capKg = caps.filter((c) => / kg$/.test(c)).map(afmNum)[0];
          const kg = capKg !== undefined ? capKg : headKg;
          const lw = (ch.lowerWeights || []).find((w) => w.mass.kg === kg);
          const table = lw ? lw.table : ch.table;
          const extra = caps.filter((c) => / kt$/.test(c)).map(afmNum);
          assert.equal(extra.length, table.axes.length - 2, label + ' Kopf je weitere Achse');
          const cols = parts_[1].split(' | ');
          const rows = parts_.slice(2).map((r) => { const k = r.indexOf(': '); return { label: r.slice(0, k), cells: r.slice(k + 2).split(' | ') }; });
          // Linien: entweder ein Tabellenwert (blau) oder untere Grenze, Eingabe (blau), obere Grenze – benachbart
          const lineOk = (ls, ax) => {
            const vs = ls.map((l) => (/^\[/.test(l) ? null : afmNum(l)));
            if (ls.length === 1) { assert.ok(/^\[/.test(ls[0]) && ax.values.includes(afmNum(ls[0])), label + ' ' + ls); return; }
            assert.equal(ls.length, 3, label);
            assert.ok(/^\[/.test(ls[1]) && vs[0] !== null && vs[2] !== null, label + ' ' + ls);
            const j = ax.values.indexOf(vs[0]);
            assert.ok(j >= 0 && ax.values[j + 1] === vs[2], label + ' benachbart ' + ls);
            const inp = afmNum(ls[1]);
            assert.ok(inp > vs[0] && inp < vs[2], label + ' Eingabe dazwischen ' + ls);
          };
          lineOk(rows.map((r) => r.label), table.axes[0]);
          lineOk(cols, table.axes[1]);
          const cellAt = (rv, cv) => {
            let node = table.cells;
            [rv, cv].concat(extra).forEach((v, k) => { const j = table.axes[k].values.indexOf(v); assert.ok(j >= 0, label + ' Achsenwert ' + v); node = node[j]; });
            return node;
          };
          rows.forEach((r) => r.cells.forEach((c, ci) => {
            const rIn = /^\[/.test(r.label), cIn = /^\[/.test(cols[ci]);
            if (rIn && cIn) { assert.ok(/^\*[^*]+\*$/.test(c), label + ' Schnittpunkt ' + c); return; }
            if ((rows.length === 3 && rIn) || (cols.length === 3 && cIn)) { assert.equal(c, '~', label + ' leer auf der Eingabe'); return; }
            const v = cellAt(afmNum(r.label), afmNum(cols[ci]));
            assert.equal(c, (rIn || cIn ? '~' : '') + fx(v[0]) + '/' + fx(v[1]), label + ' Zelle ' + r.label + ' / ' + cols[ci]);
            cells++;
          }));
          // Schnittpunkt bei Interpolation in beiden Achsen aus den Grenzen und der Eingabe nachgerechnet (Spalten zuerst)
          if (rows.length === 3 && cols.length === 3 && !/≈/.test(rows[1].label + cols[1])) {
            const [r0, r1, r2] = rows.map((r) => r.label), [c0, c1, c2] = cols;
            const lerp = (a, b, x, x0, x1) => a + (x - x0) * (b - a) / (x1 - x0);
            const inRow = (rl, n) => lerp(cellAt(afmNum(rl), afmNum(c0))[n], cellAt(afmNum(rl), afmNum(c2))[n], afmNum(c1), afmNum(c0), afmNum(c2));
            const x = [0, 1].map((n) => lerp(inRow(r0, n), inRow(r2, n), afmNum(r1), afmNum(r0), afmNum(r2)));
            assert.equal(rows[1].cells[1], '*' + fx(x[0]) + '/' + fx(x[1]) + '*', label + ' Schnittpunkt nachgerechnet');
            xs++;
          }
        });
      });
    }));
  });
  assert.ok(grids >= 60 && cells >= 200 && xs >= 30 && factors >= 20, [grids, cells, xs, factors].join(' '));
});

test('Gewichtszeile: Wert mit acht Nachkommastellen mit «≈» (DR400 1.075 kg, QNH 984,2, −15,1 °C, Landung)', () => {
  // Exakt nachgerechnet (Brüche, nur aus den Flugzeugdaten): 3.688 ft, Std 3,1984 °C, Abweichung −18,2984 °C; über 15 m
  // mit 1.100 kg 387,86035008, mit 1.000 kg 359,81095008, mit 1.075 kg 380,84800008 m (bis VERSION 10 «380,848»)
  const h = details(render(wxEdsf({ qnhHpa: 984.2, tempC: -15.1 }), { massText: '1075', detailsOpen: true }));
  const d = text(h);
  assert.ok(d.includes('Druckhöhe 3.688 ft = 1.125 m') && d.includes('auf 3.688 ft 3,1984 °C. Die gemessenen −15,1 °C liegen 18,2984 °C darunter.'), d);
  const landing = d.slice(d.indexOf('Landung · AFM'));
  assert.ok(landing.includes('interpoliert für 1.075 kg ≈163,28 m ≈380,85 m'), landing);
  assert.ok(!d.includes('380,848'), 'nicht als exakt');
  // Schnittpunkte der zwei Landetabellen: 167,08115008 / 387,86035008 und 151,879 / 359,81095008
  assert.deepEqual(afmGrids(h).filter((g) => /^1\.[01]00 kg/.test(g)).slice(2).map((g) => /\*([^*]+)\*/.exec(g)[1]), ['≈167,08/≈387,86', '151,879/≈359,81']);
});

test('Tabellenausschnitt: Abweichung genau 0 (Std) wird abgelesen, nicht zwischen «Std» und «Std+20» interpoliert', () => {
  // DR400 bei QNH 955,5 (4.500 ft) und 0,6 °C: Std auf 4.500 ft ist 0,6 °C; T − Std wäre ohne Rundung 3,3e-16 bzw. −4,4e-16
  const h = details(render(wxEdsf({ qnhHpa: 955.5, tempC: 0.6 }), { detailsOpen: true }));
  assert.ok(text(h).includes('Std = Standardtemperatur laut AFM: 7 °C auf 2.500 ft, −1 °C auf 5.000 ft, auf 4.500 ft 0,6 °C. ' +
    'Die gemessenen 0,6 °C entsprechen genau Std.'), text(h));
  // Std-Spalte direkt: 250 + 2000/2500 · (305 − 250) = 294, 490 + 0,8 · (605 − 490) = 582
  assert.equal(afmGrids(h)[0], ' ‖ [Std] ‖ 2.500 ft: ~250/490 ‖ [4.500 ft]: *294/582* ‖ 5.000 ft: ~305/605');
  const lk = core.compute(DR400, AF, { tempC: 0.6, qnhHpa: 955.5, windDirTrue: 269, windKt: 26 / 1.852, runwayWet: false }).lookups.takeoff;
  const dev = lk.axes.find((a) => a.quantity === 'temperatureDeviation');
  assert.ok(dev && dev.input === 0 && !Object.is(dev.input, -0) && dev.interpolated === false, JSON.stringify(dev));
});

test('Std-Erklärzeile (Variante C vom 21.11.2026): darüber, darunter, genau Std, genau auf einer Höhenzeile; je Phase vor dem Ausschnitt', () => {
  const line = (over) => {
    const h = details(render(wxEdsf(over), { detailsOpen: true }));
    const m = h.match(/<tr><td class="perf-steps-note" colspan="3">(Std = [^<]*)<\/td><\/tr>/g) || [];
    return { h, lines: m.map((x) => text(x).trim()) };
  };
  // Live-Beispiel des Benutzers: QNH 1018,98 → 2.729 ft; Std 7 − 8 · 229 / 2500 = 6,2672 °C; 4,3 °C liegen 1,9672 °C darunter
  // (gleiche Zahl wie im Spaltenkopf «Std−1,9672 °C»)
  const at = line({ qnhHpa: 1018.98, tempC: 4.3 });
  assert.ok(text(at.h).includes('Druckhöhe 2.729 ft'), text(at.h));
  const expect = 'Std = Standardtemperatur laut AFM: 7 °C auf 2.500 ft, −1 °C auf 5.000 ft, auf 2.729 ft 6,2672 °C. ' +
    'Die gemessenen 4,3 °C liegen 1,9672 °C darunter.';
  assert.deepEqual(at.lines, [expect, expect], 'Start und Landung');
  assert.ok(text(at.h).includes(expect + ' ' + AFM_LEGEND), 'direkt vor der Legende und dem Ausschnitt');
  assert.ok(afmGrids(at.h)[0].startsWith(' ‖ Std−20 °C | [Std−1,9672 °C] | Std ‖ 2.500 ft: '), 'gleiche Zahl im Spaltenkopf: ' + afmGrids(at.h)[0]);
  // genau auf der Höhenzeile 2.500 ft (QNH 1027,43): nur deren Std, Ausschnitt mit einer Zeile
  let r = line({ qnhHpa: 1027.43, tempC: 3.2 });
  assert.ok(text(r.h).includes('Druckhöhe 2.500 ft'), text(r.h));
  assert.deepEqual(r.lines, Array(2).fill('Std = Standardtemperatur laut AFM: 7 °C auf 2.500 ft. Die gemessenen 3,2 °C liegen 3,8 °C darunter.'));
  assert.equal(afmGrids(r.h)[0], ' ‖ Std−20 °C | [Std−3,8 °C] | Std ‖ [2.500 ft]: ~215/420 | *243,35/476,7* | ~250/490');
  // knapp über Std (QNH 1027,4 → 2.501 ft; Std 7 − 8 · 1 / 2500 = 6,9968 °C): auch 0,0032 °C ist eine Abweichung, und die
  // gemessene Temperatur steht wie in den Eingaben mit einer Nachkommastelle («7,0 °C», nicht «7 °C»)
  r = line({ qnhHpa: 1027.4, tempC: 7 });
  assert.ok(text(r.h).includes('Druckhöhe 2.501 ft'), text(r.h));
  assert.deepEqual(r.lines, Array(2).fill('Std = Standardtemperatur laut AFM: 7 °C auf 2.500 ft, −1 °C auf 5.000 ft, auf 2.501 ft 6,9968 °C. ' +
    'Die gemessenen 7,0 °C liegen 0,0032 °C darüber.'));
  // Muster ohne Std (Dimona, Arcus, Eurostar): keine solche Zeile
  [HK36R, ARCUS, EV97].forEach((ac) => assert.ok(!details(render(wxEdsf(), { aircraft: ac, detailsOpen: true })).includes('Std = Standardtemperatur'), ac.id));
});

test('Tabellenausschnitt: Daten – Zeilen Druckhöhe, Spalten Temperatur bzw. Abweichung, in jeder Tabelle jedes Musters', () => {
  // der Ausschnitt nimmt Achse 0 als Zeilen und Achse 1 als Spalten; weitere Achsen (Gegenwind) je Ausschnitt
  let n = 0;
  LIST.forEach((it) => {
    const ac = readJson('perf/aircraft/' + it.file);
    core.PHASES.forEach((ph) => {
      const ch = ac.charts[ph];
      if (!ch || ch.absent) return;
      [ch.table].concat((ch.lowerWeights || []).map((w) => w.table)).forEach((t) => {
        if (t.type === 'point') return;
        assert.equal(t.axes[0].quantity, 'pressureAltitude', ac.id + ' ' + ph);
        assert.ok(['temperature', 'temperatureDeviation'].includes(t.axes[1].quantity), ac.id + ' ' + ph);
        t.axes.slice(2).forEach((a) => assert.equal(a.quantity, 'headwind', ac.id + ' ' + ph));
        n++;
      });
    });
  });
  assert.ok(n >= 6, n + ' Tabellen');
});

test('Tabellenausschnitt: CSS – eigene Klassen (keine Doppelung mit dem Kartenraster .perf-grid), Blau der Seite, fetter Schnittpunkt', () => {
  const css = ui.CSS;
  assert.equal((css.match(/\.perf-grid \{/g) || []).length, 1, '.perf-grid nur für das Kartenraster');
  [
    '.perf-steps tr.perf-steps-afm > td { padding: 2px 0 6px; text-align: left; white-space: normal; }',
    '.perf-afm { border-collapse: collapse; font-size: 0.74rem; font-variant-numeric: tabular-nums; }',
    '.perf-steps .perf-afm th:first-child { padding-left: 4px; text-align: left; }',
    '.perf-steps .perf-afm tbody th { color: var(--text-muted); }',
    '.perf-steps .perf-afm .perf-afm-in { color: #38bdf8; background: rgba(56, 189, 248, 0.12); }',
    // Schnittpunkt heller (Kontrast 5,2 : 1 statt 4,0 : 1), in blauen Zellen auch die zweite Zeile voll deckend
    '.perf-steps .perf-afm td.perf-afm-x { color: #7dd3fc; background: rgba(56, 189, 248, 0.26); font-weight: 700; }',
    '.perf-afm-2 { display: block; opacity: 0.75; }',
    '.perf-steps .perf-afm .perf-afm-in .perf-afm-2, .perf-steps .perf-afm td.perf-afm-x .perf-afm-2 { opacity: 1; }'
  ].forEach((s) => assert.ok(css.includes(s), 'CSS fehlt: ' + s));
  // die Regeln des Ausschnitts stehen nach denen der Schritt-Tabelle (gleiche Spezifität: die spätere gilt)
  assert.ok(css.indexOf('.perf-steps .perf-afm th, .perf-steps .perf-afm td {') > css.indexOf('.perf-steps td { color: var(--text); white-space: nowrap; }'));
  assert.ok(css.includes('.perf-steps .perf-afm thead th {') && !css.includes('.perf-steps thead th {'), 'ein Tabellenkopf nur noch im Ausschnitt');
});

test('Version: perf.js, perf-ui.js und index.html stimmen überein (VERSION 14); Kern als PerfCore', () => {
  assert.equal(ui.VERSION, 14);
  assert.equal(core.VERSION, ui.VERSION);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const m1 = html.match(/<script defer src="perf\/perf\.js\?v=(\d+)"><\/script>/);
  const m2 = html.match(/<script defer src="perf\/perf-ui\.js\?v=(\d+)"><\/script>/);
  assert.ok(m1 && m2);
  assert.equal(Number(m1[1]), core.VERSION);
  assert.equal(Number(m2[1]), ui.VERSION);
  // Browser: die Anzeige nimmt window.PerfCore, sonst window.LszkPerfCore
  const src = fs.readFileSync(path.join(ROOT, 'perf', 'perf-ui.js'), 'utf8');
  assert.ok(src.includes("var core = isNode ? require('./perf.js') : (root && (root.PerfCore || root.LszkPerfCore));"));
  // Versionsprüfung: ungleicher Kern ergibt «Rechenfehler», keine Zahlen
  const v = core.VERSION;
  try {
    core.VERSION = v + 1;
    const h = render(wxEdsf());
    assert.ok(has(h, 'Rechenfehler – keine Berechnung.'));
    assertNoResult(h, 'Version');
  } finally {
    core.VERSION = v;
  }
});

test('Browsercode ohne ?., ?? und Lookbehind, ohne BOM; keine LSZK-Reste in der Anzeige', () => {
  ['perf/perf.js', 'perf/perf-ui.js'].forEach((rel) => {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!src.includes('?.'), rel + ': ?.');
    assert.ok(!src.includes('??'), rel + ': ??');
    assert.ok(!src.includes('(?<'), rel + ': Lookbehind');
    assert.ok(!(src.charCodeAt(0) === 0xfeff), rel + ': BOM');
  });
  const src = fs.readFileSync(path.join(ROOT, 'perf', 'perf-ui.js'), 'utf8');
  ['fgzo', 'FGZO', 'LSZK_WX', 'LszkPerf ', 'lszk-perf', 'MeteoSchweiz', 'Speck', 'Europe/Zurich', 'data/fgzo_status.json'].forEach((w) => {
    assert.ok(!src.includes(w), 'enthält ' + w);
  });
  assert.ok(src.includes("var STORE_KEY = 'edsf-perf-aircraft';") && src.includes("var OPEN_KEY = 'edsf-perf-open';"));
});

test('CSS und HTML: nur Klassen und IDs mit Präfix perf-; Faustregel rot/gelb, Pflichthinweis rot und fett', () => {
  const selectors = ui.CSS.replace(/\{[^}]*\}/g, ' ').replace(/@media[^{]*\{/g, ' ');
  const names = selectors.match(/[.#][a-zA-Z][\w-]*/g) || [];
  assert.ok(names.length > 10);
  names.forEach((n) => assert.ok(n.slice(1).startsWith('perf-'), 'CSS ' + n));
  [DR400, HK36R, EV97, ARCUS].forEach((ac) => {
    const html = render(wxEdsf({ rainMmH: 1 }), { aircraft: ac, detailsOpen: true, massText: ac === DR400 ? '1050' : undefined });
    (html.match(/class="[^"]*"/g) || []).forEach((c) => c.slice(7, -1).split(/\s+/).forEach((k) => assert.ok(k.startsWith('perf-'), 'Klasse ' + k)));
    (html.match(/ id="[^"]*"/g) || []).forEach((i) => assert.ok(i.slice(5, -1).startsWith('perf-'), 'ID ' + i));
  });
  assert.ok(ui.CSS.includes('.perf-cond.perf-rule { color: #fcd34d; background: rgba(239, 68, 68, 0.12); border-left: 3px solid #ef4444;'));
  assert.ok(ui.CSS.includes('.perf-cond.perf-rule b { color: #f87171; font-weight: 700; }'));
  assert.ok(ui.CSS.includes('.perf-foot { font-size: 0.78rem; color: #f87171; font-weight: 700;'));
});

test('Durchlauf: nie NaN, undefined, null oder Infinity im HTML, nie eine Ausnahme', () => {
  [DR400, HK36R, EV97, ARCUS].forEach((ac) => [null, 0, 110, 200, 290].forEach((dir) => [0, 0.6, 2, 8.7, 22, 45].forEach((kt) =>
    [-30, 0, 10.8, 25.1, 39.9].forEach((t) => [[null, undefined], [0, '1050'], [1, '900']].forEach(([rain, mt]) => {
      const p = parts(wxEdsf({ windDir: dir, windKt: kt, gustKt: kt ? kt * 1.5 : null, tempC: t, rainMmH: rain }),
        { aircraft: ac, detailsOpen: true, massText: mt });
      assertClean(p.sel + p.mass + p.body + p.teaser, ac.id + ' ' + dir + '/' + kt + '/' + t + '/' + rain);
    })))));
});

/* ── Browserteil boot() mit nachgebautem window/document (wie die LSZK-Tests) ── */

// Nachgebautes Element: innerHTML mit Schreibzähler; <details class="perf-details"> und <select id="perf-ac"> werden zu
// Objekten (open bzw. value); jedes Schreiben mit <input id="perf-mass-in"> legt ein neues, leeres Feld an.
function fakeEl(env, id, style) {
  return {
    id, html: '', style: Object.assign({}, style), listeners: {}, children: [], details: null, select: null, input: null, err: null, open: false,
    get innerHTML() { return this.children.length ? this.children.map((c) => c.innerHTML).join('') : this.html; },
    set innerHTML(v) {
      this.html = String(v);
      env.writes++;
      env.writesBy[this.id] = (env.writesBy[this.id] || 0) + 1;
      this.details = this.html.includes('<details class="perf-details"') ? { open: this.html.includes('<details class="perf-details" open>') } : null;
      const s = /<select id="perf-ac"[^>]*>(.*?)<\/select>/.exec(this.html);
      this.select = null;
      if (s) {
        const opts = [...s[1].matchAll(/<option value="([^"]*)"( selected)?>/g)];
        const pick = opts.find((o) => o[2]) || opts[0];
        this.select = { id: 'perf-ac', value: pick ? pick[1] : '' };
      }
      this.input = /<input id="perf-mass-in"[^>]*>/.test(this.html) ? fakeInput(env) : null;
      this.err = this.html.includes('<div class="perf-mass-err" id="perf-mass-err" role="alert"></div>') ? { textContent: '' } : null;
    },
    querySelector(q) {
      if (q === 'details.perf-details') return this.details;
      if (q === 'select') return this.select;
      if (q === 'input') return this.input;
      if (q === '.perf-mass-err') return this.err;
      return null;
    },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    appendChild(c) { this.children.push(c); if (c.id) env.nodes[c.id] = c; return c; },
    getAttribute: (n) => (n === 'data-airfield' ? 'edsf' : null)
  };
}
function fakeInput(env) {
  let value = '';
  return {
    id: 'perf-mass-in', attrs: {},
    get value() { return value; },
    set value(v) { value = String(v); env.valueWrites++; },
    typed(v) { value = String(v); },
    setSelectionRange() {},
    setAttribute(n, v) { this.attrs[n] = String(v); },
    getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  };
}
function fakeBrowser(opts) {
  opts = opts || {};
  const env = {
    clock: NOW, fetchUrls: [], failPerf: !!opts.failPerf, intervals: [], timeouts: [], docListeners: {},
    writes: 0, writesBy: {}, nodes: {}, valueWrites: 0, store: Object.assign({}, opts.store),
    files: Object.assign({
      'perf/aircraft/index.json': INDEX_RAW, 'perf/airfields/edsf.json': AF, 'perf/aircraft/dr400.json': DR400,
      'perf/aircraft/hk36r.json': HK36R, 'perf/aircraft/ev97.json': EV97, 'perf/aircraft/arcusm.json': ARCUS
    }, opts.files)
  };
  const card = fakeEl(env, 'perf-card');
  const content = fakeEl(env, 'perf-content');
  const box = opts.noBox ? null : fakeEl(env, 'perf-box', { display: 'none' });
  const teaser = opts.noBox ? null : fakeEl(env, 'perf-teaser-text');
  [card, content, box, teaser].forEach((el) => { if (el) env.nodes[el.id] = el; });
  const styles = [];
  const doc = {
    readyState: opts.readyState || 'interactive', hidden: false, activeElement: null,
    head: { appendChild: (el) => { styles.push(el); } },
    getElementById: (id) => {
      if (opts.noCard) return null;
      if (id === 'perf-style') return styles.find((s) => s.id === 'perf-style') || null;
      return env.nodes[id] || null;
    },
    createElement: (tag) => (tag === 'style' ? { tagName: 'STYLE', id: '', textContent: '' } : fakeEl(env, '')),
    addEventListener: (type, fn) => { env.docListeners[type] = fn; }
  };
  const fail = () => { throw new Error('SecurityError'); };
  const win = {
    document: doc,
    EDSF_WX: opts.initialWx,
    localStorage: opts.storeThrows ? { getItem: fail, setItem: fail, removeItem: fail } : {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(env.store, k) ? env.store[k] : null),
      setItem: (k, v) => { env.store[k] = String(v); },
      removeItem: (k) => { delete env.store[k]; }
    },
    setInterval: (fn, ms) => { env.intervals.push({ fn, ms }); return env.intervals.length; },
    setTimeout: (fn, ms) => { env.timeouts.push({ fn, ms }); return env.timeouts.length; },
    fetch: (url) => {
      env.fetchUrls.push(url);
      const p = url.split('?')[0];
      if (env.failPerf && p.startsWith('perf/')) return Promise.reject(new Error('offline'));
      const data = env.files[p];
      if (data === undefined) return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error('404')) });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(JSON.stringify(data))) });
    }
  };
  Object.assign(env, { win, doc, card, content, box, teaser, styles });
  Object.defineProperty(env, 'sel', { get: () => env.nodes['perf-sel'] || null });
  Object.defineProperty(env, 'mass', { get: () => env.nodes['perf-mass'] || null });
  Object.defineProperty(env, 'body', { get: () => env.nodes['perf-body'] || null });
  return env;
}
async function settle() { for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r)); }
function startBrowser(t, opts) {
  const env = fakeBrowser(opts);
  t.mock.method(Date, 'now', () => env.clock);
  ui.boot(env.win);
  return env;
}
const shown = (env) => text(env.content.innerHTML);
const teaserText = (env) => text(env.teaser.innerHTML.replace(/<span class="perf-(?:t-tag|sr)">[^<]*<\/span>/g, '')).trim();
function choose(env, id) {
  const s = env.sel.querySelector('select');
  s.value = id;
  env.sel.listeners.change({ target: s });
}
function evilWx() {
  const evil = {};
  Object.defineProperty(evil, 'tempC', { enumerable: true, get() { throw new Error('kaputt'); } });
  return evil;
}

test('boot: Box versteckt bis zum ersten update, dann sofort Zahlen (kein FGZO-Abruf); window.EdsfPerf', async (t) => {
  const env = startBrowser(t);
  await settle();
  assert.equal(env.box.style.display, 'none');
  assert.equal(env.content.innerHTML, '');
  assert.deepEqual(env.content.children.map((c) => c.id), ['perf-sel', 'perf-mass', 'perf-body']);
  assert.equal(env.styles.length, 1);
  assert.equal(env.styles[0].textContent, ui.CSS);
  assert.equal(env.win.EdsfPerf.version, ui.VERSION);
  assert.equal(env.win.LszkPerf, undefined);
  assert.deepEqual(env.intervals.map((i) => i.ms), [60000]);
  env.win.EdsfPerf.update(wxEdsf());
  assert.equal(env.box.style.display, 'block');
  await settle();
  assert.ok(shown(env).includes('Start 237 m 466 m 760 m'), shown(env));
  assert.equal(teaserText(env), 'Robin DR400/200R · Piste 29 Rollstrecke: Start 237 m · Landung 171 m');
  assert.deepEqual(env.timeouts, [], 'kein Warten auf einen Flugplatzstatus');
  assert.ok(!env.fetchUrls.some((u) => u.startsWith('data/')), env.fetchUrls.join(' '));
  assert.deepEqual(env.fetchUrls.map((u) => u.split('?')[0]).sort(), ['perf/aircraft/dr400.json', 'perf/aircraft/index.json', 'perf/airfields/edsf.json']);
});

test('boot: EDSF_WX beim Start einmal gelesen; ohne #perf-card nichts tun', async (t) => {
  let env = startBrowser(t, { initialWx: wxEdsf() });
  await settle();
  assert.equal(env.box.style.display, 'block');
  assert.ok(teaserText(env).includes('Rollstrecke: Start 237 m'));
  env = fakeBrowser({ noCard: true });
  ui.boot(env.win);
  assert.doesNotThrow(() => env.win.EdsfPerf.update(wxEdsf()));
  await settle();
  assert.equal(env.fetchUrls.length, 0);
  assert.equal(env.writes, 0);
});

test('boot: Altern über den Takt lässt die Zahlen verschwinden; kaputtes update ergibt Rechenfehler bis zum nächsten gültigen', async (t) => {
  const env = startBrowser(t);
  await settle();
  env.win.EdsfPerf.update(wxEdsf({ time: NOW - 44 * MIN }));
  await settle();
  assert.ok(env.teaser.innerHTML.includes('perf-t-row'));
  env.clock = NOW + 2 * MIN;
  env.intervals[0].fn();
  assert.ok(!env.content.innerHTML.includes('perf-grid'));
  assert.equal(teaserText(env), 'Start- und Landestrecke · Robin DR400/200R Messwerte veraltet – keine Berechnung');
  env.win.EdsfPerf.update(wxEdsf({ time: env.clock - 5 * MIN }));
  await settle();
  assert.ok(teaserText(env).includes('Start 237 m'));
  assert.doesNotThrow(() => env.win.EdsfPerf.update(evilWx()));
  assert.ok(shown(env).includes('Rechenfehler – keine Berechnung.'));
  assert.equal(teaserText(env), 'Start- und Landestrecke Rechenfehler – keine Berechnung');
  env.win.EdsfPerf.update(wxEdsf({ time: env.clock - 5 * MIN }));
  await settle();
  assert.ok(teaserText(env).includes('Start 237 m') && !shown(env).includes('Rechenfehler'));
  // leere Schnittstelle der Seite (Wetterdaten nicht ladbar): keine Zahlen
  env.win.EdsfPerf.update({ src: null, srcLabel: null, time: null, ageMin: null, stale: true, windKt: null, windDir: null, gustKt: null,
    tempC: null, dewC: null, humPct: null, qnhHpa: null, rainMmH: null, rainTodayMm: null });
  assert.equal(teaserText(env), 'Start- und Landestrecke · Robin DR400/200R Keine aktuellen Messwerte – keine Berechnung');
});

test('boot: Auf- und Zuklappen gemerkt (edsf-perf-open), Musterwahl gespeichert (edsf-perf-aircraft)', async (t) => {
  const env = startBrowser(t);
  await settle();
  assert.equal(env.box.open, false, 'Standard zu');
  env.box.open = true;
  env.box.listeners.toggle();
  assert.equal(env.store['edsf-perf-open'], '1');
  env.box.open = false;
  env.box.listeners.toggle();
  assert.ok(!('edsf-perf-open' in env.store));
  env.win.EdsfPerf.update(wxEdsf());
  await settle();
  choose(env, 'ev97');
  assert.equal(teaserText(env), 'Start- und Landestrecke Lade Flugzeug- und Platzdaten …');
  await settle();
  assert.equal(env.store['edsf-perf-aircraft'], 'ev97');
  assert.equal(teaserText(env), 'Eurostar SLW-Sport · Piste 29 Faustregel Rollstrecke: Start 309 m · Landung 242 m');
  assert.ok(shown(env).includes('Faustregel UK CAA, nicht aus dem AFM:'));
  choose(env, 'hk36r');
  await settle();
  assert.equal(teaserText(env), 'Super Dimona HK36R · Piste 29 Rollstrecke: Start 130 m · Landung –');
  // nächster Seitenaufruf: gespeichertes Muster und offene Box
  env.store['edsf-perf-open'] = '1';
  const next = fakeBrowser({ store: env.store, initialWx: wxEdsf() });
  ui.boot(next.win);
  assert.equal(next.box.open, true);
  await settle();
  assert.ok(teaserText(next).startsWith('Super Dimona HK36R'), teaserText(next));
  // privater Modus: kein Fehler
  const priv = fakeBrowser({ storeThrows: true, initialWx: wxEdsf() });
  assert.doesNotThrow(() => ui.boot(priv.win));
  await settle();
  assert.ok(teaserText(priv).includes('Start 237 m'));
});

test('boot: Gewichtsfeld beim DR400 – Tippen rechnet nach 700 ms, «1.050» gilt, Wechsel zu einem Muster ohne Feld', async (t) => {
  const env = startBrowser(t, { initialWx: wxEdsf() });
  await settle();
  const el = env.mass.querySelector('input');
  assert.ok(el, 'Feld fehlt');
  assert.equal(el.value, '1100', 'Höchstgewicht im Feld');
  el.typed('1.050');
  env.mass.listeners.input({ target: el });
  assert.ok(teaserText(env).includes('Start 237 m'), 'vor der Ruhezeit unverändert');
  const tm = env.timeouts[env.timeouts.length - 1];
  assert.equal(tm.ms, ui.MASS_DEBOUNCE_MS);
  tm.fn();
  assert.equal(teaserText(env), 'Robin DR400/200R · 1.050 kg · Piste 29 Rollstrecke: Start 209 m · Landung 164 m');
  // ungültig: Fehlertext am Feld, keine Zahlen
  el.typed('1.05');
  env.mass.listeners.change({ target: el });
  assert.equal(env.mass.querySelector('.perf-mass-err').textContent, ui.TEXT.massNotInt);
  assert.equal(el.getAttribute('aria-invalid'), 'true');
  assert.equal(teaserText(env), 'Start- und Landestrecke · Robin DR400/200R Gewicht ungültig – keine Berechnung');
  // Muster ohne Feld: Satz statt Feld, Höchstgewicht
  choose(env, 'arcusm');
  await settle();
  assert.equal(env.mass.querySelector('input'), null);
  assert.ok(shown(env).includes('D-KHSM · D-KXHW · max. 800 kg') && !shown(env).includes('Abfluggewicht'), shown(env));
  assert.equal(teaserText(env), 'Arcus M · Piste 29 Rollstrecke: Start 303 m · Landung –');
});
