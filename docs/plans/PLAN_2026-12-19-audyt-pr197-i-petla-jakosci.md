# PLAN 2026-12-19 — Audyt PR #197 i pętla jakości (sesja arena/aacb5060-mtg)

## Zadanie

Prompt „Kontynuujemy projekt" nie wskazuje tematu → **pętla domyślna ADR 0021**,
po obowiązkowym trybie ADR 0020 (A: PR na starcie, B: audyt poprzedniego
scalonego PR, C: inkrementalne commity, D: bez force pusha).

## Rozpoznanie (2026-12-19, przed kodowaniem)

- `main` = `8bc0b33` — squash PR **#197** (scalony 2026-12-19 13:48 UTC,
  3 sesje w jednym PR: audyt PR #195 + pętla jakości + Batch 78 (karty 697–706)
  + PMSSB-95 + PMSSB-96; 79 plików wg REST `pulls/197/files`).
- Baseline: fast **11092/11092** GREEN (zgodny z handoffem 2026-12-18/19),
  build 83 moduły / **6290.3 kB** (drzewo po PMSSB-96; handoff E8 podawał
  6287.1 kB jeszcze przed dopiskiem PMSSB-96 — stąd delta).
- Najnowsze plany (`PLAN_2026-12-18-*`, `PLAN_2026-12-19-*`) domknięte.
- Otwarte z handoffu 2026-12-18 (+ dopisek): GROZY tie-audit
  `resolve_trigger_target=6` (6 par remisów przy różnych danych, sprzed
  batcha 78), wycena floored (PMSSB-60, „2 zamiast 1"), archiwalne
  TWP-03 / K6 / Q1 / Q4 (Batch 76) / A5 latentne.

## Etapy (commit po każdym samodzielnie zielonym kroku)

- [x] **E0 — plan + PR na GitHubie** (ADR 0020 A) — ten commit; opis PR wg
  szablonu, w tym plan audytu. Kryterium: PR widoczny na GitHubie.
- [x] **E1 — audyt PR #197** (ADR 0016/0020 B, bez pełnego B0 — ADR 0018):
  1. engine (`abilities.js`, `game-state.js`, `mana-cost.js`,
     `permanents.js`, `spells.js`) — poprawność regułowa, determinizm,
     żadnych przypadków po nazwie/ID karty (ADR 0002);
  2. kontrolery (`heuristic-bot.js`, `heuristic-params.js`) — wyceny
     nowych gałęzi, spójność z PlayerView (ADR 0017);
  3. dane kart Batch 78 (697–706) vs snapshoty Oracle
     (`docs/cards/scryfall-*.json`) + `mana-costs-data.js`;
  4. generyczność nowych mechanik (`monocolored_creature`, `targetWord`,
     `affinityToOwnedCreaturesInExileAndGraveyard`, `activePlayerIsController`,
     ETB-pump lądu, pokrętła PMSSB-95/96);
  5. RED→GREEN nowych testów (L13 — mutacje w wybranych pinach);
  6. `tools/split-deck-colors.mjs` (fix min. 15) i render.
  Wynik: `docs/audits/AUDYT_PR197_2026-12-19.md` + opis PR.
  Kryterium: raport z listą ustaleń (albo jawnym „brak") + fast GREEN.
- [x] **E2 — naprawy ustaleń z E1** — każde RED→GREEN u root cause,
  osobny commit (L13/L57/ADR 0030 przy treści regułowej). Kryterium:
  fast GREEN + build GREEN po każdym commicie.
- [x] **E3 — pętla jakości** (ADR 0021 pkt 4, ścieżkami innymi niż sesje
  poprzednie): (a) GROZY tie-audit `resolve_trigger_target` — diagnoza
  6 par remisów przy różnych danych; naprawa u root cause (brak wymiaru
  różnicującego — L169) albo uzasadnione odnotowanie; (b) dalsze ścieżki:
  Żywy Tester / polowanie na niezgodności z CR. **Bez nowych batchów kart**
  (ADR 0029). Kryterium: fast GREEN + zmierzony efekt (PRZED/PO lub uzasadnienie).
- [x] **E4 — domknięcie**: wpisy `docs/PROJECT_HISTORY.md`, handoff
  `docs/setup/HANDOFF_2026-12-19*.md`, podsumowanie w tym planie, bramy
  końcowe (fast + build; `test:all` jeśli czas pozwoli), opis PR
  kumulatywny, blok przekazania w czacie.

## Ryzyka i pułapki

- PR #197 był wielosesyjny — audytować **zmiany wobec stanu PRZED PR**
  (diff baza→head), nie tylko dzisiejszą logikę plików; `gh pr diff` może
  zawierać zagnieżdżone patche (L190) — liczyć wg REST.
- Treści regułowe w audycie weryfikować u źródła (ADR 0030), nie z pamięci.
- Ciche uruchamianie testów (ENVIRONMENT §5a); push po każdym zielonym
  commicie (L184); przed pushem `git fetch` + porównanie z `FETCH_HEAD`
  (ADR 0020 D); polskie znaki przez `python3`/`write_file` (ENVIRONMENT §4).
- Katalog kart rośnie wyłącznie z list właściciela (ADR 0029) — pętla
  jakości nie dodaje kart; nośniki testowe = karty syntetyczne.

## Podsumowanie wykonania

(dopisywane na końcu sesji)

## Podsumowanie wykonania (2026-12-19, koniec sesji)

- **E0** — roadmapa w repo przed kodem (`8452bd8`); PR #199 otwarty przed kodowaniem.
- **E1** — audyt PR #197 (`6d8ea75`, `docs/audits/AUDYT_PR197_2026-12-19.md`):
  10/10 kart vs Oracle 1:1, 4 piny RED→GREEN mutacyjnie potwierdzone,
  generyczność czysta; ustalenia W1 (L21 — `subtypesSet` nieprzeprowadzony
  przez widok i 5 czytelników; ADR 0017, empirycznie Bear vs druk) i W2
  (martwy parametr `words`).
- **E2** — naprawy W1 (`49dd02b`: projekcja widoku przez
  `effectiveSubtypesOnBattlefield` + forwarding `state` + strażnik call-site'ów
  3 testy z mutacją RED) i W2 (`82a8187`); fast 11096/11096.
- **E3** — pętla jakości: GROZY tie-audit `resolve_trigger_target=6`
  (`6b0776a` + `dd93d12`): root cause A = baza odkręcania `8+2·moc` gubiła
  twardość (waluta 2P+T; K/8 nietknięte), root cause B = płaskie −90 na
  własnym celu `damageTargetValue` (lethal-own traci kartę = −30 + ciało);
  7 pinów RED→GREEN z mutacjami; L181: pin F/4 −90→−123. Wynik: GROZY = BRAK
  (decided 27→33), fast 11103/11103, build RC=0.
- **E4** — zamknięcie: ten wpis, `docs/setup/HANDOFF_2026-12-19-audyt-pr197.md`,
  `docs/PROJECT_HISTORY.md`, aktualizacja opisu PR #199.

> **Higiena 2026-12-22 (PR #202):** pola E0–E4 odhaczone zgodnie z podsumowaniem
> wykonania wyżej (`8452bd8`…`0f9e57cf`); treść bez zmian.
