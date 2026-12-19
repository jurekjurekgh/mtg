# Batch 78 — kolekcja właściciela 697–706 (10 kart)

Sesja `arena/61355c1d-mtg`, PR #197 (1 sesja = 1 PR; batch 78 na tej samej
gałęzi co prace 2026-12-05, PR pozostaje otwarty do decyzji właściciela —
bez scalania). Zlecenie właściciela 2026-12-18: przeczytać dokumentację
dodawania kart, prześledzić ostatnie batche (co poszło nie tak i jak temu
zaradzić), rozpisać roadmapę projektu na kilka sesji (wiele niezależnych
etapów), potem pracować bez zatrzymywania się aż do wyczerpania okna
kontekstowego. Ten plik jest roadmapą wielosesyjną: każdy etap jest
niezależny, kończy się commitom i przechodzi fast-testy, więc kolejna
sesja może zacząć od dowolnego niezakończonego etapu.

Źródła reguł i rulingów: `docs/cards/scryfall-<slug>.json` (snapshoty
E0, pole `rulings`), [`docs/audits/BATCH77_ZRODLA_REGUL_2026-12-05.md`](../audits/BATCH77_ZRODLA_REGUL_2026-12-05.md)
(kontekst rodzin mechanik). Status etapów: `[ ]` do zrobienia, `[x]`
zrobione (z hashem commita), `[~]` w toku. Ten plik jest aktualizowany
w każdym commicie etapu.

## 0. Lista właściciela (Plan WIĄŻĄCY — kopiowany 1:1 do pola `plan`)

| Art | Nazwa | Set | Plan | id w katalogu |
|---|---|---|---|---|
| 697BLB | Huskburster Swarm | BLB | Bloomburrow | `huskburster-swarm` |
| 698AFR | Circle of the Moon Druid | AFR | Forgotten Realms | `circle-of-the-moon-druid` |
| 699WWK | Surrakar Banisher | WWK | Zendikar | `surrakar-banisher` |
| 700MBS | Quicksilver Geyser | MBS | Mirrodin | `quicksilver-geyser` |
| 701M15 | Hydrosurge | M15 | Bloomburrow | `hydrosurge` |
| 702DKA | Russet Wolves | DKA | Innistrad | `russet-wolves` |
| 703M13 | Prey Upon | M13 | Innistrad | `prey-upon` |
| 704ALA | Sigiled Paladin | ALA | Śródziemie | `sigiled-paladin` |
| 705DTK | Ultimate Price | DTK | Tarkir | `ultimate-price` |
| 706BFZ | Sandstone Bridge | BFZ | Thunder Junction | `sandstone-bridge` |

Transpozycje planów (M15→Bloomburrow, ALA→Śródziemie, BFZ→Thunder
Junction) przepisane **bez kwestionowania** — reguła właściciela.
Numeracja: **Batch 78**, pętla **PMSSB-95** (PMSSB-94 = Batch 77),
kamień milowy **M470**.

Cele planów w generatorze (wszystkie istnieją, bez zakładania nowych
tali): Bloomburrow → worek-basni; Forgotten Realms, Zendikar, Mirrodin,
Innistrad, Tarkir → talie jednoplanowe (`SINGLE_PLAN_DECKS`); Śródziemie
→ własna talia `srodziemie` (po awansie M181; wpis `worek-legend` jest
martwy — generator sprawdza próg przed mapą worków); Thunder Junction →
worek-dziki. **Kontrola przy Kroku 3:** jeśli dodanie Huskburster Swarm
podniesie liczbę nielandowych kart Bloomburrow do progu 15, generator
AUTO-AWANSOWAŁ plan do własnej talii (M181) — to jest legalny mechanizm;
diff `decks/*.txt` przejrzeć i opisać w dzienniku, nie blokować.

## 1. Wnioski z historii (kontrole H1–H17 przeniesione 1:1)

Kontrole: tabela H1–H17 z [`PLAN_2026-12-05-batch77-kart.md`](PLAN_2026-12-05-batch77-kart.md)
§1 obowiązuje w tym batchu bez zmian (każdy nowy klucz deskryptora ma
czytelnika + test z mutacją; warunki z kontrolą ujemną; nowe pola przez
`gameObjectDataOf` **i** `installDeck` (strażnik m379); snapshoty z
`rulings`; testy Oracle przez `playerView`/`execute`; etykieta PL dla
każdego nowego efektu/warunku/zdarzenia; wycena bota albo jawny
`REVIEWED_UNVALUED` w etapie mechaniki; bramy na nieruchomym drzewie;
raporty tylko z liczbami i mianownikami).

Uzupełnienia batch78:

| # | Uwaga | Kontrola |
|---|---|---|
| B78-1 | Słownik artId (`tools/collection-art-ids.csv`) rośnie RAZEM z batchem — batch77 dopisał 11 wierszy | E0 dopisuje 10 wierszy `697BLB,…,Bloomburrow` … `706BFZ,…,Thunder Junction` (kolumna Plan = plan właściciela 1:1); deskryptory używają `artId: 697`…`706` |
| B78-2 | Krok 3 = talie wyłącznie generatorem; worki mogą auto-awansować | `node tools/generate-plan-decks.mjs` → przegląd `git diff decks/` z opisem przyczyny (H13); sprawdzić licznik nielandowych Bloomburrow (B78 uwaga w §0) |
| B78-3 | Golden-master/benchmark po zmianach wyceny (lekcja CI z PR #197) | Przed pushem pełna brama `node tools/run-tests.mjs all`; fixture `test/fixtures/bot-scoring-snapshot.json` regenerować tylko ze zrozumieniem diffu |

## 2. Inwentarz kart — Oracle, potrzebne mechaniki, ryzyka

Snapshoty: `docs/cards/scryfall-<slug>.json` (E0, pobrano 2026-12-18,
rulingi ściągnięte z `<rulings_uri>`).

| Art | Karta | Oracle (skrót) | Rodzina w silniku | Ryzyko |
|---|---|---|---|---|
| 697 | Huskburster Swarm {7}{B} 6/6 | koszt o {1} mniejszy za każdą własną kartę-stwora w exile+grób; menace, deathtouch | redukcja per-zlicznik istnieje (affinity `amount`×licznik, Sorcerer of …/Aetherfit); **źródło zliczania „własne karty-stwory w exile + graveyard" NOWE**; menace+deathtouch to keywordy | WYSOKIE → pętla PMSSB-95 |
| 698 | Circle of the Moon Druid {2}{G} 2/4 | Bear Form: podczas twojej tury to Bear o bazowym P/T 4/2 (traci pozostałe typy) | warunek „during your turn" istnieje (granty keywordów, np. speed 11849); `becomes_subtype_until_end_of_turn` istnieje (Wishful Merfolk); bazowe P/T override istnieje; **kombinacja warunkowa statyczna (typ+P/T) NOWA** | ŚREDNIE |
| 699 | Surrakar Banisher {4}{U} 3/3 | ETB: możesz zwrócić tapniętego stwora do ręki właściciela | `bounce_permanent` + triggered `requiresTarget … optional` istnieje (Jill); qualifier celu „tapped" | NISKIE–ŚREDNIE |
| 700 | Quicksilver Geyser {4}{U} | zwróć do 2 nielandowych permanentów do rąk właścicieli | `bounce_permanent` istnieje; czar z 2 celami „up to two" — wzorce multi-target (`divided`, „each of up to two") | ŚREDNIE |
| 701 | Hydrosurge {U} | −5/−0 do końca tury | debuff P/T standard (redukcja siły) | NISKIE |
| 702 | Russet Wolves {3}{R} 3/3 | vanilla | trywialna | NISKIE |
| 703 | Prey Upon {G} | twój stwór walczy z nie twoim (fight) | efekt `fight` istnieje (CR 701.14) | NISKIE |
| 704 | Sigiled Paladin {W}{W} 2/2 | first strike, exalted | exalted istnieje (`attacks_alone` → `exalted_pump`, Akrasan Squire) | NISKIE |
| 705 | Ultimate Price {1}{B} | zniszcz jednokolorowego stwora | `destroy` istnieje; **predykat celu „monocolored" (dokładnie 1 kolor; bezkolorowi nie) NOWY** | ŚREDNIE–NISKIE |
| 706 | Sandstone Bridge (kraina) | wchodzi tapnięta; ETB: cel +1/+1 i vigilance do końca tury; {T}:{W} | wzorzec gainland (Blossoming Sands M20); ETB-pump + grant vigilance istnieją (M431 świeżość grantów w bocie); ETB na krainie | NISKIE–ŚREDNIE |

Rulingi (pole `rulings` snapshotów): Huskburster/Circle/Surrakar/Geyser/
Hydrosurge/Russet/Sandstone = `[]`; Prey Upon = 1 (2018-12-07, nielegalny
cel → nikt nie zadaje obrażeń); Sigiled Paladin = 6 (exalted 2008-10-01,
m.in. „attacks alone" = deklaracja, bonus dla atakującego); Ultimate
Price = 1 (2024-01-12, monokolor = dokładnie 1 kolor, bezkolorowi nie).

## 3. Etapy — kolejność commitów i kryteria ukończenia

Każdy etap: implementacja → testy (fast) → aktualizacja tego pliku
(`[x]` + hash) → commit. Etapy są NIEZALEŻNE: sesja może zacząć od
pierwszego `[ ]`. Przed pushem: `git fetch` + porównanie `HEAD..FETCH_HEAD`;
pełna brama `node tools/run-tests.mjs all` przed pushem zmian w `src/`.

### E0 — Dane: snapshoty Scryfall, rulingi, słownik artId `[x]` (commit E0)

- [x] 10/10 snapshotów `docs/cards/scryfall-<slug>.json` (JEDNO pobranie
  per karta, `set=` obowiązkowe, pole `rulings` + `rulingsSource`).
- [x] 10/10 wierszy w `tools/collection-art-ids.csv` (B78-1).
- [x] Strażnicy spójności (art-ids-tool ×2, audyt snapshotów, sieroty ×2)
  zaktualizowani o listę w toku batcha 78 — fast 11042/11042 GREEN.
- [x] Fast testy zielone; commit.

### E1 — Karty na istniejących mechanikach: Hydrosurge, Russet Wolves, Prey Upon, Sigiled Paladin `[x]` (commit E1)

- [x] Deskryptory 4 kart (katalog + MANA_COSTS); exalted wg Akrasan Squire;
  fight wg istniejącego efektu (czytelnik już realizuje CR 701.14b); rulingi
  jako piny w testach (Prey Upon: nielegalny cel → nikt nie zadaje).
- [x] `test/real-cards-batch78-e1.test.js`: 7 testów — dane vs snapshot
  (Oracle 1:1, plan 1:1, artId, MANA_COSTS, obraz), scenariusze legalne +
  nielegalne (brak many / brak własnego stwora → brak oferty), exalted
  z kontrolą ujemną (dwa atakujące → brak bonusu).
- [x] Kolateral z talii i rejestrowych kotwic: generator talii (innistrad-brg
  +2 karty i rebalans lasów 5→6, srodziemie +Paladin, worek-basni +Hydrosurge),
  README (liczba kart 689→693, liczności 3 talii), kotwica L13 (290→293),
  M228 (47→49), A47 wiersze, bug-A seed 30001→30003 (sonda 30001–30200,
  kształt „cast_permanent" zachowany — Forge Devil), cytat CR 613.4c → 613.4b
  (tabela CR 2026-11-06, narzędzie: WYNIK OK).
- [x] Fast 11049/11049 GREEN; commit.

### E2 — Małe rozszerzenia deskryptorów: Surrakar Banisher, Quicksilver Geyser, Ultimate Price `[x]` (commit E2)

- [x] NOWY typ celu `monocolored_creature` (ADR 0002 — generyczny): gałęzie
  w OFERCIE i WALIDACJI spells.js (L48), etykieta PL w render.js (M73d),
  test H1 z mutacją „usuń gałąź → RED" (skan kodu); ruling DTK 2024-01-12
  jako pin (bezkolorowi i wielokolorowi nie są monokolorowi).
- [x] Surrakar Banisher: trigger `mayFire` (wzorzec Mnemonic Wall; strażnik
  FixA-T8) — decline w modalu celu; Quicksilver Geyser: dwa opcjonalne
  sloty „up to two" (wzorzec Urborg Uprising; zero-celów = wektor
  [null,null]).
- [x] Generator talii: Zendikar (Surrakar → WU: 18/17 BRG), Tarkir (Ultimate
  Price → BG), Mirrodin (+Geyser); **naprawa split-deck-colors.mjs**:
  minimum 15 walidowane po DYSTRYBUCJI wypełniaczy (fałszywy budżet
  naprzemienny przy 35 nielandach dawał stronę 13 → deck_min_nonland).
- [x] Kotwice kolateralne: README liczności (mirrodin-wu/tarkir-bg/
  zendikar-wu), kotwica Zendikar 34→35 (D/3), M138/Z5 gałąź
  `nonland_permanent`+optional, bug-piny seedów (M257A1 6→2, B1/4 31→1 —
  skany 1..30/1..60 z datą), L13 (293→297), spellTypes (37→38).
- [x] Fast 11055/11055 GREEN; commit.

### E3 — Sandstone Bridge: kraina z ETB `[x]` (commit E3)

- [x] Szablon 1:1 Blossoming Sands (gainland) + ETB celowany (wzorzec
  Surrakar: jeden kandydat = auto-wybór, kilku = `resolve_trigger_target`,
  obowiązkowy = bez odmowy); kompozycja pump + grant_keywords_until_
  end_of_turn (Diplomatic Relations); świeżość grantów w bocie (M431).
- [x] Talia przyjmuje krainę (worek-dziki +1 karta, landy 10→11); README
  liczności worek-dziki; karty 696→697; L13 297→298; strażnicy katalogu
  (766 definicji, 699 par, artId 703).
- [x] Testy 4/4 (dane vs snapshot, ETB auto+pytanie, pusta plansza = brak
  pytania, {T}:{W}); cytat CR 305.7a→305.7 (tabela CR 2026-11-06);
  fast 11059/11059 GREEN; commit.

### E4 — Circle of the Moon Druid: warunkowy override typu i bazowego P/T `[x]`

- [x] „During your turn": Bear + bazowe P/T 4/2, traci pozostałe typy;
  kontrola ujemna (tura przeciwnika → 2/4 Human Elf Druid); interakcja
  z kwalifikatorami subtypów (Bear tylko w creatureTypes — runbook).
- [x] Wycena bota / `REVIEWED_UNVALUED`; etykiety PL; testy Oracle; fast + commit.

### E5 — Huskburster Swarm: redukcja kosztu od exile+graveyard `[x]`

- [x] Nowe źródło zliczania (własne karty-stwory w exile + graveyard) na
  rodzinie per-zlicznik (affinity `amount`×liczba); czytelnik w silniku +
  test z mutacją (H1/H2); PMSSB-kroki 0–7 dla nowej mechaniki.
- [x] Testy Oracle: redukcja 0..N, granice (tylko KARTY-stwory, tylko własne);
  wycena bota; etykiety PL; fast + commit.

### E6 — Spójność katalogu i talii `[x]`

- [x] `node tools/generate-plan-decks.mjs`; przegląd `git diff decks/` (B78-2,
  auto-awans?); zapadnia druków; strażnik `surowy-slug-kafel-katalog`.
- [x] Build + pełna lista kart planów; fast + commit.

### E7 — PMSSB-95: pętla strojenia `[x]` (commity `9a7c4f7`, `ec51dc7`, `72a6e11`)

- [x] Osąd pro-playera T/C/S/K dla 10 pozycji; pomiar PRZED zapisany w repo
  PRZED zmianami wyceny (H6); fixture'y sprawdzone ofertami silnika;
  anty-over-fix M429.
- [x] Fale: F-95/1 (Geyser `targetWord` + walidator CR 601.2c), F-95/2
  (bounce inert), F-95/3 (`fightTradeDownPenalty`), F-95/4
  (`landEtbPumpPerPoint`); SIG-02 odnotowane bez fixu (M429); testy 12 + 2
  piny PMSSB-16; fast 11084/11084; golden zgodny; raport §PMSSB-95.

### E8 — Dokumentacja i bramy końcowe `[x]` (commit E8)

- [x] M470 w `ENGINE_MILESTONES` + wiersz rejestru PMSSB-95 (H9); handoff
  `docs/setup/HANDOFF_2026-12-18-batch78-kart.md`; PROJECT_HISTORY.
- [x] Pełna bramka `node tools/run-tests.mjs all` 11368/11368 (B78-3);
  push; CI success (`50326499362`); raport z liczbami i mianownikami (H17)
  w handoffie.

## 4. Dziennik etapów

(Etap wpisu dopisuje się poniżej z hashem commita, datą i liczbami.)

- 2026-12-18 — przygotowanie: lektura `docs/cards/HOW_TO_ADD_CARD.md` w
  całości, H1–H17 z planu batch77, inwentarz mechanik (§2), snapshoty
  Scryfall 10/10 z rulingami (E0 cz. 1).
- 2026-12-18 — E0: +10 wierszy CSV (artId 697–706), 5 strażników o listę
  w toku batcha 78, fast 11042/11042 GREEN, commit.
- 2026-12-18 — E1: katalog +4 karty (701–704), testy 7/7, talie generator
  (3 talie + rebalans), kotwice rejestrowe (L13, M228, README, A47, bug-A
  seed, CR), fast 11049/11049 GREEN, commit.
- 2026-12-18 — E2: katalog +3 karty (699/700/705), NOWY typ celu
  monocolored_creature (oferta+walidacja+etykieta), testy 6/6, naprawa
  split-deck-colors (walidacja minimum po dystrybucji), kotwice + 2 piny
  seedów (M257A1, B1/4), fast 11055/11055 GREEN, commit.
- 2026-12-18 — E3: katalog +1 kraina (706), ETB celowany (auto/pytanie/
  fizzle), {T}:{W}, testy 4/4, worek-dziki +1, L13 298, fast
  11059/11059 GREEN, commit.
- 2026-12-18 — E4: katalog +1 stwór (698), NOWE parametry createAbility
  `subtypesSet` (warstwa 4) + `basePT` (warstwa 7b) czytane w locie ze
  statykiem warunkowym `activePlayerIsController` (CR 611.3a/613.1d/613.4b);
  testy 4/4 (bufy NA WIERZCHU bazowych 4/2; silnik liczy surowe sumy —
  Hydrosurge daje −1, bez clampu); piny F-21/6 (19→20 kart, 22→23
  zdolności), CR 611.3c→611.3a i 613.4c→613.4b (tabela); generator
  forgotten-realms-br 26/9/17 (+Gond Gate); fast 11063/11063 GREEN, commit.
- 2026-12-18 — E5: katalog +1 stwór (697), NOWE źródło zliczania
  `affinityToOwnedCreaturesInExileAndGraveyard` (własne karty-stwory w exile
  + grób ŁĄCZNIE; własność ≠ kontrola CR 108.3, tokeny nie są kartami CR 111.2)
  na kształcie per-zlicznik affinity; lustrzany odczyt z widoku w bocie (L41);
  testy 9/9 z pinami PRZED (płasko 78,3081) / PO (78,3081→85,5081) i mutacjami
  czytelnika (H1/H2); generator worek-basni 39/13/26 (auto-awans Bloomburrow
  NIE odpalił); PMSSB bliźniak PMSSB-60/F6 — pętla skrócona, pełna pętla = E7;
  fast 11072/11072 GREEN, commit.
- 2026-12-18 — naprawa CI (czerwone od E2): pełna bramka `all` pękła na 3
  testach — golden-master (2) + grzechotka remisów (1). Root cause:
  (a) golden-master 4/6 meczów zmieniło trajektorię po zmianach talii
  E2–E5 (split-deck-colors, worek-dziki, worek-basni) — czysty dryf,
  regeneracja `--write` z przeglądem diffu (hash bec1addd…→f44f318c…);
  (b) grzechotka: NOWY rozróżnialny remis play_land (tarkir-bg|warhammer-ub
  s4009 t3: kishla-village ze zdolnością surveil ex aequo 93 z basic-mountain
  przy 1 polu — bramka `pola >= 2` dusiła premię `dodatkowaZdolnosc` dokładnie
  tam, gdzie barwa nie gra roli, pokrywa 0 po obu stronach). Naprawa w
  `landPlayDelta` (rodowód B6): premia widoczna także przy młodej manabazie,
  gdy ląd nie pokrywa potrzeb; rozroznialne play_land → 0 (audyt CLI gry=2).
  Pełna bramka `all` 11356/11356 GREEN, commit + push.
- 2026-12-18 — E6: generator przeliczony ponownie — zero diff w `decks/`
  (B78-2: bloomburrow zostaje w worku-basni 39/13/26, bez auto-awansu;
  przegląd diffu E5 w dzienniku E5); zapadnia druków (A/5) GREEN, lista
  snapshotów-w-toku PUSTA od E5; strażnik `surowy-slug-kafel-katalog` 3/3;
  katalog-pole-plan + m197-plany-kolekcji + repo-decks GREEN (74 testy
  łącznie); build RC=0 (83 modułów / 6281,7 kB); commit.
- 2026-12-18 — E7 (PMSSB-95): sonda 22 scen, pomiar PRZED w repo (`ec51dc7`),
  4 findingi naprawione generycznie (F-95/1 CR 601.2c dane+walidator,
  F-95/2 bounce inert, F-95/3 `fightTradeDownPenalty`, F-95/4
  `landEtbPumpPerPoint`), SIG-02 odnotowane bez fixu (M429); piny PMSSB-16
  −11→−36 / 14→−11; fast 11084/11084; golden bitowo zgodny; tie-audit profil
  identyczny z PRZED; commit `72a6e11`.
- 2026-12-18 — E8: M470 w ENGINE_MILESTONES, §PMSSB-95 + wiersz rejestru,
  handoff `docs/setup/HANDOFF_2026-12-18-batch78-kart.md`, PROJECT_HISTORY;
  brama all 11368/11368, build 83/6287,1 kB, quick 612/672 (91,1%), push,
  CI success (`50326499362`).
- 2026-12-19 — PMSSB-95/2 (uzupełnienie audytu manualnego po recenzji właściciela
  metody): pętla = osąd pro-playera (moment/cel/kontekst), pokrętła tylko
  nośnikiem liczbowym. Dopisane 4 sceny brakujących wymiarów osądu: CIR-03/
  CIR-04 (obrona Circle: nie karmić 4/4 / blokować 3/3 przeżywając), HYO-02
  (hold poza oknem walki −25), SIG-03 (solo przeciw realnemu blokerowi 6,
  stado odrzucone) — wszystkie zgodne z osądem bez zmian kodu; sonda 22→26,
  POMIAR_PO 26 nagłówków (PRZED 22 nietknięty), raport §PMSSB-95 z tabelą
  T/C/S/K per karta.
- 2026-12-19 — PMSSB-96 (uwagi właściciela z testów, poza kartami 697–706 —
  nośniki w katalogu): F-96/1 Bloodthirst bez haste trzyma się do Main 2
  (wpis do wzorca morbid, pokrętło `bloodthirstMain2HoldPenalty` 80; GOR-01
  rzut 65,7027 → pass; GOR-02 nietknięty), F-96/2 trigger „can't block" nie
  trafia w cel już niemogący blokować (view cantBlock/tapped; pokrętło
  `cantBlockInertTargetPenalty` 60; JES-01 cel 45→35 na ŻYWYM). Nota: druk
  Hobble odbiera blok TYLKO czarnym — czerwony Bedhead z logu per Oracle
  mógł blokować; fala naprawia klasę inertnych stanów, „Hobble
  bezwarunkowe" = decyzja właściciela (OTWARTE). Sonda 4 sceny, testy 8
  (mutacje ×0/haste/tap), fast 11092/11092, golden bez dryfu.
