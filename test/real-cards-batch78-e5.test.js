// Batch 78 / E5 — Huskburster Swarm (BLB #98) {7}{B} 6/6 Elemental Insect.
//
// NOWE źródło zliczania obniżki kosztu: „This spell costs {1} less to cast
// for each creature card you own in exile and in your graveyard." — kształt
// per-zlicznik jak affinity (CR 702.41), ale licznik po WŁASNOŚCI (CR 108.3)
// w DWÓCH strefach łącznie (exile + grób). Czytelnik silnika:
// `affinityToOwnedCreaturesInExileAndGraveyard` (mana-cost.js);
// lustrzany odczyt z WIDOKU: `cardCostReductionForView` (heuristic-bot.js).
//
// Pomiar PRZED/PO (sonda /tmp/probe-e5.mjs, seed 5/6; wycena bota):
//   PRZED (kontrfakt bez `costReduction` — zachowanie sprzed fali): score
//     rzutu PŁASKI 78,3081 dla 0/1/3/6/8 własnych kart-stworów w strefach —
//     bot płacił pełne {7}{B} niezależnie od stanu grobu/exile (S11: różne
//     koszty remisują = naruszenie kontroli (b) procedury).
//   PO: 78,3081 → 79,2081 (N=1) → 81,0081 (N=3) → 83,7081 (N=6) → 85,5081
//     (N=8; pomiar sprzed F7a — dziś plateau od N=7) — krok +0,9 = creatureManaCostWeight × 1 za każdą kartę.
//
// Mutacje (H1/H2 — „usuń czytelnika → RED"): testy 3 i 6 są czerwone na kodzie
// bez gałęzi silnika (koszt pełny → brak oferty przy ograniczonej manie);
// test 7 jest czerwony bez gałęzi wyceny bota (kontrfakt = pełna karta).
//
// NOTATKA PMSSB (bliźniak PMSSB-60/F6, pętla skrócona wg HOW_TO_ADD_CARD
// Krok 7): domyślna waga `creatureManaCostWeight` przenosi się 1:1 z rodziny
// affinity; nowy klucz NIE dodaje pokrętła (M429 anty-over-fix: nieznany
// warunek → 0, zachowanie innych kart bez zmian). Pełna pętla PMSSB-95
// (osąd T/C/S/K dla 10 pozycji batcha) — etap E7. Zapisane obserwacje do E7:
//   (1) NAPRAWIONE w audycie PR #199 (F7a): wycena liczyła koszt formułą
//       `max(0, manaCost − red) + pipy`, więc przy red=7 brała 2 jednostki,
//       gdy silnik pobiera {B}=1. Dziś bot woła silnikowe `reduceGenericCost`:
//       podłogą jest sam pip {B}, tak samo dla 7 i 9 kart;
//   (2) osąd pro-playera (E7): karta zyskuje w miarę rozwoju grobu/exile —
//       naturalny hold na wczesną turę, naturalna premia po wymianach/wipe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry, REAL_CARDS, VIRTUAL_BASIC_LANDS } from '../src/cards/card-data.js';
import { createRegistry } from '../src/cards/registry.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { conditionalCostReduction, reduceGenericCost } from '../src/engine/mana-cost.js';
import { effectiveKeywords } from '../src/engine/permanents.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();
const allDefs = () => [...REAL_CARDS, ...VIRTUAL_BASIC_LANDS];
const bezObnizki = createRegistry(allDefs().map((c) => (c.id === 'huskburster-swarm'
  ? { ...c, costReduction: undefined } : c)));

function stan({ registry = REG, kreaturyGy = 0, kreaturyExile = 0, wrogaGy = 0,
  niestworGy = 0, tokenGy = 0 } = {}) {
  const state = createGameState({ seed: 5, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', 'p1');
  state.turn.activePlayerId = state.turn.priorityPlayerId = 'p1';
  const put = (id, cardId, controllerId, zone, patch = {}) => {
    const def = registry.get(cardId);
    assert.ok(def, `${cardId} w rejestrze`);
    addObject(state, {
      id, instanceId: `i-${id}`, cardId, controllerId, ownerId: controllerId, zone,
      ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords,
    });
    // L21: `isToken` ginie w kontrakcie addObject — nadawane PO (wzorzec `tapped`).
    if (Object.keys(patch).length) {
      state.objects.set(id, Object.freeze({ ...state.objects.get(id), ...patch }));
    }
    return state.objects.get(id);
  };
  put('hb', 'huskburster-swarm', 'p1', 'hand');
  for (let i = 0; i < kreaturyGy; i += 1) put(`g${i}`, 'alaborn-trooper', 'p1', 'graveyard');
  for (let i = 0; i < kreaturyExile; i += 1) put(`x${i}`, 'alaborn-trooper', 'p1', 'exile');
  for (let i = 0; i < wrogaGy; i += 1) put(`w${i}`, 'alaborn-trooper', 'p2', 'graveyard');
  for (let i = 0; i < niestworGy; i += 1) put(`n${i}`, 'basic-swamp', 'p1', 'graveyard');
  for (let i = 0; i < tokenGy; i += 1) put(`t${i}`, 'token_squirrel', 'p1', 'graveyard',
    { isToken: true, kind: 'creature' });
  state.__registry = registry;
  return state;
}

const commands = (s, p = s.turn.priorityPlayerId) => playerView(s, p).legalCommands;
const snapshotOf = (slug) => JSON.parse(fs.readFileSync(`docs/cards/scryfall-${slug}.json`, 'utf8'));

/** Rozstrzyga stos do końca (wzorzec real-cards-batch65). */
function settle(s, max = 60) {
  for (let i = 0; i < max; i += 1) {
    const idle = s.zones.stack.length === 0 && s.pendingTriggerTargets.length === 0;
    const choices = commands(s);
    if (idle && !choices.some((c) => c.type.startsWith('resolve_'))) return;
    const pick = choices.find((c) => c.type === 'pass_priority' && s.zones.stack.length)
      ?? choices.find((c) => c.type.startsWith('resolve_'))
      ?? choices.find((c) => c.type === 'pass_priority');
    assert.ok(pick, 'rozstrzyganie ma dostępną komendę');
    const r = execute(s, pick);
    assert.ok(r.ok, JSON.stringify(r.events));
  }
  assert.fail('przekroczono limit rozstrzygania stosu');
}

function sanity(id, { set, plan, artId }) {
  const def = REG.get(id);
  assert.ok(def, `${id} w rejestrze`);
  assert.equal(def.set, set);
  assert.equal(def.plan, plan);
  assert.equal(def.artId, artId);
  assert.deepEqual(def.support, { status: 'supported', limitations: [] });
  return def;
}

// ---- 697: dane Oracle --------------------------------------------------------

test('697 Huskburster Swarm: dane Oracle — {7}{B} 6/6 Elemental Insect, menace+deathtouch, snapshot bez rulingów', () => {
  const def = sanity('huskburster-swarm', { set: 'BLB', plan: 'Bloomburrow', artId: 697 });
  assert.deepEqual(def.types, ['Creature']);
  assert.deepEqual(def.subtypes, ['Elemental', 'Insect']);
  assert.deepEqual(def.colors, ['B']);
  assert.equal(def.power, 6);
  assert.equal(def.toughness, 6);
  assert.equal(def.manaCost, 8, 'cmc 8 z snapshotu');
  assert.deepEqual(def.keywords, ['menace', 'deathtouch']);
  assert.equal(MANA_COSTS['huskburster-swarm'], '{7}{B}');
  assert.deepEqual(def.costReduction, { amount: 1, condition: { affinityToOwnedCreaturesInExileAndGraveyard: true } },
    'obniżka {1} za każdą WŁASNĄ kartę-stwora w exile+grób (CR 702.41 kształt, nowe źródło zliczania)');
  assert.match(def.oracleText, /creature card you own in exile and in your graveyard/);
  const snap = snapshotOf('huskburster-swarm');
  assert.equal(snap.cmc, 8);
  assert.equal(snap.rulings.length, 0, 'brak rulingów WotC (karta z BLB 2024 — snapshot 2026-12-18)');
});

// ---- 697: czytelnik silnika — zliczanie --------------------------------------

test('697 Huskburster Swarm: licznik = WŁASNE karty-stwory w exile+grób ŁĄCZNIE; wróg, landy i tokeny milczą', () => {
  // Pomiar PRZED (sonda probe-e5b, seed 5): granice zliczania.
  const scen = ({ kreaturyGy = 0, kreaturyExile = 0, wrogaGy = 0, niestworGy = 0, tokenGy = 0 }) =>
    conditionalCostReduction(stan({ kreaturyGy, kreaturyExile, wrogaGy, niestworGy, tokenGy }),
      stan({ kreaturyGy, kreaturyExile, wrogaGy, niestworGy, tokenGy }).objects.get('hb'));
  assert.equal(scen({}), 0, 'puste strefy = pełny koszt');
  assert.equal(scen({ kreaturyGy: 2, kreaturyExile: 1 }), 3, 'grób + exile liczone RAZEM (2+1)');
  assert.equal(scen({ kreaturyGy: 0, kreaturyExile: 3, wrogaGy: 2, niestworGy: 2, tokenGy: 2 }), 3,
    'karty PRZECIWNIKA w grobie, niestwory i TOKENY (CR 111.2 — token nie jest kartą) nie liczą się');
  assert.equal(scen({ kreaturyGy: 1, kreaturyExile: 3, wrogaGy: 2, niestworGy: 2, tokenGy: 2 }), 4,
    'tylko własne karty-stwory w dwóch strefach: 1+3');
});

test('697 Huskburster Swarm: redukcja 0..N — koszt spada o {1} na kartę, floor = same pipy (CR 601.2f)', () => {
  const koszt = (n) => {
    const s = stan({ kreaturyGy: n });
    const obj = s.objects.get('hb');
    return reduceGenericCost(obj.cardId, obj.manaCost, conditionalCostReduction(s, obj));
  };
  assert.equal(koszt(0), 8, '0 kart = pełne {7}{B}');
  assert.equal(koszt(1), 7);
  assert.equal(koszt(3), 5, '3 karty = {4}{B} = 5 many');
  assert.equal(koszt(7), 1, '7 kart = część generyczna 7 wyzerowana → zostaje {B}');
  assert.equal(koszt(10), 1, '10 kart: redukcja tnie do części generycznej (min(10,7)), floor {B} (CR 118.7)');
});

// ---- 697: rzut — mutacja „usuń czytelnika silnika → RED" (H1) ----------------

test('697 Huskburster Swarm: rzut przy zredukowanym koszcie — 5 many (4+B) wystarcza przy 3 kartach; mutacja usuwa ofertę', () => {
  const s = stan({ kreaturyGy: 2, kreaturyExile: 1 });
  addMana(s, 'p1', 4, {});
  addMana(s, 'p1', 1, { colors: ['B'] });
  const cast = commands(s).find((c) => c.type === 'cast_permanent' && c.objectId === 'hb');
  assert.ok(cast, 'koszt 8−3=5: rzut legalny (usunięcie czytelnika → koszt 8 → brak oferty = RED)');
  const r = execute(s, cast);
  assert.ok(r.ok, JSON.stringify(r.events));
  const manazRzutu = s.players.find((p) => p.id === 'p1').mana;
  assert.equal(manazRzutu, 0, 'silnik pobiera zredukowane 5 many (4 generyczne + {B})');
  settle(s);
  assert.ok([...s.objects.values()].some((o) => o.cardId === 'huskburster-swarm' && o.zone === 'battlefield'),
    'swarm wszedł na pole bitwy');
});

test('697 Huskburster Swarm: bez własnych kart pełny koszt — 7 many nie wystarcza; z 3 kartami ta sama mana daje ofertę; kontrfakt bez deskryptora płaci pełne', () => {
  const s = stan({});
  addMana(s, 'p1', 6, {});
  addMana(s, 'p1', 1, { colors: ['B'] });
  assert.ok(!commands(s).some((c) => c.type === 'cast_permanent' && c.objectId === 'hb'),
    '7 many (6 generycznych + B) < {7}{B} przy zerze własnych kart — brak oferty');
  const s3 = stan({ kreaturyGy: 2, kreaturyExile: 1 });
  addMana(s3, 'p1', 6, {});
  addMana(s3, 'p1', 1, { colors: ['B'] });
  assert.ok(commands(s3).some((c) => c.type === 'cast_permanent' && c.objectId === 'hb'),
    'ta sama 7 many przy 3 kartach: koszt 8−3=5 → oferta jest (mutacja czytelnika silnika = RED w teście rzutu wyżej)');
  const s2 = stan({ registry: bezObnizki, kreaturyGy: 5 });
  addMana(s2, 'p1', 6, {});
  addMana(s2, 'p1', 1, { colors: ['B'] });
  assert.ok(!commands(s2).some((c) => c.type === 'cast_permanent' && c.objectId === 'hb'),
    'kontrfakt: karta bez costReduction płaci pełne {7}{B} mimo 5 kart w grobie');
});

// ---- 697: keywordy -----------------------------------------------------------

test('697 Huskburster Swarm: menace + deathtouch na polu bitwy', () => {
  const s = stan({});
  addMana(s, 'p1', 20, {});
  const r = execute(s, commands(s).find((c) => c.type === 'cast_permanent' && c.objectId === 'hb'));
  assert.ok(r.ok, JSON.stringify(r.events));
  settle(s);
  const swarm = [...s.objects.values()].find((o) => o.cardId === 'huskburster-swarm' && o.zone === 'battlefield');
  const kw = effectiveKeywords(swarm, s);
  assert.ok(kw.includes('menace'), 'menace');
  assert.ok(kw.includes('deathtouch'), 'deathtouch');
});

// ---- 697: wycena bota — lustrzany odczyt z widoku (mutacja H2) ---------------

function scored(state) {
  // Harness PMSSB-62 (wzorzec audyt-pmssb62-batch67.test.js): dużo testowej
  // many (default ANY_COLOR — pokrywa pipy), bot liczy z widoku.
  addMana(state, state.turn.priorityPlayerId, 20, {});
  const bot = createHeuristicBot({ seed: 6, randomness: 0, lookahead: 0, registry: state.__registry });
  const view = playerView(state, state.turn.priorityPlayerId);
  bot.chooseCommand(view);
  return (bot.trace().at(-1)?.options ?? []);
}

function scoreRzutu(state) {
  const rows = scored(state);
  const row = rows.find((entry) => String(entry.cmd).includes('cast_permanent') && String(entry.cmd).includes('(hb'));
  assert.ok(row, `brak opcji rzutu Huskburstera; dostępne: ${rows.map((x) => x.cmd).join(', ')}`);
  return row.score;
}

test('697 Huskburster Swarm (PMSSB bliźniak): wycena bota widzi zniżkę — score rośnie z każdą własną kartą (PO pomiaru)', () => {
  const zero = scoreRzutu(stan({}));
  const jeden = scoreRzutu(stan({ kreaturyGy: 1 }));
  const trzy = scoreRzutu(stan({ kreaturyGy: 3 }));
  const szesc = scoreRzutu(stan({ kreaturyGy: 6, kreaturyExile: 3 }));
  assert.ok(jeden > zero + 0.5, `+1 karta = +1 many tańszy rzut: ${jeden} vs ${zero}`);
  assert.ok(trzy > jeden + 1.5, `+2 kolejne karty dalej rosną: ${trzy} vs ${jeden}`);
  // L181 (F7a): było „> trzy + 4” — próg z krokiem 4,5 = 5 jednostek, czyli
  // o jedną więcej, niż pobiera silnik. Rzeczywisty koszt spada 5 → 1, więc
  // krok to 4 jednostki × waga 0,9 = 3,6.
  assert.ok(Math.abs(szesc - trzy - 3.6) < 1e-6, `9 kart (6 gY + 3 exile): zniżka z DWÓCH stref widoku, 5 → 1 many: ${szesc} vs ${trzy}`);
  const pelneGeneric = scoreRzutu(stan({ kreaturyGy: 7 }));
  assert.ok(Math.abs(szesc - pelneGeneric) < 1e-6, `7 i 9 kart kosztuje w silniku tyle samo ({B}): ${szesc} vs ${pelneGeneric}`);
});

test('697 Huskburster Swarm (PMSSB bliźniak): PRZED pomiaru — kontrfakt bez costReduction jest PŁASKI w N (S11)', () => {
  const zero = scoreRzutu(stan({ registry: bezObnizki }));
  const trzy = scoreRzutu(stan({ registry: bezObnizki, kreaturyGy: 3 }));
  const szesc = scoreRzutu(stan({ registry: bezObnizki, kreaturyGy: 6, kreaturyExile: 3 }));
  assert.equal(trzy, zero, `karta bez obniżki płaci pełne {7}{B} niezależnie od grobu: ${trzy} vs ${zero}`);
  assert.equal(szesc, zero, `…także przy 9 kartach w strefach: ${szesc} vs ${zero}`);
});

test('697 Huskburster Swarm (granice wyceny): wróg/land/token w strefach nie podbijają score', () => {
  const czyste = scoreRzutu(stan({ kreaturyGy: 2, kreaturyExile: 1 }));
  const szum = scoreRzutu(stan({ kreaturyGy: 2, kreaturyExile: 1, wrogaGy: 4, niestworGy: 4, tokenGy: 4 }));
  assert.equal(szum, czyste, `tylko WŁASNE karty-stwory wliczane do wyceny: ${szum} vs ${czyste}`);
});
