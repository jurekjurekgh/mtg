// Strażnik czytelników `effectiveSubtypes(object, state)` — klasa L21
// („jawna lista pól gubi dane po cichu", wpis zbiorczy) dla parametru `state`
// dodanego w Batch 78/E4 (subtypesSet — warunkowy statyk, CR 613.1d).
//
// Reguła: KAŻDE wywołanie `effectiveSubtypes(` w `src/` podaje stan (drugi
// argument) albo jest na LIŚCI WYJĄTKÓW z powodem. Bez tego nowy warunkowy
// override podtypów jest niewidoczny dla czytelnika — objaw klasa L1
// (kontroler „ślepy", nie „głupi"): mierzone PRZED naprawą W1 (audyt PR #197,
// docs/audits/AUDYT_PR197_2026-12-19.md): playerView niósł druk
// ['Human','Elf','Druid'] zamiast ['Bear'] dla Circle of the Moon Druid.
//
// Weryfikacja mutacyjna (L13): usunięcie `, state` z wywołania w
// `getSourceForObject` (mana-sources.js) → ten test RED (wywołanie wypada
// spod reguły i nie ma wyjątku). Przywrócenie → GREEN.
//
// Świadome wyjątki (strefy, w których statyczne NIE działają — CR 611.3a;
// tam odczyt drukowany jest poprawny):
//  - karty w bibliotece/grobie/ręce (szukanie, payloady ukrytych decyzji),
//  - tryb dualny `hasCreatureType(object, subtype)` bez stanu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WYJATKI = [
  {
    plik: 'permanents.js',
    szukaj: 'state ? effectiveSubtypesOnBattlefield(state, object) : effectiveSubtypes(object)',
    powod: 'tryb dualny hasCreatureType: bez stanu = odczyt drukowany dla kart poza polem bitwy (CR 611.3a)',
  },
  {
    plik: 'permanents.js',
    szukaj: 'subtypes.some((subtype) => effectiveSubtypes(object).includes(subtype))',
    powod: 'matchesSubtypeQualifier — karty w strefach szukania (biblioteka/grób); statyczne nie działają poza polem bitwy (CR 611.3a)',
  },
  {
    plik: 'game-state.js',
    szukaj: 'subtypes: Object.freeze(effectiveSubtypes(o)),',
    powod: 'payload kandydatów ukrytej decyzji (karty z biblioteki, L132) — druk poprawny',
  },
];

function* jsFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* jsFiles(full);
    else if (entry.name.endsWith('.js')) yield full;
  }
}

test('W1/strażnik: każde effectiveSubtypes( w src/ podaje stan albo ma uzasadniony wyjątek', () => {
  const naruszenia = [];
  let sprawdzonych = 0;
  for (const file of jsFiles('src')) {
    const src = fs.readFileSync(file, 'utf8');
    const lines = src.split('\n');
    lines.forEach((line, i) => {
      // definicję pomijamy; effectiveSubtypesOnBattlefield nie jest tym wywołaniem
      if (/function effectiveSubtypes\(/.test(line)) return;
      const re = /(^|[^A-Za-z0-9_$])effectiveSubtypes\(([^()]*)\)/g;
      let m;
      while ((m = re.exec(line)) !== null) {
        sprawdzonych += 1;
        const args = m[2];
        if (args.includes(',')) continue; // stan podany (drugi argument)
        const wyjatek = WYJATKI.find((w) => line.includes(w.szukaj));
        if (!wyjatek) {
          naruszenia.push(`${file}:${i + 1}: ${line.trim()}`);
        } else {
          assert.equal(wyjatek.plik, path.basename(file),
            `wyjątek ${wyjatek.szukaj} jest w ${wyjatek.plik}, a trafienie w ${file}`);
        }
      }
    });
  }
  assert.ok(sprawdzonych >= 8, `skan obejmuje czytelników (sprawdzonych: ${sprawdzonych})`);
  assert.deepEqual(naruszenia, [],
    'wywołanie bez stanu i bez wyjątku = nowy czytelnik nie widzi subtypesSet/basePT (L21)');
});

test('W1/strażnik: poprawione czytelniki REALNIE podają stan (anty-pin na kod-zamiast-reguły)', () => {
  const ms = fs.readFileSync('src/engine/mana-sources.js', 'utf8');
  assert.equal((ms.match(/effectiveSubtypes\(gameObject, state\)/g) ?? []).length, 2,
    'manaColorsIgnoringCosts + getSourceForObject — OBA czytelniki podają stan');
  assert.match(ms, /effectiveSubtypes\(object, state\)/, 'colorsProducibleBySubtype');
  const pe = fs.readFileSync('src/engine/permanents.js', 'utf8');
  assert.match(pe, /basicLandTypeCount\(battlefield, controllerId, state = null\)/, 'basicLandTypeCount ma parametr stanu');
  const ef = fs.readFileSync('src/engine/effects.js', 'utf8');
  assert.match(ef, /effectiveSubtypes\(candidate, state\)/, 'countLandsWithSubtype');
  const gs = fs.readFileSync('src/engine/game-state.js', 'utf8');
  assert.match(gs, /effectiveSubtypesOnBattlefield\(state, object\)/, 'projekcja widoku czyta wariant efektywny (ADR 0017)');
});

test('W1/strażnik: lista wyjątków nie pustoszeje bez powodu (L26 — brak danych ≠ pomijam)', () => {
  for (const w of WYJATKI) {
    const src = fs.readFileSync(path.join('src', 'engine', w.plik === 'game-state.js' ? 'game-state.js' : w.plik), 'utf8');
    assert.ok(src.includes(w.szukaj), `wyjątek żywy (${w.plik}): ${w.szukaj}`);
    assert.ok(w.powod.length > 20, 'każdy wyjątek ma powód');
  }
});
