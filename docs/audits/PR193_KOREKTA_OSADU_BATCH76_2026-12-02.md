# PR #193 — korekta osądu Batch 76 po uwagach właściciela

## Obowiązujący osąd — sprostowanie nadmiernego zakazu

**Pompowanie nieblokowanego atakującego oraz ratowanie pumpem poza walką
są poprawnymi zastosowaniami.** Właściciel wyraźnie sprostował ten punkt.
Nie oznacza to, że każde takie zagranie jest opłacalne; decyzja wymaga
osądu sytuacji, zagrożeń, kosztu karty/many i alternatyw.

Agent błędnie zawęził zgłoszenie niegospodarnego Reflexes do wymogu
„wyłącznie nowego zabójstwa” i błędnie zmienił istniejące testy pod ten
zakaz. To nie obowiązująca polityka właściciela. **Wycofano całe weto
`combatTrickCastVeto` i dodatkową gałąź punktowania zależną od tego weta.**
Przywrócono istniejące scenariusze i oczekiwania sprzed `acbe639` w testach
PMSSB22/40/82/85/93, A38, M179/M218, batch 54/55, Epic Experiment i mgły.
Zachowano niezależną korektę błędnej fixture bloków w teście mgły:
odrzucone `declare_blockers` z polem `blockers` zastępuje jawna fixture
wyceny po blokach. Nie traktujemy odrzuconej komendy jako wykonanego bloku.

Nowe strażniki faktycznie wykonują pump nieblokowanego atakującego dla
lethala oraz ratunek Brute Force przed Shockiem poza walką. Na kontrolerze
z `ba8e57e` **RED 4/6** (oba poprawne zastosowania zablokowane); po usunięciu
weta **GREEN 6/6**, z sąsiadami timingu/ratunku/M218/mgły **45/45**.
Usunięto nowe asercje wymagające bezwzględnego zakazu tych kategorii.

Przeczytanie 205 plików i zielone testy nie dowodzą „100% CR”, poprawności
wszystkich modali ani poziomu pro-playera. **Nie udzielamy takiej gwarancji.**
Inwentarz D/S opisuje metodę, nie certyfikat poprawności.

## Zachowana niezależna poprawka CR 510.4

W rzeczywistej walce 1/4 first strike vs 3/3 po pierwszym kroku wróg ma 1
obrażenie. Model ponownie liczył first strike i widział fikcyjne nowe
zabójstwo po Reflexes. PlayerView dostał publiczną flagę
`combat.regularDamageOnly` i kopię `firstStrikeAtStart` z istniejącego stanu.
Po usunięciu weta OBA wspólne modele (`combatOutcome` i wariant z keywordami)
przekazują timing do symulatora. Nie zmieniono reguł `resolveCombatDamage`.

Po samym cofnięciu weta, bez przeniesienia timingu: **RED 5/6**, model
znów wybierał bezwartościowe Reflexes (55 vs resolve_combat 50). Po poprawce
nie liczy ponownego first strike. Nowy first strike między krokami nie
odbiera zwykłego ciosu stworowi nieobecnemu w snapshocie; double strike
nadal ma wartość i daje rzeczywisty drugi cios, sprawdzony wykonaniem.
Dalsza kontrola Q2 wykazała rozjazd: model statystyk uwzględniał kombinację,
ale model keywordu nie. Sam double strike nie dobijał ofiary, z +1/+0
już tak, a bot dostawał karę za pozornie jałowy keyword. Dodano kontekst
P/T z aktywnych nóg tego samego wariantu na faktycznie wybranego odbiorcę.
RED 5/6 (Violent 49 vs resolve 50) → GREEN 6/6 (65 vs 50), teraz test WYMAGA
wyboru bota i rzeczywistego zabójstwa. Wagi, progi i fixture nietknięte.
Fast 10852/10852, build 79/6105,5 kB; sąsiedzi 40/40. Nie dowodzi to optimum
wszystkich kombinacji; potwierdza naprawę konkretnej niespójności modelu.

Podstawa: literalne CR 510.4 z pobranego w tej sesji mirroru
`nwgarne/mtg-data/rules/cr-raw.txt`, SHA256
`d7cdcc11f2b7ab88b1164791dd0cafb6bf0c4e1f0863e0ee6abca2d3a7fb7674`.

## Aktualne bramy po wycofaniu nadmiernego ograniczenia

- fast **10852/10852**, 0 fail/cancel/skip; build **79 / 6104,4 kB**, RC=0;
- golden-master i test modala **6/6**, bez regenerowania goldena,
  zmiany seedów, progów ani wag;
- pełna brama po sprostowaniu jeszcze nieuruchomiona; poprzednia miała
  **11141/11145** (2 golden i 2 modal), quick **603/672**. To wyniki
  ODRZUCONEJ restrykcji i nie dowodzą jakości bieżącego drzewa;
- replay seed 194 z brakiem Reflexes (Survivor 4 zamiast 6) również dotyczy
  odrzuconej restrykcji. **Nie jest dowodem naprawy ekonomii zgłoszonego
  ruchu w aktualnym kodzie.** Nie oznaczamy tego findingu jako zamkniętego.

## Manualny przegląd dziesięciu kart — co rzeczywiście wiemy

Ponownie odniesiono definicje w `src/cards/card-data.js` do zapisanych
wycinków `docs/cards/scryfall-*.json`, przeczytanych implementacji i scen.
To nie nowe pobranie wszystkich druków i rulingów online. Poprzednia sesja
udokumentowała pobrania źródeł; w tej sesji niezależnie odświeżono CR z
mirroru i rulingi Keldona. Nie utożsamiamy wtórnego snapshotu z pełnym API.

1. **Tormenting Voice** — MV2, sorcery, dodatkowe odrzucenie jednej karty,
   potem dobór dwóch. Odrzucenie jest kosztem rzutu, nie efektem i nie może
   odrzucić rzucanego Voice. Sprawdzono płatność i rodzinę rzutów z kosztem.
   Dobór nie jest gwarantowany po skontrowaniu. Istniejące sceny timingu
   i wyboru discard nie dowodzą, że bot zawsze właściwie czeka i odrzuca.
2. **Seven Dwarves** — MV2, 2/2; statyczne +1/+1 za INNE kontrolowane
   stworzenia o tej nazwie, nie za wrogie kopie ani samego siebie. Nazwa jest
   parametrem deskryptora, nie warunkiem core. Wyjątek „up to seven” nie
   wymaga siedmiu kart i nie znosi projektowego singletonu. Sprawdzono
   zasięg statyka i ocenę przyrostu; nie udowodniono optimum momentu zagrania.
3. **Keldon Halberdier** — MV5, 4/1 first strike, suspend 4 za R. Specjalna
   akcja nie używa stosu; upkeep i ostatni licznik mają osobne triggery;
   rzut opcjonalny; po odmowie wygnanie bez liczników nie jest suspended.
   Scoped haste nie jest trwałą zdolnością po późniejszej zmianie kontroli
   lub strefy. Literalny CR 702.62 i rulingi odświeżone. Obsłużona ścieżka
   prostego stworzenia, nie dowód uniwersalnego suspend dowolnego nośnika.
4. **Jeskai Banner** — MV3, artefakt; mana U/R/W, dobór po opłaceniu URW,
   tap i sacrifice. Dobór nie zostawia artefaktu w grze. Oceniono sceny
   rozwoju many, zachowania źródła i doboru na końcu tury wroga; mirrory 8
   partii nie są dowodem siły ani prawidłowej decyzji w każdej pozycji.
5. **Riverguard's Reflexes** — MV2, instant, +2/+2, first strike i untap
   JEDNEGO celu. Legalny target to nie tylko własny/tapnięty stwór; odmowa
   bota nie może tego zmieniać dla człowieka. Wykonanie/wygaśnięcie/fizzle
   jest testowane. Zgłoszone niegospodarne użycie wymaga osobnej oceny
   korzyści, kosztu i alternatyw; nie zakazu pompowania nieblokowanych.
   Przywrócono akceptowany ratunek przed Shockiem poza walką.
6. **Fugitive Wizard** — MV1, 1/1, Human Wizard, brak tekstu Oracle.
   Pusty tekst jest prawidłowy. Brak dodatkowej mechaniki celowania/modalu.
   Porównano rozwój i konkurencję z lepszym ciałem; nie ma dowodu pełnego
   planowania tur ani tego, że każda niewydana mana jest prawidłowa.
7. **Gravpack Monoist** — MV3, 2/1 flying; dies tworzy tapnięty 2/2
   bezkolorowy artefaktowy token Robot. Exile nie jest dies i nie tworzy
   tokena; token jest tapnięty, nie gotowy bloker. Wyceniono ewazję/rezerwę
   po śmierci w konkretnych wymianach. Token nie jest kartą w ręce ani
   gwarantowanym zyskiem w odpowiedzi na exile/efekt zastępujący śmierć.
8. **Taigam's Scheming** — MV2, sorcery, surveil 5. Grób nie jest millem;
   kolejność oddanych do grobu należy do właściciela (CR 404.3), kolejność
   zachowanych na bibliotece też ma znaczenie. Poprawiono CR 701.25,
   sprawdzono wybór i rzeczywisty następny dobór/zagranie w scenie. To NIE
   usprawiedliwia materializowania wszystkich 720 wariantów w PlayerView.
   Dalszy inkrement Q3 zastępuje tę listę jednym ziarnem i pełną walidacją
   faktycznego wyboru (opis poniżej).
9. **Flames of the Firebrand** — MV3, sorcery; 3 obrażenia w 1–3 cele,
   każdy z co najmniej 1, bez powtórzenia w tym jednym wystąpieniu „target”.
   Podział ogłaszany przy rzucie, nie rozstrzyganiu; pozostałe legalne cele
   przy częściowym fizzle nie dostają obrażeń przeznaczonych znikłym celom.
   Sprawdzono pełny zestaw legalnych podziałów i ścieżkę kreatora. Nie
   sprawdzono globalnie, że każda wymiana 3-mana za 1-mana jest uzasadniona.
10. **Pinecone Strike** — MV2, instant; jeden tryb lub oba. Slot obrażeń
    stwora i slot niszczenia artefaktowego tokena mają RÓŻNE role. Jeden
    artefaktowy token-stwór może zająć oba sloty; nie jest to podwójne
    wskazanie w jednym wystąpieniu słowa „target”. Marker exile ustawiony
    przed damage i działa na późniejszą śmierć tej tury; sprzątany w cleanup.
    Przeczytano i odtworzono kontrfakty Shock/Pinecone, lecz nie dowodzą one
    pełnej ekonomii ani optymalności timingu removalu.

## Modale, wielocelowość i permutacje — odpowiedź bez skrótów

- **UI** nie powinno wyświetlać listy każdej kombinacji. Kreator grupuje
  oferty w wybór trybu, slotów, kwot i kolejności. Built-HTML sondy Pinecone,
  Flames i Scheming sprawdziły przejście do wykonanej komendy, nie tylko
  osobny renderer. Nie jest to niezależny test wizualny przeglądarki.
- **Rzuty Flames/Pinecone nadal enumerują oferty** w `legalCommands`, a UI
  dopasowuje wybór do gotowej oferty. Walidacja faktycznie wybranej komendy
  przy `execute` istnieje, ale NIE zastąpiła enumeracji tych rzutów.
  Nie zaliczamy ogólnego wymagania jako spełnionego. **Surveil po Q3 jest
  wyjątkiem:** PlayerView niesie jedno ziarno i descriptor, bot/kreator
  budują własne millIds/topOrder, silnik waliduje je przy wykonaniu.
- **Flames**: zbiór celów jest kanoniczny (rosnące indeksy w generatorze),
  więc przestawienie identycznego przypisania nie mnoży oferty. Podziały
  A:1/B:2 i A:2/B:1 mają inny skutek i oba muszą być możliwe. Wykonanie
  wybranej komendy nadal ponownie waliduje cele, sumę i koszt.
- **Pinecone**: A w slocie damage i B w slocie destroy nie jest tym samym
  co B-damage/A-destroy. To nie wymienne pozycje; deduplikowanie ich przez
  sortowanie byłoby błędem. Same-role listy wielocelowe należy odróżniać od
  takich ról. Nie wydajemy globalnego certyfikatu dla wszystkich kreatorów.
- **Surveil**: obie kolejności mają znaczenie w CR, nie wolno ich wyrzucać.
  W Q3 usunięto (N+1)! ofert (5→720,6→5040) z PlayerView. Jedno ziarno
  keep-all nie jest limitem legalnych decyzji. Kreator działa na całej
  przeglądanej puli, execute przyjmuje obie dowolne kolejności. Heurystyczny
  kontroler nadal lokalnie rozważa 2^N podzbiorów, lecz optymalną kolejność
  każdego wyznacza sortowaniem wg istniejącej skali, bez N! permutacji.
  To nie twierdzenie o wielomianowej złożoności całego wyboru. Losowy
  kontroler losuje permutację i granicę podziału bez materializacji listy.

## Ekonomia i poziom pro-playera — otwarta część kontroli

**Nie udowodniono** wymaganej jakości całego batcha. Bot ma heurystyki
konkurencyjnego removalu/rezerwy, liczby celów, wartości ciała i timingu,
ale pojedyncze piny i mirrory nie zastępują manualnego osądu całego przebiegu.
Sam MV nie wystarcza do oceny: removal 3 za stwora 1 może być konieczny przeciw
lethalowi, kluczowemu silnikowi lub dla wygranej wymiany kilku stworów.
Nie wolno jednak używać tych wyjątków jako domyślnego usprawiedliwienia
każdej taniej ofiary. Pozostaje sprawdzić konkretne tury/fazy/alternatywy,
zachowanie karty i many, dostępny tańszy removal oraz realne zagrożenie.
Nie zmieniono wag ani nie dodano blanket-banu MV3→MV1, który blokowałby
legalne, konieczne interwencje.

K3 pozostaje otwarte w części reprezentacji ofert i pełnego osądu ekonomii.
Nie deklarujemy ukończenia na podstawie samych testów. Pierwotne zgłoszenie
Reflexes nie jest zamknięte po wycofaniu nadmiernego ograniczenia.

## Q3 — dowody zmiany reprezentacji surveil

RED **1/4** (trzy niezgodności: 720 ofert, rozmiar menu i permutacyjne
kandydatury) → nowe strażniki GREEN **5/5** po rozszerzeniu o kontroler losowy.
Publiczna ścieżka sprawdzona dla 5/6/10 kart: zawsze 1 ziarno, pełne karty
widoczne tylko decydentowi. Wszystkie 24 partycje/kolejności trzech kart
wykonane na klonach; złe/zdublowane/obce ID i niepełne kolejności odrzucone
bez zmiany biblioteki i pending. Porównanie maksimum punktacji z niezależną
pełną enumeracją dla 3/5 kart, wag 0/ujemnej i dyskonta>1: bez spadku maksimum.
Nie porównywano tylko hasha jednej wybranej odpowiedzi.

Built HTML: pełny wizard wybrał dwie karty do grobu w odwróconej kolejności
i ustawił pozostałe Fugitive Wizard/Shock/Island. Wykonana komenda, poprawne
strefy i 0 runtimeErrors. Jeden seed nadal MUSI otwierać wizard, nie wykonać
automatycznie keep-all — dodano osobny strażnik tej pułapki w grupowaniu UI.
Curate nadal dobiera dopiero po wyborze. Zmienione asercje liczby ofert
w starych testach dotyczą reprezentacji, nie ograniczenia legalnych wyborów.
Pierwszy fast 10856/10857 ujawnił jeszcze jedną historyczną asercję 6 ofert
Curate; po aktualizacji kontraktu jej plik **36/36**. Powtórzony fast
**10857/10857**, 0 fail/cancel/skip; build **79 / 6107,1 kB**, RC=0.

Dodatkowo ponowiono 28 scen głównej sondy batcha i wykonanie wszystkich jej
ofert na klonach. Osąd wyników: brak discarda blokuje Voice; Dwarves wygrywa
z Wizardem; Banner trzyma zasób w main, dobiera na końcu; Halberdier czeka
z suspend na main2, przy pełnej manie wystawia ciało. Flames realizuje
multikill/lethal; Pinecone nie niszczy nie-tokenowego Bannera ani własnego
Food. To sceny syntetyczne z elastyczną pulą, nie dowód planowania many.

Pełne sześć śladów snapshotu przed/po (6636e42 vs Q2+Q3) bitowo identyczne:
255/293/151/171/151/164 decyzji, overallHash 3403b739…, bez regeneracji goldena.
Nie dowodzi to braku zmian poza tymi sześcioma grami.

Replay seed 194 na aktualnym built HTML: nadal rzut Reflexes na Survivor,
6 obrażeń zamiast 4, bot wygrywa -3:21; brak flag i niewycenionych ruchów.
**Q1/R4 nadal otwarte.** Nie ukrywamy tego wyniku za zielonymi detektorami.
Zidentyfikowano przedwczesne okno własnych deklaracji ze stosem triggera
untapu; trzeba oddzielnie ocenić pilność rzutu i koszt odkrycia triku.
Nie przywracamy zakazu pompowania nieblokowanego ani ratunku poza walką.

## Q3b — walidacja faktycznej odpowiedzi

Przesłane string/null/object w millIds/topOrder były po cichu zastępowane
pustym/domniemanym wyborem i zatwierdzały decyzję. To nie walidacja wyboru
kontrolera. Dodano odrzucenie nie-tablicowych przesłanych pól przed mutacją;
brak pola nadal legalnie oznacza domyślny wybór. RED 5/6 → GREEN 6/6;
łącznie Curate i triggery 50/50; fast 10858/10858, build 79/6107,5 kB.

Full z etapu Q2+Q3a: **11141/11141**, 0 fail/cancel/skip, RC 0. Zaczął się
przed Q3b i NIE obejmuje dodatkowego testu typów (bieżący komplet ma o 1
więcej), nie nazywamy go końcową bramą następnych zmian. Quick tego etapu:
**600/672**, 89,3%; vs random 326/336 (97%), vs aggro 274/336 (81,5%),
bez zmiany progów/próbki. Full i quick równolegle z fast miały znacznie
większy czas CPU/ścienny niż pojedyncze przebiegi; nie jest to pomiar
regresji wydajności samej gry.

## Q1a — ogłoszone cele triggera w publicznym widoku

Rzeczywista deklaracja Players+Survivor → wybór untapu Survivor: stos niósł
efekt untap_permanent, ale targets było undefined dla obu graczy. RED 1/3
→ GREEN 3/3: obaj znają cel, kopie list nie modyfikują stanu/obcego widoku,
trigger bez specyfikacji celu nadal NIE wystawia wewnętrznego odbiorcy
jako celu. Zdolność po passach rzeczywiście odtapowuje wybranego Survivor.
CR 603.3d odsyła do ogłaszania celów jak przy rzucie; brak przecieku ręki.
Fast 10861/10861, build 79/6107,9 kB; sam widok nie zmienia jeszcze osądu Q1.

## Q1b — timing i marginalna ekonomia face-pumpa

RED 3/7→GREEN 7/7 na realnych deklaracjach, triggerze, blokach i obrażeniach.
Przed poprawką Reflexes→Survivor 58,→Players 57, pass 0 (resolve_combat 50).
Powodem nie była nielegalność: stała baza czaru i bonus okna wygrywały za
sam przyrost 2 obrażeń, dublując wartość już zapewnionego ataku.

Nowy wąski model nie blokuje legalnych komend: rozpoznaje jednocelowy,
własny trik z czasowym pumpem/bojowymi keywordami/untapem, bez ridera,
wrogiego stosu, cantripa, wypłat triggerów rzutu ani zmiany wymiany/lifelinku.
Czeka przed własnym darmowym untapem i realnym wyborem blokerów. Bez stosu
i możliwych blokerów korzystny pump nadal może być zagrany od razu.
Po blokach pyta o PRZYROST obrażeń, nie całe obrażenia celu. Porównuje go
z istniejącą wartością karty i szacunkiem many (MV) w tych samych jednostkach
co payoff pumpu; alternatywnie akceptuje istotny postęp zegara według
istniejącej miary skalowalnego burnu na życie pozostałe po bazowym ataku.
To szacunek, nie symulator płatności/redukcji i nie gwarancja optymalności.

Seed 194: baza 7, życie 17, przyrost 2. Net 2×4−6−2=0, po bazie zostaje 10;
2/10 nie uzasadnia wydania skalowalnego zasobu. Bot zachowuje kartę.
Ta sama plansza przy życiu 12: baza 7, zostaje 5, przyrost 2/5 wart rzutu,
rzeczywisty wynik 3 (NIE lethal). Brute Force przy 17 daje 10 obrażeń zamiast 7,
wynik 7: nieletalny pozytywny przykład. Atak bazowo zabijający nie przepala
karty na overkill; lethal liczy wszystkich atakujących, nie tylko cel.

Pierwsza implementacja miała regresje 4/10868: zbyt szerokie czekanie przed
blokami, pomijanie korzystnego bilansu +3 oraz untapu do przyszłej obrony.
Naprawiono kod, NIE stare asercje. Zestaw 68/68 obejmuje niezmienione
PMSSB22/S2, M179/A1b/E5, M218/1e, face-lethal, stack-save poza walką,
pozytywne wymiany i timing CR 510.4. Fast **10868/10868**, build 79/6113 kB.
Żadne wagi, seedy, progi, fixture ani golden-master nie zmienione.

Ponowny replay seed 194 z KOŃCOWEGO builtHTML zakończony: Players 3,
Survivor 4, życie 17→14→10, bez rzutu Reflexes w tej sekwencji. Kolejna tura
kończy mecz -1:21, nie -3:21.0 flag/wyjątków/niewycenionych decyzji jest
dodatkową kontrolą techniczną; dowodem naprawy konkretnej sceny jest
odczyt transkryptu i test wykonania z zachowaną kartą. Nie ekstrapolujemy
tego na „wszystkie gry pro-level”. Q3 Flames/Pinecone i Q4 nadal otwarte.

## Q4 — zamrożona brama f37d77a i jawny wynik jakości

Full **11152/11152**, 0 fail/cancel/skip, RC 0, 741,3 s. Fast 10868/10868,
build 79/6113 kB. CI tego kodu pass (run 46874277635/job 143436250017).
Ponownie porównano sześć PEŁNYCH śladów snapshotu: bitowo identyczne
z 6636e42, bez regeneracji. Scheming builtHTML ponownie poprawny wizard,
grób Piker/Mountain, top Wizard/Shock/Island, 0 runtimeErrors.

Quick **599/672 (89,1%)**, vsrandom 325/336 (96,7%), vsaggro 274/336 (81,5%),
0 niedokończonych, 669,2 s. To **−1 wygrana** względem wcześniejszych 600,
nie „brak regresji jakości”. Izolacja 16 gier c576af7→f37d77a: jedyny rozjazd
Eldraine heuristic(p1) vs Forgotten Realms random(p2), seed 2029. Pierwsza
różnica: tura 25, Insatiable na trample 3/4 — przed blokami→czekanie; później
pump nadal rzucany po blokach. Wcześniej losowy obrońca wybrał 3 bloki,
później 1; dalszy zegar, trupy, cel countera Forge i wynik różne.
Nie dowodzi to, że czekanie było gorszą lokalną decyzją, ale też nie pozwala
ogłosić globalnej poprawy. Bez wyjątku pod seed, tuningu wag/progów/próbki.

Replay seed 195 (takie same worki/profil/policy 193, tick 0,25): ukończony
naturalnie, wynik-1:16, 0 flag/niewycenionych. Przeczytano m.in. użycie
Clawing Torment i Downwind Ambusher na Seven Dwarves oraz końcowy atak;
większość 10 kart batcha nie wystąpiła — nie zaliczamy ich pokrycia tą grą.
Ponowione 28 scen sondy Batch 76 i realne wymiana/ratunek Reflexes: RC 0.

Pomiar rozmiaru ofert (5/10/25/50 artifact creature tokenów): Flames
84/364/3654/24804 podziały, Pinecone tryb obu 25/100/625/2500 par.
Czasy pojedynczej konstrukcji nie są benchmarkiem UI: to tylko wzrost
rozmiaru wejścia do UI/bota. Odwrócony nieenumerowany podział Flames
wykonany — walidacja nie wymaga członkostwa na liście ofert, ale nadal
je generuje. Q3 ogólne i dalsza ekonomia Q1 pozostają otwarte.

## Q3c — konstrukcyjny podział obrażeń, 2026-12-02

Wykonano etapy 1–5 roadmapy Q3c. Zwykła ścieżka PlayerView dla czarów
z `spell.divided` emituje jedno wykonywalne ziarno **na niezależne ogłoszenie**
plus `divisionChoice={candidateIds,total,minTargets,maxTargets}`. Dla Flames
przy 3/10/50 stworach: 1 ziarno, pula N+2 (również obaj gracze), bez capa.
Fiery Justice zachowuje osobny cel życia; test 3 graczy wykonuje podział
przy obu odbiorcach. Różne ogłoszenia/koszty/tryby mają osobne kreatory,
nie awaryjne przyciski automatycznie rzucające podział ziarna.

`legalSpellCasts` domyślnie nadal daje pełną enumerację diagnostyczną;
widok jawnie wybiera wariant kompaktowy. Niezależny stary enumerator kwot
pozostaje oracle. Nowy iterator/count/unranking porównano z nim dla 3/5
obrażeń i 0/1/4/6 stworów. Random losuje wirtualny indeks bez materializacji,
z jedną próbką RNG i dawną wagą rzutu: 100 seedów/kartę daje identyczne
komendy. Heurystyka rozwija wszystkie podziały lokalnie, maksimum w scenach
Flames/FJ zgadza się z pełną ofertą. **Jej kombinatoryczny koszt pozostaje.**

RED nowych pierwszych 4 testów: 1 pass/3 fail. GREEN nowego pliku 7/7;
pierwszy pakiet sąsiadów 15/15; migracja batch 62/76:93/93. Zmienione stare
asercje dotyczą WYŁĄCZNIE reprezentacji: pełną pulę czyta descriptor,
nie sumowanie ziaren. Zachowane wykonanie 252 pełnych wariantów FJ,
multikill/lethal, hexproof, częściowy fizzle i błędne podziały. W PMSSB46
solo 5 w gracza jest teraz faktycznie wykonane (wcześniej tylko wyszukiwane).
Fast **10875/10875**, 0 fail/cancel/skip; build **80 modułów/6118,7 kB**.
Dodatkowa kontrola 3 graczy 7/7 po fast; bez zmiany kodu produkcyjnego.
Sondy 28 scen oraz walki RC 0. BuiltHTML: 1 seed/7 kandydatów, klik NIE rzuca,
wybrano c3=1/c4=2, komenda na stosie, 0 błędów runtime. Sam build nie
wystarczył: flat builder nie usuwał `export function*`; generator ma teraz
zwykłą deklarację i końcowy named export, potwierdzony uruchomieniem HTML.

Bramy końcowe nieruchomego kodu `c2d6d7d`: `npm run test:all`
**11159/11159**, 0 fail/cancel/skip; quick **599/672**, vsrandom 325/336,
vsaggro 274/336, 0 niedokończonych. To NOWY pomiar, zgodny z agregatami
f37d77a (nie poprawa i nadal −1 wobec wcześniejszego 600). Nie regenerowano
fixture snapshotu, nie zmieniano progów ani seedów. Raport quick:
`tools/quick-q3c-pr193-2026-12-02.txt`. Czasów równoległych uruchomień
nie traktujemy jako miary przyspieszenia bota.

Pomiar JSON samych ofert Flames (nie całego PlayerView):

| Stwory | Kandydaci | Pełne komendy | Kompaktowe komendy | Pełny JSON [B] | Kompaktowy JSON [B] |
|---:|---:|---:|---:|---:|---:|
|3|5|35|1|4841|214|
|10|12|364|1|53925|249|
|50|52|24804|1|3910765|489|

Otwarte: Q3d Pinecone,
lokalny koszt heurystyki (również surveil), migracja osobnych ścieżek
free/outside-hand, jeśli otrzymają nośnik divided, oraz szersza ocena Q1/Q4.
Nie dodano kart, wag, seedowych wyjątków ani limitów legalności; PR193
pozostaje draft/open, bez merge i bez pełnego B0.


## Q3d — role celów Pinecone bez materializacji iloczynu

Wykonano 1–4 i pierwszą bramę 5 roadmapy. Zwykły PlayerView dostaje po
jednym wykonywalnym ziarnie per legalny tryb/ogłoszenie oraz
`targetChoice={slots,roleIndices}`. Dane pochodzą z istniejących
`oneOrBothSlot/preserveTargetSlots`, nie z nazwy karty. Zależne pule,
optional, anotherTarget, wspólny targetWord i variableTargets nie są
iloczynem: zachowują pełną dawną enumerację; cały zestaw trybów pozostaje
w jednej reprezentacji. Pełny default legalSpellCasts/legalModeCasts nadal
niezależnym oracle, walidacja i rozstrzyganie bez zmian.

Czysty iterator/count/unranking zachowuje kolejność starego enumeratora.
Random 100 seedów×8 kolejnych wyborów×3 rozmiary puli daje dokładnie dawne
komendy, dodatkowo 100×8 wyborów w widoku z Pinecone ORAZ Flames identyczne.
Heurystyka ma te same pełne wyceny/kolejność/wybór co oracle i wykonuje
multikill. **Nadal lokalnie materializuje iloczyn** — nie jest to rozwiązanie
kosztu szukania. Aggro nadal używa pierwszego ziarna.

UI nie buduje mapy par: konstrukcyjnie wybiera tryb i cele według obsadzonych
ról. Singleton otwiera kreator; ta sama karta w dwóch rolach dopuszczona;
pusta druga/pierwsza pula nie ukrywa legalnego pojedynczego trybu. Różne
koszty/ogłoszenia są rozdzielane w grupowaniu. Zmieniono tylko 3 stare
miejsca testów wymagające literalnego członkostwa w pełnej ofercie; zachowano
wszystkie werdykty trybów, lethala, tarcz, ward, indestructible i partialfizzle.
Sonda sprawdza konstrukcyjny szablon ORAZ execute wybranej komendy.

Pierwszy RED 7 testów miał błąd fixture oracle (powielała listę per każde
ziarno trybu 0). Po poprawie fixture na nadal starym kodzie: **2 pass/5 fail**.
GREEN nowy plik **9/9**, sąsiedzi Pinecone/divided/surveil 54/54 przed ostatnim
strażnikiem mixedrandom. Fast **10884/10884**, 0 fail/cancel/skip; build
**81 modułów/6123,9 kB**. BuiltHTML: 4 sceny (nieoferowana para r3/r2, ten sam
r3/r3, tylko stworzenie, tylko token artefaktu), 0 runtime; także poprzedni
wizard Flames 1+2 nadal RC 0. Sondy 28 scen i walka RC 0.

Pomiar JSON samych ofert Pinecone, nie całego widoku:

| Artifact creature tokeny | Dawne komendy N+N+N² | Nowe komendy | Dawny JSON [B] | Nowy JSON [B] |
|---:|---:|---:|---:|---:|
|3|15|3|1351|472|
|10|120|3|10941|612|
|50|2600|3|242781|1572|

Końcowe bramy b623083: full **11168/11168**, 0 fail/cancel/skip; quick
**599/672** (325/336 random, 274/336 aggro), 0 unfinished. Nowy pomiar zgodny
z agregatami Q3c, nadal −1 wobec 600. CI pass. To nie zamyka całej integracji:
wykryto dodatkowy finding płatności opisany w planie Q3e (isWizardCommandLegal
wymaga literalnej komendy w ziarnach); wymaga naprawy, nie zmiany reguł. Otwarte: lokalny koszt
kombinatoryczny heurystyki, osobne okna rzutów (pełna reprezentacja), szerszy
osąd Q1/Q4. Bez nowych kart/wag/capów/goldenregen/pełnego B0/merge.


## Q3e — naprawiona integracja z kreatorem many

Finding: isWizardCommandLegal porównywał tylko klucz literalnej oferty.
Nieoferowany poprawny wybór ról/obrażeń przechodził execute i kreator celów,
ale po zebraniu many kończył jako not_legal. To błąd adaptera reprezentacji
obejmujący również Q3c, pominięty przez wcześniejsze sondy z gotową pulą.

Naprawa: odtworzenie wybranej intencji z AKTUALNEGO targetChoice lub
podziału z divisionChoice, dopiero potem ten sam pełny klucz trybu/kosztu/
celów. Nie usunięto targets/damageDivision ze wszystkich kluczy. Zwykła
ścieżka oraz dotychczasowe wyłączenia składników delve/crew/convoke zostają;
execute nadal ostatnim autorytetem. Nieaktualny hexproof/cel, inny tryb/
koszt, brak celu, zła suma/kwoty/duplikaty są odrzucane bez wydania many.

RED 3 testów: 2 pass/1 fail→GREEN 3/3; z sąsiadami płatności+Q3c/Q3d28/28.
Dodatkowy dowód mutacyjny builtHTML: przywrócenie TYLKO dawnego literalnego
porównania w kopii HTML daje osobno RED Pinecone i Flames: po 2/3 tapnięciach
stos 0 zamiast 1. Na poprawnym kodzie oba dokładne wybory na stosie, mana 0,
2/3 lądy tapped, 0 command_rejected/runtime. Sonda rzeczywiście otwiera
kreator many (różne profile źródeł), nie zadowala się auto-tapem ani pulą.
Stare 4 sceny ról i Flames 1+2 także ponowione RC 0. Sonda jest w
`tools/table-tester/constructed-choice-mana-ui-probe.mjs`.

Fast 10887/10887, 0 fail/cancel/skip; build 81/6125,1 kB.
Pełny pakiet końcowego kodu **0defc6e: 11171/11171**, 0 fail/cancel/skip.
Sondy 28 scen i walka również ponowione RC 0. Quick 599/672 wykonany dla b623083
(Q3d); Q3e nie zmienia engine, kontrolerów, kart ani talii. Nowego pomiaru
quick po poprawce samej płatności UI nie deklarujemy. Nadal otwarte lokalne
materializowanie kombinacji bota i szerszy osąd Q1/Q4, PR draft bez merge.
