# Przekazanie projektu — 2026-12-18, PR #197 (Batch 78: karty 697–706 + PMSSB-95)

## Co zrobiono

Kolejny batch kolekcji właściciela na tej samej gałęzi co prace 2026-12-05
(PR #197 pozostaje otwarty do decyzji właściciela — bez scalania). Roadmapa
wielosesyjna `docs/plans/PLAN_2026-12-18-batch78-kart.md` (E0–E8, commit po
każdym etapie), kamień milowy M470, pętla strojenia PMSSB-95.

| Etap | Commit | Zakres |
|---|---|---|
| E0 | `1fa1f72` | 10/10 snapshotów Scryfall z rulingami, 10 wierszy artId (B78-1), strażnicy katalogu; fast 11042/11042 |
| E1 | `aed6519` | karty 701–704 (Hydrosurge, Russet Wolves, Prey Upon, Sigiled Paladin) na istniejących mechanikach; generator talii + rebalans; kotwice (L13 293, M228 49, README, bug-A seed); fast 11049/11049 |
| E2 | `dbb9b46` | karty 699/700/705; NOWY typ celu `monocolored_creature` (oferta+walidacja, L48, ruling DTK 2024-01-12); naprawa `split-deck-colors.mjs` (minimum 15 po dystrybucji wypełniaczy); fast 11055/11055 |
| E3 | `74107f2` | Sandstone Bridge (706): kraina z ETB celowanym (auto/pytanie/fizzle) + {T}:{W}; fast 11059/11059 |
| E4 | `82c4f17` | Circle of the Moon Druid (698): warunkowy statyk `activePlayerIsController` → `subtypesSet` (Bear) + `basePT` 4/2; surowe sumy P/T bez clampu; fast 11063/11063 |
| E5 | `d3a59f7` | Huskburster Swarm (697): NOWE źródło zliczania `affinityToOwnedCreaturesInExileAndGraveyard` (własność, CR 108.3, exile+grób); lustrzana wycena bota (78,3081 płasko → 85,5081 @8); talie generatorem; fast 11072/11072 |
| — | `2136cb8` | naprawa czerwonego CI od E2 (zgłoszenie właściciela): landPlayDelta grzechotka (premia przy `pokrywa === 0`, Kishla Village remis 0→1); golden-master `--write` po przeglądzie diffu; bramka all 11356/11356 |
| E6 | `c0931cc` | spójność katalogu i talii: generator zero-diff, strażnik surowy-slug 3/3, build RC=0 |
| E7 | `9a7c4f7` (plan), `ec51dc7` (pomiar PRZED), `72a6e11` (fale) | PMSSB-95: sonda 22 scen, 4 findingi naprawione, SIG-02 odnotowane |
| E8 | ten commit | M470 w `ENGINE_MILESTONES`, wiersz rejestru + §PMSSB-95 (w `72a6e11`), handoff, PROJECT_HISTORY, bramy końcowe |

## PMSSB-95 (E7) — cztery findingi, jeden wspólny wzorzec „domykaj projekt"
przy karcie"

Sonda `tools/pmssb95-batch78-sonda.mjs` (22 sceny, harness pmssb92 +
`deklarujAtak` z `src/engine/combat.js` — sceny „rywal atakuje" przez
harness-passy NIE działają, wzorzec pmssb91). Pomiar PRZED w repo PRZED
zmianami wyceny. Wynik PRZED: 16 zgodnych / 4 findingi / 1 obserwacja;
PO: wszystkie 22 zgodne z osądem pro-playera (raport `docs/PMSSB.md`
§PMSSB-95, PRZED/PO w `docs/audits/PMSSB95_POMIAR_{PRZED,PO}_2026-12-18.*`).

1. **F-95/1 (CR 601.2c, silnik+dane)** — „up to two target …" to JEDNO
   wystąpienie słowa „target" z liczbą 2: oba sloty Geysera bez wspólnego
   `targetWord` przepuszczały ten sam obiekt DWUKROTNIE — w ofercie i w
   execute (162). Fix dwuwarstwowy: dane (`targetWord: 'permanents'`,
   wzorzec Dead Ringers) + walidator czytający wystąpienia z deskryptora
   (`spec.targetWord ?? index`) — oferta = walidacja (L48) na wszystkich
   ścieżkach rzutu; powtórzenie między DWOMA wystąpieniami pozostaje
   legalne (mutacja CR 115.3).
2. **F-95/2** — czar „up to two" z odmówionymi WSZYSTKIMI celami dostawał
   bazę 50 (GSY-03: 50 > pass 0, 5 many za nic). Gałąź `bounce_permanent`
   w `effectIsInertNow` (inert per cel TEGO efektu; allEffectsInertNow
   wymaga pustki na wszystkich → [null,wrogi] pełnoprawny). −70 < pass.
3. **F-95/3** — wymiana W DÓŁ przy zabiciu (ofiara tańsza od mojego ginącego
   ciała) zostawała nad wodą przy łagodnej różnicy ciał (PRY-01: 17 > pass).
   Nowe pokrętło `fightTradeDownPenalty` (25) w gałęzi `dies`; piny PMSSB-16
   zaktualizowane −11→−36 / 14→−11 (osąd hold bez zmian, bliżej projektowych
   „−55 dla 6/6→1/1").
4. **F-95/4** — ETB-pump lądu niewyceniony (SAN-01: Bridge 82 < basic 90).
   Nowe pokrętło `landEtbPumpPerPoint` (6/punkt) w `landPlayDelta`
   (precombat main + własny stwór; pusta plansza = zero premii, SAN-02
   zostaje basic).
5. **SIG-02 (obserwacja, bez fixu — M429)** — atak stadem 10 vs solo-exalted
   6 przy IDENTYCZNYM bilansie obrażeń (3): osąd „solo ≥ remis" spełniony
   w skutku; enumeracja podzbiorów ataku odrzucona (ryzyko grzechotek bez
   zysku taktycznego). Kotwice w `test/real-cards-batch78-e7.test.js`.

Testy: `test/real-cards-batch78-e7.test.js` (12 — piny PO + mutacje
„usuń czytelnika → RED" + 2 kotwice), `test/audyt-pmssb16-walka.test.js`
(2 piny z komentarzem PMSSB-95).

**PMSSB-95/2 (2026-12-19, po recenzji właściciela metody):** pętla przeliczona
jawnie jako osąd manualny (definicja PMSSB-90) — tabela T/C/S/K per karta
w §PMSSB-95 jest teraz częścią główną, fale konsekwencją. 4 sceny
uzupełniające brakujące wymiary (obrona Circle CIR-03/04, Hydrosurge poza
oknem HYO-02, Sigiled solo-vs-bloker SIG-03) — wszystkie zgodne z osądem
bez zmian kodu; sonda 22→26 scen, POMIAR_PO 26 nagłówków, PRZED 22
(nietknięta historia). Wymiar „biblioteka” rozliczony wprost jako N/A dla
batcha (żadna karta nie czyta biblioteki).
## Wpis właściciela dotrzymany

„Zwróć uwagę, że od E2 na Githubie jest czerwony fail CI" (2026-12-18) —
diagnoza: dryf golden-master (grzechotka remisów play_land po E2–E5,
landPlayDelta) — naprawione w `2136cb8`, bramka all 11356/11356, CI
`50316196859` **success**; push E7 (`72a6e11`) → CI `50326499362`
**success**. Kontrola koloru CI po KAŻDYM pushu — wykonana.

## Bramy (drzewo E8)

- fast `node tools/run-tests.mjs fast` — **11084/11084** (238 s);
- pełna bramka `node tools/run-tests.mjs all` — **11368/11368** (734 s);
- build — 83 moduły / **6287,1 kB** (`dist/mtg-table.html`);
- benchmark quick — **612/672 (91,1%)**: heuristic 83,6% vs aggro (280/336),
  98,5% vs random (331/336); aggro 55/336; random 5/336 (242 s);
- golden master — **bitowo zgodny** (`f44f318cfc800313…`, bez `--write` —
  fixture z naprawy CI zostaje);
- tie-audit `--gry=2` — profil **identyczny z PRZED** (worktree ec51dc7):
  play_land rozróżnialne 0, cast_spell bez remisów; GROZY
  trigger_target=6 pre-existing (poza zakresem batcha);
- CI GitHub — **success** na obu pushach sesji.

## Otwarte / notatki do kolejnych sesji

- PR #197 otwarty (3 sesje w jednym PR: audyt PR #195, pętla jakości,
  Batch 78) — scalenie decyzja właściciela.
- GROZY tie-audit `resolve_trigger_target=6` (6 par remisów przy różnych
  danych) istnieje PRZED batchem 78 — kandydat na pętlę jakości, nie jest
  związany z kartami 697–706.
- Archiwalne otwarte z poprzednich sesji: TWP-03, K6, Q1/Q4 (Batch 76),
  A5 latentne (patrz handoffy 2026-12-05c).
- Wycena bota przy flooredzie liczy 2 zamiast 1 (od PMSSB-60; dotyczy
  redukcji kosztu dokładnie = część generyczna) — odnotowane w E5 jako
  kandydat, poza zakresem batcha.

## Dopisek 2026-12-19 (PMSSB-96 — uwagi właściciela z testów)

- Po PMSSB-95/2 właściciel zgłosił z gier dwa findingi (seria B, C):
  **F-96/1** — kreatura z Bloodthirst bez haste (nośnik: Gorehorn
  Minotaurs, jedyna w katalogu; `bloodthirst` nie miała czytnika w bot)
  ma wchodzić w Main 2, nie Main 1 (CR 302.6/702.54a); **F-96/2** — cel
  triggera „can't block this turn" (nośnik: Goblin Battle Jester) ma mieć
  wartość krańcową — nie wolno wskazać stwora już niemogącego blokować
  (view `cantBlock`: aura/detain/druk/efekt EOT; albo tapniętego —
  CR 509.1b).
- Naprawa generyczna (ADR 0002): F-96/1 wpisany do ISTNIEJĄCEGO wzorca
  „warunkowe wejście z licznikami" (morbid) w `cast_permanent`, pokrętło
  `bloodthirstMain2HoldPenalty` (80), Main 2 bez premii morbidowskiej;
  F-96/2 predykat `inertCantBlockDelta` w `resolve_trigger_target`
  (single+multi), pokrętło `cantBlockInertTargetPenalty` (60) — 60 <
  kara za cel własny (−20−v), więc przy braku żywego wroga no-op bije
  samookaleczenie.
- **Nota rzeczowa OTWARTE (decyzja właściciela):** druk Hobble (PLS)
  odbiera blok TYLKO czarnym („can't block if it's black"); Bedhead
  Beastie (DSK) jest czerwony — w stanie z logu per Oracle MOGŁ blokować
  (silnik zgodny). Fala naprawia klasę naprawdę inertnych stanów;
  bezwarunkowe Hobble = zmiana danych wbrew drukowi.
- Kontrola: sonda 4 sceny + PRZED/PO w `docs/audits/PMSSB96_…`; testy 8
  (mutacje ×0 = PRZED, haste rejestrowo, tapnięty cel); fast 11092/11092
  (+8); golden `f44f318cfc800313…` bez dryfu (bez `--write`); plan pętli
  `docs/plans/PLAN_2026-12-19-pmssb96-uwagi-wlasciciela.md` (commit PRZED
  kodem); raport §PMSSB-96 + wiersz rejestru w `docs/PMSSB.md`.
