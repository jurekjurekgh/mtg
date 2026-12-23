import { event } from '../protocol/types.js';
import { assertZone, exiledByEnchantedDamage, isCardObject } from './zones.js';
import { assertStateInvariants } from './invariants.js';
import { detachAttachmentsFromHost } from './attachments.js';
import { syncStationKind } from './counters.js';
import { registerMover } from './mover.js';
import { entersTappedNow, animationEffectsOf, animationFieldsAfter, hasTemporaryCantBlock, effectiveAbilities } from './permanents.js';
import { nextTimestamp } from './timestamps.js';
import { clearImpulseWindowStamp } from './impulse-window.js';
import { clearLinkedExileCastPermission, consumeGrantsLinkedToExileCast } from './linked-exile-cast.js';

/**
 * Rejestr LKI nazw (CR 603.10): identyfikator → ostatnia znana tożsamość
 * obiektu, który przestał istnieć w tej strefie. Trzyma WYŁĄCZNIE dane
 * potrzebne warstwie opisu (nazwa karty / tokenu, znacznik zakrycia), więc
 * nie wpływa na reguły ani na odcisk stanu — jest pamięcią prezentacji,
 * nie stanem gry.
 *
 * FoW (CR 708.2): dla obiektu zakrytego zapamiętujemy `faceDown: true`,
 * a tożsamość zostaje przy właścicielu — warstwa opisu decyduje, komu
 * wolno ją pokazać (jak dla żywego obiektu). B5 (audyt stołu 2026-09-09,
 * G1 — rozjazd D): przyczynę zakrycia (`faceDownCause`) też niesiemy —
 * bez niej martwy manifest wracał w logu jako „Morph" (atak opisany na
 * żywym obiekcie mówił „Manifest", damage na LKI już „Morph").
 */
/**
 * Batch 77/E6 — łatka cech karty modalnej dwustronnej (CR 712.6c/712.6e):
 * permanent z twarzą `face` w górę ma WYŁĄCZNIE cechy tej twarzy. Pola obecne
 * tylko na drugiej twarzy (np. moc/wytrzymałość frontu-stwora przy tyle-lądzie
 * albo `entersTapped` lądu przy froncie) wracają do wartości pustej, a pola
 * twarzy docelowej nadpisują resztę. MV tyłu MDFC to jego własny koszt
 * (202.3a — ląd: 0), inaczej niż przy transform (202.3b). Zwraca null, gdy
 * obiekt nie jest kartą modalną albo twarz nie istnieje.
 */
export function modalFacePatch(object, face) {
  const faces = object?.modalFaces;
  const target = faces?.[face];
  if (!target) return null;
  const other = faces[face === 'front' ? 'back' : 'front'] ?? {};
  const patch = {};
  for (const [key, value] of Object.entries(other)) {
    if (key in target) continue;
    if (Array.isArray(value)) patch[key] = [];
    else if (typeof value === 'boolean') patch[key] = false;
    else if (key === 'manaCost') patch[key] = 0;
    else patch[key] = null;
  }
  return { ...patch, ...target, manaCost: target.manaCost ?? 0 };
}

export function rememberLastKnownObject(state, object) {
  if (!state || !object?.id) return;
  if (!state.lastKnownObjects) state.lastKnownObjects = new Map();
  state.lastKnownObjects.set(object.id, Object.freeze({
    cardId: object.cardId ?? null,
    name: object.name ?? null,
    faceDown: Boolean(object.faceDown),
    faceDownCause: object.faceDownCause ?? null,
    controllerId: object.controllerId ?? null,
    isToken: Boolean(object.isToken),
    copyNumber: object.copyNumber ?? null,
  }));
}

/**
 * Kontrolowana zmiana strefy obiektu gry (CR 400.7): stary obiekt przestaje
 * istnieć, a w docelowej strefie powstaje nowy obiekt z nowym id.
 *
 * To jedyne niskopoziomowe API przenoszenia obiektów. Świadomie nie zna
 * komend, tury ani PlayerView — dzięki temu moduł nie tworzy cykli z
 * game-state.js, które zablokowałyby sklejanie artefaktu (build.mjs).
 */
/**
 * CR 506.4/506.4c: obiekt przestaje być atakującym/blokującym. Jedno miejsce
 * dla WSZYSTKICH przyczyn: zmiana strefy (poświęcenie, zniszczenie, bounce)
 * oraz utrata typu stwora (koniec animacji — M201, znalezisko #1). Combat nie
 * może trzymać wiszącego odwołania: inwariant stanu rzuca wtedy wyjątkiem
 * w środku komendy, czyli wywraca stół w trakcie partii.
 *
 * Klucz mapy bloków i wpis `blockedAttackers` zostają, gdy znika BLOKER —
 * atakujący pozostaje zablokowany (CR 509.1h), mimo że blokera już nie ma.
 */
export function removeFromCombat(state, objectId) {
  if (!state?.combat) return false;
  let changed = false;
  if (state.combat.attackers.includes(objectId)) {
    state.combat.attackers = state.combat.attackers.filter((id) => id !== objectId);
    state.combat.blockers.delete(objectId);
    state.combat.blockedAttackers?.delete(objectId);
    changed = true;
  }
  for (const [attackerId, blockerIds] of state.combat.blockers) {
    if (!blockerIds.includes(objectId)) continue;
    state.combat.blockers.set(attackerId, blockerIds.filter((id) => id !== objectId));
    changed = true;
  }
  return changed;
}

/**
 * M262 (reforma stref, zgłoszenie właściciela 2026-08-31): jedyne miejsce,
 * w którym obiekt trafia do wygnania — stempel `meta.exiledBy` mówi, CO
 * go wygnało (cardId karty-źródła / keyword mechaniki / 'effect').
 * Kolejność pochodzenia:
 *  a) jawny argument `opts.exiledBy` (karta, która wygnała — efekt/koszt),
 *  b) `temporaryExile.byCardId` (wygnanie tymczasowe M254/D: Newt/Butcher),
 *  c) redirecty CR: `unearthExile` → 'unearth', `flashedBack` → 'flashback',
 *  d) licznik `finality` → 'finality' (śmierć zamiast grobu),
 *  e) znacznik `exileIfDiesThisTurn` → byCardId karty źródłowej,
 *  e2) efekt zastępczy aury „world die → exile" (Batch 59, Kumano's
 *     Blessing) → cardId aury zaczarowującej źródło obrażeń,
 *  f) centralny fallback 'effect' (stare zapisy bez meta → też „efekt").
 * `meta` istnieje WYŁĄCZNIE w exile: opuszczenie strefy je czyści (CR 400.7
 * — nowy obiekt nie dziedziczy historii), więc powrót i ponowne wygnanie
 * dostanie świeże źródło.
 */
function deriveExiledBy(state, object, opts) {
  return opts?.exiledBy
    ?? object.temporaryExile?.byCardId
    ?? (object.unearthExile ? 'unearth' : null)
    ?? (object.flashedBack ? 'flashback' : null)
    ?? (((object.counters ?? {}).finality ?? 0) > 0 ? 'finality' : null)
    ?? (state.exileIfDiesThisTurn ?? []).find((entry) => entry.id === object.id)?.byCardId
    ?? exiledByEnchantedDamage(state, object)
    ?? 'effect';
}

export function moveObjectDirectly(state, objectId, toZone, newObjectId, opts = {}) {
  const object = state.objects.get(objectId);
  assertZone(toZone);
  if (!object || !newObjectId || state.objects.has(newObjectId)) throw new Error('Nieprawidłowy ruch obiektu');
  // M69 (Unearth, CR 702.84a): „Exile it ... if it would leave the battlefield"
  // — permanent z flagą unearthExile opuszczający pole bitwy idzie do exile
  // zamiast docelowej strefy (replacement, jak finality dla dies). Delayed
  // exile na end step też przechodzi tu — cel to już exile, bez zmian.
  if (object.zone === 'battlefield' && object.unearthExile && toZone !== 'exile') {
    toZone = 'exile';
  }
  // Flashback (CR 702.34a): po zapłaceniu flashback karta opuszczająca stos
  // idzie do exile (kontrczar, bounce ze stosu, rozstrzygnięcie).
  if (object.zone === 'stack' && object.flashedBack && toZone !== 'exile') {
    toZone = 'exile';
  }
  // Living History: „a card left your graveyard this turn" counts any card
  // leaving its owner's graveyard for any other zone, not merely permanent
  // cards or battlefield returns. This choke point covers every movement path;
  // tokens are excluded by CR 108.2b / isCardObject.
  if (object.zone === 'graveyard' && toZone !== 'graveyard' && isCardObject(object)) {
    const ownerId = object.ownerId ?? object.controllerId;
    if (ownerId != null && !state.cardsLeftGraveyardThisTurn?.[ownerId]) {
      state.cardsLeftGraveyardThisTurn = {
        ...(state.cardsLeftGraveyardThisTurn ?? {}), [ownerId]: true,
      };
    }
  }
  // Audyt PR #162/F-6 (CR 400.7): opóźniony grant wskazujący „this creature"
  // należy do konkretnego obiektu pola bitwy. Po każdej zmianie strefy stary
  // obiekt przestaje istnieć, więc jego grant nie może przykleić się do karty
  // wracającej pod nowym id. Flaga zakresu chroni granty, które z definicji
  // przeżywają odejście źródła (np. rozdział III Rediscover the Way).
  if ((state.turnAbilityGrants ?? []).some((grant) =>
    grant.expiresWhenSourceChangesZone && grant.sourceId === object.id)) {
    state.turnAbilityGrants = state.turnAbilityGrants.filter((grant) =>
      !(grant.expiresWhenSourceChangesZone && grant.sourceId === object.id));
  }
  // Obiekt może opuścić pole bitwy przez koszt/efekt w oknie combat (np.
  // sacrifice aktywowanego permanenta). Combat nie może zachować wiszącego
  // odwołania do starego obiektu — usuwamy go z atakujących i bloków przed
  // zmianą strefy, bez znajomości konkretnej karty.
  if (object.zone === 'battlefield' && state.combat) removeFromCombat(state, object.id);
  state.zones[object.zone] = state.zones[object.zone].filter((id) => id !== object.id);
  state.zones[toZone].push(newObjectId);
  // CR 400.7: nowy obiekt nie pamięta stanu poprzedniego — modyfikatory
  // statystyk, obrażenia i przypisane cele nie przechodzą przez zmianę strefy.
  // Liczniki również znikają (CR 122.2), a face-down permanent po wyjściu
  // z pola bitwy jest obracany twarzą do góry. Aura bestow opuszczająca pole bitwy
  // przestaje być załączona i wraca do bycia stworem (to wciąż ta sama
  // karta-stwór — kind wraca do baseKind).
  // CR 400.3 + CR 110.2a: kontrola istnieje wyłącznie na polu bitwy i na stosie.
  // Obiekt w grobie / exile / ręce / bibliotece jest kontrolowany przez swojego
  // WŁAŚCICIELA. Bez tego stwór przejęty efektem „gain control" (Puppeteer
  // Clique, Awaken the Sleeper) po śmierci lądował w grobie ZŁODZIEJA i
  // zostawał jego kartą na stałe; właściciel nie widział jej we własnym grobie
  // i nie mógł jej reanimować. `bounce_permanent` miał już własną korektę na
  // ownerId — tu naprawiamy to raz, w jedynym choke poincie zmian stref.
  const controllerAfterMove = (object.zone === 'battlefield' && toZone !== 'battlefield' && toZone !== 'stack')
    ? (object.ownerId ?? object.controllerId)
    : object.controllerId;
  // CR 712.6a (M257/K5, Żywy Tester g1001): DFC poza polem bitwy ma wyłącznie
  // cechy Twarzy PRZEDNIEJ. Obrócony na tył permanent (wilkołak), który
  // opuszcza pole bitwy (bounce, śmierć, wygnanie), odwraca się na przód:
  // w ręce/grobie/bibliotece widnieje przód, a rzut z ręki idzie na stos
  // przodem (CR 712.8) i wchodzi przodem (CR 712.10). Twarzą przednią pary
  // jest `frontFaceId` (snapshot z materializacji); cechy przedniej twarzy
  // przy tylnym obrazku niesie `transformTo` (efekt transform buduje go z
  // cech sprzed obrócenia) — odwracamy go w `transformTo` nowego obiektu,
  // żeby flicker w obie strony dalej działał. LKI (CR 603.10) zachowuje
  // twarz z pola bitwy: `rememberLastKnownObject` dostaje stary obiekt, a
  // żaden z obecnych triggerów `leaves_battlefield` nie czyta P/T odchodzącego.
  let dfcFaceReset = null;
  if (object.zone === 'battlefield' && toZone !== 'battlefield'
    && object.transformTo && object.frontFaceId && object.cardId !== object.frontFaceId) {
    const front = object.transformTo;
    dfcFaceReset = {
      cardId: front.cardId,
      cardName: front.cardName ?? object.cardName,
      power: front.power,
      toughness: front.toughness,
      abilities: front.abilities,
      keywords: front.keywords ?? [],
      subtypes: front.subtypes ?? [],
      ...(front.kind != null ? { kind: front.kind } : {}),
      ...(front.types ? { types: front.types } : {}),
      // Karta poza polem bitwy leży przodem (CR 712.6a) — jej MV to koszt
      // przedni; payload przedniej twarzy niesie go od Etapu 2.3b. Zwykły
      // DFC: spread i tak trzyma ten sam koszt (no-op).
      ...(front.manaCost != null ? { manaCost: front.manaCost } : {}),
      transformTo: Object.freeze({
        cardId: object.cardId,
        cardName: object.cardName,
        power: object.power,
        toughness: object.toughness,
        abilities: object.abilities,
        keywords: object.keywords ?? [],
        subtypes: object.subtypes ?? [],
        ...(object.kind != null ? { kind: object.kind } : {}),
        ...(object.types ? { types: object.types } : {}),
        // MV z tylną twarzą w górę (koszt przedni) — kontrakt symetryczny
        // z transform/craft, żeby powrót na pole i kolejna transformacja
        // czytały właściwą wartość (M258/Etap 2.3b).
        ...(object.manaCost != null ? { manaCost: object.manaCost ?? 0 } : {}),
      }),
    };
  }
  // Batch 77/E6 (CR 712.6a): karta modalna dwustronna poza polem bitwy
  // i stosem ma wyłącznie cechy FRONTU — zagrany tyłem ląd (Drowned Jungle)
  // w grobie/ręce/wygnaniu jest znowu kartą frontu (Drowner of Truth, MV 7);
  // ruling MH3 2024-06-07: „return a land card from your graveyard" go nie widzi.
  const modalFaceReset = (object.zone === 'battlefield' && toZone !== 'battlefield' && toZone !== 'stack'
    && object.modalFaces && object.frontFaceId && object.cardId !== object.frontFaceId)
    ? modalFacePatch(object, 'front')
    : null;
  // W-9 (D4b, CR 400.7): „An object that moves from one zone to another
  // becomes a new object with no memory of, or relation to, its previous
  // existence.” Efekty „do końca tury” zapisane jako mutacja pól (animacja,
  // nadpisanie podtypów, utrata keywordów, reguła ataku mimo defendera) NIE
  // przechodzą na nowy obiekt — cleanup przywracał je tylko na polu bitwy, więc
  // odbity crewowany pojazd był w ręce STWOREM, a Wishful Merfolk — Humanem
  // bez defendera. Przywracamy cechy sprzed efektu (DFC nadpisuje niżej).
  const original = object.originalBeforeAnimation ?? null;
  const untilEndOfTurnReset = {
    ...(original ? {
      kind: original.kind, types: original.types, subtypes: original.subtypes,
      power: original.power, toughness: original.toughness,
    } : {}),
    ...(object.subtypesBeforeOverride ? { subtypes: object.subtypesBeforeOverride } : {}),
    originalBeforeAnimation: null, subtypesBeforeOverride: null,
    // Xu-Ifit (CR 400.7): strip i Skeleton istnieją na TYM obiekcie pola
    // bitwy — nowy obiekt wraca do druku (lustro subtypesBeforeOverride).
    // WARUNKOWO (tylko gdy stary obiekt nosił pola): bezwarunkowe klucze
    // zaśmiecały dyf stanu w sondzie no-op (noop-probe) każdym ruchem strefy.
    ...(object.subtypesBeforeStrip ? { subtypes: object.subtypesBeforeStrip, subtypesBeforeStrip: null } : {}),
    ...(object.abilitiesStripped ? { abilitiesStripped: false } : {}),
    ...(object.abilitiesStrippedAt != null ? { abilitiesStrippedAt: null } : {}),
    ...(object.blocksIfAble ? { blocksIfAble: false } : {}),
    ...(object.blockRequirementCount != null ? { blockRequirementCount: 0 } : {}),
    // Audyt PR #160/Z-1 (CR 400.7): efekt „can't block this turn" (R-1:
    // `cantBlockUntilCleanup`, Panic Spellbomb) nie przechodzi na nowy
    // obiekt — odbity i zagrany ponownie stwór może blokować. Druk
    // (`cantBlockPrinted` — cecha karty) zostaje; raw pole wraca do jego
    // lustra. Warunkowo jak blocksIfAble (bez szumu w sondzie no-op).
    ...(hasTemporaryCantBlock(object)
      ? { cantBlock: Boolean(object.cantBlockPrinted), cantBlockUntilCleanup: false }
      : {}),
    // Migracja zapisu Batch65: stare replaye mogły nosić ten znacznik na
    // obiekcie. Nie wolno mu przeżyć zmiany strefy (CR 400.7); nowy silnik
    // trzyma delayed trigger w `state.turnAbilityGrants`.
    ...(object.blockDestroyColorsThisTurn
      ? { blockDestroyColorsThisTurn: Object.freeze([]) }
      : {}),
    lostKeywordsUntilEOT: Object.freeze([]), attacksAsThoughNoDefenderUntilEOT: false,
    // Audyt PR #206/F-A (CR 400.7 + 611.2c): pola czasowej kontroli należą do
    // efektu ciągłego, którego zbiór obiektów ustala się przy jego początku —
    // nowy obiekt po zmianie strefy nie jest jego członkiem. Bez resetu
    // cleanup oddawał odbitego i ponownie rzuconego stwora graczowi sprzed
    // zmiany strefy (L166: reset „do końca tury" w tym choke poincie).
    // Warunkowo: ruch w obrębie tej samej strefy nie jest zmianą strefy.
    ...(object.zone !== toZone && object.tempControlUntilTurn != null
      ? { tempControlUntilTurn: null, tempControlOwner: null }
      : {}),
  };
  // PMSSB-35/E (CR 400.7 + 702.170d/702.185a/b + glosariusz „Plotted"):
  // uprawnienie do rzutu Z WYGNANIA (zaplotowanie, poczekalnia warp, okno
  // impulsu, zawieszenie) istnieje wyłącznie w tej strefie —„for as long as
  // it remains exiled". Nowy obiekt nie pamięta poprzedniego istnienia; bez
  // tego permanent rzucany z wygnania nosił pieczęć dalej, a PONOWNIE wygnany
  // (efektem innego źródła) wracał do ofert rzutu z wygnania — nielegalnie:
  // 702.185b definiuje „warped card" jako kartę wygnaną triggerem warp,
  // a glosariusz „Plotted" jako kartę wygnaną akcją plot (lub efektem, który
  // tak stanowi). Realny przebieg: `worek-legend|dominaria-brg` seed 1000 —
  // ta sama karta rzucana z wygnania na t12 i znowu na t14 (Faceless Butcher
  // wygnał ją ponownie, a stempel przeżył zmianę strefy).
  const exilePermissionReset = object.zone === 'exile' ? {
    plotted: false, plottedAtTurn: null,
    warpReady: false, warpedAtTurn: null,
    suspended: false, suspendReady: false, timeCounters: 0,
    madnessReady: false,
    // Rebound (CR 702.88a): „exile it as it resolves" — gotowość do rzutu w
    // upkeepie żyje tylko w tym jednym pobycie w wygnaniu; wyciągnięta karta
    // (CR 400.7 — nowy obiekt) i ponownie wygnana innym efektem nie wraca do
    // darmowego rzutu. `reboundCast` to flaga rzutu, przeliczana przy każdym
    // rzucie (spells.js), więc nie wymaga resetu.
    reboundReady: false,
    // Para pól okna impulsu ma właściciela (impulse-window.js) — zapis idzie
    // przez helper, nie przez literał w tym pliku (guard family-audit).
    ...clearImpulseWindowStamp(object),
    // Pozwolenie „for as long as it remains exiled” również nie przechodzi
    // na nowy obiekt (CR 400.7); helper jest wspólny z ofertą rzutu.
    ...clearLinkedExileCastPermission(object),
  } : null;
  // Audyt PR #171 F-3 (CR 400.7 + CR 707.2): po opuszczeniu pola bitwy kopia
  // na karcie nietokenowej (np. Jwari Shapeshifter) traci wszystkie skopiowane
  // cechy i wraca do wydrukowanych wartości własnej karty (w tym enter_as_copy).
  const leavingBattlefield = object.zone === 'battlefield' && toZone !== 'battlefield';
  const origCopy = leavingBattlefield ? object.originalBeforeCopy : null;
  const copyDisplayReset = origCopy
    ? {
      power: origCopy.power,
      toughness: origCopy.toughness,
      colors: origCopy.colors,
      types: origCopy.types,
      subtypes: origCopy.subtypes,
      keywords: origCopy.keywords,
      abilities: origCopy.abilities,
      enterAsCopy: origCopy.enterAsCopy,
      toxic: origCopy.toxic,
      kind: origCopy.kind,
      cardName: origCopy.cardName,
      name: origCopy.name,
      manaCost: origCopy.manaCost,
      station: origCopy.station,
      saga: origCopy.saga,
      cantBlockPrinted: origCopy.cantBlockPrinted,
      cantBlock: Boolean(origCopy.cantBlockPrinted),
      entersTapped: origCopy.entersTapped,
      entersTappedCondition: origCopy.entersTappedCondition,
      copiedFromCardId: null,
      copiedByCardId: null,
    }
    : (leavingBattlefield && object.copiedFromCardId
      ? { copiedFromCardId: null, copiedByCardId: null }
      : {});
  // Pętla jakości CR-1 (CR 708.9 + CR 400.7): zakryty permanent opuszczający
  // pole bitwy lub zakryty czar opuszczający stos poza pole bitwy odkrywa się
  // i wraca do pełnych cech wydrukowanej karty z migawki zakrycia.
  const revealingFaceDown = (object.zone === 'battlefield' || object.zone === 'stack')
    && toZone !== 'battlefield'
    && Boolean(object.faceDown);
  const faceDownRevealReset = revealingFaceDown
    ? {
      ...(Array.isArray(object.originalAbilities)
        ? { abilities: [...object.originalAbilities] }
        : {}),
      ...(object.faceDownOriginal
        ? {
          ...(object.faceDownOriginal.kind != null ? { kind: object.faceDownOriginal.kind } : {}),
          colors: [...(object.faceDownOriginal.colors ?? [])],
          subtypes: [...(object.faceDownOriginal.subtypes ?? [])],
          types: [...(object.faceDownOriginal.types ?? [])],
          keywords: [...(object.faceDownOriginal.keywords ?? [])],
          manaCost: object.faceDownOriginal.manaCost ?? 0,
          cardName: object.faceDownOriginal.cardName ?? null,
          ward: object.faceDownOriginal.ward ?? null,
          power: object.faceDownOriginal.power !== undefined ? object.faceDownOriginal.power : object.power,
          toughness: object.faceDownOriginal.toughness !== undefined ? object.faceDownOriginal.toughness : object.toughness,
        }
        : {}),
      faceDownCause: null,
      manifestReady: false,
      manifestTurnUpCost: null,
      cloakReady: false,
      cloakTurnUpCost: null,
    }
    : null;
  // The bestow type line applies on the stack and while attached. On a zone
  // change restore the base line; successful Aura resolution attaches the
  // entering permanent immediately and reapplies the same bestowed line.
  // Other resets (copy/DFC/face-down) can supersede it; formerTypes stays LKI.
  const bestowReset = (leavingBattlefield || object.zone === 'stack') && object.bestowOriginalTypes ? {
    types: [...object.bestowOriginalTypes],
    subtypes: [...(object.bestowOriginalSubtypes ?? [])],
    // CR 400.7 / 702.103b: the Aura-spell descriptor belongs to the bestowed
    // spell, not to the printed permanent card. Restore the pre-cast spell
    // descriptor (normally null for a bestow creature) so a later normal cast
    // does not resolve through the Aura path or look like a noncreature spell.
    spell: object.bestowOriginalSpell ?? null,
    bestowOriginalTypes: null,
    bestowOriginalSubtypes: null,
    bestowOriginalSpell: null,
  } : {};
  const rawMoved = {
    ...object, ...untilEndOfTurnReset, ...bestowReset, ...dfcFaceReset, ...exilePermissionReset, ...copyDisplayReset, ...faceDownRevealReset,
    ...modalFaceReset,
    id: newObjectId, zone: toZone, controllerId: controllerAfterMove,
    ...(object.suspendHasteController && !(object.zone === 'stack' && toZone === 'battlefield' && controllerAfterMove === object.suspendHasteController) ? { suspendHasteController: null, suspendHasteTimestamp: null } : {}),
    // Crew Captain / enteredThisTurn: numer tury WEJŚCIA na pole bitwy.
    // Opuszczenie pola bitwy czyści flagę (nowy obiekt, CR 400.7).
    enteredOnTurn: toZone === 'battlefield' ? state.turn.number : null,
    // D4b (CR 613.7d): „An object receives a timestamp at the time it enters
    // a zone.” Znacznik porządkuje efekty statyczne obiektu w warstwach 613.
    timestamp: toZone === 'battlefield' ? nextTimestamp(state) : null,
    // M258 (Żywy Tester): ECHO (CR 702.30) — znacznik „nieopłacone echo"
    // stawiało dotąd WYŁĄCZNIE addObject (helpery testowe), a realna ścieżka
    // rzutu (stos → pole bitwy przez ten choke point) go pomijała: Bone
    // Shredder rzucony z ręki nigdy nie pytał o płatność echo. Wchodzący
    // permanent z `echo` wchodzi z echoUnpaid (flicker/reanimacja też —
    // to nowy obiekt, „came under your control since your last upkeep").
    ...(toZone === 'battlefield' && object.echo != null ? { echoUnpaid: true } : {}),
    damage: 0, powerModifier: 0, toughnessModifier: 0, chosenTargets: null,
    // CR 110.5d/400.7: tapnięcie to status PERMANENTU — istnieje wyłącznie na
    // polu bitwy. Nowy obiekt nie pamięta poprzedniego istnienia, a permanent
    // wchodzi na pole bitwy nietapnięty (CR 110.5b), chyba że efekt wprost
    // każe inaczej. CR 614.1d/614.12 (F2, audyt PR106 — dawny „603.6d”
    // nie istnieje): bezwarunkowe entersTapped jest efektem zastępczym
    // wchodzącym w skład wejścia (także reanimacji), nie triggerem.
    // Warunkowe landy nadal rozstrzyga playLand po przeniesieniu.
    // Bez tego stwór odbity na rękę wracał na stół tapnięty, a reanimacja
    // tapniętego stwora dawała tapnięty permanent.
    // Batch 58/B7 (Gond Gate): statyk kontrolera „permanenty o podtypie X
    // wchodzą odkręcone" znosi „enters tapped" tej karty (efekt zastępczy
    // wejścia, CR 614.1d). O-1 (audyt PR #134, klasa L101): sama decyzja
    // siedzi we wspólnym `entersTappedNow` (permanents.js), żeby żadna
    // ścieżka wejścia — w tym ścieżki KOPII — nie mogła jej pominąć.
    tapped: toZone === 'battlefield' && entersTappedNow(state, object, { enteringId: newObjectId }),
    counters: {}, faceDown: false, keywordGrants: [], abilityGrants: [], typeGrant: null,
    // D4b: znaczniki efektów (CR 613.7b/c/e) nie przechodzą na nowy obiekt
    // (CR 400.7) — razem z grantami, licznikami i przypięciem.
    keywordGrantTs: null, lostKeywordTs: null, counterTs: null, subtypeOverrideTs: null, attachedTs: null,
    goaded: false, goadedUntilTurn: null, hexproofUntilTurn: null, cantBeBlockedUntilTurn: null,
    // Batch 77 / E2: próg mocy blokera „this turn" (Harvesttide Sentry).
    cantBeBlockedByPowerUntil: null,
    // CR 400.7: flagi opisujące HISTORIĘ permanentu w tej turze też nie
    // przechodzą na nowy obiekt. Bez tego:
    //  - `damagedThisTurn` czyniło świeży obiekt legalnym celem dla „target
    //    creature that was dealt damage this turn" (Fathom Fleet Cutthroat);
    //  - `attackedThisTurn` sprawiało, że Homicidal Brute („if this creature
    //    didn't attack this turn") nie transformowała się po powrocie na stół.
    // ŚWIADOMY WYJĄTEK: `isBlockingThisCombat`, `formerCounters`, `formerZone`
    // i `formerAbilityGrants` to LKI (CR 603.10) — persist i Guildsworn
    // Prowler („if it wasn't blocking") czytają je PO opuszczeniu pola bitwy.
    damagedThisTurn: false, damagedByDeathtouch: false, attackedThisTurn: false,
    attacking: false, blocking: false, saddled: false, monstrous: false, crewed: false,
    abilityResolvedThisTurn: 0, tempBasePT: null,
    // LKI płatności Skarbem NIE przechodzi przez zmianę strefy (CR 400.7) —
    // permanent wchodzący na pole bitwy inną drogą (reanimacja, token) nie
    // był rzucany za manę ze Skarba (Marut). castPermanent wpisuje wartość
    // na obiekcie PO przeniesieniu, więc rzut z ręki ją zachowuje.
    manaFromTreasureSpent: 0,
    // Last known information (CR 603.10): stan sprzed zmiany strefy, potrzebny
    // triggerom „leave the battlefield" (persist sprawdza liczniki -1/-1,
    // które zmiana strefy już zdjęła).
    formerCounters: Object.freeze({ ...(object.counters ?? {}) }),
    formerZone: object.zone,
    // W-9 (LKI, CR 603.10): rodzaj i typy z chwili OPUSZCZENIA strefy —
    // obsadzony pojazd / ożywiony ląd umiera jako STWÓR, choć nowy obiekt
    // w grobie wraca do cech karty (CR 400.7; triggery „dies” czytają LKI).
    formerKind: object.kind ?? null,
    formerTypes: Object.freeze([...(object.types ?? [])]),
    // LKI zdolności nadanych „do końca tury": trigger „when this creature
    // dies" nadany przez czar (Fake Your Own Death) działa z ostatniej znanej
    // informacji, choć sam grant nie przechodzi przez zmianę strefy.
    formerAbilityGrants: Object.freeze([...(object.abilityGrants ?? [])]),
    // Pętla jakości CR-1..CR-4 (CR 603.10a + CR 707.2 + CR 113.6 + CR 400.3):
    // LKI efektywnych zdolności i kontrolera z chwili opuszczenia pola bitwy
    // (przed resetem kopii, DFC, zakrycia, abilitiesStripped i kontroli).
    formerControllerId: leavingBattlefield ? (object.controllerId ?? null) : null,
    formerEffectiveAbilities: leavingBattlefield ? Object.freeze([...effectiveAbilities(object)]) : null,
    attachedTo: null,
    // M262: stempel źródła wygnania — istnieje wyłącznie w exile (patrz
    // deriveExiledBy). Poza exile meta znika (CR 400.7).
    meta: toZone === 'exile' ? Object.freeze({ exiledBy: deriveExiledBy(state, object, opts) }) : null,
    // CR 712.6: rodzaj twarzy przedniej przy DFCE (np. Incubator: tył to
    // stwór, przód to artefakt) — reset twarzi (M257/K5) nadaje `kind`
    // przedniej strony, a nie stalej `object.kind` (tylnej).
    // W-9: po animacji „do końca tury” — rodzaj sprzed animacji (CR 400.7).
    kind: object.kind === 'aura' ? (object.baseKind ?? 'creature') : (modalFaceReset?.kind ?? dfcFaceReset?.kind ?? faceDownRevealReset?.kind ?? copyDisplayReset.kind ?? untilEndOfTurnReset.kind ?? object.kind),
    baseKind: null,
  };
  // Zgłoszenie P (CR 400.7): „kolory many wydanej na rzut TEGO czaru” są
  // faktem o CZARZE na stosie i permanencie, w który się rozstrzygnął
  // (Adamant/Converge przy wejściu). Nowy obiekt w ręce/grobie/wygnaniu/
  // bibliotece nie pamięta poprzedniego rzutu — bez tego powtórny rzut
  // dokładałby nowe jednostki do starego śladu.
  if (!['stack', 'battlefield'].includes(toZone)) delete rawMoved.manaColorsSpent;
  if (origCopy) {
    delete rawMoved.originalBeforeCopy;
    if (!object.isToken) delete rawMoved.copyNumber;
  }
  if (revealingFaceDown) {
    delete rawMoved.originalAbilities;
    delete rawMoved.faceDownOriginal;
    if (!object.isToken) delete rawMoved.copyNumber;
  }
  const moved = Object.freeze(rawMoved);
  state.objects.delete(object.id); state.objects.set(newObjectId, moved);
  // Linkowany czas trwania kończy się przy RZUCENIU dokładnie tego obiektu z
  // exile, nie przy samym opuszczeniu exile. Choke point ruchu exile→stack
  // obejmuje permanenty i instanty/sorcery oraz wykonuje się dopiero po
  // udanej walidacji i płatności, więc odrzucony cast nie konsumuje grantu.
  if (object.zone === 'exile' && toZone === 'stack'
    && object.linkedExileCastPermission != null) {
    consumeGrantsLinkedToExileCast(state, object.id);
  }
  // M201/M (zgłoszenie właściciela, CR 603.10 — last known information):
  // stary identyfikator znika ze `state.objects`, a odwołania do niego ŻYJĄ
  // dalej: cele czaru na stosie (Frightful Delusion kontruje cel PRZY
  // rozstrzygnięciu, ale sam zostaje na stosie do czasu odrzucenia karty),
  // wpisy logu, etykiety. Warstwa opisu pytała wtedy o obiekt, którego już
  // nie ma, i pokazywała „cel: ?” (klasa L29: fallback-znak zapytania to
  // wyciek, nie zabezpieczenie). Rejestr LKI jest zapisywany w JEDYNYM
  // choke poincie zmian stref, więc obejmuje każdą ścieżkę (kontra, śmierć,
  // wygnanie, bounce) bez wiedzy o karcie (ADR 0002).
  rememberLastKnownObject(state, object);
  // Załączniki wskazujące odchodzący obiekt rozłączają się od razu —
  // attachedTo nigdy nie wskazuje obiektu spoza pola bitwy (inwariant).
  // Polityki zależą od rodziny: bestow znów jest stworem (CR 702.103f),
  // equipment zostaje odłączony (CR 704.5n), czysta aura idzie do grobu
  // (CR 704.5m) — detale w attachments.js.
  if (object.zone === 'battlefield') detachAttachmentsFromHost(state, objectId);
  // Animacje z linkiem (Skilled Animator: „as long as this creature remains
  // on the battlefield") kończą się, gdy ŹRÓDŁO opuszcza pole bitwy — cofamy
  // animację celu (root cause: trwałość efektu zależy od strefy źródła,
  // więc naprawiamy ją w jedynym choke poincie zmian stref). To samo
  // dotyczy kosztów/efektów wygnań, poświęceń i zniszczeń — wszystkie
  // przechodzą przez moveObjectDirectly.
  if (object.zone === 'battlefield' && toZone !== 'battlefield') {
    const links = state.linkedAnimations ?? [];
    if (links.length > 0) {
      const remaining = links.filter((entry) => entry.sourceId !== objectId);
      const revertedTargets = new Set();
      for (const entry of links) {
        if (entry.sourceId !== objectId) continue;
        revertedTargets.add(entry.targetId);
      }
      state.linkedAnimations = remaining;
      for (const targetId of revertedTargets) {
        const target = state.objects.get(targetId);
        if (!target || target.zone !== 'battlefield' || !target.originalBeforeAnimation) continue;
        const effects = animationEffectsOf(target);
        let reverted;
        if (effects) {
          // W-10/W-11 (Etap F/5, CR 611.2): kończy się TYLKO efekt tego
          // źródła — crew („until end of turn”) i animacja innego źródła
          // trwają, więc warstwę przeliczamy z pozostałych efektów.
          const lasting = effects.filter((effect) => effect.linkedSourceId !== objectId);
          if (lasting.length === effects.length) continue;
          reverted = Object.freeze({
            ...target,
            ...animationFieldsAfter(target, lasting),
            // A4: znacznik crew gaśnie wyłącznie z końcem animacji.
            ...(lasting.length === 0 ? { crewed: false } : {}),
          });
        } else {
          // Obiekt sprzed W-10 (warstwa bez listy efektów).
          const stillTargeted = remaining.some((entry) => entry.targetId === targetId);
          if (stillTargeted) continue;
          const original = target.originalBeforeAnimation;
          reverted = Object.freeze({
            ...target,
            kind: original.kind,
            types: original.types,
            subtypes: original.subtypes,
            power: original.power,
            toughness: original.toughness,
            originalBeforeAnimation: null,
            // A4: cofnięcie animacji gasi też znacznik crew (jak w cleanup).
            crewed: false,
          });
        }
        state.objects.set(targetId, reverted);
        // M201 (znalezisko #1, CR 506.4c): permanent, który przestał być
        // stworem, jest USUWANY Z WALKI. Bez tego `state.combat` wskazywał
        // nie-stwora i inwariant wywracał komendę wyjątkiem.
        if (reverted.kind !== 'creature') removeFromCombat(state, targetId);
        state.events.push(event('permanent_animation_ended', {
          objectId: targetId, cardId: reverted.cardId,
          sourceId: objectId, kind: reverted.kind,
        }));
        // M157/C3 (L46/M141-A w ścieżce linked): każda ścieżka kończąca
        // animację musi przeliczyć trwały warunek Station — inaczej spacecraft
        // z 9+ charge wraca do artefaktu po zejściu AnimatoRA mimo progu.
        syncStationKind(state, targetId);
      }
    }
  }
  assertStateInvariants(state);
  return moved;
}

/**
 * M110 (Willbender, CR 115.7): jeden cel wpisu stosu — niezależnie od tego,
 * czy to czar (chosenTargets), zdolność aktywowana (activatedEntry.targets)
 * czy triggerowana (triggerEntry.targets). Zwraca { targetId, spec } albo null,
 * gdy wpis nie ma DOKŁADNIE jednego celu.
 */
export function singleTargetOfStackEntry(object) {
  if (!object) return null;
  if (object.activatedEntry) {
    const targets = object.activatedEntry.targets ?? [];
    const spec = (object.activatedEntry.ability?.targets ?? [])[0];
    return targets.length === 1 && spec ? { targetId: targets[0], spec, kind: 'activated' } : null;
  }
  if (object.triggerEntry) {
    const targets = object.triggerEntry.targets ?? [];
    const spec = object.triggerEntry.ability?.trigger?.requiresTarget
      ?? (object.triggerEntry.ability?.targets ?? [])[0];
    return targets.length === 1 && spec ? { targetId: targets[0], spec, kind: 'trigger' } : null;
  }
  const chosen = object.chosenTargets ?? [];
  const spellSpec = (object.spell?.targets ?? [])[0];
  return chosen.length === 1 && spellSpec ? { targetId: chosen[0], spec: spellSpec, kind: 'spell' } : null;
}

// Rejestracja jedynego choke pointu zmian stref dla warstw leżących NIŻEJ
// w grafie importów (attachments.js) — patrz `mover.js`.
registerMover(moveObjectDirectly);
