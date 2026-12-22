/**
 * Parametry deskryptorowe wyceny bota heurystycznego (B6).
 *
 * To DRUGA, drobnoziarnista warstwa strojenia — komplementarna do 7 wag rodzin
 * z `heuristic-weights.js`. Wagi rodzin to GLOBALNE mnożniki całej rodziny
 * komend (`spell`, `permanent`, …). Parametry deskryptorowe to KONKRETNE stałe
 * z `scoreCommand` (dawniej „magiczne liczby": baza stwora 70, baza czaru 50,
 * mnożniki mocy/wytrzymałości), wyciągnięte pod nazwy i pogrupowane po
 * DESKRYPTORACH efektu — nigdy po nazwie/ID karty (ADR 0002).
 *
 * Kontrakt bezpieczeństwa (B6 T0): domyślna wartość każdego parametru jest
 * RÓWNA dawnej stałej co do punktu, więc bot z parametrami domyślnymi wycenia
 * bit w bit tak samo jak przed refaktorem (golden-master
 * test/bot-scoring-snapshot.test.js). To są parametry STRATEGII, nie reguły
 * gry — tuner offline (tools/tune-bot.mjs) może je zmieniać, engine nie.
 *
 * Rozbudowa (kolejne sesje, typ zadania „Strojenie Bota" —
 * docs/setup/STROJENIE_BOTA.md): dokładaj rodziny stałych po jednej, każda
 * osobnym commitem, golden-master zielony po ekstrakcji przy wartości domyślnej.
 */

export const HEURISTIC_PARAM_KEYS = Object.freeze([
  // Rodzina „wyceny bazowe" (B6 T1) — fundament punktacji stworów i czarów.
  'creatureBase',            // baza za rzucenie stwora (dawniej 70)
  'creaturePowerWeight',     // mnożnik mocy w wycenie stwora (dawniej *2)
  'creatureToughnessWeight', // mnożnik wytrzymałości w wycenie stwora (dawniej *1)
  'creatureManaCostWeight',  // kara za punkt many przy rzucaniu stwora (audyt remisów, tura 6)
  'spellBase',               // baza za rzucenie czaru niebędącego permanentem (dawniej 50)
  // Rodzina „premie agresji w ataku" (B6 T1) — jak chętnie bot przepycha
  // obrażenia. Same PREMIE (dodatnie) — progi/kary za złe ataki zostają
  // twardymi stałymi (mają siedzieć poniżej passu). Wpływa wyłącznie na
  // declare_attackers.
  'attackThroughBonus',      // premia, gdy atakujący bezpiecznie zadaje moc (dawniej +3 w power+3)
  'attackOpenBoardBonus',    // premia za atak w pustą planszę przeciwnika (dawniej +8)
  'attackEvasionBonus',      // premia za ewazję latania omijającą blokerów (dawniej +3)
  // PMSSB-70 (2026-10-20, remis s4011 t26): wymiana (stwór ginie, zabija blokera)
  // PONAD wolne sloty — czyli gdy przeżywający atakujący już zabijają wszystkich
  // blokerów — nie zabija nikogo nowego. Taka wymiana dostaje karę
  // `unpaidTradeLoss` zamiast swojej wartości. `unpaidTradeEnabled = 0` przywraca
  // dawną wycenę (`power − 1` bez kary).
  'unpaidTradeEnabled',
  'unpaidTradeLoss',
  // PMSSB-72 (Convoke): kara za stwór tapnięty na convoke (nie atakuje i nie blokuje w tej turze), rośnie z wartością ciała.
  'convokeTapPenalty',
  // Batch 70 (Improvise, CR 702.126a): kara za artefakt tapnięty na improvise —
  // jak convoke, ale artefakt traci też ewentualną produkcję many.
  'improviseTapPenalty',
  // Batch 70 (X w koszcie permanentu, CR 107.3a + 704.5f): kara za wejście
  // z wytrzymałością ≤ 0 (stwór ginie od SBA, zanim cokolwiek zrobi).
  'creatureEntryDiesPenalty',
  // Zgłoszenie D1 właściciela (2026-10-07, Pain for All): bloker z aurą
  // odbijającą („Whenever enchanted creature is dealt damage, it deals that
  // much damage to each opponent") — zablokowany atakujący zadaje obrażenia
  // WŁASNEMU kontrolerowi. Koszt bazowy liczy wspólna drabina
  // samouszkodzenia (selfLifeLossPenalty, PMSSB-36), a po przekroczeniu
  // progu udziału w życiu dochodzi odstraszacz (klasa L3 — musi przebić
  // premie ataku, inaczej jest martwy).
  'reflectedDamageLifeRatio', // próg udziału odbicia w moim życiu (0,25 = 25% HP — dyrektywa właściciela)
  'reflectedDamageDeterrent', // dodatkowa kara po przekroczeniu progu (musi przebić premie ataku)
  // E (zgłoszenie właściciela 2026-09-20): kara za ODDANIE GARDY — atak
  // tapnięciem stwora, który był potrzebny, by przeżyć następną turę
  // (crackback). Kara (nie premia), bo tylko ona niweluje dodatnią wycenę
  // ataku; premia wyścigu jest przy takim ataku POMIJANA (L3).
  'crackbackPenalty',
  // Rodzina „morph" (zgłoszenie G, 2026-10-14, Willbender): zakryty stwór to
  // 2/2 bez tekstu (CR 708.2), a rzut twarzą do góry karty z payoffem obrotu
  // wypala cały ambush. Właściciel: „rzucał go tylko w formie morph, chyba że
  // to sam początek gry i ma tylko 2 lądy". Parametry strategii, nie reguły.
  'morphAmbushPremium',        // premia za ukrycie+obrót przy rzucie twarzą w dół
  'morphFaceUpHoldPenalty',    // kara za rzut twarzą do góry, gdy morph możliwy/później
  'morphFaceUpHoldMaxLands',   // ile własnych lądów to jeszcze „wczesna gra" z wyjątkiem
  'morphFlipPayoffBonus',      // premia za obrót twarzą do góry z payoffem na stosie
  'morphFlipNoPayoffPenalty',  // kara za obrót „dla samego obrotu" (bez celu na stosie)
  // A (uwaga właściciela 2026-09-23c, Somberwald Spider): karta z deskryptorem
  // `entersWithCountersIf: { morbid: true }` liczy liczniki W CHWILI WEJŚCIA
  // (CR 614.1c) — we własnej Głównej 1 zwykle jeszcze nic nie umarło, więc
  // rzut czeka na Główną 2 (po walce). Kara domyślnie przebija bazę stwora
  // (70), więc rzut schodzi pod pass; wyjątek `flash` + realny zamiar ataku
  // w tej turze zdejmuje karę (bot chce ciało przed deklaracją). Pokrętła
  // strategii, nie reguły gry.
  'morbidMain1Penalty',      // kara za rzut Morbida w Głównej 1 (domyślnie 90)
  'morbidMain2Bonus',        // premia za rzut Morbida po walce (domyślnie 8)
  // Rodzina „removal, obrażenia i przewaga kartowa" (B6 T1) — wycena efektów
  // czarów najczęstszych w cast_spell. Same PREMIE za trafienie CELU WROGA
  // (kary za zły cel/własny permanent zostają twardymi stałymi). Deskryptory
  // efektu (destroy/exile/bounce, damage, draw), zero nazw kart (ADR 0002).
  'removalEnemyBase',        // baza za usunięcie permanentu wroga (dawniej +22)
  'removalWorthWeight',      // waga (power+toughness) usuwanego permanentu (dawniej *2)
  // L (zgłoszenie właściciela 2026-10-09, Steel Sabotage): waga TMC
  // ZATRZYMYWANEGO wpisu przy kontrze groźnego czaru/zdolności wroga.
  // Kontra dostawała płaskie spellBase bez premii za CO zatrzymuje, więc
  // w modalu kontra-vs-bounce bounce bił kontrę strukturalnie.
  'counterspellTmcWeight',   // waga many zatrzymywanego czaru (10 = 6 parytet + 4 trwałość)
  // PMSSB-1 (M239/2: bounceEnemyBase/Weight usunięte — martwe; typ
  // return_to_hand nie występuje w kartach ani silniku). Rodzina „bounce":
  // siła efektu (hand < top < bottom) + wymiary celu (token-trwałość
  // CR 704.5d, powtórka ETB wroga).
  'bounceLibraryTopBonus',   // dopłata: odbicie na WIERZCH biblioteki (tempo doboru)
  'bounceLibraryBottomBonus', // dopłata: odbicie na SPÓD (prawie removal)
  'bounceTokenBonus',        // dopłata: cel-token wroga znika na zawsze (CR 704.5d)
  'bounceFoeEtbWeight',      // waga kary: cel z ETB da wrogowi powtórkę
  // PMSSB-1/B: kierunek własny — ratunek (F5) i reuse ETB (F4) płacą
  // kosztem przerzucenia (many) i tempem (tura + choroba po powrocie).
  'bounceRecastManaWeight',  // waga 1 many przerzucenia własnego stwora
  'bounceTempoPenalty',      // kara tempa za zdjęcie własnego stwora ze stołu
  // PMSSB-1/C: timing (F1: okna instantu + sorcery-precombat), unik-lethal
  // i przepełnienie ręki (CR 514.1 — limit 7, odrzut w cleanupie).
  'bounceTimingSwing',       // wahnięcie wartości między oknami rzutu
  'bounceLethalDodgeBonus',  // premia: bounce zdejmuje lethal z atakujących
  'bounceOverflowBonus',     // premia/kara: pełna ręka (wróg odrzuci / ja odrzucę)
  // G (zgłoszenie właściciela 2026-10-29, Sea God's Scorn): „RYNEK INWESTYCJI”
  // celu bounce — który permanent wroga wybrać. Model właściciela: TMC
  // permanentu + TMC aur/załączników + premia za każdy pozytywny licznik;
  // wcześniej liczyło się wyłącznie ciało (P+T) i TMC w wadze 2, a aura
  // dostawała płaskie +30 bez różnicowania po koszcie — bot oddawał tanie
  // stwory z drogimi załącznikami, a zostawiał drogie bez (zgłoszenie).
  'bounceTmcWeight',         // waga TMC samego celu (odbudowa po zwrocie)
  'bounceAuraTmcWeight',     // waga TMC aur na celu (giną z hostem, CR 704.5m)
  'bounceEquipmentTmcWeight',// waga TMC equipmentu (zostaje na stole, ale equip płatny)
  'bounceCounterBonus',      // premia za dodatni / kara za stun i finality na wrogu (liczniki nie wracają)
  // PMSSB-2/A (F4): token-bank many (Treasure/Powerstone/Scion) —
  // 1 mana ≈ 3 (symetria z bounceRecastManaWeight: many nie wracają).
  // PMSSB-58: role opcji doboru, rzeczywiste koszty i zamiana zasobów.
  // PMSSB-58/B: najlepszy tryb ETB, wspólna miara efektów i aliasy zwrotu.
  // PMSSB-58/C: wspólne wypłaty regeneracji/ewazji oraz czysta rampa.
  'regenerationModelWeight', 'evasionEtbValueWeight', 'counterCastManaWeight',
  'rampNeedWeight', 'rampSaturationPenalty', 'rampManaFloor',
  'tappedRampWaitPenalty', 'rampCastManaWeight',
  'modalEtbValueWeight',
  // Batch 68 (Austere Command): masowe zniszczenie bez celu — patrz DEFAULT_HEURISTIC_PARAMS.
  'massDestroyCardValue', 'massDestroyOwnMultiplier', 'massDestroyEvasionBonus',
  'massDestroyThreatWeight', 'massDestroyRebuildDiscount', 'massDestroyCastCost',
  // PMSSB-64 — słowa kluczowe stworzenia rzucanego z ręki (wycena ciała, L41).
  'creatureKwFlying', 'creatureKwFlyingFloor', 'creatureKwFlyingFloorScaled', 'creatureKwRefPower', 'creatureKwHaste',
  'creatureKwLifelinkWeight', 'creatureKwLifelinkSurvivalFloor', 'creatureKwStateFloor', 'creatureKwRefThreat', 'creatureKwDeathtouch',
  'creatureKwVigilance', 'creatureKwFirstStrike', 'creatureKwDoubleStrike', 'creatureKwMenace',
  // PMSSB-71 v2 (riot): wybór pośpiech/licznik zależy od kontekstu stołu, nie od stałej.
  'riotHasteDamageWeight', 'riotHasteLethalBonus',
  // PMSSB-71 v3 (licznik +1/+1 na sobie, wszystkie ścieżki bez celu): presja i przewaga liczebna wroga.
  'counterPressureWeight', 'counterBoardWeight',
  // PMSSB-77: presja na ciało tokenu-stwora po obu stronach (znak roli dla wroga).
  'tokenPressureWeight',
  'convergeDamagePerColor', 'manifestDreadTriggerValue',
  'graveyardCounterWeight', 'graveyardCounterCap',
  'xMinimumValue', 'xMinimumValueLooseAtLethal',
  'creatureKwTrample', 'creatureKwReach', 'creatureKwIndestructible', 'creatureKwHexproof',
  'modalEffectModelWeight',
  'battleDefensePerCounter',
  'battleDefeatBonus',
  'graveReturnAliasWeight',
  'graveReturnAvailabilityWeight',
  'graveReturnCastManaWeight',
  // O (zgłoszenie właściciela 2026-10-25, Urborg Uprising): kara za KAŻDY
  // niezrealizowany slot zwrotu z grobu do ręki w rzucie („up to N”). Bez niej
  // wariant bez celów trzymała sama baza czaru (spellBase) + dobranie jako
  // rider i bot płacił pełny koszt czarów „wróć do ręki” wyłącznie za dobranie
  // karty. 40: dwa puste sloty przebijają 50 + 6 (skala właściciela:
  // 0 zwróconych < pass < 1 zwrócona < 2 zwrócone).
  'graveReturnEmptySlotPenalty',
  // O2 (wątpliwość właściciela 2026-10-25): dobranie z rzutu rodziny zwrotu
  // z grobu do ręki dostaje STOPNIOWANĄ karę biblioteczną do marginesu
  // `graveReturnDrawLibraryMargin` (10 kart po doborze) — bazowa
  // + za każdą kartę brakującą do marginesu. Karta wracająca do RĘKI
  // potrzebuje kolejnych tur, żeby wejść na stół, a dobranie te tury
  // skraca („odbiera 1 z 5 rund życia”) — przy 1–5 kartach w bibliotece
  // rzut schodzi pod pass nawet z dwoma zwrotami, przy 6–10 kasuje
  // wariant jednokartowy. Globalnego `drawDeckingPenalty` (urwisko ≤3,
  // pin Denisena) NIE ruszamy — to osobne pasmo profilu rekursji.
  'graveReturnDrawLibraryMargin',  // zapas kart po doborze, od którego kary nie ma
  'graveReturnDrawLibraryBase',    // część stała kary w paśmie
  'graveReturnDrawLibraryPerCard', // dopłata za każdą kartę poniżej marginesu
  'tokenDrawBankWeight',
  'abilityDiscardCostWeight',
  'sacrificePumpTradeWeight',
  'countedPumpReserveWeight',
  'manaSacrificeLethalPenalty',
  'tokenManaBankWeight',     // wartość 1 many z tokena-bank (Treasure ≈ 3)
  // Batch 71 (Changeling Berserker, champion CR 702.72a): ofiara championa to
  // WYGNANIE, które wraca, gdy źródło opuści pole bitwy — strata jest
  // ODROCZONA, nie trwała. Pokrętło mówi, jaką część pełnej wartości stwora
  // liczymy jako realną stratę przy wygnaniu (0 = wygnanie darmowe,
  // 1 = wygnanie tak drogie jak poświęcenie).
  'championExileLossFactor',
  // PMSSB-84 (batch 71, Changeling Berserker): champion (CR 702.72a) BEZ
  // drugiego obiektu do wygnania = obowiązkowe poświęcenie samego źródła
  // zaraz po wejściu. Pomiar PRZED: rzut wyceniany na 73,8 w każdym stanie —
  // także przy pustym stole, gdzie karta i mana przepadały.
  'championNoHostPenalty',
  // PMSSB-85 (batch 71, Trumpet Blast): pump zbioru ATAKUJĄCYCH
  // (`buff_attacking_creatures`) nie miał w ścieżce CZARU żadnego odbiorcy —
  // bez celu w komendzie wpadał w karę „wzmacnianie przeciwnika” (−60).
  // Pomiar PRZED: −10 pkt w każdym stanie (także z dwoma atakującymi).
  // PMSSB-86 (batch 71, Anticipate): „look at the top N" przy PUSTEJ własnej
  // bibliotece to karta i mana za nic — pomiar PRZED: 32 pkt, czyli POWYŻEJ
  // passu (`impulseLookValue` daje −18, a baza czaru to ~50). Kara musi
  // przebić bazę; dotyczy wyłącznie ścieżki RZUTU (ścieżki zdolności/sagi
  // mają własne, działające bramki — nie ruszamy ich).
  'impulseEmptyLibraryPenalty',
  // PMSSB-86 (batch 71, Sphinx's Herald): koszt „poświęć po jednym stworze
  // każdego z kolorów" (Angel's Herald, batch 66; `sacrificeCreaturesByColors`)
  // nie był wyceniany W OGÓLE w ścieżce aktywacji — pomiar PRZED: aktywacja
  // +9 pkt, jakby trzy stwory były darmowe. Waga × suma strat wybranych ofiar
  // (ta sama miara co `resolve_sacrifice_choice`, L41).
  'coloredSacrificeCostWeight',
  'coloredSacrificeCardLoss',
  'setPumpNoAttackersPenalty',   // brak atakujących = efekt jałowy
  'setPumpTrickValue',           // atakujący ZABLOKOWANY, któremu pump poprawia wymianę
  'setPumpUnblockedPowerWeight', // punkt mocy ponad blokujących = obrażenia w twarz
  'tokenTimingSwing',          // wahnięcie okien instantu tokenowego (EOT-own/reakcja vs po-blokach)
  'tokenManaCostTieBreak',     // dogrywka kosztem czaru tokenowego (ten sam efekt → tańszy wygrywa)
  // M239/2 (audyt PR #83, znalezisko Z3): rodzina „damage w stwora" (baza,
  // waga mocy celu, premia lethal) usunięta — po M237/4 damageTargetValue
  // wycenia obrażenia MODELIEM PER-CEL (bezpieczny blok → do wyceny wartości
  // przeciwnika + juba lethal z połówką ceny stworzenia), więc te klucze były
  // MARTWYMI pokrętłami (tuner zmieniał je bez jakiegokolwiek wpływu). Gromadzenie
  // martwych parametrów zatruwa tablicę tune-card.mjs — wycinane u korzenia.
  'drawCardValue',           // wartość jednej dobranej karty (dawniej *6)
  'instantDrawFoeEndBonus', // PMSSB-3/F2: premia za instant-draw na EOT wroga (lustro M211/A1, 10)
  // PMSSB-91/F-91/6 (Batch 74, Memorial to Genius / Temur Banner): koszt
  // `sacrificeSelf` na ŹRÓDLE MANY (land/artefakt-rampa) nie miał ŻADNEJ ceny
  // w main1 — pomiar: aktywacja sac-draw 2 = 8,00 w main1/BoC/main2 identycznie,
  // a źródło (nietapnięte) wyparowywało z tury. Pro-player: poświęcaj DOPIERO,
  // gdy źródło jest tapnięte (mana już użyta) — wtedy nie tracisz produkcji.
  // Kara za poświęcenie NIETAPNIĘTEGO źródła many w swojej turze (0 = dawna cena).
  'manaSourceSacrificePenalty',
  'manaSourceSacrificeMinSources', // ile INNYCH źródeł many czyni poświęcenie darmowym
  'manaSourceSacrificeWarnAboveScore', // poniżej tego score kara jest zbędna (gra i tak odpada)
  // PMSSB-91/F-91/7 (Batch 74, Gylwain, Casting Director): ETB nadaje Rolę
  // NIETOKENOWEMU stworowi, więc kolejność w ręce ma cenę — pomiar PRZED:
  // Gylwain = 64,80 niezależnie od tego, czy na stole/ręce jest drugi stwór
  // (64,80 sam, 64,80 przy stworze na stole, 64,80 przy drugim w ręce), przez
  // co bot rzucał NAJPIERW drugi stwór (66,60) i tracił Rolę na zawsze.
  // Premia, gdy rzut Gylwaina jest POPRZEDZONY innym stworzonym czarem w tej
  // turze, i kara za rzut, gdy w ręce czeka tańszy stwór (0 = bez wymiaru).
  'setupBeforePayoffBonus',
  // Zgłoszenie właściciela 2026-11-08e (Inspiration): czysty instant-draw
  // dla siebie, rzucany z ręki, czeka na end step przeciwnika i nie wydaje
  // many kontestowanej przez inny rzucalny czar. Kara przebija bazę/dobór
  // (skala rodziny D); ×0 = zachowanie sprzed zgłoszenia. Poza klasą:
  // additionalCost (Village Rites), mieszane ridery, zdolności/triggery.
  'instantDrawHoldPenalty',
  // Zgłoszenie U/RT (2026-11-09, Renegade Tactics): cantrip z riderem
  // cant_block nie może sam nieść rzutu, gdy rider nie usuwa realnego
  // blokera w oknie ataku (CR 509.1b). Kara przebija spellBase+draw;
  // ×0 = zachowanie sprzed zgłoszenia. Wspólna dla cast/activate i okien
  // alternative-cost, w których odmowa zachowuje kartę (ręka/discover).
  'cantBlockCantripHoldPenalty',
  // PMSSB-15 (audyt taktyczny prewencji/fog, prevent_*): okna wartości
  // fog —właściciel (zgłoszenie B): „preventować u stworów które by lethal
  // dostały albo u siebie jeśli któryś z kreatur przeciwnika go zrani" +
  // odpowiedź na dmg-czar z lethalem. Helper fogWindowValue (L41: cast_spell
  // + rodzina darmowych rzutów).
  'fogWindowOwnTurnValue',        // własna tura: fog kasuje własny atak (M91, kara > max zysk)
  'fogWindowWastedValue',         // nic nie da się zapobiec: brak napastników / pełny wyciek (M236)
  'fogWindowChipValue',           // chip bez zagrożeń — najsłabszy realny wariant (dawna płaska premia)
  'fogWindowLethalSaveValue',     // dopłata: ratunek bota przed śmiercią w tym starciu (życie LUB poison)
  'fogWindowSavedCreatureValue',  // dopłata: mój stwór, którego ta walka by zabiła (lustro animate_linked 10)
  'preventEtbWindowBaseValue',    // PMSSB-15/F4: ETB-prewencji dla artifact-stworów — baza słabego okna
  // PMSSB-16 (walka bez fazy walki: fight + bite `damage_from_target_power`):
  // CR 701.14a–d (damage nie-bojowe — deathtouch/lifelink działają, first
  // strike nie). Helper `fightExchangeValue` (L41 dla fight+bite).
  'kickerReturnLandPenalty',  // kicker ze zwrotem lądu na rękę (Chocobo Kick): koszt tempa
  'fightBiteChipBase',        // bite: baza (stare 8) — chip bez killa
  'fightBitePowerWeight',     // bite: waga mocy dealera (stare 2)
  'fightBiteLethalBonus',     // bite: dopłata za zabicie ofiary (stare 15)
  'fightKillBase',            // fight: baza zabicia ofiary PRZEŻYWAM (stare 25)
  'fightKillPowerWeight',     // fight: waga mocy ofiary przy zabiciu (stare 2)
  'fightBiteMissPenalty',     // PMSSB-37/A: bite bez zabicia poza oknem walki (lustro damageTargetValue −80)
  'fightMissBase',            // fight: brak zabicia (stare 5)
  'fightTradeWorthWeight',    // fight (wymiana): waga różnicy ciał ofiary i walczącego (2p+t+mv)
  'fightTradeCardCost',       // fight (wymiana): koszt DODATKOWEJ karty (mojego stwora) w wymianie
  'fightWastedDeathExtra',    // fight: dodatkowa kara śmierci BEZ zabicia ofiary (musi przebić bazę)
  'fightTradeDownPenalty',    // PMSSB-95/F-95/3: wymiana w dół przy zabiciu (ofiara tańsza od mojego ciała)
  'landEtbPumpPerPoint',      // PMSSB-95/F-95/4: premia za punkt pumpa z ETB lądu (Sandstone Bridge)
  'bloodthirstMain2HoldPenalty', // PMSSB-96/F-96-1: trzymanie kreatury z Bloodthirst (bez haste) do main2
  'cantBlockInertTargetPenalty', // PMSSB-96/F-96-2: cel triggera „can't block" już niemogący blokować
  'fightLifelinkWeight',      // fight/bite: waga lifelinku obu stron (CR 701.14d — damage nie-bojowe)
  // PMSSB-17 (kradzież do końca tury — Act of Treason / Awaken / Insurrection):
  // czasowa zmiana kontroli (CR 110.2 właściciel ≠ kontroler; CR 514.2 — wraca
  // w cleanup PRZED ich turą, więc ZERO osi obronnej; CR 506.4 — zmiana kontroli
  // usuwa z walki). Wartość = JEDEN pewny atak z haste w właściciela + luki w
  // bloku + equipment (M257). Helper `gainControlValue`.
  'gainControlStealBase',     // kradzież: baza tempa (karta wraca — brak zysku trwałego)
  'gainControlAttackWeight',  // kradzież: waga mocy skradzionego (pewny atak w właściciela)
  'gainControlOpenValue',     // kradzież: wartość luki w bloku (skradziony wypada z ich blokujących)
  'gainControlEquipBonus',    // kradzież (M257): bonus za cel z equipmentem (niszczony riderem)
  'gainControlEquipPerItem',  // kradzież (M257): dopłata za każdy equipment na celu
  'gainControlOwnPenalty',    // kradzież (M231): kara celu własnego/braku (przebija bazę 50)
  // PMSSB-19 (search_library — CR 701.23b search/shuffle): rider szukania
  // w trzech ścieżkach (tabela ETB, cast_spell, activate_ability — L41).
  // Tutor = NAJLEPSZA karta kategorii (nie losowa — stąd baza > drawCardValue 6).
  'searchToBattlefieldBase',  // ląd na planszę (trwały ramp; stara ETB-10)
  'searchToHandBase',         // karta do ręki (selekcja > losowe dobranie 6)
  'searchLandScrewBonus',     // dopłata za ląd do ręki przy manascrew (moje lądy < 3)
  'searchTwoCardsValue',      // Final Parting (2 karty: ręka + grób = 9 + 7)
  'millFoeDeckOutWinValue',   // PMSSB-20: mill do 0 = wygrana przy ich dobraniu (CR 121.4)
  'millFoePressureWeight',    // PMSSB-20: waga presji deck-outu wroga (wyścig bibliotek)
  'millFoePressureCap',       // PMSSB-20: próg presji (ich karty po millu poniżej = rośnie)
  'millReanimateBonus',       // PMSSB-20: self-mill pod reanimację w ręce (combo)
  'millSelfTargetGuard',      // PMSSB-20: guard celowanego self-millu (−80 historyczne)
  // (PMSSB-8/F-L1b: 'ferociousLootExpected' usunięte — may-loot-rider
  // schodzi do LOOT_NET_VALUE; decyzja modalna ma literalny 5-vs-(−2).)
  // D (uwaga właściciela 2026-09-23c, Cemetery Recruitment): karta wracająca
  // z grobu do RĘKI jest warta nie tylko swoje ciało — bot musi ją jeszcze
  // RZUCIĆ, więc wartość rośnie z jej mana value, ale tylko do granicy
  // potencjału many bota (źródła na polu bitwy liczone NIEZALEŻNIE od
  // tapnięcia + pula). Osobne pokrętło strategii (jak creatureManaCostWeight),
  // nie reguła gry; 0 = powrót do wyceny po samym ciele (L50: koniec remisów
  // równocielesnych wariantów).
  'graveReturnManaWeight',   // punkty za każdy achievable punkt mana value odzyskanej karty
  // Rodzina „efektywność removalu" (B6 T1 — M234, zlecenie właściciela). Bot ma
  // maksymalizować wartość zdejmowanego stwora: preferować DROŻSZE cele (TMC to
  // publiczny proxy „ma unikalne zdolności" — PlayerView NIE niesie `abilities`,
  // ADR 0017, więc koszt many jest jedynym sygnałem tekstu karty), a przy tanich
  // celach zdejmować przede wszystkim te NIE DO PRZEJŚCIA w walce (deathtouch,
  // protekcja od mojego koloru). Deskryptory z widoku (manaCost, keywords,
  // protection), zero nazw kart (ADR 0002).
  'removalTmcWeight',        // waga TMC celu w wycenie usunięcia (proxy zdolności)
  'removalDeathtouchBonus',  // premia za zdjęcie stwora z deathtouch (nie do przejścia w walce)
  'removalProtectionBonus',  // premia za zdjęcie stwora z protekcją od mojego koloru
  'removalCombatHandledPenalty', // kara za marnowanie removalu na TANI cel, którego bloker i tak zabije w walce
  // M247 (audyt Żywym Testerem, 2026-08-28 — Banishment Decree za 5 many
  // w Great Furnace): CZYSTY LĄD (typu Land, nie Creature — np. ląd
  // artefaktowy) jako cel efektu niszczącego/odbijającego nie zdejmuje ze
  // stołu ANI jednej wartości bojowej; właściciel odtworzy go za darmo, a
  // odesłanie na wierzch biblioteki zwraca go przy następnym doborze.
  // Kara musi PRZEBIĆ bazę czaru (+50) i premię removalu, żeby wariant
  // zszedł poniżej passu (wzec M237/2 — trywialny cel kontry).
  'removalPureLandPenalty',  // kara za removal/odbicie kierowane w czysty ląd przeciwnika
  // N (zgłoszenie właściciela 2026-10-29, Wretched Banquet): kara za rzut
  // `destroy_if_least_power` w cel, który NIE ma najmniejszej mocy na stole —
  // warunek efektu (CR 608.2b) nie zajdzie, czar fizzluje (silnik zwraca
  // `ok: true`, więc bot nie dostaje sygnału zwrotnego). Musi przebić bazę
  // czaru (50) RAZEM z premią removalu (22 + 2×P/T + bonus TMC), dlatego 120.
  'leastPowerRemoveFizzlePenalty',
  // O (zgłoszenie właściciela 2026-10-29, Plague Reaver): kara za RZUT
  // stworu, którego trigger to „sacrifice each other creature you control”
  // (powtarzalny, co end step) przy niepustej własnej planszy. Właściciel:
  // „rzucenie tej karty ma sens tylko wtedy, gdy bot nie ma na stole innych
  // kreatur”. Wartość musi przebić całe ciało karty (6/5 ≈ 75), stąd 200.
  'selfSacrificeWrathOwnBoardPenalty',
  // O2 (zgłoszenie właściciela 2026-10-29): próg „mega armia” przeciwnika —
  // dopiero powyżej tylu punktów MOCY wrogich stworów oddanie własnego
  // stworu z trigerem „sacrifice each other creature you control” ma sens
  // (przeciwnik poświęci własną planszę). Właściciel wskazał 12.
  'giftedSelfSacrificeMinEnemyPower',
  // O2: waga straty wroga przy oddaniu takiego stworu (Σ cena ciał wrogich
  // stworów, które padną w jego end stepie).
  'giftedSelfSacrificeEnemyLossWeight',
  // M235: Benevolent Blessing uses this as a hold score when no lethal-damage
  // threat exists; a Main 1 or combat step alone does not open its window.
  // Static-quality protection Auras retain the existing timing-penalty path.
  'flashAuraOffWindowPenalty', // kara: flash-aura pump poza oknem sztuczki bojowej (uwaga G)
  'flashProtectionAuraOffWindowPenalty', // kara, gdy wybrana ochrona nie zatrzymuje lethal
  // K (zgłoszenie właściciela 2026-10-08, Village Bell-Ringer): kara za rzut
  // kreatury z flash ZA WCZEŚNIE (we własnej turze albo w turze przeciwnika
  // przed deklaracją atakujących) — sztuczka bojowa trzymana do okna zaskoczenia.
  'flashCreatureEarlyWindowPenalty',
  // Rodzina „aura” (M257 r4, B6 T1) — wycena rzutu aury/bestow w
  // cast_permanent. Dotąd magiczne stałe w bloku aury scoreCommand: baza
  // buffa 66, unieruchomienie stwora wroga/własnego (auraIsHostile:
  // „doesn't untap”, „can't attack”), jałowa aura (brak celu, losesKeywords
  // na stworze bez keyworda) i czysta ochrona (protection: z zagrozeniami /
  // bez). Deskryptory: aura/bestow + losesKeywords/protection/pump (ADR
  // 0002). Domyślne == dawne stałe co do punktu (kontrakt B6 T0).
  'auraBase',                    // baza za rzucenie BUFF-aury na własnego stwora (dawniej 66)
  'auraBuffWorthWeight',         // waga (moc+pump) gospodarza w wycenie buff-aury (dawniej *2)
  'auraHostileEnemyBase',        // baza za UNIERUCHOMIENIE stwora wroga (dawniej 55)
  'auraHostileEnemyWorthWeight', // waga worth (moc+wytrzymałość) unieruchamianego stwora wroga (dawniej *2)
  'auraHostileOwnPenalty',       // kara za unieruchomienie WŁASNEGO stwora (dawniej -70)
  'auraHostileWorthWeight',      // waga worth unieruchamianego stwora w karze (własny + losesKeywords) (dawniej *1)
  'auraNoTargetPenalty',         // kara za aurę bez legalnego celu (hostile bez celu / buff bez gospodarza) (dawniej -50)
  'auraLosesKeywordsWastedPenalty', // kara za losesKeywords na stworze BEZ żadnego z odbieranych keywordów (dawniej -80)
  'auraKeywordFreshValue',         // M431: wartosc SWIEZEGO grantu slowa-kluczowego aury (zwierzece `auraLosesKeywordsWastedPenalty`, lustrzana strona te samej klasy)
  'auraKeywordRedundantPenalty',   // M431: kara za KAZDY grant, ktorego gospodarz juz ma (duplikat zdolnosci nic nie dodaje)
  'auraKeywordAllWastedPenalty',   // M431: kara, gdy WSZYSTKIE granty sa jałowe (musi przebic baze aury — wzor: auraLosesKeywordsWastedPenalty)
  'untapChoiceLockValue',          // M431: baza za to, że źródło zostaje w tapie i trzyma WROGI byt (CR 502.3)
  'untapChoiceOwnLockPenalty',     // M431: kara za trzymanie w tapie źródła, które unieruchamia WŁASNY byt
  'untapChoiceSourceTapCost',      // M431: koszt pozostawienia w tapie źródła ze zdolnością {T} / stworzenia do ataku
  'auraProtectionNoThreatPenalty',  // kara za czystą ochronę, gdy przeciwnik nie ma zagrożeń tej jakości (dawniej -40)
  'auraProtectionBase',          // baza czystej ochrony przy istniejących zagrożeniach (dawniej 20)
  'auraProtectionThreatWeight',  // waga LICZBY zagrożeń, przed którymi aura chroni (dawniej *12)
  // Zgłoszenie właściciela G (2026-09-11): aury na GRACZU (CR 303.4 „Enchant
  // player", klątwy). Cel-gracz nie jest permanentem, więc ścieżka „gospodarz
  // na polu bitwy" wyceniała oba warianty celu TAK SAMO (zmierzone: -45 dla
  // curse->wróg i curse->siebie) — klątwa na siebie nie była odróżniona od
  // klątwy na wroga, a bot w ogóle klątw nie rzucał.
  'curseEnemyBase',              // zysk z klątwy rzuconej na PRZECIWNIKA
  'curseSelfTargetPenalty',      // kara za klątwę na WŁASNEGO gracza (właściciel: -1000)
  // PMSSB-83 (batch 71, Curse of the Bloody Tome): klątwa to efekt POWTARZALNY
  // (mill zaczarowanego gracza w każdym podtrzymaniu), a wycena była płaska —
  // pomiar: 36 pkt niezależnie od tego, czy wrogowi zostało 25 kart, czy 1
  // (przy 1 karcie i millu 2 kolejne podtrzymanie to WYGRANA). Waga mówi, ile
  // „jednego podtrzymania” millu wchodzi w cenę rzutu (skala `foeMillValue`,
  // czyli ta sama, co presja deck-outu przy zwykłym millu).
  'curseMillUpkeepWeight',
  // Zgłoszenie właściciela C (2026-09-10, Gurmag Drowner): Exploit przy 5
  // kartach w bibliotece — trigger miele 3 (`look_top_put_one_hand_rest_grave`,
  // amount 4), a ofiara była liczona tylko z P/T, więc użyteczny latający stwór
  // był „tani" prawie jak token. Właściciel: exploit tylko przy DUŻEJ
  // bibliotece (~15+) i ofiara = token bez zdolności.
  'exploitSkipBase',             // zysk z POMINIĘCIA exploita (punkt odniesienia)
  'exploitBase',                 // bazowy zysk z wykonania exploita
  'exploitDeckOutPenalty',       // kara, gdy mill exploita sięga dna biblioteki (CR 121.4/704.5b)
  'exploitThinLibraryPenalty',   // kara za exploit przy cienkiej bibliotece (ryzyko deck-outu)
  'exploitSafeLibraryMargin',    // minimalny ZAPAS kart po millu, żeby exploit był bezpieczny
  'exploitVictimKeywordWeight',  // waga keyworda ofiary (latanie itd. = realna wartość)
  'exploitVictimAbilityWeight',  // waga zdolności ofiary z rejestru (użyteczny stwór)
  'exploitTokenDiscount',        // premia za poświęcenie TOKENU (zamiast karty)
  // Znalezisko właściciela B (2026-09-17, Silumgar Butcher): exploit
  // DEBUFFUJĄCY (-X/-X) jest wymianą, nie darmowym zyskiem — wchodzi tylko
  // gdy zabija wrogi stwór (a), a ofiara jest tańsza niż zabijany (TMC) albo
  // zabijany niesie istotne walory (keywordy/zdolności/aury) (b).
  'exploitNoKillPenalty',        // kara, gdy debuff exploita nie zabija NICZEGO (schodzi pod skip)
  'exploitKillAssetMargin',      // próg „istotnych walorów" zabijanego (keywordy/zdolności/aury)
  'exploitKillAuraValue',        // wartość aury przyklejonej do zabijanego (ginie z nim, CR 704.5m)
  'exploitFaceDownEntryCost',    // TMC permanentu twarzą w dół (CR 708.2a: mana value 0; zapłacono {3})
  // PMSSB-36 (Vulturous Aven, zgłoszenie właściciela 2026-10-02): exploit
  // z zyskiem/kosztem własnych zasobów liczony NETTO (zysk − cena ofiary).
  'exploitThinBoardPenalty',     // kara, gdy po wymianie mam < 2 stworów, a wróg ma stwory
  'exploitNetMargin',            // minimalna NADWYŻKA netto, żeby poświęcić (remis = skip)
  // PMSSB-36/C: wypłata triggerów-licznika nosiciela na polu (Opus, Pangolin).
  'boardPayoffWeight',           // waga wartości licznika/dobrania/tokenu przy rzucie czaru/permanentu
  // PMSSB-39: payoffy z efektem tymczasowym (prowess, Jeskai Devotee, Kulrath Mystic).
  'tempPumpTrickValue',          // wartość pumpu, który zmienia wynik walki (skala tricku z czaru)
  'tempPumpStackSaveBonus',      // ratunek przed pewnymi obrażeniami na stosie; 0 = dawny model
  'namedCreatureEntryWeight',     // dynamiczny pump przy wejściu nazwanych stworów; 0 = dawny model
  'tempPumpFaceDamageValue',     // za punkt mocy pumpu przy niezablokowanym ataku (skala drainu ETB)
  'tempPumpBlockOdds',           // szansa, że wróg zablokuje atakującego, gdy ma do tego blokera
  // PMSSB-40: wymiar NIETAPNIĘCIA przy payoffach rzutu — rider `vigilance`
  // (Kulrath Mystic) i untap nosiciela (Steelfin Whale). Jedna miara
  // `untappedBodyDefense` = waga × drabina tapnięcia CIAŁA (PMSSB-32:
  // wytrzymałość = wartość obronna), więc ×0 odtwarza stan sprzed zmiany.
  'payoffUntappedBodyWeight',    // waga wartości nietapniętego ciała w obronie przy payoffie rzutu
  // PMSSB-41/A (zgłoszenie właściciela, Weftblade Enhancer): rzut za WARP to
  // odesłanie karty na wygnanie w kroku końcowym — sens ma tylko, gdy rzut
  // normalny jest nieosiągalny, a trigger wejścia ma GODNY cel na stole.
  'warpEtbHostMin',              // próg „stwór wart wzmocnienia" (tokeny/gołe 2/2 poniżej)
  'warpFutileEtbPenalty',        // kara, gdy trigger wejścia z celem nie ma godnego gospodarza
  'warpRedundantPenalty',        // kara, gdy rzut normalny TEJ karty jest oferowany (warp = strata karty)
  'warpRecastEtbWeight',         // waga DRUGIEGO ETB z recastu po warp (rzut z exile za koszt many)
  // PMSSB-51 (kolejka 4, etap 2 planu PMSSB-47 — karta demonstrująca:
  // Idyllic Grange, ląd z ETB „+1/+1 na target creature you control"): kara,
  // gdy permanent z takim triggerem wchodzi BEZ legalnego celu (ETB przepada).
  'castFutileEtbPenalty',        // kara za wejście permanentu, którego ETB z celem nie ma celu
  // Uwaga z gry B (2026-10-11): trwała animacja artefaktu jest głównym
  // payoffem nosiciela; ciało bez godnego celu czeka, poza ratunkiem od lethalu.
  'linkedAnimationFutilePenalty', // kara za rzut bez artefaktu wartego animacji
  // PMSSB-56 (pomiar storm × ward i storm × kontra): kara za zapłatę ratującą
  // KOPIĘ czaru, której efekt nie kumuluje się na tym samym celu (na stosie
  // wisi inna instancja tej samej karty z tymi samymi celami) — dotyczy wardu
  // (`resolve_ward_pay_choice`) i zapłaty kontrującej
  // (`resolve_counter_pay_choice`); bot odmawia i zachowuje efekt po stronie
  // instancji pozostawionej na stosie.
  'redundantCopyPayPenalty',     // ≥ 61 (ward: 80−kara<20) i ≥ 76 (kontra: 85−kara<10)
  // PMSSB-41/C (zgłoszenie właściciela, Wedgelight Rammer): Station dokłada
  // charge równe MOCY tapowanego stwora, więc wycena liczy realny postęp
  // (nadmiar ponad próg = 0) i premię za DOMKNIĘCIE progu (artefakt → stwór).
  'stationCloseBonus',           // premia za aktywację, która domyka próg charge
  // PMSSB-37/C: zapłata {N} triggera vs inny rzut tej tury (Oreplate Pangolin).
  'optionalPayBlockedCastMin',   // próg wyniku rzutu, który bot realnie chce wykonać (zablokowany zapłatą)
  'optionalPayCastScoreWeight',  // zysk triggera musi przebić tę wagę × wynik zablokowanego rzutu
  // Zgłoszenie właściciela B (2026-09-11, Chronic Flooding + Curiosity): bot
  // z ~9 kartami w bibliotece tapował ląd, który miele mu 3 karty na każde
  // tapnięcie, i dokładał własnemu stworowi aurę z powtarzalnym „draw a card".
  // Wspólna kara za uszczuplanie WŁASNEJ biblioteki (CR 121.4/704.5b),
  // sterowana danymi karty (ADR 0002) — patrz `libraryLossPenalty`.
  'libraryDeckOutPenalty',       // kara, gdy strata sięga dna biblioteki (deck-out = przegrana)
  'libraryThinPenalty',          // kara bazowa, gdy po stracie zapas < librarySafeMargin
  'libraryThinPerCardPenalty',   // dopłata za każdą kartę brakującą do bezpiecznego zapasu
  'librarySafeMargin',           // minimalny zapas kart po stracie (właściciel: ~20)
  // I (uwaga właściciela 2026-09-23c, Chronic Flooding): zapas wymagany, gdy
  // płatność/tapnięcie sięga po źródło, którego tapnięcie miele bibliotekę
  // („nie tapować przy bibliotece < ~30 kart", mill 3). Osobne pokrętło, bo
  // to ryzyko POWTARZALNE (każde tapnięcie), a nie jednorazowy dobór z karty.
  'libraryTapSafeMargin',        // minimalny zapas kart po mielącym tapnięciu (właściciel: ~30)
  'repeatLibraryDrainTurns',     // horyzont: ile odpaleń powtarzalnego triggera zakładamy
  // PMSSB-91/F-91/5 (Batch 74, Mirelurk Queen): trigger doboru, którego WARUNEK
  // jest ZEWNĘTRZNY wobec karty („whenever one or more nonland cards are
  // milled" — mielenie kogokolwiek), a sama karta nie jest silnikiem doboru.
  // Drabina `repeatLibraryDrain` karze go jak samodzielne źródło (biblioteka
  // 20 → kara 60+6×brak), więc bot odmawiał rzutu Mirelurka przy 12 kartach
  // i wyceniał go o 70 pkt niżej niż ciało (pomiar: 7,81 vs 78,01 przy 30).
  // Wartość 0 = dawna (pełna) kara; 1 = kara zdyskontowana wagą horyzontu.
  'externalTriggerDrainScale',   // udział kary bibliotecznej dla triggerów o warunku zewnętrznym
  // PMSSB-91/F-91/2 (Batch 74, Frilled Sea Serpent): aktywowana nieblokowalność
  // na SAMYM źródle. Gałąź ETB (cel) filtruje kandydatów przez
  // `attackerCanBeBlocked`, gałąź samo-celu nie filtrowała NICZEGO — pomiar:
  // 39,00 identyczne przy pustym stole wroga i przy blokerze 6/7 (L41).
  'selfEvasionWastedPenalty',    // kara, gdy ewazji nie ma czym zablokować (0 = dawna pełna wartość)
  // PMSSB-91/F-91/1 (Batch 74, Saltfield Recluse): debuff mocy wyceniany
  // 4 × |Δpower| niezależnie od tego, ile mocy cel realnie ma (4/4 → 35,00,
  // 6/7 → 35,00, 1/1 → 35,00). Na atakującym redukcja obrażeń jest ograniczona
  // jego mocą — nadwyżka debuffu nie kupuje nic.
  'negativePumpPowerCap',        // 1 = liczba zdjętych obrażeń ograniczona mocą celu (0 = po staremu)
  // PMSSB-91/F-91/3 (Batch 74, Arrow Storm): czar z `amountIfRaid`, zagrany
  // PRZED deklaracją ataku, pali wariant „5 zamiast 4" na zawsze. Wzorzec
  // `holdForAddendum` (M139/Addendum) — ta sama klasa: niższa liczba obrażeń.
  'raidHoldBonus',               // kara-dopłata za rzut bez Raidu, gdy atak jest jeszcze możliwy
  // G (zgłoszenie właściciela 2026-11-21, Glorifier of Suffering): refleks
  // „poświęć stwora/artefakt → +1/+1 na dwóch celów" nie jest wart ZDROWEGO
  // permanentu — bot palił super fajny artefakt za 4 many dla marnej
  // licznikowej zapłaty. Strażnik nakłada ujemny wynik na zdrowych
  // kandydatów (wyjątki właściciela: obca aura, TMC ≤ 1, token 1/1 bez
  // zdolności); 0 = dawne `40 − strata` dla każdego (anti-over-fix M429).
  'counterReflexSacrificeGuard', // 1 = zakaz poświęcania zdrowych permanentów (0 = po staremu)
  // H (zgłoszenie właściciela 2026-11-21, Epic Experiment): dwa removaly
  // celowane w TEN SAM obiekt — czar rzucony wcześniej leży na dole stosu
  // i rozstrzyga się PO drugim; zabójstwo drugim unieważnia jego cel
  // (CR 608.2b) i pierwszy fizzluje (log: Summary Judgment zabija Pilgrim's
  // Eye → Piercing Rays „cel nielegalny — bez efektu"). Kara za zdublowany
  // cel usuwania MOJEGO stosu przechyla remis wariantów na drugą istotę
  // („zamiast w dwie różne"); 0 = dawne „pierwszy z listy" (anti-over-fix).
  'stackRemovalDuplicationPenalty', // kara za cel zajęty przez mój czar na stosie (0 = po staremu)
  // J (zgłoszenie właściciela 2026-11-21, Containment Membrane): wroga aura
  // unieruchamiająca (doesntUntap/cantAttack/pompa ujemna…) na MOIM stworze
  // czyni gospodarza NIEPEŁNOSPRAWNYM — buforowanie go aurą lub equipmentem
  // to marnowanie karty („sprawdzać czy cel jest pełnosprawny, a jeśli ma
  // wrogą aurę to nie powinien go wyposażyć"). Kara w ścieżce wyboru
  // gospodarza (cast_permanent dla aury + equip w activate_ability);
  // 0 = dawne zachowanie (wycena gospodarza po P+T).
  'disabledAttachTargetPenalty', // kara za gospodarza z wrogą aurą (0 = po staremu)
  // F1 v2 (uwaga właściciela 2026-09-23d, Veiled Ascension): efekt zakrywający
  // kartę z biblioteki (cloak — CR 701.58a) ZAMIENIA ją na permanenta 2/2
  // z wardem, a nie marnuje jak mill czy dobranie — więc „you may” jest
  // opłacalne ZAWSZE; karę nakładamy dopiero, gdy własna biblioteka spadnie
  // pod próg (jedyna realna strata to deck-out, CR 121.4).
  'cloakLibraryFloor',           // biblioteka < próg ⇒ „pass” (właściciel: 10)
  'cloakThinLibraryPenalty',     // kara za cloak przy cienkiej bibliotece (> 50 ⇒ schodzi pod „pass”)
  'libraryDrainFloor',           // J2 (właściciel 2026-11-23): uniwersalna podłoga drenażu — PO drenażu ≥ próg (10)
  // M429 (zlecenie właściciela 2026-09-24e — karty batcha 59, „P1 Mutagen"):
  // rodzina „licznik na wskazanym celu". Dotąd licznik na WŁASNYM stworze był
  // wart płasko 8 + 4·amount w OBU bliźniaczych gałęziach (czar i aktywacja),
  // więc wszystkie gospodarze remisowały (pomiar: 14/14/14 dla tokena 1/1,
  // Cryptida 2/3 i Hill Gianta 3/3) i bot brał pierwszą ofertę — najczęściej
  // najsłabsze ciało (L50). Model z precedensu aury-buffa (M257 r4: „opłaca się
  // tym bardziej, im większy gospodarz" — tam waga 2 na mocy i 1 na
  // wytrzymałości): wartość licznika rośnie z WAGĄ CIAŁA gospodarza, a dwa
  // terminy taktyczne rozstrzygają remisy wartości:
  //  - `counterCombatBonus` — licznik, który POPRAWIA wynik toczonej walki
  //    (M218/2 `pumpImprovesOutcome`), kupuje coś TERAZ (żywy bloker/lethal);
  //  - `counterDoomedHostPenalty` — licznik na gospodarzu SKAZANYM w tej turze
  //    (M236/2 `permanentDoomedThisTurn`) ginie razem z nim, więc nie kupuje
  //    NIC: wartość licznika jest ZEROWANA do −kara (nie zmniejszana), żeby
  //    aktywacja zeszła pod „pass" niezależnie od wielkości ciała („wielki, ale
  //    martwy" to nadal zero) — L3: kara musi przebić bazę aktywacji.
  // Domyślne wartości są PRZEMYŚLANE, nie wytunerowane (zlecenie): baza 2 + waga
  // gospodarza 2 × worth(1/1)=3 odtwarza dawną stałą 8 co do punktu, więc
  // NAJSŁABSZY gospodarz nie traci na wartości (kontrakt B6 T0 dla przypadku
  // z obserwacji), a różnicę zyskują realne ciała. Pomiar PO na ścieżce bota
  // (audyt PR #136, F-3): token 1/1 → 14, Cryptid 2/3 → 22 (+8), Hill Giant
  // 3/3 → 26 (+12); worth = moc×2 + wytrwałość, więc 2/3 = 7, 3/3 = 9.
  'counterBase',                 // baza licznika przy gospodarzu-wzorcu 1/1 (dawna 8 = 2 + 2·3)
  'counterAmountWeight',         // wartość każdego punktu licznika (dawna *4)
  'counterHostWorthWeight',      // waga ciała gospodarza (moc×2 + wytrzymałość), wzorzec aury
  'counterCombatBonus',          // premia, gdy licznik poprawia wynik WALKI, która trwa
  'counterDoomedHostPenalty',    // kara, gdy gospodarz ginie w tej turze mimo licznika
  // PMSSB-23 (F2/F3) — dalszy ciąg rodziny liczników. Pomiar PRZED: wrogi
  // licznik nie widział, w co trafia (3× stun na 6/6 trample = 3× stun na 1/1,
  // oba 62 pkt; `-1/-1` na 3/3 = na 6/6, oba 16), więc cel wybierała kolejność
  // enumeracji — a rider „połóż licznik na KAŻDYM moim stworze z licznikiem"
  // (Lifecrafter's Gift, Vaan Street Thief) nie miał gałęzi wcale: 1, 2 i 4
  // odbiorców dawało tę samą ocenę (74/74/74). Miara zagrożenia jest TA SAMA co
  // w PMSSB-21 (`opponentTargetThreatWeight`: 0,5 × (moc·2 + wytrzymałość)
  // z limitem): wybór między ocalałymi celami rozstrzyga wartość celu, a limit
  // trzyma dopłatę poniżej progu dobicia (30 + 2·moc), żeby „zabij 1/1" nie
  // przegrało z „osłab 8/8". Dopłata za odbiorcę ridera to sam przyrost
  // licznika (równy `counterAmountWeight`) — termin ciała i okna walki należą
  // do efektu celowanego, który `counterHostValue` już wycenił z kontekstem.
  'counterThreatWeight',         // dopłata za zagrożenie celu wrogiego licznika (worth × waga)
  'counterThreatCap',            // limit dopłaty — dobijanie zostaje wyżej
  'counterSpreadPerRecipient',   // rider „na każdy mój stwór z licznikiem" — za odbiorcę
  // PMSSB-23 (F4/F5) — OKNA, w których trwały licznik kupuje coś konkretnego.
  // Pomiar PRZED: wszystkie trzy były niewidoczne — licznik na 2/2 z Flying
  // = na 2/2 z Menace = na wanilii 2/2 (68/68/68), a ten sam czar w Głównej 1
  // (przed walką, którą licznik rozstrzyga) był warty tyle, co w Głównej 2
  // (70/70), choć ten drugi musi jeszcze przetrwać turę przeciwnika, zanim
  // cokolwiek zrobi (`counterCombatBonus` zapala się tylko dla walki, która
  // TRWA — `pumpImprovesOutcome` zwraca null poza walką). Wartości:
  //  - `counterEvasionBonus` 5 — około jednego punktu ciała (waga ciała to
  //    2 × worth, więc krok 2/2→3/3 = 6): ewazja jest warta tyle, co odrobina
  //    ciała, nie cały stwór; dopłata zapala się tylko, gdy przeciwnik MA
  //    blokujących, ale nie dosięgnie gospodarza (inaczej nie rozstrzyga
  //    wyboru celu — patrz `hostEvadesBlockers`);
  //  - `counterLateWindowPenalty` 4 — tyle, ile baza okna M179/C dla grantu
  //    („zdąży pomóc w tej walce”), bez mnożnika za liczbę keywordów; to KARA
  //    za Główną 2/fazę końcową, nie premia za Główną 1 (kotwica anty-over-fix
  //    M429 — wycena okna głównego zostaje dawna). Szkic planu miał premię
  //    `counterPrecombatBonus`; pokrętło nigdy nie weszło do kodu (audyt #147, F2);
  //  - `counterLethalClockBonus` 50 — istniejąca konwencja „moc ≥ życie
  //    przeciwnika” (jak w gałęzi obrażeń od mocy), daleko poniżej 1000 za
  //    dowiedzioną wygraną: licznik sam nie wygrywa, atak trzeba jeszcze
  //    zadeklarować.
  'counterEvasionBonus',         // gospodarz, którego ataku przeciwnik nie zatrzyma
  'counterLateWindowPenalty',    // kara, gdy walka tej tury już za nami (Główna 2 / faza końcowa)
  'counterLethalClockBonus',     // licznik domyka grę: moc ≥ życie przeciwnika, atak nie do zatrzymania
  // Zgłoszenie D (2026-11-05): instant z trwałym licznikiem statystyk to
  // combat trick — poza oknem walki bot ma go TRZYMAĆ, a nie rzucać „bo ma
  // manę”. Kara jest na poziomie rzutu (nie efektu) i świadomie większa niż
  // typowa suma baza czaru + płaska wartość licznika, żeby decyzja zapadła
  // też dla dużego gospodarza; okna-wyjątki (walka, która trwa, niespodzianka
  // blokująca po ataku wroga, domknięcie gry) liczy bot, nie parametr.
  // ×0 = zachowanie sprzed zgłoszenia D (anty-over-fix jak w rodzinie M429).
  'counterInstantHoldPenalty',   // kara za instant-liczniki rzucone poza oknem walki
  // Zgłoszenie D etap 7: ta sama zasada dla instantu „pump własnego stwora +
  // ugryzienie z niego” (`damage_from_target_power`) — ugryzienie zabijające
  // poza walką było wyceniane jak usunięcie, więc bot przepalał trik
  // w podtrzymaniu. Osobne pokrętło, bo skala ugryzienia (usunięcie) jest
  // inna niż licznika; ×0 = zachowanie sprzed etapu 7.
  'pumpBiteHoldPenalty',         // kara za pump+ugryzienie rzucone poza oknem walki
  // Zgłoszenie D etap 8 (K4a): instantowe obrażenia w twarz przeciwnika
  // poza walką i bez domknięcia gry to spalona karta — burn czeka na moment
  // śmiertelny albo odpowiedź w walce. `damageTargetValue` daje twarzy
  // dodatnią proporcję życia (6 + 40·udział), co przy bazie czaru przebijało
  // pas już przy 20 życia. ×0 = zachowanie sprzed etapu 8.
  'faceBurnHoldPenalty',         // kara za instant-burn w twarz poza walką bez lethal
  // Zgłoszenie D etap 9 (K4b): instant-removal we własnym podtrzymaniu lub
  // kroku dobrania — decyzja zapada przed główną fazą bez żadnej pilności,
  // więc bot ma poczekać (ta sama karta, lepsza informacja). ×0 = dawne.
  'removalUpkeepHoldPenalty',    // kara za instant-removal we własnym upkeep/draw
  // Zgłoszenie D etap 11 (K6): ta sama rodzina timingu — tokeny z instantu
  // przed główną fazą nic nie zyskują, a tracą wartość zaskoczenia w turze
  // wroga. ×0 = zachowanie sprzed etapu 11.
  'tokenUpkeepHoldPenalty',      // kara za instant-tokeny we własnym upkeep/draw
  // M429 („P2 Memory's Journey"): rodzina „wtasowanie kart z grobu do
  // biblioteki". Dotąd efekt był wart płasko 4 + 2·karty (NIEZALEŻNIE od stanu
  // biblioteki — pomiar: 58 pkt przy 30 i przy 12 kartach, a wariant z ZERO
  // wybranych kart też dawał 58), więc bot rzucał czar „na zero kart" i bez
  // żadnej presji deck-outu, tracąc kartę z ręki. Model z istniejącej rodziny
  // bibliotecznej (D/M162: `librarySafeMargin` + kara per karta, CR 121.4/
  // 704.5b): karty wracają do BIBLIOTEKI, więc kupują czas tylko wtedy, gdy
  // biblioteka jest cienka — inaczej instant czeka na realne zagrożenie
  // (wzorzec „trzymaj czar na okno", M235). Karne warianty schodzą pod „pass"
  // (L3: kara musi przebić bazę czaru i wartość zwrotu).
  'graveyardShuffleBase',        // wartość samego zwrotu (dawna 4, gdy karty wracają)
  'graveyardShuffleCardValue',   // wartość każdej wracającej karty (dawna *2)
  'graveyardShuffleRescueWeight',// dopłata za kartę, gdy biblioteka jest pod progiem
  'graveyardShuffleNoPressurePenalty', // kara, gdy biblioteka jest zdrowa (czekaj na okno)
  'graveyardShuffleEmptyPenalty',// kara, gdy nie wraca ŻADNA karta (efekt jałowy)
  // M429 („P3 Charismatic Vanguard"): rodzina „masowy pump/debuff do końca
  // tury". Czar miał tę wycenę od M106/Z7 (okno walki: pump wygasa w cleanup,
  // CR 514.2, więc poza walką nie kupuje nic), ale AKTYWOWANA ZDOLNOŚĆ nie
  // miała żadnej — bot dostawał gołe `score = 2` i przepalał {4}{W}
  // w Głównej 1 (pomiar: 2 pkt w każdym kroku tury). Te same stałe wyjęte pod
  // nazwy (kontrakt B6 T0: domyślne == dawne wartości) + jedna ścieżka dla obu
  // gałęzi (L41 — bliźniacze gałęzie, jedna reguła).
  'teamPumpPerCreature',         // wartość za każdego objętego stwora (dawna *6)
  'teamPumpEmptyPoolPenalty',    // kara, gdy nie ma kogo objąć (dawna -30)
  'teamPumpNoChangePenalty',     // kara, gdy pump nie zmienia wyniku walki (dawna -25)
  'teamPumpSorceryOffWindowPenalty', // kara dla sorcery poza własną Główną 1 (dawna -60)
  // PMSSB-21 (mikro, 2026-09-29): rodzina „cel wskazywany przez przeciwnika"
  // (`resolve_opponent_target` — Cuombajj Witches, drugi cel obrażeń wskazuje
  // przeciwnik; CR 601.2c). Nowy dowód: audyt remisów 190/190 rozróżnialnych
  // w tej decyzji (gałąź „ocalały wrogi stwór" miała gołą stałą 30).
  'opponentTargetFoeBase',      // kotwica: dawna stała 30 dla ocalałego wroga
  'opponentTargetThreatWeight', // dopłata za zagrożenie celu (moc·2+wytrz) — ×0 = dawna wartość
  'foodKeepValue',      // PMSSB-22: wartość ZACHOWANEGO Food (3 życia) — ×0 = dawne „zawsze poświęcaj”
  'foodDecisiveBonus',  // PMSSB-22: dopłata, gdy większy wariant zmienia wynik walki, a mniejszy nie
  // O3/U5 (audyt #146, fala 2026-10-01): próg „mało życia” i mnożnik ceny
  // zatrzymania Food siedziały w kodzie bota jako twarde `10` i `2`.
  // Kotwica anty-over-fix: próg 0 wyłącza podwojenie (mnożnik przestaje
  // działać), mnożnik 1 = brak dopłaty under pressure.
  'foodKeepLowLifeThreshold',   // próg życia, od którego Food jest cenniejszy (dawniej stała 10)
  'foodKeepLowLifeMultiplier',  // mnożnik wartości Food pod presją życia (dawniej stała 2)
  'opponentTargetThreatCap',    // limit dopłaty, by nie zbliżyć się do progu dobicia (100+2·moc)
  // PMSSB-24 (F1) — KOLEJNOŚĆ kart, które zostają na wierzchu po scry/surveil.
  // CR 701.22a („the rest on top of your library in any order") i 701.25 dają
  // graczowi wybór kolejności, a silnik oferuje permutacje
  // (`game-state.js:7149-7160`). Pomiar PRZED (sonda pmssb24-scry-przed.mjs):
  // `resolve_scry` liczył tylko `bottomIds`, więc 6 permutacji keep-all
  // remisowało po 20 i wybór padał na pierwszą z listy; przy surveil było
  // gorzej — `keepsOrder ? 1 : 0` premiowało kolejność ORYGINALNĄ, więc
  // świadome ułożenie przegrywało 21:20. Karta pierwsza na wierzchu jest
  // dobierana najbliższym drawem, kolejne później (możemy ich nie dożyć),
  // więc ten sam zbiór kart jest wart więcej, gdy lepsza karta leży wyżej.
  'scryOrderWeight',             // waga różnicy względem układu pierwotnego (×0 = dawny remis)
  'scryOrderDiscount',           // ile warte jest każde przesunięcie karty w głąb wierzchu
  // PMSSB-24 (F3/F4) — kontekst, którego wycena karty nie znała.
  // F4: `cardKeepValue` nie czytała ręki, więc ręka z czterema kartami dawała
  // tę samą wycenę co ręka pusta (pomiar P5: 12/12 = 12/12). Druga i kolejna
  // kopia TEJ SAMEJ karty jest warta mniej (dwóch naraz nie zagramy); lądy są
  // poza regułą, bo ich nasycenie obsługuje istniejący próg 3 w ręce / 6 na
  // stole. ×0 = dawna wycena bez względu na duplikaty.
  // F3: surveil kładzie kartę do GROBU (CR 701.25), a grób bywa zasobem —
  // przy Delve (CR 702.66) albo reanimacji zmielenie karty jest paliwem, nie
  // stratą (pomiar P4: 25 pkt z delve w ręce = 25 bez). Limit pilnuje, żeby
  // jedna karta z delve nie usprawiedliwiała mielenia całej talii.
  'cardDuplicateDiscount',       // zniżka za każdą kolejną kopię tej samej karty w ręce
  'cardDuplicateMaxCopies',      // ile kopii najwyżej zliczamy (limit zniżki)
  'surveilGraveSynergyPerSource',// dopłata za zmieloną kartę na każde źródło czytające z grobu
  'surveilGraveSynergyCap',      // limit dopłaty na kartę
  'pureSurveilLastCardPenalty', // PMSSB93/F8, 0 = poprzednia wycena
  'isolatedCombatChipPenalty', // PMSSB93/F9, 0 = poprzednia wycena
  'setBaseTargetEnabled', // PMSSB93/F11, 0 = poprzednia wycena
  'lastChanceDrawBonus', // PMSSB93/F12, 0 = poprzednia wycena
  'imminentAttackRemovalBonus', // PMSSB93/F13, 0 = poprzednia wycena
  'equivalentLethalReservePenalty', // tańszy legalny removal, 0 = dawny wybór
  'forcedBlockTrickBonus', // PMSSB93/F14, 0 = poprzednia wycena
  // PMSSB-25 (mikro-pętla, F1) — druga miara jakości karty przy koszcie
  // „odrzuć". Reguła ciała (`handCardKeepValue`, M408/D) nie zna zasięgu many,
  // nasycenia lądów ani duplikatów, bo jest równoległą kopią wspólnej
  // `cardKeepValue`. Pomiar PRZED: przy 2 lasach bot trzymał Woolly Loxodona
  // {5}{G}{G} i odrzucał grywalnego stwora 2/1 (−1 vs 14 pkt), choć wspólna
  // miara mówi o bombie −3 (koszt 7 > zasięg+2). Karty, których wspólna miara
  // NIE chce, oddajemy chętnie; `discardUnwantedBonus` to płaska dopłata za
  // samo pozbycie się karty niechcianej (×0 = sama wartość wspólnej miary).
  'discardUnwantedBonus',        // dopłata za odrzucenie karty, której wspólna miara nie chce
  // PMSSB-81 (batch 71, Vampire Hounds): koszt „odrzuć kartę o kwalifikatorze"
  // (tylko STWÓR) potrafi zmusić bota do wyboru spośród kart, których i tak
  // nie zagra (brak koloru). Gałąź „bez koloru" miała CLAMP `min(10, wartość)`,
  // więc każda karta o wartości ≥10 dostawała tę samą preferencję (pomiar:
  // 3/2 za 2 i 5/3 za 4 many = 20 i 20 → remis → „pierwsza oferta z listy").
  // Suwak rozciąga różnicowanie na całe pasmo wartości; baza zostaje 25.
  'discardUncastableClamp',      // pułap wartości karty wliczanej w różnicowanie
  'discardUncastableScale',      // ile preferencji odejmuje punkt wartości
  // PMSSB-26 — drabina wartości landu (specyfikacja właściciela 2026-09-30).
  // Land KOLOROWY: licznik = ile lądów danego pipa na stole + w ręce.
  // Land BEZBARWNY/utylitarny: licznik = suma lądów na stole + w ręce.
  // Cztery stopnie wartości wspólne dla obu drabin; progi osobne, bo skala
  // „ile źródeł koloru potrzebuję" i „ile lądów do działania" jest inna.
  'landKeepCritical',            // 0 źródeł / 0-2 lądów: bardzo duża (nigdy nie odrzucaj)
  'landKeepHigh',                // 1 źródło / 3-4 lądy: spora (zwykle nie odrzucaj)
  'landKeepNeutral',             // 2 źródła / 5-6 lądów: neutralna (raczej nie odrzucaj)
  'landKeepSaturated',           // 3+ źródeł / 7+ lądów: niska (raczej odrzucaj)
  'landColoredCriticalMax',      // próg: licznik pipa <= tej wartości → critical
  'landColoredHighMax',          // próg: licznik pipa <= tej wartości → high
  'landColoredNeutralMax',       // próg: licznik pipa <= tej wartości → neutral
  'landTotalCriticalMax',        // próg: suma lądów <= tej wartości → critical
  'landTotalHighMax',            // próg: suma lądów <= tej wartości → high
  'landTotalNeutralMax',         // próg: suma lądów <= tej wartości → neutral
  // PMSSB-28 — wybór koloru rozdzielony po `purpose` z pending (silnik niesie
  // cel: 'mana' dla lądu z chooseColor, 'protection' dla aury). Motywy są
  // przeciwstawne, więc każdy cel ma własną wagę; nieznany cel zostaje przy
  // dawnej sumie `5 + needScore*6 + enemyInColor`.
  'colorProtectionPerCreature',  // waga wrogiego stwora w kolorze ochrony
  // J (Benevolent Blessing): ochrona przed kolorem stwora, z którym host
  // aury REALNIE się bije w tej walce — baza za sam związek + waga za każde
  // zatrzymane obrażenie (moc źródła; trample dopłaca, CR 702.19).
  'colorProtectionCombatBonus',
  'colorProtectionCombatDamageWeight',
  'colorManaNeedPerCard',        // waga karty w ręce wymagającej tego koloru
  // K (Rupture Spire): kara za ZAGRANIE lądu z ETB „zapłać {N} albo poświęć",
  // gdy {N} jest nieopłacalne — land drop i karta przepadają, bo Sacrifice
  // (CR 701.21a) przenosi permanent z pola bitwy prosto do cmentarza.
  // Wartość bezwzględna wyniku (minus), nie delta: musi przegrać z passem
  // niezależnie od premii pokrycia kolorów.
  'landEtbUpkeepUnplayablePenalty',
  // Batch 77/E6 (MDFC, CR 712.9): zagranie karty modalnej TYŁEM-lądem zużywa
  // kartę frontu (czar przepada). Dwa fakty stanu, każdy z osobna:
  // w ręce jest zwykły ląd (land drop i tak będzie) albo front jest do
  // rzucenia w następnej turze (ziemie + 1 ≥ MV frontu).
  'modalLandOtherLandInHandPenalty',
  'modalLandFrontSoonPenalty',
  'debuffPayoffMinInvestment',   // próg „ważnego" celu debuffu (TMC + aury + equipment)
  'debuffPayoffPerPoint',        // punkty za punkt P/T zabijającego debuffu
  'debuffPayoffCap',             // sufit wypłaty debuffu (efekt jednorazowy)
  // PMSSB-29 — szukanie w bibliotece korzysta ze WSPÓLNEJ miary karty
  // (`cardKeepValue`), nie z własnej kopii `25 + (land ? 30 : 0) + 2P+T`.
  // Baza musi zostać wyraźnie nad `-40` za „nie znajdź karty", żeby szukanie
  // było zawsze lepsze od rezygnacji (zgłoszenie właściciela B, Temat 6).
  'searchFoundBase',             // baza za znalezienie karty (wspólna miara dochodzi)
  // PMSSB-30 — Satyr Wayfinder: ta sama wspólna miara (`cardKeepValue`) co
  // w `resolve_search_choice`; wcześniej `30 + (land ? 30 : 0) + 2P + T`, czyli
  // czwarta kopia tej samej reguły (L41). Baza musi zostać wyraźnie nad −5
  // za rezygnację, bo reszta odsłoniętych kart i tak idzie do grobu.
  'satyrLookBase',               // baza za wzięcie odsłoniętej karty do ręki
  'blockGoodTradePerPoint',      // premia za pkt obrażeń ponad wartość ginącego blokera
  // C (uwaga właściciela 2026-10-27c): premia za pkt obrażeń WCHŁONIĘTYCH
  // blokiem BEZKOSZTOWYM (bloker i atakujący przeżywają) — życie uratowane bez
  // utraty ciała musi przebić koszt zaangażowania blokera (bez tego remis
  // z passem rozstrzygała kolejność ofert i bot przepuszczał cały atak).
  'blockFreeAbsorbBonus',
  // N (zgłoszenie właściciela 2026-11-07): marża, którą wymiana „w górę TMC"
  // (ginące blokery droższe od atakującego, licząc aury i equipment) musi
  // przegrać z passem — po cofnięciu nagród wymiany zostają same koszty,
  // marża zabezpiecza przed remisem rozstrzyganym kolejnością ofert.
  'uphillTmcTradeMargin',
  // O (zgłoszenie właściciela 2026-11-07, Lich's Caress): kara za drogi
  // destroy/exile na cel TAŃSZY niż czar (TMC z aurami i equipmentem) — musi
  // przebić bazę czaru (~50) i ridery, żeby trzymanie karty wygrywało z
  // rzutem (skala jak leastPowerRemoveFizzlePenalty). Drugi próg: poniżej
  // ilu kart w bibliotece trzymanie nie ma sensu (deck-out — trzeba domykać).
  'removalCheapTargetPenalty',
  'removalHoldLibraryFloor',
  // PMSSB-93/F1: moc celowanego tokena względem kosztu czaru; 0 wyłącza wyjątek.
  'removalTokenThreatCostMultiplier',
  // PMSSB-93/F6: dodatkowy niezależny tryb removalu; 0 = poprzednia wycena.
  'modalIndependentRemovalWeight',
  // PMSSB-32 — produkcja many (`add_mana`). Audyt okien zdolności many:
  // kiedy mana realnie przesuwa próg opłacalności, a kiedy jest „na zapas”
  // (M128). Dwa nowe wymiary po pomiarze PRZED:
  // Koszt tapnięcia CIAŁA na manę — tap stwora to nie tap artefaktu: przed
  // deklaracją atakujących traci się atakującego, w cudzej turze blokera,
  // a po deklaracji (main2) ciało zrobiło swoje i tap jest tani (czujność
  // i obrońca nie tracą nic — CR 702.20b/702.3b).
  'manaTapBodyPerStat',          // kara za tapnięcie ciała bojowego, za każdy punkt (moc/wyt.)
  'manaTapBodyMax',              // sufit kary za tapnięcie ciała
  'payLifeXThreshold',           // H (Krumar Initiate): maks. udział puli życia w koszcie „Pay X life”
  'payLifeXOverThresholdPenalty', // kara za każdy punkt X powyżej progu życiowego
  'endureOversizeWeight',         // H: waga punktu X POWYżej potrzebnego rozmiaru (< koszt życia)
  'endureTokenBodyPremium',       // H: premia za DRUGIE ciało (token Spirit obok źródła)
  // PMSSB-34 — zdolności aktywowane (`activate_ability`). Obowiązkowa kontrola
  // procedury (b): wymiar KOSZTU; oraz treść sprzętu (L41 z gałęzią przeniesienia).
  'abilityManaCostPenalty',      // kara za punkt many kosztu aktywacji (skala jak creatureManaCostWeight)
  // PMSSB-66 (zasada właściciela 2026-10-17): okno end step przeciwnika. 1 = zdolność za manę
  // o trwałym skutku (token/licznik) płacona tam jest darmowa i poza nią odroczona (wynik ≤ −koszt);
  // 0 = wyłączone (pomiar ×0 i porównanie z dawnym zachowaniem). Walka wyłączona z odroczenia.
  'lastingManaWindowOn',
  // PMSSB-94 (Batch 77) — pokrętła ×0 (1 = mechanizm włączony, 0 = dawne zachowanie):
  'colorlessCastRewardLeadOn',        // F1: źródło {C} przed rzutem z nagrodą „if {C} was spent"
  'regenSacrificeSwapCapOn',          // F2: regeneracja kosztem ofiary = wymiana ciał (ofiara samej siebie nic nie ratuje)
  'graveyardReturnLastingOn',         // F3: powrót z grobu „tapped" = trwały rozwój w oknie end step + wartość ciała
  'lethalDrainOverridesLibraryFloorOn', // F4a: pewny letalny drenaż ETB zdejmuje podłogę biblioteki
  'subtypeGraveyardConditionOn',      // F4b: warunek „karta podtypu w twoim grobie" czytany z widoku
  'wipeSaveEtbWeight',                // F5: waga dodatniego ETB ocalonego stwora (powtórny rzut)
  'attackStealEquipmentPumpOn',       // F6: trigger ataku przejmujący wrogi sprzęt podnosi staty atakującego
  // PMSSB-62 (batch 67, energia CR 122.1): wartość JEDNEGO licznika {E} —
  // wspólna dla kosztu (zdolność, opcjonalna opłata triggera) i zysku
  // (`get_energy`), żeby 3 liczniki nie remisowały z zerem (S11). Dawna stała
  // `3` z gałęzi `activate_ability` (PMSSB-56) zachowuje wartość domyślną.
  'energyCounterValue',          // punkty za 1 licznik energii (koszt i zysk)
  'equipPumpBonusPerPoint',      // waga ciała dokładanego przez sprzęt przy pierwszym założeniu
  // F14 (Żywy Tester 2026-12-22): zdolność z kosztem {T} stwora, który miał atakować.
  'tapForfeitsAttackWeight',     // punkty za każdą moc ataku oddanego za {T} przed deklaracją
  // PMSSB-35 — odroczenie zagrania (`plot_card`/`suspend_card`/`warp_card` +
  // rzut karty czekającej z wygnania). Dwa wymiary po pomiarze PRZED
  // (sonda `/home/user/scratch/pmssb35-odroczenie-przed.mjs`): koszt akcji i
  // zwłoka. Nazwy mówią, ZA CO jest kara — nie „premia za czekanie”.
  'plotRedundantPenalty',        // surcharge, gdy plot nie oszczędza many wobec rzutu dostępnego TERAZ
  'plotDelayPenalty',            // surcharge za turę zwłoki, gdy rzut jest dostępny teraz
  'suspendWaitPenalty',          // surcharge za każdy licznik czasu zawieszenia
  // H2 (zgłoszenie właściciela 2026-11-07): surcharge za samo OKNO Głównej 1 —
  // dodatni scoring suspend ma istnieć wyłącznie w Głównej 2 („mana pod
  // koniec tury"). Płaska kara za okno, nie za licznik (zwłokę liczy
  // suspendWaitPenalty) — wymiar wyłączalny jak każde pokrętło (M429).
  'suspendMain1Penalty',         // surcharge za zawieszenie w Głównej 1 (przed walką)
  // PMSSB-69 (inicjatywa, take_initiative): dopłata za kradzież, kara za ryzyko, limit kary.
  'initiativeStealBonus', 'initiativeExposurePenalty', 'initiativeExposureCap',
  // Zgłoszenie E (2026-11-16, Forever Young — `graveyard_creatures_to_library_top_choice`):
  // bez celów w grobie czar tylko marnuje kartę/manę i skraca bibliotekę;
  // wyjątek to desperacka presja niskiego życia (kopanie po ratunek).
  'graveLibraryTopEmptyPenalty',
  'graveLibraryTopDesperatePenalty',
  'graveLibraryTopLowLifeThreshold',
  'graveLibraryTopMinCreatureBody',
  'graveLibraryTopCreatureWeight',
  'graveLibraryTopAntiDrainBonus',
]);

export const DEFAULT_HEURISTIC_PARAMS = Object.freeze({
  creatureBase: 70,
  creaturePowerWeight: 2,
  creatureToughnessWeight: 1,
  // 1 punkt za każdy punkt many: wystarcza, by rozstrzygnąć „to samo ciało za
  // mniejszą manę" (remis w audycie: 4 na 12 partii), ale nie waży tyle co
  // sama siła (2/pt), więc większy stwór za większą manę nadal wygrywa.
  creatureManaCostWeight: 1,
  morbidMain1Penalty: 90,
  morbidMain2Bonus: 8,
  spellBase: 50,
  attackThroughBonus: 3,
  attackOpenBoardBonus: 8,
  attackEvasionBonus: 3,
  unpaidTradeEnabled: 1,
  unpaidTradeLoss: 2,
  // PMSSB-72 (Convoke, CR 702.51a): każdy stwór płacący convoke ratuje {1} many (creatureManaCostWeight),
  // ale się tapuje: kara = convokeTapPenalty · (moc + wytrzymałość)/4 (utracona tura: atak/blok). 4 = stwór 2/2.
  convokeTapPenalty: 4,
  // Improvise: ten sam koszt co convoke (utracony blok), + artefakt traci
  // produkcję many, więc 5 (nieco wyżej niż convoke).
  improviseTapPenalty: 5,
  // PMSSB-79 (Converge, batch 70 — Kaleidoscorch): obrażenia = liczba KOLORÓW
  // many wydanej na rzut. Silnik płaci kolorami (zmierzone: `{1}{R}` z puli
  // R/G/W/U → `manaColorsSpent: ['R','G']`), a wycena rzutu czytała kwotę
  // stringową jako 0 (bot nie rzucał czaru wcale). Waga na kolor; 0 = dawne
  // zachowanie (obrażenia 0).
  convergeDamagePerColor: 1,
  // PMSSB-79 (manifest dread, batch 70 — Paranormal Analyst): trigger
  // „whenever you manifest dread” zwraca kartę położoną tą drogą. Zdarzenie nie
  // było na liście wycenianych, więc karta była warta tylko ciało. Wartość
  // liczona RAZ na trigger i bramkowana dowodem źródła manifest dread
  // (`manifestDreadEvidence`, M429); 0 = dawne zachowanie.
  manifestDreadTriggerValue: 4,
  // PMSSB-79 (licznik „za kartę typu w cmentarzu”, batch 70 — Moldgraf
  // Millipede): wycena ETB czytała kwotę `amountFromGraveyardCardType` jako
  // płaskie 1. Waga mnoży RÓŻNICĘ wobec dawnej wartości (anty-over-fix M429:
  // 0 = dokładnie dawna liczba), a sufit chroni przed cmentarzem z 20 kartami.
  graveyardCounterWeight: 1,
  graveyardCounterCap: 8,
  // PMSSB-79 v2 (zgłoszenie właściciela 2026-10-27): minimalne X, dla którego
  // rzut kartą z {X} ma sens. Rzut za X = 1 marnuje potencjał karty — ta sama
  // polityka co bramka Epic Experimentu (X ≥ 3), więc obie ścieżki czytają
  // JEDNĄ stałą (L41). 0 = brak bramki (dawne zachowanie, anty-over-fix M429).
  xMinimumValue: 3,
  // 1 = wyjątek ratunkowy: przy realnym letalu wroga i braku nietapniętego
  // blokera ciało za X = 1 jest warte swojej many jako chump-block, więc próg
  // spada do 1. 0 = brak wyjątku (bramka zawsze).
  xMinimumValueLooseAtLethal: 1,
  // Wejście z 0 wytrzymałości: ciało (creatureBase 70) NIE może tego przebić.
  creatureEntryDiesPenalty: 100,
  // D1 (2026-10-07): próg 25% życia wprost od właściciela; odstraszacz 25
  // przebija premię wyścigu i typowe zyski ataku (power+3/+8), a zostaje
  // poniżej samobójstwa 1000 z drabiny PMSSB-36.
  reflectedDamageLifeRatio: 0.25,
  reflectedDamageDeterrent: 25,
  crackbackPenalty: 12,
  // Zgłoszenie G: ciało zakrytego stwora (2/2) bywa GORSZE od awersu
  // (Willbender 1/2), więc sam obrót bez payoffu to strata — stąd kara
  // przebijająca pas. Premia za ambush (8) jest mniejsza od różnicy ciała
  // typowego morpha, ale wystarcza, by rzut twarzą w dół wygrał z awersem
  // przy tym samym koszcie. 90 = tyle, ile kara Morbida w Głównej 1: rzut
  // twarzą do góry schodzi pod pass i bot czeka z obrotem na okno reakcji.
  morphAmbushPremium: 8,
  morphFaceUpHoldPenalty: 90,
  morphFaceUpHoldMaxLands: 2,
  morphFlipPayoffBonus: 25,
  morphFlipNoPayoffPenalty: 40,
  removalEnemyBase: 22,
  removalWorthWeight: 2,
  // L (zgłoszenie właściciela 2026-10-09, Steel Sabotage): kontra groźnego
  // wpisu wroga dostaje premię jak removal (baza + waga ciała) + dopłatę za
  // TMC zatrzymywanego czaru. 6 = 2 (parytet removalu M234 — jakby usunąć
  // ten permanent) + 4 (trwałość: grób zamiast ręki, brak triggerów
  // cast/ETB — denial wart więcej niż tempo bounce). Kalibracja: kontra
  // MV3 (50+22+18=90) bije bounce drobiazgu, ale przegrywa z bounce
  // realnej groźby ze stołu (przeżycie przede wszystkim). Podłoga 5:
  // poniżej wraca błąd L (kontra MV3 ≤ bounce 2/2).
  // G (2026-10-29): 6 → 10. Składnia z komentarza: 2 parytetu z M234
  // („jakby usunąć permanent”) + 4 za trwałość (grób zamiast ręki, brak
  // triggerów cast/ETB). Bounce dostał w tej samej sesji wagę TMC 6, więc
  // parytet przesunął się razem z nim — inaczej kontra MV3 (90) przegrywała
  // z odbiciem drobiazgu (98): pin `bot-modal-modes` „sabotaż KONTRUJE”.
  counterspellTmcWeight: 10,
  // PMSSB-1 (wartości przemyślane, pomiar PRZED: /tmp/pmssb1-bounce-przed.mjs):
  // top 8 (~1 dobór wroga mniej), bottom 18 (jak destroy-ETB — prawie
  // removal), token 12 (symetria z create_token 12), ETB waga 1 (pełna
  // wartość powtórki z etbEnterBonusValue).
  bounceLibraryTopBonus: 8,
  bounceLibraryBottomBonus: 18,
  bounceTokenBonus: 12,
  bounceFoeEtbWeight: 2,
  // PMSSB-1/B (wartości przemyślane): mana przerzucenia droższa od
  // power (3 vs 2 — many nie wracają), tempo 10 (połowa „karty" —
  // mniej niż strata permanenta, więcej niż nic).
  bounceRecastManaWeight: 3,
  bounceTempoPenalty: 10,
  // PMSSB-1/C (wartości przemyślane): swing 8 (jak top — „pół tempa”,
  // za słaby by przebić różnicę celów, dość silny by rozstrzygać okna),
  // lethal 100 (życie > karta, poniżej twardego bana), overflow 12
  // (symetria z tokenem — wymuszony odrzut ≈ zniszczony zasób).
  bounceTimingSwing: 8,
  bounceLethalDodgeBonus: 100,
  bounceOverflowBonus: 12,
  // G (zgłoszenie właściciela 2026-10-29, Sea God's Scorn): ranking celu
  // bounce wg ZAINWESTOWANIA, nie tylko ciała. Jednostka = punkt wyceny
  // (removalEnemyBase 22 to „jedna karta”). TMC celu 6 → 6 many × 6 = 36,
  // czyli drogi permanent bije tanie ciało nawet z większym P/T; aura 3
  // many × 4 = 12 na wierzchu płaskich +30 (karta ginie z hostem, CR
  // 704.5m); equipment 2 many × 2 = 4 (karta ZOSTAJE na stole, CR 704.5n —
  // koszt to przełożenie, nie utrata karty, stąd waga najniższa); licznik
  // +1/+1 = 10 (znika na stałe, CR 122.2 — połowa „karty”, jak token 12).
  bounceTmcWeight: 6,
  bounceAuraTmcWeight: 4,
  bounceEquipmentTmcWeight: 2,
  bounceCounterBonus: 10,
  // PMSSB-2/A (F4): 1 mana z tokena ≈ 3 (jak koszt recastu —
  // mana zdatna do wydania, ale dopiero po aktywacji/poświęceniu).
  // PMSSB-58/A: opcja doboru z tokena jest odroczona (1/2 wartości netto),
  // nie darmową kartą. Jednostka ceny discard/materialu = wspólna miara;
  // ×0 odtwarza pominięty wymiar. Pewny lethal ma skalę ochrony życia 1000.
  // Modale: tylko najlepsza legalna wypłata; 0 = stary brak/dawna tabela.
  regenerationModelWeight: 1,
  evasionEtbValueWeight: 1,
  // PMSSB-63 (batch 68, Austere Command): masowe zniszczenie wyceniane z MODELU
  // STOŁU, nie z płaskiej stałej na sztukę (stara wersja: 75/90 za permanent →
  // 3× 1/1 wroga liczyło się wyżej niż 2× 3/3 moich, choć materiał szedł na minus).
  // Składniki (`massDestroyValue` w heuristic-bot.js):
  //  - massDestroyCardValue: wartość JEDNEJ karty (= drawCardValue). Wrogi permanent
  //    to karta mniej u przeciwnika; własny — karta mniej u mnie.
  //  - materiał: permanentMaterialValue (2×moc + wytrzymałość + MV) — CO stracę/zabiję
  //    (kto ma silniejsze i wyższe TMC), plus massDestroyEvasionBonus za latanie/zasięg/
  //    deathtouch/lifelink (stwór blokujący i ewazyjny kosztuje więcej).
  //  - massDestroyOwnMultiplier: własne straty mocniej (1.2 — proporcja dawnych 90/75).
  //  - massDestroyThreatWeight: ile punktów warte jest zabrane zagrożenie życia
  //    (nieblokowany atak wroga po blokach MOICH OCALAŁYCH stworów, ÷ moje życie,
  //    capped 1). Dzięki temu życie i blokery są w modelu, nie w stałej.
  //  - massDestroyRebuildDiscount: strata własna maleje za każdego stwora-kartę w mojej
  //    ręce (cap 3): mam czym odbudować stół po wrathcie.
  //  - massDestroyCastCost: KOSZT (odejmowany) samej zagranej karty przy czystym masowym
  //    zniszczeniu — wydaję kartę, więc start wyceny to −6, nie +6.
  //    Zastępuje spellBase (50): spellBase to premia za zwykły czar, a wrath nie jest
  //    „zagraniem z bonusem” — jego wartość to netto stołu. Bez tego równa wymiana
  //    3/3 za 3/3 przy życiu 20 dawała +35 zamiast −9 i bot rzucał Austere zawsze.
  massDestroyCardValue: 6,
  massDestroyOwnMultiplier: 1.2,
  massDestroyEvasionBonus: 4,
  massDestroyThreatWeight: 20,
  massDestroyRebuildDiscount: 0.1,
  massDestroyCastCost: 6,
  // PMSSB-64 — wartość słów kluczowych stworzenia rzucanego z ręki. Dawniej rzut czytał
  // tylko P/T i koszt: lifelink, latanie, deathtouch, haste dawały identyczny wynik (pomiar PRZED:
  // tools/pmssb64-keywords-sonda.mjs, Δ = 0). Kotwice, żeby skala była jedna w całym bocie:
  //  - creatureKwFlying 8: TA SAMA wartość ewazji co `auraKeywordValue` i `equipValuation.ofensywne`,
  //    tylko gdy wróg nie ma nietapniętego latającego/zasięgowego blokera.
  //  - creatureKwHaste 6: tempo ataku w turze rzutu = `equipValuation` hasteAdds.
  //  - creatureKwLifelinkWeight 1 × gainLifeValue(moc): lifelink zależy od stanu (życie, presja),
  //    tak jak `fightLifelinkWeight` w walce — nie stała.
  //  - deathtouch 4, vigilance 4: jak `massDestroyEvasionBonus` i grant vigilance w aurze.
  //  - first_strike 3, double_strike 6, menace 3, trample 2, reach 2, indestructible 6, hexproof 3:
  //    ręcznie strojone wartości PŁASKIE (bez skali mocą i bez stanu gry). Przyznane otwarcie: to
  //    najsłabsze miejsce modelu — brak osobnego pomiaru każdego z nich; pokryte testem Δ = pokrętło × 0.9.
  creatureKwRefPower: 3, // moc, przy której kotwice latania (8) i tempa (6) są pełne; zadane obrażenia = moc × tury, więc skala liniowa
  creatureKwFlying: 8,
  // PMSSB-67/F5 (decyzja właściciela 2026-10-18): dolna granica latania = creatureKwFlyingFloor PRZY MOCY
  // REFERENCYJNEJ (creatureKwRefPower), skalowana mocą ciała. Zablokowany lot (wróg z flying) = próg · moc/ref;
  // odblokowany = max(próg, kotwica · moc/ref). Moc 0 → 0 (nie zadaje obrażeń), moc 3 → 3 (bez zmian).
  creatureKwFlyingFloor: 3,
  // Pokrętło F5: 1 = próg skalowany mocą (domyślne), 0 = dawne płaskie 3 (PRZED; pomiar tools/pmssb67-prog-latania-sonda.mjs).
  creatureKwFlyingFloorScaled: 1,
  creatureKwHaste: 6,
  // PMSSB-71 v2 (riot, pośpiech): wartość = waga × moc × udział niezablokowany (1/(1 + blokery wroga minus moje
  // inne świeże stwory)). Waga 4 = ta sama skala co utrata życia wroga (4/pkt). Letal bez blokerów = bonus jak w lose_life.
  riotHasteDamageWeight: 4,
  riotHasteLethalBonus: 80,
  // PMSSB-71 v3 (licznik +1/+1 na sobie): wartość = ciało (3 za licznik) + waga presji × presja
  // (siła ataku wroga / moje życie, ≤ 1) + waga przewagi × (wrogie − moje stwory) / (wszystkie), gdy wróg prowadzi.
  // Neutralny stół (brak presji, brak przewagi wroga) = sama wartość ciała, jak w riot.
  counterPressureWeight: 6,
  counterBoardWeight: 2,
  // PMSSB-77: token-stwór dostaje wagę × presję (siła wroga / moje życie, ≤ 1) do ciała; wrogi z przeciwnym znakiem.
  // Presja 0 = dawna wartość ciała (zerowa zmiana przy pustym zagrożeniu).
  tokenPressureWeight: 6,
  creatureKwLifelinkWeight: 1,
  // PMSSB-67 F3: udział zabójców wśród wrogich stworzeń (moc ≥ wytrzymałość ciała) obniża lifelink do
  // tego progu przy udziale 100 %. 0.5: pierwszy cios zawsze zarabia (wartość nie spada do zera), a
  // zabójca kasuje dalsze zyski w horyzoncie dwóch tur. Pokrętło 1 = dawne zachowanie (bez stanu).
  creatureKwLifelinkSurvivalFloor: 0.5,
  // PMSSB-67 F4: słowa płaskie → udział stanu. creatureKwStateFloor 0.5: przy neutralnym stole
  // (brak sygnału) słowo daje połowę wagi, przy pełnym sygnale całą wagę. Pokrętło 1 = dawne płaskie
  // wartości. creatureKwRefThreat 3: normalizator liczby zagrożeń (karty w ręce wroga, zabójcy, wrodzy
  // „nie-do-pokonania") — 3 zagrożenia = pełny sygnał.
  creatureKwStateFloor: 0.5,
  creatureKwRefThreat: 3,
  creatureKwDeathtouch: 4,
  creatureKwVigilance: 4,
  creatureKwFirstStrike: 3,
  creatureKwDoubleStrike: 6,
  creatureKwMenace: 3,
  creatureKwTrample: 2,
  creatureKwReach: 2,
  creatureKwIndestructible: 6,
  creatureKwHexproof: 3,
  counterCastManaWeight: 1, // raz na czar, także flashback; nie za każdy licznik
  rampNeedWeight: 1,
  rampSaturationPenalty: 60, // przebija bazę czaru 50, nie karze ETB z ciałem
  rampManaFloor: 6, // ostrożny bufor przyszłych losowych doborów przy niepełnej wiedzy
  tappedRampWaitPenalty: 70, // czekanie nic nie traci; przebija bazę 50 + rider 10
  rampCastManaWeight: 1, // ta sama jednostka kosztu co aktywacje, raz na czar
  modalEtbValueWeight: 1,
  modalEffectModelWeight: 1,
  // Ekstrakcja dotychczasowej miary obrony (bez zmiany liczb).
  battleDefensePerCounter: 3,
  battleDefeatBonus: 8,
  // Alias i dostępność karty wracającej do RĘKI, nie na pole.
  graveReturnAliasWeight: 1,
  graveReturnAvailabilityWeight: 1,
  graveReturnCastManaWeight: 1, // ta sama jednostka many co aktywacja/ciało, raz na czar
  // O: kara per pusty slot zwrotu z grobu do ręki (rzut „up to N” bez zwrotu
  // schodzi pod pass — detal wyżej przy deklaracji parametru).
  graveReturnEmptySlotPenalty: 40,
  // O2: pasmo biblioteczne rzutów zwrotu z grobu z dobraniem (pomiar w
  // scenie zgloszenie-o: pełny zwrot 89 pkt — pasmo (24 + 12/karta do
  // marginesu 10) kasuje go przy ≤5 kartach, a wariant jednokartowy (30)
  // przy ≤10; detal przy deklaracji wyżej).
  graveReturnDrawLibraryMargin: 10,
  graveReturnDrawLibraryBase: 24,
  graveReturnDrawLibraryPerCard: 12,
  tokenDrawBankWeight: 0.5,
  // Batch 71: wygnanie przez championa jest odwracalne (karta wraca po LTB
  // źródła), więc liczymy tylko 1/4 jej wartości — dość, by przy remisie
  // wybrać tańszego wygnańca, ale nigdy dość, by poświęcić samo źródło
  // championa opłacało się bardziej niż odroczenie dużego stwora.
  championExileLossFactor: 0.25,
  // PMSSB-84: kara musi przebić wartość ciała 5/3 i zejść pod pass.
  // Pomiar PO: pusty stół 73,8 → −34,19 (pass = 0, więc bot NIE rzuca);
  // z tokenem 1/1 i z sojusznikiem 10/10 bez zmian (73,8) — kara dotyczy
  // wyłącznie braku celu championa.
  championNoHostPenalty: 120,
  // PMSSB-85: skale jak w triku bojowym (12 — tyle co `tempPumpTrickValue`)
  // i jak w obrażeniach w twarz (2/pkt mocy, skala `drain` z tabeli ETB).
  // Kara za brak atakujących musi zejść POD pass mimo bazy czaru (~50):
  // pomiar PO — bez atakujących −20, z dwoma atakującymi +66.
  // PMSSB-86: 90 = więcej niż baza czaru (50) + wartość selekcji (≤3);
  // pomiar PO: biblioteka 20 kart → 58, 2 karty → 58, pusta → −58.
  impulseEmptyLibraryPenalty: 90,
  // PMSSB-86: waga 1 (strata liczona tą samą miarą co zwykłe poświęcenie)
  // + stała strata KARTY za każdą ofiarę ponad jedną (3 karty → 1 karta to
  // card disadvantage, CR 700.4 — poświęcenie to nie egzyl). Pomiar PO:
  // trzy 1/1 + Sphinx Sovereign w bibliotece → −6 (było +9), trzy 3/3 → −24,
  // brak karty w bibliotece → −57 (bez zmian: jałowy tutor).
  coloredSacrificeCostWeight: 1,
  coloredSacrificeCardLoss: 3,
  setPumpNoAttackersPenalty: 70,
  setPumpTrickValue: 12,
  setPumpUnblockedPowerWeight: 2,
  abilityDiscardCostWeight: 1,
  sacrificePumpTradeWeight: 1,
  countedPumpReserveWeight: 1,
  manaSacrificeLethalPenalty: 1000,
  tokenManaBankWeight: 3,
  // PMSSB-2/B (F1): 8 jak bounce-TimingSwing (lustro — ta sama skala
  // „pół tempa": rozstrzyga okna, nie przebija różnicy celów).
  tokenTimingSwing: 8,
  // PMSSB-2/C (F7): 1 grosz za CMC (tie-break, nie opportunity-cost —
  // pełna wycena kosztu OUT jak w planie; skala groszowa nie przewraca
  // realnych różnic, tylko rozstrzyga remisy tego samego efektu).
  tokenManaCostTieBreak: 0.01,
  // PMSSB-3/F2: instant-draw na EOT przeciwnika (lustro M211/A1-scry: ta sama
  // racja fizzle-many; wartosc jak okno-scry, wlasne pokretlo).
  instantDrawFoeEndBonus: 10,
  // PMSSB-91 — patrz uzasadnienie przy HEURISTIC_PARAM_KEYS.
  manaSourceSacrificePenalty: 14,
  manaSourceSacrificeMinSources: 5,
  manaSourceSacrificeWarnAboveScore: -40,
  setupBeforePayoffBonus: 8,
  // Zgłoszenie właściciela 2026-11-08e (Inspiration): patrz klucze wyżej.
  instantDrawHoldPenalty: 120,
  cantBlockCantripHoldPenalty: 120, // zgłoszenie U/RT: patrz klucze wyżej
  // PMSSB-15 (wartości przemyślane, pomiar PRZED: /tmp/pmssb15-prewencja-przed.mjs):
  // bazy (ownTurn −300 / wasted −75 / chip 15) = wartości HISTORYCZNE rodzin
  // M91/M236 — anty-over-fix: najsłabszy realny wariant zachowuje starą cenę;
  // nowe wymiary to dopłaty: lethal-save 40 (zysk największy — „ratunek z
  // śmierci"; pełny fog przy lethalu = 50+15+40 = 105 > cantrip i > tarcza
  // 3-dmg Withstand ~80, ale < bounceLethalDodgeBonus 100 za removal-zbicie),
  // saved-creature 12 (jak animate_linked 10 + 2 za ocalenie zamiast powtórki),
  // cap 3 stwory (powyżej sytość). Wyciek (F3) skaluje bazę do zapobiegalnej
  // mocy; pełny wyciek = wasted. F4: baza 3 = dawna płaska ETB (anty-over-fix).
  fogWindowOwnTurnValue: -300,
  fogWindowWastedValue: -75,
  fogWindowChipValue: 15,
  fogWindowLethalSaveValue: 40,
  fogWindowSavedCreatureValue: 12,
  preventEtbWindowBaseValue: 3,
  // PMSSB-16 (wartości przemyślane, pomiar PRZED: /tmp/pmssb16-walka-przed.mjs):
  // bazy bite (8/2/15) i fight (25/2/5) = wartości HISTORYCZNE Batch 45
  // (anty-over-fix — najsłabszy realny wariant zachowuje starą cenę);
  // nowe wymiary: kara śmierci = wartość ciała 2p+t+mv waga 1 (skala
  // M149/A3/sac-economics — L41; zastępuje płaskie −20: małe stwory giną
  // taniej, duże drożej → wymiana w dół przestaje się opłacać),
  // lifelink waga 1 (pełne lustro obu stron — CR 701.14d), okna walki
  // REUSE fogWindowLethalSaveValue/fogWindowSavedCreatureValue (L41 —
  // jedna skala ratunku w rodzinie).
  kickerReturnLandPenalty: 12,
  fightBiteChipBase: 8,
  fightBitePowerWeight: 2,
  fightBiteLethalBonus: 15,
  fightKillBase: 25,
  fightKillPowerWeight: 2,
  fightBiteMissPenalty: 80,
  fightMissBase: 5,
  // Wymiana (oba giną) — drabina PMSSB-16: różnica ciał ×2 (moc podwójnie —
  // jak M157/aury) minus koszt dodatkowej karty 25 (połowa killBase — wymiana
  // to NIE czysty removal: tracę też swojego stwora). Skala daje drabinę
  // kill-only (25+2p) > wymiana w górę (+5 dla 1/1→6/6) > wymiana równa
  // (−25) > wymiana w dół (−55 dla 6/6→1/1 — musi przebić bazę czaru 50,
  // konwencja M167/F: kara szkodliwego efektu przebija bazę).
  fightTradeWorthWeight: 2,
  fightTradeCardCost: 25,
  // Śmierć BEZ zabicia (mój stwór ginie, ich żyje) to najgorszy wariant —
  // dodatkowa kara musi przebić bazę czaru 50 już dla ciał 2/2+ (M167/F).
  fightWastedDeathExtra: 12,
  fightTradeDownPenalty: 25,
  // PMSSB-95/F-95/4: premia za PUNKT pumpa (+p/+t) z triggera wejścia lądu
  // (Sandstone Bridge: +1/+1 + vigilance = 12; wystarcza, by ląd z upside
  // przebił basic przy pokrywa 0, mimo −8 za wejście tapnięte). Mutacja
  // grzechotki: 0 → ląd 82 < basic 90 (pomiar PRZED).
  landEtbPumpPerPoint: 6,
  // PMSSB-96/F-96-1 (zgłoszenie właściciela z testów, Gorehorn Minotaurs):
  // kreatura z Bloodthirst BEZ haste w main1 nic nie zyskuje (choroba
  // przywołania wyłącza atak, blok w turze rywala dostępny też z main2),
  // a main2 daje szansę na liczniki (CR 702.54a). Kara musze przebić wynik
  // rzutu (pomiar PRZED: 65,70 > pass 0) — stąd skala jak M167/F.
  bloodthirstMain2HoldPenalty: 80,
  // PMSSB-96/F-96-2 (zgłoszenie właściciela z testów, Goblin Battle Jester):
  // trigger „can't block this turn" na celu już niemogącym blokować (view
  // cantBlock — aura/detain/druk/efekt EOT — albo tapniętym, CR 509.1b)
  // to strata zdolności. Kara 60: żywy cel zawsze wygrywa z martwym, a
  // martwy wróg (no-op) zostaje LEPSZY niż cel WE WŁASNYM rzędzie (−20−v)
  // — przy braku żywego wroga no-op nie jest samookaleczeniem.
  cantBlockInertTargetPenalty: 60,
  fightLifelinkWeight: 1,
  // PMSSB-17 kradzież do EOT: 5 + 2·moc + 4·min(luki,3) + eq(25+5·n);
  // cel własny/brak = −70 (M231 — przebija bazę 50 → poniżej passu).
  gainControlStealBase: 5,
  gainControlAttackWeight: 2,
  gainControlOpenValue: 4,
  gainControlEquipBonus: 25,
  gainControlEquipPerItem: 5,
  gainControlOwnPenalty: 70,
  // PMSSB-19 search_library: 10/9 jak stara tabela ETB (L41 — bazy bez
  // dryfu); two_cards = 9 (najlepsza do ręki) + 7 (połowa grobowa).
  searchToBattlefieldBase: 10,
  searchToHandBase: 9,
  searchLandScrewBonus: 5,
  // PMSSB-20 (mill — re-audyt) + korekta właściciela (2026-11-16): presja deck-outu
  // wroga (wyścig bibliotek) + combo self-mill z reanimacją przy zapasie ≥25 kart
  // w bibliotece (`GRAVE_SYNERGY_MIN_LIBRARY`). Bazy 20+3n / −80 historyczne (guard).
  millFoeDeckOutWinValue: 400,
  millFoePressureWeight: 4,
  millFoePressureCap: 12,
  millReanimateBonus: 15,
  millSelfTargetGuard: 55,
  searchTwoCardsValue: 16,
  // (PMSSB-8/F-L1b: ferociousLootExpected usunięte — patrz klucze wyżej.)
  drawCardValue: 6,
  graveReturnManaWeight: 4,
  // M234 — WŁĄCZONE wprost jako część zlecenia właściciela (efektywność
  // removalu). Wartości dobrane pomiarem (ordering + mirror-eval + divergence):
  //  - TMC*2: 6-drop dostaje +12, 1-drop +2 → wyraźna preferencja drogich celów
  //    (proxy „ma zdolności", bo PlayerView nie niesie `abilities`, ADR 0017);
  //  - deathtouch +14 (~7 pkt worth): tani deathtoucher przeskakuje równorzędne
  //    vanilla, ale nie przebija realnie większego zagrożenia;
  //  - protekcja od mojego koloru +18: stwór nie do przejścia w walce staje się
  //    priorytetem czaru.
  // Zmiana zachowania jest ŚWIADOMA → golden-master (bot-scoring-snapshot)
  // zregenerowany razem z tym commitem; mirror-eval i bot-benchmark bez regresji.
  removalTmcWeight: 2,
  removalDeathtouchBonus: 14,
  removalProtectionBonus: 18,
  // M234/3 — kara za zdejmowanie CZAREM taniego celu, którego i tak zabiję
  // blokerem (oszczędzaj removal na realne zagrożenia). Mała (tie-break):
  // NIE ma przebijać passu przy dobrym celu — działa tylko na TANIE, nieewazyjne
  // cele bez deathtouch/protekcji, gdy mam blokera zabijającego bez straty.
  removalCombatHandledPenalty: 12,
  removalPureLandPenalty: 60,
  // N: patrz deklaracja wyżej — 120 przebija bazę czaru + maks. premię removalu.
  leastPowerRemoveFizzlePenalty: 120,
  // O: 200 = powyżej pełnej ceny ciała 6/5 (2·6+5+3 = 20 w skali `bodyWorth`,
  // ale rzut wyceniany jest z ciałem ~75) — każda własna kreatura na stole
  // czyni rzut gorszym od passu; pusta własna plansza = brak kary.
  selfSacrificeWrathOwnBoardPenalty: 200,
  giftedSelfSacrificeMinEnemyPower: 12,
  giftedSelfSacrificeEnemyLossWeight: 1,
  // M235: this also pushes Benevolent Blessing below pass without a lethal
  // source. Other flash protection Auras retain the legacy off-window penalty;
  // it must exceed their base value so the bot holds them until that window.
  flashAuraOffWindowPenalty: 120, // uwaga G: trzymaj flash-aurę na okno sztuczki
  flashProtectionAuraOffWindowPenalty: 120,
  // K: margines, o który wariant „teraz” schodzi PONIŻEJ passu. Wycena karty
  // (ciało + ETB) jest wyzerowana, a epsilon nadal różnicuje karty z flash —
  // żadna wartość dodatnia nie może wrócić ponad pass (L3).
  flashCreatureEarlyWindowPenalty: 10,
  // M257 r4/B6 T1 — rodzina „aura”: ekstrakcja stałych bloku aury
  // scoreCommand (domyślne = dawne stałe co do punktu; golden-master
  // pilnuje, że domyślne nic nie zmieniają).
  auraBase: 66,
  auraBuffWorthWeight: 2,
  auraHostileEnemyBase: 65,
  auraHostileEnemyWorthWeight: 2,
  auraHostileOwnPenalty: 70,
  auraHostileWorthWeight: 1,
  auraNoTargetPenalty: 50,
  auraLosesKeywordsWastedPenalty: 80,
  // M431 (uwaga z gry wlasciciela 2026-09-25: aura +latanie na stworze, ktory
  // juz je mial). Aura nadajaca slowa-kluczowe byla wyceniana WYLACZNIE po ciele gospodarza
  // (`auraBase + auraBuffWorthWeight*(moc+pump) + (wytrzm+pump)`), a `descriptor.keywords`
  // nie byl czytany nigdzie w wycenie — trzy warianty (3/3 bez keywordow / z flying /
  // z flying+vigilance) mialy identyczne 72,9. Naprawa idzie w slady `equipValuation`
  // (M243/D-G) i `auraLosesKeywordsWastedPenalty` (M200/H): ta sama reguła swiezosci,
  // druga strona lustra. Swiezy grant = +8 (tyle co `ofensywne` w equipValuation),
  // redundancja = -6 (roznica miedzy gospodarzem a jałowym celem na tym samym ciele),
  // a calkowicie jałowa aura = kara, ktora PRZEBIJA baze (L3) — wzor: 80 dla losesKeywords.
  auraKeywordFreshValue: 8,
  auraKeywordRedundantPenalty: 6,
  auraKeywordAllWastedPenalty: 80,
  // M431 (uwaga z gry właściciela 2026-09-25) — rodzina decyzji kroku
  // odkręcania. Rząd wielkości jest LUSTREM rodziny aura (66/80): wybór
  // „zostaw w tapie" jest wart tyle, ile realnie unieruchomiony wróg, a
  // płacimy za niego utratą odkręcenia źródła.
  untapChoiceLockValue: 10,
  untapChoiceOwnLockPenalty: 8,
  untapChoiceSourceTapCost: 6,
  auraProtectionNoThreatPenalty: 40,
  auraProtectionBase: 20,
  auraProtectionThreatWeight: 12,
  curseEnemyBase: 40,
  curseSelfTargetPenalty: 1000,
  // PMSSB-83: pół „podtrzymania” presji — klątwa nie wchodzi natychmiast
  // (wróg może ją usunąć, a my możemy przegrać wcześniej), a mimo to mill 2
  // przy cienkiej bibliotece wroga MUSI przebić zwykłą klątwę. Pomiar PO:
  // biblioteka wroga 25 → 47,7; 10 → 54,9; 4 → 65,7; 2 i 1 → 227,7
  // (deck-out wg `foeMillValue`). PRZED: 36 w każdym z tych stanów.
  curseMillUpkeepWeight: 0.5,
  exploitSkipBase: 20,
  exploitBase: 40,
  exploitDeckOutPenalty: 120,
  exploitThinLibraryPenalty: 60,
  exploitSafeLibraryMargin: 12,
  exploitVictimKeywordWeight: 6,
  exploitVictimAbilityWeight: 8,
  exploitTokenDiscount: 8,
  exploitNoKillPenalty: 30,
  exploitKillAssetMargin: 12,
  exploitKillAuraValue: 30,
  exploitFaceDownEntryCost: 3,
  exploitThinBoardPenalty: 6,
  exploitNetMargin: 1,
  boardPayoffWeight: 0.5,
  tempPumpTrickValue: 18,
  tempPumpStackSaveBonus: 18,
  namedCreatureEntryWeight: 1,
  tempPumpFaceDamageValue: 4,
  tempPumpBlockOdds: 0.5,
  payoffUntappedBodyWeight: 1,
  warpEtbHostMin: 20,
  warpFutileEtbPenalty: 90,
  warpRedundantPenalty: 60,
  // PMSSB-49: karta po warp-caście wraca z wygnania ZA KOSZT MANY i odpala ETB
  // drugi raz (CR 702.185a; sonda: rzut z exile = `cast_permanent`, licznik
  // ląduje na gospodarzu ponownie). Gdy ten recast jest osiągalny w następnej
  // turze, druga wypłata jest realna — liczymy ją z wagą < 1 (dyskont czasu:
  // trigger przyjdzie turę później i po zapłaceniu kosztu many). ×0 = stan
  // sprzed PMSSB-49 (M429 anty-over-fix).
  warpRecastEtbWeight: 0.5,
  // PMSSB-51: ląd (lub inny permanent nie będący stworzeniem) z ETB wymagającym
  // MOJEGO stworzenia (Idyllic Grange) przy pustym stole pali trigger — kara
  // jest mniejsza niż `warpFutileEtbPenalty`, bo permanent ZOSTAJE na stole
  // (rzut/warp to strata karty, ląd to trwała mana). Wartość 40 wystarcza, by
  // bot NAJPIERW wystawił gospodarza, a potem zagrał ląd (kolejność), a nie
  // wyklucza samego land dropu (ląd 90 − 40 = 50 > pass 0). ×0 = stan sprzed
  // PMSSB-51 (M429 anty-over-fix).
  castFutileEtbPenalty: 40,
  // Uwaga B: 1/3 za {2}{U} ma dawną wycenę surowego ciała ~71. Kara 90
  // sprowadza zmarnowany główny payoff poniżej passu także przy premii za
  // nierówną liczbę stworów; ×0 odtwarza zachowanie sprzed poprawki.
  linkedAnimationFutilePenalty: 90,
  // PMSSB-56: kara za zapłatę ratującą kopię czaru bez nowej wartości.
  // Wynik zapłaty to 80 − kara (ward) albo 85 − kara (kontra); progi odmowy
  // to 20/10, więc 120 daje zapas (−40 / −35), a ×0 = stan sprzed PMSSB-56
  // (M429 anty-over-fix).
  redundantCopyPayPenalty: 120,
  stationCloseBonus: 6,
  optionalPayBlockedCastMin: 40,
  optionalPayCastScoreWeight: 0.5,
  libraryDeckOutPenalty: 120,
  libraryThinPenalty: 60,
  libraryThinPerCardPenalty: 6,
  librarySafeMargin: 20,
  libraryTapSafeMargin: 30,
  repeatLibraryDrainTurns: 3,
  // PMSSB-91 — patrz uzasadnienie przy HEURISTIC_PARAM_KEYS.
  externalTriggerDrainScale: 0,
  selfEvasionWastedPenalty: 18,
  negativePumpPowerCap: 1,
  raidHoldBonus: 45,
  counterReflexSacrificeGuard: 1,
  stackRemovalDuplicationPenalty: 20,
  disabledAttachTargetPenalty: 1000,
  cloakLibraryFloor: 10,
  cloakThinLibraryPenalty: 60,
  // J2 (zgłoszenie właściciela 2026-11-23): „po wykonaniu czary library nie
  // powinna spaść poniżej 10... wszędzie" — jedna podłoga dla wszystkich
  // komend opróżniających bibliotekę (mill, tutor, płatność, doboru, aktywacje).
  libraryDrainFloor: 10,
  // M429 „licznik na wskazanym celu" (P1 Mutagen, pomiar PRZED: remis 14/14/14).
  // Przemysłane wartości (nie tuner): patrz uzasadnienie przy HEURISTIC_PARAM_KEYS.
  counterBase: 2,
  counterAmountWeight: 4,
  counterHostWorthWeight: 2,
  counterCombatBonus: 12,
  counterDoomedHostPenalty: 20,
  // PMSSB-23 (F2/F3) — patrz uzasadnienie przy HEURISTIC_PARAM_KEYS.
  counterThreatWeight: 0.5,
  counterThreatCap: 15,
  counterSpreadPerRecipient: 4,
  // PMSSB-23 (F4/F5) — patrz uzasadnienie przy HEURISTIC_PARAM_KEYS.
  counterEvasionBonus: 5,
  counterLateWindowPenalty: 4,
  counterLethalClockBonus: 50,
  counterInstantHoldPenalty: 120, // zgłoszenie D: patrz uzasadnienie przy HEURISTIC_PARAM_KEYS
  pumpBiteHoldPenalty: 120, // zgłoszenie D etap 7: patrz uzasadnienie przy HEURISTIC_PARAM_KEYS
  faceBurnHoldPenalty: 120, // zgłoszenie D etap 8 (K4a): patrz uzasadnienie przy HEURISTIC_PARAM_KEYS
  removalUpkeepHoldPenalty: 120, // zgłoszenie D etap 9 (K4b): patrz uzasadnienie przy HEURISTIC_PARAM_KEYS
  tokenUpkeepHoldPenalty: 120, // zgłoszenie D etap 11 (K6): patrz uzasadnienie przy HEURISTIC_PARAM_KEYS
  // M429 „wtasowanie kart z grobu do biblioteki" (P2 Memory's Journey).
  // Próg presji = `librarySafeMargin` (20, istniejąca rodzina biblioteczna).
  // Dopłata ratunkowa 8/kartę: 3 karty przy cienkiej bibliotece = 34 pkt efektu
  // (84 z bazą czaru) — realny ratunek, a nie „ładna karta"; przy zdrowej
  // bibliotece kara 70 spycha rzut pod pass.
  graveyardShuffleBase: 4,
  graveyardShuffleCardValue: 2,
  graveyardShuffleRescueWeight: 8,
  graveyardShuffleNoPressurePenalty: 70,
  graveyardShuffleEmptyPenalty: 70,
  // M429 „masowy pump/debuff do końca tury" (P3 Charismatic Vanguard) —
  // ekstrakcja stałych istniejącej reguły (M106/Z7, M218/1); wartości == dawne.
  teamPumpPerCreature: 6,
  teamPumpEmptyPoolPenalty: 30,
  teamPumpNoChangePenalty: 25,
  teamPumpSorceryOffWindowPenalty: 60,
  // PMSSB-21 (mikro) — cel wskazywany przez przeciwnika: PMSSB-21/R1.
  // Bazowa 30 = dawna stała (kotwica, „najsłabszy realny wariant" M429).
  // Dopłata za zagrożenie = 0,5 × (moc·2 + wytrzymałość) z limitem 15:
  // 4/4 → 36, 1/3 → 32,5 (dawny remis rozstrzygnięty), 12/12 → 45 (limit).
  // Próg dobicia (100 + 2·moc) pozostaje nieosiągalny dla tej gałęzi.
  opponentTargetFoeBase: 30,
  opponentTargetThreatWeight: 0.5,
  foodKeepValue: 12,
  foodDecisiveBonus: 25,
  // O3/U5 — patrz uzasadnienie przy HEURISTIC_PARAM_KEYS (dawne twarde 10 i 2).
  foodKeepLowLifeThreshold: 10,
  foodKeepLowLifeMultiplier: 2,
  opponentTargetThreatCap: 15,
  // PMSSB-24/F1 (Fala A) — kolejność wierzchu. Waga 1 = różnica liczona
  // w tych samych jednostkach co `cardKeepValue` (skala „czy chcemy tę kartę
  // dobrać"), więc nie wprowadza nowej skali i nie przesuwa decyzji o
  // podzbiorze odłożonym (kotwica anty-over-fix: przy `scryOrderWeight: 0`
  // wartości wracają do stanu sprzed fali, w tym do preferencji kolejności
  // oryginalnej przy surveil). Dyskonto 0,6 = karta o jedną pozycję głębiej
  // jest warta 60% — bardziej strome niż „pół na pół", bo najbliższe dobranie
  // jest pewne, a drugie wymaga przetrwania tury przeciwnika.
  scryOrderWeight: 1,
  scryOrderDiscount: 0.6,
  // PMSSB-24/F4: 3 pkt za kopię, max 2 kopie (−6) — mniej niż wartość taniego
  // stwora z ciałem (9 przy 3 lądach), więc duplikat nie zrównuje się ze
  // śmieciem, tylko schodzi o „pół karty".
  cardDuplicateDiscount: 3,
  cardDuplicateMaxCopies: 2,
  // PMSSB-24/F3 + korekta właściciela (2026-11-16): 2 pkt za źródło na kartę,
  // limit 4 — tyle, ile `MILL_CAUTION` (2), więc JEDNO źródło w ręce znosi
  // ostrożność grobu dla karty na granicy opłacalności przy ≥25 kartach w bibliotece.
  surveilGraveSynergyPerSource: 2,
  surveilGraveSynergyCap: 4,
  pureSurveilLastCardPenalty: 60,
  isolatedCombatChipPenalty: 51,
  setBaseTargetEnabled: 1,
  lastChanceDrawBonus: 14,
  imminentAttackRemovalBonus: 100,
  equivalentLethalReservePenalty: 56,
  forcedBlockTrickBonus: 20,
  // PMSSB-25/F1: 5 pkt — tyle, ile warta jest różnica między dwiema grywalnymi
  // kartami w regule ciała, więc „niechciana" wygrywa z każdą kartą grywalną
  // o ciele do ~10 (2×moc+wytrz), ale nie z regułą koloru właściciela (M408),
  // która jest liczona osobną gałęzią i zostaje nietknięta.
  discardUnwantedBonus: 5,
  // PMSSB-81: pomiar PRZED — karty 3/2 (wartość 10) i 5/3 (19) dostawały
  // IDENTYCZNE 20 pkt preferencji (clamp 10), więc picker remisował. Po:
  // 23,7 vs 21,4 — tańszy/gorszy stwór wychodzi wyżej, a najlepsza karta
  // „bez koloru" (wartość ≥ clamp) nie schodzi poniżej 21, czyli powyżej
  // sufitu gałęzi grywalnej (20). Anty-over-fix: baza 25 nietknięta.
  discardUncastableClamp: 20,
  discardUncastableScale: 0.25,
  // PMSSB-26: stopnie dobrane do istniejącej skali `cardKeepValue` — karta
  // niegruntowa dostaje 4..12, więc „neutralna" (8) trzyma land nad zwykłym
  // stworem, a „niska" (-6) oddaje go chętniej niż cokolwiek grywalnego.
  // „Bardzo duża" (30) sięga sufitu klamry `-min(30, ...)` w regule ciała,
  // więc land jedynego źródła koloru nie przegra z żadną zwykłą kartą.
  landKeepCritical: 30,
  landKeepHigh: 18,
  landKeepNeutral: 8,
  landKeepSaturated: -6,
  landColoredCriticalMax: 0,
  landColoredHighMax: 1,
  landColoredNeutralMax: 2,
  landTotalCriticalMax: 2,
  landTotalHighMax: 4,
  landTotalNeutralMax: 6,
  // PMSSB-28: 6 — tyle, ile dawna waga potrzeby many, więc skala się nie
  // zmienia; wystarcza, żeby JEDEN wróg w kolorze (5+6=11) wygrał z kolorem
  // pustym (5) i żeby trzy (5+18=23) nie zostawiły wątpliwości.
  colorProtectionPerCreature: 6,
  // J: 40 — powyżej sufitu dawnej heuristicie przy realnych stołach
  // (5 + 6×N; N=3 to 23), a poniżej progu DOBICIA (100 + liczba kolorów),
  // więc ochrona ratująca życie nadal wygrywa z każdym innym wyborem.
  colorProtectionCombatBonus: 40,
  // J: 2 — każde zatrzymane obrażenie warte 2 pkt: bloker 1/4 pod 5/5 bierze
  // 40 + 10 = 50, a kolor spoza walki dostaje 5 (nigdy nie wyprzedzi).
  colorProtectionCombatDamageWeight: 2,
  colorManaNeedPerCard: 6,
  // K: 20 — zagranie jest gorsze od niezagrania (pass = 0), a nic innego nie
  // ma tu znaczenia: ląd ginie natychmiast, więc żadna premia pokrycia nie
  // może tego przebić. Pokrętło ×0 przywraca stan sprzed K (delta −12).
  landEtbUpkeepUnplayablePenalty: 20,
  // Batch 77/E6: 40 — zwykły ląd z ręki (90 + delta) wyprzedza tył MDFC
  // z zapasem większym niż sufit delty (±25), więc front zostaje czarem;
  // bez zwykłego lądu i z odległym frontem tył gra się jak zwykły ląd.
  modalLandOtherLandInHandPenalty: 40,
  // 40 — front rzucalny w następnej turze: zagranie tyłem spada do ~50,
  // nadal ponad pass (0), więc przy pustej ręce lądów bot zagra ląd, ale
  // każda inna sensowna akcja tej tury (rzut) wygrywa kolejność.
  modalLandFrontSoonPenalty: 40,
  // L (zgłoszenie właściciela 2026-10-29, Ambulatory Edifice): opcjonalny
  // debuff „−X/−X do końca tury" na wrogu wart jest ZAPŁATY tylko wtedy, gdy
  // ZABIJA (SBA, CR 704.5f) i trafia w cel WAŻNY. Właściciel: „to musiałby być
  // jakiś super ważny stwór — TMC (z aurami i equipment) przynajmniej 5, albo
  // taki, który ma super unikalne zdolności (jedyny z lataniem / menace /
  // protection / landwalkiem działającym przeciwko botowi)".
  debuffPayoffMinInvestment: 5,
  // 3 za punkt P/T — TA SAMA skala co dotychczasowa tabela ETB (3 × (|P|+|T|),
  // sufit 15 = skala `damage`); sufit niżej, bo efekt jest jednorazowy.
  debuffPayoffPerPoint: 3,
  debuffPayoffCap: 15,
  // PMSSB-29: 25 — dawna baza, więc relacja do `-40` za rezygnację zostaje;
  // przy wspólnej mierze (−6..30) rozstrzał wariantów to 19..55, czyli wciąż
  // daleko od progu rezygnacji.
  searchFoundBase: 25,
  // PMSSB-30: 30 — dawna baza; przy wspólnej mierze (−6..30) rozstrzał to
  // 24..60, wciąż daleko nad −5 za rezygnację.
  satyrLookBase: 30,
  blockGoodTradePerPoint: 2,
  blockFreeAbsorbBonus: 1,
  // N: 2 — wystarcza, bo po cofnięciu nagród wariant trzyma już
  // −blockerValueLost − blockersUsed (zawsze < 0); marża tylko cementuje.
  uphillTmcTradeMargin: 2,
  // O: 90 — skala leastPowerRemoveFizzlePenalty (przebija bazę czaru + rider
  // gain_life); biblioteka: 10 kart ≈ 10 tur do wyliczenia.
  removalCheapTargetPenalty: 90,
  removalHoldLibraryFloor: 10,
  // Tani removal przeznaczony do tokenów: 4 mocy za koszt 2 już grozi
  // szybkim zegarem; drogie czary wymagają proporcjonalnie większego celu.
  removalTokenThreatCostMultiplier: 2,
  modalIndependentRemovalWeight: 1,
  // PMSSB-32 (wartości przemyślane, pomiar PRZED:
  // /home/user/scratch/pmssb32-mana-przed.mjs): nowe wymiary to DOPŁATY/KARY
  // nad starą arytmetyką (anty-over-fix — realne odblokowanie liczbowe z
  // net > 0 nadal płaci dokładnie 4·net, jak przed pętlą).
  // Ciało: 2 za punkt, sufit 8 (≈ jedna karta z ręki; nigdy nie przebija
  // premii za duże odblokowanie liczbowe), żeby „mana z 4/4 przed atakiem”
  // była rozstrzygająco droższa od „many z 0/1 ściany”, a nie blokowała
  // rzutu (auto-płatność silnika i tak do-tapuje źródło przy cast ofercie).
  manaTapBodyPerStat: 2,
  manaTapBodyMax: 8,
  // H (zgłoszenie właściciela 2026-10-08, Krumar Initiate): „Pay X life”
  // można wydać bezpiecznie do 25% puli — powyżej każdy punkt X jest karany
  // na tyle mocno, że X zatrzymuje się na progu (przykład właściciela: 5 życia
  // za 5/5 przy 20 życia, nie 8 za 8/8).
  payLifeXThreshold: 0.25,
  payLifeXOverThresholdPenalty: 6,
  // H: punkt powyżej rozmiaru, który już przeżywa największe ciało wroga, jest
  // wciąż ciałem — ale waży MNIEJ niż życie płacone za punkt (2 pkt), więc
  // bot nie przepłaca: rośnie do celu, nie do limitu many.
  endureOversizeWeight: 1,
  // H: token endure to DRUGIE ciało na polu (może blokować, gdy źródło
  // atakuje) — stara, płaska wycena 42/40 kodowała to samo na stałe 2 punkty.
  endureTokenBodyPremium: 6,
  // PMSSB-34 (pomiar PRZED: /home/user/scratch/pmssb34-koszt-przed.mjs, scenariusze A/B):
  // 1 punkt za manę — DOKŁADNIE ta sama skala co `creatureManaCostWeight` przy
  // rzucie stwora (L41/L48: jedna arytmetyka kosztu, nie druga). Wyjątkiem są
  // zdolności z `add_mana` (koszt policzony w `net`, PMSSB-32/A).
  abilityManaCostPenalty: 1,
  lastingManaWindowOn: 1,
  // PMSSB-94 (Batch 77): pomiar PRZED/PO w tools/pmssb94-batch77-{przed,po}.json.
  colorlessCastRewardLeadOn: 1,
  regenSacrificeSwapCapOn: 1,
  graveyardReturnLastingOn: 1,
  lethalDrainOverridesLibraryFloorOn: 1,
  subtypeGraveyardConditionOn: 1,
  wipeSaveEtbWeight: 1,
  attackStealEquipmentPumpOn: 1,
  // PMSSB-62: 1 licznik {E} = 3 pkt (dawna kara `-3 * ability.cost.energy`
  // z PMSSB-56, teraz wspólna dla wszystkich ścieżek płatności i zysku).
  energyCounterValue: 3,
  // Ciało sprzętu liczone tą samą funkcją co przy przeniesieniu
  // (`equipValuation.bodyValue`), wagą 1 — dopłata, nie zamiana bazy
  // „10 + 2 × moc nosiciela" (anty-over-fix M429).
  equipPumpBonusPerPoint: 1,
  // PMSSB-35 (sonda PRZED: /home/user/scratch/pmssb35-odroczenie-przed.mjs,
  // scenariusze S1–S15). Trzy wymiary odroczenia — wszystkie DOPŁATY nad
  // dotychczasowymi bazami (anty-over-fix: baza 55 plotu i −15/+5 warpu
  // zostają; przy braku oferty rzutu odroczenie nie traci nic ponad cenę
  // własnego kosztu):
  // - redundant: plot droższy (lub równy) od rzutu, który JUŻ jest w ofertach,
  //   jest grą dominowaną — płacisz co najmniej tyle samo i czekasz turę
  //   (zmierzone S6: Tumbleweed Rising {1}{G}, plot {3}{G} → 55 vs rzut 49,98).
  //   Surcharge musi przebić bazę 55, żeby rzut wygrywał (L3: kara przebija
  //   premię), ale zostaje pod progiem „nigdy nie plotuj" — karta bez oferty
  //   rzutu zachowuje dawną bazę.
  plotRedundantPenalty: 30,
  // F14: 2 pkt/moc to miara obrażeń z ataku w reszcie wycen (2·moc + wytrzymałość);
  // 0,25 ponad nią rozstrzyga remis na rzecz ataku. Kalibracja: wymiana karty
  // (7 pkt) opłaca się 2/2 (−4,5), nie opłaca 4/4 (−9). 0 = zachowanie sprzed zmiany.
  tapForfeitsAttackWeight: 2.25,
  // - delay: jedna tura zwłoki to jedna tura bez efektu (ten sam rząd co
  //   koszt many: 1 pkt/pt, więc {4} płacone teraz przewyższa 5 pkt zwłoki).
  plotDelayPenalty: 5,
  // - wait: każde odroczenie suspendu to liczniki czasu, po jednym zdejmowanym
  //   na turę (CR 702.62c) — 1 pkt to ta sama jednostka co 1 mana w wymiarze
  //   kosztu. 4 liczniki Mindstaba = 4 pkt: gdy rzut jest nieosiągalny,
  //   inwestycja zostaje wyraźnie opłacalna (S1: 30 − 2 − 4 = 24 > 0), a gdy
  //   rzut JEST w ofertach, suspend schodzi pod niego (S2: 8 − 2 − 4 = 2),
  //   nie znikając przy tym z gry (wariant „czar chwilowo jałowy, rzut
  //   nieopłacalny” nadal zostaje nad passem).
  suspendWaitPenalty: 1,
  // (F10: koszt {B} = 1, nie 2 — wyniki S1/S2 wyżej to dziś 25 i 3.)
  // H2: baza suspend to najwyżej 30 (rzut nieosiągalny, patrz S1 wyżej), więc
  // 40 sprowadza każdy wariant Głównej 1 strictly pod pasowanie (≤ −10),
  // zostawiając Głównej 2 pełną wycenę inwestycji. Por. morbidMain1Penalty 90
  // przy bazie ciała ~70 — kara przebijająca realne maksimum rodziny.
  suspendMain1Penalty: 40,
  // PMSSB-69 + audyt #168/A-3 (CR 726): składnik ETB = 6 za venture także
  // u obecnego posiadacza, + dopłata za kradzież, − kara ekspozycji dla nowego posiadacza.
  // initiativeStealBonus 6 = jedna venture ≈ jedna dobrana karta (drawCardValue): objęcie zabiera wrogowi postęp.
  initiativeStealBonus: 6,
  // initiativeExposurePenalty 2 za każdy stwór wroga bez defendera z mocą > 0: 1/3 venture na atakującego
  // (ryzyko, że zada obrażenia w swojej turze i odbierze inicjatywę). Modelu bloków własnych nie ma (konserwatywnie).
  initiativeExposurePenalty: 2,
  // initiativeExposureCap 6 = jedna venture: kara nie zjada więcej niż dawny składnik ETB (wynik ≥ 0).
  initiativeExposureCap: 6,
  // Zgłoszenie E (2026-11-16, Forever Young): bez stworów do odzyskania
  // `spellBase (50) + drawCardValue (6) - 75 = -19 < 0`; w desperacji
  // (`life <= 5` lub śmiertelny stół) spada do `-35` → `+21 > 0` (kopie po ratunek).
  graveLibraryTopEmptyPenalty: 75,
  graveLibraryTopDesperatePenalty: 35,
  graveLibraryTopLowLifeThreshold: 5,
  graveLibraryTopMinCreatureBody: 5,
  graveLibraryTopCreatureWeight: 4,
  graveLibraryTopAntiDrainBonus: 6,
});

/**
 * Łączy nadpisania parametrów z domyślną konfiguracją i odrzuca literówki.
 * Zwracany obiekt jest nowy i zamrożony — tuner nie może zmienić konfiguracji
 * używanej przez inną instancję bota (ani przez caller po jego utworzeniu).
 * Symetryczne do normalizeHeuristicWeights (jedna konwencja walidacji).
 */
export function normalizeHeuristicParams(overrides = undefined) {
  if (overrides == null) return Object.freeze({ ...DEFAULT_HEURISTIC_PARAMS });
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new TypeError('Parametry heurystyki muszą być obiektem');
  }
  const unknown = Object.keys(overrides).filter((key) => !HEURISTIC_PARAM_KEYS.includes(key));
  if (unknown.length > 0) {
    throw new RangeError(`Nieznane parametry heurystyki: ${unknown.join(', ')}`);
  }
  for (const key of Object.keys(overrides)) {
    const value = overrides[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new RangeError(`Parametr heurystyki ${key} musi być skończoną liczbą`);
    }
  }
  return Object.freeze({ ...DEFAULT_HEURISTIC_PARAMS, ...overrides });
}
