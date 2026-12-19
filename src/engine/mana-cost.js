/**
 * Parsowanie kosztu many z zapisu Scryfall typu "{1}{W}{B}", "{W/B}{U}", "{2}{W/P}".
 * Zwraca strukturę z generic i listą wymagań kolorowych.
 *
 * Tokeny:
 * - liczba (np. "1", "2", "10") → generic
 * - kolor "W","U","B","R","G" → colored {colors:[W]}
 * - hybryda "W/B" → hybrid {colors:[W,B]} — pip opłacany JEDNYM z kolorów
 *   (CR 107.4e; dokładne, nie uproszczenie)
 * - phyrexian "W/P" → phyrexian {colors:[W]} — pip opłacany {W} ALBO 2 życia
 *   (CR 107.4f/118.9); ścieżki rzutu odejmują pipy opłacone życiem
 *   (`phyrexianPayWithLife`, coloredPipsOf niżej)
 * - "X" → variable: wartość wybiera gracz przy rzucie (CR 107.3a), więc
 *   parser jej nie liczy — ścieżki X dokładają ją same
 *
 * GRANICE KATALOGU (Etap F, polecenie właściciela: reguł kart nieobecnych
 * nie kodujemy, ale opisujemy je jasno w kodzie; strażnik:
 * test/etap-f-2026-09-24-granice-katalogu.test.js):
 * - "{C}" (CR 107.4c: pip bezbarwny płaci się WYŁĄCZNIE maną bezbarwną) —
 *   od Batcha 61/158 (Kozilek's Shrieker) obsługiwany jako WYMAGANIE
 *   (`['C']` w matchColorRequirements → pasuje tylko jednostka bezbarwna `[]`),
 *   co pokrywa koszty ZDOLNOŚCI aktywowanych (`cost: { mana: 1, colors: ['C'] }`)
 *   w walidacji, ofercie i płatności (resources.js woła ten sam predykat).
 *   W KOSZCIE MANY KARTY nadal nieobsługiwany: parseManaCost nie ma kategorii
 *   `colorless`, więc pierwsza karta z {C} na kaflu musi ją dodać (i wtedy
 *   ten wpis zmienić) — pilnuje test/etap-f-2026-09-24-granice-katalogu.test.js.
 * - hybryda mono „{2/W}" (CR 107.4e: {2} ALBO {W}) i phyrexian hybryda
 *   „{W/U/P}" — brak w katalogu; pierwszy nie jest dziś rozpoznawany (token
 *   nieznany = pomijany), drugi traktowany jak phyrexian z OR kolorów.
 * - „{S}" (snow), „{H}" i inne — brak w katalogu; nieznany token jest
 *   pomijany, więc pierwsza taka karta MUSI dostać obsługę razem z wpisem.
 */

import { MANA_COSTS } from '../cards/mana-costs-data.js';
// CR 702.73a — rabat „następny czar [podtyp]" czyta typy stworów przez
// wspólny predykat (changeling jest każdym typem stworów, także w ręce).
import { hasCreatureType, effectiveAbilities } from './permanents.js';
import { attackersAgainstPlayer } from './combat.js';

export function parseManaCost(manaCostStr) {
  if (!manaCostStr) return { generic: 0, colored: [], hybrid: [], phyrexian: [] };
  const tokens = [];
  const regex = /\{([^}]+)\}/g;
  let match;
  while ((match = regex.exec(manaCostStr)) !== null) {
    tokens.push(match[1]);
  }
  let generic = 0;
  const colored = []; // {colors: ['W']}
  const hybrid = []; // {colors: ['W','B']}
  const phyrexian = []; // {colors: ['W']}

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      generic += Number.parseInt(token, 10);
    } else if (token === 'X' || token === 'Y' || token === 'Z') {
      // variable, ignorujemy – może być dowolny
      continue;
    } else if (token === 'C') {
      // CR 107.4c: {C} wymaga many BEZBARWNEJ — w katalogu nie występuje
      // (strażnik granic katalogu); patrz nagłówek pliku, co zrobić, gdy się
      // pojawi. Do tego czasu gałąź nie jest osiągalna z danych kart.
      generic += 1;
    } else if (/^[WUBRG]$/.test(token)) {
      colored.push({ colors: [token] });
    } else if (/^[WUBRG]\/[WUBRG]$/.test(token)) {
      // hybrid np. W/B, W/U
      const parts = token.split('/');
      hybrid.push({ colors: parts });
    } else if (/^[WUBRG]\/P$/.test(token)) {
      // phyrexian np. W/P
      const color = token.split('/')[0];
      phyrexian.push({ colors: [color] });
    } else if (/^[WUBRG]\/[WUBRG]\/P$/.test(token)) {
      // hybrid phyrexian e.g. W/B/P – rzadkie, traktuj jako phyrexian hybrid
      const parts = token.split('/').filter((p) => p !== 'P');
      phyrexian.push({ colors: parts });
    } else {
      // Nieznany token: nieosiągalny z katalogu (strażnik granic katalogu
      // sprawdza każdy koszt w MANA_COSTS). Patrz nagłówek pliku.
    }
  }
  return { generic, colored, hybrid, phyrexian };
}

/**
 * Łączna liczba many potrzebnej (generic + wszystkie kolorowe symbole)
 */
/**
 * Modyfikatory kosztu czarów z permanentów na polu bitwy (CR 601.2f/618,
 * Etherium Sculptor: „Artifact spells you cast cost {1} less to cast").
 * Sumuje `amount` zdolności statycznych z deskryptorem `costModifier`
 * kontrolowanych przez kontrolera rzucanego obiektu, których `spellTypes`
 * pasują do typów rzucanej karty (każdy wymieniony typ musi być na karcie).
 * Zwraca 0, gdy nic nie redukuje. Zdolność żyje na permanencie — znika
 * natychmiast po jego odejściu z pola bitwy (liczona przy każdym odczycie).
 */
/**
 * M158/Batch 39 (Invasion of the Giants III): zużycie jednorazowego rabatu
 * na następny czar podtypu — wywoływane po UDANYM rzucie czaru/permanentu
 * (rabat „the NEXT ... spell" nie zostaje na kolejne zaklęcia).
 */
export function consumePendingSpellDiscount(state, object) {
  if (!state || !object?.controllerId || !(state.pendingSpellDiscounts ?? []).length) return;
  const idx = (state.pendingSpellDiscounts ?? []).findIndex((d) => {
    if (d.playerId !== object.controllerId) return false;
    if (d.subtype != null && !hasCreatureType(object, d.subtype)) return false;
    return (d.amount ?? 0) > 0;
  });
  if (idx === -1) return;
  state.pendingSpellDiscounts = state.pendingSpellDiscounts.filter((_, i) => i !== idx);
}

export function costReductionForSpell(state, object) {
  if (!state || !object?.controllerId) return 0;
  const spellTypes = object.types ?? [];
  let reduction = 0;
  // M158/Batch 39 (Invasion of the Giants III): jednorazowy rabat na następny
  // czar podtypu („The next Giant spell ... costs {2} less") — konsumowany
  // przy udanym rzucie (consumePendingSpellDiscount), wygasa w cleanup.
  for (const discount of state.pendingSpellDiscounts ?? []) {
    if (discount.playerId !== object.controllerId) continue;
    if (discount.subtype != null && !hasCreatureType(object, discount.subtype)) continue;
    reduction += discount.amount ?? 0;
  }
  for (const candidate of state.objects.values()) {
    if (candidate?.zone !== 'battlefield' || candidate.controllerId !== object.controllerId) continue;
    for (const ability of effectiveAbilities(candidate)) {
      const mod = ability?.costModifier;
      if (!mod) continue;
      const required = mod.spellTypes ?? [];
      if (required.length > 0 && !required.every((t) => spellTypes.includes(t))) continue;
      reduction += mod.amount ?? 0;
    }
  }
  return reduction;
}

/**
 * Obniżka kosztu o `reduction` z redukcją WYŁĄCZNIE części generycznej
 * (CR 601.2f — „less to cast" działa na {N}, nie na symbole kolorów):
 * część generyczna bierze się z parseManaCost(MANA_COSTS[cardId]); dla kart
 * spoza słownika (testowe) całość traktowana jest jak generyczna — dotych-
 * czasowa semantyka warunkowej obniżki Metalcraft.
 */
export function reduceGenericCost(cardId, baseCost, reduction) {
  const base = baseCost ?? 0;
  if (!Number.isInteger(reduction) || reduction <= 0) return base;
  const parsed = parseManaCost(MANA_COSTS[cardId] ?? null);
  const genericPart = MANA_COSTS[cardId] != null ? parsed.generic : base;
  const reducible = Math.min(reduction, genericPart);
  return Math.max(0, base - reducible);
}

/**
 * M111 (CR 601.2f): obniżka kosztu przy KOSZCIE ALTERNATYWNYM (escape,
 * flashback, cleave, adventure, bestow). Kolejność wyliczania kosztu to
 * „koszt alternatywny → podwyżki → obniżki", więc modyfikatory z permanentów
 * (Etherium Sculptor) działają także wtedy, gdy gracz NIE płaci kosztu
 * wydrukowanego. Redukujemy wyłącznie część generyczną TEGO kosztu — pipy
 * kolorowe zostają (`colors` opisuje wymagania kolorowe kosztu alternatywnego;
 * gdy deskryptor ich nie niesie, cały koszt liczy się jak generyczny).
 */
/**
 * M113 (CR 601.2f): WARUNKOWA obniżka z samej karty — „this spell costs {1}
 * less to cast if …". Deskryptor (`object.costReduction` dla permanentów,
 * `object.spell.costReduction` dla instant/sorcery) niesie kwotę i warunek;
 * warunki są generyczne (liczba artefaktów, kontrolowany podtyp), nigdy nazwa
 * karty (ADR 0002). Zwraca kwotę obniżki (0, gdy warunek nie zachodzi).
 */
export function conditionalCostReduction(state, object) {
  const descriptor = object?.costReduction ?? object?.spell?.costReduction ?? null;
  if (!descriptor) return 0;
  const condition = descriptor.condition ?? {};
  const amount = descriptor.amount ?? 0;
  const controlled = () => [...(state?.objects?.values?.() ?? [])]
    .filter((candidate) => candidate.zone === 'battlefield' && candidate.controllerId === object.controllerId);
  if (condition.controlsArtifactsAtLeast != null) {
    const artifacts = controlled()
      .filter((c) => c.kind === 'artifact' || (c.types ?? []).includes('Artifact')).length;
    return artifacts >= condition.controlsArtifactsAtLeast ? amount : 0;
  }
  // Affinity (CR 702.41, Steelfin Whale): „This spell costs {1} less to cast
  // for each artifact you control" — obniżka PER ARTEFAKT, nie progowa.
  // `amount` = obniżka za każdy artefakt (zwykle 1). Warunek niesie flagę,
  // więc liczba artefaktów kontrolera mnoży kwotę.
  if (condition.affinityToArtifacts) {
    const artifacts = controlled()
      .filter((c) => c.kind === 'artifact' || (c.types ?? []).includes('Artifact')).length;
    return artifacts * amount;
  }
  // Batch65 (Brine Giant): Affinity for ENCHANTMENTS (CR 702.41 wariant) —
  // „This spell costs {1} less to cast for each enchantment you control."
  // Bliźniak affinityToArtifacts: obniżka per enchantment (także enchantment
  // creatures — typ Enchantment w types).
  if (condition.affinityToEnchantments) {
    const enchantments = controlled()
      .filter((c) => c.kind === 'enchantment' || (c.types ?? []).includes('Enchantment')).length;
    return enchantments * amount;
  }
  // Batch 78 (Huskburster Swarm, BLB #98): „This spell costs {1} less to cast
  // for each creature card you own in exile and in your graveyard." — kształt
  // per-zlicznik jak affinity (CR 702.41), ale źródło zliczania NOWE:
  // karty-stwory WŁASNE w exile + grób LICZONE ŁĄCZNIE. Własność ≠ kontrola
  // (CR 108.3 — przejęcie kontroli nie zmienia właściciela), więc liczymy po
  // `ownerId` (pad do controllerId dla atrap testowych). Obiekt w grobie/exile
  // jest kontrolowany przez właściciela (objects.js: controllerAfterMove),
  // więc w normalnym biegu to jedno i to samo — czytamy ownerId wprost dla
  // precyzji. Tokeny nie są kartami (CR 111.2) — nie liczą się.
  if (condition.affinityToOwnedCreaturesInExileAndGraveyard) {
    const ownedCreatures = [...(state?.objects?.values?.() ?? [])]
      .filter((candidate) => !candidate.isToken
        && (candidate.zone === 'graveyard' || candidate.zone === 'exile')
        && (candidate.kind === 'creature' || (candidate.types ?? []).includes('Creature'))
        && (candidate.ownerId ?? candidate.controllerId) === object.controllerId).length;
    return ownedCreatures * amount;
  }
  // Batch 67 (Sentry Bot): „This spell costs {1} less to cast for each creature
  // attacking you." — obniżka PER stwór atakujący kontrolera czaru, liczona
  // w chwili rzucania (ruling PIP 2024-11-08: po ogłoszeniu rzutu nikt nie
  // może zmienić kosztu — dlatego czytamy stan przy kalkulacji, nie później).
  if (condition.perCreatureAttackingYou) {
    return attackersAgainstPlayer(state, object.controllerId) * amount;
  }
  // Batch 69 (Gnoll War Band, CR 601.2f): „costs {1} less to cast for each
  // opponent who was dealt damage this turn\". Liczymy przeciwników kontrolera
  // czaru, którym zadano obrażenia w tej turze (stan `damageTakenByPlayerThisTurn`,
  // klucz = odbiorca). Opuszczeni gracze (eliminacja) nie są liczeni.
  if (condition.perOpponentDealtDamageThisTurn) {
    const damaged = (state?.players ?? []).filter((pl) => pl.id !== object.controllerId
      && state?.damageTakenByPlayerThisTurn?.[pl.id]).length;
    return damaged * amount;
  }
  if (condition.controlsSubtype != null) {
    const has = controlled().some((c) => hasCreatureType(c, condition.controlsSubtype, state));
    return has ? amount : 0;
  }
  return 0;
}

/**
 * CR 702.66a/66b (Delve): część GENERYCZNA kosztu CAŁKOWITEGO czaru —
 * „For each generic mana in this spell's total cost, you may exile a card from
 * your graveyard rather than pay that mana”, a sama zdolność „applies only
 * after the total cost of the spell with delve is determined”. Limit wygnania
 * NIE jest więc liczbą z wydruku: obniżki (CR 601.2f — modyfikatory z
 * permanentów i warunkowe z samej karty) zmniejszają część generyczną, a
 * efekt zwiększający koszt by ją zwiększył (ruling KTK 2021-03-19: „you can't
 * exile more cards than the generic mana requirement of a spell with delve …
 * unless an effect has increased its cost”). Podwyżek kosztu katalog nie
 * modeluje (ADR 0022 — żadna karta kolekcji ich nie ma), więc wzór obejmuje
 * druk minus obniżki, nigdy poniżej {0} (CR 118.7).
 *
 * JEDNO źródło dla limitu (`delveExileLimit` w spells.js) i dla walidacji obu
 * ścieżek płatności (`castSpell`, `castPermanent`) — klasa L107: bliźniacza
 * reguła policzona dwa razy rozjeżdża się (audyt PR #130, znalezisko B: limit
 * z wydruku pozwalał wygnać więcej, niż wynosił koszt, więc `manaSpent`
 * stawał się ujemny i `spendMana` rzucała RangeError PO wygnaniu kart).
 * Dla kart spoza `MANA_COSTS` (obiekty syntetyczne) cały `manaCost` liczy się
 * jak generyczny — ta sama konwencja co `reduceGenericCost`.
 */
export function delveGenericMana(state, object) {
  const costStr = MANA_COSTS[object?.cardId] ?? null;
  const printed = costStr != null ? parseManaCost(costStr).generic : (object?.manaCost ?? 0);
  const reduction = Math.max(0, costReductionForSpell(state, object) + conditionalCostReduction(state, object));
  return Math.max(0, printed - Math.min(reduction, printed));
}

export function reduceAlternativeCost(state, object, totalCost, colors = []) {
  const base = totalCost ?? 0;
  const reduction = costReductionForSpell(state, object);
  if (!Number.isInteger(reduction) || reduction <= 0) return base;
  const generic = Math.max(0, base - (colors?.length ?? 0));
  return Math.max(0, base - Math.min(reduction, generic));
}

export function totalManaNeeded(parsed) {
  return parsed.generic + parsed.colored.length + parsed.hybrid.length + parsed.phyrexian.length;
}

/**
 * Pip(y) kolorowe kosztu karty (colored + hybrid + phyrexian po odjęciu symboli
 * opłaconych życiem) — lista zbiorów kolorów. Puste, gdy karta bez danych
 * kosztu albo bez kolorowych symboli. Używane do konsumpcji/pokrycia kolorowej
 * puli many (spendMana, canPayColoredCost, kreator).
 */
export function coloredPipsOf(cardId, phyrexianPayWithLife = 0) {
  const parsed = parseManaCost(MANA_COSTS[cardId] ?? null);
  if (!parsed) return [];
  const lifePaid = Math.max(0, Math.min(phyrexianPayWithLife, parsed.phyrexian.length));
  return [
    ...parsed.colored.map((group) => [...group.colors]),
    ...parsed.hybrid.map((group) => [...group.colors]),
    ...parsed.phyrexian.slice(lifePaid).map((group) => [...group.colors]),
  ];
}

/**
 * Czy JEDNOSTKA many `unit` (tablica kolorów, jakie może opłacić jako pip)
 * pokrywa pip o wymaganych kolorach `colors`?
 *
 * `['C']` = pip bezbarwny (CR 107.4c): opłaca go WYŁĄCZNIE jednostka bezbarwna
 * (`[]`, np. mana Eldrazi Sciona albo źródła produkującego {C}) — kolorowe
 * źródło nie może zapłacić {C} ani odwrotnie. Dla pozostałych wymagań działa
 * przecięcie zbiorów kolorów (jednostka dwubarwna ['U','R'] opłaca U lub R).
 */
export function unitCoversRequirement(unit, colors) {
  if (colors.includes('C')) return unit.length === 0;
  return colors.some((c) => unit.includes(c));
}

/**
 * Zbiór kolorów jako lista wymagań JEDNOKOLOROWYCH — kształt, którego
 * oczekuje `unitCoversAnyRequirement` w filtrach „czy to źródło w ogóle
 * pasuje do któregokolwiek pipa" (auto-tap w resources.js).
 *
 * Po co osobna funkcja (audyt PR #146, zn. F1, klasa L41/L48): mapowanie
 * `[...zbiór].map((c) => [c])` było wpisane ręcznie przy każdym wywołaniu,
 * a obok żyły cztery ręczne kopie starego predykatu
 * `srcColors.some((c) => reqColors.has(c))`, który dla źródła BEZBARWNEGO
 * (pusty zbiór kolorów) nie zachodzi nigdy — to dokładnie błąd F6 z PR #145
 * (`{C}` nie dało się zapłacić z „{T}: Add {C}"). Jedna funkcja = jedno
 * miejsce, w którym wiadomo, że bezbarwne źródło łapie pip {C}
 * (CR 107.4c), a hybryda {R/G} pozostaje opłacalna jednym ze swoich
 * kolorów (CR 107.4e).
 */
export function singleColorRequirements(colors) {
  return [...colors].map((c) => [c]);
}

/**
 * Czy jednostka `unit` pokrywa CHOCIAŻ JEDNO z wymagań `requirements`.
 * Wołający używają tego jako filtra „czy warto w ogóle tapnąć to źródło pod
 * te pipy" (auto-tap w resources.js) — dla wymagań czysto kolorowych jest to
 * dokładnie stare `reqColors.has(kolor)`, a dla {C} włącza jednostki bezbarwne.
 */
export function unitCoversAnyRequirement(unit, requirements) {
  return requirements.some((colors) => unitCoversRequirement(unit, colors));
}

/**
 * Czy lista jednostek many (każda = tablica kolorów, jakie może opłacić jako
 * pip; [] = tylko generic) pokryje WSZYSTKIE pip(y) kolorowe — każde wymaganie
 * dopasowane do innej jednostki o przecinającym się zbiorze kolorów.
 * Pełna MtG-poprawność: dwubarwna jednostka ['U','R'] opłaca U lub R, nie G.
 *
 * Zgłoszenie właściciela F3 (2026-11-21, „gra wisi po auto-pass"): stary
 * backtracking przy NIEDOPASOWANIU (wymagań więcej niż jednostek kryjących)
 * enumerował PERMUTACJE jednostek — silnia: 13! ≈ 6×10^9 kroków. Tak wisiała
 * pętla `feasibleX` czarów X (Consume Spirit {X}{1}{B}): co pyta
 * canPayColoredCost o rosnący X, aż pipy przekroczą jednostki i backtrack
 * ruszał w silnię (playerView nie wracał >100 s; jedyny problematyczny z 175
 * czarów). Zasada właściciela: sprawdzamy TYLKO, czy dopasowanie ISTNIEJE —
 * algorytm Kuhna (dopasowanie rozszerzające, O(wymagania × jednostki ×
 * krawędzie)), nigdy zbiór permutacji. Kolejność wymagań od najbardziej
 * restrykcyjnych zostaje (determinizm ADR 0005).
 */
export function matchColorRequirements(units, requirements) {
  if (requirements.length === 0) return true;
  const order = requirements
    .map((colors, index) => ({ colors, index }))
    .sort((a, b) => a.colors.length - b.colors.length);
  const covers = order.map(({ colors }) =>
    units.map((u, i) => (unitCoversRequirement(u, colors) ? i : -1)).filter((i) => i >= 0));
  // reqForUnit[i] = indeks wymagania przypisanego do jednostki i (-1 = wolna).
  // Przy kolizji jednostka MOŻE zostać przepisana innemu wymaganiu przez
  // ścieżkę rozszerzającą — to jest dokładne sprawdzenie dopasowania pełnego
  // (graf bipartytny), bez enumerowania permutacji jednostek.
  const reqForUnit = new Array(units.length).fill(-1);
  const tryAssign = (pos, seen) => {
    for (const i of covers[pos]) {
      if (seen[i]) continue;
      seen[i] = true;
      if (reqForUnit[i] === -1 || tryAssign(reqForUnit[i], seen)) {
        reqForUnit[i] = pos;
        return true;
      }
    }
    return false;
  };
  for (let pos = 0; pos < order.length; pos += 1) {
    if (!tryAssign(pos, new Array(units.length).fill(false))) return false;
  }
  return true;
}
