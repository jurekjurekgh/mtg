import { countedEffectValue } from './effect-values.js';
import { isBattle, battleDefenseDelta } from './battles.js';
import { destroyPermanents } from './destruction.js';
import { event } from '../protocol/types.js';
import { spellExitZone, isCardObject } from './zones.js';
import { blockingRequirementCount, hasCreatureType, hasCreatureTypeCardInGraveyard, hasTemporaryCantBlock, matchesSubtypeQualifier, preventDamageWithShieldCounter, preventDamageByRemovingCounters, basicLandTypeCount, instantSorceryGraveyardCount, isPlaneswalker, removeLoyaltyForDamage, untapByEffect, allGraveyardsCardTypeCount, animatePermanentUntilEndOfTurn, deathZoneFor, detainUntilYourNextTurn, effectiveAbilities, effectiveColors, effectiveKeywords, effectivePower, effectiveToughness, effectiveSubtypes, goadUntilNextTurn, grantAbilitiesUntilEndOfTurn, grantAbilitiesUntilSourceCastFromExile, grantBasicLandTypeUntilEndOfTurn, grantKeywordsUntilEndOfTurn, isDamagePrevented, isProtectedFromSource, markDamage, modifyStats, preventDamageTo, replaceObject, turnFaceUp , markDealtDamageThisTurn, transformedCharacteristics, transformInPlaceFields, mergedAnimationLayer, untapObject, tapObject, entersUntappedOverride, entersTappedNow } from './permanents.js';
import { CARD_TYPES } from './permanents.js';
import { addCounter, hasCounter, removeCounter } from './counters.js';
import { riotCountOf, queueRiotEntry, validRiotChoices, applyRiotOnEntry, riotForEffectEntry } from './riot.js';
import { addPoisonCounters, changeLife, recordCardDrawn, startEnginesFor, addEnergyCounters, addRadCounters, removeRadCounters } from './players.js';
import { spendMana, addMana, producibleMana, faceDownAbilities, countColorsOfManaSpent } from './resources.js';
import { countGraveyardCardsOfType, countGraveyardCardTypes } from './graveyard-types.js';
import { impulseWindowFields, stampImpulseWindow } from './impulse-window.js';
import { getSourceForObject, hasPotentialManaAbility, colorsProducibleBySubtype } from './mana-sources.js';
import { moveObjectDirectly, removeFromCombat, singleTargetOfStackEntry } from './objects.js';
import { tryRegenerate } from './state-based.js';
import { createBattlefieldToken, elseEffectSummary, nextCopyNumber, nextFaceDownCopyNumber, TREASURE_TOKEN_EFFECT } from './tokens.js';

import { effectiveProtectionFromColors } from './attachments.js';
import { shuffle } from './shuffle.js';
import { nextTimestamp } from './timestamps.js';
import { createGameObject, copyManaValueOf } from './identity.js';
import { LINKED_EXILE_CAST_DURATION, linkedExileCastPermission } from './linked-exile-cast.js';
import { attachAuraToCreature, attachAuraToPlayer, attachEquipmentToCreature, detachAttachmentsFromHost, isLegalAuraHost, legalAuraHosts } from './attachments.js';
import { attackersAgainstPlayer } from './combat.js';

/**
 * Loch „Undercity" (komponent inicjatywy, CR 727; karta „Undercity //
 * The Initiative" z CLB — w legacy aplikacji karta specjalna 990006).
 *
 * Venture wchodzi do pokoju i WYKONUJE jego efekt (M24 — pełna mechanika,
 * decyzja właściciela 2026-08-03). Pokoje z „target creature"/„target
 * player"/wyborem stwora z odsłoniętych kart kolejkują REALNY wybór celu
 * dla właściciela decyzji (komenda resolve_room_target — jak scry/backup);
 * boty odpowiadają deterministycznie. Lost Well daje scry 2 — blokującą
 * decyzję resolve_scry jak przy Prismari Campus.
 */
export const UNDERCITY_ROOMS = Object.freeze([
  // 1. Secret Entrance — szukaj Basic Land do ręki, tasuj.
  Object.freeze({ name: 'Secret Entrance', effects: Object.freeze([Object.freeze({ type: 'search_library_to_hand', qualifier: { types: ['Basic', 'Land'] } })]), leadsTo: Object.freeze(['Forge', 'Lost Well']) }),
  // 2. Forge — dwa liczniki +1/+1 na docelowym stworze (wybór celu).
  Object.freeze({ name: 'Forge', effects: Object.freeze([Object.freeze({ type: 'add_counter', counter: '+1/+1', amount: 2, target: 'creature' })]), leadsTo: Object.freeze(['Trap!', 'Arena']) }),
  // 3. Lost Well — scry 2 (blokująca decyzja gracza).
  Object.freeze({ name: 'Lost Well', effects: Object.freeze([Object.freeze({ type: 'scry', amount: 2 })]), leadsTo: Object.freeze(['Arena', 'Stash']) }),
  // 4. Trap! — docelowy gracz traci 5 życia (wybór celu).
  Object.freeze({ name: 'Trap!', effects: Object.freeze([Object.freeze({ type: 'lose_life', amount: 5, target: 'player' })]), leadsTo: Object.freeze(['Archives']) }),
  // 5. Arena — goad docelowego stwora (musi atakować do końca tury; wybór celu).
  Object.freeze({ name: 'Arena', effects: Object.freeze([Object.freeze({ type: 'goad', target: 'creature' })]), leadsTo: Object.freeze(['Archives', 'Catacombs']) }),
  // 6. Stash — token Treasure („{T}, Sacrifice this artifact: Add one mana of
  //    any color”). Współdzielony deskryptor Skarba (audyt PR #93) — patrz
  //    `TREASURE_TOKEN_EFFECT` w tokens.js.
  Object.freeze({ name: 'Stash', effects: Object.freeze([TREASURE_TOKEN_EFFECT]), leadsTo: Object.freeze(['Catacombs']) }),
  // 7. Archives — dobierz kartę.
  Object.freeze({ name: 'Archives', effects: Object.freeze([Object.freeze({ type: 'draw_cards', amount: 1 })]), leadsTo: Object.freeze(['Throne of the Dead Three']) }),
  // 8. Catacombs — 4/1 czarny Skeleton z menace.
  Object.freeze({ name: 'Catacombs', effects: Object.freeze([Object.freeze({ type: 'create_token', cardId: 'token_skeleton', name: 'Skeleton', kind: 'creature', power: 4, toughness: 1, colors: ['B'], types: ['Creature'], subtypes: ['Skeleton'], keywords: ['menace'] })]), leadsTo: Object.freeze(['Throne of the Dead Three']) }),
  // 9. Throne of the Dead Three — odsłoń 10 kart, połóż STWORA SPOŚRÓD NICH
  //    (wybór celu) z 3× +1/+1 i hexproof do twojej następnej tury, tasuj.
  Object.freeze({ name: 'Throne of the Dead Three', effects: Object.freeze([Object.freeze({ type: 'reveal_top_put_creature', amount: 10, counters: '+1/+1', countersAmount: 3, hexproofUntilNextTurn: true })]), leadsTo: Object.freeze([]) }),
]);

/**
 * Polski opis efektu pokoju lochu dla etykiet UI — zgłoszenie „J. Undercity”
 * (uwaga właściciela 2026-11-07): KAŻDA etykieta wyboru i działania pokoju
 * musi nazywać POKÓJ i jego EFEKT (dotąd modal pokazywał „Wybierz: Cel
 * pokoju lochu”, czyli ani o który pokój chodzi, ani co wybór zrobi).
 * Tekst wyprowadzamy z DANYCH UNDERCITY_ROOMS (L41 — jedno źródło: nowy
 * pokój nie może zostać z osobną, cicho rozjechaną kopią opisu); nieznany
 * deskryptor spada na typ efektu, więc opis nigdy nie jest pusty.
 */
export function undercityRoomEffectText(roomName) {
  const room = UNDERCITY_ROOMS.find((entry) => entry.name === roomName);
  if (!room) return 'efekt pokoju lochu';
  return room.effects.map(describeRoomEffectForUi).join('; ');
}

/** Opis JEDNEGO deskryptora efektu pokoju (dane → tekst, bez ręcznej kopii). */
function describeRoomEffectForUi(effect) {
  const amount = effect.amount ?? 1;
  switch (effect.type) {
    case 'search_library_to_hand':
      return 'znajdź ląd podstawowy do ręki i przetasuj';
    case 'add_counter':
      return `${amount} ${polishPluralOf(amount, 'licznik', 'liczniki', 'liczników')} +1/+1 na wybranym stworze`;
    case 'scry':
      return `scry ${amount}`;
    case 'lose_life':
      return `wybrany gracz traci ${amount} ${amount === 1 ? 'punkt' : 'punktów'} życia`;
    case 'goad':
      return 'wybrany stwór musi atakować do końca tury (goad)';
    case 'draw_cards':
      return `dobierz ${amount} ${polishPluralOf(amount, 'kartę', 'karty', 'kart')}`;
    case 'create_token': {
      const pt = effect.power != null && effect.toughness != null ? ` ${effect.power}/${effect.toughness}` : '';
      const keywords = effect.keywords ?? [];
      const kw = keywords.length > 0 ? ` z ${keywords.join(' i ')}` : '';
      return `stwórz token ${effect.name ?? 'Skarb'}${pt}${kw}`;
    }
    case 'reveal_top_put_creature':
      return `odsłoń ${amount} ${polishPluralOf(amount, 'kartę', 'karty', 'kart')}, stwór spośród nich`
        + ` z ${effect.countersAmount ?? 1} ${polishPluralOf(effect.countersAmount ?? 1, 'licznikiem', 'licznikami', 'licznikami')} +1/+1`
        + (effect.hexproofUntilNextTurn ? ' i hexproof do twojej następnej tury' : '');
    default:
      return String(effect.type).replaceAll('_', ' ');
  }
}

/** Polska odmiana liczebnika (1 kartę, 2 karty, 5 kart) — helper opisów pokoi. */
function polishPluralOf(n, one, few, many) {
  if (n === 1) return one;
  const last = n % 10;
  const last2 = n % 100;
  if (last >= 2 && last <= 4 && (last2 < 12 || last2 > 14)) return few;
  return many;
}

/** Wirtualne źródło efektów lochu (nie jest obiektem w strefie — jak emblem). */
/** Karta-ląd (kind albo typ) — jedno miejsce prawdy dla efektów-reanimacji. */
function isLandCard(object) {
  return object?.kind === 'land' || (object?.types ?? []).includes('Land');
}

function dungeonSource(playerId) {
  return { id: `dungeon-${playerId}`, controllerId: playerId, cardId: 'undercity', kind: 'card' };
}

/**
 * Kolejkuje realny wybór celu pokoju (M24, decyzja właściciela 2026-08-03):
 * właściciel decyzji (gracz venture) wybiera z legalnych celów komendą
 * resolve_room_target; boty odpowiadają deterministycznie. Kolejka działa
 * jak pendingBackups — po jednej decyzji naraz, z priorytetem u wybierającego.
 */
function queueRoomTarget(state, playerId, entry) {
  state.pendingRoomTargets.push({
    playerId,
    room: entry.room,
    roomName: entry.roomName,
    kind: entry.kind,        // 'creature' | 'player' | 'revealed_creature'
    effectType: entry.effectType,
    params: entry.params ?? {},
    candidateIds: entry.candidateIds,
    // Dla revealed_creature (Throne): odsłonięte karty są jawne właścicielowi
    // decyzji — niesiemy ich mini-dane (id, cardId, P/T) do PlayerView.
    cards: entry.cards ?? null,
    restorePriorityTo: state.turn.priorityPlayerId,
  });
  state.events.push(event('room_target_required', {
    playerId, room: entry.room, roomName: entry.roomName,
    kind: entry.kind, effectType: entry.effectType,
    count: entry.candidateIds.length,
  }));
  // Jak scry/surveil: priorytet przechodzi na wybierającego, żeby pętla
  // symulacji/sesji zapytała właściwego gracza.
  state.turn.priorityPlayerId = playerId;
}

/** Tasowanie własnej biblioteki seedem (wspólne dla efektów lochu). */
function shuffleOwnLibrary(state, ownerId) {
  const own = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === ownerId);
  const shuffled = shuffle(own, state.seed + state.objectSequence);
  let cursor = 0;
  state.zones.library = state.zones.library.map((id) => {
    if (state.objects.get(id)?.controllerId !== ownerId) return id;
    const replacement = shuffled[cursor];
    cursor += 1;
    return replacement;
  });
}

/** Położenie wybranego stwora Throne: pole bitwy + liczniki + hexproof + tasowanie. */
function thronePutChosenCreature(state, pending, targetId, riotChoices = null) {
  const ownerId = pending.playerId;
  const object = state.objects.get(targetId);
  if (!object || object.zone !== 'library' || object.controllerId !== ownerId) {
    throw new Error('Wybrany stwór nie jest już w bibliotece');
  }
  const newId = `permanent-${state.objectSequence++}`;
  const moved = moveObjectDirectly(state, targetId, 'battlefield', newId);
  const permanent = Object.freeze({
    ...moved,
    summoningSickness: true,
    // „It gains hexproof until your next turn" — trwa do początku NASTĘPNEJ
    // tury kontrolera (turę przeciwnika + swoją do początku).
    hexproofUntilTurn: state.turn.number + 2,
  });
  state.objects.set(newId, permanent);
  applyRiotOnEntry(state, newId, riotChoices, targetId);
  // Liczniki z wyboru riot, druku i samego pokoju już są częścią WEJŚCIA.
  applyEnterCounters(state, newId);
  addCounter(state, newId, pending.params.counters ?? '+1/+1', pending.params.countersAmount ?? 3);
  const entered = state.objects.get(newId);
  state.events.push(event('object_moved', { fromId: targetId, object: entered, fromZone: 'library', toZone: 'battlefield' }));
  state.events.push(event('permanent_entered_battlefield', {
    fromId: targetId, objectId: newId, object: entered, cardId: permanent.cardId,
    controllerId: ownerId, revealedTop: true,
  }));
  state.events.push(event('hexproof_granted', {
    objectId: newId, cardId: permanent.cardId, untilTurn: state.turn.number + 2,
  }));
  shuffleOwnLibrary(state, ownerId);
  state.events.push(event('library_searched', {
    playerId: ownerId, foundCardId: permanent.cardId, destination: 'battlefield',
    shuffled: true, revealTop: pending.params.amount ?? 10,
  }));
}

/**
 * Manifest (CR 701.40a): przenosi kartę z biblioteki na pole bitwy jako
 * face-down stwór 2/2 bez nazwy/typów/kosztu (jak morph face-down, CR 702.37c
 * i 708.2). Zapisuje `faceDownOriginal` (cechy karty) i `manifestReady` — jeśli
 * karta jest kartą STWORA, można ją obrócić twarzą do góry za jej koszt many
 * (CR 701.40b, `turnFaceUp`). Generyczne, bez nazw kart (ADR 0002).
 *
 * M333 (F6c, dokończenie rodziny z audytu PR #102): `faceDownCause: 'manifest'`.
 * Ruling WotC 2024-02-02 dla cloaka wymaga, żeby zakryte permanenty dało się
 * rozróżniać PO PRZYCZYNIE zakrycia (disguise / cloak / manifest / morph) —
 * dopóki pole nosił tylko cloak, przeciwnik czytał „(Morph)" o zmanifestowanym
 * 2/2, czyli etykietę inną niż F6 naprawił dla cloaka. Tożsamość karty zostaje
 * ukryta (CR 708.2a); jawny jest wyłącznie mechanizm.
 */
export function manifestCardFaceDown(state, cardObjectId, controllerId) {
  const card = state.objects.get(cardObjectId);
  if (!card) return null;
  const isCreatureCard = card.kind === 'creature' || (card.types ?? []).includes('Creature');
  const newId = `permanent-${state.objectSequence++}`;
  const moved = moveObjectDirectly(state, cardObjectId, 'battlefield', newId);
  const manifested = Object.freeze({
    ...moved,
    faceDown: true,
    faceDownCause: 'manifest',
    summoningSickness: true,
    tapped: false,
    kind: 'creature',
    power: 2,
    toughness: 2,
    // CR 708.2 — face-down bez cech karty; oryginał chowamy do obrotu.
    // M333: ward też jest cechą karty — zakryty permanent nie ma zdolności,
    // a `wardAmountOf` w gałęzi face-down czyta wprost `object.ward` (patrz
    // permanents.js), więc bez wyzerowania zmanifestowany stwór z drukowanym
    // wardem miałby ward pod zakryciem. Wraca z migawki w `turnFaceUp`.
    ward: null,
    colors: [],
    subtypes: [],
    types: ['Creature'],
    keywords: [],
    manaCost: 0,
    cardName: null,
    // M340/F2, CR 701.40c: manifest zachowuje również procedurę morpha,
    // tak jak cloak i rzut face-down. Nie są to drukowane zdolności 2/2.
    abilities: faceDownAbilities(card),
    originalAbilities: card.abilities ?? [],
    faceDownOriginal: Object.freeze({
      kind: card.kind ?? null,
      colors: Object.freeze([...(card.colors ?? [])]),
      subtypes: Object.freeze([...(card.subtypes ?? [])]),
      types: Object.freeze([...(card.types ?? [])]),
      keywords: Object.freeze([...(card.keywords ?? [])]),
      manaCost: card.manaCost ?? 0,
      cardName: card.cardName ?? null,
      ward: card.ward ?? null,
      // M334 (zmierzone testem bota M334/A): manifest — w przeciwieństwie do
      // rzutu morphem — NADPISUJE power/toughness obiektu na 2/2 (patrz wyżej),
      // więc obrót musi mieć skąd je wziąć. CR 701.40b: „the effect defining its
      // characteristics while it was face down ends, and it regains its normal
      // characteristics" — zmanifestowany 6/5 po obrocie jest 6/5, nie 2/2.
      // Bez migawki `turnFaceUp` brał P/T z już nadpisanego obiektu (dokładnie
      // ten błąd co u cloaka w M315, naprawiony tam dla 701.58b).
      power: card.power ?? null,
      toughness: card.toughness ?? null,
    }),
    // „Turn it face up any time for its mana cost if it's a creature card":
    // koszt obrotu = koszt many karty; tylko dla kart stworów (CR 701.40b).
    manifestReady: isCreatureCard,
    manifestTurnUpCost: isCreatureCard ? (card.manaCost ?? 0) : null,
  });
  state.objects.set(newId, manifested);
  state.events.push(event('object_moved', {
    fromId: cardObjectId, object: manifested, fromZone: 'library', toZone: 'battlefield', manifested: true,
  }));
  return newId;
}

/**
 * Wykonuje WYBRANY cel pokoju (komenda resolve_room_target, game-state.js).
 * Zwraca zdarzenia zakończonego wyboru (dopisane do state.events).
 */
export function applyRoomTargetChoice(state, pending, targetId, riotChoices = null) {
  const chosenCardId = pending.kind === 'revealed_creature' ? state.objects.get(targetId)?.cardId ?? null : null;
  if (pending.kind === 'revealed_creature' && riotChoices === null
    && queueRiotEntry(state, state.objects.get(targetId), {
      entryKind: 'room_target', fromZone: 'library', playerId: pending.playerId,
      roomTargetPending: pending, restorePriorityTo: pending.restorePriorityTo,
    })) return null;
  if (pending.kind === 'player') {
    changeLife(state, targetId, -(pending.params.amount ?? 5));
  } else if (pending.kind === 'creature') {
    const source = dungeonSource(pending.playerId);
    if (pending.effectType === 'goad') {
      goadUntilNextTurn(state, targetId, pending.playerId);
    } else {
      applyEffect(state, { type: 'add_counter', counter: '+1/+1', amount: pending.params.amount ?? 2 }, source, [targetId]);
    }
  } else if (pending.kind === 'revealed_creature') {
    thronePutChosenCreature(state, pending, targetId, riotChoices);
  } else {
    throw new Error(`Nieznany rodzaj celu pokoju: ${pending.kind}`);
  }
  const resolved = event('room_target_resolved', {
    playerId: pending.playerId, room: pending.room, roomName: pending.roomName,
    targetId, kind: pending.kind,
    // Dla odsłoniętych kart lochu (Throne) niesiemy cardId — log/UI pokaże nazwę.
    cardId: chosenCardId,
  });
  state.events.push(resolved);
  return resolved;
}

/**
 * Wykonuje efekt pokoju. Pokoje bez celu wykonują się od razu; pokoje
 * z celem kolejkują WYBÓR dla właściciela decyzji (resolve_room_target).
 */
function executeRoomEffect(state, roomIndex, playerId) {
  const room = UNDERCITY_ROOMS[roomIndex - 1];
  const source = dungeonSource(playerId);
  for (const effect of room.effects) {
    if (effect.target === 'creature') {
      const candidates = state.zones.battlefield
        .map((id) => state.objects.get(id))
        .filter((object) => object && object.zone === 'battlefield' && object.kind === 'creature')
        .map((object) => object.id);
      if (candidates.length === 0) continue; // brak legalnego celu — efekt nie działa
      queueRoomTarget(state, playerId, {
        room: roomIndex, roomName: room.name, kind: 'creature',
        effectType: effect.type === 'goad' ? 'goad' : 'add_counter',
        params: { amount: effect.amount ?? 2 },
        candidateIds: candidates,
      });
      continue;
    }
    if (effect.target === 'player') {
      // Trap!: „target player" — legalni są obaj gracze (także siebie).
      queueRoomTarget(state, playerId, {
        room: roomIndex, roomName: room.name, kind: 'player',
        effectType: 'lose_life', params: { amount: effect.amount ?? 5 },
        candidateIds: state.players.map((player) => player.id),
      });
      continue;
    }
    if (effect.type === 'reveal_top_put_creature') {
      // Throne: najpierw odsłonięcie N kart, potem WYBÓR stwora spośród nich
      // (resolve_room_target), a tasowanie dopiero po położeniu („Then shuffle").
      const amount = effect.amount ?? 10;
      const seen = state.zones.library
        .filter((id) => state.objects.get(id)?.controllerId === playerId)
        .slice(0, amount);
      for (const id of seen) {
        state.events.push(event('card_revealed', {
          playerId, objectId: id, cardId: state.objects.get(id).cardId, revealTop: true,
        }));
      }
      const creatures = seen.filter((id) => state.objects.get(id)?.kind === 'creature');
      if (creatures.length === 0) {
        // Brak stwora wśród odsłoniętych — tylko tasowanie.
        shuffleOwnLibrary(state, playerId);
        state.events.push(event('library_searched', {
          playerId, foundCardId: null, destination: 'battlefield', shuffled: true, revealTop: amount,
        }));
        continue;
      }
      queueRoomTarget(state, playerId, {
        room: roomIndex, roomName: room.name, kind: 'revealed_creature',
        effectType: 'throne',
        params: { amount, counters: effect.counters ?? '+1/+1', countersAmount: effect.countersAmount ?? 3 },
        candidateIds: creatures,
        cards: creatures.map((id) => {
          const object = state.objects.get(id);
          return {
            id, cardId: object.cardId, kind: object.kind,
            power: object.power, toughness: object.toughness, controllerId: object.controllerId,
          };
        }),
      });
      continue;
    }
    applyEffect(state, effect, source, []);
  }
}

/**
 * Wspólny przebieg „venture into the Undercity": gracz wchodzi do pierwszego
 * pokoju albo przechodzi do następnego; każdy pokój WYKONUJE swój efekt.
 * Po Throne of the Dead Three loch się kończy i dalsze venture nic nie robi.
 * Postęp jest jawny (event + stan w PlayerView) — kartę lochu renderuje stół.
 */
function roomIndexByName(name) {
  return UNDERCITY_ROOMS.findIndex((room) => room.name === name) + 1;
}

/** Czy pokój jest ostatni (brak dalszych ścieżek — „Throne of the Dead Three")? */
function isFinalRoom(roomIndex) {
  return (UNDERCITY_ROOMS[roomIndex - 1]?.leadsTo ?? []).length === 0;
}

/**
 * Batch 47 (CR 309.7): gracz UKOŃCZYŁ loch, gdy jego znacznik dotarł do
 * pokoju bez dalszych ścieżek. Undercity jest GRAFEM (M190/B), więc „ostatni
 * pokój" to nie „pokój numer 9", tylko taki, z którego nie ma wyjścia —
 * liczone z danych lochu, nie ze stałej.
 */
function hasCompletedDungeon(state, playerId) {
  const room = state.undercityProgress?.[playerId] ?? 0;
  return room > 0 && isFinalRoom(room);
}

/** Wchodzi do WSKAZANEGO pokoju: postęp, zdarzenie i efekt pokoju. */
function enterUndercityRoom(state, playerId, room) {
  state.undercityProgress = { ...state.undercityProgress, [playerId]: room };
  state.events.push(event('ventured_into_undercity', {
    playerId, room, roomName: UNDERCITY_ROOMS[room - 1].name, total: UNDERCITY_ROOMS.length,
    last: isFinalRoom(room),
  }));
  executeRoomEffect(state, room, playerId);
}

export function ventureIntoUndercityForTest(state, playerId) {
  return ventureIntoUndercity(state, playerId);
}

/**
 * M190/B (zgłoszenie właściciela): Undercity to GRAF, nie lista 1..9.
 * Oracle (Scryfall tclb/20) daje przy każdym pokoju klauzulę „(Leads to: …)",
 * a CR 309.4 mówi, że gracz wybiera następny pokój spośród wskazanych
 * strzałkami. Wcześniej silnik robił `current + 1`, czyli jedną sztywną
 * trasę przez wszystkie dziewięć pokoi — gracza „przenosiło" do Forge bez
 * pytania, a loch nigdy nie kończył się po 4–5 pokojach, jak powinien.
 *
 * Wybór jest blokującą decyzją (`pendingUndercityRoute`), jak każda inna
 * decyzja gracza; przy JEDNEJ możliwej ścieżce nie pytamy (spójnie z resztą
 * silnika — brak realnego wyboru nie zatrzymuje gry).
 */
function ventureIntoUndercity(state, playerId) {
  const current = state.undercityProgress[playerId] ?? 0;
  if (current === 0) {
    enterUndercityRoom(state, playerId, 1);
    return;
  }
  if (isFinalRoom(current)) return; // loch ukończony (CR 309.5)
  const nextRooms = (UNDERCITY_ROOMS[current - 1]?.leadsTo ?? [])
    .map((name) => ({ name, room: roomIndexByName(name) }))
    .filter((entry) => entry.room > 0);
  if (nextRooms.length === 0) return;
  if (nextRooms.length === 1) {
    enterUndercityRoom(state, playerId, nextRooms[0].room);
    return;
  }
  state.pendingUndercityRoute = {
    playerId,
    fromRoom: current,
    fromRoomName: UNDERCITY_ROOMS[current - 1].name,
    candidates: nextRooms,
    restorePriorityTo: state.turn.priorityPlayerId,
  };
  state.turn.priorityPlayerId = playerId;
  state.events.push(event('undercity_route_required', {
    playerId, fromRoom: current, fromRoomName: UNDERCITY_ROOMS[current - 1].name,
    candidates: nextRooms.map((entry) => ({ room: entry.room, roomName: entry.name })),
  }));
}

/** Domyka decyzję trasy — wywoływane przez komendę resolve_undercity_route. */
export function enterChosenUndercityRoom(state, playerId, room) {
  enterUndercityRoom(state, playerId, room);
}

/** Tasuje listę obiektów w exile i przenosi je na spód biblioteki właściciela. */
function shuffleAndPlaceOnBottom(state, ownerId, exileIds) {
  const shuffled = shuffle(exileIds, state.seed + state.objectSequence);
  for (const exileId of shuffled) {
    const libId = `library-${state.objectSequence++}`;
    moveObjectDirectly(state, exileId, 'library', libId);
  }
}

/**
 * Liczba landów o zadanym podtypie podstawowym (np. „Forest") kontrolowanych
 * przez gracza (Howl of the Night Pack: „for each Forest you control").
 * Uwzględnia tymczasową zmianę typu podstawowego landa (effectiveSubtypes —
 * Unstable Frontier) oraz land creatures (token Forest Dryad z typem Land).
 */
function countLandsWithSubtype(state, controllerId, subtype) {
  if (!subtype) return 0;
  let count = 0;
  for (const candidate of state.objects.values()) {
    if (candidate.zone !== 'battlefield' || candidate.controllerId !== controllerId) continue;
    const isLand = candidate.kind === 'land' || (candidate.types ?? []).includes('Land');
    if (!isLand) continue;
    if (effectiveSubtypes(candidate, state).includes(subtype)) count += 1;
  }
  return count;
}

function countArtifactsControlled(state, controllerId) {
  return [...state.objects.values()].filter((o) => o.zone === 'battlefield'
    && o.controllerId === controllerId
    && (o.kind === 'artifact' || (o.types ?? []).includes('Artifact'))).length;
}

/**
 * F (zgłoszenie właściciela 2026-10-08, Warmaker Gunship): JEDNO źródło kwoty
 * obrażeń dla ROZSTRZYGNIĘCIA efektu i dla OFERTY celu — bot musi widzieć tę
 * samą liczbę, którą rozstrzygnie silnik (L41). Bez tego wybór celu był ślepy:
 * gałąź triggera premiuje obrażenia śmiertelne (CR 704.5g), ale nie znała
 * kwoty dynamicznej („equal to the number of artifacts you control").
 * Warianty kwoty (jak przy rozstrzyganiu):
 *  - `artifacts_you_control` / `basic_land_types_you_control` — liczone z
 *    BIEGĄCEGO stanu (CR 608.2h), dlatego helper dostaje `state`,
 *  - `amountIfTargetHasCounter` — warunek na CELU (Bring Low), więc dostaje
 *    kandydata (`targetId`) i dla różnych celów daje różną kwotę,
 *  - `amountIfAddendum` — migawka rzutu (Batch60).
 */
/**
 * Batch 71 (Rumbling Rockslide): liczba LANDÓW pod kontrolą gracza — jedno
 * źródło (L41) dla rozstrzygania efektu (`resolveDamageAmount`) i dla wyceny
 * bota. Land-creature liczy się jako land (typ z linii typów, jak w
 * `basicLandTypeCount`).
 */
export function landsControlledBy(state, playerId) {
  if (!state || playerId == null) return 0;
  let count = 0;
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (!object || object.zone !== 'battlefield' || object.controllerId !== playerId) continue;
    if (object.kind === 'land' || (object.types ?? []).includes('Land')) count += 1;
  }
  return count;
}

/**
 * Batch 75 (Coordinated Maneuver): liczba STWORÓW pod kontrolą gracza — jedno
 * źródło (L41) dla rozstrzygania efektu (`resolveDamageAmount`) i dla wyceny
 * bota (`creaturesControlledInView`; L41: jedna reguła, dwie strony).
 * Creature-land liczy się jako stwór (typ z linii typów, jak w `landsControlledBy`).
 */
export function creaturesControlledBy(state, playerId) {
  if (!state || playerId == null) return 0;
  let count = 0;
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (!object || object.zone !== 'battlefield' || object.controllerId !== playerId) continue;
    if (object.kind === 'creature' || (object.types ?? []).includes('Creature')) count += 1;
  }
  return count;
}

export function resolveDamageAmount(state, effect, sourceObject, targetId = null, context = null) {
  // Batch 70 (Magma Pummeler): „it deals that much damage” — kwota z KONTEKSTU
  // zdarzenia (ile liczników zdjęto), nie z pola karty. Ten sam mechanizm co
  // `amountFromContext` liczników (jedno odczytanie dla oferty i efektu).
  if (effect?.amountFromContext && context && Number.isFinite(context[effect.amountFromContext])) {
    return context[effect.amountFromContext];
  }
  let amount = effect.amount;
  if (amount === 'artifacts_you_control') {
    amount = countArtifactsControlled(state, sourceObject?.controllerId);
  }
  if (amount === 'basic_land_types_you_control') {
    amount = basicLandTypeCount(
      state.zones.battlefield.map((id) => state.objects.get(id)),
      sourceObject?.controllerId,
      state,
    );
  }
  // Batch 71 (Rumbling Rockslide): „deals damage to target creature equal to
  // the number of lands you control." Liczba z chwili ROZSTRZYGANIA
  // (CR 608.2h — lądy wchodzące w oknie odpowiedzi się liczą), liczona tą
  // samą funkcją, którą czyta oferta/wycena bota (L41:
  // `landsControlledBy`, eksportowany niżej).
  if (amount === 'lands_you_control') {
    amount = landsControlledBy(state, sourceObject?.controllerId);
  }
  // Batch 75 (Coordinated Maneuver): „deals damage equal to the number of
  // creatures you control" — liczba z chwili ROZSTRZYGANIA (CR 608.2h), ta
  // sama funkcja, którą czyta oferta/wycena bota (L41: `creaturesControlledBy`).
  if (amount === 'creatures_you_control') {
    amount = creaturesControlledBy(state, sourceObject?.controllerId);
  }
  // Batch65 (Blitz of the Thunder-Raptor): „deals damage ... equal to the
  // number of instant and sorcery cards in your graveyard" — kwota liczona
  // przy ROZSTRZYGANIU (CR 608.2h). Ruling WotC 2020-04-17: sam Blitz jest
  // jeszcze na stosie i nie liczy się do tej liczby (strefa grobu go nie ma).
  if (amount === 'instants_and_sorceries_in_your_graveyard') {
    // PMSSB-60/F1: wspólny licznik z heurystyką bota (L41 — jedna reguła
    // liczenia, dwie strony: rozstrzyganie i wycena).
    amount = instantSorceryGraveyardCount(
      [...state.objects.values()].filter((object) => object.zone === 'graveyard'),
      sourceObject?.controllerId,
    );
  }
  // Zgłoszenie P (Converge — ability word, CR 207.2c): „deals X damage,
  // where X is the number of colors of mana spent to cast this spell” —
  // liczba zamrożona w chwili płatności (obiekty stosu/permanentu noszą
  // `manaColorsSpent`), więc helper oferty i rozstrzygnięcie widzą to samo.
  if (amount === 'colors_of_mana_spent') {
    amount = countColorsOfManaSpent(sourceObject?.manaColorsSpent);
  }
  // Batch 46 (Bring Low): „If that creature has a +1/+1 counter on it,
  // deals 5 damage instead." Warunek sprawdzamy przy ROZSTRZYGNIĘCIU
  // (CR 608.2) — licznik dołożony w oknie odpowiedzi podbija kwotę.
  const bonus = effect.amountIfTargetHasCounter;
  if (bonus && targetId != null) {
    const target = state.objects.get(targetId);
    if ((target?.counters?.[bonus.counter] ?? 0) > 0) amount = bonus.amount;
  }
  // Batch60 (Summary Judgment): „Addendum — ... it deals 5 damage instead."
  // Wariant „instead" na migawce rzutu (nie na bieżącej fazie — rozstrzygnięcie
  // może nastąpić później; ruling RNA 2024-01-12).
  if (effect.amountIfAddendum != null && sourceObject?.castDuringMainPhase) {
    amount = effect.amountIfAddendum;
  }
  // Batch 74 (Arrow Storm, Raid): wariant sprawdzany przy rozstrzyganiu
  // (CR 608.2h / ruling 2024-11-08: liczy się sam fakt zadeklarowania
  // atakującego w tej turze, nawet jeśli stwór opuścił pole bitwy).
  if (effect.amountIfRaid != null && state.playersAttackedThisTurn?.[sourceObject?.controllerId]) {
    amount = effect.amountIfRaid;
  }
  return amount;
}

/**
 * Audyt PR #183/F1: wspólna delta P/T efektu pump/buff dla JEDNEGO obiektu
 * (CR 107.1b). `source_power` to WYNIK EFEKTU, więc ujemna moc źródła daje
 * zero — nie wolno clampować samego `effectivePower` (ujemna moc permanentu
 * jest legalną cechą gry). Ruling Gruul Beastmaster, RNA 2019-01-25:
 * „If Gruul Beastmaster’s power is negative as its triggered ability
 * resolves, X is considered to be 0.” Ten sam resolver używa oferta celu
 * (game-state), żeby bot nie wyceniał innej kwoty niż silnik (L41).
 * Jawne liczby ujemne (debuff) i `permanent_count.multiplier` przechodzą
 * bez zmian — to nie jest obliczenie X z mocy źródła.
 */
export function resolvePumpDelta(value, state, sourceObject, fallback = 0) {
  const counted = countedEffectValue(value, state.zones.battlefield.map(id => state.objects.get(id)), sourceObject?.controllerId);
  if (counted != null) return counted;
  if (value === 'source_power') return Math.max(0, effectivePower(sourceObject, state) ?? 0);
  if (value === 'card_types_in_all_graveyards') return allGraveyardsCardTypeCount(state);
  return value ?? fallback;
}

/**
 * Zbiór stworów objętych masowym buffem „do końca tury" — ustalany W CHWILI
 * ROZSTRZYGNIĘCIA efektu (CR 611.2c: „the set of objects a continuous effect
 * affects is determined when that effect begins"). `opponent` przełącza między
 * „creatures you control" a „creatures your opponents control".
 */
function affectedCreatureIds(state, controllerId, opponent) {
  const ids = [];
  for (const id of state.zones.battlefield) {
    const object = state.objects.get(id);
    if (!object || object.zone !== 'battlefield' || object.kind !== 'creature') continue;
    const matches = opponent ? object.controllerId !== controllerId : object.controllerId === controllerId;
    if (matches) ids.push(id);
  }
  return ids;
}

/**
 * M106/Z1 (audyt stołu): masowy buff „do końca tury" (Hysterical Blindness
 * −4/−0, Turn the Tide, Angel of the Dawn +1/+1 i czujność, Jyoti dla land
 * creatures) był CAŁKOWICIE niewidoczny dla gracza — wpis lądował w
 * `state.untilEndOfTurnBuffs` (albo szedł przez modifyStats, wyciszony jako
 * szum), więc log i panel „Rozgrywka" pokazywały tylko „czar zostaje
 * rozstrzygnięty". Zdarzenie niesie zbiór dotkniętych obiektów (CR 611.2c —
 * ustalany przy rozstrzygnięciu), wartości modyfikacji i nadane keywordy.
 */
function emitMassBuff(state, sourceObject, { objectIds, power, toughness, keywords }, scope) {
  state.events.push(event('mass_stats_modified', {
    sourceId: sourceObject?.id ?? null,
    cardId: sourceObject?.cardId ?? null,
    playerId: sourceObject?.controllerId ?? null,
    scope,
    objectIds: [...(objectIds ?? [])],
    powerModifier: power ?? 0,
    toughnessModifier: toughness ?? 0,
    keywords: [...(keywords ?? [])],
  }));
}

export function drawPlayerCards(state, playerId, amount, source = 'effect') {
  // Ochrona kart wstrzymanych przez pending scry/surveil/explore/clash (jak
  // mill_cards): dobrać można dopiero kartę POZA przeglądanymi, inaczej karta
  // opuszcza bibliotekę i invariant pendingScry (karty muszą być w bibliotece)
  // się łamie. Pre-istniejący utajony błąd odsłonięty przez inne trajektorie.
  const protectedIds = new Set();
  if (state.pendingScry?.playerId === playerId) for (const id of state.pendingScry.objectIds) protectedIds.add(id);
  if (state.pendingSurveil?.playerId === playerId) for (const id of state.pendingSurveil.objectIds) protectedIds.add(id);
  if (state.pendingExplore?.playerId === playerId && state.pendingExplore.objectId) protectedIds.add(state.pendingExplore.objectId);
  if (state.pendingClash?.cards?.[playerId]) protectedIds.add(state.pendingClash.cards[playerId]);
  let drawn = 0;
  for (let i = 0; i < amount; i += 1) {
    const topId = state.zones.library.find((id) => {
      const object = state.objects.get(id);
      return object?.controllerId === playerId && !protectedIds.has(id);
    });
    if (!topId) break;
    const object = state.objects.get(topId);
    const newId = `drawn-${state.objectSequence++}`;
    state.zones.library = state.zones.library.filter((id) => id !== topId);
    state.zones.hand.push(newId);
    const drawnObj = Object.freeze({ ...object, id: newId, zone: 'hand' });
    state.objects.delete(topId);
    state.objects.set(newId, drawnObj);
    // A92/3: porządek dobrania stempluje choke point `recordCardDrawn`
    // (players.js) — dawny własny inkrement nie mówił nic o tym, KTÓRA to
    // karta w turze, więc triggery „druga karta” czytały licznik po fakcie.
    recordCardDrawn(state, playerId, { fromId: topId, object: drawnObj, source });
    drawn += 1;
  }
  // CR 704.5b: gracz, który MUSI dobrać więcej kart, niż ma w bibliotece,
  // dobiera pozostałe, a następnie PRZEGRYWA — ale przegrana jest AKCJĄ
  // STANOWĄ (CR 704), a nie natychmiastowym skutkiem efektu. Poprzednio gra
  // kończyła się tutaj, więc o wyniku decydowała KOLEJNOŚĆ przetwarzania:
  // „You and target opponent each draw two cards” (Strike a Deal) przy dwóch
  // pustych bibliotekach ogłaszało zwycięzcą tego, kto dobierał DRUGI —
  // tymczasem CR 104.4b mówi, że gdy wszyscy pozostali gracze przegrywają
  // jednocześnie, partia jest REMISEM. Ten sam błąd był już naprawiony dla
  // życia/trucizny w `runStateBasedActions`; ścieżka dobrania go nie miała.
  // Znacznik kasuje przebieg SBA (CR 704.5b: „since the last time state-based
  // actions were checked”).
  if (drawn < amount && state.status === 'active') {
    state.emptyLibraryDraw = { ...(state.emptyLibraryDraw ?? {}), [playerId]: true };
  }
}

/** Wspólna ścieżka obrażeń NIEcombat (czary, zdolności, triggery) — CR 615.6,
 *  614, 615, 702.15, 702.89 w pełnym wymiarze:
 *  - prewencja tarcz (Withstand — damageShields) ORAZ filtr „prevent all damage
 *    to ... this turn" (Ethersworn Shieldmage — filtr typów dla permanentów);
 *  - zdarzenie damage_dealt niesie kwotę FAKTYCZNIE ZADANĄ (po prewencji) —
 *    „zapobiegnięte obrażenia nie są zadane" (CR 615.6); triggery czytające
 *    ev.amount (delirium Fear of Burning Alive: „deals that much damage")
 *    dostają właściwą kwotę zamiast kwoty sprzed prewencji;
 *  - infect: do gracza → poison, do stwora → -1/-1 (po prewencji — CR 702.90);
 *  - lifelink źródła: zysk życia = obrażenia zadane (CR 702.15 — dotyczy
 *    WSZYSTKICH obrażeń, także niecombat).
 *  Zwraca kwotę zadaną (0, gdy w pełni zapobiegnięta).
 */
export function dealNonCombatDamage(state, sourceObject, targetId, rawAmount, { cantBePrevented = false } = {}) {
  if (!Number.isInteger(rawAmount) || rawAmount < 0) throw new RangeError('Obrażenia muszą być nieujemne');
  const targetIsPlayer = state.players.some((player) => player.id === targetId);
  const targetObject = targetIsPlayer ? null : state.objects.get(targetId);
  // =========================================================================
  // M133 (CR 608.2b) — cel, którego JUŻ NIE MA na polu bitwy, to FIZZLE, a nie
  // awaria silnika.
  //
  // Objaw: `Error: Nieprawidłowy cel obrażeń` wywalał CAŁY benchmark (crash
  // procesu, nie przegrana partia). Ujawniło się to dopiero przy szerszej
  // próbce (16 seedów) po zmianie składu talii w M132 — sam błąd był w kodzie
  // od dawna, talie tylko zmieniły rozdania. Ścieżka: zdolność aktywowana
  // z obrażeniami leży na stosie, cel ginie wcześniej (inne obrażenia, SBA,
  // poświęcenie), a przy rozstrzyganiu `markDamage` dostaje obiekt spoza
  // pola bitwy i rzuca wyjątek.
  //
  // Reguła: „Jeśli wszystkie cele są nielegalne, czar/zdolność nie
  // rozstrzyga się" — skutek ma po prostu nie nastąpić. Zwracamy 0 zadanych
  // obrażeń i zostawiamy ślad w strumieniu zdarzeń, żeby UI i testy widziały
  // POWÓD (lekcja L24: brak zdarzenia = brak skutku dla reszty systemu).
  // =========================================================================
  if (!targetIsPlayer && (!targetObject || targetObject.zone !== 'battlefield')) {
    state.events.push(event('damage_fizzled', {
      source: sourceObject?.id ?? null,
      target: targetId,
      amount: rawAmount,
      sourceCardId: sourceObject?.cardId ?? null,
      reason: 'target_left_battlefield',
    }));
    return 0;
  }
  // Protection (CR 702.16e) + prewencje (CR 615.1): jeśli obrażenia nie
  // mogą być zapobiegnięte (`cantBePrevented`), żadna prewencja ani tarcza
  // (w tym protection i shield counter) nie działa i NIE jest zużywana.
  if (!cantBePrevented && !targetIsPlayer && rawAmount > 0 && targetObject) {
    // M109 (CR 702.16a): ochrona przed JAKOŚCIĄ źródła (Spare from Evil —
    // „protection from non-Human creatures").
    if (isProtectedFromSource(state, targetObject, sourceObject)) {
      state.events.push(event('damage_prevented', {
        objectId: targetId, amount: rawAmount, cardId: targetObject.cardId, protection: true,
      }));
      return 0;
    }
    const protColors = effectiveProtectionFromColors(state, targetObject);
    if (protColors.length > 0) {
      const srcColors = effectiveColors(sourceObject);
      if (srcColors.some(c => protColors.includes(c))) {
        state.events.push(event('damage_prevented', {
          objectId: targetId, amount: rawAmount, cardId: targetObject.cardId, protection: true,
        }));
        return 0;
      }
    }
  }
  // Filtr „prevent all damage to ... this turn" dotyczy permanentów (stworów
  // o zadanych typach); gracz nie jest objęty filtrem typów.
  const filterPrevented = !cantBePrevented && !targetIsPlayer && rawAmount > 0 && isDamagePrevented(state, targetObject)
    ? rawAmount : 0;
  if (filterPrevented > 0) {
    // Zdarzenie jak przy tarczach — strumień informuje o skasowanych obrażeniach.
    state.events.push(event('damage_prevented', {
      objectId: targetId, amount: filterPrevented, cardId: targetObject?.cardId ?? null,
    }));
  }
  const shieldPrevented = cantBePrevented ? 0 : preventDamageTo(state, targetId, rawAmount - filterPrevented);
  // Licznik shield zastępuje OBRAŻENIA, a nie tylko ich zaznaczenie.
  // Musi zadziałać przed damage_dealt, infect, deathtouch i lifelink.
  const remainder = rawAmount - filterPrevented - shieldPrevented;
  const counterPrevented = (cantBePrevented || targetIsPlayer) ? 0
    : preventDamageWithShieldCounter(state, targetId, remainder);
  // Batch 70 (Magma Pummeler): licznik zamiast obrażeń — kolejny efekt
  // zastępujący w łańcuchu prewencji (CR 615.1a: efekt prewencji; kolejność
  // nakładania efektów zastępujących wybiera gracz — CR 616.1;
  // tarcza licznikowa jest efektem tego samego obiektu, więc stosujemy ją
  // pierwszą, jak dotąd).
  const removalPrevented = (cantBePrevented || targetIsPlayer) ? 0
    : preventDamageByRemovingCounters(state, targetId, remainder - counterPrevented);
  const dealt = remainder - counterPrevented - removalPrevented;
  state.events.push(event('damage_dealt', {
    source: sourceObject.id, target: targetId, amount: dealt, combat: false,
    sourceCardId: sourceObject.cardId ?? null,
    targetCardId: targetIsPlayer ? null : (targetObject?.cardId ?? null),
    // M166/B (Enrage): LKI celu — trigger „is dealt damage" odpala również,
    // gdy stwór zginął w SBA tej samej komendy (CR 603.10 looks-back).
    ...(targetIsPlayer || !targetObject ? {} : { targetLki: Object.freeze({ ...targetObject }) }),
  }));
  if (dealt <= 0) return 0;
  if (effectiveKeywords(sourceObject, state).includes('infect') && (targetIsPlayer || targetObject?.kind === 'creature')) {
    if (targetIsPlayer) {
      addPoisonCounters(state, targetId, dealt);
    } else {
      removeLoyaltyForDamage(state, targetObject, dealt);
      addCounter(state, targetId, '-1/-1', dealt);
      markDealtDamageThisTurn(state, targetId, sourceObject.id);
    }
  } else if (targetIsPlayer) {
    changeLife(state, targetId, -dealt);
  } else {
    // Batch 59: źródło obrażeń jedzie do markDamage — bez niego para
    // {ofiara, źródło} nie powstawała dla obrażeń nie-bojowych (Kumano's
    // Blessing nie widziałaby obrażeń z fightu/efektów).
    markDamage(state, targetId, dealt, sourceObject.id, { cantBePrevented });
  }
  // Deathtouch (CR 702.2b): „Any amount of damage this deals to a creature is
  // enough to destroy it" — dotyczy WSZYSTKICH obrażeń, także niecombatowych
  // (fight, „deals damage equal to its power", triggery). Wcześniej oznaczenie
  // damagedByDeathtouch ustawiał wyłącznie combat.js — stwór 1/2 z deathtouch
  // zadający 1 obrażenie w fight nie zabijał 4/4 (SBA nie miała flagi, a
  // obrażenia < wytrzymałości). Prewencja/protection kasują obrażenia przed
  // oznaczeniem — CR 702.2b: bez zadanych obrażeń nie ma śmierci.
  if (targetObject?.kind === 'creature' && dealt > 0 && effectiveKeywords(sourceObject, state).includes('deathtouch')) {
    const current = state.objects.get(targetId);
    if (current && current.zone === 'battlefield') {
      state.objects.set(targetId, Object.freeze({ ...current, damagedByDeathtouch: true }));
    }
  }
  // Lifelink (CR 702.15): zysk życia równy obrażeniom ZADANYM (po prewencji).
  if (effectiveKeywords(sourceObject, state).includes('lifelink')) {
    changeLife(state, sourceObject.controllerId, dealt);
  }
  return dealt;
}

/**
 * M177/C (Sifter Wurm): reveal wierzchu biblioteki + życie równe mana value
 * odsłoniętej karty. Wspólne dla ścieżki natychmiastowej (scry bez blokady)
 * i po resolve_scry (game-state).
 */
export function revealTopGainLife(state, playerId, sourceCardId = null) {
  const topId = state.zones.library.find((id) => state.objects.get(id)?.controllerId === playerId);
  if (!topId) return;
  const top = state.objects.get(topId);
  state.events.push(event('card_revealed', {
    playerId, objectId: topId, cardId: top.cardId, fromLibraryTop: true, sourceCardId,
  }));
  const gained = top.manaCost ?? 0;
  if (gained > 0) changeLife(state, playerId, gained);
}

/** Czy karta pasuje do kwalifikatora jakości (types/subtypes/kind/minMV/name).
 *  Batch 71 (Vampire Hounds): ten sam predykat czyta teraz także KOSZT
 *  „Discard a creature card" — jedna reguła jakości karty, dwie strony
 *  (L41: wyszukiwanie w bibliotece i picker kosztu nie mogą się rozjechać).
 */
export function cardMatchesQualifier(object, qualifier) {
  if (!object || !qualifier) return true;
  // Batch 58/B6 (Prishe's Wanderings): „a basic land card or Town card" —
  // ALTERNATYWY kwalifikatora. Karta pasuje, gdy spełnia KTÓRĄKOLWIEK
  // z gałęzi (każda gałąź to pełny kwalifikator tej samej postaci, a ALBO
  // łączy się z pozostałymi polami jak dotąd — AND). Jedno miejsce prawdy dla
  // kandydatów (`queueSearchChoice`) i re-walidacji wyboru (resolve_search_choice).
  if ((qualifier.anyOf ?? []).length > 0
    && !qualifier.anyOf.some((branch) => cardMatchesQualifier(object, branch))) return false;
  const typeMatch = (qualifier.types ?? []).length === 0
    || (qualifier.types ?? []).every((type) => (object.types ?? []).includes(type));
  // M385: podtypy kwalifikatora czytamy z linii typów; changeling rozszerza
  // WYŁĄCZNIE typy stworów (CR 702.73a) — wspólny predykat (permanents.js).
  const subtypeMatch = matchesSubtypeQualifier(object, qualifier);
  const kindMatch = !qualifier.kind || object.kind === qualifier.kind;
  const minMv = qualifier.minManaValue;
  const mvOk = minMv == null || (object.manaCost ?? 0) >= minMv;
  // Batch 44 (Angel's Herald): „search ... for a card named Empyrial
  // Archangel" — kwalifikator po dokładnej nazwie karty (CR 701.23b;
  // kryterium jakości, więc fail to find pozostaje legalny).
  const nameOk = !qualifier.name || (object.cardName ?? object.name) === qualifier.name;
  return typeMatch && subtypeMatch && kindMatch && mvOk && nameOk;
}

/** Czy karta z biblioteki pasuje do kwalifikatora szukania (types/subtypes/kind/minMV). */
export function librarySearchMatches(object, qualifier, ownerId) {
  if (!object || object.controllerId !== ownerId || object.zone !== 'library') return false;
  return cardMatchesQualifier(object, qualifier);
}

/**
 * Batch 61/157 (Infectious Bloodlust): Oracle mówi „search your library for a
 * card named Infectious Bloodlust" — czyli o nazwie SAMEJ KARTY. Deskryptor
 * `qualifier.sameNameAsSource` rozwiązuje się przy kolejkowaniu z nazwy obiektu
 * źródła, więc w silniku nie ma literału żadnej nazwy (ADR 0002). Kryterium
 * nazwy pozostaje kryterium jakości, więc „fail to find" jest legalne
 * (CR 701.23b — tak samo jak przy wpisanej nazwie, Angel's Herald).
 */
function resolveSearchQualifier(qualifier, sourceObject) {
  if (!qualifier?.sameNameAsSource) return qualifier ?? {};
  const { sameNameAsSource, ...rest } = qualifier;
  const name = sourceObject?.cardName ?? sourceObject?.name ?? null;
  return name ? { ...rest, name } : rest;
}

/**
 * Temat 6 — „You may search your library for ..." (CR 701.23b): blokująca
 * decyzja gracza, KTÓRĄ kartę znaleźć (albo w ogóle nie szukać — fail to
 * find). Ruch karty + tasowanie wykonuje komenda resolve_search_choice.
 * Zwraca true (blokada), gdy są kandydaci; bez kandydatów automatycznie
 * tasuje (szukanie z pustym/niepasującym zbiorem to samo „search... shuffle").
 */
/**
 * Znalezisko A (2026-09-15, Cathartic Reunion przy dokładnie 2 kartach):
 * wymuszony discard CAŁOŚCI to nie decyzja — rozstrzyga się sam w tej samej
 * komendzie, bez pendingDiscardChoice, bez discard_choice_required (modala).
 * JEDEN predykat dla wszystkich miejsc kolejkowania (L41): auto wtedy i tylko
 * wtedy, gdy brak opcji rezygnacji (allowDecline — Nightsnare „If you don't"
 * to prawdziwy wybór nawet przy 1 karcie) i kandydatów jest tylu, ilu trzeba
 * (mniej niż wymagane przy efekcie = odrzuć wszystkie, jak min() w miejscach
 * kolejkowania). Kto wybiera, nie ma znaczenia (Toll of the Invasion,
 * mandatory, przy 1 karcie nielądowej też nie ma wyboru).
 */
export function shouldAutoDiscard({ count, candidateIds, allowDecline }) {
  return !allowDecline && (count ?? 0) > 0
    && (candidateIds ?? []).length > 0 && candidateIds.length <= count;
}

/**
 * Wspólne wykonanie odrzuceń (JEDNA implementacja, L41): używa jej resolver
 * resolve_discard_choice (game-state.js) ORAZ wszystkie ścieżki auto.
 * Dokładnie skutki ręcznego wyboru: madness do exile + kolejka M258,
 * reszta do grobu, eventy card_discarded, onCreatureDiscard (Scholar M67).
 * BEZ mutacji pending, BEZ priorytetu, BEZ kontynuacji (te należą do
 * wywołującego: koszt/efekt kontynuuje normalnie zamiast zawieszać).
 * Zwraca dopisane zdarzenia (wycinek strumienia od wejścia).
 */
export function discardCardsForced(state, { playerId, cardIds, purpose, sourceCardId, onCreatureDiscard, restorePriorityTo, destination = 'graveyard' }) {
  const before = state.events.length;
  if (destination !== 'graveyard' && destination !== 'exile') throw new RangeError(`Nieznany cel kart z ręki: ${destination}`);
  for (const cardId of cardIds) {
    const card = state.objects.get(cardId);
    // Batch 77/E3 (Aim for the Head: „Target opponent exiles two cards from
    // their hand"): ten sam wybór „N kart z własnej ręki" co discard, ale
    // to NIE jest odrzucenie. CR 701.9a: „To discard a card, move it from its
    // owner's hand to that player's graveyard."; CR 701.13a: „To exile an
    // object, move it to the exile zone from wherever it is." Dlatego bez
    // madness (CR 702.35a działa tylko przy odrzuceniu), bez `card_discarded`
    // (triggery „whenever … discards") i bez `onCreatureDiscard`. Karta
    // wygnana jawnie (CR 406.3) — log nazywa ją przez `exiledFromHand`.
    if (destination === 'exile') {
      const exileId = `exile-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, cardId, 'exile', exileId, { exiledBy: sourceCardId ?? null });
      state.events.push(event('object_moved', {
        fromId: cardId, object: moved, fromZone: 'hand', toZone: 'exile',
        exiledFromHand: true, playerId, sourceCardId: sourceCardId ?? null,
      }));
      continue;
    }
    // M158/Batch 39 (CR 702.35a): karta z Madness odrzucana jest do EXILE
    // (nie do grobu) z jednorazową decyzją: rzuć za koszt madness albo
    // przełóż do cmentarza.
    let moved = null;
    if (card.madness) {
      const exileId = `exile-${state.objectSequence++}`;
      // M262: madness to mechanika wygnania (CR 702.35) — badge „Wygnane: Madness".
      moved = moveObjectDirectly(state, cardId, 'exile', exileId, { exiledBy: 'madness' });
      state.objects.set(exileId, Object.freeze({ ...state.objects.get(exileId), madnessReady: true }));
      state.events.push(event('card_discarded', {
        playerId, fromId: cardId, objectId: exileId,
        cardId: moved.cardId, choice: true, purpose, toZone: 'exile', madness: true,
        sourceCardId: sourceCardId ?? null,
      }));
      // CR 702.35a/603.3: odrzucona karta tworzy trigger, który trafi
      // na stos po zakończeniu efektu/kosztu; decyzja dopiero przy jego
      // rozstrzygnięciu (queueMadnessTriggers w accepted).
      state.madnessQueue.push({
        playerId, objectId: exileId, cardId: moved.cardId,
        // Zachowujemy kontekst odrzucenia; po rozstrzygnięciu triggera
        // priorytet wraca do aktywnego gracza (CR 117.3b).
        restorePriorityTo: restorePriorityTo ?? state.turn.priorityPlayerId,
      });
    } else {
      const graveId = `grave-${state.objectSequence++}`;
      moved = moveObjectDirectly(state, cardId, 'graveyard', graveId);
      state.events.push(event('card_discarded', {
        playerId, fromId: cardId, objectId: graveId,
        cardId: moved.cardId, choice: true, purpose,
        sourceCardId: sourceCardId ?? null,
      }));
    }
    // M67 (Civilized Scholar): „If a creature card is discarded this way,
    // untap this creature, then transform it." — po odrzuceniu karty-stwora
    // wykonaj akcje zapisane w pending (odkręcenie + transform źródła).
    if (onCreatureDiscard && (moved.kind === 'creature' || (moved.types ?? []).includes('Creature'))) {
      const target = onCreatureDiscard;
      const source = state.objects.get(target.sourceId);
      if (source && source.zone === 'battlefield') {
        if (target.untap) {
          const updated = untapObject(state, target.sourceId, playerId);
          state.events.push(event('object_untapped', { objectId: target.sourceId, playerId }));
        }
        if (target.transform) {
          applyEffect(state, { type: 'transform' }, state.objects.get(target.sourceId), []);
        }
      }
    }
  }
  return state.events.slice(before);
}

/**
 * Batch 58/B6 (Prishe's Wanderings; ruling FIN 2025-06-06): zdarzenie
 * „reflexive" po PRZESZUKANIU biblioteki — jedno miejsce emisji dla obu
 * ścieżek szukania (inline bez kandydatów ORAZ decyzja resolve_search_choice),
 * żeby liczba zdarzeń nie zależała od tego, czy gracz miał co wybrać (L41).
 * `reflexiveAbility` to snapshot zdolności z chwili rozstrzygnięcia (LKI,
 * CR 603.10) — `processTriggers` odpala ją potem jak każdy refleks
 * (wzorzec `reflexive_discard`/`reflexive_sacrifice`).
 */
export function emitReflexiveSearch(state, pending, { found }) {
  if (!pending?.reflexiveEvent) return null;
  const ev = event(pending.reflexiveEvent, {
    playerId: pending.playerId,
    sourceId: pending.reflexiveSourceId ?? null,
    cardId: pending.sourceCardId ?? null,
    reflexiveAbility: pending.reflexiveAbility ?? null,
    found: Boolean(found),
  });
  state.events.push(ev);
  return ev;
}

export function queueSearchChoice(state, sourceObject, {
  qualifier, destination, entersTapped, destinations = null, chain = null,
  emitter = null, mandatory = false, reflexiveEvent = null,
  reflexiveAbility = null, playerId = null, revealFound = true, singleSearchChain = false,
}) {
  // Batch 66 (Cazur / Partner with): efektem może przeszukiwać TARGET PLAYER,
  // nie kontroler źródła. Jawny playerId jest generycznym właścicielem strefy
  // i decyzji; brak zachowuje wszystkie dotychczasowe „search your library”.
  // To pole napędza kandydatów, tasowanie, pending i ponowną walidację (L48).
  const ownerId = playerId ?? sourceObject.controllerId;
  if (!state.players.some((player) => player.id === ownerId)) return;
  const matches = (object) => librarySearchMatches(object, qualifier, ownerId);
  const candidateIds = state.zones.library.filter((id) => matches(state.objects.get(id)));
  if (candidateIds.length === 0) {
    // Brak pasujących kart — samo przeszukanie i tasowanie (fail to find).
    const own = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === ownerId);
    const shuffled = shuffle(own, state.seed + state.objectSequence);
    let cursor = 0;
    state.zones.library = state.zones.library.map((id) => {
      if (state.objects.get(id)?.controllerId !== ownerId) return id;
      const replacement = shuffled[cursor];
      cursor += 1;
      return replacement;
    });
    state.events.push(event('library_searched', {
      playerId: ownerId, foundCardId: null, destination, shuffled: true, qualifier,
    }));
    // Batch 58/B6: przeszukanie BEZ kandydatów to wciąż przeszukanie —
    // refleks odpala (zdolność wchodzi na stos już po rozstrzygnięciu czaru).
    emitReflexiveSearch(state, {
      playerId: ownerId, reflexiveSourceId: sourceObject.id,
      sourceCardId: sourceObject.cardId ?? null, reflexiveEvent, reflexiveAbility,
    }, { found: false });
    return;
  }
  state.pendingSearchChoice = {
    playerId: ownerId, qualifier, destination,
    // A1/A2 (Final Parting): pełna lista kandydatów do wizards UI
    // (analogiczna do pendingExploits.candidateIds) — potrzebna do budowy
    // listy kart w playerView (biblioteka w warstwie widoku jest ukryta
    // nawet dla właściciela, więc kandydatów nie da się odtworzyć z zones).
    candidateIds: [...candidateIds],
    // Caravan Vigil Morbid: gracz wybiera, czy znaleziony ląd ląduje w ręce
    // czy na pole bitwy („you may put it onto the battlefield instead of into
    // your hand"). destinations = dopuszczalne strefy; null = jedna.
    destinations: destinations ? [...destinations] : null,
    entersTapped, sourceCardId: sourceObject.cardId ?? null,
    revealFound, singleSearchChain,
    restorePriorityTo: state.turn.priorityPlayerId,
    // „Up to N" (Springbloom Druid): po udanym znalezieniu kolejkowana jest
    // kolejna decyzja (chain.remaining) — pełne 0/1/2 jako wybory gracza.
    chain: chain ? { ...chain } : null,
    // Emiter decyzji pośredniej z aktywacji (cycling/channel): po wyborze
    // handler resolve_search_choice emituje ability_activated (jak cycling).
    emitter: emitter ? { ...emitter } : null,
    // M177/C (Final Parting, CR 701.23d): szukanie BEZ kryterium jakości
    // nie może „fail to find” — przy kandydatach decline nie jest oferowany.
    mandatory: Boolean(mandatory),
    // Batch 58/B6: linka refleksyjna przeżywa odroczenie decyzji — zdarzenie
    // emituje dopiero rozstrzygnięcie szukania (resolve_search_choice).
    reflexiveEvent,
    reflexiveAbility: reflexiveAbility ? Object.freeze({ ...reflexiveAbility }) : null,
    reflexiveSourceId: sourceObject.id,
  };
  state.turn.priorityPlayerId = ownerId;
  state.events.push(event('search_choice_required', {
    playerId: ownerId, candidateIds: [...candidateIds],
    destination, mandatory: Boolean(mandatory), sourceCardId: sourceObject.cardId ?? null,
  }));
  return true;
}

/**
 * Audyt PR #41 (B4): „Face-down creatures you control enter with a flying
 * counter on them." (Veiled Ascension) — generyczna zdolność statyczna na
 * źródle; każdy zakryty stwór kontrolera wchodzący na pole bitwy (cloak, morph,
 * megamorph, disguise) dostaje flying counter, gdy kontroler ma takie źródło.
 */
export function maybeAddFaceDownFlyingCounter(state, controllerId, objectId) {
  const hasSource = [...state.objects.values()].some((source) => source.zone === 'battlefield'
    && source.controllerId === controllerId
    && effectiveAbilities(source).some((a) => a?.type === 'static' && a.faceDownEnterFlyingCounter));
  if (hasSource) addCounter(state, objectId, 'flying', 1);
}

/** Stwory-lądy kontrolera (Jyoti: „land creatures you control"). */
export function landCreaturesYouControl(state, controllerId) {
  return [...state.objects.values()].filter((object) => object.zone === 'battlefield'
    && object.controllerId === controllerId
    && object.kind === 'creature'
    && (object.types ?? []).includes('Land'));
}

/** Wszystkie stwory kontrolera (Village Bell-Ringer: „untap all creatures you control"). */
export function creaturesYouControl(state, controllerId) {
  return [...state.objects.values()].filter((object) => object.zone === 'battlefield'
    && object.controllerId === controllerId
    && object.kind === 'creature');
}

/**
 * Inne stwory kontrolera (Plague Reaver: „sacrifice each other creature you
 * control"). Porządek jak w `state.zones.battlefield` — kolejność poświęceń
 * jest widoczna w logu, więc selektor nie może jej zmieniać.
 */
export function otherCreaturesYouControl(state, controllerId, exceptId) {
  return [...state.zones.battlefield]
    .map((objectId) => state.objects.get(objectId))
    .filter((object) => object && object.zone === 'battlefield'
      && object.controllerId === controllerId
      && object.kind === 'creature'
      && object.id !== exceptId);
}

/** Karty biblioteki gracza — strefa jest WSPÓLNA, filtr idzie po kontrolerze. */
export function libraryCardsOf(state, playerId) {
  return state.zones.library.filter((id) => state.objects.get(id)?.controllerId === playerId);
}

/**
 * Gracz, którego bibliotekę mieli `mill_cards` (Chronic Flooding: kontroler
 * ZACZAROWANEGO permanentu — CR 109.5; „target player mills N": cel).
 */
export function millTargetPlayerId(state, effect, sourceObject, targets = [], context = {}) {
  if (effect.applyTo === 'enchanted_controller') {
    const host = sourceObject?.attachedTo ? state.objects.get(sourceObject.attachedTo) : null;
    return host?.controllerId ?? null;
  }
  // Batch 71 (Curse of the Bloody Tome): „Enchant player / At the beginning of
  // enchanted player's upkeep, that player mills two cards" — mieli ZACZAROWANY
  // GRACZ (CR 303.4b: aura na gracza niesie `enchantedPlayerId`), nie kontroler
  // aury (CR 109.5). Deskryptor generyczny — to samo miejsce prawdy dla oferty
  // i rozstrzygnięcia (L41).
  if (effect.applyTo === 'enchanted_player') return context?.enchantedUpkeepPlayerId ?? sourceObject?.enchantedPlayerId ?? null;
  return (targets[0] && state.players.some((player) => player.id === targets[0]))
    ? targets[0]
    : sourceObject?.controllerId ?? null;
}

/**
 * Wspólny choke point młynowania N kart z wierzchu biblioteki gracza (CR 701.17).
 * Zwraca listę przeniesionych obiektów w grobie, emituje `card_milled` per karta
 * oraz jedno zbiorcze `cards_milled` dla całej partii (jeśli >= 1 karta zmielona).
 * Używane przez `mill_cards` i inherentny trigger liczników radiacji (`fromRad`).
 */
export function millTopCardsForPlayer(state, targetPlayerId, amount, { fromRad = false } = {}) {
  if (!targetPlayerId || !Number.isInteger(amount) || amount <= 0) return [];
  const protectedIds = new Set();
  if (state.pendingScry?.playerId === targetPlayerId) for (const id of state.pendingScry.objectIds) protectedIds.add(id);
  if (state.pendingSurveil?.playerId === targetPlayerId) for (const id of state.pendingSurveil.objectIds) protectedIds.add(id);
  if (state.pendingExplore?.playerId === targetPlayerId && state.pendingExplore.objectId) protectedIds.add(state.pendingExplore.objectId);
  if (state.pendingClash?.cards?.[targetPlayerId]) protectedIds.add(state.pendingClash.cards[targetPlayerId]);
  const toMill = [];
  for (const topId of state.zones.library) {
    if (toMill.length >= amount) break;
    const object = state.objects.get(topId);
    if (!object || object.controllerId !== targetPlayerId) continue;
    if (protectedIds.has(topId)) continue;
    toMill.push(topId);
  }
  const milledIds = [];
  const milledObjects = [];
  for (const topId of toMill) {
    const object = state.objects.get(topId);
    const graveId = `grave-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, topId, 'graveyard', graveId);
    milledIds.push(graveId);
    milledObjects.push(moved);
    state.events.push(event('card_milled', {
      playerId: targetPlayerId, fromId: topId, objectId: graveId, cardId: object.cardId, object: moved,
    }));
  }
  if (milledIds.length > 0) {
    state.events.push(event('cards_milled', {
      playerId: targetPlayerId,
      amount: milledIds.length,
      ids: milledIds,
      ...(fromRad ? { fromRad: true } : {}),
    }));
  }
  return milledObjects;
}

/**
 * Odbiorcy efektu „każdy zakryty stwór, którego kontrolujesz" (Veiled
 * Ascension). Wspólna definicja zbioru: efekt bierze z niej stwory do
 * licznika, a raport „trigger bez efektu" w `triggers.js` pyta, czy zbiór
 * jest pusty. Jedna reguła zamiast dwóch kopii (L41/L48 — kopie się
 * rozjeżdżają); deskryptor po typie efektu, nie po nazwie karty (ADR 0002).
 */
export function faceDownCreaturesYouControl(state, controllerId) {
  return [...state.objects.values()].filter((object) => object.zone === 'battlefield'
    && object.controllerId === controllerId
    && Boolean(object.faceDown)
    && object.kind === 'creature');
}

/**
 * Stwory, których kontroler NIE jest właścicielem (Trostani Discordant:
 * „each player gains control of all creatures they own"). Ta sama reguła
 * w obu miejscach — patrz `faceDownCreaturesYouControl`.
 */
export function creaturesNotControlledByOwner(state) {
  return [...state.objects.values()].filter((object) => object.zone === 'battlefield'
    && object.kind === 'creature'
    && (object.ownerId ?? object.controllerId) !== object.controllerId);
}

/**
 * Wspólny interpreter efektów dla czarów i zdolności aktywowanych.
 * Deskryptor efektu (typ + parametry) buduje warstwa kart; core zna wyłącznie
 * ogólne typy: damage, pump, create_token. Efekty zapisują swoje zdarzenia
 * wprost do `state.events` (jak dotąd robiły to w spells.js), więc są widoczne
 * w logu i strumieniu rozstrzygania.
 *
 * @param {object} state
 * @param {{type: string, [k: string]: unknown}} effect
 * @param {object} sourceObject obiekt źródła (kontroler tokenów/obrażeń)
 * @param {string[]} targets id celów (dla damage/pump pierwszy cel)
 */
/**
 * M258/F3 — WARD (CR 702.21): kontrowanie obiektu na stosie. Czar-karta
 * wraca do grobu właściciela (jak counter_spell, CR 701.6a); wpis
 * zdolności (activated/trigger — pseudo-obiekt) znika ze stosu bez strefy
 * docelowej: skontrowana zdolność po prostu nic nie robi.
 */
export function counterStackObject(state, stackId, { counteredBy = null, counteredByCardId = null, byWard = false } = {}) {
  const object = state.objects.get(stackId);
  if (!object || object.zone !== 'stack') return null;
  // Batch 68 (Raze to the Ground): „This spell can't be countered\"
  // — flaga na czarze wyłącza KAŻDĄ kontrę, także ward (ruling: „even by the
  // ward keyword ability\"). Kontra bez skutku: czar zostaje na stosie.
  if (object.spell?.cantBeCountered) return null;
  if (object.activatedEntry || object.triggerEntry) {
    state.zones.stack = state.zones.stack.filter((id) => id !== stackId);
    state.objects.delete(stackId);
    state.events.push(event('spell_countered', {
      fromId: stackId, toId: null, cardId: object.cardId ?? null,
      controllerId: object.controllerId, counteredBy, counteredByCardId, byWard,
    }));
    return object;
  }
  // M271 (błąd #15, CR 701.6a + 118.9): skontrowany czar idzie do grobu
  // WŁAŚCICIELA, ale zastąpienie „if it would be put into a graveyard, exile
  // it instead" (Halo Forager) obowiązuje także tutaj — strefę wyznacza
  // WSPÓLNY `spellExitZone`, ten sam co przy rozstrzygnięciu i fizzlu.
  const zoneAfterCounter = spellExitZone(object);
  const graveId = `${zoneAfterCounter}-${state.objectSequence++}`;
  const moved = moveObjectDirectly(state, stackId, zoneAfterCounter, graveId);
  state.events.push(event('spell_countered', {
    fromId: stackId, toId: graveId, cardId: moved.cardId,
    controllerId: moved.controllerId, counteredBy, counteredByCardId, byWard,
  }));
  return moved;
}

/**
 * Kanoniczne „destroy" jednego permanentu (CR 701.8a) wraz z całą warstwą
 * efektów zastępujących i chroniących, w kolejności wymaganej przez reguły:
 *  1. indestructible (CR 702.12) — zniszczenie po prostu się nie dzieje;
 *  2. licznik shield (CR 122.1) — pochłania zniszczenie i znika;
 *  3. regeneracja (CR 701.19) — zastępuje zniszczenie;
 *  4. strefa śmierci przez `deathZoneFor` (licznik finality / naznaczenie
 *     wygnaniem, CR 122.1h) — a nie sztywno cmentarz.
 *
 * M272 (błąd #19): tę sekwencję znała TYLKO ścieżka `destroy_permanent`.
 * `destroy_equipment_attached` (Awaken the Sleeper) miała własną, uboższą
 * kopię — sprawdzała jedynie strefę śmierci, więc niezniszczalny lub
 * regenerujący się Equipment i tak trafiał do grobu. Ósma ofiara wzorca L107.
 *
 * Zwraca true, gdy permanent FAKTYCZNIE został zniszczony.
 */
export function destroyPermanentByEffect(state, objectId, options = {}) {
  destroyPermanents(state, [objectId], options);
  return !state.objects.has(objectId) || state.objects.get(objectId)?.zone !== 'battlefield';
}

/**
 * Liczniki WEJŚCIA na pole bitwy (CR 122.6 + 614.1c) — „enters with a +1/+1
 * counter on it" to efekt zastępujący samo wejście, więc obowiązuje przy
 * KAŻDYM wejściu: rzucie czaru, reanimacji z cmentarza, wprowadzeniu efektem.
 *
 * M273 (błąd #24): cechę obsługiwała wyłącznie ścieżka rozstrzygnięcia czaru
 * permanentu (`resolvePermanentSpell` w spells.js) oraz ninjutsu. Rodzina
 * reanimacji wprowadzała permanent gołym `moveObjectDirectly`, więc Servant
 * of the Scale wracał na pole jako 0/0 i ginął natychmiast od akcji stanowej
 * (CR 704.5f), Trigon of Corruption bez trzech liczników charge był
 * bezużyteczny, a Kappa Tech-Wrecker tracił deathtouch.
 *
 * Wywoływać PO wejściu obiektu na pole bitwy, przed zdarzeniem wejścia.
 * Karta zakryta (morph/manifest) liczników wejścia NIE dostaje — jest wtedy
 * bezimiennym 2/2 bez zdolności (CR 708.2).
 *
 * M274 (błąd #26): helper obejmuje też BLOODTHIRST (CR 702.54a). To słowo
 * kluczowe WYDRUKOWANE na karcie jest efektem zastępującym wejście, więc
 * działa przy każdym wejściu — także gdy permanent trafia na pole bitwy bez
 * rzucania (reanimacja). Rozróżnienie z rulingu Bloodghasta: bloodthirst
 * NADANY czarom przez inny permanent (Bloodlord of Vaasgoth) wymaga rzutu,
 * bo dotyczy CZARU — ale takiego efektu silnik nie zna, a `object.bloodthirst`
 * pochodzi wyłącznie z definicji karty.
 */
export function applyEnterCounters(state, objectId) {
  const object = state.objects.get(objectId);
  if (!object || object.zone !== 'battlefield' || object.faceDown) return;
  // Xu-Ifit (ruling 1 EOE): „enters with counters" i bloodthirst to ZDOLNOŚCI
  // wracającego — po stripie nie stosują się (liczniki Z EFEKTU reanimacji,
  // effect.counters/finalityCounter, dokłada outcome po tej funkcji).
  if (object.abilitiesStripped) return;
  // Batch 53 (Sheriff of Safe Passage, CR 122.6/614.1c): „enters with a
  // +1/+1 counter on it plus an additional one for each other creature you
  // control" — kwota jest cechą WEJŚCIA i zależy od stanu stołu w chwili
  // wejścia. Formuła jako string (jak greatest_power_you_control w tokenach)
  // pozostaje generyczna (ADR 0002), a nie kartowa.
  const otherCreatures = object.kind === 'creature'
    ? creaturesYouControl(state, object.controllerId).filter((o) => o.id !== objectId).length
    : 0;
  for (const [name, amount] of Object.entries(object.entersWithCounters ?? {})) {
    // Zgłoszenie P (Converge): „enters with a +1/+1 counter for each color
    // of mana spent to cast it” — liczba z migawki rzutu na obiekcie; wejście
    // bez rzutu (reanimacja) ma pusty ślad, więc poprawnie daje 0.
    const resolved = amount === 'other_creatures_you_control_plus_one'
      ? 1 + otherCreatures
      : amount === 'colors_of_mana_spent'
        ? countColorsOfManaSpent(object.manaColorsSpent)
        // Batch 70 (Magma Pummeler, CR 107.3a): „enters with X +1/+1 counters”.
        // X jest ustalane przy rzucie i niesione na obiekt jako `spellX`;
        // wejście bez rzucania (reanimacja, żeton-kopia) = 0 liczników.
        : amount === 'X'
          ? (Number.isInteger(object.spellX) ? object.spellX : 0)
          : amount;
    addCounter(state, objectId, name, resolved);
  }
  // Liczniki wejścia WARUNKOWE (CR 614.1c): „enters with two +1/+1 counters
  // if a creature died this turn" (morbid) / „if at least three <color> mana
  // was spent to cast this spell" (adamant). Deskryptor generyczny, bez nazw
  // kart (ADR 0002). Adamant z natury dotyczy tylko rzutu — na ścieżce bez
  // rzucania `manaColorsSpent` jest puste, więc warunek po prostu nie zachodzi.
  const rule = object.entersWithCountersIf;
  if (rule) {
    // Batch 69 (Kavu Primarch, CR 702.33d): „If this creature was kicked, it
    // enters with four +1/+1 counters on it\". Flaga `wasKicked` niesie permanent
    // z rzutu kicked (castPermanent). Bez rzutu (np. ze zdolności) — nie zachodzi.
    let holds = rule.kicked ? Boolean(object.wasKicked) : false;
    if (!holds && rule.morbid) holds = Boolean(state.creatureDiedThisTurn);
    if (!holds && rule.adamant) {
      // Wpis jednoznaczny (1 znak) liczy się, gdy jest tym kolorem; wildcard
      // (>1 znaku — jednostka wielokolorowa, CR 106.7) gdy zawiera kolor.
      const spent = object.manaColorsSpent ?? [];
      holds = spent.filter((color) => color === rule.adamant.color
        || (color.length > 1 && color.includes(rule.adamant.color))).length >= (rule.adamant.min ?? 3);
    }
    if (holds) {
      for (const [name, amount] of Object.entries(rule.counters ?? {})) {
        addCounter(state, objectId, name, amount);
      }
    }
  }
  // Bloodthirst N (CR 702.54a): „If an OPPONENT was dealt damage this turn,
  // this creature enters with N +1/+1 counters on it" — warunek sprawdzany
  // przy WEJŚCIU, a jego podmiotem jest ODBIORCA obrażeń: liczy się każdy
  // przeciwnik kontrolera wchodzącego permanentu, niezależnie od tego, kto
  // kontrolował źródło (M12 FAQ 2011-05-25 — Manabarbs przeciwnika też działa).
  // Wcześniej klucz stanowił kontroler źródła, więc samouszkodzenie
  // przeciwnika nie działało, a obrażenia zadane MNIE dawały liczniki moim
  // stworom — oba kierunki niezgodne z 702.54a.
  const opponentWasDealtDamage = state.players.some((pl) => pl.id !== object.controllerId
    && state.damageTakenByPlayerThisTurn?.[pl.id]);
  if (object.bloodthirst && opponentWasDealtDamage) {
    addCounter(state, objectId, '+1/+1', object.bloodthirst);
  }
}

/**
 * CR 702.174b (Gift, M355): wydanie obiecanego daru przez czar, który się
 * rozstrzyga. Dar dostaje WSKAZANY przeciwnik (nie kontroler czaru), więc
 * efekt aplikujemy z obiektem-źródłem o kontrolerze odbiorcy — dzięki temu
 * `create_token` tworzy token pod jego kontrolą, a zdarzenia niosą dalej
 * `cardId` czaru (log mówi, skąd dar). Katalog zna dziś jeden rodzaj daru
 * (token Food); kolejne (karta, dodatkowa tura) dojdą z pierwszymi kartami,
 * które ich używają — dar jest opisany deskryptorem, nie gałęzią po nazwie
 * karty (ADR 0002).
 *
 * Kolejność: to woła resolveTopOfStack PRZED pętlą efektów czaru (ruling:
 * „the gift is given … before any of the spell's other effects").
 */
export function grantGift(state, spell) {
  const gift = spell?.gift ?? null;
  const recipientId = spell?.giftRecipientId ?? null;
  if (!gift?.effect || !recipientId) return;
  if (!state.players.some((p) => p.id === recipientId)) return;
  state.events.push(event('gift_given', {
    playerId: spell.controllerId, recipientId,
    sourceCardId: spell.cardId ?? null,
    giftCardId: gift.effect?.cardId ?? null,
  }));
  applyEffect(state, gift.effect, { ...spell, controllerId: recipientId }, []);
}

/**
 * Wykonanie wygnania w efekcie/koszcie Craft (CR 702.167): wygnanie wybranego
 * artefaktu, wygnanie ŹRÓDŁA i powrót źródła na pole bitwy przemienionego.
 *
 * Jedno źródło prawdy dla DWÓCH wejść (L41):
 *  - ścieżki AUTOMATYCZNEJ, gdy kandydat jest DOKŁADNIE JEDEN — wybór bez
 *    alternatywy nie jest decyzją gracza (zasada właściciela z 2026-09-19:
 *    „zawsze wybory bez alternatywne powinny być automatyczne”; zgłoszenie:
 *    Lodestone Needle z jednym innym artefaktem kazała go „poświęcić”),
 *  - komendy `resolve_craft_exile` (game-state.js deleguje tutaj — ten sam
 *    kod, więc oferta i walidacja nie mogą się rozjechać, L48).
 *
 * Kontrakt: `chosenTargetId` puste w trybie automatycznym; przy >1 kandydacie
 * funkcja NIC nie zmienia i zwraca `{ pending: true, candidates }` — zawołanie
 * MUSI wtedy wystawić `state.pendingCraftExile` (decyzja gracza). Zwraca
 * `null`, gdy nie ma czego wygnąć (CR 608.2b: „If you do” bez kandydata).
 * Nie importuje game-state.js (ten importuje effects.js — cykl).
 */
export function resolveCraftExileOutcome(state, { sourceId, candidates = [], transformTo = null, chosenTargetId = null } = {}) {
  const lista = Array.isArray(candidates) ? candidates : [];
  if (chosenTargetId == null) {
    if (lista.length !== 1) return lista.length === 0 ? null : { pending: true, candidates: [...lista] };
  }
  const targetId = chosenTargetId ?? lista[0];
  if (targetId == null || !state.objects.get(targetId)) return null;
  // 1. Wygnanie materiału (pole bitwy albo karta z grobu — strefa z obiektu).
  const chosenObj = state.objects.get(targetId);
  // M262: oba wygnania craftu (materiał + źródło) niosą kartę craftującą —
  // self-exile źródła to „Wygnane: <ta sama karta>” (decyzja właściciela).
  const craftCardId = state.objects.get(sourceId)?.cardId ?? 'craft';
  const chosenExileId = `exile-${state.objectSequence++}`;
  moveObjectDirectly(state, targetId, 'exile', chosenExileId, { exiledBy: craftCardId });
  state.events.push(event('object_moved', { fromId: targetId, object: state.objects.get(chosenExileId), fromZone: chosenObj.zone, toZone: 'exile', craft: true }));
  // 2. Wygnanie źródła.
  const sourceExileId = `exile-${state.objectSequence++}`;
  moveObjectDirectly(state, sourceId, 'exile', sourceExileId, { exiledBy: craftCardId });
  state.events.push(event('object_moved', { fromId: sourceId, object: state.objects.get(sourceExileId), fromZone: 'battlefield', toZone: 'exile', craft: true }));
  // 3. Powrót źródła przemienionego na pole bitwy.
  const bfId = `permanent-${state.objectSequence++}`;
  const moved = state.objects.get(sourceExileId);
  if (moved) {
    const previousSide = moved.originalBeforeAnimation ?? moved;
    const transformed = Object.freeze({
      ...moved,
      id: bfId, zone: 'battlefield',
      // M270 (CR 400.7): ta sama klasa co transform-return — craft składa
      // obiekt RĘCZNIE (omija moveObjectDirectly), więc musi sam ostemplować
      // turę wejścia. Baza `moved` przychodzi z wygnania z `enteredOnTurn:
      // null`, przez co permanent wracający na pole bitwy nie liczył się jako
      // „entered this turn” (Crew Captain).
      enteredOnTurn: state.turn.number,
      // D4b (CR 613.7d): nowy obiekt na polu bitwy = nowy znacznik czasu.
      timestamp: nextTimestamp(state),
      ...transformedCharacteristics(transformTo, previousSide),
      // CR 202.3b (M258/Etap 2.3b): MV po crafcie = koszt twarzy przedniej;
      // payload transformTo niesie go od materialize.
      manaCost: transformTo?.manaCost ?? moved.manaCost ?? 0,
      transformTo: {
        cardId: moved.cardId,
        cardName: moved.cardName ?? null,
        name: moved.name ?? null,
        kind: previousSide.kind ?? moved.kind,
        power: previousSide.power ?? null,
        toughness: previousSide.toughness ?? null,
        abilities: moved.abilities,
        keywords: moved.keywords ?? [],
        subtypes: previousSide.subtypes ?? moved.subtypes ?? [],
        types: previousSide.types ?? moved.types ?? [],
        manaCost: transformTo?.manaCost ?? moved.manaCost ?? 0,
      },
    });
    state.objects.delete(sourceExileId);
    state.objects.set(bfId, transformed);
    state.zones.exile = state.zones.exile.filter((id) => id !== sourceExileId);
    state.zones.battlefield.push(bfId);
    // M273 (błąd #24): craft wprowadza permanent na pole bitwy — liczniki
    // wejścia (CR 122.6) obowiązują jak przy każdym innym wejściu.
    applyEnterCounters(state, bfId);
    state.events.push(event('object_moved', { fromId: sourceExileId, object: transformed, fromZone: 'exile', toZone: 'battlefield', craft: true }));
    // controllerId: warstwa stołu kwalifikuje transform do panelu
    // „Rozgrywka” po kontrolerze (isHumanHeadline, M257/K4).
    state.events.push(event('object_transformed', { objectId: bfId, fromCardId: moved.cardId, cardId: transformTo?.cardId ?? null, controllerId: transformed.controllerId }));
  }
  return { pending: false };
}

/**
 * Wejście permanentu wracającego z grobu (CR 303.4f/122.6/122.1b) — JEDNO
 * źródło dla ścieżki natychmiastowej (brak aury albo dokładnie jeden legalny
 * gospodarz) i dla wznowienia po decyzji gracza `resolve_aura_host`
 * (`pendingAuraHost` → game-state.js). Wzorzec `resolveCraftExileOutcome`
 * (L41): reguła wejścia nie może mieć dwóch kopii, bo rozjadą się przy
 * pierwszej zmianie (audyt PR #130, znalezisko D).
 *
 * @returns {string} id nowego obiektu na polu bitwy
 */
export function returnPermanentFromGraveyardOutcome(state, targetId, effect, auraHostId = null, riotChoices = null) {
  const entering = state.objects.get(targetId);
  // CR 702.136a: reanimacja jest także WEJŚCIEM. Wybór odbywa się zanim
  // karta opuści grób, a nie w kolejce ETB. `stripAbilities` (Xu-Ifit)
  // usuwa zdolności już W TRAKCIE wejścia — wtedy riot nie istnieje.
  const riotCount = effect?.stripAbilities ? 0 : riotCountOf(entering);
  if (riotCount > 0 && riotChoices === null) {
    queueRiotEntry(state, entering, { entryKind: 'return_from_graveyard', effect, auraHostId });
    return null;
  }
  if (riotCount > 0 && !validRiotChoices(entering, riotChoices)) {
    throw new Error('Nieprawidłowy wybór riot przy reanimacji');
  }
  const newId = `permanent-${state.objectSequence++}`;
  const moved = moveObjectDirectly(state, targetId, 'battlefield', newId);
  // Ruling Annie Flash (OTJ 2024-04-12): wraca TAPNIĘTA (deskryptor
  // `entersTapped` — ADR 0002). Batch 58/B7 (Gond Gate): statyk kontrolera
  // znosi tapnięcie (CR 614.1d) — ta sama reguła co w `playLand`
  // i `moveObjectDirectly` (`entersUntappedOverride`).
  const enterTapped = Boolean(effect?.entersTapped)
    && !entersUntappedOverride(state, moved, { enteringId: newId });
  const permanent = Object.freeze({
    ...moved, summoningSickness: true,
    ...(enterTapped ? { tapped: true } : {}),
  });
  state.objects.set(newId, permanent);
  // Batch60/Xu-Ifit („has no abilities" + „Skeleton in addition", CR 613.1f,
  // ruling EOE 2025-07-25): strip PRZED applyEnterCounters i zdarzeniem
  // object_moved — ETB/„as enters" wracającego (triggery, enters-tapped,
  // enters-with-counters, bloodthirst, echo, backup/devour/exploit/endure)
  // giną, ZANIM zdążą się zastosować (czytelnicy żywego obiektu honorują
  // flagę abilitiesStripped). Flaga + migawka podtypów giną przy zmianie
  // strefy (CR 400.7 — objects.js), więc odbicie i ponowny rzut WRACA
  // wydrukowane zdolności i gubi Skeleta. Tapnięcie: tylko własna klauzula
  // efektu (entersTapped), nigdy wydrukowana.
  if (effect?.stripAbilities) {
    const strippedBase = state.objects.get(newId);
    state.objects.set(newId, Object.freeze({ ...strippedBase,
      abilitiesStripped: true,
      abilitiesStrippedAt: nextTimestamp(state),
      subtypesBeforeStrip: [...(strippedBase.subtypes ?? [])],
      subtypes: [...(strippedBase.subtypes ?? []), ...(effect.addSubtypes ?? [])],
      echoUnpaid: false,
      tapped: enterTapped,
    }));
  }
  applyRiotOnEntry(state, newId, riotChoices, targetId);
  // M273 (błąd #24, CR 122.6 + 614.1c): liczniki WEJŚCIA obowiązują przy
  // każdym wejściu na pole bitwy, także przy reanimacji — bez nich
  // Servant of the Scale wraca jako 0/0 i ginie od razu (CR 704.5f).
  applyEnterCounters(state, newId);
  // Załączenie aury PO wejściu na pole bitwy (kolejność: obiekt musi już
  // istnieć w strefie, żeby `attachAuraToCreature` przeszła walidację).
  // Gospodarzem może być permanent ALBO gracz (CR 303.4f „object or player" —
  // klątwa „Enchant player" wracająca z grobu) — rozstrzyga to jedno miejsce,
  // po kształcie id (L41).
  if (auraHostId != null) {
    if (state.players.some((player) => player.id === auraHostId)) attachAuraToPlayer(state, newId, auraHostId);
    else attachAuraToCreature(state, newId, auraHostId);
  }
  if (effect?.finalityCounter) addCounter(state, newId, 'finality', 1);
  // Batch 24 (Unbreakable Bond): „return ... with a lifelink counter on it" —
  // wejście z licznikami (CR 122.1h — licznik lifelink nadaje keyword).
  for (const [name, amount] of Object.entries(effect?.counters ?? {})) {
    addCounter(state, newId, name, amount);
  }
  state.events.push(event('object_moved', { fromId: targetId, object: state.objects.get(newId), fromZone: 'graveyard', toZone: 'battlefield' }));
  return newId;
}

export function applyEffect(state, effect, sourceObject, targets = [], context = {}) {
  if (state.pendingReplacementChoice?.frame) {
    state.pendingReplacementChoice.continuations.push({effect, sourceObject, targets, context});
    return true;
  }
  // X-cost czary (Consume Spirit, Epic Experiment — Batch 30): efekty mogą
  // użyć amount: 'X' (lub amountFrom: 'X') — wartość X z obiektu stosu
  // (sourceObject.spellX). Resolwowane raz, spójnie dla wszystkich efektów.
  if (effect.amount === 'X' && sourceObject && sourceObject.spellX != null) {
    effect = { ...effect, amount: sourceObject.spellX };
  }
  if (effect.amountFrom === 'X' && sourceObject && sourceObject.spellX != null) {
    effect = { ...effect, amountFrom: sourceObject.spellX };
  }
  // Zgłoszenie P (Converge — CR 207.2c): kwota „tyle, ile kolorów many
  // wydano na rzut tego czaru” — deskryptor `amount: 'colors_of_mana_spent'`
  // rozwiązujemy RAZ, przed rozstrzygnięciem, dla każdej rodziny efektów
  // (obrażenia, dobieranie, życie, liczniki, tokeny…) — jak kwotę X wyżej.
  // Wartość jest migawką płatności na obiekcie źródła; źródło bez rzutu
  // (kopia, wejście bez rzucania) ma pusty ślad i kwota wynosi 0.
  if (effect.amount === 'colors_of_mana_spent') {
    effect = { ...effect, amount: countColorsOfManaSpent(sourceObject?.manaColorsSpent) };
  }
  // Próg wydanej many na poziomie pojedynczego EFEKTU triggera (Tellah,
  // Great Sage: „if four/eight or more mana was spent to cast that spell") —
  // kontekst niesie manaSpent ze zdarzenia rzutu (triggers.fireTrigger);
  // próg niespełniony pomija TYLKO ten efekt, nie całą zdolność.
  // CR 702.33d: tylko opłacony kicker włącza warunkowy efekt czaru.
  if (effect.condition?.wasKicked && !sourceObject?.wasKicked) return;
  // CR 702.174b (Gift, M355): „if the gift was promised" — klauzula czyta
  // własność czaru na stosie (wasGifted ustawia castSpell), tak samo jak
  // kicker czyta wasKicked. Dla permanentów flagę nosi permanent (ETB).
  // (702.174c to co innego: efekty, które TRYGERUJĄ, gdy ktoś daje dar.)
  if (effect.condition?.wasGifted && !sourceObject?.wasGifted) return;
  // Addendum (CR 207.2c — słowo zdolności, Batch60): „if you cast this spell during your main
  // phase" — klauzula czyta migawkę z chwili rzutu (castDuringMainPhase
  // ustawia castSpell), tak samo jak kicker czyta wasKicked.
  if (effect.condition?.addendum && !sourceObject?.castDuringMainPhase) return;
  if (effect.condition?.manaSpentAtLeast != null && (context?.manaSpent ?? 0) < effect.condition.manaSpentAtLeast) return;
  // Opus (SOS): „If five or more mana was spent … put two counters INSTEAD" —
  // wariant podstawowy działa tylko poniżej progu (para z manaSpentAtLeast).
  if (effect.condition?.manaSpentBelow != null && (context?.manaSpent ?? 0) >= effect.condition.manaSpentBelow) return;
  // Delirium na pojedynczym EFEKCIE (Batch 71, Violent Urge: „Delirium — If
  // there are four or more card types among cards in your graveyard, that
  // creature gains double strike until end of turn."). CR 207.2c — słowo
  // zdolności nadaje EFEKTOWI warunek; licznik typów czytamy przy
  // rozstrzygnięciu (CR 608.2), tym samym liściem co bramka aktywacji i
  // warunek statyczny (L41 — jedna reguła, trzej konsumenci).
  if (effect.condition?.delirium === true
    && countGraveyardCardTypes(state, sourceObject?.controllerId, CARD_TYPES) < 4) return;
  // Batch 77 / E2 (Dawnhand Eulogist): „mill three cards. Then if there is an
  // Elf card in your graveyard, each opponent loses 2 life and you gain 2
  // life." To NIE jest intervening-if (CR 603.4 — „if" nie stoi zaraz po
  // warunku wyzwolenia), tylko warunek EFEKTU czytany w chwili jego wykonania,
  // po wcześniejszych instrukcjach (CR 608.2c) — karta zmielona tym samym
  // triggerem się liczy. Predykat wspólny z warunkiem triggera (L41).
  if (effect.condition?.subtypeCardInYourGraveyard
    && !hasCreatureTypeCardInGraveyard(state, sourceObject?.controllerId, effect.condition.subtypeCardInYourGraveyard)) return;
  if (effect.type === 'damage') {
    // M111: `targetIndex` wskazuje slot celu (konwencja reszty efektów) —
    // czar o kilku celach zadaje obrażenia właściwemu z nich, zamiast lać
    // wszystko w pierwszy. Bez pola zachowanie bez zmian (slot 0).
    const targetId = targets[effect.targetIndex ?? 0];
    // CR 608.2b: cel-stwór, który zniknął z pola bitwy przed rozstrzygnięciem
    // (T6 — okno odpowiedzi na triggerze), sprawia, że efekt nic nie robi.
    if (targetId != null && !state.players.some((player) => player.id === targetId)) {
      const targetObj = state.objects.get(targetId);
      if (!targetObj || targetObj.zone !== 'battlefield' || (targetObj.kind !== 'creature' && !isPlaneswalker(targetObj))) return;
    }
    // F (2026-10-08): kwota z WSPÓLNEGO helpera (L41) — ten sam odczyt co w
    // ofercie celu triggera (`resolve_trigger_target` w game-state.js), więc
    // bot wybiera cel widząc liczbę, która faktycznie zostanie rozstrzygnięta.
    const amount = resolveDamageAmount(state, effect, sourceObject, targetId, context);
    const raidActive = Boolean(state.playersAttackedThisTurn?.[sourceObject?.controllerId]);
    const cantBePrevented = Boolean(effect.cantBePrevented)
      || (Boolean(effect.cantBePreventedIfRaid) && raidActive);
    dealNonCombatDamage(state, sourceObject, targetId, amount, { cantBePrevented });
    return;
  }
  // M109 (Diplomatic Relations): „It deals damage equal to its power to target
  // creature an opponent controls." ŹRÓDŁEM obrażeń jest STWÓR (cel spod
  // sourceTargetIndex), nie czar — liczy się jego deathtouch/lifelink/kolor
  // (protection) i moc EFEKTYWNA w chwili rozstrzygania (CR 608.2c: efekty
  // czaru wykonują się po kolei, więc buff z wcześniejszego efektu już działa).
  // M109 (Sagittars' Volley): „deals 1 damage to each creature with flying
  // your opponents control" — fala obrażeń po KEYWORDZIE (efektywnym),
  // ograniczona do stworów przeciwników kontrolera źródła. Źródłem obrażeń
  // jest czar, więc protection/prewencja liczą jego kolory (dealNonCombatDamage).
  if (effect.type === 'damage_creatures_with_keyword') {
    const amount = effect.amount ?? 1;
    const keyword = effect.keyword;
    const onlyOpponents = effect.opponentsOnly !== false;
    const hit = [];
    for (const objectId of [...state.zones.battlefield]) {
      const object = state.objects.get(objectId);
      if (!object || object.zone !== 'battlefield' || object.kind !== 'creature') continue;
      if (onlyOpponents && object.controllerId === sourceObject.controllerId) continue;
      if (!effectiveKeywords(object, state).includes(keyword)) continue;
      hit.push(objectId);
    }
    for (const objectId of hit) dealNonCombatDamage(state, sourceObject, objectId, amount);
    return;
  }
  // Batch 46 (Glint-Sleeve Artisan) — FABRICATE N (CR 702.123): „When this
  // creature enters, put N +1/+1 counters on it OR create N 1/1 colorless
  // Servo artifact creature tokens." Wybór należy do KONTROLERA, więc jest
  // blokującą decyzją (jak amass/endure), a nie deterministycznym efektem.
  // Batch 46 (Rediscover the Way III) — „Whenever you cast a noncreature
  // spell THIS TURN, target creature you control gains double strike until
  // end of turn." Rozdział nadaje ŹRÓDŁU (Sadze) zdolność wyzwalaną na czas
  // tury — wykorzystujemy istniejący mechanizm grantAbilitiesUntilEndOfTurn,
  // więc trigger znika razem z końcem tury bez osobnego sprzątania.
  if (effect.type === 'grant_double_strike_on_noncreature_cast_this_turn') {
    // Zgłoszenie właściciela B1 (2026-09-10). Oracle (Scryfall, TDM):
    // „III — Whenever you cast a noncreature spell this turn, **target creature
    // you control** gains double strike until end of turn."
    // Rozdział tworzy OPÓŹNIONĄ zdolność triggerowaną na tę turę — NIE nadaje
    // Sadze podwójnego uderzenia. Stary kod doklejał grant do Sagi i emitował
    // `keyword_granted` z jej id, więc log kłamał: „Rediscover the Way
    // zyskuje: podwójne uderzenie".
    // Ruling WotC 2025-04-04: „The triggered ability created by the chapter III
    // ability may trigger multiple times during the turn, even though
    // Rediscover the Way will likely no longer be on the battlefield."
    // Dlatego wpis żyje w rejestrze stanowym `turnAbilityGrants`, a nie
    // w `abilityGrants` obiektu: Saga jest poświęcana zaraz po rozdziale
    // (CR 704.5s), a w grobie to nowy obiekt (CR 400.7) — grant by z nią zginął.
    state.turnAbilityGrants = [...(state.turnAbilityGrants ?? []), Object.freeze({
      cardId: sourceObject.cardId,
      sourceId: sourceObject.id,
      controllerId: sourceObject.controllerId,
      armedOnTurn: state.turn.number,
      // Ostatnia znana informacja (CR 603.10): Saga jest poświęcana zaraz po
      // rozdziale, więc przy rzucie czaru nie-stwora obiekt `sourceId` już nie
      // istnieje (przeniesienie do grobu nadaje nowe id). Bez LKI decyzja celu
      // była zdejmowana przez `pruneDeadPendingDecisions`
      // (triggerTargetDecisionPending → triggerSourceZoneLegal wymaga strefy
      // pola bitwy) i trigger cicho nic nie robił.
      sourceLki: sourceObject,
      trigger: Object.freeze({
        event: 'you_cast_noncreature_spell',
        requiresTarget: Object.freeze({ type: 'creature_you_control' }),
      }),
      effect: Object.freeze([Object.freeze({
        type: 'grant_keywords_until_end_of_turn', keywords: Object.freeze(['double_strike']),
      })]),
    })];
    state.events.push(event('delayed_trigger_armed', {
      objectId: sourceObject.id, cardId: sourceObject.cardId,
      playerId: sourceObject.controllerId, untilEndOfTurn: true,
      description: 'gdy rzucisz w tej turze czar niebędący stworem: wybrany stwór pod twoją kontrolą dostaje podwójne uderzenie do końca tury',
    }));
    return;
  }
  // Batch 46 (Gila Courser) — IMPULSE EXILE: „exile the top card of your
  // library. Until the end of your next turn, you may play that card."
  // Karta idzie do exile ze znacznikiem `playableUntilTurn` (numer TWOJEJ
  // następnej tury); ofertę rzutu/zagrania z exile enumeruje spells.js,
  // a znacznik wygasa sam — nie trzeba go sprzątać cleanupem.
  if (effect.type === 'exile_top_playable_until_next_turn') {
    const controllerId = sourceObject.controllerId;
    // `count` (deskryptor, ADR 0002): Annie Flash wygania DWIE wierzchnie
    // karty („exile the top two cards"), Gila Courser/Caves of Chaos jedną.
    // Każda karta dostaje WŁASNY stempel okna — to jedna zdolność, ale N
    // niezależnych pozwoleń (CR 601.2b).
    const count = Math.max(1, effect.count ?? 1);
    const topIds = [];
    for (const id of state.zones.library) {
      const object = state.objects.get(id);
      if (object?.controllerId !== controllerId) continue;
      topIds.push(id);
      if (topIds.length === count) break;
    }
    if (topIds.length === 0) return;
    // „Until the end of your NEXT turn" — jeśli to twoja tura, chodzi o tę
    // następną (numer + 2 przy dwóch graczach); poza swoją turą o najbliższą.
    // G (zgłoszenie właściciela, Caves of Chaos Adventurer): karta mówiąca
    // „you may play that card THIS TURN" niesie deskryptor `window`
    // (ADR 0002 — reguła w danych, nie nazwa karty); wtedy okno kończy się
    // w BIEŻĄCEJ turze, niezależnie od tego, czyja jest tura.
    const isMyTurn = state.turn.activePlayerId === controllerId;
    const thisTurnOnly = effect.window === 'this_turn';
    // Stempel pisany przez choke point (audyt PR #93, tura 3) — dawniej dwie
    // ręczne klejenia pól w jednym if-ie (obiekt + zdarzenie), które mogły się
    // rozjechać bez żadnego testu.
    const oknoImpulsu = {
      untilTurn: thisTurnOnly ? state.turn.number : state.turn.number + (isMyTurn ? 2 : 1),
    };
    // Batch 47 (Caves of Chaos Adventurer): „If you've COMPLETED A DUNGEON,
    // you may play that card this turn without paying its mana cost.
    // Otherwise, you may play that card this turn." Warunek jest deskryptorem
    // efektu (ADR 0002), a jego spełnienie liczy silnik ze stanu lochu:
    // ukończenie = dotarcie do pokoju bez dalszych ścieżek (Throne of the
    // Dead Three). Bez deskryptora zachowanie zostaje jak dotąd — karta
    // grywalna za pełny koszt (Gila Courser).
    const freeCondition = effect.freeIfCondition ?? null;
    oknoImpulsu.withoutPaying = freeCondition?.type === 'completed_dungeon'
      && hasCompletedDungeon(state, controllerId);
    for (const topId of topIds) {
      const card = state.objects.get(topId);
      if (!card || card.zone !== 'library') continue;
      const exileId = `exile-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, topId, 'exile', exileId, { exiledBy: sourceObject.cardId });
      state.objects.set(exileId, stampImpulseWindow(moved, oknoImpulsu));
      const stempl = impulseWindowFields(oknoImpulsu);
      state.events.push(event('object_exiled', {
        fromId: topId, objectId: exileId, object: state.objects.get(exileId),
        cardId: card?.cardId ?? null, playerId: controllerId, ...stempl,
      }));
    }
    return;
  }
  // Vaan, Street Thief (FIN): „exile the top card of that player's library.
  // You may cast it. If you don't, create a Treasure token." Gracz, z którego
  // biblioteki wygnano kartę, to poszkodowany (context.damagedPlayerId —
  // trigger any_combat_damage_to_player). Rzut „teraz" to blokująca decyzja
  // resolve_exile_cast (blokująca decyzja na stosie), a uprawnienie do rzutu
  // z exile i poza timingiem daje flaga `abilityWindowCast` w
  // requireSpell/castPermanent — ruling WotC: rzucasz, póki zdolność jest na
  // stosie, ignorując ograniczenia typu czaru).
  if (effect.type === 'exile_top_of_player_library_and_may_cast') {
    const controllerId = sourceObject.controllerId;
    const libraryOwnerId = context.damagedPlayerId ?? controllerId;
    const topId = state.zones.library.find((id) => state.objects.get(id)?.controllerId === libraryOwnerId);
    if (topId == null) return; // pusta biblioteka — nic do wygnania ani rzucenia
    const card = state.objects.get(topId);
    const exileId = `exile-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, topId, 'exile', exileId, { exiledBy: sourceObject.cardId });
    // Audyt PR #92 (ruling WotC 2025-02-10): „You cast the exiled card while
    // Vaan's first ability is still on the stack. You can’t wait to cast it
    // later in the turn". OKNEM RZUTU jest więc sama nierozstrzygnięta
    // decyzja `pendingExileCast` (poniżej), a NIE stempel na obiekcie.
    // Dawniej efekt doklejał `playableUntilTurn: state.turn.number` — po
    // rezygnacji karta zostawała w exile „rzucalna do końca tury" i dało się
    // ją rzucić później za pełny koszt. Uprawnienie do rzutu z exile daje
    // teraz wyłącznie flaga `abilityWindowCast` — w `requireSpell`,
    // `castPermanent` i (od audytu PR #93) w `castModalSpell`.
    // (Impuls, plot i suspend MAJĄ własny stempel — tam okno jest efektem
    // trwającym wiele tur i nie jest decyzją na stosie.)
    state.events.push(event('object_exiled', {
      fromId: topId, objectId: exileId, object: state.objects.get(exileId),
      cardId: card?.cardId ?? null, playerId: controllerId,
    }));
    state.pendingExileCast = {
      playerId: controllerId,
      objectId: exileId,
      cardId: card?.cardId ?? null,
      sourceId: sourceObject.id,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('exile_cast_required', {
      playerId: controllerId, objectId: exileId, cardId: card?.cardId ?? null,
    }));
    return true; // decyzja blokuje dalsze efekty zdolności
  }
  if (effect.type === 'fabricate') {
    const amount = effect.amount ?? 1;
    const controllerId = sourceObject.controllerId;
    const source = state.objects.get(sourceObject.id);
    // Stwór mógł opuścić pole bitwy, zanim trigger się rozstrzygnął — wtedy
    // liczniki nie mają na czym usiąść, ale tokeny powstają normalnie
    // (CR 702.123a: wybór nadal należy do gracza).
    state.pendingFabricate = {
      playerId: controllerId,
      sourceId: sourceObject.id,
      cardId: sourceObject.cardId ?? null,
      amount,
      hostOnBattlefield: Boolean(source && source.zone === 'battlefield'),
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('fabricate_choice_required', {
      playerId: controllerId, sourceId: sourceObject.id,
      cardId: sourceObject.cardId ?? null, amount,
    }));
    return true; // decyzja blokuje dalsze efekty
  }
  if (effect.type === 'fight') {
    // Batch 45 (Malamet Battle Glyph, CR 701.14): dwa stwory-cele zadają
    // sobie NAWZAJEM obrażenia równe swojej mocy. Obie moce liczone PRZED
    // zadaniem (jednoczesność — CR 701.14a); jeśli którykolwiek przestał
    // być legalny, ŻADEN nie zadaje obrażeń (CR 701.14b).
    // M381: `sourceIsFighter` — zdolność brzmi „it fights target creature",
    // więc walczącym A jest ŹRÓDŁO zdolności, a B wybrany cel (ruling WotC
    // 2018-01-19 dla Cherished Hatchling: gdy źródło opuściło pole bitwy,
    // żaden stwór nie zadaje i nie otrzymuje obrażeń — ten sam warunek niżej).
    const aId = effect.sourceIsFighter ? sourceObject?.id : targets[effect.targetIndexA ?? 0];
    const bId = effect.sourceIsFighter ? targets[effect.targetIndexB ?? 0] : targets[effect.targetIndexB ?? 1];
    if (aId == null || bId == null) return;
    const a = state.objects.get(aId);
    const b = state.objects.get(bId);
    if (!a || a.zone !== 'battlefield' || a.kind !== 'creature') return;
    if (!b || b.zone !== 'battlefield' || b.kind !== 'creature') return;
    const powerA = Math.max(0, effectivePower(a, state) ?? 0);
    const powerB = Math.max(0, effectivePower(b, state) ?? 0);
    dealNonCombatDamage(state, a, bId, powerA);
    dealNonCombatDamage(state, b, aId, powerB);
    return;
  }
  if (effect.type === 'damage_from_target_power') {
    const dealerId = targets[effect.sourceTargetIndex ?? 0];
    const victimId = targets[effect.targetIndex ?? 1];
    if (!dealerId || !victimId) return;
    const dealer = state.objects.get(dealerId);
    // CR 608.2b: cel, który przestał być legalny, jest w tablicy jako null —
    // brak stwora-źródła albo brak celu = efekt nic nie robi.
    if (!dealer || dealer.zone !== 'battlefield' || dealer.kind !== 'creature') return;
    const victim = state.objects.get(victimId);
    if (!victim || victim.zone !== 'battlefield' || victim.kind !== 'creature') return;
    // Chocobo Kick: „If this spell was kicked, the creature you control deals
    // TWICE that much damage instead" — mnożnik czyta fakt `wasKicked` z czaru
    // na stosie (CR 702.33d), moc dealera z chwili rozstrzygnięcia (CR 608.2).
    const multiplier = effect.kickedMultiplier && sourceObject?.wasKicked ? effect.kickedMultiplier : 1;
    const amount = Math.max(0, effectivePower(dealer, state) ?? 0) * multiplier;
    dealNonCombatDamage(state, dealer, victimId, amount);
    return;
  }
  if (effect.type === 'grant_keyword_permanent') {
    // Batch 69 (Riot, CR 702.136a / ruling 2019-01-25): nadanie słowa kluczowego
    // BEZTERMINOWO (haste nie znika w cleanup ani przy zmianie kontrolera).
    // Zapis w `keywordGrants` + znacznik warstwy (CR 613.7b), jak przy kradzieży.
    const targetId = targets[0] ?? sourceObject.id;
    const target = state.objects.get(targetId);
    if (!target || target.zone !== 'battlefield') return;
    const keyword = effect.keyword;
    state.objects.set(targetId, Object.freeze({
      ...target,
      keywordGrants: [...(target.keywordGrants ?? []), keyword],
      keywordGrantTs: Object.freeze({ ...(target.keywordGrantTs ?? {}), [keyword]: nextTimestamp(state) }),
    }));
    return;
  }
  if (effect.type === 'damage_each_creature_sacrificed_power') {
    // Batch 69 (Bloodfire Infusion): „This Aura deals damage equal to the
    // sacrificed creature's power to each creature.\" Moc = LKI z kosztu
    // (sacrificedPower, zapisany przed zmianą strefy). Źródłem jest aura.
    // Zero/ujemna moc nie zadaje obrażeń. Dotyczy KAŻDEGO stworu na polu.
    const amount = Math.max(0, sourceObject?.sacrificedPower ?? 0);
    if (amount <= 0) return;
    for (const creatureId of [...state.zones.battlefield]) {
      const creature = state.objects.get(creatureId);
      if (!creature || creature.zone !== 'battlefield' || creature.kind !== 'creature') continue;
      dealNonCombatDamage(state, sourceObject, creatureId, amount);
    }
    return;
  }
  if (effect.type === 'damage_from_enchanted_power') {
    // Batch 45 (Pain for All, ETB): „enchanted creature deals damage equal
    // to its power to any other target" — źródłem obrażeń jest GOSPODARZ
    // aury (nie aura); moc efektywna z chwili rozstrzygnięcia (CR 608.2).
    const targetId = targets[0];
    if (targetId == null) return;
    const host = state.objects.get(sourceObject.attachedTo);
    if (!host || host.zone !== 'battlefield' || host.kind !== 'creature') return;
    const amount = Math.max(0, effectivePower(host, state) ?? 0);
    dealNonCombatDamage(state, host, targetId, amount);
    return;
  }
  if (effect.type === 'damage_each_opponent') {
    // „It deals N damage to each opponent" (Fear of Burning Alive, ETB):
    // obrażenia NIEsą combat damage (combat: false — istotne dla triggerów
    // „noncombat damage", np. delirium tej samej karty) i trafiają w KAŻDEGO
    // gracza poza kontrolerem źródła; kontroler jest nienaruszony.
    // amountFrom: 'manaSpent' — wartość z kontekstu triggera (Tellah:
    // „it deals that much damage to each opponent" — wydana mana rzutu).
    // Batch 45 (Pain for All): amountFrom generycznie z kontekstu
    // ('damageAmount' — tyle, ile obrażeń dostał zaczarowany stwór), a
    // fromEnchanted przenosi ŹRÓDŁO obrażeń na gospodarza aury (CR 608.2h —
    // „If an ability states that an object does something, it's the object as
    // it exists—or as it most recently existed—that does it, not the ability":
    // to stwór zadaje, nie aura; istotne dla lifelinka/protection hosta).
    const amount = effect.amountFrom ? (context?.[effect.amountFrom] ?? 0) : effect.amount;
    // Zgłoszenie D (2026-10-07): gdy host zginął razem z aurą (CR 603.10
    // looks-back), `attachedTo` prowadzi donikąd — źródłem obrażeń jest wtedy
    // LKI hosta z kontekstu triggera (CR 608.2h: „the effect uses the object's
    // last known information"), nie aura.
    const dmgSource = effect.fromEnchanted
      ? (state.objects.get(sourceObject.attachedTo) ?? context?.enchantedHostLki ?? sourceObject)
      : sourceObject;
    for (const player of state.players) {
      if (player.id === sourceObject.controllerId) continue;
      dealNonCombatDamage(state, dmgSource, player.id, amount);
    }
    return;
  }
  if (effect.type === 'gain_control_until_end_of_turn') {
    // Awaken the Sleeper: „Gain control of target creature until end of turn.
    // Untap it. It gains haste until end of turn." Czasowa zmiana kontroli —
    // zapisujemy numer tury, w której wygaśnie (cleanup oddaje poprzedniemu kontrolerowi).
    const targetId = targets[0];
    if (!targetId) return;
    const object = state.objects.get(targetId);
    // Batch 77/E5 (Ogre Geargrabber: „gain control of target Equipment an
    // opponent controls until end of turn"): `untapAndHaste: false` to sama
    // czasowa kontrola — bez „Untap it" i bez haste, dla dowolnego
    // permanentu (cel zawęża deskryptor celu). Awaken the Sleeper (domyślnie
    // `untapAndHaste` true) bez zmian: stwór, odkręcenie, haste.
    const bareControl = effect.untapAndHaste === false;
    if (!object || object.zone !== 'battlefield' || (!bareControl && object.kind !== 'creature')) return;
    const controllerId = sourceObject.controllerId;
    // Do kogo wraca: poprzedni kontroler (CR 110.2), nie właściciel. Przy drugim
    // przejęciu w tej samej turze oba efekty kończą się razem — zostaje pierwszy.
    const previousControllerId = object.tempControlOwner ?? object.controllerId;
    if (bareControl) {
      // CR 301.5d: zmiana kontroli Equipmentu nie zmienia stwora, do którego
      // jest przypięty (i odwrotnie) — `attachedTo` zostaje.
      const updated = Object.freeze({
        ...object, controllerId,
        tempControlUntilTurn: state.turn.number,
        tempControlOwner: previousControllerId,
      });
      state.objects.set(targetId, updated);
      if (object.controllerId !== controllerId) {
        if (state.combat) removeFromCombat(state, targetId);
        state.events.push(event('control_changed', {
          objectId: targetId, cardId: updated.cardId,
          controllerId, fromControllerId: object.controllerId, untilEndOfTurn: true,
        }));
      }
      return;
    }
    // M272 (błąd #18): „untap it" z Awaken the Sleeper też podlega
    // zastąpieniu przez licznik stun (CR 122.1d) i blokadzie odkręcania —
    // odkręcenie wykonuje wspólny helper, a nie ręczna mutacja pola.
    // Helper emituje `object_untapped` sam (patrz niżej: warunek na zdarzenie
    // został usunięty), więc kolejność jest: najpierw odkręć, potem przejmij.
    const faktycznieOdkrecony = untapByEffect(state, targetId, controllerId);
    const untapped = state.objects.get(targetId) ?? object;
    const updated = Object.freeze({
      ...untapped,
      controllerId,
      ...(object.controllerId !== controllerId && object.suspendHasteController ? { suspendHasteController: null } : {}),
      summoningSickness: false, // untap + haste → może atakować od razu
      keywordGrants: [...(untapped.keywordGrants ?? []), 'haste'],
      // D4b (CR 613.7b): znacznik nadania — porządek w warstwie 6.
      keywordGrantTs: Object.freeze({ ...(untapped.keywordGrantTs ?? {}), haste: nextTimestamp(state) }),
      tempControlUntilTurn: state.turn.number,
      tempControlOwner: previousControllerId,
    });
    state.objects.set(targetId, updated);
    // CR 506.4/506.4b: tylko RZECZYWISTA zmiana kontrolera usuwa z walki.
    // Własny cel nadal dostaje untap/haste; samo odkręcenie nie kończy walki.
    if (object.controllerId !== controllerId) {
      if (state.combat) removeFromCombat(state, targetId);
      state.events.push(event('control_changed', {
        objectId: targetId, cardId: updated.cardId,
        controllerId, fromControllerId: object.controllerId, untilEndOfTurn: true,
      }));
    }
    state.events.push(event('keyword_granted', { objectId: targetId, cardId: updated.cardId, keywords: ['haste'] }));
    void faktycznieOdkrecony; // zdarzenie object_untapped emituje helper
    return;
  }
  if (effect.type === 'destroy_equipment_attached') {
    // Awaken: "you may destroy all Equipment attached" — decyzja gracza.
    const targetId = targets[0];
    if (!targetId) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    const attached = [...state.objects.values()].filter((att) => att.zone === 'battlefield' && att.equipment && att.attachedTo === targetId);
    if (attached.length === 0) return;
    if (effect.confirmed) {
      destroyPermanents(state, attached.map(a => a.id));
      return Boolean(state.pendingReplacementChoice);
    }
    state.pendingDestroyEquipment = {
      playerId: sourceObject.controllerId,
      targetId,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = sourceObject.controllerId;
    state.events.push(event('optional_trigger_required', {
      playerId: sourceObject.controllerId, sourceId: sourceObject.id, cardId: sourceObject.cardId,
    }));
    return true;
  }
  if (effect.type === 'control_to_owners_all_creatures') {
    // „Each player gains control of all creatures they own" (Trostani
    // Discordant, trigger end step): stwory, których kontroler NIE jest
    // właścicielem (CR 108.3 — pole ownerId, CR 111.2 dla tokenów), wracają
    // do właściciela. Zmiana kontroli NIE jest zmianą strefy — obiekt zostaje,
    // liczniki/obrażenia/załączniki przechodzą (CR 301.5e: aura zostaje
    // przypięta i nadal kontrolowana przez swojego kontrolera). Po zmianie
    // kontroli stwór ma chorobę atakową (CR 302.6 — dopóki jego nowy
    // kontroler nie rozpocznie z nim tury).
    const moved = [];
    // Stwór, którego właściciel trzyma tylko DO KOŃCA TURY (odbił go czasową
    // kontrolą), zostaje u niego na stałe: ten efekt jest późniejszy i nie wygasa.
    for (const object of [...state.objects.values()]) {
      if (object.zone !== 'battlefield' || object.kind !== 'creature' || object.tempControlUntilTurn == null
        || (object.ownerId ?? object.controllerId) !== object.controllerId) continue;
      state.objects.set(object.id, Object.freeze({ ...object, tempControlUntilTurn: null, tempControlOwner: null }));
    }
    for (const object of creaturesNotControlledByOwner(state)) {
      const ownerId = object.ownerId ?? object.controllerId;
      const updated = Object.freeze({ ...object, controllerId: ownerId, summoningSickness: true, ...(object.suspendHasteController ? { suspendHasteController: null } : {}),
        // Efekt bez czasu trwania jest późniejszy, więc przeżywa wygaśnięcie czasowej kontroli.
        ...(object.tempControlUntilTurn != null ? { tempControlUntilTurn: null, tempControlOwner: null } : {}) });
      state.objects.set(object.id, updated);
      state.events.push(event('control_changed', {
        objectId: object.id, cardId: object.cardId,
        controllerId: ownerId, fromControllerId: object.controllerId, toOwner: true,
      }));
      // E9/F2 (wyzwanie wyłapywacza błędów II, CR 506.4): zmiana kontrolera
      // usuwa permanent z walki — jak w gain_control_until_end_of_turn
      // (E8/B5). Dotąd przejęty atakujący zostawał w state.combat.attackers
      // i „atakuwał" swojego nowego kontrolera (Trostani Discordant).
      if (state.combat) removeFromCombat(state, object.id);
      moved.push(object.id);
    }
    return;
  }
  if (effect.type === 'damage_to_controller') {
    // Forge Devil: „it deals 1 damage to target creature and 1 damage to you."
    // „You" (kontroler źródła) nie jest celem — obrażenia trafiają w kontrolera,
    // niezależnie od innych celów efektu. To NIE są obrażenia combat.
    const targetId = sourceObject.controllerId;
    // M276 (błąd #28): obrażenia w kontrolera idą przez CHOKE POINT
    // `dealNonCombatDamage`, a nie własną kopią. Kopia znała tylko prewencję
    // tarcz i zmianę życia, więc gubiła resztę kontraktu obrażeń:
    // lifelink (CR 702.15 — Forge Devil z licznikiem lifelink, CR 122.1b,
    // nie dawał życia), infect (CR 702.90b — obrażenia w gracza mają dawać
    // liczniki trucizny, nie utratę życia) oraz filtr „prevent all damage
    // this turn". Cel jest tu GRACZEM, więc gałęzie permanentowe choke pointu
    // (protection, markDamage, deathtouch) po prostu nie zachodzą.
    if (!Number.isInteger(effect.amount) || effect.amount < 0) throw new RangeError('Obrażenia muszą być nieujemne');
    dealNonCombatDamage(state, sourceObject, targetId, effect.amount);
    return;
  }
  if (effect.type === 'adjust_battle_defense') {
    const battle = state.objects.get(targets[0]);
    if (!battle || battle.zone !== 'battlefield' || !isBattle(battle)) return;
    const delta = battleDefenseDelta(effect, battle, sourceObject.controllerId);
    if (delta > 0) addCounter(state, battle.id, 'defense', delta);
    else if (delta < 0) {
      // Efekt, nie koszt: zdejmij tyle, ile możliwe (CR 609.3).
      const amount = Math.min(-delta, battle.counters?.defense ?? 0);
      if (amount > 0) removeCounter(state, battle.id, 'defense', amount);
    }
    return;
  }
  if (effect.type === 'pump') {
    // Trigger bez jawnych celów (np. landfall) pumpuje samo źródło.
    const targetId = targets[0] ?? sourceObject.id;
    // CR 608.2b: cel, który zniknął z pola bitwy przed rozstrzygnięciem
    // (T6 — okno odpowiedzi; źródło triggera może być LKI stubem), sprawia,
    // że efekt nic nie robi.
    const pumpTarget = state.objects.get(targetId);
    if (!pumpTarget || pumpTarget.zone !== 'battlefield' || pumpTarget.kind !== 'creature') return;
    // Dynamiczna wartość „source_power" (np. Jyoti: pump wg mocy źródła).
    // Altar of the Goyf: pump wg liczby typów kart we wszystkich grobach.
    let power = resolvePumpDelta(effect.power, state, sourceObject);
    let toughness = resolvePumpDelta(effect.toughness, state, sourceObject);
    // M177/A (You're Not Alone): „If you control three or more creatures,
    // it gets +4/+4 instead” — warunek liczony przy ROZSTRZYGANIU (CR 608.2),
    // bonus ZASTĘPUJE bazową kwotę („instead”), nie sumuje się.
    if (effect.upgradeIfCreatures) {
      const mine = [...state.objects.values()].filter((o) => o.zone === 'battlefield'
        && o.kind === 'creature' && o.controllerId === sourceObject.controllerId).length;
      if (mine >= (effect.upgradeIfCreatures.min ?? 0)) {
        power = effect.upgradeIfCreatures.power ?? power;
        toughness = effect.upgradeIfCreatures.toughness ?? toughness;
      }
    }
    modifyStats(state, targetId, { power, toughness });
    return;
  }
  // Exalted (CR 702.83, Angelic Benediction): „Whenever a creature you control
  // attacks alone, that creature gets +1/+1 until end of turn." Trigger
  // attacks_alone niesie attackerId w context; pumpuje SAMOTNEGO atakującego.
  // modifyStats (powerModifier/toughnessModifier) jest czyszczone w cleanup —
  // efekt działa do końca tury.
  if (effect.type === 'exalted_pump') {
    const attackerId = context?.attackerId ?? targets[0];
    const attacker = state.objects.get(attackerId);
    if (!attacker || attacker.zone !== 'battlefield' || attacker.kind !== 'creature') return;
    modifyStats(state, attackerId, { power: effect.power ?? 1, toughness: effect.toughness ?? 1 });
    return;
  }
  // Investigate (CR 701.16a, Floodhound): stwórz token Clue. Token Clue to
  // artefakt z „{2}, Sacrifice this token: Draw a card.".
  if (effect.type === 'create_copy_token') {
    // Cogwork Assembler: „Create a token that's a copy of target artifact.
    // That token gains haste. Exile it at the beginning of the next end step."
    // Kopiujemy cechy artefaktu (CR 707), token dostaje haste (grant do tury)
    // i opóźnione wygnanie na najbliższy end step kontrolera.
    const targetId = targets[0];
    if (!targetId) return;
    const src = state.objects.get(targetId);
    if (!src || src.zone !== 'battlefield') return;
    if (!(src.kind === 'artifact' || (src.types ?? []).includes('Artifact'))) return;
    const ctrl = sourceObject.controllerId;
    // CR 707.2: kopiowane są WYŁĄCZNIE wartości kopiowalne, czyli te wydrukowane
    // na karcie (plus efekty kopiowania i „as enters”). Efekt „until end of
    // turn” zmieniający charakterystyki — animacja artefaktu na stwora
    // (Skilled Animator) — kopiowalny NIE jest. Bez tego token-kopia ożywionego
    // artefaktu rodził się jako stwór 5/5 i po wygaśnięciu animacji oryginału
    // zostawał trwałym stworem, którego karta nigdy nim nie była.
    // `originalBeforeAnimation` trzyma stan sprzed animacji (permanents.js).
    const copyBase = src.originalBeforeAnimation ?? src;
    // M172/D: kopia dostaje kolejny numer wśród żywych kopii tej nazwy —
    // stół pokazuje „Nazwa (kopia N)" (rozróżnialne cele/bloki).
    const copyName = src.cardName ?? src.cardId ?? 'Copy';
    const token = createBattlefieldToken(state, ctrl, {
      cardId: src.cardId, name: copyName,
      copyNumber: nextCopyNumber(state, copyName),
      kind: (copyBase.kind ?? src.kind) === 'creature' ? 'creature' : 'artifact',
      power: copyBase.power ?? null, toughness: copyBase.toughness ?? null,
      colors: [...(src.colors ?? [])], types: [...(copyBase.types ?? src.types ?? [])],
      subtypes: [...(copyBase.subtypes ?? src.subtypes ?? [])],
      keywords: [...new Set([...(src.keywords ?? []), 'haste'])],
      abilities: [...(src.abilities ?? [])],
      // Audyt PR #158/F-1 (CR 707.2 + 707.2a): wydrukowany zakaz blokowania
      // („This creature can't block", Bog Hoodlums) jest WARTOŚCIĄ KOPIOWALNĄ —
      // to reguła z tekstu karty, nie efekt. Bez tego kopia mogłaby blokować
      // (CR 509.1b). `createBattlefieldToken` stawia z tego oba pola
      // (`cantBlock` + trwały `cantBlockPrinted`), jak przy druku tokenu.
      ...(copyBase.cantBlockPrinted ? { cantBlock: true } : {}),
      // CR 202.3b (M258): kopia TYLNEJ twarzy karty dwustronnej ma MV 0,
      // a kopia przedniej/przodowej twarzy — koszt pierwowzoru. Wcześniej
      // pole lądowało cicho w createBattlefieldToken (destrukturyzacja go
      // nie znała), więc KAŻDY token-kopia miał MV 0 (Divine Offering
      // dawałby 0 życia za kopię Wynnogiefu). Wspólny helper — patrz
      // identity.js copyManaValueOf.
      manaCost: copyManaValueOf(src),
      // M141/B (station + animacja, saga): token-kopia traciła deskryptor
      // station/saga — stąd np. kopia Wedgelight Rammer nie miała progu 9+
      // i nigdy nie stawała się stworem (CR 707.2 — kopiowalne wartości to
      // WSZYSTKIE wydrukowane cechy, w tym station i saga). Używamy
      // copyBase (stan PRZED animacją), żeby nie kopiować efektu „until EOT".
      ...(src.station ? { station: src.station } : {}),
      ...(src.saga ? { saga: src.saga } : {}),
      // CR 707.8a (M90): token-kopia karty DWUSTRONNEJ jest tokenem
      // dwustronnym — ma obie strony, a charakterystyki każdej biorą się
      // z wartości kopiowalnych tej samej strony oryginału. Bez tego token
      // kopiował zdolność craft/transform, ale nie miał drugiej strony:
      // aktywacja craftu na tokenie-kopii Lodestone Needle rzucała wyjątkiem
      // „Ta karta nie ma drugiej strony (craft)" i przerywała partię (crash
      // ujawniony pełną macierzą benchmarku B0).
      ...(src.transformTo ? { transformTo: src.transformTo } : {}),
      // M264/2.3 (CR 707.8a): dwustronny token zna też front pary — inaczej
      // kopia TYLNEJ twarzy nie odróżnia się od zwykłego obiektu na tyle
      // (MV 0 — CR 202.3b przez copyManaValueOf; reset K5 — CR 712.6a).
      ...(src.transformTo && src.frontFaceId ? { frontFaceId: src.frontFaceId } : {}),
      // F3 (audyt PR106, CR 707.2 + 614.1d): kopia przejmuje kopiowalny
      // „enters tapped” oryginału — token wchodzi tapnięty (jak Static Net).
      // O-1 (audyt PR #134, klasa L101): decyzja idzie przez wspólny
      // `entersTappedNow` (permanents.js), więc statyk kontrolera „Gates you
      // control enter untapped” (Batch 58/B7, Gond Gate) znosi tapnięcie
      // TAKŻE kopii — ta ścieżka nie konsultowała efektu zastępczego wcale.
      // Tokenu jeszcze nie ma, więc helper dostaje kopiowalne cechy oryginału
      // (CR 707.2 — typy i podtypy pierwowzoru) z kontrolerem kopii i bez `id`
      // (załączniki oryginału nie rozstrzygają o wejściu kopii).
      ...(entersTappedNow(state, { ...copyBase, id: null, controllerId: ctrl }) ? { tapped: true } : {}),
    });
    // M105/B6 (CR 603.7b): „Exile it at the beginning of THE NEXT end step"
    // — najbliższy krok końcowy, niezależnie od tego, czyja to tura.
    // Zdolność Cogwork Assembler ({7}, bez ograniczenia czasowego) bywa
    // aktywowana w turze przeciwnika; wcześniej wpis czekał na krok końcowy
    // KONTROLERA, więc token-kopia przeżywał całą turę przeciwnika i wracał
    // do ataku. Puppeteer Clique („YOUR next end step") zostaje bez flagi.
    state.delayedTriggers.push({
      type: 'exile_object', objectId: token.id, playerId: ctrl,
      anyPlayerEndStep: true,
      armedOnTurn: state.turn.number, cardId: token.cardId,
      // M262: badge „Wygnane: <źródło>" — token znika z efektu karty.
      exiledBy: sourceObject.cardId,
    });
    return;
  }
  // Offspring (BLB, Rust-Shield Rampager, CR 702.175a): „When this creature
  // enters, create a 1/1 token copy of it." Token kopia druk źródła (nie
  // liczniki/atachamenty/efekty poza drukiem — ruling WotC); dziedziczy
  // zdolności „enters" i „enters with" (ruling: będzie działać), więc
  // kopiujemy też entersWithCounters/If. Zawsze 1/1, niezależnie od P/T
  // oryginału po buffach.
  if (effect.type === 'create_offspring_token') {
    const live = state.objects.get(sourceObject.id);
    const liveOk = live && live.zone === 'battlefield' && live.kind === 'creature';
    // Audyt PR #96/F3: ruling Offspring (BLB) — token powstaje także gdy
    // źródło opuściło pole bitwy przed rozstrzygnięciem; cechy bierze wtedy
    // z ostatniej znanej informacji (CR 603.10/608.2b).
    const lki = !liveOk ? sourceObject?.lkiPrint : null;
    const src = liveOk ? live : (lki && lki.kind === 'creature' ? lki : null);
    if (!src) return;
    const ctrl = src.controllerId;
    const copyName = src.cardName ?? src.cardId ?? 'Copy';
    const token = createBattlefieldToken(state, ctrl, {
      cardId: src.cardId, name: copyName,
      copyNumber: nextCopyNumber(state, copyName),
      kind: 'creature', power: 1, toughness: 1,
      colors: [...(src.colors ?? [])],
      types: [...(src.types ?? [])],
      subtypes: [...(src.subtypes ?? [])],
      keywords: [...(src.keywords ?? [])],
      abilities: [...(src.abilities ?? [])],
      manaCost: copyManaValueOf(src),
      ...(src.entersWithCounters ? { entersWithCounters: src.entersWithCounters } : {}),
      ...(src.entersWithCountersIf ? { entersWithCountersIf: src.entersWithCountersIf } : {}),
      ...(src.station ? { station: src.station } : {}),
      ...(src.saga ? { saga: src.saga } : {}),
      ...(src.transformTo ? { transformTo: src.transformTo } : {}),
      ...(src.transformTo && src.frontFaceId ? { frontFaceId: src.frontFaceId } : {}),
      // Audyt PR #158/F-1 (CR 702.175a + 707.2): offspring to token-kopia DRUKU
      // źródła — wydrukowany zakaz blokowania przechodzi na token.
      ...(src.cantBlockPrinted ? { cantBlock: true } : {}),
    });
    // „As [this creature] enters" / „enters with" kopii działają (ruling
    // Offspring) — liczniki wejścia aplikujemy jak przy zwykłym permanencie.
    applyEnterCounters(state, token.id);
    return;
  }
  if (effect.type === 'create_token_copy_of_source') {
    // Embalm (CR 702.128a): „Exile this card from your graveyard: Create a token
    // that's a copy of it, except it's a white Zombie Snake Warrior with no mana
    // cost." — kopią jest KARTA, a nadpisania (kolor, dodatkowe podtypy, brak
    // kosztu many) przychodzą danymi efektu (ADR 0002: żadnych nazw kart).
    // Uwaga na kolejność: koszt „exileFromGraveyard" płaci się PRZED
    // rozstrzygnięciem, więc źródłem efektu jest już obiekt w exile
    // (`effectSource` w abilities.js) — charakterystyki wydrukowane zostają.
    const src = state.objects.get(sourceObject.id) ?? sourceObject;
    if (!src) return;
    const ctrl = src.controllerId;
    const copyName = src.cardName ?? src.cardId ?? 'Copy';
    const subtypes = [...new Set([...(src.subtypes ?? []), ...(effect.addSubtypes ?? [])])];
    const token = createBattlefieldToken(state, ctrl, {
      cardId: src.cardId, name: copyName,
      copyNumber: nextCopyNumber(state, copyName),
      kind: src.kind ?? 'creature',
      power: src.power ?? 1, toughness: src.toughness ?? 1,
      // „except it's white" — kolor ZASTĘPUJEMY (CR 702.128a), nie dodajemy.
      colors: [...(effect.colors ?? src.colors ?? [])],
      types: [...(src.types ?? [])],
      subtypes,
      keywords: [...(src.keywords ?? [])],
      abilities: [...(src.abilities ?? [])],
      // „with no mana cost" — token nie ma kosztu, więc mana value 0 (CR 202.3b).
      manaCost: 0,
      ...(src.entersWithCounters ? { entersWithCounters: src.entersWithCounters } : {}),
      ...(src.entersWithCountersIf ? { entersWithCountersIf: src.entersWithCountersIf } : {}),
      ...(src.station ? { station: src.station } : {}),
      ...(src.saga ? { saga: src.saga } : {}),
      ...(src.transformTo ? { transformTo: src.transformTo } : {}),
      ...(src.transformTo && src.frontFaceId ? { frontFaceId: src.frontFaceId } : {}),
      // Audyt PR #158/F-1 (CR 702.128a + 707.2): embalm kopiuje KARTĘ — jej
      // wydrukowany zakaz blokowania jest wartością kopiowalną (nadpisywane są
      // wyłącznie kolor, podtypy i koszt, jak w tekście mechaniki).
      ...(src.cantBlockPrinted ? { cantBlock: true } : {}),
    });
    return;
  }
  if (effect.type === 'return_source_from_graveyard_to_hand') {
    // Furious Forebear: po zapłacie {1}{W} karta wraca z grobu na rękę
    // właściciela (CR 400.7 — nowy obiekt).
    const object = state.objects.get(sourceObject.id);
    if (!object || object.zone !== 'graveyard') return;
    const ownerId = object.ownerId ?? object.controllerId;
    const handId = `hand-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, sourceObject.id, 'hand', handId);
    const inHand = Object.freeze({ ...moved, controllerId: ownerId });
    state.objects.set(handId, inHand);
    state.events.push(event('object_moved', {
      fromId: sourceObject.id, object: inHand, fromZone: 'graveyard', toZone: 'hand',
    }));
    return;
  }
  if (effect.type === 'copy_creature') {
    // Jwari Shapeshifter: „have this creature enter as a copy of any Ally
    // creature on the battlefield" — źródło przyjmuje cechy celu (CR 707).
    const targetId = targets[0];
    if (!targetId) return; // „you may" bez celu — zostaje 0/0 (ginie SBA)
    const target = state.objects.get(targetId);
    if (!target || target.zone !== 'battlefield' || target.kind !== 'creature') return;
    const src = state.objects.get(sourceObject.id);
    if (!src || src.zone !== 'battlefield') return;
    const temporaryCantBlock = hasTemporaryCantBlock(src);
    const updated = Object.freeze({
      ...src,
      power: target.power, toughness: target.toughness,
      colors: [...(target.colors ?? [])],
      types: [...(target.types ?? [])],
      subtypes: [...(target.subtypes ?? [])],
      keywords: [...(target.keywords ?? [])],
      abilities: [...(target.abilities ?? [])],
      cardName: target.cardName ?? target.cardId,
      // Audyt PR #159/R-1 + CR 707.2: kopiowana cecha drukowana pochodzi
      // wyłącznie z celu; raw `cantBlock` źródła mógł być tylko lustrzanym
      // polem druku tokenu. Niezależny efekt „this turn" trwa na źródłowym
      // obiekcie i musi jednak przeżyć zmianę kopiowanych cech.
      cantBlockPrinted: Boolean(target.cantBlockPrinted),
      cantBlock: Boolean(target.cantBlockPrinted || temporaryCantBlock),
      cantBlockUntilCleanup: temporaryCantBlock,
    });
    state.objects.set(sourceObject.id, updated);
    state.events.push(event('stats_modified', {
      objectId: sourceObject.id, cardId: updated.cardId,
      powerModifier: 0, toughnessModifier: 0, copy: true,
    }));
    return;
  }
  if (effect.type === 'prevent_combat_damage_except_enchanted') {
    // Inspire Awe: „Prevent all combat damage that would be dealt this turn
    // except combat damage that would be dealt by enchanted creatures and
    // enchantment creatures." Flaga aktywna do cleanup; combat.js pyta ją
    // dla każdego źródła obrażeń combat.
    state.preventCombatExceptEnchanted = true;
    state.events.push(event('damage_prevention_started', {
      sourceId: sourceObject.id, cardId: sourceObject.cardId, inspireAwe: true,
    }));
    return;
  }
  if (effect.type === 'prevent_all_combat_damage_this_turn') {
    // Revealing Wind: „Prevent all combat damage that would be dealt this
    // turn." Zwykła mgła (fog) — wariant pełny obok Inspire Awe; combat.js
    // zeruje obrażenia we wszystkich trzech ścieżkach (gracz, blokerzy,
    // atakujący). Flaga aktywna do cleanup.
    state.preventAllCombatDamage = true;
    state.events.push(event('damage_prevention_started', {
      sourceId: sourceObject.id, cardId: sourceObject.cardId, combatFog: true,
    }));
    return;
  }
  if (effect.type === 'look_at_facedown_combatants') {
    // Revealing Wind: „You may look at each face-down creature that's
    // attacking or blocking." Podgląd jest PRYWATNY — zapis
    // w pamięci widza `faceDownKnownBy`, NIE event z nazwami (wspólny log
    // nazwałby karty obu graczom). „may" bez kosztu = zawsze patrzymy
    // (informacja nigdy nie szkodzi). Własne zakryte pomijamy (kontroler
    // i tak zna swoje karty).
    const viewerId = sourceObject.controllerId;
    // Poza walką `state.combat` jest nullem (ruling: rzut legalny, mgła działa).
    const attackerIds = [...(state.combat?.attackers ?? [])];
    const blockerIds = [...(state.combat?.blockers?.values?.() ?? [])].flat();
    const seen = [];
    for (const id of [...attackerIds, ...blockerIds]) {
      const o = state.objects.get(id);
      if (!o || o.zone !== 'battlefield' || o.kind !== 'creature') continue;
      if (o.faceDown !== true || o.controllerId === viewerId) continue;
      const known = (state.faceDownKnownBy ?? {})[id] ?? [];
      if (!known.includes(viewerId)) {
        state.faceDownKnownBy = {
          ...(state.faceDownKnownBy ?? {}),
          [id]: [...known, viewerId],
        };
        seen.push(id);
      }
    }
    state.events.push(event('facedown_looked_at', {
      playerId: viewerId, objectIds: seen,
      sourceId: sourceObject.id, cardId: sourceObject.cardId,
    }));
    return;
  }
  if (effect.type === 'job_select') {
    // Warrior's Sword (FIN): „Job select (When this Equipment enters, create a
    // 1/1 colorless Hero creature token, then attach this to it.)" — tworzymy
    // token Hero i przypinamy do niego źródło-equipment.
    const ctrl = sourceObject.controllerId;
    const hero = createBattlefieldToken(state, ctrl, {
      cardId: 'token_hero', name: 'Hero', kind: 'creature', power: 1, toughness: 1,
      colors: [], types: ['Creature'], subtypes: ['Hero'],
    });
    // Przypnij źródło (equipment) do tokenu Hero.
    const equipment = state.objects.get(sourceObject.id);
    if (equipment && equipment.zone === 'battlefield' && equipment.equipment) {
      const attached = Object.freeze({ ...equipment, attachedTo: hero.id, attachedTs: nextTimestamp(state) });
      state.objects.set(sourceObject.id, attached);
      state.events.push(event('object_attached', {
        // M102/U2: kontrakt zdarzenia musi być TEN SAM co w emitAttached
        // (attachments.js): { objectId, cardId, hostId, hostCardId, via }.
        // Wcześniej job select emitował `attachmentId`/`attachmentCardId`,
        // więc czytelnik logu brał `e.cardId` → undefined i pokazywał graczowi
        // „? zostaje załączony do Hero (bestow)".
        objectId: sourceObject.id, hostId: hero.id,
        cardId: equipment.cardId, controllerId: equipment.controllerId,
        hostCardId: 'token_hero', via: 'job_select',
      }));
    }
    return;
  }
  if (effect.type === 'reveal_subtype_deal_damage') {
    // M158/Batch 39 (Invasion of the Giants II): „Then you may reveal a
    // Giant card from your hand. When you do, this Saga deals 2 damage to
    // target opponent or planeswalker." — blokująca decyzja gracza
    // (pendingRevealChoice): ujawnij kartę podtypu (obrażenia) albo zrezygnuj.
    const controllerId = sourceObject.controllerId;
    const subtype = effect.subtype ?? null;
    const cardIds = state.zones.hand.filter((id) => {
      const card = state.objects.get(id);
      return card && card.controllerId === controllerId
        && subtype != null && hasCreatureType(card, subtype);
    });
    if (cardIds.length === 0) return;
    state.pendingRevealChoice = {
      playerId: controllerId,
      cardIds: [...cardIds],
      amount: effect.amount ?? 2,
      sourceId: sourceObject.id,
      cardId: sourceObject.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('reveal_choice_required', {
      playerId: controllerId, subtype, count: cardIds.length, amount: effect.amount ?? 2,
    }));
    return;
  }
  if (effect.type === 'next_spell_discount') {
    // M158/Batch 39 (Invasion of the Giants III): „The next Giant spell you
    // cast this turn costs {2} less to cast." — rabat jednorazowy (konsumowany
    // przez cast*), wygasa w cleanup („this turn").
    const controllerId = sourceObject.controllerId;
    const entry = { playerId: controllerId, amount: effect.amount ?? 2, subtype: effect.subtype ?? null };
    state.pendingSpellDiscounts = [
      ...(state.pendingSpellDiscounts ?? []).filter((d) => !(d.playerId === controllerId && d.subtype === entry.subtype)),
      entry,
    ];
    state.events.push(event('spell_discount_armed', {
      playerId: controllerId, amount: entry.amount, subtype: entry.subtype,
    }));
    return;
  }
  if (effect.type === 'apply_to_each_target') {
    // M158/Batch 39 (Wrap in Flames): „deals 1 damage to EACH of up to three
    // target creatures. Those creatures can't block this turn." — generyczny
    // wrapper aplikujący listę efektów wewnętrznych RAZ NA CEL (cele
    // wielokrotne z variableTargets czaru). Cele nielegalne pomijają efekty
    // same (CR 608.2b — każdy wewnętrzny efekt sprawdza strefę).
    const inner = Array.isArray(effect.effects) ? effect.effects : [];
    let orderedTargets = targets;
    if (inner.length === 1 && inner[0]?.type === 'bounce_permanent') {
      // Czyste aury osierocone przez moveObjectDirectly są obecnie sprzątane
      // od razu. W zbiorowym odbiciu (Sea God's Scorn) również wybrane aury
      // muszą wrócić, zamiast zginąć tylko dlatego, że host jest pierwszy.
      // Głębsze załączniki najpierw, także gdy pośrednia aura nie jest celem
      // (Feedback → Curiosity → stwór). To zabezpiecza ruch, nie stanowi
      // ogólnego modelu jednoczesnych zdarzeń i LKI dla wszystkich efektów.
      const depth = (id) => {
        let object = state.objects.get(id);
        let n = 0;
        const seen = new Set([id]);
        while (object?.attachedTo && !seen.has(object.attachedTo)) {
          seen.add(object.attachedTo);
          n += 1;
          object = state.objects.get(object.attachedTo);
        }
        return n;
      };
      const depths = new Map(targets.map((id) => [id, depth(id)]));
      orderedTargets = [...targets].sort((a, b) => depths.get(b) - depths.get(a));
    }
    for (const targetId of orderedTargets) {
      for (const innerEffect of inner) {
        applyEffect(state, innerEffect, sourceObject, [targetId], context);
      }
    }
    return;
  }
  if (effect.type === 'regenerate') {
    // M158/Batch 39 (Exterminator Magmarch, CR 701.19): „{1}{B}: Regenerate
    // this creature." — tarcza regeneracji do końca tury; zużywa ją
    // tryRegenerate przy próbie zniszczenia (state-based/effects), a cleanup
    // czyści niewykorzystane tarcze (razem z cantBeRegeneratedThisTurn).
    const targetId = targets[0] ?? sourceObject.id;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    if (!(state.regenerationShields ?? []).includes(targetId)) {
      state.regenerationShields = [...(state.regenerationShields ?? []), targetId];
    }
    state.events.push(event('regeneration_shield_added', {
      objectId: targetId, cardId: object.cardId, playerId: sourceObject.controllerId,
    }));
    return;
  }
  if (effect.type === 'each_player_loses_life_fraction') {
    // M158/Batch 39 (Dire Fleet Ravager): „each player loses a third of their
    // life, rounded up" — generyczny ułamek (numerator/denominator), zaokr.
    // w górę; to UTRATA życia, nie obrażenia (jak lose_life — bez triggerów
    // damage i bez prewencji).
    const numerator = effect.numerator ?? 1;
    const denominator = effect.denominator ?? 3;
    for (const player of state.players) {
      const loss = Math.ceil((player.life * numerator) / denominator);
      if (loss > 0) changeLife(state, player.id, -loss);
    }
    state.events.push(event('players_lost_life_fraction', {
      sourceId: sourceObject.id, cardId: sourceObject.cardId,
      numerator, denominator,
    }));
    return;
  }
  if (effect.type === 'reveal_top_each_player_lose_life_mana_value') {
    // M356 (613 Duskmantle Seer): „At the beginning of your upkeep, each player
    // reveals the top card of their library, loses life equal to that card's
    // mana value, then puts it into their hand."
    //
    // Trzy rzeczy, które ta gałąź musi trzymać razem z CR/rulingami karty:
    // 1. Odsłonięcia są JAWNE dla wszystkich (karta publiczna w tym momencie):
    //    zdarzenie `card_revealed` niesie `cardId` — bez tego log i stół nie
    //    mają nazwy, a wycena widza nie wie, co weszło do ręki (L24).
    // 2. UTRATY ŻYCIA SĄ JEDNOCZESNE (ruling 2013-01-24): najpierw liczymy
    //    wszystkie straty, dopiero potem je aplikujemy. Gdyby iść gracz po
    //    graczu z `changeLife`, SBA mogłyby ogłosić zwycięzcę pierwszego
    //    ocalałego, a CR 104.4b wymaga REMISU, gdy wszyscy przegrywają naraz
    //    (state-based.js rozstrzyga komplet przegranych w jednym przebiegu).
    // 3. Karty NIE są „dobrane" (ruling): idą do ręki ruchem strefowym
    //    (`moveObjectDirectly`), bez `card_drawn` i bez licznika
    //    `cardsDrawnThisTurn` — inaczej miracle/„first card you draw" widziałyby
    //    dobranie, którego nie było.
    const revealed = [];
    for (const player of state.players) {
      const topId = state.zones.library.find((id) => state.objects.get(id)?.controllerId === player.id);
      // Pusta biblioteka: ten gracz nic nie odsłania, nie traci życia i nic nie
      // bierze (CR 701.20a — odsłonięcie z pustej strefy nie tworzy karty;
      // spójnie z rodziną reveal_top_*).
      if (topId == null) continue;
      const card = state.objects.get(topId);
      state.events.push(event('card_revealed', {
        playerId: player.id, objectId: topId, cardId: card.cardId ?? null,
        sourceId: sourceObject.id, sourceCardId: sourceObject.cardId ?? null, revealTop: true,
      }));
      // Mana value bierzemy z KOSZTU DRUKU (object.manaCost, L85) — nie z many
      // wydanej (karta nie była rzucana) ani z obniżek kosztu przy rzucie.
      revealed.push({ playerId: player.id, topId, loss: card.manaCost ?? 0 });
    }
    for (const entry of revealed) {
      if (entry.loss > 0) changeLife(state, entry.playerId, -entry.loss);
    }
    for (const entry of revealed) {
      const handId = `hand-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, entry.topId, 'hand', handId);
      state.events.push(event('object_moved', {
        fromId: entry.topId, object: moved, fromZone: 'library', toZone: 'hand',
        playerId: entry.playerId, revealedBy: sourceObject.cardId ?? null, revealTop: true,
      }));
    }
    return;
  }
  if (effect.type === 'damage_divided') {
    // M166/D (Inferno Titan, LTC): „deals 3 damage divided as you choose
    // among one, two, or three targets". Cele wybrane w decyzji multi-target
    // (M157/F4a); jeden cel = całość, więcej celów = kwoty wybiera kontroler
    // w JEDNEJ komendzie (pendingDamageDivision + resolve_damage_division —
    // kompozycje total na N części po ≥1, przestrzeń: 3=[3]|[2,1]|[1,1,1]).
    const total = effect.amount ?? 3;
    const slots = targets ?? [];
    const chosen = slots.filter((id) => id != null);
    if (chosen.length === 0) return;
    // Kwoty zadeklarowano wcześniej (CR 601.2d/603.3d). Nie kompresujemy
    // slotów null po rewalidacji: kwota znikniętego celu przepada i NIE
    // przechodzi na pozostały cel (audyt PR #154/F3; CR 608.2b).
    const declared = Array.isArray(context.damageDivision) ? context.damageDivision : null;
    if (declared) {
      if (declared.length !== slots.length) throw new Error('damage_divided: niezgodna liczba slotów i kwot');
      for (let i = 0; i < slots.length; i += 1) {
        const targetId = slots[i];
        if (targetId == null) continue;
        const isPlayer = state.players.some((pl) => pl.id === targetId);
        const stillLegal = isPlayer || state.objects.get(targetId)?.zone === 'battlefield';
        if (stillLegal) dealNonCombatDamage(state, sourceObject, targetId, declared[i]);
      }
    } else if (chosen.length === 1) {
      dealNonCombatDamage(state, sourceObject, chosen[0], total);
    } else {
      throw new Error('damage_divided: podział niezadeklarowany przy umieszczaniu na stosie (CR 601.2d/603.3d)');
    }
    return;
  }
  if (effect.type === 'opponents_lose_life_if_poison') {
    // M166/B (Feed the Infection, Corrupted — ONE): „Each opponent who has
    // three or more poison counters loses 3 life." Warunek rozstrzygany
    // PER PRZECIWNIK na rozpatrywaniu efektu (poison jest w stanie gry —
    // M157/F). Utrata życia, nie obrażenia (nie da się zapobiec).
    const min = effect.min ?? 3;
    const amount = effect.amount ?? 3;
    for (const player of state.players) {
      if (player.id === sourceObject.controllerId) continue;
      if ((player.poison ?? 0) < min) continue;
      changeLife(state, player.id, -amount);
    }
    return;
  }
  if (effect.type === 'attack_as_though_no_defender_until_end_of_turn') {
    // W-8 (D4b): „This creature can attack this turn as though it didn't have
    // defender.” To efekt ZMIENIAJĄCY REGUŁĘ ataku, nie utrata keywordu:
    // stwór NADAL MA defendera (CR 613 — żadna warstwa go nie zdejmuje), tylko
    // ograniczenie 702.3b nie blokuje deklaracji ataku do końca tury. Dotąd
    // modelowane jako „loses defender” — kafel pokazywał stwora bez defendera,
    // a po W-4 późniejsze „gains defender” odebrałoby prawo ataku.
    const targetId = targets[0] ?? sourceObject.id;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    state.objects.set(targetId, Object.freeze({ ...object, attacksAsThoughNoDefenderUntilEOT: true }));
    return;
  }

  if (effect.type === 'becomes_subtype_until_end_of_turn') {
    // M158/Batch 39 (Wishful Merfolk): „This creature loses defender and
    // becomes a Human until end of turn." — nadpisanie podtypów DO KOŃCA TURY
    // (wzorzec originalBeforeAnimation: zapamiętany oryginał, cleanup
    // przywraca) + tymczasowa utrata keywordów (lostKeywordsUntilEOT
    // odejmowane w effectiveKeywords).
    const targetId = targets[0] ?? sourceObject.id;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    // D4b (CR 613.7b): JEDEN znacznik efektu dla utraty keywordów (warstwa 6)
    // i nadpisania podtypów (warstwa 4) — porządek względem nadań/załączników.
    const ts = nextTimestamp(state);
    const patch = {
      lostKeywordsUntilEOT: Object.freeze([
        ...new Set([...(object.lostKeywordsUntilEOT ?? []), ...(effect.losesKeywords ?? [])]),
      ]),
      lostKeywordTs: Object.freeze({
        ...(object.lostKeywordTs ?? {}),
        ...Object.fromEntries((effect.losesKeywords ?? []).map((keyword) => [keyword, ts])),
      }),
    };
    if (Array.isArray(effect.subtypes) && effect.subtypes.length > 0) {
      if (!object.subtypesBeforeOverride) patch.subtypesBeforeOverride = Object.freeze([...(object.subtypes ?? [])]);
      patch.subtypes = Object.freeze([...effect.subtypes]);
      // W-7: kolejna aktywacja to NOWY efekt z nowym znacznikiem (613.7b).
      patch.subtypeOverrideTs = ts;
    }
    state.objects.set(targetId, Object.freeze({ ...object, ...patch }));
    state.events.push(event('became_subtype', {
      objectId: targetId, cardId: object.cardId,
      subtypes: [...(patch.subtypes ?? object.subtypes ?? [])],
      lostKeywords: [...(effect.losesKeywords ?? [])],
      untilEndOfTurn: true,
    }));
    return;
  }
  if (effect.type === 'attach_self_to_target') {
    // M158/Batch 39 (Squire's Lightblade): „When this Equipment enters,
    // attach it to target creature you control." — przypięcie ŹRÓDŁA
    // (equipmentu) do wybranego celu; trigger z requiresTarget
    // creature_you_control. Generyczne: dowolny equipment z ETB-attach,
    // cel wybiera gracz (jak living weapon, ale z wyborem).
    const targetId = targets[0];
    if (!targetId) return;
    const target = state.objects.get(targetId);
    if (!target || target.zone !== 'battlefield' || target.kind !== 'creature') return;
    const self = state.objects.get(sourceObject.id);
    if (!self || self.zone !== 'battlefield' || !self.equipment) return;
    attachEquipmentToCreature(state, sourceObject.id, targetId);
    return;
  }
  if (effect.type === 'living_weapon') {
    // Living weapon (CR 702.92, Strandwalker): „When this Equipment enters,
    // create a 0/0 black Phyrexian Germ creature token, then attach this to
    // it.” — jak job_select, ale token to 0/0 Germ (żyje dzięki +2/+4
    // z equipmentu). Deskryptor tokenu generyczny (dane karty, ADR 0002).
    const ctrl = sourceObject.controllerId;
    const germ = createBattlefieldToken(state, ctrl, {
      cardId: effect.cardId ?? 'token_germ',
      name: effect.name ?? 'Germ',
      kind: 'creature',
      power: 0, toughness: 0,
      colors: ['B'],
      types: ['Creature'],
      subtypes: ['Phyrexian', 'Germ'],
    });
    const equipment = state.objects.get(sourceObject.id);
    if (equipment && equipment.zone === 'battlefield' && equipment.equipment) {
      const attached = Object.freeze({ ...equipment, attachedTo: germ.id, attachedTs: nextTimestamp(state) });
      state.objects.set(sourceObject.id, attached);
      state.events.push(event('object_attached', {
        objectId: sourceObject.id, hostId: germ.id,
        cardId: equipment.cardId, controllerId: equipment.controllerId,
        hostCardId: 'token_germ', via: 'living_weapon',
      }));
    }
    return;
  }
  if (effect.type === 'investigate') {
    const amount = effect.amount ?? 1;
    for (let i = 0; i < amount; i += 1) {
      createBattlefieldToken(state, sourceObject.controllerId, {
        cardId: 'token_clue', name: 'Clue', kind: 'artifact',
        types: ['Artifact', 'Token'], subtypes: ['Clue'], colors: [],
        abilities: [{
          type: 'activated', cost: { mana: 2, sacrificeSelf: true },
          effect: { type: 'draw_cards', amount: 1 },
        }],
      });
    }
    return;
  }
  // Efekt zastępczy tworzenia tokenów (CR 614; Moonlit Meditation, EOE):
  // „The first time you would create one or more tokens each turn, you may
  // instead create that many tokens that are copies of enchanted permanent.”
  //
  // M117 (ADR 0002): engine szuka DESKRYPTORA `aura.replaceTokenCreation`,
  // a nie konkretnego `cardId`. Wcześniej warunek brzmiał
  // `a?.cardId === 'moonlit-meditation'`, czyli core rozpoznawał zachowanie
  // po identyfikatorze karty — dokładnie to, czego zabrania ADR 0002.
  if (effect.type === 'create_token' && !state.moonlitUsedThisTurn?.[sourceObject.controllerId]) {
    const ctrl = sourceObject.controllerId;
    const moonlitAuraId = state.zones.battlefield.find((aid) => {
      const a = state.objects.get(aid);
      return a?.aura?.replaceTokenCreation?.copiesOfEnchanted
        && a.controllerId === ctrl && a.attachedTo;
    });
    if (moonlitAuraId) {
      const enchanted = state.objects.get(state.objects.get(moonlitAuraId).attachedTo);
      if (enchanted && enchanted.zone === 'battlefield') {
        // Temat 9 — „you may instead create that many tokens that are copies":
        // decyzja należy do GRACZA (resolve_moonlit_choice). Samo tworzenie
        // (kopie albo zwykłe tokeny) wykonuje komenda; tu tylko kolejkujemy.
        state.pendingMoonlitChoice = {
          playerId: ctrl,
          sourceId: moonlitAuraId,
          enchantedId: enchanted.id,
          effect: Object.freeze({ ...effect }),
          sourceObjectId: sourceObject.id,
          targets: [...(targets ?? [])],
          restorePriorityTo: state.turn.priorityPlayerId,
        };
        state.turn.priorityPlayerId = ctrl;
        state.events.push(event('moonlit_choice_required', {
          playerId: ctrl, enchantedId: enchanted.id,
          enchantedCardId: enchanted.cardId, sourceCardId: sourceObject.cardId ?? null,
        }));
        return true;
      }
    }
  }
  // Cloak (Veiled Ascension, MKC; CR 701.58 — „cloak"): wierzch biblioteki
  // UWAGA CO DO NUMERU (audyt PR #102, F5; domknięte w audycie PR #134, F-3):
  // cloak to keyword ACTION, więc siedzi w CR 701 (akcje), NIE w 702 (ability
  // keywords). Komentarze w tym repo cytały najpierw numer z sekcji 702 (od
  // M258), potem numer z wydania CR 2024 (audyt PR #102, F5); bieżące wydania
  // (2025-11-14, 2026-08-07, 2026-09-25) numerują ten blok 701.58a–h, więc całe
  // repo przepisano na 701.58 — stare numery i źródła trzyma pin
  // test/audyt-pr134-2026-09-24-cytaty-cr.test.js (historia:
  // docs/audits/AUDYT_PR102_2026-09-06.md).
  // gracza na pole bitwy TWARZĄ W DÓŁ jako bezimienny stwór 2/2 bez zdolności
  // (jak morph). Rzeczywisty cardId zostaje ukryty (faceDown), a obiekt ma
  // cechy tylko 2/2 (CR 708.2). Wracający na górę po obrocie twarzą do góry
  // odzyskuje cechy karty (turnFaceUp).
  if (effect.type === 'cloak') {
    const controllerId = sourceObject.controllerId;
    const ownLibrary = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === controllerId);
    if (ownLibrary.length === 0) return; // pusta biblioteka — brak karty do cloak
    const topId = ownLibrary[0];
    const topObj = state.objects.get(topId);
    const battleId = `permanent-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, topId, 'battlefield', battleId);
    const cloaked = Object.freeze({
      ...moved,
      faceDown: true,
      kind: 'creature',
      power: 2, toughness: 2,
      types: ['Creature'],
      subtypes: [],
      // M258/F3 (CR 701.58a): zakryty permanent to stwór 2/2 z WARD {2} —
      // pełna mechanika CR 702.21 (decyzja właściciela: żadnych
      // limitations), nie wpis w support.limitations. Keyword + kwota
      // (czyta wardAmountOf).
      keywords: ['ward'],
      // M322 (audyt PR #102, F0+F9) — dwa braki tego samego kształtu:
      //  • 708.2a tłumi DRUKOWANE zdolności, ale 701.58c/d zostawia przy
      //    cloaku procedurę obrotu za koszt morpha/disguise — lista zdolności
      //    zakrycia jest więc TA SAMa co przy rzucie twarzą w dół (provider
      //    `faceDownAbilities`, bez kopiowania jego logiki — L41);
      //  • obrót przywraca zdolności karty z migawki `originalAbilities`
      //    (wprowadzonej w Batch 24 dokładnie dla Willbendera). Cloak brał
      //    kształt face-down z rzutu, ale bez tej migawki — uncovered
      //    permanent zostawał BEZ zdolności karty (zmierzone: `abilities: []`).
      abilities: faceDownAbilities(topObj),
      originalAbilities: Object.freeze([...(topObj.abilities ?? [])]),
      colors: [],
      cardName: null,
      manaCost: 0,
      ward: 2,
      summoningSickness: true,
      tapped: false,
      // M315 (CR 701.58b + ruling WotC 2024-02-02): „Any time you have
      // priority, you can turn a cloaked permanent you control face-up by
      // revealing that it's a creature card ... and paying its mana cost.
      // This is a special action." — flagi dla turn_cloak_face_up
      // (game-state.js). Koszt obrotu = koszt many KARTY (nie zakrycia,
      // które ma mana value 0); tylko karty STWORÓW.
      faceDownOriginal: Object.freeze({
        kind: topObj.kind ?? null,
        colors: Object.freeze([...(topObj.colors ?? [])]),
        subtypes: Object.freeze([...(topObj.subtypes ?? [])]),
        types: Object.freeze([...(topObj.types ?? [])]),
        keywords: Object.freeze([...(topObj.keywords ?? [])]),
        manaCost: topObj.manaCost ?? 0,
        cardName: topObj.cardName ?? null,
        // M321: P/T karty — uncover ma przywrócić pełne ciało (CR 701.58b).
        // Pole `power`/`toughness` obiektu jest nadpisane na 2/2 zakrycia, więc
        // bez tego odkryty cloak zostawał 2/2 (bug z M315: turnFaceUp
        // przywracał nazwę/kolory/koszt, ale nie statystyki).
        power: topObj.power ?? null,
        toughness: topObj.toughness ?? null,
        // M322 (F4): kwota warda też jest cechą karty — zakrycie nadpisuje ją
        // na 2 (701.58a), a obrót ma przywrócić to, co było wydrukowane. Bez
        // tego uncover kasował drukowany ward twardym `ward: null` (poprawny
        // wynik z niepoprawnego źródła — klasa L104; dziś katalog nie ma karty
        // z drukowanym wardem, więc błąd był uśpiony).
        ward: topObj.ward ?? null,
      }),
      // M326 (audyt PR #102, F6): PRZYCZYNA zakrycia jest JAWNA, bo rozróżnienie
      // zakrytych permanentów musi widzieć każdy gracz (CR 708.6 + ruling WotC
      // 2024-02-02: „You must ensure that your face-down spells and permanents
      // can be easily differentiated … as well as what ability caused them to
      // be face down\"). To NIE to samo co `cloakReady`: ta flaga znaczy także
      // „pod spodem jest karta stworu" (ukryte, CR 708.2a) i decyduje o prawie
      // do obrotu, więc zostaje u kontrolera.
      faceDownCause: 'cloak',
      cloakReady: (topObj.types ?? []).includes('Creature') || topObj.kind === 'creature',
      cloakTurnUpCost: (topObj.types ?? []).includes('Creature') || topObj.kind === 'creature'
        ? (topObj.manaCost ?? 0)
        : null,
      // M319/NA1: stały numer kopii („Nazwa (Cloak N)" w celach/kaflach),
      // żeby kilka jednakowych zakrytych dało się rozpoznać — jak tokeny-kopie
      // (M172/D). Znika przy uncover (turn_cloak_face_up).
      copyNumber: nextFaceDownCopyNumber(state),
    });
    state.objects.set(battleId, cloaked);
    // Veiled Ascension (MKC): „Face-down creatures you control enter with a
    // flying counter on them." — wspólny helper (morph/ cloak / inne ścieżki
    // wejścia zakrytych stworów — patrz maybeAddFaceDownFlyingCounter).
    maybeAddFaceDownFlyingCounter(state, controllerId, battleId);
    state.events.push(event('permanent_entered_battlefield', {
      fromId: topId, objectId: battleId, object: cloaked, cardId: cloaked.cardId,
      controllerId, cloaked: true, faceDown: true,
    }));
    return;
  }
  // Batch 56 (CR 122.1): „you get {E}{E}{E}{E}" — jedno zdarzenie na całą
  // pulę (ruling AER: „you get that many energy counters"), licznik należy do
  // GRACZA, nie do permanentu. Wartość bierzemy z `amount` (deskryptor), a nie
  // z liczby symboli w Oracle — jedno źródło prawdy (L41).
  if (effect.type === 'get_energy') {
    const targetPlayerId = effect.targetIndex != null
      ? (state.objects.get(targets[effect.targetIndex])?.controllerId ?? sourceObject.controllerId)
      : sourceObject.controllerId;
    if (!state.players.some((entry) => entry.id === targetPlayerId)) return;
    const amount = effect.amountFrom === 'creatures_attacking_you'
      ? attackersAgainstPlayer(state, sourceObject.controllerId)
      : (effect.amount ?? 1);
    if (amount <= 0) return; // 0 energii = brak zdarzenia (spójnie z addEnergyCounters)
    addEnergyCounters(state, targetPlayerId, amount);
    return;
  }

  // Liczniki radiacji (rad counters — PIP, CR 729.1 / ruling 2024-03-08):
  // „target player gets N rad counters" — zapis wyłącznie przez choke point
  // `addRadCounters` (players.js).
  if (effect.type === 'add_rad_counters') {
    const amount = effect.amount ?? 1;
    if (amount <= 0) return;
    if (effect.scope === 'each_opponent') {
      for (const p of state.players) {
        if (p.id !== sourceObject?.controllerId) addRadCounters(state, p.id, amount);
      }
      return;
    }
    const targetPlayerId = effect.applyTo === 'self'
      ? sourceObject?.controllerId
      : (targets[0] ?? sourceObject?.controllerId);
    if (!state.players.some((entry) => entry.id === targetPlayerId)) return;
    addRadCounters(state, targetPlayerId, amount);
    return;
  }

  if (effect.type === 'create_token') {
    // Liczba tokenów: jawna (amount) albo dynamiczna „commander_casts"
    // (Jyoti — liczba rzuceń commandera z command zone; w obecnym formacie
    // bez command zone zawsze 0, więc 0 tokenów).
    let amount = effect.amount ?? 1;
    if (effect.amount === 'commander_casts') {
      amount = state.players.find((p) => p.id === sourceObject.controllerId)?.commanderCasts ?? 0;
    }
    // Howl of the Night Pack: token za każdy land o zadanym podtypie podstawowym
    // („for each Forest you control") kontrolowany przez źródło.
    if (effect.amount === 'lands_with_subtype_you_control') {
      amount = countLandsWithSubtype(state, sourceObject.controllerId, effect.subtype);
    }
    // Undead Servant: „create a 2/2 black Zombie token for each card named
    // Undead Servant in your graveyard" — liczba dynamiczna równa liczbie
    // kart o danej nazwie (dane, nie warunek na kartę) w grobie kontrolera.
    if (effect.amount === 'cards_named_in_graveyard') {
      // Liczba kopii o tym samym cardId w grobie kontrolera (inne egzemplarze
      // tej samej karty — Undead Servant). Token ma inny cardId, więc nie jest
      // liczony.
      const countCardId = effect.countCardId;
      amount = [...state.objects.values()].filter((object) => object.zone === 'graveyard'
        && object.controllerId === sourceObject.controllerId
        && object.cardId === countCardId).length;
    }
    // Marut: „create a Treasure token for each mana from a Treasure spent
    // to cast it" — liczba dynamiczna równa jednostkom many ze Skarbów
    // wydanym na rzut źródła (wpisane na permanencie przez castPermanent;
    // wejście inną drogą = 0, zgodnie z warunkiem „if mana ... was spent").
    if (effect.amount === 'mana_from_treasure_spent') {
      amount = sourceObject.manaFromTreasureSpent ?? 0;
    }
    // Flurry of Wings (ARB): „Create X ... where X is the number of attacking
    // creatures" — liczba atakujących w toczącym się combacie (liczona przy
    // rozstrzyganiu czaru, jak X z planszy).
    if (effect.amount === 'attacking_creatures_count') {
      amount = state.combat?.attackers?.length ?? 0;
    }
    // Mister Gutsy (PIP, batch 75): „create X Junk tokens, where X is the
    // number of +1/+1 counters on it" — liczba z LKI źródła (formerCounters,
    // CR 603.10 — ta sama konwencja co transfer_counters_on_dies), z fallbackiem
    // do liczników żywego obiektu (trigger może rozstrzygać się, gdy źródło
    // żyje — np. wymuszone poświęcenie w oknie odpowiedzi).
    if (effect.amount === 'counters_on_source') {
      const counterName = effect.counter ?? '+1/+1';
      amount = (sourceObject.formerCounters ?? {})[counterName]
        ?? (sourceObject.counters ?? {})[counterName] ?? 0;
    }
    // Fateful hour (Gather the Townsfolk): przy życiu ≤ N kontroler tworzy
    // inną (większą) liczbę tokenów. Deskryptor generyczny: warunek na życiu.
    if (effect.ifLifeAtMost && effect.amountIfCondition != null) {
      const life = state.players.find((p) => p.id === sourceObject.controllerId)?.life ?? 0;
      if (life <= effect.ifLifeAtMost) amount = effect.amountIfCondition;
    }
    if (!Number.isInteger(amount) || amount < 0) throw new RangeError('Liczba tokenów musi być nieujemna');
    const greatestPower = [...state.objects.values()]
      .filter((object) => object.zone === 'battlefield' && object.controllerId === sourceObject.controllerId && object.kind === 'creature')
      .reduce((max, object) => Math.max(max, effectivePower(object, state) ?? 0), 0);
    const tokenPower = effect.power === 'greatest_power_you_control' ? greatestPower : (effect.power ?? 1);
    const tokenToughness = effect.toughness === 'greatest_power_you_control' ? greatestPower : (effect.toughness ?? 1);
    // M69 (Relic Robber): token tworzy GRACZ-CEL, nie kontroler źródła —
    // „that player creates a token" (combat_damage_to_player niesie
    // damagedPlayerId w context triggera).
    // Batch 68 (Secure the Scene): kontroler przechwycony w tym samym czarze
    // (exile_permanent.captureControllerAs). Brak przechwycenia przy deklarowanym
    // controllerFromCapture = cel zniknął → efekt nic nie robi (ruling: „no token").
    let tokenController = effect.controllerFromEvent
      ? (context[effect.controllerFromEvent] ?? sourceObject.controllerId)
      : sourceObject.controllerId;
    if (effect.controllerFromCapture) {
      const captured = state.spellCaptures?.[sourceObject.id]?.[effect.controllerFromCapture];
      if (captured == null) return;
      tokenController = captured;
    }
    let attachHostId = null;
    if (effect.attachToContext) {
      attachHostId = context?.[effect.attachToContext] ?? null;
      const host = attachHostId ? state.objects.get(attachHostId) : null;
      if (!host || host.zone !== 'battlefield') return;
      const pseudoAura = {
        kind: effect.kind ?? 'aura',
        types: effect.types ?? [],
        subtypes: effect.subtypes ?? [],
        colors: effect.colors ?? [],
        aura: effect.aura ?? null,
      };
      if (!isLegalAuraHost(pseudoAura, host)) return;
      if (isProtectedFromSource(state, host, pseudoAura)) return;
      const hostProtColors = effectiveProtectionFromColors(state, host);
      if (hostProtColors.length > 0 && effectiveColors(pseudoAura).some((c) => hostProtColors.includes(c))) return;
    }
    const createdTokenIds = [];
    for (let i = 0; i < amount; i += 1) {
      const created = createBattlefieldToken(state, tokenController, {
        cardId: effect.cardId,
        name: effect.name,
        kind: effect.kind ?? 'creature',
        power: tokenPower,
        toughness: tokenToughness,
        colors: effect.colors ?? [],
        types: effect.types ?? [],
        subtypes: effect.subtypes ?? [],
        keywords: effect.keywords ?? [],
        // Tokeny z własnymi zdolnościami (Treasure: „{T}, Sacrifice this
        // token: Add one mana of any color") — deskryptory generyczne.
        abilities: effect.abilities ?? [],
        aura: effect.aura ?? null,
        ward: effect.ward ?? effect.aura?.ward ?? null,
        // M69 (Relic Robber — Goblin Construct „This token can't block").
        cantBlock: Boolean(effect.cantBlock),
        // Batch 45 (Crawling Chorus — token Mite z toxic 1, CR 702.164).
        ...(effect.toxic != null ? { toxic: effect.toxic } : {}),
        // M147 (Static Net — Powerstone): token wchodzi TAPNIĘTY.
        tapped: Boolean(effect.tapped),
      });
      if (created?.id && attachHostId != null) {
        attachAuraToCreature(state, created.id, attachHostId);
      }
      createdTokenIds.push(created?.id);
    }
    // „It gains haste until end of turn" (Baral and Kari Zev, ruling TDC
    // 2023-04-14; CR 611.2c) — nadanie CZASOWE (`keywordGrants`), nie
    // wydrukowany keyword: w cleanupie znika, a token zachowuje resztę cech.
    // Deskryptor generyczny (ADR 0002), nie warunek na nazwę karty. Identy
    // tworzonych tokenów zbieramy z `token_created`, żeby nadać DOKŁADNIE im
    // (kolejność strefy bywa zajęta przez inne efekty tego samego kroku).
    for (const keyword of effect.keywordsUntilEndOfTurn ?? []) {
      for (const created of createdTokenIds) grantKeywordsUntilEndOfTurn(state, created, [keyword]);
    }
    return;
  }
  // M109 (Tiller of Flesh — incubate N, CR 701.53): „Create an Incubator token
  // with N +1/+1 counters on it and ”{2}: Transform this token.” It transforms
  // into a 0/0 Phyrexian artifact creature." Token jest DWUSTRONNY (CR 707.8a):
  // strona przednia to artefakt, tylna — artefaktowy stwór 0/0; liczniki
  // zostają na permanencie po przemianie (CR 707.9), więc na stole to N/N.
  if (effect.type === 'incubate') {
    const amount = effect.amount ?? 2;
    if (!Number.isInteger(amount) || amount < 0) throw new RangeError('Incubate wymaga nieujemnej liczby liczników');
    const token = createBattlefieldToken(state, sourceObject.controllerId, {
      cardId: 'token_incubator', name: 'Incubator', kind: 'artifact',
      power: null, toughness: null, colors: [],
      types: ['Artifact', 'Token'], subtypes: ['Incubator'], keywords: [],
      abilities: [Object.freeze({
        type: 'activated', timing: 'instant', keyword: null,
        cost: Object.freeze({ mana: 2 }),
        effect: Object.freeze({ type: 'transform' }),
        trigger: null, targets: null, cycling: null, condition: null, pump: null,
        keywords: null, oncePerTurn: false, mustAttack: false,
      })],
      transformTo: {
        cardId: 'token_phyrexian', cardName: 'Phyrexian',
        kind: 'creature', power: 0, toughness: 0,
        types: ['Artifact', 'Creature', 'Token'], subtypes: ['Phyrexian'],
        keywords: [], abilities: [],
      },
      // M264/2.3 (CR 701.53 + 707.8a): Incubator to dwustronny token
      // „z własnym zestawem cech" — zna front pary, więc ewentualna kopia
      // Phyrexiana (tył) policzy MV 0 i reset K5 zadziała jak dla każdego
      // dwustronnego obiektu (bez tego frontFaceId ginął na zawsze).
      frontFaceId: 'token_incubator',
    });
    if (amount > 0) addCounter(state, token.id, '+1/+1', amount);
    return;
  }
  // M109 (Spare from Evil): „Creatures you control gain protection from
  // non-Human creatures until end of turn." Zbiór objętych stworów ustala się
  // W CHWILI ROZSTRZYGNIĘCIA (CR 611.2c) — stwór, który wejdzie później,
  // ochrony nie dostaje. Deskryptor jakości jest generyczny (ADR 0002).
  if (effect.type === 'grant_protection_until_end_of_turn') {
    const controllerId = sourceObject.controllerId;
    const objectIds = state.zones.battlefield.filter((id) => {
      const object = state.objects.get(id);
      return object?.zone === 'battlefield' && object.kind === 'creature'
        && object.controllerId === controllerId;
    });
    state.untilEndOfTurnProtections = [
      ...(state.untilEndOfTurnProtections ?? []),
      Object.freeze({
        controllerId,
        objectIds: Object.freeze([...objectIds]),
        quality: Object.freeze({ ...(effect.protection ?? {}) }),
      }),
    ];
    state.events.push(event('protection_granted', {
      playerId: controllerId, objectIds: [...objectIds],
      sourceCardId: sourceObject.cardId ?? null,
      protection: { ...(effect.protection ?? {}) },
    }));
    return;
  }
  if (effect.type === 'buff_creatures_you_control') {
    // Globalny buff do końca tury (Angel of the Dawn +1/+1 vigilance, Your
    // Temple — indestructible): efekt CIĄGŁY do końca tury, ale CR 611.2c —
    // „the set of objects it affects is determined when that continuous
    // effect begins" — zbiór stworów ustala się W CHWILI ROZSTRZYGNIĘCIA.
    // Wpis niesie więc listę objectIds; stwór, który wejdzie później, buffa
    // NIE dostaje (M101/B2 — wcześniej wpis był bezlistowy i łapał wszystko,
    // co pojawiło się do końca tury).
    // Batch 43 (Rush of Battle): „Warrior creatures you control gain lifelink"
    // — opcjonalny filtr `subtype` zawęża zbiór (ustalany przy rozstrzygnięciu,
    // CR 611.2c — jak cała lista objectIds).
    const buffIds = affectedCreatureIds(state, sourceObject.controllerId, false)
      .filter((id) => !effect.subtype
        || hasCreatureType(state.objects.get(id), effect.subtype, state));
    state.untilEndOfTurnBuffs = [
      ...(state.untilEndOfTurnBuffs ?? []),
      Object.freeze({
        // D4b (CR 613.7b): znacznik efektu — porządek w warstwie 6 (keywordy).
        ts: nextTimestamp(state),
        controllerId: sourceObject.controllerId,
        opponent: false,
        objectIds: Object.freeze(buffIds),
        power: effect.power ?? 0,
        toughness: effect.toughness ?? 0,
        keywords: Object.freeze([...(effect.keywords ?? [])]),
      }),
    ];
    emitMassBuff(state, sourceObject, state.untilEndOfTurnBuffs[state.untilEndOfTurnBuffs.length - 1], 'yours');
    return;
  }
  if (effect.type === 'buff_attacking_creatures') {
    // Batch 51 (Thunderstaff): „Attacking creatures get +1/+0 until end of
    // turn." — zbiór objętych stworów ustala się W CHWILI ROZSTRZYGNIĘCIA
    // (CR 611.2c), więc stwór wchodzący na pole bitwy później buffa NIE
    // dostaje (ten sam wzorzec co buff_creatures_you_control, M101/B2).
    // Poza walką `state.combat` jest pusty — efekt legalnie nic nie robi.
    const attackerIds = state.combat?.attackers ?? [];
    const buffIds = attackerIds.filter((objectId) => {
      // CR 702.91a (battle cry): „each OTHER attacking creature" — źródło
      // samego siebie nie buffuje, więc deskryptor niesie `excludeSource`.
      // Opcja jest generyczna (ADR 0002): silnik nie zna nazwy karty.
      if (effect.excludeSource === true && objectId === sourceObject.id) return false;
      const object = state.objects.get(objectId);
      return object && object.zone === 'battlefield' && object.kind === 'creature';
    });
    if (buffIds.length === 0) return;
    state.untilEndOfTurnBuffs = [
      ...(state.untilEndOfTurnBuffs ?? []),
      Object.freeze({
        // D4b (CR 613.7b): znacznik efektu — porządek w warstwie 6 (keywordy).
        ts: nextTimestamp(state),
        controllerId: sourceObject.controllerId,
        opponent: false,
        objectIds: Object.freeze(buffIds),
        power: effect.power ?? 0,
        toughness: effect.toughness ?? 0,
        keywords: Object.freeze([...(effect.keywords ?? [])]),
      }),
    ];
    emitMassBuff(state, sourceObject, state.untilEndOfTurnBuffs[state.untilEndOfTurnBuffs.length - 1], 'attacking');
    return;
  }
  if (effect.type === 'buff_creature_until_end_of_turn') {
    // Altar of the Goyf: „Whenever a creature you control attacks alone, it
    // gets +X/+X until end of turn, where X is the number of card types among
    // cards in all graveyards." — pump TYLKO celu (atakującego) do końca tury.
    // Wartość X dynamiczna (card_types_in_all_graveyards), liczona przy
    // rozstrzygnięciu (jak pump source_power / card_types).
    // M254/E (zgłoszenie właściciela, Altar of the Goyf): trigger
    // `attacks_alone` niesie atakującego w `context.attackerId`. Zdolność
    // siedzi na ARTEFAKCIE („whenever a creature you control attacks alone,
    // IT gets +X/+X"), więc bez tego spadku efekt pumpował ŹRÓDŁO — a źródło
    // nie jest stworem, więc wychodziło „trigger bez efektu (nie było czego
    // wykonać)". Ten sam wzorzec co `exalted_pump` wyżej (ADR 0002: reguła po
    // treści efektu, nie po tym, kto niesie zdolność).
    const targetId = targets[0] ?? context?.attackerId ?? sourceObject.id;
    const target = state.objects.get(targetId);
    if (!target || target.zone !== 'battlefield' || target.kind !== 'creature') return; // CR 608.2b
    const power = resolvePumpDelta(effect.power, state, sourceObject);
    const toughness = resolvePumpDelta(effect.toughness, state, sourceObject);
    const keywords = Object.freeze([...(effect.keywords ?? [])]);
    state.untilEndOfTurnBuffs = [
      ...(state.untilEndOfTurnBuffs ?? []),
      Object.freeze({
        // D4b (CR 613.7b): znacznik efektu — porządek w warstwie 6 (keywordy).
        ts: nextTimestamp(state),
        objectId: targetId,
        controllerId: target.controllerId,
        opponent: false,
        power,
        toughness,
        keywords,
      }),
    ];
    // M255/A (pętla jakości Żywym Testerem, Kulrath Mystic): skutek bez
    // zdarzenia jest dla reszty systemu NIEWIDZIALNY, a `resolveTrigger`
    // czyta „0 nowych zdarzeń” jako „trigger bez efektu” — log mówił
    // graczowi „nie było czego wykonać” w chwili, gdy stwór realnie dostał
    // +2/+0 i czujność (klasa M138/Z4 dla `set_base_pt_until_end_of_turn`).
    // Ten sam wzorzec co masowe buffy (`emitMassBuff`): buff ogłasza się
    // zdarzeniem, nawet gdy jedyną zmianą jest wpis w `untilEndOfTurnBuffs`.
    // Dotyczy też Altara of the Goyf po naprawie M254/E — tam komunikat był
    // prawdziwy (pompowany był artefakt), teraz byłby kłamstwem.
    state.events.push(event('stats_modified', {
      objectId: targetId,
      cardId: target.cardId,
      powerModifier: power,
      toughnessModifier: toughness,
      untilEndOfTurn: true,
    }));
    if (keywords.length > 0) {
      state.events.push(event('keyword_granted', {
        objectId: targetId,
        cardId: target.cardId,
        keywords: [...keywords],
        untilEndOfTurn: true,
      }));
    }
    return;
  }
  // M115 (Krumar Initiate, TDM): „This creature endures X" — X z kosztu
  // aktywacji. Endure to WYBÓR kontrolera (CR: X liczników +1/+1 na źródle
  // albo token Spirit X/X) — kolejkujemy tę samą decyzję, co endure z ETB
  // (Kin-Tree Nurturer), tylko z wartością dynamiczną.
  if (effect.type === 'endure_x') {
    const amount = effect.amount ?? context?.xValue ?? 0;
    if (!Number.isInteger(amount) || amount <= 0) return; // endure 0 nic nie robi
    const controllerId = sourceObject.controllerId;
    state.pendingEndures.push({
      playerId: controllerId,
      sourceId: sourceObject.id,
      counters: amount,
      restorePriorityTo: state.turn.priorityPlayerId,
    });
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('endure_choice_required', {
      playerId: controllerId, sourceId: sourceObject.id,
      cardId: sourceObject.cardId ?? null, counters: amount,
    }));
    return true;
  }
  if (effect.type === 'mill_cards') {
    const amount = effect.amount ?? 0;
    if (!Number.isInteger(amount) || amount < 0) throw new RangeError('Mill wymaga nieujemnej liczby kart');
    const enchantedHost = effect.applyTo === 'enchanted_controller' && sourceObject.attachedTo
      ? state.objects.get(sourceObject.attachedTo)
      : null;
    if (effect.applyTo === 'enchanted_controller' && (!enchantedHost || enchantedHost.zone !== 'battlefield')) {
      return; // aura odpięta w oknie odpowiedzi — brak skutku (CR 608.2b)
    }
    const targetPlayerId = millTargetPlayerId(state, effect, sourceObject, targets, context);
    if (effect.applyTo === 'enchanted_player' && !targetPlayerId) return;
    millTopCardsForPlayer(state, targetPlayerId, amount);
    return;
  }

  if (effect.type === 'search_library_to_battlefield') {
    // „You may search your library for a card with qualifier, put it onto the
    // battlefield [tapped], then shuffle" (Kor Cartographer, Dawntreader Elk;
    // Temat 6 — CR 701.23b). Którą kartę wziąć (i czy w ogóle szukać) wybiera
    // GRACZ: blokująca decyzja resolve_search_choice; sam ruch + tasowanie
    // wykonuje komenda.
    // Batch 58/B6 (Prishe's Wanderings): efekt może nieść linkę refleksyjną
    // („When you search your library this way, ...") — zdolność bierzemy ze
    // ŹRÓDŁA (czar na stosie ma pełną listę zdolności karty; wzorzec
    // `reflexive_discard`/`reflexive_sacrifice`).
    const reflexiveEvent = effect.reflexiveEvent ?? null;
    const reflexiveAbility = reflexiveEvent
      ? ((sourceObject?.abilities ?? []).find((a) => a?.trigger?.event === reflexiveEvent) ?? null)
      : null;
    return queueSearchChoice(state, sourceObject, {
      qualifier: effect.qualifier ?? {},
      destination: 'battlefield',
      entersTapped: Boolean(effect.entersTapped),
      reflexiveEvent,
      reflexiveAbility,
    });
  }
  if (effect.type === 'search_basic_land_morbid') {
    // Caravan Vigil (Temat 6): search basic land → ręka; Morbid (stwór zginął
    // w tej turze) → pole bitwy zamiast ręki. Wybór karty należy do gracza.
    // Caravan Vigil (CR): „Search your library for a basic land ... put it
    // into your hand, then shuffle. Morbid — You MAY put that card onto the
    // battlefield instead of into your hand if a creature died this turn."
    // Ręka jest ZAWSZE dozwolona; przy morbid gracz wybiera ręka ALBO pole bitwy.
    const toBattlefield = Boolean(state.creatureDiedThisTurn);
    return queueSearchChoice(state, sourceObject, {
      qualifier: { types: ['Basic', 'Land'] },
      destination: 'hand',
      destinations: toBattlefield ? ['hand', 'battlefield'] : null,
      entersTapped: false,
    });
  }
  if (effect.type === 'search_library_two_cards_hand_and_grave') {
    // Final Parting (DOM): „Search your library for two cards. Put one into
    // your hand and the other into your graveyard. Then shuffle.” — dwa
    // OBOWIĄZKOWE wybory (bez kryterium = bez fail to find): najpierw karta
    // do ręki, potem łańcuchem (jak Springbloom) karta do grobu.
    return queueSearchChoice(state, sourceObject, {
      qualifier: {},
      destination: 'hand',
      entersTapped: false,
      mandatory: true, revealFound: false, singleSearchChain: true,
      chain: { remaining: 1, destination: 'graveyard', qualifier: {}, mandatory: true },
    });
  }
  if (effect.type === 'search_library_to_hand') {
    // „You may search your library for a card with qualifier, reveal it, put
    // it into your hand, then shuffle" (Pilgrim's Eye; loch — Secret
    // Entrance; Temat 6). Wybór karty należy do gracza.
    // Batch 66 (Cazur / Partner with): target PLAYER przeszukuje SWOJĄ
    // bibliotekę. Cel wybrano przy położeniu triggera na stos; gdy zniknie
    // (gracz nie znika w aktywnej grze), brak id daje bezpieczny no-op.
    const searchPlayerId = effect.playerFromTarget
      ? targets[effect.targetIndex ?? 0]
      : null;
    if (effect.playerFromTarget && !state.players.some((player) => player.id === searchPlayerId)) return;
    return queueSearchChoice(state, sourceObject, {
      qualifier: resolveSearchQualifier(effect.qualifier, sourceObject),
      destination: 'hand',
      entersTapped: false,
      playerId: searchPlayerId,
    });
  }
  // M174/E (Halo Forager, MOM): „you may pay {X}. When you do, you may cast
  // target instant or sorcery card with mana value X from a graveyard
  // without paying its mana cost. If that spell would be put into a
  // graveyard, exile it instead." Model: JEDNA decyzja (wybór karty = X i
  // rzut; rezygnacja = nic) — wzorzec pendingMadnessCast/Epic; kandydaci
  // liczeni ŻYWO w playerView (dowolny grób, MV == X, w zakresie epicCastOffers).
  // Batch 57/B6a (Baral and Kari Zev, ruling TDC 2023-04-14): „you may cast a
  // spell with lesser mana value that shares a card type with it from your hand
  // without paying its mana cost" — decyzja BLOKUJĄCA (rzut następuje w trakcie
  // rozstrzygania zdolności, więc timing czaru jest ignorowany). Kandydatów
  // (i wspólny typ / próg MV) liczy jedyny predykat w game-state (L48:
  // oferta = walidacja); zdolność nie zna żadnej nazwy karty (ADR 0002).
  if (effect.type === 'free_cast_from_hand') {
    const castTypes = (context.spellCardTypes ?? []).filter((t) => t === 'Instant' || t === 'Sorcery');
    state.pendingHandFreeCast = {
      playerId: sourceObject.controllerId,
      sourceId: sourceObject.id,
      sourceCardId: sourceObject.cardId ?? null,
      cardTypes: castTypes,
      maxManaValue: context.spellManaValue ?? 0,
      // „If you don't, create First Mate Ragavan …" — efekt rezygnacji jest
      // CZĘŚCIĄ TEJ SAMEJ decyzji (deskryptor w danych karty). Bez niego
      // odmowa byłaby pustym ruchem i bot zawsze brałby pierwszą ofertę.
      elseEffect: effect.elseEffect ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = sourceObject.controllerId;
    state.events.push(event('hand_free_cast_required', {
      // Skutek rezygnacji jedzie z decyzją do widoku i logu (jedno źródło —
      // `elseEffectSummary`); panel nazywa go w etykiecie przycisku, więc
      // gracz widzi, CO dostaje, gdy nie rzuci czaru.
      ...(effect.elseEffect ? { alternative: elseEffectSummary(effect.elseEffect) } : {}),
      playerId: sourceObject.controllerId, sourceCardId: sourceObject.cardId ?? null,
      maxManaValue: context.spellManaValue ?? 0, cardTypes: castTypes,
    }));
    return true;
  }
  if (effect.type === 'pay_x_cast_from_graveyard') {
    state.pendingGraveFreeCast = {
      playerId: sourceObject.controllerId,
      sourceCardId: sourceObject.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
      stage: 'x',
      xValue: null,
      objectId: null,
      cardId: null,
    };
    state.turn.priorityPlayerId = sourceObject.controllerId;
    state.events.push(event('grave_free_cast_required', {
      playerId: sourceObject.controllerId, sourceCardId: sourceObject.cardId ?? null,
      stage: 'x',
    }));
    return true;
  }
  if (effect.type === 'amass') {
    // Amass N: wybierz istniejącą Army kontrolera albo utwórz 0/0 Army,
    // następnie połóż N liczników +1/+1. Deskryptor nie zna nazwy karty.
    const amount = effect.amount ?? 0;
    if (!Number.isInteger(amount) || amount < 0) throw new RangeError('Amass wymaga nieujemnej liczby liczników');
    const subtype = effect.subtype ?? 'Orc';
    const armies = [...state.objects.values()].filter((object) => object.zone === 'battlefield'
      && object.controllerId === sourceObject.controllerId && object.kind === 'creature'
      && hasCreatureType(object, 'Army', state));
    // CR 701.47: „Amass N — Choose an Army you control or create one" — przy
    // 2+ armiach gracz wybiera (blokująca decyzja resolve_amass_choice).
    if (armies.length > 1) {
      state.pendingAmass = {
        playerId: sourceObject.controllerId,
        armyIds: armies.map((a) => a.id),
        amount, subtype,
        sourceCardId: sourceObject.cardId ?? null,
        restorePriorityTo: state.turn.priorityPlayerId,
      };
      state.turn.priorityPlayerId = sourceObject.controllerId;
      state.events.push(event('amass_choice_required', {
        playerId: sourceObject.controllerId, armyIds: armies.map((a) => a.id),
        amount, cardId: sourceObject.cardId,
      }));
      return true;
    }
    let army = armies[0];
    if (!army) {
      army = createBattlefieldToken(state, sourceObject.controllerId, {
        cardId: effect.cardId ?? `token_${String(subtype).toLowerCase()}_army`,
        name: effect.name ?? `${subtype} Army`,
        kind: 'creature', power: 0, toughness: 0,
        colors: effect.colors ?? ['B'], types: ['Creature'], subtypes: [subtype, 'Army'],
      });
    }
    if (amount > 0) addCounter(state, army.id, '+1/+1', amount);
    return;
  }
  if (effect.type === 'buff_land_creatures') {
    // Wzmocnienie wszystkich land creatures kontrolera źródła do końca tury
    // (Jyoti: „land creatures you control get +X/+X until end of turn, where
    // X is Jyoti's power"). Land creature = kind creature + typ Land.
    const power = resolvePumpDelta(effect.power, state, sourceObject);
    const toughness = resolvePumpDelta(effect.toughness, state, sourceObject);
    const buffed = [];
    for (const object of landCreaturesYouControl(state, sourceObject.controllerId)) {
      modifyStats(state, object.id, { power, toughness });
      buffed.push(object.id);
    }
    if (buffed.length > 0) {
      emitMassBuff(state, sourceObject, { objectIds: buffed, power, toughness, keywords: [] }, 'your_lands');
    }
    return;
  }
  if (effect.type === 'draw_cards') {
    // Dobranie N kart przez kontrolera źródła (Phyrexian Rager, Evangel of
    // Synthesis) albo GRACZA-CELU przy applyTo:'target' (Inspiration:
    // „Target player draws two cards"). Pusta biblioteka NIE kończy tu gry —
    // przegraną z powodu pustej biblioteki rozstrzyga próba dobrania w kroku
    // draw (jak dotąd); efekt karty po prostu nie dobiera niczego więcej.
    const amount = effect.amount ?? 1;
    if (!Number.isInteger(amount) || amount < 1) throw new RangeError('Dobranie wymaga dodatniej liczby kart');
    // M67 (Batch 27): cel-gracz jak w discard_cards (Dementia Bat) — targets[0].
    const targetPlayerId = effect.applyTo === 'target' ? targets[0] : sourceObject.controllerId;
    if (effect.applyTo === 'target' && !state.players.some((entry) => entry.id === targetPlayerId)) {
      throw new Error('Nieprawidłowy gracz-cel dobrania');
    }
    drawPlayerCards(state, targetPlayerId, amount, 'effect');
    return;
  }
  if (effect.type === 'mill_both_players') {
    // Ghoulcaller's Bell: „{T}: Each player mills a card." — mieli OBAJ gracze
    // (własną bibliotekę i przeciwnika). Pełna ścieżka mill_cards (ochrona
    // scry/surveil, eventy card_milled) — reużywana per gracz.
    const amount = effect.amount ?? 1;
    if (!Number.isInteger(amount) || amount < 1) throw new RangeError('Mill wymaga dodatniej liczby kart');
    const opponentId = state.players.find((p) => p.id !== sourceObject.controllerId)?.id;
    applyEffect(state, { type: 'mill_cards', amount }, sourceObject, [sourceObject.controllerId], context);
    if (opponentId) applyEffect(state, { type: 'mill_cards', amount }, sourceObject, [opponentId], context);
    return;
  }
  if (effect.type === 'draw_cards_both_players') {
    const amount = effect.amount ?? 1;
    if (!Number.isInteger(amount) || amount < 1) throw new RangeError('Dobranie wymaga dodatniej liczby kart');
    const targetId = targets[0];
    drawPlayerCards(state, sourceObject.controllerId, amount, 'effect');
    if (targetId && state.players.some((p) => p.id === targetId)) {
      drawPlayerCards(state, targetId, amount, 'effect');
    }
    return;
  }
  if (effect.type === 'animate_permanent_until_end_of_turn') {
    // Bez celów (crew — Irontread Crusher animuje SIEBIE) źródło jest celem.
    const targetId = targets[0] ?? sourceObject.id;
    if (targetId) {
      animatePermanentUntilEndOfTurn(state, targetId, {
        power: effect.power,
        toughness: effect.toughness,
        typesAdd: effect.typesAdd ?? [],
        subtypesAdd: effect.subtypesAdd ?? [],
        keywordsAdd: effect.keywordsAdd ?? [],
        retainTypes: effect.retainTypes ?? true,
      });
    }
    return;
  }
  if (effect.type === 'discard_cards' || effect.type === 'exile_cards_from_hand') {
    // Batch 77/E3: `exile_cards_from_hand` („Target opponent exiles two cards
    // from their hand", Aim for the Head) dzieli z discardem CAŁĄ decyzję —
    // wybiera gracz, z którego ręki karty odchodzą; ruling 2021-11-19: „If the
    // target opponent only has one card in hand, they will exile that card."
    // (= `shouldAutoDiscard` przy min(N, ręka)). Różni się tylko strefą
    // docelową (`destination`), czytaną w `discardCardsForced` (L41).
    const destination = effect.type === 'exile_cards_from_hand' ? 'exile' : 'graveyard';
    if (destination === 'exile' && effect.reflexiveEvent) {
      throw new RangeError('exile_cards_from_hand nie ma refleksu „discard this way"');
    }
    // Odrzucenie N kart (Temat 4 — CR 701.9b: wybór należy do gracza, który
    // odrzuca). applyTo: 'target' → GRACZ-CEL wybiera (Dementia Bat: „Target
    // player discards two cards"); bez applyTo → kontroler źródła wybiera
    // (Evangel: „draw a card, then discard a card"). Blokująca decyzja
    // resolve_discard_choice — czar czeka na stosie (pendingSpell), jak przy
    // surveil; sekwencyjnie po jednej karcie (Plague Reaver-style count > 1).
    const amount = effect.amount ?? 1;
    if (!Number.isInteger(amount) || amount < 1) throw new RangeError('Odrzucenie wymaga dodatniej liczby kart');
    const playerId = effect.applyTo === 'target' ? targets[0] : sourceObject.controllerId;
    if (effect.applyTo === 'target' && !state.players.some((entry) => entry.id === playerId)) {
      throw new Error('Nieprawidłowy gracz-cel odrzucenia');
    }
    const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === playerId);
    if (handIds.length === 0) return; // brak kart — nic do odrzucenia
    // M361/B2 (ZŁOTO, Talion's Messenger; Scryfall ruling 2023-09-01, ADR 0030):
    // „a second 'reflexive' ability triggers when you discard a card this
    // way" — odrzut z linką refleksywną (effect.reflexiveEvent) emituje
    // zdarzenie refleksu PO faktycznym odrzuceniu (jak reflexive_sacrifice
    // w Glorifierze). Snapshot zdolności bierzemy już teraz (źródło mogło
    // odejść przed rozstrzygnięciem — refleks odpala z LKI, CR 603.10).
    const reflexiveEvent = effect.reflexiveEvent ?? null;
    const reflexiveSnapshot = reflexiveEvent ? (sourceObject?.zone === 'battlefield'
      ? effectiveAbilities(sourceObject)
      : (sourceObject?.lkiPrint?.abilities ?? [])
    ).find((a) => a?.trigger?.event === reflexiveEvent) ?? null : null;
    // Znalezisko A: wymuszony discard całości bez decyzji (czar kontynuuje).
    if (shouldAutoDiscard({ count: Math.min(amount, handIds.length), candidateIds: handIds })) {
      discardCardsForced(state, {
        playerId, cardIds: [...handIds], purpose: 'effect',
        sourceCardId: sourceObject.cardId ?? null, restorePriorityTo: state.turn.priorityPlayerId,
        destination,
      });
      // Ścieżka auto też odrzuca („this way") — refleks należy się tak samo.
      if (reflexiveEvent && handIds.length > 0) {
        state.events.push(event(reflexiveEvent, {
          sourceId: sourceObject.id, cardId: sourceObject?.cardId ?? null,
          playerId, discardedCount: handIds.length,
          reflexiveAbility: reflexiveSnapshot ? Object.freeze({ ...reflexiveSnapshot }) : null,
        }));
      }
      return;
    }
    state.pendingDiscardChoice = {
      playerId,
      count: Math.min(amount, handIds.length),
      handIds,
      purpose: 'effect',
      sourceCardId: sourceObject.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
      sourceId: sourceObject.id,
      reflexiveEvent,
      reflexiveAbility: reflexiveSnapshot ? Object.freeze({ ...reflexiveSnapshot }) : null,
      // Klucz tylko przy wygnaniu — odciski dotychczasowych decyzji discard
      // (replaye, golden master) zostają bit w bit.
      ...(destination === 'exile' ? { destination } : {}),
    };
    state.turn.priorityPlayerId = playerId;
    state.events.push(event('discard_choice_required', {
      playerId, count: Math.min(amount, handIds.length), cardIds: [...handIds],
      purpose: 'effect', sourceCardId: sourceObject.cardId ?? null,
      ...(destination === 'exile' ? { destination } : {}),
    }));
    // Blokująca decyzja — rozstrzyganie czaru czeka (state.pendingSpell).
    return true;
  }
  if (effect.type === 'lose_life') {
    // Utrata życia (Delta Bloodflies: „each opponent loses 1 life"; loch
    // Undercity — Trap!: „target player loses 5 life"). To NIE są obrażenia
    // (nie odpalają triggerów damage i nie da się ich zapobiec jak obrażeniom).
    if (!Number.isInteger(effect.amount) || effect.amount < 1) throw new RangeError('Utrata życia musi być dodatnia');
    // „That player loses 1 life" (Nightshade Harvester — trigger wejścia
    // landa przeciwnika): cel z kontekstu zdarzenia, nie z deskryptora.
    if (effect.applyTo === 'event_player') {
      const eventPlayerId = context?.enteredControllerId;
      if (eventPlayerId && state.players.some((player) => player.id === eventPlayerId)) {
        changeLife(state, eventPlayerId, -effect.amount);
      }
      return;
    }
    if (effect.scope === 'target') {
      // CR 119.3: utrata życia wybranego gracza, nie wszystkich przeciwników.
      const targetId = targets[effect.targetIndex ?? 0];
      if (state.players.some(player => player.id === targetId)) changeLife(state, targetId, -effect.amount);
      return;
    }
    if (effect.targetPlayerId != null) {
      if (!state.players.some((player) => player.id === effect.targetPlayerId)) {
        throw new Error('Nieznany cel utraty życia');
      }
      changeLife(state, effect.targetPlayerId, -effect.amount);
      return;
    }
    const scope = effect.scope ?? 'each_opponent';
    for (const player of state.players) {
      const isOpponent = player.id !== sourceObject.controllerId;
      if (scope === 'each_opponent' && !isOpponent) continue;
      if (scope === 'controller' && isOpponent) continue;
      changeLife(state, player.id, -effect.amount);
    }
    return;
  }
  if (effect.type === 'goad') {
    // Goad (CR 701.15, loch Undercity — Arena): „goad target creature" —
    // stwór musi atakować w każdym combacie do końca tury.
    const targetId = targets[0];
    if (!targetId) return;
    // CR 608.2b: cel zniknął z pola bitwy przed rozstrzygnięciem — brak efektu.
    const goadTarget = state.objects.get(targetId);
    if (!goadTarget || goadTarget.zone !== 'battlefield' || goadTarget.kind !== 'creature') return;
    goadUntilNextTurn(state, targetId, sourceObject.controllerId);
    return;
  }
  if (effect.type === 'grant_abilities') {
    // Deskryptor rozróżnia dwa generyczne czasy trwania:
    //  - domyślny „do końca tury” (Fake Your Own Death; tylko creature),
    //  - „until source is cast from exile” (linkowany obiekt; dowolny
    //    permanent, np. land). Rdzeń nie zna nazwy karty (ADR 0002).
    const targetId = targets[0] ?? sourceObject.id;
    // CR 608.2b: cel zniknął z pola bitwy przed rozstrzygnięciem — brak efektu,
    // w tym brak pozwolenia rzutu (zdolność z jedynym celem fizzluje wcześniej,
    // a ten guard chroni bezpośrednie wywołania applyEffect).
    const grantTarget = state.objects.get(targetId);
    if (!grantTarget || grantTarget.zone !== 'battlefield') return;
    if (effect.duration === LINKED_EXILE_CAST_DURATION) {
      grantAbilitiesUntilSourceCastFromExile(
        state, targetId, effect.abilities ?? [], sourceObject.id,
      );
      // Pozwolenie jest przywiązane do tego konkretnego obiektu w exile.
      // Jeżeli źródło opuściło exile w odpowiedzi, land nadal dostaje grant
      // (ruling), lecz nie istnieje obiekt, któremu można nadać permission.
      const liveSource = state.objects.get(sourceObject.id);
      if (liveSource?.zone === 'exile') {
        state.objects.set(liveSource.id, Object.freeze({
          ...liveSource,
          linkedExileCastPermission: linkedExileCastPermission(sourceObject.controllerId),
        }));
      }
      return;
    }
    if (grantTarget.kind !== 'creature') return;
    grantAbilitiesUntilEndOfTurn(state, targetId, effect.abilities ?? []);
    return;
  }
  if (effect.type === 'grant_keywords_until_end_of_turn') {
    // Nadanie keywordów celowi „do końca tury" (Stirring Bard: menace, haste).
    const targetId = targets[0] ?? sourceObject.id;
    // CR 608.2b: cel zniknął z pola bitwy przed rozstrzygnięciem — brak efektu.
    const keywordTarget = state.objects.get(targetId);
    if (!keywordTarget || keywordTarget.zone !== 'battlefield' || keywordTarget.kind !== 'creature') return;
    grantKeywordsUntilEndOfTurn(state, targetId, effect.keywords ?? []);
    return;
  }
  if (effect.type === 'become_basic_land_type') {
    // Unstable Frontier: „target land you control becomes the basic land type
    // of your choice until end of turn" (Temat 5 — CR 305.7): typ WYBIERA
    // kontroler (blokująca decyzja resolve_land_type_choice). Samą zmianę
    // typu wykonuje komenda; efekt tylko kolejkuje decyzję.
    const targetId = targets[0];
    if (!targetId) return;
    const target = state.objects.get(targetId);
    if (!target || target.zone !== 'battlefield') return;
    state.pendingLandTypeChoice = {
      playerId: sourceObject.controllerId,
      targetId,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = sourceObject.controllerId;
    state.events.push(event('land_type_choice_required', {
      playerId: sourceObject.controllerId, targetId, sourceCardId: sourceObject.cardId ?? null,
    }));
    return;
  }
  if (effect.type === 'return_to_battlefield_tapped') {
    // Powrót obiektu z grobu na pole bitwy TAPNIĘTEGO pod kontrolą właściciela
    // (Fake Your Own Death). Cel domyślny: samo źródło (trigger „when this
    // creature dies" — obiekt jest już w grobie po zmianie strefy).
    const targetId = targets[0] ?? sourceObject.id;
    const object = state.objects.get(targetId);
    // Obiekt mógł już wrócić na pole bitwy (dwa nadane triggery „dies" na tym
    // samym stworze — drugi widzi już nowy obiekt, CR 400.7): efekt nic nie robi.
    if (!object || object.zone !== 'graveyard') return;
    const riot = riotForEffectEntry(state, object, effect, sourceObject, targets, context);
    if (riot.pending) return true;
    const newId = `permanent-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'battlefield', newId);
    const permanent = Object.freeze({ ...moved, tapped: true, summoningSickness: true });
    state.objects.set(newId, permanent);
    applyRiotOnEntry(state, newId, riot.choices, targetId);
    // M273 (błąd #24, CR 122.6 + 614.1c): liczniki WEJŚCIA obowiązują przy
    // każdym wejściu na pole bitwy, także przy reanimacji — bez nich
    // Servant of the Scale wraca jako 0/0 i ginie od razu (CR 704.5f).
    applyEnterCounters(state, newId);
    // Batch 77 / E2 (Retrofitted Transmogrant): „Return this card from your
    // graveyard to the battlefield tapped WITH TWO +1/+1 COUNTERS ON IT." —
    // liczniki z deskryptora efektu kładzione na NOWY obiekt (CR 400.7) jako
    // część tego samego wejścia; przed nim efekt nie miał czytelnika pola.
    for (const [counter, amount] of Object.entries(effect.counters ?? {})) {
      if (!Number.isInteger(amount) || amount <= 0) throw new RangeError('return_to_battlefield_tapped: liczba liczników musi być dodatnia');
      addCounter(state, newId, counter, amount);
    }
    state.events.push(event('object_moved', { fromId: targetId, object: state.objects.get(newId), fromZone: 'graveyard', toZone: 'battlefield' }));
    return;
  }
  if (effect.type === 'gain_life') {
    // Batch 43 (Severed Strands): „You gain life equal to the sacrificed
    // creature's toughness" — kwota z LKI poświęconego stwora (koszt rzutu),
    // niesiona na obiekcie stosu przez castSpell (sacrificedToughness).
    // Batch 74 (Grollub): dynamiczna kwota z kontekstu (`amountFrom: 'damageAmount'`)
    // oraz `scope: 'each_opponent'` — każdy przeciwnik zyskuje tyle życia (APNAP).
    const amount = effect.amountFromSacrificedToughness
      ? Math.max(0, sourceObject.sacrificedToughness ?? 0)
      : (effect.amountFrom ? Math.max(0, context?.[effect.amountFrom] ?? 0) : effect.amount);
    if (!Number.isInteger(amount) || amount < 0) throw new RangeError('Zysk życia musi być nieujemny');
    if (effect.scope === 'each_opponent') {
      const players = state.players;
      const activeIdx = Math.max(0, players.findIndex((p) => p.id === state.turn?.activePlayerId));
      for (let i = 0; i < players.length; i += 1) {
        const player = players[(activeIdx + i) % players.length];
        if (player.id === sourceObject.controllerId) continue;
        if (amount > 0 || effect.amount != null) changeLife(state, player.id, amount);
      }
      return;
    }
    changeLife(state, sourceObject.controllerId, amount);
    return;
  }
  // Mournful Zombie (APC): „{W}, {T}: Target player gains 1 life." — zysk
  // życia GRACZA-CELU (targets[0] to id gracza, nie kontrolera źródła).
  if (effect.type === 'gain_life_target') {
    const targetId = targets[0] ?? sourceObject.controllerId;
    if (!Number.isInteger(effect.amount) || effect.amount < 0) throw new RangeError('Zysk życia musi być nieujemny');
    changeLife(state, targetId, effect.amount);
    return;
  }
  // Veiled Ascension (MKC): „When this enchantment enters, put a flying counter
  // on each face-down creature you control." — wszystkie zakryte stwory
  // kontrolera źródła dostają licznik flying.
  if (effect.type === 'add_flying_counter_to_face_down_you_control') {
    for (const object of faceDownCreaturesYouControl(state, sourceObject.controllerId)) {
      addCounter(state, object.id, 'flying', 1);
    }
    return;
  }
  // Vaan, Street Thief (FIN): „put a +1/+1 counter on each Scout, Pirate, and
  // Rogue you control". Generycznie: licznik na każdym stworze kontrolera
  // źródła o podtypie z listy (ADR 0002 — filtr po podtypach, nie nazwach).
  // Lifecrafter's Gift (CMR): „…then put a +1/+1 counter on each creature you
  // control with a +1/+1 counter on it" — `requireCounter` zawęża zbiór do
  // stworów, które JUŻ mają licznik danego typu. Kolejność „then" jest
  // istotna: cel pierwszej klauzuli ma już swój licznik, więc łapie też
  // licznik grupowy (ruling 2020-11-10, CR 608.2). Zbiór liczony przy
  // rozstrzyganiu (CR 611.2c), więc stan liczników czytamy z żywego stanu,
  // a nie z migawki sprzed efektu.
  if (effect.type === 'add_counter_to_creatures_you_control') {
    const subtypes = effect.subtypes ?? [];
    const required = effect.requireCounter ?? null;
    for (const object of [...state.objects.values()]) {
      if (object.zone !== 'battlefield' || object.controllerId !== sourceObject.controllerId) continue;
      if (object.kind !== 'creature') continue;
      if (subtypes.length && !subtypes.some((sub) => hasCreatureType(object, sub, state))) continue;
      if (required && !hasCounter(object, required)) continue;
      addCounter(state, object.id, effect.counter ?? '+1/+1', effect.amount ?? 1);
    }
    return;
  }
  // Warunkowe rozgałęzienie efektów (Trade Route Envoy: „draw a card if you
  // control a creature with a counter on it. If you don't, put a +1/+1 counter
  // on this creature"). Generyczne if/then/else po deskryptorze warunku —
  // `then` wykonuje się, gdy warunek zachodzi, `else` w przeciwnym razie.
  // Warunki są wspólne z triggers.js (conditionHolds) — ta sama semantyka
  // „intervening if" dla efektu.
  if (effect.type === 'conditional') {
    const controllerId = sourceObject.controllerId;
    let holds = false;
    if (effect.condition === 'landEnteredThisTurn') {
      holds = (state.landEnteredThisTurn?.[controllerId] ?? 0) > 0;
    }
    if (effect.condition === 'controlsCreatureWithCounter') {
      holds = [...state.objects.values()].some((object) => object.zone === 'battlefield'
        && object.controllerId === controllerId && object.kind === 'creature'
        && Object.values(object.counters ?? {}).some((count) => count > 0));
    }
    // Liliana's Triumph (Batch 37): „If you control a Liliana planeswalker,
    // each opponent also discards a card.” — generyczny warunek po typie
    // i podtypie PLANESWALKERA (ADR 0002: brak nazw kart). Działa od razu,
    // gdy w katalogu pojawi się jakikolwiek planeswalker o podtypie Liliana
    // (decyzja właściciela 2026-08-19 — kodujemy efekt z wyprzedzeniem).
    // M166/C (Sarkhan's Rage, DTK): „If you control no Dragons" — negatywny
    // warunek po podtypie STWORA (generyczny; ADR 0002).
    if (effect.condition === 'controlsNoCreatureSubtype') {
      const sub = effect.subtype;
      holds = sub != null && ![...state.objects.values()].some((object) => object.zone === 'battlefield'
        && object.controllerId === controllerId
        && object.kind === 'creature'
        && hasCreatureType(object, sub, state));
    }
    // Batch 58/B4 (Scroll of Avacyn): „If you control an Angel, you gain 5
    // life." — DODATNI warunek po podtypie STWORA, sprawdzany przy
    // rozstrzygnięciu (ruling AVR 2012-05-01: „Whether you control an Angel is
    // checked when the ability resolves"). Generyczny i bez nazw kart
    // (ADR 0002); `hasCreatureType` obejmuje changelingi i efekty zmiany typu.
    if (effect.condition === 'controlsCreatureSubtype') {
      const sub = effect.subtype;
      holds = sub != null && [...state.objects.values()].some((object) => object.zone === 'battlefield'
        && object.controllerId === controllerId
        && object.kind === 'creature'
        && hasCreatureType(object, sub, state));
    }
    if (effect.condition === 'controlsPlaneswalkerWithSubtype') {
      const sub = effect.subtype;
      holds = sub != null && [...state.objects.values()].some((object) => object.zone === 'battlefield'
        && object.controllerId === controllerId
        && (object.types ?? []).includes('Planeswalker')
        && (object.subtypes ?? []).includes(sub));
    }
    const branch = holds ? effect.then : effect.else;
    if (branch) applyEffect(state, branch, sourceObject, targets, context);
    return;
  }
  if (effect.type === 'add_counter') {
    // Licznik na celu (domyślnie na źródle) — np. trigger Canonized in Blood:
    // „put a +1/+1 counter on target creature you control". `targetIndex`
    // wskazuje inną pozycję na liście celów (Greatsword of Tyr: cel 0 =
    // nosiciel-atakujący).
    // Batch 66 (Cazur): efekt może wskazać obiekt z kontekstu zdarzenia
    // zamiast formalnego celu triggera („that creature” = źródło combat
    // damage). To NIE target w rozumieniu CR 115; id zostaje zamrożone w
    // `triggerEntry.extra` przy odpaleniu. Brak kontekstu nie może po cichu
    // przerzucić licznika na źródło zdolności.
    const targetId = effect.targetFromContext
      ? context?.[effect.targetFromContext]
      : (targets[effect.targetIndex ?? 0] ?? sourceObject.id);
    if (!targetId) return;
    // CR 608.2b: cel, który zniknął z pola bitwy przed rozstrzygnięciem
    // (T6 — okno odpowiedzi), sprawia, że efekt nic nie robi.
    const targetObj = state.objects.get(targetId);
    if (!targetObj || targetObj.zone !== 'battlefield') return;
    // Batch 45 (Malamet Battle Glyph): „If the creature you control entered
    // this turn, put a +1/+1 counter on it" — warunek na CELU, oceniany przy
    // rozstrzygnięciu (CR 608.2); bez spełnienia licznika nie ma, ale dalsze
    // efekty czaru (fight) i tak następują.
    if (effect.onlyIfTargetEnteredThisTurn && targetObj.enteredOnTurn !== state.turn?.number) return;
    // M177/B (Rakshasa Vizier): liczba liczników z kontekstu zdarzenia
    // („that many +1/+1 counters” — tyle, ile kart wyszło z grobu).
    // Batch 70 (Moldgraf Millipede): „put a +1/+1 counter on this creature for
    // each creature card in your graveyard” — kwota liczona PRZY ROZSTRZYGNIĘCIU
    // z cmentarza kontrolera ŹRÓDŁA (efekt poprzedzający — mill — już się
    // wykonał, więc zmielone karty się liczą; ruling VOW 2021-11-19).
    const counterAmount = effect.amountFromContext
      ? (context?.[effect.amountFromContext] ?? effect.amount ?? 1)
      : effect.amountFromGraveyardCardType
        ? countGraveyardCardsOfType(state, sourceObject.controllerId, effect.amountFromGraveyardCardType)
        : (effect.amount ?? 1);
    addCounter(state, targetId, effect.counter, counterAmount);
    return;
  }
  if (effect.type === 'remove_counter') {
    // Źródło mogło zniknąć (LKI stub) — bez permanenta nie ma czego zdjąć.
    const sourceObj = state.objects.get(sourceObject.id);
    if (!sourceObj || sourceObj.zone !== 'battlefield') return;
    // M66: kilka triggerów z tego samego zdarzenia (Kappa Tech-Wrecker —
    // „combat damage to a player" ×2 w jednym combacie: double strike albo
    // dwie Kappy) próbuje zdjąć TEN SAM licznik — drugi nie ma czego zdjąć
    // i jest no-opem (CR 608.2b), bez crasha benchmarku.
    if ((sourceObj.counters?.[effect.counter] ?? 0) < (effect.amount ?? 1)) return;
    removeCounter(state, sourceObject.id, effect.counter, effect.amount ?? 1);
    return;
  }
  if (effect.type === 'attach_equipment_to_source') {
    // Kazuul's Toll Collector: „{0}: Attach target Equipment you control to
    // this creature." Przypięcie sprzętu do ŹRÓDŁA zdolności (CR 301.5c) —
    // ten sam mechanizm co koszt equip, ale bez płacenia equip.
    const equipmentId = targets[0];
    const equipment = equipmentId ? state.objects.get(equipmentId) : null;
    const host = state.objects.get(sourceObject.id);
    if (!equipment || equipment.zone !== 'battlefield') return; // CR 608.2b
    if (!host || host.zone !== 'battlefield' || host.kind !== 'creature') return;
    if (equipment.controllerId !== host.controllerId) return; // „you control"
    if (equipment.attachedTo === host.id) return; // już przypięty — brak zmian
    // Batch 77/E5 (CR 701.3b: „If an effect tries to attach an Aura,
    // Equipment, or Fortification to an object or player it can't be attached
    // to, the Aura, Equipment, or Fortification doesn't move."; CR 301.5c:
    // Equipment będący stworem bez reconfigure nie wyposaża; ochrona 702.16d).
    // Ruling Ogre Geargrabber (2011-01-01): gdy przypięcie jest niemożliwe,
    // przejęta kontrola zostaje — więc no-op, nie wyjątek.
    if (!equipment.equipment || (equipment.kind === 'creature' && !equipment.reconfigure)) return;
    if (isProtectedFromSource(state, host, equipment)) return;
    attachEquipmentToCreature(state, equipmentId, host.id);
    return;
  }
  if (effect.type === 'unattach_when_control_lost') {
    // Batch 77/E5 (Ogre Geargrabber: „When you lose control of that
    // Equipment, unattach it.") — uzbrojenie opóźnionego triggera
    // (CR 603.7). Wyzwala się RAZ (CR 603.7b), przy NAJBLIŻSZEJ utracie
    // kontroli z dowolnego powodu (ruling 2011-01-01 — nie tylko koniec
    // efektu Geargrabbera), niezależnie od tego, czy źródło jest na polu.
    const equipmentId = targets[0];
    const equipment = equipmentId ? state.objects.get(equipmentId) : null;
    if (!equipment || equipment.zone !== 'battlefield') return;
    if (equipment.controllerId !== sourceObject.controllerId) return; // „you" nie kontroluje — nie ma czego stracić
    state.delayedTriggers.push({
      type: 'unattach_on_control_loss', objectId: equipmentId,
      playerId: sourceObject.controllerId,
      sourceId: sourceObject.id ?? null, sourceCardId: sourceObject.cardId ?? null,
    });
    state.events.push(event('delayed_trigger_armed', {
      kind: 'unattach_on_control_loss', objectId: equipmentId, cardId: equipment.cardId,
      sourceId: sourceObject.id ?? null, sourceCardId: sourceObject.cardId ?? null,
      playerId: sourceObject.controllerId,
      description: 'opóźniony trigger: gdy jego kontroler straci nad nim kontrolę, ekwipunek zostanie odczepiony',
    }));
    return;
  }
  if (effect.type === 'tap_permanent') {
    // `targetIndex` wskazuje inną pozycję na liście celów (Greatsword of Tyr:
    // „tap up to one target creature defending player controls” — cel 1).
    // „Up to one” zrealizowane deterministycznie: brak celu = brak efektu.
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return; // cel zniknął — brak efektu (CR 608.2b)
    if (!object.tapped) {
      const updated = Object.freeze({ ...object, tapped: true });
      state.objects.set(targetId, updated);
      state.events.push(event('object_tapped', { objectId: targetId, playerId: sourceObject.controllerId }));
    }
    return;
  }
  if (effect.type === 'tap_permanents') {
    // Aerith Rescue Mission („Take 59 Flights of Stairs"): tap up to N target
    // creatures — tapujemy wszystkie przekazane cele (już przefiltrowane przez
    // rozstrzyganie modalne na żywe na polu bitwy).
    for (const targetId of targets) {
      const object = state.objects.get(targetId);
      if (!object || object.zone !== 'battlefield' || object.tapped) continue;
      state.objects.set(targetId, Object.freeze({ ...object, tapped: true }));
      state.events.push(event('object_tapped', { objectId: targetId, playerId: sourceObject.controllerId }));
    }
    return;
  }
  if (effect.type === 'lock_untap') {
    // CR611.2b / Lyre: przerwanej długości trwania nie wznawia retap,
    // także gdy przerwa nastąpiła przed rozstrzygnięciem zdolności.
    const live = state.objects.get(sourceObject.id);
    if (!live || live.zone !== 'battlefield' || !live.tapped) return;
    const version = live.untapVersion ?? 0;
    if (context.sourceUntapVersion != null && context.sourceUntapVersion !== version) return;
    const targetId = targets[0] ?? sourceObject.attachedTo;
    if (!targetId) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    const lockedBy = [...(object.untapLockedBy ?? [])];
    if (!lockedBy.includes(sourceObject.id)) lockedBy.push(sourceObject.id);
    state.objects.set(targetId, Object.freeze({ ...object, untapLockedBy: lockedBy,
      untapLockVersions: { ...(object.untapLockVersions ?? {}), [sourceObject.id]: version } }));
    // M138/Z4 (L24): blokada odkręcania to realny skutek — bez zdarzenia
    // `resolveTrigger` liczyłby ją jako „nic się nie wydarzyło”.
    state.events.push(event('stats_modified', {
      objectId: targetId, cardId: object.cardId, untapLocked: true, sourceId: sourceObject.id,
    }));
    return;
  }
  if (effect.type === 'dont_untap_next_untap_step') {
    // Wavecrash Triton (heroic): „That creature doesn't untap during its
    // controller's NEXT untap step." Jednorazowa blokada — inna niż trwały
    // `lock_untap` (Entrancing Lyre / Spectral Prison). Zapisujemy kontrolera,
    // którego następny untap step ma pominąć odkręcenie; untapControlled
    // zużywa flagę (patrz permanents.js).
    const targetId = targets[0];
    if (!targetId) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    state.objects.set(targetId, Object.freeze({ ...object, dontUntapNextUntapStep: object.controllerId }));
    // M138/Z4 (L24): jednorazowa blokada odkręcania — jak wyżej.
    state.events.push(event('stats_modified', {
      objectId: targetId, cardId: object.cardId, skipsNextUntap: true,
    }));
    return;
  }
  // M154 (Batch 38, Silken Strength): „When this Aura enters, untap enchanted
  // permanent." — odkręca GOSPODARZA aury (sourceObject.attachedTo). Generyczne:
  // jak pump_enchanted_creature, ale dla dowolnego zaczarowanego permanentu.
  // Batch 56 (Containment Protocol): „When this Aura enters, tap enchanted
  // creature." — LUSTRO untap_enchanted_permanent (poniżej): tapuje GOSPODARZA
  // aury. Wspólny helper `tapObject` (nada zdarzenie object_tapped i respektuje
  // już-tapnięty obiekt).
  if (effect.type === 'tap_enchanted_permanent') {
    const enchantedId = sourceObject.attachedTo;
    if (!enchantedId) return;
    const object = state.objects.get(enchantedId);
    if (!object || object.zone !== 'battlefield' || object.tapped) return;
    // CR 701.26: tapnięcie wykonuje KONTROLER permanentu (tapObject tego
    // wymaga) — aura może należeć do innego gracza niż gospodarz.
    tapObject(state, enchantedId, object.controllerId);
    return;
  }
  if (effect.type === 'untap_enchanted_permanent') {
    const enchantedId = sourceObject.attachedTo;
    if (!enchantedId) return;
    const object = state.objects.get(enchantedId);
    if (!object || object.zone !== 'battlefield') return;
    // M272 (błąd #18): wspólny helper — respektuje licznik stun (CR 122.1d)
    // — ręczna mutacja nie obsługiwała stun. Blokada kroku nie dotyczy efektu.
    untapByEffect(state, enchantedId, sourceObject.controllerId);
    return;
  }
  if (effect.type === 'untap_permanent') {
    // Odkręcenie permanentu — domyślnie źródła (np. trigger Midnight Guard:
    // „Whenever another creature enters, untap this creature").
    const targetId = targets[0] ?? sourceObject.id;
    // CR 608.2b: cel zniknął z pola bitwy przed rozstrzygnięciem — brak efektu
    // (źródło triggera może być LKI stubem, gdy odeszło w oknie odpowiedzi).
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    // M272 (błąd #18): wspólny helper (stun CR 122.1d + blokada odkręcania).
    untapByEffect(state, targetId, sourceObject.controllerId);
    return;
  }
  if (effect.type === 'untap_all_creatures_you_control') {
    // Village Bell-Ringer: „When this creature enters, untap all creatures you
    // control.” — odkręca KAŻDEGO stwora kontrolera źródła (CR 701.26),
    // po jednym zdarzeniu object_untapped na stwora.
    const ctrl = sourceObject.controllerId;
    for (const object of creaturesYouControl(state, ctrl)) {
      // M272 (błąd #18): wspólny helper per stwór (stun CR 122.1d).
      untapByEffect(state, object.id, ctrl);
    }
    return;
  }
  if (effect.type === 'add_mana') {
    // Batch 58/B7 (Gond Gate): „{T}: Add one mana of any color that a Gate you
    // control could produce" — kolory z DANYCH kontrolowanych permanentów
    // (jedna reguła: `colorsProducibleBySubtype`, ta sama co w auto-tapie
    // i bramce oferty). Brak kolorów = nie ma czego wybrać (bramka i tak
    // nie dopuści aktywacji), więc pula dostaje manę bezbarwną.
    // Kolorowa pula (cz. 7): mana ze zdolności ma KOLOR źródła (Skarb/dowolny
    // land → dowolny, Apprentice Wizard → bezbarwna). fromTreasure oznacza manę
    // ze Skarba (identyfikowalną — Marut pyta, ile ze Skarba wydano na rzut).
    const src = getSourceForObject(sourceObject, state);
    // M67 (Jeskai Devotee): efekt może podać kolory wprost ({1}: Add {U}, {R},
    // or {W}) — jednostka many ['U','R','W'] opłaca każdy z tych pipów (MtG:
    // gracz wybiera kolor przy produkcji; pula trzyma ją jako wielokolorową).
    const fromGroup = effect.colorsFrom
      ? colorsProducibleBySubtype(state, sourceObject.controllerId, effect.colorsFrom.controlledSubtype,
        { excludeId: sourceObject.id })
      : null;
    // Agregat obiektu (`src.colors`) jest fallbackiem TYLKO dla ścieżek bez
    // deskryptora zdolności w kontekście — gdy kontekst NIESIE aktywowaną
    // zdolność, a jej efekt nie ma ani `colors`, ani `colorsFrom`, produkcja
    // jest BEZBARWNA (Gond Gate: „{T}: Add {C}" ≠ unia kolorów Bram; CR
    // 106.1b/106.3). Agregat to unia kolorów WSZYSTKICH zdolności `{T}`-only
    // obiektu (`manaAbilityColors`), więc powtórny fallback tutaj przywracał
    // kolory drugiej zdolności do pierwszej — audyt PR #134, F-1.
    const abilityColors = effect.colors ?? fromGroup
      ?? (context?.ability == null ? src?.colors : null);
    const descriptorColors = abilityColors ?? [];
    // A3 (znalezisko właściciela 2026-09-16, Manor Gate): „{T}: Add {G} or one
    // mana of the chosen color" — deskryptor many ('G') złącza się z kolorem
    // wybranym przy wejściu (chosenColor na OBIEKCIE — ustawianym przez
    // resolve_color_choice) w jednostkę wielokolorową opłacającą dowolny z
    // pipów. Bez tego kreator many (getSourceForObject robi ten sam union)
    // oferował czarną, a aktywacja produkowała wyłącznie zieloną.
    const colors = sourceObject?.chosenColor && !descriptorColors.includes(sourceObject.chosenColor)
      ? [...descriptorColors, sourceObject.chosenColor]
      : descriptorColors;
    addMana(state, sourceObject.controllerId, effect.amount ?? 1, {
      colors, fromTreasure: Boolean(effect.fromTreasure),
      // M201 (znalezisko #3): ograniczenie wydania jedzie z deskryptora
      // zdolności do puli (Powerstone: „only to cast artifact spells”).
      spendOnly: effect.spendOnly ?? null,
    });
    return;
  }
  if (effect.type === 'pay_life') {
    if (!Number.isInteger(effect.amount) || effect.amount < 1) throw new RangeError('Płatność życia musi być dodatnia');
    changeLife(state, sourceObject.controllerId, -effect.amount);
    return;
  }
  if (effect.type === 'pay_mana') {
    // M259/B7 (CR 118.2): pipy kolorowe płatności (echo {2}{B}) — każda
    // jednostka colors to wymaganie [kolor] w formacie spendMana.
    const pips = (effect.colors ?? []).map((color) => [color]);
    spendMana(state, sourceObject.controllerId, effect.amount ?? 0, pips);
    return;
  }
  if (effect.type === 'return_permanent_from_graveyard') {
    // CR 608.2b: karta mogła opuścić grób, zanim efekt się rozstrzygnął
    // (T6 — odpowiedź na triggerze) — brak efektu.
    const targetId = targets[0];
    const object = state.objects.get(targetId);
    // CR 110.4a + ruling OTJ (2024-04-12, Annie Flash): „permanent card" to
    // karta artefaktu/bitwy/stwora/zaklęcia/landu/planeswalkera — land też,
    // o ile deskryptor na to pozwala (`allowLands`). Domyślnie lądów nie ma
    // (Zoraline, Unearth, Unbreakable Bond — „nonland"/„creature").
    if (!object || object.zone !== 'graveyard' || object.kind === 'spell') return;
    if (isLandCard(object) && !effect.allowLands) return;
    // CR 303.4f + ruling OTJ (2024-04-12, Annie Flash): aura wracająca z grobu
    // wybiera zaczarowany obiekt PRZED wejściem — to nie celowanie, więc
    // hexproof/protection NIE blokują; blokuje brak jakiegokolwiek legalnego
    // gospodarza (wtedy karta ZOSTAJE w grobie). Zbiór gospodarzy liczy ta
    // sama funkcja co SBA i rzut aury (`isLegalAuraHost` — L41).
    let auraHostId = null;
    if ((object.subtypes ?? []).includes('Aura')) {
      // Kandydaci na gospodarza: permanenty ORAZ gracze (CR 303.4f „object or
      // player") — jedno źródło prawdy (`attachments.legalAuraHosts`), to samo
      // dla ścieżki automatycznej, decyzji gracza i re-walidacji przy wykonaniu.
      const hosts = legalAuraHosts(state, object);
      const total = hosts.objectIds.length + hosts.playerIds.length;
      if (total === 0) {
        state.events.push(event('aura_returned_without_host', {
          objectId: targetId, cardId: object.cardId, playerId: object.controllerId ?? null,
        }));
        return;
      }
      // Audyt PR #130 (znalezisko D): „you choose what it will enchant" to
      // REALNA decyzja gracza, gdy legalnych gospodarzy jest więcej niż jeden —
      // `find(...)` brał pierwszego z brzegu (kolejność strefy), odbierając
      // wybór. Przy JEDNYM kandydacie wybór domyka się sam (wybór bez
      // alternatywy nie jest decyzją — wzorzec craft exile, L41).
      if (total > 1) {
        const decydent = object.controllerId ?? object.ownerId ?? null;
        state.pendingAuraHost = {
          playerId: decydent,
          targetId,
          cardId: object.cardId ?? null,
          sourceCardId: sourceObject?.cardId ?? null,
          candidateIds: [...hosts.objectIds],
          // Sesja 2026-09-21 (gospodarz-GRACZ, CR 303.4f): klątwa „Enchant
          // player" nie ma kandydatów-permanentów, a mimo to wybór jest realny
          // (Ty / Nieprzyjaciel) — kontrakt decyzji niesie jednego i drugiego
          // kandydata, a wycena i etykieta czytają OBA pola (L48 pkt 3).
          candidatePlayerIds: [...hosts.playerIds],
          effect,
          restorePriorityTo: state.turn.priorityPlayerId,
        };
        if (decydent != null) state.turn.priorityPlayerId = decydent;
        state.events.push(event('aura_host_choice_required', {
          playerId: decydent, cardId: object.cardId ?? null, objectId: targetId,
          sourceCardId: sourceObject?.cardId ?? null,
          candidateIds: [...hosts.objectIds], candidatePlayerIds: [...hosts.playerIds],
        }));
        return;
      }
      auraHostId = hosts.objectIds[0] ?? hosts.playerIds[0];
    }
    returnPermanentFromGraveyardOutcome(state, targetId, effect, auraHostId);
    // Tak jak scry/may: jeśli trzeba wybrać riot, czar na stosie i jego
    // pozostałe efekty czekają na domknięcie wejścia (bez passu graczy).
    return Boolean(state.pendingRiotChoice);
  }
  if (effect.type === 'transform') {
    // Batch 59/G1.10 (Bird Admirer // Wing Shredder; ruling MID 2021-09-24):
    // permanent z daybound/nightbound NIE da się obrócić żadnym innym
    // sposobem — twarze zmienia wyłącznie para zdolności daybound/nightbound
    // (`setDayNight` w triggers.js przekazuje `dayNightDriven: true`).
    // Bez tej bramki każda przyszła karta typu Moonmist („transform all
    // creatures") obracałaby wilkołaki wbrew regule (ADR 0002: reguła żyje
    // w silniku, nie w kartach).
    if (!effect.dayNightDriven
        && (sourceObject.keywords ?? []).some((k) => k === 'daybound' || k === 'nightbound')) return;
    const object = state.objects.get(sourceObject.id);
    // LKI (CR 603.10/608.2b): trigger transform wilkołaków poszedł na stos,
    // a źródło zdążyło opuścić pole bitwy (np. -1/-1 z Trigonu, ping w oknie
    // priorytetu) — stub źródła nie ma transformTo; transform dotyczy
    // permanentu NA polu bitwy, więc przy braku źródła efekt jest no-op
    // (bez crasha). Pełne B0 (seed 1025, random red vs heuristic green).
    if (!sourceObject || sourceObject.zone !== 'battlefield' || !sourceObject.transformTo) return;
    const target = sourceObject.transformTo;
    // O-6 (audyt PR #134, CR 712.15): transform NIE tworzy nowego obiektu —
    // trwające efekty (animacja, nadpisanie podtypów, modyfikatory, granty)
    // działają dalej na nowej stronie, a `transformTo` zapisuje opuszczaną
    // stronę WYDRUKOWANYMI cechami. Wcześniej cechy drugiej strony szły wprost
    // na obiekt, zapis cofnięcia animacji zostawał od STAREJ strony (cleanup
    // robił chimerę), a `transformTo` utrwalał cechy animowane.
    // M109 (incubate): druga strona może zmieniać RODZAJ permanentu
    // (Incubator: artefakt → artefaktowy stwór) — `transformInPlaceFields`
    // niesie `kind` i `types` drugiej strony.
    const { fields: sideFields, leavingFace } = transformInPlaceFields(sourceObject, target);
    const updated = Object.freeze({
      ...sourceObject,
      cardId: target.cardId,
      cardName: target.cardName ?? sourceObject.cardName,
      abilities: target.abilities,
      keywords: target.keywords ?? [],
      ...sideFields,
      // D4b (CR 613.7g): „A double-faced permanent receives a new timestamp
      // each time it transforms or converts.”
      timestamp: nextTimestamp(state),
      // CR 202.3b (M258/Etap 2.3b): przy zmianie twarzy MV obiektu = koszt
      // twarzy PRZEDNIEJ. Payload transformTo niesie właśnie to (materialize
      // buduje go jako card.manaCost), więc aplikujemy go wprost; fallback
      // = dotychczasowa wartość (zwykłe DFC: identyczny wynik, transform
      // kosztu nie zmieniał). Różnica pojawia się dopiero przy tokenie-kopii
      // TYLNEJ twarzy (MV 0), który wraca na przód — wtedy musi dostać
      // koszt przedniej strony (CR 707.8a).
      manaCost: target.manaCost ?? sourceObject.manaCost ?? 0,
      transformTo: {
        cardId: sourceObject.cardId,
        cardName: sourceObject.cardName,
        // Nazwa jawnego `name` (token/kopia) opuszczanej strony — powrót musi
        // ją odzyskać (payload `cardName` bywa pusty dla tokenu).
        name: leavingFace.name ?? null,
        power: leavingFace.power,
        toughness: leavingFace.toughness,
        abilities: sourceObject.abilities,
        keywords: sourceObject.keywords ?? [],
        subtypes: leavingFace.subtypes,
        kind: leavingFace.kind,
        types: leavingFace.types,
        // MV obiektu z TĄ (opuszczaną) twarzą w górę — symetryczny kontrakt:
        // zwykły DFC = koszt przedni, token-kopia tyłu = 0 póki jest tyłem.
        manaCost: sourceObject.manaCost ?? 0,
      },
    });
    state.objects.set(sourceObject.id, updated);
    // controllerId: warstwa stołu (isHumanHeadline, M100/E5) kwalifikuje
    // transform własnego permanentu do panelu „Rozgrywka" po kontrolerze —
    // bez tego pola wpis w HUMAN_DIGEST_EVENTS był martwy (audyt M257/K4:
    // transform człowieka nie pokazywał się w podsumowaniu pauzy).
    state.events.push(event('object_transformed', { objectId: sourceObject.id, fromCardId: sourceObject.cardId, cardId: target.cardId, controllerId: sourceObject.controllerId }));
    return;
  }
  if (effect.type === 'destroy_all') {
    // Batch 68 (Austere Command, CR 701.8): „Destroy all creatures with mana
    // value 3 or less" — masowe zniszczenie WYBRANYCH w chwili rozstrzygania
    // (lista zamrożona przed niszczeniem, jak w exile_all). Filtr: typy (każdy
    // musi być na obiekcie) + manaValueAtMost / manaValueAtLeast. Niszczenie
    // przez destroyPermanents respektuje indestructible, tarcze i regenerację.
    const filterTypes = effect.filter?.types ?? [];
    const mvAtMost = effect.filter?.manaValueAtMost ?? null;
    const mvAtLeast = effect.filter?.manaValueAtLeast ?? null;
    const victims = [...state.zones.battlefield].filter((objectId) => {
      const object = state.objects.get(objectId);
      if (!object) return false;
      if (filterTypes.length > 0 && !filterTypes.every((type) => (object.types ?? []).includes(type))) return false;
      const mv = object.manaCost ?? 0;
      if (mvAtMost != null && mv > mvAtMost) return false;
      if (mvAtLeast != null && mv < mvAtLeast) return false;
      return true;
    });
    if (victims.length > 0) destroyPermanents(state, victims);
    return Boolean(state.pendingReplacementChoice);
  }
  if (effect.type === 'exile_all') {
    // Bezcelowe wygnanie WSZYSTKICH permanentów spełniających filtr
    // (Ruinous Rampage: „Exile all artifacts with mana value 3 or less").
    // Filtr: types (każdy wymieniony typ musi być na obiekcie) +
    // manaValueAtMost. Zdarzenie jak przy exile_permanent (object_moved →
    // exile), żeby reszta systemu (triggery LKI) widziała zmianę tak samo.
    const filterTypes = effect.filter?.types ?? [];
    const manaValueAtMost = effect.filter?.manaValueAtMost ?? null;
    const manaValueAtLeast = effect.filter?.manaValueAtLeast ?? null;
    for (const objectId of [...state.zones.battlefield]) {
      const object = state.objects.get(objectId);
      if (!object) continue;
      if (filterTypes.length > 0 && !filterTypes.every((type) => (object.types ?? []).includes(type))) continue;
      if (manaValueAtMost != null && (object.manaCost ?? 0) > manaValueAtMost) continue;
      if (manaValueAtLeast != null && (object.manaCost ?? 0) < manaValueAtLeast) continue;
      const exileId = `exile-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, objectId, 'exile', exileId, { exiledBy: sourceObject.cardId });
      state.events.push(event('object_moved', {
        fromId: objectId, object: moved, fromZone: 'battlefield', toZone: 'exile',
      }));
    }
    return;
  }
  if (effect.type === 'detain') {
    // M177/E (Azorius Justiciar): detain KAŻDEGO z wybranych celów
    // („up to two target creatures” — multi-target trigger; CR 701.35).
    for (const targetId of targets) {
      const detainee = state.objects.get(targetId);
      if (!detainee || detainee.zone !== 'battlefield') continue; // CR 608.2b
      detainUntilYourNextTurn(state, targetId, sourceObject.controllerId);
    }
    return;
  }
  if (effect.type === 'gain_life_if_target_dies_this_turn') {
    // Time to Feed (THS): „When that creature dies this turn, you gain 3 life.”
    // CR 603.7a — opóźniony trigger utworzony przy rozstrzyganiu czaru, czekający
    // na śmierć KONKRETNEGO obiektu do końca tury. Wzorzec znacznika jak
    // exile_if_dies_this_turn: lista na stanie, czyszczona w cleanup.
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    const marked = state.objects.get(targetId);
    if (!marked || marked.zone !== 'battlefield') return;
    state.gainLifeIfDiesThisTurn = [
      ...(state.gainLifeIfDiesThisTurn ?? []),
      Object.freeze({
        objectId: targetId,
        playerId: sourceObject.controllerId,
        amount: effect.amount ?? 1,
        sourceCardId: sourceObject.cardId ?? null,
      }),
    ];
    state.events.push(event('gain_life_if_dies_marked', {
      objectId: targetId, cardId: marked.cardId,
      playerId: sourceObject.controllerId, amount: effect.amount ?? 1,
    }));
    return;
  }
  // Batch65 (Zombie Boa): „{1}{B}: Choose a color. Whenever this creature
  // becomes blocked by a creature of that color this turn, destroy that
  // creature." — aktywowany wybór koloru przez WSPÓLNY mechanizm
  // pendingColorChoice (Manor Gate/Benevolent Blessing).
  //
  // Audyt PR #162/F-5..F-7: deskryptor zdolności opóźnionej podróżuje ze
  // zdolnością aktywowaną na stosie. Nie wolno później ponownie szukać
  // „wydrukowanego triggera" na Boa: aktywowana zdolność jest niezależna od
  // źródła (CR 113.7a), a utworzony delayed trigger działa mimo utraty
  // abilities i zachowuje kontrolera z chwili utworzenia (CR 603.7).
  if (effect.type === 'choose_color_grant_block_destroy') {
    const targetId = sourceObject.id;
    if (!state.objects.get(targetId)) return;
    state.pendingColorChoice = {
      playerId: sourceObject.controllerId,
      objectId: targetId,
      purpose: 'blockDestroy',
      grantBlockDestroy: true,
      sourceCardId: sourceObject.cardId ?? null,
      delayedAbility: effect.delayedAbility ?? null,
      sourceLki: sourceObject,
    };
    state.turn.priorityPlayerId = sourceObject.controllerId;
    state.events.push(event('color_choice_required', {
      playerId: sourceObject.controllerId, objectId: targetId, cardId: sourceObject.cardId ?? null,
    }));
    return;
  }
  if (effect.type === 'exile_if_dies_this_turn') {
    // M177/A (Agate Assault): „If that creature would die this turn, exile it
    // instead” — znacznik na id celu, konsumowany przez deathZoneFor we
    // wszystkich ścieżkach śmierci; wygasa w cleanup (jak tarcze prewencji).
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    const marked = state.objects.get(targetId);
    if (!marked || marked.zone !== 'battlefield') return;
    // M262: wpisy {id, byCardId} — śmierć zamiast grobu ma mieć badge
    // źródła (karta, która naznaczyła cel).
    if (!(state.exileIfDiesThisTurn ?? []).some((entry) => entry.id === targetId)) {
      state.exileIfDiesThisTurn = [...(state.exileIfDiesThisTurn ?? []), { id: targetId, byCardId: sourceObject.cardId }];
    }
    state.events.push(event('exile_if_dies_marked', { objectId: targetId, cardId: marked.cardId }));
    return;
  }
  if (effect.type === 'exile_permanent') {
    // „You may ... exile target ..." (Kappa Tech-Wrecker, Temat 2): przy
    // odrzuconym celu (null) efekt nie robi nic — jak tap_permanent „up to
    // one" (CR 608.2b); zniknięty cel też jest pomijany.
    const targetId = targets[0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    // Batch 68 (Secure the Scene, ruling 2020): „its controller creates a token" —
    // kontroler celu zapisany PRZED exile (po przeniesieniu obiekt ma nowe id
    // i kontrolera właściciela); czytany przez create_token.controllerFromCapture.
    if (effect.captureControllerAs) {
      state.spellCaptures ??= {};
      (state.spellCaptures[sourceObject.id] ??= {})[effect.captureControllerAs] = object.controllerId;
    }
    const exileId = `exile-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'exile', exileId, { exiledBy: sourceObject.cardId });
    state.events.push(event('object_moved', { fromId: targetId, object: moved, fromZone: 'battlefield', toZone: 'exile' }));
    return;
  }
  if (effect.type === 'exile_nonland_permanent_linked') {
    // Static Net (BRO): „When this enchantment enters, exile target nonland
    // permanent an opponent controls until this enchantment leaves the
    // battlefield." — LINKED exile: id wygnanego zapamiętujemy na źródle
    // (exiledCardIds), a LTB (leaves_battlefield) przywraca go przez
    // return_exiled_to_battlefield (jak Faceless Butcher / Wormfang Newt).
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    if ((object.types ?? []).includes('Land')) return; // nonland
    const exileId = `exile-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'exile', exileId, { exiledBy: sourceObject.cardId });
    state.events.push(event('object_moved', { fromId: targetId, object: moved, fromZone: 'battlefield', toZone: 'exile' }));
    const src = state.objects.get(sourceObject.id);
    if (src) {
      const exiled = [...(src.exiledCardIds ?? [])];
      if (!exiled.includes(exileId)) exiled.push(exileId);
      state.objects.set(sourceObject.id, Object.freeze({ ...src, exiledCardIds: exiled }));
    }
    // M254/D: znacznik na WYGNANEJ karcie (stół pokazuje ją w strefie
    // „wygnania tymczasowego" obok Suspend/Plot).
    markTemporaryExile(state, exileId, sourceObject);
    return;
  }

/**
 * M254/D (zgłoszenie właściciela, Wormfang Newt): karta wygnana z LINKIEM
 * powrotu („When this creature leaves the battlefield, return the exiled
 * card to the battlefield") dostaje na sobie znacznik, KTO ją wygnał i KIEDY
 * wraca. Bez tego stół nie miał skąd wiedzieć, że to wygnanie TYMCZASOWE —
 * karta lądowała w zwykłym exile obok wygnanych na zawsze, bez badge'a i bez
 * informacji, co ją sprowadzi (ADR 0002: znacznik po treści efektu, nie po
 * nazwie karty — działa dla Newta, Faceless Butchera, Static Net i każdej
 * następnej karty o tym kształcie).
 */
function markTemporaryExile(state, exileId, sourceObject) {
  const exiled = state.objects.get(exileId);
  if (!exiled) return;
  state.objects.set(exileId, Object.freeze({
    ...exiled,
    temporaryExile: Object.freeze({
      byCardId: sourceObject?.cardId ?? null,
      byName: sourceObject?.cardName ?? null,
      // Public LKI link for decision-makers: if the source permanent is a
      // removal target, its linked return is part of that target's value.
      bySourceId: sourceObject?.id ?? null,
      // Powrót jest związany z odejściem ŹRÓDŁA z pola bitwy (CR 610.3 —
      // efekt połączony jednorazowy). Inne rodziny (Suspend, Plot) niosą
      // własne liczniki i nie przechodzą przez ten znacznik.
      returnsWhenSourceLeaves: true,
    }),
  }));
}

  if (effect.type === 'exile_own_land') {
    // Wormfang Newt (ETB): exile land you control (T2: cel wybiera
    // kontroler) i zapamiętaj id wygnanej karty na źródle, żeby LTB
    // trigger mógł ją przywrócić. targets[0] = id wybranego landa.
    const targetId = targets[0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    if (object.controllerId !== sourceObject.controllerId) return;
    const exileId = `exile-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'exile', exileId, { exiledBy: sourceObject.cardId });
    state.events.push(event('object_moved', {
      fromId: targetId, object: moved, fromZone: 'battlefield', toZone: 'exile',
    }));
    // Zapisz na źródle id wygnanej karty (do LKI po odejściu źródła z BF
    // formerExiledBy też niesie tę informację — patrz objects.js).
    const src = state.objects.get(sourceObject.id);
    if (src) {
      const exiled = [...(src.exiledCardIds ?? [])];
      if (!exiled.includes(exileId)) exiled.push(exileId);
      state.objects.set(sourceObject.id, Object.freeze({ ...src, exiledCardIds: exiled }));
    }
    // M254/D: znacznik na WYGNANEJ karcie (stół pokazuje ją w strefie
    // „wygnania tymczasowego" obok Suspend/Plot).
    markTemporaryExile(state, exileId, sourceObject);
    return;
  }
  if (effect.type === 'exile_target_creature') {
    // Faceless Butcher (TOR): ETB „exile another target creature" — linked
    // exile zapamiętany na źródle (exiledCardIds), LTB przywraca go przez
    // return_exiled_to_battlefield (jak exile_own_land Wormfang Newt, ale cel
    // to DOWOLNY stwór — „another" pilnują kandydaci triggera, nie engine).
    const targetId = targets[0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield' || object.kind !== 'creature') return;
    const exileId = `exile-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'exile', exileId, { exiledBy: sourceObject.cardId });
    state.events.push(event('object_moved', {
      fromId: targetId, object: moved, fromZone: 'battlefield', toZone: 'exile',
    }));
    const src = state.objects.get(sourceObject.id);
    if (src) {
      const exiled = [...(src.exiledCardIds ?? [])];
      if (!exiled.includes(exileId)) exiled.push(exileId);
      state.objects.set(sourceObject.id, Object.freeze({ ...src, exiledCardIds: exiled }));
    }
    // M254/D: znacznik na WYGNANEJ karcie (stół pokazuje ją w strefie
    // „wygnania tymczasowego" obok Suspend/Plot).
    if (effect.permanentExile !== true) markTemporaryExile(state, exileId, sourceObject);
    return;
  }
  if (effect.type === 'destroy_if_least_power') {
    // Wretched Banquet: „Destroy target creature IF it has the least power or
    // is tied for least power among creatures on the battlefield." Warunek
    // oceniany przy rozstrzyganiu (CR 608.2b); niespełniony = brak efektu.
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield' || object.kind !== 'creature') return;
    const creatures = [...state.objects.values()].filter((o) => o.zone === 'battlefield' && o.kind === 'creature');
    const minPower = Math.min(...creatures.map((o) => effectivePower(o, state) ?? 0));
    const targetPower = effectivePower(object, state) ?? 0;
    if (targetPower !== minPower) return; // nie najmniejsza moc — nic się nie dzieje
    return applyEffect(state, { type: 'destroy_permanent' }, sourceObject, [targetId], context);
  }
  // M154 (Batch 38, Divine Offering): „Destroy target artifact. You gain life
  // equal to its mana value." — zniszcz artefakt-cel i zyskaj życie równe jego
  // mana value (przed zniszczeniem; CR 701.8a). Generyczne: cel-arteFakt,
  // efekt niszczy i nagradza życiem wg kosztu many celu.
  if (effect.type === 'destroy_artifact_gain_life_mana_value') {
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    const isArtifact = object.kind === 'artifact' || (object.types ?? []).includes('Artifact');
    if (!isArtifact) return; // nie-artefakt — brak efektu (legalność zapewnia target type)
    const manaValue = object.manaCost ?? 0;
    // Niszcz (CR 701.8a) — reużycie logicznej części destroy_permanent przez
    // ponowne wywołanie efektu (niszczy i emituje zdarzenia); potem zysk życia.
    applyEffect(state, { type: 'destroy_permanent' }, sourceObject, [targetId]);
    // M156/F3 (audyt PR #65): „Destroy target artifact. You gain life equal to
    // its mana value." to DWIE sekwencyjne instrukcje (CR 608.2c) — zysk życia
    // NIE zależy od powodzenia zniszczenia. Indestructible/regeneracja/tarcza
    // blokują wyłącznie pierwsze zdanie; mana value bierzemy z chwili przed
    // próbą zniszczenia (LKI, CR 400.7). changeLife samo emituje life_changed.
    if (manaValue > 0) {
      applyEffect(state, { type: 'gain_life', amount: manaValue }, sourceObject, []);
    }
    return Boolean(state.pendingReplacementChoice);
  }
  if (effect.type === 'destroy_permanent') {
    // A-4 (audyt PR #167, 2026-10-18) — DO ZROBIENIA przy pierwszej karcie z tym połączeniem:
    // ta gałąź (wielocelowe niszczenie) NIE obsługuje `drawIfManaValueAtMost` — wraca przed
    // logiką dobrania z gałęzi poniżej. Żadna karta dziś tego nie łączy, więc brak skutku w grze.
    // Gdy pojawi się karta „zniszcz … jeśli MV było ≤N, dobierz kartę” z wieloma celami:
    // najpierw ustalić semantykę z Oracle/rulingu (per cel czy łącznie), dopisać test,
    // dopiero potem dodać obsługę TUTAJ (nie łatać po cichu).
    if (effect.targetIndices) {
      destroyPermanents(state,effect.targetIndices.map(i=>targets[i]).filter(Boolean));
      return Boolean(state.pendingReplacementChoice);
    }
    // Destroy target artifact/permanent (Shatter, CR 701.8a): cel trafia do grobu
    // (zmiana strefy battlefield → graveyard), co odpala trigger „dies” przez
    // zdarzenie object_moved (jak sacrifice). W engine bez regeneracji destroy
    // i sacrifice różnią się wyłącznie eventem.
    // `targetIndex` wskazuje pozycję na liście celów (konwencja reszty
    // efektów — Vandalize „Destroy both": efekt 2 niszczy cel nr 2, czyli
    // land; bez tego drugi efekt ponownie celował w artefakt i land przeżywał).
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return; // nielegalny/zniknięty cel — brak efektu (CR 608.2b)
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    // Indestructible (CR 702.12): permanenty z tym keywordem nie da się
    // zniszczyć — destroy nie ma efektu. To generyczna cecha obiektu, nie
    // warunek na nazwę karty (łagodzi deathtouch i śmiertelne obrażenia
    // już w state-based actions, tu chroni przed efektem „destroy").
    // M272 (błąd #19): pełna sekwencja destroy (indestructible → shield →
    // regeneracja → strefa śmierci) mieszka we WSPÓLNYM helperze.
    // Batch 68 (Raze to the Ground, ruling 2022-10-14): „If its mana value was 1 or less,
    // draw a card.\" — wartość MANA zapisana PRZED zniszczeniem („was\"); warunek
    // nie zależy od tego, czy zniszczenie się udało (np. indestructible).
    const manaValueAtResolution = object.manaCost ?? 0;
    destroyPermanentByEffect(state, targetId);
    if (effect.drawIfManaValueAtMost != null && manaValueAtResolution <= effect.drawIfManaValueAtMost) {
      drawPlayerCards(state, sourceObject?.controllerId ?? object.controllerId, 1, 'effect');
    }
    return Boolean(state.pendingReplacementChoice);
  }
  if (effect.type === 'sacrifice_permanent') {
    // Poświęcenie permanentu: domyślnie samo źródło („sacrifice it"), z
    // możliwością wskazania celu przez targets[0]. Trafia do grobu (nie exile).
    const targetId = targets[0] ?? sourceObject.id;
    // CR 608.2b: cel zniknął z pola bitwy przed rozstrzygnięciem — brak efektu.
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    // Finality counter (CR 122.1h): poświęcenie też jest śmiercią — zamiast
    // grobu obiekt idzie do exile (wcześniej tylko zgony SBA).
    const toZone = deathZoneFor(state, object);
    const destId = `${toZone}-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, object.id, toZone, destId);
    state.events.push(event('permanent_sacrificed', {
      fromId: object.id, objectId: destId, playerId: object.controllerId, object: moved, cardId: moved.cardId, toZone,
    }));
    return;
  }
  if (effect.type === 'return_with_counter') {
    // Persist (CR 702.79): stwór wraca z grobu na pole bitwy pod kontrolą
    // WŁAŚCICIELA z licznikiem -1/-1, o ile nie miał liczników -1/-1 w chwili
    // śmierci (LKI — formerCounters ustawiane przy zmianie strefy).
    const targetId = targets[0] ?? sourceObject.id;
    const object = state.objects.get(targetId);
    // Jak wyżej (CR 400.7): karta zdążyła zmienić strefę — persist wygasa.
    if (!object || object.zone !== 'graveyard') return;
    const riot = riotForEffectEntry(state, object, effect, sourceObject, targets, context);
    if (riot.pending) return true;
    const newId = `permanent-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'battlefield', newId);
    state.objects.set(newId, Object.freeze({ ...moved, summoningSickness: true }));
    applyRiotOnEntry(state, newId, riot.choices, targetId);
    // M273 (błąd #24): najpierw liczniki WEJŚCIA karty (CR 122.6), potem
    // licznik nadawany przez efekt („return with a -1/-1 counter on it").
    applyEnterCounters(state, newId);
    addCounter(state, newId, effect.counter ?? '-1/-1', effect.amount ?? 1);
    state.events.push(event('object_moved', { fromId: targetId, object: state.objects.get(newId), fromZone: 'graveyard', toZone: 'battlefield' }));
    return;
  }
  if (effect.type === 'reanimate_under_your_control') {
    // Puppeteer Clique: „put target creature card from an opponent's graveyard
    // onto the battlefield under your control. It gains haste. At the beginning
    // of your next end step, exile it." Kontrola przechodzi na kontrolera
    // źródła (jedyny efekt zmiany kontroli w engine), stwór dostaje haste,
    // a wygnanie jest opóźnionym triggerem (state.delayedTriggers).
    const targetId = targets[0];
    // CR 608.2b: karta mogła opuścić grób przed rozstrzygnięciem — brak efektu.
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'graveyard' || object.kind !== 'creature') return;
    const controllerId = sourceObject.controllerId;
    const riot = riotForEffectEntry(state, object, effect, sourceObject, targets, context, controllerId);
    if (riot.pending) return true;
    const newId = `permanent-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'battlefield', newId);
    const keywords = [...new Set([...(moved.keywords ?? []), ...(effect.grantKeywords ?? [])])];
    const permanent = Object.freeze({ ...moved, controllerId, keywords: Object.freeze(keywords), summoningSickness: true });
    state.objects.set(newId, permanent);
    applyRiotOnEntry(state, newId, riot.choices, targetId);
    // M273 (błąd #24, CR 122.6 + 614.1c): liczniki WEJŚCIA obowiązują przy
    // każdym wejściu na pole bitwy, także przy reanimacji — bez nich
    // Servant of the Scale wraca jako 0/0 i ginie od razu (CR 704.5f).
    applyEnterCounters(state, newId);
    state.events.push(event('object_moved', { fromId: targetId, object: state.objects.get(newId), fromZone: 'graveyard', toZone: 'battlefield' }));
    state.events.push(event('control_changed', { objectId: newId, cardId: permanent.cardId, controllerId, fromControllerId: moved.controllerId }));
    if (effect.exileAtNextEndStep) {
      state.delayedTriggers.push({
        type: 'exile_object', objectId: newId, playerId: controllerId,
        // „At the beginning of your NEXT end step" — trigger należy do
        // kontrolera i czeka na jego najbliższy krok end.
        armedOnTurn: state.turn.number, cardId: permanent.cardId,
        // M262: źródłem wygnania jest karta, która postawiła permanenta.
        exiledBy: sourceObject.cardId,
      });
    }
    return;
  }
  if (effect.type === 'scry') {
    // M177/C (Sifter Wurm): „scry 3, THEN reveal the top card of your
    // library. You gain life equal to that card's mana value” — reveal
    // dzieje się PO decyzji scry (flaga na pendingScry, konsumowana w
    // resolve_scry); bez blokady (pusta biblioteka) — od razu.
    // Scry N (CR 701.22a, minimalny wymiar — pierwsza karta to Prismari Campus):
    // patrzymy na N wierzchnich kart własnej biblioteki; decyzję o spodzie
    // podejmuje gracz osobną komendą resolve_scry (patrz game-state.js).
    if (!Number.isInteger(effect.amount) || effect.amount < 1) throw new RangeError('Scry wymaga dodatniej liczby kart');
    const ownerId = sourceObject.controllerId;
    const seen = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === ownerId).slice(0, effect.amount);
    // Scry może odpalić się z triggera w turze PRZECIWNIKA (Nefarious Imp:
    // „whenever one or more permanents you control leave the battlefield").
    // Decyzja należy do właściciela, więc priorytet przechodzi na niego i
    // wraca po resolve_scry — inaczej gracz z priorytetem nie miałby żadnej
    // legalnej komendy i partia stawałaby w miejscu.
    state.pendingScry = seen.length > 0
      ? { playerId: ownerId, objectIds: seen, restorePriorityTo: state.turn.priorityPlayerId }
      : null;
    if (seen.length > 0) state.turn.priorityPlayerId = ownerId;
    state.events.push(event('scry_started', {
      playerId: ownerId, amount: seen.length,
      cardIds: seen.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
    }));
    if (effect.thenRevealTopGainLife) {
      if (seen.length > 0) state.pendingScry.revealTopGainLife = { sourceCardId: sourceObject.cardId ?? null };
      else revealTopGainLife(state, ownerId, sourceObject.cardId ?? null);
    }
    // Zwracamy true, gdy decyzja zablokowała bieg gry — rozstrzyganie czaru
    // (resolveTopOfStack) musi wtedy wstrzymać dalsze efekty do resolve_*.
    return seen.length > 0;
  }
  if (effect.type === 'surveil') {
    // Surveil N (CR 701.25, Curate): patrzymy na N wierzchnich kart własnej
    // biblioteki; decyzja o liczbie kart do grobu należy do gracza (komenda
    // resolve_surveil), reszta zostaje na wierzchu w pierwotnej kolejności.
    if (!Number.isInteger(effect.amount) || effect.amount < 0) throw new RangeError('Surveil wymaga nieujemnej liczby kart');
    // CR 701.25c: surveil 0 nie jest zdarzeniem, inaczej niż surveil
    // dodatniej liczby przy pustej bibliotece (CR 701.25d).
    if (effect.amount === 0) return false;
    const ownerId = sourceObject.controllerId;
    const seen = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === ownerId).slice(0, effect.amount);
    state.pendingSurveil = seen.length > 0
      ? { playerId: ownerId, objectIds: seen, restorePriorityTo: state.turn.priorityPlayerId }
      : null;
    if (seen.length > 0) state.turn.priorityPlayerId = ownerId;
    state.events.push(event('surveil_started', {
      playerId: ownerId, amount: seen.length,
      cardIds: seen.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
    }));
    // Brak karty nie anuluje samej czynności: nie ma wyboru, ale nastąpiła.
    if (seen.length === 0) {
      state.events.push(event('surveil_resolved', {
        playerId: ownerId, total: 0, milledCount: 0, topOrder: [],
      }));
    }
    return seen.length > 0;
  }
  if (effect.type === 'take_initiative') {
    // Audyt PR #168/A-3 (CR 727.2 i CR 727.5): także OBECNY posiadacz może
    // ponownie „take the initiative" i za każdym razem venture'uje. Nie
    // powstaje drugie oznaczenie; zmienia się tylko postęp w lochu.
    const playerId = effect.playerId ?? sourceObject.controllerId;
    const previous = state.initiativePlayerId ?? null;
    state.initiativePlayerId = playerId;
    // M163/B: „po raz pierwszy" dotyczy WEJŚCIA do lochu, a nie zmiany
    // posiadacza (po odzyskaniu istniejący postęp może dalej trwać).
    const firstTime = (state.undercityProgress[playerId] ?? 0) === 0;
    state.events.push(event('initiative_taken', { playerId, previousPlayerId: previous, firstTime }));
    ventureIntoUndercity(state, playerId);
    return;
  }
  if (effect.type === 'venture_into_undercity') {
    const playerId = effect.playerId ?? sourceObject.controllerId;
    ventureIntoUndercity(state, playerId);
    return;
  }
  if (effect.type === 'clash') {
    // Clash (CR 701.30, Release the Ants): obaj gracze odsłaniają wierzchnią
    // kartę swojej biblioteki i każdy kładzie ją na WIERZCH ALBO SPÓD — to
    // realny wybór gracza (blokująca decyzja resolve_clash_choice, jak
    // scry/surveil). Wygrywa wyższa mana value; brak karty (pusta biblioteka)
    // to przegrana tej strony, a remis nie jest wygraną żadnej ze stron (CR 701.30,
    // Q: log pisze wtedy „nie wygrywa”). „If you win, return the spell to
    // its owner's hand" rozstrzyga się po decyzjach — pendingSpellReturnToHand.
    // Bog Hoodlums (LRW): „If you win, put a +1/+1 counter on this creature" —
    // deskryptor `counterOnWin` niesie nazwę licznika, a `sourceId` cel
    // (źródło zdolności). Reguła jest DRUKOWANA na karcie, więc licznik kładzie
    // się po decyzjach obu graczy, gdy źródło wciąż na polu bitwy (CR 701.30;
    // zniknięte źródło = brak celu, jak każdy efekt „this creature").
    if (!state.players.some((player) => player.id === sourceObject.controllerId)) {
      throw new Error('Nieznany kontroler clash');
    }
    const playerId = sourceObject.controllerId;
    const opponentId = state.players.find((player) => player.id !== playerId).id;
    const revealTop = (id) => {
      const topId = state.zones.library.find((objectId) => state.objects.get(objectId)?.controllerId === id);
      if (!topId) return null;
      const object = state.objects.get(topId);
      state.events.push(event('card_revealed', { playerId: id, objectId: topId, cardId: object.cardId, clash: true }));
      return object;
    };
    const mine = revealTop(playerId);
    const theirs = revealTop(opponentId);
    const myValue = mine ? (mine.manaCost ?? 0) : -1;
    const opponentValue = theirs ? (theirs.manaCost ?? 0) : -1;
    const won = myValue > opponentValue;
    // Q (uwagi z gry, 2026-10-18): remis to NIE wygrana, ale i nie przegrana —
    // CR 701.30: wygrywa tylko gracz z wyższą wartością, przy równej nikt.
    // Pole `tie` pozwala logowi napisać „nie wygrywa” zamiast „przegrywa”.
    const tie = myValue === opponentValue;
    state.events.push(event('clash_resolved', {
      playerId, opponentId,
      myManaValue: mine ? myValue : null,
      opponentManaValue: theirs ? opponentValue : null,
      won,
      tie,
      pendingChoices: Boolean(mine || theirs),
    }));
    if (!mine && !theirs) {
      // Obie biblioteki puste — nie ma czego odkładać; rozstrzygnięcie od razu.
      if (won && effect.returnToHandOnWin) state.pendingSpellReturnToHand = true;
      return;
    }
    // Decyzje „wierzch albo spód" — każdy gracz, który ma kartę, w kolejności
    // caster → przeciwnik (niezależne wybory). Blokuje grę do resolve_clash_choice.
    state.pendingClash = {
      choices: [playerId, opponentId].filter((id) => (id === playerId ? mine : theirs)),
      cards: {
        [playerId]: mine ? mine.id : null,
        [opponentId]: theirs ? theirs.id : null,
      },
      won,
      // Karta, która wywołała clash (czar na stosie albo stwór z ETB). Jawna dla
      // obu graczy: UI pokazuje jej nazwę na początku modala decyzji (klikalną).
      sourceCardId: sourceObject.cardId ?? null,
      returnToHandOnWin: Boolean(effect.returnToHandOnWin),
      // Nagroda licznikiem (Bog Hoodlums) — niesie cel (źródło) i nazwę
      // licznika; rozstrzyga się w resolve_clash_choice po ostatniej decyzji.
      counterOnWin: effect.counterOnWin ?? null,
      counterTargetId: effect.counterOnWin ? sourceObject.id : null,
      restorePriorityTo: state.turn.activePlayerId,
    };
    // Priorytet przechodzi na pierwszego wybierającego (jak scry/surveil) —
    // pętla symulacji pyta wtedy właściwego gracza; po decyzjach wraca.
    state.turn.priorityPlayerId = state.pendingClash.choices[0];
    // Zwracamy true — resolveTopOfStack wstrzymuje dalsze efekty czaru
    // (state.pendingSpell), a czar zostaje na stosie do zakończenia decyzji.
    return true;
  }
  if (effect.type === 'turn_face_up') {
    // CR 608.2b: źródło zniknęło z pola bitwy (LKI stub) — nie ma czego obracać.
    const flipSource = state.objects.get(sourceObject.id);
    if (!flipSource || flipSource.zone !== 'battlefield' || !flipSource.faceDown) return;
    turnFaceUp(state, sourceObject.id, effect.counters ?? {});
    return;
  }
  if (effect.type === 'return_creature_card_to_hand') {
    // Grave Exchange (pierwszy cel): „Return target creature card from your
    // graveyard to your hand." Nielegalny/zniknięty cel (null) = brak efektu.
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    // CR 608.2b: karta mogła opuścić grób przed rozstrzygnięciem — brak efektu.
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'graveyard' || object.kind !== 'creature') return;
    const handId = `hand-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'hand', handId);
    state.events.push(event('object_moved', { fromId: targetId, object: moved, fromZone: 'graveyard', toZone: 'hand' }));
    return;
  }
  // Batch 70 (Paranormal Analyst, CR 608.2 + ruling DSK 2024-09-20): „put a
  // card you put into your graveyard this way into your hand" — karty wskazane
  // przez ZDARZENIE nadrzędne (kontekst triggera; klucz z deskryptora), a nie
  // cel Oracle. Karta, która w międzyczasie opuściła grób, nie jest znajdowana
  // („if a card … leaves your graveyard before … resolves, you won't be able to
  // put that card in your hand"), więc bierzemy pierwszą, która WCIĄŻ leży
  // w grobie. Brak trafień = brak skutku (CR 608.2b), bez crasha.
  if (effect.type === 'return_context_graveyard_card_to_hand') {
    const ids = context?.[effect.contextKey ?? 'manifestDreadGraveyardIds'] ?? [];
    for (const objectId of ids) {
      const object = state.objects.get(objectId);
      if (!object || object.zone !== 'graveyard') continue;
      const handId = `hand-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, objectId, 'hand', handId);
      state.events.push(event('object_moved', {
        fromId: objectId, object: moved, fromZone: 'graveyard', toZone: 'hand',
      }));
      return;
    }
    return;
  }
  // Circle of the Land Druid: „return target land card from your graveyard to
  // your hand". Wariant generyczny return_creature_card_to_hand — filtr typu
  // opisuje deskryptor (`cardKind`), a nie nazwa karty (ADR 0002).
  if (effect.type === 'return_card_from_graveyard_to_hand') {
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'graveyard') return; // CR 608.2b
    if (effect.cardKind === 'land') {
      const isLand = object.kind === 'land' || (object.types ?? []).includes('Land');
      if (!isLand) return;
    }
    const handId = `hand-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'hand', handId);
    state.events.push(event('object_moved', {
      fromId: targetId, object: moved, fromZone: 'graveyard', toZone: 'hand',
    }));
    // Cemetery Recruitment (EMN): „If it's a Zombie card, draw a card."
    // Generycznie: po powrocie, jeśli karta ma podtyp z listy — dobierz
    // (filtr po podtypie, nie nazwie — ADR 0002).
    if (effect.drawIfSubtypes?.length
      && effect.drawIfSubtypes.some((sub) => hasCreatureType(moved, sub, state))) {
      drawPlayerCards(state, sourceObject.controllerId, 1, 'effect');
    }
    return;
  }
  if (effect.type === 'put_graveyard_card_on_bottom') {
    // Barkform Harvester: „{2}: Put target card from your graveyard on the
    // bottom of your library." Nowy obiekt w bibliotece na jej końcu (spód).
    const targetId = targets[0];
    if (targetId == null) return;
    // CR 608.2b: karta mogła opuścić grób przed rozstrzygnięciem — brak efektu.
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'graveyard') return;
    const libId = `library-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'library', libId);
    state.events.push(event('object_moved', { fromId: targetId, object: moved, fromZone: 'graveyard', toZone: 'library', toBottom: true }));
    return;
  }
  if (effect.type === 'exile_graveyard_card') {
    // Batch 59 (Scavenging Harpy): „exile target card from an opponent's
    // graveyard" — karta-cel opuszcza grób i idzie na wygnanie (nowy obiekt,
    // CR 400.7). CR 608.2b: cel mógł opuścić grób przed rozstrzygnięciem
    // (np. inny efekt wygnał go wcześniej) — wtedy brak efektu, bez błędu.
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'graveyard') return;
    const exileId = `exile-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'exile', exileId, { exiledBy: sourceObject.cardId });
    state.events.push(event('object_moved', {
      fromId: targetId, object: moved, fromZone: 'graveyard', toZone: 'exile',
    }));
    return;
  }
  if (effect.type === 'shuffle_graveyard_cards_into_library') {
    // Batch 59 (Memory's Journey): „Target player shuffles up to three target
    // cards from their graveyard into their library."
    // Ruling WotC 2011-09-22 (ADR 0028) rozstrzyga DWA przypadki brzegowe:
    //  - nielegalny cel-GRACZ → czar nie robi NIC (nawet jeśli karty są nadal
    //    legalne — czar nie może kazać nielegalnemu celowi tasować);
    //  - brak wskazanych kart (albo wszystkie przestały być legalne) → gracz
    //    i tak tasuje swoją bibliotekę.
    const playerIndex = effect.playerTargetIndex ?? 0;
    const playerId = targets[playerIndex];
    if (playerId == null || !state.players.some((player) => player.id === playerId)) return;
    // Pozycje kart: wszystkie celowane poza pozycją gracza (kolejność slotów
    // zależy od deskryptora, więc pytamy o jawną listę, a nie o „resztę").
    const cardIndexes = effect.cardTargetIndexes
      ?? targets.map((_, index) => index).filter((index) => index !== playerIndex);
    for (const index of cardIndexes) {
      const cardId = targets[index];
      if (cardId == null) continue;
      const object = state.objects.get(cardId);
      // CR 608.2b: karta, która opuściła grób (albo przestała być kartą tego
      // gracza) przed rozstrzygnięciem, nie jest tasowana do biblioteki.
      if (!object || object.zone !== 'graveyard' || object.controllerId !== playerId) continue;
      const libId = `library-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, cardId, 'library', libId);
      state.events.push(event('object_moved', {
        fromId: cardId, object: moved, fromZone: 'graveyard', toZone: 'library', shuffledIn: true,
      }));
    }
    // Tasowanie należy do CELU („their library") — dokładnie jego karty
    // mieszamy w bibliotece; seed z numeru obiektu (deterministyczny, ADR 0005).
    shuffleOwnLibrary(state, playerId);
    state.events.push(event('library_shuffled', { playerId, sourceCardId: sourceObject?.cardId ?? null }));
    return;
  }
  if (effect.type === 'put_graveyard_card_on_top') {
    // Batch 24 (Mystic Sanctuary): „put target instant or sorcery card from
    // your graveyard on top of your library". Na wierzch = przed pierwszą
    // WŁASNĄ kartą od wierzchu (biblioteka to wspólna lista obu graczy;
    // wzorzec graveyard_top_choice w game-state.js).
    const targetId = targets[0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'graveyard') return;
    const libId = `library-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'library', libId);
    const library = state.zones.library.filter((id) => id !== libId);
    const topIndex = library.findIndex((id) => state.objects.get(id)?.controllerId === moved.controllerId);
    if (topIndex === -1) library.unshift(libId);
    else library.splice(topIndex, 0, libId);
    state.zones.library = library;
    state.events.push(event('object_moved', { fromId: targetId, object: moved, fromZone: 'graveyard', toZone: 'library', toTop: true }));
    return;
  }
  if (effect.type === 'buff_opponents_creatures') {
    // Hysterical Blindness / Turn the Tide: „Creatures your opponents control
    // get ±N/±0 until end of turn." Efekt CIĄGŁY do końca tury, ale zbiór
    // stworów jest ustalany przy rozstrzygnięciu (CR 611.2c) — stwór
    // przeciwnika wchodzący PÓŹNIEJ nie jest osłabiony (M101/B2).
    state.untilEndOfTurnBuffs = [
      ...(state.untilEndOfTurnBuffs ?? []),
      Object.freeze({
        // D4b (CR 613.7b): znacznik efektu — porządek w warstwie 6 (keywordy).
        ts: nextTimestamp(state),
        controllerId: sourceObject.controllerId,
        opponent: true,
        objectIds: Object.freeze(affectedCreatureIds(state, sourceObject.controllerId, true)),
        power: effect.power ?? 0,
        toughness: effect.toughness ?? 0,
        keywords: Object.freeze([...(effect.keywords ?? [])]),
      }),
    ];
    emitMassBuff(state, sourceObject, state.untilEndOfTurnBuffs[state.untilEndOfTurnBuffs.length - 1], 'opponents');
    return;
  }
  if (effect.type === 'start_engines') {
    // „Start your engines!" (DFT): jeden choke point `startEnginesFor`
    // (players.js) — ten sam, który woła akcja stanowa w `state-based.js`.
    // Ścieżka efektowa zostaje dla kart, które kazzą „start your engines!"
    // JAKO EFEKT (nie jako zdolność ciągłą); wzrost prędkości — triggers.js.
    startEnginesFor(state, sourceObject.controllerId);
    return;
  }
  if (effect.type === 'redirect_spell_target') {
    // Willbender (Batch 24): „When this creature is turned face up, change the
    // target of target spell or ability with a single target." Cel triggera
    // (targets[0]) to czar na stosie; efekt kolejkuje DECYZJĘ nowego celu
    // (pendingRedirectChoice) — kandydaci liczeni dynamicznie w bramce
    // execute (legalTargetCandidates specyfikacji czaru, minus obecny cel).
    const stackId = targets[0];
    const spell = state.objects.get(stackId);
    if (!spell || spell.zone !== 'stack') return;
    // M110: wpisem stosu może być czar ALBO zdolność (aktywowana/triggerowana)
    // — Oracle mówi „spell or ability with a single target" (CR 115.7).
    const single = singleTargetOfStackEntry(spell);
    if (!single) return;
    const spec = single.spec;
    state.pendingRedirectChoice = {
      playerId: sourceObject.controllerId,
      sourceId: sourceObject.id,
      sourceCardId: sourceObject.cardId ?? null,
      stackId,
      spellControllerId: spell.controllerId,
      spellCardId: spell.cardId ?? null,
      currentTargetId: single.targetId,
      entryKind: single.kind,
      spec,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = sourceObject.controllerId;
    state.events.push(event('redirect_choice_required', {
      playerId: sourceObject.controllerId,
      // Zgłoszenie F (CR 109.5): log musi móc nazwać KONTROLERA czaru —
      // ograniczenia celu („your graveyard") liczy się z jego perspektywy,
      // a nie gracza, który przekierowuje (lista kandydatów wygląda wtedy
      // „na cudzą”, i tak też wyglądała właścicielowi).
      spellControllerId: spell.controllerId,
      stackId, cardId: spell.cardId ?? null,
      currentTargetId: single.targetId, entryKind: single.kind,
    }));
    return;
  }
  if (effect.type === 'damage_enchanted_player') {
    // Curse of the Pierced Heart: „this Aura deals 1 damage to that player
    // or a planeswalker that player controls." Engine nie ma planeswalkerów,
    // więc obrażenia zawsze trafiają zaczarowanego gracza. Wspólny pipeline
    // non-combat: prewencja (tarcze/filtr), event z kwotą zadaną, lifelink.
    const playerId = context?.enchantedUpkeepPlayerId ?? sourceObject.enchantedPlayerId;
    if (!playerId) return;
    dealNonCombatDamage(state, sourceObject, playerId, effect.amount ?? 0);
    return;
  }
  // Batch 23: Feedback — „At the beginning of the upkeep of enchanted
  // enchantment's controller, this Aura deals 1 damage to that player."
  // attachedTo wskazuje enchantment, jego kontroler to cel obrażeń.
  if (effect.type === 'lose_life_enchanted_permanent_controller') {
    // Batch 48 (Clawing Torment, NEO): „Enchanted permanent has »At the
    // beginning of your upkeep, you LOSE 1 LIFE.«" Wariant Feedbacku, ale
    // utrata zycia (CR 118.2), nie obrazenia — nie da sie jej zapobiec
    // prewencja obrazen ani przekierowac.
    const enchantedId = sourceObject.attachedTo;
    if (!enchantedId) return;
    const enchanted = state.objects.get(enchantedId);
    if (!enchanted || enchanted.zone !== 'battlefield') return;
    changeLife(state, enchanted.controllerId, -(effect.amount ?? 1));
    return;
  }
  if (effect.type === 'your_creatures_gain_keywords_until_end_of_turn') {
    // Batch 48 (Stampeding Elk Herd, DTK): formidable — „creatures YOU
    // control gain trample until end of turn". Zbior stworow ustalany PRZY
    // ROZSTRZYGNIECIU (CR 611.2c): stwor wchodzacy pozniej nie dostaje nic.
    // Slowa kluczowe sa deskryptorem, wiec ta sama sciezka obsluzy przyszle
    // „gain flying" itd.
    const controllerId = sourceObject.controllerId;
    const keywords = effect.keywords ?? [];
    if (keywords.length === 0) return;
    const affected = [];
    for (const id of state.zones.battlefield) {
      const object = state.objects.get(id);
      if (!object || object.kind !== 'creature' || object.controllerId !== controllerId) continue;
      affected.push(id);
    }
    if (affected.length === 0) return;
    state.untilEndOfTurnBuffs = [
      ...(state.untilEndOfTurnBuffs ?? []),
      Object.freeze({
        // D4b (CR 613.7b): znacznik efektu — porządek w warstwie 6 (keywordy).
        ts: nextTimestamp(state),
        controllerId,
        objectIds: Object.freeze(affected),
        power: 0,
        toughness: 0,
        keywords: Object.freeze([...keywords]),
      }),
    ];
    state.events.push(event('mass_stats_modified', {
      playerId: controllerId, objectIds: [...affected],
      power: 0, toughness: 0, keywords: [...keywords],
    }));
    return;
  }
  if (effect.type === 'damage_enchanted_permanent_controller') {
    const enchantedId = sourceObject.attachedTo;
    if (!enchantedId) return;
    const enchanted = state.objects.get(enchantedId);
    if (!enchanted || enchanted.zone !== 'battlefield') return;
    dealNonCombatDamage(state, sourceObject, enchanted.controllerId, effect.amount ?? 1);
    return;
  }
  // Batch 23: Scorch Spitter — „Whenever this creature attacks, it deals
  // 1 damage to the player or planeswalker it's attacking." W 1v1
  // obrażenia zawsze trafiają defendingPlayer (engine nie ma planeswalkerów).
  if (effect.type === 'damage_defending_player') {
    // W 1v1 obrażenia zawsze trafiają defendingPlayer (engine nie ma
    // planeswalkerów); fallback = przeciwnik kontrolera źródła.
    const defendingId = state.combat?.defendingPlayerId
      ?? state.players.find((pl) => pl.id !== sourceObject.controllerId)?.id;
    if (!defendingId) return;
    dealNonCombatDamage(state, sourceObject, defendingId, effect.amount ?? 1);
    return;
  }
  // Batch 23: Shiv's Embrace — "{R}: Enchanted creature gets +1/+0 until
  // end of turn." Aura na polu bitwy pompuje swojego gospodarza (attachedTo).
  if (effect.type === 'pump_enchanted_creature') {
    const enchantedId = sourceObject.attachedTo;
    if (!enchantedId) return;
    const enchanted = state.objects.get(enchantedId);
    if (!enchanted || enchanted.zone !== 'battlefield' || enchanted.kind !== 'creature') return;
    modifyStats(state, enchantedId, { power: effect.power ?? 0, toughness: effect.toughness ?? 0 });
    if (effect.keywords?.length) grantKeywordsUntilEndOfTurn(state, enchantedId, effect.keywords);
    return;
  }
  if (effect.type === 'exile_opponent_creature') {
    // Fear of Abduction ETB: exile TARGET opponent creature (CR 115.1b) + link.
    // Wcześniej deterministycznie najsilniejszy — Oracle wymaga celu gracza.
    const chosenId = targets[0];
    let targetId = chosenId;
    if (!targetId) {
      const opponentId = state.players.find((pl) => pl.id !== sourceObject.controllerId)?.id;
      if (!opponentId) return;
      let best = null;
      for (const id of state.zones.battlefield) {
        const obj = state.objects.get(id);
        if (!obj || obj.zone !== 'battlefield' || obj.kind !== 'creature' || obj.controllerId !== opponentId) continue;
        const power = obj.power ?? 0;
        if (best === null || power > best.power) best = { id, power };
      }
      if (!best) return;
      targetId = best.id;
    }
    const live = state.objects.get(targetId);
    if (!live || live.zone !== 'battlefield' || live.kind !== 'creature') return;
    const exileId = `exile-${state.objectSequence++}`;
    const exiled = moveObjectDirectly(state, targetId, 'exile', exileId, { exiledBy: sourceObject.cardId });
    const src = state.objects.get(sourceObject.id);
    if (src) state.objects.set(sourceObject.id, Object.freeze({ ...src, banishedIds: [...(src.banishedIds ?? []), exileId] }));
    // Batch60/9: playerId dla kontraktu zdarzeń (M273) — gracz, którego stwór wygnano.
    state.events.push(event('object_exiled', { fromId: targetId, objectId: exileId, object: exiled, cardId: exiled.cardId, banished: true, playerId: live.controllerId }));
    return;
  }
  if (effect.type === 'return_banished_to_hand') {
    // Fear of Abduction dies: return exiled cards to owners' hands.
    const src = state.objects.get(sourceObject.id);
    for (const exileId of src?.banishedIds ?? []) {
      const exiled = state.objects.get(exileId);
      if (!exiled || exiled.zone !== 'exile') continue;
      const handId = `hand-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, exileId, 'hand', handId);
      state.events.push(event('object_moved', { fromId: exileId, object: moved, fromZone: 'exile', toZone: 'hand', returnedFromBanish: true }));
    }
    return;
  }
  if (effect.type === 'opponent_hand_card_to_top') {
    // Chittering Rats: "target opponent puts a card from their hand on top
    // of their library." (Temat 4 — CR 701.18: kartę WYBIERA cel, nie engine.)
    // Blokująca decyzja resolve_hand_top_choice; sam ruch wykonuje komenda.
    const targetId = targets[0];
    if (!targetId || !state.players.some((pl) => pl.id === targetId)) return;
    const hand = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === targetId);
    if (hand.length === 0) return;
    state.pendingHandTopChoice = {
      playerId: targetId,
      handIds: hand,
      sourceCardId: sourceObject.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = targetId;
    state.events.push(event('hand_top_choice_required', {
      playerId: targetId, cardIds: [...hand], sourceCardId: sourceObject.cardId ?? null,
    }));
    return;
  }
  if (effect.type === 'cant_block') {
    // Panic Spellbomb: „Target creature can't block this turn.” Tymczasowy
    // znacznik na obiekcie — zdejmowany w cleanup razem z innymi grantami.
    const targetId = targets[0];
    if (!targetId) return;
    // CR 608.2b: cel zniknął z pola bitwy przed rozstrzygnięciem — brak efektu.
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield' || object.kind !== 'creature') return;
    if (effect.ifDealtDamage) {
      const last = [...state.events].reverse().find((ev) => ev.type === 'damage_dealt');
      if (!last || last.target !== targetId || (last.amount ?? 0) <= 0) return;
    }
    state.objects.set(targetId, Object.freeze({
      ...object, cantBlock: true, cantBlockUntilCleanup: true,
    }));
    state.events.push(event('cant_block_granted', { objectId: targetId, cardId: object.cardId }));
    return;
  }
  if (effect.type === 'blocks_if_able_until_end_of_turn') {
    // Batch60 (Timely Interference, wariant kicked): „that creature blocks
    // this turn if able." Tymczasowy znacznik na obiekcie — zdejmowany
    // w cleanup (CR 514.2); egzekwowany w declareBlockers, ofertach
    // i auto-deklaracji passów (combat.js — lustro znaleziska J).
    const targetId = targets[0];
    if (!targetId) return;
    // CR 608.2b: cel zniknął z pola bitwy przed rozstrzygnięciem — brak efektu.
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield' || object.kind !== 'creature') return;
    // CR 509.1c liczy wymogi, nie unikalnych blokerów — kolejne efekty
    // na tym samym stworze też muszą być odróżnialne przy konflikcie.
    const blockRequirementCount = blockingRequirementCount(object) + 1;
    state.objects.set(targetId, Object.freeze({ ...object, blocksIfAble: true, blockRequirementCount }));
    state.events.push(event('stats_modified', {
      objectId: targetId, cardId: object.cardId, blocksIfAble: true, blockRequirementCount, sourceId: sourceObject.id,
    }));
    return;
  }
  if (effect.type === 'attacker_gains_control_and_untaps') {
    // Batch 48 (Contested Game Ball, LCI): „Whenever you're dealt combat
    // damage, the ATTACKING PLAYER gains control of this artifact and untaps
    // it." Zmiana kontroli jest TRWALA (bez tempControlUntilTurn) — pilka
    // przechodzi z rak do rak przez cala partie.
    const source = state.objects.get(sourceObject.id);
    if (!source || source.zone !== 'battlefield') return;
    // Atakujący: kontekst triggera (zamrożony przy odpaleniu — state.combat
    // jest null po end_of_combat), potem stan (ścieżki natychmiastowe),
    // na końcu przeciwnik kontrolera (1v1: obrażenia bojowe dostaje się
    // wyłącznie od przeciwnika, z wyjątkiem nadwyżki trample we własnym
    // ataku — stąd kontekst ma pierwszeństwo).
    const attackerId = context.attackingPlayerId
      ?? state.combat?.attackingPlayerId
      ?? state.players.find((p) => p.id !== source.controllerId)?.id
      ?? null;
    if (attackerId == null) return;
    // Edge case (CR, audyt M200/N3): gdy atakującymi był kontroler piłki
    // (otrzymał obrażenia od blokerów we WŁASNYM ataku), „gains control"
    // jest puste — ale Oracle i tak mówi „and untaps it".
    const sameController = attackerId === source.controllerId;
    if (sameController && !source.tapped) return;
    const previous = source.controllerId;
    // M272 (błąd #18): „and untaps it" przechodzi przez wspólny helper —
    // licznik stun (CR 122.1d) i blokada odkręcania obowiązują też tutaj.
    // Helper emituje `object_untapped`, gdy permanent FAKTYCZNIE wstał.
    const wasTapped = untapByEffect(state, source.id, attackerId);
    const poOdkreceniu = state.objects.get(source.id) ?? source;
    state.objects.set(source.id, Object.freeze({ ...poOdkreceniu, controllerId: attackerId, ...(!sameController && source.suspendHasteController ? { suspendHasteController: null } : {}) }));
    if (!sameController) {
      state.events.push(event('control_changed', {
        objectId: source.id, cardId: source.cardId,
        controllerId: attackerId, fromControllerId: previous,
      }));
    }
    // M269 (błąd #3, lekcja L24 / CR 701.26): „and untaps it" jest zdarzeniem
    // widocznym dla reguł i dla gracza — NIEZALEŻNIE od tego, czy przy okazji
    // zmienił się kontroler. Dotąd `object_untapped` powstawało wyłącznie
    // w gałęzi „ten sam kontroler": gdy piłka realnie zmieniała ręce (ścieżka
    // typowa — atakujący to przeciwnik), odkręcenie działo się po cichu.
    // Żaden trigger „becomes untapped" go nie widział, a log stołu pokazywał
    // samą zmianę kontroli, choć permanent stanął odkręcony.
    void wasTapped; // zdarzenie object_untapped emituje wspólny helper
    return;
  }
  if (effect.type === 'sacrifice_self_if_counters_then_treasure') {
    // Batch 48 (Contested Game Ball): „Then if it has five or more point
    // counters on it, sacrifice it and create a Treasure token." Prog jest
    // DESKRYPTOREM (counter/threshold), nie stala w kodzie (ADR 0002).
    const source = state.objects.get(sourceObject.id);
    if (!source || source.zone !== 'battlefield') return;
    const counterName = effect.counter ?? 'point';
    const have = source.counters?.[counterName] ?? 0;
    if (have < (effect.threshold ?? 5)) return;   // ponizej progu — nic sie nie dzieje
    const controllerId = source.controllerId;
    applyEffect(state, { type: 'sacrifice_permanent' }, source, []);
    // Skarb z tej samej współdzielonej definicji co Stash i rezygnacja
    // z rzutu w oknie zdolności (audyt PR #93).
    applyEffect(state, TREASURE_TOKEN_EFFECT, { ...source, controllerId }, []);
    return;
  }
  if (effect.type === 'subtype_spells_gain_flash_and_etb_fight_this_turn') {
    // Batch 48 (Cherished Hatchling, RIX): „you may cast Dinosaur spells this
    // turn as though they had flash, and whenever you cast a Dinosaur spell
    // this turn, it gains »When this creature enters, you may have it fight
    // another target creature.«"
    //
    // Efekt dotyczy PRZYSZLYCH czarow w tej turze, wiec zapisujemy go jako
    // pozwolenie na poziomie STANU (jak inne efekty „this turn"), a nie na
    // konkretnej karcie. Podtyp jest deskryptorem — ta sama sciezka obsluzy
    // przyszle „Angel spells" itd.
    state.subtypeFlashThisTurn = [
      ...(state.subtypeFlashThisTurn ?? []),
      Object.freeze({
        controllerId: sourceObject.controllerId,
        subtype: effect.subtype,
        // M381: zdolność nadawana rzuconemu czarowi tego podtypu. Deskryptor
        // przychodzi z KARTY (jak w `grant_abilities` Fake Your Own Death),
        // a nie z nazwy karty w rdzeniu (ADR 0002). Przed M381 stała tu
        // flaga `etbFight`, której NIKT nie czytał — połowa zdolności
        // Cherished Hatchlinga nie istniała.
        grantedAbility: effect.grantedAbility ? Object.freeze({ ...effect.grantedAbility }) : null,
      }),
    ];
    return;
  }
  if (effect.type === 'creatures_cant_block_this_turn') {
    // Batch 48 (Ruthless Invasion, NPH): „Nonartifact creatures can't block
    // this turn." Efekt GLOBALNY (bez celu) — dotad `cant_block` dzialal
    // wylacznie na jeden wskazany cel. Wyjatek typu jest DESKRYPTOREM
    // (`exceptTypes`), wiec przyszle „non-Zombie creatures can't block"
    // pojda ta sama sciezka bez zmian w silniku (ADR 0002).
    //
    // M200/L (CR 611.2 — efekt CIAGLY): ograniczenie obowiazuje przez
    // cala swoje trwanie i dotyczy kazdego stwora spelniajacego warunek
    // W TYM CZASIE — takze stwora wchodzacego na pole bitwy POZCIEJ w tej
    // turze. Stara implementacja znaczkowala zbiór przy rozstrzygnięciu
    // (jednorazowa flaga na obiekcie) — odchyłka od Oracle (audyt: zbior
    // „zamrazany” przy resolution). Ograniczenie zyj na obiekcie tury
    // (nowa tura = nowy state.turn = wygasniecie naturalne, CR 514.2) i
    // jest czytane read-time w creatureCantBlock (centralny odczyt).
    const except = [...(effect.exceptTypes ?? [])];
    state.turn.cantBlockRestrictions = [...(state.turn.cantBlockRestrictions ?? []), {
      exceptTypes: except,
      cardId: sourceObject?.cardId ?? null,
    }];
    state.events.push(event('turn_cant_block', { exceptTypes: except, cardId: sourceObject?.cardId ?? null }));
    return;
  }
  if (effect.type === 'cant_be_blocked') {
    // Coralhelm Guide: "Target creature can't be blocked this turn."
    // Frilled Sea Serpent (applyTo: 'self'): "This creature can't be blocked this turn."
    const targetId = effect.applyTo === 'self' ? sourceObject?.id : targets[0];
    if (!targetId) return;
    // CR 608.2b: cel zniknął z pola bitwy przed rozstrzygnięciem — brak efektu.
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield' || object.kind !== 'creature') return;
    // M407 (uwaga z gry — Shiva/Mesmerize, Oracle: „can't be blocked THIS
    // TURN"): flaga na obiekcie bez terminu = wieczny dar (odchyłka od Oracle
    // — ten sam audyt co przy cantBlockRestrictions: „jednorazowa flaga na
    // obiekcie” vs wygaśnięcie z numerem tury, CR 514.2). Termin = numer
    // bieżącej tury + 1; odczyt read-time (wzorzec hexproofUntilTurn).
    state.objects.set(targetId, Object.freeze({ ...object, cantBeBlockedUntilTurn: state.turn.number + 1 }));
    state.events.push(event('cant_be_blocked_granted', { objectId: targetId, cardId: object.cardId }));
    return;
  }
  if (effect.type === 'cant_be_blocked_by_power_this_turn') {
    // Batch 77 / E2 (Harvesttide Sentry, coven): „this creature can't be
    // blocked by creatures with power 2 or less this turn." Czasowa wersja
    // statyki Rust-Shield Rampagera — termin numerem tury (wzorzec
    // `cantBeBlockedUntilTurn`, CR 514.2), odczyt w JEDNYM miejscu
    // (`attackerBlockPowerRestriction`, combat.js), z którego korzystają
    // walidacja bloków, pula kandydatów i widok gracza (bot, kafel).
    // Rulingi 2021-09-24: po rozstrzygnięciu utrata coven nic nie zmienia;
    // próg sprawdzany tylko przy deklaracji blokerów (CR 509.1b).
    const targetId = effect.applyTo === 'self' ? sourceObject?.id : targets[0];
    const object = targetId ? state.objects.get(targetId) : null;
    // CR 608.2b / 400.7: obiekt opuścił pole (nowy obiekt) — brak efektu.
    if (!object || object.zone !== 'battlefield' || object.kind !== 'creature') return;
    const maxPower = effect.maxPower;
    if (!Number.isInteger(maxPower)) throw new RangeError('cant_be_blocked_by_power_this_turn wymaga całkowitego maxPower');
    const prev = object.cantBeBlockedByPowerUntil;
    const untilTurn = state.turn.number + 1;
    const stillActive = prev && state.turn.number < prev.untilTurn;
    const merged = stillActive ? Math.max(prev.maxPower, maxPower) : maxPower;
    state.objects.set(targetId, Object.freeze({ ...object, cantBeBlockedByPowerUntil: Object.freeze({ maxPower: merged, untilTurn }) }));
    state.events.push(event('block_power_restriction_granted', { objectId: targetId, cardId: object.cardId, maxPower: merged }));
    return;
  }
  if (effect.type === 'destroy_pair_if_same_colors') {
    // Dead Ringers (APC): „Destroy two target nonblack creatures UNLESS EITHER
    // ONE IS A COLOR THE OTHER ISN'T. They can't be regenerated."
    // Oracle = równość ZBIORÓW kolorów obu celów (CR 105.2): dwa zielone stwory
    // tak, zielony vs zielono-biały nie, dwa bezbarwne (puste zbiory) tak.
    // Efekt jest „wszystko albo nic" — jeśli kolory się różnią, NIC nie ginie.
    const idA = targets[effect.targetIndexA ?? 0];
    const idB = targets[effect.targetIndexB ?? 1];
    if (idA == null || idB == null) return;
    const objectA = state.objects.get(idA);
    const objectB = state.objects.get(idB);
    // CR 608.2b — jeśli którykolwiek cel zniknął, czar nie robi nic dla niego;
    // przy porównaniu kolorów brak jednego celu = brak porównania = brak efektu.
    if (!objectA || objectA.zone !== 'battlefield') return;
    if (!objectB || objectB.zone !== 'battlefield') return;
    const colorsA = [...effectiveColors(objectA)].sort();
    const colorsB = [...effectiveColors(objectB)].sort();
    const sameColors = colorsA.length === colorsB.length
      && colorsA.every((color, index) => color === colorsB[index]);
    state.events.push(event('destroy_pair_color_check', {
      cardId: sourceObject?.cardId ?? null,
      colorsA, colorsB, matched: sameColors,
    }));
    if (!sameColors) return;
    // „They can't be regenerated" — znacznik PRZED zniszczeniem, żeby tarcza
    // regeneracji nie uratowała celu (ta sama lista, co Rage of Purphoros).
    for (const targetId of [idA, idB]) {
      if (!(state.cantBeRegeneratedThisTurn ?? []).includes(targetId)) {
        state.cantBeRegeneratedThisTurn = [...(state.cantBeRegeneratedThisTurn ?? []), targetId];
      }
    }
    destroyPermanents(state, [idA,idB]);
    return Boolean(state.pendingReplacementChoice);
  }
  if (effect.type === 'cant_be_regenerated_this_turn') {
    // Rage of Purphoros (THS): „It can't be regenerated this turn." Flaga
    // trwała do końca tury ustawiana na celu — tryRegenerate w state-based.js
    // (SBA) i destroy_permanent w effects.js sprawdzają listę
    // state.cantBeRegeneratedThisTurn, żeby regeneracja tego obiektu
    // nie zadziałała (nawet jeśli obiekt ma aktywną tarczę regeneracji
    // z innego źródła — planeswalker, druga karta, itd.). Czyszczona
    // w cleanup razem z regenerationShields (oba trwają do końca tury).
    const targetId = targets[0];
    if (!targetId) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return;
    if (!(state.cantBeRegeneratedThisTurn ?? []).includes(targetId)) {
      state.cantBeRegeneratedThisTurn = [
        ...(state.cantBeRegeneratedThisTurn ?? []),
        targetId,
      ];
    }
    state.events.push(event('cant_be_regenerated_set', {
      objectId: targetId, cardId: object.cardId, untilEndOfTurn: true,
    }));
    return;
  }
  if (effect.type === 'sacrifice_food_choice') {
    // Insatiable Appetite: „You may sacrifice a Food. If you do, +5/+5.
    // Otherwise, +3/+3.” Blokująca decyzja — jak scry/surveil: czar
    // wstrzymuje rozstrzyganie do resolve_food_choice.
    //
    // O3/U5 (audyt #146, fala 2026-10-01): OBA warianty przychodzą
    // z deskryptora karty (ADR 0010 — dane reguł karty w repozytorium; ADR
    // 0002 — silnik bez liczb konkretnej karty). Silnik nie zna „5/3”:
    // stosuje `powerIfKept`/`toughnessIfKept` w gałęzi automatycznej
    // i przenosi oba warianty do stanu oczekującej decyzji, skąd bierze je
    // rozstrzygnięcie ORAZ widok gracza (`view.foodChoice`, ADR 0017).
    // Kompletność liczb pilnuje strażnik katalogu
    // (`test/audyt-u5-o3-food-deskryptor.test.js`); `?? 0` to tylko bezpieczeństwo
    // typu (pole nieobecne = brak wzmocnienia), nie cicha domyślna „trójka”.
    const keptPump = { power: effect.powerIfKept ?? 0, toughness: effect.toughnessIfKept ?? 0 };
    const sacrificedPump = { power: effect.powerIfSacrificed ?? 0, toughness: effect.toughnessIfSacrificed ?? 0 };
    const controllerId = sourceObject.controllerId;
    const foodCandidates = state.zones.battlefield.filter((id) => {
      const object = state.objects.get(id);
      return object?.controllerId === controllerId && object.zone === 'battlefield'
        && (object.subtypes ?? []).includes('Food');
    });
    if (foodCandidates.length === 0) {
      // Brak Food — automatycznie „Otherwise”.
      const creatureId = targets[0];
      if (creatureId) {
        const creatureObj = state.objects.get(creatureId);
        if (creatureObj && creatureObj.zone === 'battlefield' && creatureObj.kind === 'creature') {
          modifyStats(state, creatureId, keptPump);
        }
      }
      state.events.push(event('food_choice_resolved', { playerId: controllerId, sacrificed: false, auto: true }));
      return; // Nie blokuje — brak decyzji.
    }
    state.pendingFoodChoice = {
      playerId: controllerId, creatureId: targets[0], hasFood: true, foodIds: foodCandidates,
      restorePriorityTo: state.turn.priorityPlayerId,
      // Oba warianty jadą dalej: rozstrzygnięcie (`resolve_food_choice`) i widok
      // decydenta czytają TĘ SAMĄ liczbę (L41 — jedna miara, jedno źródło).
      pumpIfSacrificed: sacrificedPump, pumpIfKept: keptPump,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('food_choice_required', { playerId: controllerId, creatureId: targets[0] }));
    return true;
  }
  if (effect.type === 'pump_food_result') {
    // Krok po resolve_food_choice (dziś żadna karta katalogu go nie tworzy —
    // rozstrzygnięcie stosuje pump inline w `game-state.js`; typ zostaje, bo
    // ma etykietę w `render.js` i przypadek w strażniku znikniętego celu,
    // `test/trigger-vanished-target.test.js`).
    // O3/U5: liczby nadal z deskryptora — silnik nie zna „5/3” (ADR 0002).
    const targetId = targets[0];
    if (!targetId) return;
    // CR 608.2b: cel zniknął z pola bitwy przed rozstrzygnięciem — brak efektu.
    const foodTarget = state.objects.get(targetId);
    if (!foodTarget || foodTarget.zone !== 'battlefield' || foodTarget.kind !== 'creature') return;
    const pump = effect.sacrificed
      ? { power: effect.powerIfSacrificed ?? 0, toughness: effect.toughnessIfSacrificed ?? 0 }
      : { power: effect.powerIfKept ?? 0, toughness: effect.toughnessIfKept ?? 0 };
    modifyStats(state, targetId, pump);
    return;
  }
  if (effect.type === 'counter_spell') {
    // Negate: „Counter target noncreature spell." Cel — czar na stosie;
    // przeniesiony do grobu bez rozstrzygania. Nielegalny/zniknięty cel
    // (null albo już rozstrzygnięty) = brak efektu (CR 608.2b).
    // Batch 61 (Lost in the Mist): czar może mieć WIELE celów o różnych
    // deskryptorach, więc slot celu wskazuje `targetIndex` (konwencja reszty
    // efektów wielocelowych); domyślnie 0.
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'stack') return;
    // M271 (błąd #15): kontra idzie przez WSPÓLNY `counterStackObject` —
    // własna kopia gubiła `exileInsteadOfGraveyard` (Halo Forager).
    // LKI (CR 603.10): nazwa kontrującego po cardId — obiekt na stosie znika
    // z state.objects po rozstrzygnięciu (audyt diamentowy: „(?)").
    counterStackObject(state, targetId, {
      counteredBy: sourceObject.id, counteredByCardId: sourceObject.cardId,
    });
    return;
  }
  if (effect.type === 'counter_ability') {
    // Kontrzenie ZDOLNOŚCI (efekt `counter_ability`, audyt PR #93): „Counter target
    // activated or triggered ability." Cel wskazano przy
    // rzucie, tu tylko rozstrzygamy: jeśli zdolności już na stosie nie ma
    // (skontrowana wcześniej, zniknęła), nie ma efektu (CR 608.2b). Contra idzie
    // przez WSPÓLNY `counterStackObject` — ta sama droga co ward i Negate, więc
    // „zdolność skontrowana" nie może się różnić od „czar skontrowany" w
    // zdarzeniach ani w sprzątaniu stosu.
    const targetId = targets[0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'stack') return;
    if (!object.activatedEntry && !object.triggerEntry) return;
    counterStackObject(state, targetId, {
      counteredBy: sourceObject.id, counteredByCardId: sourceObject.cardId,
    });
    return;
  }
  if (effect.type === 'counter_spell_unless_pays') {
    // Batch 44 (Frightful Delusion): „Counter target spell unless its
    // controller pays {1}. That player discards a card." — decyzja należy do
    // KONTROLERA celowanego czaru (blokująca, resolve_counter_pay_choice).
    // discardCount jest jawnym riderem — inne kontry nie odrzucają karty.
    // Bez zasobów/źródeł czar skontrowany od razu, potem opcjonalny rider.
    const targetId = targets[0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'stack') return; // cel zniknął (CR 608.2b)
    const payerId = object.controllerId;
    const amount = effect.amount ?? 1;
    // CR 608.2g: nie pomijaj okna aktywacji ręcznego źródła many tylko
    // dlatego, że nie jest auto-tapowane (np. sacrificeSelf).
    const canPay = producibleMana(state, payerId, null, {}, []) >= amount
      || hasPotentialManaAbility(state, payerId);
    const discardCount = effect.discardCount ?? 0;
    if (!canPay) {
      // M271 (błąd #15): jak wyżej — wspólny helper, nie kopia.
      counterStackObject(state, targetId, {
        counteredBy: sourceObject.id, counteredByCardId: sourceObject.cardId,
      });
      if (discardCount === 0) return; // dalsze instrukcje czaru, bez odziedziczonego discard
      const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === payerId);
      if (handIds.length === 0) return; // bez ręki — nic więcej
      // Znalezisko A: wymuszony discard całości bez decyzji (czar kontynuuje).
      if (shouldAutoDiscard({ count: discardCount, candidateIds: handIds })) {
        discardCardsForced(state, {
          playerId: payerId, cardIds: [...handIds], purpose: 'effect',
          sourceCardId: sourceObject.cardId ?? null, restorePriorityTo: state.turn.priorityPlayerId,
        });
        return;
      }
      state.pendingDiscardChoice = {
        playerId: payerId, count: discardCount, handIds, purpose: 'effect',
        sourceCardId: sourceObject.cardId ?? null,
        restorePriorityTo: state.turn.priorityPlayerId,
      };
      state.turn.priorityPlayerId = payerId;
      state.events.push(event('discard_choice_required', {
        playerId: payerId, count: discardCount, cardIds: [...handIds], purpose: 'effect',
        sourceCardId: sourceObject.cardId ?? null,
      }));
      return true; // discard dokończy rozstrzyganie czaru-źródła
    }
    state.pendingCounterPay = {
      playerId: payerId, targetId, amount, discardCount,
      sourceId: sourceObject.id, sourceCardId: sourceObject.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = payerId;
    state.events.push(event('counter_pay_required', {
      playerId: payerId, targetId, cardId: object.cardId, amount,
      sourceCardId: sourceObject.cardId ?? null,
    }));
    return true; // decyzja blokuje dalsze efekty czaru
  }
  if (effect.type === 'player_sacrifices_creature') {
    // Dwa warianty tej samej treści („a creature of their choice" — wybór
    // należy do POŚWIĘCAJĄCEGO, blokująca decyzja resolve_sacrifice_choice):
    //  - CELOWANY (Grave Exchange: „TARGET player sacrifices…") — gracz
    //    z listy celów czaru;
    //  - BEZCELOWY (M266/B, Liliana's Triumph: „EACH OPPONENT sacrifices…")
    //    — Oracle nie mówi „target", więc czar nie ma celu (CR 115.1);
    //    zakres liczymy z kontrolera źródła, jak w `discard_each_opponent`.
    // Gracz bez stworów nie poświęca niczego.
    const targetId = effect.scope === 'each_opponent'
      ? (state.players.find((player) => player.id !== sourceObject.controllerId)?.id ?? null)
      : targets[effect.targetIndex ?? 0];
    if (targetId == null) return;
    if (!state.players.some((player) => player.id === targetId)) throw new Error('Nieprawidłowy cel: gracz');
    const candidates = state.zones.battlefield.filter((objectId) => {
      const object = state.objects.get(objectId);
      return object?.kind === 'creature' && object.zone === 'battlefield' && object.controllerId === targetId;
    });
    if (candidates.length === 0) return;
    state.pendingSacrifice = {
      playerId: targetId,
      candidateIds: [...candidates],
      candidateTypes: ['Creature'],
      // Kontrakt zdarzenia (audyt M273): `sacrifice_choice_required` niesie
      // źródło decyzji — log stołu musi umieć je nazwać, a trigger/bot
      // odróżnić, CO wymusiło poświęcenie (Batch 71: champion dokłada trzeci
      // emiter, więc brak pól przestał być „mniejszością").
      sourceId: sourceObject?.id ?? null,
      cardId: sourceObject?.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = targetId;
    state.events.push(event('sacrifice_choice_required', {
      playerId: targetId, candidates: [...candidates],
      sourceId: sourceObject?.id ?? null, cardId: sourceObject?.cardId ?? null,
    }));
    // Blokująca decyzja — rozstrzyganie czaru czeka (state.pendingSpell).
    return true;
  }
  if (effect.type === 'return_creature_you_control_to_owners_hand') {
    // Batch 77/E4 (Time Wipe: „Return a creature you control to its owner's
    // hand, then destroy all creatures."). Bez celu — wybór przy
    // rozstrzyganiu (ruling 2019-05-03: „You chose which creature to return
    // to its owner's hand while Time Wipe is resolving. No player may take
    // any actions between the time you choose the creature to return and the
    // time other creatures are destroyed."). Decyzja to wspólny
    // `pendingSacrifice` z `moveTo: 'hand'` (kandydaci = stwory kontrolera
    // źródła, walidacja i widok bez zmian — L41); czar czeka (pendingSpell)
    // i kontynuuje `destroy_all` w TEJ SAMEJ komendzie co wybór — żadnego
    // okna priorytetu pomiędzy (CR 608.2c: instrukcje po kolei).
    // Ruling 2019-05-03: „If you control no creatures, you simply destroy all
    // creatures." Jeden kandydat = brak wyboru (Znalezisko A) — bez decyzji.
    const controllerId = sourceObject.controllerId;
    const candidates = state.zones.battlefield.filter((objectId) => {
      const object = state.objects.get(objectId);
      return object?.kind === 'creature' && object.zone === 'battlefield' && object.controllerId === controllerId;
    });
    if (candidates.length === 0) return;
    if (candidates.length === 1) {
      applyEffect(state, { type: 'bounce_permanent' }, sourceObject, [candidates[0]], context);
      return;
    }
    state.pendingSacrifice = {
      playerId: controllerId,
      candidateIds: [...candidates],
      candidateTypes: ['Creature'],
      sourceId: sourceObject?.id ?? null,
      cardId: sourceObject?.cardId ?? null,
      moveTo: 'hand',
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('sacrifice_choice_required', {
      playerId: controllerId, candidates: [...candidates],
      sourceId: sourceObject?.id ?? null, cardId: sourceObject?.cardId ?? null,
      moveTo: 'hand',
    }));
    return true;
  }
  if (effect.type === 'graveyard_creatures_to_library_top_choice') {
    // Forever Young: „Put any number of target creature cards from your
    // graveyard on top of your library." Sekwencyjna, blokująca decyzja
    // kontrolera źródła (resolve_graveyard_top_choice — po jednej karcie na
    // krok albo zakończenie; ostatni wybór ląduje najwyżej). Gracz bez
    // kart-stworów w grobie nie podejmuje decyzji — „any number" to także
    // zero — czar rozstrzyga się dalej bez wstrzymania.
    const ownerId = sourceObject.controllerId;
    const candidates = state.zones.graveyard.filter((objectId) => {
      const object = state.objects.get(objectId);
      return isCardObject(object) && object.controllerId === ownerId && object.kind === 'creature';
    });
    if (candidates.length === 0) return;
    state.pendingGraveyardToTop = {
      playerId: ownerId,
      sourceCardId: sourceObject?.cardId ?? null,
      candidateIds: [...candidates],
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = ownerId;
    state.events.push(event('graveyard_top_choice_required', { playerId: ownerId, candidateIds: [...candidates], sourceCardId: sourceObject?.cardId ?? null }));
    // Blokująca decyzja — rozstrzyganie czaru czeka (state.pendingSpell,
    // pozostałe efekty dokończy resolve_graveyard_top_choice{done:true}).
    return true;
  }
  if (effect.type === 'graveyard_card_to_library_top_choice') {
    // Batch 47 (Sequestered Stash, KLD): „Then you MAY put an artifact card
    // from your graveyard on top of your library." Wariant Forever Young:
    // JEDNA karta (maxCards) i wybor OPCJONALNY, a rodzaj karty niesie
    // deskryptor (`filter.anyTypes`) — silnik nie zna nazw kart (ADR 0002).
    // Decyzja jest blokujaca i nastepuje PO millu, wiec kandydatem moze byc
    // takze artefakt dopiero co zmielony (CR 608.2).
    const ownerId = sourceObject.controllerId;
    const anyTypes = effect.filter?.anyTypes ?? null;
    const candidates = state.zones.graveyard.filter((objectId) => {
      const object = state.objects.get(objectId);
      if (!isCardObject(object) || object.controllerId !== ownerId) return false;
      if (anyTypes) return anyTypes.some((type) => (object.types ?? []).includes(type));
      return true;
    });
    if (candidates.length === 0) return; // „may" bez kandydatow — brak decyzji
    state.pendingGraveyardToTop = {
      playerId: ownerId,
      sourceCardId: sourceObject?.cardId ?? null,
      candidateIds: [...candidates],
      filter: effect.filter ?? null,
      maxCards: 1,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = ownerId;
    state.events.push(event('graveyard_top_choice_required', {
      playerId: ownerId, candidateIds: [...candidates], optional: true, maxCards: 1,
    }));
    return true;
  }
  if (effect.type === 'each_player_exiles_top_face_down') {
    // Batch 47 (Pyxis of Pandemonium, THS): „{T}: Each player exiles the top
    // card of their library face down." Kazdy gracz wygania SWOJ wierzch,
    // karta lezy ZAKRYTA (CR 708 — nikt jej nie zna), a zrodlo pamieta, ktore
    // karty wygnalo (CR 400.7): druga zdolnosc odkrywa wylacznie te wygnane
    // TYM artefaktem, wiec bez powiazania nie dalaby sie wykonac poprawnie.
    const source = state.objects.get(sourceObject.id) ?? sourceObject;
    const exiledIds = [...(source.exiledCardIds ?? [])];
    for (const player of state.players) {
      const topId = state.zones.library.find((id) => state.objects.get(id)?.controllerId === player.id);
      if (topId == null) continue; // pusta biblioteka — ten gracz nic nie wygania
      const exileId = `exile-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, topId, 'exile', exileId, { exiledBy: sourceObject.cardId });
      state.objects.set(exileId, Object.freeze({ ...moved, faceDown: true }));
      exiledIds.push(exileId);
      // Zdarzenie BEZ cardId: karta jest zakryta, wiec jej nazwa nie jest
      // informacja publiczna (mgla wojny — nawet wlasciciel jej nie oglada).
      state.events.push(event('object_exiled', {
        fromId: topId, objectId: exileId, object: state.objects.get(exileId),
        playerId: player.id, faceDown: true,
      }));
    }
    if (state.objects.has(source.id)) {
      state.objects.set(source.id, Object.freeze({ ...state.objects.get(source.id), exiledCardIds: exiledIds }));
    }
    return;
  }
  if (effect.type === 'turn_up_exiled_and_put_permanents') {
    // Pyxis of Pandemonium: wszystkie powiązane karty odkrywamy PRZED
    // jednoczesnym wejściem permanentów. Riot każdej odkrytej karty-stwora
    // jest wybierany przez jej właściciela (APNAP w wieloosobowej grze;
    // format stołu 1v1), zanim JAKIKOLWIEK obiekt wejdzie. Bez okna passów.
    const linked = [...(state.objects.get(sourceObject.id)?.exiledCardIds ?? sourceObject.exiledCardIds ?? [])];
    if (linked.length === 0) return;
    const batch = linked.filter((id) => state.objects.get(id)?.zone === 'exile');
    for (const exileId of batch) {
      const card = state.objects.get(exileId);
      if (!card.faceDown) continue; // po wznowieniu nie ujawniamy ponownie
      state.objects.set(exileId, Object.freeze({ ...card, faceDown: false }));
      state.events.push(event('card_revealed', {
        playerId: card.ownerId ?? card.controllerId, objectId: exileId, cardId: card.cardId ?? null,
      }));
    }
    const isPermanent = (card) => (card?.types ?? []).length > 0
      && !(card.types ?? []).some((type) => ['Instant', 'Sorcery'].includes(type));
    const riotIds = batch.filter((id) => isPermanent(state.objects.get(id))
      && riotCountOf(state.objects.get(id)) > 0);
    if (riotIds.length && !context.riotBatchChoices) {
      const first = state.objects.get(riotIds[0]);
      queueRiotEntry(state, first, {
        entryKind: 'pyxis_batch', fromZone: 'exile',
        playerId: first.ownerId ?? first.controllerId,
        riotIds, selectedModes: [], effect, sourceObject, targets: [...(targets ?? [])], context,
      });
      return true;
    }
    const modesById = new Map((context.riotBatchChoices ?? []).map((item) => [item.sourceId, item.choices]));
    for (const exileId of batch) {
      const card = state.objects.get(exileId);
      if (!isPermanent(card)) continue;
      const ownerId = card.ownerId ?? card.controllerId;
      const battlefieldId = `permanent-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, exileId, 'battlefield', battlefieldId);
      state.objects.set(battlefieldId, Object.freeze({
        ...moved, controllerId: ownerId, faceDown: false,
        summoningSickness: (moved.types ?? []).includes('Creature'),
      }));
      applyRiotOnEntry(state, battlefieldId, modesById.get(exileId) ?? null, exileId);
      applyEnterCounters(state, battlefieldId);
      state.events.push(event('permanent_entered_battlefield', {
        objectId: battlefieldId, object: state.objects.get(battlefieldId),
        cardId: moved.cardId ?? null, controllerId: ownerId, fromExile: true,
      }));
    }
    return;
  }
  if (effect.type === 'turn_up_imprinted_card') {
    // Batch60/9 (Clone Shell, SOM): „When this creature dies, turn the exiled
    // card face up. If it's a creature card, put it onto the battlefield under
    // your control.” Źródło już nie żyje — listę wygnanych czytamy z LKI
    // (wzorzec Pyxis: obiekt na polu bitwy → LKI po śmierci).
    const linked = [...(state.objects.get(sourceObject.id)?.exiledCardIds ?? sourceObject.exiledCardIds ?? [])];
    // CR 400.7: wiązanie żyje, dopóki karta jest w wygnaniu — pierwsza taka.
    const exileId = linked.find((id) => state.objects.get(id)?.zone === 'exile');
    if (!exileId) return;
    const card = state.objects.get(exileId);
    // Odkrycie ZAWSZE (ruling WotC 2020-08-07), tylko RAZ nawet jeśli
    // rozstrzygnięcie zostanie zawieszone przed wejściem przez wybór riot.
    const controllerId = sourceObject.controllerId;
    if (card.faceDown) {
      state.objects.set(exileId, Object.freeze({ ...card, faceDown: false }));
      state.events.push(event('card_revealed', {
        playerId: controllerId, objectId: exileId, cardId: card.cardId ?? null,
      }));
    }
    const revealed = state.objects.get(exileId);
    if (!(revealed.types ?? []).includes('Creature')) return;
    // Stwór wchodzi pod kontrolę KONTROLERA triggera (= kontroler Shella
    // w chwili śmierci z LKI, CR 603.10a — ruling WotC 2020-08-07 o przejęciu).
    const riot = riotForEffectEntry(state, revealed, effect, sourceObject, targets, context, controllerId);
    if (riot.pending) return true;
    const battlefieldId = `permanent-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, exileId, 'battlefield', battlefieldId);
    state.objects.set(battlefieldId, Object.freeze({
      ...moved, controllerId, faceDown: false, summoningSickness: true,
    }));
    applyRiotOnEntry(state, battlefieldId, riot.choices, exileId);
    // M274 (jak Pyxis): wejście z wygnania nadaje liczniki wejścia.
    applyEnterCounters(state, battlefieldId);
    state.events.push(event('permanent_entered_battlefield', {
      objectId: battlefieldId, object: state.objects.get(battlefieldId),
      cardId: moved.cardId ?? null, controllerId, fromExile: true,
    }));
    return;
  }
  if (effect.type === 'epic_experiment') {
    // Epic Experiment (OTC): „Exile the top X cards of your library. You may
    // cast instant and sorcery spells with mana value X or less from among
    // them without paying their mana costs. Then put all cards exiled this way
    // that weren't cast into your graveyard." X = spellX (z obiektu stosu).
    const X = sourceObject?.spellX ?? 0;
    const controllerId = sourceObject.controllerId;
    const ownLibrary = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === controllerId);
    const topIds = ownLibrary.slice(0, X);
    const exileIds = [];
    for (const id of topIds) {
      const exileId = `exile-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, id, 'exile', exileId, { exiledBy: sourceObject.cardId });
      exileIds.push(exileId);
      state.events.push(event('card_revealed', { playerId: controllerId, objectId: exileId, cardId: moved?.cardId ?? null }));
    }
    if (exileIds.length === 0) return; // pusta biblioteka
    // Blokująca, wielokrotna decyzja: gracz może rzucać instants/sorceries
    // MV <= X z wygnanych (bez kosztu) aż do zakończenia (done); reszta do grobu.
    state.pendingEpicExperiment = {
      playerId: controllerId,
      sourceCardId: sourceObject?.cardId ?? null,
      exileIds,
      maxMV: X,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('epic_experiment_started', {
      playerId: controllerId, count: exileIds.length,
      cardIds: exileIds.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
      sourceCardId: sourceObject?.cardId ?? null,
    }));
    return true;
  }
  if (effect.type === 'discover') {
    // Discover X (Geological Appraiser, CR 701.57): odsłoń karty z wierzchu
    // biblioteki, aż odsłonisz nie-land z mana value ≤ X. Możesz rzucić ją
    // bez kosztu many albo wziąć do ręki. Reszta trafia na spód w losowej
    // kolejności. Blokująca decyzja jak scry/surveil.
    const x = effect.amount ?? 3;
    const ownerId = sourceObject.controllerId;
    const ownLibrary = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === ownerId);
    let foundId = null;
    const exiled = [];
    for (const id of ownLibrary) {
      const card = state.objects.get(id);
      if (!card) continue;
      exiled.push(id);
      const isLand = (card.types ?? []).includes('Land') || card.kind === 'land';
      const mv = card.manaCost ?? 0;
      if (!isLand && mv <= x) {
        foundId = id;
        break;
      }
    }
    // I (zgłoszenie właściciela 2026-09-20): brak trafienia musi być widoczne
    // w logu i w „Rozgrywce" — odsłonięte karty wracają na spód biblioteki
    // w LOSOWEJ kolejności (CR 701.57a — discover), a bez tej informacji wpis kończył się
    // na „trigger się rozstrzyga" i gracz nie wiedział, co się stało z jego
    // biblioteką. Nazwy odsłoniętych kart są już jawne (`card_revealed`),
    // więc zdarzenie może nieść ich cardId.
    const revealedCardIds = exiled.map((id) => state.objects.get(id)?.cardId ?? null).filter(Boolean);
    // Przenieś odsłonięte karty do exile.
    const exileIds = [];
    for (const id of exiled) {
      const exileId = `exile-${state.objectSequence++}`;
      moveObjectDirectly(state, id, 'exile', exileId, { exiledBy: sourceObject.cardId });
      exileIds.push(exileId);
      state.events.push(event('card_revealed', { playerId: ownerId, objectId: exileId, cardId: state.objects.get(exileId)?.cardId }));
    }
    if (!foundId) {
      // Nie znaleziono karty — karty wracają na spód biblioteki.
      shuffleAndPlaceOnBottom(state, ownerId, exileIds);
      state.events.push(event('discover_resolved', {
        playerId: ownerId, amount: x, found: false,
        revealedCardIds,
        // Ile kart wróciło na spód i czy w ogóle coś zostało w bibliotece
        // („biblioteka się wyczerpała" vs „brak karty z MV ≤ X") — oba fakty
        // muszą trafić do opisu zdarzenia (warstwa tekstu w session.js).
        bottomCount: exileIds.length,
        libraryExhausted: exileIds.length >= ownLibrary.length,
      }));
      return;
    }
    // Blokująca decyzja: rzuć bez kosztu albo weź do ręki.
    const foundExileId = exileIds[exiled.indexOf(foundId)];
    const restExileIds = exileIds.filter((eid) => eid !== foundExileId);
    state.pendingDiscover = {
      playerId: ownerId,
      foundExileId,
      foundCardId: state.objects.get(foundExileId)?.cardId,
      restExileIds,
      restorePriorityTo: state.turn.priorityPlayerId,
      amount: x,
    };
    state.turn.priorityPlayerId = ownerId;
    state.events.push(event('discover_started', { playerId: ownerId, amount: x, foundCardId: state.objects.get(foundExileId)?.cardId }));
    return true;
  }
  if (effect.type === 'explore') {
    /**
     * Kto eksploruje (CR 701.44a — „that permanent's controller reveals the top
     * card of their library … Otherwise, that player puts a +1/+1 counter on the
     * exploring permanent"): cel zdolności, gdy explore celuje (Guidestone
     * Compass), a w przeciwnym razie ŹRÓDŁO zdolności („it explores" — River
     * Herald Guide, audyt PR #185 F-19: licznik brał się wyłącznie z `targets[0]`,
     * więc ETB bez celu nie dawał licznika wcale). Jedno źródło dla obu gałęzi
     * explore — pustej biblioteki i nie-lądu (L41).
     */
    const explorerOfExplore = (effectTargets, source) => effectTargets?.[0] ?? source?.id ?? null;
    // Explore (Lodestone Needle back — Guidestone Compass, CR 701.44a):
    // odsłoń wierzchnią kartę biblioteki. Jeśli to land — do ręki. Wpp
    // połóż licznik +1/+1 na docelowym stworze, potem odłóż kartę na wierzch
    // albo do grobu. Blokująca decyzja (jak scry).
    const ownerId = sourceObject.controllerId;
    const topId = state.zones.library.find((id) => state.objects.get(id)?.controllerId === ownerId);
    if (!topId) {
      // Pusta biblioteka: nic nie odsłonięto, więc „If a land card is
      // revealed this way” jest fałszywe i działa gałąź „Otherwise, that
      // player puts a +1/+1 counter on the exploring permanent” (CR 701.44a);
      // permanent i tak „explores” (CR 701.44b — nawet gdy część kroków była
      // niemożliwa). Wcześniej zwracaliśmy bez licznika, choć log pisał
      // „+1/+1 na stworze” — uproszczenie niezgodne z CR (audyt PR #134, §7).
      const explorerId = explorerOfExplore(targets, sourceObject);
      if (state.objects.get(explorerId)?.zone === 'battlefield') {
        addCounter(state, explorerId, '+1/+1', 1);
      }
      state.events.push(event('explore_resolved', { playerId: ownerId, found: false, objectId: explorerId }));
      return;
    }
    const topCard = state.objects.get(topId);
    const isLand = (topCard.types ?? []).includes('Land') || topCard.kind === 'land';
    state.events.push(event('card_revealed', { playerId: ownerId, objectId: topId, cardId: topCard.cardId, explore: true }));
    if (isLand) {
      // Land do ręki.
      const handId = `hand-${state.objectSequence++}`;
      moveObjectDirectly(state, topId, 'hand', handId);
      state.events.push(event('explore_resolved', { playerId: ownerId, foundCardId: topCard.cardId, isLand: true }));
      return;
    }
    // Nie-land: +1/+1 na EKSPLORUJĄCYM permanentie (CR 701.44a) — cel zdolności
    // (Guidestone Compass: „Target creature you control explores") albo źródło,
    // gdy zdolność nie celuje (River Herald Guide: „it explores", F-19).
    const explorerId = explorerOfExplore(targets, sourceObject);
    if (state.objects.get(explorerId)?.zone === 'battlefield') {
      addCounter(state, explorerId, '+1/+1', 1);
    }
    // Blokująca decyzja: wierzch albo grób.
    state.pendingExplore = {
      playerId: ownerId,
      objectId: topId,
      cardId: topCard.cardId,
      // Zgłoszenie H (właściciel, 2026-09-20): decyzja „co z odsłoniętą kartą?"
      // musi nazwać ŹRÓDŁO eksploracji (karta na polu bitwy — informacja
      // publiczna), tak jak pozostałe decyzje resolve_* nazywają źródło
      // (M162/C, M163/A, M240/K). UI czyta to z widoku decydenta.
      sourceCardId: sourceObject.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = ownerId;
    state.events.push(event('explore_choice_required', { playerId: ownerId, cardId: topCard.cardId }));
    return true;
  }
  if (effect.type === 'put_multicolored_creature_from_hand') {
    // Dragon Arch: „You may put a multicolored creature card from your hand onto
    // the battlefield." Blokująca decyzja: gracz wybiera wielokolorowego stwora
    // z ręki do położenia (albo żadnego — „you may"). Brak kandydata = nic.
    const controllerId = sourceObject.controllerId;
    const candidates = state.zones.hand.filter((id) => {
      const card = state.objects.get(id);
      return card?.controllerId === controllerId && card.zone === 'hand' && card.kind === 'creature'
        && (card.colors ?? []).length >= 2;
    });
    if (candidates.length === 0) {
      state.events.push(event('hand_creature_choice_resolved', { playerId: controllerId, putCreature: false, auto: true }));
      return;
    }
    state.pendingHandCreature = {
      playerId: controllerId,
      sourceCardId: sourceObject?.cardId ?? null,
      candidateIds: [...candidates],
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('hand_creature_choice_required', { playerId: controllerId, candidates: [...candidates], sourceCardId: sourceObject?.cardId ?? null }));
    return true;
  }
  if (effect.type === 'craft_transform') {
    // Craft (Lodestone Needle): exile this artifact + exile another artifact
    // you control or artifact card from your graveyard → return transformed.
    // Blokująca decyzja: wybór artefaktu do wygnania (jak resolve_sacrifice_choice).
    const target = sourceObject.transformTo;
    // M155 (audyt żywym testerem / benchmark B0): token-kopia artefaktu
    // z craft (np. przez enterAsCopy) mogła nieść zdolność craft, ale NIE
    // drugą stronę (transformTo). Zamiast crasha „Ta karta nie ma drugiej
    // strony (craft)" — no-op (CR 608.2b: craft bez drugiej strony nic nie
    // robi; oferta legalActivatedAbilities też nie oferuje craft bez
    // transformTo).
    if (!target) return;
    // Find valid exile targets: artifacts you control on battlefield (not self)
    // + artifact cards in your graveyard.
    const controllerId = sourceObject.controllerId;
    const candidates = [];
    for (const id of state.zones.battlefield) {
      const obj = state.objects.get(id);
      if (obj && obj.id !== sourceObject.id && obj.controllerId === controllerId
        && (obj.kind === 'artifact' || (obj.types ?? []).includes('Artifact'))) {
        candidates.push(id);
      }
    }
    for (const id of state.zones.graveyard) {
      const obj = state.objects.get(id);
      // M125/B: Craft mówi „an artifact card from YOUR graveyard". Grób jest
      // strefą WŁAŚCICIELA (CR 400.7), więc przynależność liczymy po
      // `ownerId`, nie po `controllerId`. W praktyce silnik przywraca
      // kontrolę właścicielowi przy wejściu do grobu, więc obie wartości są
      // dziś zgodne — ale opieranie reguły strefy ukrytej na kontrolerze to
      // pułapka czekająca na pierwszy efekt kradzieży kontroli.
      const owner = obj?.ownerId ?? obj?.controllerId;
      if (obj && owner === controllerId
        && (obj.kind === 'artifact' || (obj.types ?? []).includes('Artifact'))) {
        candidates.push(id);
      }
    }
    if (candidates.length === 0) return; // CR 608.2b: „If you do" bez artefaktu do wygnania = no-op
    // Audyt PR #129 / zgłoszenie właściciela (2026-09-19): przy DOKŁADNIE
    // JEDNYM kandydacie wygnanie jest automatyczne — wybór bez alternatywy
    // nie jest decyzją (nie ma czego klikać: „poświęć ten jedyny inny
    // artefakt”). Wspólna ścieżka z resolve_craft_exile (L41/L48).
    const outcome = resolveCraftExileOutcome(state, { sourceId: sourceObject.id, candidates, transformTo: target });
    if (!outcome) return;
    if (outcome.pending) {
      // Więcej niż jeden kandydat = realny wybór gracza (blokująca decyzja).
      state.pendingCraftExile = {
        playerId: controllerId,
        sourceId: sourceObject.id,
        candidateIds: candidates,
        transformTo: target,
        restorePriorityTo: state.turn.priorityPlayerId,
      };
      state.turn.priorityPlayerId = controllerId;
      state.events.push(event('craft_exile_required', { playerId: controllerId, sourceId: sourceObject.id, candidates: [...candidates] }));
    }
    return true;
  }
  if (effect.type === 'bounce_permanent') {
    // „Return target permanent to its owner's hand" (Jill, Shiva's Dominant,
    // Lunar Rejection). CR 108.3/400.7: obiekt wraca na rękę WŁAŚCICIELA
    // (ownerId — śledzone od Trostani), nie dotychczasowego kontrolera;
    // karta w ręce właściciela jest przez niego kontrolowana. Poprzednio
    // stwór przejęty przez Puppeteer Clique wracał na rękę złodzieja.
    // Batch 61 (Lost in the Mist): slot celu z `targetIndex` (domyślnie 0) —
    // odbicie może być drugim efektem czaru o dwóch różnych celach.
    const targetId = targets[effect.targetIndex ?? 0];
    if (targetId == null) return; // „up to one" bez celu — brak efektu
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return; // cel zniknął (CR 608.2b)
    // „instead” zmienia strefę docelową PRZED ruchem, nigdy hand → library.
    // Kolory efektywne w chwili resolution (zakryty obiekt jest bezbarwny).
    if (effect.libraryTopIfColors?.some(color => effectiveColors(object).includes(color))) {
      return applyEffect(state, { ...effect, type: 'bounce_to_library_top' }, sourceObject, targets, context);
    }
    const ownerId = object.ownerId ?? object.controllerId;
    const handId = `hand-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'hand', handId);
    const inOwnersHand = Object.freeze({ ...moved, controllerId: ownerId });
    state.objects.set(handId, inOwnersHand);
    state.events.push(event('object_moved', {
      fromId: targetId, object: inOwnersHand, fromZone: 'battlefield', toZone: 'hand',
      bounced: true, toOwner: true,
    }));
    return;
  }
  if (effect.type === 'owner_library_top_or_bottom') {
    // M177/D (Vanish from Sight): „Target nonland permanent's owner puts it
    // on their choice of the top or bottom of their library” — decyzja
    // należy do WŁAŚCICIELA celu (nie rzucającego): blokująca
    // resolve_library_placement; sam ruch wykonuje komenda. Czar wisi
    // (pendingSpell) — surveil 1 rzucającego dopiero po decyzji.
    const targetId = targets[0];
    if (targetId == null) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return; // cel zniknął (CR 608.2b)
    const ownerId = object.ownerId ?? object.controllerId;
    state.pendingLibraryPlacement = {
      playerId: ownerId, targetId, sourceCardId: sourceObject.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = ownerId;
    state.events.push(event('library_placement_required', {
      playerId: ownerId, targetId, cardId: object.cardId, sourceCardId: sourceObject.cardId ?? null,
    }));
    return true; // decyzja blokuje dalsze efekty czaru
  }
  if (effect.type === 'bounce_to_library_top') {
    // Banishment Decree: „Put target artifact, creature, or enchantment on top
    // of its owner's library." CR 108.3/400.7: na wierzch biblioteki
    // WŁAŚCICIELA (ownerId), nie kontrolera — wzorzec bounce_permanent.
    const targetId = targets[0];
    if (targetId == null) return; // „up to one" bez celu — brak efektu
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return; // cel zniknął (CR 608.2b)
    const ownerId = object.ownerId ?? object.controllerId;
    const libId = `library-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'library', libId);
    const inOwnersLibrary = Object.freeze({ ...moved, controllerId: ownerId });
    state.objects.set(libId, inOwnersLibrary);
    // Wierzch biblioteki = pierwszy element w strefie (top of library).
    state.zones.library = [libId, ...state.zones.library.filter((id) => id !== libId)];
    state.events.push(event('object_moved', {
      fromId: targetId, object: inOwnersLibrary, fromZone: 'battlefield', toZone: 'library',
      toTop: true, bounced: true, toOwner: true,
    }));
    return;
  }
  if (effect.type === 'bounce_to_library_bottom') {
    // Batch 43 (Forced Landing): „Put target creature with flying on the
    // bottom of its owner's library." — lustro bounce_to_library_top, ale na
    // SPÓD (ostatni element strefy). Token poza polem bitwy przestaje istnieć
    // (CR 111.7) — kasujemy go OD RAZU zamiast wkładać do biblioteki (wzorzec
    // resolve_library_placement z M177: SBA sprzątałoby go dopiero po fakcie,
    // a w bibliotece zdążyłby zaburzyć pending scry/surveil).
    const targetId = targets[0];
    if (targetId == null) return; // „up to one" bez celu — brak efektu
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield') return; // cel zniknął (CR 608.2b)
    if (object.isToken) {
      // M191: przed skasowaniem tokena ODEPNIJ od niego aury/equipment —
      // inaczej zostaje „wisząca" aura wskazująca nieistniejący obiekt
      // (inwariant wywraca partię). Ta sama reguła co w SBA (CR 111.7).
      detachAttachmentsFromHost(state, targetId);
      // M273 (błąd #25): token znika z gry z POMINIĘCIEM choke pointu stref,
      // więc trzeba jawnie przejść tę samą listę „kto o nim jeszcze pyta"
      // (L43). `state.combat` trzymał wiszące id skasowanego tokena:
      // atakujący/bloker, którego nie ma w `state.objects`. Ten sam rodzaj
      // niespójności wywrócił partię w M271 (błąd #16).
      if (state.combat) removeFromCombat(state, targetId);
      state.objects.delete(targetId);
      state.zones.battlefield = state.zones.battlefield.filter((id) => id !== targetId);
      state.events.push(event('token_ceased_to_exist', {
        objectId: targetId, cardId: object.cardId, name: object.name,
        controllerId: object.controllerId, zone: 'library',
      }));
      return;
    }
    const ownerId = object.ownerId ?? object.controllerId;
    const libId = `library-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, targetId, 'library', libId);
    const inOwnersLibrary = Object.freeze({ ...moved, controllerId: ownerId });
    state.objects.set(libId, inOwnersLibrary);
    // Spód biblioteki = OSTATNI element w strefie (top = pierwszy).
    state.zones.library = [...state.zones.library.filter((id) => id !== libId), libId];
    state.events.push(event('object_moved', {
      fromId: targetId, object: inOwnersLibrary, fromZone: 'battlefield', toZone: 'library',
      toBottom: true, bounced: true, toOwner: true,
    }));
    return;
  }
  if (effect.type === 'exile_return_transformed') {
    // „Exile this permanent, then return it to the battlefield transformed”
    // (Jill → Shiva; Saga III Shivy: powrót STRONĄ PRZEDNIA — ta sama
    // mechanika: deskryptor transformTo wskazuje zawsze „inną” stronę).
    // Nowy obiekt (CR 400.7): liczniki i modyfikacje nie przechodzą, wchodzi
    // z summoning sickness jak każdy permanent wchodzący na pole bitwy.
    const target = sourceObject.transformTo;
    if (!target) return;
    const object = state.objects.get(sourceObject.id);
    // Źródło zdążyło opuścić pole bitwy (np. rozdział Sagi po zniszczeniu) —
    // efekt nie ma czego przemieniać (CR 608.2b), bez błędu.
    if (!object || object.zone !== 'battlefield') return;
    const exileId = `exile-${state.objectSequence++}`;
    const exiled = moveObjectDirectly(state, object.id, 'exile', exileId, { exiledBy: sourceObject.cardId });
    state.events.push(event('object_moved', {
      fromId: object.id, object: exiled, fromZone: 'battlefield', toZone: 'exile', transformReturn: true,
    }));
    const bfId = `permanent-${state.objectSequence++}`;
    // Strona, z której pochodzimy, trafia do transformTo nowego obiektu
    // (obiekt może flickerować w obie strony wielokrotnie).
    const frontFace = {
      cardId: object.cardId,
      cardName: object.cardName,
      name: object.name ?? null,
      power: object.power,
      toughness: object.toughness,
      abilities: object.abilities,
      keywords: object.keywords ?? [],
      subtypes: object.subtypes ?? [],
      types: object.types ?? [],
      manaCost: object.manaCost ?? 0,
      ...(object.saga ? { saga: object.saga } : {}),
    };
    const transformed = Object.freeze({
      ...exiled,
      id: bfId, zone: 'battlefield', summoningSickness: true,
      // M270 (CR 400.7): permanent WRACA na pole bitwy jako nowy obiekt, więc
      // „wszedł na pole bitwy" W TEJ turze. Baza `exiled` pochodzi ze strefy
      // wygnania, gdzie moveObjectDirectly ustawiło `enteredOnTurn: null`,
      // a ręczne złożenie obiektu (ta ścieżka omija choke point) przenosiło
      // tę wartość na pole bitwy. Skutkiem warunek „as long as it entered
      // this turn" (Crew Captain — indestructible) i `onlyIfTargetEnteredThisTurn`
      // czytały turę SPRZED wygnania: permanent, który wrócił właśnie teraz,
      // nie był uznawany za świeżo przybyły.
      enteredOnTurn: state.turn.number,
      // D4b (CR 613.7d): nowy obiekt na polu bitwy = nowy znacznik czasu.
      timestamp: nextTimestamp(state),
      // Komplet charakterystyk drugiej strony (CR 712.6) — wspólny helper
      // niesie też `kind`, którego wcześniej brakowało: strona zmieniająca
      // rodzaj permanentu (Incubator → Phyrexian) wracała z pola bitwy jako
      // obiekt o rodzaju strony przedniej.
      ...transformedCharacteristics(target, exiled),
      manaCost: target.manaCost ?? exiled.manaCost ?? 0,
      // Saga drugiej strony (Shiva) wchodzi z pustymi licznikami lore —
      // ETB zdarzenie niżej odpali rozdział I przez generyczny kod Sagi.
      saga: target.saga ?? null,
      transformTo: frontFace,
    });
    state.objects.delete(exileId);
    state.objects.set(bfId, transformed);
    state.zones.exile = state.zones.exile.filter((id) => id !== exileId);
    state.zones.battlefield.push(bfId);
    // M273 (błąd #24): powrót transformowanej karty to WEJŚCIE na pole bitwy
    // (CR 122.6) — liczniki wejścia obowiązują także tutaj. Ta ścieżka omija
    // choke point stref (mutuje `state.zones` wprost), więc helper trzeba
    // zawołać jawnie.
    applyEnterCounters(state, bfId);
    state.events.push(event('object_moved', {
      fromId: exileId, object: transformed, fromZone: 'exile', toZone: 'battlefield', transformReturn: true,
    }));
    // controllerId: warstwa stołu kwalifikuje transform do panelu
    // „Rozgrywka" po kontrolerze (isHumanHeadline, M257/K4).
    const transformedEvent = event('object_transformed', { objectId: bfId, fromCardId: object.cardId, cardId: target.cardId, controllerId: transformed.controllerId });
    state.events.push(transformedEvent);
    return;
  }
  if (effect.type === 'prevent_damage_this_turn') {
    // „Prevent all damage that would be dealt to artifact creatures this
    // turn” (Ethersworn Shieldmage, CR 614 w minimalnym wymiarze): filtr
    // celu jest generyczny ({ typesInclude, isCreature }); obowiązuje do
    // cleanup (game-state zeruje state.preventDamageThisTurn). Dotyczy
    // stworów OBU graczy spełniających filtr — jak w tekście karty.
    const filter = Object.freeze({
      typesInclude: Object.freeze([...(effect.typesInclude ?? [])]),
      isCreature: Boolean(effect.isCreature),
      // F15 (audyt PR #131): zakres prewencji po polsku, gdy deskryptor go
      // nazywa — bez tego log gracza mówił „chronionym obiektom", nie mówiąc
      // CZEGO (miękki narracyjnie, ale mylący przy stole); brak opisu
      // zostawia dotychczasowy fallback sesji.
      ...(effect.description ? { description: effect.description } : {}),
    });
    state.preventDamageThisTurn = [...(state.preventDamageThisTurn ?? []), filter];
    state.events.push(event('damage_prevention_started', {
      sourceId: sourceObject.id, cardId: sourceObject.cardId, filter,
      filterDescription: effect.description ?? null,
    }));
    return;
  }
  if (effect.type === 'prevent_combat_damage_to_target_this_turn') {
    // Batch 69 (Fleeting Flight): „Prevent all combat damage that would be dealt
    // to it this turn\" — filtr celowy na obiekcie (targets[0]), tylko obrażenia
    // bojowe. Filtr czyści cleanup (state.preventDamageThisTurn).
    const targetId = targets[0];
    if (targetId == null) return;
    const filter = Object.freeze({ objectId: targetId, combatOnly: true });
    state.preventDamageThisTurn = [...(state.preventDamageThisTurn ?? []), filter];
    state.events.push(event('damage_prevention_started', {
      sourceId: sourceObject.id, cardId: sourceObject.cardId, filter,
      filterDescription: 'combat damage to target creature',
    }));
    return;
  }
  if (effect.type === 'prevent_next_damage') {
    // Tarcza prewencji „Prevent the next N damage that would be dealt to any
    // target this turn" (Withstand, CR 615 w minimalnym wymiarze): cel to
    // gracz albo obiekt (targets[0]); każda kolejna próba zadania obrażeń
    // celowi zużywa tarczę (preventDamageTo), a czyści ją cleanup.
    const targetId = targets[0];
    if (!targetId) return;
    if (!Number.isInteger(effect.amount) || effect.amount < 1) throw new RangeError('Tarcza prewencji wymaga dodatniej liczby obrażeń');
    const shield = {
      targetId, remaining: effect.amount,
      sourceCardId: sourceObject.cardId ?? null,
    };
    state.damageShields = [...(state.damageShields ?? []), shield];
    state.events.push(event('damage_shield_created', {
      sourceId: sourceObject.id, cardId: sourceObject.cardId,
      target: targetId, remaining: effect.amount,
    }));
    return;
  }
  if (effect.type === 'animate_linked') {
    // Animacja z linkiem do źródła (Skilled Animator: „target artifact you
    // control becomes an artifact creature with base power and toughness 5/5
    // FOR AS LONG AS this creature remains on the battlefield"). Obiekt jest
    // mutowany jak przy animacji do końca tury, ale wpis ląduje w
    // state.linkedAnimations — przy odejściu źródła z pola bitwy (objects.js)
    // animacja jest COFANA (root cause: trwałość efektu wiąże się ze strefą
    // źródła, nie z końcem tury).
    const targetId = targets[0];
    if (!targetId) return;
    const target = state.objects.get(targetId);
    if (!target || target.zone !== 'battlefield') return;
    const original = target.originalBeforeAnimation || {
      kind: target.kind,
      types: [...(target.types ?? [])],
      subtypes: [...(target.subtypes ?? [])],
      power: target.power,
      toughness: target.toughness,
    };
    const typesAdd = effect.typesAdd ?? ['Artifact', 'Creature'];
    const types = [...new Set([...(target.types ?? []), ...typesAdd])];
    const subtypes = [...new Set([...(target.subtypes ?? []), ...(effect.subtypesAdd ?? [])])];
    // O-6 (CR 712.15): warstwa animacji w zapisie cofnięcia — transform
    // w miejscu nakłada ją na drugą stronę (`transformInPlaceFields`).
    const layer = mergedAnimationLayer(target, {
      power: effect.power ?? 0, toughness: effect.toughness ?? 0,
      typesAdd, subtypesAdd: effect.subtypesAdd ?? [], retainTypes: true,
      // D4b (CR 613.7b): znacznik efektu — porządek w warstwie 7b.
      ts: nextTimestamp(state),
      // W-10/W-11: efekt trwa, dopóki TO źródło jest na polu bitwy.
      linkedSourceId: sourceObject.id,
    });
    const updated = replaceObject(state, target, {
      kind: types.includes('Creature') ? 'creature' : target.kind,
      types, subtypes,
      power: effect.power ?? 0, toughness: effect.toughness ?? 0,
      originalBeforeAnimation: Object.freeze({ ...original, layer }),
    });
    // W-11 (Etap F/5): DRUGI Skilled Animator na tym samym artefakcie to
    // osobny efekt z własnym źródłem — dawniej jego wpis wypierał pierwszy,
    // więc zejście drugiego cofało animację mimo trwającego pierwszego.
    state.linkedAnimations = [
      ...(state.linkedAnimations ?? []).filter((entry) => !(entry.targetId === targetId && entry.sourceId === sourceObject.id)),
      { sourceId: sourceObject.id, targetId },
    ];
    state.events.push(event('permanent_animated', {
      objectId: targetId, cardId: target.cardId,
      power: effect.power ?? 0, toughness: effect.toughness ?? 0,
      types, subtypes, linkedTo: sourceObject.id,
    }));
    return updated;
  }
  if (effect.type === 'transfer_counters_on_dies') {
    // „When this creature dies, put X +1/+1 counters on target creature you
    // control, where X is the number of +1/+1 counters on this creature"
    // (Servant of the Scale). Licznik z ostatniej znanej informacji (LKI —
    // formerCounters, CR 603.10); cel to targets[0] (trigger requiresTarget).
    const counterName = effect.counter ?? '+1/+1';
    const amount = (sourceObject.formerCounters ?? {})[counterName] ?? 0;
    const targetId = targets[0];
    // CR 608.2b: cel mógł opuścić pole bitwy między wyborem a rozstrzygnięciem
    // (stos triggerów) — brak efektu zamiast crasha addCounter.
    const target = targetId ? state.objects.get(targetId) : null;
    if (amount > 0 && target && target.zone === 'battlefield') addCounter(state, targetId, counterName, amount);
    return;
  }
  if (effect.type === 'put_graveyard_card_onto_battlefield') {
    // „Whenever a Lhurgoyf permanent card is put into your graveyard from
    // anywhere other than the battlefield, put it onto the battlefield"
    // (Disa the Restless): karta ze zdarzenia (context.graveyardCardId) —
    // trigger skanuje wejścia do grobu i podaje konkretną kartę.
    const cardId = context?.graveyardCardId;
    if (!cardId) return;
    const card = state.objects.get(cardId);
    if (!card || card.zone !== 'graveyard') return;
    if (card.kind === 'land' || card.kind === 'spell') return;
    const bfId = `permanent-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, cardId, 'battlefield', bfId);
    // E9/F1 (wyzwanie wyłapywacza błędów II, CR 302.6): stwór stawiany z grobu
    // podlega chorobie przywołania — CR 400.7 buduje obiekt „od zera", a każda
    // ścieżka-rodzeństwo (reanimate, return_with_counter, throne, pyxis)
    // ustawia `summoningSickness` jawnie. Dotąd Disa the Restless pozwalała
    // ożywionemu Lhurgoyfowi zaatakować w tej samej turze.
    const placed = (moved.kind === 'creature' || (moved.types ?? []).includes('Creature'))
      ? Object.freeze({ ...moved, summoningSickness: true })
      : moved;
    if (placed !== moved) state.objects.set(bfId, placed);
    // M273 (błąd #24): liczniki wejścia — ta sama reguła co przy rzucie.
    applyEnterCounters(state, bfId);
    state.events.push(event('permanent_entered_battlefield', {
      objectId: bfId, object: moved, cardId: moved.cardId,
      controllerId: moved.controllerId, fromGraveyard: true,
    }));
    return;
  }
  if (effect.type === 'sacrifice_each_other_creature') {
    // „Sacrifice each other creature you control” (Plague Reaver, end-step
    // trigger): wszystkie inne stwory kontrolera źródła trafiają do grobu.
    // Pętla po kopii listy — każde poświęcenie to zmiana strefy (CR 400.7).
    const controllerId = sourceObject.controllerId;
    const victims = otherCreaturesYouControl(state, controllerId, sourceObject.id);
    for (const victim of victims) {
      const victimId = victim.id;
      const toZone = deathZoneFor(state, victim);
      const destId = `${toZone}-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, victimId, toZone, destId);
      state.events.push(event('permanent_sacrificed', {
        fromId: victimId, objectId: destId, playerId: controllerId, object: moved, cardId: moved.cardId, toZone,
      }));
    }
    return;
  }
  if (effect.type === 'return_to_battlefield_under_control_at_upkeep') {
    // Plague Reaver: „Return this creature to the battlefield under that
    // player's control at the beginning of their next upkeep.” Opóźniony
    // trigger (CR 603.7): koszt poświęcenia może umieścić źródło w grobie
    // ALBO w exile (finality). CR 400.7 (litera j) pozwala efektowi odnaleźć obiekt
    // po koszcie w publicznej strefie; zapisujemy tę konkretną strefę, nie
    // wyszukujemy karty po nazwie. „Next upkeep” — gdy cel
    // aktywowałby we WŁASNEJ turze, najbliższy upkeep się nie liczy (wpis
    // armedAt to odnotowuje).
    const targetPlayerId = targets[0];
    if (!targetPlayerId || !state.players.some((player) => player.id === targetPlayerId)) {
      throw new Error('Powrót pod kontrolę wymaga celu-gracza');
    }
    state.delayedTriggers.push({
      type: 'reanimate_under_target_control',
      objectId: sourceObject.id,
      expectedZone: sourceObject.zone,
      // CR 603.7 (litera e): kontrolerem triggera zostaje kontroler zdolności,
      // nawet jeśli karta wróciła do grobu/exile innego właściciela.
      controllerId: sourceObject.controllerId,
      playerId: targetPlayerId,
      armedAt: { turn: state.turn.number, active: state.turn.activePlayerId },
      cardId: sourceObject.cardId,
    });
    state.events.push(event('delayed_trigger_armed', {
      objectId: sourceObject.id, cardId: sourceObject.cardId,
      playerId: targetPlayerId, atNextUpkeep: true,
    }));
    return;
  }
  if (effect.type === 'tap_all_lands_opponents_control') {
    // „Tap all lands your opponents control” (Saga III Shivy — Cold Snap):
    // każdy land (kind land albo typ Land, także land creature) kontrolowany
    // przez każdego przeciwnika kontrolera źródła zostaje tapnięty.
    const controllerId = sourceObject.controllerId;
    let tappedCount = 0;
    for (const objectId of [...state.zones.battlefield]) {
      const object = state.objects.get(objectId);
      if (!object || object.controllerId === controllerId || object.tapped) continue;
      const isLand = object.kind === 'land' || (object.types ?? []).includes('Land');
      if (!isLand) continue;
      state.objects.set(objectId, Object.freeze({ ...object, tapped: true }));
      state.events.push(event('object_tapped', { objectId, playerId: controllerId }));
      tappedCount += 1;
    }
    state.events.push(event('opponents_lands_tapped', { playerId: controllerId, count: tappedCount }));
    return;
  }
  if (effect.type === 'station_counters') {
    // Station (Wedgelight Rammer, Warmaker Gunship): „Tap another creature you
    // control: Put charge counters equal to its power on this Spacecraft.”
    // Tapnięty w koszcie stwór przychodzi jako targets[0] (abilities.js
    // tapOtherCreature). M360/B4 (EOE Release Notes, mtg.wiki/Station
    // 2026-09-16): „If that creature isn't on the battlefield at that time,
    // use its power as it last existed on the battlefield." Stwór NIE jest
    // celem (brak słowa „target"), więc dawne 608.2b-fizzle było błędem —
    // obowiązuje LKI (snapshot z chwili kosztu niesie wpis stosu).
    const tappedId = targets[0];
    const tapped = state.objects.get(tappedId);
    const tappedAlive = tapped && tapped.zone === 'battlefield';
    if (!tappedAlive && sourceObject.stationTappedPower == null) return;
    // Źródło (Spacecraft) mogło opuścić pole bitwy przed rozstrzygnięciem
    // (CR 608.2b — zdolność na stosie, przeciwnik mógł odpowiedzieć) —
    // wtedy nie ma na co kłaść liczników.
    const stationSource = state.objects.get(sourceObject.id);
    if (!stationSource || stationSource.zone !== 'battlefield') return;
    // Moc 0 (np. Apprentice Wizard) = zero liczników — zdolność rozstrzyga
    // się normalnie, koszt tap już zapłacony (CR 107.1c, 608.2b).
    // Żywy: moc AKTUALNA w chwili rozstrzygnięcia (pompa w odpowiedzi
    // działa); zniknięty: LKI ze snapshotu (ujemna moc → 0, CR 107.1c).
    const amount = Math.max(0, tappedAlive
      ? (effectivePower(tapped, state) ?? 0)
      : (sourceObject.stationTappedPower ?? 0));
    if (amount > 0) addCounter(state, sourceObject.id, effect.counter ?? 'charge', amount);
    return;
  }
  if (effect.type === 'proliferate') {
    // Proliferate (CR 701.34, Courage in Crisis): „choose any number of
    // permanents and/or players" — DECYZJA gracza. Bez oczekującej decyzji
    // kolejkujemy pendingProliferate (kandydaci: permanenty z licznikami +
    // gracze z poison > 0) i zwracamy true — rozstrzyganie czaru/triggera
    // czeka na resolve_proliferate (jak scry/surveil). Poprzednio nic nie
    // kolejkowało decyzji — efekt cicho proliferował cele czaru (gracz nie
    // wybierał, „any number" sprowadzone do wymuszonego jednego celu).
    if (!state.pendingProliferate) {
      const candidates = [];
      for (const object of state.objects.values()) {
        if (object.zone !== 'battlefield') continue;
        if (Object.values(object.counters ?? {}).some((count) => count > 0)) candidates.push(object.id);
      }
      for (const player of state.players) {
        // CR 701.34a (numeracja 2026; dawniej 701.27a): proliferate wybiera
        // „any number of permanents and/or players THAT HAVE A COUNTER" —
        // licznikami gracza są w tym silniku trucizna (player.poison) ORAZ
        // energia (player.energy, CR 122.1 + mtg.wiki/Energy: „An energy
        // counter is a counter that ... is placed on players rather than
        // objects"). Gracz z energią, ale bez trucizny MUSI być kandydatem —
        // wcześniej wypadał z listy, więc nie dało się go wybrać i nie
        // dostawał kolejnego licznika energii.
        if ((player.poison ?? 0) > 0 || (player.energy ?? 0) > 0 || (player.rad ?? 0) > 0) candidates.push(player.id);
      }
      if (candidates.length === 0) return false;
      state.pendingProliferate = {
        playerId: sourceObject.controllerId,
        sourceId: sourceObject.id,
        sourceCardId: sourceObject.cardId ?? null,
        candidateIds: candidates,
        restorePriorityTo: state.turn.priorityPlayerId,
      };
      state.turn.priorityPlayerId = sourceObject.controllerId;
      state.events.push(event('proliferate_started', {
        playerId: sourceObject.controllerId,
        sourceId: sourceObject.id,
        candidateCount: candidates.length,
      }));
      return true;
    }
    // Dla każdego wybranego obiektu/gracza dolicz po 1 do każdego typu
    // licznika, który ma wartość > 0. Gracz: poison (jedyny licznik gracza
    // w naszym engine). Obiekt: wszystkie liczniki dodatnie w
    // `object.counters`. Emitujemy `counter_added` per (target, counter).
    let proliferated = 0;
    for (const targetId of targets) {
      const player = state.players.find((p) => p.id === targetId);
      if (player) {
        // CR 701.34: +1 licznik trucizny na graczu — pole player.poison
        // (poprzednio +1 szło do nigdzie nieczytanego player.counters.poison).
        if ((player.poison ?? 0) > 0) {
          // M269 (błąd #4): trucizna idzie przez WSPÓLNY helper
          // `addPoisonCounters`, a nie przez `player.poison += 1`. Helper
          // emituje `poison_counters_added` — jedyne zdarzenie, które
          // rozumie log stołu („otrzymuje znaki trucizny") i heurystyczny bot
          // (waga 45). Dotąd proliferate zgłaszał truciznę jako `counter_added`
          // z `objectId` będącym ID GRACZA: log szukał obiektu o tym id,
          // nie znajdował go i pisał „? dostaje +1 licznik poison" (klasa L29
          // — fallback-znak zapytania), a bot nie widział postępu do wygranej
          // przez truciznę (CR 704.5c). `counter_added` zostaje obok, żeby
          // liczniki gracza i permanentów dalej miały wspólny strumień.
          addPoisonCounters(state, player.id, 1);
          state.events.push(event('counter_added', {
            objectId: player.id, cardId: null, counter: 'poison', amount: 1,
            total: player.poison, fromProliferate: true,
          }));
          proliferated += 1;
        }
        // CR 701.34a: „additional counter of EACH KIND that … player already
        // has" — energia to taki sam licznik gracza jak trucizna. Ten sam
        // wzorzec co trucizna: wspólny helper (addEnergyCounters, CR 107.14)
        // + `counter_added` w strumieniu liczników (fromProliferate).
        if ((player.energy ?? 0) > 0) {
          addEnergyCounters(state, player.id, 1);
          state.events.push(event('counter_added', {
            objectId: player.id, cardId: null, counter: 'energy', amount: 1,
            total: state.players.find((p) => p.id === player.id)?.energy ?? 0,
            fromProliferate: true,
          }));
          proliferated += 1;
        }
        // Liczniki radiacji (rad counters — ruling PIP 2024-03-08: „Any effects
        // (such as proliferate) that interact with counters a player gets,
        // has, or loses can interact with rad counters.”).
        if ((player.rad ?? 0) > 0) {
          addRadCounters(state, player.id, 1);
          state.events.push(event('counter_added', {
            objectId: player.id, cardId: null, counter: 'rad', amount: 1,
            total: state.players.find((p) => p.id === player.id)?.rad ?? 0,
            fromProliferate: true,
          }));
          proliferated += 1;
        }
        continue;
      }
      const obj = state.objects.get(targetId);
      if (!obj || obj.zone !== 'battlefield') continue;
      // M269 (błąd #2): dokładanie liczników idzie przez WSPÓLNY helper
      // `addCounter`, a nie przez własną re-inkarnację obiektu. Własna
      // ścieżka pomijała `syncStationKind`, więc Spacecraft (station)
      // dobity proliferatem do progu („It's an artifact creature at 6+")
      // zostawał zwykłym artefaktem: nie mógł atakować ani blokować, a
      // kafel dalej pokazywał „Artifact — Spacecraft". Helper emituje
      // `counter_added` i synchronizuje rodzaj/typy (CR 205.1); znacznik
      // `fromProliferate` dokładamy do wyemitowanego zdarzenia, żeby log
      // nadal odróżniał proliferate od zwykłego dołożenia licznika.
      const namesToBump = Object.entries(obj.counters ?? {})
        .filter(([, count]) => count > 0)
        .map(([name]) => name);
      for (const name of namesToBump) {
        const before = state.events.length;
        addCounter(state, obj.id, name, 1);
        // Zdarzenia są płaskie i zamrożone (protocol/types.js: { type, ...data }),
        // więc znacznik dokładamy przez odtworzenie wpisu. Szukamy po INDEKSIE
        // (a nie „ostatniego"), bo addCounter może dołożyć po nim kolejne
        // zdarzenie — np. `station_status_changed` przy przekroczeniu progu.
        for (let i = before; i < state.events.length; i += 1) {
          if (state.events[i]?.type !== 'counter_added') continue;
          const { type, ...data } = state.events[i];
          state.events[i] = event('counter_added', { ...data, fromProliferate: true });
          break;
        }
        proliferated += 1;
      }
    }
    state.events.push(event('proliferated', { source: sourceObject.id, count: proliferated }));
    return;
  }
  if (effect.type === 'reveal_top_to_bottom_order') {
    // Stomping Slabs (MOR): reveal top N kart → gracz układa je na
    // spodzie biblioteki w dowolnej kolejności. `targets` = wybrana
    // kolejność (bottomOrder) z `pendingRevealOrder` (analogicznie
    // do resolve_scry / resolve_surveil).
    if (!state.pendingRevealOrder) {
      // Kolejkujemy decyzję: reveal top N (wierzch = początek biblioteki,
      // CR 401.4 — patrz draw/mill) + zdarzenia card_revealed; właściwy
      // reorder wykona komenda resolve_reveal_order (game-state). Poprzednio
      // nic nie kolejkowało pendingRevealOrder — czar był kompletnym no-op
      // (Stomping Slabs nic nie robił po rzuceniu; test batch22 budował
      // pending ręcznie, „peek").
      const ownerId = sourceObject.controllerId;
      const amount = Math.max(0, effect.amount ?? 0);
      const topN = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === ownerId).slice(0, amount);
      if (topN.length === 0) return false;
      for (const id of topN) {
        const o = state.objects.get(id);
        state.events.push(event('card_revealed', { playerId: ownerId, objectId: id, cardId: o?.cardId ?? null, revealTop: true }));
      }
      // M89: cardIds to obiekty odsłoniętych kart (objectIds, jak w teście
      // 909 i reszcie engine). Dodatkowe pole revealedNames (cardId karty
      // w kolejności topN) — UI/commandLabel czyta NAZWY, a nie id obiektów
      // (FoW biblioteki ukrywa objectIds przed graczem). Utrzymujemy je
      // w synchroniczności z topN: cardIds[i] ↔ revealedNames[i].
      const revealedNames = topN.map((id) => state.objects.get(id)?.cardId ?? null);
      state.pendingRevealOrder = {
        playerId: ownerId,
        sourceId: sourceObject.id,
        sourceCardId: sourceObject.cardId ?? null,
        cardIds: [...topN],
        revealedNames,
        amount,
        restorePriorityTo: state.turn.priorityPlayerId,
        effect,
      };
      state.turn.priorityPlayerId = ownerId;
      state.events.push(event('reveal_started', {
        playerId: ownerId, amount: topN.length,
        cardIds: topN.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
      }));
      return true;
    }
    const pending = state.pendingRevealOrder;
    const order = targets.length === pending.cardIds.length
      ? targets : pending.cardIds;
    // Sprawdź poprawność: order musi być permutacją revealed (objectIds).
    const orderSet = new Set(order);
    const expectedSet = new Set(pending.cardIds);
    if (orderSet.size !== expectedSet.size || !pending.cardIds.every((id) => orderSet.has(id))) {
      throw new Error('resolve_reveal_order: kolejność musi być permutacją revealed');
    }
    // Przenieś odsłonięte karty z WIERZCHU biblioteki na SPÓD w wybranej
    // kolejności. UWAGA: state.zones.library to WSPÓLNA lista obu graczy —
    // wyjmujemy wyłącznie id z pending.cardIds (karty właściciela), nie
    // pierwsze `amount` pozycji tablicy (tam mogą siedzieć karty przeciwnika
    // — splice(0, N) psuł cudzą bibliotekę, inwariant stref). Dopisujemy
    // `order` na końcu (order[0] tuż nad resztą, order[last] na samym
    // spodzie — „in any order").
    const amount = pending.cardIds.length;
    const removed = state.zones.library.filter((id) => pending.cardIds.includes(id));
    state.zones.library = state.zones.library.filter((id) => !pending.cardIds.includes(id));
    for (const id of order) {
      if (removed.includes(id)) state.zones.library.push(id);
    }
    // Warunek if_named_in_revealed: czy w revealed jest karta o danej nazwie?
    // Nazwa karty to `cardName` (prawo legend CR 704.5j — pole niosą obiekty
    // z talii); `name` mają tylko tokeny. Poprzednio sprawdzano `obj.name` —
    // warunek nigdy nie zachodził dla prawdziwych kart.
    if (effect.namedCard) {
      const found = pending.cardIds.some((id) => {
        const obj = state.objects.get(id);
        return obj && (obj.cardName === effect.namedCard || obj.name === effect.namedCard);
      });
      if (found && effect.thenDamage != null) {
        // Drugi efekt czaru: zadaj obrażenia dowolnemu celu (damage z
        // requiresTarget 'any_target'). Kolejkujemy decyzję gracza
        // (resolve_damage_target) — boty deterministycznie biorą
        // pierwszą ofertę (prefer: opponent).
        // Inline enumeracja „any target" — unikamy importu
        // legalTargetCandidates z spells.js (cykl: spells.js →
        // effects.js → spells.js). Wzorzec identyczny jak w
        // spells.js legalTargetCandidates (CR 601.2c): gracze +
        // stwory na polu bitwy (z wyłączeniem źródła). Hexproof
        // celu nie blokuje efektu bezcelowego (Stomping Slabs
        // zadaje 7 dmg, nie jest celowany; czar jest „any target"
        // w rozstrzygnięciu, nie w trakcie wyboru).
        const players = state.players.map((p) => p.id);
        const creatures = state.zones.battlefield.filter((oid) => {
          const o = state.objects.get(oid);
          return o?.kind === 'creature' && o.zone === 'battlefield';
        });
        const anyTargetCandidates = [...players, ...creatures];
        if (anyTargetCandidates.length > 0) {
          state.pendingDamageTarget = {
            playerId: sourceObject.controllerId,
            sourceId: sourceObject.id,
            cardId: sourceObject.cardId,
            amount: effect.thenDamage,
            candidateIds: anyTargetCandidates,
            fromNamedRevealed: effect.namedCard,
            restorePriorityTo: state.turn.priorityPlayerId,
          };
          state.turn.priorityPlayerId = sourceObject.controllerId;
          state.events.push(event('damage_target_required', {
            playerId: sourceObject.controllerId, amount: effect.thenDamage,
            fromRevealed: effect.namedCard,
          }));
        }
      }
    }
    state.pendingRevealOrder = null;
    return;
  }
  if (effect.type === 'mill_from_bottom') {
    // Cellar Door (ISD): cel-gracz kładzie DOLNĄ kartę biblioteki
    // do grobu. Jeśli to creature — create_token Zombie 2/2 (efekt
    // warunkowy, podany w `effect.if_creature_create_token`).
    const playerId = targets[0];
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return;
    const amount = effect.amount ?? 1;
    const milledIds = [];
    for (let i = 0; i < amount && state.zones.library.length > 0; i++) {
      // Biblioteka to WSPÓLNA lista obu graczy ([0]=wierzch); „spód własnej
      // biblioteki" = ostatnia WŁASNA karta gracza-celu (CR 401.4), NIE ostatni
      // element wspólnej listy. Poprzednio brano library[last] — po scry/
      // mulligan-bottom gracza P1 ostatni element należał do P1 i Cellar Door
      // celujący w P2 młynował kartę P1 (i tworzył Zombie z NIE tej karty).
      let bottomId = null;
      for (let idx = state.zones.library.length - 1; idx >= 0; idx -= 1) {
        const candidateId = state.zones.library[idx];
        if (state.objects.get(candidateId)?.controllerId === playerId) {
          bottomId = candidateId;
          break;
        }
      }
      if (bottomId === null) break; // gracz-cel nie ma już kart w bibliotece
      const obj = state.objects.get(bottomId);
      if (!obj) {
        state.zones.library = state.zones.library.filter((id) => id !== bottomId);
        continue;
      }
      state.zones.library = state.zones.library.filter((id) => id !== bottomId);
      const graveId = `grave-${state.objectSequence++}`;
      const moved = moveObjectDirectly(state, bottomId, 'graveyard', graveId);
      milledIds.push(moved.id);
      state.events.push(event('object_moved', {
        fromId: bottomId, object: moved, fromZone: 'library', toZone: 'graveyard',
        fromBottom: true,
      }));
      // Warunek: jeśli karta to creature — create_token Zombie przez
      // createBattlefieldToken (wypełnia instanceId, ownerId, ETB,
      // summoning sickness standardowo — tu Cellar Door z undead servant
      // dzielą profil tokena).
      if (effect.if_creature_create_token
        && (moved.kind === 'creature' || (moved.types ?? []).includes('Creature'))) {
        const tok = effect.if_creature_create_token;
        createBattlefieldToken(state, sourceObject.controllerId, {
          cardId: tok.cardId, name: tok.name,
          kind: tok.kind ?? 'creature', power: tok.power, toughness: tok.toughness,
          colors: tok.colors ?? [], types: tok.types ?? ['Creature'],
          subtypes: tok.subtypes ?? [], keywords: tok.keywords ?? [],
        });
      }
    }
    state.events.push(event('cards_milled', {
      playerId, amount: milledIds.length, fromBottom: true, ids: milledIds,
    }));
    return;
  }
  if (effect.type === 'return_exiled_to_battlefield') {
    // Wormfang Newt: powrót wygnanej karty (LKI) na battlefield
    // pod kontrolą właściciela. `exiledCardId` to id karty, którą
    // Newt wygnal przy ETB. Kolejność szukania ID:
    // 1) effect.exiledCardId (jawne wskazanie w definicji)
    // 2) targets[0] (gdy trigger ma requiresTarget i wybrany cel)
    // 3) sourceObject.exiledCardId (pole na obiekcie-źródle po exile
    //    — odczytuje też LKI przez formerExiledBy, gdy źródło zdążyło
    //    opuścić battlefield).
    let exiledCardId = effect.exiledCardId ?? targets[0];
    if (!exiledCardId && sourceObject) {
      // Kolejność szukania: (1) jawne effect.exiledCardId/targets[0],
      // (2) pole `exiledCardId` (pojedyncze) zapisane przez exile_own_land,
      // (3) lista `exiledCardIds` (Batch 22) — pierwszy element wciąż w exile,
      // (4) LKI formerExiledBy (gdy źródło opuściło battlefield i moveObjectDirectly
      // zresetowało exiledCardIds).
      exiledCardId = sourceObject.exiledCardId
        ?? (Array.isArray(sourceObject.exiledCardIds)
          ? sourceObject.exiledCardIds.find((id) => state.objects.get(id)?.zone === 'exile')
          : null)
        ?? (sourceObject.formerExiledBy ?? []).find((id) => state.objects.get(id)?.zone === 'exile')
        ?? null;
    }
    if (!exiledCardId) return;
    const obj = state.objects.get(exiledCardId);
    if (!obj || obj.zone !== 'exile') return;
    // Kontroler = właściciel (NIE kontroler źródła efektu) również dla
    // wyboru „as enters" — zanim obiekt opuści wygnanie.
    const ownerId = obj.ownerId ?? obj.controllerId;
    const riot = riotForEffectEntry(state, obj, effect, sourceObject, targets, context, ownerId);
    if (riot.pending) return true;
    const newId = `permanent-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, exiledCardId, 'battlefield', newId);
    // M254/D: powrót czyści znacznik — karta wraca na stół jako zwykły
    // permanent, a nie „wygnana tymczasowo" (bez tego badge wisiałby na
    // obiekcie na polu bitwy, choć strefa wygnania już go nie dotyczy).
    const permanent = Object.freeze({
      ...moved, controllerId: ownerId, summoningSickness: true, temporaryExile: null,
    });
    state.objects.set(newId, permanent);
    applyRiotOnEntry(state, newId, riot.choices, exiledCardId);
    // M273 (błąd #24): powrót z wygnania to też WEJŚCIE na pole bitwy
    // (CR 122.6) — liczniki wejścia obowiązują.
    applyEnterCounters(state, newId);
    state.events.push(event('object_moved', {
      fromId: exiledCardId, object: state.objects.get(newId), fromZone: 'exile', toZone: 'battlefield',
      returnToOwner: true,
    }));
    state.events.push(event('control_changed', {
      objectId: newId, cardId: permanent.cardId,
      controllerId: ownerId, fromControllerId: moved.controllerId,
      returnToOwner: true,
    }));
    return;
  }
  // Fertile Thicket (BFZ): ETB — "you may look at top 5, reveal up to one
  // basic land, put on top, rest on bottom in any order."
  // "You may" = player can decline entirely (CR 701.18).
  // Implemented as: pending decision to look or skip, then choose 0 or 1 land.
  if (effect.type === 'fertile_thicket_reveal') {
    const controllerId = sourceObject.controllerId;
    // CR 401.4: gracz ogląda wierzch WŁASNEJ biblioteki — zones.library jest
    // wspólną listą przeplatanych kart obu graczy, filtrujemy po kontrolerze
    // (fix 2026-08-10; analogicznie do mill_from_bottom z M58).
    const library = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === controllerId);
    const count = Math.min(5, library.length);
    if (count === 0) return;
    // "You may" — always offer the choice (even if no basic lands, player
    // can still decline). The resolve handler allows skip.
    state.pendingFertileThicket = {
      controllerId,
      sourceCardId: sourceObject?.cardId ?? null,
      topCardIds: library.slice(0, count),
      basicLandIds: library.slice(0, count).map(id => {
        const obj = state.objects.get(id);
        return obj && (obj.types ?? []).includes('Basic') && (obj.types ?? []).includes('Land') ? id : null;
      }).filter(Boolean),
      allowSkip: true, // "you may" = can decline
    };
    state.events.push(event('fertile_thicket_reveal_started', {
      controllerId, cardCount: count, basicLandCount: (state.pendingFertileThicket.basicLandIds).length,
      sourceCardId: sourceObject?.cardId ?? null,
    }));
    return;
  }
   // Springbloom Druid (MH1): ETB — "you may sacrifice a land. If you do,
  // search for up to 2 basic lands, put onto battlefield tapped, shuffle."
  if (effect.type === 'springbloom_sacrifice_search') {
    const controllerId = sourceObject.controllerId;
    const lands = state.zones.battlefield.filter(id => {
      const obj = state.objects.get(id);
      return obj && obj.controllerId === controllerId && (obj.kind === 'land' || (obj.types ?? []).includes('Land'));
    });
    if (lands.length === 0) {
      // M258/F4 (Żywy Tester, CR 101.3/608.2b): „Sacrifice a land." Roilinga
      // to INSTRUKCJA rozstrzygnięcia, nie koszt dodatkowy — niemożliwą
      // instrukcję pomija się, ale kolejne („Search...") trzeba wykonać.
      // Opcjonalny Springbloom Druid („you may... If you do") bez lądu
      // nie robi nic — bez szukania.
      if (!effect.mandatory) return;
      queueSearchChoice(state, sourceObject, {
        qualifier: { types: ['Basic', 'Land'] },
        destination: 'battlefield',
        entersTapped: true,
        chain: { remaining: 1, qualifier: { types: ['Basic', 'Land'] }, destination: 'battlefield', entersTapped: true },
      });
      return;
    }
    state.pendingSpringbloom = {
      controllerId,
      sourceId: sourceObject.id,
      // M201/F: nazwa ŹRÓDŁA jedzie w decyzji — kolejne zdarzenia (resolved,
      // skipped) też muszą nazwać właściwą kartę, nie pierwszą, która
      // wprowadziła mechanikę.
      cardId: sourceObject?.cardId ?? null,
      landIds: lands,
      // Batch 46 (Roiling Regrowth): „Sacrifice a land." jest OBOWIĄZKOWE,
      // w odróżnieniu od Springbloom Druida („you may sacrifice a land").
      // Bez tej flagi gracz dostawał opcję „nie poświęcaj" przy czarze,
      // który jej nie ma (CR 601.2h — koszt/efekt obowiązkowy).
      mandatory: Boolean(effect.mandatory),
    };
    // M201/F (zgłoszenie właściciela): zdarzenie niesie ŹRÓDŁO efektu —
    // mechanika nazywa się po pierwszej karcie, która ją wprowadziła
    // (Springbloom Druid), ale używa jej też Roiling Regrowth. Bez cardId
    // warstwa opisu pisała w logu cudzą nazwę (ADR 0002 w warstwie opisu).
    state.events.push(event('springbloom_choice_required', {
      controllerId, cardId: sourceObject?.cardId ?? null,
      // M258/F5: opcjonalność poświęcenia to informacja regułowa — log nie
      // może mówić „może" przy obowiązkowym poświęceniu (Roiling Regrowth).
      mandatory: Boolean(effect.mandatory),
    }));
    return;
  }
  // Batch 66 (Scythe Tiger): „sacrifice [source] unless you sacrifice a
  // [qualified permanent]”. CR 603.5 — człon unless rozpatrujemy dopiero przy
  // resolution. Efekt jest generyczny: kwalifikator opisuje typ permanenta,
  // źródło jest alternatywą odmowy. To sacrifice, nie destroy (CR 701.21a).
  if (effect.type === 'sacrifice_source_unless_sacrifice') {
    const liveSource = state.objects.get(sourceObject.id);
    if (!liveSource || liveSource.zone !== 'battlefield') return;
    const controllerId = liveSource.controllerId;
    const qualifier = effect.qualifier ?? {};
    const wantedTypes = qualifier.types ?? [];
    const matches = (object) => object?.zone === 'battlefield'
      && object.controllerId === controllerId
      && wantedTypes.every((type) => object.kind === type.toLowerCase()
        || (object.types ?? []).includes(type));
    const candidates = state.zones.battlefield
      .map((objectId) => state.objects.get(objectId))
      .filter(matches)
      .map((object) => object.id);
    if (candidates.length === 0) {
      // Brak sposobu zapłaty „unless” — automatycznie poświęć źródło.
      const toZone = deathZoneFor(state, liveSource);
      const moved = moveObjectDirectly(state, liveSource.id, toZone,
        `${toZone === 'exile' ? 'exile' : 'grave'}-${state.objectSequence++}`);
      state.events.push(event('permanent_sacrificed', {
        fromId: liveSource.id, objectId: moved.id, playerId: controllerId,
        object: moved, cardId: moved.cardId, sacrificeUnless: true, toZone,
      }));
      return;
    }
    // Kandydaci kwalifikatora są pierwsi (proste boty naturalnie płacą), a
    // źródło na końcu jest jawnym wynikiem „nie poświęcam landu”. Nie używamy
    // `skip`: każda oferta nazywa permanent, który faktycznie opuści stół.
    state.pendingSacrifice = {
      playerId: controllerId,
      candidateIds: [...new Set([...candidates, liveSource.id])],
      candidateTypes: [...wantedTypes],
      alternativeSourceId: liveSource.id,
      sourceId: liveSource.id,
      cardId: liveSource.cardId ?? null,
      optional: false,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('sacrifice_choice_required', {
      playerId: controllerId,
      candidates: [...state.pendingSacrifice.candidateIds],
      sourceId: liveSource.id, cardId: liveSource.cardId ?? null,
      sacrificeUnless: true,
    }));
    return true;
  }
  // Batch 71 (Changeling Berserker): CHAMPION (CR 702.72a, dosłownie):
  // „Champion an [object]" means „When this permanent enters, sacrifice it
  // unless you exile another [object] you control" and „When this permanent
  // leaves the battlefield, return the exiled card to the battlefield under
  // its owner's control." Pierwsza połowa jest TU (druga to istniejący
  // `return_exiled_to_battlefield`, bo wygnanie z linkiem zapisuje
  // `exiledCardIds` na źródle).
  // Kwalifikator jest deskryptorem (ADR 0002 — żadnej nazwy karty): brak
  // `qualifier` = „a creature".
  if (effect.type === 'champion') {
    // CR 113.7a/109.5: kontroler zdolności pozostaje ten sam, nawet gdy
    // permanent odszedł albo zmienił kontrolera. W obu przypadkach może
    // odmówić wygnania: nie jest w stanie poświęcić źródła.
    const liveSource = state.objects.get(sourceObject.id);
    const controllerId = sourceObject.controllerId;
    const canSacrificeSource = liveSource?.zone === 'battlefield'
      && liveSource.controllerId === controllerId;
    const qualifier = effect.qualifier ?? { types: ['Creature'] };
    const wantedTypes = qualifier.types ?? [];
    // „ANOTHER [object] you control" — źródło nigdy nie jest własną ofiarą
    // (ruling: „A creature's own champion ability won't allow you to exile
    // that creature.").
    const candidates = state.zones.battlefield
      .map((objectId) => state.objects.get(objectId))
      .filter((object) => object && object.zone === 'battlefield'
        && object.controllerId === controllerId
        && object.id !== sourceObject.id
        && wantedTypes.every((type) => object.kind === type.toLowerCase()
          || (object.types ?? []).includes(type)))
      .map((object) => object.id);
    if (candidates.length === 0) {
      // Brak obiektu do wygnania — „sacrifice it" jest wtedy bezwarunkowe
      // (CR 702.72a, ten sam wzorzec co Scythe Tiger).
      if (!canSacrificeSource) return;
      const toZone = deathZoneFor(state, liveSource);
      const moved = moveObjectDirectly(state, liveSource.id, toZone,
        `${toZone === 'exile' ? 'exile' : 'grave'}-${state.objectSequence++}`);
      state.events.push(event('permanent_sacrificed', {
        fromId: liveSource.id, objectId: moved.id, playerId: controllerId,
        object: moved, cardId: moved.cardId, champion: true, toZone,
      }));
      return;
    }
    // Decyzja: wygnaj inny obiekt (kandydaci) ALBO poświęć źródło (wybór
    // „nie wygnaję"). Wspólny `pendingSacrifice`, ale z `moveTo: 'exile'` —
    // rozstrzygnięcie wygnańca robi ta sama komenda co poświęcenie.
    state.pendingSacrifice = {
      playerId: controllerId,
      candidateIds: [...new Set([...candidates, ...(canSacrificeSource ? [liveSource.id] : [])])],
      candidateTypes: [...wantedTypes],
      alternativeSourceId: canSacrificeSource ? liveSource.id : null,
      sourceId: sourceObject.id,
      cardId: sourceObject.cardId ?? null,
      optional: !canSacrificeSource,
      moveTo: 'exile',
      champion: true,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('sacrifice_choice_required', {
      playerId: controllerId,
      candidates: [...state.pendingSacrifice.candidateIds],
      sourceId: sourceObject.id, cardId: sourceObject.cardId ?? null,
      champion: true, moveTo: 'exile',
    }));
    return true;
  }
  // Batch 53 (Glorifier of Suffering, LCI): ETB „you may sacrifice another
  // creature or artifact. When you do, [reflexive ability]". Generyczny efekt
  // `reflexive_sacrifice` — najpierw blokująca decyzja „poświęć albo nie"
  // (wspólny pendingSacrifice / resolve_sacrifice_choice), po poświęceniu
  // emitujemy zdarzenie `reflexive_sacrifice`, do którego jest podpięta
  // refleksyjna zdolność triggerowa z celami karty (CR 603.3d; ruling LCI).
  if (effect.type === 'reflexive_sacrifice') {
    const controllerId = sourceObject.controllerId;
    const sacrificeSpec = effect.sacrifice ?? {};
    const wantedTypes = sacrificeSpec.types ?? ['Creature', 'Artifact'];
    const candidates = state.zones.battlefield.filter((objectId) => {
      const object = state.objects.get(objectId);
      if (!object || object.zone !== 'battlefield' || object.controllerId !== controllerId) return false;
      if (sacrificeSpec.otherThanSource && object.id === sourceObject.id) return false;
      return wantedTypes.some((type) => object.kind === type.toLowerCase()
        || (object.types ?? []).includes(type));
    });
    if (candidates.length === 0) return; // „you may" — brak ofiary = brak refleksu
    // Audyt Batch53/A1: zdolność refleksyjną ustalamy JUŻ TERAZ (przy
    // rozstrzygnięciu ETB) — źródło mogło opuścić pole bitwy (kill w odpowiedzi
    // na ETB), a refleks „When you do" i tak musi odpalić (ruling LCI).
    // Żywe źródło: zdolności efektywne; stub: druk z LKI (F3).
    const srcAbilities = sourceObject?.zone === 'battlefield'
      ? effectiveAbilities(sourceObject)
      : (sourceObject?.lkiPrint?.abilities ?? []);
    const reflexiveAbility = srcAbilities.find((a) => a?.trigger?.event === (effect.reflexiveEvent ?? 'reflexive_sacrifice')) ?? null;
    state.pendingSacrifice = {
      playerId: controllerId,
      candidateIds: [...candidates],
      candidateTypes: [...wantedTypes],
      optional: true,
      sourceId: sourceObject.id,
      cardId: sourceObject?.cardId ?? null,
      reflexiveEvent: effect.reflexiveEvent ?? 'reflexive_sacrifice',
      reflexiveAbility: reflexiveAbility ? Object.freeze({ ...reflexiveAbility }) : null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('reflexive_sacrifice_required', {
      playerId: controllerId, sourceId: sourceObject.id, cardId: sourceObject?.cardId ?? null,
      candidateIds: [...candidates],
    }));
    return;
  }
  // Might of the Masses (2XM): target creature gets +1/+1 per creature you control
  if (effect.type === 'pump_by_creature_count') {
    const targetId = targets[0];
    if (targetId == null) return;
    const target = state.objects.get(targetId);
    if (!target || target.zone !== 'battlefield' || target.kind !== 'creature') return;
    const count = [...state.objects.values()].filter((o) => o.zone === 'battlefield' && o.controllerId === sourceObject.controllerId && o.kind === 'creature').length;
    const amount = count * (effect.perCreature ?? 1);
    modifyStats(state, targetId, { power: amount, toughness: amount });
    return;
  }
  // Basilisk Gate (CLB): „Target creature gets +X/+X until end of turn, where
  // X is the number of Gates you control" — pump dynamiczny po liczbie
  // kontrolowanych permanentów o podtypie Gate (CR 205.3d).
  if (effect.type === 'pump_by_gates') {
    const targetId = targets[0];
    if (targetId == null) return;
    const target = state.objects.get(targetId);
    if (!target || target.zone !== 'battlefield' || target.kind !== 'creature') return;
    const gates = [...state.objects.values()].filter((o) => o.zone === 'battlefield'
      && o.controllerId === sourceObject.controllerId
      && (o.subtypes ?? []).includes('Gate')).length;
    modifyStats(state, targetId, { power: gates, toughness: gates });
    return;
  }
  // Hecteyes (FIN): ETB each opponent discards a card
  if (effect.type === 'discard_each_opponent') {
    const opponents = state.players.filter((p) => p.id !== sourceObject.controllerId);
    for (const opp of opponents) {
      const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === opp.id);
      if (handIds.length === 0) continue;
      // Znalezisko A: wymuszony discard całości bez decyzji — i od razu
      // następny przeciwnik (przy samych auto pętla kończy efekt bez zawieszenia).
      if (shouldAutoDiscard({ count: Math.min(effect.amount ?? 1, handIds.length), candidateIds: handIds })) {
        discardCardsForced(state, {
          playerId: opp.id, cardIds: [...handIds], purpose: 'effect',
          sourceCardId: sourceObject.cardId ?? null, restorePriorityTo: state.turn.priorityPlayerId,
        });
        continue;
      }
      // Gra jest 1v1 (jeden przeciwnik → jedna decyzja). TRYB SPOZA ZAKRESU:
      // przy >2 graczach trzeba by kolejkować decyzje kolejnych przeciwników
      // (CR 101.4 — kolejność APNAP), zamiast kończyć na pierwszej.
      state.pendingDiscardChoice = {
        playerId: opp.id,
        count: Math.min(effect.amount ?? 1, handIds.length),
        handIds,
        purpose: 'effect',
        sourceCardId: sourceObject.cardId ?? null,
        restorePriorityTo: state.turn.priorityPlayerId,
      };
      state.turn.priorityPlayerId = opp.id;
      state.events.push(event('discard_choice_required', {
        playerId: opp.id, count: Math.min(effect.amount ?? 1, handIds.length), cardIds: [...handIds],
        purpose: 'effect', sourceCardId: sourceObject.cardId ?? null,
      }));
      return true;
    }
    return;
  }
  // Index (APC): sorcery — look at top 5, put back any order
  if (effect.type === 'index_look') {
    const controllerId = sourceObject.controllerId;
    const topIds = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === controllerId).slice(0, 5);
    if (topIds.length === 0) return;
    state.pendingIndex = {
      playerId: controllerId,
      sourceCardId: sourceObject?.cardId ?? null,
      objectIds: [...topIds],
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('index_started', { playerId: controllerId, count: topIds.length, cardIds: topIds.map((id) => state.objects.get(id)?.cardId).filter(Boolean), sourceCardId: sourceObject?.cardId ?? null }));
    return true;
  }

  // Gurmag Drowner (DTK): „When this creature exploits a creature, look at
  // the top four cards of your library. Put one of them into your hand and
  // the rest into your graveyard." — look top N, wybierz JEDNĄ do ręki,
  // reszta do grobu. Blokująca decyzja jak scry/surveil (pendingLookTopN).
  /**
   * Uwaga C2 właściciela z testów (2026-09-19): rozstrzygnięcie „put one of
   * them into your hand” przy dokładnie JEDNEJ odsłoniętej karcie — wybór jest
   * wymuszony, więc silnik wykonuje go sam (L144: decyzja z jedną opcją to nie
   * decyzja; L138: ścieżka bez decyzji nie zgłasza blokady). Zdarzenia lustrzą
   * ręczną ścieżkę resolve_look_top_choice (game-state.js), żeby log/opis
   * dostały ten sam kształt (L6/L41).
   */
  function takeSingleLookedCardToHand(oneState, playerId, objectId, restTo) {
    const handId = `hand-${oneState.objectSequence++}`;
    const movedHand = moveObjectDirectly(oneState, objectId, 'hand', handId);
    oneState.events.push(event('object_moved', { fromId: objectId, object: movedHand, fromZone: 'library', toZone: 'hand', looked: true }));
    oneState.events.push(event('look_top_resolved', {
      playerId, count: 1, pickId: objectId, pickCardId: movedHand.cardId, restTo,
    }));
  }

  // Batch60/9 (Clone Shell, SOM): lustro takeSingleLookedCardToHand dla
  // wariantu imprint (L144 — jedna karta = brak wyboru). Wygnanie ZAKRYTE
  // + wiązanie ze źródłem (CR 400.7, wzorzec Pyxis); pickCardId: null, bo
  // tożsamość wygnanej zakrytej nie jest publiczna.
  function exileSingleLookedCardFaceDown(oneState, playerId, objectId, sourceObject) {
    const exileId = `exile-${oneState.objectSequence++}`;
    const movedExile = moveObjectDirectly(oneState, objectId, 'exile', exileId, { exiledBy: sourceObject?.cardId ?? null });
    oneState.objects.set(exileId, Object.freeze({ ...movedExile, faceDown: true }));
    // Źródło mogło opuścić pole bitwy w odpowiedzi na trigger — wtedy
    // wygnana karta zostaje sierotą (poprawnie: dies NOWEGO obiektu jej
    // nie widzi, CR 400.7).
    const src = oneState.objects.get(sourceObject?.id ?? '');
    if (src) {
      oneState.objects.set(src.id, Object.freeze({ ...src, exiledCardIds: [...(src.exiledCardIds ?? []), exileId] }));
    }
    oneState.events.push(event('object_exiled', {
      fromId: objectId, objectId: exileId, object: oneState.objects.get(exileId),
      playerId, faceDown: true,
    }));
    oneState.events.push(event('look_top_resolved', {
      playerId, count: 1, pickId: objectId, pickCardId: null, restTo: 'library_bottom',
      pickTo: 'exile_face_down_linked',
    }));
  }

  if (effect.type === 'look_top_put_one_hand_rest_bottom') {
    // M177/E (Merchant's Dockhand): „Look at the top X cards… Put one of
    // them into your hand and the rest on the bottom of your library in any
    // order.” — X z kosztu (context.xValue); reszta na SPÓD (pendingLookTopN
    // z restTo, opcjonalna kolejność bottomOrder na komendzie — jak scry).
    const controllerId = sourceObject.controllerId;
    const n = effect.amount === 'x' ? (context?.xValue ?? 0) : (effect.amount ?? 1);
    const topIds = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === controllerId).slice(0, n);
    if (topIds.length === 0) return;
    // Uwaga C2 właściciela z testów (2026-09-19, Merchant's Dockhand): przy
    // JEDNEJ odsłanianej karcie „put one of them into your hand” nie zostawia
    // wyboru — L144: decyzja z jedną opcją to nie decyzja, silnik rozstrzyga
    // sam w chwili kolejkowania (bez pending i bez modala; klik „Dalej” nie
    // może pozbawić gracza jedynej karty, bo byłoby to sprzeczne z efektem).
    if (topIds.length === 1) {
      takeSingleLookedCardToHand(state, controllerId, topIds[0], 'library_bottom');
      return;
    }
    state.pendingLookTopN = {
      playerId: controllerId,
      objectIds: [...topIds],
      restTo: 'library_bottom',
      restorePriorityTo: state.turn.priorityPlayerId,
      // Pętla jakości (Żywy Tester, tarkir-wur vs innistrad-brg, seed 316):
      // źródło decyzji (permanent na polu bitwy — informacja publiczna) dla
      // tytułu modala, jak pendingManifestDread (M251/B) i pendingSatyrLook
      // (M240/B) — bez nazw w warstwie opisu (ADR 0002).
      sourceCardId: sourceObject?.cardId ?? null,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('look_top_started', {
      playerId: controllerId, count: topIds.length,
      cardIds: topIds.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
    }));
    return true;
  }
  if (effect.type === 'look_top_exile_one_face_down_rest_bottom') {
    // Batch60/9 (Clone Shell, SOM): „look at the top four cards of your
    // library, exile one face down, then put the rest on the bottom of your
    // library in any order.” Wariant rodziny pendingLookTopN z pickTo
    // (Gurmag Drowner/Dockhand biorą wybraną do ręki; tu idzie do wygnania
    // ZAKRYTA i WIĄŻE SIĘ ze źródłem — CR 400.7, wzorzec Pyxis).
    // Wybór jest OBOWIĄZKOWY (ruling WotC 2020-08-07: musisz wygnać 1 nawet
    // nie-stwora) — bramka odrzuca pick spoza objectIds, w tym null, a oferta
    // nie zawiera rezygnacji.
    const controllerId = sourceObject.controllerId;
    const n = effect.amount ?? 4;
    const topIds = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === controllerId).slice(0, n);
    if (topIds.length === 0) return;
    // L144 (jak Dockhand/C2): jedna karta = brak wyboru, silnik wygania sam.
    if (topIds.length === 1) {
      exileSingleLookedCardFaceDown(state, controllerId, topIds[0], sourceObject);
      return;
    }
    state.pendingLookTopN = {
      playerId: controllerId,
      objectIds: [...topIds],
      restTo: 'library_bottom',
      // pickTo: wybrana karta idzie do wygnania zakryta + wiąże się ze
      // źródłem (sourceId) — bramka resolve_look_top_choice wykonuje wariant.
      pickTo: 'exile_face_down_linked',
      sourceId: sourceObject.id,
      sourceCardId: sourceObject?.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('look_top_started', {
      playerId: controllerId, count: topIds.length,
      cardIds: topIds.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
    }));
    return true;
  }
  // Manifest Dread (DSK, CR 701.62a — manifest dread to osobne keyword
  // action; samo zakrycie robi manifest z 701.40): „Look at the top two cards of your library.
  // Put one onto the battlefield face down as a 2/2 creature and the other into
  // your graveyard." Blokująca decyzja kontrolera (pendingManifestDread,
  // resolve_manifest_dread). Generyczne (ADR 0002) — bez nazw kart.
  // Manifest dread to osobne keyword ACTION: CR 701.62a (sam mechanizm
  // manifestuje przez 701.40).
  if (effect.type === 'manifest_dread') {
    const controllerId = sourceObject.controllerId;
    const topIds = state.zones.library
      .filter((id) => state.objects.get(id)?.controllerId === controllerId)
      .slice(0, 2);
    if (topIds.length === 0) {
      // Ruling DSK 2024-09-20: „In circumstances where you are instructed to
      // manifest dread but can't perform some or all of the steps …, these
      // abilities will still trigger." Manifest dread SAM jest zdarzeniem —
      // emitujemy je także wtedy, gdy nie ma czego manifestować (żadnej karty
      // nie ma w grobie „this way", więc lista jest pusta).
      state.events.push(event('manifest_dread_resolved', {
        playerId: controllerId, pickId: null, graveyardIds: [],
      }));
      return;
    }
    if (topIds.length === 1) {
      // Tylko jedna karta w bibliotece: manifest dread bez wyboru (CR 701.62a
      // — „as many as possible"), nic do grobu.
      // M335 (Żywy Tester, talia audytowa 2026-09-07, seed 4001): TEJ ścieżki
      // NIE wolno oznaczać jako blokującej. Truthy zwrot z tego efektu znaczy dla
      // rozstrzygacza „czar czeka na decyzję" (spells.js: `if (blocked)
      // state.pendingSpell = { stackId, effects: reszta }`), a tu decyzji nie ma
      // żadnej — czar zostawał na stosie z `pendingSpell.effects: []` na zawsze.
      // Zmierzone: po takim rzucie stos nie pustoszeje, karta nie trafia do
      // grobu, a każde kolejne `pass_priority` daje „Błąd wewnętrzny stołu:
      // Pending spell odwołuje się do nieistniejącego czaru" i partia wisi
      // (detektor [rules] Żywego Testera to złapał). Gałąź zerowa robi to
      // poprawnie (`return;`) — ujednolicone.
      manifestCardFaceDown(state, topIds[0], controllerId);
      // Jedna karta = brak wyboru i brak karty do grobu, ale samo manifest dread
      // JEST faktem (ruling DSK 2024-09-20 — patrz gałąź pustej biblioteki).
      state.events.push(event('manifest_dread_resolved', {
        playerId: controllerId, pickId: topIds[0], graveyardIds: [],
      }));
      return;
    }
    state.pendingManifestDread = {
      playerId: controllerId,
      objectIds: [...topIds],
      restorePriorityTo: state.turn.priorityPlayerId,
      // M251/B (audyt Żywym Testerem): źródło decyzji jak u pendingSatyrLook
      // (M240/B) — rozstrzygany czar leży na stosie, czyli jest informacją
      // PUBLICZNĄ; stół nazywa nim tytuł modala (klasa M162/C, ADR 0002).
      sourceCardId: sourceObject?.cardId ?? null,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('manifest_dread_required', {
      playerId: controllerId,
      // B5 (audyt stołu 2026-09-09, G1): źródło decyzji — log nazywa nim
      // wpis (klasa M162/C, ADR 0002), zamiast drukować „manifest dread".
      sourceCardId: sourceObject?.cardId ?? null,
      objectIds: [...topIds],
      cardIds: topIds.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
    }));
    return true;
  }
  if (effect.type === 'look_top_put_one_hand_rest_grave') {
    const controllerId = sourceObject.controllerId;
    const n = effect.amount ?? 4;
    const topIds = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === controllerId).slice(0, n);
    if (topIds.length === 0) return;
    // Uwaga C2 (jak w wariancie spód-biblioteki): jedna karta = brak wyboru.
    if (topIds.length === 1) {
      takeSingleLookedCardToHand(state, controllerId, topIds[0], 'graveyard');
      return;
    }
    state.pendingLookTopN = {
      playerId: controllerId,
      objectIds: [...topIds],
      restorePriorityTo: state.turn.priorityPlayerId,
      // Pętla jakości: źródło decyzji dla tytułu modala (permanent na polu
      // bitwy — informacja publiczna); ten sam wzorzec co M251/B i M240/B.
      sourceCardId: sourceObject?.cardId ?? null,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('look_top_started', {
      playerId: controllerId, count: topIds.length,
      cardIds: topIds.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
    }));
    return true;
  }
  // Satyr Wayfinder (M15): „When this creature enters, reveal the top four
  // cards of your library. You may put a land card from among them into your
  // hand. Put the rest into your graveyard.” — blokująca decyzja kontrolera:
  // może wybrać LĄD z odsłoniętych do ręki (lub zrezygnować — „you may”);
  // reszta (i te bez wyboru) idzie do grobu. Nowy pendingSatyrLook.
  // M354: rodzina „odsłoń wierzch, weź kartę z FILTRA, resztę połóż w strefie”.
  // Deskryptor niesie filtr (`pickTypes`), cel reszty (`restTo`) i sposób jej
  // ułożenia (`restOrder`) — bez gałęzi po nazwie karty (ADR 0002):
  //   • reveal_top_pick_land_rest_grave  — Satyr Wayfinder, Blanchwood Prowler:
  //     ląd do ręki, reszta do grobu (domyślne wartości pól niosą ten wariant);
  //   • reveal_top_pick_card_rest_bottom — Brightwood Tracker: karta-stwór do
  //     ręki, reszta NA SPÓD biblioteki w kolejności LOSOWEJ.
  if (effect.type === 'reveal_top_pick_land_rest_grave' || effect.type === 'reveal_top_pick_card_rest_bottom') {
    const controllerId = sourceObject.controllerId;
    const n = effect.amount ?? 4;
    const pickTypes = effect.pickTypes ?? ['Land'];
    const restTo = effect.restTo ?? 'graveyard';
    const restOrder = effect.restOrder ?? 'preserve';
    const topIds = state.zones.library.filter((id) => state.objects.get(id)?.controllerId === controllerId).slice(0, n);
    // Batch 44 (Blanchwood Prowler): „mill three... You may put a land card
    // from among the cards milled this way into your hand. If you don't, put
    // a +1/+1 counter on this creature." — counterIfNone: gdy landa nie
    // wzięto (rezygnacja ALBO brak landa wśród kart), źródło dostaje licznik.
    // Bez landów decyzji nie ma: karty idą do grobu, licznik od razu.
    if (topIds.length === 0) {
      if (effect.counterIfNone && sourceObject.zone === 'battlefield' && sourceObject.kind === 'creature') {
        addCounter(state, sourceObject.id, '+1/+1', 1);
      }
      return;
    }
    const pickIds = topIds.filter((id) => {
      const o = state.objects.get(id);
      if (!o) return false;
      const types = o.types ?? [];
      // `kind` to ta sama informacja w innej postaci (land/creature/artifact) —
      // akceptujemy oba źródła, jak dotychczasowa bramka lądów.
      return pickTypes.some((t) => types.includes(t) || (o.kind ?? '') === t.toLowerCase());
    });
    if (effect.counterIfNone && pickIds.length === 0) {
      for (const id of topIds) {
        const graveId = `grave-${state.objectSequence++}`;
        const movedGrave = moveObjectDirectly(state, id, 'graveyard', graveId);
        state.events.push(event('object_moved', { fromId: id, object: movedGrave, fromZone: 'library', toZone: 'graveyard', milled: true }));
      }
      const src = state.objects.get(sourceObject.id);
      if (src && src.zone === 'battlefield' && src.kind === 'creature') {
        addCounter(state, sourceObject.id, '+1/+1', 1);
      }
      return;
    }
    state.pendingSatyrLook = {
      playerId: controllerId,
      objectIds: [...topIds],
      // `pickIds` = karty z odsłoniętych, które wolno wziąć (filtr typu).
      // Rodzina nazywa się historycznie „satyrLook” (pierwsza karta z tą
      // decyzją), ale obsługuje też Brightwood Tracker — pole jest wspólne.
      pickIds: [...pickIds],
      pickTypes: [...pickTypes],
      restTo,
      restOrder,
      // M240/B (zgłoszenie): tytuł decyzji nazywa ŹRÓDŁO (karta na polu
      // bitwy — informacja publiczna). Bez tego modal mówił „Wybierz:
      // Wariant (N opcji)” — gracz nie wiedział, jakiej to karty decyzja.
      sourceCardId: sourceObject.cardId ?? null,
      ...(effect.counterIfNone ? { counterIfNoneSourceId: sourceObject.id } : {}),
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = controllerId;
    state.events.push(event('satyr_look_started', {
      playerId: controllerId, count: topIds.length,
      // Logi i modal nazywają to, co wolno wziąć, oraz miejsce reszty —
      // warstwa opisu nie zgaduje ich z nazwy karty (L6, ADR 0002).
      pickCount: pickIds.length,
      pickTypes: [...pickTypes],
      restTo, restOrder,
      cardIds: topIds.map((id) => state.objects.get(id)?.cardId).filter(Boolean),
    }));
    return true;
  }

  // Civilized Scholar (ISD): „{T}: Draw a card, then discard a card. If a
  // creature card is discarded this way, untap this creature, then transform
  // it." — draw 1, potem blokująca decyzja odrzucenia (CR 701.9b — wybór
  // odrzucającego). Po odrzuceniu karty-stwora resolve_discard_choice wykonuje
  // untap + transform źródła (pole onCreatureDiscard w pendingDiscardChoice).
  if (effect.type === 'draw_then_discard') {
    // Liczba odrzuceń: jawny `discardCount`, a gdy go brak — tyle, ile dobrano
    // (Oracle wiąże oba w jednej instrukcji: „Draw a card, then discard a
    // card"). Jawny count istnieje dla par o INNEJ liczbie — Izzet Charm
    // (Batch 61/174: dobierz 2, odrzuć 2; ruling WotC 2020-08-07: dobranie
    // i odrzucenie dzieją się w całości w trakcie rozstrzygania, bez okien).
    const discardCount = effect.discardCount ?? effect.amount ?? 1;
    drawPlayerCards(state, sourceObject.controllerId, effect.amount ?? 1, 'effect');
    const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === sourceObject.controllerId);
    if (handIds.length === 0) return;
    // Znalezisko A: ręka nie większa niż liczba odrzuceń = bez decyzji
    // (efekt kontynuuje); inaczej blokująca decyzja o pełnym wyborze.
    if (shouldAutoDiscard({ count: discardCount, candidateIds: handIds })) {
      discardCardsForced(state, {
        playerId: sourceObject.controllerId, cardIds: [...handIds], purpose: 'effect',
        sourceCardId: sourceObject.cardId ?? null, restorePriorityTo: state.turn.priorityPlayerId,
        onCreatureDiscard: effect.transformOnCreatureDiscard
          ? { sourceId: sourceObject.id, untap: true, transform: true }
          : null,
      });
      return;
    }
    state.pendingDiscardChoice = {
      playerId: sourceObject.controllerId,
      count: discardCount,
      handIds,
      purpose: 'effect',
      sourceCardId: sourceObject.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
      // Po odrzuceniu karty-stwora: odkręć i przemień źródło (Civilized Scholar).
      onCreatureDiscard: effect.transformOnCreatureDiscard
        ? { sourceId: sourceObject.id, untap: true, transform: true }
        : null,
    };
    state.turn.priorityPlayerId = sourceObject.controllerId;
    state.events.push(event('discard_choice_required', {
      playerId: sourceObject.controllerId, count: discardCount, cardIds: [...handIds],
      purpose: 'effect', sourceCardId: sourceObject.cardId ?? null,
    }));
    return true;
  }
  // Force Away (KTK): „Ferocious — If you control a creature with power 4 or
  // greater, you may draw a card. If you do, discard a card." Warunek i decyzja
  // przy ROZSTRZYGANIU czaru (plansza mogła się zmienić na stosie). Efekt
  // kolejkuje pendingOptionalDraw (tak/nie); po TAK: draw 1 + discard 1.
  if (effect.type === 'ferocious_draw_discard') {
    const ctrl = sourceObject.controllerId;
    const hasFerocious = [...state.objects.values()].some((o) => o.zone === 'battlefield'
      && o.controllerId === ctrl && o.kind === 'creature' && effectivePower(o, state) >= 4);
    if (!hasFerocious) return;
    state.pendingOptionalDraw = {
      playerId: ctrl,
      sourceCardId: sourceObject.cardId ?? null,
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = ctrl;
    state.events.push(event('optional_draw_required', { playerId: ctrl, sourceCardId: sourceObject?.cardId ?? null }));
    return true;
  }

  // Etherium Abomination — Unearth (CR 702.84a): „{1}{U}{B}: Return this card
  // from your graveyard to the battlefield. It gains haste. Exile it at the
  // beginning of the next end step or if it would leave the battlefield.
  // Unearth only as a sorcery." Podobne do Puppeteer (haste + delayed exile),
  // ale obiekt wraca do WŁAŚCICIELA (nie kontrolera źródła) i niesie flagę
  // unearthExile — moveObjectDirectly wygnuje go zamiast opuścić pole bitwy.
  if (effect.type === 'unearth_return') {
    const sourceObj = state.objects.get(sourceObject.id);
    if (!sourceObj || sourceObj.zone !== 'graveyard' || sourceObj.kind !== 'creature') return;
    const ownerId = sourceObj.ownerId ?? sourceObj.controllerId;
    const riot = riotForEffectEntry(state, sourceObj, effect, sourceObject, targets, context, ownerId);
    if (riot.pending) return true;
    const newId = `permanent-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, sourceObject.id, 'battlefield', newId);
    const keywords = [...new Set([...(moved.keywords ?? []), 'haste'])];
    const permanent = Object.freeze({
      ...moved, controllerId: ownerId, keywords: Object.freeze(keywords),
      summoningSickness: true, unearthExile: true,
    });
    state.objects.set(newId, permanent);
    applyRiotOnEntry(state, newId, riot.choices, sourceObject.id);
    // M273 (błąd #24): liczniki wejścia — ta sama reguła co przy rzucie.
    applyEnterCounters(state, newId);
    state.events.push(event('object_moved', { fromId: sourceObject.id, object: state.objects.get(newId), fromZone: 'graveyard', toZone: 'battlefield', unearth: true }));
    state.delayedTriggers.push({
      type: 'exile_object', objectId: newId, playerId: ownerId,
      // Unearth (CR 702.84a): „Exile it at the beginning of THE NEXT end
      // step" — jak wyżej, najbliższy krok końcowy (M105/B6).
      anyPlayerEndStep: true,
      armedOnTurn: state.turn.number, cardId: permanent.cardId,
      // M262: wygnanie z mechaniki unearth — badge mechaniki, nie karty.
      exiledBy: 'unearth',
    });
    return;
  }
  // Batch 58/B5 (Resurrected Cultist): powrót SOBIE z grobu na pole bitwy —
  // bez celu i bez haste (unearth_return ma własną, szytą na unearth ścieżkę);
  // licznik finality dokłada `effect.finalityCounter`, a wygnanie przy śmierci
  // robi wspólny `deathZoneFor` (CR 122.1h).
  if (effect.type === 'return_source_from_graveyard') {
    const sourceObj = state.objects.get(sourceObject.id);
    if (!sourceObj || sourceObj.zone !== 'graveyard') return;
    const ownerId = sourceObj.ownerId ?? sourceObj.controllerId;
    const riot = riotForEffectEntry(state, sourceObj, effect, sourceObject, targets, context, ownerId);
    if (riot.pending) return true;
    const newId = `permanent-${state.objectSequence++}`;
    const moved = moveObjectDirectly(state, sourceObject.id, 'battlefield', newId);
    const permanent = Object.freeze({
      ...moved, controllerId: ownerId, summoningSickness: true,
    });
    state.objects.set(newId, permanent);
    applyRiotOnEntry(state, newId, riot.choices, sourceObject.id);
    // M273 (błąd #24): liczniki wejścia — ta sama reguła co przy rzucie.
    applyEnterCounters(state, newId);
    if (effect.finalityCounter) addCounter(state, newId, 'finality', 1);
    state.events.push(event('object_moved', {
      fromId: sourceObject.id, object: state.objects.get(newId), fromZone: 'graveyard', toZone: 'battlefield',
    }));
    return;
  }
  // M109 (Nightsnare): „Target opponent reveals their hand. You may choose
  // a nonland card from it. If you do, that player discards that card.
  // If you don't, that player discards two cards." Reveal + decyzja
  // RZUCAJĄCEGO (chooserId) o karcie z CUDZEJ ręki; rezygnacja przełącza
  // na zwykłe odrzucenie dwóch kart wybieranych przez właściciela ręki
  // (CR 701.9b — odrzuca ten, kto odrzuca).
  if (effect.type === 'reveal_hand_choose_discard') {
    const targetId = targets[0];
    if (!state.players.some((p) => p.id === targetId)) return;
    const handIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === targetId);
    if (handIds.length === 0) return; // pusta ręka — nic do odsłonięcia i odrzucenia
    state.events.push(event('hand_revealed', {
      playerId: targetId, cardIds: [...handIds],
      cardNames: handIds.map((id) => state.objects.get(id)?.cardId ?? null),
      sourceCardId: sourceObject.cardId ?? null, revealedToId: sourceObject.controllerId,
    }));
    // Batch 47 (Divest, 2XM): Oracle zawęża wybór do „an artifact or creature
    // card". Dotąd filtr był ZASZYTY na „nonland" (Toll of the Invasion), więc
    // Divest wybierałby też instanty i enchantmenty. Filtr jest teraz
    // deskryptorem karty (ADR 0002 — reguła w danych, nie w kodzie):
    // `filter.anyTypes` = karta musi mieć CO NAJMNIEJ JEDEN z tych typów.
    // Bez filtra zachowanie zostaje jak dotąd (dowolna karta nielandowa).
    const anyTypes = effect.filter?.anyTypes ?? null;
    const nonland = handIds.filter((id) => {
      const o = state.objects.get(id);
      if (!o) return false;
      if (anyTypes) return anyTypes.some((type) => (o.types ?? []).includes(type));
      return o.kind !== 'land' && !(o.types ?? []).includes('Land');
    });
    const declineAmount = effect.declineAmount ?? 2;
    // M174/B (Toll of the Invasion, WAR): „You choose a nonland card from
    // it. That player discards that card." — wybór OBOWIĄZKOWY (bez opcji
    // rezygnacji); brak kart nieladowych = nikt nic nie odrzuca (Oracle),
    // a nie kara declineAmount (to wariant Nightsnare „If you don't").
    const mandatory = effect.mandatory === true;
    const restorePriorityTo = state.turn.priorityPlayerId;
    if (nonland.length === 0 && mandatory) return;
    if (nonland.length === 0) {
      // „If you don't" bez możliwości wyboru: od razu odrzucenie N kart
      // przez właściciela ręki (bez pustej oferty dla rzucającego).
      const count = Math.min(declineAmount, handIds.length);
      // Znalezisko A: właściciel z dokładnie tyloma kartami nie wybiera.
      if (shouldAutoDiscard({ count, candidateIds: handIds })) {
        discardCardsForced(state, {
          playerId: targetId, cardIds: [...handIds], purpose: 'effect',
          sourceCardId: sourceObject.cardId ?? null, restorePriorityTo,
        });
        return;
      }
      state.pendingDiscardChoice = {
        playerId: targetId, count, handIds, purpose: 'effect',
        sourceCardId: sourceObject.cardId ?? null, restorePriorityTo,
      };
      state.turn.priorityPlayerId = targetId;
      state.events.push(event('discard_choice_required', {
        playerId: targetId, count, cardIds: [...handIds],
        purpose: 'effect', sourceCardId: sourceObject.cardId ?? null,
      }));
      return true;
    }
    // Znalezisko A: wybór OBOWIĄZKOWY z 1 kandydata to brak wyboru
    // (przy allowDecline rezygnacja jest opcją — decyzja zostaje).
    if (shouldAutoDiscard({ count: 1, candidateIds: nonland, allowDecline: !mandatory })) {
      discardCardsForced(state, {
        playerId: targetId, cardIds: [...nonland], purpose: 'effect',
        sourceCardId: sourceObject.cardId ?? null, restorePriorityTo,
      });
      return;
    }
    state.pendingDiscardChoice = {
      playerId: targetId,
      // Decyzję podejmuje KTO INNY niż odrzucający — stąd osobne pole.
      chooserId: sourceObject.controllerId,
      count: 1,
      handIds: nonland,
      allowDecline: !mandatory,
      ...(mandatory ? {} : { declineAmount }),
      purpose: 'effect',
      sourceCardId: sourceObject.cardId ?? null,
      restorePriorityTo,
    };
    state.turn.priorityPlayerId = sourceObject.controllerId;
    state.events.push(event('discard_choice_required', {
      playerId: targetId, chooserId: sourceObject.controllerId, count: 1,
      cardIds: [...nonland], allowDecline: !mandatory,
      ...(mandatory ? {} : { declineAmount }),
      purpose: 'effect', sourceCardId: sourceObject.cardId ?? null,
    }));
    return true;
  }
  // Dreams of Steel and Oil (BRO): „Target opponent reveals their hand. You
  // choose an artifact or creature card from it, then choose an artifact or
  // creature card from their graveyard. Exile the chosen cards." — reveal +
  // DWIE sekwencyjne decyzje gracza (ręka, potem grób); exile obu.
  if (effect.type === 'reveal_hand_choose_exile') {
    const targetId = targets[0];
    if (!state.players.some((p) => p.id === targetId)) return;
    const handIds = state.zones.hand.filter((id) => {
      const o = state.objects.get(id);
      return o && o.controllerId === targetId && (o.kind === 'creature' || (o.types ?? []).includes('Artifact'));
    });
    const graveIds = state.zones.graveyard.filter((id) => {
      const o = state.objects.get(id);
      return o && o.controllerId === targetId && (o.kind === 'creature' || (o.types ?? []).includes('Artifact'));
    });
    if (handIds.length === 0 && graveIds.length === 0) return; // fizzle części — nic do wyboru
    state.pendingRevealExile = {
      playerId: sourceObject.controllerId,
      opponentId: targetId,
      cardId: sourceObject?.cardId ?? null, // M201/F: źródło do opisów
      handIds,
      graveIds,
      chosenHand: null,
      chosenGrave: null,
      // M69: etap decyzji — 'hand' → 'grave' (chosenHand=null oznacza „brak
      // wyboru", nie „nie wybrano"; bez etapu pętla przy pustej ręce).
      stage: 'hand',
      restorePriorityTo: state.turn.priorityPlayerId,
    };
    state.turn.priorityPlayerId = sourceObject.controllerId;
    state.events.push(event('reveal_exile_required', {
      playerId: sourceObject.controllerId, opponentId: targetId,
      handCardIds: handIds, graveCardIds: graveIds,
      // M201/F (ta sama klasa co springbloom): opis nazywa ŹRÓDŁO z danych,
      // nie zaszytą w kodzie nazwę karty.
      cardId: sourceObject?.cardId ?? null,
    }));
    return true;
  }

  if (effect.type === 'set_base_pt_until_end_of_turn') {
    const targetId = targets[0];
    if (!targetId) return;
    const object = state.objects.get(targetId);
    if (!object || object.zone !== 'battlefield' || object.kind !== 'creature') return;
    const newPower = effect.power ?? 4;
    const newToughness = effect.toughness ?? 4;
    // D4b (CR 613.4b + 613.7b): efekt warstwy 7b ze znacznikiem czasu —
    // porządkuje go względem animacji ustawiających P/T (`layeredBaseStat`).
    state.objects.set(targetId, Object.freeze({
      ...object, tempBasePT: Object.freeze({ power: newPower, toughness: newToughness, ts: nextTimestamp(state) }),
    }));
    // M138/Z4 (audyt Żywym Testerem, L24): skutek bez zdarzenia jest dla reszty
    // systemu NIEWIDZIALNY — a `resolveTrigger` uznaje „0 nowych zdarzeń” za
    // „trigger bez efektu” i pisze graczowi „nic się nie wydarzyło (zerowy
    // wynik)”. Voice of the Vermin realnie ustawił bazowe 4/4 (Giant Spider
    // 1/3 → 3/3), a log twierdził, że nic z tego nie wyszło. Cisza nie tylko
    // ukrywała skutek, ale produkowała AKTYWNIE fałszywy komunikat.
    state.events.push(event('stats_modified', {
      objectId: targetId, cardId: object.cardId,
      basePower: newPower, baseToughness: newToughness, untilEndOfTurn: true,
    }));
    return;
  }
  // Jolrael, Mwonvuli Recluse (MKC): „Until end of turn, creatures you
  // control have base power and toughness X/X, where X is the number of cards
  // in your hand." Masowa wersja set_base_pt_until_end_of_turn — tempBasePT na
  // każdym stworze kontrolera źródła (czyszczone w cleanup, jak pojedyncze).
  // X liczony przy rozstrzygnięciu (CR 608.2g) z liczby kart w ręce.
  if (effect.type === 'set_base_pt_creatures_you_control') {
    const x = (effect.power === 'hand_size')
      ? state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === sourceObject.controllerId).length
      : (effect.power ?? 0);
    // Zdarzenie PER STWÓR (jak pojedynczy set_base_pt_until_end_of_turn):
    // stats_modified z basePower/baseToughness — konsument logu opisuje
    // „X staje się X/X do końca tury". Masowy wariant nie używa
    // mass_stats_modified (ten niesie modyfikatory +X/+Y, nie bazę).
    // D4b (CR 613.7b): JEDEN efekt = jeden znacznik dla wszystkich stworów.
    const ts = nextTimestamp(state);
    for (const object of [...state.objects.values()]) {
      if (object.zone !== 'battlefield' || object.controllerId !== sourceObject.controllerId || object.kind !== 'creature') continue;
      state.objects.set(object.id, Object.freeze({
        ...object, tempBasePT: Object.freeze({ power: x, toughness: x, ts }),
      }));
      state.events.push(event('stats_modified', {
        objectId: object.id, cardId: object.cardId,
        basePower: x, baseToughness: x, untilEndOfTurn: true,
      }));
    }
    return;
  }
  if (effect.type === 'set_saddled') {
    const object = state.objects.get(sourceObject.id);
    if (!object || object.zone !== 'battlefield') return;
    state.objects.set(object.id, Object.freeze({ ...object, saddled: true }));
    state.events.push(event('keyword_granted', { objectId: object.id, cardId: object.cardId, keywords: ['saddled'] }));
    return;
  }
  // `must_block_enchanted` (Seton's Desire — Threshold) NIE MA tu gałęzi:
  // to deskryptor efektu CIĄGŁEGO zdolności statycznej, czytany przy każdej
  // deklaracji bloków (`combat.mustBlockHostCounts`). Audyt PR #185 (F-1):
  // poprzednio stała tu gałąź stawiająca flagę `mustBlockEnchanted` na AURZE,
  // której nie czytał żaden konsument (grep: jedno trafienie — producent), więc
  // wymóg z Oracle nie istniał (pusty blob `declare_blockers` dawał ok=true).
  // Zdolność statyczna nie wchodzi na stos, więc `applyEffect` jej nie dostaje.
    throw new Error(`Nieznany typ efektu: ${effect.type}`);
}
