// Zgłoszenie L, seed 170924, tura 19, main1: Temur Banner został
// tapnięty mimo braku legalnych celów Tail Slash. Mana przepada (CR 500.5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const registry = createCardRegistry();
function put(state, id, cardId, zone = 'battlefield', playerId = 'p2', extra = {}) {
  const def = registry.get(cardId);
  assert.ok(def, cardId);
  addObject(state, { ...gameObjectDataOf(def), id, instanceId: `i-${id}`, cardId,
    controllerId: playerId, ownerId: playerId, zone, isToken: cardId.startsWith('token_'),
    types: def.types ?? [], subtypes: def.subtypes ?? [], keywords: def.keywords ?? [], spell: def.spell });
  if (zone === 'battlefield') state.objects.set(id, Object.freeze({ ...state.objects.get(id), summoningSickness: false, ...extra }));
}
function scene(source = 'temur-banner', lands = ['basic-mountain', 'basic-mountain']) {
  const state = createGameState({ seed: 170924, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', 'p2');
  state.turn.activePlayerId = 'p2';
  state.turn.priorityPlayerId = 'p2';
  state.turn.number = 19;
  state.pendingMulligans = [];
  put(state, 'source', source);
  lands.forEach((land, i) => put(state, `land${i}`, land));
  return state;
}
function decision(state) {
  const bot = createHeuristicBot({ seed: 5 });
  const cmd = bot.chooseCommand(playerView(state, 'p2'));
  const scores = bot.trace().at(-1).options.filter((o) => o.cmd.startsWith('activate_ability(source#0'));
  return { cmd, scores: scores.map((o) => o.score) };
}
function noActivation(state) {
  const { cmd, scores } = decision(state);
  assert.equal(cmd.type, 'pass_priority', JSON.stringify(cmd));
  assert.ok(scores.length > 0 && scores.every((s) => s < 0), `wyniki many: ${scores}`);
}

test('L/1: scena z eksportu — Banner, dwa Mountain, Tail Slash bez własnego stwora', () => {
  const s = scene();
  put(s, 'enemy', 'ethersworn-shieldmage', 'battlefield', 'p1', { tapped: true });
  put(s, 'slash', 'tail-slash', 'hand');
  put(s, 'rush', 'rush-of-battle', 'hand');
  noActivation(s);
});

for (const source of ['temur-banner', 'token_eldrazi_scion', 'dragonbroods-relic']) {
  test(`L/2: ${source}: pierwszy cel jest, drugi wymagany nie istnieje`, () => {
    const s = scene(source);
    put(s, 'ally', 'hill-giant');
    put(s, 'slash', 'tail-slash', 'hand');
    noActivation(s);
  });
}

test('L/3: Relic nie tapuje stwora dla niewartego rzutu combat tricka w main1', () => {
  const s = scene('dragonbroods-relic', ['basic-plains']);
  put(s, 'ally', 'hill-giant', 'battlefield', 'p2', { keywords: ['vigilance'] });
  put(s, 'trick', 'artful-maneuver', 'hand');
  noActivation(s);
});

test('L/3a: Scion poświęcony na manę nie może być celem własnego Tail Slash', () => {
  const s = scene('token_eldrazi_scion');
  put(s, 'enemy', 'ethersworn-shieldmage', 'battlefield', 'p1', { toughness: 1 });
  put(s, 'slash', 'tail-slash', 'hand');
  noActivation(s);
});

for (const source of ['token_eldrazi_scion', 'dragonbroods-relic']) {
  test(`L/4: ${source} finansuje legalny Tail Slash z dwoma celami`, () => {
    const s = scene(source);
    // Vigilance: tapnięcie nie kosztuje ataku; nie zmieniamy ceny PMSSB-32.
    put(s, 'ally', 'hill-giant', 'battlefield', 'p2', { keywords: ['vigilance'] });
    put(s, 'enemy', 'ethersworn-shieldmage', 'battlefield', 'p1');
    put(s, 'slash', 'tail-slash', 'hand');
    const first = decision(s);
    assert.equal(first.cmd.type, 'activate_ability', JSON.stringify(first));
    assert.equal(first.cmd.objectId, 'source');
    assert.ok(first.scores.some((score) => score > 0));
    assert.equal(execute(s, first.cmd).ok, true);
    const next = decision(s).cmd;
    assert.equal(next.type, 'cast_spell', JSON.stringify(next));
    assert.equal(next.objectId, 'slash');
    assert.deepEqual(next.targets, ['ally', 'enemy']);
    assert.equal(execute(s, next).ok, true);
    for (const playerId of ['p2', 'p1']) {
      const pass = playerView(s, playerId).legalCommands.find((c) => c.type === 'pass_priority');
      assert.ok(pass);
      assert.equal(execute(s, pass).ok, true);
    }
    assert.ok([...s.objects.values()].some((o) => o.cardId === 'ethersworn-shieldmage'
      && o.ownerId === 'p1' && o.zone === 'graveyard'), 'Tail Slash zabija cel');
  });
}

test('L/5: legalny Tail Slash z Bannerem jest rzucany bez oddzielnej aktywacji', () => {
  const s = scene();
  put(s, 'ally', 'hill-giant');
  put(s, 'enemy', 'ethersworn-shieldmage', 'battlefield', 'p1');
  put(s, 'slash', 'tail-slash', 'hand');
  const { cmd } = decision(s);
  assert.equal(cmd.type, 'cast_spell', JSON.stringify(cmd));
  assert.deepEqual(cmd.targets, ['ally', 'enemy']);
  assert.equal(execute(s, cmd).ok, true);
});

test('L/6: weto drenażu biblioteki nie jest dodatnim fallbackiem odblokowania', () => {
  const s = scene('token_eldrazi_scion', Array(4).fill('basic-swamp'));
  put(s, 'spell', 'urborg-uprising', 'hand');
  for (let i = 0; i < 8; i += 1) put(s, `lib${i}`, 'basic-swamp', 'library');
  noActivation(s);
});

test('L/6a: opcjonalny drugi cel może być pusty, jeśli rzut jest wart sfinansowania', () => {
  const s = scene('dragonbroods-relic', Array(4).fill('basic-swamp'));
  put(s, 'ally', 'hill-giant', 'battlefield', 'p2', { keywords: ['vigilance'] });
  put(s, 'spell', 'urborg-uprising', 'hand');
  put(s, 'dead', 'hill-giant', 'graveyard');
  for (let i = 0; i < 20; i += 1) put(s, `lib${i}`, 'basic-swamp', 'library');
  const { cmd } = decision(s);
  assert.equal(cmd.type, 'activate_ability', JSON.stringify(cmd));
  assert.equal(cmd.objectId, 'source');
  assert.equal(execute(s, cmd).ok, true);
  const next = decision(s).cmd;
  assert.equal(next.type, 'cast_spell', JSON.stringify(next));
  assert.equal(next.objectId, 'spell');
  assert.equal(next.targets[0], 'dead');
  assert.equal(next.targets[1], null);
  assert.equal(execute(s, next).ok, true);
});

test('L/7: bez kickera Jilt nie wymaga drugiego celu', () => {
  const s = scene('token_eldrazi_scion', ['basic-island']);
  put(s, 'enemy', 'hill-giant', 'battlefield', 'p1');
  put(s, 'spell', 'jilt', 'hand');
  const { cmd } = decision(s);
  assert.equal(cmd.type, 'activate_ability', JSON.stringify(cmd));
  assert.equal(cmd.objectId, 'source');
  assert.equal(execute(s, cmd).ok, true);
  const next = decision(s).cmd;
  assert.equal(next.type, 'cast_spell', JSON.stringify(next));
  assert.equal(next.objectId, 'spell');
  assert.deepEqual(next.targets, ['enemy']);
  assert.equal(execute(s, next).ok, true);
});
