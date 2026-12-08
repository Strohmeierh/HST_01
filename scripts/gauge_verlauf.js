// Verlauf der Platzstation EDSF für die Seite (Paket 2, Plan vom 08.12.2026, Abschnitt 4.3).
//
// Läuft im 5-Minuten-Job «Update cam status» (Schritt «Verlauf der Platzstation», continue-on-error): liest
// gauge-data.txt (schreibt der Workflow «Wetterdaten aktualisieren») und data/gauge_verlauf.json, hängt den Stand der
// Station als Punkt an und kürzt auf gut 3 Stunden. Die Seite zeichnet daraus die Karte «Verlauf am Platz».
// Nur dieser Job schreibt die Datei (Concurrency-Gruppe cam-status, läuft nie doppelt).
//
// Datei data/gauge_verlauf.json, eine Zeile JSON plus LF, Punkte aufsteigend nach t_utc:
//   {"schema_version":1,"quelle":"gauge-data.txt","punkte":[{"t_utc":"2026-12-08T17:10:00Z","wind_kt":1.6,"boe_kt":2.7,
//    "temp_c":-1.7,"dew_c":-2.5}]}
//   wind_kt immer eine Zahl; boe_kt, temp_c und dew_c sind null, wenn der Wert fehlt oder unplausibel ist.
//
// Regeln:
// - Punkt aus gauge-data.txt nur, wenn: Objekt; SensorContactLost nicht «1»; timeUTC lesbar (wie edsfTimeMs der Seite)
//   und höchstens 5 min in der Zukunft; windunit «km/h»; wspeed 0…280 km/h. Zahlen wie edsfNum der Seite (Zahl oder Text
//   mit Komma oder Punkt). wind_kt und boe_kt = km/h / 1,852 auf eine Stelle; boe_kt aus wgust (0…370 km/h);
//   temp_c (−50…60 °C) und dew_c (−60…50 °C) nur bei tempunit «C». Über 150 kt Wind kein Punkt (so verwirft der
//   nächste Lauf nie einen Punkt, den dieser geschrieben hat).
// - Neuer Punkt nur, wenn er jünger ist als der jüngste gespeicherte (kein doppelter, kein älterer).
// - Kürzung: nur Punkte höchstens 185 min vor dem jüngsten Punkt, höchstens die jüngsten 60. Bezug ist der jüngste Punkt,
//   nicht die Uhr: fällt die Station aus, bleibt die Datei stehen (kein Commit je Lauf).
// - Bestehende Datei unlesbar oder falsches Schema: Neuaufbau. Gespeicherte Punkte einzeln geprüft (t_utc in der Form
//   dieses Skripts, höchstens 5 min in der Zukunft, wind_kt Zahl 0…150); unbrauchbare fallen weg.
// - Geschrieben wird nur bei Änderung, über eine Temp-Datei und renameSync. Exit 0 auch ohne neuen Punkt
//   (Sensorausfall, alte oder kaputte gauge-data.txt); Exit 1 nur bei einer unerwarteten Ausnahme.
//
// Ohne Abhängigkeiten, alte Syntax (läuft ab Node 18). Aufruf im Repo-Wurzelordner: node scripts/gauge_verlauf.js
// Test: tests/gauge-verlauf.test.js (Workflow: tests/workflow-verlauf.test.js)
'use strict';

var fs = require('fs');
var path = require('path');

var SCHEMA = 1;
var QUELLE = 'gauge-data.txt';
var MIN_MS = 60000;
var ZUKUNFT_MS = 5 * MIN_MS;        // weiter in der Zukunft: unbrauchbar
var SPANNE_MS = 185 * MIN_MS;       // Kürzung: höchstens so weit vor dem jüngsten Punkt
var MAX_PUNKTE = 60;
var KMH_JE_KT = 1.852;
var MAX_WIND_KMH = 280;
var MAX_BOE_KMH = 370;
var MAX_WIND_KT = 150;
var MAX_BOE_KT = rund1(MAX_BOE_KMH / KMH_JE_KT);    // 199,8

function rund1(x) { return Math.round(x * 10) / 10; }
function anzahl(n, eins, mehr) { return n + ' ' + (n === 1 ? eins : mehr); }
function ohneBom(s) { return s.charCodeAt(0) === 0xFEFF ? s.slice(1) : s; }
function imBereich(v, lo, hi) { return v !== null && v >= lo && v <= hi ? v : null; }
function zahlDatei(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

// wie edsfNum der Seite: endliche Zahl oder Text mit Komma oder Punkt («5,6», «0.6»); alles andere null
function zahl(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v !== 'string' || !/^\s*[-+]?\d+(?:[.,]\d+)?\s*$/.test(v)) return null;
  return parseFloat(v.replace(',', '.'));
}

// wie edsfTimeMs der Seite: timeUTC «2026,12,08,17,10,00» (Sekunden dürfen fehlen) in ms; unlesbar: null
function zeitMs(s) {
  var m = typeof s === 'string' ? /^\s*(\d{4}),(\d{1,2}),(\d{1,2}),(\d{1,2}),(\d{1,2})(?:,(\d{1,2}))?\s*$/.exec(s) : null;
  if (!m) return null;
  var mo = +m[2], d = +m[3], h = +m[4], mi = +m[5], se = m[6] === undefined ? 0 : +m[6];
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || se > 59) return null;
  var t = Date.UTC(+m[1], mo - 1, d, h, mi, se);
  return new Date(t).getUTCDate() === d ? t : null;     // kein 31.11.
}

function isoText(t) { return new Date(t).toISOString().slice(0, 19) + 'Z'; }

// t_utc der Datei, nur genau in der Form, die dieses Skript schreibt; unlesbar (auch 30.02. oder 24:00): null
function isoMs(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s)) return null;
  var t = Date.parse(s);
  return isFinite(t) && isoText(t) === s ? t : null;
}

// Stand aus gauge-data.txt (geparst) → { punkt (Form der Datei) oder null, t (ms), grund (Text, wenn kein Punkt) }
function pruefe(g, now) {
  function nein(grund) { return { punkt: null, t: null, grund: grund }; }
  if (!g || typeof g !== 'object' || Array.isArray(g)) return nein('gauge-data.txt ist kein Objekt');
  if (String(g.SensorContactLost) === '1') return nein('Sensorausfall, SensorContactLost 1');
  var t = zeitMs(g.timeUTC);
  if (t === null) return nein('timeUTC unlesbar');
  if (t > now + ZUKUNFT_MS) return nein('Messzeit mehr als 5 min in der Zukunft');
  if (g.windunit !== 'km/h') return nein('windunit nicht km/h');
  var ws = imBereich(zahl(g.wspeed), 0, MAX_WIND_KMH);
  if (ws === null) return nein('wspeed fehlt oder ausserhalb 0…280 km/h');
  var kt = rund1(ws / KMH_JE_KT);
  if (kt > MAX_WIND_KT) return nein('Wind über 150 kt');
  var boe = imBereich(zahl(g.wgust), 0, MAX_BOE_KMH), celsius = g.tempunit === 'C';
  return {
    punkt: {
      t_utc: isoText(t),
      wind_kt: kt,
      boe_kt: boe === null ? null : rund1(boe / KMH_JE_KT),
      temp_c: celsius ? imBereich(zahl(g.temp), -50, 60) : null,
      dew_c: celsius ? imBereich(zahl(g.dew), -60, 50) : null
    },
    t: t,
    grund: ''
  };
}

// Punkt aus gauge-data.txt (geparst) in der Form der Datei, oder null
function punktAus(gauge, now) { return pruefe(gauge, now).punkt; }

// gespeicherter Punkt → { t, p } oder null; die übrigen Felder werden auf Zahl im Bereich oder null gebracht
function ausDatei(q, now) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
  var t = isoMs(q.t_utc);
  if (t === null || t > now + ZUKUNFT_MS) return null;
  var w = imBereich(zahlDatei(q.wind_kt), 0, MAX_WIND_KT);
  if (w === null) return null;
  return {
    t: t,
    p: {
      t_utc: q.t_utc,
      wind_kt: w,
      boe_kt: imBereich(zahlDatei(q.boe_kt), 0, MAX_BOE_KT),
      temp_c: imBereich(zahlDatei(q.temp_c), -50, 60),
      dew_c: imBereich(zahlDatei(q.dew_c), -60, 50)
    }
  };
}

// bestehende Datei → { liste: [{ t, p }] aufsteigend ohne doppelte Zeiten, verworfen, neuaufbau }
function gespeichert(prevText, now) {
  var o = null;
  if (typeof prevText === 'string') {
    try { o = JSON.parse(ohneBom(prevText)); } catch (e) { o = null; }
  }
  if (!o || typeof o !== 'object' || Array.isArray(o) || o.schema_version !== SCHEMA || !Array.isArray(o.punkte)) {
    return { liste: [], verworfen: 0, neuaufbau: typeof prevText === 'string' };
  }
  var gut = [], verworfen = 0;
  o.punkte.forEach(function (q) {
    var e = ausDatei(q, now);
    if (e) gut.push(e); else verworfen++;
  });
  gut.sort(function (a, b) { return a.t - b.t; });
  var liste = [];
  gut.forEach(function (e) {
    if (liste.length && liste[liste.length - 1].t === e.t) verworfen++;
    else liste.push(e);
  });
  return { liste: liste, verworfen: verworfen, neuaufbau: false };
}

// höchstens 185 min vor dem jüngsten Punkt, höchstens die jüngsten 60 (liste aufsteigend)
function kuerze(liste) {
  if (!liste.length) return liste;
  var jung = liste[liste.length - 1].t;
  var r = liste.filter(function (e) { return jung - e.t <= SPANNE_MS; });
  return r.length > MAX_PUNKTE ? r.slice(r.length - MAX_PUNKTE) : r;
}

function dateiText(liste) {
  return JSON.stringify({ schema_version: SCHEMA, quelle: QUELLE, punkte: liste.map(function (e) { return e.p; }) }) + '\n';
}

// Reine Funktion: { gaugeText, prevText (null: Datei fehlt), now (ms) } → { text, geaendert, meldung }
function lauf(o) {
  var now = o ? o.now : undefined;
  if (typeof now !== 'number' || !isFinite(now)) throw new TypeError('lauf: now fehlt');
  var prevText = typeof o.prevText === 'string' ? o.prevText : null;
  var alt = gespeichert(prevText, now);

  var r;
  if (typeof o.gaugeText !== 'string') {
    r = { punkt: null, t: null, grund: 'gauge-data.txt fehlt' };
  } else {
    var g, lesbar = true;
    try { g = JSON.parse(ohneBom(o.gaugeText)); } catch (e) { lesbar = false; }
    r = lesbar ? pruefe(g, now) : { punkt: null, t: null, grund: 'gauge-data.txt ist kein gültiges JSON' };
  }

  var liste = alt.liste.slice(), neu = false;
  var juengster = liste.length ? liste[liste.length - 1].t : null;
  if (r.punkt) {
    if (juengster === null || r.t > juengster) {
      liste.push({ t: r.t, p: r.punkt });
      neu = true;
    } else {
      r.grund = 'Stand ' + r.punkt.t_utc + ' nicht jünger als der letzte Punkt';
    }
  }
  var vorKuerzung = liste.length;
  liste = kuerze(liste);
  var text = dateiText(liste);
  // ohne bestehende Datei und ohne Punkt wird keine leere Datei angelegt
  var geaendert = prevText === null ? liste.length > 0 : text !== prevText;

  var teile = [neu ? 'neuer Punkt ' + r.punkt.t_utc + ' (Wind ' + String(r.punkt.wind_kt).replace('.', ',') + ' kt)'
                   : 'kein neuer Punkt (' + r.grund + ')'];
  if (alt.neuaufbau) teile.push('bestehende Datei unlesbar oder falsches Schema, Neuaufbau');
  if (alt.verworfen) teile.push(anzahl(alt.verworfen, 'unbrauchbarer Punkt', 'unbrauchbare Punkte') + ' verworfen');
  if (vorKuerzung > liste.length) teile.push(anzahl(vorKuerzung - liste.length, 'alter Punkt', 'alte Punkte') + ' entfernt');
  teile.push(anzahl(liste.length, 'Punkt', 'Punkte'));
  teile.push(geaendert ? 'Datei wird geschrieben' : (prevText === null ? 'keine Datei angelegt' : 'Datei unverändert'));
  return { text: text, geaendert: geaendert, meldung: 'Verlauf: ' + teile.join(', ') + '.' };
}

// Datei lesen; fehlt sie: null. Jeder andere Lesefehler ist unerwartet.
function lies(pfad) {
  try { return fs.readFileSync(pfad, 'utf8'); }
  catch (e) {
    if (e && e.code === 'ENOENT') return null;
    throw e;
  }
}

function main() {
  var wurzel = path.resolve(__dirname, '..');
  var ziel = path.join(wurzel, 'data', 'gauge_verlauf.json');
  var r = lauf({ gaugeText: lies(path.join(wurzel, 'gauge-data.txt')), prevText: lies(ziel), now: Date.now() });
  if (r.geaendert) {
    var tmp = ziel + '.tmp';
    try {
      fs.writeFileSync(tmp, r.text);
      fs.renameSync(tmp, ziel);
    } finally {
      if (fs.existsSync(tmp)) {
        try { fs.unlinkSync(tmp); } catch (e) { /* nichts */ }
      }
    }
  }
  console.log(r.meldung);
}

module.exports = { lauf: lauf, punktAus: punktAus };

if (require.main === module) {
  try {
    main();
  } catch (e) {
    console.error('Verlauf: unerwarteter Fehler: ' + (e && e.stack ? e.stack : e));
    process.exitCode = 1;
  }
}
