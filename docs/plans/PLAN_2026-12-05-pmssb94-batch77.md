# PMSSB-94 — Batch 77 (karty 686–696): manualny osąd pro-playera

Etap E8 roadmapy `docs/plans/PLAN_2026-12-05-batch77-kart.md`. Definicja
pętli: `docs/PMSSB.md` („Czym PMSSB JEST" — sedno to MOMENT rzutu/aktywacji
w konkretnej partii; zielone testy i obecność pokręteł nie są wynikiem).
Korekta właściciela z PMSSB-93 obowiązuje: **bez macierzy kontrastów i bez
triage remisów jako celu**; bez B0 (ADR 0018); bez porównywania kombinacji
wariantów w bocie (per-elementowe kryteria + jedna kontrola legalności).

## Kroki

0. Ten plan — commit przed sondą.
1. **Sonda** `tools/pmssb94-batch77-sonda.mjs`: sceny z REALNYMI lądami
   (płatność automatyczna jak w partii — pula „wirtualnej" many fałszowałaby
   {C} Drownera), oferty z `playerView(...).legalCommands`, każda oferta
   rzutu/aktywacji/land dropu wykonana na klonie (`execute` → ok), wybór bota
   wykonany na stanie, pełna precyzja score w JSON.
2. **POMIAR PRZED** zapisany w repo (`tools/pmssb94-batch77-przed.json`) i
   commit — PRZED pierwszą zmianą wyceny (H6).
3. **Osąd T/C/S/K** (T = moment/okno, C = cel/tryb, S = stan stołu/ręki/grobu,
   K = koszt/okazja) dla każdej pozycji — raport
   `docs/audits/PMSSB94_BATCH77_OSAD_2026-12-05.md`; werdykt per scena:
   OK / FINDING (F1…Fn) / N/A z uzasadnieniem.
4. Findingi → poprawki generyczne (bez nazw kart, ADR 0002) RED→GREEN, pokrętło
   ×0 przywraca starą decyzję, anty-over-fix M429 (najsłabszy realny wariant =
   dawna wartość), L41 (oferta/rozstrzygnięcie/trigger liczą to samo), S11
   (koszt). Testy `test/audyt-pmssb94-batch77.test.js`.
5. **POMIAR PO** (`tools/pmssb94-batch77-po.json`), golden master bez ślepej
   regeneracji, Żywy Tester / lustro tam, gdzie uczciwe (talie z nowymi
   kartami), ograniczenia jawnie.

## Sceny (pytania pro-playera)

| Karta | Scena | Pytanie (T/C/S/K) | Oczekiwanie pro-playera |
|---|---|---|---|
| Drowner // Jungle | DRW-01 | T2–4, brak innego lądu w ręce | zagrać tył (land drop), nie trzymać martwej karty |
| | DRW-02 | ta sama tura, w ręce zwykły Forest | Forest; Drowner zostaje czarem |
| | DRW-03 | 7 lądów, Spawn na stole | rzut z {C} ze Spawna (−1 +2 Spawny) |
| | DRW-04 | 7 lądów bez {C} | rzut 7/6 (bez triggera) |
| Time Wipe | TWP-01 | rywal 3 stwory, ja 1 słaby | rzut; zwrot własnego stwora |
| | TWP-02 | ja 3 stwory, rywal 1 | trzymać (wipe na moją niekorzyść) |
| | TWP-03 | wybór zwrotu: ETB-wartościowy vs wanilia | wrócić stwora z ETB / najcenniejszego |
| Aim for the Head | AIM-01 | groźny Zombie (wraca z grobu) + pełna ręka rywala | tryb 1 (exile — rekursja przepada) |
| | AIM-02 | brak Zombie, ręka rywala 5 | tryb 2 |
| | AIM-03 | brak Zombie, ręka rywala 0 | nie rzucać |
| Ogre Geargrabber | GEA-01 | rzut w main 1 przy 6 lądach | rzut |
| | GEA-02 | atak z kradzieżą sprzętu | atakować, cel = najlepszy sprzęt |
| Harvesttide Sentry | HRV-01 | main 1: stwór w ręce dopełnia coven | rzucić stwora PRZED walką |
| | HRV-02 | coven aktywny, blokery rywala moc ≤2 | atak Sentry |
| Skeletal Kathari | KAT-01 | Shock rywala na Kathari, mam Spawn + {B} | regeneracja ofiarą tokena |
| | KAT-02 | jedyna ofiara to cenny 4/4 | nie regenerować |
| | KAT-03 | własna main, brak zagrożenia | nie aktywować |
| Bone Splinters (BFZ/ALA) | BSP-01 | groźba 5/5 rywala, mam Spawn | rzut, ofiara tokena |
| | BSP-02 | rywal 1/1, ja tylko 3/3 | nie rzucać |
| Retrofitted Transmogrant | TRN-01 | w grobie, moja main, 4 lądy, nic innego | trzymać do końca tury rywala (wejdzie tapnięty) |
| | TRN-02 | w grobie, koniec tury rywala, 4 lądy | aktywować powrót |
| Oscorp Research Team | OSC-01 | moja main, 7 lądów, stwór w ręce | rzucić stwora, nie dobierać |
| | OSC-02 | koniec tury rywala, 7 wolnych lądów | dobrać 2 |
| Dawnhand Eulogist | DAW-01 | main 1, Elf w grobie | rzut (drenaż 2) |
| | DAW-02 | biblioteka 2 karty, rywal 20 życia | nie rzucać (mill 3 → przegrana dobieraniem) |
| | DAW-03 | biblioteka 2, rywal 2 życia, Elf w grobie | rzut — drenaż wygrywa |

Sceny są syntetyczne (plansze z katalogu, biblioteki dopełnione lądami jak
w PMSSB-92); kopie i ukryte ręce rywala opisane w raporcie. Werdykt jest
osądem, nie wynikiem testu.
