# Plan — Uwaga G: Feral Invocation jako combat trick (fala „Uwagi z testów")

**Status:** PLAN (własny commit przed kodem — TWP-03) · **Data:** 2026-12-19 · **Gałąź:** `arena/aacb5060-mtg`, PR #199
**Poprzednie fale tej serii:** D (auto-tap), E (panel Severed Strands), F (Glaring Aegis host) — zamknięte.

## 1. Zgłoszenie właściciela (słowo w słowo)

> Uwaga G. Feral Invocation, Wprowadzenie Theros, {2}{G}, Aura, Flash, Aura ten
> jest zaklęciem, zaklęcie na kreaturze. Przyznaje +2/+2. Karty typu instant,
> które dają +2/+2 do końca tury działają jak combat trick. Natomiast Feral
> Invocation powinna działać dokładnie tak jak kreatury z Flash. Można ją
> zaskakująco użyć w swojej faze ataku po zadeklarowaniu blokerów, żeby zadała
> niespodziewany lethal damage kreaturze przeciwnika, albo zadała więcej obrażeń
> przeciwnikowi, jeśli jest nieblokowana. Albo w fazie ataku przeciwnika, po
> zadeklarowaniu atakujących i blokujących, żeby niespodziewanie użyć jej na
> moim blokującym, który miał dostać lethal damage od atakującego przeciwnika
> (tak jak kreatury z Flash). W ostateczności można ją rzucić w fazie końcowej
> tury przeciwnika za manę z niezatapowanych lądów, bo za chwilę te lądy i tak
> się odtapują, więc to darmowy czar wtedy. Natomiast rzucanie jej za wcześnie,
> np. w głównej fazie 1 swojej tury, jest po prostu za wcześnie. Na latach
> rozgrywki przekonałem się, że takie karty się właśnie tak używa. Nie możesz
> użyć Feral Invocation jako combat trick. Za wcześnie ją rzucasz, a chodzi o
> to, żeby zadała niespodziewany lethal damage kreaturze przeciwnika, albo
> zadała więcej obrażeń przeciwnikowi, jeśli jest nieblokowana. W ostateczności
> można ją rzucić w fazie końcowej tury przeciwnika za manę z niezatapowanych
> lądów, bo za chwilę te lądy i tak się odtapują, więc to darmowy czar wtedy.
> Dokładnie tak jak kreatury z Flash.

**Akceptacja (3 okna + 1 zakaz):**
- (a) własna faza ataku **po zadeklarowaniu blokerów**: pump własnego
  atakującego → niespodziewany lethal blokującemu **albo** więcej obrażeń
  w twarz, jeśli nieblokowany;
- (b) faza ataku przeciwnika **po zadeklarowaniu atakujących i blokujących**:
  pump własnego blokującego → niespodziewany lethal atakującemu;
- (c) ostateczność: faza końcowa tury przeciwnika za manę z niezatapowanych
  lądów („te lądy i tak się odtapują" = darmowy czar);
- (d) **nie** rzucać za wcześnie (np. Głównej 1 swojej tury) — trzymamy kartę
  na okno, jak kreatury z Flash.

## 2. Pomiar PRZED (`.arena/repro-g.mjs`, seed 7, 2/2 vs 2/2)

| moment | oczekiwanie właściciela | bot PRZED |
|---|---|---|
| moja Główna 1 | trzymaj (d) | `cast_permanent fer own` ✗ |
| `combat_damage` mojej walki (bloki zadeklarowane) | rzuć (a) | `cast_permanent fer own` ✓ (przypadkiem) |
| `declare_attackers` wroga (przed blokami) | trzymaj | `cast_permanent fer own` ✗ |
| `combat_damage` walki wroga (bloki zadeklarowane) | rzuć (b) | `cast_permanent fer own` ✓ (przypadkiem) |
| `end` wroga | rzuć (c) | `cast_permanent fer own` ✓ (przypadkiem) |

Bot rzuca Feral Invocation w **każdym** momencie — nie istnieje ŻADNA reguła
timingu dla tej karty. Zgłoszenie odtworzone 1:1.

## 3. Root cause (klasa reguły „okno sztuczki")

Rodzina okien instanta istnieje w trzech miejscach i **żadne nie obejmuje
pump-aur**:
1. **K (flash = sztuczka bojowa)** `flashCreatureCastTooEarly` (batch 58):
   TYLKO kreatury z flash (`!isCreature → return false`, komentarz „aur/artefaktów
   to nie dotyczy, mają własną regułę okna (M235/M258)").
2. **M235** `flashProtectionAuraOffWindowPenalty` (uwaga #410): TYLKO aury
   ochronne (`isProtectionTrick`).
3. **M218/2 `teamPumpValue`** (batch 59): pump masowy — bramka
   `pumpChangesOutcome` istnieje, ale dotyczy `buff_all_creatures`-style.

Efekt: friendly pump path `cast_permanent` (wycena hosta) liczy **wartość
statyczną** (+2/+2 permanentnie = wartość ciała) w KAŻDYM momencie — nie ma
rozdzielenia „za wcześnie / okno sztuczki / fallback". Silken Strength
(MH2, flash, pump +1/+2) ma tę samą lukę (klasa, nie nazwa — ADR 0002).

## 4. Projekt naprawy (root cause, bez nazw kart)

**Nowa reguła okna dla flash-aur nieochronnych** (uzupełnienie luki między K
a M235), w `src/controllers/heuristic-bot.js`, helper obok
`flashCreatureCastTooEarly`:

```
flashAuraCastReady(view, card, target, delta):
  - wyjątek many (jak K): kosztu nie da się zapłacić samymi lądami
    (canCastWithUnits(manaUnitsOfView(view, {landsOnly:true}), card) fałsz)
    → rzuć teraz (karta zablokowałaby się na amen);
  - okno (a)/(b): view.turn.step === 'combat_damage'  // M172/C: deklaracja
    bloków ZAWSZE wchodzi tu z priorytetem obrońcy — „po blokach, przed
    obrażeniami" = ten krok; ORAZ combatTrickWindow(view, target)
    (atakujący LUB zadeklarowany bloker) ORAZ pumpChangesOutcome(view, target, delta)
    (M218/2: +2/+2 na 1/1 blokowanym przez 5/5 nie zmienia gry → nie sztuczka);
  - okno (c): !myTurn(view) && turn.step ∈ {end, cleanup} (faza końcowa
    tury przeciwnika — LITERALNIE jak w zgłoszeniu; main2 przeciwnika
    świadomie poza oknem, wąsko = bliżej słów właściciela);
  - inaczej: NIE gotowe → trzymaj.
```

W friendly pump path (ostatni `return finish(...)` gałęzi `cast_permanent` —
tam, gdzie `pumpDesc` policzony): flash-aura nieochronna poza oknem → kara
`P.flashAuraOffWindowPenalty` (nowy param, domyślnie 120 jak
`flashProtectionAuraOffWindowPenalty`) — wariant schodzi POD „pass"
(konwencja „trzymaj flash-a na okno"). W oknie — normalna wycena (dodatnia).

**Poza zakresem (świadomie):** gałąź `deckMechanicScore` (aura z ability-words
— M218/3 ma własną logikę okna); aury ochronne (M235); aury wrogie
(Capture Sphere — ścieżka 'f'/F); aury bez flash (i tak sorcery-speed).
To samo `pumpChangesOutcome` i `combatTrickWindow` = kryteria M218/2
i M172/C już zatwierdzone przez właściciela.

## 5. Piny `test/uwaga-g-feral-invocation-flash-aura.test.js`

Wzorzec: `m206-audyt-rozgrywek.test.js` (`createGameState`/`addObject`/
`jumpToStep`/`addMana` + `chooseCommand(playerView(state,'p2'), {})`); scena
jak `.arena/repro-g.mjs` (own 2/2, foe 2/2, Feral Invocation w ręce, 6 many).

| pin | scena | oczekiwanie |
|---|---|---|
| G1 (a) | `combat_damage`, moja walka: own atakuje, foe blokuje | rzuca na `own` |
| G2 (b) | `combat_damage`, walka wroga: foe atakuje, own blokuje | rzuca na `own` |
| G3 (a-„więcej obrażeń") | `combat_damage`, own atakuje NIEBLOKOWANY | rzuca na `own` |
| G4 (d) | moja Główna 1 | NIE rzuca (trzyma) |
| G5 (d) | `declare_attackers` wroga (przed blokami) | NIE rzuca (trzyma) |
| G6 (c) | `end` wroga (bez walki) | rzuca (fallback) |
| G7 (M218/2) | `combat_damage`, own 1/1 atakuje, foe 5/5 blokuje (pump nie zmienia wyniku) | NIE rzuca w oknie (trzyma na fallback) |
| G8 (klasa) | G2 z Silken Strength (flash +1/+2, MH2) | rzuca — fix klasy, nie nazwy |

Mutacja (po zielonym): usunąć bramkę okna → G4/G5 (i G7) spadną do RED
(ponownie rzuca wszędzie) → przywrócić.

## 6. Bramki i workflow

1. E0 = ten plan (własny commit, push).
2. E1 = fix + param + piny: RED (G4/G5/G7 przed fixem) → fix → GREEN
   (8/8) → mutacja → przywrócenie → cichy `npm test` (pełny fast) +
   `npm run build` + `node tools/benchmark.mjs` (szybki — ADR 0018; pełne B0
   tylko na komendę).
3. E2 = docs (`PMSSB.md` wpis „Uwaga G" DONE + `HANDOFF_2026-12-19` +
   `PROJECT_HISTORY.md`) + PR #199 body (`gh api -X PATCH ... -F body=@...`).
4. Jeden zielony krok = jeden commit, push natychmiast; NIGDY force-push.
5. Muzeum wyłączeń nietknięte (norma #5).
