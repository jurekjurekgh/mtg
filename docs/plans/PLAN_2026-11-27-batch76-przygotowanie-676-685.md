# Przygotowanie batcha 76: karty 676–685

PR #192, gałąź `arena/573549e6-mtg`. Zadanie przygotowawcze na zlecenie właściciela; implementacja kart nie rozpoczyna się w tym etapie.

## Etapy przygotowania

1. Przeczytać zasady repo, poprzedni batch i audyty, w tym ustalenia oraz rzeczywisty przebieg PMSSB; odróżnić dowód wykonania od obietnic zawartych w roadmapach.
2. Sprawdzić 10 wskazanych kart: źródła Oracle/rulingi, numery wydruków, plan właściciela, istniejącą implementację i mechaniki. Nie zgadywać danych, odnotować niedostępność źródeł.
3. Zapisać ustalenia i szczegółową roadmapę wdrożenia etapami, z kryteriami RED→GREEN, wzajemnymi zależnościami, testami, buildem i prawdziwą pętlą PMSSB dla każdej karty, bez zastępowania jej samymi testami strukturalnymi lub samą deklaracją.
4. Komitować i wypychać każdy ukończony fragment osobno; zakończyć kontrolą spójności i zaktualizować PR #192. Bez pełnego B0 (ADR 0018) i bez wdrażania kart w ramach przygotowania.
