import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Błąd utajony z kreatorów deskryptorów (wykryty przy S9, 2026-12-04):
 * `onComplete` kreatorów celów / kart kosztu / płatności / ofiar wołał
 * `play(built, { skipCrewWizard, skipTapArtifactsWizard })`, a te nazwy
 * istniały tylko jako parametry `play()` — „Zatwierdź” rzucał ReferenceError.
 * Testy budowniczych (multi-target.js) tego nie widzą, bo nie klikają.
 * Strażnik: każda funkcja najwyższego poziomu fabryki stołu, która używa
 * tych nazw, musi je sama zadeklarować (parametr albo zmienna).
 */
export function undeclaredSkipUses(source) {
  const names = ['skipCrewWizard', 'skipTapArtifactsWizard'];
  const header = /\n {2}function (\w+)\(([^)]*(?:\([^)]*\)[^)]*)*)\)\s*\{/g;
  const heads = [...source.matchAll(header)];
  const bad = [];
  heads.forEach((m, i) => {
    const body = source.slice(m.index + m[0].length, heads[i + 1]?.index ?? source.length);
    for (const name of names) {
      // Klucz obiektu (`skipCrewWizard: true`) to nie odczyt zmiennej.
      const used = new RegExp(`\\b${name}\\b(?!\\s*:)`).test(body);
      const declared = new RegExp(`\\b${name}\\b`).test(m[2])
        || new RegExp(`(?:let|const|var)\\s+(?:\\{[^}]*\\b${name}\\b[^}]*\\}|${name}\\b)`).test(body);
      if (used && !declared) bad.push(`${m[1]}: ${name}`);
    }
  });
  return bad;
}

test('stół: kreatory deskryptorów nie czytają parametrów play() spoza jej zasięgu', () => {
  const source = readFileSync(new URL('../src/table/main.js', import.meta.url), 'utf8');
  assert.deepEqual(undeclaredSkipUses(source), []);
});

test('strażnik łapie wzorzec błędu (kontrola samego strażnika)', () => {
  const broken = '\n  function play(cmd, { skipCrewWizard = false } = {}) {\n    go(skipCrewWizard);\n  }\n'
    + '\n  function openX(cmd, plan) {\n    play(built, { skipCrewWizard });\n  }\n'
    + '\n  function openY({ plan }) {\n    play(built, { skipCrewWizard: true });\n  }\n';
  assert.deepEqual(undeclaredSkipUses(broken), ['openX: skipCrewWizard']);
});
