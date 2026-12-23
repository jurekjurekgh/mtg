// =============================================================================
// F3 (audyt PR #199) — sprzeczne opisy i martwe ślady „worków" po ADR 0033.
//
// Rewolucja worków (ADR 0033, PR199 PMSSB-103) skasowała 4 worki: plany
// poniżej progu 15 kart czekają w `waitingPlans` POZA taliami. W otoczeniu
// zostały jednak opisy z poprzedniego świata: `decks/README.md` twierdził, że
// strażnik gwarantuje „każda karta w DOKŁADNIE jednej talii" (sprzeczne
// z ADR 0033 i z kodem — 90 kart waitingPlans jest w 0 taliach), generator
// opisywał „4 worki" i awans z worka (linia martwego kodu `startsWith('worek')`),
// JSDoc benchmarku odsyłał do ADR 0023 §5 (worków), tytuły testu `repo-decks`
// mówiły „w DOKŁADNIE jednej talii", a procedura ADR 0024 kazała regenerować
// skasowany golden-master (`tools/bot-scoring-snapshot.mjs`, PMSSB-101).
//
// Strażnik mierzy REGUŁĘ (L5): opisy mają zgadzać się ze światem po ADR 0033,
// a procedury nie mogą kazać używać skasowanych plików. Logika generatora,
// `benchmarkDecks`/`BENCH_DECKS` i asercje `repo-decks` pozostają nietknięte.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('F3: decks/README opisuje regułę 0-lub-1 talii z waitingPlans (bez „DOKŁADNIE jednej”)', () => {
  const doc = fs.readFileSync('decks/README.md', 'utf8');
  assert.doesNotMatch(doc, /DOKŁADNIE jednej talii/,
    'decks/README.md nadal obiecuje „DOKŁADNIE jedną talię” — sprzeczne z ADR 0033 '
    + '(90 kart waitingPlans leży w 0 taliach) i z testem repo-decks');
  assert.match(doc, /0 lub 1 talii/,
    'decks/README.md musi podawać regułę „w 0 lub 1 talii”');
  assert.match(doc, /waitingPlans/,
    'decks/README.md musi wskazywać widoczny ślad planów czekających (waitingPlans)');
});

test('F3: generator talii bez martwego kodu i opisów worków', () => {
  const src = fs.readFileSync('tools/generate-plan-decks.mjs', 'utf8');
  assert.doesNotMatch(src, /startsWith\('worek'\)/,
    'martwy warunek `file.startsWith(\'worek\')` — po ADR 0033 żaden plik nie ma '
    + 'prefiksu worek (slugifyPlan nigdy go nie zwróci); linia tylko myli czytelnika');
  assert.doesNotMatch(src, /4 worków/,
    'nagłówek nadal opisuje przydział do „4 worków” — nieaktualne od ADR 0033');
  assert.doesNotMatch(src, /awans\w* (planu )?z worka/i,
    'opis „awansu z worka” — od ADR 0033 próg tworzy talię wprost, nie ma worków');
  assert.match(src, /ADR 0033/, 'generator musi powoływać się na ADR 0033 (reguła progów)');
});

test('F3: benchmark odwołuje się do ADR 0033, nie do sekcji o workach ADR 0023', () => {
  const src = fs.readFileSync('tools/benchmark.mjs', 'utf8');
  assert.doesNotMatch(src, /ADR 0023 §5/,
    'JSDoc wskazuje „ADR 0023 §5” (worki) — reguła „bez worków” żyje w ADR 0033');
  assert.match(src, /ADR 0033/, 'benchmark musi wskazywać ADR 0033 przy regule „bez worków”');
});

test('F3: tytuły i komentarze repo-decks zgadzają się z regułą waitingPlans', () => {
  const src = fs.readFileSync('test/repo-decks.test.js', 'utf8');
  assert.doesNotMatch(src, /DOKŁADNIE jednej talii/,
    'tytuł/komentarz testu mówi „DOKŁADNIE jednej talii”, choć asercje poprawnie '
    + 'uwzględniają waitingPlans — opis kłamie wobec reguły ADR 0033');
  assert.match(src, /0 lub 1/,
    'opis reguły w repo-decks: „w 0 lub 1 talii” (plan ≥ progu → 1 talia)');
});

test('F3: ADR 0023/0024 niosą notę o wycofaniu worków; ADR 0024 nie każe kasowanego golden-mastera', () => {
  const a23 = fs.readFileSync('docs/decisions/0023-decks-per-plan-and-benchmark-sample.md', 'utf8');
  const a24 = fs.readFileSync('docs/decisions/0024-deck-split-by-colors-and-rotating-benchmark.md', 'utf8');
  assert.match(a23, /ADR 0033/,
    'ADR 0023 musi odsyłać do ADR 0033 (worki wycofane — historia bez zmian, nota aktualizująca)');
  assert.match(a24, /ADR 0033/,
    'ADR 0024 musi odsyłać do ADR 0033 przy wzmiankach o workach');
  assert.doesNotMatch(a24, /bot-scoring-snapshot\.mjs --write/,
    'procedura ADR 0024 kazała regenerować `tools/bot-scoring-snapshot.mjs` '
    + '— plik skasowany w PMSSB-101 (decyzja właściciela: nie przywracać)');
  assert.match(a24, /PMSSB-101/,
    'ADR 0024 musi odnotować usunięcie golden-mastera (PMSSB-101) w miejscu dawnej procedury');
});

test('F3: README główny wskazuje ADR 0033 przy zasadach talii', () => {
  const readme = fs.readFileSync('README.md', 'utf8');
  const talie = readme.slice(readme.indexOf('## Talie'));
  assert.match(talie, /ADR 0033/,
    'sekcja „Talie” README musi wskazywać ADR 0033 (próg 15 kart, koniec worków)');
});
