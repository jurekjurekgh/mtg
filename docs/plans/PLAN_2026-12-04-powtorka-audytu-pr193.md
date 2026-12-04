# Plan sesji — powtórka audytu PR #193 (i audyt PR #194)

Data: 2026-12-04. Gałąź `arena/8648b592-mtg`, baza `ab8fa2d` (PR #194
scalony w `main`). Tryb ADR 0020; jeden PR, przyrostowe commity, bez merge.

## Zlecenie

Właściciel: „Powtórz ten nieudany audyt” — audyt PR #193 wykonany w PR #194
(`docs/audits/AUDYT_PR193_2026-12-02.md`) uznany za nieudany. Wstępne
zarzuty wobec #194 (z lektury startowej):

1. Znaleziony błąd `choose()` pozostawiony bez naprawy (AGENTS: błędy
   naprawia się od razu) i z błędnym uzasadnieniem zasięgu (n≤52 —
   precyzja zależy od k, a nie od samego n).
2. Pętla jakości (Żywy Tester) odłożona „do zlecenia właściciela” wbrew
   ADR 0021 pkt 4.
3. Nowa lekcja L196 bez opłaty budżetowej (skrócenie innego wpisu).
4. Raport 80 linii na 45 plików / +2864 linii, bez inwentarza plik po
   pliku, bez weryfikacji twierdzeń CR (ADR 0030), bez mutacji (L13).

## Etapy / kolejność commitów

- [ ] E0 — baseline `npm test` + `npm run build` (zrobione: fast
  10887/10887, build 81 modułów / 6125,1 kB, RC=0); commit planu, push,
  draft PR przed jakąkolwiek zmianą kodu.
- [ ] E1 — inwentarz REST 45 plików #193 (`pulls/193/files`, L190) i
  przegląd logiki KAŻDEGO pliku: protocol → engine → kontrolery → stół →
  testy → narzędzia → dokumenty. Tabela plik → werdykt w raporcie
  `docs/audits/AUDYT_PR193_POWTORKA_2026-12-04.md`.
- [ ] E2 — weryfikacja źródłowa (ADR 0030): CR 510.4 (snapshot first
  strike), 701.25 (surveil), 404.3, 601.2c/d (podział), 603.3d (cele
  triggera), 115.3 (ten sam obiekt w różnych „target”) — dosłowne cytaty.
- [ ] E3 — weryfikacja mutacyjna (L13) nowych testów #193: po jednej
  mutacji per naprawioną gałąź (RED → cofnięcie → GREEN).
- [ ] E4 — potwierdzone błędy: RED → minimalna naprawa u root cause →
  GREEN, każdy osobnym commitem (fast + build). Kandydat znany: `choose()`.
- [ ] E5 — audyt PR #194 (4 pliki, dokumentacja) w tym samym raporcie;
  korekta L196 (treść + budżet) i korekta sprzecznych zapisów.
- [ ] E6 — pętla jakości: Żywy Tester na zbudowanym artefakcie z
  kartami dotkniętymi przez #193 (Flames/Fiery Justice/Pinecone/surveil),
  lektura transkryptów.
- [ ] E7 — pełna brama `npm run test:all` na nieruchomym drzewie, quick
  benchmark (jeśli zmieniono bota/silnik), opis PR, PROJECT_HISTORY, handoff.

## Kryteria i ryzyka

Logi wyłącznie w ignorowanym `.arena/`. Nie podnosić progów, nie
regenerować golden-mastera dla ukrycia dryfu. Bez nowych kart, bez pełnego
B0, bez merge i force push. Twierdzenia regułowe tylko z cytatem źródła.
