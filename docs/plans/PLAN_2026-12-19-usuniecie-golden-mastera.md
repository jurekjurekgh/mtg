# Plan — czerwone CI w PR #199: usunięcie golden-mastera (testy slow typu „zamrożony fixture”)

**Status:** PLAN (własny commit przed kodem — TWP-03) · **Data:** 2026-12-19 ·
**Gałąź:** `arena/aacb5060-mtg`, PR #199 · **Zlecenie właściciela** (cytat):

> Zajrzałem na GH i niestety od 6b0776a jest tam czerwony fail CI. Chciałbym,
> żebyś znalazł przyczynę i jeśli to jest przyczyna wynikająca z błędnego seeda
> albo jakichś bezsensownych odwołań do golden standard to usunąć tego typu
> testy slow bo one nic nie wnoszą poza zjadaniem tokenów.

## 1. Diagnoza CI

- Job „test" w `.github/workflows/ci.yml` = `node tools/run-tests.mjs all`
  (ADRI 0019, pełne pakiet) — UWAGA: lokalne `npm test` = `run-tests.mjs fast`,
  który **pomija** manifest `slow`, więc fail nigdy nie wychodził lokalnie.
- Od `6b0776a` (E3a — świadome zmiany wycen untap/dmg) każdy run czerwony;
  anotacje GitHuba bez nazw, blob storage Actionsów niedostępne z sandboxa,
  więc reprodukcja dokładną komendą CI lokalnie: `node tools/run-tests.mjs all`
  → **2 faily, oba w `test/bot-scoring-snapshot.test.js`** („ślad bota ==
  zamrożony fixture (bit w bit)”, „każda partia zgadza się z fixture”).
- Szczegół faila: `ravnica-wur|innistrad-wu@1000` — **decyzje 463 vs 463
  i scoreSum 2680.4244 vs 2680.4244 IDENTYCZNE**; różni się wyłącznie hash
  kryjący pełną listę OFERT (w tym wyceny wariantów NIEWYBRANYCH). Gra bota
  się nie zmieniła — zmieniły się wyceny odrzuconych wariantów.
- Seedy (`SNAPSHOT_CONFIG.seeds = [1000, 1001]`) stałe, determinizm ADR 0005
  (bez `Math.random` i zegara) — **to NIE jest problem błędnego seeda**.

## 2. Klasyfikacja przyczyny (warunek zlecenia)

**„Bezsensowne odwołania do golden standard”** — potwierdzone:
- test porównuje hash bit-w-bit obejmujący wyceny wariantów NIEWYBRANYCH —
  każda ŚWIADOMA zmiana wycen (E3a/E3b, fale D/E/F/G) przesuwa hash przy
  IDENTYCZNYCH decyzjach i wyniku wybranej ścieżki;
- własny docstring przyznaje: „Hash i agregaty nie dowodzą jakości gry ani
  przyczyny dryfu” — rola = sieć bezpieczeństwa refaktoru B6 (sprzed 20+
  fal), nie miernik jakości („Jakość mierzy benchmark”);
- REJESTR ŚWIADOMYCH REGENERACJI w docstringu = 10+ ręcznych przemrożeń
  (`node tools/bot-scoring-snapshot.mjs --write`), każde z godzinną forenztyką
  per partia — ceremonia, którą właściciel właśnie skasował.

## 3. Zakres usunięcia (decyzja)

**USUWAMY rodzinę golden-mastera:**
1. `test/bot-scoring-snapshot.test.js` (ciężki test slow — koszt CI),
2. `test/fixtures/bot-scoring-snapshot.json` (zamrożony fixture),
3. `tools/bot-scoring-snapshot.mjs` (generator/porównywarka fixture — jedyny
   konsument = ten test; narzędzie bez ceremonii to martwy kod),
4. wpis `bot-scoring-snapshot.test.js` z `tools/test-manifest.json` (`slow`),
5. aktywna wzmianka w `AGENTS.md` („Golden-master pilnuje, że…”) + komentarz
   w `test/bot-params.test.js` twierdzący, że guard istnieje.

**NIE RUSZAMY (świadomie):**
- `test/bot-benchmark.test.js` — miernik JAKOŚCI z progami regresji (inna
  rola; sama dokumentacja golden-mastera wskazuje go jako miernik jakości);
- `test/audyt-bot-walka-remisy.test.js` i inne piny behawioralne ze słowa
  „fixture/golden” w komentarzach — to zwykłe piny stanu, nie zamrożone
  hashe;
- historii: `docs/audits/`, `docs/LESSONS*`, `PROJECT_HISTORY`, rejestr
  regeneracji w usuniętym pliku — muzeum (norma #5), odtwarzalne z gita;
- `tools/benchmark.mjs`, `tools/bot-tie-audit.mjs` — mierniki realne.

## 4. Co pilnuje jakości po nas (odpowiedź na „nic nie wnoszą”)

- ~11 400 pinów behawioralnych w trybie fast (kryteria akceptacji fal,
  mutacje),
- `test/bot-benchmark.test.js` (progi zwycięstw vs random/aggro),
- `tools/benchmark.mjs` (quick) + tie-audit jako pomiary na żądanie,
- ciche bramki: `node tools/run-tests.mjs all` (dokładna komenda CI) +
  `npm test` + `node tools/build.mjs`.

## 5. Kroki

1. E0 = ten plan (własny commit, push).
2. E1 = usunięcie rodziny + manifest + AGENTS.md/komentarz → lokalnie
   `node tools/run-tests.mjs all` musi wyjść **0 fail** (przed: 11409 pass
   + 2 fail) → jeden commit pushowany natychmiast.
3. E2 = docs (PMSSB-101, handoff, PROJECT_HISTORY) + body PR #199
   (`gh api -X PATCH ... -F body=@...`).
4. Obserwacja runu CI na GitHubie (blob logi niedostępne z sandboxa — status
   przez `gh pr checks 199`).
