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

/** Komenda z celem `id` (semantyka dawnego `targets.includes(id)`, a przy
 * podanym `slot` — `targets[slot] === id`): ziarno → podmiana jednej pozycji
 * w celach ziarna i sprawdzenie kształtu; komenda konkretna → dopasowanie. */
export function withTarget(commands, id, match = () => true, slot = null) {
  for (const cmd of commands ?? []) {
    if (!cmd || !match(cmd)) continue;
    if (cmd.targetChoice) {
      const slots = slot == null ? cmd.targetChoice.slots.map((_, i) => i) : [slot];
      for (const j of slots) {
        if (!targetSlotPool(cmd.targetChoice, j, cmd.targets ?? []).includes(id)) continue;
        const targets = (cmd.targets ?? []).map((t, i) => (i === j ? id : t));
        const built = targetCommandForSelection(cmd, targets);
        if (built) return built;
        // Kolizja z innym celem ziarna (CR 115.3) albo pozycja zależna od
        // zmienionej: każda inna pozycja zostaje, jeśli jej cel nadal pasuje;
        // inaczej opcjonalna → null, obowiązkowa → pierwszy wolny z puli.
        const d = cmd.targetChoice;
        const fixed = [];
        for (let k = 0; k < targets.length; k += 1) {
          if (k === j) { fixed.push(id); continue; }
          const pool = targetSlotPool(d, k, fixed).filter((x) => x !== id && !fixed.includes(x));
          if (pool.includes(targets[k])) fixed.push(targets[k]);
          else if (d.optional?.[k]) fixed.push(null);
          else fixed.push(pool[0] ?? null);
        }
        const repaired = targetCommandForSelection(cmd, fixed);
        if (repaired) return repaired;
      }
    } else if (slot == null ? (cmd.targets ?? []).includes(id) : cmd.targets?.[slot] === id) {
      return cmd;
    }
  }
  return null;
}

/** Konkretne komendy dla każdego kandydata pozycji `slot` (pozostałe
 * pozycje z ziarna) — testowe rozwinięcie JEDNEGO wymiaru, np. żeby porównać
 * etykiety wariantów. Komenda konkretna przechodzi bez zmian. */
export function slotVariants(commands, slot = 0) {
  const out = [];
  for (const cmd of commands ?? []) {
    if (!cmd?.targetChoice) { out.push(cmd); continue; }
    for (const id of targetSlotPool(cmd.targetChoice, slot, cmd.targets ?? [])) {
      const built = withTarget([cmd], id, () => true, slot);
      if (built) out.push(built);
    }
  }
  return out;
}

/** Wszystkie kandydaty celów ofert: cele komend konkretnych i pule
 * deskryptorów ziaren (zależne — suma pul wszystkich graczy). */
export function offeredTargetIds(commands) {
  const ids = new Set();
  for (const cmd of commands ?? []) {
    for (const id of cmd?.targets ?? []) if (id != null) ids.add(id);
    const d = cmd?.targetChoice;
    if (!d) continue;
    d.slots.forEach((pool, j) => {
      const dep = d.dependent?.[j];
      for (const id of dep ? Object.values(dep.byPlayer ?? {}).flat() : pool) ids.add(id);
    });
  }
  return ids;
}
