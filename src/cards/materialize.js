import { createGameState } from '../engine/game-state.js';
import { createDeck } from '../engine/deck.js';
import { setupGame } from '../engine/setup.js';
import { assertDeckSupported } from './registry.js';

/**
 * Most między warstwą danych kart a silnikiem. Engine celowo nie zna registry
 * ani definicji — dostaje gotowe wpisy talii ze statystykami permanenta.
 */

/** Dane obiektu gry wynikające z definicji karty (karta → obiekt gry). */
export function gameObjectDataOf(card) {
  if (!card) throw new Error('Nieznana definicja karty');
  // Kolory są jawną, publiczną częścią karty (potrzebne triggerom typu
  // „a player casts a white spell" — Angel's Feather); trafiają na każdy obiekt.
  const colors = () => card.colors ?? [];
  if (card.types.includes('Land')) {
    // Landy mogą wchodzić tapped (Rupture Spire, Prismari Campus) i mieć
    // zdolności aktywowane poza implikowanym {T}: add mana ({4},{T}: Scry 1).
    const landData = { kind: 'land', entersTapped: card.entersTapped ?? false, abilities: card.abilities ?? [], colors: colors(), cardName: card.name };
    if (card.entersTappedCondition) landData.entersTappedCondition = card.entersTappedCondition;
    // Batch 46 (Manor Gate): „As this land enters, choose a color other than
    // green." Deskryptor musi dojść na obiekt gry (L21) — LAND ma osobną
    // gałąź materializacji niż stwory, więc pole dopisujemy tutaj.
    if (card.chooseColor) landData.chooseColor = card.chooseColor;
    // Ward {N} (CR 702.21a, audyt PR #185 F-7): kwota dopłaty jest cechą karty
    // i musi przejść na obiekt — gałęzie materializacji kopiują pola ręcznie
    // (klasa Z5/L21: pominięcie = mechanika martwa w prawdziwej talii).
    if (card.ward != null) landData.ward = card.ward;
    return landData;
  }
  if (card.types.includes('Creature')) {
    const data = { kind: 'creature', power: card.power, toughness: card.toughness, manaCost: card.manaCost, abilities: card.abilities ?? [], colors: colors(), cardName: card.name };
    // Wydrukowane „This creature can't block” (Bog Hoodlums) — trwały znacznik
    // na obiekcie, ten sam co w tokenach (tokens.js); odczyt przez
    // creatureCantBlock (permanents.js). Efekt „can't block this turn” to
    // OSOBNY znacznik (`cantBlockUntilCleanup` + lustrzane `cantBlock`) —
    // ten z każdego cleanupu wychodzi (CR 514.2).
    if (card.cantBlock) data.cantBlockPrinted = true;
    if (card.entersTapped) data.entersTapped = true;
    if (card.morph) data.morph = card.morph;
    if (card.entersWithCounters) data.entersWithCounters = card.entersWithCounters;
    if (card.entersWithCountersIf) data.entersWithCountersIf = card.entersWithCountersIf;
    if (card.enterAsCopy) data.enterAsCopy = card.enterAsCopy;
    // Bestow (Leafcrown Dryad): obiekt niesie deskryptor alternatywnego
    // kosztu — cast jako czar aury obsługuje resources.castAuraSpell.
    if (card.bestow) data.bestow = card.bestow;
    // Plot (Batch 24: Spinewoods Paladin) — plot działa też dla permanentów:
    // karta z ręki do exile (plot_card), potem cast_permanent bez many.
    if (card.plot) data.plot = card.plot;
    // Suspend (CR 702.62, Mindstab): { cost, colors, timeCounters } — specjalna
    // akcja z ręki (jak plot), karta w exile z licznikami czasu.
    if (card.suspend) data.suspend = card.suspend;
    // Warp (EOE, Weftblade Enhancer): alternatywny koszt { cost, colors } z ręki.
    if (card.warp) data.warp = card.warp;
    // Surge (OGW, Jwar Isle Avenger): alternatywny koszt { cost, colors } z ręki.
    if (card.surge) data.surge = card.surge;
    // M158/Batch 39: Madness (CR 702.35) — alternatywny koszt po odrzuceniu.
    if (card.madness) data.madness = card.madness;
    // Backup (Gloomfang Mauler): ETB trigger z decyzją resolve_backup.
    if (card.backup) data.backup = card.backup;
    // Devour (Gorger Wurm): ETB z sekwencyjną decyzją resolve_devour_choice.
    if (card.devour) data.devour = card.devour;
    // Endure (Kin-Tree Nurturer): ETB z decyzją resolve_endure_choice.
    if (card.endure != null) data.endure = card.endure;
    // Toxic (CR 702.164): wartość na obiekcie gry (combat czyta source.toxic).
    if (card.toxic != null) data.toxic = card.toxic;
    // Ward {N} (CR 702.21a, audyt PR #185 F-7): jw. — Leonin Lightbringer
    // (Batch 73) miał `ward: 2` w katalogu, ale pole nie docierało na obiekt,
    // a `wardAmountOf` zgadywało 2 z fallbacku.
    if (card.ward != null) data.ward = card.ward;
    // Batch 46 (Bone Shredder): echo — koszt musi dojść na obiekt gry (L21).
    if (card.echo != null) data.echo = card.echo;
    // M259/B7: pipy kolorowe kosztu echa ({2}{B}) — jw. (L21).
    if (card.echoColors != null) data.echoColors = card.echoColors;
    // Exploit (CR 702.110, Silumgar Butcher): ETB z opcjonalnym poświęceniem
    // (resolve_exploit_choice); po poświęceniu trigger „exploits".
    if (card.exploit) data.exploit = card.exploit;
    // Alternatywny koszt ze Skarbów (Security Rhox): cast_permanent wariant
    // treasureAlt — koszt {R}{G} płatny wyłącznie maną ze Skarbów.
    if (card.treasureAltCost) data.treasureAltCost = card.treasureAltCost;
    // Phyrexian mana (CR 118.9): {W/P} = 1 mana albo 2 życia (porcelain-legionnaire).
    if (card.phyrexianManaCost) data.phyrexianManaCost = card.phyrexianManaCost;
    // Bloodthirst (Gorehorn Minotaurs): jeśli przeciwnik był obrażony w tej turze,
    // stwór wchodzi z licznikami +1/+1.
    if (card.bloodthirst) data.bloodthirst = card.bloodthirst;
    // Renown N (CR 702.112a, Akroan Sergeant): liczba liczników +1/+1 za
    // pierwsze obrażenia bojowe zadane graczowi. Szczebel materializacji jest
    // obowiązkowy (L21): `deck.js` przenosi deskryptor przy installDeck, ale
    // karta wylosowana z biblioteki idzie przez `gameObjectDataOf` — bez tego
    // wpisu stwór wchodziłby na stół bez mechaniki (test helperów, które
    // czytają definicję z rejestru, w ogóle by tego nie zauważył).
    if (card.renown != null) data.renown = card.renown;
    if (card.additionalCost) data.additionalCost = card.additionalCost;
    // Kicker (CR 702.33, Kor Sanctifiers): opcjonalny dodatkowy koszt rzutu
    // — wariant `kicked` komendy cast_permanent (resources.castPermanent).
    if (card.kicker) data.kicker = card.kicker;
    // Offspring (BLB, Rust-Shield Rampager): jak kicker, ale z ETB-triggerem
    // tokenu-kopii; deskryptor musi dojść na obiekt gry (L21).
    if (card.offspring) data.offspring = card.offspring;
    // Delve (CR 702.66, Batch 57/B4 — Hooting Mandrills): statyczna zdolność
    // funkcjonująca w trakcie rzucania (koszt niealternatywny: każda wygnana
    // karta z grobu pokrywa `{1}` części generycznej). Deskryptor idzie na
    // obiekt gry top-level, jak kicker/offspring (L21 — gałąź stworów kopiuje
    // pola ręcznie, więc pominięcie = mechanika martwa w prawdziwej talii).
    if (card.delve) data.delve = true;
    if (card.convoke) data.convoke = true;
    // Improvise (CR 702.126, batch 70 — Fen Hauler): ten sam kształt co convoke
    // (deskryptor top-level, bo gałęzie kopiują pola ręcznie — L21).
    if (card.improvise) data.improvise = true;
    // X w koszcie PERMANENTU (batch 70, Magma Pummeler — CR 107.3a): deskryptor
    // czasu rzutu, więc top-level jak kicker/improvise; obie gałęzie kopiują
    // pola ręcznie (L21).
    if (card.xCost) data.xCost = card.xCost;
    // Gift (CR 702.174, M355): dar jest mechaniką CZARU (instant/sorcery),
    // więc gałąź spell kopiuje pola ręcznie — klasa Z5/L21 (deskryptor ginie
    // po cichu). Gałąź permanentu też go dostaje: gdy katalog dostanie
    // permanent z darem, obiekt gry musi nieść deskryptor (ETB-trigger).
    if (card.gift) data.gift = card.gift;
    // M113: warunkowa obniżka kosztu permanentu (Academy Journeymage).
    if (card.costReduction) data.costReduction = card.costReduction;
    // Adventure (CR 715, Gray Slaad): alternatywny rzut czaru z ręki, po
    // rozstrzygnięciu karta idzie do exile, skąd można rzucić stronę-stwora.
    if (card.adventure) data.adventure = card.adventure;
    // Saga (CR 714, Shiva Warden of Ice): rozdziały odpalane licznikami lore.
    if (card.saga) data.saga = card.saga;
    return data;
  }
  if (card.types.includes('Planeswalker')) {
    // Planeswalker (CR 306, Liliana's Triumph w Batch 37): obiekt ze
    // zdolnościami, bez statystyk stwora. Na razie tylko typ — karty
    // planeswalkerów pojawią się w przyszłości (decyzja właściciela).
    const data = { kind: 'planeswalker', manaCost: card.manaCost, abilities: card.abilities ?? [], colors: colors(), cardName: card.name };
    if (card.ward != null) data.ward = card.ward; // F-7: ward na każdym permanentie
    return data;
  }
  if (card.types.includes('Enchantment')) {
    // Czysta aura (Serra's Embrace, CR 303.4): zawsze czar aury z celem;
    // obiekt niesie deskryptor buffa zaczarowanego stwora. Zwykły enchantment
    // (Canonized in Blood) to permanent zagrywany jak stwór/artefakt.
    const data = { kind: 'enchantment', manaCost: card.manaCost, abilities: card.abilities ?? [], colors: colors(), cardName: card.name };
    // M431: "You may choose not to untap„ — pole musi przejść w KAŻDEJ gałęzi,
    // bo gałęzie materializacji kopiują pola ręcznie (klasa Z5/L21).
    if (card.untapChoice) data.untapChoice = true;
    if (card.aura) data.aura = card.aura;
    if (card.surge) data.surge = card.surge;
    // Aura „Enchant player" (Curse of the Pierced Heart): zaczarowuje GRACZA,
    // nie stwora — obiekt niesie flagę, a docelowego gracza wybiera się przy
    // rzucaniu (cast_permanent z targetem gracza, jak czar aury).
    if (card.aura?.enchant === 'player') data.enchantPlayer = true;
    // M159/Z5 (Żywy Tester + sanity engine): Saga BEZ typu Creature (Invasion
    // of the Giants) — deskryptor rozdziałów był kopiowany wyłącznie w gałęzi
    // stworów (Shiva, Enchantment Creature), więc czysty enchantment-Saga
    // wchodził na stół bez pola `saga`: zero liczników lore, zero rozdziałów,
    // karta nie robiła NIC. Testy Batch 39 były zielone, bo czytały rozdziały
    // z REJESTRU zamiast z obiektu (martwy test — klasa L5/L21).
    if (card.saga) data.saga = card.saga;
    if (card.ward != null) data.ward = card.ward; // F-7: ward na każdym permanentie
    return data;
  }
  if (card.types.includes('Artifact')) {
    const data = { kind: 'artifact', manaCost: card.manaCost, abilities: card.abilities ?? [], colors: colors(), cardName: card.name };
    if (card.untapChoice) data.untapChoice = true; // M431 (patrz gałąź enchantment)
    // Equipment (Cloak of the Bat, CR 702.6): deskryptor equip + buff nosiciela.
    if (card.equipment) data.equipment = card.equipment;
    // Artefakt wchodzący z licznikami (Trigon of Corruption — charge counters).
    if (card.entersWithCounters) data.entersWithCounters = card.entersWithCounters;
    if (card.entersWithCountersIf) data.entersWithCountersIf = card.entersWithCountersIf;
    if (card.enterAsCopy) data.enterAsCopy = card.enterAsCopy;
    // Station (EOE Spacecraft, Wedgelight Rammer): artefakt bez typu Creature,
    // który staje się artefaktowym stworem przy >= threshold liczników charge.
    // Wydrukowane P/T ma dopiero jako stwór — nosimy je na obiekcie, a o tym,
    // czy obiekt jest stworem, decyduje liczba liczników (counters.stationSync).
    if (card.station) {
      data.station = card.station;
      data.power = card.power;
      data.toughness = card.toughness;
    }
    // W-6 (D4b): Vehicle — tak samo jak station — ma wydrukowane P/T, którego
    // używa dopiero jako stwór. Crew NIE ustawia P/T (CR 702.122a: „This
    // permanent becomes an artifact creature until end of turn.”), więc
    // animacja czyta P/T z obiektu, a nie z deskryptora efektu (dawna kopia
    // P/T w efekcie crew była ukrytym efektem warstwy 7b i nadpisywała np.
    // bazowe 5/5 od Skilled Animator).
    if ((card.subtypes ?? []).includes('Vehicle') && Number.isInteger(card.power)) {
      data.power = card.power;
      data.toughness = card.toughness;
    }
    if (card.ward != null) data.ward = card.ward; // F-7: ward na każdym permanentie
    return data;
  }
  if (card.spell && (card.types.includes('Instant') || card.types.includes('Sorcery'))) {
    // Spelle mogą nosić zdolności aktywowane z ręki (cycling — Fiery Fall,
    // CR 702.29): materializujemy je także na obiekcie czaru.
    const data = { kind: 'spell', manaCost: card.manaCost, spell: card.spell, plot: card.plot ?? null, suspend: card.suspend ?? null, colors: colors(), abilities: card.abilities ?? [], cardName: card.name };
    // Batch 54: kicker musi dojść również z definicji instanta na obiekt.
    if (card.kicker) data.kicker = card.kicker;
    // Batch 57/B4: delve jest mechaniką KAŻDEGO typu czaru (CR 702.66a) —
    // gałąź instanta/sorcery też musi nieść deskryptor (gotowość na przyszłe
    // karty; dziś jedyną kartą z delve jest stwór).
    if (card.delve) data.delve = true;
    if (card.convoke) data.convoke = true;
    // Improvise (CR 702.126, batch 70 — Fen Hauler): ten sam kształt co convoke
    // (deskryptor top-level, bo gałęzie kopiują pola ręcznie — L21).
    if (card.improvise) data.improvise = true;
    // X w koszcie PERMANENTU (batch 70, Magma Pummeler — CR 107.3a): deskryptor
    // czasu rzutu, więc top-level jak kicker/improvise; obie gałęzie kopiują
    // pola ręcznie (L21).
    if (card.xCost) data.xCost = card.xCost;
    // Batch 58/B1 (Boulder Salvo): surge na INSTANCIE/SORCERY — gałąź spell
    // kopiuje pola ręcznie (klasa Z5/L21), więc bez tego wpisu oferta kosztu
    // alternatywnego i walidacja komendy nie miałyby czego czytać.
    if (card.surge) data.surge = card.surge;
    // M355 (Crumb and Get It): Gift to mechanika INSTANTA/SORCERY — bez tego
    // wpisu `object.gift` jest null i wariant rzutu z obietnicą nie istnieje
    // (oferta i walidacja czytają to samo pole; L48).
    if (card.gift) data.gift = card.gift;
    // M161/O1 (zasada właściciela: gotowość na przyszłe karty): instant/
    // sorcery z madness — deskryptor musi przejść na obiekt gry, inaczej
    // odrzucenie nie otworzy decyzji madness (klasa Z5/L21 — gałąź spell
    // kopiuje pola ręcznie). Dziś żadna karta katalogu tego nie używa;
    // strażnik katalogu w test/m161-madness-spell-path.test.js sygnalizuje
    // pierwszą.
    if (card.madness) data.madness = card.madness;
    // Phyrexian mana (CR 118.9): gałąź spell kopiuje pola ręcznie (klasa
    // Z5/L21) — Batch 48 (Ruthless Invasion) to pierwszy CZAR z pitem {R/P};
    // bez tego pola warianty płatności życiem i pełny koszt pipu były
    // martwe na każdej karcie-czarze (strażnik Z5b pilnuje listy).
    if (card.phyrexianManaCost) data.phyrexianManaCost = card.phyrexianManaCost;
    return data;
  }
  return { kind: 'card', manaCost: card.manaCost, abilities: card.abilities ?? [], colors: colors(), cardName: card.name };
}

/** Wpisy talii ze statystykami, gotowe dla setupGame/installDecks. */
export function createCardDeck({ cardIds, ownerId, registry }) {
  assertDeckSupported(cardIds, registry);
  return createDeck({ cardIds, ownerId }).map((entry) => {
    const card = registry.get(entry.cardId);
    const data = gameObjectDataOf(card);
    // Wspólne pola opisowe obecne na każdej karcie (także bez statystyk).
    data.keywords = card.keywords ?? [];
    data.subtypes = card.subtypes ?? [];
    // Pełna linia typów (np. ['Enchantment','Creature']) — predykaty mechanik
    // (np. „artefakt lub zaklęcie" triggera Kap-py) nie opierają się na kind.
    data.types = card.types ?? [];
    // Karty dwustronne (transform): dane drugiej strony do obiektu gry,
    // żeby engine mógł obrócić kartę bez znajomości registry (ADR 0002).
    if (card.transformTo) {
      const back = registry.get(card.transformTo);
      if (!back) throw new Error(`Brak drugiej strony transform: ${card.transformTo}`);
      // CR 712.6a (M257/K5, Żywy Tester): DFC poza polem bitwy ma wyłącznie
      // cechy twarzy przedniej. Karta z talii ZAWSZE wchodzi przodem (parser
      // talii zamienia nazwę tyłu na front), więc `card` jest tu twarzą
      // przednią pary — engine resetuje na nią twarz przy opuszczeniu pola
      // bitwy (obrócony wilkołak odbity na rękę wraca przodem; rzut z ręki
      // idzie na stos przodem — CR 712.8/712.10).
      data.frontFaceId = card.id;
      data.transformTo = {
        cardId: back.id,
        // RODZAJ drugiej strony (CR 712.6): bez niego transformacja nie umiała
        // odróżnić „artefakt → artefaktowy stwór" od zwykłej podmiany statystyk
        // i musiała zgadywać z types. Liczony tym samym kodem, co strona
        // przednia, więc pozostaje spójny z `kind` obiektu wejściowego.
        kind: gameObjectDataOf(back).kind,
        power: back.power,
        toughness: back.toughness,
        abilities: back.abilities ?? [],
        keywords: back.keywords ?? [],
        subtypes: back.subtypes ?? [],
        // Linia typów drugiej strony (DFC ze zmianą typu, np. Jill → Shiva
        // Saga): obiekt po transformacji też niesie typy.
        types: back.types ?? [],
        // CR 202.3b (M258/Etap 2.3b): payload niesie MV obiektu z TĄ twarzą
        // w górę, a nie drukowany koszt tyłu (tył nie ma kosztu — MV tylnej
        // twarzy liczy się jakby miała koszt PRZEDNIEJ). Efekty transformu
        // (transform/craft/exile_return_transformed) aplikują to pole przy
        // zmianie twarzy; dawniej czytało je tylko exile_return_transformed
        // i „przypadkiem" działało, bo Shiva miała w katalogu koszt = Jill.
        manaCost: card.manaCost ?? 0,
        // Nazwa drugiej strony (DFC Legendary jak Shiva): obiekt po
        // transformacji zmienia cardName — prawo legend patrzy na WŁAŚCIWĄ stronę.
        cardName: back.name,
        // Deskryptor Sagi drugiej strony (Shiva): flicker-transform musi
        // przenieść rozdziały na nowy obiekt.
        ...(back.saga ? { saga: back.saga } : {}),
      };
    }
    // Batch 77/E6 — karta modalna dwustronna (CR 712.3, MH3 Drowner of
    // Truth // Drowned Jungle). Obiekt niesie cechy OBU twarzy (engine nie zna
    // registry — ADR 0002): front to bieżące `data`, tył liczony tym samym
    // kodem. Twarz w górę zmienia wyłącznie zagranie tyłem-lądem (712.9);
    // poza polem bitwy i stosem obowiązuje front (712.6a). `frontFaceId`
    // pozwala rozpoznać tył w górę tą samą regułą co przy transform.
    if (card.modalBackFace) {
      const back = registry.get(card.modalBackFace);
      if (!back) throw new Error(`Brak tylnej twarzy karty modalnej: ${card.modalBackFace}`);
      const faceOf = (def, base) => Object.freeze({
        ...base, cardId: def.id,
        keywords: def.keywords ?? [], subtypes: def.subtypes ?? [], types: def.types ?? [],
      });
      // Twarz frontu = cechy karty PRZED dopisaniem pól pary (frontFaceId,
      // modalFaces) — inaczej łatka twarzy zerowałaby identyfikator pary.
      const front = faceOf(card, { ...data });
      data.frontFaceId = card.id;
      data.modalFaces = Object.freeze({ front, back: faceOf(back, gameObjectDataOf(back)) });
    }
    return { ...entry, ...data };
  });
}

/**
 * Składa gotową partię headless z tali zdefiniowanych kartami z registry:
 * tworzy stan, instaluje przetasowane biblioteki i rozdaje ręce otwarcia.
 */
export function setupCardMatch({ seed, players, decks, registry, openingHandSize = 7 }) {
  if (!registry) throw new TypeError('setupCardMatch wymaga registry');
  const state = createGameState({ seed, players });
  const prepared = new Map();
  for (const [playerId, cardIds] of decks) {
    prepared.set(playerId, createCardDeck({ cardIds, ownerId: playerId, registry }));
  }
  setupGame({ state, decks: prepared, seed, openingHandSize });
  return state;
}
