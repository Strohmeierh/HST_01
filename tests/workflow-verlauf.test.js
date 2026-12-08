// Job EDSF (Paket 2, Etappe E2, Plan vom 08.12.2026, Abschnitt 4.2): der Workflow «Update cam status» bekommt genau einen
// Schritt «Verlauf der Platzstation» (vor dem ersten Commit) und im ersten Commit-Befehl den Dateinamen
// data/gauge_verlauf.json. Eine kaputte Workflow-Datei legt Kamerastatus, DABS und KI-Briefing still.
// Lokal gibt es keinen YAML-Parser. Deshalb der byteweise Vergleich: entfernt man den eingefügten Block und den Dateinamen
// im ersten Commit-Befehl, ist die Datei (nach LF) gleich der eingefrorenen Kopie von heute
// (tests/fixtures/paket2/update-cam-status.vorher.yml, Stand origin/main 08.12.2026 18:20). Dazu die Form des Blocks wie
// beim Schritt «DABS refresh (if due)». fetch-wetter.yml (schreibt gauge-data.txt) bleibt unverändert.
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const roh = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const lf = (s) => s.replace(/\r\n/g, '\n');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

const WF_ROH = roh('.github/workflows/update-cam-status.yml');
const WF = lf(WF_ROH);
const VORHER_ROH = roh('tests/fixtures/paket2/update-cam-status.vorher.yml');
const VORHER = lf(VORHER_ROH);
// SHA-256 über LF (gleich «git show HEAD:<datei> | sha256sum» auf origin/main vom 08.12.2026, 18:20)
const SHA_VORHER = '1eb091e9f7ca6e79d77d4b0063405c49e457c0c3d0de745bba07234380b7087d';
const SHA_FETCH_WETTER = 'daace9393e179448e896e3886c4954f22923fb933b08584d464afbf68a39261f';

// der eingefügte Block wörtlich (Plan 4.2), danach eine Leerzeile; steht unmittelbar vor COMMIT1
const BLOCK = [
  '      # Verlauf der Platzstation für die Seite (Paket 2): hängt den Stand aus gauge-data.txt (schreibt der Workflow',
  '      # «Wetterdaten aktualisieren») an data/gauge_verlauf.json an und kürzt auf gut 3 Stunden. Ohne Netz, ohne Python.',
  '      # Darf den Kamera-Status nie stören (continue-on-error, kurzes Zeitlimit).',
  '      - name: Verlauf der Platzstation',
  '        continue-on-error: true',
  '        timeout-minutes: 1',
  '        run: node scripts/gauge_verlauf.js',
  '',
  ''
].join('\n');
const WORT = ' data/gauge_verlauf.json';
const COMMIT1 = '      - name: Commit status files if changed\n';
const BEFEHL1_ALT = '          bash scripts/commit_and_push.sh "chore: update cam status [skip ci]" data/cam-status.json data/ai_status.json ' +
  'data/dabs.json data/open_meteo.json';
const BEFEHL2 = '          bash scripts/commit_and_push.sh "chore: AI briefing [skip ci]" data/ai_status.json data/dabs.json data/open_meteo.json';
const zeilen = (s) => s.split('\n');
const ohneKommentar = (s) => zeilen(s).filter((z) => !/^\s*#/.test(z));
const pos = (s) => {
  const p = WF.indexOf(s);
  assert.ok(p >= 0, 'fehlt: ' + s);
  return p;
};

test('Vorher-Kopie ist der Stand von heute (SHA über LF)', () => {
  assert.equal(sha(VORHER), SHA_VORHER);
  assert.ok(!VORHER.includes('gauge_verlauf'));
});

test('Nur Einfügung: ohne Block und Dateinamen ist die Workflow-Datei byteweise gleich der Vorher-Kopie', () => {
  assert.equal(WF.split(BLOCK).length - 1, 1, 'Block genau einmal, wörtlich');
  const ohneBlock = WF.replace(BLOCK, '');
  assert.equal(ohneBlock.split(WORT).length - 1, 1, 'ausserhalb des Blocks steht der Dateiname genau einmal');
  assert.equal(ohneBlock.replace(WORT, ''), VORHER);
  assert.equal(zeilen(WF).length, zeilen(VORHER).length + 8, '7 Zeilen Block und eine Leerzeile');
});

test('Schritt: continue-on-error, Zeitlimit 1 min, kein if, unmittelbar vor dem ersten Commit', () => {
  assert.ok(WF.includes(BLOCK + COMMIT1), 'Block unmittelbar vor «Commit status files if changed»');
  const a = pos('      - name: Verlauf der Platzstation\n');
  const schritt = WF.slice(a, WF.indexOf('\n\n', a));
  assert.deepEqual(zeilen(schritt), ['      - name: Verlauf der Platzstation', '        continue-on-error: true', '        timeout-minutes: 1',
    '        run: node scripts/gauge_verlauf.js']);
  // Reihenfolge: nach dem Reservieren des KI-Versuchs, vor beiden Commits und vor dem Claude-Aufruf
  const reihe = ['      - name: AI briefing - reserve attempt\n', '      - name: Verlauf der Platzstation\n', COMMIT1,
    '      - name: AI briefing (Claude)\n', '      - name: Commit AI briefing\n'].map(pos);
  assert.deepEqual(reihe.slice().sort((x, y) => x - y), reihe);
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'gauge_verlauf.js')), 'das aufgerufene Skript liegt im Repo');
});

test('Form wie der Schritt «DABS refresh (if due)»: Kommentar, - name, continue-on-error, timeout-minutes, run', () => {
  const dabs = WF.slice(pos('      # DABS (skybriefing.com)'), pos('      # Open-Meteo (Prognose'));
  const form = (s) => ohneKommentar(s).map((z) => z.replace(/^( *)(- )?([a-z-]+): .*$/, '$1$2$3: …'));
  assert.deepEqual(form(BLOCK), form(dabs));
  assert.deepEqual(form(BLOCK), ['      - name: …', '        continue-on-error: …', '        timeout-minutes: …', '        run: …', '', '']);
  // Kommentarzeilen des Blocks wie die der Nachbarn: 6 Leerzeichen, «# »
  zeilen(BLOCK).filter((z) => z.includes('#')).forEach((z) => assert.match(z, /^ {6}# \S/, z));
});

test('Dateiname nur im ersten Commit-Befehl («update cam status»), nicht im Commit des KI-Briefings', () => {
  const treffer = ohneKommentar(WF).filter((z) => z.includes('gauge_verlauf.json'));
  assert.deepEqual(treffer, [BEFEHL1_ALT + WORT]);
  assert.ok(treffer[0].includes('"chore: update cam status [skip ci]"'));
  assert.ok(ohneKommentar(WF).includes(BEFEHL2), 'Commit AI briefing unverändert');
  // im ganzen Text zweimal: im Befehl und im Kommentar des Blocks
  assert.equal(WF.split('data/gauge_verlauf.json').length - 1, 2);
  assert.ok(WF.includes(COMMIT1 + '        run: |\n' + BEFEHL1_ALT + WORT + '\n\n'));
});

test('Form der Datei: Leerzeichen statt Tabs, Schritte mit 6 Leerzeichen, eindeutige Namen, Zeilenenden einheitlich wie vorher', () => {
  assert.ok(!WF_ROH.includes('\t'), 'keine Tabs');
  assert.ok(WF.endsWith('\n') && !WF.endsWith('\n\n'));
  assert.notEqual(WF_ROH.charCodeAt(0), 0xFEFF, 'kein BOM');
  zeilen(WF).filter((z) => /^\s*- (name|uses):/.test(z)).forEach((z) => assert.match(z, /^ {6}- (name|uses): \S/, z));
  zeilen(BLOCK).forEach((z) => assert.ok(!/\s$/.test(z), 'Leerzeichen am Zeilenende: ' + JSON.stringify(z)));
  const namen = zeilen(WF).filter((z) => /^ {6}- name: /.test(z)).map((z) => z.slice(14));
  assert.equal(new Set(namen).size, namen.length, 'Schrittnamen eindeutig');
  const art = (s, name) => {
    const crlf = (s.match(/\r\n/g) || []).length, n = (s.match(/\n/g) || []).length;
    assert.ok(crlf === 0 || crlf === n, name + ': gemischte Zeilenenden');
    assert.doesNotMatch(s, /\r(?!\n)/, name + ': einzelnes CR');
    return crlf ? 'crlf' : 'lf';
  };
  assert.equal(art(WF_ROH, 'Workflow'), art(VORHER_ROH, 'Vorher-Kopie'));
});

test('Voraussetzungen des Schritts: Runner, Checkout, Concurrency, commit_and_push.sh', () => {
  assert.ok(WF.includes('\nconcurrency:\n  group: cam-status\n  cancel-in-progress: false\n'), 'läuft nie doppelt');
  assert.ok(WF.includes('\n    runs-on: ubuntu-latest\n'), 'Node ist auf ubuntu-latest vorinstalliert');
  assert.ok(WF.includes('      - uses: actions/checkout@v5\n        with:\n          ref: ${{ github.ref }}\n\n'), 'ganzer Checkout');
  const sh = lf(roh('scripts/commit_and_push.sh'));
  assert.ok(sh.includes('  if [[ -e "$f" ]]; then files+=("$f"); fi\n'), 'fehlende Dateien werden übersprungen');
  assert.ok(sh.includes('-z "$(git status --porcelain -- "${files[@]}")"'), 'neue Dateien zählen als Änderung');
  assert.ok(sh.includes('for i in 1 2 3; do') && sh.includes('git pull --rebase --autostash -X theirs'), 'Push mit Rebase wiederholt');
  assert.ok(fs.existsSync(path.join(ROOT, 'gauge-data.txt')), 'gauge-data.txt liegt im Repo (Checkout holt sie mit)');
});

test('fetch-wetter.yml unverändert (schreibt gauge-data.txt, die Quelle des Verlaufs)', () => {
  const fw = lf(roh('.github/workflows/fetch-wetter.yml'));
  assert.equal(sha(fw), SHA_FETCH_WETTER);
  assert.ok(fw.includes('curl -s -o gauge-data.txt') && fw.includes('git add gauge-data.txt'));
  assert.ok(!fw.includes('gauge_verlauf'));
});
