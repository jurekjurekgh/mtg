/**
 * Tożsamości obiektów gry. Definicje kart i ich egzemplarze są rozdzielone
 * od obiektów, które istnieją chwilowo w strefach (CR 400.7).
 */

/**
 * Rekord tożsamości definicji karty. Kanoniczną fabryką definicji pozostaje
 * `defineCard` z warstwy kart (cards/registry.js); nazwa jest tu rozróżniona,
 * bo po sklejeniu artefaktu wszystkie moduły dzielą jeden zasięg (build.mjs).
 */
export function defineCardIdentity({ id, name }) {
  if (!id || !name) throw new TypeError('Definicja karty wymaga id i name');
  return Object.freeze({ id, name });
}

export function createCardInstance({ id, cardId, ownerId }) {
  if (!id || !cardId || !ownerId) throw new TypeError('Egzemplarz wymaga id, cardId i ownerId');
  return Object.freeze({ id, cardId, ownerId });
}

/**
 * CR 202.3b (M258): koszt many (proxy MV) KOPII obiektu gry. Permanent z tyłem
 * karty dwustronnej w górę sam nosi koszt przedniej strony (712.6d — transform
 * kosztu nie zmienia), ale jego kopia ma MV 0 („...the mana value of the copy
 * is 0"). Wykrywanie tyłu: cardId ≠ frontFaceId. Jedna reguła dla wszystkich
 * ścieżek kopiowania (token-kopia Cogworka, „enter as copy" Jwari, token_clone
 * Moonlit Meditation — L11/L48: jedna reguła, wiele ścieżek).
 */
export function copyManaValueOf(source) {
  if (!source) return 0;
  if (source.frontFaceId && source.cardId !== source.frontFaceId) return 0;
  return source.manaCost ?? 0;
}

export function createGameObject({ id, instanceId, cardId, controllerId, zone, protectorId = null, kind = 'card', echo = null, echoColors = null, chooseColor = null, power = null, toughness = null, manaCost = 0, spell = null, abilities = [], morph = null, plot = null, plotted = false, plottedAtTurn = null, entersWithCounters = null, entersWithCountersIf = null, keywords = [], subtypes = [], transformTo = null, frontFaceId = null, modalFaces = null, types = [], entersTapped = false, entersTappedCondition = null, untapChoice = false, subtypesBeforeOverride = null, lostKeywordsUntilEOT = null, madness = null, madnessReady = false, bestow = null, aura = null, equipment = null, backup = null, colors = [], phyrexianManaCost = 0, enchantPlayer = false, saga = null, station = null, ownerId = null, devour = null, endure = null, toxic = null, ward = null, exploit = null, treasureAltCost = null, cardName = null, name = null, isToken = false, bloodthirst = null, renown = null, additionalCost = null, kicker = null, offspring = null, gift = null, costReduction = null, adventure = null, buyback = null, protectionFromColors = null, enterAsCopy = null, suspend = null, suspended = false, timeCounters = 0, suspendReady = false, warp = null, warpReady = false, warpedAtTurn = null, surge = null, manifestReady = false, manifestTurnUpCost = null, rebound = null, reboundCast = false, reboundReady = false, delve = false, convoke = false, improvise = false, xCost = null, cantBlockPrinted = false }) {
  if (!id || !instanceId || !cardId || !controllerId || !zone) {
    throw new TypeError('Obiekt gry wymaga id, instanceId, cardId, controllerId i zone');
  }
  return Object.freeze({
    id, instanceId, cardId, controllerId, zone, kind, power, toughness, manaCost, spell, abilities,
    // Rola publiczna bitwy (CR 310.9), nie jej właściciel/kontroler.
    ...(protectorId != null ? { protectorId } : {}),
    // Właściciel obiektu (CR 108.3): gracz, z czyjej talii pochodzi karta;
    // dla tokenów — gracz, pod czyją kontrolą wszedł na pole bitwy. Domyślnie
    // równy kontrolerowi; rozjeżdża się po efektach zmiany kontroli
    // (reanimacja pod cudzą kontrolą). Efekt „each player gains control of
    // all creatures they own" (Trostani Discordant) czyta właśnie to pole.
    // Przechodzi przez zmiany stref (moveObjectDirectly zachowuje ...object).
    ownerId: ownerId ?? controllerId,
    // Nazwa karty z definicji (CR 704.5j — prawo legend porównuje NAZWY, nie
    // id kart, bo dwa wydania tej samej karty mają tę samą nazwę): przechodzi
    // przez warstwę kart jak colors/types (ADR 0002 — engine nie zna
    // registry). Tokeny nie są legendarnymi kartami i niosą pole `name`.
    cardName, name, bloodthirst, renown, additionalCost, buyback, gift,
    // Kicker (CR 702.33, Kor Sanctifiers): opcjonalny dodatkowy koszt rzutu
    // — wariant `kicked` komendy cast_permanent; flaga wasKicked ląduje na
    // permanencie po opłaceniu kosztu.
    // Delve (CR 702.66, Batch 57/B4 — Hooting Mandrills): statyczna zdolność
    // funkcjonująca W TRAKCIE rzucania (nie koszt alternatywny) — obiekt gry
    // musi ją nieść, żeby oferta, walidacja i płatność czytały to samo (L48).
    // Deskryptor idzie jak kicker/offspring: top-level, jawnie w każdej
    // warstwie (L21 — pominięte pole ginie po cichu).
    delve: Boolean(delve),
    // Batch 69 (Convoke, CR 702.51): deskryptor płatności stworami.
    convoke: Boolean(convoke),
    // Improvise (CR 702.126a, batch 70 — Fen Hauler): statyczna zdolność
    // czaru na stosie; płatność tapniętymi artefaktami zamiast many generycznej.
    improvise: Boolean(improvise),
    // Batch 70 (Magma Pummeler, CR 107.3a): „{X}” w koszcie permanentu.
    xCost: xCost ? Object.freeze({ cap: xCost.cap ?? 15 }) : null,
    kicker: kicker ? Object.freeze({ ...kicker }) : null,
    // Offspring (BLB, Rust-Shield Rampager): jak kicker, ale efektem jest
    // token-kopia 1/1; wasOffspring ląduje na permanencie po opłaceniu.
    offspring: offspring ? Object.freeze({ ...offspring }) : null,
    // Gift (CR 702.174, Crumb and Get It): „You may promise an opponent a
    // gift as you cast this spell" — dodatkowy koszt bez many; obiekt stosu
    // niesie deskryptor daru, flagę `wasGifted` (ustawia castSpell) i
    // wskazanego odbiorcę (wybranego razem z kosztem).
    gift: gift ? Object.freeze({ ...gift }) : null,
    // M113: warunkowa obniżka kosztu permanentu (CR 601.2f).
    costReduction: costReduction ? Object.freeze({ ...costReduction }) : null,
    buyback: buyback ? Object.freeze({ ...buyback }) : null,
    protectionFromColors: protectionFromColors ? Object.freeze([...protectionFromColors]) : null,
    enterAsCopy: enterAsCopy ? Object.freeze({ ...enterAsCopy }) : null,
    // Adventure (CR 715, Gray Slaad): deskryptor przygody (koszt + czar) —
    // cast_adventure z ręki, po rozstrzygnięciu karta idzie do exile, skąd
    // cast_adventure_creature rzuca stronę-stwora.
    adventure: adventure ? Object.freeze({ ...adventure }) : null,
    // Kolory karty (np. ['W','B'] dla dwukolorowego tokenu) — jawna informacja
    // publiczna; trigger „a player casts a white spell" (Angel's Feather) czyta
    // je z obiektu czaru przy rzuceniu.
    colors: Object.freeze([...colors]),
    // Fyryksjańska mana (CR 118.9, Porcelain Legionnaire): {W/P} można opłacić
    // maną albo 2 życiem za każdy symbol. Pula many engine jest bezbarwna,
    // więc 1 symbol = 1 mana albo 2 życia.
    phyrexianManaCost,
    morph, plot, plotted: Boolean(plotted), plottedAtTurn: plottedAtTurn ?? null, entersWithCounters,
    // Suspend (CR 702.62, Mindstab): deskryptor { cost, colors, timeCounters }
    // + stan karty zawieszonej w exile (suspended, timeCounters) i gotowość
    // do rzutu bez kosztu po zdjęciu ostatniego licznika (suspendReady).
    suspend: suspend ? Object.freeze({ ...suspend }) : null,
    warp: warp ? Object.freeze({ ...warp }) : null,
    warpReady: Boolean(warpReady),
    // Audyt PR #93 (CR 702.185a): numer tury wygnania po warp-caście — karta
    // wraca na stos dopiero PO tej turze (lustrzane do `plottedAtTurn`).
    warpedAtTurn: warpedAtTurn ?? null,
    // Batch 50 (Surge, CR 702.117): alternatywny koszt rzutu z ręki.
    surge: surge ? Object.freeze({ ...surge }) : null,
    // Batch 50 (Manifest, CR 701.40b): gotowość obrotu twarzą do góry za koszt.
    manifestReady: Boolean(manifestReady),
    manifestTurnUpCost: manifestTurnUpCost ?? null,
    suspended: Boolean(suspended),
    timeCounters: timeCounters ?? 0,
    suspendReady: Boolean(suspendReady),
    // Rebound (CR 702.88, Ojutai's Breath): jeśli czar rzucony z RĘKI ma
    // deskryptor `rebound`, po rozstrzygnięciu idzie do exile (reboundCast na
    // obiekcie stosu — rzut z ręki), a na początku NASTĘPNEGO upkeepu kontrolera
    // otwiera jednorazową decyzję rzutu bez kosztu z exile (reboundReady).
    rebound: rebound ? Object.freeze({ ...rebound }) : null,
    reboundCast: Boolean(reboundCast),
    reboundReady: Boolean(reboundReady),
    entersWithCountersIf: entersWithCountersIf ? Object.freeze({ ...entersWithCountersIf }) : null,
    // M258/F3 (CR 702.21): kwota Ward — ile many musi dopłacić przeciwnik
    // celujący, żeby czar/zdolność nie został skontrowany. null = brak
    // warda; keyword 'ward' niesie display, kwotę czyta wardAmountOf.
    ward: ward ?? null,
    keywords: Object.freeze([...keywords]), subtypes: Object.freeze([...subtypes]),
    transformTo,
    // M257/K5 (CR 712.6a): id twarzy PRZEDNIEJ pary transform — engine resetuje
    // na nią DFC opuszczający pole bitwy tyłem (obrócony wilkołak na ręce).
    frontFaceId,
    // Batch 77/E6 (CR 712.3/712.6): karta modalna dwustronna — cechy OBU twarzy
    // (`{ front, back }`, każda jak dane materializacji); twarz w górę wybiera
    // zagranie (712.9), a poza polem bitwy i stosem obowiązuje front (712.6a).
    ...(modalFaces ? { modalFaces } : {}),
    // M158/Batch 39: tymczasowe nadpisanie podtypów + utrata keywordów (EOT).
    subtypesBeforeOverride: subtypesBeforeOverride ? Object.freeze([...subtypesBeforeOverride]) : null,
    lostKeywordsUntilEOT: Object.freeze([...(lostKeywordsUntilEOT ?? [])]),
    // W-8 (D4b): „can attack this turn as though it didn't have defender”.
    attacksAsThoughNoDefenderUntilEOT: false,
    // M158/Batch 39 (Revolutionist, CR 702.35): Madness — odrzucenie idzie do
    // exile (madnessReady) z jednorazową decyzją rzutu za koszt madness.
    madness: madness ? Object.freeze({ ...madness }) : null,
    madnessReady: Boolean(madnessReady),
    // Pełna linia typów z definicji (np. ['Enchantment','Creature']) — predykaty
    // mechanik (np. „artefakt lub zaklęcie") nie opierają się na samym kind.
    types: Object.freeze([...types]),
    // Cecha z definicji (np. Rupture Spire): permanent wchodzi na pole bitwy tapped.
    entersTapped: Boolean(entersTapped),
    // Wydrukowany zakaz blokowania (CR 509.1a, „This creature can't block” —
    // Bog Hoodlums): tokeny (tokens.js) i materializacja kart (materialize.js)
    // stawiaja go przy tworzeniu obiektu. Trwaly — cleanup go nie rusza, w
    // przeciwieństwie do efektywego „can't block this turn” (`cantBlock`).
    cantBlockPrinted: Boolean(cantBlockPrinted),
    // Czasowe entersTapped z warunkiem (Raucous Carnival): land wchodzi
    // tapnięty, chyba że warunek jest spełniony (wtedy wchodzi untapped).
    entersTappedCondition: entersTappedCondition ? Object.freeze({ ...entersTappedCondition }) : null,
    // Aura „Enchant player" (Curse of the Pierced Heart): zaczarowuje gracza,
    // nie stwora — docelowego gracza wybiera się przy rzucaniu.
    enchantPlayer: Boolean(enchantPlayer),
    // M431 (CR 502.3): permanent, którego kontroler MOŻE zdecydować o braku
    // odkręcenia w swoim kroku odkręcania (»You may choose not to untap«).
    untapChoice: Boolean(untapChoice),
    // Bestow (CR 702.103): deskryptor alternatywnego kosztu czaru aury
    // (Leafcrown Dryad). Obiekt z bestow można rzucić jako czar aury z celem.
    bestow: bestow ? Object.freeze({ ...bestow }) : null,
    // Czysta aura (CR 303.4, Serra's Embrace): zawsze rzucana jako czar aury
    // z celem; przy nielegalnym celu idzie do grobu (inaczej niż bestow).
    // Wariant „Enchant player" (Curse of the Pierced Heart) ma `enchant`.
    aura: aura ? Object.freeze({
      pump: aura.pump ? Object.freeze({ ...aura.pump }) : null,
      keywords: Object.freeze([...(aura.keywords ?? [])]),
      ...(aura.enchant ? { enchant: aura.enchant } : {}),
      // Ograniczenia nakładane na gospodarza (Hobble): `cantAttack` (bool)
      // oraz `cantBlock` — bool albo warunek { hostHasColor } („can't block
      // if it's black"). Egzekwuje combat — permanents.attachmentRestrictions.
      ...(aura.umbraArmor ? { umbraArmor: true } : {}),
      ...(aura.combatDamageByToughness ? { combatDamageByToughness: true } : {}),
      ...(aura.doesntUntap ? { doesntUntap: true } : {}),
      // Batch 56 (Bonds of Faith): zakaz ataku bywa WARUNKOWY — bool (Hobble)
      // albo warunek oceniany na gospodarzu ({ hostLacksSubtype }); lustrzanie
      // wobec registry.js (L41/L21: deskryptor musi przejść CAŁY łańcuch —
      // bez tego pola warunkowe ginęły po cichu na obiekcie gry i aura była
      // martwa).
      ...(aura.cantAttack === true ? { cantAttack: true }
        : aura.cantAttack ? { cantAttack: Object.freeze({ ...aura.cantAttack }) }
        : {}),
      ...(aura.cantAttackYou ? { cantAttackYou: true } : {}),
      // Batch 61/157 (Infectious Bloodlust): wymóg ataku z aury — jak wyżej,
      // deskryptor musi dojść z karty na obiekt gry (L21).
      ...(aura.mustAttack ? { mustAttack: true } : {}),
      ...(aura.cantBlock !== undefined && aura.cantBlock !== false
        ? { cantBlock: aura.cantBlock === true ? true : Object.freeze({ ...aura.cantBlock }) }
        : {}),
      // Odbiór keywordów gospodarzowi (Grounded: „Enchanted creature loses
      // flying") — permanents.effectiveKeywords filtruje je w warstwie
      // ostatniej (po wszystkich grantach).
      ...(aura.losesKeywords ? { losesKeywords: Object.freeze([...aura.losesKeywords]) } : {}),
      ...(aura.enchantType ? { enchantType: aura.enchantType } : {}),
      ...(aura.ownControlOnly === false ? { ownControlOnly: false } : {}),
      ...(aura.grantMana ? { grantMana: Object.freeze({ ...aura.grantMana }) } : {}),
      // Efekt zastępczy tworzenia tokenów (Moonlit Meditation) — deskryptor
      // musi dojść z karty na obiekt gry, inaczej engine go nie zobaczy
      // (lekcja L21: pola spoza kontraktu giną po cichu).
      ...(aura.chooseColor ? { chooseColor: true } : {}),
      // Batch 46 (Guildscorn Ward): ochrona po jakości — jak wyżej (L21).
      ...(aura.protection ? { protection: Object.freeze({ ...aura.protection }) } : {}),
      ...(aura.replaceTokenCreation
        ? { replaceTokenCreation: Object.freeze({ ...aura.replaceTokenCreation }) }
        : {}),
      ...(aura.keepOwnAttachmentsOnProtection ? { keepOwnAttachmentsOnProtection: true } : {}),
      // Batch 59 (Kumano's Blessing): efekt zastępczy „dealt damage by
      // enchanted creature → exile" — lustro registry.js (L21: pole spoza
      // łańcucha ginie po cichu i aura jest martwa).
      ...(aura.exileIfDiesFromEnchantedDamage ? { exileIfDiesFromEnchantedDamage: true } : {}),
      // Batch 56 (Bonds of Faith): warunkowy pump po podtypie gospodarza —
      // lustro registry.js i attachments.js („gets +2/+2 as long as it's a
      // Human").
      ...(aura.conditionalPump?.length
        ? { conditionalPump: Object.freeze(aura.conditionalPump.map((cp) => Object.freeze({ condition: Object.freeze({ ...cp.condition }), pump: Object.freeze({ ...cp.pump }) }))) }
        : {}),
      // M174/D (klasa L47): warunkowe keywordy aury (Predator's Gambit).
      ...(aura.conditionalKeywords?.length
        ? { conditionalKeywords: Object.freeze(aura.conditionalKeywords.map((ck) => Object.freeze({ condition: Object.freeze({ ...ck.condition }), keywords: Object.freeze([...ck.keywords]) }))) }
        : {}),
      ...(aura.ward != null ? { ward: aura.ward } : {}),
      ...(aura.grantAbilities?.length ? { grantAbilities: Object.freeze([...aura.grantAbilities]) } : {}),
    }) : null,
    // Equipment (CR 301.5/702.6): permanent-artefakt ze zdolnością equip;
    // załączony daje zaczarowanemu nosicielowi pump/keywordy, a po utracie
    // gospodarza ZOSTAJE na polu bitwy odłączony (nie ginie jak aura).
    equipment: equipment ? (() => {
      const base = { equip: equipment.equip, pump: equipment.pump ? Object.freeze({ ...equipment.pump }) : null, keywords: Object.freeze([...(equipment.keywords ?? [])]), subtypes: Object.freeze([...(equipment.subtypes ?? [])]) };
      // M257 r3 (Greatsword of Tyr, „Equip {W}"): pipy KOLORÓW kosztu equipu —
      // trzecia warstwa łańcucha registry → gameObject (L21); bez niej
      // walidacja płaciła dowolną maną, podczas gdy oferta wymagała białej
      // (uwaga C właściciela). Pole tylko gdy niepuste (jak w registry).
      if (equipment.colors?.length) base.colors = Object.freeze([...equipment.colors]);
      // Batch 48 (Steelclaw Lance): TANSZY equip dla podtypu („Equip Knight
      // {1}" obok „Equip {3}"). Trzecia warstwa przepisujaca equipment pole
      // po polu — bez tego deskryptor ginie w drodze na obiekt gry (L21).
      if (equipment.equipFor) base.equipFor = Object.freeze({ ...equipment.equipFor });
      // M146 (Blazing Torch): zdolności NADANE nosicielowi — muszą przejść
      // przez cały łańcuch registry → gameObject (L21/L48), inaczej giną
      // po cichu i sprzęt jest martwy. Pole tylko gdy niepuste (jak registry).
      if (equipment.grantedAbilities?.length) {
        base.grantedAbilities = Object.freeze(equipment.grantedAbilities.map((a) => Object.freeze({ ...a })));
      }
      if (equipment.conditionalKeywords && equipment.conditionalKeywords.length > 0) {
        base.conditionalKeywords = Object.freeze(equipment.conditionalKeywords.map((ck) => Object.freeze({ condition: Object.freeze({ ...ck.condition }), keywords: Object.freeze([...ck.keywords]) })));
      }
      // Batch 44 (Thieves' Tools, L48): próg „can't be blocked" musi przejść
      // cały łańcuch registry → gameObject, inaczej ginie po zmianie strefy.
      if (equipment.cantBeBlockedMaxPower != null) base.cantBeBlockedMaxPower = equipment.cantBeBlockedMaxPower;
      // Batch 62 (Golem-Skin Gauntlets, L21): trzecia warstwa łańcucha
      // registry → gameObject; bez niej pump „za każdy Equipment" ginie po
      // cichu i sprzęt daje +0/+0.
      if (equipment.pumpPerAttachedEquipment) {
        base.pumpPerAttachedEquipment = Object.freeze({ ...equipment.pumpPerAttachedEquipment });
      }
      // Ograniczenia nosiciela (jak przy aurze) — zarezerwowane dla
      // przyszłych equipmentów; obecnie żaden ich nie używa.
      if (equipment.cantAttack) base.cantAttack = true;
      if (equipment.cantBlock !== undefined && equipment.cantBlock !== false) {
        base.cantBlock = equipment.cantBlock === true ? true : Object.freeze({ ...equipment.cantBlock });
      }
      return Object.freeze(base);
    })() : null,
    // Backup (CR 702.165, Gloomfang Mauler): ETB-trigger „połóż N liczników
    // +1/+1 na docelowym stworze; jeśli to inny stwór, zyskuje podane
    // zdolności do końca tury". Cel wybiera kontroler (komenda resolve_backup).
    backup: backup ? Object.freeze({ counters: backup.counters, grantKeywords: Object.freeze([...(backup.grantKeywords ?? [])]) }) : null,
    // Toxic (CR 702.164, Batch 45 — Crawling Chorus): combat damage graczowi
    // daje mu N poison counterów DODATKOWO do obrażeń (inaczej niż infect).
    toxic: toxic ?? null,
    // Batch 46 (Bone Shredder) — ECHO (CR 702.30): koszt echa z karty oraz
    // znacznik „nieopłacone echo" stawiany przy wejściu na pole bitwy.
    echo: echo ?? null,
    // M259/B7 (CR 702.30 + 118.2): pipy kolorowe kosztu echa ({2}{B} Bone
    // Shreddera) — echoColors idzie przez strefy razem z kwotą.
    echoColors: echoColors ?? null,
    echoUnpaid: false,
    // Batch 46 (Manor Gate): deskryptor wyboru koloru przy wejściu + wybrany
    // kolor (ustawiany przez resolve_color_choice; czyta go zdolność many).
    chooseColor: chooseColor ? Object.freeze({ ...chooseColor }) : null,
    chosenColor: null,
    // Devour (CR 702.82) i endure (TDM): deskryptory ETB — jak backup,
    // decyzje blokujące (pendingDevours/pendingEndures, cz. 2 batchu).
    devour: devour ? Object.freeze({ counters: devour.counters }) : null,
    endure: endure ?? null,
    // Exploit (CR 702.110, Silumgar Butcher) — flaga ETB opcjonalnego
    // poświęcenia; alternatywny koszt ze Skarbów (Security Rhox).
    exploit: exploit ? Object.freeze({}) : null,
    treasureAltCost: treasureAltCost ? Object.freeze({ ...treasureAltCost }) : null,
    // Załącznik (CR 301/702.103): aura jest na polu bitwy NIE-stworem (kind
    // 'aura') i wskazuje zaczarowany obiekt; odłączenie przywraca pierwotny
    // kind (stwór / czysty enchantment) — patrz attachments.js.
    attachedTo: null, baseKind: null,
    tapped: false, summoningSickness: false, damage: 0,
    // Numer tury, w której obiekt wszedł na pole bitwy (Crew Captain —
    // „as long as it entered this turn\"). null poza polem bitwy.
    enteredOnTurn: null,
    // D4b (CR 613.7): znacznik czasu obiektu (wejście na pole bitwy, obrót,
    // transformacja) i znaczniki efektów na nim — patrz timestamps.js.
    timestamp: null,
    keywordGrantTs: null, lostKeywordTs: null, counterTs: null, subtypeOverrideTs: null, attachedTs: null,
    damagedByDeathtouch: false,
    powerModifier: 0, toughnessModifier: 0, chosenTargets: null,
    counters: {}, faceDown: false,
    untapLockedBy: [],
    // Tymczasowe keywordy „do końca tury" (Backup 702.165a, CR 613 w minimalnym
    // wymiarze); czyszczone w cleanup przez clearStatModifiers.
    keywordGrants: [],
    // Zdolności nadane „do końca tury" (Fake Your Own Death nadaje stworowi
    // trigger dies); czyszczone w cleanup przez clearStatModifiers.
    abilityGrants: [],
    // Tymczasowa zmiana podtypów (Unstable Frontier: land staje się wybranym
    // typem podstawowym do końca tury) — { subtypes: [...] } albo null.
    typeGrant: null,
    // Goad (CR 701.15, loch Undercity — pokój Arena): stwór musi atakować
    // w każdym combacie, jeśli tylko może; znacznik znika w cleanup (do końca
    // tury), razem z innymi grantami.
    goaded: false, goadedUntilTurn: null,
    // „Can't block this turn" (Panic Spellbomb): tymczasowy znacznik
    // widoczny przez `cantBlock` i zdejmowany w cleanup. Jawny `cantBlockUntilCleanup`
    // oddziela go od wydrukowanego zakazu tokenu, nawet jeśli oba współistnieją.
    cantBlock: false,
    cantBlockUntilCleanup: false,
    // Batch60 („blocks if able" — Timely Interference): wymóg bloku „this
    // turn"; zdejmowany w cleanup (CR 514.2), egzekwowany w combat.js.
    blocksIfAble: false,
    // Hexproof „do twojej następnej tury" (loch Undercity — Throne of the
    // Dead Three): numer tury, po którym zdolność wygasa (null = brak).
    // Przetrwało cleanup, bo to nie grant „do końca tury".
    hexproofUntilTurn: null, cantBeBlockedUntilTurn: null,
    // Batch 77 / E2: próg mocy blokera „this turn" ({ maxPower, untilTurn }).
    cantBeBlockedByPowerUntil: null,
    // LKI (CR 603.10): wypełniane dopiero przy zmianie strefy (objects.js).
    formerCounters: Object.freeze({}), formerZone: null, formerAbilityGrants: Object.freeze([]),
    formerKind: null, formerTypes: Object.freeze([]),
    formerControllerId: null, formerEffectiveAbilities: null,
    // CR 111 / CR 111.7: JAWNY znacznik tokenu. Wcześniej token rozpoznawano
    // po `name != null`, ale to heurystyka — kartom też wolno nieść `name`,
    // więc reguła stanu „token poza polem bitwy przestaje istnieć" kasowałaby
    // zwykłe karty. Flagę ustawia wyłącznie createBattlefieldToken.
    isToken,
    // Saga (CR 714, Shiva Warden of Ice): deskryptor rozdziałów; liczniki lore
    // wzbudzają kolejne rozdziały (wejście = I; po komponencie draw = dalsze).
    // M172/B (klasa L47 — ręczne przepisywanie deskryptora gubi nowe pola):
    // saga niesie też chapterNames (tytuły rozdziałów z Oracle).
    saga: saga ? Object.freeze({ chapters: saga.chapters, chapterNames: saga.chapterNames ?? null }) : null,
    // Station (EOE Spacecraft, Wedgelight Rammer): artefakt ze „ukrytym\"
    // stworem — przy >= threshold liczników charge obiekt JEST stworem
    // (pola kind przepina counters.js po każdej zmianie liczników).
    station: station ? Object.freeze({ threshold: station.threshold, keywords: Object.freeze([...(station.keywords ?? [])]) }) : null,
    // Ile jednostek many pochodzących ze Skarba wydano na zagranie TEGO
    // permanentu (Marut, CR: „if mana from a Treasure was spent to cast
    // it\"). Wpisuje castPermanent po spendMana; null = nieznam/nie dotyczy.
    manaFromTreasureSpent: 0,
    // Wavecrash Triton (heroic): „doesn't untap during its controller's next
    // untap step" — jednorazowa blokada; trzyma kontrolera, którego untap
    // ma pominąć odkręcenie (czyszczona po tym untap).
    dontUntapNextUntapStep: null,
  });
}

export function moveGameObject(object, { id, zone, controllerId = object.controllerId }) {
  if (!object || !id || !zone) throw new TypeError('Zmiana strefy wymaga nowego id i zone');
  return Object.freeze({ ...object, id, zone, controllerId });
}
