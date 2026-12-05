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
 *     packed?:   true                 — „up to N target …” jednego słowa: pozycje
 *                                       to miejsca na zbiór, komenda niesie
 *                                       listę bez `null` (kolejność bez
 *                                       znaczenia, CR 601.2c / 115.6),
 *     amongTargets?: string           — pole komendy wskazujące JEDEN z
 *                                       wybranych celów („put a stun counter
 *                                       on one of them”); bez celów pola nie ma.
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

/** Wektor pozycji wyboru: lista deskryptora `packed` dopełniona `null`
 * (pozycje opcjonalne na końcu); pozostałe — bez zmian. */
export function targetSelectionVector(d, targets) {
  if (!d?.packed || !Array.isArray(targets) || targets.length > d.slots.length) return targets;
  const ids = targets.filter((id) => id != null);
  return [...ids, ...new Array(d.slots.length - ids.length).fill(null)];
}

/** Czy wybór pasuje do deskryptora (kształt, nie legalność w stanie gry). */
export function targetSelectionFits(d, targets) {
  const vector = targetSelectionVector(d, targets);
  return Boolean(d) && Array.isArray(vector) && vector.length === d.slots.length
    && targetPrefixFits(d, vector);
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
  const chosen = d.packed ? targets.filter((id) => id != null) : [...targets];
  if (d.amongTargets) {
    // Pole „one of them”: zostaje, gdy wskazuje wybrany cel; inaczej
    // pierwszy wybrany cel (kontroler może je zmienić `withAmongTarget`).
    const picked = chosen.filter((id) => id != null);
    if (picked.length === 0) delete template[d.amongTargets];
    else if (!picked.includes(template[d.amongTargets])) template[d.amongTargets] = picked[0];
  }
  return {...template, targets: chosen};
}

/** Zbudowana komenda z innym celem pola „one of them” (musi być jednym
 * z jej celów). Null, gdy deskryptor nie ma takiego pola albo id spoza celów. */
export function withAmongTarget(seed, built, id) {
  const field = seed?.targetChoice?.amongTargets;
  if (!field || !built?.targets?.includes(id) || id == null) return null;
  return {...built, [field]: id};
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
/** Deskryptor `packed`: wirtualna lista ZBIORÓW (k = min..N rosnąco, w
 * obrębie k porządek leksykograficzny indeksów puli; przy `amongTargets`
 * każdy niepusty zbiór × wybrany cel pola) — liczona arytmetycznie
 * (symbol Newtona), pozycja odtwarzana systemem kombinatorycznym. */
const binomial = (n, k) => {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
};
const packedBounds = (d) => {
  const pool = d.slots[0] ?? [];
  const min = d.slots.filter((_, i) => !d.optional?.[i]).length;
  return {pool, min, max: d.slots.length};
};
const packedWeight = (d, k) => (d.amongTargets ? Math.max(k, 1) : 1);
const packedCount = (d) => {
  const {pool, min, max} = packedBounds(d);
  let n = 0;
  for (let k = min; k <= max; k++) n += binomial(pool.length, k) * packedWeight(d, k);
  return n;
};
function packedCommandAt(cmd, rank) {
  const d = cmd.targetChoice;
  const {pool, min, max} = packedBounds(d);
  for (let k = min; k <= max; k++) {
    const weight = packedWeight(d, k);
    const block = binomial(pool.length, k) * weight;
    if (rank >= block) { rank -= block; continue; }
    let comboRank = Math.floor(rank / weight);
    const amongIndex = rank % weight;
    const ids = [];
    let next = 0;
    for (let slot = 0; slot < k; slot++) {
      for (let i = next; i < pool.length; i++) {
        const rest = binomial(pool.length - i - 1, k - slot - 1);
        if (comboRank < rest) { ids.push(pool[i]); next = i + 1; break; }
        comboRank -= rest;
      }
    }
    const built = targetCommandForSelection(cmd, ids);
    return built && d.amongTargets && ids.length > 0 ? {...built, [d.amongTargets]: ids[amongIndex]} : built;
  }
  return null;
}
export const targetCommandCount = cmd => !cmd.targetChoice ? 1
  : cmd.targetChoice.packed ? packedCount(cmd.targetChoice)
  : cmd.targetChoice.slots.reduce((n, _, i) => n * radixOf(cmd.targetChoice, i), 1);

/** Pozycja `rank` wirtualnej listy (ostatnia pozycja zmienia się
 * najszybciej; `null` pozycji opcjonalnej jest po puli). Null, gdy indeks
 * spoza zakresu albo wybór łamie ograniczenia deskryptora. */
export function targetCommandAt(cmd, rank) {
  if (!Number.isInteger(rank) || rank < 0 || rank >= targetCommandCount(cmd)) return null;
  if (!cmd.targetChoice) return cmd;
  if (cmd.targetChoice.packed) return packedCommandAt(cmd, rank);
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
