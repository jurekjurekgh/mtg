# PMSSB-95 — pętla strojenia Batcha 78 (karty 697–706)

Metoda M429 (`docs/PMSSB.md`), minimum z `HOW_TO_ADD_CARD.md` Krok 7.
Ten plik jest commitowany PRZED kodowaniem (Krok 1 procedury).

## Rodziny mechanik batcha 78 (Krok 0 — inwentarz)

| # | Karta | Mechanika | Rodzina / status |
|---|---|---|---|
| 697 | Huskburster Swarm | redukcja kosztu per-zlicznik od własnych kart-stworów w exile+gY | strojona w E5 (bliźniak PMSSB-60/F6 — piny PRZED/PO w `test/real-cards-batch78-e5.test.js`); osąd momentu rzutu → ta pętla |
| 698 | Circle of the Moon Druid | warunkowy override typu + bazowych P/T (statyk) | nowa warstwa silnika (E4); bot czyta P/T z widoku (efektywne) — osąd momentu rzutu/ataku |
| 699 | Surrakar Banisher | ETB optional bounce tapped | rodzina ETB-target (PMSSB-90 piny batch73); osąd: czyj cel |
| 700 | Quicksilver Geyser | bounce up to two nonland (optional ×2) | rodzina bounce; osąd: 1 vs 2 cele, hold przy własnych |
| 701 | Hydrosurge | pump −5/−0 | rodzina negativePump (PMSSB-91: `negativePumpPowerCap`); osąd: okno walki |
| 702 | Russet Wolves | vanilla 3/3 | brak nowej ścieżki — kontrola „rzut w kurwie many" |
| 703 | Prey Upon | fight | rodzina fight (wzorzec effects.js:1903); osąd: bilans walki |
| 704 | Sigiled Paladin | exalted | rodzina exalted (E1, ruling 2008-10-01); osąd: atak samotny |
| 705 | Ultimate Price | destroy monocolored | NOWY kwalifikator celu (E2); osąd: hold przy braku celów |
| 706 | Sandstone Bridge | land ETB pump+vigilance | rodzina ETB lądu (E3); osąd: cel triggera |

## Kroki pętli (Krok 2–7)

1. **Sonda** `tools/pmssb95-batch78-sonda.mjs` (harness pmssb92/94): scena =
   pytanie + oczekiwanie pro-playera; pomiar PRZED zapisany w repo
   (`docs/audits/PMSSB95_POMIAR_PRZED_2026-12-18.{json,txt}`) — H6.
2. **Audyt**: porównanie wyboru bota z oczekiwaniem per scena; findingi F-95/1…n
   tylko tam, gdzie bot wybiera PRZECIWnie osądowi (nie „inaczej niż lubię").
3. **Fale**: poprawka generyczna (pokrętło w `heuristic-params.js` albo
   poprawka istniejącej ścieżki), test RED→GREEN + mutacja (wyzerowanie
   pokrętła / wyłączenie gałęzi), anty-over-fix M429 (najsłabszy realny wariant
   = dawna wartość).
4. **Pomiar PO** (`docs/audits/PMSSB95_POMIAR_PO_2026-12-18.{json,txt}`),
   golden-master — cel: BEZ regeneracji (fixture z naprawy CI zostaje),
   tie-audit bez nowych rozróżnialnych remisów.
5. **Dokumentacja**: raport w `docs/PMSSB.md` + wiersz rejestru; E8 domyka
   batch (M470, handoff, pełna bramka `all`).

## Osąd pro-playera (Krok 2, skrót — pełny w raporcie)

- 697: hold do momentu, gdy rabat ≥ 2 ALBO tarcza cyklu wymaga ciała; rzut
  przy 6 manie z rabatem to tempo — nie wypłacać 8 many bez rabatu przy
  rozwiniętym stole rywala.
- 698: rzut z 3 many, gdy jest co atakować; na turę przeciwnika blokuje 2/4 —
  nie karmić wymianą 1-za-1 przed walką.
- 699: ETB bounce preferuje TAPNIĘTY cel rywala; własny tapnięty tylko, gdy
  przygotowuje atak (nie odmawiać bezmyślnie — ale odmowa przy własnym bez
  planu ataku jest OK).
- 700: dwa cele wroga = rzut; jeden = rzut tylko przy presji; same własne = hold.
- 701: wyłącznie okno walki albo przygotowanie bloku (−5/−0 zabija niezłe
  ciała); nie tracić karty na 2/2 poza walką.
- 702: rzut w kurwie many T4; bez dylematów.
- 703: fight tylko, gdy mój stwór przeżywa (moc > wytrzymałość celu) albo
  zabija groźnego; 2/2 na 5/5 = hold.
- 704: atak samotny z exalted ≥ remis z atakiem stada; rzut T2 OK.
- 705: rzut na monokolorowego 3+ many (tempo); brak celów = hold (nie marnować).
- 706: ląd-drop z triggerem na własnego stwora; pusta plansza = trigger gasi
  się (bez straty); nie przepłacać land dropem.
