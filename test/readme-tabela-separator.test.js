// =============================================================================
// F4 (audyt PR #199; pre-existing na 8bc0b33 — L192) — tabele README bez
// wiersza separatora GFM.
//
// Sekcja „## Talie” miała wiersz nagłówka `| Plik | Nazwa | … |` BEZ wiersza
// `|---|---|…` pod nim — GFM renderuje taki blok jako akapit `<p>` z surowym
// tekstem rurek, a nie `<table>` (zweryfikowane renderem `gh api -X POST
// markdown`: brak `<table>` i `alara` poza `<td>`). Czytelnik widzi ścianę
// tekstu zamiast tabeli 28 talii.
//
// Strażnik mierzy REGUŁĘ (L5): każdy blok wierszy `|…|` w README musi mieć
// drugą linią separator GFM, a wiersze bloku mają liczbę komórek nagłówka.
// Anti-vacuum: dokładnie 2 bloki tabel („Co jest w środku”, „Talie”) i 28
// wierszy talii — żeby test nie przechodził na pustym dopasowaniu.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function tableBlocks(readme) {
  const lines = readme.split('\n');
  const blocks = [];
  let current = null;
  for (const line of lines) {
    if (line.startsWith('|')) {
      if (!current) current = [];
      current.push(line);
    } else {
      if (current) blocks.push(current);
      current = null;
    }
  }
  if (current) blocks.push(current);
  return blocks;
}

const isSeparator = (line) => /^\|[\s:|-]+\|$/.test(line);
const cells = (line) => line.split('|').length - 2;

test('F4: każdy blok tabeli w README ma separator GFM i spójną liczbę komórek', () => {
  const readme = fs.readFileSync('README.md', 'utf8');
  const blocks = tableBlocks(readme);
  for (const block of blocks) {
    assert.ok(block.length >= 3,
      `blok tabeli za krótki (${block.length} linii) — nagłówek, separator i dane: ${block[0]}`);
    assert.ok(isSeparator(block[1]),
      `blok tabeli bez wiersza separatora GFM (|---|---|) po nagłówku: ${block[0]} — `
      + 'GFM renderuje to jako <p>, nie <table>');
    const headerCells = cells(block[0]);
    for (const row of block.slice(2)) {
      assert.equal(cells(row), headerCells,
        `wiersz tabeli ma ${cells(row)} komórek, nagłówek ${headerCells}: ${row}`);
    }
  }
});

test('F4 (anti-vacuum): README ma 2 tabele, a tabela talii 28 wierszy', () => {
  const readme = fs.readFileSync('README.md', 'utf8');
  const blocks = tableBlocks(readme);
  assert.equal(blocks.length, 2,
    `README powinien mieć dokładnie 2 bloki tabel („Co jest w środku” i „Talie”), jest ${blocks.length}`);
  const talie = blocks.find((b) => b[0].startsWith('| Plik |'));
  assert.ok(talie, 'brak bloku tabeli talii (| Plik | Nazwa | …)');
  assert.equal(talie.length - 2, 28,
    `tabela talii powinna mieć 28 wierszy danych, ma ${talie.length - 2}`);
});
