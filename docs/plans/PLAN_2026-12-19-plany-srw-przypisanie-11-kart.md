# Plan — rewolucja planów: 11 kart do „Super Robot Wars Multiverse” i „Duskmourn”

**Status:** PLAN (własny commit przed kodem — TWP-03) · **Data:** 2026-12-19 ·
**Gałąź:** `arena/aacb5060-mtg`, PR #199

## 1. Zlecenie właściciela (cytat)

> Zrobiłem delikatną rewolucję dotyczącą planów/światów dla części kart z
> Worków. Karty są zakodowane, ale chciałem zmienić ich przypisanie do planów.
> Poniżej lista (obowiązkowy plan jako ostatnia kolumna). Zaktualizuj te karty
> w bazie, a następnie odpal skrypt podziału talii.

Lista (ArtID+Set, nazwa, set, plan docelowy) + doprecyzowanie: „SRW to
**Super Robot Wars Multiverse** — nowy quasi-plan tak jak dodaliśmy np. Wiedźmin
czy Star Wars, które nie występują w natywnym MtG”.

| ArtID+Set | Karta | plan BYŁ | plan JEST |
|---|---|---|---|
| 30TMC | Containment Protocol | Teenage Mutant Ninja Turtles | **Super Robot Wars Multiverse** |
| 139TMT | Slithering Cryptid | Teenage Mutant Ninja Turtles | **Duskmourn** |
| 241SPM | News Helicopter | Marvel | **Super Robot Wars Multiverse** |
| 378PIP | Sentry Bot | Star Wars | **Super Robot Wars Multiverse** |
| 626ISD | Curse of the Bloody Tome | Marvel | **Super Robot Wars Multiverse** |
| 632DTK | Anticipate | Star Wars | **Super Robot Wars Multiverse** |
| 634DSK | Violent Urge | Teenage Mutant Ninja Turtles | **Duskmourn** |
| 645SOI | Might Beyond Reason | Teenage Mutant Ninja Turtles | **Super Robot Wars Multiverse** |
| 665PIP | Mirelurk Queen | Teenage Mutant Ninja Turtles | **Super Robot Wars Multiverse** |
| 674PIP | Mister Gutsy | Star Wars | **Super Robot Wars Multiverse** |
| 692SPM | Oscorp Research Team | Marvel | **Super Robot Wars Multiverse** |

Wszystkie 11 artId zweryfikowane przeciw definicjom (11/11 OK). Po zmianie
plany TMNT/Marvel/Star Wars zostają z 0 kartami (rozbór trzech quasi-planów).

## 2. Miejsca zmian (kompletna mapa — spójność „lista → CSV → definicja → decki”)

1. `tools/collection-art-ids.csv` — 11 wierszy (kolumna plan) — wiążąca lista
   właściciela (pin `batch77-spojnosc-katalogu-i-talii` E7/1).
2. `src/cards/card-data.js` — 11 pól `plan:`.
3. Piny sanity planów w testach batchy („plan właściciela wiążący”):
   - `test/real-cards-batch56.test.js:275` (containment-protocol),
   - `test/real-cards-batch59.test.js:329` (slithering-cryptid → Duskmourn),
   - `test/real-cards-batch63.test.js:153` (news-helicopter),
   - `test/real-cards-batch67.test.js:780` (sentry-bot),
   - `test/real-cards-batch73.test.js:85` (might-beyond-reason),
   - `test/real-cards-batch74.test.js:110` (mirelurk-queen),
   - `test/real-cards-batch77-e1.test.js:47` (oscorp-research-team),
   - `test/batch77-spojnosc-katalogu-i-talii.test.js:27` (oscorp — tabela BATCH77).
4. `tools/generate-plan-decks.mjs` (`WOREK_DECKS`):
   - **+ `'Super Robot Wars Multiverse': 'worek-dziki'`** — ADR 0023 §4
     (motyw + najmniejsza talia): mecha/roboty = dom „ulic poza prawem”
     (po TMNT/Marvel); bilans BEZ SRW: dziki spada do 12 nielandowych
     (20 − 8) < minimum 15 → walidator rzuca. Z SRW: dziki 21.
   - **− wpisy `Teenage Mutant Ninja Turtles`, `Marvel`, `Star Wars`** (po
     0 kart — zasada „w mapie nie ma planów bez kart”, precedens Fiora/Ikoria);
     komentarze historyczne zostają.
5. `node tools/generate-plan-decks.mjs` → przepisanie `decks/*.txt`
   (piny E7/3 i `audyt-pr177-a30-dane-talie` wymagają decki == generator).

## 3. Bilans worków (nielandowe) — PRZED → PO

| worek | PRZED | ruch | PO |
|---|---|---|---|
| basni | 24 | — | 24 |
| legend | 20 | −3 (Star Wars) | 17 |
| dziki | 20 | −8 (TMNT+Marvel) +9 (SRW) | 21 |
| mroczny | 17 | +2 (Duskmourn) | 19 |

Wszystkie ≥ 15 (minimum walidatora). SRW (9 kart) < progu awansu 15 —
awans do własnej talii `super-robot-wars-multiverse` nastąpi automatycznie
(M181), gdy dojdą karty.

## 4. Ryzyka/pułapki

- Nie ruszać martwych wpisów `Theros`/`Śródziemie` w `WOREK_DECKS` —
  dokumentuje je `test/m181-auto-awans.test.js` (mechanizm auto-awansu).
- `test/audyt-pr185-f22-martwe-nazwy-talii` — nazwy decków w narzędziach
  muszą istnieć; worki zostają (zmienia się tylko zawartość).
- Karty typowo mechaniczne (Anticipate, Violent Urge, Curse of the Bloody
  Tome) mają piny mechaniczne w wielu testach — zmieniamy WYŁĄCZNIE pola
  `plan`, nigdy danych Oracle.
- Determinizm generatora: `decks/*.txt` muszą wyjść z jednego przebiegu.

## 5. Kroki

1. E0 = ten plan (własny commit, push).
2. E1 = zmiana atomowa (CSV + card-data + 8 pinów + mapa worków + regeneracja
   decków) → bramka `node tools/run-tests.mjs all` (komenda CI) zielona →
   jeden commit pushowany natychmiast.
3. E2 = docs (PMSSB-102, handoff, PROJECT_HISTORY) + body PR #199.
