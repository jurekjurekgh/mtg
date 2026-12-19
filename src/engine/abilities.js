import { isActivatedManaAbility, colorsProducibleBySubtype, manaAbilityHasManualCost } from './mana-sources.js';
import { graveyardCardTypeCount } from './triggers.js';
import { event } from '../protocol/types.js';
import { activatableAbilities, deathZoneFor, hasCreatureType, effectiveKeywords, effectivePower, effectiveToughness, tapObject } from './permanents.js';
import { producibleMana, spendMana, canPayColoredCost, grantManaOnLand, landCanProduceMana, untappedFreeManaSources, turnFaceUpManaPurpose } from './resources.js';
import { moveObjectDirectly } from './objects.js';
import { addCounter, removeCounter } from './counters.js';
import { changeLife, payEnergyCounters } from './players.js';
import { applyEffect, queueSearchChoice, shouldAutoDiscard, discardCardsForced, cardMatchesQualifier } from './effects.js';
import { validateTargets, hasHexproofAgainst, legalTargetCandidates, targetSeedFields } from './spells.js';
import { attachEquipmentToCreature } from './attachments.js';
import { shuffle } from './shuffle.js';
import { addRegenerationShield } from './state-based.js';
import { isCardObject } from './zones.js';

/**
 * Framework activated / triggered / static abilities.
 *
 * Część danych (definicje zdolności, deskryptory) jest we frameworku,
 * a część wykonawcza (aktywacja w stanie gry) tu. Typy zdolności i fabryki
 * definicji pozostają wielokrotnego użytku; efekt zdolności używa tego samego
 * deskryptora co czary (damage / pump / create_token / gain_life / liczniki),
 * więc interpretację zapewnia wspólny `applyEffect`.
 */
export const ABILITY_TYPE = Object.freeze({ activated: 'activated', triggered: 'triggered', static: 'static' });

/** Speed gracza (DFT „Start your engines!"): 0..4. */
function playerSpeed(state, playerId) {
  return state.players.find((pl) => pl.id === playerId)?.speed ?? 0;
}

/**
 * M150/C2: kolory many, które zdolność DODAJE (efekty `add_mana` z listą
 * kolorów — Jeskai Devotee „{1}: Add {U}, {R}, or {W}”). W logu stołu opis
 * aktywacji pokaże „dodanie many do puli ({U}, {R}, {W})” zamiast milczeć
 * o kolorze (uwaga właściciela 2026-08-19).
 */
function collectManaColors(effects) {
  const colors = [];
  for (const effect of effects ?? []) {
    if (effect?.type !== 'add_mana') continue;
    for (const color of effect.colors ?? []) {
      if (!colors.includes(color)) colors.push(color);
    }
  }
  return colors;
}

/**
 * M190/A2 (uwaga właściciela, Heap Gate): ILE many produkuje zdolność.
 * Bez tego log nie odróżniał „1 mana dowolnego koloru" od pięciu — warstwa
 * opisu musi dostać dane, których sama nie odtworzy (L6).
 */
function collectManaAmount(effects) {
  let total = 0;
  for (const effect of effects ?? []) {
    if (effect?.type !== 'add_mana') continue;
    total += effect.amount ?? 1;
  }
  return total;
}

/**
 * M255/C1: etykiety efektów dla logu stołu. `lose_life` bez zakresu znaczy
 * „każdy przeciwnik" (CR 119.3), a etykieta bazowa mówi „cel traci życie" —
 * więc zdarzenie niesie klucz `lose_life_each_opponent`, rozwiązany TU, gdzie
 * zakres jest znany z deskryptora (bez sięgania po nazwę karty, ADR 0002).
 */
function effectTypeLabelsForLog(effects) {
  return (effects ?? []).map((e) => {
    if (e?.type === 'lose_life' && (e.scope ?? 'each_opponent') === 'each_opponent') {
      return 'lose_life_each_opponent';
    }
    return e?.type;
  }).filter(Boolean);
}

/**
 * M175/A1 (uwaga wlasciciela, Death-Hood Cobra): keywordy nadawane przez
 * zdolnosc — do zdarzenia `ability_activated`, zeby log stolu nazwal KONKRET
 * („nadanie do konca tury: zasieg"), a nie ogolnik „nadanie slow kluczowych".
 */
function collectGrantKeywords(effects) {
  const keywords = [];
  for (const effect of effects ?? []) {
    if (effect?.type !== 'grant_keywords_until_end_of_turn') continue;
    for (const keyword of effect.keywords ?? []) {
      if (!keywords.includes(keyword)) keywords.push(keyword);
    }
  }
  return keywords;
}

/**
 * Warunek zdolności „Max speed" (Glitch Ghost Surveyor): zdolność można
 * aktywować dopiero przy speed 4. Wspólne dla oferty i walidacji.
 */
function maxSpeedHolds(state, playerId, ability) {
  if (ability?.condition?.maxSpeed !== true) return true;
  return playerSpeed(state, playerId) >= 4;
}

/**
 * Bramki warunków zdolności AKTYWOWANEJ — jedno miejsce dla oferty i walidacji
 * (L41/L48/L90): `maxSpeed` (speed 4, DFT) oraz `delirium` (Batch 58/B5,
 * Resurrected Cultist: cztery typy kart w grobie, CR 207.2c), liczone
 * wspólnym `graveyardCardTypeCount` — tym samym, którego używają triggery.
 * Zwraca null, gdy zdolność przechodzi, inaczej POWÓD blokady — oferta
 * odsiewa po `!== null`, walidacja rzuca tym samym komunikatem (jedno źródło
 * i jedna treść błędu; zdolność bez tych pól nie jest blokowana).
 */
function abilityConditionFailure(state, playerId, ability, sourceObject = null) {
  if (!maxSpeedHolds(state, playerId, ability)) return 'Zdolność wymaga max speed (4)';
  // Necrosavant (Batch 73, audyt PR #185 F-4): „Activate only during your
  // upkeep" — CR 602.1b (tekst ograniczający CZAS aktywacji działa w każdej
  // chwili i nie jest częścią efektu) + CR 602.5 (nie wolno zacząć aktywacji
  // zabronionej). Bramka siedzi w tym JEDNYM miejscu, więc oferta
  // (`legalActivatedAbilities`) i walidacja (`activateAbility`) czytają tę samą
  // regułę i nie mogą się rozjechać (L41/L48). „YOUR upkeep" = krok tury
  // AKTYWNEGO gracza — lustro bramki forecastu niżej w tym pliku.
  // Dotąd reguła istniała TYLKO jako kara w heurystyce bota
  // (`step !== 'upkeep' → finish(-100)`), więc silnik przyjmował aktywację
  // w fazie głównej i w kroku końcowym (F-9).
  if (ability?.onlyInStep != null
    && (state.turn?.step !== ability.onlyInStep || state.turn.activePlayerId !== playerId)) {
    return `Zdolność można aktywować tylko w kroku ${ability.onlyInStep} swojej tury`;
  }
  if (ability?.condition?.delirium === true && graveyardCardTypeCount(state, playerId) < 4) {
    return 'Delirium wymaga czterech typów kart w grobie';
  }
  // Batch 58/B7 (Gond Gate): zdolność produkująca „any color that a <podtyp>
  // you control could produce" nie istnieje, gdy żaden kontrolowany permanent
  // tego podtypu nie produkuje koloru (CR 605: nie ma czego wybrać). Warunek
  // czytany z DANYCH efektu (`colorsFrom`) — oferta i walidacja tą samą
  // bramką (L48), a źródło wyklucza samo siebie (Gond Gate ≠ własne {C}).
  // Batch 69 (Heron-Blessed Geist, CR 602.5b): „Activate only if you control an
  // enchantment\" — generyczny warunek typu (czytany z `condition.controlsType`):
  // gracz musi kontrolować permanent o tym typie (źródło też się liczy, jeśli
  // ma ten typ). Oferta i walidacja tą samą bramką.
  const requiredType = ability?.condition?.controlsType;
  if (requiredType != null && !state.zones.battlefield.some((id) => {
    const candidate = state.objects.get(id);
    return candidate?.controllerId === playerId && (candidate.types ?? []).includes(requiredType);
  })) {
    return `Zdolność wymaga kontrolowanego permanentu typu ${requiredType}`;
  }
  const goal = collectColorsFromGoal(ability);
  if (goal) {
    const available = colorsProducibleBySubtype(state, playerId, goal.controlledSubtype,
      { excludeId: sourceObject?.id ?? null });
    if (available.length === 0) {
      return `Zdolność wymaga permanentu (${goal.controlledSubtype}) produkującego kolor many`;
    }
  }
  return null;
}

/** Specyfikacje `colorsFrom` efektów zdolności (B7: „kolory z grupy"). */
function collectColorsFromGoal(ability) {
  const effects = Array.isArray(ability?.effect) ? ability.effect : [ability?.effect];
  return effects.find((e) => e?.type === 'add_mana' && e?.colorsFrom)?.colorsFrom ?? null;
}

/**
 * Efektywny koszt many zdolności aktywowanej z redukcją (Deepwood Denizen:
 * "This ability costs {1} less to activate for each +1/+1 counter on
 * creatures you control"). Redukcja dotyczy części generycznej, nie
 * schodzi poniżej liczby kolorowych pipów.
 */
export function effectiveAbilityManaCost(state, playerId, ability, sourceObject) {
  const base = ability?.cost?.mana ?? 0;
  const reduction = ability?.costReduction;
  if (!reduction) return base;
  // Batch 43 (Balamb Garden, SeeD Academy): „This ability costs {1} less to
  // activate for each other Town you control" — redukcja za KAŻDY INNY
  // permanent gracza z danym podtypem (samo źródło się nie liczy);
  // część kolorowa kosztu nie podlega redukcji (CR 601.2f — jak perCounter).
  if (reduction.perOtherSubtype) {
    let count = 0;
    for (const id of state.zones.battlefield) {
      const obj = state.objects.get(id);
      if (!obj || obj.zone !== 'battlefield' || obj.id === sourceObject?.id) continue;
      if (obj.controllerId !== playerId) continue;
      if ((obj.subtypes ?? []).includes(reduction.perOtherSubtype)) count += 1;
    }
    const colored = (ability.cost?.colors ?? []).length;
    return Math.max(colored, base - count * (reduction.amount ?? 1));
  }
  // Batch 67 (Battlefield Butcher): „This ability costs {1} less to activate
  // for each creature card in your graveyard." — redukcja PER karta-stwór
  // w grobie kontrolera (koszt zdolności ma analog 601.2f przez CR 602.2b, więc
  // redukujemy wyłącznie część generyczną; przy zerze pipów kolorowych koszt
  // może zejść do {0}).
  if (reduction.perCreatureCardInGraveyard) {
    const creatureCards = state.zones.graveyard.filter((objectId) => {
      const object = state.objects.get(objectId);
      // „Card" = obiekt bez flagi `isToken` (CR 108.2b — jedno źródło
      // predykatu: `zones.isCardObject`).
      return isCardObject(object) && object.controllerId === playerId
        && (object.types ?? []).includes('Creature');
    }).length;
    const colored = (ability.cost?.colors ?? []).length;
    return Math.max(colored, base - creatureCards * (reduction.amount ?? 1));
  }
  if (reduction.perCounter === '+1/+1') {
    let counters = 0;
    for (const id of state.zones.battlefield) {
      const obj = state.objects.get(id);
      if (!obj || obj.zone !== 'battlefield' || obj.kind !== 'creature' || obj.controllerId !== playerId) continue;
      counters += (obj.counters?.['+1/+1'] ?? 0);
    }
    const totalReduction = counters * (reduction.amount ?? 1);
    const colored = (ability.cost?.colors ?? []).length;
    return Math.max(colored, base - totalReduction);
  }
  return base;
}

export function createAbility({ type, cost = null, effect, trigger, keyword = null, targets = null, cycling = null, channel = null, reinforce = null, bloodrush = null, forecast = false, grantsExtraBlockWithCounter = null, condition = null, pump = null, keywords = null, subtypesSet = null, basePT = null, timing = 'instant', oncePerTurn = false, mustAttack = false, cantBeBlocked = false, scope = null, costModifier = null, costReduction = null, fromHand = false, fromGraveyard = false, cantAttackAlone = false, cantBlockAlone = false, cantAttackUnlessDefenderHasFlying = false, cantAttackUnlessDefenderPoisoned = false, opponentChoosesTarget = null, faceDownEnterFlyingCounter = false, cantBeBlockedExceptByColors = null, cantBeBlockedBySubtypes = null, cantBeBlockedByKeywords = null, cantBeBlockedByTypes = null, cantBeBlockedByPower = null, canBlockOnlyKeywords = null, storied = false, onlyInStep = null, landwalk = null, onNthResolve = null, preventDamageByRemovingCounter = null, preventCombatDamageToController = null, entersUntapped = null, characteristicDefining = false }) {
  if (!Object.values(ABILITY_TYPE).includes(type)) throw new TypeError('Nieprawidłowy typ zdolności');
  if (!['instant', 'sorcery'].includes(timing)) throw new RangeError('Nieprawidłowa szybkość zdolności');
  const effects = Array.isArray(effect)
    ? Object.freeze(effect.map((entry) => Object.freeze({ ...entry })))
    : Object.freeze(effect ?? {});
  return Object.freeze({
    type,
    timing,
    keyword: keyword ?? null,
    cost: cost ? Object.freeze({ ...cost }) : null,
    onNthResolve: onNthResolve ? Object.freeze({
      n: onNthResolve.n ?? 3,
      may: Boolean(onNthResolve.may),
      effect: Object.freeze({ ...onNthResolve.effect }),
    }) : null,
    effect: effects,
    trigger: trigger ? Object.freeze(trigger) : null,
    // Batch 70 (Magma Pummeler, CR 615.1a): efekt prewencji przy obrażeniach
    // — nazwa licznika, który jest zdejmowany ZAMIAST zaznaczenia obrażeń.
    preventDamageByRemovingCounter: preventDamageByRemovingCounter ?? null,
    targets: targets ? Object.freeze(targets.map((spec) => Object.freeze({ ...spec }))) : null,
    // Cycling (CR 702.29): deskryptor kwalifikacji poszukiwanej karty
    // ({ types: [...] } albo { subtypes: [...] }); obecność oznacza zdolność
    // aktywowaną z ręki — koszt many + odrzucenie tej karty (koszt).
    cycling: cycling ? Object.freeze({ ...cycling }) : null,
    // Zdolność statyczna (CR 604): warunek + buff, przeliczane przy każdym
    // odczycie statystyk (permanents.staticBonuses) — nie „do końca tury".
    condition: condition ? Object.freeze({ ...condition }) : null,
    // Batch 58/B7 (Gond Gate): statyk „permanenty o podtypie X wchodzą
    // odkręcone" jako DANE karty (ADR 0002) — czytany przez
    // `permanents.entersUntappedOverride` we wszystkich ścieżkach wejścia.
    entersUntapped: entersUntapped ? Object.freeze({ ...entersUntapped }) : null,
    pump: pump ? Object.freeze({ ...pump }) : null,
    // Batch 78 (Circle of the Moon Druid): statyk WARUNKOWY nadpisujący
    // podtypy („is a Bear", traci pozostałe — warstwa 4, CR 613.1d) i bazowe
    // P/T („base power and toughness 4/2", warstwa 7b, CR 613.4b) — czytane
    // w locie (permanents.effectiveSubtypes/baseStat), nie w cleanup.
    subtypesSet: subtypesSet ? Object.freeze([...subtypesSet]) : null,
    basePT: basePT ? Object.freeze({ ...basePT }) : null,
    // W-1 (D4b, CR 604.3 + 613.4a): zdolność DEFINIUJĄCA cechę (P/T
    // Tarmogoyfa) — warstwa 7a, nie modyfikator 7c. Pole tylko gdy prawda,
    // żeby kształt pozostałych zdolności się nie zmienił.
    ...(characteristicDefining ? { characteristicDefining: true } : {}),
    // Necrosavant (Batch 73, audyt PR #185 F-4): „Activate only during your
    // upkeep" — restrykcja CZASU aktywacji z tekstu po dwukropku (CR 602.1b:
    // taki tekst „functions at all times" i nie jest częścią efektu; CR 602.5:
    // gracz nie może zacząć aktywować zdolności, której aktywacja jest
    // zabroniona). Nazwa kroku z `turn.js`; semantyka „YOUR" = krok tury
    // AKTYWNEGO gracza (lustro bramki forecastu). Pole tylko gdy ustawione,
    // żeby kształt pozostałych zdolności się nie zmienił.
    ...(onlyInStep ? { onlyInStep } : {}),
    keywords: keywords ? Object.freeze([...keywords]) : null,
    // „Activate only once each turn\" (Snarling Wolf): limit aktywacji tej
    // zdolności do raz na turę na źródło (tracking w state.abilityActivatedThisTurn).
    oncePerTurn: Boolean(oncePerTurn),
    // „This creature attacks each combat if able\" (Ramroller, Juggernaut):
    // statyczny wymóg ataku — combat traktuje go jak stały goad (CR 508.1d).
    mustAttack: Boolean(mustAttack),
    cantAttackUnlessDefenderHasFlying: Boolean(cantAttackUnlessDefenderHasFlying),
    cantAttackUnlessDefenderPoisoned: Boolean(cantAttackUnlessDefenderPoisoned),
    // M116 (Cuombajj Witches): DRUGI cel zdolności wskazuje PRZECIWNIK
    // (CR 601.2c — „a target of an opponent's choice"). Deskryptor nosi
    // specyfikację tego celu; aktywacja czeka na jego decyzję.
    opponentChoosesTarget: opponentChoosesTarget ? Object.freeze({ ...opponentChoosesTarget }) : null,
    // „can't be blocked except by [kolor]" (Dread Warlock): statyczna restrykcja
    // blokowania — canBlock/declareBlockers wymagają blokera tego koloru.
    cantBeBlockedExceptByColors: cantBeBlockedExceptByColors ? Object.freeze([...cantBeBlockedExceptByColors]) : null,
    // „can't be blocked by [podtypy]" (Blazing Torch — nadawane nosicielowi):
    // statyczna restrykcja blokowania — canBlock odrzuca blokerów o tych
    // podtypach. Zdarza się w `equipment.grantedAbilities`, więc trafia do
    // combat przez attachmentsAttachedTo.
    cantBeBlockedBySubtypes: cantBeBlockedBySubtypes ? Object.freeze([...cantBeBlockedBySubtypes]) : null,
    // „can't be blocked by creatures with flying" (Skyscythe Engulfer):  // statyczna restrykcja blokowania po KEYWORDZIE efektywnym blokera — canBlock
    // odrzuca blokerów z którymś z tych keywordów (bliźniak podtypowego
    // cantBeBlockedBySubtypes, Blazing Torch). CR 509.1b.
    cantBeBlockedByKeywords: cantBeBlockedByKeywords ? Object.freeze([...cantBeBlockedByKeywords]) : null,
    // Batch 70 (Fen Hauler): „This creature can't be blocked by artifact
    // creatures" — ten sam kształt co podtypowy/keywordowy bliźniak, ale po
    // TYPACH blokera (CR 205.2a: Artifact to typ, nie podtyp). Odrzuca
    // blokerów, których typy efektywne zawierają któryś z wpisanych typów
    // (CR 509.1b — restrykcja blokowania).
    cantBeBlockedByTypes: cantBeBlockedByTypes ? Object.freeze([...cantBeBlockedByTypes]) : null,
    // „can't be blocked by creatures with power 2 or less" (Rust-Shield
    // Rampager, CR 702.x?): statyczny próg MOCY blokera — canBlock odrzuca
    // blokerów o efektywnej mocy <= wartość. Sprawdzane przed wykonaniem bloku.
    cantBeBlockedByPower: cantBeBlockedByPower != null ? cantBeBlockedByPower : null,
    // „This creature can block only creatures with flying" (Vaporkin, batch
    // 75): restrykcja STRONY BLOKERA — odwrócona rodzina względem
    // cantBeBlockedByKeywords. canBlock odrzuca atakujących BEZ któregoś z
    // tych keywordów (CR 509.1b). Czytana przez combat (M380) i PlayerView.
    canBlockOnlyKeywords: canBlockOnlyKeywords ? Object.freeze([...canBlockOnlyKeywords]) : null,
    // Storied (HOB, Óin the Brave): cecha KEYWORDOWA na permanencie — nie
    // modyfikuje sama statystyk, tylko umożliwia nadanie `enduringStory`
    // graczowi (hasEnduringStory w permanents.js), gdy >=3 kwalifikowane
    // permanenty (artefakty/legendy/Sagi, raz na permanent).
    storied: Boolean(storied),
    // Batch 68 (Neurok Invisimancer, CR 509.1b — „This creature can't be blocked"):
    // STAŁA zdolność statyczna; czyta ją combat.js blockRestrictionError.
    cantBeBlocked: Boolean(cantBeBlocked),
    // Landwalk (CR 702.14, Emerald Oryx — forestwalk): „This creature can't be
    // blocked as long as defending player controls a [podtyp]". { subtype } —
    // generyczny (inne landwalki w przyszłości). Sprawdzane w canBlock.
    landwalk: landwalk ? Object.freeze({ ...landwalk }) : null,
    // „This creature can't attack/block alone" (Ember Beast, CR 508.1c/509.1b):
    // statyczne ograniczenia deklaracji — walidacja w declareAttackers/
    // declareBlockers (inny atakujący/blokujący tego samego celu wymagany).
    cantAttackAlone: Boolean(cantAttackAlone),
    cantBlockAlone: Boolean(cantBlockAlone),
    // Zasięg zdolności statycznej (CR 604): domyślnie (brak scope) buff
    // dotyczy samego źródła. `scope: { affects: 'other_creatures_you_control' }`
    // to hymn (Trostani Discordant: „Other creatures you control get +1/+1\")
    // — buff liczy permanents.anthemBonuses dla każdego objektu pasującego
    // do predykatu (inny stwór tego samego kontrolera).
    scope: scope ? Object.freeze({ ...scope }) : null,
    // Modyfikator kosztu czarów (CR 601.2f, Etherium Sculptor: „Artifact
    // spells you cast cost {1} less to cast"): statyczny deskryptor
    // { spellTypes: ['Artifact'], amount: 1 } — obniżka dotyczy klasy czarów
    // kontrolera źródła i redukuje WYŁĄCZNIE część generyczną kosztu
    // (mana-cost.costReductionForSpell/reduceGenericCost).
    costModifier: costModifier ? Object.freeze({ ...costModifier }) : null,
    costReduction: costReduction ? Object.freeze({ ...costReduction }) : null,
    channel: channel ? Object.freeze({ ...channel }) : null,
    // M166/B (Reinforce, CR 702.77a): zdolność karty w RĘCE — koszt mana +
    // odrzucenie karty; efekt: liczniki +1/+1 na celu stworze.
    reinforce: reinforce ? Object.freeze({ ...reinforce }) : null,
    // Batch 51 (Skinbrand Goblin): Bloodrush (CR 207.2c — słowo zdolności, nie
    // słowo kluczowe) — „{R}, Discard this card: Target attacking creature gets
    // +2/+1 until end of turn.". Jak reinforce: zdolność karty w RĘCE, koszt
    // mana + odrzucenie; różnica to CEL (`attacking_creature`) i efekt (pump
    // do końca tury). Deskryptor niesie tylko dane do opisu/etykiety —
    // rezultat leży w `effect` (ADR 0002).
    bloodrush: bloodrush ? Object.freeze({ ...bloodrush }) : null,
    // M166/E (Cenn's Tactician): statyka „Each creature you control with
    // a +1/+1 counter on it can block an additional creature each combat"
    // — licznik uprawniający do dodatkowego slotu bloku.
    grantsExtraBlockWithCounter,
    // Forecast (CR 702.57, Piercing Rays): „[koszt], Reveal this card from
    // your hand: [efekt]. Activate only during your upkeep and only once each
    // turn." Zdolność aktywowana z RĘKI; karta zostaje w ręce (ujawniona).
    forecast: Boolean(forecast),
    // Generyczna zdolność aktywowana karty w ręce (CR 113.6m). Mechaniki,
    // które mają własny przebieg (cycling/channel/reinforce/bloodrush), nadal
    // używają swoich deskryptorów; fromHand obsługuje zwykły koszt i wspólny
    // stos zdolności, w tym koszt „exile this card from your hand”.
    fromHand: Boolean(fromHand),
    fromGraveyard: Boolean(fromGraveyard),
    // Veiled Ascension (MKC): „Face-down creatures you control enter with a
    // flying counter on them." — statyczna zdolność, która modyfikuje wejście
    // zakrytych stworów kontrolera (jak Day/Night). Przenoszona na obiekt.
    faceDownEnterFlyingCounter: Boolean(faceDownEnterFlyingCounter),
    // Batch 51 (Thunderstaff, CR 615.1a): „As long as this artifact is
    // untapped, if a creature would deal combat damage to you, prevent 1 of
    // that damage." — statyczna prewencja obrażeń bojowych w GRACZA, która
    // wyłącza się po tapnięciu źródła (warunek „untapped" jest częścią
    // tekstu, nie efektem ubocznym kosztu). Deskryptor: { amount }.
    preventCombatDamageToController: preventCombatDamageToController
      ? Object.freeze({ ...preventCombatDamageToController })
      : null,
  });
}

export function isActivated(ability) { return ability?.type === ABILITY_TYPE.activated; }
export function isTriggered(ability) { return ability?.type === ABILITY_TYPE.triggered; }
export function isStatic(ability) { return ability?.type === ABILITY_TYPE.static; }

/**
 * Legalne aktywacje dla gracza: każda zdolność aktywowana na kontrolowanym
 * permanencie, której koszt da się opłacić. Zwraca { objectId, abilityIndex,
 * ability, targets?, xValue? } — `targets` dla zdolności z jawnymi celami,
 * `xValue` dla kosztów zmiennych ({X}).
 *
 * Dwa szczególne przypadki:
 * - **Ninjutsu** — zdolność aktywowana karty w RĘCE; dostępna w oknie combat
 *   (krok combat_damage, przed rozstrzygnięciem), gdy gracz kontroluje
 *   nieblokowanego atakującego. Zwraca dodatkowo `attackerId` do zwrotu.
 * - **Megamorph** — zdolność aktywowana face-down permanentu (obrócenie
 *   twarzą do góry za koszt megamorph); wpięta w obiekt przy zagraniu
 *   twarzą w dół (resources.castPermanent).
 */

/**
 * Mana dostępna na daną aktywację: produkowalna pula MINUS 1, gdy źródło jest
 * nietapniętym landowym źródłem many i koszt zawiera {T} — land nie może dać
 * many na własny koszt tapu (CR 601.2h: stała musi być odkręcona w chwili
 * płatności; np. Prismari Campus „{4}, {T}: Scry 1" nie płaci sam sobie).
 * Wspólna funkcja oferty (legalActivatedAbilities) i walidacji (activateAbility),
 * żeby oferowana komenda zawsze była akceptowana.
 */
function manaPurposeForAbility(ability) {
  const effects = Array.isArray(ability?.effect) ? ability.effect : [ability?.effect];
  return effects.some((effect) => effect?.type === 'turn_face_up') ? turnFaceUpManaPurpose() : {};
}

function manaForActivation(state, playerId, object, ability, selfAbilityKey = null, baseMana = null) {
  const purpose = manaPurposeForAbility(ability);
  // M180/Z1 (regresja M179/D, klasa L48): KAŻDE źródło many tapowane kosztem
  // własnej zdolności nie zapłaci tej zdolności — po M179/D nielandowe
  // źródła czystej many (Seer's Lantern) też liczą się w bazie, więc oferta
  // „{2},{T}: Scry 1” widziała własną manę latarni, a płatność padała.
  // producibleMana(excludeSourceId) wyklucza spójnie landy I źródła wolne.
  // A: pip(y) kosztu w obu ścieżkach (joint (iv) bramki źródeł kosztowych).
  // Devotee: once-per-turn bez {T} wyklucza WŁASNĄ zdolność kluczem
  // id:indeks (budżet już wydany tą aktywacją) — precyzyjnie tę zdolność,
  // nie cały obiekt (własny ląd inną zdolnością płaci normalnie).
  const reqs = colorRequirementsOf(ability.cost);
  if (baseMana == null) baseMana = producibleMana(state, playerId, selfAbilityKey, purpose, reqs);
  if (ability.cost?.tap && !object.tapped) {
    const excl = selfAbilityKey != null ? [object.id, selfAbilityKey] : object.id;
    return producibleMana(state, playerId, excl, purpose, reqs);
  }
  return baseMana;
}

/** Walidacja całego zmiennego kosztu przed dowolną mutacją i po wznowieniu. */
function validateVariableAbilityCost(state, playerId, object, ability, abilityIndex, xValue) {
  const cost = ability.cost ?? {};
  if (!cost.manaX && !cost.payLifeX) return;
  const x = xValue ?? 0;
  if (!Number.isSafeInteger(x) || x < 0) throw new Error('X musi być nieujemną liczbą całkowitą');
  if (cost.manaX) {
    const selfKey = ability.oncePerTurn ? `${object.id}:${abilityIndex}` : null;
    if (x + (cost.mana ?? 0) > manaForActivation(state, playerId, object, ability, selfKey)) {
      throw new Error('Niewystarczająca mana');
    }
  }
  const lifeDue = (cost.life ?? 0) + (cost.payLifeX ? x : 0);
  const life = state.players.find((entry) => entry.id === playerId)?.life ?? 0;
  if (lifeDue > life) throw new Error('Za mało życia na koszt');
}

/**
 * Kolorowe wymagania kosztu zdolności aktywowanej (CR 118.2/601.2f): deskryptor
 * `cost.colors` niesie pipy kolorów (Boros Challenger {2}{R}{W} → ['R','W']).
 * Zwraca listę wymagań w formacie spendMana (każdy pip = [kolor]).
 */
function colorRequirementsOf(cost) {
  // Batch 61/170 (Riftburst Hellion): koszt zdolności może nieść pipy
  // HYBRYDOWE — `hybrid` to grupy kolorów, każda opłacana JEDNYM z nich
  // (CR 107.4e). Kształt wymagania jest ten sam, co w kosztach CZARÓW
  // (parseManaCost → hybrid: [{colors:[R,G]}]), więc płatność i walidacja
  // idą wspólną ścieżką (unitCoversRequirement/matchColorRequirements).
  return [
    ...(cost?.colors ?? []).map((color) => [color]),
    ...(cost?.hybrid ?? []).map((group) => [...group]),
  ];
}

/**
 * CR 302.6 (choroba przywołania): stwór, który nie jest pod kontrolą gracza
 * od początku jego ostatniej tury (albo nie ma haste), nie może aktywować
 * zdolności z {T} w koszcie. Dotyczy WSZYSTKICH zdolności — także many
 * (land creature, Apprentice Wizard). Artefakty/enchantmenty nie są stworami.
 */

/**
 * M170/C (uwaga właściciela, Incubator): zdolność „{N}: Transform this
 * permanent" jest JEDNORAZOWA — jeśli jej aktywacja CZEKA już na stosie,
 * ponowna aktywacja (możliwa płatnościowo, bo koszt nie zawiera {T}) robi
 * transform→re-transform i gracz płaci podwójnie za zero efektu. Oferta
 * chowa zdolność, a aktywacja ją odrzuca — spójnie (L48).
 */
function transformActivationPending(state, objectId) {
  return state.zones.stack.some((stackId) => {
    const entry = state.objects.get(stackId);
    const activated = entry?.activatedEntry;
    if (!activated || entry.kind !== 'activated') return false;
    if (activated.objectId !== objectId) return false;
    const effects = Array.isArray(activated.ability?.effect) ? activated.ability.effect : [activated.ability?.effect];
    return effects.length === 1 && effects[0]?.type === 'transform';
  });
}

function tapBlockedBySummoningSickness(state, object, ability) {
  if (!ability?.cost?.tap) return false;
  const isCreature = object.kind === 'creature' || (object.types ?? []).includes('Creature');
  if (!isCreature) return false;
  if (!object.summoningSickness) return false;
  return !effectiveKeywords(object, state).includes('haste');
}

/**
 * M103/A2 (wzorzec U9, L15) + M104: OFERTA BEZ SKUTKU — aktywacja, po której
 * stan gry jest identyczny, a gracz zapłacił koszt. Klasę zapoczątkował equip
 * na obecnego nosiciela (M102/U9) i nadanie keywordów, które cel już ma
 * (M103/A2); M104 dokłada „tap/untap target" na celu w docelowym stanie oraz
 * znaczniki jednorazowe („nie może blokować", „nie może być blokowany").
 *
 * Ofertę chowa `legalActivatedAbilities`; `execute` nadal przyjmuje komendę —
 * jest legalna wg CR 602.2b (świadomy rozjazd oferty i walidacji, jak U9).
 *
 * Predykaty patrzą wyłącznie na deskryptor efektu (ADR 0002 — żadnych nazw
 * kart). `target` to cel wariantu oferty; dla zdolności bez celów podmiotem
 * jest samo źródło („this creature gains…").
 */
function effectIsNoOpOnTarget(state, effect, target, source = null) {
  if (!effect || typeof effect !== 'object') return false;
  // Efekt sięgający po INNY cel z listy (tap_permanent z targetIndex —
  // Greatsword of Tyr) nie jest oceniany: sonda oferty zna jeden cel.
  if (effect.targetIndex != null && effect.targetIndex !== 0) return false;
  switch (effect.type) {
    case 'grant_keywords_until_end_of_turn': {
      // grantKeywordsUntilEndOfTurn składa keywordy do Setu, więc powtórne
      // nadanie nie zmienia stanu (M103/A2).
      const keywords = effect.keywords ?? [];
      if (!target || keywords.length === 0) return false;
      return keywords.every((kw) => effectiveKeywords(target, state).includes(kw));
    }
    // Tapnięcie tapniętego / odkręcenie odkręconego (CR 701.26): efekt widzi
    // permanent już w docelowym stanie i nic nie robi. Uwaga: odkręcenie
    // TAPNIĘTEGO permanentu z licznikiem stun realnie zdejmuje licznik
    // (CR 122.1d) — dlatego bramka patrzy wyłącznie na `tapped`.
    case 'tap_permanent':
      return Boolean(target && target.zone === 'battlefield' && target.tapped);
    case 'untap_permanent':
      return Boolean(target && target.zone === 'battlefield' && !target.tapped);
    // Znaczniki jednorazowe „do końca tury": drugie nadanie nie kumuluje się.
    case 'cant_block':
      return Boolean(target?.cantBlock);
    case 'cant_be_blocked':
      // M407: dar „this turn" — drugie nadanie w TEJ samej turze to no-op,
      // w kolejnej turze dar już wygasł i nadanie znów coś robi.
      return Boolean(target?.cantBeBlockedUntilTurn != null && state.turn.number < target.cantBeBlockedUntilTurn);
    // Liczniki KUMULUJĄ się (także stun — CR 122.1d), więc no-opem jest
    // wyłącznie zerowa (albo ujemna) liczba liczników.
    case 'add_counter':
      return (effect.amount ?? 1) <= 0;
    // M108 (Kazuul's Toll Collector, wzorzec U9): przypięcie sprzętu, który
    // JUŻ wisi na tym stworze, niczego nie zmienia — a przy koszcie {0} bot
    // potrafił aktywować to w nieskończoność (próbka benchmarku przestawała
    // kończyć mecze). Oferta chowana; execute nadal przyjmuje (CR 602.2b).
    case 'attach_equipment_to_source':
      return Boolean(target && target.attachedTo === source?.id);
    // M180/Z5 (Żywy Tester, precedens M103/M104: no-op CHOWAMY, nie
    // ostrzegamy): powtórna zmiana podtypu/utrata keywordów „do końca tury”
    // (Krotiq Nestguard drugi raz w tej samej turze) niczego nie zmienia.
    // W-8: druga aktywacja „as though it didn't have defender” w tej turze.
    case 'attack_as_though_no_defender_until_end_of_turn':
      return Boolean(target && target.zone === 'battlefield' && target.attacksAsThoughNoDefenderUntilEOT);
    case 'becomes_subtype_until_end_of_turn': {
      if (!target || target.zone !== 'battlefield') return false;
      const losesCovered = (effect.losesKeywords ?? []).every((kw) => (target.lostKeywordsUntilEOT ?? []).includes(kw));
      const subtypesCovered = !(Array.isArray(effect.subtypes) && effect.subtypes.length > 0)
        || Boolean(target.subtypesBeforeOverride);
      return losesCovered && subtypesCovered;
    }
    // M180/Z5: Dragon Arch bez wielokolorowego stwora w ręce — efekt
    // rozstrzyga się w nic (auto-resolved bez kandydatów); oferta jest
    // jałowym wydatkiem {2},{T}.
    case 'put_multicolored_creature_from_hand': {
      const ownerId = source?.controllerId ?? target?.controllerId ?? null;
      if (ownerId == null) return false;
      return !state.zones.hand.some((id) => {
        const card = state.objects.get(id);
        return card?.controllerId === ownerId && card.zone === 'hand' && card.kind === 'creature'
          && (card.colors ?? []).length >= 2;
      });
    }
    // M260/F1 (Żywy Tester, Thunderstaff — oferta bez skutku): efekt
    // `buff_attacking_creatures` trafia na żywe atakujące w chwili
    // ROZSTRZYGNIĘCIA (CR 611.2c; effects.js: zbiór z state.combat.attackers).
    // Poza walką — także tuż przed deklaracją, gdy kolumna atakujących
    // wciąż jest pusta — koszt {2},{T} nie daje żadnej premii: aktywacja
    // rozstrzyga się w nic (early-return przy pustej liście). Sonda `noop`
    // w detektorach słusznie to złapała. Ofertę chowamy (U9/M103), a
    // legalność wg CR 602.2b zostaje — execute nadal ją przyjmie.
    case 'buff_attacking_creatures': {
      const attackers = state.combat?.attackers ?? [];
      if (attackers.length === 0) return true;
      const hasLiveAttacker = attackers.some((id) => {
        const obj = state.objects.get(id);
        return obj && obj.zone === 'battlefield' && obj.kind === 'creature';
      });
      return !hasLiveAttacker;
    }
    default:
      return false;
  }
}

/**
 * Koszt, który ma wartość SAM W SOBIE — poświęcenie/wygnanie/odrzucenie karty
 * napędza inne mechaniki (sac outlet, trigger „dies", cmentarz). Przy takim
 * koszcie jałowy efekt NIE czyni aktywacji no-opem, więc oferta zostaje
 * (anty-over-fix: Panic Spellbomb „{T}, poświęć: cel nie może blokować"
 * z triggerem „gdy trafi do grobu, możesz zapłacić {R}: dobierz kartę").
 */
/**
 * Kwalifikator kosztu „Discard a [qualifier] card" (Batch 71, Vampire Hounds:
 * „Discard a creature card: Vampire Hounds gets +2/+2 until end of turn.").
 * `discardCard: true` zostaje kosztem dowolnej karty; obiekt
 * `{ qualifier: {...} }` zawęża wybór do kart spełniających TEN SAM predykat
 * jakości co wyszukiwanie w bibliotece (`cardMatchesQualifier`, L41) — jedna
 * reguła, dwie strony (koszt i tutor nie mogą się rozjechać).
 */
export function discardCostQualifier(cost) {
  const spec = cost?.discardCard;
  return spec && typeof spec === 'object' ? (spec.qualifier ?? {}) : null;
}

/** Karty w ręce gracza legalne do zapłaty kosztu odrzucenia (z kwalifikatorem). */
export function discardCostCandidates(state, playerId, cost) {
  const handIds = state.zones.hand.filter((handId) => state.objects.get(handId)?.controllerId === playerId);
  const qualifier = discardCostQualifier(cost);
  if (!qualifier) return handIds;
  return handIds.filter((handId) => cardMatchesQualifier(state.objects.get(handId), qualifier));
}

function costHasOwnValue(cost) {
  if (!cost) return false;
  return Boolean(cost.sacrificeSelf || cost.sacrificeLand || cost.discardCard
    || cost.discardCards || cost.exileFromGraveyard || cost.sacrificeEnchantedHost);
}

function abilityEffectIsNoOp(state, source, ability, target) {
  if (!ability) return false;
  // Zdolność z DOŁOŻONYM skutkiem (Soulbright Flamekin: przy trzecim
  // rozstrzygnięciu w turze onNthResolve dodaje {R}×8) nie jest no-opem —
  // jej efekt wykracza poza sam deskryptor i oferta musi zostać.
  if (ability.onNthResolve) return false;
  if (costHasOwnValue(ability.cost)) return false;
  const effects = Array.isArray(ability.effect) ? ability.effect : [ability.effect];
  if (effects.length === 0 || effects.some((effect) => !effect)) return false;
  const subject = target ?? source;
  return effects.every((effect) => effectIsNoOpOnTarget(state, effect, subject, source));
}

/**
 * Domyślny podzbiór załogi/siodła (A2/A3, L, tura 13 właściciela).
 *
 * Reguły w kolejności ważności:
 *  1. Stwory o mocy MNIEJSZEJ niż pojazd (dla saddle: wierzchowiec) są
 *     preferowane. Stwór o mocy RÓWNEJ LUB WIĘKSZEJ niż pojazd tapuje się tylko
 *     wtedy, gdy same mniejsze stwory nie dają wymaganej sumy — tapowanie
 *     5/5, żeby zasilić Bomata 5/5, nie ma sensu, skoro atakuje ten sam rozmiar.
 *  2. Z puli wybierany jest podzbiór o NAJMNIEJSZEJ NADWYŻCE ponad wymaganą
 *     moc (suma − N = 0 jest najlepsza), a przy remisie — NAJMNIEJ stworów.
 *     Dokładna wartość Crew wygrywa z „większą" (np. 2+1 zamiast 2+2 przy N=3).
 *  3. Porządek wyjścia: od najmocniejszych (deterministycznie, ADR 0005).
 *
 * Wybór liczony programowaniem dynamicznym po sumie mocy (najmniej stworów
 * do osiągnięcia dokładnej sumy s; najmniejsze s ≥ N daje najmniejszą nadwyżkę).
 * Stwory o mocy 0 POMIJANE (A3: tap za nic). Choroba przywołania NIE wyklucza
 * (CR 302.6 — tapanie cudzym kosztem). Człowiek zmienia wybór w kreatorze
 * załogi (UI); bot bierze default. Zwraca null, gdy mocy nie starcza.
 */
function defaultCrewSubset(state, crewableIds, neededPower, vehiclePower = null) {
  if (!(neededPower > 0) || crewableIds.length === 0) return null;
  const powerOf = (id) => effectivePower(state.objects.get(id), state) ?? 0;
  const sumOf = (ids) => ids.reduce((sum, id) => sum + powerOf(id), 0);
  const usable = crewableIds.filter((id) => powerOf(id) > 0);
  // Reguła 1: pula mniejszych stworów, jeśli sama wystarcza na załogę.
  const smaller = vehiclePower == null ? usable : usable.filter((id) => powerOf(id) < vehiclePower);
  const pool = sumOf(smaller) >= neededPower ? smaller : usable;
  if (sumOf(pool) < neededPower) return null;
  // Porządek: od najmocniejszych, remis = kolejność pola bitwy (stabilny sort).
  const ordered = [...pool].sort((a, b) => powerOf(b) - powerOf(a));
  const total = sumOf(ordered);
  // Reguła 2: minCount[s] = najmniej stworów o sumie dokładnie s (0/1-plecak).
  const minCount = new Array(total + 1).fill(Infinity);
  minCount[0] = 0;
  const took = ordered.map(() => new Array(total + 1).fill(false));
  ordered.forEach((id, index) => {
    const p = powerOf(id);
    for (let s = total; s >= p; s -= 1) {
      if (minCount[s - p] + 1 < minCount[s]) {
        minCount[s] = minCount[s - p] + 1;
        took[index][s] = true;
      }
    }
  });
  let target = -1;
  for (let s = neededPower; s <= total; s += 1) {
    if (minCount[s] !== Infinity) { target = s; break; }
  }
  if (target < 0) return null;
  const out = [];
  let s = target;
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    if (s > 0 && took[index][s]) {
      out.push(ordered[index]);
      s -= powerOf(ordered[index]);
    }
  }
  return out.reverse();
}

/**
 * Pula „other untapped artifacts you control" — Crew (CR 702.122a) używa tego
 * samego słowa „other": własne, nietapnięte artefakty na polu bitwy, POZA źródłem
 * zdolności. Jedno źródło dla oferty (`legalActivatedAbilities`) i walidacji
 * kosztu (`performActivation`) — Merchant's Dockhand (M177/E, „Tap X untapped
 * artifacts you control") i Bladewheel Chariot (Batch 73, audyt PR #185 F-6,
 * „Tap two other untapped artifacts you control") czytają tę samą regułę (L41).
 */
function otherUntappedArtifactIds(state, playerId, sourceId) {
  return state.zones.battlefield.filter((aid) => {
    const cand = state.objects.get(aid);
    return cand && cand.id !== sourceId && cand.controllerId === playerId && !cand.tapped
      && (cand.kind === 'artifact' || (cand.types ?? []).includes('Artifact'));
  });
}

/** Moc pojazdu/wierzchowca do reguły „nie tapuj większych” (drukowana, gdy nie animowany). */
function crewVehiclePowerOf(state, id) {
  const object = state.objects.get(id);
  if (!object) return null;
  return effectivePower(object, state) ?? object.power ?? null;
}

// CR 602.1a: poświęcenie stwora to koszt, NIE cel zdolności. „Another”
// wyklucza źródło; tapped/choroba/hexproof nie wykluczają zapłaty.
// „Artifact or another creature”: another dotyczy tylko stwora. Permanent
// może mieć wiele typów (np. artefakt-ląd), a źródło samo może być artefaktem.
function sacrificeCreatureCandidates(state, playerId, source, cost) {
  const artifactOrAnother = Boolean(cost.sacrificeCreature?.artifactOrAnother);
  return state.zones.battlefield.filter(id => {
    const o = state.objects.get(id);
    if (o?.controllerId !== playerId) return false;
    const isArtifact = o.kind === 'artifact' || (o.types ?? []).includes('Artifact');
    const isCreature = o.kind === 'creature' || (o.types ?? []).includes('Creature');
    if (artifactOrAnother && isArtifact) return true;
    return isCreature && (!(artifactOrAnother || cost.sacrificeCreature?.another) || id !== source.id);
  });
}

/**
 * A-6/L41 (PMSSB-90/F-90-1): JEDNA enumeracja wariantów komendy dla kosztu „poświęć
 * stwora" — wspólna dla oferty z pola bitwy i oferty z GROBU. Wcześniej gałąź grobowa
 * pchała wariant GOŁY `{ objectId, abilityIndex, ability }`, a `performActivation`
 * wymaga `ctx.sacrificeCreatureId` z listy kandydatów, więc oferowana (i wybierana przez
 * bota) komenda była odrzucana: `illegal_ability:Nielegalny stwór do poświęcenia
 * (koszt)`. To złamanie niezmienniczki L48/M384 „oferta = walidacja = wykonanie", a w
 * partii na żywo `session.js:4009` rzuca „Bot wybrał nielegalną komendę" i przerywa grę.
 * Brak kandydatów = brak wariantów = brak oferty (jak w gałęzi polowej).
 */
function sacrificeCreatureVariants(state, playerId, object, ability, id, index) {
  return sacrificeCreatureCandidates(state, playerId, object, ability.cost)
    .map((sacrificeCreatureId) => ({ objectId: id, abilityIndex: index, ability, sacrificeCreatureId }));
}

/** A-6: jeden predykat gospodarza dla oferty, walidacji i płatności (L41/L48). */
function sacrificableEnchantedHost(state, playerId, aura) {
  const host = aura?.attachedTo ? state.objects.get(aura.attachedTo) : null;
  return host?.zone === 'battlefield' && host.kind === 'creature' && host.controllerId === playerId
    ? host : null;
}

export function legalActivatedAbilities(state, playerId) {
  const out = [];
  // CR 502.4: w kroku odkręcania nikt nie dostaje priorytetu, więc ŻADNEJ
  // zdolności nie da się aktywować. Normalnie gra w ogóle nie zatrzymuje się
  // w untapie (untapStepTurnBasedAction przewija do upkeepu), ale oferta
  // musi być odporna sama z siebie — inaczej dowolna ścieżka ustawiająca
  // stan na untapie znów pokaże graczowi „Aktywuj: …" (M102/U1).
  if (state.turn?.step === 'untap') return out;
  const player = state.players.find((p) => p.id === playerId);
  // Oferta po manie produkowalnej (pula + nietapnięte landy): zdolność jest
  // dostępną akcją od razu, a aktywacja sama do-tapuje landy (spendMana).
  // (A: budżet liczy się per zdolność w manaForActivation/blokach — z pipami
  // kosztu dla jointu (iv) bramki źródeł kosztowych.)
  const sorcerySpeed = state.turn.activePlayerId === playerId
    && ['precombat_main', 'postcombat_main'].includes(state.turn.phase)
    && state.zones.stack.length === 0;
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (object?.controllerId !== playerId) continue;
    // Batch 47 (Enduring Sliver): oferta obejmuje tez zdolnosci NADANE przez
    // cudza statyke („Other Sliver creatures you control have outlast {2}").
    // Ta sama lista jest zrodlem prawdy w activateAbility (L48).
    const activatable = activatableAbilities(state, object);
    for (let index = 0; index < activatable.length; index += 1) {
      const ability = activatable[index];
      if (ability?.type !== ABILITY_TYPE.activated) continue;
      // Zdolność „z grobu" (Goldmeadow Nomad: „Exile this card from your
      // graveyard") działa WYŁĄCZNIE z grobu — na polu bitwy nie jest oferowana
      // (oferta z grobu jest niżej; spójność oferty i walidacji).
      if (ability.fromGraveyard || ability.fromHand) continue;
      // Detain (CR 701.35, M177/E): zdolności aktywowane zatrzymanego
      // permanentu nie mogą być aktywowane (oferta i walidacja — L48).
      if (object.detained) continue;
      // Bramki warunków zdolności (Batch 58/B5 max speed + delirium, B7
      // „kolory z grupy"): dotąd sprawdzane tylko w ofercie z GROBU — teraz
      // wspólne dla każdej oferty z pola bitwy, tą samą funkcją co walidacja
      // (L48: oferta = aktywacja; np. Gond Gate bez kolorowej Bramy).
      if (abilityConditionFailure(state, playerId, ability, object) !== null) continue;
      // Mana dostępna na TĘ aktywację: koszt {T} wyklucza samo źródło z
      // auto-tapu (CR 601.2h — stała musi być odkręcona w chwili płatności,
      // więc land-źródło z kosztem {T} nie może dać many na własną aktywację,
      // np. Prismari Campus „{4}, {T}: Scry 1").
      // Devotee: budżet once-per-turn wydaje TA aktywacja — własna zdolność
      // nie finansuje własnego kosztu (klucz id:indeks, jak ewidencja).
      const selfKey = ability.oncePerTurn ? `${id}:${index}` : null;
      const mana = manaForActivation(state, playerId, object, ability, selfKey);
      const manaPurpose = manaPurposeForAbility(ability);
      // M174/B (Immersturm Skullcairn, L48 oferta=walidacja): źródło many
      // tapowane KOSZTEM zdolności nie zapłaci jej pipów kolorowych —
      // bramka kolorów liczy się z jego wykluczeniem (ilość already w
      // manaForActivation; bez tego bot brał ofertę i execute odrzucał
      // „Brak kolorowej many").
      // M180/Z1: wykluczenie dotyczy KAŻDEGO źródła many z kosztem {T}
      // (po M179/D także nielandowych — planGrantManaColors je zna).
      // Devotee: + klucz własnej zdolności once-per-turn (jw.).
      const colorExcludeId = (() => {
        const out = [];
        if (ability.cost?.tap && !object.tapped) out.push(id);
        if (selfKey != null) out.push(selfKey);
        return out.length === 0 ? null : out;
      })();
      // „Activate only once each turn\" (Snarling Wolf): po aktywacji zdolność
      // znika z legalnych akcji do końca tury (stan resetowany przy zmianie tury).
      if (ability.oncePerTurn && state.abilityActivatedThisTurn?.[`${id}:${index}`]) continue;
      // Batch 56 (koszt energii, CR 122.1): „You can't pay more energy counters
      // than you have" (ruling AER) — oferta milczy, gdy liczników brakuje.
      // Sprawdzenie jest PRZED gałęziami szczegółowymi, więc obowiązuje każdą
      // zdolność z kosztem {E} i nie rozjeżdża się z walidacją (L48).
      if ((ability.cost?.energy ?? 0) > (state.players.find((p) => p.id === playerId)?.energy ?? 0)) continue;
      // Batch 75 (Kozilek's Translator): STAŁY koszt życia w aktywacji
      // („Pay 1 life: Add {C}") — oferta milczy, gdy życia brakuje (L48:
      // oferta = walidacja, ta sama bramka co w walidacji niżej).
      if ((ability.cost?.life ?? 0) > (state.players.find((p) => p.id === playerId)?.life ?? 0)) continue;
      if (ability.timing === 'sorcery' && !sorcerySpeed) continue;
      // Ninjutsu działa wyłącznie z ręki — na polu bitwy nie ma czego aktywować.
      if (ability.keyword === 'ninjutsu') continue;
      // M170/C: transform już czeka na stosie — druga aktywacja to
      // transform→re-transform i podwójna płatność bez efektu.
      {
        const effs = Array.isArray(ability.effect) ? ability.effect : [ability.effect];
        if (effs.length === 1 && effs[0]?.type === 'transform' && transformActivationPending(state, id)) continue;
      }
      // Cycling również działa wyłącznie z ręki (CR 702.29a) — na polu bitwy
      // ta zdolność jest martwa; oferowanie jej kończy się odrzuceniem legalnej
      // z pozoru komendy (execute krzyczy „Cycling aktywuje się z ręki").
      if (ability.cycling) continue;
      // Channel (CR 207.2c, Greater Tanuki) — jak cycling: zdolność karty
      // w RĘCE; na polu bitwy jest martwa. Bez tego bota oferowano channel z
      // pola bitwy i execute odrzucał „Channel aktywuje się z ręki" (regresja
      // benchmarku B0 po dodaniu Greater Tanuki do talii green).
      if (ability.channel) continue;
      // M166/B fix (regresja benchmarku CI): Reinforce (CR 702.77a, Mosquito
      // Guard) — jak channel/cycling: zdolność karty w RĘCE; na polu bitwy
      // jest martwa. Bez pominięcia bot dostawał ofertę z pola bitwy i
      // execute odrzucał „Reinforce aktywuje się z ręki" (crash sesji).
      if (ability.reinforce) continue;
      // Batch 51: Bloodrush — jak cycling/channel/reinforce: zdolność karty
      // w RĘCE. Na polu bitwy jest martwa; oferowanie jej stąd kończyło się
      // odrzuceniem własnej komendy („Bloodrush aktywuje się z ręki").
      if (ability.bloodrush) continue;
      // Megamorph (obrócenie twarzą do góry) działa tylko, póki permanent
      // leży twarzą w dół; po obrocie zdolność wygasa.
      if ((ability.keyword === 'megamorph' || ability.keyword === 'morph' || ability.keyword === 'disguise') && !object.faceDown) continue;
      // Craft (CR 702.167 — Lodestone Needle // Guidestone Compass): wymaga
      // drugiej strony (transformTo). Kopia bez drugiej strony (enterAsCopy
      // skopiował zdolność craft, ale transformTo jest warunkowe) nie ma czego
      // przywrócić — nie oferujemy (no-op zamiast crasha, jak efekty.js).
      if (ability.keyword === 'craft' && !object.transformTo) continue;
      // Craft wymaga innego artefaktu do wygnania (z battlefield lub graveyard).
      if (ability.keyword === 'craft') {
        const hasOtherArtifact = state.zones.battlefield.some((bfId) => {
          const bf = state.objects.get(bfId);
          return bf && bf.id !== id && bf.controllerId === playerId
            && (bf.kind === 'artifact' || (bf.types ?? []).includes('Artifact'));
        }) || state.zones.graveyard.some((gId) => {
          const g = state.objects.get(gId);
          return g && g.controllerId === playerId
            && (g.kind === 'artifact' || (g.types ?? []).includes('Artifact'));
        });
        if (!hasOtherArtifact) continue;
      }
      // Equip (CR 702.6b): „Equip only as a sorcery" jest CZĘŚCIĄ definicji
      // słowa kluczowego — koszt equip aktywuje się wyłącznie w oknie sorcery
      // (swoja faza main aktywnego gracza, pusty stos). M101/B1: audyt PR #41
      // (B7.2) pomylił 702.6a (opis „attach to target creature you control")
      // z 702.6b i zrobił z equipu zdolność instant speed — mimo że WSZYSTKIE
      // sprzęty katalogu mają w Oracle text „Equip only as a sorcery".
      // Koszt pochodzi z deskryptora equipment — jednego źródła napędzającego
      // buff nosiciela.
      if (ability.keyword === 'equip') {
        if (!object.equipment) continue;
        if (!sorcerySpeed) continue;
        // Batch 48 (Steelclaw Lance, ELD): karta moze miec DWA koszty equip —
        // „Equip Knight {1}" i „Equip {3}". Koszt zalezy wiec od CELU, a nie
        // od samego sprzetu: tanszy wariant obowiazuje tylko dla wskazanego
        // podtypu (CR 702.6e). Najtanszy mozliwy koszt decyduje o tym, czy
        // w ogole warto enumerowac cele.
        const cheapestEquip = Math.min(
          object.equipment.equip ?? 0,
          object.equipment.equipFor?.equip ?? Infinity,
        );
        if (cheapestEquip > mana) continue;
        // Equip wybiera cel w CR 702.6a — użyj wspólnej listy legalnych
        // celów, by uwzględnić hexproof/shroud i ochronę przed kolorem
        // źródła. Własna pętla poniżej nadal filtruje kontrolę/no-op i koszt.
        const legalEquipTargets = new Set(legalTargetCandidates(
          state, playerId, { type: 'creature_you_control' }, object,
        ));
        for (const targetId of state.zones.battlefield) {
          const target = state.objects.get(targetId);
          // CR 702.6a: equipment nie może wyposażyć SAMEGO SIEBIE — oferta
          // i walidacja muszą być spójne (animowany artefakt-sprzęt bywa
          // stworzeniem, więc sam mógłby trafić do kandydatów).
          // M102/U9 (Żywy Tester, azorius vs black): pomijamy też OBECNEGO
          // nosiciela. „Attach to target creature you control" wykonane na
          // stworze, do którego sprzęt już jest przypięty, jest legalne, ale
          // to czysty no-op — gracz płaci koszt equip i nic nie zmienia
          // (tester kliknął to dwa razy z rzędu, tracąc manę i całą turę).
          // Przepięcie na INNEGO stwora pozostaje pełnoprawną ofertą.
          // Batch 48: koszt equipu dla TEGO celu (tanszy wariant po podtypie).
          const equipForActive = Boolean(object.equipment.equipFor
            && hasCreatureType(target, object.equipment.equipFor.subtype, state));
          const equipForTarget = equipForActive
            ? object.equipment.equipFor.equip
            : (object.equipment.equip ?? 0);
          // M257 r3 (Greatsword of Tyr, „Equip {W}"): pipy kolorów z WARIANTU
          // kosztu obowiązującego dla tego celu (dotąd pre-loop odczytywał
          // tylko pipy wariantu bazowego — L48: oferta = walidacja).
          const targetColors = equipForActive
            ? (object.equipment.equipFor.colors ?? [])
            : (object.equipment.colors ?? []);
          if (target?.zone === 'battlefield' && target.kind === 'creature'
            && target.controllerId === playerId && target.id !== id
            && legalEquipTargets.has(targetId)
            && equipForTarget <= mana
            && object.attachedTo !== target.id
            && canPayColoredCost(state, playerId, colorRequirementsOf({ colors: targetColors }))) {
            out.push({ objectId: id, abilityIndex: index, ability, targets: [targetId] });
          }
        }
        continue;
      }
      // CR 602.1a: gospodarz to KOSZT (nie cel); oferta i obie walidacje
      // używają tego samego predykatu — nie oferuj niewykonalnej aktywacji.
      if (ability.cost?.sacrificeEnchantedHost && !sacrificableEnchantedHost(state, playerId, object)) continue;
      if (ability.cost?.tap && object.tapped) continue;
      // Choroba przywołania (CR 302.6): stwór bez haste nie aktywuje {T}
      // w turze wejścia — oferta i walidacja spójne.
      if (tapBlockedBySummoningSickness(state, object, ability)) continue;
      // Dodatkowy koszt „Tap an untapped creature you control" (Holdout
      // Settlement): zdolność dostępna tylko, gdy gracz ma nietapniętego
      // stwora do tapnięcia (nie może to być samo źródło-land).
      if (ability.cost?.tapCreature) {
        const candidates = state.zones.battlefield.filter((objectId) => {
          const candidate = state.objects.get(objectId);
          return candidate?.controllerId === playerId && candidate.kind === 'creature' && !candidate.tapped
            && (!ability.cost?.tap || candidate.id !== id);
        });
        if (candidates.length === 0) continue;
        if ((ability.cost?.mana ?? 0) > mana) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        for (const tapId of candidates) {
          out.push({ objectId: id, abilityIndex: index, ability, tapCreatureId: tapId });
        }
        continue;
      }
      // Batch 44 (Heap Gate): koszt „Tap an untapped Gate you control" —
      // INNY nietapnięty permanent z podtypem z deskryptora (samo źródło
      // jest już tapowane przez {T}, więc nie może pokryć tego kosztu).
      if (ability.cost?.tapUntappedSubtype) {
        const sub = ability.cost.tapUntappedSubtype;
        const candidates = state.zones.battlefield.filter((objectId) => {
          const candidate = state.objects.get(objectId);
          return candidate?.controllerId === playerId && candidate.id !== id
            && !candidate.tapped && (candidate.subtypes ?? []).includes(sub);
        });
        if (candidates.length === 0) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        for (const tapId of candidates) {
          // Klasa Z1/M180: źródło ({T} w koszcie) ANI kandydat tapowany
          // kosztem nie zapłacą many — oferta liczy manę BEZ obu
          // (płatność tapuje je przed spendMana).
          const manaWithout = producibleMana(state, playerId, ability.cost?.tap ? [id, tapId] : [tapId], manaPurpose, colorRequirementsOf(ability.cost));
          if ((ability.cost?.mana ?? 0) > manaWithout) continue;
          out.push({ objectId: id, abilityIndex: index, ability, tapPermanentCostId: tapId });
        }
        continue;
      }
      if (ability.cost?.sacrificeCreature) {
        if (effectiveAbilityManaCost(state, playerId, ability, object) > mana) continue;
        if (ability.cost.tap && (object.tapped || tapBlockedBySummoningSickness(state, object, ability))) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        for (const wariant of sacrificeCreatureVariants(state, playerId, object, ability, id, index)) out.push(wariant);
        continue;
      }
      // Batch 44 (Angel's Herald): koszt „Sacrifice a green creature, a white
      // creature, and a blue creature" — trzy RÓŻNE stwory, każdy koloru ze
      // swojej pozycji deskryptora (stwór wielokolorowy pokrywa jedną).
      if (ability.cost?.sacrificeCreaturesByColors) {
        const colorsNeeded = ability.cost.sacrificeCreaturesByColors;
        const perColor = colorsNeeded.map((color) => state.zones.battlefield.filter((objectId) => {
          const candidate = state.objects.get(objectId);
          return candidate?.controllerId === playerId && candidate.kind === 'creature'
            && (candidate.colors ?? []).includes(color);
        }));
        if ((ability.cost?.mana ?? 0) > mana) continue;
        if (ability.cost?.tap && object.tapped) continue;
        if (ability.cost?.tap && tapBlockedBySummoningSickness(state, object, ability)) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        // Decyzja właściciela 2026-12-04 (zastępuje M203/2 i „zgłoszenie F:
        // bez odcinania kombinacji”): JEDNO ziarno zamiast listy trójek.
        // Deskryptor ma kształt `targetChoice` (pozycja = kolor, jedno słowo
        // — trzy RÓŻNE stwory), kontroler buduje wybór per pozycja, a
        // walidacja aktywacji sprawdza tylko wysłaną listę. Ziarno = pierwsza
        // legalna trójka przeglądu w głąb (sprawdzenie istnienia); źródło
        // zdolności na końcu każdej puli — gracz rzadko chce oddawać
        // permanent, którego zdolność aktywuje (dawna kara M203/2).
        const pools = perColor.map((pool) => [...pool.filter((cid) => cid !== id), ...pool.filter((cid) => cid === id)]);
        const pick = (slot, chosen) => {
          if (slot === pools.length) return chosen;
          for (const cid of pools[slot]) {
            if (chosen.includes(cid)) continue;
            const found = pick(slot + 1, [...chosen, cid]);
            if (found) return found;
          }
          return null;
        };
        const seedIds = pick(0, []);
        if (seedIds) {
          out.push({ objectId: id, abilityIndex: index, ability, sacrificeCreatureIds: seedIds,
            sacrificeChoice: { slots: pools, words: pools.map(() => 0), colors: [...colorsNeeded] } });
        }
        continue;
      }
      // Koszt „Tap ANOTHER creature you control" (Station, Wedgelight
      // Rammer): jak wyżej, ale tapowany stwór NIE może być źródłem —
      // odróżnia go „another\" w tekście karty (CR 601.2h).
      if (ability.cost?.tapOtherCreature) {
        const candidates = state.zones.battlefield.filter((objectId) => {
          const candidate = state.objects.get(objectId);
          return candidate?.controllerId === playerId && candidate.id !== id
            && candidate.kind === 'creature' && !candidate.tapped;
        });
        if (candidates.length === 0) continue;
        if ((ability.cost?.mana ?? 0) > mana) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        for (const tapId of candidates) {
          out.push({ objectId: id, abilityIndex: index, ability, tapOtherCreatureId: tapId });
        }
        continue;
      }
      // Koszt „Sacrifice a land" (Seismic Monstrosaur): zdolność dostępna,
      // gdy gracz ma własnego landa do poświęcenia; oferujemy każdy land
      // (także land creature — typ Land) osobno (sacrificeLandId).
      if (ability.cost?.sacrificeLand) {
        const lands = state.zones.battlefield.filter((objectId) => {
          const candidate = state.objects.get(objectId);
          return candidate?.controllerId === playerId
            && (candidate.kind === 'land' || (candidate.types ?? []).includes('Land'));
        });
        if (lands.length === 0) continue;
        if ((ability.cost?.mana ?? 0) > mana) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        for (const landId of lands) {
          out.push({ objectId: id, abilityIndex: index, ability, sacrificeLandId: landId });
        }
        continue;
      }
      // Crew (CR 702.122a, Irontread Crusher): „Tap any number of OTHER
      // untapped creatures you control with total power N or greater" —
      // „other" wyklucza źródło (filtr `id !== id`); efekt animuje źródło.
      // JEDNA oferta z domyślnym podzbiorem (A2/A3) — człowiek zmienia
      // wybór w kreatorze załogi, silnik waliduje każdy podzbiór przy
      // aktywacji (jak discard, nie enumeracja jak Fireball).
      if (ability.cost?.crewPower) {
        const crewables = state.zones.battlefield.filter((objectId) => {
          const candidate = state.objects.get(objectId);
          return candidate && candidate.id !== id && candidate.controllerId === playerId
            && candidate.kind === 'creature' && !candidate.tapped;
        });
        const subset = defaultCrewSubset(state, crewables, ability.cost.crewPower, crewVehiclePowerOf(state, id));
        if (subset) out.push({ objectId: id, abilityIndex: index, ability, crewCreatureIds: subset });
        continue;
      }
      // Saddle (CR 702.171a): jak crew, ale tylko jako sorcery; efekt set_saddled.
      if (ability.cost?.saddlePower) {
        const saddlers = state.zones.battlefield.filter((objectId) => {
          const candidate = state.objects.get(objectId);
          return candidate && candidate.id !== id && candidate.controllerId === playerId
            && candidate.kind === 'creature' && !candidate.tapped;
        });
        const subset = defaultCrewSubset(state, saddlers, ability.cost.saddlePower, crewVehiclePowerOf(state, id));
        if (subset) out.push({ objectId: id, abilityIndex: index, ability, crewCreatureIds: subset });
        continue;
      }
      // Dodatkowy koszt „Discard a card" (Goblin Picker): wymaga karty w ręce.
      // Batch 71 (Vampire Hounds): przy kwalifikatorze („a creature card")
      // wymaga karty SPEŁNIAJĄCEJ kwalifikator — inaczej kosztu nie da się
      // zapłacić (CR 118.3) i oferty nie ma.
      if (ability.cost?.discardCard) {
        if (discardCostCandidates(state, playerId, ability.cost).length === 0) continue;
      }
      // Dodatkowy koszt „Discard N cards" (Plague Reaver: „Discard two
      // cards"): wymaga co najmniej N kart w ręce.
      if (ability.cost?.discardCards) {
        const handCount = state.zones.hand.filter((handId) => state.objects.get(handId)?.controllerId === playerId).length;
        if (handCount < ability.cost.discardCards) continue;
      }
      // Dodatkowy koszt „Remove a counter" (Trigon of Corruption): źródło musi
      // mieć odpowiedni licznik (np. charge).
      if (ability.cost?.removeCounter) {
        const rc = ability.cost.removeCounter;
        if ((object.counters?.[rc.name] ?? 0) < (rc.amount ?? 1)) continue;
      }
      const targetSpec = ability.targets ?? [];
      if (targetSpec.length === 1 && targetSpec[0].type === 'land_you_control') {
        // Cel „land you control": wszystkie własne landy (także land creatures).
        if ((ability.cost?.mana ?? 0) > mana) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        for (const targetId of state.zones.battlefield) {
          const target = state.objects.get(targetId);
          const isLand = target && (target.kind === 'land' || (target.types ?? []).includes('Land'));
          // M104: wariant bez skutku (np. odkręcenie nietapniętego lądu) —
          // ta sama bramka co w pozostałych gałęziach enumeracji celów.
          if (isLand && target.controllerId === playerId
            && !abilityEffectIsNoOp(state, object, ability, target)) {
            out.push({ objectId: id, abilityIndex: index, ability, targets: [targetId] });
          }
        }
        continue;
      }
      // M115 (Krumar Initiate): „{X}{B}, {T}, Pay X life: endures X" — zdolność
      // BEZ celów, ale z wyborem X. Musi wyprzedzić gałąź „bez celów", inaczej
      // oferta ma jeden wariant bez xValue (i endure 0 = brak skutku). X
      // ogranicza dostępna mana po odjęciu stałej części kosztu ORAZ ŻYCIE
      // (CR 118.4: nie zapłacisz więcej życia, niż masz).
      // M177/E (Merchant's Dockhand): „{3}{U}, {T}, Tap X untapped artifacts
      // you control” — X = liczba INNYCH nietapniętych artefaktów wskazanych
      // w komendzie; warianty X=0..N (pierwsze N w porządku pola bitwy —
      // egzemplarze kosztu są z perspektywy zdolności równoważne).
      // Uwaga C1 właściciela (2026-09-19): X=0 MUSI być w ofercie — „X może
      // być 0” (CR 107.3), aktywacja jałowa, ale legalna; wcześniej oferta
      // startowała od X=1 i Dockhand bez artefaktów nie oferował NIC.
      // Człowiek nie wybiera z wariantów — dostaje kreator ze stepperem X
      // (E4); warianty to kształt dla bota i testera (L135).
      if (targetSpec.length === 0 && ability.cost?.tapXArtifacts) {
        if ((ability.cost?.mana ?? 0) > mana) continue;
        if (ability.cost?.tap && object.tapped) continue;
        if (ability.cost?.tap && tapBlockedBySummoningSickness(state, object, ability)) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        const artifactPool = otherUntappedArtifactIds(state, playerId, id);
        for (let x = 0; x <= artifactPool.length; x += 1) {
          out.push({ objectId: id, abilityIndex: index, ability, xValue: x, tapArtifactIds: artifactPool.slice(0, x) });
        }
        continue;
      }
      // Bladewheel Chariot (Batch 73, audyt PR #185 F-6): „Tap two other
      // untapped artifacts you control: This Vehicle becomes an artifact
      // creature until end of turn." — STAŁA liczba artefaktów w koszcie, nie X
      // (jak Merchant's Dockhand wyżej). Wzór crew (A2/A3): JEDNA oferta
      // z domyślnym podzbiorem — człowiek zmienia wybór w kreatorze, silnik
      // re-waliduje każdy podzbiór przy aktywacji (L48), bez enumeracji
      // kombinacji (kardynalna zasada właściciela). Mniej niż N innych
      // nietapniętych artefaktów = koszt niezapłacalny (CR 118.3) → brak oferty.
      if (targetSpec.length === 0 && ability.cost?.tapOtherArtifacts != null) {
        const needed = ability.cost.tapOtherArtifacts;
        if ((ability.cost?.mana ?? 0) > mana) continue;
        if (ability.cost?.tap && object.tapped) continue;
        if (ability.cost?.tap && tapBlockedBySummoningSickness(state, object, ability)) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        const pool = otherUntappedArtifactIds(state, playerId, id);
        if (pool.length < needed) continue;
        out.push({ objectId: id, abilityIndex: index, ability, tapArtifactIds: pool.slice(0, needed) });
        continue;
      }
      if (targetSpec.length === 0 && ability.cost?.manaX && ability.cost?.payLifeX) {
        const fixed = ability.cost.mana ?? 0;
        const life = state.players.find((entry) => entry.id === playerId)?.life ?? 0;
        const maxX = Math.min(Math.max(0, mana - fixed), Math.max(0, life - (ability.cost.life ?? 0)), 20);
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        for (let x = 1; x <= maxX; x += 1) {
          out.push({ objectId: id, abilityIndex: index, ability, xValue: x });
        }
        continue;
      }
      if (targetSpec.length === 0) {
        // M103/A2 + M104: aktywacja, po której stan jest identyczny („zdobądź
        // keyword", który źródło już ma; „odkręć" nietapnięte źródło), nic nie
        // zmienia — oferta no-opu jest chowana (jak U9).
        if (abilityEffectIsNoOp(state, object, ability, object)) continue;
        const effManaNoTarget = effectiveAbilityManaCost(state, playerId, ability, object);
        if (effManaNoTarget > mana) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
        out.push({ objectId: id, abilityIndex: index, ability });
        continue;
      }
      // {X} z warunkiem „target creature with power X or less" (Entrancing
      // Lyre — Temat 10): X wybiera GRACZ. Oferujemy każdy X od 1 do
      // dostępnej many (cap 20), a dla każdego X — wszystkie stwory o mocy
      // ≤ X. Wcześniej X było sztywno równe mocy celu (najtańsze legalne).
      if (ability.cost?.manaX && ability.cost?.maxPowerX) {
        // X ograniczony dostępną maną (mana = manaForActivation — z kosztem
        // {T} źródła-landa odjętym). Z zerową maną brak ofert.
        const maxX = Math.min(mana, 20);
        // Kandydaci ze WSPÓLNEGO źródła (L41/L48/M82): ta gałąź enumerowała
        // `state.zones.battlefield` sama, więc nie widziała hexproofu ani
        // ochrony przed jakością i oferowała cel, który `validateTargets`
        // odrzuca — bot dostawał nielegalną komendę (znalezisko benchmarku B7:
        // Entrancing Lyre vs token Merfolk z hexproof, seed 2030).
        const candidates = legalTargetCandidates(state, playerId, targetSpec[0], object);
        for (let x = 1; x <= maxX; x += 1) {
          for (const targetId of candidates) {
            const target = state.objects.get(targetId);
            if (!target || target.zone !== 'battlefield' || target.kind !== 'creature') continue;
            const power = effectivePower(target, state) ?? 0;
            if (power > x) continue;
            if (abilityEffectIsNoOp(state, object, ability, target)) continue; // M104
            out.push({ objectId: id, abilityIndex: index, ability, targets: [targetId], xValue: x });
          }
        }
        continue;
      }
      // Zdolność z celami: enumerujemy legalne cele. Dla kosztu {X} X to
      // minimalna wartość pozwalająca na dany cel (np. moc stwora u Liry).
      const graveTarget = targetSpec.length === 1 && ['card_in_graveyard', 'creature_card_in_graveyard'].includes(targetSpec[0].type);
      const ownCreatureTarget = targetSpec.length === 1 && targetSpec[0].type === 'creature_you_control';
      // Cel „target opponent" (Plague Reaver — ping-pong pod kontrolę):
      // kandydatem jest każdy gracz poza kontrolerem źródła; „target player"
      // (Cellar Door — „Target player mills 1") obejmuje OBU graczy. Bez tego
      // zdolność z celem-graczem nigdy nie była oferowana (soft-gap: batch22
      // aktywował Cellar Door tylko bezpośrednimi komendami w testach).
      const opponentTarget = targetSpec.length === 1 && targetSpec[0].type === 'opponent';
      const anyPlayerTarget = targetSpec.length === 1 && targetSpec[0].type === 'player';
      // Dla celów pole bitwywych (creature, artifact, artifact_or_creature, ...)
      // używamy wspólnej legalTargetCandidates — inaczej enumeracja oferuje
      // TYLKO stwory i bot dostaje cel, który validateTargets odrzuca (M82:
      // Cogwork Assembler — cel 'artifact' oferował zwykłe stwory).
      const candidates = opponentTarget
        ? state.players.filter((entry) => entry.id !== playerId).map((entry) => entry.id)
        // M203/2: cel-gracz idzie przez WSPÓLNE `legalTargetCandidates` — ta
        // gałąź miała własną enumerację `state.players`, więc deskryptor
        // `prefer: 'opponent'` (Dementia Bat) był w niej MARTWY (L21), a
        // poprawna kolejność brała się z odwrócenia `unshift` w playerView.
        // Po zmianie konwencji na „prezentacja = enumeracja" (M203/2) brak
        // preferencji wyszedł na wierzch: pierwszą ofertą było „odrzuć 2
        // WŁASNE karty". Jedno źródło reguły zamiast dwóch kopii (L41).
        : anyPlayerTarget
        ? legalTargetCandidates(state, playerId, targetSpec[0], object)
        : graveTarget
        ? state.zones.graveyard.filter((objectId) => {
          const target = state.objects.get(objectId);
          if (!target || target.controllerId !== playerId) return false;
          return targetSpec[0].type === 'card_in_graveyard' || target.kind === 'creature';
        })
        : legalTargetCandidates(state, playerId, targetSpec[0], object)
          .filter((targetId) => {
            if (state.players.some((p) => p.id === targetId)) return true;
            const target = state.objects.get(targetId);
            if (!target) return false;
            if (ownCreatureTarget && target.controllerId !== playerId) return false;
            return true;
          });
      if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), colorExcludeId, manaPurposeForAbility(ability))) continue;
      for (const targetId of candidates) {
        const target = state.objects.get(targetId);
        // M103/A2 + M104: wariant, po którym cel zostaje w tym samym stanie
        // (keywordy, które już ma — Stirring Bard; odkręcenie odkręconego lądu
        // — Rustvine Cultivator; ewazja, którą cel już ma — Coralhelm Guide),
        // nic nie zmienia — chowany jak no-op equip (U9).
        if (abilityEffectIsNoOp(state, object, ability, target)) continue;
        // M155 (audyt żywym testerem, Sterling Keykeeper): zdolność z kosztem
        // {T} już TAPUJE źródło (object). Oferta, która celuje w SAME ŹRÓDŁO
        // efektem tap_permanent („{2},{T}: tap target creature" na sobie),
        // jest czystym no-opem — źródło jest już tapnięte przez koszt, więc
        // efekt nic nie zmienia. Chowany (gracz zachowuje legalność wg CR 602,
        // ale UI nie sugeruje bezsensownego tapnięcia własnego źródła).
        if (ability.cost?.tap && target?.id === object?.id
          && (Array.isArray(ability.effect) ? ability.effect : [ability.effect])
            .some((e) => e?.type === 'tap_permanent')) continue;
        const xValue = ability.cost?.manaX && target ? (effectivePower(target, state) ?? 0) : undefined;
        const cost = xValue !== undefined ? xValue : (ability.cost?.mana ?? 0);
        if (cost > mana) continue;
        out.push({ objectId: id, abilityIndex: index, ability, targets: [targetId], xValue });
      }
    }
  }
  // Equipment ze zdolnościami NADANYMI nosicielowi (Blazing Torch: „Equipped
  // creature has '{T}, Sacrifice Blazing Torch: Blazing Torch deals 2 damage
  // to any target.'") — zdolność aktywuje kontroler sprzętu, gdy sprzęt jest
  // przypięty do jego stwora. {T} tapuje NOSICIELA (CR 302.6 — choroba
  // przywołania dotyczy stwora), a poświęcenie obejmuje sam sprzęt
  // (cost.sacrificeSelf — poniżej).
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (object?.controllerId !== playerId || !object.equipment?.grantedAbilities) continue;
    if (!object.attachedTo) continue;
    const host = state.objects.get(object.attachedTo);
    if (!host || host.zone !== 'battlefield' || host.controllerId !== playerId
      || (host.kind !== 'creature' && !(host.types ?? []).includes('Creature'))) continue;
    if (host.tapped) continue; // {T} w koszcie — nosiciel musi być odkręcony
    if (tapBlockedBySummoningSickness(state, host, { cost: { tap: true } })) continue;
    for (let index = 0; index < object.equipment.grantedAbilities.length; index += 1) {
      const ability = object.equipment.grantedAbilities[index];
      if (ability?.type !== ABILITY_TYPE.activated) continue;
      if (ability.timing === 'sorcery' && !sorcerySpeed) continue;
      if ((ability.cost?.mana ?? 0) > producibleMana(state, playerId, null, {}, colorRequirementsOf(ability.cost))) continue;
      if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), null, manaPurposeForAbility(ability))) continue;
      const targetSpec = ability.targets ?? [];
      if (targetSpec.length === 0) {
        out.push({ objectId: id, abilityIndex: index, ability, grantedFromEquipment: true });
        continue;
      }
      if (targetSpec.length === 1 && targetSpec[0].type === 'any_target') {
        // „any target": gracze + stwory/planeswalkerzy — przez WSPÓLNE źródło
        // kandydatów (L41/L48/M82). Ta gałąź enumerowała pole bitwy sama, więc
        // oferowała m.in. cudzego stwora z hexproof, którego `validateTargets`
        // odrzucała (znalezisko benchmarku B7: Blazing Torch; ta sama klasa co
        // gałąź „target creature with power X or less").
        const candidates = legalTargetCandidates(state, playerId, targetSpec[0], object);
        for (const targetId of candidates) {
          out.push({ objectId: id, abilityIndex: index, ability, grantedFromEquipment: true, targets: [targetId] });
        }
        continue;
      }
      const candidates = legalTargetCandidates(state, playerId, targetSpec[0], object);
      for (const targetId of candidates) {
        out.push({ objectId: id, abilityIndex: index, ability, grantedFromEquipment: true, targets: [targetId] });
      }
    }
  }
  // Generyczne zdolności aktywowane Z RĘKI (CR 113.6m). W odróżnieniu od
  // cycling/channel/reinforce/bloodrush nie mają osobnego przebiegu: wybierają
  // cele, płacą zwykły koszt i trafiają na wspólny stos zdolności. Pole
  // `fromHand` jest częścią deskryptora, więc rdzeń nie rozpoznaje nazw kart.
  for (const id of state.zones.hand) {
    const object = state.objects.get(id);
    if (object?.controllerId !== playerId) continue;
    const activatable = activatableAbilities(state, object);
    for (let index = 0; index < activatable.length; index += 1) {
      const ability = activatable[index];
      if (ability?.type !== ABILITY_TYPE.activated || !ability.fromHand) continue;
      if (ability.timing === 'sorcery' && !sorcerySpeed) continue;
      if (abilityConditionFailure(state, playerId, ability, object) !== null) continue;
      const mana = manaForActivation(state, playerId, object, ability);
      if (effectiveAbilityManaCost(state, playerId, ability, object) > mana) continue;
      if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), null, manaPurposeForAbility(ability))) continue;
      const targetSpec = ability.targets ?? [];
      if (targetSpec.length === 0) {
        out.push({ objectId: id, abilityIndex: index, ability });
        continue;
      }
      // Decyzja właściciela 2026-12-04: bez krotek celów. Jeden cel — element
      // puli (jak zdolności z pola bitwy); kilka pozycji — jedno ziarno
      // z deskryptorem (`targetSeedFields`), kontroler buduje jeden wybór.
      if (targetSpec.length === 1) {
        for (const targetId of legalTargetCandidates(state, playerId, targetSpec[0], object)) {
          out.push({ objectId: id, abilityIndex: index, ability, targets: [targetId] });
        }
        continue;
      }
      for (const seed of targetSeedFields(state, playerId, targetSpec, object)) {
        out.push({ objectId: id, abilityIndex: index, ability, ...seed });
      }
    }
  }
  // Cycling (CR 702.29) — zdolność aktywowana karty w RĘCE z szybkością
  // instanta (dostępna z priorytetem, niezależnie od fazy). Koszt: mana;
  // odrzucenie karty jest częścią kosztu rozpatrywaną przy aktywacji.
  for (const id of state.zones.hand) {
    const object = state.objects.get(id);
    if (object?.controllerId !== playerId) continue;
    for (let index = 0; index < (object.abilities ?? []).length; index += 1) {
      const ability = object.abilities[index];
      if (ability?.type !== ABILITY_TYPE.activated || !ability.cycling) continue;
      if ((ability.cost?.mana ?? 0) > producibleMana(state, playerId, null, {}, colorRequirementsOf(ability.cost))) continue;
      if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), null, manaPurposeForAbility(ability))) continue;
      out.push({ objectId: id, abilityIndex: index, ability });
    }
  }
  // Channel (CR 207.2c, Greater Tanuki) — jak cycling: zdolność karty w RĘCE,
  // koszt many + discard, efekt search. Rozpatrywane tak samo (priorytet instant).
  for (const id of state.zones.hand) {
    const object = state.objects.get(id);
    if (object?.controllerId !== playerId) continue;
    for (let index = 0; index < (object.abilities ?? []).length; index += 1) {
      const ability = object.abilities[index];
      if (ability?.type !== ABILITY_TYPE.activated || !ability.channel) continue;
      const effManaChannel = effectiveAbilityManaCost(state, playerId, ability, object);
      if (effManaChannel > producibleMana(state, playerId, null, {}, colorRequirementsOf(ability.cost))) continue;
      if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), null, manaPurposeForAbility(ability))) continue;
      out.push({ objectId: id, abilityIndex: index, ability });
    }
  }
  // Reinforce (CR 702.77a, Mosquito Guard) — zdolność karty w RĘCE,
  // dowolny moment z priorytetem (jak cycling); koszt mana + DISCARD;
  // efekt celuje w stwora (enumeracja celów jak forecast, L48).
  for (const id of state.zones.hand) {
    const object = state.objects.get(id);
    if (object?.controllerId !== playerId) continue;
    for (let index = 0; index < (object.abilities ?? []).length; index += 1) {
      const ability = object.abilities[index];
      if (ability?.type !== ABILITY_TYPE.activated || !ability.reinforce) continue;
      const effManaReinforce = effectiveAbilityManaCost(state, playerId, ability, object);
      if (effManaReinforce > producibleMana(state, playerId, null, {}, colorRequirementsOf(ability.cost))) continue;
      if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), null, manaPurposeForAbility(ability))) continue;
      const targetSpec = ability.targets ?? [];
      if (targetSpec.length === 0) {
        out.push({ objectId: id, abilityIndex: index, ability });
        continue;
      }
      const candidates = legalTargetCandidates(state, playerId, targetSpec[0], object);
      for (const targetId of candidates) {
        out.push({ objectId: id, abilityIndex: index, ability, targets: [targetId] });
      }
    }
  }
  // Batch 51: Bloodrush (CR 207.2c, Skinbrand Goblin) — zdolność karty w RĘCE,
  // szybkość instanta (jak cycling/reinforce); koszt mana + ODRZUCENIE karty.
  // Cel jest obowiązkowy i zawężony do atakujących stworów (CR 508.1k), więc
  // poza walką zdolność nie ma legalnego celu i nie jest oferowana.
  for (const id of state.zones.hand) {
    const object = state.objects.get(id);
    if (object?.controllerId !== playerId) continue;
    for (let index = 0; index < (object.abilities ?? []).length; index += 1) {
      const ability = object.abilities[index];
      if (ability?.type !== ABILITY_TYPE.activated || !ability.bloodrush) continue;
      const effManaBloodrush = effectiveAbilityManaCost(state, playerId, ability, object);
      if (effManaBloodrush > producibleMana(state, playerId, null, {}, colorRequirementsOf(ability.cost))) continue;
      if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), null, manaPurposeForAbility(ability))) continue;
      const targetSpec = ability.targets ?? [];
      if (targetSpec.length === 0) continue; // bloodrush bez celu to błąd danych
      const candidates = legalTargetCandidates(state, playerId, targetSpec[0], object);
      for (const targetId of candidates) {
        out.push({ objectId: id, abilityIndex: index, ability, targets: [targetId] });
      }
    }
  }
  // Forecast (CR 702.57, Piercing Rays) — zdolność z RĘKI, tylko w swoim
  // upkeepie, raz na turę. Karta zostaje w ręce (koszt to UJAWNIENIE).
  if (state.turn?.step === 'upkeep' && state.turn.activePlayerId === playerId) {
    for (const id of state.zones.hand) {
      const object = state.objects.get(id);
      if (object?.controllerId !== playerId) continue;
      for (let index = 0; index < (object.abilities ?? []).length; index += 1) {
        const ability = object.abilities[index];
        if (ability?.type !== ABILITY_TYPE.activated || !ability.forecast) continue;
        // „Only once each turn" — jak oncePerTurn (Snarling Wolf).
        if (state.abilityActivatedThisTurn?.[`${id}:${index}`]) continue;
        const mana = effectiveAbilityManaCost(state, playerId, ability, object);
        if (mana > producibleMana(state, playerId, null, {}, colorRequirementsOf(ability.cost))) continue;
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), null, manaPurposeForAbility(ability))) continue;
        const targetSpec = ability.targets ?? [];
        if (targetSpec.length === 0) {
          out.push({ objectId: id, abilityIndex: index, ability });
          continue;
        }
        const candidates = legalTargetCandidates(state, playerId, targetSpec[0], object);
        for (const targetId of candidates) {
          out.push({ objectId: id, abilityIndex: index, ability, targets: [targetId] });
        }
      }
    }
  }
  // Aktywowane z GROBU (Goldmeadow Nomad: "{W}, Exile this card from your
  // graveyard: Create a 1/1 Kithkin token. Activate only as a sorcery.").
  for (const id of state.zones.graveyard) {
    const object = state.objects.get(id);
    if (object?.controllerId !== playerId) continue;
    for (let index = 0; index < (object.abilities ?? []).length; index += 1) {
      const ability = object.abilities[index];
      if (ability?.type !== ABILITY_TYPE.activated || !ability.fromGraveyard) continue;
      if (ability.timing === 'sorcery' && !sorcerySpeed) continue;
      if (abilityConditionFailure(state, playerId, ability, object) !== null) continue;
      if ((ability.cost?.mana ?? 0) > producibleMana(state, playerId, null, {}, colorRequirementsOf(ability.cost))) continue;
      if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), null, manaPurposeForAbility(ability))) continue;
      // PMSSB-90/F-90-1: koszt niosący WYBÓR musi jechać w komendzie, inaczej oferta nie
      // przechodzi walidacji (Necrosavant: „{3}{B}{B}, Sacrifice a creature"). Ta sama
      // enumeracja co w gałęzi polowej (L41) — brak kandydatów daje brak oferty.
      if (ability.cost?.sacrificeCreature) {
        for (const wariant of sacrificeCreatureVariants(state, playerId, object, ability, id, index)) out.push(wariant);
        continue;
      }
      out.push({ objectId: id, abilityIndex: index, ability });
    }
  }
  // M360/B5 (BOK FAQ, mtg.wiki/Ninjutsu 2026-09-16): ninjutsu także w
  // end_of_combat — po obrażeniach combat nie istnieje, więc niezablokowanych
  // bierzemy ze snapshotu lastCombat (tylko z bieżącej tury).
  const eocSnapshot = state.turn.step === 'end_of_combat'
    && state.lastCombat?.turn === state.turn.number ? state.lastCombat : null;
  const ninjutsuWindow = (state.turn.step === 'combat_damage' && state.combat || eocSnapshot)
    && state.turn.activePlayerId === playerId && state.turn.priorityPlayerId === playerId;
  if (ninjutsuWindow) {
    const attackers = state.combat?.attackers ?? eocSnapshot?.attackers ?? [];
    const blockedSet = state.combat
      ? (state.combat.blockedAttackers ?? new Set())
      : new Set(eocSnapshot?.blocked ?? []);
    const unblocked = attackers.filter((id) => {
      const object = state.objects.get(id);
      const blocked = state.combat
        ? (state.combat.blockedAttackers?.has(id) ?? ((state.combat.blockers.get(id)?.length ?? 0) > 0))
        : blockedSet.has(id);
      return object?.zone === 'battlefield' && object?.controllerId === playerId && !blocked;
    });
    for (const id of state.zones.hand) {
      const object = state.objects.get(id);
      if (object?.controllerId !== playerId || object.kind !== 'creature') continue;
      for (let index = 0; index < (object.abilities ?? []).length; index += 1) {
        const ability = object.abilities[index];
        if (ability?.type !== ABILITY_TYPE.activated || ability.keyword !== 'ninjutsu') continue;
        if ((ability.cost?.mana ?? 0) > producibleMana(state, playerId, null, {}, colorRequirementsOf(ability.cost))) continue;
        // M257 r4 (Kappa Tech-Wrecker, „Ninjutsu {1}{G}"): pipy kolorów
        // kosztu — oferta bez tego pozwalała ninjutsu dowolną maną, a
        // płatność ją przyjmowała (L48; jedyne aktywowane kosztowanie,
        // które nie miało koloru — cycling/reinforce/bloodrush/channel/
        // forecast/equip respektują pipy).
        if (!canPayColoredCost(state, playerId, colorRequirementsOf(ability.cost), null, manaPurposeForAbility(ability))) continue;
        for (const attackerId of unblocked) out.push({ objectId: id, abilityIndex: index, attackerId });
      }
    }
  }
  return out;
}

/**
 * Aktywuje zdolność: płaci koszt (tap / mana, w tym zmienne {X}) i wykonuje
 * efekt na sobie (lub na jawnych celach, gdy deskryptor je niesie). Rzuca
 * błąd przy nielegalnym obiekcie lub nieopłacalnym koszcie — execute zamienia
 * go na maszynowe odrzucenie. `attackerId` jest wymagany wyłącznie dla
 * Ninjutsu; `targets` i `xValue` dla zdolności celowanych/{X}.
 */
export function activateAbility(state, playerId, objectId, abilityIndex, attackerId, targets, xValue, crewCreatureIds, tapCreatureId, tapOtherCreatureId, sacrificeLandId, opponentTargetIdArg, grantedFromEquipmentArg, tapArtifactIdsArg, extraCostsArg) {
  const object = state.objects.get(objectId);
  if (!object || object.controllerId !== playerId) throw new Error('Nielegalny obiekt zdolności');
  // Zdolność NADANA nosicielowi przez przypięty sprzęt (Blazing Torch) żyje
  // w `equipment.grantedAbilities` — index liczony względem tej listy
  // (spójnie z ofertą legalActivatedAbilities, komenda niesie flagę
  // grantedFromEquipment). Zwykłe zdolności (np. equip samego sprzętu)
  // czytamy z object.abilities — rozróżnienie PO FLADZE, bo obie listy
  // mogą istnieć na tym samym obiekcie (equip + granted).
  const ability = grantedFromEquipmentArg
    ? (object.equipment?.grantedAbilities ?? [])[abilityIndex]
    // Batch 47: indeks liczony wzgledem listy AKTYWOWALNYCH (wlasne + nadane
    // cudza statyka) — dokladnie tej, ktora enumeruje oferta (L48).
    : activatableAbilities(state, object)[abilityIndex];
  if (!ability || ability.type !== ABILITY_TYPE.activated) throw new Error('Nieznana zdolność aktywowana');
  if (ability.timing === 'sorcery') {
    const sorcerySpeed = state.turn.activePlayerId === playerId
      && ['precombat_main', 'postcombat_main'].includes(state.turn.phase)
      && state.zones.stack.length === 0;
    if (!sorcerySpeed) throw new Error('Zdolność tylko w swoją fazę main przy pustym stosie');
  }

  // M170/C: transform one-shot — odrzuca przed płatnością, gdy aktywacja
  // tego samego źródła czeka już na stosie (spójnie z ofertą, L48).
  {
    const effs = Array.isArray(ability.effect) ? ability.effect : [ability.effect];
    if (effs.length === 1 && effs[0]?.type === 'transform' && transformActivationPending(state, objectId)) {
      throw new Error('Transform już czeka na stosie');
    }
  }
  if (ability.keyword === 'ninjutsu') {
    return activateNinjutsu(state, playerId, object, abilityIndex, ability, attackerId);
  }
  if (ability.cycling) {
    return activateCycling(state, playerId, object, abilityIndex, ability);
  }
  if (ability.channel) {
    return activateChannel(state, playerId, object, abilityIndex, ability);
  }
  if (ability.reinforce) {
    return activateReinforce(state, playerId, object, abilityIndex, ability, targets);
  }
  if (ability.bloodrush) {
    return activateBloodrush(state, playerId, object, abilityIndex, ability, targets);
  }
  if (ability.forecast) {
    return activateForecast(state, playerId, object, abilityIndex, ability, targets);
  }
  if (ability.keyword === 'equip') {
    return activateEquip(state, playerId, object, abilityIndex, targets);
  }
  // Bramki warunków (Batch 58/B5 `abilityConditionFailure`): max speed (DFT,
  // Glitch Ghost Surveyor), delirium (Resurrected Cultist) i produkcja
  // „kolory z grupy" (Batch 58/B7, Gond Gate) — ten sam predykat i ta sama
  // treść błędu co w ofercie (legalActivatedAbilities, L41/L48).
  {
    const conditionFailure = abilityConditionFailure(state, playerId, ability, object);
    if (conditionFailure !== null) throw new Error(conditionFailure);
  }

  // Zdolność „z grobu" (Goldmeadow Nomad) wymaga, by źródło było W GROBIE —
  // na polu bitwy taka zdolność nie istnieje (CR 113.6: zdolność karty działa
  // w strefie, z której jej tekst to przewiduje). Zwykłe zdolności aktywowane
  // wymagają permanenta na polu bitwy.
  if (ability.fromHand) {
    if (object.zone !== 'hand') throw new Error('Zdolność z ręki wymaga źródła w ręce');
  } else if (ability.fromGraveyard) {
    if (object.zone !== 'graveyard') throw new Error('Zdolność z grobu wymaga źródła w grobie');
  } else if (object.zone !== 'battlefield') {
    throw new Error('Zdolność wymaga permanenta na polu bitwy');
  }
  // Detain (CR 701.35, M177/E): walidacja niezależna od oferty (L48).
  if (object.detained) throw new Error('Zatrzymany (detain) permanent nie aktywuje zdolności');
  // Morph/megamorph (CR 702.37 / 702.37b; 702.36 to Fear): obrót twarzą do góry działa tylko,
  // póki permanent leży twarzą w dół — po obrocie zdolność wygasa. Walidacja
  // spójna z ofertą legalCommands (wcześniej lukę maskował throw w
  // turnFaceUp — „nielegalność" wychodziła dopiero z aplikacji efektu).
  if ((ability.keyword === 'morph' || ability.keyword === 'megamorph' || ability.keyword === 'disguise') && !object.faceDown) {
    throw new Error('Karta nie leży twarzą w dół');
  }
  const cost = ability.cost ?? {};
  // Audyt PR #168/A-6: weryfikuj WSZYSTKIE części kosztu przed tapem i
  // spendMana (CR 602.2/601.2h). Bezpośrednia komenda omija filtr oferty.
  if (cost.sacrificeEnchantedHost && !sacrificableEnchantedHost(state, playerId, object)) {
    throw new Error('Brak zaczepionego stworu do poświęcenia (koszt)');
  }
  if (cost.exileSelfFromHand && (!ability.fromHand || object.zone !== 'hand')) {
    throw new Error('Wygnanie źródła z ręki wymaga zdolności działającej z ręki');
  }
  // Specyfikacja celu „land you control" niesie kontrolera dopiero w chwili
  // aktywacji (deskryptor karty nie zna graczy — ADR 0002).
  const targetSpec = (ability.targets ?? []).map((spec) => (spec.type === 'land_you_control'
    ? { ...spec, controllerId: playerId } : spec));
  let chosenTargets = [];
  if (targetSpec.length > 0) {
    if (!Array.isArray(targets) || targets.length !== targetSpec.length) throw new Error('Nieprawidłowa liczba celów zdolności');
    chosenTargets = validateTargets(state, targetSpec, targets, playerId, object.colors ?? [], object).map((entry) => entry.id);
  }
  // Koszty płacimy atomowo (CR 601.2h): najpierw sprawdzamy wykonalność
  // WSZYSTKICH części, dopiero potem mutujemy stan. Bez tego nieudana
  // aktywacja (np. brak many na {U}) zostawiała permanent tapnięty.
  const effManaPreview = effectiveAbilityManaCost(state, playerId, ability, object);
  // Część stała {X}{B} i wspólny koszt życia muszą być sprawdzone przed
  // odrzuceniem karty, wyborem celu przeciwnika lub tapnięciem źródła.
  validateVariableAbilityCost(state, playerId, object, ability, abilityIndex, xValue);
  const manaCostPreview = cost.manaX ? (xValue ?? 0) + (cost.mana ?? 0) : effManaPreview;
  const player = state.players.find((entry) => entry.id === playerId);
  // Opłacalność po manie produkowalnej (z wyłączeniem źródła przy koszcie {T}
  // — jak w ofercie) — spendMana sam do-tapuje pozostałe landy.
  const selfKeyValidation = ability.oncePerTurn ? `${objectId}:${abilityIndex}` : null;
  if (manaCostPreview > manaForActivation(state, playerId, object, ability, selfKeyValidation)) throw new Error('Niewystarczająca mana');
  // Kolorowe wymagania kosztu (CR 118.2): pipy muszą być pokryte kolorową pulą
  // lub nietapniętymi źródłami PRZED mutacją (CR 601.2h — jak czary).
  const colorReqs = colorRequirementsOf(cost);
  if (colorReqs.length > 0 && !canPayColoredCost(state, playerId, colorReqs, null, manaPurposeForAbility(ability))) {
    throw new Error('Brak kolorowego źródła many');
  }
  if (cost.tap && object.tapped) throw new Error('Obiekt jest już tapped');
  // Koszt energii (CR 122.1): sprawdzany PRZED mutacją jak pozostałe części
  // kosztu — odmowa nie może zabrać energii ani tapnąć źródła.
  if ((cost.energy ?? 0) > (player?.energy ?? 0)) throw new Error('Niewystarczająca energia');
  // Batch 75 (Kozilek's Translator): STAŁY koszt życia — sprawdzany PRZED
  // mutacją (CR 601.2h), jak payLifeX (M115) i koszt energii.
  if ((cost.life ?? 0) > (player?.life ?? 0)) throw new Error('Za mało życia na koszt');
  // Atomowa weryfikacja dodatkowych kosztów (CR 601.2h): discard a card +
  // remove a counter — sprawdzane PRZED mutacją, żeby nieudana aktywacja nie
  // zostawiła źródła tapniętego/bez licznika. Koszty tap-other/crew są
  // walidowane i wykonywane w performActivation (wspólna ścieżka aktywacji).
  if (cost.discardCard) {
    if (discardCostCandidates(state, playerId, cost).length === 0) {
      throw new Error('Brak karty do odrzucenia (koszt)');
    }
  }
  if (cost.discardCards) {
    const handCount = state.zones.hand.filter((handId) => state.objects.get(handId)?.controllerId === playerId).length;
    if (handCount < cost.discardCards) throw new Error(`Brak ${cost.discardCards} kart do odrzucenia (koszt)`);
  }
  if (cost.removeCounter) {
    const rc = cost.removeCounter;
    if ((object.counters?.[rc.name] ?? 0) < (rc.amount ?? 1)) throw new Error(`Brak licznika ${rc.name} (koszt)`);
  }
  // Koszt „Discard a card" (Goblin Picker) / „Discard N cards" (Plague
  // Reaver) — Temat 4 (CR 701.9b): KONTROLER wybiera karty z ręki. Blokująca
  // decyzja resolve_discard_choice; cała aktywacja czeka (pendingAbilityActivation)
  // i wykonuje się po dokończeniu wyborów (koszty atomowo, jak dotąd).
  // M116 (Cuombajj Witches): „and 1 damage to any target of an OPPONENT'S
  // choice" — drugi cel wskazuje przeciwnik, a cele wybiera się PRZED zapłatą
  // kosztów (CR 601.2c przed 601.2h). Wstrzymujemy więc całą aktywację
  // (pendingAbilityActivation, jak przy koszcie „odrzuć kartę") i oddajemy
  // priorytet przeciwnikowi.
  if (ability.opponentChoosesTarget && opponentTargetIdArg === undefined) {
    const opponentId = state.players.find((entry) => entry.id !== playerId)?.id ?? null;
    if (opponentId) {
      state.pendingOpponentTarget = {
        playerId: opponentId,
        activatingPlayerId: playerId,
        sourceId: objectId,
        cardId: object.cardId ?? null,
        spec: Object.freeze({ ...ability.opponentChoosesTarget }),
        restorePriorityTo: state.turn.priorityPlayerId,
      };
      state.pendingAbilityActivation = {
        playerId, objectId, abilityIndex, attackerId, targets, xValue,
        crewCreatureIds, tapCreatureId, tapOtherCreatureId, sacrificeLandId,
        grantedFromEquipment: grantedFromEquipmentArg ?? false,
      };
      state.turn.priorityPlayerId = opponentId;
      // Zgłoszenie Y/b (log właściciela): „Gdy bot używa tej zdolności to nie
      // wiadomo do kogo strzela — nie ma tej informacji w Rozgrywce do czasu
      // aż wybiorę swój cel". Kolejność jest POPRAWNA (aktywujący wskazuje
      // pierwszy, CR 601.2c) — brakowało JAWNOŚCI: zdarzenie niosło tylko
      // „przeciwnik wskazuje drugi cel", bez celu już wskazanego. Oba cele są
      // publiczne, zanim ktokolwiek dostanie priorytet, więc nazywamy cel
      // aktywującego wprost; bez tego gracz wybiera w ciemno.
      const e = event('opponent_target_required', {
        playerId: opponentId, activatingPlayerId: playerId,
        sourceId: objectId, cardId: object.cardId ?? null,
        activatingTargetId: Array.isArray(targets) && targets.length > 0 ? targets[0] : null,
      });
      state.events.push(e);
      return e;
    }
  }
  const discardCount = cost.discardCard ? 1 : (cost.discardCards ?? 0);
  if (discardCount > 0) {
    // Batch 71 (Vampire Hounds): koszt z kwalifikatorem — wybierać wolno
    // WYŁĄCZNIE karty spełniające kwalifikator (lista trafia też do zdarzenia
    // `discard_choice_required`, więc UI/bot widzą ten sam zbiór).
    const handIds = discardCostCandidates(state, playerId, cost);
    // Znalezisko A: koszt „odrzuć N" przy dokładnie N kartach płaci się sam
    // i aktywacja idzie dalej TĄ SAMĄ ścieżką co brak kosztu (jeden
    // performActivation na dole — bez wstrzymanej aktywacji).
    if (shouldAutoDiscard({ count: discardCount, candidateIds: handIds })) {
      discardCardsForced(state, {
        playerId, cardIds: [...handIds], purpose: 'cost',
        sourceCardId: object.cardId, restorePriorityTo: state.turn.priorityPlayerId,
      });
    } else {
    state.pendingDiscardChoice = {
      playerId, count: discardCount, handIds, purpose: 'cost',
      sourceCardId: object.cardId, restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.pendingAbilityActivation = {
      playerId, objectId, abilityIndex, attackerId, targets, xValue, crewCreatureIds, tapCreatureId, tapOtherCreatureId, sacrificeLandId,
      grantedFromEquipment: grantedFromEquipmentArg ?? false,
    };
    state.turn.priorityPlayerId = playerId;
    const e = event('discard_choice_required', {
      playerId, count: discardCount, cardIds: [...handIds], purpose: 'cost',
      sourceCardId: object.cardId,
    });
    state.events.push(e);
    return e;
    }
  }
  return performActivation(state, { playerId, objectId, abilityIndex, attackerId, targets, xValue, crewCreatureIds, tapCreatureId, tapOtherCreatureId, sacrificeLandId, opponentTargetId: opponentTargetIdArg, grantedFromEquipment: grantedFromEquipmentArg ?? false, tapArtifactIds: tapArtifactIdsArg, tapPermanentCostId: extraCostsArg?.tapPermanentCostId, sacrificeCreatureIds: extraCostsArg?.sacrificeCreatureIds, sacrificeCreatureId: extraCostsArg?.sacrificeCreatureId });
}

/**
 * Wykonuje aktywację po walidacji (używane też po dokończeniu blokującej
 * decyzji kosztu-discard — Temat 4): płaci koszty atomowo (CR 601.2h),
 * aplikuje efekty i emituje ability_activated. Źródło/cel czyta ŚWIEŻO ze
 * stanu (między walidacją a wykonaniem mogła zajść decyzja gracza). Zwraca
 * zdarzenie ability_activated (albo null).
 */
export function performActivation(state, ctx) {
  const { playerId, objectId, abilityIndex, attackerId, targets, xValue, crewCreatureIds, tapCreatureId, tapOtherCreatureId, sacrificeLandId, tapArtifactIds } = ctx;
  const opponentTargetId = ctx.opponentTargetId;
  const object = state.objects.get(objectId);
  if (!object || object.controllerId !== playerId) throw new Error('Nielegalny obiekt zdolności');
  // Zdolność NADANA nosicielowi przez przypięty sprzęt (Blazing Torch) żyje
  // w `equipment.grantedAbilities` — spójnie z activateAbility i ofertą;
  // rozróżnienie po fladze grantedFromEquipment (jak wyżej).
  const ability = ctx.grantedFromEquipment
    ? (object.equipment?.grantedAbilities ?? [])[abilityIndex]
    // M384 (klasa L48 — oferta = walidacja = WYKONANIE): to ta sama lista,
    // którą widzi oferta (`legalActivatedAbilities`) i walidacja
    // (`activateAbility`): zdolności własne + nadane grantem jednorazowym
    // (`abilityGrants`) + nadane cudzą zdolnością statyczną (Enduring Sliver:
    // „Other Sliver creatures you control have outlast {2}", CR 604.2 +
    // 702.107a). Wcześniej wykonanie czytało WYŁĄCZNIE `object.abilities`,
    // więc oferta zdolności NADANEJ (indeks ≥ długość listy własnej) kończyła
    // się odrzuceniem legalnej komendy: „Nieznana zdolność aktywowana".
    : activatableAbilities(state, object)[abilityIndex];
  if (!ability || ability.type !== ABILITY_TYPE.activated) throw new Error('Nieznana zdolność aktywowana');
  if (ability.fromHand) {
    if (object.zone !== 'hand') throw new Error('Zdolność z ręki wymaga źródła w ręce');
  } else if (ability.fromGraveyard) {
    if (object.zone !== 'graveyard') throw new Error('Zdolność z grobu wymaga źródła w grobie');
  } else if (object.zone !== 'battlefield') {
    throw new Error('Zdolność wymaga permanenta na polu bitwy');
  }
  const cost = ability.cost ?? {};
  // Wznowienie po decyzji może dostać inny stan niż pierwotna walidacja.
  // Sprawdź zmienne koszty ponownie, zanim pobierzemy dowolną ich część.
  validateVariableAbilityCost(state, playerId, object, ability, abilityIndex, xValue);
  // Wznowienie po decyzji discard/opponent target czyta stan ŚWIEŻO. Także
  // gdy aktywacja przeszła wcześniej przez activateAbility, gospodarz mógł
  // odejść — odmowa musi nastąpić przed wydaniem jakiegokolwiek kosztu.
  const enchantedHostToSacrifice = cost.sacrificeEnchantedHost
    ? sacrificableEnchantedHost(state, playerId, object) : null;
  if (cost.sacrificeEnchantedHost && !enchantedHostToSacrifice) {
    throw new Error('Brak zaczepionego stworu do poświęcenia (koszt)');
  }
  // Sprawdzenie PRZED tapem/maną — odmowa nie może zabrać żadnego kosztu.
  if (cost.sacrificeCreature && !sacrificeCreatureCandidates(state, playerId, object, cost).includes(ctx.sacrificeCreatureId)) {
    throw new Error('Nielegalny stwór do poświęcenia (koszt)');
  }
  let sacrificedToughness;
  // Batch 69 (Bloodfire Infusion): moc poświęconego gospodarza (LKI) — efekt
  // „deals damage equal to the sacrificed creature's power\" czyta ją z obiektu stosu.
  let sacrificedPower;
  // M360/B4 (EOE Release Notes, mtg.wiki/Station 2026-09-16): snapshot mocy
  // stwora tapowanego kosztem station — LKI na wypadek usunięcia w odpowiedzi.
  let stationTappedPower;
  const colorReqs = colorRequirementsOf(cost);
  const targetSpec = (ability.targets ?? []).map((spec) => (spec.type === 'land_you_control'
    ? { ...spec, controllerId: playerId } : spec));
  let chosenTargets = [];
  if (targetSpec.length > 0) {
    if (!Array.isArray(targets) || targets.length !== targetSpec.length) throw new Error('Nieprawidłowa liczba celów zdolności');
    chosenTargets = validateTargets(state, targetSpec, targets, playerId, object.colors ?? [], object).map((entry) => entry.id);
    // M116: cel wskazany przez PRZECIWNIKA dochodzi jako kolejny slot celów
    // (drugi efekt obrażeń czyta go przez targetIndex).
    if (ability.opponentChoosesTarget && opponentTargetId !== undefined) {
      validateTargets(state, [ability.opponentChoosesTarget], [opponentTargetId], playerId, object.colors ?? [], object);
      chosenTargets = [...chosenTargets, opponentTargetId];
    }
    // {X} z warunkiem „power X or less" (Entrancing Lyre, Temat 10): cel musi
    // mieć moc ≤ wybranego X — oferta i walidacja spójne.
    if (cost.manaX && cost.maxPowerX) {
      const x = xValue ?? 0;
      for (const targetId of chosenTargets) {
        const target = state.objects.get(targetId);
        const power = target ? (effectivePower(target, state) ?? 0) : Number.POSITIVE_INFINITY;
        if (power > x) throw new Error(`X (${x}) za małe dla mocy celu (${power})`);
      }
    }
  }
  // Sprawdzamy dodatkowy koszt przed jakąkolwiek mutacją (CR 601.2h):
  // nieudana aktywacja nie może zostawić źródła tapniętego.
  const creatureToTap = cost.tapCreature
    ? (ctx.tapCreatureId ?? state.zones.battlefield.find((candidateId) => {
      const candidate = state.objects.get(candidateId);
      return candidate?.controllerId === playerId && candidate.kind === 'creature' && !candidate.tapped
        && (!cost.tap || candidate.id !== objectId);
    }))
    : null;
  if (cost.tapCreature && !creatureToTap) throw new Error('Brak nietapniętego stwora do kosztu tap');
  if (cost.tapCreature && ctx.tapCreatureId) {
    const chosen = state.objects.get(ctx.tapCreatureId);
    if (!chosen || chosen.zone !== 'battlefield' || chosen.controllerId !== playerId
      || chosen.kind !== 'creature' || chosen.tapped || (cost.tap && chosen.id === objectId)) {
      throw new Error('Nielegalny stwór do tapnięcia (koszt)');
    }
  }
  // Koszt „Tap ANOTHER creature you control" (Station): tapowany stwór nie
  // może być źródłem; jego id trafia do efektu station_counters jako cel.
  const otherCreatureToTap = cost.tapOtherCreature
    ? (ctx.tapOtherCreatureId ?? state.zones.battlefield.find((candidateId) => {
      const candidate = state.objects.get(candidateId);
      return candidate?.controllerId === playerId && candidate.id !== objectId
        && candidate.kind === 'creature' && !candidate.tapped;
    }))
    : null;
  if (cost.tapOtherCreature && !otherCreatureToTap) throw new Error('Brak innego nietapniętego stwora do kosztu tap');
  if (cost.tapOtherCreature && ctx.tapOtherCreatureId) {
    const chosen = state.objects.get(ctx.tapOtherCreatureId);
    if (!chosen || chosen.controllerId !== playerId || chosen.id === objectId || chosen.kind !== 'creature' || chosen.tapped) throw new Error('Nielegalny inny stwór do tapnięcia (koszt)');
  }
  // Dodatkowy permanent typu (Heap Gate): wybór i walidacja PRZED
  // tapnięciem źródła lub zapłatą innych kosztów. Przestarzały wybór nie
  // może częściowo wykonać odrzuconej aktywacji (CR 601.2h).
  let subtypePermanentToTap = null;
  if (cost.tapUntappedSubtype) {
    const sub = cost.tapUntappedSubtype;
    subtypePermanentToTap = ctx.tapPermanentCostId ?? state.zones.battlefield.find((candidateId) => {
      const candidate = state.objects.get(candidateId);
      return candidate?.controllerId === playerId && candidate.id !== objectId
        && !candidate.tapped && (candidate.subtypes ?? []).includes(sub);
    });
    const chosen = subtypePermanentToTap ? state.objects.get(subtypePermanentToTap) : null;
    if (!chosen || chosen.zone !== 'battlefield' || chosen.controllerId !== playerId || chosen.id === objectId
      || chosen.tapped || !(chosen.subtypes ?? []).includes(sub)) {
      throw new Error(`Brak nietapniętego permanentu ${sub} do kosztu tap`);
    }
    // Ten permanent i źródło płacą już tapem — nie mogą zarazem
    // finansować many. Używamy tych samych jednostek co spendMana, zanim
    // którykolwiek koszt zostanie zapłacony.
    const exclude = cost.tap ? [objectId, subtypePermanentToTap] : [subtypePermanentToTap];
    const due = cost.manaX ? (xValue ?? 0) + (cost.mana ?? 0)
      : effectiveAbilityManaCost(state, playerId, ability, object);
    if (due > producibleMana(state, playerId, exclude, {}, colorReqs)
      || (colorReqs.length && !canPayColoredCost(state, playerId, colorReqs, exclude))) {
      throw new Error('Niewystarczająca mana na koszt po tapnięciu permanenta');
    }
  }
  // Crew/Saddle (CR 702.122a/702.171a): koszt „Tap any number of OTHER
  // untapped creatures you control with total power N or greater" —
  // walidacja wyboru PRZED jakąkolwiek mutacją (kreator załogi / bot
  // przysyła dowolny podzbiór; default z oferty to tylko start).
  let crewCreaturesToTap = null;
  const saddleOrCrew = cost.crewPower ?? cost.saddlePower;
  if (saddleOrCrew) {
    if (!Array.isArray(crewCreatureIds) || crewCreatureIds.length === 0) throw new Error('Crew/Saddle wymaga stworów do tapnięcia');
    if (new Set(crewCreatureIds).size !== crewCreatureIds.length) throw new Error('Stwór crew/saddle nie może wystąpić więcej niż raz');
    let crewPowerSum = 0;
    for (const crewId of crewCreatureIds) {
      const candidate = state.objects.get(crewId);
      if (!candidate || candidate.zone !== 'battlefield' || candidate.controllerId !== playerId
        || candidate.kind !== 'creature' || candidate.tapped || candidate.id === objectId) {
        throw new Error('Nielegalny stwór do crew/saddle');
      }
      crewPowerSum += effectivePower(candidate, state) ?? 0;
    }
    if (crewPowerSum < saddleOrCrew) throw new Error('Za mała łączna moc stworów do crew/saddle');
    crewCreaturesToTap = crewCreatureIds;
  }
  if (cost.removeCounter) {
    const rc = cost.removeCounter;
    if ((object.counters?.[rc.name] ?? 0) < (rc.amount ?? 1)) throw new Error(`Brak licznika ${rc.name} (koszt)`);
  }
  if (tapBlockedBySummoningSickness(state, object, ability)) {
    throw new Error('Choroba przywołania: stwór bez haste nie aktywuje {T} w turze wejścia');
  }
  // M174/B (klasa L4 — odrzucona komenda nie może mutować stanu): pipy
  // kolorowe walidujemy PRZED płatnością tap/sacrifice. Bez tego nielegalna
  // aktywacja najpierw tapowała źródło, a dopiero spendMana odrzucał —
  // permanent zostawał tapnięty mimo rejected (Immersturm Skullcairn,
  // {1}{B}{R}{R} z jedynym czarnym źródłem = samym sobą).
  {
    const preReqs = colorRequirementsOf(ability.cost);
    if (preReqs.length > 0 && (ability.cost?.mana ?? 0) > 0) {
      // M180/Z1: jak w ofercie — każde źródło tapowane kosztem wykluczone.
      const preExcludeId = cost.tap && !object.tapped ? objectId : null;
      if (!canPayColoredCost(state, playerId, preReqs, preExcludeId, manaPurposeForAbility(ability))) {
        throw new Error('Brak kolorowej many');
      }
    }
  }
  // M177/E (Merchant's Dockhand): walidacja artefaktów do kosztu „Tap X”
  // PRZED jakąkolwiek mutacją (CR 601.2h — odrzucona komenda nie tapuje).
  let artifactsToTap = null;
  if (cost.tapXArtifacts || cost.tapOtherArtifacts != null) {
    const list = Array.isArray(tapArtifactIds) ? tapArtifactIds : [];
    // Bladewheel Chariot (Batch 73, audyt PR #185 F-6): „Tap two other untapped
    // artifacts" to STAŁA liczba w koszcie; Merchant's Dockhand (M177/E) ma X.
    // Różni je tylko sposób ustalenia wymaganej liczby — sama reguła „inne,
    // nietapnięte, własne artefakty" siedzi w `otherUntappedArtifactIds`
    // i jest TA sama, którą czyta oferta (L41/L48).
    const fixedCount = cost.tapOtherArtifacts ?? null;
    if (fixedCount != null) {
      if (list.length !== fixedCount) throw new Error(`Koszt wymaga dokładnie ${fixedCount} innych nietapniętych artefaktów`);
    } else if ((xValue ?? list.length) !== list.length) {
      throw new Error('X musi równać się liczbie tapowanych artefaktów');
    }
    // Uwaga C1 właściciela (2026-09-19): pusta lista jest legalna WYŁĄCZNIE
    // dla X=0 (CR 107.3 — X może być 0; aktywacja jałowa, ale legalna).
    // Przy stałej liczbie ≥ 1 pusta lista odpada już wyżej.
    if (list.length === 0) {
      if (fixedCount == null && (xValue ?? 0) !== 0) throw new Error('Pusta lista artefaktów legalna tylko przy X=0');
    } else {
      if (new Set(list).size !== list.length) throw new Error('Koszt tapu artefaktów wymaga listy różnych artefaktów');
      const pool = otherUntappedArtifactIds(state, playerId, objectId);
      for (const aid of list) {
        const cand = state.objects.get(aid);
        if (!cand || cand.zone !== 'battlefield' || !pool.includes(aid)) {
          throw new Error('Nielegalny artefakt w koszcie tapu artefaktów');
        }
      }
    }
    artifactsToTap = list;
  }
  // Batch 56 (koszt energii, CR 122.1): liczniki gracza płacimy razem z
  // pozostałymi częściami kosztu (po walidacjach — atomowo, CR 601.2h).
  if (cost.energy) payEnergyCounters(state, playerId, cost.energy);
  if (cost.tap) {
    tapObject(state, objectId, playerId);
  }
  if (artifactsToTap) {
    for (const aid of artifactsToTap) tapObject(state, aid, playerId);
  }
  // Koszt „{T}" zdolności NADANEJ nosicielowi (Blazing Torch): tapuje się
  // NOSICIEL (stwór ze sprzętem), nie sam sprzęt — zdolność ma nosiciel
  // („Equipped creature has ..."), więc CR 302.6 (choroba przywołania)
  // dotyczy stwora, nie artefaktu. Spójnie z ofertą (legalActivatedAbilities).
  if (cost.tapHost) {
    const host = object.attachedTo ? state.objects.get(object.attachedTo) : null;
    if (!host || host.zone !== 'battlefield' || host.controllerId !== playerId
      || (host.kind !== 'creature' && !(host.types ?? []).includes('Creature'))) {
      throw new Error('Brak nosiciela sprzętu (koszt tap)');
    }
    if (host.tapped) throw new Error('Nosiciel jest już tapped');
    if (tapBlockedBySummoningSickness(state, host, { cost: { tap: true } })) {
      throw new Error('Choroba przywołania: nosiciel bez haste nie aktywuje {T} w turze wejścia');
    }
    tapObject(state, host.id, playerId);
  }
  if (creatureToTap) {
    const tapId = ctx.tapCreatureId ?? creatureToTap;
    tapObject(state, tapId, playerId);
  }
  if (otherCreatureToTap) {
    const tapId = ctx.tapOtherCreatureId ?? otherCreatureToTap;
    // M360/B4: moc EFEKTYWNA w chwili płacenia kosztu (jak sacrificedToughness
    // dla poświęcenia) — tapnięcie mocy nie zmienia, ale liczymy przed tapem.
    stationTappedPower = effectivePower(state.objects.get(tapId), state);
    tapObject(state, tapId, playerId);
  }
  // Koszt crew: tapujemy wybrane stwory (każde tapnięcie częścią kosztu, CR 702.122a).
  if (crewCreaturesToTap) {
    for (const crewId of crewCreaturesToTap) tapObject(state, crewId, playerId);
  }
  // Id uzgodnione przed mutacjami — nie szukamy ponownie po tapnięciu źródła.
  if (subtypePermanentToTap) tapObject(state, subtypePermanentToTap, playerId);
  const effManaSpend = effectiveAbilityManaCost(state, playerId, ability, object);
  // M115: {X}{B} — X PLUS stała część kosztu (Entrancing Lyre ma samo {X},
  // więc `cost.mana` jest tam zerowe i zachowanie się nie zmienia).
  const manaCost = cost.manaX ? (xValue ?? 0) + (cost.mana ?? 0) : effManaSpend;
  if (manaCost > 0) {
    spendMana(state, playerId, manaCost, colorReqs, manaPurposeForAbility(ability));
  }
  // M115 (Krumar Initiate): „Pay X life" to KOSZT (CR 601.2h) — płacony
  // przed efektem i niezwracalny, także gdy zdolność później fizzluje.
  if (cost.payLifeX) {
    const x = xValue ?? 0;
    const player = state.players.find((entry) => entry.id === playerId);
    if (!player || (player.life ?? 0) < x) throw new Error('Za mało życia na koszt (Pay X life)');
    if (x > 0) changeLife(state, playerId, -x);
  }
  // Batch 75 (Kozilek's Translator): STAŁY koszt życia („Pay 1 life") — płacony
  // przed efektem (CR 601.2h), ta sama ścieżka co payLifeX (M115).
  if (cost.life) {
    changeLife(state, playerId, -cost.life);
  }
  // Koszt „Sacrifice this token/permanent" (Treasure): poświęcenie źródła
  // jest częścią kosztu, więc następuje PRZED efektem (mana wpada do puli
  // mimo że permanent już jest w grobie — CR 601.2h).
  let effectSource = object;
  // CR 113.6m / 601.2h: koszt „Exile this card from your hand”. Ruch dzieje
  // się po wszystkich bramkach legalności i płatności many, ale przed
  // położeniem zdolności na stosie. Nowy obiekt w exile jest źródłem LKI i
  // dokładnie jego id wiąże późniejsze pozwolenie rzutu oraz czas grantu.
  if (cost.exileSelfFromHand) {
    if (!ability.fromHand || object.zone !== 'hand') {
      throw new Error('Wygnanie źródła z ręki wymaga zdolności działającej z ręki');
    }
    const exileId = `exile-${state.objectSequence++}`;
    const exiled = moveObjectDirectly(state, object.id, 'exile', exileId, {
      exiledBy: object.cardId ?? 'ability_cost',
    });
    state.events.push(event('object_exiled', {
      fromId: object.id, objectId: exileId, object: exiled,
      cardId: exiled.cardId, playerId, additionalCost: true,
    }));
    effectSource = exiled;
  }
  // Batch 69 (Ior Ruin Expedition, CR 118.3 / 602.2b): koszt „Remove three quest
  // counters from this enchantment and sacrifice it\" — liczniki zdejmujemy PRZED
  // poświęceniem, bo po zmianie strefy obiekt to nowy byt bez liczników (CR 400.7).
  if (cost.removeCounter) {
    removeCounter(state, objectId, cost.removeCounter.name, cost.removeCounter.amount ?? 1);
  }
  if (cost.sacrificeSelf) {
    const sacrificeMarker = state.events.length;
    applyEffect(state, { type: 'sacrifice_permanent' }, object, []);
    // Zmiana strefy = nowy obiekt (CR 400.7): efekty referencjonujące źródło
    // PO jego poświęceniu (Plague Reaver — powrót z grobu w upkeep przeciwnika)
    // dostają obiekt z GROBU, nie dawny obiekt z pola bitwy.
    const sacrificed = state.events.slice(sacrificeMarker).find((entry) => entry.type === 'permanent_sacrificed');
    effectSource = (sacrificed && state.objects.get(sacrificed.objectId)) ?? object;
  }
  if (cost.sacrificeCreature) {
    const victim = state.objects.get(ctx.sacrificeCreatureId);
    // CR 608.2h/ruling Kheru: efektywna wytrzymałość tuż PRZED zmianą
    // strefy, nie bazowa ani pomniejszona o oznaczone obrażenia.
    sacrificedToughness = effectiveToughness(victim, state);
    const toZone = deathZoneFor(state, victim);
    const destId = `${toZone}-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, victim.id, toZone, destId);
    state.events.push(event('permanent_sacrificed', {
      fromId: victim.id, objectId: destId, playerId, object: moved, cardId: moved.cardId, additionalCost: true, toZone,
    }));
  }
  // Batch 69 (Bloodfire Infusion, CR 602.1a/608.2h): koszt „Sacrifice enchanted
  // creature\" — gospodarz aury to koszt, nie cel. Moc i wytrzymałość zapisujemy
  // PRZED zmianą strefy (LKI), potem stwór idzie do grobu jak przy sacrificeCreature.
  if (cost.sacrificeEnchantedHost) {
    const host = enchantedHostToSacrifice; // zweryfikowany PRZED mana/tap
    sacrificedPower = effectivePower(host, state);
    sacrificedToughness = effectiveToughness(host, state);
    const toZone = deathZoneFor(state, host);
    const destId = `${toZone}-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, host.id, toZone, destId);
    state.events.push(event('permanent_sacrificed', {
      fromId: host.id, objectId: destId, playerId, object: moved, cardId: moved.cardId, additionalCost: true, toZone,
    }));
  }
  // Koszt „Sacrifice a land" (Seismic Monstrosaur): poświęcenie własnego
  // landa (wybór gracza niesie komenda sacrificeLandId) — następuje PRZED
  // efektem (CR 601.2h), jak sacrificeSelf.
  if (cost.sacrificeLand) {
    const land = sacrificeLandId ? state.objects.get(sacrificeLandId) : null;
    if (!land || land.zone !== 'battlefield' || land.controllerId !== playerId
      || (land.kind !== 'land' && !(land.types ?? []).includes('Land'))) {
      throw new Error('Nielegalny land do poświęcenia (koszt)');
    }
    const toZone = deathZoneFor(state, land);
    const destId = `${toZone}-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, sacrificeLandId, toZone, destId);
    state.events.push(event('permanent_sacrificed', {
      fromId: sacrificeLandId, objectId: destId, playerId, object: moved, cardId: moved.cardId, additionalCost: true, toZone,
    }));
  }
  // Batch 44 (Angel's Herald): koszt „Sacrifice a green creature, a white
  // creature, and a blue creature" — trzy różne stwory, kolor per pozycja.
  if (cost.sacrificeCreaturesByColors) {
    const colorsNeeded = cost.sacrificeCreaturesByColors;
    const ids = ctx.sacrificeCreatureIds;
    if (!Array.isArray(ids) || ids.length !== colorsNeeded.length || new Set(ids).size !== ids.length) {
      throw new Error('Koszt wymaga wskazania po jednym stworze na każdy kolor');
    }
    for (let k = 0; k < colorsNeeded.length; k += 1) {
      const candidate = state.objects.get(ids[k]);
      if (!candidate || candidate.zone !== 'battlefield' || candidate.controllerId !== playerId
        || candidate.kind !== 'creature' || !(candidate.colors ?? []).includes(colorsNeeded[k])) {
        throw new Error(`Nielegalny stwór do poświęcenia (kolor ${colorsNeeded[k]})`);
      }
    }
    for (const sacId of ids) {
      const sacObject = state.objects.get(sacId);
      const toZone = deathZoneFor(state, sacObject);
      const destId = `${toZone}-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, sacId, toZone, destId);
      state.events.push(event('permanent_sacrificed', {
        fromId: sacId, objectId: destId, playerId, object: moved, cardId: moved.cardId, additionalCost: true, toZone,
      }));
    }
  }
  // Koszt „Exile this card from your graveyard" (Goldmeadow Nomad):
  // wygnanie źródła z grobu jest kosztem — następuje PRZED efektem.
  if (cost.exileFromGraveyard) {
    const exileId = `exile-${state.objectSequence++}`;
    // M262: karta wygania SAMĄ SIEBIE jako koszt — badge „Wygnane: <ta sama
    // karta>" (decyzja właściciela o self-exile).
    const exiled = moveObjectDirectly(state, objectId, 'exile', exileId, {
      exiledBy: state.objects.get(objectId)?.cardId ?? 'effect',
    });
    // Batch60/9: playerId dla kontraktu zdarzeń (M273) — płacący kosztem.
    state.events.push(event('object_exiled', { fromId: objectId, objectId: exileId, object: exiled, cardId: exiled.cardId, fromGraveyard: true, playerId }));
    effectSource = exiled;
  }
  // Koszt „Remove a counter" (Trigon of Corruption): zdjęcie licznika jest
  // częścią kosztu, następuje PRZED efektem.
  // Koszt discard (Goblin Picker / Plague Reaver) został już opłacony przez
  // resolve_discard_choice (Temat 4) — tutaj nie ma już nic do odrzucenia.
  // Po poświęceniu źródła (koszt) efekt nie może wskazywać nieistniejącego już
  // obiektu — dla add_mana i tak liczy się wyłącznie kontroler. Koszt
  // „tap another creature" (Station) podaje tapniętego stwora jako cel
  // efektu (station_counters czyta jego moc).
  // Regeneracja (CR 701.19): zdolność „regenerate" po opłaceniu kosztu
  // zakłada tarczę na źródle („the next time it would be destroyed this turn").
  if (ability.keyword === 'regenerate') {
    addRegenerationShield(state, objectId);
  }
  let effectTargets = chosenTargets.length > 0 ? chosenTargets : (cost.sacrificeSelf ? [] : [effectSource.id]);
  if (otherCreatureToTap) effectTargets = [ctx.tapOtherCreatureId ?? otherCreatureToTap];
  const effectList = Array.isArray(ability.effect) ? ability.effect : [ability.effect];
  // „Activate only once each turn\" (Snarling Wolf): zapisujemy aktywację,
  // żeby legalActivatedAbilities ją wycofała do końca tury.
  if (ability.oncePerTurn) {
    state.abilityActivatedThisTurn = {
      ...(state.abilityActivatedThisTurn ?? {}),
      [`${objectId}:${abilityIndex}`]: true,
    };
  }
  // D (2026-08-11, MTG rules CR 602.2a): NIEmany zdolności aktywowane idą NA
  // STOS (przeciwnik może odpowiedzieć instanitem). WYJĄTKI (rozstrzygają się
  // od razu): zdolności many (isActivatedManaAbility — add_mana bez celów) oraz
  // morph/megamorph twarzą do góry (specjalna akcja, CR 702.37e — nie używa
  // stosu). Koszty (tap/mana/poświęcenie) już zapłacone — kolejkujemy wpis na
  // stos; efekty zastosuje resolveTopOfStack.
  // Batch 61/170: disguise (CR 702.168a) to TA SAMA specjalna akcja co morph
  // (702.37e) — obrót nie używa stosu.
  const isFaceUpAction = ability.keyword === 'morph' || ability.keyword === 'megamorph'
    || ability.keyword === 'disguise';
  if (!isActivatedManaAbility(ability) && !isFaceUpAction) {
    return queueActivatedAbilityToStack(state, {
      playerId, objectId, abilityIndex, ability,
      effectSourceId: effectSource.id,
      effectTargets, sacrificedToughness, sacrificedPower, stationTappedPower,
      // M115: X to WARTOŚĆ WYBRANA przez gracza, nie łączna zapłacona mana —
      // przy koszcie {X}{B} te liczby się różnią (X=2 → 3 many).
      xValue: (cost.manaX || cost.tapXArtifacts) ? (xValue ?? 0) : undefined,
      crewCreatureIds: crewCreaturesToTap ?? undefined,
      // M153/A1: Station — id tapowanego INNEGO stwora (koszt tapOtherCreature),
      // żeby log podał jego nazwę.
      stationTappedCreatureId: otherCreatureToTap ?? undefined,
    });
  }
  // Kontekst niesie SAMĄ zdolność (B7, Gond Gate): rozstrzygnięcie efektu musi
  // wiedzieć, KTÓRA zdolność produkuje manę — bez tego zdolność „Add {C}"
  // dostawała agregat kolorów obiektu (unia zdolności z `colorsFrom`).
  for (const effect of effectList) applyEffect(state, effect, effectSource, effectTargets, { ability });
  // cardId jedzie w evencie, bo źródło mogło zniknąć w trakcie kosztu
  // (Sacrifice this — Panic Spellbomb: obiekt grobu ma nowe id, a log/UI
  // ma nadal podać nazwę karty). effectTypes = krótki opis „co robi
  // zdolność" dla logu stołu (zamiast „?\" po nazwach funkcji).
  const manaColors = collectManaColors(effectList);
  const grantKeywords = collectGrantKeywords(effectList);
  const activated = event('ability_activated', {
    playerId, objectId, abilityIndex,
    cardId: effectSource.cardId ?? object.cardId,
    // M158/A (zgłoszenie właściciela): nazwa zdolności kluczowej (Morph,
    // Megamorph) — bez tego log mówił tylko „aktywuje zdolność: Woolly
    // Loxodon", nie mówiąc JAKĄ zdolność.
    keyword: ability.keyword ?? null,
    effectTypes: effectTypeLabelsForLog(effectList),
    // M150/C2: kolory wyprodukowanej many (Jeskai Devotee) w logu.
    ...(manaColors.length ? { manaColors, manaAmount: collectManaAmount(effectList) } : {}),
    // M175/A1: konkretne keywordy grantu — log nazywa je po polsku.
    ...(grantKeywords.length ? { grantKeywords } : {}),
    // M73d (F): targets tylko dla zdolności z celami (spójnie z queue...).
    targets: (ability.targets?.length ? chosenTargets : []),
    // M115: X to WARTOŚĆ WYBRANA przez gracza, nie łączna zapłacona mana —
      // przy koszcie {X}{B} te liczby się różnią (X=2 → 3 many).
      xValue: (cost.manaX || cost.tapXArtifacts) ? (xValue ?? 0) : undefined,
    // Crew (CR 702.122): tapnięte stwory widoczne w logu.
    ...(crewCreaturesToTap ? { crewCreatureIds: [...crewCreaturesToTap] } : {}),
    // M153/A1: Station — id tapowanego INNEGO stwora w logu.
    ...(otherCreatureToTap ? { stationTappedCreatureId: otherCreatureToTap } : {}),
  });
  state.events.push(activated);
  return activated;
}

// Batch 54: CR 608.2g pozwala aktywować zdolności many W TRAKCIE dopłaty.
// Ręczne źródła (np. poświęcenie Sciona) nie są częścią producibleMana:
// wolno je zaoferować, ale nie wolno poświęcać automatycznie.
export function legalManaAbilities(state, playerId) {
  // Oferty aktywacji nie zawsze niosą deskryptor (ninjutsu: { attackerId } —
  // legalActivatedAbilities emituje je bez `ability`); filtr bez deskryptora
  // zwracał TypeError w isActivatedManaAbility (ujawnione przez N:
  // manualManaOfferUnits woła tę funkcję przy każdej ofercie).
  return legalActivatedAbilities(state, playerId)
    .filter(({ ability }) => ability != null && isActivatedManaAbility(ability));
}

/**
 * N (zgłoszenie właściciela — kształt z jego korekty): jednostki many osiągalne
 * jedynie po ręcznej aktywacji zdolności many o koszcie ręcznym (poświęcenie
 * Eldrazi Scion „Sacrifice this creature: Add {C}”, życie, liczniki) — oferta
 * rzutu musi ją widzieć, bo gracz może aktywować źródło w oknie ogłoszenia
 * rzutu (CR 605.3a: „A player may activate an activated mana ability whenever
 * (…) they are casting a spell or activating an ability that requires a mana
 * payment”), a płatnością zajmie się kreator many (decyzja należy do gracza,
 * nigdy auto-poświęcenie). Kwoty netto liczą jak paymentReachableMana (K):
 * produkcja minus cały koszt many zdolności, nie mniej niż zero na zdolność.
 * Efekty `fromTreasure` pomijamy — tokeny Skarbów producibleMana i
 * planGrantManaColors liczą jawnie (M179/E), policzylibyśmy je podwójnie.
 * Zwrot: { amount, units } — jednostki jako listy kolorów (jak w planie
 * płatności; pusta lista = bezbarwna, nie pokrywa pipa kolorowego, CR 106.1a).
 */
export function manualManaOfferUnits(state, playerId, reservedLife = 0) {
  // Uwaga X (zgłoszenie właściciela 2026-10-26, Holdout Settlement + Warden of
  // Geometries): oferta rzutu obiecywała manę, której PŁATNOŚĆ nie znajdzie —
  // klik w czar kończył się `illegal_spell: Niewystarczająca mana` i nic się
  // nie działo (L48: oferta = płatność). Trzy przyczyny, trzy reguły:
  //
  //  1. **Jedno użycie na PERMANENT, nie na zdolność.** `legalManaAbilities`
  //     zwraca osobny wpis na KAŻDEGO kandydata do kosztu „tapnij stwora”
  //     (Holdout #1), a pętla liczyła każdy wpis — dwóch kandydatów dawało
  //     dwa razy po 1 many. Wybieramy wariant najlepszy (najmniejsza utrata
  //     produkcji), deterministycznie (ADR 0005 — kolejność pola bitwy).
  //  2. **Koszt tapnięcia innego permanentu zjada JEGO produkcję**: Holdout
  //     tapuje Wardena, który sam daje {C} → netto pary to 0, nie 1.
  //  3. **Ten sam permanent nie może dać many dwa razy.** `producibleMana`
  //     liczy każdy nietapnięty ląd jako 1 (Holdout JEST lądem), więc ręczna
  //     zdolność tego samego obiektu to tylko RÓŻNICA względem tej bazy —
  //     inaczej Holdout liczył się podwójnie (klasa F-1 audytu PR #173).
  //
  // Efekt: jednostki = Σ_permanent max(0, najlepsze netto zdolności − produkcja
  // własna już policzona przez `producibleMana`).
  const best = new Map();
  for (const entry of legalManaAbilities(state, playerId)) {
    if (!entry.ability || !manaAbilityHasManualCost(entry.ability)) continue;
    const units = netManualManaUnits(state, playerId, entry);
    const life = Math.max(0, entry.ability.cost?.life ?? 0);
    const current = best.get(entry.objectId);
    if (!current || units.length > current.units.length
      || (units.length === current.units.length && life < current.life)) {
      best.set(entry.objectId, { units, life });
    }
  }
  const units = [];
  // Koszty życia różnych źródeł płaci TEN SAM gracz. Oferty poszczególnych
  // Translatorów są legalne osobno, ale suma nie może wielokrotnie wydać tego
  // samego życia. Dzisiejsze źródła z kosztem życia dają po jednej {C} za 1
  // życie; strażnik katalogu sygnalizuje potrzebę planera wariantów, gdyby
  // pojawiły się różne koszty lub kolory tych źródeł.
  let lifeRemaining = Math.max(0, (state.players.find((p) => p.id === playerId)?.life ?? 0) - reservedLife);
  for (const [objectId, candidate] of best) {
    const already = ownManaProductionOf(state, playerId, objectId);
    const extra = Math.max(0, candidate.units.length - already);
    if (extra === 0 || candidate.life > lifeRemaining) continue;
    lifeRemaining -= candidate.life;
    for (let i = 0; i < extra; i += 1) units.push(candidate.units[i]);
  }
  return { amount: units.length, units };
}

/**
 * Ile many daje permanent SAM (bez zdolności o ręcznym koszcie), gdy jest
 * nietapnięty — używane do policzenia straty, gdy inna zdolność tapuje go
 * jako koszt (uwaga X, Holdout Settlement). Ląd: jak w `producibleMana`
 * (grant z aury albo 1); permanent nielandowy: tylko zdolność czystej many
 * ({T}: Add …), czyli dokładnie to, co auto-płatność umie wykorzystać.
 */
export function ownManaProductionOf(state, playerId, objectId) {
  const object = state.objects.get(objectId);
  if (!object || object.zone !== 'battlefield' || object.controllerId !== playerId || object.tapped) return 0;
  const isLandSource = object.kind === 'land' || (object.types ?? []).includes('Land');
  if (isLandSource) {
    if (!landCanProduceMana(state, object)) return 0;
    const grant = grantManaOnLand(state, object.id);
    return grant > 0 ? grant : 1;
  }
  return untappedFreeManaSources(state, playerId, null, {})
    .filter((entry) => entry.object?.id === object.id)
    .reduce((suma, entry) => suma + entry.amount, 0);
}

/** Jednostki netto jednej zdolności many o ręcznym koszcie (uwaga X). */
function netManualManaUnits(state, playerId, entry) {
  const { ability } = entry;
  const effects = Array.isArray(ability.effect) ? ability.effect : [ability.effect];
  // Koszt „tapnij innego permanentu”: jego produkcja przepada (płatność
  // tapuje go PRZED spendMana — ta sama ewidencja co `tapPermanentCostId`
  // w fundableCostedSources).
  const tappedOtherId = entry.tapCreatureId ?? entry.tapPermanentCostId ?? null;
  const lost = tappedOtherId == null ? 0 : ownManaProductionOf(state, playerId, tappedOtherId);
  const units = [];
  let kosztMany = ability.cost?.mana ?? 0;
  for (const effect of effects) {
    if (effect?.type !== 'add_mana' || effect.fromTreasure) continue;
    const amount = Math.max(0, effect.amount ?? 1);
    const netto = Math.max(0, amount - kosztMany);
    kosztMany = Math.max(0, kosztMany - amount);
    const colors = Array.isArray(effect.colors) ? effect.colors : [];
    for (let i = 0; i < netto; i += 1) units.push([...colors]);
  }
  // Strata zdejmowana z KOŃCA (deterministycznie); przy zdolności jednokolorowej
  // kolejność nie ma znaczenia, a przy „any color” — żadnego.
  for (let i = 0; i < lost && units.length > 0; i += 1) units.pop();
  return units;
}


/**
 * D (2026-08-11, MTG rules): NIEmany zdolności aktywowane idą NA STOS
 * (CR 602.2a) — przeciwnik może odpowiedzieć instanitem przed rozstrzygnięciem
 * (Soulmender {T}: zyskaj 1 życia — zgłoszenie właściciela). Zdolność many
 * (add_mana, CR 605.1a) i specjalne akcje (morph twarzą do góry) rozstrzygają
 * się od razu. Tutaj: koszty są już zapłacone, kolejkujemy wpis na stos z LKI
 * źródła (CR 603.10), a efekty zastosuje resolveTopOfStack.
 */
export function queueActivatedAbilityToStack(state, { playerId, objectId, abilityIndex, ability, effectSourceId, effectTargets, xValue, crewCreatureIds, stationTappedCreatureId = null, sacrificedToughness, sacrificedPower, stationTappedPower, eventExtra = {} }) {
  const source = state.objects.get(effectSourceId) ?? state.objects.get(objectId) ?? {
    id: effectSourceId, controllerId: playerId, cardId: null, zone: 'none', kind: null,
  };
  const sourceLki = Object.freeze({
    untapVersion: source.untapVersion ?? 0,
    power: source.power, toughness: source.toughness,
    powerModifier: source.powerModifier ?? 0, toughnessModifier: source.toughnessModifier ?? 0,
    faceDown: source.faceDown ?? false,
  });
  const id = `ability-${state.objectSequence++}`;
  const entry = Object.freeze({
    id, zone: 'stack', controllerId: playerId,
    cardId: source.cardId ?? (state.objects.get(objectId)?.cardId ?? null),
    kind: 'activated',
    activatedEntry: Object.freeze({
      playerId, objectId, abilityIndex,
      ability: Object.freeze({ ...ability }),
      sourceId: effectSourceId,
      targets: [...(effectTargets ?? [])],
      xValue: xValue ?? undefined,
      crewCreatureIds: crewCreatureIds ? [...crewCreatureIds] : undefined,
      sourceLki,
      ...(sacrificedToughness != null ? { sacrificedToughness } : {}),
      ...(sacrificedPower != null ? { sacrificedPower } : {}),
      // M360/B4: snapshot mocy do LKI station (effects.js station_counters).
      ...(stationTappedPower != null ? { stationTappedPower } : {}),
    }),
  });
  state.objects.set(id, entry);
  state.zones.stack.push(id);
  const stackEffectList = Array.isArray(ability.effect) ? ability.effect : [ability.effect];
  const stackManaColors = collectManaColors(stackEffectList);
  const stackGrantKeywords = collectGrantKeywords(stackEffectList);
  const activated = event('ability_activated', {
    playerId, objectId: effectSourceId, cardId: entry.cardId, abilityIndex,
    // M258/F3 (ward): id WPISU na stosie — trigger ward musi wiedzieć, co
    // kontrować przy odmowie zapłaty (zdarzenie niesie cele, ale nie id
    // obiektu stosu; objectId to źródło zdolności, nie wpis).
    stackEntryId: id,
    keyword: ability.keyword ?? null,
    effectTypes: effectTypeLabelsForLog(stackEffectList),
    // M150/C2: kolory wyprodukowanej many w logu.
    ...(stackManaColors.length ? { manaColors: stackManaColors } : {}),
    // M175/A1: konkretne keywordy grantu — log nazywa je po polsku.
    ...(stackGrantKeywords.length ? { grantKeywords: stackGrantKeywords } : {}),
    // M73d (F): „targets" tylko gdy zdolność MA cele — bezcelowe aktywacje
    // (Soulmender, crew, Cellar Door) nie logują „→ cel: <źródło>" (audyt
    // żywym testerem). effectTargets dla bezcelowych to [objectId] — szum.
    targets: (ability.targets?.length ? [...(effectTargets ?? [])] : []),
    xValue: xValue ?? undefined,
    onStack: true,
    ...(crewCreatureIds ? { crewCreatureIds: [...crewCreatureIds] } : {}),
    // M153/A1: Station tapuje INNEGO stwora (koszt tapOtherCreature) — jego id
    // musi trafić do logu, żeby gracz wiedział, kogo bot tapował. Ten sam
    // wzorzec co crewCreatureIds.
    ...(stationTappedCreatureId ? { stationTappedCreatureId } : {}),
    ...eventExtra,
  });
  state.events.push(activated);
  return entry;
}

// M385: dopasowanie podtypów kwalifikatora (typecycling/channel) mieszka
// w JEDNYM miejscu — `matchesSubtypeQualifier` (permanents.js); rozstrzyganie
// szukania jest w spells.js (`__cycling_resolve__` / `__channel_resolve__`).
// Usunięto martwą kopię `matchesCyclingQualifier`, która przez
// `hasCreatureType` przepuszczała changelingi na podtypy lądów (ta sama
// klasa błędu co w `librarySearchMatches`).
function activateCycling(state, playerId, cardObject, abilityIndex, ability) {
  if (cardObject.zone !== 'hand') throw new Error('Cycling aktywuje się z ręki');
  const qualifier = ability.cycling;
  const cyclingReqs = colorRequirementsOf(ability.cost);
  if (cyclingReqs.length > 0 && !canPayColoredCost(state, playerId, cyclingReqs)) {
    throw new Error('Brak kolorowego źródła many na cycling');
  }
  const drawAmount = qualifier?.drawCards;
  if (drawAmount != null && (!Number.isInteger(drawAmount) || drawAmount < 1)) throw new RangeError('Cycling drawCards musi być dodatnią liczbą całkowitą');
  spendMana(state, playerId, ability.cost?.mana ?? 0, cyclingReqs);
  // Odrzucenie karty to KOSZT (CR 702.29: „Discard this card: ...") —
  // następuje przed wejściem zdolności na stos (CR 601.2h).
  const graveId = `grave-${state.objectSequence++}`;
  const discarded = moveObjectDirectly(state, cardObject.id, 'graveyard', graveId);
  // Audyt PR #41 (B7.2, CR 602.2a): cycling to aktywowana zdolność NA STOSIE —
  // dobranie (zwykły) albo szukanie (typecycling) następuje przy rozstrzyganiu,
  // po pełnej rundzie passów (przeciwnik może odpowiedzieć instanitem).
  const cyclingAbility = Object.freeze({
    type: 'activated',
    cycling: Object.freeze({ ...qualifier }),
    effect: Object.freeze({ type: '__cycling_resolve__' }),
    cost: Object.freeze({ mana: ability.cost?.mana ?? 0, colors: Object.freeze([...(ability.cost?.colors ?? [])]) }),
  });
  return queueActivatedAbilityToStack(state, {
    playerId, objectId: discarded.id, abilityIndex,
    ability: cyclingAbility,
    effectSourceId: discarded.id,
    effectTargets: [],
    eventExtra: { cycling: true },
  });
}
/**
 * M166/B (Reinforce, CR 702.77a, Mosquito Guard): „{1}{W}, Discard this
 * card: Put a +1/+1 counter on target creature." Zdolność karty w RĘCE:
 * koszt = mana + ODRZUCENIE karty (przed wejściem zdolności na stos,
 * CR 602.2b/601.2h jak cycling), efekt przez stos z wybranym celem —
 * przeciwnik może odpowiedzieć (cel może zniknąć → efekt fizzluje).
 */
function activateReinforce(state, playerId, cardObject, abilityIndex, ability, targets) {
  if (cardObject.zone !== 'hand') throw new Error('Reinforce aktywuje się z ręki');
  const reinforceReqs = colorRequirementsOf(ability.cost);
  if (reinforceReqs.length > 0 && !canPayColoredCost(state, playerId, reinforceReqs)) {
    throw new Error('Brak kolorowego źródła many na reinforce');
  }
  const effMana = effectiveAbilityManaCost(state, playerId, ability, cardObject);
  spendMana(state, playerId, effMana, reinforceReqs);
  // Odrzucenie karty to KOSZT (przed stosem) — karta do grobu.
  const graveId = `grave-${state.objectSequence++}`;
  const discarded = moveObjectDirectly(state, cardObject.id, 'graveyard', graveId);
  state.events.push(event('card_discarded', {
    playerId, fromId: cardObject.id, objectId: graveId, cardId: discarded.cardId,
    cost: true, reinforce: true,
  }));
  // Kopia zdolności do kolejki (źródło poleci do grobu — licznik celuje dalej).
  const reinforceAbility = Object.freeze({
    type: 'activated',
    reinforce: Object.freeze({ ...ability.reinforce }),
    effect: Array.isArray(ability.effect) ? Object.freeze(ability.effect.map((e) => Object.freeze({ ...e }))) : Object.freeze({ ...ability.effect }),
    targets: ability.targets ? Object.freeze(ability.targets.map((t) => Object.freeze({ ...t }))) : null,
    cost: Object.freeze({ mana: effMana, colors: Object.freeze([...(ability.cost?.colors ?? [])]) }),
  });
  let chosenTargets = [];
  const targetSpec = ability.targets ?? [];
  if (targetSpec.length > 0) {
    if (!Array.isArray(targets) || targets.length !== targetSpec.length) throw new Error('Nieprawidłowa liczba celów reinforce');
    chosenTargets = validateTargets(state, targetSpec, targets, playerId, cardObject.colors ?? [], cardObject).map((e) => e.id);
  }
  return queueActivatedAbilityToStack(state, {
    playerId, objectId: cardObject.id, abilityIndex,
    ability: reinforceAbility,
    effectSourceId: graveId,
    effectTargets: chosenTargets,
    eventExtra: { reinforce: true },
  });
}

/**
 * Batch 51 (Bloodrush, CR 207.2c — słowo zdolności; wzorzec M166/B reinforce):
 * „{R}, Discard this card: Target attacking creature gets +2/+1 until end of
 * turn.\" Zdolność karty w RĘCE — koszt to mana + ODRZUCENIE karty (przed
 * wejściem zdolności na stos, CR 602.2b/601.2h). Efekt idzie przez STOS z
 * wybranym celem, więc przeciwnik może odpowiedzieć, a cel, który zniknie,
 * sprawia, że efekt fizzluje (CR 608.2b).
 */
function activateBloodrush(state, playerId, cardObject, abilityIndex, ability, targets) {
  if (cardObject.zone !== 'hand') throw new Error('Bloodrush aktywuje się z ręki');
  const bloodrushReqs = colorRequirementsOf(ability.cost);
  if (bloodrushReqs.length > 0 && !canPayColoredCost(state, playerId, bloodrushReqs)) {
    throw new Error('Brak kolorowego źródła many na bloodrush');
  }
  const effMana = effectiveAbilityManaCost(state, playerId, ability, cardObject);
  spendMana(state, playerId, effMana, bloodrushReqs);
  // Odrzucenie karty to KOSZT (przed stosem) — karta trafia do grobu.
  const graveId = `grave-${state.objectSequence++}`;
  const discarded = moveObjectDirectly(state, cardObject.id, 'graveyard', graveId);
  state.events.push(event('card_discarded', {
    playerId, fromId: cardObject.id, objectId: graveId, cardId: discarded.cardId,
    cost: true, bloodrush: true,
  }));
  // Kopia zdolności do kolejki (źródło leci do grobu — efekt i tak się liczy).
  const bloodrushAbility = Object.freeze({
    type: 'activated',
    bloodrush: Object.freeze({ ...ability.bloodrush }),
    effect: Array.isArray(ability.effect) ? Object.freeze(ability.effect.map((e) => Object.freeze({ ...e }))) : Object.freeze({ ...ability.effect }),
    targets: ability.targets ? Object.freeze(ability.targets.map((t) => Object.freeze({ ...t }))) : null,
    cost: Object.freeze({ mana: effMana, colors: Object.freeze([...(ability.cost?.colors ?? [])]) }),
  });
  let chosenTargets = [];
  const targetSpec = ability.targets ?? [];
  if (targetSpec.length > 0) {
    if (!Array.isArray(targets) || targets.length !== targetSpec.length) throw new Error('Nieprawidłowa liczba celów bloodrush');
    chosenTargets = validateTargets(state, targetSpec, targets, playerId, cardObject.colors ?? [], cardObject).map((e) => e.id);
  }
  return queueActivatedAbilityToStack(state, {
    playerId, objectId: cardObject.id, abilityIndex,
    ability: bloodrushAbility,
    effectSourceId: graveId,
    effectTargets: chosenTargets,
    eventExtra: { bloodrush: true },
  });
}

function activateChannel(state, playerId, cardObject, abilityIndex, ability) {
  if (cardObject.zone !== 'hand') throw new Error('Channel aktywuje się z ręki');
  const channelReqs = colorRequirementsOf(ability.cost);
  if (channelReqs.length > 0 && !canPayColoredCost(state, playerId, channelReqs)) {
    throw new Error('Brak kolorowego źródła many na channel');
  }
  const effMana = effectiveAbilityManaCost(state, playerId, ability, cardObject);
  spendMana(state, playerId, effMana, channelReqs);
  // Odrzucenie karty to koszt (CR 207.2c — ability word: „Discard [card]: ...").
  const graveId = `grave-${state.objectSequence++}`;
  const discarded = moveObjectDirectly(state, cardObject.id, 'graveyard', graveId);
  // Audyt PR #41 (B7.2, CR 602.2a): channel to aktywowana zdolność NA STOSIE —
  // szukanie (wybór gracza, resolve_search_choice) następuje przy rozstrzyganiu.
  const channelAbility = Object.freeze({
    type: 'activated',
    channel: Object.freeze({ types: ['Basic', 'Land'] }),
    effect: Object.freeze({ type: '__channel_resolve__' }),
    cost: Object.freeze({ mana: effMana, colors: Object.freeze([...(ability.cost?.colors ?? [])]) }),
  });
  return queueActivatedAbilityToStack(state, {
    playerId, objectId: discarded.id, abilityIndex,
    ability: channelAbility,
    effectSourceId: discarded.id,
    effectTargets: [],
    eventExtra: { channel: true },
  });
}

/**
 * Forecast (CR 702.57, Piercing Rays): zdolność z RĘKI. Koszt: mana +
 * UJAWNIENIE karty (karta zostaje w ręce); tylko w swoim upkeepie, raz na
 * turę. Efekt idzie na stos (CR 602.2a) — przeciwnik może odpowiedzieć.
 */
function activateForecast(state, playerId, cardObject, abilityIndex, ability, targets) {
  if (cardObject.zone !== 'hand') throw new Error('Forecast aktywuje się z ręki');
  if (state.turn?.step !== 'upkeep' || state.turn.activePlayerId !== playerId) {
    throw new Error('Forecast tylko w swoim upkeepie');
  }
  if (state.abilityActivatedThisTurn?.[`${cardObject.id}:${abilityIndex}`]) {
    throw new Error('Forecast tylko raz na turę');
  }
  const forecastReqs = colorRequirementsOf(ability.cost);
  if (forecastReqs.length > 0 && !canPayColoredCost(state, playerId, forecastReqs)) {
    throw new Error('Brak kolorowego źródła many na forecast');
  }
  const effMana = effectiveAbilityManaCost(state, playerId, ability, cardObject);
  spendMana(state, playerId, effMana, forecastReqs);
  // „Only once each turn": zapisujemy aktywację (jak oncePerTurn).
  state.abilityActivatedThisTurn = {
    ...(state.abilityActivatedThisTurn ?? {}),
    [`${cardObject.id}:${abilityIndex}`]: true,
  };
  // Ujawnienie karty (koszt) — wróg widzi, co ujawniono (jawne dane).
  state.events.push(event('card_revealed', {
    playerId, cardId: cardObject.cardId, objectId: cardObject.id, fromHand: true,
  }));
  const forecastAbility = Object.freeze({
    type: 'activated',
    forecast: true,
    effect: Array.isArray(ability.effect) ? Object.freeze(ability.effect.map((e) => Object.freeze({ ...e }))) : Object.freeze({ ...ability.effect }),
    targets: ability.targets ? Object.freeze(ability.targets.map((t) => Object.freeze({ ...t }))) : null,
    cost: Object.freeze({ mana: effMana, colors: Object.freeze([...(ability.cost?.colors ?? [])]) }),
  });
  // Cele: walidacja jak w głównej ścieżce (spójnie z ofertą — L48).
  let chosenTargets = [];
  const targetSpec = ability.targets ?? [];
  if (targetSpec.length > 0) {
    if (!Array.isArray(targets) || targets.length !== targetSpec.length) throw new Error('Nieprawidłowa liczba celów forecast');
    chosenTargets = validateTargets(state, targetSpec, targets, playerId, cardObject.colors ?? [], cardObject).map((e) => e.id);
  }
  return queueActivatedAbilityToStack(state, {
    playerId, objectId: cardObject.id, abilityIndex,
    ability: forecastAbility,
    effectSourceId: cardObject.id,
    effectTargets: chosenTargets,
    eventExtra: { forecast: true },
  });
}

/**
 * Equip (CR 702.6): zapłać koszt equip i załóż equipment na własnego stwora.
 * Szybkość sorcery (faza main aktywnego gracza, pusty stos). Equip może też
 * przełożyć equipment między własnymi stworami (attachEquipmentToCreature
 * przepina obiekt, który już był załączony).
 */
function activateEquip(state, playerId, object, abilityIndex, targets) {
  if (object.zone !== 'battlefield' || !object.equipment) throw new Error('Equip działa tylko na equipment na polu bitwy');
  // M101/B1 (CR 702.6b): „Equip only as a sorcery" — walidacja spójna z ofertą
  // (legalActivatedAbilities). Bez tego execute przyjmowałby komendę spoza
  // okna sorcery, mimo że widok jej nie proponuje.
  const sorceryWindow = state.turn.activePlayerId === playerId
    && ['precombat_main', 'postcombat_main'].includes(state.turn.phase)
    && state.zones.stack.length === 0;
  if (!sorceryWindow) throw new Error('Equip tylko w swoją fazę main przy pustym stosie (CR 702.6b)');
  if (!Array.isArray(targets) || targets.length !== 1) throw new Error('Equip wymaga dokładnie jednego celu');
  // Walidacja celu przy aktywacji (CR 601.2h — przed jakąkolwiek mutacją);
  // przy rozstrzyganiu cel jest rewalidowany (CR 608.2b).
  const target = validateTargets(state, [Object.freeze({ type: 'creature' })], targets, playerId, object.colors ?? [], object)[0];
  if (target.controllerId !== playerId) throw new Error('Equip celuje wyłącznie we własne stwory');
  // Batch 48 (Steelclaw Lance): koszt zalezy od CELU — „Equip Knight {1}"
  // vs „Equip {3}". Ta sama regula co w ofercie (L48: rozjazd = odrzucona
  // komenda, ktora UI wlasnie zaproponowalo).
  const equipTarget = state.objects.get(targets?.[0]);
  const equipForActive = Boolean(object.equipment.equipFor
    && hasCreatureType(equipTarget, object.equipment.equipFor.subtype, state));
  const equipCost = equipForActive
    ? object.equipment.equipFor.equip
    : (object.equipment.equip ?? 0);
  // M257 r3 (uwaga C właściciela, Greatsword of Tyr): koszt equipu bywa
  // KOLOROWY (Oracle: „Equip {W}") — pipy czytamy z WARIANTU obowiązującego
  // dla tego celu (jak oferta, L48). Płatność MUSI respektować pipy —
  // rozjazd oferta/validacja = akceptowane „płatności" dowolną maną.
  // spendMana jest atomowy (CR 601.2h) — nieudana płatność nie zostawia
  // tapniętych źródeł.
  const equipColors = equipForActive
    ? (object.equipment.equipFor.colors ?? [])
    : (object.equipment.colors ?? []);
  spendMana(state, playerId, equipCost, colorRequirementsOf({ colors: equipColors }));
  // Audyt PR #41 (B7.2, CR 602.2a): equip trafia na STOS jako zdolność
  // aktywowana — przeciwnik może odpowiedzieć (np. zniszczyć cel); założenie
  // następuje przy rozstrzyganiu (resolveEquipEntry), a cel nielegalny przy
  // rozstrzyganiu = fizzle (equipment zostaje odłączony). Samo OKNO aktywacji
  // jest sorcery-speed (CR 702.6b — M101/B1).
  const equipAbility = Object.freeze({
    type: 'activated', keyword: 'equip',
    targets: Object.freeze([Object.freeze({ type: 'creature' })]),
    effect: Object.freeze({ type: '__equip_attach__' }),
    // M257 r3: koszt wariantu faktycznie opłaconego (Batch 48 + pipy kolorów).
    cost: Object.freeze({ mana: equipCost, colors: equipColors }),
  });
  return queueActivatedAbilityToStack(state, {
    playerId, objectId: object.id, abilityIndex,
    ability: equipAbility,
    effectSourceId: object.id,
    effectTargets: [target.id],
    eventExtra: { keyword: 'equip' },
  });
}

/**
 * Ninjutsu: wróć nieblokowanego atakującego do ręki właściciela, a kartę
 * z ręki połóż na battlefield tapniętą i atakującą (CR 702.49 w minimalnym
 * wymiarze: okno aktywacji to krok combat_damage przed rozstrzygnięciem).
 */
function activateNinjutsu(state, playerId, cardObject, abilityIndex, ability, attackerId) {
  if (cardObject.zone !== 'hand') throw new Error('Ninjutsu aktywuje się z ręki');
  // M360/B5: okno end_of_combat ze snapshotu (spójnie z ofertą, L48).
  const eocSnapshot = state.turn.step === 'end_of_combat'
    && state.lastCombat?.turn === state.turn.number ? state.lastCombat : null;
  if ((state.turn.step !== 'combat_damage' || !state.combat) && !eocSnapshot
    || state.turn.activePlayerId !== playerId || state.turn.priorityPlayerId !== playerId) {
    throw new Error('Ninjutsu tylko w oknie combat po blokach');
  }
  const attacker = state.objects.get(attackerId);
  if (!attacker || attacker.zone !== 'battlefield' || attacker.controllerId !== playerId || attacker.kind !== 'creature') {
    throw new Error('Nielegalny atakujący do ninjutsu');
  }
  const attackers = state.combat?.attackers ?? eocSnapshot?.attackers ?? [];
  const attackerBlocked = state.combat
    ? state.combat.blockers.has(attackerId)
    : (eocSnapshot.blocked ?? []).includes(attackerId);
  if (!attackers.includes(attackerId) || attackerBlocked) {
    throw new Error('Ninjutsu wymaga nieblokowanego atakującego');
  }
  // M257 r4 (Kappa Tech-Wrecker, „Ninjutsu {1}{G}"): pipy kolorów — spójnie
  // z ofertą (L48). spendMana atomowy (CR 601.2h) — nieudana płatność nie
  // zostawia tapniętych źródeł ani zwrotu atakującego (to następuje dalej).
  spendMana(state, playerId, ability.cost?.mana ?? 0, colorRequirementsOf(ability.cost));
  // Zwrot atakującego do ręki to KOSZT (CR 702.49: „Return an unblocked
  // attacker you control to hand: ...") — następuje przed wejściem zdolności
  // na stos (CR 601.2h). Atakujący znika z combat PRZED zmianą strefy, żeby
  // inwariant combat (odwołania tylko do battlefield) był spełniony w trakcie.
  // M360/B5: w end_of_combat walka już sprzątnięta (combat null) — zwrot
  // do ręki i tak następuje (koszt), tylko nie ma skąd wypisywać.
  if (state.combat) state.combat.attackers = state.combat.attackers.filter((id) => id !== attackerId);
  const handId = `hand-${state.objectSequence++}`;
  moveObjectDirectly(state, attackerId, 'hand', handId);
  // Audyt PR #41 (B7.2, CR 702.49a + 602.2a): ninjutsu to aktywowana zdolność
  // NA STOSIE — karta wchodzi na pole bitwy tapnięta i atakująca przy
  // rozstrzyganiu (po pełnej rundzie passów; przeciwnik może odpowiedzieć
  // instanitem, np. zniszczyć kartę z ręki nie zdąży — ale może kontrować).
  const ninjutsuAbility = Object.freeze({
    type: 'activated', keyword: 'ninjutsu',
    effect: Object.freeze({ type: '__ninjutsu_enter__' }),
    cost: Object.freeze({ mana: ability.cost?.mana ?? 0, colors: Object.freeze([...(ability.cost?.colors ?? [])]) }),
  });
  return queueActivatedAbilityToStack(state, {
    playerId, objectId: cardObject.id, abilityIndex,
    ability: ninjutsuAbility,
    effectSourceId: cardObject.id,
    effectTargets: [attackerId],
    eventExtra: { attackerId },
  });
}
