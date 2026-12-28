// Tests für den Rechenweg der Dichtehöhe (index.html). Wunsch vom 28.12.2026: In der Kachel "Dichtehöhe" öffnet ein
// Knopf "?" ein Fenster, das Schritt für Schritt zeigt, wie die Zahl aus den aktuellen Messwerten entsteht.
// Kachel und Fenster nutzen dieselbe Rechnung (daRechnung). Seit Version 2 (28.12.2026 abends) rechnet sie exakt nach
// ICAO-Standardatmosphäre für trockene Luft, die Druckhöhe ist dieselbe wie im Streckenrechner (perf/perf.js). Die
// frühere Faustformel steht im Fenster nur noch zum Vergleich. Aufbau wie tests/dichtehoehe.test.js im Repo LSZK-Webcams.
// Der Test schneidet den Wetterteil aus index.html (wie seite.test.js) und zeichnet über wxZeigen das ganze Wetterfeld.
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
const perf = require(path.join(ROOT, 'perf', 'perf.js'));
const json = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'));
const TSD = cut('    function aiThousands(n)', '    // Höhenbänder aus DABS/dipul');
const REIN = cut('    /* ── Dichtehöhe: Rechnung und Hilfe-Fenster', '    // Fenster zur Dichtehöhe: daStand setzt renderWetter');
const FENSTER = cut('    // Fenster zur Dichtehöhe: daStand setzt renderWetter', '    function renderWetter(');
const KACHEL = cut('      // Dichtehöhe, nur mit gültigen Zahlen', '      function stat(label, val, sub) {');
const P1_KERN = cut('    var P1 = { ', '    /* ── Kamera-Refresh');
const WETTER = cut('    /* Feste Schnittstelle für weitere Module der Seite', '    /* ── Open-Meteo: Prognose');   // enthält REIN, FENSTER und KACHEL
const VERDRAHTUNG = cut('    // Rechenweg Dichtehöhe: Fenster schliessen per Hintergrund', '    renderAiButton();\n    loadAi();');

// Die reinen Funktionen brauchen ausser aiThousands nichts von der Seite
const P = new Function(TSD + REIN + '\nreturn { daRechnung: daRechnung, daFaust: daFaust, daFarbe: daFarbe, daZahl: daZahl, daHilfeHtml: daHilfeHtml,' +
  ' aiThousands: aiThousands, elev: DA_ELEV_FT };')();
const GRUEN = '#10b981', GELB = '#f59e0b', ROT = '#ef4444';
const text = (h) => h.replace(/<sup>/g, '^').replace(/<\/sup>/g, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/ +/g, ' ').trim();   // <sup>x</sup> wird ^x
const stand = (tempC, qnh, extra) => Object.assign(P.daRechnung(P.elev, tempC, qnh),
  { qnhGanz: Math.floor(qnh), zeit: '16:40&nbsp;Uhr', veraltet: false }, extra);
// Unabhängige Referenz aus den ICAO-Grundgrössen: Dichte aus p / (R × T), nicht aus den gerundeten Exponenten der Seite
function referenz(elev, tempC, qnh) {
  const g = 9.80665, R = 287.05287, L = 0.0065, T0 = 288.15, RHO0 = 1.225, n = g / (R * L), ftVoll = T0 / L / 0.3048;
  const pa = Math.ceil(elev + ftVoll * (1 - Math.pow(qnh / 1013.25, 1 / n)) - 1e-9);
  const p = 1013.25 * Math.pow((T0 - L * pa * 0.3048) / T0, n);
  const rho = p * 100 / (R * (tempC + 273.15));
  return { pa, p, sigma: rho / RHO0, da: ftVoll * (1 - Math.pow(rho / RHO0, 1 / (n - 1))) };
}

/* ── Rechnung ── */
test('daRechnung: unabhängig gerechnete Sollwerte (Platz 2885 ft)', () => {
  assert.equal(P.elev, 2885);
  [ // tempC, QNH, Druckhöhe, Luftdruck, Dichteverhältnis, Dichtehöhe, Farbe
    [4.6, 1024.1, 2590, 921.94, 0.94395, 1958, GRUEN],              // Station am 28.12.2026, 16:40 Uhr
    [9, 1023.1, 2618, 920.99, 0.92828, 2521, GRUEN],
    [22, 1015.2, 2832, 913.76, 0.88042, 4288, GELB],               // milder Sommertag
    [30, 1015, 2838, 913.56, 0.85700, 5179, ROT],                  // heisser Sommertag
    [33, 1008, 3029, 907.15, 0.84264, 5735, ROT],
    [-20, 1035, 2297, 931.92, 1.04690, -1575, GRUEN]               // sehr kalt und hoher Druck: negative Dichtehöhe
  ].forEach(([t, q, pa, p, sigma, da, farbe]) => {
    const r = P.daRechnung(2885, t, q), was = t + ' °C, ' + q + ' hPa';
    assert.deepEqual(Object.keys(r), ['elevFt', 'tempC', 'qnh', 'pressAlt', 'druck', 'sigma', 'densAlt']);
    assert.deepEqual([r.elevFt, r.tempC, r.qnh, r.pressAlt, r.druck.toFixed(2), r.sigma.toFixed(5), r.densAlt],
      [2885, t, q, pa, p.toFixed(2), sigma.toFixed(5), da], was);
    assert.equal(P.daFarbe(r.densAlt), farbe, was);
  });
});

test('daRechnung: bei ISA-Temperatur in der Druckhöhe ist die Dichtehöhe gleich der Druckhöhe', () => {
  const null0 = P.daRechnung(0, 15, 1013.25);
  assert.ok(null0.pressAlt === 0 && null0.densAlt === 0, 'Meereshöhe');
  for (let q = 9600; q <= 10500; q += 7) {
    const pa = P.daRechnung(2885, 0, q / 10).pressAlt;
    assert.equal(P.daRechnung(2885, 15 - 0.0065 * 0.3048 * pa, q / 10).densAlt, pa, 'QNH ' + q / 10);
  }
});

const raster = (f) => { let n = 0; for (let t = -200; t <= 380; t += 5) for (let q = 9850; q <= 10400; q += 5) { f(t / 10, q / 10); n++; } return n; };
test('daRechnung: Raster gegen die unabhängige Referenz (Dichte aus p / (R × T), Standarddichte 1,225 kg/m³)', () => {
  const n = raster((t, q) => {
    const r = P.daRechnung(2885, t, q), x = referenz(2885, t, q), was = t + ' °C, ' + q + ' hPa: ';
    if (r.pressAlt !== x.pa) assert.fail(was + 'Druckhöhe ' + r.pressAlt + ' statt ' + x.pa);
    if (Math.abs(r.druck - x.p) > 1e-3 || Math.abs(r.sigma - x.sigma) > 1e-6) assert.fail(was + 'Luftdruck oder Dichte');
    if (Math.abs(r.densAlt - x.da) > 0.51) assert.fail(was + r.densAlt + ' statt ' + x.da);
  });
  assert.equal(n, 117 * 111);
});

test('Druckhöhe der Kachel = Druckhöhe des Streckenrechners (perf/perf.js), gleiche Platzhöhe', () => {
  const af = json('perf', 'airfields', 'edsf.json');
  assert.deepEqual(af.elevation, { value: P.elev, unit: 'ft' });
  for (let q = 90000; q <= 110000; q += 1) {                       // ganzer zulässiger Bereich in Schritten von 0,01 hPa
    const soll = Math.ceil(perf.pressureAltitudeFt(P.elev, q / 100) - perf.EPS), ist = P.daRechnung(P.elev, 9, q / 100).pressAlt;
    if (ist !== soll) assert.fail('QNH ' + q / 100 + ': ' + ist + ' statt ' + soll);
  }
  ['dr400', 'ev97'].forEach((id) => {                              // und das Feld im Ergebnis der ganzen Rechnung
    const ac = json('perf', 'aircraft', id + '.json');
    [985, 1000.4, 1013.2, 1013.25, 1024, 1024.1, 1040].forEach((q) => {
      const res = perf.compute(ac, af, { tempC: 9, qnhHpa: q, windDirTrue: 290, windKt: 3, runwayWet: false });
      assert.equal(res.pressureAltitudeTableFt, P.daRechnung(P.elev, 9, q).pressAlt, id + ', QNH ' + q);
    });
  });
});

test('Umstellung von der Faustformel auf die exakte Rechnung: Grösse der Änderung begrenzt', () => {
  // Bis 28.12.2026 rechnete die Kachel mit 28 ft je hPa und 118,8 ft je °C. Diese Zahlen gelten nur um die Standard-
  // atmosphäre auf Meereshöhe: je weiter Temperatur und Druck davon weg sind, desto grösser der Fehler. Die Änderung ist
  // gewollt (gleich wie der Streckenrechner), darf aber nicht aus dem Rahmen fallen. Die alte Zahl lag um höchstens 248 ft
  // zu hoch (38 °C und 985 hPa) und um höchstens 29 ft zu tief (um 9 °C und 1040 hPa).
  let max = -Infinity, min = Infinity, wo = null;
  raster((t, q) => {
    const pa = 2885 + (1013.25 - q) * 28, frueher = Math.round(pa + 118.8 * (t - (15 - (pa / 1000 * 2))));
    const d = frueher - P.daRechnung(2885, t, q).densAlt;
    if (d > max) { max = d; wo = [t, q]; }
    if (d < min) min = d;
  });
  assert.deepEqual([max, wo, min], [248, [38, 985], -29]);
});

test('daFaust: Handrechnung mit 1013, 28 ft je hPa, 2 °C je 1000 ft und 120 ft je °C', () => {
  const f = P.daFaust(2885, 4.6, 1024);
  assert.deepEqual([f.pressAlt, f.isaTemp, f.densAlt], [2577, 9.85, 1947], 'ISA-Temperatur auf zwei Stellen gerundet (genau 9,846)');
  assert.deepEqual(P.daFaust(0, 15, 1013), { pressAlt: 0, isaTemp: 15, densAlt: 0 });
});

test('daFarbe: grün bis 3500 ft, gelb darüber, rot über 5000 ft', () => {
  assert.deepEqual([-500, 3500, 3501, 5000, 5001].map(P.daFarbe), [GRUEN, GRUEN, GELB, GELB, ROT]);
});

test('daZahl: Tausenderpunkt, Dezimalkomma, echtes Minus, nie "−0"', () => {
  assert.deepEqual([[2590.4, 0], [145442.16, 0], [-1575, 0], [-12, 0], [0, 0], [-0.4, 0]].map((x) => P.daZahl(x[0], x[1])), ['2.590', '145.442', '−1.575', '−12', '0', '0']);
  assert.deepEqual([[1024.1, 1], [-8.5328, 1], [15, 1], [-0.04, 1], [-0.06, 1], [0.9439531, 5]].map((x) => P.daZahl(x[0], x[1])), ['1024,1', '−8,5', '15,0', '0,0', '−0,1', '0,94395']);
});

/* ── Inhalt des Fensters ── */
test('daHilfeHtml: Ausgangswerte und vier Schritte mit eingesetzten Zahlen, Ergebnis wie in der Kachel', () => {
  const s = stand(4.6, 1024.1), h = P.daHilfeHtml(s), t = text(h);
  ['Platzhöhe 2.885 ft', 'QNH Station EDSF, 16:40 Uhr 1024,1 hPa', 'Temperatur Station EDSF, 16:40 Uhr 4,6 °C',
   '1. Druckhöhe Druckhöhe = Platzhöhe + 145.442 ft × (1 − (QNH / 1013,25 hPa)^0,190263)',
   '2.885 ft + 145.442 ft × (1 − (1024,1 / 1013,25)^0,190263) = 2.590 ft Aufgerundet wie im Streckenrechner',
   '2. Luftdruck in der Druckhöhe Luftdruck = 1013,25 hPa × (1 − Druckhöhe / 145.442 ft)^5,25588',
   '1013,25 × (1 − 2.590 ft / 145.442 ft)^5,25588 = 921,94 hPa Nach Standardatmosphäre. Das ist der Luftdruck am Platz (QFE).',
   '3. Dichteverhältnis Dichteverhältnis = (Luftdruck in der Druckhöhe / 1013,25 hPa) × (288,15 K / (Temperatur + 273,15))',
   '(921,94 / 1013,25) × (288,15 / (4,6 + 273,15)) = 0,94395 Luftdichte am Platz im Verhältnis zur Standarddichte auf Meereshöhe',
   '4. Dichtehöhe Dichtehöhe = 145.442 ft × (1 − Dichteverhältnis^0,234969)',
   '145.442 ft × (1 − 0,94395^0,234969) = 1.958 ft Grün bis 3.500 ft, gelb über 3.500 ft, rot über 5.000 ft'
  ].forEach((x) => assert.ok(t.includes(x), 'fehlt: ' + x + '\n' + t));
  assert.ok(h.includes('<b style="color:' + GRUEN + ';">' + P.aiThousands(s.densAlt) + '&nbsp;ft</b>'), h);
  assert.ok(!t.includes('veraltet') && !/Speck|MeteoSchweiz|'/.test(t), 'nichts aus der LSZK-Seite: ' + t);
});

test('daHilfeHtml: Punkt nur als Tausendertrenner, Komma nur vor Dezimalstellen, jede Zahl mit Tausenderpunkt trägt "ft"', () => {
  // Verwechslung wäre teuer: 145.442 ft als 145,442 gelesen. Darum: Jeder Punkt in einer Zahl trennt genau drei Ziffern und
  // die Zahl trägt die Einheit ft, auch mitten in der Rechnung (28.12.2026, wie EDTR).
  // Drücke stehen ohne Tausenderpunkt (wie QNH in Kachel und Streckenrechner) und keine Dezimalzahl hat drei Stellen,
  // die man für eine Tausendergruppe halten könnte.
  [[4.6, 1024.1], [33, 1008], [-20, 1035], [38, 985], [0, 1013.2]].forEach(([tempC, qnh]) => {
    const t = text(P.daHilfeHtml(stand(tempC, qnh))), zahlen = t.match(/\d[\d.,]*\d|\d/g);
    const mitPunkt = t.match(/\d+(?:\.\d+)+(?: ft\b)?/g);
    assert.ok(mitPunkt.length > 15, mitPunkt.join(' | '));
    mitPunkt.forEach((z) => assert.match(z, /^\d{1,3}(?:\.\d{3})+ ft$/, 'ohne Einheit: ' + z + '\n' + t));
    assert.ok(!t.includes('Tausender'), 'die Einheit macht den Hinweissatz überflüssig');
    assert.ok(zahlen.length > 40, zahlen.join(' '));
    zahlen.forEach((z) => {
      assert.match(z, /^(?:\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)$/, z);
      assert.ok(!/,\d{3}$/.test(z), 'drei Dezimalstellen: ' + z);
      if (/^\d{4,}$/.test(z)) assert.match(z, /^1[03]\d\d$|^10\d\d$/, 'nur hPa-Werte ohne Tausenderpunkt: ' + z);
    });
  });
});

test('daHilfeHtml: Nachrechnen aus den angezeigten Zahlen trifft jeden Schritt, die Dichtehöhe auf ±1 ft, die Faustformel genau', () => {
  const zahl = (x) => { const v = parseFloat(x.replace('−', '-').replace(/\./g, '').replace(',', '.')); assert.ok(isFinite(v), x); return v; };
  const N = '(−?[0-9.,]+)';
  let max = 0;
  raster((tempC, qnh) => {
    const t = text(P.daHilfeHtml(stand(tempC, qnh)));
    const lies = (re) => { const m = new RegExp(re.replace(/N/g, N)).exec(t); assert.ok(m, re + '\n' + t); return m.slice(1).map(zahl); };
    const [elev, k1, q, q0, e1, pa] = lies('N ft \\+ N ft × \\(1 − \\(N / N\\)\\^N\\) = N ft');
    const [p0, paIn, k2, e2, p] = lies('N × \\(1 − N ft / N ft\\)\\^N = N hPa');
    const [pIn, p1, t0, tIn, null0, sigma] = lies('\\(N / N\\) × \\(N / \\(N \\+ N\\)\\) = N ');
    const [k3, sIn, e3, da] = lies(' N ft × \\(1 − N\\^N\\) = N ft');
    assert.deepEqual([paIn, pIn, sIn, tIn, q], [pa, p, sigma, tempC, qnh], 'Zwischenwerte unverändert übernommen');
    assert.equal(Math.ceil(elev + k1 * (1 - Math.pow(q / q0, e1))), pa, tempC + ' °C, ' + qnh + ' hPa: Druckhöhe');
    assert.ok(Math.abs(p0 * Math.pow(1 - paIn / k2, e2) - p) < 0.0051, 'Luftdruck');
    assert.ok(Math.abs(pIn / p1 * t0 / (tIn + null0) - sigma) < 0.000012, 'Dichteverhältnis');
    max = Math.max(max, Math.abs(Math.round(k3 * (1 - Math.pow(sIn, e3))) - da));
    // Faustformel: die Handrechnung mit den angezeigten Zahlen geht genau auf, nicht nur auf ±1 ft
    const [fElev, f1013, fQ, f28, fPa] = lies('N ft \\+ \\(N − N\\) × N ft ≈ N ft');
    const [f15, f2, fPa2, f1000, fIsa] = lies('N − N × N ft / N ft ≈ N °C');
    const [fPa3, f120, fT, fIsa2, fDa] = lies('N ft \\+ N ft × \\(N − N\\) ≈ N ft');
    assert.deepEqual([fElev + (f1013 - fQ) * f28, fPa2, fPa3, fIsa2, f1000], [fPa, fPa, fPa, fIsa, 1000]);
    assert.ok(Math.abs(f15 - f2 * fPa2 / f1000 - fIsa) < 0.0051, 'ISA-Temperatur');
    assert.deepEqual([fT, Math.round(fPa3 + f120 * (fT - fIsa2)) + 0], [tempC, fDa], tempC + ' °C, ' + qnh + ' hPa: Faustformel');
  });
  assert.ok(max <= 1, 'Dichtehöhe: ' + max + ' ft Unterschied');
});

test('daHilfeHtml: Ergebnis in der Ampelfarbe der Kachel, nur dort eine Farbe', () => {
  [[4.6, 1024.1, GRUEN, '1.958'], [22, 1015.2, GELB, '4.288'], [33, 1008, ROT, '5.735']].forEach(([t, q, farbe, zahl]) => {
    const h = P.daHilfeHtml(stand(t, q));
    assert.ok(h.includes('<b style="color:' + farbe + ';">' + zahl + '&nbsp;ft</b>'), h);
    assert.equal(h.split('style="color:').length, 2, 'nur das Ergebnis ist gefärbt');
  });
});

test('daHilfeHtml: Faustformel zum Vergleich mit dem QNH in ganzen hPa, Differenz mit Richtung', () => {
  const faust = (s) => { const t = text(P.daHilfeHtml(s)); return t.slice(t.indexOf('Faustformel zum Vergleich')); };
  const t = faust(stand(4.6, 1024.1));
  ['Die Handrechnung, wie Piloten sie lernen und wie sie auch manche Online-Rechner zeigen, mit dem QNH in ganzen hPa (abgerundet).',
   'Druckhöhe ≈ Platzhöhe + (1013 − QNH) × 28 ft', '2.885 ft + (1013 − 1024) × 28 ft ≈ 2.577 ft',
   'ISA-Temperatur ≈ 15 °C − 2 °C × Druckhöhe / 1.000 ft', '15 − 2 × 2.577 ft / 1.000 ft ≈ 9,85 °C',
   'Dichtehöhe ≈ Druckhöhe + 120 ft × (Temperatur − ISA-Temperatur)', '2.577 ft + 120 ft × (4,6 − 9,85) ≈ 1.947 ft',
   'Das sind 11 ft unter dem exakten Wert. Der Unterschied kommt vom QNH in ganzen hPa und von den gerundeten Faustzahlen (1013 hPa, 28 ft je hPa, 120 ft je °C). Die Kachel zeigt immer den exakten Wert.'
  ].forEach((x) => assert.ok(t.includes(x), 'fehlt: ' + x + '\n' + t));
  assert.ok(!t.includes('Kacheln'), 'die QNH-Kachel zeigt hier eine Nachkommastelle: ' + t);
  assert.ok(faust(stand(33, 1008)).includes('≈ 5.911 ft Das sind 176 ft über dem exakten Wert.'), faust(stand(33, 1008)));
  const g = faust(stand(15, 1013.25, { elevFt: 0, pressAlt: 0, densAlt: 0 }));
  assert.ok(g.includes('≈ 0 ft Das ist hier gleich viel wie der exakte Wert. Die Kachel zeigt immer den exakten Wert.') && !g.includes('Unterschied'), g);
});

test('daHilfeHtml: negative Temperatur und negative Dichtehöhe mit echtem Minus, Einheiten hängen an der Zahl', () => {
  const h = P.daHilfeHtml(stand(-20, 1035)), t = text(h);
  ['Temperatur Station EDSF, 16:40 Uhr −20,0 °C', '(288,15 / (−20,0 + 273,15)) = 1,04690', '145.442 ft × (1 − 1,04690^0,234969) = −1.575 ft',
   '2.269 ft + 120 ft × (−20,0 − 10,46) ≈ −1.386 ft', 'Das sind 189 ft über dem exakten Wert.'].forEach((x) => assert.ok(t.includes(x), 'fehlt: ' + x + '\n' + t));
  assert.ok(!/-\d/.test(t), 'Bindestrich statt Minus: ' + t);
  assert.ok(!/\d (?:ft|hPa|°C|K|Uhr)\b/.test(h.replace(/<[^>]*>/g, '')) && !/\d °C/.test(h), 'normales Leerzeichen vor der Einheit: ' + h);
});

test('daHilfeHtml: veraltete Werte tragen den Hinweis der Kopfzeile, ohne Messzeit bleibt die Herkunft', () => {
  assert.ok(text(P.daHilfeHtml(stand(4.6, 1024.1, { veraltet: true }))).includes('4,6 °C ⚠ Daten evtl. veraltet Rechnung'));
  assert.ok(text(P.daHilfeHtml(stand(4.6, 1024.1, { zeit: '' }))).includes('QNH Station EDSF 1024,1 hPa Temperatur Station EDSF 4,6 °C'));
});

test('daHilfeHtml: ohne Messwerte ein Hinweis und keine Zahlen; Elemente ausgeglichen', () => {
  assert.equal(text(P.daHilfeHtml(null)), 'Keine aktuellen Messwerte');
  [null, stand(4.6, 1024.1), stand(-20, 1035, { veraltet: true })].forEach((s) => {
    const h = P.daHilfeHtml(s);
    ['div', 'span', 'b', 'sup'].forEach((x) => assert.equal((h.match(new RegExp('<' + x + '[ >]', 'g')) || []).length, h.split('</' + x + '>').length - 1, x + ': ' + h));
    assert.ok(!/undefined|NaN|null/.test(h), h);
  });
});

/* ── ganzes Wetterfeld und Fenster mit kleinem DOM ── */
const NOW = Date.UTC(2026, 11, 28, 15, 45, 0);                     // 16:45 Uhr in Hütten, 5 min nach der Messung
const AUSFALL = json('tests', 'fixtures', 'gauge_sensorausfall_2026-12-08.json');
// echter Datensatz der Station (Fixture mit allen Feldern) mit den Werten vom 28.12.2026, 16:40 Uhr
const gauge = (over) => Object.assign({}, AUSFALL, { SensorContactLost: '0', timeUTC: '2026,12,28,15,40,00', date: '2026.12.28 16:40',
  temp: '4,6', dew: '4,0', hum: '96', press: '1024,1', wspeed: '10', wgust: '15', avgbearing: '290', bearing: '290' }, over);

function seite(o) {
  o = o || {};
  const els = {}, tasten = [], meldungen = [], andere = { offen: false };   // andere: ein weiteres Fenster (Ampel, KI, Kamera) ist offen
  function el(id) {
    const cls = new Set(), lst = [];
    return { id, innerHTML: '', scrollTop: 0, fokus: [], style: {}, lst,
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
      addEventListener: (ev, f) => { assert.equal(ev, 'click'); lst.push(f); }, focus(x) { this.fokus.push(x); },
      querySelector: (sel) => els[id + ' ' + sel] || null };
  }
  ['wx-content', 'da-modal', 'da-modal-content', 'da-modal-close', 'da-modal-close2', 'da-modal .brf-modal-backdrop', 'da-modal .brf-modal-body']
    .forEach((id) => { els[id] = el(id); });
  let knopf = null;                                                // Element am Knopf: gibt es nur, solange die Kachel da ist
  const document = { body: el('body'),
    getElementById: (id) => {
      if (id !== 'da-hilfe') return els[id] || null;
      const html = els['wx-content'].innerHTML;
      if (!html.includes(' id="da-hilfe"')) return null;
      if (!knopf || knopf.html !== html) knopf = { html, e: el('da-hilfe') };
      return knopf.e;
    },
    querySelector: (sel) => { assert.equal(sel, '.brf-modal.open, .lightbox.open'); return andere.offen ? {} : els['da-modal'].classList.contains('open') ? els['da-modal'] : null; },
    addEventListener: (ev, f) => { assert.equal(ev, 'keydown'); tasten.push(f); } };
  const clock = { now: NOW };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  const window = { EdsfPerf: { update: (w) => { meldungen.push(w); } } };
  const daten = new Map(o.gespeichert ? [['edsf-p1-gauge', JSON.stringify(o.gespeichert)]] : []);
  const store = { getItem: (k) => (daten.has(k) ? daten.get(k) : null), setItem() {}, removeItem: (k) => { daten.delete(k); } };
  const t = new Function('window', 'document', 'briefing', 'renderBriefing', 'renderSun', 'Date', 'localStorage',
    P1_KERN + TSD + WETTER + VERDRAHTUNG + '\nreturn { wxZeigen: wxZeigen, wxAusSpeicher: wxAusSpeicher, daModalOpen: daModalOpen };'
  )(window, document, {}, () => {}, () => {}, FakeDate, store);
  const zeichne = (d) => { t.wxZeigen({ d, t: clock.now, ok: d !== null }, clock.now); return els['wx-content'].innerHTML; };
  return { els, document, window, zeichne, andere, t, clock, meldungen, offen: t.daModalOpen, taste: (key) => tasten.forEach((f) => f({ key })),
    inhalt: () => text(els['da-modal-content'].innerHTML), knopf: () => document.getElementById('da-hilfe') };
}
const kachel = (html) => { const a = html.indexOf('<div class="wx-stat"><div class="wx-stat-label da-label">Dichtehöhe'); return a < 0 ? '' : html.slice(a); };
const kachelHtml = (farbe, ft, m) => '<div class="wx-stat"><div class="wx-stat-label da-label">Dichtehöhe' +
  '<button type="button" class="da-hilfe" id="da-hilfe" onclick="openDaModal()" aria-label="Rechenweg Dichtehöhe anzeigen" aria-haspopup="dialog" title="Rechenweg anzeigen">?</button></div>' +
  '<div class="wx-stat-value" style="color:' + farbe + '; white-space: nowrap;">' + ft + '&nbsp;ft</div>' +
  '<div class="wx-stat-sub" style="white-space: nowrap;">' + m + '&nbsp;m</div></div></div></div>';

test('Kachel: Zahl in Ampelfarbe, Meter darunter aus dem exakten Wert, Knopf "?" neben der Beschriftung', () => {
  const s = seite();
  assert.equal(kachel(s.zeichne(gauge())), kachelHtml(GRUEN, '1.958', '597'));
  assert.equal(kachel(s.zeichne(gauge({ temp: '22,0', press: '1015,2' }))), kachelHtml(GELB, '4.288', '1.307'));
  assert.equal(kachel(s.zeichne(gauge({ temp: '33.0', press: '1008.0' }))), kachelHtml(ROT, '5.735', '1.748'), 'auch mit Punktzahlen');
  // negative Dichtehöhe: die Kachel behält den Bindestrich wie die übrigen Kacheln, das echte Minus steht nur im Fenster
  assert.equal(kachel(s.zeichne(gauge({ temp: '-20,0', press: '1035,0' }))), kachelHtml(GRUEN, '-1.575', '-480'));
  assert.equal(kachel(s.zeichne(gauge({ temp: '0,0' }))), kachelHtml(GRUEN, '1.394', '425'), '0 °C ist ein Messwert');
});

test('Kachel: erscheint unter denselben Bedingungen wie bisher', () => {
  const s = seite(), da = (over) => kachel(s.zeichne(gauge(over))) !== '';
  assert.ok(da({}));
  // veraltet oder ohne lesbare Messzeit: die Kachel bleibt (Warnung in der Kopfzeile)
  assert.ok(da({ timeUTC: '2026,12,28,10,00,00' }) && da({ timeUTC: '', date: '' }));
  [{ temp: '   - -' }, { temp: '' }, { temp: null }, { temp: undefined }, { press: '---' }, { press: '' }, { press: null }, { press: undefined }, { SensorContactLost: '1' }]
    .forEach((x) => assert.ok(!da(x), JSON.stringify(x)));
  assert.equal(kachel(s.zeichne(AUSFALL)), '');
  // unmögliche Werte: die Faustformel gab dafür noch eine Zahl (rund 31.000 ft bei Druck 0), die exakte Rechnung keine
  [{ press: '0,0' }, { press: '-5' }, { temp: '-300' }].forEach((x) => assert.ok(!da(x) && !s.els['wx-content'].innerHTML.includes('NaN'), JSON.stringify(x)));
  assert.equal(s.offen(), false);
});

test('Fenster: öffnet mit den Werten der Kachel, folgt neuen Messwerten, zeigt nach einem Ausfall keine alten Zahlen', () => {
  const s = seite(), rumpf = s.els['da-modal .brf-modal-body'];
  s.zeichne(gauge());
  assert.equal(s.inhalt(), '', 'geschlossen wird nichts gezeichnet');
  rumpf.scrollTop = 80;
  s.window.openDaModal();
  assert.ok(s.offen());
  assert.deepEqual([rumpf.scrollTop, s.document.body.style.overflow], [0, 'hidden']);
  assert.deepEqual(s.els['da-modal-close'].fokus, [{ preventScroll: true }], 'Fokus auf dem × des Fensters');
  assert.ok(s.inhalt().includes('= 1.958 ft') && s.inhalt().includes('Temperatur Station EDSF, 16:40 Uhr 4,6 °C') && s.inhalt().includes('(1013 − 1024) × 28'), s.inhalt());
  rumpf.scrollTop = 40;
  s.zeichne(gauge({ temp: '33,0', press: '1008,9', timeUTC: '2026,12,28,15,45,00' }));
  assert.ok(s.inhalt().includes('16:45 Uhr 33,0 °C') && !s.inhalt().includes('1.958 ft') && !s.inhalt().includes('16:40'), s.inhalt());
  assert.ok(s.inhalt().includes('16:45 Uhr 1008,9 hPa') && s.inhalt().includes('(1013 − 1008) × 28'), 'Faustformel: QNH abgerundet: ' + s.inhalt());
  assert.equal(s.els['da-modal-close'].fokus.length, 1, 'beim Nachführen bleibt der Fokus, wo er ist');
  assert.equal(rumpf.scrollTop, 40, 'beim Nachführen nicht springen');
  // Sensorausfall (auch wenn die Station noch eine Temperatur liefert), unlesbare Zahl, Abruf ohne Daten, Fehler beim Zeichnen
  const kaputt = gauge();
  Object.defineProperty(kaputt, 'rfall', { get() { throw new Error('kaputt'); } });
  [AUSFALL, gauge({ SensorContactLost: '1' }), gauge({ temp: '   - -' }), gauge({ press: '---' }), null, kaputt].forEach((d, i) => {
    s.zeichne(gauge());
    assert.ok(s.inhalt().includes('= 1.958 ft'), 'Werte wieder da: ' + i);
    s.zeichne(d);
    assert.equal(s.inhalt(), 'Keine aktuellen Messwerte', 'Fall ' + i);
    assert.equal(s.knopf(), null, 'Fall ' + i);
  });
  assert.ok(s.els['wx-content'].innerHTML.includes('Wetterdaten konnten nicht geladen werden.'));
  s.taste('Escape');                                               // ohne Knopf (keine Kachel) ohne Fehler schliessen
  assert.ok(!s.offen());
});

test('Fenster: Messzeit mit Tag, wenn sie nicht von heute ist, und Hinweis wie in der Kopfzeile ab 30 min', () => {
  const s = seite();
  const lauf = (over) => { const h = s.zeichne(gauge(over)); s.window.openDaModal(); return { kopf: h.includes('⚠ Daten evtl. veraltet'), t: s.inhalt() }; };
  let r = lauf({ timeUTC: '2026,12,28,15,16,00' });                // 29 min
  assert.deepEqual([r.kopf, r.t.includes('veraltet')], [false, false]);
  r = lauf({ timeUTC: '2026,12,28,15,15,00' });                    // 30 min
  assert.deepEqual([r.kopf, r.t.includes('⚠ Daten evtl. veraltet')], [true, true]);
  assert.ok(r.t.includes('QNH Station EDSF, 16:15 Uhr 1024,1 hPa'), r.t);
  assert.ok(lauf({ timeUTC: '2026,12,27,15,40,00' }).t.includes('Station EDSF, gestern 16:40 Uhr 4,6 °C'));
  assert.ok(lauf({ timeUTC: '2026,12,24,15,40,00' }).t.includes('Station EDSF, 24.12. 16:40 Uhr 4,6 °C'));
  assert.ok(lauf({ timeUTC: 'unlesbar' }).t.includes('Temperatur Station EDSF 4,6 °C'));
});

test('Start aus dem Speicher: Kachel und Fenster zeigen den gespeicherten Stand, der erste Abruf führt nach', () => {
  const s = seite({ gespeichert: { v: 1, t: NOW - 5 * 60000, d: gauge() } });
  assert.equal(s.t.wxAusSpeicher(NOW), true);
  assert.equal(kachel(s.els['wx-content'].innerHTML), kachelHtml(GRUEN, '1.958', '597'));
  s.window.openDaModal();
  assert.ok(s.inhalt().includes('= 1.958 ft'), s.inhalt());
  s.zeichne(gauge({ temp: '22,0', press: '1015,2' }));
  assert.ok(s.inhalt().includes('= 4.288 ft') && !s.inhalt().includes('1.958'), s.inhalt());
});

test('Fenster: schliesst per ×, Knopf, Hintergrund und Escape, Fokus zurück auf den Knopf der Kachel', () => {
  const s = seite();
  s.zeichne(gauge());
  const klick = (id) => () => { assert.equal(s.els[id].lst.length, 1, id); s.els[id].lst[0](); };
  [klick('da-modal-close'), klick('da-modal-close2'), klick('da-modal .brf-modal-backdrop'), () => s.taste('Escape')].forEach((zu, i) => {
    s.window.openDaModal();
    s.taste('Enter');
    assert.ok(s.offen(), 'andere Taste schliesst nicht');
    zu();
    assert.deepEqual([s.offen(), s.document.body.style.overflow], [false, '']);
    assert.deepEqual(s.knopf().fokus, new Array(i + 1).fill({ preventScroll: true }));
  });
  s.document.body.style.overflow = 'hidden';                       // geschlossen: Escape lässt die Sperre eines anderen Fensters stehen
  s.taste('Escape');
  assert.equal(s.document.body.style.overflow, 'hidden');
  s.window.openDaModal();                                          // und auch, wenn beide offen waren
  s.andere.offen = true;
  s.taste('Escape');
  assert.deepEqual([s.offen(), s.document.body.style.overflow], [false, 'hidden']);
});

test('Schnittstelle EDSF_WX und Meldung an den Rechner bleiben, wie sie sind', () => {
  const s = seite();
  s.zeichne(gauge());
  assert.deepEqual(Object.keys(s.window.EDSF_WX), ['src', 'srcLabel', 'time', 'ageMin', 'stale', 'windKt', 'windDir', 'gustKt', 'tempC', 'dewC', 'humPct', 'qnhHpa', 'rainMmH', 'rainTodayMm']);
  assert.deepEqual([s.window.EDSF_WX.tempC, s.window.EDSF_WX.qnhHpa, s.window.EDSF_WX.stale], [4.6, 1024.1, false]);
  assert.deepEqual([s.meldungen.length, s.meldungen[0]], [1, s.window.EDSF_WX]);
});

/* ── statische Prüfungen ── */
test('index.html: Fenster-Markup mit Fussnote, Formel nur einmal', () => {
  const m = cut('  <div class="brf-modal" id="da-modal"', '\n  <footer>');
  assert.ok(m.startsWith('  <div class="brf-modal" id="da-modal" role="dialog" aria-modal="true" aria-label="Rechenweg Dichtehöhe">'), m);
  const note = text(m.slice(m.indexOf('<div class="brf-note">'), m.indexOf('<div class="brf-modal-actions">')));
  ['Exakte Rechnung nach ICAO-Standardatmosphäre für trockene Luft', 'E6B und den AFM-Tabellen', 'Feuchte Luft ist dünner', 'An Sommertagen liegt die wirkliche Dichtehöhe rund 150 bis 350 ft höher, an sehr schwülen Tagen bis 400 ft.',
   'gerundet angezeigt', 'Richtwert', 'ersetzt die Leistungsrechnung nach AFM nicht']
    .forEach((x) => assert.ok(note.includes(x), 'fehlt: ' + x + '\n' + note));
  assert.deepEqual(['145442.16', '0.190263', '5.25588', '0.234969', '118.8'].map((x) => SRC.split(x).length - 1), [1, 1, 1, 1, 0], 'jede Konstante einmal, alte Formel weg');
  assert.equal(SRC.split('onclick="openDaModal()"').length - 1, 1);
});

test('Knopf: 18 px sichtbar, rund 32 px Trefffläche, ohne Einfluss auf die Höhe der Kachel', () => {
  const css = cut('    .da-hilfe {', '    .wx-updated {');
  assert.ok(css.includes('width: 18px; height: 18px; margin: -4px 0 -4px 6px; padding: 0;') && css.includes('border: 1px solid var(--accent)'), css);
  assert.ok(css.includes('-webkit-tap-highlight-color: transparent;'), css);
  assert.ok(css.includes(".da-hilfe::after { content: ''; position: absolute; top: -8px; right: -8px; bottom: -8px; left: -8px;"), css);
  assert.ok(SRC.includes('    .da-label { display: flex; align-items: center; }\n'));
});

test('Neuer Code: ES5 ohne Lookbehind, Pfeilfunktion, let/const, ?. und ??, kein ß', () => {
  [REIN, FENSTER, KACHEL, VERDRAHTUNG].forEach((c) => {
    assert.ok(!/\(\?<[=!]/.test(c) && !/=>|\b(?:let|const|class)\s+[A-Za-z_$]+\s*[={]|`|\.\.\./.test(c), c);
    assert.ok(!c.includes('?.') && !c.includes('??') && !c.includes('ß'), c);
  });
});
