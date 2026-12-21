# PLAN 2026-12-19 — uwaga F: Glaring Aegis zakładana na kreaturę przeciwnika (klasyfikacja wrogości aury)

## Zgłoszenie (właściciel, uwaga F z testów)

„Karta Glaring Aegis. Bot rzuca ją... NA KREATURĘ PRZECIWNIKA. Buffuje ją.
Co za bezsens.” Glaring Aegis (M20, {W}): „Enchant creature. When this Aura
enters, tap target creature an opponent controls. Enchanted creature gets
+1/+3.” Naturalne zagranie: aura na SWOIM stworze (+1/+3) + ETB tapuje
CUDZEGO (osobny cel). Bot robił odwrotnie: kładł na cudzym (daje mu +1/+3).

## Diagnoza (zmierzone `.arena/repro-f.mjs`)

Stan: własny 2/2 + wrogi 3/3, Glaring Aegis w ręku, main bota.

- `scoreCommand` (heuristic-bot.js ~:14622, gałąź czaru aury): host wybiera
  rozgałęzieniem `auraIsHostile` (~:11811). Wrogość = „kotwica” (Pacifism-
  like): na wroga = miękki removal (`auraHostileEnemyBase + …`), na własnym =
  strzał we własną stopę. Przyjazna = buff tylko na własnym
  (`-auraNoTargetPenalty` na cudzym).
- **F-99/1 (root cause, klasa L50):** `auraIsHostile` ma gałąź „wrogość
  zapisana w TRIGGERZE wejścia” (Spectral Prison `lock_untap`): liczy TYPY
  efektów z `HOSTILE_PERMANENT_EFFECTS` **nie patrząc, w kogo efekt uderza**.
  `tap_permanent` jest na tej liście (45) — a Glaring Aegis ma ETB
  `tap_permanent` z WŁASNYM celem triggera (`requiresTarget:
  creature_opponent_controls`) — tap idzie w ODDZIELNY cel („tap target
  creature an opponent controls”), NIE w gospodarza. Aura klasyfikowana jako
  wroga-kotwica → bot ceni ją jako removal na cudzym stworze → kładzie na
  wrogu (+1/+3 gratis dla niego). Pomiar PRZED: `cast_permanent foe`.
- Klasa = aury z ETB efektem wrogim i WŁASNYM celem triggera (dziś w
  katalogu sam Glaring Aegis; kształt ≠ nazwa, ADR 0002). Kontrprzykłady
  nietknięte: Capture Sphere (`tap_enchanted_permanent` w GOSPODARZA),
  Spectral Prison (`doesntUntap` w deskryptorze), Chronic Flooding (M206:
  trigger późniejszy + `applyTo: enchanted_controller`) — pomiar PRZED:
  wszystkie trafiają wroga POPRAWNIE.

## Fix (root cause, po kształcie triggera)

`src/controllers/heuristic-bot.js`, gałąź ETB `auraIsHostile`: trigger
z `requiresTarget` ma WŁASNY cel — efekt uderza w TEN cel, nie w
gospodarza → taki trigger nie czyni aury wrogą względem gospodarza
(`return false` przed tabelą efektów). Gałąź M206 (triggery późniejsze)
i deskryptor (`doesntUntap`, pompa ujemna, `losesKeywords`, cantAttack/
cantBlock) bez zmian. Efekt: Glaring Aegis → przyjazna → na własnym
(+1/+3 rośnie ciałem gospodarza), cudzy odrzucony (`-auraNoTargetPenalty`).

Świadomie poza zakresem: rider ETB tap nie jest doliczany do wyceny
przyjaznej (`anticipatedTailValue` nie zna `enter_battlefield` — like=0) —
to niedoszacowanie wartości, NIE błędne celowanie; zgłoszenie dotyczy
wyboru gospodarza.

## Piny (`test/uwaga-f-glaring-aegis-host.test.js`, RED→GREEN)

Harness jak `m206-audyt-rozgrywek` (createGameState + addObject + addMana +
jumpToStep + `createHeuristicBot().chooseCommand(playerView(...))`).

- **F1 (właściciel):** Glaring Aegis + własny 2/2 + wrogi 3/3 → bot wybiera
  `cast_permanent` na WŁASNYM. RED przed fixem: `foe`.
- **F2 (klasa, ADR 0002):** sam Glaring Aegis, tylko wrogi stwór → bot NIE
  rzuca na wroga (wybór ≠ cast na `foe`). RED: rzucał.
- **F3 (anty-overfix):** Capture Sphere (`tap_enchanted_permanent` w
  gospodarza) → dalej na WROGA. GREEN przed/po.
- **F4 (anty-overfix):** Spectral Prison (`doesntUntap`) → dalej na WROGA.
- **F5 (anty-overfix):** Chronic Flooding (M206) → dalej na WROGI ląd,
  nigdy na własny.

Mutacja (wycofanie `requiresTarget`-guarda) → F1/F2 czerwone.

## Etapy (jeden zielony krok = jeden commit)

1. **E0 (ten commit):** plan PRZED kodem.
2. **E1:** fix `auraIsHostile` + piny F1–F5 + mutacja; bramy: `npm test`
   (log, tail), `npm run build`, pomiar repro (foe → own).
3. **E2:** `docs/PMSSB.md` (§PMSSB-99), handoff, PROJECT_HISTORY, opis PR.
