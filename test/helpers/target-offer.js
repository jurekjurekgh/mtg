// Decyzja właściciela (2026-12-04, „Wszystkie te miejsca napraw”): oferty
// niosą ziarno + deskryptor celów (`targetChoice`), nie listę krotek. Test,
// który chce zagrać konkretne cele, BUDUJE jedną komendę z ziarna (ta sama
// ścieżka co kontrolery i stół), a legalność sprawdza execute.
import { targetCommandForSelection, targetSlotPool } from '../../src/protocol/target-choice.js';

const sameTargets = (a, b) => Array.isArray(a) && a.length === b.length && a.every((id, i) => id === b[i]);

/** Komenda z celami `targets` z pierwszej pasującej oferty (ziarno albo
 * dawna komenda konkretna) albo null. */
export function withTargets(commands, targets, match = () => true) {
  for (const cmd of commands ?? []) {
    if (!cmd || !match(cmd)) continue;
    if (cmd.targetChoice) {
      const built = targetCommandForSelection(cmd, targets);
      if (built) return built;
    } else if (sameTargets(cmd.targets, targets)) {
      return cmd;
    }
  }
  return null;
}

/** Czy `id` jest kandydatem pozycji `slot` (pula deskryptora albo cel komendy). */
export function canTarget(cmd, id, slot = 0) {
  if (cmd?.targetChoice) return targetSlotPool(cmd.targetChoice, slot, cmd.targets ?? []).includes(id);
  return cmd?.targets?.[slot] === id;
}
