# PLAN: audyt PR #195 + pętla jakości (sesja 2026-12-05c)

Gałąź: `arena/f6aec1bb-mtg` (baza `d6614ec` = scalenie PR #195).
Tryb: ADR 0020 (PR → audyt → inkrementalne commity, tylko przyrostowo,
bez force push). Bez nowego batcha kart, bez pełnego B0 (ADR 0018), bez merge.

**Kontekst kontynuacji.** Poprzednia sesja (PR #196, gałąź
`arena/805d60b7-mtg`) rozpoczęła ten sam zadanie — audyt scalonego PR #195
+ pętla jakości — i została zamknięta bez merge'u z tylko commitem planu
(`5ac8279`). Bramka wejścia zweryfikowana w tej sesji: `npm test` 11028/11028,
build 83 moduły / 6256,7 kB (zgodnie z HANDOFF_2026-12-05.md). Raport audytu
`docs/audits/AUDYT_PR195_2026-12-05.md` **nie istnieje** w ściele — to
kryterium Etapu B jest nadal otwarte.

## Etap A — plan audytu PR #195 (ten commit)

- Roadmapa sesji w `docs/plans/PLAN_2026-12-05c-audyt-pr195.md`.
- Bramka wejścia: `npm test` 11028/11028 + `npm run build` 83 / 6256,7 kB
  na `d6614ec` (zmierzone w tej sesji, zgodnie z handoff 2026-12-05).

## Etap B — pełny audyt PR #195 (ADR 0020 B / ADR 0016)

PR #195 (`ab8fa2d..d6614ec`) zawiera trzy pakiety zmian (369 plików,
+23 365/−2230):

1. **Konstrukcyjne wybory botów** (powtórka audytu PR #193 + korekta
   właściciela „Wszystkie te miejsca napraw”):
   - `src/controllers/heuristic-bot.js`, `aggro-bot.js`, `random-bot.js`,
     `heuristic-params.js`, `trace-options.js`;
   - `src/protocol/{target-choice,division-choice,payment-choice,
     discard-choice}.js`, `src/protocol/types.js`;
   - `src/table/multi-target.js`, `main.js`, `render.js`, `session.js`,
     `choice-request.js`, `mana-wizard.js`.
2. **Batch 77** (11 pozycji właściciela 686–696):
   - `src/cards/card-data.js`, `mana-costs-data.js`, `materialize.js`,
     `registry.js`, `deck-text.js`;
   - snapshoty `docs/cards/scryfall-*.json` (10 kart + tył MDFC);
   - talie `decks/*.txt` + generator.
3. **Naprawy silnika PMSSB-94** (6 pokrętłów ×0) + narzędzia:
   - `src/engine/{effects,abilities,combat,game-state,resources,spells,
     triggers,attachments,permanents,objects,identity,effect-intent}.js`;
   - `src/engine/deck.js`;
   - narzędzia: Żywy Tester, `bot-tie-audit --json`, `run-tests --list`
     (L198).

**Kryteria audytu:**

- [ ] Przegląd każdego zmianionego pliku `src/` pod kątem zgodności z CR
      MtG (cytaty wg ADR 0030) i ADR 0002 (brak przypadków specjalnych
      po nazwie/ID karty w core; deskryptory generyczne).
- [ ] Weryfikacja nowych mechanik Batch 77 (MDFC generyczne, powrót z
      grobu tapped z licznikami, warunek podtypu w grobie, próg mocy
      blokera, exile z ręki, zwrot własnego stwora, przejęcie sprzętu)
      jako generycznych deskryptorów, nie specjalistycznych ścieżek.
- [ ] Sprawdzenie, czy testy testują to, co deklarują (RED→GREEN):
      `test/audyt-pmssb94-batch77.test.js` (18),
      `test/batch77-spojnosc-katalogu-i-talii.test.js`,
      `test/bot-constructive-choice.test.js`, strażniki CR.
- [ ] Pozytywne i negatywne scenariusze dla kart Batch 77 vs Oracle
      (`docs/cards/scryfall-*.json`) — dane, koszty, tekst, `limitations`.
- [ ] `npm test` na bieżącym `main` (bramka wejścia audytu, bez pełnego B0).

**Miejsce wyniku:** `docs/audits/AUDYT_PR195_2026-12-05.md` + opis PR.

**Pułapki:** L57 (zgłoszenie vs Oracle), L41 (trzy kopie logiki), L21
(jawna lista pól), L13 (weryfikacja mutacyjna), L107 (choke point),
L198 (wyjście w potoku), L78 (fragmentacja lektury).

## Etap C — pętla jakości (ADR 0021, dopóki właściciel nie wskaże innego)

1. **F4b (ograniczenie z handoff 2026-12-05):** pętla antycypowanego ETB
   pomija nogę z fałszywym warunkiem też dla innych warunków (np.
   delirium). Bez skutków w golden masterze i benchmarku, ale gdy pojawi
   się karta z takim warunkiem, sprawdzić wycenę. Znaleziony stan
   faktyczny → decyzja: naprawa u root cause z testem RED→GREEN albo
   jasne ograniczenie w rejestrze.
2. **Żywy Tester** — audit z perspektywy gracza na Batch 77 (karty z
   nowymi mechanikami), naprawy u root cause + nowe detektory.
3. **Polowanie na niezgodności z CR** innymi ścieżkami niż poprzednia
   sessja (składnik CR wyszczuplany, nie z pamięci — ADR 0030).
4. **Otwarte z poprzedniej pracy (po audycie, w miarę miejsca):**
   Q1/Q4 Batch 76 (osąd szerszy), A5 latentne. K6 — decyzja właściciela,
   nie wdrażamy bez niej.

## Kryteria ukończenia

- Audyt PR #195 w `docs/audits/AUDYT_PR195_2026-12-05.md` + opis PR.
- Każdy samodzielnie zielony krok = osobny commit + push.
- Na końcu: `npm test` + `npm run build` zielone, handoff sesji
  `docs/setup/HANDOFF_2026-12-05c.md`.
