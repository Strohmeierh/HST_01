// ED-R 132 Heuberg im Job (scripts/ai_briefing.py, Plan vom 28.12.2026): Schiesswarnung der Gemeinde und XContest.
// Die Fälle stehen in tests/py/test_heuberg.py (unittest, ohne Netz, ohne Zusatzpakete). Diese Datei startet sie nur,
// damit «node --test» weiterhin alles prüft. Ohne Python wird übersprungen, nicht bestanden.
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const lauf = (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', timeout: 60000,
  env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' } });
// python3 wie auf dem Runner, sonst python; nur Python 3 zählt
const PYTHON = ['python3', 'python'].find((cmd) => {
  const r = lauf(cmd, ['-c', 'import sys; sys.exit(0 if sys.version_info[0] == 3 else 1)']);
  return !r.error && r.status === 0;
});

test('Heuberg im Job: alle Python-Tests aus tests/py/test_heuberg.py bestehen',
  { skip: PYTHON ? false : 'Python 3 nicht gefunden, Python-Tests nicht ausgeführt' }, () => {
    const r = lauf(PYTHON, ['-m', 'unittest', 'tests/py/test_heuberg.py']);
    const aus = (r.stdout || '') + (r.stderr || '');
    assert.equal(r.error, undefined, String(r.error));
    assert.equal(r.status, 0, aus);
    // gegen einen leeren Lauf: es müssen wirklich Tests gelaufen sein und keiner übersprungen
    const m = /^Ran (\d+) tests? in /m.exec(aus);
    assert.ok(m && Number(m[1]) >= 55, 'zu wenige Python-Tests gelaufen:\n' + aus);
    assert.match(aus, /^OK\s*$/m, aus);
  });
