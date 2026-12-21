# Plan 2026-12-19: Usunięcie worków (rewolucja worków) — właściciel, godz. wieczorna

## Cel (zlecenie właściciela, 2026-12-19)

Worki (`worek-basni`, `worek-dziki`, `worek-legend`, `worek-mroczny`) — przejściowe
talie-motywy z ADR 0023 — są **przestarzałe**. Nowa zasada:

- karty z planów, które **nie osiągnęły progu 15 wspieranych kart**, **nie trafiają
  do żadnej talii** — „leżą z boku" w katalogu i czekają na przekroczenie progu;
- taliami są **wyłącznie plany łapiące się na limity** (≥ 15 kart nielandowych;
  ≥ 30 nadal dzielone kolorystycznie — ADR 0024);
- przebudować `tools/generate-plan-decks.mjs` (usunąć `WOREK_DECKS`/`WOREK_NAMES`)
  i **usunąć worki** z `decks/`, README, testów i narzędzi.

Decyzja utrwalona w **ADR 0033** (zastępuje mechanikę worków z ADR 0023 §4;
ADR 0023 §1/§2 i ADR 0024 pozostają w mocy).

## Fale

### F1 (ta sama sesja) — przebudowa + bramka
1. **Fixture** regresji L48 (`test/fixtures/decks/pmssb66-mirror-3035.txt`) —
   kopia ostatniego `worek-mroczny.txt` (scenariusz „Brak kolorowej many",
   seed 3035, `test/audyt-pmssb66-brak-kolorowej-many.test.js`) zachowana jako
   snapshot; test i `tools/pmssb66-mirror.mjs` wskazują fixture.
2. **Generator**: bez `WOREK_DECKS`/`WOREK_NAMES` i bez minimum worków; plan
   ≥ 15 kart → talia (`SINGLE_PLAN_DECKS` nadpisuje nazwy/pliki, `slugifyPlan`
   reszcie); plan < 15 → karty **poza taliami** + czytelny raport „czekających"
   (`waitingPlans`) w wyjściu generatora (widoczny ślad, nie cichy no-op — L21).
3. **Regeneracja** `decks/` (28 talii planowych; 4 worki kasuje main generatora
   jak martwe pliki).
4. **Testy** (mapa poniżej) — nowa semantyka: „karta planu ≥ 15 jest w talii
   planu; karta planu < 15 jest w ŻADNEj talii" (E7/2, batch47 `curate-stx`,
   batch77-e1 Oscorp, transpozycja, m181); pary/ścieżki z workami → repointy.
5. **README.md**: usunąć sekcję „Worki" (tabela 4 wierszy — piny M203/7 + A47);
   `decks/README.md`: nowe zasady przydziału (bez worków).
6. **`node tools/run-tests.mjs all`** (komenda CI) → commit → push.

### F2 — dokumentacja i PR
- `docs/PMSSB.md` (wpis rewolucji worków), `docs/setup/HANDOFF_...md`,
  `docs/PROJECT_HISTORY.md`, body PR #199 (PATCH).

## Mapa zmian (rozpoznanie 2026-12-19)

Realne odwołania do worków (reszta z ~46 plików to narracja historyczna — muzeum):

| # | Plik | Co | Zmiana |
|---|------|-----|--------|
| 1 | `tools/generate-plan-decks.mjs` | `WOREK_DECKS`, `WOREK_NAMES`, min. worków | rebuild (F1/2) |
| 2 | `test/m181-auto-awans.test.js` | awans z worka, błąd minimum | nowa semantyka progu + `waitingPlans` |
| 3 | `test/batch77-spojnosc-katalogu-i-talii.test.js` | E7/2 mapa plan→worek | reguła „talii planu albo żadnej" |
| 4 | `test/transpozycja-ikoria-fiora.test.js` | `WOREK_DECKS.Ikoria` | usunąć import + 2 asercje |
| 5 | `test/batch47-kart.test.js` | `curate-stx` → `worek-legend.txt` | Arcavios (13) czeka → `[]` |
| 6 | `test/real-cards-batch77-e1.test.js` | Oscorp w `worek-dziki` | SRW (9) czeka → w żadnej |
| 7 | `test/real-cards-batch59.test.js` | p2 = `worek-dziki` (przeciwnik Bird) | repoint na talię planu |
| 8 | `test/audyt-bot-walka-remisy.test.js` | para `dominaria-ub/worek-mroczny` | repoint pary |
| 9 | `test/audyt-pmssb66-brak-kolorowej-many.test.js` | `decks: ['worek-mroczny']` | fixture L48 |
| 10 | `test/audyt-pr177-a47-readme-decks.test.js` | `names` z 4 workami | − worki |
| 11 | `test/audyt-pr185-f22-martwe-nazwy-talii.test.js` | `AUDIT_PAIRS` 12 par, podzbiór bramki | repoint par (12 zostaje) |
| 12 | `tools/bot-tie-audit.mjs` | `AUDIT_PAIRS` (4 pary z workami) | repoint par |
| 13 | `tools/pmssb66-mirror.mjs` | `decks: ['worek-mroczny']` | fixture L48 |
| 14 | `README.md` | sekcja „Worki" (4 wiersze) | usunąć |
| 15 | `decks/README.md` | zasady (worki, awans) | nowe zasady |
| 16 | `tools/benchmark.mjs:100` | filtr `!worek` (już bezużyteczny) | usunąć martwy filtr |

**Świadomie niezmieniane (muzeum / archiwum pomiarów — poza bramkami):**
`tools/pmssb79-mirror.mjs`, `tools/pmssb93-*.mjs` — jednorazowe skrypty
pomiarowe; ich pary decków zapisują **historyczne pomiary** (cyfry w PMSSB) —
podmiana par sfałszowałaby ślad pomiarowy. Narracja w tytułach/komentarzach
testów historycznych (`m212`, `audyt-pr93-*`, `audyt-pmssb35`, …) zostaje.

## Piny do odświeżenia po regeneracji

- **M203/7 + A47** (`README.md`, tabela „Talie"): wiersze `| plik | nazwa | kolory | total | basic | nieland |`;
  nieland = total − basic (utility-lądy się liczą). Regeneracja może ruszyć
  liczniki splitów — wiersze przepisać z nowego wyjścia generatora.

## Zasady sesji

Małe commity; push po zielonym; bramka = `node tools/run-tests.mjs all`;
`git log --oneline -3` vs `origin/arena/aacb5060-mtg` przed każdym commitem
(kontrola rewindów). L21: cichy no-op to defekt — „czekające" plany mają
czytelny raport w wyjściu generatora i testy nowej semantyki.
