# Batch 77 — kolekcja właściciela 686–696 (11 wpisów = 10 kart taliowalnych + tył MDFC)

Sesja `arena/8648b592-mtg`, PR #195 (1 sesja = 1 PR). Zlecenie właściciela
2026-12-05: przeczytać dokumentację, przestudiować historię ostatnich
batchy (co zrobiono dobrze, czego brakowało i co audytor musiał dorobić),
przygotować precyzyjną roadmapę, potem wykonywać ją **powoli, punkt po
punkcie**, odhaczając i commitując po każdym etapie.

Źródła reguł i rulingów: [`docs/audits/BATCH77_ZRODLA_REGUL_2026-12-05.md`](../audits/BATCH77_ZRODLA_REGUL_2026-12-05.md).
Status etapów: `[ ]` do zrobienia, `[x]` zrobione (z hashem commita),
`[~]` w toku. Ten plik jest aktualizowany w każdym commicie etapu.

## 0. Lista właściciela (Plan WIĄŻĄCY — kopiowany 1:1 do pola `plan`)

| Art | Nazwa | Set | Plan | id w katalogu |
|---|---|---|---|---|
| 686ECL | Dawnhand Eulogist | ECL | Lorwyn | `dawnhand-eulogist` |
| 687MH3 | Drowner of Truth | MH3 | Zendikar | `drowner-of-truth` (front MDFC) |
| 688MH3 | Drowned Jungle | MH3 | Zendikar | `drowned-jungle` (tył MDFC, `status: 'back'`) |
| 689SOM | Ogre Geargrabber | SOM | Mirrodin | `ogre-geargrabber` |
| 690ALA | Skeletal Kathari | ALA | Alara | `skeletal-kathari` |
| 691BFZ | Bone Splinters | BFZ | Zendikar | `bone-splinters-bfz` (drugi druk; ALA = `bone-splinters`, art 136, Alara) |
| 692SPM | Oscorp Research Team | SPM | Marvel | `oscorp-research-team` |
| 693MH3 | Retrofitted Transmogrant | MH3 | Dominaria | `retrofitted-transmogrant` |
| 694VOW | Aim for the Head | VOW | Innistrad | `aim-for-the-head` |
| 695TDC | Time Wipe | TDC | Ravnica | `time-wipe` |
| 696MID | Harvesttide Sentry | MID | Innistrad | `harvesttide-sentry` |

Zweryfikowane na Scryfallu: Drowner of Truth // Drowned Jungle to
`layout: modal_dfc` (MH3 #253) — jedna karta, dwie twarze; tył **nie**
trafia do talii osobno (jak Bladewheel Chariot), ale w odróżnieniu od TDFC
tył MDFC jest **grywalny z ręki jako ląd** (CR 712.9). Numer w kolejnych
batchach: **Batch 77**, pętla **PMSSB-94** (PMSSB-93 = Batch 76),
kamień milowy **M469**.

## 1. Wnioski z historii (co audytor musiał dorabiać) → obowiązkowe kontrole

Przeczytane: `AGENTS.md`, `HOW_TO_ADD_CARD.md`, ADR 0002/0010/0014/0022/0023/
0028/0029/0030, `docs/PMSSB.md` (§„Czym PMSSB JEST i czym NIE jest",
procedura, rejestr), plany batchy 73–76, audyty PR185/PR190/PR192/PR193
(+ korekta osądu Batch 76), `BATCH75_WNIOSKI_DLA_BATCH76`, historia
w `PROJECT_HISTORY.md`.

| # | Co zawiodło wcześniej (źródło) | Kontrola w tym batchu |
|---|---|---|
| H1 | Wynaleziony klucz deskryptora, którego silnik nie czyta (F-5 `toEachOpponent`, F-3 `qualifier` celu — Batch 73) | Każdy NOWY klucz ma czytelnika w silniku i test z mutacją „usuń czytelnika → RED". Grep każdego klucza w `src/engine` przed commitem. |
| H2 | Warunek zapisany, nikt go nie ewaluuje (F-1 Threshold, F-2 `equipped`) | Każdy warunek: test pozytywny + kontrola ujemna (warunek fałszywy → brak efektu). |
| H3 | Pole katalogu nie dociera do obiektu gry (F-7 `ward` tylko z fallbacku) | Testy przez `createCardDeck`/`installDeck` (ścieżka produktu), nie tylko `addObject`; nowe pola → `gameObjectDataOf` + jawna lista w `installDeck` (strażnik m379). |
| H4 | Snapshoty bez `rulings` (F-18) | Zrobione w E0: 10/10 snapshotów z `rulings` + `rulingsSource`. |
| H5 | Brak testów zgodności z Oracle (F-11; 6/7 mutacji przeżyło) | `test/real-cards-batch77-*.test.js`: dla każdej karty scenariusz legalny + nielegalny przez `playerView`/`execute`, rulingi jako piny. |
| H6 | PMSSB jako inwentarz wycen zamiast osądu momentu rzutu (PMSSB-92, wnioski B75) | Etap E8: osąd pro-playera T/C/S/K dla KAŻDEJ z 11 pozycji, pomiar PRZED zapisany w repo PRZED pierwszą zmianą wyceny, fixture'y sprawdzone ofertami silnika, etykiety scen zgodne ze stanem. |
| H7 | Enumeracja kombinacji w ofertach (Flames/Pinecone, Batch 76) | Zasada właściciela: wybory jako deskryptory (`targetChoice`/`discardChoice`/`sacrificeChoice`…), bot buduje JEDEN wybór kryterium per element + jedna kontrola legalności. Nowe decyzje (Time Wipe, Aim for the Head) od razu w tej formie. |
| H8 | Nadmierny zakaz / weto w bocie (Reflexes, `combatTrickCastVeto` wycofane) | Anty-over-fix M429 w każdej poprawce PMSSB: najsłabszy realny wariant = dawna wartość, nowe wymiary to dopłaty/kary, nie zakazy legalnych zagrań. |
| H9 | Brak wpisów w `ENGINE_MILESTONES`/rejestrze PMSSB (F-16; Batch 76 nie ma M-wpisu ani wiersza PMSSB-93) | E9: M469 + wiersz rejestru PMSSB-94; dopisać brakujący wiersz PMSSB-93 (Batch 76) z uczciwym statusem. |
| H10 | Surowy slug na kaflu (Blitz, `DYNAMIC_AMOUNT_NOUNS`) | Etykieta PL w `render.js` dla każdego nowego efektu/warunku/zdarzenia; strażnik `surowy-slug-kafel-katalog` musi przejść dla nowych kart. |
| H11 | Nowe numery CR bez regeneracji tabeli (korekta bramy PR190) | Po każdym etapie z nowymi cytatami: `node tools/cr-numery.mjs --zapisz --cr .arena/cr.txt` i ponowny fast. |
| H12 | Karta `supported` bez talii łamie odległe strażniki (M109) / migracje talii zostawiają martwe nazwy (F-22) | Karta wchodzi do katalogu RAZEM z wierszem CSV i regeneracją `generate-plan-decks.mjs`; `git diff decks/` przejrzany; przy migracji talii grep starych nazw w `tools/` i `test/`. |
| H13 | Golden-master regenerowany bez analizy; benchmark BENCH-talii | Bez ślepej regeneracji; jeśli zmieni się talia BENCH → quick benchmark obowiązkowy i opis przyczyny. |
| H14 | `describeGameEventRaw`/etykiety logu dla nowych zdarzeń | Krok 4b w każdym etapie z nowym zdarzeniem. |
| H15 | Bot bez wyceny nowego efektu (strażnik `bot-targeted-effect-valuation-guard`) | Wycena albo jawny wpis `REVIEWED_UNVALUED` z uzasadnieniem — w etapie mechaniki, nie „po fakcie". |
| H16 | Mieszane bramy (zmiana src w trakcie pełnego biegu) | Bramy na nieruchomym drzewie; po edycji src — restart biegu. Logi ciche do `.arena/*.log`. |
| H17 | Fikcyjna kompletność („100% CR", „DONE") | Raport tylko z liczbami, mianownikami i jawnymi granicami; bez gwarancji poza dowodem. |

Utrwalone ograniczenia właściciela: plan nie podlega dyskusji; 100% Oracle
(ADR 0022, `limitations` tylko token / tył DFC / brak strefy dowodzenia);
zero wyjątków po nazwie karty (ADR 0002); talie wyłącznie generatorem;
rulingi obowiązkowe; PMSSB obowiązkowe dla nowych mechanik; bez force-push,
przed pushem `git fetch` + porównanie `HEAD..FETCH_HEAD`; bez pełnego B0;
1 sesja = 1 PR; błędy znalezione po drodze naprawiane od razu, chirurgicznie.

## 2. Inwentarz kart — Oracle, potrzebne mechaniki, ryzyka

Kod sprawdzony grepem 2026-12-05 (wskazówki, nie dowód kompletności).

1. **Oscorp Research Team** (SPM) `{3}{U}` 1/5 Human Scientist — „{6}{U}:
   Draw two cards." Istniejące: aktywowana z kosztem many + `draw_cards`.
   Ryzyko: tylko bot (moment aktywacji — koniec tury rywala vs rozwój).
2. **Bone Splinters** (BFZ) `{B}` sorcery — drugi druk istniejącej karty
   (dodatkowy koszt ofiary stwora, destroy target creature). Kopia
   deskryptora z ALA, własny art/plan/obraz. Ryzyko: pin M197/K3 (plany
   druków), `zgloszenie-a-druk-karty-z-arkusza`.
3. **Skeletal Kathari** (ALA) `{4}{B}` 3/2 flying — „{B}, Sacrifice a
   creature: Regenerate this creature." Istniejące: tarcze regeneracji
   (CR 701.19a), koszt `sacrificeCreature` (źródło dozwolone bez
   `another` — audyt PR190). Ruling: poświęcenie samego siebie jest legalne,
   ale nie regeneruje. Ryzyko: tarcza na obiekcie, którego już nie ma;
   bot nie może karmić regeneracji samym sobą/cennym stworem.
4. **Retrofitted Transmogrant** (MH3) `{B}` 1/1 Artifact Creature — Zombie —
   „{3}{B}: Return this card from your graveyard to the battlefield tapped
   with two +1/+1 counters on it." Istniejące: `fromGraveyard` +
   `return_to_battlefield_tapped` (Reassembling Skeleton). Brak: liczniki
   wejścia w tym efekcie (`counters`). Timing: instant (brak restrykcji).
5. **Dawnhand Eulogist** (ECL) `{3}{B}` 3/3 Elf Warlock, menace — ETB:
   „mill three cards. Then if there is an Elf card in your graveyard, each
   opponent loses 2 life and you gain 2 life." Istniejące: `mill_cards`,
   `lose_life scope each_opponent`, `gain_life`, warunek TRIGGERA
   `subtypeCardInYourGraveyard` (Creakwood). Brak: ten sam warunek na
   poziomie EFEKTU, czytany po millu (CR 608.2c — to nie intervening-if).
   **Znalezisko do naprawy po drodze:** predykat Creakwood porównuje surowe
   `card.subtypes`, więc karta z changelingiem w grobie nie liczy się jako
   „Elf card" (CR 702.73a „works everywhere"); w repo istnieje
   `hasCreatureType` (changeling) — wspólny predykat dla obu ścieżek (L41).
6. **Harvesttide Sentry** (MID) `{1}{G}` 3/1 — Coven: na początku walki
   w mojej turze, jeśli kontroluję ≥3 stwory o różnych mocach, „this
   creature can't be blocked by creatures with power 2 or less this turn."
   Istniejące: trigger `beginning_of_combat` + `distinctCreaturePowersAtLeast`
   (Candlegrove Witch), statyczne `cantBeBlockedByPower` (Rust-Shield).
   Brak: CZASOWY próg mocy blokera (do końca tury) czytany w
   `attackerBlockPowerRestriction` (z której korzysta też PlayerView/bot).
7. **Aim for the Head** (VOW) `{2}{B}` sorcery — „Choose one — • Exile target
   Zombie. • Target opponent exiles two cards from their hand." Istniejące:
   modal z `modeIndex`, cele z podtypem. Do sprawdzenia: czy cel „Zombie"
   obejmuje changeling i niestworowe permanenty z typem stwora (CR 205.3m).
   Brak: efekt „gracz wygnuje N kart z WŁASNEJ ręki według własnego wyboru"
   (to NIE jest discard — bez triggerów odrzucenia/madness); ruling: przy
   jednej karcie wygnuje ją. Decyzja jako deskryptor wyboru (H7).
8. **Time Wipe** (TDC) `{2}{W}{W}{U}` sorcery — „Return a creature you
   control to its owner's hand, then destroy all creatures." Brak: wybór
   przy rozstrzyganiu (bez celu) stwora, którego kontroluję → ręka
   WŁAŚCICIELA, potem `destroy_all` stworów; ruling: brak akcji pomiędzy;
   bez stworów — samo zniszczenie. Decyzja jako deskryptor (H7); bot wybiera
   per element (najcenniejszy własny stwór), bez enumeracji.
9. **Ogre Geargrabber** (SOM) `{4}{R}{R}` 4/4 — „Whenever this creature
   attacks, gain control of target Equipment an opponent controls until end
   of turn. Attach it to this creature. When you lose control of that
   Equipment, unattach it." Istniejące: `gain_control_until_end_of_turn`
   (tylko stwory, na sztywno untap+haste — Awaken the Sleeper), powrót
   kontroli w cleanup, `attachments.js`, triggery w cleanup (M359,
   CR 514.3a). Brak: wariant dla niestworowego permanentu bez untap/haste,
   cel „Equipment an opponent controls", dołączenie do źródła, opóźniony
   trigger „gdy stracisz kontrolę — odczep" (każdy powód utraty, raz).
   Rulingi: brak możliwości dołączenia nie cofa przejęcia; „whenever
   equipped creature attacks" sprzętu się nie odpala.
10. **Drowner of Truth // Drowned Jungle** (MH3, MDFC). Front: `{5}{G/U}{G/U}`
    7/6 Eldrazi, Devoid; „When you cast this spell, if {C} was spent to cast
    it, create two 0/1 colorless Eldrazi Spawn creature tokens with
    'Sacrifice this token: Add {C}.'" Tył: Land, „This land enters tapped.
    {T}: Add {G} or {U}." **Silnik nie zna MDFC** (grep `modal_dfc`/`mdfc`
    pusty); zna TDFC (`transformTo` + wpis tyłu `status: 'back'`).
    Brak: (a) zagranie karty z ręki jako ląd tyłem (CR 712.9, 305.2 — land
    drop), obiekt na polu ma cechy tyłu (712.6e), poza polem/stosem cechy
    frontu (712.6a — grób, ręka, biblioteka; MV w ręce = 7); (b) trigger
    „when you cast this spell" działający ze stosu (CR 601.2i, 113.6k) +
    intervening-if „{C} was spent" (603.4; `manaColorsSpent` istnieje,
    trzeba sprawdzić zapis jednostek {C}); ruling: trigger rozstrzyga się
    nawet, gdy czar zostanie skontrowany. Istniejące: hybryda w kosztach,
    token Spawn, devoid jako dane (`colors: []`). Ryzyko: generator talii
    (bezbarwny front z hybrydą GU, ląd na tyle — jak liczony do lądów),
    UI ręki (dwie akcje jednej karty), bot (land vs czar — PMSSB).

## 3. Etapy — kolejność commitów i kryteria ukończenia

Każdy etap kartowy = definicja(e) + `MANA_COSTS` + wiersz(e)
`tools/collection-art-ids.csv` + regeneracja talii generatorem + usunięcie
id ze `SNAPSHOTY_BATCH70_W_TOKU` (`test/druki-druga-strona-i-uuid-obrazu.test.js`)
+ testy batcha. **Bramka etapu:** testy celowane RED→GREEN (z RED zapisanym
w opisie), `npm test` (cichy log `.arena/`), `npm run build`, przy nowych
cytatach CR regeneracja tabeli; `git fetch` + `HEAD..FETCH_HEAD`, commit,
push, odhaczenie w tym pliku. Bez zmian src w trakcie bramy (H16).

### E0 — Dane i roadmapa (bez kodu) `[x]`
- [x] 10 snapshotów `docs/cards/scryfall-*.json` z `set=` + rulingi (0/12/4/1/2/0/0/1/2/6).
- [x] Źródła reguł `docs/audits/BATCH77_ZRODLA_REGUL_2026-12-05.md` (CR dosłownie, SHA mirroru).
- [x] 10 id dopisanych do list „w toku" TRZECH równoległych strażników: D/14 (`druki-druga-strona-i-uuid-obrazu`), OW/6 (`obiekty-wsparcia-poza-rejestrem`), `OSIEROCONE_SNAPSHOTY` + licznik plików 682→692 (`audyt-katalog-dane-vs-snapshoty`; pary bez zmian = 681). Pierwszy pełny `npm test` wykazał 2 czerwone (OW/6, licznik) — lista strażników uzupełniona, nie osłabiona.
- [x] Ten plan; commit + push; aktualizacja body PR #195.
- Kryterium: `npm test` zielony z dopisaną listą w toku; zero zmian `src/`.

### E1 — Karty na istniejących mechanikach: Oscorp Research Team, Bone Splinters (BFZ), Skeletal Kathari `[x]`
- Definicje, koszty, CSV 692/691/690, generator.
- Testy (`test/real-cards-batch77-e1.test.js`): Oscorp — oferta tylko przy
  7 manie z {U}, dobór 2 po rozstrzygnięciu, brak oferty przy 6; Bone
  Splinters BFZ — brak oferty bez stwora do poświęcenia, ofiara jako koszt
  (CR 601.2h), kontra nie zwraca ofiary, deskryptor identyczny z ALA
  (jedno źródło reguły), plan Zendikar vs Alara (M197/K3); Kathari —
  flying, aktywacja {B}+ofiara tworzy tarczę, destroy → tap + zdjęte
  obrażenia + usunięcie z walki (701.19a), ofiara SIEBIE legalna i nie
  regeneruje (ruling), tarcza wygasa w cleanup.
- Kryterium: 3 karty `supported`, `limitations: []`, w taliach z generatora.
- [x] Definicje + `MANA_COSTS` + CSV 692/691/690 + generator.
- [x] **Migracja talii (H12, ADR 0024):** drugi czarny druk planu Zendikar
  (obok Kozilek's Translator) dopisał B do sufiksu strony — generator
  przemianował `zendikar-rg` → `zendikar-brg` (26 kart: 17 + 9 lądów).
  Martwa nazwa usunięta z `real-cards-batch25/26` (listy talii),
  `zgloszenie-d-pipy-zdolnosci-podzial` (strona BRG, licznik planu 32→33,
  pin „stara nazwa nie wraca") i README (tabela talii, liczba kart 682).
  Komentarze historyczne (`heuristic-bot.js`, zgłoszenie Roiling Regrowth)
  zostają — opisują stan z daty zgłoszenia. Druk ALA w talii Alara dostał
  dopisek `(ALA)` (duplikat nazwy w katalogu — konwencja Curate).
- [x] Testy `test/real-cards-batch77-e1.test.js` (8): dane vs snapshot,
  Oscorp (6 many / 7 bez {U} / 7 z {U}, stos, bez tapu), Bone Splinters BFZ
  (deskryptor = ALA, brak oferty bez stwora, ofiara jako koszt mimo
  zniknięcia celu), Kathari (scena dwustronna: Bone Splinters rywala vs
  regeneracja z ofiarą — tap, zostaje na polu; kandydaci ofiary łącznie
  z samym sobą; ofiara samego siebie → grób, brak tarczy; pip {B}).
  **Mutacje 6/6 zabite** (Oscorp koszt 6, draw 1; Kathari `another`,
  bez regeneracji, bez flying; BFZ bez kosztu ofiary).
- [x] Naprawa po drodze (strażnik, nie silnik): komunikat licznika par
  w `audyt-katalog-dane-vs-snapshoty` liczył różnicę od nieaktualnego 671
  („-13 snapshotów") — oczekiwanie w jednej stałej.

### E2 — Małe rozszerzenia deskryptorów: Retrofitted Transmogrant, Dawnhand Eulogist, Harvesttide Sentry `[x]`
- Transmogrant: `return_to_battlefield_tapped` + `counters` (czytelnik
  w silniku, H1); powrót tylko z grobu właściciela, tapnięty, dwa +1/+1,
  nowy obiekt (400.7), instant-speed, choroba summoningowa.
- Dawnhand: warunek efektu `subtypeCardInYourGraveyard` czytany przy
  rozstrzyganiu PO millu (608.2c) — wspólny predykat z warunkiem triggera,
  oparty o `hasCreatureType` (changeling, 702.73a). **Najpierw RED** na
  Creakwood z changelingiem w grobie (naprawa po drodze), potem Dawnhand:
  Elf zmielony tym samym ETB liczy się; bez Elfa brak drenażu; menace.
- Harvesttide: czasowy próg mocy blokera do końca tury (np. pole na
  obiekcie z numerem tury, wzorzec `cantBeBlockedUntilTurn`) czytany
  w `attackerBlockPowerRestriction`; coven sprawdzany przy wyzwoleniu
  i rozstrzyganiu (603.4); po rozstrzygnięciu utrata coven nie znosi
  ograniczenia; ograniczenie tylko przy deklaracji blokerów (509.1b);
  wygasa w cleanup.
- Krok 4b: zdarzenia + `describeGameEventRaw`, etykiety PL, wycena bota /
  `REVIEWED_UNVALUED`, pola obiektu gry.
- [x] **Naprawa po drodze (RED→GREEN):** warunek triggera
  `subtypeCardInYourGraveyard` (Creakwood Safewright) czytał surowe
  `card.subtypes` — Changeling Berserker w grobie nie był „Elf card"
  (CR 702.73a). RED `3 !== 2`; wspólny predykat
  `hasCreatureTypeCardInGraveyard` (`permanents.js`, przez
  `hasCreatureType`; „your graveyard" = właściciel karty, tylko karty)
  dla triggera i nowego warunku EFEKTU.
- [x] Dawnhand: `effect.condition.subtypeCardInYourGraveyard` w drabinie
  warunków efektu (`effects.js`, CR 608.2c — po millu, nie intervening-if).
- [x] Transmogrant: `return_to_battlefield_tapped.counters` — czytelnik
  w silniku (liczniki na NOWYM obiekcie po `applyEnterCounters`).
- [x] Harvesttide: efekt `cant_be_blocked_by_power_this_turn` (pole obiektu
  `cantBeBlockedByPowerUntil {maxPower, untilTurn}`, reset przy zmianie
  strefy w `objects.js` + fabryka `identity.js`; odcisk automatycznie przez
  `...rest` — strażnik B2). Odczyt w `attackerBlockPowerRestriction`
  (walidacja bloków + pula + widok gracza → bot/kafel).
- [x] **Naprawa po drodze:** `attackerBlockPowerRestriction` zwracała
  PIERWSZE znalezione źródło progu — przy kilku źródłach (statyka, sprzęt,
  efekt czasowy) obowiązuje NAJWYŻSZY (CR 509.1b). Pin z Arlinn's Wolf.
- [x] **Naprawa po drodze (UI, lekcja F-17):** warunki efektu `delirium`
  i `addendum` nie miały etykiety na kaflu (efekt warunkowy wyglądał na
  bezwarunkowy); `lose_life` z `scope: 'each_opponent'` pokazywał „utrata
  N życia" bez podmiotu — teraz „każdy przeciwnik traci N życia".
- [x] Krok 4b: zdarzenie `block_power_restriction_granted` (EVENT_TYPES +
  log PL), etykiety PL trzech efektów; nowe pola tylko w deskryptorach
  zdolności (bez zmian `gameObjectDataOf`/`installDeck`); efekt bez celu —
  strażnik wyceny celowanych efektów nie dotyczy, próg bot czyta z widoku.
- [x] Testy `test/real-cards-batch77-e2.test.js` (14) — **mutacje 9/9
  zabite** (predykat bez changelinga / bez „your", warunek efektu
  ignorowany, liczniki ignorowane, próg bez terminu / nieczytany / pierwsze
  źródło, Harvesttide bez coven, Dawnhand bez menace).
- [x] Generator: Dawnhand → `lorwyn`, Transmogrant → `dominaria-ub`
  (+1 Island), Harvesttide → `innistrad-brg`; generator zamienił Ghoulcaller's
  Bell ↔ Scroll of Avacyn między połówkami Innistradu. Pin otwarcia
  `bug-a-pauza-naglowek-tury` przepisany na sedno (pierwsza pauza po rzucie
  ma nagłówek tury) — mutacja oryginalnej naprawy w `session.js` nadal
  czerwieni test. README: 685 kart, wiersze talii z plików (skrypt).
- [x] **Benchmark quick (BENCH: `alara` zmieniona w E1, `dominaria-ub`
  w E2 — H13):** heuristic **601/672** (przed batchem 604/672), aggro
  65/336 (przed 60), random 6/336 (przed 8). Δ −3/672 przy zmienionym
  składzie dwóch talii BENCH; bot nie zna jeszcze nowych kart — do oceny
  w PMSSB-94 (E8), bez korekty progów.

### E3 — Aim for the Head `[x]`
- Tryb 1: cel „Zombie" (permanent z typem stwora Zombie; changeling;
  sprawdzić istniejący typ celu i ewentualnie generyczny odpowiednik dla
  permanentów — bez wyjątków po nazwie). Exile, nie destroy.
- Tryb 2: cel przeciwnik; nowy efekt „gracz wygnuje N kart z własnej ręki
  według własnego wyboru" — decyzja jako deskryptor wyboru (wybór per
  element), automatycznie gdy ręka ≤ N (ruling), bez zdarzeń discard.
- Testy: tryb niedostępny bez legalnego celu (700.2a), cel nielegalny przy
  rozstrzyganiu (608.2b), wybór należy do przeciwnika, ręka 0/1/2/5.
- Krok 4b jak wyżej (nowa decyzja w PlayerView, kreator UI, bot).
- [x] **Cel `permanent_with_creature_type`** (oferta + walidacja, jeden
  predykat `isPermanentWithCreatureType` w `permanents.js`): stwór (także
  animowany) albo Kindred z typem stwora (CR 205.3m), changeling przez
  `hasCreatureType`. `creature_with_subtypes` zostaje bez zmian (Lunar
  Rejection mówi „creature").
- [x] **Efekt `exile_cards_from_hand`** — decyzja wspólna z `discard_cards`
  (bez nowej decyzji: wybierający, auto przy ręce ≤ N, kreator UI `cardIds`,
  boty per element — wszystko już istniało). Różnica tylko w strefie:
  `destination: 'exile'` w pending (klucz warunkowy — odciski starych
  decyzji bez zmian), w widoku i w `discardCardsForced`: wygnanie bez
  madness, bez `card_discarded`, bez `onCreatureDiscard` (CR 701.9a vs
  701.13a); zdarzenie `object_moved` z `exiledFromHand` (log PL nazywa
  kartę — strefa jawna, CR 406.3). Refleks „discard this way" zabroniony
  przy wygnaniu (RangeError).
- [x] UI: tytuł decyzji „<karta> — wygnaj z ręki N kart", opcje „Wygnaj
  z ręki: …", log „X wybiera N karty do wygnania z ręki", etykieta kafla.
- [x] **Naprawa po drodze (F-17):** etykieta `exile_permanent` była zaszyta
  z jednej karty („wygnij artefakt/zaklęcie") — Selesnya Charm i Secure the
  Scene pokazywały ją przy celach „stwór o sile ≥ 5" / „permanent niebędący
  lądem". Teraz z deskryptora: `targetType` efektu (Kappa) albo „wygnaj cel".
- [x] Bot: typ dopisany obok `discard_cards` we wszystkich 6 miejscach
  (fizzle w pustą rękę, self-harm, `foeRipValue`, free-cast, HIGH_IMPACT,
  wycena rzutu/ETB). Pomiar `scoreOf`: ręka 1 → 54, 2 → 58, 4 → 58.
- [x] **Naprawa po drodze (pin):** `bug-a-pauza-naglowek-tury` wybierał
  kartę otwarcia po `cardId` i pękał przy każdym batchu Innistradu (Torch →
  Bell → Scroll → Snarling Wolf). Teraz pierwsza oferta `cast_permanent`
  (kształt, ADR 0002); mutacja naprawy A w `session.js` nadal czerwieni.
- [x] Testy `test/real-cards-batch77-e3.test.js` (11) — **mutacje 13/13
  zabite** (Kindred, changeling, oferta, walidacja, strefa docelowa,
  pending, resolve, wybierający, etykieta, commandLabel, foeRipValue,
  fizzle bota, log).
- [x] Generator: Aim → `innistrad-brg`; Scroll of Avacyn wraca do `wu`.
  CR: +700.2a, +701.13a w tabeli (`--zapisz`).

### E4 — Time Wipe `[x]`
- Nowy efekt: wybór przy rozstrzyganiu stwora, którego kontroluję
  (bez celu, bez okna priorytetu), powrót do ręki WŁAŚCICIELA, potem
  `destroy_all` stworów (701.8a; regeneracja działa, bo Oracle jej nie
  zabrania). Brak stworów → samo zniszczenie. Decyzja jako deskryptor.
- Testy: wybór cudzego stwora niemożliwy; przejęty stwór wraca do ręki
  właściciela; wybrany przeżywa, reszta (obie strony) ginie; zero stworów;
  dies-triggery reszty.
- Krok 4b (zdarzenia, etykiety, PlayerView, kreator, bot: wybór per element).
- [x] **Efekt `return_creature_you_control_to_owners_hand`** (bez celu):
  kandydaci = stwory kontrolera źródła; 0 → nic (ruling: samo zniszczenie),
  1 → `bounce_permanent` bez decyzji (brak wyboru — Znalezisko A), ≥2 →
  wspólny `pendingSacrifice` z wariantem `moveTo: 'hand'` (bez nowej
  decyzji: walidacja `isValidPendingSacrificeTarget`, widok i odcisk już
  niosły `moveTo`). Czar czeka w `pendingSpell`; gałąź `moveTo === 'hand'`
  w `resolve_sacrifice_choice` przenosi przez `bounce_permanent` (ręka
  WŁAŚCICIELA, CR 108.3) i od razu wznawia czar (`resumeSuspendedSpell`)
  → `destroy_all` w TEJ SAMEJ komendzie — brak okna priorytetu (ruling
  2019-05-03). Gałąź championa (wygnanie) bez zmian.
- [x] UI: tytuł decyzji „Time Wipe — wybierz stwora, który wraca na rękę
  (reszta zostanie zniszczona)", opcje „Wróć na rękę: …", log „X wskazuje
  własnego stwora, który wraca na rękę właściciela" (czasownik istniał —
  Z1c bez zmian), etykieta kafla i nazwa efektu w sesji.
- [x] Bot (jedno kryterium per element, L41): `savedFromWipeValue` =
  `sacrificePermanentLoss` stwora, 0 dla tokena (CR 111.8/704.5d) i dla
  przejętego cudzego (wraca do właściciela). Decyzja: 40 + wartość ocalenia
  (najcenniejszy). Rzut: ocalony (najwyższa wartość > 0) nie wchodzi do
  trafionych `massDestroyAffected` i schodzi ze stołu w modelu zagrożenia
  (`sweepHitsValue(..., leavingIds)` — Bloodfire bez zmian); Time Wipe to
  „czysty" czar masowy (start od `massDestroyCastCost`).
- [x] Testy `test/real-cards-batch77-e4.test.js` (12) — **mutacje 16/16
  zabite** (filtr kontrolera, 0/1 kandydat, wznowienie czaru, gałąź hand,
  znak/token/właściciel w ocenie, wyjęcie z trafionych, próg > 0, czysty
  czar masowy, model zagrożenia, 4 etykiety).
- [x] Generator: Time Wipe → `ravnica-wur` (+1 Plains, 27→29). CR: +111.8
  w tabeli (`--zapisz`).

### E5 — Ogre Geargrabber `[x]`
- Cel „Equipment an opponent controls" (istniejący typ celu albo generyczny
  filtr). Wariant przejęcia do końca tury dla niestworów BEZ untap/haste
  (flagi deskryptora; Awaken the Sleeper bez zmiany zachowania — pin).
  Dołączenie do źródła (301.5d — kontroler sprzętu i stwora mogą się
  różnić); gdy dołączyć się nie da — przejęcie zostaje (ruling).
  Opóźniony trigger „gdy stracisz kontrolę nad tym sprzętem — odczep go"
  (603.7b: raz, przy KAŻDEJ utracie kontroli; w cleanup trafia na stos
  i otwiera kolejny cleanup — 514.3a).
- Testy: atak bez wrogiego sprzętu → brak triggera/celu; przejęcie +
  dołączenie + bonus sprzętu; „whenever equipped creature attacks" się nie
  odpala; cleanup: kontrola wraca, trigger odczepia, sprzęt u właściciela
  nieprzypięty; Geargrabber zginął w walce → trigger i tak odczepia;
  utrata kontroli wcześniej (np. inny efekt) → odczep wtedy.
- [x] **Cel `equipment_opponent_controls`** (triggers.js, lustro
  `equipment_you_control`): Equipment (deskryptor albo podtyp) kontrolowany
  przez przeciwnika kontrolera źródła, z hexproof/ochroną względem źródła.
  Etykieta „ekwipunek przeciwnika".
- [x] **`gain_control_until_end_of_turn` z `untapAndHaste: false`** — wariant
  „gołej" kontroli: dowolny permanent, bez odkręcenia i haste, przypięcie
  zostaje (301.5d), `removeFromCombat` (506.4), `control_changed
  {untilEndOfTurn}`. Domyślny wariant (Awaken the Sleeper, Act of Treason)
  bez zmian — pin w teście.
- [x] **`attach_equipment_to_source`** pod 701.3b: niestwór/nie-Equipment,
  stwór bez reconfigure albo ochrona hosta przed sprzętem → no-op (sprzęt się
  nie rusza, kontrola zostaje — ruling 1); wcześniej helper rzucał wyjątek.
- [x] **Opóźniony trigger `unattach_on_control_loss`** (efekt
  `unattach_when_control_lost`, helper `unattachEquipment` → `object_detached
  {via:'unattach'}`): odpala przy PIERWSZYM `control_changed`, w którym
  „you" traci kontrolę nad tym obiektem (603.7b), niezależnie od źródła
  (ruling 3); obiekt poza polem → wpis gaśnie (603.7c).
- [x] **Cleanup (514.2/514.3a):** powrót czasowej kontroli emitował
  `control_changed` tylko do `state.events`, a `processTriggers` skanuje
  lokalne zdarzenia komendy — trigger nigdy by nie odpalił. Teraz zdarzenie
  trafia też do lokalnych `events` → trigger na stos → priorytet → kolejny
  cleanup (ruling 4).
- [x] Klasyfikacja intencji: `gain_control_until_end_of_turn` dopisany do
  `HOSTILE_TRIGGER_TARGET_EFFECTS` (strażnik M156; żaden klasyfikator nie
  uznawał go za przyjazny — oferty czarów bez zmian). Kontrakt zdarzeń:
  `delayed_trigger_armed.description` — wyjątek z uzasadnieniem (ścieżka
  domyślna Plague Reavera bez opisu jest świadoma).
- [x] Bot (`resolve_trigger_target`, per element): 30 + `equipValuation`
  sprzętu na Geargrabberze + odebranie wrogiemu nosicielowi (ta sama wycena
  dla wrogiego hosta) — bez porównywania wariantów.
- [x] Testy `test/real-cards-batch77-e5.test.js` (12) — **mutacje 14/14
  zabite** (filtr kontrolera/Equipment, bareControl, tempControl, 701.3b
  ochrona, uzbrojenie wpisu, warunek utraty, odczepienie, cleanup →
  lokalne zdarzenia, helper patch, oba człony bota, 2 etykiety).
- [x] Generator: Ogre Geargrabber → `mirrodin-brg` (+1 Mountain). CR: +301.5d,
  603.7c, 701.3d w tabeli (`--zapisz`, 597).

### E6 — MDFC: Drowner of Truth // Drowned Jungle `[x]`
- E6a infrastruktura MDFC (generyczna, bez nazw): pole frontu wskazujące
  tył (np. `modalBackFace`), oferta zagrania ręki tyłem-lądem (land drop
  305.2, timing jak ląd), obiekt na polu z cechami tyłu (712.6e), powrót
  do cech frontu poza polem/stosem (712.6a: grób/ręka/biblioteka/wygnanie),
  MV w ręce = front. Pole w `gameObjectDataOf` + `installDeck` (H3).
- E6b trigger „when you cast this spell" działający ze stosu (601.2i,
  113.6k) + intervening-if „{C} was spent" (603.4) na migawce płatności;
  sprawdzić, jak `manaColorsSpent` zapisuje jednostkę {C} (Spawn, ląd
  bezbarwny) i hybrydę; trigger rozstrzyga się przed czarem i mimo kontry
  (ruling).
- E6c karty: front (`colors: []`, keyword devoid, hybryda w `MANA_COSTS`),
  tył `status: 'back'` + `limitations` „tył karty dwustronnej" (ADR 0022);
  CSV 687+688; generator — sprawdzić klasyfikację (ląd/nieląd, kolory)
  i opisać wynik, nie hardkodować.
- E6d UI: kafel ręki pokazuje obie twarze, akcja „Zagraj jako ląd
  (Drowned Jungle)", log zdarzeń; built-HTML sonda ścieżki.
- Testy: zagranie tyłem zużywa land drop i wchodzi tapnięte, daje G lub U;
  zniszczony ląd w grobie = Drowner of Truth (MV 7); rzut frontem z {C}
  → 2 Spawn, bez {C} → 0, kontra po triggerze → Spawny i tak powstają;
  efekty „land card" w grobie nie widzą MDFC (ruling).

### E7 — Spójność katalogu i talii `[x]`
- `git diff decks/` całego batcha, ewentualne migracje talii (ADR 0024)
  i grep starych nazw (H12); README (liczby katalogu), strażniki katalogu;
  lista „w toku" D/14 pusta.

### E8 — PMSSB-94: pętla ręcznego strojenia Batcha 77 `[x]`
- Plan `docs/plans/PLAN_2026-12-05-pmssb94-batch77.md` (commit przed sondą).
- Sonda `tools/pmssb94-batch77-sonda.mjs` (wzorzec pmssb91/92/93): sceny
  realnymi ofertami `playerView`/`execute`, asercje legalności i stanu
  (pole, ręka, grób, biblioteka, faza, priorytet), pełna precyzja score.
- **Pomiar PRZED** zapisany w repo przed pierwszą zmianą wyceny (H6).
- Osąd pro-playera T/C/S/K dla każdej pozycji, m.in.: Drowner — ląd
  vs czar zależnie od tury/lądów w ręce/krzywej (land drop w turach 2–4,
  rzut 7/6 późno), płatność {C} gdy dostępna (Spawny); Time Wipe — kiedy
  wipe jest korzystny (bilans stołu, ratowany najcenniejszy własny stwór,
  nie rzucać z przewagą stołu); Aim for the Head — tryb 2 przy pełnej ręce
  rywala vs tryb 1 przy groźnym Zombie (Transmogrant/Necrosavant);
  Geargrabber — wartość ataku z przejętym sprzętem, wybór najlepszego
  sprzętu; Harvesttide — budowa coven przed walką (kolejność zagrań
  w main 1); Kathari — kiedy karmić regenerację (tokeny, chump-blocker
  skazany) a kiedy nie; Transmogrant — powrót z grobu na końcu tury rywala
  / jako blocker; Oscorp — aktywacja z wolnej many na końcu tury rywala;
  Dawnhand — wartość drenażu zależna od Elfów w talii/grobie, drenaż
  biblioteki (`libraryDrainVeto`); Bone Splinters — ofiara tokena/słabego
  stwora za groźbę (sacrifice economics).
- Findingi F1…Fn → poprawki generyczne RED→GREEN + mutacje + anty-over-fix
  (H8), L41/S11/M429 sprawdzone; pomiar PO; golden-master bez ślepej
  regeneracji, tie-audit, lustro A/B gdzie uczciwe, Żywy Tester na
  taliach z nowymi kartami (pokrycie/niepokrycie jawnie).

### E9 — Dokumentacja i bramy końcowe `[x]`
- `PROJECT_HISTORY.md` (wpis Batch 77), `ENGINE_MILESTONES.md` (M469),
  `PMSSB.md` (raport PMSSB-94 + wiersz rejestru; brakujący wiersz
  PMSSB-93 dla Batcha 76 z uczciwym statusem), `HOW_TO_ADD_CARD.md`
  (sekcja MDFC, jeśli procedura się zmieni), handoff
  `docs/setup/HANDOFF_2026-12-05.md` (nazwa wg konwencji AGENTS.md); LESSONS tylko jeśli budżet
  pozwala (131 kB — precedens PR136: opis w hubie i dzienniku).
- Bramy na nieruchomym drzewie: `npm test`, `npm run test:all`,
  `npm run build`, CR guard, quick benchmark (jeśli zmieniła się talia
  BENCH), body PR #195 z liczbami.

## 4. Dziennik etapów

(uzupełniany w każdym commicie: hash, RED→GREEN, liczby bram)

- **E0** — snapshoty + rulingi + źródła CR + roadmapa. `npm test` przed
  uzupełnieniem list: 10929/10931 (2 × strażnik sierot — oczekiwane po
  dodaniu plików); po uzupełnieniu celowane 26/26 + 37/37 zielone; zmiany
  tylko w `docs/` i listach strażników (brak `src/`, więc bez builda).
  Commit `2941a3f`.
- **E1** — `npm test` 10936/10939: 3 czerwone to kotwice liczności
  (słownik art 684→687 / nazwy 681→683 / artId 684→687, deskryptory celów
  286→287) — zaktualizowane z komentarzem, celowane 15/15; drzewo `src/`
  nieruchome od startu biegu (H16). Build 83 moduły / 6190,6 kB.
  Commit `ca3af52`.
- **E2** — RED Creakwood (changeling w grobie) `3 !== 2` → GREEN; testy
  E2 14/14, mutacje 9/9 zabite. Pierwszy bieg `npm test` 10949/10953:
  (1) kotwica typów efektów 194→195 (nowy typ), (2) strażnik B2 —
  `cantBeBlockedByPowerUntil` było jawnie wyjęte z `...rest` i dodawane
  warunkowym spreadem (tylko gdy ustawione), a B2 wymaga, by KAŻDE pole
  fabryki było w odcisku albo w `OBJECT_FINGERPRINT_EXCLUSIONS` → wyjęcie
  usunięte, pole idzie przez `...rest` jak pozostałe pola obiektu
  (`fingerprint.js` bez zmian względem `ca3af52`), (3) pin otwarcia
  `bug-a-pauza` (zamiana Bell↔Scroll w Innistradzie; przepisany na sedno,
  mutacja naprawy A zabita), (4) suma nielandów Innistradu 45→46. Drugi
  bieg (src nieruchome, H16): **10953/10953**, build 83 moduły /
  6200,2 kB. Strażnik CR: OK (591 numerów w tabeli, 571 w kodzie).
  Celowane pliki z `slow` (golden master `bot-scoring-snapshot`, m212,
  strażnik CR mechanik, sesje na realnych taliach, table-ui, heuristic-bot,
  synthetic-game): **153/153**.
  Benchmark quick: heuristic 601/672 (przed batchem 604/672 — bieg
  z 11:14, po S6).
  Commit `cf12b8a`.
- **E3** — testy E3 11→12/12 (z pinem klasy B), mutacje 13/13 zabite.
  Pierwszy bieg `npm test` 10962/10964: (1) Z1c — czasownik „wygnuje" bez
  formy 2. osoby → `DRUGA_OSOBA` (+„wygnujesz"), (2) CM/2 — inwentarz
  czarów modalnych: Aim = klasa B (tryby 1-celowe) + pin klasy w teście
  E3. Celowane `slow`: 151/153 — **golden master**: dryf zlokalizowany
  `--dump` przed/po (L176): różnią się WYŁĄCZNIE 2 partie z `innistrad-wu`
  (pierwsza różnica w turze 2–3 — inny dobór), 4 pozostałe bit w bit;
  dowód: kod HEAD + nowa talia `innistrad-wu` daje zrzut IDENTYCZNY
  z kodem E3 → dryf = skład talii (generator, ADR 0024: Scroll of Avacyn
  wraca do `wu`), nie wycena bota. Fixture zregenerowany `--write`
  świadomie (zmienione 2 mecze + hash zbiorczy).
  Drugi bieg (src nieruchome, H16): **10965/10965**, build 83 moduły /
  6209,0 kB, celowane `slow` **153/153**, strażnik CR OK (593 numery).
  Benchmark pominięty świadomie: żadna talia z BENCH_DECKS się nie
  zmieniła (Innistrad poza próbką), a bot dostał tylko nowy typ efektu
  (4 partie golden-mastera bez Innistradu — bit w bit).
- **E4** — testy E4 12/12, mutacje 16/16 zabite. Pierwszy bieg `npm test`
  10975/10977: README (nagłówek 686→687 kart, tabela talii `ravnica-wur`
  27/9/18 → 29/10/19) — poprawione skryptem tabeli. Celowane `slow`
  282/284 — **golden master**: `--dump` przed (worktree HEAD) / po: różnią
  się WYŁĄCZNIE 2 partie `ravnica-wur|innistrad-wu` (pierwsza różnica
  w turze 1 — inna ręka otwarcia po zmianie składu talii), 4 pozostałe
  bit w bit; Time Wipe nie pojawia się w żadnym śladzie, a nowy kod bota
  działa tylko przy efekcie powrotu (domyślne `leavingIds = []`) → dryf =
  skład talii. Fixture zregenerowany `--write` świadomie (hash zbiorczy
  `1af74ee7…`). Drugi bieg (src nieruchome, H16): **10977/10977**, build
  83 moduły / 6216,7 kB, golden master 4/4, strażnik CR OK.
  Benchmark pominięty świadomie: `ravnica-wur` poza BENCH_DECKS (alara …
  forgotten-realms-br), a bot zmienił się tylko dla nowego efektu.
- **E5** — testy E5 12/12 (pierwszy bieg 4/11: auto-wybór jedynego celu —
  test przepisany na `chooseTarget`, `addObject` bez `attachedTo` —
  przypięcie realnym `attachEquipmentToCreature`), mutacje 12/14 → dopisany
  test ochrony (701.3b) i wrogi artefakt nie-Equipment → **14/14**. Pierwszy
  bieg `npm test` 10987/10989: (1) M156 — klasyfikacja intencji
  `gain_control_until_end_of_turn` (wrogi), (2) m273 — kontrakt
  `delayed_trigger_armed.description` (wyjątek z uzasadnieniem). Kotwice:
  art-ids 693/693/689, katalog 756/690/690, `UZYTE` 198, deskryptory
  290/37/31/24, README 688 kart + tabela talii. Drugi bieg (src
  nieruchome): **10989/10989**, build 83 moduły / 6226,9 kB, `slow`
  **284/284**, golden master BEZ dryfu (hash `1af74ee7…` — `mirrodin-brg`
  poza parami), strażnik CR OK (597). Benchmark pominięty świadomie:
  `mirrodin-brg` poza BENCH_DECKS, bot zmienił się tylko dla nowego celu.
- **E6** — MDFC generycznie: `modalBackFace` (karta) → `modalFaces`/`frontFaceId`
  (obiekt; wszystkie hopy L21: registry, materialize, deck.js,
  `ADD_OBJECT_FIELDS`, identity), `play_land {face:'back'}` z ręki i z okna
  impulsu, `modalFacePatch`/reset do frontu po opuszczeniu pola (712.6a),
  trigger `you_cast_this_spell` + warunek `colorlessManaSpent` (znacznik `'C'`
  w `manaColorsSpent`). UI: etykieta „Zagraj jako ląd: X (tył karty Y)", log
  `land_played` (2. osoba przez wspólny czasownik), `modalBack` w ręce,
  druga twarz na polu, klucze grupowania z twarzą. Bot: `landAnaliza`/
  `landPlayDelta`/`landEtbPayOrSacrifice` czytają tył; `modalLandSpellLoss`
  (dwa fakty stanu, bez porównywania wariantów); aggro-bot gra tył dopiero
  bez zwykłego lądu. Testy E6 16/16 (w tym realna scena kontry `cancel`,
  Circle of the Land Druid i ścieżka `createSession`), mutacje **12/12**.
  Pierwszy bieg `npm test` 10996/11004: kotwica F1/8 (świadomie: `'C'`
  zamiast `[]`), strażniki zdarzeń triggerów i etykiet (`you_cast_this_spell`),
  statusy `back` (tył MDFC wskazywany przez `modalBackFace`), liczba kart
  planu Zendikar 33→34. Kotwice: art-ids 695/695/691, katalog 758/691/691
  (+tył bez snapshotu 67, wielostronne 13, Oracle null 11), D/9 para MDFC
  z layoutem `modal_dfc`, README 689 kart / 11 tyłów / `zendikar-wu` 26/9/17,
  tabela CR 604. Drugi bieg (src nieruchome): **11003/11004** — jedyny fail
  to tabela CR (601.2i w komentarzu strażnika) → `--zapisz`, strażniki CR
  39/39. Build 83 moduły / 6241,2 kB, `slow` **284/284** (golden master bez
  dryfu — `zendikar-wu` poza parami). Benchmark pominięty świadomie:
  `zendikar-wu` poza BENCH_DECKS (alara … forgotten-realms-br), wycena bota
  zmieniła się tylko dla `face: 'back'`.
- **E7** — `git diff ab8fa2d..HEAD -- decks/`: 10 plików (23+/13−), 11 pozycji
  właściciela → 10 kart w taliach (tył 688 poza taliami): Dawnhand → `lorwyn`,
  Drowner → `zendikar-wu`, Geargrabber → `mirrodin-brg`, Kathari → `alara`
  (stary druk opisany jako `Bone Splinters (ALA)`), Bone Splinters BFZ →
  `zendikar-brg` (migracja `zendikar-rg` → `zendikar-brg` z E1), Oscorp →
  `worek-dziki` (Marvel), Transmogrant → `dominaria-ub`, Aim for the Head
  i Harvesttide → `innistrad-brg` (Ghoulcaller's Bell przeszedł do
  `innistrad-wu` — rebalans podziału, ADR 0024), Time Wipe → `ravnica-wur`.
  Generator idempotentny (32/32 talie, dryf 0), żadna karta `supported` bez
  talii ani w dwóch taliach; grep `zendikar-rg` (H12): wyłącznie komentarze
  historyczne i strażnik „stara nazwa nie wraca". README (689 kart, 11
  tyłów, tabela talii) i lista „w toku" (pusta) domknięte w E6. Nowy
  strażnik `test/batch77-spojnosc-katalogu-i-talii.test.js` (CSV == lista
  właściciela == definicja; talia planu albo worek z `WOREK_DECKS` — wpisy
  martwe po AUTO-AWANSIE uwzględnione; pliki == generator) 3/3, mutacje 4/4.
  `npm test` **11008/11008** (bez zmian `src`).
- **E8** — PMSSB-94. E8/0 plan `81a7d1e`; E8/1 sonda 29 scen + POMIAR PRZED
  `178d3fb`. E8/2: osąd T/C/S/K
  (`docs/audits/PMSSB94_BATCH77_OSAD_2026-12-05.md`) — 6 findingów
  naprawionych generycznie, każdy z pokrętłem ×0: F1 Drowner {C} ze Spawna
  przed rzutem (`colorlessCastRewardLeadOn`), F2 Kathari — regeneracja ofiarą
  ograniczona stratą ofiary (`regenSacrificeSwapCapOn`), F3 Transmogrant —
  powrót z grobu w end stepie rywala (`graveyardReturnLastingOn`), F4a/F4b
  Dawnhand — letalny drenaż znosi weto biblioteki
  (`lethalDrainOverridesLibraryFloorOn`), warunek podtypu w grobie
  (`subtypeGraveyardConditionOn`), F5 Time Wipe — ETB w wartości ocalenia
  (`wipeSaveEtbWeight`), F6 Geargrabber — pompa przejmowanego sprzętu przy
  ataku (`attackStealEquipmentPumpOn`). Testy `audyt-pmssb94-batch77` 18/18,
  RED na kodzie PRZED 13/18 (5 = anty-over-fix/strażnicy OK). Pierwszy bieg
  `npm test` 11024/11026: CR-guard (104.4a, 508.1m → usunięte, cytaty
  704.5a/704.5d/509.1 zweryfikowane w `.arena/cr.txt`) i M274 (F4b czytał
  pola grobu spoza widoku → definicja po `cardId`); drugi bieg **11026/11026**.
  Golden master bitowo zgodny (bez `--write`). Build 83 / 6256,7 kB. Lustro
  12:12/24, 0 niedokończonych. Żywy Tester: 3 partie, 0 detektorów; 2 błędy
  narzędzia naprawione (kreator pozycyjny — ten sam cel dwa razy, CR 115.3;
  kreator many — źródło z kosztem aktywacji). Tie-audit 144 partie (bez
  triage — korekta właściciela), naprawione ucinanie JSON w potoku.
  Benchmark 672 mecze identyczny z PRZED (89,4% / 80,7% / 98,2%).
- **E9** — `ENGINE_MILESTONES.md` M469, `PMSSB.md` (wiersze rejestru PMSSB-93
  — brakujący, H9 — i PMSSB-94, sekcja §PMSSB-94), `PROJECT_HISTORY.md`,
  handoff `docs/setup/HANDOFF_2026-12-05.md`, L198 (+ narracja) ze
  strażnikiem `test/narzedzia-wyjscie-potok-straznik.test.js` (RED na
  `tools/run-tests.mjs --list` sprzed poprawki — 61 064 B tuż pod 64 KB).
  `HOW_TO_ADD_CARD` bez zmian (procedura MDFC nie wymagała nowego kroku).
  Pozycja otwarta z E6 („lista `like` bez `you_cast_this_spell`"):
  `anticipatedPayValue` dotyczy wyłącznie triggerów z opłatą (`payMana`/
  `payEnergy`), trigger Drownera opłaty nie ma, a jego wartość niesie
  `colorlessCastRewardTokens` (F1) — zamknięte bez zmiany kodu.
  Bramy na nieruchomym drzewie: `npm test` **11028/11028**, `test:all`
  **11312/11312** (0 fail/cancelled/skipped), build 83 / 6256,7 kB, CR OK.
  Benchmark: bez zmian od E8 (ten sam kod bota).
