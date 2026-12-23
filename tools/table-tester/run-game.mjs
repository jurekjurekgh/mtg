#!/usr/bin/env node
/**
 * Żywy tester stołu — „gracz automatyczny" na prawdziwym artefakcie.
 *
 * Ładuje zbudowany jednoplikowy artefakt `dist/mtg-table.html` w jsdom
 * (headless DOM bez przeglądarki), uruchamia partię człowiek-vs-bot i gra
 * rolę GRACZA: klika akcje w panelu „Twoje działania", odpowiada na modale
 * wyboru (mulligan, szukanie, scry/surveil, wizardy walki itd.), zamyka
 * modal „Rozgrywka" — dokładnie tak, jak robiłby to człowiek.
 *
 * Efekt: transkrypt obserwacji — co gracz widzi na stole w kolejnych krokach
 * (wskaźnik tury, stos, panel akcji, ręka, pola, log). Służy do audytu UX
 * i rozgrywki „z perspektywy gracza": etykiety, modale, zachowanie bota,
 * kolejność rozstrzygania — rzeczy, których testy engine nie łapią.
 *
 * Wymagania: Node >= 22, `npm run build` (artefakt), zależność `jsdom`
 * (instalowana w tym katalogu: `npm i`).
 *
 * Użycie:
 *   node run-game.mjs --human green --bot red --seed 42 --steps 300 --out t.txt
 *
 * Pełna instrukcja: docs/setup/TESTER_STOLU.md
 */
// M203: `jsdom` importowany LENIWIE w `boot()`. Statyczny import na górze pliku
// sprawiał, że KAŻDE uruchomienie narzędzia (także `--help`, `--list-decks`
// i walidacja nazw talii) wymagało `npm i` w tym katalogu — a CI instaluje
// zależności tylko w korzeniu repo, więc testy CLI testera padały tam
// MODULE_NOT_FOUND, choć lokalnie były zielone (AGENTS.md: „samodzielnie
// zielony znaczy cały pakiet", tu: w środowisku CI).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extractBotMoves, extractModalChoice, extractTileText, chronologicalLogEntries, modalIntroText } from './extract.mjs';
import { runDetectors, formatFindings, harmfulCardNames } from './detectors.mjs';
import { observeRuntimeErrors } from './runtime-errors.mjs';
import { PLAY_REGEX, SAFE_REGEX, GREEDY_PRIORITY } from './actions.mjs';
import { chooseXWizard } from './x-wizard.mjs';
// O-5 (sesja 2026-10-27c): etykiety akcji w logu transkryptu — cała treść
// w jawnym limicie, ucięcie ZAWSZE z wielokropkiem (patrz labels.mjs).
import { actionLabelForLog } from './labels.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACT = path.resolve(__dirname, '../../dist/mtg-table.html');
const DECKS_DIR = path.resolve(__dirname, '../../decks');

// ---------------------------------------------------------------------------
// Argumenty CLI
// ---------------------------------------------------------------------------
export function parseArgs(argv) {
  const opts = {
    // M203: talie per PLAN od M178 (ADR 0023) — `green`/`red` przestały
    // istnieć, a tester grał wtedy tym, co artefakt miał wybrane domyślnie,
    // nagłówkując transkrypt podaną nazwą (cichy fałsz). Domyślne = pierwsza
    // i czwarta talia stałej próbki benchmarku (tools/benchmark.mjs).
    human: 'dominaria-wrg',
    bot: 'ravnica-wur',
    seed: 42,
    steps: 300,
    out: 'transcript.txt',
    quiet: false,
    snapshotEvery: 3,
    help: false,
    // M97: profil zachowania gracza — dotąd tester zawsze klikał „pierwszą
    // opcję", więc całe gałęzie UI (inne tryby modalne, inne cele, bloki,
    // ptaszki) nigdy nie były odwiedzane.
    profile: 'greedy',
    policySeed: 1,
    tickRate: 0,
    listDecks: false,
  };
  const take = (i, name) => {
    if (i + 1 >= argv.length) throw new Error(`Opcja ${name} wymaga wartości`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--human' || a === '-h') { opts.human = take(i, a); i += 1; }
    else if (a === '--bot' || a === '-b') { opts.bot = take(i, a); i += 1; }
    else if (a === '--seed' || a === '-s') { opts.seed = Number(take(i, a)); i += 1; }
    else if (a === '--steps' || a === '-n') { opts.steps = Number(take(i, a)); i += 1; }
    else if (a === '--out' || a === '-o') { opts.out = take(i, a); i += 1; }
    else if (a === '--quiet' || a === '-q') opts.quiet = true;
    else if (a === '--snapshot-every') { opts.snapshotEvery = Number(take(i, a)); i += 1; }
    else if (a === '--profile' || a === '-p') { opts.profile = take(i, a); i += 1; }
    else if (a === '--policy-seed') { opts.policySeed = Number(take(i, a)); i += 1; }
    else if (a === '--tick-rate') { opts.tickRate = Number(take(i, a)); i += 1; }
    else if (a === '--list-decks') opts.listDecks = true;
    else if (a === '--help') opts.help = true;
    else throw new Error(`Nieznana opcja: ${a}`);
  }
  // M203: nieistniejąca talia to BŁĄD, nie cichy fallback. Sterownik wybiera
  // talię pętlą „jeśli opcja pasuje, ustaw" — bez tego sprawdzenia partia
  // startowała na innej talii, niż zapowiadał nagłówek transkryptu (L24).
  const available = deckNames();
  for (const [flag, deck] of [['--human', opts.human], ['--bot', opts.bot]]) {
    if (!available.includes(deck)) {
      throw new Error(`Nie ma talii „${deck}" (${flag}). Dostępne: ${available.join(', ')}`);
    }
  }
  return opts;
}

/** Nazwy talii w `decks/` (bez rozszerzenia) — jedno źródło dla CLI i pomocy. */
export function deckNames() {
  return fs.readdirSync(DECKS_DIR).filter((f) => f.endsWith('.txt')).map((f) => f.replace('.txt', ''));
}

// Audyt PR #180 (pętla jakości, klasa L41): HELP pokazuje domyślne talie
// z parseArgs (jedno źródło), nie własną kopię — po zmianie nazwy talii
// (ravnica-wub → ravnica-wur, batch 71/72) HELP pozostał na starej nazwie,
// choć domyślne w kodzie było poprawne. Pin: test/m203-talie-testera-
// -i-dokumentacji.test.js M203/8 (behawioralnie, z wyjścia --help).
const DEFAULTS = parseArgs([]);
const HELP = `Żywy tester stołu — automatyczny gracz na prawdziwym artefakcie (jsdom).

Użycie:
  node run-game.mjs [opcje]

Opcje:
  --human <talia>        talia gracza (nazwa pliku decks/*.txt bez .txt) [${DEFAULTS.human}]
  --bot <talia>          talia bota                                              [${DEFAULTS.bot}]
  --seed <n>             seed partii                                            [42]
  --steps <n>            limit kroków gry                                      [300]
  --out <plik>           plik transkryptu                              [transcript.txt]
  --quiet, -q            bez snapshotów co krok (mniejszy transkrypt)
  --snapshot-every <n>   snapshot co n kroków (tylko przy --quiet)                 [3]
  --profile, -p <nazwa>  profil gracza: greedy | random | defensive | explorer
                         | impatient (klika W TRAKCIE pauzy bota)        [greedy]
                         | hoarder (trzyma w ręce karty „z ręki": bloodrush)
  --policy-seed <n>      seed decyzji profilu (deterministycznie)                  [1]
  --tick-rate <0..1>     jak często gracz „ptaszkuje" akcję (wycisza auto-pass)    [0]
  --list-decks           wypisz talie z decks/ i zakończ (bez partii)
  --help                 ten tekst

Profile gracza:
  greedy     — jak dotąd: pierwsza sensowna akcja, wszyscy do ataku (regresja)
  random     — losowy wybór akcji i opcji modala (odwiedza rzadkie gałęzie UI)
  defensive  — unika ataku, chętnie blokuje, woli zdolności od czarów
  explorer   — preferuje akcje NIEODWIEDZONE w tej partii (pokrycie UI)

Talie: ${deckNames().join(', ')}

Przed uruchomieniem: npm run build (artefakt dist/mtg-table.html) i npm i (jsdom).

Pełna instrukcja: docs/setup/TESTER_STOLU.md
`;

// ---------------------------------------------------------------------------
// jsdom + polyfill-e
// ---------------------------------------------------------------------------
async function boot() {
  const { JSDOM } = await import('jsdom');
  if (!fs.existsSync(ARTIFACT)) {
    throw new Error(`Brak artefaktu: ${ARTIFACT}\nUruchom najpierw: npm run build`);
  }
  const html = fs.readFileSync(ARTIFACT, 'utf8');
  const runtimeErrors = [];
  const dom = new JSDOM(html, {
    beforeParse: (window) => observeRuntimeErrors(window, runtimeErrors),
    runScripts: 'dangerously',
    // M103: ?tester=1 włącza w artefakcie mostek window.__mtgDebug (sonda
    // „oferta bez skutku" — fingerprint stanu + wykonanie komendy na klonie).
    url: 'http://localhost:8123/table?tester=1',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const { document } = window;
  if (!window.requestAnimationFrame) window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
  if (!window.cancelAnimationFrame) window.cancelAnimationFrame = (id) => clearTimeout(id);
  if (!window.crypto?.getRandomValues) {
    window.crypto = { getRandomValues: (arr) => { for (let i = 0; i < arr.length; i += 1) arr[i] = Math.floor(Math.random() * 256); return arr; } };
  }
  window.confirm = () => true;
  return { window, document, runtimeErrors };
}

// ---------------------------------------------------------------------------
// Pomocnicze (document z boot(); funkcje budowane per-uruchomienie)
// ---------------------------------------------------------------------------
const text = (el) => (el ? (el.textContent ?? '').replace(/\s+/g, ' ').trim() : '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const visible = (el) => el && el.className && String(el.className).includes('active');

// ---------------------------------------------------------------------------
// Główny sterownik
// ---------------------------------------------------------------------------
export async function runTableGame({
  human, bot, seed, steps, out, quiet, snapshotEvery, log,
  profile = 'greedy', policySeed = 1, tickRate = 0,
}) {
  const { window: domWindow, document, runtimeErrors } = await boot();
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  // M103 (L15): mostek diagnostyczny artefaktu (?tester=1) — sonda „oferta
  // bez skutku" (fingerprint + wykonanie komendy na klonie z pasywnym
  // przeciwnikiem). Bez mostka detektor `noop` po prostu nie działa.
  const debugApi = domWindow.__mtgDebug ?? null;
  /**
   * Kafle strefy (pola rozdzielone „·" przez extractTileText — bez zlepień
   * sąsiednich <div> jak w M80–M87).
   *
   * M126/#3: wcześniej snapshot ZWIJAŁ kafle o tym samym prefiksie (40 znaków
   * tekstu), więc dwa realne permanenty o tej samej nazwie widniały jako
   * JEDEN. Tak zniknął ze stołu drugi Guidestone Compass (token-kopia
   * z Cogwork Assemblera), a panel akcji pokazywał przy tym dwie grupy
   * „Cel zdolności: Guidestone Compass" — obraz stołu przeczył panelowi
   * i prowadził diagnozę na manowce (podejrzenie błędu grupowania w UI,
   * którego nie było).
   *
   * Transkrypt ma odwzorowywać stół, więc liczymy EGZEMPLARZE: identyczne
   * kafle zwijamy z jawnym mnożnikiem „×N" zamiast po cichu je gubić.
   */
  const tiles = (zoneSel, limit = 12) => {
    const counts = new Map();
    const order = [];
    for (const el of $$(`${zoneSel} .tile`)) {
      const t = extractTileText(el);
      if (!t || t.length < 3) continue;
      if (!counts.has(t)) { counts.set(t, 0); order.push(t); }
      counts.set(t, counts.get(t) + 1);
    }
    const out = [];
    for (const text of order) {
      const n = counts.get(text);
      out.push(n > 1 ? `${text} ×${n}` : text);
      if (out.length >= limit) break;
    }
    return out;
  };
  const lines = [];
  // Oddzielny chronologiczny strumień dla detektora okien. Modal ruchu bota
  // bywa pokazany DOPIERO po auto-passie i zawiera starsze zdarzenia — nie
  // wolno wyciągać ich kolejności z kolejności echa w transkrypcie.
  const responseLines = [];
  let flushResponseLog = () => {};
  const logL = (s) => {
    if (/^\s*(?:>>|\[modal choice\]|\[combat wizard\])/.test(s)) {
      // Najpierw dopisz zdarzenia, które doprowadziły do decyzji człowieka.
      flushResponseLog();
      responseLines.push(s);
    }
    lines.push(s); log?.(s);
  };
  // M171/Z5 (klasa L33): appendFileSync DOKLEJAŁ nowy przebieg do starego
  // pliku przy tym samym --out — transkrypt zawierał dwa przebiegi naraz
  // (stare linie sprzed fixu + nowe po nim) i wygenerował fałszywą hipotezę
  // o „niedziałającym fixie". Transkrypt = JEDEN przebieg.
  // M203: ścieżka względna jest liczona od katalogu narzędzia, nie od bieżącego
  // katalogu — uruchomienie z korzenia repo zostawiało `transcript.txt` obok
  // `package.json`, poza zasięgiem `.gitignore` (który pilnuje tylko
  // `tools/table-tester/transcript.txt`).
  const outPath = path.isAbsolute(out) ? out : path.resolve(__dirname, out);
  // M205: `--out audyt-m205/g1.txt` do NIEISTNIEJĄCEGO katalogu wywracało zapis
  // (ENOENT) DOPIERO na końcu przebiegu — partia trwała ~40 s, po czym cały
  // transkrypt przepadał, a z nim dowód audytu (klasa L24/L33: brak śladu =
  // pomiar do powtórzenia). Katalog tworzymy z góry.
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const flush = () => fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');

  // --- M97: deterministyczna losowość polityki (ADR 0005 — bez Math.random) --
  let rngState = (policySeed >>> 0) || 1;
  const rnd = () => {
    // xorshift32 — powtarzalny przy tym samym --policy-seed.
    rngState ^= rngState << 13; rngState >>>= 0;
    rngState ^= rngState >> 17;
    rngState ^= rngState << 5; rngState >>>= 0;
    return rngState / 0xffffffff;
  };
  const pickRandom = (arr) => (arr.length ? arr[Math.floor(rnd() * arr.length) % arr.length] : null);
  // M206: deterministyczna kolejność losowa (Fisher-Yates na `rnd`, ADR 0005) —
  // profil `random` ma odwiedzać INNE podzbiory celów kreatora wielocelowego
  // niż „pierwsze N wierszy", ale przy tym samym --policy-seed powtarzalnie.
  const shuffleForPolicy = (arr) => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rnd() * (i + 1)) % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  // Pokrycie UI: co gracz już widział / kliknął (profil `explorer` i raport).
  const seenActions = new Set();     // etykiety akcji (bez wartości zmiennych)
  const clickedActions = new Set();
  const seenModals = new Set();
  const actionRecords = [];          // { label, hasTick, commandKey } — detektor osi 3
  // M99: panel akcji w KAŻDYM kroku — detektor martwego okna (Forever Young)
  // nie może zależeć od snapshotów, bo `--quiet` je wyłącza.
  const windowRecords = [];          // { actions, gameOver, logTail, newestLogEntry }
  // M103 (L15): rekordy sondy „oferta bez skutku" dla detektora `noop` —
  // { label, source, applied|scanned, probe } dla ofert panelu i modala.
  const probeRecords = [];
  // M104 (reguła M99): ODRZUCENIA komend zbierane strukturalnie. Dotąd
  // detektor `rules` widział je wyłącznie w linii `LOG:` snapshotu, więc pod
  // `--quiet` nie zgłaszał ich wcale. Sterownik czyta wpisy `.log-rejection`
  // z DOM po każdym kliknięciu i przekazuje różnicę do runDetectors.
  const rejectionRecords = [];
  let rejectionsSeen = 0;
  // M138/Z1 (reguła M99: dane strukturalne, nie parsowanie snapshotów):
  // nazwy permanentów NA MOIM polu bitwy, zbierane w każdym kroku. Detektor
  // `detectBotBuffsMyCreatures` musi wiedzieć, czyj jest cel — pod `--quiet`
  // linii „MOJE POLA:" w transkrypcie nie ma w ogóle.
  const myPermanentNames = new Set();
  const enemyPermanentNames = new Set();
  // Czy w BIEŻĄCYM oknie gracz zaznaczył ptaszek wyciszenia. Zaznaczenie
  // przewija grę (session.recheckAutoPass — feature 2026-08-11), więc
  // kliknięcie zaraz po nim trafia w panel sprzed przewinięcia i engine
  // odrzuca komendę. To ARTEFAKT POLITYKI testera (jak double-tap profilu
  // `impatient`), nie błąd reguł — detektor klasyfikuje go osobno.
  let tickedThisWindow = false;
  // M206 (lekcja z tej sesji): selektor sterownika, ktory nie pasuje do
  // niczego, NIE daje bledu - daje cicha petle. Zly selektor kreatora
  // wielocelowego kazal testerowi 300 razy otworzyc i anulowac to samo okno,
  // a raport konczyl sie pogodnym „DETEKTORY: brak zgloszen", bo zaden krok
  // gry sie nie wykonal. Liczymy, ile razy z rzedu NIE UDALO SIE zamknac tego
  // samego okna wyborem; po progu przerywamy przebieg glosno, zamiast krecic
  // sie do wyczerpania `--steps`.
  const MULTI_WIZARD_STUCK_LIMIT = 5;
  let multiWizardFailures = 0;
  let multiWizardLastIntro = null;
  // Wpisy logu, które są DOWODEM przebiegu reguł (M205). Celowo wąska lista:
  // transkrypt ma nie puchnąć od zwykłych zdarzeń, które i tak widać w modalu
  // „Rozgrywka" i w snapshotach.
  const MAIN_LOG_EVIDENCE = /^Auto-pass:/;
  const collectRejections = (action) => {
    const entries = $$('#log .log-rejection').map((e) => text(e).trim()).filter(Boolean);
    // M346/F8 + C3: nowe odrzucenia są NA KOŃCU DOM (log chronologiczny).
    if (entries.length < rejectionsSeen) rejectionsSeen = 0;
    const fresh = chronologicalLogEntries(entries, entries.length - rejectionsSeen);
    for (const reason of fresh) {
      rejectionRecords.push({
        action: String(action ?? '').slice(0, 90),
        reason: reason.slice(0, 120),
        afterTick: tickedThisWindow,
      });
    }
    rejectionsSeen = entries.length;
  };
  // M205 (audyt PR #77): niektóre wpisy głównego logu są DOWODEM na przebieg
  // reguł, a nie ozdobą — auto-pass człowieka przy niepustym stosie mówi, że
  // gracz dostał priorytet i go oddał (CR 117.3b/117.4). Pod `--quiet`
  // snapshotów nie ma wcale, a linia `LOG:` w snapshocie niesie tylko OGON
  // (ostatnie 6 wpisów), więc dowód gubił się między krokami i detektor
  // `detectNoResponseWindow` zgłaszał legalne rozstrzygnięcie jako brak okna
  // na odpowiedź. Zbieramy więc NOWE wpisy logu po indeksie — niezależnie od
  // trybu snapshotów.
  let mainLogSeen = 0;
  const collectMainLog = () => {
    const entries = $$('#log .log-event, #log .log-rejection, #log .log-system')
      .map((e) => text(e).trim()).filter(Boolean);
    // UWAGA: C3 (zgłoszenie 2026-09-20) zmienił kolejność renderu na
    // CHRONOLOGICZNĄ — nowe wpisy dokładają się na KOŃCU listy DOM.
    // Liczenie indeksem od końca (a nie od przodu) jest istotne: pierwsza
    // wersja tego kodu czytała najstarsze wpisy jako „nowe" i nie znalazła
    // ani jednego wpisu (pomiar: 0 trafień w transkrypcie mimo obecności
    // wpisu w logu).
    if (entries.length < mainLogSeen) mainLogSeen = 0;  // log przycięty/przerysowany
    const freshCount = entries.length - mainLogSeen;
    // Ta sama kolejność co w snapshotach i kolektorze odrzuceń (M346/F8).
    const fresh = chronologicalLogEntries(entries, freshCount);
    for (const entry of fresh) {
      responseLines.push(`  LOG: ${entry}`);
      if (!MAIN_LOG_EVIDENCE.test(entry)) continue;
      logL(`  LOG: ${entry.slice(0, 160)}`);
    }
    mainLogSeen = entries.length;
  };
  flushResponseLog = collectMainLog;
  const normalize = (t) => t.replace(/\d+/g, 'N').replace(/\s+/g, ' ').trim().slice(0, 60);

  // --- M97: ptaszkowanie akcji (oś 3) --------------------------------------
  // Gracz-człowiek zaznacza ptaszek „nie przerywaj auto-passu" przy akcjach,
  // których nie chce oglądać. Tester rejestruje, KTÓRE akcje w ogóle mają
  // ptaszek (detektor osi 3), i przy --tick-rate > 0 czasem go klika.
  const recordAndMaybeTick = async (buttons) => {
    for (const { b, t } of buttons) {
      const tick = b.querySelector?.('.action-ignore-input');
      const label = normalize(t);
      if (!seenActions.has(label)) {
        seenActions.add(label);
        // M189/Z3: rekord niesie TYP KOMENDY z `data-option-key` — etykieta
        // („Wybierz: Cel (7 opcji)") nie odróżnia wyciszalnego celu czaru od
        // OBOWIĄZKOWEJ decyzji narzuconej przez kartę (Cuombajj Witches:
        // `resolve_opponent_target`), a detektor osi 3 musi je rozdzielić.
        // Opcje grupy nie są w DOM przycisku (modal buduje je po kliknięciu),
        // więc źródłem prawdy jest klucz komendy, nie tekst.
        const optionKey = b.dataset?.optionKey ?? b.getAttribute?.('data-option-key') ?? '';
        actionRecords.push({ label: t.trim(), hasTick: Boolean(tick), commandKey: String(optionKey) });
      }
      if (tick && !tick.checked && tickRate > 0 && rnd() < tickRate) {
        tick.click();
        tickedThisWindow = true;
        await sleep(30);
        logL(`  [ptaszek] wyciszam: ${actionLabelForLog(t)}`);
      }
    }
  };

  /**
   * M104: SKAN wszystkich widocznych ofert w oknie — nie tylko tej, którą
   * gracz kliknie. Do M103 sonda mierzyła wyłącznie kliknięcie, więc oferta
   * bez skutku, której polityka gracza akurat nie wybrała, nigdy nie była
   * mierzona (weryfikacja mutacyjna M104: cofnięta bramka „odkręć nietapnięty
   * ląd" pokazywała no-opy w panelu, a oś `noop` milczała — bo tester klikał
   * co innego). Sonda działa na KLONIE stanu, więc skan jest bezpieczny.
   *
   * Każdy klucz opcji sondujemy RAZ na partię (dedupe) i z limitem
   * PROBE_SCAN_CAP — inaczej koszt rośnie z kwadratem długości partii.
   */
  const probedKeys = new Set();
  const PROBE_SCAN_CAP = 600;
  const scanOffers = (buttons, source) => {
    if (!debugApi) return;
    for (const { b, t } of buttons) {
      const key = b?.dataset?.optionKey;
      if (!key || probedKeys.has(key)) continue;
      if (probedKeys.size >= PROBE_SCAN_CAP) return;
      probedKeys.add(key);
      let probe;
      try {
        probe = debugApi.probe(key);
      } catch {
        probe = { ok: false, reason: 'probe_throw' };
      }
      if (probe) probeRecords.push({ label: String(t ?? '').trim(), source, scanned: true, applied: false, probe });
    }
  };

  /**
   * M103 (L15) + M104: kliknięcie ZMIERZONE sondą „oferta bez skutku".
   * PRZED kliknięciem sonda wykonuje tę samą komendę na KLONIE stanu
   * (pasywny przeciwnik) — prawdziwej partii nie dotyka; PO kliknięciu
   * fingerprint mówi, czy partia klik w ogóle przyjęła (`applied`; klik
   * odrzucony przez UI nie jest dowodem na nic).
   *
   * `source` rozróżnia miejsce oferty: `panel` (przycisk „Twoje działania")
   * i `modal` (opcja wizarda wyboru — M104). Detektor traktuje je inaczej:
   * w modalu opcja „nic nie rób" jest legalnym wyborem, nie błędem.
   */
  const clickProbed = async (button, label, source, { doubleTap = false, settle = 120 } = {}) => {
    const optionKey = button?.dataset?.optionKey ?? null;
    let probe = null;
    if (optionKey && debugApi) {
      try {
        probe = debugApi.probe(optionKey);
      } catch {
        probe = { ok: false, reason: 'probe_throw' };
      }
    }
    const beforeFp = debugApi ? debugApi.fingerprint() : null;
    button.click();
    if (doubleTap) button.click();
    await sleep(settle);
    const afterFp = debugApi ? debugApi.fingerprint() : null;
    collectRejections(label);
    if (optionKey && probe) {
      probeRecords.push({
        label: String(label ?? '').trim(),
        source,
        applied: Boolean(beforeFp && afterFp && beforeFp !== afterFp),
        probe,
      });
    }
  };

  // Polityka gracza: kolejność priorytetów akcji w panelu „Twoje działania".
  const pickAction = () => {
    const labels = $$('#actions button.action')
      .map((b) => ({ b, t: text(b) }))
      .filter(({ t }) => !t.includes('Poddaj'));
    if (labels.length === 0) return null;
    const by = (re) => labels.find(({ t }) => re.test(t));
    const all = (re) => labels.filter(({ t }) => re.test(t));

    // Akcje, które ZAWSZE wykonujemy najpierw — inaczej gra stoi
    // (obowiązkowe kroki i domknięcia efektów rozstrzyganych etapami).
    // M99: profil `impatient` gra jak człowiek, który NIE czeka na zamknięcie
    // pauzy bota — najpierw próbuje własnego ruchu, a „Wznów grę bota" klika
    // dopiero, gdy nic innego nie ma. Tylko taki gracz trafia w klasę błędów
    // „odrzucona komenda gubi pauzę" (M90/B, Forever Young): pozostałe profile
    // zawsze zamykały pauzę pierwszym kliknięciem i nigdy jej nie dotykały.
    const mandatory = by(/Dobierz kartę/)
      || by(/^Odrzuć:/)
      || by(/^Poświęć:/)
      // M223 (audyt Batch 50): decyzja „ląd do poświęcenia" (resolve_springbloom
      // — Roiling Regrowth, Springbloom Druid) blokowała testera („[STOP]"),
      // bo brakowało wzorca; to obowiązkowe domknięcie efektu, nie pomijamy.
      || by(/ląd do poświęcenia|Ląd do poświęcenia/)
      // Manifest Dread (Batch 50): wybór którą kartę zmanifestować to decyzja
      // blokująca — bez wzorca tester utknąłby na tej mechanice.
      || by(/^Zmanifestuj:/)
      || by(/^Weź ląd do ręki:/)
      || by(/^Nie bierz lądu/)
      || by(/^Rzuć z odbiciem:/)
      || by(/^Rzuć zawieszone:/)
      // M246 (audyt Żywym Testerem, 2026-08-28): pending decyzja „(możesz)"
      // (resolve_optional_trigger_choice — Veiled Ascension w upkeep przy
      // opóźnionym triggerze Plague Reavera) to BLOKUJĄCY wybór źródła—
      // efektu; bez wzorca tester zapisywał STOP (fałszywy „brak akcji"),
      // choć gra była grywalna. Wzorzec musi siedzieć w „mandatory" —
      // bez odpowiedzi stos stoi.
      || by(/\(możesz\)|efekt dobrowolny/)
      || (profile === 'impatient' ? null : by(/Wznów grę bota/))
      || by(/zakończ|Zakończ/)
      || by(/Rozstrzygnij obrażenia/);
    if (mandatory) return mandatory;

    /**
   * Nazwy kart w ręce, które mają bloodrush — czytane z KAFLA, czyli z tego,
   * co widzi gracz (profil `hoarder`, M256). Etykieta kafla niesie treść
   * zdolności („Bloodrush {R} — odrzuć: ..."), więc nie ma osobnego
   * deskryptora w UI.
   */
  const bloodrushCardNamesInHand = () => tiles('#hand')
    .filter((tile) => /bloodrush/i.test(tile))
    .map((tile) => tile.split('·')[0].trim())
    .filter(Boolean);

  // Pula „ruchów rozwijających" — z niej wybiera profil.
    // M155 (audyt żywym testerem): „Rzuć za warp:" (Weftblade Enhancer — nowa
    // mechanika Batch 38) to rzut PERMANENTA; bez wzorca tester nigdy nie
    // ćwiczył warp. Dokładamy do puli ruchów i priorytetów greedy.
    // M256: `Bloodrush:` — mechanika „z ręki" (Batch 51, Skinbrand Goblin).
    // Bez wzorca w puli profil `greedy` ZAWSZE zagrywał kartę („Zagraj:"),
    // więc przez 33 partie nie powstało ani jedno okno bloodrushu
    // (kardynał 2 z AUDYT_M255).
    // Wzorce w `actions.mjs` (wspólne z testem `test/tester-wzorce-akcji.test.js`).
    // E2 2026-09-13: pula MUSI znać „Obsadź:/Osiodłaj:" — inaczej klik w pojazd
    // (kreator załogi) nigdy nie powstaje, a transkrypt kłamie „brak akcji".
    const plays = all(PLAY_REGEX);
    // M250 (audyt Żywym Testerem, theros vs wiedzmin s=13): source-titled
    // (choiceSourceTitle) blokujące decyzje łamią WIELKĄ literę wzorców —
    // „Chittering Rats — karta z ręki na wierzch biblioteki" nie łapało się
    // w `Karta z ręki`/`Karta na wierzch` i tester wypisał fałszywy [STOP],
    // choć gra czekała grywalnie na kliknięcie. Dopisane wzorce niższej
    // litery: rats (M162/C), Exploit (poświęcenie), Satyr (bierz ląd
    // z odsłoniętych — `odsłonięte` nie złapie odmiany „-tych"), phyrexian
    // (zapłata: mana czy życie), Escape (karty do wygnania — `wygnaj` nie
    // złapie „wygnania"), rzuty permanenta z celem (Cel dla:).
    const decisions = all(/Odrzucenie karty|Poświęcenie|poświęć stwora|Zapłata|Dopłata|Karta z ręki|karta z ręki na wierzch|Wybór koloru|Wybór typu|Kolejność|Proliferate|Cel obrażeń|Rozdzielenie|Wybierz tryb|wybór trybu|Moonlit|Przekierowanie|Dobrowolna|Index|Rozstrzygnij|Pokój|wybierz cel|Karta do ręki|Szukanie|Wybór efektu|Karta na wierzch|Karty do grobu|Surveil|Stomping|odsłonięte|odsłoniętych|reveal_exile|Craft:|wygnaj|karty do wygnania|Exploit|bierz ląd|zapłata: mana|Cel dla:|pomijam|brak karty/);
    const pass = by(/Dalej|pass/);

    // Decyzje blokujące zawsze przed pasem (inaczej gra utyka).
    if (decisions.length > 0 && plays.length === 0) return decisions[0];

    switch (profile) {
      case 'random': {
        // Losowo spośród WSZYSTKIEGO, co da się kliknąć (czasem pass) —
        // odwiedza gałęzie UI, których stała kolejność priorytetów nigdy
        // nie dotyka.
        const pool = [...plays, ...decisions];
        if (pool.length === 0) return pass ?? labels[0];
        if (pass && rnd() < 0.15) return pass;
        return pickRandom(pool);
      }
      case 'defensive': {
        // Gracz ostrożny: zdolności i lądy tak, agresywne czary rzadziej,
        // chętnie oddaje priorytet (więcej okien reakcji dla bota).
        const safe = all(SAFE_REGEX);
        if (safe.length > 0) return pickRandom(safe);
        if (decisions.length > 0) return decisions[0];
        if (pass && rnd() < 0.5) return pass;
        return plays[0] ?? pass ?? labels[0];
      }
      case 'impatient': {
        // Niecierpliwy: cokolwiek własnego, byle nie czekać. Gdy engine ruch
        // odrzuci (bo priorytet ma wstrzymany bot), UI MUSI nadal dawać
        // wyjście — „Wznów grę bota" zamiast samego „Poddaj partię".
        const pool = [...plays, ...decisions];
        if (pool.length > 0) return pickRandom(pool);
        return by(/Wznów grę bota/) ?? pass ?? labels[0];
      }
      case 'hoarder': {
        // M256 (kardynał 2 z AUDYT_M255): profil dla mechanik „z ręki".
        // Trzyma w ręce karty, które mają bloodrush (stała kolejność
        // priorytetów zamawiała je na stół, zanim powstało okno ataku), i
        // używa ich, gdy tylko panel wystawi ofertę „Bloodrush:". Dzięki temu
        // przechodzimy end-to-end log i modal z M255/B1–B2.
        const bloodrushOffers = plays.filter(({ t }) => /^Bloodrush:/.test(t));
        if (bloodrushOffers.length > 0) return bloodrushOffers[0];
        const keep = bloodrushCardNamesInHand();
        const pool = [...plays, ...decisions].filter(({ t }) => !keep.some((name) => t.includes(name)));
        if (pool.length > 0) return pool[0];
        return pass ?? labels[0];
      }
      case 'explorer': {
        // Maksymalne pokrycie UI: najpierw akcje, których jeszcze NIE
        // klikaliśmy w tej partii.
        const fresh = [...plays, ...decisions].filter(({ t }) => !clickedActions.has(normalize(t)));
        if (fresh.length > 0) return fresh[0];
        const pool = [...plays, ...decisions];
        if (pool.length > 0) return pickRandom(pool);
        return pass ?? labels[0];
      }
      case 'greedy':
      default:
        // Zachowanie historyczne (regresja wyników z M80–M96) — kolejność
        // w GREEDY_PRIORITY, nazwana i pilnowana testem (dopisywanie nowych
        // czasowników etykiet tu, nie w łańcuchu `||`).
        for (const re of GREEDY_PRIORITY) {
          const hit = by(re);
          if (hit) return hit;
        }
        // M172/E: wizard podziału obrażeń ma własne wzorce wyżej; dalej decyzje
        return (decisions.length > 0 ? decisions[0] : null)
          || pass
          // M250 (audyt Żywym Testerem): dopóki w panelu jest JAKAKOLWIEK
          // klikalna akcja, „brak akcji" jest kłamstwem narzędzia, nie
          // sygnałem o grze (klasa L46 dotyczy okien BEZ ruchu). Ostateczny
          // fallback = pierwszy nie-Poddaj przycisk; prawdziwe ugrzęźnięcie
          // (samo Poddaj partię) nadal kończy się [STOP].
          || labels[0];
    }
  };

  /**
   * M106/Z9 (audyt stołu): KREATOR MANY (`#mana-wizard`, feature E.3a) —
   * rzut z niejednoznaczną płatnością otwiera modal „tapnij źródła po
   * jednym". Tester go nie znał, więc takie kliknięcie wyglądało w
   * transkrypcie na MARTWE (akcja zostawała w panelu), a cała ścieżka
   * płatności many nigdy nie była audytowana. Gracz-tester klika teraz
   * kolejne źródła, aż kreator sam odpali wstrzymaną komendę (albo się
   * zamknie).
   */
  const resolveManaWizard = async () => {
    const wizard = $('#mana-wizard');
    if (!wizard || !visible(wizard)) return false;
    // E4: intro z dzieci blokowych (separator), nie z `textContent` całości.
    const intro = modalIntroText($('#mana-wizard-body')).slice(0, 160);
    const sources = $$('#mana-wizard .mana-wizard-source');
    if (sources.length === 0) {
      const cancel = $$('#mana-wizard button').find((b) => /Anuluj|✕/.test(text(b)));
      logL(`  [kreator many] brak źródeł do tapnięcia — zamykam: ${intro}`);
      if (cancel) { cancel.click(); await sleep(60); }
      return true;
    }
    logL(`  [kreator many] ${intro} — źródła: ${sources.length}`);
    // PMSSB-94 (Żywy Tester, alara vs ravnica-wur s11): źródło z kosztem
    // aktywacji (Mana Cylix „{1}, {T}: dowolny kolor") po kliknięciu
    // DOPIERO wtedy pokazuje lądy płacące jego {1} — lista źródeł rośnie.
    // Pętla po liczbie źródeł z PIERWSZEGO odczytu (1) kończyła się przed tym
    // krokiem: anulowanie, ponowny rzut, 1210 powtórzeń do limitu czasu.
    // Teraz klikamy, dopóki kreator jest otwarty i ma źródła (z bezpiecznikiem).
    const MANA_WIZARD_CLICK_LIMIT = Math.max(16, sources.length * 2);
    for (let i = 0; i < MANA_WIZARD_CLICK_LIMIT; i += 1) {
      const fresh = $$('#mana-wizard .mana-wizard-source');
      if (fresh.length === 0 || !visible($('#mana-wizard'))) break;
      // Gracz tapuje ŚWIADOMIE: najpierw źródło pokrywające brakujący kolor
      // (kreator wypisuje „kolory do pokrycia: U"), a dopiero potem dowolne.
      // Bez tego tester tapał trzy Góry na koszt {1}{U} i marnował lądy.
      const need = (text($('#mana-wizard-body')).match(/kolory do pokrycia: ([WUBRG, ]+)/) ?? [])[1] ?? '';
      const needed = need.split(/[^WUBRG]+/).filter(Boolean);
      const covering = needed.length
        ? fresh.filter((b) => needed.some((c) => new RegExp(`\\(${c}[),]`).test(text(b))))
        : [];
      const pool = covering.length ? covering : fresh;
      const pick = profile === 'random' ? pickRandom(pool) : pool[0];
      logL(`  [kreator many] ${text(pick).slice(0, 60)}`);
      pick.click();
      await sleep(60);
    }
    if (visible($('#mana-wizard'))) {
      const cancel = $$('#mana-wizard button').find((b) => /Anuluj|✕/.test(text(b)));
      logL('  [kreator many] kreator nadal otwarty po wyczerpaniu źródeł — anuluję');
      if (cancel) { cancel.click(); await sleep(60); }
    }
    return true;
  };

  // M203/#3: ile wpisów modala pauzy bota już trafiło do transkryptu.
  let loggedBotMoveEntries = 0;
  // M252: ostatnie zalogowane wpisy (do rozróżnienia „ta sama rosnąca lista"
  // vs „nowe napełnienie po drenażu bufora") — patrz blok ekstrakcji modala.
  let loggedBotMoveLines = [];

  const resolveModal = async () => {
    if (await resolveManaWizard()) return true;
    const cr = $('#choice-request');
    if (!cr || !visible(cr)) return false;
    // E4 (audyt PR #130): `textContent` ciała modalu zlepia intro i etykiety
  // opcji w ciąg bez granic — transkrypt tracił czytelność tam, gdzie audyt
  // czyta wybory gracza (L27). `modalIntroText` skleja dzieci separatorem.
  const intro = modalIntroText($('#choice-request-body'));
    const opts = $$('#choice-request .choice-request-option');
    // Combat wizard: zaznacz pierwszego dowolnego atakującego (albo blokera),
    // potem zatwierdź. Dla bloków zaznaczamy po jednym blokerze na PIERWSZEGO
    // atakującego (prosta heurystyka), żeby obserwować walkę stwór–stwór.
    // M172/E: wizard podziału obrażeń (Inferno Titan) — steppery +/− i
    // „Zatwierdź podział". Polityka gracza: całość w PIERWSZEGO kandydata
    // (profil random: rozrzuca po kandydatach). Bez tej gałęzi tester
    // wisiał na modalu bez opcji .choice-request-option (M172, /tmp/e-flow).
    const divisionConfirm = $$('#choice-request button').find((b) => /Zatwierdź podział/.test(text(b)));
    if (divisionConfirm) {
      const pluses = $$('#choice-request .damage-wizard-plus');
      if (pluses.length > 0) {
        for (let guard = 0; guard < 12 && divisionConfirm.disabled; guard += 1) {
          const target = profile === 'random' ? pickRandom(pluses) : pluses[0];
          target.click();
          await sleep(20);
        }
      }
      logL(`  [division wizard] ${text($('#choice-request .damage-wizard-remaining')) || 'podział'}`);
      if (!divisionConfirm.disabled) {
        divisionConfirm.click();
        await sleep(80);
        return true;
      }
      // Nie dało się złożyć legalnego podziału — anuluj (modal wróci).
      const cancelBtn = $$('#choice-request button').find((b) => /Anuluj/.test(text(b)));
      if (cancelBtn) { cancelBtn.click(); await sleep(60); }
      return true;
    }
    // M241 (zgłoszenie J): KREATOR KOSZTU ESCAPE (`.escape-exile-confirm`) —
    // „zaznacz N kart z własnego grobu do wygnania” zamiast enumeracji
    // podzbiorów. Tester klika N pierwszych ptaszków i zatwierdza.
    const escapeConfirm = $$('#choice-request button').find((b) => /escape-exile-confirm/.test(String(b.className)));
    if (escapeConfirm) {
      const progress = text($('#choice-request .escape-exile-progress')) ?? '';
      const needMatch = /Wybrano (\d+) z (\d+)/.exec(progress);
      const need = needMatch ? Number(needMatch[2]) : null;
      const toggles = $$('#choice-request .escape-exile-toggle');
      if (toggles.length > 0 && need != null) {
        for (let i = 0; i < Math.min(need, toggles.length); i += 1) toggles[i].click();
        logL(`  [escape wizard] zaznaczono ${Math.min(need, toggles.length)} karty do wygnania (${progress})`);
        await sleep(60);
        const confirmNow = $$('#choice-request button').find((b) => /escape-exile-confirm/.test(String(b.className)));
        if (confirmNow && !confirmNow.disabled) { confirmNow.click(); await sleep(80); return true; }
      }
      const cancelBtn2 = $$('#choice-request button').find((b) => /Anuluj/.test(text(b)));
      if (cancelBtn2) { cancelBtn2.click(); await sleep(60); }
      return true;
    }
    // M203 (pętla jakości Żywym Testerem, innistrad vs wiedzmin seed 23):
    // KREATOR CELÓW WIELOKROTNYCH (`.multi-target-confirm`, np. Grave Exchange
    // „zaznacz cele (2)") nie miał żadnej gałęzi — tester renderował wizard
    // w pętli i nie posuwał gry ani o krok (partia wisiała do limitu czasu,
    // transkrypt w ogóle nie powstał, więc nie było czego audytować).
    // Polityka gracza: zaznacz tyle opcji, ile żąda wizard (status „zaznacz
    // cele (N)"), potem zatwierdź; gdy nie da się złożyć — anuluj.
    const multiConfirm = $$('#choice-request button').find((b) => /multi-target-confirm/.test(String(b.className)));
    // Uwaga C1 właściciela (2026-09-19, Merchant's Dockhand): kreator „Tap
    // X artefaktów” (tapXMode) — stepper X + checkboksy artefaktów. Polityka
    // testera: X = maksimum (tap wszystkie, największy przegląd biblioteki),
    // zaznacz dokładnie X wierszy, Zatwierdź. X=0 nie wymaga zaznaczeń.
    if (multiConfirm && $('#choice-request .multi-target-x')) {
      // Kreator ze stepperem X: „Tap X artefaktów” (Dockhand) ALBO X + cele
      // (Fireball). Polityka w `x-wizard.mjs` (D3, PR #135) — tam opis pętli
      // „Rzuć: Fireball” do limitu kroków, którą naprawia.
      const confirmOf = () => $$('#choice-request button').find((b) => /multi-target-confirm/.test(String(b.className)));
      const res = await chooseXWizard({
        readX: () => Number(text($('#choice-request .multi-target-x-count')) || 0),
        plus: $('#choice-request .multi-target-x-plus'),
        minus: $('#choice-request .multi-target-x-minus'),
        rows: () => $$('#choice-request .multi-target-toggle'),
        confirmEnabled: () => Boolean(confirmOf() && !confirmOf().disabled),
        sleep,
      });
      logL(`  [tap-x wizard] X=${res.x}, zaznaczonych ${res.picked}, wierszy w puli ${res.pool}`);
      const confirmX = confirmOf();
      if (confirmX && !confirmX.disabled) { confirmX.click(); await sleep(80); return true; }
      const cancelX = $$('#choice-request button').find((b) => /multi-target-cancel/.test(String(b.className)));
      if (cancelX) { cancelX.click(); await sleep(60); }
      return true;
    }
    // Kreator załogi (A2, crewMode — Bomat Bazaar Barge z kaladesh): generyczna
    // polityka M203 zaznacza JEDEN wiersz, a zatwierdzenie wymaga sumy mocy ≥ N
    // (licznik progu). Gdy wszyscy kandydaci są słabi (moc 1 < N, zmierzone
    // seed 77: Skilled Animator + Dockhand + …), pojedynczy ptaszek nie
    // wystarcza i kreator nie domykał się po 5 próbach. Polityka: klikiem od
    // najsilniejszego zbieramy moc do progu (silnik potwierdza legalność
    // stanem Zatwierdź — L48), potem zatwierdź; nie da się złożyć → anuluj.
    if (multiConfirm && /^(Obsadź|Osiodłaj):/.test(intro)) {
      const mocOf = (b) => {
        const row = b.closest?.('label') ?? b.parentElement;
        const m = /\(moc (\d+)\)/.exec(text(row) ?? '');
        return m ? Number(m[1]) : 0;
      };
      const crewRows = $$('#choice-request .multi-target-toggle').filter((b) => !b.disabled)
        .sort((a, b) => mocOf(b) - mocOf(a));
      logL(`  [crew wizard] ${intro.slice(0, 80)} — kandydatów ${crewRows.length}`);
      for (const row of crewRows) {
        const c = $$('#choice-request button').find((b) => /multi-target-confirm/.test(String(b.className)));
        if (c && !c.disabled) break;
        row.click();
        await sleep(20);
      }
      const confirmCrew = $$('#choice-request button').find((b) => /multi-target-confirm/.test(String(b.className)));
      if (confirmCrew && !confirmCrew.disabled) {
        confirmCrew.click();
        await sleep(80);
        return true;
      }
      const cancelCrew = $$('#choice-request button').find((b) => /multi-target-cancel/.test(String(b.className)));
      if (cancelCrew) { cancelCrew.click(); await sleep(60); }
      return true;
    }
    if (multiConfirm) {
      // M258 (pętla jakości, PR #89): KREATOR „CEL + POŚWIĘCENIE (KOSZT)"
      // (sacMode z M257-r5/C — Lash of the Balrog). Intro tego kreatora nie
      // niesie liczby („wskaż cel czaru oraz stwora do poświęcenia (koszt)"),
      // więc `needed` wychodziło 1: po kliknięciu CELU Zatwierdź dalej gaśnie
      // (brakuje OFIARY), a drugi klik pętla M203 cofała jako „ponad limit" —
      // 5 prób i przerwana partia bez transkryptu, więc kreator poświęcenia
      // z PR #88 nie był NIGDY przećwiczony na żywym stole. Wiersze celu to
      // .multi-target-row BEZ slot-row, ofiary — .multi-target-slot-row.
      // Polityka: legalna para cel+ofiara (najpierw omijamy parę cel=ofiara,
      // czyli pewny fizzle CR 601.2c), legalność potwierdza silnik (L48).
      if (/do poświęcenia \(kosz/.test(intro)) {
        const allToggles = $$('#choice-request .multi-target-toggle').filter((b) => !b.disabled);
        const isSacRow = (b) => String(b.parentElement?.className ?? '').includes('multi-target-slot-row');
        const targetRows = allToggles.filter((b) => !isSacRow(b));
        const sacRows = allToggles.filter(isSacRow);
        // M288/A: nazwa celu nie siedzi już w tekście ptaszka, tylko w osobnej
        // etykiecie `.picker-name` w tym samym wierszu (te nazwy porównuje
        // polityka „nie wybieraj ofiary będącej celem", więc muszą być czytane).
        const nameOfRow = (b) => {
          const fromText = text(b).replace(/^\s*\[[ x]?\]\s*/, '').trim();
          if (fromText) return fromText;
          const row = b.closest?.('label') ?? b.parentElement;
          const nameEl = row?.querySelector?.('.picker-name') ?? row;
          return text(nameEl).trim();
        };
        logL(`  [sacrifice wizard] ${intro.slice(0, 90)} — celów ${targetRows.length}, ofiar ${sacRows.length}`);
        const findConfirm = () => $$('#choice-request button')
          .find((b) => /multi-target-confirm/.test(String(b.className)));
        let onlyPair = null; // jedyna legalna para, jeśli bywa fizzle (cel = ofiara)
        let played = false;
        for (const t of targetRows) {
          t.click();
          await sleep(20);
          for (const s of sacRows) {
            s.click();
            await sleep(20);
            const c = findConfirm();
            if (c && !c.disabled) {
              if (nameOfRow(s) !== nameOfRow(t)) {
                c.click();
                await sleep(80);
                logL(`  [sacrifice wizard] rzucono: cel „${nameOfRow(t)}", ofiara „${nameOfRow(s)}"`);
                played = true;
                break;
              }
              onlyPair = { t, s };
            }
            s.click();
            await sleep(20);
          }
          if (played) break;
          t.click(); // cofnij cel, próbuj następnego
          await sleep(20);
        }
        if (!played && onlyPair) {
          onlyPair.t.click();
          await sleep(20);
          onlyPair.s.click();
          await sleep(20);
          const c = findConfirm();
          if (c && !c.disabled) {
            c.click();
            await sleep(80);
            logL('  [sacrifice wizard] rzucono (jedyna legalna para to fizzle: cel = ofiara)');
            played = true;
          }
        }
        if (played) { multiWizardFailures = 0; multiWizardLastIntro = null; return true; }
        multiWizardFailures = intro === multiWizardLastIntro ? multiWizardFailures + 1 : 1;
        multiWizardLastIntro = intro;
        logL(`  [sacrifice wizard] nie złożono legalnej pary (celów ${targetRows.length}, ofiar ${sacRows.length})`
          + ` — anuluję (próba ${multiWizardFailures}/${MULTI_WIZARD_STUCK_LIMIT})`);
        if (multiWizardFailures >= MULTI_WIZARD_STUCK_LIMIT) {
          throw new Error(`Kreator poświęcenia nie do zamknięcia po ${multiWizardFailures} próbach: ${intro.slice(0, 120)}`);
        }
        const cancelSac = $$('#choice-request button').find((b) => /multi-target-cancel/.test(String(b.className)));
        if (cancelSac) { cancelSac.click(); await sleep(60); }
        return true;
      }
      // F3 (sesja 01a07711): TRYB POZYCYJNY (M207) — „wskaż po jednym celu
      // dla każdej pozycji: 1. twój stwór … 2. stwór przeciwnika (opcjonalnie)…".
      // Wiersze to radio z `name="multi-target-slot-N"`, po jednym na pozycję.
      // Dotąd `needed` z tego intro wychodziło 1 (nie ma tam „zaznacz cele (N)"),
      // więc sterownik zaznaczał jeden ptaszek i utykał: Zatwierdź wymagał
      // kompletu pozycji obowiązkowych, 5 prób i przerwana partia (Assert
      // Perfection, worek-mroczny|theros s13 hoarder — zmierzone w audycie).
      // Polityka: jeden wiersz na pozycję (pierwszy z listy = realny cel,
      // „czar celowany ma być rzucony W CEL"), pozycja OPCJONALNA bez
      // kandydatów zostaje pusta — silnik ma wariant z `null` na tej pozycji
      // (B45/9), a kreator (F3) mapuje pustą opcjonalną na ten wariant.
      if (/po jednym celu dla każdej pozycji/.test(intro)) {
        const slotToggles = $$('#choice-request .multi-target-toggle').filter((b) => !b.disabled);
        const grupy = new Map();
        for (const b of slotToggles) {
          const m = String(b.name ?? '').match(/^multi-target-slot-(\d+)$/);
          if (m) {
            const idx = Number(m[1]);
            if (!grupy.has(idx)) grupy.set(idx, []);
            grupy.get(idx).push(b);
          }
        }
        logL(`  [slots wizard] ${intro.slice(0, 90)} — pozycji ${grupy.size}, ptaszków ${slotToggles.length}`);
        // PMSSB-94 (Żywy Tester, dominaria-ub vs zendikar-wu s7): Dead Ringers
        // — „two target nonblack creatures": obie pozycje mają TĘ SAMĄ listę,
        // a jeden obiekt nie może być celem dwóch pozycji jednego słowa
        // „target" (CR 115.3). „Pierwszy wiersz każdej pozycji" wybierał
        // dwa razy ten sam stwór → Zatwierdź wyłączony, 5 prób i przerwana
        // partia. Polityka: pierwszy wiersz o etykiecie jeszcze niewybranej
        // na wcześniejszej pozycji (po jednym elemencie, bez kombinacji).
        const etykieta = (b) => text(b.closest?.('label') ?? b.parentElement ?? b);
        const wybrane = new Set();
        for (const idx of [...grupy.keys()].sort((a, b) => a - b)) {
          const wiersze = grupy.get(idx);
          const juz = wiersze.find((b) => b.checked === true);
          if (juz) { wybrane.add(etykieta(juz)); continue; }
          const wiersz = wiersze.find((b) => !wybrane.has(etykieta(b))) ?? wiersze[0];
          wybrane.add(etykieta(wiersz));
          wiersz.click();
          await sleep(20);
        }
        const confirmSlots = $$('#choice-request button').find((b) => /multi-target-confirm/.test(String(b.className)));
        if (confirmSlots && !confirmSlots.disabled) {
          confirmSlots.click();
          await sleep(80);
          multiWizardFailures = 0;
          multiWizardLastIntro = null;
          return true;
        }
        multiWizardFailures = intro === multiWizardLastIntro ? multiWizardFailures + 1 : 1;
        multiWizardLastIntro = intro;
        logL(`  [slots wizard] nie złożono legalnego wyboru (pozycji ${grupy.size})`
          + ` — anuluję (próba ${multiWizardFailures}/${MULTI_WIZARD_STUCK_LIMIT})`);
        if (multiWizardFailures >= MULTI_WIZARD_STUCK_LIMIT) {
          throw new Error(`Kreator pozycyjny nie do zamknięcia po ${multiWizardFailures} próbach: ${intro.slice(0, 120)}`);
        }
        const cancelSlots = $$('#choice-request button').find((b) => /multi-target-cancel/.test(String(b.className)));
        if (cancelSlots) { cancelSlots.click(); await sleep(60); }
        return true;
      }
      // M206 → M288/A: selektorem testera jest `.multi-target-toggle`. Dawniej
      // był to PRZYCISK ze stanem w tekście („[ ] Mountain" / „[x] Mountain"),
      // dziś to natywny `<input type=checkbox>` w `<label>` (picker.js — ten sam
      // wiersz co w wizardzie walki). Poprzedni selektor nie
      // pasował do niczego, więc `boxes` było zawsze puste: kreator nigdy nie
      // dostawał zaznaczenia, „Zatwierdź" zostawał wyłączony, a „Anuluj"
      // otwierał ten sam modal od nowa — tester kręcił się w kółko
      // (zmierzone: 300 identycznych linii „opcji 0, potrzeba 1" i partia
      // bez ani jednego kroku). Skutek uboczny: ŻADEN czar wielocelowy
      // (Fireball, Wrap in Flames, Grave Exchange) ani mulligan z odłożeniem
      // kart nie były nigdy testowane — a to jest właśnie ta klasa modali,
      // którą właściciel kazał sprawdzić.
      // H (zgłoszenie 2026-10-15, Aerith „Schody”): kreator ma WARSTWĘ STUNA —
      // najpierw cele (ptaszki), potem JEDEN stun (radio `name=multi-target-stun`,
      // aktywne tylko dla wybranych celów). Tester liczy wtedy ptaszki celów, a
      // po zebraniu celów wybiera jedno radio stuna; bez tego traktował radia
      // jako cele i kończył na jednym celu.
      const stunRadiosNow = $$('#choice-request input[name="multi-target-stun"]');
      const hasStun = stunRadiosNow.length > 0;
      const rows = (hasStun
        ? $$('#choice-request input.multi-target-toggle[type="checkbox"]')
        : $$('#choice-request .multi-target-toggle')).filter((b) => !b.disabled);
      // Ile pozycji trzeba zaznaczyć: „zaznacz cele (2)", „zaznacz cele (1–3)"
      // albo „Mulligan: zaznacz 2 karty…". Bierzemy pierwszą liczbę z intro,
      // a przy zakresie „N–M" wystarczy minimum.
      const needed = Number((intro.match(/zaznacz(?: cele)?\s*\(?(\d+)/) ?? [])[1] ?? 1);
      // M288/A (uwaga właściciela z żywej gry): kreator wielocelowy przeszedł na
      // NATYWNE ptaszki `<input>` (ten sam picker co w wizardzie walki), więc
      // stan trzeba czytać z `checked`. Tekstowa marka „[x]" zostaje jako
      // fallback — inne mody kreatora (i starsze artefakty) nadal mogą jej użyć.
      const isChecked = (b) => b.checked === true || /^\s*\[x\]/.test(text(b));
      // M207: przy „up to N" (Wrap in Flames, You're Confronted by Robbers)
      // dolna granica wynosi ZERO, więc „Zatwierdź" jest aktywny od razu.
      // Warunek „klikaj, dopóki Zatwierdź wyłączony" kończył się wtedy po
      // zerowej liczbie iteracji: tester rzucał czar BEZ CELÓW i audyt
      // oglądał pusty przebieg („Wrap in Flames zostaje rozstrzygnięty" bez
      // jednego obrażenia). Ścieżka zaznaczania celów pozostawała nietknięta
      // mimo poprawnie otwartego kreatora.
      //
      // Docelowa liczba zaznaczeń: minimum wymagane przez silnik, a gdy ono
      // wynosi 0 — górna granica z intro („(0–3)" → 3), przycięta liczbą
      // dostępnych wierszy. Czar celowany ma być rzucony W CEL; to jedyny
      // sposób, żeby audyt zobaczył jego skutek.
      const upper = Number((intro.match(/zaznacz(?: cele)?\s*\(?\d+\s*[–-]\s*(\d+)/) ?? [])[1] ?? 0);
      const want = Math.min(Math.max(needed, upper, 1), rows.length);
      logL(`  [multi-target wizard] ${intro.slice(0, 160)} — opcji ${rows.length}, potrzeba ${needed}, celuję w ${want}`);
      // Zaznaczaj aż uzbierasz `want` ORAZ „Zatwierdź" przestanie być
      // wyłączony (silnik jest jedynym źródłem prawdy o legalności — L48).
      const order = profile === 'random' ? shuffleForPolicy(rows) : rows;
      for (const row of order) {
        const checkedNow = rows.filter(isChecked).length;
        if (checkedNow >= want && (hasStun || !multiConfirm.disabled)) break;
        if (isChecked(row)) continue;
        row.click();
        await sleep(20);
        // Zaznaczenie ponad limit silnika cofa legalność (Zatwierdź gaśnie) —
        // wtedy odznacz z powrotem i przestań dokładać.
        if (!hasStun && multiConfirm.disabled && rows.filter(isChecked).length > (needed || 1)) {
          row.click();
          await sleep(20);
          break;
        }
      }
      // H: warstwa stuna — po zaznaczeniu celów wybierz JEDEN stun z aktywnych radiów.
      if (hasStun && rows.some(isChecked)) {
        const aktywne = stunRadiosNow.filter((r) => !r.disabled);
        const wybrany = (profile === 'random' ? shuffleForPolicy(aktywne) : aktywne)[0];
        if (wybrany) { wybrany.click(); await sleep(20); }
      }
      const confirmNow = $$('#choice-request button').find((b) => /multi-target-confirm/.test(String(b.className)));
      if (confirmNow && !confirmNow.disabled) {
        confirmNow.click();
        await sleep(80);
        multiWizardFailures = 0;
        multiWizardLastIntro = null;
        return true;
      }
      // Nie dało się złożyć legalnego wyboru — odznacz wszystko i anuluj.
      multiWizardFailures = intro === multiWizardLastIntro ? multiWizardFailures + 1 : 1;
      multiWizardLastIntro = intro;
      logL(`  [multi-target wizard] nie złożono legalnego wyboru (zaznaczonych ${rows.filter(isChecked).length}/${rows.length}, wierszy ${rows.length})`
        + ` — anuluję (próba ${multiWizardFailures}/${MULTI_WIZARD_STUCK_LIMIT})`);
      if (multiWizardFailures >= MULTI_WIZARD_STUCK_LIMIT) {
        // „Anuluj" w tym kreatorze odtwarza to samo żądanie wyboru, więc bez
        // tego progu przebieg nie ma jak się skończyć.
        throw new Error(`Kreator wielocelowy nie do zamknięcia po ${multiWizardFailures} próbach `
          + `(wierszy ${rows.length}): ${intro.slice(0, 120)}`);
      }
      const cancelMulti = $$('#choice-request button').find((b) => /multi-target-cancel/.test(String(b.className)));
      if (cancelMulti) { cancelMulti.click(); await sleep(60); }
      return true;
    }
    const toggles = $$('#choice-request .combat-wizard-toggle');
    if (toggles.length > 0 && /(atakujących|blokujących)/.test(intro)) {
      // Atakujący: zaznacz WSZYSTKIE dostępne (dla „can't attack alone" potrzebny
      // partner — inaczej prosta heurystyka utyka na ciągłych odrzuceniach).
      // Bloki: zaznacz po jednym blokerze na PIERWSZEGO atakującego.
      const isAttackers = /atakujących/.test(intro);
      const targets = toggles.filter((i) => !i.disabled && !i.checked);
      if (isAttackers) {
        // M97: profil decyduje o skali ataku. `greedy` atakuje wszystkim
        // (zachowanie historyczne), `defensive` trzyma stwory w obronie,
        // `random`/`explorer` losują podzbiór — dzięki temu bot dostaje
        // różne sytuacje bojowe, a nie zawsze „wszyscy do przodu".
        let attackers = targets;
        if (profile === 'defensive') attackers = [];
        else if (profile === 'random' || profile === 'explorer') {
          attackers = targets.filter(() => rnd() < 0.6);
          if (attackers.length === 0 && targets.length > 0 && rnd() < 0.5) attackers = [targets[0]];
        }
        for (const t of attackers) { t.click(); await sleep(30); }
        logL(`  [combat wizard] atakuję ${attackers.length} z ${targets.length} stworów (profil ${profile})`);
      } else if (targets.length > 0) {
        // Bloki: wizard renderuje TEN SAM bloker w sekcji każdego atakującego,
        // więc zaznaczenie go dwa razy daje `illegal_blockers: Blocker jest
        // użyty więcej niż raz` (M98). Każdy bloker wybieramy najwyżej RAZ —
        // klucz to nazwa stwora z wiersza wizarda.
        const usedBlockers = new Set();
        const candidates = [];
        for (const t of targets) {
          const key = text(t.parentElement).slice(0, 60);
          if (usedBlockers.has(key)) continue;
          usedBlockers.add(key);
          candidates.push(t);
        }
        const blockers = (profile === 'defensive' || profile === 'explorer')
          ? candidates
          : (profile === 'random' ? candidates.filter(() => rnd() < 0.7) : [candidates[0]]);
        const picked = blockers.length > 0 ? blockers : [candidates[0]];
        for (const t of picked) { t.click(); await sleep(40); }
        logL(`  [combat wizard] blokuję ${picked.length} stworami: ${text(picked[0].parentElement).slice(0, 45)}`);
      }
      const confirm = $$('#choice-request .choice-request-option').find((b) => /Zatwierdź/.test(text(b)));
      if (confirm) {
        logL(`  [combat wizard] ${text(confirm)}`);
        // M112: wizard walki ma już `data-option-key` (klucz liczony z bieżącego
        // zaznaczenia), więc zatwierdzenie idzie przez sondę „oferta bez skutku"
        // — walka przestała być białą plamą osi noop.
        await clickProbed(confirm, `combat:${text(confirm)}`, 'modal', { settle: 80 });
        // M98: wizard potrafi ODMÓWIĆ zatwierdzenia i pokazać podpowiedź
        // (menace wymaga 2+ blokerów, „can't block alone"). Człowiek by ją
        // przeczytał i poprawił wybór — tester dotąd brnął dalej, generując
        // `illegal_blockers` i fałszywe zgłoszenia detektora reguł.
        const err = $('#choice-request .combat-wizard-error');
        if (err && visible($('#choice-request'))) {
          logL(`  [combat wizard] odmowa: ${text(err).slice(0, 70)} — poprawiam wybór`);
          // Najprostsza legalna korekta: „Bez bloków" / „Bez ataku".
          const clear = $$('#choice-request button').find((b) => /Bez blok|Bez ataku/.test(text(b)));
          if (clear) { clear.click(); await sleep(60); }
          // D3 (PR #135, audyt-f4-ubr vs kaladesh seed 9, profil explorer):
          // od M124 „Bez bloków”/„Bez ataku” to DEKLARACJA — sam wysyła komendę
          // i zamyka wizard. Dawne bezwarunkowe „Zatwierdź” po nim klikało
          // przycisk nieaktualnego kreatora i silnik odrzucał drugą deklarację
          // („Ruch odrzucony”), a detektor przypisywał odrzucenie ostatniej
          // akcji z panelu (fałszywy trop: „Zagraj: Irontread Crusher”).
          // Ponowne „Zatwierdź” tylko wtedy, gdy kreator został i znów pokazuje
          // podpowiedź (przymus ataku — „Bez ataku” odznacza wtedy opcjonalne
          // i przerysowuje wizard zamiast wysyłać).
          const stillOpen = visible($('#choice-request')) && $('#choice-request .combat-wizard-error');
          const again = stillOpen
            ? $$('#choice-request .choice-request-option').find((b) => /Zatwierdź/.test(text(b)))
            : null;
          if (again) { again.click(); await sleep(80); }
        }
        return true;
      }
    }
    if (opts.length > 0) {
      // Szukanie: nie bierz pierwszej oferty „nie znajduj karty", jeśli jest
      // realny kandydat (Caravan Vigil / Pilgrim's Eye).
      const found = opts.find((b) => {
        const s = text(b);
        return /Szukanie:/.test(s) && !/nie znajduj/.test(s);
      });
      // M97: dotąd tester ZAWSZE klikał pierwszą opcję, więc tryby modalne
      // (Choose one), alternatywne cele i warianty poświęcenia nigdy nie były
      // odwiedzane. Profil decyduje, którą opcję wybiera gracz.
      seenModals.add(normalize(intro));
      let chosen;
      if (found) chosen = found;
      else if (profile === 'random') chosen = pickRandom(opts);
      else if (profile === 'explorer') {
        const fresh = opts.filter((b) => !clickedActions.has(normalize(text(b))));
        chosen = fresh[0] ?? pickRandom(opts);
      } else if (profile === 'defensive' && opts.length > 1) {
        // Ostrożny gracz woli opcję „nie rób nic/pomiń", gdy istnieje.
        // M257r4/F4 (audyt Żywym Testerem g2004): STARE /pomij|nie |brak|zostaw/
        // miało fałszywe trafienia BEZ granic słów — „nie " łapało „zostaNIE 5"
        // w etykiecie mulligana („…dobierz 7 kart i odłóż 2 karty na spód
        // (zostanie 5)"), więc profil MULLIGANOwał w pętlę do 0 kart (legalne,
        // ale nieintendowane — defensive miał „trzymać" rękę). Granice słów:
        // „Brak ataku", „Pomiń/Pominięcie", „Nie używaj", „Zostaw w wygnaniu"
        // dalej się łapią; „zostanie" już nie.
        chosen = opts.find((b) => /\bpomij|\bpomiń|\bbrak\b|\bzostaw\b|\bnie\b/i.test(text(b))) ?? opts[0];
      } else chosen = opts[0];
      clickedActions.add(normalize(text(chosen)));
      // M88: lista opcji i wybrana oznaczona ▶ — bez obcinania kontekstu
      // (poprzednio intro.slice(0, 120) + text(chosen).slice(0, 80)).
      const optTexts = opts.map((b) => text(b));
      // M104: sondujemy WSZYSTKIE warianty modala, nie tylko wybrany —
      // to w modalu żyje większość ofert (cele, tryby, warianty kosztu).
      scanOffers(opts.map((b) => ({ b, t: text(b) })), 'modal');
      const chosenIndex = opts.indexOf(chosen);
      const lines = extractModalChoice({ intro, options: optTexts.map((t) => ({ text: t })), chosenIndex });
      for (const line of lines) logL(`  [modal choice] ${line}`);
      // M104: opcje modala też są sondowane (do M103 sonda widziała wyłącznie
      // przycisk panelu, czyli PIERWSZY wariant grupy).
      await clickProbed(chosen, text(chosen), 'modal', { settle: 80 });
      return true;
    }
    const confirm = $$('#choice-request button').find((b) => /Zatwierdź|Dalej|OK|Domyślnie/.test(text(b)));
    if (confirm) { logL(`  [modal wizard] ${intro.slice(0, 100)} -> ${text(confirm).slice(0, 60)}`); confirm.click(); await sleep(80); return true; }
    return false;
  };

  const closeBotMove = async () => {
    const bm = $('#bot-move');
    if (bm && visible(bm)) {
      // M88: zamiast text() całego body + slice(0, 400) (zlepia wpisy i
      // ucina kontekst), czytamy poszczególne <div.bot-move-line> z modala
      // i logujemy każdy jako osobną linię. W realnej przeglądarce
      // użytkownik widzi układ CSS, ale w transkrypcie pojawiały się zlepki
      // typu „Faza: Główna 1G Garruk's Companion wchodzi na pole bitwy".
      const head = $('#bot-move .modal-head h3');
      const title = head ? (head.textContent ?? '').trim() : '';
      const entryEls = $$('#bot-move-body .bot-move-line');
      const entries = entryEls.map((el) => ({
        text: (el.textContent ?? '').replace(/^\s+|\s+$/g, '').replace(/\s+/g, ' '),
      })).filter((e) => e.text);
      const lines = extractBotMoves({ title: title || '(bez tytułu)', entries });
      // M203/#3 (właściciel potwierdził w realnym UI: dubli NIE ma — to
      // artefakt testera): modal pauzy bota bywa renderowany wielokrotnie
      // z TĄ SAMĄ, rosnącą listą wpisów, a tester logował całą listę za
      // każdym razem. W transkrypcie jedna aktywacja wyglądała więc na
      // powtórzoną 4× i detektor osi 1 alarmował (Unstable Frontier, seed 61).
      // Logujemy wyłącznie wpisy NOWE względem poprzedniego renderu — po
      // INDEKSIE, nie po treści: prawdziwe powtórzenie (station, mill) to
      // kolejny wpis o tym samym tekście i musi zostać policzony.
      //
      // M252 (audyt Żywym Testerem, innistrad-brg/wiedzmin s=127): czyste
      // „po długości" myliło ŚWIEŻE pokaz (bufor wypompowany i napełniony
      // od nowa) z tą samą rosnącą listą. Przykład: pokaz A miał 1 wpis
      // („…zostaje rozstrzygnięty"), następny pokaz to NOWA lista „[Tura 9
      // — Ty, Faza: Dobieranie, Dobierasz: Swamp]" (3 wpisy) — slice(1)
      // uciął NAGŁÓWEK TURY (świadkowie: trace bufora pokazywał jego
      // rysunek). Reset myślimy prefiksem: gdy bieżąca lista NIE zaczyna
      // się od zarejestrowanych poprzednio wpisów, to jest nowe napełnienie
      // i logujemy całość; gdy się zaczyna — to ten sam rosnący ciąg (M203).
      const loggedPrefix = loggedBotMoveLines;
      const samePrefix = loggedPrefix.length > 0
        && lines.length >= loggedPrefix.length
        && loggedPrefix.every((line, i) => lines[i] === line);
      if (!samePrefix) {
        loggedBotMoveEntries = 0; // nowe napełnienie po drenażu (albo pierwsze)
      }
      const fresh = lines.slice(loggedBotMoveEntries);
      loggedBotMoveEntries = lines.length;
      loggedBotMoveLines = lines;
      for (const line of fresh) logL(`  [ROZGRYWKA] ${line}`);
      const ok = $('#bot-move-ok');
      if (ok) { ok.click(); await sleep(120); return true; }
    }
    return false;
  };

  /**
   * E3 (pętla jakości 2026-09-17, znalezisko audytu Żywym Testerem):
   * WARSTWA WYSOKO-GRAFICZNA (`#art-showcase.art-showcase active`, hi-gfx
   * domyślnie ON — topbar-toggles) WSTRZYMUJE grę: sesja ustawia
   * `awaitingArtAck`, `advance()` wraca (`return:artAck`), a wznowienie idzie
   * wyłącznie przez gest gracza (main.js: installTapGesture → closeArtShowcase
   * → session.continueArtPlay; Escape to droga alternatywna).
   *
   * Tester tej warstwy nie znał — po pierwszym rzucie z ilustracją partia
   * wyglądała na zawieszoną, a transkrypt niósł `[STOP] brak akcji` i
   * fałszywy detektor „Jedyna opcja to «Poddaj partię»". Zmierzone na #123 i
   * #124, na kilku parach talii i seedach — to luka NARZĘDZIA, nie stołu
   * (stan sesji: `prio=p2`, `botPausePending=false`, `#art-showcase` active).
   * Po domknięciu: 3 partie 400 kroków kończą się naturalnie, 0 zgłoszeń
   * detektorów (raport E3 w docs/audits/AUDYT_PR124_2026-09-17.md).
   *
   * Gest tuż po otwarciu bywa zignorowany (bramka 350 ms „odprysku" w
   * main.js), dlatego po kliknięciu jest fallback na Escape — tą samą ścieżką,
   * którą zamyka warstwę klawiatura.
   */
  const closeArtShowcase = async () => {
    const layer = $('#art-showcase');
    if (!visible(layer)) return false;
    const caster = text($('#art-showcase .showcase-caster'));
    logL(`  [warstwa grafik] zamykam planszę ilustracji${caster ? `: ${caster}` : ''}`);
    layer.click?.();
    await sleep(60);
    if (visible($('#art-showcase'))) {
      domWindow.document.dispatchEvent(new domWindow.KeyboardEvent('keydown', { key: 'Escape' }));
      await sleep(60);
    }
    return true;
  };

  // Jedno źródło ogona dla snapshotu i pomiaru w KAŻDYM oknie, także --quiet.
  const captureLogWindow = () => {
    const entries = $$('#log .log-event, #log .log-rejection, #log .log-system')
      .map((e) => text(e).trim()).filter(Boolean);
    // Niezależny punkt odniesienia dla detektora: najnowszy wpis wprost z DOM,
    // nie z ekstraktora, którego kolejność właśnie sprawdzamy. C3: log jest
    // chronologiczny, więc najnowszy wpis to OSTATNI wiersz listy.
    const newestLogEntry = entries.at(-1) ?? null;
    return { logTail: chronologicalLogEntries(entries, 6), newestLogEntry };
  };

  const snapshot = (stepNo) => {
    const ti = text($('#turn-indicator'));
    const stack = $$('#stack-zone *').map((e) => text(e)).filter((t) => t && t.length > 2).slice(0, 6).join(' | ') || '(pusty)';
    const actions = $$('#actions button.action').map((b) => text(b)).slice(0, 14);
    const hand = tiles('#hand');
    const bfOwn = tiles('#bf-own');
    const bfEnemy = tiles('#bf-enemy');
    const { logTail } = captureLogWindow();
    logL(`\n--- krok ${stepNo} | ${ti} ---`);
    logL(`  STOS: ${stack}`);
    logL(`  AKCJE: ${actions.length ? actions.join('  ||  ') : '(brak)'}`);
    logL(`  RĘKA: ${hand.join(' | ') || '(pusta)'}`);
    logL(`  MOJE POLA: ${bfOwn.join(' | ') || '(puste)'}`);
    logL(`  POLA WROGA: ${bfEnemy.join(' | ') || '(puste)'}`);
    logL(`  LOG: ${logTail.join(' ⏎ ')}`);
    // PR #129 (pętla jakości): liczniki specjalne (trucizna/prędkość/energia)
    // były dotąd NIEWIDOCZNE dla testera — a to dokładnie warstwa, którą
    // naprawiał PR #128 (panel energii). Raportujemy każdy WIDOCZNY panel;
    // „widoczny, ale PUSTY" to ślad klasy błędu A1 (render rzuca wyjątek po
    // postawieniu kontenera, treść nie dochodzi — L27: klasa → detektor).
    const panelLine = (id) => {
      const e = $('#' + id);
      if (!e || e.hidden) return null;
      const t = text(e).replace(/\s+/g, ' ').trim();
      return `${id}: ${t || '(widoczny, ale PUSTY)'}`;
    };
    const panels = ['poison', 'speed', 'energy'].map(panelLine).filter(Boolean);
    if (panels.length) logL(`  LICZNIKI: ${panels.join(' | ')}`);
  };

  // Czy partia już się skończyła (panel akcji jest wtedy pusty prawidłowo).
  // AUDYT PR #100 (HANDOFF 2026-09-05e): koniec partii czytamy ze STRUKTURY
  // (mostek `__mtgDebug.gameOver()` → `state.status !== 'active'`), a tekst
  // wskaźnika tury zostaje wyłącznie jako fallback dla transkryptów bez
  // mostka (?tester=1) i dla stanów sprzed pierwszej partii. Wcześniejszy
  // scraping słów „wygrywa|wygrał|przegrał" dawał POZORNE timeouty: partia
  // była już skończona, ale wskaźnik nie zawierał żadnego z tych napisów,
  // więc pętla deptała do limitu kroków i raportowała zacięcie tam, gdzie
  // go nie było (klasa L1: narzędzie mierzy własną ślepotę).
  const isGameOverByText = () => /Koniec partii|wygrywa|wygrał|przegrał/.test(text($('#turn-indicator')));
  const isGameOver = () => {
    const sygnał = domWindow.__mtgDebug?.gameOver?.() ?? null;
    return sygnał === null ? isGameOverByText() : sygnał === true;
  };

  const step = async () => {
    // E3: warstwa grafik pauzuje grę tak samo jak pauza bota — gracz zamyka
    // ją gestem (patrz closeArtShowcase). Bez tego kroku panel akcji jest
    // pusty (tylko „Poddaj partię"), a detektor zgłasza fałszywe zacięcie.
    if (await closeArtShowcase()) return 'art';
    // M205: dowody z głównego logu (auto-pass) zbieramy na POCZĄTKU kroku —
    // czyli po tym, jak sesja przewinęła grę w wyniku poprzedniego kliknięcia,
    // a przed zamknięciem modala. Kolejność w transkrypcie jest wtedy zgodna
    // z przebiegiem: „bot rzuca" → „Auto-pass" → „zostaje rozstrzygnięty".
    collectMainLog();
    // M99: `impatient` z rozmysłem NIE zamyka modala ruchu bota od razu —
    // klika w panel akcji „przez" otwartą pauzę, tak jak gracz na telefonie.
    if (profile !== 'impatient' && await closeBotMove()) return 'botmove';
    for (let i = 0; i < 5; i += 1) {
      if (await resolveModal()) { await sleep(80); continue; }
      break;
    }
    // M97: zanim klikniemy — zarejestruj widoczne akcje (detektor osi 3:
    // czy każda wyciszalna akcja ma ptaszek) i ewentualnie zaptaszkuj.
    // M99: zapis okna decyzyjnego ZANIM klikniemy — to jedyny moment, w którym
    // widać dokładnie to, co widzi gracz (łącznie z „samym Poddaj partię").
    windowRecords.push({
      ...captureLogWindow(),
      actions: $$('#actions button.action').map((b) => text(b).trim()).filter(Boolean),
      gameOver: isGameOver(),
    });
    // M138/Z1: NAZWY permanentów z mojego pola bitwy (pierwszy człon kafla przed
    // „ · "). Kumulujemy, bo cel buffa mógł zejść ze stołu przed snapshotem.
    //
    // ALE: ta sama nazwa może pojawić się po OBU stronach (egzemplarze z dwóch
    // talii, zmiana kontrolera) — wtedy obecność w historii nie dowodzi, że
    // permanent jest MÓJ. Zbieramy więc też stronę wroga, a detektor pomija
    // nazwy niejednoznaczne. Bez tego audyt kontrolny zgłosił Silvanus's
    // Invoker, którego bot załogował WŁASNYM pojazdem — czyli oczywiście
    // swojego (L33: najpierw podejrzewaj narzędzie).
    for (const tileText of tiles('#bf-own', 40)) {
      const name = String(tileText).split(' · ')[0].replace(/\s*×\d+$/, '').trim();
      if (name && name.length > 2) myPermanentNames.add(name);
    }
    for (const tileText of tiles('#bf-enemy', 40)) {
      const name = String(tileText).split(' · ')[0].replace(/\s*×\d+$/, '').trim();
      if (name && name.length > 2) enemyPermanentNames.add(name);
    }
    const visibleActions = $$('#actions button.action')
      .map((b) => ({ b, t: text(b) }))
      .filter(({ t }) => !t.includes('Poddaj'));
    tickedThisWindow = false;
    await recordAndMaybeTick(visibleActions);
    // M104: zmierz KAŻDĄ ofertę w oknie (nie tylko tę, którą gracz kliknie).
    scanOffers(visibleActions, 'panel');
    const pick = pickAction();
    if (!pick) return 'none';
    clickedActions.add(normalize(pick.t));
    // O-5: etykieta w CAŁOŚCI do jawnego limitu (wcześniej ciche `slice(0, 110)`
    // ucinało doklejone ostrzeżenia o powtórnej aktywacji — transkrypt kłamał).
    logL(`  >> ${actionLabelForLog(pick.t)}`);
    // M103 (L15): sonda „oferta bez skutku" — PRZED kliknięciem mierzymy
    // skutek komendy na KLONIE stanu z pasywnym przeciwnikiem (nie dotyka
    // prawdziwej partii), a PO kliknięciu sprawdzamy, czy partia w ogóle
    // przyjęła klik (applied) — odrzucone kliki nie są dowodem na nic.
    // M99: DOUBLE-TAP. Panel akcji renderuje przyciski legalne w chwili
    // rysowania; gracz na telefonie potrafi stuknąć dwa razy, zanim UI się
    // przerysuje — druga komenda trafia do sesji już PO zmianie stanu (często
    // w trakcie pauzy bota) i zostaje odrzucona przez engine. Właśnie tak
    // powstał ekran „tylko Poddaj partię" (M90/B, Forever Young). Żaden
    // profil klikający „raz i czekam" tej ścieżki nie odwiedza.
    await clickProbed(pick.b, pick.t, 'panel', {
      doubleTap: profile === 'impatient' && rnd() < 0.5,
    });
    // Stan PO (ewentualnym) odrzuceniu — to jest okno, które zobaczył gracz.
    if (profile === 'impatient') {
      windowRecords.push({
        ...captureLogWindow(),
        actions: $$('#actions button.action').map((b) => text(b).trim()).filter(Boolean),
        gameOver: isGameOver(),
      });
    }
    if (await closeBotMove()) return 'botmove';
    for (let i = 0; i < 5; i += 1) {
      if (await resolveModal()) { await sleep(80); continue; }
      break;
    }
    return 'action';
  };

  // --- Start partii ---
  for (let i = 0; i < 100 && !($('#new-game') && $('#deck-human')?.options?.length); i += 1) await sleep(50);
  $('#seed').value = String(seed);
  // M203: brak talii na liście artefaktu = jawny błąd. Wcześniej pętla bez
  // `else` zostawiała wybór domyślny, a transkrypt i tak głosił `human`.
  const selectDeck = (selector, deck) => {
    const select = $(selector);
    const option = [...(select?.options ?? [])].find((opt) => opt.value === deck);
    if (!option) {
      throw new Error(`Talia „${deck}" nie jest dostępna w artefakcie (${selector}). `
        + `Dostępne: ${[...(select?.options ?? [])].map((opt) => opt.value).join(', ') || '(brak)'} `
        + '— uruchom npm run build, jeśli decks/ jest nowszy niż dist/.');
    }
    select.value = deck;
  };
  selectDeck('#deck-human', human);
  selectDeck('#deck-bot', bot);
  logL(`== NOWA PARTIA: gracz=${human} vs bot=${bot}, seed=${seed}, profil=${profile}, policy-seed=${policySeed}, tick-rate=${tickRate} ==`);
  $('#new-game').click();
  // Nieudany start (np. zepsuty plik talii) zostawia na stole partię domyślną:
  // tester rozgrywał ją do końca i podpisywał nazwami żądanych talii.
  const startFailure = text($('#notice-body')).trim();
  if (startFailure.startsWith('Nie udało się rozpocząć partii')) throw new Error(startFailure);
  await sleep(300);

  for (let i = 0; i < steps; i += 1) {
    const res = await step();
    if (!quiet && (i % snapshotEvery === 0 || res === 'none')) snapshot(i);
    if (res === 'none') {
      const ti = text($('#turn-indicator'));
      // M209: pusty panel akcji po ostatnim kliknieciu, ktore rozstrzygnelo
      // partie, to koniec gry, a nie zaciecie testera. Bez tego sprawdzenia
      // wygrana w ostatnim kroku raportowala sie jako [STOP] brak akcji.
      if (isGameOver()) {
        logL(`== KONIEC PARTII == ${ti}`);
        snapshot(i + 1);
        break;
      }
      const actions = $$('#actions button.action').map((b) => text(b));
      logL(`  [STOP] brak akcji w kroku ${i} | ${ti} | akcje: ${actions.join(',') || '(puste)'}`);
      break;
    }
    const ti = text($('#turn-indicator'));
    // AUDYT PR #100 (HANDOFF 2026-09-05e): tu siedział fałszywy detektor —
    // DRUGA, niezależna kopia tego samego scrapingu tekstu (L41: jedno
    // źródło). Skoro test był już w `isGameOver()`, oba musiały się zgodzić,
    // a nie zgadzały się zawsze tam, gdzie wskaźnik tury nie nosi żadnego z
    // wyrazów (remis, poddanie w turze bota, odświeżenie renderu poza
    // gałęzią banera) — partia kończyła się w ciszy, a pętla deptała do
    // LIMITU KROKÓW i raportowała zacięcie.
    if (isGameOver()) {
      logL(`== KONIEC PARTII == ${ti}`);
      snapshot(i + 1);
      break;
    }
    if (i === steps - 1) logL(`== LIMIT KROKÓW (${steps}) ==`);
  }
  // --- M97: raport pokrycia UI + automatyczne detektory ---------------------
  logL('');
  const panelProbes = probeRecords.filter((r) => r.source !== 'modal').length;
  const modalProbes = probeRecords.length - panelProbes;
  logL(`== POKRYCIE UI == akcje widziane: ${seenActions.size}, kliknięte: ${clickedActions.size}, modale: ${seenModals.size}, sondy noop: ${probeRecords.length} (panel ${panelProbes}, modal ${modalProbes})${debugApi ? '' : ' (mostek ?tester=1 niedostępny)'}`);
  // E1 planu 2026-09-07: telemetria „akcja bez wyceny” bota — licznik
  // wybranych komend policzonych gałęzią default scoreCommand (wynik
  // z kolejności ofert). Trafienia idą też do detektora poniżej.
  const botUnvalued = typeof debugApi?.botUnvalued === 'function' ? (debugApi.botUnvalued() ?? null) : null;
  if (botUnvalued == null) {
    logL('== NIEWYCENIONE == n/d (brak mostka ?tester=1)');
  } else {
    const entries = Object.entries(botUnvalued);
    logL(entries.length === 0
      ? '== NIEWYCENIONE == brak (każdy wybrany ruch bota miał dedykowaną wycenę)'
      : `== NIEWYCENIONE == ${entries.map(([type, count]) => `${type}×${count}`).join(', ')}`);
  }
  collectRejections('(koniec partii)');
  // M121: detektor „bot bije we własny permanent" klasyfikuje karty po
  // deskryptorach z rejestru (nazwa karty w logu nie zdradza, co robi czar).
  let harmfulNames = new Set();
  let allCardNames = new Set();
  try {
    const { createCardRegistry } = await import('../../src/cards/card-data.js');
    const registry = createCardRegistry();
    harmfulNames = harmfulCardNames(registry);
    // M123: detektor przecieku porównuje wpisy modala z nazwami WSZYSTKICH
    // kart (miniaturka dokleja nazwę do wpisu w transkrypcie).
    allCardNames = new Set([...registry.all()].map((c) => c.name).filter(Boolean));
  } catch { /* rejestr niedostępny — detektor po prostu nic nie zgłosi */ }
  collectMainLog(); // ostatnie zdarzenia po końcowym kliknięciu / limicie
  const findings = runDetectors(lines, { actionRecords, windowRecords, runtimeErrors, profile, probeRecords, rejectionRecords, harmfulNames, allCardNames, myPermanentNames, enemyPermanentNames, botUnvalued, responseLines: responseLines.length ? responseLines : null });
  for (const line of formatFindings(findings)) logL(line);

  flush();
  // M197: zrzut UKŁADU STOŁU na żywym artefakcie — boksy liczników stref,
  // pula many i etykiety grup permanentów. Pozwala sprawdzić w prawdziwym
  // DOM (nie w mini-DOM testów), że sekcje naprawdę się renderują.
  const layout = {
    metaFoe: text($('#meta-foe')),
    metaOwn: text($('#meta-own')),
    manaSymbols: $$('.mana-pool-chip .ms').length,
    groupLabels: $$('.sub-label').map((e) => text(e)),
    // M198/A+B: pusty pasek statusu i pas komunikatow zniknely z ukladu.
    hasStatusBar: Boolean($('#status')),
    hasTableNote: Boolean($('#table-note')),
    hasNoticeModal: Boolean($('#notice-ok')),
    // M198/D+G: osobny przycisk inspektora, brak panelu rozumowania bota.
    inspectorButton: text($('#zone-inspector-open')),
    hasBotReasoning: Boolean($('#bot-reasoning')),
    buildStampAlign: ($('.build-stamp') && domWindow.getComputedStyle)
      ? domWindow.getComputedStyle($('.build-stamp')).textAlign : null,
    hasBrand: Boolean($('.brand')),
    hasFoot: Boolean($('.foot')),
    hasLibraryPreview: Boolean($('#library-preview')),
    copyAllLabel: text($('#turn-history-copy-all')),
    // M199: zapis „Przebieg tur (dla AI)" ma być w pełnym FoW — sprawdzalne
    // na ŻYWYM artefakcie (panel + główny log obok siebie).
    turnHistoryTurns: $('#turn-history-select')?.options?.length ?? 0,
    turnHistoryText: text($('#turn-history')),
    mainLogShowsOwnDraw: /Dobierasz:/.test(text($('#log'))),
    ownPlayerLabel: text($('.player.own .pname')),
  };
  return { lines, findings, windowRecords, runtimeErrors, probeRecords, rejectionRecords, layout, outPath, coverage: { seenActions: [...seenActions], clickedActions: [...clickedActions], modals: [...seenModals] } };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) { console.log(HELP); process.exit(0); }
    if (opts.listDecks) { console.log(deckNames().join('\n')); process.exit(0); }
    runTableGame({ ...opts, log: (s) => console.log(s) })
      .then((r) => console.log(`Transkrypt zapisany: ${r?.outPath ?? opts.out} | zgłoszeń detektorów: ${r?.findings?.length ?? 0}`))
      .catch((e) => { console.error('BŁĄD:', e.message); process.exit(1); });
  } catch (e) {
    console.error('BŁĄD:', e.message);
    console.log(HELP);
    process.exit(1);
  }
}

