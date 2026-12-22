# Plan sesji — audyt PR #193 i pętla jakości

Data: 2026-12-02. Gałąź `arena/8933e76f-mtg`, baza `28eec66` (PR #193
scalony w `main`). Tryb ADR 0020/0021; jeden PR, przyrostowe commity,
bez samodzielnego merge.

## Rozpoznanie

Najnowszy scalony PR to **#193** (kommit `28eec66`, baza `d8df6d5`).
Zakres: audyt PR #192 (F-192/1 CLI Scheming PO), korekta combat tricków
(Q1a/Q1b/Q2), surveil (Q3a/Q3b) i konstrukcyjna reprezentacja ofert
(Q3c/Q3d/Q3e) — dzielonych obrażeń i modalnych celów bez kombinatorycznej
enumeracji w `PlayerView`. Mapa REST: **45 plików**. Najnowszy handoff
2026-12-02 dotyczy tego PR, ale jest skrótem, nie źródłem prawdy —
audyt musi sprawdzić stan po #193 wobec stanu na jego starcie.

## Etapy / kolejność commitów

- [x] E0 — bazowe `npm test` i `npm run build`; osobny commit tego planu,
  push i draft PR przed zmianami kodu.
- [x] E1 — mapa 45 plików wobec diffu #193, przegląd logiki każdego
  zmienionego pliku (engine, kontrolery, stoł, testy, narzędzia,
  dokumentacja); raport `docs/audits/AUDYT_PR193_2026-12-02.md`.
  Rozróżniać przejrzane od oczekujących; testy nie zastępują czytania diffu.
- [x] E2 — potwierdzone błędy: reprodukcja RED → minimalna naprawa → GREEN,
  kontrole przeciw nadmiernemu ograniczaniu. Każda osobno: fast + build,
  commit + push. Przed zmianami regułowymi źródła online wg ADR 0030.
- [x] E3 — po audycie dozwolona pętla jakości: Żywy Tester na zbudowanym
  artefakcie (także lektura transkryptów), poprawa narzędzia przy brakach.
- [x] E4 — pełna brama `npm run test:all` na nieruchomym drzewie,
  szybki benchmark, aktualizacja opisu PR, historii i świeży handoff.

## Kryteria i ryzyka

Logi wyłącznie ignorowane `.arena/`, w czacie krótkie podsumowania.
Nie podnosić progów, nie regenerować golden-mastera w celu ukrycia dryfu.
Nie dodawać kart z własnej inicjatywy ani hipotetycznych rozszerzeń jako
zamiennika sprawdzenia istniejącej kolekcji. Pełny B0 wyłącznie na
polecenie. Brak sieci do źródła reguł blokuje zmianę regułową, nie
uzasadnia cytatu z pamięci. Duży diff wymaga inwentarza REST i jawnie
stanu postępu.

## Pomiary bazowe

Na `28eec66`: fast **10887/10887**, 0 fail/skip (~210 s); build
**81 modułów / 6125,1 kB**, RC=0. Plan bez zmian kodu produkcyjnego.

## Stan audytu

Wnioski i stany etapów dopisuje się tu kumulacyjnie po każdym etapie.

## Stan po audycie

- [x] E1 — audyt 45 plików, raport `docs/audits/AUDYT_PR193_2026-12-02.md`.
  Brak potwierdzonej regresji. Znalezienie latentne `choose()` (n≥56,
  bez zasięgu w katalogu ≤52) — bez zmiany kodu, LESSONS L196.
- [x] E2 — brak potwierdzonej regresji do naprawy: brak RED→GREEN.
- [x] E3 — pętla jakości: do wyraźnego zlecenia właściciela (Żywy Tester
  na zbudowanej aplikacji).
- [x] E4 — pełna brama `npm run test:all` **11171/11171**, RC=0.
  Bazowe fast **10887/10887**, build **81 modułów / 6125,1 kB**.

> **Higiena 2026-12-22 (PR #202):** E2 zamknięte — audyt nie potwierdził regresji.
> E3 wykonała sesja `PLAN_2026-12-04-powtorka-audytu-pr193.md` (8/8), która
> uznała czekanie na osobne zlecenie za sprzeczne z ADR 0021 pkt 4.
