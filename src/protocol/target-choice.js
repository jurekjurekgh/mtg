/** Iloczyn NIEZALEŻNYCH, obowiązkowych pozycji celu. Pule i role pochodzą
 * z engine; kolejność odpowiada legalTargetCombos (ostatnia pozycja zmienia
 * się najszybciej). Ten sam id na różnych pozycjach jest dozwolony.
 * Nie opisuje celów optional, anotherTarget ani zależności między pulami.
 */
export const targetCommandCount = cmd => cmd.targetChoice
  ? cmd.targetChoice.slots.reduce((n, ids) => n * ids.length, 1) : 1;

/** Konstrukcja wybranej intencji, bez metadanych oferty. Execute rozstrzyga
 * legalność wobec bieżącego stanu, nie członkostwo na liście ziaren. */
export function targetCommandForSelection(cmd, targets) {
  const d = cmd?.targetChoice;
  if (!d || !Array.isArray(targets) || targets.length !== d.slots.length
    || targets.some((id, i) => !d.slots[i].includes(id))) return null;
  const {targetChoice, ...template} = cmd;
  return {...template, targets: [...targets]};
}
export function targetCommandAt(cmd, rank) {
  if (!Number.isInteger(rank) || rank < 0 || rank >= targetCommandCount(cmd)) return null;
  if (!cmd.targetChoice) return cmd;
  const targets = new Array(cmd.targetChoice.slots.length);
  for (let i = targets.length - 1; i >= 0; i--) {
    const pool = cmd.targetChoice.slots[i];
    targets[i] = pool[rank % pool.length];
    rank = Math.floor(rank / pool.length);
  }
  return targetCommandForSelection(cmd, targets);
}
function* targetCommandChoices(cmd) {
  for (let i = 0, count = targetCommandCount(cmd); i < count; i++) yield targetCommandAt(cmd, i);
}
export {targetCommandChoices};
