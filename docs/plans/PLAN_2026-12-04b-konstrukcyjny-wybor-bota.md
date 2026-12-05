# Plan — konstrukcyjny wybór wariantu zamiast enumeracji (+ A6, A7)

Data: 2026-12-04. Gałąź `arena/8648b592-mtg`, PR #195 (draft). Tryb ADR 0020.

## Zlecenie

Właściciel po raporcie powtórki audytu #193 („A czemu bez poprawek?”):

1. A6 — komentarz testu `real-cards-batch11` obiecuje więcej, niż test sprawdza.
2. A7 — ok. 145 sklejonych tokenów w dokumentach #193.
3. Zasada nadrzędna: „w silniku NIGDZIE miało nie być przeliczania wszystkich
   wariantów!!!! Żadnych permutacji! Bot miał wybierać wariant i dopiero wtedy
   miała być sprawdzana legalność TYLKO TEGO JEDNEGO wariantu!”

Zasada 3 zastępuje dawną decyzję O-2 (2026-10-17: „oferta jest KOMPLETNA —
bez limitu”). Obie da się pogodzić: oferta pozostaje kompletna jako
**deskryptor** (pule wyboru), a nie jako lista wszystkich kombinacji.
Kontroler konstruuje jeden wariant, a `execute` waliduje tylko ten wariant.

## Błąd w moim poprzednim raporcie

`c888bb3` (A1) naprawił aggro przez iterator `targetCommandChoices`, który
wylicza iloczyn pul celów. Była to ta sama enumeracja, tylko leniwa. Raport
nazwał koszt kombinatoryczny („Otwarte”) akceptowalnym, choć to sprzeczność
z zasadą 3.

## Inwentarz enumeracji (stan HEAD `18360ca`)

Kontrolery:

- K1 `heuristic-bot` — `divisionChoices` (wszystkie podziały Flames/Fiery
  Justice: 24 804 opcje przy 50 stworach).
- K2 `heuristic-bot` — `targetCommandChoices` (cele ról Pinecone: 2600
  przy 50 tokenach).
- K3 `heuristic-bot` — surveil: wszystkie podzbiory × kolejności (1990 przy
  10 kartach).
- K4 `aggro-bot` — `targetCommandChoices` (`c888bb3`).
- K5 `random-bot` — `targetCommandCount/At` (losowanie rangi; nie wylicza,
  ale liczy iloczyn — do sprawdzenia przy deskryptorach z ograniczeniami).
- K6 `heuristic-bot` — `podzbioryAtakujacych` (≤32 podzbiory), maski
  `killable` (≤2^12) — wewnętrzne przeszukiwanie wyceny z limitem, nie oferta.
  Do decyzji właściciela, czy zasada obejmuje też ograniczone wewnętrzne
  przeszukiwanie.

Silnik (`legalCommands` widoku):

- S1 `game-state` — `resolve_scry`: 2^N podzbiorów × permutacje (N≤4).
- S2 `game-state` — `resolve_proliferate`: wszystkie podzbiory (≤6 kandydatów).
- S3 `game-state` — `handCombinations`: koszt „discard N” przy darmowym rzucie.
- S4 `spells` — `legalTargetCombos`: iloczyn pozycji celu dla każdego czaru
  wielocelowego poza niezależnymi rolami (zwykłe rzuty, kicker, flashback/okna
  „you may cast”, tryby zależne, triggery, aktywacje).
- S5 `spells` — `legalModeCasts` z `variableTargets`: wszystkie kombinacje
  „up to N target” (O-2: do ~10^5 przy 100 stworach).
- S6 `spells` — `legalSpellCasts` bez flag (diagnostyka/testy) wylicza
  podziały i cele. Widok używa wersji kompaktowej.
- S7 `game-state` — `resolve_mulligan_bottom_choice`: po sprawdzeniu już
  ziarna (n okien cyklicznych zamiast C(n,k)) — zgodne.
- S8 `game-state` — okna darmowego rzutu (epic/suspend/rebound/darmowy rzut
  z ręki, `freeSpellCastOffers`): podziały (`dividedDamageDivisions`), cele
  (`legalTargetCombos`) × warianty kosztu (`handCombinations` dla „discard
  N”). Walidacja komendy to PRZYNALEŻNOŚĆ do listy ofert
  (`handFreeCastOfferMatches`), więc wymaga przebudowy walidacji na
  sprawdzenie jednego wariantu (jak `cast_spell`), nie tylko zmiany oferty.
  Obejmuje też S3.

Znalezisko po drodze — A8: scry kładł spód zawsze w kolejności podglądu,
choć CR 701.22a (dosłownie) mówi „on the bottom of your library in any
order”.

Już zgodne (ziarna + walidacja w `execute`): surveil (#193), deklaracje
ataku/bloku, zestawy celów triggera (ziarna), `resolve_reveal_order`,
`resolve_index_choice`, podział Flames w widoku (`divisionChoice`).

## Etapy / commity

- [x] E1 — kontrolery (K1–K4): konstrukcja (`a17d2a8`).
  - Podział: wartości porcji, potem DP po liczbie celów, potem wspinaczka.
  - Cele ról: zamiany per pozycja.
  - Surveil: przełączanie jednej karty mill↔top i kolejność z nierówności
    o przestawieniu.
  - Aggro: najsilniejszy wróg per pozycja.

  Strażnik `test/bot-constructive-choice.test.js` (RED na HEAD 4/4).
  Testy wyceny konkretnego wariantu pytają wprost (`bot.scoreOf`), nie
  przez ślad. Razem z A6.
- [x] E2 — S1 scry: ziarno + walidacja (wzorzec surveil); bot konstruuje
  (keep/bottom per karta + kolejność). UI: kreator scry. Razem z A8
  (`0b3ac5a`).
- [x] E3a — S2 proliferate: zawsze ziarna; konstrukcja w heuristic
  (wspinaczka), losowy podzbiór w random; kreator stołu już konstruował.
- [x] E3b — S8 (z S3): okna darmowego rzutu — walidacja jednego wariantu
  zamiast przynależności do ofert; oferta = ziarno + deskryptory.
  (`8857a02`, `0363fc0`: cele, podział i karty kosztu waliduje `castSpell`;
  dopasowanie do oferty zostało tylko po wymiarach jednoelementowych —
  tryb, stun, ofiara kosztu, payAlt, X.)
- [x] E4 — S4/S5: deskryptor `targetChoice` dla wszystkich czarów
  wielocelowych (`31c82d4`–`c16d578`).
  - Pule per pozycja plus ograniczenia: rozłączność „target” (CR 601.2c),
    `anotherTarget` (CR 115.4), opcjonalność, liczność „up to N”.
  - Kontroler konstruuje, a `execute` waliduje jeden wariant.
  - Może wymagać kilku commitów, bo dotyczy UI `multi-target.js`.
- [x] E5 — A7 (`2576d0e`): sklejenia w dokumentach #193 (KOREKTA, PLAN #193, HANDOFF
  2026-12-02, AUDYT_PR192, wpisy #193 w PROJECT_HISTORY). Narzędzie
  przepuszcza ścieżki, hashe i identyfikatory; każdą zmianę przeglądam
  w word-diff.
- [x] E6 — raport („Otwarte” był błędny), LESSONS (lekcja + kondensacja),
  PROJECT_HISTORY, handoff, opis PR, `test:all`, quick vs 599/672.
  (L197 + skrócenie L196; quick 604/672 na `1b80570`.)

Każdy etap: `npm test` + `npm run build` zielone (ciche logi w `.arena/`),
commit, push. Bez force push, bez merge, bez progów i bez regeneracji wzorców.


## Uzupełnienie po decyzji właściciela (2026-12-04, druga uwaga)

Właściciel: „Wszystkie te miejsca napraw. […] W każdym rodzaju wyboru, w tym
wyboru bota heurystycznego ma nie być porównywania kombinacji tylko decyzja
oparta o kryteria wyboru i na koniec sprawdzenie legalności.” Decyzja O-2
z 17 października jest nieaktualna, bo dotyczyła porównywania z listą
wszystkich wariantów.

Konsekwencja dla E1: wspinaczka (`climbChoice`) i DP po liczbie celów też
porównują całe warianty, więc trzeba je zastąpić kryteriami per element.

Reguła stosowana w każdym miejscu:

- Dozwolone: kryterium dla JEDNEGO elementu, np. wartość celu, karty,
  atakującego albo blokera. Wybór jednej wartości X albo jednego celu z puli
  to wybór elementu, nie kombinacji.
- Zabronione: generowanie i porównywanie krotek celów, podzbiorów,
  kolejności, podziałów, deklaracji ataku i bloku (także wewnątrz wyceny,
  np. przewidywanie bloków przeciwnika).
- Wariant buduje się z kryteriów, a legalność sprawdza się raz, na końcu.
  Konflikt, np. ten sam cel dwa razy przy CR 601.2c, rozstrzyga kryterium:
  następny najlepszy element.
- Nie dotyczy algorytmów sprawdzania legalności jednego wariantu (np.
  dopasowanie pipów many do jednostek puli w `matchPipAssignment`). To jest
  walidacja, a nie wybór.

### Pełny inwentarz do naprawy

Bot heurystyczny (wybór):

- [x] B1 — mój E1: `climbChoice` (podział, cele ról, surveil/scry, proliferate)
  i DP podziału → kryteria per element.
- [x] B2 — `synthesizedAttackDeclarations` (prefiksy rozmiarów 1..n),
  `podzbioryAtakujacych` (≤32 podzbiory, sonda zamiaru ataku) → kryterium
  per atakujący (`attackPlanIds`: obowiązkowi + reszta wg siły bojowej,
  każdy wchodzi tylko przy ścisłym wzroście wyceny; zabójczy atak — całość).
- [x] B3 — `synthesizedBlockDeclarations` (gangi 2..n), maski `killable` (≤2^12)
  w wycenie bloku, DFS `survivesProjectedCrackback` (grupy blokerów) →
  `constructBlockDeclaration` (dwa przejścia: pokrycie, potem grupy
  zabójcze), `planAttackerDamage` (przeżycie, potem wartość — niezależne od
  kolejności tablicy), `blockersAbsorbedDamageOf` (przydział z kryterium albo
  bezpieczna górna granica), obrona kontrataku budowana po kolei.
- B4 — [x] `synthesizedTriggerTargetSets` (rozmiary 2..max) → kandydat po
  kandydacie wg własnej wyceny; [x] `resolve_untap_choice` (z B1);
  [x] warianty pośrednie X → `constructXCastChoices`: jedna komenda X na
  grupę rzutu (wybór elementu z puli wartości), ziarna grupy znikają z puli.

Testy, które szukały konkretnych wariantów `attack[...]`/`block[...]` w
śladzie, pytają o nie wprost (`test/helpers/variant-label.js` →
`bot.scoreOf`). Zmiany oczekiwań (każda z komentarzem z datą): PMSSB-31 A2/B4
(grupa zabójcza 8 > 7), PR168 A-4 (brute force zostaje wyrocznią granicy:
wynik ≥ optimum obrońcy i ≤ moc ataku), umbra 606 (projekcja remisu czytana
wprost przez `tieProjectionOf`), PMSSB-79/5a, 7c i PMSSB-4 F-A1 (wycena
każdego X wprost; w śladzie jedna komenda X).

Quick po B2/B3 (`4496bde`): heurystyka 604/672 (vs aggro 276, vs random
328), wcześniej 602/672 — bez regresji siły.

Silnik (oferta lub wybór w imieniu gracza):

- S4/S5 — `legalTargetCombos` w ofertach (czary, kicker, tryby, aktywacje
  `abilities.js`, okna „you may cast”) i „up to N target” → deskryptor
  `targetChoice` z ograniczeniami; walidacja jednego wariantu.
  Projekt (2026-12-04, CR 115.3 / 115.4 / 115.6 / 601.2c pobrane dosłownie):
  1. Protokół: `targetChoice` = { slots, optional?, words?, another?,
     dependent? } — pula per pozycja, pozycja „up to” (null), numer
     wystąpienia słowa „target” (różne cele w obrębie jednego wystąpienia,
     CR 115.3), „another target” (CR 115.4), pula zależna od gracza z innej
     pozycji (Memory's Journey: `dependent[j] = { ofSlot, byPlayer }`).
     `targetSelectionFits` sprawdza tylko kształt wyboru (członkostwo,
     null tylko w pozycji opcjonalnej, różność); legalność — execute.
  2. Silnik: `targetChoiceSeed` = pierwszy legalny wektor (sprawdzenie
     istnienia, zatrzymane na pierwszym znalezionym — nie lista) + deskryptor.
     Każde miejsce `for (combo of legalTargetCombos(...))` w ofertach daje
     jedno ziarno.
  3. Stół: ogólny kreator celów z deskryptora w `play()` (przed kreatorem
     many, CR 601.2c przed 601.2g–h); Pinecone (role) zostaje przy planie ról.
  4. Boty: heurystyka — pozycja po pozycji najlepszy element puli (null dla
     „up to”, pula zależna po wyborze gracza); aggro — najsilniejszy wróg
     per pozycja; random — losowanie per pozycja (wagi jak dotąd: iloczyn pul).
  5. Testy: helper budujący komendę z ziarna dla wskazanych celów zamiast
     szukania krotki na liście ofert.
  Kolejność: protokół + silnik (bez konsumentów) → okna rzutu
  (`epicCastOffers`) → `legalModeCasts` (S5) → `legalSpellCasts` z ręki →
  aktywacje → kicker/flashback/escape/adventure.
  - [x] S4.1 (`31c82d4`): protokół z ograniczeniami + `targetChoiceSeed`
    (leniwy generator, zatrzymany na pierwszym legalnym wektorze).
  - [x] S4.2: okna rzutu (`epicCastOffers`: Epic, Halo Forager, Baral,
    suspend, rebound, madness, Vaan, Discover) — jedno ziarno celów
    (+ `divisionChoice` zamiast iloczynu podziałów przy Fiery Justice);
    bramki biorą cele/podział z komendy i walidują je (`castSpell`,
    `castSpellWithoutManaCost`, `castMadnessSpell`). Stół: plan z
    deskryptora (`targetChoicePlanOf`, nakładające się pule dozwolone),
    komenda z `targetCommandForSelection`; krok celu Epic z deskryptora;
    przechwycenie w `play()` dla pozostałych okien. Boty: heurystyka —
    pozycja po pozycji najlepszy element puli, pozycje dalsze dopasowane
    do już wybranych (`targetPrefixFits`); aggro — najsilniejszy wróg per
    pozycja we WSZYSTKICH typach komend; random — pozycja wirtualnej listy
    łamiąca ograniczenie → losowanie per pozycja. Strażnik: Shock w oknie
    Epic przy 30 stworach → 1 oferta (było 32), RED na starym kodzie.
  - [x] S5a: ręka (`legalSpellCasts`), kicker, cleave, X, tryby (także role
    one-or-both zawsze z `roleIndices` — bez trybu „kompaktowego”), escape,
    flashback, przygoda i forward trybów w `freeSpellCastOffers` dają jedno
    ziarno celów (`targetSeedFields`); okna X/Fireball przekazują deskryptor
    dalej. Boty: heurystyka — cele, POTEM podział na wycelowanej komendzie;
    ślad niesie `elements` (wartość kryterium per element puli, jedna
    pozycja zmieniona — nie konkurujące oferty; odczyt przez
    `traceOptions`, `src/controllers/trace-options.js`); własne skany ofert
    bota (ugryzienie, tańsze zabicie, ochrona blokującego) czytają pule
    ziaren (`offersTarget`); martwa flaga `compactTargets` usunięta. Random — waga rzutu = iloczyn (cele × podział),
    dwa niezależne indeksy. Stół: plany wielocelowe/jednocelowe/ofiary
    (Lash) z deskryptora, worek wyboru → pozycje (`assignToSlots`), maks.
    celów z rozmiarów pul (`descriptorMaxTargets`), role one-or-both
    wyprowadzane z pul (`withDerivedRoles`), dar nie rozbija grupy,
    jedyny kandydat każdej pozycji nie otwiera kreatora (M131), wyciszenie
    M2 porównuje elementy pul. Testy: komenda budowana z ziarna
    (`withTarget(s)`, `slotVariants`, `offeredTargetIds`, `scoresOf`).
    Golden-master śladu: wszystkie decyzje i wyceny identyczne, a dawne
    `options` == nowe `options` ∪ `elements` w każdym wpisie (sprawdzone
    skryptem na zrzutach `--dump` starego i nowego kodu) — fixture
    zregenerowany świadomie (zmiana wyłącznie kształtu śladu).
  - [x] S5b `legalModeCasts` `variableTargets` („up to N”) i `stunAmongTargets`:
    jedno ziarno — N = min(max, pula) miejsc z tą samą pulą, jedno słowo
    „target”, miejsca ponad `min` opcjonalne, `packed` (komenda niesie
    listę bez `null`), `amongTargets: 'stunTargetId'` (pole wskazuje jeden
    z wybranych celów; bez celów pola nie ma). Walidacja wykonania bez
    zmian (`validateVariableTargets`, `null` = brak celu). Protokół:
    `targetSelectionVector`, `withAmongTarget`; waga losowania i pozycja
    wirtualnej listy liczone arytmetycznie (symbol Newtona + system
    kombinatoryczny) w DOKŁADNIE dawnej kolejności podzbiorów — rozkład
    bota losowego bez zmian. Heurystyka: miejsca po kolei (puste miejsce
    pierwsze — przy remisie mniej celów, jak dawny porządek k rosnąco),
    potem stun: kryterium per wybrany cel; etykieta śladu ma `,stun:`.
    Aggro: wspólne `strongestPerSlot` z `targetPrefixFits` (zaległość
    S4.2). Stół: wór z puli + warstwa stuna z wybranych celów
    (`multiTargetPlanOf`, `stunCandidatesFor`, `commandForSelection`);
    tryb celowany (ziarno) i tryb bez celów jednego rzutu są jednym wpisem
    panelu (dziura z S5a dla modali mieszanych). Strażnik
    `test/s5b-up-to-n-ziarno.test.js`: Wrap in Flames przy 30 stworach →
    1 oferta (było 4526), Aerith „Schody” przy 6 → 1 (było 97).
  - [x] Aktywacje (`abilities.js`): generyczne zdolności aktywowane z ręki
    — jeden cel to element puli (jak zdolności z pola bitwy), kilka pozycji
    to jedno ziarno `targetSeedFields`; `playerView` przenosi `targetChoice`.
    Boty i stół obsługują ziarno generycznie (każdy typ komendy).
  - [x] S6 (część celów): `legalTargetCombos` usunięty — nie miał już
    żadnego użytkownika w `src`; test generowania ofert modali sprawdza
    istnienie wyboru ziarnem (`targetChoiceSeed`), a ofertę — `execute`.
- S8 — okna darmowego rzutu: podziały, cele, warianty kosztu i walidacja
  przez listę ofert (`handFreeCastOfferMatches`) → walidacja jednego wariantu.
- S9 — koszty: `convokePaymentVariants` (≤64, czyli też ucinanie),
  `improvisePaymentVariants` (≤32), kombinacje poświęceń w kosztach
  aktywacji (`abilities.js`), „discard N” (`handCombinations`) → deskryptor
  wyboru + walidacja.
  - [x] S8/S9 discard: `handCombinations` usunięte; okna rzutu dają jedno
    ziarno z `discardChoice` ({ candidateIds, count },
    `src/protocol/discard-choice.js`); bramka Barala nie dopasowuje kart do
    listy ofert — waliduje wysłaną listę (`castSpell` /
    `validateDiscardCostChoice`). Boty: heurystyka — N kart o najwyższej
    `discardCostPreference`; aggro — najdroższe; random — częściowy
    Fisher-Yates. Stół: krok kart kosztu z deskryptora (router Epic +
    przechwycenie w `play()` dla pozostałych okien). Strażnik: 10 kart w
    ręce → 1 oferta (dawniej C(10,2) = 45), RED na starym kodzie.
  - [x] S9 convoke/improvise/ofiary per kolor: `convokePaymentVariants`
    (≤64) i `improvisePaymentVariants` (≤32) zastąpione ziarnami
    `convokePaymentSeed`/`improvisePaymentSeed` — przegląd zatrzymany na
    pierwszej legalnej płatności + deskryptor `paymentChoice`
    (`src/protocol/payment-choice.js`: pula źródeł, koszt całkowity, pipy,
    `max`). Kolory zbioru przypisuje jedno dopasowanie (Kuhn,
    `matchUnitsToPips`); silnik liczy resztę tą samą funkcją — przy okazji
    naprawiony błąd utajony: zachłanne „pierwszy pasujący pip” odrzucało
    legalne płatności przy hybrydach ({R/G}{R} opłacane R i G). Angel's /
    Sphinx's Herald: jedno ziarno `sacrificeChoice` w kształcie deskryptora
    celów (pozycja = kolor, jedno słowo → stwory różne; źródło ostatnie
    w puli), walidowane protokołem celów na komendzie-cieniu. Boty:
    heurystyka — bilans per źródło z wyceny (oszczędzona mana − kara za
    ciało; źródło many nic nie oszczędza), tyle źródeł, ile brakuje automatowi
    (min. 1), dalej tylko dodatnie; ofiary — najmniejsza
    `sacrificePermanentLoss` per pozycja. Aggro — najsłabsze ciała.
    Random — losowa liczność + Fisher-Yates / losowanie per pozycja. Każdy
    bot kończy JEDNYM sprawdzeniem (`castBeyondAutoMana` liczy teraz pipy
    pokryte przez convoke i wyklucza tapnięte źródła), inaczej ziarno.
    Stół: kreatory „zaznacz źródła” i „ofiara per kolor”;
    `isWizardCommandLegal` odtwarza wybór z pul ziarna. Strażnik
    `test/s9-convoke-improvise-ziarno.test.js` (RED na starym kodzie).
- [x] S10 — `chooseKillSet` w `combat.js` (maska po blokerach przy automatycznym
  przydziale obrażeń) → kryterium per bloker: wartość ciała malejąco
  („ginie cenniejszy”, zgłoszenie H), potem mniejsza potrzeba, potem
  kolejność deklaracji; bloker wchodzi, gdy lethal mieści się w mocy.

Korekta procesu (2026-12-04): po `0b3ac5a` uruchamiałem tylko `fast`, a
golden-master śladu bota (`test:all`) był od tego commitu czerwony — pierwsza
różnica to wyłącznie kształt śladu scry (lista opcji krótsza, decyzja i
wynik te same). Po B2/B3/S10 `test:all` złapał też: lookahead bez punktu
odniesienia „nie atakuj” (przywrócony jako akcja odniesienia, nie wariant)
i podłogę remisów walki (remisy między wariantami ataku/bloku są teraz
strukturalnie niemożliwe; grzechotka pilnuje, że audyt widzi decyzje walki).
Fixture golden-mastera zregenerowany świadomie po tej weryfikacji.
Od teraz przed każdym commitem zmiany zachowania bota: `fast` + `test:all`.
- [x] S6 — `legalSpellCasts`/`divisionChoices`/`targetCommandChoices` jako
  enumeratory: usunięte z `src/`. `legalSpellCasts` ma jedną ścieżkę (ziarno
  + `divisionChoice`; flaga `compactDivisions` zniknęła),
  `dividedDamageDivisions` / `divisionChoices` / `targetCommandChoices` nie
  istnieją. Testy, które porównują ziarno z dawną pełną listą, biorą oracle
  z `test/helpers/division-oracle.js`. Strażnik
  `test/bot-constructive-choice.test.js` skanuje całe `src/` (RED na starym
  kodzie). `targetCommandAt`/`divisionCommandAt` zostają: random-bot losuje
  jeden rank (dekodowanie jednego elementu, bez porównywania).

Kolejność commitów: B1 → S8 + S9 (discard) → S4/S5 → S9 (convoke,
improvise, poświęcenia) → S10 → B2–B4 → S6 → E6 (raport, LESSONS,
`test:all`, quick). Po każdym kroku: fast + build, commit, push. Zmiany siły
bota mierzę w quick i opisuję. Progów i wzorców nie zmieniam po to, żeby
ukryć dryf.
