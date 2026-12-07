// =============================================================================
// Zgłoszenie A (2026-12-05, właściciel) — Illusory Demon (ARB):
//   „Po jego wejściu na stół rzucenie jakogokolwiek czaru poświęca go.
//   Bot nie wie tego i gra bezsensownie. Rzuca Illusory Demon po czym w tej
//   samej turze rzuca jakiegoś innego summona i zabija tym demona. Powinien
//   po tym demonie nie rzucać już żadnych czarów aż on zginie, chyba że coś
//   większego od niego (mierzonego TMC). W tej turze bot powinien zagrać
//   odwrotnie — najpierw rzucić małego potwora za 1 manę, a dopiero na koniec
//   Illusionary Demon. I wstrzymać się z rzucaniem czarów do czasu aż demon
//   zginie albo będzie mógł rzucić coś większego."
//
// Reguły wyceny (fix u źródła, heuristic-bot.js — castSacrificeVeto /
// castSelfSacrificeOrderPenalty / sacrificeOnCastHost):
//   R1 (kolejność): rzut karty z triggerem „when you cast a spell →
//     sacrifice" jest karany o Σ wartości innych rzutów z ręki o TMC ≤ jej
//     TMC — demon wychodzi z ostatnich (pomiar PRZED: demon 71.71 przed
//     heraldem 63.90 → demon ginie na heraldzie).
//   R2 (wstrzymanie): przy demonie na polu rzut o TMC < TMC demona = NIGDY (równe = wymiana dozwolona, pin M200/R)
//     (pomiar PRZED: herald 50.40 > pass mimo dawnej kary 4+2P+T=15).
//     TMC > TMC demona = świadoma wymiana (hill-giant {3}{R} przy demonie
//     {1}{U}{B}) — dozwolona.
//   R3 (regresja): beneficjalne triggery „when you cast a spell"
//     (goblin-battle-jester: buff/debuff na rzucie czerwonym) NIE są
//     poświęceniem — dawna kara liczyła KAŻDY taki trigger jako własną
//     śmierć (fałszywa kara + podwójne liczenie z boardCastPayoffValue).
//
// Pomiar PRZED (sonda .arena/probe-demon*.mjs, realne lądy + execute):
//   sekwencja demon→herald (demon poświęcony), przy demonie herald 50.40
//   zamiast NIGDY, hill-giant rzucony tak jak teraz, piker przy jesterze
//   bez zmian (kara −19 fałszywa).
// CR: 603.4 (warunek/trigger przy zdarzeniu), 117.1a/117.3d (priorytet),
// 701.21a (sacrifice — przemieszczenie na cmentarz; tabela 701.x w
// test/cr-numery-701-tabela-straznik.test.js, CR 2026-11-06).
// =============================================================================

import { test } from 'node:test';
import { stan, decyzja } from '../tools/pmssb92-batch75-sonda.mjs';
import { execute, playerView } from '../src/engine/game-state.js';
import assert from 'node:assert/strict';

const lands = (n, karta = 'basic-swamp') => Array.from({ length: n }, () => ({ karta }));
const MANA_DEMONA = [
  ...lands(2, 'basic-swamp'),
  ...lands(1, 'basic-island'),
  ...lands(1, 'basic-plains'),
];
const opcja = (d, fragment) => d.opcje.find((o) => o.cmd.includes(fragment));

function passBoth(s) {
  for (let i = 0; i < 40 && s.zones.stack.length; i++) {
    for (const p of ['p1', 'p2']) {
      const v = playerView(s, p);
      const pass = v.legalCommands.find((c) => c.type === 'pass_priority');
      if (pass) execute(s, pass);
    }
  }
}

test('R1: najpierw tani stwór ({W}), demon ({1}{U}{B}) na końcu — demon przeżywa turę', () => {
  const s = stan({
    krok: 'main1',
    pole: [...MANA_DEMONA],
    reka: [{ id: 'dem', karta: 'illusory-demon' }, { id: 'her', karta: 'angels-herald' }],
  });
  const pierwszy = decyzja(s);
  assert.ok(opcja(pierwszy, 'her')?.score > opcja(pierwszy, 'dem')?.score,
    `herald (${opcja(pierwszy, 'her')?.score}) ma wyjść przed demonem (${opcja(pierwszy, 'dem')?.score})`);
  // pełna sekwencja: herald → demon → pass; demon na polu na końcu
  execute(s, pierwszy.cmd);
  passBoth(s);
  const drugi = decyzja(s);
  assert.match(drugi.cmd?.type ?? '', /cast/, 'po heraldzie bot rzuca demona');
  execute(s, drugi.cmd);
  passBoth(s);
  const trzeci = decyzja(s);
  assert.equal(trzeci.cmd?.type, 'pass_priority', 'po demonie bot pasuje');
  const pole = [...s.objects.values()].filter((o) => o.zone === 'battlefield').map((o) => o.cardId);
  assert.ok(pole.includes('illusory-demon') && pole.includes('angels-herald'),
    `demon i herald mają być na polu: ${pole.join(',')}`);
});

test('R2: demon na polu — tani czar (TMC < demon TMC) = NIGDY', () => {
  const s = stan({
    krok: 'main1',
    pole: [...MANA_DEMONA, { id: 'dem', karta: 'illusory-demon' }],
    reka: [{ id: 'her', karta: 'angels-herald' }],
  });
  const d = decyzja(s);
  assert.equal(d.cmd?.type, 'pass_priority', `bot ma wstrzymać się z heraldem przy demonie, a wybiera ${JSON.stringify(d.cmd)}`);
  assert.equal(opcja(d, 'her')?.score, Number.NEGATIVE_INFINITY, 'herald ma być vetowany (−∞)');
});

test('R2: demon na polu — „coś większego" (hill-giant {3}{R} > demon {1}{U}{B}) = wymiana dozwolona', () => {
  const s = stan({
    krok: 'main1',
    pole: [...lands(2, 'basic-swamp'), ...lands(1, 'basic-island'), ...lands(4, 'basic-mountain'),
      { id: 'dem', karta: 'illusory-demon' }],
    reka: [{ id: 'hg', karta: 'hill-giant' }],
  });
  const d = decyzja(s);
  assert.equal(d.cmd?.objectId, 'hg', `hill-giant (TMC 4 > 3) ma być rzucony, wybór: ${JSON.stringify(d.cmd)}`);
  assert.ok(opcja(d, 'hg')?.score > 0, 'rzut dozwolony — bez kary za własny trigger demona');
  execute(s, d.cmd);
  passBoth(s);
  const pole = [...s.objects.values()].filter((o) => o.zone === 'battlefield').map((o) => o.cardId);
  assert.ok(pole.includes('hill-giant') && !pole.includes('illusory-demon'),
    `wymiana: giant wszedł, demon poświęcony: ${pole.join(',')}`);
});

test('R3: beneficjalny trigger „when you cast a spell" (Goblin Battle Jester) nie karze rzutu', () => {
  const s = stan({
    krok: 'main1',
    pole: [...lands(3, 'basic-mountain'), { id: 'jes', karta: 'goblin-battle-jester' }],
    reka: [{ id: 'pk', karta: 'goblin-piker' }],
  });
  const d = decyzja(s);
  assert.equal(d.cmd?.objectId, 'pk', 'piker ma być rzucony normalnie przy jesterze');
  assert.ok(opcja(d, 'pk')?.score > 0, 'bez fałszywej kary za cudzy beneficjalny trigger');
});

test('R1b: przy 7 manach kreatura za 4 ({4}) wychodzi PRZED demonem ({1}{U}{B}) — demon ZAWSZE ostatni', () => {
  // Doprecyzowanie właściciela (2026-12-05, po naprawie R1): kara demon-last
  // obejmuje WSZYSTKIE inne legalne rzuty z ręki, nie tylko TMC ≤ demon TMC.
  // Pomiar PRZED rozszerzeniem: demon 71.7054 przed bladed-sentinel 66.6036
  // (sentinel {4} potem zabija demona). Mniejsze rzuty R2 vetuje póki demon
  // żyje, większe go zabijają — demon-first marnuje wartość w obu kierunkach.
  const s = stan({
    krok: 'main1',
    pole: [...lands(2, 'basic-swamp'), ...lands(2, 'basic-island'), ...lands(3, 'basic-plains')],
    reka: [{ id: 'dem', karta: 'illusory-demon' }, { id: 'w4', karta: 'bladed-sentinel' }],
  });
  const d = decyzja(s);
  assert.ok(opcja(d, 'w4')?.score > opcja(d, 'dem')?.score,
    `sentinel {4} (${opcja(d, 'w4')?.score}) ma wyjść przed demonem (${opcja(d, 'dem')?.score})`);
  execute(s, d.cmd);
  passBoth(s);
  const d2 = decyzja(s);
  assert.equal(d2.cmd?.objectId, 'dem', `po sentinelu demon na koniec: ${JSON.stringify(d2.cmd)}`);
  execute(s, d2.cmd);
  passBoth(s);
  const pole = [...s.objects.values()].filter((o) => o.zone === 'battlefield').map((o) => o.cardId);
  assert.ok(pole.includes('bladed-sentinel') && pole.includes('illusory-demon'),
    `oba na polu (demon przeżywa, bo poszedł ostatni): ${pole.join(',')}`);
});
