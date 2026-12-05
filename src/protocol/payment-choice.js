/** Deskryptor płatności tapnięciem (convoke CR 702.51a, improvise CR 702.126a).
 *
 * Decyzja właściciela (2026-12-04, „Wszystkie te miejsca napraw”): silnik nie
 * wylicza podzbiorów stworów/artefaktów (dawniej do 64/32 wariantów — także
 * ucinanie). Oferta niesie JEDNO wykonywalne ziarno (pole płatności z
 * pierwszym znalezionym legalnym wyborem) oraz pulę:
 *   paymentChoice: {
 *     field: 'convokePayments' | 'improvisePayments',
 *     candidates: [{ id, colors }],   // kolory = tylko te z kosztu (convoke)
 *     total,                          // koszt całkowity (CR 601.2f)
 *     requirements: [[kolor, …], …],  // pipy kolorowe kosztu całkowitego
 *     max,                            // ile najwyżej tapnięć
 *   }
 * Kontroler wybiera ZBIÓR źródeł z kryteriów per element; przypisanie kolorów
 * zbioru do pipów to jedno dopasowanie (algorytm Kuhna — sprawdzenie jednego
 * wariantu, nie lista wariantów). Silnik waliduje wyłącznie wysłaną płatność.
 * Czysty opis: bez stanu gry (pula to własne permanenty gracza).
 */
import { targetCommandForSelection, targetPrefixFits } from './target-choice.js';

const FIELD_ID = { convokePayments: 'creatureId', improvisePayments: 'artifactId' };

/**
 * Dopasowanie jednostek kolorowych do RÓŻNYCH pipów (CR 702.51a: tapnięty
 * stwór płaci {1} albo JEDNĄ manę swojego koloru). `colorsPerUnit[i]` to
 * kolory, którymi jednostka może zapłacić; zwraca `{ pipOfUnit, uncovered }`
 * — indeks pipa dla każdej jednostki (-1 = bez pipa) i pipy niepokryte.
 * Maksymalne dopasowanie ścieżkami rozszerzającymi (Kuhn), deterministyczne
 * (kolejność jednostek i pipów jak na wejściu).
 */
export function matchUnitsToPips(colorsPerUnit, requirements) {
  const unitOfPip = new Array(requirements.length).fill(-1);
  const pipOfUnit = new Array(colorsPerUnit.length).fill(-1);
  const fits = (unit, pip) => (colorsPerUnit[unit] ?? []).some((color) => requirements[pip].includes(color));
  const tryUnit = (unit, seen) => {
    for (let pip = 0; pip < requirements.length; pip += 1) {
      if (seen[pip] || !fits(unit, pip)) continue;
      seen[pip] = true;
      if (unitOfPip[pip] === -1 || tryUnit(unitOfPip[pip], seen)) {
        unitOfPip[pip] = unit;
        pipOfUnit[unit] = pip;
        return true;
      }
    }
    return false;
  };
  for (let unit = 0; unit < colorsPerUnit.length; unit += 1) {
    if ((colorsPerUnit[unit] ?? []).length > 0) tryUnit(unit, new Array(requirements.length).fill(false));
  }
  const uncovered = requirements.filter((_, pip) => unitOfPip[pip] === -1);
  return { pipOfUnit, uncovered };
}

/** Płatność dla wybranego zbioru źródeł albo null (członkostwo, liczba, bez
 * powtórzeń, część generyczna). Convoke: kolory z dopasowania, reszta {1}. */
export function paymentsForSelection(d, ids) {
  if (!d || !FIELD_ID[d.field] || !Array.isArray(ids) || ids.length < 1 || ids.length > d.max
    || new Set(ids).size !== ids.length) return null;
  const byId = new Map(d.candidates.map((c) => [c.id, c]));
  if (ids.some((id) => !byId.has(id))) return null;
  const genericSlots = Math.max(0, d.total - d.requirements.length);
  if (d.field === 'improvisePayments') {
    return ids.length <= genericSlots ? ids.map((artifactId) => ({ artifactId })) : null;
  }
  const colors = ids.map((id) => byId.get(id).colors ?? []);
  const { pipOfUnit } = matchUnitsToPips(colors, d.requirements);
  const payments = ids.map((creatureId, i) => {
    const pip = pipOfUnit[i];
    const color = pip < 0 ? 'generic' : colors[i].find((c) => d.requirements[pip].includes(c));
    return { creatureId, color };
  });
  const generic = payments.filter((p) => p.color === 'generic').length;
  return generic <= genericSlots && ids.length <= d.total ? payments : null;
}

/** Komenda z wybranym zbiorem, bez deskryptora; null, gdy zbiór nie pasuje. */
export function paymentCommandForSelection(cmd, ids) {
  const d = cmd?.paymentChoice;
  const payments = paymentsForSelection(d, ids);
  if (!payments) return null;
  const { paymentChoice, ...template } = cmd;
  return { ...template, [d.field]: payments };
}

/** Identyfikatory źródeł zapłaconej komendy (ziarno albo zbudowana). */
export function paymentSourceIds(cmd) {
  return [
    ...(cmd?.convokePayments ?? []).map((p) => p?.creatureId),
    ...(cmd?.improvisePayments ?? []).map((p) => p?.artifactId),
  ].filter((id) => typeof id === 'string');
}

/**
 * Część kosztu do zapłaty maną po tapnięciach: kwota i pipy niepokryte. Ta
 * sama arytmetyka co walidacja silnika (`convokeRemainingCost`). Null, gdy
 * płatność nie pasuje do kosztu.
 */
export function remainingAfterPayments(total, requirements, cmd) {
  const convoke = cmd?.convokePayments ?? [];
  const improvise = cmd?.improvisePayments ?? [];
  const colored = convoke.filter((p) => p?.color && p.color !== 'generic');
  const genericSlots = Math.max(0, total - requirements.length);
  if (convoke.length - colored.length + improvise.length > genericSlots) return null;
  const { pipOfUnit, uncovered } = matchUnitsToPips(colored.map((p) => [p.color]), requirements);
  if (pipOfUnit.some((pip) => pip < 0)) return null;
  const amount = total - convoke.length - improvise.length;
  return amount < 0 ? null : { amount, requirements: uncovered };
}

const paymentBinomial = (n, k) => {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i += 1) r = (r * (n - k + i)) / i;
  return Math.round(r);
};

/** Liczba zbiorów 1..max z puli (waga losowania; arytmetyka, bez listy). */
export function paymentCommandCount(cmd) {
  const d = cmd?.paymentChoice;
  if (!d) return 1;
  let n = 0;
  for (let k = 1; k <= d.max; k += 1) n += paymentBinomial(d.candidates.length, k);
  return n;
}

/** Zbiór o pozycji `rank` wirtualnej listy (k rosnąco, leksykograficznie po
 * kolejności puli) jako komenda albo null (np. za dużo {1} przy convoke). */
export function paymentCommandAt(cmd, rank) {
  const d = cmd?.paymentChoice;
  if (!d || !Number.isInteger(rank) || rank < 0) return null;
  const n = d.candidates.length;
  let r = rank;
  for (let k = 1; k <= d.max; k += 1) {
    const block = paymentBinomial(n, k);
    if (r >= block) { r -= block; continue; }
    const picked = [];
    let start = 0;
    for (let slot = 0; slot < k; slot += 1) {
      for (let i = start; i < n; i += 1) {
        const rest = paymentBinomial(n - i - 1, k - slot - 1);
        if (r < rest) { picked.push(d.candidates[i].id); start = i + 1; break; }
        r -= rest;
      }
    }
    return paymentCommandForSelection(cmd, picked);
  }
  return null;
}

/**
 * Koszt „Sacrifice a green creature, a white creature, and a blue creature”
 * (Angel's Herald): `sacrificeChoice` ma kształt deskryptora celów
 * (`slots` = pula per kolor, `words` = jedno słowo → stwory różne), więc
 * pozycje sprawdza ten sam protokół co cele (`target-choice.js`) na komendzie
 * cieniu. Zwraca komendę z `sacrificeCreatureIds`, bez deskryptora; null,
 * gdy wybór nie pasuje do pul.
 */
export function sacrificeCommandForSelection(cmd, ids) {
  const d = cmd?.sacrificeChoice;
  if (!d || !Array.isArray(ids) || ids.some((id) => id == null)) return null;
  const shadow = targetCommandForSelection({ targets: cmd.sacrificeCreatureIds ?? [], targetChoice: d }, ids);
  if (!shadow) return null;
  const { sacrificeChoice, ...template } = cmd;
  return { ...template, sacrificeCreatureIds: shadow.targets };
}

/** Czy prefiks wyboru ofiar da się dokończyć (jak `targetPrefixFits`). */
export function sacrificePrefixFits(d, prefix) {
  return targetPrefixFits(d, prefix);
}
