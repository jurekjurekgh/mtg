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
- [ ] **E1 — audyt engine/protocol/controllers/table** (src/, 29 plików):
      przegląd diffu per plik; generyczność (ADR 0002), FoW (ADR 0003/0017),
      determinizm (ADR 0005), kontrakty zdarzeń (analizator i tak działa
      w `npm test`), zgodność z CR cytowana ze źródeł (ADR 0030).
- [ ] **E2 — audyt danych kart Batch 77** (5 plików src/cards, 10 snapshotów,
      10 talii): definicje vs Oracle 1:1 (snapshot Scryfall w repo),
      `limitations`/`notes` (ADR 0022), `plan` (proweniencja, ADR 0029),
      talie vs generator (`repo-decks.test.js`).
- [ ] **E3 — audyt testów RED→GREEN** (próbki z 250 plików test): czy testy
      testują to, co deklarują — mutacje celowane na nowe piny (L13),
      szczególnie PMSSB-94 (pokrętła ×0 vs „decyzja PRZED").
- [ ] **E4 — weryfikacja wniosków z treści PR #196**: które twierdzenia
      potwierdzam własnym pomiarem, których nie da się potwierdzić — zapis
      w raporcie.
- [ ] **E5 — F4b** (oś z handoffu): antypowany ETB pomija nogę z fałszywym
      warunkiem (np. delirium) — zlokalizować kod, sprawdzić czy katalog ma
      kartę z takim warunkiem, dodać pin/strażnik albo odnotować brak nośnika.
- [ ] **E6 — Żywy Tester** (build + `npm i` w tools/table-tester): partie
      z kartami Batch 77, trzy osie audytu; zgłoszenia → naprawy u root cause.
- [ ] **E7 — polowanie CR** inną ścieżką (L11: repro headless przed naprawą;
      ADR 0030: cytat ze źródła).
- [ ] **E8 — domknięcie**: raport audytu kumulatywny, opis PR, handoff,
      `docs/PROJECT_HISTORY.md`, bramy końcowe (`npm test`, `npm run build`).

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
