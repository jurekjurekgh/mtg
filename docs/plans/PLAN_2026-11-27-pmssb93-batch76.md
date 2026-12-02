# PMSSB-93 — batch 76 (manualny przegląd przekazany do review)

**Wynik końcowy:** [osąd manualny wszystkich dziesięciu kart](../audits/PMSSB93_BATCH76_OSAD_KONCOWY_2026-11-27.md) opisuje moment, kontekst, dowód i znane ograniczenia. Po F15/F16 pełny pakiet 11120/11120, a ponownie uruchomione testy PMSSB-93 i rzeczywistych kart batcha 125/125. Zadanie przeglądu przekazano do review, nie twierdząc, że bot gra optymalnie w każdym stanie; wskazane przez właściciela problemy wyboru Shock/Pinecone, oferty Flames i surveil >5 zostały poprawione; ponowna pełna bramka 11128/11128. PR pozostaje otwarty; nie scalać. Zapisy „w toku” poniżej są historyczne.

**Korekta właściciela:** nie wymaga macierzy kontrastów ani analizy remisów; wcześniejsze traktowanie ich jako obowiązkowego celu było błędem. Właściwe zadanie to pełny manualny PMSSB z punktu widzenia pro-playera, szczególnie właściwy moment i faza rzucenia w kontekście konkretnej gry, zgodnie z definicją w `docs/PMSSB.md`. Dotychczasowe testy, sondy i częściowe poprawki nie dowodzą jego wykonania. Nie deklarować pętli jako zakończonej na ich podstawie. Bez B0 (ADR 0018).

Poniższe punkty i dziennik zachowano historycznie; ich macierz oraz triage remisów nie są wymaganiem właściciela ani warunkiem zakończenia. Przyszłą pracę prowadzić według korekty powyżej.

1. Pinecone: kontrast główna/faza przeciwnika/walka, lethal większego stworzenia vs mały cel, artefakt-token vs nietoken, oba cele i oba tryby na jednym obiekcie; sprawdzić rzeczywistą decyzję oraz wykonanie, identyfikować podwójne naliczanie wartości. Również wariant pass, brak celu, kartę konkurencyjną. Lethal może uzasadniać natychmiastowe użycie; przeciwnie, zwykły instant często warto trzymać do informacji po walce.
2. Seven Dwarves: pojedynczy i wiele własnych/wrogich, konkurencyjny early drop, atak/blok; projekt nadal ma singleton, więc sceny z kopiami jawnie syntetyczne.
3. Pozostałe osiem kart: wymiar czasu/celu/stanu/kosztu wg tabeli roadmapy, z N/A dla realnie niedostępnych wariantów; nie zamieniać oferty/score w ocenę jakości bez uzasadnienia stanu.
4. Wnioski F1…: jeśli stara decyzja jest błędna, pin RED rzeczywistą decyzją, poprawka generyczna, mutacja i powtórny pomiar PO. Jeśli brak usterki, jawny osąd i dowód, nie deklaracja na podstawie samej obecności scoringu. Każde ograniczenie w raporcie; brak pomiaru nie jest DONE.
5. Snapshot, tie-audit, mirror, żywy tester i pełne bramy po zmianach; wyniki w planie/raporcie i PR, bez merge.

## Stan wykonania po F5

F1–F5, pomiary, piny, testy, próby A/B i live opisane są w `docs/audits/PMSSB93_BATCH76_POMIAR_PRZED_2026-11-27.md`. Wykonane rzeczywiste deklaracje walki Reflexes i odpowiedź na Shock oraz kontrast konkurenta Seven (kopie syntetyczne), kreator Flames i próbka wyborów bota. Nie traktować tego jako pełnej macierzy ani zakończonego audytu; lista otwartych obszarów pozostaje w roadmapie.

Keldon: faktyczne zagranie konkurenta, cztery upkeepy, decyzja bota, counterspell i walka z first strike zostały dodane do dowodów (opis w raporcie). Nie zamyka to wszystkich interakcji suspend ani pozostałej macierzy.

F6 PRZED: w Pinecone bot wybierał jeden cel, mimo że legalny drugi tryb usuwał dodatkowego wrogiego Robota bez dodatkowej karty/many. Zachowano ogólną zasadę właściciela o tanich celach removalu.

F6: ograniczona korekta score drugiego niezależnego celu (pokrętło ×0 i anty-overfix), 25/25 celowanych, PRZED/PO w audycie; test:all 11052/11052, build 79/6085,7 kB, CR 565/6909, lustro 4:4/8 i Żywy Tester bez detektorów (bez sceny F6). Nie uznawać za DONE całej macierzy.

Voice: rzeczywiste okno kosztu po ręcznie wybranym rzucie, kontrast 0 vs 8 lądów i kontra po zapłacie (20/20 celowanych); timing decyzji o samym rzucie pozostaje do dalszego audytu.

F7: prawdziwa ścieżka głównego artefaktu ujawniła, że F3 nie był osiągalny — brak grupowania bez `targets`. RED→GREEN, 24/24 celowane i klikalny artefakt w jsdom od panelu do rozstrzygnięcia nieobecnego ziarna (scena ustawiona testowo), szczegóły w audycie. Pełne bramki po tej zmianie pozostają do wykonania.

F8: wąski wyjątek dla samodzielnego surveil z jedną kartą, brakiem innych zasobów i planszą podstawowych lądów; ×0 i anty-overfix, rzeczywiste źródła many, PRZED/PO i ograniczenia w audycie. Pełne bramki w toku.

F9: po realnym ataku 6/7 Pinecone palił kartę za nieletalny chip; przed/po i klony walki w audycie. Wąski wyjątek ×0, lethal i blok zachowane, 4/4 oraz 47/47 z sąsiadami, nowy pełny test i evale w toku. Osobne trwałe 8/8 dla Bannera, Monoist, Wizard, Seven i wyboru Scheming; rzut Scheming wymuszony, kopie Seven syntetyczne. To nie dowód wszystkich kontrastów tabeli.

Po F9 lustro 4:4/8, Żywy Tester seed 7 naturalny koniec i 0 detektorów oraz syntetyczna klikalna ścieżka Flames bez błędów; brak dowodu wystąpienia F9 w losowej partii. Voice: dodatkowe 2/2 faktyczna decyzja o rzucie, konkurent i 0–3 biblioteki, poza pełną bramką już uruchomioną. Szczegóły w audycie.

Wyniki F9: full 11073/11073 (bez dodanych po starcie 2 testów Voice), fast 10791/10791 (z Voice), build 79/6088,6 kB, CR 565/6909; 3 dodatkowe testy Monoist osobno 3/3 po obu bramkach. Golden bitowo zgodny. Jawny tie-audit 12 partii: 6 rozróżnialnych, 70 równoważnych, 7 bez danych — wymagają dalszego triage, nie fałszować jako 0. Pełne ograniczenia i pokrycie w audycie; macierz pozostaje w toku.

F10: odkryto i poprawiono błędne utożsamienie surveil z mill (dawny pin Mirelurk wymagał złego wyniku); rozdzielono zdarzenie wejścia do grobu, dodano ograniczony trigger `you_surveil` po zakończeniu, obsłużono pustą bibliotekę i surveil 0. Źródła, RED/GREEN i ograniczenia w audycie; 103/103 celowanych z goldenem, pełne bramki po zmianie do wykonania. Zbudowany UI w scenach syntetycznych: Pinecone cztery kombinacje do resolution oraz Scheming surveil 5 i dowolny porządek. Dodatkowe 3/3 Reflexes.
Bramki po F10: fast 10805/10805, oddzielny slow 284/284, build 79/6089,8 kB, CR OK, powtórne trzy sondy panelu 6/6 scen i 0 runtime errors. To dwa odrębne przebiegi fast/slow, nie deklaracja `test:all`. Żywy Tester po F10, pozostała macierz i trzy niewyjaśnione sygnały remisów pozostają otwarte.

Po F10 ponowiony Żywy Tester: seed 7, 231 kroków, 0 detektorów, Pinecone wyłącznie damage. Replay pozostałych trzech różnic remisów oraz kontrfakty atak/nieblok/blok przez legalne komendy przy ręcznym pass: nie klasyfikują automatycznie decyzji jako błędnej. W sumie 6/6 sygnałów ma widok, ale triage jest częściowy, 7 bez projekcji nieocenionych. Nowe 11 scen realnych źródeł dla Wizard/Monoist/Banner/Keldon, zapis pełnych ofert i wykonanego wyboru, 22/22 testów sąsiedztwa; konkretne ograniczenia w audycie. Wymagana macierz i końcowa pełna bramka nadal otwarte.
Dodatkowo odtworzono 7 decyzji bez projekcji: 6 porządkowania triggerów (w tym dwa niezależne ETB Static Net potwierdzone Oracle) i aktywacja Skeleton vs pass. Reprezentują trzy pary + jedną aktywację, a nie dowód równoważności; wymagają analizy okien/odpowiedzi, więcej w raporcie.
W kontrfaktycznym replayu skorygowano pomyłkę opisu: remis Scarab/Voice dotyczy Mobile Garrison (untap), nie Voice; przy pass oba te cele dają 5 obrażeń. Jednocześnie rzeczywista poprzedzająca decyzja Voice odnalazła F11: nieatakujący Citizen vs atakujący Voice, score −23 vs −26, przy pass 5 vs 7 obrażeń. PRZED zapisany, potencjalna poprawka wymaga uwzględnienia osłabiania dużych stworów; RED/GREEN jeszcze niewykonane.
F11: RED 1/3 → GREEN 6/6 i 59/59 z sąsiadami/golden. Oferta dla pojedynczego numerycznego ustawienia bazy przekazuje hipotetyczną zmianę efektywnego P/T; bot wycenia zysk/stratę i atak, ×0 wraca do starej decyzji. Faktyczny replay Voice: Citizen −23 → Voice 66, dwie dodatkowe obrażenia przy jawnie przyjętym braku odpowiedzi; 28 wcześniejszych śladów bitowo zgodnych z po-f5. `test:all` przed F11 11092/11092; po F11 pełna brama/build/UI i lustro uruchomione, jeszcze bez wyniku. Ograniczenia i kontrfakty w raporcie.
F11 mirror 4:4/8 (mała próba), tie-audit po 12 partiach 6 różnic/71 równoważnych/7 bez projekcji; trajektoria partii różni się, nie dowód zamknięcia. Pełna brama w toku.
Po F11 `test:all` 11098/11098, build 79/6092,1 kB, golden i CR OK; 6/6 scen panelu bez runtime errors. Żywy Tester po F11 w toku; pętla nadal otwarta.
Żywy Tester po F11, dominaria-ub vs worek-mroczny seed 4012: 229 kroków/0 detektorów. W innej scenie Voice wybrał atakującego Citizen (+3 mocy), po bloku Garrisona łączne obrażenia były lethal; nie jest to replay stanu F11 ani test ×0. Macierz nadal niekompletna.

**Kontynuacja po korekcie właściciela — F12:** manualna analiza Bannera znalazła stan 2 życia, pusta ręka, brak własnych stworów i lethal z jednego Pikera, w którym dobór we własnej głównej pozwala wykorzystać dobranego Healer przed walką. Kontrolowany kontrfakt i wąska generyczna premia, ×0, RED→GREEN 5/5 oraz 14/14 z sąsiadami są opisane w audycie. Dobierana karta jest ukryta i porównanie jest warunkowe na brak odpowiedzi. Po F12: `test:all` 11103/11103, build 79/6093,8 kB, sondy panelu 6/6 bez błędów, Żywy Tester seed 7/231 kroków/0 detektorów. Pełna pętla nie jest zakończona.

Pinecone: przeprowadzono warunkowe legalne kontynuacje z konkurującym Shockiem oraz ukrytym Hill Giantem, także z wyborem pass. Odróżniają oszczędność removalu i tempo od wartości exilu, ale nie uzasadniają jeszcze ogólnej zmiany. Szczegóły i ograniczenia w audycie.
Lustro F12, `tarkir-wur`, 4 seedy × obie strony: 4:4/8, 0 niedokończonych; mała próba, brak dowodu wystąpienia F12.

F13 w toku: wykryto i naprawiono wąski przypadek śmiertelnego napastnika (Piker zdolny zaatakować vs większy Giant z chorobą), 6/6 nowych i 21/21 z sąsiadami, prawdziwe passy i walka, ×0; `test:all` 11109/11109 (bez późniejszego RED F14), build 79/6095,0 kB, UI Pinecone 4/4 bez błędów. Przy tej samej pozycji nadal otwarty wybór Pinecone zamiast wystarczającego Shocka — ręczny Shock zachowuje Pinecone i ma lepszą kontrolowaną kontynuację, ale nie wolno globalnie pomijać wartości wygnania i reakcji. Szczegóły w audycie.

Nowy sygnał Reflexes: bot odmawia legalnego ataku 2/1 na gracza z 2 życia i jedynym 3/3, mimo dostępnego opłacalnego first-strike triku oraz pustej ręki/przy braku many rywala. Odtworzono oba legalne bloki i reakcję bota; szczegóły w audycie. Zapisano test RED; poprawka musi ostrożnie ocenić pełną walkę, koszt i ryzyko.
F14: RED→GREEN 5/5, 21/21 z sąsiadami. W wąskiej, jawnej scenie wymuszonego bloku bot uwzględnia opłacalny first-strike trik w ręce i atakuje, a Reflexes rzuca dopiero po bloku. Obie legalne kontynuacje i ×0 zachowane w sondach; ograniczenia w audycie. Pełny przebieg po zmianie 11114/11114 (bez późniejszych RED F15/F16), build 79/6098,5 kB, UI 5/5 bez błędów; pętla pozostaje otwarta.
Scheming: nowy RED ujawnia, że przy surveil 5 bot nie dostaje 119 legalnych permutacji bez oddania karty, chociaż walidator je akceptuje. Kontrolowany replay porównuje dobór i wystawienie Wizard vs Giant przy tej samej piątce; oferta, nie wiedza przed surveil, jest źródłem ograniczenia. Poprawka w toku po zakończeniu bramek F14.
Monoist/Pinecone: jawna kontrolowana walka na 2 życiach wykazała osobną lukę poza F13 — latacz zabija nad naziemnym blokerem, podczas gdy większego Gianta można zablokować. Dwa legalne cele i przeprowadzone bloki są w audycie; test RED zapisano, bez nowej poprawki; wymaga ostrożnego modelowania bloków.
F15/F16 lokalnie zaimplementowane: pełne układy przy dokładnie pięciu kartach (nie rozszerzono eksplozji N>5) i wąska obrona przed dwoma napastnikami z jednym legalnym blokerem; testy celowane zielone. Pełny pakiet 11120/11120, build 79/6101,1 kB, UI 6/6; dopisany po pełnym przebiegu test N=6 przeszedł osobno. Zmiany wymagają publikacji; nie zamykają ręcznego PMSSB.
