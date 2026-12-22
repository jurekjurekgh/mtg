/**
 * F8 (audyt PR #199): poradnik strojenia bota (linkowany z AGENTS.md) kazał
 * uruchamiać golden-master skasowany w PR #199 — trzy nieistniejące pliki w
 * pięciu miejscach. Strażnik: każda ścieżka `src/`, `test/`, `tools/`, `docs/`
 * wymieniona w poradniku istnieje, a siecią bezpieczeństwa jest benchmark.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const poradnik = readFileSync(new URL('docs/setup/STROJENIE_BOTA.md', root), 'utf8');

test('F8: poradnik strojenia wskazuje wyłącznie istniejące pliki', () => {
  const sciezki = [...new Set(poradnik.match(/\b(?:src|test|tools|docs)\/[\w./-]+\.(?:m?js|json|md)\b/g))];
  assert.ok(sciezki.length >= 12, `anty-próżnia: znaleziono ${sciezki.length} ścieżek`);
  assert.deepEqual(sciezki.filter((p) => !existsSync(new URL(p, root))), []);
});

test('F8: poradnik nie każe regenerować golden-mastera i wskazuje benchmark', () => {
  assert.doesNotMatch(poradnik, /bot-scoring-snapshot|[Zz]regeneruj golden-master/);
  assert.match(poradnik, /test\/bot-benchmark\.test\.js/);
});
