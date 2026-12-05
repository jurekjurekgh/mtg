/**
 * Oracle TESTOWY pełnej enumeracji (decyzja właściciela 2026-12-04: żaden
 * wybór w src/ nie porównuje kombinacji). Testy sprawdzają nim, że ziarno +
 * deskryptor obejmuje dokładnie dawny zbiór wariantów, a wybór konstrukcyjny
 * dorównuje pełnemu przeglądowi. Kod produkcyjny tego nie importuje
 * (strażnik test/bot-constructive-choice.test.js).
 */
import { dividedDamageChoice, legalSpellCasts } from '../../src/engine/spells.js';
import { targetCommandCount, targetCommandAt } from '../../src/protocol/target-choice.js';

/** Wszystkie podziały obrażeń z deskryptora: podzbiory rosnąco × kompozycje dodatnie. */
export function allDivisionsOf(choice) {
  const pool = choice.candidateIds, total = choice.total;
  const min = Math.max(1, choice.minTargets ?? 1);
  const max = Math.min(choice.maxTargets ?? total, total, pool.length);
  const out = [];
  const assign = (selected, i, remaining, entries) => {
    if (i === selected.length - 1) { out.push([...entries, { id: selected[i], amount: remaining }]); return; }
    const slots = selected.length - i - 1;
    for (let amount = 1; amount <= remaining - slots; amount += 1) {
      assign(selected, i + 1, remaining - amount, [...entries, { id: selected[i], amount }]);
    }
  };
  const choose = (start, left, selected) => {
    if (left === 0) { assign(selected, 0, total, []); return; }
    for (let i = start; i <= pool.length - left; i += 1) choose(i + 1, left - 1, [...selected, pool[i]]);
  };
  for (let count = min; count <= max; count += 1) choose(0, count, []);
  return out;
}

/** Dawne `dividedDamageDivisions(state, playerId, object)` — tylko jako oracle. */
export function dividedDamageDivisions(state, playerId, object) {
  if (!object?.spell?.divided) return [];
  return allDivisionsOf(dividedDamageChoice(state, playerId, object));
}

/** Komendy z deskryptora celów rozwinięte do pełnej listy (oracle). */
export function allTargetCommands(cmd) {
  const out = [];
  for (let i = 0, n = targetCommandCount(cmd); i < n; i += 1) out.push(targetCommandAt(cmd, i));
  return out;
}

/**
 * Dawny niekompaktowy `legalSpellCasts`: ziarno podziału rozwinięte do
 * wszystkich podziałów (bez pola `divisionChoice`).
 */
export function legalSpellCastsExpanded(state, playerId, ...rest) {
  return legalSpellCasts(state, playerId, ...rest).flatMap((cast) => {
    if (!cast.divisionChoice) return [cast];
    const { divisionChoice, ...template } = cast;
    return allDivisionsOf(divisionChoice).map((damageDivision) => ({ ...template, damageDivision }));
  });
}
