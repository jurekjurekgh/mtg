# Przekazanie projektu — 2026-12-22, PR #202 (audyt PR #199 + naprawy + pętla jakości)

PR #202 zawiera całą historię PR #200 i #201 (przerwane sesje tego samego audytu).
Scala właściciel (ADR 0020 D).

## Co zrobiono

| Etap | Zakres |
|---|---|
| E0–E1 | plan i raport `docs/audits/AUDYT_PR199_2026-12-21.md` (70/70 plików, F1–F10) — z PR #200/#201 |
| F1–F6 | README ADR, fixture mirror 3035, opisy worków, tabela README, trzymanie flash-aury, strefy `subtypesSet`/`staticBasePT` — z PR #201 |
| F7a, F7b, F7c, F10 | koszt w wycenie bota = koszt silnika (pipy raz, wszystkie obniżki) |
| F8 | `STROJENIE_BOTA.md` bez skasowanego golden-mastera |
| F9, F11 | changeling w grobie; koniec not `NaN` i cudzych artefaktów jako „target creature” |
| F12 (E3) | scry/surveil odkładają zbędny ląd niezależnie od pozycji |
| A5 (E3) | test kreatora ról bez `oneOrBothSlot`, bez zmiany kodu |
| F13 (E4) | log: jeden start tury po »may not untap«; „bez opcjonalnego celu” zamiast „bez efektu” |
| F14, F15 (E4) | {T} przed atakiem kosztuje oddany atak; exploit liczy realną wypłatę |
| Rulingi (E4) | 8 starszych kart, 16 scen zgodnych — piny |
| Tester | nieudany start partii = kod 1, nie cicha partia domyślna |

Pomiary i granice: §PMSSB-104. Plan 2026-12-02 (audyt PR #192) jest domknięty.

## Do sprawdzenia przez właściciela

- **F14:** wymiana karty za {T} opłaca się jeszcze stworowi 2/2, 4/4 już nie.
  Pokrętło `tapForfeitsAttackWeight` (2,25; 0 = stan sprzed zmiany).
- **F15 (nieaktualne, uchylone 2026-12-23, PR #203):** 1/1 i 2/2 bez zdolności nadal idą na exploit Gurmag Drownera, 3/3 i
  większe nie; Soulmender (1/1 ze zdolnością) też już nie.
- **F12:** bot częściej odkłada nadmiarowe lądy przy scry i surveil.

## Znane ograniczenia (zmierzone, bez zmian)

- Obniżki od INNYCH permanentów (`costModifier`, dziś tylko Etherium Sculptor)
  nie wchodzą do wyceny bota; silnik liczy je poprawnie.
- `cast_spell` nie odejmuje kosztu czaru, więc obniżki Stoic Rebuttal i Chill of
  the Grave nie zmieniają noty.
- `epsKoszt`, projekcja remisów i heurystyka landfall sumują MV + pipy (tylko
  rozstrzyganie remisów i porównania względne).
- `resolve_delve_exile`: przy równej liczbie kart bot nie woli wygnać mniej
  wartościowych (2 remisy na 13 decyzji w tie-audycie).
- Decyzje właściciela: K6 (ograniczone przeszukiwanie ataków/bloków), TWP-03
  (remis równoważny 49 = 49).

## Propozycje na następną sesję

1. Audyt PR #202 (ADR 0021 pkt 1), zwłaszcza przeliczone piny F7a.
2. `resolve_discard_choice` (6 rozróżnialnych remisów na 108 decyzji) i
   `resolve_trigger_target` (2 na 179).
3. Etherium Sculptor w `cardCostReductionForView`.

## Na co uważać

- `addObject` po cichu gubi pola spoza kontraktu (`isToken`, `tapped`, `damage`):
  nakładaj je przez `state.objects.set` (L21). Fixture „żetonu” bez flagi jest kartą.
- Zmiana wagi bota: pełny `npm test` przed commitem, nie dwa pliki sąsiadów.
- Klon sandboxa jest płytki: stare pliki pobieraj przez `gh api …/contents?ref=`.
- Bramka na zamrożonym klonie commita pozwala pracować dalej w repo.
