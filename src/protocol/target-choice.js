/** Deskryptor wyboru celów jednej komendy (ziarno + pule), bez stanu gry.
 *
 * Decyzja właściciela (2026-12-04, „Wszystkie te miejsca napraw”): silnik
 * nie wylicza krotek celów. Oferta niesie jedno wykonywalne ziarno
 * (`targets`) oraz opis:
 *   targetChoice: {
 *     slots:     string[][]           — pula legalnych kandydatów per pozycja,
 *     optional?: boolean[]            — pozycja „up to” (wolno `null`, CR 115.6),
 *     words?:    (string|number)[]    — numer wystąpienia słowa „target”:
 *                                       w obrębie jednego wystąpienia cele są
 *                                       różne, między wystąpieniami wolno
 *                                       powtórzyć (CR 115.3),
 *     another?:  boolean[]            — „another target”: różny od celów
 *                                       pozostałych pozycji (CR 115.4),
 *     dependent?: { [slot]: { ofSlot, byPlayer: { [playerId]: string[] } } }
 *                                     — pula zależna od gracza wskazanego na
 *                                       innej pozycji (Memory's Journey),
 *     roleIndices?: number[]          — role one-or-both (plan ról na stole).
 *   }
 * Kontroler buduje jeden wybór z kryteriów per pozycja; ten moduł sprawdza
 * wyłącznie KSZTAŁT wyboru (członkostwo w puli, `null` tylko w pozycji
 * opcjonalnej, różność celów). Legalność wobec bieżącego stanu rozstrzyga
 * execute — dla tej jednej komendy.
 */

const wordsOf = (d) => d.words ?? d.slots.map((_, i) => i);

/** Pula pozycji `j` przy już wybranych `targets` (pozycja zależna czyta
 * gracza z pozycji `ofSlot`). */
export function targetSlotPool(d, j, targets = []) {
  const dep = d?.dependent?.[j];
  if (dep) return dep.byPlayer?.[targets[dep.ofSlot]] ?? [];
  return d?.slots?.[j] ?? [];
}

/** Czy wybór pasuje do deskryptora (kształt, nie legalność w stanie gry). */
export function targetSelectionFits(d, targets) {
  return Boolean(d) && Array.isArray(targets) && targets.length === d.slots.length
    && targetPrefixFits(d, targets);
}

/** Czy PREFIKS wyboru (pierwsze `prefix.length` pozycji) pasuje do
 * deskryptora — konstrukcja pozycja po pozycji bez wyliczania krotek. */
export function targetPrefixFits(d, prefix) {
  if (!d || !Array.isArray(prefix) || prefix.length > d.slots.length) return false;
  const targets = prefix;
  const words = wordsOf(d);
  for (let i = 0; i < targets.length; i++) {
    const id = targets[i];
    if (id == null) {
      if (!d.optional?.[i]) return false;
      continue;
    }
    if (!targetSlotPool(d, i, targets).includes(id)) return false;
    for (let k = 0; k < i; k++) {
      if (targets[k] !== id) continue;
      if (words[k] === words[i] || d.another?.[i] || d.another?.[k]) return false;
    }
  }
  return true;
}

/** Konstrukcja wybranej intencji, bez metadanych oferty. Execute rozstrzyga
 * legalność wobec bieżącego stanu, nie członkostwo na liście ziaren. */
export function targetCommandForSelection(cmd, targets) {
  const d = cmd?.targetChoice;
  if (!targetSelectionFits(d, targets)) return null;
  const {targetChoice, ...template} = cmd;
  return {...template, targets: [...targets]};
}

/** Liczba pozycji „wirtualnej listy” (waga losowania kontrolera losowego):
 * iloczyn rozmiarów pul (+1 za `null` w pozycji opcjonalnej; pozycja zależna
 * liczy największą ze swoich pul). Dla pul niezależnych bez ograniczeń to
 * dokładna liczba wyborów; z ograniczeniami część pozycji odpada w
 * `targetCommandAt` (null) — kontroler losuje wtedy per pozycja. */
const radixOf = (d, i) => {
  const dep = d.dependent?.[i];
  const size = dep
    ? Math.max(0, ...Object.values(dep.byPlayer ?? {}).map((pool) => pool.length))
    : d.slots[i].length;
  return size + (d.optional?.[i] ? 1 : 0);
};
export const targetCommandCount = cmd => cmd.targetChoice
  ? cmd.targetChoice.slots.reduce((n, _, i) => n * radixOf(cmd.targetChoice, i), 1) : 1;

/** Pozycja `rank` wirtualnej listy (ostatnia pozycja zmienia się
 * najszybciej; `null` pozycji opcjonalnej jest po puli). Null, gdy indeks
 * spoza zakresu albo wybór łamie ograniczenia deskryptora. */
export function targetCommandAt(cmd, rank) {
  if (!Number.isInteger(rank) || rank < 0 || rank >= targetCommandCount(cmd)) return null;
  if (!cmd.targetChoice) return cmd;
  const d = cmd.targetChoice;
  const digits = new Array(d.slots.length);
  for (let i = digits.length - 1; i >= 0; i--) {
    const radix = radixOf(d, i);
    digits[i] = rank % radix;
    rank = Math.floor(rank / radix);
  }
  const targets = [];
  for (let i = 0; i < digits.length; i++) {
    const pool = targetSlotPool(d, i, targets);
    targets.push(digits[i] < pool.length ? pool[digits[i]] : null);
  }
  return targetCommandForSelection(cmd, targets);
}
function* targetCommandChoices(cmd) {
  for (let i = 0, count = targetCommandCount(cmd); i < count; i++) yield targetCommandAt(cmd, i);
}
export {targetCommandChoices};
