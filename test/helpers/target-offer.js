// Decyzja właściciela (2026-12-04, „Wszystkie te miejsca napraw”): oferty
// niosą ziarno + deskryptor celów (`targetChoice`), nie listę krotek. Test,
// który chce zagrać konkretne cele, BUDUJE jedną komendę z ziarna (ta sama
// ścieżka co kontrolery i stół), a legalność sprawdza execute.
import { targetCommandForSelection, targetSlotPool, targetSelectionVector, withAmongTarget, targetCommandCount, targetCommandAt } from '../../src/protocol/target-choice.js';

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
  if (cmd?.targetChoice) return targetSlotPool(cmd.targetChoice, slot, targetSelectionVector(cmd.targetChoice, cmd.targets ?? [])).includes(id);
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
      const seedVector = targetSelectionVector(cmd.targetChoice, cmd.targets ?? []);
      for (const j of slots) {
        if (!targetSlotPool(cmd.targetChoice, j, seedVector).includes(id)) continue;
        const targets = seedVector.map((t, i) => (i === j ? id : t));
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
/** Komenda z celami `targets` i polem „one of them” (`amongTargets`, np.
 * stun) na `amongId` — zbudowana z ziarna albo dopasowana na liście. */
export function withTargetsAmong(commands, targets, amongId, match = () => true) {
  for (const cmd of commands ?? []) {
    if (!cmd || !match(cmd)) continue;
    if (cmd.targetChoice) {
      const built = targetCommandForSelection(cmd, targets);
      const among = built && withAmongTarget(cmd, built, amongId);
      if (among) return among;
    } else if (sameTargets(cmd.targets, targets) && cmd.stunTargetId === amongId) {
      return cmd;
    }
  }
  return null;
}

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

/** Wyrocznia testu (MAŁE pule): ziarna rozwinięte do wszystkich wyborów
 * deskryptora (pozycje wirtualnej listy), komendy konkretne bez zmian.
 * Tylko do sprawdzania „każdy dopuszczony wybór wykonuje się” — silnik
 * i kontrolery nigdy nie wyliczają tej listy. */
export function seedChoices(commands) {
  return (commands ?? []).flatMap((cmd) => (cmd?.targetChoice
    ? Array.from({ length: targetCommandCount(cmd) }, (_, i) => targetCommandAt(cmd, i)).filter(Boolean)
    : [cmd]));
}
