/**
 * F7c (audyt PR #199; pre-existing od PMSSB-35): `plot_card` liczył cenę jako
 * `plot.cost + plot.colors.length`, a `plot.cost` to już PEŁNA kwota (Tumbleweed
 * Rising: Plot {2}{G} = `{ cost: 3, colors: ['G'] }`). Druga strona porównania
 * („czy plot oszczędza manę?") miała tę samą wadę i nie znała obniżek kosztu.
 *
 * Pomiar PRZED (4 Lasy, ten sam czar): plot `{2, []}` i `{2, ['G']}` — silnik
 * tapuje po 2 lądy, bot dawał 48 i 17 (kara za „plot, który nic nie oszczędza").
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { DEFAULT_HEURISTIC_PARAMS as P } from '../src/controllers/heuristic-params.js';

const REG = createCardRegistry();

function stan(karta, lad, ile, plot) {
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
  put('h', karta, 'hand');
  if (plot) s.objects.set('h', Object.freeze({ ...s.objects.get('h'), plot }));
  for (let i = 0; i < ile; i += 1) put(`l${i}`, lad, 'battlefield');
  return s;
}

function score(s) {
  const bot = createHeuristicBot({ seed: 6, randomness: 0, lookahead: 0, registry: REG });
  bot.chooseCommand(playerView(s, 'p1'));
  const rows = (bot.trace().at(-1)?.options ?? []).filter((o) => String(o.cmd).startsWith('plot_card'));
  assert.equal(rows.length, 1, 'jedna oferta plotu');
  return rows[0].score;
}

function lądy(s) {
  const cmd = playerView(s, 'p1').legalCommands.find((c) => c.type === 'plot_card' && c.objectId === 'h');
  assert.ok(cmd, 'oferta plotu');
  assert.ok(execute(s, cmd).ok);
  return [...s.objects.values()].filter((o) => o.kind === 'land' && o.tapped).length;
}

const tumbleweed = (plot) => stan('tumbleweed-rising', 'basic-forest', 4, plot);

test('F7c: kolor w koszcie plotu nie zmienia ceny — silnik bierze 2 lądy w obu wariantach', () => {
  const bezbarwny = { cost: 2, colors: [] };
  const zielony = { cost: 2, colors: ['G'] };
  assert.deepEqual([lądy(tumbleweed(bezbarwny)), lądy(tumbleweed(zielony))], [2, 2], 'przesłanka silnika');
  assert.equal(score(tumbleweed(zielony)), score(tumbleweed(bezbarwny)));
});

test('F7c: „plot nie oszczędza many” porównuje pełne kwoty — próg na MV karty ({1}{G} = 2)', () => {
  const [tani, rowny, drogi] = [1, 2, 3].map((cost) => score(tumbleweed({ cost, colors: ['G'] })));
  assert.ok(Math.abs((tani - rowny) - (P.creatureManaCostWeight + P.plotRedundantPenalty)) < 1e-9,
    `plot za 1 oszczędza manę wobec rzutu za 2, plot za 2 już nie: ${tani} vs ${rowny}`);
  assert.ok(Math.abs((rowny - drogi) - P.creatureManaCostWeight) < 1e-9, `dalej tylko cena many: ${rowny} vs ${drogi}`);
});

test('F7c: Sheriff of Safe Passage ({2}{W}, Plot {1}{W}) — plot oszczędza manę, bez kary redundancji', () => {
  const s = () => stan('sheriff-of-safe-passage', 'basic-plains', 4);
  assert.equal(lądy(s()), 2, 'przesłanka: plot kosztuje 2');
  assert.equal(score(s()), 55 - P.creatureManaCostWeight * 2 - P.plotDelayPenalty);
});
