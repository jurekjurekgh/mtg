import { discardChoiceSeed } from '../protocol/discard-choice.js';
import { divisionChoiceAt } from '../protocol/division-choice.js';
import { battleProtectorId } from './battles.js';
import { chooseDestructionReplacement } from './destruction.js';
import { blockingRequirementCount, combatDamageByToughness, effectiveSubtypes, effectiveSubtypesOnBattlefield, hasCreatureType, hasFlashPermission, isUntapStepLocked, untapChoiceCandidates } from './permanents.js';
import { createGameObject, copyManaValueOf } from './identity.js';
import { assertZone, ZONES, isCardObject } from './zones.js';
import { command, event } from '../protocol/types.js';
import { initialTurn, jumpToStep, nextTurnStep } from './turn.js';
import { createRng } from './rng.js';
import { assertStateInvariants } from './invariants.js';
import { initializeResources, beginTurn, castAuraSpell, castPermanent, convokePaymentSeed, improvisePaymentSeed, legalAuraCasts, playLand, producibleMana, tapLandForMana, canPayColoredCost, canPayColoredCostForOffer, spendMana, spellManaPurpose, turnFaceUpManaPurpose, legalAuraCastsForObject, treasureManaAvailable, canPayMadnessCost, grantManaOnLand } from './resources.js';
import { MANA_COSTS } from '../cards/mana-costs-data.js';
import { RIOT_MODES, riotCountOf, queueRiotEntry, applyRiotOnEntry } from './riot.js';
import { parseManaCost, coloredPipsOf, matchColorRequirements } from './mana-cost.js';
import { allControlledManaSources, getSourceForObject, isActivatedManaAbility, isSingleManualTapColorAbility } from './mana-sources.js';

function hasColorForCardId(state, playerId, cardId, phyrexianPay = 0, purpose = {}, offerUnits = null) {
  const costStr = MANA_COSTS[cardId];
  if (!costStr) return true;
  const parsed = parseManaCost(costStr);
  if (!parsed) return true;
  if (parsed.colored.length === 0 && parsed.hybrid.length === 0 && parsed.phyrexian.length === 0) return true;
  // Kolorowa pula (cz. 7): MtG-castability z UŻYTECZNYCH źródeł (pula + untapped).
  // N: `offerUnits` (manualManaOfferUnits) rozszerza bramkę do many osiągalnej
  // legalną aktywacją o koszcie ręcznym (CR 605.3a) — TYLKO oferta, nie płatność.
  const requirements = coloredPipsOf(cardId, phyrexianPay);
  if (offerUnits != null) return canPayColoredCostForOffer(state, playerId, requirements, offerUnits, null, purpose);
  return canPayColoredCost(state, playerId, requirements, null, purpose);
}
import { attackerBlockPowerRestriction, blockerBlockOnlyKeywordRestriction, blockCandidatePool, blockRequirementCountOf, blockSlotsFor, mustBlockHostCounts, cantBeBlockedFromEquipment, declareAttackers, declareBlockers, attackerSeedDeclarations, blockerSeedAssignments, combatDeclarationView, mandatoryAttackerIds, mandatoryBlockerIds, minimalMandatoryBlocks, rememberClosedCombat, resolveCombatDamage, buildDamageAssignmentView, buildDefaultDamageAssignments, validateDamageAssignment, validateBlockerDamageAssignment, staticAttackPreventionOf } from './combat.js';
import { targetChoiceSeed, dividedDamageChoice, optionalSpellEffectChoices, castSpell, castCleave, legalSpellCasts, legalCleaveCasts, plotCard, suspendCard, warpCard, resolveTopOfStack, resolveRiotEntry, finishPendingSpell, resumeSuspendedSpell, castEscape, resolveEscapeExile, legalEscapeCasts, declareDelveCast, resolveDelveExile, delveExileLimit, affordableDelveCounts, castFlashback, legalFlashbackCasts, castAdventure, legalAdventureCasts, castAdventureCreature, legalAdventureCreatureCasts, effectiveSpellManaCost, legalTargetCandidates, validateTargets, castMadnessSpell, legalModeCasts, legalXCostCasts, legalFireballCasts, validateVariableTargets, validateFireballTargets, validateDamageDivision } from './spells.js';
import { legalActivatedAbilities, legalManaAbilities, manualManaOfferUnits, activateAbility, performActivation } from './abilities.js';
import { attachmentRestrictions, deathZoneFor, wardAmountOf, clearMarkedDamage, clearStatModifiers, creatureCantBlock, effectiveAbilities, effectiveKeywords, effectivePower, effectiveToughness, grantBasicLandTypeUntilEndOfTurn, grantKeywordsUntilEndOfTurn, grantedStatBonus, hasTemporaryCantBlock, staticAbilityIsActive, markDamage, modifyStats, transformedCharacteristics, turnFaceUp, untapObject, activatableAbilities, entersTappedNow } from './permanents.js';
import { addCounter, removeCounter, hasCounter } from './counters.js';
import { runStateBasedActions, sacrificeFinishedSagas, stateBasedActionsOpen, tryRegenerate } from './state-based.js';
import { applyDayNightAtTurnStart, applyDeferredTriggerEffects, resolveDelayedReanimate, graveyardCardTypeCount, processTriggers, queueTriggerToStack, flushDeferredResolutionTriggers, fireWardTriggers, triggerTargetDecisionPending, legalTriggerTargetCandidates, triggerTargetCandidates, triggerConditionHolds, triggerSourceZoneResolvable, eventIsCreatureDeath } from './triggers.js';
import { moveObjectDirectly, removeFromCombat } from './objects.js';
import { detachAttachmentsFromHost, effectiveProtectionFromColors, effectiveProtectionQualities, isLegalAuraHost, isLegalAuraPlayerHost } from './attachments.js';
import { createBattlefieldToken, elseEffectSummary, nextCopyNumber, TREASURE_TOKEN_EFFECT } from './tokens.js';
import { queueSearchChoice, emitReflexiveSearch, dealNonCombatDamage, librarySearchMatches, revealTopGainLife, enterChosenUndercityRoom, resolveCraftExileOutcome, returnPermanentFromGraveyardOutcome, resolveDamageAmount, resolvePumpDelta } from './effects.js';
import { changeLife, recordCardDrawn, payEnergyCounters } from './players.js';
import { shuffle } from './shuffle.js';
import { applyRoomTargetChoice, applyEffect, applyEnterCounters, drawPlayerCards, manifestCardFaceDown, counterStackObject, shouldAutoDiscard, discardCardsForced } from './effects.js';
import { nextTimestamp } from './timestamps.js';
import { carryImpulseWindow, hasFreeCastStamp, isImpulseWindowLive, warpTurnReached, canPlayByImpulseFromExile } from './impulse-window.js';
import { canCastByLinkedExilePermission } from './linked-exile-cast.js';

/**
 * Limit ofert „odłóż N kart na spód” przy mulliganie londyńskim (M119/Z3).
 * Lekcja L19: każda enumeracja kombinacyjna dostaje cap w dniu narodzin.
 *
 * M304 (klin znaleziony Żywym Testerem): cap musi pokrywać PEŁNĄ przestrzeń
 * decyzji, inaczej legalne wybory nie mają komendy i kreator milczy. Ręka po
 * mulliganie ma ≤7 kart, więc maksimum podzbiorów to C(7,3)=C(7,4)=35 —
 * poprzednie 32 obcinało 3 kombinacje przy 4. mulliganie (i tyleż przy 3.).
 */
// Zgłoszenie F: brak limitu wariantów mulligana (dawniej cap 35).

/**
 * Stabilny klucz tożsamości komendy — do deduplikacji oferty (M125/A).
 * Dwie komendy są tą samą DECYZJĄ, gdy mają identyczny typ i identyczne pola,
 * niezależnie od kolejności kluczy w literale obiektu.
 */
function commandIdentityKey(cmd) {
  if (!cmd || typeof cmd !== 'object') return String(cmd);
  const keys = Object.keys(cmd).sort();
  return JSON.stringify(keys.map((k) => [k, cmd[k]]));
}

// M203/2: klasyfikacja intencji efektu mieszka w `effect-intent.js` (wspólne
// źródło dla game-state.js i spells.js, bez cyklu importów). Import lokalny
// + re-eksport zachowuje dotychczasowy kontrakt importu z tego modułu.
import {
  HOSTILE_TRIGGER_TARGET_EFFECTS,
  triggerEffectIsHostile,
  triggerTargetDebuffOf,
  triggerTargetPowerPumpOf,
  triggerTargetRemovesTargetOf,
  triggerTargetEffectFriendly, triggerTargetEvasionGrantOf,
  triggerTargetDamageEffectOf,
} from './effect-intent.js';

export { HOSTILE_TRIGGER_TARGET_EFFECTS, triggerEffectIsHostile, triggerTargetDebuffOf, triggerTargetPowerPumpOf, triggerTargetRemovesTargetOf, triggerTargetEffectFriendly, triggerTargetEvasionGrantOf, triggerTargetDamageEffectOf };

// Re-eksport niskopoziomowych API dla kompatybilności istniejących konsumentów.
export { moveObjectDirectly, changeLife };

/**
 * Minimalny autorytatywny stan gry. Stan jest przechowywany wyłącznie tutaj;
 * widoki i kontrolery dostają kopie projekcji.
 */
export function createGameState({ seed, players }) {
  if (!Number.isInteger(seed) || !Array.isArray(players) || players.length < 2) {
    throw new TypeError('Gra wymaga całkowitego seeda i co najmniej dwóch graczy');
  }
  const ids = players.map((p) => p.id);
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) throw new TypeError('Gracze muszą mieć unikalne id');
  // M257-r5b/B (uwaga z testów): „Gracz zawsze zaczyna. Czy to kto zaczyna
  // nie powinno być losowe?” — rzut monetą z seeda (deterministyczny,
  // ADR 0005; 1v1 = 50/50). Reguły CR 103.8/103.4 czytały players[0]
  // na sztywno — teraz są przymocowane do `starterId`.
  const starterId = ids[Math.floor(createRng(seed)() * ids.length)];
  const state = {
    seed,
    starterId,
    players: players.map((p) => ({ id: p.id, name: p.name ?? p.id, life: 20, commanderCasts: 0, speed: 0, enduringStory: false })),
    turn: initialTurn(starterId),
    objects: new Map(),
    zones: Object.fromEntries(ZONES.map((zone) => [zone, []])),
    events: [],
    commands: [],
    status: 'active',
    winnerId: null,
    combat: null,
    // CR 104.4b: gdy wszyscy pozostali gracze przegrywają JEDNOCZEŚNIE, partia
    // kończy się remisem — nie ma zwycięzcy (winnerId zostaje null).
    isDraw: false,
    objectSequence: 0,
    // Liczba czarów rzuconych w bieżącej i poprzedniej turze (transform
    // wilkołaków: „if no spells were cast last turn"). Liczone są wszystkie
    // zagrania niebędące landami (stwory + instants + sorceries).
    spellsCastThisTurn: 0,
    // M68/M49 (daybound/nightbound, CR 732.1 + 502.2; wydanie CR 2026-11-06 —
    // dzień/noc to sekcja 732, akcja stanowa w untapie 502.2): GLOBALNY
    // znacznik dnia/nocy — jak inicjatywa; null = nieustalony. Zmiana to
    // turn-based action na początku tury (applyDayNightAtTurnStart), nie
    // przy rzucie ani w upkeep.
    dayNight: null,
    // Czary poprzedniej tury PER GRACZ (CR 732.2b: poprzedni aktywny).
    lastTurnSpellsCastByPlayer: {},
    // Liczba rzutów PER GRACZ w bieżącej turze (Illvoi Operative: „your
    // second spell each turn"). Naliczana w skanie zdarzeń rzutu
    // (triggers.js — każde zdarzenie skanowane raz), zerowana z turą.
    spellsCastThisTurnByPlayer: {},
    lastTurnSpellsCast: 0,
    // Oczekująca decyzja scry (CR 701.22a): kto i jakie karty (w kolejności od
    // wierzchu) przegląda. Blokuje bieg gry do komendy resolve_scry.
    pendingScry: null,
    // Oczekująca decyzja surveil (CR 701.25, Curate): jak scry, ale wybór
    // dotyczy liczby kart do grobu (reszta zostaje na wierzchu). Blokuje grę
    // do komendy resolve_surveil.
    pendingSurveil: null,
    // Niedokończone rozstrzyganie czaru wstrzymane przez blokującą decyzję
    // (surveil/scry/clash w środku listy efektów): { stackId, effects } —
    // pozostałe efekty dokończy komenda resolve_*, zanim czar opuści stos
    // (Curate: „Surveil 2, then draw a card").
    pendingSpell: null,
    // Oczekujące decyzje clash (CR 701.30): kto i którą kartę (wierzch/spód)
    // odkłada. Wpis: { choices: [playerId…], cards: {playerId: objectId|null},
    // won, returnToHandOnWin, restorePriorityTo }. Blokuje grę do
    // resolve_clash_choice; po ostatniej decyzji dokańcza wstrzymany czar.
    pendingClash: null,
    // Kolejka oczekujących wyborów celu pokoju lochu (M24): pokoje
    // Undercity z „target creature"/„target player"/wyborem stwora
    // z odsłoniętych kart kolejkują decyzję dla właściciela venture.
    // Wpis: { playerId, room, roomName, kind, effectType, params,
    // candidateIds, cards, restorePriorityTo }. Blokuje grę do
    // resolve_room_target (jak pendingBackups).
    pendingRoomTargets: [],
    // M190/B: wybór ścieżki w lochu (CR 309.4) — blokująca decyzja gracza.
    pendingUndercityRoute: null,
    // M191/Batch 46 (fabricate, CR 702.123): wybór licznik ALBO tokeny.
    pendingFabricate: null,
    // Batch 22: oczekująca decyzja proliferate (CR 701.34, Courage in
    // Crisis). Gracz wybiera DOWOLNĄ liczbę permanentów i/lub graczy
    // (z licznikami) — każdy dostaje po +1 do każdego typu licznika
    // już obecnego. Wpis: { playerId, sourceId, sourceCardId,
    // candidateIds, restorePriorityTo }. Blokuje grę do
    // resolve_proliferate (jak pendingSurveil).
    pendingProliferate: null,
    // Batch 22: oczekująca decyzja reveal + reorder (Stomping Slabs,
    // CR 701.20e + 401.2): kto przegląda wierzchnie N kart biblioteki
    // i układa je na spodzie w DOWOLNEJ kolejności. Wpis:
    // { playerId, sourceId, sourceCardId, cardIds, amount,
    // restorePriorityTo }. Blokuje grę do resolve_reveal_order.
    pendingRevealOrder: null,
    // Batch 22: oczekująca decyzja celu damage z named-revealed
    // (Stomping Slabs po reveal, jeśli w reveal było „Stomping
    // Slabs" — 7 dmg do dowolnego celu). Decyzja gracza wskazująca
    // ofiarę. Wpis: { playerId, sourceId, amount, candidateIds,
    // restorePriorityTo }.
    pendingDamageTarget: null,
    // M116 (Cuombajj Witches): drugi cel zdolności wskazuje PRZECIWNIK.
    pendingOpponentTarget: null,
    // M146 (suspend, Mindstab): jednorazowa decyzja po zdjęciu ostatniego
    // licznika czasu — rzuć czar za darmo albo zostaw w exile na stałe.
    // Wpis: { playerId, objectId, cardId, restorePriorityTo }.
    pendingSuspendCast: null,
    pendingReboundCast: null,
    // Batch 22: oczekująca decyzja modalnego triggera (Etherwrought Page
    // upkeep "choose one"). Gracz wybiera tryb (modeIndex), a efekty
    // wybranego trybu są aplikowane jak zwykły efekt triggera.
    // Wpis: { playerId, sourceId, sourceCardId, ability, modes,
    // extra, restorePriorityTo }.
    pendingModalTrigger: null,
    // Audyt #168/A-2: statyczny wybór riot podczas rozstrzygnięcia czaru,
    // zanim ten wejdzie na pole bitwy (NIE trigger ETB ani nowe okno odpowiedzi).
    pendingRiotChoice: null,
    pendingLookTopN: null,
    // Manifest Dread (DSK): blokująca decyzja — którą z 2 kart z wierzchu
    // zmanifestować (druga do grobu). resolve_manifest_dread.
    pendingManifestDread: null,
    pendingSatyrLook: null,
    // M158/Batch 39 (Invasion of the Giants II): opcjonalne ujawnienie karty
    // podtypu z ręki (Giant) za 2 obrażenia przeciwnika. Wpis:
    // { playerId, cardIds, amount, sourceId, restorePriorityTo }.
    pendingRevealChoice: null,
    // M158/Batch 39 (Invasion of the Giants III): rabat na NASTĘPNY czar
    // podtypu w tej turze ("The next Giant spell you cast this turn costs
    // {2} less"). Wpisy: { playerId, amount, subtype }.
    pendingSpellDiscounts: [],
    // M158/Batch 39 (Revolutionist, CR 702.35): jednorazowa decyzja rzutu za
    // koszt madness po odrzuceniu karty z madness do exile.
    // Wpis: { playerId, objectId, cardId, restorePriorityTo }.
    pendingMadnessCast: null,
    madnessBatchTriggerIds: [],
    pendingTriggerOrder: null,
    pendingDeathTriggerBatch: null,
    // A106/A107: ogłoszenia Ward zebrane w trakcie umieszczania zwykłej partii.
    pendingWardAnnouncements: null,
    // CR 702.35a/603.3: oczekujące triggery madness po odrzuceniu;
    // na stos trafiają po dokończeniu sekwencji, a decyzja przy ich rozstrzyganiu.
    madnessQueue: [],
    // M166/D (Inferno Titan): kwoty podziału obrażeń między wybrane cele.
    pendingDamageDivision: null,
    // M174/E (Halo Forager): decyzja „zapłać {X} i rzuć instant/sorcery
    // MV=X z DOWOLNEGO grobu za darmo" (exile zamiast grobu po rozstrzygnięciu).
    pendingGraveFreeCast: null,
    // Batch 57/B6a (Baral and Kari Zev): „your first instant or sorcery spell
    // each turn" — licznik per gracz; decyzja darmowego rzutu z ręki.
    pendingHandFreeCast: null,
    instantSorceryCastThisTurnByPlayer: {},
    // Vaan, Street Thief (FIN): jednorazowa decyzja „rzuć wyegzilowaną kartę
    // TERAZ (ignorując timing — zdolność jest jeszcze na stosie) albo zrezygnuj
    // → stwórz token Treasure" (resolve_exile_cast).
    pendingExileCast: null,
    pendingEpicExperiment: null,
    // Batch 24 (Willbender): oczekująca decyzja zmiany celu czaru na stosie
    // (resolve_redirect_choice) — jak pendingDamageTarget.
    pendingRedirectChoice: null,
    // Benevolent Blessing (CMR): choose color for protection
    pendingEscapeExile: null,
    pendingDelveExile: null,
    pendingColorChoice: null,
    // Fertile Thicket (BFZ): ETB reveal top 5, choose basic land for top
    pendingFertileThicket: null,
    // Springbloom Druid (MH1): ETB sacrifice land → search 2 basic lands
    pendingSpringbloom: null,
    pendingIndex: null,
    // M67 (Batch 27, Force Away): ferocious „you may draw a card. If you do,
    // discard a card" — decyzja tak/nie przy rozstrzyganiu czaru.
    pendingOptionalDraw: null,
    // M69 (Batch 28): Exploit (Silumgar Butcher) — opcjonalne poświęcenie
    // przy wejściu (resolve_exploit_choice) i Dreams of Steel and Oil —
    // reveal ręki + wybór z ręki i z grobu (resolve_reveal_exile_*).
    pendingExploits: [],
    pendingRevealExile: null,
    // M66 (R): rozdzielanie obrażeń combat (CR 510.1c/d) — wielu blokerów
    // albo trample; ustawiane przez resolveCombatDamage, rozstrzygane
    // resolve_damage_assignment (wizard u gracza, default u botów).
    pendingDamageAssignment: null,
    // M202/odznaka #3 (CR 616.1): wybór efektu zastępczego — tarcza albo regeneracja.
    pendingReplacementChoice: null,
    // Benevolent Blessing: choose color on aura entry
    pendingColorChoice: null,
    // Flaga z efektu clash (Release the Ants): wygrany czar wraca do ręki
    // właściciela zamiast do grobu (rozstrzyga resolveTopOfStack).
    pendingSpellReturnToHand: false,
    // Oczekująca decyzja odrzucenia (Temat 4 — CR 701.9b „discard a card"):
    // decider to gracz, który WYBIERA karty z ręki do odrzucenia — koszt
    // (Goblin Picker, Plague Reaver — kontroler) albo efekt (Dementia Bat —
    // cel, Evangel — kontroler). Wpis: { playerId, count, handIds, purpose:
    // 'cost'|'effect', sourceCardId, restorePriorityTo }.
    pendingDiscardChoice: null,
    // Oczekująca decyzja „put a card from your hand on top of your library\"
    // (Chittering Rats — cel wybiera kartę z własnej ręki).
    // Wpis: { playerId, handIds, sourceCardId, restorePriorityTo }.
    pendingHandTopChoice: null,
    // Wstrzymana aktywacja zdolności z kosztem-discard (Goblin Picker,
    // Plague Reaver): po dokończeniu wyborów resolve_discard_choice wykonuje
    // pozostałe koszty i efekty. Wpis: { playerId, objectId, abilityIndex,
    // attackerId, targets, xValue, crewCreatureIds }.
    pendingAbilityActivation: null,
    // Oczekująca decyzja wyboru podstawowego typu landa (Unstable Frontier,
    // CR 305.7): { playerId, targetId, restorePriorityTo } — resolve_land_type_choice.
    pendingLandTypeChoice: null,
    // M177/D (Vanish from Sight): decyzja WŁAŚCICIELA celu — wierzch/spód biblioteki.
    pendingLibraryPlacement: null,
    // Oczekująca decyzja szukania w bibliotece (Temat 6 — „you may search
    // your library for ...": gracz wybiera KARTĘ albo rezygnuje (fail to
    // find, CR 701.23b). Wpis: { playerId, qualifier, destination,
    // entersTapped, sourceCardId, emitter, restorePriorityTo }.
    pendingSearchChoice: null,
    // Oczekująca decyzja „zapłać albo poświęć" (Rupture Spire, Temat 7):
    // { playerId, amount, sourceId, restorePriorityTo } — resolve_pay_or_sacrifice.
    pendingPayOrSacrifice: null,
    // Oczekująca decyzja opcjonalnej płatności triggera (Panic Spellbomb,
    // Zoraline — Temat 8): „you may pay ... When you do, ...". Wpis:
    // { playerId, sourceId, ability, targetId|null, extra, restorePriorityTo,
    // requiresTargetDecision } — Zoraline po zapłacie kolejkuje decyzję CELU.
    pendingOptionalPay: null,
    // Batch 44 (Frightful Delusion, CR 601.2 „unless"): „Counter target spell
    // unless its controller pays {1}. That player discards a card." —
    // { playerId (kontroler celowanego czaru), targetId, amount, sourceId,
    // sourceCardId, restorePriorityTo }; po decyzji gracz odrzuca kartę.
    pendingCounterPay: null,
    // M258/F3 (ward, CR 702.21): decyzja blokująca „dopłać {N} albo czar/zdolność
    // celująca w permanent z ward zostaje skontrowana".
    pendingWardPay: null,
    // Kolejka decyzji CELU triggera (Temat 2 — CR 603/115.1b): kontroler
    // wybiera cel zamiast deterministycznego findTriggerTarget (Forge Devil,
    // Kor Sanctifiers, Jill, Puppeteer Clique, Greatsword itd.). Wpis:
    // { playerId, sourceId, cardId, ability, candidates, allowNone,
    // fixedTargetIds, extra, restorePriorityTo }. Blokuje grę do
    // resolve_trigger_target (jak pendingDeliriumTargets/pendingMentorTargets).
    pendingTriggerTargets: [],
    // Mulligan londyński (CR 103.4): kolejka graczy czekających na decyzję
    // o ręce otwarcia (setupGame). Wpis = id gracza; mulliganCounts[playerId]
    // = liczba wykonanych mulliganów (N kart na spód przy następnym).
    pendingMulligans: [],
    mulliganCounts: {},
    // Oczekująca decyzja odłożenia N kart na spód po mulliganie (CR 103.4):
    // { playerId, count, handIds, restorePriorityTo } — resolve_mulligan_bottom_choice.
    pendingMulliganBottom: null,
    // M431 (CR 502.3): oczekujący wybór kontrolera w kroku odkręcania —
    // { playerId, candidateIds }, rozstrzygany komendą `resolve_untap_choice`
    // (oferta = walidacja, fingerprint, priorytet). Jeden klucz — drugi
    // wpis w tym samym obiekcie był martwy (wygrywa ostatni).
    pendingUntapChoice: null,
    // Oczekująca decyzja „you may" triggera BEZ celu (Angel's Feather —
    // „you may gain 1 life"): tak/nie (resolve_optional_trigger_choice).
    // Wpis: { playerId, sourceId, ability, extra, restorePriorityTo }.
    pendingOptionalTrigger: null,
    // Oczekująca decyzja Moonlit Meditation (Temat 9 — „you may instead
    // create that many tokens that are copies..."). Wpis: { playerId,
    // sourceId, enchantedId, effect, sourceObjectId, targets, restorePriorityTo }.
    pendingMoonlitChoice: null,
    // Oczekująca decyzja poświęcenia „of their choice\" (Grave Exchange):
    // cel — gracz, który ma poświęcić stwora własnego wyboru. Wpis:
    // { playerId, candidateIds, restorePriorityTo }. Blokuje grę do
    // resolve_sacrifice_choice (jak scry/surveil).
    pendingSacrifice: null,
    // Inicjatywa (CR 727): id gracza, który ją posiada (null = nikt). Kto ją
    // obejmuje po raz pierwszy, zagłębia się w Podziemia; posiadacz venture'uje
    // też na początku swojego upkeepu. Postęp lochu: undercityProgress[player].
    initiativePlayerId: null,
    undercityProgress: {},
    // „You descended this turn" (CR 700.x, Canonized in Blood): czy permanent
    // card wpadł do grobu gracza w bieżącej turze (z dowolnej strefy).
    // Zerowane przy zmianie tury, jak cardsDrawnThisTurn.
    descendedThisTurn: {},
    // „If a card left your graveyard this turn” (Living History): per-owner
    // fact, reset at the start of each turn and marked at the central zone mover.
    cardsLeftGraveyardThisTurn: {},
    // Kolejka oczekujących decyzji backup (CR 702.165): źródło stwora, który
    // wszedł, kontroler i parametry. Blokuje grę do komend resolve_backup
    // (po jednej na wpis — jak pendingScry, ale decyzje mogą się kolejkować,
    // gdy kilka stworów z backup wejdzie w tej samej sekwencji).
    // Wpis: { playerId, sourceId, cardId, counters, grantKeywords,
    // restorePriorityTo } — decydent przejmuje priorytet na czas wyboru.
    pendingBackups: [],
    // Ile kart każdy gracz dobrał w bieżącej turze (Evangel of Synthesis:
    // „as long as you've drawn two or more cards this turn"). Zerowane przy
    // zmianie tury, jak spellsCastThisTurn.
    cardsDrawnThisTurn: {},
    // Ile życia każdy gracz ZYSKAŁ w bieżącej turze (Ulna Alley Shopkeep —
    // Infusion: „as long as you gained life this turn"). Zerowane przy
    // zmianie tury, jak cardsDrawnThisTurn.
    lifeGainedThisTurn: {},
    // Którzy gracze zaatakowali stworem w bieżącej turze (Raid, CR 207.2c /
    // CR 508.1 / ruling Arrow Storm 2024-11-08: pamięta nawet po śmierci atakującego).
    playersAttackedThisTurn: {},
    // Aktywowane w bieżącej turze zdolności z limitem „activate only once
    // each turn" (Snarling Wolf): klucz `${objectId}:${abilityIndex}` → true.
    // Zerowane przy zmianie tury, jak cardsDrawnThisTurn.
    abilityActivatedThisTurn: {},
    // „This ability triggers only once each turn\" (Nanoform Sentinel) —
    // klucz `objectId:abilityIndex` → true; zerowane przy zmianie tury.
    triggerFiredThisTurn: {},
    // M359 (brąz II, CR 514.3/514.3a): indeks w state.events, od którego
    // liczy się aktywność stosu bieżącego cleanupu. Ustawiany przy KAŻDYM
    // wejściu w cleanup (także w kolejny z pętli 514.3a); null przed
    // pierwszym cleanupem gry (skan od 0 = nad-otwarty, bezpieczny kierunek).
    cleanupActivityFromEvent: null,
    // Oczekująca decyzja poświęcenia Food (Insatiable Appetite):
    // blokująca decyzja jak scry/surveil.
    pendingFoodChoice: null,
    // Oczekująca decyzja amass z wieloma armiami (CR 701.47): gracz wybiera,
    // która Army dostaje liczniki. Wpis: { playerId, armyIds, amount, subtype,
    // restorePriorityTo } — resolve_amass_choice.
    pendingAmass: null,
    // Oczekująca decyzja Discover (Geological Appraiser):
    // rzuć bez kosztu many albo weź do ręki; reszta na spód.
    pendingDiscover: null,
    // Oczekująca decyzja Craft (Lodestone Needle): wybór artefaktu do
    // wygnania wraz ze źródłem przed transformacją.
    pendingCraftExile: null,
    // Audyt PR #130 (znalezisko D, CR 303.4f): wybór gospodarza aury
    // wracającej z grobu, gdy legalnych gospodarzy jest więcej niż jeden.
    pendingAuraHost: null,
    // Oczekująca decyzja Explore (Guidestone Compass):
    // wierzch albo grób karty (po +1/+1 na stworze).
    pendingExplore: null,
    // Oczekująca decyzja „put a multicolored creature card from your hand onto
    // the battlefield" (Dragon Arch): gracz wybiera, którego wielokolorowego
    // stwora z ręki położyć na pole bitwy (albo żadnego — „you may").
    pendingHandCreature: null,
    // Kolejka decyzji devour (CR 702.82, Gorger Wurm): przy wejściu stwora
    // z devour kontroler może poświęcać swoje INNE stwory jeden po drugim —
    // każdy resolve_devour_choice{targetId} poświęca i dokłada devour.counters
    // liczników +1/+1 na źródło; resolve_devour_choice{done:true} kończy.
    // Wpis: { playerId, sourceId, counters, candidateIds, restorePriorityTo }.
    pendingDevours: [],
    // Odłożone triggery wejścia stwora z devour (CR 702.82a — devour to
    // ZASTĘPCZY efekt: liczniki są na permanencie zanim odpali się jakikolwiek
    // trigger ETB). Decyzja jest blokująca, więc triggery wejścia czekają na
    // opróżnienie pendingDevours i odpala je processTriggersScan. Wpis:
    // { objectId, cardId, enteredTapped }.
    pendingDevourEtbs: [],
    // Kolejka decyzji endure (TDM — Kin-Tree Nurturer): „endures N" to wybór
    // gracza: N liczników +1/+1 na źródle ALBO token Spirit N/N biały.
    // Wpis: { playerId, sourceId, counters, restorePriorityTo }.
    pendingEndures: [],
    // Kolejka decyzji celu delirium (Fear of Burning Alive): trigger
    // „whenever a source you control deals noncombat damage to an opponent"
    // celuje w stwora kontrolowanego przez poszkodowanego gracza — wybór
    // należy do kontrolera triggera (nie do poszkodowanego). Wpis:
    // { playerId, sourceId, amount, opponentId, candidateIds, restorePriorityTo }.
    pendingDeliriumTargets: [],
    // Oczekujące wybory celu triggera mentora (CR 702.134, Boros Challenger):
    // wpisy jak przy delirium (playerId/sourceId/candidateIds + snapshot
    // siły źródła), rozstrzygane komendą resolve_mentor_target.
    pendingMentorTargets: [],
    // Oczekująca decyzja „put any number of target creature cards from your
    // graveyard on top of your library" (Forever Young): sekwencyjny wybór —
    // resolve_graveyard_top_choice{targetId} przenosi kartę na wierzch (ostatni
    // wybór ląduje najwyżej); resolve_graveyard_top_choice{done:true} kończy
    // i dokańcza wstrzymany czar (pendingSpell — „Draw a card.").
    // Wpis: { playerId, candidateIds, restorePriorityTo }.
    pendingGraveyardToTop: null,
    // Oczekująca decyzja prawa legend (CR 704.5j): state-based wykryło
    // duplikaty legendarnych permanentów o tej samej nazwie pod jednym
    // kontrolerem — właściciel wybiera resolve_legend_choice{keepId}, który
    // zostaje; pozostałe idą do grobu („dies" odpala się normalnie, bo
    // prawo legend kładzie obiekt do grobu Z BITWISKA, CR 700.4).
    // Wpis: { playerId, name, candidateIds, restorePriorityTo }.
    pendingLegendChoice: null,
    // Opóźnione triggery (CR 603.7): zaplanowane zdarzenia, które odpalą się
    // w przyszłym kroku (Puppeteer Clique: „at the beginning of your next end
    // step, exile it"). Wpis: { type, objectId, playerId, armedOnTurn }.
    delayedTriggers: [],
    // Inspire Awe: „Prevent all combat damage this turn except by enchanted/enchantment creatures" — flag do cleanup.
    preventCombatExceptEnchanted: false,
    // Batch60 (Revealing Wind): zwykła mgła — „Prevent all combat damage
    // that would be dealt this turn" (reset w cleanup, jak Inspire Awe).
    preventAllCombatDamage: false,
    // Batch60 (Revealing Wind): PRYWATNA wiedza o zakrytych kartach —
    // objectId → [viewerId]. „You may look at…" nie odsłania
    // kart przeciwnikowi, więc pamięć jest per-widz, nie eventem z nazwami.
    // Trwa między turami (raz zobaczone = zapamiętane); wpis dla obiektu,
    // który opuścił stół albo się obrócił, jest martwy i nieszkodliwy.
    faceDownKnownBy: {},
    // Prewencja obrażeń „prevent all damage that would be dealt to ... this
    // turn\" (Ethersworn Shieldmage, CR 614 w minimalnym wymiarze): lista
    // generycznych filtrów celu ({ typesInclude, isCreature }); markDamage
    // kasuje obrażenia spełniające filtr, a cleanup czyści tę listę.
    preventDamageThisTurn: [],
    // Tarcze prewencji „prevent the next N damage ... this turn" (Withstand,
    // CR 615 w minimalnym wymiarze): { targetId, remaining } — cel to gracz
    // albo obiekt; zużywane przez preventDamageTo, czyszczone w cleanup.
    damageShields: [],
    // Tarcze regeneracji (CR 701.19): id obiektów z aktywną „regeneracją"
    // („the next time it would be destroyed this turn"). Zużywane przez
    // tryRegenerate (SBA/efekty destroy), czyszczone w cleanup.
    regenerationShields: [],
    // Flaga „can't be regenerated this turn" (Rage of Purphoros: „It can't
    // be regenerated this turn.", CR 701.19a w minimalnym wymiarze) — id
    // obiektów zablokowanych przed regeneracją do końca tury. Ustawiana
    // efektem `cant_be_regenerated_this_turn`, sprawdzana w tryRegenerate
    // (SBA) i destroy_permanent; czyszczona w cleanup razem z
    // regenerationShields.
    cantBeRegeneratedThisTurn: [],
    // M177/A (Agate Assault): id permanentów „if it would die this turn,
    // exile it instead” — czyszczone w cleanup.
    exileIfDiesThisTurn: [],
    gainLifeIfDiesThisTurn: [],
    // Batch 59 (Kumano's Blessing): pary {objectId, sourceId} obrażeń zadanych
    // w tej turze — na tej podstawie `deathZoneFor` wie, czy ofiarę zabiły
    // obrażenia ZACZAROWANEGO stwora („dealt damage by … this turn”).
    // Czyszczone w cleanup razem z pozostałymi efektami „this turn”.
    damageSourcesThisTurn: [],
    // Animacje z linkiem do źródła (Skilled Animator — „as long as this
    // creature remains on the battlefield"): wpisy { sourceId, targetId };
    // cofane przy odejściu źródła z pola bitwy (objects.js).
    linkedAnimations: [],
    // Ostatnia płatność many (wpisuje spendMana): { playerId, amount,
    // treasure } — castPermanent czyta ją, żeby na permanencie zapisać, ile
    // many ze Skarba wydano na jego rzut (Marut).
    lastManaSpend: null,
    // Morbid (Caravan Vigil): czy JAKIKOLWIEK stwór zginął w tej turze.
    creatureDiedThisTurn: false,
    // Landfall (Mysteries of the Deep): ile lądów weszło pod kontrolę gracza
    // w tej turze (klucz = playerId). Zerowany przy zmianie tury.
    landEnteredThisTurn: {},
    // Bloodthirst (CR 702.54a — Gorehorn Minotaurs): który gracz DOSTAŁ
    // obrażenia w tej turze. Klucz = playerId ODBIORCY (nie źródła!). Zerowany
    // przy zmianie tury. Warunek wejścia brzmi „if an OPPONENT was dealt damage
    // this turn" — podmiotem jest odbiorca, a kontroler źródła nie ma
    // znaczenia (M12 FAQ 2011-05-25: „It doesn't matter who controlled the
    // source of the damage dealt to your opponent").
    damageTakenByPlayerThisTurn: {},
    // Speed (DFT „Start your engines!", Batch 24 — Glitch Ghost Surveyor):
    // speed gracza (0..4); speedIncreasedThisTurn pilnuje „increases once on
    // each of your turns" (raz na turę aktywnego gracza).
    speedIncreasedThisTurn: {},
    // Ciągłe efekty „do końca tury" (Hysterical Blindness -4/-0, Turn the
    // Tide -2/-0, Angel of the Dawn +1/+1 vigilance, Your Temple indestructible):
    // wpisy { controllerId, opponent, power, toughness, keywords } — czytane
    // przy KAŻDYM odczycie statystyk, więc dotyczą także stworów wchodzących
    // PO rozstrzygnięciu (CR 611.2c — efekty trwałe do końca tury stosują
    // się do obiektów wchodzących później). Poprzednio buff aplikowano tylko
    // do stworów obecnych w chwili rozstrzygnięcia (bug złotej odznaki).
    untilEndOfTurnBuffs: [],
    // D4b (CR 613.7): monotoniczny licznik znaczników czasu efektów ciągłych
    // (timestamps.js) — kolejność stosowania efektów w obrębie warstwy.
    timestampSeq: 0,
    // M109 (Spare from Evil): ochrona przed JAKOŚCIĄ do końca tury.
    untilEndOfTurnProtections: [],
    // Zgłoszenie właściciela B1 (2026-09-10): opóźnione zdolności triggerowane
    // „do końca tury", których ŹRÓDŁO może zniknąć z pola bitwy (Saga
    // poświęcona po ostatnim rozdziale — CR 704.5s; ruling WotC 2025-04-04:
    // zdolność rozdziału III „may trigger multiple times during the turn,
    // even though Rediscover the Way will likely no longer be on the
    // battlefield"). Grant trzymany w obiekcie (abilityGrants) ginął razem
    // z poświęconą Sagą (CR 400.7 — w nowej strefie to nowy obiekt), a skan
    // triggerów czyta wyłącznie pole bitwy. Wpisy:
    // { cardId, sourceId, controllerId, armedOnTurn, trigger, effect }.
    turnAbilityGrants: [],
    moonlitUsedThisTurn: {},
    // „You may have this enter as a copy" — decyzja gracza (Jwari).
    pendingEnterAsCopy: null,
    // „you may destroy all Equipment attached" — decyzja gracza (Awaken).
    pendingDestroyEquipment: null,
    // Fix A/Twiddle (2026-09-27): generyczny „you may” efektu czaru
    // (`effect.may` — pytanie Tak/Nie przed zastosowaniem efektu).
    pendingOptionalSpellEffect: null,
    // M110 (storm, CR 702.40a): wybór nowych celów dla kopii czaru.
    pendingCopyTargets: null,
  };
  return initializeResources(state);
}

/**
 * M137 (lekcja L21) — KONTRAKT `addObject`: pola, które fabryka rozumie.
 *
 * Powód istnienia: `addObject` przyjmuje obiekt-konfigurację i po cichu
 * IGNORUJE nieznane klucze (JS nie ostrzega). Skutkiem był martwy test opisany
 * w L21: dwa testy „Rustvine: odkręć docelowy ląd" tworzyły ląd przez
 * `addObject(..., { tapped: true })`, ląd powstawał ODKRĘCONY, a asercja
 * `tapped === false` sprawdzała stan początkowy zamiast skutku zdolności.
 * Przechodziły „od zawsze", nie testując niczego.
 *
 * Zmierzone przed naprawą (skan wszystkich wywołań w src/ i test/): cztery
 * pola spoza kontraktu w 24 plikach — `summoningSickness` (22), `counters` (3),
 * `supertypes` (1), `tapped` (1). Wszystkie ginęły po cichu; `summoningSickness`
 * pozornie „działało", bo przekazywano tam wartość równą domyślnej.
 *
 * Stan bojowy (tapped/counters/damage) nadają EFEKTY, nie fabryka — dlatego
 * kontraktu nie rozszerzamy. Zamiast tego walidujemy wejście: literówka albo
 * pole „ustawiane" pozornie kończy się jawnym błędem zamiast cichej pustki.
 */
export const ADD_OBJECT_FIELDS = Object.freeze([
  'id', 'instanceId', 'cardId', 'controllerId', 'zone', 'kind', 'power', 'toughness',
  'manaCost', 'spell', 'abilities', 'morph', 'plot', 'plotted', 'entersWithCounters',
  'entersWithCountersIf', 'keywords', 'subtypes', 'transformTo', 'frontFaceId', 'modalFaces', 'types', 'entersTapped',
  'entersTappedCondition', 'bestow', 'aura', 'equipment', 'backup', 'colors',
  'phyrexianManaCost', 'enchantPlayer', 'untapChoice', 'saga', 'station', 'ownerId', 'devour', 'endure', 'toxic', 'ward', 'echo', 'echoColors', 'chooseColor',
  'exploit', 'treasureAltCost', 'cardName', 'name', 'bloodthirst', 'renown', 'additionalCost',
  'kicker', 'offspring', 'gift', 'costReduction', 'adventure', 'buyback', 'protectionFromColors',
  'plottedAtTurn', 'enterAsCopy', 'suspend', 'suspended', 'timeCounters', 'suspendReady',
  'warp', 'warpReady', 'warpedAtTurn', 'surge', 'manifestReady', 'manifestTurnUpCost',
  'rebound', 'reboundCast', 'reboundReady',
  'subtypesBeforeOverride', 'lostKeywordsUntilEOT', 'madness', 'madnessReady',
  'delve', 'convoke', 'improvise', 'xCost', 'protectorId', 'cantBlockPrinted',
]);

const ADD_OBJECT_FIELD_SET = new Set(ADD_OBJECT_FIELDS);

/**
 * Podpowiedzi dla pól, które ktoś próbuje „ustawić" przez fabrykę, a które
 * należą do stanu nadawanego po utworzeniu obiektu. Komunikat ma od razu
 * mówić, CO zrobić — inaczej strażnik tylko przeszkadza.
 */
const ADD_OBJECT_HINTS = Object.freeze({
  tapped: 'stan bojowy nadaj po dodaniu: state.objects.set(id, Object.freeze({ ...state.objects.get(id), tapped: true }))',
  summoningSickness: 'choroba przywołania: state.objects.set(id, Object.freeze({ ...state.objects.get(id), summoningSickness: false }))',
  counters: 'liczniki dodaj przez addCounter(state, id, kind, n) albo pole `entersWithCounters`',
  damage: 'obrażenia znacz przez markDamage(state, id, n)',
  supertypes: 'supertypy idą w `types` (np. types: [\'Basic\', \'Land\'])',
  attachedTo: 'załączenie wykonuje attachEquipmentToCreature/attachAura po dodaniu obiektu',
});

/**
 * Walidacja kontraktu (L21): nieznane pole to zawsze pomyłka wołającego —
 * albo literówka, albo próba ustawienia stanu, którego fabryka nie nadaje.
 *
 * Dlaczego OSTRZEŻENIE, a nie wyjątek: pola stanu trafiają do `addObject`
 * najczęściej przez `...spread` w helperach testowych (zmierzone: 46 plików
 * rozsypuje tam `...data` / `...extra`). Twardy rzut wywracał 141 testów —
 * dokładnie o tym mówiła L21 („byłby ładniejszy, ale wywraca ~40 plików").
 * Wyjątek zamieniłby cichy błąd na masową awarię, więc:
 *
 *   • DOMYŚLNIE  — ostrzeżenie z konkretną podpowiedzią, raz na pole (bez
 *     zalewania logu) i licznik dostępny dla testów;
 *   • `MTG_STRICT_ADD_OBJECT=1` — twardy wyjątek dla świadomego sprzątania
 *     i dla strażnika w `test/m137-kontrakt-addobject.test.js`.
 *
 * Dzięki temu literówka przestaje ginąć po cichu (jest widoczna w konsoli),
 * a repozytorium da się sprzątać stopniowo, plik po pliku.
 */
const addObjectWarned = new Set();
export const addObjectContractStats = { warnings: 0, fields: addObjectWarned };

function assertAddObjectContract(config) {
  const unknown = Object.keys(config).filter((key) => !ADD_OBJECT_FIELD_SET.has(key));
  if (unknown.length === 0) return;
  const details = unknown
    .map((key) => (ADD_OBJECT_HINTS[key] ? `${key} — ${ADD_OBJECT_HINTS[key]}` : key))
    .join('; ');
  const message = `addObject: pole spoza kontraktu (ginie po cichu — L21): ${details}`;
  const strict = typeof process !== 'undefined' && process?.env?.MTG_STRICT_ADD_OBJECT === '1';
  if (strict) throw new TypeError(message);
  addObjectContractStats.warnings += 1;
  // Jedno ostrzeżenie na POLE (nie na wywołanie) — inaczej pakiet testów
  // wypluwa tysiące identycznych linii i komunikat ginie w szumie.
  const fresh = unknown.filter((key) => !addObjectWarned.has(key));
  if (fresh.length === 0) return;
  for (const key of fresh) addObjectWarned.add(key);
  // eslint-disable-next-line no-console
  console.warn(`[addObject] ${message}`);
}

export function addObject(state, config) {
  assertAddObjectContract(config);
  const { id, instanceId, cardId, controllerId, zone, protectorId, kind, power, toughness, manaCost, spell, abilities, morph, plot, plotted, entersWithCounters, entersWithCountersIf, keywords, subtypes, transformTo, frontFaceId = null, modalFaces = null, types, entersTapped, entersTappedCondition, bestow, aura, equipment, backup, colors = [], phyrexianManaCost = 0, enchantPlayer = false, saga = null, station = null, ownerId = null, devour = null, endure = null, toxic = null, ward = null, echo = null, echoColors = null, chooseColor = null, exploit = null, treasureAltCost = null, cardName = null, name = null, bloodthirst = null, renown = null, additionalCost = null, kicker = null, offspring = null, gift = null, costReduction = null, adventure = null, buyback = null, protectionFromColors = null, plottedAtTurn = null, enterAsCopy = null, suspend = null, suspended = false, timeCounters = 0, suspendReady = false, warp = null, warpReady = false, warpedAtTurn = null, surge = null, manifestReady = false, manifestTurnUpCost = null, rebound = null, reboundCast = false, reboundReady = false, subtypesBeforeOverride = null, lostKeywordsUntilEOT = null, madness = null, madnessReady = false, delve = false, convoke = false, improvise = false, xCost = null, untapChoice = false, cantBlockPrinted = false } = config;
  assertZone(zone);
  if (!state.players.some((p) => p.id === controllerId) || state.objects.has(id)) {
    throw new Error('Nieprawidłowy kontroler albo zajęte id obiektu');
  }
  const object = createGameObject({ id, instanceId, cardId, controllerId, ownerId, zone, protectorId, kind, power, toughness, manaCost, spell, abilities, morph, plot, plotted, entersWithCounters, entersWithCountersIf, keywords, subtypes, transformTo, frontFaceId, modalFaces, types, entersTapped, entersTappedCondition, bestow, aura, equipment, backup, colors, phyrexianManaCost, enchantPlayer, untapChoice, saga, station, devour, endure, toxic, ward, echo, echoColors, chooseColor, exploit, treasureAltCost, cardName, name, bloodthirst, renown, additionalCost, kicker, offspring, gift, costReduction, adventure, buyback, protectionFromColors, plottedAtTurn, enterAsCopy, suspend, suspended, timeCounters, suspendReady, warp, warpReady, warpedAtTurn, surge, manifestReady, manifestTurnUpCost, rebound, reboundCast, reboundReady, subtypesBeforeOverride, lostKeywordsUntilEOT, madness, madnessReady, delve, convoke, improvise, xCost, cantBlockPrinted });
  const placed = zone === 'battlefield'
    // Batch 46 (Bone Shredder): permanent z echem wchodzi z nieopłaconym echem
    // — pierwszy WŁASNY upkeep po wejściu zapyta o zapłatę (CR 702.30).
    // D4b (CR 613.7d): obiekt dostaje znacznik czasu przy wejściu do strefy.
    ? Object.freeze({ ...object, enteredOnTurn: state.turn.number, timestamp: nextTimestamp(state), ...(object.echo != null ? { echoUnpaid: true } : {}) })
    : object;
  state.objects.set(id, placed);
  state.zones[zone].push(id);
  assertStateInvariants(state);
  return placed;
}

/**
 * M255/F — pass DOMYKAJĄCY rundę w kroku obrażeń combat. Reguła w jednej
 * funkcji, bo oferta (legalCommands) i walidacja (execute) muszą się
 * zgadzać (L48), a rozjechanie dwóch kopii to znana klasa błędu (L41).
 *
 * Zakaz dotyczy WYŁĄCZNIE gracza AKTYWNEGO: tylko on ma alternatywę
 * (`resolve_combat`, CR 510.4 w umowie tego silnika). Obrońca, który
 * spasuje w tym samym oknie, NIE domyka kroku — jego pass oddaje
 * priorytet aktywnemu (obsługa poniżej), więc blokowanie go było ślepą
 * uliczką: zostawał z samym `concede` i pełna macierz benchmarku
 * (23 400 meczów) kończyła się wyjątkiem aggro-bota „nie znalazł ruchu
 * mimo legalnych komend”.
 */
function closingCombatPassBlocked(state, playerId) {
  // M257 r4/A: walka z ZERO atakujących nie może zadać obrażeń (CR 510.1c) —
  // „pass nie pomija obrażeń" (M172/C) nie ma tu czego chronić, więc domykający
  // pass przechodzi (bez niego pętla pass-only zastygałaby w combat_damage).
  return state.turn.step === 'combat_damage' && Boolean(state.combat) && state.combat.attackers.length > 0
    && state.zones.stack.length === 0
    && state.turn.passes + 1 >= state.players.length
    && state.turn.activePlayerId === playerId;
}

// O-3 (audyt PR #166): powód jest też na wyniku (`result.reason`), nie tylko w
// zdarzeniu — wywołujący czytający wynik nie muszą szukać w `events`.
function reject(reason) { return { ok: false, reason, events: [event('command_rejected', { reason })] }; }

/**
 * Zdolność potomna tworzona przez „When you do” po opcjonalnej płatności.
 * Rodzic (ETB/attack) już się rozstrzyga; potomny trigger jest NOWYM
 * refleksyjnym zdarzeniem, więc nie dziedziczy eventu ani kosztu rodzica.
 * Efekty kosztu filtrujemy tu raz dla playerView i execute (L41).
 */
function optionalPayFollowupAbility(pending) {
  const ability = pending?.ability ?? {};
  const rawEffects = Array.isArray(ability.effect)
    ? ability.effect
    : [ability.effect].filter(Boolean);
  const effects = rawEffects.filter((effect) => !['pay_mana', 'pay_life'].includes(effect?.type));
  return Object.freeze({
    ...ability,
    ...(pending?.requiresTargetDecision ? {
      trigger: Object.freeze({
        event: 'reflexive_pay',
        ...(ability.trigger?.requiresTarget ? { requiresTarget: ability.trigger.requiresTarget } : {}),
      }),
    } : {}),
    effect: effects.length === 1 ? effects[0] : Object.freeze(effects),
  });
}

/**
 * Dobranie karty w kroku dobierania — CR 504.1 („First, the active player
 * draws a card"). Wspólny kod dla AKCJI TUROWEJ (drawStepTurnBasedAction,
 * ścieżka normalna) i starej komendy `draw_card` (zgodność replayów).
 *
 * Pusta biblioteka: CR 704.5b — gracz, który próbował dobrać z pustej
 * biblioteki, przegrywa, ale rozstrzyga to AKCJA STANOWA w najbliższym
 * przebiegu (CR 704), a nie ta funkcja. Zwracamy { ok: true }, bo akcja
 * turowa doszła do skutku (próba dobrania), a nie została odrzucona.
 */
function performDrawStepDraw(state, playerId, objectId = null) {
  const topId = objectId ?? state.zones.library.find((id) => state.objects.get(id)?.controllerId === playerId);
  const object = topId ? state.objects.get(topId) : null;
  if (!object) {
    if (state.zones.library.every((id) => state.objects.get(id)?.controllerId !== playerId)) {
      // M202 (CR 704.5b + 104.4b): próba dobrania z pustej biblioteki jest
      // ZNACZNIKIEM dla akcji stanowej, nie natychmiastowym końcem gry —
      // dokładnie jak w `drawPlayerCards`. Dzięki temu jednoczesne przegrane
      // (np. obie biblioteki puste) dają remis, a nie zwycięzcę z kolejności.
      state.emptyLibraryDraw = { ...(state.emptyLibraryDraw ?? {}), [playerId]: true };
      return { ok: true, events: [] };
    }
    return { ok: false, reason: 'invalid_draw', events: [] };
  }
  if (object.controllerId !== playerId || object.zone !== 'library') {
    return { ok: false, reason: 'invalid_draw', events: [] };
  }
  const newObjectId = `drawn-${state.objectSequence++}`;
  state.zones.library = state.zones.library.filter((id) => id !== object.id);
  state.zones.hand.push(newObjectId);
  const drawn = Object.freeze({ ...object, id: newObjectId, zone: 'hand' });
  state.objects.delete(object.id);
  state.objects.set(drawn.id, drawn);
  // A92/3: licznik + zdarzenie przez JEDEN choke point (players.recordCardDrawn)
  // — dawniej osobny inkrement i zdarzenie bez porządku dobrania.
  const drawnEvent = recordCardDrawn(state, playerId, { fromId: object.id, object: drawn, source: 'draw_step' });
  state.turn.drawnInStep = true;
  return { ok: true, events: [drawnEvent] };
}

/**
 * Akcja turowa kroku dobierania (CR 504.1). Wykonuje się SAMA przy wejściu
 * w krok — nie używa stosu i nie jest decyzją gracza, dokładnie jak odkręcanie
 * w untap stepie (CR 502.1). Zgłoszenie właściciela 2026-08-15: wymaganie
 * kliknięcia „Dobierz kartę" pozwalało pominąć dobranie passem, co jest
 * niemożliwe w prawdziwej grze.
 *
 * CR 103.8a: gracz rozpoczynający partię pomija dobranie w swojej pierwszej
 * turze.
 */
function drawStepTurnBasedAction(state) {
  if (state.status !== 'active') return [];
  if (state.turn.step !== 'draw' || state.turn.drawnInStep) return [];
  const playerId = state.turn.activePlayerId;
  if (state.turn.number === 1 && playerId === state.starterId) return [];
  const result = performDrawStepDraw(state, playerId);
  return result.events ?? [];
}

/**
 * M431 (uwaga z gry właściciela 2026-09-25): wybór kontrolera w kroku
 * odkręcania — »You may choose not to untap this permanent during your untap
 * step« (CR 502.3: »the active player DETERMINES WHICH PERMANENTS THEY CONTROL
 * WILL UNTAP. Then they untap them all simultaneously. This turn-based action
 * doesn't use the stack.«).
 *
 * Jedno źródło prawdy dla trzech warstw (L48 — oferta = walidacja):
 *  * `untapChoiceCandidates` (permanents.js) — kto jest kandydatem;
 *  * `untapChoiceOffers` — enumeracja wariantów (pusty zbiór = »odtapuj
 *    wszystkie«, potem podzbiory keep-tapped z capem 32 i kanonicznym kluczem
 *    zbioru — L19/L151, determinizm ADR 0005);
 *  * `untapChoiceRejection` — walidacja zgłoszonego wyboru na TEJ SAMEJ liście
 *    kandydatów.
 * Przed naprawą decyzję podejmował silnik (`permanents.js:isActiveLockSource`:
 * »zawsze wybieramy «nie odkręcaj»«), a kontroler nie miał oferty — patrz
 * test/audyt-m431-untap-choice.test.js i ADR 0022 (»supported« = 100% Oracle).
 */
// G, etap 3: ziarna wyboru odkręceń zamiast 2^n podzbiorów (F zniósł cap,
// ale pełna enumeracja przy >31 kandydatach była wykładnicza). Kontroler
// konstruuje własny podzbiór z deskryptora `pendingUntapChoice` (kandydaci
// + lockedByCandidate), a walidacja przy execute przyjmuje każdy podzbiór
// kandydatów — kompletność konstrukcyjna, bez listy do ucięcia.

function untapChoiceOffers(state, playerId) {
  const candidates = untapChoiceCandidates(state, playerId);
  const out = [{ keepTappedIds: [] }];
  for (const id of candidates) out.push({ keepTappedIds: [id] });
  if (candidates.length > 1) out.push({ keepTappedIds: [...candidates] });
  return out;
}

/** Okna cykliczne listy: n podzbiorów o rozmiarze k (ziarna selekcji). */
function cyclicWindows(ids, k) {
  if (k <= 0) return [[]];
  if (ids.length < k) return [];
  const out = [];
  for (let start = 0; start < ids.length; start += 1) {
    out.push(ids.slice(start, start + k).length === k
      ? ids.slice(start, start + k)
      : [...ids.slice(start), ...ids.slice(0, (start + k) % ids.length)]);
  }
  return out;
}

/** Walidacja wyboru — ten sam zbiór kandydatów, co w ofercie (L48). */
function untapChoiceRejection(state, pending, keepTappedIds) {
  if (!Array.isArray(keepTappedIds)) return 'illegal_untap_choice';
  if (new Set(keepTappedIds).size !== keepTappedIds.length) return 'duplicate_untap_choice';
  if (keepTappedIds.some((id) => !pending.candidateIds.includes(id))) return 'illegal_untap_choice';
  return null;
}

/**
 * Akcje turowe startu tury PO ewentualnej decyzji o odkręcaniu (CR 502.3 →
 * 502.4 → 503.1): resety liczników tury, `beginTurn` (odkręcenie wraz z
 * wyborami SBA i licznikami stun), wygaśnięcie detain/goad i przewinięcie
 * kroku do upkeepu. Wyodrębnione, bo decyzja gracza wpada MIĘDZY dzień/noc a
 * resztę sekwencji — nie wolno jej przestawić (L165: kolejność akcji turowych
 * jest częścią reguły, nie szczegółem implementacji).
 */
function beginTurnContinuation(state, events, { keepTappedIds = [] } = {}) {
  state.spellsCastThisTurn = 0;
  state.spellsCastThisTurnByPlayer = {};
  // »Your FIRST instant or sorcery spell EACH TURN« (Baral and Kari
  // Zev, ruling TDC 2023-04-14) — licznik jest zakresu tury, więc
  // zeruje się z nową turą jak licznik rzutów i dobrań. Audyt PR #130
  // (znalezisko C): bez tego resetu trigger odpalał RAZ NA PARTIĘ.
  state.instantSorceryCastThisTurnByPlayer = {};
  state.cardsDrawnThisTurn = {};
  state.lifeGainedThisTurn = {};
  state.playersAttackedThisTurn = {};
  // »Activate only once each turn« (Snarling Wolf) — limit aktywacji
  // zeruje się z nową turą, jak licznik dobrań.
  state.abilityActivatedThisTurn = {};
  // »Triggers only once each turn« (Nanoform Sentinel) — zeruje się z turą.
  state.triggerFiredThisTurn = {};
  // »Descended this turn« (Canonized in Blood) — znacznik zeruje się
  // z nową turą, jak licznik dobrań.
  state.descendedThisTurn = {};
  state.cardsLeftGraveyardThisTurn = {};
  state.creatureDiedThisTurn = false;
  state.landEnteredThisTurn = {};
  state.damageTakenByPlayerThisTurn = {};
  state.speedIncreasedThisTurn = {};
  state.moonlitUsedThisTurn = {};
  // Zdarzenia startu tury (turn_started, odkręcenia) doklejamy do
  // wyniku komendy — konsument protokołu dostaje pełny strumień.
  events.push(...beginTurn(state, state.turn.activePlayerId, { keepTappedIds }).events);
  // CR 701.15a: goad trwa do początku NASTĘPNEJ tury gracza, który
  // goadował (w 1v1 turn.number + 2) — wygasa na starcie tury, gdy
  // goadedUntilTurn <= bieżący numer tury. Wcześniej goad wygasał
  // w cleanup tej samej tury, więc zaczarowany stwór nie musiał
  // atakować w turze przeciwnika (bug znaleziony w srebrnym audycie).
  // Detain (CR 701.35, M177/E): wygasa na początku następnej tury
  // gracza, który detainował — ten sam mechanizm co goad.
  for (const detainedObject of state.objects.values()) {
    if (detainedObject.zone !== 'battlefield' || !detainedObject.detained) continue;
    if ((detainedObject.detainedUntilTurn ?? 0) <= state.turn.number) {
      state.objects.set(detainedObject.id, Object.freeze({ ...detainedObject, detained: false, detainedUntilTurn: null }));
    }
  }
  for (const goadedObject of state.objects.values()) {
    if (goadedObject.zone !== 'battlefield' || !goadedObject.goaded) continue;
    if ((goadedObject.goadedUntilTurn ?? 0) <= state.turn.number) {
      state.objects.set(goadedObject.id, Object.freeze({ ...goadedObject, goaded: false, goadedUntilTurn: null }));
    }
  }
  // CR 502.4: w untapie nikt nie dostaje priorytetu — po akcjach
  // turowych (beginTurn) przewijamy od razu do upkeepu, gdzie
  // priorytet bierze aktywny gracz (CR 503.1). Bez tego panel akcji
  // oferował aktywacje zdolności w kroku odkręcania (M102/U1).
  events.push(...untapStepTurnBasedAction(state, { pushToState: false }));
}

/**
 * CAŁY blok startu tury (CR 502.1–503.1): dzień/noc PRZED odkręceniem
 * (CR 502.2), potem — jeśli kontroler ma kandydata z klauzulą »may not
 * untap« — DECYZJA `pendingUntapChoice` i pauza (krok nie kończy się, dopóki
 * trwa jego akcja turowa, CR 502.4), a bez kandydata od razu akcje turowe.
 */
function beginTurnStart(state, events) {
  // Przeliczenie licznika czarów poprzedniej tury (transform).
  state.lastTurnSpellsCast = state.spellsCastThisTurn;
  // M68: per-gracz kopia poprzedniej tury (daybound — sprawdzenie w untapie,
  // CR 502.2 + 732.2a/b; „upkeep” w nazwie zmiennej jest historyczny).
  state.lastTurnSpellsCastByPlayer = { ...state.spellsCastThisTurnByPlayer };
  const previousActive = state.turn.activePlayerId === state.players[0].id
    ? state.players[1].id
    : state.players[0].id;
  events.push(...applyDayNightAtTurnStart(state, previousActive));
  // M431 (CR 502.3): wybór »may not untap« MUSI poprzedzać odkręcenie.
  // Mulligany (CR 103.4) mają pierwszeństwo — są rozgrywane PRZED pierwszym
  // odkręcaniem, a ich bramki siedzą wyżej w `execute`.
  if (state.status === 'active' && state.pendingMulligans.length === 0 && !state.pendingMulliganBottom
    && !state.pendingUntapChoice) {
    const candidates = untapChoiceCandidates(state, state.turn.activePlayerId);
    if (candidates.length > 0) {
      state.pendingUntapChoice = Object.freeze({
        playerId: state.turn.activePlayerId,
        candidateIds: Object.freeze(candidates),
      });
      // Priorytet do właściciela decyzji (wzorzec mulliganów) — inaczej
      // czekałby u gracza bez żadnej legalnej komendy (martwy stolik).
      state.turn.priorityPlayerId = state.turn.activePlayerId;
      const required = event('untap_choice_required', {
        playerId: state.turn.activePlayerId, candidateIds: [...candidates],
      });
      state.events.push(required);
      events.push(required);
      return;
    }
  }
  beginTurnContinuation(state, events);
}

/**
 * Krok odkręcania nie ma okna priorytetu (CR 502.4: „No player receives
 * priority during the untap step, so no spells can be cast or resolve and no
 * abilities can be activated or resolve"). Akcje turowe untapu (CR 502.1–502.3:
 * zakończenie faz, odkręcenie stałych aktywnego gracza) wykonuje `beginTurn`,
 * a potem gra ma PRZETOCZYĆ SIĘ dalej — pierwszym krokiem z priorytetem jest
 * upkeep (CR 503.1).
 *
 * M102/U1 (audyt żywym testerem): silnik zatrzymywał się w untapie i rozdawał
 * priorytet, więc panel akcji wystawiał „Aktywuj: … (koszt T) — dodaj manę"
 * w kroku odkręcania i aktywacja faktycznie przechodziła.
 *
 * Mulligany (start partii, CR 103.4) rozgrywają się nominalnie przed pierwszym
 * untapem i są modelowane jako decyzje w tym kroku — dopóki są otwarte, nie
 * przewijamy.
 */
function untapStepTurnBasedAction(state, { pushToState = true } = {}) {
  if (state.status !== 'active') return [];
  if (state.turn.step !== 'untap') return [];
  if (state.pendingMulligans.length > 0 || state.pendingMulliganBottom) return [];
  // M431: krok nie może się skończyć, dopóki trwa jego akcja turowa —
  // czekający wybór »may not untap« jest CZĘŚCIĄ odkręcania (CR 502.3).
  if (state.pendingUntapChoice) return [];
  state.turn = nextTurnStep(state.turn, state.players);
  const advanced = event('step_advanced', {
    number: state.turn.number, phase: state.turn.phase, step: state.turn.step,
  });
  // `pass_priority` zbiera zdarzenia lokalnie i dopisuje je do state.events
  // dopiero na końcu komendy — natychmiastowy push wstawiłby „upkeep" PRZED
  // wcześniejszym „untap" i przestawił kolejność w logu. Tam pushuje wywołujący.
  if (pushToState) state.events.push(advanced);
  return [advanced];
}

/**
 * Kandydaci pokoju lochu, którzy są legalni „teraz\". Między utworzeniem
 * decyzji a jej wyborem kandydat mógł zniknąć — np. trigger „deals combat
 * damage\" (Kappa Tech-Wrecker) wygnął stwora w TEJ SAMEJ komendzie, która
 * kolejkowała wybór celu pokoju Forge (degenerate case pełnej macierzy B0
 * 2026-08-05, `illegal_room_target` przy losowym bocie). legalCommands oferuje
 * wyłącznie ten zbiór, execute waliduje identycznie — komenda zawsze spójna.
 */
/**
 * Oferty free-castu Epic Experiment dla wygnanej karty: per legalny zestaw
 * celów (i per tryb modalny). Pusta lista = karta wymaga celów, których
 * teraz nie ma — nie oferujemy rzutu (CR 601.2c / 608.2b).
 * Fireball / variableTargets pomijamy (dowolna liczba celów — poza zakresem
 * enumeracji Epic).
 */
/**
 * G, etap 2: ziarna podziału obrażeń zamiast wszystkich kompozycji
 * (M166/D miało pełną listę `damageDivisionsOf`). Kontroler konstruuje
 * własny podział z deskryptora `pendingDamageDivision`, a `execute`
 * waliduje (każdy cel >= 1, suma = total) — kompletność konstrukcyjna.
 * Ziarna: koncentracja na każdym celu po kolei + podział możliwie równy.
 */
function damageDivisionSeeds(total, parts) {
  if (!Number.isInteger(total) || !Number.isInteger(parts) || parts < 1 || total < parts) return [];
  const out = [];
  const seen = new Set();
  const push = (amounts) => {
    const key = amounts.join(',');
    if (seen.has(key)) return;
    seen.add(key);
    out.push(Object.freeze(amounts));
  };
  for (let i = 0; i < parts; i += 1) {
    const amounts = Array(parts).fill(1);
    amounts[i] += total - parts;
    push(amounts);
  }
  const base = Math.floor(total / parts);
  const rest = total - base * parts;
  push(Array.from({ length: parts }, (_, i) => base + (i < rest ? 1 : 0)));
  return out;
}

/**
 * G, etap 2: ziarna zestawów celów triggera wielocelowego zamiast
 * wszystkich podzbiorów (F enumerował komplet). Pierwsze ziarno = pełny
 * zestaw zachłanny w kolejności polityki kandydatów (konwencja
 * „pierwsza oferta” jak dawniej), potem singletony, na końcu pusty
 * zestaw przy `upTo`. Kontroler konstruuje inne podzbiory z deskryptora
 * `pendingTriggerTarget`; `execute` waliduje każdy legalny podzbiór.
 */
function triggerTargetSeedSubsets(candidateIds, count, upTo) {
  const out = [];
  const seen = new Set();
  const push = (ids) => {
    const key = [...ids].sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    out.push([...ids]);
  };
  if (candidateIds.length > 0) push(candidateIds.slice(0, count));
  for (const id of candidateIds) push([id]);
  if (upTo) push([]);
  return out;
}

/**
 * M201/U2 (CR 601.2h + CR 118.5): rzut „bez płacenia kosztu many” (Epic
 * Experiment, suspend, rebound) zwalnia WYŁĄCZNIE z kosztu many — koszty
 * DODATKOWE trzeba zapłacić normalnie. Zwraca warianty płatności (pusty
 * obiekt = brak kosztu dodatkowego); PUSTA LISTA znaczy „czaru nie da się
 * teraz rzucić” (nieopłacalny albo nieobsługiwany koszt dodatkowy) — wtedy
 * oferty nie ma, a wymuszona komenda dostaje jawny reject (L52 §3).
 */
function freeCastAdditionalCostVariants(state, playerId, obj) {
  const additional = obj?.spell?.additionalCost;
  if (!additional) return [{}];
  if (additional.sacrificeCreature) {
    const variants = state.zones.battlefield
      .filter((id) => {
        const candidate = state.objects.get(id);
        return candidate?.zone === 'battlefield' && candidate.kind === 'creature'
          && candidate.controllerId === playerId;
      })
      .map((id) => ({ sacrificeTargetId: id }));
    // Lash of the Balrog: „sacrifice a creature OR pay {4}" — wariant manowy
    // jest legalny także przy darmowym rzucie (płacimy tylko dodatek).
    if (additional.orPayMana != null
      && producibleMana(state, playerId, null, spellManaPurpose(obj), []) >= additional.orPayMana) {
      variants.push({ payAltCost: true });
    }
    return variants;
  }
  // Etap F/4b (Cathartic Reunion: „As an additional cost to cast this spell,
  // discard two cards"): koszt płaci się także przy rzucie bez kosztu many
  // (CR 601.2h). Wybór kart należy do gracza, a komenda okna niesie KOMPLET
  // odrzucanych kart (`discardCardIds`), bo decyzja rzutu jest zamykana tym
  // samym poleceniem. Decyzja właściciela (2026-12-04, „Wszystkie te miejsca
  // napraw”): BEZ kombinacji N kart z ręki — jedno wykonywalne ziarno plus
  // deskryptor puli (`discardChoice`); kontroler wybiera karty kryterium per
  // karta, a bramka waliduje wyłącznie wysłaną listę
  // (`validateDiscardCostChoice`). Pula: ręka rzucającego poza samym czarem
  // (czar jest już na stosie, CR 601.2a). Za mało kart = kosztu nie da się
  // zapłacić = brak oferty (CR 601.2h, 118.3).
  if (Number.isInteger(additional.discardCards) && additional.discardCards > 0) {
    const handIds = state.zones.hand.filter((id) => id !== obj.id
      && state.objects.get(id)?.controllerId === playerId);
    const seed = discardChoiceSeed(handIds, additional.discardCards);
    return seed ? [seed] : [];
  }
  // KARTY SPOZA KATALOGU: inny rodzaj kosztu dodatkowego (np. „exile a card
  // from your graveyard", „pay N life", „tap an untapped creature") trzeba
  // tu dopisać jako wariant zapłaty, a w `payFreeCastAdditionalCost` jego
  // rozliczenie — do tego czasu brak oferty zamiast pominięcia kosztu.
  return [];
}

/**
 * Etap F/4b: walidacja komendowego wyboru kart odrzucanych jako koszt
 * dodatkowy (CR 601.2h) — dokładnie N różnych kart z ręki rzucającego,
 * bez samego rzucanego czaru. Zwraca `null` albo powód odrzucenia.
 */
export function validateDiscardCostChoice(state, playerId, castObjectId, count, discardCardIds) {
  if (!Array.isArray(discardCardIds) || discardCardIds.length !== count) return 'additional_cost_unpaid';
  if (new Set(discardCardIds).size !== discardCardIds.length) return 'additional_cost_unpaid';
  for (const id of discardCardIds) {
    const card = state.objects.get(id);
    if (id === castObjectId || !card || card.zone !== 'hand' || card.controllerId !== playerId
      || !state.zones.hand.includes(id)) return 'additional_cost_unpaid';
  }
  return null;
}

/**
 * Płaci koszt dodatkowy darmowego rzutu zgodnie z wariantem z komendy.
 * Zwraca `null` przy sukcesie albo powód odrzucenia (string).
 */
function payFreeCastAdditionalCost(state, playerId, obj, cmd, paid = {}) {
  const additional = obj?.spell?.additionalCost;
  if (!additional) return null;
  if (Number.isInteger(additional.discardCards) && additional.discardCards > 0) {
    // Etap F/4b: odrzucenie jako KOSZT (CR 601.2h) — karty wskazane w komendzie.
    const invalid = validateDiscardCostChoice(state, playerId, obj.id, additional.discardCards, cmd.discardCardIds);
    if (invalid) return invalid;
    discardCardsForced(state, {
      playerId, cardIds: [...cmd.discardCardIds], purpose: 'cost',
      sourceCardId: obj.cardId ?? null, restorePriorityTo: state.turn.priorityPlayerId,
    });
    return null;
  }
  if (!additional.sacrificeCreature) return 'additional_cost_unsupported';
  if (cmd.payAltCost === true) {
    const need = additional.orPayMana;
    // M202/N1: doplata {4} jest czescia RZUCENIA czaru (CR 118.5) — mana
    // ograniczona drukiem (Powerstone) nie moze jej oplacic.
    const purpose = spellManaPurpose(obj);
    if (need == null || producibleMana(state, playerId, null, purpose, []) < need) return 'additional_cost_unpaid';
    spendMana(state, playerId, need, [], purpose);
    return null;
  }
  const sacrifice = state.objects.get(cmd.sacrificeTargetId);
  if (!sacrifice || sacrifice.zone !== 'battlefield' || sacrifice.kind !== 'creature'
    || sacrifice.controllerId !== playerId) return 'additional_cost_unpaid';
  // M269 (błąd #5): strefę śmierci wyznacza WSPÓLNY `deathZoneFor` (licznik
  // finality — CR 122.1h, oraz naznaczenie exileIfDiesThisTurn). Ta ścieżka
  // sprawdzała wyłącznie `unearthExile`, więc stwór z licznikiem finality
  // poświęcony jako KOSZT DODATKOWY lądował w cmentarzu i dawał się
  // reanimować drugi raz. `unearthExile` obsługuje sam moveObjectDirectly.
  const toZone = deathZoneFor(state, sacrifice);
  // Etap F/4: wytrzymałość ofiary w chwili płacenia kosztu (LKI) — czyta ją
  // efekt czaru (Severed Strands: „gain life equal to the sacrificed
  // creature's toughness"); dawniej darmowy rzut jej nie zapisywał (zysk 0).
  paid.sacrificedToughness = effectiveToughness(sacrifice, state);
  const destId = `${toZone === 'exile' ? 'exile' : 'grave'}-${state.objectSequence++}`;
  const moved = moveObjectDirectly(state, cmd.sacrificeTargetId, toZone, destId);
  state.events.push(event('permanent_sacrificed', {
    fromId: cmd.sacrificeTargetId, objectId: destId, playerId,
    object: moved, cardId: moved.cardId, additionalCost: true, toZone,
  }));
  return null;
}

/**
 * Etap F/4 (PR #135, polecenie właściciela: „żadnych ograniczeń wpływających
 * na grę"): JEDNA ścieżka rzutu instantu/sorcery „without paying its mana
 * cost" z okna decyzji — suspend (CR 702.62a), rebound (CR 702.88a),
 * Discover (CR 701.57a), Epic Experiment, Halo Forager. Dawniej pięć kopii
 * tej samej walidacji, każda z inną luką: tryby „up to N target" odrzucane
 * (suspend/rebound/Epic), X i Fireball wykluczone (Epic/Discover/grób),
 * Discover bez celów w ogóle, a poświęcenie jako koszt dodatkowy nie
 * zapisywało wytrzymałości ofiary.
 * Reguły: CR 118.9 (rzut bez kosztu many to koszt alternatywny), CR 107.3b
 * (X = 0), CR 601.2f (zwiększenia kosztu — {1} za każdy dodatkowy cel
 * Fireballa — płaci się nadal), CR 601.2h (koszty dodatkowe płaci się nadal).
 * `extraMana` — mana płacona obok rzutu przez samą decyzję (Halo Forager:
 * „you may pay {X}"), liczona w tym samym budżecie.
 * Walidacja PRZED mutacją (L4). Zwraca `{ reason }` albo `{ stackId, stacked,
 * chosenTargets, chosenMode, modeExtra, manaSpent }`.
 */
function castSpellWithoutManaCost(state, playerId, objectId, cmd, { extraMana = 0, objectStamp = {}, eventStamp = {} } = {}) {
  const card = state.objects.get(objectId);
  const spell = card?.spell;
  if (!card || card.kind !== 'spell' || !spell || !['instant', 'sorcery'].includes(spell.timing)) {
    return { reason: 'illegal_free_cast' };
  }
  if ((spell.xCost || spell.fireball) && cmd.xValue != null && cmd.xValue !== 0) {
    return { reason: 'illegal_free_cast_x' };
  }
  const chosen = Array.isArray(cmd.targets) ? cmd.targets : [];
  let chosenTargets = [];
  let chosenMode = null;
  let modeExtra = null;
  let costIncrease = 0;
  try {
    if (spell.modes) {
      const modeIndex = cmd.modeIndex;
      if (!Number.isInteger(modeIndex) || modeIndex < 0 || modeIndex >= spell.modes.length) {
        return { reason: 'illegal_free_cast_mode' };
      }
      const mode = spell.modes[modeIndex];
      if (mode.variableTargets) {
        // „Up to N target …" (CR 601.2c) — ten sam walidator co rzut z ręki;
        // tryb ze `stunAmongTargets` niesie wybór celu pod stun counter.
        chosenTargets = validateVariableTargets(state, playerId, mode, chosen, card, cmd.stunTargetId);
        if (mode.stunAmongTargets) modeExtra = { stunTargetId: cmd.stunTargetId };
      } else {
        const spec = mode.targets ?? [];
        if (chosen.length !== spec.length) return { reason: 'illegal_free_cast_targets' };
        if (spec.length > 0) validateTargets(state, spec, chosen, playerId, card.colors ?? [], card);
        chosenTargets = chosen.slice();
      }
      chosenMode = modeIndex;
    } else if (spell.fireball) {
      validateFireballTargets(state, playerId, card, chosen);
      chosenTargets = chosen.slice();
      costIncrease = Math.max(0, chosen.length - 1);
    } else {
      const spec = spell.targets ?? [];
      if (chosen.length !== spec.length) return { reason: 'illegal_free_cast_targets' };
      if (spec.length > 0) validateTargets(state, spec, chosen, playerId, card.colors ?? [], card);
      chosenTargets = chosen.slice();
    }
  } catch {
    return { reason: 'illegal_free_cast_targets' };
  }
  // CR 601.2d: podział obrażeń (Fiery Justice) wybrany przy rzucie — ten sam
  // walidator co ścieżka z ręki (`castSpell`), wywołany PRZED mutacją; brak
  // albo błędny podział to jawny reason (L48: oferta = walidacja).
  let division = null;
  try {
    division = validateDamageDivision(state, playerId, card, cmd.damageDivision);
  } catch {
    return { reason: 'illegal_free_cast_division' };
  }
  const purpose = spellManaPurpose(card);
  const altNeed = cmd.payAltCost === true ? (spell.additionalCost?.orPayMana ?? 0) : 0;
  // `payment` — ile many schodzi z puli TERAZ (budżet decyzji + dopłaty czaru);
  // `manaSpentToCast` — ile many wydano NA SAM CZAR (CR 601.2f): {X} zapłacone
  // zdolności, która zleca rzut (Halo Forager, `extraMana`), NIE jest kosztem
  // czaru, więc nie wchodzi do progów „if N or more mana was spent to cast it"
  // (Opus, Tellah); wchodzą dopłaty czaru (Fireball: {1}/cel) i alternatywny
  // dodatek zapłacony maną (Lash of the Balrog: „or pay {4}", CR 601.2h).
  const payment = extraMana + costIncrease;
  const manaSpentToCast = costIncrease + altNeed;
  if (producibleMana(state, playerId, null, purpose, []) < payment + altNeed) return { reason: 'free_cast_mana_unpaid' };
  const paid = {};
  const costReason = payFreeCastAdditionalCost(state, playerId, card, cmd, paid);
  if (costReason) return { reason: costReason };
  // Zgłoszenie P: płatność celowo ROZDZIELONA na koszt czaru i budżet
  // decyzji — tylko pierwsza część jest „maną wydaną na rzut czaru”
  // (CR 601.2f; ten sam podział co `manaSpentToCast` wyżej), więc tylko ona
  // księguje kolory na obiekcie (Converge). Żadna część nie ma wymagań
  // kolorów, więc podział nie zmienia legalności ani sumy.
  if (costIncrease > 0) spendMana(state, playerId, costIncrease, [], purpose);
  if (extraMana > 0) spendMana(state, playerId, extraMana, [], spellManaPurpose(card, { spentToCast: false }));
  const stackId = `spell-${state.objectSequence++}`;
  moveObjectDirectly(state, objectId, 'stack', stackId);
  const stacked = Object.freeze({
    ...state.objects.get(stackId),
    tapped: false,
    chosenTargets,
    ...(division ? { damageDivision: division.map((entry) => ({ ...entry })) } : {}),
    ...(chosenMode != null ? { chosenMode } : {}),
    ...(modeExtra != null ? { modeExtra } : {}),
    ...(spell.xCost ? { spellX: 0 } : {}),
    ...(spell.fireball ? { fireballX: 0 } : {}),
    ...(paid.sacrificedToughness != null ? { sacrificedToughness: paid.sacrificedToughness } : {}),
    // CR 702.88a: rebound działa przy rzucie Z RĘKI (także bez kosztu many).
    ...(spell.rebound && card.zone === 'hand' ? { reboundCast: true } : {}),
    ...objectStamp,
  });
  state.objects.set(stackId, stacked);
  state.spellsCastThisTurn += 1;
  state.events.push(event('spell_cast', {
    playerId, fromId: objectId, object: stacked, cardId: card.cardId,
    targets: chosenTargets,
    targetCardIds: chosenTargets.map((id) => state.objects.get(id)?.cardId ?? null),
    // M273 (błąd #23): `colors` to część kontraktu zdarzenia rzutu (triggery
    // „whenever a player casts a WHITE spell" / „a COLORLESS spell").
    colors: [...(card.colors ?? [])],
    // Progi „mana wydana na rzucenie" czytają WYŁĄCZNIE koszt czaru —
    // `xPaid`/`extraMana` (budżet decyzji Halo Foragera) jedzie w eventStamp,
    // nie tutaj (patrz `manaSpentToCast`).
    manaSpent: manaSpentToCast,
    ...(spell.xCost || spell.fireball ? { xValue: 0 } : {}),
    // M91 (uwaga D): log nazywa wybrany tryb (i cel pod stun counter).
    ...(chosenMode != null ? {
      modeIndex: chosenMode,
      modeName: spell.modes?.[chosenMode]?.name ?? null,
      ...(modeExtra?.stunTargetId != null ? { stunTargetId: modeExtra.stunTargetId } : {}),
    } : {}),
    ...eventStamp,
  }));
  return { stackId, stacked, chosenTargets, chosenMode, modeExtra, manaSpent: manaSpentToCast };
}

/**
 * Oferty rzutu „without paying its mana cost" z okna decyzji — ten sam
 * generator co okno Vaana, w trybie `free` (X = 0, Fireball z dopłatą za
 * dodatkowe cele, tryby „up to N"). Oferta = walidacja
 * (`castSpellWithoutManaCost`, L48).
 */
function freeSpellCastOffers(state, playerId, obj) {
  return epicCastOffers(state, playerId, obj, { variableTargets: true, free: true, divided: true });
}

/**
 * `variableTargets` — czy ścieżka, dla której liczymy ofertę, potrafi ROZLICZYĆ
 * tryb z „up to N target ...” (CR 601.2c). Okno zdolności Vaana idzie przez
 * `castSpell` → `castModalSpell`, który takie tryby waliduje; madness
 * (`castMadnessSpell`) i darmowy rzut z grobu (`resolve_grave_free_cast`)
 * odrzucają je JAWNIE, więc tam oferta musi milczeć (L48: oferta nie może
 * obiecywać czegoś, co wykonanie odrzuci).
 */
function epicCastOffers(state, playerId, obj, { variableTargets = false, xCost = false, aura = false, free = false, divided = false } = {}) {
  const spell = obj.spell ?? {};
  // Czar z podziałem obrażeń przy rzucie (Fiery Justice) w oknach, których
  // bramka wykonania rozlicza `damageDivision` (`divided: true`): jedno ziarno
  // celów `spell.targets` + deskryptor podziału z TEGO SAMEGO źródła co rzut
  // z ręki (`dividedDamageChoice`; L41/L48). Okna bez obsługi podziału
  // (madness — `castMadnessSpell`) zostają z `divided: false` i milczą:
  // oferta nie może obiecywać komendy, której walidacja nie przyjmie.
  if (spell.divided && !divided) return [];
  if (spell.fireball && !xCost && !free) return [];
  // Aura (CR 303.4a): czar z celem wybieranym przy rzucie — ten sam generator
  // co dla ręki (`legalAuraCastsForObject`). Tylko dla ścieżek, które wyliczają
  // cele i płacą koszt many (okno zdolności) — audyt PR #93, znalezisko E.
  if (obj.aura || obj.bestow) {
    if (!aura) return [];
    return legalAuraCastsForObject(state, playerId, obj).map((cast) => ({
      cardId: obj.id, targets: [cast.targetId], bestow: cast.bestow,
      ...(cast.surgeCast ? { surgeCast: true } : {}),
    }));
  }
  // M201/U2: koszty dodatkowe (CR 601.2h) — każdy zestaw celów mnożymy przez
  // warianty ich zapłaty; brak wariantów = czar niedostępny.
  const costVariants = freeCastAdditionalCostVariants(state, playerId, obj);
  if (costVariants.length === 0) return [];
  const withCosts = (offers) => offers.flatMap((offer) => costVariants.map((cost) => ({ ...offer, ...cost })));
  // Decyzja właściciela (2026-12-04, „Wszystkie te miejsca napraw”): okna
  // rzutu nie wyliczają krotek celów ani podziałów. Oferta = jedno ziarno
  // (pierwszy legalny wybór) + deskryptory (`targetChoice`, `divisionChoice`);
  // kontroler buduje jeden wybór, bramka waliduje tylko wysłaną komendę
  // (`castSpellWithoutManaCost` / `castSpell`).
  const targetSeedOf = (spec) => (spec.length === 0
    ? { targets: [] }
    : targetChoiceSeed(state, playerId, spec, obj));
  const seedFields = (seed) => ({ targets: seed.targets, ...(seed.targetChoice ? { targetChoice: seed.targetChoice } : {}) });
  // Podział obrażeń przy rzucie (CR 601.2d): ziarno podziału z tego samego
  // deskryptora co ścieżka z ręki (`dividedDamageChoice`), a `targets` niosą
  // wymagane wystąpienia słowa „target" (Fiery Justice: „target opponent").
  if (spell.divided) {
    const seed = targetSeedOf(spell.targets ?? []);
    const divisionChoice = dividedDamageChoice(state, playerId, obj);
    const damageDivision = divisionChoice ? divisionChoiceAt(divisionChoice, 0) : null;
    if (!seed || !damageDivision) return [];
    return withCosts([{ cardId: obj.id, ...seedFields(seed), damageDivision, divisionChoice }]);
  }
  // Koszt X / Fireball (CR 107.3a): X wybiera gracz, więc oferta niesie
  // `xValue`. Tylko dla ścieżek, które płacą koszt many (okno zdolności) —
  // madness i darmowy rzut z grobu X nie rozliczają.
  // Etap F/4: rzut bez kosztu many — X = 0 (CR 107.3b); Fireball płaci
  // wyłącznie dopłatę {1} za każdy cel ponad pierwszy (CR 601.2f).
  if (free && spell.fireball) {
    const budget = producibleMana(state, playerId, null, spellManaPurpose(obj), []);
    return withCosts(legalFireballCasts(state, playerId, obj.id, obj, budget, { withoutManaCost: true })
      .map((cast) => ({ cardId: obj.id, targets: cast.targets, ...(cast.targetChoice ? { targetChoice: cast.targetChoice } : {}), xValue: 0 })));
  }
  if (free && spell.xCost && !spell.modes) {
    // Ziarno celów (`targetChoiceSeed`) — jedna reguła dla wszystkich
    // ścieżek: pozycje opcjonalne, wspólne wystąpienia słowa „target" i
    // zależności pozycji; legalność wysłanego wyboru sprawdza bramka.
    const seed = targetSeedOf(spell.targets ?? []);
    return seed ? withCosts([{ cardId: obj.id, ...seedFields(seed), xValue: 0 }]) : [];
  }
  if (spell.xCost) {
    if (!xCost) return [];
    const budget = producibleMana(state, playerId, null, spellManaPurpose(obj), coloredPipsOf(obj.cardId));
    return withCosts(legalXCostCasts(state, playerId, obj.id, obj, budget)
      .map((cast) => ({ cardId: obj.id, targets: cast.targets, ...(cast.targetChoice ? { targetChoice: cast.targetChoice } : {}), xValue: cast.xValue })));
  }
  if (spell.fireball) {
    if (!xCost) return [];
    const budget = producibleMana(state, playerId, null, spellManaPurpose(obj), coloredPipsOf(obj.cardId));
    return withCosts(legalFireballCasts(state, playerId, obj.id, obj, budget)
      .map((cast) => ({ cardId: obj.id, targets: cast.targets, ...(cast.targetChoice ? { targetChoice: cast.targetChoice } : {}), xValue: cast.xValue })));
  }
  if (spell.modes) {
    // Audyt PR #93: oferty trybów liczy ten sam generator co rzut z ręki
    // (`legalModeCasts`) — własna kopia pomijała tryby z celami zmiennymi,
    // więc Wrap in Flames czy Sea God's Scorn znikały z oferty w oknach
    // „you may cast it”, choć z ręki były rzucalne (L74/L48).
    const offers = [];
    for (let modeIndex = 0; modeIndex < spell.modes.length; modeIndex += 1) {
      const mode = spell.modes[modeIndex];
      if (mode.variableTargets && !variableTargets) continue;
      for (const cast of legalModeCasts(state, playerId, obj.id, modeIndex, mode)) {
        offers.push({
          cardId: obj.id, targets: cast.targets, modeIndex,
          ...(cast.targetChoice ? { targetChoice: cast.targetChoice } : {}),
          // Tryb „up to N … put a stun counter on ONE OF THEM” niesie dodatkowy
          // wybór — bez przeniesienia go do komendy wykonanie odrzuci ofertę.
          ...(cast.stunTargetId != null ? { stunTargetId: cast.stunTargetId } : {}),
        });
      }
    }
    return withCosts(offers);
  }
  const seed = targetSeedOf(spell.targets ?? []);
  return seed ? withCosts([{ cardId: obj.id, ...seedFields(seed) }]) : [];
}

/**
 * Batch 57/B6a (Baral and Kari Zev, ruling TDC 2023-04-14): oferty darmowego
 * rzutu czaru z RĘKI w oknie zdolności. Jedno źródło prawdy dla panelu
 * (offer) i dla bramki `resolve_hand_free_cast` (L48 — oferta = walidacja):
 *  - czar instant/sorcery z ręki KONTROLERA decyzji (CR 601.2a),
 *  - MNIEJSZE mana value niż czar wyzwalający (ruling: „lesser mana value”;
 *    „lesser" = ostro mniejsze, więc MV równy odpada),
 *  - wspólny typ karty z czarem wyzwalającym (instant/sorcery),
 *  - czar X / Fireball z X = 0 (CR 107.3b) — Etap F/4, wspólna ścieżka
 *    `castSpellWithoutManaCost`,
 *  - warianty celów/trybów/kosztów dodatkowych z tego samego generatora co
 *    okno zdolności Vaana (`epicCastOffers`). Koszty dodatkowe są PŁACONE
 *    (ruling: „additional costs are allowed … mandatory"), a kosztów
 *    alternatywnych ten generator nie oferuje.
 */
function handFreeCastOffers(state, playerId, pending) {
  const offers = [];
  const sharedTypes = pending?.cardTypes ?? [];
  if (sharedTypes.length === 0) return offers;
  for (const handId of state.zones.hand) {
    const card = state.objects.get(handId);
    if (!card || card.zone !== 'hand' || card.kind !== 'spell') continue;
    if (card.controllerId !== playerId) continue;
    if (!(card.types ?? []).some((type) => sharedTypes.includes(type))) continue;
    if ((card.manaCost ?? 0) >= (pending.maxManaValue ?? 0)) continue;
    const spell = card.spell ?? {};
    if (!['instant', 'sorcery'].includes(spell.timing)) continue;
    // Etap F/4: czar X / Fireball też jest rzucalny — z X = 0 (CR 107.3b)
    // przez wspólną ścieżkę rzutu bez kosztu many (dawniej wykluczony jako
    // „pułapka"; to legalny wybór gracza: rzut liczy się jako rzucony czar
    // i karta idzie na cmentarz).
    const offersFor = (spell.xCost || spell.fireball)
      ? freeSpellCastOffers(state, playerId, card)
      : epicCastOffers(state, playerId, card, { variableTargets: true, divided: true });
    for (const offer of offersFor) {
      // Uwaga na kolejność: `epicCastOffers` zwraca `cardId` = id OBIEKTU
      // (w tamtych ścieżkach obiekt jest kartą w strefie publicznej), a tu
      // karta leży w RĘCE — pole `cardId` ma nieść identyfikator karty
      // z katalogu, więc nadpisujemy je PO spreadingowaniu oferty.
      offers.push({ ...offer, objectId: handId, cardId: card.cardId });
    }
  }
  return offers;
}

/** Dopasowanie wariantu komendy do oferty (te same pola — L48). */
function handFreeCastOfferMatches(offer, cmd) {
  if (offer.objectId !== cmd.objectId) return false;
  if ((offer.modeIndex ?? null) !== (cmd.modeIndex ?? null)) return false;
  if ((offer.stunTargetId ?? null) !== (cmd.stunTargetId ?? null)) return false;
  if ((offer.sacrificeTargetId ?? null) !== (cmd.sacrificeTargetId ?? null)) return false;
  if (Boolean(offer.payAltCost) !== Boolean(cmd.payAltCost)) return false;
  if ((offer.xValue ?? null) !== (cmd.xValue ?? null)) return false;
  // CR 601.2d: podział obrażeń jest częścią rzutu (Fiery Justice). Oferta z
  // deskryptorem (`divisionChoice`) przyjmuje dowolny podział — waliduje go
  // `castSpell` (`validateDamageDivision`); komenda bez podziału nie pasuje.
  const oa = offer.damageDivision ?? null;
  const ca = cmd.damageDivision ?? null;
  if ((oa === null) !== (ca === null)) return false;
  if (oa !== null && !offer.divisionChoice && (oa.length !== ca.length
    || oa.some((entry, index) => entry.id !== ca[index]?.id || entry.amount !== ca[index]?.amount))) return false;
  // Etap F/4b: karty odrzucane jako koszt dodatkowy NIE są częścią
  // dopasowania — oferta niesie ziarno i pulę (`discardChoice`), a wybraną
  // listę z komendy waliduje płatność (`castSpell` / `validateDiscardCostChoice`).
  if (Boolean(offer.discardChoice) !== Array.isArray(cmd.discardCardIds)) return false;
  const a = offer.targets ?? [];
  const b = cmd.targets ?? [];
  // Oferta z deskryptorem celów: wybrane cele waliduje `castSpell`
  // (CR 601.2c), tu wystarczy zgodna liczba pozycji.
  if (offer.targetChoice) return Array.isArray(cmd.targets) && a.length === b.length;
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** Warianty rzutu zawieszonego czaru (suspend, CR 702.62) i rebound: te
 *  same co epic (`freeSpellCastOffers`), ale z flagą cast:true. */
function suspendCastOffers(state, playerId, obj) {
  return freeSpellCastOffers(state, playerId, obj).map((offer) => ({ ...offer, cast: true }));
}

// Permancie bez celów i kosztów dodatkowych: obie ścieżki muszą mieć ten
// sam zakres, dopóki nie zbudujemy generatora wariantów pozostałych kosztów.
function simpleSuspendCreature(obj) {
  return obj?.kind === 'creature' && !obj.aura && !obj.bestow && !obj.additionalCost
    && !obj.xCost && !obj.kicker && !obj.offspring && !obj.phyrexianManaCost;
}

export function legalRoomTargetCandidates(state, pending) {
  const legal = [];
  for (const targetId of pending.candidateIds) {
    if (pending.kind === 'creature') {
      const target = state.objects.get(targetId);
      if (target && target.zone === 'battlefield' && target.kind === 'creature') legal.push(targetId);
    } else if (pending.kind === 'player') {
      if (state.players.some((player) => player.id === targetId)) legal.push(targetId);
    } else if (pending.kind === 'revealed_creature') {
      const object = state.objects.get(targetId);
      if (object && object.zone === 'library' && object.controllerId === pending.playerId) legal.push(targetId);
    } else {
      legal.push(targetId);
    }
  }
  return legal;
}

/**
 * Kandydaci do poświęcenia devour (CR 702.82): INNE stwory kontrolera
 * na polu bitwy — liczone dynamicznie (kandydat mógł zniknąć między
 * zakolejkowaniem a wyborem; poświęcone w poprzednich krokach odpadają
 * same). Samo źródło poświęcić się nie może (liczniki lądują na źródle).
 */
function legalDevourCandidates(state, pending) {
  return state.zones.battlefield.filter((objectId) => {
    const candidate = state.objects.get(objectId);
    return candidate?.zone === 'battlefield' && candidate.kind === 'creature'
      && candidate.controllerId === pending.playerId && candidate.id !== pending.sourceId;
  });
}

/**
 * Legalne cele triggera delirium (Fear of Burning Alive): stwory
 * poszkodowanego przeciwnika — dynamicznie, jak cele pokoi lochu.
 */
function legalDeliriumTargetCandidates(state, pending) {
  return state.zones.battlefield.filter((objectId) => {
    const candidate = state.objects.get(objectId);
    return candidate?.zone === 'battlefield' && candidate.kind === 'creature'
      && candidate.controllerId === pending.opponentId;
  });
}

/**
 * Trigger delirium wciąż wymaga decyzji: intervening-if (CR 603.4; delirium to słowo zdolności, CR 207.2c)
 * utrzymuje się przy rozstrzyganiu i jest legalny cel. Gdy warunek zniknął
 * albo celów nie ma, zdolność nic nie robi (execute czyści ślepą głowę
 * kolejki, a widok nie blokuje pass — jak cele pokoi lochu).
 */
function deliriumDecisionPending(state, pending) {
  return legalDeliriumTargetCandidates(state, pending).length > 0
    && graveyardCardTypeCount(state, pending.playerId) >= 4;
}

/**
 * Legalni kandydaci celu mentora (CR 702.134): atakujący stwory kontrolera
 * o sile MNIEJSZEJ niż siła źródła. Siła źródła i celu jest sprawdzana
 * dynamicznie (intervening — cel mógł urosnąć, źródło zniknąć: wtedy
 * porównujemy do snapshotu z chwili odpalenia). Kandydaci muszą nadal
 * atakować (combat w toku) i leżeć na polu bitwy.
 */
function legalMentorCandidates(state, pending) {
  const source = state.objects.get(pending.sourceId);
  const sourcePower = source?.zone === 'battlefield'
    ? (effectivePower(source, state) ?? 0)
    : pending.sourcePower;
  const attackers = state.combat?.attackers ?? [];
  return (pending.candidateIds ?? []).filter((objectId) => {
    const candidate = state.objects.get(objectId);
    return candidate?.zone === 'battlefield' && candidate.kind === 'creature'
      && candidate.controllerId === pending.playerId
      && attackers.includes(objectId)
      && (effectivePower(candidate, state) ?? 0) < sourcePower;
  });
}

/** Mentor wciąż wymaga decyzji, gdy istnieje legalny cel (jak delirium). */
function mentorDecisionPending(state, pending) {
  return legalMentorCandidates(state, pending).length > 0;
}

/**
 * Kandydaci „put target creature cards from your graveyard on top" (Forever
 * Young): karty-stwory w grobie gracza (tokeny — z ustawionym name — nie są
 * kartami).
 */
function graveyardToTopCandidates(state, playerId, filter = null) {
  // Batch 47 (Sequestered Stash): rodzaj karty jest DESKRYPTOREM efektu, nie
  // stalą w kodzie (ADR 0002). Forever Young bierze karty-stwory (brak
  // filtra = zachowanie dotychczasowe), Sequestered Stash — artefakty.
  const anyTypes = filter?.anyTypes ?? null;
  return state.zones.graveyard.filter((objectId) => {
    const object = state.objects.get(objectId);
    if (!isCardObject(object) || object.controllerId !== playerId) return false;
    if (anyTypes) return anyTypes.some((type) => (object.types ?? []).includes(type));
    return object.kind === 'creature';
  });
}

/**
 * Auto-skip ślepych blokujących decyzji: kandydaci mogli zniknąć po
 * utworzeniu kolejki (wygnanie/śmierć/zmiana kontroli w tej samej komendzie
 * albo w serii zdarzeń ze skanu wieloprzebiegowego). Pokój bez celu gaśnie
 * jak czar bez legalnego celu (CR 608.2b), devour bez poświęceń nie ma
 * decyzji, delirium bez intervening-if (CR 603.4) nic nie robi.
 * Wywoływana na starcie execute() ORAZ na końcu accepted() — zwraca
 * wyemitowane zdarzenia, żeby accepted() mogło dołączyć je do wyniku.
 *
 * H (zgłoszenie właściciela 2026-10-24, Baral and Kari Zev): zwracany jest
 * CAŁY plaster `state.events` dopisany podczas przycinania, nie lista
 * zbierana ręcznie przy `push` — gałąź auto-rezygnacji `pendingHandFreeCast`
 * aplikuje `elseEffect` przez `applyEffect`, który sam dopisuje zdarzenia
 * (m.in. `token_created` Ragavana). Ręczna lista ich nie niosła, więc token
 * powstawał tylko w historii stanu: żaden wynik komendy go nie zawierał
 * i gracz nie dostał informacji o stworzeniu tokena ani w logu, ani
 * w „Rozgrywka", choć token stał na stole.
 */
function pruneDeadPendingDecisions(state) {
  const mark = state.events.length;
  while (state.pendingRoomTargets.length > 0
    && legalRoomTargetCandidates(state, state.pendingRoomTargets[0]).length === 0) {
    const pending = state.pendingRoomTargets[0];
    const e = { type: 'room_target_resolved', playerId: pending.playerId, room: pending.room, roomName: pending.roomName, targetId: null, noLegalTargets: true };
    state.events.push(e);
    state.pendingRoomTargets.shift();
    if (state.pendingRoomTargets.length > 0) {
      state.turn.priorityPlayerId = state.pendingRoomTargets[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
  }
  while (state.pendingDevours.length > 0
    && legalDevourCandidates(state, state.pendingDevours[0]).length === 0) {
    const pending = state.pendingDevours.shift();
    const e = event('devour_choice_resolved', {
      playerId: pending.playerId, sourceId: pending.sourceId,
      cardId: state.objects.get(pending.sourceId)?.cardId ?? null,
      done: true, skipped: true,
    });
    state.events.push(e);
    if (state.pendingDevours.length > 0) {
      state.turn.priorityPlayerId = state.pendingDevours[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
  }
  // Batch 57/B6b (Baral and Kari Zev): decyzja BEZ ŻADNEGO wariantu rzutu
  // (pusta ręka / brak czaru o mniejszej MV i wspólnym typie) nie ma czego
  // pytać — jedynym legalnym wyborem jest rezygnacja, więc silnik domyka ją
  // sam („wybory bez alternatywy są automatyczne" — ta sama rodzina co
  // auto-skip ślepych decyzji). Skutek „If you don't, create …" biegnie
  // normalnie: to on jest tu jedynym realnym wynikiem.
  if (state.pendingHandFreeCast
    && handFreeCastOffers(state, state.pendingHandFreeCast.playerId, state.pendingHandFreeCast).length === 0) {
    const pending = state.pendingHandFreeCast;
    state.pendingHandFreeCast = null;
    if (pending.elseEffect) {
      applyEffect(state, pending.elseEffect, {
        id: pending.sourceId, controllerId: pending.playerId,
        cardId: pending.sourceCardId, zone: 'none', kind: null,
      }, []);
    }
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    const e = event('hand_free_cast_resolved', {
      playerId: pending.playerId, sourceCardId: pending.sourceCardId,
      ...(pending.elseEffect ? { alternative: elseEffectSummary(pending.elseEffect) } : {}),
      declined: true, noCandidates: true,
    });
    state.events.push(e);
  }
  while (state.pendingDeliriumTargets.length > 0
    && !deliriumDecisionPending(state, state.pendingDeliriumTargets[0])) {
    const pending = state.pendingDeliriumTargets.shift();
    const e = event('delirium_target_resolved', {
      playerId: pending.playerId, sourceId: pending.sourceId,
      cardId: state.objects.get(pending.sourceId)?.cardId ?? null, noEffect: true,
    });
    state.events.push(e);
    if (state.pendingDeliriumTargets.length > 0) {
      state.turn.priorityPlayerId = state.pendingDeliriumTargets[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
  }
  // Ślepe wybory mentora (cel umarł/urósł, źródło zniknęło albo combat się
  // zakończył) zdejmujemy z głowy — jak przy celach pokoi lochu/delirium:
  // trigger bez legalnego celu nic nie robi i nie blokuje gry.
  while (state.pendingMentorTargets.length > 0
    && !mentorDecisionPending(state, state.pendingMentorTargets[0])) {
    const pending = state.pendingMentorTargets.shift();
    const e = event('mentor_target_resolved', {
      playerId: pending.playerId, sourceId: pending.sourceId,
      cardId: state.objects.get(pending.sourceId)?.cardId ?? null, noEffect: true,
    });
    state.events.push(e);
    if (state.pendingMentorTargets.length > 0) {
      state.turn.priorityPlayerId = state.pendingMentorTargets[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
  }
  // Ślepe decyzje CELU triggera (Temat 2): źródło zniknęło z pola bitwy,
  // intervening-if (CR 603.4) przestał zachodzić albo kandydaci wyparowali —
  // zdolność nic nie robi i nie blokuje gry (jak delirium/mentor).
  while (state.pendingTriggerTargets.length > 0
    && !triggerTargetDecisionPending(state, state.pendingTriggerTargets[0])) {
    const pending = state.pendingTriggerTargets.shift();
    const e = event('trigger_target_resolved', {
      playerId: pending.playerId, sourceId: pending.sourceId,
      cardId: pending.cardId, noEffect: true,
    });
    state.events.push(e);
    if (state.pendingTriggerTargets.length > 0) {
      state.turn.priorityPlayerId = state.pendingTriggerTargets[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
  }
  return state.events.slice(mark);
}

/**
 * M109 (Nightsnare): decyzję o odrzuceniu podejmuje zwykle ten, kto odrzuca
 * (CR 701.9b), ale bywa, że wskazuje ją KTO INNY („You may choose a nonland
 * card from it") — wtedy pending niesie chooserId.
 */
/**
 * M116 (Cuombajj Witches): kandydaci na cel wskazywany przez PRZECIWNIKA.
 * Deskryptor `spec` jest zwykłą specyfikacją celu (dziś `any_target`), więc
 * kandydatów liczy ta sama funkcja co dla czarów — z perspektywy
 * AKTYWUJĄCEGO (to jego zdolność celuje, CR 115.4).
 */
function opponentTargetCandidates(state, pending) {
  if (!pending) return [];
  const source = state.objects.get(pending.sourceId) ?? null;
  const all = legalTargetCandidates(state, pending.activatingPlayerId, pending.spec, source);
  const ownCreatures = all.filter((id) => state.objects.get(id)?.controllerId === pending.activatingPlayerId);
  const players = all.filter((id) => state.players.some((p) => p.id === id));
  const rest = all.filter((id) => !ownCreatures.includes(id) && !players.includes(id));
  return [...ownCreatures, ...rest, ...players];
}

function discardChooserId(pending) {
  return pending?.chooserId ?? pending?.playerId;
}

/**
 * Decydent pierwszej oczekującej blokującej decyzji — w TEJ SAMEJ kolejności,
 * w jakiej execute() sprawdza bramki (scry → surveil → backup → clash → cel
 * pokoju → poświęcenie → food → discover → explore → craft → stwór z ręki →
 * devour → endure → delirium → grób na wierzch → prawo legend). accepted()
 * nadaje temu graczowi priorytet, więc oferta (playerView) i walidacja
 * (execute) zawsze dotyczą tej samej decyzji — także gdy w jednej komendzie
 * powstało kilka decyzji różnych typów (skan wieloprzebiegowy, np. scry
 * z pokoju lochu i cel delirium z obrażeń triggera w tym samym upkeep).
 */
/**
 * M255/G — PIERWSZA oczekująca decyzja jako { playerId, kind }.
 *
 * Kolejność niżej to JEDYNY porządek rozstrzygania, kto decyduje: ta sama
 * funkcja zasila ofertę (playerView) i walidację (execute). `kind` pozwala
 * bramce execute zapytać wprost: „czy to MOJA decyzja jest pierwsza?" — bez
 * tego warunek „pendingExploits niepuste" blokował gracza, którego decyzja
 * była wcześniejsza (cel triggera), i oferta rozjeżdżała się z walidacją.
 */
/**
 * „Prosty zakres\" rzutu kartą spoza ręki — JEDNA definicja dla oferty i
 * walidacji wszystkich ścieżek, które rzucają kartę leżącą w innej strefie
 * bez wybierania jej kosztu z ręki: darmowy rzut z Discover (CR 701.57) i
 * rzut z wygnania po Vaanie, Street Thief.
 *
 * Powód istnienia (audyt PR #92, znalezisko 5): filtr miał trzy kopie —
 * ofertę Discover (zawężoną w M280/F), bramkę `resolve_exile_cast` i ofertę
 * Vaana. Kopie rozjeżdżały się w drugą stronę: oferta Discover mówiła „nie\",
 * a `execute()` i tak przyjmował `castFree: true` dla czaru celowanego, który
 * lądował na stosie bez celów i fizzlował (CR 608.2b). L48: oferta i
 * walidacja to JEDEN filtr.
 *
 * `allowTargets` — Discover nie enumeruje celów, więc czar celowany jest poza
 * jego zakresem; Vaan wystawia ziarna rzutu z deskryptorem celów (`epicCastOffers`)
 * i tam cele są dozwolone.
 *
 * `allowModes` — czar z „Choose one” (tryby). Audyt PR #93: wykluczenie trybów
 * powstało dla Discover, którego oferta nie pyta o tryb; unifikacja przeniosła
 * je jednak też na okno zdolności Vaana, gdzie oferta tryby ENUMERUJE
 * (`epicCastOffers`), a egzekucja ustawia `chosenMode`. Skutek był odwrotny do
 * zamierzonego: czar modalny wygnany przez Vaana nie dostawał ŻADNEJ oferty
 * rzutu, choć Oracle mówi „You may cast it” (ADR 0022). Tryb nie jest cechą
 * ścieżki płatności, tylko wyborem przy rzucie — więc zakres zależy od tego,
 * czy dana ścieżka potrafi ten wybór przenieść na stos (L48).
 *
 * `allowAura` — czysta aura (i bestow). Audyt PR #93, znalezisko E: Oracle
 * Vaana mówi po prostu „You may cast it”, a aura jest czarem z celem
 * wybieranym przy rzucie (CR 303.4a/601.2c) — okno, które wylicza
 * gospodarzy, może ją rozliczyć.
 *
 * `allowX` — koszt X (`spell.xCost`) i Fireball. Audyt PR #93: okno zdolności
 * płaci koszt many, więc X wybiera gracz (CR 107.3a) i karta jest rzucalna.
 *
 * Etap F/4: rzuty BEZ kosztu many (Discover, Epic, suspend, rebound) nie
 * używają już tego predykatu — idą przez `freeSpellCastOffers` /
 * `castSpellWithoutManaCost` (cele, tryby, X = 0 wg CR 107.3b, aury).
 *
 * `allowAdditionalCost` — koszt dodatkowy (CR 601.2h). Audyt PR #93: wykluczenie
 * powstało dla ścieżek, które kosztu NIE rozliczają (dawna oferta Discover),
 * ale okno zdolności Vaana rozlicza go w `castSpell` (ofiara albo dopłata),
 * a darmowe rzuty w `payFreeCastAdditionalCost` (CR 118.9d: rzut bez
 * kosztu many nadal płaci koszty dodatkowe). O ofercie kosztu dodatkowego
 * decyduje `freeCastAdditionalCostVariants`, nie ten predykat.
 */
function outsideHandCastScope(card, {
  allowTargets = false, allowModes = false, allowAdditionalCost = false, allowX = false, allowAura = false,
} = {}) {
  if (!card) return false;
  // CR 305.1: land nie jest czarem — nigdy nie „się rzuca\", nawet za darmo.
  if (card.kind === 'land' || (card.types ?? []).includes('Land')) return false;
  if (card.kind === 'spell') {
    const spell = card.spell ?? {};
    if (!['instant', 'sorcery'].includes(spell.timing)) return false;
    if (!allowX && (spell.xCost || spell.fireball)) return false;
    if (!allowAdditionalCost && spell.additionalCost) return false;
    if (!allowModes && spell.modes) return false;
    if (!allowTargets && (spell.targets ?? []).length > 0) return false;
    return true;
  }
  // Czyste aury mają własną ścieżkę celu (castAuraSpell); okno zdolności, które
  // wylicza gospodarzy (`allowAura`), może ją rozliczyć (audyt PR #93, znalezisko E).
  return ['creature', 'artifact', 'enchantment'].includes(card.kind) && (allowAura || !card.aura);
}

function firstPendingDecision(state) {
  // M431: decyzja kroku odkręcania jest PIERWSZA w kolejności — jej bramka w
  // `execute` siedzi przed resztą, więc oferta, priorytet i walidacja muszą
  // wskazywać ten sam wpis (klasa L48, zmierzona w Batch 47).
  if (state.pendingUntapChoice) return { playerId: state.pendingUntapChoice.playerId, kind: 'untapChoice' };
  if (state.pendingTriggerOrder) return { playerId: state.pendingTriggerOrder.groups[state.pendingTriggerOrder.index].playerId, kind: 'triggerOrder' };
  if (state.pendingRiotChoice) return { playerId: state.pendingRiotChoice.playerId, kind: 'riotChoice' };
  if (state.pendingMulligans.length > 0) return { playerId: state.pendingMulligans[0], kind: 'mulligan' };
  if (state.pendingMulliganBottom) return { playerId: state.pendingMulliganBottom.playerId, kind: 'mulliganBottom' };
  if (state.pendingScry) return { playerId: state.pendingScry.playerId, kind: 'scry' };
  if (state.pendingSurveil) return { playerId: state.pendingSurveil.playerId, kind: 'surveil' };
  // Kolejność bramek execute: scry → surveil → reveal_order → proliferate →
  // modal_trigger → damage_target → backups → … (Batch 22/23: Stomping Slabs,
  // Courage in Crisis, Etherwrought Page). Gdy kilka decyzji czeka naraz,
  // pierwszy właściciel musi odpowiadać kolejności bramek execute — inaczej
  // oferowana komenda byłaby odrzucona wcześniejszą bramką.
  if (state.pendingRevealOrder) return { playerId: state.pendingRevealOrder.playerId, kind: 'revealOrder' };
  if (state.pendingProliferate) return { playerId: state.pendingProliferate.playerId, kind: 'proliferate' };
  if (state.pendingModalTrigger) return { playerId: state.pendingModalTrigger.playerId, kind: 'modalTrigger' };
  if (state.pendingLookTopN) return { playerId: state.pendingLookTopN.playerId, kind: 'lookTopN' };
  if (state.pendingManifestDread) return { playerId: state.pendingManifestDread.playerId, kind: 'manifestDread' };
  if (state.pendingSatyrLook) return { playerId: state.pendingSatyrLook.playerId, kind: 'satyrLook' };
  if (state.pendingEscapeExile) return { playerId: state.pendingEscapeExile.playerId, kind: 'escapeExile' };
  if (state.pendingDelveExile) return { playerId: state.pendingDelveExile.playerId, kind: 'delveExile' };
  if (state.pendingRevealChoice) return { playerId: state.pendingRevealChoice.playerId, kind: 'revealChoice' };
  // M258: podczas TRWAJĄCEJ sekwencji odrzuceń pierwszą decyzją jest
  // odrzucanie (bramka madness ma wyjątek dla resolve_discard_choice) —
  // oferta, walidacja i priorytet muszą wskazywać to samo (L48).
  if (state.pendingMadnessCast && !state.pendingDiscardChoice) {
    return { playerId: state.pendingMadnessCast.playerId, kind: 'madnessCast' };
  }
  if (state.pendingDamageDivision) return { playerId: state.pendingDamageDivision.playerId, kind: 'damageDivision' };
  if (state.pendingGraveFreeCast) return { playerId: state.pendingGraveFreeCast.playerId, kind: 'graveFreeCast' };
  if (state.pendingHandFreeCast) return { playerId: state.pendingHandFreeCast.playerId, kind: 'handFreeCast' };
  if (state.pendingExileCast) return { playerId: state.pendingExileCast.playerId, kind: 'exileCast' };
  if (state.pendingEpicExperiment) return { playerId: state.pendingEpicExperiment.playerId, kind: 'epicExperiment' };
  if (state.pendingSuspendCast) return { playerId: state.pendingSuspendCast.playerId, kind: 'suspendCast' };
  if (state.pendingReboundCast) return { playerId: state.pendingReboundCast.playerId, kind: 'reboundCast' };
  if (state.pendingOpponentTarget) return { playerId: state.pendingOpponentTarget.playerId, kind: 'opponentTarget' };
  if (state.pendingDamageTarget) return { playerId: state.pendingDamageTarget.playerId, kind: 'damageTarget' };
  if (state.pendingRedirectChoice) return { playerId: state.pendingRedirectChoice.playerId, kind: 'redirectChoice' };
  if (state.pendingFertileThicket) return { playerId: state.pendingFertileThicket.controllerId, kind: 'fertileThicket' };
  if (state.pendingSpringbloom) return { playerId: state.pendingSpringbloom.controllerId, kind: 'springbloom' };
  if (state.pendingIndex) return { playerId: state.pendingIndex.playerId, kind: 'index' };
  if (state.pendingOptionalDraw) return { playerId: state.pendingOptionalDraw.playerId, kind: 'optionalDraw' };
  if (state.pendingColorChoice) return { playerId: state.pendingColorChoice.playerId, kind: 'colorChoice' };
  if (state.pendingBackups.length > 0) return { playerId: state.pendingBackups[0].playerId, kind: 'backup' };
  if (state.pendingClash) return { playerId: state.pendingClash.choices[0], kind: 'clash' };
  if (state.pendingUndercityRoute) return { playerId: state.pendingUndercityRoute.playerId, kind: 'undercityRoute' };
  if (state.pendingFabricate) return { playerId: state.pendingFabricate.playerId, kind: 'fabricate' };
  // Ślepe wpisy decyzji pokoju (wszyscy kandydaci zniknęli od utworzenia
  // decyzji — M33/A2, kontrakt testu room-targets-staleness) NIE blokują
  // gry — dokładnie jak ślepe wpisy celu triggera poniżej. Gaśnięcie
  // sprząta execute() przy pierwszej kolejnej komendzie, a priorytet ma
  // pierwszy ŻYWY wpis. Bez filtra warunek `firstDecisionOwner == null`
  // (Batch 47, audyt PR #86/N2) zatrzaskiwał ofertę pass przy ślepej
  // decyzji pokoju.
  if (state.pendingRoomTargets.some((rtPending) => legalRoomTargetCandidates(state, rtPending).length > 0)) {
    return { playerId: state.pendingRoomTargets.find((rtPending) => legalRoomTargetCandidates(state, rtPending).length > 0).playerId, kind: 'roomTarget' };
  }
  if (state.pendingSearchChoice) return { playerId: state.pendingSearchChoice.playerId, kind: 'searchChoice' };
  if (state.pendingPayOrSacrifice) return { playerId: state.pendingPayOrSacrifice.playerId, kind: 'payOrSacrifice' };
  if (state.pendingOptionalPay) return { playerId: state.pendingOptionalPay.playerId, kind: 'optionalPay' };
  if (state.pendingCounterPay) return { playerId: state.pendingCounterPay.playerId, kind: 'counterPay' };
  if (state.pendingWardPay) return { playerId: state.pendingWardPay.playerId, kind: 'wardPay' };
  // M72 (Batch 29): decyzje „you may" (optional trigger — Curiosity draw,
  // Veiled cloak) kolejkują się PRZED celami triggerów, bo bramka execute dla
  // pendingOptionalTrigger jest wcześniejsza niż dla pendingTriggerTargets
  // (inaczej oferowany resolve_trigger_target byłby odrzucany bramką optional
  // trigger — deadlock w benchmarku).
  if (state.pendingOptionalTrigger) return { playerId: state.pendingOptionalTrigger.playerId, kind: 'optionalTrigger' };
  if (state.pendingEnterAsCopy) return { playerId: state.pendingEnterAsCopy.playerId, kind: 'enterAsCopy' };
  if (state.pendingDestroyEquipment) return { playerId: state.pendingDestroyEquipment.playerId, kind: 'destroyEquipment' };
  if (state.pendingOptionalSpellEffect) return { playerId: state.pendingOptionalSpellEffect.playerId, kind: 'optionalSpellEffect' };
  if (state.pendingCopyTargets) return { playerId: state.pendingCopyTargets.playerId, kind: 'copyTargets' };
  // Ślepe wpisy celu triggera (źródło zniknęło, intervening-if nie zachodzi)
  // nie blokują gry — pierwszy ŻYWY wpis przejmuje priorytet (jak delirium).
  if (state.pendingTriggerTargets.some((p) => triggerTargetDecisionPending(state, p))) {
    return { playerId: state.pendingTriggerTargets.find((p) => triggerTargetDecisionPending(state, p)).playerId, kind: 'triggerTarget' };
  }
  // M66 (R): rozdzielanie obrażeń — PO decyzjach celów triggerów, bo bramka
  // execute dla pendingTriggerTargets jest wcześniejsza (triggery z obrażeń
  // combatu mogą czekać, gdy drugi pass kolejkuje przydział obrażeń).
  if (state.pendingDamageAssignment) return { playerId: state.pendingDamageAssignment.playerId, kind: 'damageAssignment' };
  if (state.pendingReplacementChoice) return { playerId: state.pendingReplacementChoice.playerId, kind: 'replacementChoice' };
  if (state.pendingExploits.length > 0) return { playerId: state.pendingExploits[0].playerId, kind: 'exploit' };
  if (state.pendingRevealExile) return { playerId: state.pendingRevealExile.playerId, kind: 'revealExile' };
  if (state.pendingMoonlitChoice) return { playerId: state.pendingMoonlitChoice.playerId, kind: 'moonlitChoice' };
  if (state.pendingLandTypeChoice) return { playerId: state.pendingLandTypeChoice.playerId, kind: 'landTypeChoice' };
  if (state.pendingLibraryPlacement) return { playerId: state.pendingLibraryPlacement.playerId, kind: 'libraryPlacement' };
  if (state.pendingDiscardChoice) return { playerId: discardChooserId(state.pendingDiscardChoice), kind: 'discardChoice' };
  if (state.pendingHandTopChoice) return { playerId: state.pendingHandTopChoice.playerId, kind: 'handTopChoice' };
  if (state.pendingSacrifice) return { playerId: state.pendingSacrifice.playerId, kind: 'sacrifice' };
  if (state.pendingFoodChoice) return { playerId: state.pendingFoodChoice.playerId, kind: 'foodChoice' };
  if (state.pendingAmass) return { playerId: state.pendingAmass.playerId, kind: 'amass' };
  if (state.pendingDiscover) return { playerId: state.pendingDiscover.playerId, kind: 'discover' };
  if (state.pendingExplore) return { playerId: state.pendingExplore.playerId, kind: 'explore' };
  if (state.pendingCraftExile) return { playerId: state.pendingCraftExile.playerId, kind: 'craftExile' };
  if (state.pendingAuraHost) return { playerId: state.pendingAuraHost.playerId, kind: 'auraHost' };
  if (state.pendingHandCreature) return { playerId: state.pendingHandCreature.playerId, kind: 'handCreature' };
  if (state.pendingDevours.length > 0) return { playerId: state.pendingDevours[0].playerId, kind: 'devour' };
  if (state.pendingEndures.length > 0) return { playerId: state.pendingEndures[0].playerId, kind: 'endure' };
  if (state.pendingDeliriumTargets.length > 0) return { playerId: state.pendingDeliriumTargets[0].playerId, kind: 'delirium' };
  if (state.pendingMentorTargets.length > 0) return { playerId: state.pendingMentorTargets[0].playerId, kind: 'mentor' };
  if (state.pendingGraveyardToTop) return { playerId: state.pendingGraveyardToTop.playerId, kind: 'graveyardToTop' };
  return state.pendingLegendChoice?.playerId ? { playerId: state.pendingLegendChoice.playerId, kind: 'legendChoice' } : null;
}

/** Zachowane dla istniejących wywołań: sam identyfikator gracza (jak dawniej). */
function firstPendingDecisionPlayerId(state) {
  return firstPendingDecision(state)?.playerId ?? null;
}

/**
 * M255/G — jedna reguła dla oferty (playerView) i walidacji (execute).
 *
 * Bramka „exploit" w execute odrzucała KAŻDĄ komendę dowolnego gracza, gdy
 * tylko `pendingExploits` był niepusty. Oferta tymczasem blokuje gracza
 * wyłącznie wtedy, gdy jego decyzja jest PIERWSZA w kolejce
 * (`blockedByOthersDecision` z `firstPendingDecisionPlayerId`). Gdy cel
 * triggera (p2) czekał przed exploitem (p1), oferta dawała p2
 * `resolve_trigger_target`, a execute odrzucał ją wcześniejszą bramką
 * exploitu — „Bot wybrał nielegalną komendę: exploit_unresolved"
 * (macierz: aggro(tarkir-bg) vs random(theros), seed 1003).
 *
 * Wzorzec jak przy `closingCombatPassBlocked` (M255/F): o tym, czyja decyzja
 * blokuje, rozstrzyga JEDNA funkcja wołana z obu stron, nie dwa warunki.
 */
function exploitDecisionPendingFor(state, playerId) {
  if (state.status !== 'active' || state.pendingExploits.length === 0) return false;
  const first = firstPendingDecision(state);
  return first != null && first.kind === 'exploit' && first.playerId === playerId;
}

/**
 * M359 (brąz II, CR 514.3/514.3a — mtg.wiki/page/Ending_phase, CR 2026-08-07).
 *
 * Typy zdarzeń świadczące o AKTYWNOŚCI STOSU w cleanupie: rzucony czar,
 * odpalona zdolność (stosowa — tap_for_mana emituje `mana_produced`, więc
 * zdolności many nie otwierają priorytetu) oraz odpalony TRIGGER. Trzy
 * kolejki triggerów nie emitują `ability_triggered` (modalne, opcjonalne
 * „you may” i exploit) — ich własne `*_required` liczy się wprost.
 * Celowo BRAK tu `discard_choice_required` z limitu ręki (CR 514.1):
 * akcja turowa nie daje priorytetu i nie otwiera pętli.
 */
const CLEANUP_ACTIVITY_EVENT_TYPES = new Set([
  'spell_cast', 'aura_spell_cast', 'ability_activated', 'ability_triggered',
  'modal_trigger_required', 'optional_trigger_required', 'exploit_choice_required',
  // Madness (CR 702.35a): decyzja po rozstrzygnięciu triggera jest
  // dodatkowym dowodem aktywności cleanupu.
  'madness_ready_required',
]);

/**
 * Audyt PR #123 / A1 (CR 514.3a, klasa L16): dowód wykonania AKCJI STANOWYCH
 * w strumieniu zdarzeń. Reguła otwiera priorytet nie tylko po triggerach —
 * dosłownie (mtg.wiki/page/Ending_phase, CR 2026-08-07): „the game checks to
 * see if any state-based actions would be performed AND/OR any triggered
 * abilities are waiting… If so, those state-based actions are performed,
 * then those triggered abilities are put on the stack, then the active
 * player gets priority." Zestaw dowodów = zdarzenia, które w ZAMKNIĘTYM
 * cleanupie (pusty stos, brak decyzji — efekty żyją na stosie) może wyemitować
 * wyłącznie ścieżka SBA:
 *  - `creature_destroyed` — emitowany WYŁĄCZNIE przez destruction.js
 *    z cause==='sba' (śmierć stwora, np. 704.5f po zejściu buffa EOT);
 *  - `object_moved` z polem `sba` — SBA-owa śmierć NIE-stwora
 *    (planeswalker bez lojalności, CR 306.9);
 *  - `permanent_sacrificed` — w zamkniętym cleanupie jedyne źródło to SBA
 *    Sagi z ostatnim rozdziałem (704.5s);
 *  - `token_ceased_to_exist` — SBA tokenu poza bitwą (CR 704.5e/111.7,
 *    patrz state-based.js);
 *  - `counter_removed` — anihilacja +1/+1/−1/−1 (SBA; w zamkniętym
 *    cleanupie removeCounter nie ma innego wywołującego).
 * Świadomie POZA zestawem: `object_moved` bez `sba` (discard limitu ręki
 * 514.1 emituje object_moved — akcja turowa, patrz CLEANUP_ACTIVITY powyżej),
 * `player_lost` (koniec gry — priorytet bez znaczenia) oraz
 * `legend_rule_choice_started` (stawia decyzję blokującą firstPendingDecision,
 * priorytet rozstrzygnie się po jej rozwiązaniu).
 */
function cleanupEventIsSbaEvidence(e) {
  if (e?.type === 'creature_destroyed') return true;
  if (e?.type === 'object_moved' && e.sba != null) return true;
  return e?.type === 'permanent_sacrificed'
    || e?.type === 'token_ceased_to_exist'
    || e?.type === 'counter_removed';
}

/** Czy w bieżącym cleanupie była aktywność stosu (CR 514.3a). */
function cleanupHadActivity(state) {
  const from = state.cleanupActivityFromEvent ?? 0;
  for (let i = from; i < state.events.length; i += 1) {
    if (CLEANUP_ACTIVITY_EVENT_TYPES.has(state.events[i]?.type)) return true;
    // Audyt PR #123 / A1: same SBA też otwierają okno („…and/or any
    // state-based actions would be performed…").
    if (cleanupEventIsSbaEvidence(state.events[i])) return true;
  }
  return false;
}

/**
 * Czy w cleanupie priorytet jest OTWARTY (CR 514.3a): stos niepusty, decyzja
 * madness w rozstrzyganiu (CR 702.35a) albo aktywność od wejścia.
 * Poza cleanupem zawsze true. JEDEN predykat dla oferty (playerView) i
 * walidacji (execute) — wzorzec M255/G, L48.
 */
export function cleanupPriorityOpen(state) {
  if (state.turn.step !== 'cleanup') return true;
  if (state.zones.stack.length > 0) return true;
  if ((state.madnessQueue?.length ?? 0) > 0 || state.pendingMadnessCast) return true;
  return cleanupHadActivity(state);
}

/**
 * Komendy z priorytetu zablokowane w ZAMKNIĘTYM cleanupie (CR 514.3:
 * „no spells can be cast and no abilities can be activated”). Decyzje
 * resolve_*, pass i concede przechodzą (rozstrzyganie to nie akcja
 * z priorytetu); akcje specjalne sorcery-speed (plot/suspend/warp/land)
 * mają własne bramki fazy. tap_for_mana jest na liście SŁUSZNIE mimo
 * CR 605.3a („whenever they have priority...”) — zdolność many wymaga
 * priorytetu, a zamknięty cleanup go nie daje (mtg.wiki/Mana_ability,
 * CR 08-2026); w OTWARTYM cleanupie zbiór nie obowiązuje.
 */
const CLEANUP_LOCKED_COMMANDS = new Set([
  'cast_permanent', 'cast_spell', 'cast_cleave', 'cast_escape', 'cast_flashback',
  'cast_adventure', 'cast_adventure_creature', 'activate_ability', 'tap_for_mana',
]);

// Oferta i walidacja szukania korzystają z tej samej listy stref (L48).
// Brak jawnego wyboru zachowuje domyślną strefę dla starszych replayów.
function searchDestinations(pending) {
  return pending.destinations ?? [pending.destination];
}

/**
 * Punkt zapisu każdej zaakceptowanej komendy. Centralnie uruchamia
 * state-based actions (idempotentne), waliduje inwarianty i dopiero wtedy
 * dopisuje komendę do logu replayu.
 */
// CR 702.35a/603.3: każde odrzucenie tworzy OSOBNY trigger na stosie,
// po dokończeniu bieżącego odrzucania i pozostałych decyzji. Kolejka nie
// jest decyzją o rzucie; ta pojawi się dopiero przy rozstrzygnięciu triggera.
function queueMadnessTriggers(state, events) {
  const queue = state.madnessQueue ?? [];
  if (queue.length === 0) return;
  state.madnessQueue = [];
  // APNAP: najpierw kontroler aktywny, potem pozostali; ostatni jest na górze.
  const playerOrder = state.players.map(p => p.id);
  const active = playerOrder.indexOf(state.turn.activePlayerId);
  const ordered = active < 0 ? playerOrder : [...playerOrder.slice(active), ...playerOrder.slice(0, active)];
  for (const playerId of ordered) {
    for (const pending of queue.filter(item => item.playerId === playerId)) {
      const card = state.objects.get(pending.objectId);
      const source = card ?? { id: pending.objectId, cardId: pending.cardId, controllerId: playerId };
      const entry = queueTriggerToStack(state, { trigger: { event: 'madness' }, effect: [] },
        { ...source, controllerId: playerId }, [], events, { madness: pending });
      state.madnessBatchTriggerIds.push(entry.id);
    }
  }
}

// ADR 0032: wspólny checkpoint ogłoszeń. Historyczna nazwa pola i funkcji
// (`pendingDeathTriggerBatch`) zostaje na czas migracji, ale partia obejmuje
// WSZYSTKIE zwykłe wyzwalacze okna, także modalne. Wybory kontrolerów są
// APNAP; cele/tryby/podziały ogłaszamy pojedynczo w kolejności umieszczania
// na stosie (od najniższego do najwyższego), bez priorytetu pomiędzy.
const isOrdinaryCheckpointTrigger = name => name !== 'ward';
const CHECKPOINT_BATCH_COMMANDS = new Set([
  'pass_priority', 'play_land', 'cast_spell', 'cast_permanent', 'cast_cleave',
  'cast_escape', 'cast_flashback', 'cast_adventure', 'cast_adventure_creature',
  'activate_ability', 'declare_attackers', 'declare_blockers', 'resolve_combat',
]);

function announceNextTriggerBatchSlot(state, batch, group) {
  group.announcements ??= [...(group.topFirst ?? group.keys)].reverse();
  group.announcementIndex ??= 0;
  while (group.announcementIndex < group.announcements.length) {
    const key = group.announcements[group.announcementIndex];
    const slot = batch.slots[key];
    if (slot.target) {
      state.pendingTriggerTargets = [{ ...slot.target, deathBatchSlotId: key }];
      state.turn.priorityPlayerId = group.playerId;
      return;
    }
    if (slot.modal) {
      state.pendingModalTrigger = { ...slot.modal, deathBatchSlotId: key, next: null };
      state.turn.priorityPlayerId = group.playerId;
      return;
    }
    // Wpis już jest na stosie (trigger bez celu) — nie ma publicznej decyzji.
    group.announcementIndex += 1;
  }
  batch.index += 1;
  advanceDeathTriggerBatch(state);
}

function continueTriggerBatchAnnouncement(state, slotKey) {
  const batch = state.pendingDeathTriggerBatch;
  if (!batch) return;
  const group = batch.groups.find(g => g.keys.includes(slotKey));
  if (!group) return;
  group.announcementIndex = (group.announcementIndex ?? 0) + 1;
  announceNextTriggerBatchSlot(state, batch, group);
}

function advanceDeathTriggerBatch(state) {
  const batch = state.pendingDeathTriggerBatch;
  if (!batch || state.pendingTriggerOrder || state.pendingTriggerTargets.length
    || state.pendingDamageDivision || state.pendingModalTrigger) return;
  if (batch.index < batch.groups.length) {
    const group = batch.groups[batch.index];
    if (!group.topFirst && group.keys.length > 1) {
      state.pendingTriggerOrder = { deathBatch: true, groups: [{ playerId: group.playerId,
        remaining: [...group.keys], topFirst: [] }], index: 0, restorePriorityTo: batch.restorePriorityTo };
      state.turn.priorityPlayerId = group.playerId;
      return;
    }
    group.topFirst ??= [...group.keys];
    announceNextTriggerBatchSlot(state, batch, group);
    return;
  }
  const inOrder = batch.groups.flatMap(group => [...group.topFirst].reverse()
    .map(key => batch.slots[key].stackId).filter(id => id && state.zones.stack.includes(id)));
  const batchIds = new Set(inOrder);
  state.zones.stack = [...state.zones.stack.filter(id => !batchIds.has(id)), ...inOrder];
  state.pendingDeathTriggerBatch = null;
  state.turn.priorityPlayerId = batch.restorePriorityTo;
}

function startDeathTriggerBatch(state, cmd, events, pendingBefore, restorePriorityTo, standaloneManaActivation = false, resolutionClosure = false) {
  const allowedCommand = CHECKPOINT_BATCH_COMMANDS.has(cmd.type)
    || (resolutionClosure && ['resolve_ward_pay_choice', 'resolve_optional_pay_choice'].includes(cmd.type));
  if (!allowedCommand || state.pendingDeathTriggerBatch || pendingBefore !== 0
    || state.pendingSpell || state.madnessQueue?.length || state.pendingDiscardChoice) return;
  if (cmd.type === 'activate_ability' && !standaloneManaActivation) {
    const activation = events.find(e => e.type === 'ability_activated' && e.onStack && e.stackEntryId);
    const entry = activation && state.objects.get(activation.stackEntryId);
    const cost = entry?.activatedEntry?.ability?.cost;
    if (!entry || !state.zones.stack.includes(entry.id) || cost?.discardCard || cost?.discardCards) return;
  }
  const allTargets = state.pendingTriggerTargets;
  if (allTargets.some(p => !isOrdinaryCheckpointTrigger(p.ability?.trigger?.event)
    || !triggerTargetDecisionPending(state, p))) return;
  const modalHead = state.pendingModalTrigger;
  const modals = [];
  for (let m = modalHead; m; m = m.next) modals.push(m);
  if (modals.some(m => !isOrdinaryCheckpointTrigger(m.ability?.trigger?.event))) return;
  // Żadna inna zaległa decyzja nie może być przestawiona przed końcem efektu.
  state.pendingTriggerTargets = [];
  state.pendingModalTrigger = null;
  const otherDecision = firstPendingDecision(state);
  state.pendingTriggerTargets = allTargets;
  state.pendingModalTrigger = modalHead;
  if (otherDecision) return;
  const ids = [...new Set(events.filter(e => e.type === 'ability_triggered' && e.stackEntryId)
    .map(e => e.stackEntryId))].filter(id => state.zones.stack.includes(id)
      && isOrdinaryCheckpointTrigger(state.objects.get(id)?.triggerEntry?.ability?.trigger?.event));
  if (ids.length + allTargets.length + modals.length < 2) return;
  const players = state.players.map(p => p.id);
  const activeIndex = players.indexOf(state.turn.activePlayerId);
  const ordered = activeIndex < 0 ? players : [...players.slice(activeIndex), ...players.slice(0, activeIndex)];
  const slots = {};
  for (const id of ids) {
    const entry = state.objects.get(id);
    slots[id] = { playerId: entry.controllerId, cardId: entry.cardId,
      trigger: entry.triggerEntry.ability.trigger.event, stackId: id, target: null, modal: null };
  }
  for (const [index, target] of allTargets.entries()) {
    const key = `death-target-${index}`;
    slots[key] = { playerId: target.playerId, cardId: target.cardId,
      trigger: target.ability.trigger.event, stackId: null, modal: null,
      target: { ...target, deathBatchSlotId: key, restorePriorityTo } };
  }
  for (const [index, modal] of modals.entries()) {
    const key = `death-modal-${index}`;
    const { next: _next, ...rest } = modal;
    slots[key] = { playerId: modal.playerId, cardId: modal.cardId,
      trigger: modal.ability?.trigger?.event ?? null, stackId: null, target: null,
      modal: { ...rest, restorePriorityTo } };
  }
  const keys = Object.keys(slots);
  const groups = ordered.map(playerId => ({ playerId,
    keys: keys.filter(key => slots[key].playerId === playerId), topFirst: null }))
    .filter(group => group.keys.length);
  if (groups.flatMap(group => group.keys).length !== keys.length) return;
  state.pendingTriggerTargets = [];
  state.pendingModalTrigger = null;
  state.pendingWardAnnouncements ??= [];
  state.pendingDeathTriggerBatch = { groups, slots, index: 0, restorePriorityTo };
  advanceDeathTriggerBatch(state);
}

// A106/A107 / CR 603.3b + 702.21a: Ward z ogłoszenia celów zwykłej partii
// wchodzi nad nią jako osobna partia. Kontrolerowie wybierają kolejność APNAP,
// a przy wielu Ward jednego kontrolera — kolejność własnych zdolności.
function startWardTriggerOrder(state, ids, restorePriorityTo) {
  if (!ids.length) return;
  const players = state.players.map(p => p.id);
  const active = players.indexOf(state.turn.activePlayerId);
  const ordered = active < 0 ? players : [...players.slice(active), ...players.slice(0, active)];
  const groups = ordered.map(playerId => ({ playerId,
    remaining: ids.filter(id => state.objects.get(id)?.controllerId === playerId), topFirst: [] }))
    .filter(group => group.remaining.length);
  const batch = new Set(ids);
  state.zones.stack = [...state.zones.stack.filter(id => !batch.has(id)), ...groups.flatMap(g => g.remaining)];
  const first = groups.findIndex(group => group.remaining.length > 1);
  if (first < 0) {
    state.turn.priorityPlayerId = restorePriorityTo;
    return;
  }
  state.pendingTriggerOrder = { groups, index: first, restorePriorityTo };
  state.turn.priorityPlayerId = groups[first].playerId;
}

function accepted(state, cmd, result, standaloneManaActivation = false, resolutionTriggerIds = []) {
  // Zgłoszenie właściciela / czerwone CI (2026-10-10, audyt remisów, para
  // dominaria-wu|worek-mroczny seed 4012, karta Impulse): czar, którego
  // OSTATNI (lub jedyny) efekt kolejkuje blokującą decyzję, zostawia
  // `state.pendingSpell = { stackId, effects: [] }`. Handler decyzji sprząta
  // własne `pending*`, ale wznowienie wstrzymanego czaru robi tylko część
  // handlerów (scry/surveil/index/manifest_dread…) — reszta (m.in.
  // `resolve_look_top_choice`, `resolve_satyr_look`) kończy na `accepted()`.
  // Efekt: `pendingSpell` wisi na zawsze, a pierwszy późniejszy ruch obiektu
  // wywala niezmiennik „Pending spell odwołuje się do nieistniejącego czaru”.
  // Naprawa KLASY w jednym miejscu zamiast łatania ~35 handlerów z osobna
  // (łatwo któryś pominąć): jeśli czar wciąż jest na stosie i NIC już nie
  // czeka na decyzję — czyli nikt go nigdy nie wznowi — dokańczamy go tutaj.
  // Strażnik `firstPendingDecision` gwarantuje, że normalna ścieżka (decyzja
  // w środku listy efektów) nietknięta: hook odpala TYLKO w stanie, w którym
  // czar byłby porzucony. Wzorzec i strażnik ten sam co promocja madness niżej.
  const stuckSpell = state.pendingSpell;
  if (stuckSpell && !firstPendingDecision(state)
    && state.objects.get(stuckSpell.stackId)?.zone === 'stack') {
    state.pendingSpell = null;
    // resumeSuspendedSpell może znów zawiesić czar na zagnieżdżonej decyzji —
    // wtedy złapie go accepted() następnej komendy (i firstPendingDecision).
    result.events = [...(result.events ?? []), ...resumeSuspendedSpell(state, stuckSpell)];
  }
  // CR 117.3c/117.4 (M90, bug C1): passy muszą następować po sobie BEZ akcji
  // pomiędzy — dopiero wtedy rozstrzyga się wierzch stosu. Każda zaakceptowana
  // komenda inna niż pass (rzut czaru, zdolność, ląd, deklaracja, decyzja
  // resolve_*) zeruje więc licznik passów. Bez tego sekwencja „człowiek pass →
  // bot rzuca instant → bot pass" liczyła się jako pełna runda i czar bota
  // rozstrzygał się BEZ okna na odpowiedź (zgłoszenie właściciela: Carrion
  // Call — „brak okna na instant w odpowiedzi mimo many").
  if (cmd.type !== 'pass_priority') state.turn.passes = 0;
  // ADR 0032: Ward z celów checkpointu czeka na drugi przebieg ogłoszenia.
  // W trakcie płatności (Ward/optional) wpisy i tak są odroczone; nie zaczynamy
  // tam zbierania Ward, żeby nie zmieniać semantyki zamknięcia płatności.
  if (state.pendingWardAnnouncements == null && !state.pendingWardPay && !state.pendingOptionalPay) {
    state.pendingWardAnnouncements = [];
  }
  // ADR 0032 / CR 117.5: wpisy istniejące przed SBA nie mogą wejść do nowej
  // partii kontynuacji po SBA (np. właśnie ogłoszone cele/tryby).
  const stackBeforeSba = new Set(state.zones.stack);
  const sbaEvents = runStateBasedActions(state);
  if (sbaEvents.length > 0) result.events = [...result.events, ...sbaEvents];
  // Zdolności triggerowane (dies, combat damage) rozstrzygają się po SBA,
  // skanując zdarzenia bieżącej komendy (łącznie ze śmiercią z SBA).
  const triggerTargetsBefore = state.pendingTriggerTargets.length;
  const triggerPriorityBefore = state.turn.priorityPlayerId;
  const triggerEvents = processTriggers(state, result.events);
  if (triggerEvents.length > 0) result.events = [...result.events, ...triggerEvents];
  // Rozstrzyganie czaru/wybór odrzuceń musi się skończyć, zanim pojawią
  // się na stosie wyzwolone w jego trakcie zdolności (CR 117.5, 603.3).
  if (state.pendingDiscardChoice || state.madnessQueue?.length) {
    // Draw może odpalić Lorescale Coatl jeszcze PRZED wyborem karty do
    // odrzucenia (Talion's Messenger). Zapisujemy wszystkie powstałe w tym
    // samym nierozstrzygniętym oknie wpisy, a także refleks, którego cel
    // wybrano w kolejnej komendzie.
    for (const e of result.events ?? []) {
      if (e.type === 'ability_triggered' && e.stackEntryId) state.madnessBatchTriggerIds.push(e.stackEntryId);
    }
  }
  // ADR 0032: oczekujący cel/tryb jest częścią ogłaszania tej samej partii,
  // a nie osobną instrukcją blokującą utworzenie wpisów madness. Inne decyzje
  // (np. scry w środku czaru) nadal wstrzymują domknięcie okna.
  const madnessDecision = firstPendingDecision(state);
  const madnessAnnouncement = madnessDecision
    && ['triggerTarget', 'modalTrigger', 'damageDivision'].includes(madnessDecision.kind);
  if (state.madnessQueue?.length && (!madnessDecision || madnessAnnouncement) && !state.pendingSpell) {
    queueMadnessTriggers(state, result.events);
  }
  if (!state.pendingDiscardChoice && !state.madnessQueue?.length && state.madnessBatchTriggerIds.length) {
    // Jedno wejście do checkpointu: identyfikatory madness z całego okna
    // (także z wcześniejszych komend odrzucania) plus bieżące zdarzenia.
    // Nie dopisujemy syntetycznych zdarzeń do logu — służą tylko zebraniu partii.
    const madnessIds = [...new Set(state.madnessBatchTriggerIds)];
    const madnessEvents = madnessIds.map((stackEntryId) => ({ type: 'ability_triggered', stackEntryId }));
    startDeathTriggerBatch(state, { type: 'pass_priority' }, [...result.events, ...madnessEvents],
      0, triggerPriorityBefore);
    if (state.pendingDeathTriggerBatch || !firstPendingDecision(state)) {
      state.madnessBatchTriggerIds = [];
    }
  } else if (!state.pendingDiscardChoice && !state.madnessQueue?.length) {
    // Zakończony discard bez madness nie pozostawia danych dla kolejnej akcji.
    state.madnessBatchTriggerIds = [];
  }
  // Trackery Bloodthirst/Morbid: skan zdarzeń bieżącej komendy.
  // F (zgłoszenie właściciela 2026-10-29, Caravan Vigil): warunek stał na
  // JEDNYM typie zdarzenia (`object_moved`), którego ścieżka śmierci od
  // obrażeń (SBA → `creature_destroyed`) ani od zniszczenia czarem
  // (`permanent_destroyed`) nie emituje — flaga Morbida zostawała `false`
  // w typowej grze. Teraz czyta wspólny predykat triggerów (L41: jedno
  // miejsce odpowiada na „czy stwór umarł”, CR 700.4 + 603.10a).
  for (const e of result.events) {
    if (eventIsCreatureDeath(state, e)) state.creatureDiedThisTurn = true;
    // Landfall: land wszedł pod kontrolę gracza w tej turze (zdarzenie
    // wejścia na pole bitwy z kind land — jak creatureDiedThisTurn).
    // M167/G (uwaga właściciela, Mysteries of the Deep): ścieżka play_land
    // emituje WYŁĄCZNIE land_played (bez permanent_entered_battlefield),
    // więc tracker nie widział NAJCZĘSTSZEGO wejścia lądu — wszystkie
    // warunki landEnteredThisTurn były martwe po zwykłym zagranieniu lądu.
    if ((e.type === 'permanent_entered_battlefield' || e.type === 'land_played') && e.object?.kind === 'land' && e.object?.controllerId) {
      const ctrl = e.object.controllerId;
      state.landEnteredThisTurn = {
        ...(state.landEnteredThisTurn ?? {}),
        [ctrl]: (state.landEnteredThisTurn?.[ctrl] ?? 0) + 1,
      };
    }
    // Bloodthirst (CR 702.54a — „If an opponent was dealt damage this turn"):
    // warunkiem jest ODBIORCA obrażeń, więc znacznik stawiamy per gracz,
    // który je dostał. Kontroler źródła nie ma znaczenia (M12 FAQ 2011-05-25
    // — także samouszkodzenie przeciwnika się liczy); jego odczyt był zresztą
    // zawodny: po rozstrzygnięciu czaru obiekt źródła znika ze `state.objects`,
    // więc przy zwykłym Shocku w przeciwnika znacznik nie powstawał wcale.
    // Zapobieżone obrażenia nie są zadane (CR 615.6) — obe ścieżki obrażeń
    // (combat i niecombat) niosą w evencie kwotę FAKTYCZNIE zadaną, więc
    // amount 0 nie liczy się.
    if (e.type === 'damage_dealt' && e.amount > 0 && state.players.some((pl) => pl.id === e.target)) {
      state.damageTakenByPlayerThisTurn = { ...(state.damageTakenByPlayerThisTurn ?? {}), [e.target]: true };
    }
  }
  // Ślepe decyzje gasimy także PO triggerach — kandydat mógł zniknąć od
  // zdarzeń tej komendy (np. cel pokoju zginął od obrażeń triggera).
  const prunedEvents = pruneDeadPendingDecisions(state);
  if (prunedEvents.length > 0) result.events = [...result.events, ...prunedEvents];
  // CR 704.5d: token poza polem bitwy przestaje istnieć. Usuwamy PO triggerach
  // (dies musiał zobaczyć obiekt w grobie) i PO przycięciu ślepych decyzji —
  // tokeny nie mogą być kandydatami decyzji (np. wybór z grobu — „karty").
  // Tokeny rozpoznajemy po cardId z prefiksem `token_` (tworzy je
  // createBattlefieldToken); karty (z Scryfall albo testowe) mają pełne
  // cardId jak „stomping-slabs" i pole `name` zostawiamy na nich.
  // M343/F5: to także SBA — nie wolno omijać wspólnej bramki, gdy czar
  // czeka na decyzję. Token znika dopiero po dokończeniu rozstrzygania.
  const offBattlefieldTokens = stateBasedActionsOpen(state)
    ? [...state.objects.values()].filter((o) => typeof o.cardId === 'string' && o.cardId.startsWith('token_')
      && o.isToken && o.zone !== 'battlefield')
    : [];
  if (offBattlefieldTokens.length > 0) {
    for (const token of offBattlefieldTokens) {
      // CR 704.5d (root cause Batch 24, ujawniony przez Moonlit Meditation +
      // Feedback): token poza polem bitwy przestaje istnieć — najpierw odczep
      // ZAŁĄCZNIKI (aury/equipment na tokenie), inaczej dangle
      // („załącznik wskazuje nieistniejącego gospodarza") łapany przez
      // inwarianty przy następnym ruchu obiektu.
      // M191 (regresja ujawniona benchmarkiem po dodaniu Guildscorn Ward):
      // warunek `token.zone === 'battlefield'` był MARTWY — ta pętla z
      // definicji przetwarza tokeny POZA polem bitwy (filtr wyżej), więc
      // odpięcie nigdy się nie wykonywało. Aura przypięta do tokena, który
      // zniknął, zostawała ze wskaźnikiem na nieistniejący obiekt i
      // wywracała partię na inwariancie. Odpinamy ZAWSZE (L44: komentarz
      // opisywał zamiar, którego kod nie realizował).
      detachAttachmentsFromHost(state, token.id);
      state.zones[token.zone] = (state.zones[token.zone] ?? []).filter((id) => id !== token.id);
      state.objects.delete(token.id);
    }
  }
  // Zgłoszenie właściciela B2 (2026-09-10), CR 715.4 / 704.5s: poświęcenie
  // Sagi, której rozdział zszedł ze stosu. PO triggerach (jak cleanup tokenów
  // z CR 704.5d powyżej), bo rozdział dołożony właśnie licznikiem lore
  // (proliferate — CR 701.34 → 715.2b) musi najpierw trafić na stos: CR 704.3
  // powtarza akcje stanowe dopiero po włożeniu triggerów na stos.
  const sagaEvents = sacrificeFinishedSagas(state);
  if (sagaEvents.length > 0) {
    result.events = [...result.events, ...sagaEvents];
    // Poświęcenie to śmierć permanenta (Shiva to Enchantment Creature) —
    // triggery śmierci muszą zobaczyć to zdarzenie w tym samym przebiegu.
    const sagaTriggerEvents = processTriggers(state, sagaEvents);
    if (sagaTriggerEvents.length > 0) result.events = [...result.events, ...sagaTriggerEvents];
  }
  // Także triggery ofiary Sagi należą do tego checkpointu; najpierw zbierz
  // pełną partię, dopiero potem rozpocznij kontrolowane ogłaszanie celów.
  startDeathTriggerBatch(state, cmd, result.events, triggerTargetsBefore, triggerPriorityBefore, standaloneManaActivation);
  // A84/A101: wpisy ogłoszone w oknie rozstrzygania (Ward lub płatność
  // opcjonalna) tworzą partię APNAP także z celami czekającymi z poprzednich
  // komend. Zwykły batch nie startuje, bo pendingTriggerTargets istniały przed
  // komendą; domknięcie płatności przekazuje identyfikatory tej partii jawnie.
  if (resolutionTriggerIds.length && !state.pendingDeathTriggerBatch) {
    const batchEvents = [...result.events, ...resolutionTriggerIds.map((id) => ({ type: 'ability_triggered', stackEntryId: id }))];
    startDeathTriggerBatch(state, cmd, batchEvents, 0, triggerPriorityBefore, false, true);
  }
  // ADR 0032 / CR 117.5: po SBA mogą powstać NOWE wyzwalacze (np. śmierć
  // od SBA). Dla komend ogłoszenia nie startujemy partii z ich własnych
  // zdarzeń, ale kontynuacja łapie wyłącznie wpisy spoza stackBeforeSba.
  if (!state.pendingDeathTriggerBatch) {
    const continuationEvents = result.events.filter(e => e.type === 'ability_triggered'
      && e.stackEntryId && !stackBeforeSba.has(e.stackEntryId));
    if (continuationEvents.length || state.pendingTriggerTargets.length > triggerTargetsBefore) {
      startDeathTriggerBatch(state, { type: 'pass_priority' }, continuationEvents,
        triggerTargetsBefore, triggerPriorityBefore);
    }
  }
  // A106/A107: dopiero gdy zwykła partia i jej cele są ogłoszone, Ward z
  // tych celów trafia na stos nad partią i dostaje własną kolejność.
  if (Array.isArray(state.pendingWardAnnouncements) && !state.pendingDeathTriggerBatch
    && state.pendingTriggerTargets.length === 0 && !state.pendingTriggerOrder) {
    const announcements = state.pendingWardAnnouncements;
    state.pendingWardAnnouncements = null;
    const wardStart = state.zones.stack.length;
    for (const a of announcements) fireWardTriggers(state, a.casterId, a.targetingStackId, a.targetIds, result.events);
    const wardIds = state.zones.stack.slice(wardStart)
      .filter(id => state.objects.get(id)?.triggerEntry?.ability?.trigger?.event === 'ward');
    startWardTriggerOrder(state, wardIds, triggerPriorityBefore);
  }
  // Zgłoszenie F (CR 115.7a): „change the target” wolno wskazać WYŁĄCZNIE inny
  // legalny cel — a gdy takiego nie ma, oryginalny cel zostaje bez zmian
  // („If a target can’t be changed to another legal target, the original
  // target is unchanged”). Taka decyzja nie ma żadnej legalnej opcji, więc nie
  // może czekać: w ofercie zostałoby samo „concede”, a bot nie miałby czym
  // zagrać (partia stałaby w miejscu). Domykamy ją w tym samym przebiegu,
  // w którym powstała — jak devour po poświęceniu ostatniego kandydata.
  // Kandydatów liczy TEN SAM predykat co ofertę i walidację (L41/M82).
  if (state.pendingRedirectChoice) {
    const pending = state.pendingRedirectChoice;
    const spell = state.objects.get(pending.stackId);
    const alternatywy = spell && spell.zone === 'stack'
      ? legalTargetCandidates(state, pending.spellControllerId, pending.spec)
        .filter((id) => id !== pending.currentTargetId)
      : [];
    if (alternatywy.length === 0) {
      state.pendingRedirectChoice = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      const unchanged = event('redirect_choice_resolved', {
        playerId: pending.playerId,
        stackId: pending.stackId,
        fromTarget: pending.currentTargetId,
        toTarget: null,
        cardId: pending.spellCardId ?? null,
        spellControllerId: pending.spellControllerId ?? null,
        auto: true,
        unchangedReason: 'no_other_legal_target',
      });
      state.events.push(unchanged);
      result.events = [...result.events, unchanged];
    }
  }
  // Inwariant planowania decyzji: gdy po komendzie czeka blokująca decyzja,
  // priorytet należy do JEJ decydenta (pierwszej w porządku bramek execute).
  // Ze skanem wieloprzebiegowym decyzje różnych typów mogą powstać w jednej
  // komendzie (np. scry z venture + cel delirium z obrażeń triggera) —
  // bez wyrównania posiadacz priorytetu nie miałby legalnej komendy.
  const decisionOwner = state.status === 'active' ? firstPendingDecisionPlayerId(state) : null;
  if (decisionOwner && state.turn.priorityPlayerId !== decisionOwner) {
    state.turn.priorityPlayerId = decisionOwner;
  }
  assertStateInvariants(state);
  state.commands.push({ ...cmd });
  return result;
}

/** Wykonuje komendę po walidacji i zwraca zdarzenia; tylko ta funkcja mutuje stan. */

/**
 * M200/E (uwaga właściciela, Rupture Spire): kreator many decyzji płatniczych
 * (M195/A: resolve_pay_or_sacrifice / resolve_optional_pay_choice /
 * resolve_counter_pay_choice) tapuje wybrane ŹRÓDŁA komendami
 * tap_for_mana / activate_ability, a dopiero potem odpala komendę płatności.
 * Bramka oczekującej decyzji odrzucała WSZYSTKO poza komendą płatności
 * („pay_or_sacrifice_unresolved”) — kreator nie mógł niczego tapnąć, gracz
 * widział czerwone „Ruch odrzucony” przy każdym kliknięciu i musiał
 * poświęcić kartę. CR: mana z nietapniętych źródeł jest dostępna dla
 * płatności, więc dopóki decyzja płatnicza oczekuje, komendy DODAJĄCE manę
 * do puli decydującego gracza (własne lądy, własne zdolności many) przechodzą
 * do normalnego rozstrzygnięcia (engine waliduje je jak zwykle); komenda
 * płatności płaci potem z puli. Rodzina trzech bramek — jeden predykat (L28).
 */
function manaGeneratingCommandFor(state, cmd, playerId) {
  if (!cmd || cmd.playerId !== playerId) return false;
  if (cmd.type === 'tap_for_mana') return true;
  if (cmd.type === 'activate_ability' && Number.isInteger(cmd.abilityIndex)) {
    const obj = state.objects.get(cmd.objectId);
    const ability = obj && activatableAbilities(state, obj)[cmd.abilityIndex];
    return ability != null && isActivatedManaAbility(ability);
  }
  return false;
}

/**
 * K (zgłoszenie właściciela 2026-10-24, Abstruse Interference): mana
 * OSIĄGALNA dla decyzji płatniczej = auto-tap (`producibleMana`) + netto
 * legalnych zdolności many o ręcznym koszcie (`manaAbilityHasManualCost`
 * — poświęcenie Sciona/Spawna itd.), których auto-płatność sama nie
 * odpali. CR 608.2g pozwala je aktywować PRZED zapłatą, a bramka otwarcia
 * decyzji w `counter_spell_unless_pays` (effects.js, Batch 54) liczyła je
 * od dawna — sama oferta „zapłać” używała węższego `producibleMana`, więc
 * gracz z samą ręczną maną widział tylko odmowę (dwie miary, L41). To jest
 * wyłącznie miara OFERTY: wykonawca płatności nadal wymaga many realnie
 * wyprodukowanej (kreator stołu / bot aktywują źródła przed komendą
 * płatności — `manaGeneratingCommandFor`); silnik nigdy nie poświęca sam.
 */
function paymentReachableMana(state, playerId) {
  // Uwaga X (2026-10-26c, Holdout Settlement + Warden of Geometries): miara
  // NIE ma własnej arytmetyki — bierze jednostki netto z `manualManaOfferUnits`
  // (jedno źródło prawdy, L41). Przyczyny:
  //  1. Koszt „tapnij innego permanentu” zjada JEGO produkcję — lokalna pętla
  //     liczyła pełną produkcję zdolności, więc oferowała „Zapłać”, którego
  //     wykonawca nie pokryje (ta sama klasa co F-1 z audytu PR #173).
  //  2. `legalManaAbilities` zwraca wpis na KAŻDEGO kandydata do tapnięcia —
  //     lokalna pętla mnożyła jednostki przez liczbę stworów.
  //  3. `cost.mana` jest kosztem CAŁKOWITYM (pipy wliczone — patrz
  //     `mana-wizard` `generic = manaCost - colors.length` oraz
  //     `effectiveAbilityManaCost`), więc dawne `mana + colors.length`
  //     zaniżało netto o liczbę pipów (dziś w katalogu nie ma zdolności
  //     z kosztem kolorowym i ręcznym zarazem, ale miara ma być spójna,
  //     nie przypadkowo poprawna).
  // F-1 audytu PR #173 (bez zmian): efekty `fromTreasure` są już w
  // `producibleMana` — `manualManaOfferUnits` je pomija.
  return producibleMana(state, playerId, null, {}, [])
    + manualManaOfferUnits(state, playerId).amount;
}

// A88: ograniczony dowód osiągalności pojedynczego kolorowego pipa.
// Nie dodajemy jednostki do automatu: ta aktywacja zastępuje użycie źródła
// i tapuje jawnie wybranego stwora. Pozostałe/łączone koszty wymagają
// osobnego planowania; nie mogą korzystać z tego skrótu.
function singleManualTapColorPayable(state, playerId, amount, pips) {
  if (amount !== 1 || pips.length !== 1 || pips[0].length !== 1) return false;
  const color = pips[0][0];
  return legalManaAbilities(state, playerId).some(({ ability, objectId, tapCreatureId }) =>
    tapCreatureId && tapCreatureId !== objectId && isSingleManualTapColorAbility(ability, color));
}

// Audyt PR #156 (O1, klasa L48): JEDEN odczyt eligibilnych X dla OFERTY
// (playerView, etap 'x') i WALIDACJI (execute, etap 'x') darmowego rzutu
// z grobu (Halo Forager). Przed refactor'em istniały dwie kopie tego filtra
// (enumeracja w widoku + lokalny helper w walidacji) — oferta i walidacja
// mogły się rozjechać przy pierwszej zmianie (L41/L48).
export function graveFreeCastEligibleXValues(state, playerId) {
  const xs = new Set();
  for (const graveId of state.zones.graveyard) {
    const c = state.objects.get(graveId);
    if (!c || c.zone !== 'graveyard' || c.kind !== 'spell') continue;
    if (!['instant', 'sorcery'].includes(c.spell?.timing)) continue;
    const mv = c.manaCost ?? 0;
    const budget = producibleMana(state, playerId, null, spellManaPurpose(c), []);
    if (budget < mv) continue;
    let hasOffer = false;
    for (const off of freeSpellCastOffers(state, playerId, c)) {
      const om = mv + (c.spell?.fireball ? Math.max(0, (off.targets ?? []).length - 1) : 0) + (off.payAltCost === true ? (c.spell?.additionalCost?.orPayMana ?? 0) : 0);
      if (om <= budget) { hasOffer = true; break; }
    }
    if (hasOffer) xs.add(mv);
  }
  return [...xs].sort((a, b) => a - b);
}

function isValidPendingSacrificeTarget(state, pending, targetId) {
  if (!pending || !pending.candidateIds?.includes(targetId)) return false;
  const target = state.objects.get(targetId);
  if (!target || target.zone !== 'battlefield'
    || target.controllerId !== pending.playerId) return false;
  // Batch 66 (Scythe Tiger): pending niesie generyczne typy kwalifikatora
  // (Land dziś; Creature/Artifact w istniejących ścieżkach). Źródło z
  // `alternativeSourceId` jest legalne niezależnie od typu — reprezentuje
  // niespełnienie „unless”. Brak pola zachowuje zgodność replayów/testów.
  const candidateTypes = pending.candidateTypes ?? ['Creature', 'Artifact'];
  const isSourceAlternative = target.id === pending.alternativeSourceId;
  const matchesCandidateType = candidateTypes.some((type) =>
    target.kind === type.toLowerCase() || (target.types ?? []).includes(type));
  return isSourceAlternative || matchesCandidateType;
}

// Moonlit Meditation: jeden zestaw cech kopiowalnych dla wejścia zwykłego
// i po wszystkich wyborach riot (CR 707.2, L41).
function createMoonlitTokenCopy(state, ctrl, enchanted, riotChoices = null) {
  return createBattlefieldToken(state, ctrl, {
    cardId: 'token_clone', name: enchanted.cardName ?? 'Clone', riotChoices,
    kind: enchanted.kind === 'creature' ? 'creature' : 'artifact',
    power: enchanted.power, toughness: enchanted.toughness,
    colors: [...(enchanted.colors ?? [])], types: [...(enchanted.types ?? [])],
    subtypes: [...(enchanted.subtypes ?? [])], keywords: [...(enchanted.keywords ?? [])],
    abilities: [...(enchanted.abilities ?? [])].filter((a) => {
      const effs = Array.isArray(a.effect) ? a.effect : [a.effect];
      return !effs.some((e) => e?.type === 'transform');
    }),
    // CR 707.3 + 202.3b (M258): token będący kopią dziedziczy MV
    // pierwowzoru (kopia tylnej twarzy → 0) — jak pozostałe
    // ścieżki kopiowania.
    manaCost: copyManaValueOf(enchanted),
    // Audyt PR #158/F-1 (CR 707.2): drukowany zakaz blokowania
    // pierwowzoru przechodzi na token-kopię (CR 509.1b).
    ...(enchanted.cantBlockPrinted ? { cantBlock: true } : {}),
  });
}

// Dragon Arch: zarówno zwykły wybór stwora, jak i domknięcie riot prowadzą
// przez TĘ SAMĄ ścieżkę wejścia (L41). Nigdy nie emitujemy ETB bez riot.
function enterChosenHandCreature(state, targetId, pending, riotChoices = null) {
  const bfId = `permanent-${state.objectSequence++}`;
  const moved = moveObjectDirectly(state, targetId, 'battlefield', bfId);
  state.objects.set(bfId, Object.freeze({ ...moved, summoningSickness: true }));
  applyRiotOnEntry(state, bfId, riotChoices, targetId);
  applyEnterCounters(state, bfId);
  const entered = state.objects.get(bfId);
  state.events.push(event('permanent_entered_battlefield', {
    fromId: targetId, objectId: bfId, object: entered, cardId: entered.cardId,
    controllerId: pending.playerId, putFromHand: true,
  }));
  state.events.push(event('hand_creature_choice_resolved', {
    playerId: pending.playerId, putCreature: true, cardId: entered.cardId,
    sourceCardId: pending.sourceCardId ?? null,
  }));
}

export function execute(state, input) {
  let cmd;
  try { cmd = command(input.type, input.playerId, input); } catch { return reject('invalid_command'); }
  if (state.status !== 'active') return reject('game_over');
  if (state.pendingReplacementChoice?.frame && !['resolve_replacement_choice','concede'].includes(cmd.type)) return reject('replacement_choice_unresolved');
  // M431 (CR 502.3): wybór kontrolera w kroku odkręcania — akcja turowa, więc
  // NIE wolno jej ominąć żadną inną komendą (wzorzec bramek mulliganów).
  // `concede` pozostaje legalny (jak przy każdej innej blokującej decyzji).
  if (state.pendingUntapChoice && cmd.type !== 'concede') {
    if (cmd.type !== 'resolve_untap_choice') return reject('untap_choice_unresolved');
    const pending = state.pendingUntapChoice;
    if (cmd.playerId !== pending.playerId) return reject('untap_choice_not_your_decision');
    const keepTappedIds = Array.isArray(cmd.keepTappedIds) ? cmd.keepTappedIds : [];
    const reason = untapChoiceRejection(state, pending, keepTappedIds);
    if (reason) return reject(reason);
    const before = state.events.length;
    state.pendingUntapChoice = null;
    state.events.push(event('untap_choice_resolved', {
      playerId: pending.playerId,
      keepTappedIds: [...keepTappedIds],
      // JAWNA liczba kandydatów (wzorzec `mulligans:` w decyzji mulliganu,
      // zgłoszenie właściciela 2026-09-14f): log i testy widzą, ile realnie
      // było do wyboru, a nie tylko to, co wybrano.
      candidates: pending.candidateIds.length,
    }));
    // Reszta akcji turowych startu tury (odkręcenie + upkeep) — TA SAMA
    // funkcja, którą pominięto przy pauzie (L41: jedno źródło sekwencji).
    // F13: `beginTurn` dopisuje zdarzenia do `state.events` sam i zwraca je
    // wywołującemu, więc zbieramy lokalnie i dokładamy tylko nowe (jak
    // `pass_priority`) — inaczej start tury był w strumieniu i logu dwa razy.
    const turnEvents = [];
    beginTurnContinuation(state, turnEvents, { keepTappedIds });
    const recorded = new Set(state.events.slice(before));
    state.events.push(...turnEvents.filter((e) => !recorded.has(e)));
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  if (cmd.type === 'concede') {
    const winner = state.players.find((p) => p.id !== cmd.playerId);
    state.status = 'finished';
    state.winnerId = winner.id;
    const e = event('player_conceded', { playerId: cmd.playerId, winnerId: winner.id });
    state.events.push(e);
    return accepted(state, cmd, { ok: true, events: [e] });
  }
  if (state.pendingTriggerOrder) {
    const pending = state.pendingTriggerOrder;
    const group = pending.groups[pending.index];
    if (cmd.type !== 'resolve_trigger_order') return reject('trigger_order_unresolved');
    if (cmd.playerId !== group.playerId) return reject('trigger_order_not_your_decision');
    if (!group.remaining.includes(cmd.stackEntryId)) return reject('illegal_trigger_order');
    group.topFirst.push(cmd.stackEntryId);
    group.remaining = group.remaining.filter(id => id !== cmd.stackEntryId);
    if (group.remaining.length === 1) group.topFirst.push(group.remaining.pop());
    if (group.remaining.length === 0) {
      if (pending.deathBatch) {
        state.pendingDeathTriggerBatch.groups[state.pendingDeathTriggerBatch.index].topFirst = [...group.topFirst];
        state.pendingTriggerOrder = null;
        advanceDeathTriggerBatch(state);
        return accepted(state, cmd, { ok: true, events: [] });
      }
      const next = pending.groups.findIndex((g, i) => i > pending.index && g.remaining.length > 1);
      if (next >= 0) pending.index = next;
      else {
        const all = pending.groups.flatMap(g => [...g.topFirst, ...g.remaining]);
        const set = new Set(all);
        const inOrder = pending.groups.flatMap(g => g.topFirst.length ? [...g.topFirst].reverse() : g.remaining);
        state.zones.stack = [...state.zones.stack.filter(id => !set.has(id)), ...inOrder];
        state.pendingTriggerOrder = null;
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
    }
    return accepted(state, cmd, { ok: true, events: [] });
  }
  // Audyt PR #168/A-2 (CR 702.136a): wybór zastępuje wejście. Wykonujemy
  // go w TEJ SAMEJ rozdzielanej akcji, bez nowego passu/okna odpowiedzi.
  // Także ręcznie wysłana obca komenda musi zostać odrzucona przed mutacją.
  if (state.pendingRiotChoice) {
    if (cmd.type !== 'resolve_riot_choice') return reject('riot_choice_unresolved');
    const pending = state.pendingRiotChoice;
    if (cmd.playerId !== pending.playerId) return reject('riot_choice_not_your_decision');
    if (!Number.isInteger(cmd.modeIndex) || cmd.modeIndex < 0 || cmd.modeIndex >= RIOT_MODES.length) {
      return reject('illegal_riot_choice');
    }
    const sourceId = pending.stackId ?? pending.sourceId;
    const object = state.objects.get(sourceId);
    const sourceZone = pending.fromZone ?? (pending.entryKind === 'spell' ? 'stack'
      : (pending.entryKind === 'hand_creature' ? 'hand' : 'graveyard'));
    if (!object || object.zone !== sourceZone
      || (sourceZone === 'stack' && state.zones.stack.at(-1) !== sourceId)) {
      return reject('riot_source_missing');
    }
    const chosen = [...pending.choices, cmd.modeIndex];
    if (chosen.length < pending.count) {
      state.pendingRiotChoice = { ...pending, choices: chosen };
      return accepted(state, cmd, { ok: true, events: [] });
    }
    if (pending.entryKind === 'moonlit_copy'
      && (pending.tokenChoices?.length ?? 0) + 1 < pending.tokenCount) {
      state.pendingRiotChoice = { ...pending, choices: [], tokenChoices: [...pending.tokenChoices, chosen] };
      return accepted(state, cmd, { ok: true, events: [] });
    }
    if (pending.entryKind === 'pyxis_batch'
      && (pending.selectedModes?.length ?? 0) + 1 < pending.riotIds.length) {
      const selectedModes = [...pending.selectedModes, { sourceId, choices: chosen }];
      const nextId = pending.riotIds[selectedModes.length];
      const next = state.objects.get(nextId);
      if (!next || next.zone !== 'exile' || riotCountOf(next) < 1) return reject('riot_source_missing');
      const nextPlayerId = next.ownerId ?? next.controllerId;
      state.pendingRiotChoice = { ...pending, selectedModes, choices: [],
        sourceId: nextId, cardId: next.cardId, playerId: nextPlayerId, count: riotCountOf(next) };
      state.turn.priorityPlayerId = nextPlayerId;
      const required = event('riot_choice_required', {
        playerId: nextPlayerId, sourceId: nextId, cardId: next.cardId, count: riotCountOf(next),
      });
      state.events.push(required);
      return accepted(state, cmd, { ok: true, events: [required] });
    }
    const before = state.events.length;
    state.pendingRiotChoice = null;
    state.turn.priorityPlayerId = pending.restorePriorityTo ?? pending.playerId;
    if (pending.entryKind === 'return_from_graveyard') {
      returnPermanentFromGraveyardOutcome(state, sourceId, pending.effect, pending.auraHostId, chosen);
    } else if (pending.entryKind === 'effect') {
      applyEffect(state, pending.effect, pending.sourceObject, pending.targets,
        { ...pending.context, riotChoice: { sourceId, choices: chosen } });
    } else if (pending.entryKind === 'hand_creature') {
      enterChosenHandCreature(state, sourceId, pending.handCreaturePending, chosen);
    } else if (pending.entryKind === 'room_target') {
      applyRoomTargetChoice(state, pending.roomTargetPending, sourceId, chosen);
      if (state.pendingRoomTargets.length > 0) {
        state.turn.priorityPlayerId = state.pendingRoomTargets[0].playerId;
      }
    } else if (pending.entryKind === 'moonlit_copy') {
      for (const modes of [...(pending.tokenChoices ?? []), chosen]) {
        createMoonlitTokenCopy(state, pending.playerId, object, modes);
      }
      state.events.push(event('moonlit_choice_resolved', { playerId: pending.playerId, replaced: true }));
    } else if (pending.entryKind === 'delayed_reanimate') {
      resolveDelayedReanimate(state, pending.delayedPending, chosen);
    } else if (pending.entryKind === 'pyxis_batch') {
      applyEffect(state, pending.effect, pending.sourceObject, pending.targets, {
        ...pending.context,
        riotBatchChoices: [...pending.selectedModes, { sourceId, choices: chosen }],
      });
    } else {
      resolveRiotEntry(state, pending.stackId, chosen);
    }
    if (pending.entryKind !== 'spell' && state.pendingSpell && !state.pendingRiotChoice) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resumeSuspendedSpell(state, spellPending);
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Odłożenie N kart na spód po mulliganie (CR 103.4).
  if (state.pendingMulliganBottom) {
    if (cmd.type !== 'resolve_mulligan_bottom_choice') return reject('mulligan_bottom_unresolved');
    if (cmd.playerId !== state.pendingMulliganBottom.playerId) return reject('mulligan_bottom_not_your_decision');
    const pending = state.pendingMulliganBottom;
    const chosen = Array.isArray(cmd.cardIds) ? cmd.cardIds : [];
    // Mała biblioteka: mulligan dobiera mniej niż 7 — odkładamy min(N, ręka)
    // (CR 103.4 — „equal to that many", nie więcej niż masz).
    const expected = Math.min(pending.count, pending.handIds.length);
    if (chosen.length !== expected
      || new Set(chosen).size !== chosen.length
      || chosen.some((id) => !pending.handIds.includes(id))) return reject('illegal_mulligan_bottom_choice');
    const before = state.events.length;
    // Odłożenie na spód w podanej kolejności (pierwsza = najgłębiej).
    state.zones.library = state.zones.library.filter((id) => !chosen.includes(id));
    for (const id of chosen) {
      const libId = `library-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, id, 'library', libId);
      state.events.push(event('object_moved', { fromId: id, object: moved, fromZone: 'hand', toZone: 'library', mulliganBottom: true }));
    }
    state.pendingMulliganBottom = null;
    // Gracz decyduje dalej (keep albo kolejny mulligan).
    state.events.push(event('mulligan_bottom_resolved', { playerId: pending.playerId, count: pending.count }));
    state.turn.priorityPlayerId = pending.playerId;
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Mulligan londyński (CR 103.4): sekwencyjna decyzja o ręce otwarcia —
  // blokuje wszystko, dopóki obaj gracze nie zatrzymają rąk.
  if (state.pendingMulligans.length > 0 && !state.pendingMulliganBottom) {
    if (cmd.type !== 'resolve_mulligan_choice') return reject('mulligan_unresolved');
    if (cmd.playerId !== state.pendingMulligans[0]) return reject('mulligan_not_your_decision');
    const playerId = cmd.playerId;
    const before = state.events.length;
    if (cmd.keep) {
      state.pendingMulligans.shift();
      state.events.push(event('mulligan_choice_resolved', { playerId, kept: true, mulligans: state.mulliganCounts[playerId] ?? 0 }));
      if (state.pendingMulligans.length > 0) {
        state.turn.priorityPlayerId = state.pendingMulligans[0];
      } else {
        state.turn.priorityPlayerId = state.starterId;
        state.events.push(event('game_started', {}));
        // CR 502.4: pierwsza tura też nie ma okna priorytetu w untapie —
        // po mulliganach gra rusza od upkeepu (CR 103.7/503.1). Bez tego
        // partia startowała w kroku „Odkręcenie" z panelem akcji (M102/U1).
        untapStepTurnBasedAction(state);
      }
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    // M100/E10 (P1 — Żywy Tester h03/h10/h16): po 7. mulliganie ręka ma
    // 0 kart — nie ma już czego tasować z powrotem do biblioteki (CR 103.4:
    // mulligan operuje na ręce). Bramka silnika: dalszy mulligan odrzucamy,
    // jedyna legalna decyzja to keep z pustą ręką. Bez tego gracz mógł
    // „mulliganować" bez końca (tester: 134×, limit kroków, gra nie startuje).
    if ((state.mulliganCounts[playerId] ?? 0) >= 7) return reject('mulligan_below_zero_hand');
    // Mulligan: ręka wraca do biblioteki, całość tasowana, dobranie 7
    // (CR 103.4 — mulligan londyński).
    const count = (state.mulliganCounts[playerId] ?? 0) + 1;
    state.mulliganCounts = { ...(state.mulliganCounts ?? {}), [playerId]: count };
    const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === playerId);
    // 1. Karty ręki na spód biblioteki (moveObjectDirectly pilnuje spójności).
    const movedBack = [];
    for (const handId of handIds) {
      const libId = `library-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, handId, 'library', libId);
      movedBack.push(moved);
      state.events.push(event('object_moved', { fromId: handId, object: moved, fromZone: 'hand', toZone: 'library', mulliganShuffle: true }));
    }
    // 2. Tasowanie CAŁEJ własnej biblioteki (jak po przeszukaniu, CR 701.24a).
    const ownLib = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === playerId);
    const shuffled = shuffle(ownLib, state.seed + state.objectSequence);
    let cursor = 0;
    state.zones.library = state.zones.library.map((id) => {
      if (state.objects.get(id)?.controllerId !== playerId) return id;
      const replacement = shuffled[cursor];
      cursor += 1;
      return replacement;
    });
    state.events.push(event('mulligan_taken', { playerId, count }));
    // Dobranie 7 nowych kart (na rękę — po kolei z wierzchu).
    const drawn = [];
    for (let i = 0; i < 7; i += 1) {
      const topId = state.zones.library.find((id) => state.objects.get(id)?.controllerId === playerId);
      if (!topId) break;
      const newId = `hand-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, topId, 'hand', newId);
      drawn.push(moved);
      // CR 103.5: karty wzięte po mulliganie NIE są dobraniami — licznik
      //      tury ich nie liczy, a kontrakt `drawNumberThisTurn` jest
      //      wypełniony JAWNYM null (ADR 0027: brak pola to rozjazd ładunków).
      state.events.push(event('card_drawn', {
        playerId, fromId: topId, object: moved, mulligan: true, drawNumberThisTurn: null,
      }));
    }
    // Odłożenie N kart na spód — decyzja gracza (resolve_mulligan_bottom_choice).
    const newHand = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === playerId);
    // M257/E (znalezisko pętli jakości): mała biblioteka — dobieramy mniej niż
    // 7, więc `expected = min(count, newHand.length)` (CR 103.4 — „equal to
    // that many", nie więcej niż masz). Gdy newHand.length <= count, JEDYNA
    // legalna kombinacja to cała ręka — wybór nie istnieje. Auto-rozstrzygamy
    // (wzorzec auto-akcji turowej: drawStep CR 504.1, r4/A CR 508.1) zamiast
    // wystawiać bezsensowny ekran (w skrajnym wariancie: „wybierz 0 kart”).
    if (newHand.length <= count) {
      for (const id of newHand) {
        const libId = `library-${state.objectSequence++}`;
        const moved = moveObjectDirectly(state, id, 'library', libId);
        state.events.push(event('object_moved', { fromId: id, object: moved, fromZone: 'hand', toZone: 'library', mulliganBottom: true }));
      }
      state.events.push(event('mulligan_bottom_resolved', { playerId, count }));
    } else {
      state.pendingMulliganBottom = { playerId, count, handIds: newHand, restorePriorityTo: playerId };
      state.events.push(event('mulligan_bottom_required', { playerId, count }));
    }
    // Gracz decyduje dalej (keep albo kolejny mulligan) — priorytet ten sam
    // co po drodze przez komendę resolve_mulligan_bottom_choice.
    state.turn.priorityPlayerId = playerId;
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekująca decyzja scry zamyka wszystkie inne działania (jak
  // nierozstrzygnięty combat): jedyna droga dalej to resolve_scry.
  if (state.pendingScry) {
    if (cmd.type !== 'resolve_scry') return reject('scry_unresolved');
    if (cmd.playerId !== state.pendingScry.playerId) return reject('scry_not_your_decision');
    const scry = state.pendingScry;
    const before = state.events.length;
    const bottomIds = Array.isArray(cmd.bottomIds) ? cmd.bottomIds : [];
    if (new Set(bottomIds).size !== bottomIds.length || bottomIds.some((id) => !scry.objectIds.includes(id))) {
      return reject('illegal_scry_choice');
    }
    // „...and the rest on top of your library in any order\" (CR 701.22a) —
    // M148: gracz wybiera KOLEJNOŚĆ kart, które zostają na wierzchu (topOrder,
    // permutacja od wierzchu), analogicznie do surveil. Domyślnie pierwotna.
    const rest = scry.objectIds.filter((id) => !bottomIds.includes(id));
    const topOrder = Array.isArray(cmd.topOrder) ? cmd.topOrder : rest;
    if (topOrder.length !== rest.length || new Set(topOrder).size !== topOrder.length
      || topOrder.some((id) => !rest.includes(id))) {
      return reject('illegal_scry_order');
    }
    // Karta na spodzie biblioteki to ten sam obiekt w tej samej strefie —
    // zmienia się wyłącznie kolejność (CR 701.22a nie jest zmianą strefy).
    // CR 701.22a (dosłownie, CR 2026-08-07): „put any number of them on the
    // bottom of your library IN ANY ORDER and the rest on top of your library
    // in any order”. Kolejność spodu wybiera gracz: `bottomIds` od karty
    // najbliżej reszty biblioteki do samego spodu (ostatnia = najniżej).
    // A8 (PR #195): dawniej silnik narzucał kolejność podglądu.
    const bottomSet = new Set(bottomIds);
    const topSet = new Set(topOrder);
    const withoutLooked = state.zones.library.filter((id) => !bottomSet.has(id) && !topSet.has(id));
    state.zones.library = [...topOrder, ...withoutLooked, ...bottomIds];
    if (scry.restorePriorityTo && state.players.some((p) => p.id === scry.restorePriorityTo)) {
      state.turn.priorityPlayerId = scry.restorePriorityTo;
    }
    state.pendingScry = null;
    // M177/C (Sifter Wurm): „scry 3, THEN reveal the top card… gain life” —
    // reveal dopiero po ułożeniu biblioteki decyzją gracza.
    if (scry.revealTopGainLife) {
      revealTopGainLife(state, scry.playerId, scry.revealTopGainLife.sourceCardId ?? null);
    }
    // M100/E4: cardIds decyzji — opis nazywa tylko stronie decydującej (FoW).
    const cardIdOf = (id) => state.objects.get(id)?.cardId;
    state.events.push(event('scry_resolved', {
      playerId: cmd.playerId, total: scry.objectIds.length, bottomCount: bottomIds.length,
      bottomCardIds: bottomIds.map(cardIdOf).filter(Boolean),
      topCardIds: topOrder.map(cardIdOf).filter(Boolean),
    }));
    const resolvedEvents = state.events.slice(before);
    // Wstrzymany czar zakończony blokującym scry (np. Rage of Purphoros:
    // „...Scry 1\" jako ostatni efekt) dokańcza się po decyzji — inaczej
    // zostaje na stosie z pendingSpell na zawsze (dotyczy też scry w środku
    // listy efektów czaru, jak surveil w Curate).
    if (state.pendingSpell) {
      const pending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, pending));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja surveil (CR 701.25): jak scry — blokuje wszystko poza
  // resolve_surveil. Po rozstrzygnięciu dokańczamy czar wstrzymany w środku
  // listy efektów (state.pendingSpell — np. Curate: surveil, potem dobranie).
  if (state.pendingSurveil) {
    if (cmd.type !== 'resolve_surveil') return reject('surveil_unresolved');
    if (cmd.playerId !== state.pendingSurveil.playerId) return reject('surveil_not_your_decision');
    const surveil = state.pendingSurveil;
    // Opcjonalne pole można pominąć, ale przesłany payload musi być listą.
    // Inaczej błędna odpowiedź zamykała decyzję jak domyślne keep-all,
    // ignorując faktyczny wybór kontrolera/kreatora (Q3b).
    if (cmd.millIds !== undefined && !Array.isArray(cmd.millIds)) return reject('illegal_surveil_choice');
    if (cmd.topOrder !== undefined && !Array.isArray(cmd.topOrder)) return reject('illegal_surveil_order');
    const millIds = Array.isArray(cmd.millIds) ? cmd.millIds : [];
    if (new Set(millIds).size !== millIds.length || millIds.some((id) => !surveil.objectIds.includes(id))) {
      return reject('illegal_surveil_choice');
    }
    // „The rest on top of your library in any order" (CR 701.25): topOrder to
    // permutacja kart, które NIE idą do grobu — kolejność od wierzchu.
    const rest = surveil.objectIds.filter((id) => !millIds.includes(id));
    const order = Array.isArray(cmd.topOrder) ? cmd.topOrder : rest;
    if (order.length !== rest.length || new Set(order).size !== order.length || order.some((id) => !rest.includes(id))) {
      return reject('illegal_surveil_order');
    }
    // Decyzja zamknięta PRZED zmianą stref — inwariant pendingSurveil wymaga,
    // by przeglądane karty były jeszcze w bibliotece (podczas ruchu do grobu
    // sprawdzany jest stan przejściowy).
    state.pendingSurveil = null;
    const before = state.events.length;
    // CR 404.3: właściciel układa karty trafiające jednocześnie do jego
    // cmentarza. millIds jest kolejnością od spodu do wierzchu cmentarza.
    for (const id of millIds) {
      const graveId = `grave-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, id, 'graveyard', graveId);
      // CR 701.25a to wybór kart do grobu, nie akcja mill (CR 701.17a).
      // Zdarzenie wejścia do jawnego grobu nadal pozwala obsłużyć zdolności
      // reagujące na zmianę strefy i pokazać kartę w logu obu graczy.
      state.events.push(event('card_put_into_graveyard_from_library', {
        playerId: surveil.playerId, fromId: id, objectId: graveId, cardId: moved.cardId, object: moved, fromSurveil: true,
      }));
    }
    // Karty pozostawione na wierzchu w wybranej kolejności; reszta biblioteki
    // (poniżej przeglądu) zachowuje względną kolejność.
    const orderSet = new Set(order);
    state.zones.library = [...order, ...state.zones.library.filter((id) => !orderSet.has(id))];
    if (surveil.restorePriorityTo && state.players.some((p) => p.id === surveil.restorePriorityTo)) {
      state.turn.priorityPlayerId = surveil.restorePriorityTo;
    }
    state.events.push(event('surveil_resolved', {
      playerId: cmd.playerId, total: surveil.objectIds.length, milledCount: millIds.length,
      topOrder: [...order],
    }));
    const resolvedEvents = state.events.slice(before);
    // Wstrzymany czar (np. Curate: „Surveil 2, then draw a card") dokańcza
    // swoje efekty i opuszcza stos dopiero po decyzji.
    if (state.pendingSpell) {
      const pending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, pending));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja reveal + reorder (Batch 22: Stomping Slabs,
  // CR 701.20e + 401.2): kto przegląda wierzchnie N kart biblioteki i
  // układa je na spodzie w DOWOLNEJ kolejności. Rozstrzyga
  // applyEffect(type 'reveal_top_to_bottom_order', namedCard, thenDamage).
  if (state.pendingRevealOrder) {
    if (cmd.type !== 'resolve_reveal_order') return reject('reveal_order_unresolved');
    if (cmd.playerId !== state.pendingRevealOrder.playerId) return reject('reveal_order_not_your_decision');
    const pending = state.pendingRevealOrder;
    const order = Array.isArray(cmd.order) ? cmd.order : pending.cardIds;
    if (order.length !== pending.cardIds.length
      || new Set(order).size !== pending.cardIds.length
      || !pending.cardIds.every((id) => order.includes(id))) {
      return reject('illegal_reveal_order');
    }
    const source = state.objects.get(pending.sourceId);
    if (!source) return reject('reveal_source_missing');
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    state.events.push(event('reveal_order_resolved', {
      playerId: cmd.playerId, total: pending.cardIds.length, order: [...order],
      sourceCardId: pending.sourceCardId ?? null,
    }));
    // applyEffect wykonuje reorder (CR 401.4) + opcjonalny damage z
    // `thenDamage` jeśli named „<effect.namedCard>" był w reveal
    // (kolejkuje pendingDamageTarget dla gracza).
    const revealSource = state.objects.get(pending.sourceId);
    const before = state.events.length;
    // Zachowaj namedCard + thenDamage z effects (w pending nie ma tego,
    // bo kolejka jest specyficzna dla Stomping Slabs — nazwa karty
    // bierze się z definicji karty źródła, a thenDamage jest stałe dla
    // Stomping Slabs = 7). Czytamy z efekty w spec.czaru przez
    // `pending.effect` (nowe pole).
    const effect = pending.effect ?? { type: 'reveal_top_to_bottom_order' };
    if (revealSource) {
      applyEffect(state, effect, revealSource, order);
    }
    state.pendingRevealOrder = null;
    const resolvedEvents = state.events.slice(before);
    // Wstrzymany czar (Stomping Slabs — reveal był jedynym efektem) dokańcza
    // i opuszcza stos po decyzji; efekt reveal mógł właśnie zakolejkować
    // pendingDamageTarget (named „Stomping Slabs" w reveal) — to osobna
    // decyzja, która blokuje dalsze komendy do resolve_damage_target.
    if (state.pendingSpell) {
      const pendingSpell = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, pendingSpell));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja proliferate (Batch 22: Courage in Crisis, CR 701.34):
  // gracz wybiera DOWOLNĄ liczbę celów (permanenty z licznikami +
  // gracze z poison > 0); każdy zwiększa licznik każdego typu o 1.
  if (state.pendingProliferate) {
    if (cmd.type !== 'resolve_proliferate') return reject('proliferate_unresolved');
    if (cmd.playerId !== state.pendingProliferate.playerId) return reject('proliferate_not_your_decision');
    const pending = state.pendingProliferate;
    // Zgłoszenie V (CR 701.34): proliferate wskazuje DOWOLNY podzbiór
    // kandydatów z licznikami; walidacja niżej jest kompletna (przynależność
    // do listy kandydatów) i nie potrzebuje oferty — ta, jak w triggerze
    // wielocelowym, niesie tylko ziarna dla botów i prezentacji.
    const chosen = Array.isArray(cmd.targetIds) ? cmd.targetIds : [];
    const chosenSet = new Set(chosen);
    if (chosen.some((id) => !pending.candidateIds.includes(id))) {
      return reject('illegal_proliferate_target');
    }
    if (chosenSet.size !== chosen.length) return reject('illegal_proliferate_target');
    const source = state.objects.get(pending.sourceId);
    if (!source) return reject('proliferate_source_missing');
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    state.events.push(event('proliferate_target_resolved', {
      playerId: cmd.playerId, count: chosen.length,
    }));
    // pendingProliferate ZOSTAJE ustawione podczas applyEffect — efekt
    // rozróżnia „kolejkuj nową decyzję" (gdy pending puste) od „zastosuj
    // wybrane cele" (gdy pending aktywne). Zerujemy PO aplikacji (jak
    // reveal gate); zerowanie przed wywołaniem powodowało re-kolejkę
    // decyzji z tą samą sourceId i po przeniesieniu czaru do grobu —
    // proliferate_source_missing przy drugiej ofercie.
    if (source) applyEffect(state, { type: 'proliferate' }, source, chosen);
    state.pendingProliferate = null;
    const resolvedEvents = state.events.slice(
      state.events.length - (chosen.length * 2 + 1)
    );
    // Wstrzymany czar (Courage in Crisis — proliferate był ostatnim efektem)
    // dokańcza i opuszcza stos po decyzji (jak scry/surveil).
    if (state.pendingSpell) {
      const pendingSpell = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, pendingSpell));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja modalnego triggera (Batch 22: Etherwrought Page):
  // gracz ogłasza tryb i cel (CR 603.3c); wybrana zdolność trafia na stos,
  // a jej efekty czekają na rozstrzygnięcie z oknem odpowiedzi.
  if (state.pendingModalTrigger) {
    if (cmd.type !== 'resolve_modal_choice') return reject('modal_trigger_unresolved');
    if (cmd.playerId !== state.pendingModalTrigger.playerId) return reject('modal_trigger_not_your_decision');
    const pending = state.pendingModalTrigger;
    const source = state.objects.get(pending.sourceId) ?? pending.sourceLki;
    const finishChoice = () => {
      state.pendingModalTrigger = pending.next ?? null;
      state.turn.priorityPlayerId = state.pendingModalTrigger?.playerId
        ?? pending.restorePriorityTo ?? pending.playerId;
    };
    if (cmd.skip === true) {
      const anyAvailable = pending.modes.some((mode) => {
        const spec = mode.targets?.[0];
        return !spec || (source && triggerTargetCandidates(state, spec, source, pending.extra ?? {}).length > 0);
      });
      if (anyAvailable) return reject('illegal_modal_choice');
      const before = state.events.length;
      finishChoice();
      state.events.push(event('modal_trigger_resolved', {
        playerId: cmd.playerId, sourceId: pending.sourceId,
        cardId: pending.cardId ?? null, skipped: true,
      }));
      if (pending.deathBatchSlotId && state.pendingDeathTriggerBatch) {
        state.pendingDeathTriggerBatch.slots[pending.deathBatchSlotId].stackId = null;
        continueTriggerBatchAnnouncement(state, pending.deathBatchSlotId);
      }
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    const modeIndex = cmd.modeIndex;
    if (!Number.isInteger(modeIndex) || modeIndex < 0 || modeIndex >= pending.modes.length) {
      return reject('illegal_modal_choice');
    }
    const mode = pending.modes[modeIndex];
    const spec = mode.targets?.[0];
    // Cała walidacja PRZED zmianą kolejki/priorytetu/logu (atomowa odmowa).
    if (spec && (!source || !triggerTargetCandidates(state, spec, source, pending.extra ?? {}).includes(cmd.targetId))) {
      return reject('illegal_modal_trigger_target');
    }
    const before = state.events.length;
    finishChoice();
    state.events.push(event('modal_trigger_resolved', {
      playerId: cmd.playerId, sourceId: pending.sourceId,
      cardId: pending.cardId ?? null, modeIndex, modeName: mode.name,
    }));
    if (source) {
      // CR 603.3c/608.2b: tryb i cel ogłaszamy TERAZ. Efekt trafia na stos,
      // daje odpowiedź i rewaliduje cel jak każdy inny trigger — nie jest
      // stosowany wewnątrz komendy wyboru (dawny błąd rodziny modalnej).
      const selectedAbility = Object.freeze({
        ...pending.ability,
        trigger: Object.freeze({ ...pending.ability?.trigger, modes: null, requiresTarget: spec ?? null }),
        effect: Object.freeze([...(mode.effects ?? [])]),
      });
      const modalEntry = queueTriggerToStack(state, selectedAbility, { ...source, controllerId: pending.playerId },
        spec ? [cmd.targetId] : [], [], { ...pending.extra, modeIndex, modeName: mode.name });
      if (pending.deathBatchSlotId && state.pendingDeathTriggerBatch) {
        state.pendingDeathTriggerBatch.slots[pending.deathBatchSlotId].stackId = modalEntry?.id ?? null;
        continueTriggerBatchAnnouncement(state, pending.deathBatchSlotId);
      }
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekująca decyzja damage target (Batch 22: Stomping Slabs po reveal):
  // gracz wybiera cel (gracz albo stwór) dla obrażeń z kolejki
  // pendingDamageTarget. Prosta bramka: identyfikujemy czyjekolwiek
  // obrażenia w kolejce, aplikujemy na wybranym celu.
  if (state.pendingDamageTarget) {
    if (cmd.type !== 'resolve_damage_target') return reject('damage_target_unresolved');
    if (cmd.playerId !== state.pendingDamageTarget.playerId) return reject('damage_target_not_your_decision');
    const pending = state.pendingDamageTarget;
    if (!pending.candidateIds.includes(cmd.targetId)) {
      return reject('illegal_damage_target');
    }
    const source = state.objects.get(pending.sourceId);
    state.pendingDamageTarget = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    state.events.push(event('damage_target_resolved', {
      playerId: cmd.playerId, targetId: cmd.targetId, amount: pending.amount,
    }));
    if (source) {
      applyEffect(state, { type: 'damage', amount: pending.amount }, source, [cmd.targetId]);
    } else {
      // LKI (CR 113.7a/608.2h): źródło (czar Stomping Slabs) rozstrzygnęło się
      // i opuściło stos — obrażenia i tak są zadawane przez ten czar. Stub
      // niesie kontrolera, żeby efekt „damage" miał komu przypisać źródło.
      applyEffect(state, { type: 'damage', amount: pending.amount },
        Object.freeze({ id: pending.sourceId, controllerId: pending.playerId, cardId: pending.cardId ?? pending.sourceCardId ?? null }), [cmd.targetId]);
    }
    return accepted(state, cmd, { ok: true, events: state.events });
  }
  // Oczekująca decyzja backup (CR 702.165): jak scry — blokuje wszystko poza
  // resolve_backup (i koncesją). Decyzji może być kilka w kolejce, jeśli
  // więcej niż jeden stwór z backup wszedł w tej samej sekwencji.
  // Oczekująca decyzja redirect celu (Batch 24, Willbender): kontroler
  // triggera wybiera NOWY cel dla czaru na stosie (kandydaci = legalne cele
  // specyfikacji czaru minus obecny; liczeni dynamicznie — cel mógł zniknąć).
  // Benevolent Blessing (CMR): choose color for protection
  if (state.pendingColorChoice) {
    const pending = state.pendingColorChoice;
    if (cmd.type !== 'resolve_color_choice') return reject('color_choice_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('color_choice_not_your_decision');
    const COLORS = ['W', 'U', 'B', 'R', 'G'];
    if (!COLORS.includes(cmd.color)) return reject('illegal_color_choice');
    state.pendingColorChoice = null;
    // Batch 46 (Manor Gate): „As this land enters, choose a color other than
    // green." Wybór zapisujemy na SAMYM permanencie (chosenColor), bo to nie
    // aura — jego zdolność many czyta go przy produkcji. Wykluczone kolory
    // pilnuje oferta (excludeColors) i walidacja poniżej.
    if (Array.isArray(pending.excludeColors) && pending.excludeColors.includes(cmd.color)) {
      return reject('illegal_color_choice');
    }
    const targetId = pending.auraId ?? pending.objectId;
    const chosenOn = state.objects.get(targetId);
    if (chosenOn && chosenOn.zone === 'battlefield') {
      const updated = chosenOn.aura
        ? Object.freeze({ ...chosenOn, aura: { ...chosenOn.aura, chosenColor: cmd.color } })
        : Object.freeze({ ...chosenOn, chosenColor: cmd.color });
      state.objects.set(targetId, updated);
    }
    // Batch65 (Zombie Boa): aktywacja „choose a color" TWORZY zdolność
    // opóźnioną na tę turę. Rejestr stanowy jest tym samym mechanizmem co
    // delayed trigger rozdziału Sagi: wpis żyje niezależnie od późniejszej
    // utraty wydrukowanych zdolności, lecz wskazuje konkretny obiekt Boa.
    // Każda aktywacja dokłada osobny grant (kolory mogą się powtarzać).
    if (pending.grantBlockDestroy) {
      const source = state.objects.get(targetId);
      if (source?.zone === 'battlefield' && pending.delayedAbility?.trigger) {
        state.turnAbilityGrants = [...(state.turnAbilityGrants ?? []), Object.freeze({
          kind: 'block_destroy_delayed',
          cardId: pending.sourceCardId ?? source.cardId ?? null,
          sourceId: targetId,
          controllerId: pending.playerId,
          armedOnTurn: state.turn.number,
          expiresWhenSourceChangesZone: true,
          color: cmd.color,
          trigger: Object.freeze({ ...pending.delayedAbility.trigger }),
          effect: Object.freeze((Array.isArray(pending.delayedAbility.effect)
            ? pending.delayedAbility.effect : [pending.delayedAbility.effect].filter(Boolean))
            .map((effect) => Object.freeze({ ...effect }))),
          sourceLki: pending.sourceLki ?? source,
        })];
      }
    }
    state.events.push(event('color_choice_resolved', {
      playerId: pending.playerId, color: cmd.color, auraId: pending.auraId ?? null,
      objectId: targetId, cardId: chosenOn?.cardId ?? null,
    }));
    return accepted(state, cmd, { ok: true, events: state.events.slice(state.events.length - 1) });
  }
  // Fertile Thicket (BFZ): ETB reveal — gracz wybiera 0 lub 1 basic land z top 5.
  if (state.pendingFertileThicket) {
    const pending = state.pendingFertileThicket;
    if (cmd.type !== 'resolve_fertile_thicket') return reject('fertile_thicket_unresolved');
    if (cmd.playerId !== pending.controllerId) return reject('fertile_thicket_not_your_decision');
    // "You may" skip: player declines entirely (CR 701.18)
    if (cmd.skip) {
      state.pendingFertileThicket = null;
      state.events.push(event('fertile_thicket_resolved', {
        controllerId: pending.controllerId, chosenCardId: null, skipped: true,
        sourceCardId: pending.sourceCardId ?? null,
      }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(state.events.length - 1) });
    }
    const chosenId = cmd.chosenCardId ?? null;
    if (chosenId !== null) {
      if (!pending.basicLandIds.includes(chosenId)) return reject('illegal_fertile_thicket_choice');
    }
    // „...and the rest on the bottom in any order" — kolejność spodu wybiera
    // gracz (cmd.bottomOrder, permutacja pozostałych kart; domyślnie kolejność
    // oglądania — jak Index/Stomping Slabs: engine waliduje dowolną, oferta
    // pokazuje jedną domyślną).
    const restDefault = pending.topCardIds.filter((id) => id !== chosenId);
    const bottoms = Array.isArray(cmd.bottomOrder) ? cmd.bottomOrder : restDefault;
    if (bottoms.length !== restDefault.length
      || new Set(bottoms).size !== restDefault.length
      || !restDefault.every((id) => bottoms.includes(id))) {
      return reject('illegal_fertile_thicket_order');
    }
    // zones.library jest wspólną, przeplatanymi kartami obu graczy listą —
    // wyciągamy oglądane karty (są z biblioteki kontrolera) i składamy
    // [wybrany na wierzch] + [reszta bez zmian] + [pozostałe na spód].
    const lookedSet = new Set(pending.topCardIds);
    const withoutLooked = state.zones.library.filter((id) => !lookedSet.has(id));
    state.zones.library = chosenId !== null
      ? [chosenId, ...withoutLooked, ...bottoms]
      : [...withoutLooked, ...bottoms];
    state.pendingFertileThicket = null;
    state.events.push(event('fertile_thicket_resolved', {
      controllerId: pending.controllerId, chosenCardId: chosenId,
      sourceCardId: pending.sourceCardId ?? null,
    }));
    return accepted(state, cmd, { ok: true, events: state.events.slice(state.events.length - 1) });
  }
  // Springbloom Druid (MH1): ETB sacrifice land → search 2 basic lands tapped.
  if (state.pendingSpringbloom) {
    const pending = state.pendingSpringbloom;
    if (cmd.type !== 'resolve_springbloom') return reject('springbloom_unresolved');
    if (cmd.playerId !== pending.controllerId) return reject('springbloom_not_your_decision');
    // M296 (uwaga D właściciela): wynik komendy musi nieść WSZYSTKIE zdarzenia
    // gałęzi — stół czyta result.events (log + Rozgrywka). Wcześniej
    // `slice(-1)` zwracał tylko OSTATNIE zdarzenie, więc przy poświęceniu
    // (permanent_sacrificed + springbloom_resolved + search_choice_required)
    // gracz nie widział ani faktu poświęcenia, ani KTÓREGO landu.
    const before = state.events.length;
    // Player can choose to not sacrifice (skip) — chyba że efekt jest
    // OBOWIĄZKOWY (Roiling Regrowth: „Sacrifice a land.").
    if (cmd.skip && pending.mandatory) return reject('springbloom_sacrifice_mandatory');
    if (cmd.skip) {
      state.pendingSpringbloom = null;
      state.events.push(event('springbloom_skipped', {
        controllerId: pending.controllerId, cardId: pending.cardId ?? null,
      }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    const landId = cmd.sacrificeLandId;
    if (!pending.landIds.includes(landId)) return reject('illegal_springbloom_sacrifice');
    // Sacrifice the land
    const land = state.objects.get(landId);
    if (!land || land.zone !== 'battlefield') return reject('springbloom_land_missing');
    const toZone = deathZoneFor(state, land);
    const destId = `${toZone}-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, landId, toZone, destId);
    state.events.push(event('permanent_sacrificed', {
      // M272 (błąd #20): `toZone` w zdarzeniu — po nim triggery śmierci
      // rozpoznają wygnanie przez licznik finality (CR 122.1h).
      fromId: landId, objectId: destId, playerId: pending.controllerId,
      object: moved, cardId: moved.cardId, reason: 'springbloom_druid', toZone,
    }));
    state.pendingSpringbloom = null;
    state.events.push(event('springbloom_resolved', {
      controllerId: pending.controllerId, sacrificedLandId: landId,
      cardId: pending.cardId ?? null,
    }));
    // „Search your library for up to two basic land cards, put them onto the
    // battlefield tapped, then shuffle" — liczba (0/1/2) i wybór kart należą
    // do GRACZA (CR 701.23b; fix 2026-08-10: wcześniej deterministycznie
    // pierwsze 2 ze WSPÓLNEJ listy bibliotek — mogło wziąć landy przeciwnika).
    // Dwie kolejne decyzje resolve_search_choice (declinable); shuffle w
    // handlerze search (dystrybucyjnie równoważne pojedynczemu tasowaniu
    // po wyjęciu obu kart — biblioteka tasuje się seedem tak samo).
    // M212/B (ta sama klasa co etykieta UI): gdy obiekt zrodla juz nie
    // istnieje (czar zszedl ze stosu), fallback podstawial nazwe PIERWSZEJ
    // karty z ta mechanika — Roiling Regrowth potrafil sie przedstawic jako
    // Springbloom Druid. Pending niesie wlasne `cardId` (M201/F); literal
    // nazwy karty nie ma prawa zyc w core (ADR 0002).
    const source = state.objects.get(pending.sourceId)
      ?? { controllerId: pending.controllerId, cardId: pending.cardId ?? null };
    queueSearchChoice(state, source, {
      qualifier: { types: ['Basic', 'Land'] },
      destination: 'battlefield',
      entersTapped: true,
      chain: { remaining: 1, qualifier: { types: ['Basic', 'Land'] }, destination: 'battlefield', entersTapped: true },
    });
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Index (APC): look at top 5, reorder any order
  if (state.pendingIndex) {
    if (cmd.type !== 'resolve_index_choice') return reject('index_unresolved');
    if (cmd.playerId !== state.pendingIndex.playerId) return reject('index_not_your_decision');
    const pending = state.pendingIndex;
    const order = Array.isArray(cmd.order) ? cmd.order : pending.objectIds;
    if (order.length !== pending.objectIds.length || new Set(order).size !== order.length || !pending.objectIds.every((id) => order.includes(id))) {
      return reject('illegal_index_order');
    }
    // Reorder library: top 5 in given order (order[0] = new top)
    const library = state.zones.library;
    const topSet = new Set(pending.objectIds);
    state.zones.library = [...order, ...library.filter((id) => !topSet.has(id))];
    state.pendingIndex = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    state.events.push(event('index_resolved', {
      playerId: pending.playerId, count: pending.objectIds.length, order: [...order],
      sourceCardId: pending.sourceCardId ?? null,
      // M100/E4: ustalona kolejność = wiedza własna (opis nazywa tylko jej autorowi).
      orderCardIds: order.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
    }));
    const resolved = state.events.slice(state.events.length - 1);
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolved.push(...resumeSuspendedSpell(state, spellPending));
    }
    return accepted(state, cmd, { ok: true, events: resolved });
  }

  // Gurmag Drowner: look top N, wybierz jedną do ręki, reszta do grobu.
  if (state.pendingLookTopN) {
    if (cmd.type !== 'resolve_look_top_choice') return reject('look_top_unresolved');
    if (cmd.playerId !== state.pendingLookTopN.playerId) return reject('look_top_not_your_decision');
    const pending = state.pendingLookTopN;
    const pickId = cmd.cardId;
    if (!pending.objectIds.includes(pickId)) return reject('illegal_look_top_choice');
    const rest = pending.objectIds.filter((id) => id !== pickId);
    const bottomOrder = Array.isArray(cmd.bottomOrder) ? cmd.bottomOrder : rest;
    // F1 audytu PR140: cała decyzja musi być legalna PRZED pierwszą mutacją.
    // Wspólna bramka dla pick→ręka i pick→wygnanie/link: reject nie cofa
    // przeniesionej karty, objectSequence, linków źródła ani zdarzeń.
    if ((pending.restTo === 'library_bottom' || pending.pickTo === 'exile_face_down_linked')
      && (bottomOrder.length !== rest.length || new Set(bottomOrder).size !== bottomOrder.length
        || bottomOrder.some((id) => !rest.includes(id)))) {
      return reject('illegal_look_top_bottom_order');
    }
    // Batch60/9 (Clone Shell): wariant pickTo — wybrana karta idzie do
    // wygnania ZAKRYTA + wiąże się ze źródłem (CR 400.7, wzorzec Pyxis),
    // NIE do ręki. Reszta na spód z bottomOrder (jak Dockhand, M177/E).
    // Wybór obowiązkowy (ruling WotC 2020-08-07) — walidacja wyżej odrzuca
    // null, oferta nie zawiera rezygnacji.
    if (pending.pickTo === 'exile_face_down_linked') {
      const exileId = `exile-${state.objectSequence++}`;
      const movedExile = moveObjectDirectly(state, pickId, 'exile', exileId, { exiledBy: pending.sourceCardId ?? null });
      state.objects.set(exileId, Object.freeze({ ...movedExile, faceDown: true }));
      const linkSource = state.objects.get(pending.sourceId);
      if (linkSource) {
        state.objects.set(pending.sourceId, Object.freeze({ ...linkSource, exiledCardIds: [...(linkSource.exiledCardIds ?? []), exileId] }));
      }
      state.events.push(event('object_exiled', {
        fromId: pickId, objectId: exileId, object: state.objects.get(exileId),
        playerId: pending.playerId, faceDown: true,
      }));
      const bottomSet = new Set(bottomOrder);
      state.zones.library = [...state.zones.library.filter((id) => !bottomSet.has(id)), ...bottomOrder];
      for (const id of bottomOrder) {
        state.events.push(event('object_moved', { fromId: id, object: state.objects.get(id), fromZone: 'library', toZone: 'library', toBottom: true, looked: true }));
      }
      state.pendingLookTopN = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      state.events.push(event('look_top_resolved', {
        playerId: pending.playerId, count: pending.objectIds.length, pickId,
        // Wygnana zakryta — tożsamość NIE jest publiczna (null; opis mówi
        // „kartę”, decydent zna ją z modala).
        pickCardId: null, restTo: 'library_bottom', pickTo: 'exile_face_down_linked',
      }));
      const resolvedImprint = state.events.slice(state.events.length - (rest.length + 2));
      return accepted(state, cmd, { ok: true, events: resolvedImprint });
    }
    // Wybrana karta do ręki; reszta do grobu (kolejność wierzchu zachowana).
    const handId = `hand-${state.objectSequence++}`;
    const movedHand = moveObjectDirectly(state, pickId, 'hand', handId);
    state.events.push(event('object_moved', { fromId: pickId, object: movedHand, fromZone: 'library', toZone: 'hand', looked: true }));
    if (pending.restTo === 'library_bottom') {
      // M177/E (Merchant's Dockhand): reszta na SPÓD biblioteki „in any
      // order” — kolejność z cmd.bottomOrder (permutacja resty, jak
      // topOrder przy scry); domyślnie zachowana kolejność wierzchu.
      const bottomSet = new Set(bottomOrder);
      state.zones.library = [...state.zones.library.filter((id) => !bottomSet.has(id)), ...bottomOrder];
      for (const id of bottomOrder) {
        state.events.push(event('object_moved', { fromId: id, object: state.objects.get(id), fromZone: 'library', toZone: 'library', toBottom: true, looked: true }));
      }
    } else {
      for (const id of rest) {
        const graveId = `grave-${state.objectSequence++}`;
        const movedGrave = moveObjectDirectly(state, id, 'graveyard', graveId);
        state.events.push(event('object_moved', { fromId: id, object: movedGrave, fromZone: 'library', toZone: 'graveyard', milled: true }));
      }
    }
    state.pendingLookTopN = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    // M192/Z2 (petla jakosci): zdarzenie niesie MIEJSCE reszty kart.
    // pendingLookTopN ma dwa warianty (grob — Gurmag Drowner; spod
    // biblioteki — Merchant's Dockhand, Rediscover the Way), a bez tego
    // pola warstwa opisu musiala zgadywac i zawsze mowila „do grobu",
    // czyli log wprost klamal o stanie gry (L6: opis nie rekonstruuje
    // stanu, dostaje go od silnika).
    state.events.push(event('look_top_resolved', {
      playerId: pending.playerId, count: pending.objectIds.length, pickId,
      pickCardId: movedHand.cardId, restTo: pending.restTo ?? 'graveyard',
    }));
    const resolved = state.events.slice(state.events.length - (rest.length + 2));
    return accepted(state, cmd, { ok: true, events: resolved });
  }
  // Manifest Dread (DSK): wybór, którą z dwóch kart z wierzchu zmanifestować
  // (face-down 2/2); druga do grobu (CR 701.62a).
  if (state.pendingManifestDread) {
    if (cmd.type !== 'resolve_manifest_dread') return reject('manifest_dread_unresolved');
    if (cmd.playerId !== state.pendingManifestDread.playerId) return reject('manifest_dread_not_your_decision');
    const pending = state.pendingManifestDread;
    const pickId = cmd.cardId;
    if (!pending.objectIds.includes(pickId)) return reject('illegal_manifest_dread_choice');
    const before = state.events.length;
    manifestCardFaceDown(state, pickId, pending.playerId);
    // Druga karta do grobu (CR 701.62a).
    const graveyardIds = [];
    for (const id of pending.objectIds.filter((oid) => oid !== pickId)) {
      const graveId = `grave-${state.objectSequence++}`;
      const movedGrave = moveObjectDirectly(state, id, 'graveyard', graveId);
      graveyardIds.push(graveId);
      state.events.push(event('object_moved', { fromId: id, object: movedGrave, fromZone: 'library', toZone: 'graveyard', milled: true }));
    }
    state.pendingManifestDread = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    // Batch 70 (Paranormal Analyst): zdarzenie niesie karty, które TA droga
    // położyła w grobie („a card you put into your graveyard this way") — trigger
    // „whenever you manifest dread" nie musi ich rekonstruować z milled:true
    // (byłoby to zgadywanie, które karty pochodzą z TEGO manifestu).
    state.events.push(event('manifest_dread_resolved', {
      playerId: pending.playerId, pickId, graveyardIds,
    }));
    // Manifest Dread to CZAR (sorcery): jego efekt zawiesił się na blokującej
    // decyzji, więc po jej rozstrzygnięciu dokańczamy wstrzymany czar — inaczej
    // zostaje na stosie z pendingSpell na zawsze (crash „Pending spell odwołuje
    // się do nieistniejącego czaru"). Ten sam wzorzec co scry/surveil/look_top.
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      // finishPendingSpell dopisuje zdarzenia do state.events SAMO (kontrakt
      // Z1c) — zbieramy je przez state.events.slice(before), nie wpychamy z
      // powrotem, żeby uniknąć duplikatów.
      resumeSuspendedSpell(state, spellPending);
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Satyr Wayfinder (M15): odsłoń 4 z wierzchu, MÓŻ wziąć ląd do ręki
  // (resolve_satyr_look_choice { pickId } albo { pickId: null } = rezygnacja),
  // reszta do grobu. Kolejność grobu zachowana (wierzch pierwszy).
  if (state.pendingSatyrLook) {
    if (cmd.type !== 'resolve_satyr_look_choice') return reject('satyr_look_unresolved');
    if (cmd.playerId !== state.pendingSatyrLook.playerId) return reject('satyr_look_not_your_decision');
    const pending = state.pendingSatyrLook;
    const pickId = cmd.pickId ?? null;
    if (pickId != null && !pending.pickIds.includes(pickId)) return reject('illegal_satyr_look_choice');
    const handId = pickId != null ? `hand-${state.objectSequence++}` : null;
    if (handId != null) {
      const movedHand = moveObjectDirectly(state, pickId, 'hand', handId);
      state.events.push(event('object_moved', { fromId: pickId, object: movedHand, fromZone: 'library', toZone: 'hand', revealed: true }));
    }
    const rest = pending.objectIds.filter((id) => id !== pickId);
    const restTo = pending.restTo ?? 'graveyard';
    if (restTo === 'library_bottom') {
      // M354 (Brightwood Tracker): „Put the rest on the bottom of your library
      // in a random order” — kolejność losowa sterowana seedem (ADR 0005, ta
      // sama reguła co tasowanie biblioteki), więc partia odtwarza się z seeda.
      // Gracz NIE ma tu wyboru: przy „in any order” (Merchant's Dockhand,
      // Rediscover the Way) kolejność jedzie w komendzie jako `bottomOrder`,
      // a tu nie ma takiego parametru.
      const ordered = (pending.restOrder ?? 'preserve') === 'random'
        ? shuffle(rest, state.seed + state.objectSequence)
        : rest;
      const bottomSet = new Set(ordered);
      state.zones.library = [...state.zones.library.filter((id) => !bottomSet.has(id)), ...ordered];
      for (const id of ordered) {
        state.events.push(event('object_moved', { fromId: id, object: state.objects.get(id), fromZone: 'library', toZone: 'library', toBottom: true, looked: true }));
      }
    } else {
      for (const id of rest) {
        const graveId = `grave-${state.objectSequence++}`;
        const movedGrave = moveObjectDirectly(state, id, 'graveyard', graveId);
        state.events.push(event('object_moved', { fromId: id, object: movedGrave, fromZone: 'library', toZone: 'graveyard', milled: true }));
      }
    }
    state.pendingSatyrLook = null;
    // Batch 44 (Blanchwood Prowler): „If you don't, put a +1/+1 counter on
    // this creature" — rezygnacja z landa (pickId null) daje licznik źródłu,
    // o ile wciąż jest stworem na polu bitwy (CR 608.2b dla części „counter").
    if (pending.counterIfNoneSourceId && pickId == null) {
      const src = state.objects.get(pending.counterIfNoneSourceId);
      if (src && src.zone === 'battlefield' && src.kind === 'creature') {
        addCounter(state, pending.counterIfNoneSourceId, '+1/+1', 1);
      }
    }
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    state.events.push(event('satyr_look_resolved', {
      playerId: pending.playerId, count: pending.objectIds.length, pickId,
      pickCardId: handId != null ? (state.objects.get(handId)?.cardId ?? null) : null,
      // M354: miejsce i porządek reszty jedzie ze zdarzeniem — warstwa opisu
      // nie zgaduje ich z nazwy karty, a log nie kłamie o grobie (L6).
      pickTypes: [...(pending.pickTypes ?? [])],
      restTo, restOrder: pending.restOrder ?? 'preserve',
    }));
    return accepted(state, cmd, { ok: true, events: state.events.slice(state.events.length - (rest.length + 2)) });
  }

  // M158/Batch 39 (Invasion of the Giants II): opcjonalne ujawnienie karty
  // podtypu z ręki — resolve_reveal_choice { cardId } albo { cardId: null }.
  if (state.pendingRevealChoice) {
    if (cmd.type !== 'resolve_reveal_choice') return reject('reveal_choice_unresolved');
    if (cmd.playerId !== state.pendingRevealChoice.playerId) return reject('reveal_choice_not_your_decision');
    const pending = state.pendingRevealChoice;
    const before = state.events.length;
    const cardId = cmd.cardId ?? null;
    if (cardId != null && !pending.cardIds.includes(cardId)) return reject('illegal_reveal_choice');
    state.pendingRevealChoice = null;
    if (cardId != null) {
      const revealed = state.objects.get(cardId);
      if (revealed) {
        state.events.push(event('card_revealed', {
          // M273 (błąd #22): log stołu woła `nameOf(e.cardId)` — bez tego pola
          // odsłonięcie karty wypisywało się jako „odsłania ?" (klasa L29:
          // fallback znaku zapytania). `fromId` to id OBIEKTU, nie karty.
          playerId: pending.playerId, fromId: cardId, object: revealed, fromZone: 'hand',
          objectId: cardId, cardId: revealed.cardId ?? null,
        }));
      }
      // „this Saga deals 2 damage to target opponent or planeswalker" —
      // w 1v1 celem jest przeciwnik (planeswalkerów brak w formacie).
      const opponentId = state.players.find((pl) => pl.id !== pending.playerId)?.id ?? null;
      const sourceStub = state.objects.get(pending.sourceId) ?? {
        id: pending.sourceId, controllerId: pending.playerId, cardId: pending.cardId ?? null,
        zone: 'none', kind: null,
      };
      if (opponentId) dealNonCombatDamage(state, sourceStub, opponentId, pending.amount ?? 2);
    }
    state.events.push(event('reveal_choice_resolved', {
      playerId: pending.playerId, cardId, amount: pending.amount ?? 2, noEffect: cardId == null,
    }));
    if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }

  // M166/D (Inferno Titan): kwoty podziału obrażeń — JEDNA komenda
  // resolve_damage_division z tablicą amounts (kompozycja total na cele,
  // każdy cel >= 1). Nielegalny cel (CR 608.2b) nie otrzymuje nic, ale
  // decyzja musi pokryć wszystkie wybrane cele i sumować do total.
  if (state.pendingDamageDivision) {
    if (cmd.type !== 'resolve_damage_division') return reject('damage_division_unresolved');
    if (cmd.playerId !== state.pendingDamageDivision.playerId) return reject('damage_division_not_your_decision');
    const pending = state.pendingDamageDivision;
    const amounts = Array.isArray(cmd.amounts) ? cmd.amounts : null;
    if (!amounts || amounts.length !== pending.targetIds.length) return reject('illegal_damage_division');
    if (amounts.some((n) => !Number.isInteger(n) || n < 1)) return reject('illegal_damage_division');
    if (amounts.reduce((a, b) => a + b, 0) !== pending.total) return reject('illegal_damage_division');
    const before = state.events.length;
    state.pendingDamageDivision = null;
    // M171/Z6 (CR 603.3d): deklaracja kwot przy umieszczaniu na stosie —
    // kwoty zapisują się na wpisie triggera; obrażenia zada rozstrzygnięcie
    // (applyEffect czyta context.damageDivision; cel nielegalny w chwili
    // rozstrzygania nie dostaje nic i nie ma realokacji — CR 608.2b).
    const announceEntry = pending.announceStackId ? state.objects.get(pending.announceStackId) : null;
    if (announceEntry?.triggerEntry) {
      state.objects.set(pending.announceStackId, Object.freeze({
        ...announceEntry,
        triggerEntry: Object.freeze({ ...announceEntry.triggerEntry, damageDivision: Object.freeze([...amounts]) }),
      }));
    }
    state.events.push(event('damage_division_resolved', {
      playerId: pending.playerId, sourceId: pending.sourceId, cardId: pending.cardId,
      // M171/Z4 (L6): cardId celów z pendingu (LKI) — cel mógł zginąć wyżej.
      targetIds: [...pending.targetIds], targetCardIds: [...(pending.targetCardIds ?? [])],
      targetNames: [...(pending.targetNames ?? [])],
      amounts: [...amounts],
    }));
    if (pending.deathBatchSlotId && state.pendingDeathTriggerBatch) {
      continueTriggerBatchAnnouncement(state, pending.deathBatchSlotId);
    } else if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }

  // M174/E (Halo Forager): darmowy rzut z grobu za {X} — SEKwENCYJNE modale
  // (zgłoszenie właściciela, sekcja A): wybór X → wybór czaru MV==X → wybór celu/trybu.
  // Powód: poprzednia enumeracja kombinatoryczna X×karta×cele w jednym modalu
  // (MASAKRA: 24+ przycisków identycznie nazwanych) — teraz każdy etap wystawia
  // max distinctMV + kartyZMv + wariantyJednejKarty.
  if (state.pendingGraveFreeCast) {
    if (cmd.type !== 'resolve_grave_free_cast') return reject('grave_free_cast_unresolved');
    if (cmd.playerId !== state.pendingGraveFreeCast.playerId) return reject('grave_free_cast_not_your_decision');
    const pending = state.pendingGraveFreeCast;
    const before = state.events.length;
    const stage = pending.stage ?? 'x';
    // Rezygnacja dostępna na KAŻDYM etapie — zamyka bez płatności (CR 118.9a).
    if (cmd.decline) {
      state.pendingGraveFreeCast = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      state.events.push(event('grave_free_cast_resolved', {
        playerId: pending.playerId, sourceCardId: pending.sourceCardId, declined: true,
      }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    // O1 (audyt PR #156): wspólny odczyt eligibilnych X — oferta i walidacja
    // korzystają z JEDNEJ funkcji (graveFreeCastEligibleXValues, L48).
    if (stage === 'x') {
      // LEGACY compat: komenda łącząca X+karta+cele w jednym kroku (stare testy)
      // — jeśli payload niesie objectId, traktuj jako skrót do natychmiastowego rzutu.
      if (cmd.objectId != null) {
        const card = state.objects.get(cmd.objectId);
        const inScope = card && card.zone === 'graveyard' && card.kind === 'spell' && ['instant', 'sorcery'].includes(card.spell?.timing);
        if (!inScope) return reject('illegal_grave_free_cast');
        const xValue = card.manaCost ?? 0;
        if (!Number.isInteger(cmd.xValue) || cmd.xValue !== xValue) return reject('illegal_grave_free_cast_x');
        const { xValue: _fx, ...castChoice } = cmd;
        const graveCast = castSpellWithoutManaCost(state, pending.playerId, cmd.objectId, castChoice, {
          extraMana: xValue,
          objectStamp: { controllerId: pending.playerId, exileInsteadOfGraveyard: true, freeGraveCast: true },
          eventStamp: { fromGraveyard: true, xPaid: xValue },
        });
        if (graveCast.reason) return reject(graveCast.reason === 'free_cast_mana_unpaid' ? 'illegal_grave_free_cast' : graveCast.reason);
        state.pendingGraveFreeCast = null;
        if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) state.turn.priorityPlayerId = pending.restorePriorityTo;
        state.events.push(event('grave_free_cast_resolved', { playerId: pending.playerId, sourceCardId: pending.sourceCardId, cardId: card.cardId, xPaid: xValue, declined: false }));
        return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
      }
      // Normalny staged wybór X
      if (!Number.isInteger(cmd.xValue)) return reject('illegal_grave_free_cast_x');
      const eligible = graveFreeCastEligibleXValues(state, pending.playerId);
      if (!eligible.includes(cmd.xValue)) return reject('illegal_grave_free_cast_x');
      // Przejście do wyboru karty
      state.pendingGraveFreeCast = { ...pending, stage: 'card', xValue: cmd.xValue };
      // Event pośredni do logu/UI — nie kończy decyzji, priorytet zostaje
      state.events.push(event('grave_free_cast_required', { playerId: pending.playerId, sourceCardId: pending.sourceCardId, stage: 'card', xValue: cmd.xValue }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    if (stage === 'card') {
      if (cmd.objectId == null) return reject('illegal_grave_free_cast');
      // Jeśli komenda niesie już cele (skrót: gracz zna cele i wysyła je razem z wyborem karty) — potraktuj jako final
      const hasTargetsPayload = Array.isArray(cmd.targets) || cmd.modeIndex != null || cmd.sacrificeTargetId != null || cmd.payAltCost != null || cmd.stunTargetId != null || cmd.damageDivision != null || cmd.discardCardIds != null;
      if (hasTargetsPayload) {
        const card = state.objects.get(cmd.objectId);
        const inScope = card && card.zone === 'graveyard' && card.kind === 'spell' && ['instant', 'sorcery'].includes(card.spell?.timing);
        if (!inScope) return reject('illegal_grave_free_cast');
        const xValue = pending.xValue;
        if ((card.manaCost ?? 0) !== xValue) return reject('illegal_grave_free_cast_x');
        if (cmd.xValue != null && cmd.xValue !== xValue) return reject('illegal_grave_free_cast_x');
        const { xValue: _fx2, ...castChoice2 } = cmd;
        const graveCast2 = castSpellWithoutManaCost(state, pending.playerId, cmd.objectId, castChoice2, {
          extraMana: xValue,
          objectStamp: { controllerId: pending.playerId, exileInsteadOfGraveyard: true, freeGraveCast: true },
          eventStamp: { fromGraveyard: true, xPaid: xValue },
        });
        if (graveCast2.reason) return reject(graveCast2.reason === 'free_cast_mana_unpaid' ? 'illegal_grave_free_cast' : graveCast2.reason);
        state.pendingGraveFreeCast = null;
        if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) state.turn.priorityPlayerId = pending.restorePriorityTo;
        state.events.push(event('grave_free_cast_resolved', { playerId: pending.playerId, sourceCardId: pending.sourceCardId, cardId: card.cardId, xPaid: xValue, declined: false }));
        return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
      }
      const card = state.objects.get(cmd.objectId);
      const inScope = card && card.zone === 'graveyard' && card.kind === 'spell' && ['instant', 'sorcery'].includes(card.spell?.timing);
      if (!inScope) return reject('illegal_grave_free_cast');
      const xValue = pending.xValue;
      if ((card.manaCost ?? 0) !== xValue) return reject('illegal_grave_free_cast_x');
      if (cmd.xValue != null && cmd.xValue !== xValue) return reject('illegal_grave_free_cast_x');
      const budget = producibleMana(state, pending.playerId, null, spellManaPurpose(card), []);
      if (budget < xValue) return reject('illegal_grave_free_cast');
      let hasOffer = false;
      const affordableOffers = [];
      for (const off of freeSpellCastOffers(state, pending.playerId, card)) {
        const om = xValue + (card.spell?.fireball ? Math.max(0, (off.targets ?? []).length - 1) : 0) + (off.payAltCost === true ? (card.spell?.additionalCost?.orPayMana ?? 0) : 0);
        if (om <= budget) { hasOffer = true; affordableOffers.push(off); }
      }
      if (!hasOffer) return reject('illegal_grave_free_cast');
      // Optymalizacja 2-modala: karta bez celów/trybów → rzut natychmiast
      if (affordableOffers.length === 1) {
        const only = affordableOffers[0];
        const trivial = (only.targets ?? []).length === 0 && only.modeIndex == null && only.sacrificeTargetId == null && only.payAltCost == null && only.stunTargetId == null && only.damageDivision == null && only.discardCardIds == null;
        if (trivial) {
          const graveCast = castSpellWithoutManaCost(state, pending.playerId, cmd.objectId, { targets: [] }, {
            extraMana: xValue,
            objectStamp: { controllerId: pending.playerId, exileInsteadOfGraveyard: true, freeGraveCast: true },
            eventStamp: { fromGraveyard: true, xPaid: xValue },
          });
          if (graveCast.reason) return reject(graveCast.reason === 'free_cast_mana_unpaid' ? 'illegal_grave_free_cast' : graveCast.reason);
          state.pendingGraveFreeCast = null;
          if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) state.turn.priorityPlayerId = pending.restorePriorityTo;
          state.events.push(event('grave_free_cast_resolved', { playerId: pending.playerId, sourceCardId: pending.sourceCardId, cardId: card.cardId, xPaid: xValue, declined: false }));
          return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
        }
      }
      // Przejście do wyboru celu/trybu
      state.pendingGraveFreeCast = { ...pending, stage: 'target', objectId: cmd.objectId, cardId: card.cardId };
      state.events.push(event('grave_free_cast_required', { playerId: pending.playerId, sourceCardId: pending.sourceCardId, stage: 'target', xValue, objectId: cmd.objectId, cardId: card.cardId }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    if (stage === 'target') {
      if (cmd.objectId == null) return reject('illegal_grave_free_cast');
      if (cmd.objectId !== pending.objectId) return reject('illegal_grave_free_cast');
      const xValue = pending.xValue;
      if (cmd.xValue != null && cmd.xValue !== xValue) return reject('illegal_grave_free_cast_x');
      const card = state.objects.get(cmd.objectId);
      const inScope = card && card.zone === 'graveyard' && card.kind === 'spell' && ['instant', 'sorcery'].includes(card.spell?.timing);
      if (!inScope) return reject('illegal_grave_free_cast');
      if ((card.manaCost ?? 0) !== xValue) return reject('illegal_grave_free_cast_x');
      const { xValue: _fx3, objectId: _oid, cardId: _cid, ...castChoice } = cmd;
      const graveCast = castSpellWithoutManaCost(state, pending.playerId, cmd.objectId, castChoice, {
        extraMana: xValue,
        objectStamp: { controllerId: pending.playerId, exileInsteadOfGraveyard: true, freeGraveCast: true },
        eventStamp: { fromGraveyard: true, xPaid: xValue },
      });
      if (graveCast.reason) return reject(graveCast.reason === 'free_cast_mana_unpaid' ? 'illegal_grave_free_cast' : graveCast.reason);
      state.pendingGraveFreeCast = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) state.turn.priorityPlayerId = pending.restorePriorityTo;
      state.events.push(event('grave_free_cast_resolved', { playerId: pending.playerId, sourceCardId: pending.sourceCardId, cardId: card.cardId, xPaid: xValue, declined: false }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    return reject('grave_free_cast_unresolved');
  }

  // Batch 57/B6a (Baral and Kari Zev): darmowy rzut z RĘKI — decyzja
  // utworzona przez trigger „first instant or sorcery spell each turn".
  // Rezygnacja (decline) jest pełnoprawnym wyborem: część „If you don't,
  // create First Mate Ragavan" należy do tej samej decyzji (B6b).
  if (state.pendingHandFreeCast) {
    if (cmd.type !== 'resolve_hand_free_cast') return reject('hand_free_cast_unresolved');
    if (cmd.playerId !== state.pendingHandFreeCast.playerId) return reject('hand_free_cast_not_your_decision');
    const pending = state.pendingHandFreeCast;
    const before = state.events.length;
    const finish = (patch) => {
      state.pendingHandFreeCast = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      state.events.push(event('hand_free_cast_resolved', {
        playerId: pending.playerId, sourceCardId: pending.sourceCardId,
        ...(pending.elseEffect ? { alternative: elseEffectSummary(pending.elseEffect) } : {}),
        ...patch,
      }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    };
    if (cmd.decline || cmd.objectId == null) {
      // „If you don't, create First Mate Ragavan …" — efekt rezygnacji jest
      // częścią tej samej decyzji (dane karty). Źródło triggera mogło już
      // opuścić pole bitwy, więc token tworzy KONTROLER decyzji, a stub źródła
      // niesie LKI (CR 603.10) — jak Skarb Vaana.
      if (pending.elseEffect) {
        applyEffect(state, pending.elseEffect, {
          id: pending.sourceId, controllerId: pending.playerId,
          cardId: pending.sourceCardId, zone: 'none', kind: null,
        }, []);
      }
      return finish({ declined: true });
    }
    // L48: wariant komendy musi odpowiadać jednej z ofert (liczonym tym samym
    // predykatem co panel). Dzięki temu walidacja celów/trybów/kosztów
    // dodatkowych jest dokładnie tą, którą gracz widział.
    const offers = handFreeCastOffers(state, cmd.playerId, pending);
    const offer = offers.find((entry) => handFreeCastOfferMatches(entry, cmd));
    if (!offer) return reject('illegal_hand_free_cast');
    const card = state.objects.get(offer.objectId);
    if (!card || card.zone !== 'hand') return reject('illegal_hand_free_cast');
    if (card.spell?.xCost || card.spell?.fireball) {
      // Etap F/4: X = 0 i dopłaty Fireballa — wspólna ścieżka rzutu bez
      // kosztu many (castSpell rozlicza X jako płacony).
      const handXCast = castSpellWithoutManaCost(state, cmd.playerId, offer.objectId, {
        ...offer, ...(offer.discardChoice ? { discardCardIds: cmd.discardCardIds } : {}),
        ...(offer.targetChoice ? { targets: cmd.targets } : {}),
        ...(offer.divisionChoice ? { damageDivision: cmd.damageDivision } : {}),
      });
      if (handXCast.reason) return reject(`illegal_hand_free_cast:${handXCast.reason}`);
      return finish({ declined: false, objectId: offer.objectId, cardId: offer.cardId });
    }
    try {
      // Rzut następuje w rozstrzyganiu zdolności → timing czaru ignorowany
      // (CR 601.2b pomijany; ruling: „The spell is cast during the resolution
      // of the triggered ability, so timing restrictions are ignored"), a
      // koszt many wynosi 0 (CR 118.9a — „without paying its mana cost").
      castSpell(state, cmd.playerId, offer.objectId, (offer.targetChoice ? cmd.targets : offer.targets) ?? [],
        offer.sacrificeTargetId ?? null, offer.modeIndex ?? null, offer.stunTargetId ?? null, {
          abilityWindowCast: true,
          handFreeCast: true,
          ...(offer.damageDivision ? { damageDivision: offer.divisionChoice ? cmd.damageDivision : offer.damageDivision } : {}),
          ...(offer.payAltCost === true ? { payAltCost: true } : {}),
          ...(offer.discardChoice ? { discardCardIds: cmd.discardCardIds } : {}),
        });
    } catch (error) {
      return reject(`illegal_hand_free_cast:${error.message}`);
    }
    return finish({ declined: false, objectId: offer.objectId, cardId: offer.cardId });
  }

  // Vaan, Street Thief (FIN): „You may cast it. If you don't, create a
  // Treasure token." Rzut TERAZ (ignorując timing) za normalny koszt —
  // bramka wzorowana na madness/grave_free_cast. Zakres rzucalności spójny
  // z ofertą: prosty instant/sorcery (bez xCost/fireball/additionalCost) albo
  // permanent niebędący aurą. Land i karty spoza zakresu → tylko rezygnacja
  // (treasure) — jak pay_x_cast_from_graveyard ogranicza się do prostych
  // czarów. abilityWindowCast w castSpell/castPermanent omija bramki timingu (CR 601.2b
  // ignorowany, gdyż rzut następuje w trakcie rozstrzygania zdolności).
  if (state.pendingExileCast && !manaGeneratingCommandFor(state, cmd, state.pendingExileCast.playerId)) {
    // M200/E (wzór pay_or_sacrifice / counter_pay): zdolności many gracza
    // podejmującego decyzję (tap_for_mana / manowe activate_ability) muszą
    // działać w oknie Vaana, żeby kreator many mógł tapować źródła przed rzutem.
    if (cmd.type !== 'resolve_exile_cast') return reject('exile_cast_unresolved');
    if (cmd.playerId !== state.pendingExileCast.playerId) return reject('exile_cast_not_your_decision');
    const pending = state.pendingExileCast;
    const before = state.events.length;
    const card = state.objects.get(pending.objectId);
    // A92/5: zakres wylicza ten sam predykat co oferta (dawniej druga kopia
    // tego filtra — bez `modes`, więc rozjeżdżała się z ofertą Vaana).
    const castableKind = outsideHandCastScope(card, {
      allowTargets: true, allowModes: true, allowAdditionalCost: true, allowX: true, allowAura: true,
    });
    const decline = (note) => {
      state.pendingExileCast = null;
      // „If you don't [cast it], create a Treasure token." Źródło triggera
      // mogło opuścić pole bitwy — token tworzy KONTROLER zdolności (LKI).
      // Skarb z JEDNEJ współdzielonej definicji (tokens.js) — patrz
      // `TREASURE_TOKEN_EFFECT`; dawniej to samo literalne pole było pisane
      // ponownie przy każdym powstaniu Skarbu (audyt PR #93).
      applyEffect(state, TREASURE_TOKEN_EFFECT,
        { id: pending.sourceId, controllerId: pending.playerId, cardId: pending.cardId, zone: 'none', kind: null }, []);
      if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      state.events.push(event('exile_cast_resolved', {
        playerId: pending.playerId, objectId: pending.objectId, cardId: pending.cardId,
        declined: true, reason: note ?? null,
      }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    };
    if (!cmd.cast) return decline();
    if (!card || card.zone !== 'exile') return reject('illegal_exile_cast');
    if (!castableKind) return reject('illegal_exile_cast_scope');
    try {
      // CR 109.4: rzucający staje się KONTROLEREM czaru (obiekt na stosie), a
      // WŁAŚCICIELEM zostaje pierwotny gracz (ownerId bez zmian) — to właśnie
      // wykrywa trigger „you cast a spell you don't own". Karta w exile ma
      // controllerId właściciela; nadpisujemy go dla ścieżki rzutu.
      state.objects.set(pending.objectId, Object.freeze({ ...card, controllerId: pending.playerId }));
      // `abilityWindowCast` (rzut w oknie zdolności: z exile i poza timingiem) —
      // JEDYNE źródło tego uprawnienia, bo komenda `cast_spell`/`cast_permanent`
      // nie ma takiego pola (bramka decyzji wyżej odrzuca inne komendy, dopóki
      // okno jest otwarte). Od audytu PR #93 opcje rzutu jadą obiektem.
      if (card.kind === 'spell') {
        // Koszt dodatkowy (CR 601.2h): ofiara (`sacrificeTargetId`) albo dopłata
        // (`payAltCost`, „sacrifice a creature or pay {4}”) — rozlicza je
        // `castSpell`, bo okno Vaana płaci PEŁNY koszt many czaru.
        castSpell(state, pending.playerId, pending.objectId, cmd.targets ?? [], cmd.sacrificeTargetId,
          cmd.modeIndex, cmd.stunTargetId,
          {
            abilityWindowCast: true,
            // Koszt X (CR 107.3a): wartość wybrana w ofercie.
            ...(cmd.xValue != null ? { xValue: cmd.xValue } : {}),
            ...(cmd.payAltCost === true ? { payAltCost: true } : {}),
            // Etap F/4b: odrzucenie jako koszt dodatkowy — wybór z oferty.
            ...(Array.isArray(cmd.discardCardIds) ? { discardCardIds: cmd.discardCardIds } : {}),
            // CR 601.2d: podział obrażeń przy rzucie (Fiery Justice) — wariant
            // komendy niesie wybór z oferty, waliduje `castSpell`.
            ...(cmd.damageDivision ? { damageDivision: cmd.damageDivision } : {}),
          });
      } else if (card.aura || card.bestow) {
        // Aura (CR 303.4a): cel (gospodarz albo gracz dla Curse) wybrał gracz
        // w ofercie; wariant bestow to koszt alternatywny karty.
        castAuraSpell(state, pending.playerId, pending.objectId, {
          targetId: cmd.targets?.[0], bestow: Boolean(cmd.bestow), surgeCast: Boolean(cmd.surgeCast), abilityWindowCast: true,
        });
      } else {
        castPermanent(state, pending.playerId, pending.objectId, { abilityWindowCast: true });
      }
      state.pendingExileCast = null;
      if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      state.events.push(event('exile_cast_resolved', {
        playerId: pending.playerId, objectId: pending.objectId, cardId: pending.cardId, declined: false,
      }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    } catch (error) {
      return reject(`illegal_exile_cast:${error.message}`);
    }
  }

  // M158/Batch 39 (Revolutionist, CR 702.35): Madness — jednorazowa decyzja
  // po odrzuceniu karty z madness do exile: rzuć za koszt madness (ignorując
  // timing — rzut następuje w rozstrzyganiu zdolności, jak rebound) albo
  // przełóż kartę do cmentarza.
  // M258: gdyby (teoretycznie) sekwencja odrzuceń była wciąż otwarta, gdy
  // czeka decyzja madness, bramka przepuszcza resolve_discard_choice — oferta
  // (gałąź odrzuceń jest wcześniejsza w łańcuchu legalCommands) i walidacja
  // muszą się zgadzać (L48; ten sam wzorzec co komentarz przy rebound/
  // undercity niżej w pliku).
  if (state.pendingMadnessCast
    && !(state.pendingDiscardChoice && cmd.type === 'resolve_discard_choice')) {
    if (cmd.type !== 'resolve_madness_cast') return reject('madness_unresolved');
    if (cmd.playerId !== state.pendingMadnessCast.playerId) return reject('madness_not_your_decision');
    const pending = state.pendingMadnessCast;
    const before = state.events.length;
    const card = state.objects.get(pending.objectId);
    if (!cmd.cast) {
      state.pendingMadnessCast = null;
      if (card && card.zone === 'exile') {
        const graveId = `grave-${state.objectSequence++}`;
        moveObjectDirectly(state, pending.objectId, 'graveyard', graveId);
      }
      state.events.push(event('madness_declined', { playerId: pending.playerId, objectId: pending.objectId, cardId: pending.cardId }));
      if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    if (!card || card.zone !== 'exile' || !card.madnessReady) return reject('illegal_madness_cast');
    try {
      // M161/O1 (zasada właściciela 2026-08-20 — gotowość kodu mechaniki na
      // przyszłe karty): routing po kind. Instant/sorcery z madness idzie
      // ścieżką czarów (cele + płatność kosztu madness + stos), permanent —
      // castPermanent. Dziś w katalogu tylko permanent (Revolutionist);
      // strażnik katalogu w test/m161-madness-spell-path.test.js sygnalizuje
      // pierwszą kartę czarową z madness.
      // Oba castery wpychają zdarzenie rzutu do `state.events` samodzielnie
      // (patrz niżej, M266/C2) — wynik komendy bierzemy z wycinka strumienia.
      if (card.kind === 'spell') {
        castMadnessSpell(state, pending.playerId, pending.objectId, cmd.targets, cmd.modeIndex);
      } else {
        castPermanent(state, pending.playerId, pending.objectId, { madnessCast: true });
      }
      state.pendingMadnessCast = null;
      if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      // M266/C2 (zgłoszenie właściciela, Terminal Agony): `castMadnessSpell`
      // i `castPermanent` SAME wpychają zdarzenie rzutu do `state.events`,
      // więc doklejanie `e` do `slice(before)` duplikowało je w wyniku
      // komendy — modal „Rozgrywka" otwierał się dwa razy, a log pokazywał
      // „Rzucasz Terminal Agony → cel: …" dwukrotnie, choć czar poszedł na
      // stos raz. Wynik komendy to wycinek strumienia zdarzeń, nic więcej.
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    } catch (error) {
      return reject(`illegal_madness_cast:${error.message}`);
    }
  }

  // Suspend (CR 702.62a): jednorazowa decyzja po zdjęciu ostatniego licznika
  // czasu. cast:true → rzuć zawieszony czar ZA DARMO (ignorując timing —
  // nawet sorcery w turze przeciwnika); cast:false → karta zostaje w exile
  // na stałe (suspended:false) i traci możliwość rzutu.
  if (state.pendingSuspendCast) {
    if (cmd.type !== 'resolve_suspend_cast') return reject('suspend_unresolved');
    if (cmd.playerId !== state.pendingSuspendCast.playerId) return reject('suspend_not_your_decision');
    const pending = state.pendingSuspendCast;
    const before = state.events.length;
    const card = state.objects.get(pending.objectId);
    if (!cmd.cast) {
      // Odmowa: karta zostaje w exile, bez statusu „zawieszonej" (już bez
      // liczników i bez możliwości rzutu) — koniec.
      //
      // Znalezisko 2026-10-02f (CR 702.62c): uprawnienie do rzutu jest
      // JEDNORAZOWE i zużywa się z decyzją. Sama zmiana `suspended` nie
      // gasiła flagi `suspendReady`, a to ona — nie `suspended` — jest
      // czytana przez ścieżki rzutu (`requireSpell`, `castSpell`
      // `manaCostWaived`, oferta `legalSpellCasts`, `castModalSpell`) i przez
      // `plottedCastAllowed` (bramka timingu WYŁĄCZA zawieszone, bo rzut
      // rozstrzyga się w zdolności). Efekt: po odmowie karta zostawała
      // w wygnaniu jako rzucalna BEZ KOSZTU MANY, w dowolnej fazie i bez
      // terminu (promieniowanie: `requireSpell`, `castPermanent` i panel
      // oferowały rzut, a wykonanie go przyjmowało). Bliźniacza mechanika
      // (rebound, CR 702.88a) gasi swoją flagę (`reboundReady`) przy odmowie
      // od dawna — L41: bliźniacze ścieżki nie mogą się rozjeżdżać.
      state.pendingSuspendCast = null;
      if (card && card.zone === 'exile') {
        state.objects.set(pending.objectId, Object.freeze({ ...card, suspended: false, suspendReady: false }));
      }
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      state.events.push(event('suspend_declined', { playerId: pending.playerId, objectId: pending.objectId, cardId: pending.cardId }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    // Rzut: czar musi wciąż być w exile jako zawieszony z zerem liczników.
    if (!card || card.zone !== 'exile' || !card.suspended || card.timeCounters !== 0) {
      return reject('illegal_suspend_cast');
    }
    // Etap F/4: wspólna ścieżka rzutu bez kosztu many (cele, tryby, X = 0,
    // koszty dodatkowe); timing sorcery IGNOROWANY (CR 702.62a — rzut
    // w trakcie rozpatrywania zdolności, nawet w turze przeciwnika).
    // Stwór bez kosztów dodatkowych idzie ścieżką permanenta; bardziej
    // złożone warianty jawnie nie są oferowane ani przyjmowane.
    if (simpleSuspendCreature(card)) {
      try { castPermanent(state, pending.playerId, pending.objectId, { suspendCast: true }); }
      catch (error) { return reject(`illegal_suspend_cast:${error.message}`); }
    } else if (card.kind === 'spell') {
      const suspendCast = castSpellWithoutManaCost(state, pending.playerId, pending.objectId, cmd, {
        objectStamp: { freeSuspend: true }, eventStamp: { suspend: true },
      });
      if (suspendCast.reason) return reject(suspendCast.reason);
    } else return reject('unsupported_suspend_permanent');
    state.pendingSuspendCast = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }

  // Rebound (CR 702.88, Ojutai's Breath): jednorazowa decyzja na początku
  // następnego upkeepu — rzuć wygnany czar za darmo (ignorując timing, nawet
  // sorcery w turze przeciwnika) albo zostaw go w exile na stałe (karta traci
  // reboundReady — rebound nie powtarza się). To samo co resolve_suspend_cast,
  // ale dla karty z `reboundReady` (nie suspend).
  if (state.pendingReboundCast) {
    if (cmd.type !== 'resolve_rebound_cast') return reject('rebound_unresolved');
    if (cmd.playerId !== state.pendingReboundCast.playerId) return reject('rebound_not_your_decision');
    const pending = state.pendingReboundCast;
    const before = state.events.length;
    const card = state.objects.get(pending.objectId);
    if (!cmd.cast) {
      // Odmowa: karta zostaje w exile, traci gotowość (rebound jednorazowy).
      state.pendingReboundCast = null;
      if (card && card.zone === 'exile') {
        state.objects.set(pending.objectId, Object.freeze({ ...card, reboundReady: false }));
      }
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      state.events.push(event('rebound_declined', { playerId: pending.playerId, objectId: pending.objectId, cardId: pending.cardId }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    // Rzut: karta musi wciąż być w exile jako gotowa do rebound.
    if (!card || card.zone !== 'exile' || !card.reboundReady) {
      return reject('illegal_rebound_cast');
    }
    // Etap F/4: wspólna ścieżka rzutu bez kosztu many; timing sorcery
    // IGNOROWANY (CR 702.88a — rzut z exile w trakcie rozpatrywania
    // zdolności). Rzut z exile to nie rzut „z ręki" — rebound się nie
    // powtarza (reboundCast/reboundReady = false).
    const reboundCastResult = castSpellWithoutManaCost(state, pending.playerId, pending.objectId, cmd, {
      objectStamp: { reboundCast: false, reboundReady: false }, eventStamp: { rebound: true },
    });
    if (reboundCastResult.reason) return reject(reboundCastResult.reason);
    state.pendingReboundCast = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }

  // Epic Experiment: rzucaj wygnane instants/sorceries (MV<=X) bez kosztu
  // aż do zakończenia; reszta do grobu. done: zakończ.
  if (state.pendingEpicExperiment) {
    if (cmd.type !== 'resolve_epic_choice') return reject('epic_unresolved');
    if (cmd.playerId !== state.pendingEpicExperiment.playerId) return reject('epic_not_your_decision');
    const pending = state.pendingEpicExperiment;
    const before = state.events.length;
    if (cmd.done) {
      // Zakończ: niewygnane (nierzucone) karty do grobu.
      const rest = pending.exileIds.filter((id) => state.objects.get(id)?.zone === 'exile');
      for (const exileId of rest) {
        const graveId = `grave-${state.objectSequence++}`;
        const moved = moveObjectDirectly(state, exileId, 'graveyard', graveId);
        state.events.push(event('object_moved', { fromId: exileId, object: moved, fromZone: 'exile', toZone: 'graveyard' }));
      }
      state.pendingEpicExperiment = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      state.events.push(event('epic_experiment_resolved', { playerId: pending.playerId, count: pending.exileIds.length, restToGrave: rest.length, sourceCardId: pending.sourceCardId ?? null }));
      const resolvedEvents = state.events.slice(before);
      if (state.pendingSpell) {
        const spellPending = state.pendingSpell;
        state.pendingSpell = null;
        resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
      }
      return accepted(state, cmd, { ok: true, events: resolvedEvents });
    }
    // Rzuć wskazany wygnany czar (instant/sorcery) bez kosztu.
    // Cele (i tryb modalny) jadą w komendzie — bez nich czar z celem
    // fizzluje CR 608.2b (audyt PR #44). X nieopłacone = 0 (CR 107.3b).
    const cardId = cmd.cardId;
    const exileObj = state.objects.get(cardId);
    if (!exileObj || exileObj.zone !== 'exile' || !pending.exileIds.includes(cardId)) return reject('illegal_epic_choice');
    const isSpell = exileObj.kind === 'spell' && (exileObj.spell?.timing === 'instant' || exileObj.spell?.timing === 'sorcery');
    const mv = exileObj.manaCost ?? 0;
    if (!isSpell || mv > pending.maxMV) return reject('illegal_epic_choice');
    // Etap F/4: wspólna ścieżka rzutu bez kosztu many — cele, tryby (także
    // „up to N"), X = 0 (CR 107.3b), Fireball z dopłatą za dodatkowe cele
    // (CR 601.2f), koszty dodatkowe (CR 601.2h). Dawniej Fireball i tryby
    // „up to N" były tu odrzucane.
    const epicCastResult = castSpellWithoutManaCost(state, pending.playerId, cardId, cmd, {
      objectStamp: { freeDiscover: true, epicCast: true }, eventStamp: { discover: true, epic: true },
    });
    if (epicCastResult.reason) return reject(epicCastResult.reason);
    // Epic Experiment rzuca czary W TRAKCIE swojego rozstrzygania (decyzja
    // zostaje otwarta do `done`); rzucone czary czekają na stosie nad nim
    // i rozstrzygną się po jego dokończeniu.
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }

    if (state.pendingRedirectChoice) {
    if (cmd.type !== 'resolve_redirect_choice') return reject('redirect_unresolved');
    if (cmd.playerId !== state.pendingRedirectChoice.playerId) return reject('redirect_not_your_decision');
    const pending = state.pendingRedirectChoice;
    const spell = state.objects.get(pending.stackId);
    if (!spell || spell.zone !== 'stack') return reject('redirect_spell_missing');
    const legal = legalTargetCandidates(state, pending.spellControllerId, pending.spec)
      .filter((id) => id !== pending.currentTargetId);
    if (!legal.includes(cmd.targetId)) return reject('illegal_redirect_target');
    state.pendingRedirectChoice = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    state.events.push(event('redirect_choice_resolved', {
      playerId: cmd.playerId, stackId: pending.stackId,
      fromTarget: pending.currentTargetId, toTarget: cmd.targetId,
      cardId: spell.cardId ?? null,
    }));
    // Zmiana celu (CR 115.7d): nowy cel już zwalidowany. Wpisem stosu może być
    // CZAR (chosenTargets) albo ZDOLNOŚĆ — aktywowana i triggerowana trzymają
    // cele w swoim payloadzie, więc podmiana musi trafić tam (M110).
    let updated;
    if (spell.activatedEntry) {
      updated = Object.freeze({
        ...spell,
        activatedEntry: Object.freeze({ ...spell.activatedEntry, targets: [cmd.targetId] }),
      });
    } else if (spell.triggerEntry) {
      updated = Object.freeze({
        ...spell,
        triggerEntry: Object.freeze({ ...spell.triggerEntry, targets: [cmd.targetId] }),
      });
    } else {
      updated = Object.freeze({ ...spell, chosenTargets: [cmd.targetId] });
    }
    state.objects.set(pending.stackId, updated);
    return accepted(state, cmd, { ok: true, events: state.events.slice(state.events.length - 1) });
  }
  if (state.pendingBackups.length > 0) {
    const pending = state.pendingBackups[0];
    if (cmd.type !== 'resolve_backup') return reject('backup_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('backup_not_your_decision');
    const target = state.objects.get(cmd.targetId);
    if (!target || target.zone !== 'battlefield' || target.kind !== 'creature') {
      return reject('illegal_backup_target');
    }
    state.pendingBackups.shift();
    const before = state.events.length;
    // M359 (CR 603.3): decyzja NIE aplikuje — trigger z wybranym celem idzie
    // na STOS (okno odpowiedzi jak każdy trigger, T6); liczniki i grant
    // kładzie rozstrzygnięcie (znacznik backupApply w resolveTriggerEntry)
    // po re-walidacji celu (CR 608.2b). „Another creature” (CR 702.165a)
    // rozstrzyga się przy rozstrzyganiu (porównanie id celu ze źródłem).
    const liveBackup = state.objects.get(pending.sourceId);
    const backupSource = (liveBackup && liveBackup.zone === 'battlefield' ? liveBackup : null)
      ?? Object.freeze({
        id: pending.sourceId, controllerId: pending.playerId,
        cardId: pending.cardId ?? null,
      });
    queueTriggerToStack(state,
      { type: 'triggered', trigger: { event: 'enter_battlefield', backup: true }, effect: [] },
      backupSource, [target.id], [],
      {
        backupApply: Object.freeze({
          counters: pending.counters ?? 0,
          grantKeywords: Object.freeze([...(pending.grantKeywords ?? [])]),
        }),
      });
    const e = event('backup_resolved', {
      playerId: cmd.playerId, sourceId: pending.sourceId, sourceCardId: pending.cardId,
      targetId: target.id, targetCardId: target.cardId,
      counters: pending.counters, grantedKeywords: [],
      onStack: true, self: target.id === pending.sourceId, remaining: state.pendingBackups.length,
    });
    state.events.push(e);
    // Po decyzji: kolejka niepusta → priorytet do właściciela następnego
    // wpisu; pusta → powrót do posiadacza sprzed pierwszej decyzji (jak
    // pendingDevours/pendingEndures).
    if (state.pendingBackups.length > 0) {
      state.turn.priorityPlayerId = state.pendingBackups[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekujący clash (CR 701.30): każdy gracz z odsłoniętą kartą decyduje,
  // kładzie ją na wierzch albo spód — po kolei (caster, potem przeciwnik).
  // Po ostatniej decyzji dokańczamy wstrzymany czar (powrót do ręki przy
  // wygranej — pendingSpellReturnToHand).
  if (state.pendingClash) {
    const clash = state.pendingClash;
    if (cmd.type !== 'resolve_clash_choice') return reject('clash_unresolved');
    if (cmd.playerId !== clash.choices[0]) return reject('clash_not_your_decision');
    const objectId = clash.cards[cmd.playerId];
    if (!objectId) return reject('illegal_clash_choice');
    const before = state.events.length;
    if (cmd.putOnBottom) {
      const library = state.zones.library.filter((id) => id !== objectId);
      state.zones.library = [...library, objectId];
    }
    state.events.push(event('clash_choice_resolved', {
      playerId: cmd.playerId, putOnBottom: Boolean(cmd.putOnBottom), remaining: clash.choices.length - 1,
    }));
    clash.choices.shift();
    const resolvedEvents = state.events.slice(before);
    if (clash.choices.length > 0) {
      // Kolej na następnego wybierającego (pętla symulacji pyta posiadacza
      // priorytetu — musi nim być gracz, którego decyzja jest teraz oczekiwana).
      state.turn.priorityPlayerId = clash.choices[0];
      return accepted(state, cmd, { ok: true, events: resolvedEvents });
    }
    if (clash.choices.length === 0) {
      state.pendingClash = null;
      if (clash.won && clash.returnToHandOnWin) state.pendingSpellReturnToHand = true;
      // Bog Hoodlums (LRW): „If you win, put a +1/+1 counter on this creature"
      // — nagroda clashu kładzie licznik na ŹRÓDLE zdolności. Cel brał
      // uczestnictwo w clashu, więc sprawdzamy, czy wciąż jest na polu bitwy
      // (CR 608.2b/LKI: zniknięte źródło = brak celu); licznik przez wspólny
      // choke point (addCounter), jak każdy inny licznik w silniku. Przyrost
      // zdarzeń dokładamy do wyniku komendy (L130/L153) — inaczej skan
      // triggerów nie zobaczy licznika.
      if (clash.won && clash.counterOnWin && clash.counterTargetId) {
        const counterTarget = state.objects.get(clash.counterTargetId);
        if (counterTarget && counterTarget.zone === 'battlefield') {
          const beforeCounter = state.events.length;
          addCounter(state, clash.counterTargetId, clash.counterOnWin, 1);
          resolvedEvents.push(...state.events.slice(beforeCounter));
        }
      }
      if (clash.restorePriorityTo && state.players.some((p) => p.id === clash.restorePriorityTo)) {
        state.turn.priorityPlayerId = clash.restorePriorityTo;
      } else {
        state.turn.priorityPlayerId = state.turn.activePlayerId;
      }
      // Wstrzymany czar dokańcza się po decyzjach obu graczy.
      if (state.pendingSpell) {
        const pending = state.pendingSpell;
        state.pendingSpell = null;
        resolvedEvents.push(...resumeSuspendedSpell(state, pending));
      }
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekujący wybór celu pokoju lochu (M24): właściciel decyzji (gracz
  // venture) wybiera spośród LEGALNYCH celów (resolve_room_target); boty
  // odpowiadają deterministycznie. Jak inne decyzje — blokuje grę.
  // Auto-skip ślepych decyzji przed bramkami zwykłych pendingów (wspólna
  // prozedura z accepted()): pokój bez celu gaśnie jak czar bez legalnego
  // celu (CR 608.2b) i gra toczy się dalej.
  pruneDeadPendingDecisions(state);
  // M190/B (zgłoszenie właściciela): wybór ŚCIEŻKI w lochu (CR 309.4) —
  // „Leads to: Forge, Lost Well". Decyzja blokuje grę jak każda inna;
  // po wejściu do pokoju wykonuje się jego efekt (może otworzyć kolejną
  // decyzję — cel pokoju — więc priorytet oddajemy dopiero, gdy jej nie ma).
  // Batch 46 (Glint-Sleeve Artisan) — FABRICATE N (CR 702.123): kontroler
  // wybiera N liczników +1/+1 na stworze ALBO N tokenów Servo 1/1.
  if (state.pendingFabricate) {
    const pending = state.pendingFabricate;
    if (cmd.type !== 'resolve_fabricate') return reject('fabricate_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('fabricate_not_your_decision');
    if (cmd.mode !== 'counters' && cmd.mode !== 'tokens') return reject('illegal_fabricate_mode');
    const before = state.events.length;
    state.pendingFabricate = null;
    const host = state.objects.get(pending.sourceId);
    const hostAlive = Boolean(host && host.zone === 'battlefield');
    if (cmd.mode === 'counters' && hostAlive) {
      addCounter(state, pending.sourceId, '+1/+1', pending.amount);
    } else {
      // Wariant tokenów (także gdy stwór odszedł — liczniki nie mają na czym
      // usiąść, ale tokeny powstają: CR 702.123a).
      for (let i = 0; i < pending.amount; i += 1) {
        createBattlefieldToken(state, pending.playerId, {
          cardId: 'token_servo', name: 'Servo', kind: 'creature',
          power: 1, toughness: 1, colors: [],
          types: ['Artifact', 'Creature'], subtypes: ['Servo'],
        });
      }
    }
    state.events.push(event('fabricate_resolved', {
      playerId: pending.playerId, sourceId: pending.sourceId, cardId: pending.cardId,
      mode: cmd.mode === 'counters' && hostAlive ? 'counters' : 'tokens', amount: pending.amount,
    }));
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  if (state.pendingEscapeExile) {
    const pending = state.pendingEscapeExile;
    if (cmd.type !== 'resolve_escape_exile') return reject('escape_exile_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('escape_exile_not_your_decision');
    const before = state.events.length;
    try {
      const e = resolveEscapeExile(state, cmd.playerId, cmd.exileIds);
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    } catch (error) {
      return reject(`illegal_escape_exile:${error.message}`);
    }
  }
  // CR 702.66 (Delve, Batch 57/B4): domknięcie decyzji kosztu — gracz wybrał,
  // ile kart wygnać (0..limit); walidacja i płatność w resolveDelveExile.
  if (state.pendingDelveExile) {
    const pending = state.pendingDelveExile;
    if (cmd.type !== 'resolve_delve_exile') return reject('delve_exile_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('delve_exile_not_your_decision');
    const before = state.events.length;
    try {
      const e = resolveDelveExile(state, cmd.playerId, cmd.exileIds);
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    } catch (error) {
      return reject(`illegal_delve_exile:${error.message}`);
    }
  }
  if (state.pendingUndercityRoute) {
    const pending = state.pendingUndercityRoute;
    if (cmd.type !== 'resolve_undercity_route') return reject('undercity_route_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('undercity_route_not_your_decision');
    const chosen = pending.candidates.find((entry) => entry.room === cmd.room);
    if (!chosen) return reject('illegal_undercity_route');
    const before = state.events.length;
    state.pendingUndercityRoute = null;
    state.events.push(event('undercity_route_chosen', {
      playerId: pending.playerId, fromRoom: pending.fromRoom, fromRoomName: pending.fromRoomName,
      room: chosen.room, roomName: chosen.name,
    }));
    enterChosenUndercityRoom(state, pending.playerId, chosen.room);
    if (state.pendingRoomTargets.length > 0) {
      state.turn.priorityPlayerId = state.pendingRoomTargets[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  if (state.pendingRoomTargets.length > 0) {
    const pending = state.pendingRoomTargets[0];
    if (cmd.type !== 'resolve_room_target') return reject('room_target_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('room_target_not_your_decision');
    // Legalność dynamiczna w chwili wyboru (cel mógł zniknąć) — ta sama
    // lista, którą wyliczają legalCommands, więc oferta i walidacja są spójne.
    if (!legalRoomTargetCandidates(state, pending).includes(cmd.targetId)) return reject('illegal_room_target');
    const before = state.events.length;
    try {
      applyRoomTargetChoice(state, pending, cmd.targetId);
    } catch (error) {
      return reject(`illegal_room_target:${error.message}`);
    }
    state.pendingRoomTargets.shift();
    const events = state.events.slice(before);
    if (state.pendingRiotChoice) return accepted(state, cmd, { ok: true, events });
    if (state.pendingRoomTargets.length > 0) {
      state.turn.priorityPlayerId = state.pendingRoomTargets[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events });
  }
  // Oczekująca decyzja poświęcenia „of their choice\" (Grave Exchange): cel
  // (gracz) wybiera stwora do poświęcenia — blokuje wszystko poza
  // Oczekująca decyzja szukania w bibliotece (Temat 6): resolve_search_choice
  // { found: objectId | null } — wybór karty albo rezygnacja (fail to find).
  if (state.pendingSearchChoice) {
    if (cmd.type !== 'resolve_search_choice') return reject('search_choice_unresolved');
    if (cmd.playerId !== state.pendingSearchChoice.playerId) return reject('search_choice_not_your_decision');
    const pending = state.pendingSearchChoice;
    const matches = (object) => librarySearchMatches(object, pending.qualifier ?? {}, pending.playerId);
    const before = state.events.length;
    let foundCardId = null;
    // M177/C (Final Parting): szukanie bez kryterium jakości jest OBOWIĄZKOWE
    // (CR 701.23b — fail to find tylko przy ograniczonym kryterium).
    if (cmd.found == null && pending.mandatory
      && state.zones.library.some((id) => matches(state.objects.get(id)))) {
      return reject('search_mandatory');
    }
    if (cmd.found != null) {
      const chosen = state.objects.get(cmd.found);
      if (!chosen || !matches(chosen)) return reject('illegal_search_choice');
      foundCardId = chosen.cardId;
      const chosenDest = cmd.destination ?? pending.destination;
      if (!searchDestinations(pending).includes(chosenDest)) return reject('illegal_search_destination');
      // M177/C (Final Parting): destination 'graveyard' — druga karta idzie
      // do grobu (chain po karcie do ręki).
      const destZone = chosenDest === 'battlefield' ? 'battlefield' : chosenDest === 'graveyard' ? 'graveyard' : 'hand';
      const newId = `${destZone === 'battlefield' ? 'permanent' : destZone === 'graveyard' ? 'grave' : 'hand'}-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, cmd.found, destZone, newId);
      // E9/F4 (wyzwanie wyłapywacza błędów II, CR 302.6): stwór postawiony
      // z biblioteki podlega chorobie przywołania — jak w każdej innej
      // ścieżce wejścia (F1/reanimate/throne/pyxis). Dziś idą tędy tylko
      // lądy (katalog), ale ścieżka jest generyczna.
      // Batch 58/B7 (Gond Gate): statyk kontrolera „Gates you control enter
      // untapped" znosi tapnięcie także przy wejściu z biblioteki (CR 614.1d).
      // O-1 (audyt PR #134, klasa L101): decyzja idzie przez wspólny
      // `entersTappedNow`. Ta ścieżka łączy dwa źródła flagi (wybór `pending`
      // i druk karty) i NIE rozstrzyga warunków „enters tapped unless …”
      // (CR 614.1c — te zostawia `playLand`), więc do helpera idą cechy
      // znormalizowane; wynik jest dokładnie dotychczasowy.
      const entersTapped = destZone === 'battlefield' && entersTappedNow(state, {
        ...moved,
        entersTapped: Boolean(pending.entersTapped || moved.entersTapped),
        entersTappedCondition: null,
        faceDown: false,
      }, { enteringId: newId });
      const placed = destZone === 'battlefield'
        ? Object.freeze({
            ...moved,
            tapped: entersTapped,
            summoningSickness: moved.kind === 'creature' || (moved.types ?? []).includes('Creature'),
          })
        : moved;
      if (placed !== moved) state.objects.set(newId, placed);
      if (pending.revealFound !== false) {
        state.events.push(event('card_revealed', { playerId: pending.playerId, objectId: newId, cardId: placed.cardId, searched: true }));
      }
      state.events.push(event('object_moved', {
        fromId: cmd.found, object: placed, fromZone: 'library', toZone: destZone, searched: true,
      }));
      if (destZone === 'battlefield') {
        state.events.push(event('permanent_entered_battlefield', {
          fromId: cmd.found, objectId: newId, object: placed, cardId: placed.cardId,
          controllerId: pending.playerId, searched: true, entersTapped: placed.tapped,
        }));
      }
    }
    // Jeden search może mieć dwie decyzje (Final Parting). CR 701.23 i
    // 701.24: tasujemy tylko po ostatnim wyborze, nie pomiędzy nimi. Jeśli
    // więcej kart nie ma, zamykamy search teraz (także 0/1 kart w bibliotece).
    const deferShuffle = Boolean(pending.singleSearchChain && pending.chain?.remaining > 0
      && foundCardId != null && state.zones.library.some((id) => matches(state.objects.get(id))));
    if (!deferShuffle) {
      const ownLibrary = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === pending.playerId);
      const shuffled = shuffle(ownLibrary, state.seed + state.objectSequence);
      let cursor = 0;
      state.zones.library = state.zones.library.map((id) => {
        if (state.objects.get(id)?.controllerId !== pending.playerId) return id;
        return shuffled[cursor++];
      });
    }
    state.pendingSearchChoice = null;
    const hiddenFound = pending.revealFound === false && pending.destination === 'hand';
    state.events.push(event('search_choice_resolved', {
      playerId: pending.playerId, found: cmd.found != null, sourceCardId: pending.sourceCardId,
      foundCardId, hiddenFound, shuffled: !deferShuffle,
    }));
    if (!deferShuffle) state.events.push(event('library_searched', {
      playerId: pending.playerId, foundCardId,
      destination: pending.destination, shuffled: true, qualifier: pending.qualifier,
    }));
    const resolvedEvents = state.events.slice(before);
    // Decyzja pośrednia aktywacji (cycling/channel — Greater Tanuki): po
    // wyborze emitujemy ability_activated z flagą mechaniki.
    if (pending.emitter?.kind === 'cycling' || pending.emitter?.kind === 'channel') {
      state.events.push(event('ability_activated', {
        playerId: pending.playerId, objectId: pending.emitter.objectId,
        abilityIndex: pending.emitter.abilityIndex, cardId: pending.emitter.cardId,
        ...(pending.emitter.kind === 'cycling' ? { cycling: true } : { channel: true }),
      }));
      resolvedEvents.push(state.events[state.events.length - 1]);
    }
    // „Up to N" (Springbloom Druid — chain): po UDANYM znalezieniu gracz może
    // wziąć kolejną kartę — kolejkujemy następną decyzję przed domknięciem
    // (rezygnacja z którejkolwiek decyzji kończy łańcuch; CR 701.23b).
    if (pending.chain && pending.chain.remaining > 0 && foundCardId != null
      && (!pending.singleSearchChain || deferShuffle)) {
      const queued = queueSearchChoice(state, { controllerId: pending.playerId, cardId: pending.sourceCardId }, {
        qualifier: pending.chain.qualifier ?? pending.qualifier,
        destination: pending.chain.destination ?? pending.destination,
        entersTapped: Boolean(pending.chain.entersTapped),
        mandatory: Boolean(pending.chain.mandatory),
        revealFound: pending.revealFound, singleSearchChain: pending.singleSearchChain,
        chain: pending.chain.remaining > 1 ? { ...pending.chain, remaining: pending.chain.remaining - 1 } : null,
        // Batch 58/B6: linka refleksyjna jedzie z łańcuchem decyzji — emisja
        // dopiero po OSTATNIM przeszukaniu (jedno zdarzenie na efekt).
        reflexiveEvent: pending.reflexiveEvent ?? null,
        reflexiveAbility: pending.reflexiveAbility ?? null,
      });
      if (queued) {
        if (pending.singleSearchChain) state.pendingSearchChoice.restorePriorityTo = pending.restorePriorityTo;
        // Nowa decyzja przejęła priorytet (queueSearchChoice) — nie
        // przywracamy starego posiadacza w tym przebiegu.
        return accepted(state, cmd, { ok: true, events: resolvedEvents });
      }
      // Brak kandydatów — queueSearchChoice samo przetasowało; spadamy niżej.
    }
    // Czar na stosie (Caravan Vigil itd.) dokańcza efekty po decyzji.
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    // Batch 58/B6 (Prishe's Wanderings; ruling FIN 2025-06-06): refleks
    // „when you search your library this way" — zdarzenie emitowane PO
    // domknięciu czaru (spell jest już w grobie, więc trigger kolejkuje się na
    // stosie w `processTriggers` na końcu komendy i NIE rozstrzygnie się przed
    // czarem) i TAKŻE przy fail to find (przeszukanie już się odbyło).
    const reflexive = emitReflexiveSearch(state, pending, { found: foundCardId != null });
    if (reflexive) resolvedEvents.push(reflexive);
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja „zapłać albo poświęć" (Rupture Spire, Temat 7).
  if (state.pendingPayOrSacrifice && !manaGeneratingCommandFor(state, cmd, state.pendingPayOrSacrifice.playerId)) {
    // M200/E: komendy produkujące manę (tap lądu / zdolność many) przechodzą
    // do normalnego rozstrzygnięcia — kreator many tapuje źródła PRZED
    // komendą płatności (patrz manaGeneratingCommandFor).
    if (cmd.type !== 'resolve_pay_or_sacrifice') return reject('pay_or_sacrifice_unresolved');
    if (cmd.playerId !== state.pendingPayOrSacrifice.playerId) return reject('pay_or_sacrifice_not_your_decision');
    const pending = state.pendingPayOrSacrifice;
    const source = state.objects.get(pending.sourceId);
    const pips = (pending.colors ?? []).map(color => [color]);
    if (cmd.pay && source?.zone === 'battlefield'
      && ((pending.amount ?? 0) > producibleMana(state, pending.playerId, null, {}, pips)
        || (pips.length && !canPayColoredCost(state, pending.playerId, pips)))) return reject('pay_or_sacrifice_insufficient_mana');
    const before = state.events.length;
    state.pendingPayOrSacrifice = null;
    if (cmd.pay && source && source.zone === 'battlefield') {
      // M259/B7: pipy kolorowe kosztu (echo {2}{B}) — pay_mana rozlicza je
      // przez spendMana (auto-tap źródła kolorowego).
      applyEffect(state, { type: 'pay_mana', amount: pending.amount, colors: pending.colors ?? [] }, source, []);
      state.events.push(event('pay_or_sacrifice_resolved', {
        // M184/Z5 (LKI, klasa spell_countered): nazwa po cardId — przy
        // poświęceniu obiekt zmienia id (grób) i nameOfObject widzi „?".
        playerId: pending.playerId, sourceId: pending.sourceId, cardId: source?.cardId ?? null,
        paid: true, amount: pending.amount,
      }));
    } else {
      if (source && source.zone === 'battlefield') {
        applyEffect(state, { type: 'sacrifice_permanent' }, source, []);
      }
      state.events.push(event('pay_or_sacrifice_resolved', {
        playerId: pending.playerId, sourceId: pending.sourceId, cardId: source?.cardId ?? null, paid: false,
      }));
    }
    const resolvedEvents = state.events.slice(before);
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja opcjonalnej płatności triggera (Panic Spellbomb,
  // Zoraline — Temat 8): „you may pay ... When you do, ...".
  // Batch 44 (Frightful Delusion): decyzja „zapłać {N} albo czar skontrowany"
  // należy do KONTROLERA celowanego czaru; jawny discardCount włącza odrzut
  // („That player discards a card" — niezależnie od wyniku). Czar-źródło
  // dokańcza rozstrzyganie (finishPendingSpell przez discard purpose 'effect'
  // albo wprost przy pustej ręce).
  if (state.pendingCounterPay && !manaGeneratingCommandFor(state, cmd, state.pendingCounterPay.playerId)) {
    // M200/E: jak przy pay_or_sacrifice — kreator many tapuje źródła wcześniej.
    if (cmd.type !== 'resolve_counter_pay_choice') return reject('counter_pay_unresolved');
    if (cmd.playerId !== state.pendingCounterPay.playerId) return reject('counter_pay_not_your_decision');
    const pending = state.pendingCounterPay;
    const before = state.events.length;
    if (cmd.pay && (pending.amount ?? 0) > producibleMana(state, pending.playerId, null, {}, [])) return reject('counter_pay_insufficient_mana');
    state.pendingCounterPay = null;
    const target = state.objects.get(pending.targetId);
    const targetOnStack = target && target.zone === 'stack';
    if (cmd.pay) {
      if ((pending.amount ?? 0) > 0) spendMana(state, pending.playerId, pending.amount, []);
    } else if (targetOnStack) {
      // M271 (błąd #15): piąta kopia kontry — przez WSPÓLNY helper, żeby
      // respektowała `exileInsteadOfGraveyard` (Halo Forager, CR 118.9).
      counterStackObject(state, pending.targetId, {
        counteredBy: pending.sourceId, counteredByCardId: pending.sourceCardId,
      });
    }
    state.events.push(event('counter_pay_resolved', {
      playerId: pending.playerId, paid: Boolean(cmd.pay), targetId: pending.targetId,
      cardId: target?.cardId ?? null, sourceCardId: pending.sourceCardId ?? null,
    }));
    // „That player discards a card" — wybór odrzucanej karty należy do
    // odrzucającego (CR 701.9b); przy pustej ręce nic się nie dzieje.
    const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === pending.playerId);
    // Znalezisko A: wymuszony discard całości bez decyzji (kontynuacja jak w gałęzi else).
    const autoDiscard = (pending.discardCount ?? 0) > 0 && handIds.length > 0
      && shouldAutoDiscard({ count: pending.discardCount, candidateIds: handIds });
    if ((pending.discardCount ?? 0) > 0 && handIds.length > 0 && !autoDiscard) {
      state.pendingDiscardChoice = {
        playerId: pending.playerId, count: pending.discardCount, handIds, purpose: 'effect',
        sourceCardId: pending.sourceCardId ?? null,
        restorePriorityTo: pending.restorePriorityTo,
      };
      state.events.push(event('discard_choice_required', {
        playerId: pending.playerId, count: pending.discardCount, cardIds: [...handIds], purpose: 'effect',
        sourceCardId: pending.sourceCardId ?? null,
      }));
    } else {
      if (autoDiscard) {
        discardCardsForced(state, {
          playerId: pending.playerId, cardIds: [...handIds], purpose: 'effect',
          sourceCardId: pending.sourceCardId ?? null, restorePriorityTo: pending.restorePriorityTo,
        });
      }
      if (state.pendingSpell) {
        const spellPending = state.pendingSpell;
        state.pendingSpell = null;
        // M187/Z1: finishPendingSpell SAM dopisuje swoje zdarzenia do
        // state.events i dodatkowo je ZWRACA (kontrakt „zwróć własny
        // wycinek"). Dodatkowy push wstawiał je do stanu DRUGI raz, a że ta
        // gałąź kończy się `state.events.slice(before)`, log pokazywał
        // „… zostaje rozstrzygnięty" dwa razy. Wywołanie wystarczy.
        resumeSuspendedSpell(state, spellPending);
      }
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // M258/F3 — WARD (CR 702.21): decyzja blokująca „dopłać {N} albo czar/
  // zdolność celująca w permanent z ward zostaje skontrowana" (wzorzec
  // counter_spell_unless_pays z Batcha 44 — jedna klasa decyzji płatności).
  if (state.pendingWardPay && !manaGeneratingCommandFor(state, cmd, state.pendingWardPay.playerId)) {
    // M200/E: jak przy pay_or_sacrifice — kreator many tapuje źródła wcześniej.
    if (cmd.type !== 'resolve_ward_pay_choice') return reject('ward_pay_unresolved');
    if (cmd.playerId !== state.pendingWardPay.playerId) return reject('ward_pay_not_your_decision');
    const pending = state.pendingWardPay;
    // Odrzucona płatność musi zostawić oczekującą decyzję i cały stan nietknięte.
    if (cmd.pay && (pending.amount ?? 0) > producibleMana(state, pending.playerId, null, {}, [])) return reject('ward_pay_insufficient_mana');
    const before = state.events.length;
    const targeting = state.objects.get(pending.targetingStackId);
    const targetingOnStack = Boolean(targeting && targeting.zone === 'stack');
    // A109 / CR 704.4: okno rozstrzygania Ward obejmuje także automatyczną
    // zapłatę (spendMana może poświęcić Treasure i osierocić aurę) oraz kontrę
    // przy odmowie. pendingWardPay musi zostać do końca tych efektów, inaczej
    // choke point odłączania aur otworzyłby SBA w środku płatności. Zamykamy
    // dopiero po zdarzeniu ward_pay_resolved, przed accepted() (checkpoint SBA).
    if (cmd.pay) {
      if ((pending.amount ?? 0) > 0) spendMana(state, pending.playerId, pending.amount, []);
    } else if (targetingOnStack) {
      counterStackObject(state, pending.targetingStackId, {
        counteredBy: pending.wardSourceId ?? null,
        counteredByCardId: pending.wardCardId ?? null,
        byWard: true,
      });
    }
    state.events.push(event('ward_pay_resolved', {
      playerId: pending.playerId, paid: Boolean(cmd.pay), amount: pending.amount ?? null,
      targetingStackId: pending.targetingStackId, cardId: targeting?.cardId ?? null,
      wardSourceId: pending.wardSourceId ?? null,
    }));
    state.pendingWardPay = null;
    // A100: zdolności wyzwolone w trakcie płatności wracają na stos dopiero
    // po zamknięciu Ward (CR 603.3/605.4a), przed checkpointem SBA w accepted.
    const wardDeferredTriggerIds = (pending.deferredTriggers ?? []).map((entry) => entry.id);
    flushDeferredResolutionTriggers(state, pending.deferredTriggers ?? []);
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) }, false, wardDeferredTriggerIds);
  }
  if (state.pendingOptionalPay && !manaGeneratingCommandFor(state, cmd, state.pendingOptionalPay.playerId)) {
    // M200/E: jak przy pay_or_sacrifice — kreator many tapuje źródła wcześniej.
    if (cmd.type !== 'resolve_optional_pay_choice') return reject('optional_pay_unresolved');
    if (cmd.playerId !== state.pendingOptionalPay.playerId) return reject('optional_pay_not_your_decision');
    const pending = state.pendingOptionalPay;
    // A101: zwykłe triggery ogłoszone od otwarcia tej płatności (np. śmierć
    // Sciona jako koszt many) należą do checkpointu po jej zamknięciu.
    // Bierzemy identyfikatory ze zdarzeń okna, nie z całego stosu.
    const requiredIndex = state.events.findLastIndex(e => e.type === 'optional_pay_required'
      && e.sourceId === pending.sourceId && e.playerId === pending.playerId);
    const resolutionTriggerIds = requiredIndex < 0 ? [] : state.events.slice(requiredIndex + 1)
      .filter(e => e.type === 'ability_triggered' && e.stackEntryId)
      .map(e => e.stackEntryId);
    // Audyt PR #165 (A-2): płatność energią jest atomowa (CR 601.2h). Brak
    // pokrycia odrzucamy PRZED mutacją — decyzja zostaje u gracza, a ścieżka
    // nie rzuca wyjątkiem (ruling PIP: nie można zapłacić więcej, niż się ma).
    const energyDue = pending.ability?.trigger?.payEnergy ?? 0;
    const energyHeld = state.players.find((player) => player.id === pending.playerId)?.energy ?? 0;
    if (cmd.pay && energyDue > energyHeld) return reject('energy_insufficient');
    // Waliduj cały koszt przed mutacją (również kolor, życie i znacznik):
    // spreparowana lub przestarzała komenda nie może utracić decyzji ani
    // zapłacić tylko części kosztu. Ręczna mana musi już być wyprodukowana.
    if (cmd.pay) {
      const trigger = pending.ability?.trigger ?? {};
      const pips = (trigger.payColors ?? []).map(color => [color]);
      const payer = state.players.find(player => player.id === pending.playerId);
      const costCounter = trigger.payCounter;
      const counterSource = state.objects.get(pending.sourceId);
      if ((trigger.payMana ?? 0) > producibleMana(state, pending.playerId, null, {}, pips)
        || (pips.length && !canPayColoredCost(state, pending.playerId, pips))) return reject('optional_pay_insufficient_mana');
      if ((trigger.payLife ?? 0) > (payer?.life ?? 0)) return reject('optional_pay_insufficient_life');
      if (costCounter && (!counterSource || counterSource.zone !== 'battlefield'
        || !hasCounter(counterSource, costCounter.counter, costCounter.amount ?? 1))) return reject('optional_pay_insufficient_counter');
    }
    const before = state.events.length;
    if (cmd.pay) {
      const payColors = (pending.ability?.trigger?.payColors ?? []).map((color) => [color]);
      const payMana = pending.ability?.trigger?.payMana ?? 0;
      const payLife = pending.ability?.trigger?.payLife ?? 0;
      // Batch 67 (Sentry Bot, CR 122.1): opcjonalna płatność ENERGII
      // („you may pay {E}{E}{E}") — liczniki schodzą z gracza, nie z permanentu.
      const payEnergy = pending.ability?.trigger?.payEnergy ?? 0;
      // Płatność wykonujemy RAZ (tutaj). Potomną zdolność refleksyjną oraz
      // efekty bez pay_mana/pay_life buduje wspólny helper playerView/execute.
      const abilityToFire = optionalPayFollowupAbility(pending);
      if (payMana > 0) spendMana(state, pending.playerId, payMana, payColors);
      if (payLife > 0) changeLife(state, pending.playerId, -payLife);
      if (payEnergy > 0) payEnergyCounters(state, pending.playerId, payEnergy);
      // „You may remove a [X] counter from it. When you do, ..." (Kappa
      // Tech-Wrecker): koszt = znacznik z ŻYWEGO źródła (resolveDeferredChoice
      // otworzył decyzję tylko, gdy źródło nadal jest na polu bitwy i go ma).
      const payCounter = pending.ability?.trigger?.payCounter ?? null;
      if (payCounter) removeCounter(state, pending.sourceId, payCounter.counter, payCounter.amount ?? 1);
      // Etap F (CR 603.5/603.10): decyzja zapada przy ROZSTRZYGANIU triggera —
      // źródło mogło już zmienić strefę; wtedy efekty czytają stub LKI.
      const source = state.objects.get(pending.sourceId) ?? pending.source ?? null;
      if (source) {
        if (pending.requiresTargetDecision) {
          // Zoraline (Temat 2): PO zapłacie kontroler wybiera CEL reanimacji
          // (resolve_trigger_target) — „When you do, return target ...".
          const candidates = legalTriggerTargetCandidates(state, {
            sourceId: pending.sourceId,
            sourceLki: pending.source ?? null,
            ability: abilityToFire,
            extra: pending.extra ?? {},
          });
          if (candidates.length > 0) {
            state.pendingTriggerTargets.push({
              playerId: pending.playerId,
              sourceId: pending.sourceId,
              cardId: source.cardId,
              // Audyt PR #162/F-12: źródło rodzica mogło opuścić pole przed
              // jego rozstrzygnięciem. Potomny refleks zachowuje LKI aż do
              // wyboru celu i kolejki własnego wpisu stosu.
              sourceLki: pending.source ?? source,
              ability: Object.freeze({ ...abilityToFire }),
              candidates: [...candidates],
              allowNone: false,
              fixedTargetIds: [],
              extra: Object.freeze({ ...(pending.extra ?? {}) }),
              restorePriorityTo: pending.restorePriorityTo,
            });
            const required = event('trigger_target_required', {
              playerId: pending.playerId, sourceId: pending.sourceId,
              cardId: source.cardId, candidateIds: [...candidates], allowNone: false,
            });
            state.events.push(required);
          } else {
            // Brak legalnego celu — „When you do" nic nie robi (CR 608.2b).
            state.events.push(event('trigger_target_resolved', {
              playerId: pending.playerId, sourceId: pending.sourceId,
              cardId: source.cardId, targetId: null, noEffect: true,
            }));
          }
        } else {
          // Etap F (CR 603.5): „If you do, [efekt]" — efekt jest częścią
          // TEGO rozstrzygnięcia (zdolność już była na stosie i przeciwnik
          // miał okno odpowiedzi przed płatnością).
          applyDeferredTriggerEffects(state, pending, abilityToFire);
        }
      }
      state.events.push(event('optional_pay_resolved', { playerId: pending.playerId, paid: true }));
    } else {
      state.events.push(event('optional_pay_resolved', { playerId: pending.playerId, paid: false }));
    }
    // A98: okno rozstrzygania obejmuje także automatyczną zapłatę i efekt
    // po niej; dopiero po optional_pay_resolved zamykamy decyzję i ogłaszamy
    // odroczone wpisy stosu, przed checkpointem SBA w accepted.
    state.pendingOptionalPay = null;
    // Ward z celów ogłoszonych po płatności czeka do końca zwykłej partii.
    state.pendingWardAnnouncements = [];
    flushDeferredResolutionTriggers(state, pending.deferredTriggers ?? []);
    // A104/A105: cele wyzwalaczy z okna płatności ogłaszamy dopiero teraz.
    // decision zachowuje LKI/kandydatów z chwili wyzwolenia; legalność celu
    // jest przeliczana przy wyborze (resolve_trigger_target).
    for (const decision of pending.deferredTargets ?? []) {
      state.pendingTriggerTargets.push(decision);
      state.events.push(event('trigger_target_required', {
        playerId: decision.playerId, sourceId: decision.sourceId, cardId: decision.cardId,
        candidateIds: [...decision.candidates], allowNone: decision.allowNone,
      }));
    }
    const resolvedEvents = state.events.slice(before);
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents }, false, resolutionTriggerIds);
  }
  // Oczekująca decyzja „you may" triggera bez celu (Angel's Feather):
  // tak/nie — jak opcjonalna płatność, ale bez kosztu.
  // M69 (Exploit, Silumgar Butcher — CR 702.110): „When this creature enters,
  // you may sacrifice a creature. When this creature exploits a creature, ..."
  // Opcjonalna decyzja kontrolera: poświęć DOWOLNEGO stwora (M361/B1: także
  // źródło — VOW Release Notes) albo skip. Po poświęceniu emitujemy exploited
  // (odpala trigger „exploits" na źródle; flaga selfSacrifice niesie
  // samopoświęcenie dla odpału LKI w triggers.js).
  if (exploitDecisionPendingFor(state, cmd.playerId)) {
    const pending = state.pendingExploits[0];
    if (cmd.type !== 'resolve_exploit_choice') return reject('exploit_unresolved');
    const before = state.events.length;
    if (cmd.skip === true) {
      state.pendingExploits.shift();
      state.events.push(event('exploit_choice_resolved', { playerId: pending.playerId, sourceId: pending.sourceId, skipped: true }));
      if (state.pendingExploits.length > 0) state.turn.priorityPlayerId = state.pendingExploits[0].playerId;
      else if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) state.turn.priorityPlayerId = pending.restorePriorityTo;
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    if (!pending.candidateIds.includes(cmd.targetId)) return reject('illegal_exploit_target');
    const target = state.objects.get(cmd.targetId);
    if (!target || target.zone !== 'battlefield' || target.kind !== 'creature' || target.controllerId !== pending.playerId) return reject('illegal_exploit_target');
    state.pendingExploits.shift();
    // M269 (błąd #5): poświęcenie przez exploit to też śmierć — strefę
    // wyznacza wspólny `deathZoneFor`.
    // M272 (błąd #20): `toZone` jest CZĘŚCIĄ faktu — triggery śmierci
    // (triggers.js: `if (ev.toZone === 'exile') return`) po nim rozpoznają,
    // że permanent został wygnany przez licznik finality i „dies" się NIE
    // wydarzyło (CR 122.1h). Bez tego pola exploit odpalał zdolności śmierci
    // mimo wygnania. Prefiks id też musi zgadzać się ze strefą.
    const exploitZone = deathZoneFor(state, target);
    const moved = moveObjectDirectly(state, cmd.targetId, exploitZone, `${exploitZone === 'exile' ? 'exile' : 'grave'}-${state.objectSequence++}`);
    state.events.push(event('permanent_sacrificed', {
      fromId: cmd.targetId, objectId: moved.id, playerId: pending.playerId, object: moved, cardId: moved.cardId,
      exploit: true, toZone: exploitZone,
    }));
    // P4 (audyt PR106 — Żywy Tester, 2026-09-08): nazwa ofiary jedzie
    // z cardId ZDARZENIA (jak permanent_sacrificed powyżej), bo obiekt
    // (zwłaszcza token) może już nie istnieć — log pokazywał „Exploit: ?".
    state.events.push(event('exploited', { exploiterId: pending.sourceId, exploitedId: moved.id, cardId: moved.cardId, selfSacrifice: cmd.targetId === pending.sourceId }));
    state.events.push(event('exploit_choice_resolved', { playerId: pending.playerId, sourceId: pending.sourceId, exploitedId: moved.id }));
    if (state.pendingExploits.length > 0) state.turn.priorityPlayerId = state.pendingExploits[0].playerId;
    else if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) state.turn.priorityPlayerId = pending.restorePriorityTo;
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }

  // M69 (Dreams of Steel and Oil, BRO): „Target opponent reveals their hand.
  // You choose an artifact or creature card from it, then choose an artifact or
  // creature card from their graveyard. Exile the chosen cards." — dwie
  // sekwencyjne decyzje (ręka → grób); czar czeka na stosie (pendingSpell).
  if (state.pendingRevealExile) {
    const pending = state.pendingRevealExile;
    if (cmd.type !== 'resolve_reveal_exile_hand' && cmd.type !== 'resolve_reveal_exile_grave') return reject('reveal_exile_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('reveal_exile_not_your_decision');
    const before = state.events.length;
    if (cmd.type === 'resolve_reveal_exile_hand') {
      const cardId = cmd.cardId ?? null;
      // Wybór OBOWIĄZKOWY: null tylko, gdy w ręce nie ma żadnego kandydata
      // (etap pomijany — karta musiała zniknąć między kolejką a decyzją).
      if (cardId != null && !pending.handIds.includes(cardId)) return reject('illegal_reveal_exile_hand');
      if (cardId == null && pending.handIds.length > 0) return reject('illegal_reveal_exile_hand');
      pending.chosenHand = cardId;
      pending.stage = 'grave';
      // M73d (C2): event niesie cardId KARTY (nie id obiektu) — inaczej log
      // pokazywał „wskazuje ? z ręki przeciwnika" (audyt żywym testerem).
      state.events.push(event('reveal_exile_hand_chosen', { playerId: pending.playerId, opponentId: pending.opponentId, cardId: cardId != null ? (state.objects.get(cardId)?.cardId ?? cardId) : null }));
      if (pending.graveIds.length > 0) {
        state.turn.priorityPlayerId = pending.playerId;
        state.events.push(event('reveal_exile_grave_required', { playerId: pending.playerId, opponentId: pending.opponentId, graveCardIds: [...pending.graveIds], cardId: pending.cardId ?? null }));
        return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
      }
    } else {
      const cardId = cmd.cardId ?? null;
      if (cardId != null && !pending.graveIds.includes(cardId)) return reject('illegal_reveal_exile_grave');
      if (cardId == null && pending.graveIds.length > 0) return reject('illegal_reveal_exile_grave');
      pending.chosenGrave = cardId;
      pending.stage = 'done';
      state.events.push(event('reveal_exile_grave_chosen', { playerId: pending.playerId, opponentId: pending.opponentId, cardId: cardId != null ? (state.objects.get(cardId)?.cardId ?? cardId) : null }));
    }
    // Obie decyzje podjęte — wygnaj wybrane (lub te, które wciąż istnieją).
    state.pendingRevealExile = null;
    for (const cardId of [pending.chosenHand, pending.chosenGrave]) {
      if (cardId == null) continue;
      const object = state.objects.get(cardId);
      if (!object) continue;
      const zone = object.zone;
      if (zone !== 'hand' && zone !== 'graveyard') continue;
      const exileId = `exile-${state.objectSequence++}`;
      // M262: badge źródła — karta, której efekt wygania (M201/F: pending.cardId).
      const moved = moveObjectDirectly(state, cardId, 'exile', exileId, { exiledBy: pending.cardId ?? 'effect' });
      state.events.push(event('object_exiled', { fromId: cardId, objectId: exileId, object: moved, cardId: moved.cardId, playerId: pending.playerId }));
    }
    state.events.push(event('reveal_exile_resolved', { playerId: pending.playerId, opponentId: pending.opponentId, cardId: pending.cardId ?? null }));
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      // M187/Z1 (jak wyżej): bez dodatkowego push — funkcja już dopisała
      // zdarzenia do stanu, a zwrot służy call-site'om z LOKALNĄ tablicą.
      resumeSuspendedSpell(state, spellPending);
    }
    if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) state.turn.priorityPlayerId = pending.restorePriorityTo;
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }

  if (state.pendingOptionalTrigger) {
    // F1: „Dalej (Pass)" = odmowa (uwaga właściciela 2026-09-23c). Stary
    // kształt `resolve_optional_trigger_choice {fire: false}` zostaje przyjęty
    // dla zgodności replayów i starszych testów.
    if (cmd.type !== 'resolve_optional_trigger_choice' && cmd.type !== 'pass_priority') {
      return reject('optional_trigger_unresolved');
    }
    if (cmd.playerId !== state.pendingOptionalTrigger.playerId) return reject('optional_trigger_not_your_decision');
    const pending = state.pendingOptionalTrigger;
    const before = state.events.length;
    // Pass rozstrzygający decyzję NIE jest passem rundy priorytetu (nie liczy
    // się do domknięcia kroku) — licznik wraca do zera, jak przy każdej
    // rozstrzygniętej decyzji (por. reset przy komendach innych niż pass).
    if (cmd.type === 'pass_priority') state.turn.passes = 0;
    state.pendingOptionalTrigger = null;
    if (cmd.fire) {
      const source = state.objects.get(pending.sourceId);
      if (pending.resolveEffect) {
        if (source) applyEffect(state, pending.resolveEffect, source, []);
      } else if (pending.resolveAbility) {
        // Etap F (CR 603.5): „you may" wybrane przy rozstrzyganiu — efekty
        // tej samej zdolności, od razu (była już na stosie).
        applyDeferredTriggerEffects(state, pending, pending.ability);
      }
    } else if (pending.resolveAbility) {
      // M106/Z2: gracz widzi, że zdolność rozstrzygnęła się bez skutku.
      state.events.push(event('trigger_resolved', {
        objectId: pending.stackEntryId ?? null, sourceId: pending.sourceId,
        cardId: pending.cardId ?? null, noEffect: true, reason: 'declined',
      }));
    }
    state.events.push(event('optional_trigger_resolved', {
      playerId: pending.playerId, fired: Boolean(cmd.fire),
      sourceId: pending.sourceId ?? null,
      sourceCardId: pending.sourceId ? (state.objects.get(pending.sourceId)?.cardId ?? null) : null,
    }));
    const resolvedEvents = state.events.slice(before);
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // „You may have this enter as a copy" — targetId null = 0/0 (potem SBA).
  if (state.pendingEnterAsCopy) {
    if (cmd.type !== 'resolve_enter_as_copy') return reject('enter_as_copy_unresolved');
    if (cmd.playerId !== state.pendingEnterAsCopy.playerId) return reject('enter_as_copy_not_your_decision');
    const pending = state.pendingEnterAsCopy;
    const chosen = cmd.targetId ?? null;
    if (chosen !== null && !pending.candidateIds.includes(chosen)) return reject('illegal_enter_as_copy_target');
    const before = state.events.length;
    state.pendingEnterAsCopy = null;
    const src = state.objects.get(pending.sourceId);
    if (src && src.zone === 'battlefield') {
      if (chosen != null) {
        const target = state.objects.get(chosen);
        if (target && target.zone === 'battlefield' && target.kind === 'creature') {
          const temporaryCantBlock = hasTemporaryCantBlock(src);
          // CR 707.2: kopiowane są WYŁĄCZNIE wartości kopiowalne, czyli te
          // wydrukowane na karcie (plus efekty kopiowania i „as enters”).
          // Efekt „until end of turn” zmieniający charakterystyki — animacja
          // artefaktu na stwora (Skilled Animator) — kopiowalny NIE jest.
          // Bez tego Jwari Shapeshifter kopiujący ożywiony artefakt rodził się
          // jako stwór 5/5 i po wygaśnięciu animacji oryginału zostawał
          // trwałym stworem, którym jego karta nigdy nie była. Ta sama
          // poprawka co w token-kopii (effects.js) — jedna reguła, dwie
          // ścieżki, więc muszą czytać tę samą bazę (L48).
          const copyBase = target.originalBeforeAnimation ?? target;
          // Audyt PR #171 F-3 (CR 400.7 + CR 707.2): nietokenowa karta
          // wchodząca jako kopia (np. Jwari Shapeshifter) nadpisuje swoje cechy
          // tylko na polu bitwy; po opuszczeniu strefy staje się nowym obiektem
          // o wydrukowanych cechach własnej karty, w tym ze zdolnością
          // `enter_as_copy`. Snapshot bazuje na wcześniejszym originalBeforeCopy,
          // gdyby ten sam permanent stał się kopią ponownie bez zmiany strefy.
          const originalBeforeCopy = !src.isToken ? (src.originalBeforeCopy ?? Object.freeze({
            power: src.power ?? null,
            toughness: src.toughness ?? null,
            colors: Object.freeze([...(src.colors ?? [])]),
            types: Object.freeze([...(src.types ?? [])]),
            subtypes: Object.freeze([...(src.subtypes ?? [])]),
            keywords: Object.freeze([...(src.keywords ?? [])]),
            abilities: Object.freeze([...(src.abilities ?? [])]),
            enterAsCopy: src.enterAsCopy ? Object.freeze({ ...src.enterAsCopy }) : null,
            toxic: src.toxic ?? null,
            kind: src.kind,
            cardName: src.cardName ?? null,
            name: src.name ?? null,
            manaCost: src.manaCost ?? 0,
            station: src.station ?? null,
            saga: src.saga ?? null,
            cantBlockPrinted: Boolean(src.cantBlockPrinted),
            entersTapped: Boolean(src.entersTapped),
            entersTappedCondition: src.entersTappedCondition ?? null,
          })) : null;
          const updated = Object.freeze({
            ...src,
            enteringAsCopy: undefined,
            ...(originalBeforeCopy ? { originalBeforeCopy } : {}),
            power: copyBase.power ?? null, toughness: copyBase.toughness ?? null,
            colors: [...(copyBase.colors ?? target.colors ?? [])],
            types: [...(copyBase.types ?? target.types ?? [])],
            subtypes: [...(copyBase.subtypes ?? target.subtypes ?? [])],
            keywords: [...(copyBase.keywords ?? target.keywords ?? [])],
            abilities: [...(copyBase.abilities ?? target.abilities ?? [])],
            enterAsCopy: copyBase.enterAsCopy ? Object.freeze({ ...copyBase.enterAsCopy }) : null,
            toxic: copyBase.toxic ?? null,
            kind: copyBase.kind ?? target.kind,
            cardName: target.cardName ?? target.cardId,
            // C (znalezisko właściciela 2026-09-12, Jwari Shapeshifter):
            // CR 707.2 — NAZWA jest wartością kopiowalną. Kopia wchodzi pod
            // nazwą celu + dostaje kolejny numer wśród żywych kopii tej nazwy
            // — DOKŁADNIE jak token-kopia (effects.js, M172/D; jedna reguła,
            // dwie ścieżki, wspólny helper, L48). Stół pokazuje „X (kopia N)"
            // istniejącą ścieżką M172/D (render.js); badge źródła efektu jest
            // osobnym metadanym prezentacji i nie zmienia fizycznego cardId.
            // Prawo legend (state-based.js) czyta cardName w pierwszej
            // kolejności, więc ta zmiana go nie rusza.
            name: target.cardName ?? target.cardId,
            copyNumber: nextCopyNumber(state, target.cardName ?? target.cardId),
            // Metadane prezentacji kopii — NIE zastępują fizycznego `cardId`
            // karty źródłowej. Widok ujawnia je tylko dla jawnego permanentu
            // na polu bitwy, aby UI użyło druku Ally i podpisało efekt kopii.
            copiedFromCardId: target.copiedFromCardId ?? target.cardId,
            copiedByCardId: src.cardId,
            // CR 707.2 + 202.3b (M258): koszt many jest wartością kopiowalną
            // — do tej pory kopia „enter as copy" nosiła własny koszt Jwari
            // zamiast kosztu celu. Wspólny helper z token-kopią (L48).
            manaCost: copyManaValueOf(copyBase),
            // M141/B (station/saga): kopia traciła deskryptory station/saga
            // (jak token-kopia). CR 707.2 — kopiowalne są WSZYSTKIE cechy.
            station: copyBase.station ?? target.station ?? null,
            saga: copyBase.saga ?? target.saga ?? null,
            // Audyt PR #159/R-1 + CR 707.2: druk blokowania bierze się z celu,
            // a nie z raw `cantBlock` źródła (token może nim tylko odbijać
            // druk). Niezależny, aktywny efekt do cleanup pozostaje na tym
            // samym obiekcie mimo skopiowania innych cech.
            cantBlockPrinted: Boolean(copyBase.cantBlockPrinted),
            cantBlock: Boolean(copyBase.cantBlockPrinted || temporaryCantBlock),
            cantBlockUntilCleanup: temporaryCantBlock,
            // F3 (audyt PR106, CR 707.2 + 614.1d): „enters tapped” to
            // kopiowalny tekst karty. Obiekt jest JUŻ na polu (decyzja po
            // permanent_entered_battlefield), więc samo pole go nie tapnie —
            // tapnięcie ustawiamy wprost. To wejście tapnięte, nie „becomes
            // tapped” (CR 701.26 — brak zdarzenia object_tapped jest poprawny).
            entersTapped: Boolean(copyBase.entersTapped),
            entersTappedCondition: copyBase.entersTappedCondition ?? null,
            // O-1 (audyt PR #134, klasa L101): tapnięcie kopii rozstrzyga
            // wspólny `entersTappedNow` — statyk kontrolera „Gates you control
            // enter untapped” (Batch 58/B7) znosi je także tutaj. Obiekt jest
            // JUŻ na polu (decyzja po permanent_entered_battlefield), więc
            // `enteringId` wyklucza go z liczenia „other …”, a cechy bierzemy
            // z kopiowalnej bazy celu (CR 707.2) z kontrolerem kopii.
            ...(entersTappedNow(state, { ...copyBase, id: null, controllerId: src.controllerId }, { enteringId: pending.sourceId }) ? { tapped: true } : {}),
            // M264/2.3 (CR 712.7): kopia na KARCIE jednostronnej (Jwari —
            // zwykła karta wchodząca jako kopia) nie ma drugiej strony.
            // „If a spell or ability instructs a player to transform ... any
            // permanent that isn't represented by a double-faced token or a
            // double-faced card, nothing happens." (przykład reguły: Clone
            // jako kopia Wildblood Pack nie może się transformować).
            // M155 kopiował `transformTo` — przez co kopia umiała się obrócić
            // i przy DRUGIEJ transformacji przywracała cardId źródła
            // (chimerę, np. transformTo.cardId = jwari-shapeshifter).
            // Zdolności z bieżącej twarzy są nadal kopiowane (CR 707.2), ale
            // bez transformTo są bezpiecznym no-op: efekty transform/
            // craft_transform od M155 kończą się bez błędu, a oferta craft
            // wymaga transformTo (abilities.js).
            // frontFaceId celowo NIE jest kopiowany — kopia nie jest DFC.
          });
          const clean = { ...updated };
          delete clean.enteringAsCopy;
          state.objects.set(pending.sourceId, Object.freeze(clean));
          state.events.push(event('stats_modified', {
            objectId: pending.sourceId, cardId: src.cardId, copy: true, powerModifier: 0, toughnessModifier: 0,
          }));
        } else {
          const next = { ...src };
          delete next.enteringAsCopy;
          state.objects.set(pending.sourceId, Object.freeze(next));
        }
      } else {
        const next = { ...src };
        delete next.enteringAsCopy;
        state.objects.set(pending.sourceId, Object.freeze(next));
      }
    }
    state.events.push(event('enter_as_copy_resolved', {
      playerId: pending.playerId, sourceId: pending.sourceId, targetId: chosen,
    }));
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // M116 (Cuombajj Witches): „1 damage to any target of an OPPONENT'S choice"
  // — cel wskazuje przeciwnik, ZANIM aktywacja zapłaci koszty (CR 601.2c).
  // Po decyzji dokańczamy wstrzymaną aktywację (pendingAbilityActivation).
  if (state.pendingOpponentTarget) {
    if (cmd.type !== 'resolve_opponent_target') return reject('opponent_target_unresolved');
    if (cmd.playerId !== state.pendingOpponentTarget.playerId) return reject('opponent_target_not_your_decision');
    const pending = state.pendingOpponentTarget;
    const legal = opponentTargetCandidates(state, pending);
    if (!legal.includes(cmd.targetId)) return reject('illegal_opponent_target');
    const before = state.events.length;
    state.pendingOpponentTarget = null;
    state.events.push(event('opponent_target_resolved', {
      playerId: pending.playerId, targetId: cmd.targetId,
      sourceId: pending.sourceId, cardId: pending.cardId,
    }));
    const activation = state.pendingAbilityActivation;
    state.pendingAbilityActivation = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    if (activation) {
      const outcome = performActivation(state, { ...activation, opponentTargetId: cmd.targetId });
      if (outcome === false) return reject('illegal_activation_after_opponent_target');
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Storm (CR 702.40a/706.10c): „You may choose new targets for the copies."
  // Kopie stoją na stosie; kontroler wskazuje cel każdej po kolei (opcja
  // „zostaw cel oryginału" jest jedną z ofert, więc „may" jest spełnione).
  if (state.pendingCopyTargets) {
    if (cmd.type !== 'resolve_copy_targets') return reject('copy_targets_unresolved');
    if (cmd.playerId !== state.pendingCopyTargets.playerId) return reject('copy_targets_not_your_decision');
    const pending = state.pendingCopyTargets;
    const { copyId, targetIndex } = pending.queue[0];
    const copy = state.objects.get(copyId);
    const spec = pending.specs[targetIndex];
    const before = state.events.length;
    if (copy && copy.zone === 'stack') {
      // Nowy cel musi być LEGALNY dla kopii (CR 707.10c) — walidujemy tak
      // samo jak przy rzucie, ze źródłem = kopia czaru.
      try {
        validateTargets(state, [spec], [cmd.targetId], pending.playerId, copy.colors ?? [], copy);
      } catch {
        return reject('illegal_copy_target');
      }
      const targets = [...(copy.chosenTargets ?? [])];
      targets[targetIndex] = cmd.targetId;
      state.objects.set(copyId, Object.freeze({ ...copy, chosenTargets: targets }));
      state.events.push(event('copy_targets_resolved', {
        playerId: pending.playerId, objectId: copyId, cardId: pending.cardId,
        targetId: cmd.targetId, targetIndex,
      }));
    }
    const rest = pending.queue.slice(1);
    if (rest.length > 0) {
      state.pendingCopyTargets = { ...pending, queue: rest };
      state.turn.priorityPlayerId = pending.playerId;
    } else {
      state.pendingCopyTargets = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // „you may destroy all Equipment attached" (Awaken the Sleeper).
  if (state.pendingDestroyEquipment) {
    if (cmd.type !== 'resolve_destroy_equipment_choice') return reject('destroy_equipment_unresolved');
    if (cmd.playerId !== state.pendingDestroyEquipment.playerId) return reject('destroy_equipment_not_your_decision');
    const pending = state.pendingDestroyEquipment;
    const before = state.events.length;
    state.pendingDestroyEquipment = null;
    if (cmd.destroy) {
      const host = state.objects.get(pending.targetId)
        ?? { id: pending.targetId, controllerId: pending.playerId };
      applyEffect(state, { type: 'destroy_equipment_attached', confirmed: true }, host, [pending.targetId]);
    }
    state.events.push(event('destroy_equipment_choice_resolved', {
      playerId: pending.playerId, targetId: pending.targetId, destroy: Boolean(cmd.destroy),
    }));
    const resolvedEvents = state.events.slice(before);
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Fix A/Twiddle (2026-09-27): generyczny „you may” efektu czaru — Tak
  // stosuje zapisany efekt do zapisanych celów, Nie go pomija; w obu
  // wariantach czar jest wznawiany (resumeSuspendedSpell niesie też kontekst
  // modalny, więc nazwa trybu ląduje w logu jak dotąd).
  if (state.pendingOptionalSpellEffect) {
    if (cmd.type !== 'resolve_optional_spell_effect') return reject('optional_spell_effect_unresolved');
    if (cmd.playerId !== state.pendingOptionalSpellEffect.playerId) return reject('optional_spell_effect_not_your_decision');
    const pending = state.pendingOptionalSpellEffect;
    if (typeof cmd.apply !== 'boolean') return reject('illegal_optional_spell_effect_choice');
    const effect = cmd.apply ? optionalSpellEffectChoices(state, pending)
      .find((choice) => choice.type === (cmd.effectType ?? pending.effectType)) : null;
    // Wariant o więcej niż jednej możliwej czynności wymaga jawnego rodzaju
    // działania z oferty (F7). Nie zamieniamy starego „tap” na „untap” samemu.
    if (cmd.apply && !effect) return reject('illegal_optional_spell_effect_choice');
    const before = state.events.length;
    state.pendingOptionalSpellEffect = null;
    // Odtwórz kontekst PRZED kolejną blokadą, żeby jej restorePriorityTo
    // nie zapamiętało tymczasowego gracza wybierającego (CR 117.3b).
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    let effectBlocked = false;
    if (cmd.apply) {
      const source = state.objects.get(pending.sourceId);
      effectBlocked = Boolean(applyEffect(state, { ...effect, may: false }, source, [...pending.targetIds]));
    }
    state.events.push(event('optional_spell_effect_resolved', {
      playerId: pending.playerId, sourceCardId: pending.sourceCardId,
      effectType: effect?.type ?? pending.effectType,
      targetId: pending.targetIds[effect?.targetIndex ?? 0] ?? null, apply: cmd.apply,
    }));
    const resolvedEvents = state.events.slice(before);
    if (!effectBlocked && state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja CELU triggera (Temat 2): kontroler wskazuje cel —
  // kandydaci liczeni dynamicznie w chwili wyboru (jak delirium/mentor);
  // allowNone pozwala odmówić („up to one"/„you may").
  // Podczas rozstrzyganej dopłaty lub echo legalna zdolność many
  // płacącego musi nadal działać, nawet gdy jej wcześniejsza aktywacja
  // wyzwoliła oczekujący wybór celu. Sam cel pozostaje zablokowany wyżej
  // przez decyzję dopłaty; to nie rozwiązuje kolejności APNAP triggerów.
  const pendingManaPayment = state.pendingPayOrSacrifice ?? state.pendingCounterPay ?? state.pendingWardPay ?? state.pendingOptionalPay ?? state.pendingExileCast;
  if (state.pendingTriggerTargets.length > 0
    && !(pendingManaPayment && manaGeneratingCommandFor(state, cmd, pendingManaPayment.playerId))) {
    const pending = state.pendingTriggerTargets[0];
    if (cmd.type !== 'resolve_trigger_target') return reject('trigger_target_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('trigger_target_not_your_decision');
    const legal = legalTriggerTargetCandidates(state, pending);
    // M157/F4(a) (ADR 0022): trigger wielocelowy („each of up to N target...",
    // requiresTarget.count > 1) — decyzja w JEDNEJ komendzie z tablicą
    // targetIds (0..N celów, bez duplikatów; zero legalne przy upTo).
    const multiSpec = pending.ability?.trigger?.requiresTarget;
    const multiCount = Number.isInteger(multiSpec?.count) && multiSpec.count > 1 ? multiSpec.count : 1;
    if (multiCount > 1 && Array.isArray(cmd.targetIds)) {
      const chosenList = [...new Set(cmd.targetIds)];
      // Zgłoszenie V (2026-11-09, CR 601.2c/608.2b): gracz wskazuje DOWOLNY
      // legalny podzbiór kandydatów o dozwolonym rozmiarze — i tylko to
      // sprawdzamy. Walidacja niżej jest KOMPLETNA (rozmiar ≤ count, zero
      // tylko przy upTo, kandydaci z listy), więc nie potrzebuje listy oferty:
      // ta niesie od PR #179 jedynie ZIARNA (zachłanny + singletony + pusto)
      // i gdybyśmy wymagali członkostwa w niej, „up to two" znów byłoby
      // martwe (20 z 21 par bez komendy — objaw zgłoszenia).
      //
      // Próba bramkowania tego znacznikiem `constructedTargetSet` (UI znaczy
      // swój wybór) została ODRZUCONA: pin `zgloszenie-e-inferno-podzial` E/4
      // wymaga, by silnik przyjmował legalny zbiór bez żadnych znaczników —
      // to jest kontrakt protokołu i właściciela („silnik ma walidować
      // wybraną kombinację, nie enumerować komplet").
      if (chosenList.length > multiCount) return reject('illegal_trigger_target');
      if (chosenList.length === 0 && !multiSpec.upTo) return reject('illegal_trigger_target');
      if (chosenList.some((id) => !legal.includes(id))) return reject('illegal_trigger_target');
      const beforeMulti = state.events.length;
      state.pendingTriggerTargets.shift();
      // M166/B: źródło umarłe (Enrage) — LKI z pendingu (CR 603.10).
      const srcM = state.objects.get(pending.sourceId) ?? pending.sourceLki ?? null;
      // L41: jedna reguła stref dla auto (queueTargetDecision) i ręcznej
      // wielocelowej — pole bitwy, LKI w grobie/wygnaniu albo DOWOLNA strefa
      // dla refleksów „When you do / this way" (Audyt Batch53/A1, Batch 58/B6).
      const srcLegalM = Boolean(srcM
        && triggerSourceZoneResolvable(srcM, pending.ability?.trigger?.event)
        && triggerConditionHolds(state, pending.ability, srcM, pending.extra ?? {}));
      let stackEntryM = null;
      if (srcLegalM && chosenList.length > 0) {
        stackEntryM = queueTriggerToStack(state, pending.ability, srcM,
          [...pending.fixedTargetIds, ...chosenList], [], pending.extra ?? {});
        // M171/Z6 (CR 603.3d + 601.2d „divided as you choose"): podział
        // obrażeń OGŁASZA SIĘ przy umieszczaniu na stosie — decyzja kwot
        // otwiera się TERAZ (przed oknem odpowiedzi), a kwoty zapisują się
        // na wpisie stosu. Dotąd kwoty wybierano przy rozstrzyganiu —
        // kontroler znał odpowiedź przeciwnika przed deklaracją, a zabity
        // cel pozwalał na realokację (obie rzeczy sprzeczne z CR).
        const divEffectsM = Array.isArray(pending.ability?.effect) ? pending.ability.effect : [pending.ability?.effect];
        if (chosenList.length >= 2 && divEffectsM.length === 1 && divEffectsM[0]?.type === 'damage_divided') {
          const totalM = divEffectsM[0].amount ?? 3;
          state.pendingDamageDivision = {
            playerId: pending.playerId,
            sourceId: pending.sourceId,
            cardId: pending.cardId,
            targetIds: Object.freeze([...chosenList]),
            targetCardIds: Object.freeze(chosenList.map((id) => state.objects.get(id)?.cardId ?? null)),
            targetNames: Object.freeze(chosenList.map((id) => state.objects.get(id)?.name ?? null)),
            total: totalM,
            announceStackId: stackEntryM.id,
            deathBatchSlotId: pending.deathBatchSlotId ?? null,
            restorePriorityTo: pending.restorePriorityTo ?? state.turn.priorityPlayerId,
          };
          state.events.push(event('damage_division_required', {
            playerId: pending.playerId, sourceId: pending.sourceId,
            cardId: pending.cardId, targetIds: [...chosenList],
            targetCardIds: [...state.pendingDamageDivision.targetCardIds],
            targetNames: [...state.pendingDamageDivision.targetNames], total: totalM,
          }));
        }
      }
      if (pending.deathBatchSlotId && state.pendingDeathTriggerBatch) {
        state.pendingDeathTriggerBatch.slots[pending.deathBatchSlotId].stackId = stackEntryM?.id ?? null;
        if (!state.pendingDamageDivision) continueTriggerBatchAnnouncement(state, pending.deathBatchSlotId);
      }
      state.events.push(event('trigger_target_resolved', {
        playerId: pending.playerId, sourceId: pending.sourceId, cardId: pending.cardId,
        targetId: chosenList[0] ?? null, targetIds: [...chosenList],
        noEffect: !srcLegalM || chosenList.length === 0,
        remaining: state.pendingTriggerTargets.length,
      }));
      if (state.pendingDamageDivision) {
        // M171/Z6: deklaracja kwot to część umieszczania na stosie —
        // priorytet zostaje u ogłaszającego do podania kwot.
        state.turn.priorityPlayerId = state.pendingDamageDivision.playerId;
      } else if (state.pendingTriggerTargets.length > 0) {
        state.turn.priorityPlayerId = state.pendingTriggerTargets[0].playerId;
      } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      return accepted(state, cmd, { ok: true, events: state.events.slice(beforeMulti) });
    }
    const chosen = cmd.targetId ?? null;
    if (chosen === null) {
      if (!pending.allowNone) return reject('illegal_trigger_target');
    } else if (!legal.includes(chosen)) {
      return reject('illegal_trigger_target');
    }
    const before = state.events.length;
    state.pendingTriggerTargets.shift();
    // M166/B: źródło umarłe (Enrage) — LKI z pendingu (CR 603.10).
    const source = state.objects.get(pending.sourceId) ?? pending.sourceLki ?? null;
    // L41: jedna reguła stref dla ścieżki auto (queueTargetDecision) i ręcznej
    // (M166/B LKI; Audyt Batch53/A1 i Batch 58/B6 refleksy „When you do /
    // this way" z dowolnej strefy źródła).
    const sourceLegal = Boolean(source
      && triggerSourceZoneResolvable(source, pending.ability?.trigger?.event)
      && triggerConditionHolds(state, pending.ability, source, pending.extra ?? {}));
    // Trigger odpala się przy legalnym źródle. Odmowa celu (chosen === null):
    // - „you may ... When you do, ..." (requiresTarget.optional — Kappa,
    //   Reclusive Artificer, Jill): cała zdolność odrzucona (nic nie odpala);
    // - „you may [czasownik] target" (mayFire — E, zgłoszenie 2026-09-25g):
    //   decline w modalu celu to SKRÓT wynikowo równoważny (CR 603.3d/603.5
    //   — patrz ANEKS_2026-09-25g_ef; strażnik katalogu:
    //   `you-may-decline-straznik.test.js`): cała zdolność odrzucona;
    // - „up to one" w obowiązkowym triggerze (Greatsword): trigger odpala
    //   z celami stałymi (licznik na nosicielu), a efekty z targetIndex
    //   wskazującym null są pomijane przez applyEffect.
    const specOptional = Boolean(pending.ability?.trigger?.requiresTarget?.optional);
    const mayFire = pending.ability?.trigger?.mayFire === true;
    const fires = sourceLegal && (chosen !== null || (!specOptional && !mayFire));
    if (fires) {
      // T6: wybrany cel wędruje z triggerem na STOS — rozstrzyga się po passach.
      const entry = queueTriggerToStack(state, pending.ability, source, [...pending.fixedTargetIds, chosen], [], pending.extra ?? {});
      if (pending.deathBatchSlotId && state.pendingDeathTriggerBatch) {
        state.pendingDeathTriggerBatch.slots[pending.deathBatchSlotId].stackId = entry.id;
      }
    }
    state.events.push(event('trigger_target_resolved', {
      playerId: pending.playerId, sourceId: pending.sourceId, cardId: pending.cardId,
      targetId: chosen, noEffect: !fires, // F13: „up to one" bez celu nadal trafia na stos
      remaining: state.pendingTriggerTargets.length,
    }));
    if (pending.deathBatchSlotId && state.pendingDeathTriggerBatch) {
      continueTriggerBatchAnnouncement(state, pending.deathBatchSlotId);
    } else if (state.pendingTriggerTargets.length > 0) {
      state.turn.priorityPlayerId = state.pendingTriggerTargets[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekująca decyzja Moonlit Meditation (Temat 9 — „you may instead").
  if (state.pendingMoonlitChoice) {
    if (cmd.type !== 'resolve_moonlit_choice') return reject('moonlit_choice_unresolved');
    if (cmd.playerId !== state.pendingMoonlitChoice.playerId) return reject('moonlit_choice_not_your_decision');
    const pending = state.pendingMoonlitChoice;
    const before = state.events.length;
    const ctrl = pending.playerId;
    state.pendingMoonlitChoice = null;
    // Pierwsze tworzenie tokenu w turze jest „zużyte" niezależnie od wyboru
    // (CR: „The first time ... each turn" — trigger już się odpalił).
    state.moonlitUsedThisTurn = { ...(state.moonlitUsedThisTurn ?? {}), [ctrl]: true };
    if (cmd.replace) {
      const enchanted = state.objects.get(pending.enchantedId);
      if (enchanted && enchanted.zone === 'battlefield') {
        let amount = pending.effect.amount ?? 1;
        if (pending.effect.amount === 'commander_casts') amount = 0;
        // Jedna decyzja riot na KAŻDĄ kopię. Akumulujemy wszystkie wybory
        // przed utworzeniem któregokolwiek tokenu — żadnych SBA/triggerów
        // w połowie tworzenia N tokenów w jednym rozstrzygnięciu.
        if (amount > 0 && queueRiotEntry(state, enchanted, {
          entryKind: 'moonlit_copy', fromZone: 'battlefield', playerId: ctrl,
          moonlitPending: pending, tokenCount: amount, tokenChoices: [],
          restorePriorityTo: pending.restorePriorityTo,
        })) return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
        for (let i = 0; i < amount; i += 1) {
          createMoonlitTokenCopy(state, ctrl, enchanted);
        }
      }
      state.events.push(event('moonlit_choice_resolved', { playerId: ctrl, replaced: true }));
    } else {
      // Zwykłe tworzenie tokenów — efekt odtwarzany z zapisanym źródłem/celami.
      const source = state.objects.get(pending.sourceObjectId);
      if (source) applyEffect(state, { type: 'create_token', ...pending.effect }, source, pending.targets ?? []);
      state.events.push(event('moonlit_choice_resolved', { playerId: ctrl, replaced: false }));
    }
    const resolvedEvents = state.events.slice(before);
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja wyboru typu landa (Unstable Frontier).
  // M177/D (Vanish from Sight): właściciel celu kładzie go na wierzch ALBO
  // spód swojej biblioteki (jego wybór — nie rzucającego); czar wisi
  // (pendingSpell) i dokańcza efekty (surveil 1) po decyzji.
  if (state.pendingLibraryPlacement) {
    if (cmd.type !== 'resolve_library_placement') return reject('library_placement_unresolved');
    if (cmd.playerId !== state.pendingLibraryPlacement.playerId) return reject('library_placement_not_your_decision');
    if (cmd.placement !== 'top' && cmd.placement !== 'bottom') return reject('illegal_library_placement');
    const pending = state.pendingLibraryPlacement;
    const before = state.events.length;
    const target = state.objects.get(pending.targetId);
    state.pendingLibraryPlacement = null;
    if (target && target.zone === 'battlefield' && target.isToken) {
      // Token poza polem bitwy przestaje istnieć (CR 111.7) — NIE wchodzi do
      // biblioteki (inaczej surveil rzucającego łapał token jako wierzch,
      // a SBA kasowało go spod pendingSurveil — złamany niezmiennik).
      // M273 (błąd #25): token znika z gry z POMINIĘCIEM choke pointu stref,
      // więc trzeba jawnie przejść tę samą listę „kto o nim jeszcze pyta"
      // (L43). `state.combat` trzymał wiszące id skasowanego tokena:
      // atakujący/bloker, którego nie ma w `state.objects`. Ten sam rodzaj
      // niespójności wywrócił partię w M271 (błąd #16).
      //
      // B7-fix 3 (2026-09-17, benchmark seed 2030, heuristic(mirrodin-wu) vs
      // random(worek-dziki)): lista była NIEPEŁNA — brakowało ZAŁĄCZNIKÓW.
      // Living weapon (Strandwalker) trzyma się tokenu Germ; wybór „wierzch/
      // spód biblioteki" dla tego tokenu (Vanish from Sight) kasował go bez
      // odpięcia equipmentu → inwariant „załącznik wskazuje nieistniejącego
      // gospodarza" wywracał partię. Ta sama reguła co w M191 (SBA tokenów)
      // i w `bounce_to_library_bottom` (effects.js): kasowanie obiektu
      // z pola bitwy ZAWSZE zaczyna się od `detachAttachmentsFromHost`.
      detachAttachmentsFromHost(state, pending.targetId);
      if (state.combat) removeFromCombat(state, pending.targetId);
      state.objects.delete(pending.targetId);
      state.zones.battlefield = state.zones.battlefield.filter((id) => id !== pending.targetId);
      state.events.push(event('token_ceased_to_exist', {
        objectId: pending.targetId, cardId: target.cardId, name: target.name,
        controllerId: target.controllerId, zone: 'library',
      }));
    } else if (target && target.zone === 'battlefield') {
      const ownerId = target.ownerId ?? target.controllerId;
      const libId = `library-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, pending.targetId, 'library', libId);
      const inOwnersLibrary = Object.freeze({ ...moved, controllerId: ownerId });
      state.objects.set(libId, inOwnersLibrary);
      // Wierzch biblioteki = PIERWSZY element strefy; spód = ostatni.
      const rest = state.zones.library.filter((id) => id !== libId);
      state.zones.library = cmd.placement === 'top' ? [libId, ...rest] : [...rest, libId];
      state.events.push(event('object_moved', {
        fromId: pending.targetId, object: inOwnersLibrary, fromZone: 'battlefield', toZone: 'library',
        toTop: cmd.placement === 'top', toBottom: cmd.placement === 'bottom', toOwner: true,
      }));
    }
    state.events.push(event('library_placement_resolved', {
      playerId: pending.playerId, targetId: pending.targetId, placement: cmd.placement,
      cardId: target?.cardId ?? null, sourceCardId: pending.sourceCardId ?? null,
    }));
    const resolvedEvents = state.events.slice(before);
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    // Dokańczamy czar wstrzymany w środku listy efektów (surveil po decyzji).
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  if (state.pendingLandTypeChoice) {
    if (cmd.type !== 'resolve_land_type_choice') return reject('land_type_choice_unresolved');
    if (cmd.playerId !== state.pendingLandTypeChoice.playerId) return reject('land_type_choice_not_your_decision');
    const pending = state.pendingLandTypeChoice;
    const BASIC_TYPES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
    if (!BASIC_TYPES.includes(cmd.landType)) return reject('illegal_land_type');
    const before = state.events.length;
    grantBasicLandTypeUntilEndOfTurn(state, pending.targetId, cmd.landType);
    state.pendingLandTypeChoice = null;
    state.events.push(event('land_type_choice_resolved', {
      playerId: pending.playerId, targetId: pending.targetId, landType: cmd.landType,
      sourceCardId: pending.sourceCardId,
    }));
    const resolvedEvents = state.events.slice(before);
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // M67 (Force Away): ferocious „you may draw a card. If you do, discard a
  // card." — decyzja tak/nie; po TAK dobranie + łańcuch resolve_discard_choice
  // (który dokańcza pendingSpell). Po NIE czar rozstrzyga się normalnie.
  if (state.pendingOptionalDraw) {
    if (cmd.type !== 'resolve_optional_draw') return reject('optional_draw_unresolved');
    if (cmd.playerId !== state.pendingOptionalDraw.playerId) return reject('optional_draw_not_your_decision');
    const pending = state.pendingOptionalDraw;
    const before = state.events.length;
    state.pendingOptionalDraw = null;
    let resolvedEvents = state.events.slice(before);
    if (cmd.draw) {
      drawPlayerCards(state, pending.playerId, 1);
      const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === pending.playerId);
      if (handIds.length > 0) {
        state.pendingDiscardChoice = {
          playerId: pending.playerId,
          count: 1,
          handIds,
          purpose: 'effect',
          sourceCardId: pending.sourceCardId,
          restorePriorityTo: pending.restorePriorityTo ?? state.turn.priorityPlayerId,
        };
        state.turn.priorityPlayerId = pending.playerId;
        const required = event('discard_choice_required', {
          playerId: pending.playerId, count: 1, cardIds: [...handIds],
          purpose: 'effect', sourceCardId: pending.sourceCardId,
        });
        state.events.push(required);
        resolvedEvents.push(required);
        return accepted(state, cmd, { ok: true, events: resolvedEvents });
      }
    }
    state.events.push(event('optional_draw_resolved', { playerId: pending.playerId, drew: Boolean(cmd.draw) }));
    resolvedEvents = state.events.slice(before);
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }

  // Oczekująca decyzja odrzucenia (Temat 4): jedyna droga dalej to
  // resolve_discard_choice decydenta.
  if (state.pendingDiscardChoice) {
    if (cmd.type !== 'resolve_discard_choice') return reject('discard_choice_unresolved');
    if (cmd.playerId !== discardChooserId(state.pendingDiscardChoice)) return reject('discard_choice_not_your_decision');
    const pending = state.pendingDiscardChoice;
    const batchChoice = Object.hasOwn(cmd, 'cardIds');
    if (batchChoice && (!Array.isArray(cmd.cardIds) || Object.hasOwn(cmd, 'cardId'))) return reject('illegal_discard_choice');
    // M109 (Nightsnare): „If you don't" — rezygnacja wybierającego przełącza
    // decyzję na WŁAŚCICIELA ręki, który odrzuca declineAmount kart wg
    // własnego wyboru (CR 701.9b).
    if (!batchChoice && pending.allowDecline && cmd.cardId == null) {
      const before = state.events.length;
      const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === pending.playerId);
      const count = Math.min(pending.declineAmount ?? 2, handIds.length);
      if (count === 0) {
        state.pendingDiscardChoice = null;
        const declined = event('discard_choice_declined', {
          playerId: pending.playerId, chooserId: discardChooserId(pending), count,
          purpose: pending.purpose, sourceCardId: pending.sourceCardId,
        });
        state.events.push(declined);
        const events = state.events.slice(before);
        if (pending.purpose === 'effect' && state.pendingSpell) {
          const spellPending = state.pendingSpell;
          state.pendingSpell = null;
          events.push(...resumeSuspendedSpell(state, spellPending));
        }
        if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
          state.turn.priorityPlayerId = pending.restorePriorityTo;
        }
        // Madness trafi na stos w accepted, po zakończeniu sekwencji.
        return accepted(state, cmd, { ok: true, events });
      }
      // Znalezisko A: po rezygnacji właściciel z dokładnie tyloma kartami
      // nie wybiera — epilog jak wprost z resolvera (decline istnieje tylko
      // dla purpose 'effect'; madness dopina hook w accepted()).
      if (shouldAutoDiscard({ count, candidateIds: handIds })) {
        state.pendingDiscardChoice = null;
        state.events.push(event('discard_choice_declined', {
          playerId: pending.playerId, chooserId: discardChooserId(pending), count,
          purpose: pending.purpose, sourceCardId: pending.sourceCardId,
        }));
        discardCardsForced(state, {
          playerId: pending.playerId, cardIds: [...handIds], purpose: pending.purpose,
          sourceCardId: pending.sourceCardId ?? null, onCreatureDiscard: pending.onCreatureDiscard ?? null,
        destination: pending.destination ?? 'graveyard',
          restorePriorityTo: pending.restorePriorityTo,
        });
        state.events.push(event('discard_choice_resolved', {
          playerId: pending.playerId, purpose: pending.purpose, sourceCardId: pending.sourceCardId,
        }));
        if (pending.purpose === 'effect' && state.pendingSpell) {
          const spellPending = state.pendingSpell;
          state.pendingSpell = null;
          resumeSuspendedSpell(state, spellPending);
        }
        if (pending.restorePriorityTo && state.players.some((pl) => pl.id === pending.restorePriorityTo)) {
          state.turn.priorityPlayerId = pending.restorePriorityTo;
        }
        return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
      }
      state.pendingDiscardChoice = {
        playerId: pending.playerId, count, handIds, purpose: pending.purpose,
        sourceCardId: pending.sourceCardId, restorePriorityTo: pending.restorePriorityTo,
      };
      state.turn.priorityPlayerId = pending.playerId;
      state.events.push(event('discard_choice_declined', {
        playerId: pending.playerId, chooserId: discardChooserId(pending), count,
        purpose: pending.purpose, sourceCardId: pending.sourceCardId,
      }));
      state.events.push(event('discard_choice_required', {
        playerId: pending.playerId, count, cardIds: [...handIds],
        purpose: pending.purpose, sourceCardId: pending.sourceCardId,
      }));
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    const cardIds = batchChoice ? [...cmd.cardIds] : [cmd.cardId];
    const requiredCount = pending.purpose === 'cost' ? pending.count : Math.min(pending.count, pending.handIds.length);
    // Cały zbiór sprawdzony przed pierwszym odrzuceniem; legacy cardId nadal
    // płaci pojedynczą kartą (replay/bot), UI zatwierdza pełny wybór cardIds.
    if (batchChoice && (cardIds.length !== requiredCount || new Set(cardIds).size !== cardIds.length)) return reject('illegal_discard_choice');
    if (cardIds.length === 0 || cardIds.some(id => {
      const card = state.objects.get(id);
      return !pending.handIds.includes(id) || card?.zone !== 'hand' || card.controllerId !== pending.playerId;
    })) return reject('illegal_discard_choice');
    const before = state.events.length;
    // Znalezisko A: wykonanie przez WSPÓLNY helper (ścieżki auto też) — L41.
    discardCardsForced(state, {
      playerId: pending.playerId, cardIds, purpose: pending.purpose,
      sourceCardId: pending.sourceCardId ?? null, onCreatureDiscard: pending.onCreatureDiscard ?? null,
      destination: pending.destination ?? 'graveyard',
      restorePriorityTo: pending.restorePriorityTo,
    });
    const remaining = pending.count - cardIds.length;
    const stillInHand = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === pending.playerId);
    // Znalezisko A: reszta wymuszona (legacy pojedyncze picki, np. druga
    // karta kosztu 2 z 2) dokańcza się SAMA — re-queue tylko przy wyborze.
    const autoRest = remaining > 0 && stillInHand.length > 0
      && shouldAutoDiscard({ count: remaining, candidateIds: stillInHand });
    if (autoRest) {
      discardCardsForced(state, {
        playerId: pending.playerId, cardIds: [...stillInHand], purpose: pending.purpose,
        sourceCardId: pending.sourceCardId ?? null, onCreatureDiscard: pending.onCreatureDiscard ?? null,
        destination: pending.destination ?? 'graveyard',
        restorePriorityTo: pending.restorePriorityTo,
      });
    }
    const resolvedEvents = state.events.slice(before);
    // M361/B2: licznik faktycznie odrzuconych (ścieżka sekwencyjna dokłada;
    // refleks „when you discard this way" wymaga ≥1 odrzucenia).
    const discardedNow = cardIds.length + (autoRest ? stillInHand.length : 0);
    if (!autoRest && remaining > 0 && stillInHand.length > 0) {
      // Kolejny wybór (Plague Reaver — dwie karty): decyzja sekwencyjna.
      state.pendingDiscardChoice = { ...pending, count: remaining, handIds: stillInHand, allowDecline: false, discardedCount: (pending.discardedCount ?? 0) + discardedNow };
      const required = event('discard_choice_required', {
        playerId: pending.playerId, count: remaining, cardIds: [...stillInHand],
        purpose: pending.purpose, sourceCardId: pending.sourceCardId,
        ...(pending.destination === 'exile' ? { destination: 'exile' } : {}),
      });
      state.events.push(required);
      resolvedEvents.push(required);
      state.turn.priorityPlayerId = discardChooserId(state.pendingDiscardChoice);
      return accepted(state, cmd, { ok: true, events: resolvedEvents });
    }
    state.pendingDiscardChoice = null;
    const resolved = event('discard_choice_resolved', {
      playerId: pending.playerId, purpose: pending.purpose, sourceCardId: pending.sourceCardId,
    });
    state.events.push(resolved);
    resolvedEvents.push(resolved);
    // M361/B2 (ZŁOTO, Talion's Messenger; Scryfall ruling 2023-09-01): refleks
    // „when you discard this way" — TYLKO gdy faktycznie odrzucono ≥1 kartę
    // (pusta ręka = brak refleksu). Emisja przed dokończeniem pendingSpell —
    // processTriggers (w accepted) kolejkuje refleks po zejściu rodzica.
    const discardedTotal = (pending.discardedCount ?? 0) + discardedNow;
    if (pending.reflexiveEvent && discardedTotal > 0) {
      const reflexive = event(pending.reflexiveEvent, {
        sourceId: pending.sourceId ?? null, cardId: pending.sourceCardId ?? null,
        playerId: pending.playerId, discardedCount: discardedTotal,
        reflexiveAbility: pending.reflexiveAbility ?? null,
      });
      state.events.push(reflexive);
      resolvedEvents.push(reflexive);
    }
    // Koszt zdolności: po dokończeniu wyborów wykonaj wstrzymaną aktywację.
    if (pending.purpose === 'cost' && state.pendingAbilityActivation) {
      const activation = state.pendingAbilityActivation;
      state.pendingAbilityActivation = null;
      const marker = state.events.length;
      const outcome = performActivation(state, activation);
      if (outcome) resolvedEvents.push(...state.events.slice(marker));
    }
    // Efekt czaru: dokończ wstrzymane rozstrzyganie (pendingSpell).
    if (pending.purpose === 'effect' && state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja „karta z ręki na wierzch biblioteki\" (Chittering Rats).
  if (state.pendingHandTopChoice) {
    if (cmd.type !== 'resolve_hand_top_choice') return reject('hand_top_choice_unresolved');
    if (cmd.playerId !== state.pendingHandTopChoice.playerId) return reject('hand_top_choice_not_your_decision');
    const pending = state.pendingHandTopChoice;
    if (!pending.handIds.includes(cmd.cardId)) return reject('illegal_hand_top_choice');
    const card = state.objects.get(cmd.cardId);
    if (!card || card.zone !== 'hand' || card.controllerId !== pending.playerId) return reject('illegal_hand_top_choice');
    const before = state.events.length;
    const libId = `library-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, cmd.cardId, 'library', libId);
    // Na wierzch = przed pierwszą własną kartą od wierzchu.
    const library = state.zones.library.filter((id) => id !== libId);
    const topIndex = library.findIndex((id) => state.objects.get(id)?.controllerId === pending.playerId);
    const insertAt = topIndex === -1 ? library.length : topIndex;
    library.splice(insertAt, 0, libId);
    state.zones.library = library;
    state.events.push(event('object_moved', {
      fromId: cmd.cardId, object: moved, fromZone: 'hand', toZone: 'library', handToTop: true,
    }));
    state.pendingHandTopChoice = null;
    state.events.push(event('hand_top_choice_resolved', {
      playerId: pending.playerId, cardId: moved.cardId, sourceCardId: pending.sourceCardId,
    }));
    const resolvedEvents = state.events.slice(before);
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // resolve_sacrifice_choice, jak scry/surveil.
  if (state.pendingSacrifice) {
    if (cmd.type !== 'resolve_sacrifice_choice') return reject('sacrifice_unresolved');
    if (cmd.playerId !== state.pendingSacrifice.playerId) return reject('sacrifice_not_your_decision');
    const pending = state.pendingSacrifice;
    const before = state.events.length;
    // Batch 53 (Glorifier of Suffering): opcjonalna ofiara („you may sacrifice
    // another creature or artifact") — komenda `skip` kończy decyzję bez
    // poświęcenia i bez refleksu.
    if (cmd.skip === true) {
      if (!pending.optional) return reject('sacrifice_mandatory');
      state.pendingSacrifice = null;
      if (!pending.champion) state.events.push(event('reflexive_sacrifice_resolved', {
        playerId: pending.playerId, sourceId: pending.sourceId ?? null,
        cardId: pending.cardId ?? null, sacrificed: false,
      }));
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    if (!isValidPendingSacrificeTarget(state, pending, cmd.targetId)) {
      return reject('illegal_sacrifice_target');
    }
    const target = state.objects.get(cmd.targetId);
    // Batch 71 (Changeling Berserker): decyzja CHAMPIONA (CR 702.72a) — wybór
    // to WYGNANIE innego obiektu, nie poświęcenie. Wspólna komenda, wspólna
    // walidacja (L48); różni się wyłącznie strefa docelowa i link powrotu:
    // wygnaniec dostaje `exiledCardIds` na źródle, więc LTB źródła wraca go
    // przez `return_exiled_to_battlefield` pod kontrolą WŁAŚCICIELA (CR 702.72a).
    // Wybór źródła (= „nie wygnaję") zostaje w zwykłej ścieżce poświęcenia.
    if (pending.moveTo === 'exile' && target.id !== pending.alternativeSourceId) {
      const championSource = state.objects.get(pending.sourceId);
      applyEffect(state, { type: 'exile_target_creature', permanentExile: championSource?.zone !== 'battlefield' },
        championSource ?? { id: pending.sourceId, controllerId: pending.playerId, cardId: pending.cardId },
        [target.id]);
      state.pendingSacrifice = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    // Batch 77/E4 (Time Wipe): wybór stwora, który WRACA na rękę właściciela
    // (CR 108.3) — to nie poświęcenie ani śmierć. Ruch przez wspólny
    // `bounce_permanent` (właściciel, nie kontroler); wstrzymany czar
    // kontynuuje w tej samej komendzie (`destroy_all` bez okna priorytetu —
    // ruling 2019-05-03).
    if (pending.moveTo === 'hand') {
      const source = state.objects.get(pending.sourceId);
      applyEffect(state, { type: 'bounce_permanent' },
        source ?? { id: pending.sourceId, controllerId: pending.playerId, cardId: pending.cardId },
        [target.id]);
      state.pendingSacrifice = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      const returnedEvents = state.events.slice(before);
      if (state.pendingSpell) {
        const spellPending = state.pendingSpell;
        state.pendingSpell = null;
        returnedEvents.push(...resumeSuspendedSpell(state, spellPending));
      }
      return accepted(state, cmd, { ok: true, events: returnedEvents });
    }
    // M269 (błąd #5): wybór ofiary nie zmienia tego, że poświęcenie jest
    // śmiercią (CR 700.4 + 701.21a) — ta sama wspólna strefa docelowa.
    // M272 (błąd #20): strefa musi trafić do ZDARZENIA, bo po niej triggery
    // śmierci poznają wygnanie przez finality (CR 122.1h).
    const sacZone = deathZoneFor(state, target);
    const graveId = `${sacZone === 'exile' ? 'exile' : 'grave'}-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, target.id, sacZone, graveId);
    state.events.push(event('permanent_sacrificed', {
      fromId: target.id, objectId: graveId, playerId: target.controllerId, object: moved, cardId: moved.cardId,
      sacrificeChoice: true, toZone: sacZone,
    }));
    // Reflexive „When you do" (Glorifier): po poświęceniu emitujemy zdarzenie
    // `reflexive_sacrifice`. processTriggers (w accepted) skanuje go i dla
    // zdolności `trigger.event === 'reflexive_sacrifice'` kolejkuje decyzję
    // celów (up to two creatures) — dokładnie dwustopniowy timing z rulinga.
    if (pending.reflexiveEvent) {
      // Audyt PR #96/F4: ścieżka `take` też rozstrzyga wybór (wzorzec
      // food_choice) — bez tego gałąź `sacrificed:true` w session.js martwa.
      state.events.push(event('reflexive_sacrifice_resolved', {
        playerId: pending.playerId, sourceId: pending.sourceId ?? null,
        cardId: pending.cardId ?? null, sacrificed: true, sacrificedId: moved.id,
      }));
      state.events.push(event(pending.reflexiveEvent, {
        sourceId: pending.sourceId, cardId: pending.cardId ?? null,
        sacrificedId: moved.id, playerId: pending.playerId,
        // Audyt Batch53/A1: zdolność z chwili rozstrzygnięcia ETB (źródło
        // mogło już odejść — refleks odpala z LKI, ruling LCI).
        reflexiveAbility: pending.reflexiveAbility ?? null,
      }));
    }
    state.pendingSacrifice = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    const resolvedEvents = state.events.slice(before);
    // Wstrzymany czar (Grave Exchange) dokańcza swoje efekty po decyzji.
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja poświęcenia Food (Insatiable Appetite):
  // blokuje grę do resolve_food_choice.
  // Oczekująca decyzja amass z wieloma armiami (CR 701.47): gracz wybiera,
  // która Army dostaje liczniki. resolve_amass_choice { armyId }.
  if (state.pendingAmass) {
    const amass = state.pendingAmass;
    if (cmd.type !== 'resolve_amass_choice') return reject('amass_choice_unresolved');
    if (cmd.playerId !== amass.playerId) return reject('amass_choice_not_your_decision');
    const armyId = cmd.armyId ?? null;
    if (!amass.armyIds.includes(armyId)) return reject('illegal_amass_army');
    const before = state.events.length;
    state.pendingAmass = null;
    const army = state.objects.get(armyId);
    if (army && army.zone === 'battlefield' && amass.amount > 0) addCounter(state, armyId, '+1/+1', amass.amount);
    state.events.push(event('amass_choice_resolved', {
      playerId: amass.playerId, armyId, amount: amass.amount,
    }));
    if (amass.restorePriorityTo && state.players.some((pl) => pl.id === amass.restorePriorityTo)) {
      state.turn.priorityPlayerId = amass.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  if (state.pendingFoodChoice) {
    const food = state.pendingFoodChoice;
    if (cmd.type !== 'resolve_food_choice') return reject('food_choice_unresolved');
    if (cmd.playerId !== food.playerId) return reject('food_choice_not_your_decision');
    const before = state.events.length;
    let sacrificed = false;
    if (food.hasFood && cmd.sacrifice) {
      // Poświęć pierwszego Food z listy (deterministycznie).
      const foodId = food.foodIds[0];
      const foodObj = state.objects.get(foodId);
      if (foodObj && foodObj.zone === 'battlefield') {
        const graveId = `grave-${state.objectSequence++}`;
        // M269 (błąd #5): poświęcenie Jedzenia również respektuje deathZoneFor.
        // M272 (błąd #20): i przekazuje strefę dalej w zdarzeniu (CR 122.1b).
        const foodZone = deathZoneFor(state, foodObj);
        const movedFood = moveObjectDirectly(state, foodId, foodZone, graveId);
        state.events.push(event('permanent_sacrificed', {
          fromId: foodId, objectId: graveId, playerId: food.playerId, object: movedFood, cardId: foodObj.cardId,
          sacrificeFood: true, toZone: foodZone,
        }));
        sacrificed = true;
      }
    }
    state.pendingFoodChoice = null;
    // Zastosuj wynik pump na docelowym stworze.
    // O3/U5 (audyt #146): liczba pochodzi z DESKRYPTORA karty (przeniesiona do
    // `pendingFoodChoice` przez `sacrifice_food_choice`), nie ze stałej „5/3”
    // silnika — ta sama wartość, którą widzi bot (ADR 0017/0002, L41).
    const creatureId = food.creatureId;
    const pump = (sacrificed ? food.pumpIfSacrificed : food.pumpIfKept) ?? { power: 0, toughness: 0 };
    const creatureObj = state.objects.get(creatureId);
    if (creatureObj && creatureObj.zone === 'battlefield' && creatureObj.kind === 'creature') {
      modifyStats(state, creatureId, { power: pump.power ?? 0, toughness: pump.toughness ?? 0 });
    }
    state.events.push(event('food_choice_resolved', { playerId: food.playerId, sacrificed, creatureId }));
    if (food.restorePriorityTo && state.players.some((p) => p.id === food.restorePriorityTo)) {
      state.turn.priorityPlayerId = food.restorePriorityTo;
    }
    const resolvedEvents = state.events.slice(before);
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja Discover (Geological Appraiser): rzuć bez kosztu
  // albo weź do ręki; reszta na spód biblioteki.
  if (state.pendingDiscover) {
    const disc = state.pendingDiscover;
    if (cmd.type !== 'resolve_discover_choice') return reject('discover_unresolved');
    if (cmd.playerId !== disc.playerId) return reject('discover_not_your_decision');
    if (typeof cmd.castFree !== 'boolean') return reject('illegal_discover_choice');
    const before = state.events.length;
    const foundObj = state.objects.get(disc.foundExileId);
    if (!foundObj) return reject('illegal_discover_choice');
    // Etap F/4 (PR #135 — „żadnych ograniczeń wpływających na grę"):
    // Discover (CR 701.57a: „you may cast it without paying its mana cost")
    // rzuca KAŻDĄ znalezioną kartę niebędącą landem — czar z celami, trybami
    // (także „up to N"), X = 0 (CR 107.3b), Fireball z dopłatą za dodatkowe
    // cele i z kosztami dodatkowymi idzie wspólną ścieżką
    // `castSpellWithoutManaCost`; aura — `castAuraSpell` bez kosztu many
    // z wybranym gospodarzem. Dawniej celowane czary, tryby z celem, X/Fireball
    // i aury trafiały wyłącznie „do ręki".
    if (cmd.castFree && foundObj.kind === 'spell') {
      const discoverCast = castSpellWithoutManaCost(state, disc.playerId, disc.foundExileId, cmd, {
        objectStamp: { freeDiscover: true }, eventStamp: { discover: true },
      });
      if (discoverCast.reason) return reject(discoverCast.reason);
    } else if (cmd.castFree && foundObj.aura) {
      const hostId = Array.isArray(cmd.targets) ? cmd.targets[0] : undefined;
      try {
        castAuraSpell(state, disc.playerId, disc.foundExileId, {
          targetId: hostId, abilityWindowCast: true, withoutManaCost: true,
        });
      } catch {
        return reject('illegal_discover_free_cast');
      }
    } else if (cmd.castFree && (foundObj.kind === 'creature' || foundObj.kind === 'artifact' || foundObj.kind === 'enchantment')) {
      // Rzuć permanent bez kosztu many — idzie na STOS jak każdy rzut czaru
      // (CR 601); na pole bitwy wchodzi po rozstrzygnięciu (resolvePermanentSpell).
      // KARTY SPOZA ZAKRESU TEJ GAŁĘZI (w katalogu brak permanentu MV ≤ 3
      // z kosztem opcjonalnym, który miałby sens przy Discover, poza
      // kickerem/offspring): gdy talia połączy Discover z takim permanentem,
      // rzut musi pozwolić dopłacić koszt dodatkowy (CR 601.2b/f) — dziś
      // permanent wchodzi bez kickera/offspring.
      const stackId = `spell-${state.objectSequence++}`;
      moveObjectDirectly(state, disc.foundExileId, 'stack', stackId);
      const perm = Object.freeze({
        ...state.objects.get(stackId), summoningSickness: true, wasCast: true,
        tapped: false, chosenTargets: [],
      });
      state.objects.set(stackId, perm);
      state.spellsCastThisTurn += 1;
      state.events.push(event('permanent_cast', {
        // M273 (błąd #23): permanent_cast idzie tą samą ścieżką triggerów
        // co spell_cast (triggers.js:2386), więc kontrakt jest ten sam —
        // kolory rzucanego czaru muszą być w zdarzeniu.
        playerId: disc.playerId, fromId: disc.foundExileId, object: perm,
        manaCost: 0, discover: true, manaSpent: 0,
        colors: [...(perm.colors ?? [])],
      }));
    } else if (cmd.castFree) {
      // CR 305.1: land nie jest czarem — nie „rzuca się" (Discover i tak
      // pomija landy przy odkrywaniu, CR 701.57a).
      return reject('illegal_discover_free_cast');
    } else {
      // Do ręki.
      const handId = `hand-${state.objectSequence++}`;
      moveObjectDirectly(state, disc.foundExileId, 'hand', handId);
      state.events.push(event('object_moved', { fromId: disc.foundExileId, object: state.objects.get(handId), fromZone: 'exile', toZone: 'hand', discover: true }));
    }
    // Reszta na spód biblioteki.
    if (disc.restExileIds.length > 0) {
      const shuffled = shuffle(disc.restExileIds, state.seed + state.objectSequence);
      for (const exileId of shuffled) {
        const libId = `library-${state.objectSequence++}`;
        moveObjectDirectly(state, exileId, 'library', libId);
      }
    }
    state.events.push(event('discover_resolved', {
      playerId: disc.playerId, amount: disc.amount, foundCardId: disc.foundCardId, castFree: cmd.castFree,
      // I (zgłoszenie właściciela 2026-09-20): także przy TRAFIENIU log musi
      // powiedzieć, że resztę odłożono na spód biblioteki w losowej kolejności
      // (CR 701.57) — inaczej karty po prostu „ginęły" z narracji.
      bottomCount: disc.restExileIds.length,
    }));
    state.pendingDiscover = null;
    if (disc.restorePriorityTo && state.players.some((p) => p.id === disc.restorePriorityTo)) {
      state.turn.priorityPlayerId = disc.restorePriorityTo;
    }
    const resolvedEvents = state.events.slice(before);
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja Explore (Guidestone Compass): wierzch albo grób.
  if (state.pendingExplore) {
    const expl = state.pendingExplore;
    if (cmd.type !== 'resolve_explore_choice') return reject('explore_unresolved');
    if (cmd.playerId !== expl.playerId) return reject('explore_not_your_decision');
    const before = state.events.length;
    const obj = state.objects.get(expl.objectId);
    if (!obj) {
      state.pendingExplore = null;
      return reject('illegal_explore_choice');
    }
    if (cmd.putInGraveyard) {
      const graveId = `grave-${state.objectSequence++}`;
      moveObjectDirectly(state, expl.objectId, 'graveyard', graveId);
      state.events.push(event('card_milled', { playerId: expl.playerId, fromId: expl.objectId, objectId: graveId, cardId: obj.cardId, explore: true }));
    } else {
      // Na wierzch biblioteki (zostaje na swoim miejscu w bibliotece).
    }
    state.events.push(event('explore_resolved', { playerId: expl.playerId, foundCardId: expl.cardId, isLand: false, putInGraveyard: cmd.putInGraveyard }));
    state.pendingExplore = null;
    if (expl.restorePriorityTo && state.players.some((p) => p.id === expl.restorePriorityTo)) {
      state.turn.priorityPlayerId = expl.restorePriorityTo;
    }
    const resolvedEvents = state.events.slice(before);
    if (state.pendingSpell) {
      const spellPending = state.pendingSpell;
      state.pendingSpell = null;
      resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
    }
    return accepted(state, cmd, { ok: true, events: resolvedEvents });
  }
  // Oczekująca decyzja Craft exile (Lodestone Needle): wybór artefaktu
  // do wygnania wraz ze źródłem przed transformacją.
  if (state.pendingCraftExile) {
    const craft = state.pendingCraftExile;
    if (cmd.type !== 'resolve_craft_exile') return reject('craft_exile_unresolved');
    if (cmd.playerId !== craft.playerId) return reject('craft_exile_not_your_decision');
    if (!craft.candidateIds.includes(cmd.targetId)) return reject('illegal_craft_target');
    if (!state.objects.get(cmd.targetId)) return reject('illegal_craft_target');
    const before = state.events.length;
    // Audyt PR #129 (2026-09-19): wykonanie wygnania craftu i powrót
    // przemienionego źródła mieszka w JEDNYM miejscu (effects.js
    // `resolveCraftExileOutcome`) — ta sama ścieżka, którą idzie wybór
    // automatyczny przy dokładnie jednym kandydacie. Wcześniej kopiowała ją
    // ta gałąź, więc każda zmiana wymagała dwóch edycji (L41/L48).
    const outcome = resolveCraftExileOutcome(state, {
      sourceId: craft.sourceId,
      candidates: craft.candidateIds,
      transformTo: craft.transformTo,
      chosenTargetId: cmd.targetId,
    });
    if (!outcome) return reject('illegal_craft_target');
    state.pendingCraftExile = null;
    if (craft.restorePriorityTo && state.players.some((p) => p.id === craft.restorePriorityTo)) {
      state.turn.priorityPlayerId = craft.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Audyt PR #130 (znalezisko D, CR 303.4f + ruling OTJ 2024-04-12): aura
  // wracająca z grobu wybiera zaczarowany obiekt PRZY WEJŚCIU. To nie celowanie
  // (hexproof/protection nie blokują), ale realna decyzja gracza, gdy legalnych
  // gospodarzy jest więcej niż jeden — przy jednym domyka się sama (effects.js).
  if (state.pendingAuraHost) {
    const pending = state.pendingAuraHost;
    if (cmd.type !== 'resolve_aura_host') return reject('aura_host_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('aura_host_not_your_decision');
    // Kandydat jest permanentem ALBO graczem (CR 303.4f „object or player") —
    // jeden kształt komendy, rozstrzyga przynależność do listy kandydatów.
    const hostIsPlayer = (pending.candidatePlayerIds ?? []).includes(cmd.auraHostId);
    if (!hostIsPlayer && !pending.candidateIds.includes(cmd.auraHostId)) return reject('illegal_aura_host');
    const aura = state.objects.get(pending.targetId);
    const host = hostIsPlayer ? null : state.objects.get(cmd.auraHostId);
    // Gospodarz musi być legalny W CHWILI wejścia (permanent mógł zyskać
    // hexproof albo opuścić pole bitwy, gracz wypadł z partii — CR 608.2b/LKI).
    // Re-walidacja idzie TYMI SAMYMI predykatami, które zbudowały listę
    // kandydatów (L41/L48: oferta = walidacja).
    if (!aura || aura.zone !== 'graveyard') return reject('illegal_aura_host');
    if (hostIsPlayer
      ? !isLegalAuraPlayerHost(state, aura, cmd.auraHostId)
      : (!host || !isLegalAuraHost(aura, host))) {
      return reject('illegal_aura_host');
    }
    const before = state.events.length;
    state.pendingAuraHost = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    // Wejście wykonuje TA SAMA funkcja co ścieżka automatyczna (effects.js,
    // `returnPermanentFromGraveyardOutcome`) — jedno źródło reguły (L41).
    returnPermanentFromGraveyardOutcome(state, pending.targetId, pending.effect, cmd.auraHostId);
    state.events.push(event('aura_host_resolved', {
      playerId: cmd.playerId, cardId: pending.cardId, objectId: pending.targetId,
      auraHostId: cmd.auraHostId, auraHostIsPlayer: hostIsPlayer,
      sourceCardId: pending.sourceCardId ?? null,
    }));
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekująca decyzja „put a multicolored creature from your hand onto the
  // battlefield" (Dragon Arch): gracz wybiera stwora z ręki albo nic („you may").
  if (state.pendingHandCreature) {
    const pending = state.pendingHandCreature;
    if (cmd.type !== 'resolve_hand_creature') return reject('hand_creature_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('hand_creature_not_your_decision');
    const before = state.events.length;
    if (cmd.targetId != null) {
      if (!pending.candidateIds.includes(cmd.targetId)) return reject('illegal_hand_creature_target');
      const card = state.objects.get(cmd.targetId);
      if (!card || card.zone !== 'hand' || card.controllerId !== pending.playerId) return reject('illegal_hand_creature_target');
      if (queueRiotEntry(state, card, { entryKind: 'hand_creature', handCreaturePending: pending,
        restorePriorityTo: pending.restorePriorityTo })) {
        state.pendingHandCreature = null;
        return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
      }
      enterChosenHandCreature(state, cmd.targetId, pending);
    } else {
      state.events.push(event('hand_creature_choice_resolved', { playerId: pending.playerId, putCreature: false, sourceCardId: pending.sourceCardId ?? null }));
    }
    state.pendingHandCreature = null;
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekująca decyzja devour (CR 702.82, Gorger Wurm): kontroler sekwencyjnie
  // poświęca swoje INNE stwory — każdy resolve_devour_choice{targetId}
  // poświęca i dokłada counters liczników +1/+1 na źródło; { done: true }
  // kończy („any number" — także zero). Blokuje grę (po jednej na wpis, jak
  // pendingBackups).
  if (state.pendingDevours.length > 0) {
    const pending = state.pendingDevours[0];
    if (cmd.type !== 'resolve_devour_choice') return reject('devour_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('devour_not_your_decision');
    const before = state.events.length;
    const sourceCardId = state.objects.get(pending.sourceId)?.cardId ?? null;
    if (cmd.done === true) {
      state.pendingDevours.shift();
      state.events.push(event('devour_choice_resolved', {
        playerId: cmd.playerId, sourceId: pending.sourceId, cardId: sourceCardId, done: true,
        remaining: state.pendingDevours.length,
      }));
      if (state.pendingDevours.length > 0) {
        state.turn.priorityPlayerId = state.pendingDevours[0].playerId;
      } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
    }
    if (!legalDevourCandidates(state, pending).includes(cmd.targetId)) return reject('illegal_devour_target');
    // M269 (błąd #5): devour pożera permanent przez poświęcenie — ta sama
    // wspólna strefa śmierci (licznik finality → wygnanie).
    // M272 (błąd #20): strefa śmierci trafia też do zdarzenia (CR 122.1h).
    const devourZone = deathZoneFor(state, state.objects.get(cmd.targetId));
    const moved = moveObjectDirectly(state, cmd.targetId, devourZone, `${devourZone === 'exile' ? 'exile' : 'grave'}-${state.objectSequence++}`);
    state.events.push(event('permanent_sacrificed', {
      fromId: cmd.targetId, objectId: moved.id, playerId: pending.playerId, object: moved, cardId: moved.cardId,
      devour: true, toZone: devourZone,
    }));
    // Liczniki lądują na źródle — o ile nie opuściło pola bitwy (np. triggerem
    // z poświęcenia); licznika nie można położyć na obiekcie w innej strefie.
    const source = state.objects.get(pending.sourceId);
    const applied = Boolean(source && source.zone === 'battlefield' && source.kind === 'creature');
    if (applied) addCounter(state, pending.sourceId, '+1/+1', pending.counters);
    let autoClosed = false;
    // Poświęcenie ostatniego kandydata zamyka decyzję automatycznie — gracz
    // nie może poświęcić więcej, a wisząca decyzja bez wariantów byłaby ślepa
    // (oferta done, którego wykonanie odrzuciłby auto-skip z pustą kolejką).
    if (legalDevourCandidates(state, pending).length === 0) {
      state.pendingDevours.shift();
      autoClosed = true;
      if (state.pendingDevours.length > 0) {
        state.turn.priorityPlayerId = state.pendingDevours[0].playerId;
      } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
    }
    state.events.push(event('devour_choice_resolved', {
      playerId: cmd.playerId, sourceId: pending.sourceId, cardId: sourceCardId,
      targetId: cmd.targetId, targetCardId: moved.cardId, counters: pending.counters,
      applied, done: autoClosed, autoClosed, remaining: state.pendingDevours.length,
    }));
    // Decyzja pozostaje otwarta wyłącznie, gdy są jeszcze kandydaci —
    // priorytet bez zmian, wpis kolejki zostaje do jawnego done.
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekująca decyzja endure (TDM — Kin-Tree Nurturer): N liczników +1/+1
  // na źródle ALBO token Spirit N/N biały. Liczniki są legalne tylko, gdy
  // źródło wciąż jest stworem na polu bitwy (licznika nie można położyć na
  // obiekcie w innej strefie); token jest legalny zawsze.
  if (state.pendingEndures.length > 0) {
    const pending = state.pendingEndures[0];
    if (cmd.type !== 'resolve_endure_choice') return reject('endure_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('endure_not_your_decision');
    const source = state.objects.get(pending.sourceId);
    const countersLegal = Boolean(source && source.zone === 'battlefield' && source.kind === 'creature');
    if (cmd.mode !== 'counters' && cmd.mode !== 'token') return reject('illegal_endure_choice');
    if (cmd.mode === 'counters' && !countersLegal) return reject('illegal_endure_choice');
    const before = state.events.length;
    let tokenId = null;
    if (cmd.mode === 'counters') {
      addCounter(state, pending.sourceId, '+1/+1', pending.counters);
    } else {
      const token = createBattlefieldToken(state, pending.playerId, {
        cardId: 'token_spirit', name: 'Spirit', kind: 'creature',
        power: pending.counters, toughness: pending.counters,
        colors: ['W'], types: ['Creature'], subtypes: ['Spirit'],
      });
      tokenId = token.id;
    }
    state.pendingEndures.shift();
    state.events.push(event('endure_choice_resolved', {
      playerId: cmd.playerId, sourceId: pending.sourceId, cardId: source?.cardId ?? null,
      mode: cmd.mode, counters: pending.counters, tokenId,
      remaining: state.pendingEndures.length,
    }));
    if (state.pendingEndures.length > 0) {
      state.turn.priorityPlayerId = state.pendingEndures[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekujący wybór celu triggera delirium (Fear of Burning Alive):
  // kontroler triggera wybiera stwora poszkodowanego gracza; źródło zadaje
  // mu obrażenia równe obrażeniom, które odpaliły trigger (snapshot amount).
  // Same obrażenia zadaje generyczna ścieżka dealNonCombatDamage, więc
  // respektują ochronę, tarcze, infect i lifelink źródła (CR 702.15/16a/90).
  if (state.pendingDeliriumTargets.length > 0) {
    const pending = state.pendingDeliriumTargets[0];
    if (cmd.type !== 'resolve_delirium_target') return reject('delirium_target_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('delirium_target_not_your_decision');
    if (!legalDeliriumTargetCandidates(state, pending).includes(cmd.targetId)) return reject('illegal_delirium_target');
    const before = state.events.length;
    // M359 (CR 603.3): decyzja NIE zadaje obrażeń — trigger ze snapshotem
    // obrażeń i wybranym celem idzie na STOS (okno odpowiedzi jak każdy
    // trigger, T6); obrażenia zadaje rozstrzygnięcie (znacznik deliriumDamage
    // w resolveTriggerEntry) po re-walidacji celu i intervening-if (CR
    // 603.4/207.2c). Same obrażenia zadaje generyczna ścieżka
    // dealNonCombatDamage, więc respektują ochronę, tarcze, infect
    // i lifelink źródła (CR 702.15/16a/90).
    const liveDelirium = state.objects.get(pending.sourceId);
    const deliriumSource = (liveDelirium && liveDelirium.zone === 'battlefield' ? liveDelirium : null)
      ?? Object.freeze({
        id: pending.sourceId, controllerId: pending.playerId,
        cardId: pending.sourceCardId ?? null,
      });
    queueTriggerToStack(state,
      { type: 'triggered', trigger: { event: 'noncombat_damage_to_opponent', delirium: true }, effect: [] },
      deliriumSource, [cmd.targetId], [],
      {
        deliriumDamage: Object.freeze({
          amount: pending.amount ?? 0, opponentId: pending.opponentId ?? null,
          controllerId: pending.playerId,
        }),
      });
    state.pendingDeliriumTargets.shift();
    state.events.push(event('delirium_target_resolved', {
      playerId: cmd.playerId, sourceId: pending.sourceId,
      cardId: state.objects.get(pending.sourceId)?.cardId ?? null,
      targetId: cmd.targetId, targetCardId: state.objects.get(cmd.targetId)?.cardId ?? null,
      amount: pending.amount, onStack: true, remaining: state.pendingDeliriumTargets.length,
    }));
    if (state.pendingDeliriumTargets.length > 0) {
      state.turn.priorityPlayerId = state.pendingDeliriumTargets[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekujący wybór celu mentora (CR 702.134, Boros Challenger): kontroler
  // wskazuje atakującego stwora o mniejszej sile — CEL dostaje licznik +1/+1.
  // Siła porównywana dynamicznie przy rozstrzygnięciu (intervening — cel
  // mógł urosnąć albo źródło zniknąć; wtedy liczy się snapshot z odpalenia).
  if (state.pendingMentorTargets.length > 0) {
    const pending = state.pendingMentorTargets[0];
    if (cmd.type !== 'resolve_mentor_target') return reject('mentor_target_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('mentor_target_not_your_decision');
    if (!legalMentorCandidates(state, pending).includes(cmd.targetId)) return reject('illegal_mentor_target');
    const before = state.events.length;
    // M359 (CR 603.3): decyzja NIE kładzie licznika — trigger z wybranym
    // celem idzie na STOS (okno odpowiedzi jak każdy trigger, T6); licznik
    // kładzie rozstrzygnięcie (znacznik mentorCounter w resolveTriggerEntry)
    // po re-walidacji celu (CR 608.2b). Migawka siły źródła niesie efektywną
    // siłę z chwili odpalenia (LKI, gdy źródło zginie w odpowiedzi).
    const liveMentor = state.objects.get(pending.sourceId);
    const mentorSource = (liveMentor && liveMentor.zone === 'battlefield' ? liveMentor : null)
      ?? Object.freeze({
        id: pending.sourceId, controllerId: pending.playerId,
        cardId: pending.cardId ?? null, power: pending.sourcePower ?? 0,
      });
    queueTriggerToStack(state,
      { type: 'triggered', trigger: { event: 'mentor_attacks' }, effect: [] },
      mentorSource, [cmd.targetId], [],
      { mentorCounter: Object.freeze({ sourcePower: pending.sourcePower ?? 0 }) });
    state.pendingMentorTargets.shift();
    state.events.push(event('mentor_target_resolved', {
      playerId: cmd.playerId, sourceId: pending.sourceId,
      cardId: state.objects.get(pending.sourceId)?.cardId ?? pending.cardId ?? null,
      targetId: cmd.targetId, targetCardId: state.objects.get(cmd.targetId)?.cardId ?? null,
      onStack: true, remaining: state.pendingMentorTargets.length,
    }));
    if (state.pendingMentorTargets.length > 0) {
      state.turn.priorityPlayerId = state.pendingMentorTargets[0].playerId;
    } else if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Oczekująca decyzja „put any number of target creature cards from your
  // graveyard on top of your library" (Forever Young): sekwencyjny wybór —
  // { targetId } przenosi kartę na wierzch (ostatni wybór ląduje najwyżej),
  // { done: true } kończy i dokańcza wstrzymany czar (pendingSpell —
  // „Draw a card.").
  if (state.pendingGraveyardToTop) {
    const pending = state.pendingGraveyardToTop;
    if (cmd.type !== 'resolve_graveyard_top_choice') return reject('graveyard_top_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('graveyard_top_not_your_decision');
    const before = state.events.length;
    if (cmd.done === true) {
      state.pendingGraveyardToTop = null;
      state.events.push(event('graveyard_top_choice_resolved', { playerId: cmd.playerId, done: true }));
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      const resolvedEvents = state.events.slice(before);
      // Wstrzymany czar (Forever Young: „Draw a card." po przeniesieniach)
      // dokańcza swoje efekty po decyzji.
      if (state.pendingSpell) {
        const spellPending = state.pendingSpell;
        state.pendingSpell = null;
        resolvedEvents.push(...resumeSuspendedSpell(state, spellPending));
      }
      return accepted(state, cmd, { ok: true, events: resolvedEvents });
    }
    if (!graveyardToTopCandidates(state, pending.playerId, pending.filter).includes(cmd.targetId)) return reject('illegal_graveyard_top_target');
    const libId = `library-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, cmd.targetId, 'library', libId);
    // moveObjectDirectly dokłada na KONIEC zones.library (spód) — „on top of
    // your library" to pozycja przed pierwszą własną kartą od wierzchu
    // (dobranie bierze pierwszą własną). Pusta biblioteka: koniec = wierzch.
    const library = state.zones.library.filter((id) => id !== libId);
    const topIndex = library.findIndex((id) => state.objects.get(id)?.controllerId === pending.playerId);
    if (topIndex === -1) library.push(libId);
    else library.splice(topIndex, 0, libId);
    state.zones.library = library;
    // Batch 47 (Sequestered Stash): „put AN artifact card … on top" — JEDNA
    // karta konczy decyzje. Forever Young („any number") pyta dalej.
    const singlePick = pending.maxCards === 1;
    state.events.push(event('graveyard_top_choice_resolved', {
      playerId: cmd.playerId, targetId: cmd.targetId, movedId: libId,
      cardId: moved.cardId, done: singlePick,
    }));
    if (singlePick) {
      state.pendingGraveyardToTop = null;
      if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
        state.turn.priorityPlayerId = pending.restorePriorityTo;
      }
      const picked = state.events.slice(before);
      if (state.pendingSpell) {
        const spellPending = state.pendingSpell;
        state.pendingSpell = null;
        picked.push(...resumeSuspendedSpell(state, spellPending));
      }
      return accepted(state, cmd, { ok: true, events: picked });
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  // Prawo legend (CR 704.5j): state-based actions zakolejkowały wybór —
  // właściciel duplikatów wskazuje resolve_legend_choice{keepId}, który
  // legendarny permanent o danej nazwie ZOSTAJE; pozostałe idą do grobu.
  // „Dies" odpala się normalnie (obiekty przechodzą z pola bitwy do grobu,
  // CR 700.4) — zdarzenie object_moved dokłada scan triggerów w accepted().
  if (state.pendingLegendChoice) {
    const pending = state.pendingLegendChoice;
    if (cmd.type !== 'resolve_legend_choice') return reject('legend_choice_unresolved');
    if (cmd.playerId !== pending.playerId) return reject('legend_choice_not_your_decision');
    if (!pending.candidateIds.includes(cmd.keepId)) return reject('illegal_legend_choice');
    const before = state.events.length;
    const keptCardId = state.objects.get(cmd.keepId)?.cardId ?? null;
    const buriedIds = [];
    const buriedCardIds = [];
    for (const objectId of pending.candidateIds) {
      if (objectId === cmd.keepId) continue;
      // Finality counter (CR 122.1h): śmierć z prawa legend też jest śmiercią
      // — obiekt z finality idzie do exile zamiast do grobu.
      const doomed = state.objects.get(objectId);
      const toZone = deathZoneFor(state, doomed);
      const moved = moveObjectDirectly(state, objectId, toZone, `${toZone}-${state.objectSequence++}`);
      buriedIds.push(objectId);
      buriedCardIds.push(moved.cardId);
      state.events.push(event('object_moved', {
        fromId: objectId, object: moved, fromZone: 'battlefield', toZone, legendRule: true,
      }));
    }
    state.pendingLegendChoice = null;
    state.events.push(event('legend_rule_resolved', {
      playerId: cmd.playerId, name: pending.name,
      keepId: cmd.keepId, keepCardId: keptCardId, buriedIds, buriedCardIds,
    }));
    if (pending.restorePriorityTo && state.players.some((p) => p.id === pending.restorePriorityTo)) {
      state.turn.priorityPlayerId = pending.restorePriorityTo;
    }
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }
  if (cmd.playerId !== state.turn.priorityPlayerId) return reject('not_priority');

  if (cmd.type === 'pass_priority') {
    // Żaden pass nie może ominąć rozstrzygnięcia obrażeń combat — ALE tylko
    // przy PUSTYM stosie: instant/trigger w oknie combat_damage musi się
    // rozstrzygnąć passami (T6), zanim obrażenia zostaną zadane.
    // M172/C (CR 509.4): pojedynczy pass (obrońca → atakujący) jest legalny —
    // odrzucamy dopiero pass DOMYKAJĄCY pełną rundę (pominąłby obrażenia;
    // atakujący ma wtedy jedyną drogę turową: resolve_combat).
    // M255/F: zakaz dotyczy tylko AKTYWNEGO gracza — obrońca ma prawo
    // spasować (closingCombatPassBlocked), inaczej ślepa uliczka.
    if (closingCombatPassBlocked(state, cmd.playerId)) return reject('combat_unresolved');
    const current = state.players.findIndex((p) => p.id === state.turn.priorityPlayerId);
    const next = state.players[(current + 1) % state.players.length].id;
    state.turn.passes += 1;
    const events = [event('priority_passed', { playerId: cmd.playerId, nextPlayerId: next })];
    if (state.turn.passes >= state.players.length) {
      // Pełna runda passów: najpierw rozstrzygaj wierzchni czar stosu (LIFO),
      // dopiero przy pustym stosie przechodź dalej (CR 117.4).
      if (state.zones.stack.length > 0) {
        // CR 117.3b: po rozstrzygnięciu czaru priorytet należy do AKTYWNEGO
        // gracza. Ustawiamy go PRZED rozstrzygnięciem — triggery ETB czarów
        // permanentów odpalały się w rundzie passów (od T1), więc decyzje
        // kolejkowane przez nie (search/pay-or-sacrifice itd.) zapamiętywały
        // restorePriorityTo = ostatni passer zamiast aktywnego gracza.
        state.turn.priorityPlayerId = state.turn.activePlayerId;
        const resolution = resolveTopOfStack(state);
        events.push(...resolution);
        state.turn.passes = 0;
        // Rozstrzygnięty czar mógł stworzyć blokującą decyzję (surveil/scry/
        // clash w środku listy efektów — np. Curate, Release the Ants).
        // Właściciel decyzji przejął już priorytet w efekcie; nadpisanie go
        // aktywnym graczem zablokowałoby grę (posiadacz priorytetu nie miałby
        // żadnej legalnej komendy).
        if (!state.pendingScry && !state.pendingSurveil && !state.pendingRevealOrder && !state.pendingProliferate && !state.pendingModalTrigger && !state.pendingRiotChoice && !state.pendingLookTopN && !state.pendingSatyrLook && !state.pendingEpicExperiment && !state.pendingDamageTarget && !state.pendingRedirectChoice && !state.pendingFertileThicket && !state.pendingSpringbloom && !state.pendingIndex && !state.pendingOptionalDraw && !state.pendingDamageAssignment &&  state.pendingExploits.length === 0 && !state.pendingRevealExile && !state.pendingColorChoice && !state.pendingClash && !state.pendingSacrifice && !state.pendingDiscardChoice && !state.pendingHandTopChoice && !state.pendingLandTypeChoice && !state.pendingLibraryPlacement && !state.pendingSearchChoice && !state.pendingPayOrSacrifice && !state.pendingOptionalPay && !state.pendingCounterPay && !state.pendingWardPay && !state.pendingTriggerTargets.some((p) => triggerTargetDecisionPending(state, p)) && !state.pendingRedirectChoice && !state.pendingFertileThicket && !state.pendingSpringbloom && !state.pendingColorChoice && !state.pendingOptionalTrigger && !state.pendingMoonlitChoice && !state.pendingFoodChoice && !state.pendingAmass && !state.pendingDiscover && !state.pendingExplore && !state.pendingCraftExile && !state.pendingAuraHost && !state.pendingHandCreature && !state.pendingGraveyardToTop && state.pendingBackups.length === 0 && state.pendingDevours.length === 0 && state.pendingEndures.length === 0 && state.pendingDeliriumTargets.length === 0 && state.pendingMentorTargets.length === 0 && !state.pendingLegendChoice && !state.pendingEnterAsCopy && !state.pendingDestroyEquipment && !state.pendingOptionalSpellEffect && !state.pendingCopyTargets && !state.pendingOpponentTarget && !state.pendingRevealChoice && !state.pendingMadnessCast && !state.pendingGraveFreeCast && !state.pendingExileCast && !state.pendingDamageDivision && !state.pendingReplacementChoice) {
          state.turn.priorityPlayerId = state.turn.activePlayerId;
        }
      } else if (state.turn.step === 'combat_damage' && state.combat && state.combat.attackers.length > 0) {
        // M255/F: pełna runda passów w kroku obrażeń NIE domyka kroku —
        // obrażenia zadaje wyłącznie `resolve_combat` aktywnego gracza
        // (inaczej pass pomijałby damage: regresja M172/C). Priorytet wraca
        // do AKTYWNEGO gracza, a licznik passów ZOSTAJE domknięty, więc jego
        // pass jest nadal odrzucany (closingCombatPassBlocked) i jedyną
        // drogą jest resolve_combat. Przed poprawką obrońca nie miał ani
        // pass, ani resolve_combat — zostawał z samym `concede`.
        // M257 r4/A: wyjątek — walka bez atakujących nie ma obrażeń do
        // „pominięcia" (CR 510.1c); przechodzi ogólna ścieżka nextTurnStep.
        state.turn.priorityPlayerId = state.turn.activePlayerId;
        events.push(event('priority_passed', { playerId: cmd.playerId, nextPlayerId: state.turn.activePlayerId }));
      } else {
        const previousTurnNumber = state.turn.number;
        // Znalezisko J (właściciel, 2026-09-17 — Ramroller „This creature
        // attacks each combat if able"): deklaracja atakujących jest akcją
        // turową (CR 508.1a) — runda passów jej nie pomija. Stwór wymuszony
        // (`mandatoryAttackerIds`: „attacks each combat if able" CR 508.1d
        // albo goad CR 701.15) MUSI atakować, więc przed wyjściem z kroku
        // deklarujemy MINIMALNY zestaw — same stwory wymuszone; te opcjonalne
        // zostają decyzją gracza, który właśnie spasował (świadomie z nich
        // zrezygnował). Wcześniej pass p1+p2 przechodził do blokowania bez
        // deklaracji i Ramroller zostawał w domu.
        if (state.turn.step === 'declare_attackers' && !state.combat) {
          const forced = mandatoryAttackerIds(state, state.turn.activePlayerId);
          if (forced.length > 0) {
            events.push(declareAttackers(state, state.turn.activePlayerId, forced, { pushToState: false, events }));
          }
        }
        // Batch60 („blocks if able", Timely Interference): lustro znaleziska J
        // po stronie obrońcy — runda passów nie pomija wymuszonych bloków.
        // Deklaracja komendą ZAWSZE wychodzi z kroku (declare_blockers
        // przechodzi do combat_damage), więc zastany declare_blockers z pustą
        // mapą = brak deklaracji; składamy minimalne pokrycie wymuszonych.
        if (state.turn.step === 'declare_blockers' && state.combat && (state.combat.blockers?.size ?? 0) === 0) {
          const defenderId = state.players.find((player) => player.id !== state.turn.activePlayerId).id;
          const forcedBlockers = mandatoryBlockerIds(state, defenderId);
          if (forcedBlockers.length > 0) {
            const assignments = minimalMandatoryBlocks(state, defenderId, forcedBlockers);
            if (assignments) {
              events.push(declareBlockers(state, defenderId, assignments, { pushToState: false }));
            }
          }
        }
        // D (CR 508.2): tędy przechodzi TYLKO combat_damage bez atakujących
        // (z atakującymi krok domyka resolve_combat — gałąź M255/F powyżej).
        // Taki pusty combat trzeba sprzątnąć, bo bramka oferty deklaracji
        // (`!state.combat`) czyta go w NASTĘPNEJ walce.
        // M360/B5: snapshot przed sprzątnięciem (okno ninjutsu w end_of_combat).
        if (state.turn.step === 'combat_damage') { rememberClosedCombat(state); state.combat = null; }
        // M359 (CR 514.3a): pełna runda passów przy pustym stosie WYCHODZI
        // z cleanupu w KOLEJNY cleanup (nie w następną turę), gdy w tym
        // cleanupie była aktywność stosu. Kolejny cleanup to TEN SAM krok
        // (step_advanced z tą samą nazwą — żaden skan triggerów nie słucha
        // cleanupu), z wyzerowanymi passami i priorytetem aktywnego gracza.
        // Stempel null = wejście w cleanup poza kanoniczną ścieżką (ręczny
        // jumpToStep w testach — silnik wchodzi tylko tędy, ze stemplem):
        // NIE zapętlamy na stęchłej historii sprzed wejścia. Bramka oferty
        // (cleanupPriorityOpen) celowo zostaje nad-wrażliwa (skan od 0),
        // żeby nigdy nie zamknąć priorytetu, który ma być otwarty.
        const cleanupLoop = state.turn.step === 'cleanup'
          && state.cleanupActivityFromEvent != null
          && (cleanupHadActivity(state) || (state.madnessQueue?.length ?? 0) > 0 || state.pendingMadnessCast);
        if (cleanupLoop) {
          state.turn.passes = 0;
          state.turn.priorityPlayerId = state.turn.activePlayerId;
        } else {
          state.turn = nextTurnStep(state.turn, state.players);
          // D (CR 508.2): wejście w bloki po rundzie passów — deklaruje OBROŃCA
          // (nieaktywny), jak w drodze przez starą komendę i ścieżkę M257.
          if (state.turn.step === 'declare_blockers') {
            state.turn.priorityPlayerId = state.players.find((p) => p.id !== state.turn.activePlayerId).id;
          }
        }
        events.push(event('step_advanced', { number: state.turn.number, phase: state.turn.phase, step: state.turn.step }));
        if (!cleanupLoop) {
          // CR 504.1: akcja turowa kroku dobierania — aktywny gracz dobiera
          // kartę SAM, bez decyzji i bez stosu (M101/A). Wykonujemy zaraz po
          // wejściu w krok, zanim ktokolwiek dostanie priorytet.
          events.push(...drawStepTurnBasedAction(state));
          // M257 r4/A (uwaga właściciela): „Deklaracja atakujących" bez
          // kreatur. CR 508.1: gdy aktywny gracz nie ma ŻADNEGO legalnego
          // atakującego, deklaracja jest pusta i AUTOMATYCZNA — decyzja nie
          // istnieje (dotąd generator wystawiał jedną komendę z pustym
          // zestawem, bo przy braku kandydatów ziarno deklaracji to [[]]). Auto-przejście przy
          // wejściu w krok, wzorzec auto-dobrania (CR 504.1): eventy lokalnie
          // (pushToState: false — kolejność logu), priorytet kroku blokujących
          // dla obrońcy (jak w drodze przez komendę).
          if (state.turn.step === 'declare_attackers'
              && !attackerSeedDeclarations(state, state.turn.activePlayerId)
                .some((attackerIds) => attackerIds.length > 0)) {
            events.push(declareAttackers(state, state.turn.activePlayerId, [], { pushToState: false, events }));
            const defenderId = state.players.find((player) => player.id !== state.turn.activePlayerId).id;
            state.turn = jumpToStep(state.turn, 'declare_blockers', defenderId);
            events.push(event('step_advanced', { number: state.turn.number, phase: state.turn.phase, step: state.turn.step }));
          }
        }
        // CR 500.4: „When a step or phase ends, any unused mana left in a
        // player's mana pool is lost" — czyli na końcu KAŻDEGO kroku i fazy
        // (od M10; wcześniej pula trzymała się do końca fazy, a przed M10
        // nadmiar many palił życie — „mana burn", dziś nieistniejący).
        // Sprawdzono wobec CR w audycie PR #93: silnik czyści pulę per krok
        // i per faza — zachowanie poprawne, poprawiono tylko numer reguły
        // (dawny odnośnik „CR 106.4” opisywał starą wersję przepisu).
        for (const player of state.players) {
          player.mana = 0;
          player.manaPool = {};
          // M214: pula many ograniczonej drukiem znika razem z resztą puli
          // (CR 500.4) — bez tego osierocone jednostki zalegałyby w księgowaniu.
          player.restrictedPool = {};
          player.purposeRestrictedPool = {};
          player.treasureMana = 0;
          // M201 (znalezisko #3): licznik many ograniczonej znika razem z pulą
          // (CR 500.4) — stały licznik blokowałby płatności w kolejnych krokach.
          player.artifactOnlyMana = 0;
        }
        if (state.turn.step === 'cleanup') {
          // M359: początek (kolejnego) cleanupu — aktywność liczy się od tej
          // chwili; własne akcje wejścia (limit ręki, CR 514.1) nie są
          // aktywnością stosu i pętli nie otwierają.
          state.cleanupActivityFromEvent = state.events.length;
          clearMarkedDamage(state);
          clearStatModifiers(state);
          // Awaken the Sleeper (CR): „Gain control of target creature until
          // end of turn" — w cleanup czasowa kontrola wygasa. Permanent wraca do
          // POPRZEDNIEGO kontrolera, nie zawsze do właściciela (CR 110.2: „A
          // permanent's controller is, by default, the player under whose control
          // it entered the battlefield." — np. stwór wskrzeszony z cudzego grobu).
          for (const object of [...state.objects.values()]) {
            if (object.zone !== 'battlefield' || object.tempControlUntilTurn == null) continue;
            const previousId = object.tempControlOwner ?? object.ownerId ?? object.controllerId;
            const updated = Object.freeze({
              ...object, controllerId: previousId,
              ...(object.controllerId !== previousId && object.suspendHasteController ? { suspendHasteController: null } : {}),
              tempControlUntilTurn: null, tempControlOwner: null,
            });
            state.objects.set(object.id, updated);
            if (object.controllerId === previousId) continue; // kontrola się nie zmieniła
            // Batch 77/E5: zdarzenie idzie też do zdarzeń KOMENDY — skan
            // triggerów (processTriggers) czyta tylko je, a „when you lose
            // control" (Ogre Geargrabber) wyzwala się właśnie tu (CR 514.2/514.3a).
            const reverted = event('control_changed', {
              objectId: object.id, cardId: object.cardId,
              controllerId: previousId, fromControllerId: object.controllerId,
              ...(previousId === (object.ownerId ?? previousId) ? { toOwner: true } : {}),
            });
            state.events.push(reverted);
            events.push(reverted);
          }
          // M67: flagi tury (Homicidal Brute „didn't attack this turn",
          // Guildsworn Prowler „wasn't blocking") — czyszczone w cleanup
          // razem z innymi znacznikami tury (CR 514.2).
          for (const object of state.objects.values()) {
            if (object.zone !== 'battlefield') continue;
            if (object.attackedThisTurn || object.isBlockingThisCombat) {
              const next = { ...object };
              if (next.attackedThisTurn) delete next.attackedThisTurn;
              if (next.isBlockingThisCombat) delete next.isBlockingThisCombat;
              state.objects.set(object.id, Object.freeze(next));
            }
          }
          // Prewencja obrażeń „this turn\" (Ethersworn Shieldmage) wygasa
          // w cleanup razem z grantami i modyfikatorami (CR 514.2).
          state.preventDamageThisTurn = [];
          state.preventCombatExceptEnchanted = false;
          // Batch60 (Revealing Wind): mgła „this turn" wygasa w cleanup (CR 514.2).
          state.preventAllCombatDamage = false;
          // Tarcze prewencji „this turn" (Withstand) wygasają w cleanup.
          state.damageShields = [];
          // Tarcze regeneracji (CR 701.19a — „this turn") wygasają w cleanup.
          state.regenerationShields = [];
          // Flaga „can't be regenerated this turn" (Rage of Purphoros) wygasa
          // w cleanup razem z tarczami regeneracji (oba są efektami trwałymi
          // do końca tury).
          state.cantBeRegeneratedThisTurn = [];
          // M177/A: znaczniki „exile zamiast śmierci” wygasają z końcem tury.
          state.exileIfDiesThisTurn = [];
          state.gainLifeIfDiesThisTurn = [];
          // Batch 59: „dealt damage … this turn" kończy się w cleanup (CR 514.2).
          state.damageSourcesThisTurn = [];
          // M158/Batch 39 (Invasion of the Giants III): rabat „this turn" wygasa.
          state.pendingSpellDiscounts = [];
          // CR 514.1 (limit ręki): w cleanup TYLKO AKTYWNY gracz odrzuca
          // nadmiar ponad maksymalny rozmiar ręki (zwykle 7). Poprzednio
          // pętla po WSZYSTKICH graczach zmuszała też nieaktywnego do
          // odrzucania — w MtG limit ręki sprawdzany jest wyłącznie w
          // cleanup aktywnego gracza (bug złotej odznaki). Wybór kart
          // należy do gracza — kolejkowana decyzja discard (purpose
          // 'hand_size'), która blokuje grę do resolve_discard_choice.
          const activePlayer = state.players.find((pl) => pl.id === state.turn.activePlayerId);
          if (activePlayer) {
            const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === activePlayer.id);
            if (handIds.length > 7) {
              state.pendingDiscardChoice = {
                playerId: activePlayer.id,
                count: handIds.length - 7,
                handIds,
                purpose: 'hand_size',
                sourceCardId: null,
                restorePriorityTo: state.turn.priorityPlayerId,
              };
              state.turn.priorityPlayerId = activePlayer.id;
              const required = event('discard_choice_required', {
                playerId: activePlayer.id, count: handIds.length - 7,
                cardIds: [...handIds], purpose: 'hand_size',
              });
              state.events.push(required);
              events.push(required);
              // Czekamy na decyzję PRZED przejściem do następnej tury.
              return accepted(state, cmd, { ok: true, events });
            }
          }
        }
        if (state.turn.number !== previousTurnNumber) {
          beginTurnStart(state, events);
        }
      }
    } else {
      state.turn.priorityPlayerId = next;
    }
    // Rozstrzygnięcie stosu (resolveTopOfStack) i beginTurn już dopisały swoje
    // zdarzenia do state.events — dokładamy TYLKO nowe (dedupe po referencji),
    // żeby zdarzenia efektów nie dublowały się w logu (T6: triggery rozstrzygają
    // się w tej komendzie, a ich efekty pushują bezpośrednio do state.events).
    state.events.push(...events.filter((e) => !state.events.includes(e)));
    return accepted(state, cmd, { ok: true, events });
  }

  if (cmd.type === 'play_land') {
    try {
      const e = playLand(state, cmd.playerId, cmd.objectId, { face: cmd.face === 'back' ? 'back' : 'front' });
      // Batch 46 (Manor Gate): „As this land enters, choose a color other
      // than green." Wybór jest częścią wejścia (CR 614.12 — efekt
      // zastępczy), więc kolejkujemy blokującą decyzję od razu po zagraniu.
      // Land na polu bitwy ma NOWE id (moveObjectDirectly) — bierzemy je ze
      // zdarzenia, nie z komendy (pułapka: stare id już nie istnieje).
      const playedId = e?.object?.id ?? e?.objectId ?? cmd.objectId;
      const played = state.objects.get(playedId);
      if (played?.chooseColor) {
        state.pendingColorChoice = {
          playerId: cmd.playerId,
          objectId: playedId,
          excludeColors: [...(played.chooseColor.exclude ?? [])],
          // A1 (znalezisko właściciela 2026-09-16, Manor Gate): cel wyboru
          // niesie pending — ląd z chooseColor wybiera kolor PRODUKOWANEJ
          // many ('mana'); 'protection' rezerwują aury (spells.js). Bez tego
          // UI zgadywało cel po pierwszym użyciu deskryptora („np. ochrona").
          purpose: 'mana',
          sourceCardId: played.cardId,
        };
        state.turn.priorityPlayerId = cmd.playerId;
        state.events.push(event('color_choice_required', {
          playerId: cmd.playerId, objectId: playedId, cardId: played.cardId,
          excludeColors: [...(played.chooseColor.exclude ?? [])],
        }));
        return accepted(state, cmd, { ok: true, events: [e, state.events[state.events.length - 1]] });
      }
      return accepted(state, cmd, { ok: true, events: [e] });
    } catch (error) {
      return reject(`illegal_land:${error.message}`);
    }
  }

  // M359 (CR 514.3): zamknięty cleanup (pusty stos, brak triggerów) nie daje
  // priorytetu — rzuty i aktywacje (łącznie z tapowaniem many) odrzucane.
  // Za bramkami decyzji (resolve_* powyżej) i przed akcjami z priorytetu.
  if (!cleanupPriorityOpen(state) && CLEANUP_LOCKED_COMMANDS.has(cmd.type)) {
    return reject('cleanup_no_priority');
  }
  if (cmd.type === 'tap_for_mana') {
    try {
      // F5b/rodz.: komenda nosi OPCJONALNY wybór koloru grantu aury
      // (`grantColor`) — bez niego aktywacja „two mana of any one color"
      // nie ma czego rozstrzygać (reject w tapLandForMana, L52).
      const events = tapLandForMana(state, cmd.playerId, cmd.objectId, { grantColor: cmd.grantColor ?? null });
      return accepted(state, cmd, { ok: true, events });
    } catch (error) {
      return reject(`illegal_mana_source:${error.message}`);
    }
  }

  if (cmd.type === 'plot_card') {
    try {
      const e = plotCard(state, cmd.playerId, cmd.objectId);
      return accepted(state, cmd, { ok: true, events: [e] });
    } catch (error) {
      return reject(`illegal_plot:${error.message}`);
    }
  }

  if (cmd.type === 'suspend_card') {
    try {
      const e = suspendCard(state, cmd.playerId, cmd.objectId);
      return accepted(state, cmd, { ok: true, events: [e] });
    } catch (error) {
      return reject(`illegal_suspend:${error.message}`);
    }
  }

  if (cmd.type === 'warp_card') {
    try {
      const e = warpCard(state, cmd.playerId, cmd.objectId);
      return accepted(state, cmd, { ok: true, events: [e] });
    } catch (error) {
      return reject(`illegal_warp:${error.message}`);
    }
  }

  // Manifest — obrót twarzą do góry (CR 701.40b): specjalna akcja, nie używa
  // stosu (jak morph). Tylko karta STWORA (manifestReady), za koszt many karty.
  if (cmd.type === 'turn_manifest_face_up') {
    const object = state.objects.get(cmd.objectId);
    if (!object || object.zone !== 'battlefield' || !object.faceDown || !object.manifestReady) {
      return reject('illegal_manifest_turn_up');
    }
    if (object.controllerId !== cmd.playerId) return reject('manifest_not_your_permanent');
    const cardId = object.cardId;
    const cost = object.manifestTurnUpCost ?? 0;
    const purpose = turnFaceUpManaPurpose();
    if (producibleMana(state, cmd.playerId, null, purpose, coloredPipsOf(cardId, 0)) < cost) return reject('manifest_turn_up_insufficient_mana');
    if (!canPayColoredCost(state, cmd.playerId, coloredPipsOf(cardId, 0), null, purpose)) return reject('manifest_turn_up_no_colored_source');
    const before = state.events.length;
    spendMana(state, cmd.playerId, cost, coloredPipsOf(cardId, 0), purpose);
    // M322 (audyt PR #102): znaczniki manifestu zdejmują się w `turnFaceUp`
    // — ten sam punkt zbierający co dla cloaka, więc żadna z dróg obrotu nie
    // może ich zgubić (wcześniej kasował je handler, czyli jeden z wołających).
    turnFaceUp(state, cmd.objectId);
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }

  // M315 — cloak: obrót twarzą do góry (CR 701.58b). Specjalna akcja:
  // bez stosu, niereagowalna, w każdym oknie priorytetu. Walidacja
  // tożsama z ofertą (L48). Po obrocie permanent traci ward {2} i resztę
  // śladów zakrycia — sprząta je punkt zbierający `turnFaceUp` (M322), bo do
  // odsłonięcia prowadzą dwie procedury: koszt karty (701.58b) i koszt
  // morpha/disguise (701.58c/d).
  if (cmd.type === 'turn_cloak_face_up') {
    const object = state.objects.get(cmd.objectId);
    if (!object || object.zone !== 'battlefield' || !object.faceDown || !object.cloakReady) {
      return reject('illegal_cloak_turn_up');
    }
    if (object.controllerId !== cmd.playerId) return reject('cloak_not_your_permanent');
    const cardId = object.cardId;
    const cost = object.cloakTurnUpCost ?? 0;
    const purpose = turnFaceUpManaPurpose();
    if (producibleMana(state, cmd.playerId, null, purpose, coloredPipsOf(cardId, 0)) < cost) return reject('cloak_turn_up_insufficient_mana');
    if (!canPayColoredCost(state, cmd.playerId, coloredPipsOf(cardId, 0), null, purpose)) return reject('cloak_turn_up_no_colored_source');
    const before = state.events.length;
    spendMana(state, cmd.playerId, cost, coloredPipsOf(cardId, 0), purpose);
    // M319/NA1: numer kopii zakrycia znika razem z zakryciem — face-up karta
    // nie ma nosić „(Cloak N)" ani liczyć się do numeracji kolejnych cloaków.
    // M322: kasację śladów zakrycia przejmuje punkt zbierający `turnFaceUp`
    // (obrót zdolnością morpha szedł obok handera i zostawiał ward {2} na
    // face-up permanencie).
    turnFaceUp(state, cmd.objectId);
    return accepted(state, cmd, { ok: true, events: state.events.slice(before) });
  }

  if (cmd.type === 'cast_permanent') {
    try {
      // CR 702.66 (Delve, Batch 57/B4): permanent z delve deklaruje rzut bez
      // wyboru liczby kart — tę decyzję kolej­kuje `declareDelveCast`
      // (`pendingDelveExile` → `resolve_delve_exile`), a właściwy rzut (z już
      // wybranymi kartami w `delveExileIds`) idzie tą samą ścieżką co zwykły.
      const delveObject = state.objects.get(cmd.objectId);
      // Limit 0 (pusty grób / brak części generycznej w koszcie całkowitym) NIE
      // otwiera decyzji: wygnanie jest opcjonalne (CR 702.66a), a wybór bez
      // alternatywy domyka się sam — rzut idzie zwykłą ścieżką za pełny koszt
      // (audyt PR #130, znalezisko A).
      if (delveObject?.delve && cmd.delveExileIds == null
        && delveExileLimit(state, cmd.playerId, delveObject) > 0) {
        const before = state.events.length;
        const e = declareDelveCast(state, cmd.playerId, cmd.objectId, {
          kind: 'permanent',
          targets: cmd.targets ?? [],
          options: {
            faceDown: Boolean(cmd.faceDown),
            phyrexianPayWithLife: cmd.phyrexianPayWithLife ?? 0,
            exileTargetId: cmd.exileTargetId ?? null,
            kicked: Boolean(cmd.kicked),
            offspring: Boolean(cmd.offspring),
            treasureAlt: Boolean(cmd.treasureAlt),
            surgeCast: Boolean(cmd.surgeCast),
          },
        });
        const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
        return accepted(state, cmd, { ok: true, events });
      }
      // Czary aur (bestow CR 702.103 oraz czyste aury CR 303.4): ten sam typ
      // komendy z wariantem — karta idzie na STOS jako czar aury z celem-
      // stworem (rozstrzyga się po rundzie passów jak każdy czar). Czystą
      // aurę rozpoznajemy po deskryptorze `aura` jej obiektu. Bez wariantu
      // zwykła ścieżka permanentu.
      if (cmd.bestow || state.objects.get(cmd.objectId)?.aura) {
        const before = state.events.length;
        const e = castAuraSpell(state, cmd.playerId, cmd.objectId, { targetId: cmd.targets?.[0], bestow: Boolean(cmd.bestow), surgeCast: Boolean(cmd.surgeCast) });
        const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
        return accepted(state, cmd, { ok: true, events });
      }
      const before = state.events.length;
      const e = castPermanent(state, cmd.playerId, cmd.objectId, {
        faceDown: Boolean(cmd.faceDown),
        phyrexianPayWithLife: cmd.phyrexianPayWithLife ?? 0,
        exileTargetId: cmd.exileTargetId ?? null,
        kicked: Boolean(cmd.kicked),
        offspring: Boolean(cmd.offspring),
        treasureAlt: Boolean(cmd.treasureAlt),
        surgeCast: Boolean(cmd.surgeCast),
        delveExileIds: cmd.delveExileIds ?? null,
        // Batch 69 (Convoke): wybór stworów i kolorów płatności niesie komenda.
        convokePayments: cmd.convokePayments ?? null,
        // Batch 70 (Improvise, CR 702.126a): wybór tapniętych artefaktów.
        improvisePayments: cmd.improvisePayments ?? null,
        // Batch 70 (Magma Pummeler): X permanentu-czaru (CR 107.3a).
        xValue: cmd.xValue ?? 0,
      });
      // Zdarzenie główne (permanent_cast) pozostaje pierwsze; dokładamy
      // zdarzenia zagnieżdżone (np. counter_added przy wejściu z licznikiem).
      const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
      return accepted(state, cmd, { ok: true, events });
    } catch (error) {
      return reject(`illegal_cast:${error.message}`);
    }
  }

  if (cmd.type === 'cast_spell') {
    try {
      // Delve (CR 702.66) na czarze nie-permanencie: ta sama deklaracja co
      // w ścieżce `cast_permanent` (kartą z delve w tym katalogu jest stwór,
      // ale reguła jest generyczna — ADR 0002).
      const delveSpell = state.objects.get(cmd.objectId);
      // Limit 0 = brak decyzji (jak w `cast_permanent` — jedno źródło reguły).
      if (delveSpell?.delve && cmd.delveExileIds == null
        && delveExileLimit(state, cmd.playerId, delveSpell) > 0) {
        const beforeSkill = state.events.length;
        const e = declareDelveCast(state, cmd.playerId, cmd.objectId, {
          kind: 'spell',
          targets: cmd.targets ?? [],
          sacrificeTargetId: cmd.sacrificeTargetId ?? null,
          modeIndex: cmd.modeIndex ?? null,
          stunTargetId: cmd.stunTargetId ?? null,
          options: {
            buyback: cmd.buyback, payAltCost: cmd.payAltCost, xValue: cmd.xValue,
            phyrexianPayWithLife: cmd.phyrexianPayWithLife, kicked: Boolean(cmd.kicked),
            gifted: Boolean(cmd.gifted), giftRecipientId: cmd.giftRecipientId ?? null,
            kickerLandId: cmd.kickerLandId ?? null,
            damageDivision: cmd.damageDivision ?? null,
          },
        });
        const events = [e, ...state.events.slice(beforeSkill).filter((entry) => entry !== e)];
        return accepted(state, cmd, { ok: true, events });
      }
      // Zdarzenia zagnieżdżone rzutu (koszty dodatkowe — poświęcenie, exile,
      // produkcja many, triggery kosztów) MUSZĄ trafić do strumienia komendy:
      // accepted() skanuje result.events pod kątem triggerów dies/leaves.
      // Wcześniej tylko [e] — poświęcony kosztem stwór nie odpalał dies.
      const before = state.events.length;
      // Uwaga (audyt PR #93): `abilityWindowCast` NIE jest opcją tej komendy —
      // uprawnienie do rzutu z exile w oknie zdolności pochodzi wyłącznie z
      // `resolve_exile_cast`. Opcje idą obiektem (patrz CAST_SPELL_OPTIONS),
      // więc `kicked` (CR 702.33) ma nazwę, a nie trzynastą pozycję.
      const e = castSpell(state, cmd.playerId, cmd.objectId, cmd.targets, cmd.sacrificeTargetId, cmd.modeIndex, cmd.stunTargetId, {
        buyback: cmd.buyback, payAltCost: cmd.payAltCost, xValue: cmd.xValue,
        phyrexianPayWithLife: cmd.phyrexianPayWithLife, kicked: Boolean(cmd.kicked),
        // CR 702.117 (Surge, Batch 58/B1): koszt alternatywny niesie komenda
        // (jak kicked/gifted) — walidacja i płatność w `castSpell`.
        surgeCast: Boolean(cmd.surgeCast),
        // CR 702.174 (Gift): obietnica daru to dodatkowy koszt rzutu; odbiorcę
        // wskazuje się razem z kosztem (wariant komendy niesie jego id).
        gifted: Boolean(cmd.gifted), giftRecipientId: cmd.giftRecipientId ?? null,
        delveExileIds: cmd.delveExileIds ?? null,
        // CR 702.33a: ląd zwracany jako koszt kickera niemanowego.
        kickerLandId: cmd.kickerLandId ?? null,
        // CR 601.2d: podział obrażeń wybrany przy rzucie (Fiery Justice).
        damageDivision: cmd.damageDivision ?? null,
      });
      const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
      return accepted(state, cmd, { ok: true, events });
    } catch (error) {
      return reject(`illegal_spell:${error.message}`);
    }
  }

  if (cmd.type === 'cast_cleave') {
    try {
      const before = state.events.length;
      const e = castCleave(state, cmd.playerId, cmd.objectId, cmd.targets, cmd.sacrificeTargetId);
      const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
      return accepted(state, cmd, { ok: true, events });
    } catch (error) {
      return reject(`illegal_cleave:${error.message}`);
    }
  }

  if (cmd.type === 'cast_escape') {
    try {
      const before = state.events.length;
      const e = castEscape(state, cmd.playerId, cmd.objectId, cmd.targets);
      const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
      return accepted(state, cmd, { ok: true, events });
    } catch (error) {
      return reject(`illegal_escape:${error.message}`);
    }
  }

  if (cmd.type === 'cast_flashback') {
    try {
      const before = state.events.length;
      const e = castFlashback(state, cmd.playerId, cmd.objectId, cmd.targets);
      const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
      return accepted(state, cmd, { ok: true, events });
    } catch (error) {
      return reject(`illegal_flashback:${error.message}`);
    }
  }

  if (cmd.type === 'cast_adventure') {
    try {
      const before = state.events.length;
      const e = castAdventure(state, cmd.playerId, cmd.objectId, cmd.targets);
      const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
      return accepted(state, cmd, { ok: true, events });
    } catch (error) {
      return reject(`illegal_adventure:${error.message}`);
    }
  }

  if (cmd.type === 'cast_adventure_creature') {
    try {
      const before = state.events.length;
      const e = castAdventureCreature(state, cmd.playerId, cmd.objectId);
      const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
      return accepted(state, cmd, { ok: true, events });
    } catch (error) {
      return reject(`illegal_adventure_creature:${error.message}`);
    }
  }

  if (cmd.type === 'activate_ability') {
    try {
      // Ustalamy PRZED kosztem, bo Scion może zniknąć w jego trakcie.
      // Mana płacona wewnątrz innej decyzji nie jest osobnym checkpointem.
      const source = state.objects.get(cmd.objectId);
      const ability = source && activatableAbilities(state, source)[cmd.abilityIndex];
      const standaloneManaActivation = manaGeneratingCommandFor(state, cmd, cmd.playerId)
        && !firstPendingDecision(state) && !state.pendingSpell && !state.pendingAbilityActivation
        && !ability?.cost?.discardCard && !ability?.cost?.discardCards;
      const before = state.events.length;
      const e = activateAbility(state, cmd.playerId, cmd.objectId, cmd.abilityIndex, cmd.attackerId, cmd.targets, cmd.xValue, cmd.crewCreatureIds, cmd.tapCreatureId, cmd.tapOtherCreatureId, cmd.sacrificeLandId, undefined, cmd.grantedFromEquipment, cmd.tapArtifactIds, { tapPermanentCostId: cmd.tapPermanentCostId, sacrificeCreatureIds: cmd.sacrificeCreatureIds, sacrificeCreatureId: cmd.sacrificeCreatureId });
      const events = [e, ...state.events.slice(before).filter((entry) => entry !== e)];
      return accepted(state, cmd, { ok: true, events }, standaloneManaActivation);
    } catch (error) {
      return reject(`illegal_ability:${error.message}`);
    }
  }

  if (cmd.type === 'declare_attackers') {
    // D (znalezisko testera, CR 508.2): po deklaracji priorytet dostaje
    // AKTYWNY gracz i następuje pełna runda priorytetów W TYM kroku
    // (precedens M172/C dla 509.4) — dotąd skok od razu do bloków kasował
    // obrońcy okno „gdy Bot mnie zaatakuje”. Re-deklaracja odrzucana
    // (oferta też zniknęła — bramka `!state.combat` przy ofercie).
    if (state.combat) return reject('attackers_already_declared');
    try {
      const tapEvents = [];
      const e = declareAttackers(state, cmd.playerId, cmd.attackerIds, { events: tapEvents });
      state.turn.priorityPlayerId = cmd.playerId;
      // Kolejność jak w logu: najpierw tapnięcia atakujących, potem deklaracja.
      return accepted(state, cmd, { ok: true, events: [...tapEvents, e] });
    } catch (error) {
      return reject(`illegal_attackers:${error.message}`);
    }
  }

  if (cmd.type === 'declare_blockers') {
    // CR: deklaracja bloków następuje po rozstrzygnięciu stosu — przy
    // triggerach/czarach na stosie nie można blokować (T6).
    if (state.zones.stack.length > 0) return reject('stack_not_empty');
    try {
      const e = declareBlockers(state, cmd.playerId, cmd.assignments ?? {});
      // M172/C (uwaga właściciela, CR 509.2 — sprostowanie G2 w audycie PR #121,
      // cytowane 509.4 to dziś „put onto battlefield blocking", L143): po
      // deklaracji bloków gracze dostają OKNO ODPOWIEDZI, zanim padną obrażenia
      // — priorytet najpierw
      // dla OBROŃCY (on właśnie zamknął deklaracje i chce reagować:
      // Dawntreader Elk, pumpy, prewencje). Dotąd priorytet szedł od razu
      // do atakującego, który natychmiast brał resolve_combat — obrońca
      // nie miał ŻADNEGO okna między blokami a obrażeniami.
      state.turn = jumpToStep(state.turn, 'combat_damage', cmd.playerId);
      const step = event('step_advanced', { number: state.turn.number, phase: state.turn.phase, step: state.turn.step });
      state.events.push(step);
      return accepted(state, cmd, { ok: true, events: [e, step] });
    } catch (error) {
      return reject(`illegal_blockers:${error.message}`);
    }
  }

  if (cmd.type === 'resolve_combat') {
    // CR: obrażenia bojowe po rozstrzygnięciu stosu (instanty w odpowiedzi
    // na bloki muszą się rozstrzygnąć najpierw — T6).
    if (state.zones.stack.length > 0) return reject('stack_not_empty');
    if (state.turn.step !== 'combat_damage' || state.turn.priorityPlayerId !== cmd.playerId) return reject('wrong_combat_timing');
    if (state.turn.activePlayerId !== cmd.playerId) return reject('not_active_player');
    try {
      // M360/B3: drugi resolve po fladze robi TYLKO przebieg zwykły (CR 510.4).
      const isSecondPass = state.pendingCombatSecondPass != null;
      const e = isSecondPass
        ? resolveCombatDamage(state, cmd.defendingPlayerId, { secondPass: true, pass: false, resumeFrom: 0 })
        : resolveCombatDamage(state, cmd.defendingPlayerId);
      if (isSecondPass) state.pendingCombatSecondPass = null;
      if (state.pendingReplacementChoice || state.pendingDamageAssignment) return accepted(state, cmd, {ok:true,events:e});
      // Pierwszy krok zrobiony — krok się NIE zmienia, gra wraca do priorytetu (CR 510.3).
      if (state.pendingCombatSecondPass) return accepted(state, cmd, { ok: true, events: e });
      // CR 104.1 (patrz processTriggers): obrażenia mogły przed chwilą
      // zakończyć grę — wtedy krok nie posuwa się dalej.
      if (state.status === 'active') {
        state.turn = jumpToStep(state.turn, 'end_of_combat', state.turn.activePlayerId);
        const step = event('step_advanced', { number: state.turn.number, phase: state.turn.phase, step: state.turn.step });
        state.events.push(step);
        e.push(step);
      }
      return accepted(state, cmd, { ok: true, events: e });
    } catch (error) {
      return reject(`illegal_combat:${error.message}`);
    }
  }

  // M202/odznaka #3 (CR 616.1): wybór efektu zastępczego we frame B4b
  // (tarcza/regeneracja/umbra, APNAP, kontynuacje resolution i walki).
  if (state.pendingReplacementChoice) {
    if (cmd.type !== 'resolve_replacement_choice') return reject('replacement_choice_unresolved');
    if (cmd.playerId !== state.pendingReplacementChoice.playerId) return reject('replacement_choice_not_your_decision');
    if (state.pendingReplacementChoice.frame) {
      const pending = state.pendingReplacementChoice;
      if (!pending.options.includes(cmd.choice)) return reject('illegal_replacement_choice');
      const before = state.events.length;
      const continuations = chooseDestructionReplacement(state, cmd.choice);
      state.events.push(event('replacement_choice_resolved', { playerId:cmd.playerId,
        objectId:pending.objectId,cardId:pending.cardId,choice:cmd.choice }));
      for (const item of continuations ?? []) {
        if (state.pendingReplacementChoice) { state.pendingReplacementChoice.continuations.push(item); continue; }
        if (item.combatResume || item.combatFinish) {
          if (item.combatResume) resolveCombatDamage(state,item.combatResume.defendingPlayerId,item.combatResume);
          // M360/B3: wznowienie spomiędzy przebiegów przy splicie stawia flagę
          // drugiego kroku (CR 510.4) — skok dopiero po drugim resolve_combat.
          if (!state.pendingReplacementChoice && !state.pendingDamageAssignment && !state.pendingCombatSecondPass) {
            state.turn=jumpToStep(state.turn,'end_of_combat',state.turn.activePlayerId);
            state.events.push(event('step_advanced',{number:state.turn.number,phase:state.turn.phase,step:state.turn.step}));
          }
        } else if (item.completion) {
          const c=item.completion;
          if(c.spell) {
            finishPendingSpell(state,c.entryId,[]);
            const last=state.events.at(-1); if(c.event?.modal && last?.type==='spell_resolved') state.events[state.events.length-1]=Object.freeze({...last,...c.event});
          } else {
            state.zones.stack=state.zones.stack.filter(id=>id!==c.entryId);state.objects.delete(c.entryId);
            state.events.push(c.event);
          }
        } else applyEffect(state,item.effect,item.sourceObject,item.targets,item.context);
      }
      if (!state.pendingReplacementChoice && state.pendingSpell) {
        const tail=state.pendingSpell;state.pendingSpell=null;resumeSuspendedSpell(state, tail);
      }
      return accepted(state,cmd,{ok:true,events:state.events.slice(before)});
    }
    // F4 (audyt PR106): legacy gałąź bez frame nie ma producenta (ostatni —
    // stara SBA — usunięty w B4b) i została skasowana. Taki stan to błąd
    // wewnętrzny, nie legalna decyzja — nie przepuszczamy dalej.
    throw new Error('pendingReplacementChoice bez frame (błąd wewnętrzny)');
  }

  // M66 (R): rozdzielanie obrażeń combat (CR 510.1c/d) — decyzja atakującego.
  // Walidacja względem ŻYWEGO stanu (bloker mógł zginąć/dostać buffa między
  // kolejką a decyzją); reszta przebiegu (i drugi pass) wznawia się przez
  // resolveCombatDamage z resume.
  if (state.pendingDamageAssignment) {
    if (cmd.type !== 'resolve_damage_assignment') return reject('damage_assignment_unresolved');
    if (cmd.playerId !== state.pendingDamageAssignment.playerId) return reject('damage_assignment_not_your_decision');
    const pending = state.pendingDamageAssignment;
    const submitted = cmd.assignments ?? {};
    // W3 (CR 510.1c/d): kluczami przydziału są ATAKUJĄCY (blokerzy jako cele)
    // albo — przy role 'blocker' — BLOKERZY (atakujący jako cele). Walidacja
    // musi być po tej samej stronie co decyzja (L48: oferta == walidacja).
    const isBlockerRole = pending.role === 'blocker';
    // W4 (CR 510.1/510.2): wszystkie przydziały ogłasza się PRZED zadaniem
    // obrażeń, więc przebieg zbiera kolejne decyzje i niesie je razem —
    // wcześniejsze wybory gracza nie mogą zostać zastąpione domyślnymi.
    // Brak wpisu dla źródła TEJ decyzji = akceptacja wariantu domyślnego, czyli
    // dokładnie tego, który niesie oferta w legalCommands (L48: oferta ==
    // walidacja). Bez tego przebieg pytałby w kółko o tę samą decyzję, a pusta
    // mapa jest legalną komendą protokołu, nie zawieszeniem.
    const sourceId = isBlockerRole ? pending.blockerId : pending.attackerId;
    const filled = { ...submitted };
    if (sourceId && filled[sourceId] === undefined) {
      const offered = buildDefaultDamageAssignments(state)[sourceId];
      if (offered) filled[sourceId] = offered;
    }
    const assignments = { ...(pending.assignmentsSoFar ?? {}), ...filled };
    for (const sourceId of Object.keys(submitted)) {
      // W5 (CR 510.1e/702.19b): sprawdza się CAŁY przydział kroku, więc
      // walidator trample widzi mapę wszystkich przydziałów i przebieg.
      const err = isBlockerRole
        ? validateBlockerDamageAssignment(state, sourceId, submitted[sourceId])
        : validateDamageAssignment(state, sourceId, submitted[sourceId], { assignments, pass: pending.pass });
      if (err) return reject(`illegal_damage_assignment:${err}`);
    }
    state.pendingDamageAssignment = null;
    try {
      const e = resolveCombatDamage(state, pending.defendingPlayerId, {
        pass: pending.pass, resumeFrom: pending.resumeFrom, assignments, phase: pending.phase,
        // M360/B3: wznowienie decyzji z drugiego kroku (CR 510.4) — zwykły
        // przebieg wykonuje się od razu, bez stawiania flagi od nowa.
        secondPass: pending.secondPass,
      });
      const resolved = event('damage_assignment_resolved', { playerId: pending.playerId });
      state.events.push(resolved);
      e.push(resolved);
      // Drugi pass mógł zakolejkować kolejną decyzję — kroku wtedy nie zmieniamy.
      if (state.pendingDamageAssignment || state.pendingReplacementChoice) return accepted(state, cmd, { ok: true, events: e });
      // M360/B3: przy splicie (CR 510.4/510.3) zwykły przebieg czeka na drugi
      // resolve_combat — krok stoi, wraca priorytet.
      if (state.pendingCombatSecondPass) return accepted(state, cmd, { ok: true, events: e });
      state.turn = jumpToStep(state.turn, 'end_of_combat', state.turn.activePlayerId);
      const step = event('step_advanced', { number: state.turn.number, phase: state.turn.phase, step: state.turn.step });
      state.events.push(step);
      e.push(step);
      return accepted(state, cmd, { ok: true, events: e });
    } catch (error) {
      return reject(`illegal_damage_assignment:${error.message}`);
    }
  }

  if (cmd.type === 'draw_card') {
    if (state.turn.step !== 'draw' || state.turn.activePlayerId !== cmd.playerId) return reject('wrong_timing');
    // CR 103.8a: pierwsza tura gry — aktywny gracz (startujący) nie dobiera.
    if (state.turn.number === 1 && state.turn.activePlayerId === state.starterId) {
      return reject('first_turn_no_draw');
    }
    // Akcja turowa: dokładnie jedno dobranie w kroku draw; znacznik znika
    // przy przejściu kroku, bo automat buduje nowy obiekt turn.
    // M101/A: normalnie dobranie wykonuje się SAMO przy wejściu w krok
    // (drawStepTurnBasedAction), więc ta komenda zwykle zastaje drawnInStep.
    // Zostaje w protokole dla zgodności replayów sprzed zmiany.
    if (state.turn.drawnInStep) return reject('already_drew');
    const result = performDrawStepDraw(state, cmd.playerId, cmd.objectId);
    if (!result.ok) return reject(result.reason);
    return accepted(state, cmd, { ok: true, events: result.events });
  }

  if (cmd.type === 'move_object') {
    const object = state.objects.get(cmd.objectId);
    if (!object || object.controllerId !== cmd.playerId || !state.zones[object.zone].includes(object.id)) return reject('illegal_move');
    try { assertZone(cmd.toZone); } catch { return reject('invalid_zone'); }
    const newId = cmd.newObjectId;
    if (!newId || state.objects.has(newId)) return reject('invalid_object_id');
    state.zones[object.zone] = state.zones[object.zone].filter((id) => id !== object.id);
    state.zones[cmd.toZone].push(newId);
    const moved = Object.freeze({ ...object, id: newId, zone: cmd.toZone });
    state.objects.delete(object.id); state.objects.set(newId, moved);
    const e = event('object_moved', { fromId: object.id, object: moved, fromZone: object.zone, toZone: cmd.toZone });
    state.events.push(e);
    return accepted(state, cmd, { ok: true, events: [e] });
  }
  return reject('unsupported_command');
}

/**
 * M202/N4 (audyt PR #73): warianty kosztu dodatkowego ZAPISANEGO NA OBIEKCIE
 * („As an additional cost to cast this spell, exile a creature you control” —
 * Fear of Abduction; „…exile a creature card from your graveyard” — Makeshift
 * Mauler). Zwraca `null`, gdy karta takiego kosztu nie ma, albo listę celów
 * wygnania (pusta = koszt nieopłacalny, czaru nie da się rzucić — CR 601.2h).
 *
 * Jeden odczyt dla WSZYSTKICH gałęzi oferty `cast_permanent` (z ręki, z flash,
 * z impulsu). Dotąd każda gałąź liczyła sama, a dwie z trzech w ogóle nie
 * wiedziały o koszcie: oferta powstawała bez `exileTargetId`, a walidacja ją
 * odrzucała (klasa L48 — oferta ≠ walidacja; L41 — trzy kopie tej samej logiki).
 */
function exileAdditionalCostCandidates(state, playerId, object) {
  if (object?.additionalCost?.exileCreatureFromGraveyard) {
    return state.zones.graveyard.filter((oid) => {
      const candidate = state.objects.get(oid);
      return candidate?.zone === 'graveyard' && candidate.kind === 'creature'
        && candidate.controllerId === playerId;
    });
  }
  if (object?.additionalCost?.exileCreature) {
    return state.zones.battlefield.filter((oid) => {
      const candidate = state.objects.get(oid);
      return candidate?.zone === 'battlefield' && candidate.kind === 'creature'
        && candidate.controllerId === playerId;
    });
  }
  return null;
}

/**
 * Projektuje wyłącznie informacje dostępne danemu graczowi.
 *
 * `legalCommands` jest kompletnym kontraktem dla kontrolera: każda oferowana
 * komenda jest akceptowana przez `execute` (pilnuje tego test własnościowy).
 * Dla deklaracji combat oferta niesie ZIARNA (zgłoszenie G, 2026-11-05;
 * zgłoszenie F usunęło COMBAT_OPTION_CAP) — mandatory / wszyscy / single /
 * minus-jeden; dowolną legalną deklarację kontroler buduje z deskryptora
 * `combatDeclaration`, a pełną poprawność rozstrzyga walidacja w `execute`.
 */
/**
 * E6 (2026-09-20c): pula kandydatów na blokujących dla widoku BRONIĄCEGO.
 *
 * Widok niesie ją osobno od `options` decyzji: historycznie menu było
 * ograniczone capem i legalne pary bez wiersza wizarda były nieosiągalne
 * (CR 509.1a); po zgłoszeniu F (2026-11-05) pula kandydatów jest bez limitu
 * (wszyscy legalni per atakujący), a pełna legalność przypisań pozostaje po
 * stronie walidacji — pula zostaje jako bezpośrednie źródło wierszy wizarda. Pole jest wyłącznie tam, gdzie jest decyzja:
 * krok deklaracji bloków, walka zadeklarowana, stos pusty, gracz broniący,
 * bloki jeszcze niezadeklarowane (warunki lustrzane wobec `legalCommands`).
 */
function buildBlockerView(state, playerId) {
  if (state.turn?.step !== 'declare_blockers' || !state.combat) return null;
  if (state.combat.attackingPlayerId === playerId) return null;
  if ((state.combat.blockers?.size ?? 0) > 0) return null;
  if (state.zones.stack.length > 0) return null;
  const pool = blockCandidatePool(state, playerId);
  if (Object.keys(pool).length === 0) return null;
  // F14 (audyt PR #131, L48): ile razy wolno użyć blokera — silnik odrzuca
  // użycie ponad `blockSlotsFor` („can block an additional creature",
  // Cenn's Tactician), a wizard rysuje wiersze z PULI, więc bez tej liczby
  // nie odróżni legalnego podwójnego bloku od nielegalnego duplikatu i musi
  // czekać na odrzucenie komendy PO wysłaniu. Liczymy tylko dla blokerów
  // z puli (tania bramka: pole istnieje wyłącznie tam, gdzie jest decyzja).
  const slots = {};
  for (const blockerIds of Object.values(pool)) {
    for (const blockerId of blockerIds) {
      if (slots[blockerId] == null) slots[blockerId] = blockSlotsFor(state, state.objects.get(blockerId));
    }
  }
  return { pool, slots };
}

export function playerView(state, playerId) {
  if (!state.players.some((p) => p.id === playerId)) throw new Error('Nieznany gracz');
  // Wymogi blokowania liczone ze stanu RAZ na widok (nie per obiekt): poza walką
  // mapa jest pusta, więc koszt to jedno sprawdzenie `state.combat`.
  const mustBlockHosts = mustBlockHostCounts(state);
  const zones = {};
  for (const [zone, ids] of Object.entries(state.zones)) {
    zones[zone] = ids.map((id) => {
      const object = state.objects.get(id);
      if (['hand', 'library'].includes(zone) && object.controllerId !== playerId) return { id, controllerId: object.controllerId, hidden: true };
      // Przynależność talii jest jawna — karty ani ich kolejność nie.
      if (zone === 'library') return { id: object.id, controllerId: object.controllerId, hidden: true };
      // Własna ręka jest jawna dla właściciela: pełne dane do planowania
      // (koszt, statystyki, deskryptor czaru). Przeciwnik widzi wyłącznie licznik.
      if (zone === 'hand') {
        return {
          id: object.id, cardId: object.cardId, controllerId: object.controllerId, zone: object.zone,
          kind: object.kind, power: object.power, toughness: object.toughness, manaCost: object.manaCost, spell: object.spell,
          // PMSSB-32/A (klasa L1/M265): LINIA TYPÓW jest publicznym Oracle
          // (karta w ręce ma typy jawne dla właściciela) i planowanie z ręki jej
          // potrzebuje: bot odróżnia instant (rzucalny w każdym kroku, CR 307.5)
          // od sorcery/stwora (wyłącznie własna główna) po `types`, a `kind`
          // czaru to zawsze 'spell' — bez tego wpisu reguła E6/A1 („mana na
          // instant w cudzej turze") była w produkcji MARTWA, a restrykcje celu
          // (mana `spendOnly:artifact` pod artefakt z ręki) nie działały.
          types: [...(object.types ?? [])],
          // Deskryptory z Oracle karty nie są informacją ukrytą — UI/bot
          // planujące ruch ich potrzebują (jak morph przez object.morph).
          bestow: object.bestow ?? null, morph: object.morph ?? null,
          plot: object.plot ?? null, aura: object.aura ?? null, equipment: object.equipment ?? null,
          backup: object.backup ?? null,
          // M173/A (uwaga właściciela, Gray Slaad): deskryptor PRZYGODY to
          // publiczny Oracle — bez niego etykieta „Przygoda: … (koszt )"
          // była pusta, a bot nie znał treści czaru przygody (klasa L1).
          adventure: object.adventure ?? null,
          // M151: deskryptor suspend (koszt zawieszenia + liczniki czasu) — tak
          // jak `plot`, żeby etykieta akcji „Zawieś:" pokazała koszt (nie „?")
          // i poprawną odmianę liczby liczników. Suspend to publiczny Oracle.
          suspend: object.suspend ?? null,
          // M265 (Żywy Tester, worek-legend vs tarkir-wur seed 323): panel
          // pokazywał „Rzuć za warp: … (koszt ?)". Recydywa klasy L93/M151
          // w tej samej liście: KAŻDY deskryptor kosztu alternatywnego jest
          // publicznym Oracle (CR 601.2b) i musi dotrzeć do UI, inaczej
          // etykieta wariantu kłamie o cenie. Strażnik klasowy enumeruje
          // katalog: test/m265-hand-view-alt-cost-descriptors.test.js.
          warp: object.warp ?? null, surge: object.surge ?? null,
          kicker: object.kicker ?? null, treasureAltCost: object.treasureAltCost ?? null,
          // M355 (Gift, CR 702.174): dar jest PUBLICZNYM Oracle (jak kicker i
          // koszt alternatywny wyżej) — bez niego etykieta wariantu z
          // obietnicą nie umie nazwać daru (klasa L93/M265 w tej samej liście;
          // strażnik test/m265-hand-view-alt-cost-descriptors.test.js).
          gift: object.gift ?? null,
          // Kolory karty (publiczne) i fyryksyjskie symbole w koszcie —
          // bot planuje płatność „maną albo życiem" z widoku, nie z registry.
          colors: [...(object.colors ?? [])], phyrexianManaCost: object.phyrexianManaCost ?? 0,
          // Batch 77/E6 (CR 712.4): obie twarze karty dwustronnej są jawne dla
          // gracza, który może ją oglądać — UI pokazuje tył i nazywa zagranie
          // „jako ląd", bot wycenia ląd z cech TYŁU (nie frontu-stwora).
          ...(object.modalFaces?.back ? { modalBack: {
            cardId: object.modalFaces.back.cardId, kind: object.modalFaces.back.kind,
            types: [...(object.modalFaces.back.types ?? [])],
            entersTapped: Boolean(object.modalFaces.back.entersTapped),
          } } : {}),
        };
      }
      if (zone === 'battlefield') {
        // Batch60 (Revealing Wind): widz, który PRAWNIE obejrzał zakrytą kartę
        // („you may look at…"), pamięta jej tożsamość — widok
        // odsłania mu ją tak jak kontrolerowi. Dla pozostałych mgła wojny.
        const knowsFaceDown = ((state.faceDownKnownBy ?? {})[object.id] ?? []).includes(playerId);
        const entry = {
          id: object.id,
          // Face-down permanent ukrywa tożsamość przed przeciwnikiem (FoW);
          // kontroler zna swoją kartę.
          cardId: object.faceDown && object.controllerId !== playerId && !knowsFaceDown ? null : object.cardId,
          // M155 (audyt żywym testerem): tokeny (Treasure, Squirrel, Wizard...)
          // niosą JAWNĄ nazwę w `object.name` (cardId to `token_*` spoza
          // rejestru, więc nameOf(cardId) zwraca surowy id „token_squirrel").
          // Przekazujemy nazwę, żeby kafle i cele pokazywały „Squirrel" zamiast
          // „token_squirrel".
          // M180/Z2 (Żywy Tester): flaga isToken JAWNIE w widoku — render
          // rozpoznawał tokeny po `object.isToken`, którego playerView nie
          // wysyłał (tylko name) → etykiety celów wracały do surowego
          // „token_squirrel” przez session.nameOf(cardId). Klasa L1/ADR 0017.
          ...(object.isToken ? { isToken: true, name: object.name } : {}),
          // C (Jwari): kopia na KARCIE (enter-as-copy) też nosi nazwę celu —
          // bez tego kafel wracał do session.nameOf(cardId) („Jwari
          // Shapeshifter") i ścieżka M172/D („X (kopia N)") nie miała danych.
          ...(!object.isToken && object.copyNumber > 0 && object.name ? { name: object.name } : {}),
          // M172/D: numer kopii (publiczny) — warstwy nazw dopisują
          // „(kopia N)" przy celach, blokach i na kaflu.
          ...(object.copyNumber ? { copyNumber: object.copyNumber } : {}),
          controllerId: object.controllerId, zone: object.zone,
          // Audyt PR #171 F-4 (CR 108.3): właściciel każdego przejętego
          // permanentu (także ożywionego lądu lub stwora) jest informacją
          // publiczną — pozwala botowi i UI odróżnić zwrot do własnej ręki
          // od oddania karty przeciwnikowi.
          ...(object.ownerId != null && object.ownerId !== object.controllerId
            ? { ownerId: object.ownerId } : {}),
          kind: object.kind,
          power: effectivePower(object, state), toughness: effectiveToughness(object, state),
          ...(combatDamageByToughness(state, object) ? { combatDamageByToughness: true } : {}),
          powerModifier: object.powerModifier, toughnessModifier: object.toughnessModifier,
          tapped: object.tapped, summoningSickness: object.summoningSickness, damage: object.damage,
        };
        // CR 708.2: permanent ZAKRYTY jest dla przeciwnika bezimiennym stworem
        // 2/2 bez tekstu, podtypów, linii typów, kolorów i kosztu many. Widok
        // ukrywał wprawdzie cardId i types, ale nadal wysyłał podtypy oraz
        // deskryptor morpha (z kolorami i kosztem obrócenia) — po nich kartę
        // dało się jednoznacznie rozpoznać, więc mgła wojny była pozorna.
        // Kontroler swoją kartę zna, więc dla niego widok zostaje pełny.
        const hiddenFromViewer = object.faceDown && object.controllerId !== playerId && !knowsFaceDown;
        // Jawny fakt bieżącej tury — potrzebny celom i anticipacji ETB
        // także po regeneracji/wyczyszczeniu markerów obrażeń.
        if (object.damagedThisTurn) entry.damagedThisTurn = true;
        const protector = battleProtectorId(object);
        if (protector != null) entry.protectorId = protector;
        // M149 (uwaga właściciela): mana value (koszt many) permanentu na polu
        // bitwy to informacja publiczna wydrukowana na karcie — bot potrzebuje
        // jej do wyceny wymiany (np. Bone Splinters: porównanie TMC ofiary
        // i celu). ADR 0017. Zakryty permanent nie ma cech (CR 708.2) — dla
        // przeciwnika koszt zostaje ukryty.
        if (!hiddenFromViewer) entry.manaCost = object.manaCost ?? 0;
        // A (uwaga właściciela): identyfikator DRUGIEJ STRONY karty dwustronnej.
        // Obie strony DFC są informacją publiczną (CR 711/712 — gracz może
        // obejrzeć obie), więc widok niesie `transformTo.cardId`, a nie tylko
        // bieżący `cardId`. Silnik przy każdej transformacji WYMIENIA
        // `cardId` i `transformTo.cardId`, więc to pole ZAWSZE wskazuje
        // stronę przeciwną — także po craft/incubate, gdzie definicja tyłu
        // w rejestrze nie ma już linku powrotnego. UI (menu „Twoje działania")
        // czyta stąd podgląd drugiej strony. Zakryty permanent (CR 708.2)
        // tożsamości nie ujawnia — pole idzie wyłącznie do widza, który
        // kartę zna (ADR 0017).
        if (!hiddenFromViewer && object.transformTo?.cardId) {
          entry.transformToCardId = object.transformTo.cardId;
        }
        // Batch 77/E6 (CR 712.4): karta modalna — druga twarz jest jawna tak
        // samo (UI pokazuje obie strony; transform nie dotyczy MDFC, pole
        // służy wyłącznie podglądowi drugiej strony).
        if (!hiddenFromViewer && !entry.transformToCardId && object.modalFaces) {
          const other = object.cardId === object.modalFaces.back?.cardId ? object.modalFaces.front : object.modalFaces.back;
          if (other?.cardId) entry.transformToCardId = other.cardId;
        }
        // M209 (audyt M207, Guildscorn Ward): KOLORY permanentu to informacja
        // publiczna wydrukowana na karcie (CR 105.2) — bez niej bot nie mial
        // jak ocenic, czy „protection from multicolored" cokolwiek blokuje,
        // i traktowal jalowa aure jak zwykly buff. Zakryty permanent jest
        // BEZBARWNY dla przeciwnika (CR 708.2), wiec kolory ida wylacznie do
        // widza, ktory kartę zna — tak samo jak manaCost/subtypes/types wyzej.
        // ADR 0017: skutek widoczny w grze musi byc widoczny w widoku.
        // Kopia może być BEZBARWNA; wysyłamy wtedy także pustą listę, żeby
        // renderer nie wrócił do kolorów fizycznej karty Jwari.
        if (!hiddenFromViewer && ((object.colors ?? []).length || object.copiedFromCardId)) {
          entry.colors = [...(object.colors ?? [])];
        }
        // Dane prezentacji CR 707.2 — osobne od `cardId`, który nadal wskazuje
        // fizyczną kartę (np. Jwari Shapeshifter) dla logiki i stref. Publiczne
        // tylko gdy kopia nie jest zakryta; `copiedAbilities` zapewnia Oracle
        // również dla kopii tokenów spoza rejestru kart.
        if (!hiddenFromViewer && object.copiedFromCardId) {
          entry.copiedFromCardId = object.copiedFromCardId;
          if (object.copiedByCardId) entry.copiedByCardId = object.copiedByCardId;
          // Audyt PR #171 F-3 (ADR 0003): głęboka kopia deskryptorów zdolności,
          // żeby PlayerView nie dzielił referencji do wewnętrznych obiektów
          // (cost/effect) ze stanem gry i działał także bez structuredClone.
          const clonePlain = (v) => {
            if (v === null || typeof v !== 'object') return v;
            if (Array.isArray(v)) return v.map(clonePlain);
            const out = {};
            for (const [k, sub] of Object.entries(v)) out[k] = clonePlain(sub);
            return out;
          };
          entry.copiedAbilities = clonePlain(object.abilities ?? []);
        }
        // O-3 (audyt PR #134): opis ŹRÓDŁA MANY jest informacją publiczną
        // (zdolności many odsłoniętego permanentu, CR 605 + 113.6), a bot nie
        // ma stanu: wołał `getSourceForObject(o, null)` i dla Gond Gate
        // („{T}: Add one mana of any color that a Gate you control could
        // produce”) dostawał `colors: []`, bo deskryptor `colorsFrom` trzeba
        // rozstrzygnąć na polu bitwy. Widok niesie więc rozstrzygnięte kolory
        // i ilość — heurystyki (`czysteKolory`, `landDenialDelta`,
        // `ownPotentialMana`) czytają te same dane co silnik (L28), a legalność
        // pozostaje po stronie silnika (ten czyta stan).
        if (!hiddenFromViewer) {
          const zrodloMany = getSourceForObject(object, state);
          if (zrodloMany) {
            entry.manaSource = {
              colors: [...(zrodloMany.colors ?? [])],
              amount: Number.isFinite(zrodloMany.amount) ? zrodloMany.amount : 1,
            };
          }
          // L (zgłoszenie właściciela 2026-11-07, Nature's Embrace): grant many
          // z aury na lądzie („{T}: Add two mana of any one color") jest
          // publiczną informacją stołu (aura leży odkryta) — bez tego widok
          // (i Mana Wizard) pokazywał ląd jako źródło 1 many własnego koloru
          // i tapował WŁASNĄ zdolność zamiast grantu (grantColor zna tylko
          // silnik — auto-tap — i komenda tap_for_mana).
          const manaGrant = grantManaOnLand(state, object.id);
          if (manaGrant > 0) entry.manaGrant = manaGrant;
        }
        // Keywordy efektywne (własne + tymczasowe granty + nadane przez
        // załączniki) — publiczna informacja liczona tak samo jak w combat.
        // Zakryty stwór nie ma własnych keywordów (CR 708.2), ale MOŻE mieć
        // nadane z zewnątrz (aura/equipment/granty) — te są jawne.
        // M258/F3 (decyzja właściciela): ward zakrycia jest JAWNY („to nie
        // jest informacja ukryta") — even dla widza, który karty nie zna;
        // reszta własnych keywordów zakrycia zostaje za mgłą (CR 708.2a).
        const keywords = hiddenFromViewer
          ? effectiveKeywords(object, state).filter((keyword) => keyword === 'ward'
            || !(object.keywords ?? []).includes(keyword))
          : effectiveKeywords(object, state);
        if (keywords.length) entry.keywords = keywords;
        // M258/F3 + audyt PR #89 (W8, oś 2/ADR 0017): kwota ward jest JAWNĄ
        // częścią definicji zakrycia (cloak: „2/2 z ward {2}\") — bez tego
        // pola prawdziwy kafel (renderBattlefield czyta wpis z playerView)
        // nie pokazywał „Ward {2}\", a test W8 sprawdzał cardInfo na SUROWYM
        // obiekcie i luki nie widział.
        const wardVal = wardAmountOf(object, state);
        if (wardVal != null) entry.ward = wardVal;
        // M315: mechanika zakrycia JAWNA dla kontrolera (CR 708.5 — swój
        // permanent możesz obejrzeć; kafel podpisuje „Cloak" zamiast „Morph").
        // Przeciwnik nie dostaje tej flagi — cloak-vs-morph to informacja
        // ukryta (FoW, CR 708.2a).
        if (!hiddenFromViewer && object.cloakReady) entry.cloakReady = true;
        // M175/A3 (uwaga właściciela, Death-Hood Cobra): NADANE keywordy
        // (granty do EOT, załączniki, anthemy, statyki warunkowe) jawnie w
        // widoku — render liczył je jako „efektywne − entry.keywords", a obie
        // strony już zawierały grant, więc badge na kaflu NIGDY nie działał
        // (test m168/B budował info ręcznie, z pominięciem cardInfo).
        // Wydrukowane = object.keywords ze STANU (działa dla tokenów i kopii
        // bez rejestru); dla zakrytego widza lista już jest samymi grantami.
        const grantedKeywords = keywords.filter((keyword) => !(object.keywords ?? []).includes(keyword));
        if (grantedKeywords.length) entry.grantedKeywords = [...grantedKeywords];
        // M188/A (uwaga właściciela, Evangel of Synthesis): NADANE P/T
        // z efektów ciągłych (statyka warunkowa, aura/equipment, anthem,
        // buff do końca tury) jawnie w widoku — kafel liczył badge z
        // `powerModifier`, którego statyka read-time nie ustawia, więc
        // „+1/+0 i menace" pokazywało tylko menace. Klasa M175/A3 dla P/T.
        // G (zgłoszenie właściciela 2026-10-24, Trostani): dla zakrytego
        // permanentu na polu bitwy nadane P/T jest informacją publiczną
        // mimo ukrytej tożsamości — `entry.power` wyżej to EFEKTYWNE P/T
        // (z anthemem), a baza zakrycia to definicyjne 2/2, więc kwota
        // bonusu niczego nie zdradza; bez niej przeciwnik też nie widział
        // badge'a „+1/+1", choć statystyki kafla były poprawne. Nazwy
        // mechanik (grantedStatMechanics niżej) zostają za bramką tożsamości.
        const statBonusPublic = !hiddenFromViewer
          || (object.faceDown && object.zone === 'battlefield');
        if (object.power !== null && object.kind === 'creature' && statBonusPublic) {
          const granted = grantedStatBonus(object, state);
          if (granted.power !== 0) entry.grantedPower = granted.power;
          if (granted.toughness !== 0) entry.grantedToughness = granted.toughness;
          // L (zgłoszenie właściciela 2026-09-19b, Óin the Brave): gdy nadany
          // bonus pochodzi ze zdolności WARUNKOWEJ, widok niesie też KLUCZ
          // warunku (mechanikę nazwaną, np. `enduringStory`) — kafel nazywa
          // ją na badge („Storied: +1/+0”) zamiast pokazywać gołe „+1/0”.
          // Widok zostaje opisem stanu (deskryptor), słownik prezentacji
          // mieszka w render.js (wzorzec grantedKeywords/grantedPower).
          if (!hiddenFromViewer && granted.mechanics?.length) {
            entry.grantedStatMechanics = granted.mechanics.map((m) => ({ ...m }));
          }
        }
        // Audyt PR #197 (W1, ADR 0017/L21): podtypy w widoku to wariant
        // EFEKTYWNY — warunkowy statyk (subtypesSet, CR 613.1d), typeGrant
        // i granty z załączników muszą widzieć WSZYSCY czytelnicy widoku
        // tak samo jak silnik (L41). Mierzone PRZED naprawą: Circle of the
        // Moon Druid w twojej turze niósł druk ['Human','Elf','Druid']
        // zamiast ['Bear'] (efektywne P/T było już poprawne 4/2).
        {
          const effectiveSubtypesNow = effectiveSubtypesOnBattlefield(state, object);
          if (effectiveSubtypesNow.length && !hiddenFromViewer) entry.subtypes = [...effectiveSubtypesNow];
        }
        // M92 (audyt PlayerView): LINIA TYPÓW permanentu na polu bitwy jest
        // informacją publiczną (widnieje na karcie), a widok jej nie niósł —
        // kontroler nie mógł więc sprawdzić, czy obiekt podlega filtrowi
        // prewencji typu „artifact creatures" ani odróżnić artefaktu od
        // enchantmentu. Face-down permanent ukrywa tożsamość (CR 708.2):
        // dla przeciwnika jest bezimiennym stworem 2/2 bez linii typów.
        if (object.types?.length && !(object.faceDown && object.controllerId !== playerId && !knowsFaceDown)) {
          entry.types = [...object.types];
        }
        if (object.faceDown) entry.faceDown = true;
        // M326 (audyt PR #102, F6): przyczyna zakrycia JAWNA dla obu graczy
        // (CR 708.6 — stół musi pokazać, CO zakryło kartę), w przeciwieństwie
        // do `cloakReady` (prawa do obrotu = zna tylko kontroler). Nazwa
        // mechaniki nic nie mówi o karcie pod spodem, więc FoW zostaje.
        if (object.faceDownCause) entry.faceDownCause = object.faceDownCause;
        // F5b/rodz. (audyt PR #143): utrata zdolności (CR 613.1f — flaga
        // `abilitiesStripped`) jest faktem PUBLICZNYM rozstrzygniętego efektu.
        // Bez tej flagi `getSourceForObject` na obiekcie WIDOKU rozstrzygał po
        // podtypie i kreator many oferował `tap_for_mana`, którego silnik
        // odrzuca (L1/L48: kontroler nie jest głupi — jest ślepy).
        if (object.abilitiesStripped === true) entry.abilitiesStripped = true;
        // PMSSB-41/D (zgłoszenie właściciela, Xu-Ifit Osteoharmonist): dodane
        // podtypy („It's a Skeleton in addition to its other types") to TEN SAM
        // fakt publiczny co `subtypesBeforeOverride` obok — bez migawki sprzed
        // nadania warstwa opisu nie odróżnia podtypu DODANEGO efektem od
        // wydrukowanego na karcie, więc kafel nie ma z czego zbudować badge'a
        // (pomiar PRZED: nakładka przywróconego stwora = 0 badge'ów).
        if (object.subtypesBeforeStrip?.length && !hiddenFromViewer) {
          entry.subtypesBeforeStrip = [...object.subtypesBeforeStrip];
        }
        // PMSSB-48/B (2026-10-03i): permanent rzucony za Warp nosi flagę
        // `warped: true` (zapisuje ją resources.js przy rzucie na stos, a
        // przy wejściu resolvePermanentSpell uzbraja opóźniony wygnanie na
        // EOT). Gracz musi widzieć, że ten stwór ZOSTANIE WYGNANY przy
        // najbliższym kroku końcowym — inaczej nie odróżnia go od normalnie
        // rzuconego (zgłoszenie A właściciela). Fakt publiczny (każdy widzi
        // rzut za warp).
        if (object.warped === true) entry.enteredViaWarp = true;
        if (object.goaded === true) entry.goaded = true;
        // M177/E: detain jest informacją publiczną (badge + boty).
        if (object.detained === true) entry.detained = true;
        // Batch60 („blocks if able" — Timely Interference): wymóg bloku to
        // informacja publiczna (badge + boty; lustro goad). Audyt PR #185 (F-1):
        // wymóg bywa też CIĄGŁY i celowany („all creatures able to block
        // enchanted creature do so" — Seton's Desire, CR 509.1c), więc liczymy go
        // ze stanu, a nie z samej flagi na obiekcie — inaczej stół pokazywałby
        // stwora bez wymogu, choć pusta deklaracja bloków jest nielegalna
        // (ADR 0017: skutek widoczny w grze musi być widoczny na stole).
        const blockRequirementNow = blockRequirementCountOf(state, object.id, mustBlockHosts);
        if (blockRequirementNow > 0) {
          entry.blocksIfAble = true;
          entry.blockRequirementCount = blockRequirementNow;
        }
        // M172/B2 (uwaga właściciela, klasa L1/ADR 0017): AKTYWNE zmiany
        // czasowe są informacją publiczną (skutki rozstrzygniętych efektów),
        // a render liczy z nich badge'e („nie może blokować", „nie do
        // zablokowania", „bez: X") — bez tych pól kafel milczał, choć
        // renderer miał gotową obsługę (m168).
        // Batch 48 (Clawing Torment): zakaz bloku pochodzi tez z ZALACZNIKA
        // (aura „can't block"). Walka juz to respektowala
        // (attachmentRestrictions w combat.js), ale WIDOK czytal wylacznie
        // flage na obiekcie — kafel milczal, choc stwor realnie nie mogl
        // blokowac (klasa L1/ADR 0017: skutek widoczny w grze musi byc
        // widoczny na stole).
        // PR #171/T (2026-10-21d, zgłoszenie właściciela Azorius Justiciar):
        // detain (CR 701.35) blokuje blok, ale `creatureCantBlock` tego nie
        // czyta — walka to respektuje (combat.js:316 `if (object.detained)
        // return false` w predykacie kandydata na blokera). Widok musi propagować ten
        // sam fakt (L1/ADR 0017). Dociągamy jawnie `detained` do
        // `entry.cantBlock` — JEDNO źródło dla badge'a "nie może blokować".
        const cantBlockNow = creatureCantBlock(object, state)
          || attachmentRestrictions(state, object).cantBlock
          || object.detained === true;
        if (cantBlockNow) entry.cantBlock = true;
        // PR #171/T (jw.): badge "nie może używać zdolności aktywowanych".
        // Silnik rzuca "Zatrzymany (detain) permanent nie aktywuje zdolności"
        // (abilities.js:1444), ale render nie miał skąd odczytać tego faktu.
        // Nowe pole publiczne w playerView — ustawiane przy detained, bo:
        //   jest to informacja publiczna (CR/liczący się skutek),
        //   jest to jedyne źródło blokady zdolności, które render musi czytać.
        // Nazwa `cantActivateAbilities` (spójna z `cantAttackExternal`,
        // `cantBeBlocked` itp.).
        if (object.detained === true) entry.cantActivateAbilities = true;
        // M243/F (zgłoszenie właściciela, Lurking Green Dragon): statyczna
        // NIEMOŻNOŚĆ ataku (defender/detain/„unless defender has flying/
        // poisoned") to informacja publiczna (CR/liczący się skutek) — bot
        // czytał ją wyłącznie z rejestru kart i nie znał deskryptorów stanu
        // (detain/aura Hobble). Bez flagi ekwipował stwora, który legalnie
        // NIE MOŻE zaatakować, marnując manę Equip.
        // O1 (decyzja właściciela 2026-10-01): `cantAttackExternal` mówi, że
        // zakaz nałożył INNY permanent/czar (aura, detain, Obrońca nadany,
        // zdolność nadana) — wyłącznie to dostaje badge. Natywny Obrońca
        // zostaje przy `cantAttackStatic` (bot go czyta), bez badge'a, bo
        // słowo kluczowe już to mówi. To fakt publiczny (ADR 0017).
        if (object.kind === 'creature') {
          // Uwaga R: wymóg z załącznika jest skutkiem ciągłym, widocznym
          // niezależnie od tego, czy stwór może zaatakować w tej chwili.
          // To ten sam predykat, z którego korzysta deklaracja atakujących.
          if (attachmentRestrictions(state, object).mustAttack) entry.mustAttackFromAttachment = true;
          const prevention = staticAttackPreventionOf(state, object, object.controllerId);
          if (prevention.prevented) entry.cantAttackStatic = true;
          if (prevention.external) entry.cantAttackExternal = true;
        }
        // M407: dar „this turn" (cantBeBlockedUntilTurn, CR 514.2) — badge
        // widoku liczony read-time z numerem tury; kontrakt widoku bez zmian.
        if (object.cantBeBlockedUntilTurn != null && state.turn.number < object.cantBeBlockedUntilTurn) entry.cantBeBlocked = true;
        if (object.kind === 'creature' && !hiddenFromViewer
          && effectiveAbilities(object).some((ability) => staticAbilityIsActive(state, object, ability)
            && ability.cantBeBlocked === true)) entry.cantBeBlocked = true;
        // C (zgłoszenie właściciela 2026-09-19b, Thieves' Tools): ewazja
        // z ZAŁĄCZNIKA („Equipped creature can't be blocked as long as its
        // power is 3 or less”) to ten sam fakt publiczny co `cantBeBlocked`
        // z efektu (CR 509.1b) — bez tego bot widział nosiciela 1/1 jako
        // blokowalnego i nie atakował darmowym obrażeniem, a kafel milczał
        // o tym, że atak przejdzie (klasa L1/ADR 0017). Warunek progu liczy
        // się przy każdym odczycie (moc EFEKTYWNA — pump/liczniki mogą
        // zdjąć ewazję), więc widok pyta silnik o stan bieżący, zamiast
        // kopiować deskryptor sprzętu.
        else if (object.kind === 'creature' && !hiddenFromViewer
          && cantBeBlockedFromEquipment(state, object)) {
          entry.cantBeBlocked = true;
        }
        // Audyt Batch53/C (Rust-Shield Rampager): próg ewazji mocowej
        // („can't be blocked by creatures with power N or less") to informacja
        // publiczna (skutek statyki) — bot czyta go wprost z widoku
        // (attackerCanBeBlocked), zamiast zgadywać z rejestru (ADR 0017).
        if (object.kind === 'creature' && !hiddenFromViewer) {
          const blockPowerCap = attackerBlockPowerRestriction(state, object);
          if (blockPowerCap != null) entry.cantBeBlockedByPower = blockPowerCap;
        }
        // Batch 75 (Vaporkin): restrykcja strony BLOKERA „can block only
        // creatures with flying" (CR 509.1b) jest publiczną statyką — bot czyta
        // ją z widoku (ADR 0017), kafel może pokazać badge. Ten sam odczyt co
        // walidacja bloku (blockRestrictionError, M380).
        if (object.kind === 'creature' && !hiddenFromViewer) {
          const blockOnlyKeywords = blockerBlockOnlyKeywordRestriction(state, object);
          if (blockOnlyKeywords != null) entry.canBlockOnlyKeywords = blockOnlyKeywords;
        }
        // M221/C (zgłoszenie właściciela, Benevolent Blessing): ochrona
        // permanentu (CR 702.16) jest informacją PUBLICZNĄ wydrukowaną skutkiem
        // rozstrzygniętej aury/efektu — kafel musi ją pokazać osobnym badge'em
        // („Ochrona przed: {B}"), a bot musi ją czytać (E: nie atakować w
        // blokera z protekcją od koloru atakującego). Widok niósł tylko nazwę
        // aury, więc ani gracz, ani kontroler nie znali KOLORU ochrony (klasa
        // L1/ADR 0017). Qualities z effectiveProtectionQualities — deskryptory,
        // nie nazwy kart (ADR 0002).
        {
          const protQualities = effectiveProtectionQualities(state, object);
          const qualities = protQualities.map((q) => ({ ...q }));
          // E (uwaga właściciela, Benevolent Blessing): ochrona przed KOLOREM
          // (CR 702.16 — `chosenColor` aury / `protectionFromColors`) nie jest
          // „jakością" (effectiveProtectionQualities czyta wyłącznie
          // deskryptory jakości i granty until-end-of-turn), więc widok jej
          // nie niósł i badge na zaczarowanym stworze pokazywał samo
          // „Aura: Benevolent Blessing" bez koloru. Dokładamy kolory
          // jako jakość `{ colors: [...] }` — ten sam kształt, który rozumie
          // `protectionBadges` („Ochrona przed: Czarny"), ADR 0017/0002.
          const protColors = effectiveProtectionFromColors(state, object);
          if (protColors.length > 0) qualities.push({ colors: protColors });
          if (qualities.length > 0) entry.protection = qualities;
        }
        // A2 (znalezisko właściciela 2026-09-16, Manor Gate): WYBRANY przy
        // wejściu kolor („as this enters, choose a color", CR 614.12 — wybór
        // publicznego permanentu jest jawny) idzie do widoku: kafel pokazuje
        // badge „Wybrany kolor: Czarny", a etykieta zdolności many („dodaj
        // 1 manę zieloną lub czarną") czyta go z obiektu widoku. Zakryty
        // permanent nie ujawnia tożsamości (CR 708.2) — jak kolory wyżej.
        if (!hiddenFromViewer && object.chosenColor) entry.chosenColor = object.chosenColor;
        // M186/Z1 (Żywy Tester, ravnica vs innistrad s9): „can't attack/block
        // alone" JAWNIE w widoku — wizard walki walidował po entry.abilities,
        // których playerView NIGDY nie wysyłał (klasa L48/L1: martwa walidacja
        // od urodzenia; Ember Beast blokował sam i engine odrzucał komendę).
        // Flagi liczone jak w combat.js (effectiveAbilities — także nadane).
        if (effectiveAbilities(object).some((a) => a?.type === 'static' && a.cantAttackAlone === true)) entry.cantAttackAlone = true;
        if (effectiveAbilities(object).some((a) => a?.type === 'static' && a.cantBlockAlone === true)) entry.cantBlockAlone = true;
        // PMSSB-41/A-uzup. (zgłoszenie właściciela: gospodarz „wart wzmocnienia”
        // to np. stwór z flying, menace albo LANDWALKIEM): landwalk (CR 702.14)
        // to wydrukowana zdolność statyczna — informacja publiczna (ADR 0017),
        // a widok jej dotąd nie niósł, więc bot nie odróżniał `farbog-explorer`
        // (swampwalk) od gołego 2/3 i ewazja, którą atak FAKTYCZNIE dostaje,
        // nie wchodziła do wyceny gospodarza. Deskryptor (podtyp lądu), nie
        // nazwa karty (ADR 0002) — ten sam kształt co `landwalk` w abilities.js.
        {
          const landwalkSubtype = effectiveAbilities(object)
            .map((a) => (a?.type === 'static' ? a.landwalk?.subtype ?? null : null))
            .find((subtype) => typeof subtype === 'string');
          if (landwalkSubtype && !hiddenFromViewer) entry.landwalk = landwalkSubtype;
        }
        // PMSSB-45 (pętla jakości 2026-10-03f, następca landwalka): publiczny
        // deskryptor blokowania z CR 509.1a, którego PlayerView dotąd nie niósł,
        // a który jest potrzebny botu do oceny ewazji gospodarza
        // (warpEtbHostPayoff, klasa L1/ADR 0017):
        //  - cantBeBlockedExceptByColors: kolory blokujących (Dauthi Voidwalker).
        // Lista z effectiveAbilities (wydrukowane + nadane do EOT / warstwy
        // postaci) — ten sam kształt co w walidacji bloku (combat.js), ADR 0002.
        // `cantBeBlockedByPower` NIE jest tu czytane ponownie: widok ustawia je
        // wyżej JEDNYM źródłem — helperem silnika `attackerBlockPowerRestriction`
        // (combat.js), który jako jedyny obejmuje też nadania sprzętu
        // (`attachmentsAttachedTo → equipment.grantedAbilities`, L41).
        // cantBeBlockedBySubtypes (Blazing Torch) nie dodane — bot nie
        // rozpoznaje ewazji podtypowej; pojawi się, gdy karta z tym kształtem
        // wejdzie do katalogu (ADR 0022 §4).
        if (!hiddenFromViewer) {
          for (const a of effectiveAbilities(object)) {
            if (!staticAbilityIsActive(state, object, a)) continue;
            if (Array.isArray(a.cantBeBlockedExceptByColors)) {
              entry.cantBeBlockedExceptByColors = [...a.cantBeBlockedExceptByColors];
            }
            // Batch65 (Skyscythe Engulfer): ewazja po keywordzie blokera
            // („can't be blocked by creatures with flying") — publiczny
            // deskryptor z CR 509.1a, ten sam kształt co wyżej (ADR 0017/0002).
            // Audyt PR #162/F-11: nie kończymy skanu po pierwszej rodzinie —
            // niezależne restrykcje mogą działać jednocześnie i obie muszą
            // trafić do widoku (np. except-by-color + not-by-flying).
            if (Array.isArray(a.cantBeBlockedByKeywords)) {
              entry.cantBeBlockedByKeywords = [...a.cantBeBlockedByKeywords];
            }
            // Batch 70 (Fen Hauler): ewazja po TYPACH blokera („can't be blocked
            // by artifact creatures") — publiczny deskryptor CR 509.1a; bez niego
            // bot wyceniałby 5/5 jak zwykłe ciało (klasa L1/ADR 0017).
            // `types` blokerów niesie widok (game-state.js:7105), więc strona
            // czytająca ma wszystko, czego potrzebuje walidacja bloku.
            if (Array.isArray(a.cantBeBlockedByTypes)) {
              entry.cantBeBlockedByTypes = [...a.cantBeBlockedByTypes];
            }
          }
        }
        // M243/E (zgłoszenie właściciela, Treasure): treść AKTYWOWALNYCH
        // zdolności permanentu to informacja PUBLICZNA (wydrukowany tekst),
        // a nie nosi jej rejestrz kart wszystkich obiektów — tokeny (Treasure)
        // mają zdolność w deskryptorze OBIEKTU, nie w card-data. Bez tego pola
        // bot czytał def?.abilities z rejestru (puste!) i wyceniał Skarb gołą
        // bazą „legalne zagranie" — POŚWIĘCAŁ go na manę przy trzech
        // nietapniętych lądach. Lista wg `activatableAbilities` — tej
        // samej, po której indeksuje engine (L48: oferta = walidacja).
        if (!hiddenFromViewer) {
          const activatable = activatableAbilities(state, object);
          if (activatable.length > 0) entry.activatableAbilities = JSON.parse(JSON.stringify(activatable));
        }
        // F3 (audyt PR #111): dla permanentu face-down oba pola zdradziłyby
        // przeciwnikowi cechy zakrytej karty (CR 708.2/708.2a — zakryty
        // permanent nie ma podtypów ani keywordów) — strażnik jak przy
        // sąsiedniej linii `subtypes` (hiddenFromViewer = faceDown && obcy
        // kontroler; swój widok nietknięty, CR 708.5). Klasa L45.
        if (object.lostKeywordsUntilEOT?.length && !hiddenFromViewer) entry.lostKeywordsUntilEOT = [...object.lostKeywordsUntilEOT];
        // F-A (znalezisko właściciela 2026-09-09, Wishful Merfolk): nadpisanie
        // PODTYPÓW do końca tury (becomes_subtype_until_end_of_turn ustawia
        // subtypesBeforeOverride) to widoczny skutek efektu (CR 611.2c) —
        // ADR 0017: kafel musi pokazać, że karta „staje się Humanem do końca
        // tury" (żywe `subtypes` to już cel; bez tego pola warstwa opisu nie
        // odróżni trwałego podtypu od czasowego nadpisania). Jak
        // lostKeywordsUntilEOT — tylko gdy nadpisanie aktywne.
        if (object.subtypesBeforeOverride?.length && !hiddenFromViewer) entry.subtypesBeforeOverride = [...object.subtypesBeforeOverride];
        // M173/C (uwaga właściciela — audyt WSZYSTKICH czasowych flag):
        // każdy widoczny skutek efektu ma być badge'em na kaflu; te pola
        // istniały tylko w stanie (klasa L1/ADR 0017).
        if (object.saddled === true) entry.saddled = true;
        // W-8 (Krotiq Nestguard): „może atakować mimo defendera do końca tury”
        // — widoczny skutek efektu (M173/C, ADR 0017); defender NADAL na kaflu.
        if (object.attacksAsThoughNoDefenderUntilEOT === true) entry.attacksAsThoughNoDefenderUntilEOT = true;
        // M230 (audyt talii spoza podziału, Bomat Bazaar Barge): pojazd JUŻ
        // animowany do EOT (crew rozstrzygnięty) nosi originalBeforeAnimation.
        // Widoczny stan → badge/decyzja bota (nie re-crewuj), ADR 0017.
        if (object.originalBeforeAnimation != null) entry.animatedUntilEOT = true;
        // A4 (Balamb Garden): rozstrzygnięte crew (CR 702.122e) — kafel
        // pokazuje „obsadzony". Osobne pole, bo animatedUntilEOT stawia
        // też Skilled Animator / stacja, a badge nazywa załogę.
        if (object.crewed === true) entry.crewed = true;
        // Źródło aktywnej animacji jest publiczne; nazwa zakrytej karty nie.
        const animationLink = (state.linkedAnimations ?? []).find(link => link.targetId === object.id);
        const animationSource = animationLink && state.objects.get(animationLink.sourceId);
        if (animationSource?.zone === 'battlefield') entry.linkedAnimationSource = {
          objectId: animationSource.id,
          cardId: animationSource.faceDown ? null : animationSource.cardId,
        };
        if (isUntapStepLocked(state, object)) entry.untapLocked = true;
        // M431 (uwaga z gry 2026-09-25): KTO trzyma blokadę jest informacją
        // publiczną (oni face down, CR 502.3 liczy wybór od źródeł) — bot
        // oceniający ofertę `resolve_untap_choice` MUSI widzieć, ile bytów
        // dane źródło unieruchamia (ADR 0017: bez pola w widoku nie ma tego
        // w ocenie, a zgadywanie po nazwach karty jest zakazane, ADR 0002).
        if ((object.untapLockedBy ?? []).length > 0) entry.untapLockedBy = [...object.untapLockedBy];
        if (object.dontUntapNextUntapStep) entry.dontUntapNextUntapStep = true;
        // Tylko kontrola, która naprawdę wygaśnie: własny stwór wybrany na cel
        // Act of Treason zostaje u mnie, więc nie jest „pożyczony”.
        if (object.tempControlUntilTurn != null
          && (object.tempControlOwner ?? object.ownerId) !== object.controllerId) entry.tempControlUntilEOT = true;
        // Audyt PR #205/F4: „exile it at the beginning of the next end step” (Puppeteer
        // Clique, unearth, token-kopia) to publiczny los permanentu. Tylko wygnanie jeszcze
        // w TEJ turze i bezpowrotne: karta z warp wraca z wygnania do rzucenia.
        if (!['end', 'cleanup'].includes(state.turn.step) && (state.delayedTriggers ?? []).some((pending) =>
          pending.type === 'exile_object' && pending.objectId === object.id && !pending.warp
          && (pending.anyPlayerEndStep || pending.playerId === state.turn.activePlayerId))) entry.exiledAtEndStep = true;
        if ((state.cantBeRegeneratedThisTurn ?? []).includes(object.id)) entry.cantBeRegeneratedThisTurn = true;
        // M91 (uwaga A2): kto atakuje, to informacja PUBLICZNA (obaj gracze
        // widzą deklarację ataku). Bez tego pola kontroler nie mógł ocenić
        // realnego zagrożenia w tej turze — np. czy warto rzucić „fog"
        // (prewencję obrażeń bojowych) w obronie.
        if (state.combat?.attackers?.includes(object.id)) entry.attacking = true;
        if (Object.keys(object.counters ?? {}).length > 0) entry.counters = { ...object.counters };
        // Załączenie (aura/equipment) jest informacją publiczną: obaj gracze
        // widzą, do czego obiekt jest przypięty, i jaki buff daje (z Oracle).
        if (object.attachedTo) entry.attachedTo = object.attachedTo;
        // Station (EOE Spacecraft): próg charge, przy którym artefakt staje się
        // stworem — bot potrzebuje go, by nie pompowac charge w nieskonczonosc.
        if (object.station) entry.station = object.station;
        if (object.bestow) entry.bestow = object.bestow;
        if (object.aura) entry.aura = object.aura;
        if (object.equipment) entry.equipment = object.equipment;
        // Aura na GRACZU (CR 303.4 „Enchant player" — klątwy): nie ma
        // gospodarza-permanentu, więc jedyną wskazówką „kogo to dotyczy" jest
        // zaczarowany gracz. To informacja JAWNA (aura leży na stole, jej cel
        // jest częścią stanu partii — nic z FoW), a bez niej UI nie ma z czego
        // zbudować badge'a (zgłoszenie właściciela F, ADR 0017: skutek
        // widoczny w grze musi być widoczny w widoku).
        if (object.enchantPlayer) entry.enchantPlayer = true;
        if (object.enchantedPlayerId) entry.enchantedPlayerId = object.enchantedPlayerId;
        // Morph/megamorph (face-down): koszt obrotu twarzą do góry jest potrzebny
        // do etykiety akcji „Obróć twarzą do góry" (audyt M83: „(morph )" puste).
        // Kontroler zna swoją kartę; przeciwnik widzi 2/2 bez tożsamości (FoW) —
        // deskryptor morpha niesie koszt i KOLORY karty, więc dla przeciwnika
        // zakrytego permanentu go nie wysyłamy (CR 708.2).
        if (object.morph && !hiddenFromViewer) entry.morph = object.morph;
        return entry;
      }
      // Stos jest strefą publiczną: wszyscy widzą rzucany czar i jego cele.
      if (zone === 'stack') {
        const hiddenFromViewer = object.faceDown && object.controllerId !== playerId;
        const xValue = Number.isInteger(object.spellX) ? object.spellX
          : Number.isInteger(object.fireballX) ? object.fireballX : null;
        return {
          id: object.id,
          // Face-down czar na stosie jest bezimiennym 2/2 (CR 708.2) —
          // przeciwnik nie widzi tożsamości karty (jak na polu bitwy).
          cardId: object.faceDown && object.controllerId !== playerId ? null : object.cardId,
          controllerId: object.controllerId, zone: object.zone,
          kind: object.kind, manaCost: object.manaCost, spell: object.spell,
          // Zagrany tryb i wartość X są publiczne na stosie (CR 601.2b/107.3a).
          // Boty muszą oceniać wyłącznie wybrany efekt i rzeczywistą kwotę obrażeń.
          ...(!hiddenFromViewer && object.chosenMode != null ? { chosenMode: object.chosenMode } : {}),
          ...(!hiddenFromViewer && xValue != null ? { xValue } : {}),
          ...(!hiddenFromViewer ? { colors: [...(object.colors ?? [])] } : {}),
          ...(!hiddenFromViewer && object.castDuringMainPhase === true ? { castDuringMainPhase: true } : {}),
          ...(!hiddenFromViewer && object.wasKicked === true ? { wasKicked: true } : {}),
          // PMSSB-56 (CR 707.10 + ADR 0017): to, że obiekt na stosie jest KOPIĄ
          // czaru, jest informacją publiczną (kopia nie była rzucana, nie ma
          // śladu w historii rzutów). Bez tej flagi wycena bota nie odróżniała
          // kopii od oryginału: bot płacił ward za KAŻDĄ kopię tego samego
          // czaru na ten sam cel (pomiar: 3× {2} za jedno przejęcie kontroli,
          // gdy efekt się nie kumuluje).
          ...(object.isSpellCopy ? { copy: true } : {}),
          // M106/Z8 (ADR 0017 — kompletność widoku): cele są ogłaszane przy
          // kładzeniu na stos, więc są informacją PUBLICZNĄ. Zdolność
          // aktywowana trzyma je w activatedEntry — bez tego kontroler nie
          // widział, że jego własna kopia zdolności już celuje w ten obiekt,
          // i kładł na stos kolejne (bot: 4× „Barkform Harvester → cel: X",
          // trzy fizzle po CR 608.2b).
          // M151 (audyt żywym testerem): dla zdolności BEZ celów (Soulmender,
          // crew, Ghoulcaller's Bell) activatedEntry.targets to [sourceId] —
          // slot dla applyEffect, NIE cel. Eksponowanie go sprawiało, że stos
          // pokazywał „→ cel: <źródło>". Ujawniamy cele tylko, gdy zdolność
          // je faktycznie ma (ability.targets).
          // Q1a: trigger też ogłasza cele przy umieszczeniu na stosie
          // (CR 603.3d). Jego wewnętrzna lista może jednak przenosić
          // odbiorcę nietargetowego efektu, więc wymagamy specyfikacji celu.
          // Kopia chroni zapisany wybór i widok drugiego gracza.
          targets: object.chosenTargets
            ?? ((object.activatedEntry?.ability?.targets?.length)
              ? object.activatedEntry.targets
              : ((object.triggerEntry?.ability?.trigger?.requiresTarget
                  || object.triggerEntry?.ability?.targets?.length)
                ? [...(object.triggerEntry.targets ?? [])]
                : undefined)),
          ...(!hiddenFromViewer && Array.isArray(object.damageDivision)
            ? { damageDivision: object.damageDivision.map((part) => ({ ...part })) } : {}),
          abilityIndex: object.activatedEntry?.abilityIndex,
          // M175/A2 (uwaga właściciela, Death-Hood Cobra): ŹRÓDŁO aktywowanej
          // zdolności jest ogłaszane przy kładzeniu na stos (informacja
          // publiczna, ADR 0017) — bez niego bot nie widział, że IDENTYCZNY
          // grant już wisi na stosie, i aktywował go drugi raz pod rząd.
          ...(object.activatedEntry?.sourceId ? { sourceId: object.activatedEntry.sourceId } : {}),
          // Znacznik bestow odróżnia czar aury za koszt bestow od czystej
          // aury (inny flavor w UI, inne rozstrzygnięcie przy fizzle).
          bestow: object.bestow ?? null, attachedTo: object.attachedTo ?? null,
          faceDown: Boolean(object.faceDown),
          // M333 (F6c): przyczyna zakrycia CZARU na stosie jest jawna (samo
          // zagranie twarzą w dół jest publiczne — CR 702.37c), więc panel
          // „Stos" może ją czytać tak jak kafle na stole; bez tego jedynym
          // źródłem znacznika był tam stały „Morph" (szósty konsument z L137).
          ...(object.faceDownCause ? { faceDownCause: object.faceDownCause } : {}),
          // T6: zdolność triggerowana na stosie (pseudo-obiekt kind 'trigger').
          trigger: Boolean(object.triggerEntry),
          triggerEvent: object.triggerEntry?.ability?.trigger?.event ?? null,
          // Audyt PR #93 (tura 3): EFEKTY zdolności leżącej na stosie. Bez nich
          // ani stół, ani bot nie wiedzą, CO dana kontra zdolności rozstrzyga — a to ta sama
          // klasa co `spell` czaru na stosie: deskryptor jest publiczny od
          // chwili, gdy wpis wszedł na stos (ADR 0017).
          abilityEffects: object.activatedEntry?.ability?.effect
            ?? object.triggerEntry?.ability?.effect ?? null,
        };
      }
      // M201/A2 (zgłoszenie właściciela, Mindstab): karty „w poczekalni”
      // (suspend, plot, impuls, rebound, madness) technicznie leżą w wygnaniu,
      // ale gracz musi je WIDZIEĆ na stole razem z licznikami czasu —
      // dotąd widok niósł sam cardId, więc stół nie miał z czego narysować
      // kafla (ADR 0017: skutek widoczny w grze musi być widoczny na stole).
      // CR 406.3: wygnanie jest domyślnie ODKRYTE, a suspend (CR 702.62a)
      // i plot (CR 702.170a) nie wyganiają zakrytych — pola są publiczne dla
      // OBU graczy. Zakryte wygnanie (`faceDown`) tożsamości nie ujawnia.
      const waiting = {};
      if (zone === 'exile') {
        // M260/B1 (zgłoszenie właściciela z PR #89, Pyxis of Pandemonium):
        // karta wygnana ZAKRYTA nie ujawnia tożsamości NIKOMU — CR 406.3
        // („no player may look at it"), także właścicielowi. To NIE jest morph
        // na polu bitwy (CR 708.5 pozwala kontrolerowi patrzeć na własne
        // zakryte permanenty) — strefa decyduje o zasadzie. Zwracamy minimalny
        // kształt: id, właściciel, strefa + znaczniki zakrycia/ukrycia, BEZ
        // cech karty (cardId, kind, types, spell, statystyk) — wiedza „to
        // stwór/instant” zmieniałaby decyzje przy drugiej zdolności Pyxis.
        if (object.faceDown === true) {
          return {
            id: object.id, cardId: null, controllerId: object.controllerId, zone: object.zone,
            faceDown: true, hidden: true,
            // M262: źródło wygnania jest jawne także przy zakrytej karcie
            // (CR 406.3 zakrywa KARTĘ, nie fakt, kto wygnał) — stół pokazuje
            // badge „Wygnane: …" bez zdradzania tożsamości karty.
            exiledBy: object.meta?.exiledBy ?? null,
          };
        }
        if (object.suspended) {
          waiting.suspended = true;
          waiting.timeCounters = object.timeCounters ?? 0;
        }
        if (object.plottedAtTurn != null) waiting.plottedAtTurn = object.plottedAtTurn;
        // Okno impulsu jedzie na obiekt stosu JEDNYM ruchem (audyt PR #93):
        // dawniej dwa niezależne `if`-y sklejały pola i wystarczyło, że któreś
        // z nich zmieni nazwę, żeby rzut zgubił „bez płacenia".
        carryImpulseWindow(object, waiting);
        if (object.reboundReady) waiting.reboundReady = true;
        if (object.madnessReady) waiting.madnessReady = true;
        // M265: karta wygnana po rzucie za warp (CR EOE — warpReady) czeka na
        // rzut Z EXILE za koszt warp. Bez deskryptora `warp` panel pokazywał
        // „Rzuć za warp: … (koszt ?)" — ta sama luka co w ręce, druga strefa.
        // Wygnanie jest jawne (CR 406.3), koszt to publiczny Oracle.
        if (object.warpReady) waiting.warpReady = true;
        if (object.warp) waiting.warp = object.warp;
        if (object.bestow) waiting.bestow = object.bestow;
        if (object.surge) waiting.surge = object.surge;
        // Publiczny skutek rozstrzygniętej zdolności: ten konkretny obiekt
        // można rzucić z exile. UI/bot nie muszą wnioskować wyłącznie z listy
        // komend, a ponowne wygnanie nowego obiektu pola nie odziedziczy.
        if (canCastByLinkedExilePermission(object, object.linkedExileCastPermission?.playerId)) {
          waiting.linkedExileCastPermission = { ...object.linkedExileCastPermission };
        }
        // M254/D (zgłoszenie właściciela, Wormfang Newt): wygnanie TYMCZASOWE
        // z linkiem powrotu — badge mówi, przez kogo karta została wygnana.
        // Wygnanie jest strefą jawną (CR 406.3), więc znacznik widzą obaj.
        if (object.temporaryExile) waiting.temporaryExile = object.temporaryExile;
        if (object.faceDown) waiting.faceDown = true;
        if (Object.keys(object.counters ?? {}).length > 0) waiting.counters = { ...object.counters };
        if (object.kind) waiting.kind = object.kind;
        if ((object.types ?? []).length) waiting.types = [...object.types];
        // M212/Z7: deskryptor czaru dla kart czekających na DARMOWY rzut
        // (suspend CR 702.62a, rebound CR 702.88, madness, impuls). Bez niego
        // kontroler oceniał ofertę „rzuć za darmo" nie wiedząc, CO czar robi:
        // wycena bota czytała `spell.effects` z widoku i dostawała pustą
        // listę, więc każdy zestaw celów miał identyczny wynik i bot brał
        // pierwszy z brzegu (tapnął własnego stwora zamiast wrogiego).
        // Wygnanie jest strefą JAWNĄ (CR 406.3), a karta i tak pokazuje
        // cardId — deskryptor nie dokłada informacji ukrytej. Zakryte
        // wygnanie wychodzi wyżej z `hidden: true` i tu nie dociera.
        if (object.spell) waiting.spell = object.spell;
        // M262 (reforma stref): źródło wygnania (karta/mechanika/efekt) —
        // badge „Wygnane: …" w boksie wygnania na stole.
        waiting.exiledBy = object.meta?.exiledBy ?? null;
        // Pętla jakości 2026-09-05: tak jak grób (M274), wygnanie (też jawne,
        // CR 406.3) musi nieść manaCost, power, toughness — bez nich wycena
        // bota widziała exile jako bezwartościowy i tieProjection nie mogła
        // odróżnić kart (np. cast_adventure_creature z wygnania — M255/J).
        waiting.manaCost = object.manaCost ?? 0;
        if (object.power != null) waiting.power = object.power;
        if (object.toughness != null) waiting.toughness = object.toughness;
      }
      // M265 (Żywy Tester, theros vs worek-basni seed 332): deskryptor czaru
      // dla kart w GROBIE — dokładnie ta sama luka co M212/Z7 w wygnaniu.
      // Halo Forager rzuca instant/sorcery z DOWOLNEGO grobu, oferta jest
      // enumerowana per zestaw celów, a wycena bota czytała `spell.effects`
      // z widoku i dostawała pustkę: wszystkie cele remisowały i bot brał
      // pierwszy z brzegu (zmierzone: tapnął WŁASNEGO atakującego).
      // Grób jest strefą PUBLICZNĄ (CR 400.2), a wpis i tak niesie cardId —
      // deskryptor nie dokłada informacji ukrytej.
      if (zone === 'graveyard' && object.spell) waiting.spell = object.spell;
      // M274 (błąd #27, ADR 0017 + CR 400.2): GRÓB jest strefą PUBLICZNĄ, więc
      // rodzaj karty, linia typów i statystyki są jawne — a widok ich nie
      // niósł. Bot filtruje zawartość grobu dokładnie po tych polach
      // (`o.kind === 'creature'`, `(o.types ?? []).includes('Artifact')`,
      // `o.power` przy wycenie reanimacji z cudzego grobu) i dostawał
      // `undefined`: stwór 3/3 w grobie przeciwnika wyceniał się na 0, więc
      // reanimacja i odpowiedź na nią były dla bota niewidoczne. Wygnanie
      // (strefa też jawna, CR 406.3) `kind`/`types` już wysyłało — grób został
      // w tyle. Wpis i tak niesie `cardId`, więc to nie dokłada informacji
      // ukrytej; zakryte karty wracają wyżej z `hidden: true`.
      if (zone === 'graveyard') {
        if (object.kind) waiting.kind = object.kind;
        if ((object.types ?? []).length) waiting.types = [...object.types];
        if (object.power != null) waiting.power = object.power;
        if (object.toughness != null) waiting.toughness = object.toughness;
        waiting.manaCost = object.manaCost ?? 0;
      }
      // Audyt PR #153 (F6): bycie KARTĄ (CR 108.2b) to jawna flaga `isToken`,
      // a nie domysł po polu `name` — bot czytał `o.name != null` z widoku,
      // w którym grób `name` w ogóle nie wystawia, więc filtr był martwy
      // (martwa gałąź liczyła wszystko). Flaga jest jawna na stole (M180/Z2),
      // a token w strefie publicznej pozostaje tokenem — wysyłamy ją także
      // tutaj, żeby konsument miał jedną regułę do odczytania (ADR 0017).
      return {
        id: object.id, cardId: object.cardId, controllerId: object.controllerId, zone: object.zone,
        plotted: Boolean(object.plotted), ...(object.isToken ? { isToken: true } : {}), ...waiting,
        // M209: kolory karty w strefach JAWNYCH (grob, wygnanie, stos) — grob
        // jest publiczny (CR 400.2), a dla bota to jedyny legalny dowod, ze
        // przeciwnik GRA kartami wielokolorowymi. Reka i biblioteka wracaja
        // wyzej z `hidden: true`, wiec tu nie dotra (FoW zachowana).
        ...((object.colors ?? []).length ? { colors: [...object.colors] } : {}),
      };
    });
  }
  const legalCommands = [];
  const pendingBackup = state.pendingBackups[0] ?? null;
  // Decyzja pokoju lochu blokuje pozostałe akcje tylko, gdy ktokolwiek z
  // kandydatów pozostał legalny (mógł zniknąć po utworzeniu kolejki — np.
  // wygnany triggerem w tej samej komendzie). Ślepą decyzję czyści execute
  // (auto-skip jak czar bez celu), a widok nie może na niej utknąć bez
  // legalnej komendy.
  const roomTargetBlocks = state.pendingRoomTargets.some((p) => legalRoomTargetCandidates(state, p).length > 0);
  // Decyzja delirium blokuje pozostałe akcje tylko, gdy choć jeden wpis
  // wciąż wymaga decyzji (intervening-if + legalny cel) — ślepe głowy
  // kolejki czyści execute przy następnej komendzie (jak cele pokoi lochu).
  const deliriumBlocks = state.pendingDeliriumTargets.some((p) => deliriumDecisionPending(state, p));
  // Decyzja mentora blokuje pozostałe akcje tylko, gdy choć jeden wpis ma
  // legalnego kandydata — ślepe głowy kolejki czyści execute (jak delirium).
  const mentorBlocks = state.pendingMentorTargets.some((p) => mentorDecisionPending(state, p));
  // Decyzje CELU triggera (Temat 2) — blokują tylko, gdy są ŻYWE (źródło na
  // polu bitwy/LKI + intervening-if + kandydaci); ślepe wpisy czyści execute.
  const triggerTargetsBlock = state.pendingTriggerTargets.some((p) => triggerTargetDecisionPending(state, p));
  // M203/2: przy konwencji „prezentacja = enumeracja" kapitulacja i pass są
  // DOKŁADANE NA KONIEC — inaczej przy remisie punktów stabilne sortowanie
  // bota wybierało `pass_priority` zamiast ataku/bloku (zmierzone:
  // bot-opponent-model/B3 i m167/I1 dostawały `pass_priority`).
  // Sekwencyjność ofert także MIĘDZY graczami: execute() odblokowuje decyzje
  // w ustalonym porządku bramek, więc gdy decyzja innego gracza jest
  // wcześniejsza (np. cudze scry przed naszym delirium — skan
  // wieloprzebiegowy może kolejkować kilka typów decyzji w jednej komendzie),
  // ten gracz nie dostaje jeszcze swojej oferty — execute odrzuciłby ją
  // bramką wcześniejszej decyzji (regresja scry_unresolved, benchmark B0).
  // (Audyt PR #86 / N2: liczone PRZED bramką pass — bramka pass była jedyną
  // z trzech kopii tej logiki bez strażnika `firstDecisionOwner == null`
  // wprowadzonego w Batch 47, więc pendingManifestDread znów „wyciekł" —
  // pass był oferowany przy otwartej, blokującej decyzji. Klasa L41.)
  const firstDecisionOwner = state.status === 'active' ? firstPendingDecisionPlayerId(state) : null;
  const blockedByOthersDecision = firstDecisionOwner != null && firstDecisionOwner !== playerId;
  // M337 (macierz B0 przerwana na 56%): AKCJE OPCJONALNE — specjalne (obrót
  // twarzą do góry (manifest/cloak), CR 701.40b/701.58b) i pass — są nielegalne, gdy JAKA
  // KOLWIEK decyzja czeka, także ta, której właścicielem jest sam gracz.
  // execute pilnuje tego 64 bramkami `if (cmd.type !== 'resolve_*') reject`
  // (zmierzone: 64 = liczba pól w `firstPendingDecision`, więc reguły są
  // 1:1), a oferta pytała o nie TYLKO przy passie. Efekt mierzony powtórką
  // pojedynku z macierzy (aggro mirrodin-wu vs random ravnica, seed 1001,
  // tura 22, krok declare_blockers):
  //   oferty: ["turn_cloak_face_up","resolve_trigger_target",…,"concede"]
  //   execute: command_rejected trigger_target_unresolved
  //   → „Bot wybrał nielegalną komendę" i cały przebieg padł.
  // Jeden predykat po obu stronach, nie dwa warunki (wzorzec M255/G i L41;
  // Batch 47 łatał to samo dla `pass_priority`, M337 domyka rodzinę).
  const optionalActionsOpen = state.turn.priorityPlayerId === playerId && firstDecisionOwner == null;

  const trailingCommands = [];
  if (state.status === 'active' && state.pendingMulligans.length === 0 && !state.pendingMulliganBottom) {
    // Koncesję może zgłosić każdy gracz niezależnie od priorytetu; pass
    // oferujemy wyłącznie posiadaczowi priorytetu.
    trailingCommands.push(command('concede', playerId));
    const hasPriority = state.turn.priorityPlayerId === playerId;
    // Manifest (CR 701.40b): obrót twarzą do góry to specjalna akcja „any time"
    // (gdy masz priorytet), za koszt many karty; tylko karty stworów
    // (manifestReady). Oferta gdy stać na koszt + kolorowe źródła.
    if (optionalActionsOpen) {
      for (const objId of state.zones.battlefield) {
        const obj = state.objects.get(objId);
        if (!obj || obj.zone !== 'battlefield' || !obj.faceDown || !obj.manifestReady) continue;
        if (obj.controllerId !== playerId) continue;
        const cost = obj.manifestTurnUpCost ?? 0;
        const purpose = turnFaceUpManaPurpose();
        if (producibleMana(state, playerId, null, purpose, coloredPipsOf(obj.cardId, 0)) < cost) continue;
        if (!canPayColoredCost(state, playerId, coloredPipsOf(obj.cardId, 0), null, purpose)) continue;
        legalCommands.push(command('turn_manifest_face_up', playerId, { objectId: objId }));
      }
    }
    // M315 (CR 701.58b + ruling WotC 2024-02-02): cloak — obrót twarzą do
    // góry to SPECJALNA AKCJA: „any time you have priority", bez stosu,
    // niereagowalna; tylko gdy pod zakryciem karta STWORA („revealing that
    // it's a creature card"); koszt = koszt many KARTY. Oferta = walidacja
    // (L48) — te same bramki w execute.
    if (optionalActionsOpen) {
      for (const objId of state.zones.battlefield) {
        const obj = state.objects.get(objId);
        if (!obj || obj.zone !== 'battlefield' || !obj.faceDown || !obj.cloakReady) continue;
        if (obj.controllerId !== playerId) continue;
        const cost = obj.cloakTurnUpCost ?? 0;
        const purpose = turnFaceUpManaPurpose();
        if (producibleMana(state, playerId, null, purpose, coloredPipsOf(obj.cardId, 0)) < cost) continue;
        if (!canPayColoredCost(state, playerId, coloredPipsOf(obj.cardId, 0), null, purpose)) continue;
        legalCommands.push(command('turn_cloak_face_up', playerId, { objectId: objId }));
      }
    }
    // Pass jest niedostępny, gdy DOMYKAŁBY rundę w nierozstrzygniętym kroku
    // obrażeń combat — jedyna droga dalej to wtedy resolve_combat (albo
    // koncesja). M172/C (CR 509.4, L48 oferta=walidacja): pojedynczy pass
    // (okno odpowiedzi obrońcy po deklaracji bloków) jest oferowany.
    // M255/F: ta sama reguła co w execute (closingCombatPassBlocked) —
    // obrońca MUSI dostać pass, bo nie ma `resolve_combat`.
    const blockedByCombat = closingCombatPassBlocked(state, playerId);
    // M337: ręcznie enumerowana lista ~54 `!state.pending*` była TRZECIĄ
    // kopią tej samej reguły (Batch 47, M255/G, teraz to) i to ona rozjeżdżała
    // się z execute przy każdej nowej decyzji. Zastąpiona tym samym
    // predykatem, który liczy oferty akcji opcjonalnych — `firstDecisionOwner`
    // ogarnia 64 pola, czyli nadzbiór dawnej listy (porównane na literalach:
    // 10 brakujących pól ma tu odpowiedniki w postaci derivatów
    // `pendingBackup`/`triggerTargetsBlock`/`roomTargetBlocks`/
    // `deliriumBlocks`/`mentorBlocks`, więc żadna legalna oferta nie znika).
    if (optionalActionsOpen && !blockedByCombat) trailingCommands.push(command('pass_priority', playerId));
  }
  // Oczekujące decyzje oferujemy SEKWENCYJNIE — w tej samej kolejności, w
  // jakiej bramki execute() je zamykają: scry → surveil → backup → clash →
  // cel pokoju lochu → poświęcenie → Food → discover → explore → craft exile
  // → stwor z ręki → devour → endure → delirium → grob na wierzch. Gdy w
  // jednej komendzie zakolejkują się dwie decyzje (np. scry triggera ETB +
  // devour przy wejściu stwora z devour), gracz widzi wyłącznie tę pierwszą
  // — kontroler nie może wybrać „niewłaściwej" (regresja: benchmark padał,
  // bo oferowany resolve_devour_choice przy otwartym scry był odrzucany
  // scry_unresolved).
  const activeBackup = pendingBackup && pendingBackup.playerId === playerId;
  const activeScry = state.pendingScry && state.pendingScry.playerId === playerId;
  const activeSurveil = state.pendingSurveil && state.pendingSurveil.playerId === playerId;
  // Batch 22/23: decyzje reveal/proliferate/modal/damage-target (Stomping
  // Slabs, Courage in Crisis, Etherwrought Page, Stomping Slabs dmg) — oferty
  // w kolejności bramek execute (scry → surveil → reveal → proliferate →
  // modal → damage → backup). Bez ofert gra (człowiek i bot) soft-lockowała
  // z „*_unresolved", bo execute miał bramkę, ale widok nie dawał komendy.
  const activeRevealOrder = state.pendingRevealOrder && state.pendingRevealOrder.playerId === playerId;
  const activeProliferate = state.pendingProliferate && state.pendingProliferate.playerId === playerId;
  const activeModalTrigger = state.pendingModalTrigger && state.pendingModalTrigger.playerId === playerId;
  const activeDamageTarget = state.pendingDamageTarget && state.pendingDamageTarget.playerId === playerId;
  const activeRedirectChoice = state.pendingRedirectChoice && state.pendingRedirectChoice.playerId === playerId;
  const activeClash = state.pendingClash && state.pendingClash.choices[0] === playerId;
  const headRoomCandidates = state.pendingRoomTargets.length > 0
    ? legalRoomTargetCandidates(state, state.pendingRoomTargets[0])
    : [];
  const activeRoomTarget = state.pendingRoomTargets.length > 0
    && state.pendingRoomTargets[0].playerId === playerId && headRoomCandidates.length > 0;
  const activeUndercityRoute = state.pendingUndercityRoute
    && state.pendingUndercityRoute.playerId === playerId;
  const activeFabricate = state.pendingFabricate && state.pendingFabricate.playerId === playerId;
  const activeSearchChoice = state.pendingSearchChoice && state.pendingSearchChoice.playerId === playerId;
  const activePayOrSacrifice = state.pendingPayOrSacrifice && state.pendingPayOrSacrifice.playerId === playerId;
  const activeOptionalPay = state.pendingOptionalPay && state.pendingOptionalPay.playerId === playerId;
  const activeCounterPay = state.pendingCounterPay && state.pendingCounterPay.playerId === playerId;
  const activeWardPay = state.pendingWardPay && state.pendingWardPay.playerId === playerId;
  const activeOptionalTrigger = state.pendingOptionalTrigger && state.pendingOptionalTrigger.playerId === playerId;
  const activeEnterAsCopy = state.pendingEnterAsCopy && state.pendingEnterAsCopy.playerId === playerId;
  const activeDestroyEquipment = state.pendingDestroyEquipment && state.pendingDestroyEquipment.playerId === playerId;
  const activeOptionalSpellEffect = state.pendingOptionalSpellEffect && state.pendingOptionalSpellEffect.playerId === playerId;
  const activeCopyTargets = state.pendingCopyTargets && state.pendingCopyTargets.playerId === playerId;
  const activeOpponentTarget = state.pendingOpponentTarget && state.pendingOpponentTarget.playerId === playerId;
  const triggerTargetHead = state.pendingTriggerTargets[0] ?? null;
  const activeTriggerTarget = triggerTargetHead && triggerTargetHead.playerId === playerId
    && triggerTargetDecisionPending(state, triggerTargetHead);
  const activeMoonlitChoice = state.pendingMoonlitChoice && state.pendingMoonlitChoice.playerId === playerId;
  const activeLandTypeChoice = state.pendingLandTypeChoice && state.pendingLandTypeChoice.playerId === playerId;
  const activeLibraryPlacement = state.pendingLibraryPlacement && state.pendingLibraryPlacement.playerId === playerId;
  const activeDiscardChoice = state.pendingDiscardChoice && discardChooserId(state.pendingDiscardChoice) === playerId;
  const activeHandTopChoice = state.pendingHandTopChoice && state.pendingHandTopChoice.playerId === playerId;
  const activeSacrifice = state.pendingSacrifice && state.pendingSacrifice.playerId === playerId;
  const activeFoodChoice = state.pendingFoodChoice && state.pendingFoodChoice.playerId === playerId;
  const activeAmassChoice = state.pendingAmass && state.pendingAmass.playerId === playerId;

  const activeDiscover = state.pendingDiscover && state.pendingDiscover.playerId === playerId;
  const activeExplore = state.pendingExplore && state.pendingExplore.playerId === playerId;

  const activeCraftExile = state.pendingCraftExile && state.pendingCraftExile.playerId === playerId;

  const activeAuraHost = state.pendingAuraHost && state.pendingAuraHost.playerId === playerId;
  const blockerView = buildBlockerView(state, playerId);

  const activeHandCreature = state.pendingHandCreature && state.pendingHandCreature.playerId === playerId;

  const activeDevour = state.pendingDevours.length > 0 && state.pendingDevours[0].playerId === playerId;
  const activeExploit = exploitDecisionPendingFor(state, playerId);
  const activeRevealExile = state.pendingRevealExile && state.pendingRevealExile.playerId === playerId;

  const activeEndure = state.pendingEndures.length > 0 && state.pendingEndures[0].playerId === playerId;

  const pendingDeliriumHead = state.pendingDeliriumTargets[0] ?? null;
  const pendingMentorHead = state.pendingMentorTargets[0] ?? null;

  const activeGraveyardToTop = state.pendingGraveyardToTop && state.pendingGraveyardToTop.playerId === playerId;
  const activeLegendChoice = state.pendingLegendChoice && state.pendingLegendChoice.playerId === playerId;
  const activeFertileThicket = state.pendingFertileThicket && state.pendingFertileThicket.controllerId === playerId;
  const activeSpringbloom = state.pendingSpringbloom && state.pendingSpringbloom.controllerId === playerId;
  const activeIndex = state.pendingIndex && state.pendingIndex.playerId === playerId;
  const activeLookTopN = state.pendingLookTopN && state.pendingLookTopN.playerId === playerId;
  const activeManifestDread = state.pendingManifestDread && state.pendingManifestDread.playerId === playerId;
  const activeSatyrLook = state.pendingSatyrLook && state.pendingSatyrLook.playerId === playerId;
  const activeEscapeExile = state.pendingEscapeExile && state.pendingEscapeExile.playerId === playerId;
  const activeDelveExile = state.pendingDelveExile && state.pendingDelveExile.playerId === playerId;
  const activeRevealChoice = state.pendingRevealChoice && state.pendingRevealChoice.playerId === playerId;
  const activeMadnessCast = state.pendingMadnessCast && state.pendingMadnessCast.playerId === playerId;
  const activeEpicExperiment = state.pendingEpicExperiment && state.pendingEpicExperiment.playerId === playerId;
  const activeSuspendCast = state.pendingSuspendCast && state.pendingSuspendCast.playerId === playerId;
  const activeReboundCast = state.pendingReboundCast && state.pendingReboundCast.playerId === playerId;
  const activeDamageAssignment = state.pendingDamageAssignment && state.pendingDamageAssignment.playerId === playerId;
  const activeOptionalDraw = state.pendingOptionalDraw && state.pendingOptionalDraw.playerId === playerId;
  const activeColorChoice = state.pendingColorChoice && state.pendingColorChoice.playerId === playerId;

  // Mulligan londyński (CR 103.4): decydujący gracz wybiera keep (pierwsza
  // oferta — boty zatrzymują rękę) albo mulligan. Po mulliganie — wybór N
  // kart do odłożenia na spód (podzbiory ręki; limit enumeracji 4 kart na
  // decyzję — większe N i tak jest rzadkie).
  // M431 (CR 502.3): oferta wyboru w kroku odkręcania. PIERWSZA opcja =
  // „odtapuj wszystkie" (pusty zbiór), potem podzbiory pozostawiane w tapie —
  // prezentacja = enumeracja (M203/2), więc sugestia domyślna to standard CR.
  if (state.status === 'active' && state.pendingTriggerOrder
    && !blockedByOthersDecision && state.pendingTriggerOrder.groups[state.pendingTriggerOrder.index].playerId === playerId) {
    const group = state.pendingTriggerOrder.groups[state.pendingTriggerOrder.index];
    for (const stackEntryId of group.remaining) {
      const entry = state.objects.get(stackEntryId);
      const slot = state.pendingDeathTriggerBatch?.slots[stackEntryId];
      const ability = entry?.triggerEntry?.ability ?? slot?.target?.ability ?? slot?.modal?.ability;
      const effects = Array.isArray(ability?.effect) ? ability.effect : [ability?.effect];
      legalCommands.push(command('resolve_trigger_order', playerId, { stackEntryId,
        cardId: entry?.cardId ?? slot?.cardId, trigger: ability?.trigger?.event ?? slot?.trigger,
        targets: [...(entry?.triggerEntry?.targets ?? [])],
        ...(state.pendingTriggerOrder.deathBatch ? { effectTypes: effects.map(e => e?.type).filter(Boolean) } : {}) }));
    }
  } else if (state.status === 'active' && state.pendingUntapChoice
    && state.pendingUntapChoice.playerId === playerId) {
    for (const variant of untapChoiceOffers(state, playerId)) {
      legalCommands.push(command('resolve_untap_choice', playerId, variant));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision
    && state.pendingRiotChoice?.playerId === playerId) {
    for (let modeIndex = 0; modeIndex < RIOT_MODES.length; modeIndex += 1) {
      legalCommands.push(command('resolve_riot_choice', playerId, { modeIndex }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && state.pendingMulligans.length > 0
    && !state.pendingMulliganBottom && state.pendingMulligans[0] === playerId) {
    // M203/2: przy konwencji „prezentacja = enumeracja" keep idzie PIERWSZY
    // (boty i gracz biorą pierwszą ofertę — domyślna sugestia to zatrzymanie
    // ręki); dawniej wymuszało to odwrócenie przez unshift.
    // 2026-09-14f (zgłoszenie właściciela): warianty niosą JAWNY licznik
    // mulliganów — to informacja publiczna (UI pokazuje ją graczowi), a bot
    // potrzebuje jej do capu („max 2 mulligany, potem keep za wszelką cenę").
    const mulligansSoFar = state.mulliganCounts[playerId] ?? 0;
    legalCommands.push(command('resolve_mulligan_choice', playerId, { keep: true, mulligans: mulligansSoFar }));
    if (mulligansSoFar < 7) {
      legalCommands.push(command('resolve_mulligan_choice', playerId, { keep: false, mulligans: mulligansSoFar }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && state.pendingMulliganBottom
    && state.pendingMulliganBottom.playerId === playerId) {
    const pending = state.pendingMulliganBottom;
    // M119/Z3 (audyt żywym testerem, lekcja L19): enumeracja podzbiorów ręki
    // rosła kombinatorycznie — 7 kart i „odłóż 3” dawało 35 ofert, a wśród
    // nich warianty NIEODRÓŻNIALNE dla gracza: piętnaście pozycji
    // „Mountain, Mountain”, z których każda daje ten sam stan gry (karty
    // o tej samej nazwie są wymienne — CR 400.1). Dwie bramki:
    //
    //   1. DEDUPLIKACJA po multizbiorze NAZW kart — jeden wariant na realnie
    //      różną decyzję (to jest właściwa naprawa; gracz przestaje wybierać
    //      spośród klonów);
    //   2. (dawniej: cap 32 jak w reszcie enumeracji — usunięty na polecenie
    //      właściciela, zgłoszenie F 2026-11-05: żadnego ucinania wariantów).
    //
    // Kolejność pozostaje deterministyczna (ADR 0005): idziemy po podzbiorach
    // w stałym porządku i bierzemy pierwszy reprezentant każdej klasy.
    // G, etap 3: ziarna = okna cykliczne ręki (n podzbiorów zamiast
    // C(n,k)); dedup po multizbiorze nazw zostaje — bot/wizard konstruują
    // własny zestaw z deskryptora pendingMulliganBottom, execute waliduje.
    const expected = Math.min(pending.count, pending.handIds.length);
    const nameOfCard = (id) => state.objects.get(id)?.cardId ?? id;
    const seen = new Set();
    const unique = [];
    for (const combo of cyclicWindows(pending.handIds, expected)) {
      const key = combo.map(nameOfCard).sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(combo);

    }
    // unshift odwraca kolejność, więc wkładamy od tyłu — gracz widzi warianty
    // w tej samej kolejności, w jakiej je wyliczyliśmy.
    for (const combo of unique) {
      legalCommands.push(command('resolve_mulligan_bottom_choice', playerId, { cardIds: combo }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeScry) {
    // CR 701.22a: podział spód/wierzch i obie kolejności buduje kontroler
    // lub kreator z pendingScry.cards. To ZIARNO (keep w kolejności podglądu),
    // nie komplet rozwiązań: decyzja właściciela 2026-12-04 — żadnego
    // wyliczania podzbiorów ani permutacji; `execute` waliduje jeden wybrany
    // wariant (bottomIds/topOrder).
    const ids = [...state.pendingScry.objectIds];
    legalCommands.push(command('resolve_scry', playerId, ids.length > 0 ? { topOrder: ids } : {}));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeSurveil) {
    // CR 701.25/404.3: podział i obie kolejności buduje kontroler/kreator
    // z pendingSurveil.cards. To ZIARNO, nie komplet legalnych rozwiązań;
    // execute waliduje faktyczne millIds/topOrder bez (N+1)! ofert.
    legalCommands.push(command('resolve_surveil', playerId, {
      millIds: [], topOrder: [...state.pendingSurveil.objectIds],
    }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeRevealOrder) {
    // Stomping Slabs — reveal top N + ułóż na spodzie w dowolnej kolejności.
    // Oferujemy kolejność „jak w reveal" (top→bottom) — deterministyczna
    // pierwsza oferta dla botów; gracz widzi jedną komendę reorderu (ograniczenie
    // enumeracji: N! permutacji nie jest oferowanych, walidacja execute
    // przyjmuje każdą permutację cardIds).
    legalCommands.push(command('resolve_reveal_order', playerId, { order: [...state.pendingRevealOrder.cardIds] }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeProliferate) {
    // Proliferate (CR 701.34, Courage in Crisis): „choose any number of
    // permanents and/or players" — podzbiory kandydatów (permanenty z
    // licznikami + gracze z poison). Przy dużych pulach ograniczamy enumerację
    // (jak combat options): pełne podzbiory do 6 kandydatów, wyżej warianty
    // wszystkie/pojedyncze/puste.
    // M336 (sonda na `courage-in-crisis`, nie lektura komentarza): PIERWSZA
    // oferta jest PUSTA, bo `subsets()` wylicza od najuboższych. Dawniej stało
    // tu „pierwsza oferta = WSZYSTKO (deterministyczna polityka botów)" — i to
    // była NIEPRAWDA, nie tylko nieaktualność: gdyby ktoś dopasował kod do
    // tego zdania, boty proliferowałyby WSZYSTKO, czyli własne liczniki -1/-1
    // i własną truciznę (przy 9 = przegrana partii). Decyzja nie może zależeć
    // od kolejności enumeracji — bot ją wycenia (`resolve_proliferate`
    // w scoreCommand), a ten komentarz tylko opisuje, co widzi gracz.
    const cands = state.pendingProliferate.candidateIds ?? [];
    // 2026-12-04 (PR #195, decyzja właściciela: żadnego wyliczania wariantów):
    // zawsze ZIARNA — pełny, singletony, pusty — także przy ≤6 kandydatach
    // (dawniej komplet 2^N podzbiorów). Dowolny podzbiór buduje kontroler
    // z `pendingProliferate.candidateIds`; `execute` waliduje wybrany.
    const variants = [];
    const seenVariant = new Set();
    for (const ids of [[...cands], ...cands.map((id) => [id]), []]) {
      const key = ids.join('|');
      if (seenVariant.has(key)) continue;
      seenVariant.add(key);
      variants.push(ids);
    }
    // „Pierwsza oferta" = ostatni unshift; chcemy, by pierwszą ofertą był
    // pełny wybór (wszystkie kandydaty — deterministyczna polityka botów).
    // subsets() generuje od najuboższych do najbogatszych (pełny ostatni) —
    // wtedy unshiftujemy w tej kolejności. Dla okrojonej wersji (duże pule)
    // pełny jest PIERWSZY, więc odwracamy, żeby znów lądował ostatni.
    // M203/2: dawniej odwracane dla okrojonej listy (unshift); przy
    // „prezentacja = enumeracja" kolejność jest wprost z `variants`.
    const ordered = variants;
    for (const chosen of ordered) {
      // Zgłoszenie V: ziarna (pełny/singletony/pusty), nie komplet podzbiorów —
      // wybór gracza buduje kreator, a `execute` waliduje każdy podzbiór
      // kandydatów (CR 701.34) niezależnie od tej listy.
      legalCommands.push(command('resolve_proliferate', playerId, chosen.length > 0 ? { targetIds: chosen } : {}));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeModalTrigger) {
    // Modalny trigger upkeep (Etherwrought Page): gracz wybiera tryb.
    // Boty biorą pierwszą ofertę = tryb 0 (jak deklaracja karty).
    const pending = state.pendingModalTrigger;
    const offersBefore = legalCommands.length;
    for (let modeIndex = 0; modeIndex < pending.modes.length; modeIndex += 1) {  // M203/2: tryb 0 pierwszy
      const mode = pending.modes[modeIndex];
      const modeSpec = mode.targets?.[0];
      if (modeSpec) {
        // Tryb z celem (Inspiring Bard — „target creature gets +2/+2"):
        // oferujemy osobne komendy per legalny cel. Tryb bez legalnego celu
        // jest NIEDOSTĘPNY (jak modalny czar „choose one") — nie oferujemy go.
        const candidates = triggerTargetCandidates(state, modeSpec, state.objects.get(pending.sourceId) ?? pending.sourceLki, pending.extra ?? {});
        for (const targetId of candidates) {
          legalCommands.push(command('resolve_modal_choice', playerId, { modeIndex, targetId }));
        }
      } else {
        legalCommands.push(command('resolve_modal_choice', playerId, { modeIndex }));
      }
    }
    // M174/E-fix (L48): kandydaci wszystkich trybów zniknęli po kolejce —
    // jedyna legalna droga to skip (inaczej deadlock „tylko kapituluj").
    if (legalCommands.length === offersBefore) {
      legalCommands.push(command('resolve_modal_choice', playerId, { skip: true }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeDamageTarget) {
    // Stomping Slabs — obrażenia 7 do „any target" (gracz albo stwór).
    // Kandydaci dynamicznie (cel mógł zniknąć); pierwsza oferta = przeciwnik
    // (boty biorą pierwszą ofertę — prefer: opponent).
    const pending = state.pendingDamageTarget;
    const live = (pending.candidateIds ?? []).filter((id) => {
      if (state.players.some((pl) => pl.id === id)) return true;
      const o = state.objects.get(id);
      return o && o.zone === 'battlefield';
    });
    for (const targetId of live) {
      legalCommands.push(command('resolve_damage_target', playerId, { targetId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeRedirectChoice) {
    // Willbender — nowy cel czaru na stosie (kandydaci dynamicznie;
    // pierwsza oferta = pierwszy kandydat — deterministyczna polityka botów).
    const pending = state.pendingRedirectChoice;
    const spell = state.objects.get(pending.stackId);
    if (spell && spell.zone === 'stack') {
      const legal = legalTargetCandidates(state, pending.spellControllerId, pending.spec)
        .filter((id) => id !== pending.currentTargetId);
      for (const targetId of legal) {
        legalCommands.push(command('resolve_redirect_choice', playerId, { targetId }));
      }
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeBackup) {
    for (const objectId of state.zones.battlefield) {
      const object = state.objects.get(objectId);
      if (object?.zone === 'battlefield' && object.kind === 'creature') {
        legalCommands.push(command('resolve_backup', playerId, { targetId: objectId }));
      }
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeClash) {
    // Oczekujący clash (CR 701.30): gracz, którego kolej, wybiera wierzch/spód
    // dla swojej odsłoniętej karty.
    legalCommands.push(command('resolve_clash_choice', playerId, {}));
    legalCommands.push(command('resolve_clash_choice', playerId, { putOnBottom: true }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeFabricate) {
    // Fabricate: dwa warianty (CR 702.123). Kolejność deterministyczna.
    legalCommands.push(command('resolve_fabricate', playerId, { mode: 'counters' }));
    legalCommands.push(command('resolve_fabricate', playerId, { mode: 'tokens' }));
  // M254 (pełna macierz benchmarku, 2026-08-28): KOLEJNOŚĆ OFERT MUSI
  // ODPOWIADAĆ KOLEJNOŚCI BRAMEK `execute`. Bramka rebound stoi w `execute`
  // PRZED bramką undercity, a ta gałąź ofert była PO niej — przy dwóch
  // pendingach tego samego gracza (rebound Ojutai's Breath + wybór ścieżki
  // lochu) silnik oferował `resolve_undercity_route`, po czym sam go
  // odrzucał (`rebound_unresolved`), co kończyło partię wyjątkiem „Bot
  // wybrał nielegalną komendę". Reguła (jak przy `firstPendingDecisionPlayerId`):
  // pierwszy właściciel decyzji = pierwsza bramka execute = pierwsza gałąź ofert.
  } else if (state.status === 'active' && !blockedByOthersDecision && activeReboundCast) {
    // Rebound (CR 702.88): jednorazowa decyzja na początku następnego upkeepu —
    // rzuć wygnany czar za darmo (ignorując timing) albo zostaw w exile.
    // Ta sama struktura ofert co suspend/epic (cele + tryb modalny).
    const pending = state.pendingReboundCast;
    const obj = state.objects.get(pending.objectId);
    if (obj && obj.zone === 'exile' && obj.reboundReady && obj.kind === 'spell') {
      for (const offer of suspendCastOffers(state, playerId, obj)) {
        legalCommands.push(command('resolve_rebound_cast', playerId, offer));
      }
    }
  // M203/2: kolejność prezentacji = enumeracja (dawniej odwracał unshift).
    legalCommands.push(command('resolve_rebound_cast', playerId, { cast: false }));

  } else if (state.status === 'active' && !blockedByOthersDecision && activeUndercityRoute) {
    // M190/B: wybór ścieżki lochu — kolejność ofert deterministyczna (ADR 0005),
    // taka jak w Oracle („Leads to: Forge, Lost Well").
    for (const entry of state.pendingUndercityRoute.candidates) {
      legalCommands.push(command('resolve_undercity_route', playerId, {
        room: entry.room, roomName: entry.name,
      }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeRoomTarget) {
    // Oczekujący wybór celu pokoju lochu (M24): właściciel decyzji wybiera
    // spośród celów legalnych w tej chwili (kandydat mógł zniknąć po
    // utworzeniu kolejki — legalRoomTargetCandidates, ta sama lista co
    // walidacja w execute).
    for (const targetId of headRoomCandidates) {
      legalCommands.push(command('resolve_room_target', playerId, { targetId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeSearchChoice) {
    // Szukanie w bibliotece (Temat 6): kandydaci w kolejności biblioteki +
    // opcja rezygnacji (fail to find — „you may search").
    const pending = state.pendingSearchChoice;
    const candidateIds = state.zones.library.filter((id) => {
      return librarySearchMatches(state.objects.get(id), pending.qualifier ?? {}, pending.playerId);
    });
    const searchDests = searchDestinations(pending);
    // M122/#2 (audyt Żywym Testerem): biblioteka jest strefą UKRYTĄ i jej
    // egzemplarze są dla gracza nierozróżnialne — 17 Forestów dawało 17
    // identycznych opcji „Szukanie: Forest", a numerek „(3 z 17)" niczego
    // nie wyjaśniał: to wciąż ta sama decyzja podjęta w ciemno. Zwijamy
    // duplikaty po (cardId, destination) i zostawiamy PIERWSZY egzemplarz
    // w kolejności biblioteki. Ta sama zasada co dedup wariantów mulligana
    // (M119/Z3): oferta ma odzwierciedlać liczbę RÓŻNYCH decyzji.
    const seenSearchOption = new Set();
    for (const targetId of candidateIds) {
      const candidate = state.objects.get(targetId);
      for (const dest of searchDests) {
        const key = `${candidate?.cardId ?? targetId}|${dest}`;
        if (seenSearchOption.has(key)) continue;
        seenSearchOption.add(key);
        legalCommands.push(command('resolve_search_choice', playerId, { found: targetId, destination: dest }));
      }
    }
    // M177/C + M203/2: szukanie OBOWIĄZKOWE (Final Parting — „search your
    // library for a card") nie oferuje rezygnacji (CR 701.23d); przy
    // nieobowiązkowym „nie znajdź karty" jest OSTATNIĄ opcją — gracz i bot
    // biorą pierwszą ofertę, a domyślnym zamiarem jest znalezienie karty.
    if (!state.pendingSearchChoice.mandatory) {
      legalCommands.push(command('resolve_search_choice', playerId, { found: null }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activePayOrSacrifice) {
    // „Sacrifice it unless you pay {N}" (Rupture Spire, Temat 7): wybór
    // kontrolera — zapłać albo poświęć. Boty płacą (pierwsza oferta) — i tak
    // TO jest od M258/B: dawniej na czele stało pay:false, a bot bez case'u
    // wyceny (remis 0:0, stabilny sort) zawsze brał pierwszą ofertę =
    // ZAWSZE poświęcał (uwaga właściciela). Kolejność = intencja (M203/2);
    // bot i tak decyduje scorem (heuristic-bot: resolve_pay_or_sacrifice).
    // M101/B: komenda niesie KOSZT i źródło, żeby UI mogło opisać każdą opcję
    // z osobna („Zapłać {2}" / „Poświęć Rupture Spire") — bez tych danych
    // etykieta mogła mówić tylko o typie decyzji, jednakowo dla obu wariantów.
    const payOrSacInfo = {
      cost: state.pendingPayOrSacrifice.amount ?? null,
      sourceId: state.pendingPayOrSacrifice.sourceId ?? null,
      // M266/E: `colors` istniało w stanie i w zdarzeniu, ale nie docierało
      // do komendy — przycisk nie miał z czego złożyć pipów (L100 pkt 4).
      costColors: state.pendingPayOrSacrifice.colors ?? null,
    };
    const payPips = (state.pendingPayOrSacrifice.colors ?? []).map(color => [color]);
    const manualUnits = manualManaOfferUnits(state, playerId);
    if ((state.pendingPayOrSacrifice.amount ?? 0) <= producibleMana(state, playerId, null, {}, payPips) + manualUnits.amount
      && (payPips.length === 0 || canPayColoredCostForOffer(state, playerId, payPips, manualUnits.units))) {
      legalCommands.push(command('resolve_pay_or_sacrifice', playerId, { pay: true, ...payOrSacInfo }));
    }
    legalCommands.push(command('resolve_pay_or_sacrifice', playerId, { pay: false, ...payOrSacInfo }));
    // K/CR 608.2g: zdolności many wolno aktywować przed płatnością — jak
    // przy kontr-płatności (Batch 54); dotąd oferta ich tu nie niosła, choć
    // wykonawca je przyjmuje (`manaGeneratingCommandFor`), a kreator many
    // buduje źródła właśnie z tej oferty.
    for (const { ability, ...offer } of legalManaAbilities(state, playerId)) {
      legalCommands.push(command('activate_ability', playerId, offer));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeCounterPay) {
    // Batch 44 (Frightful Delusion): zapłać {N} (czar zostaje) albo nie płać
    // (czar skontrowany). Boty płacą (pierwsza oferta) — czar na stosie jest
    // niemal zawsze wart więcej niż {1}.
    const counterPayInfo = {
      cost: state.pendingCounterPay.amount ?? null,
      sourceId: state.pendingCounterPay.sourceId ?? null,
      targetId: state.pendingCounterPay.targetId ?? null,
    };
  // M203/2: kolejność prezentacji = enumeracja (dawniej odwracał unshift).
    // K: osiągalność jak bramka otwarcia decyzji (też ręczne źródła many).
    if ((state.pendingCounterPay.amount ?? 0) <= paymentReachableMana(state, playerId)) {
      legalCommands.push(command('resolve_counter_pay_choice', playerId, { pay: true, ...counterPayInfo }));
    }
    legalCommands.push(command('resolve_counter_pay_choice', playerId, { pay: false, ...counterPayInfo }));
    // CR 608.2g: jedynie legalne zdolności MANY podczas resolution.
    // Wyjątek od blokady zwykłych aktywacji — bez ręcznego auto-sacrifice.
    for (const { ability, ...offer } of legalManaAbilities(state, playerId)) {
      legalCommands.push(command('activate_ability', playerId, offer));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeWardPay) {
    // M258/F3 — ward (CR 702.21): dopłać {N} (czar/zdolność przechodzi)
    // albo odmów (kontr). Boty płacą (pierwsza oferta) — rzucający już
    // zdecydował, że cel jest wart rzutu. M101/B: koszt i cel w komendzie,
    // żeby etykieta panelu mówiła, za co się płaci.
    const wardInfo = {
      cost: state.pendingWardPay.amount ?? null,
      sourceId: state.pendingWardPay.wardSourceId ?? null,
      targetId: state.pendingWardPay.targetingStackId ?? null,
    };
    if ((state.pendingWardPay.amount ?? 0) <= paymentReachableMana(state, playerId)) {
      legalCommands.push(command('resolve_ward_pay_choice', playerId, { pay: true, ...wardInfo }));
    }
    legalCommands.push(command('resolve_ward_pay_choice', playerId, { pay: false, ...wardInfo }));
    // K/CR 608.2g: jak przy kontr-płatności — zdolności many przed dopłatą.
    for (const { ability, ...offer } of legalManaAbilities(state, playerId)) {
      legalCommands.push(command('activate_ability', playerId, offer));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeOptionalPay) {
    // „You may pay ... When you do, ..." (Panic Spellbomb, Zoraline —
    // Temat 8): tak/nie. Boty płacą (pierwsza oferta).
    // M101/B: jw. — koszt many/życia i źródło w komendzie, żeby gracz wiedział,
    // za co płaci, zanim kliknie (zgłoszenie: dwie identyczne opcje).
    const optionalPayTrigger = state.pendingOptionalPay.ability?.trigger ?? {};
    const optionalPayFollowup = optionalPayFollowupAbility(state.pendingOptionalPay);
    // Audyt PR #162/F-2 (ADR 0017): sama LICZBA celów refleksu nie wystarcza
    // do świadomej decyzji bota. Ambulatory Edifice zawsze widzi co najmniej
    // siebie, lecz zapłata 2 życia tylko po to, by dać własnemu stworowi −1/−1,
    // jest stratą. Komenda niesie więc publiczne id legalnych kandydatów oraz
    // dokładne efekty „When you do”; wycena nie zgaduje ich z nazwy karty.
    const reflexiveTargetIds = state.pendingOptionalPay.requiresTargetDecision
      ? legalTriggerTargetCandidates(state, {
          sourceId: state.pendingOptionalPay.sourceId,
          sourceLki: state.pendingOptionalPay.source ?? null,
          ability: optionalPayFollowup,
          extra: state.pendingOptionalPay.extra ?? {},
        })
      : [];
    const rawReflexiveEffects = Array.isArray(optionalPayFollowup.effect)
      ? optionalPayFollowup.effect
      : [optionalPayFollowup.effect].filter(Boolean);
    const reflexiveEffects = rawReflexiveEffects
      .map((effect) => Object.freeze({ ...effect }));
    const optionalPayInfo = {
      cost: optionalPayTrigger.payMana ?? null,
      costColors: optionalPayTrigger.payColors ?? null,
      lifeCost: optionalPayTrigger.payLife ?? null,
      counterCost: optionalPayTrigger.payCounter ?? null,
      // Batch 67 (Sentry Bot): koszt w licznikach energii — panel i log
      // pokazują „{E}{E}{E}", nie „0 many".
      energyCost: optionalPayTrigger.payEnergy ?? null,
      sourceId: state.pendingOptionalPay.sourceId ?? null,
      // Etap F (CR 603.5 + 603.12): „When you do, [efekt z celem]" — płatność
      // pada przy rozstrzyganiu, zanim wybiera się cel refleksyjnej zdolności.
      // Kandydaci i efekt pozwalają odróżnić cel korzystny od szkodliwego.
      ...(state.pendingOptionalPay.requiresTargetDecision ? {
        reflexiveTargetCount: reflexiveTargetIds.length,
        reflexiveTargetIds: Object.freeze([...reflexiveTargetIds]),
        reflexiveEffects: Object.freeze(reflexiveEffects),
      } : {}),
    };
    // Audyt PR #165 (A-2): „zapłać” tylko przy pokryciu energią (jak oferta
    // kontr-płatności `producibleMana`); „nie płać” zawsze dostępne.
    const energyForPayer = state.players.find((player) => player.id === state.pendingOptionalPay.playerId)?.energy ?? 0;
    const optionalPips = (optionalPayTrigger.payColors ?? []).map(color => [color]);
    const manualUnits = manualManaOfferUnits(state, playerId);
    const payerLife = state.players.find(player => player.id === playerId)?.life ?? 0;
    const counterCost = optionalPayTrigger.payCounter;
    const counterSource = state.objects.get(state.pendingOptionalPay.sourceId);
    if ((optionalPayTrigger.payEnergy ?? 0) <= energyForPayer
      && (optionalPayTrigger.payLife ?? 0) <= payerLife
      && (!counterCost || (counterSource?.zone === 'battlefield' && hasCounter(counterSource, counterCost.counter, counterCost.amount ?? 1)))
      && (((optionalPayTrigger.payMana ?? 0) <= producibleMana(state, playerId, null, {}, optionalPips) + manualUnits.amount
        && (!optionalPips.length || canPayColoredCostForOffer(state, playerId, optionalPips, manualUnits.units)))
        || singleManualTapColorPayable(state, playerId, optionalPayTrigger.payMana ?? 0, optionalPips))) {
      legalCommands.push(command('resolve_optional_pay_choice', playerId, { pay: true, ...optionalPayInfo }));
    }
    legalCommands.push(command('resolve_optional_pay_choice', playerId, { pay: false, ...optionalPayInfo }));
    // K/CR 608.2g: jak przy kontr-płatności — zdolności many przed płatnością.
    for (const { ability, ...offer } of legalManaAbilities(state, playerId)) {
      legalCommands.push(command('activate_ability', playerId, offer));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeSuspendCast) {
    // Suspend (CR 702.62a): jednorazowa decyzja — rzuć zawieszony czar za
    // darmo (ignorując timing) albo zostaw w exile na stałe. Oferta per
    // legalny zestaw celów (i per tryb), jak epic.
    const pending = state.pendingSuspendCast;
    const obj = state.objects.get(pending.objectId);
    if (obj && obj.zone === 'exile' && obj.suspended && obj.timeCounters === 0) {
      if (obj.kind === 'spell') {
        for (const offer of suspendCastOffers(state, playerId, obj)) {
          legalCommands.push(command('resolve_suspend_cast', playerId, offer));
        }
      } else if (simpleSuspendCreature(obj)) {
        legalCommands.push(command('resolve_suspend_cast', playerId, { cast: true, cardId: obj.id }));
      }
    }
  // M203/2: kolejność prezentacji = enumeracja (dawniej odwracał unshift).
    legalCommands.push(command('resolve_suspend_cast', playerId, { cast: false }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeOptionalTrigger) {
    // „You may" bez celu (Angel's Feather, M72 — Curiosity draw, Veiled cloak):
    // tak/nie — boty „tak" (pierwsza oferta = dotychczasowe zachowanie).
    // PRZED celami triggerów — bramka execute dla optional trigger jest
    // wcześniejsza (inaczej oferowany trigger target byłby odrzucany).
    // M167/B (uwaga właściciela): opcjonalny SELF-MILL (Circle of the Land
    // Druid, „you may mill four") — oferta niesie adnotację selfMill z
    // deskryptora efektu (generycznie, ADR 0002), żeby bot wyceniał WYŚCIG
    // BIBLIOTEK zamiast brać fire bezmyślnie (wzorzec cmd.friendly z M150).
    const optionalAbility = state.pendingOptionalTrigger?.ability ?? null;
    const effs = Array.isArray(optionalAbility?.effect) ? optionalAbility.effect
      : (optionalAbility?.effect ? [optionalAbility.effect] : []);
    const selfMillEffect = effs.find((e) => e?.type === 'mill_cards' && !e.targetPlayerId && !e.applyTo);
    // Etap F (CR 603.5): „you may [czasownik] target" — cel wybrano przy
    // kładzeniu na stos, a „tak/nie" pada teraz; oferta niesie cele i te same
    // sygnały intencji co resolve_trigger_target (friendly/debuff/pump/
    // removesTarget — ADR 0002), żeby bot nie odpalił szkodliwego efektu we
    // własnego stwora, gdy był on jedynym legalnym celem.
    const optionalTargets = state.pendingOptionalTrigger?.targets ?? [];
    const optionalTargetInfo = optionalTargets.length > 0 && optionalAbility ? {
      targetIds: [...optionalTargets],
      friendly: triggerTargetEffectFriendly(optionalAbility),
      removesTarget: triggerTargetRemovesTargetOf(optionalAbility),
      ...(triggerTargetDebuffOf(optionalAbility) ? { debuff: triggerTargetDebuffOf(optionalAbility) } : {}),
      ...(triggerTargetPowerPumpOf(optionalAbility) ? { pump: triggerTargetPowerPumpOf(optionalAbility) } : {}),
    } : {};
    legalCommands.push(command('resolve_optional_trigger_choice', playerId, {
      fire: true,
      ...(selfMillEffect ? { selfMill: selfMillEffect.amount ?? 0 } : {}),
      ...optionalTargetInfo,
    }));
    // F1 (uwaga właściciela 2026-09-23c): ODMOWA to zwykły pass — panel rysuje
    // „Dalej (Pass)" (pierwszy przycisk, reguła E), a `execute` przyjmuje go
    // jako rozstrzygnięcie decyzji z `fired: false`. Sama oferta WYKONANIA
    // zostaje PIERWSZA w `legalCommands` (boty i replaye: „pierwsza oferta =
    // dotychczasowe zachowanie").
    legalCommands.push(command('pass_priority', playerId));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeEnterAsCopy) {
    // Enter as copy: najsilniejszy Ally pierwszy (boty / istniejący test),
    // potem słabsze, na końcu odmowa (0/0).
    const pending = state.pendingEnterAsCopy;
    for (const targetId of pending.candidateIds) {
      legalCommands.push(command('resolve_enter_as_copy', playerId, { targetId }));
    }
    // M203/2: „wejdź jako 0/0 (bez kopii)" jest OSTATNIĄ opcją — boty biorą
    // pierwszą ofertę, a domyślnym zamiarem jest skopiowanie Ally.
    legalCommands.push(command('resolve_enter_as_copy', playerId, { targetId: null }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeOpponentTarget) {
    // Cuombajj Witches: przeciwnik wskazuje cel obrażeń. Kolejność ofert
    // deterministyczna (ADR 0005): najpierw stwory AKTYWUJĄCEGO (naturalny
    // wybór), potem reszta, na końcu gracze.
    for (const targetId of opponentTargetCandidates(state, state.pendingOpponentTarget)) {
      legalCommands.push(command('resolve_opponent_target', playerId, { targetId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeCopyTargets) {
    // Storm: cel dla PIERWSZEJ kopii z kolejki. Pierwsza oferta to cel
    // oryginału („zostaw"), dalej pozostali legalni kandydaci — boty biorą
    // pierwszą ofertę, więc domyślnie zachowują cel oryginału.
    const pending = state.pendingCopyTargets;
    const { copyId: headCopyId, targetIndex } = pending.queue[0];
    const copy = state.objects.get(headCopyId);
    const spec = pending.specs[targetIndex];
    const original = (copy?.chosenTargets ?? [])[targetIndex] ?? null;
    const candidates = legalTargetCandidates(state, playerId, spec, copy)
      .filter((id) => id !== original);
    // M203/2: „zostaw cel oryginału" jest PIERWSZĄ ofertą ( Storm: domyślny
    // zamiar gracza i botów), dalej pozostali legalni kandydaci.
    if (original != null) {
      legalCommands.push(command('resolve_copy_targets', playerId, { targetId: original, copyId: copy?.id ?? null, targetIndex }));
    }
    for (const targetId of candidates) {
      legalCommands.push(command('resolve_copy_targets', playerId, { targetId, copyId: copy?.id ?? null, targetIndex }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeDestroyEquipment) {
    // Awaken: destroy:true pierwsze (dotychczasowe auto-TAK / boty).
    legalCommands.push(command('resolve_destroy_equipment_choice', playerId, { destroy: true }));
    legalCommands.push(command('resolve_destroy_equipment_choice', playerId, { destroy: false }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeOptionalSpellEffect) {
    // Fix A/Twiddle: apply:true pierwsze (boty/auto-TAK jak przy destroy).
    const mayPending = state.pendingOptionalSpellEffect;
    const mayInfo = {
      effectType: mayPending.effectType ?? null,
      targetId: mayPending.targetIds?.[0] ?? null,
      sourceCardId: mayPending.sourceCardId ?? null,
    };
    for (const effect of optionalSpellEffectChoices(state, mayPending)) {
      legalCommands.push(command('resolve_optional_spell_effect', playerId, {
        apply: true, ...mayInfo, effectType: effect.type,
        targetId: mayPending.targetIds?.[effect.targetIndex ?? 0] ?? null,
      }));
    }
    legalCommands.push(command('resolve_optional_spell_effect', playerId, { apply: false, ...mayInfo }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeTriggerTarget) {
    // Temat 2 — cel triggera wybiera kontroler: kandydaci w kolejności dawnej
    // polityki (pierwszy = dawny wybór deterministyczny — boty biorą pierwszą
    // ofertę); „up to one"/„you may" (allowNone) dostaje opcję „brak celu"
    // NA KOŃCU listy (unshift przed kandydatami).
    const legal = legalTriggerTargetCandidates(state, triggerTargetHead);
    // M407 (adapter intencji — L28, jedno miejsce): rozdział Sagi ma
    // ability.effect: [] (M172/B — efekty wykonuje fireSagaChapter), więc
    // sygnały intencji czytały PUSTĄ listę i zwracały false — klasa
    // „najmniejszy power" (−20−wartość) miała otwarty kanał w KAŻDYM
    // rozdziale Sag z celem. Efekty rozdziału niesie extra.chapterEffects.
    // Normalizacja jak w helperach intencji (pojedynczy efekt-obiekt też się
    // liczy — Battle-Rattle Shaman `effect: {pump}`, Lotusguard, Ironclad
    // Slayer; warunek sam na Array.isArray przepuszczał je przez adapter
    // jako puste i wracał do klasy „najmniejszy power").
    const abilityEffs = Array.isArray(triggerTargetHead.ability?.effect)
      ? triggerTargetHead.ability.effect
      : (triggerTargetHead.ability?.effect ? [triggerTargetHead.ability.effect] : []);
    const intentAbility = abilityEffs.length > 0
      ? triggerTargetHead.ability
      : { effect: triggerTargetHead.extra?.chapterEffects ?? [] };
    // M150/A: flaga `friendly` (pump/licznik na własnym) niesiona w komendzie,
    // żeby bot NIE celował przyjaznego pumpu w WROGIEGO stwora.
    const triggerFriendly = triggerTargetEffectFriendly(intentAbility);
    // B (znalezisko testera): debuff P/T w komendzie (jak friendly z M150) —
    // bot premiuje zabójstwo, nie największy cel.
    const triggerDebuff = triggerTargetDebuffOf(intentAbility);
    // B (Battle-Rattle Shaman): pump siły w komendzie (jak debuff) —
    // bot celuje stwora zdolnego do ataku, nie największego chorego.
    // Audyt PR #183/F2: dynamiczny pump siły (Beastmaster `source_power`)
    // rozwiązuje TEN SAM resolver co efekt (resolvePumpDelta), na żywym
    // źródle albo LKI — jak triggerDamageField niżej. Bez tego oferta nie
    // miała `pump` i bot nie stosował polityki ataku (Shaman).
    const triggerSourceObject = state.objects.get(triggerTargetHead.sourceId) ?? triggerTargetHead.sourceLki ?? null;
    const triggerPump = triggerTargetPowerPumpOf(intentAbility, (value) => resolvePumpDelta(value, state, triggerSourceObject));
    // C (Academy Journeymage): flaga usunięcia celu (jak friendly —
    // zawsze bool): bot liczy zrywanie aur przyklejonych do celu.
    const triggerRemovesTarget = triggerTargetRemovesTargetOf(intentAbility);
    // M407 (uwaga z gry — Shiva/Mesmerize): sygnał daru ewazji (jak pump) —
    // bot wycenia cel zdolnością ataku, nie rozmiarem.
    const triggerEvasionGrant = triggerTargetEvasionGrantOf(intentAbility);
    // F (zgłoszenie właściciela 2026-10-08, Warmaker Gunship): KWOTA obrażeń
    // triggera w komendzie (jak debuff/pump) — bot premiuje obrażenia
    // ŚMIERTELNE (CR 704.5g), a bez kwoty widział wyłącznie rozmiar celu, więc
    // wolał 2/4 (38) nad 1/1 (33) i marnował zdolność. Kwotę liczy TEN SAM
    // resolver co rozstrzyganie (L41 — jeden odczyt dla oferty i efektu), więc
    // liczba w ofercie równa się liczbie w efekcie; wariant zależny od CELU
    // (Bring Low) dla różnych kandydatów daje różną kwotę. Triggerów
    // obrażeniowych WIELOCELOWYCH katalog nie ma — pole tylko w ścieżce
    // jednocelowej (wielocelowa ma własny budżet `damage_divided`).
    const triggerDamageEffect = triggerTargetDamageEffectOf(intentAbility);
    // F11: ustawienie BAZY nie jest ani zawsze buffem, ani zawsze debuffem.
    // Dla pojedynczego, liczbowego efektu wyliczamy hipotetyczne P/T przez te
    // same warstwy co resolution, bez mutowania obiektu ani licznika czasu.
    // To oszacowanie przy wyborze celu, nie obietnica stanu przy rozstrzygnięciu.
    const baseEffect = abilityEffs.length === 1 && abilityEffs[0]?.type === 'set_base_pt_until_end_of_turn'
      ? abilityEffs[0] : null;
    const triggerBaseStatField = (targetId) => {
      if (!baseEffect || !Number.isFinite(baseEffect.power ?? 4) || !Number.isFinite(baseEffect.toughness ?? 4)) return {};
      const target = state.objects.get(targetId);
      if (!target || target.zone !== 'battlefield' || target.kind !== 'creature') return {};
      const beforeP = effectivePower(target, state), beforeT = effectiveToughness(target, state);
      const hypothetical = { ...target, tempBasePT: { power: baseEffect.power ?? 4, toughness: baseEffect.toughness ?? 4, ts: (state.timestampSeq ?? 0) + 1 } };
      const afterP = effectivePower(hypothetical, state), afterT = effectiveToughness(hypothetical, state);
      if (![beforeP, beforeT, afterP, afterT].every(Number.isFinite)) return {};
      return { setBaseStats: { powerDelta: afterP - beforeP, toughnessDelta: afterT - beforeT, toughnessAfter: afterT } };
    };
    const triggerDamageField = (targetId) => {
      if (!triggerDamageEffect) return {};
      // C (2026-11-04, Magma Pummeler): ten sam odczyt co rozstrzygnięcie
      // (effects.js `damage` → resolveDamageAmount z `context`). Bez kontekstu
      // zdarzenia `amountFromContext:'countersRemoved'` nie miało wartości,
      // oferta nie niosła `damage`, a bot omijał wspólną politykę obrażeń i
      // wybierał największe ciało. LKI źródła jak w legalTriggerTargetCandidates
      // (CR 603.10/608.2h) — refleks działa także po śmierci źródła.
      const amount = resolveDamageAmount(state, triggerDamageEffect, triggerSourceObject, targetId, triggerTargetHead.extra ?? {});
      return Number.isFinite(amount) ? { damage: amount } : {};
    };
    // M157/F4(a): wielocelowy trigger (count > 1, „each of up to N") —
    // warianty = podzbiory celów o rozmiarze 1..count (bez powtórzeń,
    // porządek deterministyczny) + zero celów przy upTo. CAP 32 wariantów
    // (L19 — enumeracja kombinacyjna ma limit w dniu narodzin). Pary
    // najbardziej wartościowe (pełny efekt) lądują jako PIERWSZE oferty.
    const multiSpecOffer = triggerTargetHead.ability?.trigger?.requiresTarget;
    const multiCountOffer = Number.isInteger(multiSpecOffer?.count) && multiSpecOffer.count > 1
      ? multiSpecOffer.count : 1;
    if (multiCountOffer > 1) {
      // G, etap 2: ziarna zamiast kompletu podzbiorów (F). Pierwsza oferta
      // jak dawniej = pełny zestaw najwcześniejszych kandydatów (M203/2),
      // wariant pusty („up to") na końcu; resztę zestawów kontroler
      // konstruuje z deskryptora, a execute waliduje — bez ucinania.
      for (const targetIds of triggerTargetSeedSubsets(legal, multiCountOffer, Boolean(multiSpecOffer.upTo))) {
        // Zgłoszenie V (2026-11-09): to ZIARNA (reprezentanci klas zbiorów),
        // nie pełna enumeracja — wybór gracza buduje kreator
        // (`src/table/target-set-commands.js`), a `execute` waliduje każdy
        // legalny podzbiór niezależnie od tej listy. Nie doklejać tu
        // znaczników: kontrakt `execute` jest czysto legalnościowy (pin E/4).
        legalCommands.push(command('resolve_trigger_target', playerId, { targetIds: [...targetIds], friendly: triggerFriendly, removesTarget: triggerRemovesTarget, ...(triggerDebuff ? { debuff: triggerDebuff } : {}), ...(triggerPump ? { pump: triggerPump } : {}), ...(triggerEvasionGrant ? { evasionGrant: true } : {}) }));
      }
    } else {
      // M203/2 (konwencja „prezentacja = enumeracja"): kandydaci w kolejności
      // dawnej polityki (pierwszy = dawny wybór deterministyczny — boty biorą
      // pierwszą ofertę), a odmowa („up to one"/„you may") jest OSTATNIA —
      // dawniej wymuszało to odwrócenie przez unshift.
      for (const targetId of legal) {
        legalCommands.push(command('resolve_trigger_target', playerId, { targetId, friendly: triggerFriendly, removesTarget: triggerRemovesTarget, ...triggerDamageField(targetId), ...triggerBaseStatField(targetId), ...(triggerDebuff ? { debuff: triggerDebuff } : {}), ...(triggerPump ? { pump: triggerPump } : {}), ...(triggerEvasionGrant ? { evasionGrant: true } : {}) }));
      }
      if (triggerTargetHead.allowNone) {
        legalCommands.push(command('resolve_trigger_target', playerId, { targetId: null, friendly: triggerFriendly, removesTarget: triggerRemovesTarget, ...triggerDamageField(null), ...(triggerDebuff ? { debuff: triggerDebuff } : {}), ...(triggerPump ? { pump: triggerPump } : {}), ...(triggerEvasionGrant ? { evasionGrant: true } : {}) }));
      }
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeMoonlitChoice) {
    // Moonlit Meditation (Temat 9): „you may instead create copies" — tak/nie.
    legalCommands.push(command('resolve_moonlit_choice', playerId, { replace: true }));
    legalCommands.push(command('resolve_moonlit_choice', playerId, { replace: false }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeLandTypeChoice) {
    // Wybór podstawowego typu landa (Unstable Frontier): 5 opcji.
    for (const landType of ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']) {
      legalCommands.push(command('resolve_land_type_choice', playerId, { landType }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeLibraryPlacement) {
    // M177/D (Vanish from Sight): właściciel wybiera wierzch albo spód
    // SWOJEJ biblioteki dla odsyłanego permanentu.
    legalCommands.push(command('resolve_library_placement', playerId, { placement: 'bottom' }));
    legalCommands.push(command('resolve_library_placement', playerId, { placement: 'top' }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeEscapeExile) {
    // M241: decyzja kosztu Escape — ziarna okien cyklicznych grobu (dawniej
    // cap deterministyczny po kolejności grobu — M103/D), dla botów i fuzzera;
    // gracz dostaje wizard multiselect po kandydatach i komponuje komendę sam
    // (walidacja silnika jest i tak niezależna).
    const pending = state.pendingEscapeExile;
    // G, etap 3: ziarna = okna cykliczne grobu (pierwsze = kolejność grobu,
    // jak dawna pierwsza oferta); bot/wizard konstruują własny zestaw
    // z deskryptora pendingEscapeExile, execute waliduje — bez ucinania.
    const results = pending.exileCount > 0 ? cyclicWindows(pending.candidateIds, pending.exileCount) : [[]];
    const seenExile = new Set();
    for (const exileIds of results) {
      const key = [...exileIds].sort().join('|');
      if (seenExile.has(key)) continue;
      seenExile.add(key);
      legalCommands.push(command('resolve_escape_exile', playerId, { exileIds }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeDelveExile) {
    // CR 702.66 (Batch 57/B4): gracz wybiera DOWOLNĄ liczbę kart (0..limit),
    // więc oferta niesie ziarna o liczbie z widełek opłacalnych
    // (`affordableCounts` liczy się w deklaracji — L48: oferta nie publikuje
    // wariantu, którego płatność odrzuci); dawny kap ofert zniknął. Dla botów
    // i fuzzera; gracz dostaje wizard multiselect i komponuje komendę sam.
    const pending = state.pendingDelveExile;
    // G, etap 3: ziarna per OPŁACALNA liczba (okna cykliczne grobu);
    // bot/wizard konstruują własny zestaw z deskryptora
    // pendingDelveExile, execute waliduje — bez ucinania.
    const affordableCounts = [...(pending.affordableCounts ?? [])].sort((a, b) => a - b);
    const seenDelve = new Set();
    for (const count of affordableCounts) {
      for (const exileIds of cyclicWindows(pending.candidateIds, count)) {
        const key = [...exileIds].sort().join('|');
        if (seenDelve.has(key)) continue;
        seenDelve.add(key);
        legalCommands.push(command('resolve_delve_exile', playerId, { exileIds }));
      }
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeDiscardChoice) {
    // Oczekująca decyzja odrzucenia (Temat 4): decydent wybiera KARTĘ z ręki.
    // Kolejność ofert wg polityki (deterministycznej — ADR 0005): koszt →
    // najtańsza pierwsza (kontroler zostawia droższe), efekt → najdroższa
    // pierwsza (wymuszone odrzucenie zabiera najlepsze). Proste boty biorą
    // pierwszą ofertę, więc zachowują dotychczasową politykę.
    const pending = state.pendingDiscardChoice;
    const valueOf = (id) => state.objects.get(id)?.manaCost ?? 0;
    const ordered = [...pending.handIds].sort((a, b) => (pending.purpose === 'cost' ? valueOf(a) - valueOf(b) : valueOf(b) - valueOf(a)));
    for (const cardId of ordered) {
      legalCommands.push(command('resolve_discard_choice', playerId, { cardId }));
    }
    // M109 (Nightsnare): „You MAY choose" — jawna oferta rezygnacji na końcu
    // listy (bot bierze pierwszą ofertę, więc domyślnie jednak wybiera kartę).
    if (pending.allowDecline) {
      legalCommands.push(command('resolve_discard_choice', playerId, { cardId: null }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeHandTopChoice) {
    // Oczekująca decyzja „karta z ręki na wierzch" (Chittering Rats): cel
    // wybiera kartę z własnej ręki. Polityka: najtańsza pierwsza (jak
    // dotychczasowy deterministyczny „najgorsza karta").
    const pending = state.pendingHandTopChoice;
    const valueOf = (id) => state.objects.get(id)?.manaCost ?? 0;
    const ordered = [...pending.handIds].sort((a, b) => valueOf(a) - valueOf(b));
    for (const cardId of ordered) {
      legalCommands.push(command('resolve_hand_top_choice', playerId, { cardId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeSacrifice) {
    // Oczekująca decyzja poświęcenia (Grave Exchange): cel wybiera stwora
    // do poświęcenia spośród kandydatów (resolve_sacrifice_choice).
    // Batch 53 (Glorifier): „you may sacrifice another creature or artifact"
    // — dodatkowa oferta `skip` (bez refleksu).
    // C-R3a (audyt Batch53): flaga `reflexReady` — czy refleksyjna zdolność
    // „When you do" realnie ma na kim działać (kandydaci celów jak dla
    // triggerów, L48; precedens cmd.friendly z M150). Anotujemy TYLKO decyzje
    // z reflekssem (reflexiveAbility) — Grave Exchange (ofiara obowiązkowa,
    // bez refleksu) zostaje bez flagi, a jego polityka „najsłabszy pierwszy"
    // nietknięta. Brak kandydata celu = poświęcenie jałowe → bot ma jawny
    // sygnał, by wybrać skip zamiast palić permanent za nic.
    const reflexAbility = state.pendingSacrifice.reflexiveAbility ?? null;
    const reflexReady = reflexAbility == null ? undefined : (!reflexAbility.trigger?.requiresTarget
      || legalTriggerTargetCandidates(state, { sourceId: state.pendingSacrifice.sourceId, ability: reflexAbility }).length > 0);
    if (state.pendingSacrifice.optional) {
      legalCommands.push(command('resolve_sacrifice_choice', playerId, { skip: true, ...(reflexReady === undefined ? {} : { reflexReady }) }));
    }
    for (const targetId of state.pendingSacrifice.candidateIds) {
      if (!isValidPendingSacrificeTarget(state, state.pendingSacrifice, targetId)) continue;
      legalCommands.push(command('resolve_sacrifice_choice', playerId, { targetId, ...(reflexReady === undefined ? {} : { reflexReady }) }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeAmassChoice) {
    // Amass z wieloma armiami (CR 701.47): gracz wybiera, która Army dostaje
    // liczniki. Boty biorą pierwszą ofertę (pierwsza armia — zachowanie).
    for (const armyId of state.pendingAmass.armyIds) {
      legalCommands.push(command('resolve_amass_choice', playerId, { armyId, amount: state.pendingAmass.amount }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeFoodChoice) {
    // Oczekująca decyzja poświęcenia Food (Insatiable Appetite):
    // poświęć Food (+5/+3) lub nie (+3/+3).
    // PMSSB-22/F3 (zgłoszenie właściciela): bot musi wiedzieć, KTÓREGO stwora
    // dotyczy decyzja — bez celu w komendzie nie da się policzyć, czy +5/+5
    // zmienia wynik walki względem wariantu zachowania Food — liczby obu
    // wariantów niesie DESKRYPTOR karty, a decydent dostaje je w widoku
    // (`view.foodChoice`, O3/U5); komenda niesie tylko cel.
    const foodTargetId = state.pendingFoodChoice.creatureId ?? null;
    legalCommands.push(command('resolve_food_choice', playerId, { sacrifice: true, creatureId: foodTargetId }));
    legalCommands.push(command('resolve_food_choice', playerId, { sacrifice: false, creatureId: foodTargetId }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeDiscover) {
    // Oczekująca decyzja Discover (Geological Appraiser): rzuć bez kosztu
    // albo weź do ręki (CR 701.57a). Historia: M280/F zamknął ofertę dla
    // czarów celowanych/modalnych/X/z kosztem dodatkowym, bo ścieżka rzutu
    // nie enumerowała celów (czar fizzlował — CR 608.2b). Etap F/4 usuwa to
    // ograniczenie u źródła: cele, tryby, X = 0 (CR 107.3b) i koszt dodatkowy
    // są enumerowane jak w pozostałych oknach rzutu bez kosztu many.
    const discoverCard = state.objects.get(state.pendingDiscover.foundExileId);
    // Etap F/4: oferta = walidacja (L48) — czar: warianty celów/trybu/X = 0/
    // kosztu dodatkowego z `freeSpellCastOffers` (te same, co w execute
    // `castSpellWithoutManaCost`); aura: gospodarz z generatora aur w trybie
    // bez kosztu many; permanent: jeden wariant. `objectId`/`cardId` jadą
    // dla etykiety UI (nazwa karty, tryb, cele — M91).
    const discoverIds = { objectId: state.pendingDiscover.foundExileId, cardId: discoverCard?.cardId ?? null };
    if (discoverCard?.kind === 'spell') {
      for (const offer of freeSpellCastOffers(state, playerId, discoverCard)) {
        const { cardId: _offerObjectId, ...choice } = offer;
        legalCommands.push(command('resolve_discover_choice', playerId, { castFree: true, ...choice, ...discoverIds }));
      }
    } else if (discoverCard?.aura) {
      for (const cast of legalAuraCastsForObject(state, playerId, discoverCard, { withoutManaCost: true })) {
        legalCommands.push(command('resolve_discover_choice', playerId, { castFree: true, targets: [cast.targetId], ...discoverIds }));
      }
    } else if (discoverCard && ['creature', 'artifact', 'enchantment'].includes(discoverCard.kind)) {
      legalCommands.push(command('resolve_discover_choice', playerId, { castFree: true, ...discoverIds }));
    }
    legalCommands.push(command('resolve_discover_choice', playerId, { castFree: false }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeExplore) {
    // Oczekująca decyzja Explore (Guidestone Compass): wierzch albo grób.
    legalCommands.push(command('resolve_explore_choice', playerId, { putInGraveyard: true }));
    legalCommands.push(command('resolve_explore_choice', playerId, { putInGraveyard: false }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeCraftExile) {
    // Oczekująca decyzja Craft exile (Lodestone Needle): wybór artefaktu
    // do wygnania (z battlefield lub graveyard).
    for (const targetId of state.pendingCraftExile.candidateIds) {
      legalCommands.push(command('resolve_craft_exile', playerId, { targetId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeAuraHost) {
    // Audyt PR #130 (D): wariant na każdego legalnego gospodarza aury — gracz
    // wybiera, kogo zaczarować (CR 303.4f). Panel rysuje je zwykłą listą opcji
    // (nazwa gospodarza w etykiecie), więc nie potrzeba osobnego kreatora.
    // Sesja 2026-09-21 (gospodarz-GRACZ): kandydatami bywają też GRACZE
    // („Enchant player" wracające z grobu) — oferta musi nieść OBA zbiory,
    // inaczej klątka nie ma żadnego wariantu (L48: oferta = walidacja).
    for (const auraHostId of [...state.pendingAuraHost.candidateIds, ...(state.pendingAuraHost.candidatePlayerIds ?? [])]) {
      legalCommands.push(command('resolve_aura_host', playerId, { auraHostId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeHandCreature) {
    // Oczekująca decyzja Dragon Arch: wybór wielokolorowego stwora z ręki
    // (resolve_hand_creature) albo nic — „you may" (targetId: null).
    legalCommands.push(command('resolve_hand_creature', playerId, { targetId: null }));
    for (const targetId of state.pendingHandCreature.candidateIds) {
      legalCommands.push(command('resolve_hand_creature', playerId, { targetId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeExploit) {
    // M69 (Exploit; M361/B1: także źródło, VOW Release Notes): poświęć DOWOLNEGO
    // stwora kontrolera (kandydaci żywi) albo skip.
    const pending = state.pendingExploits[0];
    for (const targetId of pending.candidateIds) {
      const candidate = state.objects.get(targetId);
      if (!candidate || candidate.zone !== 'battlefield' || candidate.kind !== 'creature') continue;
      // C (zgłoszenie właściciela 2026-09-10): `sourceId` — źródło exploita to
      // jawny permanent na polu bitwy, a bez niego decydujący nie wie, CO robi
      // trigger exploita (Gurmag Drowner miele 3 karty, Silumgar Butcher nie
      // miele nic), więc nie może ocenić ryzyka deck-outu (ADR 0017: to, co
      // potrzebne do decyzji, musi być w widoku).
      legalCommands.push(command('resolve_exploit_choice', playerId, { targetId, sourceId: pending.sourceId }));
    }
    legalCommands.push(command('resolve_exploit_choice', playerId, { skip: true, sourceId: pending.sourceId }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeRevealExile) {
    // M69 (Dreams of Steel and Oil): najpierw wybór z ręki, potem z grobu.
    // Wybór jest OBOWIĄZKOWY („You choose an artifact or creature card from
    // it" — bez „up to one"): odmowa tylko, gdy brak kandydatów w danej strefie
    // (wtedy etap jest pomijany automatycznie przez handler).
    const pending = state.pendingRevealExile;
    if (pending.stage === 'hand') {
      if (pending.handIds.length === 0) {
        // brak kart w ręce — etap pomijany (handler z null przechodzi do grobu)
        legalCommands.push(command('resolve_reveal_exile_hand', playerId, { cardId: null }));
      } else {
        for (const handId of pending.handIds) legalCommands.push(command('resolve_reveal_exile_hand', playerId, { cardId: handId }));
      }
    } else if (pending.stage === 'grave') {
      if (pending.graveIds.length === 0) {
        legalCommands.push(command('resolve_reveal_exile_grave', playerId, { cardId: null }));
      } else {
        for (const graveId of pending.graveIds) legalCommands.push(command('resolve_reveal_exile_grave', playerId, { cardId: graveId }));
      }
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeDevour) {
    // Oczekująca decyzja devour: po jednym kandydacie na krok (liczone
    // dynamicznie — poświęceni odpadają) albo zakończenie { done: true }.
    for (const targetId of legalDevourCandidates(state, state.pendingDevours[0])) {
      legalCommands.push(command('resolve_devour_choice', playerId, { targetId }));
    }
    legalCommands.push(command('resolve_devour_choice', playerId, { done: true }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeEndure) {
    // Oczekująca decyzja endure: liczniki (tylko gdy źródło wciąż stworem na
    // polu bitwy) albo token Spirit N/N biały (zawsze).
    const endureSource = state.objects.get(state.pendingEndures[0].sourceId);
    if (endureSource && endureSource.zone === 'battlefield' && endureSource.kind === 'creature') {
      legalCommands.push(command('resolve_endure_choice', playerId, { mode: 'counters' }));
    }
    legalCommands.push(command('resolve_endure_choice', playerId, { mode: 'token' }));
  } else if (state.status === 'active' && !blockedByOthersDecision && pendingDeliriumHead && pendingDeliriumHead.playerId === playerId) {
    // Oczekujący wybór celu delirium: spośród stworów poszkodowanego gracza
    // (dynamicznie; ślepy wpis wyczyści execute — tu zostawiamy pustą ofertę).
    for (const targetId of legalDeliriumTargetCandidates(state, pendingDeliriumHead)) {
      legalCommands.push(command('resolve_delirium_target', playerId, { targetId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && pendingMentorHead && pendingMentorHead.playerId === playerId) {
    // Oczekujący wybór celu mentora: atakujący stwory kontrolera o mniejszej
    // sile niż źródło (dynamicznie; ślepy wpis wyczyści execute).
    for (const targetId of legalMentorCandidates(state, pendingMentorHead)) {
      legalCommands.push(command('resolve_mentor_target', playerId, { targetId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeGraveyardToTop) {
    // Oczekująca decyzja Forever Young: karta-stwora z grobu na wierzch
    // (dynamicznie — przeniesione odpadają) albo zakończenie { done: true }.
    for (const targetId of graveyardToTopCandidates(state, state.pendingGraveyardToTop.playerId, state.pendingGraveyardToTop.filter)) {
      legalCommands.push(command('resolve_graveyard_top_choice', playerId, { targetId }));
    }
    legalCommands.push(command('resolve_graveyard_top_choice', playerId, { done: true }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeLegendChoice) {
    // Oczekujący wybór prawa legend (CR 704.5j): kandydaci to duplikaty —
    // gracz wskazuje, który permanent o danej nazwie ZOSTAJE na polu bitwy.
    for (const keepId of state.pendingLegendChoice.candidateIds) {
      legalCommands.push(command('resolve_legend_choice', playerId, { keepId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeIndex) {
    // Index (APC): reorder top 5 — warianty permutacji, pierwsza oferta = oryginalna kolejność
    const pending = state.pendingIndex;
    // Dla testów: oferujemy jedną komendę z oryginalną kolejnością; execute przyjmuje dowolną permutację
    legalCommands.push(command('resolve_index_choice', playerId, { order: [...pending.objectIds] }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeLookTopN) {
    // Gurmag Drowner: wybierz JEDNĄ z wierzchu do ręki (reszta do grobu).
    const pending = state.pendingLookTopN;
    for (const objectId of pending.objectIds) {
      legalCommands.push(command('resolve_look_top_choice', playerId, { cardId: objectId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeManifestDread) {
    // Manifest Dread: wybierz, którą z 2 kart zmanifestować (druga do grobu).
    const pending = state.pendingManifestDread;
    for (const objectId of pending.objectIds) {
      legalCommands.push(command('resolve_manifest_dread', playerId, { cardId: objectId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeSatyrLook) {
    // Satyr Wayfinder: wybierz LĄD z odsłoniętych do ręki ALBO zrezygnuj
    // (pickId: null — „you may\"). Reszta i tak idzie do grobu.
    const pending = state.pendingSatyrLook;
    // M184/Z3: Blanchwood Prowler — odmowa daje licznik +1/+1; komenda niesie
    // flagę, żeby UI opisało stawkę decyzji.
    const satyrExtra = pending.counterIfNoneSourceId ? { counterIfNone: true } : {};
    legalCommands.push(command('resolve_satyr_look_choice', playerId, { pickId: null, ...satyrExtra }));
    for (const pickId of pending.pickIds) {
      legalCommands.push(command('resolve_satyr_look_choice', playerId, { pickId, ...satyrExtra }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeRevealChoice) {
    // M158/Batch 39 (Invasion of the Giants II): „you may reveal a Giant
    // card from your hand" — warianty per karta podtypu + rezygnacja.
    const pending = state.pendingRevealChoice;
    legalCommands.push(command('resolve_reveal_choice', playerId, { cardId: null }));
    for (const id of pending.cardIds) {
      legalCommands.push(command('resolve_reveal_choice', playerId, { cardId: id }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && state.pendingDamageDivision
    && state.pendingDamageDivision.playerId === playerId) {
    // M166/D (Inferno Titan) + G, etap 2: kwoty podziału jako ziarna
    // (koncentracje + podział równy); wizard i kontrolerzy konstruują
    // własne kwoty z deskryptora pendingDamageDivision, execute waliduje.
    const pending = state.pendingDamageDivision;
    for (const amounts of damageDivisionSeeds(pending.total, pending.targetIds.length)) {
      legalCommands.push(command('resolve_damage_division', playerId, { amounts }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision
    && state.pendingGraveFreeCast && state.pendingGraveFreeCast.playerId === playerId) {
    // M174/E (Halo Forager) — SEKWENCYJNE modale (zgłoszenie właściciela, sekcja A):
    // etap 'x' (wybór X), 'card' (wybór czaru MV==X), 'target' (wybór celu/trybu).
    // Poprzednia enumeracja kombinatoryczna X×karta×cele w jednym modalu — MASAKRA.
    const pendingGfc = state.pendingGraveFreeCast;
    const hasStage = pendingGfc.stage != null;
    const gfcStage = hasStage ? pendingGfc.stage : 'legacy';
    // Rezygnacja dostępna na KAŻDYM etapie
    legalCommands.push(command('resolve_grave_free_cast', playerId, { decline: true }));
    if (!hasStage) {
      // LEGACY path — stare testy ustawiają pending bez stage; zachowaj stary iloczyn dla zieloności testów przed migracją
      for (const graveId of state.zones.graveyard) {
        const card = state.objects.get(graveId);
        if (!card || card.zone !== 'graveyard' || card.kind !== 'spell') continue;
        if (!['instant', 'sorcery'].includes(card.spell?.timing)) continue;
        const xValue = card.manaCost ?? 0;
        const graveBudget = producibleMana(state, playerId, null, spellManaPurpose(card), []);
        if (graveBudget < xValue) continue;
        for (const offer of freeSpellCastOffers(state, playerId, card)) {
          const offerMana = xValue + (card.spell?.fireball ? Math.max(0, (offer.targets ?? []).length - 1) : 0) + (offer.payAltCost === true ? (card.spell?.additionalCost?.orPayMana ?? 0) : 0);
          if (offerMana > graveBudget) continue;
          legalCommands.push(command('resolve_grave_free_cast', playerId, {
            objectId: graveId, cardId: card.cardId, xValue,
            targets: offer.targets,
            ...(offer.damageDivision ? { damageDivision: offer.damageDivision, ...(offer.divisionChoice ? { divisionChoice: offer.divisionChoice } : {}) } : {}),
            ...(offer.targetChoice ? { targetChoice: offer.targetChoice } : {}),
            ...(offer.sacrificeTargetId != null ? { sacrificeTargetId: offer.sacrificeTargetId } : {}),
            ...(offer.payAltCost === true ? { payAltCost: true } : {}),
            ...(offer.discardCardIds ? { discardCardIds: offer.discardCardIds, discardChoice: offer.discardChoice } : {}),
            ...(offer.modeIndex != null ? { modeIndex: offer.modeIndex } : {}),
            ...(offer.stunTargetId != null ? { stunTargetId: offer.stunTargetId } : {}),
          }));
        }
      }
    } else if (gfcStage === 'x') {
      // O1 (audyt PR #156): oferta = walidacja (L48) — ten sam odczyt
      // eligibilnych X co w execute(); jedna funkcja, zero kopii filtra.
      for (const xValue of graveFreeCastEligibleXValues(state, playerId)) {
        legalCommands.push(command('resolve_grave_free_cast', playerId, { xValue }));
      }
    } else if (gfcStage === 'card') {
      const xValue = pendingGfc.xValue;
      for (const graveId of state.zones.graveyard) {
        const card = state.objects.get(graveId);
        if (!card || card.zone !== 'graveyard' || card.kind !== 'spell') continue;
        if (!['instant', 'sorcery'].includes(card.spell?.timing)) continue;
        if ((card.manaCost ?? 0) !== xValue) continue;
        const graveBudget = producibleMana(state, playerId, null, spellManaPurpose(card), []);
        if (graveBudget < xValue) continue;
        let hasOffer = false;
        for (const offer of freeSpellCastOffers(state, playerId, card)) {
          const offerMana = xValue + (card.spell?.fireball ? Math.max(0, (offer.targets ?? []).length - 1) : 0) + (offer.payAltCost === true ? (card.spell?.additionalCost?.orPayMana ?? 0) : 0);
          if (offerMana <= graveBudget) { hasOffer = true; break; }
        }
        if (!hasOffer) continue;
        legalCommands.push(command('resolve_grave_free_cast', playerId, { objectId: graveId, cardId: card.cardId, xValue }));
      }
    } else if (gfcStage === 'target') {
      const card = state.objects.get(pendingGfc.objectId);
      if (!card || card.zone !== 'graveyard' || card.kind !== 'spell') {
        // karta zniknęła — tylko rezygnacja pozostaje (już wystawiona)
      } else {
        const xValue = pendingGfc.xValue;
        const graveBudget = producibleMana(state, playerId, null, spellManaPurpose(card), []);
        for (const offer of freeSpellCastOffers(state, playerId, card)) {
          const offerMana = xValue + (card.spell?.fireball ? Math.max(0, (offer.targets ?? []).length - 1) : 0) + (offer.payAltCost === true ? (card.spell?.additionalCost?.orPayMana ?? 0) : 0);
          if (offerMana > graveBudget) continue;
          legalCommands.push(command('resolve_grave_free_cast', playerId, {
            objectId: pendingGfc.objectId, cardId: card.cardId, xValue,
            targets: offer.targets,
            ...(offer.damageDivision ? { damageDivision: offer.damageDivision, ...(offer.divisionChoice ? { divisionChoice: offer.divisionChoice } : {}) } : {}),
            ...(offer.targetChoice ? { targetChoice: offer.targetChoice } : {}),
            ...(offer.sacrificeTargetId != null ? { sacrificeTargetId: offer.sacrificeTargetId } : {}),
            ...(offer.payAltCost === true ? { payAltCost: true } : {}),
            ...(offer.discardCardIds ? { discardCardIds: offer.discardCardIds, discardChoice: offer.discardChoice } : {}),
            ...(offer.modeIndex != null ? { modeIndex: offer.modeIndex } : {}),
            ...(offer.stunTargetId != null ? { stunTargetId: offer.stunTargetId } : {}),
          }));
        }
      }
    }
  } else if (state.status === 'active' && !blockedByOthersDecision
    && state.pendingHandFreeCast && state.pendingHandFreeCast.playerId === playerId) {
    // Batch 57/B6a (Baral and Kari Zev): oferta = rezygnacja + rzut per karta
    // z ręki (i per wariant celów/trybu/kosztu dodatkowego). Warianty liczy
    // ten sam predykat co bramka wykonania (`handFreeCastOffers`, L48).
    legalCommands.push(command('resolve_hand_free_cast', playerId, { decline: true }));
    for (const offer of handFreeCastOffers(state, playerId, state.pendingHandFreeCast)) {
      legalCommands.push(command('resolve_hand_free_cast', playerId, {
        objectId: offer.objectId, cardId: offer.cardId,
        targets: offer.targets ?? [],
        ...(offer.modeIndex != null ? { modeIndex: offer.modeIndex } : {}),
        ...(offer.stunTargetId != null ? { stunTargetId: offer.stunTargetId } : {}),
        ...(offer.sacrificeTargetId != null ? { sacrificeTargetId: offer.sacrificeTargetId } : {}),
        ...(offer.payAltCost === true ? { payAltCost: true } : {}),
        // Etap F/4: X czaru (zawsze 0 — CR 107.3b) i karty odrzucane jako
        // koszt dodatkowy (F/4b) — pola oferty jadą do komendy (L48).
        ...(offer.xValue != null ? { xValue: offer.xValue } : {}),
        ...(offer.discardCardIds ? { discardCardIds: offer.discardCardIds, discardChoice: offer.discardChoice } : {}),
        // CR 601.2d: podział obrażeń (Fiery Justice) — część wariantu rzutu;
        // bez niego `handFreeCastOfferMatches` nie dopasuje oferty.
        ...(offer.damageDivision ? { damageDivision: offer.damageDivision, ...(offer.divisionChoice ? { divisionChoice: offer.divisionChoice } : {}) } : {}),
        ...(offer.targetChoice ? { targetChoice: offer.targetChoice } : {}),
      }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision
    && state.pendingExileCast && state.pendingExileCast.playerId === playerId) {
    // Vaan, Street Thief (FIN): oferta = rezygnacja (→ Treasure) + rzut TERAZ
    // z ziarnem celów (epicCastOffers) dla prostej karty, na którą gracza
    // stać. Zakres tożsamy z bramką resolve_exile_cast (L48: oferta = walidacja
    // — inaczej reject i crash bota). Land i karty spoza zakresu → sama
    // rezygnacja (zgodnie z „If you don't, create a Treasure token").
    const exilePending = state.pendingExileCast;
    const exileCard = state.objects.get(exilePending.objectId);
    // A92/5: trzecia kopia filtra zniknęła — oferta liczy zakres tym samym
    // predykatem co bramka `resolve_exile_cast` (L48).
    const exileCastable = outsideHandCastScope(exileCard, {
      allowTargets: true, allowModes: true, allowAdditionalCost: true, allowX: true, allowAura: true,
    });
    legalCommands.push(command('resolve_exile_cast', playerId, {
      cast: false, objectId: exilePending.objectId, cardId: exilePending.cardId,
    }));
    if (exileCastable && exileCard.zone === 'exile') {
      // CR 109.4: podczas rzutu z okna Vaana kontrolerem czaru staje się
      // `playerId` — zniżki kosztów i legalne cele (bestow/X) liczą się dla
      // rzucającego, tak jak po przełączeniu controllerId w `execute`.
      const exileCastObj = exileCard.controllerId !== playerId
        ? Object.freeze({ ...exileCard, controllerId: playerId })
        : exileCard;
      // Jeden wzorzec komendy dla WSZYSTKICH wariantów rzutu (cele, tryb,
      // koszt dodatkowy, X, gospodarz aury) — L48: oferta niesie dokładnie to,
      // co potem rozlicza bramka `resolve_exile_cast`.
      const pushExileCast = (offer) => {
        legalCommands.push(command('resolve_exile_cast', playerId, {
          cast: true, objectId: exilePending.objectId, cardId: exilePending.cardId,
          targets: offer.targets ?? [],
          ...(offer.modeIndex != null ? { modeIndex: offer.modeIndex } : {}),
          ...(offer.stunTargetId != null ? { stunTargetId: offer.stunTargetId } : {}),
          // Koszt dodatkowy: `freeCastAdditionalCostVariants` (wewnątrz
          // epicCastOffers) daje wariant per ofiara i wariant z dopłatą.
          ...(offer.sacrificeTargetId != null ? { sacrificeTargetId: offer.sacrificeTargetId } : {}),
          ...(offer.payAltCost === true ? { payAltCost: true } : {}),
          ...(offer.discardCardIds ? { discardCardIds: offer.discardCardIds, discardChoice: offer.discardChoice } : {}),
          // Koszt X (CR 107.3a) i bestow (CR 702.103) — wybór gracza z oferty.
          ...(offer.xValue != null ? { xValue: offer.xValue } : {}),
          ...(offer.bestow === true ? { bestow: true } : {}),
          ...(offer.surgeCast === true ? { surgeCast: true } : {}),
          // CR 601.2d: podział obrażeń przy rzucie (Fiery Justice) — część
          // wariantu komendy, walidowana w `castSpell` (`damageDivision`).
          ...(offer.damageDivision ? { damageDivision: offer.damageDivision, ...(offer.divisionChoice ? { divisionChoice: offer.divisionChoice } : {}) } : {}),
          ...(offer.targetChoice ? { targetChoice: offer.targetChoice } : {}),
        }));
      };
      if (exileCastObj.aura || exileCastObj.bestow) {
        // Aura (CR 303.4a, znalezisko E audytu PR #93): gospodarza wybiera
        // gracz, a wariant bestow ma WŁASNY koszt — jedno i drugie wylicza
        // `legalAuraCastsForObject` (ten sam generator co dla ręki).
        for (const offer of epicCastOffers(state, playerId, exileCastObj, { aura: true })) pushExileCast(offer);
      } else {
        const budget = producibleMana(state, playerId, null, spellManaPurpose(exileCastObj), coloredPipsOf(exileCastObj.cardId, 0));
        const cost = effectiveSpellManaCost(state, exileCastObj);
        if (cost <= budget && hasColorForCardId(state, playerId, exileCastObj.cardId, 0, spellManaPurpose(exileCastObj))) {
          if (exileCastObj.kind === 'spell') {
            // Vaan idzie przez `castSpell`: płaci PEŁNY koszt, więc potrafi
            // rozliczyć tryb z celami zmiennymi (CR 601.2c) i wybranego X
            // (CR 107.3a) — oferta enumeruje jedno i drugie.
            for (const offer of epicCastOffers(state, playerId, exileCastObj, {
              variableTargets: true, xCost: true, divided: true,
            })) pushExileCast(offer);
          } else {
            pushExileCast({ targets: [] });
          }
        }
      }
    }
    // CR 605.3a / 601.2g: legalne zdolności many (Skarb, dork, itp.) przed
    // wyborem rzutu w oknie Vaana — źródła dla kreatora many.
    for (const { ability, ...offer } of legalManaAbilities(state, playerId)) {
      legalCommands.push(command('activate_ability', playerId, offer));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeMadnessCast) {
    // M158/Batch 39: Madness — rzuć za koszt madness albo do cmentarza.
    // M159/F2+F4 (audyt PR #66): oferta rzutu TYLKO gdy gracza stać (L48
    // oferta=walidacja — inaczej reject i crash bota); obie oferty niosą
    // cardId/objectId (etykieta UI nazywa kartę).
    const madnessPending = state.pendingMadnessCast;
    const madnessObj = state.objects.get(madnessPending.objectId);
    // M266/E (L100 pkt 4): oferta niesie KOMPLET ceny (kwota + pipy kolorów),
    // żeby etykieta mogła pokazać {B}{R} zamiast nieopłacalnego {2}.
    const madnessIds = {
      objectId: madnessPending.objectId, cardId: madnessPending.cardId,
      cost: madnessObj?.madness?.cost ?? null,
      costColors: madnessObj?.madness?.colors ?? null,
    };
    legalCommands.push(command('resolve_madness_cast', playerId, { cast: false, ...madnessIds }));
    if (madnessObj && madnessObj.zone === 'exile' && madnessObj.madnessReady
      && canPayMadnessCost(state, playerId, madnessObj)) {
      // M161/O1: instant/sorcery z madness — ziarno celów z deskryptorem
      // (i oferta per tryb modalny), jak przy suspend/epic (czar z celem bez
      // chosenTargets fizzluje, CR 601.2c / 608.2b). Brak puli celów = tylko
      // rezygnacja.
      // KARTY SPOZA KATALOGU (Etap F/4, stan katalogu 2026-09-24: jedyny czar
      // z madness to Terminal Agony — bez X i bez kosztu dodatkowego):
      // `castMadnessSpell` nie rozlicza X (CR 107.3a — przy koszcie madness
      // X wybiera gracz i płaci go obok kosztu madness, CR 702.35 + 601.2f)
      // ani kosztów dodatkowych (CR 601.2h). Gdy taka karta wejdzie do
      // katalogu: dopisać do oferty warianty `xValue` / `freeCastAdditional-
      // CostVariants` i ich zapłatę w `castMadnessSpell`, zamiast tej bramki.
      // Do tego czasu bramka zostaje (L48: oferta = walidacja).
      if (madnessObj.kind === 'spell') {
        if (!madnessObj.spell?.additionalCost && !madnessObj.spell?.xCost) {
          for (const offer of epicCastOffers(state, playerId, madnessObj)) {
            legalCommands.push(command('resolve_madness_cast', playerId, {
              cast: true, ...madnessIds, targets: offer.targets,
              ...(offer.modeIndex != null ? { modeIndex: offer.modeIndex } : {}),
              // Ziarno celów: wybór buduje kontroler, `castMadnessSpell`
              // waliduje wysłane cele (CR 601.2c).
              ...(offer.targetChoice ? { targetChoice: offer.targetChoice } : {}),
            }));
          }
        }
      } else {
        legalCommands.push(command('resolve_madness_cast', playerId, { cast: true, ...madnessIds }));
      }
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeEpicExperiment) {
    // Epic Experiment: rzuć wygnany instant/sorcery MV<=X bez kosztu albo zakończ.
    // Ziarno celów z deskryptorem (oferta per tryb) — czar z celem bez
    // chosenTargets fizzluje CR 608.2b. Brak puli celów = pomijamy kartę.
    const pending = state.pendingEpicExperiment;
    legalCommands.push(command('resolve_epic_choice', playerId, { done: true }));
    for (const exileId of pending.exileIds) {
      const obj = state.objects.get(exileId);
      if (!obj || obj.zone !== 'exile') continue;
      const isSpell = obj.kind === 'spell' && (obj.spell?.timing === 'instant' || obj.spell?.timing === 'sorcery');
      if (!isSpell || (obj.manaCost ?? 0) > pending.maxMV) continue;
      for (const offer of freeSpellCastOffers(state, playerId, obj)) {
        legalCommands.push(command('resolve_epic_choice', playerId, offer));
      }
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeOptionalDraw) {
    // M67 (Force Away): ferocious „you may draw a card. If you do, discard a
    // card." — dokładnie dwa warianty (tak/nie), bez kombinacji.
    legalCommands.push(command('resolve_optional_draw', playerId, { draw: false }));
    legalCommands.push(command('resolve_optional_draw', playerId, { draw: true }));
  } else if (state.status === 'active' && !blockedByOthersDecision && activeDamageAssignment) {
    // M66 (R): rozdzielanie obrażeń — DOKŁADNIE JEDEN wariant (deterministyczny
    // default = zabójstwa o maksymalnej wartości, H/2026-09-25 — obecne
    // zachowanie botów). Kombinacji nie enumerujemy; gracz-człowiek dostaje
    // wizard w UI (start z tego samego planu — jedno źródło), który buduje
    // własną, walidowaną przez execute komendę (CR 510.1c/d).
    legalCommands.push(command('resolve_damage_assignment', playerId, {
      assignments: buildDefaultDamageAssignments(state),
    }));
  } else if (state.status === 'active' && !blockedByOthersDecision
    && state.pendingReplacementChoice && state.pendingReplacementChoice.playerId === playerId) {
    // M202/odznaka #3 (CR 616.1): przy dwóch efektach zastępczych wybiera
    // kontroler permanenta. Dwie opcje — jak w kreatorze decyzji.
    for (const choice of state.pendingReplacementChoice.options ?? ['regenerate','shield']) {
      legalCommands.push(command('resolve_replacement_choice',playerId,{choice,objectId:state.pendingReplacementChoice.objectId}));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeFertileThicket) {
    // Fertile Thicket (BFZ): ETB reveal — gracz wybiera 0 lub 1 basic land z top 5.
    // "You may" = can decline entirely.
    const pending = state.pendingFertileThicket;
    legalCommands.push(command('resolve_fertile_thicket', playerId, { skip: true })); // decline — „you may look", biblioteka nietknięta
    // Bez basic landa: „...and the rest on the bottom in any order" — CAŁA
    // piątka na spód (kolejność w cmd.bottomOrder, walidowana w handlerze).
    legalCommands.push(command('resolve_fertile_thicket', playerId, { chosenCardId: null }));
    for (const landId of pending.basicLandIds) {
      legalCommands.push(command('resolve_fertile_thicket', playerId, { chosenCardId: landId }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeColorChoice) {
    // Benevolent Blessing: choose a color for protection.
    // Manor Gate (Batch 46): „choose a color other than green" — deskryptor
    // niesie listę wykluczeń, więc oferta i walidacja są spójne (L48).
    const COLORS = ['W', 'U', 'B', 'R', 'G'];
    const excluded = state.pendingColorChoice.excludeColors ?? [];
    for (const color of COLORS) {
      if (excluded.includes(color)) continue;
      legalCommands.push(command('resolve_color_choice', playerId, { color }));
    }
  } else if (state.status === 'active' && !blockedByOthersDecision && activeSpringbloom) {
    // Springbloom Druid (MH1): ETB sacrifice land → search 2 basic lands tapped.
    const pending = state.pendingSpringbloom;
    // Rezygnacja tylko dla wariantu „you may" (Springbloom Druid).
    if (!pending.mandatory) legalCommands.push(command('resolve_springbloom', playerId, { skip: true }));
    for (const landId of pending.landIds) {
      legalCommands.push(command('resolve_springbloom', playerId, { sacrificeLandId: landId }));
    }
  }
  // M101/A (CR 504.1): dobranie w kroku dobierania jest AKCJĄ TUROWĄ —
  // wykonuje je drawStepTurnBasedAction przy wejściu w krok. Nie oferujemy go
  // już jako komendy: opcja „Dobierz kartę" pozwalała pominąć dobranie passem.
  // Wyjątek CR 103.8a (rozpoczynający nie dobiera w 1. turze) obsługuje sama
  // akcja turowa, więc nie ma tu czego filtrować.
  const player = state.players.find((entry) => entry.id === playerId);
  // Mana produkowalna (pula + nietapnięte landy) steruje ofertą rzutów i
  // zdolności: dostępną akcją jest od razu rzucenie czaru, a zebranie many
  // (tapowanie landów) robi automatycznie płatność — patrz spendMana.
  // Z tego powodu tap_for_mana NIE jest już enumerowany jako osobna akcja
  // (komenda pozostaje legalna w protokole — replaye i trigger ETB typu
  // „pay or sacrifice" korzystają z niej nadal).
  // M201 (znalezisko #3): mana ograniczona drukiem (Powerstone — „only to cast
  // artifact spells") liczy się WYŁĄCZNIE przy czarach-artefaktach. Oferta
  // musi używać tego samego rachunku co płatność (L48), więc pytamy o budżet
  // per KARTA, a nie raz na całą listę.
  // M202/N1: cel wydania liczony wspólnym `spellManaPurpose` — mana
  // ograniczona drukiem nie opłaci czaru nie-artefaktowego, ale opłaci
  // artefakt i KAŻDĄ płatność, która nie jest rzutem czaru (L48).
  const manaAvailableFor = (object, reqs = null) => producibleMana(state, playerId, null, spellManaPurpose(object), reqs);
  // N (korekta właściciela): budżet i kolory OFERTY obejmują także manę
  // osiągalną legalną aktywacją zdolności many o koszcie ręcznym
  // (poświęcenie Eldrazi Scion; CR 605.3a) — człowiek produkuje brak
  // w kreatorze many; płatność (castPermanent/spendMana) bez zmian.
  const ofertaUnitsUA = manualManaOfferUnits(state, playerId);
  const manaAvailableForOffer = (object, reqs = null) => manaAvailableFor(object, reqs) + ofertaUnitsUA.amount;
  // Batch 47: te RECZNE lancuchy pendingow pomijaly kilka decyzji (m.in.
  // pendingUndercityRoute z M190/B i pendingFabricate), wiec oferta rzutow
  // pojawiala sie MIMO czekajacej decyzji, a execute odbijal ja bramka
  // „…_unresolved" (bot: „Bot wybral nielegalna komende"). Dokladamy
  // `firstDecisionOwner == null` — jedno zrodlo prawdy o tym, czy ktos ma
  // zaleglaa decyzje, zamiast dopisywania kazdego nowego pendingu do dwoch
  // kopii lancucha (klasa L41/L48).
  if (state.status === 'active' && firstDecisionOwner == null && state.pendingMulligans.length === 0 && !state.pendingMulliganBottom && !state.pendingScry && !state.pendingSurveil
      && !state.pendingRevealOrder && !state.pendingProliferate && !state.pendingModalTrigger && !state.pendingRiotChoice && !state.pendingLookTopN && !state.pendingSatyrLook && !state.pendingEpicExperiment && !state.pendingDamageTarget && !state.pendingRedirectChoice && !state.pendingFertileThicket && !state.pendingSpringbloom && !state.pendingIndex && !state.pendingOptionalDraw && !state.pendingDamageAssignment &&  state.pendingExploits.length === 0 && !state.pendingRevealExile && !state.pendingColorChoice && !state.pendingClash && !state.pendingSacrifice && !state.pendingDiscardChoice && !state.pendingHandTopChoice && !state.pendingLandTypeChoice && !state.pendingLibraryPlacement && !state.pendingSearchChoice && !state.pendingPayOrSacrifice && !state.pendingOptionalPay && !state.pendingCounterPay && !state.pendingWardPay && !triggerTargetsBlock && !state.pendingOptionalTrigger && !state.pendingMoonlitChoice && !state.pendingFoodChoice && !state.pendingAmass && !state.pendingDiscover && !state.pendingExplore && !state.pendingCraftExile && !state.pendingAuraHost && !state.pendingHandCreature && !roomTargetBlocks && !pendingBackup && !state.pendingGraveyardToTop && state.pendingDevours.length === 0 && state.pendingEndures.length === 0 && !deliriumBlocks && !mentorBlocks && !state.pendingLegendChoice && !state.pendingEnterAsCopy && !state.pendingDestroyEquipment && !state.pendingCopyTargets && !state.pendingOpponentTarget && !state.pendingSuspendCast && !state.pendingReboundCast && state.turn.priorityPlayerId === playerId && !state.pendingRevealChoice && !state.pendingMadnessCast && !state.pendingGraveFreeCast && !state.pendingExileCast && !state.pendingDamageDivision && !state.pendingEscapeExile && !state.pendingDelveExile && cleanupPriorityOpen(state)) {
    // M359 (CR 514.3, L48): w zamkniętym cleanupie brak ofert rzutów
    // i aktywacji (ten sam predykat co bramka w execute).
    for (const cast of legalSpellCasts(state, playerId, {
      ...ofertaUnitsUA,
      withReservedLife: (life) => manualManaOfferUnits(state, playerId, life),
    })) {
      legalCommands.push(command('cast_spell', playerId, cast));
    }
    for (const cast of legalCleaveCasts(state, playerId, ofertaUnitsUA)) {
      legalCommands.push(command('cast_cleave', playerId, cast));
    }
    // Escape (Sweet Oblivion): czary z grobu rzucane za koszt escape + wygnanie
    // kart z grobu — sorcery-speed, jak zwykłe czary.
    for (const cast of legalEscapeCasts(state, playerId)) {
      legalCommands.push(command('cast_escape', playerId, cast));
    }
    for (const cast of legalFlashbackCasts(state, playerId)) {
      legalCommands.push(command('cast_flashback', playerId, cast));
    }
    // Adventure (CR 715, Gray Slaad): strona przygodowa z ręki — sorcery;
    // po rozstrzygnięciu karta idzie do exile („on an adventure"), skąd
    // cast_adventure_creature rzuca stronę-stwora (obaj w main phase).
    for (const cast of legalAdventureCasts(state, playerId)) {
      legalCommands.push(command('cast_adventure', playerId, cast));
    }
    for (const cast of legalAdventureCreatureCasts(state, playerId)) {
      legalCommands.push(command('cast_adventure_creature', playerId, cast));
    }
    // Flash (CR 702.8): permanenty z flash można zagrać z priorytetem w każdej
    // fazie (jak instanty), nie tylko w main phase. Dodajemy je tuż po czarach.
    const instantPermanentIds = [
      ...state.zones.hand,
      ...state.zones.exile.filter((id) => canCastByLinkedExilePermission(state.objects.get(id), playerId)),
    ];
    for (const id of instantPermanentIds) {
      const object = state.objects.get(id);
      if (object?.controllerId !== playerId) continue;
      // Aura z flash — osobna enumeracja niżej (CR 601.2c: aura wymaga celu
      // już przy rzuceniu; oferta bez celu byłaby odrzucana przez walidację).
      if (object.aura) continue;
      if (object.kind !== 'creature' && object.kind !== 'artifact' && object.kind !== 'enchantment') continue;
      // Batch 48 (Cherished Hatchling): flash moze pochodzic z EFEKTU tej tury
      // („you may cast Dinosaur spells as though they had flash"), nie tylko
      // z wydrukowanego keywordu. M381 (L41): to TEN SAM predykat, którego
      // używa walidacja (`hasFlashPermission`) — oferta nie może publikować
      // komendy, którą `cast_permanent` odrzuca.
      if (!hasFlashPermission(state, playerId, object)) continue;
      if (effectiveSpellManaCost(state, object) > manaAvailableForOffer(object, coloredPipsOf(object.cardId, 0))) continue;
      if (!hasColorForCardId(state, playerId, object.cardId, 0, spellManaPurpose(object), ofertaUnitsUA.units)) continue;
      // M202/N4: koszt dodatkowy na obiekcie obowiązuje także przy rzucie
      // z flash (CR 601.2h) — oferta bez celu wygnania byłaby odrzucana (L48).
      const flashExileCost = exileAdditionalCostCandidates(state, playerId, object);
      if (flashExileCost) {
        for (const exileId of flashExileCost) {
          legalCommands.push(command('cast_permanent', playerId, { objectId: id, exileTargetId: exileId }));
        }
        continue;
      }
      legalCommands.push(command('cast_permanent', playerId, { objectId: id }));
    }
    // Aura z flash (CR 702.8 + CR 303.4, Benevolent Blessing): rzut jak instant
    // — z priorytetem w każdej fazie — ale nadal wymaga legalnego gospodarza
    // (CR 601.2c). Te same warianty co zwykła oferta aur; gating main-phase
    // poniżej je pomija, żeby nie dublować oferty w swojej main phase.
    for (const { objectId, targetId, bestow, surgeCast } of legalAuraCasts(state, playerId)) {
      const object = state.objects.get(objectId);
      if (!(object?.keywords ?? []).includes('flash')) continue;
      legalCommands.push(command('cast_permanent', playerId,
        { objectId, targets: [targetId], ...(bestow ? { bestow: true } : {}), ...(surgeCast ? { surgeCast: true } : {}) }));
    }
    // Plot jest specjalną akcją sorcery-speed z ręki: płaci koszt plot i
    // przenosi kartę do exile, gdzie później cast_permanent/cast_spell oferuje
    // rzut bez many (Batch 24: Spinewoods Paladin — plot dla permanentów).
    if (state.turn.activePlayerId === playerId
      && ['precombat_main', 'postcombat_main'].includes(state.turn.phase)
      && state.zones.stack.length === 0) {
      for (const id of state.zones.hand) {
        const object = state.objects.get(id);
        if (object?.controllerId === playerId && object.plot
          && (object.plot.cost ?? 0) <= producibleMana(state, playerId, null, {}, (object.plot.colors ?? []).map((c) => [c]))) {
          // Koszt plot może nieść pipy kolorów (Plot {3}{G}) — oferta spójna
          // z walidacją plotCard.
          const plotColors = (object.plot.colors ?? []).map((c) => [c]);
          if (plotColors.length === 0 || canPayColoredCost(state, playerId, plotColors)) {
            legalCommands.push(command('plot_card', playerId, { objectId: id }));
          }
        }
        // Suspend (CR 702.62, Mindstab): „jeśli możesz zacząć rzucać tę kartę
        // z ręki, możesz zamiast tego zapłacić koszt i wygnać ją z licznikami
        // czasu" — ta sama specjalna akcja sorcery-speed co plot.
        if (object?.controllerId === playerId && object.suspend
          && (object.suspend.cost ?? 0) <= producibleMana(state, playerId, null, {}, (object.suspend.colors ?? []).map((c) => [c]))) {
          const suspendColors = (object.suspend.colors ?? []).map((c) => [c]);
          if (suspendColors.length === 0 || canPayColoredCost(state, playerId, suspendColors)) {
            legalCommands.push(command('suspend_card', playerId, { objectId: id }));
          }
        }
        // Warp (EOE, Weftblade Enhancer): alternatywny koszt rzutu z ręki.
        // Trzymamy koszt warp NIŻSZY od normalnego (inaczej to bezsens) —
        // oferta jak dla plot/suspend (sorcery-speed, pusta faza main).
        if (object?.controllerId === playerId && object.warp
          && (object.warp.cost ?? 0) <= producibleMana(state, playerId, null, spellManaPurpose(object), (object.warp.colors ?? []).map((c) => [c]))) {
          const warpColors = (object.warp.colors ?? []).map((c) => [c]);
          if (warpColors.length === 0 || canPayColoredCost(state, playerId, warpColors, null, spellManaPurpose(object))) {
            legalCommands.push(command('warp_card', playerId, { objectId: id }));
          }
        }
      }
      // Warp-ready karty w exile (wygnane po warp-caście): rzut z exile
      // w PÓŹNIEJSZEJ turze (CR 702.185a) i już nie za koszt warp — warp to
      // koszt alternatywny wyłącznie z ręki (znalezisko J audytu PR #93),
      // więc z exile płaci się koszt many, jak za zaplotowaną kartę bez
      // zniżki. Oferta = `cast_permanent`, ta sama komenda co z ręki.
      for (const id of state.zones.exile) {
        const ex = state.objects.get(id);
        if (ex?.controllerId !== playerId || !ex.warpReady) continue;
        if (!warpTurnReached(ex, state)) continue;
        if (effectiveSpellManaCost(state, ex) > manaAvailableForOffer(ex, coloredPipsOf(ex.cardId, 0))) continue;
        if (!hasColorForCardId(state, playerId, ex.cardId, 0, spellManaPurpose(ex), ofertaUnitsUA.units)) continue;
        legalCommands.push(command('cast_permanent', playerId, { objectId: id }));
      }
    }
    // Zaplotowane PERMANENTY w exile: rzut bez kosztu many (sorcery-speed).
    if (state.turn.activePlayerId === playerId
      && ['precombat_main', 'postcombat_main'].includes(state.turn.phase)
      && state.zones.stack.length === 0) {
      for (const id of state.zones.exile) {
        const object = state.objects.get(id);
        if (object?.controllerId === playerId && object.plotted && !object.aura
          && (object.kind === 'creature' || object.kind === 'artifact' || object.kind === 'enchantment')
          // CR 702.170: "on a later turn" — don't offer cast on the same turn as plot
          && (object.plottedAtTurn == null || state.turn.number > object.plottedAtTurn)) {
          legalCommands.push(command('cast_permanent', playerId, { objectId: id }));
        }
        // Batch 46/47 (Gila Courser, Caves of Chaos Adventurer): PERMANENT
        // wygnany IMPULSEM jest grywalny z exile do konca wskazanej tury.
        // Ta oferta w ogole nie istniala — Gila Courser wyganial karte,
        // ktorej NIE DALO sie zagrac (mechanika martwa od Batcha 46; silnik
        // przyjmowal komende, ktorej nikt nie oferowal — klasa L48).
        // Po ukonczonym lochu gra sie bez placenia, inaczej za pelny koszt.
        if (object?.controllerId === playerId && !object.plotted && !object.aura
          && (object.kind === 'creature' || object.kind === 'artifact' || object.kind === 'enchantment')
          && isImpulseWindowLive(object, state)) {
          const freeCast = hasFreeCastStamp(object);
          const affordable = freeCast
            || (effectiveSpellManaCost(state, object) <= manaAvailableForOffer(object, coloredPipsOf(object.cardId, 0))
              && hasColorForCardId(state, playerId, object.cardId, 0, spellManaPurpose(object), ofertaUnitsUA.units));
          // M202/N4 (zmierzone): rzut impulsem zwalnia z KOSZTU MANY, nie
          // z kosztów dodatkowych (CR 601.2h/118.5). Bez tego oferta
          // Fear of Abduction / Makeshift Mauler powstawała bez celu
          // wygnania i była odrzucana przez walidację (L48: stół pokazywał
          // akcję, która zawsze się nie udaje, a bot dostawał reject).
          const impulseExileCost = exileAdditionalCostCandidates(state, playerId, object);
          if (impulseExileCost) {
            if (affordable) {
              for (const exileId of impulseExileCost) {
                legalCommands.push(command('cast_permanent', playerId, { objectId: id, exileTargetId: exileId }));
              }
            }
          } else if (affordable) {
            legalCommands.push(command('cast_permanent', playerId, { objectId: id }));
          }
        }
      }
    }
    // Zdolności aktywowane są jak instanty: dostępne z priorytetem, niezależnie
    // od fazy. Każda oferowana aktywacja jest akceptowana przez execute.
    // Ninjutsu niesie dodatkowo attackerId (atakujący do zwrotu do ręki);
    // zdolności celowane/{X} niosą targets i xValue.
    //
    for (const { objectId, abilityIndex, attackerId, targets, targetChoice, xValue, crewCreatureIds, tapCreatureId, tapOtherCreatureId, sacrificeLandId, grantedFromEquipment, tapArtifactIds, tapPermanentCostId, sacrificeCreatureIds, sacrificeChoice, sacrificeCreatureId } of legalActivatedAbilities(state, playerId)) {
      const extra = { objectId, abilityIndex };
      if (attackerId !== undefined) extra.attackerId = attackerId;
      if (targets !== undefined) extra.targets = targets;
      // Ziarno celów kilku pozycji (decyzja właściciela 2026-12-04).
      if (targetChoice !== undefined) extra.targetChoice = targetChoice;
      if (xValue !== undefined) extra.xValue = xValue;
      // Crew/Saddle (CR 702.122a/702.171a): wybór stworów do tapnięcia jedzie
      // w komendzie — bez tego oferowana komenda byłaby odrzucana.
      if (crewCreatureIds !== undefined) extra.crewCreatureIds = crewCreatureIds;
      if (tapArtifactIds !== undefined) extra.tapArtifactIds = tapArtifactIds;
      if (tapCreatureId !== undefined) extra.tapCreatureId = tapCreatureId;
      if (tapOtherCreatureId !== undefined) extra.tapOtherCreatureId = tapOtherCreatureId;
      if (sacrificeLandId !== undefined) extra.sacrificeLandId = sacrificeLandId;
      // Batch 44: koszt „tapnij nietapnięty Gate" (Heap Gate) i „poświęć
      // stwory kolorów G/W/U" (Angel's Herald) jadą w komendzie.
      if (tapPermanentCostId !== undefined) extra.tapPermanentCostId = tapPermanentCostId;
      if (sacrificeCreatureIds !== undefined) extra.sacrificeCreatureIds = sacrificeCreatureIds;
      // Ziarno ofiar z pulami per kolor (decyzja właściciela 2026-12-04).
      if (sacrificeChoice !== undefined) extra.sacrificeChoice = sacrificeChoice;
      if (sacrificeCreatureId !== undefined) extra.sacrificeCreatureId = sacrificeCreatureId;
      // M146 (Blazing Torch): zdolność NADANA nosicielowi przez przypięty
      // sprzęt — execute musi wiedzieć, że abilityIndex liczy się względem
      // equipment.grantedAbilities, nie object.abilities.
      if (grantedFromEquipment !== undefined) extra.grantedFromEquipment = grantedFromEquipment;
      legalCommands.push(command('activate_ability', playerId, extra));
    }
  }
  if (state.status === 'active' && firstDecisionOwner == null && state.pendingMulligans.length === 0 && !state.pendingMulliganBottom && !state.pendingScry && !state.pendingSurveil
      && !state.pendingRevealOrder && !state.pendingProliferate && !state.pendingModalTrigger && !state.pendingRiotChoice && !state.pendingLookTopN && !state.pendingSatyrLook && !state.pendingEpicExperiment && !state.pendingDamageTarget && !state.pendingRedirectChoice && !state.pendingFertileThicket && !state.pendingSpringbloom && !state.pendingIndex && !state.pendingOptionalDraw && !state.pendingDamageAssignment &&  state.pendingExploits.length === 0 && !state.pendingRevealExile && !state.pendingColorChoice && !state.pendingClash && !state.pendingSacrifice && !state.pendingDiscardChoice && !state.pendingHandTopChoice && !state.pendingLandTypeChoice && !state.pendingLibraryPlacement && !state.pendingSearchChoice && !state.pendingPayOrSacrifice && !state.pendingOptionalPay && !state.pendingCounterPay && !state.pendingWardPay && !triggerTargetsBlock && !state.pendingOptionalTrigger && !state.pendingMoonlitChoice && !state.pendingFoodChoice && !state.pendingAmass && !state.pendingDiscover && !state.pendingExplore && !state.pendingCraftExile && !state.pendingAuraHost && !state.pendingHandCreature && !roomTargetBlocks && !pendingBackup && !state.pendingGraveyardToTop && state.pendingDevours.length === 0 && state.pendingEndures.length === 0 && !deliriumBlocks && !state.pendingLegendChoice && !state.pendingEnterAsCopy && !state.pendingDestroyEquipment && !state.pendingCopyTargets && !state.pendingOpponentTarget && state.turn.activePlayerId === playerId && !state.pendingRevealChoice && !state.pendingMadnessCast && !state.pendingGraveFreeCast && !state.pendingExileCast && !state.pendingDamageDivision
    && ['precombat_main', 'postcombat_main'].includes(state.turn.phase)
    && state.zones.stack.length === 0) {
    // Czary aur (bestow CR 702.103 + czyste aury CR 303.4): alternatywna
    // ścieżka tej samej komendy — każdy legalny cel-stwór to osobny wariant
    // (czar aury idzie na stos). Warianty aure są wyliczane PRZED zwykłymi
    // castami, żeby w liście komend były ZA nimi (proste boty biorą pierwszą
    // komendę danego typu — mają dostać naturalny cast, nie aurę).
    if (state.zones.stack.length === 0) {
      for (const { objectId, targetId, bestow, surgeCast } of legalAuraCasts(state, playerId)) {
        // Aura z flash jest już oferowana w bloku flash powyżej (warunki tego
        // bloku to podzbiór tamtego) — bez duplikatów w swojej main phase.
        if ((state.objects.get(objectId)?.keywords ?? []).includes('flash')) continue;
        legalCommands.push(command('cast_permanent', playerId,
          { objectId, targets: [targetId], ...(bestow ? { bestow: true } : {}), ...(surgeCast ? { surgeCast: true } : {}) }));
      }
    }
    // Phyrexian mana (CR 118.9): każdy symbol {W/P} można opłacić maną albo
    // 2 życiem — PlayerView wylicza WSZYSTKIE opłacalne warianty komendy
    // (phyrexianPayWithLife = liczba symboli opłaconych życiem), a UI grupuje
    // je w wybór jak wartości X. Kolejność: k rosnące, więc manowy wariant
    // (k=0) jest pierwszy — proste boty biorą najtańszy.
    const phyrexianVariants = (object) => {
      const symbols = object.phyrexianManaCost ?? 0;
      if (symbols === 0) return [null];
      const out = [];
      // M259/B3 (CR 202.3): object.manaCost zawiera symbole phyrexian —
      // wariant k wymaga manaCost - k many (reszta symbolem 2 życia).
      // (A: budżet PER WARIANT (pip(y) po k opłaconych życiem) — joint (iv).)
      for (let k = 0; k <= symbols; k += 1) {
        const manaNeeded = (object.manaCost ?? 0) - k;
        if (2 * k > (player.life ?? 0)) continue;
        // Życie na symbole Phyrexian i na źródła many to ta sama pula.
        const manualUnits = k ? manualManaOfferUnits(state, playerId, 2 * k) : ofertaUnitsUA;
        if (manaNeeded > manaAvailableFor(object, coloredPipsOf(object.cardId, k)) + manualUnits.amount) continue;
        out.push(k);
      }
      return out;
    };
    const mainPermanentIds = [
      ...state.zones.hand,
      ...state.zones.exile.filter((id) => canCastByLinkedExilePermission(state.objects.get(id), playerId)),
    ];
    for (const id of mainPermanentIds) {
      const object = state.objects.get(id);
      if (object?.controllerId !== playerId || object.aura) continue;
      if (object.kind !== 'creature' && object.kind !== 'artifact' && object.kind !== 'enchantment') continue;
      // Additional cost "exile a creature you control" (Fear of Abduction) i
      // M177/B „exile a creature card from your graveyard” (Makeshift Mauler):
      // każdy legalny cel wygnania to osobny wariant komendy cast_permanent,
      // a brak celu = brak rzutu (CR 601.2h). M202/N4: ten sam odczyt służy
      // gałęzi flash i gałęzi impulsu — wcześniej znała go tylko ta gałąź.
      const handExileCost = exileAdditionalCostCandidates(state, playerId, object);
      if (handExileCost) {
        for (const exileId of handExileCost) {
          if (effectiveSpellManaCost(state, object) > manaAvailableForOffer(object, coloredPipsOf(object.cardId, 0))) continue;
          if (!hasColorForCardId(state, playerId, object.cardId, 0, spellManaPurpose(object), ofertaUnitsUA.units)) continue;
          legalCommands.push(command('cast_permanent', playerId, { objectId: id, exileTargetId: exileId }));
        }
        continue; // bez opłaconego kosztu dodatkowego czaru nie da się rzucić
      }
      // Morph/megamorph: zagranie twarzą w dół jako 2/2 za koszt morph ({3}) —
      // niezależnie od kosztu many karty (alternatywny koszt zagrania).
      if (object.kind === 'creature' && object.morph && (object.morph.cost ?? 0) <= manaAvailableFor(object, [])) {
        // Morph jest bezbarwny (CR 702.37a — „no mana cost", samo {3};
        // 702.36 to Fear) – nie wymaga kolorowego źródła
        legalCommands.push(command('cast_permanent', playerId, { objectId: id, faceDown: true }));
      }
      // M69 (Security Rhox): „You may pay {R}{G} rather than pay this spell's
      // mana cost. Spend only mana produced by Treasures to cast it this way."
      // — wariant kosztu ALTERNATYWNEGO (tylko ze Skarbów), oferowany ZANIM
      // bramka zwykłej many (koszt ze Skarbów nie wymaga many z lądów).
      if (object.treasureAltCost) {
        const alt = object.treasureAltCost;
        const altMana = alt.mana ?? 0;
        const altReqs = (alt.colors ?? []).map((color) => [color]);
        const avail = treasureManaAvailable(state, playerId);
        if (avail >= altMana
          && matchColorRequirements(Array.from({ length: avail }, () => ['W', 'U', 'B', 'R', 'G']), altReqs)) {
          legalCommands.push(command('cast_permanent', playerId, { objectId: id, treasureAlt: true }));
        }
      }
      // Surge (Jwar Isle Avenger, CR 702.117): alternatywny koszt rzutu z ręki,
      // gdy rzuciłeś inny czar w tej turze. Płatność NORMALNĄ maną — oferta
      // liczona z producibleMana i kolorów kosztu surge (jak warp/madness, ale
      // z ręki). Gate: spellsCastThisTurnByPlayer > 0 (ten sam odczyt co
      // castPermanent — L48: oferta i płatność znają tę samą regułę).
      if (object.surge && (state.spellsCastThisTurnByPlayer?.[playerId] ?? 0) >= 1) {
        const surgeMana = object.surge.cost ?? 0;
        const surgeReqs = (object.surge.colors ?? []).map((color) => [color]);
        if (producibleMana(state, playerId, null, spellManaPurpose(object), surgeReqs) >= surgeMana
          && canPayColoredCost(state, playerId, surgeReqs, null, spellManaPurpose(object))) {
          legalCommands.push(command('cast_permanent', playerId, { objectId: id, surgeCast: true }));
        }
      }
      // Podstawa kosztu zawsze z many — bez niej permanent nie jest grywalny.
      // Koszt efektywny: modyfikatory z permanentów (Etherium Sculptor) mogą
      // obniżyć część generyczną już na etapie OFERTY rzutu.
      // CR 702.66 (Delve, Batch 57/B4): kartę z delve oferujemy jako JEDNĄ
      // deklarację rzutu (liczba i karty wygnania to decyzja `pendingDelveExile`).
      // Publikujemy ją tylko wtedy, gdy któryś wariant kosztu (0..limit) jest
      // opłacalny — oferta liczy tak samo jak płatność (L48). Reguła siedzi
      // w `affordableDelveCounts` (spells.js) — jednym źródle z deklaracją i z
      // bramką czarów: audyt PR #130 (znalezisko A) — warunek `limit > 0`
      // odbierał rzut przy PUSTYM grobie, choć wygnanie jest opcjonalne
      // („you MAY exile”), a przy limicie 0 wariantem jest koszt pełny.
      if (object.delve) {
        if (affordableDelveCounts(state, playerId, object).length > 0) {
          legalCommands.push(command('cast_permanent', playerId, { objectId: id }));
        }
        continue;
      }
      // Batch 70 (Magma Pummeler, CR 107.3a): permanent-czar z `{X}` w koszcie
      // — oferta to KAŻDA opłacalna wartość X (od 0 do cap), jak dla czarów
      // nie-permanentnych (`legalXCostCasts`). Wariant bez `xValue` byłby
      // rzutem za X = 0, więc nie publikujemy go osobno.
      if (object.xCost || object.spell?.xCost) {
        const xDesc = object.xCost ?? object.spell.xCost;
        const baseCost = effectiveSpellManaCost(state, object);
        const xReqs = [...coloredPipsOf(object.cardId, 0)];
        // Zgłoszenie F: X do pełnego budżetu many (bez sufitu 15).
        if (!canPayColoredCostForOffer(state, playerId, xReqs, ofertaUnitsUA.units, null, spellManaPurpose(object))) continue;
        const maxX = Math.max(0, manaAvailableForOffer(object, xReqs) - baseCost);
        for (let xValue = 0; xValue <= maxX; xValue += 1) {
          legalCommands.push(command('cast_permanent', playerId, { objectId: id, xValue }));
        }
        continue;
      }
      // M259/B3: bramka licuje się z wariantami phyrexian — najtańszy wariant
      // płaci (manaCost - pipy opłacone życiem) many; porównywanie PEŁNEGO
      // kosztu odcinało wariant życiowy przy puli mniejszej o 1 (regresja
      // przy zmianie konwencji manaCost = pełna wartość MV).
      {
        const phyrexianSymbols0 = object.phyrexianManaCost ?? 0;
        const lifePips = Math.min(phyrexianSymbols0, Math.floor((player.life ?? 0) / 2));
        // PMSSB-72 + audyt #168/A-12 (CR 702.51a): gracz może konwokować
        // także przy wystarczającej manie, żeby zachować ją na następny czar.
        // Decyzja właściciela 2026-12-04: JEDNO ziarno z pulą stworów
        // (`paymentChoice`) zamiast listy podzbiorów (dawniej do 64 — także
        // ucinanie); wariant bez convoke nadal jest osobną ofertą.
        if (object.convoke && !(object.phyrexianManaCost ?? 0)) {
          const convokeReqs = [...coloredPipsOf(object.cardId, 0)];
          const seed = convokePaymentSeed(state, playerId, object, effectiveSpellManaCost(state, object), convokeReqs, spellManaPurpose(object));
          if (seed) legalCommands.push(command('cast_permanent', playerId, { objectId: id, ...seed }));
        }
        // Batch 70 (Improvise, CR 702.126a): rzut może wytapnąć artefakty
        // zamiast płacić część generyczną — oferta NIEZALEŻNIE od tego, czy
        // mana wystarcza (cały sens mechaniki; wariant manowy zostaje osobno).
        // Improvise pokrywa WYŁĄCZNIE część generyczną (CR 702.126a), więc
        // oferta musi dodatkowo sprawdzić, czy pipy kolorowe da się opłacić
        // maną — inaczej obiecywałaby rzut, który walidacja odrzuci (L48).
        if (object.improvise
          && canPayColoredCostForOffer(state, playerId, coloredPipsOf(object.cardId, 0), ofertaUnitsUA.units, null, spellManaPurpose(object))) {
          const improviseReqs = [...coloredPipsOf(object.cardId, 0)];
          const seed = improvisePaymentSeed(state, playerId, object, effectiveSpellManaCost(state, object), improviseReqs, spellManaPurpose(object));
          if (seed) legalCommands.push(command('cast_permanent', playerId, { objectId: id, ...seed }));
        }
        if (effectiveSpellManaCost(state, object) - lifePips > manaAvailableForOffer(object, coloredPipsOf(object.cardId, lifePips))) continue;
      }
      // Kolejność wariantów (M203/2): przy konwencji „prezentacja =
      // enumeracja" iterujemy wprost — wariant manowy (k=null) jest pierwszy
      // w `phyrexianVariants`, więc i pierwszy na panelu (proste boty biorą
      // najtańszy). Dawniej wymagało to odwrócenia przez unshift.
      const variants = phyrexianVariants(object);
      for (const k of variants) {
        const payWithLife = k === null ? 0 : k;
        const variantUnits = payWithLife ? manualManaOfferUnits(state, playerId, 2 * payWithLife) : ofertaUnitsUA;
        if (!hasColorForCardId(state, playerId, object.cardId, payWithLife, spellManaPurpose(object), variantUnits.units)) continue;
        legalCommands.push(command('cast_permanent', playerId,
          k === null ? { objectId: id } : { objectId: id, phyrexianPayWithLife: k }));
      }
      // Kicker (CR 702.33, Kor Sanctifiers): „You may pay an additional {W}"
      // — wariant kicked: true ZA zwykłym rzutem (unshift przed pętlą
      // wariantów many, więc naturalny rzut zostaje pierwszy — proste boty
      // biorą najtańszy). Pipy kolorów kickera wchodzą do wymagań.
      // (kicker ze zwrotem lądu żyje tylko na czarach — `legalSpellCasts`.)
      if (object.kicker && !object.kicker.returnLand) {
        const kickerCost = object.kicker.cost ?? 0;
        const kickerReqs = [...coloredPipsOf(object.cardId, 0), ...(object.kicker.colors ?? []).map((color) => [color])];
        // PMSSB-72 (Convoke + kicker): koszt całkowity z kickerem, warianty stworami (jak wyżej).
        if (object.convoke && !(object.phyrexianManaCost ?? 0)) {
          const seed = convokePaymentSeed(state, playerId, object, effectiveSpellManaCost(state, object) + kickerCost, kickerReqs, spellManaPurpose(object));
          if (seed) legalCommands.push(command('cast_permanent', playerId, { objectId: id, kicked: true, ...seed }));
        }
        if (effectiveSpellManaCost(state, object) + kickerCost <= manaAvailableForOffer(object, kickerReqs)) {
          if (canPayColoredCostForOffer(state, playerId, kickerReqs, ofertaUnitsUA.units, null, spellManaPurpose(object))) {
            legalCommands.push(command('cast_permanent', playerId, { objectId: id, kicked: true }));
          }
        }
      }
      // Offspring (BLB, Rust-Shield Rampager): jak kicker — wariant
      // `offspring: true` za naturalnym rzutem, z dopłatą i pipami kolorów.
      if (object.offspring) {
        const offspringCost = object.offspring.cost ?? 0;
        const offspringReqs = [...coloredPipsOf(object.cardId, 0), ...(object.offspring.colors ?? []).map((color) => [color])];
        if (effectiveSpellManaCost(state, object) + offspringCost <= manaAvailableForOffer(object, offspringReqs)) {
          if (canPayColoredCostForOffer(state, playerId, offspringReqs, ofertaUnitsUA.units, null, spellManaPurpose(object))) {
            legalCommands.push(command('cast_permanent', playerId, { objectId: id, offspring: true }));
          }
        }
      }
    }
  }
  if (state.status === 'active' && firstDecisionOwner == null && state.pendingMulligans.length === 0 && !state.pendingMulliganBottom && !state.pendingScry && !state.pendingSurveil
      && !state.pendingRevealOrder && !state.pendingProliferate && !state.pendingModalTrigger && !state.pendingRiotChoice && !state.pendingLookTopN && !state.pendingSatyrLook && !state.pendingEpicExperiment && !state.pendingDamageTarget && !state.pendingRedirectChoice && !state.pendingFertileThicket && !state.pendingSpringbloom && !state.pendingIndex && !state.pendingOptionalDraw && !state.pendingDamageAssignment &&  state.pendingExploits.length === 0 && !state.pendingRevealExile && !state.pendingColorChoice && !state.pendingClash && !state.pendingSacrifice && !state.pendingDiscardChoice && !state.pendingHandTopChoice && !state.pendingLandTypeChoice && !state.pendingLibraryPlacement && !state.pendingSearchChoice && !state.pendingPayOrSacrifice && !state.pendingOptionalPay && !state.pendingCounterPay && !state.pendingWardPay && !triggerTargetsBlock && !state.pendingOptionalTrigger && !state.pendingMoonlitChoice && !state.pendingFoodChoice && !state.pendingAmass && !state.pendingDiscover && !state.pendingExplore && !state.pendingCraftExile && !state.pendingAuraHost && !state.pendingHandCreature && !roomTargetBlocks && !pendingBackup && !state.pendingGraveyardToTop && state.pendingDevours.length === 0 && state.pendingEndures.length === 0 && !deliriumBlocks && !state.pendingLegendChoice && !state.pendingEnterAsCopy && !state.pendingDestroyEquipment && !state.pendingCopyTargets && !state.pendingOpponentTarget && state.turn.activePlayerId === playerId && !state.pendingRevealChoice && !state.pendingMadnessCast && !state.pendingGraveFreeCast && !state.pendingExileCast && !state.pendingDamageDivision
    && ['precombat_main', 'postcombat_main'].includes(state.turn.phase)
    && state.zones.stack.length === 0 && (player.landPlays ?? 0) > 0) {
    for (const id of state.zones.hand) {
      const object = state.objects.get(id);
      if (object?.controllerId === playerId && object.kind === 'land') legalCommands.push(command('play_land', playerId, { objectId: id }));
      // Batch 77/E6 (CR 712.9, 305.2): karta modalna z tyłem-lądem — zagranie
      // tyłem to ta sama akcja specjalna (land drop), z wyborem twarzy.
      else if (object?.controllerId === playerId && object.modalFaces?.back?.kind === 'land') {
        legalCommands.push(command('play_land', playerId, { objectId: id, face: 'back' }));
      }
    }
    // M361/B3 (ZŁOTO; CR 701.18a/b): landy z exile w żywym oknie impulsu —
    // „you may play that card" (Gila Courser). DOPISANE po landach z ręki
    // (boty biorące pierwszą ofertę grają najpierw z ręki — bez dryfu).
    for (const id of state.zones.exile) {
      const object = state.objects.get(id);
      if (object?.controllerId === playerId && object.kind === 'land'
        && canPlayByImpulseFromExile(object, state)) legalCommands.push(command('play_land', playerId, { objectId: id }));
      // Ruling MH3 2024-06-07: „play" (nie „cast") pozwala zagrać kartę
      // modalną także tyłem-lądem.
      else if (object?.controllerId === playerId && object.modalFaces?.back?.kind === 'land'
        && canPlayByImpulseFromExile(object, state)) legalCommands.push(command('play_land', playerId, { objectId: id, face: 'back' }));
    }
  }
  if (state.status === 'active' && firstDecisionOwner == null && state.pendingMulligans.length === 0 && !state.pendingMulliganBottom && !state.pendingScry && !state.pendingSurveil
      && !state.pendingRevealOrder && !state.pendingProliferate && !state.pendingModalTrigger && !state.pendingRiotChoice && !state.pendingLookTopN && !state.pendingSatyrLook && !state.pendingEpicExperiment && !state.pendingDamageTarget && !state.pendingRedirectChoice && !state.pendingFertileThicket && !state.pendingSpringbloom && !state.pendingIndex && !state.pendingOptionalDraw && !state.pendingDamageAssignment &&  state.pendingExploits.length === 0 && !state.pendingRevealExile && !state.pendingColorChoice && !state.pendingClash && !state.pendingSacrifice && !state.pendingDiscardChoice && !state.pendingHandTopChoice && !state.pendingLandTypeChoice && !state.pendingLibraryPlacement && !state.pendingSearchChoice && !state.pendingPayOrSacrifice && !state.pendingOptionalPay && !state.pendingCounterPay && !state.pendingWardPay && !triggerTargetsBlock && !state.pendingOptionalTrigger && !state.pendingMoonlitChoice && !state.pendingFoodChoice && !state.pendingAmass && !state.pendingDiscover && !state.pendingExplore && !state.pendingCraftExile && !state.pendingAuraHost && !state.pendingHandCreature && !roomTargetBlocks && !pendingBackup && !state.pendingGraveyardToTop && state.pendingDevours.length === 0 && state.pendingEndures.length === 0 && !deliriumBlocks && !state.pendingLegendChoice && !state.pendingEnterAsCopy && !state.pendingDestroyEquipment && !state.pendingCopyTargets && !state.pendingOpponentTarget && !state.pendingSuspendCast && !state.pendingReboundCast && state.turn.priorityPlayerId === playerId && !state.pendingRevealChoice && !state.pendingMadnessCast && !state.pendingGraveFreeCast && !state.pendingExileCast && !state.pendingDamageDivision && !state.pendingEscapeExile && !state.pendingDelveExile) {
    // D (CR 508.2): deklaracja raz na combat — po deklaracji (state.combat)
    // krok trwa dalej jako okno odpowiedzi, bez oferty re-deklaracji.
    if (state.turn.step === 'declare_attackers' && state.turn.activePlayerId === playerId && !state.combat
      && state.zones.stack.length === 0) {
      const seen = new Set();
      for (const attackerIds of attackerSeedDeclarations(state, playerId)) {
        const key = JSON.stringify(attackerIds);
        if (seen.has(key)) continue;
        seen.add(key);
        legalCommands.push(command('declare_attackers', playerId, { attackerIds }));
      }
    }
    if (state.turn.step === 'declare_blockers' && state.combat && state.combat.attackingPlayerId !== playerId
      && state.zones.stack.length === 0) {
      const seen = new Set();
      for (const assignments of blockerSeedAssignments(state, playerId)) {
        const key = JSON.stringify(assignments);
        if (seen.has(key)) continue;
        seen.add(key);
        legalCommands.push(command('declare_blockers', playerId, { assignments }));
      }
    }
    if (state.turn.step === 'combat_damage' && state.combat && state.turn.activePlayerId === playerId
      && state.zones.stack.length === 0) {
      const defendingPlayerId = state.players.find((entry) => entry.id !== playerId).id;
      legalCommands.push(command('resolve_combat', playerId, { defendingPlayerId }));
    }
  }
  // Pula many i pozostałe zagrania lądu są jawną informacją stołową —
  // UI i boty planują na nich swoje okno priorytetu.
  // M157/F: liczniki trucizny są jawne (CR 122) i decyzyjne (przegrana przy 10)
  // — panel stołu i kontrolerzy czytają je z widoku (ADR 0017).
  // M197/A3B (zlecenie właściciela): pula many ma być pokazana GRAFICZNIE —
  // „ile i jaka”. Sam licznik `mana` nie niósł kolorów, więc UI nie miało
  // z czego rysować. `manaPool` to mapa profil-kolorów → liczba jednostek
  // (klucz `manaUnitKey`: 'U', 'UR', '' = bezbarwna). Pula jest jawną
  // informacją stołową (jak `mana`), więc trafia do widoku OBU graczy.
  // Batch 56 (energia, CR 122.1): licznik gracza jest JAWNY dla obu graczy
  // (jak poison i speed) — bez niego gracz nie widziałby, ile energii ma,
  // a bot nie miałby z czego wyceniać kosztu {E}.
  const players = state.players.map(({ id, name, life, mana, landPlays, poison, manaPool, restrictedPool, purposeRestrictedPool, speed, energy, rad }) => ({
    id, name, life, mana: mana ?? 0, landPlays: landPlays ?? 0, poison: poison ?? 0, energy: energy ?? 0, rad: rad ?? 0,
    // M313 (zgłoszenie właściciela, Leonin Surveyor): prędkość (DFT „Start
    // your engines!", Batch 24) jest jawna dla OBU graczy — licznik publiczny,
    // jak poison; bez niej UI nie miało z czego rysować panelu speed.
    speed: speed ?? 0,
    manaPool: { ...(manaPool ?? {}) },
    // M214: jednostki many ograniczonej drukiem (Powerstone) — UI/audyt widzi
    // je osobno, żeby nie liczyć ich jako „mana na wszystko".
    restrictedPool: { ...(restrictedPool ?? {}) },
    purposeRestrictedPool: { ...(purposeRestrictedPool ?? {}) },
  }));
  // Fog of War scry: patrzący (właściciel decyzji) widzi treść kart (jak rękę),
  // przeciwnik dowiaduje się wyłącznie, że decyzja trwa i ile kart obejrzano.
  const pendingScry = state.pendingScry ? {
    playerId: state.pendingScry.playerId,
    count: state.pendingScry.objectIds.length,
    // PMSSB-24/F5 (klasa L1 — brak danych, nie błąd wyceny): Sifter Wurm
    // „scry 3, then reveal the top card of your library. You gain life equal
    // to that card's mana value" — reveal następuje PO decyzji gracza
    // (`game-state.js:2263`, CR 608.2), więc KOLEJNOŚĆ wierzchu steruje
    // zyskiem życia, a widok tego nie niósł (pola: playerId/count/cards).
    // Fakt jest publiczny: źródło i treść zdolności leżą na stole (ADR 0017).
    // Pole warunkowe (jak `crewed`/`goaded`): klucz istnieje tylko, gdy
    // zdolność faktycznie odsłania wierzch — kontrakt widoku sprawdza
    // nieobecność, nie `undefined`.
    ...(state.pendingScry.revealTopGainLife ? { revealTopGainLife: true } : {}),
    cards: state.pendingScry.playerId === playerId
      ? state.pendingScry.objectIds.map((id) => {
        const object = state.objects.get(id);
        return {
          id: object.id, cardId: object.cardId, controllerId: object.controllerId, zone: object.zone,
          kind: object.kind, power: object.power, toughness: object.toughness, manaCost: object.manaCost, spell: object.spell,
        };
      })
      : null,
  } : null;
  // M260/A1 (zgłoszenie właściciela z PR #89): Fertile Thicket — „you may
  // LOOK AT the top five” to decyzja o PATRZENIU, więc widok decydującego
  // musi nieść karty (jak scry), a przeciwnikowi zostaje sam fakt decyzji.
  // basicLandIds idą tylko do decydującego: to, które z oglądanych kart są
  // basic landami, jest wiedzą PRYWATNĄ patrzącego (look ≠ reveal).
  const pendingFertileThicketView = state.pendingFertileThicket ? {
    playerId: state.pendingFertileThicket.controllerId,
    sourceCardId: state.pendingFertileThicket.sourceCardId ?? null,
    count: state.pendingFertileThicket.topCardIds.length,
    cards: state.pendingFertileThicket.controllerId === playerId
      ? state.pendingFertileThicket.topCardIds.map((id) => {
        const object = state.objects.get(id);
        return {
          id: object.id, cardId: object.cardId, controllerId: object.controllerId, zone: object.zone,
          kind: object.kind, power: object.power, toughness: object.toughness, manaCost: object.manaCost, spell: object.spell,
        };
      })
      : null,
    basicLandIds: state.pendingFertileThicket.controllerId === playerId
      ? [...state.pendingFertileThicket.basicLandIds]
      : null,
  } : null;
  // Backup jest w całości informacją publiczną (pole bitwy): obaj gracze widzą
  // źródło, kolejkę i to, czyja to decyzja — jak przy fazie combat.
  const pendingBackupView = pendingBackup ? {
    playerId: pendingBackup.playerId,
    sourceId: pendingBackup.sourceId,
    sourceCardId: pendingBackup.cardId,
    counters: pendingBackup.counters,
    grantKeywords: [...pendingBackup.grantKeywords],
    queueLength: state.pendingBackups.length,
  } : null;
  // Prawo legend jest w całości informacją publiczną (pole bitwy): obaj
  // gracze widzą nazwę duplikatów, kandydatów i to, czyja to decyzja.
  const pendingLegendChoiceView = state.pendingLegendChoice ? {
    playerId: state.pendingLegendChoice.playerId,
    name: state.pendingLegendChoice.name,
    candidateIds: [...state.pendingLegendChoice.candidateIds],
  } : null;
  // Surveil — jak scry: patrzący widzi treść kart, przeciwnik tylko fakt.
  const pendingSurveil = state.pendingSurveil ? {
    playerId: state.pendingSurveil.playerId,
    count: state.pendingSurveil.objectIds.length,
    cards: state.pendingSurveil.playerId === playerId
      ? state.pendingSurveil.objectIds.map((id) => {
        const object = state.objects.get(id);
        return {
          id: object.id, cardId: object.cardId, controllerId: object.controllerId, zone: object.zone,
          kind: object.kind, power: object.power, toughness: object.toughness, manaCost: object.manaCost, spell: object.spell,
        };
      })
      : null,
  } : null;
  // Clash (CR 701.30): odsłonięte karty są jawne — obaj gracze widzą, czyja
  // to decyzja, ile zostało i którą kartę (cardId) się odkłada.
  const pendingClash = state.pendingClash ? {
    playerId: state.pendingClash.choices[0],
    count: state.pendingClash.choices.length,
    won: state.pendingClash.won,
    // Karta wywołująca clash (jawna): nagłówek modala decyzji nosi jej nazwę.
    sourceCardId: state.pendingClash.sourceCardId ?? null,
    // Karty odsłonięte (clash) są jawne — niosą cardId, nie objectId
    // (audyt diamentowy: modal pokazywał surowe „p1-library-N").
    cards: Object.fromEntries(
      Object.entries(state.pendingClash.cards).map(([pid, id]) => [
        pid, id ? (state.objects.get(id)?.cardId ?? null) : null,
      ]),
    ),
  } : null;
  // Wybór celu pokoju lochu: właściciel decyzji widzi pokój i (dla Throne)
  // odsłonięte karty; cele „creature" czyta z pola bitwy (zones.battlefield).
  const pendingRoomTarget = state.pendingRoomTargets.length > 0 ? {
    playerId: state.pendingRoomTargets[0].playerId,
    room: state.pendingRoomTargets[0].room,
    roomName: state.pendingRoomTargets[0].roomName,
    kind: state.pendingRoomTargets[0].kind,
    effectType: state.pendingRoomTargets[0].effectType,
    cards: state.pendingRoomTargets[0].cards,
  } : null;
  // Inicjatywa i postęp w lochu Undercity są jawną informacją stołową
  // (znacznik jak monarchy; pokoje lochu są drukowane na karcie).
  const initiativePlayerId = state.initiativePlayerId ?? null;
  // Batch 22/23 — oczekujące decyzje reveal/proliferate/damage/modal (publiczne
  // dane dla UI: nazwy trybów, kandydaci). Wcześniej widok ich NIE wystawiał
  // i nie oferował resolve_* — gra (człowiek i bot) soft-lockowała.
  // Riot na publicznym czarze; nie pokazujemy częściowych wyborów
  // przeciwnikowi, dopóki permanent nie wejdzie (brak okna odpowiedzi).
  const pendingRiotChoiceView = state.pendingRiotChoice ? {
    playerId: state.pendingRiotChoice.playerId,
    sourceId: state.pendingRiotChoice.stackId ?? state.pendingRiotChoice.sourceId,
    cardId: state.pendingRiotChoice.cardId,
    remaining: state.pendingRiotChoice.count - state.pendingRiotChoice.choices.length,
    ...(state.pendingRiotChoice.playerId === playerId ? { choices: [...state.pendingRiotChoice.choices] } : {}),
  } : null;
  const pendingModalTriggerView = state.pendingModalTrigger
    ? {
        playerId: state.pendingModalTrigger.playerId,
        sourceId: state.pendingModalTrigger.sourceId,
        cardId: state.pendingModalTrigger.cardId ?? null,
        modes: state.pendingModalTrigger.modes.map((m) => Object.freeze({ name: m.name ?? null, effects: m.effects ?? [], targets: m.targets ?? [] })),
      }
    : null;
  const pendingProliferateView = state.pendingProliferate
    ? {
        playerId: state.pendingProliferate.playerId,
        sourceId: state.pendingProliferate.sourceId,
        // M240/K-audyt: tytuł decyzji proliferate nazywa kartę źródła
        // (obiekt na stosie/polu bitwy — informacja publiczna).
        sourceCardId: state.objects.get(state.pendingProliferate.sourceId)?.cardId
          ?? state.pendingProliferate.sourceCardId ?? null,
        candidateIds: [...state.pendingProliferate.candidateIds],
      }
    : null;
  const pendingDamageTargetView = state.pendingDamageTarget
    ? {
        playerId: state.pendingDamageTarget.playerId,
        sourceId: state.pendingDamageTarget.sourceId,
        amount: state.pendingDamageTarget.amount,
        candidateIds: [...state.pendingDamageTarget.candidateIds],
      }
    : null;
  const pendingRevealOrderView = state.pendingRevealOrder
    ? {
        playerId: state.pendingRevealOrder.playerId,
        sourceId: state.pendingRevealOrder.sourceId,
        cardIds: [...state.pendingRevealOrder.cardIds],
        // M89: jawne nazwy odsłoniętych kart (cardIds kart, nie objectIds
        // gry) — UI/commandLabel wyświetla nazwy, ale kolejność `cardIds`
        // pozostaje objectIds (spójna z resztą engine i testami).
        revealedNames: [...(state.pendingRevealOrder.revealedNames ?? [])],
        amount: state.pendingRevealOrder.amount,
      }
    : null;
  const pendingRedirectChoiceView = state.pendingRedirectChoice
    ? {
        playerId: state.pendingRedirectChoice.playerId,
        stackId: state.pendingRedirectChoice.stackId,
        spellCardId: state.pendingRedirectChoice.spellCardId,
        currentTargetId: state.pendingRedirectChoice.currentTargetId,
      }
    : null;
  // Index (APC): „Look at the top five cards of your library, then put them
  // back in any order" — jak scry: decydent (właściciel decyzji) widzi treść
  // kart, przeciwnik dowiaduje się wyłącznie, że decyzja trwa i ile kart
  // obejrzano (Fog of War). Audyt Batchu 26 (M65): bez tego gracz-człowiek
  // nie widział top 5 i nie mógł przestawić kart.
  const pendingIndexView = state.pendingIndex ? {
    playerId: state.pendingIndex.playerId,
    count: state.pendingIndex.objectIds.length,
    cards: state.pendingIndex.playerId === playerId
      ? state.pendingIndex.objectIds.map((id) => {
        const object = state.objects.get(id);
        return {
          id: object.id, cardId: object.cardId, controllerId: object.controllerId, zone: object.zone,
          kind: object.kind, power: object.power, toughness: object.toughness, manaCost: object.manaCost, spell: object.spell,
        };
      })
      : null,
  } : null;
  // Gurmag Drowner — look top N, wybierz jedną do ręki (reszta do grobu):
  // odsłonięte karty są jawne dla decydenta (jak index).
  // Cuombajj Witches (M116): drugi cel wskazuje PRZECIWNIK decydującego gracza.
  // Widok musi nieść ŹRÓDŁO decyzji (karta na polu bitwy — informacja
  // publiczna, ADR 0017), bo bez tego panel „Twoje działania" pokazywał gołe
  // „Wybierz: Cel" i przy kilku decyzjach na stosie nie było wiadomo, czego
  // dotyczy wybór (zgłoszenie właściciela B, 2026-09-19).
  const pendingOpponentTargetView = state.pendingOpponentTarget ? {
    playerId: state.pendingOpponentTarget.playerId,
    activatingPlayerId: state.pendingOpponentTarget.activatingPlayerId,
    sourceId: state.pendingOpponentTarget.sourceId,
    sourceCardId: state.pendingOpponentTarget.cardId ?? null,
  } : null;
  const pendingLookTopNView = state.pendingLookTopN ? {
    playerId: state.pendingLookTopN.playerId,
    // Pętla jakości: źródło decyzji dla tytułu modala (publiczne — permanent
    // na polu bitwy), ten sam wzorzec co pendingManifestDread/pendingSatyrLook.
    sourceCardId: state.pendingLookTopN.sourceCardId ?? null,
    count: state.pendingLookTopN.objectIds.length,
    // Batch60/9 (Clone Shell): wariant decyzji — dokąd idzie wybrana karta
    // ('hand' albo 'exile_face_down_linked'). Informacja publiczna (typ
    // decyzji, nie tożsamość kart) — UI i bot rozgałęziają po niej etykiety
    // i wycenę (ADR 0002 — bez nazw kart w warstwie opisu).
    pickTo: state.pendingLookTopN.pickTo ?? 'hand',
    // Uwaga F właściciela (Impulse): UI musi odróżnić „reszta do grobu" od
    // „reszta na spód w dowolnej kolejności", żeby tylko drugi wariant dostał
    // sekwencyjny sorter. Miejsce publicznego efektu nie ujawnia kart (FoW);
    // same `cards` niżej nadal widzi wyłącznie decydent.
    restTo: state.pendingLookTopN.restTo ?? 'graveyard',
    cards: state.pendingLookTopN.playerId === playerId
      ? state.pendingLookTopN.objectIds.map((id) => {
        const object = state.objects.get(id);
        return {
          id: object.id, cardId: object.cardId, controllerId: object.controllerId, zone: object.zone,
          kind: object.kind, power: object.power, toughness: object.toughness, manaCost: object.manaCost, spell: object.spell,
        };
      })
      : null,
  } : null;
  // M223 (audyt Batch 50): decyzja manifest dread ujawnia DWIE karty z wierzchu
  // TYLKO decydentowi (CR 701.62a „look at" — informacja własna, jak scry/look_top).
  // Bez tego etykieta „Zmanifestuj: ?" nie znała nazwy karty (biblioteka ukryta).
  const pendingManifestDreadView = state.pendingManifestDread ? {
    playerId: state.pendingManifestDread.playerId,
    count: state.pendingManifestDread.objectIds.length,
    // M251/B: źródło decyzji (czar na stosie) — publiczne dla obu graczy,
    // w przeciwieństwie do `cards` (tylko decydent, „look at" CR 701.62a).
    sourceCardId: state.pendingManifestDread.sourceCardId ?? null,
    cards: state.pendingManifestDread.playerId === playerId
      ? state.pendingManifestDread.objectIds.map((id) => {
        const object = state.objects.get(id);
        return {
          id: object.id, cardId: object.cardId, controllerId: object.controllerId, zone: object.zone,
          kind: object.kind, power: object.power, toughness: object.toughness, manaCost: object.manaCost, spell: object.spell,
        };
      })
      : null,
  } : null;
  // A1 (audyt PR #100, klasa L1/L102): wpisy `zones.library` i cudzej ręki są w
  // widoku POZBAWIONE pól karty ( `{id, controllerId, hidden}` — granica FoW,
  // ADR 0003). Decyzje, które rozstrzyga się o kartach WŁAŚNIE z tych stref,
  // muszą więc SAME nieść ich dane — inaczej każdy konsument (UI, wycena bota)
  // patrzy w puste pola. Wspólny projektor kandydata: ten sam kształt co
  // `pendingManifestDread.cards` (M223) i `pendingSearchChoice.cards`.
  const revealedCandidateView = (id) => {
    const object = state.objects.get(id);
    if (!object) return null;
    return Object.freeze({
      id: object.id, cardId: object.cardId ?? null, controllerId: object.controllerId, zone: object.zone,
      kind: object.kind ?? null, power: object.power ?? null, toughness: object.toughness ?? null,
      manaCost: object.manaCost ?? null, types: Object.freeze([...(object.types ?? [])]),
    });
  };
  const pendingEpicExperimentView = state.pendingEpicExperiment ? {
    playerId: state.pendingEpicExperiment.playerId,
    maxMV: state.pendingEpicExperiment.maxMV,
    cards: state.pendingEpicExperiment.exileIds.map((id) => {
      const object = state.objects.get(id);
      return object ? {
        id: object.id, cardId: object.cardId, zone: object.zone,
        kind: object.kind, manaCost: object.manaCost, spell: object.spell,
      } : null;
    }).filter(Boolean),
  } : null;
  // M125/A (zgłoszenie właściciela: „mam JEDNĄ Lodestone Needle na ręku,
  // a widzę DWIE identyczne opcje Zagraj"). Permanent z FLASH jest
  // enumerowany dwa razy: raz w bloku „czary z flash" (dostępnym przy każdym
  // priorytecie), raz w zwykłym bloku main-phase. Aury miały już na to
  // bramkę (`if (keywords.includes('flash')) continue`), zwykłe permanenty
  // nie. Zamiast łatać jedno miejsce, deduplikujemy CAŁĄ listę: oferta ma
  // odzwierciedlać liczbę RÓŻNYCH decyzji (ta sama zasada co dedup wariantów
  // mulligana w M119/Z3 i ofert szukania w M122/#2). Identyczna komenda
  // dwa razy to zawsze błąd prezentacji, niezależnie od tego, kto ją dodał.
  // O-2 (2026-10-17): pętla zamiast `push(...tablica)` — przy dużej ofercie
  // celów spread przekracza stos (100 stworów → „Maximum call stack size exceeded”).
  for (const cmd of trailingCommands) legalCommands.push(cmd);

  {
    const seenCommandKeys = new Set();
    const unique = [];
    for (const cmd of legalCommands) {
      const key = commandIdentityKey(cmd);
      if (seenCommandKeys.has(key)) continue;
      seenCommandKeys.add(key);
      unique.push(cmd);
    }
    legalCommands.length = 0;
    for (const cmd of unique) legalCommands.push(cmd);
  }
  // Batch 57/B6b (Baral and Kari Zev): widok decyzji darmowego rzutu z ręki
  // dla JEJ właściciela. `alternative` mówi, że rezygnacja ma własny skutek
  // („If you don't, create …") — bez tego bot wyceniałby odmowę jako ruch
  // jałowy i zawsze brałby pierwszą ofertę rzutu, także wtedy, gdy odmowa
  // daje token. Informacja publiczna: to treść zdolności permanentu na polu.
  // O3/U5 (audyt #146): decyzja Food (`resolve_food_choice`) niosła dotąd
  // w widoku WYŁĄCZNIE `creatureId` komendy — bot musiał znać liczby obu
  // wariantów z pamięci (twarde +5/+5 i +3/+3 w `heuristic-bot.js`). Widok
  // wystawia je teraz temu, kto decyduje jako `pendingFoodChoice` (ADR 0017:
  // kompletność kontraktu widoku — decydent nie zgaduje), a źródłem liczb
  // jest deskryptor karty.
  const pendingFoodChoiceView = state.pendingFoodChoice
    && state.pendingFoodChoice.playerId === playerId
    ? {
      creatureId: state.pendingFoodChoice.creatureId ?? null,
      sacrifice: {
        power: state.pendingFoodChoice.pumpIfSacrificed?.power ?? 0,
        toughness: state.pendingFoodChoice.pumpIfSacrificed?.toughness ?? 0,
      },
      keep: {
        power: state.pendingFoodChoice.pumpIfKept?.power ?? 0,
        toughness: state.pendingFoodChoice.pumpIfKept?.toughness ?? 0,
      },
    }
    : null;
  // Batch 71 (Changeling Berserker, champion CR 702.72a): ta sama komenda
  // `resolve_sacrifice_choice` obsługuje DWIE różne oferty — poświęcenie
  // (Grave Exchange, trwała strata) i wygnanie championa (odroczenie: karta
  // wraca, gdy źródło opuści pole bitwy). Decydent nie może tego zgadnąć z
  // listy kandydatów (ADR 0017: kompletność kontraktu widoku), więc strefa
  // docelowa i id źródła jadą w widoku — tylko do właściciela decyzji.
  const pendingSacrificeView = state.pendingSacrifice
    && state.pendingSacrifice.playerId === playerId
    ? {
      sourceId: state.pendingSacrifice.sourceId ?? null,
      cardId: state.pendingSacrifice.cardId ?? null,
      moveTo: state.pendingSacrifice.moveTo ?? 'graveyard',
      alternativeSourceId: state.pendingSacrifice.alternativeSourceId ?? null,
      optional: Boolean(state.pendingSacrifice.optional),
    }
    : null;
  const pendingHandFreeCastView = state.pendingHandFreeCast
    && state.pendingHandFreeCast.playerId === playerId
    ? {
      maxManaValue: state.pendingHandFreeCast.maxManaValue,
      cardTypes: [...(state.pendingHandFreeCast.cardTypes ?? [])],
      // Deskryptor skutku odmowy (albo null, gdy odmowa nic nie robi) — z
      // niego panel nazywa przycisk rezygnacji i wycenia ją bot.
      alternative: elseEffectSummary(state.pendingHandFreeCast.elseEffect),
    }
    : null;
  return Object.freeze({
    playerId, status: state.status, winnerId: state.winnerId, isDraw: Boolean(state.isDraw), players, turn: { ...state.turn },
    zones, legalCommands, pendingScry, pendingSurveil, pendingFertileThicket: pendingFertileThicketView, pendingBackup: pendingBackupView,
    pendingHandFreeCast: pendingHandFreeCastView,
    pendingFoodChoice: pendingFoodChoiceView,
    pendingSacrifice: pendingSacrificeView,
    pendingClash, pendingRoomTarget, pendingLegendChoice: pendingLegendChoiceView,
    pendingOpponentTarget: pendingOpponentTargetView,
    pendingLookTopN: pendingLookTopNView,
    pendingManifestDread: pendingManifestDreadView,
    pendingEpicExperiment: pendingEpicExperimentView,
    pendingModalTrigger: pendingModalTriggerView, pendingRiotChoice: pendingRiotChoiceView,
    pendingProliferate: pendingProliferateView,
    // M162/C (uwaga właściciela): Chittering Rats — tytuł modala
    // resolve_hand_top_choice nazywa ŹRÓDŁO decyzji. sourceCardId to karta
    // na polu bitwy (informacja publiczna); wystawiamy TYLKO właścicielowi
    // decyzji (precedens pendingTriggerTarget — uwagi B/C 2026-08-10).
    pendingHandTopChoice: activeHandTopChoice
      ? { sourceCardId: state.pendingHandTopChoice.sourceCardId ?? null }
      : null,
    // H (zgłoszenie właściciela 2026-09-20): decyzja Explore pytała „co
    // z odsłoniętą kartą?" bez NAZWY karty — gracz musiał szukać jej w logu,
    // żeby zdecydować świadomie. Odsłonięta karta JEST informacją publiczną
    // (została odsłonięta), ale wystawiamy ją tylko właścicielowi decyzji
    // (ten sam wzorzec co pendingHandTopChoice), razem ze źródłem eksploracji.
    pendingExplore: activeExplore
      ? {
          sourceCardId: state.pendingExplore.sourceCardId ?? null,
          cardId: state.pendingExplore.cardId ?? null,
        }
      : null,
    // A1 (znalezisko właściciela 2026-09-16, Manor Gate): cel wyboru koloru
    // (purpose: 'mana' lądu / 'protection' aury) + źródło — tytuł grupy w
    // panelu działań i modalu mówi, CO wybór ustala (poprzednio zgadywał
    // „Kolor (np. ochrona)" także dla produkcji many). Źródło jak w
    // pendingHandTopChoice: publiczna karta-źródło decyzji (M240/K).
    pendingColorChoice: activeColorChoice ? {
      purpose: state.pendingColorChoice.purpose ?? null,
      sourceCardId: state.pendingColorChoice.sourceCardId ?? null,
      // Tożsamość konkretnego permanenta-źródła (Aura albo ląd) rozróżnia
      // kopie tej samej karty; przy wyborze protection wskazuje zaczarowanego
      // gospodarza przez battlefield[].attachedTo.
      objectId: state.pendingColorChoice.auraId ?? state.pendingColorChoice.objectId ?? null,
    } : null,
    // M241: wizard „wygnij N kart” czyta listę decyzji Escape — kandydatów z
    // WŁASNEGO grobu (wiedza decydenta — strefa publiczna) + parametry kosztu.
    pendingEscapeExile: activeEscapeExile
      ? {
          sourceCardId: state.pendingEscapeExile.cardId ?? null,
          exileCount: state.pendingEscapeExile.exileCount,
          candidateIds: [...state.pendingEscapeExile.candidateIds],
          targetCardIds: [...(state.pendingEscapeExile.targetCardIds ?? [])],
          manaCost: state.pendingEscapeExile.manaCost,
        }
      : null,
    // CR 702.66 (Batch 57/B4): wizard „wygnij dowolną liczbę kart" czyta
    // widełki i kandydatów z WŁASNEGO grobu (wiedza decydenta — strefa
    // publiczna); `manaCostBase` to koszt przy zerowym delve (UI pokazuje,
    // o ile schodzi z każdą wygnaną kartą).
    pendingDelveExile: activeDelveExile
      ? {
          sourceCardId: state.pendingDelveExile.cardId ?? null,
          maxExile: state.pendingDelveExile.maxExile,
          minExile: state.pendingDelveExile.minExile ?? 0,
          // Liczby OPŁACALNE (L48): wizard blokuje „Zatwierdź" dla liczby
          // spoza listy — protokół i oferta liczą tak samo.
          affordableCounts: Object.freeze([...(state.pendingDelveExile.affordableCounts ?? [])]),
          candidateIds: [...state.pendingDelveExile.candidateIds],
          manaCost: state.pendingDelveExile.manaCostBase,
        }
      : null,
    // Audyt PR #130 (D, CR 303.4f): decyzja „kogo zaczarować" — kandydaci są
    // publiczni (pole bitwy), więc widok niesie ich listę + kartę aury i źródło
    // (tytuł modala, ADR 0017).
    // M431 (CR 502.3): decyzja kontrolera w kroku odkręcania — „you may
    // choose not to untap". Widok niesie kandydatów (żeby panel wystawił
    // wybór) ORAZ ilu bytów każde źródło pilnuje (żeby wycena była liczona
    // z danych, nie z kolejności ofert — L169).
    // G, etap 3: deskryptor odłożenia po mulliganie (własna ręka decydenta
    // + ile kart odłożyć) — kontroler konstruuje zestaw, silnik waliduje.
    pendingMulliganBottom: (state.pendingMulliganBottom && state.pendingMulliganBottom.playerId === playerId)
      ? {
          count: state.pendingMulliganBottom.count,
          handIds: [...state.pendingMulliganBottom.handIds],
        }
      : null,
    pendingUntapChoice: (state.pendingUntapChoice && state.pendingUntapChoice.playerId === playerId)
      ? {
          candidateIds: [...state.pendingUntapChoice.candidateIds],
          lockedByCandidate: Object.fromEntries(state.pendingUntapChoice.candidateIds.map((sourceId) => [
            sourceId,
            [...state.objects.values()]
              .filter((o) => o.zone === 'battlefield' && (o.untapLockedBy ?? []).includes(sourceId))
              .map((o) => o.id)
              .sort(),
          ])),
        }
      : null,
    pendingAuraHost: activeAuraHost
      ? {
          cardId: state.pendingAuraHost.cardId ?? null,
          sourceCardId: state.pendingAuraHost.sourceCardId ?? null,
          auraCardId: state.pendingAuraHost.cardId ?? null,
          candidateIds: [...state.pendingAuraHost.candidateIds],
          // Kandydaci-gracze („Enchant player"): etykieta oferty nazywa ich
          // po imieniu („Ty"/„Nieprzyjaciel"), więc widok musi je nieść.
          candidatePlayerIds: [...(state.pendingAuraHost.candidatePlayerIds ?? [])],
        }
      : null,
    // M240/B (zgłoszenie): jak M162/C — tytuł modala ETB-look nazywa kartę
    // źródła (na polu bitwy; informacja publiczna, tylko właściciel decyzji).
    pendingSatyrLook: activeSatyrLook
      ? {
        sourceCardId: state.pendingSatyrLook.sourceCardId ?? null,
        // M354: dekoder decyzji — co wolno wziąć (filtr typu) i gdzie idzie
        // reszta (grób / spód). Tytuł modala nazywa to z DANYCH, nie z nazwy
        // karty (ADR 0002; Satyr Wayfinder bierze ląd, Brightwood Tracker
        // stwora — ta sama rodzina decyzji).
        pickTypes: Object.freeze([...(state.pendingSatyrLook.pickTypes ?? [])]),
        restTo: state.pendingSatyrLook.restTo ?? 'graveyard',
        restOrder: state.pendingSatyrLook.restOrder ?? 'preserve',
        // A1 (audyt PR #100): efekt każe odsłonić wierzch biblioteki
        // WYŁĄCZNIE jej właścicielowi (CR 701.20e „look at"), więc widok nosi
        // dane kandydatów tylko dla decydenta — dokładnie jak
        // `pendingManifestDreadView` (M223). Bez nich wycena i projekcja bota
        // nie miały czym różnicować kart (wpisy `zones.library` są puste).
        // F1 (audyt PR #101): bramka decydenta jest TU, na wpisie
        // (`activeSatyrLook`) — druga, identyczna bramka na `cards` była
        // zawsze prawdziwa (martwy wartownik, L48/7) i została usunięta.
        cards: Object.freeze(state.pendingSatyrLook.objectIds.map(revealedCandidateView).filter(Boolean)),
      }
      : null,
    // M221/B: źródło i główny efekt decyzji „you may" — do etykiety modala.
    // sourceCardId z obiektu-źródła (pole bitwy), effect (płytka kopia) z
    // ability/rozstrzygnięcia (trigger niesie `ability`, spell — `resolveEffect`),
    // żeby describeEffect umiał podać także kwotę (np. „zyskaj 1 życia").
    pendingOptionalTrigger: activeOptionalTrigger
      ? {
          sourceCardId: state.objects.get(state.pendingOptionalTrigger.sourceId)?.cardId
            ?? state.pendingOptionalTrigger.cardId ?? null,
          effect: (() => {
            const p = state.pendingOptionalTrigger;
            const eff = p.resolveEffect
              ?? (Array.isArray(p.ability?.effect) ? p.ability.effect[0] : p.ability?.effect);
            return eff && typeof eff.type === 'string' ? { ...eff } : null;
          })(),
          // O2 (audyt PR #121, domknięcie 2026-09-16): pełna tablica efektów
          // decyzji „you may". `effect` (pierwsza pozycja) zostaje dla
          // etykiety modala (M221/B), ale wyceny bota (F1 — kara cienkiej
          // biblioteki) muszą widzieć WSZYSTKIE pozycje: przy fire
          // queueTriggerToStack rozstrzyga CAŁĄ tablicę, a drenaż poza [0]
          // omijał karę (dziś w katalogu brak ofiary — jedyny tablicowy
          // mayFire to gain_life; warunek: mayFire z efektem-drenażem nie
          // na pierwszej pozycji). resolveEffect (onNthResolve, spells.js)
          // jest pojedynczym obiektem — pakujemy w tablicę.
          effects: (() => {
            const p = state.pendingOptionalTrigger;
            const arr = p.resolveEffect != null
              ? [p.resolveEffect]
              : (Array.isArray(p.ability?.effect) ? p.ability.effect : [p.ability?.effect]);
            return Object.freeze(arr
              .filter((e) => e && typeof e.type === 'string')
              .map((e) => ({ ...e })));
          })(),
        }
      : null,
    // M166/D: kwoty podziału obrażeń — TYLKO właściciel decyzji (cele
    // wybrane jawnie, źródło publiczne; kwoty i tak widzi w ofertach).
    pendingDamageDivision: (state.pendingDamageDivision && state.pendingDamageDivision.playerId === playerId)
      ? {
          sourceCardId: state.pendingDamageDivision.cardId ?? null,
          targetIds: Object.freeze([...state.pendingDamageDivision.targetIds]),
          total: state.pendingDamageDivision.total,
        }
      : null,
    // M212/B (zgłoszenie właściciela): decyzję „poświęć ląd" wywołuje kilka
    // kart (Springbloom Druid, Roiling Regrowth) — UI nazywało ją na sztywno
    // pierwszą z nich. Źródło jedzie z pendingu do widoku (ten sam wzorzec co
    // pendingHandTopChoice), więc etykieta może nazwać WŁAŚCIWĄ kartę.
    pendingSpringbloom: activeSpringbloom
      ? { sourceCardId: state.pendingSpringbloom.cardId ?? null }
      : null,
    // M163/A (uwaga właściciela): Exploit (Silumgar Butcher) — tytuł grupy
    // nazywa źródło decyzji. sourceCardId = karta publiczna na polu bitwy;
    // TYLKO właściciel decyzji (ten sam wzorzec co pendingHandTopChoice).
    pendingExploit: activeExploit
      ? { sourceCardId: state.objects.get(state.pendingExploits[0].sourceId)?.cardId ?? null }
      : null,
    // Cel triggera (resolve_trigger_target): nazwa źródła musi trafić do UI
    // (uwagi B/C właściciela 2026-08-10 — opcje modala bez nazwy karty).
    pendingTriggerTarget: (() => {
      const head = state.pendingTriggerTargets.find((pending) => triggerTargetDecisionPending(state, pending)) ?? null;
      // G, etap 2: deskryptor problemu wyboru celów — kandydaci liczeni
      // dynamicznie (ta sama lista, którą waliduje execute), limit slotów
      // i flaga upTo; kontroler konstruuje z tego zestaw, silnik waliduje.
      const specOf = head?.ability?.trigger?.requiresTarget;
      return head ? Object.freeze({
        playerId: head.playerId, sourceId: head.sourceId, cardId: head.cardId ?? null,
        allowNone: Boolean(head.allowNone),
        candidateIds: legalTriggerTargetCandidates(state, head),
        maxTargets: Number.isInteger(specOf?.count) && specOf.count > 1 ? specOf.count : 1,
        upTo: Boolean(specOf?.upTo),
        // E (2026-09-25g): „you may [verb] target" — decline w modalu celu
        // ma własne brzmienie („Nie tapuj nikogo (you may)"), inne niż
        // odmowa „up to one"; render.js rozróżnia po tej fladze.
        mayFire: head.ability?.trigger?.mayFire === true,
        // M172/B: rozdział Sagi ma effect: [] — typ efektu z extra; tytuł
        // rozdziału (Mesmerize/Cold Snap) dla modala wyboru celu.
        effectType: ((Array.isArray(head.ability?.effect) ? head.ability.effect[0]?.type : head.ability?.effect?.type) ?? null)
          ?? head.extra?.chapterEffectType ?? null,
        chapterName: head.extra?.chapterName ?? null,
        // M172/E (uwaga właściciela): decyzja multi-target z podziałem
        // obrażeń — UI buduje z tego JEDEN wizard (kandydaci + kwoty),
        // zamiast pokazywać enumerację kombinacji celów.
        ...(() => {
          const eff = Array.isArray(head.ability?.effect) ? head.ability.effect[0] : head.ability?.effect;
          const spec = head.ability?.trigger?.requiresTarget;
          if (eff?.type !== 'damage_divided' || !(Number.isInteger(spec?.count) && spec.count > 1)) return {};
          return { divisionTotal: eff.amount ?? 3, maxTargets: spec.count };
        })(),
      }) : null;
    })(),
    pendingDamageTarget: pendingDamageTargetView, pendingRevealOrder: pendingRevealOrderView,
    pendingRedirectChoice: pendingRedirectChoiceView,
    pendingIndex: pendingIndexView,
    // E2/C (plan 2026-09-07): decyzje destroy_equipment i moonlit są decyzjami
    // KONTROLERA efektu, a ich dane (gospodarz na polu bitwy / pierwowzór
    // kopii) są informacją publiczną — wystawiamy je TYLKO decydentowi
    // (wzorzec pendingHandTopChoice), żeby bot mógł je wycenić (L48: oferta
    // = walidacja — wycena czyta to samo, co komenda rozstrzyga).
    pendingDestroyEquipment: (state.pendingDestroyEquipment
      && state.pendingDestroyEquipment.playerId === playerId)
      ? { targetId: state.pendingDestroyEquipment.targetId }
      : null,
    // Cel wybrano przy rzuceniu; rodzaj działania wybiera kontroler TERAZ.
    // Tekst efektu z may jest jawny dla obu graczy (jak optionalDraw).
    pendingOptionalSpellEffect: state.pendingOptionalSpellEffect ? {
      playerId: state.pendingOptionalSpellEffect.playerId,
      sourceCardId: state.pendingOptionalSpellEffect.sourceCardId,
      effectType: state.pendingOptionalSpellEffect.effectType,
      targetIds: [...(state.pendingOptionalSpellEffect.targetIds ?? [])],
    } : null,
    pendingMoonlitChoice: (state.pendingMoonlitChoice
      && state.pendingMoonlitChoice.playerId === playerId)
      ? {
          enchantedId: state.pendingMoonlitChoice.enchantedId,
          amount: state.pendingMoonlitChoice.effect?.amount ?? 1,
          tokenPower: state.pendingMoonlitChoice.effect?.power ?? 1,
          tokenToughness: state.pendingMoonlitChoice.effect?.toughness ?? 1,
        }
      : null,
    pendingOptionalDraw: state.pendingOptionalDraw ? {
      playerId: state.pendingOptionalDraw.playerId,
      sourceCardId: state.pendingOptionalDraw.sourceCardId,
    } : null,
    // PMSSB-3/F-mysteries: czy kontroler zagral lad w tej turze (info jawne —
    // lady widac na polu; do warunku landEnteredThisTurn w wycenie).
    landEnteredThisTurn: (state.landEnteredThisTurn?.[playerId] ?? 0) > 0,
    // PMSSB-38: liczba czarów, które widz rzucił w tej turze (info jawna —
    // czary przechodzą przez stos i log). Ten sam licznik czyta trigger
    // „whenever you cast your second spell each turn" (triggers.js), więc
    // bot wycenia go tą samą liczbą, której używa silnik (L48).
    spellsCastThisTurn: state.spellsCastThisTurnByPlayer?.[playerId] ?? 0,
    // M100 (BUG A): viewerId — zakryte karty przeciwnika bez cardId (FoW).
    pendingDiscardChoice: activeDiscardChoice ? {
      count: state.pendingDiscardChoice.purpose === 'cost' ? state.pendingDiscardChoice.count
        : Math.min(state.pendingDiscardChoice.count, state.pendingDiscardChoice.handIds.length),
      purpose: state.pendingDiscardChoice.purpose,
      sourceCardId: state.pendingDiscardChoice.sourceCardId ?? null,
      allowDecline: Boolean(state.pendingDiscardChoice.allowDecline),
      // Batch 77/E3: „exiles N cards from their hand" — ta sama decyzja, inna
      // strefa docelowa; UI/bot czytają ją stąd (domyślnie grób = discard).
      destination: state.pendingDiscardChoice.destination ?? 'graveyard',
    } : null,
    pendingDamageAssignment: buildDamageAssignmentView(state, playerId),
    // E6: pełna pula kandydatów na blokerów (niezależna od cap-a menu, CR 509.1a).
    blockCandidates: blockerView?.pool ?? null,
    // G, etap 1: deskryptor problemu deklaracji walki (kandydaci, wymuszeni,
    // pula). Kreator i kontrolerzy budują z niego jedną wybraną deklarację,
    // którą silnik waliduje przy execute; legalCommands niesie tylko ziarna.
    combatDeclaration: combatDeclarationView(state, playerId),
    // F14: liczba użyć, jaką silnik przyjmie od jednego blokera (L48 — wizard
    // musi znać tę samą regułę, żeby nie wysyłać komendy do odrzucenia).
    blockerSlots: blockerView?.slots ?? null,
    // M72 (Batch 29): GENERYCZNE rozdzielanie obrażeń niecombat (Fireball).
    // Widok niesie total, źródło i listę celów; UI buduje własny przydział.
    // M69 (Exploit): czyja decyzja, źródło i żywi kandydaci (publiczne pole bitwy).
    pendingExploits: state.pendingExploits.length > 0 ? {
      playerId: state.pendingExploits[0].playerId,
      sourceId: state.pendingExploits[0].sourceId,
      candidateIds: [...state.pendingExploits[0].candidateIds],
    } : null,
    // H (zgłoszenie właściciela 2026-10-08, Krumar Initiate): decyzja
    // „endure N” (liczniki na źródle albo token N/N) pyta o TRYB, ale bez N
    // wycena bota nie miała czym różnicować wielkości — zostawała płaska
    // (42/40). N jest informacją PUBLICZNą (X wybiera gracz jawnie, komenda
    // przechodzi przez stos), a źródło leży na polu bitwy — wystawiamy
    // wyłącznie właścicielowi decyzji (wzorzec pendingExploits, L48).
    pendingEndures: state.pendingEndures.length > 0 && state.pendingEndures[0].playerId === playerId
      ? {
          sourceId: state.pendingEndures[0].sourceId,
          counters: state.pendingEndures[0].counters ?? 0,
        }
      : null,
    // A1/A2 (Final Parting): szukanie w bibliotece ujawnia WSZYSTKIE karty
    // decydentowi (CR 400.2 + 701.23 — przeszukanie = full information),
    // tak samo jak manifest_dread (M223), peek-pick-order (M293) czy scry.
    // Widok niesie: (a) listę KART-kandydatów z pełnymi danymi (tylko dla
    // wybierającego), (b) źródło i cel strefy (hand/graveyard/battlefield),
    // (c) czy szukanie jest obowiązkowe (CR 701.23d), (d) informację o
    // chain (Final Parting: karta do ręki → karta do grobu). UI buduje
    // z tego modal z zaznaczaniem (ptaszek) + podglądem karty pełnym
    // ekranem (zgłoszenie A1: modal z lupą ma być zastąpiony wszędzie
    // tym z ptaszkowaniem).
    pendingSearchChoice: state.pendingSearchChoice ? (() => {
      const pending = state.pendingSearchChoice;
      const base = Object.freeze({
        playerId: pending.playerId,
        sourceCardId: pending.sourceCardId ?? null,
        destination: pending.destination ?? null,
        // Dopuszczalne destynacje (Caravan Vigil morbid — wybór ręka/pole
        // bitwy); null = jedna strefa.
        destinations: Array.isArray(pending.destinations) ? [...pending.destinations] : null,
        mandatory: Boolean(pending.mandatory),
        chain: pending.chain ? { ...pending.chain } : null,
        // A1/A2 (Final Parting): lista kandydatów widoczna TYLKO dla
        // decydenta (biblioteka to strefa nieuporządkowana, informacja
        // tylko właściciela). Bierzemy ją prosto z pending.candidateIds
        // (zapisane przy queueSearchChoice), nie odtwarzamy filtru —
        // eliminuje ryzyko rozjazdu między silnikiem a UI.
        cards: pending.playerId === playerId && Array.isArray(pending.candidateIds)
          ? Object.freeze(pending.candidateIds.map((id) => {
              const o = state.objects.get(id);
              return Object.freeze({
                id,
                cardId: o?.cardId ?? null,
                kind: o?.kind ?? null,
                types: Object.freeze([...(o?.types ?? [])]),
                subtypes: Object.freeze(effectiveSubtypes(o)),
                cmc: o?.manaValue ?? o?.cmc ?? 0,
                manaCost: o?.manaCost ?? null,
                power: o?.power ?? null,
                toughness: o?.toughness ?? null,
                colors: Object.freeze([...(o?.colors ?? [])]),
              });
            }))
          : null,
      });
      return base;
    })() : null,
    // M69 (Dreams of Steel and Oil): reveal ręki — po odsłonięciu karty są
    // JAWNE dla obu graczy (MtG: „reveals their hand"), więc view niesie
    // cardIds ręki i grobu (kandydaci wyboru) oraz etap (chosenHand != null).
    pendingRevealExile: state.pendingRevealExile ? {
      playerId: state.pendingRevealExile.playerId,
      opponentId: state.pendingRevealExile.opponentId,
      // Pętla jakości (klasa L102/1): źródło decyzji (czar na stosie —
      // informacja publiczna) dla tytułu modala; silnik nosi je już jako
      // cardId (M201/F „źródło do opisów"), brakowało tylko widoku.
      sourceCardId: state.pendingRevealExile.cardId ?? null,
      handCardIds: [...state.pendingRevealExile.handIds],
      graveCardIds: [...state.pendingRevealExile.graveIds],
      // A1 (audyt PR #100): kandydaci z RĘKI są dla widoka ukryci (cudza ręka
      // = `hidden`, bez pól karty), a decyzja zapada właśnie o nich — więc
      // ujawnione na potrzeby efektu dane idą w payloadzie, wyłącznie
      // adresatowi ujawnienia (decydentowi). Grób jest strefą jawną i swoje
      // dane już niesie, dlatego `graveCardIds` zostają bez otoczki.
      handCards: state.pendingRevealExile.playerId === playerId
        ? Object.freeze([...state.pendingRevealExile.handIds].map(revealedCandidateView).filter(Boolean))
        : null,
      chosenHand: state.pendingRevealExile.chosenHand,
    } : null,
    initiativePlayerId,
    // M91 (uwaga A): prewencja obrażeń bojowych (Inspire Awe) MUSI być
    // widoczna dla kontrolera. Kontroler z zasady dostaje widok, nie stan
    // (granica z AGENTS.md), więc bez tego pola bot nie miał fizycznej
    // możliwości zauważyć, że jego atak zada 0 obrażeń — i wysyłał stwory
    // do bezwartościowego ataku, tapując je (zgłoszenie właściciela).
    preventCombatExceptEnchanted: Boolean(state.preventCombatExceptEnchanted),
    // Batch60 (Revealing Wind): zwykła mgła też jest faktem publicznym —
    // bot musi widzieć, że jego atak zada 0 (lustro M91/A).
    preventAllCombatDamage: Boolean(state.preventAllCombatDamage),
    // M92 (audyt wzorca M91/A1): pozostałe PUBLICZNE efekty prewencji
    // i regeneracji też muszą być w widoku — bez nich kontroler pali removal
    // w cel, który i tak przeżyje, i nie widzi, że jego stwór jest w tej
    // turze bezpieczny. Wszystkie są rozstrzygnięte na stole, więc ich
    // ujawnienie nie łamie FoW. Kopie (nie referencje) — widok jest
    // niemutowalnym zdjęciem stanu.
    preventDamageThisTurn: (state.preventDamageThisTurn ?? []).map((filter) => ({
      ...filter,
      ...(filter.typesInclude ? { typesInclude: [...filter.typesInclude] } : {}),
    })),
    damageShields: (state.damageShields ?? []).map((shield) => ({ ...shield })),
    regenerationShields: [...(state.regenerationShields ?? [])],
    cantBeRegeneratedThisTurn: [...(state.cantBeRegeneratedThisTurn ?? [])],
    dayNight: state.dayNight ?? null,
    undercityProgress: { ...state.undercityProgress },
    descendedThisTurn: { ...state.descendedThisTurn },
    cardsLeftGraveyardThisTurn: { ...(state.cardsLeftGraveyardThisTurn ?? {}) },
    playersAttackedThisTurn: { ...(state.playersAttackedThisTurn ?? {}) },
    // F7b (audyt PR #199, ADR 0017): kto oberwał w tej turze jest jawne i
    // decyduje o koszcie („costs {1} less … for each opponent who was dealt
    // damage this turn", Gnoll War Band) — bez tego bot liczył inną cenę niż
    // silnik.
    damageTakenByPlayerThisTurn: { ...(state.damageTakenByPlayerThisTurn ?? {}) },
    // M107 (ADR 0017 — kompletność widoku; zlecenie właściciela 2026-08-16):
    // PEŁNA sekcja WALKI. Do tej pory widok nie niósł jej wcale: kontroler
    // (bot, UI, tester) musiał rekonstruować walkę ze znaczników na kaflach
    // (`attacking`) i nie miał JAK sprawdzić, kto kogo blokuje ani kto już
    // został zablokowany. To jest informacja PUBLICZNA (CR 508/509 —
    // deklaracje są jawne dla obu graczy), więc trafia do widoku w całości.
    //
    // Kształt (null poza walką):
    //   attackers        — lista atakujących (kolejność deklaracji),
    //   defendingPlayerId— broniący się gracz,
    //   blockers         — mapa atakujący → lista blokujących (obiekt zwykły,
    //                      bo widok jest serializowalny; Map zostaje w stanie),
    //   blockedAttackers — atakujący uznani za zablokowanych (CR 509.1h:
    //                      zostają zablokowani nawet po śmierci blokera),
    //   unblockedAttackers — atakujący bez blokerów (wygoda dla wyceny),
    //   damageAssigned   — czy obrażenia bojowe już rozdzielono w tym kroku.
    combat: state.combat ? {
      attackers: [...(state.combat.attackers ?? [])],
      attackingPlayerId: state.combat.attackingPlayerId ?? null,
      // Broniący się gracz nie jest trzymany w stanie (1v1: to po prostu ten
      // drugi) — widok podaje go wprost, żeby kontroler nie musiał zgadywać.
      defendingPlayerId: state.combat.defendingPlayerId
        ?? state.players.find((p) => p.id !== state.combat.attackingPlayerId)?.id ?? null,
      blockers: Object.fromEntries([...(state.combat.blockers ?? new Map())]
        .map(([attackerId, ids]) => [attackerId, [...(ids ?? [])]])),
      blockedAttackers: [...(state.combat.blockedAttackers ?? [])],
      unblockedAttackers: (state.combat.attackers ?? []).filter((id) => {
        const blocked = state.combat.blockedAttackers?.has?.(id)
          ?? ((state.combat.blockers?.get?.(id)?.length ?? 0) > 0);
        return !blocked;
      }),
      damageAssigned: Boolean(state.combat.damageAssigned),
      // Publiczny timing CR 510.4: po first strike nie symuluj ponownie
      // pierwszego kroku; snapshot decyduje, kto może zadać zwykłe obrażenia.
      regularDamageOnly: Boolean(state.pendingCombatSecondPass),
      firstStrikeAtStart: [...(state.combat.firstStrikeAtStart ?? [])],
    } : null,
  });
}
