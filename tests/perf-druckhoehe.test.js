// Tests für die anklickbare Druckhöhe im Streckenrechner (perf/perf-ui.js, Wunsch vom 28.12.2026): In der Zeile Messwerte
// und bei den Eingaben im Rechenweg ist die Druckhöhe ein Knopf mit "?". Er öffnet das Fenster #pa-modal aus index.html
// mit der Herleitung, gleich wie die Kachel "Dichtehöhe" (tests/dichtehoehe.test.js). Der Inhalt (paHelpHtml) kommt aus
// demselben Modell wie die Karte. Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ui = require(path.join(ROOT, 'perf', 'perf-ui.js'));
const core = require(path.join(ROOT, 'perf', 'perf.js'));
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const UI_SRC = fs.readFileSync(path.join(ROOT, 'perf', 'perf-ui.js'), 'utf8');
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ── Eigenheiten der Seite ── */
const AF = readJson('perf/airfields/edsf.json');
const INDEX = readJson('perf/aircraft/index.json');
const LIST = ui.parseIndex(INDEX).list;
const AIRCRAFT = LIST.map((e) => readJson('perf/aircraft/' + e.file));
const AC = AIRCRAFT.find((a) => a.id === 'dr400');
const NOW = Date.UTC(2026, 11, 28, 13, 45), MIN = 60000;           // 28.12.2026, 14:45 Uhr
const wx = (over) => Object.assign({
  src: 'edsf', srcLabel: 'Station EDSF', time: NOW - 15 * MIN, ageMin: 15, stale: false,
  windKt: 8, windDir: 290, gustKt: 14, tempC: 5.6, dewC: 3, humPct: 85, qnhHpa: 1023.3, rainMmH: 0, rainTodayMm: 0
}, over);
const SEP = '.';
const API = 'EdsfPerf';

/* ── Hilfen ── */
const ctx = (w, over) => Object.assign({
  dataState: 'ready', list: LIST, aircraft: AC, airfield: AF, wx: w, nowMs: NOW, detailsOpen: true, paHelp: true
}, over);
const help = (w, over) => ui.renderParts(ctx(w, over)).pa;
// Sichtbarer Text, <sup>x</sup> wird ^x
const text = (h) => h.replace(/<sup>/g, '^').replace(/<\/sup>/g, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const zahl = (x) => { const v = parseFloat(x.replace('−', '-').split(SEP).join('').replace(',', '.')); assert.ok(isFinite(v), x); return v; };
const N = "(−?[0-9][0-9',.]*)";
const lies = (t, re) => { const m = new RegExp(re.replace(/N/g, N)).exec(t); assert.ok(m, re + '\n' + t); return m.slice(1).map(zahl); };
const knopf = (ft) => '<button type="button" class="perf-pa" aria-haspopup="dialog" title="Rechenweg anzeigen" aria-label="Druckhöhe ' + ft +
  ' ft, Rechenweg anzeigen">Druckhöhe ' + ft + '&nbsp;ft <span class="perf-pa-q" aria-hidden="true">?</span></button>';
const teil = (h, von, bis) => { const a = h.indexOf(von); assert.ok(a >= 0, von); return h.slice(a, h.indexOf(bis, a)); };
const messwerte = (h) => teil(h, '<div class="perf-meas">', '</div>');
const eingaben = (h) => teil(h, '<span class="perf-calc-h">Eingaben:</span>', '</p>');
const LEER = 'Keine aktuellen Messwerte';
const HINWEIS = 'Gerechnet wird mit ungerundeten Zahlen, darum weicht die Handrechnung mit den angezeigten Stellen hier leicht ab. Die hochgestellte';

/* ── Knopf in der Karte ── */
test('Knopf: Druckhöhe in der Zeile Messwerte und bei den Eingaben, sonst nirgends; ohne Knopf bleibt derselbe Text', () => {
  AIRCRAFT.forEach((ac) => {
    const w = wx(), h = ui.renderHtml(ctx(w, { aircraft: ac })), ft = ui.fmtInt(core.compute(ac, AF, ui.buildModel(ctx(w)).res.input).pressureAltitudeTableFt);
    assert.ok(messwerte(h).endsWith(' · ' + knopf(ft)), ac.id + ': ' + messwerte(h));
    assert.ok(eingaben(h).includes(' · ' + knopf(ft) + ' '), ac.id + ': ' + eingaben(h));
    assert.equal(h.split('<button').length - 1, 2, ac.id);
    // Seite ohne Fenster: kein Knopf, sonst Zeichen für Zeichen gleich
    [false, undefined, null, 'x', 1].forEach((aus) => {
      const ohne = ui.renderHtml(ctx(w, { aircraft: ac, paHelp: aus }));
      assert.ok(!ohne.includes('<button') && !ohne.includes('perf-pa'), ac.id);
      assert.equal(h.split(knopf(ft)).join('Druckhöhe ' + ft + '&nbsp;ft'), ohne, ac.id);
    });
  });
});

test('Knopf: keiner in Fehlertexten und in Zuständen ohne Rechnung, das Fenster zeigt dann den Hinweis', () => {
  const hoch = clone(AF);
  hoch.elevation.value = 14000;
  const oben = ui.renderParts(ctx(wx(), { airfield: hoch }));
  assert.equal(oben.kind, 'calc-error');
  assert.ok(/Druckhöhe \d+.\d+&nbsp;ft (?:liegt )?über dem/.test(oben.body), oben.body);
  const faelle = {
    'calc-error': [ctx(wx(), { airfield: hoch }), ctx(wx({ qnhHpa: 700 }))],
    'no-wx': [ctx(null), ctx(wx({ qnhHpa: null })), ctx(wx({ time: NOW - 60 * MIN })), ctx(wx({ stale: true }))],
    'no-direction': [ctx(wx({ windDir: null, windKt: 9 }))],
    loading: [ctx(wx(), { dataState: 'loading' })],
    'data-error': [ctx(wx(), { dataState: 'error' })],
    'mass-error': [ctx(wx(), { massText: '1' })]
  };
  Object.keys(faelle).forEach((kind) => faelle[kind].forEach((c) => {
    const p = ui.renderParts(c);
    assert.equal(p.kind, kind);
    assert.ok(!p.body.includes('<button') && !p.body.includes('perf-pa'), kind + ': ' + p.body);
    assert.equal(text(p.pa), LEER, kind);
  }));
  [null, undefined, { kind: 'internal' }].forEach((m) => assert.equal(text(ui.paHelpHtml(m)), LEER));
});

/* ── Inhalt des Fensters ── */
test('Fenster: Wortlaut mit eingesetzten Zahlen (Platz 2885 ft, QNH 1023,3)', () => {
  assert.equal(text(help(wx())), 'Ausgangswerte Platzhöhe 2.885 ft QNH Station EDSF, 14:30 Uhr 1023,3 hPa ' +
    'Rechnung Druckhöhe = Platzhöhe + 145.442 ft × (1 − (QNH / 1013,25 hPa)^0,190263) ' +
    '2.885 ft + 145.442 ft × (1 − (1023,3 / 1013,25)^0,190263) = 2.611,6 ft Aufgerundet auf ganze ft = 2.612 ft ' +
    'Die hochgestellte Zahl ist ein Exponent (Taste "xʸ" auf dem Taschenrechner). ' +
    'Faustformel zum Vergleich Die Handrechnung, wie Piloten sie lernen und wie sie auch manche Online-Rechner zeigen, mit dem QNH in ganzen hPa (abgerundet). ' +
    'Druckhöhe ≈ Platzhöhe + (1013 − QNH) × 28 ft 2.885 ft + (1013 − 1023) × 28 ft ≈ 2.605 ft ' +
    'Das sind 7 ft unter dem exakten Wert. Der Unterschied kommt vom QNH in ganzen hPa und von den gerundeten Faustzahlen (1013 hPa, 28 ft je hPa). ' +
    'Der Rechner zeigt immer den exakten Wert. ' +
    'Wofür Die Druckhöhe ist die Höhe, die der Höhenmesser anzeigt, wenn er auf 1013 hPa eingestellt ist. Mit ihr und der Temperatur liest man die AFM-Tabellen oder rechnet die Faustregel. ' +
    'Nicht die Dichtehöhe nehmen, sonst zählt die Temperatur doppelt.');
});

test('Fenster: Handrechnung aus den angezeigten Zahlen geht auf, Ergebnis wie Kern, Karte und Kachel Dichtehöhe', () => {
  const vorzeichen = new Set();
  [AF.elevation.value, 0, -40, 480, 1759, 2200].forEach((elev) => {
    const af = clone(AF);
    af.elevation.value = elev;
    for (let q = 9600; q <= 10500; q += elev === AF.elevation.value ? 1 : 13) {
      const w = wx({ qnhHpa: q / 10 }), was = elev + ' ft, ' + q / 10 + ' hPa: ';
      const p = ui.renderParts(ctx(w, { airfield: af })), t = text(p.pa), soll = Math.ceil(core.pressureAltitudeFt(elev, q / 10) - core.EPS) + 0;   // + 0: nie −0
      const [e, k, qnh, q0, ex, roh, pa] = lies(t, 'N(?: ft)? \\+ N(?: ft)? × \\(1 − \\(N / N\\)\\^N\\) = N ft Aufgerundet auf ganze ft = N ft');
      const hand = e + k * (1 - Math.pow(qnh / q0, ex));
      assert.deepEqual([e, qnh, pa], [elev, q / 10, soll], was);
      if (Math.abs(hand - roh) > 0.0521) assert.fail(was + hand + ' statt ' + roh);
      if (Math.ceil(roh) !== pa) assert.fail(was + roh + ' aufgerundet ist nicht ' + pa);
      const da = Math.ceil(elev + 145442.16 * (1 - Math.pow(q / 10 / 1013.25, 0.190263)) - 1e-9) + 0;   // daRechnung in index.html
      assert.equal(pa, da, was + 'Dichtehöhe');
      assert.ok(messwerte(p.body).includes('Druckhöhe ' + ui.fmtInt(soll) + '&nbsp;ft') && eingaben(p.body).includes('Druckhöhe ' + ui.fmtInt(soll) + '&nbsp;ft'), was);
      // Faustformel mit dem QNH in ganzen hPa wie in der Kachel, Differenz mit Richtung
      const [e2, n0, ganz, f, faust] = lies(t, 'N(?: ft)? \\+ \\(N − N\\) × N(?: ft)? ≈ N ft'), d = faust - pa;
      assert.deepEqual([e2, n0, ganz, f, faust], [elev, 1013, Math.floor(q / 10), 28, elev + (1013 - Math.floor(q / 10)) * 28], was);
      assert.ok(t.includes(d === 0 ? ' ft Das ist hier gleich viel wie der exakte Wert. Der Rechner zeigt immer den exakten Wert.'
        : 'Das sind ' + ui.fmtInt(Math.abs(d)) + ' ft ' + (d < 0 ? 'unter' : 'über') + ' dem exakten Wert. Der Unterschied kommt'), was + d + '\n' + t);
      vorzeichen.add(Math.sign(d));
    }
  });
  assert.deepEqual([...vorzeichen].sort(), [-1, 0, 1], 'alle drei Fälle geprüft');
});

test('Fenster: mehr Nachkommastellen, wo das Aufrunden sonst nicht hervorginge; feiner QNH auf vier Stellen abgeschnitten', () => {
  const bei = (pa) => ui.paHelpHtml(Object.assign(ui.buildModel(ctx(wx())), { res: { pressureAltitudeFt: pa } }));
  [[1485.6, '1485,6', '1486'], [1485.04, '1485,04', '1486'], [1485.002, '1485,002', '1486'], [1485.96, '1486,0', '1486'],
    [1485, '1485,0', '1485'], [-12.3, '−12,3', '−12'], [-0.4, '−0,4', '0']].forEach(([pa, roh, auf]) => {
    const t = text(bei(pa)).split(SEP).join('');
    assert.ok(t.includes(' = ' + roh + ' ft Aufgerundet auf ganze ft = ' + auf + ' ft'), pa + '\n' + t);
  });
  [[1004.46, '1004,4600'], [1018, '1018,0'], [1030.99879, '1030,9987']].forEach(([q, s]) => {
    const t = text(help(wx({ qnhHpa: q })));
    assert.ok(t.includes(' ' + s + ' hPa Rechnung') && t.includes('(1 − (' + s + ' / 1013,25)'), t);
    assert.ok(t.includes('(1013 − ' + Math.floor(q) + ')'), t);
  });
});

test('Fenster: Hinweis auf die ungerundeten Zahlen genau dann, wenn die Handrechnung die angezeigte Stelle oder die ganzen ft nicht trifft', () => {
  const anzahl = { mit: 0, ohne: 0 };
  const pruefe = (w) => {
    const t = text(help(w)), m = /= (−?[0-9'.]+,([0-9]+)) ft Aufgerundet/.exec(t);
    const [e, k, qnh, q0, ex, roh, pa] = lies(t, 'N(?: ft)? \\+ N(?: ft)? × \\(1 − \\(N / N\\)\\^N\\) = N ft Aufgerundet auf ganze ft = N ft');
    const hand = e + k * (1 - Math.pow(qnh / q0, ex));
    const trifft = Number(hand.toFixed(m[2].length)) === roh && Math.ceil(hand - 1e-9) === pa;
    assert.equal(t.includes(HINWEIS), !trifft, w.qnhHpa + ': ' + hand + '\n' + t);
    assert.ok(Math.abs(hand - roh) < 0.0561, w.qnhHpa + ': ' + hand);
    anzahl[trifft ? 'ohne' : 'mit']++;
  };
  for (let q = 9600; q <= 10500; q++) pruefe(wx({ qnhHpa: q / 10 }));
  for (let q = 980; q <= 1045; q += 0.0737) pruefe(wx({ qnhHpa: q }));
  assert.ok(anzahl.mit > 0 && anzahl.mit < 0.08 * anzahl.ohne, JSON.stringify(anzahl));
});

test('Fenster: Uhrzeit wie in der Zeile Messwerte (Vortag mit Datum), ohne Namen der Station nur die Zeit', () => {
  const nacht = Date.UTC(2026, 11, 27, 23, 5);
  const p = ui.renderParts(ctx(wx({ time: nacht - 15 * MIN }), { nowMs: nacht }));
  assert.equal(p.kind, 'result');
  assert.ok(text(messwerte(p.body)).includes('27.12., 23:50') && text(p.pa).includes('27.12., 23:50 Uhr'), text(p.pa));
  assert.ok(text(help(wx({ srcLabel: undefined }))).includes('QNH 14:30 Uhr 1023,3 hPa'));
});

test('Fenster: Texte aus Daten escaped, Elemente ausgeglichen, Einheiten hängen an der Zahl, echtes Minus', () => {
  const boese = help(wx({ srcLabel: '<img src=x onerror=alert(1)>"&' }));
  assert.ok(!boese.includes('<img') && boese.includes('&lt;img src=x onerror=alert(1)&gt;&quot;&amp;'), boese);
  [help(wx()), boese, help(wx({ qnhHpa: 1050 }), { airfield: Object.assign(clone(AF), { elevation: { value: 0, unit: 'ft' } }) }), help(null)].forEach((h) => {
    ['div', 'span', 'b', 'sup'].forEach((x) => assert.equal((h.match(new RegExp('<' + x + '[ >]', 'g')) || []).length, h.split('</' + x + '>').length - 1, x + ': ' + h));
    assert.ok(!/undefined|NaN|null|Infinity|ß/.test(h), h);
    const t = h.replace(/<[^>]*>/g, '|');
    assert.ok(!/\d (?:ft|hPa|Uhr)\b/.test(t), 'normales Leerzeichen vor der Einheit: ' + t);
    assert.ok(!/[(\s|]-\d/.test(t), 'Bindestrich statt Minus: ' + t);
    (h.match(/\d+\.\d{3}(?:,\d+)?(?:&nbsp;ft)?/g) || []).forEach((z) => assert.ok(z.endsWith('&nbsp;ft'), 'Zahl mit Tausenderpunkt ohne ft: ' + z));
  });
});

/* ── Fenster im Browserteil (boot) mit kleinem DOM ── */
function seite(t, opts) {
  opts = opts || {};
  const env = { clock: NOW, nodes: {}, tasten: [], andere: false, fokus: [], ticks: [] };
  function el(id) {
    const cls = new Set(), n = {
      id, style: {}, lst: {}, html: '', schreib: 0, scrollTop: 7, open: false, children: [],
      get innerHTML() { return n.html; }, set innerHTML(v) { n.html = String(v); n.schreib++; },
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
      addEventListener: (ev, f) => { (n.lst[ev] = n.lst[ev] || []).push(f); },
      appendChild: (c) => { if (c.id) env.nodes[c.id] = c; return c; },
      getAttribute: (a) => (a === 'data-airfield' ? AF.icao.toLowerCase() : null),
      focus: (o) => env.fokus.push([id, o]),
      querySelector: (q) => {
        if (id === 'pa-modal') return q === '.brf-modal-backdrop' ? env.hinter : q === '.brf-modal-body' ? env.rolle : null;
        if (q === 'input') return n.id === 'perf-mass' ? env.feld : null;
        if (q === 'details.perf-details') return n.html.includes('<details class="perf-details"') ? { open: n.html.includes('<details class="perf-details" open>') } : null;
        if (q === '.perf-meas .perf-pa' || q === '.perf-details .perf-pa') {
          const h = n.html.split('<details class="perf-details"')[q === '.perf-meas .perf-pa' ? 0 : 1] || '';
          return h.includes('class="perf-pa"') ? { focus: (o) => env.fokus.push([q, o, n.schreib]) } : null;
        }
        return null;
      }
    };
    return n;
  }
  ['perf-card', 'perf-content', 'perf-box', 'perf-teaser-text'].concat(opts.ohneFenster ? [] : ['pa-modal', 'pa-modal-content', 'pa-modal-close', 'pa-modal-close2'])
    .forEach((id) => { env.nodes[id] = el(id); });
  (opts.fehlt || []).forEach((id) => { delete env.nodes[id]; });
  env.feld = { id: 'perf-mass-in', value: '', setAttribute: () => {}, setSelectionRange: () => {},   // blur wie im Browser: focusout am Behälter
    blur: () => { env.doc.activeElement = null; env.nodes['perf-mass'].lst.focusout.forEach((f) => f({ target: env.feld })); } };
  env.hinter = el('hintergrund');
  env.rolle = el('rolle');
  const doc = {
    readyState: 'interactive', hidden: false, activeElement: null, head: { appendChild: () => {} }, body: { style: { overflow: '' } },
    getElementById: (id) => env.nodes[id] || null, createElement: () => el(''),
    querySelector: (q) => { assert.equal(q, '.brf-modal.open, .lightbox.open'); return env.andere || env.offen() ? {} : null; },
    addEventListener: (ev, f) => { if (ev === 'keydown') env.tasten.push(f); }
  };
  const files = { 'perf/aircraft/index.json': INDEX };
  files['perf/airfields/' + AF.icao.toLowerCase() + '.json'] = AF;
  LIST.forEach((e, i) => { files['perf/aircraft/' + e.file] = AIRCRAFT[i]; });
  env.win = {
    document: doc, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, setTimeout: () => 0, setInterval: () => 0,
    fetch: (url) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(clone(files[url.split('?')[0]])) })
  };
  env.doc = doc;
  env.offen = () => !!env.nodes['pa-modal'] && env.nodes['pa-modal'].classList.contains('open');
  env.inhalt = () => text(env.nodes['pa-modal-content'].html);
  env.body = () => env.nodes['perf-body'];
  env.taste = (key) => env.tasten.forEach((f) => f({ key }));
  // Klick auf den Knopf (bzw. das "?" darin) in der Zeile Messwerte oder im Rechenweg, sonst irgendwo in der Karte
  env.klick = (wo, ev, halt) => {
    const b = { closest: (q) => (q === '.perf-details' && wo === 'calc' ? {} : null) };
    const ziel = { closest: (q) => (q === '.perf-pa' && wo ? b : null) };
    const e = { target: ziel, preventDefault: halt || (() => assert.fail('preventDefault')), stopPropagation: () => assert.fail('stopPropagation') };
    (env.body().lst[ev || 'click'] || []).forEach((f) => f(e));
  };
  t.mock.method(Date, 'now', () => env.clock);
  ui.boot(env.win);
  env.update = async (w) => { env.win[API].update(w); await env.ruhe(); };
  env.ruhe = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  return env;
}

test('boot: Klick öffnet, Fokus auf ×, alle vier Wege schliessen, Fokus zurück auf den Knopf, der geöffnet hat', async (t) => {
  const s = seite(t);
  await s.ruhe();
  await s.update(wx());
  assert.equal(s.body().html.split('class="perf-pa"').length - 1, 2, s.body().html);
  s.klick(null);
  assert.ok(!s.offen(), 'Klick daneben');
  const klick = (n) => () => { assert.equal(n.lst.click.length, 1); n.lst.click[0]({}); };
  const n = s.nodes;
  for (const [wo, sel] of [['meas', '.perf-meas .perf-pa'], ['calc', '.perf-details .perf-pa']]) {
    for (const zu of [klick(n['pa-modal-close']), klick(n['pa-modal-close2']), klick(s.hinter), () => s.taste('Escape')]) {
      s.fokus.length = 0;
      s.rolle.scrollTop = 99;
      s.klick(wo);
      assert.deepEqual([s.offen(), s.doc.body.style.overflow, s.rolle.scrollTop], [true, 'hidden', 0]);
      assert.equal(n['pa-modal-content'].html, help(wx()), 'Inhalt wie paHelpHtml');
      s.taste('Enter');
      assert.ok(s.offen(), 'andere Taste schliesst nicht');
      zu();
      assert.deepEqual([s.offen(), s.doc.body.style.overflow], [false, '']);
      assert.deepEqual(s.fokus.map((f) => [f[0], f[1]]), [['pa-modal-close', { preventScroll: true }], [sel, { preventScroll: true }]]);
    }
  }
  // Sperre eines anderen Fensters bleibt, geschlossen macht Escape nichts
  s.klick('meas');
  s.andere = true;
  s.taste('Escape');
  assert.deepEqual([s.offen(), s.doc.body.style.overflow], [false, 'hidden']);
  s.andere = false;
  s.fokus.length = 0;
  s.taste('Escape');
  assert.deepEqual([s.doc.body.style.overflow, s.fokus.length], ['hidden', 0]);
});

test('boot: offenes Fenster folgt neuen Messwerten, ohne Rechnung der Hinweis, geschlossen wird nichts geschrieben', async (t) => {
  const s = seite(t);
  await s.ruhe();
  await s.update(wx());
  const c = s.nodes['pa-modal-content'];
  assert.equal(c.schreib, 0, 'geschlossen');
  s.klick('meas');
  assert.ok(s.inhalt().includes(' 1023,3 hPa '), s.inhalt());
  const n = c.schreib;
  s.win[API]._tick();
  assert.equal(c.schreib, n, 'gleicher Inhalt wird nicht neu geschrieben');
  await s.update(wx({ qnhHpa: 1009.8 }));
  assert.ok(s.inhalt().includes(' 1009,8 hPa ') && s.offen(), s.inhalt());
  assert.ok(messwerte(s.body().html).includes('QNH 1009,8'));
  s.clock = NOW + 60 * MIN;                                        // Messwerte zu alt: Karte und Fenster ohne Zahlen
  s.win[API]._tick();
  assert.deepEqual([s.offen(), s.inhalt()], [true, LEER]);
  s.fokus.length = 0;
  s.taste('Escape');                                               // kein Knopf mehr da: kein Fokus, kein Fehler
  assert.deepEqual([s.offen(), s.fokus.length, s.doc.body.style.overflow], [false, 0, '']);
});

test('boot: Gewicht getippt und gleich auf die Druckhöhe geklickt: Gewicht gilt, das Fenster öffnet; ungültig: Fehler statt Fenster', async (t) => {
  const s = seite(t), max = ui.buildModel(ctx(wx())).ac.mass.kg;
  await s.ruhe();
  await s.update(wx());
  let gehalten = 0;
  const tippe = (v) => {
    s.doc.activeElement = s.feld;
    s.feld.value = v;
    s.nodes['perf-mass'].lst.input.forEach((f) => f({ target: s.feld }));
    s.klick(null, 'mousedown');
    s.klick('meas', 'mousedown', () => { gehalten++; });
    s.klick('meas');
  };
  tippe(String(max - 9));
  assert.deepEqual([gehalten, s.offen(), s.doc.activeElement], [1, true, null]);
  assert.ok(s.body().html.includes(ui.fmtInt(max - 9) + '&nbsp;kg'), s.body().html);
  s.taste('Escape');
  s.klick('meas', 'mousedown');                                    // Feld ohne Fokus: Drücken wie gewohnt
  tippe('1');
  assert.deepEqual([gehalten, s.offen()], [2, false]);
  assert.ok(!s.body().html.includes('perf-pa'), s.body().html);
});

test('boot: Rechenfehler leert auch das offene Fenster', async (t) => {
  const s = seite(t);
  await s.ruhe();
  await s.update(wx());
  s.klick('meas');
  s.win[API].update(new Proxy(wx(), { ownKeys() { throw new Error('kaputt'); } }));
  assert.ok(s.body().html.includes(ui.TEXT.internal), s.body().html);
  assert.equal(s.inhalt(), LEER);
});

test('boot: Seite ohne (vollständiges) Fenster zeigt die Druckhöhe als reinen Text und stürzt nicht ab', async (t) => {
  for (const opts of [{ ohneFenster: true }, { fehlt: ['pa-modal-content'] }, { fehlt: ['pa-modal-close'] }, { fehlt: ['pa-modal-close2'] }]) {
    const s = seite(t, opts);
    await s.ruhe();
    await s.update(wx());
    assert.ok(s.body().html.includes('Druckhöhe ' + ui.fmtInt(ui.buildModel(ctx(wx())).res.pressureAltitudeTableFt) + '&nbsp;ft'), s.body().html);
    assert.ok(!s.body().html.includes('<button'), s.body().html);
    s.klick('meas');
    s.taste('Escape');
    assert.ok(!s.offen());
    t.mock.restoreAll();
  }
});

/* ── statische Prüfungen ── */
test('index.html: Fenster nach dem Fenster zur Dichtehöhe, einmal, Inhalt leer; ?v= gleich VERSION', () => {
  const a = HTML.indexOf('<div class="brf-modal" id="pa-modal" role="dialog" aria-modal="true" aria-label="Rechenweg Druckhöhe">');
  assert.ok(a > HTML.indexOf('id="da-modal-close2"') && a < HTML.indexOf('\n  <footer>'));
  const m = HTML.slice(a, HTML.indexOf('\n  <footer>'));
  ['pa-modal', 'pa-modal-content', 'pa-modal-close', 'pa-modal-close2'].forEach((id) => assert.equal(HTML.split('id="' + id + '"').length - 1, 1, id));
  assert.ok(m.includes('<div id="pa-modal-content"></div>') && m.includes('<h3>Rechenweg Druckhöhe\n'), m);
  assert.equal(m.split('<div').length, m.split('</div>').length, 'div ausgeglichen');
  assert.ok(m.includes('aria-label="Schliessen">×</button>') && m.includes('id="pa-modal-close2" type="button">Schliessen</button>'), m);
  assert.ok(HTML.includes('    #da-modal-content sup, #pa-modal-content sup { font-size: 0.72em; line-height: 0; }\n'));
  assert.equal(ui.VERSION, core.VERSION);
  ['perf.js', 'perf-ui.js'].forEach((f) => assert.ok(HTML.includes('<script defer src="perf/' + f + '?v=' + ui.VERSION + '"></script>'), f));
});

test('CSS und Code: Knopf ohne eigene Schrift, Trefffläche, Fokus; neuer Code ohne ?., ?? und Lookbehind, kein ß', () => {
  const regel = (sel) => { const a = ui.CSS.indexOf('\n' + sel + ' {'); assert.ok(a >= 0, sel); return ui.CSS.slice(a, ui.CSS.indexOf('}', a)); };
  ['font: inherit', 'color: inherit', 'background: none', 'border: 0', 'white-space: nowrap', '-webkit-tap-highlight-color: transparent']
    .forEach((x) => assert.ok(regel('.perf-pa').includes(x), x));
  assert.ok(regel('.perf-pa::after').includes('top: -5px; right: -4px; bottom: -9px; left: -4px;'));
  assert.ok(regel('.perf-pa:focus-visible').includes('outline: 2px solid var(--accent)'));
  assert.ok(regel('.perf-pa-q').includes('width: 16px; height: 16px;') && regel('.perf-pa-q').includes('border: 1px solid var(--accent)'));
  const code = UI_SRC.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\?\.[a-zA-Z(\[]/.test(code) && !code.includes('??') && !/\(\?<[=!]/.test(code) && !code.includes('ß'));
  assert.equal(code.split('0,190263').length - 1, 2, 'Formel nur im Text');
  assert.ok(!code.includes('0.190263') && !code.includes('145442'), 'Konstanten nur im Kern');
});
