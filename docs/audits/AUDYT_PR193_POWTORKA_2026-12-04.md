# Powtórka audytu PR #193 (oraz audyt PR #194) — 2026-12-04

Gałąź `arena/8648b592-mtg`, baza `ab8fa2d` (`main` po scaleniu #194), PR #195.
Plan: `docs/plans/PLAN_2026-12-04-powtorka-audytu-pr193.md`.
Przedmiot: PR #193 „Audyt PR #192 i pętla jakości” — scalenie `28eec66`, ród
`d8df6d5`, **45 plików, +2864/−102** (inwentarz REST `pulls/193/files`, L190).
Powód powtórki: audyt w PR #194 (`AUDYT_PR193_2026-12-02.md`) właściciel
uznał za nieudany.

## Wynik w skrócie

| # | Znalezisko | Waga | Stan |
|---|---|---|---|
| A1 | **Aggro-bot nie dostosowany do ziaren `targetChoice`** (#193 złamał L135) — bot referencyjny B0 wybierał cel Pinecone Strike tylko spośród celów ziarna (1/1 zamiast 2/1) | regresja zachowania | `c888bb3` naprawił to iteratorem, czyli leniwą enumeracją (błąd, patrz „Korekta”); **zastąpione konstrukcją** w `a17d2a8` |
| A2 | **`choose()` niedokładne** w zakresie bezpiecznych liczb (C(56,23) o 1 za duże; najmniejsze psujące k=12) | błąd poprawności (dziś nieosiągalny w katalogu: k ≤ total ≤ 5) | **naprawione** `b782c1b`, RED→GREEN |
| A3 | Raport #194: błędne uzasadnienie zasięgu A2 („pule ≤52” = scena testu, nie granica katalogu; zasięg zależy od k), znaleziony błąd zostawiony | proces | L196 skorygowana `f714aab` |
| A4 | Raport #194: „brak potwierdzonej regresji” — przeoczone A1; brak inwentarza plik po pliku, brak mutacji, brak cytatów CR, pętla jakości odłożona wbrew ADR 0021 pkt 4, nowa lekcja bez opłaty budżetu, literówki | proces | ten raport |
| A5 | Kontrakt `independentModalTargets` dopuszcza `preserveTargetSlots` bez `oneOrBothSlot`, a kreator UI (`chooseOneOrBothPlanOf`) zakłada kształt one-or-both | latentne (jedyny producent: `chooseOneOrBothTargetedModes`) | opisane, bez zmiany |
| A6 | Komentarz testu `real-cards-batch11` obiecuje „wszystkie 6 wyborów legalne”, test sprawdza jeden | luka komentarza | **naprawione** `a17d2a8`: test sprawdza wszystkie 6 wyborów (grób, dobranie, wierzch); mutacja „ignoruj topOrder” daje RED |
| A7 | Dokumenty #193 mają masowo sklejone tokeny („Fast10868/10868”, „vsrandom325/336”): 54 / 54 / 37 wystąpień w KOREKTA / PLAN / HANDOFF | czytelność | **naprawione** `2576d0e` (KOREKTA, PLAN #192, HANDOFF, AUDYT_PR192, wpisy #193 w historii) |
| A8 | Scry kładł spód zawsze w kolejności podglądu, a CR 701.22a (dosłownie): „put any number of them on the bottom of your library in any order” | błąd reguły (sprzed #193) | **naprawione** `0b3ac5a`: silnik i kreator, RED→GREEN |
| A9 | Enumeracja wszystkich wariantów w kontrolerach i silniku — wbrew zasadzie właściciela (wybór jednego wariantu, walidacja tylko jego) | architektura | **naprawione** (druga uwaga właściciela, „Wszystkie te miejsca napraw”): kontrolery `a17d2a8`, scry `0b3ac5a`, proliferate `1f45850`, discard N `8857a02`, cele `31c82d4`–`c16d578`, convoke/improvise/ofiary per kolor `c78c440`, usunięcie enumeratorów `1b80570`; szczegóły w sekcji „Wszystkie miejsca” |

Reszta #193 przeszła przegląd logiki bez uwag (tabela niżej). Nie znaleziono
regresji silnika ani łamania reguł.

## A1 — aggro-bot i ziarna celów (szczegóły)

#193/Q3d zamienił N+N+N² ofert Pinecone Strike na 3 ziarna z `targetChoice`
(opis iloczynu ról). Dostosował `random-bot` (wirtualny indeks) i
`heuristic-bot` (`botCommandCandidates` rozwija ziarno), lecz nie
`aggro-bot`, który filtruje `cast_spell` po `cmd.targets` i wybiera
najsilniejszego wroga. Widział więc tylko cele ziarna (pierwszy kandydat
puli). Reprodukcja: Pinecone w ręce, wrogowie Fugitive Wizard (1/1) i Goblin
Piker (2/1) → teraz `['weak']`, pełna oferta `['big']`.

Naprawa u przyczyny: aggro rozwija ziarna iteratorem protokołu
`targetCommandChoices` (ta sama kolejność co dawna pełna oferta, komenda bez
deskryptora). Test `test/aggro-compact-target-offers.test.js` (3 sceny,
decyzja na widoku kompaktowym = decyzja na pełnej ofercie): RED na HEAD,
GREEN po naprawie. Ziarna `divisionChoice` aggro nie dotyczą (jego filtr
wymaga `targets` na polu bitwy; tak samo przed #193).

Inne skany surowego `view.legalCommands` w `heuristic-bot` (l. 10574, 14792,
19233) dotyczą kart niemodalnych/nie-dzielonych — te nie są kompaktowane;
`lookahead.js` deleguje do polityki. Sondy `tools/pmssb*` są historyczne.

Quick po naprawie: **599/672** (aggro 62/336, random 11/336, heuristic vs
random 325/336, vs aggro 274/336) — identycznie jak #193; Pinecone nie gra
w taliach profilu quick. Pełnego B0 nie uruchamiano (tylko na polecenie).

## A2 — `choose()` (szczegóły)

`value = value*(n-i+1)/i` na double + `Math.round`. Pomiar BigInt dla
n ≤ 120, wyników ≤ `MAX_SAFE_INTEGER`: pierwszy błąd (56,23); najmniejsze
psujące k = 12 (n = 109). W katalogu `total ≤ 5`, więc k ≤ 5 i błąd jest dziś
nieosiągalny — ale argument #194 („pule ≤52”) był fałszywy: pula `any_target`
nie ma górnej granicy (tokeny), a 52 = 50 stworów + 2 graczy ze sceny testu.

Naprawa: C(n,i-1)·(n-i+1) dzieli się przez i bez reszty, więc dzielenie na
Number jest dokładne, póki iloczyn jest bezpieczny; dalej BigInt. Wynik
spoza `MAX_SAFE_INTEGER` (także suma w `divisionChoiceCount`) = `RangeError`
— unranking nie może być przybliżony. Test
`test/division-choice-exact-count.test.js`: wszystkie C(n,k) dla n ≤ 70
(bezpieczne), granica unrankingu C(56,23), głośny błąd poza zakresem —
3/3 RED na HEAD, GREEN po naprawie.

## Weryfikacja źródłowa (ADR 0030)

CR 510.4 (dosłownie, za mtg.fandom.com/wiki/Combat_damage_step i
mtg.ru/rules/510.html, pobrane 2026-12-04): „…the only creatures that assign
combat damage in that step are the remaining attackers and blockers that had
neither first strike nor double strike as the first combat damage step began,
as well as the remaining attackers and blockers that currently have double
strike.” Silnik (`inRegularPassOf`, snapshot `firstStrikeAtStart`) i
symulacja bota (`simulateCombat`, `regularDamageOnly`) realizują dokładnie to
zdanie; symulacja startuje od wytrzymałości pomniejszonej o naniesione
obrażenia (`toughness - damage`, l. 618), więc obrażenia z pierwszego kroku
są uwzględnione.

CR 701.22a (dosłownie, CR z 7 sierpnia 2026, za krakenthemeta.com/blog/mtg-scry;
ten sam tekst pod starym numerem 701.18a w magic-rulebook.vercel.app):
„To “scry N” means to look at the top N cards of your library, then put any
number of them on the bottom of your library in any order and the rest on top
of your library in any order.” Podstawa A8.

## Mutacje (L13) — czy testy #193 trzymają naprawy

| Mutacja | Wynik |
|---|---|
| M1 usunięcie walidacji `millIds` (Q3b) | RED `surveil-selection-problem` |
| M2 cele triggera w `playerView` → `undefined` (Q1a) | RED 2× `trigger-targets-public-view` |
| M3 wyłączenie gałęzi `regularDamageOnly` w symulacji | RED 2 testy walki |
| M4 usunięcie `|| s.doubleStrike` w drugim kroku | RED 1 |
| M5 rewalidacja kreatora many bez odtworzenia z deskryptora (Q3e) | RED `constructed-choice-mana-payment` |

Każda mutacja cofnięta kopią pliku (L136), drzewo czyste.

## Przegląd plik po pliku (45/45)

Legenda: OK = logika przeczytana, bez uwag; uwaga = znalezisko z tabeli.

| Plik | +/− | Werdykt |
|---|---|---|
| `src/protocol/division-choice.js` | +85 | **A2** (naprawione); iterator/unranking/`ForSelection` OK |
| `src/protocol/target-choice.js` | +32 | OK (iloczyn tylko niezależnych slotów; `ForSelection` odrzuca spoza puli) |
| `src/engine/spells.js` | +55/−13 | OK; **A5** latentne (`independentModalTargets`) |
| `src/engine/game-state.js` | +24/−27 | OK (walidacja surveil przed mutacją; ziarno surveil; cele triggera CR 603.3d tylko przy specyfikacji celu; timing walki) |
| `src/controllers/heuristic-bot.js` | +168/−12 | OK (rozwijanie ziaren, kandydaci surveil 2^N, CR 510.4, `holdFaceOnlyCombatTrick`, delta keyworda); koszt kombinatoryczny — otwarte z handoffu |
| `src/controllers/random-bot.js` | +26/−2 | OK (wirtualne liczności; zgodność RNG z dawną listą testowana 100 seedów) |
| `src/table/choice-request.js` | +2/−2 | OK |
| `src/table/main.js` | +4/−1 | OK (one-or-both przed `chooseModesPlan`; brak auto-rzutu ziarna) |
| `src/table/mana-wizard.js` | +10/−1 | OK (M5) |
| `src/table/multi-target.js` | +42/−3 | OK; **A5** (zakłada kształt one-or-both) |
| `src/table/render.js` | +21/−5 | OK (pojedyncze ziarno → kreator, nie przycisk) |
| `src/controllers/aggro-bot.js` | 0 | **A1** — plik, którego #193 NIE zmienił, a powinien |
| 13 zmienionych testów (`audyt-pmssb93-*` ×5, `pmssb46`, `real-cards-batch11/62/62-kreator/76-pinecone/76-surveil/76-wave1`, `uwaga-y-mgla`) | | OK — zmiany idą za protokołem; dawne asercje „oferta zawiera X” zamienione na „kreator konstruuje X i execute przyjmuje”; `uwaga-y` naprawia fixture z błędnym polem `blockers`; **A6** w batch11 |
| 12 nowych testów (`divided-cast-*`, `modal-target-*`, `surveil-selection-*`, `trigger-targets-*`, `combat-trick-face-*`, `owner-combat-trick-*`, `constructed-choice-*`, `audyt-pr192-scheming-probe-cli`) | | OK — oracle niezależnymi enumeratorami, M1–M5 RED |
| `tools/pmssb93-batch76-sonda.mjs`, `pmssb93-scheming-5-po.mjs` | | OK (porównanie ogłoszenia bez deskryptora; `--legacy` odesłane do sondy PRZED) |
| `tools/quick-*-pr193-*.txt` ×3 | | OK (hashe kodu podane; −1 wobec 600 zlokalizowane do seed 2029, bez tuningu) |
| `tools/table-tester/*-ui-probe.mjs` ×3 | | OK — ponowione na artefakcie tej gałęzi: RC 0, 0 błędów runtime |
| `docs/audits/AUDYT_PR192_2026-12-02.md` | +369 | OK merytorycznie (liczby 24 804 / 2 600 przeliczone) |
| `docs/audits/PR193_KOREKTA_OSADU_BATCH76_2026-12-02.md` | +447 | **A7** |
| `docs/plans/PLAN_2026-12-02-audyt-pr192.md` | +406 | **A7** |
| `docs/setup/HANDOFF_2026-12-02.md` | +231 | **A7**; otwarte punkty aktualne |
| `docs/PROJECT_HISTORY.md` | +97 | **A7** (te same sklejenia) |

## Audyt PR #194 (4 pliki, tylko dokumentacja)

- `AUDYT_PR193_2026-12-02.md`: patrz A3/A4. Dodatkowo twierdzenie „sprawdzona
  zgodność dla n=…52 i total=3/4/5” nie dowodzi poprawności `choose()` — błąd
  zależy od k, którego te przypadki nie przekraczały.
- `PLAN_2026-12-02b-audyt-pr193.md`: plan obiecywał przegląd każdego pliku;
  raport nie zawiera ani jednego werdyktu per plik.
- `LESSONS.md` L196: treść skorygowana i skrócona; L135 doprecyzowana
  o każdy kontroler (zamiast nowej lekcji — budżet netto ujemny).
- `HANDOFF_2026-12-02.md` (sekcja #194): powielała wnioski raportu;
  zastąpiona świeżym handoffem tej sesji.

## Pętla jakości (ADR 0021 pkt 4)

Sondy UI #193 na artefakcie z naprawami: Flames (1 ziarno, 7 wierszy,
wybrany 1+2), Pinecone (4 przypadki ról, w tym ten sam robot w obu),
płatność konstrukcyjnych wyborów (stos 1) — wszystkie RC 0, 0 runtime.
Żywy Tester (artefakt tej gałęzi, profil greedy, 500 kroków, transkrypty
w ignorowanym `.arena/`), talie z kartami #193:

| Człowiek vs bot, seed | Wynik | Niewycenione | Detektory |
|---|---|---|---|
| kaladesh vs srodziemie, 201 | bot, −4:13, krok 314 | 0 | 1 noop: Merchant's Dockhand z X=0 — legalna (X może być 0), choć bezcelowa aktywacja; nie defekt |
| srodziemie vs kaldheim, 202 | gracz, 9:0 | 0 | 0 |
| tarkir-wur vs kaladesh, 203 | bot, 0:20 | 0 | 0 |

Uczciwie: w żadnej z trzech partii nie pojawiła się karta dotknięta przez
#193 (Pinecone, Flames, Fiery Justice, Scheming — po 1 kopii w talii), więc
partie nie są dowodem dla #193; dowodem są sondy UI powyżej.

## Bramy

- Baseline `ab8fa2d`: fast 10887/10887, build 81 / 6125,1 kB, RC 0.
- Po naprawach: fast **10891/10891** (+4), build **81 / 6125,8 kB**, RC 0.
- Quick: 599/672 (bez zmian wobec #193).
- Pełna brama `npm run test:all` na nieruchomym `a1e53e2`: **11175/11175**
  (11171 + 4 nowe), 0 fail/cancel/skip/todo, RC 0, ~9:18.

## Korekta po uwadze właściciela (2026-12-04, „A czemu bez poprawek?”)

Pierwsza wersja raportu zostawiła A6 i A7 „opisane” i nazwała koszt
kombinatoryczny heurystyki punktem otwartym. Było to sprzeczne z zasadą
właściciela: „w silniku NIGDZIE miało nie być przeliczania wszystkich
wariantów … Bot miał wybierać wariant i dopiero wtedy miała być sprawdzana
legalność TYLKO TEGO JEDNEGO wariantu”. Moja naprawa A1 (`c888bb3`) też tę
zasadę łamała, bo iterowała po iloczynie pul celów.

Zrobione (plan `docs/plans/PLAN_2026-12-04b-konstrukcyjny-wybor-bota.md`):

| Miejsce | Przed | Po |
|---|---|---|
| heuristic: podział Flames, 50 stworów | 24 804 opcje | ≤1 na ziarno (wartości porcji → DP po liczbie celów → wspinaczka) |
| heuristic: cele ról Pinecone, 50 tokenów | 2600 | ≤3 (zamiany per pozycja); ten sam wybór i wynik co pełny oracle |
| heuristic: surveil, 10 kart | 1990 | ≤3 (przełączanie mill↔top, kolejność z nierówności o przestawieniu) |
| aggro: cele `targetChoice` | iterator iloczynu | najsilniejszy wróg per pozycja |
| silnik: scry, 4 karty | 65 ofert | 1 ziarno; konstrukcja w botach, kreator w stole |
| silnik: proliferate, 6 kandydatów | 64 oferty | 8 ziaren; konstrukcja w botach |

Strażnik `test/bot-constructive-choice.test.js` jest RED na starym kodzie
w każdym punkcie. Testy wyceny konkretnego wariantu pytają o niego wprost
(`bot.scoreOf`) zamiast liczyć, że trafi do śladu.

Bramy po zmianach: fast **10899/10899**, build **81 / 6135,2 kB**. Quick:
po E1 599/672 (bez zmian), po E2 **602/672** (heuristic vs random
328/336, vs aggro 274/336; random 8/336). Random losuje teraz pełną
przestrzeń scry zamiast brać pierwszą ofertę.

Uwaga do commitu A7: jego opis mówi, że dodano wyłącznie spacje. Wyjątek to
„listN×M” → „listy N×M”.

## Wszystkie miejsca (druga uwaga właściciela, 2026-12-04)

Każdy rodzaj wyboru — także w heurystycznym bocie — to kryterium per
element i JEDNO sprawdzenie legalności zbudowanej komendy. Silnik daje
ziarno (pierwszy legalny wybór, przegląd zatrzymany na nim) i deskryptor
pul; `execute` waliduje wysłany wybór.

| Miejsce | Przed | Po |
|---|---|---|
| discard 2 z 10 kart (okna rzutu) | 45 ofert | 1 ziarno (`discardChoice`) |
| Shock w oknie rzutu, 30 stworów | 32 | 1 ziarno (`targetChoice`) |
| Wrap in Flames, 30 stworów | 4526 | 1 ziarno („up to N”) |
| Aerith „Schody”, 6 stworów | 97 | 1 ziarno |
| aktywacje z ręki, kilka pozycji celu | krotki | 1 ziarno |
| Kavu Primarch (convoke), 10 stworów | 64 (ucięte!) | 1 ziarno (`paymentChoice`) |
| Fen Hauler (improvise), 6 artefaktów | 32 | 1 ziarno |
| Angel's Herald, 5 stworów na kolor | 150 trójek | 1 ziarno (`sacrificeChoice`) |
| `chooseKillSet` (walka) | maski po blokerach | kryterium per bloker |

Enumeratory `legalTargetCombos`, `dividedDamageDivisions`,
`divisionChoices`, `targetCommandChoices`, `convokePaymentVariants`,
`improvisePaymentVariants` i flaga `compactDivisions` nie istnieją w `src/`;
strażnik `test/bot-constructive-choice.test.js` skanuje całe `src/`.
Oracle pełnej listy dla testów porównawczych: `test/helpers/division-oracle.js`.

Błędy znalezione po drodze (naprawione, każdy ze strażnikiem RED na starym
kodzie):

- Zachłanne „pierwszy pasujący pip” w convoke odrzucało legalne płatności
  przy hybrydach ({R/G}{R} opłacane R i G) — teraz jedno dopasowanie
  (Kuhn, `matchUnitsToPips`), wspólne dla silnika i botów.
- Kreatory stołu z deskryptorem (cele, karty kosztu, a w tym PR także
  płatność i ofiary): „Zatwierdź” rzucał `ReferenceError` — `onComplete`
  czytał `skipCrewWizard` spoza zasięgu `play()`. Testy budowniczych tego
  nie widziały, bo nie klikają. Strażnik
  `test/stol-kreatory-zatwierdz-zasieg.test.js` (L197).
- Konstrukcja płatności wywracała się na komendzie aktywacji bez opisu
  zdolności w widoku (benchmark aggro×heuristic, seed 2031).
- Filtr „opłacalne automatem” oceniał ziarno płatności zamiast wyboru,
  który bot wyśle — ziarno płatności buduje się teraz przed filtrem.

Golden master: przy S9 wybory i wyceny wybranych ruchów identyczne bit
w bit; ślad zawiera jeden zbudowany wariant convoke (najlepszy z dawnych)
zamiast listy kombinacji. Fixture zregenerowany po tej weryfikacji.
Przy S6 bez zmian.

## Otwarte

- K6 — do decyzji właściciela: ograniczone wewnętrzne przeszukiwanie wyceny
  bota (≤32 podzbiory atakujących, maski bloku ≤2^12 z zachłannym fallbackiem).
  To nie jest oferta ani walidacja, ale formalnie jest wyliczaniem.
- Okna darmowego rzutu dopasowują komendę do oferty po wymiarach
  jednoelementowych (tryb, stun, ofiara kosztu, payAlt, X); cele, podział
  i karty kosztu waliduje `castSpell`. Kombinacji nie ma, ale dopasowanie
  zostaje (L48).
- Osąd Q1/Q4 dla 10 kart Batch76.
- A5: jeśli kiedyś powstanie drugi producent `preserveTargetSlots`, najpierw
  test kreatora UI dla tego kształtu.
