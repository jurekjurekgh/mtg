// S4 (decyzja właściciela 2026-12-04, „Wszystkie te miejsca napraw”): okna
// rzutu „cast it” (Epic Experiment, Halo Forager, Baral, suspend, rebound,
// madness, Vaan) NIE wyliczają krotek celów ani podziałów. Oferta = jedno
// ziarno (pierwszy legalny wybór) + deskryptor; kontroler (bot, stół)
// buduje jeden wybór, a bramka okna waliduje tylko wysłaną komendę.
// Strażnik jest CZERWONY na kodzie sprzed zmiany: Shock przy 30 stworach
// dawał 32 oferty (30 stworów + 2 graczy), Fiery Justice — iloczyn
// celów × podziałów.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createRandomBot } from '../src/controllers/random-bot.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { createAggroBot } from '../src/controllers/aggro-bot.js';
import { targetChoicePlanOf, commandForTargetChoiceSelection } from '../src/table/multi-target.js';
import { withTargets } from './helpers/target-offer.js';

const registry = createCardRegistry();

function game() {
  const state = createGameState({ seed: 404, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', 'p1');
  state.turn.activePlayerId = state.turn.priorityPlayerId = 'p1';
  return state;
}

function put(state, id, cardId, playerId = 'p1', zone = 'battlefield') {
  const def = registry.get(cardId);
  assert.ok(def, `${cardId} w rejestrze`);
  addObject(state, {
    id, instanceId: `i-${id}`, cardId, controllerId: playerId, ownerId: playerId,
    zone, ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords,
  });
}

function epicScene({ creatures = 30, card = 'shock' } = {}) {
  const s = game();
  for (let i = 0; i < creatures; i += 1) put(s, `c${i}`, 'maritime-guard', i % 2 ? 'p1' : 'p2');
  put(s, 'sp', card, 'p1', 'exile');
  s.pendingEpicExperiment = {
    playerId: 'p1', sourceCardId: 'epic-experiment', exileIds: ['sp'], maxMV: 5, restorePriorityTo: 'p1',
  };
  return s;
}

const epicOffers = (s) => playerView(s, 'p1').legalCommands
  .filter((c) => c.type === 'resolve_epic_choice' && !c.done && c.cardId === 'sp');

test('S4/okna: Epic Experiment → Shock przy 30 stworach to JEDNO ziarno z pulą 32 celów', () => {
  const s = epicScene();
  const offers = epicOffers(s);
  assert.equal(offers.length, 1, `jedna oferta zamiast krotki per cel (było 32), jest ${offers.length}`);
  assert.equal(offers[0].targetChoice.slots[0].length, 32, 'pula: 30 stworów + 2 graczy');
  // Dowolny element puli jest wykonywalny — bramka waliduje wysłany wybór.
  const cmd = withTargets(offers, ['c17']);
  assert.ok(cmd, 'komenda zbudowana z ziarna');
  assert.ok(execute(s, cmd).ok, 'wybrany cel spoza ziarna przyjęty');
  const stacked = s.zones.stack.map((id) => s.objects.get(id)).find((o) => o?.cardId === 'shock');
  assert.deepEqual(stacked?.chosenTargets, ['c17']);
});

test('S4/okna: cel spoza puli odrzucony bez utraty karty (walidacja tylko wysłanej komendy)', () => {
  const s = epicScene({ creatures: 2 });
  const [seed] = epicOffers(s);
  const { targetChoice, ...bad } = { ...seed, targets: ['nie-ma-takiego'] };
  assert.equal(execute(s, bad).ok, false);
  assert.equal(s.objects.get('sp')?.zone, 'exile', 'karta została w wygnaniu');
});

test('S4/okna: Fiery Justice w oknie Epic — jedno ziarno z deskryptorem podziału (bez iloczynu)', () => {
  const s = epicScene({ creatures: 12, card: 'fiery-justice' });
  const offers = epicOffers(s);
  assert.equal(offers.length, 1, `jedno ziarno, jest ${offers.length}`);
  assert.ok(offers[0].divisionChoice, 'deskryptor podziału');
  assert.ok(offers[0].targetChoice, 'deskryptor celów (target opponent)');
  const cmd = { ...withTargets(offers, ['p2']), damageDivision: [{ id: 'c0', amount: 2 }, { id: 'c2', amount: 3 }] };
  delete cmd.divisionChoice;
  assert.ok(execute(s, cmd).ok, 'podział zbudowany przez kontroler przyjęty');
});

test('S4/boty: każdy kontroler buduje JEDNĄ legalną komendę z ziarna okna', () => {
  for (const make of [
    () => createHeuristicBot({ playerId: 'p1', seed: 3 }),
    () => createAggroBot({ playerId: 'p1', seed: 3 }),
    () => createRandomBot({ seed: 3 }),
  ]) {
    const s = epicScene({ creatures: 10 });
    const bot = make();
    const view = playerView(s, 'p1');
    const cmd = bot.chooseCommand(view);
    assert.ok(cmd, 'bot zwrócił komendę');
    assert.ok(execute(s, cmd).ok, `komenda bota legalna: ${JSON.stringify(cmd)}`);
  }
});

test('S4/stół: plan z deskryptora dopuszcza nakładające się pule; CR 115.3 i „another” pilnuje protokół', () => {
  const seed = {
    type: 'resolve_epic_choice', cardId: 'x', targets: ['a', 'b'],
    targetChoice: { slots: [['a', 'b', 'c'], ['a', 'b', 'c']], words: [0, 0] },
  };
  const plan = targetChoicePlanOf(seed);
  assert.ok(plan?.targetChoiceMode, 'plan z deskryptora mimo wspólnej puli');
  assert.deepEqual(plan.slots, [['a', 'b', 'c'], ['a', 'b', 'c']]);
  assert.equal(commandForTargetChoiceSelection([seed], ['c', 'c']), null, 'CR 115.3: jedno słowo, dwa razy ten sam cel');
  assert.deepEqual(commandForTargetChoiceSelection([seed], ['c', 'a'])?.targets, ['c', 'a']);
  assert.equal(commandForTargetChoiceSelection([seed], ['c', 'a']).targetChoice, undefined, 'komenda bez deskryptora');
  const optional = { ...seed, targetChoice: { slots: [['a'], ['b']], optional: [false, true] } };
  assert.deepEqual(targetChoicePlanOf(optional).slotOptional, [false, true]);
  assert.deepEqual(commandForTargetChoiceSelection([optional], ['a', null])?.targets, ['a', null]);
});

test('S4/random: pozycja wirtualnej listy łamiąca ograniczenie → losowanie per pozycja, nigdy null', () => {
  // Dwa sloty jednego słowa z pulą 2: wirtualna lista ma 4 pozycje, z czego
  // 2 (a,a / b,b) łamią CR 115.3 — bot musi i tak oddać legalny kształt.
  const seed = {
    type: 'cast_spell', playerId: 'p1', objectId: 'x', targets: ['a', 'b'],
    targetChoice: { slots: [['a', 'b'], ['a', 'b']], words: [0, 0] },
  };
  for (let s = 1; s <= 40; s += 1) {
    const cmd = createRandomBot({ seed: s }).chooseCommand({ legalCommands: [seed], zones: {}, players: [] });
    assert.ok(cmd, `seed ${s}: komenda`);
    assert.notEqual(cmd.targets[0], cmd.targets[1], `seed ${s}: różne cele (CR 115.3)`);
  }
});
