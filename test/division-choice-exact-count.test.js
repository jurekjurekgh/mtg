// Powtórka audytu PR #193 (2026-12-04): `choose()` w division-choice.js
// liczył C(n,k) mnożeniem ułamków na double + Math.round. Dla wyników
// mieszczących się w Number.MAX_SAFE_INTEGER (np. C(56,23)) zwracał
// wartość o 1 za dużą — liczba wariantów i unranking rozjeżdżały się
// z pełnym enumeratorem. PR #194 to zanotował (L196), ale nie naprawił.
import test from 'node:test';
import assert from 'node:assert/strict';
import {divisionChoiceCount, divisionChoiceAt} from '../src/protocol/division-choice.js';

const exact = (n, k) => {
  if (k < 0 || k > n) return 0n;
  let v = 1n;
  for (let i = 1n; i <= BigInt(Math.min(k, n - k)); i += 1n) v = v * (BigInt(n) - i + 1n) / i;
  return v;
};
const ids = (n) => Array.from({length: n}, (_, i) => `c${i}`);

test('liczba podziałów = dokładne C(n,k) w całym zakresie bezpiecznych liczb', () => {
  for (let n = 1; n <= 70; n++) {
    for (let k = 1; k <= n; k++) {
      const want = exact(n, k);
      if (want > BigInt(Number.MAX_SAFE_INTEGER)) continue;
      // total = k, min = max = k: każdy z k celów dostaje 1 → count = C(n,k).
      const d = {candidateIds: ids(n), total: k, minTargets: k, maxTargets: k};
      assert.equal(divisionChoiceCount(d), Number(want), `C(${n},${k})`);
    }
  }
});

test('unranking na granicy: ostatni wariant istnieje, następny nie (C(56,23))', () => {
  const d = {candidateIds: ids(56), total: 23, minTargets: 23, maxTargets: 23};
  const count = Number(exact(56, 23));
  const last = divisionChoiceAt(d, count - 1);
  assert.deepEqual(last.map((e) => e.id), ids(56).slice(33));
  assert.ok(last.every((e) => e.amount === 1));
  assert.equal(divisionChoiceAt(d, count), null);
});

test('liczba poza dokładnym zakresem: głośny błąd zamiast cichego zaokrąglenia', () => {
  const d = {candidateIds: ids(80), total: 40, minTargets: 40, maxTargets: 40};
  assert.throws(() => divisionChoiceCount(d), RangeError);
});
