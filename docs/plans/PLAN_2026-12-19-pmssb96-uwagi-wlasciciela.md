# PMSSB-96 — uwagi właściciela z testów: timing Bloodthirst (Main 2) + cel triggera o zerowej wartości

Pętla RĘCZNA (M429, minimum procedury 0–7): dwa zgłoszenia z gier
właściciela, po jednym findingu. Ten plik jest commitowany PRZED kodowaniem
(Krok 1). Precedent: PMSSB-95 (batch78 E7).

## Zgłoszenie B — F-96/1: kreatura z Bloodthirst bez haste ma wchodzić w Main 2

**Właściciel (dosłownie):** „Każda kreatura, która ma zdolność Bloodthirst,
a nie ma zdolności Haste powinna być wystawiana przez bota w fazie Main 2,
a nie w Main 1. Dzięki temu jest szansa na zadziałanie tej zdolności
(Bloodthirst). Dziś bot wystawia ją od razu jak ma na to manę, czyli w
Main 1, mimo, że nic nie zyskuje, bo i tak kreatura ma summoning sickness."

**Nośnik w katalogu:** `gorehorn-minotaurs` (MM2, {4}{R} 3/3, `bloodthirst: 2`)
— JEDYNA karta z Bloodthirst w katalogu. `bloodthirst` nie ma czytnika
w heuristic-bot (grep = 0) — bot wycenia ciało 3/3 i rzuca w main1.

**Osąd pro-playera:** choroba przywołania (CR 302.6) i tak wyłącza atak w
precombacie, a blok w turze rywala dostępny jest także z rzutu w main2 —
main1 nic nie daje, a main2 daje SZANSĘ na liczniki: obrażenia rywalowi
w mojej walce wchodzą w warunek „If an opponent was dealt damage this
turn" (CR 702.54a, druk MM2 bez kwalifikatora źródła).

**Fala (generyczna, ADR 0002):** w `cast_permanent` kreatura z
`def.bloodthirst ≥ 1`, bez `haste`, nie face-down, w `precombat_main`
dostaje karę trzymania `bloodthirstMain2HoldPenalty` (pokrętło; 0 = pomiar
PRZED). Zgłoszenie jest kategoryczne („Każda") — nie bramkujemy obecnością
planu ataku (trzymanie nie kosztuje: rzut przenosi się do main2).

**Anty-over-fix:** (a) kreatura z haste — brak kary (main1 = atak TERAZ;
mutacja rejestru Gorehorn+haste), (b) rzut w main2/postcombacie nietknięty
(GOR-02), (c) pokrętło 0 odtwarza PRZED.

## Zgłoszenie C — F-96/2: trigger „target creature can't block this turn" na celu, który i tak nie może blokować

**Właściciel (log + dosłownie):** „Bot bez sensu wybrał cel dla zdolności
»Goblin Battle Jester — trigger (rzucenie czaru)« — ten cel i tak nie może
już blokować/atakować bo ma przypięty przed chwilą Hobble. Powinien tą
zdolność (nie może blokować do końca tury) wykorzystać na inną kreaturę
przeciwnika."

**Nośnik w katalogu:** `goblin-battle-jester` (M13 {3}{R} 2/2, trigger
`when_you_cast_spell` + warunek `spellColorsInclude:['R']`, efekt
`cant_block`, cel `creature` — dowolny). Wycena celu triggera
(`resolve_trigger_target`, gałąź wroga): `30 + 2P+T + …` — BEZ świadomości,
że cel już nie może blokować; największy zahobbleowany stwór wygrywa
z mniejszym żywym (pomiar PRZED: JES-01).

**Fakty silnika (weryfikacja przed falą):** zasięg triggera POPRAWNY
(`triggers.js:3930`: `source.controllerId !== ev.playerId → continue` —
„you cast" = kontroler źródła). Widok niesie centralny odczyt zakazu
(game-state.js:7692: `entry.cantBlock = creatureCantBlock ||
attachmentRestrictions.cantBlock || detained` — obejmuje aurę typu Hobble
z warunkiem `hostHasColor`, detain, wydruk i efekt „do końca tury").
Silnik blokera czyta to samo (combat.js:2071: `!o.tapped &&
!creatureCantBlock && !attachmentRestrictions.cantBlock`).

**Fala (generyczna, ADR 0002):** w `resolve_trigger_target` (single i multi)
dla `pendingTriggerTarget.effectType === 'cant_block'` kandydat wrogi z
`cantBlock === true` ALBO `tapped === true` (CR 509.1b: blokuje tylko
odkręcony) dostaje karę `cantBlockInertTargetPenalty` — wybiera żywy cel.
Mutacja: pokrętło 0 = pomiar PRZED; JES-02 (bez celów inert) nietknięty.

**UWAGA RZECZOWA do zgłoszenia C (raport + handoff, decyzja po stronie
właściciela):** druk Hobble (PLS, snapshot `scryfall-hobble.json`, brak
rulingów): „Enchanted creature can't attack. Enchanted creature can't block
IF IT'S BLACK." Bedhead Beastie (DSK) jest CZERWONY — w scenie z logu per
Oracle mógł NADAL blokować (silnik to potwierdza: `attachmentRestrictions`
= `cantAttack:true, cantBlock:false`), więc cel triggera nie był stracony
w tym konkretnym stanie. Fala naprawia KLASĘ (cel rzeczywiście niemogący
blokować: czarny gospodarz, detain, tapnięty, jawnie zablokowany) — zgodnie
z regułami i osądem pro-playera. Ewentualne „Hobble odbiera też blok
bezwzględnie" = zmiana danych W BREW druk — wymaga osobnej decyzji
właściciela (poza zakresem tej pętli).

## Kroki

1. Ten plan (commit przed kodem) — ✓ ten commit.
2. Sonda `tools/pmssb96-uwagi-wlasciciela-sonda.mjs`: GOR-01 (main1 rzut?),
   GOR-02 (main2 rzut), JES-01 (cel triggera: zahobbleowany czarny 6/6 vs
   żywy 2/1), JES-02 (bez inert: największy żywy). POMIAR PRZED w repo
   (`docs/audits/PMSSB96_POMIAR_PRZED_2026-12-19.{json,txt}`) PRZED falami.
3. Fale: `bloodthirstMain2HoldPenalty` + gałąź inert w
   `resolve_trigger_target` (`cantBlockInertTargetPenalty`).
4. Piny RED→GREEN: `test/audyt-pmssb96-uwagi-wlasciciela.test.js` + mutacje
   (pokrętła 0, Gorehorn+haste rejestrowo).
5. POMIAR PO, fast, golden-master check (karty poza taliami benchmark →
   oczekiwany brak dryfu), tie-audit.
6. Raport `docs/PMSSB.md` §PMSSB-96 + wiersz rejestru + PROJECT_HISTORY.
7. Push + kontrola CI.

## Przebieg (uzupełnienie po wykonaniu, 2026-12-19)

- Krok 2 — sonda `tools/pmssb96-uwagi-wlasciciela-sonda.mjs` (4 sceny GOR/
  JES) + POMIAR PRZED w repo (pokrętła 0 = stan sprzed fali; knobki wtedy
  jeszcze nie istniały — zachowanie identyczne, sprawdzone przebiegiem
  sprzed implementacji).
- Krok 3 — **refaktoryzacja w trakcie:** pierwsza wersja fali B wstawiała
  hold równolegle przy `creatureEntryDiesPenalty`; instrumentacja wykazała,
  że gałąź stwora MA już wzorzec „warunkowe wejście z licznikami" (morbid +
  `etbDefersForThisTurnsDamage`) — fala weszła DO tego bloku (ten sam kształt
  osądu, własne pokrętło, Main 2 bez premii morbidowskiej). Arytmetyka pinów
  rozplątana: trace = `weightedScore` ×0,9 z epsilonem remisów; ciało 79 −
  mana 6 = 73 +0,003 → 65,7027.
- Krok 4 — `test/audyt-pmssb96-uwagi-wlasciciela.test.js`: 8/8 GREEN
  (piny float z tolerancją 1e-9; pin haste = 71,1027, bo haste dodaje
  wartość słowa 6×0,9).
- Krok 5 — POMIAR PO; fast 11092/11092 (+8); golden `f44f318cfc800313…`
  bez dryfu (karty poza taliami benchmark — `--write` niepotrzebne);
  remisy: `v−30` różnicuje, identyczne cele inertne = oba no-op.
- Krok 6 — §PMSSB-96 + wiersz rejestru + dziennik batch78 + handoff.
- Krok 7 — push + kontrola CI (status w handoff/odpowiedzi).
