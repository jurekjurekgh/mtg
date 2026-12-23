// F7a (audyt PR #199): noty rzutu permanentu przeliczone o +0,9 × liczba pipów karty —
// bot nie dolicza już pipów drugi raz do mana value (CR 202.3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf, createCardDeck } from '../src/cards/materialize.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();
function setup(mana, setupFn) {
  const s = createGameState({ seed: 42, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main', 'p1');
  s.turn.activePlayerId = 'p1';
  s.turn.priorityPlayerId = 'p1';
  addMana(s, 'p1', mana ?? 14);
  for (let i = 0; i < 30; i++) addObject(s, { id: 'lb' + i, instanceId: 'i-lb' + i, cardId: 'x', controllerId: 'p1', zone: 'library', kind: 'sorcery', power: 0, toughness: 0, manaCost: 2, abilities: [], keywords: [], subtypes: [], types: ['Sorcery'], colors: [], cardName: 'lb' });
  if (setupFn) setupFn(s);
  return s;
}
function land(s, id, cardId) {
  const [{ objectId, ...data }] = createCardDeck({ cardIds: [cardId], ownerId: 'p1', registry: REG });
  addObject(s, { ...data, id, instanceId: 'i-' + id, controllerId: 'p1', zone: 'battlefield' });
}

function foe(s) {
  addObject(s, { id: 'f1', instanceId: 'i-f1', cardId: 'x', controllerId: 'p2', ownerId: 'p2', zone: 'battlefield', kind: 'creature', power: 2, toughness: 2, manaCost: 2, abilities: [], keywords: [], subtypes: [], types: ['Creature'], colors: [], cardName: 'f' });
}
function score(cardId, cmd, mana, setupFn) {
  const s = setup(mana, setupFn);
  const d = REG.get(cardId);
  addObject(s, { id: 'c1', instanceId: 'i-c1', cardId, controllerId: 'p1', ownerId: 'p1', zone: 'hand', ...gameObjectDataOf(d) });
  const b = createHeuristicBot({ seed: 9 });
  b.chooseCommand(playerView(s, 'p1'));
  return b.trace().at(-1).options.filter((o) => o.cmd.startsWith(cmd + '(c1')).map((o) => o.score.toFixed(2));
}

// PMSSB-12 Wave-A (F-P): pay-net = max(0, like x (benefit-payMana))!
test('PMSSB12-A: spellbombs FIRE +2.25 color-gated (67.95/64.35)', () => {
  assert.deepEqual(score('panic-spellbomb', 'cast_permanent', 14, (s) => { land(s, 'm1', 'basic-mountain'); foe(s); }), ['67.95']);
  assert.deepEqual(score('horizon-spellbomb', 'cast_permanent', 14, (s) => { land(s, 'g1', 'basic-forest'); foe(s); }), ['67.95']);
  assert.deepEqual(score('panic-spellbomb', 'cast_permanent', 14, (s) => { land(s, 'm1', 'basic-mountain'); }), ['64.35']);
  assert.deepEqual(score('horizon-spellbomb', 'cast_permanent', 14, (s) => { land(s, 'g1', 'basic-forest'); }), ['64.35']);
});
test('PMSSB12-A: spellbomb color-gate CLOSED (wrong-color/no-land SAME)', () => {
  assert.deepEqual(score('panic-spellbomb', 'cast_permanent', 14, (s) => { land(s, 'g1', 'basic-forest'); foe(s); }), ['65.70']);
  assert.deepEqual(score('horizon-spellbomb', 'cast_permanent', 14, (s) => { land(s, 'm1', 'basic-mountain'); foe(s); }), ['65.70']);
});
test('PMSSB12-A: descendant FIRES +0.45-blocked / +0.9-open', () => {
  assert.deepEqual(score('descendant-of-storms', 'cast_permanent', 14, (s) => { land(s, 'w1', 'basic-plains'); foe(s); }), ['70.65']);
  assert.deepEqual(score('descendant-of-storms', 'cast_permanent', 14, (s) => { land(s, 'w1', 'basic-plains'); }), ['67.50']);
});
// K (2026-10-29, zgłoszenie właściciela): ląd z ETB „zapłać {N} albo poświęć"
// przy NIEDOSTĘPNEJ manie nie może być zagrany — poprzednio kara −12 siedziała
// w klamrze delty lądu (±14/25), więc wynik 76 (90 − 14) wygrywał z passem
// i bot zagrywał Rupture Spire, żeby natychmiast ją poświęcić. Teraz gałąź
// `play_land` zwraca karę POZA klamrą (`landEtbUpkeepUnplayablePenalty` 20).
// Uwaga: `mana` to pula; przy 0 w puli i choć jednym NIETAPNIĘTYM lądzie
// (albo źródle many) koszt jest opłacalny — `ownOpenMana` (L41).
test('PMSSB12-A: spire pay-or-sac (84-pay / −20-sac / 81-sonda)', () => {
  assert.deepEqual(score('rupture-spire', 'play_land', 14), ['84.00']);
  assert.deepEqual(score('rupture-spire', 'play_land', 0), ['-20.00']);
  assert.deepEqual(score('rupture-spire', 'play_land', 14, (s) => { land(s, 'm1', 'basic-mountain'); land(s, 'w1', 'basic-plains'); foe(s); }), ['81.00']);
});
test('PMSSB12-A: forebear grave-SKIP SAME (71.10)', () => {
  assert.deepEqual(score('furious-forebear', 'cast_permanent', 14, (s) => { land(s, 'w1', 'basic-plains'); foe(s); }), ['71.10']);
});
