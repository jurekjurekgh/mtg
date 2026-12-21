import { nextTimestamp } from './timestamps.js';
import { event } from '../protocol/types.js';
import { remainingAfterPayments, matchUnitsToPips } from '../protocol/payment-choice.js';
import { moveObjectDirectly, modalFacePatch } from './objects.js';
import { deathZoneFor } from './zones.js';
import { effectiveAbilities, effectiveKeywords, untapControlled, hasFlashPermission, grantedFlashGrant, tapObject } from './permanents.js';
import { bestowedTypeLine, bestowedSpellCharacteristics, effectiveProtectionFromColors, isProtectedFromSource } from './attachments.js';
import { addCounter } from './counters.js';
import { changeLife } from './players.js';
import { MANA_COSTS } from '../cards/mana-costs-data.js';
import { parseManaCost, costReductionForSpell, conditionalCostReduction, reduceGenericCost, reduceAlternativeCost, matchColorRequirements, coloredPipsOf, consumePendingSpellDiscount, delveGenericMana, unitCoversRequirement, unitCoversAnyRequirement, singleColorRequirements } from './mana-cost.js';
import { allControlledManaSources, getSourceForObject, manaUnitKey, treasureManaAbilityOf, ANY_COLOR_MANA } from './mana-sources.js';
import { effectiveSubtypes, entersUntappedOverride } from './permanents.js';
import { canPlayByImpulseFromExile, isFreeImpulseCast, plottedTurnReached, warpTurnReached } from './impulse-window.js';
import { canCastByLinkedExilePermission } from './linked-exile-cast.js';
import { availablePurposeRestrictedUnits, blockedPurposeRestrictedCount, normalizeSpendOnly, purposeAllowsSpendOnly, spendOnlyPurposeKey } from './mana-restrictions.js';

/** Idempotentna inicjalizacja zasobów; createGameState wykonuje ją automatycznie. */
export function initializeResources(state) {
  for (const player of state.players) {
    player.mana = 0;
    // KOLOROWA PULA many: mapa jednostek po profilu kolorów (klucz =
    // manaUnitKey, np. 'U', 'UR', 'WUBRG' dowolny, '' bezbarwna). Suma wartości
    // == player.mana. player.mana zostaje liczbą (total) dla amount/widoku.
    player.manaPool = {};
    // M214: pula many OGRANICZONEJ drukiem (Powerstone — „only to cast
    // artifact spells") trzymana OSOBNO, po tym samym profilu kolorów.
    // Wcześniej ograniczenie było wyłącznie licznikiem `artifactOnlyMana`
    // rozliczanym PO zapłacie — consumeManaPool nie znała pochodzenia
    // jednostek i wydawała manę Powerstone na generic czaru nie-artefaktowego,
    // a licznik zostawał wiszący na zwykłej {W} (producibleMana dla legalnego
    // czaru spadała do 0 mimo many w puli). Osobna mapa = pochodzenie jest
    // znane od wejścia do puli (CR 106 / druk Powerstone).
    player.restrictedPool = {};
    // Restricted mana with a set of explicit eligible purposes (for example
    // enchantment spells OR turning a permanent face up).
    player.purposeRestrictedPool = {};
    // Pula many pochodzącej ze Skarbów (Marut: „mana from a Treasure was
    // spent to cast it"). Zeruje się razem z maną na starcie tury.
    player.treasureMana = 0;
    // Kolory jednostek many skarbowej leżących w puli (audyt PR #93, tura 3):
    // `treasureAltCost` nie może zakładać „dowolnego koloru" z litery — pyta o
    // to, co faktycznie wyprodukowano. Unia, nie wielość: rozliczenie częściowe
    // zostawia ją do wyczerpania licznika `treasureMana`.
    player.treasureManaColors = [];
    player.artifactOnlyMana = 0;
    player.landPlays = 1;
  }
  return state;
}

export function addMana(state, playerId, amount, { colors = ANY_COLOR_MANA, fromTreasure = false, spendOnly = null } = {}) {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError('Mana musi być nieujemną liczbą całkowitą');
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player) throw new Error('Nieznany gracz');
  if (!player.manaPool) player.manaPool = {};
  player.mana += amount;
  // KOLOROWA PULA: jednostka many niesie profil kolorów (colors). Default
  // (brak colors) = dowolny kolor — wygoda TESTÓW (realna gra ZAWSZE podaje
  // jawny colors z tapLandForMana/efektów; jawne colors:[] = bezbarwna).
  const key = manaUnitKey(colors);
  const normalizedSpendOnly = normalizeSpendOnly(spendOnly);
  if (spendOnly != null && normalizedSpendOnly == null) {
    throw new TypeError(`Nieobsługiwane ograniczenie many: ${JSON.stringify(spendOnly)}`);
  }
  // M214: Powerstone stays in its compatibility pool; other restrictions are
  // kept in separate purpose buckets so different restrictions can coexist.
  if (normalizedSpendOnly === 'artifact') {
    player.restrictedPool[key] = (player.restrictedPool[key] ?? 0) + amount;
  } else if (Array.isArray(normalizedSpendOnly)) {
    const purposeKey = spendOnlyPurposeKey(normalizedSpendOnly, colors);
    player.purposeRestrictedPool ??= {};
    player.purposeRestrictedPool[purposeKey] = (player.purposeRestrictedPool[purposeKey] ?? 0) + amount;
  } else {
    player.manaPool[key] = (player.manaPool[key] ?? 0) + amount;
  }
  // Mana wytworzona przez Skarb jest identyfikowalna w puli (CR 106 i Marut) —
  // śledzimy ją oddzielnym licznikiem, żeby spendMana mogła ją wydać w sposób
  // jawny dla efektów „if mana from a Treasure was spent".
  if (fromTreasure && amount > 0) {
    player.treasureMana = (player.treasureMana ?? 0) + amount;
    // Razem z licznikiem idą kolory (unia) — patrz `treasureManaColors` wyżej.
    const kolory = new Set(player.treasureManaColors ?? []);
    for (const color of colors ?? []) kolory.add(color);
    player.treasureManaColors = [...kolory];
  }
  // M201 (znalezisko #3): mana OGRANICZONA drukiem (Powerstone — „only to cast
  // artifact spells") musi być rozpoznawalna także PO trafieniu do puli:
  // gracz może tapnąć źródło ręcznie (kreator many), a dopiero potem wybrać
  // czar. Licznik działa jak `treasureMana` — jedna rodzina rozwiązania.
  if (spendOnly === 'artifact' && amount > 0) {
    player.artifactOnlyMana = (player.artifactOnlyMana ?? 0) + amount;
  }
  const e = event('mana_changed', { playerId, amount, total: player.mana, colors, fromTreasure: Boolean(fromTreasure), spendOnly: spendOnly ?? null });
  state.events.push(e);
  return e;
}

/** Rozwija kolorową pulę do listy jednostek (każda = tablica kolorów do pip). */
export function expandManaPool(manaPool) {
  const units = [];
  for (const [key, count] of Object.entries(manaPool ?? {})) {
    const colors = key === '' ? [] : key.split('');
    for (let i = 0; i < count; i += 1) units.push(colors);
  }
  return units;
}

/**
 * Współdzielony rdzeń (bramka = finansowanie, L48): przypisanie pipów do
 * jednostek (pozycja wymagania -> indeks jednostki) albo null. Traversal
 * VERBATIM dawnego consumeManaPool.matchPips (pozycje po kolei, jednostki po
 * kolei, first-fit) — bramka-symulacja zużywa DOKŁADNIE te jednostki, które
 * zje finansowanie (ta sama kolejność = ten sam wynik, deterministycznie).
 */
function matchPipAssignment(units, requirements) {
  const n = units.length;
  const used = new Array(n).fill(false);
  const assign = new Array(requirements.length).fill(-1);
  const walk = (pos) => {
    if (pos >= requirements.length) return true;
    for (let i = 0; i < n; i += 1) {
      if (used[i]) continue;
      // Predykat WSPÓLNY z matchColorRequirements — inaczej bramka mówi TAK,
      // a płatność rzuca „Brak kolorowej many w puli" (m.in. pip bezbarwny
      // {C}: jednostka bezbarwna [] opłaca go, kolorowa nie; CR 107.4c).
      if (unitCoversRequirement(units[i], requirements[pos])) {
        used[i] = true;
        assign[pos] = i;
        if (walk(pos + 1)) return true;
        used[i] = false;
        assign[pos] = -1;
      }
    }
    return false;
  };
  return walk(0) ? assign : null;
}

/**
 * Współdzielony komparator generic (jw.): jednostki ograniczone NA PIERW
 * (nie zalegają), kolory chronione NA KOŃCU (nie zjadamy pipów płatności),
 * potem od najmniej kolorowych (bezb. najpierw). Verbatim dawnego sortu.
 *
 * `preserveReqs` to WYMAGANIA (`singleColorRequirements(zbiór kolorów)`), nie
 * zbiór kolorów: „chronione" znaczy „opłaca któryś z chronionych pipów", a to
 * pyta wspólny predykat. Ręczne `unit.some((c) => preserved.has(c))` nie
 * widziało jednostki BEZBARWNEJ (`[]`), więc przy chronionym `{C}` rezerwa
 * pod pip bezbarwny była zjadana jako pierwsza (audyt PR #146, U1/F1 — ta sama
 * klasa co F6 z PR #145; CR 107.4c).
 */
function compareGenericConsume(units, freeLen, preserveReqs, a, b, colorPlan = null) {
  const ra = a >= freeLen ? 0 : 1;
  const rb = b >= freeLen ? 0 : 1;
  if (ra !== rb) return ra - rb;
  const pa = unitCoversAnyRequirement(units[a], preserveReqs) ? 1 : 0;
  const pb = unitCoversAnyRequirement(units[b], preserveReqs) ? 1 : 0;
  if (pa !== pb) return pa - pb;
  // O-2 audytu PR #176 (Converge, CR 207.2c): gdy czar liczy KOLORY wydanej
  // many, kolejność schodzenia z puli jest częścią strategii płatności
  // (CR 601.2h — gracz wybiera, którą manę wydaje): najpierw kolor JESZCZE
  // niepoliczony, potem kolor już zużyty na pip, na końcu bezbarwna
  // (bezbarwna nie daje koloru — CR 106.1a). Bez planu kolorów zachowanie
  // sprzed zmiany (bezb. najpierw), żeby Adamant i zwykłe rzuty nie drgnęły.
  if (colorPlan) {
    const rank = (unit, other) => {
      const key = manaUnitKey(unit);
      const colors = Array.from(String(key)).filter((c) => !other.has(c));
      if (colors.length > 0 && unit.length === 1) return 0;
      if (unit.length >= 2) return 1;
      if (unit.length === 1) return 2;
      return 3;
    };
    const sa = rank(units[a], colorPlan.spent);
    const sb = rank(units[b], colorPlan.spent);
    if (sa !== sb) return sa - sb;
    return units[a].length - units[b].length;
  }
  return units[a].length - units[b].length;
}

/**
 * Współdzielny warunek (2''): pula sprzed finansowania kryje pipy i ma
 * costTotal jednostek POZA chronionymi kolorami wymagań — konsumpcja zje
 * WYŁĄCZNIE niechronione, świeże tapnięcia zbędne. Ten sam predykat w bramce
 * i w finansowaniu (ten sam wynik, deterministycznie).
 */
function poolPaysFreelyFor(prePool, pipReqs, costTotal, preserveReqs) {
  return matchColorRequirements(prePool, pipReqs)
    && prePool.filter((unit) => !unitCoversAnyRequirement(unit, preserveReqs)).length >= costTotal;
}

/**
 * Maksymalna liczba pipów, które jednostki puli pokrywają W DOPASOWANIU (każdy
 * pip dostaje osobną jednostkę, augmenting path). Miara dla wyboru koloru.
 */
function maxPipsCovered(units, pipReqs) {
  const owner = new Array(units.length).fill(-1);
  const augment = (r, seen) => {
    for (let u = 0; u < units.length; u += 1) {
      if (seen[u] || !unitCoversRequirement(units[u], pipReqs[r])) continue;
      seen[u] = true;
      if (owner[u] === -1 || augment(owner[u], seen)) {
        owner[u] = r;
        return true;
      }
    }
    return false;
  };
  let count = 0;
  for (let r = 0; r < pipReqs.length; r += 1) {
    if (augment(r, new Array(units.length).fill(false))) count += 1;
  }
  return count;
}

/** Czy produkcja źródła zwiększa dopasowanie many do brakujących pipów? */
function manaUnitsImprovePipCoverage(poolUnits, producedUnits, requirements) {
  if (!Array.isArray(producedUnits) || producedUnits.length === 0) return false;
  return maxPipsCovered([...poolUnits, ...producedUnits], requirements)
    > maxPipsCovered(poolUnits, requirements);
}

/**
 * Pierwszy kolor pipa z deficytem w puli (kolejność wymagań) — grant tapany
 * w finansowanie bierze TEN kolor (bramka i tapCostedManaSource liczą go tak
 * samo, więc wybór jest identyczny).
 */
function firstUncoveredPipColor(poolUnits, pipReqs) {
  // L48 (seed 3035, crash `Brak kolorowej many`): wybór koloru musi patrzeć na DOPASOWANIE, nie na
  // licznik per kolor. Jednostka wyboru [W,U,R,G] (wyspa z zewnętrznym grantem) liczyła się jako
  // pokrywająca W, R i G naraz — licznik nie widział deficytu R/G, zwracał null, a Skarb szedł na
  // pierwszy kolor (W). Płatność rzucała PO tapnięciu źródeł. Teraz: pierwszy kolor pipa, który
  // podnosi maksymalne pokrycie puli.
  const base = maxPipsCovered(poolUnits, pipReqs);
  for (const req of pipReqs) {
    for (const c of req) {
      if (!['W', 'U', 'B', 'R', 'G'].includes(c)) continue;
      if (maxPipsCovered([...poolUnits, [c]], pipReqs) > base) return c;
    }
  }
  for (const req of pipReqs) {
    for (const c of req) {
      // Grant lądu produkuje manę KOLOROWĄ (backtracking po WUBRG w
      // planGrantManaColors) — pip bezbarwny {C} (CR 107.4c) nie ma tu czego
      // szukać, więc nie zwracamy go jako koloru grantu.
      if (!['W', 'U', 'B', 'R', 'G'].includes(c)) continue;
      const need = pipReqs.filter((r) => r.includes(c)).length;
      const have = poolUnits.filter((u) => u.includes(c)).length;
      if (have < need) return c;
    }
  }
  return null;
}

/**
 * Dopasowanie z grantową elastycznością: nietapnięte lądy-grantowe to jednostki
 * WYBORU (n kopii JEDNEGO koloru — Nature's Embrace: dwa many jednego koloru),
 * backtracking po kolorach jak planGrantManaColors (sprzężone, nie osobno).
 */
function matchPipsWithGrantFlex(units, grants, requirements) {
  if (grants.length === 0) return matchColorRequirements(units, requirements);
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  const tryAssign = (idx) => {
    if (idx >= grants.length) return matchColorRequirements(units, requirements);
    for (const c of COLORS) {
      for (let i = 0; i < grants[idx].n; i += 1) units.push([c]);
      const ok = tryAssign(idx + 1);
      for (let i = 0; i < grants[idx].n; i += 1) units.pop();
      if (ok) return true;
    }
    return false;
  };
  return tryAssign(0);
}

/**
 * Dobór many do czaru liczącego kolory: minimalny koszt przepływu przez
 * jednostki → kolory → pipy/część generyczną. Pierwsza jednostka danego
 * koloru ma premię większą niż wszystkie preferencje zachowania many razem;
 * kolejne już jej nie mają. Dzięki temu dobór pipów i generic jest wspólny:
 * nie zużywamy elastycznej jednostki na pip, jeśli można ją wydać w nowym
 * kolorze na generic. Bezbarwna jest osobnym węzłem, bez premii.
 *
 * Przepływ zwrotny pozwala przestawić wcześniejsze decyzje. Węzły pipów mają
 * pojemność 1, a generic dokładnie amount - requirements.length, więc pełny
 * przepływ jest zarazem legalną płatnością, nigdy nadpłatą. Tie-break zachowuje
 * preferencję zużycia many ograniczonej i oszczędzania chronionych kolorów.
 */
function maximizeColorPayment(units, requirements, amount, freeLen, preserveReqs) {
  if (amount < requirements.length || amount > units.length) return null;
  const colorKeys = ['W', 'U', 'B', 'R', 'G', 'C'];
  const source = 0;
  const firstUnit = 1;
  const firstColorIn = firstUnit + units.length;
  const firstColorOut = firstColorIn + colorKeys.length;
  const firstPip = firstColorOut + colorKeys.length;
  const generic = firstPip + requirements.length;
  const sink = generic + 1;
  const graph = Array.from({ length: sink + 1 }, () => []);
  const addEdge = (from, to, capacity, cost) => {
    const forward = { to, rev: graph[to].length, capacity, cost };
    const reverse = { to: from, rev: graph[from].length, capacity: 0, cost: -cost };
    graph[from].push(forward);
    graph[to].push(reverse);
    return forward;
  };
  const unitEdges = [];
  const pipEdges = [];
  const reward = amount * (amount + 2) + 1;
  for (let i = 0; i < units.length; i += 1) {
    const preserve = unitCoversAnyRequirement(units[i], preserveReqs) ? 1 : 0;
    const free = i < freeLen ? amount + 1 : 0;
    const selected = addEdge(source, firstUnit + i, 1, free + preserve);
    const colors = units[i].length ? units[i] : ['C'];
    const choices = colors.map((color) => ({
      color, edge: addEdge(firstUnit + i, firstColorIn + colorKeys.indexOf(color), 1, 0),
    }));
    unitEdges.push({ selected, choices });
  }
  colorKeys.forEach((color, index) => {
    if (color !== 'C') addEdge(firstColorIn + index, firstColorOut + index, 1, -reward);
    addEdge(firstColorIn + index, firstColorOut + index, amount, 0);
    requirements.forEach((requirement, pip) => {
      if (unitCoversRequirement(color === 'C' ? [] : [color], requirement)) {
        pipEdges.push({ color, pip, edge: addEdge(firstColorOut + index, firstPip + pip, 1, 0) });
      }
    });
    addEdge(firstColorOut + index, generic, amount, 0);
  });
  requirements.forEach((_, pip) => addEdge(firstPip + pip, sink, 1, 0));
  addEdge(generic, sink, amount - requirements.length, 0);
  for (let flow = 0; flow < amount; flow += 1) {
    // Bellman-Ford obsługuje ujemną premię i krawędzie zwrotne; liczba kolorów
    // jest stała (5), a rozmiar sieci ogranicza rozmiar bieżącej puli many.
    const distance = new Array(graph.length).fill(Infinity);
    const previous = new Array(graph.length).fill(null);
    distance[source] = 0;
    for (let pass = 0; pass < graph.length - 1; pass += 1) {
      let changed = false;
      for (let from = 0; from < graph.length; from += 1) {
        if (!Number.isFinite(distance[from])) continue;
        for (let e = 0; e < graph[from].length; e += 1) {
          const edge = graph[from][e];
          if (edge.capacity <= 0 || distance[edge.to] <= distance[from] + edge.cost) continue;
          distance[edge.to] = distance[from] + edge.cost;
          previous[edge.to] = [from, e];
          changed = true;
        }
      }
      if (!changed) break;
    }
    if (!previous[sink]) return null;
    for (let node = sink; node !== source;) {
      const [from, e] = previous[node];
      const edge = graph[from][e];
      edge.capacity -= 1;
      graph[node][edge.rev].capacity += 1;
      node = from;
    }
  }
  // Po przejściu przez wspólny węzeł koloru dowolna jednostka tego samego
  // koloru może płacić jego pip. Odtwarzamy role, by zachować dotychczasowy
  // kontrakt profili WUBRG dla generic i przecięcia profilu z pipem.
  const assignments = unitEdges.map(({ selected, choices }) => ({
    color: selected.capacity === 0 ? choices.find(({ edge }) => edge.capacity === 0)?.color ?? null : null,
    pip: -1,
  }));
  for (const { color, pip, edge } of pipEdges) {
    if (edge.capacity !== 0) continue;
    const unit = assignments.find((entry) => entry.color === color && entry.pip === -1);
    if (!unit) throw new Error('Błędna rekonstrukcja płatności many');
    unit.pip = pip;
  }
  return assignments;
}

/**
 * Konsumpcja z kolorowej puli: pipy kolorowe (`requirements`) dopasowuje do
 * jednostek o przecinającym się zbiorze kolorów (backtracking — hasColor
 * gwarantuje pokrycie), resztę (`amount` − pipy) konsumuje od jednostek o
 * NAJMNIEJSZEJ liczbie kolorów (bezb. najpierw — zachowuje kolorowe na później).
 * Mutuje player.manaPool (nie player.mana — tym zajmuje się spendMana).
 *
 * M214: `restricted` = czy cel wydania DOZWAŁA many ograniczonej drukiem
 * (czar-artefakt / zdolność aktywowana). Przy FALSE konsumujemy wyłącznie
 * `player.manaPool` — jednostki z `player.restrictedPool` nie są nawet
 * widoczne, więc manę Powerstone da się wydać wyłącznie na dozwolony cel.
 * Przy TRUE jednostki ograniczone zużywamy w pierwszej kolejności
 * (deterministycznie, jak mana ze Skarbów — ADR 0005), żeby nie zalegały
 * w puli i nie blokowały kolejnych płatności.
 */
export function consumeManaPool(player, amount, requirements, restricted = false, preserveColors = [], options = {}) {
  const freeUnits = expandManaPool(player.manaPool);
  const artifactRestrictedUnits = restricted ? expandManaPool(player.restrictedPool ?? {}) : [];
  const purpose = options?.purpose ?? {};
  const purposeRestrictedEntries = availablePurposeRestrictedUnits(player.purposeRestrictedPool ?? {}, purpose);
  const purposeRestrictedUnits = purposeRestrictedEntries.map((entry) => entry.colors);
  const restrictedUnits = [...artifactRestrictedUnits, ...purposeRestrictedUnits];
  const restrictedSources = [
    ...artifactRestrictedUnits.map(() => ({ kind: 'artifact' })),
    ...purposeRestrictedEntries.map((entry) => ({ kind: 'purpose', key: entry.key })),
  ];
  const units = [...freeUnits, ...restrictedUnits];
  const n = units.length;
  const pipUsed = new Array(n).fill(false);
  // M166/C (Adamant) + M171/N1 (audyt PR #68): kolory MANY WYDANEJ.
  // Jednostka dopasowana do PIPA została wydana w kolorze pipa (przecięcie
  // profilu jednostki z wymaganiem); jednostka WIELOKOLOROWA wydana na
  // generic to wildcard (CR 106.7 — kolor „dowolnej" many wybiera gracz
  // przy produkcji; silnik odracza wybór, więc wildcard = kolor mógł być
  // dowolny z profilu). Wpisy wielokolorowe kodujemy stringiem >1 znaku.
  // ZWROT zamiast pola na playerze — księgowanie tymczasowe nie może
  // zostawiać śladu w stanie (sonda no-op vs koszt, klasa U9).
  // M171/N1: przypisanie jednostka -> pozycja wymagania (kolor wydany
  // na pip = przecięcie profilu jednostki z tym wymaganiem).
  const pipAssignment = new Array(n).fill(-1);
  if (requirements.length > 0) {
    // Asercja dopasowania (root cause M40/M41): nieudane pokrycie pipów to
    // BŁĄD, nie cicha zła płatność ({U} z {W}) — rzucamy przed konsumpcją,
    // więc stan puli pozostaje nietknięty. Rdzeń współdzielony z bramką.
    const assign = matchPipAssignment(units, requirements);
    if (!assign) throw new Error('Brak kolorowej many w puli');
    assign.forEach((unitIdx, pos) => { pipUsed[unitIdx] = true; pipAssignment[unitIdx] = pos; });
  }
  const consume = new Array(n).fill(false);
  let toConsume = amount;
  for (let i = 0; i < n && toConsume > 0; i += 1) if (pipUsed[i]) { consume[i] = true; toConsume -= 1; }
  const genericOrder = [];
  for (let i = 0; i < n; i += 1) if (!pipUsed[i]) genericOrder.push(i);
  // M214: przy dozwolonym celu jednostki ograniczone (indeksy >= freeUnits.length)
  // idą NA PIERW — inaczej zostawałyby w puli mimo legalnego użycia.
  const preserved = new Set(preserveColors);
  // A: kolory wymagań płatności schodzą z puli OSTATNIE (finansowanie kosztu
  // zdolności nie zjada many potrzebnej samej płatności — chyba że nic
  // innego nie ma (sort, nie filtr — fallback zjada chronione)).
  // Komparator współdzielony z bramką-symulacją (ten sam wynik).
  const preserveReqs = singleColorRequirements(preserved);
  // Kolory pipów dla zapasowej ścieżki dotychczasowego komparatora. Właściwy
  // dobór Converge rozważa pipy i generic razem (CR 601.2h).
  const colorPlan = options?.maximizeColors
    ? { spent: new Set(pipAssignment.flatMap((pos) => (pos >= 0 ? (requirements[pos] ?? []) : []))) }
    : null;
  const optimizedPayment = options?.maximizeColors
    ? maximizeColorPayment(units, requirements, amount, freeUnits.length, preserveReqs) : null;
  if (options?.maximizeColors && amount >= requirements.length && amount <= units.length && !optimizedPayment) {
    throw new Error('Nie znaleziono poprawnego doboru kolorów many');
  }
  if (optimizedPayment) {
    for (let i = 0; i < n; i += 1) {
      consume[i] = optimizedPayment[i].color != null;
      pipAssignment[i] = optimizedPayment[i].pip;
    }
  } else {
    genericOrder.sort((a, b) => compareGenericConsume(units, freeUnits.length, preserveReqs, a, b, colorPlan));
    for (const i of genericOrder) {
      if (toConsume <= 0) break;
      consume[i] = true;
      toConsume -= 1;
    }
  }
  const newPool = {};
  const newRestrictedPool = {};
  const newPurposeRestrictedPool = {};
  const allowedPurposeKeys = new Set(purposeRestrictedEntries.map((entry) => entry.key));
  for (const [key, count] of Object.entries(player.purposeRestrictedPool ?? {})) {
    if (!allowedPurposeKeys.has(key)) newPurposeRestrictedPool[key] = count;
  }
  const consumedColors = [];
  for (let i = 0; i < n; i += 1) {
    if (consume[i]) {
      // M171/N1: pip — kolor wydany to przecięcie z wymaganiem; generic —
      // mono jednoznacznie, wielokolorowa jako wildcard (string >1 znaku).
      if (pipAssignment[i] >= 0) {
        const overlap = units[i].filter((c) => requirements[pipAssignment[i]].includes(c));
        if (overlap.length >= 1) consumedColors.push(overlap.join(''));
      } else if (units[i].length >= 1) {
        consumedColors.push(units[i].join(''));
      } else {
        // Batch 77/E6 (Drowner of Truth — „if {C} was spent to cast it"):
        // jednostka BEZBARWNA (pusty profil, CR 106.1b/107.4c) też jest faktem
        // płatności. Wpis 'C' nie jest kolorem (CR 105.1) — liczniki kolorów
        // (Converge, Adamant) filtrują wyłącznie WUBRG.
        consumedColors.push('C');
      }
      continue;
    }
    const key = manaUnitKey(units[i]);
    if (i >= freeUnits.length) {
      const source = restrictedSources[i - freeUnits.length];
      if (source?.kind === 'purpose') {
        newPurposeRestrictedPool[source.key] = (newPurposeRestrictedPool[source.key] ?? 0) + 1;
      } else {
        newRestrictedPool[key] = (newRestrictedPool[key] ?? 0) + 1;
      }
    } else newPool[key] = (newPool[key] ?? 0) + 1;
  }
  player.manaPool = newPool;
  // Unavailable restrictions remain in their original bucket; only legal
  // purpose units may be consumed. The artifact compatibility pool is also
  // preserved on payments where its restriction forbids the purpose.
  if (restricted) player.restrictedPool = newRestrictedPool;
  player.purposeRestrictedPool = newPurposeRestrictedPool;
  return consumedColors;
}

/**
 * Zgłoszenie P (fundament Converge): LICZBA KOLORÓW many wydanej na rzut.
 * Converge to ability word (CR 207.2c — bez własnego znaczenia regułowego),
 * więc silnik potrzebuje wartości „number of colors of mana spent to cast
 * this spell”, a nie osobnego handlera. Wpisy `manaColorsSpent` są profilami
 * JEDNOSTEK many: jednokolorowy jest jednoznaczny, wielokolorowy (np. `UR`,
 * `WUBRG`) oznacza kolor jeszcze niewybrany przez gracza przy produkcji —
 * silnik świadomie odracza ten wybór do płatności (jak przy Adamant).
 * Zasada właściciela: jednostki wielokolorowe liczymy NA KOŃCU, jako kolor,
 * którego jeszcze nie policzono. Formalnie jest to maksymalne dopasowanie
 * jednostek do kolorów po wstępnym zaliczeniu wpisów jednoznacznych — jedna
 * jednostka daje co najwyżej JEDEN kolor (sama `WUBRG` = 1, nigdy 5),
 * a kolejność wpisów nie może zaniżyć wyniku osiągalnego legalnym wyborem
 * kolorów produkcji. Bezbarwna mana ({C}, pusty profil) nie jest kolorem
 * (CR 106.1a: kolorów jest pięć).
 */
export function countColorsOfManaSpent(manaColorsSpent) {
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  const entries = typeof manaColorsSpent === 'string' ? [manaColorsSpent] : (manaColorsSpent ?? []);
  const units = [];
  for (const entry of entries) {
    const raw = Array.isArray(entry) ? entry : String(entry ?? '').split('');
    const colors = [...new Set(raw.filter((color) => COLORS.includes(color)))];
    if (colors.length > 0) units.push(colors);
  }
  // Kolor zajęty przez wpis jednoznaczny jest zablokowany dla wildcardów
  // (właściciel -1); wildcard może przejąć wyłącznie kolor jeszcze wolny
  // albo zwolnić sobie miejsce przesuwając inny wildcard (ścieżka
  // powiększająca maksymalnego dopasowania).
  const colorOwner = new Map();
  for (const unit of units) if (unit.length === 1) colorOwner.set(unit[0], -1);
  const flexible = units
    .filter((unit) => unit.length > 1)
    .sort((a, b) => a.length - b.length);
  const assign = (unitIndex, seen) => {
    for (const color of flexible[unitIndex]) {
      if (seen.has(color)) continue;
      seen.add(color);
      const owner = colorOwner.get(color);
      if (owner === undefined || (owner >= 0 && assign(owner, seen))) {
        colorOwner.set(color, unitIndex);
        return true;
      }
    }
    return false;
  };
  for (let i = 0; i < flexible.length; i += 1) assign(i, new Set());
  return colorOwner.size;
}

/**
 * O-2 audytu PR #176: czy rzucany obiekt LICZY KOLORY wydanej na niego many
 * (Converge — ability word, CR 207.2c; kwota `colors_of_mana_spent`)?
 *
 * Deskryptor idzie po TREŚCI efektów (także w trybach modalnych i zagnieżdżonych
 * listach), nie po nazwie karty (ADR 0002). Marker jest jedynym sygnałem, że
 * KOLEJNOŚĆ schodzenia z puli ma znaczenie: przy takim czarze gracz wydaje
 * różnokolorową manę zamiast dwóch jednostek tego samego koloru (CR 601.2h —
 * wybór należy do płacącego), a silnik dotąd brał pierwszą z brzegu, więc
 * Kaleidoscorch z puli {R}{R}{G} dostawał X = 1 zamiast 2.
 */
const MANA_COLOR_COUNT_AMOUNTS = new Set(['colors_of_mana_spent']);

function effectCountsManaColors(effect) {
  if (!effect || typeof effect !== 'object') return false;
  if (MANA_COLOR_COUNT_AMOUNTS.has(effect.amount)) return true;
  const nested = Array.isArray(effect.effect) ? effect.effect : [];
  return nested.some((entry) => effectCountsManaColors(entry));
}

export function spellCountsManaColors(object) {
  const spell = object?.spell;
  if (!spell) return false;
  const own = (Array.isArray(spell.effects) ? spell.effects : []).some((e) => effectCountsManaColors(e));
  if (own) return true;
  return (Array.isArray(spell.modes) ? spell.modes : [])
    .some((mode) => (Array.isArray(mode?.effects) ? mode.effects : []).some((e) => effectCountsManaColors(e)));
}

/**
 * M202/N1 (audyt PR #73): cel wydania many dla RZUTU CZARU. Druk many
 * ograniczonej (Powerstone: "This mana can't be spent to cast a nonartifact
 * spell") zabrania WYŁĄCZNIE płacenia za czar nie-artefaktowy. Zdolności
 * aktywowane, koszty specjalne (plot, suspend) i czary-artefakty płacą nią
 * normalnie, więc `castingSpell` musi być jawne — bez niego ograniczenie
 * rozlewało się na każdą płatność i odbierało graczowi legalne aktywacje
 * (klasa L44).
 */
export function spellManaPurpose(object, { spentToCast = true } = {}) {
  return {
    castingSpell: true,
    artifactSpell: (object?.types ?? []).includes('Artifact'),
    enchantmentSpell: (object?.types ?? []).includes('Enchantment'),
    // Zgłoszenie P: identyfikacja rzucanego obiektu pozwala `spendMana`
    // zapisać profile wydanych jednostek NA tym obiekcie — jedno miejsce dla
    // wszystkich ścieżek rzutu, zamiast osobnego przepisywania w każdej.
    // `instanceId` przeżywa zmianę id przy wejściu na stos, więc dopłata po
    // umieszczeniu czaru na stosie (buyback) trafia na ten sam czar.
    castObjectId: object?.id ?? null,
    castInstanceId: object?.instanceId ?? null,
    // Płatność wykonana PRZY okazji rzutu, ale niebędąca jego kosztem
    // (np. {X} zdolności zlecającej darmowy rzut), nie jest „maną wydaną na
    // rzut czaru” (CR 601.2f) — wołający oznacza ją jawnie.
    spentToCast: spentToCast !== false,
    // O-2: kolejność schodzenia z puli ma znaczenie tylko dla czarów, które
    // liczą KOLORY wydanej many (Converge) — dlatego jest flagą CELU płatności,
    // a nie globalną zmianą komparatora (Adamant i zwykłe rzuty bez zmian).
    maximizeManaColors: spellCountsManaColors(object),
  };
}

/** Payment purpose for a morph/disguise/manifest/cloak turn-face-up action. */
export function turnFaceUpManaPurpose() {
  return { castingSpell: false, turnFaceUp: true, unlockDoor: false };
}

/** Czy dla tego celu wydania mana ograniczona drukiem jest niedostępna. */
function restrictedManaBlocked(purpose) {
  return purpose?.castingSpell === true && purpose?.artifactSpell !== true;
}

function unavailableRestrictedPoolCount(player, purpose) {
  return (restrictedManaBlocked(purpose) ? (player?.artifactOnlyMana ?? 0) : 0)
    + blockedPurposeRestrictedCount(player?.purposeRestrictedPool ?? {}, purpose);
}

function spendablePoolUnits(player, purpose = {}) {
  return [
    ...expandManaPool(player?.manaPool ?? {}),
    ...(!restrictedManaBlocked(purpose) ? expandManaPool(player?.restrictedPool ?? {}) : []),
    ...availablePurposeRestrictedUnits(player?.purposeRestrictedPool ?? {}, purpose).map((entry) => entry.colors),
  ];
}

/** A: suma ŚWIEŻEJ bazy (nietapnięte lądy (grant||1) + wolne (amount) — bez puli). */
function freshManaSum(state, playerId, purpose = {}) {
  let sum = 0;
  for (const land of untappedLandManaSources(state, playerId)) {
    const grant = grantManaOnLand(state, land.id);
    sum += grant > 0 ? grant : 1;
  }
  for (const entry of untappedFreeManaSources(state, playerId, null, purpose)) sum += entry.amount;
  return sum;
}

/** Purpose planu źródeł kosztowych: rzut czaru przekazuje swój purpose; zdolność (purpose {}) zostaje
 *  przy dawnym `castingSpell: true` (konserwatywnie — jak w planie kolorów od zawsze). */
function costedPurposeOf(purpose) {
  return purpose?.castingSpell === true ? purpose : { castingSpell: true, artifactSpell: false };
}

/** A: jednostki ŚWIEŻEJ bazy dla lookaheadu (lądy (grant→[]) + wolne, cel {} jak gałąź pipów). */
function freshManaUnits(state, playerId, purpose = {}) {
  const units = [];
  for (const land of untappedLandManaSources(state, playerId)) {
    units.push(grantManaOnLand(state, land.id) > 0 ? [] : (getSourceForObject(land, state)?.colors ?? []));
  }
  for (const entry of untappedFreeManaSources(state, playerId, null, purpose)) units.push([...entry.colors]);
  return units;
}

/** A: Σ kosztów (generic + pipy) nietapniętych źródeł kosztowych (rezerwa finansowania). */
function untappedCostedTotal(state, playerId, purpose = {}, netPositiveOnly = false) {
  let total = 0;
  for (const entry of untappedCostedManaSources(state, playerId, null, purpose)) {
    if (netPositiveOnly && entry.amount - entry.costGeneric - entry.costPips.length <= 0) continue;
    total += entry.costGeneric + entry.costPips.length;
  }
  return total;
}

/**
 * Zgłoszenie P: dopisuje profile jednostek many wydanej NA RZUT do pola
 * `manaColorsSpent` rzucanego obiektu. To JEDNO miejsce księgowania dla
 * permanentów, instantów/sorcery oraz wariantów kosztu (modal, flashback,
 * escape, adventure, darmowy rzut z dopłatami): każda z tych ścieżek płaci
 * przez `spendMana` z `spellManaPurpose`, a obiekt zabiera pole na stos
 * i dalej na pole bitwy. Kolejne dopłaty TEGO rzutu dopisują się do listy;
 * ślad poprzedniego istnienia kasuje zmiana strefy poza stos/pole bitwy
 * (`moveObjectDirectly`, CR 400.7), więc ponowny rzut startuje czysto.
 * Płatności niebędące kosztem czaru (`spentToCast: false`) i cele spoza
 * rzutu (obiekt na polu bitwy — np. obrót zakrytej karty) nie księgują nic.
 */
function recordManaColorsSpentOnCast(state, purpose, spentColors) {
  if (purpose?.castingSpell !== true || purpose?.spentToCast === false) return;
  if (!Array.isArray(spentColors) || spentColors.length === 0) return;
  let target = purpose.castObjectId ? state.objects.get(purpose.castObjectId) : null;
  if (!target || (purpose.castInstanceId && target.instanceId !== purpose.castInstanceId)) {
    if (!purpose.castInstanceId) return;
    target = [...state.objects.values()].find((object) => object.instanceId === purpose.castInstanceId) ?? null;
  }
  if (!target || !['hand', 'library', 'graveyard', 'exile', 'stack'].includes(target.zone)) return;
  const previous = Array.isArray(target.manaColorsSpent) ? target.manaColorsSpent : [];
  state.objects.set(target.id, Object.freeze({
    ...target,
    manaColorsSpent: Object.freeze([...previous, ...spentColors]),
  }));
}

/** Karty nie-lądowe w ręce gracza (kolejność zachowana — determinizm ADR 0005). */
function kartyNieLadoweWReke(state, playerId) {
  return (state.zones.hand ?? [])
    .map((id) => state.objects.get(id))
    .filter((o) => o && o.zone === 'hand' && o.controllerId === playerId
      && !(o.types ?? []).includes('Land'));
}

/**
 * Kolory, których potrzebuje NAJBLIŻSZY realnie rzucalny w tej turze czar
 * z ręki (poza płaconym właśnie obiektem). Zgłoszenie właściciela 2026-11-11:
 * „Wystarczyło rzucając pierwszy niebieski czar użyć many białej, a nie
 * niebieskiej, skoro wiedział, że kolejny czar będzie tej many potrzebował." —
 * decyduje NAJBLIŻSZA potrzeba, nie suma zapasu. Przy 3 wyspach i 2 przyszłych
 * {U} wyspy NIE są nadmiarem: następny czar zużyje jedną z nich.
 *
 * Audyt PR #184 (F-2):
 *  (a) budżet przyszłego czaru odejmuje bieżącą kwotę `reservedAmount` (oraz
 *      używa prawdziwego `spellManaPurpose(card)`), żeby droższy czar w ręce,
 *      na który po opłaceniu bieżącego JUŻ nie starczy many, nie zatrzymywał
 *      pętli przez `break;`;
 *  (b) przyszły czar musi mieć pokrywalne pipy kolorowe w pozostałych
 *      nietapniętych źródłach (`planGrantManaColors(..., ignorePool)`) oraz co
 *      najmniej jeden kolorowy pip (bezbarwny czar `{2}` nie ma preferencji
 *      koloru i nie może gasić ochrony przez puste `break;`);
 *  (c) pomijamy płacony EGZEMPLARZ (`objectId` / `instanceId`), a przy
 *      wywołaniu ze stringiem `cardId` najwyżej jedną kopię — druga sztuka tej
 *      samej karty w ręce (custom deck ADR 0012) zachowuje ochronę koloru.
 * Kolejność ręki zachowana (determinizm, ADR 0005).
 */
export function koloryNastepnegoCzaru(state, playerId, paying = null, reservedAmount = 0) {
  const kolory = new Set();
  const payingObjectId = typeof paying === 'object' && paying !== null ? (paying.objectId ?? null) : null;
  const payingInstanceId = typeof paying === 'object' && paying !== null ? (paying.instanceId ?? null) : null;
  const payingCardId = typeof paying === 'string'
    ? paying
    : (typeof paying === 'object' && paying !== null ? (paying.cardId ?? null) : null);
  let skippedByCardId = false;
  for (const card of kartyNieLadoweWReke(state, playerId)) {
    if (payingObjectId && card.id === payingObjectId) continue;
    if (payingInstanceId && card.instanceId === payingInstanceId) continue;
    if (!payingObjectId && !payingInstanceId && payingCardId && !skippedByCardId && card.cardId === payingCardId) {
      skippedByCardId = true;
      continue;
    }
    const cost = card.manaCost ?? 0;
    if (cost <= 0) continue;
    let pips = [];
    try { pips = coloredPipsOf(card.cardId) ?? []; } catch { pips = []; }
    if (pips.length === 0) continue;
    const cardPurpose = spellManaPurpose(card);
    if (producibleMana(state, playerId, null, cardPurpose, pips) - reservedAmount < cost) continue;
    if (planGrantManaColors(state, playerId, pips, null, cardPurpose, [], reservedAmount > 0) === null) continue;
    for (const unit of pips) for (const c of unit) kolory.add(c);
    break; // tylko NAJBLIŻSZY realnie rzucalny czar kolorowy
  }
  return kolory;
}

/**
 * M34 (uwaga D z testów właściciela 2026-12-19, Nature's Embrace): planer
 * MINIMALNEGO podzbioru tapnięć dla fazy SUMY. Kontrakt auto-tapu (solver
 * wizarda `countPaymentVariants`: „nad-tapnięcia nigdy nie są wymagane —
 * auto-tap płaci minimalnie") łamał silnikowy zbiór: chciwa pętla tapowała
 * w kolejności preferencji aż do pokrycia, więc źródło wielomandowe (grant
 * aury ≥ 2, wolne „Add {C}{C}") tapowane w OGONIE zawsze przestrzeliwało
 * (4 Swampy + Forest-grant(2) przy {4}{B} = 6 many zamiast 5; pomierzone
 * w scenariuszu właściciela).
 *
 * Kryterium wyboru: (1) minimalna suma produkcji ≥ target; (2) leksykograficznie
 * najwcześniejsza lista rang — ranga = pozycja w ISTNIEJĄCYM komparatorze
 * preferencji (bezpieczne kolory 2026-11-11 > pokrycie pipów > brak milowania
 * > kolejność stołu), więc dla źródeł 1-mandowych plan = pierwsze `target`
 * wg komparatora = zachowanie dotychczasowe DOKŁADNIE (golden bez dryfu na
 * talii bez źródeł wielomandowych).
 *
 * DP po sumach 0..target+maxAmount: minimalne przekroczenie optymalnego
 * zbioru ≤ maxAmount−1 (sumy częściowe rosną o ≤ maxAmount, pierwsza suma
 * ≥ target przekracza o < maxAmount; jej podzbiór też wystarcza). Kolejność
 * zwrconych kandydatów = kolejność tapnięcia (rosnące rangi). Determinizm
 * ADR 0005: ścisłe „lepszy zastępuje" przy iteracji w kolejności wejściowej.
 */
function planMinimalTapOrder(candidates, target) {
  if (!Number.isFinite(target) || target <= 0 || candidates.length === 0) return [];
  const amounts = candidates.map((c) => Math.max(1, Math.trunc(c.amount) || 0));
  const maxAmount = Math.max(1, ...amounts);
  const maxSum = Math.min(target + maxAmount, candidates.reduce((a, c) => a + Math.max(1, Math.trunc(c.amount) || 0), 0));
  // dp[sum] = lista rang lepsza leksykograficznie (rosnąca) dla zbioru o sumie DOKŁADNIE `sum`.
  const dp = new Array(maxSum + 1).fill(null);
  dp[0] = [];
  // Lepszy = leksykograficznie wcześniejszy: pierwsza różnica niższa;
  // przy wspólnym prefiksie krótszy = mniej tapnięć.
  const lexWczesniejszy = (a, b) => {
    for (let k = 0; k < Math.min(a.length, b.length); k += 1) {
      if (a[k] < b[k]) return true;
      if (a[k] > b[k]) return false;
    }
    return a.length < b.length;
  };
  for (let i = 0; i < candidates.length; i += 1) {
    const amount = amounts[i];
    for (let sum = maxSum - amount; sum >= 0; sum -= 1) {
      const cur = dp[sum];
      if (!cur) continue;
      const next = [...cur, i];
      const slot = dp[sum + amount];
      if (!slot || lexWczesniejszy(next, slot)) dp[sum + amount] = next;
    }
  }
  for (let sum = target; sum <= maxSum; sum += 1) {
    if (dp[sum]) return dp[sum].map((i) => candidates[i]);
  }
  return []; // brak pokrycia planem — ogon zachłanny domyka (strażnik oferty gwarantuje wykonalność)
}

/**
 * `purpose` opisuje, NA CO idzie mana (M201, znalezisko #3). Domyślnie pusty =
 * płatność NIE jest rzutem czaru, więc mana ograniczona drukiem jest dostępna
 * (M202/N1 — wcześniej domyślnie blokowaliśmy ją dla każdej płatności).
 */
export function spendMana(state, playerId, amount, requirements = [], purpose = {}) {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError('Koszt many musi być nieujemną liczbą całkowitą');
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player) throw new Error('Nieznany gracz');
  if (!player.manaPool) player.manaPool = {};
  // Koszt 0 (darmowe rzuty — plot, discover) niczego nie płaci: pipy kolorów
  // nie są wydawane, więc nie mogą blokować (root cause: spendMana(0, [[G]])
  // rzucała „Brak kolorowej many" mimo zerowego kosztu).
  const payNothing = amount === 0;
  // Atomowość (CR 601.2h) — bramka sumy PRZED pierwszą mutacją. Dotąd stała
  // dopiero w auto-tapie (po fazie pipów), więc nieudana płatność zostawiała
  // tapnięte źródła i manę w puli (L48, znalezisko benchmarku seed 2039:
  // odrzucony rzut „Niewystarczająca mana" zużył Górę i wpłacił {R} do puli).
  // Rachunek jest ten sam co bramki oferty (`producibleMana` liczy granty
  // lądów i źródła kosztowe), a ścieżki, które płaciły, mają pulę ≥ kwoty,
  // więc żadna udana płatność nie widzi różnicy.
  if (!payNothing && producibleMana(state, playerId, null, purpose, requirements) < amount) {
    throw new Error('Niewystarczająca mana');
  }
  // Płacenie pipów KOLOROWYCH właściwą maną (CR 106.4/601.2h): pipy muszą
  // być pokryte przez SAMĄ pulę — jeśli nie są, do-tapujemy kolorowopasujące
  // źródła NAWET wtedy, gdy suma many już wystarcza. Root cause M40/M41:
  // canPayColoredCost sprawdzał pulę + nietapnięte źródła, ale płatność przy
  // wystarczającej sumie nie tapowała i consumeManaPool cicho płaciła pip
  // jednostką innego koloru ({U} z {W} przy nietapniętej Wyspie).
  if (!payNothing && !matchColorRequirements(spendablePoolUnits(player, purpose), requirements)) {
    const reqColors = new Set(requirements.flat());
    const reqUnits = singleColorRequirements(reqColors);
    // Atomiczność (CR 601.2h): pokrycie pipów sprawdzamy PRZED tapnięciem
    // (canPayColoredCost = pula + NIETAPNIĘTE źródła, zero mutacji) — nieudana
    // płatność nie może zostawić tapniętych źródeł.
    const grantPlan = planGrantManaColors(state, playerId, requirements, null, purpose);
    if (!grantPlan) throw new Error('Brak kolorowej many');
    const grantColorById = new Map(grantPlan.map((row) => [row.id, row.color]));
    const pipSources = untappedLandManaSources(state, playerId).slice();
    pipSources.sort((a, b) => {
      const ga = grantColorById.has(a.id) ? 0 : 1;
      const gb = grantColorById.has(b.id) ? 0 : 1;
      if (ga !== gb) return ga - gb;
      const ca = getSourceForObject(a, state)?.colors ?? [];
      const cb = getSourceForObject(b, state)?.colors ?? [];
      // Wspólny predykat (audyt PR #146, zn. F1): ręczne
      // `some((c) => reqColors.has(c))` nie widziało źródła BEZBARWNEGO,
      // więc ląd „{T}: Add {C}" był przy pipie {C} sortowany jako
      // NIEpasujący (ten sam kształt co błąd F6 z PR #145).
      const am = unitCoversAnyRequirement(ca, reqUnits) ? 0 : 1;
      const bm = unitCoversAnyRequirement(cb, reqUnits) ? 0 : 1;
      if (am !== bm) return am - bm;
      // B: na równi kolorystycznej — najpierw źródła, które nie mielą biblioteki.
      return (millsLibraryOnTap(state, a) ? 1 : 0) - (millsLibraryOnTap(state, b) ? 1 : 0);
    });
    let covered = false;
    for (const source of pipSources) {
      if (covered) break;
      // Tapujemy wyłącznie źródła zdolne wyprodukować potrzebny kolor —
      // źródło generyczne nie pokryje pipa, a tapnięcie byłoby mutacją
      // nieudanej płatności. Grant: kolor z planu (ten sam backtracking
      // co oferta), a bez wiersza planu — pierwszy niepokryty pip (jak
      // w auto-tapie sumy i w bloku seeda 2027); ląd z grantem, którego
      // płatność i tak dotyka, MUSI wyprodukować CAŁY grant, bo
      // `producibleMana` liczy ten ląd jako `grant` jednostek (L48).
      const srcColors = getSourceForObject(source, state)?.colors ?? [];
      const plannedGrant = grantColorById.get(source.id) ?? null;
      const sourceGrant = grantManaOnLand(state, source.id);
      const grantColor = plannedGrant ?? (sourceGrant > 0
        ? (firstUncoveredPipColor(spendablePoolUnits(player, purpose), requirements) ?? srcColors[0] ?? 'G')
        : null);
      // A grant plan wyznacza dokładnie te granty, które są potrzebne do
      // pokrycia pipów. Dla zwykłych źródeł sprawdzamy dopasowanie: sam fakt,
      // że kolor występuje w wymaganiach, nie oznacza, że kolejna jednostka
      // tego koloru pomaga (np. druga Góra przy koszcie {R}{G}{W}).
      if (sourceGrant > 0 && plannedGrant == null) continue;
      const poolUnits = spendablePoolUnits(player, purpose);
      const producedUnits = sourceGrant > 0
        ? Array.from({ length: sourceGrant }, () => [plannedGrant])
        : [srcColors];
      if (!manaUnitsImprovePipCoverage(poolUnits, producedUnits, requirements)) continue;
      // Wspólny predykat zamiast `srcColors.some((c) => reqColors.has(c))`
      // (audyt PR #145, zn. F6 — klasa L48/M174 oferta=walidacja): zbiór
      // kolorów źródła BEZBARWNEGO jest pusty, więc stary warunek nigdy nie
      // zachodził dla pipa {C} i płatność odrzucała aktywację, którą oferta
      // dopuszczała (Kozilek's Shrieker {C} + Holdout Settlement „{T}: Add
      // {C}"). Zbiór kolorów wymagań idzie jako wymagania JEDNOKOLOROWE —
      // dokładnie jak w pętli źródeł wolnych niżej, więc hybryda {R/G}
      // pozostaje opłacalna jednym ze swoich kolorów (CR 107.4e).
      if (!unitCoversAnyRequirement(srcColors, reqUnits) && grantColor == null) continue;
      // A (rezerwa finansowania, benchmark seed 2033): lądy tapane w pipach
      // nie mogą zjeść świeżej bazy pod koszty źródeł kosztowych (bramka
      // oferty liczyła ją NIETKNIĘTĄ; tapnięcia konserwują jednostki w stronę
      // puli, więc re-bramka przechodzi). Gdy świeże (lądy+wolne) same kryją
      // pipy, kosztowe są zbędne — tap swobodny. Ziemie z grantem z planu
      // tapujemy zawsze (plan = dowód oferty, idziemy za nim).
      if (plannedGrant == null) {
        const freshCovers = matchColorRequirements(
          [...spendablePoolUnits(player, purpose), ...freshManaUnits(state, playerId, purpose)], requirements);
        if (!freshCovers) {
          const grantHere = grantManaOnLand(state, source.id);
          const freshAfter = freshManaSum(state, playerId) - (grantHere > 0 ? grantHere : 1);
          if (freshAfter < untappedCostedTotal(state, playerId)) continue;
        }
      }
      tapLandForMana(state, playerId, source.id, { grantColor });
      covered = matchColorRequirements(spendablePoolUnits(player, purpose), requirements);
    }
    // M179/D: pipy niedomknięte landami pokrywają nielandowe źródła
    // czystej many (kolor efektu, np. Scorned Villager → {G}).
    if (!covered) {
      for (const entry of untappedFreeManaSources(state, playerId, null, purpose)) {
        if (covered) break;
        // Wspólny predykat: bezbarwne źródło (colors []) też domyka pip {C}.
        if (!unitCoversAnyRequirement(entry.colors, requirements)) continue;
        const poolUnits = spendablePoolUnits(player, purpose);
        const producedUnits = Array.from({ length: entry.amount }, () => [...entry.colors]);
        if (!manaUnitsImprovePipCoverage(poolUnits, producedUnits, requirements)) continue;
        // A: rezerwa jak lądy wyżej (wolne tapnięcie też zjada świeżą bazę).
        const freshCovers = matchColorRequirements(
          [...spendablePoolUnits(player, purpose), ...freshManaUnits(state, playerId, purpose)], requirements);
        if (!freshCovers
          && freshManaSum(state, playerId) - entry.amount < untappedCostedTotal(state, playerId)) continue;
        tapFreeManaSource(state, playerId, entry);
        covered = matchColorRequirements(spendablePoolUnits(player, purpose), requirements);
      }
    }
    // M179/E: Treasure — auto-tap jak wolne, ale z poświęceniem (CR 601.2h).
    // Fresh nie liczy Skarbów — rezerwa fałszywie blokowałaby tapnięcie.
    if (!covered) {
      for (const id of [...state.zones.battlefield]) {
        if (covered) break;
        const object = state.objects.get(id);
        const ability = activatableTreasureAbilityOf(object, playerId);
        if (!ability) continue;
        if (!unitCoversAnyRequirement(ability.colors, singleColorRequirements(new Set(requirements.flat())))) continue;
        const poolUnits = spendablePoolUnits(player, purpose);
        const need = firstUncoveredPipColor(poolUnits, requirements);
        const grantColor = ability.colors.includes(need) ? need
          : ability.colors.find((color) => manaUnitsImprovePipCoverage(poolUnits, [[color]], requirements));
        if (grantColor == null
          || !manaUnitsImprovePipCoverage(poolUnits, [[grantColor]], requirements)) continue;
        tapTreasureForMana(state, playerId, id, { grantColor });
        covered = matchColorRequirements(spendablePoolUnits(player, purpose), requirements);
      }
    }
    // A (Mana Cylix): pipy niedomknięte darmowymi źródłami pokrywają źródła
    // KOSZTOWE — ostatnia deska (po lądach i wolnych), tylko w brakującym
    // kolorze. Atomowość w tapCostedManaSource (bramka przed mutacją).
    if (!covered) {
      // A: tap w kolejności AKCEPTACJI bramki (migawka — późniejsze źródła
      // mogą jeść produkcję wcześniejszych (łańcuch B→A); w kolejności pola
      // bitwy re-bramka późniejszego padałaby (produkcji jeszcze nie ma)).
      const costedOrder = fundableCostedSources(state, playerId, requirements, null, costedPurposeOf(purpose));
      for (const entry of costedOrder) {
        if (covered) break;
        // A: tylko przechodzące re-bramkę (rezerwa trzyma świeżą bazę, a
        // tapnięcia konserwują jednostki w stronę puli, więc bramka z oferty
        // przechodzi; pominięcie = obrona w głąb).
        const passing = fundableCostedSources(state, playerId, requirements, null, costedPurposeOf(purpose));
        if (!passing.some((row) => row.object.id === entry.object.id)) continue;
        // A: domknięcie łańcucha — tapane to, co produkuje kolor wymagań
        // LUB kolor potrzebny kosztom przechodzących źródeł (ogniwo B→A).
        const neededColors = new Set([...reqColors, ...passing.flatMap((row) => row.costPips)]);
        // Predykat wspólny (jak wyżej): zbiór kolorów traktujemy jako osobne
        // wymagania jednokolorowe — bezbarwna jednostka [] łapie wtedy {C}.
        if (!unitCoversAnyRequirement(entry.colors, singleColorRequirements(neededColors))) continue;
        tapCostedManaSource(state, playerId, entry, { preserveColors: [...reqColors], requirements });
        covered = matchColorRequirements(spendablePoolUnits(player, purpose), requirements);
      }
    }
    // Obrona w głąb: canPayColoredCost gwarantuje pokrycie, więc ten throw
    // jest nieosiągalny — ale NIGDY nie płacimy pipa maną innego koloru.
    if (!covered) throw new Error('Brak kolorowej many');
  }
  // Auto-tap lądów: płatność jest JEDYNYM miejscem spożywania many. Gdy pula
  // krótka, do-tapujemy brakujące lądy — NAJPIERW kolorowopasujące (dla
  // niepokrytych pipów `requirements`), potem resztę, by wyprodukowana mana
  // miała właściwe kolory (MtG: tapnięcie Wyspy daje {U}). CR 601.2h: najpierw
  // sprawdzamy produkowalną sumę — nieudana płatność nie zostawia tapniętych.
  // M201 (znalezisko #3): mana ograniczona w puli nie jest dostępna dla
  // niedozwolonego celu — auto-tap musi dobrać brakującą manę z innych źródeł.
  const restrictedInPool = unavailableRestrictedPoolCount(player, purpose);
  if (((player.mana ?? 0) - restrictedInPool) < amount) {
    if (producibleMana(state, playerId, null, purpose, requirements) < amount) throw new Error('Niewystarczająca mana');
    const reqColors = new Set(requirements.flat());
    const reqUnits = singleColorRequirements(reqColors);
    const sources = untappedLandManaSources(state, playerId).slice();
    // ── Zgłoszenie właściciela 2026-11-11 (tapowanie nadmiarowej many) ──────
    // „Niepotrzebnie tapuje manę niebieską, której potem mu brakuje na inny
    // czar (...). Wystarczyło rzucając pierwszy niebieski czar użyć many
    // białej, a nie niebieskiej, skoro wiedział, że kolejny czar będzie tej
    // many potrzebował."
    //
    // To faza SUMY: pipy rozlicza osobna faza wyżej, więc część GENERYCZNĄ
    // wolno zapłacić źródłem dowolnego koloru. Reguła wybiera takie, którego
    // kolor NIE jest potrzebny w żadnym rzucalnym czarze z ręki — przepalenie
    // go nic nie kosztuje i zostawia nietknięte źródła przyszłych potrzeb.
    //
    // Ranking liczymy RAZ, PRZED sortowaniem. Wcześniejsza wersja czytała
    // `untappedLandManaSources` WEWNĄTRZ komparatora, a sort tapuje źródła
    // w trakcie — dostawała niespójne odpowiedzi i gubiła rzuty
    // (golden-master dominaria-brg@1000: cast 6→5).
    const payingObj = purpose?.castObjectId
      ? state.objects.get(purpose.castObjectId)
      : purpose?.cardId
        ? state.objects.get(purpose.cardId)
        : purpose?.castInstanceId
          ? [...state.objects.values()].find((o) => o.instanceId === purpose.castInstanceId) ?? null
          : null;
    const paying = {
      objectId: payingObj?.id ?? purpose?.castObjectId ?? null,
      instanceId: payingObj?.instanceId ?? purpose?.castInstanceId ?? null,
      cardId: payingObj?.cardId ?? purpose?.card?.cardId ?? (typeof purpose?.cardId === 'string' ? purpose.cardId : null),
    };
    const nastepny = koloryNastepnegoCzaru(state, playerId, paying, amount);
    // 0 = bezpieczny płatnik (kolor nie jest potrzebny następnemu czarowi),
    // 1 = kolor, który następny czar zużyje — takie źródło zostawiamy nietknięte.
    const bezpieczne = new Map();
    for (const src of sources) {
      const colors = getSourceForObject(src, state)?.colors ?? [];
      bezpieczne.set(src.id, colors.some((c) => nastepny.has(c)) ? 1 : 0);
    }
    sources.sort((a, b) => {
      const ca = getSourceForObject(a, state)?.colors ?? [];
      const cb = getSourceForObject(b, state)?.colors ?? [];
      // Wspólny predykat (audyt PR #146, zn. F1): ręczne
      // `some((c) => reqColors.has(c))` nie widziało źródła BEZBARWNEGO,
      // więc ląd „{T}: Add {C}" był przy pipie {C} sortowany jako
      // NIEpasujący (ten sam kształt co błąd F6 z PR #145).
      const am = unitCoversAnyRequirement(ca, reqUnits) ? 0 : 1;
      const bm = unitCoversAnyRequirement(cb, reqUnits) ? 0 : 1;
      // Bezpieczny płatnik (kolor niepotrzebny następnemu czarowi) idzie
      // PIERWSZY — także przed źródłem pokrywającym bieżący pip. Faza SUMY
      // płaci część GENERYCZNĄ; pip rozliczy faza wyżej ze źródła, które
      // zostanie. Bez tego `am !== bm` (pokrywający najpierw) wygrywało
      // i rzut {1}{U} brał dwie wyspy zamiast Plains.
      const ea = bezpieczne.get(a.id) ?? 0;
      const eb = bezpieczne.get(b.id) ?? 0;
      if (ea !== eb) return ea - eb;
      if (am !== bm) return am - bm;
      // B (Chronic Flooding): kolor równy — najpierw źródła, których tapnięcie
      // nie miele biblioteki kontrolera (wybór źródła jest dowolny, CR 601.2h).
      return (millsLibraryOnTap(state, a) ? 1 : 0) - (millsLibraryOnTap(state, b) ? 1 : 0);
    });
    // M34 (uwaga D z testów właściciela 2026-12-19): najpierw PLAN minimalnego
    // podzbioru (lądy + wolne — wspólne kandydatowanie, żeby wielomandowe
    // źródło nie przestrzeliwało w ogonie warstwy), potem dotychczasowe ogony
    // (strażnicy rezerwy mogą pominąć planowany zasób — chciwość domyka).
    const need = [...reqColors].find((c) => ['W', 'U', 'B', 'R', 'G'].includes(c));
    const tapnijLad = (source) => {
      const grant = grantManaOnLand(state, source.id);
      const srcColors = getSourceForObject(source, state)?.colors ?? [];
      const grantColor = grant > 0 ? (need ?? srcColors[0] ?? 'G') : null;
      tapLandForMana(state, playerId, source.id, { grantColor });
    };
    // A: rezerwa jak w dotychczasowej petli (wariant sumowy): swieze tapniecia
    // nie moga zjesc bazy pod koszty netto-dodatnich zrod kosztowych
    // (Apprentice); inaczej re-bramka wpada w tryb scisly, kosztowe jest
    // pomijane, a konsumpcja cicho zjada za malo (korupcja M201, test A/9).
    const rezerwaFinansowaniaPozwala = (koszt) => {
      const freshSumNow = freshManaSum(state, playerId, purpose);
      if (((player.mana ?? 0) - restrictedInPool) + freshSumNow >= amount) return true;
      return freshSumNow - koszt >= untappedCostedTotal(state, playerId, purpose, true);
    };
    const wolneZrodla = untappedFreeManaSources(state, playerId, null, purpose);
    const planKandydatow = [
      ...sources.map((source) => {
        const grant = grantManaOnLand(state, source.id);
        return { kind: 'land', ref: source, amount: grant > 0 ? grant : 1 };
      }),
      ...wolneZrodla.map((entry) => ({ kind: 'free', ref: entry, amount: entry.amount })),
    ].filter((c) => Number.isFinite(c.amount) && c.amount > 0);
    for (const item of planMinimalTapOrder(planKandydatow,
      amount - ((player.mana ?? 0) - restrictedInPool))) {
      // M215: przerwanie liczy WYŁĄCZNIE manę dostępną dla tego celu.
      if (((player.mana ?? 0) - restrictedInPool) >= amount) break;
      if (!rezerwaFinansowaniaPozwala(item.amount)) continue;
      if (item.kind === 'land') tapnijLad(item.ref);
      else tapFreeManaSource(state, playerId, item.ref);
    }
    for (const source of sources) {
      // Ogon: plan już tapnął — pominięcie (obrona w głąb; snapshot sprzed
      // planu nie widzi `tapped`, pytamy stan).
      if (state.objects.get(source.id)?.tapped) continue;
      // A: rezerwa jak w pipach (wariant sumowy) — wspólny strażnik `rezerwaFinansowaniaPozwala`.
      const grantHere = grantManaOnLand(state, source.id);
      if (!rezerwaFinansowaniaPozwala(grantHere > 0 ? grantHere : 1)) continue;
      // M215 (root cause CI na M214): warunek przerwania musi liczyć WYŁĄCZNIE
      // manę dostępną dla tego celu. `player.mana` to SUMA pul (wolnej
      // i ograniczonej drukiem), więc przy czarze nie-artefaktowym porównanie
      // `player.mana >= amount` zatrzymywało auto-tap za wcześnie — ląd nie
      // był tapnięty, konsumpcja zjadała mniej jednostek niż kwota, a
      // księgowanie puli się rozjeżdżało (mana → 0 mimo niedostępnej jednostki
      // Powerstone w restrictedPool; kolejna oferta i płatność liczyły inaczej).
      if (((player.mana ?? 0) - restrictedInPool) >= amount) break;
      tapnijLad(source);
    }
    // M179/D: landy nie starczyły — dopłacamy z nielandowych źródeł
    // czystej many (producibleMana je liczy, więc oferta = płatność, L48).
    for (const entry of untappedFreeManaSources(state, playerId, null, purpose)) {
      if (((player.mana ?? 0) - restrictedInPool) >= amount) break;
      // A: rezerwa jak lądy wyżej — wspólny strażnik `rezerwaFinansowaniaPozwala`.
      if (!rezerwaFinansowaniaPozwala(entry.amount)) continue;
      tapFreeManaSource(state, playerId, entry);
    }
    // M179/E: Treasure — auto-tap na sumę (po wolnych, przed kosztowymi).
    // Fresh nie liczy Skarbów, więc rezerwa dla kosztowych byłaby fałszywie dodatnia
    // (fresh 0 −1 <0) i blokowała tapnięcie Skarba nawet gdy jest potrzebny do sumy.
    // Skarb jest ostatnią deską przed kosztowymi — tapujemy gdy wciąż brakuje many.
    for (const id of [...state.zones.battlefield]) {
      if (((player.mana ?? 0) - restrictedInPool) >= amount) break;
      const object = state.objects.get(id);
      const ability = activatableTreasureAbilityOf(object, playerId);
      if (!ability) continue;
      const need = requirements.length > 0 ? firstUncoveredPipColor(spendablePoolUnits(player, purpose), requirements) : null;
      tapTreasureForMana(state, playerId, id, { grantColor: need ?? ability.colors[0] });
    }
    // A: darmowe nie starczyły — dopłacamy ze źródeł kosztowych NETTO-DODATNICH
    // (Apprentice +3; konwerter netto-0 (Cylix) sumy nie zwiększy — jego domeną
    // są pipy wyżej). Niezmiennik jak lądy+wolne: bramka gwarantuje domknięcie.
    // A: kolejność akceptacji jak w pipach (łańcuch B→A) + filtr netto
    // PRAWDZIWEGO (produkcja − cały koszt — pipowo-kosztowe o realnym zerze
    // sumy nie zwiększy, a tapnięcie kosztuje (blok!).
    const costedOrder = fundableCostedSources(state, playerId, requirements, null, purpose);
    for (const entry of costedOrder) {
      if (((player.mana ?? 0) - restrictedInPool) >= amount) break;
      // A: tylko przechodzące re-bramkę (obrona w głąb, jak w pipach).
      const passing = fundableCostedSources(state, playerId, requirements, null, purpose);
      if (!passing.some((row) => row.object.id === entry.object.id)) continue;
      // A: netto-dodatnie LUB ogniwo karmiące późniejsze źródła (domknięcie
      // jak w pipach, bez kolorów wymagań — sama suma też ma łańcuchy).
      // Wspólny predykat (F1): ręczna wersja nie widziała źródła
      // bezbarwnego, więc ogniwo łańcucha produkujące {C} było pomijane.
      const chainLink = unitCoversAnyRequirement(entry.colors,
        singleColorRequirements(new Set(passing.flatMap((row) => row.costPips))));
      if (entry.amount - entry.costGeneric - entry.costPips.length <= 0 && !chainLink) continue;
      tapCostedManaSource(state, playerId, entry, { preserveColors: [...reqColors], requirements, purpose });
    }
  }
  // Znalezisko benchmarku (seed 2027, random(wiedzmin-wur) vs heuristic(innistrad-wu)):
  // auto-tap potrafi ZJEŚĆ jednostkę przeznaczoną na pip płatności — finansowanie
  // źródła kosztowego (Apprentice Wizard {U},{T}: Add {C}{C}{C}) zapłaciło koszt {U}
  // tą samą jednostką, którą faza pipów odłożyła na {U} rzucanego czaru. Pula
  // przestała kryć `requirements`, a końcowy consumeManaPool rzucał „Brak kolorowej
  // many w puli" — mimo że płatność JEST wykonalna (nietapnięty ląd pokrywa pip).
  // Przed konsumpcją dociągamy więc pokrycie z nietapniętych źródeł (ten sam wybór
  // koloru co faza pipów: grant → firstUncovered). Mutacja wyłącznie w stronę puli
  // (dodajemy manę), więc ścieżki kończące się dotąd sukcesem nie widzą różnicy,
  // a bramka oferty (end-check fundableCostedPlan) gwarantuje wykonalność.
  const payableUnits = () => spendablePoolUnits(player, purpose);
  if (!payNothing && !matchColorRequirements(payableUnits(), requirements)) {
    const reqColors = new Set(requirements.flat());
    const reqUnits = singleColorRequirements(reqColors);
    for (const land of untappedLandManaSources(state, playerId)) {
      if (matchColorRequirements(payableUnits(), requirements)) break;
      const srcColors = getSourceForObject(land, state)?.colors ?? [];
      const grant = grantManaOnLand(state, land.id);
      // Wspólny predykat (F1): bez niego bezbarwny ląd nie odtwarzał
      // pokrycia pipa {C} i płatność padała „Brak kolorowej many".
      if (grant <= 0 && !unitCoversAnyRequirement(srcColors, reqUnits)) continue;
      const need = grant > 0 ? firstUncoveredPipColor(spendablePoolUnits(player, purpose), requirements) : null;
      tapLandForMana(state, playerId, land.id, { grantColor: grant > 0 ? (need ?? srcColors[0] ?? 'G') : null });
    }
    for (const entry of untappedFreeManaSources(state, playerId)) {
      if (matchColorRequirements(payableUnits(), requirements)) break;
      if (!unitCoversAnyRequirement(entry.colors, reqUnits)) continue;
      tapFreeManaSource(state, playerId, entry);
    }
    for (const id of [...state.zones.battlefield]) {
      if (matchColorRequirements(payableUnits(), requirements)) break;
      const object = state.objects.get(id);
      const ability = activatableTreasureAbilityOf(object, playerId);
      if (!ability) continue;
      if (!unitCoversAnyRequirement(ability.colors, reqUnits)) continue;
      const need = firstUncoveredPipColor(spendablePoolUnits(player, purpose), requirements);
      tapTreasureForMana(state, playerId, id, { grantColor: need ?? ability.colors[0] });
    }
    // Obrona w głąb: gdyby pokrycia nie dało się odtworzyć, płatność jest
    // nielegalna — throw PRZED konsumpcją (nie zostawiamy mutacji puli).
    if (!matchColorRequirements(payableUnits(), requirements)) throw new Error('Brak kolorowej many');
  }
  // Konsumpcja z kolorowej puli: pipy do pasujących jednostek, reszta (generic)
  // od bezbarwnych — MtG: każdy pip koloru opłacony maną tego koloru.
  // Przy koszcie 0 pomijamy konsumpcję (nic nie jest wydawane).
  // M214: `restricted` = czy cel wydania dozWALA many ograniczonej drukiem.
  // Przy czarze nie-artefaktowym konsumpcja widzi wyłącznie wolną pulę —
  // manę Powerstone da się wtedy wydać tylko na dozwolony cel.
  const consumedColors = payNothing ? [] : consumeManaPool(
    player, amount, requirements, !restrictedManaBlocked(purpose), [],
    { maximizeColors: purpose?.maximizeManaColors === true, purpose },
  );
  player.mana -= amount;
  // M166/C: kolory wydanej many (Adamant — „at least three <color> mana was
  // spent to cast this spell"). Czytane przez castPermanent/castSpell
  // NATYCHNIAST po spendMana (przed inną płatnością).
  const spentColors = consumedColors;
  // Mana ze Skarba wydaje się w pierwszej kolejności (deterministycznie, ADR
  // 0005): Marut pyta, ILE many ze Skarba wydano na jego rzut.
  const treasure = Math.min(player.treasureMana ?? 0, amount);
  if (treasure > 0) player.treasureMana = (player.treasureMana ?? 0) - treasure;
  // Brak many skarbowej w puli = brak kolorów do rozliczenia (inaczej
  // `treasureAltCost` oglądałby kolory jednostek, których już nie ma).
  if ((player.treasureMana ?? 0) === 0) player.treasureManaColors = [];
  // M201 (znalezisko #3): licznik many OGRANICZONEJ zawsze równa się sumie
  // jednostek w `player.restrictedPool` — konsumpcja zaktualizowała mapę,
  // więc licznik idzie za nią (M214: wcześniej „rozliczenie po fakcie”
  // zostawiało ograniczenie na ZŁEJ jednostce i producibleMana dla legalnego
  // czaru spadała do 0 mimo zwykłej many w puli).
  player.artifactOnlyMana = Object.values(player.restrictedPool ?? {}).reduce((a, b) => a + b, 0);
  state.lastManaSpend = { playerId, amount, treasure, colors: spentColors };
  recordManaColorsSpentOnCast(state, purpose, spentColors);
  const e = event('mana_changed', { playerId, amount: -amount, total: player.mana, treasureSpent: treasure });
  state.events.push(e);
  return e;
}

export function resetTurnResources(state, playerId) {
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player) throw new Error('Nieznany gracz');
  player.mana = 0;
  player.manaPool = {};
  player.restrictedPool = {};
  player.purposeRestrictedPool = {};
  player.treasureMana = 0;
  player.treasureManaColors = [];
  player.artifactOnlyMana = 0;
  player.landPlays = 1;
  return player;
}

export function beginTurn(state, playerId, { keepTappedIds = [] } = {}) {
  const player = resetTurnResources(state, playerId);
  const before = state.events.length;
  // M106/Z4 (CR 500.1/502.1): tura zaczyna się KROKIEM ODKRĘCANIA, więc
  // `turn_started` musi poprzedzać zdarzenia odkręcania. Wcześniej kolejność
  // była odwrotna i log/panel przypisywały je do POPRZEDNIEJ tury — gracz
  // widział „Hunter's Blowgun traci 1 licznik stun” pod nagłówkiem tury
  // przeciwnika, a nie pod swoją (audyt stołu, wiedzmin vs mechanicy).
  const started = event('turn_started', { playerId, untapped: [] });
  state.events.push(started);
  const untapped = untapControlled(state, playerId, keepTappedIds);
  // Lista odkręconych obiektów jest znana dopiero po odkręceniu — zdarzenie
  // jest zamrożone, więc podmieniamy je w miejscu na wersję z listą.
  state.events[state.events.indexOf(started)] = event('turn_started', {
    playerId, untapped: untapped.map((object) => object.id),
  });
  // Zdarzenia zagnieżdżone (odkręcenia + start tury) wracają do wywołującego,
  // żeby trafiły do strumienia wynikowego komendy, nie tylko do state.events.
  return { player, untapped, events: state.events.slice(before) };
}

/** Aura grantująca lądowi dodatkową zdolność many (Nature's Embrace). */
export function grantManaOnLand(state, objectId) {
  let amount = 0;
  for (const att of state.objects.values()) {
    if (att.zone === 'battlefield' && att.attachedTo === objectId && att.aura?.grantMana) {
      amount += att.aura.grantMana.amount ?? 0;
    }
  }
  return amount;
}

/**
 * CR 701.35a + CR 605.3: Skarb na polu bitwy możliwy do aktywacji za manę —
 * kontrolowany przez gracza, nietapnięty i niezatrzymany (detain). Jedno źródło
 * prawdy dla `spendMana`, `producibleMana`, `planGrantManaColors`,
 * `treasureManaAvailable` i płatności `treasureAltCost` (L41).
 */
function activatableTreasureAbilityOf(object, playerId) {
  if (!object || object.zone !== 'battlefield' || object.controllerId !== playerId || object.tapped || object.detained) return null;
  return treasureManaAbilityOf(object);
}

export function tapLandForMana(state, playerId, objectId, { grantColor = null } = {}) {
  const object = state.objects.get(objectId);
  const isLandSource = object?.kind === 'land' || (object?.types ?? []).includes('Land');
  if (!object || object.zone !== 'battlefield' || object.controllerId !== playerId || !isLandSource) throw new Error('Nielegalne źródło many');
  if (object.tapped) throw new Error('Land jest już tapped');
  // CR 701.35a + CR 605.3: zatrzymany (detained) permanent nie aktywuje żadnych
  // zdolności aktywowanych, w tym zdolności many (CR 305.6).
  if (object.detained) throw new Error('Zatrzymany (detain) permanent nie aktywuje zdolności');
  // CR 613.1f + 605.1a: bez zdolności (ani grantu) nie ma zdolności many —
  // tapnięcie nie może oddać jednostki MANY (F5b, #142). Bramka PRZED
  // mutacją `tapped` (atomowość, L48).
  if (!landCanProduceMana(state, object)) throw new Error('Obiekt nie ma zdolności many');
  // F5b/rodz. (audyt PR #143; CR 605.1a + Oracle Nature's Embrace pobrane
  // 2026-09-28): bez WŁASNEJ zdolności many (src = null) jedyną aktywowalną
  // drogą jest grant aury — a ten produkuje „two mana of any one color", więc
  // wymaga wyboru koloru (grantColor podaje auto-tap albo komenda
  // `tap_for_mana`). Komenda bez wyboru nie ma czego rozstrzygać: jawny
  // reject PRZED mutacją (L48/L52), nigdy fabrykowana 1 bezbarwna — zdolność,
  // która nie istnieje, nie może produkować many.
  const grant = grantManaOnLand(state, objectId);
  const useGrant = grant > 0 && grantColor && ['W', 'U', 'B', 'R', 'G'].includes(grantColor);
  const src = getSourceForObject(object, state);
  if (!useGrant && !src) throw new Error('Zdolność many z wyborem koloru wymaga grantColor');
  const updated = Object.freeze({ ...object, tapped: true });
  state.objects.set(objectId, updated);
  // M114 (CR 701.26): tapnięcie za manę to TAKŻE „becomes tapped" — zdarzenie
  // musi powstać, inaczej triggery reagujące na tapnięcie (Chronic Flooding:
  // „whenever enchanted land becomes tapped") nigdy nie odpalą. Dotąd ta
  // ścieżka mutowała `tapped` po cichu (lekcja L24: brak zdarzenia = brak
  // skutku dla reszty systemu).
  const tappedEvent = event('object_tapped', { objectId, playerId, forMana: true });
  state.events.push(tappedEvent);
  const amount = useGrant ? grant : 1;
  const colors = useGrant ? [grantColor] : (src?.colors ?? []);
  const mana = addMana(state, playerId, amount, { colors });
  const produced = event('mana_produced', { playerId, source: objectId, amount, colors, grantMana: useGrant });
  state.events.push(produced);
  // Zdarzenie tapnięcia wraca w strumieniu komendy — skan triggerów (execute)
  // czyta zdarzenia zwrócone przez handler, nie całe state.events.
  return [tappedEvent, mana, produced];
}

/**
 * Nietapnięte lądowe źródła many gracza (obiekty, które tapLandForMana mógłby
 * tapnąć). Kolejność deterministyczna (ADR 0005): najpierw zwykłe landy,
 * potem land creatures (token Forest Dryad) — stwora mogącego atakować i
 * blokować nie marnujemy na produkcję many, póki starczają zwykłe landy.
 * Wewnątrz grup zachowujemy kolejność pola bitwy.
 */
/**
 * B (zgłoszenie właściciela 2026-09-11, Chronic Flooding): czy tapnięcie tego
 * źródła zmieli bibliotekę jego kontrolera — trigger `self_becomes_tapped` na
 * samym źródle albo `enchanted_permanent_tapped` na załączniku („Whenever
 * enchanted land becomes tapped, its controller mills three cards";
 * `applyTo: 'enchanted_controller'` = kontroler GOSPODARZA). Rozpoznanie po
 * typie triggera i efektu z DANYCH karty (ADR 0002), bez nazw kart.
 *
 * Auto-tap (CR 601.2h) nie narzuca, KTÓRE źródła płacą — kolejność jest
 * wygodą, więc działa tu ta sama zasada co istniejące pierwszeństwo kolorów:
 * gdy wybór jest darmowy, nie tapujemy tego, co każe graczowi zapłacić kartami
 * z własnej biblioteki. Legalności ani wyniku płatności nie zmienia (żadna
 * reguła nie wymaga tapowania konkretnego źródła). Bot dokłada do tego karę,
 * gdy mielące źródło i tak MUSI zapłacić (`libraryLossPenalty`).
 */
const MILL_ON_TAP_EVENTS = Object.freeze([
  ['self_becomes_tapped', null],
  ['enchanted_permanent_tapped', 'enchanted_controller'],
]);
export function millsLibraryOnTap(state, object) {
  if (!object?.id) return false;
  const miele = (ability) => MILL_ON_TAP_EVENTS.some(([zdarzenie, applyTo]) => {
    if (ability?.trigger?.event !== zdarzenie) return false;
    const effs = Array.isArray(ability.effect) ? ability.effect : [ability.effect];
    return effs.some((eff) => eff?.type === 'mill_cards'
      && (applyTo == null
        ? [undefined, null, 'you', 'controller', 'source_controller'].includes(eff?.applyTo)
        : eff?.applyTo === applyTo));
  });
  if (effectiveAbilities(object).some(miele)) return true;
  for (const id of state.zones.battlefield) {
    const zal = state.objects.get(id);
    if (!zal || zal.zone !== 'battlefield' || zal.attachedTo !== object.id) continue;
    if (effectiveAbilities(zal).some(miele)) return true;
  }
  return false;
}

/**
 * Czy land MOŻE w tej chwili wyprodukować manę: ma grant aury (Nature's
 * Embrace) albo JAKIEKOLWIEK źródło z `getSourceForObject` (podtyp podstawowy
 * CR 305.6, deskryptor zdolności z danych, zdolność skarbowa, mapa). Land bez
 * zdolności (`abilitiesStripped` bez późniejszego grantu) nie ma czego
 * aktywować (CR 613.1f + 605.1a) — wcześniej `untappedLandManaSources`
 * zwracał go mimo to i cała ścieżka płatności (producibleMana, auto-tap,
 * tapLandForMana) oddawała za niego 1 bezbarwną jednostkę (F5b, #142).
 */
export function landCanProduceMana(state, object) {
  if (!object) return false;
  if (grantManaOnLand(state, object.id) > 0) return true;
  return getSourceForObject(object, state) != null;
}

export function untappedLandManaSources(state, playerId) {
  const lands = [];
  const landCreatures = [];
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (!object || object.zone !== 'battlefield' || object.controllerId !== playerId || object.tapped || object.detained) continue;
    const isLandSource = object.kind === 'land' || (object.types ?? []).includes('Land');
    if (!isLandSource) continue;
    if (!landCanProduceMana(state, object)) continue;
    (object.kind === 'land' ? lands : landCreatures).push(object);
  }
  return [...lands, ...landCreatures];
}

/**
 * Mana, którą gracz jest w stanie wyprodukować W TEJ CHWILI: pula + 1 za
 * każdy nietapnięty land. To ona decyduje o oferowaniu rzutów/zdolności —
 * gracz nie musi najpierw ręcznie tapnąć landów, żeby zobaczyć dostępny czar
 * (płatność sama do-tapuje brakujące landy, patrz spendMana).
 *
 * Świadome wyłączenie z auto-produkcji: tokeny Skarbów (mana ability z kosztem
 * poświęcenia) — ich wydatek jest nieodwracalną decyzją strategiczną, więc
 * zostaje w rękach gracza (aktywacja przez activate_ability jak dotąd).
 */
/**
 * M179/D (zlecenie właściciela): nielandowe źródła CZYSTEJ many — permanent
 * z aktywowaną zdolnością o koszcie SAMEGO {T} i efekcie add_mana
 * (Scorned Villager, Seer's Lantern). Liczą się do producibleMana i są
 * auto-tapowane w płatności (L48: oferta = płatność). Świadomie POZA:
 * źródła z kosztem many (Apprentice Wizard, Jeskai Devotee) i z kosztem
 * dodatkowym (Dragonbrood's Relic — tapCreature). Stwór z chorobą
 * przywołania nie użyje {T} (CR 302.6).
 *
 * F (zgłoszenie z gry 2026-09-22 — Pristine Talisman „{T}: Add {C}. You gain
 * 1 life.”): „nie tylko jest wyciszony, ale w ogóle nie można nim płacić ani
 * tapować… Mam 4 lądy i nietapnięty Pristine Talisman, artefakt za 5 — nie
 * mam oferty rzutu”. Wykluczenie źródeł z RIDEREM (dawne `effects.length !== 1`)
 * było zbyt szerokie: rider KORZYSTNY dla kontrolera (zysk życia) nie czyni
 * z produkcji decyzji strategicznej — nie ma czego rozważać, bo tapnięcie
 * daje manę I życie. Dopuszczamy więc zdolności `add_mana` + korzystny rider
 * z zamkniętej listy (`BENEFICIAL_MANA_RIDERS`, deskryptor — ADR 0002);
 * rider wykonuje `tapFreeManaSource` przy auto-tapie, więc oferta i płatność
 * dają dokładnie to samo co ręczna aktywacja (L48). Riderów szkodliwych albo
 * niosących WYBÓR (mill, poświęcenie, scry) nadal nie auto-tapujemy.
 */
export const BENEFICIAL_MANA_RIDERS = Object.freeze(['gain_life']);
export function untappedFreeManaSources(state, playerId, excludeSourceId = null, purpose = {}) {
  const excludedFree = excludeSourceId == null
    ? null
    : new Set(Array.isArray(excludeSourceId) ? excludeSourceId : [excludeSourceId]);
  const out = [];
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (!object || object.zone !== 'battlefield' || object.controllerId !== playerId || object.tapped || object.detained) continue;
    if (excludedFree != null && excludedFree.has(object.id)) continue;
    const isLandSource = object.kind === 'land' || (object.types ?? []).includes('Land');
    if (isLandSource) continue; // landy liczy untappedLandManaSources
    for (const ability of effectiveAbilities(object)) {
      if (ability?.type !== 'activated') continue;
      const cost = ability.cost ?? {};
      const costKeys = Object.keys(cost).filter((key) => cost[key]);
      if (!(cost.tap === true && costKeys.length === 1)) continue;
      const effects = Array.isArray(ability.effect) ? ability.effect : [ability.effect];
      const addEffect = effects.find((e) => e?.type === 'add_mana');
      // F (2026-09-22): produkcja + wyłącznie KORZYSTNE ridery (patrz wyżej).
      if (!addEffect || !effects.every((e) => e?.type === 'add_mana'
        || BENEFICIAL_MANA_RIDERS.includes(e?.type))) continue;
      const riders = effects.filter((e) => BENEFICIAL_MANA_RIDERS.includes(e?.type));
      const isCreature = object.kind === 'creature' || (object.types ?? []).includes('Creature');
      if (isCreature && object.summoningSickness && !effectiveKeywords(object, state).includes('haste')) continue;
      const src = getSourceForObject(object, state);
      // M201 (znalezisko #3): mana OGRANICZONA (druk Powerstone: „This mana
      // can't be spent to cast a nonartifact spell") liczy się WYŁĄCZNIE, gdy
      // płatność ma dozwolony cel. Deskryptor `spendOnly` zamiast warunku po
      // nazwie karty (ADR 0002); brak deskryptora = mana bez ograniczeń.
      const spendOnly = addEffect.spendOnly ?? null;
      if (!purposeAllowsSpendOnly(spendOnly, purpose)) break;
      out.push({
        object, amount: addEffect.amount ?? 1,
        colors: addEffect.colors ?? src?.colors ?? [], spendOnly,
        // F: ridery wykonywane przy auto-tapie (tapFreeManaSource) — bez nich
        // auto-płatność dałaby MNIEJ niż ręczna aktywacja tej samej zdolności.
        riders,
      });
      break;
    }
  }
  return out;
}

/**
 * A (znalezisko właściciela, Mana Cylix {1},{T}: dowolny kolor): nielandowe
 * źródła KOSZTOWE many — permanent z aktywowaną zdolnością o efekcie SAMEGO
 * add_mana i koszcie {T} + CENY many (mana i/lub pipy kolorów: Cylix {1},
 * Apprentice Wizard {U}). Liczą się do oferty (producibleMana/planGrant… —
 * przez bramkę warstwową fundableCostedSources) i są auto-tapowane w płatności
 * (spendMana — L48: oferta = płatność). Świadomie POZA (jak M179/D + A):
 * koszt bez {T} (Jeskai Devotee {1}: re-używalny bez tapnięcia — oferta nie
 * ograniczyłaby liczby aktywacji; ręczna aktywacja jak dotąd), koszty poza
 * {mana,tap,colors} (poświęcenie Skarbu, tapCreature Relictu), efekty poza
 * add_mana (Pristine Talisman — życie), lądy (Heap Gate liczy
 * untappedLandManaSources; jego tryb {1},{T} to WYBÓR gracza w kreatorze, nie
 * auto) oraz stwór z chorobą przywołania (CR 302.6, jak źródła wolne).
 * Kolejność deterministyczna (ADR 0005): kolejność pola bitwy.
 */
export function untappedCostedManaSources(state, playerId, excludeSourceId = null, purpose = {}) {
  const excluded = excludeSourceId == null
    ? null
    : new Set(Array.isArray(excludeSourceId) ? excludeSourceId : [excludeSourceId]);
  const out = [];
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (!object || object.zone !== 'battlefield' || object.controllerId !== playerId || object.tapped || object.detained) continue;
    if (excluded != null && excluded.has(object.id)) continue;
    const isLandSource = object.kind === 'land' || (object.types ?? []).includes('Land');
    if (isLandSource) continue;
    const ownAbilities = effectiveAbilities(object);
    for (let abilityIndex = 0; abilityIndex < ownAbilities.length; abilityIndex += 1) {
      const ability = ownAbilities[abilityIndex];
      if (ability?.type !== 'activated') continue;
      // Wykluczenie precyzyjne (id:indeks): własna zdolność nie finansuje
      // własnej aktywacji (once-per-turn — budżet już wydany). Klucze
      // indeksowe ignorują landy i źródła wolne (id się nie zgadza).
      if (excluded != null && excluded.has(`${object.id}:${abilityIndex}`)) continue;
      const cost = ability.cost ?? {};
      const costKeys = Object.keys(cost).filter((key) => cost[key]);
      // Koszt to {T} + cena many (mana i/lub pipy) ALBO sama cena many przy
      // once-per-turn (Jeskai Devotee {1} — bez tapnięcia, ale jednorazowy;
      // dostępność z tej samej ewidencji co aktywacja manualna).
      const onceBudgetLeft = ability.oncePerTurn === true
        && !state.abilityActivatedThisTurn?.[`${object.id}:${abilityIndex}`];
      if (cost.tap !== true && !onceBudgetLeft) continue;
      if (!costKeys.every((key) => key === 'tap' || key === 'mana' || key === 'colors')) continue;
      if (!((cost.mana ?? 0) > 0 || (cost.colors?.length ?? 0) > 0)) continue;
      const effects = Array.isArray(ability.effect) ? ability.effect : [ability.effect];
      if (effects.length !== 1 || effects[0]?.type !== 'add_mana') continue;
      const isCreature = object.kind === 'creature' || (object.types ?? []).includes('Creature');
      // Choroba przywołania blokuje tylko koszty z {T} (CR 302.6 — lustro
      // tapBlockedBySummoningSickness w aktywacji manualnej; chory Devotee
      // działa, chory Apprentice nie).
      if (cost.tap === true && isCreature && object.summoningSickness
        && !effectiveKeywords(object, state).includes('haste')) continue;
      const spendOnly = effects[0].spendOnly ?? null;
      if (!purposeAllowsSpendOnly(spendOnly, purpose)) break;
      const src = getSourceForObject(object, state);
      const costPips = [...(cost.colors ?? [])];
      // `mana` niesie CAŁĄ cenę (włącznie z pipami — Apprentice to {mana:1,
      // colors:[U]}), więc generic to nadwyżka ponad pipy.
      const costGeneric = Math.max(0, (cost.mana ?? 0) - costPips.length);
      out.push({
        object, amount: effects[0].amount ?? 1, colors: effects[0].colors ?? src?.colors ?? [],
        spendOnly, costGeneric, costPips, tapCost: cost.tap === true, abilityIndex,
      });
      break;
    }
  }
  return out;
}

/**
 * A: bramka-SYMULACJA źródeł kosztowych (fundable = koszty się domykają).
 * Koszty aktywacji płaci baza DARMOWA (pula + lądy + źródła wolne) ZANIM
 * produkcja istnieje (CR 601.2h) — ale produkcja WCZEŚNIEJ ufundowanego
 * źródła finansuje PÓŹNIEJSZE (łańcuch B→A jest legalny; tap idzie w tej
 * kolejności, patrz spendMana). Symulacja wykonuje NA KOPIACH dokładnie te
 * same kroki co tapCostedManaSource (1´/2´´/3) tym samym współdzielonym
 * rdzeniem (matchPipAssignment, compareGenericConsume, poolPaysFreelyFor,
 * firstUncoveredPipColor) — przypisanie bramki i zużycie finansowania są
 * identyczne, deterministycznie (L48 konstrukcją, nie nadzieją).
 * Fixpoint (kolejność pola bitwy, ADR 0005): bierzemy pierwsze fundowalne,
 * produkcje dokładamy do kopii, resztę próbujemy znowu; cykle (A↔B bez bazy
 * na start łańcucha) nie ruszają i wypadają. Koszty jedzą explicite
 * (wildcardy też — koniec z plainBase), więc end-check na RESZCIE zastępuje
 * dawny joint (iv) i tryb ścisły: pula zjedzona kosztem nie kryje pipów.
 * Granty: lądy-grantowe tapane w finansowanie z kolorem firstUncovered
 * (jak (1)), nietapnięte zostają elastyczne w end-checku (matchPipsWithGrantFlex).
 * Zwraca { entries, grantSpent }: grantSpent (landId -> kolor) to granty
 * zużyte finansowaniem — planGrantManaColors traktuje je jako tapnięte
 * (inaczej obie strony wydałyby ten sam grant dwukrotnie).
 * INWARIANT (lokalność): tapnięcia konserwują jednostki w stronę puli, więc
 * re-bramka każdego tapnięcia widzi ten sam multizbiór co oferta (rezerwa
 * H0–H6 pilnuje, żeby gałęzie pipów/sumy nie zjadły bazy finansowania).
 */
export function fundableCostedPlan(state, playerId, reqsOrNull, excludeSourceId = null, purpose = {}) {
  const empty = { entries: [], grantSpent: new Map() };
  const costed = untappedCostedManaSources(state, playerId, excludeSourceId, purpose);
  if (costed.length === 0) return empty;
  const reqsKnown = Array.isArray(reqsOrNull);
  const reqs = reqsKnown ? reqsOrNull : [];
  // Tryb ostrożny: bez wymagań nie da się sprawdzić end-checku dla pipów.
  const considered = reqsKnown ? costed : costed.filter((entry) => entry.costPips.length === 0);
  if (considered.length === 0) return empty;
  const player = state.players.find((entry) => entry.id === playerId);
  const excluded = excludeSourceId == null
    ? null
    : new Set(Array.isArray(excludeSourceId) ? excludeSourceId : [excludeSourceId]);
  // Funding an activated mana source is itself an ability payment, not the
  // eventual spell/action. Unrestricted and Powerstone mana may pay it; a
  // Creeping-Peeper-style spell-purpose unit may not.
  const copyPool = expandManaPool(player?.manaPool).map((colors) => ({ colors, restricted: false, spendOnly: null }));
  for (const colors of expandManaPool(player?.restrictedPool ?? {})) {
    copyPool.push({ colors, restricted: true, spendOnly: 'artifact' });
  }
  // Świeże (lustro (1)/(2''): koszty zdolności płaci też mana Powerstone,
  // więc lista wolnych BEZ purpose — dokładnie jak finansowanie).
  const lands = [];
  for (const land of untappedLandManaSources(state, playerId)) {
    if (excluded != null && excluded.has(land.id)) continue;
    lands.push({ id: land.id, colors: getSourceForObject(land, state)?.colors ?? [], grant: grantManaOnLand(state, land.id) });
  }
  const activationPurpose = { castingSpell: false };
  const allFree = untappedFreeManaSources(state, playerId, excludeSourceId, purpose)
    .map((entry) => ({ ref: entry, amount: entry.amount, colors: [...entry.colors], spendOnly: entry.spendOnly }));
  const free = allFree.filter((entry) => purposeAllowsSpendOnly(entry.spendOnly ?? null, activationPurpose));
  const tappedLand = new Set();
  const tappedFree = new Set();
  const grantSpent = new Map();
  const preserved = new Set(reqs.flat());
  const poolColors = () => copyPool.map((u) => u.colors);
  const tapLandCopy = (land, color) => {
    tappedLand.add(land.id);
    if (land.grant > 0) {
      const c = color ?? land.colors[0] ?? 'G';
      grantSpent.set(land.id, c);
      for (let i = 0; i < land.grant; i += 1) copyPool.push({ colors: [c], restricted: false, spendOnly: null });
      return land.grant;
    }
    copyPool.push({ colors: [...land.colors], restricted: false, spendOnly: null });
    return 1;
  };
  const tapFreeCopy = (entry) => {
    tappedFree.add(entry.ref);
    for (let i = 0; i < entry.amount; i += 1) copyPool.push({
      colors: [...entry.colors], restricted: entry.spendOnly != null, spendOnly: entry.spendOnly ?? null,
    });
    return entry.amount;
  };
  // Jedna próba ufundowania (lustro tapCostedManaSource (1)/(2'')/(3)).
  const tryFund = (entry) => {
    const pipReqs = singleColorRequirements(entry.costPips);
    const costTotal = entry.costGeneric + entry.costPips.length;
    const activationColors = () => copyPool
      .filter((unit) => purposeAllowsSpendOnly(unit.spendOnly ?? null, activationPurpose))
      .map((unit) => unit.colors);
    const prePool = activationColors();
    let newlyTapped = 0;
    // Spell/action-purpose mana is reserved for the eventual payment, not
    // for activating another mana source.
    for (const land of lands) {
      if (tappedLand.has(land.id)) continue;
      if (matchColorRequirements(activationColors(), pipReqs)) break;
      if (!unitCoversAnyRequirement(land.colors, pipReqs) && land.grant <= 0) continue;
      newlyTapped += tapLandCopy(land, land.grant > 0 ? firstUncoveredPipColor(activationColors(), pipReqs) : null);
    }
    for (const entryFree of free) {
      if (tappedFree.has(entryFree.ref)) continue;
      if (matchColorRequirements(activationColors(), pipReqs)) break;
      if (!unitCoversAnyRequirement(entryFree.colors, pipReqs)) continue;
      newlyTapped += tapFreeCopy(entryFree);
    }
    if (!matchColorRequirements(activationColors(), pipReqs)) return false;
    if (!poolPaysFreelyFor(prePool, pipReqs, costTotal, singleColorRequirements(preserved))) {
      const anyLands = lands.filter((land) => !tappedLand.has(land.id))
        .sort((a, b) => (millsLibraryOnTap(state, state.objects.get(a.id)) ? 1 : 0)
          - (millsLibraryOnTap(state, state.objects.get(b.id)) ? 1 : 0));
      for (const land of anyLands) {
        if (newlyTapped >= entry.costGeneric && activationColors().length >= costTotal) break;
        newlyTapped += tapLandCopy(land, null);
      }
      for (const entryFree of free) {
        if (tappedFree.has(entryFree.ref)) continue;
        if (newlyTapped >= entry.costGeneric && activationColors().length >= costTotal) break;
        newlyTapped += tapFreeCopy(entryFree);
      }
    }
    if (activationColors().length < costTotal) return false;
    // Consume only units that are legal for an activated-ability cost; leave
    // any purpose-restricted units in the pool for the final spell/action.
    const eligible = copyPool.map((unit, index) => ({ unit, index }))
      .filter(({ unit }) => purposeAllowsSpendOnly(unit.spendOnly ?? null, activationPurpose));
    const freePart = eligible.filter(({ unit }) => !unit.restricted);
    const restrictedPart = eligible.filter(({ unit }) => unit.restricted);
    const ordered = [...freePart, ...restrictedPart];
    const orderedColors = ordered.map(({ unit }) => unit.colors);
    const assign = matchPipAssignment(orderedColors, pipReqs);
    if (!assign) return false;
    const consumeEligibleIdx = new Set(assign);
    const candidates = [];
    for (let i = 0; i < ordered.length; i += 1) if (!consumeEligibleIdx.has(i)) candidates.push(i);
    candidates.sort((a, b) => compareGenericConsume(orderedColors, freePart.length,
      singleColorRequirements(preserved), a, b));
    for (let i = 0; i < entry.costGeneric && i < candidates.length; i += 1) consumeEligibleIdx.add(candidates[i]);
    const consumePoolIdx = new Set([...consumeEligibleIdx].map((index) => ordered[index].index));
    const kept = copyPool.filter((_, index) => !consumePoolIdx.has(index));
    copyPool.length = 0;
    copyPool.push(...kept);
    for (let i = 0; i < entry.amount; i += 1) {
      copyPool.push({
        colors: [...entry.colors], restricted: entry.spendOnly != null,
        spendOnly: entry.spendOnly ?? null,
      });
    }
    return true;
  };
  // Atomowość próby: nieudana próba nie może pozostawić tapniętych kopii.
  const snapshot = () => ({
    pool: copyPool.map((unit) => ({
      colors: [...unit.colors], restricted: unit.restricted, spendOnly: unit.spendOnly ?? null,
    })),
    lands: new Set(tappedLand), free: new Set(tappedFree), grants: new Map(grantSpent),
  });
  const rollback = (snap) => {
    copyPool.length = 0;
    copyPool.push(...snap.pool);
    tappedLand.clear();
    for (const id of snap.lands) tappedLand.add(id);
    tappedFree.clear();
    for (const ref of snap.free) tappedFree.add(ref);
    grantSpent.clear();
    for (const [id, color] of snap.grants) grantSpent.set(id, color);
  };
  // Fixpoint + end-check PER PREFIKS (prefiks = pierwsze k zaakceptowanych,
  // end_k nagrywany w locie): zwracamy NAJDŁUŻSZY prefiks kryjący wymagania.
  // Full-agregat gubił legalne podzbiory (Y-sam płaci {U}, choć X+Y kończy
  // na (R)) — prefiks je odzyskuje bez utraty dźwięczności (end-checked).
  const endFor = () => {
    const endUnits = poolColors();
    const endGrants = [];
    for (const land of lands) {
      if (tappedLand.has(land.id)) continue;
      if (land.grant > 0) endGrants.push({ n: land.grant });
      else endUnits.push([...land.colors]);
    }
    for (const entryFree of allFree) {
      if (tappedFree.has(entryFree.ref)) continue;
      for (let i = 0; i < entryFree.amount; i += 1) endUnits.push([...entryFree.colors]);
    }
    return { endUnits, endGrants };
  };
  const prefixes = [{ entries: [], grants: new Map(), ...endFor() }];
  const remaining = [...considered];
  let progress = true;
  while (progress && remaining.length > 0) {
    progress = false;
    for (let i = 0; i < remaining.length; i += 1) {
      const snap = snapshot();
      if (tryFund(remaining[i])) {
        prefixes.push({ entries: prefixes[prefixes.length - 1].entries.concat(remaining[i]), grants: new Map(grantSpent), ...endFor() });
        remaining.splice(i, 1);
        progress = true;
        break;
      }
      rollback(snap);
    }
  }
  for (let k = prefixes.length - 1; k >= 0; k -= 1) {
    if (matchPipsWithGrantFlex(prefixes[k].endUnits, prefixes[k].endGrants, reqs)) {
      return { entries: prefixes[k].entries, grantSpent: prefixes[k].grants };
    }
  }
  return empty;
}

/**
 * A: podzbiór źródeł kosztowych wchodzący do oferty (same wpisy planu).
 * Kolejność = kolejność akceptacji = kolejność tapnięć (łańcuch B→A).
 */
export function fundableCostedSources(state, playerId, reqsOrNull, excludeSourceId = null, purpose = {}) {
  return fundableCostedPlan(state, playerId, reqsOrNull, excludeSourceId, purpose).entries;
}

/** M179/D: auto-tap nielandowego źródła czystej many (zdolność many — bez stosu, CR 605.3). */
export function tapFreeManaSource(state, playerId, entry) {
  const object = state.objects.get(entry.object.id);
  if (!object || object.zone !== 'battlefield' || object.tapped || object.detained) throw new Error('Nielegalne źródło many (auto-tap)');
  state.objects.set(object.id, Object.freeze({ ...object, tapped: true }));
  const tappedEvent = event('object_tapped', { objectId: object.id, playerId, forMana: true });
  state.events.push(tappedEvent);
  const mana = addMana(state, playerId, entry.amount, { colors: entry.colors, spendOnly: entry.spendOnly ?? null });
  const produced = event('mana_produced', { playerId, source: object.id, amount: entry.amount, colors: [...entry.colors] });
  state.events.push(produced);
  // F (2026-09-22, Pristine Talisman): korzystny rider zdolności many wykonuje
  // się TAK SAMO przy auto-tapie jak przy ręcznej aktywacji (L48: oferta =
  // płatność). Zdolności many omijają stos (CR 605.1a), więc rider stosuje się
  // natychmiast, bez wpisu na stos.
  for (const rider of entry.riders ?? []) {
    if (rider?.type !== 'gain_life') continue;
    changeLife(state, playerId, rider.amount ?? 1);
  }
  return [tappedEvent, mana, produced];
}

export function tapTreasureForMana(state, playerId, objectId, { grantColor = null } = {}) {
  const object = state.objects.get(objectId);
  if (!object || object.zone !== 'battlefield' || object.tapped || object.detained) throw new Error('Nielegalne źródło many (auto-tap)');
  const ability = treasureManaAbilityOf(object);
  if (!ability) throw new Error('Nielegalne źródło Skarbu (auto-tap)');
  // Koszt {T},Sacrifice — poświęcenie jest częścią kosztu PRZED efektem (CR 601.2h).
  // Dla spójności z ręczną aktywacją emitujemy object_tapped, potem permanent_sacrificed.
  const tappedEvent = event('object_tapped', { objectId, playerId, forMana: true });
  state.events.push(tappedEvent);
  // Audyt PR #156 (F2, klasa L109/L41): strefa śmierci z choke pointu
  // `deathZoneFor` (finality / exileIfDiesThisTurn / Kumano), jak KAŻDA inna
  // ścieżka poświęcenia — ręczne 'graveyard' było drugą kopią reguły
  // „gdzie ląduje poświęcony obiekt" (dziś równoważną dla tokenów Skarbu,
  // ale rozjazdową dla animowanego Skarbu ze znacznikiem finality).
  const toZone = deathZoneFor(state, object);
  const destId = `${toZone}-${state.objectSequence++}`;
  const moved = moveObjectDirectly(state, objectId, toZone, destId);
  state.events.push(event('permanent_sacrificed', {
    fromId: objectId, objectId: destId, playerId, object: moved, cardId: moved.cardId, toZone,
    departureGroupId: `mana-${objectId}-${destId}`,
  }));
  const colors = grantColor ? [grantColor] : ability.colors;
  const mana = addMana(state, playerId, ability.amount, { colors, fromTreasure: true });
  const produced = event('mana_produced', { playerId, source: objectId, amount: ability.amount, colors: [...colors] });
  state.events.push(produced);
  return [tappedEvent, mana, produced];
}

/**
 * A: auto-tap KOSZTOWEGO źródła many (lustro tapFreeManaSource + finansowanie
 * kosztu). Kolejność (CR 601.2h/602): NAJPIERW bramka (fundableCostedSources
 * na AKTUALNYM stanie — atomowość: throw PRZED mutacją, jak planGrant/
 * producible w spendMana), potem tapnięcie ŚWIEŻYCH źródeł darmowych (lądy +
 * wolne — kosztowe nie finansują kosztowych), konsumpcja kosztu z puli (koszt
 * zdolności: pula ograniczona DOZWOLONA, jak przy ręcznej aktywacji),
 * tapnięcie źródła i produkcja. Zdarzenia lądują w state.events (jak reszta
 * auto-tapu w spendMana).
 */
export function tapCostedManaSource(state, playerId, entry, { preserveColors = [], requirements = [], purpose = {} } = {}) {
  const object = state.objects.get(entry.object.id);
  if (!object || object.zone !== 'battlefield' || object.tapped || object.detained) throw new Error('Nielegalne źródło many (auto-tap)');
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player) throw new Error('Nieznany gracz');
  // Atomowość: bramka na aktualnym stanie (wcześniejsze tapnięcia tej płatności
  // mogły zjeść bazę) — throw PRZED jakąkolwiek mutacją.
  const passing = fundableCostedSources(state, playerId, requirements, null, purpose);
  if (!passing.some((row) => row.object.id === entry.object.id)) throw new Error('Brak kolorowej many');
  const costTotal = entry.costGeneric + entry.costPips.length;
  if (costTotal > 0) {
    const poolUnits = () => [...expandManaPool(player.manaPool), ...expandManaPool(player.restrictedPool ?? {})];
    const prePool = poolUnits();
    const pipReqs = singleColorRequirements(entry.costPips);
    // Nowo-tapnięta mana (świeża) — pula sprzed finansowania się NIE liczy:
    // generic kosztu pochodzi ze ŚWIEŻYCH (bramka (iv) przypisała pulę pipom).
    let newlyTapped = 0;
    // (1) pipy kosztu: pula albo świeże w kolorze (lądy, w tym grantowe —
    // grant da DOWOLNY kolor, więc jest zdolny zawsze — potem wolne).
    // Ten sam wybór co bramka (firstUncoveredPipColor): identyczny wynik.
    for (const land of untappedLandManaSources(state, playerId)) {
      if (matchColorRequirements(poolUnits(), pipReqs)) break;
      const srcColors = getSourceForObject(land, state)?.colors ?? [];
      const grant = grantManaOnLand(state, land.id);
      if (!unitCoversAnyRequirement(srcColors, pipReqs) && grant <= 0) continue;
      const need = grant > 0 ? firstUncoveredPipColor(poolUnits(), pipReqs) : null;
      tapLandForMana(state, playerId, land.id, { grantColor: grant > 0 ? (need ?? srcColors[0] ?? 'G') : null });
      newlyTapped += grant > 0 ? grant : 1;
    }
    for (const free of untappedFreeManaSources(state, playerId)) {
      if (matchColorRequirements(poolUnits(), pipReqs)) break;
      if (!unitCoversAnyRequirement(free.colors, pipReqs)) continue;
      tapFreeManaSource(state, playerId, free);
      newlyTapped += free.amount;
    }
    // Obrona w głąb: bramka gwarantuje pokrycie, więc ten throw jest
    // nieosiągalny — ale NIGDY nie płacimy kosztu maną innego koloru.
    if (!matchColorRequirements(poolUnits(), pipReqs)) throw new Error('Brak kolorowej many');
    // (2'') generic kosztu: ŚWIEŻE w pierwszej kolejności (pula rezerwowa —
    // przypisana pipom przez (iv); preserve w (3) chroni jej resztki).
    // WYJĄTEK (oszczędność tapnięć): pula sprzed finansowania kryje pipy
    // i ma costTotal jednostek POZA chronionymi kolorami wymagań — wtedy
    // konsumpcja (sort preserve-last) zje WYŁĄCZNIE niechronione (rozłączne
    // kolorystycznie z wymaganiami, więc nieprzypisane w (iv)) i świeże
    // tapnięcia są zbędne (ląd zostaje odkręcony do walki).
    const preserveSet = new Set(preserveColors);
    const poolPaysFreely = poolPaysFreelyFor(prePool, pipReqs, costTotal,
      singleColorRequirements(preserveSet));
    // Mielące bibliotekę na końcu, jak reszta auto-tapu.
    const anyLands = untappedLandManaSources(state, playerId).slice().sort((a, b) =>
      (millsLibraryOnTap(state, a) ? 1 : 0) - (millsLibraryOnTap(state, b) ? 1 : 0));
    for (const land of anyLands) {
      if (poolPaysFreely) break;
      if (newlyTapped >= entry.costGeneric && (player.mana ?? 0) >= costTotal) break;
      const grant = grantManaOnLand(state, land.id);
      const srcColors = getSourceForObject(land, state)?.colors ?? [];
      tapLandForMana(state, playerId, land.id, { grantColor: grant > 0 ? (srcColors[0] ?? 'G') : null });
      newlyTapped += grant > 0 ? grant : 1;
    }
    for (const free of untappedFreeManaSources(state, playerId)) {
      if (poolPaysFreely) break;
      if (newlyTapped >= entry.costGeneric && (player.mana ?? 0) >= costTotal) break;
      tapFreeManaSource(state, playerId, free);
      newlyTapped += free.amount;
    }
    // Obrona w głąb (jak wyżej): bramka gwarantuje sumę.
    if ((player.mana ?? 0) < costTotal) throw new Error('Niewystarczająca mana');
    // (3) konsumpcja kosztu: koszt ZDOLNOŚCI (restricted DOZWOLONE — pula
    // Powerstone płaci zdolności legalnie); kolory wymagań płatności chronione
    // (preserve — zjedzone tylko w ostateczności). Księgowanie jak spendMana
    // (consumeManaPool rusza tylko mapy): mana, Skarb (ta sama aproksymacja
    // „skarbowa najpierw", Marut deterministycznie), artifactOnlyMana za mapą.
    // Bez osobnego mana_changed — transfer wewnętrzny (net widać w evencie płatności).
    consumeManaPool(player, costTotal, pipReqs, true, preserveColors);
    player.mana -= costTotal;
    const treasureUsed = Math.min(player.treasureMana ?? 0, costTotal);
    if (treasureUsed > 0) player.treasureMana -= treasureUsed;
    if ((player.treasureMana ?? 0) === 0) player.treasureManaColors = [];
    player.artifactOnlyMana = Object.values(player.restrictedPool ?? {}).reduce((a, b) => a + b, 0);
  }
  // Aktywacja (lustro tapFreeManaSource: produkcja z efektu). Bez {T} w koszcie
  // (Devotee) obiekt ZOSTAJE odkręcony (blokuje!), a schodzi budżet
  // once-per-turn — ta sama ewidencja co aktywacja manualna, więc ręczne
  // i auto dzielą jeden limit (L48: oferta = wykonanie w obie strony).
  if (entry.tapCost === false) {
    state.abilityActivatedThisTurn = {
      ...(state.abilityActivatedThisTurn ?? {}),
      [`${object.id}:${entry.abilityIndex}`]: true,
    };
  } else {
    state.objects.set(object.id, Object.freeze({ ...object, tapped: true }));
    state.events.push(event('object_tapped', { objectId: object.id, playerId, forMana: true }));
  }
  addMana(state, playerId, entry.amount, { colors: entry.colors, spendOnly: entry.spendOnly ?? null });
  state.events.push(event('mana_produced', { playerId, source: object.id, amount: entry.amount, colors: [...entry.colors] }));
}

export function producibleMana(state, playerId, excludeSourceId = null, purpose = {}, reqs = null) {
  // M174/B (Immersturm Skullcairn, klasa L48): koszt zdolności z {T}
  // WŁASNEGO źródła many — źródło tapnięte kosztem nie zapłaci już many,
  // więc oferta liczy zdolność BEZ niego (excludeSourceId); płatność i tak
  // je pomija (jest tapnięte przed spendMana).
  // Batch 44 (Heap Gate): koszt może tapować WIĘCEJ źródeł naraz ({T} źródła
  // + „tap an untapped Gate") — excludeSourceId przyjmuje też tablicę id.
  const excluded = excludeSourceId == null
    ? null
    : new Set(Array.isArray(excludeSourceId) ? excludeSourceId : [excludeSourceId]);
  const player = state.players.find((entry) => entry.id === playerId);
  let fromLands = 0;
  for (const land of untappedLandManaSources(state, playerId)) {
    if (excluded != null && excluded.has(land.id)) continue;
    const grant = grantManaOnLand(state, land.id);
    fromLands += grant > 0 ? grant : 1;
  }
  // M179/D: nielandowe źródła czystej many liczą się do oferty rzutów.
  let fromFree = 0;
  for (const entry of untappedFreeManaSources(state, playerId, excludeSourceId, purpose)) fromFree += entry.amount;
  // Pula: mana ograniczona liczy się WYŁĄCZNIE, gdy cel wydania jest dozwolony.
  const restrictedInPool = unavailableRestrictedPoolCount(player, purpose);
  const base = Math.max(0, (player?.mana ?? 0) - restrictedInPool) + fromLands + fromFree;
  // A: netto źródeł kosztowych — TYLKO przechodzących bramkę-symulację
  // (fundableCostedSources: koszty płaci baza). `reqs` (pip(y) płatności, null
  // = nieznane = tryb ostrożny) muszą przyjść ze strony wołającej — bez nich
  // bramka nie widzi end-checku dla pipów i źródła z pipami kosztu wypadają.
  // Netto DOKŁADNE (produkcja − CAŁY koszt, pipy też — dawne max(0, amount −
  // costGeneric) zawyżało Apprentice {U} o 1 (pip kosztu zjada jednostkę bazy,
  // a symulacja to księguje: producible ≡ końcowa liczba jednostek ≥ 0).
  let fromCosted = 0;
  for (const entry of fundableCostedSources(state, playerId, reqs, excludeSourceId, purpose)) {
    fromCosted += entry.amount - entry.costGeneric - entry.costPips.length;
  }
  // M179/E: Treasure Tokens - liczą się do oferty rzutu (deska bez stocku many).
  // Dawny model wymagał ręcznej aktywacji {T},Sacrifice przed rzutem — offer=
  // payment (L48) nie widział skarbów w producibleMana i canPayColoredCost,
  // więc Waveskimmer Aven {2}{G}{W}{U} z deską Forest+Mountain+Gond/Heap+2xTreasure
  // nie miał oferty cast mimo 6 źródeł (4 landy +2 skarby) i kolorów any od
  // Gond Gate (union via manaColorsIgnoringCosts). Skarb to {T},Sacrifice:any
  // (tap+sacrifice, length 2 → nie free, nie costed), więc dodajemy jego
  // jednostki jawnie — pool już w `base`, tu tylko untapped tokeny na stole.
  let fromTreasureBoard = 0;
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (excluded != null && excluded.has(id)) continue;
    const ability = activatableTreasureAbilityOf(object, playerId);
    if (!ability) continue;
    fromTreasureBoard += ability.amount;
  }
  return base + fromCosted + fromTreasureBoard;
}

/**
 * Czy gracz ma kolorowe źródła many potrzebne do rzucenia karty.
 * Używa mapy MANA_COSTS (Scryfall mana_cost) sparsowanej przez parseManaCost
 * oraz listy kontrolowanych źródeł (allControlledManaSources).
 *
 * Dla testów bez lądów (addMana bez źródeł) zwracamy true – testy core
 * operują pulą many bez landów, a kolorowa walidacja dotyczy realnych gier
 * z lądami na stole (bug Sweet Oblivion: 2 Plains → U1).
 */
/**
 * MtG-castability kolorów (kolorowa pula, cz. 7): czy MANY UŻYTECZNE —
 * kolorowa pula (player.manaPool) + NIETAPNIĘTE źródła (da się tapnąć) — pokryją
 * pip(y) kolorowe + część generyczną. Sprawdzane PRZED tapnięciem: do rzutu
 * trzeba źródeł, których MOŻNA UŻYĆ, a nie zużytych (tapniętych). Różnica vs
 * stary model (allControlledManaSources liczył też tapnięte = nonsens): teraz
 * tapnięte źródło nie liczy się (jego mana jest w puli jako kolorowa jednostka).
 */
/**
 * Przypisanie koloru zdolności grant (Nature's Embrace: dwa many JEDNEGO
 * koloru) spójne z canPayColoredCost. spendMana nie może brać „pierwszego
 * pipa" — wtedy oferta (backtracking) mówi TAK, a płatność pada
 * (Island + Plains+Embrace vs {U}{G}).
 */
export function planGrantManaColors(state, playerId, requirements, excludeSourceId = null, purpose = {}, extraUnits = [], ignorePool = false) {
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player) return null;
  // A: plan kosztowych Z GÓRY (granty zużyte finansowaniem wypadają z grantLands).
  const costedPlan = fundableCostedPlan(state, playerId, requirements, excludeSourceId, costedPurposeOf(purpose));
  // N: `extraUnits` = jednostki many osiągalne legalną aktywacją zdolności
  // many o koszcie ręcznym (manualManaOfferUnits w abilities.js, CR 605.3a)
  // — TYLKO dla ofert (canPayColoredCostForOffer); płatność liczy je, gdy
  // realnie trafią do puli. Traktowane jak jednostki puli (aktywacja
  // poprzedza płatność).
  const units = [...(ignorePool ? [] : spendablePoolUnits(player, purpose)), ...(extraUnits ?? []).map((u) => [...u])];
  // Wykluczenia (M174/B + once-per-turn): id własne + klucze id:indeks
  // (te drugie nie matchują lądów — celowo, tylko lister kosztowych).
  const excludedGrant = excludeSourceId == null
    ? null
    : new Set(Array.isArray(excludeSourceId) ? excludeSourceId : [excludeSourceId]);
  const grantLands = [];
  for (const obj of untappedLandManaSources(state, playerId)) {
    // M174/B (L48): źródło tapowane kosztem zdolności nie płaci jej pipów.
    if (excludedGrant != null && excludedGrant.has(obj.id)) continue;
    // A: grant zużyty finansowaniem kosztowych — tapnięty-zniknięty (patrz wyżej).
    if (costedPlan.grantSpent.has(obj.id)) continue;
    const grant = grantManaOnLand(state, obj.id);
    if (grant > 0) grantLands.push({ id: obj.id, grant });
    else {
      const src = getSourceForObject(obj, state);
      units.push(src?.colors ?? []);
    }
  }
  // M179/D: jednostki z nielandowych źródeł czystej many (kolor efektu).
  for (const entry of untappedFreeManaSources(state, playerId, excludeSourceId, purpose)) {
    for (let i = 0; i < entry.amount; i += 1) units.push([...entry.colors]);
  }
  // A: jednostki źródeł kosztowych (bramka-symulacja — koszty płaci baza;
  // wierszy brak (jak wolne): wiersze niosą tylko granty lądów). Cel
  // konserwatywny (jak pula wyżej: tylko manaPool, bez restricted) —
  // planGrant nie bierze purpose (pre-existing), więc bramka też nie.
  // Granty zużyte finansowaniem traktujemy jako tapnięte-zniknięte (plan
  // mówi, które) — inaczej obie strony wydałyby ten sam grant dwukrotnie.
  for (const entry of costedPlan.entries) {
    for (let i = 0; i < entry.amount; i += 1) units.push([...entry.colors]);
  }
  // M179/E: Treasure Tokens jako jednostki any do pokrycia pipów kolorowych.
  // Nie są w untappedFree (tap+sacrifice → extraCostKeys) ani w costed (land
  // wykluczone / costKeys nie matchuje sacrifice), więc dodajemy je jawnie.
  // Pool (player.manaPool) już w `units`, tu tylko untapped tokeny na stole.
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (excludedGrant != null && excludedGrant.has(id)) continue;
    if (costedPlan.grantSpent.has(id)) continue;
    const ability = activatableTreasureAbilityOf(object, playerId);
    if (!ability) continue;
    for (let i = 0; i < ability.amount; i += 1) units.push([...ability.colors]);
  }
  if (grantLands.length === 0) {
    return matchColorRequirements(units, requirements) ? [] : null;
  }
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  const assignment = [];
  const tryAssign = (idx) => {
    if (idx >= grantLands.length) return matchColorRequirements(units, requirements);
    const n = grantLands[idx].grant;
    for (const c of COLORS) {
      for (let i = 0; i < n; i += 1) units.push([c]);
      assignment[idx] = c;
      if (tryAssign(idx + 1)) return true;
      for (let i = 0; i < n; i += 1) units.pop();
    }
    return false;
  };
  if (!tryAssign(0)) return null;
  return grantLands.map((g, i) => ({ id: g.id, color: assignment[i], grant: g.grant }));
}

export function canPayColoredCost(state, playerId, requirements, excludeSourceId = null, purpose = {}) {
  // MtG-castability KOLORÓW: czy pip(y) kolorowe da się dopasować do dostępnych
  // jednostek many (kolorowa pula + NIETAPNIĘTE źródła — da się tapnąć). Sprawd-
  // zane PRZED tapnięciem (do rzutu trzeba źródeł, których można UŻYĆ). AMOUNT
  // (efektywny koszt vs producibleMana) jest sprawdzany OSOBNO na ścieżkach
  // rzutów — tu rozłączamy kolor od sumy (m.in. Metalcraft/Sculptor redukują
  // generic, więc nie liczymy go tu). excludeSourceId — patrz producibleMana
  // (koszt z {T} własnego źródła many, M174/B).
  return planGrantManaColors(state, playerId, requirements, excludeSourceId, purpose) !== null;
}

/**
 * N: wariant OFERTOWY canPayColoredCost — czy pip(y) da się dopasować do many
 * osiągalnej przy dopuszczaniu legalnych aktywacji many o koszcie ręcznym
 * (`extraUnits` z manualManaOfferUnits). Dla ofert rzutów wyłącznie; walidacja
 * i płatność zostają przy canPayColoredCost (granica jak przy płatnościach K:
 * executor płaci wyłącznie z many wyprodukowanej; kreator many aktywuje źródło
 * na żądanie człowieka przed samą płatnością).
 */
export function canPayColoredCostForOffer(state, playerId, requirements, extraUnits, excludeSourceId = null, purpose = {}) {
  return planGrantManaColors(state, playerId, requirements, excludeSourceId, purpose, extraUnits) !== null;
}

/**
 * Audyt PR #168/A-1 (CR 702.51a): convoke ZASTĘPUJE płatność maną, nie
 * produkuje jej. Wspólny podział kosztu dla oferty i walidacji (L41).
 * Kolorowe tapnięcie musi pokryć OSOBNY pip (ważne dla hybryd {R/G});
 * `generic` może pokrywać tylko część generyczną całkowitego kosztu.
 */
function convokeRemainingCost(totalMana, requirements, units) {
  if (units.length > totalMana || !Number.isInteger(totalMana) || totalMana < 0) return null;
  // Każdy kolor opłacony stworem pokrywa OSOBNY pip — dopasowanie (Kuhn),
  // nie zachłanne „pierwszy pasujący pip”: przy {R/G}{R} jednostki R, G
  // zachłannie odrzucało (R zabierał hybrydę), choć R→{R}, G→{R/G} jest
  // legalne. Ta sama funkcja liczy resztę w kontrolerach (protokół).
  return remainingAfterPayments(totalMana, requirements, {
    convokePayments: units.map((color) => ({ color })),
  });
}

/**
 * PMSSB-72 + audyt #168/A-1/A-12 (Convoke, CR 702.51a): opcjonalna płatność
 * stworami. Gracz MOŻE tapnąć stwora zamiast many również gdy mana wystarcza
 * (może ją zachować na kolejny czar). Ten sam podział kosztu i źródła co
 * walidacja `castPermanent` (L41): stwór z manową zdolnością może konwokować,
 * ale wybrany do convoke nie może jednocześnie płacić brakującej many.
 * Zachowaj deterministyczny limit ofert z PMSSB-72; brak w nim wszystkich
 * kombinacji na dużej planszy pozostaje świadomą granicą UI (L19).
 */
export function convokePaymentSeed(state, playerId, object, totalMana, requirements, purpose = {}) {
  if (!object?.convoke || !Number.isInteger(totalMana) || totalMana <= 0) return null;
  const needed = new Set(requirements.flat());
  const eligible = [...state.objects.values()].filter((o) => o.zone === 'battlefield' && o.controllerId === playerId
    && o.kind === 'creature' && !o.tapped);
  if (eligible.length === 0) return null;
  const castable = (payments) => {
    const remaining = convokeRemainingCost(totalMana, requirements, payments.map((p) => p.color));
    if (!remaining) return false;
    const excludedIds = payments.map((p) => p.creatureId);
    if (producibleMana(state, playerId, excludedIds, purpose, remaining.requirements) < remaining.amount) return false;
    return hasColorRequirements(state, playerId, remaining.requirements, purpose, excludedIds);
  };
  // A-12: nie pomijaj convoke, gdy dostępna mana sama wystarcza. CR 702.51a
  // pozwala zdecydować, których stworów użyć ZAMIAST many, a nie tylko jak
  // wypełnić niedobór.
  // A-9 (audyt #168): zanim zaczniemy wykładnicze warianty, odetnij
  // obowiązkowy pip, którego NIE pokryje żadna dostępna mana ani żaden
  // pozostający stwór. To tylko warunek konieczny (pipy sprawdzamy też łącznie
  // w castable), więc nie odrzuca legalnych podziałów ani hybryd.
  const pipsNeedingCreature = requirements.filter((pip) =>
    !hasColorRequirements(state, playerId, [pip], purpose));
  const colorsAfter = Array(eligible.length + 1);
  colorsAfter[eligible.length] = new Set();
  for (let i = eligible.length - 1; i >= 0; i -= 1) {
    colorsAfter[i] = new Set([...colorsAfter[i + 1], ...(eligible[i].colors ?? [])]);
  }
  const canStillCoverPips = (index, picks) => {
    if (pipsNeedingCreature.length === 0) return true;
    const colored = picks.filter((p) => p.color !== 'generic').map((p) => [p.color]);
    const unpaid = matchUnitsToPips(colored, requirements).uncovered;
    return unpaid.every((pip) => !pipsNeedingCreature.includes(pip)
      || pip.some((color) => colorsAfter[index].has(color)));
  };
  if (!canStillCoverPips(0, [])) return null;
  // Opcje dla każdego stwora: brak / {1} / kolor, który jest w koszcie i na stworze.
  const options = eligible.map((creature) => [null, 'generic',
    ...(creature.colors ?? []).filter((color) => needed.has(color))]);
  // Sprawdzenie istnienia: przegląd zatrzymuje się na PIERWSZEJ legalnej
  // płatności (ziarno), nie zbiera wariantów.
  const found = [];
  const walk = (index, picks) => {
    if (found.length >= 1) return;
    if (picks.length > totalMana || !canStillCoverPips(index, picks)) return;
    if (index === eligible.length) {
      if (picks.length > 0 && castable(picks)) {
        found.push([...picks]);
      }
      return;
    }
    walk(index + 1, picks);
    for (const color of options[index]) {
      if (color === null) continue;
      walk(index + 1, [...picks, { creatureId: eligible[index].id, color }]);
    }
  };
  walk(0, []);
  if (found.length === 0) return null;
  return {
    convokePayments: found[0],
    paymentChoice: {
      field: 'convokePayments',
      candidates: eligible.map((creature) => ({
        id: creature.id, colors: (creature.colors ?? []).filter((color) => needed.has(color)),
      })),
      total: totalMana,
      requirements: requirements.map((pip) => [...pip]),
      max: Math.min(eligible.length, totalMana),
    },
  };
}

/**
 * Batch 70 (Improvise, CR 702.126a): „For each generic mana in this spell's
 * total cost, you may tap an untapped artifact you control rather than pay that
 * mana.” CR 702.126b: to NIE jest koszt dodatkowy ani alternatywny — działa po
 * ustaleniu kosztu całkowitego, więc odejmujemy wyłącznie od części generycznej.
 * Dlatego tapnięcie artefaktu nie może pokryć pipsa kolorowego ani `{C}`
 * (ruling AER 2017-02-09 do Fen Hauler: „you can't pay colored or {C} costs
 * this way”), a artefakt, którym zapłacono, nie jest już dostępny jako źródło
 * many (wchodzi do `excludeSourceIds` rachunku `producibleMana`).
 *
 * Oferta = walidacja (L48): ta sama arytmetyka `improviseRemainingCost` stoi
 * w `castPermanent`. Zwracamy warianty jako listy `{ artifactId }`; limit
 * ofert jak przy convoke (PMSSB-72/L19) — duża plansza nie może zalać panelu.
 */
export function improvisePaymentSeed(state, playerId, object, totalMana, requirements, purpose = {}) {
  if (!object?.improvise || !Number.isInteger(totalMana)) return null;
  const genericSlots = Math.max(0, totalMana - requirements.length);
  if (genericSlots === 0) return null;
  const eligible = [...state.objects.values()].filter((entry) => entry.zone === 'battlefield'
    && entry.controllerId === playerId && !entry.tapped
    && (entry.types ?? []).includes('Artifact'));
  if (eligible.length === 0) return null;
  // Kolejność deterministyczna: najpierw artefakty BEZ zdolności many (nie tracimy
  // źródła), potem pozostałe po id. Dzięki temu pierwszy wariant jest najtańszy
  // strategicznie i stabilny między turami.
  const ordered = [...eligible].sort((a, b) => {
    const manaA = (a.abilities ?? []).some((ability) => ability?.type === 'activated' && ability?.cost?.mana != null) ? 1 : 0;
    const manaB = (b.abilities ?? []).some((ability) => ability?.type === 'activated' && ability?.cost?.mana != null) ? 1 : 0;
    return manaA - manaB || String(a.id).localeCompare(String(b.id));
  });
  const found = [];
  const walk = (index, picked) => {
    if (found.length >= 1) return; // istnienie: pierwsza legalna płatność
    if (picked.length > genericSlots) return;
    if (index === ordered.length) {
      if (picked.length > 0) {
        const excluded = picked.map((entry) => entry.id);
        if (producibleMana(state, playerId, excluded, purpose, requirements) >= totalMana - picked.length) {
          found.push(picked.map((entry) => ({ artifactId: entry.id })));
        }
      }
      return;
    }
    walk(index + 1, picked);
    walk(index + 1, [...picked, ordered[index]]);
  };
  walk(0, []);
  if (found.length === 0) return null;
  return {
    improvisePayments: found[0],
    paymentChoice: {
      field: 'improvisePayments',
      candidates: ordered.map((entry) => ({ id: entry.id, colors: [] })),
      total: totalMana,
      requirements: requirements.map((pip) => [...pip]),
      max: Math.min(ordered.length, genericSlots),
    },
  };
}

function hasColorRequirements(state, playerId, requirements, purpose = {}, excludeSourceIds = null) {
  if (requirements.length === 0) return true;
  return canPayColoredCost(state, playerId, requirements, excludeSourceIds, purpose);
}

function hasColorManaForCard(state, playerId, cardId, phyrexianPayWithLife = 0, purpose = {}) {
  const costStr = MANA_COSTS[cardId];
  if (!costStr) return true; // brak danych (landy) – nie walidujemy
  const parsed = parseManaCost(costStr);
  if (!parsed) return true;
  if (parsed.colored.length === 0 && parsed.hybrid.length === 0 && parsed.phyrexian.length === 0) return true;
  const requirements = coloredPipsOf(cardId, phyrexianPayWithLife);
  return hasColorRequirements(state, playerId, requirements, purpose);
}

function hasColorManaForObject(state, playerId, object, phyrexianPayWithLife = 0) {
  if (!object) return true;
  if (object.kind === 'land') return true;
  // Bramka kolorów RZUTU czaru: purpose = ten czar (mana ograniczona drukiem nie płaci nie-artefaktu).
  return hasColorManaForCard(state, playerId, object.cardId, phyrexianPayWithLife, spellManaPurpose(object));
}

/**
 * M69 (Security Rhox): dostępna mana ze Skarbów — pula (`treasureMana`,
 * śledzona per jednostka przy addMana with fromTreasure) + nietapnięte źródła
 * skarbona polu bitwy. Koszt alternatywny „Spend only mana produced by
 * Treasures".
 *
 * Źródła nie są dobierane po ID karty (dawniej: literał token_treasure) ani po
 * tylko po DESKRYPTORZE zdolności (`treasureManaAbilityOf` w mana-sources.js).
 * Audyt PR #93 (tura 3), decyzja właściciela: rdzeń nie zna żadnej karty po
 * nazwie (ADR 0002), a Skarb jest definicją w katalogu tokenów.
 */
export function treasureManaAvailable(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  let total = player?.treasureMana ?? 0;
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    const ability = activatableTreasureAbilityOf(object, playerId);
    if (!ability) continue;
    total += ability.amount;
  }
  return total;
}

/**
 * Kolory, jakimi może zapłacić jednostka skarbowej many: unia kolorów z puli
 * (to, co już wyprodukowano) i z deskryptorów zdolności na polu bitwy. Dawniej
 * literał ['W','U','B','R','G'] powtarzany w dwóch miejscach tego pliku.
 */
export function treasureManaColorUnits(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  const kolory = new Set(player?.treasureManaColors ?? []);
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    const ability = activatableTreasureAbilityOf(object, playerId);
    if (!ability) continue;
    for (const color of ability.colors) kolory.add(color);
  }
  return [...kolory];
}

/**
 * M159/F2 (audyt PR #66, L48 oferta=walidacja): czy gracza STAĆ na rzut karty
 * za koszt madness. Lustro bramek płatności castPermanent(madnessCast:true)/
 * castMadnessSpell: redukcje generyczne, producibleMana i pipy KOSZTU
 * MADNESS (M161/O2 — nie pipy karty; dla karty o innych kolorach kosztu
 * madness niż bazowy to jedyna słuszna bramka). PlayerView oferuje
 * resolve_madness_cast { cast: true } wyłącznie, gdy ta funkcja zwraca
 * true — inaczej oferta bez skutku kończy się rejectem, a bot
 * (cast=60 > odmowa=0) crashuje sesję.
 */
export function canPayMadnessCost(state, playerId, object) {
  if (!object?.madness) return false;
  let cost = object.madness.cost ?? object.manaCost ?? 0;
  cost = reduceGenericCost(object.cardId, cost, costReductionForSpell(state, object) + conditionalCostReduction(state, object));
  // M259/B3: manaCost od teraz niesie PEŁNĄ wartość kosztu (włącznie z
  // symbolami phyrexian — CR 202.3), więc madness/manaCost nie potrzebuje
  // doliczania phyrexian (dotąd podwójnie liczyło symbol przy rzucie).
  const requirements = (object.madness.colors ?? []).map((color) => [color]);
  if (producibleMana(state, playerId, null, spellManaPurpose(object), requirements) < cost) return false;
  return hasColorRequirements(state, playerId, requirements, spellManaPurpose(object));
}

export function castPermanent(state, playerId, objectId, { faceDown = false, phyrexianPayWithLife = 0, exileTargetId = null, kicked = false, offspring = false, treasureAlt = false, warpCast = false, madnessCast = false, surgeCast = false, abilityWindowCast = false, suspendCast = false, delveExileIds = null, convokePayments = null, improvisePayments = null, xValue = 0 } = {}) {
  const player = state.players.find((entry) => entry.id === playerId);
  const object = state.objects.get(objectId);
  // Zaplotowana karta leży w exile (plotted: true) i rzuca się BEZ kosztu many
  // (CR 702.170 — „Cast it as a sorcery on a later turn without paying its
  // mana cost"). Batch 24: Spinewoods Paladin — plot dla permanentów.
  const suspendedCast = Boolean(suspendCast && object?.zone === 'exile' && object.suspended
    && object.timeCounters === 0 && state.pendingSuspendCast?.objectId === objectId
    && state.pendingSuspendCast?.playerId === playerId);
  if (suspendCast && !suspendedCast) throw new Error('Nielegalne okno rzutu suspend');
  // Bez innych kosztów alternatywnych w darmowym rzucie.
  if (suspendedCast && (faceDown || warpCast || madnessCast || treasureAlt || surgeCast || phyrexianPayWithLife)) {
    throw new Error('Suspend wyklucza inne koszty alternatywne');
  }
  const plotted = object?.zone === 'exile' && object.plotted;
  // Batch 47 (Caves of Chaos Adventurer, CR 309.7): karta wygnana impulse
  // po UKOŃCZONYM lochu gra się „without paying its mana cost" — tak jak
  // plot. Flagę ustawia efekt wygnania (exile_top_playable_until_next_turn),
  // tutaj tylko ZERUJEMY koszt; bez tego pole byłoby martwe (L48: oferta
  // i płatność muszą znać tę samą regułę).
  const freeImpulse = isFreeImpulseCast(object);
  // M158/Batch 39 (CR 702.35): rzut za koszt madness z exile (karta
  // odrzucona z madnessReady) — timing ignorowany (rzut w rozstrzyganiu
  // zdolności, jak rebound/suspend).
  const madnessLive = object?.zone === 'exile' && object.madnessReady;
  // M154 (Batch 38, Warp): karta z warpReady (wygnana po warp-caście w końcowym
  // kroku) można rzucić w późniejszej turze ZA KOSZT WARP (nie za darmo).
  const warpReady = object?.zone === 'exile' && object.warpReady;
  // Audyt PR #93 / znalezisko I (CR 702.170d): „on a later turn" — can't cast
  // the same turn you plotted. Ten sam predykat co w ścieżce czarów
  // (`plottedCastAllowed`) — jedno miejsce prawdy w impulse-window.js.
  if (plotted && !plottedTurnReached(object, state)) {
    throw new Error('Plot: można rzucić dopiero w późniejszej turze');
  }
  // Audyt PR #93 / znalezisko J (CR 702.185a): „after the current turn has
  // ended" — karta wygnana po warp-caście czeka w exile do następnej tury.
  if (warpReady && !warpTurnReached(object, state)) {
    throw new Error('Warp: kartę wygnaną można rzucić dopiero w późniejszej turze');
  }
  // Batch 47 (Gila Courser, Caves of Chaos Adventurer): PERMANENT wygnany
  // impulsem jest grywalny z exile do konca wskazanej tury (CR 601.2b).
  // Bez tej bramki oferta pokazywala ruch, ktorego walidacja nie przyjmowala.
  const impulseLive = canPlayByImpulseFromExile(object, state);
  // Linkowane pozwolenie trwa bez limitu tur, ale wyłącznie podczas tego
  // konkretnego pobytu obiektu w exile (CR 400.7 / 611.2).
  const linkedExileCast = canCastByLinkedExilePermission(object, playerId);
  // Audyt PR #92: rzut w oknie nierozstrzygniętej zdolności (patrz
  // `requireSpell` w spells.js) jest samodzielnym uprawnieniem do wzięcia
  // karty z exile — bez stempla `playableUntilTurn` na obiekcie, bo oknem
  // jest decyzja, a nie efekt trwający do końca tury.
  if (!player || !object || object.controllerId !== playerId || (object.zone !== 'hand' && !plotted && !warpReady && !madnessLive && !impulseLive && !linkedExileCast && !abilityWindowCast && !suspendedCast)) throw new Error('Nielegalny permanent');
  if (object.kind !== 'creature' && object.kind !== 'artifact' && object.kind !== 'enchantment') throw new Error('Ten obiekt nie jest zagrywalnym permanentem');
  // Flash (CR 702.8): permanent z flash można zagrać w każdej fazie (jak instant);
  // bez flash — tylko w swojej main phase (plot też rzuca się jako sorcery).
  // M381 (L41): pozwolenie może pochodzić też z GRANTU TURY („you may cast
  // Dinosaur spells this turn as though they had flash" — Cherished Hatchling).
  // Jedno źródło prawdy z ofertą (`hasFlashPermission`); przed M381 walidacja
  // patrzyła tylko na wydrukowany keyword i odrzucała komendę, którą sama
  // oferta publikowała (L48).
  const hasFlash = hasFlashPermission(state, playerId, object);
  // Grant tej tury może nieść dodatkowo zdolność nadawaną rzuconemu czarowi
  // („…and whenever you cast a Dinosaur spell this turn, it gains …").
  const flashGrant = (object.keywords ?? []).includes('flash') ? null : grantedFlashGrant(state, playerId, object);
  // M159/F1 (audyt PR #66, CR 702.35a + ruling DMU 2023-01-06): rzut za koszt
  // madness następuje przy rozstrzyganiu zdolności wyzwalanej (jak
  // suspend/rebound) i IGNORUJE timing — ruling: „Casting a spell with madness
  // ignores the timing rules based on the card's type." Także w cleanup
  // (odrzucenie ponad limit ręki) i w turze przeciwnika. Bez wyjątku bramka
  // odrzucała rzut, a heuristic-bot zawsze
  // wybierał cast:true → crash sesji „Bot wybrał nielegalną komendę".
  if (!hasFlash && !madnessCast && !abilityWindowCast && !suspendedCast && (state.turn.activePlayerId !== playerId || !['precombat_main', 'postcombat_main'].includes(state.turn.phase))) throw new Error('Zagranie poza main phase');
  // Timing sorcery (CR 307.1/117.1a): rzut permanenta bez flash wymaga
  // PUSTEGO stosu — czar idzie na stos i rozstrzyga się po rundzie passów.
  if (!hasFlash && !madnessCast && !abilityWindowCast && !suspendedCast && state.zones.stack.length > 0) throw new Error('Zagranie przy niepustym stosie');
  if (warpCast && !object.warp) throw new Error('Ta karta nie ma mechaniki warp');
  if (madnessCast && !object.madness) throw new Error('Ta karta nie ma mechaniki madness');
  // Surge (CR 702.117): koszt ALTERNATYWNY rzutu z ręki, legalny gdy ty (lub
  // sojusznik — w 1v1 tylko ty) rzuciłeś inny czar w tej turze. Płaci się
  // NORMALNĄ maną (inaczej niż treasureAlt). Gate liczony PRZED zagraniem tego
  // czaru: spellsCastThisTurnByPlayer > 0. Wyklucza inne warianty kosztu.
  if (surgeCast) {
    if (!object.surge) throw new Error('Ta karta nie ma mechaniki surge');
    if (faceDown || kicked || treasureAlt || warpCast || madnessCast || phyrexianPayWithLife > 0) {
      throw new Error('Koszt surge wyklucza morph/kicker/phyrexian/skarby/warp/madness');
    }
    if ((state.spellsCastThisTurnByPlayer?.[playerId] ?? 0) < 1) {
      throw new Error('Surge: wymaga rzucenia innego czaru w tej turze');
    }
  }
  if (warpCast && (faceDown || kicked || treasureAlt || phyrexianPayWithLife > 0)) throw new Error('Koszt warp wyklucza morph/kicker/phyrexian/skarby');
  let cost = (plotted || freeImpulse || suspendedCast) ? 0 : (warpCast ? (object.warp?.cost ?? object.manaCost ?? 0)
    : (madnessCast ? (object.madness?.cost ?? object.manaCost ?? 0)
      : (surgeCast ? (object.surge?.cost ?? object.manaCost ?? 0) : (object.manaCost ?? 0))));
  if (faceDown) {
    if (!object.morph || object.morph.cost == null) throw new Error('Ta karta nie może być zagrana twarzą w dół');
    // M111 (CR 601.2f + 708.2): rzut zakryty to czar-STWÓR bez innych typów,
    // więc obniżki „artifact spells cost {1} less" go nie dotyczą, ale
    // obniżki bez filtru typu — owszem. Modyfikatory liczymy na cechach
    // czaru zakrytego, nie karty.
    cost = reduceAlternativeCost(
      state,
      { ...object, types: ['Creature'], subtypes: [], colors: [] },
      object.morph.cost,
    );
  } else {
    // Modyfikatory kosztu z permanentów (Etherium Sculptor: artefakty tańsze
    // o {1}, CR 601.2f) — redukcja wyłącznie części generycznej, nie obejmuje
    // symboli phyrexian (doliczanych niżej) ani kosztu morph (alternatywnego).
    // M113: obniżka z permanentów ORAZ warunkowa obniżka samej karty
    // (Academy Journeymage: „{1} less if you control a Wizard").
    cost = reduceGenericCost(object.cardId, cost, costReductionForSpell(state, object) + conditionalCostReduction(state, object));
  }
  // Kicker (CR 702.33, Kor Sanctifiers): „You may pay an additional {W} as
  // you cast this spell" — wariant kicked dodaje koszt i pipy kolorów do
  // wymagań, a na permanencie ląduje flaga wasKicked (triggery „if it was
  // kicked" czytają condition). Kicker nie podlega obniżkom (koszt
  // dodatkowy, CR 601.2f — jak koszty alternatywne).
  if (kicked && !object.kicker) throw new Error('Ta karta nie ma mechaniki kicker');
  const kicker = kicked ? (object.kicker ?? null) : null;
  if (kicker?.returnLand) throw new Error('Kicker ze zwrotem lądu obsługują wyłącznie czary (instant/sorcery)');
  // Offspring (BLB, Rust-Shield Rampager): „You may pay an additional {2} as
  // you cast this spell" — dodatkowy koszt, jak kicker; przy opłaceniu
  // permanent dostaje wasOffspring, a ETB-trigger karty tworzy 1/1 token-kopię.
  if (offspring && !object.offspring) throw new Error('Ta karta nie ma mechaniki offspring');
  const offspringPaid = offspring ? (object.offspring ?? null) : null;
  // M69 (Security Rhox): „You may pay {R}{G} rather than pay this spell's mana
  // cost. Spend only mana produced by Treasures to cast it this way." — koszt
  // ALTERNATYWNY (CR 601.2b), bez redukcji generycznej; wyklucza morph/kicker/
  // phyrexian. Walidacja i płatność tylko maną ze Skarbów.
  const treasureAltCost = treasureAlt ? (object.treasureAltCost ?? null) : null;
  if (treasureAltCost) {
    if (faceDown || kicked || phyrexianPayWithLife > 0) throw new Error('Koszt alternatywny ze Skarbów wyklucza morph/kicker/phyrexian');
    cost = treasureAltCost.mana ?? 0;
  }
  // Plot – rzut bez kosztu many (bez koloru) – pomijamy walidację kolorową
  // (jak legalSpellCasts dla zaplotowanych czarów). Koszt alternatywny ze
  // Skarbów walidujemy osobno niżej.
  // M161/O2 (zasada właściciela 2026-08-20 — gotowość kodu na przyszłe karty):
  // przy koszcie alternatywnym madness/warp bramka kolorów sprawdza pipy
  // AKTYWNEGO kosztu alternatywnego, a nie pipy karty (dotąd
  // hasColorManaForObject → coloredPipsOf(cardId)). Dla dzisiejszego katalogu
  // tożsame (Revolutionist {5}{R} vs {3}{R}, Weftblade {5}{W} vs {2}{W}) —
  // pierwsza karta o innych kolorach kosztu madness/warp przechodzi przez
  // właściwą bramkę (obserwacja audytu PR #66).
  const altCostColors = madnessCast
    ? (object.madness?.colors ?? []).map((color) => [color])
    : warpCast
      ? (object.warp?.colors ?? []).map((color) => [color])
      : surgeCast
        ? (object.surge?.colors ?? []).map((color) => [color])
        : null;
  if (!plotted && !freeImpulse && !suspendedCast && !faceDown && !treasureAltCost && convokePayments == null) {
    // Audyt #168/A-1: przy convoke sprawdzamy pipy PO zweryfikowaniu
    // deklarowanych stworów i po odjęciu ich udziału z kosztu całkowitego
    // (także dla kosztu alternatywnego warp/madness/surge). Wczesna bramka
    // wyłącznie dla zwykłej płatności, w której nic nie może pokryć pipów.
    const colorGateOk = altCostColors
      ? hasColorRequirements(state, playerId, altCostColors, spellManaPurpose(object))
      : hasColorManaForObject(state, playerId, object, phyrexianPayWithLife);
    if (!colorGateOk) throw new Error('Brak kolorowego źródła many');
  }
  // Phyrexian mana (CR 118.9): każdy symbol {W/P} można opłacić maną ({W})
  // albo 2 życiem — wybór NALEŻY DO GRACZA (parametr phyrexianPayWithLife
  // komendy cast_permanent; PlayerView wylicza wszystkie opłacalne warianty,
  // UI grupuje je w ChoiceRequest). Podstawa kosztu (tu {2}) zawsze z many.
  const phyrexian = treasureAltCost ? 0 : (object.phyrexianManaCost ?? 0);
  const lifePaid = phyrexian > 0 ? (phyrexianPayWithLife ?? 0) : 0;
  if (lifePaid < 0 || lifePaid > phyrexian) throw new Error('Nieprawidłowa liczba symboli phyrexian płaconych życiem');
  if (faceDown && lifePaid !== 0) throw new Error('Morph nie ma kosztu phyrexian');
  // M259/B3 (CR 202.3/118.9): `cost` (z object.manaCost) OD TERAZ zawiera
  // symbole phyrexian — każda opłacona życiem jednostka ODEJMUJE się od
  // kosztu many (3 za {2}{W/P} maną; 2 + 2 życia za wariant życiowy).
  // Wzór dotychczasowy `cost + (phyrexian - lifePaid)` zakładał, że manaCost
  // symboli NIE zawiera (stare dane: Porcelain manaCost=2).
  // CR 702.66 (Delve, Batch 57/B4 — Hooting Mandrills): wygnanie kart z
  // WŁASNEGO grobu podczas rzucania pokrywa część GENERYCZNĄ kosztu. To nie
  // koszt alternatywny (ruling KTK 2021-03-19): koszt i mana value czaru się
  // nie zmieniają, nie wolno wygnać więcej kart niż wynosi część generyczna,
  // a wygnanie JEST kosztem (CR 601.2h) — karty zostają w exile nawet, gdy
  // czar zostanie skontrowany. Walidacja przed jakąkolwiek mutacją (L48:
  // oferta liczy tak samo jak płatność).
  const delveIds = delveExileIds ?? null;
  let delveDeduct = 0;
  if (delveIds != null) {
    if (!object.delve) throw new Error('Ta karta nie ma mechaniki delve');
    if (!Array.isArray(delveIds) || new Set(delveIds).size !== delveIds.length) {
      throw new Error('Nieprawidłowy koszt Delve (exile)');
    }
    // CR 702.66a/66b (audyt PR #130, znalezisko B): limit to część generyczna
    // kosztu CAŁKOWITEGO (po obniżkach z CR 601.2f), nie liczba z wydruku —
    // `delveGenericMana` jest JEDNYM źródłem reguły dla `delveExileLimit`,
    // tej walidacji i ścieżki czarów (`castSpell`); wcześniej druk pozwalał
    // wygnać więcej, niż wynosił koszt, więc `totalMana` stawał się ujemny.
    if (delveIds.length > delveGenericMana(state, object)) {
      throw new Error('Delve: nie wolno wygnać więcej kart niż część generyczna kosztu całkowitego');
    }
    // Rzuty bez składnika manowego (plot, darmowy impuls) oraz koszty
    // alternatywne (morph/warp/madness/surge/Skarby) mają część generyczną
    // MNIEJSZĄ niż wydrukowana — taki przeszacowany limit odrzuca twardy
    // strażnik sumy poniżej (CR 118.7: składnik zredukowany do niczego to {0}).
    const ownGrave = new Set(state.zones.graveyard.filter((id) => id !== objectId
      && state.objects.get(id)?.controllerId === playerId));
    if (!delveIds.every((exId) => ownGrave.has(exId))) throw new Error('Nieprawidłowy koszt Delve (exile)');
    delveDeduct = delveIds.length;
  }
  // Batch 70 (Magma Pummeler, CR 107.3a): „{X}” w koszcie PERMANENTU — X
  // deklaruje rzucający, a jego wartość dokłada się do kosztu całkowitego
  // (CR 601.2b: ogłoszenie X należy do procesu rzucania). Do tej pory X
  // obsługiwały wyłącznie czary nie-permanentne (`castSpell`), więc stwór
  // z {X} w koszcie nie miał żadnej ścieżki rzutu.
  // Deskryptor X: czary niosą go w `spell.xCost`, permanenty top-level
  // (`object.xCost` — batch 70), jedno źródło odczytu dla obu ścieżek.
  const xDescriptor = object.spell?.xCost ?? object.xCost ?? null;
  const xDeclared = xDescriptor ? xValue : 0;
  if (xDescriptor) {
    // Zgłoszenie F (2026-11-05): X ogranicza wyłącznie opłacalność kosztu.
    // Dawny `cap` deskryptora był budżetem enumeracji ofert, nie regułą karty.
    if (!Number.isInteger(xDeclared) || xDeclared < 0) {
      throw new Error('Nieprawidłowa wartość X');
    }
  } else if (xValue) {
    throw new Error('Ta karta nie ma kosztu X');
  }
  const totalMana = cost - lifePaid + (kicker?.cost ?? 0) + (offspringPaid?.cost ?? 0) - delveDeduct + xDeclared;
  // Strażnik sumy PRZED pierwszą mutacją kosztu (audyt PR #130, znalezisko B):
  // wygnanie kart Delve idzie niżej, więc ujemna suma (koszt alternatywny
  // mniejszy niż liczba wygnań) zostawiłaby grób w exile przy odrzuconej
  // komendzie. Koszt ma być atomowy (CR 601.2h) — jak bramka sumy w `spendMana`.
  if (delveIds != null && (!Number.isInteger(totalMana) || totalMana < 0)) {
    throw new Error('Delve: wygnanie przewyższa część generyczną kosztu całkowitego');
  }
  // Opłacalność liczona po MANIE PRODUKOWALNEJ (pula + nietapnięte landy) —
  // spendMana sam do-tapuje brakujące landy. Koszt alternatywny ze Skarbów
  // ma własną walidację (treasureManaAvailable) poniżej.
  // M201 (znalezisko #3): cel wydania many — druk Powerstone pozwala płacić
  // wyłącznie za czary-ARTEFAKTY (typ liczony z danych obiektu, nie z nazwy).
  const manaPurpose = spellManaPurpose(object);
  // A: pipy PRZED strażnikiem sumy (czysta asemblacja — przeniesione spod
  // walidacji kolorów), żeby producibleMana widział joint (iv) bramki
  // źródeł kosztowych (L48: oferta z planGrant = walidacja tutaj).
  // Kicker dodaje pipy kolorów do wymagań (Kor Sanctifiers: {W} + kicker {W}
  // = dwa pipy białe); walidacja dotyczy całej sumy PRZED mutacją.
  const kickerPips = (kicker?.colors ?? []).map((color) => [color]);
  const offspringRequirements = (offspringPaid?.colors ?? []).map((color) => [color]);
  const requirements = (faceDown || plotted || freeImpulse || suspendedCast) ? [] : altCostColors
    ? altCostColors
    : treasureAltCost
      ? (treasureAltCost.colors ?? []).map((color) => [color])
      : [...coloredPipsOf(object.cardId, lifePaid), ...kickerPips, ...offspringRequirements];
  // PMSSB-72 + audyt #168/A-1 (Convoke, CR 702.51a): po ustaleniu kosztu
  // całkowitego stwory płacą za część pipów ZAMIAST many. Nie wolno doliczyć
  // ich manowych zdolności do źródeł pozostałej płatności ani udawać, że
  // wyprodukowały manę. Koszt alternatywny i kicker nadal liczą się do całości.
  const convokeUnits = [];
  const convokeCreatureIds = [];
  if (convokePayments != null) {
    if (!object.convoke) throw new Error('Ta karta nie ma mechaniki convoke');
    if (!Array.isArray(convokePayments) || convokePayments.length === 0) throw new Error('Nieprawidłowy koszt convoke');
    const seenCreatures = new Set();
    for (const payment of convokePayments) {
      const creature = state.objects.get(payment?.creatureId);
      if (!creature || seenCreatures.has(creature.id) || creature.zone !== 'battlefield' || creature.kind !== 'creature'
        || creature.controllerId !== playerId || creature.tapped) {
        throw new Error('Nielegalny stwór do convoke');
      }
      seenCreatures.add(creature.id);
      const color = payment.color ?? 'generic';
      if (color !== 'generic' && !(creature.colors ?? []).includes(color)) throw new Error('Convoke: kolor stwora nie pasuje');
      convokeUnits.push(color);
      convokeCreatureIds.push(creature.id);
    }
  }
  let remainingCost = convokeRemainingCost(totalMana, requirements, convokeUnits);
  if (!remainingCost) throw new Error('Convoke: płatność nie pasuje do pipów kosztu całkowitego');
  // Batch 70 (Improvise, CR 702.126a/b): tapnięte artefakty płacą za `{1}`
  // części GENERYCZNEJ — walidacja przed jakąkolwiek mutacją (CR 601.2h).
  // Kolejność jak przy convoke: najpierw sprawdzamy wybór, potem arytmetykę.
  const improviseArtifactIds = [];
  if (improvisePayments != null) {
    if (!object.improvise) throw new Error('Ta karta nie ma mechaniki improvise');
    if (!Array.isArray(improvisePayments) || improvisePayments.length === 0) throw new Error('Nieprawidłowy koszt improvise');
    const seenArtifacts = new Set();
    for (const payment of improvisePayments) {
      const artifact = state.objects.get(payment?.artifactId);
      if (!artifact || seenArtifacts.has(artifact.id) || artifact.zone !== 'battlefield'
        || !(artifact.types ?? []).includes('Artifact') || artifact.controllerId !== playerId || artifact.tapped) {
        throw new Error('Nielegalny artefakt do improvise');
      }
      seenArtifacts.add(artifact.id);
      improviseArtifactIds.push(artifact.id);
    }
    const genericSlots = Math.max(0, totalMana - requirements.length);
    if (improviseArtifactIds.length > genericSlots) {
      throw new Error('Improvise płaci wyłącznie część generyczną kosztu');
    }
    remainingCost = {
      amount: remainingCost.amount - improviseArtifactIds.length,
      requirements: remainingCost.requirements,
      // Tapnięte artefakty nie mogą jednocześnie płacić maną (CR 702.126a —
      // tapnięcie JEST płatnością); rachunek źródeł je wyklucza.
      excludeSourceIds: [...convokeCreatureIds, ...improviseArtifactIds],
    };
    if (remainingCost.amount < 0) throw new Error('Improvise: płatność przekracza koszt');
  }
  if (!treasureAltCost && producibleMana(state, playerId,
    remainingCost.excludeSourceIds ?? convokeCreatureIds, manaPurpose, remainingCost.requirements) < remainingCost.amount) {
    throw new Error('Niewystarczająca mana');
  }
  if (2 * lifePaid > (player.life ?? 0)) throw new Error('Niewystarczające życie');
  // Kolorowa walidacja many: czy kontrolujesz źródła zdolne wyprodukować wymagane kolory?
  // Np. Sweet Oblivion {1}{U} nie może być rzucone z samych Plains (W).
  // Additional cost "exile a creature you control" (Fear of Abduction):
  // walidacja PRZED mutacją (CR 601.2h).
  const exileCost = object.additionalCost?.exileCreature;
  if (exileCost) {
    const exileObj = state.objects.get(exileTargetId);
    if (!exileObj || exileObj.zone !== 'battlefield' || exileObj.kind !== 'creature' || exileObj.controllerId !== playerId) {
      throw new Error('Nielegalny cel dodatkowego kosztu (exile a creature)');
    }
  }
  // M177/B (Makeshift Mauler): „exile a creature card from your graveyard”
  // — walidacja PRZED mutacją (CR 601.2h), kandydat z WŁASNEGO grobu.
  const exileGraveCost = object.additionalCost?.exileCreatureFromGraveyard;
  if (exileGraveCost) {
    const exileObj = state.objects.get(exileTargetId);
    if (!exileObj || exileObj.zone !== 'graveyard' || exileObj.kind !== 'creature' || exileObj.controllerId !== playerId) {
      throw new Error('Nielegalny cel dodatkowego kosztu (exile a creature card from your graveyard)');
    }
  }

  // Morph face-down (CR 702.37a — „no mana cost", {3} jako koszt
  // alternatywny; 702.36 to Fear): koszt {3} jest BEZBARWNY — pipy karty nie
  // obowiązują (root cause: face-down Monastery Flock wymagał {U} z powodu
  // pipów karty; cicha zła płatność w consumeManaPool to maskowała).
  // Plot – rzut bez kosztu many – nie ma też wymagań kolorowych (CR 702.170).
  // M161/O2: przy madness/warp pipy AKTYWNEGO kosztu alternatywnego
  // (altCostColors — ta sama lista co bramka kolorów wyżej).

  if (!faceDown && !plotted && !freeImpulse && !suspendedCast && !treasureAltCost
    && (convokePayments != null || (!warpCast && !madnessCast))
    && !hasColorRequirements(state, playerId, remainingCost.requirements, manaPurpose,
      remainingCost.excludeSourceIds ?? convokeCreatureIds)) {
    throw new Error('Brak kolorowego źródła many');
  }
  if (treasureAltCost) {
    // „Spend only mana produced by Treasures" — dostępne Skarby (pula +
    // nietapnięte źródła) muszą pokryć sumę i pipy. Jednostki niosą kolory
    // Z DEKRYPTORA (treasureManaColorUnits), a nie domyślną piątkę wpisaną
    // w silnik — audyt PR #93 (tura 3).
    const available = treasureManaAvailable(state, playerId);
    if (available < totalMana) throw new Error('Koszt alternatywny wymaga many ze Skarbów');
    const treasureUnits = Array.from({ length: available }, () => treasureManaColorUnits(state, playerId));
    if (!matchColorRequirements(treasureUnits, requirements)) throw new Error('Brak kolorowej many ze Skarbów');
    // Dołóż Skarby z pola bitwy do puli (koszt: poświęć token, dodaj manę any
    // fromTreasure) — spendMana wyda manę skarbową w pierwszej kolejności.
    let need = totalMana - (player.treasureMana ?? 0);
    for (const id of [...state.zones.battlefield]) {
      if (need <= 0) break;
      const object = state.objects.get(id);
      const ability = activatableTreasureAbilityOf(object, playerId);
      if (!ability) continue;
      const graveId = `grave-${state.objectSequence++}`;
      moveObjectDirectly(state, id, 'graveyard', graveId);
      addMana(state, playerId, ability.amount, { colors: ability.colors, fromTreasure: true });
      need -= ability.amount;
    }
    if ((player.treasureMana ?? 0) < totalMana) throw new Error('Niewystarczająca mana ze Skarbów');
  }
  for (const exId of delveIds ?? []) {
    const exileId = `exile-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, exId, 'exile', exileId, { exiledBy: object.cardId });
    state.events.push(event('object_moved', {
      fromId: exId, object: moved, fromZone: 'graveyard', toZone: 'exile', delve: true,
    }));
  }
  // Audyt #168/A-1: tapnięcie stwora jest płatnością zamiast many. Brak
  // `addMana`: konwokujące stwory NIE wytwarzają jednostek puli/kolorów
  // Adamant i nie podnoszą `manaSpent` (CR 702.51a). Po walidacji źródła
  // wskazane do convoke są tapnięte i `spendMana` widzi tylko pozostałe.
  if (convokePayments != null) {
    for (const payment of convokePayments) tapObject(state, payment.creatureId, playerId);
  }
  // Improvise (CR 702.126a): tapnięcie artefaktu jest płatnością zamiast many —
  // bez `addMana` (nie produkuje many, nie podnosi `manaSpent`), więc Adamant
  // i pokrewne „ile many wydano” go nie widzą.
  for (const artifactId of improviseArtifactIds) tapObject(state, artifactId, playerId);
  spendMana(state, playerId, remainingCost.amount, remainingCost.requirements, manaPurpose);
  if (lifePaid > 0) changeLife(state, playerId, -2 * lifePaid);
  state.spellsCastThisTurn += 1;
  if (exileCost) {
    const exileId = `exile-${state.objectSequence++}`;
    // M262: źródłem wygnania jest karta, dla której płacono kosztem.
    const exiled = moveObjectDirectly(state, exileTargetId, 'exile', exileId, { exiledBy: object.cardId });
    // Batch60/9: playerId dla kontraktu zdarzeń (M273) — płacący kosztem.
    state.events.push(event('object_exiled', { fromId: exileTargetId, objectId: exileId, object: exiled, cardId: exiled.cardId, additionalCost: true, playerId }));
  }
  if (exileGraveCost) {
    const exileId = `exile-${state.objectSequence++}`;
    // M262: j.w. — karta rzucona wygania materiał z grobu (escape-like).
    const exiled = moveObjectDirectly(state, exileTargetId, 'exile', exileId, { exiledBy: object.cardId });
    // object_moved grób→exile: wspólna ścieżka zdarzeń dla triggera
    // „cards are put into exile from your graveyard” (Rakshasa Vizier) —
    // ta sama, którą emituje escape (spells.js).
    state.events.push(event('object_moved', { fromId: exileTargetId, object: exiled, fromZone: 'graveyard', toZone: 'exile', additionalCost: true }));
  }
  const manaSpent = remainingCost.amount;
  // Rzut permanenta to rzut CZARU (CR 601): obiekt ląduje na STOSIE, a na
  // pole bitwy wchodzi dopiero przy rozstrzygnięciu (spells.resolveTopOfStack
  // — gałąź bez deskryptora spell). Przeciwnik może odpowiedzieć instanitem
  // albo skontrować czar-stwora (Stoic Rebuttal); ETB i cechy wejścia
  // rozstrzygają się przy wejściu, nie przy rzucie.
  const stackId = `spell-${state.objectSequence++}`;
  const moved = moveObjectDirectly(state, objectId, 'stack', stackId);
  const patch = { summoningSickness: true, tapped: false };
  if (faceDown) {
    // Face-down stwór: 2/2, bez nazwy/zdolności; megamorph dostaje zdolność
    // obrócenia twarzą do góry (deskryptor budowany bez importu abilities.js,
    // żeby nie tworzyć cyklu abilities -> resources -> abilities).
    patch.faceDown = true;
    // M333 (F6c): PRZYCZYNA zakrycia jest informacją jawną (CR 708.6 + ruling
    // WotC 2024-02-02 o rozróżnialności zakryć), a rzut twarzą w dół oferuje
    // wyłącznie keyword morph/megamorph — 702.37 i 702.37b mówią, że megamorph
    // jest WARIANTEM morpha (ten sam kształt 2/2, różni się obrotem: licznik
    // +1/+1), więc obie ścieżki dzielą przyczynę 'morph'. Wyprowadzamy ją z
    // DESKRYPTORA karty, nie z nazwy ani z kształtu obiektu (ADR 0002): jeśli
    // kiedyś dojdzie nowe keyword ability pozwalające grać twarzą w dół, jego
    // własna ścieżka ustawi własną przyczynę (strażnik m333/D pilnuje, żeby
    // żaden punkt tworzący zakryty permanent nie został bez przyczyny).
    // Batch 61/170: disguise to ODRĘBNA przyczyna zakrycia (CR 702.168a) —
    // zakryty stwór ma ward {2} (czego morph nie daje), a obrót idzie za koszt
    // disguise. Przyczynę wyprowadzamy z DESKRYPTORA (ADR 0002).
    const isDisguise = object.morph?.disguiseCost != null;
    patch.faceDownCause = object.morph ? (isDisguise ? 'disguise' : 'morph') : null;
    patch.abilities = faceDownAbilities(object);
    // Root cause (Batch 24 — Willbender): face-down ZASTĘPUJE abilities
    // flip-ability; bez zachowania oryginału stwór po obrocie NIE MA swoich
    // zdolności (trigger „when this creature is turned face up" ginął).
    // Zapisujemy oryginał i przywracamy go w turnFaceUp (permanents.js).
    patch.originalAbilities = object.abilities ?? [];
    // M101/B4 (CR 708.2): karta zagrana twarzą w dół to „a 2/2 creature with
    // no name, no supertypes, no subtypes, no card types other than creature,
    // no rules text, no mana cost and no colors". Dotąd zakryty obiekt niósł
    // KOMPLET cech karty (kolory, podtypy, koszt, nazwę), więc np. zakryty
    // Monastery Flock był niebieskim Birdem o koszcie 2: protection from blue
    // go zatrzymywało, „can't be blocked except by black" oceniało kolor
    // karty, a efekty patrzące na podtyp/mana value widziały wartości spod
    // rewersu. Oryginał chowamy obok abilities i przywracamy przy obrocie.
    patch.faceDownOriginal = Object.freeze({
      kind: object.kind ?? null,
      power: object.power ?? null,
      toughness: object.toughness ?? null,
      // M333: migawka niesie TEŻ ward (jak cloak u 701.58a i manifest) —
      // obrót przywraca drukowany ward, a zakryty go nie ma (CR 708.2a).
      ward: object.ward ?? null,
      colors: Object.freeze([...(object.colors ?? [])]),
      subtypes: Object.freeze([...(object.subtypes ?? [])]),
      types: Object.freeze([...(object.types ?? [])]),
      keywords: Object.freeze([...(object.keywords ?? [])]),
      manaCost: object.manaCost ?? 0,
      cardName: object.cardName ?? null,
    });
    patch.colors = [];
    patch.subtypes = [];
    patch.types = ['Creature'];
    // CR 702.168a: zakryty disguise to 2/2 z ward {2} (jak cloak, CR 701.58a —
    // ten sam kształt zakrycia, więc ten sam zapis: keyword + kwota, czytane
    // przez `wardAmountOf`). Morph/megamorph warda nie dają (702.37c).
    patch.keywords = isDisguise ? ['ward'] : [];
    patch.manaCost = 0;
    patch.cardName = null;
    patch.ward = isDisguise ? 2 : null;
  }
  // Ile many ze Skarba wydano na TEN rzut (Marut, CR: „if mana from a
  // Treasure was spent to cast it"). spendMana zużywa mana Skarbową jako
  // pierwszą; wpis wędruje z obiektem stosu na permanent przy rozstrzygnięciu
  // (LKI wejścia — ETB czyta go przy rozstrzyganiu triggera).
  const treasureSpent = manaSpent > 0 && state.lastManaSpend?.playerId === playerId
    ? (state.lastManaSpend.treasure ?? 0)
    : 0;
  // M166/C (Adamant): breakdown kolorów many wydanej na TEN rzut — idzie
  // z obiektem stosu do permanentu (entersWithCountersIf.adamant czyta go
  // przy wejściu, jak manaFromTreasureSpent dla Maruta). Zgłoszenie P:
  // `spendMana` księguje profile wprost na rzucanym obiekcie (suma dopłat
  // tego rzutu), więc `moved` niesie już pełny ślad; `lastManaSpend`
  // zostaje rezerwą dla obiektów bez identyfikatora instancji.
  const manaColorsSpent = (moved.manaColorsSpent?.length ?? 0) > 0
    ? Object.freeze([...moved.manaColorsSpent])
    : (manaSpent > 0 && state.lastManaSpend?.playerId === playerId
      ? Object.freeze([...(state.lastManaSpend.colors ?? [])])
      : Object.freeze([]));
  consumePendingSpellDiscount(state, object);
  const stacked = Object.freeze({
    ...moved, ...patch, wasCast: true, manaFromTreasureSpent: treasureSpent, manaColorsSpent,
    ...(suspendedCast && object.kind === 'creature' ? { suspendHasteController: playerId, suspendHasteTimestamp: nextTimestamp(state) } : {}),
    // CR 107.3a: wartość X jest faktem rzutu — czyta ją wejście z licznikami
    // („enters with X +1/+1 counters”) i efekty czytające `spellX`.
    ...(xDescriptor ? { spellX: xDeclared } : {}),
    // M154 (Warp): permanent rzucony za koszt warp — przy wejściu zbroimy
    // opóźniony trigger wygnania w końcowym kroku (resolvePermanentSpell).
    ...(warpCast ? { warped: true } : {}),
    // M158: rzut za madness — traci gotowość (jednorazowa).
    ...(madnessCast ? { madnessReady: false } : {}),
    // M158/Batch 39: jednorazowy rabat na następny czar podtypu (III Sagi)
    // konsumuje też rzut permanentu-spell („Giant spell" obejmuje stwory).
    chosenTargets: [],
    // Kicker (CR 702.33): fakt opłacenia dodatkowego kosztu — triggery
    // „if it was kicked" filtrują po tej fladze (jak wasCast).
    ...(kicker ? { wasKicked: true } : {}),
    // Offspring (BLB, Rust-Shield Rampager): flaga na permanencie decyduje,
    // czy ETB-trigger stworzy token-kopię (condition wasOffspring).
    ...(offspringPaid ? { wasOffspring: true } : {}),
    // M381: zdolność nadana przez grant tej tury (Cherished Hatchling) —
    // stemplowana na czarze w chwili RZUTU („whenever you cast … this turn"),
    // a doklejana do permanentu przy wejściu (resolvePermanentSpell), żeby
    // ETB-trigger odpalił się razem z wejściem (CR 603.6a).
    ...(flashGrant?.grantedAbility ? { grantedAbilitiesFromTurn: Object.freeze([flashGrant.grantedAbility]) } : {}),
  });
  state.objects.set(stackId, stacked);
  const e = event('permanent_cast', {
    playerId, fromId: objectId, object: stacked, manaCost: cost, faceDown,
    // Fakt użycia kickera (jawny w logu i dla triggerów „was kicked").
    kicked: Boolean(kicker),
    // Offspring — jak kicker: fakt opłacenia dodatkowego kosztu (log i ewent.
    // triggery „you cast a spell with offspring").
    offspring: Boolean(offspringPaid),
    // PMSSB-48/A (2026-10-03i): Warp rzut (suspend-like) — informacja dla logu:
    // permanent wchodzi na pole bitwy za Warp i zostanie wygnany na EOT (CR
    // — mechanika własna karty). Stała fraza "(za Warp)" dopisywana przez
    // formatter logu.
    warped: Boolean(warpCast),
    // Surge (CR 702.117) / Cleave (CR 702.148; tekst zmienia 612), Batch 58/B1:
    // fakt rzutu za KOSZT ALTERNATYWNY
    // (nie dodatkowy) — jawny w logu tak samo, jak `spell_cast.surgeCast`.
    surgeCast: Boolean(surgeCast),
    // Mana wydana na ten rzut (bez części opłaconej życiem — to nie mana) —
    // progi triggerów „if N or more mana was spent" (Tellah, Great Sage).
    manaSpent,
    // Fakt płatności phyrexian (jawny w logu: ile symboli opłacono życiem).
    phyrexianSymbols: phyrexian, phyrexianPaidWithLife: lifePaid,
    // Fakt płatności Skarbem (jawny w logu: ile jednostek many pochodziło
    // ze Skarbów) — trigger Maruta czyta tę samą liczbę z obiektu.
    manaFromTreasureSpent: treasureSpent,
    // Face-down permanent jest bezbarwny (CR 702.37a — brak kosztu many) —
    // nie jest „białym czarem".
    colors: faceDown ? [] : [...(object.colors ?? [])],
    // Batch 70 PMSSB-79 (parzystość z `spell_cast`, uwaga B1 właściciela
    // 2026-09-18): gracz musi widzieć, za ile X zagrano permanent z {X} w
    // koszcie — dotąd zdarzenie niosło wyłącznie `spellX` na obiekcie stosu,
    // więc log milczał. Jedno źródło dla logu, kafla i panelu „Ruch bota";
    // pole istnieje tylko dla kart z deskryptorem X (jak `spellX`).
    ...(xDescriptor ? { xValue: xDeclared } : {}),
  });
  state.events.push(e);
  // entersWithCounters i bloodthirst to cechy WEJŚCIA na pole bitwy — aplikuje
  // je rozstrzygnięcie stosu (spells.js), po rundzie passów (CR 608.2a).
  return e;
}

/**
 * Rzucenie karty bestow jako czaru AURY (CR 702.103): płaci alternatywny
 * koszt, obiekt ląduje na stosie z wybranym celem-stworem i deskryptorem
 * czaru aury. Rozstrzygnięcie obsługuje spells.resolveTopOfStack: przy
 * legalnym celu aura wchodzi załączona (nie jest stworem); przy nielegalnym —
 * kartę-rodzic wchodzi jako zwykły stwór (wyjątek bestow: czar aury z bestow
 * NIE idzie do grobu, gdy cel stanie się nielegalny).
 */
/**
 * Hexproof (CR 702.11b): czar AURY celuje w gospodarza — permanent przeciwnika
 * z hexproof nie może być celem (jak każdy czar). Wspólne dla oferty
 * (legalAuraCasts) i walidacji (castAuraSpell). Własne permanenty zawsze
 * legalne (hexproof nie chroni przed własnymi czarami).
 */
function auraTargetHexproof(state, host, casterId) {
  if (!host || host.zone !== 'battlefield') return false;
  const keywords = effectiveKeywords(host, state);
  if (keywords.includes('shroud')) return true;
  return host.controllerId !== casterId && keywords.includes('hexproof');
}

/**
 * Audyt PR #41 (B6, CR 702.16b): aura to czar z celem — permanent z protection
 * od koloru czaru nie może być jej celem (jak w validateTargets dla innych
 * czarów). Kolory źródła = kolory karty aury/bestow. Używane w ofercie
 * (legalAuraCasts), walidacji (castAuraSpell) i przy rozstrzyganiu
 * (resolveAuraSpell — gospodarz mógł zyskać protection na stosie).
 */
function auraTargetProtected(state, host, sourceObject, { bestow = false } = {}) {
  // Celowanie odbywa się już czarem na stosie, a nie kartą w ręce. Ochrona
  // patrzy na cechy wybranego wariantu (bestow jest Aurą, nie stworem).
  const spellSource = bestow
    ? bestowedSpellCharacteristics(sourceObject)
    : sourceObject;
  if (!host || host.zone !== 'battlefield') return false;
  // M110 (CR 702.16c): ochrona przed JAKOŚCIĄ (np. „protection from
  // Auras"/„from non-Human creatures" dla aur-stworów z bestow).
  if (isProtectedFromSource(state, host, spellSource)) return true;
  const protColors = effectiveProtectionFromColors(state, host);
  if (protColors.length === 0) return false;
  return (spellSource.colors ?? []).some((c) => protColors.includes(c));
}

/** Koszt i pipy aury: jedno źródło dla oferty oraz walidacji/płatności. */
function auraPaymentCost(state, object, { bestow = false, surgeCast = false } = {}) {
  const alternative = surgeCast ? object.surge : bestow ? object.bestow : null;
  const spellObject = bestow ? bestowedSpellCharacteristics(object) : object;
  const cost = alternative
    ? reduceAlternativeCost(state, spellObject, alternative.cost ?? 0, alternative.colors ?? [])
    : reduceGenericCost(object.cardId, object.manaCost ?? 0, costReductionForSpell(state, object));
  const requirements = alternative ? (alternative.colors ?? []).map(c => [c]) : coloredPipsOf(object.cardId);
  return { cost, requirements };
}

export function castAuraSpell(state, playerId, objectId, { targetId, bestow = false, surgeCast = false, abilityWindowCast = false, withoutManaCost = false } = {}) {
  const player = state.players.find((entry) => entry.id === playerId);
  const object = state.objects.get(objectId);
  // Audyt PR #93 (znalezisko E): okno zdolności „you may cast it" (Vaan)
  // daje to samo uprawnienie co `requireSpell`/`castPermanent` — aura leży
  // w exile, a rzut następuje w trakcie rozstrzygania zdolności, więc timing
  // czaru (CR 601.2b) nie obowiązuje (ruling WotC 2025-02-10).
  const fromAbilityWindow = abilityWindowCast && object?.zone === 'exile';
  const fromLinkedExile = canCastByLinkedExilePermission(object, playerId);
  if (!player || !object || object.controllerId !== playerId
    || (object.zone !== 'hand' && !fromAbilityWindow && !fromLinkedExile)) throw new Error('Nielegalna karta aury');
  if (bestow && !object.bestow) throw new Error('Ta karta nie ma mechaniki bestow');
  if (!bestow && !object.aura) throw new Error('Tę kartę można rzucić jako aurę tylko za koszt bestow');
  // Flash (CR 702.8): aura z flash rzucana jest jak instant — jak permanent
  // z flash w castPermanent. Bez flash obowiązuje timing sorcery (CR 307.1).
  const hasFlashAura = (object.keywords ?? []).includes('flash');
  if (!hasFlashAura && !abilityWindowCast && (state.turn.activePlayerId !== playerId || !['precombat_main', 'postcombat_main'].includes(state.turn.phase))) throw new Error('Czar aury tylko w swoją fazę main');
  if (!hasFlashAura && !abilityWindowCast && state.zones.stack.length > 0) throw new Error('Czar aury tylko przy pustym stosie');
  // CR702.117a: sprawdź poprzedni rzut PRZED doliczeniem tej aury.
  if (surgeCast && (bestow || !object.surge || (state.spellsCastThisTurnByPlayer?.[playerId] ?? 0) < 1)) {
    throw new Error('Surge wymaga własnego wcześniejszego czaru i wyklucza bestow');
  }
  // Etap F/4: rzut „without paying its mana cost" (okno decyzji — Discover)
  // to koszt alternatywny (CR 118.9); bestow i surge też są kosztami
  // alternatywnymi, a dwóch naraz stosować nie wolno (CR 601.2b).
  if (withoutManaCost && (bestow || surgeCast)) throw new Error('Rzut bez kosztu many wyklucza bestow i surge (CR 601.2b)');
  const { cost, requirements } = withoutManaCost
    ? { cost: 0, requirements: [] }
    : auraPaymentCost(state, object, { bestow, surgeCast });
  // Mana i obniżki patrzą na czar na stosie, nie na kartę przed bestow.
  const manaPurpose = spellManaPurpose(bestow ? bestowedSpellCharacteristics(object) : object);
  if (producibleMana(state, playerId, null, manaPurpose, requirements) < cost) throw new Error('Niewystarczająca mana');
  if (!canPayColoredCost(state, playerId, requirements, null, manaPurpose)) throw new Error('Brak kolorowego źródła many');
  // Walidacja CELU PRZED jakąkolwiek mutacją (CR 601.2h): nieudany rzut nie
  // może zostawić karty na stosie ani utraconej many.
  let spellTargets;
  let enchantPlayer = false;
  if (object.enchantPlayer) {
    // Aura „Enchant player" (Curse of the Pierced Heart): celem jest gracz.
    if (!state.players.some((p) => p.id === targetId)) throw new Error('Celem czaru aury musi być gracz');
    spellTargets = Object.freeze([Object.freeze({ type: 'player' })]);
    enchantPlayer = true;
  } else {
    const host = state.objects.get(targetId);
    if (object.aura?.enchantType === 'artifact_or_creature') {
      if (!host || host.zone !== 'battlefield') throw new Error('Czarem aury trzeba celować w permanent na polu bitwy');
      const isArtOrCreature = host.kind === 'creature' || host.kind === 'artifact' || (host.types ?? []).includes('Artifact');
      if (!isArtOrCreature) throw new Error('Czarem aury trzeba celować w artefakt lub stwora');
      // Batch 48: „you control" tylko gdy Oracle tak mówi (ownControlOnly).
      if (object.aura?.ownControlOnly !== false && host.controllerId !== playerId) {
        throw new Error('Czarem aury trzeba celować we własny permanent');
      }
    } else if (object.aura?.enchant === 'enchantment' || object.aura?.enchantType === 'enchantment') {
      // Batch 23: Feedback — „Enchant enchantment". Legalność gospodarza
      // wspólna z attach/SBA (attachments.isLegalAuraHost): enchantment na
      // polu bitwy (także enchantment creature, CR 303.4a).
      if (!host || host.zone !== 'battlefield'
        || (host.kind !== 'enchantment' && !(host.types ?? []).includes('Enchantment'))) {
        throw new Error('Celem czaru aury musi być enchantment na polu bitwy');
      }
    } else if (object.aura?.enchantType === 'creature_or_land') {
      const isLand = host && (host.kind === 'land' || (host.types ?? []).includes('Land'));
      if (!host || host.zone !== 'battlefield' || (host.kind !== 'creature' && !isLand)) {
        throw new Error('Celem czaru aury musi być stwór albo ląd');
      }
    } else if (object.aura?.enchantType === 'creature_you_control') {
      // Batch 45 (Pain for All): „Enchant creature you control" — host musi
      // być stworem POD KONTROLĄ rzucającego (walidacja spójna z ofertą, M82).
      if (!host || host.zone !== 'battlefield' || host.kind !== 'creature' || host.controllerId !== playerId) {
        throw new Error('Celem czaru aury musi być własny stwór');
      }
    } else if (object.aura?.enchantType === 'creature_or_vehicle') {
      // M154 (Batch 38): Silken Strength — „Enchant creature or Vehicle".
      const isVehicle = host && (host.subtypes ?? []).includes('Vehicle');
      if (!host || host.zone !== 'battlefield' || (host.kind !== 'creature' && !isVehicle)) {
        throw new Error('Celem czaru aury musi być stwór albo Vehicle');
      }
    } else if (object.aura?.enchant === 'land' || object.aura?.enchantType === 'land') {
      // Chronic Flooding: „Enchant land" — walidacja spójna z ofertą.
      const isLand = host && (host.kind === 'land' || (host.types ?? []).includes('Land'));
      if (!host || host.zone !== 'battlefield' || !isLand) {
        throw new Error('Celem czaru aury musi być ląd na polu bitwy');
      }
    } else {
      if (!host || host.zone !== 'battlefield' || host.kind !== 'creature') throw new Error('Celem czaru aury musi być stwór na polu bitwy');
    }
    // Hexproof (CR 702.11b): aura to czar z celem — nie może zaczarować
    // cudzego permanenta z hexproof. Oferta i walidacja spójne.
    if (auraTargetHexproof(state, host, playerId)) {
      throw new Error('Celem czaru aury nie może być permanent z hexproof');
    }
    // Audyt PR #41 (B6, CR 702.16b): permanent z protection od koloru czaru
    // nie może być celem czaru aury tego koloru (np. Curiosity {U} vs stwór
    // z protection od blue). Wcześniej sprawdzany był tylko hexproof.
    if (auraTargetProtected(state, host, object, { bestow })) {
      throw new Error('Celem czaru aury nie może być permanent z protection od koloru czaru');
    }
    const auraHostType = (object.aura?.enchant === 'enchantment' || object.aura?.enchantType === 'enchantment')
      ? 'enchantment'
      : (object.aura?.enchantType === 'creature_or_vehicle' ? 'creature_or_vehicle' : 'creature');
    spellTargets = Object.freeze([Object.freeze({ type: auraHostType })]);
  }
  spendMana(state, playerId, cost, requirements, manaPurpose);
  state.spellsCastThisTurn += 1;
  const stackId = `spell-${state.objectSequence++}`;
  const moved = moveObjectDirectly(state, objectId, 'stack', stackId);
  // Deskryptor czaru aury (jak czar): rozstrzygnięcie = wejście na pole bitwy
  // załączone (albo — dla curse — z enchantedPlayerId).
  const stacked = Object.freeze({
    ...moved,
    // CR 702.103b: od chwili położenia na stosie bestow to czar Aury,
    // nie czar stwora. Bazowe cechy wrócą przy zmianie strefy lub odłączeniu.
    // Zachowujemy wydrukowany deskryptor czaru karty (zwykle null), żeby
    // moveObjectDirectly mógł go przywrócić po zakończeniu bestow (CR 400.7).
    ...(bestow ? { ...bestowedTypeLine(moved), kind: 'aura', baseKind: moved.kind, bestowOriginalSpell: moved.spell ?? null } : {}),
    surgeCast: Boolean(surgeCast),
    tapped: false,
    enchantPlayer,
    chosenTargets: [targetId],
    spell: Object.freeze({
      timing: 'sorcery', aura: true, enchantPlayer,
      targets: spellTargets,
      effects: Object.freeze([Object.freeze({ type: enchantPlayer ? 'attach_aura_player' : 'attach_aura' })]),
    }),
  });
  state.objects.set(stackId, stacked);
  const e = event('aura_spell_cast', {
    playerId, fromId: objectId, object: stacked, cardId: object.cardId,
    manaCost: cost, targets: [targetId], bestow, enchantPlayer,
    ...(surgeCast ? { surgeCast: true } : {}),
    // Mana wydana na rzut aury — progi triggerów „mana was spent" (Tellah).
    manaSpent: cost,
    // Kolory czaru aury (publiczne) — trigger „a player casts a white spell".
    colors: [...(object.colors ?? [])],
  });
  state.events.push(e);
  return e;
}

/**
 * Warianty rzucenia aury (karta w ręce × legalny cel-stwór na polu bitwy).
 * Cel to DOWOLNY stwór („enchant creature" bez ograniczenia kontrolera).
 * Karty z bestow dają warianty bestow:true; czyste aury — warianty zwykłe
 * (bestow:false, koszt many karty). Aury wymagają celu już przy rzuceniu
 * (CR 601.2c) — bez stwora na polu bitwy nie da się jej w ogóle rzucić.
 */
/**
 * Warianty rzucenia JEDNEJ aury: legalny gospodarz × wariant bestow (o ile
 * karta go ma). Wyciągnięte z `legalAuraCasts`, bo okno zdolności „you may
 * cast it" (Vaan) potrzebuje tego samego wyliczenia dla karty leżącej w exile
 * — L74: jeden generator, nie kopia (audyt PR #93, znalezisko E).
 */
export function legalAuraCastsForObject(state, playerId, object, { withoutManaCost = false } = {}) {
  // Etap F/4: rzut bez kosztu many — tylko jako aura (bez bestow/surge,
  // CR 601.2b), gospodarze jak przy zwykłym rzucie.
  if (withoutManaCost) return auraCastsForPayment(state, playerId, object, false, true);
  const normal = auraCastsForPayment(state, playerId, object);
  if (!object?.aura || !object.surge || (state.spellsCastThisTurnByPlayer?.[playerId] ?? 0) < 1) return normal;
  return [...normal, ...auraCastsForPayment(state, playerId, object, true).map(c => ({ ...c, surgeCast: true }))];
}

function auraCastsForPayment(state, playerId, object, surgeCast = false, withoutManaCost = false) {
  const out = [];
  if (!object) return out;
  // M202/N1 (L48): budżet PER KARTA z celem wydania many — mana ograniczona
  // drukiem nie opłaci czaru nie-artefaktowego, więc jedna wspólna liczba
  // rozjeżdżałaby ofertę z walidacją.
  const options = [];
  for (const bestow of [false, true]) {
    if (bestow ? (surgeCast || !object.bestow) : !object.aura) continue;
    if (withoutManaCost) {
      if (!bestow) options.push(false);
      continue;
    }
    const { cost, requirements } = auraPaymentCost(state, object, { bestow, surgeCast });
    // A: budżet PER OPCJA (pip(y) bestow ≠ pip(y) aury) — joint (iv) bramki
    // źródeł kosztowych liczy się na pipach tej opcji (L48 z castAuraSpell).
    const manaPurpose = spellManaPurpose(bestow ? bestowedSpellCharacteristics(object) : object);
    if (cost <= producibleMana(state, playerId, null, manaPurpose, requirements)
      && canPayColoredCost(state, playerId, requirements, null, manaPurpose)) options.push(bestow);
  }
  if (options.length === 0) return out;
  // Aura „Enchant player" (Curse): celem jest GRACZ, nie stwór — wybór celu
  // przez gracza (każdy gracz jest legalnym celem; przeciwnik zwykle cenniejszy).
  if (object.enchantPlayer) {
    // Zgłoszenie właściciela (2026-09-11, przy G): kolejność celów to NAJPIERW
    // przeciwnik, potem rzucający. Klątwa z definicji dotyczy przeciwnika, a
    // lista zaczynająca się od „Ty" kończy się samookaleczeniem przy kliknięciu
    // pierwszego wiersza — zmierzone w partii 5001: kreator celu pokazał
    // „Ty | Nieprzyjaciel", profil greedy Żywego Testera bierze pierwszy wiersz,
    // klątwa wylądowała na rzucającym i go zabiła. `sort` jest stabilny, więc
    // sami przeciwnicy zachowują kolejność z `state.players`.
    const celeGracze = state.players.map((p) => p.id)
      .sort((a, b) => (a === playerId ? 1 : 0) - (b === playerId ? 1 : 0));
    for (const targetId of celeGracze) {
      for (const isBestow of options) out.push({ objectId: object.id, targetId, bestow: isBestow });
    }
    return out;
  }
  // Protection (CR 702.16b) — spójnie z castAuraSpell: cel z protection od
  // koloru aury nie jest oferowany (oferta = walidacja).
  const pushTarget = (target, variants) => {
    for (const bestow of variants) {
      if (!auraTargetProtected(state, target, object, { bestow })) {
        out.push({ objectId: object.id, targetId: target.id, bestow });
      }
    }
  };
  if (object.aura?.enchantType === 'artifact_or_creature') {
    // Batch 48 (Clawing Torment, NEO): Oracle bywa DWOJAKI — „Enchant
    // artifact or creature YOU CONTROL" (Moonlit Meditation) albo bez tego
    // ograniczenia (Clawing Torment: aura-debuff rzucana na przeciwnika).
    // Ograniczenie jest DESKRYPTOREM (`ownControlOnly`), nie stałą w kodzie.
    const ownOnly = object.aura?.ownControlOnly !== false;
    for (const targetId of state.zones.battlefield) {
      const target = state.objects.get(targetId);
      const isArtOrCreature = target && (target.kind === 'creature' || target.kind === 'artifact' || (target.types ?? []).includes('Artifact'));
      if (isArtOrCreature && (!ownOnly || target.controllerId === playerId) && !auraTargetHexproof(state, target, playerId)) {
        pushTarget(target, [false]);
      }
    }
  } else if (object.aura?.enchant === 'enchantment' || object.aura?.enchantType === 'enchantment') {
    // Batch 23: Feedback — Enchant enchantment
    for (const targetId of state.zones.battlefield) {
      const target = state.objects.get(targetId);
      const isEnchantment = target && (target.kind === 'enchantment' || (target.types ?? []).includes('Enchantment'));
      if (isEnchantment && target.zone === 'battlefield' && !auraTargetHexproof(state, target, playerId)) {
        pushTarget(target, options);
      }
    }
  } else if (object.aura?.enchant === 'land' || object.aura?.enchantType === 'land') {
    // Chronic Flooding: „Enchant land" — gospodarzem jest dowolny land na
    // polu bitwy (także przeciwnika; ta aura nie jest „przyjazna").
    for (const targetId of state.zones.battlefield) {
      const target = state.objects.get(targetId);
      if (!target || target.zone !== 'battlefield') continue;
      const isLand = target.kind === 'land' || (target.types ?? []).includes('Land');
      if (isLand && !auraTargetHexproof(state, target, playerId)) {
        pushTarget(target, [false]);
      }
    }
  } else if (object.aura?.enchantType === 'creature_or_land') {
    for (const targetId of state.zones.battlefield) {
      const target = state.objects.get(targetId);
      if (!target || target.zone !== 'battlefield') continue;
      const isLand = target.kind === 'land' || (target.types ?? []).includes('Land');
      if ((target.kind === 'creature' || isLand) && !auraTargetHexproof(state, target, playerId)) {
        pushTarget(target, options);
      }
    }
  } else if (object.aura?.enchantType === 'creature_you_control') {
    // Batch 45 (Pain for All): „Enchant creature you control" — oferta
    // tylko WŁASNYCH stworów (oferta = walidacja, pułapka M82).
    for (const targetId of state.zones.battlefield) {
      const target = state.objects.get(targetId);
      if (target && target.zone === 'battlefield' && target.kind === 'creature'
        && target.controllerId === playerId
        && !auraTargetHexproof(state, target, playerId)) {
        pushTarget(target, [false]);
      }
    }
  } else if (object.aura?.enchantType === 'creature_or_vehicle') {
    // M154 (Batch 38): Silken Strength — stwór albo Vehicle.
    for (const targetId of state.zones.battlefield) {
      const target = state.objects.get(targetId);
      if (!target || target.zone !== 'battlefield') continue;
      const isVehicle = (target.subtypes ?? []).includes('Vehicle');
      if ((target.kind === 'creature' || isVehicle) && !auraTargetHexproof(state, target, playerId)) {
        pushTarget(target, options);
      }
    }
  } else {
    for (const targetId of state.zones.battlefield) {
      const target = state.objects.get(targetId);
      if (target && target.zone === 'battlefield' && target.kind === 'creature' && !auraTargetHexproof(state, target, playerId)) {
        pushTarget(target, options);
      }
    }
  }
  return out;
}

/**
 * Warianty rzucenia aury (karta w ręce × legalny cel-stwór na polu bitwy).
 * Cel to DOWOLNY stwór („enchant creature" bez ograniczenia kontrolera).
 * Karty z bestow dają warianty bestow:true; czyste aury — warianty zwykłe
 * (bestow:false, koszt many karty). Aury wymagają celu już przy rzuceniu
 * (CR 601.2c) — bez stwora na polu bitwy nie da się jej w ogóle rzucić.
 */
export function legalAuraCasts(state, playerId) {
  const out = [];
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player) return out;
  const auraSourceIds = [
    ...state.zones.hand,
    ...state.zones.exile.filter((id) => canCastByLinkedExilePermission(state.objects.get(id), playerId)),
  ];
  for (const id of auraSourceIds) {
    const object = state.objects.get(id);
    if (object?.controllerId !== playerId) continue;
    for (const cast of legalAuraCastsForObject(state, playerId, object)) out.push(cast);
  }
  return out;
}

/**
 * Zdolność obrócenia twarzą do góry dla face-down permanentu.
 * Megamorph (CR 702.37b — wariant morpha, nie osobny numer: 702.110 to
 * Exploit) kładzie przy obrocie licznik +1/+1; zwykły morph
 * (CR 702.37, Woolly Loxodon) obraca kartę za koszt morph BEZ licznika.
 */
// M322 (audyt PR #102, F9): eksport — ścieżka `cloak` (effects.js) musi dać zakrytemu
// permanentowi TE SAME zdolności co rzut twarzą w dół, bo CR 701.58c/d zostawia
// przy cloaku procedurę obrotu za koszt morpha/disguise.
export function faceDownAbilities(object) {
  if (!object.morph) return [];
  // Koszt obrotu twarzą do góry to koszt morpha z pipami KOLORU (deskryptor
  // niesie colors: „Morph {5}{G}", „Megamorph {6}{G}"). CR 702.37a definiuje
  // „Morph [koszt]", a 702.37e opisuje samą specjalną akcję obrotu (nie
  // 702.36 — tam jest Fear). Walidacja i oferta korzystają z kolorowej puli
  // tak jak koszty czarów.
  const morphColors = object.morph.colors ?? [];
  // Disguise (CR 702.168a, Batch 61/170 Riftburst Hellion): obrót twarzą do
  // góry za koszt disguise — ten sam kształt co morph/megamorph (linia niżej
  // dzieli kod), ale koszt może nieść PIPY HYBRYDOWE („{4}{R/G}{R/G}"):
  // pole `hybrid` to grupy kolorów, z których każda jest opłacana JEDNYM
  // ze swoich kolorów (CR 107.4e) — czytane przez `colorRequirementsOf`
  // (abilities.js) wspólnie z `colors`.
  if (object.morph.disguiseCost != null) {
    const hybrid = (object.morph.disguiseHybrid ?? []).map((group) => Object.freeze([...group]));
    return [Object.freeze({
      type: 'activated',
      keyword: 'disguise',
      cost: Object.freeze({
        mana: object.morph.disguiseCost,
        colors: Object.freeze([...morphColors]),
        ...(hybrid.length ? { hybrid: Object.freeze(hybrid) } : {}),
      }),
      effect: Object.freeze({ type: 'turn_face_up' }),
      trigger: null,
    })];
  }
  if (object.morph.megamorphCost != null) {
    return [Object.freeze({
      type: 'activated',
      keyword: 'megamorph',
      cost: Object.freeze({ mana: object.morph.megamorphCost, colors: morphColors }),
      effect: Object.freeze({ type: 'turn_face_up', counters: { '+1/+1': 1 } }),
      trigger: null,
    })];
  }
  if (object.morph.morphCost != null) {
    return [Object.freeze({
      type: 'activated',
      keyword: 'morph',
      cost: Object.freeze({ mana: object.morph.morphCost, colors: morphColors }),
      effect: Object.freeze({ type: 'turn_face_up' }),
      trigger: null,
    })];
  }
  return [];
}

export function playLand(state, playerId, objectId, { face = 'front' } = {}) {
  const player = state.players.find((entry) => entry.id === playerId);
  const object = state.objects.get(objectId);
  // Batch 77/E6 (CR 712.9): kartę modalną dwustronną gra się jako ląd TWARZĄ
  // będącą lądem, wybraną przed położeniem na polu bitwy; ruling MH3
  // 2024-06-07: legalność ocenia się wyłącznie po cechach tej twarzy.
  const playingBack = face === 'back';
  // M361/B3 (ZŁOTO; CR 701.18a/b, mtg.wiki/Play 2026-09-16, ADR 0030): „To play
  // a land means to put it onto the battlefield from the zone it's in
  // (usually the hand)" — land drop także z exile w żywym oknie impulsu
  // („you may play that card", np. Gila Courser). Timing i limit 1/turn
  // bez zmian (bramki niżej wspólne dla obu stref).
  const fromHand = object?.zone === 'hand';
  const fromImpulseExile = canPlayByImpulseFromExile(object, state);
  if (!player || !object || object.controllerId !== playerId || (!fromHand && !fromImpulseExile)) throw new Error('Nielegalny land drop');
  if (playingBack ? object.modalFaces?.back?.kind !== 'land' : object.kind !== 'land') throw new Error('Obiekt nie jest landem');
  if (state.turn.activePlayerId !== playerId || !['precombat_main', 'postcombat_main'].includes(state.turn.phase)) {
    throw new Error('Land drop poza main phase');
  }
  // CR 305.2: zagranie landa to akcja sorcery-speed — tylko przy PUSTYM stosie.
  if (state.zones.stack.length > 0) throw new Error('Land drop przy niepustym stosie');
  if (player.landPlays <= 0) throw new Error('Wykorzystano land drop w tej turze');
  const newId = `land-${state.objectSequence++}`;
  // 712.9: „It enters the battlefield with that face up" — twarz ustawiamy
  // PRZED wejściem, więc wejście (entersTapped, triggery lądów, odcisk) widzi
  // już wyłącznie cechy tyłu (712.6e).
  if (playingBack) state.objects.set(objectId, Object.freeze({ ...object, ...modalFacePatch(object, 'back') }));
  const moved = moveObjectDirectly(state, objectId, 'battlefield', newId);
  // Land z cechą „enters tapped" (Rupture Spire, Prismari Campus) wchodzi
  // tapnięty — nie da się nim tapnięć na manę w turze wejścia.
  // Czasowe entersTapped z warunkiem (Raucous Carnival): land wchodzi
  // tapnięty, chyba że warunek jest spełniony (wtedy wchodzi untapped).
  let shouldEnterTapped = moved.entersTapped;
  if (shouldEnterTapped && moved.entersTappedCondition) {
    const cond = moved.entersTappedCondition;
    if (cond.type === 'player_life_at_most') {
      const anyPlayerLow = state.players.some((p) => (p.life ?? 0) <= cond.amount);
      if (anyPlayerLow) shouldEnterTapped = false;
    }
    // Batch 24 (Mystic Sanctuary): „enters tapped unless you control three or
    // more other Islands" — wchodzący land NIE jest jeszcze na polu bitwy, więc
    // liczymy kontrolowane landy o podtypie Island (są z definicji „inne").
    if (cond.type === 'islands_you_control_at_least') {
      const islands = state.zones.battlefield.filter((id) => {
        if (id === newId) return false; // „other Islands" — wchodzący land się nie liczy
        const obj = state.objects.get(id);
        return obj && obj.zone === 'battlefield' && obj.controllerId === player.id
          && (obj.kind === 'land' || (obj.types ?? []).includes('Land'))
          && (obj.subtypes ?? []).includes('Island');
      }).length;
      if (islands >= (cond.amount ?? 3)) shouldEnterTapped = false;
    }
    // Kishla Village (TDM): „enters tapped unless you control an Island or a
    // Swamp" — wystarczy JEDEN land o KTÓRYMKOLWIEK z wymienionych podtypów.
    // Wariant ogólny (lista podtypów, próg `amount`), nie karto-specyficzny:
    // Oracle nie mówi „other", ale wchodzący land i tak nie ma tych podtypów.
    if (cond.type === 'controls_land_subtype_any') {
      const wanted = cond.subtypes ?? [];
      const matching = state.zones.battlefield.filter((id) => {
        if (id === newId) return false;
        const obj = state.objects.get(id);
        if (!obj || obj.zone !== 'battlefield' || obj.controllerId !== player.id) return false;
        if (!(obj.kind === 'land' || (obj.types ?? []).includes('Land'))) return false;
        return (obj.subtypes ?? []).some((subtype) => wanted.includes(subtype));
      }).length;
      if (matching >= (cond.amount ?? 1)) shouldEnterTapped = false;
    }
    // Idyllic Grange (ELD): „enters tapped unless you control three or more
    // other Plains" — wchodzący land jest Plains, ale „inne" go wykluczają.
    if (cond.minOtherPlains) {
      const plains = state.zones.battlefield.filter((id) => {
        if (id === newId) return false;
        const obj = state.objects.get(id);
        return obj && obj.zone === 'battlefield' && obj.controllerId === player.id
          && (obj.kind === 'land' || (obj.types ?? []).includes('Land'))
          && (obj.subtypes ?? []).includes('Plains');
      }).length;
      if (plains >= cond.minOtherPlains) shouldEnterTapped = false;
    }
  }
  // Batch 58/B7 (Gond Gate): „Gates you control enter untapped" — statyk
  // kontrolera znosi „enters tapped" wchodzącej karty (CR 614.1d). Wchodzący
  // land jest już na polu bitwy (`moveObjectDirectly`), ale przy warunkach
  // „other X" liczy go dopiero statyk — dlatego pytamy z `enteringId`.
  if (shouldEnterTapped && entersUntappedOverride(state, moved, { enteringId: newId })) shouldEnterTapped = false;
  const placed = shouldEnterTapped ? Object.freeze({ ...moved, tapped: true }) : moved;
  state.objects.set(newId, placed);
  player.landPlays -= 1;
  // M168/A (uwaga właściciela, Idyllic Grange): entersTapped w zdarzeniu ma
  // być WYNIKIEM (shouldEnterTapped), nie deskryptorem karty — Grange przy
  // 3+ Plains wchodzi ODKRĘCONY, a log mówił „wchodzi tapnięty".
  const e = event('land_played', {
    playerId, fromId: objectId, object: placed, entersTapped: Boolean(shouldEnterTapped),
    // Batch 77/E6: zagranie tyłem karty modalnej — log nazywa obie twarze.
    ...(playingBack ? { modalBack: true, frontCardId: object.cardId } : {}),
  });
  state.events.push(e);
  return e;
}
