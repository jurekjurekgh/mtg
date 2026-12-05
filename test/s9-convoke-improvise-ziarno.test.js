// S9 — decyzja właściciela 2026-12-04 („Wszystkie te miejsca napraw”):
// convoke (CR 702.51a) i improvise (CR 702.126a) to JEDNO ziarno z pulą
// źródeł (`paymentChoice`), nie lista podzbiorów (dawniej do 64 / 32
// wariantów — czyli też ucinanie). Kontroler wybiera zbiór z kryteriów per
// źródło, kolory przypisuje jedno dopasowanie, execute waliduje jedną komendę.
//
// Strażnik RED na starym kodzie: Kavu Primarch przy 10 stworach i 4 manach
// dawał 64 oferty convoke (limit), Fen Hauler przy 6 artefaktach — 32.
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
import { matchUnitsToPips, paymentCommandForSelection, paymentCommandCount, paymentCommandAt, remainingAfterPayments, sacrificeCommandForSelection } from '../src/protocol/payment-choice.js';
import { paymentChoicePlanOf, commandForPaymentChoiceSelection, sacrificeChoicePlanOf, commandForSacrificeChoiceSelection } from '../src/table/multi-target.js';
import { isWizardCommandLegal } from '../src/table/mana-wizard.js';

const REGISTRY = createCardRegistry();

function stol({ spell, bodies = [], artifacts = 0, mana = 0, colors = [] }) {
  const state = createGameState({ seed: 9, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main1', 'p1');
  state.turn.activePlayerId = state.turn.priorityPlayerId = 'p1';
  state.pendingMulligans = [];
  const put = (id, cardId, zone) => {
    const def = REGISTRY.get(cardId);
    addObject(state, { id, instanceId: `i-${id}`, cardId, controllerId: 'p1', ownerId: 'p1', zone,
      ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords });
    state.objects.set(id, Object.freeze({ ...state.objects.get(id), summoningSickness: false }));
  };
  put('spell', spell, 'hand');
  bodies.forEach((cardId, i) => put(`c${i}`, cardId, 'battlefield'));
  for (let i = 0; i < artifacts; i += 1) put(`a${i}`, 'pristine-talisman', 'battlefield');
  if (mana) addMana(state, 'p1', mana, { colors });
  return state;
}
const seedsOf = (state) => playerView(state, 'p1').legalCommands
  .filter((c) => c.type === 'cast_permanent' && c.objectId === 'spell' && (c.convokePayments || c.improvisePayments));

test('S9: Kavu przy 10 stworach — jedno ziarno convoke z pełną pulą (dawniej 64 ucięte oferty)', () => {
  const state = stol({ spell: 'kavu-primarch', bodies: Array(10).fill('myr-scrapling'), mana: 4, colors: ['G', 'G', 'G', 'G'] });
  const seeds = seedsOf(state).filter((c) => !c.kicked);
  assert.equal(seeds.length, 1);
  const d = seeds[0].paymentChoice;
  assert.equal(d.field, 'convokePayments');
  assert.equal(d.candidates.length, 10, 'bez ucinania puli');
  assert.equal(d.max, 4, 'najwyżej tyle tapnięć, ile wynosi koszt całkowity');
  assert.equal(paymentCommandCount(seeds[0]), 10 + 45 + 120 + 210, 'waga = liczba zbiorów 1..4 (arytmetyka)');
  const { paymentChoice, ...seedCommand } = seeds[0];
  assert.ok(execute(structuredClone(state), seedCommand).ok, 'ziarno jest wykonywalne');
});

test('S9: Fen Hauler przy 6 artefaktach — jedno ziarno improvise (dawniej 32 oferty)', () => {
  const state = stol({ spell: 'fen-hauler', artifacts: 6, mana: 7, colors: ['B', 'B', 'B', 'B', 'B', 'B', 'B'] });
  const seeds = seedsOf(state);
  assert.equal(seeds.length, 1);
  assert.equal(seeds[0].paymentChoice.candidates.length, 6);
  assert.equal(seeds[0].paymentChoice.max, 6, '{6}{B}: improvise płaci tylko część generyczną');
  const built = paymentCommandForSelection(seeds[0], ['a1', 'a4']);
  assert.deepEqual(built.improvisePayments, [{ artifactId: 'a1' }, { artifactId: 'a4' }]);
  assert.ok(!('paymentChoice' in built));
  assert.ok(execute(structuredClone(state), built).ok, 'zbudowany wybór przechodzi walidację');
  assert.equal(paymentCommandAt(seeds[0], 0).improvisePayments[0].artifactId, 'a0', 'wirtualna lista: k rosnąco');
});

test('S9: przypisanie kolorów to dopasowanie, nie „pierwszy pasujący pip” (hybryda)', () => {
  // {R/G}{R}: jednostki R i G. Zachłannie R zabierał hybrydę i G zostawał bez
  // pipa; dopasowanie daje R→{R}, G→{R/G}.
  const { pipOfUnit, uncovered } = matchUnitsToPips([['R'], ['G']], [['R', 'G'], ['R']]);
  assert.deepEqual(pipOfUnit, [1, 0]);
  assert.deepEqual(uncovered, []);
  assert.deepEqual(remainingAfterPayments(4, [['R', 'G'], ['R']],
    { convokePayments: [{ color: 'R' }, { color: 'G' }] }), { amount: 2, requirements: [] });
  // Kolor bez pipa nie jest płatnością (CR 702.51a: mana TEGO koloru stwora).
  assert.equal(remainingAfterPayments(4, [['G']], { convokePayments: [{ color: 'R' }] }), null);
});

test('S9: boty wysyłają zbudowaną płatność, nigdy ziarna z deskryptorem', () => {
  const bodies = ['myr-scrapling', 'tuskguard-captain', 'makindi-aeronaut'];
  const state = stol({ spell: 'kavu-primarch', bodies, mana: 3, colors: ['G'] });
  const view = playerView(state, 'p1');
  const heuristic = createHeuristicBot({ seed: 3 }).chooseCommand(view);
  assert.equal(heuristic.objectId, 'spell');
  assert.ok(!heuristic.paymentChoice);
  assert.deepEqual(heuristic.convokePayments.map((p) => p.creatureId), ['c0'],
    'kryterium per stwór: brakuje jednej many — tapuje najmniejsze ciało');
  assert.ok(execute(structuredClone(state), heuristic).ok);
  const aggro = createAggroBot().chooseCommand(view);
  assert.ok(!aggro.paymentChoice);
  if (aggro.convokePayments) assert.ok(execute(structuredClone(state), aggro).ok, 'aggro: płatność wykonalna');
  for (let s = 0; s < 30; s += 1) {
    const cmd = createRandomBot({ seed: s }).chooseCommand(view);
    assert.ok(!cmd.paymentChoice, 'random: bez deskryptora');
    if (cmd.convokePayments) assert.ok(execute(structuredClone(state), cmd).ok, `random ${s}: płatność wykonalna`);
  }
});

test('S9: stół — kreator zaznacza źródła, komenda z wyboru przechodzi strażnika kreatora many', () => {
  const state = stol({ spell: 'kavu-primarch', bodies: ['myr-scrapling', 'tuskguard-captain', 'myr-scrapling'], mana: 2, colors: ['G'] });
  const view = playerView(state, 'p1');
  const seed = seedsOf(state).find((c) => !c.kicked);
  const plan = paymentChoicePlanOf(seed);
  assert.deepEqual([plan.minTargets, plan.maxTargets], [1, 3]);
  assert.deepEqual(plan.targets, ['c0', 'c1', 'c2']);
  assert.equal(commandForPaymentChoiceSelection([seed], []), null, 'zero źródeł to nie convoke');
  const built = commandForPaymentChoiceSelection([seed], ['c1', 'c2']);
  assert.deepEqual(built.convokePayments, [{ creatureId: 'c1', color: 'G' }, { creatureId: 'c2', color: 'generic' }],
    'zielony stwór pokrywa {G}, reszta {1}');
  assert.ok(isWizardCommandLegal(view, built), 'wybór z puli ziarna jest legalną komendą kreatora');
  assert.equal(isWizardCommandLegal(view, { ...built, convokePayments: [{ creatureId: 'nie-ma', color: 'generic' }] }), false);
  assert.ok(execute(structuredClone(state), built).ok);
});

// Angel's Herald: „Sacrifice a green creature, a white creature, and a blue
// creature” — dawniej każda trójka była osobną ofertą (zgłoszenie F: bez
// odcinania, M203/2: kolejność jako treść decyzji). Teraz jedno ziarno.
function heraldStol(perColor) {
  const state = stol({ spell: 'kavu-primarch', mana: 3, colors: ['W', 'W', 'W'] });
  const put = (id, cardId) => {
    const def = REGISTRY.get(cardId);
    addObject(state, { id, instanceId: `i-${id}`, cardId, controllerId: 'p1', ownerId: 'p1', zone: 'battlefield',
      ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords });
    state.objects.set(id, Object.freeze({ ...state.objects.get(id), summoningSickness: false }));
  };
  put('herald', 'angels-herald');
  for (let i = 0; i < perColor; i += 1) {
    put(`g${i}`, 'highland-game');
    put(`w${i}`, 'alaborn-trooper');
    put(`u${i}`, 'wishful-merfolk');
  }
  return state;
}
const heraldOffers = (state) => playerView(state, 'p1').legalCommands
  .filter((c) => c.type === 'activate_ability' && c.objectId === 'herald');

test('S9: Angel\'s Herald przy 5 stworach każdego koloru — jedno ziarno (dawniej 5·6·5 = 150 trójek)', () => {
  const state = heraldStol(5);
  const offers = heraldOffers(state);
  assert.equal(offers.length, 1);
  const d = offers[0].sacrificeChoice;
  assert.deepEqual(d.colors, ['G', 'W', 'U']);
  assert.deepEqual(d.slots.map((pool) => pool.length), [5, 6, 5], 'Herald (biały) na końcu puli W');
  assert.equal(d.slots[1].at(-1), 'herald', 'źródło zdolności ostatnie — ziarno go nie poświęca');
  assert.ok(!offers[0].sacrificeCreatureIds.includes('herald'));
  const built = sacrificeCommandForSelection(offers[0], ['g3', 'herald', 'u1']);
  assert.deepEqual(built.sacrificeCreatureIds, ['g3', 'herald', 'u1'], 'źródło wolno poświęcić (ruling)');
  assert.ok(!('sacrificeChoice' in built));
  assert.equal(sacrificeCommandForSelection(offers[0], ['g3', 'g3', 'u1']), null, 'stwór spoza puli pozycji');
  assert.ok(execute(structuredClone(state), built).ok, 'execute waliduje jedną trójkę');
});

test('S9: ofiary per kolor — boty budują jeden wybór, stół z kreatora pozycji', () => {
  const state = heraldStol(2);
  const view = playerView(state, 'p1');
  const seed = heraldOffers(state)[0];
  const plan = sacrificeChoicePlanOf(seed);
  assert.equal(plan.sacrificeChoiceMode, true);
  assert.deepEqual(plan.slots, seed.sacrificeChoice.slots);
  const built = commandForSacrificeChoiceSelection([seed], ['g1', 'w0', 'u1']);
  assert.ok(isWizardCommandLegal(view, built), 'wybór z pul ziarna jest legalną komendą kreatora many');
  assert.ok(execute(structuredClone(state), built).ok);
  for (let s = 0; s < 20; s += 1) {
    const cmd = createRandomBot({ seed: s }).chooseCommand(view);
    assert.ok(!cmd.sacrificeChoice);
    if (cmd.objectId === 'herald') assert.ok(execute(structuredClone(state), cmd).ok, `random ${s}`);
  }
  const heuristic = createHeuristicBot({ seed: 1 });
  heuristic.chooseCommand(view);
  const scored = heuristic.scoreOf(view, built);
  assert.ok(Number.isFinite(scored), 'trójka wyceniana jako jedna komenda');
});

test('S9 (benchmark aggro×heuristic seed 2031): aktywacja bez deskryptora w widoku nie wywraca konstrukcji convoke', () => {
  const state = stol({ spell: 'kavu-primarch', bodies: ['myr-scrapling', 'tuskguard-captain'], mana: 3, colors: ['G'] });
  const view = playerView(state, 'p1');
  const broken = { ...view, legalCommands: [...view.legalCommands,
    { type: 'activate_ability', playerId: 'p1', objectId: 'c0', abilityIndex: 7 }] };
  const cmd = createHeuristicBot({ seed: 2031 }).chooseCommand(broken);
  assert.ok(cmd && !cmd.paymentChoice);
});
