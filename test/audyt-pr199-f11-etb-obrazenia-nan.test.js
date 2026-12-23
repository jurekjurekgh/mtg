/**
 * F11 (kontynuacja audytu PR #199; pre-existing): premia ETB „deals damage to
 * target creature" przy rzucie permanentu.
 *
 *  A. Kwota dynamiczna (`amount: 'artifacts_you_control'`) mnożona jak liczba
 *     dawała NaN. Pomiar PRZED: Reclusive Artificer i Warmaker Gunship przy
 *     stworze przeciwnika — nota NaN, bot wybiera `pass_priority`; bez stwora
 *     67,5009 / 69,3063 i rzut. Karta była więc martwa dokładnie wtedy, gdy ma
 *     co robić.
 *  B. Cudzy ARTEFAKT uchodził za cel „target creature" (`foes.length > 0`).
 *     Pomiar PRZED: Forge Devil przy własnej 0/1 i cudzym artefakcie = +0,9009,
 *     rzut — ping zabija własne ciało i zabiera życie (zgłoszenie G właściciela).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, createGameState, playerView } from '../src/engine/game-state.js';
import { addMana } from '../src/engine/resources.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();

function decyzja(karta, { mana = 8, moje = [], wroga = [], biblioteka = 20 } = {}) {
  const s = createGameState({ seed: 7, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main1', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  const put = (id, cardId, zone, kto, patch = {}) => {
    const def = REG.get(cardId);
    assert.ok(def, `${cardId} w rejestrze`);
    addObject(s, {
      id, instanceId: `i-${id}`, cardId, controllerId: kto, ownerId: kto, zone,
      ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords,
    });
    s.objects.set(id, Object.freeze({ ...s.objects.get(id), ...patch }));
  };
  put('h', karta, 'hand', 'p1');
  moje.forEach(([c, patch], i) => put(`m${i}`, c, 'battlefield', 'p1', patch));
  wroga.forEach(([c, patch], i) => put(`w${i}`, c, 'battlefield', 'p2', patch));
  for (let i = 0; i < biblioteka; i += 1) put(`b${i}`, 'hill-giant', 'library', 'p1');
  addMana(s, 'p1', mana);
  const bot = createHeuristicBot({ seed: 5, randomness: 0, lookahead: 0, registry: REG });
  const cmd = bot.chooseCommand(playerView(s, 'p1'));
  const opcje = bot.trace().at(-1)?.options ?? [];
  return { cmd, opcje, rzut: opcje.find((o) => o.cmd === 'cast_permanent(h)')?.score };
}

const WROG = ['hill-giant'];
const ARTEFAKT = ['panic-spellbomb'];
const bliskie = (a, b, opis) => assert.ok(Math.abs(a - b) < 1e-6, `${opis}: ${a} vs ${b}`);

test('F11/A: karty z kwotą z artefaktów mają liczbową notę i są rzucane przy stworze wroga', () => {
  for (const karta of ['reclusive-artificer', 'warmaker-gunship']) {
    const { cmd, rzut } = decyzja(karta, { wroga: [WROG] });
    assert.ok(Number.isFinite(rzut), `${karta}: nota liczbowa, jest ${rzut}`);
    assert.equal(cmd.type, 'cast_permanent', `${karta}: bot rzuca zamiast pasować`);
  }
});

test('F11/A: premia rośnie z liczbą WŁASNYCH artefaktów; wchodzący artefakt liczy sam siebie', () => {
  const nota = (karta, ile, extra = []) =>
    decyzja(karta, { wroga: [WROG, ...extra], moje: Array(ile).fill(ARTEFAKT) }).rzut;
  // 3 punkty za obrażenie × waga rodziny `cast_permanent` 0,9 = 2,7.
  bliskie(nota('reclusive-artificer', 2) - nota('reclusive-artificer', 0), 5.4, 'dwa artefakty');
  bliskie(nota('warmaker-gunship', 2) - nota('warmaker-gunship', 0), 5.4, 'dwa artefakty');
  bliskie(nota('reclusive-artificer', 0, [ARTEFAKT]), nota('reclusive-artificer', 0), 'cudzy artefakt nie liczy');
  // Gunship przy zerze innych artefaktów zadaje 1 (sam jest artefaktem), Artificer 0.
  const premia = (karta) => decyzja(karta, { wroga: [WROG] }).rzut - decyzja(karta, { wroga: [] }).rzut;
  bliskie(premia('warmaker-gunship') - premia('reclusive-artificer'), 2.7, 'jedno obrażenie Gunshipa');
});

test('F11/B: cudzy artefakt nie jest celem „target creature” — Forge Devil zostaje na ręce', () => {
  for (const [p, t] of [[1, 1], [0, 1]]) {
    const wlasne = [['hill-giant', { power: p, toughness: t }]];
    const bez = decyzja('forge-devil', { mana: 1, moje: wlasne });
    const zArtefaktem = decyzja('forge-devil', { mana: 1, moje: wlasne, wroga: [ARTEFAKT] });
    assert.equal(zArtefaktem.cmd.type, 'pass_priority', `własna ${p}/${t}: ping zabija własne ciało`);
    bliskie(zArtefaktem.rzut, bez.rzut, 'cudzy artefakt nie zmienia wyceny pingu');
  }
  // Anty-over-fix: prawdziwy cel wroga nadal otwiera premię.
  assert.equal(decyzja('forge-devil', { mana: 1, wroga: [['hill-giant', { power: 1, toughness: 1 }]] }).cmd.type,
    'cast_permanent', 'stwór wroga jest celem');
});

test('F11/B: wrogi stwór z hexproof albo ochroną nie otwiera premii ETB', () => {
  const nota = (patch) => decyzja('bone-shredder', { wroga: [['hill-giant', patch]] }).rzut;
  const zwykly = nota({});
  assert.ok(zwykly - nota({ keywords: ['hexproof'] }) > 10, 'hexproof: brak legalnego celu, brak premii za niszczenie');
});

test('F11 strażnik klasy: żadna karta katalogu nie dostaje noty NaN', () => {
  // NaN przegrywa każde porównanie, więc karta staje się niegrywalna bez
  // śladu błędu. Scena ma stwora i artefakt po obu stronach — bramki celów
  // ETB są otwarte. `concede` ma w śladzie −Infinity i jest poza pytaniem.
  const zle = [];
  let policzone = 0;
  for (const def of REG.all()) {
    if (def.support?.status !== 'supported' || (def.types ?? []).includes('Land')) continue;
    const { opcje } = decyzja(def.id, { mana: 20, moje: [WROG, ARTEFAKT], wroga: [WROG, ARTEFAKT], biblioteka: 12 });
    policzone += 1;
    for (const o of opcje) if (Number.isNaN(o.score)) zle.push(`${def.id}: ${o.cmd}`);
  }
  assert.ok(policzone > 500, `skan objął katalog (${policzone})`);
  assert.deepEqual(zle, []);
});
