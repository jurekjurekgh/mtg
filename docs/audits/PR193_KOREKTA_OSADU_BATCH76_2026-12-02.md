> **NADRZĘDNE SPROSTOWANIE WŁAŚCICIELA (2026-12-02):** pump nieblokowanego
> atakującego oraz ratunek pumpem poza walką są poprawnymi zastosowaniami.
> Poniższe wymaganie „wyłącznie nowego zabójstwa” było nadmierną interpretacją
> agenta i jest wycofywane, wraz ze zmianami testów uzasadnionymi tym zakazem.
> Nie traktować go jako obowiązującej polityki właściciela. Niezależny błąd
> modelowania first strike zachowuje własny dowód. Aktualny plan: sekcja R.

# PR #193 — korekta osądu Batch 76 po uwadze właściciela

## Co wycofujemy z poprzedniego podsumowania

Ruch Reflexes z partii seed194 jest **błędem polityki bota**, nie tylko
„obserwacją do dalszego osądu”. Poprzedni raport poprawnie opisał przebieg,
lecz błędnie obniżył wagę findingu. Właściciel 2026-12-02 wskazał kryterium:
buffujący combat trick na własnego stwora po deklaracjach przeciwnika,
wyłącznie dla NOWEGO zabójstwa uczestniczącego w walce wrogiego stwora.
Sam przyrost obrażeń w gracza, samo uratowanie własnego ciała i overkill nie
spełniają tej polityki. To nie jest nowe ograniczenie legalności w CR.

Przeczytanie 205 plików i zielone testy nie dowodzą „100% CR”, poprawności
wszystkich modali ani poziomu pro-playera. **Nie udzielamy takiej gwarancji.**
Poniższy osąd rozdziela fakty od brakujących dowodów. Inwentarz D/S z audytu
#192 pozostaje opisem metody, nie certyfikatem poprawności.

## F-193/2 — przyczyna i zakres poprawki combat tricków

`pumpChangesOutcome` / `combinedOutcomeChanges` porównują całe wyniki
symulacji, w tym `faceDamage` i przeżycie. Dodatkowo czar ma bazę i osobne
premie za pump, keyword i untap. „Uczestniczy w walce” nie oznacza więc
„warto wydać kartę”; stary model miał również jawne wyjątki ratunku poza
walką. To prowadziło do obserwowanego ruchu i było utrwalone w dawnych testach.

Dodano wspólną bramkę wybranego wariantu czaru przed punktowaniem:
- po deskryptorach, nie po nazwach kart; instanty z dodatnim tymczasowym P/T
  lub grantem first strike/double strike/deathtouch;
- całość buffa na jednym odbiorcy, łącznie ze słowami kluczowymi; porównanie
  śmierci wrogiego uczestnika przed/po zamiast różnicy dowolnego pola wyniku;
- własny atak czeka na deklarację blokujących przeciwnika; w obronie
  konieczny untap przyszłego blokera może nastąpić po deklaracji atakujących,
  ale nadal musi kupować nowe zabójstwo;
- uwzględnienie mgły, ochrony źródłowej, indestructible, tarcz prewencji,
  shield i regeneracji ofiary przy ocenie zabójstwa;
- baza, payoff rzutu, ratunek przed Shockiem i premia untapu nie omijają
  bramki. Ten sam punkt wejścia obejmuje rzuty zwykłe i okna spoza ręki;
- nie zmienia legalnych ofert silnika ani możliwości ręcznego rzutu.

**Granice klasyfikacji:** to nie jest blanket-ban wszystkich instantów
z przyjaznym efektem. Czysta ochrona/prewencja, trwałe liczniki, sama ewazja,
zdolności aktywowane oraz sorcery mają nadal własne modele. Fight/bite
z riderem pumpa są aktywnym removalem (obrażenia niebojowe), nie trikiem
czekającym na obrażenia bojowe. Nie przestawiono ich na nową politykę.
Symulacja heurystyki nadal jest modelem, nie pełnym kontrfaktycznym silnikiem
wszystkich replacementów, stosu i odpowiedzi przeciwnika.

Nowy plik `test/owner-combat-trick-new-kill.test.js`: pierwszy pomiar
**RED 2/7** (5 failure), po poprawce **GREEN 11/11**; dodatkowy pozytywny
strażnik koniecznego untapu wykazał brak punktowania tej ścieżki i również
przeszedł RED → GREEN. Nowe zabójstwa sprawdzane także rzeczywistym wykonaniem
czaru i walki w silniku, w ataku i obronie; sprawdzona też odmowa/działanie
w darmowym oknie z ręki. To pokrycie konkretnych scen, nie dowód wszystkich
kastów i stanów.

### Dlaczego zmieniły się istniejące testy

Pierwszy fast dał 26 niezgodnych oczekiwań. Nie obniżono progów benchmarku,
nie wyłączono asercji i nie regenerowano goldena:
- dawne piny faceDamage/overkill/samego przeżycia oraz ratunku pumpem poza
  walką zastąpiono odmową zgodną z jawną korektą właściciela;
- kontrole kombinacji keywordów, kickera, gift i cast-payoffów przeniesiono
  do pozycji spełniających politykę (nowe zabójstwo) albo do zwykłego
  removalu, gdy badany wymiar w ogóle nie dotyczył combat tricka;
- pozytywna próba Trumpet Blast zachowuje rzeczywiste wykonanie z nowym
  blokiem i prawdziwymi lądami — pula many nie przetrwa zmiany kroku;
- znaleziono niepoprawną fixture w teście mgły: odrzucone `declare_blockers`
  z polem `blockers` zamiast `assignments`, bez sprawdzenia wyniku. Zastąpiono
  ją jawną fixture wyceny PO blokach; nowe testy integracyjne osobno wykonują
  legalne komendy i weryfikują każde przyjęcie.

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
3. **Keldon Halberdier** — MV5, 4/1 first strike, suspend4 za R. Specjalna
   akcja nie używa stosu; upkeep i ostatni licznik mają osobne triggery;
   rzut opcjonalny; po odmowie wygnanie bez liczników nie jest suspended.
   Scoped haste nie jest trwałą zdolnością po późniejszej zmianie kontroli
   lub strefy. Literalny CR702.62 i rulingi odświeżone. Obsłużona ścieżka
   prostego stworzenia, nie dowód uniwersalnego suspend dowolnego nośnika.
4. **Jeskai Banner** — MV3, artefakt; mana U/R/W, dobór po opłaceniu URW,
   tap i sacrifice. Dobór nie zostawia artefaktu w grze. Oceniono sceny
   rozwoju many, zachowania źródła i doboru na końcu tury wroga; mirrory8
   partii nie są dowodem siły ani prawidłowej decyzji w każdej pozycji.
5. **Riverguard's Reflexes** — MV2, instant, +2/+2, first strike i untap
   JEDNEGO celu. Legalny target to nie tylko własny/tapnięty stwór; odmowa
   bota nie może tego zmieniać dla człowieka. Wykonanie/wygaśnięcie/fizzle
   jest testowane, ale znaleziony błąd STRATEGII był realny. Nowa poprawka
   usuwa pompowanie nieblokowanego atakującego i wymaga nowego zabójstwa.
6. **Fugitive Wizard** — MV1, 1/1, Human Wizard, brak tekstu Oracle.
   Pusty tekst jest prawidłowy. Brak dodatkowej mechaniki celowania/modalu.
   Porównano rozwój i konkurencję z lepszym ciałem; nie ma dowodu pełnego
   planowania tur ani tego, że każda niewydana mana jest prawidłowa.
7. **Gravpack Monoist** — MV3, 2/1 flying; dies tworzy tapnięty 2/2
   bezkolorowy artefaktowy token Robot. Exile nie jest dies i nie tworzy
   tokena; token jest tapnięty, nie gotowy bloker. Wyceniono ewazję/rezerwę
   po śmierci w konkretnych wymianach. Token nie jest kartą w ręce ani
   gwarantowanym zyskiem w odpowiedzi na exile/efekt zastępujący śmierć.
8. **Taigam's Scheming** — MV2, sorcery, surveil5. Grób nie jest millem;
   kolejność oddanych do grobu należy do właściciela (CR404.3), kolejność
   zachowanych na bibliotece też ma znaczenie. Poprawiono CR701.25,
   sprawdzono wybór i rzeczywisty następny dobór/zagranie w scenie. To NIE
   usprawiedliwia materializowania wszystkich 720 wariantów w PlayerView.
9. **Flames of the Firebrand** — MV3, sorcery; 3 obrażenia w 1–3 cele,
   każdy z co najmniej1, bez powtórzenia w tym jednym wystąpieniu „target”.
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
- **Kontrakt engine/bota nadal enumeruje oferty** w `legalCommands`, a UI
  dopasowuje wybór do gotowej oferty. Walidacja faktycznie wybranej komendy
  przy `execute` istnieje, ale NIE zastąpiła enumeracji. Na pytanie
  „czy bez tworzenia wszystkich kombinacji?” odpowiedź brzmi **NIE**.
  Nie naprawiono tego kosmetyką modalu i nie zaliczamy jako spełnionego.
- **Flames**: zbiór celów jest kanoniczny (rosnące indeksy w generatorze),
  więc przestawienie identycznego przypisania nie mnoży oferty. Podziały
  A:1/B:2 i A:2/B:1 mają inny skutek i oba muszą być możliwe. Wykonanie
  wybranej komendy nadal ponownie waliduje cele, sumę i koszt.
- **Pinecone**: A w slocie damage i B w slocie destroy nie jest tym samym
  co B-damage/A-destroy. To nie wymienne pozycje; deduplikowanie ich przez
  sortowanie byłoby błędem. Same-role listy wielocelowe należy odróżniać od
  takich ról. Nie wydajemy globalnego certyfikatu dla wszystkich kreatorów.
- **Surveil**: permutacje kolejności biblioteki i grobu są semantyczne, nie
  duplikaty celów. UI ma sorter, ale generator nadal tworzy (N+1)! wariantów
  (5→720, 6→5040). To odrębny problem reprezentacji/wyboru do rozwiązania,
  nie powód usunięcia legalnej kolejności ani narzucenia capa.

## Ekonomia i poziom pro-playera — otwarta część kontroli

**Nie udowodniono** wymaganej jakości całego batcha. Bot ma heurystyki
konkurencyjnego removalu/rezerwy, liczby celów, wartości ciała i timingu,
ale pojedyncze piny i mirrory nie zastępują manualnego osądu całego przebiegu.
Sam MV nie wystarcza do oceny: removal3 za stwora1 może być konieczny przeciw
lethalowi, kluczowemu silnikowi lub dla wygranej wymiany kilku stworów.
Nie wolno jednak używać tych wyjątków jako domyślnego usprawiedliwienia
każdej taniej ofiary. Pozostaje sprawdzić konkretne tury/fazy/alternatywy,
zachowanie karty i many, dostępny tańszy removal oraz realne zagrożenie.
Nie zmieniono wag ani nie dodano blanket-banu MV3→MV1, który blokowałby
legalne, konieczne interwencje.

K3 pozostaje otwarte w części reprezentacji ofert i pełnego osądu ekonomii.
Nie deklarujemy ukończenia tylko dlatego, że poprawka Reflexes przechodzi
testy. Wyniki bram i replaya po korekcie dopisujemy po faktycznym zakończeniu.

Bramka pierwszego inkrementu polityki: fast **10857/10857**, 0 fail/skip,
build **79 modułów / 6110,5 kB**, RC=0. Pełna brama i quick sprzed tej
zmiany nie są przedstawiane jako końcowy wynik korekty.

## Dodatkowa kontrola okna między first strike a zwykłymi obrażeniami

Nowa kontrola wykazała drugi błąd modelu: 1/4 first strike przeciw3/3 po
pierwszym kroku zadał już1 obrażenie. Stary helper symulował first strike
PONOWNIE i Reflexes wyglądał jak nowe zabójstwo, choć sam first strike
nie otrzymuje następnego ciosu. To ten sam wymóg sensownego triku, nie
oddzielne usprawiedliwienie dla wydania karty.

PlayerView nie niósł snapshotu `firstStrikeAtStart` ani informacji, że
pierwszy krok już minął. Dodano publiczne kopie snapshotu i flagę
`combat.regularDamageOnly` z istniejącego `pendingCombatSecondPass`.
Model używa wówczas wyłącznie zwykłego przebiegu i historycznego snapshotu:
nowe double strike umożliwia drugi cios, nowo nadany first strike nie
odbiera zwykłego ciosu stworowi, który wcześniej first strike nie miał.
Reguły `resolveCombatDamage` nie zmienione. Kontrole tych dwóch legalnych
nowych zabójstw wykonują rzeczywistą walkę, nie tylko porównanie ocen.

RED **12/14** → GREEN **15/15** nowych strażników (z sąsiadem M360 **18/18**).
Podstawa: literalne **CR510.4** odczytane z pobranego w tej sesji mirroru
`nwgarne/mtg-data/rules/cr-raw.txt`, SHA256
`d7cdcc11f2b7ab88b1164791dd0cafb6bf0c4e1f0863e0ee6abca2d3a7fb7674`.
To poprawka informacji i symulacji kontrolera, nie zmiana CR gry.

## Odtworzenie zgłoszonej partii

Na zbudowanej pierwszej poprawce polityki (`acbe639`) ponownie uruchomiono
Worek Dziki vs Worek Baśni, seed194, explorer/policy193/tick-rate0,25/500.
Przeczytano deduplikowane logi zdarzeń. W turze9 Survivor zadaje teraz4,
nie6 obrażeń; gracz zostaje na10 zamiast8 życia. **Bot nie rzuca Reflexes**
w tej partii (wcześniej1 rzut). Partia nadal kończy się wygraną bota;
0 flag detektorów i brak niewycenionych ruchów. To dowód usunięcia
konkretnego zachowania, nie dowód globalnej jakości wszystkich decyzji.
Po doprecyzowaniu widoku drugiego kroku replay zostanie sprawdzony ponownie.

Brama doprecyzowania drugiego kroku: fast **10861/10861**, 0 fail/cancel/skip,
build **79 modułów / 6111,3 kB**, RC=0. Końcowy full i quick trwają; kod
i testy są zamrożone od ich startu. Dopuszczone dalsze zmiany dokumentacyjne.
