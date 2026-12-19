# Plan 2026-12-19 — auto-tap płaci minimalnie (uwaga D z testów właściciela)

## Zgłoszenie (właściciel, 2026-12-19)

Nature's Embrace (VOW, `aura.grantMana: { amount: 2 }` — „{T}: Add two mana of
any one color") na Forest; 4 Swampy + 1 Forest. Rzut Polluted Dead ({4}{B} = 5
many). **Auto-tap zapłacił 6 many (wszystkie 5 lądów) zamiast 5** — mógł
Forest(grant BB) + 3 Swampy = 5 dokładnie i zostawić 1 Swamp nietknięty.
Właściciel: bez mana wizarda (płatność jednoznaczna — „nie da się inaczej
tapnąć, niż wszystko poza 1 Swampem"). D2 (log „Forest → BB") ZAMKNIĘTE —
działanie enchantmenta poprawne, nie błąd.

## Root cause (klasa L169 — brak wymiaru „minimalności" w auto-tapie)

Kontrakt M34 (mana-wizard.js, `countPaymentVariants`): „nad-tapnięcia nigdy
nie są wymagane — auto-tap płaci minimalnie". Solver wizarda liczy zbiory
MINIMALNE (inclusion-minimal), ale silnikowy `spendMana` (resources.js, faza
SUMY) tapuje **zachłannie w kolejności preferencji aż do pokrycia** — przy
źródłach wielomandowych (grant aury ≥ 2, wolne „Add {C}{C}") ostatnie
tapnięcie ZAWSZE może przestrzelić (6 zamiast 5). Przy samych źródłach
1-mandowych zachłanność jest minimalna (tapuje dokładnie N) — stąd klasa
buga = źródła wielomandowe tapowane w ogonie.

## Naprawa (root cause, bez maskowania)

Planer minimalnego podzbioru w `src/engine/resources.js` (prywatny helper
`planMinimalTapOrder`): DP po sumach (kandydaci: lądy z grantami + wolne
źródła; zakres `target + maxAmount` — dowód: minimalne przekroczenie ≤
maxAmount−1). Kryterium: **(1) minimalna suma ≥ target**, (2) leksykograficznie
najwcześniejsza lista rang wg ISTNIEJĄCEGO komparatora preferencji
(bezpieczne kolory 2026-11-11 > pokrycie pipów > brak milowania > kolejność
stołu). Dla źródeł 1-mandowych plan = pierwsze N wg komparatora = DOKŁADNIE
zachowanie obecne (golden-master bez dryfu na talii bez źródeł wielomandowych).

Faza SUMY tapuje PLAN (ze strażnikami per-tap jak dziś — strażnik może
pominąć planowany zasób, wtedy ogon zachłanny domyka), istniejące warstwy
rezerwy (costed/Apprentice), Skarby i źródła kosztowe zostają jako ogon
ostatniej deski (bez zmian — osobna klasa kosztów aktywacji, M311).

## Piny RED→GREEN (nowy plik + mutacja)

1. Scenariusz właściciela: 4 Swamp + Forest(grant 2), `spendMana(5, [[B]])`
   → tapnięte DOKŁADNIE 4 lądy (Forest + 3 Swampy), 1 Swamp nietknięty,
   pool = 5 (nie 6). RED przed fixem (5 lądów tapniętych).
2. Kontrprzykład „middle coin": target 4, A(2)+B(2)+S — plan wybiera
   dokładne 4 (A+B), nie 3+przestrzelenie.
3. Anty-overfix „cost-1": target 1, Forest(grant 2)+Swamp → tapnięty SAM
   Swamp (dokładnie 1), Forest nietknięty.
4. Anty-overfix kolorów (2026-11-11): źródło potrzebne następnemu czarowi
   zostaje nietknięte także w planie (ranga = pozycja w istniejącym
   komparatorze).
5. Anty-overfix M34/mills: plan nie wybiera źródła milującego, gdy wybór
   darmowy (jak dziś).

Mutacja (L13): wyłącznik planera (powrót do zachłannej kolejności) → piny 1–2
RED; przywrócenie → GREEN.

## Etapy

- **E0** — ten plan (commit przed kodem).
- **E1** — `planMinimalTapOrder` + wpięcie w fazę SUMY + piny 1–5 + mutacja;
  fast + build; przegląd dryfu golden-mastera (L176/L179 — uzasadniony przy
  źródłach wielomandowych); jeden commit, push natychmiast.
- **E2** — dokumentacja: §PMSSB-97 (ustalenie + pomiar), handoff, opis PR
  #199; jeden commit.

## Poza zakresem (świadomie)

- Faza PIPÓW (tapuje 1 źródło na pip — brak klasy przestrzelenia w zbiorze).
- Źródła kosztowe (M311) i Skarby jako ogon — osobna klasa kosztów aktywacji.
- Wizard/`countPaymentVariants` — już liczy minimalność; nie ruszamy.
