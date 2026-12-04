# Plan — konstrukcyjny wybór wariantu zamiast enumeracji (+ A6, A7)

Data: 2026-12-04. Gałąź `arena/8648b592-mtg`, PR #195 (draft). Tryb ADR 0020.

## Zlecenie

Właściciel po raporcie powtórki audytu #193 („A czemu bez poprawek?”):

1. A6 — komentarz testu `real-cards-batch11` obiecuje więcej, niż test sprawdza.
2. A7 — ok. 145 sklejonych tokenów w dokumentach #193.
3. Zasada nadrzędna: „w silniku NIGDZIE miało nie być przeliczania wszystkich
   wariantów!!!! Żadnych permutacji! Bot miał wybierać wariant i dopiero wtedy
   miała być sprawdzana legalność TYLKO TEGO JEDNEGO wariantu!”

Zasada 3 zastępuje dawną decyzję O-2 (2026-10-17: „oferta jest KOMPLETNA —
bez limitu”). Obie da się pogodzić: oferta pozostaje kompletna jako
**deskryptor** (pule wyboru), a nie jako lista wszystkich kombinacji.
Kontroler konstruuje jeden wariant, a `execute` waliduje tylko ten wariant.

## Błąd w moim poprzednim raporcie

`c888bb3` (A1) naprawił aggro przez iterator `targetCommandChoices`, który
wylicza iloczyn pul celów. Była to ta sama enumeracja, tylko leniwa. Raport
nazwał koszt kombinatoryczny („Otwarte”) akceptowalnym, choć to sprzeczność
z zasadą 3.

## Inwentarz enumeracji (stan HEAD `18360ca`)

Kontrolery:

- K1 `heuristic-bot` — `divisionChoices` (wszystkie podziały Flames/Fiery
  Justice: 24 804 opcje przy 50 stworach).
- K2 `heuristic-bot` — `targetCommandChoices` (cele ról Pinecone: 2600
  przy 50 tokenach).
- K3 `heuristic-bot` — surveil: wszystkie podzbiory × kolejności (1990 przy
  10 kartach).
- K4 `aggro-bot` — `targetCommandChoices` (`c888bb3`).
- K5 `random-bot` — `targetCommandCount/At` (losowanie rangi; nie wylicza,
  ale liczy iloczyn — do sprawdzenia przy deskryptorach z ograniczeniami).
- K6 `heuristic-bot` — `podzbioryAtakujacych` (≤32 podzbiory), maski
  `killable` (≤2^12) — wewnętrzne przeszukiwanie wyceny z limitem, nie oferta.
  Do decyzji właściciela, czy zasada obejmuje też ograniczone wewnętrzne
  przeszukiwanie.

Silnik (`legalCommands` widoku):

- S1 `game-state` — `resolve_scry`: 2^N podzbiorów × permutacje (N≤4).
- S2 `game-state` — `resolve_proliferate`: wszystkie podzbiory (≤6 kandydatów).
- S3 `game-state` — `handCombinations`: koszt „discard N” przy darmowym rzucie.
- S4 `spells` — `legalTargetCombos`: iloczyn pozycji celu dla każdego czaru
  wielocelowego poza niezależnymi rolami (zwykłe rzuty, kicker, flashback/okna
  „you may cast”, tryby zależne, triggery, aktywacje).
- S5 `spells` — `legalModeCasts` z `variableTargets`: wszystkie kombinacje
  „up to N target” (O-2: do ~10^5 przy 100 stworach).
- S6 `spells` — `legalSpellCasts` bez flag (diagnostyka/testy) wylicza
  podziały i cele. Widok używa wersji kompaktowej.
- S7 `game-state` — `resolve_mulligan_bottom_choice`: po sprawdzeniu już
  ziarna (n okien cyklicznych zamiast C(n,k)) — zgodne.
- S8 `game-state` — okna darmowego rzutu (epic/suspend/rebound/darmowy rzut
  z ręki, `freeSpellCastOffers`): podziały (`dividedDamageDivisions`), cele
  (`legalTargetCombos`) × warianty kosztu (`handCombinations` dla „discard
  N”). Walidacja komendy to PRZYNALEŻNOŚĆ do listy ofert
  (`handFreeCastOfferMatches`), więc wymaga przebudowy walidacji na
  sprawdzenie jednego wariantu (jak `cast_spell`), nie tylko zmiany oferty.
  Obejmuje też S3.

Znalezisko po drodze — A8: scry kładł spód zawsze w kolejności podglądu,
choć CR 701.22a (dosłownie) mówi „on the bottom of your library in any
order”.

Już zgodne (ziarna + walidacja w `execute`): surveil (#193), deklaracje
ataku/bloku, zestawy celów triggera (ziarna), `resolve_reveal_order`,
`resolve_index_choice`, podział Flames w widoku (`divisionChoice`).

## Etapy / commity

- [x] E1 — kontrolery (K1–K4): konstrukcja (`a17d2a8`).
  - Podział: wartości porcji, potem DP po liczbie celów, potem wspinaczka.
  - Cele ról: zamiany per pozycja.
  - Surveil: przełączanie jednej karty mill↔top i kolejność z nierówności
    o przestawieniu.
  - Aggro: najsilniejszy wróg per pozycja.

  Strażnik `test/bot-constructive-choice.test.js` (RED na HEAD 4/4).
  Testy wyceny konkretnego wariantu pytają wprost (`bot.scoreOf`), nie
  przez ślad. Razem z A6.
- [x] E2 — S1 scry: ziarno + walidacja (wzorzec surveil); bot konstruuje
  (keep/bottom per karta + kolejność). UI: kreator scry. Razem z A8
  (`0b3ac5a`).
- [x] E3a — S2 proliferate: zawsze ziarna; konstrukcja w heuristic
  (wspinaczka), losowy podzbiór w random; kreator stołu już konstruował.
- [ ] E3b — S8 (z S3): okna darmowego rzutu — walidacja jednego wariantu
  zamiast przynależności do ofert; oferta = ziarno + deskryptory.
- [ ] E4 — S4/S5: deskryptor `targetChoice` dla wszystkich czarów
  wielocelowych.
  - Pule per pozycja plus ograniczenia: rozłączność „target” (CR 601.2c),
    `anotherTarget` (CR 115.4), opcjonalność, liczność „up to N”.
  - Kontroler konstruuje, a `execute` waliduje jeden wariant.
  - Może wymagać kilku commitów, bo dotyczy UI `multi-target.js`.
- [x] E5 — A7 (`2576d0e`): sklejenia w dokumentach #193 (KOREKTA, PLAN #193, HANDOFF
  2026-12-02, AUDYT_PR192, wpisy #193 w PROJECT_HISTORY). Narzędzie
  przepuszcza ścieżki, hashe i identyfikatory; każdą zmianę przeglądam
  w word-diff.
- [ ] E6 — raport („Otwarte” był błędny), LESSONS (lekcja + kondensacja),
  PROJECT_HISTORY, handoff, opis PR, `test:all`, quick vs 599/672.

Każdy etap: `npm test` + `npm run build` zielone (ciche logi w `.arena/`),
commit, push. Bez force push, bez merge, bez progów i bez regeneracji wzorców.
