# Przekazanie projektu — 2026-12-19, PR #199 (audyt PR #197 + naprawy + pętla jakości)

## Co zrobiono

Sesja kontynuacji (ADR 0020): PR #199 na gałęzi `arena/aacb5060-mtg`,
audyt scalonego PR #197 PRZED kodowaniem, naprawy ustaleń u root cause
(jeden krok zielony = jeden commit, push natychmiast), domyślna pętla
jakości (ADR 0021) z otwartego tematu handoffu — GROZY tie-audytu.

| Etap | Commit | Zakres |
|---|---|---|
| E0 | `8452bd8` | roadmapa `docs/plans/PLAN_2026-12-19-audyt-pr197-i-petla-jakosci.md` PRZED kodem; PR #199 otwarty PRZED kodowaniem; baseline fast 11092/11092, build 6290.3 kB |
| E1 | `6d8ea75` | audyt PR #197 (`docs/audits/AUDYT_PR197_2026-12-19.md`): 10/10 kart vs Oracle 1:1, 4 piny RED→GREEN mutacyjnie, generyczność czysta; ustalenia W1 (L21/ADR 0017) + W2 |
| E2 | `49dd02b` (W1), `82a8187` (W2) | W1: projekcja widoku przez `effectiveSubtypesOnBattlefield` + forwarding `state` w 5 czytelnikach + `basicLandTypeCount(state)` + strażnik call-site'ów (3 testy, mutacja RED); W2: martwy parametr `words`; fast 11096/11096 |
| E3 | `6b0776a` (A), `dd93d12` (B) | GROZY tie-audit `resolve_trigger_target=6` → 0: (A) `untapTargetValue` base `8+2·moc` → `6+2·moc+twardość` (waluta 2P+T, pin K/8 = 12 nietknięty), (B) `damageTargetValue` własny cel: lethal-own −90−30−value, nieletalny −90−value; 7 pinów RED→GREEN z mutacjami; L181 pin F/4 −90→−123; fast 11103/11103 |
| E4 | ten commit | handoff, PROJECT_HISTORY, podsumowanie planu, aktualizacja opisu PR #199 |

Fala uwag właściciela z testów (dopisana 2026-12-19, wieczorem):

| Etap | Commit | Zakres |
|---|---|---|
| E5 | `c382c00` | zamknięcie tematu Hobble (PLS) na oświadczenie właściciela — nota w §PMSSB-96, PROJECT_HISTORY, opis PR #199 |
| D-E0 | `96d6a3a` | roadmapa `docs/plans/PLAN_2026-12-19-mana-autotap-minimum.md` (uwaga D: auto-tap przepłaca many) |
| D-E1 | `fc3db3a` | planer `planMinimalTapOrder` (DP po sumach, kryteria: min. suma + kolejność preferencji) w fazie SUMY `spendMana`; 5 pinów D1–D5 z mutacją planera; fast 11108/11108 |
| D-E2 | `579146f` | §PMSSB-97 + handoff + PROJECT_HISTORY + opis PR #199 |
| E-E0 | `7e0a663` | roadmapa `docs/plans/PLAN_2026-12-19-uwaga-e-severed-strands-panel.md` (uwaga E: Severed Strands ×4 w panelu) |
| E-E1 | `16beaf5` | strip `sacrificeTargetId` z `roleAnnouncement` (render.js) — warianty kosztu poświęcenia w jednej grupie; 6 pinów E1–E6 z mutacją; fast 11114/11114 |
| E-E2 | `7979632` | §PMSSB-98 + handoff + PROJECT_HISTORY + opis PR #199 |
| F-E0 | `d731f3a` | roadmapa `docs/plans/PLAN_2026-12-19-uwaga-f-glaring-aegis-host.md` (uwaga F: Glaring Aegis na cudzym stworze) |
| F-E1 | `0d9c748` | guard `requiresTarget` w `auraIsHostile` (heuristic-bot.js) — ETB we własny cel triggera ≠ wrogość gospodarza; 5 pinów F1–F5 z mutacją; fast 11119/11119 |
| F-E2 | ten commit | §PMSSB-99 + handoff + PROJECT_HISTORY + opis PR #199 |

## Ustalenia audytu PR #197 (E1) — w skrócie

- **W1 (L21, ADR 0017 — naprawione w E2):** parametr `state` w
  `effectiveSubtypes(object, state)` (Batch 78/E4, CR 613.1d) nie docierał
  do wszystkich warstw: playerView (game-state.js) kopiował SUROWE
  `object.subtypes` — mierzone: Circle of the Moon Druid w turze kontrolera
  niósł druk `['Human','Elf','Druid']` zamiast `['Bear']` (efektywne P/T
  było już poprawne). Klasa siostzana: `typeGrant` (Unstable Frontier) i
  granty z załączników. Fix: projekcja widoku przez
  `effectiveSubtypesOnBattlefield` + forwarding `state` (manaColorsIgnoringCosts,
  colorsProducibleBySubtype, getSourceForObject, countLandsWithSubtype,
  entersUntappedOverride) + `basicLandTypeCount(battlefield, controllerId,
  state)`. **Nowy detektor:** `test/effective-subtypes-stan-czytelnicy.test.js`
  — każde wywołanie `effectiveSubtypes(` w `src/` podaje stan albo jest na
  liście wyjątków CR 611.3a z powodem (mutacja RED).
- **W2 (drobiazg, naprawione):** martwy 8. parametr `words` w `validateTargets`.

## Uwagi właściciela z testów (D — PMSSB-97, naprawione)

- **D1 (naprawione):** Nature's Embrace (grant 2 many na Forest) + 4 Swampy,
  rzut {4}{B} — auto-tap płacił 6 many (5 lądów) zamiast 5. Root cause:
  chciwa faza SUMY `spendMana` + źródła wielomandowe w ogonie (kontrakt M34).
  Fix: `planMinimalTapOrder` — minimalny zbiór lądów (DP) + planowana
  kolejność preferencji. Piny: `test/uwaga-d-autotap-minimum.test.js` (5,
  D1–D3 RED→GREEN, D4/D5 anty-overfix), mutacja planera potwierdzona.
- **D2 — ZAMKNIĘTE, NIE NAPRAWIAĆ:** log „Forest → BB” jest POPRAWNY
  (grant enchantmenta produkuje 2 dowolnego koloru).

## Uwaga E (PMSSB-98, naprawione)

- **Severed Strands ×4 w „Twoje działania”** (warianty kosztu poświęcenia
  rozbijane przez grupowanie po S6 — regresja integracji S6 × F1): fix =
  strip `sacrificeTargetId` z `roleAnnouncement` (wzorzec daru G/1); kreator
  „cel + poświęcenie” (M257-r5/C + F1) dostaje całą grupę. `payAltCost`
  świadomie bez zmian (pin S6 „różne koszty/ogłoszenia nie sklejają się”):
  Lash = wiersz kreatora ofiar + osobny wiersz „Zapłać {N}”. Piny:
  `test/uwaga-e-severed-strands-panel.test.js` (6, E1–E3 RED→GREEN,
  E4–E6 anty-overfix, mutacja stripu).

## Uwaga F (PMSSB-99, naprawione)

- **Glaring Aegis zakładana na kreaturę przeciwnika** (+1/+3 dla wroga):
  `auraIsHostile` liczyło typ efektu ETB bez adresata — `tap_permanent`
  z własnym celem triggera (`requiresTarget`) uderza w ten cel, nie w
  gospodarza. Fix: guard `requiresTarget` (klasa L50: adresat, nie typ);
  Capture Sphere / Spectral Prison / Chronic Flooding (M206) nietknięte.
  Piny: `test/uwaga-f-glaring-aegis-host.test.js` (5, F1/F2 RED→GREEN,
  F3–F5 anty-overfix, mutacja guarda). Świadomie: rider ETB tap bez
  wartości w wycenie przyjaznej (niedoszacowanie, nie celowanie).

## Uwaga G (PMSSB-100, naprawione)

- **Zgłoszenie (SUPERSEDED: pierwsza wersja „po atakujących, przed
  blokującymi" nie obowiązuje — liczy się druga, pełna deklaracja bloków)**:
  flash-aura +2/+2 (Feral Invocation, THS) jako sztuczka bojowa „dokładnie tak
  jak kreatury z Flash": (a) własne atakowanie PO blokach (lethal blokującemu /
  więcej obrażeń w twarz nieblokowanemu), (b) atak wroga PO atakujących
  i blokujących (lethal atakującemu moim blokującym), (c) fallback: faza
  końcowa tury wroga (darmowy czar z lądów, które zaraz się odtapują),
  (d) nie rzucać za wcześnie (np. Głównej 1).
- **Root cause:** reguła K = tylko kreatury z flash; M235 = tylko aury
  ochronne — pump-aura z flash bez ŻADNEJ reguły okna (pomiar: bot rzucał
  zawsze, we wszystkich 5 momentach).
- **Fix (`4aaa131`):** `flashAuraCastReady` (okna (a)/(b) = krok
  `combat_damage` + `combatTrickWindow` + M218/2 `pumpChangesOutcome`;
  fallback (c) = `end`/`cleanup` wroga; wyjątek many jak w K) + kara
  `P.flashAuraOffWindowPenalty` (120) poza oknem (schodzi POD pass). Klasa:
  też Silken Strength (flash +1/+2).
- **Piny:** `test/uwaga-g-feral-invocation-flash-aura.test.js` G1–G8
  (4 okna + 2 trzymania + M218/2 + klasa; RED przed fixem G4/G5/G7 →
  GREEN 8/8; mutacja bramki → RED). Bramki: fast 11127/11127,
  build 83/6301.2 kB RC=0. Uwaga: pin C/2 („zatap-*") skanuje też komentarze
  src — cytaty właściciela parafrazowane.
- **Świadomie poza zakresem:** `deckMechanicScore` (M218/3), aury wrogie
  (Capture Sphere — ścieżka F), main2 wroga (fallback literalnie „faza
  końcowa").
- **Plan:** `docs/plans/PLAN_2026-12-19-uwaga-g-feral-invocation-flash-aura.md` (`59c517d`).

## Rewolucja planów: SRW + Duskmourn (PMSSB-102, 2026-12-19)

- **Zlecenie:** 11 kart z Worków zmienia plan („obowiązkowy plan jako ostatnia
  kolumna”): quasi-plany TMNT/Marvel/Star Wars ROZEBRANE → nowy quasi-plan
  **Super Robot Wars Multiverse** (SRW — jak Wiedźmin/Star Wars, poza natywnym
  MtG; 9 kart) + Duskmourn (2 karty: Slithering Cryptid, Violent Urge).
- **Wdrożone (`c9c20a5`):** CSV `tools/collection-art-ids.csv` (11 wierszy) +
  `card-data.js` (11 pól `plan`) + piny sanity batchy 56/59/63/67/73/74/77-e1
  + tabela BATCH77 + `WOREK_DECKS` (SRW → worek-dziki, ADR 0023 §4; wpisy
  TMNT/Marvel/Star Wars usunięte — 0 kart) + regeneracja `decks/*.txt`
  (`generate-plan-decks.mjs`) + liczniki worków w README (piny M203/7, A47).
- **Bilans worków (nielandowe):** dziki 22, legend 22, mroczny 20, baśnie 26 —
  wszystkie ≥ 15. SRW (9 < 15) awansuje automatycznie (M181) po dodaniu kart.
- **Bramka:** `run-tests.mjs all` 11407/11407 RC=0.
- **Plan:** `docs/plans/PLAN_2026-12-19-plany-srw-przypisanie-11-kart.md` (`30031c8`).
- **UWAGA (2026-12-19, wieczorem — PMSSB-103):** worki USUNIĘTE; powyższy bilans
  worków i mapa `WOREK_DECKS` są już nieaktualne. SRW (9 kart) i pozostałe plany
  poniżej progu czekają POZA taliami — patrz sekcja niżej.

## Rewolucja worków: koniec worków, próg 15 kart (PMSSB-103, 2026-12-19)

- **Zlecenie (cytat):** „Te worki dziki/mroczny itd. to w sumie jest już
  obsolete… karty z planów, które nie osiągnęły progu 15 kart niech sobie leżą
  z boku i czekają na przekroczenie progu. Nie musisz z nich robić talii.
  Przebuduj proszę skrypt deck builder i usuń te worki. Taliami niech będą
  tylko te, które łapią się do limitów.”
- **Decyzja (ADR 0033, `1f1fe7e`):** talie wyłącznie dla planów ≥ 15
  wspieranych kart nielandowych (split ≥30 zostaje, ADR 0024); plan poniżej
  progu = karty w katalogu, w ŻADNEJ talii; próg daje talię automatycznie
  (M181); raport `waitingPlans` = widoczny ślad czekania.
- **Wdrożone (E1, `6c054d8`):** generator bez `WOREK_DECKS`/`WOREK_NAMES`;
  `decks/` = 28 talii planowych (worki skasowane); czekają: Kamigawa 14,
  Arcavios 13, Thunder Junction 13, Bloomburrow 12, Duskmourn 11, Amonkhet 9,
  New Capenna 9, SRW 9. Piny/„talii planu albo żadnej": m181, E7/2, batch70
  E4/sanity, batch74 L84, repo-decks M178/M33, batch47 curate-stx, batch77-e1
  Oscorp, transpozycja, A55, budget-probki, f22 (AUDIT_PAIRS 12 par przepięte;
  nakładanie na BENCH_DECKS 3→5 świadomie), remisy (dominaria-ub|final-fantasy),
  a47. Regresja L48 (mirror 3035) w snapshotach `test/fixtures/decks/`
  (pmssb66-mirror-3035/-legend; `mirrorEval`+`deckFiles`). README +
  `decks/README.md` nowe zasady; TESTER_STOLU żywe przykłady. `pmssb79`/
  `pmssb93-*` zostają archiwalnie z historycznymi parami pomiarów.
- **Bramka:** `run-tests.mjs all` 11403/11403 RC=0.
- **Plan:** `docs/plans/PLAN_2026-12-19-usuniecie-workow.md` (`1f1fe7e`).

## Usunięcie golden-mastera (PMSSB-101, decyzja właściciela, 2026-12-19)

- **Zlecenie (cytat):** „od 6b0776a jest tam czerwony fail CI… jeśli to jest
  przyczyna wynikająca z błędnego seeda albo jakichś bezsensownych odwołań do
  golden standard to usunąć tego typu testy slow bo one nic nie wnoszą poza
  zjadaniem tokenów."
- **Diagnoza:** CI = `node tools/run-tests.mjs all`; lokalne `npm test` = fast
  (pomija `slow`) — fail niewidoczny lokalnie. 2 faily = golden-master
  bit-w-bit (`test/bot-scoring-snapshot.test.js`): hash obejmował wyceny
  wariantów NIEWYBRANYCH — decyzje 463/463 i scoreSum IDENTYCZNE, hash inny.
  Seedy stałe — NIE błąd seeda. Przyczona = bezsensowne odwołania do golden
  standard (10+ przemrożeń w rejestrze, ceremonia przy każdej zmianie wycen).
- **Usunięte (`b8bf988`):** test + `test/fixtures/bot-scoring-snapshot.json`
  + `tools/bot-scoring-snapshot.mjs` + wpis `slow` + wzmianki żywe
  (AGENTS.md, bot-params.test.js). **Nietknięte:** `bot-benchmark.test.js`
  (progi jakości), audyty behawioralne, muzeum docs/.
- **Bramka:** `run-tests.mjs all` 11407/11407 RC=0 (przed: 11409 + 2 fail).
- **Plan:** `docs/plans/PLAN_2026-12-19-usuniecie-golden-mastera.md` (`d822ad3`).

## Pętla jakości (E3) — GROZY tie-audit → BRAK

Pomiar: `node tools/bot-tie-audit.mjs --gry=2 --kind=trigger_target`.
PRZED: 6 rozróżnialnych (dane różne, punkty równe). PO: 0 rozróżnialnych,
6 równoważnych (uczciwych) zostaje; decided 27→33. Root cause'y i piny —
w commitach `6b0776a`/`dd93d12` oraz `test/audyt-pr199-grozy-remisow.test.js`
(7 testów A1–A4/B1–B3, obie mutacje RED→GREEN).

## Otwarte tematy do przejęcia (kolejność propozycji)

1. **PMSSB-60 (floored-valuation)** — archiwalny temat z handoffu 2026-12-18:
   „wycena z podłogą" — wymiar do zbadania tie-audytem/katalogiem decyzji.
2. **Archiwalia:** TWP-03, K6, Q1/Q4, A5 (jak w handoffie 2026-12-18 —
   zamknięte z uzasadnieniem lub wznowione, do decyzji).
3. Odznaka CR (ADR 0022/0030): polowanie na niezgodności innymi ścieżkami
   niż poprzednia sesja (np. rulingi vs silnik dla starszych kart kolekcji).
4. Kontynuacja pętli jakości: kolejne kind tie-audytu (`cast_spell` — 13
   remisów „bez danych" historycznie; dziś pewnie mniej), `play_land`.

## Zamknięte — nie wracać

- **Hobble (PLS)** — ZAMKNIĘTE 2026-12-19 (oświadczenie właściciela): druk
  warunkowy („can't block if it's black") jest zakodowany POPRAWNIE,
  właściciel nie doczytał druku. Nie ma żadnej decyzji do podjęcia —
  danych NIE zmieniamy, temat nie wraca.

- **Uwaga D2 (log „Forest → BB”) — ZAMKNIĘTE 2026-12-19 (oświadczenie
  właściciela):** grant enchantmenta Nature's Embrace produkuje 2 dowolnego
  koloru — log poprawny. Nie „naprawiać” loga ani zachowania.

## Czego NIE robić / na co uważać

- **Nie mergować PR #199** — owner scala (ADR 0020 D). Gałąź sesyjna.
- `/tmp` NIE jest przetrzymywane między snapshotami — kopie mutacji trzymać
  w `.arena/` albo odtwarzać z HEAD (`git show <sha>:<plik>`).
- `edit_file` z polskimi znakami może je uszkodzić — poprawki przez
  `python3`/`write_file`.
- Piny liczbowe wycen bota są DOKŁADNE (`assert.equal`) — zmiana formuły
  wymaga uzasadnienia L181 + aktualizacji pinu (wzorzec F/4 w tym commicie).
- `addObject` destrukturyzuje tylko znane pola (`tapped` ginie!) — stan
  nakładać PO przez `state.objects.set(id, Object.freeze({...}))`
  (wzorzec `put` w testach zgloszenie-f/audyt-pr199).

## Bramy końcowe sesji

fast 11119/11119 GREEN (log `.arena/test-f.log`, +5 pinów F), build 83 moduły /
6298.5 kB RC=0, tie-audit `--gry=2 --kind=trigger_target`: GROZY brak
(`.arena/tie-audit-po-b.log`), golden master bez dryfu (planer dla źródeł
1-mandowych = stare zachowanie). Pełny B0 NIE wykonywany (ADR 0018 — tylko
na polecenie właściciela).
