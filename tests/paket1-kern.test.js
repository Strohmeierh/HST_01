// Paket 1 (08.12.2026): Test des Paket-1-Kerns in index.html. Die Datei ist in LSZK, EDSF (HST_01) und EDTR wortgleich;
// die Einstellung P1 liest sie aus der index.html des jeweiligen Repos. Der Kern steht zwischen den Marken
// «// ── Paket-1-Kern (…) ──» und «// ── Ende Paket-1-Kern ──» und ist in allen drei Seiten wortgleich (SHA-256 über LF).
// Geprüft mit gestellter Uhr, gestelltem localStorage, fetch und Zeitgeber: Speicher (Version, kaputtes JSON, Ausnahmen,
// keep-Grenze, Zukunft, Notschalter), Abruf mit Zeitlimit, p1Quelle, p1Csv, Pistenrechnung gegen Handwerte und die
// bisherige Rechnung des Diagramms, alle Zeilen aus Abschnitt 4.1 und 4.2 des Plans wörtlich, Sonnenzeile in fünf
// Zeitzonen des Geräts, Restzeit, p1Stunden mit einer erzeugten und der echten 48-h-Antwort (tests/fixtures/open_meteo_48h_echt.json),
// überholte Antworten; dazu Mutationsproben am Kern.
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const KERN_START = '    // ── Paket-1-Kern (in allen drei Dashboards wortgleich, Test mit SHA-256) ──\n';
const KERN_END = '    // ── Ende Paket-1-Kern ──\n';
const KERN_SHA = 'db86d5647546ffe6e586e9b8cd032d04fa952ddb2d46ba639aa88b0d63b977b4';
const A = SRC.indexOf(KERN_START), B = SRC.indexOf(KERN_END);
const KERN = SRC.slice(A, B + KERN_END.length);
const P1_TEXT = (/\n(    var P1 = \{[\s\S]*?\};)\n/.exec(SRC) || [])[1];
const REPO_P1 = new Function(P1_TEXT + '\nreturn P1;')();

const MIN = 60000, GRAU = '#64748b', GRUEN = '#10b981', GELB = '#f59e0b', ROT = '#ef4444';
// Di 08.12.2026, Winterzeit: Zürich und Berlin UTC+1. L(14, 30) = 14:30 Ortszeit, L(0, 30, 1) = 00:30 am Folgetag
const L = (h, m, d) => Date.UTC(2026, 11, 8 + (d || 0), h - 1, m || 0);
const NOW = L(14, 30);
const ZONES = [['Europe/Zurich', 1], ['Pacific/Auckland', 13], ['America/Los_Angeles', 16], ['Asia/Kolkata', 5], ['UTC', 0]];

function mkStore(o) {
  o = o || {};
  const m = new Map(), log = [];
  return {
    m, log,
    getItem(k) { log.push('get ' + k); if (o.getThrows) throw new Error('SecurityError'); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { log.push('set ' + k); if (o.setThrows) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem(k) { log.push('remove ' + k); m.delete(k); }
  };
}
const FNS = ['p1Pad', 'p1Put', 'p1Get', 'p1Text', 'p1Json', 'p1Quelle', 'p1Csv', 'p1HM', 'p1Tag', 'p1Stunde', 'p1Stand', 'p1Ago', 'p1Min',
  'p1Dir3', 'p1Rwy', 'p1Jetzt', 'p1Rest', 'p1Sonne', 'p1Stunden', 'p1Netz'];
// Kern mit nur den erlaubten Abhängigkeiten: P1, localStorage, fetch, setTimeout, clearTimeout, Date (JSON, Math, Promise global)
function factory(code) {
  const mk = new Function('P1', 'localStorage', 'fetch', 'setTimeout', 'clearTimeout', 'Date',
    code + '\nreturn { ' + FNS.map((f) => f + ': ' + f).join(', ') + ', lage: function () { return P1_LAGE; }, VER: P1_VER };');
  return function make(opt) {
    opt = opt || {};
    const clock = { now: opt.now === undefined ? NOW : opt.now };
    class FakeDate extends Date {
      constructor(...a) { if (a.length) super(...a); else super(clock.now); }
      static now() { return clock.now; }
    }
    const store = opt.store || mkStore();
    const timers = [], fetched = [];
    const setT = (f, ms) => { timers.push({ f, ms, aktiv: true }); return timers.length; };
    const clearT = (id) => { if (timers[id - 1]) timers[id - 1].aktiv = false; };
    const fetchFn = (u, o) => { fetched.push([u, o]); return opt.fetch ? opt.fetch(u, o) : Promise.reject(new Error('kein Netz')); };
    const p1 = Object.assign({}, REPO_P1, { tz: 'Europe/Zurich', rwy: { deg: 124, lo: '12', hi: '30' } }, opt.p1);
    const api = mk(p1, store, fetchFn, setT, clearT, FakeDate);
    const fire = () => timers.forEach((t) => { if (t.aktiv) { t.aktiv = false; t.f(); } });
    return Object.assign(api, { clock, store, timers, fetched, p1, fire });
  };
}
const make = factory(KERN);
const txt = (h) => h.replace(/<[^>]*>/g, '');
const tick = () => new Promise((r) => setImmediate(r));
const resp = (body, ok) => Promise.resolve({ ok: ok !== false, status: ok === false ? 503 : 200,
  json: () => (typeof body === 'string' ? Promise.resolve().then(() => JSON.parse(body)) : Promise.resolve(body)), text: () => Promise.resolve(String(body)) });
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

test('Kern: Marken eindeutig, SHA-256 über LF, ES5 ohne Lookbehind, nur die erlaubten Abhängigkeiten; P1 ausserhalb', () => {
  assert.ok(A > 0 && B > A && SRC.indexOf(KERN_START, A + 1) < 0 && SRC.indexOf(KERN_END, B + 1) < 0, 'Marken fehlen oder doppelt');
  assert.equal(crypto.createHash('sha256').update(KERN).digest('hex'), KERN_SHA);
  assert.ok(!/\(\?<[=!]/.test(KERN) && !/=>|\blet\s|\bconst\s|`|\bclass\s|\.\.\./.test(KERN), 'ES5');
  const code = KERN.replace(/\/\/[^\n]*/g, '');                // ohne Kommentare
  assert.ok(!/AbortController|signal:/.test(code), 'ohne AbortController');
  const fremd = /\b(document|window|navigator|storeGet|storeSet|briefing|escHtml|calcSunTimes|camStatus|formatRelativeAge|aiHM|aiDay|pad|wx|ai)\b/.exec(code);
  assert.equal(fremd, null, 'Seitenbezug im Kern: ' + (fremd && fremd[0]));
  assert.ok(!KERN.includes('var P1 ='), 'P1 gehört nicht in den Kern');
  assert.ok(P1_TEXT && SRC.indexOf(P1_TEXT) < A, 'P1 steht vor dem Kern');
  // jede Funktion lässt sich ohne Seite aufrufen
  const k = make();
  FNS.forEach((f) => assert.equal(typeof k[f], 'function', f));
});

const P1_SOLL = {
  lszk: { tz: 'Europe/Zurich', rwy: { deg: 124, lo: '12', hi: '30' },
    keep: { cam: 1440, ai: 1440, dabs: 1440, fgzo: 1440, pfa: 120, smn: 120, speck: 120, metar: 180, foehn: 120, fc: 180 } },
  edsf: { tz: 'Europe/Berlin', rwy: { deg: 110, lo: '11', hi: '29' }, keep: { cam: 1440, ai: 1440, dabs: 1440, gauge: 120, fc: 180 } },
  edtr: { tz: 'Europe/Berlin', rwy: { deg: 62, lo: '06', hi: '24' },
    keep: { cam: 1440, ai: 1440, dabs: 1440, moe: 120, smn: 120, station: 120, metar: 1440, fc: 180 } }
};
test('P1 des Repos: Platz, Zeitzone, Piste, 15 s, Notschalter an, keep laut Plan; Pistendiagramm zeichnet mit P1.rwy.deg', () => {
  const soll = P1_SOLL[REPO_P1.site];
  assert.ok(soll, 'unbekannter Platz ' + REPO_P1.site);
  assert.deepEqual({ tz: REPO_P1.tz, rwy: REPO_P1.rwy, keep: REPO_P1.keep }, soll);
  assert.deepEqual([REPO_P1.ms, REPO_P1.speicher, REPO_P1.bildZeit], [15000, true, true]);
  const rwy = /\n      var RWY = (\d+);/.exec(SRC);
  assert.ok(rwy, 'var RWY im Pistendiagramm fehlt');
  assert.equal(+rwy[1], REPO_P1.rwy.deg);
});

/* ── Speicher ── */
function checkSpeicher(mk) {
  const k = mk(), key = k.p1.site + '-p1-cam';
  assert.equal(k.p1Put('cam', { a: 1 }, NOW), true);
  assert.deepEqual(JSON.parse(k.store.m.get(key)), { v: k.VER, t: NOW, d: { a: 1 } });
  assert.deepEqual(k.p1Get('cam', NOW + 5 * MIN), { t: NOW, d: { a: 1 } });
  // keep an der Grenze (cam: 1440 min): genau keep gilt noch, 1 ms später nicht mehr und wird gelöscht
  assert.deepEqual(k.p1Get('cam', NOW + 1440 * MIN), { t: NOW, d: { a: 1 } });
  assert.equal(k.p1Get('cam', NOW + 1440 * MIN + 1), null);
  assert.equal(k.store.m.has(key), false, 'abgelaufen gelöscht');
  // fc (180 min): kurze Quelle
  k.p1Put('fc', [1], NOW);
  assert.ok(k.p1Get('fc', NOW + 180 * MIN));
  assert.equal(k.p1Get('fc', NOW + 181 * MIN), null);
  // Speicherzeit in der Zukunft: bis 5 min geduldet, darüber verworfen und gelöscht
  k.p1Put('cam', 1, NOW + 5 * MIN);
  assert.deepEqual(k.p1Get('cam', NOW), { t: NOW + 5 * MIN, d: 1 });
  k.p1Put('cam', 1, NOW + 5 * MIN + 1);
  assert.equal(k.p1Get('cam', NOW), null);
  assert.equal(k.store.m.has(key), false, 'Zukunft gelöscht');
}
test('p1Put/p1Get: Schlüssel <site>-p1-<name>, keep an der Grenze, Zeit in der Zukunft', () => checkSpeicher(make));

test('p1Get: kaputtes JSON, andere Version, t keine Zahl, ohne keep, ohne d -> null und gelöscht; p1Put: Ausnahmen, 200 kB, Notschalter', () => {
  const k = make(), key = (n) => k.p1.site + '-p1-' + n;
  for (const [label, roh] of [['kaputt', '{"v":1,'], ['Version', JSON.stringify({ v: k.VER + 1, t: NOW, d: 1 })],
    ['ohne v', JSON.stringify({ t: NOW, d: 1 })], ['t Text', JSON.stringify({ v: k.VER, t: String(NOW), d: 1 })],
    ['t null', JSON.stringify({ v: k.VER, t: null, d: 1 })], ['Liste', '[1]'], ['Zahl', '5'], ['null', 'null']]) {
    k.store.m.set(key('cam'), roh);
    assert.equal(k.p1Get('cam', NOW), null, label);
    assert.equal(k.store.m.has(key('cam')), false, label + ': gelöscht');
  }
  k.p1Put('gibtsnicht', 1, NOW);
  assert.equal(k.p1Get('gibtsnicht', NOW), null, 'Quelle ohne keep');
  k.store.m.set(key('ai'), JSON.stringify({ v: k.VER, t: NOW }));
  assert.deepEqual(k.p1Get('ai', NOW), { t: NOW, d: null });
  // setItem wirft (voll), getItem wirft (gesperrt): false bzw. null, nie eine Ausnahme
  const voll = make({ store: mkStore({ setThrows: true }) });
  assert.equal(voll.p1Put('cam', 1, NOW), false);
  const gesperrt = make({ store: mkStore({ getThrows: true, setThrows: true }) });
  assert.equal(gesperrt.p1Get('cam', NOW), null);
  // ohne localStorage überhaupt (ReferenceError im Kern abgefangen)
  const ohne = new Function('P1', KERN + '\nreturn { put: p1Put, get: p1Get };')(REPO_P1);
  assert.equal(ohne.put('cam', 1, NOW), false);
  assert.equal(ohne.get('cam', NOW), null);
  // über 200 kB: nicht gespeichert
  assert.equal(k.p1Put('fc', 'x'.repeat(200001), NOW), false);
  assert.equal(k.store.m.has(key('fc')), false);
  assert.equal(k.p1Put('fc', 'x'.repeat(199900), NOW), true);
  // Notschalter speicher: false -> kein Zugriff auf den Speicher
  const aus = make({ p1: { speicher: false } });
  aus.store.m.set(key('cam'), JSON.stringify({ v: aus.VER, t: NOW, d: 1 }));
  assert.equal(aus.p1Put('cam', 2, NOW), false);
  assert.equal(aus.p1Get('cam', NOW), null);
  assert.deepEqual(aus.store.log, []);
});

/* ── Abruf ── */
async function checkZeitlimit(mk) {
  let late;
  const k = mk({ fetch: () => new Promise((r) => { late = r; }) });
  let fehler = null, wert = null;
  k.p1Json('data/x.json', 15000).then((v) => { wert = v; }, (e) => { fehler = e; });
  assert.equal(k.timers.length, 1);
  assert.equal(k.timers[0].ms, 15000);
  k.fire();
  await tick();
  assert.ok(fehler && /Zeitlimit/.test(fehler.message), 'Zeitlimit');
  late({ ok: true, json: () => Promise.resolve({ spaet: 1 }) });
  await tick(); await tick();
  assert.equal(wert, null, 'späte Antwort ohne Wirkung');
  // p1Quelle mit hängendem Abruf: nach dem Zeitlimit der gespeicherte Stand; die späte Antwort schreibt nichts
  let late2;
  const q = mk({ fetch: () => new Promise((r) => { late2 = r; }) });
  q.p1Put('cam', { alt: 1 }, NOW - 10 * MIN);
  let r = null;
  q.p1Quelle('cam', q.p1Json('data/cam-status.json', 15000), (d) => !!d).then((x) => { r = x; });
  q.fire();
  await tick(); await tick();
  assert.deepEqual(r, { d: { alt: 1 }, t: NOW - 10 * MIN, ok: false });
  late2({ ok: true, json: () => Promise.resolve({ neu: 1 }) });
  await tick(); await tick();
  assert.deepEqual(q.p1Get('cam', NOW).d, { alt: 1 });
}
test('p1Json/p1Text: no-store, HTTP-Fehler, kaputtes JSON, Zeitlimit mit gestellter Uhr, späte Antwort ohne Wirkung', async () => {
  const k = make({ fetch: (u) => (u === 'a' ? resp({ x: 1 }) : u === 'b' ? resp('', false) : u === 'c' ? resp('{kaputt') : resp('Text;1')) });
  assert.deepEqual(await k.p1Json('a', 15000), { x: 1 });
  assert.deepEqual(k.fetched[0], ['a', { cache: 'no-store' }]);
  assert.equal(k.timers[0].aktiv, false, 'Zeitgeber nach Erfolg gelöscht');
  await assert.rejects(k.p1Json('b', 15000), /HTTP 503/);
  await assert.rejects(k.p1Json('c', 15000));
  assert.equal(await k.p1Text('d', 8000), 'Text;1');
  assert.equal(k.timers[3].ms, 8000);
  await assert.rejects(make().p1Json('e', 15000), /kein Netz/);
  await checkZeitlimit(make);
});

test('p1Quelle: Erfolg speichert (gekürzt), Fehlschlag liefert den gespeicherten Stand mit ok false, ungültig laut ok, nie Ablehnung', async () => {
  const gemeldet = [];
  const k = make({ fetch: (u) => (u === 'gut' ? resp({ a: 1, b: 2 }) : u === 'liste' ? resp([1]) : Promise.reject(new Error('weg'))),
    p1: { nachAbruf: (n, r) => gemeldet.push(n + ':' + r.ok) } });
  const ok = (d) => !!d && typeof d === 'object' && !Array.isArray(d);
  // ohne Speicher gescheitert
  assert.deepEqual(await k.p1Quelle('cam', k.p1Json('weg', 1), ok), { d: null, t: null, ok: false });
  assert.deepEqual(k.lage().cam, { ok: false, t: null });
  // Erfolg mit Kürzung: gespeichert wird die Kürzung
  k.clock.now = NOW - 20 * MIN;
  assert.deepEqual(await k.p1Quelle('cam', k.p1Json('gut', 1), ok, (d) => ({ a: d.a })), { d: { a: 1 }, t: NOW - 20 * MIN, ok: true });
  assert.deepEqual(k.p1Get('cam', NOW), { t: NOW - 20 * MIN, d: { a: 1 } });
  assert.deepEqual(k.lage().cam, { ok: true, t: NOW - 20 * MIN });
  // Fehlschlag: gespeicherter Stand mit seiner Zeit
  k.clock.now = NOW;
  assert.deepEqual(await k.p1Quelle('cam', k.p1Json('weg', 1), ok), { d: { a: 1 }, t: NOW - 20 * MIN, ok: false });
  // ungültige Antwort (Liste) zählt als Fehlschlag und überschreibt den Speicher nicht
  assert.deepEqual(await k.p1Quelle('cam', k.p1Json('liste', 1), ok), { d: { a: 1 }, t: NOW - 20 * MIN, ok: false });
  assert.deepEqual(k.p1Get('cam', NOW).d, { a: 1 });
  // ok oder kurz werfen: Fehlschlag, keine Ablehnung
  assert.equal((await k.p1Quelle('cam', k.p1Json('gut', 1), () => { throw new Error('x'); })).ok, false);
  assert.equal((await k.p1Quelle('cam', k.p1Json('gut', 1), ok, () => { throw new Error('x'); })).ok, false);
  // abgelehntes oder fehlendes Versprechen
  assert.equal((await k.p1Quelle('ai', Promise.reject(new Error('x')), ok)).ok, false);
  assert.deepEqual(gemeldet, ['cam:false', 'cam:true', 'cam:false', 'cam:false', 'cam:false', 'cam:false', 'ai:false']);
  // ein Fehler in nachAbruf stört nicht
  const w = make({ fetch: () => resp({ a: 1 }), p1: { nachAbruf: () => { throw new Error('Seite'); } } });
  assert.equal((await w.p1Quelle('cam', w.p1Json('x', 1), ok)).ok, true);
  // während des ersten Abrufs: der gespeicherte Stand mit ok null
  const s = make({ fetch: () => new Promise(() => {}) });
  s.p1Put('fc', 'x', NOW - 48 * MIN);
  s.p1Quelle('fc', s.p1Text('u', 1));
  assert.deepEqual(s.lage().fc, { ok: null, t: NOW - 48 * MIN });
});

// Zwei Abrufe derselben Quelle überlappen (Takt und Rückkehr in den Tab): kommt die ältere Antwort zuletzt, bleiben
// Speicher und Lage beim jüngeren Stand; sie liefert ihr Ergebnis trotzdem (die Seite verwirft es mit ihrer Laufnummer)
async function checkUeberholt(mk) {
  const offen = [];
  const k = mk({ fetch: () => new Promise((r) => offen.push(r)) });
  const ok = (d) => !!d && typeof d === 'object' && !Array.isArray(d);
  const antwort = (i, d) => offen[i](d === null ? { ok: false, status: 503 } : { ok: true, json: () => Promise.resolve(d) });
  k.clock.now = NOW - 2 * MIN;
  const a = k.p1Quelle('cam', k.p1Json('a', 15000), ok);
  k.clock.now = NOW - MIN;
  const b = k.p1Quelle('cam', k.p1Json('b', 15000), ok);
  antwort(1, { neu: 1 });
  assert.deepEqual(await b, { d: { neu: 1 }, t: NOW - MIN, ok: true });
  k.clock.now = NOW;
  antwort(0, { alt: 1 });
  assert.deepEqual(await a, { d: { alt: 1 }, t: NOW, ok: true });
  assert.deepEqual(k.p1Get('cam', NOW), { t: NOW - MIN, d: { neu: 1 } }, 'Speicher hält den jüngeren Stand');
  assert.deepEqual(k.lage().cam, { ok: true, t: NOW - MIN });
  // überholter Fehlschlag: die Lage bleibt «geglückt»
  const c = k.p1Quelle('cam', k.p1Json('c', 15000), ok);
  const d = k.p1Quelle('cam', k.p1Json('d', 15000), ok);
  antwort(3, { neuer: 1 });
  await d;
  antwort(2, null);
  assert.equal((await c).ok, false);
  assert.deepEqual([k.lage().cam, k.p1Get('cam', NOW).d], [{ ok: true, t: NOW }, { neuer: 1 }]);
  // gewohnte Reihenfolge: der jüngere kommt zuletzt und gilt
  const e = k.p1Quelle('ai', k.p1Json('e', 15000), ok);
  const f = k.p1Quelle('ai', k.p1Json('f', 15000), ok);
  antwort(4, { x: 1 });
  await e;
  assert.deepEqual(k.p1Get('ai', NOW).d, { x: 1 });
  antwort(5, null);
  await f;
  assert.deepEqual([k.lage().ai.ok, k.p1Get('ai', NOW).d], [false, { x: 1 }]);
}
test('p1Quelle: überholte Antwort (Erfolg oder Fehlschlag) ändert weder Speicher noch P1_LAGE', () => checkUeberholt(make));

test('p1Csv: Kopfzeile plus die letzten max Zeilen der Stationen, CRLF, sonst leer', () => {
  const k = make();
  const csv = 'station_abbr;reference_timestamp;fu3010z0\r\nPFA;08.12.2026 10:00;1\r\nKLO;08.12.2026 10:00;2\r\nPFA;08.12.2026 10:10;3\r\nPFA;08.12.2026 10:20;4\r\n';
  assert.equal(k.p1Csv(csv, ['PFA'], 2), 'station_abbr;reference_timestamp;fu3010z0\nPFA;08.12.2026 10:10;3\nPFA;08.12.2026 10:20;4');
  assert.equal(k.p1Csv(csv, ['PFA', 'KLO'], 24).split('\n').length, 5);
  assert.equal(k.p1Csv(csv, ['MOE'], 24), '');
  assert.equal(k.p1Csv('<html>Fehler</html>', ['PFA'], 24), '');
  assert.equal(k.p1Csv(null, ['PFA'], 24), '');
  assert.equal(k.p1Csv('', ['PFA'], 24), '');
});

/* ── Pistenrechnung ── */
// die Rechnung, die bis Paket 1 am Kopf von buildRunwayDiagram stand (LSZK 3353–3374, 3394–3400)
function altRwy(RWY, lo, hi, bearing, wspeed, wgust) {
  var diff = (bearing - RWY + 360) % 360, diffRad = diff * Math.PI / 180;
  var head = Math.round(wspeed * Math.cos(diffRad)), cross = Math.round(wspeed * Math.sin(diffRad));
  var absX = Math.abs(cross), xKt = Math.round(absX / 1.852);
  var color = xKt <= 5 ? '#10b981' : xKt <= 10 ? '#f59e0b' : '#ef4444';
  var hasGust = wgust > 0, gCross = Math.round(wgust * Math.sin(diffRad)), gAbsX = Math.abs(gCross), gXKt = Math.round(gAbsX / 1.852);
  var gColor = gXKt <= 5 ? '#10b981' : gXKt <= 10 ? '#f59e0b' : '#ef4444';
  var kt = Math.round(wspeed / 1.852), prefRwy = kt < 2 ? 'Windstill' : (head >= 0 ? lo : hi);
  return { diffRad, head, cross, absX, xKt, color, hasGust, gAbsX, gXKt, gColor, kt, calm: kt < 2, pref: prefRwy };
}
const PISTEN = [{ deg: 124, lo: '12', hi: '30' }, { deg: 110, lo: '11', hi: '29' }, { deg: 62, lo: '06', hi: '24' }];
function checkRwy(mk) {
  const at = (rwy) => mk({ p1: { rwy } });
  const kt = (x) => x * 1.852;
  const pick = (r) => [r.head, r.cross, r.xKt, r.color, r.kt, r.pref];
  // Handwerte (km/h gerundet, dann kt): quer, Gegenwind, Rückenwind, windstill
  const l = at(PISTEN[0]);
  assert.deepEqual(pick(l.p1Rwy(214, kt(10), 0)), [0, 19, 10, GELB, 10, '12']);
  assert.deepEqual(pick(l.p1Rwy(304, kt(10), 0)), [-19, 0, 0, GRUEN, 10, '30']);
  assert.deepEqual(pick(l.p1Rwy(124, kt(10), 0)), [19, 0, 0, GRUEN, 10, '12']);
  assert.deepEqual(pick(l.p1Rwy(212, kt(3), kt(4))), [0, 6, 3, GRUEN, 3, '12']);
  assert.deepEqual(pick(l.p1Rwy(0, kt(1.4), 0)), [-1, -2, 1, GRUEN, 1, 'Windstill']);
  assert.equal(l.p1Rwy(0, kt(1.4), 0).calm, true);
  assert.equal(l.p1Rwy(124, kt(1.5), 0).calm, false);
  const e = at(PISTEN[1]).p1Rwy(200, kt(20), kt(25));
  assert.deepEqual(pick(e).concat([e.hasGust, e.gXKt, e.gColor]), [0, 37, 20, ROT, 20, '11', true, 25, ROT]);
  const t = at(PISTEN[2]);
  assert.deepEqual(pick(t.p1Rwy(242, kt(8), 0)), [-15, 0, 0, GRUEN, 8, '24']);
  assert.deepEqual(pick(t.p1Rwy(62, kt(8), 0)), [15, 0, 0, GRUEN, 8, '06']);
  assert.deepEqual(pick(t.p1Rwy(152, kt(15), 0)), [0, 28, 15, ROT, 15, '06']);
  // alle 10° und ein Raster der Stärke: gleich der bisherigen Rechnung des Diagramms
  for (const p of PISTEN) {
    const k = at(p);
    for (let d = 0; d <= 360; d += 10) {
      for (const w of [0, 1, 1.4, 2, 3, 5, 7.5, 10, 12, 15, 20, 26, 35]) {
        for (const g of [0, w + 4]) {
          const r = k.p1Rwy(d, kt(w), kt(g)), a = altRwy(p.deg, p.lo, p.hi, d, kt(w), kt(g));
          assert.deepEqual(r, a, p.deg + '/' + d + '/' + w + '/' + g);
        }
      }
    }
  }
}
test('p1Rwy: Handwerte je Piste (124, 110, 62) und alle 10° gleich der bisherigen Rechnung des Pistendiagramms', () => checkRwy(make));

test('p1Dir3, p1Min, p1HM, p1Stand, p1Ago, p1Stunde: Formate in P1.tz, unabhängig von der Zeitzone des Geräts', () => {
  const k = make();
  assert.deepEqual([62, 6.4, 360, 0, 359.6, 124].map(k.p1Dir3), ['062', '006', '360', '360', '360', '124']);
  assert.deepEqual(['16:39', '7:05', '00:00', '24:00', 'x', '16:60', null].map(k.p1Min), [999, 425, 0, 0, null, null, null]);
  inZones((zone) => {
    assert.equal(k.p1HM(L(0, 30, 1)), '00:30', zone);
    assert.equal(k.p1HM(L(13, 42)), '13:42', zone);
    assert.equal(k.p1Stand(L(13, 42), NOW), '13:42', zone);
    assert.equal(k.p1Stand(L(23, 50, -1), NOW), 'gestern 23:50', zone);
    assert.equal(k.p1Stand(L(13, 42, -1), L(0, 5)), 'gestern 13:42', zone);
    assert.equal(k.p1Stand(L(13, 42, -1), NOW), 'gestern 13:42', zone);
    assert.equal(k.p1Stand(L(13, 42, -2), NOW), '06.12. 13:42', zone);
    assert.equal(k.p1Stunde(L(14, 20)), '2026-12-08T14:00', zone);
    assert.equal(k.p1Stunde(L(0, 30, 1)), '2026-12-09T00:00', zone);
    assert.equal(k.p1Tag(L(0, 30, 1)), '2026-12-09', zone);
  });
  assert.deepEqual([0, 59999, 6 * MIN, 59 * MIN, 60 * MIN, 61 * MIN, 25 * 60 * MIN, 50 * 60 * MIN, -5 * MIN].map(k.p1Ago),
    ['gerade eben', 'gerade eben', 'vor 6 min', 'vor 59 min', 'vor 1 h', 'vor 1 h 1 min', 'vor 1 Tag', 'vor 2 Tagen', 'gerade eben']);
});

/* ── «Jetzt»-Zeile (Plan 4.1) ── */
function jetzt(k, o, now) {
  const h = k.p1Jetzt(o, now === undefined ? NOW : now);
  const m = /^<div class="(brf-jetzt(?: brf-alt)?)"><span class="brf-dot" style="background:(#[0-9a-f]{6})"><\/span>(.*)<\/div>$/.exec(h);
  assert.ok(m, h);
  return { cls: m[1], dot: m[2], text: txt(m[3]), html: m[3] };
}
function checkJetzt(mk) {
  const k = mk();
  const kt = (x) => x * 1.852;
  const basis = (o) => Object.assign({ rwy: k.p1Rwy(212, kt(3), kt(4)), dir: 212, kt: 3, boe: 4, qnh: 1033.8, zeit: NOW - 6 * MIN,
    veraltet: false, zusatz: '', farbe: GRUEN }, o);
  let j = jetzt(k, basis());
  assert.deepEqual([j.cls, j.dot, j.text], ['brf-jetzt', GRUEN, 'Wind 212°/3 kt, Böen 4 · Seitenwind 3 kt · Piste 12 · QNH 1033 · vor 6 min']);
  assert.ok(j.html.includes('<span class="brf-teil"><span style="color:' + GRUEN + '">Seitenwind 3 kt</span></span>'), j.html);
  assert.equal(j.html.split('</span> · <span class="brf-teil">').length, 5, 'Umbruch nur zwischen den Teilen');
  // Seitenwind in der Farbe des Diagramms
  j = jetzt(k, basis({ rwy: k.p1Rwy(214, kt(10), 0), dir: 214, kt: 10, boe: null }));
  assert.equal(j.text, 'Wind 214°/10 kt · Seitenwind 10 kt · Piste 12 · QNH 1033 · vor 6 min');
  assert.ok(j.html.includes('color:' + GELB + '">Seitenwind 10 kt'));
  // unter 2 kt
  j = jetzt(k, basis({ rwy: k.p1Rwy(0, kt(1), kt(4)), dir: null, kt: 1 }));
  assert.deepEqual([j.cls, j.text], ['brf-jetzt', 'Windstill, Böen 4 · QNH 1033 · vor 6 min']);
  // Richtung fehlt ab 2 kt
  j = jetzt(k, basis({ rwy: null, dir: null, kt: 5, boe: 0 }));
  assert.equal(j.text, 'Wind 5 kt, Richtung fehlt · QNH 1033 · vor 6 min');
  // kein Wind, QNH vorhanden
  j = jetzt(k, basis({ rwy: null, dir: null, kt: null, boe: null }));
  assert.equal(j.text, 'Wind: keine Daten · QNH 1033 · vor 6 min');
  // veraltet: grau, Punkt grau, ohne Seitenwind und Piste
  j = jetzt(k, basis({ veraltet: true, zeit: L(13, 42), farbe: ROT }));
  assert.deepEqual([j.cls, j.dot, j.text], ['brf-jetzt brf-alt', GRAU, 'Wind 212°/3 kt, Böen 4 · QNH 1033 · veraltet, Stand 13:42']);
  assert.ok(!j.html.includes('Seitenwind') && !j.html.includes('Piste'));
  j = jetzt(k, basis({ veraltet: true, zeit: L(13, 42, -1) }));
  assert.equal(j.text, 'Wind 212°/3 kt, Böen 4 · QNH 1033 · veraltet, Stand gestern 13:42');
  // Messzeit in der Zukunft (über 5 min)
  j = jetzt(k, basis({ zeit: NOW + 5 * MIN + 1 }));
  assert.deepEqual([j.cls, j.dot, j.text], ['brf-jetzt brf-alt', GRAU, 'Messzeit unplausibel']);
  assert.equal(jetzt(k, basis({ zeit: NOW + 5 * MIN })).text, 'Wind 212°/3 kt, Böen 4 · Seitenwind 3 kt · Piste 12 · QNH 1033 · gerade eben');
  // keine Quelle
  for (const o of [null, undefined, basis({ kt: null, qnh: null, rwy: null })]) {
    j = jetzt(k, o);
    assert.deepEqual([j.cls, j.dot, j.text], ['brf-jetzt brf-alt', GRAU, 'Wind: keine aktuellen Daten']);
  }
  // EDSF Sensorausfall
  j = jetzt(k, { meldung: 'Station meldet: Kontakt zum Aussensensor verloren', zeit: L(14, 30) });
  assert.deepEqual([j.cls, j.dot, j.text], ['brf-jetzt brf-alt', GRAU, 'Station meldet: Kontakt zum Aussensensor verloren · Stand 14:30']);
  // Zusätze hinter dem Windteil: LSZK im Ersatz ohne QNH, EDTR Station
  j = jetzt(k, basis({ zusatz: '(Ersatz Speck)', qnh: null, farbe: GRAU }));
  assert.equal(j.text, 'Wind 212°/3 kt, Böen 4 (Ersatz Speck) · Seitenwind 3 kt · Piste 12 · vor 6 min');
  assert.equal(jetzt(k, basis({ zusatz: '(Möhlin)' })).text, 'Wind 212°/3 kt, Böen 4 (Möhlin) · Seitenwind 3 kt · Piste 12 · QNH 1033 · vor 6 min');
  // Böen 0 oder ohne Wert entfallen; Nord dreistellig 360; QNH abgerundet; ohne Farbe grau
  assert.equal(jetzt(k, basis({ boe: 0.4 })).text, 'Wind 212°/3 kt · Seitenwind 3 kt · Piste 12 · QNH 1033 · vor 6 min');
  j = jetzt(k, basis({ rwy: k.p1Rwy(360, kt(8), 0), dir: 360, kt: 8, boe: undefined, qnh: 1012.99, farbe: null }));
  assert.deepEqual([j.dot, j.text], [GRAU, 'Wind 360°/8 kt · Seitenwind 6 kt · Piste 30 · QNH 1012 · vor 6 min']);
  assert.equal(jetzt(k, basis({ rwy: k.p1Rwy(62, kt(5), 0), dir: 62, kt: 5, boe: null })).text,
    'Wind 062°/5 kt · Seitenwind 4 kt · Piste 12 · QNH 1033 · vor 6 min');
  // keine Höhen, keine Tausender, keine Zahl als Platzhalter
  assert.ok(!/NaN|undefined|null|'/.test(jetzt(k, basis({ boe: NaN, qnh: NaN })).text));
}
test('p1Jetzt: alle Zeilen aus Plan 4.1 wörtlich (frisch, windstill, Richtung fehlt, ohne Wind, veraltet, Zukunft, ohne Quelle, Meldung, Zusätze)', () => checkJetzt(make));

/* ── Verbindungszeile (Plan 4.2) ── */
const GRUPPEN = [['Messwerte', ['pfa', 'smn', 'speck']], ['Prognose', ['fc']], ['Briefing', ['ai']], ['Kameras', ['cam']]];
function checkNetz(mk) {
  const k = mk(), lage = k.lage();
  assert.equal(k.p1Netz(GRUPPEN, NOW), '');
  // aus dem Speicher gezeichnet, Abruf läuft
  lage.pfa = { ok: null, t: L(13, 42) };
  lage.fc = { ok: null, t: L(13, 50) };
  assert.equal(k.p1Netz(GRUPPEN, NOW), 'Gespeicherter Stand 13:42 – wird aktualisiert …');
  lage.smn = { ok: true, t: NOW };                       // eine Messquelle geglückt: Messwerte gelten als da
  assert.equal(k.p1Netz(GRUPPEN, NOW), 'Gespeicherter Stand 13:50 – wird aktualisiert …');
  lage.fc = { ok: true, t: NOW };
  assert.equal(k.p1Netz(GRUPPEN, NOW), '');
  // gescheitert mit Speicher; Messwerte erst, wenn alle ihre Quellen scheitern
  lage.pfa = { ok: false, t: L(13, 42) };
  assert.equal(k.p1Netz(GRUPPEN, NOW), '');
  lage.smn = { ok: false, t: L(13, 40) };
  lage.speck = { ok: false, t: null };
  lage.fc = { ok: false, t: L(13, 55) };
  assert.equal(k.p1Netz(GRUPPEN, NOW), '⚠ Keine Verbindung – Stand 13:42 (Messwerte, Prognose)');
  lage.fc = { ok: false, t: L(13, 31) };
  assert.equal(k.p1Netz(GRUPPEN, NOW), '⚠ Keine Verbindung – Stand 13:31 (Messwerte, Prognose)');
  lage.fc = { ok: false, t: L(13, 31, -1) };
  assert.equal(k.p1Netz(GRUPPEN, NOW), '⚠ Keine Verbindung – Stand gestern 13:31 (Messwerte, Prognose)');
  lage.fc = { ok: false, t: L(13, 31, -2) };
  assert.equal(k.p1Netz(GRUPPEN, NOW), '⚠ Keine Verbindung – Stand 06.12. 13:31 (Messwerte, Prognose)');
  // gescheitert ohne Speicher
  const o = mk(), l2 = o.lage();
  l2.pfa = { ok: false, t: null };
  l2.smn = { ok: false, t: null };
  l2.cam = { ok: true, t: NOW };
  assert.equal(o.p1Netz(GRUPPEN, NOW), '⚠ Keine Verbindung (Messwerte)');
  // ein Fehlschlag geht vor «wird aktualisiert»
  l2.ai = { ok: null, t: L(10, 0) };
  assert.equal(o.p1Netz(GRUPPEN, NOW), '⚠ Keine Verbindung (Messwerte)');
}
test('p1Netz: alle Zeilen aus Plan 4.2 wörtlich; Gruppe gescheitert erst, wenn alle Quellen scheitern; Stand = ältester letzter Erfolg', () => checkNetz(make));

test('p1Netz über p1Quelle: Start aus dem Speicher, Abruf hängt, Zeitlimit -> «Keine Verbindung» mit dem gespeicherten Stand', async () => {
  // Quellen mit keep in allen drei Seiten (fc, ai, dabs)
  const k = make({ fetch: () => new Promise(() => {}) }), gruppen = [['Prognose', ['fc']], ['Briefing', ['ai', 'dabs']]];
  k.p1Put('fc', 'x', L(13, 42));
  k.p1Quelle('fc', k.p1Json('u', 15000));
  k.p1Quelle('ai', k.p1Json('v', 15000));
  k.p1Quelle('dabs', k.p1Json('w', 15000));
  assert.equal(k.p1Netz(gruppen, NOW), 'Gespeicherter Stand 13:42 – wird aktualisiert …');
  k.fire();
  await tick(); await tick(); await tick();
  assert.equal(k.p1Netz(gruppen, NOW), '⚠ Keine Verbindung – Stand 13:42 (Prognose, Briefing)');
});

/* ── Sonnenzeile und Restzeit ── */
test('p1Rest: 0, 1, 59, 60, 165 und negativ', () => {
  const k = make();
  assert.deepEqual([0, 1, 59, 60, 165, -3, 0.4].map(k.p1Rest), [null, 'noch 1 min', 'noch 59 min', 'noch 1 h 00', 'noch 2 h 45', null, null]);
});
const SUN = { rise: '08:02', set: '16:34' };
const BASIS = '☀ Aufgang 08:02  ·  Untergang 16:34 (Lokal)';
function checkSonne(mk) {
  const k = mk();
  const flug = { wort: 'Flugtag bis', min: k.p1Min(SUN.set) + 30 };
  const fall = [
    [L(14, 19), flug, BASIS + ' · Flugtag bis 17:04, noch 2 h 45'],
    [L(8, 1), flug, BASIS + ' · Flugtag bis 17:04'],                                 // Minute vor Sonnenaufgang: ohne Restzeit
    [L(8, 2), flug, BASIS + ' · Flugtag bis 17:04, noch 9 h 02'],
    [L(16, 50), flug, BASIS + ' · Flugtag bis 17:04, noch 14 min'],
    [L(17, 3), flug, BASIS + ' · Flugtag bis 17:04, noch 1 min'],                    // Minute vor dem Ende
    [L(17, 4), flug, BASIS + ' · Flugtag bis 17:04, beendet'],
    [L(17, 5), flug, BASIS + ' · Flugtag bis 17:04, beendet'],
    [L(0, 30, 1), flug, BASIS + ' · Flugtag bis 17:04'],                              // 00:30 Uhr: vor Sonnenaufgang
    [L(23, 59), flug, BASIS + ' · Flugtag bis 17:04, beendet'],
    [L(13, 54), { wort: 'Betriebsschluss', min: 999, stand: null }, BASIS + ' · Betriebsschluss 16:39, noch 2 h 45'],
    [L(13, 54), { wort: 'Betriebsschluss', min: 999, stand: L(13, 31) }, BASIS + ' · Betriebsschluss 16:39 (Stand 13:31), noch 2 h 45'],
    [L(16, 39), { wort: 'Betriebsschluss', min: 999, stand: null }, BASIS + ' · Betriebsschluss 16:39, beendet'],
    [L(14, 19), null, BASIS],
    [L(14, 19), { wort: 'Flugtag bis', min: NaN }, BASIS]
  ];
  inZones((zone) => fall.forEach(([now, ende, soll]) => assert.equal(k.p1Sonne(SUN, ende, now), soll, zone + ' ' + new Date(now).toISOString())));
}
test('p1Sonne: Restzeit ab Sonnenaufgang, Minute vor und nach Aufgang und Ende, 00:30 Uhr, Stand, in fünf Zeitzonen des Geräts', () => checkSonne(make));

/* ── Open-Meteo: 48 h ab heute 00:00 ── */
// Aufbau wie die Antwort von api.open-meteo.com mit forecast_days=2, timezone=Europe/Zurich und den 16 Feldern der Seite
// (Werte gestellt: jedes Feld zählt die Stunde hoch, damit ein Versatz auffällt)
const FELDER = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'precipitation_probability', 'precipitation', 'cloud_cover', 'cape',
  'weather_code', 'temperature_2m', 'dew_point_2m', 'temperature_850hPa', 'temperature_700hPa', 'temperature_500hPa',
  'geopotential_height_850hPa', 'geopotential_height_700hPa', 'geopotential_height_500hPa'];
function om48() {
  const time = [];
  for (let i = 0; i < 48; i++) time.push('2026-12-' + (i < 24 ? '08' : '09') + 'T' + String(i % 24).padStart(2, '0') + ':00');
  const hourly = { time }, units = { time: 'iso8601' };
  FELDER.forEach((f, n) => { hourly[f] = time.map((t, i) => i * 100 + n); units[f] = 'x'; });
  return { latitude: 47.38, longitude: 8.76, generationtime_ms: 0.5, utc_offset_seconds: 3600, timezone: 'Europe/Zurich',
    timezone_abbreviation: 'GMT+1', elevation: 536, hourly_units: units, hourly };
}
function checkStunden(mk) {
  const k = mk(), d = om48(), roh = JSON.stringify(d);
  inZones((zone) => {
    const a = k.p1Stunden(d, k.p1Stunde(L(14, 20)), 12);
    assert.equal(a.hourly.time.length, 12, zone);
    assert.deepEqual([a.hourly.time[0], a.hourly.time[11]], ['2026-12-08T14:00', '2026-12-09T01:00'], zone);
    FELDER.forEach((f, n) => assert.deepEqual(a.hourly[f], d.hourly[f].slice(14, 26), f));
    assert.equal(a.hourly.wind_speed_10m[0], 1400);
    assert.deepEqual([a.elevation, a.timezone, a.hourly_units], [536, 'Europe/Zurich', d.hourly_units]);
    // Stunde 23
    const b = k.p1Stunden(d, k.p1Stunde(L(23, 59)), 12);
    assert.deepEqual([b.hourly.time[0], b.hourly.time[11], b.hourly.cape[0]], ['2026-12-08T23:00', '2026-12-09T10:00', 2306]);
    // Thermik: heute ab 00:00, 24 h
    const c = k.p1Stunden(d, k.p1Tag(L(14, 20)) + 'T00:00', 24);
    assert.deepEqual([c.hourly.time[0], c.hourly.time[23], c.hourly.time.length], ['2026-12-08T00:00', '2026-12-08T23:00', 24]);
  });
  // zu wenige Stunden: null; genau genug: da
  assert.equal(k.p1Stunden(d, '2026-12-09T14:00', 12), null);
  assert.equal(k.p1Stunden(d, '2026-12-09T12:00', 12).hourly.time[11], '2026-12-09T23:00');
  assert.equal(k.p1Stunden(d, '2026-12-10T00:00', 1), null);
  assert.equal(k.p1Stunden(d, k.p1Tag(L(0, 30, 1)) + 'T00:00', 24).hourly.time[0], '2026-12-09T00:00');
  for (const x of [null, undefined, {}, { hourly: {} }, { hourly: { time: [] } }, 'x']) assert.equal(k.p1Stunden(x, '2026-12-08T00:00', 1), null);
  assert.equal(JSON.stringify(d), roh, 'Antwort unverändert (Kopie)');
  checkStundenEcht(k);
}
// Echte Antwort von api.open-meteo.com mit der Adresse der Seite (08.12.2026, 16 Felder, 48 h, Wind in kn), in allen
// drei Repos dieselbe Datei
const OM_ECHT = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'open_meteo_48h_echt.json'), 'utf8'));
function checkStundenEcht(k) {
  const d = OM_ECHT, h = d.hourly, roh = JSON.stringify(d);
  assert.deepEqual([h.time.length, h.time[0], h.time[47], d.timezone, d.hourly_units.wind_speed_10m],
    [48, '2026-12-08T00:00', '2026-12-09T23:00', 'Europe/Zurich', 'kn']);
  assert.deepEqual(Object.keys(h).filter((f) => f !== 'time').sort(), FELDER.slice().sort());
  inZones((zone) => {
    // laufende Stunde 14:20 -> ab 14:00, 12 h
    const a = k.p1Stunden(d, k.p1Stunde(L(14, 20)), 12);
    assert.deepEqual([a.hourly.time.length, a.hourly.time[0], a.hourly.time[11]], [12, '2026-12-08T14:00', '2026-12-09T01:00'], zone);
    FELDER.forEach((f) => assert.deepEqual(a.hourly[f], h[f].slice(14, 26), zone + ' ' + f));
    assert.deepEqual([a.hourly.wind_speed_10m[0], a.hourly.wind_direction_10m[0]], [h.wind_speed_10m[14], h.wind_direction_10m[14]]);
    // Stunde 23: ab 23:00 über Mitternacht
    const b = k.p1Stunden(d, k.p1Stunde(L(23, 59)), 12);
    assert.deepEqual([b.hourly.time[0], b.hourly.time[11], b.hourly.wind_direction_10m[0], b.hourly.temperature_2m[1]],
      ['2026-12-08T23:00', '2026-12-09T10:00', h.wind_direction_10m[23], h.temperature_2m[24]], zone);
    // Thermik: heute ab 00:00
    const c = k.p1Stunden(d, k.p1Tag(L(14, 20)) + 'T00:00', 24);
    assert.deepEqual([c.hourly.time[0], c.hourly.time[23], c.hourly.cape.length], ['2026-12-08T00:00', '2026-12-08T23:00', 24], zone);
  });
  // zu wenige Stunden: ab 09.12. 13:00 fehlt die 12. Stunde; ab 12:00 reicht es genau
  assert.equal(k.p1Stunden(d, '2026-12-09T13:00', 12), null);
  assert.equal(k.p1Stunden(d, '2026-12-09T12:00', 12).hourly.time[11], '2026-12-09T23:00');
  assert.equal(k.p1Stunden(d, '2026-12-10T00:00', 24), null);
  assert.equal(JSON.stringify(d), roh, 'Antwort unverändert (Kopie)');
}
test('p1Stunden: 48-h-Antwort (erzeugt und echt), laufende Stunde, Stunde 23, heute ab 00:00, zu wenige Stunden, Kopie', () => checkStunden(make));

/* ── Mutationsproben am Kern: jede Änderung muss eine der Prüfungen oben rot machen ── */
function mutated(from, to) {
  assert.equal(KERN.split(from).length - 1, 1, 'Mutationsstelle nicht eindeutig: ' + from);
  return factory(KERN.replace(from, to));
}
test('Mutationsproben: Zukunftsprüfung, keep, Seitenwind veraltet, Sinus/Kosinus, Sonnenaufgang, Zeitlimit, Stundenversatz, Gruppenregel, überholte Antwort', async () => {
  const cases = [
    ['Zukunftsprüfung in p1Get entfernt', mutated('o.t > now + P1_ZUKUNFT_MIN * 60000 || ', ''), checkSpeicher],
    ['keep verzehnfacht', mutated('now - o.t > keep * 60000', 'now - o.t > keep * 600000'), checkSpeicher],
    ['Seitenwind im veralteten Zustand', mutated('if (!o.veraltet && num(o.kt)', 'if (num(o.kt)'), checkJetzt],
    ['Sinus und Kosinus getauscht', mutated('var head = Math.round(windKmh * Math.cos(diffRad)), cross = Math.round(windKmh * Math.sin(diffRad));',
      'var head = Math.round(windKmh * Math.sin(diffRad)), cross = Math.round(windKmh * Math.cos(diffRad));'), checkRwy],
    ['Prüfung «vor Sonnenaufgang» entfernt', mutated(' || jetzt < auf) return txt;', ') return txt;'), checkSonne],
    ['Zeitlimit entfernt', mutated("var timer = setTimeout(function () { if (!fertig) { fertig = true; reject(new Error('Zeitlimit')); } }, ms);",
      'var timer = 0;'), checkZeitlimit],
    ['p1Stunden um eine Stunde versetzt', mutated('.slice(i, i + n)', '.slice(i + 1, i + n + 1)'), checkStunden],
    ['Messwerte schon gescheitert, wenn eine Quelle scheitert', mutated('if (s.ok !== false) alle = false;', 'if (s.ok === null) alle = false;'), checkNetz],
    ['Zukunft in der «Jetzt»-Zeile nicht geprüft', mutated('if (num(o.zeit) && o.zeit > now + P1_ZUKUNFT_MIN * 60000) return', 'if (false) return'), checkJetzt],
    ['überholte Antwort setzt die Lage', mutated('if (nr < n.fertig) return r;', ''), checkUeberholt],
    ['überholte Antwort speichert', mutated('if (nr > n.fertig) p1Put(name, v, now);', 'p1Put(name, v, now);'), checkUeberholt]
  ];
  for (const [label, mk, check] of cases) {
    await check(make);                                       // unverändert grün
    let caught = false;
    try { await check(mk); } catch (err) { caught = true; }
    assert.ok(caught, 'Mutante nicht erkannt: ' + label);
  }
});
