# Przygotowanie batcha 76: karty 676–685

PR #192, gałąź `arena/573549e6-mtg`. Zadanie przygotowawcze na zlecenie właściciela; implementacja kart nie rozpoczyna się w tym etapie.

## Etapy przygotowania

1. Przeczytać zasady repo, poprzedni batch i audyty, w tym ustalenia oraz rzeczywisty przebieg PMSSB; odróżnić dowód wykonania od obietnic zawartych w roadmapach.
2. Sprawdzić 10 wskazanych kart: źródła Oracle/rulingi, numery wydruków, plan właściciela, istniejącą implementację i mechaniki. Nie zgadywać danych, odnotować niedostępność źródeł.
3. Zapisać ustalenia i szczegółową roadmapę wdrożenia etapami, z kryteriami RED→GREEN, wzajemnymi zależnościami, testami, buildem i prawdziwą pętlą PMSSB dla każdej karty, bez zastępowania jej samymi testami strukturalnymi lub samą deklaracją.
4. Komitować i wypychać każdy ukończony fragment osobno; zakończyć kontrolą spójności i zaktualizować PR #192. Bez pełnego B0 (ADR 0018) i bez wdrażania kart w ramach przygotowania.

## Rezultat przygotowania

- [Analiza batcha 75 i PMSSB-92](../audits/BATCH75_WNIOSKI_DLA_BATCH76_2026-11-27.md) — co rzeczywiście sprawdzono, braki i konkretne zabezpieczenia procesu.
- [Roadmapa batcha 76](PLAN_2026-11-27-batch76-roadmapa-676-685.md) — dane 10 druków i rulingów, rozpoznanie kodu, zależności, scenariusze reguł i macierz planowanej pętli pro-playera.
- Oracle i rulingi odczytano online; formalne snapshoty kart, aktualny CR wymagany przez ADR 0030, implementacja, testy oraz rzeczywisty PMSSB należą do dalszych etapów. Ten dokument nie oznacza ich wykonania.
