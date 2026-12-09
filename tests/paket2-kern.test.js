// Paket 2 (08.12.2026): Test des Paket-2-Kerns und des Paket-2-Stils in index.html. Die Datei ist in LSZK, EDSF (HST_01)
// und EDTR wortgleich. P1 und P2 liest sie aus der index.html des Repos, überschreibt die Einstellung im Test aber fest
// (Zone Europe/Zurich, Piste 124, keep.fc 180, P2 mit 'm' und mit 'ft'), damit die Erwartungen in allen drei Repos gleich sind.
// Der Kern steht zwischen «// ── Paket-2-Kern (…) ──» und «// ── Ende Paket-2-Kern ──» direkt nach dem Paket-1-Kern, der
// Stil zwischen «/* ── Paket-2-Stil (…) ── */» und «/* ── Ende Paket-2-Stil ── */» direkt nach der Regel .brf-netz; beide
// sind in allen drei Seiten wortgleich (SHA-256 über LF). Geprüft mit gestellter Uhr (der Kern liest die Uhr nie selbst) in
// fünf Zeitzonen des Geräts: Achse, Spalten aus einer erzeugten 48-h-Antwort (jede Zelle wörtlich, Farbgrenzen wie p1Rwy und
// die Ampel), Formate, Alter der Prognose, Nacht und Zeile «Tag», Bänder, p2Dabs, Verlauf, Texte aus Abschnitt 3 des Plans.
// Nachtrag 09.12.2026: kurze Legende mit Link zu Open-Meteo und ohne Höhen, Ansicht «6 bis 12 h» (o.ab, p2Achse mit ab,
// Umschalter .p2-weiter direkt nach dem Raster), kürzere Erklärzeile im Verlauf. Nachbesserung 09.12.2026: p2Key sucht den
// Stempel einer Stunde über den festen Versatz der Antwort (utc_offset_seconds); Umstelltage mit Antworten wie Open-Meteo.
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const MARKEN = {
  k1: ['    // ── Paket-1-Kern (in allen drei Dashboards wortgleich, Test mit SHA-256) ──\n', '    // ── Ende Paket-1-Kern ──\n'],
  k2: ['    // ── Paket-2-Kern (in allen drei Dashboards wortgleich, Test mit SHA-256) ──\n', '    // ── Ende Paket-2-Kern ──\n'],
  stil: ['    /* ── Paket-2-Stil (in allen drei Dashboards wortgleich, Test mit SHA-256) ── */\n', '    /* ── Ende Paket-2-Stil ── */\n']
};
const SHA = {
  k1: 'db86d5647546ffe6e586e9b8cd032d04fa952ddb2d46ba639aa88b0d63b977b4',
  k2: '5ea41cedb556d4dd70657687228c50ff1c067ef4a3be0977814c87a7fa94c4e0',
  stil: 'fe991c442044e4e1ceb9be423e5dda50b638c07d53ad27894d51e497722d5005'
};
function block(name) {
  const [s, e] = MARKEN[name], a = SRC.indexOf(s), b = SRC.indexOf(e);
  return { a, b, text: a >= 0 && b > a ? SRC.slice(a, b + e.length) : '' };
}
const K1 = block('k1'), K2 = block('k2'), STIL = block('stil');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const P1_TEXT = (/\n(    var P1 = \{[\s\S]*?\};)\n/.exec(SRC) || [])[1];
const P2_TEXT = (/\n(    var P2 = \{[^\n]*\};)\n/.exec(SRC) || [])[1];
const REPO_P1 = new Function(P1_TEXT + '\nreturn P1;')();
const REPO_P2 = P2_TEXT ? new Function(P2_TEXT + '\nreturn P2;')() : null;

const MIN = 60000, GRUEN = '#10b981', GELB = '#f59e0b', ROT = '#ef4444';
// Di 08.12.2026, Winterzeit: Ortszeit = UTC + 1. L(14, 40) = 14:40 Ortszeit, L(0, 30, 1) = 00:30 am Folgetag
const L = (h, m, d) => Date.UTC(2026, 11, 8 + (d || 0), h - 1, m || 0);
const S = (h, m) => Date.UTC(2026, 5, 15, h - 2, m || 0);           // Mo 15.06.2026, Sommerzeit: Ortszeit = UTC + 2
const NOW = L(14, 40);
const ZONES = [['Europe/Zurich', 1], ['Pacific/Auckland', 13], ['America/Los_Angeles', 16], ['Asia/Kolkata', 5], ['UTC', 0]];
function inZones(fn) {
  const before = process.env.TZ;
  try {
    ZONES.forEach(([zone, hour]) => {
      process.env.TZ = zone;
      assert.equal(new Date(Date.UTC(2026, 0, 1)).getHours(), hour, 'Zeitzone des Geräts ' + zone + ' nicht gesetzt');
      fn(zone);
    });
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
}

// Kern mit nur den erlaubten Abhängigkeiten: P1, P2, Paket-1-Kern, Date (nur mit Zeitangabe), Math. Die Uhr, der Speicher
// und das Netz werfen: der Kern bekommt jetzt immer als Zahl.
const FNS = ['p2Num', 'p2Dez', 'p2Tsd', 'p2Hm', 'p2Esc', 'p2Achse', 'p2Key', 'p2Ms', 'p2Teil', 'p2Dabs', 'p2Nacht', 'p2Spread',
  'p2Spalten', 'p2Wert', 'p2Zeitstrahl', 'p2Linie', 'p2Verlauf'];
class KeineUhr extends Date {
  constructor(...a) { if (!a.length) throw new Error('Kern liest die Uhr'); super(...a); }
  static now() { throw new Error('Kern liest die Uhr'); }
}
const SPERRE = new Proxy({}, { get() { throw new Error('Kern greift auf den Speicher zu'); } });
function factory(k2) {
  const mk = new Function('P1', 'P2', 'Date', 'localStorage', 'fetch', 'setTimeout', 'clearTimeout',
    K1.text + k2 + '\nreturn { ' + FNS.concat(['p1Rwy']).map((f) => f + ': ' + f).join(', ') + ' };');
  return function make(o) {
    o = o || {};
    const p1 = Object.assign({}, REPO_P1, { tz: 'Europe/Zurich', rwy: { deg: 124, lo: '12', hi: '30' }, keep: { fc: 180 } }, o.p1);
    const p2 = Object.assign({ an: true, hoehe: 'm', frisch: 60, verlauf: 180, luecke: 25 }, o.p2);
    const netz = () => { throw new Error('Kern greift auf das Netz zu'); };
    return Object.assign(mk(p1, p2, KeineUhr, SPERRE, netz, netz, netz), { p1, p2 });
  };
}
const make = factory(K2.text);

/* ── erzeugte 48-h-Antwort (Form wie Open-Meteo: time in Ortszeit, Einheiten kt, m, %, mm) ── */
const pad = (n) => String(n).padStart(2, '0');
const NEU = ['visibility', 'cloud_cover_low', 'freezing_level_height', 'wind_speed_850hPa', 'wind_direction_850hPa', 'wind_speed_700hPa',
  'wind_direction_700hPa'];
const BASIS = {                            // Formelwerte je Stunde i (0 = 08.12. 00:00 Ortszeit)
  wind_speed_10m: (i) => 4 + (i % 5), wind_direction_10m: (i) => (i * 40) % 360 + 10, wind_gusts_10m: (i) => 8 + (i % 7),
  precipitation_probability: (i) => (i * 7) % 100, precipitation: (i) => (i % 3) * 0.3, cloud_cover: () => 60, cape: () => 0,
  visibility: (i) => 8000 + i * 500, cloud_cover_low: (i) => (i * 11) % 100, freezing_level_height: (i) => 1500 + i * 20,
  wind_speed_850hPa: (i) => 10 + (i % 9), wind_direction_850hPa: (i) => (200 + i * 5) % 360,
  wind_speed_700hPa: (i) => 20 + (i % 11), wind_direction_700hPa: (i) => (250 + i * 3) % 360
};
// Spalten 15 bis 20 (15:00 bis 20:00 Ortszeit am 08.12.; erste Spalte für jetzt = 14:40)
const TAB = {
  wind_speed_10m: [8, 12.4, 1, 6, null, 9], wind_direction_10m: [214, 34, 100, null, 214, 304], wind_gusts_10m: [14, 15, 24, 25, 9, null],
  precipitation_probability: [0, 4, 35, 60.4, 100, null], precipitation: [0, 0.04, 0.4, 9.96, 12, null],
  visibility: [3540, 4999, 5000, 19999, 20000, null], cloud_cover_low: [0, 12.5, 40, 99.6, 100, null],
  freezing_level_height: [1860, 2010, 975, 1024, null, 3000],
  wind_speed_850hPa: [25, 7.5, 0, null, 20, 12], wind_direction_850hPa: [270, 5, 360, 270, null, 180],
  wind_speed_700hPa: [40, 39.5, 18, 22, null, 30], wind_direction_700hPa: [280, 0, 90, 359.6, null, null]
};
function om48(o) {
  o = o || {};
  const ab = o.ab || 0, n = o.n || 48 - ab, time = [], hourly = { time }, tab = o.tab || TAB;
  for (let i = ab; i < ab + n; i++) time.push('2026-12-' + (i < 24 ? '08' : '09') + 'T' + pad(i % 24) + ':00');
  Object.keys(BASIS).forEach((k) => {
    if (o.ohne && o.ohne.includes(k)) return;
    hourly[k] = time.map((t, j) => (tab[k] && ab + j >= 15 && ab + j <= 20 ? tab[k][ab + j - 15] : BASIS[k](ab + j)));
  });
  return { latitude: 47.6, longitude: 8.9, utc_offset_seconds: 3600, timezone: 'Europe/Zurich', hourly_units: {}, hourly };
}
const SUN = { rise: '08:02', set: '16:39' }, ENDE = { wort: 'Flugtag bis', min: 16 * 60 + 39 + 30 };   // Ende 17:09
function strahl(k, o, now) {
  now = now || NOW;
  return k.p2Zeitstrahl(Object.assign({ fc: { d: om48(), t: now - 10 * MIN }, sun: SUN, ende: ENDE, baender: [], offen: false }, o), now);
}

/* ── Zerlegen des Zeitstrahls ── */
const ZELLE = /<div class="p2-z([^"]*)"(?: style="color:(#[0-9a-f]{6})")?>([^<]*)<\/div>/g;
const BAND = new RegExp('(?:<button type="button" class="p2-l"(?: data-p2-ziel="([a-z]+)")?>(.*?)</button>|<div class="p2-l">(.*?)</div>)' +
  '<div class="p2-spur"(?: data-p2-ziel="([a-z]+)")?>((?:<div class="p2-balken(?: p2-th)?" style="left:[0-9.]+%;width:[0-9.]+%"></div>)*)' +
  '(?:<span class="p2-hin">([^<]*)</span>)?</div>', 'g');
function wohlgeformt(html) {
  for (const t of ['div', 'span', 'button', 'b', 'a']) {
    assert.equal((html.match(new RegExp('<' + t + '[ >]', 'g')) || []).length, (html.match(new RegExp('</' + t + '>', 'g')) || []).length,
      'öffnende und schliessende <' + t + '>');
  }
}
function zerlege(html) {
  wohlgeformt(html);
  const k = /^<button type="button" class="p2-kopf" aria-expanded="(true|false)"><span>(.*?)<\/span><span class="p2-auf">(.*?)<\/span><\/button><div class="p2-raster( p2-alt)?">/.exec(html);
  assert.ok(k, 'Kopf: ' + html.slice(0, 300));
  const r = { offen: k[1] === 'true', kopf: k[2], auf: k[3], alt: !!k[4], labels: [], zeilen: {}, tag: null, baender: [], weiter: null, leg: [] };
  for (const m of html.matchAll(/<div class="p2-l">([^<]*)<\/div>((?:<div class="p2-z[^"]*"(?: style="color:#[0-9a-f]{6}")?>[^<]*<\/div>){6})/g)) {
    r.labels.push(m[1]);
    r.zeilen[m[1]] = [...m[2].matchAll(ZELLE)].map((c) => ({ cls: c[1].trim(), farbe: c[2] || null, text: c[3] }));
  }
  const tag = /<div class="p2-l">Tag<\/div><div class="p2-spur">((?:<div class="p2-[a-z0-9 -]+" style="[^"]*"><\/div>)*)<\/div>/.exec(html);
  assert.ok(tag, 'Zeile «Tag» fehlt');
  r.tag = tag[1];
  const rest = html.slice(tag.index + tag[0].length);
  for (const m of rest.matchAll(BAND)) {
    r.baender.push({ knopf: m[2] !== undefined, ziel: m[1] || null, label: m[2] !== undefined ? m[2] : m[3], spurZiel: m[4] || null,
      balken: [...m[5].matchAll(/<div class="p2-balken( p2-th)?" style="left:([0-9.]+)%;width:([0-9.]+)%"><\/div>/g)]
        .map((b) => ({ th: !!b[1], l: b[2], w: b[3] })),
      hin: m[6] === undefined ? null : m[6] });
  }
  // Umschalter der Ansicht: genau einer (Lage direkt nach dem Raster prüfen die Tests mit KNOPF0 und KNOPF6)
  const w = [...html.matchAll(/<button type="button" class="p2-weiter" data-p2-ab="([^"]*)">([^<]*)<\/button>/g)];
  assert.equal(w.length, 1, 'genau ein Umschalter');
  r.weiter = { ab: w[0][1], text: w[0][2] };
  r.leg = [...html.matchAll(/<div class="p2-leg">(.*?)<\/div>/g)].map((m) => m[1]);
  return r;
}
const KNOPF6 = '<button type="button" class="p2-weiter" data-p2-ab="6">6 bis 12 h ▸</button>';
const KNOPF0 = '<button type="button" class="p2-weiter" data-p2-ab="0">◂ nächste 6 h</button>';
const texte = (z, l) => z.zeilen[l].map((c) => c.text);

test('Kern und Stil: Marken je einmal, SHA-256 über LF, Kern direkt nach dem Paket-1-Kern (dessen SHA bleibt), Stil nach .brf-netz', () => {
  for (const [name, [s, e]] of Object.entries(MARKEN)) {
    assert.equal(SRC.split(s).length - 1, 1, name + ': Anfangsmarke genau einmal');
    assert.equal(SRC.split(e).length - 1, 1, name + ': Endmarke genau einmal');
  }
  assert.equal(sha(K1.text), SHA.k1, 'Paket-1-Kern unverändert');
  assert.equal(sha(K2.text), SHA.k2, 'Paket-2-Kern');
  assert.equal(sha(STIL.text), SHA.stil, 'Paket-2-Stil');
  assert.equal(K2.a, K1.b + MARKEN.k1[1].length, 'Paket-2-Kern direkt nach dem Ende des Paket-1-Kerns');
  assert.ok(SRC.includes('    .brf-netz { margin: 4px 6px 2px; font-size: 0.75rem; color: #f59e0b; line-height: 1.4; }\n' + MARKEN.stil[0]),
    'Stil direkt nach der Regel .brf-netz (ausserhalb von @media)');
  assert.ok(STIL.b < SRC.indexOf('</style>') && SRC.indexOf('<script>') < K2.a, 'Stil im <style>, Kern im Skript');
});

test('Kern: ES5 ohne Lookbehind, nur P1, P2, Paket-1-Kern, Date und Math; Notschalter und Einstellung ausserhalb', () => {
  const code = K2.text.replace(/\/\/[^\n]*/g, '');                        // ohne Kommentare
  assert.ok(!/\(\?<[=!]/.test(code), 'ohne Lookbehind');
  const ohneText = code.replace(/'(?:[^'\\\n]|\\.)*'/g, "''");            // ohne Zeichenketten
  assert.ok(!/=>|\blet\s|\bconst\s|`|\bclass\s|\.\.\./.test(ohneText), 'ES5');
  const fremd = /\b(document|window|navigator|localStorage|sessionStorage|fetch|setTimeout|setInterval|clearTimeout|storeGet|storeSet|briefing|escHtml|calcSunTimes|ai|ai[A-Z]\w*|AI_\w+|wx\w*|edsf\w*|platz\w*|smn\w*|fgzo\w*|p2Fc|p2Offen|p2Zeigen|p2Baender|p2Tag|p2Sprung|p2Ab|p2AbSeit|P2_ZURUECK_MIN|p2Morgen|p2Klick|omAmpel\w*)\b/.exec(ohneText);
  assert.equal(fremd, null, 'Seitenbezug im Kern: ' + (fremd && fremd[0]));
  const p1 = [...new Set(ohneText.match(/\bp1[A-Za-z0-9]+\b/g))].sort();
  assert.deepEqual(p1.filter((f) => !['p1Dir3', 'p1HM', 'p1Min', 'p1Pad', 'p1Rwy', 'p1Stand', 'p1Stunde', 'p1Stunden', 'p1Tag'].includes(f)), [],
    'nur die erlaubten Funktionen des Paket-1-Kerns');
  assert.deepEqual([...new Set([...ohneText.matchAll(/\bP1\.([A-Za-z]+)/g)].map((m) => m[1]))], ['keep']);
  assert.deepEqual([...new Set([...ohneText.matchAll(/\bP2\.([A-Za-z]+)/g)].map((m) => m[1]))].sort(), ['an', 'frisch', 'hoehe', 'luecke', 'tsd', 'verlauf']);
  assert.ok(!K2.text.includes('var P2 =') && !K2.text.includes('var P1 ='), 'Einstellung nicht im Kern');
  const k = make();
  FNS.forEach((f) => assert.equal(typeof k[f], 'function', f));
});

const P2_SOLL = { lszk: 'ft', edsf: 'm', edtr: 'ft' };
const KEEP_VERLAUF = { lszk: undefined, edsf: 240, edtr: undefined };
const TSD_SOLL = { lszk: "'", edsf: undefined, edtr: undefined };   // LSZK schreibt Tausender wie der Rest der Seite mit Hochkomma
test('P2 des Repos: zwischen P1 und dem Paket-1-Kern; Höhe je Platz, frisch 60, verlauf 180, luecke 25, Notschalter an; tsd nur LSZK; ' +
  'keep.verlauf nur EDSF', () => {
  const site = REPO_P1.site;
  assert.ok(Object.prototype.hasOwnProperty.call(P2_SOLL, site), 'unbekannter Platz ' + site);
  assert.ok(P2_TEXT, 'var P2 fehlt');
  assert.deepEqual(REPO_P2, Object.assign({ an: true, hoehe: P2_SOLL[site], frisch: 60, verlauf: 180, luecke: 25 },
    TSD_SOLL[site] === undefined ? {} : { tsd: TSD_SOLL[site] }));
  const i1 = SRC.indexOf(P1_TEXT), i2 = SRC.indexOf(P2_TEXT);
  assert.ok(i1 >= 0 && i2 > i1 && i2 < K1.a, 'Reihenfolge P1, P2, Paket-1-Kern');
  const kv = /\n    P1\.keep\.verlauf = (\d+);\n/.exec(SRC);
  assert.equal(kv ? +kv[1] : undefined, KEEP_VERLAUF[site]);
  if (kv) assert.ok(SRC.indexOf(kv[0]) > i2 && SRC.indexOf(kv[0]) < K1.a, 'keep.verlauf nach P2, vor dem Kern');
});

test('p2Achse und p2Ms: 14:29 -> erste Spalte 14, 14:30 -> 15, 23:40 -> 00 des Folgetags, Sommerzeit; ab 6 sechs Stunden später, ' +
  'jeder andere Wert von ab wie 0; Stempel der ersten Spalte mit p2Key; in fünf Zeitzonen des Geräts gleich', () => {
  inZones(() => {
    const k = make();
    assert.deepEqual(k.p2Achse(L(14, 29)), { t0: L(14, 0), a: L(13, 30), b: L(19, 30) });
    assert.deepEqual(k.p2Achse(L(14, 30)), { t0: L(15, 0), a: L(14, 30), b: L(20, 30) });
    assert.deepEqual(k.p2Achse(L(23, 40)), { t0: L(0, 0, 1), a: L(23, 30), b: L(5, 30, 1) });
    assert.deepEqual(k.p2Achse(S(14, 30)), { t0: S(15, 0), a: S(14, 30), b: S(20, 30) });
    // Ansicht «6 bis 12 h»: dieselbe Rundung, dann + 6 h (über Mitternacht in den Folgetag)
    assert.deepEqual(k.p2Achse(L(14, 29), 6), { t0: L(20, 0), a: L(19, 30), b: L(1, 30, 1) });
    assert.deepEqual(k.p2Achse(L(14, 30), 6), { t0: L(21, 0), a: L(20, 30), b: L(2, 30, 1) });
    assert.deepEqual(k.p2Achse(L(23, 40), 6), { t0: L(6, 0, 1), a: L(5, 30, 1), b: L(11, 30, 1) });
    assert.deepEqual(k.p2Achse(S(22, 0), 6), { t0: S(28, 0), a: S(27, 30), b: S(33, 30) });
    // Stempel der ersten Spalte (bis 09.12.2026 Feld key der Achse): mit dem Versatz der Ortszeit (Winter 3600, Sommer 7200)
    // und ohne Versatz (Ortszeit wie p1Stunde) derselbe
    const st = (now, ab, off) => k.p2Key(off === undefined ? {} : { utc_offset_seconds: off }, k.p2Achse(now, ab).t0);
    assert.deepEqual([st(L(14, 29), 0, 3600), st(L(14, 29)), st(L(14, 30), 0, 3600), st(L(23, 40), 0, 3600), st(S(14, 30), 0, 7200), st(S(14, 30))],
      ['2026-12-08T14:00', '2026-12-08T14:00', '2026-12-08T15:00', '2026-12-09T00:00', '2026-06-15T15:00', '2026-06-15T15:00']);
    assert.deepEqual([st(L(14, 29), 6, 3600), st(L(14, 30), 6, 3600), st(L(14, 30), 6), st(L(23, 40), 6, 3600), st(S(22, 0), 6, 7200), st(S(22, 0), 6)],
      ['2026-12-08T20:00', '2026-12-08T21:00', '2026-12-08T21:00', '2026-12-09T06:00', '2026-06-16T04:00', '2026-06-16T04:00']);
    for (const ab of [0, '6', 12, -6, 5.9, NaN, null, undefined, true, '0', [6], { ab: 6 }]) {
      assert.deepEqual(k.p2Achse(L(14, 29), ab), k.p2Achse(L(14, 29)), 'ab ' + String(ab) + ' wie 0');
    }
    const kopf = (now, ab) => texte(zerlege(k.p2Zeitstrahl({ ab }, now)), 'Zeit');
    assert.deepEqual(kopf(L(14, 29)), ['14', '15', '16', '17', '18', '19']);
    assert.deepEqual(kopf(L(14, 30)), ['15', '16', '17', '18', '19', '20']);
    assert.deepEqual(kopf(L(23, 40)), ['00', '01', '02', '03', '04', '05']);
    assert.deepEqual(kopf(S(4, 10)), ['04', '05', '06', '07', '08', '09']);
    assert.deepEqual(kopf(L(14, 29), 6), ['20', '21', '22', '23', '00', '01']);
    assert.deepEqual(kopf(L(14, 30), 6), ['21', '22', '23', '00', '01', '02']);
    assert.deepEqual(kopf(L(23, 40), 6), ['06', '07', '08', '09', '10', '11']);
    assert.deepEqual(kopf(S(22, 0), 6), ['04', '05', '06', '07', '08', '09']);
    for (const ab of ['6', 12, null, true]) assert.deepEqual(kopf(L(14, 30), ab), ['15', '16', '17', '18', '19', '20'], 'ab ' + String(ab));
    assert.equal(k.p2Ms(16 * 60 + 39, NOW), L(16, 39));
    assert.equal(k.p2Ms(0, L(0, 30, 1)), L(0, 0, 1));
    assert.equal(k.p2Ms(5 * 60 + 28, S(4, 10)), S(5, 28));
    assert.equal(k.p2Ms(null, NOW), null);
    assert.equal(k.p2Ms(NaN, NOW), null);
  });
});

const SOLL_A = {
  'Wind kt': ['214/8', '034/12', 'still', '?/6', '–', '304/9'],
  'Böen kt': ['14', '15', '24', '25', '9', '–'],
  'Seitenw.': ['8', '12', '0', '–', '–', '0'],
  'Regen %': ['0', '4', '35', '60', '100', '–'],
  'Regen mm': ['–', '–', '0,4', '10', '12', '–'],
  'Sicht km': ['3,5', '4,9', '5', '19', '&gt;20', '–'],
  'Tief %': ['0', '13', '40', '100', '100', '–']
};
const FARBE_A = { 'Böen kt': [GRUEN, GELB, GELB, ROT, GRUEN, null], 'Seitenw.': [GELB, ROT, GRUEN, null, null, GRUEN] };
const SOLL_B = {
  Piste: ['12', '12', '–', '–', '–', '30'],
  '850 hPa': ['270/25', '005/8', '360/0', '–', '?/20', '180/12'],
  '700 hPa': ['280/40', '360/40', '090/18', '360/22', '–', '?/30']
};
const NULL0 = { m: ['1.850', '2.000', '1.000', '1.000', '–', '3.000'], ft: ['6.100', '6.600', '3.200', '3.400', '–', '9.800'] };
const LABELS_A = ['Zeit', 'Wind kt', 'Böen kt', 'Seitenw.', 'Regen %', 'Regen mm', 'Sicht km', 'Tief %'];
test('Spalten aus der erzeugten 48-h-Antwort: jede Zelle wörtlich (Block A zu, Block B auf, 0 °C in m und ft), Farben, leer, Nacht', () => {
  inZones(() => {
    for (const hoehe of ['m', 'ft']) {
      const k = make({ p2: { hoehe } });
      const zu = zerlege(strahl(k, {}));
      assert.deepEqual(zu.labels, LABELS_A);
      assert.deepEqual([zu.offen, zu.auf, zu.alt], [false, 'Mehr ▾', false]);
      assert.deepEqual(texte(zu, 'Zeit'), ['15', '16', '17', '18', '19', '20']);
      assert.deepEqual(zu.zeilen.Zeit.map((c) => c.cls), ['p2-h p2-jetzt', 'p2-h', 'p2-h', 'p2-h p2-nacht', 'p2-h p2-nacht', 'p2-h p2-nacht']);
      for (const l of Object.keys(SOLL_A)) {
        assert.deepEqual(texte(zu, l), SOLL_A[l], l);
        assert.deepEqual(zu.zeilen[l].map((c) => c.farbe), FARBE_A[l] || Array(6).fill(null), l + ': Farben');
        assert.deepEqual(zu.zeilen[l].map((c) => c.cls), zu.zeilen[l].map((c, i) => [c.text === '–' ? 'p2-leer' : '', i >= 3 ? 'p2-nacht' : '']
          .filter(Boolean).join(' ')), l + ': Klassen');
      }
      const auf = zerlege(strahl(k, { offen: true }));
      assert.deepEqual(auf.labels, LABELS_A.concat(['Piste', '850 hPa', '700 hPa', '0 °C ' + hoehe]));
      assert.deepEqual([auf.offen, auf.auf], [true, 'Weniger ▴']);
      for (const l of Object.keys(SOLL_B)) assert.deepEqual(texte(auf, l), SOLL_B[l], l);
      assert.deepEqual(texte(auf, '0 °C ' + hoehe), NULL0[hoehe]);
      for (const l of ['Piste', '850 hPa', '700 hPa', '0 °C ' + hoehe]) assert.ok(auf.zeilen[l].every((c) => c.farbe === null), l + ' ohne Farbe');
      for (const l of Object.keys(SOLL_A)) assert.deepEqual(auf.zeilen[l], zu.zeilen[l], l + ': aufgeklappt gleich');
    }
  });
});

test('p2Spalten: 6 Spalten mit Rohwerten (Vertrag Abschnitt 5), rwy wie p1Rwy in km/h; null ohne Stunde t0 oder ohne 6 Stunden', () => {
  const k = make(), A = k.p2Achse(NOW), auf = L(8, 2), ende = L(17, 9);
  const sp = k.p2Spalten(om48(), A, auf, ende);
  assert.equal(sp.length, 6);
  assert.deepEqual(Object.keys(sp[0]), ['h', 'kt', 'dir', 'boe', 'rwy', 'regenP', 'regenMm', 'sicht', 'tief', 'w850', 'w700', 'null0', 'nacht']);
  assert.deepEqual(sp.map((c) => c.h), ['15', '16', '17', '18', '19', '20']);
  assert.deepEqual(sp.map((c) => [c.kt, c.dir, c.boe]), TAB.wind_speed_10m.map((v, i) => [v, TAB.wind_direction_10m[i], TAB.wind_gusts_10m[i]]));
  assert.deepEqual(sp[0].rwy, k.p1Rwy(214, 8 * 1.852, 14 * 1.852));
  assert.deepEqual(sp[5].rwy, k.p1Rwy(304, 9 * 1.852, 0), 'ohne Böe: 0');
  assert.deepEqual([sp[3].rwy, sp[4].rwy], [null, null], 'ohne Richtung oder ohne Wind kein rwy');
  assert.deepEqual([sp[0].w850, sp[3].w850, sp[5].w700], [{ kt: 25, dir: 270 }, { kt: null, dir: 270 }, { kt: 30, dir: null }]);
  assert.deepEqual(sp.map((c) => c.nacht), [false, false, false, true, true, true]);
  assert.equal(k.p2Spalten(om48({ n: 20 }), A, auf, ende), null, 'nur bis 19:00: keine 6 Stunden');
  assert.equal(k.p2Spalten(om48({ ab: 16 }), A, auf, ende), null, 'Stunde 15 fehlt');
  assert.equal(k.p2Spalten(null, A, auf, ende), null);
  assert.equal(k.p2Spalten({ hourly: { time: [] } }, A, auf, ende), null);
});

test('Grenzen: Böen 14/15/24/25 (gerundet: 14,4 grün, 14,5 gelb), Seitenwind 5/6/10/11 gleich p1Rwy aus dem mittleren Wind, still unter 2 kt', () => {
  const tab = { wind_speed_10m: [5, 6, 10, 11, 1.4, 2], wind_direction_10m: Array(6).fill(214), wind_gusts_10m: [14, 15, 24, 25, 14.4, 14.5] };
  const k = make();
  const z = zerlege(strahl(k, { offen: true, fc: { d: om48({ tab }), t: NOW - 10 * MIN } }));
  assert.deepEqual(z.zeilen['Böen kt'].map((c) => [c.text, c.farbe]), [['14', GRUEN], ['15', GELB], ['24', GELB], ['25', ROT], ['14', GRUEN], ['15', GELB]]);
  assert.deepEqual(z.zeilen['Seitenw.'].map((c) => [c.text, c.farbe]), [['5', GRUEN], ['6', GELB], ['10', GELB], ['11', ROT], ['0', GRUEN], ['2', GRUEN]]);
  assert.deepEqual(texte(z, 'Wind kt'), ['214/5', '214/6', '214/10', '214/11', 'still', '214/2']);
  assert.deepEqual(texte(z, 'Piste'), ['12', '12', '12', '12', '–', '12']);
  tab.wind_speed_10m.forEach((kt, i) => {      // gleich p1Rwy mit km/h; der Seitenwind kommt aus dem Mittelwind, nicht aus der Böe
    const r = k.p1Rwy(214, kt * 1.852, tab.wind_gusts_10m[i] * 1.852);
    if (!r.calm) assert.deepEqual([z.zeilen['Seitenw.'][i].text, z.zeilen['Seitenw.'][i].farbe], [String(r.xKt), r.color], 'Spalte ' + i);
  });
});

test('Fehlende Werte: Feld fehlt ganz (alter Speicher), einzelne null, Zeichenkette oder NaN statt Zahl -> «–»; nichts aus dem Text', () => {
  const k = make();
  const alt = zerlege(strahl(k, { offen: true, fc: { d: om48({ ohne: NEU }), t: NOW - 10 * MIN } }));
  for (const l of ['Sicht km', 'Tief %', '850 hPa', '700 hPa', '0 °C m']) assert.deepEqual(texte(alt, l), Array(6).fill('–'), l);
  for (const l of ['Wind kt', 'Böen kt', 'Seitenw.', 'Regen %', 'Regen mm']) assert.deepEqual(texte(alt, l), SOLL_A[l], l);
  const d = om48();
  d.hourly.wind_speed_10m[15] = '8';
  d.hourly.wind_gusts_10m[16] = '<b>x</b>';
  d.hourly.visibility[17] = NaN;
  d.hourly.cloud_cover_low = 'kaputt';
  d.hourly.precipitation[18] = Infinity;
  const html = strahl(k, { fc: { d, t: NOW - 10 * MIN } }), z = zerlege(html);
  assert.deepEqual([texte(z, 'Wind kt')[0], texte(z, 'Seitenw.')[0], texte(z, 'Böen kt')[1], texte(z, 'Sicht km')[2], texte(z, 'Regen mm')[3]],
    ['–', '–', '–', '–', '–']);
  assert.deepEqual(texte(z, 'Tief %'), Array(6).fill('–'));
  assert.ok(!html.includes('<b>x') && !html.includes('kaputt'));
});

test('Formate: p2Dez, p2Tsd, p2Hm; Regen 0 / 0,04 / 0,4 / 9,96 / 12; Sicht 3540 / 4999 / 5000 / 19999 / 20000; Nullgrad 1860 m', () => {
  const k = make(), ft = make({ p2: { hoehe: 'ft' } });
  assert.deepEqual([k.p2Dez(0.4, 1), k.p2Dez(3.5, 1), k.p2Dez(2, 1)], ['0,4', '3,5', '2,0']);
  assert.deepEqual([k.p2Tsd(6100), k.p2Tsd(850), k.p2Tsd(1234567), k.p2Tsd(0)], ['6.100', '850', '1.234.567', '0']);
  assert.deepEqual([k.p2Hm(1029), k.p2Hm(0), k.p2Hm(1440 + 30), k.p2Hm(59.6)], ['17:09', '00:00', '00:30', '01:00']);
  const zelle = (kk, key, wert) => kk.p2Wert(key, { kt: null, dir: null, boe: null, rwy: null, regenP: null, regenMm: wert, sicht: wert, tief: null,
    w850: { kt: null, dir: null }, w700: { kt: null, dir: null }, null0: wert })[0];
  assert.deepEqual([0, 0.04, 0.05, 0.4, 9.94, 9.96, 12, 12.6].map((v) => zelle(k, 'regenMm', v)), ['–', '–', '0,1', '0,4', '9,9', '10', '12', '13']);
  assert.deepEqual([3540, 4999, 5000, 19999, 20000, 0].map((v) => zelle(k, 'sicht', v)), ['3,5', '4,9', '5', '19', '&gt;20', '0,0']);
  assert.deepEqual([zelle(k, 'null0', 1860), zelle(ft, 'null0', 1860), zelle(k, 'null0', 1875), zelle(ft, 'null0', 3048)], ['1.850', '6.100', '1.900', '10.000']);
  // P2.tsd: nur "'" ergibt das Hochkomma (LSZK); jeder andere Wert, auch «’», «,» oder Leerzeichen, bleibt beim Punkt
  const ch = make({ p2: { tsd: "'" } }), chFt = make({ p2: { hoehe: 'ft', tsd: "'" } });
  assert.deepEqual([ch.p2Tsd(6100), ch.p2Tsd(850), ch.p2Tsd(1234567), ch.p2Tsd(0)], ["6'100", '850', "1'234'567", '0']);
  assert.deepEqual([zelle(ch, 'null0', 1860), zelle(chFt, 'null0', 1860), zelle(chFt, 'null0', 3048)], ["1'850", "6'100", "10'000"]);
  for (const tsd of ['’', ',', ' ', '', null, 1, "''"]) assert.equal(make({ p2: { tsd } }).p2Tsd(6100), '6.100', 'tsd ' + JSON.stringify(tsd));
});

test('Alter der Prognose: 59 min frisch, ab 60 grau («veraltet, Stand …»), 180 noch, 181 ohne Wetterzeilen; Zukunft bis 5 min; P1.keep.fc und P2.frisch', () => {
  inZones(() => {
    const k = make();
    const z = (fc, kk) => zerlege(strahl(kk || k, { fc }));
    let r = z({ d: om48(), t: NOW - 59 * MIN });
    assert.deepEqual([r.kopf, r.alt], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 13:41', false]);
    assert.ok(r.zeilen['Böen kt'].some((c) => c.farbe), 'frisch mit Farben');
    r = z({ d: om48(), t: NOW - 60 * MIN });
    assert.deepEqual([r.kopf, r.alt], ['<b>Prognose nächste 6 h</b> · Open-Meteo, veraltet, Stand 13:40', true]);
    assert.ok(Object.values(r.zeilen).every((c) => c.every((x) => x.farbe === null)), 'grau: keine Ampelfarben');
    assert.deepEqual(texte(r, 'Wind kt'), SOLL_A['Wind kt'], 'Werte bleiben');
    r = z({ d: om48(), t: NOW - 180 * MIN });
    assert.deepEqual([r.kopf, r.alt, r.labels], ['<b>Prognose nächste 6 h</b> · Open-Meteo, veraltet, Stand 11:40', true, LABELS_A]);
    const keine = (x) => {
      assert.deepEqual([x.kopf, x.alt, x.labels], ['<b>Prognose: keine aktuellen Daten</b>', false, ['Zeit']]);
      assert.ok(x.tag.includes('p2-now'), 'Zeile «Tag» bleibt');
    };
    keine(z({ d: om48(), t: NOW - 180 * MIN - 1 }));
    r = z({ d: om48(), t: NOW + 5 * MIN });
    assert.equal(r.kopf, '<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:45');
    keine(z({ d: om48(), t: NOW + 5 * MIN + 1 }));
    keine(z(null));
    keine(z({ d: null, t: NOW }));
    keine(z({ d: om48(), t: null }));
    keine(z({ d: om48({ n: 20 }), t: NOW - 10 * MIN }));
    keine(z({ d: om48({ ab: 16 }), t: NOW - 10 * MIN }));
    const kurz = make({ p1: { keep: { fc: 120 } }, p2: { frisch: 30 } });
    assert.equal(z({ d: om48(), t: NOW - 30 * MIN }, kurz).alt, true, 'P2.frisch');
    assert.equal(z({ d: om48(), t: NOW - 120 * MIN }, kurz).labels.length, 8);
    keine(z({ d: om48(), t: NOW - 121 * MIN }, kurz));
    assert.equal(make({ p2: { an: false } }).p2Zeitstrahl({ fc: { d: om48(), t: NOW }, sun: SUN, ende: ENDE, baender: [], offen: true }, NOW), '');
  });
});

const nacht = (r) => r.zeilen.Zeit.map((c) => c.cls.includes('p2-nacht'));
test('Nacht und Zeile «Tag»: Winter (Ende 17:09: 17 hell, 18 dunkel), Ende genau auf einer Spalte, ohne Ende (LSZK), Sommer, Mitternacht, ohne Sonne', () => {
  inZones(() => {
    const k = make();
    let r = zerlege(strahl(k, {}));
    assert.deepEqual(nacht(r), [false, false, false, true, true, true]);
    for (const l of Object.keys(SOLL_A)) assert.deepEqual(r.zeilen[l].map((c) => c.cls.includes('p2-nacht')), nacht(r), l);
    assert.equal(r.tag, '<div class="p2-dunkel" style="left:44.2%;width:55.8%"></div><div class="p2-strich" style="left:35.8%"></div>' +
      '<div class="p2-strich p2-ende" style="left:44.2%"></div><div class="p2-strich p2-now" style="left:2.8%"></div>');
    // Ende genau 18:00: die Spalte 18 ist schon dunkel; 18:01 noch hell
    assert.deepEqual(nacht(zerlege(strahl(k, { ende: { wort: 'Flugtag bis', min: 18 * 60 } }))), [false, false, false, true, true, true]);
    assert.deepEqual(nacht(zerlege(strahl(k, { ende: { wort: 'Flugtag bis', min: 18 * 60 + 1 } }))), [false, false, false, false, true, true]);
    // Uhr mit Sekunden (14:40:37): Minuten des Tages zählen ab der vollen Minute; Ende 18:00 bleibt auf der Spalte 18
    assert.deepEqual(nacht(zerlege(strahl(k, { ende: { wort: 'Flugtag bis', min: 18 * 60 } }, NOW + 37000))), [false, false, false, true, true, true]);
    r = zerlege(strahl(k, {}, NOW + 37000));
    assert.deepEqual(nacht(r), [false, false, false, true, true, true]);
    assert.equal(r.tag, '<div class="p2-dunkel" style="left:44.2%;width:55.8%"></div><div class="p2-strich" style="left:35.8%"></div>' +
      '<div class="p2-strich p2-ende" style="left:44.2%"></div><div class="p2-strich p2-now" style="left:2.9%"></div>');
    // ohne Ende des Flugtags (LSZK ohne FGZO-Schluss): dunkel ab Sonnenuntergang + 30 min, ohne dicken Strich
    r = zerlege(strahl(k, { ende: null }));
    assert.equal(r.tag, '<div class="p2-dunkel" style="left:44.2%;width:55.8%"></div><div class="p2-strich" style="left:35.8%"></div>' +
      '<div class="p2-strich p2-now" style="left:2.8%"></div>');
    // Sommer vor Sonnenaufgang (04:10, Aufgang 05:28): 04 und 05 dunkel
    r = zerlege(strahl(k, { fc: null, sun: { rise: '05:28', set: '21:25' }, ende: { wort: 'Flugtag bis', min: 21 * 60 + 55 } }, S(4, 10)));
    assert.deepEqual(nacht(r), [true, true, false, false, false, false]);
    assert.equal(r.tag, '<div class="p2-dunkel" style="left:0.0%;width:32.8%"></div><div class="p2-strich p2-now" style="left:11.1%"></div>');
    // über Mitternacht (23:40): alles dunkel, Spalten 00 bis 05 aus der Antwort des Folgetags
    r = zerlege(strahl(k, {}, L(23, 40)));
    assert.deepEqual(nacht(r), Array(6).fill(true));
    assert.deepEqual(texte(r, 'Zeit'), ['00', '01', '02', '03', '04', '05']);
    assert.deepEqual(texte(r, 'Wind kt').length, 6);
    assert.equal(r.tag, '<div class="p2-dunkel" style="left:0.0%;width:100.0%"></div><div class="p2-strich p2-now" style="left:2.8%"></div>');
    // ohne Sonnenzeiten (oder unlesbar): keine Abdunklung, keine Striche ausser jetzt
    for (const sun of [null, { rise: 'x', set: '16:39' }]) {
      r = zerlege(strahl(k, { sun }));
      assert.deepEqual(nacht(r), Array(6).fill(false));
      assert.equal(r.tag, '<div class="p2-strich p2-now" style="left:2.8%"></div>');
    }
    // p2Nacht direkt: spätere Tage um 24 h zurück
    assert.deepEqual([k.p2Nacht(L(8, 1), L(8, 2), L(17, 9)), k.p2Nacht(L(8, 2), L(8, 2), L(17, 9)), k.p2Nacht(L(17, 8), L(8, 2), L(17, 9)),
      k.p2Nacht(L(17, 9), L(8, 2), L(17, 9)), k.p2Nacht(L(9, 0, 1), L(8, 2), L(17, 9)), k.p2Nacht(L(3, 0, 2), L(8, 2), L(17, 9)),
      k.p2Nacht(L(12, 0), null, L(17, 9))], [true, false, false, true, false, true, false]);
  });
});

// Zeitumstellung (EU): 25.10.2026 um 01:00 UTC (03:00 MESZ -> 02:00 MEZ), 28.03.2027 um 01:00 UTC (02:00 MEZ -> 03:00 MESZ)
const U = (j, mo, d, h, m) => Date.UTC(j, mo - 1, d, h, m || 0);
test('Umstelltage 25.10.2026 und 28.03.2027 in Europe/Berlin und Europe/Zurich: p2Ms in Ortszeit, Nacht und Zeile «Tag»; fünf Gerätezonen', () => {
  inZones(() => {
    for (const tz of ['Europe/Berlin', 'Europe/Zurich']) {
      const k = make({ p1: { tz } });
      // Herbst: jetzt 02:40 MESZ (00:40 UTC) und 00:40 MESZ (24.10. 22:40 UTC); 07:45 und 24:00 sind schon Winterzeit
      for (const now of [U(2026, 10, 25, 0, 40), U(2026, 10, 24, 22, 40)]) {
        assert.equal(k.p2Ms(7 * 60 + 45, now), U(2026, 10, 25, 6, 45), tz + ' Herbst 07:45');
        assert.equal(k.p2Ms(1440, now), U(2026, 10, 25, 23, 0), tz + ' Herbst 24:00');
        assert.equal(k.p2Ms(0, now), U(2026, 10, 24, 22, 0), tz + ' Herbst 00:00');
      }
      // Frühling: jetzt 01:40 MEZ (00:40 UTC) und 12:00 MESZ (10:00 UTC); 07:45 und 24:00 sind Sommerzeit
      for (const now of [U(2027, 3, 28, 0, 40), U(2027, 3, 28, 10, 0)]) {
        assert.equal(k.p2Ms(7 * 60 + 45, now), U(2027, 3, 28, 5, 45), tz + ' Frühling 07:45');
        assert.equal(k.p2Ms(1440, now), U(2027, 3, 28, 22, 0), tz + ' Frühling 24:00');
        assert.equal(k.p2Ms(0, now), U(2027, 3, 27, 23, 0), tz + ' Frühling 00:00');
      }
      // Herbst 02:40 MESZ, Aufgang 07:45: alle sechs Spalten (02 bis 07 MEZ) vor Sonnenaufgang, die ganze Spur dunkel
      let r = zerlege(k.p2Zeitstrahl({ sun: { rise: '07:45', set: '17:20' }, ende: { wort: 'Flugtag bis', min: 17 * 60 + 50 } }, U(2026, 10, 25, 0, 40)));
      assert.deepEqual(texte(r, 'Zeit'), ['02', '03', '04', '05', '06', '07'], tz);
      assert.deepEqual(nacht(r), Array(6).fill(true), tz + ' Herbst: Spalte 07 noch Nacht');
      assert.equal(r.tag, '<div class="p2-dunkel" style="left:0.0%;width:100.0%"></div><div class="p2-strich p2-now" style="left:2.8%"></div>');
      // Frühling 01:40 MEZ, Aufgang 07:20 MESZ: 03 bis 07 dunkel, 08 hell; Abdunklung bis 07:20 MESZ (05:20 UTC)
      r = zerlege(k.p2Zeitstrahl({ sun: { rise: '07:20', set: '19:50' }, ende: { wort: 'Flugtag bis', min: 20 * 60 + 20 } }, U(2027, 3, 28, 0, 40)));
      assert.deepEqual(texte(r, 'Zeit'), ['03', '04', '05', '06', '07', '08'], tz);
      assert.deepEqual(nacht(r), [true, true, true, true, true, false], tz + ' Frühling: Nacht nicht eine Stunde zu lang');
      assert.equal(r.tag, '<div class="p2-dunkel" style="left:0.0%;width:80.6%"></div><div class="p2-strich p2-now" style="left:2.8%"></div>');
    }
  });
});

// Antworten wie Open-Meteo an den Umstelltagen (Belege des Prüfers vom 09.12.2026: 48 Stunden mit einem festen Versatz, dem beim
// Abruf gültigen; keine doppelte und keine fehlende Stunde): 48 Stempel ab «tag»T00:00 mit dem Versatz off (Sekunden). Die Werte
// verraten die absolute Zeit ihrer Stunde: Regen % = Stunde in UTC, Nullgradgrenze = Stunden seit dem 01.01.2026 00:00 UTC.
const H0 = Date.UTC(2026, 0, 1);
function omFest(tag, off) {
  const start = Date.parse(tag + 'T00:00:00Z') - off * 1000, abs = [], hourly = {};
  for (let i = 0; i < 48; i++) abs.push(start + i * 3600000);
  hourly.time = abs.map((t) => new Date(t + off * 1000).toISOString().slice(0, 16));
  Object.keys(BASIS).forEach((k) => { hourly[k] = abs.map((t, i) => BASIS[k](i)); });
  hourly.precipitation_probability = abs.map((t) => new Date(t).getUTCHours());
  hourly.freezing_level_height = abs.map((t) => (t - H0) / 3600000);
  return { latitude: 47.6, longitude: 8.9, utc_offset_seconds: off, timezone: 'Europe/Berlin', hourly_units: {}, hourly };
}
const ohneVersatz = (d) => { const x = JSON.parse(JSON.stringify(d)); delete x.utc_offset_seconds; return x; };
test('p2Key und Spalten an den Umstelltagen 25.10.2026 und 29.03.2026: Werte über den festen Versatz der Antwort (3600 oder 7200) zur ' +
  'absoluten Zeit der Spalte, Beschriftung in Ortszeit; ab 0 und ab 6 vor, in und nach der Umstellung; ohne Versatz wie bisher', () => {
  inZones(() => {
    for (const tz of ['Europe/Berlin', 'Europe/Zurich']) {
      const k = make({ p1: { tz } });
      // Spalten als { h: Beschriftung, utc: Stunde in UTC laut Wert, versatz: Zeit des Werts minus Zeit der Spalte in h }
      const sp = (d, now, ab) => {
        const A = k.p2Achse(now, ab), r = k.p2Spalten(d, A, null, null);
        assert.ok(r, tz + ' keine Spalten um ' + new Date(now).toISOString());
        return { h: r.map((c) => c.h).join(' '), utc: r.map((c) => c.regenP).join(' '),
          versatz: r.map((c, i) => c.null0 - (A.t0 + i * 3600000 - H0) / 3600000) };
      };
      const RICHTIG = [0, 0, 0, 0, 0, 0];
      // Herbst: Umstellung So 25.10.2026 um 01:00 UTC (03:00 MESZ -> 02:00 MEZ). hS am Samstag geholt (MESZ, 7200), hW wie der
      // Beleg herbst_hist.json (3600, ab 24.10.), hW2 am Sonntag geholt (3600, ab 25.10.)
      const hS = omFest('2026-10-24', 7200), hW = omFest('2026-10-24', 3600), hW2 = omFest('2026-10-25', 3600);
      const SA_ABEND = U(2026, 10, 24, 20, 0);                          // Sa 22:00 MESZ: Ansicht 6 bis 12 h zeigt den Sonntagmorgen
      for (const d of [hS, hW]) {
        assert.deepEqual(sp(d, SA_ABEND, 6), { h: '03 04 05 06 07 08', utc: '2 3 4 5 6 7', versatz: RICHTIG }, tz + ' Herbst Sa 22:00, ab 6, ' + d.utc_offset_seconds);
      }
      assert.deepEqual(sp(ohneVersatz(hS), SA_ABEND, 6), { h: '03 04 05 06 07 08', utc: '1 2 3 4 5 6', versatz: [-1, -1, -1, -1, -1, -1] },
        tz + ' ohne Versatz wie bisher über die Ortszeit: eine Stunde zu früh');
      assert.deepEqual(sp(hS, SA_ABEND, 0), { h: '22 23 00 01 02 02', utc: '20 21 22 23 0 1', versatz: RICHTIG }, tz + ' Herbst Sa 22:00, ab 0');
      assert.deepEqual(sp(hS, U(2026, 10, 25, 0, 40), 0), { h: '02 03 04 05 06 07', utc: '1 2 3 4 5 6', versatz: RICHTIG }, tz + ' Herbst 02:40 MESZ');
      for (const d of [hS, hW2]) {                                     // So 10:40 MEZ: Antwort vom Samstag (MESZ) und vom Sonntag
        assert.deepEqual(sp(d, U(2026, 10, 25, 9, 40), 0), { h: '11 12 13 14 15 16', utc: '10 11 12 13 14 15', versatz: RICHTIG }, tz + ' Herbst So, ab 0');
        assert.deepEqual(sp(d, U(2026, 10, 25, 9, 40), 6), { h: '17 18 19 20 21 22', utc: '16 17 18 19 20 21', versatz: RICHTIG }, tz + ' Herbst So, ab 6');
      }
      // Frühling: Umstellung So 29.03.2026 um 01:00 UTC (02:00 MEZ -> 03:00 MESZ). fW am Samstag geholt (MEZ, 3600; wie der
      // Beleg fruehling_hist.json mit der «02:00», die es in Ortszeit nicht gibt), fS am Sonntag geholt (MESZ, 7200)
      const fW = omFest('2026-03-28', 3600), fS = omFest('2026-03-29', 7200);
      const SA_FR = U(2026, 3, 28, 19, 0);                              // Sa 20:00 MEZ
      assert.deepEqual(sp(fW, SA_FR, 6), { h: '03 04 05 06 07 08', utc: '1 2 3 4 5 6', versatz: RICHTIG }, tz + ' Frühling Sa 20:00, ab 6');
      assert.deepEqual(sp(ohneVersatz(fW), SA_FR, 6), { h: '03 04 05 06 07 08', utc: '2 3 4 5 6 7', versatz: [1, 1, 1, 1, 1, 1] },
        tz + ' ohne Versatz wie bisher: eine Stunde zu spät');
      assert.deepEqual(sp(fW, SA_FR, 0), { h: '20 21 22 23 00 01', utc: '19 20 21 22 23 0', versatz: RICHTIG }, tz + ' Frühling Sa 20:00, ab 0');
      assert.deepEqual(sp(fW, U(2026, 3, 29, 0, 20), 0), { h: '01 03 04 05 06 07', utc: '0 1 2 3 4 5', versatz: RICHTIG }, tz + ' Frühling 01:20 MEZ');
      assert.deepEqual(sp(fW, U(2026, 3, 29, 0, 40), 0), { h: '03 04 05 06 07 08', utc: '1 2 3 4 5 6', versatz: RICHTIG }, tz + ' Frühling 01:40 MEZ');
      for (const d of [fW, fS]) {                                      // So 12:00 MESZ
        assert.deepEqual(sp(d, U(2026, 3, 29, 10, 0), 0), { h: '12 13 14 15 16 17', utc: '10 11 12 13 14 15', versatz: RICHTIG }, tz + ' Frühling So, ab 0');
        assert.deepEqual(sp(d, U(2026, 3, 29, 10, 0), 6), { h: '18 19 20 21 22 23', utc: '16 17 18 19 20 21', versatz: RICHTIG }, tz + ' Frühling So, ab 6');
      }
      // gezeichnet: Zeile «Zeit» in Ortszeit, Zeile «Regen %» mit den Werten derselben Stunden
      for (const [d, now, zeit, regen] of [[hS, SA_ABEND, ['03', '04', '05', '06', '07', '08'], ['2', '3', '4', '5', '6', '7']],
        [fW, SA_FR, ['03', '04', '05', '06', '07', '08'], ['1', '2', '3', '4', '5', '6']]]) {
        const z = zerlege(k.p2Zeitstrahl({ fc: { d, t: now - 10 * MIN }, ab: 6 }, now));
        assert.deepEqual([z.kopf.startsWith('<b>Prognose in 6 bis 12 h</b> · Open-Meteo, abgerufen '), texte(z, 'Zeit'), texte(z, 'Regen %')],
          [true, zeit, regen], tz);
      }
      // p2Key direkt: der Stempel folgt dem Versatz der Antwort; ohne Versatz die Ortszeit (die doppelte «02:00» im Herbst,
      // im Frühling keine «02:00»)
      const key = (off, t) => k.p2Key(off === undefined ? {} : { utc_offset_seconds: off }, t);
      assert.deepEqual([3600, 7200, undefined].map((o) => [key(o, U(2026, 10, 25, 0)), key(o, U(2026, 10, 25, 1))]),
        [['2026-10-25T01:00', '2026-10-25T02:00'], ['2026-10-25T02:00', '2026-10-25T03:00'], ['2026-10-25T02:00', '2026-10-25T02:00']], tz);
      assert.deepEqual([3600, 7200, undefined].map((o) => [key(o, U(2026, 3, 29, 0)), key(o, U(2026, 3, 29, 1))]),
        [['2026-03-29T01:00', '2026-03-29T02:00'], ['2026-03-29T02:00', '2026-03-29T03:00'], ['2026-03-29T01:00', '2026-03-29T03:00']], tz);
    }
  });
  // Versatz nur als Zahl bis ±18 h; alles andere wie ohne Versatz. Keine Ausnahme, auch nicht mit unmöglicher Zeit
  const k = make(), t = Date.UTC(2026, 11, 8, 13, 0), ohne = k.p2Key({}, t);
  assert.equal(ohne, '2026-12-08T14:00');
  assert.deepEqual([0, 1800, 64800, -64800].map((off) => k.p2Key({ utc_offset_seconds: off }, t)),
    ['2026-12-08T13:00', '2026-12-08T13:30', '2026-12-09T07:00', '2026-12-07T19:00']);
  for (const off of ['3600', '', NaN, Infinity, -Infinity, null, undefined, true, false, 64801, -64801, 1e20, [3600], {}]) {
    assert.equal(k.p2Key({ utc_offset_seconds: off }, t), ohne, 'Versatz ' + String(off));
  }
  for (const d of [null, undefined, 0, '', 'x', 5, true, []]) assert.equal(k.p2Key(d, t), ohne, 'Antwort ' + String(d));
  for (const tt of [NaN, Infinity, 1e16, -1e16]) assert.equal(typeof k.p2Key({ utc_offset_seconds: 3600 }, tt), 'string', String(tt));
  // normaler Tag ohne Versatz: jede Zelle wie mit Versatz
  const mit = zerlege(strahl(k, {})), ohneZ = zerlege(strahl(k, { fc: { d: ohneVersatz(om48()), t: NOW - 10 * MIN } }));
  assert.deepEqual(ohneZ.zeilen, mit.zeilen);
  assert.deepEqual(texte(ohneZ, 'Regen %'), SOLL_A['Regen %']);
});

const BAND_STD = { titel: 'DABS', marke: '<i>M</i>', art: 'luft', fenster: [], hinweis: 'in den nächsten 6 h nichts aktiv', immer: false, ziel: 'dabs' };
test('Bänder: Fenster vor, in, über und nach der Achse, überlappend, anschliessend, unbrauchbar; Hinweis nur ohne Balken, immer auch daneben', () => {
  inZones(() => {
    const k = make();
    const band = (b) => zerlege(strahl(k, { baender: [Object.assign({}, BAND_STD, b)] })).baender[0];
    let b = band({ fenster: [[L(10, 0), L(14, 30)]] });
    assert.deepEqual(b, { knopf: true, ziel: 'dabs', label: '<i>M</i>DABS', spurZiel: 'dabs', balken: [], hin: 'in den nächsten 6 h nichts aktiv' });
    b = band({ fenster: [[L(15, 0), L(16, 0)]] });
    assert.deepEqual([b.balken, b.hin], [[{ th: false, l: '8.3', w: '16.7' }], null]);
    assert.deepEqual(band({ fenster: [[L(13, 0), L(22, 0)]] }).balken, [{ th: false, l: '0.0', w: '100.0' }], 'über die Achse: beschnitten');
    assert.deepEqual(band({ fenster: [[L(20, 30), L(22, 0)]] }).balken, [], 'nach der Achse');
    assert.deepEqual(band({ fenster: [[L(16, 0), L(17, 0)], [L(15, 0), L(16, 0)], [L(15, 30), L(16, 30)]] }).balken, [{ th: false, l: '8.3', w: '33.3' }],
      'überlappend und anschliessend: ein Balken');
    assert.deepEqual(band({ fenster: [[L(15, 0), L(16, 0)], [L(16, 0), L(17, 0)]] }).balken, [{ th: false, l: '8.3', w: '33.3' }],
      'nur anschliessend (Ende = Beginn): ein Balken');
    assert.deepEqual(band({ fenster: [[L(18, 0), L(19, 0)], [L(15, 0), L(15, 30)]] }).balken,
      [{ th: false, l: '8.3', w: '8.3' }, { th: false, l: '58.3', w: '16.7' }], 'getrennt: zwei, sortiert');
    b = band({ fenster: [null, [L(15, 0)], ['15:00', '16:00'], [L(16, 0), L(15, 0)], [NaN, L(16, 0)], [L(15, 0), L(15, 0)]] });
    assert.deepEqual([b.balken, b.hin], [[], 'in den nächsten 6 h nichts aktiv'], 'unbrauchbare Paare übersprungen');
    b = band({ fenster: [[L(15, 0), L(16, 0)]], immer: true, hinweis: 'Zeit nicht lesbar' });
    assert.deepEqual([b.balken.length, b.hin], [1, 'Zeit nicht lesbar'], 'immer: Hinweis auch neben dem Balken');
    assert.equal(band({ hinweis: '' }).hin, null, 'ohne Hinweis kein Text');
    b = band({ titel: 'Thermik', marke: '', art: 'th', ziel: 'wx', fenster: [[L(15, 0), L(16, 0)]], hinweis: 'nicht im Zeitraum' });
    assert.deepEqual(b, { knopf: true, ziel: 'wx', label: 'Thermik', spurZiel: 'wx', balken: [{ th: true, l: '8.3', w: '16.7' }], hin: null });
    b = band({ ziel: 'x" onclick="y' });
    assert.deepEqual([b.knopf, b.ziel, b.spurZiel, b.label], [false, null, null, '<i>M</i>DABS'], 'Ziel nur dabs, hb, wx');
    const zwei = zerlege(strahl(k, { baender: [BAND_STD, null, Object.assign({}, BAND_STD, { titel: 'ED-R 132', ziel: 'hb' })] })).baender;
    assert.deepEqual(zwei.map((x) => [x.label, x.ziel]), [['<i>M</i>DABS', 'dabs'], ['<i>M</i>ED-R 132', 'hb']], 'Reihenfolge, null übersprungen');
    // p2Teil direkt: Prozent der Achse, nur w > 0
    const A = k.p2Achse(NOW);
    assert.deepEqual(k.p2Teil([[L(14, 30), L(20, 30)]], A), [{ l: 0, w: 100 }]);
    assert.deepEqual(k.p2Teil([[L(17, 30), L(17, 30)]], A), []);
    assert.deepEqual(k.p2Teil(null, A), []);
  });
});

/* ── Ansicht «6 bis 12 h» (09.12.2026, Wunsch Hubert): o.ab 6 verschiebt die Achse um 6 h ── */
test('Ansicht 6 bis 12 h: Kopf, Spalten und Werte der Stunden 6 bis 12, kein «jetzt» (Spalte und Strich), Umschalter in beide ' +
  'Richtungen direkt nach dem Raster, auch ohne Prognose; jeder andere Wert von ab wie 0', () => {
  inZones(() => {
    const k = make();
    const h6 = strahl(k, { ab: 6 }), r6 = zerlege(h6);
    assert.deepEqual([r6.kopf, r6.alt, r6.labels], ['<b>Prognose in 6 bis 12 h</b> · Open-Meteo, abgerufen 14:30', false, LABELS_A]);
    assert.deepEqual(texte(r6, 'Zeit'), ['21', '22', '23', '00', '01', '02']);
    // Werte aus den Stunden 21 bis 02 der Antwort (Formeln von BASIS), nicht aus 15 bis 20
    assert.deepEqual(texte(r6, 'Wind kt'), ['130/5', '170/6', '210/7', '250/8', '290/4', '330/5']);
    assert.deepEqual(texte(r6, 'Böen kt'), ['8', '9', '10', '11', '12', '13']);
    assert.deepEqual(r6.zeilen.Zeit.map((c) => c.cls), Array(6).fill('p2-h p2-nacht'), 'keine Spalte «jetzt», alles nach dem Ende des Flugtags');
    assert.equal(r6.tag, '<div class="p2-dunkel" style="left:0.0%;width:100.0%"></div>', 'kein Strich: jetzt, Sonnenuntergang und Ende ausserhalb');
    assert.deepEqual(r6.weiter, { ab: '0', text: '◂ nächste 6 h' });
    assert.ok(h6.endsWith('</div></div>' + KNOPF0), 'zugeklappt: Umschalter zurück direkt nach dem Raster');
    // zurück: ab 0 wie bisher, Umschalter nach vorn
    const r0 = zerlege(strahl(k, { ab: 0 }));
    assert.deepEqual([r0.kopf, texte(r0, 'Zeit'), r0.weiter], ['<b>Prognose nächste 6 h</b> · Open-Meteo, abgerufen 14:30',
      ['15', '16', '17', '18', '19', '20'], { ab: '6', text: '6 bis 12 h ▸' }]);
    assert.equal(r0.zeilen.Zeit[0].cls, 'p2-h p2-jetzt');
    assert.ok(r0.tag.includes('<div class="p2-strich p2-now" style="left:2.8%"></div>'));
    // jeder andere Wert: genau dieselbe Ausgabe wie ohne ab
    for (const ab of [0, '6', 12, -6, true, null, undefined, NaN, '0']) {
      assert.equal(strahl(k, { ab }), strahl(k, {}), 'ab ' + String(ab));
      assert.equal(strahl(k, { ab, offen: true }), strahl(k, { offen: true }), 'ab ' + String(ab) + ' aufgeklappt');
    }
    // aufgeklappt: Umschalter vor den Legenden; veraltet mit «Stand»
    const auf6 = strahl(k, { ab: 6, offen: true });
    assert.ok(auf6.includes('</div></div>' + KNOPF0 + '<div class="p2-leg">Sonnenuntergang 16:39 · Flugtag bis 17:09</div><div class="p2-leg">'));
    assert.deepEqual(zerlege(auf6).labels, LABELS_A.concat(['Piste', '850 hPa', '700 hPa', '0 °C m']));
    assert.equal(zerlege(strahl(k, { ab: 6, fc: { d: om48(), t: NOW - 60 * MIN } })).kopf, '<b>Prognose in 6 bis 12 h</b> · Open-Meteo, veraltet, Stand 13:40');
    // ohne Prognose: Umschalter trotzdem da (sonst kein Weg zurück), Spalten verschoben, kein «jetzt»
    for (const fc of [null, { d: null, t: NOW }]) {
      const o6 = zerlege(strahl(k, { ab: 6, fc })), o0 = zerlege(strahl(k, { fc }));
      assert.deepEqual([o6.kopf, o6.labels, texte(o6, 'Zeit'), o6.weiter.ab], ['<b>Prognose: keine aktuellen Daten</b>', ['Zeit'],
        ['21', '22', '23', '00', '01', '02'], '0']);
      assert.ok(!o6.zeilen.Zeit.some((c) => c.cls.includes('p2-jetzt')) && !o6.tag.includes('p2-now'));
      assert.deepEqual([o0.weiter.ab, o0.zeilen.Zeit[0].cls.includes('p2-jetzt'), o0.tag.includes('p2-now')], ['6', true, true]);
    }
    assert.equal(make({ p2: { an: false } }).p2Zeitstrahl({ fc: { d: om48(), t: NOW }, sun: SUN, ende: ENDE, baender: [], offen: true, ab: 6 }, NOW), '');
  });
});

test('Ansicht 6 bis 12 h: Nacht und Zeile «Tag» auf der verschobenen Achse (10:00, Winter 20:00 und 22:00, Sommer 22:00), Bänder auch ' +
  'über Mitternacht, fehlende Stunden', () => {
  inZones(() => {
    const k = make();
    // 10:00: Achse 15:30 bis 21:30 mit Sonnenuntergang 16:39 und Ende 17:09, aber ohne Strich «jetzt»
    let r = zerlege(strahl(k, { ab: 6 }, L(10, 0)));
    assert.deepEqual([texte(r, 'Zeit'), nacht(r)], [['16', '17', '18', '19', '20', '21'], [false, false, true, true, true, true]]);
    assert.equal(r.tag, '<div class="p2-dunkel" style="left:27.5%;width:72.5%"></div><div class="p2-strich" style="left:19.2%"></div>' +
      '<div class="p2-strich p2-ende" style="left:27.5%"></div>');
    // Winter 20:00: Spalten 02 bis 07 des Folgetags, alle vor dem Sonnenaufgang (08:02), ganze Spur dunkel
    r = zerlege(strahl(k, { ab: 6 }, L(20, 0)));
    assert.deepEqual([texte(r, 'Zeit'), nacht(r), r.labels.length], [['02', '03', '04', '05', '06', '07'], Array(6).fill(true), 8]);
    assert.equal(r.tag, '<div class="p2-dunkel" style="left:0.0%;width:100.0%"></div>');
    for (const l of Object.keys(SOLL_A)) assert.ok(r.zeilen[l].every((c) => c.cls.includes('p2-nacht')), l + ' dunkel');
    // Winter 22:00: Spalten 04 bis 09, 08 noch Nacht (Aufgang 08:02), 09 hell; dunkel von 03:30 bis 08:02
    r = zerlege(strahl(k, { ab: 6 }, L(22, 0)));
    assert.deepEqual([texte(r, 'Zeit'), nacht(r)], [['04', '05', '06', '07', '08', '09'], [true, true, true, true, true, false]]);
    assert.equal(r.tag, '<div class="p2-dunkel" style="left:0.0%;width:75.6%"></div>');
    // Sommer 22:00 (Aufgang 05:28, Ende 21:55): Spalten 04 bis 09, 04 und 05 dunkel
    r = zerlege(strahl(k, { fc: null, ab: 6, sun: { rise: '05:28', set: '21:25' }, ende: { wort: 'Flugtag bis', min: 21 * 60 + 55 } }, S(22, 0)));
    assert.deepEqual([texte(r, 'Zeit'), nacht(r)], [['04', '05', '06', '07', '08', '09'], [true, true, false, false, false, false]]);
    assert.equal(r.tag, '<div class="p2-dunkel" style="left:0.0%;width:32.8%"></div>');
    // Bänder auf der Achse 20:30 bis 02:30 (jetzt 14:40)
    const band = (fenster, ab) => zerlege(strahl(k, { ab, baender: [Object.assign({}, BAND_STD, { fenster })] })).baender[0];
    assert.deepEqual([band([[L(21, 0), L(22, 0)]], 6).balken, band([[L(21, 0), L(22, 0)]], 6).hin], [[{ th: false, l: '8.3', w: '16.7' }], null]);
    assert.deepEqual(band([[L(23, 0), L(1, 0, 1)]], 6).balken, [{ th: false, l: '41.7', w: '33.3' }], 'über Mitternacht');
    assert.deepEqual(band([[L(20, 0), L(3, 0, 1)]], 6).balken, [{ th: false, l: '0.0', w: '100.0' }], 'über die Achse: beschnitten');
    assert.deepEqual([band([[L(15, 0), L(16, 0)]], 6).balken, band([[L(15, 0), L(16, 0)]], 6).hin], [[], 'in den nächsten 6 h nichts aktiv'],
      'vor der verschobenen Achse: kein Balken, Hinweis der Seite');
    assert.deepEqual(band([[L(15, 0), L(16, 0)]], 0).balken, [{ th: false, l: '8.3', w: '16.7' }], 'dasselbe Fenster in der Ansicht nächste 6 h');
    assert.deepEqual(band([[L(21, 0), L(22, 0)]], 0).balken, [], 'und umgekehrt');
    const th = zerlege(strahl(k, { ab: 6, baender: [Object.assign({}, BAND_TH, { fenster: [[L(11, 30), L(16, 30)]], hinweis: 'nicht im Zeitraum' })] }))
      .baender[0];
    assert.deepEqual([th.balken, th.hin], [[], 'nicht im Zeitraum'], 'Thermik von heute liegt vor der Achse');
    // fehlende Stunden: die 6 Stunden ab t0 müssen da sein, sonst «keine aktuellen Daten» (nur in dieser Ansicht)
    const keine = (o) => zerlege(strahl(k, o));
    assert.deepEqual([keine({ ab: 6, fc: { d: om48({ n: 26 }), t: NOW - 10 * MIN } }).kopf, keine({ fc: { d: om48({ n: 26 }), t: NOW - 10 * MIN } }).labels.length],
      ['<b>Prognose: keine aktuellen Daten</b>', 8], 'bis 09.12. 01:00: die Stunde 02 fehlt');
    assert.equal(keine({ ab: 6, fc: { d: om48({ n: 27 }), t: NOW - 10 * MIN } }).labels.length, 8, 'bis 02:00 reicht');
    assert.deepEqual([keine({ ab: 6, fc: { d: om48({ ab: 21 }), t: NOW - 10 * MIN } }).labels.length, keine({ fc: { d: om48({ ab: 21 }), t: NOW - 10 * MIN } }).kopf],
      [8, '<b>Prognose: keine aktuellen Daten</b>'], 'erst ab 21:00: nur die Ansicht 6 bis 12 h');
    const leer = keine({ ab: 6, fc: { d: om48({ n: 26 }), t: NOW - 10 * MIN } });
    assert.deepEqual([leer.labels, texte(leer, 'Zeit'), leer.weiter.ab, leer.tag.includes('p2-now')], [['Zeit'], ['21', '22', '23', '00', '01', '02'], '0', false]);
  });
});

test('Rot nur in den Zellen von Böen und Seitenwind, nie in einer Spur; Stil: Balken gelb, Thermik in der Akzentfarbe, kein #ef4444', () => {
  const k = make();
  const html = strahl(k, { offen: true, baender: [Object.assign({}, BAND_STD, { fenster: [[L(15, 0), L(16, 0)]] }),
    { titel: 'Thermik', marke: '', art: 'th', fenster: [[L(15, 0), L(18, 0)]], hinweis: '', ziel: 'wx' }] });
  assert.ok(html.includes(ROT), 'die erzeugte Antwort hat rote Zellen');
  const ohne = html.replace(/<div class="p2-l">(Böen kt|Seitenw\.)<\/div>(?:<div class="p2-z[^"]*"(?: style="color:#[0-9a-f]{6}")?>[^<]*<\/div>){6}/g, '');
  assert.ok(!/#ef4444|\bred\b/i.test(ohne), 'Rot ausserhalb der Zellen von Böen und Seitenwind');
  for (const m of html.matchAll(/<div class="p2-(?:balken|dunkel|strich)[^"]*" style="([^"]*)"/g)) {
    assert.ok(/^left:[0-9.]+%(;width:[0-9.]+%)?$/.test(m[1]), 'Spur nur mit Lage: ' + m[1]);
  }
  assert.ok(/\n    \.p2-balken \{[^}]*background: #f59e0b; \}/.test(STIL.text), 'Balken gelb');
  assert.ok(STIL.text.includes('\n    .p2-balken.p2-th { background: var(--accent); }'), 'Thermik in der Akzentfarbe');
  assert.ok(!/#ef4444|\bred\b/i.test(STIL.text), 'kein Rot im Stil');
});

test('Stil: Schrift, Zeilenhöhe, Spur und Beschriftung als Variablen an einer Stelle (Handy im @media-Block), Grundzustand ausgeblendet', () => {
  const t = STIL.text;
  const zeit = /\n    #p2-zeit \{ ([^}]*)\}/.exec(t);
  assert.ok(zeit, '#p2-zeit');
  for (const v of ['--p2-schrift', '--p2-zeile', '--p2-spur', '--p2-l']) {
    assert.ok(zeit[1].includes(v + ':'), v + ' in #p2-zeit');
    assert.ok(t.includes('var(' + v + ')'), v + ' wird verwendet');
  }
  assert.ok(/display: none;/.test(zeit[1]), 'ausgeblendet, bis p2Zeigen zeichnet');
  const handy = /\n    @media \(max-width: 600px\) \{\n      #p2-zeit \{ ([^}]*)\}\n    \}\n/.exec(t);
  assert.ok(handy && /--p2-schrift: [0-9.]+rem;/.test(handy[1]) && /--p2-l: [0-9.]+em;/.test(handy[1]), 'Handy-Werte im @media-Block');
  // Beschriftung mindestens --p2-l breit und so breit wie der längste Text (am iPhone war «▲ ED-R 132» abgeschnitten), dann 6 Spalten
  assert.ok(/\n    \.p2-raster \{ display: grid; grid-template-columns: minmax\(var\(--p2-l\), max-content\) repeat\(6, minmax\(0, 1fr\)\);/.test(t),
    'Raster: Beschriftung (wächst mit dem Text) + 6 Spalten');
  assert.ok(!/\.p2-raster \{[^}]*grid-template-columns: var\(--p2-l\)/.test(t), 'keine feste Breite der Beschriftung mehr');
  // eine Karte im Wetter-Panel wie .wx-card: Rundung aus --radius, keine eigene Höchstbreite (die hat das Panel)
  assert.ok(/border-radius: var\(--radius\);/.test(zeit[1]) && !/max-width/.test(zeit[1]), 'Karte wie .wx-card');
  assert.ok(/\n    \.p2-z \{ [^}]*white-space: nowrap; \}/.test(t), 'Zellen ohne Umbruch');
  // Umschalter der Ansicht (09.12.2026): klein (Schrift des Zeitstrahls), rechtsbündig, Akzentfarbe; als Tippziel mindestens
  // 28 px hoch und mit Polster links und oben
  const weiter = /\n    \.p2-weiter \{ ([^}]*)\}/.exec(t);
  assert.ok(weiter, '.p2-weiter');
  assert.ok(/display: block; margin: 0 0 0 auto;/.test(weiter[1]) && /text-align: right;/.test(weiter[1]), 'rechtsbündig');
  assert.ok(/color: var\(--accent\);/.test(weiter[1]) && /font: inherit;/.test(weiter[1]) && !/font-size/.test(weiter[1]), 'klein, Akzentfarbe');
  assert.ok(/min-height: (2[89]|[3-9]\d)px;/.test(weiter[1]) && /padding: [1-9]\d*px 0 [1-9]\d*px [1-9]\d*px;/.test(weiter[1]), 'Tippziel');
  assert.ok(t.includes('\n    .p2-leg a { color: var(--accent); text-decoration: none; }'), 'Link der Legende in der Akzentfarbe, ohne Unterstreichung');
});

test('p2Dabs: nur Einträge im Fluggebiet mit Kartengebiet (sec nicht 2, ausserhalb nicht ort/hoehe/zeit); unlesbare Fenster zählen als unklar', () => {
  const k = make(), t = (h, m) => '2026-12-08T' + pad(h) + ':' + pad(m || 0) + ':00+00:00';
  const e = (o) => Object.assign({ sec: 1, notam: 'W1/26', fenster: [[t(13), t(15)]], ausserhalb: null }, o);
  const r = k.p2Dabs({ eintraege: [
    e(), e({ ausserhalb: 'ort' }), e({ ausserhalb: 'hoehe' }), e({ ausserhalb: 'zeit' }), e({ sec: 2 }),
    e({ sec: undefined, fenster: [[t(16), t(17)], [t(18), t(18, 30)]] }),
    e({ ausserhalb: 'unbekannt', fenster: [['2026-12-08T19:00:00Z', '2026-12-08T20:00:00Z']] }),
    e({ fenster: [['x', t(15)]] }), e({ fenster: [] }), e({ fenster: undefined }), e({ fenster: [[Date.UTC(2026, 11, 8, 13), Date.UTC(2026, 11, 8, 14)]] }),
    e({ fenster: [[t(15), t(15)]] }), e({ fenster: [[t(15), t(16)], 'kaputt'] }), e({ sec: 2, fenster: [] }), e({ ausserhalb: 'ort', fenster: 'x' }),
    null, 'x', [1]
  ] });
  const U = (h, m) => Date.UTC(2026, 11, 8, h, m || 0);
  assert.deepEqual(r.fenster, [[U(13), U(15)], [U(16), U(17)], [U(18), U(18, 30)], [U(19), U(20)]]);
  assert.equal(r.unklar, 6, 'unlesbar, leer, fehlt, Zahl statt Text, Ende nicht nach Beginn, ein kaputtes Paar');
  for (const c of [null, undefined, 'x', [], {}, { eintraege: 'x' }, { eintraege: [] }]) assert.deepEqual(k.p2Dabs(c), { fenster: [], unklar: 0 });
});

// Legende seit 09.12.2026 kurz (Wunsch Hubert): ein Satz mit Link zu Open-Meteo, keine Zahlen und keine Höhen, also in m und
// ft und mit jedem P2.tsd gleich
const LINK_OM = '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>';
const LEG = 'Prognose von ' + LINK_OM + ' für den Platz, keine Messung. Gelber Balken: Luftraum aktiv gemeldet, antippen für ' +
  'Einzelheiten. Ersetzt keine Flugplanung.';
// mit einem Band art 'th' (Thermik) zusätzlich vor dem letzten Satz
const LEG_TH = 'Prognose von ' + LINK_OM + ' für den Platz, keine Messung. Gelber Balken: Luftraum aktiv gemeldet, antippen für ' +
  'Einzelheiten. Blauer Balken: Thermik erwartet. Ersetzt keine Flugplanung.';
const BAND_TH = { titel: 'Thermik', marke: '', art: 'th', fenster: [], hinweis: 'heute keine erwartet', immer: false, ziel: 'wx' };
test('Texte wörtlich: Kopf, Mehr/Weniger, aria-expanded, Umschalter nach dem Raster, Zeile Sonnenuntergang mit und ohne Ende (Wort ' +
  'maskiert), kurze Legende mit Link, blauer Balken nur mit Thermik-Band; kein Eszett, keine «Jetzt»-Zeile', () => {
  for (const hoehe of ['m', 'ft']) {
    const k = make({ p2: { hoehe } });
    const kopf = (offen) => '<button type="button" class="p2-kopf" aria-expanded="' + offen + '"><span><b>Prognose nächste 6 h</b> · Open-Meteo, ' +
      'abgerufen 14:30</span><span class="p2-auf">' + (offen ? 'Weniger ▴' : 'Mehr ▾') + '</span></button><div class="p2-raster">';
    const zu = strahl(k, {}), auf = strahl(k, { offen: true });
    assert.ok(zu.startsWith(kopf(false)) && zu.endsWith('</div></div>' + KNOPF6) && !zu.includes('p2-leg'),
      'zugeklappt ohne Legende, endet mit dem Umschalter direkt nach dem Raster');
    assert.ok(auf.startsWith(kopf(true)), 'aufgeklappt');
    assert.deepEqual(zerlege(auf).leg, ['Sonnenuntergang 16:39 · Flugtag bis 17:09', LEG]);
    assert.ok(auf.endsWith('</div></div>' + KNOPF6 + '<div class="p2-leg">Sonnenuntergang 16:39 · Flugtag bis 17:09</div><div class="p2-leg">' + LEG +
      '</div>'), 'aufgeklappt: Raster, Umschalter, dann die Legende');
    assert.deepEqual(zerlege(strahl(k, { offen: true, ende: null })).leg, ['Sonnenuntergang 16:39', LEG], 'ohne Ende nur der Sonnenuntergang');
    assert.deepEqual(zerlege(strahl(k, { offen: true, ende: { wort: 'Betriebsschluss', min: 17 * 60 + 15 } })).leg,
      ['Sonnenuntergang 16:39 · Betriebsschluss 17:15', LEG], 'LSZK: Wort aus ende.wort');
    assert.deepEqual(zerlege(strahl(k, { offen: true, sun: null })).leg, [LEG], 'ohne Sonnenzeiten keine erste Zeile');
    assert.ok(strahl(k, { fc: null }).startsWith('<button type="button" class="p2-kopf" aria-expanded="false"><span><b>Prognose: keine aktuellen ' +
      'Daten</b></span><span class="p2-auf">Mehr ▾</span></button><div class="p2-raster"><div class="p2-l">Zeit</div>'));
    // blauer Balken nur mit einem Band art 'th' (auch ohne Balken); Luftraum-Bänder allein ändern die Legende nicht
    assert.deepEqual(zerlege(strahl(k, { offen: true, baender: [BAND_STD, BAND_TH] })).leg, ['Sonnenuntergang 16:39 · Flugtag bis 17:09', LEG_TH]);
    assert.deepEqual(zerlege(strahl(k, { offen: true, baender: [Object.assign({}, BAND_TH, { fenster: [[L(15, 0), L(17, 0)]] })] })).leg[1], LEG_TH);
    assert.deepEqual(zerlege(strahl(k, { offen: true, baender: [BAND_STD, Object.assign({}, BAND_STD, { titel: 'ED-R 132', ziel: 'hb' })] })).leg[1], LEG);
    assert.deepEqual(zerlege(strahl(k, { offen: true, baender: [] })).leg[1], LEG, 'ohne Bänder: ohne blauen Balken');
    assert.deepEqual(zerlege(strahl(k, { offen: true, baender: [BAND_TH], ab: 6 })).leg[1], LEG_TH, 'Ansicht 6 bis 12 h: gleiche Legende');
    // ende.wort ist Text der Seite: maskiert, keine Zeichenkette ergibt nichts
    assert.deepEqual(zerlege(strahl(k, { offen: true, ende: { wort: '<b>Schluss</b> & "x"', min: 17 * 60 + 15 } })).leg[0],
      'Sonnenuntergang 16:39 · &lt;b&gt;Schluss&lt;/b&gt; &amp; &quot;x&quot; 17:15');
    assert.deepEqual(zerlege(strahl(k, { offen: true, ende: { wort: 42, min: 17 * 60 + 15 } })).leg[0], 'Sonnenuntergang 16:39 ·  17:15');
    // Legende unabhängig von P2.tsd (LSZK "'"): keine Zahl darin, die ein Trennzeichen bräuchte
    for (const tsd of ["'", '.', undefined]) {
      assert.deepEqual(zerlege(strahl(make({ p2: { hoehe, tsd } }), { offen: true, baender: [BAND_TH] })).leg[1], LEG_TH, 'tsd ' + tsd);
    }
  }
  // Link: genau einer, auf open-meteo.com, neues Fenster ohne Zugriff auf die Seite; sonst keine Ziffer, keine Höhe, kein Wort aus
  // der alten langen Legende
  for (const t of [LEG, LEG_TH]) {
    assert.equal(t.split('<a ').length - 1, 1, 'genau ein Link');
    const ohneLink = t.replace(LINK_OM, 'Open-Meteo');
    assert.ok(!/[<>]/.test(ohneLink), 'sonst kein HTML');
    assert.ok(!/\d|\b(ft|m|MSL|hPa|kt)\b|Nullgrad|Seitenwind|Strich|blauer Strich|Wetter-Panel/.test(ohneLink), 'keine Zahl, Höhe oder Erklärung: ' + ohneLink);
  }
  const k = make();
  assert.deepEqual([k.p2Esc('a<b>&"c\'d'), k.p2Esc(''), k.p2Esc(42), k.p2Esc(null), k.p2Esc(undefined)], ['a&lt;b&gt;&amp;&quot;c\'d', '', '', '', '']);
  assert.ok(!(K2.text + STIL.text).includes(String.fromCharCode(0xdf)), 'kein Eszett (Schweizer Rechtschreibung)');
  assert.ok(!/Jetzt|brf-jetzt|p1Jetzt/.test(K2.text + STIL.text), 'kein Bezug auf die «Jetzt»-Zeile');
});

/* ── Verlauf ── */
const VP = (min, kt, boe, spread) => ({ t: NOW + min * MIN, kt, boe, spread });
function svg(html) {
  return {
    linien: [...html.matchAll(/<polyline class="(p2-vl-[wbs])" points="([^"]*)"\/>/g)].map((m) => [m[1], m[2]]),
    punkte: [...html.matchAll(/<circle class="(p2-vl-p[wbs])" cx="([0-9.]+)" cy="([0-9.]+)" r="1.5"\/>/g)].map((m) => [m[1], m[2], m[3]]),
    texte: [...html.matchAll(/<text class="p2-vl-t" x="([0-9.]+)" y="(\d+)" text-anchor="(\w+)">([^<]*)<\/text>/g)].map((m) => [m[1], m[2], m[3], m[4]]),
    zeilen: [...html.matchAll(/<div class="p2-vl-text">([^<]*)<\/div>/g)].map((m) => m[1])
  };
}
const LEGENDE_VL = 'Linie: Wind · gestrichelt: Böen · unten: Spread';   // seit 09.12.2026 kurz (Wunsch Hubert)
test('p2Verlauf: 0, 2, 3 und 37 Punkte; SVG, Achse, Skalen, Text «zuletzt …» wörtlich; in fünf Zeitzonen', () => {
  inZones(() => {
    const k = make();
    assert.deepEqual(k.p2Verlauf([], NOW), { html: '', n: 0 });
    assert.deepEqual(k.p2Verlauf(null, NOW), { html: '', n: 0 });
    assert.deepEqual(k.p2Verlauf([VP(-10, 5, 8, 2), VP(-5, 6, 9, 2)], NOW), { html: '<div class="p2-vl-text">Verlauf: noch zu wenige Messwerte</div>', n: 2 });
    const drei = k.p2Verlauf([VP(0, 7, 12, 1.96), VP(-10, 5, 8, 2), VP(-5, 6, 9, 2.25)], NOW);
    assert.equal(drei.n, 3);
    assert.ok(drei.html.startsWith('<svg class="p2-vl-svg" viewBox="0 0 320 132" width="100%" role="img" aria-label="Verlauf Wind, Böen und Spread der letzten 3 Stunden">' +
      '<line class="p2-vl-achse" x1="34" y1="66" x2="314" y2="66"/><line class="p2-vl-achse" x1="34" y1="118" x2="314" y2="118"/>'));
    const s = svg(drei.html);
    assert.deepEqual(s.linien, [['p2-vl-b', '298.4,35.1 306.2,31.2 314.0,19.6'], ['p2-vl-w', '298.4,46.7 306.2,42.8 314.0,38.9'],
      ['p2-vl-s', '298.4,104.4 306.2,102.7 314.0,104.7']]);
    assert.deepEqual(s.texte, [['30', '11', 'end', '15 kt'], ['30', '69', 'end', '0'], ['30', '87', 'end', '5 K'], ['30', '121', 'end', '0'],
      ['34.0', '130', 'start', '−3 h'], ['127.3', '130', 'middle', '−2 h'], ['220.7', '130', 'middle', '−1 h'], ['314.0', '130', 'end', 'jetzt']]);
    assert.deepEqual(s.zeilen, ['zuletzt 14:40: Wind 7 kt, Böen 12 kt, Spread 2,0 K', LEGENDE_VL]);
    const voll = [];
    for (let i = 0; i <= 36; i++) voll.push(VP(-180 + 5 * i, 5 + (i % 4), 11 + (i % 4), 2 + (i % 3) * 0.5));
    const v = k.p2Verlauf(voll, NOW), sv = svg(v.html);
    assert.equal(v.n, 37);
    assert.deepEqual(sv.linien.map((l) => [l[0], l[1].split(' ').length]), [['p2-vl-b', 37], ['p2-vl-w', 37], ['p2-vl-s', 37]]);
    assert.ok(sv.linien[1][1].startsWith('34.0,') && sv.linien[1][1].includes(' 314.0,'), 'von −3 h bis jetzt');
    assert.deepEqual(sv.texte.slice(0, 4).map((x) => x[3]), ['15 kt', '0', '5 K', '0']);
    assert.deepEqual(sv.zeilen, ['zuletzt 14:40: Wind 5 kt, Böen 11 kt, Spread 2,0 K', LEGENDE_VL]);
  });
});

test('p2Verlauf: Lücke über 25 min trennt die Linie, Einzelpunkt als Kreis, Zeitfenster −3 h 05 bis +5 min, Spread, Skalen, doppelte Zeiten, ' +
  'Bereich Wind 0–150 kt und Böe 0–200 kt', () => {
  const k = make();
  const zahl = (pts, kk) => svg((kk || k).p2Verlauf(pts, NOW).html);
  // Lücke 30 min: zwei Linien je Grösse; genau 25 min: eine; 25 min + 1 ms: zwei
  let s = zahl([VP(-90, 5, 9, 2), VP(-85, 5, 9, 2), VP(-80, 5, 9, 2), VP(-50, 6, 9, 2), VP(-45, 6, 9, 2), VP(-40, 6, 9, 2)]);
  assert.deepEqual(s.linien.map((l) => l[0]), ['p2-vl-b', 'p2-vl-b', 'p2-vl-w', 'p2-vl-w', 'p2-vl-s', 'p2-vl-s']);
  s = zahl([VP(-80, 5, 9, 2), VP(-55, 5, 9, 2), VP(-30, 5, 9, 2)]);
  assert.deepEqual([s.linien.length, s.punkte.length], [3, 0], 'genau 25 min: keine Lücke');
  s = zahl([VP(-80, 5, 9, 2), { t: NOW - 55 * MIN + 1, kt: 5, boe: 9, spread: 2 }, VP(-50, 5, 9, 2), VP(-45, 5, 9, 2)]);
  assert.deepEqual([s.linien.length, s.punkte.length], [3, 3], '25 min + 1 ms: Einzelpunkt vor der Lücke als Kreis je Grösse');
  assert.equal(zahl([VP(-90, 5, 9, 2), VP(-85, 5, 9, 2), VP(-50, 6, 9, 2), VP(-45, 6, 9, 2)], make({ p2: { luecke: 40 } })).linien.length, 3, 'P2.luecke');
  // Einzelpunkt: Kreis mit r 1,5 in der Klasse der Grösse (Skala 10 kt: Wind 5 auf y 37)
  s = zahl([VP(-120, 5, 9, 2), VP(-60, 6, 10, 3), VP(-55, 6, 10, 3), VP(-50, 6, 10, 3)]);
  assert.deepEqual(s.punkte.map((p) => p[0]), ['p2-vl-pb', 'p2-vl-pw', 'p2-vl-ps']);
  assert.deepEqual(s.punkte[1].slice(1), ['127.3', '37.0']);
  // Zeitfenster: −185 min gilt noch (am linken Rand), 1 ms älter nicht; +5 min gilt (am rechten Rand), 1 ms später nicht
  const r = k.p2Verlauf([{ t: NOW - 185 * MIN - 1, kt: 9 }, { t: NOW - 185 * MIN, kt: 5 }, { t: NOW - 180 * MIN, kt: 5 }, VP(0, 7),
    { t: NOW + 5 * MIN, kt: 8 }, { t: NOW + 5 * MIN + 1, kt: 9 }], NOW);
  assert.equal(r.n, 4);
  assert.deepEqual(svg(r.html).linien, [['p2-vl-w', '34.0,37.0 34.0,37.0'], ['p2-vl-w', '314.0,25.4 314.0,19.6']]);
  assert.deepEqual(svg(r.html).zeilen[0], 'zuletzt 14:45: Wind 8 kt');
  // Spread negativ -> 0, fehlt -> keine Ecke; nur eine Böe -> Kreis, Böen der letzten Messung fehlen -> nicht im Text;
  // Skalen auf 5 kt bzw. 1 K aufgerundet
  s = zahl([VP(-20, 12, 21, -0.4), VP(-10, 11, null, 6.2), VP(0, 6, null, null)]);
  assert.deepEqual(s.linien.map((l) => l[0]), ['p2-vl-w', 'p2-vl-s']);
  assert.deepEqual(s.punkte.map((p) => p[0]), ['p2-vl-pb']);
  assert.deepEqual(s.linien[1][1].split(' ').map((p) => p.split(',')[1]), ['118.0', '87.9']);
  assert.deepEqual(s.texte.slice(0, 4).map((x) => x[3]), ['25 kt', '0', '7 K', '0']);
  assert.deepEqual(s.zeilen[0], 'zuletzt 14:40: Wind 6 kt');
  // unbrauchbare Punkte weg, unsortiert sortiert, gleiche Zeit nur einmal (die erste)
  const u = k.p2Verlauf([null, { t: 'x', kt: 5 }, { t: NOW, kt: '5' }, { t: NaN, kt: 5 }, VP(-5, 6), VP(-10, 5), VP(-10, 9), VP(0, 7)], NOW);
  assert.equal(u.n, 3);
  assert.deepEqual(svg(u.html).linien, [['p2-vl-w', '298.4,37.0 306.2,31.2 314.0,25.4']]);
  // Bereich wie der Job: Wind 0 bis 150 kt (sonst Punkt weg), Böe 0 bis 200 kt (sonst ohne Böe); Grenzen gelten noch
  const g = k.p2Verlauf([VP(-20, 0, -0.1, 2), VP(-15, -0.1, 9, 2), VP(-10, 150, 200, 2), VP(-8, 150.1, 9, 2), VP(-5, 6, 200.1, 2),
    VP(-3, 539, 9, 2), { t: NOW - 2 * MIN, kt: Infinity, boe: 9, spread: 2 }, VP(0, 7, 12, 2)], NOW);
  assert.equal(g.n, 4, 'Wind 0, 150, 6 und 7 kt');
  const gs = svg(g.html);
  assert.deepEqual(gs.linien.map((l) => [l[0], l[1].split(' ').length]), [['p2-vl-b', 2], ['p2-vl-w', 4], ['p2-vl-s', 4]], 'Böen 200 und 12 kt');
  assert.deepEqual([gs.texte[0][3], gs.zeilen[0]], ['200 kt', 'zuletzt 14:40: Wind 7 kt, Böen 12 kt, Spread 2,0 K']);
  // Stand der Station mit unmöglichem Wert (wspeed «-3» bzw. «999»): weg, die Linie bleibt in der Skala der übrigen Punkte
  for (const kt of [-1.6, 539.4]) {
    const w = k.p2Verlauf([VP(-15, 5, 9, 2), VP(-10, 6, 9, 2), VP(-5, 7, 9, 2), VP(0, kt, 16.2, 1)], NOW);
    assert.deepEqual([w.n, svg(w.html).texte[0][3], svg(w.html).zeilen[0]], [3, '10 kt', 'zuletzt 14:35: Wind 7 kt, Böen 9 kt, Spread 2,0 K'], String(kt));
  }
  assert.deepEqual(make({ p2: { an: false } }).p2Verlauf([VP(-10, 5), VP(-5, 6), VP(0, 7)], NOW), { html: '', n: 0 }, 'Notschalter');
});
