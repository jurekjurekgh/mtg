import { shuffle } from './shuffle.js';
import { addObject } from './game-state.js';

/**
 * Tworzy deterministyczną bibliotekę z listy identyfikatorów kart.
 * Dane karty pozostają poza engine; engine przechowuje tylko instancje.
 */
export function createDeck({ cardIds, ownerId, prefix = ownerId }) {
  if (!Array.isArray(cardIds) || !ownerId) throw new TypeError('Talia wymaga cardIds i ownerId');
  return cardIds.map((cardId, index) => ({
    instanceId: `${prefix}-instance-${index}`,
    objectId: `${prefix}-library-${index}`,
    cardId,
    ownerId,
  }));
}

export function installDeck(state, deck, { seed }) {
  if (!Array.isArray(deck) || !Number.isInteger(seed)) throw new TypeError('Instalacja talii wymaga talii i seeda');
  const shuffled = shuffle(deck, seed);
  for (const card of shuffled) {
    if (card.ownerId === undefined) throw new TypeError('Egzemplarz talii wymaga ownerId');
    // Opcjonalne statystyki (kind/power/toughness/manaCost/spell) dostarcza
    // warstwa kart; engine pozostaje ślepy na registry i definicje.
    // Lista pól MUSI pokrywać wszystkie deskryptory przenoszone na obiekt
    // (types, entersTapped, bestow…) — pominięty deskryptor po cichu
    // znikałby w prawdziwych partiach (regresja znaleziona przy bestow).
    addObject(state, {
      id: card.objectId,
      instanceId: card.instanceId,
      cardId: card.cardId,
      controllerId: card.ownerId,
      zone: 'library',
      kind: card.kind,
      power: card.power,
      toughness: card.toughness,
      manaCost: card.manaCost,
      spell: card.spell,
      abilities: card.abilities,
      // Nazwa karty z definicji (prawo legend CR 704.5j — porównanie po
      // nazwach, nie id kart); deskryptor przechodzi jak types/colors.
      cardName: card.cardName,
      morph: card.morph,
      plot: card.plot,
      plotted: card.plotted,

      entersWithCounters: card.entersWithCounters,
      entersWithCountersIf: card.entersWithCountersIf ?? null,
      keywords: card.keywords,
      subtypes: card.subtypes,
      transformTo: card.transformTo,
      // M257/K5 (L21 — deskryptor ginie w łańcuchu): twarz przednia pary
      // transform — engine resetuje na nią DFC przy opuszczeniu pola bitwy
      // (CR 712.6a). Pominięcie = mechanika martwa w prawdziwych partiach.
      frontFaceId: card.frontFaceId ?? null,
      // Batch 77/E6 (L21/H3): cechy obu twarzy karty modalnej (CR 712.3).
      modalFaces: card.modalFaces ?? null,
      types: card.types,
      entersTapped: card.entersTapped,
      // Wydrukowany zakaz blokowania (CR 509.1a, Bog Hoodlums): materializacja
      // kładzie go na egzemplarzu talii, więc ta jawna lista musi go przenieść
      // na obiekt biblioteki — inaczej w PRAWDZIWEJ partii karta blokowałaby
      // (helpery testowe robia `...gameObjectDataOf`, wiec tego nie widza — L21).
      cantBlockPrinted: card.cantBlockPrinted ?? false,
      entersTappedCondition: card.entersTappedCondition,
      bestow: card.bestow,
      aura: card.aura,
      equipment: card.equipment,
      backup: card.backup,
      devour: card.devour,
      endure: card.endure,
      // M379 (ODZNAKA, L21/M258 — ta sama klasa co echo/surge/warp/madness):
      // offspring (Rust-Shield Rampager, CR 702.175a) był JEDYNYM
      // deskryptorem, który ginął w tej jawnej liście pól. `createCardDeck`
      // kładł go na wpisie talii, `gameObjectDataOf` niósł go do helperów
      // testowych — a obiekt gry w PRAWDZIWEJ partii miał
      // `offspring === null`, więc:
      //  • oferta `cast_permanent { offspring: true }` (game-state.js ~7756,
      //    bramka `if (object.offspring)`) nie istniała — gracz nie mógł
      //    zapłacić dodatkowego {2} (CR 702.175a, „You may pay an additional
      //    [cost] as you cast this spell"),
      //  • ETB-trigger `create_offspring_token` nie miał czego skopiować,
      //    więc 1/1 token-kopia nigdy nie powstawał.
      // Wszystkie istniejące testy offspring (real-cards-batch53) budowały
      // obiekt przez `...gameObjectDataOf(def)`, czyli obok tej ścieżki —
      // dlatego defekt był niewidoczny (lekcja L21: test MUSI iść realną
      // drogą talii, inaczej mierzy helper, nie grę). Strażnik katalogowy:
      // test/m379-offspring-w-prawdziwej-talii.test.js sprawdza teraz każde
      // pole z `gameObjectDataOf` na WSZYSTKICH 482 wspieranych kartach.
      offspring: card.offspring ?? null,
      colors: card.colors,
      phyrexianManaCost: card.phyrexianManaCost,
      // M113: warunkowa obniżka kosztu permanentu (Academy Journeymage) —
      // deskryptor musi przejść z karty na obiekt biblioteki (lekcja L21).
      costReduction: card.costReduction,
      enchantPlayer: card.enchantPlayer ?? false,
      // M431 (uwaga z gry właściciela 2026-09-25): klauzula »You may choose not
      // to untap« musi dotrzeć do obiektu w PRAWDZIWYCH partiach (strażnik
      // m379 porównuje każde pole `gameObjectDataOf` z tym łańcuchem).
      untapChoice: card.untapChoice ?? false,
      // M146 (L21 — deskryptor ginie po cichu, gdy brak go w łańcuchu):
      // pola mechanik, które createCardDeck kładzie na wpisie talii, muszą
      // dotrzeć do obiektu gry. Pominięcie = mechanika martwa w PRAWDZIWYCH
      // partiach przy zielonych testach (helpery testowe robią `...data`,
      // więc nie łapią dziury). Jwari (enterAsCopy) wchodził jako 0/0 i ginął,
      // Mindstab (suspend) nie oferował zawieszenia.
      enterAsCopy: card.enterAsCopy ?? null,
      suspend: card.suspend ?? null,
      saga: card.saga ?? null,
      station: card.station ?? null,
      adventure: card.adventure ?? null,
      kicker: card.kicker ?? null,
      // CR 702.174 (Gift, M355): deskryptor daru (co dostaje obiecany
      // przeciwnik) musi przetrwać materializację — bez tego cast_spell
      // nie widzi `object.gift` i wariant z obietnicą nie istnieje.
      gift: card.gift ?? null,
      buyback: card.buyback ?? null,
      protectionFromColors: card.protectionFromColors ?? null,
      exploit: card.exploit ?? null,
      bloodthirst: card.bloodthirst ?? null,
      renown: card.renown ?? null,
      treasureAltCost: card.treasureAltCost ?? null,
      additionalCost: card.additionalCost ?? null,
      // M258 (Żywy Tester, L21/M146 — pięć deskryptorów ginących po cichu):
      // echo (Bone Shredder), madness (Revolutionist, Terminal Agony),
      // surge (Jwar Isle Avenger), toxic (Crawling Chorus), warp (Weftblade
      // Enhancer). Helpery testowe robią `...gameObjectDataOf(def)`, więc
      // testy jednostkowe były zielone, a w PRAWDZIWYCH partiach (ta ścieżka)
      // mechaniki były martwe: Chorus bił bez trucizny (obserwowane na żywym
      // stole seed 3004), Bone Shredder nie żądał echo, surge/warp/madness
      // nie oferowały alternatywnych kosztów.
      echo: card.echo ?? null,
      // M259/B7: pipy kolorowe kosztu echa (Bone Shredder {2}{B}) — dotąd
      // echo płacone było wyłącznie kwotą bezbarwną.
      echoColors: card.echoColors ?? null,
      // Audyt PR #89 (F1/L21 — jedyne ginące pole spośród 433 kart): Manor
      // Gate „As this land enters, choose a color" — deskryptor z
      // gameObjectDataOf docierał do wpisu TALII, ale ta jawna lista pól go
      // nie przenosiła, więc w prawdziwej partii ląd wchodził bez decyzji
      // koloru (testy B46 robiły `...gameObjectDataOf`, więc były zielone).
      chooseColor: card.chooseColor ?? null,
      madness: card.madness ?? null,
      // Batch 57/B4 (Delve, CR 702.66): deskryptor statycznej zdolności
      // rzutu (jak kicker/offspring) — bez tego wpisu karta z talii nie ma
      // mechaniki, a testy budujące obiekt przez `...gameObjectDataOf`
      // byłyby zielone (klasa L21).
      delve: card.delve ?? false,
      // Batch 69 (Convoke, CR 702.51): deskryptor — rzut może płacić stworami.
      convoke: card.convoke ?? false,
      // Batch 70 (Improvise, CR 702.126): rzut może płacić tapniętymi artefaktami.
      improvise: card.improvise ?? false,
      // Batch 70 (Magma Pummeler): X w koszcie permanentu (CR 107.3a).
      xCost: card.xCost ?? null,
      surge: card.surge ?? null,
      toxic: card.toxic ?? null,
      // Ward {N} (CR 702.21a, audyt PR #185 F-7): TA lista jest niezależna od
      // `gameObjectDataOf` i od kontraktu `addObject` — pole pominięte w którymkolwiek
      // z tych trzech miejsc ginie po cichu (klasa M379/L21: tak zginęły echo,
      // surge, toxic, warp, madness, chooseColor, offspring). Leonin Lightbringer
      // (Batch 73) miał ward {2} tylko w katalogu, więc mechanika działała
      // z twardego fallbacku w `wardAmountOf`.
      ward: card.ward ?? null,
      warp: card.warp ?? null,
      // Właściciel karty (CR 108.3) — jawny, żeby efekty „gains control of
      // all creatures they own" (Trostani Discordant) działały po zmianach
      // kontroli (reanimacja pod cudzą kontrolą).
      ownerId: card.ownerId,
    });
  }
  return shuffled.map((card) => card.objectId);
}

export function installDecks(state, decks, seed) {
  if (!(decks instanceof Map)) throw new TypeError('Talia gracza musi być Map');
  const installed = new Map();
  for (const [playerId, deck] of decks) {
    installed.set(playerId, installDeck(state, deck, { seed: seed + installed.size }));
  }
  return installed;
}
