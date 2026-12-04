// S4 (decyzja właściciela 2026-12-04): ziarno celów = pierwszy legalny wektor
// + deskryptor pul z ograniczeniami (CR 115.3 / 115.4 / 115.6), bez listy
// krotek. Kształt wyboru sprawdza protokół, legalność — execute.
import test from 'node:test';
import assert from 'node:assert/strict';
import {game, put, registry} from './helpers/pmssb58.js';
import {targetChoiceSeed} from '../src/engine/spells.js';
import {targetSelectionFits, targetCommandForSelection, targetCommandAt, targetCommandCount, targetSlotPool} from '../src/protocol/target-choice.js';

test("Memory's Journey: pula kart zależna od wskazanego gracza; brak duplikatów w jednym słowie „target”", () => {
  const s = game();
  for (let i = 0; i < 4; i++) put(s, 'g1-' + i, 'basic-swamp', 'p1', 'graveyard');
  for (let i = 0; i < 2; i++) put(s, 'g2-' + i, 'basic-swamp', 'p2', 'graveyard');
  put(s, 'mj', 'memory-s-journey', 'p1', 'hand');
  const spec = registry.get('memory-s-journey').spell.targets;
  const seed = targetChoiceSeed(s, 'p1', spec, s.objects.get('mj'));
  const d = seed.targetChoice;
  assert.ok(targetSelectionFits(d, seed.targets), 'ziarno pasuje do deskryptora');
  assert.deepEqual(Object.keys(d.dependent).map(Number), [1, 2, 3]);
  assert.deepEqual(targetSlotPool(d, 1, ['p2']).sort(), ['g2-0', 'g2-1']);
  assert.ok(targetSelectionFits(d, ['p2', 'g2-1', null, null]));
  assert.ok(!targetSelectionFits(d, ['p2', 'g1-0', null, null]), 'karta z grobu innego gracza');
  assert.ok(!targetSelectionFits(d, ['p1', 'g1-0', 'g1-0', null]), 'CR 115.3: ten sam cel dwa razy w jednym słowie');
  assert.ok(!targetSelectionFits(d, [null, null, null, null]), 'gracz jest obowiązkowy');
});

test('Jilt: „another target” nie może powtórzyć celu z pierwszej pozycji (CR 115.4)', () => {
  const s = game();
  put(s, 'a', 'maritime-guard', 'p2');
  put(s, 'b', 'maritime-guard', 'p2');
  put(s, 'jilt', 'jilt', 'p1', 'hand');
  const spec = registry.get('jilt').spell.targets;
  const seed = targetChoiceSeed(s, 'p1', spec, s.objects.get('jilt'));
  assert.ok(seed, 'ziarno istnieje');
  const d = seed.targetChoice;
  assert.ok(targetSelectionFits(d, seed.targets));
  assert.deepEqual(d.another, [false, true]);
  assert.ok(!targetSelectionFits(d, ['a', 'a']));
  assert.ok(targetSelectionFits(d, ['b', 'a']));
});

test('Dead Ringers: dwa sloty jednego słowa „target” — różne cele; brak dwóch kandydatów = brak ziarna', () => {
  const s = game();
  put(s, 'a', 'maritime-guard', 'p2');
  put(s, 'dr', 'dead-ringers', 'p1', 'hand');
  const spec = registry.get('dead-ringers').spell.targets;
  assert.equal(targetChoiceSeed(s, 'p1', spec, s.objects.get('dr')), null, 'jeden kandydat na dwa różne cele');
  put(s, 'b', 'maritime-guard', 'p2');
  const seed = targetChoiceSeed(s, 'p1', spec, s.objects.get('dr'));
  assert.ok(seed);
  assert.ok(!targetSelectionFits(seed.targetChoice, ['a', 'a']));
  assert.ok(targetSelectionFits(seed.targetChoice, ['b', 'a']));
});

test('protokół: wirtualna lista dla pul niezależnych bez zmian; null tylko w pozycji opcjonalnej', () => {
  const cmd = {type: 'cast_spell', objectId: 'x', targets: ['a', 'c'], targetChoice: {slots: [['a', 'b'], ['c', 'd']]}};
  assert.equal(targetCommandCount(cmd), 4);
  assert.deepEqual([0, 1, 2, 3].map((i) => targetCommandAt(cmd, i).targets), [['a', 'c'], ['a', 'd'], ['b', 'c'], ['b', 'd']]);
  assert.equal(targetCommandForSelection(cmd, ['a', null]), null);
  const opt = {...cmd, targetChoice: {slots: [['a', 'b']], optional: [true]}, targets: ['a']};
  assert.equal(targetCommandCount(opt), 3);
  assert.deepEqual(targetCommandAt(opt, 2).targets, [null]);
  assert.ok(!('targetChoice' in targetCommandForSelection(opt, ['b'])));
});
