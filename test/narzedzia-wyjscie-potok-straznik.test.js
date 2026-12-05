// L198 (PMSSB-94, 2026-12-05) — narzędzie wypisujące JSON nie może wołać
// `process.exit` zaraz po `console.log`: zapis do POTOKU jest asynchroniczny,
// więc wyjście ucina się na granicy bufora. Zmierzone: `bot-tie-audit --json`
// przez potok dał plik 131 073 B i niepoprawny JSON; `run-tests --list`
// miał 61 064 B — tuż pod granicą 64 KB. Naprawa: `process.stdout.write(…,
// resolve)` i dopiero potem `process.exit`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function plikiNarzedzi(dir) {
  const wynik = [];
  for (const wpis of fs.readdirSync(dir, { withFileTypes: true })) {
    if (wpis.name === 'node_modules') continue;
    const p = path.join(dir, wpis.name);
    if (wpis.isDirectory()) wynik.push(...plikiNarzedzi(p));
    else if (/\.m?js$/.test(wpis.name)) wynik.push(p);
  }
  return wynik;
}

test('L198: żadne narzędzie nie robi console.log(JSON…) i od razu process.exit', () => {
  const zle = [];
  for (const plik of plikiNarzedzi('tools')) {
    const linie = fs.readFileSync(plik, 'utf8').split('\n');
    for (let i = 1; i < linie.length; i += 1) {
      if (/^\s*process\.exit\(/.test(linie[i]) && /^\s*console\.log\(JSON\.stringify\(/.test(linie[i - 1])) {
        zle.push(`${plik}:${i + 1}`);
      }
    }
  }
  assert.deepEqual(zle, [], 'wyjście ucinane w potoku — czekaj na opróżnienie stdout przed process.exit');
});

test('L198: run-tests --list przez potok daje kompletny JSON', () => {
  const r = spawnSync(process.execPath, ['tools/run-tests.mjs', 'all', '--list'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, r.stderr);
  const dane = JSON.parse(r.stdout);
  assert.ok(Array.isArray(dane.files) && dane.files.length > 1000, `plików: ${dane.files?.length}`);
});
