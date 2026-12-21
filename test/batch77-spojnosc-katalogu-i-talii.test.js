// Batch 77 / E7 (właściciel 2026-12-05): spójność katalogu i talii całego
// batcha. Plan z listy właściciela jest WIĄŻĄCY (AGENTS.md) — kopiowany 1:1 do
// pola `plan` i do wyboru talii; talie wyłącznie z generatora
// (`node tools/generate-plan-decks.mjs`, ADR 0023/0024). Ten strażnik pilnuje
// trzech rzeczy naraz, żeby audytor nie musiał ich składać z rozproszonych
// kotwic (lekcja H12): (1) wiersz CSV == pole `plan`/`artId` definicji,
// (2) karta `supported` siedzi w talii swojego planu (osobna/podzielona —
// nagłówek „# <Plan>…”) albo — plan poniżej progu 15 kart (ADR 0033, koniec
// worków) — w ŻADNEJ talii i czeka na próg; (3) tył MDFC nie wchodzi do
// żadnej talii, a pliki talii == wyjście generatora.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCardRegistry } from '../src/cards/card-data.js';
import { parseDeckText } from '../src/cards/deck-text.js';
import { buildDecks, waitingPlans, SINGLE_PLAN_DECKS } from '../tools/generate-plan-decks.mjs';

const registry = createCardRegistry();

// Lista właściciela 1:1 (ArtID+Set, nazwa, plan) → id definicji.
const BATCH77 = [
  ['686ECL', 'Dawnhand Eulogist', 'Lorwyn', 'dawnhand-eulogist'],
  ['687MH3', 'Drowner of Truth', 'Zendikar', 'drowner-of-truth'],
  ['688MH3', 'Drowned Jungle', 'Zendikar', 'drowned-jungle'],
  ['689SOM', 'Ogre Geargrabber', 'Mirrodin', 'ogre-geargrabber'],
  ['690ALA', 'Skeletal Kathari', 'Alara', 'skeletal-kathari'],
  ['691BFZ', 'Bone Splinters', 'Zendikar', 'bone-splinters-bfz'],
  ['692SPM', 'Oscorp Research Team', 'Super Robot Wars Multiverse', 'oscorp-research-team'],
  ['693MH3', 'Retrofitted Transmogrant', 'Dominaria', 'retrofitted-transmogrant'],
  ['694VOW', 'Aim for the Head', 'Innistrad', 'aim-for-the-head'],
  ['695TDC', 'Time Wipe', 'Ravnica', 'time-wipe'],
  ['696MID', 'Harvesttide Sentry', 'Innistrad', 'harvesttide-sentry'],
];

const DECK_FILES = fs.readdirSync('decks').filter((f) => f.endsWith('.txt'));
const DECKS = new Map(DECK_FILES.map((f) => {
  const text = fs.readFileSync(`decks/${f}`, 'utf8');
  return [f.replace(/\.txt$/, ''), { header: text.split('\n')[0], cardIds: parseDeckText(text, registry).cardIds }];
}));

test('E7/1: wiersz CSV == lista właściciela == definicja (artId, set, nazwa, plan)', () => {
  const csv = fs.readFileSync('tools/collection-art-ids.csv', 'utf8');
  for (const [art, name, plan, id] of BATCH77) {
    assert.match(csv, new RegExp(`^${art},${name},${plan}$`, 'm'), `${art}: wiersz CSV`);
    const def = registry.get(id);
    assert.ok(def, `${id} w katalogu`);
    assert.equal(def.artId, Number.parseInt(art, 10), `${id}: artId`);
    assert.equal(def.set, art.replace(/^\d+/, ''), `${id}: set druku`);
    assert.equal(def.name, name, `${id}: nazwa`);
    assert.equal(def.plan, plan, `${id}: plan (wiążący, 1:1)`);
  }
});

test('E7/2: karta supported — w talii swojego planu; plan poniżej progu czeka poza taliami', () => {
  const czeka = new Set(waitingPlans(registry).map((w) => w.plan));
  for (const [, , plan, id] of BATCH77) {
    const def = registry.get(id);
    const decks = [...DECKS].filter(([, d]) => d.cardIds.includes(id)).map(([name]) => name);
    if (def.support.status === 'back') {
      assert.deepEqual(decks, [], `${id}: tył MDFC nie wchodzi do talii (karta fizyczna = front)`);
      continue;
    }
    assert.equal(def.support.status, 'supported', id);
    if (czeka.has(plan)) {
      // Rewolucja worków (ADR 0033): plan < 15 kart nie ma talii — jego
      // karty leżą z boku i czekają na przekroczenie progu (M181).
      assert.deepEqual(decks, [], `${id}: plan ${plan} poniżej progu — karta czeka poza taliami`);
      continue;
    }
    assert.equal(decks.length, 1, `${id}: dokładnie jedna talia (${decks.join(', ')})`);
    const [deck] = decks;
    // Plan z własną talią (osobna albo podzielona) ma nagłówek „# <Plan>…”
    // (scalone plany — nazwa ze SINGLE_PLAN_DECKS).
    const nazwaPlanu = SINGLE_PLAN_DECKS[plan]?.name ?? plan;
    assert.ok(DECKS.get(deck).header.startsWith(`# ${nazwaPlanu}`),
      `${id}: talia ${deck} ma być talia planu ${plan} (nagłówek „# ${nazwaPlanu}…)`);
  }
});

test('E7/3: pliki decks/ == wyjście generatora (bez ręcznych edycji i martwych nazw)', () => {
  const built = buildDecks(registry);
  assert.deepEqual([...built.keys()].sort(), [...DECKS.keys()].sort(), 'zestaw talii == generator (stara nazwa zendikar-rg nie wraca)');
  for (const [name, text] of built) assert.equal(fs.readFileSync(`decks/${name}.txt`, 'utf8'), text, `${name}: dryf względem generatora`);
});
