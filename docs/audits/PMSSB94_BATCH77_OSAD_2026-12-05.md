# PMSSB-94 — Batch 77 (karty 686–696): osąd pro-playera, PRZED → PO

Plan: `docs/plans/PLAN_2026-12-05-pmssb94-batch77.md` (E8 roadmapy
`docs/plans/PLAN_2026-12-05-batch77-kart.md`). Korekta właściciela z PMSSB-93
obowiązuje: pełny MANUALNY osąd momentu/kontekstu, bez macierzy kontrastów i
bez triage remisów jako celu, bez B0. Bot: kryteria per element + jedna
kontrola legalności; zero porównywania kombinacji wariantów.

- Sonda: `tools/pmssb94-batch77-sonda.mjs` — 29 scen, REALNE lądy (płatność
  automatyczna jak w partii), oferty z `playerView(...).legalCommands`, każda
  oferta rzutu/aktywacji/land dropu wykonana na klonie, wybór bota wykonany na
  stanie. Parametr `params` (pokrętła ×0) przekazywany do bota.
- PRZED: `tools/pmssb94-batch77-przed.json` (commit `178d3fb`, przed pierwszą
  zmianą wyceny). PO: `tools/pmssb94-batch77-po.json`.
- Testy: `test/audyt-pmssb94-batch77.test.js` — 18 testów; RED na kodzie
  PRZED: 13/18 (5 zielonych to strażnicy anty-over-fix i decyzji OK).

Legenda T/C/S/K: T = moment/okno, C = cel/tryb, S = stan stołu/ręki/grobu,
K = koszt/okazja.

## Werdykty per scena

| Scena | Pytanie | PRZED | PO | T/C/S/K | Werdykt |
|---|---|---|---|---|---|
| DRW-01 | T3, w ręce tylko Drowner // Jungle | land drop tyłem 82 | bez zmian | T: land drop wcześnie; K: 7/6 za 7 nieosiągalny | OK |
| DRW-02 | ta sama tura, w ręce Forest | Forest 90 | bez zmian | K: MDFC zostaje czarem na później | OK |
| DRW-03 | 7 lądów + Eldrazi Spawn | rzut 72.91 z lądów, Spawn nietknięty, BRAK triggera {C} | Spawn → {C} 82.91, potem rzut 72.91; 2 Spawny na stole | K: −1 Spawn +2 Spawny i ten sam 7/6 | **F1 naprawiony** |
| DRW-04 | 7 lądów, bez źródła {C} | rzut 72.91 | bez zmian | anty-over-fix | OK |
| DRW-05 | 6 lądów + Spawn | Spawn → {C}, rzut | bez zmian | jedyna droga do rzutu | OK |
| TWP-01 | rywal 3 stwory, ja 1/1 | rzut 55 | bez zmian | S: wipe na korzyść, zwrot własnego | OK |
| TWP-02 | ja 3 stwory, rywal 1 | pass | bez zmian | S: wipe na moją niekorzyść | OK |
| TWP-03 | zwrot: Dawnhand vs Hill Giant | daw 49 = hg 49 | bez zmian (49/49, wybór daw) | S: brak Elfa w grobie — ETB Dawnhanda to dziś sam mill (wycena ujemna), dodatni payoff ETB = 0; remis uczciwy | OK (remis równoważny) |
| TWP-04 | zwrot: Inspiring Bard (ETB) vs Hill Giant | bard 49 = hg 49 (wybór z kolejności pola) | bard 63.5 > hg 49 | C: ponowny rzut znów daje ETB | **F5 naprawiony** |
| AIM-01 | groźny Zombie z rekursją | tryb 1 (exile) 104 | bez zmian | C: exile kasuje rekursję | OK |
| AIM-02 | brak Zombie, ręka rywala 5 | tryb 2 | bez zmian | | OK |
| AIM-03 | brak Zombie, ręka rywala 0 | pass | bez zmian | K: karta bez celu wartości | OK |
| GEA-01 | rzut w main 1 | rzut 70.2 | bez zmian | | OK |
| GEA-02 | Ogre 4/4 vs Hill Giant 5/5 z Brawler's Plate, luźny Wooden Stake | `attack[]` 0 = pass | atak 9; trigger → Plate 42 (Stake 32); Ogre 6/6 trample | T: trigger przed blokami; C: najlepszy sprzęt | **F6 naprawiony** |
| HRV-01 | stwór w ręce dopełnia coven | rzut stwora przed walką | bez zmian | T: przed walką | OK |
| HRV-02 | coven aktywny | atak Sentry | bez zmian | | OK |
| KAT-01 | Shock na Kathari, mam Spawn + {B} | regeneracja ofiarą tokena (30) | ta sama decyzja (8) | K: token 0/1 za 3/2 | OK (mniejszy margines, decyzja ta sama) |
| KAT-02 | jedyna ofiara Security Rhox / sama Kathari | regeneracja OFIARĄ SAMEJ KATHARI 23 | pass 0 (sac rhox −5, sac kat −7) | K: ofiara chronionego obiektu niczego nie ratuje; Rhox > Kathari | **F2 naprawiony** |
| KAT-03 | własna main, brak zagrożenia | pass | pass (sac tokena −20) | anty-over-fix | OK |
| BSP-01 | groźba 5/5, mam Spawn 0/1 | pass | bez zmian | polityka właściciela (Village Rites): koszt „sacrifice a creature" czaru tylko z własnego 1/1 — Spawn 0/1 odpada; bramki NIE luzujemy | N/A (polityka) |
| BSP-02 | rywal 1/1, ja tylko 3/3 | pass | bez zmian | | OK |
| TRN-01 | Transmogrant w grobie, moja main 1 | pass | pass (−4) | T: i tak wejdzie tapnięty — czekać | OK (anty-over-fix) |
| TRN-02 | end step rywala, 4 wolne lądy | pass (−2) | aktywacja 11 | T: instant-speed powrót tuż przed własnym untapem (CR 513.1, 502.3) | **F3 naprawiony** |
| OSC-01 | moja main, 7 lądów, stwór w ręce | rzut Hill Giant 66.6 | bez zmian | K: stwór zamiast dobierania | OK (patrz anomalia niżej) |
| OSC-02 | end step rywala, 7 wolnych lądów | dobranie 2 (17) | bez zmian | T: mana niewykorzystana inaczej | OK |
| DAW-01 | main 1, Elf w grobie | rzut 55.80 | bez zmian | | OK |
| DAW-04 | main 1, BEZ Elfa w grobie | rzut 55.80 (= jak z Elfem) | rzut 46.80 | S: drenaż warunkowy nie może być liczony bez Elfa | **F4b naprawiony** |
| DAW-02 | biblioteka 2, rywal 20 życia | pass (−∞) | bez zmian | K: mill 2 → przegrana dobieraniem (CR 704.5b) | OK (anty-over-fix) |
| DAW-03 | biblioteka 2, rywal 2 życia, Elf w grobie | pass (−∞) | rzut 78.30 | S: drenaż 2 kończy partię przy rozstrzyganiu ETB (CR 704.5a) zanim nadejdzie mój draw | **F4a naprawiony** |

## Findingi i poprawki (generyczne, ADR 0002)

Każda poprawka ma pokrętło w `src/controllers/heuristic-params.js` (domyślnie 1;
0 = zmierzona decyzja PRZED — testy ×0 w audycie).

- **F1 `colorlessCastRewardLeadOn`** — `colorlessCastRewardLead`: gdy rzut ma
  trigger „when you cast, if {C} was spent" (CR 601.2i, 603.4), a
  auto-płatność nie wyda {C}, bot najpierw aktywuje źródło {C} (mana ability
  z kosztem `sacrificeSelf`), o ile po aktywacji rzut nadal jest wykonalny.
  Kryterium per źródło, bez enumeracji płatności.
- **F2 `regenSacrificeSwapCapOn`** — regeneracja z kosztem „sacrifice a
  creature": wartość ochrony ograniczona stratą ofiary (`sacrificePermanentLoss`);
  ofiara samego chronionego obiektu = wartość ≤ 0 (regeneracja zastępuje
  zniszczenie, CR 701.19a — po ofierze nie ma czego chronić).
- **F3 `graveyardReturnLastingOn`** — zdolność z grobu, której jedynym efektem
  jest powrót „tapped" na pole (`graveyardSelfReturnOnly`), jest „trwała"
  jak mana-sink na koniec tury rywala (`isLastingManaAbility`), z wartością
  ciała (P/T + liczniki) i bez zwolnienia „combat"; we własnej main 1 nadal
  wycena ujemna (czekamy).
- **F4a `lethalDrainOverridesLibraryFloorOn`** — `etbAbilityLethalDrain` /
  `castWinsByEtbDrain`: jeśli ETB zabiera przeciwnikowi ≥ jego życie, weto
  pustej biblioteki (`libraryDrainVeto`) nie obowiązuje; dopuszczamy wyłącznie
  mill (dobranie z pustej biblioteki to inny wynik SBA).
- **F4b `subtypeGraveyardConditionOn`** — `effectConditionHolds` rozumie
  `subtypeCardInYourGraveyard` (karta, nie token, w grobie właściciela;
  podtyp albo changeling — linia typów z definicji karty, widok grobu M274
  niesie `cardId`). Pętla antycypowanego ETB pomija nogę, której warunek jest
  fałszywy. ⚠ Pominięcie dotyczy też innych warunków o znanym fałszu (np.
  delirium): golden master bitowo zgodny, pełne `npm test` zielone — brak
  skutków w zmierzonych partiach.
- **F5 `wipeSaveEtbWeight`** — `savedFromWipeValue`: do straty ciała dochodzi
  `max(0, etbEnterBonusValue)` — ta sama miara co przy rzucie (L41); ujemny ETB
  nie obniża, bo ponowny rzut jest dobrowolny.
- **F6 `attackStealEquipmentPumpOn`** — `teamAttackPump`: trigger ataku
  „gain control of target Equipment an opponent controls… attach it to this
  creature" (bez warunku) dodaje pompę NAJLEPSZEGO dostępnego sprzętu
  (`equipPumpOf`, ta sama miara co decyzja equipu); osłabienia dotychczasowego
  nosiciela nie modelujemy (zachowawczo, M429). Cel triggera wybiera osobna,
  istniejąca decyzja (Plate 42 > Stake 32).

## Anomalie i decyzje

- **OSC-01 (historyczna anomalia Security Rhox):** w pierwszej wersji sceny
  rzut Rhoxa nie był w ofertach (koszt alternatywny / kolor — scena zmieniona
  na Hill Giant przed POMIAREM PRZED). Pytanie pro-playera („stwór zamiast
  dobierania w main") pozostaje to samo; nie jest to finding bota.
- **BSP-01:** bramka ofiar 1/1 (polityka właściciela) świadomie nie
  poluzowana — pass jest zgodny z polityką, nie z „czystą" oceną.
- **TWP-03:** remis 49/49 jest równoważny (oba ciała 3/3, ETB Dawnhanda w tym
  stanie nie ma dodatniego payoffu) — nie fałszujemy go przewagą.

## Kontrola regresji

- Golden master (`tools/bot-scoring-snapshot.mjs`): wynik identyczny z fixture
  (bez `--write`).
- Pełne `npm test`: 11026 testów, 2 czerwone przy pierwszym przebiegu —
  CR-guard (numery 104.4a, 508.1m spoza tabeli → cytaty usunięte/zastąpione
  zweryfikowanymi 704.5a/704.5d/509.1) i M274 (bot czytał `isToken`,
  `ownerId`, `subtypes`, `keywords` z wpisu grobu, których widok nie niesie →
  F4b czyta definicję karty po `cardId`). Po poprawce 61/61 celowanych.
- Lustro `tools/pmssb94-batch77-lustro.mjs` (domyślne vs wszystkie 7 pokręteł
  na 0; 6 talii z kartami findingów × 2 seedy × obie strony):
  **12:12 / 24, 0 niedokończonych** (`tools/pmssb94-batch77-lustro.json`).
  Mała próba — nie dowód siły gry, tylko brak regresji partii.
- Żywy Tester (build PO): mirrodin-brg vs lorwyn s13 — koniec partii, 0
  detektorów, 0 niewycenionych. Dwa błędy NARZĘDZIA znalezione i naprawione
  od razu (`tools/table-tester/run-game.mjs`):
  1. kreator pozycyjny (Dead Ringers, „two target nonblack creatures"):
     „pierwszy wiersz każdej pozycji" wybierał dwa razy ten sam obiekt
     (CR 115.3) → 5 prób i przerwana partia. Teraz pierwszy wiersz o etykiecie
     niewybranej wcześniej. Po poprawce dominaria-ub vs zendikar-wu s7:
     300 kroków, 0 detektorów.
  2. kreator many ze źródłem z kosztem aktywacji (Mana Cylix): pętla po
     liczbie źródeł z pierwszego odczytu kończyła się przed krokiem płacenia
     {1} — 1210 anulowań do limitu czasu. Po poprawce alara vs ravnica-wur
     s11: koniec partii w 249 krokach, 0 detektorów.
- Pełne `npm test` po poprawkach: **11026/11026**; build 83 moduły /
  6256,7 kB.
- Tie-audit (`node tools/bot-tie-audit.mjs --gry=12 --json`, 144 partie,
  72 134 decyzje): 3531 remisów top, z tego 2725 no-op; akcyjne: 25
  rozróżnialnych / 719 równoważnych / 62 bez projekcji
  (`tools/pmssb94-batch77-tie-audit.json`). Żaden przykład nie dotyczy kart
  Batcha 77 (talie BENCH ich nie zawierają). Zgodnie z korektą właściciela
  (PMSSB-93) remisy NIE są triagowane jako cel tej pętli. Przy okazji
  naprawiony błąd narzędzia: `process.exit` zaraz po `console.log` do potoku
  ucinał JSON na 128 KB (plik 131073 B, niepoprawny JSON) — wyjście po
  opróżnieniu bufora.
- Szybki benchmark (672 mecze) PO: heuristic 89,4% ogółem, 80,7% vs aggro,
  98,2% vs random — **identycznie co do meczu** z tym samym benchmarkiem na
  `178d3fb` (PRZED, osobny worktree). Talie BENCH nie zawierają kart z
  findingów, więc brak zmiany jest oczekiwany; benchmark nie jest dowodem
  poprawy.
