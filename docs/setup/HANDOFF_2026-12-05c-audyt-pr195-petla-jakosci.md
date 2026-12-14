# Przekazanie projektu — 2026-12-05c, PR #197 (odtworzenie audytu PR #195 + pętla jakości)

## Co zrobiono

Sesja zgodna z pętlą domyślną ADR 0021: audyt scalonego PR #195 (Batch 77)
odtworzony od zera (poprzednia sesja — PR #196 — nie wypchnęła commita),
następnie pętla jakości: oś F4b z handoffu, Żywy Tester, polowanie CR.

| Etap | Commit | Zakres |
|---|---|---|
| E0 | `8d84809` | plan `docs/plans/PLAN_2026-12-05c-audyt-pr195-petla-jakosci.md` + utworzenie PR #197 |
| E1–E4 | `01fcee9` | raport audytu `docs/audits/AUDYT_PR195_2026-12-05c.md`: mechanizmy Batch 77 z cytatami CR, ziarna/deskryptory ofert, dane vs snapshoty, narzędzia L198, tabela werdyktów twierdzeń PR #196 (wszystkie potwierdzone własnym pomiarem) |
| — | `640c3ec` | znalezisko 7.1 (kosmetyczne): wcięcie `game-state.js:5715` |
| E1 | `579d9dc` | pełna lektura diffów ab8fa2d..d6614ec (29 plików src/, w tym src/table i oba największe hunki heuristic-bot) — twierdzenia §3–§4 raportu potwierdzone |
| E5 | `2f8153d`, `b9828cb` | F4b → realna luka NA WARUNKU TRIGGERA ETB (Scouting Hawk): fix u źródła + strażnik katalogowy; weryfikacja delirium (twierdzenie raportu 7.2 prawdziwe) |
| E6 | `7f6b859` | Żywy Tester: 3 partie z kartami Batch 77, 0 zgłoszeń detektorów, naprawy testeru niepotrzebne |
| E7 | `13dbf0e`, `05798e8` | polowanie CR (skan inwarantów): druga realna luka — warunek triggera ATAKU bez bramki (Delta Bloodflies): fix + strażnik kanału attacks/dies |
| E8 | ten commit | handoff, PROJECT_HISTORY, bramy końcowe |

## Dwa realne znaleziska (wzorzec jeden: warunek triggera bez bramki w wycenie)

1. **ETB — Scouting Hawk (Keen Sight, CLB), commit `2f8153d`.** Silnik
   sprawdza `opponentControlsMoreLands` przy wyzwoleniu (triggers.js:127,
   CR 603.4), a `etbEnterBonusValue` liczył nogę `search_library_to_battlefield`
   (+10) zawsze. Pomiar instrumentacją: sub+10 w OBU stanach; score rzutu
   14.0991 w obu. Fix: bramka z lustrem silnika, odczyt
   `landsControlledInView` (ten sam co silnik, L41). Piny PMSSB-59/kontrola
   F-B: 77.0991→68.0991 i 12.2991→3.2991 (−10 surowe × 0.9 waga cast).
   Twierdzenie, że `effectConditionHolds` zna delirium — **potwierdzone
   lekturą** (heuristic-bot.js ~10204); raport 7.2 poprawiony: luka siedzi
   poziom wyżej, na warunku TRIGGERA (raport §7.4).
2. **attacks — Delta Bloodflies (TDM), commit `13dbf0e`.** Skan inwarantów:
   30 par zdarzenie::klucz warunków triggerów w katalogu; silnik zna każdy.
   Repro headless PRZED naprawą (L11): `anticipatedAttacksValue` liczył nogę
   `lose_life` each_opponent (+4) bez warunku `controlsCreatureWithCounter`
   (68.1009 w obu stanach; po fixie delta 1.8 = 4×0.5×0.9). Bramka = lustro
   silnika (triggers.js:191), liczniki odczytane z widoku. **Korekta
   hipotezy po pomiarze:** Stampeding Elk Herd (minTotalPowerYouControl) BEZ
   fantomu — jego noga (`your_creatures_gain_keywords_until_end_of_turn`)
   nie ma wpisu w tabeli ETB_EFFECT_BONUS, więc równy score w scenach wynikał
   z nogi bez wartości. Piny PMSSB-9 Wave-A/B przeliczone (66.3;
   ewazja 68.4/69.9 — gate 0.5 tnie też nogę), A63 — realny nosiciel licznika
   w scenie (relacja wygranej zachowana, człon parytetu stworów równy dla
   obu rzutów).

**Strażniki katalogowe (nowe, oba czerwone na przyszłe luki):**
- `test/bot-scouting-hawk-keen-sight.test.js` (test 2) — każdy klucz warunku
  triggera ETB musi być w jawnym inwentarzu (bramka / świadomy skip /
  kontekst rzutu `ifCast` / ścieżka lądów `enteredUntapped`);
- `test/bot-atak-warunek-licznik.test.js` (test 2) — każdy klucz warunku
  triggera attacks/dies w inwentarzu (bramka `controlsCreatureWithCounter`;
  przyszły kontekst ataku: `attackedWithGreaterPower`, `saddled`,
  `anotherOpponentExists`; stan śmierci: `notBlocking`,
  `noMinusCountersWhenDied`; noga bez wartości: `minTotalPowerYouControl`).
Nowa karta z nieznanym warunkiem = czerwony test z instrukcją
(lusta silnika w src/engine/triggers.js, cytaty CR w
docs/audits/BATCH77_ZRODLA_REGUL_2026-12-05.md).

## Żywy Tester (E6)

3 partie na świeżym dist/: zendikar-wu vs ravnica-wur (seed 77; Drowner ×14,
Kor Sanctifiers ×94, Time Wipe ×8), ravnica-wur vs kaldheim (seed 197; Time
Wipe ×11), kaldheim vs zendikar-wu (seed 313; Scouting Hawk ×15). Wszystkie
osie czyste (noop/log+modal/auto-pass), „NIEWYCENIONE: brak". Transkrypty
w `.arena/zywy-e6-{1,2,3}.txt` (poza repo).

## Bramy (drzewo E8)

`npm test` **11032/11032**, build 83 moduły / 6258.4 kB, benchmark quick
672 mecze: heuristic **89.4%** (601/672) / 80.7% vs aggro / 98.2% vs random —
**identyczne co do meczu** z kodem PRZED fixami E5/E7 (oba warunki poza
próbką albo noga-równe; golden master bit w bit bez regeneracji).
Pełnego B0 nie uruchamiano (ADR 0018).

## Następny krok / granice

- Bez merge; 1 sesja = 1 PR (#197, base main ← arena/61355c1d-mtg).
- Strażniki katalogowe: gdy właściciel doda kartę z nowym warunkiem triggera
  ETB albo ataku/dies — czerwony test wskaże, gdzie doliczyć bramkę.
- TWP-03 (remis Dawnhand vs Hill Giant przy Time Wipe) — bez zmian,
  decyzja właściciela.
- Otwarte z wcześniejszych prac: K6 (decyzja właściciela), Q1/Q4 Batch 76,
  A5 latentne.
- ADR 0030: wszystkie zmiany regułowe tej sesji z cytatami CR z korpusu
  repo (BATCH77_ZRODLA_REGUL_2026-12-05.md); sieci nie używano do reguł.

## Środowisko

Node 22, testy cicho (`npm test > .arena/<log>.log 2>&1`, podsumowanie +
wycinek błędu — AGENTS §); logi tej sesji: `.arena/test-final.log`,
`.arena/build-final.log`, `.arena/bench-final.log` (poza repo). Build:
`npm run build` (83 / 6258.4 kB). Żywy Tester: `npm i` w tools/table-tester
wykonane (jsdom), transkrypty w `.arena/`.

## Dopisek (2026-12-05, po bramkach E8): zgłoszenie A — Illusory Demon

Właściciel (testy na dist/): bot rzuca Illusory Demon, a potem w tej samej
turze inny summon — demon ginie na własnym rzucie. Oczekiwanie: demon-last,
wstrzymanie tanich rzutów przy demonie, wymiana tylko na „coś większego
mierzonego TMC". Fix `765885a`:
- R1 demon-last: rzut karty z triggerem „when you cast a spell →
  sacrifice" karany Σ wartości innych rzutów z ręki (TMC ≤ jej TMC);
- R2 veto: przy demonie na polu rzut o TMC ŚCIŚLE mniejszym = NIGDY;
  równe TMC = dozwolone — próg równości wyznacza pin M200/R (Gray Slaad
  {2}{B} = demon {1}{U}{B}; twardsze veto zmierzone 11034/11036);
- R3: fałszywa kara usunięta (stara castSacrificePenalty liczyła KAŻDY
  trigger when_you_cast_spell jako poświęcenie — beneficjalne
  kulrath-mystic/mister-gutsy/goblin-battle-jester/molten-nursery/
  exterminator-magmarch); teraz filtr nogi sacrifice_permanent.
Test `test/zgloszenie-a-illusory-demon.test.js` 4/4 (mutacje L13: veto-off
RED test 2, order-off RED test 1). Bramy: npm test 11036/11036, build
83/6261.7 kB, benchmark bez dryfu (89.4/80.7/98.2). CR: 701.21a (sacrifice
— tabela strażnika 701.x), 603.4.

⚠ Zdarzenie środowiskowe: sandbox Arena odtworzył się między turami —
lokalny git wrócił do d6614ec (świeży klon), working tree z snapshotu.
Odtworzenie: `git fetch origin arena/61355c1d-mtg` + `git reset --hard
FETCH_HEAD` (commity były na remocie do ee4472a), potem nałożenie zmian
zachowanych w working tree. Lekcja: przed dalszą pracą zawsze
`git log --oneline -1` vs `origin`.

## Dopisek 2 (2026-12-05): zgłoszenie A/1b — demon ZAWSZE ostatni

Doprecyzowanie właściciela: przy 7 manach i 4-mana kreaturze w ręce demon
też ma wyjść na końcu (pierwsza wersja kary demon-last liczyła tylko rzuty
o TMC ≤ demon TMC). Pomiar PRZED: demon 71.7054 przed bladed-sentinel {4}
66.6036. Fix `83bc9f8`: castSelfSacrificeOrderPenalty bez filtra TMC
(mniejsze/równe — vetowane póki demon żyje; większe — zabijają demona;
demon-first marnuje wartość w obu kierunkach). Test 5 (R1b): sentinel →
demon → pass, oba na polu; mutacja L13 RED na testach 1+5. npm test
11037/11037, build 83/6262.2 kB, benchmark bez dryfu.
⚠ Sandbox odtworzony ponownie między turami (HEAD→d6614ec); odtworzony
z origin (3fdbb70) resetem --hard + naniessenie zmian z working tree.

## Dopisek 3 (2026-12-05): zgłoszenie A/1c-d, A/2e — kolejność i weto dla CZARÓW (nie tylko kreatur)

Pytania właściciela o sorcery/instant zamiast kreatury. Pomiary (aerith-
rescue-mission {W}4, enter-the-enigma {U}1, fake-your-own-death {1}{B}2;
instant {1} nie istnieje w katalogu):
- R1c: 7 man, demon + sorcery {W}4 → sorcery → demon (demon ŻYJE;
  demon-first poświęciłby go na wymianie).
- R1d: 4 man, demon + czar {U}1 → spell → demon (land drop może wejść
  między — inny wymiar; instant {1} nie istnieje w katalogu).
- R2c: demon na polu + czar {U}1 → NIGDY (−∞).
- R2d: demon na polu + sorcery {W}4 → rzut dozwolony, demon poświęcony.
- R2e (trzecie dopytanie): weto obejmuje JAKIKOLWIEK czar poniżej TMC —
  typ bezznaczny (castSacrificeVeto porównuje TMC, używane w obu gałęziach
  cast_permanent i cast_spell); instant {2} → −∞ z demonem, bez demona
  wyceniany normalnie.
Nota scenariuszowa: czar {U}1 wymaga celu-stwora — bez stwora silnik nie
oferuje czaru wcale (pierwsza sonda była wadliwa, nie bot). Bez zmian w
src/ od dopisku 2 (zachowanie już poprawne po R1b); piny: test
zgloszenie-a-illusory-demon.test.js 10/10. npm test 11042/11042.
Commity: 3d5c39b (piny R1c-d), ten dopisek = R2e.

## Dopisek 4 (2026-12-05): czerwone CI — root cause i lekcja procesowa

CI na PR #197 było czerwone od 13dbf0eb (pierwszy push po fixie E7).
Root cause: brama CI to `node tools/run-tests.mjs all` (fast + SLOW tier
z tools/test-manifest.json), a lokalnie po fixach odpalano tylko `npm test`
(fast). W tierze slow golden-master (bot-scoring-snapshot) pinuje ślad bota
bit w bit — talia próbki tarkir-bg zawiera Delta Bloodflies, więc bramka
E7 zmieniła scoreSum partii tarkir-bg|warhammer-ub@1000 (1442.0099 →
1440.2099, −1.8 = 4×0.5×0.9) przy IDENTYCZNEJ liczbie decyzji (151=151):
żadne wybory się nie odwróciły, zmieniła się tylko wycena. Regeneracja
fixture (`node tools/bot-scoring-snapshot.mjs --write` — ścieżka
sankcjonowana nagłówkiem testu), diff 3 linie. Commit 1d59069; lokalna
pełna brama 11326/11326 (12 min); CI zielone na 1d59069 (run
49288783491).

**LEKCJA (obowiązuje od teraz): brama przed pushem = `node
tools/run-tests.mjs all` (≈12 min), nie sam `npm test`.** Po każdej zmianie
wyceny bota sprawdzić też, czy talie z próbek golden-mastera/benchmarku
(ravnica-wur, innistrad-wu, dominaria-wrg, mirrodin-wu, tarkir-bg,
warhammer-ub) nie zawierają dotkniętych kart.
