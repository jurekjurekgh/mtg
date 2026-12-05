// S5b — decyzja właściciela 2026-12-04 („Wszystkie te miejsca napraw”;
// zastępuje O-2 z 2026-10-17): tryb „up to N target …” (`variableTargets`)
// i „… put a stun counter on ONE OF THEM” (`stunAmongTargets`) to JEDNO
// ziarno z deskryptorem, nie lista podzbiorów × cel stuna. Kontroler buduje
// jeden wybór z kryteriów per element, execute waliduje tę jedną komendę.
//
// Strażnik RED na starym kodzie: Wrap in Flames przy 30 stworach dawał 4526
// ofert, Aerith „Schody” przy 6 stworach 1 + 6 + 15·2 + 20·3 = 97.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { addMana } from '../src/engine/resources.js';
import { jumpToStep } from '../src/engine/turn.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { createAggroBot } from '../src/controllers/aggro-bot.js';
import { createRandomBot } from '../src/controllers/random-bot.js';
import { targetCommandCount, targetCommandAt, targetCommandForSelection, withAmongTarget } from '../src/protocol/target-choice.js';
import { multiTargetPlanOf, commandForSelection, stunCandidatesFor } from '../src/table/multi-target.js';

const REGISTRY = createCardRegistry();

function stol(cardId, foes, own = 0) {
  const state = createGameState({ seed: 5, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main1', 'p1');
  state.turn.activePlayerId = state.turn.priorityPlayerId = 'p1';
  state.pendingMulligans = [];
  const def = REGISTRY.get(cardId);
  addObject(state, {
    id: 'spell', instanceId: 'i-spell', cardId, controllerId: 'p1', ownerId: 'p1', zone: 'hand',
    ...gameObjectDataOf(def), types: def.types, keywords: [], subtypes: [], spell: def.spell,
  });
  const body = (id, controllerId, power) => addObject(state, {
    id, instanceId: `i-${id}`, cardId: 'hill-giant', controllerId, ownerId: controllerId, zone: 'battlefield',
    kind: 'creature', power, toughness: 3, manaCost: 2, abilities: [], keywords: [], subtypes: [],
    types: ['Creature'], colors: ['R'],
  });
  for (let i = 0; i < foes; i += 1) body(`f${i}`, 'p2', i + 1);
  for (let i = 0; i < own; i += 1) body(`o${i}`, 'p1', 2);
  addMana(state, 'p1', 6, { colors: ['W', 'W', 'R', 'R', 'R', 'R'] });
  return state;
}
const castsOf = (state, modeIndex = null) => playerView(state, 'p1').legalCommands
  .filter((c) => c.type === 'cast_spell' && c.objectId === 'spell' && (modeIndex == null || c.modeIndex === modeIndex));

test('S5b: Wrap in Flames przy 30 stworach — jedno ziarno (dawniej 4526 ofert)', () => {
  const casts = castsOf(stol('wrap-in-flames', 30));
  assert.equal(casts.length, 1);
  const d = casts[0].targetChoice;
  assert.equal(d.packed, true, 'miejsca na zbiór, komenda niesie listę');
  assert.deepEqual(d.optional, [true, true, true], '„up to three” — każde miejsce opcjonalne (CR 115.6)');
  assert.deepEqual(d.words, [0, 0, 0], 'jedno słowo „target” — cele różne (CR 115.3)');
  assert.equal(d.slots[0].length, 30);
  assert.equal(targetCommandCount(casts[0]), 1 + 30 + 435 + 4060, 'waga losowania = liczba wyborów (arytmetyka)');
});

test('S5b: Aerith „Schody” — jedno ziarno z polem stuna wśród celów (dawniej 97 ofert)', () => {
  const casts = castsOf(stol('aerith-rescue-mission', 6), 1);
  assert.equal(casts.length, 1);
  const seed = casts[0];
  assert.equal(seed.targetChoice.amongTargets, 'stunTargetId');
  assert.equal(targetCommandCount(seed), 1 + 6 + 15 * 2 + 20 * 3);
  const built = targetCommandForSelection(seed, ['f2', null, 'f4']);
  assert.deepEqual(built.targets, ['f2', 'f4'], 'puste miejsce „up to” nie jest celem');
  assert.equal(built.stunTargetId, 'f2', 'domyślnie pierwszy wybrany cel');
  assert.equal(withAmongTarget(seed, built, 'f4').stunTargetId, 'f4');
  assert.equal(withAmongTarget(seed, built, 'f0'), null, 'stun spoza celów nie powstaje');
  assert.equal(targetCommandForSelection(seed, ['f2', 'f2']), null, 'ten sam cel dwa razy (CR 115.3)');
  const none = targetCommandForSelection(seed, []);
  assert.ok(none && !('stunTargetId' in none), 'zero celów — bez stuna (M146)');
});

test('S5b: wirtualna lista ziarna = dawna kolejność podzbiorów (k rosnąco, leksykograficznie, stun per cel)', () => {
  const seed = castsOf(stol('aerith-rescue-mission', 3), 1)[0];
  const labels = Array.from({ length: targetCommandCount(seed) }, (_, i) => {
    const c = targetCommandAt(seed, i);
    return `${c.targets.join('')}:${c.stunTargetId ?? '-'}`;
  });
  assert.deepEqual(labels, [':-', 'f0:f0', 'f1:f1', 'f2:f2',
    'f0f1:f0', 'f0f1:f1', 'f0f2:f0', 'f0f2:f2', 'f1f2:f1', 'f1f2:f2',
    'f0f1f2:f0', 'f0f1f2:f1', 'f0f1f2:f2']);
});

test('S5b: execute waliduje JEDNĄ komendę — liczba, powtórzenie, stun spoza celów', () => {
  const state = stol('aerith-rescue-mission', 4);
  const base = { type: 'cast_spell', playerId: 'p1', objectId: 'spell', modeIndex: 1 };
  for (const bad of [
    { targets: ['f0', 'f1', 'f2', 'f3'], stunTargetId: 'f0' },
    { targets: ['f0', 'f0'], stunTargetId: 'f0' },
    { targets: ['f0', 'f1'], stunTargetId: 'f3' },
  ]) {
    assert.equal(execute(structuredClone(state), { ...base, ...bad }).ok, false, JSON.stringify(bad));
  }
  assert.equal(execute(structuredClone(state), { ...base, targets: ['f1', null, 'f3'], stunTargetId: 'f3' }).ok, true,
    'pusta pozycja „up to” to brak celu');
});

test('S5b: boty budują jeden wybór — heurystyka (kryterium per element + stun), aggro, random', () => {
  const state = stol('aerith-rescue-mission', 3, 1);
  const view = playerView(state, 'p1');
  const seed = view.legalCommands.find((c) => c.objectId === 'spell' && c.modeIndex === 1);
  const heuristic = createHeuristicBot({ seed: 1 });
  const chosen = heuristic.chooseCommand(view);
  assert.ok(!chosen.targetChoice, 'heurystyka: komenda zbudowana, nie ziarno');
  // Wycena wprost: stun na każdym z wybranych celów to element JEDNEGO pola
  // (kryterium per cel), a zbudowana komenda niesie najlepszy z nich.
  const built = targetCommandForSelection(seed, ['f0', 'f2']);
  const viaBot = heuristic.scoreOf(view, built);
  assert.ok(Number.isFinite(viaBot), 'zbiór celów wyceniany jako jedna komenda');
  if (chosen.objectId === 'spell' && chosen.modeIndex === 1 && chosen.targets.length > 0) {
    assert.ok(chosen.targets.includes(chosen.stunTargetId), 'heurystyka: stun wśród celów');
    assert.ok(execute(structuredClone(state), chosen).ok);
  }
  const aggro = createAggroBot().chooseCommand(view);
  if (aggro.objectId === 'spell' && aggro.modeIndex === 1) {
    assert.ok(!aggro.targetChoice);
    assert.ok(execute(structuredClone(state), aggro).ok, 'aggro: zbudowana komenda wykonalna');
  }
  for (let s = 0; s < 40; s += 1) {
    const cmd = createRandomBot({ seed: s }).chooseCommand(view);
    assert.ok(!cmd.targetChoice, 'random: nigdy nie wysyła ziarna z deskryptorem');
    if (cmd.objectId === 'spell' && cmd.modeIndex === 1 && cmd.targets.length > 0) {
      assert.ok(cmd.targets.includes(cmd.stunTargetId), 'random: stun wśród celów');
    }
  }
  assert.ok(seed);
});

test('S5b: stół — wór z puli + warstwa stuna z WYBRANYCH celów, komenda budowana z zaznaczenia', () => {
  const state = stol('aerith-rescue-mission', 4);
  const seed = castsOf(state, 1)[0];
  const plan = multiTargetPlanOf([seed]);
  assert.equal(plan.slots, null, 'miejsca wymienne — wór');
  assert.deepEqual([plan.minTargets, plan.maxTargets], [0, 3]);
  assert.equal(plan.stunKey, 'stunTargetId');
  assert.deepEqual(stunCandidatesFor([seed], ['f3', 'f1']), ['f3', 'f1']);
  const cmd = commandForSelection([seed], { targets: ['f3', 'f1'], stunTargetId: 'f1' });
  assert.deepEqual([cmd.targets, cmd.stunTargetId], [['f3', 'f1'], 'f1']);
  assert.equal(commandForSelection([seed], { targets: ['f3', 'f1'], stunTargetId: 'f0' }), null);
  assert.ok(execute(structuredClone(state), cmd).ok);
});
