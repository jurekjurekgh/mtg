/**
 * M419 (2026-09-23, decyzja właściciela): status wpisu w katalogu mówi WPROST,
 * czym wpis jest. Zniknęła wspólna etykieta „limited”, która znaczyła naraz
 * „karta niedokończona” i „wpis, którego nie wkłada się do talii” — a przez to
 * sugerowała luki w kartach, których w katalogu nie ma (ADR 0022).
 *
 * Słownik: `supported` (pełna karta, taliowalna), `token` (token tworzony przez
 * karty/mechaniki), `back` (tylna strona karty dwustronnej — w talii jest tylko
 * przód, CR 712.6), a `unsupported`/`in-development` są zarezerwowane na prace
 * w toku (w katalogu nie występują).
 *
 * Ten strażnik pilnuje trzech rzeczy naraz:
 *  1. słownik i dane katalogu nie mają żadnej innej wartości (w tym „limited”);
 *  2. `token`/`back` wolno nadać wyłącznie temu, czym wpis jest naprawdę
 *     (token_*; cel `transformTo` karty `supported`) — nie da się etykietą
 *     ukryć niekartowego wpisu ani zdegradować prawdziwej karty;
 *  3. żadnego tokenu ani tyłu nie da się włożyć do talii.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCardRegistry } from '../src/cards/card-data.js';
import { SUPPORT_STATUS, assertDeckSupported } from '../src/cards/registry.js';

const REGISTRY = createCardRegistry();
const ALL = REGISTRY.all();
const IMIONA_STATUSOW = ['supported', 'token', 'back'];

test('M419/A: słownik statusów nie zna „limited” ani innych etykiet zbiorczych', () => {
  assert.deepEqual([...SUPPORT_STATUS].sort(),
    ['back', 'in-development', 'supported', 'token', 'unsupported'],
    'dozwolone statusy: supported/token/back + rezerwowe unsupported/in-development');
  assert.equal(SUPPORT_STATUS.includes('limited'), false, '„limited” nie wraca do słownika');
  assert.equal(SUPPORT_STATUS.includes('special'), false, '„special” nie wchodzi zamiast token/back');
});

test('M419/B: każdy wpis katalogu ma status supported, token albo back', () => {
  const obce = ALL
    .filter((card) => !IMIONA_STATUSOW.includes(card.support?.status))
    .map((card) => `${card.id}: ${card.support?.status}`);
  assert.deepEqual(obce, [], 'status spoza supported/token/back');
  const tokeny = ALL.filter((c) => c.support.status === 'token').length;
  const tyly = ALL.filter((c) => c.support.status === 'back').length;
  const karty = ALL.filter((c) => c.support.status === 'supported').length;
  // Batch 59 (Slithering Cryptid): +token_mutagen (predefined token TMT) → 44.
  // Batch 61/162 (Griffin Guide): +token_griffin (2/2 biały Griffin z flying) → 45.
  // Batch 63/T2 (News Helicopter): +token_human_citizen (1/1 GW) → 46.
  // Dokończenie Batch 63: Blood + Eldrazi Spawn → 48.
  // Batch 66 (Rakish Revelers): +Citizen bez podtypu Human → 49.
  // Batch 67 (Improbable Alliance): +Faerie (teld 5) → 50; (Wolf's Quarry): +Boar (teld 9) → 51.
  // Batch 69 (Heron-Blessed Geist): +token_heron_spirit (1/1 Spirit z flying) → 52.
  // Batch 71 (Ambassador Oak): +token_elf_warrior (1/1 Elf Warrior) → 53.
  // Batch 72 (Living History): +token_spirit_red_white (2/2 RW Spirit) → 54.
  // Batch 74 (Gylwain): +token_royal_role, +token_sorcerer_role, +token_monster_role → 57.
  // Batch 75 (Mister Gutsy): +token_junk (tpip 15, Fallout Tokens) → 58.
  assert.equal(tokeny, 58, 'tyle tokenów zna katalog (stan po Batchu 75)');
  // Batch 59 (Bird Admirer // Wing Shredder): +wing-shredder (127 MID) → 9.
  // Batch 73: +bladewheel-chariot (LCI TDFC tył) → 10.
  // Batch 77/E6: +drowned-jungle (MH3 MDFC tył) → 11.
  assert.equal(tyly, 11, 'tyle tylnych stron DFC zna katalog (stan po Batchu 77 E6)');
  assert.equal(karty + tokeny + tyly, ALL.length, 'każdy wpis policzony dokładnie raz');
});

test('M419/C: `token` tylko dla tokenów, `back` tylko dla tylnej strony pary transform', () => {
  for (const card of ALL) {
    if (card.support.status === 'token') {
      assert.ok(card.id.startsWith('token_'),
        `${card.id}: token_* to jedyne wpisy ze statusem token`);
      assert.equal(card.artId, null, `${card.id}: token nie pochodzi z arkusza kolekcji`);
      assert.equal(card.plan, null, `${card.id}: token nie ma planu talii`);
      continue;
    }
    if (card.support.status === 'back') {
      // Batch 77/E6: tył MDFC wskazuje front przez `modalBackFace` (CR 712.3).
      const front = ALL.find((f) => (f.transformTo === card.id || f.modalBackFace === card.id) && f.support.status === 'supported');
      assert.ok(front, `${card.id}: status back wymaga karty supported, która w nią transformuje (albo ma ją jako tył MDFC)`);
      const notTokens = card.id.startsWith('token_');
      assert.equal(notTokens, false, `${card.id}: token nie jest tyłem karty dwustronnej`);
    }
  }
});

test('M419/D: wpis z arkusza kolekcji (artId + plan) nie jest tokenem', () => {
  const zArkusza = ALL.filter((c) => c.artId != null && c.plan != null);
  const nieKarty = zArkusza.filter((c) => !['supported', 'back'].includes(c.support.status));
  assert.deepEqual(nieKarty.map((c) => c.id), [],
    'pozycja z arkusza jest taliowalna (supported) albo tyłem DFC (back)');
  // Batch 77/E6: +688 MH3 Drowned Jungle → 11.
  assert.equal(zArkusza.filter((c) => c.support.status === 'back').length, 11,
    'tyle tylnych stron DFC pochodzi z arkusza (Batch 77 E6: 688 MH3 dołożył jedną)');
});

test('M419/E: token i tył nie wchodzą do talii (bramka taliowalności)', () => {
  for (const card of ALL.filter((c) => c.support.status !== 'supported')) {
    assert.throws(() => assertDeckSupported([card.id], REGISTRY), /nieobsługiwane/,
      `${card.id} (${card.support.status}) nie może wejść do talii`);
  }
});

test('M419/F: słowo „limited” zniknęło ze źródeł katalogu (nie wróci cicho)', () => {
  for (const plik of ['src/cards/card-data.js', 'src/cards/registry.js', 'src/cards/deck-text.js']) {
    const tekst = fs.readFileSync(plik, 'utf8');
    assert.equal(tekst.includes('limited'), false, `${plik}: znaleziono „limited”`);
  }
});
