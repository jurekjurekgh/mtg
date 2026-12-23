/**
 * F9 (audyt PR #199; pre-existing): Cemetery Recruitment („If it's a Zombie
 * card, draw a card") z changelingiem w grobie. Changeling jest każdym typem
 * stwora w każdej strefie (CR 702.73a); silnik dobiera kartę, a bot czytał sam
 * `subtypes` i liczył dobór jako 0. Pomiar PRZED (premia za `drawIfSubtypes`):
 * Zombie +6, changeling 0.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();
const CZAR = 'cemetery-recruitment';

function pomiar(patchCelu, { zDoborem = true } = {}) {
  const cel = { ...REG.get('barkform-harvester'), ...patchCelu };
  const wzor = REG.get(CZAR);
  const czar = zDoborem ? wzor : {
    ...wzor, spell: { ...wzor.spell, effects: wzor.spell.effects.map(({ drawIfSubtypes, ...reszta }) => reszta) },
  };
  const registry = { ...REG, get: (id) => ({ [cel.id]: cel, [CZAR]: czar })[id] ?? REG.get(id) };
  const s = createGameState({ seed: 11, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  const put = (id, d, zone) => addObject(s, {
    id, instanceId: `i-${id}`, cardId: d.id, controllerId: 'p1', ownerId: 'p1', zone,
    ...gameObjectDataOf(d), types: d.types, subtypes: d.subtypes, keywords: d.keywords,
  });
  put('cr', czar, 'hand');
  put('cel', cel, 'graveyard');
  for (let i = 0; i < 6; i += 1) put(`l${i}`, REG.get('basic-swamp'), 'battlefield');
  for (let i = 0; i < 20; i += 1) put(`b${i}`, REG.get('hill-giant'), 'library');

  const bot = createHeuristicBot({ seed: 6, randomness: 0, lookahead: 0, registry });
  bot.chooseCommand(playerView(s, 'p1'));
  const score = bot.trace().at(-1).options.find((o) => o.cmd === 'cast_spell(cr->cel)')?.score;
  assert.ok(Number.isFinite(score), 'oferta czaru z celem w grobie');

  const rzut = playerView(s, 'p1').legalCommands.find((c) => c.type === 'cast_spell' && c.objectId === 'cr');
  assert.ok(execute(s, rzut).ok);
  for (let i = 0; i < 8 && s.zones.stack.length > 0; i += 1) {
    execute(s, { type: 'pass_priority', playerId: s.turn.priorityPlayerId });
  }
  assert.equal(s.zones.stack.length, 0, 'czar rozstrzygnięty');
  return { score, dobrane: 20 - s.zones.library.length };
}

const ZOMBIE = { subtypes: ['Zombie'], keywords: [] };
const ZWYKLY = { keywords: [] };
const premia = (patch) => pomiar(patch).score - pomiar(patch, { zDoborem: false }).score;

test('F9 przesłanka: silnik dobiera kartę za Zombie i za changelinga, za zwykłego stwora nie', () => {
  assert.deepEqual([ZOMBIE, {}, ZWYKLY].map((p) => pomiar(p).dobrane), [1, 1, 0]);
});

test('F9: bot liczy dobór tak samo za changelinga jak za Zombie', () => {
  assert.ok(premia(ZOMBIE) > 0, 'kontrola: premia doboru istnieje');
  assert.equal(premia({}), premia(ZOMBIE));
});

test('F9 (anty-over-fix): stwór bez podtypu i bez changelinga nie dostaje premii', () => {
  assert.equal(premia(ZWYKLY), 0);
});
