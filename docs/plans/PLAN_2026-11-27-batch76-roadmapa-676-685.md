# Batch 76 (676–685) — roadmapa wdrożenia, NIE wykonanie

Stan 2026-11-27: przygotowanie; żadna z 10 kart nie została dodana, żaden test ani pętla PMSSB batcha 76 nie zostały przeprowadzone. Dodatkowe wnioski i ograniczenia poprzedniego batcha: [analiza](../audits/BATCH75_WNIOSKI_DLA_BATCH76_2026-11-27.md). Pracować na bieżącym PR, nie scalać; po każdym domkniętym fragmencie sprawdzić fetch/rozbieżność, commit i push bieżącej gałęzi. Poniższe etapy są planem, nie oznaczeniem DONE.

## 0. Zweryfikowane dane i ryzyka

2026-11-27 odczytano Scryfall dla konkretnych druków pod linkami niżej, łącznie z `/rulings` dla każdego id. Są to notatki, **nie snapshoty** ADR 0010: przed kodowaniem ponownie pobrać każdy druk w całości i zapisać `docs/cards/scryfall-<slug>.json` (koszt, typy, pełny aktualny Oracle, P/T, kolory, set/numer, duże i normalne zdjęcie, data i źródła rulings; wszystkie pola jednego druku). Powtórnie sprawdzić erraty; aktualny online CR oraz odpowiednie rulingi przed zmianą reguł według ADR 0030. Lokalny słownik `tools/collection-art-ids.csv` początkowo nie zawierał tych nazw. Numery 676–685 z listy właściciela są numerami ilustracji kolekcji; dopisujemy odpowiednie rekordy do słownika przy wdrożeniu kart, zamiast brać numer kolekcjonerski druku ze Scryfall. Kody planów niżej są wyłączną decyzją właściciela, niezależnie od setu.

| Nr | Druk i źródło Oracle (Scryfall) | Plan właściciela | Podstawowe fakty / istotne rulingi |
|---|---|---|---|
| 676 | [KTK 123 Tormenting Voice](https://api.scryfall.com/cards/25af9ac1-a03b-4be7-b726-fb66427b1caa) | Tarkir | `{1}{R}` sorcery; discard jako dodatkowy koszt, dobierz 2. [Rulings](https://api.scryfall.com/cards/25af9ac1-a03b-4be7-b726-fb66427b1caa/rulings): dokładnie jedną kartę, nie zero lub więcej. |
| 677 | [ELD 141 Seven Dwarves](https://api.scryfall.com/cards/464adbae-70ea-48e1-b8ae-b404766f7a5a) | Thunder Junction | `{1}{R}` 2/2 Dwarf; +1/+1 za innego stwora tej nazwy pod naszą kontrolą; talia do siedmiu kart tej nazwy. [Rulings](https://api.scryfall.com/cards/464adbae-70ea-48e1-b8ae-b404766f7a5a/rulings): obrażenia pozostają i utrata bonusu może zabić, do siedmiu nie znosi legalności formatu. |
| 678 | [IMA 135 Keldon Halberdier](https://api.scryfall.com/cards/3ed95d07-5a9b-4fd9-85ff-9860f6a492d0) | Dominaria | `{4}{R}` 4/1 Human Warrior, first strike, suspend 4—`{R}`. [Rulings](https://api.scryfall.com/cards/3ed95d07-5a9b-4fd9-85ff-9860f6a492d0/rulings): suspend to akcja specjalna i dwie zdolności; po zdjęciu ostatniego licznika rzut jest opcjonalny, haste trwa do zmiany kontrolera. |
| 679 | [KTK 222 Jeskai Banner](https://api.scryfall.com/cards/684dc050-a66b-4364-9880-56f383db6c0a) | Tarkir | `{3}` artifact; `{T}` dodaj U/R/W; `{U}{R}{W}, {T}, sacrifice` dobiera kartę. Rulings puste. |
| 680 | [EOE 104 Gravpack Monoist](https://api.scryfall.com/cards/2a968f01-36ef-4cf6-b1db-630c9cde2064) | The Edge | `{2}{B}` 2/1 Human Scout, flying; gdy umrze, tworzy tapnięty bezbarwny 2/2 Robot artifact creature token. Rulings puste. |
| 681 | [ECL 33 Riverguard's Reflexes](https://api.scryfall.com/cards/88a79f3e-ca74-467c-b0a8-22802ac5b465) | Bloomburrow | `{1}{W}` instant; dowolny cel-stwór +2/+2, first strike do końca tury, odkręcić. Rulings puste. |
| 682 | [J22 535 Flames of the Firebrand](https://api.scryfall.com/cards/19866e42-5248-42c5-a2a1-13fe0d646068) | Kaladesh | `{2}{R}` sorcery, 3 obrażenia rozdzielone między 1–3 cele. [Ruling](https://api.scryfall.com/cards/19866e42-5248-42c5-a2a1-13fe0d646068/rulings): przy rzucaniu, każdy cel ≥1. |
| 683 | [M15 56 Fugitive Wizard](https://api.scryfall.com/cards/520ad9d0-5f41-4183-a04e-58a61ad7202b) | Thunder Junction | `{U}` 1/1 Human Wizard; brak Oracle text, rulings puste. |
| 684 | [HOB 107 Pinecone Strike](https://api.scryfall.com/cards/ea174cea-40e5-424e-9734-e39aae6c6b17) | Śródziemie | `{1}{R}` instant, wybierz jeden lub oba: 3 obrażenia stwora i wygnanie zamiast śmierci w tej turze; zniszcz docelowy artifact token. Rulings puste. |
| 685 | [KTK 57 Taigam's Scheming](https://api.scryfall.com/cards/87f4b533-7113-4b36-9c7a-e4cf798c88a9) | Tarkir | `{1}{U}` sorcery, obecnie Oracle **surveil 5**, a nie scry 5 i nie dobór. Rulings puste. |

Rulings dla pustych list dostępne przez `/rulings` na podanych URL kart; pusty wynik nie zastępuje CR. Token [Robot TEOE 10](https://api.scryfall.com/cards/c46f9a07-005c-44b7-8057-b2f00b274dd6) jest już w `src/cards/card-data.js` jako `token_robot` — nie mnożyć definicji.

### Co znaleziono w kodzie — wskazówki, nie dowód kompletności

- `src/engine/spells.js` obsługuje `additionalCost.discardCards`, podział obrażeń (`validateDamageDivision`, `dividedDamageDivisions`), suspend i modal z pojedynczym `modeIndex`; `game-state.js` ma `resolve_surveil` i `resolve_suspend_cast`. `Fiery Justice` to precedens divided, `Agate Assault` dla exile-on-death, `Temur Banner` dla źródła/tap+sac draw; porównać istniejący suspend z `card-data.js:7980`. **Nie zakładać**, że każdy wariant działa dla nowej karty, wszystkich ofert, alternatywnych stref i UI.
- `tokens.js` obsługuje tapnięty token; weryfikacja czy wybrana ścieżka triggera przekazuje parametr i nie gubi go jest obowiązkowa. Efekt `exile_if_dies_this_turn` korzysta z `deathZoneFor`; warunki Pinecone i targetIndex trzeba przetestować.
- Modalne czary używają widocznie pojedynczego `modeIndex`; nie znaleziono ogólnej reprezentacji „jeden lub oba” w sprawdzonych ścieżkach. Zbadać całość; **nie traktować obu trybów jako osobnych niezależnych czarów** ani nie ukrywać braku obsługi. Reprezentacja kombinacji trybów musi zachować legalne cele, kolejność, partial fizzle, UI i zgodność pozostałych czarów.
- `src/cards/deck-validation.js` i `deck-builder.js` stosują **singleton** jako projektową zasadę właściciela; istniejący globalny `maxCopies` nie opisuje wyjątku per nazwa ani jego górnego limitu 7. Oracle Seven Dwarves i singleton to dwa poziomy: karta może zezwalać na 7, ale format może być ostrzejszy. Nie znosić singletonu ani nie interpretować jego zmiany jako automatycznej decyzji — przed ewentualną zmianą polityki formatu zapytać właściciela; niezależnie testować statyczny bonus i możliwość jego działania na wielu obiektach w silniku. Sprawdzić CR i istniejące tryby formatowe; jeśli wyjątek formatu nie jest dopuszczony, jawnie zgłosić jak prezentować pełny Oracle bez fałszywego `supported`.
- Generator rozstrzyga plan i kolory, a potem awans do osobnej talii / worek (`tools/generate-plan-decks.mjs`). W tej chwili są m.in. `tarkir-bg/wur`, `dominaria-brg/wu`, `the-edge`, `kaladesh`, `srodziemie`, `worek-basni`, `worek-dziki`. Mapa worków ma martwe historyczne wpisy: sprawdzić wyjście generatora PO dodaniu kart, 15-kartowy próg i rozdział wg kolorów; nie hardkodować wynikowego pliku ani nie przepisywać planu.

## Etapy implementacji — niezależne commity i bramki

### A. Dane, reguły i kontrakty

1. Wykonać snapshoty 10 druków i rulingów ze źródeł powyżej; zweryfikować token Robot. Online CR/rulingi dla dodatkowych kosztów, continuous effects/nazwy, suspend, trybów i celów, obrażeń podzielonych, exile replacement oraz surveil. Zapisać numery, daty, linki i rzeczywiste wnioski w dokumentacji; offline `tools/cr-numery.mjs` to dodatkowa kontrola, nie zamiennik online. Rozstrzygnąć kwestię singleton vs 7 przed zmianą formatu. Commit danych/ustaleń.
2. Na nieruchomym kodzie napisać RED scenariusze reguł w 3 grupach poniżej; używać ofert legalnych komend i `execute`, kosztów kolorowej many, stosu, stref, SBA i zdarzeń, a nie tylko struktury definicji. Piny regresyjne dla sąsiednich kart. Implementować po grupie, testy celowane po każdej, commit odrębnego gotowego fragmentu.

### B. Niższe zależności: 676, 678–681, 683, 685

- **Tormenting Voice:** brak innej karty w ręce uniemożliwia rzut; poprawny discard płacony przy rzucie, czar nadal na stosie, dobór tylko po rozstrzygnięciu; counterspell nie zwraca kosztu; wyborów discard kilka, niemożliwe wybrać sam czar/nielegalną kartę; koszt i dobór nie zamienione kolejnością.
- **Keldon:** zwykły cast za 5 vs suspend 4 za R tylko w legalnym oknie; 4 upkeepy, stos i ewentualne zdjęcie licznika inną drogą; opcja nie rzucić, brak zapłaty mana cost, haste do zmiany kontrolera oraz first-strike damage przed zwykłym. Nie uznawać 4/1 z hasłem za dowód suspend.
- **Banner:** bezbarwne `{3}`; 3 osobne kolory z oferty, koszt dokładnie U+R+W; tap oraz sacrifice jako koszt i draw na stosie; test dostępności zasobów i zapobiegania podwójnemu wykorzystaniu tapniętego źródła. Kontrole analogiczne do poprawki Temur w PR #192.
- **Monoist:** flying i śmierć przez obrażenia/ofiarę tworzą tapnięty Robot pod kontrolą właściwego gracza; exile zamiast death nie wyzwala dies, trigger może być skontrowany, zbadanie efektów zastępczych tworzenia tokenów. Kolor, typy, P/T i tap z realnego stanu.
- **Reflexes:** dozwolony również cudzy stwór; +2/+2 i first strike do cleanup, odkręcenie nawet przy już odkręconym; cel nielegalny przy resolution = brak efektu; okno przed first-strike damage, interakcja z aktywacją/obroną i efekty wygasają.
- **Wizard:** poprawny wydruk, typy, `{U}`, 1/1, gra bez fikcyjnych zdolności; botowe cast/atak/blok w kontekście, nie sztuczne cele.
- **Scheming:** pełna decyzja surveil 5 (0–5 do grobu, dowolna kolejność pozostałych), 0–4 karty w bibliotece, illegal/duplikaty i ukryta informacja, uruchamianie triggerów surveil; czar nie dobiera. Kontrola istniejących mniejszych surveili i wydajności ofert permutacji.

### C. Decyzje o nazwie i wielocelowość: 677 i 682

- **Seven Dwarves:** 1/2/3 po tej samej stronie, przeciwnik i inny Dwarf bez nazwy nie liczą się; skopiowany/zmieniony obiekt z efektywną nazwą, zmiana kontroli, wejście/opuszczenie, warstwy oraz SBA przy oznaczonych obrażeniach. Zasady konstruowania: kontrola per nazwa i innych ograniczeń, jeśli format tego wymaga i po rozstrzygnięciu polityki. Kontrola singleton dla innych kart i sposobów wejścia (walidator, builder, import, UI, generator). Żadnych magicznych warunków silnika po ID karty.
- **Flames:** wybór 3; 2+1 w obu przypisaniach; 1+1+1; legalne targety any target w obecnym modelu, bez powtórzeń oraz minimum 1, brak 0, ujemnych, niewłaściwej sumy i nadmiaru; wybór przy rzucaniu, część celów nielegalna po odpowiedzi, całość fizzle gdy wszystkie nielegalne, obrażenia nie są ponownie rozdzielane. Test `playerView`→`execute` oraz wycena wszystkich rozkładów (w tym cel gracz) i UI, koszt bez dopłaty za dodatkowe cele.

### D. Pinecone: modal jeden LUB oba (największe ryzyko)

Najpierw sprawdzić istniejące modele, następnie w razie potrzeby zaprojektować ogólny wielotrybowy kontrakt z legalnymi kombinacjami i celami wybranymi na stacku, bez regresji pojedynczego `modeIndex`. Testy: tylko damage, tylko artifact **token** (nie dowolny artefakt), oba, brak wymaganych celów, ten sam obiekt jeśli spełnia oba warunki i CR pozwala, osobne obiekty; częściowa/pełna nielegalność celów; właściwe przypisanie efektu do celu i kolejność. Stwór, który przeżył 3 damage i umrze później w tej turze, nadal zostaje wygnany; po cleanup już nie. Ochrona/zapobieganie obrażeniom, indestructible artefaktu, dies-trigger vs replacement; ceny i oferta w obu trybach, obsługa UI, log i bot. Sprawdzić CR przed ustaleniem dokładnej semantyki sytuacji jednego obiektu w obu trybach.

### E. Talie i interfejs

Regenerować `node tools/generate-plan-decks.mjs` według procedury repo, zapisać rzeczywisty diff, liczności i ewentualne awanse/worki; 10 kart dokładnie w przypisanych planach i zgodnie ze strażnikami, bez ręcznego mieszania. Sprawdzić teksty, właściwe wydruki, token, modal, wybór podziału, kolejność surveil, suspend i discard na stole; osobne testy UI tam, gdzie istnieją. Build, testy decków i dokumentacja. Tymczasowe talie celowane tylko do próby żywego stołu; usunąć przed bramkami i przebudować artefakt.

### F. Prawdziwy PMSSB — po regułach, PRZED oceną DONE

Osobny plan/sonda, trwały pomiar **PRZED** tuningiem i osąd pro-playera; następnie zmiany tylko dla zmierzonych usterek, piny/mutacje, trwały pomiar **PO**. Na każdą kartę minimum sytuacja z kontrastem i wyjaśnionymi N/A; zob. też analizę poprzednika. Plan minimalnych scen (nie wyniki):

| Karta | Porównania decyzji bota (T=czas, C=cel/wybór, S=stan, K=koszt) |
|---|---|
| Tormenting Voice | T main przed/po lądzie i konkurencyjnym czarze; C odrzut nadmiarowego lądu vs odpowiedzi; S wielkość biblioteki/ręki i synergia grobu; K żadna inna karta / koszt + nadchodzący deck-out. |
| Seven Dwarves | T early vs inny drop; S sam/sojusznicy/przeciwnik tej nazwy, odpowiedź na redukcję bonusu i atak/blok; K ryzyko utraty ciała. Wiele egzemplarzy jako jawna scena silnika, niezależnie od polityki singleton. |
| Halberdier | T suspend wcześnie vs normalny cast w potrzebie; S plansza niebezpieczna dla 4/1 vs okazja first strike; K czerwona mana, cena zwłoki, czy korzystać z opcjonalnego cast. |
| Banner | T rzut i użycie koloru, draw w main vs end rywala; S brak źródeł vs nadmiar, biblioteka bliska końca; K U/R/W i utrata źródła vs zachowanie do reakcji. |
| Monoist | T cast vs alternatywne ciało, atak/blok; S dostęp do latania, poświęcenie i token wchodzący tapnięty; K realna strata gdy exile/no death. |
| Reflexes | T odpowiedź na lethal i walka przed obrażeniami vs puste main; C ratujący własny stwór vs niepotrzebny/cudzy; S first strike zmienia wynik walki, untap otwiera blok lub zdolność; K zachowanie many na alternatywę. |
| Flames | C 3 w groźnego vs 2+1 dwa trafienia vs 1+1+1 trzy trafienia, gracz przy lethal; T sorcery i przed/po ataku; S wytrzymałość/oznaczenia/ochrona; K konkurencyjny removal. |
| Wizard | T rzut w early vs lepszy drop, atak/blok z realnym zagrożeniem; S synergia Wizard/obrona; C czaru i dodatkowy K nie dotyczy (vanilla). |
| Pinecone | T removal w odpowiedzi lub walce vs main; C pojedyncze tryby i oba, także cel wspólny jeśli legalny; S dies trigger przeciwnika, token vs nontoken i stworzenie przeżywające 3; K pass i alternatywne instanty. |
| Scheming | T sorcery przed doborem/inną akcją; C ile i które mielić oraz kolejność pozostałych; S potrzeby landów, grób, krótka biblioteka; K koszt vs realna akcja na stole. |

Przy każdej scenie ustalić i asercją sprawdzić pole, fazę, obie ręce z uwzględnieniem widoczności, bibliotekę, kolory/mana, realną deklarację walki i oferty. Raport: konkretna wybrana komenda, wszystkie istotne alternatywy/score z pełną precyzją, uzasadnienie pro i stan (poprawne/naprawione/ograniczenie/otwarte). Dla realnych zmian pin na wynik decyzji i odpowiednią mutację; żywe i syntetyczne ścieżki rozdzielić. Sprawdzić L41, S11, M429, timing krok × aktywny gracz i alternatywy; w razie braku dowodu nie oznaczać pętli DONE. Faza własna i przeciwnika dla instantów i aktywacji; niedostępny moment oznaczyć N/A, nie dorabiać nielegalnych ofert.

### G. Bramki końcowe i przekazanie

Na niezmienianych źródłach: testy celowane, `npm test`, `npm run test:all`, `npm run build`, `node tools/cr-numery.mjs`, `git diff --check`; wymagane evale i żywy tester wg PMSSB (po buildzie) ze świadomym pokryciem kart i podaniem braków. Duże testy wyłącznie ze stdout i stderr do ignorowanego pliku, zachować kod wyjścia i wydrukować krótki wynik (`mkdir -p .arena; npm run test:all > .arena/b76-all.log 2>&1; rc=$?; tail -n 15 .arena/b76-all.log; exit "$rc"`). Nie uruchamiać pełnego B0 ani automatycznego tuningu bez odrębnego zlecenia właściciela. Każdy etap commit/push, po końcu dokumentacja i PR #192 z rzeczywistymi wynikami, ograniczeniami i commitami; bez scalenia.

## Dziennik wykonania (w toku)

- A: snapshoty 10 kart i rulingów + [źródła CR](../audits/BATCH76_ZRODLA_REGUL_2026-11-27.md) zapisane. Wcześniejszy brak nazw w słowniku nie oznacza braku artId: numery podane przez właściciela dopisujemy z kartami.
- B, fala 1: Tormenting Voice, Jeskai Banner, Riverguard's Reflexes, Fugitive Wizard — dodane, `test/real-cards-batch76-wave1.test.js` RED 0/4 przed definicjami, po poprawieniu fixture'ów GREEN 4/4; wybrane strażniki katalogu 60/60; `npm test` 10 712/10 712; build 79 modułów / 6064,9 kB. Fixture Riverguard początkowo błędnie podawał `tapped` do `addObject`, teraz tap wstawiony po materializacji i sprawdzony po rzucie. Snapshoty pozostałych sześciu kart są jawnie w listach w toku i należy je usuwać z list przy dodawaniu definicji.
- Pozostałe karty, głębsze przypadki reguł, PMSSB, żywy tester i brama końcowa: **niewykonane**.
- B, fala 2: Gravpack Monoist i Taigam's Scheming — RED 4/6 przed definicjami, GREEN 6/6; z towarzyszącymi strażnikami 55/55; `npm test` 10 714/10 714; build 79 modułów / 6066,4 kB. Pozostałe cztery snapshoty nadal jawnie w toku. Uwaga: legalność ręcznej permutacji 5 surveil sprawdzona, zakres ofert dla bota i graficzny wizard wymagają osobnej weryfikacji w PMSSB/UI.
- C, Flames of the Firebrand: podział 1–3 celów z ograniczeniem w generycznym `divided`; naprawiona oferta dla czaru dzielącego obrażenia bez osobnych celów w deskryptorze. RED (brak karty), GREEN 8/8 dla dotychczasowej fali, w tym granice i częściowa utrata celu; 79/79 razem z sąsiednimi strażnikami, `npm test` 10 716/10 716, build 79 modułów / 6068,1 kB. CR 601.2d i 608.2b dosłownie w teście i źródłach. Pokrycie wyboru wielu kombinacji przez bota i UI pozostaje do osobnego sprawdzenia.
- D, Seven Dwarves: generyczny dynamiczny bonus za inne kontrolowane stwory o podanej nazwie, bez wrogich i zakrytych; test utraty bonusu i obrażeń letalnych, singleton zachowany. RED 8/9 → GREEN 10/10; 92/92 testów z kotwicami. Pierwsza pełna bramka 10 713/10 718 wykryła zły wiersz talii (29/10/19), brak etykiety deskryptora UI i brak CR 201.2a w tabeli; naprawiono, sprawdzono 28/28 i zregenerowano tabelę z mirroru CR (identyczności z Yawgatog nadal nie twierdzimy). Ponownie `npm test` 10 718/10 718; build 79 modułów / 6069,5 kB. Limit siedmiu nie zmienia projektowego singletonu; opcja walidatora `maxCopies` nie implementuje ogólnego limitu karty dla innych formatów. Bot/PMSSB i bardziej egzotyczne wielonazwowe obiekty pozostają do sprawdzenia.
