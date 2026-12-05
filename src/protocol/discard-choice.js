/** Deskryptor wyboru kart odrzucanych jako koszt dodatkowy (CR 601.2h).
 *
 * Decyzja właściciela (2026-12-04, „Wszystkie te miejsca napraw”): silnik nie
 * wylicza kombinacji N kart z ręki. Oferta niesie JEDNO wykonywalne ziarno
 * (`discardCardIds` = pierwsze `count` kandydatów) oraz pulę i liczbę:
 *   discardChoice: { candidateIds: string[], count: number }
 * Kontroler buduje wybór z kryteriów per karta, a silnik waliduje tylko
 * wysłaną listę (`validateDiscardCostChoice` / walidacja `castSpell`).
 * Czysty opis: bez stanu gry i bez wiedzy ukrytej (pula to własna ręka).
 */

/** Ziarno: pierwsze `count` kandydatów albo null, gdy puli nie starcza. */
export function discardChoiceSeed(candidateIds, count) {
  if (!Array.isArray(candidateIds) || !Number.isInteger(count) || count < 1
    || candidateIds.length < count) return null;
  return {
    discardCardIds: candidateIds.slice(0, count),
    discardChoice: { candidateIds: [...candidateIds], count },
  };
}

/** Komenda z wybranymi kartami, bez deskryptora; null, gdy wybór nie pasuje
 * do puli (członkostwo, liczba, bez powtórzeń). Legalność wobec bieżącego
 * stanu rozstrzyga execute. */
export function discardCommandForSelection(cmd, discardCardIds) {
  const d = cmd?.discardChoice;
  if (!d || !Array.isArray(discardCardIds) || discardCardIds.length !== d.count
    || new Set(discardCardIds).size !== discardCardIds.length
    || discardCardIds.some((id) => !d.candidateIds.includes(id))) return null;
  const { discardChoice, ...template } = cmd;
  return { ...template, discardCardIds: [...discardCardIds] };
}
