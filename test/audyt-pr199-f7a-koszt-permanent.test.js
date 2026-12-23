/**
 * F7a (audyt PR #199; pre-existing od PMSSB-60): wycena `cast_permanent`
 * liczyła cenę karty jako `max(0, MV − obniżka) + pipy`. `manaCost` to MANA
 * VALUE, więc pipy kolorowe już w nim siedzą (CR 202.3), a obniżka tnie
 * wyłącznie część generyczną (CR 601.2f; ruling WotC 2020-01-24 do Brine
 * Giant: „reduces only the generic mana … The colored mana must still be
 * paid”). Skutek: pipy liczone podwójnie i podłoga o krok za daleko.
 *
 * Pomiar PRZED, Brine Giant {6}{U}: silnik tapuje 7/4/1/1 lądów przy 0/3/6/7
 * enchantmentach, a bot dawał 70,2072 / 72,9072 / 75,6072 / 76,5072 —
 * siódmy enchantment „oszczędzał” manę, której silnik nie pobiera.
 *
 * Fix: jedna funkcja kosztu z silnikiem (`reduceGenericCost`, L41/L48).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();

function stan(karta, lad, ileLadow, wsparcie = []) {
  const s = createGameState({ seed: 11, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  const put = (id, cardId, zone) => {
    const def = REG.get(cardId);
    addObject(s, {
      id, instanceId: `i-${id}`, cardId, controllerId: 'p1', ownerId: 'p1', zone,
      ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords,
    });
  };
  put('hcard', karta, 'hand');
  for (let i = 0; i < ileLadow; i += 1) put(`l${i}`, lad, 'battlefield');
  wsparcie.forEach((cardId, i) => put(`w${i}`, cardId, 'battlefield'));
  return s;
}

function scoreRzutu(s) {
  const bot = createHeuristicBot({ seed: 6, randomness: 0, lookahead: 0, registry: REG });
  bot.chooseCommand(playerView(s, 'p1'));
  const rows = (bot.trace().at(-1)?.options ?? []).filter((o) => String(o.cmd).startsWith('cast_permanent(hcard'));
  assert.equal(rows.length, 1, 'dokładnie jedna oferta rzutu badanej karty');
  return rows[0].score;
}

function lądyZaRzut(s) {
  const cmd = playerView(s, 'p1').legalCommands.find((c) => c.type === 'cast_permanent' && c.objectId === 'hcard');
  assert.ok(cmd, 'oferta rzutu');
  const r = execute(s, cmd);
  assert.ok(r.ok, JSON.stringify(r.events));
  return [...s.objects.values()].filter((o) => o.kind === 'land' && o.tapped).length;
}

const ench = (n) => stan('brine-giant', 'basic-island', 8, Array(n).fill('angelic-benediction'));

test('F7a przesłanka: silnik pobiera za Brine Giant 7/4/1/1 many przy 0/3/6/7 enchantmentach', () => {
  assert.deepEqual([0, 3, 6, 7].map((n) => lądyZaRzut(ench(n))), [7, 4, 1, 1]);
});

test('F7a: wycena Brine Giant rośnie z obniżką i zatrzymuje się na pipie {U}, jak w silniku', () => {
  const [s0, s3, s6, s7] = [0, 3, 6, 7].map((n) => scoreRzutu(ench(n)));
  assert.ok(s0 < s3 && s3 < s6, `tańszy rzut = wyższa wycena: ${s0} / ${s3} / ${s6}`);
  assert.ok(Math.abs(s7 - s6) < 1e-6, `7. enchantment nic nie obniża (zostaje {U}): ${s6} vs ${s7}`);
});

test('F7a: każda oszczędzona mana waży tyle samo — krok wyceny idzie za krokiem silnika', () => {
  const [s0, s3, s6] = [0, 3, 6].map((n) => scoreRzutu(ench(n)));
  assert.ok(Math.abs((s6 - s3) - (s3 - s0)) < 1e-6, `7→4 i 4→1 to po 3 many: ${s3 - s0} vs ${s6 - s3}`);
});
