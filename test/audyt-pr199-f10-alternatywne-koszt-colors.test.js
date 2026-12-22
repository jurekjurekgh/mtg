/**
 * F10 (audyt PR #199; pre-existing): `suspend.cost`, `warp.cost`, `kicker.cost`
 * i `offspring.cost` niosą PEŁNĄ kwotę, a `colors` mówi tylko, jakiego koloru
 * są te jednostki. Bot dodawał liczbę kolorów do kwoty (L105: „pipy wchodzą
 * W RAMACH kwoty, nigdy obok"), więc kolorowy wariant wyglądał na droższy o
 * manę, której silnik nie pobiera.
 *
 * Pomiar PRZED: suspend {1}/{R} = −15 / −16 (silnik 1 ląd w obu), warp
 * {3}/{2}{W} = −28 / −29 (3 lądy w obu), kicker {1}/{W} = 64,80 / 63,90
 * (4 lądy w obu).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();

/** Para: ta sama karta z dopłatą bezbarwną i kolorową o tej samej kwocie. */
function pomiar({ karta, pole, koszt, colors, lad, ile, typ, wariant = () => true }) {
  const def = { ...REG.get(karta), [pole]: { ...REG.get(karta)[pole], cost: koszt, colors } };
  const registry = { ...REG, get: (id) => (id === karta ? def : REG.get(id)) };
  const s = createGameState({ seed: 11, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  const put = (id, d, zone) => addObject(s, {
    id, instanceId: `i-${id}`, cardId: d.id, controllerId: 'p1', ownerId: 'p1', zone,
    ...gameObjectDataOf(d), types: d.types, subtypes: d.subtypes, keywords: d.keywords,
  });
  put('h', def, 'hand');
  for (let i = 0; i < ile; i += 1) put(`l${i}`, REG.get(lad), 'battlefield');
  const view = playerView(s, 'p1');
  const oferty = view.legalCommands.filter((c) => c.type === typ && c.objectId === 'h' && wariant(c));
  assert.equal(oferty.length, 1, `${karta}: dokładnie jedna badana oferta ${typ}`);
  const bot = createHeuristicBot({ seed: 6, randomness: 0, lookahead: 0, registry });
  bot.chooseCommand({ ...view, legalCommands: oferty });
  const score = bot.trace().at(-1).options[0].score;
  const r = execute(s, oferty[0]);
  assert.ok(r.ok, JSON.stringify(r.events));
  return { score, lądy: [...s.objects.values()].filter((o) => o.kind === 'land' && o.tapped).length };
}

function para(opis, scena, kolor, lądy) {
  const bezbarwny = pomiar({ ...scena, colors: [] });
  const kolorowy = pomiar({ ...scena, colors: [kolor] });
  assert.deepEqual([bezbarwny.lądy, kolorowy.lądy], [lądy, lądy], `${opis}: przesłanka silnika`);
  // Próg 0,01: dla kickera zostaje mikro-epsilon rozstrzygania remisów (0,001).
  assert.ok(Math.abs(bezbarwny.score - kolorowy.score) < 0.01,
    `${opis}: ten sam koszt = ta sama nota (${bezbarwny.score} vs ${kolorowy.score})`);
}

test('F10: suspend {R} kosztuje jedną manę, nie dwie (Keldon Halberdier)', () => {
  para('suspend', { karta: 'keldon-halberdier', pole: 'suspend', koszt: 1, lad: 'basic-mountain', ile: 1, typ: 'suspend_card' }, 'R', 1);
});

test('F10: warp {2}{W} kosztuje trzy many, nie cztery (Weftblade Enhancer)', () => {
  para('warp', { karta: 'weftblade-enhancer', pole: 'warp', koszt: 3, lad: 'basic-plains', ile: 3, typ: 'warp_card' }, 'W', 3);
});

test('F10: kicker {W} kosztuje jedną manę, nie dwie (Kor Sanctifiers)', () => {
  para('kicker', {
    karta: 'kor-sanctifiers', pole: 'kicker', koszt: 1, lad: 'basic-plains', ile: 4,
    typ: 'cast_permanent', wariant: (c) => c.kicked === true,
  }, 'W', 4);
});

test('F10: offspring z kolorem kosztuje swoją kwotę (Rust-Shield Rampager)', () => {
  // W katalogu offspring jest dziś bezbarwny — pin trzyma wzór na przyszłe karty.
  para('offspring', {
    karta: 'rust-shield-rampager', pole: 'offspring', koszt: 2, lad: 'basic-forest', ile: 6,
    typ: 'cast_permanent', wariant: (c) => c.offspring === true,
  }, 'G', 6);
});

test('F10 kontrola: droższa dopłata nadal obniża notę (wymiar kosztu żyje)', () => {
  const scena = { karta: 'keldon-halberdier', pole: 'suspend', colors: ['R'], lad: 'basic-mountain', ile: 2, typ: 'suspend_card' };
  assert.ok(pomiar({ ...scena, koszt: 1 }).score > pomiar({ ...scena, koszt: 2 }).score);
});
