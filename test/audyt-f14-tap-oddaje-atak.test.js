/**
 * F14 (Żywy Tester, E4 po audycie PR #199): zdolność z kosztem {T} użyta przed
 * deklaracją ataku ODDAJE ATAK tego stwora. Pomiar PRZED (mirrodin-brg vs
 * dominaria-wrg, seed 622): Goblin Picker 4/4 („{R}, {T}, odrzuć kartę: dobierz
 * kartę") przy pustym stole przeciwnika trzy tury z rzędu wymieniał kartę
 * zamiast bić; nota 7,0 była ta sama dla 2/2 i 4/4 oraz przy 14 i 4 życiach
 * przeciwnika — czyli także zamiast wygranej w tej turze.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { creature, decide, game, put } from './helpers/pmssb58.js';
import { DEFAULT_HEURISTIC_PARAMS as P } from '../src/controllers/heuristic-params.js';

function scena({ moc = 4, step = 'main1', zycie = 14, wrog = null, patch = {}, params } = {}) {
  const s = game({ step });
  s.players[1].life = zycie;
  put(s, 'gp', 'goblin-picker', 'p1', 'battlefield', { power: moc, toughness: moc, summoningSickness: false, ...patch });
  for (let i = 0; i < 3; i += 1) put(s, `l${i}`, 'basic-mountain', 'p1', 'battlefield');
  put(s, 'r', 'giant-spider', 'p1', 'hand'); // zielona karta przy samych Górach — nie do zagrania
  if (wrog) creature(s, 'w', 'p2', wrog);
  const { cmd, scores } = decide(s, { randomness: 0, params });
  return { typ: cmd.type, nota: scores.get('activate_ability(gp#0)') };
}
const bliskie = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

test('F14: 4/4 przy pustym stole przeciwnika nie tapuje się za wymianę karty', () => {
  const { typ, nota } = scena();
  assert.equal(typ, 'pass_priority', 'pas prowadzi do ataku');
  const bezReguly = scena({ params: { tapForfeitsAttackWeight: 0 } });
  assert.equal(bezReguly.typ, 'activate_ability', 'kontrola: ×0 = zachowanie sprzed zmiany');
  bliskie(bezReguly.nota - nota, 4 * P.tapForfeitsAttackWeight);
});

test('F14: gdy atak tego stwora wygrywa grę, {T} dostaje dodatkowo karę za oddany lethal', () => {
  bliskie(scena({ zycie: 5 }).nota - scena({ zycie: 4 }).nota, P.counterLethalClockBonus);
});

test('F14 (anty-over-fix): bez ataku do oddania wymiana karty kosztuje tyle co dotąd', () => {
  const pelna = scena({ params: { tapForfeitsAttackWeight: 0 } }).nota;
  for (const [opis, o] of [
    ['Główna 2', { step: 'main2' }],
    ['atak nieopłacalny (5/5 broni)', { wrog: { power: 5, toughness: 5 } }],
  ]) {
    const r = scena(o);
    bliskie(r.nota, pelna);
    assert.equal(r.typ, 'activate_ability', opis);
  }
});

test('F14 (anty-over-fix): małe ciało 2/2 nadal może wymienić martwą kartę', () => {
  assert.equal(scena({ moc: 2 }).typ, 'activate_ability');
});

test('F14 (anty-over-fix): dodatkowa karta (dobranie bez odrzucenia) jest warta oddanego ataku, wygrana nie', () => {
  const nota = (zycie, params) => {
    const s = game({ step: 'main1' });
    s.players[1].life = zycie;
    put(s, 'd', 'deepwood-denizen', 'p1', 'battlefield', { summoningSickness: false }); // 3/2, {6}{G}, {T}: dobierz
    for (let i = 0; i < 7; i += 1) put(s, `l${i}`, 'basic-forest', 'p1', 'battlefield');
    return decide(s, { randomness: 0, params }).scores.get('activate_ability(d#0)');
  };
  bliskie(nota(20), nota(20, { tapForfeitsAttackWeight: 0 }));
  assert.ok(nota(20) > 0);
  assert.ok(nota(3) < 0, 'przy 3 życiach przeciwnika atak 3/2 kończy grę');
});
