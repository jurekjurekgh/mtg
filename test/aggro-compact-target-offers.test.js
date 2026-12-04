// Powtórka audytu PR #193 (2026-12-04): PlayerView publikuje dla trybów
// one-or-both jedno ZIARNO z `targetChoice` zamiast pełnego iloczynu celów.
// #193 dostosował random- i heuristic-bota, ale nie aggro-bota (bot
// referencyjny B0): ten wybierał „najsilniejszego wroga” tylko spośród
// celów ziarna, więc Pinecone Strike trafiało pierwszego kandydata.
// Kryterium: decyzja na widoku kompaktowym = decyzja na pełnej ofercie, przy
// czym aggro buduje jeden wybór na ziarno (bez iloczynu ról, 2026-12-04).
import test from 'node:test';
import assert from 'node:assert/strict';
import {game, put, addMana, playerView, run} from './helpers/pmssb58.js';
import {legalSpellCasts} from '../src/engine/spells.js';
import {createAggroBot} from '../src/controllers/aggro-bot.js';

function scene(enemies) {
  const s = game({step: 'main', active: 'p1'});
  put(s, 'pine', 'pinecone-strike', 'p1', 'hand');
  for (const [id, cid, patch] of enemies) put(s, id, cid, 'p2', 'battlefield', patch ?? {});
  addMana(s, 'p1', 2, {colors: ['R']});
  return s;
}
function fullView(s) {
  const v = playerView(s, 'p1');
  const full = legalSpellCasts(s, 'p1').filter((c) => c.objectId === 'pine')
    .map((c) => ({type: 'cast_spell', playerId: 'p1', ...c}));
  const first = v.legalCommands.find((c) => c.targetChoice);
  return {...v, legalCommands: v.legalCommands.flatMap((c) => (c.targetChoice ? (c === first ? full : []) : [c]))};
}

test('aggro: wybór celu z ziarna targetChoice jak z pełnej oferty (najsilniejszy wróg)', () => {
  const scenes = [
    [['weak', 'fugitive-wizard'], ['big', 'goblin-piker']],
    [['big', 'goblin-piker'], ['weak', 'fugitive-wizard']],
    [['r0', 'token_robot', {isToken: true}], ['weak', 'fugitive-wizard'], ['big', 'goblin-piker']],
  ];
  for (const enemies of scenes) {
    const s = scene(enemies);
    const v = playerView(s, 'p1');
    assert.ok(v.legalCommands.some((c) => c.targetChoice), 'widok jest kompaktowy');
    const actual = createAggroBot().chooseCommand(v);
    const expected = createAggroBot().chooseCommand(fullView(s));
    assert.deepEqual(actual, expected, JSON.stringify(enemies));
    assert.ok(!('targetChoice' in actual), 'kontroler wysyła intencję, nie deskryptor');
    run(s, actual);
  }
});
