# PLAN 2026-12-21 — Audyt PR #199 i pętla jakości (sesja `arena/edb5302e-mtg`)

> **Przejęcie (2026-12-22, sesja `arena/982afc6d-mtg`):** autor planu zawiesił
> się po E0 + napisaniu raportu E1 (upload-commit `7b901a6` na PR #200). Sesja
> przejmująca zweryfikowała raport (sekcja 0 w `docs/audits/AUDYT_PR199_2026-12-21.md`),
> adoptowała go jako E1 i kontynuuje E2–E5 zgodnie z tym planem; gałąź pracy to
> `arena/982afc6d-mtg`, PR #200 zamknięty jako przejęty. Odnośniki „PR #200 /
> `arena/edb5302e-mtg`" w tekście planu czyta się jako sesję pierwotną.

> **Drugie przejęcie (2026-12-22, sesja `arena/d7d8463a-mtg`):** sesja PR #201
> urwała się po F6. Jej commity (`045e557`…`8d6f9a7`: E0, E1, F1–F6) przejęte
> fast-forwardem z zachowaniem autorstwa; zostają F7a/b/c, F8, F9, F10, E3, E4
> i E5. Gałąź pracy: `arena/d7d8463a-mtg`.

## Zadanie i tryb

Pierwszy prompt sesji („Kontynuujemy projekt.”) nie wskazuje tematu →
**pętla domyślna ADR 0021** (pkt 1–4, w tej kolejności) w ramach **ADR 0020**:
A) PR na GitHubie PRZED zmianami kodu; B) audyt poprzedniego scalonego PR jako
pierwsza faza PR (plik w `docs/audits/` + wynik w opisie PR, bez pełnego B0 —
ADR 0018); C) jeden samodzielnie zielony krok = jeden commit i push; D) nigdy
force-push, nigdy samodzielny merge, nigdy dotykanie `main`. `ADR 0021` stoi
nad handoffami i starymi planami, ale **pod** ADR 0020 (`0021` § Nadrzędność).
ADR 0029: **bez nowych kart** poza listą właściciela w tym zleceniu (brak takiej
listy — w pętli jakości katalogu kart nie rozszerzamy).

## Rozpoznanie i bramki bazowe (własny pomiar na `a7ee909`, przed jakąkolwiek zmianą kodu)

- **Poprzedni scalony PR = #199** „Audyt PR #197 i pętla jakości (sesja 2026-12-19)”:
  `base_sha = 8bc0b33d15e5419f08f66c4591f3066281ba72e9` (`main` przed PR),
  `head_sha = 77b51947472013ab716c43a71685996006ed7113` (gałąź
  `arena/aacb5060-mtg`), scalony squashem w `main` jako
  `a7ee9098aa607f678256a52b6ff737032771fece` (`merged_at` 2026-12-21T16:36:27Z).
  Dowód tożsamości zakresu: `git diff 77b5194 a7ee909` jest pusty (jedno drzewo
  `c08aa536…`), rodzicem `a7ee909` jest `8bc0b33`. Zakres do audytu =
  `8bc0b33..a7ee909` (≡ `8bc0b33..77b5194`); inwentarz REST `pulls/199/files`
  = **70 plików** (L190: nie polegać wyłącznie na renderowanym diffie GitHuba).
- **Siedem bloków zmian PR #199** (27 commitów, `gh api pulls/199/commits`):
  1. Audyt PR #197 (`6d8ea75`) i jego naprawy W1 (`49dd02b` — projekcja
     `subtypes` w `playerView` przez `effectiveSubtypesOnBattlefield` i
     forwarding `state` w 5 czytelnikach `effectiveSubtypes` + strażnik
     `test/effective-subtypes-stan-czytelnicy.test.js`) oraz W2 (`82a8187` —
     usunięcie parametru `words` w `validateTargets`).
  2. E3 pętli jakości — GROZY tie-audytu `trigger_target` (`6b0776a`
     `untapTargetValue` z `8+2P` na `6+2P+T`; `dd93d12` `damageTargetValue`
     własnego celu `−90` → stratę ciała, `test/audyt-pr199-grozy-remisow.test.js`).
  3. Fala uwag właściciela: nota Hobble (`c382c00`), **uwaga D** auto-tap
     (`fc3db3a` — `planMinimalTapOrder` w fazie sumy `spendMana`,
     `src/engine/resources.js` `+101/−18` — największa zmiana silnika w PR),
     **uwaga E** `roleAnnouncement` bez `sacrificeTargetId` (`16beaf5`,
     `src/table/render.js`), **uwaga F** `auraIsHostile` i `requiresTarget`
     triggera ETB (`0d9c748`, `heuristic-bot.js`), **uwaga G** `flashAuraCastReady`
     + `flashAuraOffWindowPenalty` (`4aaa131`, `heuristic-bot.js`,
     `heuristic-params.js`).
  4. PMSSB-101: usunięcie rodziny golden-mastera (`d822ad3`, `b8bf988`,
     `4cb1f66`) — **decyzja właściciela: nigdy nie przywracać** testu,
     fixture JSON, narzędzia ani wpisu w manifeście `slow`. Przeszkadzające
     tylko pozostałe, sprzeczne odniesienia (np. ADR 0024 Procedura).
  5. PMSSB-102 (`c9c20a5`): przypisanie 11 kart do planów Super Robot Wars
     Multiverse (9 kart) i Duskmourn (2 karty) w `card-data.js` i
     `tools/collection-art-ids.csv` + rotacja worków na czas PR199.
  6. PMSSB-103 (`1f1fe7e` ADR 0033, `6c054d8` generator i piny, `77b5194` docs):
     koniec worków, `decks/` = **28 talii planowych**, próg ≥15 wspieranych
     kart nielandowych (`waitingPlans` = 8 planów czekających: Kamigawa 14,
     Arcavios 13, Thunder Junction 13, Bloomburrow 12, Duskmourn 11,
     Amonkhet 9, New Capenna 9, SRW 9 — łącznie **90** wspieranych kart
     nie-basic w 0 taliach, celowo poza `decks/`); fixture L48 w
     `test/fixtures/decks/` + `mirrorEval` z `deckFiles`.
- **Zmierzone bramki bazowe** (logi w ignorowanym `.arena/`):
  - `npm test` (fast): **11123 pass / 0 fail / 0 skipped / 0 cancelled**
    (`duration_ms` ≈ 238,3 s; `.arena/test-baseline.log`). Opis PR #199 podawał
    w „Kontroli końcowej” 11127 — do sprostowania w audycie (liczba z `all`
    w PR199 zgadza się co do jednego).
  - `node tools/run-tests.mjs all` (brama CI): **11403 pass / 0 fail /
    0 skipped** (`duration_ms` ≈ 741,2 s ≈ 12 min 21 s; `.arena/all-baseline.log`;
    280 testów z tieru `slow` + fast).
  - `npm run build`: **83 moduły / 6299,1 kB**, RC=0. Na GitHubie commit
    `a7ee909` ma check `test` = success.
  - Budżet lektury startowej (`test/dokumentacja-budzet-lektury.test.js`,
    limit 100 000 przy dzieleniu bajtów przez 2,8): obecnie **~99 370** →
    zapas **~630 tokenów (~1,7 kB)**. Limitu NIE podnosimy; zmiany w
    `docs/decisions/*` projektujemy tak, by sumaryczny rozmiar bajtowy tych
    plików **nie urósł** (np. kompaktowe notki wymieniane ze zdaniami o workach).
    Główne `README.md` i `decks/README.md` NIE są w budżecie lektury.

## Etapy (commit i push po każdym samodzielnie zielonym kroku)

- [x] **E0 — plan własnym commitem przed kodem + PR na GitHubie** (ADR 0020 A,
  TWP-03 dla roadmapy): ten plik, gałąź `arena/edb5302e-mtg`, PR `base: main`,
  `head: arena/edb5302e-mtg`. Kryterium: URL otwartego PR w logu sesji.
- [x] **E1 — pełny audyt PR #199** (ADR 0020 B, L190, L192 — „pre-existing”
  tylko z pomiarem/udowodnieniem stanu bazy `8bc0b33`):
  - inwentarz **70/70** plików z REST z werdyktem per plik (`OK` /
    `OK z zastrzeżeniem` / znalezisko `F…`) i przeglądem diffów `8bc0b33..a7ee909`
    wszystkich zmienionych plików kodu, danych, testów, narzędzi i dokumentów;
  - sprawdzenie wszystkich 7 bloków PR199 (patrz wyżej), w tym logiki
    `planMinimalTapOrder` w `resources.js` (opłacalność, kolejność preferencji,
    atomowość przy porażce zapłaty — `spendMana` nie zostawia częściowo
    tapniętych źródeł ani rozliczenia bez płatności, spójność z `PlayerView`),
    `roleAnnouncement` (co zostaje w kluczu grupy, czy nie skleja różnych
    kosztów/ogłoszeń), `auraIsHostile` (czy `requiresTarget` nie myli triggerów
    celujących w hosta z celem zdolności), okien `flashAuraCastReady`, W1/W2,
    E3 GROZY, PMSSB-102 (11 kart vs lista właściciela 1:1 i CSV),
    PMSSB-103 (generator, progi 15/30, `waitingPlans` = suma 90, singleton
    nie-basic poza `waitingPlans`, strażnik 28 talii, kompletność usunięcia
    golden-mastera i worków w kodzie/narzędziach — z wyjątkami archiwalnymi
    opisanymi w ADR 0033);
  - testy PR199: uruchomienie docelowych plików i próby mutacyjne na **kopiach**
    w `.arena/` (L13 — nigdy `git checkout --`); rozliczenie rozjazdu liczby
    `11127` vs `11123` i pozostałości „golden master bez dryfu” w opisie PR;
  - wynik: `docs/audits/AUDYT_PR199_2026-12-21.md` (pełny raport z cytatami
    i tabelą 70/70, stan `red`/`green` przed i po potwierdzeniu ustaleń, lista
    wszystkich znalezisk z podziałem: wprowadzone/niedokończone przez PR199 vs
    pre-existing znalezione przy audycie) + wstępna aktualizacja opisu PR.
  Kryterium: raport w repo, wszystkie znaleziska mają dowód (sonda/pomiar),
  zielone testy odniesienia.
- [x] **E2 — naprawy potwierdzonych ustaleń audytu** — każda w osobnym
  commicie (najpierw pin RED na starym kodzie → naprawa u root cause → GREEN
  + próba mutacyjna pinu → `npm test` i `npm run build` na nieruchomym drzewie,
  na spokojnym CPU, logi w `.arena/` → commit i push). Bez nazw kart w logice
  silnika i bota (ADR 0002 — mechanika z deskryptorów). Kandydaci z rozpoznania
  (numery tymczasowe robocze — ostateczne numery i status przypisze raport E1):
  - **F1 (PR199) — ADR 0033 na liście Archiwum**: `docs/decisions/README.md`
    ma `[0033]` w tabeli 4-kolumnowej `## Archiwum` wierszem 3-kolumnowym
    (`Zaakceptowana` w komórce „Zastąpiona przez” — przypisane złymi etykietami),
    podczas gdy sam ADR ma `**Status:** Zaakceptowana` i żyjącą regułę; tabela
    `## Decyzje` kończy się na 0032. Przenieść wiersz (3 komórki, poprawna
    kolumna statusu) do `## Decyzje`; wzmocnić `test/docs-decisions.test.js`
    (liczba komórek = liczbie kolumn sekcji `## Decyzje`/`## Archiwum`, status
    wiersza zgodny z `**Status:**` docelowego pliku ADR, brak duplikatów ADR
    w obu tabelach) — z testem RED na starym README.
  - **F2 (PR199) — nieaktualne i błędnie opisane fixture'y L48 PMSSB-66**:
    `pmssb66-mirror-3035.txt` to skład z `6c054d8^` (30 kart PO PMSSB-102 z
    PR199: +Violent Urge, +Slithering Cryptid, 2 Islands zamiast 1), a nie
    `worek-mroczny` z `main` sprzed PR199 (`8bc0b33`: 27 kart, 18 nie-basic),
    a komentarz testu (`test/audyt-pmssb66-brak-kolorowej-many.test.js:64–67`)
    mówi „kopia ostatniego worka; seed 3035 odtwarza dokładnie tamtą partię”
    (L48!). W E1 ustalić z historii GitHub API (`commits` dla
    `decks/worek-mroczny.txt` i raportu `PMSSB66_BATCH68_2026-10-17.md`) skład
    worka z momentu oryginalnego błędu L48 i wykonać pomiar (sonda ścieżki L48
    z wyspą z nadanym `{R}{G}{W}` — pin syntetyczny Test 1 już ją izoluje; dla
    Test 2 uczciwy opis czym jest scena odtwarzana na dzisiejszym bocie — nie
    twierdzić bez pomiaru, że seed odtwarza dokładnie stan sprzed 2 miesięcy,
    jeżeli polityka bota się zmieniła!). Wyrównać fixture'y z ich deklaracją
    (dla `3035` — stan zadeklarowany i udokumentowany co do SHA/komit, dla
    `legend` — jawnie oznaczyć snapshot `6c054d8^` z komentarzem o kartach
    Anticipate/Mister Gutsy/Sentry Bot przeniesionych w PR199 do `worek-dziki`,
    a nie „zgubionych”), bez zmiany plików w `decks/`.
  - **F3 (PR199) — sprzeczności dokumentacji i martwe ślady worków**:
    `decks/README.md` (stwierdzenie o ~linii 37, że `repo-decks.test.js`
    gwarantuje każdą wspieraną kartę dokładnie w 1 talii — sprzeczne z ADR 0033
    w liniach 47–49 tego pliku i z testem, który ma wyjątek `waitingPlans`;
    ewentualne linki/statusy worków i teraźniejszego czasu o taliach już
    skasowanych opisać jawnie jako dawny pomiar — bez zmiany wzorca `talie (`
    używanego przez piny `M203`), `README.md` (linki/zasady talii per plan —
    ADR 0023 nadal obowiązuje dla talii per plan i progu, ale mechanika worków
    jest w ADR 0033; dopisać wzmiankę ADR 0033 tam, gdzie przewodnik odsyłał do
    worków — nie wymyślać nowych linków psujących piny M203/A47 — sprawdzić
    `test/audyt-pr177-a47-readme-decks.test.js` i `M203` przed edycją),
    `tools/generate-plan-decks.mjs` (nagłówek i komentarze o 4 workach,
    „KAŻDA karta w 1 talii” i „awansie z worka” + martwy kod `file.startsWith('worek')`
    — czyszczenie tylko w komentarzach i martwej gałęzi, z obowiązkowym pomiarem:
    odpalić `node tools/generate-plan-decks.mjs` i `git diff --exit-code decks/`
    musi być **puste**), `tools/benchmark.mjs` (komentarz JSDoc `ADR 0023 §5`
    → `ADR 0033` bez zmiany `benchmarkDecks`/`BENCH_DECKS`), tytuł i komentarz
    w `test/repo-decks.test.js` (`M178` mówi „każda wspierana karta w DOKŁADNIE
    jednej talii” i „awans z worka” — poprawić opis do reguły „w 0 lub 1 talii,
    a dla planu ≥progu w 1 talii / `waitingPlans` poza taliami” — po `grep`
    czy tytuł nie jest pinowany), oraz krótkie notki aktualizujące blockquote
    w ADR `0023` i `0024` (`docs/decisions/`) o wycofaniu worków (ADR 0033) i
    o usunięciu `tools/bot-scoring-snapshot.mjs` (PMSSB-101, decyzja właściciela)
    z procedury w ADR 0024 — bez przepisywania historycznego sensu decyzji,
    tak by suma bajtów `docs/decisions/*.md` **nie przekroczyła** stanu sprzed
    zmiany (budżet lektury `≤ 100 000`, docelowo nie rosnący!).
  - **F4 (pre-existing na `8bc0b33`, odsłonięte przy audycie edycji README —
    tak oznaczyć w raporcie, L192)**: w `README.md` tabele `| Plik | Nazwa | … |`
    (sekcja `## Talie`, co najmniej 2 podtabele — zweryfikować wszystkie) mają
    wiersz nagłówka bez wiersza separatora `|---|---|---|---|---|---|` → GFM
    renderuje `<p>` zamiast `<table>` (zweryfikowane przez `gh api -X POST markdown`).
    Dodać separatory i tani pin testowy (nowe małe pliki testowe nie wymagają
    wpisu do `tools/test-manifest.json` — `run-tests.mjs all` uruchamia wszystkie
    `test/*.test.js`; sprawdzić przed poleganiem, ewentualnie dopisać do istniejącego
    testu README bez pinowanego tytułu). Główne `README.md` nie je budżetu.
  - **F5 (PR199, uwaga G — niedokończona akceptacja (d))**: `heuristic-bot.js`
    przy `cast_permanent` aury pump z flash poza `flashAuraCastReady` liczy
    `flashAuraScore - P.flashAuraOffWindowPenalty`, co dla dużego hosta
    przekracza 0 (pomiar `.arena/probe-flash-threshold.mjs` na stanie z testu G:
    własny `main1`, pool 0, 6 Forestów: 2/2 = −37,8; 12/12 = −10,8; 15/15 = −2,7;
    **16/16 = 0 i bot WYBIERA `cast_permanent` Feral Invocation** zamiast pass;
    20/20 = +10,8; 30/30 = +37,8). Przeszło piny PR199 tylko dlatego, że G4 miało
    hosta 2/2! Oczekiwane przez właściciela (d): „rzucanie jej za wcześnie, np.
    w głównej fazie 1 swojej tury, jest po prostu za wcześnie … Dokładnie tak jak
    kreatury z Flash”. Naprawa klasy w gałęzi pump-aury z flash (NIE ruszając
    ścieżek `isPureProtection`, `chooseColor` Benevolent Blessing,
    `offWindowFlashProtectionPenalty` dla aury ochronnej — sprawdzić przed
    zmianą gdzie dokładnie stoi `offWindowFlashProtectionPenalty` i czy w
    `flashAuraScore` wchodzi gdy `isProtectionTrick` false — upewnić się):
    poza gotowym oknem `flashAuraCastReady`, gdy brak ścieżki ochronnej, wycena
    schodzi gwarantowanie poniżej passa (analogiczny wzór do bariery okna
    kreatur z flash w okolicy `15320` — przeczytać ją przed edycją i zachować
    jedną konwencję `P.flashAuraOffWindowPenalty`, bez nowego pokrętła, jeśli
    istniejące wystarczy). Zachować wyjątek planu §4 z `landsOnly`? Sprawdzić
    czym jest `flashAuraCastReady` (przeczytać całą funkcję w E2 — jeśli `landsOnly`
    jest w środku `flashAuraCastReady`, zostaje jako element definicji gotowości
    z planu §4; nie dublować wyjątku). Piny: hold przy 16/16 i 30/30 na `main1`
    swojej tury (lądy nietknięte) oraz na `main2`/`declare_attackers` tury
    przeciwnika (poza oknem fallback `end`/`cleanup` i poza oknem walki) +
    kontrola G1–G8 i klasa Silken Strength (silken ma +1/+2 — 30/30 też test),
    mutacja RED (przywrócenie starej kary liniowej = RED nowych pinów).
  - **F6 (pre-existing silnika od Batch 78/E4 — L192; PR199 napisał tylko
    nieskuteczny strażnik call-site'ów W1 i czyta `subtypes` w widoku na
    polu bitwy — atrybucję rozstrzygnąć w E1 odczytem diffu i stanu `8bc0b33`!)**:
    gałąź `subtypesSet` w `effectiveSubtypes` (`permanents.js` ~1245–1251) i
    `staticBasePT` (`permanents.js` ~1009–1016) sprawdzają warunek
    `activePlayerIsController`, ale **nie sprawdzają strefy obiektu** → w turze
    kontrolera Circle of the Moon Druid jest `['Bear']` 4/2 także w ręce,
    cmentarzu, bibliotece, wygnaniu (zmierzone sondą Node na obiektach
    przenoszonych między strefami — powtórzyć na czystym stanie przed fixem).
    Konsekwencja regułowa na prawdziwej ścieżce silnika: na własnym kroku
    końcowym (`end` tury kontrolera — nadal „During your turn”), po zastosowaniu
    efektu nadającego flash czarom podtypu (`applyEffect` z deskryptorem
    `type: 'subtype_spells_gain_flash_and_etb_fight_this_turn'`, `subtype: 'Bear'`
    — ten sam mechanizm `state.subtypeFlashThisTurn` co Cherished Hatchling dla
    Dinosaurów, ADR 0002) silnik traktuje kartę w **ręce** jako Bear:
    `playerView().legalCommands` oferuje `cast_permanent` dla Moon Druida poza
    main phase, a `castPermanent` przyjmuje rzut (zmierzone przed sesją:
    oferta była, `castPermanent` powodowało rzucenie na stos; bez grantu flash
    oferta była pusta). PR199 wpłynął pośrednio też przez nowe czytelstwa
    `state` w innych miejscach (sprawdzić 5 miejsc PR199 — jeśli filtrują
    `zone === 'battlefield'` lub wołają w `playerView` w gałęzi battlefield,
    opisać że one są bezpieczne).
    - **ADR 0030 (zmiana regułowa w `permanents.js`)**: źródła pobrane z sieci
      2026-12-21 przez `gh api` (nie z pamięci; `api.scryfall.com` zablokowane
      przez sieć sandboxa — zmierzony błąd TLS `curl (35)`, udokumentowany):
      1) CR effective as of **June 19, 2026**, plik pełny w GitHub
         `WilliamFischer02/MagicTrainer` (commit pliku
         `ff4b866943a3653eb513175e36406794ddb78d41`, 2026-09-24,
         `knowledge/mtg-rules/CR_2026-06-19_comprehensive-rules_FULL.txt`);
      2) drugi niezależny mirror na GitHubie, CR effective as of **November 14,
         2025** (`cinhawk-bit/magic-agent`, commit
         `1d3a886fad4561d7eef99926b35e1a63c107789b`, `rules-index/1. Game
         Concepts.txt` i `6. Spells, Abilities, and Effects.txt` i
         `Introduction.txt`).
      Cytaty dosłowne (zweryfikowane w obu źródłach dla `604.2`, `604.3`/`604.3a`,
      `611.3`, `611.3a`, `611.3b` oraz w pełnym CR i `1. Game Concepts.txt`
      dla `113.6` i `113.6a`–`p`, z których żadne wyjątki `113.6a`–`p` nie
      przenosi warunkowego `subtypesSet` poza pole bitwy):
      - CR 604.2: „Static abilities create continuous effects, some of which
        are prevention effects or replacement effects. These effects are active
        as long as the permanent with the ability remains on the battlefield and
        has the ability, or as long as the object with the ability remains in the
        appropriate zone, as described in rule 113.6.”
      - CR 113.6 (intro): „Abilities of an instant or sorcery spell usually
        function only while that object is on the stack. Abilities of all other
        objects usually function only while that object is on the battlefield.
        The exceptions are as follows:”
      - CR 611.3b (bez prefiksu `CR` w `.js` jeśli numeru nie ma w tabeli
        `cr-numery` — zaznaczyć w tekście jako reguła 611.3b): „The effect
        applies at all times that the permanent generating it is on the
        battlefield or the object generating it is in the appropriate zone.”
      - Dlaczego nie CDA z 113.6a (CR 604.3 — w tabeli `cr-numery`): kryterium
        (5) z reguły 604.3a wymaga, by statyczna zdolność charakterystyki „does
        not set the values of such characteristics only if certain conditions
        are met” — „During your turn” to warunek → nie jest CDA.
      - Rulingi Gatherera dla Circle of the Moon Druid: nie istnieją
        (`rulings: []` w `docs/cards/scryfall-circle-of-the-moon-druid.json`,
        `source` z `api.scryfall.com`, `rulingsPobrano: 2026-12-18`; dodatkowo
        sprawdzone repozytoria kart na GitHubie nie mają dla niej rulingów).
      - W `.js`/`.mjs` używać w zapisie `CR <numer>` wyłącznie numerów obecnych
        w `test/helpers/cr-numery-tabela.js` (dziś zweryfikowane w niej:
        `113.6`, `202.3`, `601.2f`, `604.2`, `604.3`, `611.3a`) albo dopisać nowy
        numer po potwierdzeniu w pobranym CR (`604.3a`, `611.3b` istnieją w obu
        pobranych CR — przy ręcznym dopisaniu do listy `NUMERY` zachować sortowanie
        albo sprawdzić, czy test wymaga sortu; prościej zacytować `CR 604.3` i
        `CR 611.3a` oraz wspomnieć `611.3b`/`604.3a` bez prefiksu `CR`). Tabeli
        NIE regenerować hurtem `--zapisz` pod inną edycję CR.
    - Fix w `permanents.js` (czysta strefa: pozostałe `effectivePower/Toughness`
      zostawiają `typeGrant` i CDA bez ruszania, zmieniamy TYLKO warunkowe
      `subtypesSet` i `staticBasePT`): pomijają `subtypesSet`/`basePT`, gdy
      `object?.zone != null && object.zone !== 'battlefield'` (zachowując
      stringi regexów pinowanych w `test/real-cards-batch78-e4.test.js:121–123`:
      `ability.basePT[stat] != null`, `Array.isArray(ability.subtypesSet)`,
      `ability.subtypesSet.length === 0) continue;` — sprawdzić grep testów
      wołających z obiektami bez `zone`). Czy `grantedFlashGrant` (`hasCreatureType`
      → `effectiveSubtypesOnBattlefield` → `effectiveSubtypes`) skorzysta
      automatycznie z fixu `effectiveSubtypes`? TAK — zweryfikować testem
      integracyjnym na ręce! Nie zmieniać `matchesSubtypeQualifier` ani
      1-arg `hasCreatureType` dla grzebania w bibliotece/cmentarzu (tam czytają
      druk zgodnie z 113.6/604.3 — sprawdzić wyjątki).
    - Piny (`test/...` nowy plik z cytatem CR w komentarzu): (a) w turze
      kontrolera Moon Druid w `hand`, `graveyard`, `library`, `exile` i na
      `stack` (po prawdziwym rzucie przez `castPermanent` z main1 na 3 lądy)
      ma `power 2, toughness 4` i podtypy druku `Human, Elf, Druid` (i `hasCreatureType`
      `Bear` = false); na `battlefield` w swojej turze 4/2 `Bear`, w turze
      przeciwnika 2/4 `Human, Elf, Druid` (anti-overfix na środowisku testu G z
      Batch78/E4); (b) scena L48 na ręce przy `end` kontrolera z efektem flash
      dla Bearów: brak oferty `cast_permanent` i `castPermanent` rzuca wyjątek
      timing — a obok dla kontroli na prawdziwym Bearze z katalogu
      (`ordinary-bear` — `subtypes` zawiera `Bear` bez `subtypesSet`!) oferta
      jest i rzut przechodzi (dowód, że mechanizm `subtypeFlashThisTurn` żyje
      i uległo naprawie tylko czytanie warunku `subtypesSet` z ręki)! Mutacje
      (usunięcie strażnika strefy z każdej z 2 funkcji osobno) = RED.
  - **F7 (pre-existing, otwarty punkt #1 handoffów z 18.12 i 19.12 —
    `HANDOFF_2026-12-19-audyt-pr197.md:184` „PMSSB-60 floored-valuation” i
    `HANDOFF_2026-12-18-batch78-kart.md:102–104`; silnik NIE jest popsuty —
    wycena bota jest niespójna z silnikiem, więc ADR 0030 nie jest tu wymagane
    (zmiana tylko w bocie), ale podstawę potwierdzamy cytatem CR 202.3 i rulingów
    WotC z repo dla przekonania się co do matematyki)**:
    - Fakt z pomiaru na `a7ee909` (sonda na `castPermanent` i
      `effectiveSpellManaCost`):
      Brine Giant `{6}{U}` → `card.manaCost` = 7 (mana value = MV, CR 202.3:
      „total amount of mana in its mana cost, regardless of color”; regex/piny
      `def.manaCost === snap.cmc` w `real-cards-batch78-e4`), część generic = 6
      (`MANA_COSTS` = `{6}{U}`). Silnik (`effectiveSpellManaCost` i realne
      `castPermanent` z Islands) bierze:
      `ench` 0,1,5,6,7 → całkowity koszt **7,6,2,1,1** i tapuje **7,6,2,1,1**
      lądów (7. enchantment już nie redukuje, bo 6 generic jest na 0 — ruling
      WotC 2020-01-24 z `docs/cards/scryfall-brine-giant.json`: „The cost
      reduction ability reduces only the generic mana in Brine Giant's cost.
      The colored mana must still be paid.” i „The mana value of the spell
      remains unchanged…”). Moon Druid `{2}{G}`: 2 Forests → błąd
      `Niewystarczająca mana`, 3 Forests → OK i 3 tapnięte (MV 3, generic 2).
      Silnik działa prawidłowo!
    - Błąd bota w `heuristic-bot.js:14942–14945` (`cast_permanent`):
      `Math.max(0, (card?.manaCost ?? 0) - costReduction) + coloredPipsOf(...).length`
      = `max(0, MV − R) + pips`. Podwójnie liczy pips kolorowy (bo `MV` już zawiera
      pipy!) i dla redukcji generic pozwala jej zjeść część kolorową w liczniku
      „zostaje generic”, przez co dla Brine Giant z `ench=0/3/6/7` liczy koszt
      `8/5/2/1` (zamiast `7/4/1/1`) i daje fałszywą zniżkę `+0,9` score za
      **7. enchantment** (zmierzony score na 8 Islands: `70,2072 / 72,9072 /
      75,6072 / 76,5072` — przy silnikowym koszcie `7 / 4 / 1 / 1`, czyli między
      `ench=6` a `ench=7` płasko 1 Island i zero zniżki!). Dla Huskburster Swarm
      (`{7}{B}`, MV 8, generic 7) to dokładnie zjawisko z handoffu „przy flooredzie
      liczy 2 zamiast 1” (w `test/real-cards-batch78-e5.test.js` test `697` ma
      `NOTATKA PMSSB (1)` opisującą ten wynik jako zaobserwowany efekt i
      przelicza oczekiwaną różnicę `szesc` (9 kart) vs `trzy` (3 karty) jako
      5 kroków zniżki zamiast 4 — 9 kart jest na płaskiej podłodze `{B}`).
      Docelowy wzór członu kosztu w `cast_permanent` (lustro tego, co pobiera
      `reduceGenericCost` w `mana-cost.js` — przeczytać ją i `reduceAlternativeCost`
      w E2 przed zapisaniem finalnego wzoru): `MV − min(costReduction, genericZCardu)`
      (gdzie `genericZCardu` to część generic kosztu = `max(0, MV − pips.length)`
      albo `parseManaCost` z `mana-cost.js` — wybrać to, co zgodne z konwencją
      `cost.manaCost` nadpisywanego w `audyt-bot-cena-stwora.test.js`! Test
      `audyt-bot-cena-stwora.test.js` nadpisuje obiektowi `manaCost` na `2` i `6`
      przy `highland-game` `{1}{G}` i wymaga różnicy w score dokładnie `3.6`
      (`4 × creatureManaCostWeight=0.9`): wzór `Math.max(0, (card?.manaCost ?? 0)
      - Math.min(costReduction, genericCap))` z `genericCap` liczonym z
      `MANA_COSTS` daje dla `R=0` `card.manaCost` (`2` i `6`) — zachowuje ten
      test bez zmian i usuwa `+pips` w stosunku do starego wzoru, wyrównując
      bazowy człon stworów z MV zgodnym z silnikiem! Przy `R>0` dla Huskburster
      `max(0, MV − min(R, genericPrintedMV−pips...))` — czyli `genericCap` z
      `MANA_COSTS` (`7` dla `{7}{B}`, `6` dla `{6}{U}`; uwaga na karty X/AF — tu
      używamy dla gałęzi redukcji kosztu, sprawdzić czy `reduceGenericCost`
      robi dokładnie `max(0, totalCost − reduction)` z `reduceGenericCost`
      liczonym do generic `delveGenericMana` — wziąć formułę z `mana-cost.js`
      1:1, by bot i silnik miały jeden wzór). Sprawdzić po zmianie `npm test` i
      tier `slow` (`bot-benchmark.test.js` — NIE wolno obniżać progów benchmarku
      dla wyniku!). Jeśli istniejące piny bota zakładały `MV+pips` przy `R=0`
      i zaczną słabnąć, rozliczyć w raporcie każdą zmianę oczekiwania.
    - Dodatkowo w F7 zbadać `cardCostReductionForView` (`heuristic-bot.js`
      ~1844–1895): obsługuje tylko część warunków `costReduction` z `mana-cost.js`
      (`conditionalCostReduction` — w E2 przeczytać od ~180 do ~280 całość i
      porównać klucze z deskryptorami 8 kart z `costReduction`: stoic-rebuttal
      `controlsArtifactsAtLeast:3`, gnoll-war-band `perOpponentDealtDamageThisTurn`,
      chill-of-the-grave `controlsSubtype:'Zombie'`, academy-journeymage
      `controlsSubtype:'Wizard'`, steelfin-whale `affinityToArtifacts`, brine-giant
      `affinityToEnchantments`, sentry-bot `perCreatureAttackingYou`, huskburster-swarm
      `affinityToOwnedCreaturesInExileAndGraveyard`). Jeśli bot pomija warunek
      dla danej karty (np. `controlsSubtype` lub `affinityToArtifacts` albo
      `controlsArtifactsAtLeast`) → lustrzane rozszerzenie `cardCostReductionForView`
      o deskryptory już obsługiwane przez `mana-cost.js` (bez nowych pól, ADR 0002),
      osobnym małym commitem po pinach RED dla pominiętych warunków na widoku
      `PlayerView` (nie zmieniać `conditionalCostReduction` silnika bez ADR 0030!).
      Podobnie z `14648` (plot: `mvTotal` z `plot.cost` — w sondzie wstępnej
      `plotCard` dla Tumbleweed Rising `{2}{G}` plotowało się za **3 lądy**
      (3 tapnięte; 1 Forest + 1 Plains = 2 lądy dało `Niewystarczająca mana`),
      a w `plot` obiektu na `state.objects` pod nowym id w exile jest
      `{ cost, colors }` — zmierzyć dokładnie `cost` i `colors` w E2 zanim ruszy
      `14648`!). Punkty inne niż F7 główny nie mogą zawisnąć: jeśli sonda pokaże
      rzeczywisty rozjazd bota z silnikiem — pin + osobny commit w E2; jeśli
      sonda pokaże, że bot już jest OK — udokumentować bez zmiany.
  - Kryterium E2: każde potwierdzone znalezisko ma RED (na kodzie sprzed jego
    fixa) → GREEN + mutację pinu + osobny commit z zielonym `npm test` i
    `npm run build` (+ `node tools/cr-numery.mjs` i budżet lektury tam, gdzie
    dotyczy) i push.

- [x] **E3 — Krok 3 ADR 0021: najnowszy NAPRAWDĘ niedokończony plan na `main`**
  - Ustalenie z plików (pomierzone, nie z samego licznika `- [ ]`):
    `PLAN_2026-12-19-audyt-pr197-i-petla-jakosci.md` ma 5 `- [ ]` (`E0–E4`),
    ale jego własne `## Podsumowanie wykonania` rozlicza wszystkie pięć na
    commitach `8452bd8`…`0f9e57cf` — to **wykonany** plan z nieodklikanymi
    polami (zrobimy higieniczną korektę `- [x]` z dowodem, w osobnym commicie
    dokumentów; testy tego pliku nie pinują — sprawdzone grepem).
    `PLAN_2026-12-02b-audyt-pr193.md` ma 2 otwarte pozycje (E2: „brak
    potwierdzonej regresji do naprawy”, E3: „pętla jakości do wyraźnego zlecenia”)
    — E3 tej sesji zostało już wykonane 4 grudnia (`PLAN_2026-12-04-powtorka-audytu-pr193.md`,
    8/8 `[x]`, który wprost zganił odkładanie Żywego Testera na zlecenie wbrew
    ADR 0021 pkt 4); w E3 odnotujemy ten fakt w stanie tego planu bez odpalania
    pustych hipotetycznych regresji. Z kolei **`docs/plans/PLAN_2026-12-02-audyt-pr192.md`
    to najnowszy plan na `main` z REALNIE niezamkniętymi kryteriami**, podtrzymywanymi
    w swoim ogonie (`NIE oznaczać całego Q3/Q1/Q4 jako zamknięte: lokalne listy
    heurystyki i szerszy osąd nadal otwarte` — uwaga: część „lokalne listy
    heurystyki” została potem zrobiona w `PLAN_2026-12-04b-konstrukcyjny-wybor-bota.md`
    B1–B4/K1–K3, 12/12 `[x]`) i w handoffach aż do 18.12 (`Otwarte: Q1/Q4 Batch 76`).
  - Zakres podjęcia w miejscu urwania (bez ruszania decyzji zastrzeżonych dla
    właściciela i bez przywracania odrzuconych przez właściciela zakazów!):
    - Przeczytać sprostowania właściciela z planu (`R` i dalsze): zakaz
      blanket-banu pumpa w walce / `combatTrickCastVeto` (`R1` wykonane —
      weta NIE przywracać!), face-pump nieblokowanego atakującego i ratunek
      pumpem są poprawne, macierz kontrastów i triage remisów NIE są wymagane
      (`docs/PMSSB.md` wiersz Batch 76 — korekta właściciela).
    - Co z `K3` / `Q1` / `Q4` z tego planu pozostaje realnie do zrobienia teraz:
      **świeże built-HTML replays i manualne przeczytanie decyzji (nie tylko
      liczniki detektorów) dla 10 kart Batch 76** (`Tormenting Voice`, `Seven
      Dwarves`, `Keldon Halberdier`, `Jeskai Banner`, `Gravpack Monoist`,
      `Riverguard's Reflexes`, `Flames of the Firebrand`, `Fugitive Wizard`,
      `Pinecone Strike`, `Taigam's Scheming`) na dzisiejszym `main` — 7 z nich
      jest już w taliach `decks/` (`tarkir-wur` ma 3: Tormenting Voice,
      Jeskai Banner, Taigam's Scheming; `dominaria-wrg` Keldon Halberdier;
      `the-edge` Gravpack Monoist; `kaladesh` Flames of the Firebrand;
      `srodziemie` Pinecone Strike), a 3 z planów `waitingPlans` (Bloomburrow
      `Riverguard's Reflexes`, Thunder Junction `Seven Dwarves` i `Fugitive
      Wizard`) odtworzymy w Żywym Testerze przez tymczasowy fixture z
      `tools/table-tester/fixtures/` według udokumentowanej tam procedury
      (`cp` do `decks/` → `npm run build` → `run-game.mjs` → `rm` tymczasowych
      plików z `decks/` → ponowny czysty `npm run build` na 28 taliach PRZED
      jakimkolwiek uruchomieniem `npm test`!). Nigdy nie commitować plików
      z `decks/`. Także odtworzenie **oryginalnej partii seed 194** na dzisiejszym
      kodzie dla `Q1`/`R4`: zachowane pliki z `8bc0b33` (`worek-basni` ma
      Riverguard's Reflexes, Cautious Survivor, Thistledown Players,
      Blade-Blizzard Kitsune; `worek-dziki` ma Cautious… — dokładne listy
      pobrane już do `.arena/worek-basni-8bc0b33.txt` i
      `.arena/worek-dziki-8bc0b33.txt` z `git show 8bc0b33:decks/…`) tymczasowo
      do `decks/` na czas buildu i polecenia z `HANDOFF_2026-12-02` (`node
      tools/table-tester/run-game.mjs --human worek-dziki --bot worek-basni
      --seed 194 --steps 500 --tick-rate 0.25 --profile explorer --policy-seed 193
      --out .arena/…` — transkrypt do `.arena/`, po nim `rm` obu tymczasowych
      plików i czysty rebuild `dist/`). Jeśli `run-game.mjs` używa slugu bez
      `.txt` z `select` z artefaktu — przywrócić dla czasu buildu te same nazwy
      plików (`worek-dziki.txt`, `worek-basni.txt`) wyłącznie lokalnie.
    - Dla **R4** (`osąd ekonomii konkretnej decyzji Reflexes oddzielić od
      legalnych kategorii zagrań; żaden nowy blanket-ban ani twierdzenie o
      pro-playerze`): z transkryptu(ów) i/lub sondy na prawdziwym `PlayerView`
      wskazać konkretną decyzję rzutu `Riverguard's Reflexes` (timing okna,
      stos trigerów/cel, korzyść krańcowa vs koszt zachowania karty na późniejsze
      okno — policzone z widoku stanu), zapisać werdykt ekonomiczny (poprawna
      korzyść / brak poprawy ekonomii / uzasadnione zagranie kontekstowe) bez
      twierdzenia o globalnej optymalności bota. Jeśli konkretna scena wykazuje
      **powtarzalny błąd wyceny krańcowej** (nie chwilę przypadkową):
      diagnoza klasy, RED → minimalna naprawa w modelu bez blanket-banów →
      anti-overfix (pozytywne kontrole: face-pump po blokach, ratunek ze stosu,
      ewazja/untap przed deklaracją) → `npm test` + quick benchmark porównawczy
      (`tools/benchmark.mjs` — jeśli test `slow` ma progi benchmarku, pilnować
      by nie pogorszyć ich poniżej progu!). Jeśli decyzje na aktualnym kodzie
      już są poprawne (jak Q1b w grudniu pokazało dla sceny seed 194) —
      udokumentować osąd i zamknąć kryterium dowodem.
    - **`A5` (latentne z `AUDYT_PR193_POWTORKA_2026-12-04.md` — w sekcji
      „Otwarte” z jawnym warunkiem testu kreatora UI)**:
      `independentModalTargets` w `src/engine/spells.js:4021–4085` przyjmuje
      `preserveTargetSlots === true` bez `oneOrBothSlot` (`roleIndices =
      spec.map((_, i) => i)`), natomiast czytelnik `multi-target.js`
      (`:1540` i `:1687`) czyta `spell.modes[...].oneOrBothSlot` (nie czytał
      `preserveTargetSlots` wg `grep` rozpoznawczego — w E3 przeczytać całe
      funkcje wokół `1535–1705` i test kreatora UI w `src/table/`). Zgodnie z
      otwartym kryterium („test kreatora UI dla tego kształtu”) napisać test
      kreatora UI dla kształtu `preserveTargetSlots: true` bez `oneOrBothSlot`
      (bez zmiany walidacji silnika — jeśli producent pojawi się tylko w tym
      teście, testować przez istniejącą ścieżkę `playerView` → `main.js` /
      `multi-target.js` na sztucznym czarze-widoku z deskryptorem
      `preserveTargetSlots`, sprawdzając dostępność niezależnych ról i brak
      zgubionej pierwszej roli przy pustej drugiej puli). Jeśli test da RED
      (kreator zrywa lub gubi slot) → naprawa w warstwie tabeli na zgodność
      z `targetChoice` (RED→GREEN + mutacja). Jeśli da GREEN — odnotować
      dowód i przenieść strażnik jako piny regresji. Po wszystkim uzupełnić
      `PLAN_2026-12-02-audyt-pr192.md` o sekcję kontynuacji 2026-12-21 z
      wynikami dla `K2/K3/Q1/R4/Q3/Q4` (odhaczając wyłącznie to, co zostanie
      faktycznie udowodnione lub sprawdzone — np. reprezentacja `Q3` wykonana
      już w `Q3c/d/e` i `PLAN_2026-12-04b` S6 = dowód z kodu `src/`) i jawnie
      zaznaczając, co pozostaje decyzją właściciela (`K6` — wewnętrzne ograniczone
      przeszukiwanie wyceny `podzbioryAtakujacych` ≤32 i masek bloku; `TWP-03`
      — remis równoważny `49=49` w PMSSB-94 opisany w handoffach jako
      `decyzja właściciela`; ADR 0021 zakazuje pytań o kolejkę i blokowania się
      na tych decyzjach — odnotowujemy stan i idziemy dalej). Uzupełnić też
      krótkie odnotowanie domknięcia 2 pozycji w `PLAN_2026-12-02b-audyt-pr193.md`.
    - `npm ci` w `tools/table-tester` już wykonane w rozpoznaniu (63 pakiety,
      RC=0, `tools/table-tester/node_modules/` pokryte przez `node_modules/`
      w `.gitignore` — `git status` czysty). Built-HTML sondy z
      `tools/table-tester/` (`pmssb93-flames-ui-probe.mjs`,
      `pmssb93-pinecone-ui-probe.mjs`, `pmssb93-scheming-ui-probe.mjs` oraz
      sondy `*-ui-probe.mjs` pod `preserveTargetSlots` — sprawdzić ich CLI
      przed użyciem) uruchomić na świeżym `dist/`.
- [x] **E4 — Krok 4 ADR 0021: pętla jakości (innymi ścieżkami niż PR199,
  bez nowych kart)**:
  - (a) **Żywy Tester z perspektywy gracza** na świeżym `dist/` (`main`
    po naprawach E2 i E3, 28 talii repo) — min. kilka partii z profilami
    gracza (`explorer`, `greedy`, `defensive`) na parach talii z talii
    obecnych w `decks/` i dotkniętych mechanikami sesji / nieuruchamianymi
    w poprzednich handoffach (np. `forgotten-realms-wug` z Circle of the
    Moon Druid, `theros` z Brine Giant i Feral Invocation, `kaladesh` z
    Silken Strength i Flames of the Firebrand, `warhammer-wrg` z Cherished
    Hatchling; sprawdzić w E4 jakie pary były w handoffach 05c/05/18.12 —
    wziąć inne pary i inne seedy!). Przeczytać transkrypty ręcznie (kontekst
    planszy i okien, nie same flagi detektorów). Zgłoszenia `[STOP]` /
    błędy narzędzia Żywego Testera naprawiać w testerze (i opisać) albo —
    gdy realny błąd gry — naprawiać u root cause w silniku/bocie/UI z
    RED→GREEN. `decks/` musi mieć przed i po `npm test` dokładnie 28 plików.
  - (b) **Polowanie na niezgodności z CR (odznaka ADR 0022/0030) innymi
    ścieżkami niż PR199** (PR199 dotyczył `subtypesSet` w widoku, minimalnego
    auto-tapu `spendMana`, grupowania `sacrificeTargetId`, hosta wrogości aury
    i okien flash-aury — tych dróg nie powtarzamy jako „nowych”). Kandydaci
    z najnowszego handoffu (`HANDOFF_2026-12-19-audyt-pr197.md:188–191`):
    rulingi WotC vs silnik dla starszych kart kolekcji z lokalnych snapshotów
    `docs/cards/scryfall-*.json` z niepustą tablicą `rulings` (wybrać konkretne
    mechanizmy, których PR199 nie tknął — np. timing/kontrakt stref/klauzule
    z rulingów starszych kart zależnych od zmian w PR199 — dobierzemy 5–8
    konkretnych kart z rulingami i zmierzymy zachowanie silnika zgodne z
    tekstem rulinga; każdą zmianę regułową poprzedzi weryfikacja ADR 0030:
    pobranie żywe CR/ rulingów przez dostępne w sieci źródła GitHub `gh api`
    z dosłownym cytatem i datą, bo `wizards.com` i `api.scryfall.com` są
    poza allowlistą sieci sandboxa) oraz/lub kind tie-audytu `cast_spell` i
    `play_land` na 28 aktualnych taliach (`tools/bot-tie-audit.mjs` — handoff
    19.12 pkt 4 sugeruje sprawdzić aktualny poziom historycznych 13 remisów
    „bez danych” `cast_spell`; mierzyć i opisać uczciwie: naprawy tylko przy
    udowodnionych rozróżnialnych remisach przy różnych danych, bez sztucznego
    rozjeżdżania wag pod wynik). Wynik wpisać do raportu PR i opisu PR.
- [x] **E5 — domknięcie sesji, bramy końcowe i kompletny opis PR**:
  - Upewnić się, że `decks/` ma dokładnie 28 plików (`git status` nie pokazuje
    tymczasowych talii ani plików z `dist/`), `dist/` zbudowane z czystych 28 talii.
  - Na **nieruchomym drzewie** (pojedynczy proces testowy naraz, CPU spokojne —
    bez równoległego `npm test`/`run-tests.mjs` ani budowania w tle, by wyniki
    i czasy były uczciwe, jak w lekcjach o czasach testów):
    1) `npm test > .arena/test-final.log 2>&1` (cel: 100% pass, 0 fail);
    2) `npm run build > .arena/build-final.log 2>&1` (83 moduły — sprawdzić
       aktualną liczbę modułów po naszych zmianach, RC=0);
    3) `node tools/run-tests.mjs all > .arena/all-final.log 2>&1` (**pełna
       brama CI**, obejmuje tier `slow` z `bot-benchmark.test.js` — budżet
       ~13 min; NIE pomijać i nie zmieniać progów dla wyniku; jeżeli wyjdzie
       problem — naprawić w kodzie/bocie u root cause i powtórzyć na
       nieruchomym drzewie).
    Dodatkowo: `node tools/cr-numery.mjs` OK; test budżetu lektury OK;
    `node tools/generate-plan-decks.mjs` + `git diff --exit-code decks/` OK
    (na czystym drzewie — sprawdzić `git status` po generatorze).
  - Dokumenty końcowe: wpis w `docs/PROJECT_HISTORY.md` (tego pliku brak w
    budżecie lektury — upewnić się nie dodając go do `AGENTS.md` §0!),
    `docs/PMSSB.md` wpisy/sprostowania dla dotkniętych pozycji (sprawdzić testy
    pinujące tabelę rejestru PMSSB / format wpisów przed edycją), nowy handoff
    `docs/setup/HANDOFF_2026-12-21-*.md` (wzór `HANDOFF_2026-12-19-audyt-pr197.md`),
    rozliczenie wszystkich punktów tego planu (`## Podsumowanie wykonania` z
    hashami commitów, metrykami PRZED/PO, listą mutacji RED i powodów, co
    zostaje decyzją właściciela), sekcja kontynuacji w `PLAN_2026-12-02`.
  - Pełny, czytelny opis PR na GitHubie (`gh api -X PATCH repos/jurekjurekgh/mtg/pulls/<N>
    -F body=@<plik>` lub `gh pr edit`): struktura po etapach E0–E5 z commitami,
    raport audytu (tabela/wynik 70/70 plików), tabela ustaleń F… z atrybucją
    PR199 vs pre-existing, wynikami bram (liczby z logów końcowych, nie ze
    starego opisu!), źródłami CR ADR 0030 z linkami, wynikami E3 (wyniki
    niedokończonego planu 2026-12-02) i E4 (Żywy Tester + CR/odznaka),
    znanymi ograniczeniami i jawną informacją, że PR nie jest scalany przez
    agenta. Komunikat do użytkownika w czacie = zwięzły handoff z linkiem do
    PR i listą najważniejszych wyników.

## Zasady bezpieczeństwa procesu (przypomnienie egzekwowane w sesji)

- Przed każdym `git push origin arena/edb5302e-mtg`: `git fetch origin` i
  sprawdzenie `git log HEAD..FETCH_HEAD` (zobaczyć czy `FETCH_HEAD` nie zawiera
  cudzych commitów na naszej gałęzi; przy wątpliwościach push zwykły — push bez
  `--force` sam odrzuci nie-fast-forward zamiast nadpisać). Złoty zakaz:
  **żadnego `git push --force`/`--force-with-lease` nigdzie, żadnego
  `git checkout <branch>` (poza tą sesją na naszej gałęzi — wracamy do
  `git checkout --` przez zakaz w ADR 0020: nie używamy go do cofania
  eksperymentów — modyfikujemy kopie w `.arena/` albo `edit_file`).**
- Pełne piny mutacyjne L13 robimy na plikach przekopiowanych do `.arena/`
  (zachowując strukturę lub tymczasowo przywracając przetestowaną kopią i
  natychmiast weryfikując `git diff` = brak śladu mutacji po teście — sprawdzać
  `git diff --stat` po każdej mutacji!).
- W E1 nie naprawiamy znalezisk „przy okazji” przed zapisaniem audytu — zgodnie
  z ADR 0020 B audyt jest pierwszą fazą raportu, a naprawy idą jako osobne,
  przejrzyste commity E2 po nim.

## Podsumowanie wykonania (2026-12-22, PR #202)

- **E0–E1, F1–F6:** PR #200/#201 (`045e557`, `4513027`, `2d0960d`…`8d6f9a7`).
- **E2:** F11 `716f03b` · F7a `e075e67` · F7b `17786ab` · F7c `0f9b286` · F10
  `3abcbb6` · F9 `8e5b44e` · F8 `938cf20`. F11 doszło w trakcie: F7a odsłonił, że
  zgłoszenie G (Forge Devil) broniło się tylko podwójnym pipem.
- **E3:** F12 (scry/surveil), A5, domknięcie `PLAN_2026-12-02-audyt-pr192.md`,
  higiena planów PR #193 i #197.
- **E4:** 10 partii Żywego Testera (3 celowane pod Batch 76, seed 194, 6 par
  talii repo: ravnica-wur/theros, zendikar-wu/kaladesh, warhammer-wrg/the-edge,
  ixalan/forgotten-realms-wug, lorwyn/tarkir-wur, mirrodin-brg/dominaria-wrg) →
  F13, F14, F15; rulingi 8 kart; tie-audit `cast_spell` i `play_land` na 144 partiach.
- **Odstępstwa:** piny PMSSB-76 (utrwalał lukę F7b), PMSSB-24/A6 (F12) i m373/B5
  (F15) zmienione z uzasadnieniem w teście; dwa progi F7a (Shieldmage,
  Necrosquito) przeliczone. Progi `bot-benchmark` bez zmian.
- **Zostaje:** lista ograniczeń i decyzji właściciela w
  `docs/setup/HANDOFF_2026-12-22-audyt-pr199.md`.
