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
  // Doprecyzowanie właściciela (2026-12-05): kara demon-last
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

test('R1c: sorcery za 4 przy 7 manach — sorcery → demon (demon żyje); demon→sorcery poświęciłoby demona', () => {
  // Pytanie właściciela (2026-12-05): 7 man, demon + sorcery {W} 4. Kolejność
  // demon → sorcery ZABIŁAby demona (sorcery 4 > 3 = wymiana), więc bot gra
  // odwróconie: sorcery (79.96) → demon (ostatni, żyje — +3 tokeny Aerith).
  const s = stan({
    krok: 'main1',
    pole: [...lands(2, 'basic-swamp'), ...lands(2, 'basic-island'), ...lands(3, 'basic-plains')],
    reka: [{ id: 'dem', karta: 'illusory-demon' }, { id: 'sor4', karta: 'aerith-rescue-mission' }],
  });
  const d = decyzja(s);
  assert.ok(opcja(d, 'sor4')?.score > opcja(d, 'dem')?.score,
    `sorcery {W}4 (${opcja(d, 'sor4')?.score}) przed demonem (${opcja(d, 'dem')?.score})`);
  execute(s, d.cmd);
  passBoth(s);
  const d2 = decyzja(s);
  assert.equal(d2.cmd?.objectId, 'dem');
  execute(s, d2.cmd);
  passBoth(s);
  const pole = [...s.objects.values()].filter((o) => o.zone === 'battlefield').map((o) => o.cardId);
  assert.ok(pole.includes('illusory-demon'), `demon po sorcery-first przeżywa: ${pole.join(',')}`);
});

test('R1d: czar za 1 przy 4 manach — spell → demon (demon-last), oba wychodzą', () => {
  // Pytanie właściciela: 4 man, demon + instant {1}. Kolejność demon → spell
  // vetowałaby czar {1} (1 < 3, R2) — czar utknąłby w ręce. Bot: spell (63)
  // → demon; oba wychodzą, demon żyje. (Instant {1} nie istnieje w katalogu —
  // sorcery {U} MV1 „Enter the Enigma", MV identyczny; cel: goblin-piker.)
  const s = stan({
    krok: 'main1',
    pole: [{ id: 'cel', karta: 'goblin-piker' }, ...lands(2, 'basic-swamp'), ...lands(2, 'basic-island')],
    reka: [{ id: 'dem', karta: 'illusory-demon' }, { id: 'sor1', karta: 'enter-the-enigma' }],
  });
  const d = decyzja(s);
  assert.ok(opcja(d, 'sor1')?.score > opcja(d, 'dem')?.score,
    `czar {1} (${opcja(d, 'sor1')?.score}) przed demonem (${opcja(d, 'dem')?.score})`);
  execute(s, d.cmd);
  passBoth(s);
  // land drop może być wstawiony między czar a demona (inny wymiar decyzji) —
  // demon ma wyjść po czarze, niezależnie od ewentualnego play_land.
  let demonWyszedl = false;
  for (let i = 0; i < 3 && !demonWyszedl; i++) {
    const d2 = decyzja(s);
    if (d2.cmd?.type === 'play_land') { execute(s, d2.cmd); passBoth(s); continue; }
    assert.equal(d2.cmd?.objectId, 'dem', `po czarze demon wychodzi: ${JSON.stringify(d2.cmd)}`);
    execute(s, d2.cmd);
    passBoth(s);
    demonWyszedl = true;
  }
  assert.ok(demonWyszedl, 'demon wyszedł po czarze w tej samej turze');
  const pole = [...s.objects.values()].filter((o) => o.zone === 'battlefield').map((o) => o.cardId);
  assert.ok(pole.includes('illusory-demon'), `demon przeżywa (poszedł po czarze): ${pole.join(',')}`);
});

test('R2c: demon na polu — czar za 1 (sorcery {U} {1}) = NIGDY', () => {
  // Pytanie właściciela: „w kolejnej kolejce czy bot rzuci instant za 1 many?
  // (nie powinien)". TMC 1 < 3 → veto; pomiar: −Infinity dla obu wariantów
  // celu. (Instant {1} nie istnieje w katalogu — sorcery {U} MV1.)
  const s = stan({
    krok: 'main1',
    pole: [{ id: 'cel', karta: 'goblin-piker' }, { id: 'dem', karta: 'illusory-demon' },
      ...lands(2, 'basic-swamp'), ...lands(2, 'basic-island')],
    reka: [{ id: 'sor1', karta: 'enter-the-enigma' }],
  });
  const d = decyzja(s);
  assert.equal(d.cmd?.type, 'pass_priority', `bot ma wstrzymać czar {1}, a wybiera ${JSON.stringify(d.cmd)}`);
  assert.equal(opcja(d, 'sor1')?.score, Number.NEGATIVE_INFINITY);
});

test('R2d: demon na polu — czar za 4 (sorcery {W} {4}) = wymiana dozwolona i demon ginie', () => {
  // Pytanie właściciela: „A za 4 many?" — TMC 4 > 3 → świadoma wymiana;
  // pomiar: sorcery 79.96, demon poświęcony (pole bez demona, +3 tokeny).
  const s = stan({
    krok: 'main1',
    pole: [{ id: 'cel', karta: 'goblin-piker' }, { id: 'dem', karta: 'illusory-demon' },
      ...lands(2, 'basic-swamp'), ...lands(2, 'basic-island'), ...lands(3, 'basic-plains')],
    reka: [{ id: 'sor4', karta: 'aerith-rescue-mission' }],
  });
  const d = decyzja(s);
  assert.equal(d.cmd?.objectId, 'sor4', `czar {4} ma być rzucony: ${JSON.stringify(d.cmd)}`);
  execute(s, d.cmd);
  passBoth(s);
  const pole = [...s.objects.values()].filter((o) => o.zone === 'battlefield').map((o) => o.cardId);
  assert.ok(!pole.includes('illusory-demon') && pole.includes('token_hero'),
    `wymiana: demon poświęcony, sorcery rozstrzygnięte: ${pole.join(',')}`);
});

test('R2e: demon na polu — INSTANT za 2 (Fake Your Own Death {1}{B}) = NIGDY; bez demona wyceniany normalnie', () => {
  // Pytanie właściciela (2026-12-05, trzecie dopytanie): czy przy demonie na
  // stole JAKIKOLWIEK czar poniżej TMC demona jest zablokowany — nie tylko
  // kreatura? Weto siedzi na TMC w castSacrificeVeto, używanym w OBU gałęziach
  // (cast_permanent — kreatory/artyfakty, cast_spell — instanty/sorcery).
  // Pomiar PRZED (sonda): instant {1}{B}2 → −Infinity z demonem; bez demona
  // ta sama komenda jest wyceniana normalnie (nie −∞).
  const zDemonem = stan({
    krok: 'main1',
    pole: [{ id: 'cel', karta: 'goblin-piker' }, { id: 'dem', karta: 'illusory-demon' },
      ...lands(2, 'basic-swamp'), ...lands(2, 'basic-island')],
    reka: [{ id: 'fyd', karta: 'fake-your-own-death' }],
  });
  const a = decyzja(zDemonem);
  assert.equal(a.cmd?.type, 'pass_priority', `bot ma wstrzymać instant {2}, a wybiera ${JSON.stringify(a.cmd)}`);
  assert.equal(opcja(a, 'fyd')?.score, Number.NEGATIVE_INFINITY, 'instant {2} < TMC 3 = veto');
  const bezDemona = stan({
    krok: 'main1',
    pole: [{ id: 'cel', karta: 'goblin-piker' },
      ...lands(2, 'basic-swamp'), ...lands(2, 'basic-island')],
    reka: [{ id: 'fyd', karta: 'fake-your-own-death' }],
  });
  const b = decyzja(bezDemona);
  assert.notEqual(opcja(b, 'fyd')?.score, Number.NEGATIVE_INFINITY,
    'bez demona instant nie jest vetowany (wycena normalna, choć niska)');
});
