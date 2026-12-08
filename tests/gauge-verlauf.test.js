// Job EDSF (Paket 2, Etappe E2, Plan vom 08.12.2026, Abschnitt 4.3): scripts/gauge_verlauf.js hängt den Stand aus
// gauge-data.txt an data/gauge_verlauf.json an und kürzt auf gut 3 Stunden.
// Geprüft werden die reine Funktion lauf({ gaugeText, prevText, now }) und punktAus(gauge, now), dazu der echte Aufruf
// «node scripts/gauge_verlauf.js» in einer Kopie unter dem Temp-Ordner (nie im Repo; data/ des Repos bleibt unberührt).
// Fixtures: tests/fixtures/paket2/gauge_normal.txt (gauge-data.txt vom 08.12.2026, 17:10 UTC, bytegleich kopiert) und
// tests/fixtures/gauge_sensorausfall_2026-12-08.json (13:30 UTC, SensorContactLost «1»).
// Zahlen- und Zeitregeln wie edsfNum und edsfTimeMs der Seite: der Vergleich liest beide Funktionen aus index.html.
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SKRIPT = path.join(ROOT, 'scripts', 'gauge_verlauf.js');
const { lauf, punktAus } = require(SKRIPT);
const datei = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const MIN = 60000;
const NORMAL_TEXT = datei('tests/fixtures/paket2/gauge_normal.txt');
const AUSFALL_TEXT = datei('tests/fixtures/gauge_sensorausfall_2026-12-08.json');
const NORMAL = JSON.parse(NORMAL_TEXT);
const AUSFALL = JSON.parse(AUSFALL_TEXT);
const T0 = Date.UTC(2026, 11, 8, 17, 10, 0);      // timeUTC der Fixture «2026,12,08,17,10,00»
const NOW = T0 + 4 * MIN;                          // der Job läuft 4 min nach der Messung
const KOPF = '{"schema_version":1,"quelle":"gauge-data.txt","punkte":[';
// Punkt der Fixture: wspeed 3 km/h → 1,6 kt; wgust 5 km/h → 2,7 kt; temp «-1,7»; dew «-2,5»
const P0 = '{"t_utc":"2026-12-08T17:10:00Z","wind_kt":1.6,"boe_kt":2.7,"temp_c":-1.7,"dew_c":-2.5}';
const P0_OBJ = JSON.parse(P0);

const p2 = (n) => String(n).padStart(2, '0');
const zeitUTC = (ms) => {
  const d = new Date(ms);
  return [d.getUTCFullYear(), p2(d.getUTCMonth() + 1), p2(d.getUTCDate()), p2(d.getUTCHours()), p2(d.getUTCMinutes()),
    p2(d.getUTCSeconds())].join(',');
};
const iso = (ms) => new Date(ms).toISOString().slice(0, 19) + 'Z';
// gauge-data.txt als Text: die Fixture mit geänderten Feldern
const gauge = (over) => JSON.stringify(Object.assign({}, NORMAL, over));
const gaugeUm = (ms, over) => gauge(Object.assign({ timeUTC: zeitUTC(ms) }, over));
const mit = (over) => Object.assign({}, NORMAL, over);
// Verlaufsdatei aus Punkten in der Form der Datei
const text = (punkte) => JSON.stringify({ schema_version: 1, quelle: 'gauge-data.txt', punkte }) + '\n';
const pkt = (ms, windKt, extra) => Object.assign({ t_utc: iso(ms), wind_kt: windKt, boe_kt: null, temp_c: null, dew_c: null }, extra);
const punkte = (r) => JSON.parse(r.text).punkte;
const erster = () => lauf({ gaugeText: NORMAL_TEXT, prevText: null, now: NOW }).text;

test('Fixtures: gauge_normal.txt ist der Stand vom 08.12.2026, 17:10 UTC; Sensorausfall-Fixture mit SensorContactLost «1»', () => {
  assert.deepEqual([NORMAL.timeUTC, NORMAL.SensorContactLost, NORMAL.windunit, NORMAL.tempunit, NORMAL.wspeed, NORMAL.wgust,
    NORMAL.temp, NORMAL.dew], ['2026,12,08,17,10,00', '0', 'km/h', 'C', '3', '5', '-1,7', '-2,5']);
  assert.deepEqual([AUSFALL.timeUTC, AUSFALL.SensorContactLost, AUSFALL.wspeed, AUSFALL.wgust, AUSFALL.temp],
    ['2026,12,08,13,30,00', '1', '   - -', '0', '   - -']);
});

test('punktAus: Fixture → 1,6 kt, Böe 2,7 kt, Temperatur und Taupunkt wie gemessen; Zeit als t_utc ohne Millisekunden', () => {
  assert.deepEqual(punktAus(NORMAL, NOW), P0_OBJ);
  assert.deepEqual(punktAus(mit({ timeUTC: '2026,12,08,17,10' }), NOW), P0_OBJ, 'Sekunden dürfen fehlen');
  assert.equal(punktAus(mit({ timeUTC: '2026,12,08,17,10,30' }), NOW).t_utc, '2026-12-08T17:10:30Z');
});

test('Erster Lauf ohne Datei: ein Punkt, eine Zeile JSON plus LF (byteweise), Meldung', () => {
  const r = lauf({ gaugeText: NORMAL_TEXT, prevText: null, now: NOW });
  assert.equal(r.text, KOPF + P0 + ']}\n');
  assert.equal(r.geaendert, true);
  assert.equal(r.meldung, 'Verlauf: neuer Punkt 2026-12-08T17:10:00Z (Wind 1,6 kt), 1 Punkt, Datei wird geschrieben.');
  const b = Buffer.from(r.text, 'utf8');
  assert.equal(b.length, r.text.length, 'nur ASCII');
  assert.equal(b.indexOf(0x0d), -1, 'kein CR');
  assert.equal(b.indexOf(0x0a), b.length - 1, 'genau ein LF, am Schluss');
  assert.notEqual(b[0], 0xef, 'kein BOM');
});

test('Gleicher Stand zweimal: kein doppelter Punkt, geaendert false, Text gleich', () => {
  const vorher = erster();
  const r = lauf({ gaugeText: NORMAL_TEXT, prevText: vorher, now: NOW + 5 * MIN });
  assert.deepEqual([r.geaendert, r.text], [false, vorher]);
  assert.equal(r.meldung, 'Verlauf: kein neuer Punkt (Stand 2026-12-08T17:10:00Z nicht jünger als der letzte Punkt), 1 Punkt, ' +
    'Datei unverändert.');
  // gleiche Zeit, andere Werte: auch kein zweiter Punkt
  const r2 = lauf({ gaugeText: gauge({ wspeed: '20', temp: '0,5' }), prevText: vorher, now: NOW + 5 * MIN });
  assert.deepEqual([r2.geaendert, r2.text], [false, vorher]);
});

test('Neuer Stand wird angehängt (aufsteigend), älterer Stand nicht', () => {
  const r = lauf({ gaugeText: gaugeUm(T0 + 10 * MIN, { wspeed: '12,6', wgust: '20.4', temp: '-1,8', dew: '-2,6' }), prevText: erster(),
    now: T0 + 14 * MIN });
  assert.equal(r.geaendert, true);
  assert.equal(r.text, KOPF + P0 + ',{"t_utc":"2026-12-08T17:20:00Z","wind_kt":6.8,"boe_kt":11,"temp_c":-1.8,"dew_c":-2.6}]}\n');
  assert.match(r.meldung, /^Verlauf: neuer Punkt 2026-12-08T17:20:00Z \(Wind 6,8 kt\), 2 Punkte, Datei wird geschrieben\.$/);
  // danach ein älterer Stand (17:00): kein Punkt, Datei unverändert
  const r2 = lauf({ gaugeText: gaugeUm(T0 - 10 * MIN), prevText: r.text, now: T0 + 19 * MIN });
  assert.deepEqual([r2.geaendert, r2.text], [false, r.text]);
  assert.match(r2.meldung, /kein neuer Punkt \(Stand 2026-12-08T17:00:00Z nicht jünger als der letzte Punkt\)/);
  // älterer Stand gegenüber einer Datei mit einem Punkt dazwischen: auch nicht einsortiert
  const r3 = lauf({ gaugeText: gaugeUm(T0 + 5 * MIN), prevText: r.text, now: T0 + 19 * MIN });
  assert.deepEqual([r3.geaendert, r3.text], [false, r.text]);
});

test('Sensorausfall (Fixture vom 08.12.2026): kein Punkt, Datei unverändert; ohne Datei wird keine angelegt', () => {
  const nowA = Date.UTC(2026, 11, 8, 13, 34);
  assert.equal(punktAus(AUSFALL, nowA), null);
  const vorher = text([pkt(Date.UTC(2026, 11, 8, 13, 20), 3.2, { boe_kt: 5.4, temp_c: -0.2, dew_c: -0.9 })]);
  const r = lauf({ gaugeText: AUSFALL_TEXT, prevText: vorher, now: nowA });
  assert.deepEqual([r.geaendert, r.text], [false, vorher]);
  assert.equal(r.meldung, 'Verlauf: kein neuer Punkt (Sensorausfall, SensorContactLost 1), 1 Punkt, Datei unverändert.');
  const r0 = lauf({ gaugeText: AUSFALL_TEXT, prevText: null, now: nowA });
  assert.equal(r0.geaendert, false);
  assert.match(r0.meldung, /0 Punkte, keine Datei angelegt\.$/);
});

test('SensorContactLost «1» mit Werten, die noch gültig aussehen (Werte stehen): kein Punkt', () => {
  assert.equal(punktAus(mit({ SensorContactLost: '1' }), NOW), null);
  assert.equal(punktAus(mit({ SensorContactLost: 1 }), NOW), null, 'als Zahl');
  assert.deepEqual(punktAus(mit({ SensorContactLost: '0' }), NOW), P0_OBJ);
  const ohne = mit({});
  delete ohne.SensorContactLost;
  assert.deepEqual(punktAus(ohne, NOW), P0_OBJ, 'Feld fehlt: wie die Seite kein Ausfall');
  const r = lauf({ gaugeText: gaugeUm(T0 + 10 * MIN, { SensorContactLost: '1' }), prevText: erster(), now: T0 + 14 * MIN });
  assert.deepEqual([r.geaendert, r.text], [false, erster()]);
  assert.match(r.meldung, /Sensorausfall/);
});

test('Kaputte, fehlende oder fremde gauge-data.txt: kein Punkt, Datei unverändert', () => {
  const vorher = erster();
  for (const [g, grund] of [['{ "timeUTC": "2026,12,08,17,20,00", ', 'kein gültiges JSON'], ['', 'kein gültiges JSON'],
    ['<html><body>404</body></html>', 'kein gültiges JSON'], [null, 'gauge-data.txt fehlt'], [undefined, 'gauge-data.txt fehlt'],
    ['[]', 'kein Objekt'], ['null', 'kein Objekt'], ['42', 'kein Objekt'], ['"text"', 'kein Objekt']]) {
    const r = lauf({ gaugeText: g, prevText: vorher, now: NOW + 10 * MIN });
    assert.deepEqual([r.geaendert, r.text], [false, vorher], String(g));
    assert.ok(r.meldung.includes(grund), r.meldung);
  }
  for (const g of [[], null, 42, 'text', undefined]) assert.equal(punktAus(g, NOW), null, String(g));
});

test('Kaputte oder fremde Verlaufsdatei: Neuaufbau mit dem neuen Punkt; ohne neuen Punkt gültige leere Datei', () => {
  for (const prev of ['', '{', '{kaputt', 'null', '[]', '"x"', '42', '{"schema_version":2,"quelle":"gauge-data.txt","punkte":[]}',
    '{"schema_version":"1","quelle":"gauge-data.txt","punkte":[]}', '{"schema_version":1,"punkte":{}}', '{"schema_version":1}',
    '{"punkte":[]}']) {
    const r = lauf({ gaugeText: NORMAL_TEXT, prevText: prev, now: NOW });
    assert.deepEqual([r.text, r.geaendert], [KOPF + P0 + ']}\n', true], prev);
    assert.match(r.meldung, /bestehende Datei unlesbar oder falsches Schema, Neuaufbau/, prev);
  }
  // kaputte Datei und Sensorausfall, kaputte Datei und kaputte gauge-data.txt: die kaputte Datei wird durch eine gültige leere ersetzt
  for (const g of [AUSFALL_TEXT, '{kaputt']) {
    const r = lauf({ gaugeText: g, prevText: '{kaputt', now: NOW });
    assert.deepEqual([r.text, r.geaendert], [KOPF + ']}\n', true]);
  }
  // gültiges Schema, aber «quelle» fehlt: kein Neuaufbau, Punkte bleiben, Kopf wird ergänzt
  const r = lauf({ gaugeText: AUSFALL_TEXT, prevText: '{"schema_version":1,"punkte":[' + P0 + ']}\n', now: NOW });
  assert.deepEqual([r.text, r.geaendert], [KOPF + P0 + ']}\n', true]);
  assert.doesNotMatch(r.meldung, /Neuaufbau/);
});

test('BOM in gauge-data.txt und in der Verlaufsdatei: gelesen, geschrieben wird ohne BOM, danach stabil', () => {
  const BOM = '﻿';
  const r1 = lauf({ gaugeText: BOM + NORMAL_TEXT, prevText: null, now: NOW });
  assert.equal(r1.text, KOPF + P0 + ']}\n');
  const r2 = lauf({ gaugeText: NORMAL_TEXT, prevText: BOM + r1.text, now: NOW + 5 * MIN });
  assert.deepEqual([r2.text, r2.geaendert], [r1.text, true]);
  assert.doesNotMatch(r2.meldung, /Neuaufbau/);
  const r3 = lauf({ gaugeText: BOM + NORMAL_TEXT, prevText: r2.text, now: NOW + 10 * MIN });
  assert.equal(r3.geaendert, false);
});

test('Falsche Einheit: Wind nicht km/h → kein Punkt; Temperatur nicht °C → Temperatur und Taupunkt null', () => {
  for (const u of ['m/s', 'kt', 'mph', 'KM/H', 'km/h ', ' km/h', '', null, undefined, 1]) {
    assert.equal(punktAus(mit({ windunit: u }), NOW), null, String(u));
  }
  const ohne = mit({});
  delete ohne.windunit;
  assert.equal(punktAus(ohne, NOW), null, 'windunit fehlt');
  for (const u of ['F', 'c', '°C', 'C ', '', undefined]) {
    assert.deepEqual(punktAus(mit({ tempunit: u }), NOW), Object.assign({}, P0_OBJ, { temp_c: null, dew_c: null }), String(u));
  }
  const vorher = erster();
  const r = lauf({ gaugeText: gaugeUm(T0 + 10 * MIN, { windunit: 'm/s' }), prevText: vorher, now: T0 + 14 * MIN });
  assert.deepEqual([r.geaendert, r.text], [false, vorher]);
  assert.match(r.meldung, /windunit nicht km\/h/);
});

test('Zahlen mit Komma oder Punkt (wie edsfNum), auch als Zahl; alles andere null', () => {
  const soll = Object.assign({}, P0_OBJ, { wind_kt: 6.8, boe_kt: 11, temp_c: -0.5, dew_c: 1.25 });
  assert.deepEqual(punktAus(mit({ wspeed: '12,6', wgust: '20,4', temp: '-0,5', dew: '+1,25' }), NOW), soll);
  assert.deepEqual(punktAus(mit({ wspeed: '12.6', wgust: '20.4', temp: '-0.5', dew: '1.25' }), NOW), soll);
  assert.deepEqual(punktAus(mit({ wspeed: 12.6, wgust: 20.4, temp: -0.5, dew: 1.25 }), NOW), soll);
  assert.equal(punktAus(mit({ wspeed: ' 7 ' }), NOW).wind_kt, 3.8, 'Leerzeichen wie edsfNum');
  assert.equal(punktAus(mit({ wspeed: '0' }), NOW).wind_kt, 0, 'still ist ein Messwert');
  for (const v of ['   - -', 'N/A', '', '1,2,3', '1e3', '5.', '.5', 'NaN', '0x10', '1 000', '5 km/h', NaN, Infinity, null, undefined,
    true, [], {}]) {
    assert.equal(punktAus(mit({ wspeed: v }), NOW), null, 'wspeed ' + JSON.stringify(v));
    const p = punktAus(mit({ wgust: v, temp: v, dew: v }), NOW);
    assert.deepEqual([p.wind_kt, p.boe_kt, p.temp_c, p.dew_c], [1.6, null, null, null], JSON.stringify(v));
  }
});

test('Gleiche Regeln wie edsfNum und edsfTimeMs der Seite (beide aus index.html gelesen)', () => {
  const seite = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  const funktion = (name) => {
    const a = seite.indexOf('\n    function ' + name + '(');
    assert.ok(a >= 0 && seite.indexOf('\n    function ' + name + '(', a + 1) < 0, name + ' genau einmal in index.html');
    const e = seite.indexOf('\n    }\n', a);
    return new Function(seite.slice(a, e + 6) + '\nreturn ' + name + ';')();
  };
  const edsfNum = funktion('edsfNum'), edsfTimeMs = funktion('edsfTimeMs');
  const ZAHLEN = ['3', '-1,7', '+1,25', '20.4', ' 7 ', '0', '000', '12,60', '279,9', '280', '280,1', '-0,0', '   - -', 'N/A', '', '1,2,3',
    '1e3', '5.', '.5', '1 000', 7, 0, -3.5, 12.6, NaN, Infinity, null, undefined, true];
  for (const v of ZAHLEN) {
    const n = edsfNum(v), kt = n === null ? null : Math.round(n / 1.852 * 10) / 10;
    const p = punktAus(mit({ wspeed: v, temp: v }), NOW);
    if (n === null || n < 0 || n > 280 || kt > 150) assert.equal(p, null, JSON.stringify(v));
    else assert.deepEqual([p.wind_kt, p.temp_c], [kt, n >= -50 && n <= 60 ? n : null], JSON.stringify(v));
  }
  const ZEITEN = ['2026,12,08,17,10,00', '2026,12,8,7,5', ' 2026,12,08,17,10,00 ', '2026,12,08,17,10,5', '2026,11,31,10,00,00',
    '2026,02,29,10,00', '2028,02,29,10,00', '2026,13,01,00,00', '2026,00,10,00,00', '2026,12,00,10,00', '2026,12,08,24,00',
    '2026,12,08,23,60', '2026,12,08,23,59,60', '2026,12,08,23,59,59', '2026-12-08 17:10', '2026,12,08', '26,12,08,17,10',
    '2026,12,08,17,10,00,00', 202612081710, '', null, undefined];
  for (const s of ZEITEN) {
    const t = edsfTimeMs(s);
    const p = punktAus(mit({ timeUTC: s }), Date.UTC(2030, 0, 1));
    assert.equal(p === null ? null : Date.parse(p.t_utc), t, JSON.stringify(s));
  }
});

test('Bereiche: Wind 0…280 km/h (und höchstens 150 kt), Böe 0…370 km/h, Temperatur −50…60, Taupunkt −60…50', () => {
  const f = (over) => punktAus(mit(over), NOW);
  assert.equal(f({ wspeed: '277,8' }).wind_kt, 150);
  // 278 bis 280 km/h ergeben über 150 kt: kein Punkt, sonst verwürfe der nächste Lauf ihn (gespeichert gilt 0…150 kt)
  for (const v of ['-1', '-0,1', '277,9', '278', '280', '281', '1000']) assert.equal(f({ wspeed: v }), null, v);
  assert.deepEqual([f({ wgust: '0' }).boe_kt, f({ wgust: '370' }).boe_kt, f({ wgust: '370,1' }).boe_kt, f({ wgust: '-1' }).boe_kt],
    [0, 199.8, null, null]);
  assert.deepEqual([f({ temp: '-50' }).temp_c, f({ temp: '60' }).temp_c, f({ temp: '-50,1' }).temp_c, f({ temp: '60,1' }).temp_c],
    [-50, 60, null, null]);
  assert.deepEqual([f({ dew: '-60' }).dew_c, f({ dew: '50' }).dew_c, f({ dew: '-60,1' }).dew_c, f({ dew: '50,1' }).dew_c],
    [-60, 50, null, null]);
  // ein Punkt mit den Höchstwerten übersteht den nächsten Lauf
  const r1 = lauf({ gaugeText: gauge({ wspeed: '277,8', wgust: '370', temp: '60', dew: '-60' }), prevText: null, now: NOW });
  const r2 = lauf({ gaugeText: gaugeUm(T0 + 10 * MIN), prevText: r1.text, now: T0 + 14 * MIN });
  assert.deepEqual(punkte(r2), [{ t_utc: '2026-12-08T17:10:00Z', wind_kt: 150, boe_kt: 199.8, temp_c: 60, dew_c: -60 },
    pkt(T0 + 10 * MIN, 1.6, { boe_kt: 2.7, temp_c: -1.7, dew_c: -2.5 })]);
  assert.doesNotMatch(r2.meldung, /verworfen/);
});

test('Zukunft: Messzeit bis 5 min nach der Uhr gilt, darüber nicht; gespeicherte Punkte ebenso', () => {
  assert.deepEqual(punktAus(NORMAL, T0 - 5 * MIN), P0_OBJ, 'genau 5 min in der Zukunft');
  assert.equal(punktAus(NORMAL, T0 - 5 * MIN - 1000), null, '5 min 1 s');
  const r = lauf({ gaugeText: NORMAL_TEXT, prevText: null, now: T0 - 6 * MIN });
  assert.equal(r.geaendert, false);
  assert.match(r.meldung, /kein neuer Punkt \(Messzeit mehr als 5 min in der Zukunft\)/);
  const r2 = lauf({ gaugeText: AUSFALL_TEXT, prevText: text([pkt(T0 - 10 * MIN, 2), pkt(T0 + 5 * MIN, 3), pkt(T0 + 5 * MIN + 1000, 4)]),
    now: T0 });
  assert.deepEqual(punkte(r2), [pkt(T0 - 10 * MIN, 2), pkt(T0 + 5 * MIN, 3)]);
  assert.equal(r2.geaendert, true);
  assert.match(r2.meldung, /1 unbrauchbarer Punkt verworfen/);
});

test('Gespeicherte Punkte einzeln geprüft: unbrauchbare fallen weg, Nebenwerte werden null, sortiert, ohne doppelte Zeiten', () => {
  const gut1 = pkt(T0 - 30 * MIN, 2.2, { boe_kt: 4.3, temp_c: -1.5, dew_c: -2.4 });
  const gut2 = pkt(T0 - 20 * MIN, 0, { boe_kt: 0, temp_c: 0, dew_c: 0 });
  const mitT = (t) => Object.assign({}, gut1, { t_utc: t });
  const mitW = (w) => Object.assign({}, gut1, { wind_kt: w });
  const prev = JSON.stringify({ schema_version: 1, quelle: 'gauge-data.txt', punkte: [
    Object.assign({ extra: 'weg' }, gut2),                         // unsortiert, mit fremdem Feld
    null, [], 'x', 5,
    mitT('2026-12-08 16:40'), mitT('2026-12-08T16:40:00.000Z'), mitT('2026-12-08T16:40:00+01:00'), mitT('2026-02-30T00:00:00Z'),
    mitT('2026-12-08T24:00:00Z'), mitT(T0 - 30 * MIN), mitT(null),
    { wind_kt: 3 },
    mitW(-0.1), mitW(150.1), mitW('3'), mitW(null), mitW(NaN),
    pkt(T0 - 25 * MIN, 1, { boe_kt: '5', temp_c: 61, dew_c: -60.5 }),  // Nebenwerte unbrauchbar: Punkt bleibt, Werte null
    gut1,
    mitW(9.9)                                                       // gleiche Zeit wie gut1: nur der erste zählt
  ] }) + '\n';
  const r = lauf({ gaugeText: NORMAL_TEXT, prevText: prev, now: NOW });
  assert.deepEqual(punkte(r), [gut1, pkt(T0 - 25 * MIN, 1), gut2, P0_OBJ]);
  assert.match(r.meldung, /^Verlauf: neuer Punkt 2026-12-08T17:10:00Z \(Wind 1,6 kt\), 18 unbrauchbare Punkte verworfen, 4 Punkte, /);
  // gespeicherter Höchstwert 150 kt und Böe 199,8 kt gelten noch
  const r2 = lauf({ gaugeText: AUSFALL_TEXT, prevText: text([pkt(T0, 150, { boe_kt: 199.8 })]), now: NOW });
  assert.equal(r2.geaendert, false);
  const r3 = lauf({ gaugeText: AUSFALL_TEXT, prevText: text([pkt(T0, 150, { boe_kt: 199.9 })]), now: NOW });
  assert.deepEqual(punkte(r3), [pkt(T0, 150)]);
});

test('Kürzung: höchstens 185 min vor dem jüngsten Punkt (Bezug ist der Punkt, nicht die Uhr)', () => {
  const alt = [pkt(T0 - 185 * MIN - 1000, 1), pkt(T0 - 185 * MIN, 2)];
  for (let m = 70; m >= 10; m -= 5) alt.push(pkt(T0 - m * MIN, 3));
  const r = lauf({ gaugeText: NORMAL_TEXT, prevText: text(alt), now: NOW });
  assert.deepEqual(punkte(r), alt.slice(1).concat([P0_OBJ]));
  assert.equal(punkte(r)[0].t_utc, '2026-12-08T14:05:00Z', 'genau 185 min vor dem jüngsten bleibt');
  assert.match(r.meldung, /1 alter Punkt entfernt, 15 Punkte, Datei wird geschrieben\.$/);
  // fällt die Station aus, bleibt die Datei stehen, auch 10 h später (kein Commit je Lauf)
  for (const g of [AUSFALL_TEXT, NORMAL_TEXT, '{kaputt', null]) {
    const r2 = lauf({ gaugeText: g, prevText: r.text, now: T0 + 600 * MIN });
    assert.deepEqual([r2.geaendert, r2.text], [false, r.text], String(g).slice(0, 20));
  }
  // nach einer Pause der Station: der nächste Punkt räumt die alten weg
  const r3 = lauf({ gaugeText: gaugeUm(T0 + 600 * MIN), prevText: r.text, now: T0 + 602 * MIN });
  assert.deepEqual(punkte(r3), [pkt(T0 + 600 * MIN, 1.6, { boe_kt: 2.7, temp_c: -1.7, dew_c: -2.5 })]);
  assert.match(r3.meldung, /15 alte Punkte entfernt, 1 Punkt, Datei wird geschrieben\.$/);
});

test('Kürzung: höchstens die jüngsten 60 Punkte', () => {
  const viele = [];
  for (let i = 70; i >= 1; i--) viele.push(pkt(T0 - i * 2 * MIN, i / 10));   // 70 Punkte im 2-min-Takt, 14:50 bis 17:08
  const r = lauf({ gaugeText: NORMAL_TEXT, prevText: text(viele), now: NOW });
  const p = punkte(r);
  assert.equal(p.length, 60);
  assert.deepEqual(p[59], P0_OBJ);
  assert.deepEqual(p.slice(0, 59), viele.slice(11));
  assert.equal(p[0].t_utc, iso(T0 - 118 * MIN));
  assert.match(r.meldung, /11 alte Punkte entfernt, 60 Punkte, /);
  // auch ohne neuen Punkt (Datei mit zu vielen Punkten)
  const r2 = lauf({ gaugeText: AUSFALL_TEXT, prevText: text(viele), now: NOW });
  assert.deepEqual(punkte(r2), viele.slice(10));
});

test('Ausgabe byteweise: Schlüsselreihenfolge, null für fehlende Werte, negative Zahlen, eine Zeile plus LF', () => {
  const r1 = erster();
  const r2 = lauf({ gaugeText: gaugeUm(T0 + 10 * MIN, { wspeed: '0', wgust: '   - -', tempunit: 'F' }), prevText: r1, now: T0 + 14 * MIN });
  assert.equal(r2.text, '{"schema_version":1,"quelle":"gauge-data.txt","punkte":[' +
    '{"t_utc":"2026-12-08T17:10:00Z","wind_kt":1.6,"boe_kt":2.7,"temp_c":-1.7,"dew_c":-2.5},' +
    '{"t_utc":"2026-12-08T17:20:00Z","wind_kt":0,"boe_kt":null,"temp_c":null,"dew_c":null}]}\n');
  // CRLF in den Eingaben (lokal unter Windows) ändert die Ausgabe nicht
  const r3 = lauf({ gaugeText: NORMAL_TEXT.replace(/\r?\n/g, '\r\n'), prevText: null, now: NOW });
  assert.equal(r3.text, KOPF + P0 + ']}\n');
  assert.throws(() => lauf({ gaugeText: NORMAL_TEXT, prevText: null }), TypeError, 'ohne Uhr');
});

test('Simulation 08.12.2026, 12:00–16:00 UTC: Job alle 5 min, Station alle 10 min, Sensorausfall 13:30–14:00', () => {
  const START = Date.UTC(2026, 11, 8, 12, 0), ENDE = Date.UTC(2026, 11, 8, 16, 0);
  const AUS_VON = Date.UTC(2026, 11, 8, 13, 30), AUS_BIS = Date.UTC(2026, 11, 8, 14, 0);
  const kmh = (t) => (t / (10 * MIN)) % 23;
  let stand = null;
  const geschrieben = [], gueltig = [];
  for (let jetzt = START; jetzt <= ENDE; jetzt += 5 * MIN) {
    const mess = Math.floor((jetzt - MIN) / (10 * MIN)) * 10 * MIN;   // gauge-data.txt kommt rund 1 min nach der Messung
    const aus = mess >= AUS_VON && mess <= AUS_BIS;
    const g = aus ? gaugeUm(mess, { SensorContactLost: '1', wspeed: '   - -', wgust: '0', temp: '   - -', dew: '   - -' })
      : gaugeUm(mess, { wspeed: String(kmh(mess)) });
    if (!aus && gueltig[gueltig.length - 1] !== mess) gueltig.push(mess);
    const r = lauf({ gaugeText: g, prevText: stand, now: jetzt });
    if (r.geaendert) { stand = r.text; geschrieben.push(mess); }
  }
  assert.deepEqual(geschrieben, gueltig, 'geschrieben wird genau einmal je neuer gültiger Messung, nie im Ausfall');
  const letzte = gueltig[gueltig.length - 1];
  const soll = gueltig.filter((t) => letzte - t <= 185 * MIN)
    .map((t) => pkt(t, Math.round(kmh(t) / 1.852 * 10) / 10, { boe_kt: 2.7, temp_c: -1.7, dew_c: -2.5 }));
  assert.deepEqual(punkte({ text: stand }), soll);
  assert.deepEqual([iso(letzte), soll.length, soll[0].t_utc], ['2026-12-08T15:50:00Z', 15, '2026-12-08T12:50:00Z']);
});

test('Skript: CommonJS, ohne Abhängigkeiten, alte Syntax (läuft ab Node 18), Start nur als Hauptprogramm', () => {
  const src = fs.readFileSync(SKRIPT, 'utf8').replace(/\r\n/g, '\n');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const [name, re] of [['Pfeilfunktion', /=>/], ['Template-String', /`/], ['let/const', /\b(let|const)\b/], ['class', /\bclass\b/],
    ['Spread', /\.\.\./], ['?. oder ??', /\?\.|\?\?/], ['async/await', /\b(async|await)\b/], ['ES-Module', /\b(import|export)\b/]]) {
    assert.doesNotMatch(code, re, name);
  }
  assert.deepEqual(code.match(/require\([^)]*\)/g), ["require('fs')", "require('path')"]);
  assert.ok(code.includes("module.exports = { lauf: lauf, punktAus: punktAus };"));
  assert.ok(/\nif \(require\.main === module\) \{\n/.test(code));
  assert.deepEqual(Object.keys(require(SKRIPT)).sort(), ['lauf', 'punktAus']);
});

test('Aufruf «node scripts/gauge_verlauf.js» in einer Kopie unter dem Temp-Ordner: schreibt nur bei Änderung, Exit 0; ' +
  'Exit 1 nur bei einer unerwarteten Ausnahme', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gauge-verlauf-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
  fs.mkdirSync(path.join(tmp, 'scripts'));
  fs.mkdirSync(path.join(tmp, 'data'));
  const skript = path.join(tmp, 'scripts', 'gauge_verlauf.js');
  fs.copyFileSync(SKRIPT, skript);
  const gaugePfad = path.join(tmp, 'gauge-data.txt'), ziel = path.join(tmp, 'data', 'gauge_verlauf.json');
  const mess = Math.floor(Date.now() / MIN) * MIN - 3 * MIN;
  const gaugeEcht = (ms) => {
    const s = NORMAL_TEXT.replace('"timeUTC":"2026,12,08,17,10,00"', '"timeUTC":"' + zeitUTC(ms) + '"');
    assert.notEqual(s, NORMAL_TEXT);
    return s;
  };
  // ausgeführt wie auf dem Runner, aber mit fremdem Arbeitsordner: die Pfade hängen am Skript, nicht am Arbeitsordner
  const aufruf = () => spawnSync(process.execPath, [skript], { cwd: os.tmpdir(), encoding: 'utf8', timeout: 30000 });

  // require startet nichts: keine Ausgabe, keine Datei
  fs.writeFileSync(gaugePfad, gaugeEcht(mess));
  const log = console.log, err = console.error, ausgabe = [];
  console.log = console.error = (...a) => ausgabe.push(a.join(' '));
  let mod;
  try { mod = require(skript); } finally { console.log = log; console.error = err; }
  assert.deepEqual([Object.keys(mod).sort(), ausgabe, fs.readdirSync(path.join(tmp, 'data'))], [['lauf', 'punktAus'], [], []]);

  // erster Lauf: Datei entsteht, keine Temp-Datei bleibt liegen
  let r = aufruf();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.match(r.stdout, /^Verlauf: neuer Punkt .*, 1 Punkt, Datei wird geschrieben\.\r?\n$/);
  const eins = text([pkt(mess, 1.6, { boe_kt: 2.7, temp_c: -1.7, dew_c: -2.5 })]);
  assert.equal(fs.readFileSync(ziel, 'utf8'), eins);
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'data')), ['gauge_verlauf.json']);
  const mtime = fs.statSync(ziel).mtimeMs;

  // gleicher Stand, Sensorausfall, kaputte und fehlende gauge-data.txt: Exit 0, nichts geschrieben
  for (const [name, vorbereiten, grund] of [
    ['gleicher Stand', () => {}, 'nicht jünger als der letzte Punkt'],
    ['Sensorausfall', () => fs.writeFileSync(gaugePfad, AUSFALL_TEXT), 'Sensorausfall'],
    ['kaputt', () => fs.writeFileSync(gaugePfad, '<html>502 Bad Gateway</html>'), 'kein gültiges JSON'],
    ['fehlt', () => fs.unlinkSync(gaugePfad), 'gauge-data.txt fehlt']]) {
    vorbereiten();
    r = aufruf();
    assert.equal(r.status, 0, name + ': ' + r.stderr);
    assert.ok(r.stdout.includes(grund) && /Datei unverändert\.\r?\n$/.test(r.stdout), name + ': ' + r.stdout);
    assert.equal(fs.readFileSync(ziel, 'utf8'), eins, name);
    assert.equal(fs.statSync(ziel).mtimeMs, mtime, name + ': nicht neu geschrieben');
  }

  // neuer Stand: angehängt
  fs.writeFileSync(gaugePfad, gaugeEcht(mess + MIN));
  r = aufruf();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(ziel, 'utf8'), text([pkt(mess, 1.6, { boe_kt: 2.7, temp_c: -1.7, dew_c: -2.5 }),
    pkt(mess + MIN, 1.6, { boe_kt: 2.7, temp_c: -1.7, dew_c: -2.5 })]));
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'data')), ['gauge_verlauf.json']);

  // unerwartete Ausnahme (Ordner data/ fehlt beim Schreiben): Exit 1, Meldung auf stderr, nichts angelegt
  fs.rmSync(path.join(tmp, 'data'), { recursive: true, force: true, maxRetries: 5 });
  r = aufruf();
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /^Verlauf: unerwarteter Fehler: /);
  assert.equal(fs.existsSync(path.join(tmp, 'data')), false);
});
