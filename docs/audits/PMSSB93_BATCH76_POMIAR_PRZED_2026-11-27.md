# PMSSB-93: pomiar PRZED (w toku, nie DONE)

Sonda `tools/pmssb93-batch76-sonda.mjs`, niezmienione heurystyki z `8356230`, wynik `tools/pmssb93-batch76-przed.json`. 28 syntetycznych stanów, wszystkie 10 kart mają co najmniej obserwację. Pula many już wyprodukowana, wszechkolorowa; to nie symulacja mana base ani prawdopodobieństwa dobrania. Obie biblioteki po 20, jawne życie, priorytet i stół w wyniku. Sonda sprawdza wykonanie KAŻDEJ oferty rzutu/aktywacji na osobnym klonie oraz rzeczywistego wyboru, a pełne oferty wraz z `damageDivision` zapisuje obok śladu bota. Ocena pojedynczego score nie dowodzi optymalnej gry. Żaden combat trick nie został tu nazwany sprawdzonym w walce, bo rzeczywistej deklaracji walki w tej pierwszej serii nie ma. Tryb bota jak w stole: lookahead 0, randomness 0.

Kontrola jakości fixture: pierwsza próbna wersja błędnie pominęła typy drukowanego Robota, przez co nie widziała legalnego trybu artefaktu; przed zapisaniem pomiaru uzupełniono typy, zweryfikowano token oraz faktyczną ofertę obu wystąpień target. Kopie Seven Dwarves są syntetyczne, nie dowodzą możliwości budowy talii w lokalnym singletonie. Część pozycji dostępnych wariantów i kontrastów z roadmapy pozostaje niewykonana.

## Wstępne osądy na widocznych scenach

- Keldon: Main 1 pass (suspend −16), Main 2 suspend +24, przy pełnym koszcie natychmiastowy cast +72,9027. Zgodne z wcześniejszą jawną decyzją właściciela H2, że suspend odkłada się do drugiej main; to NIE jest dowód, że cały model dalszej gry jest poprawny.
- Banner: draw w main −10, w end przeciwnika +14; przy wolnej manie zachowanie sensowne. Bez analizy alternatywnych instantów i wyczerpanej biblioteki nie zamykamy.
- Reflexes: bez walki bot nie rzuca; nie wiemy jeszcze, czy uratuje rzeczywistego blokera/atakującego.
- Flames: wybrał 1+1+1 (dwa śmiertelne cele i 1 w gracza) oraz trafienie gracza przy lethal; szczegóły podziału są w pełnej komendzie JSON, nie w skróconej etykiecie śladu.
- Wizard vs Dwarves: przy dwóch manach bot wybiera większe ciało. Monoist w obserwowanych main jest rzucany. Voice bez kosztu nie ma oferty; z nadmiarowym lądem najpierw zagrywa ląd. Scheming bez presji ma −10 — decyzja o możliwości dobrego surveil nadal wymaga sprawdzenia.
- Pinecone: dwa różne cele wroga wybierane razem (104 vs pojedynczy damage 82); własny token nie jest bezmyślnie niszczony. Na 2/2 Robot damage alone jest wystarczający (80), więc preferowanie go nie stanowi samo w sobie błędu; oba tryby są jednak w ofercie.

## F1 — podejrzenie, wymaga pinów i kontrastów

Przeciwnik ma jedyny 4/4 Robot (2/2 z dwoma licznikami +1/+1), bot ma dwa już wyprodukowane many, 20 życia, 20 kart biblioteki, żadnego innego ciała, Pinecone w ręce. W końcowym kroku przeciwnika bot **pasuje** (0); zniszczenie Robota −40, damage −30, oba −120. To rzeczywisty token artifact creature z poprawnymi typami, a wszystkie trzy oferty dają się wykonać. W tym stanie usunięcie 4/4 przed nadchodzącą turą jest mocnym wyborem, gdy niewykorzystana mana i tak wygasa; podejrzenie przyczyny: sztywna bramka drogich removali porównuje mana value tokena (0) z kosztem czaru, nie dostrzegając wielkości ciała/znaczników. Jednak trzeba sprawdzić 1/1, 2/2, niemodyfikowany 4/4, nontoken, indestructible, alternatywy i powtórzenia wariantów, żeby nie naruszyć decyzji właściciela o oszczędzaniu drogiego removal na małe tokeny. Main 1 na pustym stole nie jest równoważne end stepowi: przed walką lepiej zachować informację i manę.

Brak oceny końcowej, benchmarku PMSSB PO, kontrastów walki, mutate/pin i ewaluacji. Po ich wykonaniu raport należy rozszerzyć, nie oznaczać pętli DONE samą zieloną sondą.

## F1: zmiana i pomiar PO (pozostała pętla w toku)

Zawężony wyjątek tylko dla celowania z deskryptora `artifact_token`: w end stepie przeciwnika niszczalny wrogi token o mocy co najmniej dwukrotności kosztu jest dość groźny, by nie stosować kary wyłącznie za jego MV=0. Próg `removalTokenThreatCostMultiplier=2`, zero wyłącza nowy wyjątek; nie dotyczy innych typów celów, main1, własnych ani indestructible. Nadal obowiązują pozostałe sprawdzenia odstraszające (w tym regeneracja). To świadomie wąski model; nie jest ogólną oceną wszystkich dużych tokenów ani zamknięciem PMSSB.

RED: test decyzji na 4/4 pasował przed zmianą, nowy parametr był nieznany; GREEN: 22/22 celowane razem z dotychczasową zasadą Lich's Caress i regułami Pinecone. Rzeczywisty rzut oraz rozstrzygnięcie kończące się usunięciem tokena; kontrole 2/2 (damage), własny token, main1, indestructible i sztucznie podwyższony koszt czaru. Mutacja ustawieniem nowego pokrętła na 0 odtwarza dawny pass. Sonda `tools/pmssb93-batch76-po.json` na identycznych 28 stanach: tylko `pine-large-robot-end` zmienił ślad — pass 0 → destroy 88; tryb obu 8, damage −30. Pozostałe 27 bitowo identycznych śladów opcji i decyzji. Ograniczenia pierwszego pomiaru pozostają: sztuczna pula many, brak faktycznej walki i niepełna macierz, więc dalszy audyt oraz mirror/żywy tester są konieczne.

Dodatkowe testy Pinecone: po przeżyciu, przy prewencji obrażeń, po rzeczywistym cleanupie, indestructible i dies/exile. Pełny `npm test` 10 738/10 738; build 79 modułów / 6076,8 kB. Test slow oraz końcowe bramki po całości pozostały.

## F2: prawdziwa walka i odpowiedź na Shock — pomiar przed korektą

`tools/pmssb93-batch76-walka-przed.json` i sonda `tools/pmssb93-batch76-walka.mjs` (po F1, przed innymi zmianami). W walce wykonano prawdziwe deklaracje ataku i bloku: 2/2 Seven Dwarves blokuje 4/3 Etherium Abomination. Bot rzuca Reflexes na swojego (56 vs pass 0 i wrogi cel −182); klon z passem traci 2/2, podczas gdy rzut powoduje first strike i śmierć 4/3 bez otrzymania obrażeń. To poprawne, oba przebiegi rozliczone przez silnik.

Druga rzeczywista scena: przeciwnik rzuca Shock w 2/2, następnie pasuje. Dwa nietapnięte Plains pozwalają na Reflexes; bot pasuje (0) zamiast ratować (−37), po czym stwór ginie. Oddzielny klon z legalnym Reflexes ratuje stwora, który przeżywa z dwoma obrażeniami. To wyraźnie suboptymalne bez innych zasobów/reakcji w stanie. Należy zbadać wspólny model pumpów, prewencję, indestructible, inne źródła i pełne anty-over-fix PRZED zmianą; nie zakładać, że samo zagrożenie zawsze daje się uratować. Korekta powyżej: rzeczywisty Flames wybrał 1+1+1, a nie 2+1 — wcześniejszy opis był błędny mimo prawidłowej pełnej komendy w JSON.

### F2 PO i granice (2026-11-27)

Bez zmiany walki (56) ratunek przed Shockiem wybierany za 56 zamiast dawnego −37; efekt wykonany i rozstrzygnięty. `test/audyt-pmssb93-pump-ratunek.test.js`: 7 scen, w tym Savage Surge, aktywacja Snarling Wolf, indestructible, tarcza, obrażenia za duże i pokrętło ×0. Wyjątek generyczny `tempPumpStackSaveBonus=18` jest świadomie konserwatywny: tylko pojedynczy efekt damage z jedynym celem na stosie, bez znanego deathtouch/infect/wither, i tylko gdy delta wytrzymałości rzeczywiście zmienia śmiertelność; wiele wpisów, dzielenie i nieznane efekty nie są tu modelowane. `tools/pmssb93-batch76-po-f2.json`: wszystkie 28 wcześniejszych śladów bez zmiany.

`npm run test:all` początkowo 11028/11029: historyczny seed 4 dla opóźnionych triggerów w teście panelu przestał trafiać (również przy F2 ×0), zatem przeszukano seedy i zachowano tę samą asercję przy seedzie 1 — realny opóźniony Weftblade Enhancer widoczny w logu i panelu. Ponownie **11029/11029**, build 79 modułów/6079,5 kB, CR 565 numerów/6908 cytatów. Lustro 2 talie (`srodziemie`, `worek-basni`) × 3 seedy × obie strony, oba nowe pokrętła off vs domyślne: 6:6, 0 niedokończonych; mała próbka nie dowodzi równoważności. Żywy Tester zbudowanego artefaktu kaladesh vs srodziemie seed 42 zakończył po 250 krokach, 0 detektorów; Pinecone (tryb obrażeń) użyty przez bota, Flames dobierany przez gracza; nie jest to kontrola wszystkich trybów ani podziałów.

### F3 OTWARTE: konstrukcyjny UI Flames

Stwierdzony defekt po legalnych ofertach w prawdziwym silniku: `Flames` ma 3 obrażenia, `x` i `y` są legalnymi celami; podział x=1,y=2 jest legalny (`execute` przyjmuje), lecz `commandForDivisionSelection` zwraca null, bo generator oferuje tylko ziarna, a kreator szuka literalnie wyłącznie w ziarnach. `main.js` wówczas pozostaje w modalu, bez wykonania rzutu. Wymagana naprawa i test DOM od ogłoszenia przez wykonanie, plus kontrole płatności, legalności, limitu i innych czarów dzielących obrażenia. Jest to osobny etap — nie uważać F3 ani całego PMSSB-93 za ukończone.

### F3 poprawka konstrukcji kreatora (2026-11-27)

RED: `PMSSB93/F3` w mini-DOM włączył Zatwierdź przy x=1,y=2, lecz callback zwracał null. GREEN: `commandForDivisionSelection` odtwarza z jednolitego szablonu pole `damageDivision`, ograniczając wybór do widocznych kandydatów, budżetu, unikalnych ID i limitu. `execute` pozostaje ostateczną walidacją legalności i płatności. Mieszane ogłoszenia/koszty nie otwierają kreatora, by nie ukryć wyboru. Test przechodzi przez rzeczywisty renderer mini-DOM i silnik: oba cele giną; osobne testy nieaktualnego celu, braku many, błędnych kwot, wariantu Fiery Justice i kosztu mieszanego. Focused 117/117, fast 10749/10749, build 79/6081,1 kB. Pełnej ścieżki DOM głównej aplikacji dla tego konkretnego podziału jeszcze nie odtworzono.

### F4 OTWARTE: bot i niepełne ziarna Flames

Dodatkowy prawdziwy stan: u wroga `Goblin Piker` 2/1 (x) i `Seven Dwarves` 2/2 (y), 3 czerwonej many, Flames w ręce; bot wybiera 3 w y (33), niszcząc jednego. Legalny 1 w x + 2 w y zabija obu, ale nie ma go w ofertach (generator daje tylko 2 w pierwszego + 1 w drugiego). Sonda wykonała legalny wariant na klonie, jeszcze nie zbadano wszystkich dalszych skutków ani bezpiecznego sposobu oferowania kombinacji bez eksplozji. Nie mylić naprawy kreatora człowieka z poprawą bota; F4 wymaga odrębnego pomiaru, RED→GREEN, ograniczeń wydajności i anty-over-fix.

### F4: nowe ziarna par (2026-11-27)

`tools/pmssb93-flames-f4-sonda.mjs` i wyniki PRZED/PO odtwarzają pozycję, legalne pełne komendy i rozstrzygnięcie. PRZED wybór 3 w 2/2 (33) zabija jednego; alternatywa 1+2 była legalna i zabijała obu, lecz nie była w ofercie. PO 1+2 jest oferowane i wybrane (65), oba cele giną. Generator ogólnie dodaje dla każdego kandydata parę z najwyżej rangowanym **innym** kandydatem i orientacje koncentracji/zrównoważone; usuwa też duplikaty różniące się tylko kolejnością par. To liniowa liczba ziaren, nie pełna enumeracja: pary dwóch nieczołowych celów oraz część większych podziałów nadal mogą być niedostępne botowi, zaś człowiek może je konstruować (F3). Test bada 30 vs 60 stworów, unikalność i wykonywalność wszystkich ofert na klonach, brak many, rzeczywiste rozstrzygnięcie oraz wybrany podział. Focused 97/97, snapshot scoringu 4/4 bez regeneracji.

W 28 dotychczasowych scenach wybory pozostały te same; listy opcji zmieniły się w dwóch scenach Flames. `npm run test:all` **11037/11037**, build **79/6081,7 kB**. Nie przeprowadzono jeszcze kontrolowanego A/B kodu i dodatkowego live na nowym buildzie. Cały batch i PMSSB-93 pozostają otwarte.

**Kontrolowane A/B i live po F4.** Ten sam kod poza generatorem ofert `spells.js` z `9d61521` vs `c523e8d`, te same talie `kaladesh,srodziemie`, seedy 9300–9303, oba układy stron, bot heuristic vs aggro/random. Po 48 meczów w każdym ramieniu: przed 44/48, po 45/48, 0 niedokończonych; vs aggro 21/24 w obu, vs random 23/24 → 24/24. Wynik małej próbki nie dowodzi poprawy siły gry ani mechanizmu różnicy. Dokładne raporty `tools/quick-pmssb93-f4-{przed,po}.txt`. CR po F4: 565/6909 OK.

Żywy Tester na buildzie PO, 3 gry do naturalnego końca: kaladesh vs srodziemie seed 7 (Pinecone: tryb obrażeń), worek-basni vs dominaria-wrg seed 11, srodziemie vs kaladesh seed 13; w każdej 0 detektorów i 0 niewycenionych. Te 3 gry nie odtworzyły konkretnego dzielonego rzutu w głównym DOM i nie dowodzą pokrycia wszystkich kart i trybów.

### F5 OTWARTE: Seven Dwarves — wartość wielu kopii

`tools/pmssb93-seven-f5-sonda.mjs` i PRZED: świadomie syntetyczna plansza z 0 lub 2 własnymi kopiami (zasad singletonu talii nie zmieniamy). Obie ręce mają Seven Dwarves oraz Garruk's Companion, 2 many o odpowiednich kolorach i pustą planszę wroga. Bez kopii wybór Companion 3/2 trample (67,5036) nad Seven 2/2 (65,7027) jest uzasadniony. Przy dwóch już obecnych 3/3 bot wybiera tego samego Companion, ponieważ wycena Seven pozostaje 65,7027; rozstrzygnięcie alternatywy daje trzy 4/4, a wybrany Companion daje dwa 3/3 i jedno 3/2 trample. To mocny sygnał niewycenionej statycznej synergii, ale sceny nie odpowiadają legalnej talii z powtórzonymi kartami; kopie mogą powstać również w grze. Trzeba sprawdzić publiczne nazwy i warstwy/kopie/usunięte zdolności oraz rozróżnić przyrost wchodzącego od przyrostu innych; następnie RED→GREEN i anty-overfix. Nie twierdzimy, że F5 naprawiono.

### F5 PO: ograniczony model statycznych nazw (2026-11-27)

Generyczna premia czyta bezwarunkowe `other_creatures_named`, publiczną nazwę jawnego stwora/kopii i oddzielnie liczy staty wchodzącego oraz zdolności już obecnych stworów (druga część × `boardPayoffWeight`). Nie liczy wrogów, zakrytych ani zdolności usuniętych; ×0 `namedCreatureEntryWeight` odtwarza dotychczasowy wybór. Testy: zerowa liczba kopii, dwa syntetyczne własne, wróg/zakryty, skasowane zdolności, jawna kopia o innym fizycznym cardId, legalne wykonanie i trzy 4/4. PRZED przy dwóch wybrany Companion 67,5036 > Seven 65,7027; PO Seven 73,8027 i wybrany; bez kopii nadal Companion. `tools/pmssb93-seven-f5-{przed,po}.json` oraz kod sondy; tylko jeden z 28 wcześniejszych śladów zmienił score (bez zmiany wyboru). Model nie rozstrzyga wszystkich modyfikacji nazw, warunkowych zdolności ani przyszłych zmian stanu przed wejściem; kopie na starcie są syntetyczne, nie legalnym składem talii singleton.

Focused 19/19 z golden snapshot 4/4 bez regeneracji; `test:all` 11042/11042; build 79 modułów/6083,4 kB; CR 565/6909. Lustro `worek-basni`, 4 seedy × obie strony, pokrętło ×0 vs domyślne: 4:4, 0 niedokończonych; mała próba i singleton nie dowodzą pokrycia kopii. Żywy Tester na buildzie F5 i pozostałe kontrasty batcha pozostają otwarte.

Żywy Tester PO F5: `worek-basni` (człowiek sterowany testerem) vs `dominaria-wrg`, seed 13, do naturalnego końca; 0 detektorów i niewycenionych. Riverguard's Reflexes został rzucony przez testera na stwora przeciwnika (legalne, nie jest dowodem jakości heurystyki bota); nie wystąpiła badana wielokrotna synergia Seven.

### Keldon: kontrast kosztu i faktyczny cykl suspend (2026-11-27)

W prawdziwej pierwszej main bot przy trzech Mountainach rzuca Goblin Piker za dwie many (64,8018), a nie zawiesza (−16). Po rzeczywistych przejściach priorytetu i rozstrzygnięciu stwora w main 2 zostaje jeden nietapnięty Mountain i bot zawiesza Keldona (24 vs pass 0). Dalej test przechodzi priorytety, cztery własne upkeepy i obie zdolności na stosie: cztery zdarzenia zdjęcia licznika, następnie bot przyjmuje darmowy rzut, który rozstrzyga się jako stwór z haste i first strike. Rywal w tej scenie pasuje; to nie jest pełna gra bota przeciw aktywnemu przeciwnikowi.

Osobne testy sprawdzają brak oferty i odmowę wymuszonej komendy bez {R}, w upkeepie, turze przeciwnika i przy niepustym stosie; rzeczywisty Cancel kontruje darmowy rzut, a w faktycznej walce zawieszony Halberdier od razu atakuje i first strike pokonuje blokującego Hill Giant 3/3 bez obrażeń od niego. Testy łącznie z dotychczasowymi pinami suspend 14/14, fast **10762/10762**, build 79/6083,4 kB. To rozszerzenie weryfikacji, nie usunięcie znanych ograniczeń złożonych permanentów i podatków suspend.

### F6 OTWARTE: koszt removalu liczy się mimo drugiego uzasadnionego trybu

Nowy kontrast (`tools/pmssb93-pinecone-f6-sonda.mjs`, `tools/pmssb93-pinecone-f6-przed.json`, jeszcze bez zmiany kodu). W końcu tury przeciwnika bot dysponuje Pinecone i dwiema manami w puli, przeciwnik Pikerem 2/1 i tokenem Robot 2/2. Oba tryby na osobnych celach są legalne i w klonie bez odpowiedzi przeciwnika usuwają oba stworzenia. Bot jednak rzuca sam damage na Pikera (82), zostawiając Robota, bo wariant obu ma −8; kara za drogi hard removal na taniego tokena jest stosowana tak, jakby drugi tryb zużywał osobną kartę. Rzut w obu wariantach zużywa tę samą kartę i manę, więc przy założeniu braku odpowiedzi jest to gorszy wybór. Token 4/4 dostaje już wyjątek F1: oba 120 i oba znikają; gdy jedynym celem jest Robot 2/2, damage 80 jest sensowny. Ta sama anomalia występuje w main1. To nie dowodzi, że nie warto czekać w każdej pozycji, ani nie uchyla polecenia właściciela, by samodzielnego drogiego removalu nie marnować na małe stwory. Potrzebne RED, bezpieczne ograniczenie generycznej korekty i kontrole tego, czy obydwa efekty robią coś użytecznego i celują w różne obiekty. F6 i cały batch nadal otwarte.

#### F6: ograniczona poprawka i kontrola (bramka pełna w toku)

RED: rzeczywista decyzja dwóch różnych celów wybierała tylko Pikera, a nowe pokrętło nie istniało. Korekta nie usuwa reguły właściciela: w złożonym trybie `oneOrBothSlot` wyjątek dla kary stosuje się tylko, gdy inny wrogi stwór dostanie śmiertelne stałe obrażenia po uwzględnieniu tarcz, a odrębny wrogi token-artefakt da się zniszczyć i nie ma ward. Ten sam cel, nieletalne obrażenia, indestructible, regeneracja, shield i ward nie otwierają wyjątku. Parametr `modalIndependentRemovalWeight=0` przywraca stary score i wybór. To ostrożna heurystyka, nie pełny model odpowiedzi przeciwnika, wszystkich efektów zastępczych czy dodatkowych opłat.

PO w `tools/pmssb93-pinecone-f6-po.json`: 2/2 Robot + Piker, oba tryby **112** vs damage na Pikera **82**; obaj znikają po rzeczywistym rozstrzygnięciu. 4/4 Robot: oba 120 bez zmiany; sam 2/2 nadal damage 80, oba w ten sam cel −10. Testy 25/25, w tym wcześniejsze testy F1, Pinecone i golden scoring (bez regeneracji). 28 wcześniejszych scen ma bitowo niezmienione ślady; nie zawierały nowego kontrastu, więc nie są dowodem jego pokrycia. Pełna bramka i ponowna ocena w żywym artefakcie jeszcze trwają.
