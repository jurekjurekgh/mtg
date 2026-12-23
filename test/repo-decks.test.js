import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDeckText, writeDeckText } from '../src/cards/deck-text.js';
import { validateDeck } from '../src/cards/deck-validation.js';
import { summarizeDeck } from '../src/cards/deck-summary.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { buildDecks, waitingPlans } from '../tools/generate-plan-decks.mjs';

/**
 * Strażnik ADR 0011/0012: każda talia wersjonowana w decks/ musi parsować się
 * wspólnym formatem, przechodzić walidację względem katalogu i zapisywać się
 * z powrotem do identycznego tekstu.
 */

const deckFiles = fs.readdirSync('decks').filter((name) => name.endsWith('.txt'));

test('repozytorium zawiera co najmniej jedną talię testową', () => {
  assert.ok(deckFiles.length >= 1, 'brak plików talii w decks/');
});

for (const file of deckFiles) {
  test(`talia ${file} jest poprawna i round-tripuje tekstowo`, () => {
    const registry = createCardRegistry();
    const text = fs.readFileSync(`decks/${file}`, 'utf8');
    const deck = parseDeckText(text, registry);
    const validation = validateDeck(deck.cardIds, registry);
    assert.equal(validation.valid, true, validation.errors.join(', '));
    assert.equal(writeDeckText(deck, registry), text);
  });
}

test('M228 (ADR 0024): Innistrad po podziale kolorystycznym — dwie talie ≥15', () => {
  // Innistrad (37 kart nielandowych — Batch 52 dodał Cemetery Recruitment,
  // Batch 56 doszło Bonds of Faith) przekroczyło próg 30 i zostało
  // PODZIELONE na innistrad-wu i innistrad-brg (ADR 0024). Każda połowa:
  // landy = ceil(nielandów/2). Suma nielandów = 37 (żadna karta nie zginęła).
  // Batch 58/B4: +Scroll of Avacyn → 38 (generator, ADR 0023/0024).
  // Batch 60: +Stensia Innkeeper → 39.
  // Batch 61: +Gryffwing Cavalry (VOW, plan Innistrad) → 40 — generator
  // (ADR 0024) przesunął przy tym Scroll of Avacyn z „wu" do „brg", żeby
  // obie połowy zostały w swoich kolorach.
  const registry = createCardRegistry();
  const wu = summarizeDeck(parseDeckText(fs.readFileSync('decks/innistrad-wu.txt', 'utf8'), registry).cardIds, registry);
  const brg = summarizeDeck(parseDeckText(fs.readFileSync('decks/innistrad-brg.txt', 'utf8'), registry).cardIds, registry);
  assert.ok(wu.spells >= 15, `innistrad-wu ma ${wu.spells} nielandów (>=15)`);
  assert.ok(brg.spells >= 15, `innistrad-brg ma ${brg.spells} nielandów (>=15)`);
  // Batch 63: +Bloodtithe Harvester → 41; Scroll of Avacyn wraca do WU.
  // Batch 69 (Heron-Blessed Geist, plan Innistrad): +1 → 42.
  // Batch 70 (Moldgraf Millipede, plan Innistrad): +1 → 43.
  // Batch 73 (Kessig Flamebreather, plan Innistrad): +1 → 44.
  // Batch 74 (Lambholt Harrier, plan Innistrad): +1 → 45.
  // Batch 77/E2 (Harvesttide Sentry, plan Innistrad): +1 → 46.
  // Batch 77/E3 (Aim for the Head, plan Innistrad): +1 → 47.
  // Batch 78/E1 (Prey Upon, Russet Wolves, plan Innistrad): +2 → 49.
  assert.equal(wu.spells + brg.spells, 49, 'suma nielandów obu połówek = 49 (po Batchu 78/E1)');
  assert.equal(wu.lands, Math.ceil(wu.spells / 2), 'wu: landy = ceil(nielandów/2)');
  assert.equal(brg.lands, Math.ceil(brg.spells / 2), 'brg: landy = ceil(nielandów/2)');
});

test('M178 (ADR 0023): każda wspierana karta jest w 0 lub 1 talii (waitingPlans czekają poza)', () => {
  // Rewolucja talii: talie per PLAN pokrywają wspierany katalog bez
  // duplikatów między taliami (singleton globalny — nie tylko w talii);
  // plan z ≥15 kartami ma 1 talię, plany czekające (ADR 0033) — 0.
  const registry = createCardRegistry();
  const seen = new Map(); // cardId -> [pliki]
  for (const file of deckFiles) {
    const deck = parseDeckText(fs.readFileSync(`decks/${file}`, 'utf8'), registry);
    for (const id of new Set(deck.cardIds)) {
      if (id.startsWith('basic-')) continue;
      if (!seen.has(id)) seen.set(id, []);
      seen.get(id).push(file);
    }
  }
  const dupes = [...seen.entries()].filter(([, files]) => files.length > 1)
    .map(([id, files]) => `${id}: ${files.join(', ')}`);
  assert.deepEqual(dupes, [], `karty w wielu taliach:\n${dupes.join('\n')}`);
  // Rewolucja worków (ADR 0033): plan poniżej progu czeka — jego karty
  // NIE mają talii i to jest stan docelowy, nie brak.
  const czekajace = new Set(waitingPlans(registry).map((w) => w.plan));
  const missing = registry.all()
    .filter((card) => card.support?.status === 'supported' && !card.id.startsWith('basic-') && !seen.has(card.id)
      && !czekajace.has(card.plan))
    .map((card) => card.id);
  assert.deepEqual(missing, [], `wspierane karty bez talii: ${missing.join(', ')}`);
});

test('M178 (ADR 0023): generator talii jest zgodny z plikami w decks/', () => {
  // Talie SĄ wygenerowane — ręczna edycja bez przepuszczenia przez
  // tools/generate-plan-decks.mjs rozjedzie się z tym testem.
  const files = buildDecks();
  const onDisk = new Set(deckFiles.map((f) => f.replace(/\.txt$/, '')));
  // M181: po każdym batchu uruchom `node tools/generate-plan-decks.mjs` —
  // generator sam tworzy talię planu przy 15+ kartach (nowa talia, przeliczone
  // landy; ADR 0033 — nie ma worków); ten strażnik wymusza regenerację.
  assert.deepEqual([...files.keys()].sort(), [...onDisk].sort(),
    'zestaw talii = wyjście generatora — uruchom: node tools/generate-plan-decks.mjs (auto-awans planów 15+, ADR 0023 §4)');
  for (const [file, text] of files) {
    assert.equal(fs.readFileSync(`decks/${file}.txt`, 'utf8'), text,
      `decks/${file}.txt różni się od generatora — uruchom: node tools/generate-plan-decks.mjs`);
  }
});

test('każda wspierana karta nielandowa jest w 0 lub 1 talii (konwencja M33+, waitingPlans poza)', () => {
  // M194/K1 (Batch 47): katalog ma DWA egzemplarze niektórych kart (Curate
  // BRO/STX, Negate M20/M15). Porównywanie po NAZWIE uznałoby oba za pokryte,
  // gdy w taliach jest tylko jeden — a to dokładnie ta cicha pomyłka, przed
  // którą chroni sufiks setu. Strażnik liczy więc EGZEMPLARZE (cardId),
  // parsując pliki tym samym parserem co gra.
  const registry = createCardRegistry();
  const idsInDecks = new Set();
  for (const file of deckFiles) {
    const deck = parseDeckText(fs.readFileSync(`decks/${file}`, 'utf8'), registry);
    for (const id of deck.cardIds) idsInDecks.add(id);
  }
  // ADR 0033: karty planów czekających na próg leżą z boku (bez talii).
  const czekajace = new Set(waitingPlans(registry).map((w) => w.plan));
  const missing = [];
  for (const card of registry.all()) {
    if (card.support?.status !== 'supported') continue;
    if ((card.types ?? []).includes('Land')) continue;
    if (!idsInDecks.has(card.id) && !czekajace.has(card.plan)) missing.push(`${card.name} (${card.set ?? '?'})`);
  }
  assert.deepEqual(missing, [], `karty bez talii: ${missing.join(', ')}`);
});
