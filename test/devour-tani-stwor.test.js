/**
 * Gorger Wurm (devour 1). Decyzja właściciela (2026-12-23): „Gorger Wurm
 * powinien zjadać tanie 1/1 stwory za +1/+1 na siebie” — potwierdzony wyjątek
 * od zakazu oddawania zdrowych stworów (L199), którego nie wolno zamknąć razem
 * z exploitem.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { addMana, choices, creature, decide, game, pass, put, run } from './helpers/pmssb58.js';

function reka(ciala) {
  const s = game({ step: 'main1' });
  ciala.forEach(([p, t, patch = {}], i) => creature(s, `c${i}`, 'p1', { power: p, toughness: t, ...patch }));
  put(s, 'wurm', 'gorger-wurm', 'p1', 'hand');
  addMana(s, 'p1', 5, { colors: ['R', 'G'] });
  return s;
}
/** Rzut Wurma; bot sam rozstrzyga devour do końca. */
function zjedzone(ciala) {
  const s = reka(ciala);
  run(s, choices(s).find((c) => c.type === 'cast_permanent' && c.objectId === 'wurm'));
  const decyzja = () => choices(s).some((c) => c.type === 'resolve_devour_choice');
  for (let i = 0; i < 6 && !decyzja(); i += 1) pass(s);
  assert.ok(decyzja(), 'decyzja devour');
  const ofiary = [];
  while (decyzja()) {
    const { cmd } = decide(s, { randomness: 0 });
    if (cmd.targetId) ofiary.push(cmd.targetId);
    run(s, cmd);
  }
  const wurm = [...s.objects.values()].find((o) => o.cardId === 'gorger-wurm' && o.zone === 'battlefield');
  assert.equal(wurm.counters?.['+1/+1'] ?? 0, ofiary.length, 'licznik za każdą ofiarę');
  return ofiary;
}
const nota = (ciala) => [...decide(reka(ciala), { randomness: 0 }).scores]
  .find(([k]) => k.startsWith('cast_permanent(wurm'))[1];

test('Gorger Wurm zjada każdego taniego 1/1, kartę i token', () => {
  assert.deepEqual(zjedzone([[1, 1]]), ['c0']);
  assert.deepEqual(zjedzone([[1, 1, { isToken: true }]]), ['c0']);
  assert.deepEqual(zjedzone([[1, 1], [1, 1], [1, 1]]), ['c0', 'c1', 'c2']);
});

test('Gorger Wurm nie zjada cenniejszych stworów', () => {
  assert.deepEqual(zjedzone([[3, 3], [1, 1]]), ['c1'], 'tylko 1/1, 3/3 zostaje');
  assert.deepEqual(zjedzone([[2, 2]]), []);
  assert.deepEqual(zjedzone([[1, 1, { keywords: ['flying'] }]]), [], '1/1 z lataniem');
});

test('rzut Gorger Wurma liczy devour tylko przy taniej ofierze', () => {
  assert.ok(nota([[1, 1]]) > nota([]));
  assert.equal(nota([[2, 2]]), nota([]));
});
