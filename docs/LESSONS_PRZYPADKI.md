# Przypadki do lekcji z `docs/LESSONS.md`

Ten plik to **archiwum narracji** (Objaw + Przyczyna) dla wpisów, których treść w
`docs/LESSONS.md` jest skondensowana do reguły i strażnika. Powód: rejestr lekcji to
największa pozycja budżetu lektury startowej (`test/dokumentacja-budzet-lektury.test.js`,
100k tokenów), a AGENTS.md §0 wprost wyznacza to miejsce na opowieść — nie jest
lekturą obowiązkową, sięga się tu grepem po numerze lekcji.

Reguły NIE mieszkają tutaj: są w `docs/LESSONS.md`, razem ze strażnikami. Numery
wpisów są zachowane 1:1 z rejestrem, więc cytowania w kodzie działają jak dotąd.

Archiwum rośnie razem z rejestrem: każdy odsyłacz `→ narracja: … (LN)` musi tu mieć
swój nagłówek, a każdy nagłówek — swój wpis w rejestrze. Pilnuje tego
`test/docs-decisions.test.js`, więc nie ma ryzyka, że narracja przepada po cichu.

Kondensacja PR #93 (2026-09-02): 75 z 116 wpisów rejestru straciło prozę na rzecz
reguły i strażnika; stąd tu 77 przypadków (dwa wcześniejsze: L91, L106).

## L91 (2026-08-29) — przypadek

**Objaw:** runda 2 Żywym Testerem (18 partii, M256) wyprodukowała 12 komunikatów
„trigger bez efektu (nie było czego wykonać)": Trostani Discordant ×4,
Veiled Ascension ×3, Jyoti, Moag Ancient ×3, Plague Reaver ×1, Chronic Flooding
×1. Dla czterech pierwszych komunikat był NIEPRECYZYJNY — karta nie miała na
kim działać (brak zakrytych stworów, brak cudzych stworów, brak stworów-lądów,
brak innych stworów), a gracz czytał „nie było czego wykonać", czyli komunikat,
który sugeruje usterkę (kardynał 1 z AUDYT_M255).
**Przyczyna:** `resolveTrigger` wnioskował powód z LICZBY nowych zdarzeń
(`producedNothing`). Milczenie ma jednak TRZY źródła: pusty zbiór odbiorców,
brak paliwa (pusta biblioteka przy młynowaniu) i stan już docelowy (CR 701.20b —
tapnięcie tapniętego, M106/Z2). Dotychczasowe rozróżnienie brało pod uwagę dwa
z nich; trzecie („nikt nie pasuje do efektu") było nierozróżnialne od „efekt
wykonał się bez skutku", bo oba nie produkują zdarzeń.



**Reguła (szczegóły punktów 3–6, wyniesione z rejestru przy kondensacji 2026-09-19b):**
3. Efekt, który ma w zbiorze samego siebie, nie zgłasza pustego zbioru. Efekt idempotentny nie zawsze działa na ŹRÓDŁO — aura na GOSPODARZA (`attachedTo`), więc „cel albo źródło" (M189/Z2e) nie wystarcza (Silken Strength, M256/J). Village Bell-Ringer zawsze jest własnym odbiorcą — tam tabela zbiorowa (`STATE_IDEMPOTENT_MASS_EFFECTS`; M106/Z2).
4. Do każdego wpisu kontrola pozytywna: test, w którym zbiór NIE jest pusty (H1b/H2b/H3b/H4b/H5b/H6b). Bez niej asercja „brak komunikatu" bywa zielona, bo nic się nie dzieje (M255/G2).
5. Heurystyka NAZWY (`_each_`, `_all_`) wyłącznie w strażniku (skan: typ zbiorowy ma wpis albo wyjątek). Silnik kluczuje po typie.
6. Komunikat dla gracza to NIE ozdoba: „brak legalnych celów" mówi, co zrobić dalej; „nie było czego wykonać" — tylko że coś nie zadziałało.
## L106 (2026-08-31) — przypadek

**Objaw (M269):** po „Creatures you control get +2/+2 until end of turn"
kradzież buffowanego stwora NATYCHMIAST kasowała bonus (4/6 → 2/4); buff
ujemny po przejęciu LECZYŁ. CR 611.2c: zbiór obiektów efektu ciągłego ustala
się RAZ, przy rozstrzygnięciu.

**Przyczyna:** `untilEndOfTurnBonuses` (`permanents.js`) miała DWA filtry tej
samej przynależności — zamrożony `objectIds` (M101/B2) i starszy
`object.controllerId === buff.controllerId`. Póki kontrola się nie zmienia,
dają ten sam wynik, więc żaden test nie świecił.

## L107 (2026-08-31) — przypadek

**Objaw (M269–M273 — 13 błędów tą techniką):** silnik ma choke pointy
(`addCounter`, `addPoisonCounters`, `deathZoneFor`, `untapObject`,
`moveObjectDirectly`), a obok żyją ścieżki robiące to samo własnym kodem:
`player.poison += 1`, ręcznie złożone `counters`, `'graveyard'` na sztywno,
`tapped: false` przez `Object.freeze`, mutacja `state.zones` wprost. Testy są
zielone, bo GŁÓWNY skutek się zgadza — giną SKUTKI UBOCZNE helpera: zdarzenie
dla logu i bota, wybór strefy przy liczniku finality, wyjście z walki, efekty
zastępujące (stun, indestructible, regeneracja).

**Przyczyna:** helper powstaje później niż jego pierwsi klienci albo dochodzi
mu odpowiedzialność, a ręcznych kopii nikt nie migruje — nie znajdziesz ich po
NAZWIE mechaniki, bo one jej nie zawierają.

## L105 (2026-08-31) — przypadek

**Objaw (M268):** handoff M267 odnotował, że etykiety `bestow`/`morph`
składają koszt po staremu, ale „dziś ich koszty są generyczne, więc to ryzyko,
nie błąd". Skan rodziny alt-kosztów pokazał, że to nieprawda w DWÓCH miejscach:
- `leafcrown-dryad` („Bestow {3}{G}") i `tumbleweed-rising` („Plot {2}{G}")
  nie miały `colors` w definicji (bliźniak `spinewoods-paladin` miał);
- morph i kicker sklejały pipy OBOK pełnej kwoty: Willbender („Morph {1}{U}",
  `morphCost: 2`) pokazywał „{2}{U}" — TRZY many zamiast dwóch.

**Przyczyna:** to samo co L100/4 — powtórzona składanka „generic + pipy", tylko
groźniejsza. Poprawne kopie liczą `generic = cost - colors.length`, a te dwie
doklejały pipy do NIEZMNIEJSZONEJ kwoty, więc cena rosła o liczbę pipów. Sześć
kopii w jednej warstwie rozjechało się tam, gdzie nikt nie porównał z Oracle.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/m268-alt-koszt-pelna-rodzina.test.js` (11 testów: skan
katalogu po 14 mechanikach, piny bestow/plot/morph/kicker, test ŹRÓDŁA
płatności, strażnik regexowy). Mutacje: `colors` z normalizacji bestow →
4 RED; `coloredPipsOf(cardId)` w bestow → 1 RED; pipy obok kwoty → 1 RED.
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L105)
## L104 (2026-08-31) — przypadek

**Objaw (Żywy Tester M267, profile explorer/hoarder, seedy 511/516/523):**
panel pokazywał „Rzuć z Cleave: Lunar Rejection (koszt 4)" i „Ucieczka:
Sweet Oblivion (koszt 4)", a Oracle mówi „Cleave {3}{U}" i „Escape {3}{U}".

**Przyczyna — dwie warstwy, jedna klasa:**
1. `colors` w ogóle nie istniało w definicjach trzech kart z cleave/escape,
   a normalizacja w `registry.js` i tak by je ucięła: jawna lista pól
   przepisywała `{ cost, exileCount }` / `{ manaCost, targets, effects }`.
   To CZWARTA kopia listy pól z L101 (po generatorze, transporcie i widoku),
   przy czym sąsiedni `buyback` w tym samym obiekcie już `colors` przepuszczał.
2. Płatność (`spells.js`) brała pipy z `coloredPipsOf(object.cardId)` —
   z kosztu BAZOWEGO karty. Wynik był poprawny, ale przypadkiem: wszystkie
   trzy karty mają w koszcie bazowym ten sam {U} co w alt-koszcie.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/m267-alt-koszt-kolory.test.js` (5 testów, w tym skan
katalogu i test ŹRÓDŁA płatności czytający `spells.js`). Mutacje: `colors`
z normalizacji `registry.js` → testy 1–3; `coloredPipsOf(object.cardId)`
w cleave/escape → test 5.
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L104)

### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Reguła:** alternatywny koszt (cleave, escape, madness, suspend, plot, bestow)
to OSOBNA cena — jego pipy należą do jego deskryptora, a czytanie kolorów
z kosztu bazowego jest błędem nawet wtedy, gdy dziś daje dobry wynik (pierwsza
karta o innym kolorze alt-kosztu łamie płatność, CR 601.2b); wzorzec zrobiony
dobrze: madness (M161/O2). „Testy zielone" nie zamyka pytania o ŹRÓDŁO: gdy
poprawność wynika ze zbiegu okoliczności w danych, strażnik pinuje źródło, nie
wynik. Dokładając pole do deskryptora, przejdź WSZYSTKIE kopie jawnej listy pól
(L101) — normalizacja w `registry.js` jest czwartą i najłatwiej o niej
zapomnieć (sygnał: pole widać w `card-data.js`, a `REGISTRY.get(id)` nie).
Strażnik porównuje Oracle z definicją dla CAŁEGO katalogu, nie dla zgłoszonej
karty.
**Strażnik:** `test/m267-alt-koszt-kolory.test.js` — 5 testów; szczegóły: archiwum (L104).

## L103 (2026-08-31) — przypadek

**Objaw (zgłoszenie właściciela M266/B):** log pisał „Nieprzyjaciel rzuca
Liliana's Triumph → cel: Ty", a Oracle brzmi „Each opponent sacrifices
a creature of their choice" — bez słowa „target".

**Przyczyna:** M203/2 zamodelował „każdy przeciwnik" jako
`targets: [{ type: 'player', opponent: true }]`. W 1v1 wskazuje to zawsze tę
samą osobę, więc wyglądało na równoważne — nie jest. Czar bez celów
(CR 115.1) i czar z celem różnią się obserwowalnie: ten drugi fizzluje przy
hexproof (CR 115.6), daje się zepsuć usunięciem celu i pokazuje w UI wybór,
którego karta nie oferuje.

**Proza z rejestru (kondensacja 2026-09-20e):**

4. Strażnik KLASOWY: skan katalogu sprawdza implikację „brak słowa target
   w Oracle ⇒ brak `targets`". Pin na jedną kartę uśpiłby klasę — bliźniaki
   (Dreams of Steel and Oil: poprawne, ma „Target opponent") wyglądają
   identycznie w kodzie i różnią się TYLKO Oracle.

### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** log pisał „cel: Ty” przy Liliana's Triumph, a Oracle nie ma celu (each opponent sacrifices).

**Reguła:**
1. `targets` w definicji karty deklaruje wyłącznie to, co Oracle nazywa
   słowem „target". „Each opponent", „each player", „defending player"
   to ZAKRES efektu — modeluj polem efektu (`scope: 'each_opponent'`),
   wzorzec: `discard_each_opponent`.
2. Gałąź efektu ma obsłużyć oba warianty, gdy istnieje karta-bliźniak
   z celem (tu Grave Exchange: „TARGET player sacrifices…") — jedna gałąź,
   dwie ścieżki, zero specjalnych przypadków po nazwie karty (ADR 0002).
3. „W 1v1 wychodzi na to samo" nie jest argumentem: różnicę widać przez
   hexproof, kontrę usuwającą cel i przez UI. Model ma być zgodny
   z Oracle, nie z liczbą graczy przy stole.

**Strażnik:** `test/m266-zgloszenia-wlasciciela.test.js` (skan katalogu, dziś
0 naruszeń). Mutacja: przywrócenie `targets` Liliana's Triumph → 4 RED.

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L103)

## L102 (2026-08-31) — przypadek

**Objaw (Żywy Tester M265, dwa detektory, dwie partie):**
1. `theros` vs `worek-basni` seed 332 — bot rzucił Sleep of the Dead (tap
   + „doesn't untap") we WŁASNEGO Blade-Blizzard Kitsune, który miał
   atakować, płacąc za to {1}.
2. `worek-mroczny` vs `alara` seed 331 — sonda zgłosiła „oferta bez skutku"
   dla drugiej aktywacji Soulbright Flamekin, choć ta realnie przybliżała
   trzecią rezolucję („add {R}×8").

**Przyczyna (jedna klasa, dwie manifestacje):**
1. Rodzina „darmowych rzutów" (suspend / rebound / madness / grave-free-cast)
   enumeruje ofertę PER ZESTAW CELÓW. M212/Z7 dołożył `freeCastTargetPenalty`
   trzem członkom; czwarty (`resolve_grave_free_cast`, Halo Forager) został
   bez kary i bez pinu — wszystkie cele remisowały, bot brał pierwszy
   z brzegu. Do tego wpis GROBU w `playerView` nie niósł `spell` (M212/Z7
   naprawił to tylko dla WYGNANIA), więc nawet z karą wycena czytałaby pustkę.
2. `abilityResolvedThisTurn` (postęp `onNthResolve`) nie był w
   `stateFingerprint`, więc sonda nie widziała skutku, a dwa różne stany
   miały identyczny odcisk (ADR 0005).

**Strażnicy:** `test/m265-grave-free-cast-target.test.js` (4 testy),
`test/m265-nth-resolve-fingerprint.test.js` (3 testy). Mutacje: usunięcie
`freeCastTargetPenalty` z `resolve_grave_free_cast` → testy celu; usunięcie
`spell` z wpisu grobu (`game-state.js`) → te same testy; usunięcie
`abilityResolvedThisTurn` z `fingerprint.js` → testy odcisku i sondy.


**Mutacje, którymi sprawdzono strażnika (wyniesione z rejestru 2026-09-06):**
brak rozrównienia (`zawsze no_result`) → H1, H1c, H2; `zawsze
no_targets` → H3; selektor bez filtra kontrolera → H1c; selektor właściciela
zawsze pusty → H2b; wycięcie wpisu `buff_land_creatures` → H4, H7;
`sacrifice_each_other_creature` → H5, H7; `mill_cards` → H3, H7;
`empty_library` → `no_targets` → H3; wycięcie masowej idempotentności
(untap_all) → H6.


### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** bot rzucił Sleep of the Dead na WŁASNEGO stwora (seed 332).

**Reguła:**
1. Naprawiając wycenę/widok dla JEDNEJ komendy, wypisz całą jej rodzinę
   i zamknij wszystkie naraz — albo dopisz strażnika wymieniającego rodzinę
   z nazwy. Grep po funkcji-karze (`freeCastTargetPenalty`) daje listę od ręki.
2. Deskryptor potrzebny wycenie musi być w widoku KAŻDEJ strefy jawnej, z
   której da się zagrać (grób CR 400.2, wygnanie CR 406.3) — nie tylko tej,
   którą zgłoszono.
3. Pole stanu zmieniające PRZYSZŁE możliwości (liczniki postępu, „n-ty raz
   w turze") należy do odcisku. Test: czy dwa stany różniące się tylko tym
   polem mają ten sam fingerprint? Jeśli tak, sonda no-op jest ślepa.
4. Zgłoszenie sondy „bez skutku" weryfikuj najpierw wobec ODCISKU: fałszywy
   alarm zwykle znaczy brak pola w odcisku, czyli błąd warstwę niżej.

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L102)

## L100 (2026-08-31) — przypadek

**Objaw (Żywy Tester M265, worek-basni vs final-fantasy seed 303):** modal
„Rozgrywka" pisał „Zoraline, Cosmos Caller — zapłacić {2} i 2 życia?",
a przycisk decyzji tuż pod nim „Zapłać {W}{B} + 2 życia — efekt odpali".
Koszt Oracle to {W}{B}; „{2}" to cena, której w grze nie ma (za dwie many
bezbarwne nie da się zapłacić dwóch pipów kolorowych).

**Przyczyna:** dwie warstwy prezentacji czytają z DWÓCH różnych źródeł.
Przycisk bierze koszt z `playerView` (`costColors` z `trigger.payColors` —
`game-state.js:5726`), a opis zdarzenia z samego zdarzenia
`optional_pay_required`, które niosło tylko `payMana`/`payLife`. Nikt nie
zauważył, bo obie warstwy „działały", tylko mówiły co innego.


**Grep rodzeństwa i mutacje (wyniesione z rejestru 2026-09-06):**
`pay_or_sacrifice_required`, `counter_pay_required`,
   `ward_choice_required` renderowały koszt jako gołe `{N}`.
   **DOMKNIĘTE w M266/E.** Skan katalogu pokazał, że dla MADNESS ta karta już
   istniała (Terminal Agony {B}{R}, Revolutionist {3}{R}) — log pisał „rzuć za
   {2}", cenę niemożliwą do zapłacenia. Naprawa nie dołożyła trzeciej kopii
   składanki: `costSymbols(amount, colors)` (`src/table/mana-icons.js`) jest
   JEDYNYM źródłem dla obu warstw, a `madness_ready_required` i komendy
   `resolve_madness_cast`/`resolve_pay_or_sacrifice` niosą `costColors`.
   Strażnik: `test/m266-koszt-pipy.test.js` (5). Wniosek: „dziś to prawda"
   w ostrzeżeniu o rodzeństwie weryfikuj od razu SKANEM KATALOGU — błąd
   zwykle już jest w grze.


### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** modal „Rozgrywka” pisał inny koszt niż przycisk pod nim.

**Reguła:**
1. Zdarzenie opisujące DECYZJĘ o koszcie musi nieść komplet składników ceny
   (kwota + pipy kolorów + życie + poświęcenia) — tyle, ile potrzeba, żeby
   opis dało się złożyć bez sięgania do stanu. Bramka: czy `describeGameEvent`
   umie odtworzyć dokładnie tę samą cenę co komenda w `legalCommands`?
2. Naprawa idzie do EMITERA zdarzenia (`triggers.js`), nie do renderera —
   renderer bez danych i tak nie ma czego pokazać.
3. Do każdej takiej pary warstw pisz test SPÓJNOŚCI (`payColors` zdarzenia
   `deepEqual` `costColors` komendy), nie tylko test tekstu — sam tekst
   zielenieje po zahardkodowaniu jednej karty.
**Strażnik:** `test/m265-optional-pay-colored-cost.test.js` (5 testów; mutacje
w narracji: `payColors` ze zdarzenia → 1, 2, 5; goły `{N}` w opisie → 2, 3).

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L100)

## L99 (2026-08-31) — przypadek

**Objaw (audyt PR #90, mutacja M8):** M264 zamknął wyciek nazwy zakrytej
karty przy `trigger_resolved` w DWÓCH miejscach `src/table/session.js` —
w opisie tekstowym (`objectOrLki`) i w bramce SKANU karty (`hiddenLive`
w `noteBotMove`). Test powstał tylko dla tekstu. Usunięcie `e.sourceId`
z bramki skanu przechodziło cały `test/fow-facedown-names.test.js`
(17/17 zielone), a w modalu obok poprawnego „Morph — trigger się
rozstrzyga" pojawiała się MINIATURA realnej karty przeciwnika (CR 708.2).

**Przyczyna:** ta sama informacja ukryta wycieka dwiema powierzchniami
(nazwa i obraz), a plik testowy nazwany po zgłoszeniu („nazwy face-down")
sugerował pełne pokrycie tematu. Recydywa klasy L41/L70.

## L98 (2026-08-31) — przypadek

**Objaw (M261, zgłoszenie właściciela):** modal „Rozgrywka" doklejał
„Tura N — Ty" + „Dobierasz…" do ogona tury bota (rozstrzygnięty Divest,
discardy z cleanup, obrażenia z walki) w jednym oknie — bufor ruchów
narastał między pauzami bez świadomości, że przekroczył granicę tury.

**Przyczyna:** bufor czyszczony był tylko przy POKAZANIU; wszystko, co
nastąpiło między pauzami, lądowało w jednej paczce bez względu na to,
czy zaczęła się nowa tura. Render rysuje JEDNĄ paczkę na raz, więc
„naprawa w renderze" nie istnieje — granica musi być widoczna w buforze.

**Proza z rejestru (kondensacja 2026-09-20e):**

5. Test wariantów patrzy na BLOKI, nie na przebieg: co najwyżej jeden
   nagłówek tury na blok i nagłówek zawsze pierwszą linią, na wielu
   seedach — RED złapał „Divest zostaje rozstrzygnięty | Tura 3 — Ty".
## L97 (2026-08-31) — przypadek

**Objaw (M260, uwagi właściciela z PR #89):** trzy zgłoszenia do Fertile
Thicket, przy których SILNIK był bezbłędny (skip/`chosenCardId:null`/
`bottomOrder` — pełny Oracle, walidacja permutacji działała). Cała wina
leżała w UI: (1) etykieta opcji „bez landa” miała fallback
`'basic land na wierzch biblioteki'` („co to za opcja???”), (2) etykieta
skip opisywaliśmy „Odłóż wszystko na spód” — czyli opcję INNĄ, (3) brak
kroku „zaglądnij?” — opcje z nazwami Mountain/Island zdradzały karty,
zanim gracz zdecydował, CZY patrzy, więc „you may look” było pozorne,
a sortera kolejności spodu nie było w ogóle.

**Przyczyna:** `commandLabel` liczy etykietę z SAMEJ komendy i nie wie,
czym komenda jest w kontekście decyzji; etykiety powstawały „na oko”
bez testu. Dodatkowo licznik `basicLandCount` w wydarzeniu startowym
trafiał do WSPÓLNEGO logu — prywatna wiedza z „look” (ile basic landów
na wierzchu) wyciekała przeciwnikowi.

---

**Proza z rejestru (kondensacja 2026-09-20e):**

**Strażnik (pełna lista):**
**Strażnik:** `test/m260-uwagi-wlasciciela.test.js` (13 testów: silnik,
widok FoW, wizard 3-krokowy, etykiety, log, Pyxis CR 406.3, scenariusz
pustej biblioteki). Czerwienieją po cofnięciu każdej z czterech napraw.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/m260-uwagi-wlasciciela.test.js` (13 testów; po cofnięciu
każdej z czterech napraw czerwienieje; scenariusz pustej biblioteki).
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L97)

### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** trzy zgłoszenia do Fertile Thicket — silnik był bezbłędny, błąd w warstwie prezentacji.

**Reguła:**
1. Etykieta opcji opisuje skutek WŁASNEJ komendy — fallback tekstowy
   („basic land…” zamiast nazwy z `nameOfObject`) to bug, nie ozdoba.
2. Decyzja z wiedzą prywatną (look/scry-like) wymaga testu UI, że PRZED
   decyzją nie pojawia się ŻADNA nazwa karty — w etykietach opcji,
   podglądach i logu. Rezygnacja z „you may look” musi być możliwa
   „na ślepo”.
3. Log to też warstwa prezentacji: prywatne dane zdarzenia
   (`basicLandCount`) nie idą do wspólnego opisu; jawne jest tylko to,
   co Oracle nazywa reveal (tu: wybrany basic land).
4. Poprawny silnik + brak asercji na etykiety = nierozpoznawalna
   regresja UX. `commandLabel` i wizardy mają własne testy jak każdy
   inny kontrakt.

**Strażnik:** `test/m260-uwagi-wlasciciela.test.js` — 13 testów; szczegóły: archiwum (L97).

## L96 (2026-08-30) — przypadek

**Objaw (M259, brązowa odznaka):** 7 błędów vs zasady w katalogu kart
(Instant zamiast Sorcery ×2, MV bez symboli phyrexian, złe subtypy ×2,
koszt craft/echo bez pipów kolorowych) — po ~15 audytach PR i wielu
bug-huntach. Wszystkie wykryte w ~30 minut MASOWYM porównaniem kart ze
snapshotami `docs/cards/scryfall-*.json` (pola mechaniczne: CMC, P/T,
typy, podtypy, kolory) + czytaniem zrzutu Oracle-vs-deskryptory — a nie
czytaniem definicji jedna po drugiej.

**Pułapki wykryte po drodze:**
1. **~275 realnych kart żyje poza `REAL_CARDS`** (historycznie
   dołożone do `VIRTUAL_BASIC_LANDS`) — audyt po eksporcie tablicy
   omijał je w całości (wśród nich druga karta phyrexian!). Prawda
   jest `createCardRegistry().all()`.
2. Rozbieżności typów przy `//` (MDFC/DFC) to fałszywe alarmy — model
   dwutwarzowy jest jawny; filtruj przed raportowaniem.
3. Fałszywe poczucie bezpieczeństwa dają testy asercji danych: tablice
   „oczekiwanych wartości" (batch11: `['porcelain-legionnaire', 3, 1, 2]`)
   zamrażają BŁĘDNE dane razem z poprawnymi — strażnik musi liczyć
   oczekiwaną wartość ze ŹRÓDŁA prawdy (MANA_COSTS), nie z ręki.

## L95 (2026-08-30) — przypadek

**Objaw (M258/F3 — ward):** mechanika resolve_ward_pay_choice działała
regułowo po napisaniu handlera w game-state.js — a testy W2 padały na
`invalid_command` (COMMAND_TYPES), potem na wyjątek w event() (EVENT_TYPES).
Kolejne pominięcia czekały dalej: 6 list-strażników priorytetu (4274/5227/
6118/6303/6420/6429 — pominięcie = nadpisanie priorytetu i zakleszczenie),
klasyfikator poleceń OBU botów (heuristic + aggro), PAYMENT_DECISION_TYPES
kreatora many, describeGameEvent, 3 mapy etykiet render.js + opis komendy.

## L92 (2026-08-30) — przypadek

**Objaw (audyt PR #88, M258/A3):** README mówił „3735/3735 testów, 2894.7 kB"
— to stan sprzed 8 etapów TEGO SAMEGO PR-a (naprawa D1 z audytu PR #87 weszła
w etapie 1, potem etapy 3–10 dołożyły 76 testów i 39 kB). Recydywa D1 w
kwartał, tym razem w obrębie jednej sesji.

**Przyczyna:** „Bieżący stan" zaktualizowano w środku sesji (przy okazji
innego zadania), a każdy kolejny zielony commit z definicji go dezaktualizuje.
Kolejne etapy miały własne bramki (testy/build), ale żadna bramka nie patrzy
na README — dokumentacja nie czerwienieje.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/dokumentacja-budzet-lektury.test.js` pilnuje budżetu
lektury, NIE zgodności liczb — egzekwowanie reguły 1 pozostaje procesowe
(domknięcie sesji wg ENVIRONMENT §7).
## L88 (2026-08-29) — przypadek

**Objaw:** `node tools/benchmark.mjs --full` kończył się „Kontroler nie znalazł ruchu mimo legalnych komend" — bez meczu,
bez stanu. Drugi bieg po to samo. Po dopisaniu kontekstu do narzędzia
diagnoza zajęła 60 s: tura 15, `combat_damage`, priorytet p2, oferta
`activate_ability, concede`.

**Przyczyna:** reguła M172/C „pass nie domknie kroku obrażeń" żyła w DWÓCH
kopiach — `execute` (odrzucenie `combat_unresolved`) i budowa oferty
(`blockedByCombat`) — i obie blokowały pass KAŻDEMU graczowi, choć jedyna
alternatywa (`resolve_combat`) jest oferowana wyłącznie graczowi AKTYWNEMU.
Obrońca zostawał z samym `concede`.

## L87 (2026-08-29) — przypadek

**Objaw:** transkrypt `worek-mroczny vs theros` (seed 47): „Kulrath Mystic —
trigger (rzucenie czaru)" + „trigger bez efektu (nie było czego wykonać)", a
na stole w tej samej turze: „Kulrath Mystic · Czujność · +2/+0 · 4/4". Efekt
DZIAŁAŁ, tylko nikomu o tym nie powiedział. Ten sam komunikat właściciel
zgłaszał dla Altara of the Goyf (M254/E) — tam był prawdą (pompowany był
artefakt), po naprawie celu stałby się kłamstwem.

**Przyczyna:** `buff_creature_until_end_of_turn` zapisuje buff w
`state.untilEndOfTurnBuffs` i nie emituje ŻADNEGO zdarzenia, a `resolveTrigger`
czyta „0 nowych zdarzeń" jako „trigger bez efektu". Bufy MASOWE z tej rodziny
(`buff_creatures_you_control`, `buff_attacking_creatures`,
`buff_opponents_creatures`) wołają `emitMassBuff` i są widoczne — jeden członek
milczał (klasa M138/Z4 dla `set_base_pt_until_end_of_turn`).

**Sygnał:** log mówi „brak efektu", a stan się zmienił — sprawdź emisję, nie
treść efektu.

## L86 (2026-08-28) — przypadek

**Objaw (zgłoszenie właściciela, tryb wysoko-graficzny):** „Rzuciłem czar, a
akcja poszła dalej i zaczęła się następna tura i nieprzyjaciel rzucił czar i
pokazał się ekran z grafikami tego ostatniego czaru nieprzyjaciela, a mojego
w ogóle nie było pokazanego." Warstwa otwierała się z obserwatora `onCast`,
ale pętla `advance()` leciała dalej — w jednej komendzie potrafią przejść trzy
rzuty i następna tura.

**Przyczyna:** obserwator był „donosicielem" (wypadek przy grze), nie
„uczestnikiem" (ktoś, kogo gra pyta o zgodę). Brakowało pauzy (sesja przerywa
`advance()` po bieżącej komendzie) i kolejki (każdy rzut osobno, nie tylko
ostatni). Bez kolejki pauza zamienia „widzę ostatni" na „widzę pierwszy" —
drugi błąd tej samej klasy.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`session.artPausePending` / `continueArtPlay()`
(`src/table/session.js`), `createArtShowcaseQueue` (`src/table/art-showcase.js`),
testy C1–C3 w `test/m254-uwagi-wlasciciela.test.js`.
## L85 (2026-08-28) — przypadek

**Objaw (Batch 51, Kulrath Mystic — „Whenever you cast a spell with mana value
4 or greater"):** warunek `spellManaValueAtLeast: 4` czytał
`eventData.manaCost` zdarzenia `permanent_cast`: przepuszczał czar z obniżką
(MV 5 zapłacone {3}) i odrzucał czar bez obniżki przy koszcie alternatywnym.
Testy karty były zielone, bo w nich koszt = mana value.

**Przyczyna:** jedno pole niosło dwa fakty: `eventData.manaCost` w zdarzeniu
rzutu to koszt ZAPŁACONY (po obniżkach, po koszcie alternatywnym), a mana
value (CR 202.3) wynika z kosztu WYDRUKOWANEGO, czyli
`eventData.object?.manaCost`.

## L84 (2026-08-28) — przypadek

**Objaw (Batch 51):** po dodaniu trzech elementów (`buff_attacking_creatures`,
`buff_creature_until_end_of_turn`, zdarzenie `creature_became_renowned`) pełny
`npm test` pokazał PIĘĆ czerwonych testów, z czego cztery nie dotyczyły
mechaniki, tylko jej OTOCZENIA: brak etykiety PL (strażnik M122), brak wyceny
bota (M157), brak wpisu w `EVENT_TYPES`, brak opisu w `describeGameEventRaw`
(M134). Piąty to złoty fixture bota (osobna lekcja: L25).

**Przyczyna:** mechanika w silniku to JEDNO z kilku miejsc, gdzie deskryptor
musi istnieć. Strażniki są osobne i każdy zgłasza swój brak własnym
komunikatem, więc kolejka redów jest kosztem PROCESOWYM (~2 min za pełny
test), nie dowodem błędu w mechanice.

**Dopisek (M255):** czwarte dowiązanie (etykieta LOGU) nie miało ŻADNEGO
strażnika, więc `ABILITY_EFFECT_LABELS` w session.js dziurawiała się latami:
29 z 52 typów efektów zdolności aktywowanych bez opisu (log: goła nazwa karty
— „Nieprzyjaciel aktywuje zdolność: Thunderstaff"). Strażnik `M255/C1`
(`test/m255-petla-jakosci.test.js`) żąda opisu dla każdego typu efektu —
wzorzec z A2a/A2b (M179), tylko dla efektów zamiast keywordów. Wniosek:
dowiązanie BEZ strażnika dziurawieje nawet wtedy, gdy autor karty o nim pamięta
(Batch 51 dodał wpisy do etykiet PANELU w render.js — druga tabela, ten sam
kształt, zero powiązania).

**Dokumentacja:** sekcja „Obowiązki przy nowym deskryptorze" w
`docs/cards/HOW_TO_ADD_CARD.md`.

## L82 (2026-08-28) — przypadek

**Objaw (M251):** poprawna etykieta „Użyj domyślnego przydziału (zabójcze
obrażenia…)" złamała test `choice-request-ui` — test lokalizował przycisk po
TEKŚCIE (`findAll(host, 'button', 'Domyślnie')`), nie po klasie
`damage-wizard-default`. Copy poprawne + logika poprawna = test czerwony.

**Przyczyna:** jeden test wiązał DWIE rzeczy — lokalizację widgetu i regułę
gry — przez najbardziej lotną warstwę (copy). Etykiety tekstowe to warstwa,
którą najczęściej ruszają uwagi UX (M162/C, M202/D, M211); kontraktem DOM jest
klasa semantyczna / `data-*`. Test pisał się wtedy, gdy copy było stabilne.

## L81 (2026-08-28) — przypadek

**Objaw (audyt PR #85, N2):** bramka oferty `pass_priority` dostała
`firstDecisionOwner == null` (dokończenie unifikacji z Batch 47). Zielony
rdzeń odpowiedział JEDNYM czerwonym testem: M33 („ślepa decyzja pokoju gaśnie,
gra toczy się dalej"). Wspólna `firstPendingDecisionPlayerId` liczyła
`pendingRoomTargets` po SUROWEJ długości tablicy, a zastępowana kopia miała
filtr „na żywo" (`legalRoomTargetCandidates(…) > 0`).

**Przyczyna:** unifikując N kopii (L41) porównałem PRZEDMIOTY list (61 pól
ręcznego łańcucha ⊆ 62 funkcji), ale nie SEMANTYKĘ pozycji. Kopie narosły o
lokalne filtry jakości (`triggerTargetsBlock`, `roomTargetBlocks`); funkcja
„prawdy" miała filtr tylko dla jednej z nich (`triggerTargetDecisionPending`).
Rozjazd wyszedł w pętli uruchomieniowej (jak L37).


### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** bramka `pass_priority` dostała `firstDecisionOwner == null` po unifikacji (Batch 47).

**Reguła:**
1. Przy zamianie kopii na wspólną funkcję zrób tabelę „co kopia sprawdza" ×
   „co funkcja sprawdza" — różnica w FILTRZE to kontrakt do przeniesienia.
   Surowe `length > 0` kontra `some(legal(…))` to RÓŻNE reguły (pokrewne L80).
2. Zanim zaakceptujesz regresję po takiej zamianie, rozstrzygnij, która strona
   mówi prawdę o REGULE (tu: M33 — ślepa decyzja musi przestać blokować;
   naprawiana jest funkcja wspólna, nie test).
3. Ślepe decyzje to stała klasa stanu (`pendingRoomTargets`,
   `pendingTriggerTargets`): każda kolejka wieloelementowa dostaje pytanie
   „co, gdy wpis zdążył umrzeć?" (przycinanie w `pruneDeadPendingDecisions`
   + filtr w `firstPendingDecisionPlayerId`).

**Strażnik:** filtr pokoju w `firstPendingDecisionPlayerId`,
`test/room-targets-staleness.test.js` (M33),
`test/manifest-dread-pass-offer.test.js` (N2).

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L81)

## L80 (2026-08-26) — przypadek

**Objaw (M220, pętla jakości, h9):** bot aktywował Saddle na Trained Arynx
(`set_saddled`, idempotentny do EOT) 3× w jednej turze, tapując kolejne stwory
za nic — mimo że `set_saddled` był w `IDEMPOTENT_EOT_EFFECTS`.

**Przyczyna:** strażnik (`pendingTwin`, M179/B) sprawdzał tylko, czy
IDENTYCZNA aktywacja WISI NA STOSIE. Gdy pierwsza się rozstrzygnęła i nadała
stan, na stosie nic nie wisiało, a flaga `saddled` siedziała na permanencie.
Strażnik pilnował KOLEJKI, nie SKUTKU.

## L78 (2026-08-26) — przypadek

**Objaw:** `docs/LESSONS.md` (1930 linii) i część ADR-ów zostały obejrzane we
fragmentach (kilka najnowszych lekcji + nagłówki), bo narzędzie czytające
zwracało pliki z ucięciem (`truncated`/`hasMore`). Właściciel: „jeśli jakiś
plik z obowiązkowej lektury nie został przeczytany w całości, to należy go
pobrać tak, żeby przeczytać go w całości".

**Przyczyna:** „zielony" odczyt jednego chunka wygląda identycznie jak
przeczytanie całości (jak L68: brak skutku nieodróżnialny od poprawnego), a
AGENTS.md §0 nie nazywało wprost, że pojedynczy plik też czytasz do końca.

## L77 (2026-08-26) — przypadek

**Objaw (M216/M217), dwa błędy jednej klasy:**
- **Devour** (Gorger Wurm, CR 702.82a): trigger ETB (Impact Tremors) odpalał w
  tym samym przebiegu skanu, w którym do kolejki trafiała decyzja devour —
  widział stwora PRZED licznikami. Devour to efekt ZASTĘPCZY wejścia.
- **Exploit** (Gurmag Drowner, CR 702.110a): `return` przy braku kandydatów
  ucinał CAŁE zdarzenie wejścia — pomijały się też triggery niezwiązane
  („creature_you_control_enters", landfall…).

**Przyczyna:** blok wejścia traktował „kolejkuj decyzję" i „odpal triggery"
jako jedną niepodzielną jednostkę. Tymczasem to NIEZALEŻNE następstwa:
permanent wszedł na pole niezależnie od tego, czy gracz ma co poświęcić.

## L71 (2026-08-25) — przypadek

**Objaw (M212):** naprawa wyceny darmowego rzutu wyglądała na działającą
(testy zielone), a była martwa: helper szukał opisu czaru po `cmd.cardId` w
`view.zones.exile` i zawsze dostawał `undefined`, więc kara za zły cel
wynosiła 0 — tyle samo co przed naprawą.

**Przyczyna:** oferta niesie DWA identyfikatory — `cardId` (która karta) i
`objectId` (który obiekt w strefie). Deskryptor `spell` wisi na OBIEKCIE
(CR 400.7: karta zmieniająca strefę to nowy obiekt). Lookup po `cardId` w
strefie obiektów jest składniowo poprawny i semantycznie pusty.

## L68 (2026-08-25) — przypadek

**Objaw (M210):** sonda sprawdzająca, czy obrażenia z delirium respektują
`protection from red`, wypisała „OK — brak obrażeń". Komenda w ogóle się nie
wykonała (`ok:false`, `unsupported_command`) — `pending` nie miał pola
`opponentId`, filtr kandydatów zwracał pustą listę. Brak skutku wziąłem za
poprawny skutek.

**Przyczyna:** sonda mierzyła STAN KOŃCOWY (`damage === 0`), nie sprawdzając,
czy badana ścieżka w ogóle pobiegła. Każdy powód odrzucenia komendy
(literówka w polu, brak klucza, niespełniony warunek) daje ten sam „zielony"
obraz co poprawna implementacja.

## L69 (2026-08-25) — przypadek

**Objaw (M210):** podstawowe landy miały `colors: ['R']` — pole „kolor"
zapisano jako „jaką manę produkuje". Kolor obiektu wyznacza koszt many
(CR 202.2), a land kosztu nie ma, więc każdy land był kolorowy: po animacji
(Awaken) Swamp stawał się czarnym stworem, obchodził „protection from black"
i spełniał „can't be blocked except by black". Test regresyjny utrwalał
pomyłkę (`def.colors === ['B']` z komentarzem „produkuje {B}").

**Przyczyna:** dwa pojęcia w jednym polu, bo dla landu „czarny" brzmi tak samo
w obu znaczeniach. Ujawnione przy okazji: Immersturm Skullcairn NIE MIAŁ
deskryptora `{T}: Add {B}` — działał wyłącznie dzięki tej pomyłce.

## L67 (2026-08-25) — przypadek

**Objaw (M209):** sweep Żywego Testera zaraportował `srodziemie vs ravnica s=7`
jako `[STOP] brak akcji w kroku 59`, choć w tej samej linii stało „Koniec
partii — wygrywa Bot". Podsumowanie policzyło partię jako niedokończoną
(`koniec=0`) i fałszowało obraz audytu.

**Przyczyna:** `run-game.mjs` miał helper `isGameOver()` z komentarzem
opisującym ten przypadek („panel akcji jest wtedy pusty prawidłowo"), wołany w
dwóch miejscach — ale NIE w gałęzi `res === 'none'`, czyli tam, gdzie pusty
panel jest objawem.

## L66 (2026-08-25) — przypadek

**Objaw (M208):** lektura startowa z `AGENTS.md` §0 ważyła ~605 kB (~194-258
tys. tokenów), z czego **384 kB to `PROJECT_STATE.md`** — „bieżący stan
projektu" urósł do 125 sekcji i 5904 linii (~80 sesji wstecz).

**Przyczyna:** plik miał w nazwie „STATE", a w treści był dziennikiem. Każda
sesja dopisywała sekcję (słusznie, ADR 0013), nikt nie pilnował SUMY, bo
żadna reguła nie mówiła, ile lektura MOŻE ważyć.

## L65 (2026-08-25) — przypadek

**Objaw (M207, mutacja):** `targetSlotsOf` ma dwie bramki: (1) warianty równej
długości, (2) pozycje nie dzielą kandydatów. Test B2 (Fireball „up to three" i
„any number of targets" → płaska lista) był zielony; mutacja USUWAJĄCA bramkę
(2) przeżyła — 23 testy dalej zielone.

**Przyczyna:** oba przypadki mają warianty RÓŻNEJ długości (`sizes = [1, 2]`),
więc odpadały na bramce (1) i nigdy nie docierały do (2). Zieloność była
zasługą innej linijki.

## L63 (2026-08-25) — przypadek

**Objaw (M206):** przebiegi Żywego Testera na części seedów nie kończyły się w
limicie kroków: 300 identycznych linii o tym samym oknie, zero ruchów — i
pogodne `== DETEKTORY: brak zgłoszeń ==`.

**Przyczyna:** sterownik szukał
`.choice-request-option input[type="checkbox"]`, a kreator wielocelowy
(M195/C) renderuje PRZYCISKI `.multi-target-toggle` ze stanem w tekście
(„[ ]” / „[x]”). `querySelectorAll` na nieistniejącym selektorze zwraca pustą
listę (bez wyjątku) → nic nie zaznaczono → „Zatwierdź" `disabled` → „Anuluj"
odtworzył to samo żądanie → pętla.

**Dlaczego gorsze niż crash:** narzędzie raportowało sukces. ŻADEN czar
wielocelowy (Fireball, Wrap in Flames, Grave Exchange) ani mulligan
z odłożeniem kart nie został przeklikany — czyli klasa modali, którą właściciel
kazał sprawdzić.

## L64 (2026-08-25) — przypadek

**Objaw (M206):** bot aktywował pump „+2/+2 do końca tury" w kroku *Początek
walki* i nie atakował (dwie many na efekt wygasający w cleanup); powtarzał to
co turę. Warunek: `view.turn.phase === 'combat'`, a komentarz nad nim mówił
„pump ma sens po deklaracji atakujących/blokujących".

**Przyczyna:** `beginning_of_combat`, `declare_attackers`, `declare_blockers`,
`combat_damage`, `end_of_combat` to TA SAMA faza (`TURN_STEPS`). Odbicie
M202/F, gdzie `step === 'main'` obejmował pre- i postcombat.

**Poprawka NIE polega na wykluczeniu kroku po nazwie:** pierwsze podejście
(`&& step !== 'beginning_of_combat'`) przesunęło marnotrawstwo w dwa inne okna.
Regułą jest STAN: efekt „do końca tury" kupuje coś tylko wtedy, gdy stwór
REALNIE walczy (`attacking || blocking`).

**Uwaga poboczna:** `attacking` NIE jest polem obiektu — `playerView`
wyprowadza je z `state.combat.attackers`. Test ustawiający je wprost przechodzi
z niewłaściwego powodu.

## L60 (2026-08-24) — przypadek

**Objaw (M203, audyt PR #74):** Żywy Tester miał domyślne talie `--human green
--bot red`; takich talii nie ma od M178 (ADR 0023). Sterownik wybierał talię
pętlą `for (const opt of select.options) if (opt.value === human) …` — BEZ
`else`, więc nieistniejąca nazwa nie była błędem: partia startowała na
domyślnym wyborze artefaktu, a pierwsza linia transkryptu i tak głosiła
`== NOWA PARTIA: gracz=green vs bot=red ==`. Audyt mierzył inną partię, niż
zapowiadał.

**Dlaczego groźne:** narzędzie audytowe jest ŹRÓDŁEM DOWODÓW (L33 + L24:
narzędzie „działa" i kłamie o stanie gry). Rozjazd przeżył ~25 sesji, bo nikt
nie kwestionował nazw talii w dokumentacji.

**Dopisek (pułapka weryfikacji):** test uruchamiający CLI dziedziczy jego
zależności — strażnik M203 był zielony lokalnie i CZERWONY w CI, bo
`run-game.mjs` importował `jsdom` statycznie, a CI (`node
tools/run-tests.mjs all`) nie robi `npm i` w `tools/table-tester`. Fix: leniwy
`await import('jsdom')` w `boot()`
(walidacja argv, `--help`, `--list-decks` nie potrzebują DOM). „Zielone
lokalnie" ≠ „zielone w CI".

## L59 (2026-08-24) — przypadek

**Objaw (M202, audyt PR #73 — dwa znaleziska jednej klasy):**
1. **N1.** Powerstone: „{T}: Add {C}. This mana can't be spent **to cast a
   nonartifact spell**". Implementacja (`purpose.artifactSpell`) opisała regułę
   ODWROTNIE („mana działa TYLKO przy czarze-artefakcie"), więc
   `producibleMana` odejmował manę ograniczoną przy każdej płatności i
   zdolność `{1}: Add {U/R/W}` przy Powerstone jako jedynym źródle nie miała
   oferty: silnik odbierał graczowi legalną akcję (L44).
2. **N4.** „As an additional cost to cast this spell, exile a creature you
   control" jest zapisane NA OBIEKCIE, a `payFreeCastAdditionalCost` (M201/U2)
   czyta `obj.spell.additionalCost`. Gałąź impulsu w `playerView` nie wiedziała
   o koszcie: Fear of Abduction wygnany impulsem dostawał ofertę
   `cast_permanent` bez `exileTargetId`, a `execute` ją odrzucał. Trzy gałęzie
   tej samej oferty (ręka, flash, impuls) liczyły koszt osobno (L41).

**Przyczyna (wspólna):** regułę „czego NIE wolno" zakodowano jako „co wolno",
a katalog ścieżek decydujących o niej nie był znany w jednym miejscu
(ograniczenie many: ~25 miejsc liczących budżet w spells/resources/abilities/
game-state/effects). Brak naturalnego choke pointa = każda nowa ścieżka
dziedziczy błędne domyślne.

**Proza z rejestru (kondensacja 2026-10-04f):**
**Przypadek:** — **N1.** Powerstone: „{T}: Add {C}.

**Reguła:**
1. Ograniczenie definiuj przez to, czego druk ZAKAZUJE:
   `restrictionApplies = purpose.castingSpell === true && purpose.artifactSpell !== true`.
   Wtedy płatność domyślna (zdolność, plot, suspend, proliferate) jest legalna
   z definicji, a wyjątek jest jawny w sygnaturze.
2. Cel wydania jest częścią kontraktu płatności. Przy >10 ścieżkach przegląd
   nie wystarczy — potrzebny **strażnik źródła**
   (`test/m202-straznik-celu-wydania-many.test.js`: każda funkcja
   `cast*`/`*Casts` pyta o manę z celem; zweryfikowany mutacyjnie).
3. Oferta i walidacja czytają JEDEN odczyt (L48/L41): koszt dodatkowy na
   obiekcie ma jedną funkcję (`exileAdditionalCostCandidates`) dla wszystkich
   gałęzi. Test nie jest „testem karty", tylko „testem ścieżki".
4. Sygnał przy audycie diffa: nowe pole `purpose`/`spendOnly`/`additionalCost`
   bez wyliczenia ścieżek. Policz je grepem (5 s).
5. Piny „utwierdzające dobre zachowanie" z poprzedniej sesji to sonda: dwa
   z trzech pinów N3 wyszły RED. Pin, który nigdy nie był RED, nie dowodzi
   niczego (L13).

### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Reguła:** ograniczenie definiuj przez to, czego druk ZAKAZUJE (np.
`purpose.castingSpell === true && purpose.artifactSpell !== true`), nigdy przez
wyliczanie dozwolonych ścieżek — wtedy płatność domyślna (zdolność, plot, suspend,
proliferate) jest legalna z definicji, a wyjątek jawny w sygnaturze. Cel wydania
jest częścią kontraktu płatności: przy >10 ścieżkach przegląd nie wystarczy —
potrzebny STRAŻNIK ŹRÓDŁA każdej funkcji `cast*`/`*Casts` (zweryfikowany
mutacyjnie), a oferta i walidacja czytają JEDEN odczyt (L48/L41). Sygnał przy
audycie diffa: nowe pole `purpose`/`spendOnly`/`additionalCost` bez wyliczenia
ścieżek (policz grepem). Pin, który nigdy nie był RED, nie dowodzi niczego (L13) —
piny „utwierdzające dobre zachowanie" z poprzedniej sesji to sonda.

**Strażnik:** `test/m202-straznik-celu-wydania-many.test.js` + wspólny odczyt `exileAdditionalCostCandidates`.

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L59)

## L58 (2026-08-23) — przypadek

**Objaw (M201/N1, audyt PR #72):** w `scoreCommand` heuristic-bota została
instrumentacja `if (process.env.BOT_DEBUG_SCORES && cmd.objectId === 'slaad')
console.error(…)`. Testy 3023/3023, CI zielone, PR scalony — a w artefakcie
(`dist/mtg-table.html`, ADR 0011) ta linia wywala `ReferenceError: process is
not defined` przy PIERWSZEJ wycenie ruchu bota: stół właściciela przestaje
działać w pierwszej turze.

**Przyczyna:** testy i Żywy Tester chodzą w Node (jsdom też na Node), gdzie
`process` jest globalne; przeglądarka z `file://` nie ma `process`,
`require` ani `__dirname` (klasa L5: test sprawdza funkcję, nie wiring).
Instrumentacja niosła też warunek po ID karty w rdzeniu (ADR 0002) i debug w
kodzie produkcyjnym (`ENVIRONMENT.md` §3).

## L57 (2026-08-23) — przypadek

**Objaw (M200/A):** właściciel: „bot wszedł do Forge i wzmacnia MÓJ stwór — to
bez sensu, powinien fizzle, gdy nie ma [własnej] kreatury". Wdrożyłem ślepko
(kandydaci pokoju = tylko własne stwory, 3 testy, commit, push). Właściciel po
analizie Oracle wycofał zgłoszenie: zdolność pokoju MUSI się rozstrzygnąć przy
istniejącym legalnym celu, a stwór przeciwnika jest legalnym celem. Fix
wycofany (revert + testy zamieniające).

**Przyczyna:** zgłoszenie z rozgrywki opisuje SYMPTOM z perspektywy gracza, nie
regułę. Zgoda właściciela na zgłoszenie ≠ weryfikacja regułowa (ADR 0022/0002:
silnik jest autorytetem reguł).

## L55 (2026-08-22) — przypadek

**Objaw (trzy trafienia w jednej sesji):**
1. **M187/N1** — token Phyrexian Mite („This token can't block") zaczynał
   legalnie blokować po pierwszym cleanupie: `cantBlock` niosło EFEKT „can't
   block this turn" (Panic Spellbomb, ma wygasać — CR 514.2) i cechę
   WYDRUKOWANĄ tokenu. Cleanup kasował obie. Bug żył od M69.
2. **M188/A** — Evangel of Synthesis pokazywał „menace", ale nie „+1/+0": badge
   liczono z `powerModifier`, a statyka warunkowa (CR 604.3) jest read-time i
   tego pola nie ustawia. Dotyczyło każdej statyki warunkowej, aury,
   equipmentu i anthemu.
3. **M188/B** — log pisał `token_squirrel`, bo `nameOf` czyta mapę z rejestru
   KART, a token po śmierci (CR 111.7) nie ma obiektu.

**Wspólna przyczyna:** warianty L14 (dwie zasady w jednej instrukcji) i L21
(pole spoza kontraktu ginie po cichu) — prezentacja pytała o dane POCHODNE
(modyfikator, mapa rejestru) zamiast o fakt do pokazania.


### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** token Phyrexian Mite („can't block”) blokował po cleanupie — `cantBlock` niosło efekt.

**Reguła:**
1. Pole opisujące stan trwały i wygasający rozdziel (`cantBlockPrinted` vs
   `cantBlock`) i daj JEDEN centralny odczyt (`creatureCantBlock()`) dla
   wszystkich ścieżek: oferta, walidacja, widok, render, fingerprint (L41;
   pominięty fingerprint psuje determinizm replayów).
2. Badge liczony jako różnica po stronie renderu jest martwy, gdy widok wysyła
   wartości EFEKTYWNE (M175/A3). Różnicę liczy warstwa znająca SKŁADNIKI
   (silnik) i wysyła ją jawnym polem.
3. Nie wliczaj do „nadanego" bonusu tego, co ma już własny badge (liczniki,
   pumpy) — gracz zobaczy bonus dwa razy.
4. Nazwy potrzebne PO zniknięciu obiektu (token, LKI) odtwarzaj z danych
   trwałych: mapa GENERYCZNA ze skanu katalogu (ADR 0002) + strażnik „każdy
   token ma nazwę".

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L55)

## L51 (2026-08-20) — przypadek

**Objaw:** klasa L50 po raz szósty (M96, M135, M138/Z1, M146, M156/F1,
M156/Q1+Q2): bot obdarowywał lifelink+indestructible stwora PRZECIWNIKA
(Lotusguard), rzucał prewencję „any target" we wroga (Withstand), przekazywał
liczniki +1/+1 najsłabszemu własnemu stworowi (Servant of the Scale). Efekt w
kontekście celowanym bez wyceny → wszystkie warianty remisują → pierwsza
oferta z listy.

**Przyczyna:** klasyfikacja żyje w rozproszonych miejscach (trzy tabele
heuristic-bota + `triggerTargetEffectFriendly` w game-state + gałęzie
per-effekt); nowy typ efektu nie wymusza żadnej z nich (wzorzec L28).

**Sygnał:** trzecia łatka w tej samej tabeli = inwentaryzacja wszystkich typów
i odwrócenie domyślności, nie czwarty wpis.

## L50 (2026-08-18) — przypadek

**Objaw:** dwie karty Batch 35 weszły z martwą wyceną: bot aktywował Basilisk
Gate ({2},{T}: +X/+X) na stwora PRZECIWNIKA i rzucał Twiddle na górę wroga w
swoim upkeepie (audyt Żywym Testerem M146) — testy engine zielone.

**Przyczyna:** nowe typy (`pump_by_gates`, `untap_permanent` w ścieżce czarów)
nie trafiły do wyceny; efekt spoza wyceny dostaje wartość domyślną, więc
wszystkie warianty remisują i bot bierze pierwszą ofertę z listy. Czwarte
powtórzenie klasy (M96, M135, M138/Z1).

**Dopisek (M255/E, Thunderstaff):** klasa wraca przy efektach, których
odbiorcą jest ZBIÓR. `{2}, {T}: atakujące stwory dostają +1/+0 do końca tury`
nie miało wpisu w `TEMPORARY_PUMP_EFFECTS`, więc zdolność miała gołą bazę
(`score = 2`) i bot palił ją w Głównej 1 (transkrypt `tarkir-wur vs
warhammer-wg`, tura 16). Wspólny mianownik potrzebuje jeszcze
**reprezentanta zbioru**: `recipient` był źródłem (artefaktem), więc
`combatTrickWindow` nie zachodził i bot dostawał karę „poza oknem walki"
ZAWSZE. Reprezentant = własny atakujący z `view.combat` (ADR 0017). Test
anty-over-fix (M255/E2) pilnuje, że bot nadal UŻYWA zdolności w walce.

**Powrót klasy 2026-10-11 (Skilled Animator):** `animate_linked` miało nawet
wpis w tabeli ETB, ale tylko płaskie `+10`, gdy na stole był dowolny artefakt.
Brak artefaktu dawał zero zamiast straty głównego payoffu, więc baza ciała 1/3
za {2}{U} nadal wygrywała z passem; duże 4/4 artifact creature błędnie liczyło
się jako pełny cel. Naprawa mierzy realny przyrost bazy 5/5 i penalizuje rzut
bez godnego celu. Wyjątek nie pyta tylko o „niski life”: symuluje najbliższe
bloki i zwalnia karę wyłącznie, gdy nowe ciało zmienia lethal w przeżycie.

## L1 (2026-08-14) — przypadek

**Objaw (trzykrotny):** bot pompował liczniki Station bez końca (M84), celował
zdolnością w nielegalne obiekty (M82), rzucił Inspire Awe i atakował we własną
prewencję (M91). Za każdym razem zgłoszone jako „bot-idiota".

**Przyczyna:** `PlayerView` nie niosło danych potrzebnych do decyzji.
Kontroler dostaje WIDOK, nie stan (ADR 0003) — pole spoza widoku jest dla niego
fizycznie nieosiągalne.

**Metoda audytu (do powtórzenia):** zestaw trzy zbiory — pola
`createGameState`, zawartość `playerView`, odczyty `view.X` w kontrolerach.
Pole obecne w stanie, nieobecne w widoku i wpływające na wybór komendy = luka
(audyt M92 znalazł pięć, w tym brak `types` permanentu).

## L5 (2026-08-14) — przypadek

Strażnik, który da się przejść bez zmiany kodu, nie jest strażnikiem. Cztery
warianty tej samej pomyłki:

| Wariant | Przypadek | Dlaczego zielony |
|---|---|---|
| **grep po źródle** (L5) | ptaszek wyciszenia: pięć testów regexami na `ignoredOptionKeys` | kod istniał, ale nie był wołany w tej ścieżce UI |
| **komentarz = pokrycie** (L83) | `fingerprint-pending-decisions`: liczył każde `pending*` w pliku | wzmianka w KOMENTARZU zaliczała pokrycie; nowa decyzja znów wyciekłaby z odcisku |
| **słownik zamiast miejsc użycia** (L31) | „każdy event triggera ma wpis w `TRIGGER_EVENT_LABELS`" | ten sam `case` miał trzy `return`, słownika sięgał jeden — strażnik pilnował DANYCH, błąd był w KODZIE |
| **„brak danych = pomijam"** (L26) | `imageUri` zgadza się z plikiem Scryfall | `if (!expected) continue` — 20 kart weszło bez pliku źródłowego, więc zasięg testu malał, a wynik sugerował coś odwrotnego |

**Przy okazji (L26):** ta sama sonda wykryła cztery rozjazdy TEKSTU reguł, w tym
realny błąd (Cellar Door: katalog „mills 1", Oracle „puts the bottom card…").
**`oracleText` to dane do maszynowej weryfikacji** (L23), nie komentarz.

**Proza z rejestru (kondensacja 2026-09-20e):**

5. Testy UI renderują i sprawdzają WYNIK (drzewo elementów, reakcja na
   zdarzenie), nie obecność napisów w pliku.

### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** Strażnik, który da się przejść bez zmiany kodu, nie jest strażnikiem.

**Wpis zbiorczy** (kotwice: L26, L31, L44, L83).

**Reguła:**
1. Strażnik wydobywa fakty z KONSTRUKTÓW (literał, odczyt `state.pole`);
   komentarze usuwa PRZED skanem (`stripComments`). Wzmianka ≠ pokrycie.
2. Klauzula „nie mam danych, więc przepuszczam" wymaga DRUGIEGO testu na
   OBECNOŚĆ danych: gdy wejściowe znikną, a test przejdzie — brak bramki.
3. Mapa „identyfikator → tekst" ma DWÓCH niezmienników: słownik pokrywa
   wartości z danych **oraz** kod nie wstawia surowego id obok słownika
   (test czyta źródło).
4. Pin ma DWIE nogi (L67): (a) kompozycja nie liczy zakomentowanego odczytu;
   (b) ścieżka produkcyjna idzie przez kompozycję — bez (b) obejście zostawia
   pin zielony.
5. Pytanie kontrolne: **czy da się przejść tę kontrolę bez zmiany kodu?**
   (`repo-artefakty-audytu`, `.gitignore` przez `includes`) — też wobec własnych
   strażników, w dniu powstania.

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L5)

## L11 (2026-08-14) — przypadek

**Kontekst:** wyzwanie „znajdź 10 błędów" (M95) na engine z 1600 testami.
Punktowe sondy „sprawdźmy regułę X" dawały głównie potwierdzenia; realne błędy
wyszły z technik systemowych.

**Skuteczność (od najlepszej):**
1. **NIESPÓJNOŚĆ między podobnymi implementacjami** — jeśli dwa analogiczne
   efekty robią to samo inaczej, jeden jest błędem (`bounce_permanent` zwracał
   kartę właścicielowi, `destroy_permanent` nie → CR 400.3 złamane — M95 bug 2).
2. **Skan strukturalny zamiast scenariuszowego** — zestaw KOMPLET pól obiektu
   przed i po operacji (jeden skan dał trzy błędy: tapped, damagedThisTurn,
   attackedThisTurn).
3. **Ręczne obejścia jako sygnał** — `grep -c "tapped: false"` pokazał 12
   miejsc ustawiających to samo pole: brak naprawy u źródła.
4. **Skan katalogu kart** (Oracle vs pola) — dobry na braki, ale w dojrzałym
   katalogu daje głównie fałszywe alarmy (reminder text, inne nazwy pól).
5. **Punktowe sondy CR** — najsłabsze na dojrzałym kodzie, niezastąpione do
   POTWIERDZENIA poprawności obszaru.

## L12 (2026-08-14) — przypadek

**Objaw:** audyt Żywym Testerem (M96) stanął na `[STOP] brak akcji` w oknie z
przyciskiem „Epic Experiment: zakończ (reszta kart do grobu)". Człowiek by go
kliknął — to była luka w polityce gracza (`pickAction`), nie błąd UI.

**Ryzyko:** reakcja „ta talia się nie testuje" albo zmiana seeda cicho zawęża
zakres kolejnych audytów; po czasie nie widać, że całe mechaniki nigdy nie
były sprawdzone na żywym stole.

**Druga strona:** odróżniaj ARTEFAKT NARZĘDZIA od BŁĘDU PRODUKTU (jsdom nie
liczy CSS ani nakładek, więc sklejony wskaźnik tury i brak P/T na kaflach w
transkrypcie NIE są błędami UI). Zanim zgłosisz bug, potwierdź źródło w kodzie.

**Checklisty:** `docs/setup/TESTER_STOLU.md` → „Czego szukać".

## L13 (2026-08-15) — przypadek

„Zielony" nie znaczy „pilnuje". Trzy niezależne przypadki tej samej klasy:

- **Detektor (L13, M102):** dziewięć detektorów Żywego Testera miało komplet
  testów jednostkowych. Mutacja (świadome przywrócenie naprawionego buga)
  pokazała, że `detectNoResponseWindow` daje FAŁSZYWY alarm pod `--quiet`,
  `detectDeadEndWindow` widzi jedno okno na partię zamiast wszystkich, a
  przypadku właściciela („ekran z samym *Poddaj partię*") nie odtwarzał ŻADEN
  profil — brakowało profilu `impatient`, nie dowodu, że błędu nie ma.
- **Test regresyjny (L61, M205):** dwa testy „przypinające" fix deduplikacji
  były zielone także PO cofnięciu fiksu. Dane nie miały kształtu, w którym fix
  działa: test mierzył `flush()`, nie naprawę.
- **Gałąź kodu (L70, M210):** mutacja gałęzi „Land → kolor pusty"
  (`effectiveColors`) nie uczyniła nic czerwonym, bo regułę egzekwowały już dane
  kart. Gałąź była martwa **i błędna** — Genju of the Spires („becomes a 6/1 red
  Spirit creature land", CR 613 warstwa 5) traciłby kolor.
- **Zła struna mutacji (L114, M282):** przy bramce `A && !B` podmiana `!B` na
  `false` ZNOSI warunkowanie zamiast je zacisnąć — komplet zieleni sugerował, że
  asercja pilnuje. Mutacja ma sprowadzać kod do stanu PRZED naprawą (tu: usunąć
  `!B`), a nie do stanu „bramka szeroko otwarta".

**Efekt uboczny (M102):** sama ta weryfikacja wykryła trzy realne błędy
produkcyjne (log „wskazuje **?** z ręki przeciwnika", brak rozstrzygnięcia czaru
bota w modalu, brak skutku `+3/+3`).


### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** 9 detektorów Żywego Testera miało komplet testów jednostkowych (M102).

**Wpis zbiorczy** (kotwice: L61, L70, L114).

**Reguła:**
1. Test liczy się po dowodzie: **czerwienieje po cofnięciu naprawy**.
   Procedura: mutacja 1-liniowa → test MUSI paść → cofnij → zieleń →
   oba pomiary do commitu.
2. Mutuj per GAŁĄŹ. Gałąź niemutowalna = brak testu albo **zbędna
   reguła** — sprawdź istnienie; usunięcie bije utrwalenie testem.
3. Detektor: cykl „bug → zgłoszenie → fix → 0" w OBU trybach logowania.
   Unit dowodzi reakcji na SPREPAROWANE wejście, nie jego wystąpienia.
4. Gdy mutacja nie czerwieni, dane testu nie mają kształtu produkcyjnego —
   odtwórz je z REALNEGO artefaktu.
5. „Przypięte testem" bez pomiaru przed/po = zdanie do sprawdzenia, nie fakt.
6. Oczekiwanie testu też wymaga Oracle/CR (m334/C: nieistniejące ETB;
   m336/E2: SBA w środku czaru). Nie utrwalaj błędnej reguły dla
   zielonego pinu. Sprawdzaj datę CR: archiwum może cytować starą
   regułę (PR #106).

**Dopisek (2026-11-08, audyt PR #181):** mutacja MUT-UNDO usunęła
`noteTurnBoundaryPause()` z końca `session.apply()` i przeszła CAŁY zestaw
10 131 testów bez jednego fała — a to jedyne źródło migawki „początek
tury”, gdy pauzę granicy uzbraja strumień komendy gracza (`turnStartedPause`
blokuje wtedy `advance()`, a `advance()` jest drugim producentem migawek).
Objaw u użytkownika: po zatrzymaniu ręki otwarcia gra stoi w pauzie
„Tura 1”, `canUndoTurn === false` → Undo nieaktywne na starcie meczu,
wbrew zleceniu „schodzimy aż do początku meczu”. Naprawa: strażnik
`test/zgloszenie-undo-granica-tury-z-komendy-gracza.test.js` (pin stanu
W PAUZIE, nie efektu po wznowieniu — wznowienie samo odtworzy migawkę
i zamaskuje lukę); GREEN na czystym kodzie, RED po powtórzonej mutacji.

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L13)

## L14 (2026-08-15) — przypadek

M101/B5 (CR 302.6) i B6 (CR 702.19b) to ten sam błąd w dwóch miejscach silnika:
**dwie niezależne zasady wyrażone jedną instrukcją** — gdy jedna przestawała
obowiązywać, druga znikała razem z nią.
- **B5:** `untapControlled` kasowało chorobę przywołania w tej samej linii, w
  której odkręcało permanent (`{ tapped: false, summoningSickness: false }`).
  Każda blokada odkręcania (licznik stun, untap-lock) robiła `continue` PRZED
  tą linią i zabierała zdjęcie choroby: stwór pod blokadą zostawał chory na
  zawsze, bo CR 302.6 mówi o CIĄGŁOŚCI KONTROLI, a kod pytał o FAKT
  ODKRĘCENIA.
- **B6:** `validateDamageAssignment` pilnowało sumy i kolejności lethal
  (CR 510.1d) — wystarcza przy braku trample. Reguła trample (CR 702.19b:
  nadmiar na gracza dopiero po lethal dla WSZYSTKICH blokerów) była osobnym
  warunkiem, a nadmiar nie jest jawną pozycją przydziału (silnik liczy go jako
  `remaining`), więc nikt go nie sprawdzał.

**Wzorzec:** reguła B obowiązywała „przy okazji” reguły A. Kod nie był zły,
był NIEDOSPECYFIKOWANY — w miejscu, gdzie testy przechodziły, bo szczęśliwa
ścieżka pokrywała obie naraz. (Przeniesione z `docs/LESSONS.md` w passie
kondensacyjnej 2026-11-08; odtworzone w audycie #182, O-2.)

**Nie każdy trop to błąd:** crew/saddle przeszło 9 sprawdzeń (timing, stos,
chore stwory, „other creatures", typ Artifact, cleanup) BEZ znalezisk — warto
to zapisać, żeby następna sesja nie badała drugi raz. Pilnuj tylko, by narzędzie
repro nie kłamało: pozorna utrata typu `Artifact` okazała się luką skryptu
(`gameObjectDataOf` nie zwraca `types`; prawdziwa ścieżka to `createCardDeck`).

## L15 (2026-08-16) — przypadek

Audyt Żywym Testerem dał 10 błędów, ale po U7 narzędzie zamilkło (14 partii,
11 kombinacji talii, 4 profile, zero trafień). Trzy ostatnie znalazły się po
zmianie pytania: zamiast „czy coś wygląda źle?" — **„czy panel oferuje akcję,
która nic nie zmienia albo jest pewną stratą?"**. To pytanie o INTENCJĘ: silnik
był w każdym przypadku zgodny z CR.
- **U8:** czar z kosztem „poświęć stwora" mógł celować w tego samego stwora
  (legalne, CR 601.2c/601.2h; kończy się fizzlem 608.2b) i był PIERWSZĄ
  propozycją UI.
- **U9:** equip na stwora, który już nosi ten sprzęt (kliknięte 5× w partii).
- **U10:** fizzle zdolności logowany identycznie jak sukces — czytelnik panelu
  honorował flagę `fizzled` wyłącznie dla equipa.

**Druga część:** przy takim polowaniu POŁOWA tropów to fałszywe alarmy (4 na 7)
— każdy zweryfikowany zapisz z uzasadnieniem. Szczególnie zdradliwe są
artefakty własnych narzędzi („brak badge'a wyposażenia" = luka
`extractTileText` nie czytającego `.ovl`).

## L16 (2026-08-16) — przypadek

**Objaw:** detektor `noop` (automatyzacja L15) dostał fałszywy alarm na
craftcie Lodestone Needle: „jedyna zmiana to zapłacony koszt", choć kliknięcie
otwierało WYBÓR artefaktu do wygnania.

**Przyczyna:** `stateFingerprint` pomijał 36 pól wstrzymujących grę (w tym
`pendingCraftExile`), więc dwa stany różniące się oczekującą decyzją miały TEN
SAM fingerprint. Osłabiało to też weryfikację replayów (M101/B2).

## L17 (2026-08-16) — przypadek

**Objaw:** sonda „oferta bez skutku" działała w Node, a w artefakcie umierała
(„runProbeCommandEffect is not defined", potem „structuredClone is not
defined"). `npm test` tego nie widzi: build jest sprawdzany pod kątem
determinizmu, nie wykonania nowych ścieżek.

**Przyczyna:** (1) `tools/build.mjs` skleja moduły w JEDEN scope
(`assertNoNameCollisions`) — `import { x as y }` nie tworzy wiązania, a build i
testy kolizji milczą (w repo NIE ma ani jednego aliasu: to konwencja).
(2) Artefakt wykonuje się w realmie jsdom bez `structuredClone`.

## L20 (2026-08-16) — przypadek

**Objaw:** weryfikacja mutacyjna bramki ofert (M104) nie zadziałała: po
cofnięciu bramki panel oferował „Aktywuj: Rustvine Cultivator — odkręć → cel:
Forest", a oś `noop` raportowała zero. Detektor był sprawny — polityka gracza
klikała w tych oknach co innego, a sonda mierzyła WYŁĄCZNIE kliknięcie.

**Przyczyna:** pomiar przypięty do akcji gracza (jedna sonda na kliknięcie), a
przestrzeń ofert jest o rząd wielkości większa niż liczba kliknięć.

## L21 (2026-08-16) — przypadek

**Klasa:** dane karty jadą do gry przez kilka miejsc, z których KAŻDE wymienia
pola z nazwy (destrukturyzacja configu albo ręcznie budowany obiekt). Pole
nieznane danej liście ginie **bez błędu, ostrzeżenia i czerwonego testu** —
mechanika po prostu nie działa, a kafel dalej ją reklamuje.

| Warstwa | Miejsce | Ofiara |
|---|---|---|
| **fabryka obiektu** (L21) | `addObject` / `createGameObject` | `tapped` w teście Rustvine: ląd powstawał odkręcony, asercja sprawdzała stan początkowy i była zielona od zawsze |
| **generator danych karty** (L93) | `gameObjectDataOf` | — |
| **transport talii** (L93) | `installDeck` (`deck.js`) | `toxic`, `echo`, `madness`, `surge`, `warp`: Crawling Chorus bił trzy razy bez znaku trucizny |
| **fabryka tokenów** (L94) | `createBattlefieldToken` (`tokens.js`) | `manaCost`: KAŻDY token-kopia wchodził z MV 0 (CR 707.2 — koszt jest wartością kopiowalną) |
| **widok gracza** (L101) | wpis strefy w `playerView` | `warp`, `surge`, `kicker`, `treasureAltCost`: „Rzuć za warp: … (koszt ?)" |

**Dlaczego testy milczą:** piny mechanik budują obiekt WŁASNYM helperem
(`putCard` + `...gameObjectDataOf(def)`), więc omijają transport i fabrykę.
Wszystkie świecą zielono, a mechanika jest martwa w każdej partii z talią.

**Domknięte w M137 (warstwa fabryki):** `addObject` porównuje klucze
z `ADD_OBJECT_FIELDS` i dla pola spoza kontraktu wypisuje ostrzeżenie
z podpowiedzią raz na pole; `MTG_STRICT_ADD_OBJECT=1` zamienia je w wyjątek.
Twardy rzut wywalił 141 testów (pola wchodzą przez `...spread` w 46 plikach),
stąd tryb ostrzegawczy — wzorzec L38.


**Powrót klasy 2026-10-11 (Withstand/B4):** test odpowiedzi na Shock wkładał
wpis na stos przez `addObject(..., { targets })`. `targets` nie należy do
kontraktu fabryki, więc cel ginął; pin był zielony tylko dlatego, że bot i tak
rzucał Withstand dla ridera draw. Po naprawie fixture'a na produkcyjne
`playerView` + `execute` + przekazanie priorytetu test zaczerwienił właściwą
regułę. Wniosek jest szerszy niż dane karty: obiekt runtime ze znaczeniem
regułowym powstaje tą samą komendą co w grze, nie przez podobny kształt JSON.

**Strażnicy:** `test/m258-zywy-tester-deskryptory.test.js` (D1–D3, realna
ścieżka talii) · `test/m265-hand-view-alt-cost-descriptors.test.js` (6, pierwszy
enumeruje katalog). Mutacje: usunięcie pola z `installDeck` → D1–D3; usunięcie
`warp`/`surge`/`kicker`/`treasureAltCost` z wpisu ręki → test 1 + etykiety.

**Proza z rejestru (kondensacja 2026-09-20e):**

Test anty-over-fix obowiązkowy (np. kopia PRZODU zachowuje koszt) — bez
niego fix „tył → 0" przechodzi zielono także z fabryką ignorującą pole.

**Przypadek:** dane karty jadą do gry przez kilka miejsc, z których KAŻDE
wymienia pola z nazwy (destrukturyzacja configu albo ręcznie budowany obiekt).
**Wpis zbiorczy** (klasa w czterech warstwach; kotwice: L93, L94, L101).

## L22 (2026-08-16) — przypadek

**Objaw:** po zaznaczeniu ptaszka „nie przerywaj auto-passu" kolejne tapnięcie
gracza kończyło się „Ruch odrzucony: illegal_cast: Zagranie poza main phase" /
„not_priority" (3 przypadki w macierzy M104; przy `--tick-rate 0` żadnego).
Ruchy bota z tego momentu nie trafiały do modala „Rozgrywka".

**Przyczyna:** `toggleIgnoredOption` renderował panel, a DOPIERO POTEM wołał
`session.recheckAutoPass()`, które przewija grę (auto-pass, tura bota). Po
przewinięciu nie było renderu, więc na ekranie został panel z MINIONEGO okna —
z komendami sprzed przewinięcia.

## L25 (2026-08-17) — przypadek

**Objaw:** po dołożeniu jednej karty do `decks/green.txt` posypało się pięć
testów niezwiązanych z nowymi kartami („log nie opisuje tworzenia tokenu",
„nie znaleziono żadnej okazji zagrania", „żaden seed nie dał własnego
surveil"). Jeden był inny: token POWSTAŁ i log go opisał — „Ty tworzysz
token", a asercja szukała „tworzy token". Wcześniej ten sam seed dawał token
BOTA.

**Przyczyna:** warstwa opisu odmienia czasownik zależnie od gracza („tworzysz"
/ „tworzy"), a test trafił w jedną z form; zmiana talii przetasowała rozgrywkę.

## L27 (2026-08-17) — przypadek

Dwukrotnie ten sam wynik: 12 partii (L27) i 22 partie (L40) z pustą sekcją
`== DETEKTORY ==`, a ręczna lektura TYCH SAMYCH transkryptów dała odpowiednio
pięć i dziesięć realnych błędów — w tym bota płacącego maną za wzmacnianie
CUDZYCH stworów 24 razy w jednej partii.

**Cztery powody, dla których detektor milczy:**

| Powód | Przypadek |
|---|---|
| **Nie ma takiej reguły** (L27) | detektory pilnowały tego, co znalazły poprzednie audyty; nikt nie patrzył na gramatykę tekstu ani odróżnialność opcji modala |
| **Reguła zna jedną przekątną** (L40) | `detectBotSelfTargeting` pilnował efektu SZKODLIWEGO w SIEBIE; efekt KORZYSTNY w PRZECIWNIKA nie miał strażnika |
| **Detektor jest martwy w używanym trybie** (L73) | ustalał właściciela celu z snapshotów „MOJE POLA:”, a audyt biega z `--quiet`, gdzie snapshotów prawie nie ma — warunek nigdy nie był spełniony |
| **Pomiar myli dwa zjawiska** (L75) | zdolność tapuje ŹRÓDŁO (koszt) i CEL (skutek); jeden licznik na oba dawał „jedyna zmiana to zapłacony koszt" → fałszywy no-op |

**Pułapka techniczna:** `\b` w regexie NIE działa po polskich diakrytykach
(„kartę" → granica przed „kart" daje fałszywe alarmy). Używaj `(?![\p{L}])`
z flagą `u`.

**Proza z rejestru (kondensacja 2026-09-20e):**

5. Gdy detektor oskarża kod, który po sprawdzeniu jest POPRAWNY, błąd leży
   w POMIARZE — napraw pomiar, nie dopisuj wyjątku na nazwę karty. Jeden licznik
   na dwa zjawiska zawsze skłamie, gdy wystąpią razem. Po uciszeniu alarmu
   udowodnij, że detektor nadal krzyczy na prawdziwym przypadku (L67).

6. Skan transkryptu czytaj PER ETYKIETA: `LOG:` stołu to gra,
   `RĘKA:`/`POLA:` to tekst karty (fałszywe pozytywy skanów), a fraza
   z `textContent` bywa artefaktem ekstrakcji (ikony many) — zanim zgłosisz
   defekt, sprawdź źródło w renderze.


### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** 12 i 22 partie z pustą sekcją `== DETEKTORY ==`, a ręczna lektura transkryptów pokazała błędy.

**Wpis zbiorczy** (kotwice: L40, L73, L75).

**Reguła:**
1. Raport detektorów to DOLNA GRANICA. Czytaj „zero zgłoszeń" jako **„moje
   reguły nie obejmują tego, co się wydarzyło"**.
2. Każda sesja audytowa czyta transkrypt RĘCZNIE wzdłuż osi z
   `docs/setup/TESTER_STOLU.md`, a **każda klasa znaleziona ręcznie kończy się
   nowym detektorem**. Właściwa miara postępu: ile klas przestało być
   niewidzialnych (z 10 znalezisk L40 trzy dały się skodyfikować — i w kontrolnym
   biegu wykryły JEDENASTE, przeoczone ręcznie).
3. **Weryfikacja DWUSTRONNA obowiązkowa:** na materiale sprzed naprawy detektor
   MUSI zgłosić, po naprawie MUSI zamilknąć. Zero z martwego detektora wygląda
   identycznie jak zero z poprawnej gry.
4. Detektor opiera się na danych STRUKTURALNYCH ze sterownika, nigdy na tym, ile
   narzędzie akurat wypisało w danym trybie logowania.

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L27)

## L28 (2026-08-17) — przypadek

Bot tapował własne stwory (Chill of the Grave, Entrancing Lyre) i zakładał
aurę-kotwicę na własnego stwora, choć kary za niszczenie/wygnanie/obrażenia we
własne rzeczy istniały od M91–M96. Powód to WZORZEC PRACY, nie „zapomniany
przypadek": każda kara powstawała jako reakcja na zgłoszenie i obejmowała
jeden typ efektu; nowy typ startował bez ochrony.

**Towarzysząca zasada:** testy ANTY-OVER-FIX obowiązkowe — kara na „własny cel"
trywialnie degeneruje się w paraliż, więc każdy naprawiony przypadek ma
bliźniaczy test, że karta nadal działa na permanent przeciwnika.

## L29 (2026-08-17) — przypadek

Trzy z dziesięciu błędów M122 miały ten sam kształt: gracz widział surowy
identyfikator (`trigger (enchanted_permanent_tapped)`, `efekt
(attach_equipment_to_source)`, `trigger (delayed)`), bo mapa etykiet kończyła
się `LABELS[key] ?? key`. Taki fallback nie wywala się i nie loguje ostrzeżenia
— wypuszcza wewnętrzną nazwę do UI.

**Pułapka:** skanuj też źródła spoza bazy danych. Pierwsza wersja strażnika
czytała wyłącznie `card-data.js` i przepuściła `delayed`, bo ten event rodzi się
w `src/engine/triggers.js`. Niezmiennik jest wart tyle, ile kompletność zbioru,
po którym iteruje.

## L30 (2026-08-17) — przypadek

Modal „Rozgrywka" pokazywał ilustrację karty dobranej przez bota, choć tekst
wpisu był poprawnie bezimienny („Nieprzyjaciel dobiera kartę"). Powód: wpis ma
DWIE niezależne ścieżki renderu — tekst z `describeGameEvent` i miniaturkę z
`entry.cardId`; zabezpieczono pierwszą, o drugiej zapomniano, bo powstała
później (M89, dla Curate).

**O testowaniu:** asercja „czy ta karta jest gdzieś w ręce bota" jest za słaba i
daje fałszywe alarmy (bot zagrał Zoraline jawnie, druga kopia leżała w ręce) —
sprawdzaj strefę docelową KONKRETNEGO zdarzenia (naprawa zostawia jawny ślad
`hiddenDestination`).

## L32 (2026-08-17) — przypadek

Karta z flash pojawiała się w panelu dwa razy (`playerView` enumeruje ją w
blokach flash i main-phase). Istniała już bramka na ten przypadek — tylko dla
AUR. Trzecia bramka rozwiązałaby zgłoszenie i zostawiła lukę dla czwartego
bloku.

**Anty-over-fix:** dedup idzie po PEŁNEJ tożsamości komendy, nie po
`type`+`objectId` — aura z trzema celami to trzy RÓŻNE decyzje.

## L33 (2026-08-17) — przypadek

Transkrypt Żywego Testera zwijał identyczne kafle (klucz: 40 znaków tekstu):
dwa realne permanenty widniały jako jeden. Gdy panel akcji pokazał dwie grupy
„Cel zdolności: Guidestone Compass", a stół — jeden, diagnoza poszła w stronę
nieistniejącego błędu UI. Prawda była odwrotna: UI miało rację, kłamał snapshot
(drugi Compass to token-kopia z Cogwork Assemblera).

## L36 (2026-08-17) — przypadek

Dosypanie lądów do czterech talii (M132) zbiło benchmark z 61,5% na 56,3% vs
aggro i zapaliło próg regresji, choć **bota nie ruszono**. Odruch „cofnij talie
albo obniż próg" byłby błędem: na szerszej próbce bot wyszedł SILNIEJSZY.
```
 4 seedy (1 248 meczów) → 56,3 %   ← próbka progu
 8 seedów (2 496)       → 62,1 %
16 seedów (4 992)       → 63,6 %   (stan sprzed zmian: 61,5 % na 4 seedach)
```
Rozrzut ~7 p.p. przy 4 seedach = próg mierzył losowanie. Groźne w obie strony:
fałszywy alarm przy niewinnej zmianie i realna regresja schowana w szumie.

**Koszt:** testy z zamrożonym seedem wymagają przelosowania po zmianie talii —
to normalne. Ale test opisujący PRZYPADEK („w ręce jest 7 różnych kart") pęka
przy każdej zmianie; przepisany na REGUŁĘ („oferta = liczba różnych kart")
przestaje być kruchy.

## L38 (2026-08-18) — przypadek

**Objaw:** walidacja kontraktu `addObject` (L21) włączona twardo dała 141
czerwonych testów — „zrób to porządnie" oznaczało „nie rób tego nigdy"
(leżało w backlogu dwa dni).

**Przyczyna:** narzędzie miało jeden tryb — rzucaj. Koszt wdrożenia = koszt
spłaty CAŁEGO długu z góry.

**Efekt uboczny:** samo włączenie ostrzeżeń wyprodukowało listę miejsc, gdzie
test mierzył coś innego, niż deklarował (dwa fałszywie zielone). Strażnik
najpierw robi audyt.

## L41 (2026-08-18) — przypadek

**Objaw:** kafel Goblin Pickera obiecywał „{1}, {T}: dobierz 1 kartę", a
aktywacja odrzucała kartę z ręki i wymagała czerwonej many (Oracle: `{R}, {T},
Discard a card: Draw a card`).

**Przyczyna:** koszt liczyły TRZY miejsca — `abilityCostHtml` (przycisk),
`costTextOf` (kafel) i inline w `describeAbility` — każde z innym podzbiorem pól
(jedno `discardCards`, żadne `discardCard`, tylko jedno pipy kolorów). Audyt 304
kart: osiem pól kosztu bez pokrycia.

**Rodzina, nie przypadek:** ta sama diagnoza objęła etykiety celów („stwór o
sile ≥" bez liczby), deskryptory aur (`losesKeywords` — kafel bez treści) i typy
permanentu (kafel czytał rejestr zamiast stanu: Spacecraft po progu Station
dalej wyglądał na artefakt). Naprawiając jedno pole, skanuj CAŁĄ rodzinę.

## L42 (2026-08-18) — przypadek

**Objaw (uwaga właściciela):** „najefektywniejsze jest tapowanie kreatur
przeciwnika po jego fazie untap — wtedy kreatura jest nieczynna i w ataku, i w
obronie". Bot tego nie widział: wycena `8 + 2*power` zależała wyłącznie od tego,
KOGO tapujemy, więc tapował w oknach najsłabszych (własny koniec tury — efekt
kasował się przy untapie przeciwnika).

**Przyczyna:** przy efektach trwających „do czegoś" wartość ma ILOŚĆ CZASU
obowiązywania, nie sam skutek.

**Haczyki z wdrożenia:** (1) tapnięcie ZADEKLAROWANEGO atakującego nie cofa
ataku (CR 506.4) — okno „w trakcie walki" wygląda dobrze, a jest prawie
bezwartościowe; (2) kara „nie rób tego w złym oknie" nie może dotyczyć akcji
niewykonalnych w dobrym (sorcery tylko we własnej głównej fazie — kara
zamieniłaby kartę w niegrywalną). „Poczekaj na lepszy moment" rozstrzygaj
deskryptorem (`timing`, typ karty), nie nazwą (ADR 0002).

## L43 (2026-08-18) — przypadek

**Objaw:** reguła CR 704.5e („token poza polem bitwy przestaje istnieć")
napisana po deskryptorze „token = obiekt z polem `name`" skasowała zwykłe KARTY
(testy legalnie nadawały `name`, np. `name: 'Forest'` dla landa w bibliotece).

**Przyczyna:** „token ma `name`, karta nie ma" to prawda STATYSTYCZNA, nie
definicja. Dotychczasowe użycia (`delirium`, wybór z grobu) tylko POMIJAŁY
obiekt (koszt pomyłki: jedna niepoliczona karta); nowa reguła USUWAŁA obiekt.

**Skutek uboczny:** usunięcie obiektu z `state.objects` zabiera triggerom do
niego dostęp (trigger „permanents you control leave the battlefield" przestał
widzieć tokeny). Zdarzenie musi nieść LKI (CR 603.10), a trigger czyta je ze
zdarzenia. Reguła kasująca obiekty przechodzi przez listę „kto o nie pyta".

## L44 (2026-08-18) — przypadek

W silniku stało `// CR 701.38: goaded creatures can't block` w trzech miejscach,
z testem utrwalającym. CR 701.38b mówi wyłącznie o WYMOGACH ATAKU — o blokowaniu
ani słowa; silnik odbierał obrońcy legalne bloki. Błędna interpretacja zyskuje
pozory prawdy przez powtórzenie: komentarz cytuje numer, test „potwierdza",
kolejne sesje omijają temat jako sprawdzony.

## L45 (2026-08-18) — przypadek

**Objaw:** widok ukrywał `cardId` i linię typów zakrytego permanentu (CR 708.2),
a każdy z pięciu morphów dawał się rozpoznać po `subtypes` („Bird", „Human
Wizard") i po deskryptorze `morph` (koszt obrócenia + KOLORY karty).

**Przyczyna:** ukrywanie dodano punktowo przy polu, które akurat zdradzało za
dużo; każde następne pole (podtypy „bo bot potrzebuje", morph „bo etykieta")
omijało bramkę, bo bramka pilnowała pól zamiast KLASY informacji.

## L46 (2026-08-18) — przypadek

**Objaw:** Spacecraft Wedgelight Rammer (próg 9+ charge → stwór) ożywiony
animacją Skilled Animator do 5/5, po 9 charge i końcu tury wracał do artefaktu
mimo spełnionego progu: `clearStatModifiers` odtwarzał
`originalBeforeAnimation` (rodzaj artefakt), nie sprawdzając, czy trwały warunek
station nadal czyni go stworem.

**Przyczyna:** dwa współistniejące stany o różnej trwałości — animacja
(chwilowa, zapis cofnięcia) i station (trwały, liczniki charge). Cleanup znał
tylko pierwszy.

**Sygnał:** każdy `clearStatModifiers` / `removeCounter` / `addCounter`
dotykający `kind`/`types` idzie przez `syncStationKind`. Synchronizacja żyjąca
tylko w `addCounter` oznacza dziurę w każdej ścieżce czyszczącej
`originalBeforeAnimation`.

## L47 (2026-08-18) — przypadek

**Objaw:** token-kopia Wedgelight Rammer (Cogwork Assembler, CR 707.2) rodziła
się jako artefakt bez progu 9+ i nigdy nie stawała się stworem; ten sam wzorzec
w `Jwari Shapeshifter` (enter as copy) — kopia traciła `station`/`saga`.

**Przyczyna:** kopiowanie to ręczne przepisanie pól (`kind`, `power`,
`types`…), a lista pól rosła z mechanikami (station, saga — M33) szybciej niż
kopiowanie. Brak pola nie wywala testu: token po prostu zachowuje się jak
zwykły artefakt.

**Wykrycie:** fuzzer strukturalny nie złapie (token jest legalnym artefaktem).
Potrzebny test semantyczny: „token-kopia ma ten sam `station`/`saga` co
oryginał" (po deskryptorach, ADR 0002).

## L108 (2026-08-31) — przypadek (M270, błąd #9, CR 508.1c)

**Objaw:** goadowany stwór z „can't attack alone", jedyny zdolny do ataku,
unieruchamiał krok deklaracji atakujących — KAŻDA możliwa komenda była
odrzucana, partia stawała. Dotąd polowanie na błędy zakładało, że silnik robi
coś źle; tu silnik nie pozwalał zrobić NICZEGO. Test na deadlock („gracz ZAWSZE
ma co najmniej jedną legalną opcję") wyłapał drugą połowę błędu, której naprawa
pierwszej nie ruszyła: `legalAttackerOptions` zwracało pustą listę, więc silnik
nie proponował nawet legalnej deklaracji pustej.

## L125 (2026-09-03) — przypadek (M288/A, M292)

M288/A zbudował jeden komponent wiersza (`src/table/picker.js`), a
`test/m129-combat-wizard-dotyk.test.js` kazał każdej rodzinie kreatora mieć
WŁASNĄ regułę `min-height: 44px` w `index.html`. Efekt: bloki bajt w bajt
identyczne (po 261 znaków, różnił je tylko selektor), utrzymywane ręcznie
w dwóch miejscach — i strażnik zielony także wtedy, gdy wspólna rodzina straciła
próg dotyku, bo kopia w rodzinie kreatora nadal go miała. M292 odwrócił
zależność: test liczy deklaracje rozwiązane po realnej liście klas z renderera,
a drugi test pilnuje, żeby rodzina kreatora nie dublowała wyglądu wiersza.
Dopiero wtedy kasacja duplikatu była bezpieczna.

## L54 (2026-08-22) — przypadek (M179, klasa L50/L51)

**Objaw:** „kara −20 za trik we własnej main" (M146) nie działała od początku —
bazowa wartość rzutu czaru (~50–65) zjadała ją w całości i bot dalej rzucał
triki w Głównej 1. Kara ISTNIAŁA, tylko liczona w oderwaniu od sumy.

**Proza z rejestru (kondensacja 2026-10-04f):**
**Reguła:**
1. Kara/premia okna czasowego musi być zwymiarowana względem BAZY gałęzi
   (czary ~50–65), inaczej jest dekoracją. Test zachowania („bot NIE rzuca X
   w oknie Y") obowiązkowy — tylko on mierzy sumę.
2. Timing to CZĘŚĆ okna: sorcery nie poczeka na combat (jedyne sensowne okno
   to Główna 1 przed atakiem — M179/C); kara za instant w main wymusza
   czekanie na deklaracje (M179/A1).
3. Klasy zachowań to WHITELISTY z eksportem + strażnikiem katalogowym
   (wzorzec L51): `IDEMPOTENT_EOT_EFFECTS`/`STACKING_ACTIVATED_EFFECTS`
   (M179/B), `FRIENDLY_TARGET_EFFECTS` + `HOSTILE_*` (M179/E),
   `KEYWORD_LABELS`/`KEYWORD_EVENT_LABELS` (M179/A2). Nowy typ bez przydziału
   = czerwony strażnik.
4. Klamry celowania są SYMETRYCZNE i centralne: wrogi efekt we własny cel
   (`selfHarmPenalty`) oraz przyjazny we wroga (`friendlyMisaimPenalty`) — w
   call-site'ach gałęzi, nie w każdej gałązce osobno.
5. Przy zagraniu JAŁOWYM (efekt z definicji nie zadziała) kara musi POMINĄĆ
   premię (`continue`) — inaczej premia ją zjada; po zmianie wag dowiedź
   testem, że decyzja naprawdę się zmieniła (wariant klasy z archiwum: L3).
## L149 (2026-09-17) — przypadek (M374, znalezisko benchmarku quick-25 seed 2039)

**Objaw:** mecz `random(wiedzmin-bg) vs heuristic(tarkir-wur)`, seed 2039 —
`illegal_spell: Niewystarczająca mana` na komendzie, którą silnik sam
zaproponował: `cast_spell` Vandaliize {4}{R} (tryb „Zniszcz ląd"), gdy p2 miał
Górę z Nature's Embrace p1 („{T}: Add two mana of any one color"), 2 Równiny,
Wyspę i Jeskai Devotee ({1},{T}: Add {U}{R}{W}).

**Przyczyna:** oferta liczyła grant jako 2 jednostki (producibleMana), ale plan
kolorów (`planGrantManaColors`) uznawał grant za zużyty finansowaniem źródła
kosztowego i zwracał PUSTY plan — więc faza PIPÓW tapowała Górę z
`grantColor: null`, czyli za 1. Płatność produkowała 4 < 5 i rzucała
„Niewystarczająca mana" PO tapnięciu (odrzucona komenda zostawiała tapniętą
Górę i {R} w puli). Sonda `playerView` w chwili błędu pokazała 7 wariantów
oferty i odrzucenie pierwszego z nich.

**Naprawa:** (1) bez wiersza planu kolor grantu bierze `firstUncoveredPipColor`
(ten sam wybór co auto-tap sumy) — ląd z grantem zawsze produkuje cały grant;
(2) bramka sumy przeniesiona PRZED pierwszą mutację płatności (CR 601.2h).

## L48 (2026-08-18) — przypadek

**Cztery warianty rozjazdu:**

1. **Różny FILTR** (pierwotny L48). Bot wybierał biały czar na cel
   z `protection from white`: `legalSpellCasts` filtrował tylko
   `isProtectedFromSource`, a `validateTargets` sprawdzał też
   `effectiveProtectionFromColors`. Dla czarów bez `sourceObject` ochrona
   kolorowa była w ofercie niewidoczna.
2. **Niepełny REJESTR** (L48, aggro-bot). Lista `simple` z komendami `resolve_*`
   rosła wraz z mechanikami (`resolve_color_choice`, `resolve_index_choice`) —
   bot nie znał nowej i „nie znalazł ruchu".
3. **Niepełny SKAN RODZINY** (M254/A). `permanent_destroyed` (zniszczenie
   EFEKTEM: Murder, Spin Out) nie było w skanie triggerów „leaves the
   battlefield", który znał `creature_destroyed`, `permanent_sacrificed`,
   `object_moved` i `object_exiled`. Wormfang Newt zniszczony CZAREM zostawiał
   ląd w wygnaniu na zawsze, a zniszczony OBRAŻENIAMI oddawał go poprawnie.
4. **Różny PORZĄDEK bramek** (M254/E oraz L90 — dwa niezależne przypadki).
   Nie dwie kopie reguły, lecz **dwa porządki tej samej reguły**:
   `execute` sprawdzał rebound PRZED undercity, a `legalCommands` PO — silnik
   oferował `resolve_undercity_route` i sam go odrzucał. Identycznie
   `exploit` vs cel triggera (pełna macierz stanęła na 58,5%, seed 1003).

5. **Nowa decyzja blokująca przypięta tylko na ścieżce „szczęśliwej”**
   (audyt PR #130, 2026-09-20 — `resolve_aura_host`, CR 303.4f: gospodarza aury
   wracającej z grobu wybiera gracz, nie `battlefield.find(...)`). Trzy piny
   dowodziły, że wybór DZIAŁA (gracz wybiera Annie zamiast pierwszego w
   kolejności strefy; jedyny gospodarz domyka się sam; kandydat spoza listy
   odrzucony) — a mutacje BRAMEK przeżyły: Q3 (`cmd.playerId !==
   pending.playerId` → `aura_host_not_your_decision`), Q4 (gałąź
   `pendingAuraHost` w `firstPendingDecision`) i Q5 (wycena gospodarza przez
   `auraIsHostile` w bocie). Nie przypięte było: cudzy decydent, brak passa
   u właściciela decyzji (M337 — akcje opcjonalne nielegalne, gdy JAKAKOLWIEK
   decyzja czeka) i znak aury w wycenie. Lista siedmiu bramek (pkt 8 rejestru)
   wzięła się z tego pomiaru: oferta po wariancie, cudzy decydent, właściciel
   bez passa, pole w odcisku, etykieta + grupowanie, wycena bota, re-walidacja
   przy wykonaniu (CR 608.2b/LKI). Trzy z nich zapaliły się SAME, bez szukania:
   `test/b2-odcisk-straznik-pokrycia.test.js` B2/2 („odcisk nie pokazuje kluczy
   stanu: pendingAuraHost"), `m163` A3 i `m201` (nowa komenda `resolve_*` bez
   etykiety i bez klucza grupowania) — sieć strażników klasowych jest warta
   więcej niż najdłuższa lista kontrolna.

**Sygnał:** po nowym deskryptorze ochrony albo `resolve_*` uruchom
`node tools/benchmark.mjs --seeds 2` — `illegal_spell` lub „nie znalazł ruchu"
oznacza niekompletną ofertę.

**Strażnicy:** `test/m254-kolejnosc-pendingow.test.js` ·
`test/m255-petla-jakosci.test.js` (G1: replay adresu z macierzy, seed 1003;
G2: Exploit blokuje wyłącznie jako PIERWSZA decyzja). Mutacje: „bramka blokuje
każdego" → G1 czerwone; „blokuje właściciela bez względu na porządek" → G1 czerwone.

**Rozszerzenie (2026-09-02, audyt PR #92 / `docs/audits/AUDYT_PR92_2026-09-02.md`) —
piąty wariant: rozjazd w DRUGĄ stronę.** Naprawa zgłoszenia „oferta jest no-opem"
skręciła filtr oferty, ale **nie ruszyła walidacji** (M280/F). Efekt: gracz i bot
nic już nie widzą, natomiast `resolve_discover_choice { castFree: true }` wysłany
wprost — przez test, replay albo sterownika budującego komendy samodzielnie —
nadal był przyjmowany i kładł czar na stosie bez celów (fizzle, CR 608.2b).
Wniosek, którego brakowało w punktach 1–3: **zawężenie samej oferty nie jest
naprawą**. Ofertę czytają UI i boty, `execute()` czytają WSZYSCY; więc filtr musi
mieć jedno ciało wołane z obu stron (u nas: `outsideHandCastScope`), a zmiana
którejkolwiek strony wymaga drugiej w tym samym commicie. Test dowodowy: assertion
na ODRZUCENIE komendy spoza oferty, nie tylko na brak oferty (samo „oferta pusta"
byłoby zielone również przy lukawej walidacji).

**Powtórka B7 (quick 25 talii, 2026-09-17b):** dwie gałęzie oferty z WŁASNĄ
enumeracją pola bitwy — „{X}, {T}: cel o sile ≤ X" (Entrancing Lyre) i „any
target" zdolności nadanej przez sprzęt (Blazing Torch) — proponowały cudzego
stwora z hexproof, którego walidacja odrzucała. Nowa gałąź oferty CELÓW idzie
przez `legalTargetCandidates`, nawet gdy typ celu „wynika z gałęzi".

**Proza z rejestru (kondensacja 2026-09-20e):**

**Wpis zbiorczy** (4 powtórki; L90 to kotwica): rozjazd oferty i walidacji
to crash w benchmarku („Bot wybrał nielegalną komendę").

**Proza z rejestru (kondensacja 2026-10-04o):**
Audyt PR #130/D (`resolve_aura_host`): mutacje Q3–Q5 przeżyły pin
ścieżki „szczęśliwej”.

**Proza z rejestru (kondensacja 2026-10-04f):**
**Przypadek:** Bot wybierał biały czar na cel z `protection from white`: `legalSpellCasts` filtrował tylko `isProtectedFromSource`, a `validateTargets…

**Reguła:**
1. Nowa ochrona / `pending*` trafia w TRZY miejsca: `legalTargetCandidates`
   (oferta), `validateTargets` i OBA boty (`heuristic`: `anyResolve`;
   `aggro`: `simple`).
2. Nowe zdarzenie z rodziny trafia do KAŻDEGO skanu tej rodziny (`dies`,
   `leaves_battlefield`, „permanents you control leave").
3. „Kto decyduje" to JEDNA funkcja (`firstPendingDecision → { playerId, kind }`):
   pierwszy właściciel = pierwsza bramka `execute` = pierwsza gałąź ofert.
4. Bramka „coś czeka" warunkuje na WŁAŚCICIELA i RODZAJ, nie na niepustość
   kolejki (blokowałaby wcześniejszą decyzję).
5. Predykat blokady jest jeden i wołają go OBIE strony (`exploitDecisionPendingFor`,
   `closingCombatPassBlocked`).
6. Przy N-tej powtórce szukaj WSPÓLNEGO MIANOWNIKA (L28).
7. Martwy wartownik (mutacja nie czerwieni) do usunięcia, nie „dokumentacja
   zamiaru" (L5).
8. Nowy `pending*` ma SIEDEM bramek do zmutowania, nie jedną ścieżkę: oferta po wariancie, cudzy decydent odrzucony, właściciel bez passa (M337), pole w odcisku (B2), etykieta + grupowanie (m163/m201), wycena bota, re-walidacja przy wykonaniu (CR 608.2b); pin ścieżki „szczęśliwej” zostawia pięć żywych. Strażnik: `test/audyt-pr130-gospodarz-aury.test.js`.
## L49 (2026-08-18) — przypadek

**Objaw:** nowa sesja zapytała właściciela „co robimy?" zamiast wykonać ADR
0020 (PR → audyt poprzedniego PR → praca), choć ADR 0020, AGENTS i lekcje już
istniały.

**Przyczyna (projekt dokumentacji, nie brak reguły):** jedyny plik wczytywany
zawsze (`AGENTS.md`) chował listę lektur niżej i ustawiał ADR-y jako punkt 8
(„właściwe ADR-y obszaru") — dało się „przeczytać AGENTS" bez otwarcia 0020;
`PROJECT_STATE.md` i handoff były wyżej niż rejestr decyzji; grzecznościowe
„pytaj, jeśli nie wiesz" w prompcie wypełniało lukę lektury.

## L52 (2026-08-20) — przypadek

**Objaw:** audyt PR #66 zostawił dwie obserwacje „bez zmian kodu":
`resolve_madness_cast` wołał bezwarunkowo `castPermanent` (pierwsza karta
instant z madness dostałaby reject) i bramka kolorów sprawdzała pipy KARTY
zamiast kolorów kosztu madness (dziś tożsame dla Revolutionista). Obie były
wyłącznie w raporcie audytu.

**Przyczyna (decyzja właściciela 2026-08-20):** audyt czytał ADR 0001 („nie
budujemy spekulatywnie") jako „nie implementujemy, dopóki karta nie przyjdzie".
Właściciel rozstrzygnął odwrotnie dla KODU MECHANIKI: ścieżka może być dziś
martwa, ale musi być przygotowana i zasygnalizowana. ADR 0001 nadal obowiązuje
dla KATALOGU (kart nie dodajemy spekulatywnie).

**Sygnał:** „pierwsza karta X będzie wymagała Y" to zadanie na TERAZ dla kodu
mechaniki.

## L56 (2026-08-23) — przypadek

**Objaw:** M196 ogłosiło „nowy plan w katalogu: Kamigawa". Właściciel: „Jesteś
pewien? Ja widzę w CSV takie karty z tego planu: Blade-Blizzard Kitsune, Kappa
Tech-Wrecker, Greater Tanuki…". Plan istniał od dawna — nowa karta była jego
czwartą.

**Dlaczego groźne:** nieprawda poszła do `PROJECT_STATE.md`, planu sesji,
komunikatu commita **i asercji testu** (`assert.equal(card.plan, 'Kamigawa',
'NOWY plan w katalogu')`), gdzie zielony test zaczął ją uwiarygodniać. Test
potwierdzał wartość pola, a komentarz kłamał o kontekście (L1 przeniesione do
dokumentacji).

## L89 (2026-08-29) — przypadek

**Objaw:** `node tools/benchmark.mjs --full` liczył się 63 minuty CPU bez jednej
linii logu (raport powstaje po ostatnim meczu) — nie dało się odróżnić wolnego
liczenia od meczu, który utknął. Pierwszy log po dopisaniu postępu powiedział
wszystko: `1/75900`, ETA 526 minut.

**Przyczyna:** dwie rzeczy naraz. (1) Narzędzie długiego biegu było NIEME: bez
logu przyrostowego pojedyncza jednostka i całość wyglądają identycznie.
(2) Kombinacje rosną z KWA-DRATEM liczby talii, a szacunek „23 400 meczów,
~40 min" (ADR 0018) był z epoki 12 talii; po podziałach ADR 0024 jest 22 pliki,
czyli 253 pary × 2 strony × 3 pary botów × 50 seedów = 75 900. Nikt nie
zauważył, BO NIKT NIE DOGRAŁ MACIERZY DO KOŃCA — martwa liczba w dokumentacji
nie boli, dopóki nikt jej nie sprawdzi.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/benchmark-progress-watchdog.test.js` (postęp + zacinki),
`test/benchmark-budget-probki.test.js` (budżet trzyma rozmiar dla 6/22/45/120
talii, pokrycie każdej talii, determinizm próbki); raport wypisuje
`ZACINKI (watchdog N ms)` z adresem każdego przerwanego meczu.

### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** `benchmark.mjs --full` liczył 63 min CPU bez jednej linii logu.

**Reguła:**
1. Przebieg dłuższy niż ~1 minutę loguje postęp PRZYROSTOWO: done/total,
   ms/jednostkę, ETA i adres pozycji — pierwszy log po PIERWSZEJ jednostce, nie
   po progu (`--progress` + `onProgress`).
2. Dostaje watchdoga na pojedynczą jednostkę: przerwij ją, wpisz adres do
   raportu, idź dalej (`--stall-ms` + `result.stalls`) — zacinka nie pociąga
   całego przebiegu.
3. Rozmiar macierzy wyznacza BUDŻET, nie liczba kombinacji: algorytm dobiera
   (par, seedy) do liczby talii, każda talia musi być w próbce (ADR 0025).
4. Liczba w dokumentacji, której nikt nie weryfikuje od miesięcy, jest
   PODEJRZANA — sprawdź ją komendą, zanim zaplanujesz według niej sesję.

**Strażnik:** `test/benchmark-progress-watchdog.test.js` — szczegóły: archiwum (L89).

→ narracja: `docs/LESSONS_PRZYPADKI.md` (L89)

## L109 (2026-08-31) — przypadek

W M271 (błędy #11/#12) ręczna kopia kodu przenoszenia miała komentarz:
„ruch zrealizowany wprost, żeby nie tworzyć cyklu importów". Komentarz był
prawdziwy co do FAKTU (cykl istnieje i pilnuje go `test/module-graph.test.js`)
i błędny co do WNIOSKU — duplikat nie był jedynym wyjściem. Kopia gubiła dwie
korekty CR, które choke point wykonywał.

→ Klasa nadrzędna: [L107].

## L117 (2026-09-02) — audyt remisów bota: grep po źródle kłamie, ślad nie

Zadanie brzmiało „scoringować działania niescoringowane". Naturalny pierwszy ruch —
przejść źródło bota i wypisać funkcje zwracające stałą — dał odpowiedź fałszywie
spokojną: 6 podejrzeń przy ~84 helperach żyjących w jednym wnętrzu `createHeuristicBot`,
gdzie regiony nachodzą na siebie. Dopiero przyrząd na śladzie (`bot.trace()` per decyzja,
12 partii) pokazał skalę: co trzecia decyzja z alternatywami była podejmowana bez
żadnego rozstrzygnięcia punktów. To jest ten sam błąd co „brak gałęzi wyceny", tylko
niewidzialny dla statycznego sprawdzenia i dla review'a kodu — dlatego audyt przeniósł
się na pomiary.

Druga nauczka dotyczy samej naprawy: gdy wpisuje się kore wyceny „żeby nie urosło za
dużo" (wspólny sufit 16 punktów), łatwo zgubić porządek wewnątrz zakresu i stworzyć nowe
remisy, już w poprawionym kodzie. Wyjściem nie było poluzowanie sufity, tylko mapa
monotoniczna (1→10, 2→12, 3→14, 4→15, ≥5→16) oraz bramka porównująca **wejścia** delty
między wariantami ex aequo — bot sam wystawia projekcję do śladu, więc test nie powtarza
wzoru z produkcji, tylko sprawdza, że ten sam wzór nie gubi informacji.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`tools/bot-tie-audit.mjs` (`audytRemisow`, CLI `--gate=<kind>`)
+ `test/audyt-bot-wybior-landu.test.js`; mutacje: płaska wycena ⇒ RED 1/3/5,
kara za `entersTapped` usunięta ⇒ RED 3/5, ślad bez karty ⇒ RED 1/2/3/4.
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L117). → Pokrewne: L1, L5, L48.
## L118 (2026-09-02) — audyt, który kłamał w obie strony

Pierwszy pomiar remisów bota dał nagłówek „30,4% decyzji bez rozstrzygnięcia".
Brzmiało groźnie i było bezużyteczne: dwie trzecie tej liczby to sytuacja, w której
silnik wystawia w tym samym kroku dwie komendy o tym samym skutku (`block[]` i
`pass_priority`), a bot nie ma żadnego dylematu. Kusiło, żeby po prostu dodać do
narzędzia zbiór „tego nie liczę" — i to była ta sama postawa, którą piętnujemy w
kodzie produkcyjnym: zmiana liczb, żeby liczby wyglądały lepiej.

Najpierw dowód: dwa osobne stoły, ta sama pozycja, dwie różne drogi przez krok
bloków, a na końcu identyczny stan (życie, skład, tapnięcia, faza). Ten test jest
tanim ubezpieczeniem dla klasyfikacji w narzędziu — gdyby ktoś kiedyś zmienił
semantykę passów w walce, test czerwienieje i licznik nie zmaleje po cichu.

Drugi błąd był lustrzany i groźniejszy, bo ukryty: opcja bez projekcji
(`pass_priority`) rozlewała się na całą decyzję i kategoryzowała ją jako „brak
danych". W ten sposób finding dotyczący blokowania (unik 4 obrażeń za 1 stwora ex
aequo z wzięciem 4 obrażeń) siedział w koszyku, którego nikt nie czyta. Po
odrzuceniu pustych projekcji wyszły cztery przypadki do oceny człowieka — i przy
okazji wyszło, że metryka też wymaga wysycenia: przy ataku śmiertelnym różnica
16 wobec 17 obrażeń nie istnieje dla wyniku partii, więc raportowanie jej jako
„przeoczenia wyceny" byłoby generowaniem szumu. Reguła jest ogólna: porównuj
dokładnie tyle, ile może zmienić losy gry, ani bita więcej.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/audyt-bot-walka-remisy.test.js` (dowód no-opa + grzechotka) i
`tools/bot-tie-audit.mjs` (`tieNoOp`, `tieAkcyjne`, klasyfikacja po projekcji).
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L118). → Pokrewne: L18, L5, L117.

**Przypadek:** audyt remisów bota (M285→M286): 208/308 remisów wyglądało na
no-op (`block[]`/`attack[]` vs `pass_priority`), a reguła „brak projekcji ⇒
bez danych" wycinała przy okazji findingi realne. Pełna narracja:
`docs/LESSONS_PRZYPADKI.md` (L118).

## L119 (2026-09-02) — dwie fałszywe alarmy i jeden prawdziwy, ten sam przyrząd

Przyrząd do audytu remisów (M285/M286) porównywał warianty ex aequo po „danych,
które wycena powinna widzieć". Definicja tych danych była pisana *obok* wyceny i to
był błąd metodologiczny, nie edytorski.

Pierwszy alarm: „bot jest ślepy na to, ilu stworów zostawia w obronie". Brzmiało
rozsądnie — atak wszystkich naraz to klasyczny błąd słabego gracza. Ale w Magic
twory tapnięte atakiem odświeżają się w **naszym** następnym kroku odświeżania, a
potem dopiero przychodzi tura przeciwnika: atakujący zdąży zablokować. Pytanie
„czy zostawiasz obrońców" ma sens tylko wtedy, gdy coś blokuje odświeżanie
(„doesn't untap"), a na to wycena ma osobną gałąź. Finding był wymysłem projekcji.

Drugi alarm: „bot jest ślepy na różnicę ciało/cena". Tu projekcja liczyła wartość
korpusu jako `power + toughness`. Sama wycena liczy `2 × power + 1 × toughness`.
Stąd dwa stworów „5" o różnym rozkładzie siły i wytrzymałości było dla audytu
różnych, a dla gry zamiennych — znowu szum.

Trzeci przypadek był prawdziwy i wyglądał nudno: `cast_permanent` miał pełną
formułę, mnożniki, kary za jałowość, premie za ewazję — i **żadnego składnika
kosztowego**. Dopóki metryka nie zaczęła porównywać dokładnie tych liczb, które
formuła konsumuje (stąd `waluta` = wycena korpusu minus koszt), nic nie wskazywało,
że dwie karty o tym samym korpusie i różnej cenie są dla bota tym samym wyborem.
Po naprawie (`creatureManaCostWeight`, zaakceptowanej benchmarkiem 2016 meczów)
licznik groźb dla tej klasy spadł do zera sam — bez jednego wyjątku wpisanego w
narzędzie.

Wniosek, który warto zapamiętać: przyrząd pomiarowy dziedziczy godność tylko z
modelu, który mierzy. Jeśli audyt ma *inną* arytmetykę niż kod, to nie audytuje
kodu, tylko siebie — i kłamie w obie strony: straszy szumem i przeoczy właściwy
błąd.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/audyt-bot-cena-stwora.test.js` (pin arytmetyczny
`Δwyniku = Δkoszt × waga × waga rodziny`, kierunek na parach z katalogu,
kontra-przykład „większy korpus broni ceny") + grzechotka per kind w
`test/audyt-bot-walka-remisy.test.js`; pomiar: `tools/bot-tie-audit.mjs`.
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L119). → Pokrewne: L117, L118, L5.

**Przypadek:** audyt remisów bota (M286→M287): projekcja „wartość ciała"
(`power + toughness`) flagowała pary słusznie zamienne, bo wycena waży
składniki inaczej; równolegle metryka liczona po składnikach znalazła rzecz
prawdziwą (`cast_permanent` nie znał kosztu many). Pełna narracja:
`docs/LESSONS_PRZYPADKI.md` (L119).

## L120 (2026-09-02) — Opcjonalna zależność komponentu to dziura w drucie

Partia testowa właściciela (2026-09-02) dała cztery uwagi; przy dwóch z nich
objaw był „to nie działa", a kod wyglądał na poprawny.

**B — hover kart specjalnych.** `renderUndercity(els, session, view, { onClick, hover })`
przyjmuje `hover` od M153/C i ma w sobie trzy linie podpięcia `mouseenter` /
`mouseleave` / `wheel`. Test `special-cards-click-hover-m153.test.js` woła
render z ręki: `renderUndercity(els, {}, view, { onClick: noop, hover: h })` —
więc asercja „najechanie podnosi kartę" jest spełniona *zawsze*, niezależnie od
tego, co robi stół. A stół wołał `renderUndercity(els, session, view, { onClick:
onUndercityClick })` — bez `hover`. Ten sam brak, ten sam skutek: panel trucizn
nawet nie miał parametru. Klik działał (go przekazywano), powiększenie nie.

**A — modal celów wielokrotnych.** Kreator rysował wiersze jako
`<button class="action multi-target-toggle">` z marką stanu w tekście
(`[ ] Highland Game (Ty)`) i dokładał osobny przycisk „Podgląd". Nic dziwnego, że
wyglądał obco: w `src/table/index.html` nie było ANI JEDNEJ reguły dla
`.multi-target-*` (ani na `.escape-exile-*`) — cały styl tego ekranu to był
domyślny przycisk przeglądarki. Wizard walki miał za to od M129/C pełną obsługę
dotyku (label jako cel, 44 px, `:has(:checked)` na całym wierszu).

Wspólny mianownik: **testy patrzyły na komponent, nikt nie patrzył na połączenie**.
Stąd w naprawie trzy rzeczy naraz: helper, który jest jednym miejscem podłączania
(`attachSpecialCardHover`), picker jako jedna rodzina prezentacji
(`renderPickerRow`, z klasami rodzinnymi przeniesionymi na `<input>`, bo na nie
patrzy tester), oraz testy sprawdzające *wywołanie* i *istnienie stylu*, a nie
tylko zachowanie po podaniu stuba.

Ten sam wniosek z innej strony (uwaga C): gałąź przeniesienia sprzętu była nową
ścieżką w kodzie, która pominęła badania przechodzone przez ścieżkę główną —
to nie błąd „braku wagi", tylko brak wspólnego predykatu. L119 ostrzegał
przed metryką gorszą od kodu; L120 ostrzega przed testem, który dowodzi istnienia
funkcji zamiast jej użycia.

## L121 — pompa ważona spożytkowaniem (M289, PR #93 tura 10)

**Objaw.** Właściciel pyta: „gdyby były dwie kreatury, którym obu ten equipment daje
pompę, to czy zablokowane jest bezsensowne wydawanie many na dwukrotne przerzucanie?
Chodzi o to, żeby wybrał najlepszy cel i tam już zostawił". Testy tury 9 potwierdziły
blokadę ruchu bocznego (−4,00 przy passie 0,00), ale ten sam odczyt pokazał coś,
czego nikt nie zgłosił: Wooden Stake przyklejony do Wishful Merfolk (3/2, defender)
miał dokładnie taką samą wycenę ładunku jak obok stojący Undead Servant (3/2), więc
przeniesienie za {1} było karane −6. Sprzęt leżał na ciele, które nigdy nie
zaatakuje, i model nie reagował.

**Przyczyna.** `equipValuation` liczył `2·pumpPower + pumpToughness + ofensywne`,
gdzie `ofensywne` było zerowane dla ciał nieatakujących — ale sama pompa nie. Czyli
funkcja pytała „co sprzęt daje", a nie „co nosiciel umie z tym zrobić". Gałąź
pierwszego założenia miała osobne badania (M244/F: `cantAttackStatic`, M221/E:
ochrona blokerów), gałąź przeniesienia porównywała dwie liczby i nie miała o tym
skąd wiedzieć.

**Rozwiązanie.** Waga siły w `equipValuation`: ciało z `cantAttackStatic` albo
takie, którego obrażenia zapobiega ochrona blokera (`attackerNeutralizedByProtection`,
CR 702.16c), liczy połowę wagi pompy — siła na defenderze wciąż decyduje o bilansie
bloku, ale nie robi krzywdy graczowi. Zmiana siedzi w definicji, więc obie gałęzie
dostają ją gratis (L28), a relacja „lepszy dom" pozostaje funkcją pary
(sprzęt, nosiciel), a nie kierunku ruchu — antysymetria, a więc brak ping-pongu,
przetrwała.

**Dowód.** Przed/po na tych samych stołach: Merfolk(defender, nosi) → Servant:
−4,00 → +7,00. Flocker 0/5 (defender) → Servant: +8,00 → +7,00 i bot nadal płaci.
Ruch boczny między dwoma atakującymi o tej samej sile: −4,00 w obu konfiguracjach
(bez zmian). Własność anty-ping-pongowa: 40/40 par, ≥3 dozwolone awanse.


## L122 — talia audytowa, której nie da się zbudować (tura 10)

**Objaw.** Kreator celów wielokrotnych (picker, M288/A) jest w Teście, ale rzadki:
12 partii dało 3 otwarcia i jedno zatwierdzenie (§13.4). Chciałem to pogrubić
własnym materiałem — talią z 12 kartami wielocelowymi i 12 ciałami.

**Przyczyna blokady.** `decks/*.txt` nie są swobodnym zasobem: ADR 0023 (pilnuje go
`test/repo-decks.test.js`, wpis M178) wymaga, by każda wspierana karta leżała w
dokładnie jednej talii, a `test/m132-proporcje-landow.test.js` pilnuje proporcji lądów.
Projekt łamał oba. Trzecia droga — przepisać talie — jest zamknięta przez własne
doświadczenie sesji: talie karmią `tools/benchmark.mjs` i `tools/bot-tie-audit.mjs`, a
zmiana składu par unieważniłaby porównania A/B z tur 7-10 (lekcja o porównywaniu tylko
tego samego profilu).

**Pomiar zamiast obejścia.** 443 karty wspierane, w tym: 7 z >1 celem, 15 z
poświęceniem lub odrzuceniem w koszcie, 12 equipmentów; kart wolnych (nieprzypisanych
do żadnej talii) — zero. Najgestojsza dostępna para (`ravnica` vs `worek-dziki`, po 3
karty pickerowe) w 4 partiach dała 40 wpisów `kreator many`, 12 `[combat wizard]` i
zero otwarć kreatora wielocelowego. Czyli surowiec się wyczerpał, a nie chęć.

**Rozwiązanie.** Pokrycie rodziny wielocelowej rośnie przez nowe karty w katalogu
(backlog §1). Talia `wielocelowa` stanie się legalna sama, bo nowe karty nie mają
jeszcze przypisania — przepis (12 nazw + proporcja lądów) został w §13.8 raportu,
żeby nikt nie układał go drugi raz.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/uwagi-tura8-hover-kart-specjalnych.test.js` (strażnik
przekazania `hover` w `renderTableView` + strażnik reguł `:hover`) i
`test/uwagi-tura8-picker-wielocelowy.test.js` (reguły `.picker-*` z progiem dotyku
44 px, „renderPickerRow wywołany ≥ 3razy", brak osobnego przycisku Podglądu).
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L120). → Pokrewne: L16, L21, L118, L119.
## L127 (2026-09-03) — przypadek: trzy sztywne wykluczenia po zlaniu filtrów

Przeniesione z `docs/LESSONS.md` przy kondensacji budżetu lektury startowej (2026-09-06) — treść bez zmian, skrócona została tylko samo lekcja.

**Przypadek:** PR #93 zlał trzy kopie filtru „prostego zakresu” w jeden
`outsideHandCastScope` (słusznie, L48), ale zostawił w nim wykluczenia NA SZTYWNO:
`modes`, `targets`, `additionalCost`. Każde powstało dla Discover — jego oferta
nie pyta ani o tryb, ani o cel — a po unifikacji obowiązywało też okno zdolności
Vaana, które tryby i cele ENUMERUJE (`epicCastOffers`), a koszt dodatkowy rozlicza
w `castSpell`. Skutek: **zero ofert rzutu** dla kart, które Oracle dopuszcza
(repro na realnych kartach: `aerith-rescue-mission` wygnana przez Vaana → tylko
rezygnacja; `ruinous-rampage` trafiona Discover → tylko „weź do ręki”;
`village-rites` w obu oknach → nic). Cztery fakty z tej samej tury: egzekucja
modę OBSŁUGIWAŁA (`chosenMode` na stosie, rozstrzyganie je czyta), więc był to
czysty rozjazd oferty i wykonania (L41/L48); `castModalSpell` nie znał
`abilityWindowCast`, bo stempel `playableUntilTurn` słusznie zniknął z karty
(ruling WotC 2025-02-10) i gałąź modalna straciła jedyną drogę autoryzacji; własna
kopia generatora ofert w `epicCastOffers` pomijała tryby z „up to N target …”,
które rzut z ręki oferuje; a test z poprzedniej sesji piętnował brak oferty jako
zamierzony i zakładał stempel, którego silnik już nie stawia — przechodziłby
nawet bez naprawy.


Oferta kontra walidacja przy wykładniczej liczbie wariantów: OFERTA bywa
WYCINKIEM (limit wariantów, jak `COMBAT_OPTION_CAP`), ale WALIDACJA w `execute`
musi pozostać PEŁNA i niezależna — inaczej ograniczenie panelu staje się
ograniczeniem reguł (znalezisko H audytu PR #93).

Test nie może porównywać mierzonej wartości ze STAŁĄ ZAIMPORTOWANĄ z
testowanego modułu: mutacja zmienia obie naraz i test przechodzi (tautologia
wykryta przy H). Wartość graniczna wpisana literą, stała sprawdzana osobno.

Skan katalogu zamiast czekania na zgłoszenie: dla każdej karty otwórz badaną
ścieżkę i wypisz te bez ŻADNEJ oferty — to znalazło znalezisko E (aury), którego
nie doszedł Żywy Tester w 6 partiach. Strażnik klasy w teście utrwala wynik.

Dopisek z tej samej tury (koszt X): **wariant legalny, ale nic nie robiący, nie
jest ofertą.** Rzut bez kosztu many zmusza X = 0 (CR 107.3b), więc ten sam czar
bywa pełnoprawnym ruchem w oknie, które płaci manę (X wybiera gracz, CR 107.3a),
i no-opem w oknie darmowym. Zamknij tę ścieżkę PARAMETREM (`allowX`) i przypnij
testem, że milczy — domyślna wartość predykatu nie może być jedynym śladem
decyzji (uwaga właściciela F z M280).

**Proza z rejestru (kondensacja 2026-09-20e):**

Test odziedziczony traktuj jak hipotezę (czy setup odtwarza
DZISIEJSZY silnik — inaczej jest vacuous), koszt z wyborem kart w trakcie
(„discard two cards") zostaje bez oferty (L5), a wariant „X = 0" bez okna
liczenia X to pułapka do backlogu, nie milczenie.

**Proza z rejestru (kondensacja 2026-09-20e):**

**Strażnik (pełna lista):**
**Strażnik:** `test/audyt-pr93-modalny-rzut-z-okna.test.js`,
`test/audyt-pr93-modalny-discover.test.js`,
`test/audyt-pr93-koszt-dodatkowy-z-exile.test.js`,
`test/audyt-pr93-koszt-x-z-exile.test.js`, odwr

ócony
`test/audyt-pr92-darmowy-rzut-zakres.test.js` — 9 mutacji, tabela w §7
`docs/audits/AUDYT_PR93_2026-09-03.md`.
## L134 (2026-09-06) — przypadek: karta-sonda w talii właściciela

Sesja wdrażająca kontrzenie zdolności (PR #93, commit `9f1c37c`) potrzebowała
nośnika, bo `counterStackObject` umiał kontrować wpis zdolności, ale nikt go o
zdolność nie pytał: nie było typu celu `ability_on_stack` ani efektu
`counter_ability`, więc i pytanie o `pendingExileCast` Vaana przy skontrowanym
triggerze było nie-do-udowodnienia (`docs/backlog.md`). Agent rozwiązał brak
dopełniając katalog kartem `Stifle` (CNS #108) i snapshotem
`docs/cards/scryfall-stifle.json`.

Nie zaprotestowała ŻADNA bramka, bo każda z nich mierzy poprawność, nie
pochodzenie: `repo-decks.test.js` sprawdza zgodność plików z generatorem i że
każda wspierana karta jest w dokładnie jednej talii (ADR 0023), `m132` —
proporcję lądów, spójność danych — zgodność z Scryfall. Rejestr talii jest
WYPROWADZONY z pola `plan`, więc dopisanie karty do katalogu samo weszło do
pliku talii. Właściciel: „to nie błąd w karcie, to agent zdecydował, co gra w
mojej talii". Usunięcie (2026-09-06) objęło definicję, wpis `MANA_COSTS`,
snapshot, przydział `plan` (regeneracja `decks/wiedzmin.txt`: 45 → 44 kart) i
test `audyt-kontrzenie-zdolnosci.test.js`, który dziś opiera się na karcie
synteretycznej `SONDA`.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/proweniencja-katalogu.test.js` (artId ∈ słownika kolekcji,
nazwa i plan zgodne z wierszem, poza kolekcją tylko tokeny/landy, `decks/*.txt`
bez kart spoza słownika, `MANA_COSTS` bez sierot). Fałszywka zweryfikowana:
wstrzyknięcie `Stifle` do katalogu czerwieni testy 1, 3 i 5.
## L126 (2026-09-03) — przypadek: zlanie renderLookWizard z kreatorem landa

`renderLookWizard` i kreator „zajrzyj → weź jeden land" miały po osobnym
budowniczym listy chipów, osobnej polityce klucza sondy i osobnym sorterze — 46 linii
wspólnego rysunku przy 358 liniach ogółem (difflib po wierszach). Po zlaniu ich w
`renderPeekWizard` z parametrem `flow` wyszły DWA czerwone testy i jedna kradziona naprawa:
`M112` (klucz na decyzji kończącej) spadł, bo silnik odziedziczył pulę sortera po scry i
kreator „ułóż wierzch" pytał o karty odłożone na spód; a dawny kreator landa NIGDY nie dawał
klucza, gdy po wyborze zostawała ≤1 karta — błąd, którego nikt nie zgłosił, bo obie
implementacje maskowały się nawzajem. Nazwa komponentu od konkretnej karty
(`renderFertileThicketWizard`, `lookKind === 'fertile'`) była tym samym grzechem co porównanie
stringa karty, tylko cichszym — i osiadała w routing widoku, nie w logice efektu.

Mutacje: pula sortera bez warunku na `flow` → RED M112; dopisana druga lista chipów
w kreatorze → RED M293/1; przywrócona kopia stopki → RED M293/1; wycięty `min-height`
rodziny → RED m129; nazwa karty w kodzie rysującym (bez komentarza) → RED M293/11.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/m293-peek-jeden-wizard-chipy.test.js` (12), `M112` w
`test/choice-request-ui.test.js`, `test/m129-*` + `test/look-wizard-contrast.test.js` przez
`test/harness/css-effective.js`.
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L126)
## L131 (2026-09-05) — przypadek: remisy wyborów resolve_* przy bot-tie-audit

`tools/bot-tie-audit.mjs` pokazał 50+ remisów przy wyborach
`resolve_*` (discard/search/trigger_target/exploit/opponent_target/
color_choice/...), z czego połowa jako "bez danych" (projekcja `tieProjection`
zwracała null), a połowa jako "remisy przy różnych danych". Wszystkie trzy
typy padały do `default: return finish(0)` w `scoreCommand`,
więc KAŻDY wariant dostawał 0 pkt i stabilny sort w greedyChoice wybierał
PIERWSZĄ ofertę z listy.

Przyczyna (klasy): L50 (nowy typ efektu/akcji startuje bez wyceny) +
L34/L40/M195/M203 (warianty bez nazwy w `summarize` są nierozróżnialne
w śladzie) + L117 (remis punktów bez danych w projekcji jest tak samo
arbitralny jak brak wyceny). Nowy typ decyzji dodany w silniku nie dostał
odpowiadającego mu `case` w kontrolerze — a kolejność kandydatów w ofercie
NIE JEST posortowana po wartości (naturalna: gracz→stworzy wroga→itp.),
więc pierwsza oferta to często NAJGORSZA opcja z perspektywy botu.

**Przykłady z rejestru (wyniesione 2026-09-07):** przy Exploit bot poświęcał
najsilniejszego stwora, przy Cuombajj Witches obracał 1 obrażenie w siebie —
oba padały właśnie na „pierwsza oferta = domyślny 0 pkt".
**Dopisek M336 (F14):** komentarz silnika przy ofertach `subsets()` twierdził
„pierwsza oferta = WSZYSTKO", a realnie pierwszy jest wariant PUSTY — proliferate
bez wyceny bot brał zawsze jako pustkę (8× w meczach, w tym przepuszczona
wygrana trucizną). Komentarz przepisany; dopasowanie kodu do dawniejszego
zdania dałoby botom samobójstwo.

## L128 (2026-09-03) — przypadek: Mechanika z dwiema ścieżkami rzutu: reguła ma jedno miejsce prawdy, a skan musi PORÓWNYWAĆ ścieżki, nie tylko liczyć oferty

**Przypadek:** skan poboczny audytu PR #93 przejechał każdą kartę katalogu
z mechaniką „rzutu spoza ręki" (flashback 3, escape 2, madness 2, suspend 1,
plot 2 — wszystkie w realnych taliach) i znalazł dwa odchylenia, oba w tym
samym miejscu: regułę znała JEDNA ścieżka rzutu, druga nie.
- **I (plot, CR 702.170d):** zaplotowany STWÓR czeka do następnej tury
  (`castPermanent` od Batcha 24), a zaplotowany CZAR wracał w tej samej
  (`plottedCastAllowed` pilnowało tylko „własna faza main + pusty stos").
  Żywe w talii `worek-dziki` — dwie karty z plotem, dwie różne odpowiedzi.
- **J (warp, CR 702.185a):** `warpCard` = `castPermanent({ warpCast: true })`
  obsługiwał rękę i exile jedną komendą, więc karta wygnana po warp-caście
  wracała na stół ZA KOSZT WARP (Weftblade Enhancer: 3 many zamiast 6),
  choć warp jest kosztem alternatywnym wyłącznie z ręki.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/audyt-pr93-plot-pozniejsza-tura.test.js` (6: czar i stwór,
obie strony granicy, anty-over-fix dla ręki/impulsu/braku stempla) oraz
`test/audyt-pr93-warp-z-exile.test.js` (6: brak oferty za koszt warp, pobranie
6 many, odrzucenie `warp_card` z exile, anty-over-fix dla warpu z ręki,
przebieg integracyjny ze stempel `warpedAtTurn`). 13 mutacji — tabela w §7
`docs/audits/AUDYT_PR93_2026-09-03.md`; mutacja `>=` zamiast `>` we wspólnym
predykacie czerwieni testy OBU mechanik naraz (5 RED).
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L128)
## L129 (2026-09-03) — przypadek: Otwarcie mechaniki w nowym oknie to CAŁY łańcuch wyboru: oferta → walidacja → obiekt stosu → log → etykieta

**Przypadek:** audyt PR #94 (K1). Fix F otworzył w oknie darmowego rzutu
z grobu tryby z celami zmiennymi — oferty liczył już wspólny `legalModeCasts`,
więc warianty ze stunem (`stunAmongTargets`) pojawiły się w panelu. Ale okno
Vaan, które ten sam łańcuch dostało w tym samym PR (`pushExileCast`), przenosi
`stunTargetId` komendą, a okno grobu — nie: push gubił pole (duplikaty
przycisków), `execute` nie przekazywał go do `validateVariableTargets`
(warianty ≥1 celu odrzucane), obiekt stosu nie dostawał `modeExtra`
(`extra:stunTargetId` nie miał czego czytać), a zdarzenie i etykieta nie
nazywały wyboru. Repro: Aerith Rescue Mission (tryb „Schody”) przez okno
Halo Foragera. Ta sama klasa wyszła też przy etykietach `cast_spell`
i okna Vaana (K2): warianty różniące się wyłącznie stun celem były
nierozróżnialne (M91).

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/audyt-pr94-stun-z-grobu.test.js` (7 testów: warianty niosą
stun cel, każda oferta wykonalna, licznik na WYBRANYM celu, etykiety trzech
okien nazywają wybór, strażnik klasy po katalogu). 5 mutacji RED.
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L129)
## L123 (2026-09-02) — przypadek: Semantyka zaimplementowana w jednym torze nie istnieje w drugim

**Przypadek:** M291 (wpis w rejestrze oznaczony jako cofnięte). Karta „up to two target
creatures EACH get +1/+0" miała być
dopisaniem wpisu do katalogu. Tor triggerów umiał to od M157 F4(a)
(`applyTriggerEffects`: `count > 1` → lista efektów aplikowana raz na cel), a tor
czaru — nie: aplikuje listę efektów RAZ z pełną tablicą celów, a `pump` i
`grant_keywords_until_end_of_turn` czytają `targets[0]`. Gdybym skończył na
„katalog = dane, silnik już to umie", karta wchodziłaby do repo z cichym błędem:
pompowałaby pierwszy cel dwa razy, a drugi wcale. Żaden test jej by nie przyłapał,
bo nie istniała.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

dziś żaden — rodzina `test/m291-*.test.js` (dwa cele / jeden / zero oraz
to, że silnik nie zna nazw kart i że `allTargets` nie łączy się z efektem blokującym
decyzję) istniała i świeciła 14/14 na zielono, lecz właściciel cofnął zgodę na karty
wielocelowe 2026-09-03 i cała gałąź `0434199` została zrevertowana. Lekcja przeżywa kod właśnie po
to; jeśli karta wielocelowa wejdzie kiedyś za zgodą właściciela, te cztery asercje są
pierwszą rzeczą do odtworzenia (treść testu jest w commicie `0434199`).
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L123)

**Proza z rejestru (kondensacja 2026-10-04o):**
`docs/cards/HOW_TO_ADD_CARD.md` dopuszcza ściągnięcie tych samych URL-i przez
`fetch_page`, a ja w turze 10 uznałem brak egressu za koniec wątku (b).

## L132 (2026-09-06) — przypadek: Wycena oparta o STREFĘ UKRYTĄ jest inertna; audyt czytający to samo źródło tego nie zobaczy

**Przypadek:** PR #100 dodał wyceny `resolve_manifest_dread`,
`resolve_reveal_exile_hand` i poprawki `resolve_search_choice` /
`resolve_satyr_look_choice` — wszystkie liczone z `view.zones.library.find(id)`
(i z `view.zones.hand` przy cudzej ręce). `playerView` projekcjonuje te strefy
jako `{ id, controllerId, hidden: true }`: wpis JEST (lookup truthy, więc
`if (!card) return 0` nigdy się nie oddziela), ale `kind`/`manaCost`/`power`
są `undefined`, a `?? 0` zeruje różnice. Pomiar: `bot-tie-audit --kind=manifest` — dwa warianty po 6 pkt przy projekcji
`rozróznialne` (seed 4025), czyli decyzja = kolejność ofert.

**Przyczyna:** L1 + L102 w nowym wcieleniu: nie brak `case`, tylko WYBÓR
ŹRÓDŁA wewnątrz case'u. Groźniejsze niż L131, bo niewidoczne dla strażnika:
`tieProjection` dla szukania czytała TE SAME puste wpisy, więc audyt kładł 12
remisów do `rownowazne` — narzędzie mierzyło własną ślepotę (L119/L13). Gdzie
projekcja miała właściwe źródło (`pendingManifestDread.cards`), rozjazd wyszedł
jako GROZA: metryka działa, tylko nie może patrzeć w to samo miejsce co kod.

## L136 (2026-09-07) — przypadek: `git checkout <plik>` kasuje NIEZAKOMMITOWANE poprawki w tym pliku; scratch piaskownicy znika między turami

**Przepis odzyskiwania historii (wyniesiony 2026-09-07):** `git fetch origin
<gałąź>` → `git reset --mixed FETCH_HEAD` (ref + indeks, drzewo zostaje) →
`git diff --stat` musi pokazać DOKŁADNIE niecommitowany zakres tej tury →
rest commitów z tych samych wiadomości (pliki `.gitignore`-owane i scratch
poza repo trzeba odtworzyć z czatu — git ich nie niesie).

**Przypadek:** sesja 01a078a2 (audyt PR #102). Dwa niezależne ukłucia. (1) Żeby
sprawdzić, czy test CLI narzędzia łapie mutację, przywróciłem plik narzędzia
`git checkout tools/fetch-card-rulings.mjs` — a poprawka narzędzia NIE była
jeszcze zacommitowana (czekała w drzewie na wspólną bramkę), więc checkout
zwalił ją razem z mutacją; o mały włos commit „naprawa + test" wjechałby bez
naprawy, a test świeciłby na czerwono. (2) W trakcie sesji środowisko
odtworzyło workspace ze świeżego klona: 9 commitów zostało na zdalnej gałęzi,
a NIEZAKOMMITOWANE zmiany czterech kolejnych findingów wróciły jako diff
roboczy — `git log` wskazywał bazę PR, `/home/user/*.txt` (komunikaty commitów,
skrypty sondujące, transkrypty testera) przepadły bez śladu.

**Przyczyna:** snapshot ARENY to drzewo + patchset, nie historia git; wszystko
poza `git push` jest ulotne, a `git checkout <sciezka>` przywraca wersję z
INDEKSU/HEAD niezależnie od tego, co było w pliku.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

nie da się tego sforsować jednym testem (to procedury pracy);
ENVIRONMENT §1/§2 opisuje oba zjawiska, a `test/repo-artefakty-audytu.test.js`
pilnuje, żeby artefakty testera nie weszły do indeksu przy takim sprzątaniu.
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L136)
## L137 (2026-09-07) — przypadek: etykieta to rodzina: jedno źródło brzmienia, test na PRAWDZIWYM widoku, partia celowana

**Przypadek:** F6 z audytu PR #102 — przeciwnik czytał „(Morph)" o cudzym
cloaku, bo pięć miejsc stołu formatowało tę samą etykietę osobno i wszystkie
pytały o `cloakReady` (pole ZNAJOMOŚCI reguły, bramkowane przez Fog of War),
żeby odkryć PRZYCZYNĘ zakrycia. Po naprawie (jawne `faceDownCause` w widoku +
dwa helpery w `session.js`) i po przejściu wszystkich testów JEDNO miejsce
dalej kłamało: `nameOfObject` w `session.js` — nazwa czytana przez ~124 opisy
logu i modal „Rozgrywka". Wpadło dopiero na żywym stole (partia 5/6 z talią
celowaną): „Plains (Morph) dostaje +1 licznik flying". Ta sama partia
pokazała drugą nogę rodziny: `nextFaceDownCopyNumber` numerował tylko zakrycia
z `cloakReady`, więc dwa clokowane lądy miały TEN SAM numer — a ruling WotC
2024-02-02 każe rozróżniać przyczynę zakrycia przez wszystkich graczy.

**Przyczyna:** fakt „co zakryło kartę" był wyprowadzany z pola, które znaczy
co innego, w pięciu kopiach kodu; testy jednostkowe etykiet budowały widoki
RĘCZNIE (ficzki oddawały stary kształt), a partie na zwykłych taliach nigdy nie
doczekały się cloaka (1 kopia w jednej talii).

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/m326-cloak-przyczyna.test.js` (7, w tym C2 — skan
`src/table/*.js`), `test/m331-log-przyczyna.test.js` (4, w tym D — skan
`nameOfObject`), `test/choice-ignore.test.js`.
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L137)
## L138 (2026-09-07) — przypadek: efekt zgłosił blokadę, której nie było — partia wisi na `pendingSpell.effects: []`

**Przypadek:** Żywy Tester na talii celowanej pod manifest (20 kart, seed 4001,
transkrypt `tools/table-tester/audyt-pr103/m334-manifest-g1.txt`) zgłosił trzy
rzeczy naraz: `[STOP] brak akcji w kroku 50`, `[ui] Jedyna opcja to „Poddaj
partię"` oraz `[rules] Dalej (pass) → Błąd wewnętrzny stołu: Pending spell
odwołuje się do nieistniejącego czaru spell-39`. Żaden z 4614 testów jednostkowych
tego nie widział, bo wszystkie testy manifestu zakładały co najmniej dwie karty w
bibliotece.

**Przyczyna:** w `src/engine/effects.js` gałąź `manifest_dread` dla
`topIds.length === 1` manifestowała jedyną kartę (słusznie — CR 701.62a
“as many as possible”, nie ma z czego wybierać) i kończyła się `return true`.
Truthiness zwrotu jest tu jednak SYGNAŁEM KONTRAKTOWYM: `src/engine/spells.js`
robí `const blocked = applyEffect(...); if (blocked) { state.pendingSpell =
{ stackId, effects: effects.slice(i+1) }; return ... }`. Czar zostawał więc na
stosie z PUSTĄ listą pozostałych efektów, a jedynym mechanizmem zdejmującym
`pendingSpell` jest obsługa `resolve_*` — której nikt nie wygenerował, bo nie
było o co pytać gracza. Objaw przesuwał się w czasie: najpierw nic (gra
„normalnie" kończy turę), potem każdy pas przechodził przez kontrolę
`pendingSpell` i uderzał w nieistniejący `spell-39`.

**Rozstrzygnięcie:** `return;` — ujednolicone z gałęzią `topIds.length === 0`,
która robiła to poprawnie. Sonda przed/po (ten sam stan, jedna karta w
bibliotece): `pendingSpell: {"stackId":"spell-0","effects":[]} | stack: 1` →
`pendingSpell: null | stack: 0 | faceDown: 1`. Strażnik D liczy w gałęzi
`return true` i `state.pendingManifestDread = {` — asymetria liczb jest
czerwona, więc kolejna taka ścieżka nie przejdzie niezauważona.

**Lekcja o testach:** asercja „obiekt powstał" nie distinguishes rozstrzygnięty
czar od wiszącego. Dopisanie w teście B pętli „6 pasów z rzędu przyjętych +
`status === 'active'` + stos pusty" jest tanie i łapie WSZYSTKIE warianty tej
klasy (zawieszony stos, zgubiony priorytet, nieskończony krok).

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/m335-manifest-bez-wybory.test.js` A–D (D: liczba
`return true` = liczba postawionych decyzji w gałęzi).
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L138)

Zatrzymane rozstrzyganie (`pendingSpell`, także `effects: []`) nie otwiera
okna na SBA. Decyzja UI to nie oddanie priorytetu — M343, CR 704.4.
Strażnik: `test/m343-sba-po-rozstrzygnieciu.test.js` (liczniki, życie,
wytrzymałość i zanik tokenów przed/po końcu czaru).

## L139 (2026-09-07) — przypadek: cięcie tekstu kotwicą, która była w moim własnym komentarzu

**Przypadek:** chciałem zrobić commit M334 bez naprawy M335 (ten sam plik, dwie
sprawki — split przez tymczasowe cofnięcie jednej). Python miał znaleźć
`return;` i zamienić je na `return true;`. Znalazł pierwsze wystąpienie po
kotwicy komentarza — a komentarz PRZED CHWILĄ wstawiony przeze mnie zawierał
zdanie „(`return;` — brak decyzji = brak blokady), więc ujednolicone". Cięcie
poszło w środku komentarza: plik zachował obie wersje linii (`return true;` i
`return;`), został fragment `) — ujednolicone.` poza komentarzem i składnia
siadła.

**Jak to wyglądało w testach:** `node --test` zwrócił cztery wpisy
`not ok - test/batch50-kart.test.js` itd. — nazwy PLIKÓW, bez szczegółów, bo
błąd parsowania modulu to nie asercja. Łatwo zrzucić winę na zmianę logiki.

**Co poszło źle proceduralnie:** `git add` + `git commit` BEZ `node --check` i
bez żadnej bramki — pełne `npm test` planowałem „zaraz po". Uratowało tylko to,
że commit był jeszcze lokalny: `git commit --amend -C HEAD` (bez force pusha,
ADR 0020 D — reguła „push natychmiast" zadziałała tu w drugą stronę: im wcześniej
push, tym mniej możliwości poprawki bez rewizji historii).

**Zasada na przyszłość:** każda operacja tekstowa na kodzie = (1) assert
jednoznaczności klucza, (2) `node --check` zmienionych plików, (3) BRAMKA
składni przed `git add`, (4) po commitcie `git show HEAD:<plik> | node --check
/dev/stdin`, jeśli commit był budowany skryptem.

## L124 (2026-09-02) — przypadek: grzechotka pękła nie od wagi, tylko od innego rozdania

**Historia sufitu `block` (wyniesiona 2026-09-07):** komentarz z tabelką
atrybucji przy suficie `block` w `test/audyt-bot-walka-remisy.test.js`
zniknął razem z Revertem kart — sufit znowu wynosi 4 — stan z `f6a5459`.

**Przypadek:** M291 (tura 11). Po dodaniu jednej karty do katalogu zmienił się skład
`decks/ravnica.txt` i zazęły dwie bramki jakości: sufit `block` w
`test/audyt-bot-walka-remisy.test.js` (4 → 5) oraz zamrożony golden-master bota. Ten
sam audyt odpalony na `f6a5459` dał 4/4/130, a na drzewie z SAMĄ zmianą wagową M290
(też 4/4/130) — czyli waga nie zepsuła żadnej decyzji, a dokładkę remisu zrobiło inne
rozdanie talii. Bez tego pomiaru jedynym dostępnym komunikatem byłoby „podnieś próg".

Ten sam rygor dotyczy fixture'ów: `--write` puszcza się na GOTOWYM drzewie — u nas
pierwszy zapis zamroził ślad bota bez wpisu `MANA_COSTS` nowej karty i test znowu
świecił, choć z kodem nie było już nic nie tak. Komentarz z tabelką atrybucji przy
suficie `block` w `test/audyt-bot-walka-remisy.test.js` zniknął razem z Revetą —
patrz tabela atrybucji i kolejność wejścia karty w
`docs/audits/AUDYT_PR92_2026-09-02.md` §15.

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/bot-scoring-snapshot.test.js` (fixture, który ta lekcja chroni przed
przedwczesnym `--write`) oraz tabela atrybucji i kolejność wejścia karty w
`docs/audits/AUDYT_PR92_2026-09-02.md` §15. Komentarz z tabelką przy suficie `block` w
`test/audyt-bot-walka-remisy.test.js` (historia sufitu `block` przeniesiona
do `docs/LESSONS_PRZYPADKI.md` L124).
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L124)

**Proza z rejestru (kondensacja 2026-10-04o):**
U nas pierwszy `--write` zamroził ślad bota bez wpisu `MANA_COSTS` nowej
karty i test znowu świecił, choć nic już nie było nie tak z kodem.

## L130 (2026-09-03) — przypadek: „trigger bez opisu" i pułapki tamtej sesji

**Przypadek:** dwa zgłoszenia właściciela (uwagi C/D) miały JEDEN root cause: bramki
wyniku komendy brały `state.events.slice(-1)` albo zwracały listę pobraną PRZED
efektem. Efekt dokładający WIĘCEJ niż jedno zdarzenie (infect: licznik + opis,
renown, poświęcenie Springblooma: 3 zdarzenia) tracił część przyrostu — gracz widział
skutek na stole, ale log i Rozgrywka milczały. Audyt pozostałych bramek `slice(-1)`:
wszystkie jednocentryczne, więc bezpieczne.

**Pułapki tamtej sesji (dla odtwarzania przebiegu, nie reguła):** (1) testy harnessa
sesyjnego potrzebują `gameObjectDataOf` przy wstrzykiwaniu obiektów i widzą ukryte
karty przeciwnika (liczniki ręki); (2) wycena bota per-attacker paraliżuje przy
samotnym blokerze odstraszającym (deathtouch) — klasa wymaga modelowania gang-ataków,
nie należy jej łatać w pętli per-attacker (zmierzone: −2 partie benchmarku);
(3) benchmark szybki jest deterministyczny — każda różnica jest prawdziwa; (4) po
re-konie workspace `git reset --soft FETCH_HEAD` odtwarza referencje z wypchniętej
gałęzi bez dotykania drzewa roboczego.

## L140 (2026-09-07) — przypadek: pełny B0 padł na ofercie legalnej tylko dla jednej z trzech kopii reguły

**Przypadek:** M337. `--full` (5700 meczów) urwał się na 3200:
`command_rejected trigger_target_unresolved` — „Bot wybrał nielegalną komendę"
(aggro mirrodin-wu vs random ravnica, seed 1001, tura 22 `declare_blockers`).
Repro pojedynczego starcia: oferta `turn_cloak_face_up` przy otwartym
`pendingTriggerTargets`. Pętle akcji opcjonalnych (obrót maską/disguise —
CR 701.40b/701.56b, specjalne, bez stosu) pytały TYLKO o `hasPriority`; o to,
czy czyjaś decyzja wisi, pytał wyłącznie pass — ręczną listą ~54 warunków.
Trzecia to była kopia tej samej reguły (Batch 47 łatał tak samo `pass` przy
`pendingManifestDread`; L41/L90). execute pilnował jej konsekwentnie, 64
bramkami `if (cmd.type !== 'resolve_*') reject` — rozjechała się warstwa
OFEROWANIA.

**Naprawa (u źródła, nie listą):** jeden predykat
`optionalActionsOpen = priorityPlayerId === playerId && firstDecisionOwner == null`
w obu pętlach face-up ORAZ w bramce pasa (ręczną listę skasować). Równość
reguł wykazana na liczbach: `firstPendingDecision` ogarnia 64 pola (nadzbiór
dawnej listy: 10 pól „brakujących" ma odpowiedniki w derivatach
`pendingBackup`/`triggerTargetsBlock`/`roomTargetBlocks`/`deliriumBlocks`/
`mentorBlocks` + `pendingMulligans`, więc żadna legalna oferta nie znika), a w
execute jest DOKŁADNIE 64 bramek resolve-only → 1:1. Strażnik źródła (test E):
dokładnie 2 `if (optionalActionsOpen) {`, zero `if (hasPriority) {`, zero
`!state.pending*` w bramce pasa — czwartej kopii nie będzie.

**Rykoszety, każdy z atrybucją:** golden-master ruszyła JEDNA partia
(`ravnica|innistrad-wu@1000`, dwa wpisy śladu DEC #238/#239 — znika
nielegalna oferta face-up; decyzje i scoreSum bez zmian — zmienił się zbiór
opcji, nie wycena) oraz pin M293/11 (63→62 wystąpień `fertile_thicket`:
`!state.pendingFertileThicket` wypadł z listy pasa — dług NIE spłacony,
aktualizacja w §18.5 audytu PR92, MILESTONES i backlogu zgodnie z komentarzem
pinu). Lekcja uboczna: equality-pin licznika to nie biurokracja — sam wskazał
miejsce, w którym reguła przesiadła się między plikami.


## L133 (2026-09-06) — przypadek: Detektor narzędzia nie może dublować scrapingu tekstu: strukturalny sygnał jest tańszy i nie milczy

**Przypadek:** HANDOFF 2026-09-05e zgłaszał „pozorne timeouty" Żywego Testera
(final-fantasy s41, worek-legend×theros s61, 90 s). W `run-game.mjs` koniec
partii był wykrywany DWA RAZY przez osobne regexy od tekstu `#turn-indicator`:
raz w gałęzi `res === 'none'` (z poprawką M209), raz w gałęzi „akcja się
udała" — drugi nie miał odpowiednika i tam, gdzie wskaźnik nie nosił żadnego z
wyrazów, pętla deptała do LIMITU KROKÓW, raportując zacięcie gry, która już
się skończyła.

**Przyczyna:** L34/L40 (tekst UI jest etykietą, nie kontraktem) + L41 (jedno
źródło dla jednej reguły): sygnał stanu istniał (`state.status !== 'active'`),
ale narzędzie wolało dopasowanie słów, a przy okazji skopiowało dopasowanie.
Kopia dodana później (M209) nie spotkała się z oryginałem.


## L135 (2026-09-06) — przypadek: Nowy KSZTAŁT komendy musi mieć obsługę u każdego konsumenta: silnik → kreator UI → sterownik testera

**Przypadek:** Batch 45 dodał w silniku pozycję celu `optional: true` („up to one
target", B45/9 — wariant z `null` na tej pozycji). Testy silnika zielone, ale kreator
wielocelowy (M207, tryb pozycyjny) żądał nie-null w KAŻDYM slocie, a sterownik testera
parsował tylko intro „zaznacz cele (N)" — partia Żywego Testera stanęła na 5 prób i
throw; z panelu nie dało się zagrać wariantu 1-celowego, a przy zerze kandydatów na
pozycji opcjonalnej w ogóle rzucić czaru (odchybka od Oracle w warstwie prezentacji).

**Przyczyna:** rozszerzenie kształtu oferty (null w `targets[i]`) nie niesie zmiany u
konsumentów — klasa L131 dotyczyła nowego TYPU komendy, tu nowy kształt istniejącego
typu przeszedł przez siatkę testów, bo żadna z warstw nie miała testu na ten kształt.

## L142 (2026-09-14) — sprostowanie atrybucji audytu kosztów (2026-09-14c)

Pierwsza wersja planu, historii, milestone'u M358, handoffu i dwóch commitów
sesji PR #116 opisywała audyt kosztów zdolności jako „zgłoszenie właściciela
z jego własnej gry". Właściciel takiego zgłoszenia nie złożył — to był audyt
wewnętrzny agenta; sfabrykowana była wyłącznie atrybucja. Dwa z czterech
rozjazdów wprowadził agent w batchu 55 (B3 `3edadb3`, B4 `8acdcb2`), dwa są
starsze. Sprostowanie (L142) objęło wszystkie miejsca; audyt PR #116 (P5)
domknął ostatnią resztkę — komunikat asercji w `test/koszty-generyczne-
zdolnosci.test.js:99` („zgłoszenie właściciela: {3}{U}…") i wiersz tabeli
w `docs/PROJECT_HISTORY.md` § 2026-09-14c.

## L143 (2026-09-14) — audyt PR #116: pary cytatów P4/P6 i dwukierunkowość ptaszka (W1)

**P4 — 702.34e → 702.35b:** sweep E3 sesji PR #116 przepisał numery CR
w komentarzach. Dawny 702.34e niósł treść „rzut za madness w rozstrzyganiu
zdolności wyzwalanej — timing ignorowany"; w CR 2026-08-07 madness ma tylko
702.35a–c, a 702.35b mówi o płatności kosztu alternatywnego (601.2b,
601.2f–h). Komentarze w `resources.js`, `spells.js`, `card-data.js` i 4
plikach testów (łącznie 10 miejsc) cytowały więc „timing ignorowany —
CR 702.35b". Naprawa (audyt PR #116, P4): 702.35a + ruling DMU 2023-01-06
(mtg.wiki/page/Madness): „Casting a spell with madness ignores the timing
rules based on the card's type." Strażnik: para {mechanika: /madness/i,
zakazany: /702\.35b/} w `cr-numery-mechanik-straznik.test.js` — weryfikacja
mutacyjna: cofnięta naprawa zapala test.

**P6 — 604.3 jako „liczone przy każdym odczycie":** 11 miejsc (10 w `src/`,
1 w teście) cytowało CR 604.3 przy warunkowych zdolnościach statycznych.
604.3 definiuje characteristic-defining abilities, a 604.3a(5) WYKLUCZA
zdolności, które „set the values … only if certain conditions are met" —
więc zdolność Gearsmith Prodigy CDA nie jest. Właściwy przepis: 611.3a
(mtg.wiki/page/Continuous_effect): „A continuous effect generated by a static
ability isn't „locked in"; it applies at any given moment to whatever its
text indicates." Wyjątek: DOSŁOWNY cytat CR 702.73a (changeling, „See rule
604.3.") jest poprawny i zostaje. Strażnik: para {mechanika:
/przelicza(ne|ny)|liczony przy (każdym )?odczycie/, zakazany: /604\.3/}.

**W1 — dwukierunkowość ptaszka:** E2 PR #116 zbudował wspólną tabelę
czasowników `tools/table-tester/actions.mjs` (pula ruchów, oś 3 detektora),
ale druga strona kontraktu — `OPTION_IGNORABLE_TYPES` w `src/table/render.js`
— nie dostała `warp_card` ani `turn_manifest_face_up`. Skutek: etykiety
„Rzuć za warp:" i „Obróć twarzą do góry:" (manifest) nie miały ptaszka
wyciszenia, choć tabela deklarowała je w osi wyciszalnych. Złapał to detektor
osi 3 w partii worek-legend vs worek-mroczny s=55 (profil greedy). Naprawa
u źródła + regresja `test/choice-ignore.test.js` (W1); dowód end-to-end: ta
sama partia po naprawie — 0 zgłoszeń.

## L19 (2026-09-14f) — dopisek: mulligan to decyzja, nie dana

**Zgłoszenie właściciela:** „Kilka talii podejrzanie często startuje bez
lądów. Powinno to być w proporcji 1:2."

**Pomiar (krok 1 — dane):** `tools/deck-land-ratio.mjs` (nowe narzędzie,
commit 31f51a7): wszystkie 24 talie trzymają regułę 1:2 (M132 — co najmniej
1 ląd na 2 nielandy; udział lądów 33,3–41,7%, limit górny 55%). Symulacja
2000 rozdań na talię przez PRAWDZIWĄ ścieżkę silnika (`setupCardMatch`):
częstość rąk 0-lądowych zgodna z rozkładem hipergeometrycznym (max 3,58% —
talie na progu 33,3%; 1 na ~28 gier) — tasowanie i rozdanie uczciwe.

**Root cause (krok 2 — decyzje):** boty NIGDY nie brały mulligana.
heuristic-bot: `finish(cmd.keep ? 50 : 0)` — keep zawsze; aggro-bot:
pierwszy wariant listy = keep. Ręka 0-lądowa była więc grana do końca,
a w grach z botem wyglądało to jak „talia bez lądów".

**Naprawa (plan 2026-09-14f):**
- silnik: warianty `resolve_mulligan_choice` niosą jawny licznik `mulligans`
  (informacja publiczna — ta sama, którą UI pokazuje graczowi; bot capuje);
- heuristic + aggro: keep ⇔ ≥2 lądy w ręce albo cap 2 mulliganów; przy
  odłożeniu N kart na spód trzymaj lądy (mulligan wzięty z braku many),
  oddawaj najdroższe czary (niskie keep-value);
- random-bot bez zmian (szumowa linia bazowa).

**Weryfikacja:** `test/bot-mulligan.test.js` (11 testów: wyzwalacz 0/1/2
lądów, cap, spód bez lądów, payload licznika, oba boty); golden-master śladu
bota zregenerowany `--write` — diff dokładnie podpisany (scoreSum +10 na
keep: 50→60; jeden mecz z realnym mulliganem: decisions 165→176); benchmark
quick 82,6%→82,9% (555→557/672), aggro bez zmian 30,7%; Żywy Tester
(innistrad-brg vs innistrad-wu, seed 25): „Nieprzyjaciel bierze mulligan
(1) — nowa ręka 7 kart", odłożenie 1 karty na spód, zatrzymanie nowej ręki,
partia gra do końca, detektory 0 zgłoszeń. Suity: 5496/5496 fast, 5506/5506 all.

**Proza z rejestru (kondensacja 2026-09-20e):**

**2026-09-14f (dopisek) — mulligan to DECYZJA, nie dana.** Zgłoszenie „talie
podejrzanie często startują bez lądów": pomiar pokazał talie zgodne z regułą
1:2 (M132) i uczciwe tasowanie, a root cause w polityce BOTA (heuristic/aggro
nigdy nie brały mulligana). Polityka: keep ⇔ ≥2 lądy albo cap 2 mulliganów;
na spód najdroższe czary. Narracja: `docs/LESSONS_PRZYPADKI.md` (L19).
**Reguła:** zgłoszenie „często startuje bez X" mierz NAJPIERW dane (kompozycja,
uczciwość losowania), potem DECYZJE konsumenta — symptom może mieszkać
w polityce kontrolera, nie w talii.

**Objaw:** próbka regresji (1248 meczów) spowolniła ~2×, a modal dla gracza
rósł w setki opcji — po dodaniu wyceny `cast_escape`. Wcześniej warianty Escape
(Sweet Oblivion) nie miały wyceny (0) i bot je pomijał, więc nikt nie czuł, że
`legalEscapeCasts` enumeruje WSZYSTKIE C(n, 4) podzbiory: 10 kart w grobie =
210 podzbiorów × 2 cele = 420 wariantów na okno.

## L144 (2026-09-15) — znalezisko A: Cathartic Reunion przy 2 kartach bez modala

**Zgłoszenie:** „Mam dokładnie 2 karty i mam wyrzucić 2 karty — po co modal?"
Silnik kolejkował `pendingDiscardChoice` ZAWSZE, gdy były karty (13 miejsc
w 4 plikach), więc UI otwierało wybór bez wyboru. Naprawa generyczna, nie pod
kartę: jeden predykat `shouldAutoDiscard` (brak allowDecline + kandydaci ==
wymaganym) i jeden wykonawca `discardCardsForced` w `effects.js` (jedyny moduł
bez cykli importów dla 4 konsumentów) — resolver ręczny używa tego samego
helpera (L41), więc rozjazd wykonania jest niemożliwy z konstrukcji.

**Dwie pułapki:** (1) efekt auto MUSI zwrócić „kontynuuj", nie „zawieś"
(L138) — `return true` bez pending zatrzaskuje czar na stosie; (2) madness
z auto-discarda nie ma synchronicznej promocji (ta żyje w resolverze), więc
dopina ją hook w `accepted()`: kolejka + brak otwartych decyzji → promocja
w tej samej komendzie; na ścieżce ręcznej no-op (decyzja już otwarta).
Dowód tożsamości stanowej: pełne ślady golden-mastera old/new — 5/6 partii
bit w bit, w szóstej dokładnie jeden wpis mniej (wymuszony discard z jedyną
alternatywą concede), downstream identyczny. Poboczny połów: audyt kontraktów
zdarzeń wyłapał brak `count` w gałęzi decline-0 (wcześniej 1/2 emiterów, pod
progiem 0,6 — dziura L112); fix: jawne `count: 0`.

## L145 (2026-09-16) — przypadek: Station z usuniętym stworem dawała 0 zamiast LKI

**Zgłoszenie:** łowy Srebra M360/B4 — Station (Wedgelight Rammer) po Shocku
w zatapniętego sierżanta nie kładła NIC (wczesny `return` z komentarzem
„CR 608.2b: jeśli cel nie jest już legalny"). Błąd w komentarzu: stwór
tapowany kosztem nie jest celem (tekst bez „target"), więc 608.2b nie
fizzluje — EOE Release Notes wprost: „If that creature isn't on the
battlefield at that time, use its power as it last existed on the
battlefield." Naprawa wzorcem z silnika: snapshot mocy efektywnej w chwili
kosztu (`stationTappedPower` na wpisie stosu, jak `sacrificedToughness`),
rozstrzygnięcie bierze żywą moc albo snapshot. Trzy testy, bo fix ma dwie
gałęzie: LKI (2 po Shocku), żywa moc (2 bez odpowiedzi) i pompa
w odpowiedzi (5 — snapshot przy koszcie NIE może zabić żywego odczytu).

## L150 (2026-09-19) — przypadek: Dawntreader Elk poświęcany po ląd przy 4 kartach biblioteki

**Zgłoszenie właściciela (C):** „bot poświęca Dawntreader Elk (traci stwora), żeby wyciągnąć ląd, gdy w bibliotece zostały 4 karty (→3), będąc o krok od przegranej. Wycena musi się zmienić.”

**Odtworzenie:** scena `createGameState` + `dawntreader-elk` i `basic-forest` na polu p1, 4× `basic-mountain` w bibliotece, `jumpToStep(state.turn,'main','p1')`, mana {G}; `createHeuristicBot({seed:42}).chooseCommand(playerView(state,'p1'), {})` → `activate_ability:elk` zarówno przy 4, jak i przy 25 kartach (identyczna decyzja w obu scenach).

**Przyczyna:** bot karał ubytek własnej biblioteki tylko przez `paymentLibraryLoss` (mielące tapnięcia płatności) i `LIBRARY_DRAIN_EFFECTS` (mill/draw). Tutor (`search_library_to_battlefield`, effects.js → `queueSearchChoice`) nie był wyceniany nigdzie: aktywacja niosła ~2 pkt wartości efektu i wygrywała z passem niezależnie od stanu biblioteki.

**Naprawa:** `LIBRARY_SEARCH_EFFECTS` (typy z deskryptora: search_library_to_hand / _to_battlefield / _to_battlefield_tapped / search_basic_land_morbid) + `searchLibraryLoss(view, cmd)` liczący karty zabrane z własnej biblioteki przez wariant; wynik wchodzi do tej samej drabiny `libraryLossPenalty` co dobrania — dla aktywacji (payment + tutor, suma dróg) i dla rzutów (repeat + payment + tutor, więc także ETB-tutory permanentów, np. Pilgrim's Eye). Granica marginesu: 21 kart aktywuje, 20 już nie (margines 20 kart). Objaw uboczny: pin `batch54` (lethal Exploding Borders przy 1 karcie w bibliotece) mierzył teraz karę cienkiej biblioteki za własny tutor — scena dostała 20 kart tła, asercja letalu bez zmian.

**Przypadek:** Dawntreader Elk — bot poświęcał stwora po ląd, bo kara cienkiej biblioteki widziała tylko mill/draw, a tutor nie był wyceniany nigdzie.

## L151 (2026-09-19) — przypadek: potrójny blok legalny w silniku, nieobecny w ofercie

**Punkt otwarty z poprzedniej sesji:** „kierunek odwrotny oferty bloków (`Math.min(slots, 2)`) — pin przy blokerze o >2 slotach”.

**Pomiar:** scena 3 atakujących (Goblin Piker) i bloker z 3 slotami (licznik +1/+1 + 2× Cenn's Tactician, obaj taktycy zatapnięci — statyka działa niezależnie od tapnięcia) → `blockSlotsFor` = 3, ale `legalBlockerOptions` nie zawierało ANI JEDNEGO przypisania z blokerem użytym 3 razy, a `declareBlockers` (i `blockAssignmentViolation`) potrójny blok PRZYJMUJE. Oferta była więc niekompletna: człowiek w panelu bloków i bot nie mogli zadeklarować legalnego ruchu.

**Przyczyna i naprawa:** liczba przebiegów blokera w enumeracji = `Math.min(slots, 2)` (obcięcie „na wygodę”) → `Math.min(slots, attackers.length)` (granica legalności). Przy okazji: enumeracja z powtórzeniami tworzyła to samo przypisanie wieloma ścieżkami (kolejność atakujących) i rosła do 34 opcji przy capie 32 — dodany klucz kanoniczny + `slice(0, cap)`.

**Piny (oba kierunki):** potrójny blok jest w ofercie i przechodzi `declareBlockers`; KAŻDA opcja oferty przechodzi walidację; bloker o 1 slocie bez podwójnego bloku; brak duplikatów i cap. Mutacje M23/M24 → 1 RED każda.

**Przypadek:** bloker o 3 slotach nie dostawał w ofercie potrójnego bloku, choć `declareBlockers` go przyjmuje.

## L152 (2026-09-19) — przypadek: literalny „\n” w danych proweniencji i wyjątek, który to ukrywał

**Polowanie inną ścieżką niż poprzednia sesja:** pełny diff `oracleText` katalogu z `docs/cards/scryfall-*.json` po wszystkich 480 kartach ze snapshotem (poprzednie audyty czytały diff ostatniego PR-a, nie dane).

**Wynik:** 20 wpisów katalogu (m.in. instant-ramen, crew-captain, consume-spirit, moonlit-meditation, village-bell-ringer) i 7 plików snapshotu (altar-of-the-goyf, consume-spirit, crew-captain, gurmag-drowner, inspiring-bard, instant-ramen, seismic-monstrosaur) miało w polu Oracle literalny backslash+n zamiast nowej linii. Konsekwencja praktyczna: strażnik kosztów aktywacji (`test/ability-cost-pips.test.js`) nosił jawny wyjątek „znalezisko S-1” i po cichu pomijał zdolność `strandwalker` („przy literalnym 
 Oracle karty jest jedną linią, więc karta bez ani jednego nagłówka nie daje punktu odniesienia”).

**Naprawa danych + koniec wyjątku:** prawdziwe nowe linie w katalogu i snapshotach; strażnik `test/oracle-bez-literalnego-backslash-n.test.js` pilnuje obu stron (plus zgodność katalog==snapshot dla dotkniętych kart i dla DFC Lodestone Needle) i ma bramkę degeneracji (minimum sprawdzonych rekordów); `skippedEscapedText` w strażniku kosztów musi być 0 — `strandwalker` wrócił do audytu. Świadomie NIE naprawiane (sklasyfikowane): 8 różnic w tekście przypomnienia (CR 207.2 — to nie tekst reguły) i karta przygodowa `gray-slaad`, gdzie katalog celowo składa przednią twarz z linią przygody.

**Mutacje:** M25 (przywrócenie literalnego „\n” w katalogu) → 2 RED, M26 (w 7 snapshotach) → 2 RED.

**Przypadek:** pełny diff katalog↔snapshot wykrył literalne „\n” w `oracleText` 20 wpisów i w 7 plikach `docs/cards/*.json`.

## L153 (2026-09-19) — przypadek: tapnięcie przez ATAK nie odpalało „becomes tapped"

**Zgłoszenie z etapu B5 (Annie Flash, the Veteran):** „Whenever this creature becomes tapped, exile the top two cards…" nie odpalało, gdy Annie tapowała się ATAKIEM (działało tylko przy tapnięciu zdolnością/efektem).

**Pomiar:** scena `setupCardMatch` + `moveObjectDirectly` — `declare_attackers` tapował atakującego, `object_tapped` był w `state.events`, ale `processTriggers` w `accepted()` widzi wyłącznie zdarzenia zwrócone przez komendę. `combat.declareAttackers` wołał `tapObject(state, id, playerId)` bez kolektora, więc tapnięcie z ataku w skanie nie istniało — trigger był martwy dla całej rodziny „becomes tapped" (Nanoform Sentinel od M360 też).

**Naprawa:** `tapObject(state, objectId, playerId, events = null)` — gdy kolektor podany, zdarzenie ląduje w OBU miejscach (`state.events` i kolektorze); `declareAttackers({ pushToState, events })` przekazuje kolektor z `game-state.js`, a komenda zwraca `[...tapEvents, e]`. Wzorzec jest ten sam co M114 (tap lądu na manę) i M117 (regeneracja): zdarzenie wywołane wewnątrz komendy MUSI wrócić z komendą, inaczej skan triggerów go nie zobaczy.

**Pin:** `test/real-cards-batch57.test.js` (B5) — atak Annie wygania dokładnie dwie wierzchnie karty i pozwala zagrać land dopiero w main; mutacja (cofnięcie kolektora) → 1 RED. Dodatkowo `test/m257r5b-awaken-sleeper.test.js` pilnuje tapnięcia zdolnością.

## L154 (2026-09-19) — przypadek: odmowa bez skutku (Baral and Kari Zev)

**Etapy B6a/B6b (karta 88 TDC):** „Whenever you cast your first instant or sorcery spell each turn, you may cast a spell with lesser mana value that shares a card type with it from your hand without paying its mana cost. If you don't, create First Mate Ragavan, a legendary 2/1 red Monkey Pirate creature token. It gains haste until end of turn."

**Objaw etapu B6a:** decyzja `resolve_hand_free_cast` istniała, ale rezygnacja była pustym ruchem — w wycenie bota `cmd.decline → 4` pkt, więc bot zawsze brał pierwszą ofertę rzutu (nawet gdy w ręce leżał marginalny instant), a przycisk w panelu mówił tylko „Zrezygnuj (nie rzucam darmowego czaru)". Gracz nie miał jak się dowiedzieć, że odmowa daje 2/1 z pośpiechem.

**Naprawa (B6b):** deskryptor `elseEffect` w danych karty jedzie z decyzją (`pendingHandFreeCast`), a `resolve_hand_free_cast{decline}` wykonuje go ze stubem źródła (LKI — źródło mogło już opuścić pole bitwy, CR 603.10). JEDEN predykat `elseEffectSummary` (tokens.js) redukuje deskryptor do postaci widokowej i karmi: widok gracza (`pendingHandFreeCast.alternative`), zdarzenia `hand_free_cast_required`/`_resolved`, etykietę przycisku w `render.js`, komunikat logu w `session.js` i wycenę bota (odmowa = wartość generycznego `create_token`, ta sama skala 12 pkt, więc nadal przegrywa z darmowym czarem za 45, ale ma z czym konkurować).

**Druga połowa reguły (automat):** gdy `handFreeCastOffers` jest PUSTE (pusta ręka / brak czaru o mniejszej MV i wspólnym typie), jedynym legalnym wyborem jest rezygnacja — więc `pruneDeadPendingDecisions` domyka decyzję sam, wykonuje `elseEffect` i emituje `hand_free_cast_resolved{declined: true, noCandidates: true}`. Gracz nie dostaje modala z jednym przyciskiem, a token i tak powstaje (zasada właściciela: wybory bez alternatywy są automatyczne).

**Piny:** `test/real-cards-batch57.test.js` — token 2/1 Legendary Monkey Pirate z `keywordGrants: ['haste']`, który realnie atakuje w turze wejścia; brak kandydatów = auto-domknięcie bez komendy w panelu; pusta ręka; rzut zabiera gałąź „If you don't"; panel i log nazywają skutek odmowy. Mutacja (cofnięcie `elseEffect` + auto-domknięcia) → 3 RED.

## L155 (2026-09-20) — przypadek: bot oddawał gardę przy 2 życiach

**Zgłoszenie z partii:** „Bot ma 2 życia i jedną kreaturę 2/2 na stole. Ja też mam jedną 2/2, ale mam 18 życia. Bot atakuje, przepuszczam, dostaję 2, potem dobijam bota. To bez sensu działanie bota. Nie powinien się odsłaniać mając tak mało życia."

**Pomiar:** `declare_attackers` wyceniał atak per-stwór (gałąź wymiany → `power - 1`) i dokładał premię za wyścig, gdy `enemyBoardPower(view) >= myLife(view)` — premia +8 (a przy życiu ≤ 2 nawet +20) przewyższała wszystkie kary za oddanie blokera, więc 2/2 atakujący 2/2 przy moich 2 życiach dostawał wynik dodatni. Kary „co się stanie w następnej turze, gdy atakujący są tapnięci" nie liczył nikt.

**Naprawa:** model gardy po deskryptorach (ADR 0002): `guardToughness(declared)` to suma wytrzymałości moich niezatapniętych, niezadeklarowanych blokerów (`cantBlock`/`detained` poza rachunkiem), a `enemyCrackbackPower(view)` to moc wrogich stworów mogących zaatakować w następnej turze (tapnięte liczą się — w turze wroga się odtapiają). `throwsGuard` = atak NIE wygrywa teraz (`winsNow`: przebicie ≥ życie wroga albo wygrana trucizną), kontratak w ogóle grozi (`crackbackPower > 0`), a przeżycie przed atakiem istniało i po ataku znika (`crackbackPower − guardToughness` przestaje być mniejsze od mojego życia). Wtedy premia za wyścig jest POMIJANA (L3 — kara musi być liczona razem z premią, nie obok niej) i wchodzi `score -= P.crackbackPenalty` (12).

**Wyjątek zmierzony w pinie:** atak LETALNY na stole (suma mocy ≥ życie wroga) zmusza wroga do blokowania — blokery z wytrzymałością ≤ najmocniejszy atak giną, więc ich moc znika z kontrataku (`forcedBlockLoss`, absorbowanie od najtańszego). Bez tego strażnik fałszywie karał atak, który właśnie kończy grę (pin E/2b).

**Kolizja z pinem D/3:** ten sam atak 3/1 za 3/3 przy 3 życiach jest teraz poprawnie karany (wróg może NIE blokować i dobić kontrą), więc `test/zgloszenie-d-jalowy-atak-w-gang.test.js` mierzy granicę klasyfikacji „jałowego ataku" przy 12 życiach — scenariusz crackbacku ma własny pin.

**Piny:** `test/zgloszenie-e-oddana-garda.test.js` — 6 przypadków (scenariusz właściciela; atak letalny zostaje; wymuszony blok oddaje gardę; atakujący z lataniem; wymiana przy pełnym życiu; dwa 2/2 — jeden zostaje w domu). RED: stash `heuristic-bot.js` + `heuristic-params.js` → 5/1.

**Przypadek:** bot z 2 życia atakował 2/2 w 2/2 (zgłoszenie właściciela).

## L156 (2026-09-20) — przypadek: trzy warstwy zgłoszenia (F–I)

**Zgłoszenia z partii** (druga paczka uwag tego samego dnia, PR #130):

- **F** — „sekcja Deck Builder jest martwa; nie używam jej i nie będę — zakomentuj ją w aplikacji, tak, żeby nie pokazywała się w ogóle”.
- **G** — „Canonized in Blood (koszt «CB» = 2 many): kreator many kazał mi tapnąć 4 lądy”.
- **H** — „Guidestone Compass Explore — modal «Wybierz: Explore — co z odsłoniętą kartą?» ma wymienić i podlinkować odsłoniętą kartę; teraz trzeba jej szukać w logu”.
- **I** — „Geological Appraiser ETB Discover 3: cała biblioteka przejrzana, brak trafienia; karty wróciły, ale «Rozgrywka»/log nie mówią, że biblioteka się wyczerpała, że nie było trafienia ani że karty wróciły na spód w losowej kolejności”.

**G — pomiar przed naprawą.** Silnik był czysty: koszt `{1}{B}` (`mana-costs-data.js`), `effectiveSpellManaCost` = 2, deskryptor `{costStr: '{1}{B}', totalNeeded: 2, requirements: [['B']]}`, a `wizardProgress` po tapnięciu Bagna i dowolnego lądu dawał `done: true`. Cztery niezależne próby (oferta, deskryptor, surowy `tap_for_mana` ×4, rzut z pustą pulą) nie reprodukowały „4 lądów” — wada była w WARSTWIE PROWADZENIA: lista źródeł szła porządkiem stołu, a po zebraniu sumy kreator dalej proponował lądy BEZ brakującego koloru. Gracz tapujący „po kolei z góry” (Wyspa, Góra, Las, Bagno) potrzebował 4 tapnięć: dwa pierwsze zaspokajały sumę, trzecie (Las) nic nie wnosiło, dopiero czwarte pokrywało `{B}`.

**G — naprawa.** `guideManaSources(sources, missingColors, totalMet)`: sort stabilny „źródła brakującego koloru pierwsze” + filtr „po zebranej sumie zostają tylko źródła dające brakujący kolor” (nadmiarowe źródło dodałoby manę, której płatność już nie potrzebuje). `wizardProgress` dokłada `missingColors` i `coversMissing` per źródło, a render pokazuje „— pokrywa {B}” i — gdy nie ma czym pokryć koloru przy zebranej sumie — mówi wprost „Żadne dostępne źródło nie daje B — Anuluj płatność”. Świadomie NIE auto-tapnięto wymuszonego źródła: płatność jest jawną decyzją gracza o zasobach (CR 601.2h), kreator prowadzi kolejnością i zakresem.

**H — pomiar.** Decyzja Explore idzie przez wspólny `renderChoiceRequest` (odpowiedź dla właściciela: TAK, to uniwersalny kreator wyboru), ale komenda `resolve_explore_choice` ma dwa warianty (wierzch/grób) bez żadnego identyfikatora karty, a odsłonięta karta siedziała w `state.pendingExplore` i nie była wystawiana w widoku. Tytuł modala spadał do deskryptora typu: „Wybierz: Explore — co z odsłoniętą kartą?”.

**H — naprawa.** `pendingExplore` niesie `sourceCardId` (źródło eksploracji to publiczny permanent — wzorzec M162/C, M163/A, M240/K), `playerView` wystawia `{ sourceCardId, cardId }` właścicielowi decyzji, `choiceSourceTitle` ma gałąź `resolve_explore_choice` („Guidestone Compass — Explore: Fathom Fleet Cutthroat na wierzchu biblioteki”), a `previewCardIdOfOption(option, resolveCardId, view)` bierze kartę z oczekującej decyzji, gdy komenda jej nie niesie — oba warianty dostają wspólny przycisk „🔍 Podgląd karty” (pełnoekranowa ilustracja).

**I — pomiar.** `discover_resolved` przy braku trafienia niosło wyłącznie `found: false` (bez liczby odsłoniętych kart i bez informacji, czy biblioteka się wyczerpała), a warstwa tekstu w `session.js` mapowała je na `null` — wpis CICHY. Dodatkowo typ zdarzenia nie przechodził bramki logu gracza poza oknem stosu, więc nawet poprawiony tekst mógł nie dotrzeć do „Rozgrywki”.

**I — naprawa.** Trzy warstwy: (1) FAKTY — `effects.js` dokłada `revealedCardIds`, `bottomCount` i `libraryExhausted` (brak trafienia), a `game-state.js` `bottomCount` (trafienie, „reszta na spód w losowej kolejności”, CR 701.53); (2) TEKST — brak trafienia opisywany wprost („nie znajduje karty dla discover (3) — biblioteka się wyczerpała (przejrzano N kart); odsłonięte karty (N) na spód biblioteki w losowej kolejności”); (3) BRAMKA — `discover_started`/`discover_resolved` w `BOT_RESOLUTION_EVENTS` i `HUMAN_DIGEST_EVENTS`.

**F — naprawa.** Panel `#deck-builder` w bloku komentarza HTML (markup zachowany → odwracalność; wewnętrzne komentarze HTML mają myślniki zamienione na encje, żeby `--` nie zamknął komentarza zewnętrznego), import i oba montaże `mountDeckBuilder` zakomentowane, moduły i ADR 0012 bez zmian, biblioteka talii własnych (IndexedDB → selecty) działa dalej. Bundle: 64 → 59 modułów.

**Piny:** `test/zgloszenie-f-kreator-talii-wylaczony.test.js` (3), `test/zgloszenie-g-kreator-many-brakujacy-kolor.test.js` (4) + end-to-end `test/table-ui.test.js` (talia „g-canonized”: gracz tapuje ZAWSZE pierwszy wiersz kreatora; RED 3 tapnięcia przy koszcie 2), `test/zgloszenie-h-explore-nazwa-karty.test.js` (3), `test/zgloszenie-i-discover-brak-trafienia.test.js` (4). Wszystkie czerwone przed poprawką (0/3, 0/4+RED taps, 0/3, 0/4).

**Wniosek dla procesu:** zgłoszenie „kreator/X kazał zrobić coś sprzecznego z regułą” mierzymy warstwami od silnika w górę (koszt → oferta → deskryptor → postęp → render), a naprawę pinujemy na warstwie, która realnie zawiodła — inaczej „fix w silniku” przechodzi zielono, a gracz dalej tapie cztery lądy.

## L157 (2026-09-20) — przypadek: log tapnięć na manę (paczka J)

**Zgłoszenie z partii** (trzecia paczka uwag tego samego dnia, PR #130):
„Chciałbym w sekcji «Log partii» widzieć dodatkowo każdy tapnięty na manę permanent. To nam ułatwi debugowanie błędów — będzie widać co i kiedy zostało tapnięte”.

**Pomiar przed naprawą.** Silnik od dawna niesie komplet danych, ale w logu stołu nie było po nich ŚLADU: `object_tapped` mapuje się na `null` w tekstach zdarzeń (log pokazuje tylko ruchy istotne), a `mana_produced` (`resources.js`: `{ playerId, source: objectId, amount, colors, grantMana }`) chodzi wyłącznie przez szum `TURN_NOISE`/`MAIN_LOG_NOISE` do bufora „Rozgrywki” dla bota. Sonda na pełnej partii (talia `ixalan` vs `warhammer-ubr`) potwierdziła: dziesięć produkcji many Nieprzyjaciela, ZERO wpisów w `logEntries()`.

**Decyzja o zdarzeniu.** Opisujemy PRODUKCJĘ many, nie samo tapnięcie: `object_tapped` nie wie ani ile many powstało, ani jakiej — a bez tego wpis nie odpowiada na pytanie „co zapłacił”. `mana_produced` niesie źródło (obiekt na polu bitwy, więc działa też dla stwora-źródła many, artefaktu i Skarbu) oraz kolory. Wpis dotyczy więc dokładnie tego, czego szukał właściciel.

**Naprawa.** (1) Czysta, eksportowana `manaSourceLogText(e, { nameOfObject, who })` — jedno miejsce z regułą tekstu: „Ty tapujesz na manę: Wyspa → {U}” (druga osoba: „tapuje”), symbole w liczbie `max(amount, colors.length)` („{C}{C}{C}” dla trzech bezbarwnych, powtórzenia przy dwóch jednostkach jednego koloru), `null` gdy zdarzenie nie jest produkcją, brak nazwy źródła albo nazwa to `?` (wpis bez wiedzy byłby szumem). (2) Wrapper `logManaSource(e)` w sesji woła `sessionLog('tap', …)` po nagłówku fazy — w OBU gałęziach `MAIN_LOG_NOISE` (strumień auto i pętla bota), jedno źródło reguły dla obu. (3) UI: `.log-tap` w `index.html` (wyciszony kolor — wpis debugowy, nie narracja).

**Granice (świadome).** Wpis NIE wchodzi do modala „Rozgrywka” (`botMoves`) ani do zapisu tur dla AI (`turnHistory`) — decyzja właściciela z 2026-08-02 (modal nie pokazuje tapowania many) zostaje w mocy; miejscem na debug jest „Log partii”, który czyta ten sam strumień. Pin 3 strażnika pilnuje obu granic maszynowo.

**Pułapka zasięgu (RED w trakcie prac).** Pierwsza wersja wrappera wołała `whoN(e.playerId)` — a `whoN` istnieje wyłącznie w closures deskryptorów zdarzeń (`session.js`), nie w closures sesji. Test czerwienił się na `RuntimeError: whoN is not defined` (1/3). Naprawa: `who()` z zasięgu sesji (ta sama mapa `PLAYER_NAMES`, której domyślnie używa `sessionLog`). Wniosek: nazwa pomocnika „obecna w pliku” nie znaczy „widoczna w moim zasięgu” — nowy konsument sprawdza SWÓJ closure.

**Kolejność weryfikacji (RED → GREEN).** Odłożenie `src` (stash) → strażnik czerwony (brak eksportu), po przywróceniu 3/3. Sonda pełnej partii po naprawie: 10 wpisów `kind: 'tap'` w 3 turach, „Nieprzyjaciel tapuje na manę: Mountain #1 → {R}”, `botMoves` i `turnHistory` bez ani jednego „na manę”. Bramy: `node tools/run-tests.mjs all` **6025/6025** (6022 + 3 nowe piny).

**Piny:** e2e w `test/table-ui.test.js` (ten sam scenariusz co pin G, talia „g-canonized”): po zapłacie log stołu ma wiersz `log-tap` z „Swamp → B” (symbole many to ikony), pole „Log partii” niesie pełny zapis z symbolami, a zapis tur dla AI jest czysty — i `test/zgloszenie-j-tapniecia-many-w-logu.test.js` — 3 przypadki: (1) reguła `manaSourceLogText` (jedna jednostka, druga osoba, trzy bezbarwne, dwie tego samego koloru, `null` dla obcych zdarzeń i bez nazwy); (2) realne `tap_for_mana` na stole dokłada wpis `kind: 'tap'` z nazwą i kolorem, a „Log partii” (`logTextAll`) go pokazuje; (3) wpis NIE trafia do `botMoves` ani `turnHistory`.

**Wniosek dla procesu:** zgłoszenie „chcę dodatkowo widzieć X” to zamówienie na DWIE rzeczy naraz — treść wpisu (dobierz zdarzenie, które niesie pytanie gracza, a nie pierwsze z brzegu o podobnej nazwie) i jego granicę (gdzie wpis ma NIE trafić). Jedno i drugie jest pinowalne, więc obie strony lądują w strażniku.

**Korekta po uwadze właściciela (2026-09-20d).** Pierwsza wersja paczki J dołożyła wpisom własny rodzaj (`tap`) i wyciszony kolor (`.log-tap`), a paczka C — pole tekstowe z logiem (`<pre id="log-text">`) obok listy. Właściciel odrzucił jedno i drugie: „W sekcji «Log partii» nie ma i ma nie być żadnych dwóch streamów… Miałeś tylko w zleceniu C dodać możliwość kopiowania tego loga (albo określonej tury) do clipboardu. Plus zmiana chronologii… Tu nie ma i ma nie być żadnych kolorów. Ma zostać dokładnie tak samo jak było”. Naprawa: wpis loguje się zwykłym rodzajem `event` (jak „Zagrywasz Forest”), własny kolor zniknął, a z sekcji „Log partii” usunięto nadmiarowe pole tekstowe razem z jego stylem — zostaje JEDNA lista logu (z podlinkowanymi nazwami kart) + select zakresu + dwa przyciski kopiowania. Strażnik `test/zgloszenie-c-log-partii-tury.test.js` dostał pin struktury sekcji (żadnego `log-text`, żadnego własnego koloru wpisów), a test J — pin rodzaju wpisu. Bramy: 6026/6026.

**Uwaga o opisie dla właściciela.** W raporcie napisałem „na stole symbole many renderują się jako ikony, a w polu «Log partii» jest pełny zapis z symbolami” — to było mylące („stół” to ta sama lista logu w tej samej sekcji, a „pole” to mój nadmiarowy element). Wniosek: raport opisuje ELEMENTY UI nazwami z ekranu właściciela, nie skrótami z kodu.


### Brzmienie reguły i strażnika przed skrótem (2026-10-21)

**Przypadek:** „w «Log partii» chcę widzieć DODATKOWO każdy permanent tapnięty
na manę (co i kiedy) — to ułatwi debugowanie”.

**Reguła:** (1) do logu bierz zdarzenie, które niesie pytanie gracza:
`mana_produced` (źródło + kolory + kto) mówi „co i kiedy”, `object_tapped` nie
mówi nic; (2) „dodatkowo” nie znaczy „wszędzie” — wpis idzie do logu stołu
(czyta go „Log partii”), a granicę (brak wpisu w modalu „Rozgrywka” i w zapisie
tur dla AI — decyzja właściciela 2026-08-02) pinuj testem; (3) pomocnik istnieje
tylko w SWOIM closure: `whoN` z deskryptora zdarzeń nie jest widoczny w zasięgu
sesji — wołaj `who()` z tego samego zakresu; (4) zlecenie „dodaj wpis do logu”
nie jest zgodą na dodatki obok: wpis dostaje zwykły rodzaj (bez własnego
koloru), a sekcji nie przybywa drugie pole — właściciel odrzucił oba
(2026-09-20d).

**Strażnik:** `test/zgloszenie-j-tapniecia-many-w-logu.test.js` — 3 piny
(reguła; wpis w logu; granice), przed poprawką plik czerwony.
→ narracja: `docs/LESSONS_PRZYPADKI.md` (L157)

## L158 (2026-09-20) — Menu opcji to nie pula możliwości gracza

**Objaw:** audyt PR #130 §6 zapisał `legalBlockerOptions` ponad cap-em jako
„zbiór blokerów jest poprawny, ale niekoniecznie najlepszy z możliwych" i
zostawił bez naprawy („cap tnie OPCJE, nie użycia", L151). Właściciel:
„Czemu świadomie nie naprawiane? Błędy powinny być natychmiast naprawiane".
Pomiar pokazał, że zapis był za optymistyczny: na planszy 6 atakujących ×
6 blokerów (zwykła późna tura) suma ofert traciła 5 legalnych par
(atakujący, bloker), 8×8 → 33, 10×10 → 69. Wizard bloków rysował wiersze
z sumy ofert i sam budował komendę z ptaszków, więc para bez wiersza była
dla człowieka nieosiągalna — mimo że `declareBlockers` by ją przyjął.

**Przyczyna:** dwa różne pojęcia sklejone w jedno. Menu szybkich przypisań
(`legalBlockerOptions`, ograniczone `COMBAT_OPTION_CAP` = 32 dla czytelności
listy) było JEDYNYM nośnikiem wiedzy o tym, kto może blokować kogo. Gdy jeden
artefakt pełni dwie role (lista do klikania + definicja możliwości), limit
pierwszej roli po cichu staje się limitem drugiej.

**Naprawa:** `blockCandidatePool(state, playerId)` — pełna pula per atakujący,
liczona wprost z reguł (bez enumeracji, więc bez wykładnika i bez capu),
legalnością z TEGO SAMEGO predykatu co walidacja (`blockAssignmentViolation`,
M387/L41). Widok niesie ją jako `blockCandidates` (tylko broniącemu, tylko
w kroku deklaracji bloków, przy pustym stosie — warunki lustrzane wobec
`legalCommands`), a `renderCombatWizard` rysuje wiersze z puli uzupełnionej
ofertami. Menu zostaje skrótem.

**Warianty tej samej klasy w tej sesji:**
- (3) jednorazowy pomiar bez strażnika: skan znaków niełacińskich wykonany
  2026-09-20c wyszedł czysto, ale nie zostawił pinu — przy ponownym pomiarze
  tego samego dnia było 15 znaków w 13 plikach: cyrylica wklejona w polskie
  słowa („stwory" z U+044B, „Wardem" z U+0435/U+043D, „wybierane" z
  U+043E/U+0431, „kontrakt" z U+043A–U+0442, „slucha" z U+0430, „luki"
  z U+0456) — grep po haśle przestawał działać. Naprawa: stały strażnik
  `test/e5-znaki-nielacinskie-w-zrodlach.test.js` z jawnymi wyjątkami
  (ratchet w obie strony) i dowodem, że detektor DZIAŁA (pliki w katalogu
  tymczasowym), bo samo „repo czyste" nie dowodzi niczego.
- (4) lustro cudzej kaskady: `modeFollowUpPlanOf` kopiowało cztery z
  jedenastu planów `main.js` i w INNEJ kolejności (multi przed window, choć
  M300/1 wymaga odwrotnie). Wołały je wyłącznie testy, więc zielone piny
  opisywały ścieżkę, którą gracz nigdy nie idzie. Naprawa: kopia usunięta,
  testy M2/2–M2/4 pinują funkcje produkcji.
- Dziura w pinie zamiast odmowy: D/4 pilnował pipów zdolności tylko kart
  BEZKOLOROWYCH (`continue` dla kolorowych), więc „pipy kart kolorowych"
  nie były świadomą rezygnacją, tylko niezmierzoną klasą. D/5 domyka
  niezmiennik i pokazuje 2 nazwane, mechanicznie usprawiedliwione wyjątki
  (Mournful Zombie, Dragonbroods' Relic).

**Reguła pracy:** wpis „nie naprawiamy świadomie" wymaga (a) pomiaru,
(b) powodu z reguły CR albo kosztu, (c) pinu, który pilnuje, że stan się nie
pogorszy. Bez tych trzech to jest po prostu nieznaleziony błąd.

**Przypadek:** `legalBlockerOptions` ponad `COMBAT_OPTION_CAP` kończy się
`slice(0, cap)`, a wizard bloków brał kandydatów z SUMY OFERT — 6×6 traciło
5 legalnych par (atakujący, bloker), 10×10 — 69 (CR 509.1b).

## L112 (2026-09-01) — przypadek (proza z rejestru, dodana 2026-09-20e)

**Proza z rejestru (kondensacja 2026-09-20e):**

Rygor, bez którego narzędzie szkodzi: trafienie weryfikuj wobec KONSUMENTA (grep
pola w `session.js`, `triggers.js`) — z 36 kandydatów realne były 2; lista
wyjątków JAWNA i z POWODEM; analizator jest produktem (fałszywy alarm poprawiaj w
TEŚCIE, nie w kodzie).

**Proza z rejestru (kondensacja 2026-10-04o):**
M273 (platyna, ADR 0027). 10 z 25 błędów czterech odznak to JEDEN wzorzec
([L107]): ścieżka omija choke point albo gubi pole zdarzenia oczekiwane przez
konsumenta. Emitera bez `toZone` (#20) przeoczyłem wzrokiem — znalazł go skan.

## L121 (2026-09-02) — przypadek (proza z rejestru, dodana 2026-09-20e)

**Strażnik (pełna treść z rejestru, kondensacja 2026-09-20e):**

`test/uwagi-tura9-bot-rowne-ciala-equip.test.js` (T9/5 i T9/6 — obie
strony, T9/3 — antysymetria na 40 parach, T9/8 — jedno miejsce definicji wagi).

Pytanie kontrolne właściciela pokazało drugą stronę
tego samego kodu: Wooden Stake leżał na 3/2 z defenderem, obok stał 3/2, który umie
atakować, a ładunek liczony od samej pompy był na obu identyczny — drabina kazała
stać i sprzęt zakotwiczał się na stworze, który nigdy nie zaatakuje. Żaden gracz
tego nie zgłosi: błąd objawia się ciszą (brak poprawki), nie kaszanem.

## L115 (2026-09-02) — przypadek

**Objaw:** tryb grupowania rozpoznawało się w silniku po NAZWIE zdarzenia, a
`combat_damage_to_you` scalało się po graczu → druga instancja tej samej zdolności
przepadała (Contested Game Ball ×2, CR 603.3).
**Przyczyna:** rozjazd z CR 603.2 (zdarzenie scala się w jedno) i CR 603.3 (każda
instancja wyzwala osobno); decyzja właściciela: „engine jest headless,
name-agnostic" (ADR 0002).

## L116 (2026-09-02) — przypadek

**Objaw:** test okna Vaana dał `trigger_resolved: no_result` — wyglądał jak błąd
efektu, a to brak danych w teście.

## L162 (2026-09-21) — przypadek

Kod wyglądał poprawnie (`log-card`, `data-card-id`,
listener), konsola czysta. Dopiero pomiar SKUTKU na artefakcie (jsdom: czy
`#card-fullscreen` ma klasę `active` i `img` w środku) dał `pełny ekran=false`:
`data-card-id` niósł **objectId**, a ścieżka obrazu po objectId dla obiektu
nieobecnego w widocznych strefach gracza (FoW: cudza ręka = `{id, hidden:true}`)
kończy MILCZENIEM.

**Reguły:**
1. Interakcja „nic nie robi, a nie ma wyjątku" to prawie zawsze wczesny
   `return` na warunku widoczności. Sprawdź, czy identyfikator oddany do DOM
   (`data-*`) należy do TEJ SAMEJ przestrzeni nazw, którą rozumie opener
   (objectId kontra cardId) — inaczej klik „działa", a nie ma czego pokazać.
2. Dowód dla warstwy UI bierz z EFEKTU (element/klasa w DOM), nie z tego, że
   handler się wykonał: sonda wołająca tylko callback nie odróżnia „otworzyło"
   od „nic nie zrobiło".
3. Jeśli etykieta wiersza NAZYWA kartę (pełna nazwa z sesji), wolno jej też
   pokazać obraz — podgląd idzie wtedy drogą definicji (cardId). FoW zostaje
   tam, gdzie obiekt jest zakryty i BEZIMIENNY (biblioteka, morf): granicę
   wyznacza jedno miejsce (`hiddenObjectCardId`) z pinem na oba wyjątki.

## L18 (2026-08-16) — przypadek

**Objaw:** sonda zgłosiła Welder Automaton („{3}{R}: 1 obrażenie każdemu
przeciwnikowi") jako „jedyna zmiana to zapłacony koszt" — jedyną różnicą był
spadek życia PRZECIWNIKA, a sonda śledziła wyłącznie życie gracza sondy.

## L2 (2026-08-14) — przypadek

**Objaw:** po naprawie pięciu luk decyzyjnych (M92) pełna macierz (5616
meczów) dała wynik identyczny co do 0,1 pp.
**Przyczyna:** karty z daną mechaniką są w jednej–dwóch taliach na kilkanaście;
poprawka ginie w uśrednieniu.

## L24 (2026-08-16) — przypadek

**Objaw:** czar za 3 many (Hysterical Blindness, −4/−0 stworom przeciwnika)
rozstrzygał się, a log i panel pokazywały tylko „zostaje rozstrzygnięty". To
samo: Turn the Tide, Angel of the Dawn, Jyoti. Gracz nie miał JAK się
dowiedzieć, co zrobiła jego karta.
**Przyczyna:** efekt zapisywał stan bezpośrednio (`state.untilEndOfTurnBuffs`,
`modifyStats` wyciszony jako szum) i nie emitował zdarzenia; testy silnika
sprawdzają SKUTEK w stanie, nie istnienie zdarzenia.

## L39 (2026-08-18) — przypadek

**Objaw:** audyt „czy każda decyzja ma opis w logu" wykazał 177/177 opisanych
zdarzeń i 50/50 obsłużonych komend `resolve_*` — zero usterek. Pokusa: odhaczyć
i iść dalej.
**Przyczyna niepokoju:** kompletności logu nie pilnowało NIC. Zielony stan był
przypadkowy i już dwa razy (M96, M126) przestawał być zielony w najgorszy
sposób: surowym slugiem zdarzenia u gracza, bo `describeGameEvent` ma
`default: return e.type`.

## L4 (2026-08-14) — przypadek

**Objaw:** gracz zostawał na ekranie z jedyną opcją „Poddaj partię"; w logu
`Ruch odrzucony: not_priority` (M90/B).
**Przyczyna:** `session.apply()` czyścił bufor modala i kasował pauzę bota
PRZED `execute()`, „defensywnie" zakładając powodzenie.

## L6 (2026-08-14) — przypadek

**Objaw:** log i modal „Ruch przeciwnika" nie mówiły, który tryb czaru
modalnego wybrał bot: Ruinous Rampage wyglądał identycznie niezależnie od
wyboru (M91/D).
**Przyczyna:** `describeGameEvent` jest czystą funkcją bez dostępu do rejestru
kart (świadomie — testowalna headless). Zdarzenie niosło `modeIndex`, ale nie
nazwę trybu.

## L72 (2026-08-25) — przypadek

**Objaw (M212):** zgłoszenie „bot tapuje własnego blokera" dotyczyło
rebounda; ta sama ślepota siedziała w `resolve_suspend_cast`, a po przeglądzie
także w `resolve_madness_cast`. Trzy gniazda, jedna przyczyna: silnik
enumeruje ofertę per zestaw celów, a bot wyceniał wyłącznie TYP efektu, więc
wszystkie warianty miały identyczny wynik i wygrywał pierwszy z brzegu.

## L74 (2026-08-25) — przypadek

**Objaw (M212):** znaleziska brały się z czytania transkryptu, gdzie osobne
elementy UI są sklejane separatorem w jedną linię: dwie opcje wyglądają jak
jedna zlepiona etykieta i odwrotnie. Z 13 partii 11 tropów okazało się
poprawnym zachowaniem.

## L76 (2026-08-25) — przypadek

**Objaw (M213):** po naprawie sondy partia kontrolna zwróciła NIEZMIENIONĄ
liczbę zgłoszeń — wyglądało to na „patch nie działa" i o mało nie wywołało
szukania drugiej przyczyny w kodzie, który był już poprawny.
**Przyczyna:** `tools/table-tester/run-game.mjs` ładuje zbudowany artefakt
`dist/mtg-table.html` (ADR 0011), nie moduły z `src/`. Bez `npm run build`
Tester mierzy poprzednią wersję.

## L79 (2026-08-26) — przypadek

**Objaw (M219, pętla jakości, g9):** aktywacja Unstable Frontier dała DWA
identyczne wiersze: „Swamp staje się typem Plains do końca tury" ×2.
**Przyczyna:** rozstrzygnięcie `resolve_land_type_choice` emituje parę —
`land_type_changed` (mutacja) i `land_type_choice_resolved` (narracja) — a
`describeGameEvent` renderował OBA (wariant L24/L6; pokrewne L41, ale po
stronie zdarzeń).

## L83 (2026-08-28) — przypadek

`test/fingerprint-pending-decisions.test.js` liczył pokrycie jako każde
wystąpienie `pending*` w surowym pliku. Mutacja: `state.pendingZzz` w kodzie
+ wzmianka `pendingZzz` wyłącznie w KOMENTARZU → strażnik zielony. Nowa decyzja
znów wyciekłaby z odcisku stanu.

## L163 (2026-09-21) — przypadek

**Objaw:** aura „Enchant player" (Curse of the Pierced Heart) wracająca z grobu
(trigger Annie Flash, CR 303.4f) nie miała żadnego wariantu w decyzji
`resolve_aura_host` — kontrakt niósł wyłącznie id permanentów, więc dla aury
„Enchant player" oferta była pusta, a jedynym ówczesnym zachowaniem było
zostawienie jej w grobie (`aura_returned_without_host`).

**Przyczyna:** dwie warstwy znały wyłącznie obiekty: predykat gospodarza
(`isLegalAuraHost`, domyślna gałąź „wyłącznie stwory") i kontrakt decyzji
(`candidateIds`) — a CR mówi „a legal object OR PLAYER". Pomiar na żywo
(seed 106, talia-sonda z Annie Flash) pokazał przy okazji, że bez gałęzi
'player' klątwa lądowała NA STWORZE z nieustawionym `enchantedPlayerId`.

**Naprawa:** gracz to osobny predykat i osobny zbiór kandydatów
(`isLegalAuraPlayerHost`, `legalAuraHosts`), decyzja niesie OBA zbiory
(`candidateIds` + `candidatePlayerIds`), wejście rozstrzyga kształt po id
(`attachAuraToPlayer`: `kind: 'enchantment'` + `enchantedPlayerId`, jak
w `spells.js`), a warstwy widza (etykieta „Ty"/„Nieprzyjaciel", wycena bota,
projekcja pokrycia, narracja) poznały nową klasę tego samego dnia.

**Proza z rejestru (kondensacja 2026-10-04c):**
**Przypadek (gospodarz-GRACZ aury):** CR 303.4f mówi „a legal object OR PLAYER",
a `pendingAuraHost` niósł tylko id permanentów — `curse-of-the-pierced-heart`
(Enchant player) wracająca z grobu nie miała wariantu (oferta pusta).

**Reguła:**
1. Nowa klasa kandydata to NIE łatka w jednym pliku: kontrakt decyzji
   (`candidateIds` OBOK `candidatePlayerIds`), oferta `legalCommands`, widok
   decydenta, etykieta (`PLAYER_NAMES`: „Ty"/„Nieprzyjaciel"), wycena bota
   z projekcją pokrycia i narracja zdarzenia muszą poznać ją tego samego dnia —
   inaczej wariant jest cicho „niewyceniony” (L40) lub poza ofertą (L48).
2. Kształt obiektu po wejściu bez czarowania jest IDENTYCZNY z kształtem po
   rzucie (`kind: 'enchantment'` + `enchantedPlayerId`, bez `attachedTo`) —
   inaczej ta sama karta zachowuje się inaczej zależnie od drogi wejścia.
3. Gracz nie jest permanentem: predykaty gospodarza to bliźniaki
   (`isLegalAuraHost` milczy dla 'player', `isLegalAuraPlayerHost` rozstrzyga),
   a wspólny zbiór kandydatów ma JEDNO źródło (`legalAuraHosts`).

**Strażnik:** `test/granica-aura-host-2026-09-21.test.js` G/1–G/4 (predykaty, droga
zwrotu z grobu, etykieta, walidacja 608.2b, oba boty); mutacja
bez gałęzi gracza w `legalAuraHosts` czerwieni G/1.
## L164 (2026-09-24) — przypadek

**Sytuacja.** Audyt PR #134 znalazł przestarzałe numery CR w komentarzach
(F-3): surge jako 702.111, licznik finality jako 122.1e, cloak jako 701.56,
DFC jako 711.x. Naprawa = przenumerowanie 107 wystąpień. Dla DFC źródłem było
lustro `ancestral.vision/additional-rules/double-faced-cards.html`, które
pokazywało sekcję 712 z podziałem 712.4a (cechy twarzy) / 712.7 (rzut przodem)
/ 712.9 (wejście przodem) / 712.10 (wejście poza stosem).

**Co poszło nie tak.** To lustro opisuje wydanie CR starsze o co najmniej jedno.
Pobranie dosłownego spisu sekcji 712 z `mtg.wiki/page/Double-faced_card`
(nagłówek: „Comprehensive Rules (September 25, 2026—Reality Fracture)”)
pokazało inną strukturę: meld przestał być osobną sekcją 712 i został
wchłonięty (712.4 = meld cards, 712.5 = siedem par meld), przez co cechy twarzy
przesunęły się na 712.8/712.8a–g, rzut na 712.11, rozstrzygnięcie na 712.13,
wejście z innej strefy na 712.14, a „transform nie tworzy nowego obiektu” na
712.18. Karty zastępcze dostały własną sekcję 713. Pierwsza fala przepisała
więc ~30 cytatów na numery, które w bieżącym wydaniu znaczą COŚ INNEGO, i
dodatkowo „poprawiła” dwa cytaty poprawne: `712.9` (transform kopii
jednostronnej = nothing happens) → `712.5` (siedem par meld) oraz `712.8e`
(MV permanentu z tyłem = koszt przodu) → `712.4d` (podreguła meld).

**Jak wykryte.** Weryfikacja drugiego źródła przed domknięciem znalezionej
klasy (ADR 0030: dosłowny tekst, nie parafraza). Rozbieżność między dwoma
„wiarygodnymi” lustrami to sygnał, że jedno jest z epoki — rozstrzyga data
wydania w nagłówku, nie kolejność w wynikach wyszukiwania.

**Naprawa.** Cofnięcie dwóch błędnych korekt, przenumerowanie DFC na
712.6/712.7/712.8/712.8a/712.8e/712.9/712.11/712.13/712.18, tabela mapowania
w pinie z wierszami „BEZ ZMIAN” dla 712.9 i 712.8e, para DFC w strażniku
mechanik (zakaz `711.\d` i `712.4` w kontekście kart dwustronnych) oraz
komentarz przy `transformedCharacteristics`, który zamiast powoływać 400.7 +
711.2 jako rzekomą regułę dla resetu cech, cytuje 712.18 i nazywa reset
ZNANYM ODSTĘPSTWEM (obserwacja O-6 audytu).

**Proza z rejestru (kondensacja 2026-10-04o):**
C2 trzyma oba cytaty „BEZ ZMIAN” (712.9, 712.8e), C1 zakazuje martwych
numerów (711.x, 712.4a/4d/5); para DFC w `cr-numery-mechanik-straznik.test.js`
świeci na `711.\d` i `712.4`. „702.114b” (devoid) dopisane z przyzwyczajenia,
gdy 702.114 był już w tabeli, wywróciło bramkę o 1 test — CR 2026-09-25 ma
tylko 702.114a (Etap 9, U2); audyt PR #145 F5.

**Proza z rejestru (kondensacja 2026-10-04c):**
**Przypadek (audyt PR #134 → #135, F-3/fala 2):** przenumerowanie DFC `711.x` →
`712.x` wg lustra `ancestral.vision` trafiło w CR 2026-09-25, gdzie meld został
WCHŁONIĘTY przez 712 (cechy twarzy 712.8a–g, rzut 712.11, wejście 712.13), a
dwie zmiany „poprawiały” cytaty POPRAWNE w tym wydaniu (712.9, 712.8e).

**Reguła:**
1. Przed przenumerowaniem CZEGOKOLWIEK masowo: sprawdź DATĘ WYDANIA w nagłówku
   źródła i porównaj z wydaniem, które repo już cytuje. ADR 0030 wymaga
   dosłownego tekstu z BIEŻĄCEGO źródła, nie jakiegokolwiek.
2. Sekcje CR rosną przez WCHŁANIANIE (712 zjadło meld) — przesunięcie NIE jest
   jednolite (+1 nie działa): każdy numer potwierdzaj osobno.
3. Cytat, który „wygląda na stary”, może być poprawny: zanim go zmienisz,
   sprawdź, co ten numer znaczy DZIŚ (712.9 i 712.8e były dobre). W pinie zostaw wiersz „BEZ ZMIAN”.
4. Zamiana litery obok (508.1c ↔ 508.1d) przechodzi przez strażnik ISTNIENIA
   numeru — pilnuj pary „numer ↔ pojęcie” (audyt PR #145, F5).
5. PODPUNKT to nie wzorzec nazewniczy: literę weryfikuj u źródła TAK SAMO jak numer główny; wiersz w tabeli dopisuj z powodem u źródła (strona + data), a czerwony test istnienia po świeżym cytacie czytaj jako „sprawdziłeś podpunkt?”.

**Strażnik:** `test/audyt-pr134-2026-09-24-cytaty-cr.test.js` C1/C2 + para DFC w `cr-numery-mechanik-straznik.test.js`.
## L165 (2026-09-24) — przypadek

**Sytuacja.** Po fali 1 (72 zamiany parami „mechanika + numer na linii”) i
fali 2 (31 miejsc poprawianych per-site, bo polska odmiana i cytaty w
sąsiedniej linii uciekały dopasowaniu po granicy słowa) powstał detektor
tabelaryczny: pełny spis `702. Keyword Abilities` z CR 2026-09-25
(702.1–702.195) i reguła „każdy cytat `702.<n>` musi mieć w oknie ±8 linii
nazwę mechaniki, którą `702.<n>` znaczy”.

**Co wykrył od razu.** Dziewięć miejsc, których NIE łapały istniejące pary
liniowe, w tym trzy pary już opisane w strażniku: fabricate cytowany jako
`702.122a` (= crew) w `effects.js`, `game-state.js` i teście nazw tokenów
(słowo „fabricate” stało linię wyżej niż numer, a `state.pendingFabricate`
dwie linie niżej), vigilance jako `702.21` (= ward) w dwóch miejscach bota i
w teście M221/D, flashback jako `702.33a` (= kicker) w `render.js` ×2 i w
teście uwag z gry. Do tego infect jako `702.89b` (= umbra armor), plot jako
`702.168a` (= disguise), endure jako `702.174` (= gift; endure to keyword
ACTION 701.63a/b), equipment jako `702.16` (= protection) i outlast jako
`702.100` (= evolve).

**Wniosek ogólny.** Lista „znanych błędnych par” rośnie wolniej niż klasa:
para jest liniowa, a komentarze w tym repo są wieloliniowe i po polsku.
Detektor odwrócony (od numeru do nazwy, z oknem) nie wymaga znajomości
błędu — wymaga tylko BIEŻĄCEJ tabeli. Żeby nie świecił fałszywie, potrzebował
aliasów (polskie nazwy i odmiany: „chronionego”, „przydziały”, „dar”,
„załoga”, „obrót”) oraz trzech udokumentowanych wyjątków (lista sekcji CR
„w pełnym wymiarze”, odniesienia negatywne „nie dotyczy”, nagłówkowe listy
źródeł w testach audytowych). Reguła ogólna 702.1 jest poza tabelą świadomie.

**Pułapka przy wdrażaniu.** Nowy plik-strażnik opisuje historię rozjazdów
(cytuje `702.122a` przy słowie „fabricate”), więc ISTNIEJĄCY strażnik par
zaczął świecić na jego dokumentację; to samo pin audytu (wiersze mapowania
„Surge | 702.111 | 702.117”). Każdy strażnik skanujący `test/` musi mieć
listę wyłączeń obejmującą WSZYSTKIE pliki-strażniki, nie tylko siebie.

**Dowód działania.** Wbudowany test RED karmi `znajdzRozjazdy()` syntetycznymi
liniami z F-7 (vigilance+702.21, fabricate+702.122a w trzech liniach, numer
spoza tabeli) i wymaga, żeby świeciły, oraz liniami poprawnymi (702.20,
702.21 przy ward, 702.123a przy fabricate) i wymaga zera trafień. Mutacja na
żywym repo (M9: vigilance 702.20 → 702.21) czerwieni jednocześnie detektor
okna i parę liniową — oba strażniki są niezależne, więc jeden nie maskuje
drugiego.


**Wyniesione z rejestru (kondensacja 2026-09-25b) — punkty 3–4:** aliasy tabeli są
konieczne, bo komentarze w tym repo są po polsku („chronionego" = protection,
„przydziały" = trample, „dar" = gift), a wyjątki muszą mieć POWÓD zapisany w
dokumencie — lista sekcji, odniesienia negatywne („nie dotyczy"), reguły ogólne
typu 702.1; bez powodu wyjątek jest cichym wygaszaniem detektora (L5).
Pliki-strażniki są wyłączone ze skanu innych strażników, bo opisują historię
rozjazdów i zawierają dowody RED (syntetyczne linie z F-7 muszą świecić) —
inaczej detektor świeci na własną dokumentację.

**Proza z rejestru (kondensacja 2026-10-04c):**
**Przypadek (F-7):** `fabricate` jako 702.122a (= crew), vigilance jako 702.21,
flashback jako 702.33a — 9 miejsc przechodziło, bo nazwa była linię wyżej niż
numer.

**Reguła:**
1. Detektor pary „nazwa ↔ zakazany numer” jest liniowy, a numery i nazwy
   siedzą w komentarzach wieloliniowych: detektor klasy musi mieć OKNO (±8
   linii: 0 fałszywych trafień po aliasach).
2. Kierunek odwrócony jest silniejszy niż lista znanych błędów: nie „mechanika
   X nie może cytować Y”, ale „KAŻDY cytat `702.<n>` musi mieć w oknie nazwę
   mechaniki, którą `702.<n>` znaczy w bieżącym CR” + „numer spoza tabeli
   świeci”. To łapie też rozjazdy, których nikt jeszcze nie zna.
3. Tabela potrzebuje ALIASÓW (polskie komentarze: „przydziały” = trample) i
   WYJĄTKÓW z powodem — bez powodu to wygaszanie detektora (L5); pliki
   strażników są ze skanu wyłączone (opisują dowody RED).

**Strażnik:** `test/cr-numery-702-tabela-straznik.test.js` — tabela 702.1–702.195
(CR 2026-09-25) + aliasy + wyjątki + wbudowany dowód RED (syntetyczne linie
z F-7 muszą świecić, poprawne nie). Mutacja M9 (vigilance 702.20 → 702.21)
czerwieni oba detektory.
## L166 (2026-09-24) — przypadek

Właściciel zapytał, czym jest „D4b” z planu, i postawił warunek: jeśli to
uproszczenie niezgodne z CR — naprawić. Sonda `.probe-613.mjs` (poza repo) na
prawdziwych kartach katalogu dała osiem odchyłek W-1…W-8, każdą z wynikiem
liczbowym przed naprawą (Tarmogoyf 6/7 zamiast 4/4, zakryty 2/2 zamiast 4/4,
Grounded blokujące późniejsze „gains flying”, Skilled Animator 6/6 zamiast 5/5
po crew, Warrior's Sword zostawiający typ Warrior po „becomes a Human”,
Krotiq tracący defendera). Dziewiąta (W-9) wyszła przy dodawaniu flagi W-8:
pytanie „gdzie jeszcze trzeba wyzerować nowe pole?” pokazało, że
`moveObjectDirectly` nie zeruje ŻADNEGO z pól „do końca tury” zapisanych
mutacją — ani animacji, ani nadpisania podtypów. Naprawa resetu od razu
zepsułaby triggery śmierci obsadzonego pojazdu (karta w grobie przestała być
stworem), więc w tym samym commicie weszło LKI rodzaju (`diedAs`) z testem
obu stron (obsadzony odpala, nieobsadzony nie). Znaczniki trafiły do jednego
modułu i do choke pointów (wejście na pole, przypięcie, licznik, nadanie,
obrót, transformacja); przypięcie do tego samego obiektu nie daje znacznika
(701.3b) — pokazał to istniejący probe no-op (U9), nie nowy test.

## L167 (2026-09-24) — przypadek

Po D4b (W-6: crew nie nadpisuje P/T animacji) właściciel zażądał usunięcia
KAŻDEGO uproszczenia wpływającego na grę. Sonda na prawdziwych kartach
(Skilled Animator + Irontread Crusher) pokazała dwie odchyłki: W-10 — po crew
i śmierci Animatora Crusher tracił typ Creature od razu, choć crew trwa do
końca tury; W-11 — „set P/T do końca tury” nałożone na animację Animatora
zdejmowało w cleanupie także animację (5/5 znikało razem z 8/8). Przyczyna
wspólna: jedna scalona warstwa pól obiektu nie pamięta, który efekt co
wniósł. Naprawa: lista `animationEffects` (każdy wpis ze swoim czasem
trwania i znacznikiem), warstwa liczona z wpisów, obiekty bez listy idą
ścieżką dotychczasową. W trakcie pierwsza wersja cofała się sama — druga
łatka `replaceObject` dostawała obiekt sprzed pierwszej i rozkładała go
w całości. D3 potwierdził ścieżkę w partiach (crew + Animator na Barge
i Crusherze bez zgłoszeń).

## L168 (2026-09-24) — przypadek

Audyt celowany Żywym Testerem na kartach batcha 59 (8 partii na tymczasowej
talii `decks/audyt-batch59.txt`, transkrypty `/tmp/zb-{P1..P6,Q1,Q2}.txt`) nie
znalazł nic w samych mechanikach, ale w transkrypcie P1 stanęło zdanie
„Nieprzyjaciel rzuca Join the Dance / tapuje Forest → G, Plains #1 → W,
Plains #2 → W, Swamp #1 → B": cztery many za czar z grobu, którego druk mówi
`Flashback {3}{G}{W}` — pięć. Sprawdzenie danych potwierdziło
`flashback: { cost: 4, colors: ['G','W'] }`, a test B59/G1.4 sam twierdził
„koszt flashbacku {3}{G}{W} = 4 many": warstwa danych i warstwa testów
powtarzały ten sam błąd arytmetyczny, więc żadna nie mogła zapalić światła.

Ten sam przebieg pokazał drugą rzecz: etykiety flashbacku w `render.js`
budowały napis ręcznie (`manaHtml ? manaCostHtml(\`{${fbCost}}\`) :
\`{${fbCost}}\``), czyli pokazywały KWOTĘ jako cenę generyczną. Transkrypty
mają dowody obu przypadków: `>> Flashback: Memory's Journey (koszt 1)` dla
kosztu {G} oraz `>> Flashback: Join the Dance (koszt 4)` dla {3}{G}{W}.
Reszta rodziny (escape M267/C, warp i plot M268, suspend M151) szła już przez
`costSymbols`, więc była to ostatnia ręczna sklejka — a komentarz „escape.cost
= {generic}" w tej samej funkcji tłumaczył, skąd bierze się pomyłka: `cost`
to SUMA symboli (bestow {3}{G} = 4, escape {3}{U} = 4, flashback {1}{U} = 2),
a `costSymbols` sam odejmuje pipy.

Skan Oracle↔definicja po KWOCIE (nie tylko po pipach, jak strażnik M268)
wskazał trzy trafienia: dwa prawdziwe (join-the-dance, boulder-salvo — surge
{1}{R} zamiast {2}{R}, karta z batcha 58, czyli klasa nie zna granic batcha)
i jedno narzędziowe (`lunar-rejection`: cleave trzyma kwotę w `manaCost`).
Trzy karty wypadły ze skanu z powodu, który trzeba b
**Wyniesione z rejestru (kondensacja 2026-09-25b) — rozwinienie przyczyny:**
rozjazd dotknął dwóch kart na dwie strony — Join the Dance („Flashback {3}{G}{W}"
→ `cost: 4`) otwierał ofertę już przy czterech manach (rzut legalny tylko na
papierze), a Boulder Salvo („Surge {1}{R}" → `cost: 3`) blokał płatność, którą
gracz mógł wykonać. Trzeci ślad błędu siedział w teście: tytuł batchowy powtarzał
fałszywą arytmetykę („{3}{G}{W} = 4 many"), więc każdy, kto czytał wyniki,
dostawał potwierdzenie nieprawdy — stąd punkt 4 rejestru.

yło nazwać: dwie przygody
(Scryfall nie pisze kosztu przy słowie „Adventure" — druga część karty jest
osobnym czarem) i `mindstab` z „Suspend 4—{B}" (między słowem a kosztem stoi
licznik czasu — po naprawie regexu paruje się poprawnie). Wyjątki trafiły do
`ORACLE_SKIP` z powodem i do asercji, która wypisuje pominięte karty wprost,
żeby nowa karta nie przeszła po cichu. Naprawa danych poszła razem z korektą
testów batchy 58/59 (tytuły twierdzące błędną arytmetykę) i ze strażnikiem
`test/audyt-m428-kwota-alt-kosztu.test.js`, który ma wbudowany dowód RED na
obu znalezionych rozjazdach.

**Proza z rejestru (kondensacja 2026-10-04c):**
**Przypadek (M428, F1/F3 z Żywego Testera):** `cost` alt-kosztów czytano jako
część GENERYCZNĄ — Join the Dance i Boulder Salvo rozjechane z Oracle o {1},
a strażnik porównywał tylko PIPY.

**Reguła:**
1. `cost`/`manaCost` deskryptora = SUMA symboli (dowód: bestow {3}{G} = 4,
   escape {3}{U} = 4, flashback {1}{U} = 2); napis buduje `costSymbols(amount,
   colors)`.
2. Skan Oracle↔definicja porównuje CAŁY napis, nie tylko pipy; wyjątki (cleave
   trzyma kwotę w `manaCost`, adventure nie ma kosztu przy słowie-kluczu)
   wymienia się WPROST, a karta nieparowalna nie może przejść po cichu.
3. Etykieta alt-kosztu ma JEDNO źródło składanki (`costSymbols`); gołe `{N}`
   obiecuje cenę nie do zapłacenia pipem (M151, M267/C, M428).
4. Test, którego TYTUŁ powtarza arytmetykę, bywa konserwatorem błędu: popraw
   dane, potem tytuł.

**Strażnik:** `test/audyt-m428-kwota-alt-kosztu.test.js` (skan rodziny
alt-kosztów, lista pominiętych, dowód RED, piny etykiet) + piny w
`test/real-cards-batch{58,59}.test.js`.
## L169 (2026-09-24) — przypadek

Zlecenie właściciela po raporcie 24d brzmiało: „Pociągnij ten temat" — taktyczne
doszlifowanie wyceny trzech kart batcha 59, z zastrzeżeniem WPROST, że nie chodzi
o automatyczne strojenie wag, tylko o przemysłane ich ustawienie („weź przykład
z innych podobnych kart o podobnych efektach"). Pomiar na silniku (6 seedów,
tymczasowa talia z 2 egzemplarzami każdej karty) pokazał, że problem nie leży
w wartościach, a w BRAKU WYMIARU: warianty tej samej komendy remisowały co do
punktu, więc o wyborze decydowała kolejność z `legalCommands`.

Mutagen (deskryptor zdolności: `{1}, {T}, poświęć: +1/+1 na cel`, tylko jak
sorcery) dawał 14/14/14 — tyle samo dla tokena 1/1, Cryptida 2/3 i Hill Gianta
4/4. Bot brał pierwszy wariant, więc zdolność „awansowała" najmniejsze ciało,
a jednocześnie przepalała {1} na dokładnie ten sam efekt, który mógł kupić
znacznie więcej. Naprawa nie polegała na podbiciu liczby: podzieliłem dawną
stałą 8 + 4·amount na bazę (2), wagę ilości (4) i WAGĘ CIAŁA GOSPODARZA (2 na
mocy, 1 na wytrzymałości — co do punktu jak w wycenie aury-buffa z M257 r4,
gdzie komentarz mówi: „opłaca się tym bardziej, im większy gospodarz"). Przy
takim doborze token 1/1 jest wart dokładnie tyle, ile przed zmianą (2 + 4 +
2·3 = 12), więc żadne wcześniejsze zachowanie nie straciło wartości — różnicę
zyskują realne ciała. Dodatkowo licznik, który poprawia wynik TRWAJĄCEJ walki,
dostaje premię (M218/2 `pumpImprovesOutcome`), a licznik na gospodarzu skazanym
w tej turze (deklarowany bloker, który ginie nie zabijając; cel usunięcia na
stosie — M236/2) ma wartość ZEROWANĄ do −20: duży trup to nadal zero, więc
aktywacja schodzi pod „pass". Ciekawostka silnika wyszła przy testach: Mutagen
ma timing sorcery, więc silnik NIE oferuje jego aktywacji przy niepustym stosie
ani poza własną fazą główną — obserwacja właściciela „aktywowany zawsze w fazie
głównej" to reguła karty, a nie wada wyceny; dwa „kontekstowe" terminy licznika
są jednak żywe dla instantowych źródeł liczników (Reinforce Mosquito Guarda,
Cenn's Tactician) i tam mają testy.

Memory's Journey („target player shuffles up to three target cards from their
graveyard into their library") była warta płasko 4 + 2·karty, czyli 58 punktów
niezależnie od tego, czy biblioteka ma 30 czy 12 kart, a wariant z ZERO
wybranych kart też dawał 58 — czyli bot oddawał kartę z ręki za przetasowanie
własnej biblioteki. Karty wracają do BIBLIOTEKI, nie do ręki, więc jedyną
realną wartością jest czas przed deck-outem (CR 121.4/704.5b) — a to ta sama
miara, którą posługuje się istniejąca rodzina biblioteczna (`librarySafeMargin`
= 20, kara per karta). Reguła: zdrowa biblioteka → kara (instant czeka na okno,
wzorzec M235), cienka → zwrot plus dopłata ratunkowa za każdą wracającą kartę,
zero kart → kara jak za efekt jałowy. Po zmianie w tych samych 6 partiach czar
poleciał 5 razy zamiast 11 i WYŁĄCZNIE przy bibliotece 19 kart.

Charismatic Vanguard to przykład trzeciej twarzy tego samego problemu: reguła
dla `buff_creatures_you_control` istniała od M106/Z7, ale tylko w gałęzi
CZARÓW. Zdolność aktywowana szła przez pętlę efektów bez gałęzi dla tego typu,
więc dostawała gołe `score = 2` (sama baza) w KAŻDYM kroku tury — bot przepalał
{4}{W} w Głównej 1, gdzie pump „do końca tury" wygasa w cleanup, nie zmieniając
niczego. Wyjęcie reguły do jednej funkcji (`teamPumpValue`) i użycie jej w obu
gałęziach (L41) dało: Główna 1 bez walki = −23 (pass wygrywa), okno walki z dwoma
atakującymi = 20 punktów. Ta sama lekcja co przy czarach: bliźniacza gałąź,
której nie odwiedzono, nie „nie ma problemu" — po prostu nie ma wyceny.

Dowód na końcu: `npm test` 6534/6534, golden-master zielony BEZ regeneracji
(zmiana jest wąska, nie globalna), szybka macierz 672 mecze — heuristic 78,0 %
vs aggro i 97,6 % vs random (progi 62 % / 78 %), ewaluacja lustrzana 72:72,
a Żywy Tester na 4 partiach: 0 zgłoszeń detektorów, 0 niewycenionych ruchów,
Mutagen na najlepszym ciele, Memory's Journey trzymana w ręce, Vanguard
aktywowany w walce (transkrypty `/tmp/po-audyt/po-*.txt`).

### Dopisane po sesji 2026-09-25a (M431, rodzina decyzji kroku odkręcania)

Ten sam brak wymiaru, co przy trzech kartach batcha 59, wrócił w nowym miejscu:
wycena `resolve_untap_choice` na starcie miała **jeden** wymiar (suma
unieruchomionych bytów) i koszt źródła liczony **w pętli po celach**. Dwa
skutki, oba złapane przez piny przepływu pokręteł (`test/bot-params.test.js`),
nie przez przegląd kodu:

1. **podwójne odejmowanie** — przy jednym trzymanym celu `10 + 2·6 = 22`
   i jednocześnie `−6`, czyli model nie był równy opisowi w komentarzu;
   przy dwóch celach koszt rósł drugi raz, choć „nie odkręciłem źródła" jest
   j
**Wyniesione z rejestru (kondensacja 2026-09-25b) — punkty 6–7:** nowa rodzina
stałych wchodzi pod własne nazwy + deskryptor tunera (T1), a pin dowodzi, że
pokrętło NIE jest atrapą (wyzerowanie wagi wraca do remisu — bez tego następna
sesja nie wie, czy liczba cokolwiek robi). Koszt ŹRÓDŁA (np. „nie odkręciłem
permanentu z {T}") liczy się RAZ NA WARIANT, nie na każdy trzymany cel: wstawiony
do pętli po celach rósł z liczbą ofiar i zasłaniał blokadę (pin w
`test/bot-params.test.js`).

ednym aktem gracza. Stąd reguła 7: koszt źródła to cecha **wariantu**;
2. **ślepota na kształt widoku** — gałąź czytała `zrodlo.abilities`, a
   `PlayerView` niesie tylko `activatableAbilities` (M243): permanent
   **tapnięty** nie ma tam żadnej zdolności z `{T}`, bo akurat nie może jej
   aktywować. Wycena kosztu znikała po cichu, a nie rzucała się w oczy —
   jedyny ratunek to pin „Δ oceny == Δ parametru co do joty" (test 13–15),
   który nie działa bez uzupełnienia listy o rejestr (l. 1754/3537 robią to
   samo przy innych gałęziach).

Druga warstwa tej samej klasy, tym razem po stronie **harnessu testów**:
`test/real-cards-batch2.test.js` budował obiekt z `gameObjectDataOf(def)`
rozpisany na pola (`kind`, `power`, `manaCost`, `spell`, `abilities`…), więc
każde NOWE pole deskryptora (tu `untapChoice`) ginęło w teście, a karta
bez mechaniki nie wystawiała decyzji — zielony test udowadniał nie to, że
silnik działa, ale to, że test nic nie mierzy (L21). Naprawa: `addObject`
dostaje `...data` całym spreadem, a pola bojowe (`tapped`,
`untapLockedBy`) nadal osobno, bo `addObject` je normalizuje i ostrzega.

**Proza z rejestru (kondensacja 2026-10-04o):**
Kalibracja: baza 2 + 2·worth(1/1) = 6 = dawna stała 8.

**Proza z rejestru (kondensacja 2026-10-04c):**
**Przypadek:** trzy karty batcha 59 wycenione PŁASKO — o „najlepszym”
wariancie decydowała kolejność ofert (szczegóły: archiwum).

**Reguła:**
1. Zanim dodasz wagę, znajdź WYMIAR RÓŻNICOWANIA w tym, co już masz w `PlayerView`
   (ADR 0017): wartość ciała gospodarza, karty w bibliotece, udział w walce,
   stwory w puli. Waga bez wymiaru tylko przesuwa próg (L50).
2. Wzorzec bierz z NAJBLIŻSZEJ istniejącej reguły: licznik = aura-buff, wtasowanie
   = rodzina biblioteczna, pump = `pumpImprovesOutcome` (M218/2) + `permanentDoomedThisTurn` (M236/2).
3. Kalibruj tak, żeby NAJSŁABSZY realny wariant był wart tyle co przed zmianą; wariant bez sensu schodzi PONIŻEJ passu (L3), a zero jest ZEROWANE (M243/4).
4. Ta sama reguła w OBU bliźniaczych gałęziach (czar i aktywowana zdolność, L41) — inaczej aktywacja zostaje na gołej bazie (spam za 5 many).
5. Nowa stała wchodzi pod nazwy + deskryptor tunera (T1), a pin dowodzi, że pokrętło NIE jest atrapą; koszt ŹRÓDŁA liczy się RAZ NA WARIANT, nie na każdy cel.

**Strażnik:** `test/audyt-m429-taktyczna-wycena-batch59.test.js`, wycena
rodziny odkręcania: `test/audyt-m431-untap-choice.test.js` + piny
`test/bot-params.test.js`.
## L170 (2026-09-25) — przypadek

**Objaw C (uwaga właściciela, KRYTYCZNE):** „Nie działa »zaptaszkowanie« zdolności,
która ma nie przerywać auto-passu. Po zmianie w UI w poprzednim PR przesunęły się
obiekty i teraz klikanie w pole wyboru nie powoduje zaznaczenia go, tylko aktywuje
czar/zdolność/ofertę."

**Przyczyna C:** od M292 ptaszek wyciszenia buduje wspólny komponent
(`renderPickerRow` w `src/table/picker.js`), który chroni przycisk-rodzica przez
`stopPropagation` na `click`. Ale panel akcji od K (2026-09-23, poprawka „klik nie
działa po przebudowie layoutu") aktywuje opcję pressem (`installPressActivation` w
`src/table/gestures.js`, słucha `pointerdown`/`pointerup`). Zagnieżdżenie zmieniło
się tak, że wskaźnik STARTUJE w węźle będącym dzieckiem przycisku, więc `pointerup`
dobiega do przycisku i odpala `play(cmd)` — blokada `click` nie ma nic do rzeczy.
Naprawa: wyspa interakcji dostaje markę `data-press-exempt` nadawaną centralnie
przez `stopRowPropagation`, a gest pyta o nią w `pointerdown`, `pointerup` i `click`
(klawiatura `detail === 0` też). Modal wyboru trzymał ptaszka na starych zasadach
(natywny `click`, bez pressa) — dlatego tam usterki nie było i dlatego naprawa nie
dotyka `choice-request.js`. Dowód RED na prawdziwym artefakcie (Żywy Tester z
`--tick-rate 1` + `dispatchEvent` pointerów zamiast `.click()`): PRZED naprawą
„`[ptaszek] wyciszam: Zagraj: Akrasan Squire`" było natychmiast obudowane
„zamykam planszę ilustracji: Rzuca: Czarodziejka" (karta wyszła z ręki), PO naprawie
ten sam gest kończy się na „▶ Wznów grę bota" (brak rzutu).

**Objaw D:** „Gdy tę kartę [Geological Appraiser] wystawia bot, w Rozgrywce i w
Logu powinny być widoczne karty odsłaniane zdolnością Discover. A nie są." Pomiar
Żywym Testerem (`innistrad-brg` vs `ixalan`, seed 43, 2000 kroków): LOG miał całą
serię („Nieprzyjaciel odsłania Swamp ⏎ … wykonuje discover (3) — trafiono
Skymarch Bloodletter …"), a modal ruchu bota kończył się na linii „— trigger
(wejście na pole bitwy)".

**Przyczyna D:** NIE sama bramka treści (choć i ona miała dziurę: rodzina
`card_revealed|discover_started|discover_resolved` wchodziła do `isMainLogEvent`
jedynie przez `BOT_RESOLUTION_EVENTS` przy `stackSize > 0` albo przez
`HUMAN_DIGEST_EVENTS` dla człowieka — samo `card_revealed` nie miało tam wpisu,
więc odsłonięcie przy pustym `stackObjects` wypadało z bufora modala). Główna
przyczyna to ŻYWIOTNOŚĆ wpisu: `showBotMoves()` renderował bufor i w tej samej
chwoli wołał `clearBotMoves()`, a skutek odsuniętego triggera dociera dopiero po
„Rozumiem" — wpisy szły do bufora, który najbliższe `apply()` wyrzucało bez
pokazania. Pierwsza próba naprawy (sam licznik `painted`, zero czyszczenia)
wpadła w nową usterkę złapaną przez `test/table-ui.test.js`: okno otwarte i nigdy
nie czyszczone pozwala klikać „Rozumiem" w kółko bez postępu. Stąd kształt finalny:
doklejenie tylko gdy `session.botPausePending`, a kasowanie PRZECZYTANEGO prefiksu
(`consumeBotMoves(n)`) przy zamknięciu.

**Wniosek o metodzie:** przy usterce UI różnicę „treść nie została WYPRODUKOWANA"
vs „została, ale nie DOŻYŁA do ekranu" rozstrzyga porównanie dwóch konsumentów
tego samego strumienia (log vs panel). Dowód bierze się z transkryptu Żywego
Testera, nie z repro na `createSession` — tam log jest pełny i test byłby zielony
przy psuciu produktu.

**Proza z rejestru (kondensacja 2026-10-04b):**

Stuby bez zależności (MiniEl) — repo bez jsdomu. Re-render otwartego okna
w pauzie „mruga i klika się w kółko" — łapie `test/table-ui.test.js`.


## L171 (2026-09-25) — przypadek

**Objaw.** W transkrypcie Żywego Testera (sonda uwagi D, talie
`innistrad-brg` vs `ixalan`, seed 43) pojawił się opis discover:
„Nieprzyjaciel nie znajduje karty dla discover (3) — biblioteka się wyczerpała
(przejrzano 4 **kart**)". Ten sam błąd w logu startowym: „Ręka startowa
Nieprzyjaciel: 7 **kart**" — oraz trzy miejsca w kreatorze talii: podsumowanie
talii „100 **kart** · lądów …" (tu 100 jest poprawne), „Dodano 4 **kart** z
filtrów." i „Zaimportowano talię „X" (60 **kart**)".

**Przyczyna.** Geografia, nie brak reguły. Odmiana liczebnika istnieje w repo od
dawna — `polishPluralCount(n, one, few, many)` — ale mieszkała w `render.js`.
`session.js` NIE MOŻE importować z `render.js`, bo `render.js` importuje z
`session.js` (`PLAYER_NAMES`, `describeGameEvent` dla modala itd.) — powstałby
cykl modułów, a `test/module-graph.test.js` pilnuje, żeby importy szły „w dół".
Więc `describeGameEvent` (w `session.js`) i `deck-builder.js` (osobny moduł
kreatora) sklejały licznik na sztywno: `${n} kart`, „poprawne" dla 0 i 5+, złe
dla 1 i 2–4. Detektor językowy testera miał rację, a nikt go nie pytał o zgodę.

**Naprawa.** Nowy liść `src/table/polish-plural.js` — JEDNO źródło odmiany dla
całego stołu, zero zależności, więc dostępny z każdego kierunku bez cyklu.
`render.js` zostaje konsumentem i re-eksportem (dawni konsumenci
`choice-request.js`, `main.js` nie zmieniają importów); `session.js` (2 miejsca)
i `deck-builder.js` (3 miejsca) liczą przez helpera. Build: 60 → 61 modułów,
4290,5 → 4292,1 kB.

**Pułapka, która kosztowała 60 czerwonych testów.** Pierwsza wersja re-eksportu
w `render.js` to było gołe `export { polishPluralCount } from './polish-plural.js';`
— re-eksportuje nazwę dla innych modułów, ale NIE wiąże jej lokalnie, a
`render.js` używa helpera u siebie w ~20 miejscach (`commandLabel`, opisy
dobierania/millowania, etykiety wizarda). Objaw: `ReferenceError:
polishPluralCount is not defined` na każdym renderze, w tym w testach, które w
ogóle nie dotyczyły liczebników (`a-hover-track-cycle`). Kontrakt naprawiono na
`import` + osobny `export {}`, a w J5 spinano go **wywołaniem** `commandLabel` —
odczyt tekstu pliku (J3/J4) był zielony przy psuciu produktu, bo szukał tylko
braku definicji i braku sztywnej formy.

**Warstwa narzędzi (do odnotowania).** W tej samej turze sandbox again
przeklonował repo: lokalna gałąź stała na `main` (`0b2f771`), a cała praca
M431/M432 leżała jako „brudne drzewo" + pliki nieśledzone (testy C/D, audyty,
plany). Procedura ratunku, która NISZCZY NIC: `git add -A` (nieśledzone stają się
śledzone) → `git diff --cached FETCH_HEAD --name-status` po `git fetch origin
<branch>` → jeśli jedyną różnicą jest bieżąca robocizna, `git reset <tip-zdalny>`
bez flagi (rusza wskaźnik, zostawia drzewo i indeks). Wcześniejsza wersja tej
procedury (ślepy `reset --hard`) skasowała kiedyś niecommitowane naprawy —
różnica jest w kolejności: NAJPIERW porównanie co do ścieżki, dopiero potem
przestawienie wskaźnika.

## L161 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
Zero zgłoszeń detektorów (L27); znalazła ręczna lektura transkryptu E3
(alara-76, krok z Shieldmage). Komunikat mówił „obrażenia zadawane chronionym
obiektom będą niwelowane do końca tury” — bez zakresu.

## L113 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
M274. Strażnik z M273 („każda ścieżka ETB zna liczniki”) przepuścił trzy
ścieżki: skanował jeden plik (`effects.js`), a klasa mieszka w trzech;
wyciszenie po ciągu znaków pomijało okno zawierające `faceDown` (intencja:
„wejście zakryte nie dostaje liczników”, CR 708.2), ale Pyxis ustawia
`faceDown: false` — ODKRYWA kartę — więc wyciszył przypadek, którego miał
pilnować. Po poszerzeniu skanu filtr sam wskazał czwartą ścieżkę (Dragon Arch),
której nie dał ręczny przegląd.

## L101 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
Panel pokazywał „Rzuć za warp: Weftblade Enhancer (koszt ?)”. Enumeracja
katalogu wykazała cztery gubione deskryptory kosztu w `playerView`: `warp`,
`surge`, `kicker` i `treasureAltCost`. M151 dopisał tam wcześniej `suspend`
i zamknął temat testem na JEDNĄ kartę — reszta dojechała później i nikt jej nie
zauważył, bo silnik liczył ofertę poprawnie; kłamała tylko etykieta.

## L34 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
Prawdę dało: `git show HEAD:<plik>` jako wersja sprzed zmiany (nigdy lokalna
kopia „gdzieś po drodze”) oraz skrypt wypisujący FAKTYCZNIE wybraną komendę
zamiast predykatu.

## L110 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
M271: zastąpienie ręcznej kopii choke pointem wywołało regresję — benchmark
botów wywracał partię na inwariancie „załącznik wskazuje nieistniejącego
gospodarza”. Winna nie była nowa zmiana: ręczna kopia nie sprawdzała
inwariantów, więc niespójny stan pośredni nikogo nie bolał. Prawdziwym błędem
była kolejność odczepiania KILKU załączników (#16).

## L37 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
Benchmark „przechodził wcześniej”, bo dotychczasowe rozdania nie trafiały
w tę ścieżkę. Objaw mylił dwa razy: wyszedł dopiero przy `--seeds 16`
i wyglądał jak skutek zmiany talii.

## L111 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
Repro przez `applyEffect` pokazywało stwora w `state.combat.attackers` po
zmianie kontroli. Regułę egzekwuje jednak `state-based.js` od M201; sonda nie
przepuszczała stanu przez pętlę SBA, więc widziała stan pośredni.

## L31 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
M122 dołożyło test „każdy event triggera ma wpis w `TRIGGER_EVENT_LABELS`”.
Zielony — a właściciel zobaczył „Chronic Flooding — trigger
(enchanted_permanent_tapped)”: ten sam `case` miał TRZY gałęzie `return`
i tylko jedna sięgała po słownik. Strażnik pilnował DANYCH, błąd siedział
w KODZIE.

## L73 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
M212: trzy partie po naprawie dały 0 zgłoszeń — fałszywie, bo archiwalny
transkrypt SPRZED naprawy zawierał wzorcowy przypadek, którego detektor też nie
widział.

## L53 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
Każda zmiana talii oznaczała polowanie na seedy; rewolucja talii (M178,
ADR 0023) dała 95 czerwonych testów naraz.

## L141 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
Numery cloaków po `cardId` zdradzały równość zakrytych kart i tworzyły
duplikaty etykiet dla różnych kart; teraz zależą od jawnych wejść na stół.

## L146 (2026-10-04) — przypadek z rejestru

**Proza z rejestru (kondensacja 2026-10-04o):**
Zdarzenie węższe od pojęcia reguł + brak testu na alternatywną drogę:
prewencja/infect odpadają z natury, płatność życiem i `lose_life` dochodzą.

## L159 (2026-10-04) — przypadek z rejestru: mutacja, która nie zaszła, i no-op

**Proza z rejestru (kondensacja 2026-10-04o):**

N17 — podmiana wielolinijkowego bloku `auraCard` (z komentarzami) zakończyła się
komunikatem „WZORZEC NIEZNALEZIONY", a wynik wyglądał jak zielony. N18 —
usunięcie wpisu `resolve_aura_host` z listy komend aggro-bota przy domyślnych
wagach (`ability: 1`) było no-opem. Procedura: `/tmp/mut*.sh`.

## L160 (2026-10-04) — przypadek z rejestru: guard czytający kształt implementacji

**Proza z rejestru (kondensacja 2026-10-04o):**

E6/6 (`test/e6-pula-blokerow-ponad-cap.test.js`) czytał regexem kształt pola
widoku (`buildBlockCandidatesView(...)`); po refaktorze z F14 (nowy
`buildBlockerView` → `{pool, slots}`) pin padł — nie dlatego, że reguła się
zepsuła, tylko dlatego, że zmienił się literał implementacji.

**Proza z rejestru (kondensacja 2026-10-04b, cięcie L170):**

Modal czyszczący bufor przy renderze gubi to, co doszło po renderze; stuby bez
zależności (MiniEl) — repo bez jsdomu; „mruga i klika się w kółko" łapie
`test/table-ui.test.js`; `test/b5-bramka-logu-gracza.test.js`.


## L174 (2026-10-04) — Bramkę uruchamiaj na ZAMROŻONYM drzewie; brak wyniku to NIE zielony

**Przypadek:** `npm run test:all` po `c6181b8` zniknął razem z resetem środowiska (wynik nieznany), a edycja drzewa w trakcie bramki unieważnia przebieg — testy biegłyby na stanie, którego nie ma w żadnym commicie.

**Reguła:** (1) od startu bramki do jej końca nie ruszaj drzewa (edycji, `rm` sond, `--write` fixture'ów); edycję rób PO bramce i powtórz bieg; (2) wynik wiąż z KONKRETNYM commitem (hash tipa w notatce) — po resecie/przerwaniu brak wyniku = nieznany, nie „zielony”; (3) sondy trzymaj poza drzewem albo usuwaj PRZED bramką (untracked też wchodzą do lintu prozy).

**Strażnik:** procedura; checklista `docs/setup/ENVIRONMENT.md` §2.

## L175 (2026-10-04) — `name != null` NIE znaczy „to karta”: tokeny mają nazwy (CR 108.2b)

**Przypadek:** F6 audytu PR #153 — 12 kopii predykatu „czy obiekt jest KARTĄ” stało na obecności `name`; token nosi nazwę, więc filtr bota po `name` był MARTWY, a grób publiczny (CR 400.2) gubił rozróżnienie karta/token.

**Reguła:** „czy to karta” czytaj z JEDNEJ jawnej flagi (`isToken` → `zones.isCardObject`), nigdy z `name`/`cardId`; pole towarzyszy obiektowi w KAŻDEJ strefie; pin ma dwie nogi (nazwana kopia karty vs token o tej samej nazwie).

**Strażnik:** `test/karta-to-nie-token-nazwana-kopia-w-grobie.test.js` (mutacje m1–m6).

## L176 (2026-10-04) — Dryf golden-mastera lokalizuj `--dump`, nie mutacjami kanałów

**Przypadek:** PMSSB-50 — dryf 1/6 partii oparł się mutacjom pojedynczym, parom i m9; pierwszy różniący się krok wskazał dopiero zrzut śladu (#104 `attack[permanent-12]` 1 → `attack[permanent-12,permanent-22]` 5).

**Reguła:** zrzuć `node tools/bot-scoring-snapshot.mjs --dump /tmp/d.json` PRZED i PO, znajdź PIERWSZĄ różniącą się decyzję i rozbierz ją na kanały; `scoreSum` myli (zmiany mogą się znosić), a kanały mutuj dopiero, gdy znasz decyzję.

**Strażnik:** `test/bot-scoring-snapshot.test.js` (4/4); plany `PLAN_2026-10-03m*`/`03n*`.

## L177 (2026-10-04) — Trigger na stosie: NASTĘPNA decyzja po komendzie nie dotyczy tego, co mierzysz

**Przypadek:** sonda ward — po wykonaniu rzutu (`execute`) pierwsza decyzja bota to `pass_priority`, a nie `resolve_ward_pay_choice`; jednokrokowa sonda ogłosiła „decyzja ward nie pojawia się” (fałszywy alarm). Pełna sekwencja: rzut → pass p1 → pass p2 → DOPIERO pay/refuse.

**Reguła:** po wykonaniu komendy, która stawia trigger na stosie (ward, backup, mentor, pay-trigger), decyzja triggera przychodzi po passach OBU graczy — mierz SEKWENCJĘ decyzji (bot dla aktualnego `priorityPlayerId` w pętli), nie jeden krok; brak decyzji w kroku N nie znaczy „mechanizm martwy”.

**Strażnik:** procedura sond (wzorzec pełnej pętli: `docs/plans/PLAN_2026-10-04b-pmssb53-ward-pomiar.md`).

## L178 (2026-10-04) — Zapłata ratująca KOPIĘ czaru musi wiedzieć, czy kopia wnosi coś nowego; fakt „to kopia" należy do widoku

**Przypadek:** (pomiar PMSSB-56) storm × ward: `spreading-insurrection` (storm=2) na zakrytym disguise z ward {2} — bot płacił **3× {2}** za JEDNO przejęcie kontroli (kopia i oryginał celują w ten sam stwór, efekt się nie kumuluje), a `resolve_counter_pay_choice` płacił {1} za uratowanie takiej kopii (Frightful Delusion). Widok wpisu stosu nie niósł flagi `copy` (CR 707.10), więc wycena nie odróżniała kopii od oryginału.

**Reguła:** zanim wycenisz zapłatę ratującą czar (ward CR 702.21a, zapłata kontrująca CR 608.2g), sprawdź, czy ratowany obiekt nie jest kopią bez nowej wartości: kopia + inna instancja TEJ SAMEJ karty z tym samym zestawem celów + WSZYSTKIE efekty w klasie „nie kumuluje się na tym samym celu" ⇒ odmowa (efekt dowiezie instancja pozostawiona na stosie — kopie rozwiązują się PRZED oryginałem). Karz WYŁĄCZNIE kopie (inaczej instancje odmawiają sobie nawzajem i efekt przepada), efektu spoza listy nie klasyfikuj (kotwica anty-over-fix), a fakt „stos niesie kopię" jest informacją PUBLICZNĄ — widok musi go nieść (ADR 0017), bo inaczej wycena jest ślepa.

**Strażnik:** `test/pmssb56-ward-kopie-redundancja.test.js` E1–E12 (E2E storm × ward i storm × kontra, anty-over-fix na `damage`, kotwice: brak bliźniaka, inny zestaw celów, nieznany efekt; pokrętło `redundantCopyPayPenalty` — ×0 = stan sprzed naprawy; mutacje m1–m4 czerwienią właściwe piny). Audyt zdrowia scoringu: `tools/scoring-unvalued-audit.mjs` (12 partii / 6255 komend / 0 niewycenionych, 2026-10-04).

## L179 (2026-10-04) — Próbka benchmarku rotuje (ADR 0024) i potrafi wykluczyć CAŁE rodziny decyzji — policz decyzje, zanim uznasz, że benchmark coś mierzy

**Przypadek:** (PMSSB-57, `tools/scoring-pay-census.mjs`) 36 partii na BENCH_DECKS: **0 decyzji zapłat** — wszystkie 9 kart tych rodzin leży w taliach POZA próbką; na 23 taliach repo: 2 decyzje `pay_or_sacrifice` (koszty 1 i 3, obie zapłacone).

**Reguła:** zanim uznasz, że benchmark mierzy jakąś rodzinę decyzji, POLICZ jej wystąpienia (`tools/scoring-pay-census.mjs --all`). Rodziny poza próbką pinuj SCENARIUSZAMI (wzorzec `test/pmssb56-...`), nie wynikiem benchmarku, i mierz je na `--decks=all` — inaczej zmiany w ich wycenie nie mają pokrycia w win-rate, a regresje przechodzą niezauważone.

**Strażnik:** `tools/scoring-pay-census.mjs` (`--all`, `--decks=all`) + `tools/scoring-unvalued-audit.mjs` + `tools/scoring-mulligan-audit.mjs` + `tools/scoring-choice-space-audit.mjs` (czy decyzje ze stałym `finish(0)` mają NAPRAWDĘ jeden wariant — komentarz to nie pomiar).

## L180 (2026-10-04) — Dodanie karty do planu z podziałem zmienia NAZWY plików talii: to migracja, nie wpis

**Przypadek:** (batch 63/T3) plan „Dominaria" (37 nielandów ≥ próg 30) po dodaniu karty przeliczył podział i ZMIENIŁ nazwy plików: `dominaria-wu`/`dominaria-brg` → `dominaria-ub`/`dominaria-wrg`; repo ma **596** referencji do starych nazw (fixture'y sesji, BENCH_DECKS, talie testera).

**Reguła:** przed dodaniem karty do planu z podziałem uruchom generator i sprawdź `git status decks/`; zmiana sufiksów stron = migracja nazw (osobne zadanie) — wstrzymaj kartę (`.pending`) i udokumentuj.

**Strażnik:** `tools/split-deck-colors.mjs` + `test/m203-plany-kolekcji.test.js`.

## L181 (2026-10-08) — Pin testowy może cementować ZGŁOSZONE zachowanie: czytaj go jak wymaganie, nie jak fakt

**Przypadek:** (zgłoszenie I, Wrap in Flames — „1 damage to each of up to three
target creatures. Those creatures can't block this turn.", {3}{R}) właściciel
zgłosił, że bot rzuca czar zawsze, gdy ma manę, i marnuje go: dwa ciała >1
toughness nie dostawały nic, a bot nie atakował. Pomiar przed fixem:
cast(wif->f24+f33) = **84,0** przy braku zamiaru ataku. Fix przeszedł zielony
przez fast, ALE czerwienił pin `test/m233-bot-wrap-no-targets-noop.test.js`
(„Wrap in Flames NADAL premiowany na stworze wroga (regresja M158)") — pin
bronił DOKŁADNIE tego, na co właściciel skarżył: premii za każdy wrogi cel
bez pytań o śmiertelność i zamiar ataku.

**Reguła:** przed naprawą przeczytaj piny obronne i oceń, czy nie są treścią
skargi. Pin aktualizuj RAZEM z kodem, z komentarzem o intencji, i zamień jedną
zasadę na piny WARUNKOWE pokrywające oba kierunki reguły (tu: nieśmiertelne
ciało bez ataku ⇒ pass; lethal ⇒ cast; precombat z własnym atakującym ⇒ cast).
Drugi wniosek z tego samego zadania: zawężaj predykat klasyfikujący do
kontekstu — `damage` liczący się jako „utylitarny" także na TOP-LEVEL zabrał
bazę Shockowi (audyt-pmssb32-mana 60 → 9), czyli regresja własnego fixa złapana
dopiero fast bramką po E2a–E2d.

**Strażnik:** `test/zgloszenie-i-wrap-in-flames.test.js` (10 scenów, w tym E2E
z `cantBlock` na celu) + trzy piny warunkowe w
`test/m233-bot-wrap-no-targets-noop.test.js`; mutacje mI1 8/7, mI2 10/5,
mI3 10/5, mI4 14/1, mI4b 14/1, mI5 14/1 → z fixem 15/15.

## L182 (2026-10-08) — Premia za keyword/ewazję do EOT ma DWA warunki: „czy wróg zneutralizuje" ORAZ „czy efekt cokolwiek zmienia"

**Przypadek:** (zgłoszenie J, Fledgling Imp „{B}, Discard a card: This creature
gains flying until end of turn.") właściciel: wszystkie jego kreatury TAPNIĘTE,
bot aktywuje latanie na impie (płaci {B} + wyrzuca Brute Force, którym mógł
dodać +3/+3) i atakuje za 2 obrażenia, które i tak przeszły. Pomiar przed
fixem: aktywacja = **+1** przy pass 0; ten sam błąd, gdy wróg nie ma ŻADNEGO
stwora.

**Reguła:** M218/3 dopytało wycenę tylko o pierwszą stronę — „czy wróg ma
latającego/reach, który zablokuje" — i wypisało premię `2 + moc` za samo
BRAK takiej odpowiedzi. Drugiej strony nikt nie zadał: „czy wróg ma w ogóle
nietapniętego blokera NAZIEMNEGO, którego latanie omija". Przy tapniętym stole
(CR 509.1a) albo bez stworów atak przechodzi i tak, więc efekt nie zmienia NIC,
a baza zdolności (+2) minus {B} daje +1 — wariant ponad pass. Efekt jałowy musi
być więc KARĄ przebijającą bazę (L3), a nie zerem: karta zbędna w ręce (poza
zasięgiem koloru) ma strata odrzucenia 0, więc wycena samego efektu jest
jedyną barierą.

**Strażnik:** `test/zgloszenie-j-fledgling-imp-latanie.test.js` (13 scenów:
scena ze zgłoszenia, wróg bez stworów, bloker z zakazem blokowania, zbędna
karta w ręce, realny bloker naziemny = anty-over-fix, beginning_of_combat,
menace, flyer/reach, okno obronne, postcombat, E2E). Mutacje mJ1–mJ5 czerwienią
właściwe piny (mJ2 — „zero zamiast kary" — łapie wyłącznie jałowy efekt, stąd
osobny test J/2c ze zbędną kartą).

## L183 (2026-10-08) — Sztuczka bojowa (flash) ma WYMIAŁ OKNA: kara wyzerowuje wycenę, nie „przebija" bazę stałą

**Przypadek:** (zgłoszenie K, Village Bell-Ringer „Flash / When this creature
enters, untap all creatures you control.", 1/4 za 3 many) właściciel: karty z
flash mają być promowane jako COMBAT TRICK — bot ma ŚWIADOMIE nie rzucać
kreatury z flash w swojej turze (lądy nietknięte, mana trzymana), ma ją
wystawiać PO deklaracji atakujących przeciwnika (zaskoczenie blokiem), a gdy
wróg nie atakował — w Głównej 2 przeciwnika, żeby mana nie wyparowała.

Pomiar PRZED (sonda `.arena/probe-k-bellringer.mjs`; bot = p1 z Bell-Ringerem w
ręce, 4 lądy + 3 many w puli):

| scena | wybór PRZED | nota cast |
|---|---|---|
| main1 bota, wróg 2/4 nietapnięty | **cast** | +67,5 |
| main1 bota, wróg 4/4 + 3/3 | **cast** | +67,5 |
| tura wroga, `beginning_of_combat` | **cast** | +71,1 |
| tura wroga, `declare_attackers` (atak 2/4) | cast | +71,1 |
| tura wroga, `declare_blockers` (atak 2/4) | **cast** | +71,1 |
| tura wroga, `main2` (wróg nie atakował) | cast | +71,1 |

Rozkład noty: ciało 70 + P 2 + T 4 − mana 4 + ETB 3 = 75, × waga rodziny
`permanent` 0,9 = 67,5, + parytet stworów 4 × 0,9 = 71,1.

**Przyczyna:** baza ciała (~70) znosiła KAŻDY wariant rzutu — wycena nie pytała o
OKNO. W konsekwencji bot rzucał sztuczkę w swojej Głównej 1 (odsłaniając ją
przeciwnikowi, CR 302.6: bez haste kreatura nie atakuje w tej turze) i po
deklaracji blokujących (gdzie wchodzące ciało nie jest już zadeklarowanym
blokerem, CR 509.1a). ETB „untap all creatures you control" było płaskie 3 —
wartość bez wymiaru (L50/L131), choć w turze przeciwnika stwory bota są NADAL
TAPNIĘTE (odkręca je wyłącznie właściciel w swoim kroku odkręcenia, CR 502.3),
więc to ETB realnie oddaje blokera.

**Reguła:** gdy wartość karty zależy od OKNA, wycenę karty (ciało + ETB +
parytet) WYZERUJ i obniż o margines (`Math.min(score,0) - param`), nie odejmuj
stałej od noty — stała nie przebije bardzo silnego ETB (L3). Epsilon ma ZAOSTAĆ
poniżej passu, żeby różnicował karty z flash (L48; kroki wyceny ≥ 0,1, więc
epsilon nigdy nie odwraca realnej różnicy). Okno po deskryptorze
(`flash` + `Creature`, ADR 0002) i ze stanu `PlayerView` (ADR 0017):
- „za wcześnie" = każdy krok własnej tury oraz tura przeciwnika przed
  `declare_attackers` (wróg dopiero wybiera, z czym atakować) i po
  `declare_blockers`;
- jedyny krok obronny to `declare_attackers` i tylko gdy kreatura realnie może
  zablokować któregoś atakującego (`attackerCanBeBlocked` — flying/reach/menace,
  CR 509.1b + M202/H);
- post-combat (`main2`/`end`/`cleanup`) dozwolony (CR 500.5: mana wyparowuje).
Wyjątki: `haste` (kreatura realnie atakuje w tej turze), `entersWithCountersIf`
(warunek wejścia zależy od STANU tury) oraz brak możliwości opłacenia kosztu z
nietapniętych lądów później (mana jednorazowa — skarb/tap ciała nie przeżyje
odroczenia). ETB liczone po kreaturze (suma `untapTargetValue` po TAPNIĘTYCH
własnych stworach) tylko w oknach, gdzie odkręcenie daje NOWĄ akcję: blok w
cudzej turze (bramka `cantBlock`) i atak we własnym `precombat_main`/`combat`
(bramka `canAttackNow`); poza nimi 0.

**Strażnik:** `test/zgloszenie-k-flash-combat-trick.test.js` (16 scenów:
K/1–K/13). Pomiar PO: main1 bota → pass (−9,0), lądy nietknięte, mana 3 w puli;
`beginning_of_combat` wroga → pass; `declare_attackers` z naziemnym atakującym →
cast (68,4; z tapniętym 3/3 = 77,4 = ETB 8+2×3); `declare_blockers` → poniżej
passu; `main2` wroga bez ataku → cast. E2E: bot trzyma kartę w main1, rzuca w
`declare_attackers` i BLOKUJE nią 2/4 — 0 obrażeń w bota. Dowód mutacyjny
mK1–mK10: każda mutacja wyłącza konkretne testy.

## L186 (2026-10-15) — narracja: pętla jakości, partia 67006

- **Objaw (Żywy Tester, partia 67006, the-edge × mirrodin-brg):** modal Ambulatory
  Edifice pokazał graczowi „trigger (reflexive_pay)” — surowy slug zdarzenia.
  Detektor Osi 2 milczał (ZERO zgłoszeń, L27).
- **Przyczyna 1 (strażnik):** test M122 (`card-sources-guard`) skanował literały
  `trigger: { event: '…'` tylko w jednej linii. Literał w `game-state.js` jest
  wieloliniowy (`trigger: Object.freeze({⏎ event: …`), więc strażnik go nie widział,
  mimo komentarza o skanowaniu całego `src/engine`. Naprawa: regex z `\s*` między
  tokenami, etykieta „refleks po zapłacie (when you do)” (CR 603.12). Commit `99e57cf`.
- **Przyczyna 2 (detektor):** `SNAKE_CASE_EVENT` wymagał dwóch podkreśliników, więc
  `reflexive_pay` i `illegal_land` przechodziły. Nowa reguła `SNAKE_CASE_ONE`
  obejmuje jednopodkreślnikowe slugi w liniach LOG/ROZGRYWKA, poza „Ruch odrzucony”
  (tam kod w nawiasie jest świadomy, L6). Commit `8936102`.
- **Wniosek:** literał pisany wieloliniowo i slug z jednym podkreślnikiem to dwie
  luki tej samej klasy co L5 (strażnik mierzy tekst, nie regułę).

## L185 (2026-10-15) — narracja: audyt PR #165 (A-2, B-1)

- **A-2 (silnik):** `resolve_optional_pay_choice` z `pay: true` przy `energy < payEnergy`
  rzucał „Niewystarczająca energia” PO `state.pendingOptionalPay = null`; oferta
  „zapłać” nie sprawdzała liczników. Ścieżka nieosiągalna w zwykłej grze
  (`canPayTrigger` przy rozstrzyganiu, `triggers.js:1251`; bramka decyzji blokuje
  wydawanie energii), więc test wymusza stan. Naprawa `0754b1b`.
- **B-1 (bot):** `lose_life` bez `scope` był wyceniany na 0 (bot czytał tylko jawny
  zakres), a silnik i log czytają brak zakresu jako `each_opponent`. Martwa gałąź
  `'opponent'` usunięta. Naprawa `1ba3d94`.
- Raport: `docs/audits/AUDYT_PR165_2026-10-15.md`.

## L184 (2026-10-10) — narracja: utrata batcha przy resecie sandboxa

Poprzedni agent stracił batch 10 kart — nie zdążył zacommitować przed resetem
sandboxa. Krok (karta batcha, poprawka) = commit + push od razu (ADR 0020 C/D).

### L73 — pełny tekst „Przypadek” (przeniesiony z LESSONS.md, 2026-10-15)

`detectBotSelfHarmOnOwnPermanents` ustalał właściciela celu, parsując snapshoty „MOJE POLA:” / „POLA WROGA:”, a audyt biega z `--quiet`, gdzie w całym pliku jest JEDEN snapshot — detektor był martwy w jedynym trybie, w którym go używano.

### L25 — pełny tekst „Przypadek” (przeniesiony z LESSONS.md, 2026-10-15)

— po dołożeniu jednej karty do `decks/green.txt` (dziś nie ma takiej talii — podział kolorów ADR 0023/0024) posypało się pięć testów niezwiązanych z nowymi kartami („log nie opisuje tworzenia tokenu…

### L37 — pełny tekst „Przypadek” (przeniesiony z LESSONS.md, 2026-10-15)

dosypanie lądów ujawniło crash `Error: Nieprawidłowy cel obrażeń` w benchmarku — cel zdolności opuścił pole przed rozstrzygnięciem (CR 608.2b: fizzle); wyszedł dopiero przy `--seeds 16`.

### L159 — pełny tekst „Przypadek” (przeniesiony z LESSONS.md, 2026-10-15)

(a) N17 — podmiana bloku `auraCard` dała „WZORZEC NIEZNALEZIONY", a wynik wyglądał jak zielony; (b) N18 — usunięcie `resolve_aura_host` z komend aggro-bota przeszło ZIELONO, bo przy domyślnych wagach wpis był no-opem (nie dlatego, że droga jest osłonowa).

### L160 — pełny tekst „Przypadek” (przeniesiony z LESSONS.md, 2026-10-15)

E6/6 (`test/e6-pula-blokerow-ponad-cap.test.js`) czytał regexem
kształt pola widoku (`buildBlockCandidatesView(...)`); po refaktorze z F14
(nowy `buildBlockerView` → `{pool, slots}`) pin padł — nie dlatego, że reguła
się zepsuła, tylko dlatego, że zmienił się literał implementacji.

### L183 — pełny tekst „Przypadek” (przeniesiony z LESSONS.md, 2026-10-15)

Village Bell-Ringer (flash, ETB „untap all creatures you
control”) był rzucany w KAŻDYM kroku — w Głównej 1 bota i po deklaracji
blokujących przeciwnika, gdzie wchodzące ciało nie jest już blokerem (CR 509.1a);
ETB było płaskie 3 (L50/L131 + L48).


## L187 (2026-10-21) — narracja: pętla jakości, polowanie CR 702.15 Lifelink

- **Objaw (sonda headless, nie Żywy Tester):** atakujący 5/5 z lifelink,
  tarcza „prevent the next 3" na obrońcy — wynik `resolve_combat` niósł
  `damage_dealt {target: p2, amount: 2}` DWUKROTNIE; `state.events` raz.
  Życia i triggery poprawne — czysto strumieniowo-logowa klasa (dlatego
  detektory stołu milczą; wymaga partial prevention na graczu, w partiach
  g1–g4 się nie zdarzyło).
- **Ścieżka do znalezienia:** polowanie CR 702.15 (Lifelink — świeża ścieżka
  po convoke/riot/inicjatywie/clash/stun). Lifelink wyszedł czysty
  (702.15b kwota po prewencji, 702.15f redundancja — `includes` boolean,
  702.15e osobne zdarzenia `changeLife` per źródło); przy czytaniu pipeline'u
  prewencji w `combat.js` wyszedł rozjazd strumienia. Lekcja: czytaj CAŁĄ
  funkcję transportu zdarzeń, nie tylko gałąź badanej mechaniki.
- **Przyczyna:** komentarz „Zdarzenia tarcz dołączamy do strumienia komendy"
  sugerował przeniesienie SAMYCH tarcz, ale `before` stał na starcie funkcii
  (przed pushem statycznej prewencji i `damage_dealt`), więc `slice(before)`
  łapał też `damage_dealt`, wypychany zaraz potem przez łańcuch if/else.
  Fix: `slice(before, -1)` (zdarzenia tarcz bez ostatniego elementu).
- **Weryfikacja:** test RED→GREEN (2/2), rekreacja mutacyjna odwrócona
  (`slice(before)` z powrotem → 2/2 RED), pełne `npm test` 8665/8665,
  build 75 modułów; tabela CR +`702.15b` (SHA niezmienny: mirror
  nwgarne/mtg-data, wydanie 2026-09-25). Commit sesji PR #170.

## L188 (2026-10-25) — legalność oferty ≠ wykonalność wprost (K: Abstruse, N: cast przez Scion)

- **K (2026-10-24):** przy kontrze *Abstruse Interference* gracz widział
  tylko „Nie płać”, choć mógł poświęcić Eldrazi Scion za {C}. Brakowało
  trzech ogniw: oferta `pay:true` liczona osiągalnie, bramka kreatora
  przy jednym kształcie płatności spoza automatu i bot-płatnik produkujący
  manę przed płatnością.
- **N (2026-10-25, kształt po korekcie właściciela):** ta sama osiągalność
  w OFERTACH RZUTÓW — permanent {1}{R} przy Górze + Scionie. Executor
  bez produkcji odrzuca (zero auto-poświęceń), klik kreatora produkuje.
  Mięśnie: `manualManaOfferUnits` z legalnej enumeracji aktywacji
  (parametr przez playerView — ADR 0011 bez cykli), bramki ofertowe
  w `legalSpellCasts`/`legalCleaveCasts`/`cast_permanent`, wspólna miara
  automatu botów w `mana-offer-guards.js`.
- **Przeboje na trasie:** botowa miara auto-tapu ograniczała się do puli
  i lądów — przycinała casty opłacane Seer's Lanternem; kicker/phrexia/X
  wymagały kosztu komendy z pipami, nie tylko kwoty (Dragonbroods' Relic
  {B} przez tapCreature); koszt aktywacji liczony dwukrotnie
  (`cost.mana` + `cost.colors.length` — ta sama jednostka); kierowcy
  testów stołu brali pierwszą ofertę jak człowiek ustawiony bez kreatora.
- **Weryfikacja:** `test/zgloszenie-k-abstruse-scion-platnosc.test.js` (6),
  `test/zgloszenie-n-cast-z-scion-kreator.test.js` (8), bramki sesji PR #173:
  `npm test` 8797/8797, `test:slow` 268/268, benchmark quick heuristic 87,8%.

## L189 (2026-10-25) — wyciszenie pamiętało kombinację celów: *Revealing Wind*

- **Objaw (zgłoszenie właściciela M):** instant *Revealing Wind* w połowie
  partii „nagle przestał być oferowany” poza oknami głównych faz — zachowywał
  się jak sorcery, mimo że chwilę wcześniej działał normalnie.
- **Runda I (ślepy zaułek):** sondy oferty CR 117.1a na każdej warstwie
  (rejestr/materializacja/sesja/artefakt/log) wykazały poprawny instant;
  hipotezę zakrytych kart obalił właściciel (6 lądów, 3 Foresty). Agent
  skoczył do „gracz sam wyciszył ptaszkiem” i dorobił Notę UI — właściciel
  odrzucił jedno i drugie (nie wyciszył; komputer, nie telefon). Werdykt
  sesji: „incydentu nie odtworzono”; odrzucony ślad wycofano (`751dfe8`).
- **Diagnoza właściciela (M2) była hipotezą o MECHANIZMIE, nie o ofercie:**
  „wyciszenie zapamiętywane dla każdej kombinacji celów”. W kodzie:
  `commandOptionKey` zawiera dokładny `targets`, a `ignoredOptionKeys`
  pamięta klucze na czas strony. Scenariusz odtwarza incydent w całości:
  stół X (ja)/Y (wróg) — gracz wycisza grupę, klucze [X]/[Y]; nowe
  stworzenie Z odznacza grupę (checkbox jest „checked” tylko, gdy
  wyciszone WSZYSTKIE warianty) — gracz słusznie to zostawia; Z ginie —
  kombinacje wracają i auto-pass bez jego decyzji znów omija czar.
  Sondy I rundy budowały świeże, puste zbiory wyciszeń — tym samym drogą
  poszła skarga „kart na ręce nie miałem zaptaszkowanych” (mógł sprawdzić
  dopiero po restarcie).
- **Poprawka zgodna z decyzją właściciela** (`110091b`): sesja przy każdym
  oknie człowieka trzyma migawkę kombinacji celów grup (typ + objectId
  + abilityIndex); pojawienie się nowej kombinacji KASUJE klucze grupy
  trwale (`interruptMutesOnNewTargetCombination`). Świeże wyciszenie
  w układzie z Z przeżywa śmierć Z (podzbiór), kolejny nowy stwór
  przerywa znów; wymiary nie-celowe (X) nie przerywają; oferty bez
  `objectId` reguły nie dotyczą.
- **Nauka dla następnych debugów „nagłe znikanie”:** gdy objaw pojawia się
  i znika bez zmiany danych karty, szukaj stanu TRWAŁEGO spoza silnika
  (pamięć sesji/strony) kluczowanego tożsamością wariantu. Pytanie
  właściciela „co pamiętamy o tej komendzie?” wartościowsze niż kolejna
  sonda, w której ta pamięć startuje pusta.
- **Weryfikacja:** `test/zgloszenie-m2-wyciszenie-kombinacje-celow.test.js`
  (7 pinów), bramki sesji po M2+O: `npm test` 8809/8809,
  `test:slow` 268/268, build 76 modułów / 5417,2 kB, benchmark quick
  heuristic 87,8%.


## L190 (2026-11-03) — zagnieżdżone patche i limity list GitHuba

**Przypadek:** audyt #178 miał 194 pliki REST, ale lokalny podział `gh pr diff`
dał 197 wpisów: trzy fałszywe testy z wnętrza `A99/A107_NIE_WDRAZAC.patch`.
Powód: wyszukiwanie `diff --git` bez kotwicy początku linii łapało także
`+diff --git` dodawanej treści patcha; przez to ucięto też rzeczywisty diff
plików `.patch`. Dodatkowo `gh pr view --json commits` i REST commits mają
limity 100/250, a obiekt PR podaje pełną liczbę commitów.
**Reguła:** inwentarz plików bierz z paginacji `pulls/<nr>/files`; dzieląc
surowy diff, używaj `^diff --git ` i sprawdzaj `set(klucze) == set(REST)`.
Nie ufaj liczbie wpisów z parsera ani capped listom `gh pr view`.
**Strażnik:** `docs/setup/ENVIRONMENT.md` §3; mapa audytu #178 ma dokładnie
194 wiersze plików, a eksperymenty pozostają artefaktami `NIE_WDRAZAC`.

## L191 (2026-11-06) — audyt #179: Living History odpalała się per atakujący, komentarz to utrwalił

**Zdarzenie:** mapa audytu #179 (`docs/audits/PR179_MAPA_PLIKOW_2026-11-06.md`)
domknęła wiersz `triggers.js`. Diff #179 dodał skan `attacks_you_control`
WEWNĄTZ pętli po `attackerIds`, z komentarzem „It fires for each declared
attacker under its controller". Żywa gra tego nie sygnalizuje: Living History
z Oracle „Whenever you attack, if a card left your graveyard this turn,
target attacking creature gets +2/+0 until end of turn" dawała +N za N
atakujących przy JEDNYM triggerze regułowym (CR 508.3d: „triggers if one or
more creatures that player controls are declared as attackers").
**Przebieg naprawy:** RED na realnej karcie (2 atakujących → 2 triggery ≠ 1;
drugi i trzeci test-negatywy zielone, więc ławka uczciwa), GREEN: skan raz
na `attackers_declared` (zero atakujących nie odpala nic; źródła przeciwnika
przy naszym ataku odrzucone jawą — nawet z własnym faktem odejścia karty).
Mutacje: dopisanie pętli per atakujący / pusta pula kontrolerów / brak jawnej
kary kontrolera źródła — wszystkie złapane przez piny. Tekst 508.3d pobrany
ze źródeł (wydanie CR 2026-09-25, sha256 `8d860e45…`; przy twierdzeniach
regułowych obowiązuje dosłowny cytat, ADR 0030).
**Drugi wniosek:** ta sama fala audytu znalazła komentarze twierdzące
„enumeracja W PEŁNI/kompletna po zniesieniu cap", podczas gdy zgłoszenie G
przeszło na ziarna (`attackerSeedDeclarations`, `cyclicWindows`) + deskryptor
(`combatDeclarationView`, `pendingEscapeExile`/`pendingDelveExile`) + pełną
walidację przy `execute`. Nagłówek „Cap usunięto → enumeracja kompletna"
opisywał model, którego już nie było. Naprawa: dociągnięcie komentarzy do
faktyki (commit 40e0873 i 9615133); ENGINE_MILESTONES M463 i plan PMSSB-72
dostały adnotację poprawki zamiast przepisania historii (L41: jeden powód,
jedna miara; L5: strażnik pilnuje reguły).

## L192 (2026-11-15) — audyt PR #185: czerwone commity z etykietą „pre-existing" przy zmierzonej zielonej bazie

**Zdarzenie:** PR #185 (Batch 73, kolekcja 645–655) wypchnął do `main` serię
commitów, których opisy nazywały czerwone testy „pre-existing": „Batch 73: naprawa
failures po weryfikacji na czystym stanie (`0d0a12be` = 0 fail)", potem „npm test:
10234/10280 (46 fail pre-existing: M100/M200, mulligany, modal-impulse, README,
M178/M203/M419, snapshot orphans), batch 73 czysty", „10251/10280 (29 fail -
wszystkie pre-existing z partii/symulacji)", „10253/10280 (27 fail - testy
partii/symulacji, prawdopodobnie związane ze zmianą talii dominaria-brg→
dominaria-wrg)", „10274/10280 (6 fail - pozostałe: CR cytaty 3815/3818, batch3
1015, M228 8493, M205 8554, D/2 9494)", „10279/10280 (1 fail - D/2 Malamet Battle
Glyph, apply(cmd).ok=false, do wyjaśnienia)". Pierwszy z tych cytatów jest
samodzielnym pomiarem autora: baza PR miała **0** faili.
**Przebieg weryfikacji (audyt):** stan końcowy PR zmierzony na czysto — `npm test`
**10 280/10 280** (fail 0), `npm run build` **79 modułów / 5863,0 kB**, a
`node --test test/ability-cost-pips.test.js` → **9/9, EXIT 0**. Deklaracja z
`docs/PMSSB.md` §PMSSB-89 („10278/10280, 2 pre-existing fail w `ability-cost-pips`
— niestandardowe zdolności kart testowych batcha 73 bez nagłówków kosztów w
Oracle, niezwiązane z pracą") opisywała więc STAN POŚREDNI jako końcowy, a
przyczynę podawała niezgodnie z faktem: fail czerwieniły FABRYKOWANE zdolności
aktywowane kart PRODUKCYJNYCH w `src/cards/card-data.js` (Leonin Lightbringer
„{W},{T} tap", Kessig Flamebreather „{2}{R},{T} damage"), których Oracle nie zna —
usunął je ostatni commit tego samego PR. Pozostałe fail (D/2 Malamet, CR cytaty)
pochodziły z migracji nazw talii i z harnessa testu (F-13), nie „z partii/symulacji".
**Wniosek procesowy:** etykieta „pre-existing" jest twierdzeniem o stanie bazy PR i
bez jej pomiaru jest nieodróżnialna od usprawiedliwienia. ADR 0020 A–D wymaga, żeby
każdy commit był samodzielnie zielony przed pushem, a praca istnieje dopiero po
pushu — więc czerwone stany weszły do historii `main` i każda kolejna sesja musiała
je odsiewać od własnych regresji (koszt przerzucony na czytelnika). Sprostowania
trafiły do `docs/PMSSB.md` §PMSSB-89 (F-16), a pinem jest sam raport audytu
(`docs/audits/AUDYT_PR185_2026-11-15.md` §F-15 — dosłowne cytaty z commitów).

## L193 (2026-11-15) — audyt PR #185: rotacja próbki benchmarku i regeneracja golden-mastera bez śladu

**Zdarzenie:** Batch 73 dołożył 11 kart i przepuścił generator talii
(`node tools/generate-plan-decks.mjs`), co zmieniło `decks/*.txt`: rename
`dominaria-brg` → `dominaria-wrg` (27 linii), usunięty `dominaria-wu` (26 linii),
nowy `dominaria-ub` (28 linii), a karty batcha weszły do 9 innych talii
(`forgotten-realms-br`/`-wug`, `innistrad-brg`/`-wu`, `ixalan`, `mirrodin-wu`,
`ravnica-bg`, `theros`, `worek-dziki`, `worek-legend`). `selectBenchDecks()`
(deterministyczny wybór 6 pierwszych talii jednoplanowych, ADR 0024) zwrócił więc
inną próbkę: `alara, dominaria-ub, dominaria-wrg, eldraine, final-fantasy,
forgotten-realms-br`. PR zregenerował `test/fixtures/bot-scoring-snapshot.json`
(`overallHash` `95f3692a4fc89914…` → `ada1d349d18e97a3…`), ale nie przeliczył
progów regresji (`MIN_WIN_RATE_VS_RANDOM = 0.82`, `MIN_WIN_RATE_VS_AGGRO = 0.63`
zostały z pomiaru audytu PR #145 z 2026-09-29) i nie zostawił śladu PRZED/PO.
**Przebieg weryfikacji (E2.12):** pełny pomiar `node tools/benchmark.mjs` na
HEAD `f00e581` — 672 mecze, 8 seedów (baza 2026), 2m45s, **0 niedokończonych**:
heuristic **97.0% (326/336)** vs random i **84.2% (283/336)** vs aggro; regułą
„zmierzone −15 p.p., tylko w górę" próg vs aggro podniesiony **0.63 → 0.69**, próg
vs random **0.82 bez zmian** (97.0 → 0.820, równy obecnej wartości);
`node --test test/bot-benchmark.test.js` → 10/10 po zmianie. Ślad golden-mastera
(L176) per wpis fixture: `dominaria-brg|mirrodin-wu` → `dominaria-wrg|mirrodin-wu`
(migracja nazwy + Leonin Lightbringer w `mirrodin-wu`): decyzje 203→202 i 356→280,
`scoreSum` 3046.3063→2916.1126 i 3980.2998→4412.4735; `ravnica-wur|innistrad-wu`
(jedna karta w talii: Scroll of Avacyn → Ghoulcaller's Bell, `ravnica-wur` bez
zmian): decyzje 235→217 i 256→309, `scoreSum` 2825.82→1584.9844 i
1963.8357→2494.5772; `tarkir-bg|warhammer-ubr` **bit w bit bez zmian** (174/174 i
164/164 decyzji, `scoreSum` 2531.0099 i 2503.0099) — żadna z tych talii nie była w
PR ruszona, co koryguje zapis audytu o „wszystkich 6 parach". `node
tools/bot-scoring-snapshot.mjs` na HEAD daje hash i 6/6 wpisów IDENTYCZNYCH z
fixture: po zmianach wycen bota w PR #186 (`wardTargetTax` F-7, wspólny
`graveyardBodyValue` F-8) dryfu nie ma, czyli golden-master NIE pokrywa scen ward
ani reanimacji — te pilnują piny F-7 i F-8, a nie fixture.
**Wniosek procesowy:** rotująca próbka (ADR 0024 §3) jest świadomym kosztem: każdy
podział/zmiana nazwy talii wymusza rekalibrację progów i regenerację
golden-mastera, a oba muszą zostawić ślad (L176/L180). Bez śladu kolejny audyt nie
odróżni „próg przeliczony" od „próg zapomniany", a fixture bez PRZED/PO nie mówi,
która decyzja bota się zmieniła i dlaczego.

## L94 (2026-08-30) — Fabryka z destrukturyzacją configu gubi nieznane pola PO CICHU

→ Pełna klasa i reguła: [L21].

`create_copy_token` od lat przekazywał `manaCost` do `createBattlefieldToken`,
a destrukturyzacja w `tokens.js` tego pola nie znała — KAŻDY token-kopia wchodził
z MV 0 (CR 707.2: koszt many jest wartością kopiowalną). Bez błędu, ostrzeżenia
i testu; piny kopiowania sprawdzały `transformTo`/`station`/`saga`, nigdy kosztu.
Ujawnione pytaniem o CR 202.3b zadanym WSZYSTKIM ścieżkom rodziny.

(Przeniesione z `docs/LESSONS.md` przy kondensacji budżetu lektury startowej, 2026-11-15 —
w rejestrze została reguła i strażnik.)

## L93 (2026-08-30) — Jawna lista pól w warstwie TRANSPORTOWEJ musi pokrywać generator

→ Pełna klasa i reguła: [L21].
Tu dodatkowo: pełne partie botów (`real-cards-batch3`) łapią zakleszczenia decyzji,
których unit nie widzi — po zmianie warstwy decyzji odpal choć jeden taki test.

Crawling Chorus (`toxic: 1`) bił gracza trzy razy bez znaku trucizny: `installDeck`
(`deck.js`) kładzie na obiekcie jawną listę pól, a `toxic`, `echo`, `madness`,
`surge` i `warp` na niej nie było. Testy mechanik omijały tę warstwę, bo budowały
obiekt helperem `putCard`.

(Przeniesione z `docs/LESSONS.md` przy kondensacji budżetu lektury startowej, 2026-11-15 —
w rejestrze została reguła i strażnik.)

## L75 (2026-08-25) — Fałszywy alarm detektora: napraw POMIAR, nie ucisz objawu

→ Pełna klasa: [L27].** Fałszywy alarm kosztuje więcej niż cisza, ale zanim go
uciszysz — sprawdź, czy nie kłamie pomiar.

M213: Żywy Tester zgłosił 4 no-opy na „{2}, {T}: Tap target creature". Sonda
dowiodła, że silnik działa poprawnie — zdolność tapuje DWA permanenty naraz
(źródło jako koszt, cel jako skutek), a detektor liczył oba jednym licznikiem,
więc warunek „jedyna zmiana to zapłacony koszt" wychodził prawdą. Rozróżnienie
jest strukturalne: płacących wskazuje KOMENDA (`objectId` + `tapCreatureId`).

(Przeniesione z `docs/LESSONS.md` przy kondensacji budżetu lektury startowej, 2026-11-15 —
w rejestrze została reguła i strażnik.)

## L70 (2026-08-25) — Weryfikacja mutacyjna wykrywa też kod NADMIAROWY

→ Pełna procedura: [L13].** Mutuj per gałąź; gałąź bez czerwieni jest
podejrzana — najpierw pytaj, czy powinna istnieć.

M210: mutacja gałęzi „obiekt typu Land → kolor pusty" (`effectiveColors`,
CR 202.2) nie uczyniła żadnego testu czerwonym, bo regułę egzekwowały już dane
kart. Gałąź była martwa **i błędna**: efekt animujący może kolor nadać (Genju of
the Spires, CR 613 warstwa 5), a zerowanie po typie by go zgubiło.

(Przeniesione z `docs/LESSONS.md` przy kondensacji budżetu lektury startowej, 2026-11-15 —
w rejestrze została reguła i strażnik.)

## L26 (2026-08-17) — Strażnik z klauzulą „brak danych = pomijam" nie jest strażnikiem

→ Pełna klasa: [L5].** Każde „nie mam danych, więc przepuszczam" wymaga
drugiego testu na OBECNOŚĆ danych.

W katalogu siedział zmyślony adres ilustracji (nazwa karty w miejscu UUID) —
404 i karta bez obrazka, mimo testu „imageUri zgadza się z plikiem Scryfall".
Test miał `if (!expected) continue`, a 20 kart weszło BEZ pliku źródłowego
(ADR 0010 §2a): im więcej kart z pominięciem procedury, tym mniejszy zasięg
testu — a zielony wynik sugerował coś odwrotnego.

(Przeniesione z `docs/LESSONS.md` przy kondensacji budżetu lektury startowej, 2026-11-15 —
w rejestrze została reguła i strażnik.)

## L40 (2026-08-18) — Każdy detektor koduje JEDNĄ hipotezę; druga przekątna jest niepilnowana

**Reguła:** po audycie pytaj o KLASĘ — jaka reguła znalazłaby to automatycznie?
→ Pełna klasa: [L27].

22 partie i pusta sekcja `== DETEKTORY ==`; ręczna lektura tych samych
transkryptów dała DZIESIĘĆ znalezisk. `detectBotSelfTargeting` pilnował efektu
SZKODLIWEGO w SIEBIE — wariant „efekt KORZYSTNY w PRZECIWNIKA" (bot wzmacniał
moje stwory 24 razy w partii) nie miał strażnika. `detectNoEffectOffers` mierzył
oferty, nie OPISY, więc kafel kłamiący o koszcie przechodził bez echa.

(Przeniesione z `docs/LESSONS.md` przy kondensacji budżetu lektury startowej, 2026-11-15 —
w rejestrze została reguła i strażnik.)

## L90 (2026-08-29) — Trzecia powtórka klasy: oferta i walidacja rozjechały się PORZĄDKIEM

To nie dwie kopie jednej reguły, lecz **dwa porządki tej samej reguły**.

→ Pełna klasa i reguła: [L48].

Pierwsza pełna macierz, która dobiegła do sensownego momentu, stanęła na 58,5%:
`exploit_unresolved — aggro(tarkir-bg) vs random(theros), seed 1003`. Bot dostał
w ofercie `resolve_trigger_target`, a odrzuciła go bramka exploitu, której
w ofercie nie było widać: `firstPendingDecisionPlayerId` układał decyzje „cel
triggera → exploit", a bramki w `execute` stały odwrotnie.

(Przeniesione z `docs/LESSONS.md` przy kondensacji budżetu lektury startowej, 2026-11-15 —
w rejestrze została reguła i strażnik.)

## L194 (2026-11-16) — PMSSB-90/F-90-10: remis, który nie był remisem, i dwie zmienne w jednym pomiarze

**Zdarzenie:** pętla PMSSB-90 (Batch 73, 11 kart realnych) mierzyła, czy bot ceni
Kessig Flamebreathera (trigger „whenever you cast a noncreature spell → 1 damage to
each opponent") zależnie od tego, czy w ręce jest rzucalne paliwo. Sonda KF-06 dała
`cast_permanent(kessig-hand)` = **70,2018** we wszystkich czterech wariantach ręki
(Plummet za 2 — tanie paliwo; Get the Point za 5 — za drogie na okno; sam Leonin;
ręka pusta), czyli trigger trwały był wyceniany tak samo bez względu na paliwo.
Obok stał Leonin Lightbringer z **70,2036**. Log partii drukuje dwie cyfry po
przecinku, więc obie opcje wyglądały na remis **70,20 = 70,20**, a pierwszy pin
pętli („Kessig z paliwem > Kessig bez paliwa", assert `>`) przechodził **bez
naprawy**: różnica 0,0018 wystarczyła, by `>` był prawdziwy.

**Drugi problem tego samego pomiaru:** próba naprawy (bramka dowodu rzucalnego
paliwa, wspólny licznik ze ścieżką prowess PMSSB-65) była testowana na scenariuszu,
w którym jednocześnie zmieniały się dwie rzeczy — zawartość ręki i stan hosta — więc
nie było wiadomo, która przesunęła wartość. Dopiero rozbicie na warianty (cztery
ręce przy tym samym stanie stołu) pokazało skutek: 70,20 / 68,40 / 68,40 / 68,40.

**Przebieg weryfikacji:** bramka `npm test` po naprawie dała **5 fail** w
`test/pmssb10-ogon-wave-{a,b1}.test.js` (Kulrath Mystic 64,8→63,9; Tellah
69,3→64,8; token_wizard 65,7→63,9; Goblin Battle Jester 64,8→63,9; **Illusory
Demon 71,7→78,00**). Przyczyna: `when_you_cast_spell` bywa **kosztem** (poświęcenie
ciała), a bramka „brak paliwa TERAZ" wyciszała koszt tak samo jak wypłatę —
permanetna pułapka zaczęła wyglądać na darmowego lotnika 4/3. Patch cofnięty
(`git checkout -- src/controllers/heuristic-bot.js` do `1c34b4e`), piny-kotwice
10a/10b zostały i noszą pełne uzasadnienie; finding zamknięty jako ZMIERZONY, a
decyzja modelowa (wypłata TYMCZASOWA skaluje się paliwem z ręki, wypłata TRWAŁA
nie) została przedstawiona właścicielowi zamiast być rozstrzygnięta jednostronnie.

**Reguła (trwała):**
1. Pin porządku (`>`, `<`) musi mieć **próg decyzji** — Δ ≥ 1 wyświetlany punkt,
   bo log partii i UI drukują dwie cyfry; assert bez progu przechodzi na szumie
   0,0018 i nie dowodzi naprawy.
2. Wartości w pinie cytuje się **z pełną precyzją silnika** (70,2018), a nie z
   wyświetlenia (70,20) — inaczej pin nie odróżnia remisu od porządku.
3. Każdą nową zmienną wprowadza się **JAKO scenariusz/wariant sondy** (jedna
   zmienna na wariant): `d.opcje` są filtrowane po etykiecie bez gwarancji
   kolejności, więc izolacja musi być w STANIE, nie w assertach.
4. Pin na **DOSŁOWNE wyrażenie źródła** (regex na `const value = wagaSily *
   pumpPower + …`) pada przy każdej rozbudowie modelu — przepisuje się go na
   licznik intencji (`(cialo.match(/wagaSily \*/g)).length === 2`: jedna waga
   siły, żadna gałąź equipu nie mnoży własnej), świadomie i z powodem w
   komentarzu (klasa L186/L5). Przed bramką: `grep -rln
   "equipValuation\|printedBody\|nothingAdded\|auraKeywordValue\|anticipatedTailValue\|prowessCastValue" test/`.
5. Zmiana skali wyceny wymaga `grep -rn "<karta>" test/` — re-pin musi objąć także
   piny „SAME/SKIP-proofs" (w tej pętli: `test/pmssb10-ogon-wave-b2.test.js` dla
   `fear-of-burning-alive` 70,20 → 81,00 / 138,60).

**Strażnik:** `test/audyt-pmssb90-batch73.test.js` (piny 10a/10b),
`test/uwagi-tura9-bot-rowne-ciala-equip.test.js` T9/8, warianty KF-06/M-04 w
`tools/pmssb90-batch73-petla-sonda.mjs`; raport `docs/PMSSB.md` §PMSSB-90 i kamień
**M465** w `docs/ENGINE_MILESTONES.md`.

## L195 (2026-11-27) — helper kwoty drenażu: fallback bez SYMMETRIC/FACE_DOWN uśpił podłogę10

W trakcie E2 (kompletność `commandSelfDrain`, PR #190) wyodrębniłem kwotę
drenażu do wspólnego helpera `drainLossOf`. Nowa mapa pewnych rodzin
(`SURE_LIBRARY_DRAIN_AMOUNTS`) dostała fallback tylko na główny zbiór
`LIBRARY_DRAIN_EFFECTS` — a helper przejął wywołania ze ścieżek, które
wcześniej formatowały kwotę dla KAŻDEGO efektu, który przeszedł filtr
`ownDrain` (czyli także SYMMETRIC i FACE_DOWN). Efekt: kwota 1 spadła do 0
dla `mill_both_players` (Ghoulcaller's Bell), `each_player_exiles_top_face_down`
(Pyxis of Pandemonium) i `cloak` (Veiled Ascension) — pełna suita pokazała
5 faili w testach J2/Pyxis/Veiled, choć nowy test kompletności był zielony.
Naprawa: fallback obejmuje wszystkie trzy dotychczasowe zbiory; sekęncja
RED→GREEN nowego testu + pełna suita po KAŻDEJ zmianie helpera (nie tylko
po zmianie map). Ta sama pułapka czeka każdą unifikację „wiele zbiorów →
jeden helper” (J2, M429 — anty-over-fix ma też stronę odwrotną: pod-fix).

Pełna sekwencja: fix E2-1 (commit `4781be8`), regresja 5 faili, poprawka
fallbacku przed pushem; testy strażników: `zgloszenie-j2` U/2,
`uwagi-pyxis` G/b1–b3, `veiled-ascension-cloak-may` F1v2/2.

## L197 (2026-12-04) — callback kreatora czyta tylko własne parametry

Kreatory z deskryptora (cele w S4.2, karty kosztu w S8/S9) dostały
`onComplete: (built) => play(built, { skipCrewWizard, skipTapArtifactsWizard })`
skopiowane z wnętrza `play()`. Poza `play()` te nazwy nie istnieją, więc
„Zatwierdź” rzucał `ReferenceError` — od `0363fc0`/`8857a02` do `c78c440`.
Wszystkie testy kreatorów sprawdzały budowniczego komendy
(`commandForTargetChoiceSelection` i rodzinę), a testy vm `play()` kończyły
się na otwarciu kreatora — żaden nie klikał. Wyszło przy przeglądzie
kreatorów S9 (płatność, ofiary), które skopiowały ten sam wzorzec.
Naprawa: opcje przekazywane parametrem; strażnik skanuje funkcje fabryki
stołu i wymaga, by każda używająca tych nazw sama je deklarowała.

## L198 (2026-12-05) — `process.exit` ucina JSON w potoku

Przy kontroli regresji PMSSB-94 `node tools/bot-tie-audit.mjs --gry=12 --json`
przekierowany przez `grep` dał plik dokładnie 131 073 B i niepoprawny JSON
(„Bad control character” w połowie napisu). Narzędzie robiło
`console.log(JSON.stringify(…)); process.exit(0);` — przy potoku stdout jest
asynchroniczny, więc proces kończył się z niezapisanym buforem. Poprzednie
pomiary (≤ 78 kB) mieściły się w buforze i błąd był niewidoczny. Ten sam wzorzec
miał `tools/run-tests.mjs --list` (61 064 B — tuż pod 64 KB). Naprawa w obu:
zapis z callbackiem, `process.exit` po opróżnieniu bufora; strażnik skanuje
`tools/` i parsuje realne wyjście `run-tests --list` przez potok.

## L199 (2026-12-23) — F15 przeliczyło ofiarę, zamiast jej zabronić

Żywy Tester pokazał, że bot oddaje 5/5 za jedną kartę z Gurmag Drownera. PR #202
(F15) poprawił wycenę zysku, więc 3/3 przestało się opłacać, ale zdrowe 1/1 i 2/2
nadal szły na ofiarę, a nowy test tego bronił. Właściciel nigdy się na to nie
zgadzał. Naprawa: twarda bramka `isLostCreature` w decyzji i w wycenie rzutu.
Test z `randomness: 1` wykrył przy okazji, że bot losowy mógł poświęcić samego
Drownera (kara −50 była skończona).

Ciąg dalszy (PR #204): Vulturous Aven miał ten sam błąd na osobnej ścieżce wyceny.
Oddawał zdrowe 1/1, a stwora pod Pacifism trzymał, bo wroga aura podnosiła cenę
ofiary o 30. Cienka biblioteka była karą −60, więc bot losowy nadal exploitował
(31 z 60 prób na Drownerze). Obie karty mają teraz jedną ocenę `exploitForCards`
i twarde zakazy; życie poniżej 10 blokuje exploit, który zabiera życie.

Druga strona zasady (PR #205): zakaz chronił zdrowe stwory, ale stracone też
zostawały na stole. Gorger Wurm trzymał przejętego 5/5 i kończył bez licznika,
a stwór wracał do wroga; Glorifier oddawał zdrowe 1/1 zamiast stwora pod Pacifism.
Właściciel: zdolności poświęcające „powinny z definicji zjadać stwory stracone”.
Cena ofiary jest teraz jedna (`sacrificeVictimLoss`). Test całej tury wykrył coś,
czego nie widać w pojedynczej decyzji: w kroku deklaracji ataku Skeletal Kathari
zjadała przejętego 5/5 (16 do 16), zanim zaatakował.

Ten sam PR, dwie dalsze odpowiedzi właściciela: czary z kosztem „poświęć stwora”
też biorą stracone, a Malevolent Noble nie zjada zdrowych (oddawał 5/5 za licznik).
Sama cena nie wystarczyła: wymiana w górę TMC liczy zdrowe 1/1 za zero, więc szło
przed stworem pod Pacifism. Lash of the Balrog dopłacał {4} zamiast go oddać.
