/** Czysty opis wyboru: bez stanu gry i bez wiedzy ukrytej.
 * Kolejność: liczba celów, rosnące indeksy kandydatów, dodatnie kompozycje.
 * Zgodna z historycznym enumeratorem, aby kontroler losowy nie zmieniał
 * wagi rzutu ani sekwencji RNG tylko z powodu kompaktowania PlayerView.
 */
// Dokładny dwumian. C(n,i-1)·(n-i+1) dzieli się przez i bez reszty, więc
// póki iloczyn jest bezpieczną liczbą całkowitą, dzielenie na Number jest
// dokładne; dalej liczymy na BigInt. Powtórka audytu PR #193: dawne mnożenie
// ułamków + Math.round dawało np. C(56,23) o 1 za dużo. Wynik spoza
// MAX_SAFE_INTEGER to głośny RangeError — ranking nie może być przybliżony.
function choose(n, k) {
  if (k < 0 || k > n) return 0;
  const m = Math.min(k, n - k);
  let value = 1;
  let i = 1;
  for (; i <= m && value * (n - i + 1) <= Number.MAX_SAFE_INTEGER; i++) value = value * (n - i + 1) / i;
  if (i > m) return value;
  let big = BigInt(value);
  for (; i <= m; i++) big = big * BigInt(n - i + 1) / BigInt(i);
  if (big > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`C(${n},${k}) przekracza zakres dokładnych liczb`);
  return Number(big);
}
const bounds = d => ({min: Math.max(1, d.minTargets ?? 1),
  max: Math.min(d.maxTargets ?? d.total, d.total, d.candidateIds.length)});
export function divisionChoiceCount(d) {
  const {min, max} = bounds(d);
  let count = 0;
  for (let k = min; k <= max; k++) count += choose(d.candidateIds.length, k) * choose(d.total - 1, k - 1);
  if (!Number.isSafeInteger(count)) throw new RangeError('Liczba podziałów przekracza zakres dokładnych liczb');
  return count;
}
export function divisionChoiceAt(d, rank) {
  if (!Number.isInteger(rank) || rank < 0 || rank >= divisionChoiceCount(d)) return null;
  const {min, max} = bounds(d), n = d.candidateIds.length;
  for (let k = min; k <= max; k++) {
    const compositions = choose(d.total - 1, k - 1), count = choose(n, k) * compositions;
    if (rank >= count) {rank -= count; continue;}
    let setRank = Math.floor(rank / compositions), amountRank = rank % compositions, start = 0;
    const selected = [];
    for (let left = k; left > 0; left--) {
      for (let i = start; i <= n - left; i++) {
        const block = choose(n - i - 1, left - 1);
        if (setRank >= block) {setRank -= block; continue;}
        selected.push(d.candidateIds[i]); start = i + 1; break;
      }
    }
    let remaining = d.total;
    return selected.map((id, i) => {
      const slots = k - i - 1;
      if (slots === 0) return {id, amount: remaining};
      for (let amount = 1; amount <= remaining - slots; amount++) {
        const block = choose(remaining - amount - 1, slots - 1);
        if (amountRank >= block) {amountRank -= block; continue;}
        remaining -= amount; return {id, amount};
      }
      throw new Error('Nieprawidłowy indeks kompozycji obrażeń');
    });
  }
  return null;
}
function* divisionChoices(d) {
  const {min, max} = bounds(d), pool = d.candidateIds;
  function* amounts(ids, i, remaining, entries) {
    if (i === ids.length - 1) {yield [...entries, {id: ids[i], amount: remaining}]; return;}
    const slots = ids.length - i - 1;
    for (let amount = 1; amount <= remaining - slots; amount++) yield* amounts(ids, i + 1, remaining - amount, [...entries, {id: ids[i], amount}]);
  }
  function* sets(start, left, selected) {
    if (!left) {yield* amounts(selected, 0, d.total, []); return;}
    for (let i = start; i <= pool.length - left; i++) yield* sets(i + 1, left - 1, [...selected, pool[i]]);
  }
  for (let k = min; k <= max; k++) yield* sets(0, k, []);
}
/** Leniwy kontroler może traktować jeden seed jak wirtualną listę wariantów. */
export const divisionCommandCount = cmd => cmd.divisionChoice ? divisionChoiceCount(cmd.divisionChoice) : 1;
export function divisionCommandAt(cmd, rank) {
  if (!cmd.divisionChoice) return rank === 0 ? cmd : null;
  const {divisionChoice, ...template} = cmd;
  const damageDivision = divisionChoiceAt(divisionChoice, rank);
  return damageDivision ? {...template, damageDivision} : null;
}

export { divisionChoices };

/** Odtworzenie wybranego podziału z aktualnej puli, bez enumeracji. */
export function divisionCommandForSelection(cmd, damageDivision) {
  const d = cmd?.divisionChoice;
  if (!d || !Array.isArray(damageDivision)) return null;
  const {min, max} = bounds(d);
  if (damageDivision.length < min || damageDivision.length > max
    || damageDivision.some(e => !e || !d.candidateIds.includes(e.id)
      || !Number.isInteger(e.amount) || e.amount < 1)
    || new Set(damageDivision.map(e => e.id)).size !== damageDivision.length
    || damageDivision.reduce((sum, e) => sum + e.amount, 0) !== d.total) return null;
  const {divisionChoice, ...template} = cmd;
  return {...template, damageDivision: damageDivision.map(({id, amount}) => ({id, amount}))};
}
