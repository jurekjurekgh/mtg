# ADR 0033: Talie tylko dla planów z progiem 15 kart — koniec worków

- **Status:** Zaakceptowana
- **Data:** 2026-12-19

Zastępuje mechanikę worków z [ADR 0023](0023-decks-per-plan-and-benchmark-sample.md)
(§ „Worki dla małych planów"; § talii per plan i próg oraz
[ADR 0024](0024-deck-split-by-colors-and-rotating-benchmark.md) pozostają w mocy).

## Krótko

Worki (`worek-basni`, `worek-dziki`, `worek-legend`, `worek-mroczny`) —
przejściowe talie-motywy dla małych planów — są **przestarzałe**. Taliami są
wyłącznie plany łapiące się na limity; karty planów poniżej progu **czekają
poza taliami**.

## Kontekst

ADR 0023 kierował karty małych planów do czterech „worków" (min. walidatora,
motyw zamiast kolorów). Przez kolejne batchy worki rotowały kartami przy
każdym awansie planu (M181), rosły im liczniki i utrzymywały 4 martwe-niżej-
progu miejsca w katalogu `decks/`. Właściciel (2026-12-19): worki to już
przestarzała koncepcja — karty planów bez progu „niech sobie leżą z boku
i czekają na przekroczenie progu".

## Decyzja

1. **Próg i talie per plan bez zmian**: plan z ≥ 15 wspieranymi kartami
   nielandowymi = własna talia jednoplanowa (`SINGLE_PLAN_DECKS` nadal
   przenazowuje scalone plany; `slugifyPlan` resztę); ≥ 30 kart nielandowych
   = obowiązkowy podział kolorystyczny (ADR 0024).
2. **Plan poniżej progu = brak talii**: karty takiego planu siedzą wyłącznie
   w katalogu; **nie trafiają do żadnego pliku w `decks/`**. Przekroczenie
   progu daje planowi talię automatycznie (M181 bez „awansu z worka" —
   nie ma z czego awansować). Planom czekającym generator wystawia czytelny
   raport (`waitingPlans`) — widoczny ślad, nie cichy no-op.
3. **Worki usunięte**: `WOREK_DECKS`/`WOREK_NAMES` i `decks/worek-*.txt`
   znikają; nazwy `worek-*` nie są już legalnymi nazwami talii.

## Konsekwencje

- Testy i narzędzia trzymające się worków dostają repointy/fixture'y
  (mapa w `docs/plans/PLAN_2026-12-19-usuniecie-workow.md`); regresja L48
  (mirror seed 3035) zachowana jako snapshot `test/fixtures/decks/`.
- Archiwalne skrypty pomiarowe (`pmssb79-mirror.mjs`, `pmssb93-*.mjs`) zostają
  z historycznymi parami decków — ich cyfry to zapis minionych pomiarów;
  nie są częścią bramek.
- Pula nazw talii się kurczy (28 plików) — benchmarkowa auto-próbka
  (`selectBenchDecks`) rekalibruje się sama przy rotacji; „grzechotka"
  bot-tie-audytu ma pary przepięte na istniejące talie planów.
