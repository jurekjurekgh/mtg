# PLAN 2026-12-19 — uwaga E: Severed Strands ×4 w „Twoje działania” (rozbicie grupy wariantów kosztu)

## Zgłoszenie (właściciel, uwaga E z testów)

Severed Strands (GRN, {1}{B}, „As an additional cost … sacrifice a creature.
You gain life equal to … toughness. Destroy target creature an opponent
controls.”) pojawia się w panelu „Twoje działania” **4 razy** — cztery
identyczne wiersze „Cel czaru: Severed Strands (koszt {1}{B})” z ptaszkiem
(dołączony zrzut + eksport partii, seed 103207). Oczekiwanie: JEDEN wiersz
otwierający kreator „cel + poświęcenie” (wzorzec M257-r5/C dla tej samej
karty!). Liczba 4 = liczba stworów własnych do poświęcenia (warianty kosztu).

## Diagnoza (zmierzone reprodukcją `.arena/repro-e.mjs`)

Stan: 4 własne stwory (m0–m3), 2 wrogie, Severed Strands w ręku, main1.

- Silnik (`legalSpellCasts`, spells.js ~:3834): **4 oferty** — jedna per
  kandydat poświęcenia (`for (const sacId of sacrificePool)`), każda niesie
  ziarno celów + deskryptor `targetChoice` (decyzja 2026-12-04, S6: „silnik
  NIE wylicza krotek celów — jedno ziarno + deskryptor”). To poprawne dla
  botów/L48 (F1: „Silnik NIE zmienia się”).
- Panel (`buildChoiceRequestEntries`, render.js ~:825): `roleAnnouncement`
  (JSON komendy BEZ `targets/modeIndex/targetChoice/gifted/giftRecipientId`)
  **zostawia `sacrificeTargetId`** → dla ofert z `targetChoice` klucz grupy =
  `announced` („inne ogłoszenie/koszt ma własny request”) → **1 grupa per
  ofiara = 4 wiersze**. Każda grupa ma 1 opcję → `sacrificeCastPlanOf`
  (≥2 ofiary) zwraca null → wiersz = utajony wybór ofiary (klik wiersza nr i
  = poświęcenie m_i bez słowa w etykiecie).
- **Klasa regresji (L169, integracja S6 × F1):** kreator „cel + poświęcenie”
  (M257-r5/C 2026-09-25, F1 2026-11-21 — `sacrificeCastPlanOf`,
  `commandForSacrificeSelection`) istnieje i jest pinowany, ale testy F1
  karmią go ofertami WPROST, omijając grupowanie panelu. S6 (2026-12-04,
  commit `8bc0b33`) dodał `targetChoice` ofertom + split `announced` — i tym
  samym zagłodził kreator: NIGDY nie dostaje grupy mieszanej. Ta sama klasa
  dotyka Lash of the Balrog (ofiara × payAlt {4}: 3 wiersze) i Bone
  Splinters — wszystkie karty z M257-r5/C/F1. Menu kontekstowe (klik kartą,
  main.js:2211) grupuje po `spell:<id>` = 1 wpis — panel rozbija = wewnętrzna
  niespójność „bug D”.
- Dziś działa poprawnie: Fireball {X} (25 ofert → 1 wiersz — własna ścieżka
  `legalFireballCasts` bez `targetChoice`), Village Rites (bez celów →
  `key = baseKey`), dar (gift strippowany z `roleAnnouncement` od G/1),
  kicker/buyback (własne sufiksy w `baseKey` — świadome rozdzielenie).

## Fix (root cause, minimalny, wzorzec DARU)

`src/table/render.js` — `roleAnnouncement` stripuje **`sacrificeTargetId`**
(jak `gifted`/`giftRecipientId`; uzasadnienie G/1: decyzja wybierana
„as you cast” — CR 601.2h; kreator ma dla niej WŁASNĄ kontrolkę
`sacrificeCastPlanOf` → wiersze „cel czaru” + „Poświęcenie (koszt)”, M257-r5/C
+ F1). Po zmianie: 4 oferty Severed Strands → 1 grupa → `sacrificeCastPlanOf`
dostaje całość → plan `sacrificeMode` (domknięcie integracji S6 × F1).

**Korekta zakresu (w trakcie E1, L181):** `payAltCost` (wariant „sacrifice
OR pay {N}”) **NIE jest strippowany** — pin `modal-target-selection-problem`
(„różne koszty/ogłoszenia nie sklejają się i nie gubią wyboru ról”, ten sam
batch `8bc0b33`) przypina politykę S6: grupa mieszana padłaby w planach bez
wymiaru zapłaty (np. `chooseOneOrBothPlanOf` → null → fallback permutacji).
Konsekwencja dla Lash of the Balrog: 2 wiersze — wiersz ofiar (kreator
cel+poświęcenie, wymiar ofiar jawny) + własny wiersz „Zapłać {N}”
(M257-r5/C: „wariant, którego kreator by ukrył”). Żaden wybór kosztu nie
jest ukryty; kreator mieszany F1 (`altPay` w sekcji kosztu) zostaje ścieżką
dla bezpośrednio karmionych grup (piny F1/1–F1/5 nietknięte).

Bezpieczeństwo fallbacków (F1: „NAWET FALLBACKI”):
- `singleTargetPlanOf` — już fail-closed (`singleTargetVariantKey` cytuje
  wprost `sacrificeTargetId, payAltCost, kicker, dar, stuna`; F1/1 pinuje).
- `multiTargetPlanOf` — dla celu 1-slotowego zwraca null (brak wymiarów:
  hasX/multiTarget/cost/gift) → przechodzi do `sacrificeCastPlanOf`
  (MAIN.js: kolejność 1292 → 1354; plan poświęcenia ma pierwszeństwo wg
  komentarza M298/A). Grupy celów 2+-slotowych z poświęceniem w katalogu
  NIE ISTNIEJĄ (Severed Strands/Bone Splinters/Lash = 1 cel; Village Rites =
  0) — świadome poza zakresem, jak limity wymiarów `costDimensionOf`.
- `commandOptionKey` (session.js:137) już obejmuje `sacrificeTargetId`/
  `payAltCost` — dedup/wyciszanie opcji w grupie bez zmian.

## Piny (nowy plik `test/uwaga-e-severed-strands-panel.test.js`, RED→GREEN)

Pełna ścieżka: `legalCommands` (playerView) → `buildActionEntries` →
`sacrificeCastPlanOf(request.options)`; sceny jak `.arena/repro-e.mjs`
(wzorzec F1: createGameState + addObject + addMana + jumpToStep 'main').

- **E1 (właściciel):** Severed Strands + 4 własne + 2 wrogie → 1 wiersz,
  request.options = 4 (wszystkie ofiary), plan `sacrificeMode` z ofiarami
  m0–m3, tytuł z kosztem. RED przed fixem: 4 wiersze.
- **E2 (M257-r5/C integracja):** Bone Splinters + 2 własne → 1 wiersz + plan.
- **E3 (rekoncyliacja z pinem S6):** Lash of the Balrog (2 ofiary + payAlt
  {N}) przez PANEL → 2 wiersze: ofiary w kreatorze cel+poświęcenie (plan
  `sacrificeMode`, ofiary jawne) + osobny wiersz zapłaty (`payAltCost`);
  żadna grupa nie miesza wariantów kosztu (brak ukrytych wyborów, brak
  permutacji). RED przed fixem: 3 wiersze (po jednym na ofiarę).
- **E4 (anty-overfix):** Village Rites (bez celów) — bez zmian: 1 grupa,
  `sacrificeCastPlanOf` = null (brak celów), etykieta „Poświęć stwora”.
- **E5 (anty-overfix):** wariant kicked zostaje osobną grupą (sufiks
  `baseKey`); dar (gifted) — 1 grupa (G/1 bez zmian).
- **E6 (anty-overfix):** 1 kandydat poświęcenia → 1 oferta → ścieżka
  jednocełowa (lone `singleTargetPlanOf`/`targetChoicePlanOf`) bez zmian.

Mutacja: wycofanie stripu `sacrificeTargetId` → E1–E3 czerwone.

## Etapy (jeden zielony krok = jeden commit)

1. **E0 (ten commit):** plan PRZED kodem.
2. **E1:** fix `roleAnnouncement` + piny E1–E6 + mutacja; bramy: `npm test`
   (log, tail), `npm run build`, pomiar repro (4 wiersze → 1).
3. **E2:** `docs/PMSSB.md` (§PMSSB-98), handoff, PROJECT_HISTORY, opis PR #199.

## Poza zakresem (świadomie)

- `legalSpellCasts` — enumeracja ofiar zostaje (F1: „Silnik NIE zmienia
  się” — boty/L48; kontrakt z 2026-11-21).
- Tytuł wiersza „Cel czaru: …” bez słowa „poświęć” — kreator ma etykietę
  sekcji „Poświęcenie (koszt)” (M257-r5/C tak wyszło); właściciel zgłaszał
  liczbę wierszy, nie brzmienie tytułu.
- xValue z `targetChoice` w jednej ofercie (dziś nieprodukowane — Fireball
  ma własną ścieżkę bez deskryptora), stun (`amongTargets` = 1 ziarno).
