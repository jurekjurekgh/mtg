# Plan sesji 2026-12-05c — audyt PR #195 (odtworzenie) + pętla jakości

> Kontekst: poprzednia sesja (PR #196, zamknięta 2026-12-05 17:59) opisała
> audyt PR #195 w treści PR, ale **nie wypchnęła żadnego commita** — raport
> `docs/audits/AUDYT_PR195_2026-12-05.md` nie istnieje w repo. Wynik z treści
> PR #196 traktuję jako **hipotezę do własnej weryfikacji**, nie jako
> przeczytany audyt (L142: proweniencja; ADR 0020 B: audyt ma sprawdzać stan
> projektu, nie zaraportować cudze wnioski).

## Cel

1. **Audyt scalonego PR #195** (Batch 77: karty 686–696, PMSSB-94, L198,
   narzędzia) wg ADR 0020 B / 0016 — każdy zmieniony plik pod kątem logiki,
   CR MtG, ADR 0002, RED→GREEN. Raport: `docs/audits/AUDYT_PR195_2026-12-05c.md`.
2. **Pętla jakości** (ADR 0021): oś F4b z handoffu 2026-12-05, Żywy Tester
   na kartach Batch 77 (trzy osie z TESTER_STOLU.md), polowanie na
   niezgodności z CR inną ścieżką niż poprzednie sesje.

Bez nowego batcha kart (ADR 0029/0021), bez pełnego B0 (ADR 0018),
bez merge (decyzja właściciela).

## Stan bazowy (zmierzone na starcie, d6614ec)

- `npm test` **11028/11028** (0 fail), build **83 moduły / 6256,7 kB** —
  zgodne z handoffem 2026-12-05.
- PR #195: 369 plików, +23 365/−2230: test 250, tools 45 (gł. L198
  `process.exit`→`process.stdout.write`), src/engine 13, src/{table,controllers}
  6+6, src/{protocol,cards} 5+5, decks 10, docs/cards 10 snapshotów.

## Etapy

- [x] **E0 — plan + PR** (ten commit, ADR 0020 A).
- [x] **E1 — audyt engine/protocol/controllers/table** (src/, 29 plików):
      przegląd diffu per plik; generyczność (ADR 0002), FoW (ADR 0003/0017),
      determinizm (ADR 0005), kontrakty zdarzeń (analizator i tak działa
      w `npm test`), zgodność z CR cytowana ze źródeł (ADR 0030).
      Zamknięte 2026-12-05: lektura diffów ab8fa2d..d6614ec — src/engine (13),
      src/protocol (discard/division/payment/target-choice/types.js),
      src/cards (3), controllers (aggro-bot, random-bot w całości,
      heuristic-bot: nagłówki 57 hunks + kluczowe funkcje w miejscu,
      w tym dwa największe hunki +302/+78), src/table (session/render/
      multi-target/choice-request/mana-wizard/main — w całości),
      trace-options.js (nowy), mana-offer-guards.js. Wszystkie twierdzenia
      §3–§4 raportu potwierdzone lekturą; korekta §7.2 → §7.4 (E5).
- [x] **E2 — audyt danych kart Batch 77**: zamknięte (raport §3, MANA_COSTS ==
      mana_cost snapshotów 10/10, P/T/typy/kolory zgodne, rulings policzone;
      talie z generatora, dryf 0).
- [x] **E3 — audyt testów RED→GREEN**: zamknięte (mutacje M1/M2 L13: RED
      2/14 i 1/14 → GREEN 14/14; raport §3).
- [x] **E4 — weryfikacja wniosków z treści PR #196**: zamknięte (wszystkie
      potwierdzone własnym pomiarem; tabela werdyktów w raporcie §6).
- [x] **E5 — F4b** (oś z handoffu): **ZMIANA ROZPOZNANIA — luka realna, ale
      na warunku TRIGGERA, nie nogi efektu.** `effectConditionHolds` zna
      delirium i `subtypeCardInYourGraveyard` (weryfikacja lekturą ~10179);
      noga efektu ETB z innym warunkiem nie występuje w katalogu. Prawdziwa
      luka: `etbEnterBonusValue` liczył nogę `search_library_to_battlefield`
      (+10) triggera Scouting Hawka bez warunku `opponentControlsMoreLands`
      (pomiar: sub+10 w obu stanach). Fix u źródła + strażnik katalogowy
      (`test/bot-scouting-hawk-keen-sight.test.js`), piny PMSSB-59 F-B
      przeliczone (77.0991→68.0991, 12.2991→3.2991; waga cast ×0.9).
      Commit 2f8153d; `npm test` 11030/11030, build 83 / 6257.5 kB.
- [x] **E6 — Żywy Tester** (build + `npm i` w tools/table-tester): **zamknięte
      2026-12-05** — 3 partie na świeżym dist/ (po fixie E5): zendikar-wu vs
      ravnica-wur (seed 77; Drowner of Truth ×14, Kor Sanctifiers ×94, Time
      Wipe ×8), ravnica-wur vs kaldheim (seed 197; Time Wipe ×11), kaldheim vs
      zendikar-wu (seed 313; Scouting Hawk ×15). Wszystkie trzy osie czyste:
      noop 0 zgłoszeń (sondy 48–62/partię), log/modal kompletne, auto-pass
      bez fałszywych przerw; „NIEWYCENIONE: brak". Naprawy testeru: nie były
      potrzebne. Transkrypty: .arena/zywy-e6-{1,2,3}.txt (poza repo).
- [x] **E7 — polowanie CR** inną ścieżką: **zamknięte 2026-12-05** — skan
      inwarantów: 30 kluczy warunków triggerów w katalogu; silnik zna
      wszystkie 29 (triggers.js). Repro headless (L11) wykryło fantom
      Delta Bloodflies (noga lose_life +4 bez warunku
      controlsCreatureWithCounter — 68.1009 w obu stanach). Fix: bramka z
      lustra silnika w anticipatedAttacksValue + strażnik inwentarza
      kanału attacks/dies (test/bot-atak-warunek-licznik.test.js).
      Korekta hipotezy po pomiarze: elk (minTotalPowerYouControl) BEZ
      fantomu — noga bez wpisu w tabeli ETB. Piny PMSSB-9 i A63
      przeliczone. Commit 13dbf0e; npm test 11032/11032, build 83/6258.4 kB.
- [x] **E8 — domknięcie**: raport audytu kumulatywny (AUDYT_PR195_2026-12-05c.md
      z wynikami E5 i E7), opis PR (PATCH #197), handoff
      `docs/setup/HANDOFF_2026-12-05c-audyt-pr195-petla-jakosci.md`,
      `docs/PROJECT_HISTORY.md`, bramy końcowe: npm test 11032/11032,
      build 83/6258.4 kB, benchmark quick bez dryfu (89.4/80.7/98.2).

## Ryzyka / pułapki

- **Zakazy:** pełny B0 (ADR 0018), nowe karty (ADR 0029), pytanie o kolejkę
  (ADR 0021). K6/Q1/Q4/A5/TWP-03 = decyzje właściciela — NIE blokuję się na
  nich, odnotowuję stan.
- Czas: `npm test` ~3,5 min — commit tylko po zielonym pełnym rdzeniu
  („samodzielnie zielony" = cały pakiet, M109).
- Żywy Tester mierzy `dist/` (L76) — build przed każdym pomiarem.
- Nie używam `git checkout <plik>` na plikach z pracą tej tury (L136);
  mutacje testowe na kopii.
- Logi testów do `.arena/` (gitignorowane), ograniczone podsumowanie
  (ENVIRONMENT §5a).
