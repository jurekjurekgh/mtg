import { execute, playerView } from '../engine/game-state.js';
import { tokenNameFromCardId } from '../engine/tokens.js';
import { makeSimulate } from '../engine/lookahead.js';
import { setupCardMatch } from '../cards/materialize.js';
import { TOKEN_IMAGES, UNDERCITY_DUNGEON, DAY_NIGHT_TOKEN } from '../cards/card-data.js';
import { createReplay, parseReplay, playReplay, replayFromState, serializeReplay } from '../engine/replay.js';
import { stateFingerprint } from '../engine/fingerprint.js';
import { createHeuristicBot } from '../controllers/heuristic-bot.js';
import { effectiveKeywords } from '../engine/permanents.js';
import { costSymbols } from './mana-icons.js';
import { counterLabelGen } from './counter-labels.js';
import { probeCommandEffect } from './noop-probe.js';
import { isPureManaAbilityCommand } from '../engine/mana-sources.js';
import { polishPluralCount } from './polish-plural.js';

/**
 * Sesja stołu: łączy UI z protokołem engine, zgodnie z granicą
 * „kontroler → intencja → engine → zdarzenia i nowy widok → UI".
 *
 * Sesja prowadzi partię człowiek–bot: ruchy bota rozgrywa od razu, a okna,
 * w których człowiek ma do wyboru wyłącznie pass/concede, przewija
 * automatycznie — do człowieka docierają tylko prawdziwe decyzje.
 * Opcja `pauseOnBotMoves` (UI stołu) zatrzymuje przebieg po KAŻDYM istotnym
 * zagraniu bota (rzut, ląd, zdolność, zmiana strefy karty) — gracz klika
 * „Rozumiem" w modalu „Ruch bota", a sesja wznawia przez continueBotPlay.
 *
 * Moduł nie dotyka DOM-u (testowalny headless); renderowanie i zdarzenia
 * myszy są w render.js/main.js.
 */

export const HUMAN_ID = 'p1';
export const BOT_ID = 'p2';
export const PLAYER_NAMES = { [HUMAN_ID]: 'Ty', [BOT_ID]: 'Nieprzyjaciel' };

/**
 * M127 (uwaga A właściciela, 2026-08-17): „Jeśli w Rozgrywce podawane są
 * informacje o kreaturze zagranej jako morph to zręczniej byłoby pisać go
 * z wielkiej litery: Morph.\"
 *
 * `Morph` jest NAZWĄ MECHANIKI (CR 702.37), tak jak Flash czy Persist w mapie
 * KEYWORD_LABELS — a nie rzeczownikiem pospolitym. W UI pełni dodatkowo rolę
 * ZASTĘPCZEJ NAZWY zakrytej karty (CR 708.2: permanent twarzą w dół nie ma
 * nazwy), więc stoi dokładnie tam, gdzie normalnie stoi nazwa karty pisana
 * wielką literą — „Nieprzyjaciel zagrywa morph twarzą w dół\" czytało się
 * jak literówka.
 *
 * Etykieta była dotąd SUROWYM LITERAŁEM w ośmiu miejscach czterech modułów
 * stołu (log, kafle, wizardy walki i obrażeń, etykiety celów, stos). To
 * wzorzec z lekcji L28/L30: punktowa zmiana brzmienia w miejscu zgłoszenia
 * zostawiłaby siedem pozostałych ścieżek starą pisownią. Dlatego jedna stała
 * + dwa helpery, a test-niezmiennik (L31) czyta ŹRÓDŁO i pilnuje, że żaden
 * moduł stołu nie wpisuje tej etykiety z palca.
 */
export const FACE_DOWN_LABEL = 'Morph';

/** Znacznik przy nazwie WŁASNEJ zakrytej karty: „Segmented Krotiq (Morph)".
 * M333: etykieta mechaniki jest parametrem (domyślnie „Morph"), żeby rodzina
 * przyczyn zakrycia miała JEDNO źródło brzmienia (L137). */
export function faceDownSuffix(label = FACE_DOWN_LABEL) {
  return ` (${label})`;
}

/**
 * Nazwa zakrytego permanentu/czaru wg CR 708.2 i 708.5.
 *
 * - cudzy face-down: bezimienny (Fog of War) — sama etykieta mechaniki;
 * - własny face-down: kontroler zna swoją kartę, więc nazwa + znacznik, żeby
 *   gracz nie wziął zakrytego 2/2 za pełnego stwora (decyzja z M100/E12).
 */
export function faceDownName(cardName, label = FACE_DOWN_LABEL) {
  return cardName == null ? label : `${cardName}${faceDownSuffix(label)}`;
}

/**
 * M319/NA1 (zgłoszenie właściciela 2026-09-06, cz. 5): zakryty CLOAK
 * (CR 701.58) ma własny znacznik — „Morph" kłamał o mechanice (cloak to
 * 2/2 z ward {2}; morph to 2/2 bez ward). Nazwa WŁASNEGO cloak-a dostaje
 * STAŁY numer kopii („Nazwa (Cloak 1)", „Nazwa (Cloak 2)") — kilka jednakowych
 * zakrytych kart musi dać się rozpoznać przy wyborze celów, tak jak tokeny-kopie
 * „Nazwa (kopia N)" (M172/D). Numer nadaje silnik przy tworzeniu zakrycia
 * (nextFaceDownCopyNumber) i znika przy obrocie twarzą do góry.
 */
export const CLOAK_LABEL = 'Cloak';

export function cloakFaceDownName(cardName, copyNumber = null) {
  const tail = copyNumber ? ` ${copyNumber}` : '';
  return cardName == null ? `${CLOAK_LABEL}${tail}` : `${cardName} (Cloak${tail})`;
}

/**
 * M326 (audyt PR #102, F6) + M333 (F6c): JEDNA tabela znaczników przyczyny
 * zakrycia. Wcześniejszy kształt „cloak ? Cloak : Morph" naprawił kłamstwo o
 * cloaku, ale zostawił to samo kłamstwo po drugiej stronie: zmanifestowany
 * 2/2 (CR 701.40a) i megamorph też czytały „Morph", a ruling WotC
 * 2024-02-02 wymaga, żeby PRZYCZYNA zakrycia (disguise / cloak / manifest /
 * morph) była rozpoznawalna dla wszystkich graczy. Megamorph nie ma własnego
 * wiersza, bo to wariant morpha (CR 702.37b — ten sam kształt 2/2, inny obrót),
 * więc gra się tą samą nazwą mechaniki.
 *
 * Brak przyczyny (obiekt spoza silnika: rewers ręki przeciwnika, zakryte
 * wygnanie) NIE wolno tłumaczyć jako „Morph" — stąd osobny wyjątek poniżej.
 * Nazwy to nazwy mechanik (jak „Morph" od M127), nie tłumaczone: tak samo
 * brzmią w tekście Oracle i na kartach.
 */
export const FACE_DOWN_CAUSE_LABELS = Object.freeze({
  cloak: CLOAK_LABEL,
  manifest: 'Manifest',
  morph: FACE_DOWN_LABEL,
  disguise: 'Disguise',
});

/** Znacznik przyczyny zakrycia (bez nazwy karty); cloak dokleja numer kopii. */
export function faceDownCauseTag(object) {
  if (object?.faceDownCause === 'cloak') return cloakFaceDownName(null, object?.copyNumber ?? null);
  return FACE_DOWN_CAUSE_LABELS[object?.faceDownCause] ?? FACE_DOWN_LABEL;
}

/**
 * Pełna etykieta zakrytego permanentu dla WIDZA: kontroler zna swoją kartę
 * (CR 708.6) więc „Nazwa (Cloak 1)", przeciwnik tylko przyczynę „Cloak 1"
 * (bez cardId w widoku — FoW, CR 708.2a). Przed M326 pięć miejsc stołu
 * sklejało to osobno i wszystkie cztery „dla wroga" mówiły „Morph" o cloaku.
 */
export function faceDownLabel(object, nameOf) {
  const name = object?.cardId != null ? nameOf(object.cardId) : null;
  if (object?.faceDownCause === 'cloak') return cloakFaceDownName(name, object?.copyNumber ?? null);
  return faceDownName(name, FACE_DOWN_CAUSE_LABELS[object?.faceDownCause] ?? FACE_DOWN_LABEL);
}

/**
 * Feature 2026-08-11: stabilny klucz POJEDYNCZEJ opcji akcji (rzut czaru /
 * aktywacja zdolności) — do „ptaszka wyciszenia" w panelu „Twoje działania".
 * Zaznaczona opcja nie przerywa auto-passu (hasMeaningfulDecision ją pomija).
 * Klucz obejmuje wszystkie pola rozróżniające warianty: cel(e), X, tryb,
 * buyback/escape/adventure/bestow/morph, koszt alternatywny, crew/tap.
 */
export function commandOptionKey(cmd) {
  const fields = [
    'type', 'objectId', 'stackEntryId', 'abilityIndex', 'targets', 'xValue', 'modeIndex',
    // Batch 62: wariant kicked i ląd zwracany jako koszt kickera (Chocobo Kick).
    'kicked', 'kickerLandId',
    // Batch 62: podział obrażeń wybrany przy rzucie (Fiery Justice) różnicuje warianty.
    'damageDivision',
    'buyback', 'payAltCost', 'bestow', 'surgeCast', 'faceDown', 'sacrificeTargetId',
    'stunTargetId', 'attackerId', 'crewCreatureIds', 'tapCreatureId',
    'tapOtherCreatureId', 'escapeExileIds',
    // Batch 57/B4: koszt Delve (resolve_delve_exile.exileIds) musi różnicować
    // klucze wariantów — bez tego każde wygnanie miało ten sam klucz
    // (ptaszek wyciszenia obejmował całą decyzję, sonda „oferta bez skutku"
    // mierzyła nie ten wariant; L32: dedup po pełnej tożsamości komendy).
    'exileIds',
    // Batch 57/B4: ptaszek/klucz sondy dla wyboru kart wygnania w Delve.
    'delveExileIds',
    'convokePayments',
    // Batch 70 (Improvise): warianty tapnięcia artefaktów różnią się wyborem.
    'improvisePayments',
    // M112: komendy WALKI budowane przez wizard (declare_attackers /
    // declare_blockers) — bez tych pól wszystkie warianty ataku miały ten sam
    // klucz, więc sonda „oferta bez skutku" mierzyłaby nie tę komendę,
    // a ptaszek wyciszenia obejmowałby przypadkiem cały wizard.
    'attackerIds', 'assignments',
    // M112: decyzje wizarda scry/surveil (klucz sondy musi rozróżniać warianty).
    'bottomIds', 'millIds', 'topOrder', 'order',
    // M157/F4(a): warianty wielocelowego celu triggera muszą mieć różne
    // klucze (L32 — dedup po pełnej tożsamości komendy).
    'targetId', 'targetIds',
  ];
  const out = {};
  for (const k of fields) if (cmd[k] !== undefined) out[k] = cmd[k];
  return JSON.stringify(out);
}

/**
 * M2 (zgłoszenie właściciela 2026-10-25, Revealing Wind): klucze wyciszenia
 * zawierają PEŁNY zestaw celów, więc stara, wyciszona kombinacja „wracała”,
 * gdy plansza wróciła do dawnego układu (wyciszone X/Y → nowe stworzenie Z
 * czasowo odznaczające grupę → Z ginie → klucze X/Y znów pasują i auto-pass
 * bez decyzji gracza znów omija czar). Decyzja właściciela: każda NOWA
 * kombinacja celów TRWALE przerywa wyciszenie danej akcji — dokładnie jak
 * wejście nowego stworzenia, a nie tylko „przestaje pasować chwilowo”.
 *
 * Grupa wyciszenia = jedna akcja gracza (typ + obiekt źródła + zdolność);
 * warianty w grupie różnią się kombinacją celów. Bez `objectId` nie ma
 * stabilnej grupy — takich ofert reguła nie rusza (izolowane klucze
 * przełącza wyłącznie gracz).
 */
export function muteGroupKeyOf(cmd) {
  if (cmd?.objectId == null || typeof cmd?.type !== 'string') return null;
  return `${cmd.type}:${cmd.objectId}:${cmd.abilityIndex ?? ''}`;
}

/**
 * M2: kombinacja CELÓW wariantu — pola celujące z `commandOptionKey`
 * (jednostka „nowych celów na stole” z decyzji właściciela). X/tap/mode i
 * inne wymiarowości wariantu NIE przerywają wyciszenia.
 */
export function muteTargetCombinationOf(cmd) {
  return JSON.stringify({
    targets: cmd?.targets ?? null,
    targetId: cmd?.targetId ?? null,
    targetIds: cmd?.targetIds ?? null,
    sacrificeTargetId: cmd?.sacrificeTargetId ?? null,
    stunTargetId: cmd?.stunTargetId ?? null,
  });
}

/**
 * M2: skanuje bieżące oferty człowieka i kasuje klucze wyciszenia grup, w
 * których pojawiła się kombinacja celów niewidziana od poprzedniego skanu
 * (`combinationsSeen`: Map klucza grupy → Set kombinacji). Pierwsze
 * ujrzenie grupy wyłącznie zapamiętuje migawkę (chwila wyciszenia w UI
 * nigdy nie kasuje samej siebie). Czysta funkcja nad (widok, zbiór, mapa) —
 * testowana bez budowania sesji (ADR 0011, jak `hasMeaningfulDecisionOf`).
 */
export function interruptMutesOnNewTargetCombination(view, ignoredOptionKeys, combinationsSeen) {
  if (!view || !(ignoredOptionKeys instanceof Set) || !(combinationsSeen instanceof Map)) return;
  const groups = new Map();
  for (const cmd of view.legalCommands ?? []) {
    const groupKey = muteGroupKeyOf(cmd);
    if (!groupKey) continue;
    if (!groups.has(groupKey)) groups.set(groupKey, new Set());
    // Ziarno z deskryptorem celów (decyzja właściciela 2026-12-04): nowa
    // kombinacja = nowy kandydat którejkolwiek pozycji — porównujemy
    // elementy pul per pozycja, nie krotki.
    const d = cmd.targetChoice;
    if (d && Array.isArray(d.slots)) {
      d.slots.forEach((pool, j) => {
        const dep = d.dependent?.[j];
        const ids = dep ? Object.entries(dep.byPlayer ?? {}).flatMap(([p, xs]) => xs.map((x) => `${p}>${x}`)) : pool;
        for (const id of ids) groups.get(groupKey).add(JSON.stringify({ slot: j, id, rest: muteTargetCombinationOf({ ...cmd, targets: null }) }));
      });
      continue;
    }
    groups.get(groupKey).add(muteTargetCombinationOf(cmd));
  }
  for (const [groupKey, combinations] of groups) {
    const previous = combinationsSeen.get(groupKey);
    combinationsSeen.set(groupKey, combinations);
    if (!previous) continue;
    const sawNewCombination = [...combinations].some((combination) => !previous.has(combination));
    if (!sawNewCombination) continue;
    for (const key of [...ignoredOptionKeys]) {
      if (typeof key !== 'string' || !key.startsWith('{')) continue;
      let parsed = null;
      try { parsed = JSON.parse(key); } catch { continue; }
      if (muteGroupKeyOf(parsed) === groupKey) ignoredOptionKeys.delete(key);
    }
  }
}
/**
 * J (zgłoszenie właściciela 2026-09-19b: „auto-pass zatrzymuje się na KAŻDEJ
 * fazie"): czy okno człowieka ma REALNĄ decyzję? Reguła jest CZYSTĄ funkcją
 * (ADR 0011 — jak BOT_MOVE_NOISE z M255/A), żeby dało się ją spiąć testem bez
 * budowania sesji: dwa zależne od stołu predykaty przychodzą w `hooks`.
 *
 *  - `isIgnored(cmd)` — gracz wyciszył ten wariant ptaszkiem (Feature 2026-08-11);
 *  - `isManaOnly(cmd)` — aktywacja to CZYSTA zdolność many (CR 605.1a):
 *    panel jej nie pokazuje (render.js, M369/G), więc nie może zatrzymywać
 *    auto-passu. Warianty z wyborem (cele/X/koszt) NIE są „mana only" i
 *    decyzją pozostają.
 */
export function hasMeaningfulDecisionOf(view, { isIgnored = () => false, isManaOnly = () => false } = {}) {
  if (view.status !== 'active') return false;
  const decisions = view.legalCommands.filter((c) => !['pass_priority', 'concede', 'tap_for_mana', 'resolve_combat'].includes(c.type));
  return decisions.some((cmd) => {
    // Feature 2026-08-11: gracz może wyciszyć konkretną opcję (ptaszek
    // w panelu akcji) — taka opcja nie przerywa auto-passu. Inne opcje
    // nadal przerywają; odznaczenie przywraca przerywanie.
    if (isIgnored(cmd)) return false;
    // M180/Z4: czysta REZYGNACJA (decline/skip) nie jest realną decyzją —
    // gdy gracz wyciszył wszystkie warianty rzutu (Halo Forager), samotny
    // wariant „Zrezygnuj" nie może dalej zatrzymywać auto-passu.
    if (cmd.decline === true || cmd.skip === true || cmd.done === true) return false;
    // J: czysta zdolność many — patrz komentarz wyżej (jedno źródło z panelem).
    if (isManaOnly(cmd)) return false;
    // Puste deklaracje ataku/bloków nie są decyzją (engine oferuje je
    // zawsze w kroku deklaracji — bez stworów to czysty pass).
    if (cmd.type === 'declare_attackers') return (cmd.attackerIds?.length ?? 0) > 0;
    if (cmd.type === 'declare_blockers') return Object.keys(cmd.assignments ?? {}).length > 0;
    // Wszystko inne w legalCommands (rzut, ląd, zdolność, resolve_*,
    // draw_card) to realna, wykonalna akcja — engine za nią ręczy.
    return true;
  });
}

/**
 * Imiona do sekcji „Przebieg tur (dla AI)" — decyzja właściciela 2026-08-03:
 * Czarodziejka (człowiek) i Nieprzyjaciel (bot). Reszta stołu zachowuje
 * dotychczasowe „Ty"/„Bot".
 */
export const TURN_NAMES = { [HUMAN_ID]: 'Czarodziejka', [BOT_ID]: 'Nieprzyjaciel' };

/**
 * Zdarzenia, które są SZUMEM w modalu „Rozgrywka" (nie mówią graczowi nic
 * o decyzji przeciwnika). Stała przeniesiona na poziom modułu w M255/A, żeby
 * regułę „szum czy skutek" dało się przetestować bez sesji (ADR 0011).
 */
/**
 * H (zgłoszenie z testów 2026-09-22, Kor Sanctifiers „Kicker {W}”): fakt
 * opłacenia DODATKOWEGO kosztu rzutu jako dopisek do opisu zdarzenia.
 *
 * „Wchodzi Kicked. Nie ma informacji o tym, że zapłacono Kick ani w Rozgrywka,
 * ani w logu.” — zdarzenia rzutu (`permanent_cast` / `spell_cast`) niosły
 * flagi `kicked`/`offspring` wyłącznie dla TRIGGERÓW („if it was kicked”,
 * CR 702.33a), a warstwa opisu ich nie czytała. Dla gracza to informacja
 * o skutku karty (kicked Kor Sanctifiers NISZCZY permanent), nie ozdobnik.
 *
 * Czysta funkcja (ADR 0011 — jak `hasMeaningfulDecisionOf`/BOT_MOVE_NOISE),
 * żeby dało się ją sprawdzić testem bez budowania sesji; jedno brzmienie dla
 * logu, warstwy „Rozgrywka” i modala „Ruch bota” (L41).
 */
export function paidExtraCostSuffix(e) {
  const parts = [];
  if (e?.kicked) parts.push('kicker opłacony');
  if (e?.offspring) parts.push('offspring opłacony');
  return parts.length > 0 ? ` — ${parts.join(', ')}` : '';
}

/**
 * CR 702.117 (Surge, Batch 58/B1): fakt rzutu za KOSZT ALTERNATYWNY jako
 * dopisek do opisu zdarzenia — jedno brzmienie dla obu gałęzi rzutu
 * (`permanent_cast`, `spell_cast`) i dla aury (`aura_spell_cast` już je ma),
 * lustrzane do `paidExtraCostSuffix` (L41). Czysta funkcja (ADR 0011).
 */
export function alternativeCostSuffix(e) {
  return e?.surgeCast ? ' za koszt surge' : '';
}

const BOT_MOVE_NOISE = new Set([
  'priority_passed', 'mana_changed', 'mana_produced', 'step_advanced',
  'turn_started', 'object_tapped', 'object_untapped', 'damage_marked',
  'object_moved', 'game_created', 'stats_modified',
]);

/**
 * Czy zdarzenie jest szumem w modalu „Rozgrywka"? Czysta funkcja (bez DOM-u
 * i bez stanu sesji): kontekst (kto działa, ile obiektów na stosie) przychodzi
 * w argumentach.
 *
 * Dwa wyjątki od `BOT_MOVE_NOISE`:
 *  - M99 (oś 2): `stats_modified` przy rozstrzyganiu czaru/zdolności BOTA to
 *    właśnie SKUTEK, o który pyta gracz („Servant of the Scale dostaje +3/+3");
 *  - M255/A (pętla jakości, Kulrath Mystic): buff „do końca tury" jest skutkiem
 *    rozstrzygnięcia także w turze CZŁOWIEKA — dotąd wyjątek działał tylko dla
 *    bota (`!botActing`), więc własny trigger pokazywał „zyskuje: czujność",
 *    a o +2/+0 gracz dowiadywał się wyłącznie z kafla. `stats_modified` BEZ
 *    `untilEndOfTurn` zostaje szumem (P/T przelicza się przy każdym zdarzeniu).
 *
 * M100/E8 (uwaga właściciela 2026-08-15): własne dobranie w kroku dobierania
 * jest komunikatem „Rozgrywka" (pełna legalność — własna wiedza); dobranie
 * BOTA w kroku dobierania zostaje szumem; dobrania z efektu (obu) są treścią.
 */
export function isRulesZoneMove(e) {
  return e.type === 'object_moved' && (e.bounced === true || e.sba === 'zero_loyalty');
}

/**
 * Czy zdarzenie to PŁATNOŚĆ KOSZTU przez wygnanie karty (CR 601.2h)?
 *
 * Trzy rodzaje tej samej klasy: `escape` (CR 702.138, M103/D), dodatkowy
 * koszt rzucenia (E7/E, Makeshift Mauler) i `delve` (CR 702.66, uwaga W —
 * Sultai Scavenger). Koszt wygnania jest płatnością jak mana: gracz musi
 * widzieć, CO zapłacił, niezależnie od tego, kto rzuca czar (L24/L100).
 *
 * Jedno miejsce prawdy dla bramki panelu „Rozgrywka" (`isMainLogEvent`).
 * Wcześniej bramka znała tylko `additionalCost`, więc płatność Delve i Escape
 * CZŁOWIEKA nie trafiała do `botMoves` (audyt PR #175, znalezisko F-1 —
 * klasa L99: naprawa dopisana w warstwie opisu, pominięta w warstwie bramki).
 *
 * Rodzaj niesie POLE ZDARZENIA, nie nazwa karty (ADR 0002). Zwykłe zmiany
 * stref zostają szumem — inaczej każda karta wchodząca do grobu zaśmiecałaby
 * modal (antyp-over-fix pinu P/2).
 */
export function isCostPaymentZoneMove(e) {
  return e?.type === 'object_moved'
    && (e.additionalCost === true || e.escape === true || e.delve === true);
}

export function isBotMoveNoise(e, { botActing = false, stackSize = 0, humanId = HUMAN_ID } = {}) {
  if (isRulesZoneMove(e)) return false;
  if (e?.type === 'card_drawn') return e.source !== 'effect' && e.playerId !== humanId;
  if (!BOT_MOVE_NOISE.has(e.type)) return false;
  if (e.type === 'stats_modified') {
    if (!botActing && stackSize > 0) return false;      // M99
    if (e.untilEndOfTurn === true) return false;        // M255/A
  }
  return true;
}

/**
 * Zgłoszenie właściciela E2 (2026-09-10): PYTANIE o decyzję (zdarzenie
 * `…_required`) jest treścią dla DECYDENTA. Gdy decyduje bot, wpis należy do
 * sekcji „Ruch bota" (`noteBotMove`), nie do głównego logu gracza — gracz nie
 * ma tam nic do zrobienia, a surowy prompt („Furious Forebear — zapłacić
 * {1}{W}? (wybór opcjonalny: Nieprzyjaciel)") czytał się jak błąd rozgrywki.
 *
 * Skutki decyzji (`…_resolved`) zostają w logu: to narracja partii, nie
 * pytanie. Reguła jest generyczna (klasa zdarzeń, nie nazwa karty — ADR 0002):
 * każdy prompt `…_required`, którego właścicielem nie jest człowiek.
 *
 * Brak właściciela w zdarzeniu = brak atrybucji = NIE chowamy (L24: zgubiona
 * informacja jest większą stratą niż nadmiarowy wpis).
 * Czysta funkcja (ADR 0011) — testowalna bez sesji i bez DOM-u.
 */
export function isBotDecisionPrompt(e, { humanId = HUMAN_ID } = {}) {
  if (typeof e?.type !== 'string' || !e.type.endsWith('_required')) return false;
  const decider = e.playerId ?? e.controllerId ?? null;
  if (decider == null) return false;
  return decider !== humanId;
}

function defaultBotFactory(seed, ctx) {
  // B3: bot modeluje rękę przeciwnika (człowieka) — zna jego talię.
  // Zgłoszenie B (2026-09-20): bot zna też WŁASNĄ talię (`ownDeck`) — realny
  // gracz ją zna i wie, że jeśli nie ma już celu wyszukiwania (np. Gór pod
  // Mountaincycling), to nie ma czego szukać. Backward-compat: brak talii =
  // zachowanie jak dotąd (testy jednostkowe botów bez kontekstu).
  return createHeuristicBot({ seed, opponentDeck: ctx?.opponentDeck, ownDeck: ctx?.ownDeck });
}

  /**
   * Krótkie polskie opisy efektów zdolności aktywowanych — do logu stołu
   * zamiast „(?)\". Klucze = `effect.type` z deskryptorni zdolności; wpis
   * bez opisu zostawia samo „Bot aktywuje: <karta>".
   */
  const ABILITY_EFFECT_LABELS = Object.freeze({
    add_counter: 'licznik na celu',
    // Batch 69 (Bloodfire Infusion): obrażenia równe mocy poświęconego stwora.
    damage_each_creature_sacrificed_power: 'obrażenia każdemu stworowi równe mocy poświęconego',
    adjust_battle_defense: 'zmiana liczników obrony bitwy',
    add_mana: 'dodanie many do puli',
    bounce_permanent: 'zerzucenie permanentu na rękę',
    cant_block: 'docelowy stwór nie może blokować do końca tury',
    // Batch67 (Spellkeeper Weird): „{2}, {T}, Sacrifice this creature: Return
    // target instant or sorcery card from your graveyard to your hand."
    return_card_from_graveyard_to_hand: 'zwrot karty z grobu na rękę',
    // Batch 73 (Necrosavant): reanimacja z grobu pod kontrolą gracza.
    reanimate_under_your_control: 'powrót karty z grobu na pole bitwy pod twoją kontrolą',
    // Batch65 (Zombie Boa): „{1}{B}: Choose a color … destroy that creature.”
    choose_color_grant_block_destroy: 'wybór koloru — zniszczenie stwora tego koloru blokującego w tej turze',
    craft_transform: 'craft — przemiana artefaktu',
    damage: 'obrażenia w cel',
    discover: 'discover',
    draw_cards: 'dobranie kart',
    exile_return_transformed: 'wygnanie i powrót przemieniony',
    explore: 'explore (odsłonięcie wierzchu biblioteki)',
    gain_life: 'zdobycie życia',
    grant_abilities: 'nadanie zdolności wskazanemu permanentowi',
    grant_keywords_until_end_of_turn: 'nadanie słów kluczowych do końca tury',
    // M431 (uwaga właściciela, Entrancing Lyre): blokada z `lock_untap` NIE
    // jest „na następny krok" — trwa, dopóki tapnięte źródło jest na polu
    // bitwy (Oracle: „for as long as this artifact remains tapped"; ruling
    // Scryfall: „That creature won't untap for as long as Entrancing Lyre
    // remains tapped"). Myliło ją z `dont_untap_next_untap_step` (Wavecrash
    // Triton), które jest JEDNOKROKOWE — para deskryptorów musi się różnić
    // zakresem także w tekście, bo opis to jedyne, co widzi gracz (L154).
    // Uwaga: nazwa karty w tym komentarzu jest dozwolona, bo plik leży w
    // `src/table/` (strażnik M212 pilnuje `src/engine`/`src/cards`).
    lock_untap: 'cel nie odkręca się w kroku odkręcania, dopóki źródło pozostaje tapnięte (odkręci się, gdy źródło wstanie albo je stracisz)',
    look_top_put_one_hand_rest_bottom: 'spojrzenie na karty z wierzchu — jedna do ręki, reszta na spód',
    // Batch 70 (Orazca Puzzle-Door): pierwsza AKTYWOWANA zdolność z tym
    // efektem w katalogu (dotąd występował wyłącznie w triggerach) — bez
    // wpisu log aktywacji pokazywał gołą nazwę karty (klasa L84, M255/C1).
    look_top_put_one_hand_rest_grave: 'spojrzenie na karty z wierzchu — jedna do ręki, reszta do grobu',
    creatures_cant_block_this_turn: 'zakaz blokowania dla stworów w tej turze',
    lose_life_enchanted_permanent_controller: 'utrata życia przez kontrolera zaczarowanego permanentu',
    attacker_gains_control_and_untaps: 'przejęcie kontroli przez atakującego (i odkręcenie)',
    sacrifice_self_if_counters_then_treasure: 'poświęcenie po osiągnięciu progu liczników — w zamian Skarb',
    sacrifice_source_unless_sacrifice: 'poświęcenie źródła, chyba że poświęcisz wskazany permanent',
    subtype_spells_gain_flash_and_etb_fight_this_turn: 'czary wskazanego podtypu zyskują flash i walkę po wejściu (w tej turze)',
    your_creatures_gain_keywords_until_end_of_turn: 'nadanie słów kluczowych twoim stworom do końca tury',
    each_player_exiles_top_face_down: 'wygnanie wierzchu biblioteki każdego gracza (zakryte)',
    turn_up_exiled_and_put_permanents: 'odkrycie wygnanych kart i wprowadzenie permanentów na pole bitwy',
    // Batch 58/B4 (Scroll of Avacyn): „if you control an Angel, you gain
    // 5 life" — log zna TYPY efektów i aktywacji (bez deskryptorów), więc
    // etykieta nazywa warunkowy charakter skutku; strażnik M255/C1 pilnuje,
    // żeby kolejny typ efektu nie wszedł bez opisu (klasa L84).
    conditional: 'efekt warunkowy (zależny od stanu gry)',
    lose_life: 'cel traci życie',
    // Batch 67 (Battlefield Butcher): „Each opponent loses 2 life." — domyślny
    // zakres utraty życia to wszyscy przeciwnicy, więc etykieta musi mówić
    // „każdy przeciwnik", nie „cel" (zdolność nie ma celów).
    lose_life_each_opponent: 'każdy przeciwnik traci życie',
    // Batch 67 (Sentry Bot): energia i liczniki na wszystkich własnych stworach.
    get_energy: 'zdobycie liczników energii',
    add_counter_to_creatures_you_control: 'licznik na każdym twoim stworze',
    mill_cards: 'mielenie kart do grobu',
    prevent_damage_this_turn: 'niwelowanie obrażeń do końca tury',
    prevent_next_damage: 'zapobieżenie następnym obrażeniom wybranego gracza lub planeswalkera',
    pump: 'zmiana statystyk celu',
    scry: 'scry na wierzchu biblioteki',
    search_library_to_battlefield: 'szukanie karty w bibliotece na pole bitwy',
    station_counters: 'liczniki charge ze Station',
    take_initiative: 'objęcie inicjatywy',
    transform: 'transform karty',
    untap_permanent: 'odkręcenie celu',
    venture_into_undercity: 'zagłębienie w Podziemia',
    // M255/C (pętla jakości Żywym Testerem): 29 typów efektów zdolności
    // AKTYWOWANYCH nie miało tu wpisu, więc log pokazywał gołą nazwę karty
    // („Nieprzyjaciel aktywuje zdolność: Thunderstaff”) — gracz nie wiedział,
    // co właściwie się stało. Kompletowanie tabeli + strażnik w
    // test/m255-petla-jakosci.test.js (C1) pilnuje, że kolejny typ efektu
    // nie wejdzie do katalogu bez opisu (klasa L84: deskryptor ma cztery
    // dowiązania poza silnikiem; tu: etykieta logu).
    animate_permanent_until_end_of_turn: 'animacja permanentu do końca tury',
    attach_equipment_to_source: 'przypięcie sprzętu do źródła',
    unattach_when_control_lost: 'odczepienie sprzętu po utracie kontroli (opóźniony trigger)',
    unattach_equipment: 'odczepienie sprzętu',
    become_basic_land_type: 'zmiana na wybrany podstawowy typ lądu',
    attack_as_though_no_defender_until_end_of_turn: 'atak mimo defendera do końca tury',
    becomes_subtype_until_end_of_turn: 'zmiana podtypu do końca tury',
    buff_attacking_creatures: 'premia dla atakujących stworów do końca tury',
    // Batch 59 (Charismatic Vanguard): aktywacja {4}{W} dawała w logu gołe
    // „Bot aktywuje: Charismatic Vanguard" (strażnik M255/C1 — klasa L84:
    // nowy deskryptor zdolności musi mieć etykietę w logu).
    buff_creatures_you_control: 'premia dla twoich stworów do końca tury',
    buff_creature_until_end_of_turn: 'premia P/T dla celu do końca tury',
    cant_be_blocked: 'cel nie może być blokowany',
    create_copy_token: 'stworzenie kopii stwora',
    create_token_copy_of_source: 'stworzenie tokena-kopii karty (Embalm)',
    reveal_top_pick_card_rest_bottom: 'spojrzenie na wierzch biblioteki — wybrana karta do ręki, reszta na spód (losowo)',
    create_token: 'stworzenie tokena',
    damage_each_opponent: 'obrażenia dla każdego przeciwnika',
    destroy_permanent: 'zniszczenie permanentu',
    discard_cards: 'odrzucenie kart',
    exile_cards_from_hand: 'wygnanie kart z ręki',
    return_creature_you_control_to_owners_hand: 'powrót własnego stwora na rękę właściciela',
    draw_then_discard: 'dobranie karty i odrzucenie',
    endure_x: 'endure X (liczniki +1/+1 albo token)',
    gain_life_target: 'zdobycie życia przez cel',
    graveyard_card_to_library_top_choice: 'wybór karty z grobu na wierzch biblioteki',
    investigate: 'zbadanie (token Clue)',
    mill_both_players: 'mielenie kart obu graczy',
    mill_from_bottom: 'mielenie kart z dołu biblioteki',
    pump_by_gates: 'premia wg liczby bram',
    pump_enchanted_creature: 'premia dla zaczarowanego stwora',
    put_graveyard_card_on_bottom: 'karta z grobu na spód biblioteki',
    put_multicolored_creature_from_hand: 'wprowadzenie wielokolorowego stwora z ręki',
    regenerate: 'regeneracja',
    // Batch60/Xu-Ifit: pierwsza ZDOLNOŚĆ AKTYWOWANA na tym efekcie (strażnik
    // M255/C1) — opis generyczny, współdzielony z czarami/triggerami reanimacji.
    return_permanent_from_graveyard: 'powrót karty stwora z grobu na pole bitwy',
    return_to_battlefield_tapped: 'powrót karty na pole bitwy (tapnięta)',
    return_to_battlefield_under_control_at_upkeep: 'powrót karty na pole bitwy pod twoją kontrolą (podtrzymanie)',
    search_library_to_battlefield_tapped: 'szukanie karty — na pole bitwy tapniętą',
    search_library_to_hand: 'szukanie karty do ręki',
    set_saddled: 'osiodłanie',
    // Batch 52 (Jolrael): bazowe X/X (X = karty w ręce) twoim stworom.
    set_base_pt_creatures_you_control: 'ustawienie bazowego P/T twoich stworów do końca tury',
    surveil: 'surveil (podgląd wierzchu biblioteki)',
    tap_permanent: 'tapnięcie celu',
    tap_or_untap_permanent: 'wybór tapnięcia lub odkręcenia przy rozstrzyganiu',
    unearth_return: 'powrót karty z grobu na pole bitwy (unearth)',
    // Batch 58/B5 (Resurrected Cultist): powrót SOBIE z grobu z licznikiem
    // finality — inny kształt niż unearth (bez haste, wygnanie przy śmierci).
    return_source_from_graveyard: 'powrót tej karty z grobu na pole bitwy (licznik finality)',
  });

/**
 * Czytelnik zdarzeń silnika na polskie linie logu (modułowy, czysty —
 * testowalny bez sesji). helpers: { nameOf(cardId), nameOfObject(objectId) };
 * names: mapa playerId → imię stołu („Ty"/„Nieprzyjaciel"). Zwraca null dla
 * zdarzeń-dubletów (pomijanych w logu) albo surowy typ, gdy brak opisu —
 * KAŻDY nowy typ zdarzenia powinien dostać case (uwagi A/D 2026-08-10).
 */
/**
 * M190/A+A2 (uwagi właściciela, Heap Gate). Pięć kolorów w deskryptorze
 * `add_mana` to „add one mana of any color" (CR 106.6), a nie pięć różnych
 * many. Rozpoznanie i opis trzymamy w JEDNYM miejscu — używa ich etykieta
 * oferty w panelu (render.js) i log stołu (L41: dwie kopie tej samej reguły
 * rozjeżdżają się cicho).
 */
export const ALL_MANA_COLORS = Object.freeze(['W', 'U', 'B', 'R', 'G']);

export function isAnyColorMana(colors) {
  const list = colors ?? [];
  return list.length === ALL_MANA_COLORS.length
    && ALL_MANA_COLORS.every((color) => list.includes(color));
}

/**
 * M193/A1 (uwaga właściciela, Dismal Backwater): NAZWY kolorów po polsku.
 * Log pisał „dodanie many do puli ({U}, {B})" — żargon symboli, którego reszta
 * stołu nie używa. Odmiana przymiotnika idzie za rzeczownikiem „mana" (rodzaj
 * żeński, biernik): „1 manę niebieską", „2 many czarne".
 */
const MANA_COLOR_NAMES = Object.freeze({
  W: { one: 'białą', many: 'białe' },
  U: { one: 'niebieską', many: 'niebieskie' },
  B: { one: 'czarną', many: 'czarne' },
  R: { one: 'czerwoną', many: 'czerwone' },
  G: { one: 'zieloną', many: 'zielone' },
});

/** Nazwy kolorów jako alternatywa: „niebieską lub czarną" (CR 106.1b). */
function manaColorsLabel(colors, single) {
  const named = colors
    .map((color) => MANA_COLOR_NAMES[color]?.[single ? 'one' : 'many'])
    .filter(Boolean);
  // Nieznany symbol (hipotetyczny nowy kolor) — nie zgadujemy, wracamy do
  // symboli, żeby opis nie zgubił informacji.
  if (named.length !== colors.length) return colors.map((c) => `{${c}}`).join(', ');
  if (named.length === 1) return named[0];
  return `${named.slice(0, -1).join(', ')} lub ${named[named.length - 1]}`;
}

/**
 * M193/A1: opis PRODUKCJI many do logu („dodanie …" wymaga dopełniacza:
 * „dodanie 1 many niebieskiej", nie „…manę niebieską"). Trzymany obok
 * manaEffectLabel, bo obie warstwy opisują ten sam deskryptor (L41).
 */
// M240/A: mianownik kolorów do zwrotów „inne niż <kolor>” (Manor Gate).
const COLOR_NAMES_EXCL = Object.freeze({
  W: 'biały', U: 'niebieski', B: 'czarny', R: 'czerwony', G: 'zielony',
});

const MANA_COLOR_NAMES_GEN = Object.freeze({
  W: 'białej', U: 'niebieskiej', B: 'czarnej', R: 'czerwonej', G: 'zielonej',
});

/** Dopełniacz liczby mnogiej: „2 many zielonych" (Moonscarred Werewolf). */
const MANA_COLOR_NAMES_GEN_PL = Object.freeze({
  W: 'białych', U: 'niebieskich', B: 'czarnych', R: 'czerwonych', G: 'zielonych',
});

export function manaProducedLabel(amount, colors) {
  const single = amount === 1;
  const count = `${amount} many`;
  if (isAnyColorMana(colors)) return `dodanie ${count} dowolnego koloru do puli`;
  if (!colors?.length) return `dodanie ${count} ${single ? 'bezbarwnej' : 'bezbarwnych'} do puli`;
  // Liczba pojedyncza idzie w dopełniaczu („1 many zielonej"), mnoga w
  // dopełniaczu liczby mnogiej („2 many zielonych") — CR nie reguluje polskiej
  // fleksji, ale gracz czyta zdanie, nie tabelę.
  const named = colors
    .map((c) => (single ? MANA_COLOR_NAMES_GEN[c] : MANA_COLOR_NAMES_GEN_PL[c]))
    .filter(Boolean);
  if (named.length !== colors.length) {
    return `dodanie ${count} do puli (${colors.map((c) => `{${c}}`).join(', ')})`;
  }
  const list = named.length === 1
    ? named[0]
    : `${named.slice(0, -1).join(', ')} lub ${named[named.length - 1]}`;
  return `dodanie ${count} ${list} do puli`;
}

/** Opis efektu `add_mana`: bezbarwna / dowolnego koloru / konkretne kolory. */
export function manaEffectLabel(effect, { chosenColor = null } = {}) {
  const amount = effect?.amount ?? 1;
  const single = amount === 1;
  const count = single ? '1 manę' : `${amount} many`;
  // Żywy Tester (PR #121): restrykcja many (Powerstone, CR 106.3 — „This mana
  // can't be spent to cast nonartifact spells") była niewidoczna w opisie
  // zdolności — gracz nie rozumiał, czemu kreator many odmawia tej many przy
  // czarze nieartefaktowym (F2). Etykieta nazywa restrykcję po deskryptorze
  // spendOnly (ADR 0002); nieznane wartości zostają bez dopisku.
  const spendOnlyRider = effect?.spendOnly === 'artifact' ? ' (tylko na rzut czaru artefaktu)' : '';
  if (isAnyColorMana(effect?.colors)) return `dodaj ${count} dowolnego koloru${spendOnlyRider}`;
  // A3 (znalezisko właściciela 2026-09-16, Manor Gate): „Add {G} or one mana
  // of the chosen color" — w ścieżkach znających OBIEKT (kafel karty, wiersz
  // „Aktywuj:" w panelu) deskryptor many złącza się z kolorem wybranym przy
  // wejściu; bez kontekstu (np. podgląd Oracle z rejestru) etykieta zostaje
  // po deskryptorze. Ta sama reguła co w effects.js add_mana (L41).
  const descriptorColors = effect?.colors ?? [];
  const colors = chosenColor && !descriptorColors.includes(chosenColor)
    ? [...descriptorColors, chosenColor]
    : descriptorColors;
  // B5 (audyt stołu 2026-09-09, G2/Apprentice Wizard): „dodaj 3 many
  // bezbarwną" — przymiotnik w pojedynczej przy mnogiej („bezbarwne").
  if (colors.length === 0) return `dodaj ${count} ${single ? 'bezbarwną' : 'bezbarwne'}${spendOnlyRider}`;
  // M193/A1: „dodaj 1 manę niebieską lub czarną" zamiast „dodaj 1 manę ({U}, {B})".
  return `dodaj ${count} ${manaColorsLabel(colors, single)}${spendOnlyRider}`;
}

/**
 * B (znalezisko właściciela 2026-09-16, regresja): WIRTUALNE karty gry, które
 * nie są w rejestrze batchowych kart (nie są talowalne) ani w deskryptorach
 * tokenów — loch The Undercity (cardId 'undercity', źródło efektów pokoi) i
 * token Day // Night. Bez wpisów w mapie nazw sesji nameOf(cardId) zwraca
 * surowy identyfikator i do UI wycieka „undercity — wybierz kartę do ręki”
 * (nazwa własna małą literą). Jedno źródło dla createSession i testów.
 */
export function virtualCardNames() {
  return [UNDERCITY_DUNGEON, DAY_NIGHT_TOKEN].map(({ id, name }) => ({ id, name }));
}

/**
 * Numery kolejnych kopii tej samej nazwy na polu bitwy JEDNEGO gracza
 * (zlecenie właściciela 2026-09-16): zwraca mapę id → ordynał (1-based)
 * TYLKO dla grup (kontroler, nazwa WYŚWIETLANA) o liczności > 1; pojedyncze
 * permanenty nie dostają wpisu. Obiekty przychodzą w kolejności strefy
 * battlefield (kolejność wejścia) — ordynał = pozycja w grupie. Face-down
 * (własna konwencja nazewnictwa zakryć, M319/NA1) i kopie (copyNumber > 0,
 * wyróżnik „(kopia N)") są pomijane i nie podbijają licznika grupy. Czysto
 * wyliczane przy każdym odczycie — bez stanu w silniku (odcisk/fingerprint
 * nietknięty).
 *
 * `displayedNameOf` (O1 audytu PR #124, klasa L41): klucz grupowania to nazwa,
 * którą gracz WIDZI, nie surowy cardId. Dwa wydruki tego samego permanentu
 * (różne id, jedna nazwa) muszą się numerować jak kopie — domyślne
 * `o.name ?? o.cardId` jest poprawne tylko dla tokenów (jawna nazwa) i dopóki
 * katalog nie ma dwóch permanentów o jednej nazwie. Sesja podaje resolver
 * lustrzany wobec `nameOfObject` (token → object.name, karta → nameOf(cardId)).
 */
export function battlefieldNameNumbers(objects, displayedNameOf = (o) => o.name ?? o.cardId) {
  const nameKey = (o) => `${o.controllerId}\u2022${displayedNameOf(o)}`;
  const counts = new Map();
  for (const o of objects) {
    if (!o || o.faceDown || o.copyNumber) continue;
    const key = nameKey(o);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const out = new Map();
  const seen = new Map();
  for (const o of objects) {
    if (!o || o.faceDown || o.copyNumber) continue;
    const key = nameKey(o);
    if ((counts.get(key) ?? 0) < 2) continue;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    out.set(o.id, n);
  }
  return out;
}

/** Odmiana polska rzeczownika wg liczby: (1 → one, 2-4 → few, 5+ → many). */
function polishPlural(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (n === 1) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

/** Diament (2026-08-11): odmiana „obrażenie/obrażenia/obrażeń" wg liczby. */
function dmgCount(n) {
    return `${n} ${polishPlural(n, 'obrażenie', 'obrażenia', 'obrażeń')}`;
  }

/** Polska lista wieloelementowa: „A", „A i B", „A, B i C" (audyt M83). */
function polishList(items) {
  const arr = items.filter(Boolean);
  if (arr.length <= 1) return arr.join('');
  if (arr.length === 2) return `${arr[0]} i ${arr[1]}`;
  return `${arr.slice(0, -1).join(', ')} i ${arr[arr.length - 1]}`;
}



/**
 * M122/#8 — POWÓD ODRZUCENIA RUCHU po polsku.
 *
 * Żywy Tester (wiedzmin vs tokens, seed 5008) pokazał w logu gracza:
 * „Ruch odrzucony: wrong_combat_timing". `reason` to kod techniczny z silnika
 * (jest ich w `src/engine/` ponad 60) i szedł do interfejsu bez tłumaczenia.
 *
 * Mapujemy najczęstsze wprost, a resztę obsługuje fallback po PREFIKSIE —
 * dzięki temu nowy kod z rodziny `illegal_*` też dostanie sensowne zdanie
 * zamiast sluga. Kod zostaje w nawiasie: gracz widzi po polsku, a zgłoszenie
 * błędu wciąż niesie dokładny identyfikator dla nas.
 */
export const REJECTION_REASON_LABELS = Object.freeze({
  not_priority: 'nie masz teraz priorytetu',
  wrong_combat_timing: 'nie ta faza walki',
  illegal_land: 'nie możesz teraz zagrać lądu',
  illegal_cast: 'nie możesz teraz rzucić tego czaru',
  illegal_spell: 'ten czar jest w tej chwili nielegalny',
  illegal_ability: 'nie możesz teraz użyć tej zdolności',
  illegal_move: 'ten ruch jest w tej chwili nielegalny',
  illegal_attack: 'ten atak jest nielegalny',
  illegal_block: 'ten blok jest nielegalny',
  unsupported_command: 'ta akcja nie jest obsługiwana',
  no_legal_targets: 'brak legalnych celów',
  no_targets: 'brak celów',
  empty_library: 'biblioteka jest pusta',
  insufficient_mana: 'za mało many',
  // M348/BATCH5 (Żywy Tester, warhammer-ubr vs wiedzmin-wu seed 10885
  // impatient): Fledgling Imp (odrzuć kartę) + oczekiwanie na
  // resolve_discard_choice — tester podwójnym tapnięciem wywołał
  // `discard_choice_unresolved` i log wypluł surowy snake_case
  // „ruch odrzucony przez zasady gry (discard_choice_unresolved)”,
  // które detektor INFO słusznie flaguje (2 podkreślenia). Dodajemy
  // polskie etykiety dla rodziny discard_choice — `rejectionReasonLabel`
  // dla 2-podkreślnikowych kodów nie dopisuje już surowego sluga
  // (detektor), ale rekord odrzucenia wciąż niesie go strukturalnie.
  discard_choice_unresolved: 'najpierw wybierz kartę do odrzucenia',
  discard_choice_not_your_decision: 'to nie twoja decyzja o odrzuceniu',
  illegal_discard_choice: 'nielegalny wybór karty do odrzucenia',
});

/**
 * Przyczyny przegranej (CR 104.x) — JEDNO źródło etykiet, bo czytają je dwa
 * miejsca: log stołu (`player_lost`) i nakładka końca gry (M288/D). Wcześniejsza
 * tabela leżała w środku formatowania logu i nikt jej nie reused'ował, więc
 * nakładka nie miała z czego wziąć słowa „pusta biblioteka".
 */
export const LOSS_REASON_LABELS = Object.freeze({
  life_zero: 'brak życia',
  poison_ten: '10 znaków trucizny',
  empty_library: 'pusta biblioteka',
  conceded: 'poddanie partii',
});

/**
 * M288/D (uwaga właściciela z żywej gry, 2026-09-02): treść NAKŁADKI KOŃCA GRY.
 *
 * Zgłoszenie: „Gdy gra się kończy do tekstu ›Koniec partii - wygrywa X‹ chciałbym
 * dodać ilość życia, z którą skończyli gracze, plus opcjonalną informację, jeśli
 * koniec gry wynika z wyczerpania kart — i u którego gracza".
 *
 * Zwraca FAKTY, nie zdania: życie obu graczy i przyczyny przegranych. Przyczyn
 * nie wymyślamy — bierzemy je ze zdarzeń silnika (`player_lost.reason`,
 * `player_conceded`), czyli z tego samego źródła, z którego log pisze
 * „przegrywa (pusta biblioteka)" (L48: prezentacja nie buduje wiedzy).
 * Nazwy graczy dokłada UI (`panelPlayerName`), bo to sprawa warstwy stołu.
 */
export function gameOverNotice(view, state) {
  const life = (view?.players ?? []).map((pl) => ({ playerId: pl.id, life: pl.life ?? 0 }));
  const losses = [];
  const seen = new Set();
  const push = (playerId, reason) => {
    const key = `${playerId}|${reason ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    losses.push({ playerId, reason: reason ?? null, label: LOSS_REASON_LABELS[reason] ?? null });
  };
  const events = state?.events ?? state?.log ?? [];
  for (const e of events) {
    if (e?.type === 'player_lost') push(e.playerId, e.reason);
    else if (e?.type === 'player_conceded') push(e.playerId, 'conceded');
  }
  return {
    life,
    losses,
    // CR 104.3b — wyczerpanie biblioteki. Oddzielne pole, bo to jedyna
    // przyczyna, której gracz NIE widzi po samych licznikach życia.
    exhaustedPlayerIds: losses.filter((l) => l.reason === 'empty_library').map((l) => l.playerId),
    isDraw: Boolean(view?.isDraw),
    winnerId: view?.winnerId ?? null,
  };
}

/** Zdanie dla gracza + kod techniczny w nawiasie (do zgłoszeń błędów). */
export function rejectionReasonLabel(reason) {
  if (!reason || typeof reason !== 'string') return 'ruch odrzucony przez zasady gry';
  const known = REJECTION_REASON_LABELS[reason];
  if (known) {
    // M348/BATCH5: kody z 2 podkreśleniami (np. discard_choice_unresolved)
    // flaguje detektor INFO jako wyciek snake_case — dla nich nie dopisujemy
    // surowego sluga do tekstu gracza (detektor widzi LOG:). Surowy kod
    // zostaje w `rejectionRecords` dla zgłoszeń błędów (L6: dwa kanały).
    const leak = (reason.match(/_/g) || []).length >= 2;
    return leak ? known : `${known} (${reason})`;
  }
  // Fallback po rodzinie kodów — nowy `illegal_*` nie wycieknie jako goły slug.
  // Dla długich kodów (2 podkreślenia) też nie dopisujemy sluga do UI.
  const hasTwoUnderscores = (reason.match(/_/g) || []).length >= 2;
  if (reason.startsWith('illegal_')) return hasTwoUnderscores ? 'ruch niezgodny z zasadami' : `ruch niezgodny z zasadami (${reason})`;
  if (reason.startsWith('wrong_')) return hasTwoUnderscores ? 'niewłaściwy moment na tę akcję' : `niewłaściwy moment na tę akcję (${reason})`;
  if (reason.startsWith('no_') || reason.startsWith('empty_')) return hasTwoUnderscores ? 'brak wymaganego elementu' : `brak wymaganego elementu (${reason})`;
  return hasTwoUnderscores ? 'ruch odrzucony przez zasady gry' : `ruch odrzucony przez zasady gry (${reason})`;
}

export const TRIGGER_EVENT_LABELS = Object.freeze({
  madness: 'wygnanie karty z madness',
  another_creature_enters: 'wejście innego stworzenia',
  // Batch65 (Zombie Boa): „becomes blocked by a creature of that color".
  becomes_blocked_by_color: 'zablokowanie przez stwora wybranego koloru',
  // Batch 70 (Paranormal Analyst): „Whenever you manifest dread" — sam fakt
  // rozstrzygnięcia manifest dread (CR 701.62a), także bez karty do grobu.
  manifest_dread_resolved: 'rozstrzygnięcie manifest dread',
  // Batch 70 (Magma Pummeler): licznik zdjęty prewencją obrażeń (efekt
  // zastępczy — tylko ta droga odpala refleksyjny trigger).
  counter_removed: 'zdjęcie licznika',
  // M177/B (Rakshasa Vizier): karty wygnane z twojego grobu.
  cards_exiled_from_your_graveyard: 'karty wygnane z twojego grobu',
  creature_you_control_enters: 'wejście stwora pod twoją kontrolą',
  // Batch 74/659 (Gylwain, Casting Director): „Whenever Gylwain or another
  // nontoken creature you control enters" — ETB obejmuje też samo źródło.
  self_or_another_creature_you_control_enters: 'wejście tego stwora lub innego stwora pod twoją kontrolą',
  // audyt M100/E6 (Żywy Tester, azorius vs green seed 34): surowy slug
  // w LOGU zamiast etykiety (Setessan Skirmisher).
  enchantment_you_control_enters: 'wejście enchantmentu pod twoją kontrolę',
  // M146 (Steelfin Whale): „Whenever an artifact you control enters".
  artifact_you_control_enters: 'wejście artefaktu pod twoją kontrolę',
  // M146 (suspend, Mindstab): „When the last time counter is removed".
  suspend_ready: 'zdjęcie ostatniego licznika czasu',
  other_creature_you_control_dies: 'śmierć kontrolowanego stwora',
  any_combat_damage_to_player: 'obrażenia bojowe zadane graczowi',
  any_creature_dies: 'śmierć stworzenia',
  attacks: 'atak',
  attacks_alone: 'samotny atak',
  attacks_you_control: 'twój atak',
  // Batch 53 (Ichorclaw Myr): „Whenever this creature becomes blocked" —
  // raz na atakującego, niezależnie od liczby blokerów (ruling SOM).
  becomes_blocked: 'zablokowanie tego stwora',
  // Batch 53 (Glorifier of Suffering): reflexive „When you do" po poświęceniu.
  reflexive_sacrifice: 'refleks po poświęceniu („when you do")',
  // M361/B2 (Talion's Messenger): reflexive „when you discard this way".
  reflexive_discard: 'refleks po odrzucie („when you discard this way")',
  // Batch 58/B6 (Prishe's Wanderings): reflexive „when you search your library
  // this way" — zdolność na stosie po przeszukaniu (ruling FIN 2025-06-06).
  reflexive_search: 'refleks po przeszukaniu biblioteki („when you search this way")',
  // Audyt pętli jakości (2026-10-15c, Żywy Tester partia 67006 the-edge×mirrodin-brg):
  // Ambulatory Edifice — „you may pay 2 life. When you do, …" (refleks po zapłacie,
  // game-state.js optionalPayFollowupAbility). Slug `reflexive_pay` wyciekał do logu.
  reflexive_pay: 'refleks po zapłacie („when you do")',
  // PR #98 (Żywy Tester, innistrad-brg×worek-dziki seed 11): pseudo-zdolność
  // storm rodzi się w spells.js (spells.js:702), poza zasięgiem strażnika
  // M122 — w modalu wyciekał surowy slug „trigger (storm)".
  storm: 'Storm — kopie za wcześniejsze czary',
  // PR #98 (strażnik M122 rozszerzony na cały src/engine): pseudo-zdolność
  // ward (triggers.js, Object.freeze-składnia) wyciekała jako „trigger (ward)"
  // — udokumentowana w M264, ale etykiety nikt nie dopisał.
  ward: 'ward — zdolność ochronna',
  aura_host_targeted_by_spell: 'gospodarz aury celem czaru',
  spell_targets_this_creature: 'twoja karta celuje w to stworzenie',
  bat_attacks: 'atak nietoperza',
  faerie_attacks: 'atak z Faerie',
  beginning_of_combat: 'początek walki',
  card_put_into_graveyard_from_nonbattlefield: 'karta do grobu spoza pola bitwy',
  combat_damage_to_player: 'obrażenia bojowe graczowi',
  dies: 'położenie do grobu z pola bitwy',
  enchanted_creature_damage_to_opponent: 'obrażenia zaczarowanego stwora',
  end_step: 'krok końca tury',
  enter_battlefield: 'wejście na pole bitwy',
  blocks: 'blokowanie stwora',
  equipped_creature_attacks: 'atak wyposażonego stwora',
  // Batch 48 (Wooden Stake): blok w OBIE strony (CR 509.1).
  equipped_creature_blocks_or_blocked_by: 'blok wyposażonego stwora (w obie strony)',
  // Batch 48 (Contested Game Ball): obrażenia bojowe otrzymane przez CIEBIE.
  combat_damage_to_you: 'otrzymanie obrażeń bojowych',
  exploits: 'exploit',
  land_entered_under_opponent_control: 'wejście landa przeciwnika',
  land_entered_under_your_control: 'Landfall',
  leaves_battlefield: 'opuszczenie pola bitwy',
  mentor_attacks: 'atak mentora',
  noncombat_damage_to_opponent: 'niebojowe obrażenia przeciwnikowi',
  other_permanent_you_control_dies: 'śmierć innego twojego permanentu',
  permanents_you_control_leave_battlefield: 'odejście twoich permanentów z pola bitwy',
  player_casts_spell: 'rzucenie czaru przez gracza',
  turned_face_up: 'odkrycie twarzy',
  upkeep: 'krok podtrzymania',
  // Etap F (CR 702.30a + 603.5): zdolność echa to trigger na stosie
  // (pseudo-zdolność silnika — triggers.js, `event: 'echo'`).
  echo: 'echo — początek twojego podtrzymania',
  // Etap F (CR 603.3): pseudo-zdolności silnika na stosie (triggers.js).
  suspend_upkeep: 'suspend — zdjęcie licznika czasu w podtrzymaniu',
  rebound_upkeep: 'rebound — początek twojego podtrzymania',
  when_you_cast_spell: 'rzucenie czaru',
  // Batch 77/E6 (Drowner of Truth): trigger z samego rzucanego czaru.
  you_cast_this_spell: 'rzucenie tego czaru',
  you_cast_noncreature_spell: 'rzucenie czaru niebędącego stworem',
  you_cast_second_spell_each_turn: 'drugi czar w turze',
  you_cast_instant_or_sorcery_spell: 'rzucenie instantu lub sorcery',
  saga_chapter: 'rozdział sagi',
  // M122/#3 (Żywy Tester, mechanicy vs graveyard seed 2002): w logu gracza
  // świecił surowy slug „Chronic Flooding — trigger (enchanted_permanent_tapped)".
  // Przy okazji audytu WSZYSTKICH 35 eventów triggerów w bazie znalazł się
  // drugi brak (Tiller of Flesh), którego tester jeszcze nie trafił —
  // strażnik niżej pilnuje, żeby kolejny nowy event nie wyciekł do gracza.
  // M122/#6: `delayed` nie pochodzi z karty, tylko z SILNIKA (triggers.js —
  // „exile at end of turn", reanimate). Strażnik skanujący wyłącznie
  // card-data.js go nie widział, a w logu gracza świeciło „trigger (delayed)".
  delayed: 'opóźniony trigger',
  enchanted_permanent_tapped: 'tapnięcie zaczarowanego permanentu',
  // Batch 61/162 (Griffin Guide): „When enchanted creature dies" — zdolność
  // siedzi na aurze, a zdarzeniem jest śmierć gospodarza (także równoczesna
  // z aurą — ruling DMR 2022-12-08).
  enchanted_creature_dies: 'śmierć zaczarowanego stworu',
  self_becomes_tapped: 'tapnięcie tego permanentu',
  // M166/B (Batch 40, Cacophodon): Enrage.
  dealt_damage: 'otrzymanie obrażeń',
  enchanted_creature_dealt_damage: 'zaczarowany stwór otrzymał obrażenia',
  // Batch 56 (Cautious Survivor, M366): Survival — „At the beginning of your
  // second main phase…" (nowe zdarzenie silnika: skan w triggers.js).
  beginning_of_second_main: 'początek drugiej fazy głównej',
  you_cast_spell_targeting_permanent: 'rzucenie czaru celującego w permanent',
  // Batch 52 (Vaan, Merfolk Falconer, Jolrael).
  you_cast_spell_you_dont_own: 'rzucenie czaru, którego nie posiadasz',
  you_cast_kicked_spell: 'rzucenie czaru z opłaconym kickerem',
  // Batch 66 (Lorescale Coatl): każde prawdziwe dobranie kontrolera.
  you_draw_card: 'dobranie karty',
  you_draw_second_card_each_turn: 'dobranie drugiej karty w turze',
  // Batch 57/B6a (Baral and Kari Zev): „your first instant or sorcery spell
  // each turn" — zdarzenie silnika (licznik per gracz w triggers.js).
  first_instant_sorcery_cast: 'rzucenie pierwszego instantu/sorcery w turze',
  // Batch 74 (Mirelurk Queen): liczniki radiacji i mill kart niebędących lądami.
  rad_counters: 'liczniki radiacji',
  nonland_cards_milled: 'zmielenie kart niebędących lądami',
});

/**
 * M146 (uwaga właściciela): etykiety z „twoich/twój" opisują trigger z
 * PERSPEKTYWY kontrolera źródła. Gdy źródło należy do PRZECIWNIKA (np.
 * Nefarious Imp gracza-bota), „odejście twoich permanentów" myli — zamiast
 * zaimka wstawiamy nazwę gracza: „odejście permanentów (Nieprzyjaciel)".
 */
const OPPONENT_TRIGGER_LABELS = Object.freeze({
  permanents_you_control_leave_battlefield: 'odejście permanentów ({enemy}) z pola bitwy',
  other_permanent_you_control_dies: 'śmierć innego permanentu ({enemy})',
  other_creature_you_control_dies: 'śmierć kontrolowanego stwora ({enemy})',
  creature_you_control_enters: 'wejście stwora pod kontrolę ({enemy})',
  enchantment_you_control_enters: 'wejście enchantmentu pod kontrolę ({enemy})',
  artifact_you_control_enters: 'wejście artefaktu pod kontrolę ({enemy})',
});

/** Etykieta zdarzenia triggera z uwzględnieniem KONTROLERA źródła. */
export function triggerEventLabel(event, sourceController) {
  const base = TRIGGER_EVENT_LABELS[event] ?? event;
  if (sourceController == null || sourceController === HUMAN_ID) return base;
  const enemy = PLAYER_NAMES[sourceController] ?? 'przeciwnik';
  const template = OPPONENT_TRIGGER_LABELS[event];
  return template ? template.replace('{enemy}', enemy) : base;
}

/**
 * Polskie nazwy stref (M96, audyt Żywym Testerem): modal „Rozgrywka"
 * pokazywał graczowi surowe identyfikatory z engine — „Segmented Krotiq —
 * library → hand". Reszta UI jest po polsku, więc to był przeciek techniczny.
 */
/**
 * M192/Z1: strefy UKRYTE przed przeciwnikiem (CR 400.2). Ruch karty MIEDZY
 * nimi jest dla obserwatora bezimienny — widzi, ze cos sie przesunelo, ale
 * nie co. Grob, wygnanie i pole bitwy sa jawne, wiec ich nie ma na liscie.
 */
export const HIDDEN_ZONES = Object.freeze(new Set(['hand', 'library']));

/**
 * Trasa ruchu karty w tekście wpisu (pętla jakości 2026-10-15c, Clone Shell
 * „reszta na spód”): biblioteka → biblioteka z `toBottom` to ODŁOŻENIE NA SPÓD,
 * a nie przesunięcie — napis „biblioteka → biblioteka” był dla gracza bez sensu.
 */
export function trasaRuchuStref(e) {
  if (e.fromZone === 'library' && e.toZone === 'library' && e.toBottom) return 'na spód biblioteki';
  return `${zoneLabel(e.fromZone)} → ${zoneLabel(e.toZone)}`;
}

/**
 * Czy wpis ruchu bota (modal „Rozgrywka") ma nazwać kartę (M192/Z1 + pętla
 * jakości 2026-10-15c). Przeciwnikowi NIE nazywamy karty, która:
 *   • przesuwa się MIĘDZY strefami ukrytymi (ręka/biblioteka, CR 400.2), albo
 *   • wchodzi na pole bitwy lub na wygnanie ZAKRYTA (manifest, morph, cloak —
 *     CR 701.40a / 708.2 / 406.3): tożsamość zakrytego obiektu nie jest jawna,
 *     dopóki nie zostanie odsłonięta (`revealed`).
 * Własne ruchy gracza i ruchy do stref jawnych (grób) zawsze są nazwane.
 * Brak kontrolera → nazwa zostaje (jak dotąd).
 */
export function czyNazwacKarteRuchu(e, state, humanId = HUMAN_ID) {
  const movedController = e.object?.controllerId ?? state.objects.get(e.fromId)?.controllerId;
  if (movedController == null || movedController === humanId || e.revealed === true) return true;
  if (HIDDEN_ZONES.has(e.fromZone) && HIDDEN_ZONES.has(e.toZone)) return false;
  const zakryta = e.object?.faceDown === true && (e.toZone === 'battlefield' || e.toZone === 'exile');
  return !zakryta;
}

export const ZONE_LABELS = Object.freeze({
  battlefield: 'pole bitwy',
  hand: 'ręka',
  graveyard: 'cmentarz',
  exile: 'wygnanie',
  library: 'biblioteka',
  stack: 'stos',
});

/**
 * Nazwa strefy do logu. Brak strefy → „?"; nieznany identyfikator → surowa
 * wartość (odsłona błędu korzystniejsza niż dyskretna heurystyka; M100/E11:
 * docstring poprawiony — wcześniej głosił „?" także dla nieznanej strefy,
 * a kod słusznie pokazuje surowy identyfikator).
 */
export function zoneLabel(zone) {
  if (!zone) return '?';
  return ZONE_LABELS[zone] ?? zone;
}

/**
 * Polskie nazwy keywordów w logu (M96): nadanie pośpiechu (Awaken the Sleeper,
 * Cogwork Assembler) było dla gracza niewidoczne — stwór bota nagle atakował
 * w turze wejścia bez śladu w modalu „Rozgrywka".
 * Osobny słownik od render.js: render.js importuje z tego modułu, więc
 * zależność w drugą stronę utworzyłaby cykl (build.mjs by go nie skleił).
 */
export const KEYWORD_EVENT_LABELS = Object.freeze({
  toxic: 'toksyczny (combat damage graczowi = poison)',
  // M258/F3 (CR 702.21): kwantyfikator dopłaty dokleja etykieta zdarzenia.
  ward: 'ward (przeciwnik dopłaca albo czar skontrowany)',
  echo: 'echo (zapłać w swoim podtrzymaniu albo poświęć)',
  fabricate: 'fabricate (liczniki +1/+1 albo tokeny Servo)',
  haste: 'pośpiech', flying: 'latanie', trample: 'zadeptywanie', reach: 'zasięg',
  vigilance: 'czujność', menace: 'postrach', lifelink: 'więź życia',
  deathtouch: 'dotyk śmierci', first_strike: 'pierwsze uderzenie',
  double_strike: 'podwójne uderzenie', hexproof: 'hexproof', indestructible: 'niezniszczalność',
  defender: 'obrońca', flash: 'flash', infect: 'infect', persist: 'persist',
  saddled: 'osiodłanie', exalted: 'egzaltacja',
  // M179/A2 (strażnik kompletności): każdy grantowalny keyword katalogu ma
  // etykietę logu — intimidate brakowało (Predator's Gambit, warunkowy).
  intimidate: 'zastraszenie',
});

/**
 * M101/C (zgłoszenie właściciela 2026-08-15): komunikaty o CZŁOWIEKU muszą być
 * w 2. osobie — „Dobierasz: Idyllic Grange", nie „Ty dobiera: Idyllic Grange".
 *
 * Root cause: wszystkie ~124 opisy w `describeGameEvent` powstają wzorcem
 * `${whoN(playerId)} <czasownik w 3. osobie>`, bo jeden szablon obsługuje
 * obu graczy. Dla przeciwnika 3. osoba jest poprawna („Nieprzyjaciel dobiera"),
 * dla gracza — nie. Zamiast rozsypywać warunek po 124 gałęziach `switch`,
 * odmieniamy w JEDNYM miejscu: wyjście opisu przechodzi przez tę warstwę,
 * która dla podmiotu „Ty" stawia czasownik w 2. osobie i opuszcza podmiot
 * (po polsku zaimek jest wtedy zbędny).
 *
 * Mapa pokrywa czasowniki faktycznie używane w opisach; nieznany czasownik
 * zostawiamy nietknięty (lepiej stara forma niż zepsuty tekst), a test
 * `panel-odmiana-drugiej-osoby` pilnuje, żeby żaden nie umknął.
 */
const DRUGA_OSOBA = Object.freeze({
  aktywuje: 'aktywujesz', bierze: 'bierzesz', dobiera: 'dobierasz',
  // M180/Z3 (Żywy Tester): „Ty dostaje +1 licznik poison” — brakowało odmiany.
  dostaje: 'dostajesz',
  kieruje: 'kierujesz', kopiuje: 'kopiujesz', korzysta: 'korzystasz',
  kładzie: 'kładziesz', kończy: 'kończysz', mieli: 'mielisz',
  dzieli: 'dzielisz', manifestuje: 'manifestujesz',
  // Batch 77/E3 (Aim for the Head): „X wygnuje z ręki <karta>".
  wygnuje: 'wygnujesz',
  // Fix A/Twiddle: log decyzji may czaru.
  decyduje: 'decydujesz', stosuje: 'stosujesz',
  mulliganuje: 'mulliganujesz', może: 'możesz', musi: 'musisz', niszczy: 'niszczysz',
  obejmuje: 'obejmujesz', odkłada: 'odkładasz', odpala: 'odpalasz', odrzuca: 'odrzucasz',
  odsłania: 'odsłaniasz', ogląda: 'oglądasz', otrzymuje: 'otrzymujesz',
  // Etap 2D (Mirelurk Queen): „Ty traci N liczników radiacji” — brakowało odmiany.
  traci: 'tracisz',
  patrzy: 'patrzysz', plotuje: 'plotujesz', poddaje: 'poddajesz',
  poświęca: 'poświęcasz', przegrywa: 'przegrywasz', przeszukuje: 'przeszukujesz',
  przygotowuje: 'przygotowujesz', płaci: 'płacisz', rezygnuje: 'rezygnujesz',
  // M355 (Crumb and Get It): „przy rzucie czaru obiecujesz dar przeciwnikowi".
  obiecuje: 'obiecujesz',
  // Batch60 (Revealing Wind): pusty podgląd („X rozgląda się… — nie ma na co patrzeć").
  rozgląda: 'rozglądasz',
  rozdziela: 'rozdzielasz', rozstrzyga: 'rozstrzygasz', rzuca: 'rzucasz',
  szuka: 'szukasz', tworzy: 'tworzysz', układa: 'układasz', używa: 'używasz',
  // Batch 59 (Memory's Journey): „ty tasuje bibliotekę" → „tasujesz".
  tasuje: 'tasujesz',
  wskazuje: 'wskazujesz', wybiera: 'wybierasz', wygrywa: 'wygrywasz',
  wykonuje: 'wykonujesz', wygania: 'wyganiasz', przestawia: 'przestawiasz',
  ustala: 'ustalasz',
  wzmacnia: 'wzmacniasz', zagłębia: 'zagłębiasz', zagrywa: 'zagrywasz',
  zatrzymuje: 'zatrzymujesz', zawiesza: 'zawieszasz', zdejmuje: 'zdejmujesz',
  zdobywa: 'zdobywasz', znajduje: 'znajdujesz', zostawia: 'zostawiasz',
  // Batch 49 (Time to Feed): „…gdy zginie w tej turze, Ty zyska 3 życia”.
  zyska: 'zyskasz',
  zwiększa: 'zwiększasz',
});

const wielkaLitera = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Odmienia zdania o graczu na 2. osobę (patrz DRUGA_OSOBA). */
export function odmienNaDrugaOsobe(text, humanName = PLAYER_NAMES[HUMAN_ID]) {
  if (typeof text !== 'string' || !text.includes(humanName)) return text;
  const wzorzec = new RegExp(`(^|[^\\p{L}])${humanName} (nie )?(\\p{L}+)`, 'u');
  let odmienionoPodmiot = false;
  const poPierwszym = text.replace(wzorzec, (dopasowanie, przed, negacja, czasownik) => {
    const odmieniony = DRUGA_OSOBA[czasownik];
    if (!odmieniony) return dopasowanie;
    odmienionoPodmiot = true;
    // Podmiot znika; jeśli zdanie zaczynało się od „Ty", czasownik (albo
    // „nie") przejmuje wielką literę.
    const naPoczatku = przed === '';
    const reszta = negacja ? `${negacja}${odmieniony}` : odmieniony;
    return `${przed}${naPoczatku ? wielkaLitera(reszta) : reszta}`;
  });
  if (!odmienionoPodmiot) return poPierwszym;
  // Stage D (pętla jakości 2026-10-13): jeśli podmiotem zdania jest gracz
  // („Ty wskazuje … albo poświęca źródło", „Ty rezygnuje z szukania i tasuje
  // bibliotekę"), odmieniamy też współrzędne orzeczenia po spójniku („i", „albo").
  return poPierwszym.replace(/\b(i|albo) (nie )?(\p{L}+)/gu, (m, spojnik, neg, cz) => {
    const odm = DRUGA_OSOBA[cz];
    return odm ? `${spojnik} ${neg ?? ''}${odm}` : m;
  });
}

/**
 * M176 (uwaga właściciela 2026-08-22): sekcja „Przebieg tur (dla AI)” ma
 * opisywać OBU graczy w 3. osobie („Czarodziejka zagrywa…”, „Nieprzyjaciel
 * zagrywa…”) — opcja `drugaOsoba: false` wyłącza odmianę zdań o człowieku
 * (główny log stołu zostaje w 2. osobie — M101/C bez zmian).
 */
/**
 * M199 (zlecenie właściciela 2026-08-23): tryb PEŁNEGO Fog of War dla sekcji
 * „Przebieg tur (dla AI)". Zapis dla modelu ma być tym, co widziałby
 * obserwator przy stole — więc informacja ukryta gracza (dobrana karta,
 * tożsamość własnego morpha, karty oglądane przy scry/mulliganie) jest
 * maskowana TAK SAMO jak informacja bota.
 *
 * Realizacja: zamiast dopisywać `if (fogOfWar)` w ~13 rozsianych gałęziach
 * (klasa L41 — kopie tej samej reguły rozjeżdżają się), podmieniamy JEDEN
 * punkt decyzyjny. Wszystkie te gałęzie pytają „czy to gracz-człowiek?"
 * przez `playerId === HUMAN_ID`; w trybie FoW ta odpowiedź brzmi „nie"
 * dla obu stron, bo obserwator nie zna kart żadnego z graczy.
 *
 * `fogOfWar` NIE dotyczy głównego logu stołu ani modala „Rozgrywka" —
 * tam gracz widzi swoje karty i tak ma zostać (decyzja właściciela).
 */
export function describeGameEvent(e, helpers, names = PLAYER_NAMES, { drugaOsoba = true, fogOfWar = false } = {}) {
  const opis = describeGameEventRaw(e, helpers, names, { drugaOsoba, fogOfWar });
  if (typeof opis !== 'string') return opis;
  return drugaOsoba ? odmienNaDrugaOsobe(opis, names[HUMAN_ID]) : opis;
}

function describeGameEventRaw(e, helpers, names = PLAYER_NAMES, { drugaOsoba = true, fogOfWar = false } = {}) {
  const { nameOf, nameOfObject } = helpers;
  // Rozpoznanie „cel to gracz" — sesja przekazuje isPlayer (lookup state),
  // a testy mogą polegać na mapie imion (oba stołowe słowniki mapują p1/p2).
  const isPlayer = helpers.isPlayer ?? ((id) => names[id] != null);
  const whoN = (id) => names[id] ?? id;
  /** Biernik celu we „<kto> wskazuje <kogo>": „Ciebie" zamiast mianownika „Ty" w trybie 2. osoby. */
  const celWskazania = (targetId, actorId) => {
    if (!isPlayer(targetId)) return nameOfObject(targetId);
    if (targetId === actorId) return 'siebie';
    if (drugaOsoba && targetId === HUMAN_ID) return 'Ciebie';
    return whoN(targetId);
  };
  /**
   * M201/F: prefiks „<Nazwa karty>: ” z DANYCH zdarzenia. Mechaniki bywają
   * nazwane po pierwszej karcie, która je wprowadziła (springbloom, reveal
   * exile), a używa ich potem kilka kart — zaszyta nazwa w opisie kłamie
   * (ADR 0002 w warstwie prezentacji). Brak źródła = brak prefiksu.
   */
  const srcName = (ev) => {
    const cardId = ev?.cardId ?? ev?.sourceCardId ?? null;
    const label = cardId ? nameOf(cardId) : null;
    return label ? `${label}: ` : '';
  };
  /**
   * M199: „czy pokazać ukrytą kartę tego gracza?". Poza trybem FoW ujawniamy
   * karty człowieka (to jego własna wiedza — CR 400.2 pozwala mu patrzeć na
   * swoją rękę). W trybie FoW nikt nie jest uprzywilejowany: zapis dla AI
   * opisuje obie strony jak zewnętrzny obserwator.
   */
  const seesHiddenOf = (playerId) => !fogOfWar && playerId === HUMAN_ID;
  /**
   * M195/D (uwaga właściciela, Veiled Ascension): decyzję opcjonalną podejmuje
   * KONKRETNY gracz — kontroler karty. Komunikaty pisały stałe „(wybór
   * gracza)", więc gdy decydował bot, gracz czytał to jako WŁASNĄ decyzję
   * i czekał na przycisk, którego nie było. Nazywamy decydenta wprost
   * i w JEDNYM miejscu (L41: trzy kopie tej samej formuły rozjeżdżają się).
   */
  const decisionOwnerNote = (playerId) => `wybór opcjonalny: ${whoN(playerId)}`;
  // M100 (BUG A — zgłoszenie właściciela 2026-08-15; FoW, CR 708.2): fixy
  // M66/M74 („LKI cardId zamiast ?") nazywały po cardId nawet obiekty WCIĄŻ
  // leżące zakryte na stole („Nieprzyjaciel zagrywa Segmented Krotiq twarzą
  // w dół", „atakuje mnie zakryta kreatura Segmented Krotiq"). Pierwszeństwo
  // ma ŻYWY obiekt — face-down ⇒ „morph"; LKI cardId wolno użyć dopiero, gdy
  // obiekt zniknął ze stanu (zmiana strefy odsłania morpha — CR 708.8/708.9
  // — dlatego „Segmented Krotiq ginie" po śmierci jest poprawne).
  const objectOrLki = (objectId, cardId) => {
    if (objectId != null) {
      const live = nameOfObject(objectId);
      if (live !== '?') return live;
    }
    if (cardId != null) return nameOf(cardId);
    return '?';
  };
    switch (e.type) {
      // Zdarzenia techniczne/ulotne — zbyt gadatliwe dla logu stołu.
      case 'priority_passed':
      case 'mana_changed':
      case 'object_tapped':
      case 'object_untapped':
      case 'damage_marked':
      case 'game_created':
        return null;
      case 'object_moved': {
        if (e.sba === 'zero_loyalty') return `${nameOf(e.cardId ?? e.object?.cardId)}: zero lojalności — ${e.toZone === 'exile' ? 'wygnanie zamiast grobu' : 'trafia do grobu właściciela'}`;
        if (e.bounced) {
          const whoOwner = e.object?.controllerId ? whoN(e.object.controllerId) : 'właściciela';
          const where = e.toZone === 'library'
            ? (e.toBottom ? 'na spód biblioteki' : 'na wierzch biblioteki') : 'do ręki';
          return `${nameOf(e.object?.cardId)} wraca ${where} (${whoOwner})`;
        }
        // M103/D (zgłoszenie właściciela): wygnanie kart za koszt Escape było
        // w logu niewidzialne (zwykłe zmiany stref log celowo pomija, ale to
        // jest PŁATNOŚĆ KOSZTU — jak mana, która jest widoczna). Log nazywa
        // koszt, modal „Rozgrywka" pokazuje go jak dotąd (strefy).
        if (e.escape) {
          return `${nameOf(e.object?.cardId)} zostaje wygnane (koszt Escape)`;
        }
        // E7/E (zgłoszenie właściciela, Makeshift Mauler): dodatkowy koszt
        // rzucenia „wygnaj stwora z cmentarza" to PŁATNOŚĆ KOSZTU jak mana
        // (precedens M103/D) — log nazywa wygnaną kartę (strefy jawne,
        // CR 400.2), niezależnie od tego, kto rzuca czar. Dotąd gałąź zwracała
        // null: gracz nie wiedział ani ŻE coś wygnano, ani CO.
        if (e.additionalCost) {
          return `${nameOf(e.object?.cardId)} zostaje wygnane (dodatkowy koszt rzucenia)`;
        }
        // Uwaga W (zgłoszenie właściciela, Sultai Scavenger): wygnanie kart
        // za Delve (CR 702.66) to PŁATNOŚĆ KOSZTU jak mana (precedens M103/D,
        // E7/E) — log musi nazywać wygnaną kartę, inaczej gracz nie wie, ile
        // kart bot wybrał (0, 1 czy 2). Dotąd gałąź zwracała null: informacja
        // była tylko w modalu „Rozgrywka" (pytanie o wybór), nie w wyniku.
        if (e.delve) {
          return `${nameOf(e.object?.cardId)} zostaje wygnane (koszt Delve)`;
        }
        // Batch 77/E3 (Aim for the Head): „Target opponent exiles two cards
        // from their hand" — wygnane karty są jawne (CR 406.3), więc log je
        // nazywa; bez tego gracz widziałby tylko malejącą rękę przeciwnika.
        if (e.exiledFromHand) {
          const source = e.sourceCardId ? ` (${nameOf(e.sourceCardId)})` : '';
          return `${whoN(e.playerId)} wygnuje z ręki ${nameOf(e.object?.cardId)}${source}`;
        }
        return null;
      }
      // M202/odznaka #3 (CR 616.1): wybór efektu zastępczego — gracz musi
      // wiedzieć, że decyduje (i co wybrał), bo inaczej zniknięcie tarczy albo
      // tapnięcie stwora wyglądałoby na efekt cudzego czaru.
      case 'umbra_armor_applied':
        return `Umbra armor chroni ${nameOf(e.cardId)}: usuwa obrażenia; zamiast gospodarza niszczona jest aura ${nameOfObject(e.auraId)}`;
      case 'replacement_choice_required':
        return `${nameOfObject(e.objectId)}: wybierz efekt zastępujący zniszczenie — wybiera ${whoN(e.playerId)}`;
      case 'replacement_choice_resolved':
        return `${whoN(e.playerId)} wybiera ${e.choice?.startsWith('umbra:') ? 'umbra armor' : e.choice === 'shield' ? 'zdjęcie licznika tarczy' : 'regenerację'} dla ${nameOfObject(e.objectId)}`;
      case 'command_rejected': return `Odrzucono: ${e.reason ?? 'nielegalna komenda'}`;
      // M201 (znalezisko #1, CR 506.4c): permanent przestał być stworem i
      // wypadł z walki — gracz musi wiedzieć, dlaczego atak zniknął.
      case 'permanent_removed_from_combat':
        return e.reason === 'controller_changed'
          ? `${nameOfObject(e.objectId)} zmienia kontrolera i wychodzi z walki (CR 506.4)`
          : `${nameOfObject(e.objectId)} przestaje być stworem i wychodzi z walki`;
      case 'cant_block_granted': return `${nameOfObject(e.objectId)} nie może blokować do końca tury`;
      // M200/L: ograniczenie TUREWCZE (Ruthless Invasion) — jedno zdarzenie
      // zamiast N per-stworowych; opis nazywa wyjątek typu.
      case 'turn_cant_block': {
        const except = (e.exceptTypes ?? []).map((t) => t.charAt(0).toLowerCase() + t.slice(1));
        return except.length
          ? `Stwory, które nie są: ${except.join(' lub ')}, nie mogą blokować do końca tury`
          : 'Wszystkie stwory nie mogą blokować do końca tury';
      }
      case 'spell_countered': return `${nameOf(e.cardId)} zostaje skontrowany${e.counteredByCardId ? ` (${nameOf(e.counteredByCardId)})` : (e.counteredBy ? ` (${nameOfObject(e.counteredBy)})` : '')}`;
      // Źródło jest publiczne (czar na stosie lub permanent); starsze zdarzenia
      // bez cardId zachowują dotychczasowy opis. Champion to wygnanie, nie ofiara.
      case 'sacrifice_choice_required': return `${srcName(e)}${e.champion
        ? `${whoN(e.playerId)} wybiera wygnanie innego permanenta albo rezygnację (champion)`
        // Batch 77/E4 (Time Wipe): wybór stwora wracającego na rękę.
        : e.moveTo === 'hand'
        ? `${whoN(e.playerId)} wskazuje własnego stwora, który wraca na rękę właściciela`
        : e.sacrificeUnless
        ? `${whoN(e.playerId)} wskazuje permanent do poświęcenia albo poświęca źródło`
        : `${whoN(e.playerId)} wskazuje stwora do poświęcenia`}`;
      // Batch 53 (Glorifier of Suffering): opcjonalne poświęcenie innego
      // stwora/artefaktu + refleks „when you do".
      case 'reflexive_sacrifice_required':
        return `${whoN(e.playerId)} może poświęcić innego stwora lub artefakt (refleks „when you do")`;
      case 'reflexive_sacrifice_resolved':
        return e.sacrificed
          ? `${whoN(e.playerId)} poświęca inny permanent i odpala refleks`
          : `${whoN(e.playerId)} rezygnuje z poświęcenia (brak refleksu)`;
      case 'reflexive_sacrifice':
        return `${nameOfObject(e.sourceId)} — refleks po poświęceniu ${nameOfObject(e.sacrificedId)}`;
      case 'reflexive_discard':
        return `${nameOfObject(e.sourceId)} — refleks po odrzucie („when you discard this way")`;
      case 'reflexive_search':
        return `${nameOfObject(e.sourceId)} — refleks po przeszukaniu biblioteki („when you search your library this way")`;
      case 'food_choice_required': return `${whoN(e.playerId)} rozstrzyga: poświęcić Food na +3 życia?`;
      case 'food_choice_resolved': return e.auto
        ? null
        : (e.sacrificed
          ? `${whoN(e.playerId)} poświęca Food i zdobywa 3 życia`
          : `${whoN(e.playerId)} nie poświęca Food`);
      case 'amass_choice_required': return `${whoN(e.playerId)} rozstrzyga: która Armia dostaje ${e.amount}/+${e.amount}?`;
      case 'amass_choice_resolved': return `${whoN(e.playerId)} wzmacnia Armię o ${e.amount} (amass)`;
      case 'discover_started': {
        const hits = e.foundCardId ? ` — trafiono ${nameOf(e.foundCardId)}` : '';
        return `${whoN(e.playerId)} wykonuje discover (${e.amount})${hits}`;
      }
      // I (zgłoszenie właściciela 2026-09-20): brak trafienia w discover było
      // w logu CICHE (null) — gracz widział tylko odsłaniane karty i nie
      // wiedział, że biblioteka się wyczerpała ani że karty wróciły na spód
      // w losowej kolejności (CR 701.57). Teraz oba przypadki mają pełny wpis.
      case 'discover_resolved': {
        const naSpod = e.bottomCount > 0
          ? `odsłonięte karty (${e.bottomCount}) na spód biblioteki w losowej kolejności`
          : 'biblioteka bez zmian';
        if (e.foundCardId) {
          return `${nameOf(e.foundCardId)} — discover${e.castFree ? ' (rzut za darmo)' : ''}; ${naSpod}`;
        }
        // Uwaga właściciela 2026-09-25b (Żywy Tester, detektor językowy): forma
        // „przejrzano 4 kart" — liczebnik wymaga odmiany (`polishPluralCount`).
        const przejrzane = e.revealedCardIds?.length ?? e.bottomCount ?? 0;
        const powod = e.libraryExhausted
          ? `biblioteka się wyczerpała (przejrzano ${przejrzane} ${polishPluralCount(przejrzane, 'kartę', 'karty', 'kart')})`
          : `brak karty o mana value ≤ ${e.amount}`;
        return `${whoN(e.playerId)} nie znajduje karty dla discover (${e.amount}) — ${powod}; ${naSpod}`;
      }
      case 'explore_choice_required': return `${whoN(e.playerId)} rozstrzyga explore — ${nameOf(e.cardId)} na wierzchu biblioteki`;
      case 'explore_resolved': {
        if (e.isLand) return `Explore: ${nameOf(e.foundCardId)} trafia do ręki`;
        if (e.putInGraveyard) return `Explore: ${nameOf(e.foundCardId)} trafia do grobu (+1/+1 na stworze)`;
        if (e.found === false) return 'Explore: biblioteka pusta — nic nie odsłonięto, +1/+1 na stworze (CR 701.44a)';
        return `Explore: ${nameOf(e.foundCardId)} zostaje na wierzchu (+1/+1 na stworze)`;
      }
      case 'craft_exile_required': return `${whoN(e.playerId)} wybiera karty do craftu (${nameOfObject(e.sourceId)})`;
      case 'step_advanced': return `— ${e.phase}/${e.step} —`;
      case 'turn_started': return `Tura gracza ${whoN(e.playerId)}`;
      case 'card_drawn': {
        if (e.object?.cardId && seesHiddenOf(e.playerId)) {
          return `${whoN(e.playerId)} dobiera: ${nameOf(e.object.cardId)}`;
        }
        if (e.object?.cardId && e.playerId === BOT_ID) {
          // FoW: nie pokazujemy nazwy dobranej karty przeciwnika
          return `${whoN(e.playerId)} dobiera kartę`;
        }
        return `${whoN(e.playerId)} dobiera kartę`;
      }
      // Batch 77/E6: zagranie tyłem karty modalnej (CR 712.9) — log nazywa obie twarze.
      case 'land_played': return `${whoN(e.playerId)} zagrywa ${nameOf(e.object?.cardId)}${e.modalBack && e.frontCardId ? ` (tył karty ${nameOf(e.frontCardId)})` : ''}${e.entersTapped ? ' (wchodzi tapnięty)' : ''}`;
      case 'mana_produced': return `${whoN(e.playerId)} przygotowuje manę (${nameOfObject(e.source)})`;
      case 'permanent_cast': {
        // M100 (BUG A): face-down rzut PRZECIWNIKA jest bezimienny (CR 708.2)
        // — własny morph znamy (rzucający widzi swoją kartę, CR 708.5).
        if (e.faceDown) {
          // M127: etykieta z jednego źródła (FACE_DOWN_LABEL) — pisownia
          // mechaniki jest wspólna dla logu, kafli i wizardów.
          const shown = seesHiddenOf(e.playerId) ? nameOf(e.object?.cardId) : FACE_DOWN_LABEL;
          return `${whoN(e.playerId)} zagrywa ${shown} twarzą w dół (2/2)`;
        }
        // Phyrexian mana (Batch 11): symbole {W/P} opłacone maną albo 2 życiem.
        const paidWithLife = e.phyrexianPaidWithLife ?? 0;
        const phyrexian = e.phyrexianSymbols
          ? ` — phyrexian: ${paidWithLife > 0 ? `${paidWithLife}× po 2 życia` : 'za manę'}`
          : '';
        // H (zgłoszenie z testów 2026-09-22, Kor Sanctifiers): „Wchodzi Kicked.
        // Nie ma informacji o tym, że zapłacono Kick ani w Rozgrywka, ani
        // w logu.” Zdarzenie NIOSŁO `kicked` (dla triggerów „if it was
        // kicked"), ale opis go nie czytał — fakt opłacenia dodatkowego kosztu
        // znikał z relacji, choć zmienia skutek karty (ETB niszczy permanent).
        // Ta sama fraza w obu gałęziach rzutu (L41: jedno brzmienie).
        const extraCost = paidExtraCostSuffix(e) + alternativeCostSuffix(e);
        // PMSSB-48/A (2026-10-03i): Warp rzut — log wyraźnie mówi, że stwór
        // wchodzi za Warp (będzie wygnany na EOT, analogicznie jak Suspend).
        // Fraza w nawiasie, by nie rozbijać gramatyki zdania, spójnie z
        // formatem innych suffixów (extraCost/phrexian).
        const warpSuffix = e.warped ? ' (za Warp)' : '';
        // Batch 70 PMSSB-79: X w koszcie PERMANENTU (Magma Pummeler, CR 107.3a)
        // — ta sama fraza co `spell_cast` i `ability_activated` (L41). Bez niej
        // relacja milczała o tym, ile many poszło w X i jak duży stwór wszedł.
        const xPart = e.xValue != null ? ` (X=${e.xValue})` : '';
        return `${whoN(e.playerId)} zagrywa ${nameOf(e.object?.cardId)}${extraCost}${phyrexian}${warpSuffix}${xPart}`;
      }
      case 'spell_cast': {
        // M73d (C): cel-gracz (Inspiration/Sweet Oblivion) — imię zamiast „?"
        // (nameOfObject helpersów nie zna graczy; audyt żywym testerem).
        // Diament (2026-08-11): cele niosą LKI (targetCardIds) — cel, który
        // zniknął z state.objects (token/śmierć), nie wyświetla się jako „?"
        // (audyt: „Bone Splinters → cel: ?"). Gracze (bez cardId) po imieniu.
        // M186/Z2 (Assert Perfection): pozycja „up to one target" bez celu
        // to null — pomijamy w opisie zamiast pokazywać „?".
        const targets = (e.targets ?? []).map((id, i) => {
          if (id == null) return null;
          if (isPlayer(id)) return whoN(id);
          // M100 (BUG A): LKI dopiero, gdy cel zniknął ze stanu (objectOrLki).
          return objectOrLki(id, e.targetCardIds?.[i]);
        }).filter(Boolean).join(', ');
        const plotted = e.plotted ? ' z exile po plot' : '';
        const cleaved = e.cleaved ? ' z kosztem Cleave' : '';
        const adventure = e.adventure ? ' (przygoda)' : '';
        // M91 (uwaga D): czar modalny („Choose one" — Ruinous Rampage) bez
        // nazwy trybu był w logu bezużyteczny: gracz nie wiedział, czy dostanie
        // 3 obrażenia, czy straci artefakty.
        const mode = e.modeName ? ` — tryb: ${e.modeName}` : '';
        // Phyrexian mana (CR 118.9) — jak gałąź permanent_cast.
        const paidWithLife = e.phyrexianPaidWithLife ?? 0;
        const phyrexian = e.phyrexianSymbols
          ? ` — phyrexian: ${paidWithLife > 0 ? `${paidWithLife}× po 2 życia` : 'za manę'}`
          : '';
        // Uwaga B1 właściciela z testów (2026-09-18): gracz musi widzieć, za
        // ile X rzucono czar („mogę to sobie tylko zgadywać po ilości
        // tapowanych lądów”). Zdarzenie niesie xValue (castXCostSpell /
        // castFireball) — log, warstwa „Rozgrywka” i modal „Ruch bota” mają
        // to jedno źródło brzmienia (L41). Wzór: ability_activated niżej.
        const xPart = e.xValue != null ? ` (X=${e.xValue})` : '';
        // H (2026-09-22): kicker/offspring także na ścieżce czarów (L41 —
        // jedno brzmienie co `permanent_cast`).
        const extraCost = paidExtraCostSuffix(e) + alternativeCostSuffix(e);
        return `${whoN(e.playerId)} rzuca ${nameOf(e.cardId)}${mode}${plotted}${cleaved}${adventure}${extraCost}${phyrexian}${xPart}${targets ? ` → cel: ${targets}` : ''}`;
      }
      case 'spell_resolved': {
        // M102/U6 (CR 708.2): zakryty permanent PRZECIWNIKA zostaje bezimienny
        // — inaczej log zdradzał kartę tuż pod zamaskowanym „morph wchodzi na
        // pole bitwy". Własny morph nazywamy (kontroler zna kartę — CR 708.5),
        // dokładnie jak w gałęzi `permanent_cast`.
        if (e.faceDown) {
          const own = seesHiddenOf(e.controllerId);
          const shown = own ? nameOf(e.cardId) : FACE_DOWN_LABEL;
          return `${shown} zostaje rozstrzygnięty (twarzą w dół)`;
        }
        // Uwaga M (tura 15, b): zwrot z buyback (CR 702.27a) to NIE clash —
        // osobny tekst; clash tylko gdy zdarzenie nie niesie returnedByBuyback.
        const buybackReturn = e.returnedByBuyback ? ' — buyback: czar wraca do ręki właściciela' : '';
        const clashReturn = e.returnToHand && !e.returnedByBuyback ? ' — wygrany clash zwraca czar do ręki właściciela' : '';
        const adventureReturn = e.adventure ? ' — przygoda rozstrzygnięta, karta czeka w exile (można rzucić stwora)' : '';
        // M91 (uwaga D): rozstrzygnięcie czaru modalnego nazywa wybrany tryb.
        const modeName = e.modeName ? ` — tryb: ${e.modeName}` : '';
        return `${nameOf(e.cardId)}${modeName} zostaje rozstrzygnięty${e.fizzled ? ' (cel nielegalny — bez efektu)' : ''}${buybackReturn}${clashReturn}${adventureReturn}`;
      }
      case 'aura_spell_cast': {
        const targets = (e.targets ?? []).map((id) => (isPlayer(id) ? whoN(id) : nameOfObject(id))).join(', ');
        // M100/E10 (P6 — Żywy Tester h08): „za koszt bestow" tylko dla
        // prawdziwego bestow (karta-stwór rzucona jako aura). Czysta aura —
        // także curse na gracza — to zwykły rzut („Curse of the Pierced
        // Heart za koszt bestow" było błędem).
        const asBestow = e.bestow ? ' za koszt bestow' : e.surgeCast ? ' za koszt surge' : '';
        return `${whoN(e.playerId)} rzuca ${nameOf(e.cardId)}${asBestow} → cel: ${targets}`;
      }
      case 'permanent_entered_battlefield': {
        // M100 (BUG A): zakryty permanent wchodzący na pole bitwy jest
        // bezimienny dla przeciwnika — „morph wchodzi na pole bitwy".
        const entered = objectOrLki(e.objectId, e.cardId);
        if (e.unattached) return `${entered} wchodzi na pole bitwy jako stwór (cel bestow nielegalny przy rozstrzygnięciu)`;
        return `${entered} wchodzi na pole bitwy`;
      }
      case 'object_attached': {
        // M73d/Gold: hostCardId niesie LKI — objectId hosta mógł się zmienić
        // przy re-equip/re-attach i nameOfObject(hostId) zwracał „?".
        const hostName = objectOrLki(e.hostId, e.hostCardId);
        if (e.via === 'equip') return `${nameOf(e.cardId)} wyposaża ${hostName}`;
        if (e.via === 'aura') return `${nameOf(e.cardId)} zaczarowuje ${hostName}`;
        // M102/U2: job select („stwórz token 1/1 Hero i przypnij ten
        // ekwipunek") to NIE bestow. Q-1 (Żywy Tester): living weapon też
        // wpadał w dawną gałąź domyślną i nazywał przypięcie Strandwalker
        // do Germ „bestow”. Mechanikę opisujemy po `via`, a nie po karcie;
        // nieznany wariant dostaje neutralny opis, nie fałszywe bestow.
        if (e.via === 'job_select') return `${nameOf(e.cardId)} wyposaża ${hostName} (job select)`;
        if (e.via === 'living_weapon') return `${nameOf(e.cardId)} wyposaża ${hostName} (living weapon)`;
        if (e.via === 'bestow') return `${nameOf(e.cardId)} zostaje załączony do ${hostName} (bestow)`;
        return `${nameOf(e.cardId)} zostaje załączony do ${hostName}`;
      }
      // Batch 77/E5 (CR 701.3d): „unattach" efektem — nie z braku gospodarza.
      case 'object_detached': if (e.via === 'unattach') return `${nameOf(e.cardId)} zostaje odczepiony i zostaje na polu bitwy`;
        return e.becameKind === 'creature'
        ? `${nameOf(e.cardId)} odłącza się i znów jest stworem`
        : `${nameOf(e.cardId)} odłącza się i zostaje na polu bitwy`;
      case 'stats_modified': {
        // M146 (audyt Żywym Testerem): zdarzenie niesie RÓŻNE warianty skutku
        // (lock_untap, skipsNextUntap, base PT, copy) — opis bez modyfikatorów
        // renderował „dostaje undefined/undefined". Każdy wariant ma własny,
        // czytelny komunikat (L6: zdarzenie musi nieść to, czego opis nie
        // odtworzy; L24: skutek bez sensownego opisu jest dla gracza szumem).
        if (e.untapLocked) {
          const src = e.sourceId ? nameOfObject(e.sourceId) : 'źródło';
          return `${nameOfObject(e.objectId)} nie odkręca się, dopóki ${src} jest na polu bitwy i tapnięte`;
        }
        if (e.skipsNextUntap) return `${nameOfObject(e.objectId)} nie odkręca się w następnym kroku odkręcania`;
        if (e.basePower != null || e.baseToughness != null) {
          return `${nameOfObject(e.objectId)} staje się ${e.basePower ?? '?'}/${e.baseToughness ?? '?'} do końca tury`;
        }
        if (e.copy) return `${nameOfObject(e.objectId)} kopiuje cechy celu`;
        const sign = (v) => (v >= 0 ? `+${v}` : `${v}`);
        return `${nameOfObject(e.objectId)} dostaje ${sign(e.powerModifier)}/${sign(e.toughnessModifier)}`;
      }
      // M106/Z1: masowy buff „do końca tury" — jedyny skutek takich czarów
      // (Hysterical Blindness, Turn the Tide, Angel of the Dawn, Jyoti).
      // Bez tego opisu gracz widział wyłącznie „czar zostaje rozstrzygnięty".
      case 'mass_stats_modified': {
        // Konwencja MtG: „creatures get -4/-0" (zero po ujemnej ma minus).
        const negative = (e.powerModifier ?? 0) < 0 || (e.toughnessModifier ?? 0) < 0;
        const sign = (v) => (v > 0 ? `+${v}` : v < 0 ? `${v}` : (negative ? '-0' : '+0'));
        const count = (e.objectIds ?? []).length;
        if (count === 0) return null;
        // B5 (audyt stołu 2026-09-09, G1/Marauder): fraza zależy od kontrolera
        // źródła (e.playerId), nie od stałej — buff rzucony przez wroga mówił
        // „twoje stwory" o JEGO stworach. Widz to zawsze człowiek.
        const mine = e.playerId == null || e.playerId === HUMAN_ID;
        const who = e.scope === 'opponents' ? (mine ? 'stwory Nieprzyjaciela' : 'twoje stwory')
          : e.scope === 'your_lands' ? (mine ? 'twoje stwory-lądy' : 'stwory-lądy Nieprzyjaciela')
          : e.scope === 'attacking' ? 'atakujące stwory'
          : (mine ? 'twoje stwory' : 'stwory Nieprzyjaciela');
        const stats = (e.powerModifier || e.toughnessModifier)
          ? `${sign(e.powerModifier)}/${sign(e.toughnessModifier)}` : null;
        const keywords = (e.keywords ?? []).map((k) => KEYWORD_EVENT_LABELS[k] ?? k).filter(Boolean);
        const parts = [stats, keywords.length ? keywords.join(', ') : null].filter(Boolean);
        const plural = polishPlural(count, 'stwór', 'stwory', 'stworów');
        return `${who} (${count} ${plural}): ${parts.join(' i ') || 'bez zmian'} do końca tury`;
      }
      case 'attackers_declared': {
        // M66 (C): cardIds niosą LKI — po SBA obiekt atakującego może nie
        // istnieć (nowe ID w grobie) i nameOfObject zwracał „?".
        const ids = e.attackerIds ?? [];
        const cards = e.attackerCardIds ?? [];
        const names = ids.map((id, i) => objectOrLki(id, cards[i]));
        return names.length ? `Atak: ${names.join(', ')}` : 'Brak ataku';
      }
      case 'blockers_declared': {
        // M66 (C): klucz przypisań to ATAKUJĄCY (wcześniej render mylił go
        // z blokerem); nazwy z mapy cards (LKI).
        const parts = Object.entries(e.assignments ?? {})
          .map(([attackerId, blockerIds]) => {
            const attackerName = objectOrLki(attackerId, e.cards?.[attackerId]);
            const blockers = blockerIds.map((id) => objectOrLki(id, e.cards?.[id]));
            const verb = blockers.length > 1 ? 'blokują' : 'blokuje';
            return `${polishList(blockers)} ${verb} ${attackerName}`;
          });
        return parts.length ? parts.join('; ') : 'Brak bloków';
      }
      case 'damage_dealt': {
        // M66 (C): cardIds niosą LKI — cel/source mógł umrzeć w SBA tego
        // samego rozstrzygnięcia (nameOfObject po starym ID dawał „?").
        const targetName = isPlayer(e.target)
          ? whoN(e.target)
          : objectOrLki(e.target, e.targetCardId);
        const sourceName = objectOrLki(e.source, e.sourceCardId);
        // M73d (E): 0 obrażeń to NIE zadane obrażenia (CR 615.6) — log nie
        // informuje „zadaje 0 obrażeń" (szum/mylące; audyt żywym testerem).
        if (e.amount <= 0) return null;
        return `${sourceName} zadaje ${dmgCount(e.amount)} (${targetName})`;
      }
      case 'damage_prevented': {
        const targetName = e.target != null && isPlayer(e.target)
          ? whoN(e.target)
          : objectOrLki(e.objectId, e.cardId);
        // Powód prewencji (audyt M84): protection / Inspire Awe / tarcza — żeby
        // gracz wiedział, DLACZEGO obrażenia nie doszły (nie tylko „zniwelowane").
        let reason = '';
        if (e.protection) reason = ' (ochrona przed kolorem)';
        else if (e.inspireAwe || e.combatFog) reason = ' (prewencja obrażeń bojowych)';
        else if (e.shield) reason = ' (tarcza prewencji)';
        // Batch 70 (Magma Pummeler, CR 615.1a): prewencja przez ZDJĘCIE
        // liczników. Bez tego wariantu log mówił tylko „zapobiegnięto", a gracz
        // nie wiedział, że stwór stracił liczniki (i że przez to mógł zginąć
        // w regule stanu) — widoczna zmiana stanu bez wpisu (L24).
        else if (e.counterRemoval) {
          reason = ` (prewencja — zdjęto ${e.countersRemoved ?? 0} `
            + `${polishPluralCount(e.countersRemoved ?? 0, 'licznik', 'liczniki', 'liczników')} ${e.counterName ?? '+1/+1'})`;
        } else reason = ' (prewencja)';
        return `Obrażenia (${e.amount}) do ${targetName} zapobiegnięte${reason}`;
      }
      case 'damage_fizzled': {
        // M133 (CR 608.2b): cel zniknął z pola bitwy, zanim zdolność/czar
        // się rozstrzygnął — obrażenia po prostu nie nastąpiły. Gracz musi
        // wiedzieć DLACZEGO nic się nie stało (L24: skutek bez wpisu w logu
        // wygląda jak zawieszona gra).
        const sourceName = objectOrLki(e.source, e.sourceCardId);
        return `${sourceName} — obrażenia przepadają: cel opuścił pole bitwy`;
      }
      case 'madness_ready_required':
        // M266/E (L100 pkt 4): koszt madness bywa KOLOROWY (Terminal Agony
        // {B}{R}, Revolutionist {3}{R}) — „{2}" opisywało cenę, której w grze
        // nie ma (dwie many bezbarwne nie zapłacą dwóch pipów).
        return `${nameOf(e.cardId)} — odrzucona z madness: możesz rzucić za ${costSymbols(e.cost, e.costColors) || '?'} albo przełożyć do cmentarza`;
      case 'madness_declined':
        return `${nameOf(e.cardId)} — madness odrzucona, karta do cmentarza`;
      case 'exile_cast_required':
        return `${whoN(e.playerId)} wygania wierzch biblioteki ${nameOf(e.cardId)} — rzucić teraz czy stworzyć Skarb?`;
      case 'exile_cast_resolved':
        if (e.declined) return `${nameOf(e.cardId ?? e.objectId)} zostaje w wygnaniu — ${whoN(e.playerId)} tworzy token Skarb`;
        return `${nameOf(e.cardId ?? e.objectId)} — rzucona z wygnania`;
      case 'reveal_choice_required':
        return `możesz ujawnić kartę (${e.subtype ?? '?'}) z ręki — ${e.amount ?? 2} obrażenia przeciwnika`;
      case 'reveal_choice_resolved':
        return e.cardId != null ? `ujawnia kartę — ${e.amount ?? 2} obrażenia przeciwnika` : 'nie ujawnia karty';
      case 'spell_discount_armed':
        return `następny czar (${e.subtype ?? 'dowolny'}) w tej turze tańszy o {${e.amount ?? 2}}`;
      case 'regeneration_shield_added': return `${nameOf(e.cardId)} — tarcza regeneracji (następne zniszczenie w tej turze)`;
      case 'permanent_regenerated': return `${nameOf(e.cardId)} zostaje zregenerowany — odkręcony, bez obrażeń`;
      case 'damage_shield_created': {
        const targetName = isPlayer(e.target)
          ? whoN(e.target) : nameOfObject(e.target);
        return `${nameOf(e.cardId)}: tarcza chroni ${targetName} przed ${e.remaining} kolejnymi obrażeniami`;
      }
      case 'permanent_animation_ended': return `${nameOfObject(e.objectId)} przestaje być stworzeniem (animacja źródła dobiegła końca)`;
      case 'damage_prevention_started': {
        // Batch60 (Revealing Wind): zwykła mgła nie ma „chronionych
        // obiektów" — niweluje WSZYSTKIE obrażenia bojowe.
        if (e.combatFog) return `${nameOf(e.cardId)}: mgła bojowa — obrażenia bojowe będą niwelowane do końca tury`;
        return `${nameOf(e.cardId)}: obrażenia zadawane ${e.filterDescription ?? 'chronionym obiektom'} będą niwelowane do końca tury`;
      }
      // Batch60 (Revealing Wind): „you may look at…" — log mówi TYLKO, że
      // gracz obejrzał zakryte stwory (podgląd jest prywatny).
      // Nazwy kart poznał wyłącznie rzucający (pamięć faceDownKnownBy).
      case 'facedown_looked_at': {
        const count = (e.objectIds ?? []).length;
        if (count === 0) return `${whoN(e.playerId)} rozgląda się za zakrytymi stworami w walce — nie ma na co patrzeć`;
        return `${whoN(e.playerId)} ogląda zakryte stwory w walce (${nameOf(e.cardId)})`;
      }
      case 'creature_destroyed': {
        // A/D (2026-08-11): w momencie rozstrzygnięcia walki obiekt ma NOWE id
        // w grobie (moveObjectDirectly), więc nameOfObject(fromId) zwracał „?".
        // Nazwa jedzie z cardId zdarzenia (jak permanent_destroyed w M70).
        const name = e.cardId ? nameOf(e.cardId) : nameOfObject(e.fromId);
        return `${name} ginie`;
      }
      case 'life_changed': return `${whoN(e.playerId)}: życie ${e.before} → ${e.after}`;
      case 'poison_counters_added': return `${whoN(e.playerId)} otrzymuje znaki trucizny (+${e.amount}, łącznie: ${e.after})`;
      // Batch 56 (energia, CR 122.1): zdarzenia mają pełne zdanie PL (L24) —
      // licznik gracza bez opisu byłby dla gracza niewidzialny.
      case 'energy_counters_added': return `${whoN(e.playerId)} otrzymuje {E}×${e.amount} energii (łącznie: ${e.after})`;
      case 'energy_counters_paid': return `${whoN(e.playerId)} płaci {E}×${e.amount} energii (zostaje: ${e.after})`;
      case 'rad_counters_added': return `${whoN(e.playerId)} otrzymuje ${e.amount} ${polishPlural(e.amount, 'licznik', 'liczniki', 'liczników')} radiacji (łącznie: ${e.after})`;
      case 'rad_counters_removed': return `${whoN(e.playerId)} traci ${e.amount} ${polishPlural(e.amount, 'licznik', 'liczniki', 'liczników')} radiacji (zostaje: ${e.after})`;
      case 'permanent_animated': {
        const duration = e.linkedTo ? ' (dopóki źródło jest na polu bitwy)' : ' do końca tury';
        return `${nameOfObject(e.objectId)} staje się stworzeniem ${e.power}/${e.toughness}${duration}`;
      }
      case 'player_lost': {
        const reasons = LOSS_REASON_LABELS;
        // CR 104.4b: gdy wszyscy gracze przegrywają jednocześnie, partia kończy
        // się REMISEM — bez tego log mówił tylko „przegrywa", a gracz nie
        // wiedział, że nikt nie wygrał.
        const draw = e.draw ? ' — partia kończy się REMISEM' : '';
        return `${whoN(e.playerId)} przegrywa (${reasons[e.reason] ?? e.reason})${draw}`;
      }
      case 'player_conceded': return `${whoN(e.playerId)} poddaje partię`;
      case 'ability_activated': {
        if (e.attackerId) return `${whoN(e.playerId)} używa Ninjutsu (${nameOfObject(e.objectId)} wchodzi zamiast ${nameOfObject(e.attackerId)})`;
        if (e.cycling) return `${whoN(e.playerId)} aktywuje cycling: ${nameOf(e.cardId)}`;
        // M158/A (zgłoszenie właściciela): odkrycie morph MUSI nazywać
        // zdolność — „aktywuje zdolność: Woolly Loxodon" nie mówiło, CO się
        // dzieje (sąsiednia linia opisuje obrót, ta — decyzję aktywacji).
        if (e.keyword === 'morph' || e.keyword === 'megamorph') {
          const name = e.keyword === 'morph' ? 'Morph' : 'Megamorph';
          return `${whoN(e.playerId)} aktywuje ${name}: ${e.cardId ? nameOf(e.cardId) : nameOfObject(e.objectId)} — odkrycie karty za koszt ${name.toLowerCase()}`;
        }
        // M255/B1 (pętla jakości, Skinbrand Goblin): bloodrush to NAZWANA
        // mechanika (CR 207.2c — ability word: brak własnego wpisu w CR) — koszt
        // to odrzucenie karty z ręki, a celem
        // jest atakujący stwór. Goły „aktywuje zdolność: Skinbrand Goblin —
        // zmiana statystyk celu” nie mówił, co się właściwie stało (wzorzec
        // M158/A dla Morph: log nazywa mechanikę, nie tylko źródło).
        if (e.bloodrush) {
          const targetsBloodrush = (e.targets ?? []).map((id) => nameOfObject(id)).join(', ');
          return `${whoN(e.playerId)} używa bloodrush: ${e.cardId ? nameOf(e.cardId) : nameOfObject(e.objectId)} — odrzuca tę kartę z ręki${targetsBloodrush ? ` → cel: ${targetsBloodrush}` : ''}`;
        }
        if (e.keyword === 'equip') {
          const targets = (e.targets ?? []).map((id) => nameOfObject(id)).join(', ');
          // M100/E13 (zgłoszenie A): „wyposaża: X → Y" wyglądało jak SKUTEK,
          // a to dopiero intencja (zdolność na stosie) — skutek opisuje linia
          // object_attached. Nazwa zdolności (Equip) usuwa też niejasność
          // „co się rozstrzyga".
          return `${whoN(e.playerId)} aktywuje Equip: ${nameOfObject(e.objectId)} → cel: ${targets}`;
        }
        const targets = (e.targets ?? []).map((id) => nameOfObject(id)).join(', ');
        const xPart = e.xValue != null ? ` (X=${e.xValue})` : '';
        // Crew (CR 702.122): tapnięte stwory w logu.
        const crewPart = (e.crewCreatureIds ?? []).length
          ? ` — załoga: ${e.crewCreatureIds.map((id) => nameOfObject(id)).join(', ')}`
          : '';
        // Źródło mogło zniknąć w koszcie (Sacrifice this) — nazwa jedzie
        // wtedy z e.cardId, nie z lookupu po id obiektu (naprawione „?\" w logu).
        const sourceName = e.cardId ? nameOf(e.cardId) : nameOfObject(e.objectId);
        // M175/A1 (uwaga właściciela, Death-Hood Cobra): grant keywordów
        // nazywa KONKRET — „nadanie do końca tury: zasięg” zamiast ogólnika
        // „nadanie słów kluczowych do końca tury” (zdarzenie niesie
        // `grantKeywords` z silnika).
        const desc = (e.effectTypes ?? [])
          .map((type) => {
            if (type === 'grant_keywords_until_end_of_turn' && e.grantKeywords?.length) {
              const named = e.grantKeywords.map((k) => KEYWORD_EVENT_LABELS[k] ?? k).join(', ');
              return `nadanie do końca tury: ${named}`;
            }
            // M193/A1: gdy zdarzenie niesie KOLORY many, pełny opis produkcji
            // („dodanie 1 many niebieskiej lub czarnej do puli") powstaje niżej.
            // Bez tego wyjątku log sklejał dwa opisy tego samego efektu:
            // „… — dodanie many do puli — dodanie 1 many niebieskiej …".
            if (type === 'add_mana' && e.manaColors?.length) return null;
            return ABILITY_EFFECT_LABELS[type];
          })
          .filter(Boolean)
          .join(', ');
        // M150/C2: zdolność dodająca manę (Jeskai Devotee „{1}: Add {U}, {R},
        // or {W}\") loguje też, JAKĄ manę produkuje — „dodanie many do puli
        // ({U}, {R}, {W})” zamiast milczeć o kolorze (uwaga właściciela).
        // M190/A2 (uwaga właściciela, Heap Gate): lista PIĘCIU symboli
        // („{W}, {U}, {B}, {R}, {G}") czytała się jak pięć dodanych many,
        // a zdolność daje JEDNĄ manę dowolnego koloru. Pięć kolorów w
        // deskryptorze = „dowolny kolor" (CR 106.6) — mówimy to wprost;
        // konkretny zestaw (Jeskai Devotee: {U}/{R}/{W}) nadal wymieniamy.
        // M193/A1 (uwaga właściciela, Dismal Backwater): także KONKRETNE
        // kolory nazywamy po polsku — „dodanie 1 many niebieskiej lub czarnej
        // do puli" zamiast „dodanie many do puli ({U}, {B})". Symbole to
        // żargon; gracz czyta zdanie. Opis liczby+koloru bierzemy z tego
        // samego miejsca co panel (L41), więc obie warstwy nie mogą się
        // rozjechać.
        const manaLabel = (e.manaColors?.length)
          ? manaProducedLabel(e.manaAmount ?? 1, e.manaColors)
          : '';
        const manaPart = manaLabel && desc ? `, ${manaLabel}` : '';
        // M153/A1: Station — nazwa tapowanego INNEGO stwora (koszt
        // tapOtherCreature), albo Morph, gdy zakryty (CR 708.2).
        const stationPart = e.stationTappedCreatureId
          ? ` (tapuje: ${nameOfObject(e.stationTappedCreatureId)})`
          : '';
        const effectDesc = desc || manaLabel;
        return `${whoN(e.playerId)} aktywuje zdolność: ${sourceName}${effectDesc ? ` — ${effectDesc}` : ''}${manaPart}${xPart}${targets ? ` → cel: ${targets}` : ''}${crewPart}${stationPart}`;
      }
      // D (2026-08-11): zdolność aktywowana rozstrzygnięta ze stosu.
      case 'ability_resolved': {
        const srcName = e.cardId ? nameOf(e.cardId) : nameOfObject(e.sourceId);
        // M100/E13 (zgłoszenie A): rozstrzygnięcie equipa z sukcesem kończy
        // się przepięciem sprzętu — to opisuje linia object_attached
        // („X wyposaża Y"). Bez tej gałęzi JEDNA aktywacja dawała TRZY
        // podobne linie („wydaje się zdublowane" — cytat), z których środkowa
        // nie mówiła, co się rozstrzyga. Fizzle zostaje — attach wtedy nie
        // następuje (CR 608.2b).
        if (e.keyword === 'equip') {
          if (!e.fizzled) return null;
          return `${whoN(e.playerId)}: zdolność Equip ${srcName} rozstrzygnięta bez efektu (cel nielegalny — sprzęt zostaje odłączony)`;
        }
        const kw = e.keyword ? (KEYWORD_EVENT_LABELS[e.keyword] ?? e.keyword) : null;
        // M102/U10 (Żywy Tester, innistrad vs wiedzmin): zdolność, która
        // straciła wszystkie cele, fizzluje (CR 608.2b) — silnik oznacza to
        // `fizzled: true`, ale czytelnik honorował tę flagę TYLKO dla equipa.
        // Log meldował fizzle identycznie jak sukces („zdolność rozstrzygnięta"),
        // więc trzy aktywacje Barkform Harvester w ten sam cel dały jeden
        // skutek i żadnego wyjaśnienia. Nazywamy to wprost — jak przy czarach
        // („(cel nielegalny — bez efektu)").
        if (e.fizzled) {
          const why = e.reason === 'no_legal_targets'
            ? 'cel nielegalny' : 'brak legalnych celów';
          return `${whoN(e.playerId)}: zdolność ${kw ? `${kw} ` : ''}${srcName} rozstrzygnięta bez efektu (${why})`;
        }
        return `${whoN(e.playerId)}: zdolność ${kw ? `${kw} ` : ''}${srcName} rozstrzygnięta`;
      }
      case 'ability_triggered': {
        // Wybór celu już opisuje trigger_target_required — nie dubluj.
        if (e.awaitingTarget) return null;
        if (e.backup) return `${objectOrLki(e.objectId, e.cardId)} — trigger Backup: kontroler wskazuje stwora na liczniki`;
        // M124 (zgłoszenie właściciela: „Chronic Flooding — trigger
        // (enchanted_permanent_tapped)"). M122 dodało etykietę i strażnika na
        // KOMPLETNOŚĆ mapy, ale ten `case` ma TRZY ścieżki renderu i tylko
        // ostatnia mapowała slug — dwie wcześniejsze wstawiały `e.trigger`
        // wprost. Strażnik sprawdzał słownik, nie miejsca użycia, więc luka
        // przeszła (dokładnie ten sam wzorzec co L30: jedno zabezpieczenie,
        // wiele ścieżek). Etykietę liczymy RAZ i używamy wszędzie.
        const sourceCtrl = e.playerId ?? e.controllerId
          ?? helpers.controllerOf?.(e.objectId ?? e.sourceId) ?? null;
        const triggerLabel = triggerEventLabel(e.trigger, sourceCtrl);
        if (e.sacrificed) return `${nameOf(e.cardId)} — trigger (${triggerLabel}): brak zapłaty, permanent poświęcony`;
        if (e.paid != null) return `${nameOfObject(e.objectId)} — trigger (${triggerLabel}): zapłacono {${e.paid}}${e.autoTapped ? ` (auto-tap: ${nameOfObject(e.autoTapped)})` : ''}`;
        // M264 (Żywy Tester, partia 4002): źródło triggera bywa ZAKRYTE
        // (cloak 2/2 z ward {2}) — zdarzenie niesie realne cardId, ale nazwę
        // daje ŻYWY obiekt (objectOrLki, reguła M100); cardId z LKI dopiero
        // po odejściu ze stanu (CR 708.8/708.9). Bez tego log zdradzał
        // „Plains — trigger (ward)" przy bezimiennym Morphu.
        if (e.trigger === 'rad_counters' && !e.objectId && !e.cardId) {
          return `${whoN(e.playerId)} — ${triggerLabel} (początek fazy głównej)`;
        }
        const src = objectOrLki(e.objectId, e.cardId);
        return `${src} — trigger (${triggerLabel})`;
      }
      // Pętla jakości Żywym Testerem (2026-08-26, g9 ravnica-bot Unstable
      // Frontier): rozstrzygnięcie wyboru typu lądu emituje DWA zdarzenia —
      // `land_type_changed` (niska warstwa: sama mutacja typu, jak licznik/tap)
      // ORAZ `land_type_choice_resolved` (narracja decyzji, niżej) — i OBA
      // renderowały identyczne zdanie, więc gracz widział je dwa razy na jedną
      // aktywację (L24/L6: opis dubluje się, gdy dwa zdarzenia o tej samej
      // treści trafiają do logu). `grantBasicLandTypeUntilEndOfTurn` woła się
      // WYŁĄCZNIE z resolve tej decyzji, więc `land_type_changed` jest zawsze
      // sparowany z `..._resolved` — opis tego drugiego jest kompletny.
      // Wyciszamy więc mechaniczny `land_type_changed` w warstwie opisu (samo
      // zdarzenie zostaje dla determinizmu/fingerprintu i innych konsumentów).
      case 'land_type_changed': return null;
      case 'control_changed': return `${nameOf(e.cardId)} przechodzi pod kontrolę gracza ${whoN(e.controllerId)}`;
      case 'object_exiled': {
        // M203 (pętla jakości Żywym Testerem, srodziemie vs theros seed 29):
        // Pyxis of Pandemonium wygania wierzch ZAKRYTY (CR 708 — nikt jej nie
        // zna, nawet właściciel), więc zdarzenie słusznie nie niesie `cardId`.
        // Log renderował z tego „? zostaje wygnany" — placeholder wygląda jak
        // brak danych (L29), a tu brak nazwy jest TREŚCIĄ reguły. Mówimy to
        // wprost i nadal nie zdradzamy karty (ADR 0003 / L45).
        // Forma zdania: etykieta gracza + orzeczenie (wzór z innych wpisów,
        // np. „X — trigger (...): zapłacono"). Strażnik Z1c (L29/L31) pilnuje,
        // żeby po `${whoN(...)}` nie szedł czasownik bez formy 2. osoby — a tu
        // podmiotem jest karta, nie gracz, więc „Zakryta karta <gracz>
        // zostaje…" byłoby i nieodmienialne, i niegramatyczne („karta
        // Nieprzyjaciel").
        if (e.faceDown) return `${whoN(e.playerId)} — zakryta karta zostaje wygnana`;
        const exiledName = e.cardId ? nameOf(e.cardId) : nameOfObject(e.objectId);
        return `${exiledName} zostaje wygnany${e.delayed ? ' (opóźniony trigger)' : ''}`;
      }
      case 'permanent_sacrificed': return `${nameOf(e.cardId)} zostaje poświęcony`;
      // Uwagi właściciela A (2026-08-10): fromId NIE istnieje już w objects
      // (śmierć = nowy obiekt w grobie/exile) — nazwa jedzie z cardId
      // zdarzenia, inaczej log pokazywał „? zostaje zniszczony".
      case 'permanent_destroyed': {
        const name = e.cardId ? nameOf(e.cardId) : nameOfObject(e.fromId);
        const exileSuffix = e.toZone === 'exile' ? ' — odchodzi do wygnania (licznik ostateczności)' : '';
        return `${name} zostaje zniszczony${exileSuffix}`;
      }
      // A/D: ban regeneracji (Rage of Purphoros, Expunge) — było surowe „cant_be_regenerated_set".
      case 'cant_be_regenerated_set': return `${nameOf(e.cardId)} nie może być regenerowany do końca tury`;
      // D: modalny trigger (Etherwrought Page — „At the beginning of your
      // upkeep, choose one") — było surowe „modal_trigger_required".
      case 'modal_trigger_required': return `${objectOrLki(e.sourceId, e.cardId)} — wybierz tryb zdolności triggerowanej`;
      case 'riot_choice_required': return `${nameOf(e.cardId)} — wybierz riot przed wejściem na pole bitwy`;
      case 'riot_choice_resolved': {
        const parts = (e.choices ?? []).map((index) => index === 0 ? 'licznik +1/+1' : 'haste');
        return `${nameOf(e.cardId)} — ${whoN(e.playerId)} wybiera riot: ${parts.join(' i ')}`;
      }
      case 'modal_trigger_resolved': {
        const source = objectOrLki(e.sourceId, e.cardId);
        if (e.skipped) return `${source} — brak legalnego trybu`;
        const mode = e.modeName ? `: ${e.modeName}` : '';
        return `${source} — ${whoN(e.playerId)} wybiera tryb${mode}`;
      }
      case 'hand_creature_choice_required': return `${srcName(e)}${whoN(e.playerId)} wybiera wielokolorowego stwora z ręki`;
      case 'hand_creature_choice_resolved': return e.putCreature
        ? `${srcName({ cardId: e.sourceCardId })}${nameOf(e.cardId)} wchodzi na pole bitwy z ręki`
        : `${whoN(e.playerId)} rezygnuje z położenia stwora`;
      case 'permanent_put_into_graveyard': return `${nameOf(e.cardId)} trafia do grobu (aura bez legalnego gospodarza)`;
      case 'card_discarded': {
        // M255/B2 (pętla jakości, Skinbrand Goblin — bloodrush): odrzucenie
        // jako KOSZT zdolności wyglądało identycznie jak strata karty z ręki
        // („Odrzucasz Skinbrand Goblin”), a to zapłata, nie kara. Log nazywa
        // intencję, nie tylko ruch karty (wzorzec M100/E13 dla Equip).
        // C (Civilized Scholar 309, zgłoszenie właściciela): odrzucenie jako
        // SKUTEK zdolności (draw_then_discard z sourceCardId) — log nazywa
        // ŹRÓDŁO, inaczej gracz nie wie, dlaczego karta została odrzucona
        // (modal „Rozgrywka" pokazuje tę samą linię). CR 400.2 — grob jest jawny.
        const costNote = e.cost ? (e.bloodrush ? ' (koszt: bloodrush)' : ' (koszt zdolności)') : '';
        const sourceNote = e.sourceCardId && e.sourceCardId !== e.cardId ? ` (${nameOf(e.sourceCardId)})` : '';
        return `${whoN(e.playerId)} odrzuca ${nameOf(e.cardId)}${costNote}${sourceNote}`;
      }
      case 'card_milled': return `${whoN(e.playerId)} mieli ${nameOf(e.cardId)} do grobu`;
      case 'card_put_into_graveyard_from_library': return `${whoN(e.playerId)} kładzie ${nameOf(e.cardId)} z biblioteki do grobu`;
      case 'card_plotted': return `${whoN(e.playerId)} plotuje ${nameOf(e.cardId)} (karta trafia do exile)`;
      case 'card_suspended': {
        const n = e.timeCounters ?? 4;
        // M155 (audyt żywym testerem): zgodna odmiana z render.js (M151) —
        // „4 liczniki czasu" zamiast sztywnego „4 liczników".
        return `${whoN(e.playerId)} zawiesza ${nameOf(e.cardId)} (${n} ${polishPlural(n, 'licznik', 'liczniki', 'liczników')} czasu)`;
      }
      case 'time_counter_removed': {
        const ready = e.ready ? ' — ostatni licznik zdjęty, zdolność wyzwalana idzie na stos' : '';
        return `${whoN(e.playerId)} zdejmuje licznik czasu z ${nameOf(e.cardId)} (zostało ${e.remaining ?? 0})${ready}`;
      }
      case 'suspend_ready_required': return `${whoN(e.playerId)}: ostatni licznik czasu zdjęty z ${nameOf(e.cardId)} — możesz rzucić ją bez kosztu many albo zostawić w wygnaniu`;
      case 'suspend_declined': return `${whoN(e.playerId)} zostawia ${nameOf(e.cardId)} w wygnaniu (koniec zawieszenia)`;
      case 'rebound_ready_required': return `${whoN(e.playerId)}: ${nameOf(e.cardId)} odbija się — możesz rzucić ją bez kosztu many albo zostawić w wygnaniu`;
      case 'rebound_declined': return `${whoN(e.playerId)} zostawia ${nameOf(e.cardId)} w wygnaniu (koniec odbicia)`;
      case 'card_revealed': return `${whoN(e.playerId)} odsłania ${nameOf(e.cardId)}`;
      // Batch 59 (Memory's Journey): tasowanie biblioteki bez przeszukania.
      case 'library_shuffled': return `${whoN(e.playerId)} tasuje bibliotekę`;
      case 'library_searched': return e.foundCardId
        ? `${whoN(e.playerId)} przeszukuje bibliotekę i tasuje`
        : `${whoN(e.playerId)} przeszukuje bibliotekę (bez trafienia) i tasuje`;
      case 'backup_resolved': {
        const grants = e.grantedKeywords?.length ? ` i zyskuje ${e.grantedKeywords.join(', ')} do końca tury` : '';
        return `Backup (${nameOf(e.sourceCardId)}): ${nameOfObject(e.targetId)} dostaje ${e.counters}× +1/+1${grants}`;
      }
      // M96 (audyt Żywym Testerem): nadanie keywordu było dla gracza
      // niewidoczne — stwór bota z Awaken the Sleeper / Cogwork Assembler
      // nagle atakował w turze wejścia bez śladu w logu i w modalu.
      // Wyciszamy WYŁĄCZNIE keywordy z backupu (opisuje je backup_resolved,
      // kolejna linia byłaby dubletem) — reszta trafia do gracza.
      // M177/A (Agate Assault): znacznik „if it would die this turn, exile it”.
      // M177/D (Vanish from Sight): decyzja właściciela celu.
      case 'library_placement_required':
        return `${whoN(e.playerId)} wybiera: ${objectOrLki(e.targetId, e.cardId)} na wierzch czy spód biblioteki`;
      case 'library_placement_resolved':
        return `${objectOrLki(e.targetId, e.cardId)} trafia na ${e.placement === 'top' ? 'WIERZCH' : 'SPÓD'} biblioteki właściciela`;
      // M177/E (Azorius Justiciar): detain (CR 701.35). `byPlayerId` jest
      // graczem, który nałożył detain, a podmiotem kolejnego zdania jest
      // zatrzymany cel — wstawienie „Ty” dawało 2. osobę z orzeczeniem 3. osoby.
      case 'object_detained':
        return `${objectOrLki(e.objectId, e.cardId)} zatrzymany (detain): do następnej tury nie atakuje, nie blokuje i nie aktywuje zdolności`;
      case 'exile_if_dies_marked':
        return `${objectOrLki(e.objectId, e.cardId)}: jeśli umrze w tej turze, trafi na wygnanie zamiast do grobu`;
      // Batch 49 (Time to Feed): opóźniony trigger „gdy ten stwór zginie".
      case 'gain_life_if_dies_marked':
        return `${objectOrLki(e.objectId, e.cardId)}: gdy zginie w tej turze, ${whoN(e.playerId)} zyska ${e.amount} życia`;
      // Batch 49 (Dead Ringers): kontrola równości kolorów obu celów.
      case 'destroy_pair_color_check': {
        const fmt = (colors) => ((colors ?? []).length > 0 ? colors.join('') : 'bezbarwny');
        return e.matched
          ? `${nameOf(e.cardId)}: kolory celów zgodne (${fmt(e.colorsA)} = ${fmt(e.colorsB)}) — oba zostają zniszczone`
          : `${nameOf(e.cardId)}: kolory celów różne (${fmt(e.colorsA)} vs ${fmt(e.colorsB)}) — żaden cel nie ginie`;
      }
      case 'keyword_granted': {
        if (e.viaBackup) return null;
        const granted = (e.keywords ?? [])
          .map((k) => KEYWORD_EVENT_LABELS[k] ?? k)
          .filter(Boolean);
        if (granted.length === 0) return null;
        const what = objectOrLki(e.objectId, e.cardId);
        return `${what} zyskuje: ${granted.join(', ')}`;
      }
      case 'scry_started': {
        // M100/E10 (P4 — Żywy Tester h05): odmiana „1 kartę / 2 karty / 5 kart"
        // — polishPlural zamiast sztywnego „kart".
        const karty = polishPlural(e.amount, 'kartę', 'karty', 'kart');
        if (e.cardIds?.length && seesHiddenOf(e.playerId)) {
          const names = e.cardIds.map((cid) => nameOf(cid)).join(', ');
          return `${whoN(e.playerId)} wykonuje scry (patrzy na ${e.amount} ${karty}: ${names})`;
        }
        return `${whoN(e.playerId)} wykonuje scry (patrzy na ${e.amount} ${karty})`;
      }
      case 'scry_resolved': {
        // M100/E4: spód/wierzch biblioteki to wiedza WŁASNA patrzącego —
        // człowiekowi pokazujemy nazwy, przeciwnikowi tylko liczby (FoW).
        if (seesHiddenOf(e.playerId) && (e.bottomCardIds?.length || e.topCardIds?.length)) {
          // Filtrowanie po samych NAZWACH: puste pole danych (np. brak
          // wierzchu po decyzji „wszystko na spód") nie może zostawić
          // śmieciowego segmentu w tekście.
          const bottomNames = (e.bottomCardIds ?? []).map((cid) => nameOf(cid)).filter(Boolean);
          const topNames = (e.topCardIds ?? []).map((cid) => nameOf(cid)).filter(Boolean);
          const parts = [];
          if (bottomNames.length) parts.push(`na spód: ${bottomNames.join(', ')}`);
          if (topNames.length) parts.push(`na wierzchu: ${topNames.join(', ')}`);
          return `${whoN(e.playerId)} kończy scry — ${parts.join('; ') || 'bez zmian'}`;
        }
        // Zgłoszenie właściciela (A2): zapis „(1/1)” czytało się jak SIŁA/WYTRZYMAŁOŚĆ
        // odkładanej karty, czyli wyciek ukrytej informacji. To były liczby
        // `bottomCount/total` — ile kart z ilu poszło na spód. Piszemy je słowami;
        // przy scry 1 sama liczba nic nie wnosi (patrzył na jedną kartę), więc znika.
        if (e.bottomCount > 0) {
          const karty = polishPlural(e.bottomCount, 'kartę', 'karty', 'kart');
          return e.total > 1
            ? `${whoN(e.playerId)} kończy scry — odkłada na spód biblioteki ${e.bottomCount} z ${e.total} ${polishPlural(e.total, 'karty', 'kart', 'kart')}`
            : `${whoN(e.playerId)} kończy scry — odkłada ${karty} na spód biblioteki`;
        }
        return `${whoN(e.playerId)} kończy scry — zostawia na wierzchu biblioteki`;
      }
      case 'surveil_started': {
        // M100/E10 (P4): jak przy scry — odmiana (było „patrzy na 2 kart",
        // a dla 1 nawet „patrzy na 1 kart").
        const karty = polishPlural(e.amount, 'kartę', 'karty', 'kart');
        if (e.cardIds?.length && seesHiddenOf(e.playerId)) {
          const names = e.cardIds.map((cid) => nameOf(cid)).join(', ');
          return `${whoN(e.playerId)} wykonuje surveil (patrzy na ${e.amount} ${karty}: ${names})`;
        }
        return `${whoN(e.playerId)} wykonuje surveil (patrzy na ${e.amount} ${karty})`;
      }
      // M126/#7 (Żywy Tester): warunek `=== 1 ? 'karta idzie' : 'karty idą'`
      // rozróżniał tylko jedynkę, więc 0 i 5 dawały „0 karty idą do grobu"
      // (podwójny błąd: odmiana rzeczownika I czasownika). `polishPlural`
      // istniał już w tym pliku — po prostu nie został tu użyty (L: skoro
      // helper istnieje, to każdy licznik w logu ma przez niego przechodzić).
      case 'surveil_resolved': {
        const n = e.milledCount ?? 0;
        const noun = polishPlural(n, 'karta', 'karty', 'kart');
        // Czasownik idzie ZA tą samą regułą co rzeczownik: „1 karta idzie",
        // „2/3/4 karty idą", ale „0 kart / 5 kart / 12 kart IDZIE" (dopełniacz
        // liczby mnogiej łączy się z czasownikiem w liczbie pojedynczej).
        const verb = polishPlural(n, 'idzie', 'idą', 'idzie');
        return `${whoN(e.playerId)} kończy surveil — ${n} ${noun} ${verb} do grobu`;
      }
      case 'index_started': {
        if (e.cardIds?.length && seesHiddenOf(e.playerId)) {
          const names = e.cardIds.map((cid) => nameOf(cid)).join(', ');
          return `${srcName(e)}${whoN(e.playerId)} ogląda wierzch biblioteki (${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')}: ${names})`;
        }
        return `${srcName(e)}${whoN(e.playerId)} ogląda wierzch biblioteki (${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')})`;
      }
      case 'index_resolved': {
        // M100/E4: ustalona kolejność to wiedza własna patrzącego.
        if (seesHiddenOf(e.playerId) && e.orderCardIds?.length) {
          return `${srcName(e)}${whoN(e.playerId)} ustala kolejność na wierzchu (od góry): ${e.orderCardIds.map((cid) => nameOf(cid)).join(', ')}`;
        }
        return `${srcName(e)}${whoN(e.playerId)} przestawia karty na wierzchu biblioteki`;
      }
      // B5 (audyt stołu 2026-09-09, G1): nazwa źródła ze zdarzenia (klasa
      // M162/C — „Nazwa — opis"), nie surowy slug mechaniki.
      case 'manifest_dread_required':
        return `${whoN(e.playerId)} — ${srcName(e)}wybór, którą z 2 kart z wierzchu zmanifestować`;
      case 'manifest_dread_resolved':
        return `${whoN(e.playerId)} manifestuje kartę (2/2 twarzą w dół), drugą do grobu`;
      case 'look_top_started': {
        if (e.cardIds?.length && seesHiddenOf(e.playerId)) {
          const names = e.cardIds.map((cid) => nameOf(cid)).join(', ');
          return `${whoN(e.playerId)} patrzy na ${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')} z wierzchu biblioteki (${names})`;
        }
        return `${whoN(e.playerId)} patrzy na ${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')} z wierzchu biblioteki`;
      }
      case 'look_top_resolved': {
        // M100/E4: wzięta karta to wiedza własna; reszta do grobu opisują
        // jawne zdarzenia przeniesienia (grób publiczny).
        // M192/Z2 (pętla jakości): są DWA warianty resztki — grób (Gurmag
        // Drowner) albo SPÓD biblioteki (Merchant's Dockhand, Rediscover the
        // Way). Log twierdził „do grobu" w obu, czyli mylił gracza co do
        // stanu jego biblioteki. Miejsce bierzemy ze zdarzenia (L6).
        const pickName = (seesHiddenOf(e.playerId) && e.pickCardId) ? nameOf(e.pickCardId) : 'kartę';
        const restLabel = e.restTo === 'library_bottom'
          ? 'reszta na spód biblioteki'
          : 'reszta do grobu';
        // Batch60/9 (Clone Shell): wariant pickTo — wybrana karta poszła do
        // wygnania zakryta (imprint), nie do ręki. pickCardId null = opis mówi
        // „kartę” (przeciwnik nie zna tożsamości; decydent widział ją w modale).
        if (e.pickTo === 'exile_face_down_linked') {
          return `${whoN(e.playerId)} wygania ${pickName} zakrytą (${restLabel})`;
        }
        return `${whoN(e.playerId)} bierze ${pickName} z wierzchu do ręki (${restLabel})`;
      }
      case 'satyr_look_started': {
        // M354: rodzina obsługuje ląd (Satyr Wayfinder) i kartę-stwora
        // (Brightwood Tracker) — bierzemy to z DESKRYPTORA zdarzenia, nie
        // z nazwy karty (ADR 0002). Gdzie idzie reszta, też mówi zdarzenie.
        const co = (e.pickTypes ?? []).includes('Creature') ? 'stwora' : 'ląd';
        const gdzie = (e.restTo ?? 'graveyard') === 'library_bottom' ? 'na spód biblioteki' : 'do grobu';
        if (e.cardIds?.length && seesHiddenOf(e.playerId)) {
          const names = e.cardIds.map((cid) => nameOf(cid)).join(', ');
          return `${whoN(e.playerId)} odsłania ${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')} z wierzchu biblioteki (${names}) — może wziąć ${co} do ręki (reszta ${gdzie})`;
        }
        return `${whoN(e.playerId)} odsłania ${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')} z wierzchu biblioteki — może wziąć ${co} do ręki (reszta ${gdzie})`;
      }
      // B5 (audyt stołu 2026-09-09, G3/Prowler): trzy rozłączne fakty.
      // Rezygnacja (pickId null) to „nie bierze żadnego lądu", ukryty wybór
      // wroga to „bierze ląd" (silnik przyjmuje TYLKO lądy — walidacja
      // pending.landIds), a nazwę pokazujemy wyłącznie właścicielowi.
      // Wcześniej ukryty wybór wpadał w fallback „bierze żadnego lądu".
      case 'satyr_look_resolved': {
        // Konkret (ląd/stwór) i miejsce reszty (grób/spód) jadą ze zdarzenia —
        // bez tego log kłamałby o Brightwood Trackerze („ląd", „do grobu").
        const stwór = (e.pickTypes ?? []).includes('Creature');
        const gdzie = (e.restTo ?? 'graveyard') === 'library_bottom'
          ? ((e.restOrder ?? 'preserve') === 'random' ? 'reszta na spód biblioteki w losowej kolejności' : 'reszta na spód biblioteki')
          : 'reszta do grobu';
        // Rezygnacja dotyczy WSZYSTKICH obejrzanych kart, więc (i) dopełniacz
        // („żadnego lądu/stwora”), a nie mianownik, i (ii) liczba mnoga
        // („wszystkie do grobu”) — inaczej log mówi „reszta” o całości.
        if (e.pickId == null) {
          const gdzieWszystkie = (e.restTo ?? 'graveyard') === 'library_bottom' ? 'wszystkie na spód biblioteki' : 'wszystkie do grobu';
          return `${whoN(e.playerId)} nie bierze żadnego ${stwór ? 'stwora' : 'lądu'} z wierzchu do ręki (${gdzieWszystkie})`;
        }
        if (seesHiddenOf(e.playerId) && e.pickCardId) return `${whoN(e.playerId)} bierze ${nameOf(e.pickCardId)} z wierzchu do ręki (${gdzie})`;
        return `${whoN(e.playerId)} bierze ${stwór ? 'stwora' : 'ląd'} z wierzchu do ręki (${gdzie})`;
      }
      // M100/E4: karty Epic Experiment lecą na ODKRYTY exile (publiczne) —
      // nazwy dla obu graczy.
      // CR 702.174 (Gift, M355): obietnica daru to NAZWANA mechanika — log
      // mówi, kto go składa i kto dar dostaje (nazwa daru z deskryptora, nie
      // z nazwy karty; ADR 0002).
      case 'gift_given': {
        const co = e.giftCardId ? nameOf(e.giftCardId) : 'dar';
        return `${whoN(e.playerId)} obiecuje dar (${co}) — ${whoN(e.recipientId)} tworzy ${co} przed efektami czaru`;
      }
      case 'epic_experiment_started': {
        const exiled = (e.cardIds ?? []).map((cid) => nameOf(cid)).join(', ');
        return `${srcName(e)}${whoN(e.playerId)} wygania ${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')} z wierzchu biblioteki${exiled ? `: ${exiled}` : ''}`;
      }
      case 'epic_experiment_resolved': return `${srcName(e)}${whoN(e.playerId)} kończy darmowe rzuty (${e.restToGrave} ${polishPlural(e.restToGrave, 'karta', 'karty', 'kart')} do grobu)`;
      case 'grave_free_cast_required': {
        // O2 (audyt PR #156): trzy RÓŻNE decyzje (X → karta → cele) miały
        // IDENTYCZNY wpis — log opisywał pierwszą i milczał o dwóch kolejnych
        // (klasa Z1c/M106: log mówi połowę prawdy). Wpis zależny od stage.
        const zrodlo = nameOf(e.sourceCardId);
        if (e.stage === 'card') {
          return `${zrodlo}: ${whoN(e.playerId)} wybiera kartę do rzutu za {X}=${e.xValue} (instant/sorcery o MV ${e.xValue} z dowolnego grobu)`;
        }
        if (e.stage === 'target') {
          return `${zrodlo}: ${whoN(e.playerId)} wybiera cele dla ${nameOf(e.cardId)} (rzut za {X}=${e.xValue} z grobu)`;
        }
        return `${zrodlo}: ${whoN(e.playerId)} może zapłacić {X} i rzucić instant/sorcery o MV X z dowolnego grobu (wybiera X)`;
      }
      // Batch 57/B6a (Baral and Kari Zev): decyzja darmowego rzutu z ręki —
      // bez widełek MV i wspólnego typu w komunikacie gracz nie wie, czego
      // dotyczy wybór (M106/Z2).
      case 'hand_free_cast_required': {
        const typ = (e.cardTypes ?? []).join('/').toLowerCase() || 'instant/sorcery';
        const base = `${nameOf(e.sourceCardId)} — ${whoN(e.playerId)} może rzucić czar (${typ}) o MV < ${e.maxManaValue} z ręki bez płacenia kosztu many`;
        // B6b: gdy odmowa ma skutek („If you don't, create …"), komunikat
        // mówi, co gracz dostaje za rezygnację — inaczej log opisuje połowę
        // decyzji (deskryptor z decyzji, nie nazwa karty w kodzie).
        if (e.alternative?.type === 'create_token') {
          return `${base}; jeśli nie — token ${e.alternative.name} ${e.alternative.power}/${e.alternative.toughness}`;
        }
        return base;
      }
      // Audyt PR #130 (znalezisko D, CR 303.4f): wybór gospodarza aury
      // wracającej z grobu — bez wpisu gracz nie wie, że silnik na niego czeka
      // (M106/Z2), a wynik i tak nazwie `object_moved` + `object_attached`.
      // M431 (uwaga z gry właściciela 2026-09-25, CR 502.3): gra czeka na
      // wybór kontrolera w kroku odkręcania — bez wpisu gracz nie wie, że
      // silnik na niego czeka (klasa M106/Z2).
      case 'untap_choice_required': {
        // Forma czasu: 3. os. licz. — koniecznie z wpisem w DRUGA_OSOBA (Z1c).
        // Liczebnik z liścia (M433): „1 kandydat", nie sztywne „kandydatów: 1".
        const n = (e.candidateIds ?? []).length;
        return `${whoN(e.playerId)} wybiera, które permanenty zostają tapnięte w kroku odkręcania (${n} ${polishPluralCount(n, 'kandydat', 'kandydaci', 'kandydatów')})`;
      }
      case 'untap_choice_resolved': {
        const zostaje = (e.keepTappedIds ?? []).length;
        const kandydatow = e.candidates ?? 0;
        const dopisek = zostaje === 0 ? ' (wybór: odkręcić wszystko)' : '';
        return `${whoN(e.playerId)} zostawia w tapie ${zostaje} ${polishPluralCount(zostaje, 'permanent', 'permanenty', 'permanentów')} z ${kandydatow} ${polishPluralCount(kandydatow, 'kandydata', 'kandydatów', 'kandydatów')}${dopisek}`;
      }
      case 'aura_host_choice_required':
        // Sesja 2026-09-21 (gospodarz-GRACZ): kandydatami są też GRACZE
        // („Enchant player", CR 303.4f) — liczba w narracji musi pokrywać oba
        // zbiory, inaczej log mówiłby „kandydaci: 0" przy realnym wyborze.
        return `${nameOf(e.sourceCardId)} — ${whoN(e.playerId)} wybiera, co zaczaruje ${nameOf(e.cardId)} (kandydaci: ${(e.candidateIds ?? []).length + (e.candidatePlayerIds ?? []).length})`;
      case 'aura_host_resolved': return null;
      case 'hand_free_cast_resolved':
        if (!e.declined) return `${whoN(e.playerId)} rzuca ${nameOf(e.cardId)} z ręki bez płacenia kosztu many (${nameOf(e.sourceCardId)})`;
        // B6b: przy braku kandydatów silnik domyka decyzję sam (wybór bez
        // alternatywy) — gracz nie klikał, więc log musi powiedzieć DLACZEGO
        // (M106/Z2), a nie udawać jego decyzji.
        return e.noCandidates
          ? `${nameOf(e.sourceCardId)} — brak czaru o mniejszej mana value we wspólnym typie, więc ${whoN(e.playerId)} nie rzuca (automatycznie)`
          : `${whoN(e.playerId)} nie rzuca darmowego czaru z ręki (${nameOf(e.sourceCardId)})`;
      case 'grave_free_cast_resolved':
        return e.declined
          ? `${whoN(e.playerId)} rezygnuje z rzutu z grobu (${nameOf(e.sourceCardId)})`
          : `${whoN(e.playerId)} płaci {${e.xPaid}} i rzuca ${nameOf(e.cardId)} z grobu za darmo (po rozstrzygnięciu: wygnanie)`;
      case 'damage_division_required': {
        // M171/Z4 (L6): objectOrLki — cel mógł już zniknąć ze stanu; token
        // bez cardId ma LKI w targetNames (Z4b).
        const divTargetName = (id, i) => {
          const viaLki = objectOrLki(id, e.targetCardIds?.[i]);
          return viaLki !== '?' ? viaLki : (e.targetNames?.[i] ?? '?');
        };
        const names = (e.targetIds ?? []).map(divTargetName).join(', ');
        return `${whoN(e.playerId)} dzieli ${dmgCount(e.total)} między: ${names}`;
      }
      case 'damage_division_resolved': {
        // M171/Z4 (L6): cel ginie od obrażeń tej samej komendy — LKI cardId
        // (karta) albo name (token) ze zdarzenia zamiast „?".
        const divTargetName = (id, i) => {
          const viaLki = objectOrLki(id, e.targetCardIds?.[i]);
          return viaLki !== '?' ? viaLki : (e.targetNames?.[i] ?? '?');
        };
        const parts = (e.targetIds ?? []).map((id, i) => `${divTargetName(id, i)}: ${e.amounts?.[i] ?? '?'}`);
        return `${whoN(e.playerId)} dzieli obrażenia — ${parts.join(', ')}`;
      }
      case 'initiative_taken': {
        const first = e.firstTime ? ' — obejmuje ją po raz pierwszy i zagłębia się w Podziemia' : '';
        return `${whoN(e.playerId)} obejmuje inicjatywę${first}`;
      }
      case 'fabricate_choice_required':
        return `${whoN(e.playerId)} wybiera fabricate ${e.amount ?? 1}: liczniki +1/+1 albo tokeny Servo`;
      case 'fabricate_resolved':
        return e.mode === 'counters'
          ? `${nameOf(e.cardId)} — fabricate: ${e.amount ?? 1}× licznik +1/+1`
          : `${nameOf(e.cardId)} — fabricate: ${e.amount ?? 1}× token Servo`;
      case 'ventured_into_undercity': return `${whoN(e.playerId)} zagłębia się w Podziemiach (pokój ${e.room}/${e.total}: ${e.roomName})`;
      // M190/B: loch ma rozgałęzienia (Oracle „Leads to: …") — gracz wybiera
      // ścieżkę, więc log musi pokazać i pytanie, i podjętą decyzję.
      case 'undercity_route_required': {
        const opts = (e.candidates ?? []).map((c) => c.roomName).join(' albo ');
        return `${whoN(e.playerId)} wybiera dalszą drogę z pokoju ${e.fromRoomName}: ${opts}`;
      }
      case 'undercity_route_chosen':
        return `${whoN(e.playerId)} wybiera drogę: ${e.fromRoomName} → ${e.roomName}`;
      case 'clash_resolved': {
        const mine = e.myManaValue ?? '—';
        const theirs = e.opponentManaValue ?? '—';
        // B5 (audyt stołu 2026-09-09, G1): „mana value" to żargon reguł —
        // gracz czyta „wartość many" (jak „koszt many" w glosach).
        // Q (uwagi z gry, 2026-10-18): remis to nie przegrana — CR 701.30, przy równej
        // wartości nikt nie wygrywa. Zdarzenie niesie `tie` z silnika.
        const wynik = e.won ? 'wygrywa' : (e.tie ? 'nie wygrywa' : 'przegrywa');
        return `Clash: ${whoN(e.playerId)} ${wynik} (wartość many ${mine} vs ${theirs})`;
      }
      case 'clash_choice_resolved': return `${whoN(e.playerId)} ${e.putOnBottom ? 'odkłada odsłoniętą kartę na spód' : 'zostawia odsłoniętą kartę na wierzchu'} biblioteki`;
      case 'object_goaded': return `${nameOfObject(e.objectId)} jest sprowokowany (goad) — musi atakować do końca tury`;
      case 'hexproof_granted': return `${nameOfObject(e.objectId)} dostaje hexproof do początku następnej tury kontrolera`;
      case 'room_target_required': return `${whoN(e.playerId)} wybiera cel pokoju ${e.roomName}`;
      case 'room_target_resolved': {
        if (e.kind === 'player') return `${whoN(e.playerId)} wskazuje gracza ${whoN(e.targetId)} (pokój ${e.roomName})`;
        const what = e.cardId ? nameOf(e.cardId) : nameOfObject(e.targetId);
        return `${whoN(e.playerId)} wskazuje ${what} (pokój ${e.roomName})`;
      }
      case 'object_transformed': return `${nameOf(e.fromCardId)} przemienia się w ${nameOf(e.cardId)}`;
      case 'legend_rule_choice_started': return `Prawo legend: ${whoN(e.playerId)} wybiera, który permanent „${e.name}” zostaje na polu bitwy (pozostałe idą do grobu)`;
      case 'legend_rule_resolved': {
        const buried = (e.buriedCardIds ?? []).map((cid) => nameOf(cid)).join(', ');
        return `Prawo legend: zostaje ${nameOfObject(e.keepId)}${buried ? `, do grobu: ${buried}` : ''}`;
      }
      case 'token_created': {
        const who = whoN(e.controllerId);
        const verb = who === 'Ty' ? 'tworzysz' : 'tworzy';
        // Token niestworowy (Treasure/Clue/Food): bez „(null/null)" —
        // detektor Żywego Testera (audyt M100/E6, azorius vs black seed 42).
        const pt = (e.power != null && e.toughness != null) ? ` (${e.power}/${e.toughness})` : '';
        return `${who} ${verb} token ${e.name}${pt}`;
      }
      case 'token_ceased_to_exist': {
        // CR 111.7: token poza polem bitwy przestaje istnieć. Gracz musi
        // wiedzieć, czemu token zniknął z grobu/wygnania zamiast tam leżeć.
        const zoneName = { graveyard: 'grobu', exile: 'wygnania', hand: 'ręki', library: 'biblioteki' }[e.zone] ?? e.zone;
        return `token ${e.name} przestaje istnieć (trafił do ${zoneName} — token istnieje tylko na polu bitwy)`;
      }
      // B7: „tarcza" jest w COUNTER_LABELS — angielski nawias to czysty szum.
      case 'shield_consumed': return `${nameOfObject(e.objectId)} zużywa tarczę`;
      case 'players_lost_life_fraction':
        return `każdy gracz traci ${e.numerator ?? 1}/${e.denominator ?? 3} życia (zaokrąglone w górę)`;
      case 'became_subtype':
        return `${nameOfObject(e.objectId)} staje się ${e.subtypes.join(' ')} do końca tury${(e.lostKeywords ?? []).length > 0 ? ` (traci ${e.lostKeywords.join(', ')})` : ''}`;
      // M119/Z1 (audyt żywym testerem): odmiana liczby mnogiej. Log pokazywał
      // graczowi „dostaje +2 licznik +1/+1” i „traci 2 licznik stun” —
      // `polishPlural` istniał w tym pliku (obrażenia, karty), ale liczniki
      // go nie używały.
      case 'counter_added': {
        // M296 (uwaga C właściciela): przy licznikach −1/−1 wpis brzmiał
        // „dostaje +1 licznik -1/-1" — mylący plus. Znak należy się tylko
        // licznikom, które same nie niosą minusa.
        const amountText = String(e.counter).startsWith('-') ? String(e.amount) : `+${e.amount}`;
        return `${objectOrLki(e.objectId, e.cardId)} dostaje ${amountText} ${polishPlural(e.amount, 'licznik', 'liczniki', 'liczników')} ${counterLabelGen(e.counter)} (razem ${e.total})`;
      }
      case 'counter_removed': {
        if (e.annihilated || e.counter === 'mixed') {
          return `${objectOrLki(e.objectId, e.cardId)}: anihilacja ${e.amount} par liczników +1/+1 i −1/−1`;
        }
        return `${objectOrLki(e.objectId, e.cardId)} traci ${e.amount} ${polishPlural(e.amount, 'licznik', 'liczniki', 'liczników')} ${counterLabelGen(e.counter)} (zostało ${e.total})`;
      }
      // Batch 51 (Renown, CR 702.112): stwór po raz pierwszy zadał obrażenia
      // bojowe graczowi — staje się „renowned" i dostaje N liczników +1/+1.
      case 'creature_became_renowned':
        return `${objectOrLki(e.objectId, e.cardId)} zyskuje sławę (renown) — ${e.counters} ${polishPlural(e.counters, 'licznik', 'liczniki', 'liczników')} +1/+1`;
      case 'station_status_changed': return e.becameCreature
        ? `${nameOfObject(e.objectId)} osiąga ${e.chargeCounters} ${polishPlural(e.chargeCounters, 'licznik', 'liczniki', 'liczników')} charge i staje się artefaktowym stworem (Station)`
        : `${nameOfObject(e.objectId)} spada poniżej progu Station i przestaje być stworem`;
      case 'saga_chapter_fired': return `${nameOf(e.cardId)} — rozdział Sagi ${['', 'I', 'II', 'III', 'IV'][e.chapter] ?? e.chapter}`;
      case 'opponents_lands_tapped': return `Landy przeciwników ${whoN(e.playerId)} zostają tapnięte (${e.count})`;
      case 'delayed_trigger_armed':
        // Zgłoszenie właściciela B1: wpis niesie `description`, gdy opóźniona
        // zdolność nie jest „powrotem w upkeep" (rozdział III Sagi). Bez tego
        // każdy opóźniony trigger był opisywany tekstem Plague Reavera.
        // Opis jest samowystarczalny („…do końca tury") — nie dokładamy
        // drugiego sufiksu, żeby linia nie brzmiała „do końca tury (do końca
        // tury)".
        return e.description
          ? `${objectOrLki(e.objectId ?? e.sourceId, e.cardId)} — ${e.description}`
          : `${nameOf(e.cardId)} — opóźniony trigger: powrót na pole bitwy w następnym upkeep gracza ${whoN(e.playerId)}`;
      case 'devour_choice_required': return `Devour (${nameOf(e.cardId)}): ${whoN(e.playerId)} może poświęcać inne swoje stwory (po ${e.counters}× +1/+1 za każdego)`;
      case 'devour_choice_resolved': {
        if (e.skipped) return `Devour (${nameOf(e.cardId)}): brak stworów do poświęcenia — decyzja gaśnie bez efektu`;
        if (e.targetCardId) {
          const counters = e.applied === false ? ' — źródło opuściło pole bitwy, bez liczników' : ` — ${e.counters}× licznik +1/+1 na źródle`;
          return `Devour (${nameOf(e.cardId)}): ${nameOf(e.targetCardId)} poświęcony${counters}${e.autoClosed ? ' (brak dalszych stworów — koniec)' : ''}`;
        }
        return `Devour (${nameOf(e.cardId)}): ${whoN(e.playerId)} kończy poświęcanie`;
      }
      case 'endure_choice_required': return `Endure (${nameOf(e.cardId)}): ${whoN(e.playerId)} wybiera — ${e.counters}× licznik +1/+1 albo token Spirit ${e.counters}/${e.counters}`;
      case 'endure_choice_resolved': return e.mode === 'token'
        ? `Endure (${nameOf(e.cardId)}): ${whoN(e.playerId)} wybiera token Spirit ${e.counters}/${e.counters}`
        : `Endure (${nameOf(e.cardId)}): ${whoN(e.playerId)} wybiera ${e.counters}× licznik +1/+1 na źródle`;
      case 'delirium_target_required': return `Delirium (${nameOf(e.cardId)}): ${whoN(e.playerId)} wybiera stwora gracza ${whoN(e.opponentId)} — zdolność zada ${dmgCount(e.amount)}`;
      case 'delirium_target_resolved': {
        if (e.noEffect) return `Delirium (${nameOf(e.cardId)}): zdolność nic nie robi (za mało typów kart w grobie albo brak celu)`;
        const deliriumTarget = objectOrLki(e.targetId, e.targetCardId);
        return `Delirium (${nameOf(e.cardId)}): ${deliriumTarget} otrzymuje ${dmgCount(e.amount)}`;
      }
      case 'mentor_target_required': return `Mentor (${nameOf(e.cardId)}): ${whoN(e.playerId)} wybiera swojego atakującego o sile mniejszej niż ${e.sourcePower} — dostanie licznik +1/+1`;
      case 'mentor_target_resolved': {
        const mentorName = e.cardId ? nameOf(e.cardId) : 'źródło bez nazwy';
        if (e.noEffect) return `Mentor (${mentorName}): zdolność nic nie robi (brak legalnego celu przy rozstrzyganiu)`;
        const mentorTarget = objectOrLki(e.targetId, e.targetCardId);
        return `Mentor (${mentorName}): ${mentorTarget} otrzymuje licznik +1/+1`;
      }
      case 'search_choice_required': {
        const source = e.sourceCardId ? ` (${nameOf(e.sourceCardId)})` : '';
        const dest = e.destination === 'battlefield' ? 'na pole bitwy' : e.destination === 'graveyard' ? 'do grobu' : 'do ręki';
        const skip = e.mandatory ? '' : ' albo rezygnuje';
        return `${whoN(e.playerId)} szuka karty w bibliotece${source} — wybiera, którą wziąć ${dest}${skip}`;
      }
      case 'search_choice_resolved': {
        // CR 701.23: nie każdy search odsłania kartę. Nazwę prywatnej
        // karty do ręki widzi tylko jej właściciel, nie przeciwnik ani FoW.
        if (e.found) {
          const visible = !e.hiddenFound || seesHiddenOf(e.playerId);
          const what = e.foundCardId && visible ? nameOf(e.foundCardId) : 'kartę';
          const shuffle = e.shuffled === false ? '' : ' i tasuje bibliotekę';
          return `${whoN(e.playerId)} znajduje ${what}${shuffle}`;
        }
        return `${whoN(e.playerId)} rezygnuje z szukania i tasuje bibliotekę`;
      }
      case 'pay_or_sacrifice_required': return `${nameOfObject(e.sourceId)} — zapłać ${costSymbols(e.amount, e.colors)} albo ją poświęć (${decisionOwnerNote(e.playerId)})`;
      case 'counter_pay_required': return `${nameOf(e.cardId)} zostanie skontrowany, chyba że kontroler zapłaci ${costSymbols(e.amount, e.colors)}${e.sourceCardId ? ` (${nameOf(e.sourceCardId)})` : ''}`;
      case 'counter_pay_resolved': return e.paid
        ? `${nameOf(e.cardId)}: kontroler płaci — czar zostaje na stosie`
        : `${nameOf(e.cardId)}: bez zapłaty — czar skontrowany`;
      // M258/F3 — ward (CR 702.21): decyzja dopłaty przy celowaniu w
      // permanent z ward; skontrowany czar/zdolność też trafia do logu.
      case 'ward_choice_required': return `${nameOf(e.cardId)} celuje w ${nameOfObject(e.wardSourceId)} — ward: zapłać ${costSymbols(e.amount, e.colors)} albo czar skontrowany (${decisionOwnerNote(e.playerId)})`;
      case 'ward_pay_resolved': return e.paid
        ? `${nameOf(e.cardId)}: kontroler płaci {${e.amount}} — ward ominięty, czar zostaje`
        : `${nameOf(e.cardId)}: bez zapłaty — skontrowany przez ward`;
      case 'pay_or_sacrifice_resolved': {
        // M184/Z5: przy poświęceniu obiekt już zmienił id (grób) — nazwa
        // z cardId (LKI), fallback na nameOfObject dla starych zdarzeń.
        const co = e.cardId ? nameOf(e.cardId) : nameOfObject(e.sourceId);
        return e.paid
          ? `${whoN(e.playerId)} płaci {${e.amount}} za ${co}`
          : `${whoN(e.playerId)} poświęca ${co}`;
      }
      case 'optional_pay_required': {
        const parts = [];
        if (e.payMana) {
          // M265: pipy kolorów wchodzą w miejsce części generycznej — ta sama
          // składanka co w rendererze przycisku (`resolve_optional_pay_choice`),
          // żeby log i decyzja mówiły o jednym koszcie ({W}{B}, nie {2}).
          parts.push(costSymbols(e.payMana, e.payColors));
          // Batch 67 (Sentry Bot): koszt energii w logu („{E}{E}{E}").
          if (e.payEnergy > 0) parts.push('{E}'.repeat(e.payEnergy));
        }
        if (e.payLife) parts.push(`${e.payLife} życia`);
        if (e.payCounter?.counter) parts.push(`usunięciem znacznika ${e.payCounter.counter}`);
        return `${objectOrLki(e.sourceId, e.cardId)} — zapłacić ${parts.join(' i ')}? (${decisionOwnerNote(e.playerId)})`;
      }
      case 'optional_pay_resolved': return e.paid
        ? `${whoN(e.playerId)} płaci i odpala trigger`
        : `${whoN(e.playerId)} nie płaci — trigger nie odpala`;
      case 'trigger_target_required': {
        const hint = e.effectType === 'bounce_permanent'
          ? 'inny permanent do zwrotu na rękę'
          : (e.effectType === 'cant_be_blocked' ? 'stwora, który nie może być blokowany'
            : 'cel triggera');
        // M172/B: rozdział Sagi nazywa się tytułem z Oracle (Mesmerize).
        const chapter = e.chapterName ? ` — ${e.chapterName}` : '';
        return `${objectOrLki(e.sourceId, e.cardId)}${chapter} — wybierz ${hint} (${e.allowNone ? 'można odmówić' : 'wymagany'})`;
      }
      case 'trigger_resolved': {
        // M106/Z2: powód „braku efektu" jest treścią dla gracza — inaczej
        // pusty nagłówek triggera wygląda jak zgubiona zdolność.
        if (e.noEffect) {
          // M189/Z2: „zerowy wynik" to żargon implementacji (liczba zdarzeń),
          // a nie informacja dla gracza. Po naprawie w triggers.js ten powód
          // zostaje wyłącznie dla triggerów, które naprawdę nic nie zrobiły
          // (Undead Servant przy pustym grobie) — nazywamy to wprost.
          const why = e.reason === 'no_targets' ? 'brak legalnych celów'
            : e.reason === 'empty_library' ? 'pusta biblioteka'
            : e.reason === 'cannot_pay' ? 'nie można opłacić kosztu'
            : e.reason === 'no_result' ? 'nie było czego wykonać'
            : 'warunek/cele nieaktualne';
          return `${objectOrLki(e.sourceId ?? e.objectId, e.cardId)} — trigger bez efektu (${why})`;
        }
        return `${objectOrLki(e.sourceId ?? e.objectId, e.cardId)} — trigger się rozstrzyga${e.delayed ? ' (opóźniony)' : ''}${e.saga ? ` (rozdział ${e.chapter})` : ''}`;
      }
      // D: cel triggera może być GRACZEM (Selhoff Occultist: „target player
      // mills") — nameOfObject dawał „?". Źródło: cardId zdarzenia, inaczej
      // lookup po sourceId (nigdy pusta nazwa przed myślnikiem).
      case 'trigger_target_resolved': {
        const src = objectOrLki(e.sourceId, e.cardId);
        if (e.noEffect) return `${src} — cel odrzucony, trigger bez efektu`;
        // F13: „up to one target" bez celu (Greatsword of Tyr) — reszta zdolności działa.
        if (e.targetId == null) return `${src} — bez opcjonalnego celu`;
        // Audyt Batch53/B3: trigger wielocelowy (Glorifier „up to two") —
        // log wymieniał tylko pierwszy cel, choć efekt bił we wszystkie.
        const ids = (Array.isArray(e.targetIds) && e.targetIds.length > 1) ? e.targetIds : [e.targetId];
        const target = ids.map((id) => (id == null ? 'nic' : (isPlayer(id) ? whoN(id) : nameOfObject(id)))).join(', ');
        // M242 (zgłoszenie H): jedyny legalny cel wymuszonego triggera —
        // wybór bez pytania, ale zapisany wprost (nie wygląda jak pominięcie).
        const autoNote = e.auto ? ' (jedyny legalny — automatycznie)' : '';
        return `${src} — cel${ids.length > 1 ? 'e' : ''}: ${target}${autoNote}`;
      }
      case 'optional_trigger_required': return `${objectOrLki(e.sourceId, e.cardId)} — skorzystać z efektu „you may"? (${decisionOwnerNote(e.playerId)})`;
      // M138/Z7 (audyt Żywym Testerem): „Nieprzyjaciel korzysta z efektu «you
      // may»” nie mówiło Z CZEGO. W partii chodziło o Soulbright Flamekin
      // (8 many z trzeciej aktywacji) — zapowiedź dużego ruchu, a gracz widział
      // zdanie bez podmiotu. Nazwa karty JEST w payloadzie (`sourceCardId`)
      // i była po prostu wyrzucana (oś 2: „wszystko poza szumem powinno tam być”).
      case 'optional_trigger_resolved': {
        const from = (e.sourceId || e.sourceCardId) ? ` (${objectOrLki(e.sourceId, e.sourceCardId)})` : '';
        return e.fired
          ? `${whoN(e.playerId)} korzysta z efektu „you may"${from}`
          : `${whoN(e.playerId)} rezygnuje z efektu „you may"${from}`;
      }
      case 'mulligan_choice_resolved': return e.kept
        ? `${whoN(e.playerId)} zatrzymuje rękę otwarcia`
        : `${whoN(e.playerId)} mulliganuje`;
      case 'mulligan_taken': return `${whoN(e.playerId)} bierze mulligan (${e.count}) — nowa ręka 7 kart`;
      // M119/Z2: „odłóż 5 karty” → „5 kart” (ta sama klasa co proliferate).
      case 'mulligan_bottom_required': return `${whoN(e.playerId)} — odłóż ${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')} na spód biblioteki (mulligan londyński)`;
      case 'mulligan_bottom_resolved': return `${whoN(e.playerId)} odkłada karty na spód po mulliganie`;
      case 'game_started': return 'Obie ręce zatrzymane — gra się zaczyna';
      case 'moonlit_choice_required': return `${srcName({ cardId: e.sourceCardId })}${whoN(e.playerId)} — zastąpić tokeny kopiami zaczarowanego permanentu (${e.enchantedCardId ? nameOf(e.enchantedCardId) : ''})?`;
      case 'moonlit_choice_resolved': return e.replaced
        ? `${whoN(e.playerId)} tworzy kopie zaczarowanego permanentu`
        : `${whoN(e.playerId)} tworzy zwykłe tokeny`;
      // M212/B: bez znanego zrodla NIE zgadujemy nazwy karty — dopisanie
      // drugiej karty z ta mechanika kazaloby jej klamac cudzym imieniem.
      case 'land_type_choice_required': return `${whoN(e.playerId)} wybiera podstawowy typ lądu${e.sourceCardId ? ` (${nameOf(e.sourceCardId)})` : ''}`;
      case 'land_type_choice_resolved': return `${nameOfObject(e.targetId)} staje się typem ${e.landType} do końca tury`;
      // M116 (Cuombajj Witches): drugi cel wskazuje PRZECIWNIK (CR 601.2c).
      // Y/b (zgłoszenie właściciela 2026-11-11): aktywujący wskazuje SWÓJ cel
      // PIERWSZY i jest on jawny, zanim przeciwnik wybierze — log musi to
      // powiedzieć, inaczej gracz decyduje nie wiedząc, gdzie już poleciał
      // pierwszy punkt obrażeń. Bez `activatingTargetId` (starsze zdarzenia)
      // zostaje dotychczasowe zdanie.
      case 'opponent_target_required': {
        if (!e.activatingTargetId || !e.activatingPlayerId) {
          return `${nameOf(e.cardId)}: ${whoN(e.playerId)} wskazuje drugi cel obrażeń`;
        }
        return `${nameOf(e.cardId)}: ${whoN(e.activatingPlayerId)} wskazuje ${celWskazania(e.activatingTargetId, e.activatingPlayerId)}, `
          + `${whoN(e.playerId)} wskazuje drugi cel obrażeń`;
      }
      case 'opponent_target_resolved':
        return `${nameOf(e.cardId)}: ${whoN(e.playerId)} wskazuje ${celWskazania(e.targetId, e.playerId)}`;
      // M110 (storm): wybór nowych celów dla kopii (CR 702.40a/706.10c).
      case 'copy_targets_required':
        return `Storm (${nameOf(e.cardId)}): ${whoN(e.playerId)} wybiera cele dla ${(e.copyIds ?? []).length} ${polishPlural((e.copyIds ?? []).length, 'kopii', 'kopii', 'kopii')}`;
      case 'copy_targets_resolved':
        return `Storm (${nameOf(e.cardId)}): kopia celuje w ${nameOfObject(e.targetId)}`;
      // M109 (Spreading Insurrection): storm — kopie czaru na stosie.
      case 'spell_copied':
        return `Storm (${nameOf(e.cardId)}): kopia ${e.copyNumber} z ${e.totalCopies} trafia na stos`;
      // M109 (Spare from Evil): ochrona przed jakością — log nazywa zakres
      // (efekt bez zdarzenia nie istnieje dla gracza, lekcja L24).
      case 'protection_granted': {
        const source = e.sourceCardId ? ` (${nameOf(e.sourceCardId)})` : '';
        const quality = e.protection?.notSubtype
          ? `stworami innymi niż ${e.protection.notSubtype}`
          : e.protection?.subtype ? `stworami typu ${e.protection.subtype}` : 'wskazanymi źródłami';
        const count = (e.objectIds ?? []).length;
        // Odmiana liczebnika (lekcja P4 z M100): „1 stwór / 2 stwory / 5 stworów".
        const ile = `${count} ${polishPlural(count, 'stwór', 'stwory', 'stworów')}`;
        return `${whoN(e.playerId)}: ochrona przed ${quality} do końca tury${source} — ${ile}`;
      }
      // M109 (Nightsnare): odsłonięcie ręki celu — log nazywa karty, bo są
      // jawne dla obu graczy (CR 701.20a).
      case 'hand_revealed': {
        const source = e.sourceCardId ? ` (${nameOf(e.sourceCardId)})` : '';
        const cards = (e.cardNames ?? []).filter(Boolean).map((cid) => nameOf(cid)).join(', ');
        return `${whoN(e.playerId)} odsłania rękę${source}${cards ? `: ${cards}` : ''}`;
      }
      // M109 (Nightsnare): „If you don't" — wybierający rezygnuje, więc
      // właściciel ręki odrzuca dwie karty wedle własnego wyboru.
      case 'discard_choice_declined': {
        const source = e.sourceCardId ? ` (${nameOf(e.sourceCardId)})` : '';
        return e.count
          ? `${whoN(e.chooserId)} nie wskazuje karty${source} — ${whoN(e.playerId)} odrzuca ${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')} wedle własnego wyboru`
          : `${whoN(e.chooserId)} nie wskazuje karty${source} — nie ma czego odrzucić`;
      }
      case 'discard_choice_required': {
        const source = e.sourceCardId ? ` (${nameOf(e.sourceCardId)})` : '';
        // M109: gdy kartę wskazuje KTO INNY niż odrzucający (Nightsnare),
        // log musi nazwać wybierającego — inaczej gracz nie wie, czyj to ruch.
        if (e.chooserId && e.chooserId !== e.playerId) {
          return `${whoN(e.chooserId)} wybiera z odsłoniętej ręki gracza ${whoN(e.playerId)} kartę do odrzucenia${source}`;
        }
        // Batch 77/E3: ta sama decyzja, strefa docelowa wygnanie (nie discard).
        if (e.destination === 'exile') {
          return `${whoN(e.playerId)} wybiera ${e.count} ${polishPlural(e.count, 'kartę', 'karty', 'kart')} do wygnania z ręki${source}`;
        }
        // Uwaga D (2026-08-11): rozróżniamy POWÓD odrzucenia — limit ręki
        // w cleanup to nie „efekt" (niegramatyczne i mylące).
        const why = e.purpose === 'cost' ? 'jako koszt'
          : e.purpose === 'hand_size' ? 'przy limicie ręki'
          : 'efektem';
        return `${whoN(e.playerId)} wybiera, którą kartę odrzucić ${why}${source}`;
      }
      // M241 (zgłoszenie K): koszt Escape — komunikat nazywa czar i liczbę.
      case 'escape_exile_required': {
        const n = e.exileCount ?? 0;
        return `${nameOf(e.cardId)} — ${whoN(e.playerId)} wybiera ${n} ${polishPlural(n, 'kartę', 'karty', 'kart')} do wygnania (koszt Escape)`;
      }
      // Zdarzenie pary: object_moved+escape już nazywają przeniesione karty —
      // resolved to dublet informacji (Uwaga D: świadome pominięcie).
      case 'escape_exile_resolved': return null;
      // Batch 57/B4 (Delve, CR 702.66): jak Escape, ale liczba kart jest
      // ZMIENNA (0..część generyczna) — komunikat mówi widełki i limit.
      case 'delve_exile_required': {
        const max = e.maxExile ?? 0;
        return `${nameOf(e.cardId)} — ${whoN(e.playerId)} wybiera dowolną liczbę kart do wygnania (0–${max}, koszt Delve)`;
      }
      // Batch 57/B5 (Annie Flash): aura wracająca z grobu bez legalnego
      // gospodarza zostaje w grobie — bez wpisu wyglądałoby to na zgubioną
      // zdolność (M106/Z2).
      case 'aura_returned_without_host':
        return `${nameOf(e.cardId)} zostaje w grobie — aura bez legalnego gospodarza na polu bitwy`;
      // Sesja 2026-09-21 (gospodarz-GRACZ, CR 303.4f): aura „Enchant player"
      // wracająca z grobu zaczarowuje GRACZA — gracz musi zobaczyć kogo
      // (bez wpisu wyglądałoby to jak zgubiona zdolność, M106/Z2).
      case 'aura_attached_to_player':
        return `${nameOf(e.cardId)} zaczarowuje: ${whoN(e.playerId)}`;
      case 'delve_exile_resolved': return null;
      // card_discarded już nazywa każdą kartę. Zakończenie decyzji nie jest
      // kolejnym odrzuceniem ani zawsze pojedynczym kosztem zdolności.
      case 'discard_choice_resolved': return null;
      case 'hand_top_choice_required': {
        const src = e.sourceCardId ? ` (${nameOf(e.sourceCardId)})` : '';
        return `${whoN(e.playerId)} wybiera kartę z ręki na wierzch biblioteki${src}`;
      }
      // M144 (audyt PR #61): nazwa tylko dla WŁASNEJ karty (ręka gracza
      // jest jego wiedzą — CR 400.2). Przeciwnikowi zostaje „kartę”
      // (FoW M142). Wzorzec jak card_drawn / look_top_resolved.
      case 'hand_top_choice_resolved': {
        const card = (seesHiddenOf(e.playerId) && e.cardId) ? nameOf(e.cardId) : 'kartę';
        return `${whoN(e.playerId)} kładzie ${card} na wierzch biblioteki`;
      }
      case 'graveyard_top_choice_required': return `${srcName(e)}${whoN(e.playerId)} wybiera karty-stwory z grobu na wierzch biblioteki${e.candidateIds?.length ? ` — do wyboru ${e.candidateIds.length}` : ''}`;
      case 'graveyard_top_choice_resolved': return e.done
        ? `${whoN(e.playerId)} kończy wybieranie kart na wierzch biblioteki`
        : `${nameOf(e.cardId)} wraca z grobu na wierzch biblioteki`;
      case 'object_flipped': return null; // dublet turned_face_up (audyt M86)
      // --- Uwagi D (2026-08-10): żaden typ zdarzenia nie może wypaść w logu ---
      // --- surowo. „return null" = świadome pominięcie (dublet informacji). ---
      case 'cant_be_blocked_granted': return `${nameOf(e.cardId)} nie może być blokowany do końca tury`;
      // Batch 77 / E2 (Harvesttide Sentry): próg mocy blokera „this turn".
      case 'block_power_restriction_granted': return `${nameOf(e.cardId)} nie może być blokowany przez stwory o sile ${e.maxPower} lub mniejszej do końca tury`;
      case 'cards_milled': {
        // M73d (G2): odmiana „karta/karty/kart" (audyt żywym testerem).
        // M86: od spodu to NIE zawsze Sweet Oblivion (Cellar Door też mieli
        // od dołu) — bez twardej nazwy karty (ADR 0002).
        const karta = polishPlural(e.amount, 'kartę', 'karty', 'kart');
        return e.fromBottom
          ? `${whoN(e.playerId)} mieli ${e.amount} ${karta} od spodu biblioteki`
          : `${whoN(e.playerId)} mieli ${e.amount} ${karta} do grobu`;
      }
      case 'color_choice_required': {
        // M240/A (zgłoszenie): kolor wybierają też NIE-aury (Manor Gate —
        // ląd przy wejściu). Wcześniej nazwa brana WYŁĄCZNIE z auraId →
        // dla lądu wychodziło „null — wybór koloru (ochrona przed nim)”.
        const what = e.auraId
          ? nameOfObject(e.auraId)
          : nameOf(e.cardId) ?? nameOfObject(e.objectId) ?? 'brama';
        const purpose = e.auraId ? ' (ochrona przed nim)' : ' (kolor produkowanej many)';
        const excl = (e.excludeColors?.length)
          ? ` — inne niż ${e.excludeColors.map((c) => COLOR_NAMES_EXCL[c] ?? c).join(', ')}`
          : '';
        return `${what} — wybór koloru${purpose}${excl}`;
      }
      case 'color_choice_resolved': {
        const COLOR_NAMES = { W: 'biały', U: 'niebieski', B: 'czarny', R: 'czerwony', G: 'zielony' };
        // M240/A: jak wyżej — bez auraId branie nazwy z karty/obiektu;
        // wpis musi nazwać kto i JAKI kolor wybrał (Rozgrywka/log).
        const what = e.auraId
          ? nameOfObject(e.auraId)
          : nameOf(e.cardId) ?? nameOfObject(e.objectId) ?? 'brama';
        const purpose = e.auraId ? ' (ochrona przed nim)' : ' (kolor produkowanej many)';
        return `${whoN(e.playerId)}: ${what} — wybrany kolor: ${COLOR_NAMES[e.color] ?? e.color}${purpose}`;
      }
      case 'damage_assignment_required': return `${whoN(e.playerId)} rozdziela obrażenia bojowe (trample albo wielu blokerów)`;
      case 'damage_assignment_resolved': return null; // linie damage_dealt zaraz to opiszą
      // M72 (Batch 29): generyczne rozdzielanie obrażeń niecombat (Fireball).
      case 'damage_target_required': return `${whoN(e.playerId)} wybiera cel ${dmgCount(e.amount)}${e.fromRevealed ? ` (odsłonięto „${e.fromRevealed}")` : ''}`;
      case 'damage_target_resolved': return `${whoN(e.playerId)} kieruje ${dmgCount(e.amount)} w ${isPlayer(e.targetId) ? whoN(e.targetId) : nameOfObject(e.targetId)}`;
      case 'day_night_changed': return `${e.designation === 'night' ? 'Zapada noc' : 'Wstaje dzień'} — karty z daybound/nightbound obracają się`;
      case 'exploit_choice_required': return `Exploit (${nameOf(e.cardId)}): ${whoN(e.playerId)} może poświęcić swojego stwora`;
      case 'exploited': return `Exploit: ${(e.cardId ? nameOf(e.cardId) : nameOfObject(e.exploitedId))} zostaje poświęcony dla ${nameOfObject(e.exploiterId)}`;
      case 'exploit_choice_resolved': return e.skipped
        ? `Exploit: ${whoN(e.playerId)} nie poświęca — zdolność odpada`
        : null; // poświęcenie opisuje linia „exploited"
      // M260/A (zgłoszenie właściciela z PR #89): Oracle mówi „you may LOOK
      // AT the top five" — oglądanie jest PRYWATNE, więc log nie ujawnia
      // ani kart, ani liczby basic landów (wyciek do przeciwnika). Jawny
      // jest wyłącznie odsłonięty basic land („reveal up to one").
      case 'fertile_thicket_reveal_started': return `${srcName(e)}${whoN(e.controllerId)} może zajrzeć w ${e.cardCount} ${polishPlural(e.cardCount, 'kartę', 'karty', 'kart')} z wierzchu biblioteki`;
      case 'fertile_thicket_resolved': return e.skipped
        ? `${srcName(e)}${whoN(e.controllerId)} rezygnuje z zaglądania do biblioteki`
        : e.chosenCardId == null
          ? `${srcName(e)}${whoN(e.controllerId)} nie odsłania landa — obejrzane karty na spód biblioteki`
          : `${srcName(e)}${whoN(e.controllerId)} odsłania ${nameOfObject(e.chosenCardId)} — na wierzch biblioteki, reszta na spód`;
      // M201/F (zgłoszenie właściciela): mechanika nazywa się po pierwszej
      // karcie (Springbloom Druid), ale używa jej też Roiling Regrowth —
      // log pisał więc cudzą nazwę („co to za druid?”). Nazwa idzie z danych
      // zdarzenia; brak źródła = neutralny opis, nigdy zaszyta nazwa.
      // M258/F5: Roiling Regrowth (obowiązkowe „Sacrifice a land.") nie jest
      // „may" — log rozróżnia (oś 2: log to jedyne źródło wiedzy gracza).
      case 'springbloom_choice_required':
        return `${srcName(e)}${whoN(e.controllerId)} ${e.mandatory ? 'musi poświęcić ląd' : 'może poświęcić land'}`;
      // M201/C1: jeden czasownik po podmiocie (druga część jako fraza
      // rzeczownikowa) — inaczej „Poświęcasz land — szuka…”.
      // M202/C (uwaga właściciela): log mówił tylko „poświęca land”, więc przy
      // grze bota nie było wiadomo CZY i JAKI ląd padł. Nazwa lądu idzie
      // z `sacrificedLandId` przez nameOfObject — ten ma pamięć LKI
      // (CR 603.10), więc nazywa land, który jest już w grobie pod nowym id.
      case 'springbloom_resolved': return `${srcName(e)}${whoN(e.controllerId)} poświęca ${e.sacrificedLandId ? nameOfObject(e.sacrificedLandId) : 'land'} — szukanie do dwóch bazowych lądów`;
      case 'springbloom_skipped': return `${srcName(e)}${whoN(e.controllerId)} nie poświęca landa`;
      case 'optional_draw_required': return `${srcName(e)}${whoN(e.playerId)} może dobrać kartę (potem odrzuci)`;
      case 'optional_draw_resolved': return e.drew
        ? `${whoN(e.playerId)} dobiera kartę (i zaraz odrzuci)`
        : `${whoN(e.playerId)} nie dobiera karty`;
      case 'proliferate_started': return `${whoN(e.playerId)} wykonuje proliferate — wybór permanentów/graczy z licznikami`;
      // M119/Z2: „2 celów” → „2 cele” (odmiana na piechotę myliła 2–4 z 5+).
      case 'proliferated': return `Proliferate: ${e.count} ${polishPlural(e.count, 'cel', 'cele', 'celów')} dostaje dodatkowe liczniki`;
      // M96: bez tej gałęzi log pokazywał dosłownie „proliferate_resolved"
      // (fallback na nazwę zdarzenia) — przeciek identyfikatora do UI.
      case 'proliferate_resolved': return null;
      case 'proliferate_target_resolved': return e.count === 0
        ? `${whoN(e.playerId)} kończy proliferate bez celów`
        : null; // opisuje linia „proliferated"
      // Zgłoszenie F (2026-10-13, CR 109.5): „your graveyard" w tekście czaru
      // to grób JEGO KONTROLERA, a nie gracza, który przekierowuje cel —
      // bez tej informacji lista kandydatów wygląda „na cudzą" i rodzi
      // wątpliwość, czy to błąd (tak było przy Unbreakable Bond + Willbender).
      case 'redirect_choice_required': {
        const kontroler = e.spellControllerId ? whoN(e.spellControllerId) : null;
        return `${whoN(e.playerId)} może zmienić cel czaru ${nameOf(e.cardId)}`
          + ' — nowy cel musi być innym legalnym celem'
          + (kontroler
            ? `; ograniczenia czaru (np. „your graveyard”) ocenia się z perspektywy jego kontrolera: ${kontroler}`
            : '');
      }
      case 'redirect_choice_resolved': return e.toTarget == null
        ? `Cel czaru ${nameOf(e.cardId)} zostaje bez zmian`
          + (e.unchangedReason === 'no_other_legal_target' ? ' — brak innego legalnego celu (CR 115.7a)' : '')
        : `Cel czaru ${nameOf(e.cardId)} zmienia się na ${isPlayer(e.toTarget) ? whoN(e.toTarget) : nameOfObject(e.toTarget)}`;
      case 'reveal_started': {
        const names = (e.cardIds ?? []).filter(Boolean).map((cid) => nameOf(cid)).join(', ');
        return names
          ? `${whoN(e.playerId)} odsłania ${e.amount} ${polishPlural(e.amount, 'kartę', 'karty', 'kart')} z wierzchu biblioteki: ${names}`
          : `${whoN(e.playerId)} odsłania ${e.amount} ${polishPlural(e.amount, 'kartę', 'karty', 'kart')} z wierzchu biblioteki`;
      }
      // M201/C1 (zgłoszenie właściciela): zdanie miało DWA czasowniki
      // („ogląda … i wybiera”), a odmiana na 2. osobę zmienia tylko pierwszy
      // („oglądasz … i wybiera”). Jeden czasownik = brak rozjazdu osób
      // (strażnik `test/m201-opis-osoba-i-nazwy.test.js` pilnuje klasy).
      case 'reveal_exile_required': return `${srcName(e)}${whoN(e.playerId)} wybiera kartę do wygnania z ręki i grobu gracza ${whoN(e.opponentId)}`;
      // M99: gdy w ręce nie ma kandydata (artefakt/stwór), engine pomija etap
      // i wysyła cardId: null — log musi to powiedzieć wprost, a nie pokazywać
      // „wskazuje ? z ręki przeciwnika" (symetrycznie do wariantu grobu).
      case 'reveal_exile_hand_chosen': return e.cardId
        ? `${whoN(e.playerId)} wskazuje ${nameOf(e.cardId)} z ręki przeciwnika`
        : `${whoN(e.playerId)} nie wskazuje karty z ręki przeciwnika`;
      case 'reveal_exile_grave_required': return `${srcName(e)}${whoN(e.playerId)} wybiera kartę z grobu przeciwnika do wygnania`;
      case 'reveal_exile_grave_chosen': return e.cardId
        ? `${whoN(e.playerId)} wskazuje ${nameOf(e.cardId)} z grobu przeciwnika`
        : `${whoN(e.playerId)} nie wskazuje karty z grobu`;
      case 'reveal_exile_resolved': return `${srcName(e)}wybrane karty zostają wygnane`;
      case 'reveal_order_resolved': return `${srcName(e)}${whoN(e.playerId)} układa odsłonięte karty na spodzie biblioteki`;
      case 'speed_changed': return `${whoN(e.playerId)} zwiększa prędkość (speed: ${e.speed})`;
      case 'turned_face_up': return `${nameOf(e.cardId)} zostaje obrócony twarzą do góry`;
      case 'enter_as_copy_resolved': return e.targetId
        ? `${whoN(e.playerId)} kopiuje ${nameOfObject(e.targetId)} przy wejściu`
        : `${whoN(e.playerId)} nie kopiuje — stwór wchodzi jako 0/0`;
      case 'destroy_equipment_choice_resolved': return e.destroy
        ? `${whoN(e.playerId)} niszczy equipment na ${nameOfObject(e.targetId)}`
        : `${whoN(e.playerId)} zostawia equipment na ${nameOfObject(e.targetId)}`;
      // Fix A/Twiddle: generyczny „you may” efektu czaru.
      case 'optional_spell_effect_required': return `${srcName(e)}${whoN(e.playerId)} decyduje: zastosować efekt? („you may")`;
      case 'optional_spell_effect_resolved': return e.apply
        ? `${whoN(e.playerId)} stosuje efekt ${nameOf(e.sourceCardId)} — ${ABILITY_EFFECT_LABELS[e.effectType] ?? 'wybrana czynność'} („you may": tak)${e.targetId != null ? ` → cel: ${nameOfObject(e.targetId)}` : ''}`
        : `${whoN(e.playerId)} rezygnuje z efektu ${nameOf(e.sourceCardId)} („you may": nie)`;
      default: return e.type;
    }
  }

/**
 * @param {{ seed: number, registry: object, decks: Map<string, string[]>,
 *   humanId?: string, botFactory?: (seed: number) => object,
 *   pauseOnBotMoves?: boolean }} config
 */
/**
 * Nazwy tokenów z katalogu: skan deskryptorów kart w poszukiwaniu par
 * `{ cardId: 'token_*', name }` (create_token, tokeny z triggerów, tokeny
 * tworzone przez inne tokeny). Generyczny — nowa karta z nowym tokenem
 * dostaje nazwę bez zmiany kodu (ADR 0002).
 */
export function collectTokenNames(registry) {
  const out = new Map();
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const item of node) visit(item); return; }
    if (typeof node.cardId === 'string' && node.cardId.startsWith('token_')
      && typeof node.name === 'string' && node.name.length > 0 && !out.has(node.cardId)) {
      out.set(node.cardId, node.name);
    }
    for (const value of Object.values(node)) visit(value);
  };
  for (const card of registry.all()) visit(card);
  return out;
}

// ---------------------------------------------------------------------------
// B5/F5 (audyt PR #113, obserwacja F5 — „niezspinane bramki `session.js`"):
// bramki GŁÓWNEGO LOGU gracza wyekstrahowane z wnętrza `createSession` na
// poziom modułu. Były lokalnymi domknięciami/wrostkowym warunkiem 14 członów,
// więc nie dało się ich przypiąć testem bez uruchamiania całej sesji (jsdom),
// a to właśnie te bramki decydują, co gracz widzi w panelu „Rozgrywka" —
// historia zgłoszeń właściciela (D/E, M99, M100/E5, M100/E8, M106/Z3, M151,
// M167/E, E2, E6/A2, E7/E) jest długa i każda zmiana była dotąd weryfikowana
// wyłącznie ręcznym czytaniem transkryptów. Zachowanie BEZ zmian: każda
// reguła ma swój człon w `isMainLogEvent`, a uzasadnienie przy zbiorach niżej.
// ---------------------------------------------------------------------------

/**
 * M151 (audyt żywym testerem): szum GŁÓWNEGO LOGU gracza. TESTER_STOLU.md
 * (oś 2) dokumentuje `mana_produced` i `step_advanced` jako wyciszone, a
 * `describeEvent` zwraca dla nich tekst — więc `apply()`/`streamAutoEvents`
 * wpisywały je do logu (18× „przygotowuje manę" i 140× „— faza/krok —"
 * w jednej partii). Modal „Ruch bota" i tak ma własną bramkę BOT_MOVE_NOISE.
 * `turn_started` NIE jest szumem (decyzja właściciela — początek tury to
 * istotna informacja), więc zostaje.
 */
export const MAIN_LOG_NOISE = new Set(['mana_produced', 'step_advanced']);

// E6/A2 (zgłoszenie właściciela, Moonscarred Werewolf s20603): transformacja
// PERMANENTU jest publiczna (CR 400.2 — twarz na polu bitwy widzi każdy:
// P/T, zdolności, daybound/nightbound) i zmienia ocenę pozycji, więc jest
// treścią panelu „Rozgrywka" NIEZALEŻNIE od okna botActing/stosu. Dotąd
// transform wilkołaka BOTA rozstrzygnięty po passie człowieka wypadał
// z noteBotMove (poza BOT_RESOLUTION_EVENTS), choć sam trigger się pokazywał
// — gracz widział skutek, nie widział transformacji.
export const TRANSFORM_DIGEST_EVENTS = new Set(['object_transformed']);

// E (zgłoszenie właściciela 2026-10-24, Jwari Shapeshifter): „W boksie
// Rozgrywka nie ma informacji, kogo kopiuje wprowadzona Jwari. Jest w logu,
// brakuje w Rozgrywka." Wynik wyboru kopii przy wejściu
// (`enter_as_copy_resolved`) jest TOŻSAMOŚCIĄ permanentu na polu bitwy —
// strefie publicznej (CR 400.2; wartości kopiowane CR 707.2) — i zmienia
// ocenę pozycji tak samo jak transformacja (E6/A2 wyżej), więc jest treścią
// panelu NIEZALEŻNIE od okna botActing/stosu. Dotąd typ nie należał do
// żadnego zbioru bramki, więc przy `botActing === false` (własna Jwari
// człowieka) nigdy nie trafiał do `botMoves`: modal pokazywał wyłącznie
// generyczne „kopiuje cechy celu" (stats_modified z flagą `copy`), a nazwę
// kopiowanego stwora niósł tylko opis tego zdarzenia w głównym logu.
export const COPY_DIGEST_EVENTS = new Set(['enter_as_copy_resolved']);

// UWAGA D (zgłoszenie właściciela 2026-09-25b): „Gdy tę kartę [Geological
// Appraiser] wystawia bot, w Rozgrywce i w Logu powinny być widoczne karty,
// które w ten sposób są odsłaniane zdolnością Discover. A nie są." Odsłonięcie
// jest JAWNE dla obu graczy z definicji słowa-klucza (CR 701.20: „reveal =
// pokazać kartę WSZYSTKIM graczom"), więc nie podlega ani oknu `botActing`,
// ani stanowi stosu.
// Dotąd typy te wchodziły do bramki wyłącznie przez `BOT_RESOLUTION_EVENTS`
// (czyli tylko przy `stackSize > 0`) albo przez `HUMAN_DIGEST_EVENTS` (czyli
// tylko dla człowieka — samo `card_revealed` nie miało tam zresztą wpisu);
// a rozstrzygnięcie ODRACZONEGO triggera (ETB granego w Głównej, rozstrzygane
// dopiero po passu (albo dwóch) człowieka; delayed trigger w upkeep/cleanup) trafia w
// okno bez pauzy i z pustym `stackObjects`: wpisy znikały z bufora modala,
// a przy braku `botActing` także z logu. Rodzina zdarzeń, nie nazwa karty
// (ADR 0002); opis nazywa tylko to, co wolno (L41).
export const PUBLIC_INFO_EVENTS = new Set(['card_revealed', 'discover_started', 'discover_resolved']);

/**
 * UWAGA D (2026-09-25b): ile pozycji z bufora „Rozgrywka" WARSTWA UI już
 * pokazała. Modal NIE czyści bufora przy otwarciu (czyścił — i tym samym
 * gubił wpisy docierające po renderze, np. skutek odsuniętego triggera), więc
 * odświeżenie = „pokaż WSZYSTKO, ale tylko gdy DOSZŁO coś nowego". Czytane
 * pozycje schodzą z bufora przez `consumeBotMoves(n)` (klik „Rozumiem"), a nie
 * przez kasowanie w chwili renderu. Czysta funkcja (ADR 0011): bez DOM-u i bez
 * domknięcia sesji, więc regułę życia modala da się przypiąć testem.
 */
export function botMovesPaintedUpdate({ moves, painted = 0 } = {}) {
  const total = Array.isArray(moves) ? moves.length : 0;
  const seen = Number.isInteger(painted) && painted > 0 ? Math.min(painted, total) : 0;
  return { visible: total > seen, painted: total };
}

/** M100/E5: nagłówkowe zagrania CZŁOWIEKA w panelu „Rozgrywka" — panel
 * jest wspólnym streszczeniem rozgrywki (uwaga właściciela: „inne istotne
 * zagrania obu graczy"), a samo kliknięcie nie zawsze odzwierciedla stan
 * (pauza przychodzi dopiero z odpowiedzią bota). Szum (mana, tap, passy,
 * markery) zostaje odfiltrowany — jak u bota. */
export const HUMAN_DIGEST_EVENTS = new Set([
  'spell_cast', 'permanent_cast', 'aura_spell_cast', 'land_played',
  'ability_activated', 'permanent_entered_battlefield', 'object_transformed',
  // Zgłoszenie D (2026-11-16): Suspend i Plot to specjalne akcje z ręki
  // (nie używają stosu) — muszą trafić do „Rozgrywki" gracza tak jak rzut/ląd.
  'card_suspended', 'card_plotted',
  // I (zgłoszenie właściciela 2026-09-20): bieg i wynik discover to WŁASNE
  // zagranie gracza (jego biblioteka, jego karty) — musi trafić do panelu
  // „Rozgrywka” także wtedy, gdy trigger zdążył już zejść ze stosu
  // (stackSize 0 nie może ukryć własnego odsłaniania biblioteki).
  'discover_started', 'discover_resolved',
]);

// Typy zdarzeń, które opisują SKUTEK rozstrzygnięcia (a nie decyzje człowieka).
export const BOT_RESOLUTION_EVENTS = new Set([
  'spell_resolved', 'ability_resolved',
  'damage_dealt', 'life_changed', 'life_lost', 'life_gained',
  'counter_added', 'counter_removed', 'keyword_granted', 'stats_modified',
  // M106/Z1: masowy buff to CAŁA treść takiego czaru — nigdy szum.
  'mass_stats_modified',
  'permanent_entered_battlefield', 'permanent_destroyed', 'creature_destroyed',
  'permanent_sacrificed', 'permanent_put_into_graveyard',
  'object_moved', 'object_exiled', 'token_created',
  'cards_drawn', 'card_drawn', 'cards_milled', 'card_discarded',
  // M100/E13 (zgłoszenie A): przypięcie sprzętu/aury TO skutek
  // rozstrzygnięcia — bez wpuszczenia object_attached deduplikacja equipa
  // (ability_resolved → null) ukryłaby w modalu wynik aktywacji.
  'object_attached',
  // M100/E4 (uwaga właściciela): manipulacja biblioteką jako SKUTEK
  // rozstrzygnięcia — podgląd/skutek, nie ukryta decyzja. Nazwy niosą
  // wyłącznie warstwy legalne FoW: własne podejrzenia (opis w
  // describeGameEvent nazywa tylko gdy playerId === HUMAN_ID), grób
  // publiczny (card_milled) i jawne odsłonięcia (card_revealed, epic,
  // tutor z kryterium — CR 701.20).
  'card_milled', 'card_put_into_graveyard_from_library', 'card_revealed',
  // M101/D (zgłoszenie właściciela, „poważny błąd"): przejęcie kontroli nad
  // permanentem to NAJWAŻNIEJSZY skutek, jaki gracz może przegapić — Puppeteer
  // Clique zabierał mu stwora z cmentarza, atakował nim i wygnaniał w cleanup,
  // a panel milczał. Kontrola nad obiektem zmienia ocenę całej pozycji.
  'control_changed',
  // M101/D cd.: trigger jest obiektem na stosie (CR 603.3) i jego
  // rozstrzygnięcie jest takim samym skutkiem jak rozstrzygnięcie czaru —
  // dotyczy to również triggerów opóźnionych (CR 603.7), które odpalają się
  // w upkeep/cleanup, całkowicie poza jakąkolwiek komendą gracza.
  'ability_triggered', 'trigger_resolved', 'delayed_trigger_armed',
  'trigger_target_resolved', 'modal_trigger_resolved', 'riot_choice_resolved', 'optional_trigger_resolved',
  'scry_started', 'scry_resolved', 'surveil_started', 'surveil_resolved',
  'index_started', 'index_resolved', 'look_top_started', 'look_top_resolved',
  'epic_experiment_started', 'epic_experiment_resolved',
  'clash_resolved', 'clash_choice_resolved',
  // I (zgłoszenie właściciela 2026-09-20): bieg discover (odsłanianie kart
  // z biblioteki do rozstrzygnięcia) to SKUTEK rozstrzygnięcia triggera —
  // bez tych typów wpis „brak trafienia / karty na spód w losowej kolejności"
  // nie dochodził do modala „Rozgrywka" (do logu gracza dochodzi teraz, bo
  // `isMainLogEvent` przepuszcza typy z tego zbioru przy stosie > 0).
  'discover_started', 'discover_resolved',
]);

/**
 * M100/E5: nagłówek zdarzenia należy do człowieka, gdy którykolwiek z czterech
 * nośników kontrolera w zdarzeniu wskazuje człowieka (różne zdarzenia niosą
 * kontroler w innym polu — stąd cztery drogi, a nie jedna).
 */
export function isHumanControllerEvent(e, humanId = HUMAN_ID) {
  return e?.playerId === humanId || e?.controllerId === humanId
    || e?.object?.controllerId === humanId || e?.sourceControllerId === humanId;
}

/**
 * Bramka głównego logu gracza (panel „Rozgrywka"): czy zdarzenie `e` ma szansę
 * trafić do sekcji ruchu bota/rozgrywki, czy jest szumem auto-przewijania.
 *
 * Uwaga D/E (2026-08-11): isBotAdvancing jest prawdą także podczas
 * auto-przewijania faz CZŁOWIEKA (advance() passuje też jego end/cleanup),
 * więc zdarzenia decyzji człowieka (np. discard_choice_required przy limicie
 * ręki) trafiały do modala „Rozgrywka". `botActing` jest prawdą TYLKO w gałęzi
 * BOTA w advance() — i wtedy bramka puszcza wszystko (sekcja ma własny podział
 * na `noteBotMove`/`pushBotMove`).
 *
 * Człony przy `botActing === false` (każdy z własną historią):
 * - `turn_started`/`game_started` ZAWSZE (początek tury dowolnego gracza —
 *   także po auto-passie cleanup człowieka, gdy zaczyna się tura bota; uwaga A);
 * - `step_advanced` (M106/Z3: nagłówek fazy MUSI aktualizować się zawsze —
 *   przejścia faz w turze bota wykonuje auto-pass CZŁOWIEKA, więc bez tego
 *   przy zagraniu landa panel pokazywał nieaktualne „Faza: Podtrzymanie",
 *   czyli land drop w upkeepie, coś nielegalnego wg CR 305.1);
 * - CAŁA faza walki (`phase === 'combat'`, uwagi A/B1 2026-08-12):
 *   resolve_combat człowieka idzie w advance() bez botActing. Whitelista typów
 *   (tylko damage_dealt z flagą combat) gubiła bloki, obrażenia stwór–stwór
 *   (event bez combat:true), truciznę (infect) i triggery z walki;
 * - `isRulesZoneMove` (ruch strefowy z reguł: bounce, zero loyalty);
 * - dodatkowy koszt rzucenia (E7/E, zgłoszenie właściciela): `object_moved`
 *   z flagą `additionalCost` (np. Makeshift Mauler wygnanie z cmentarza)
 *   przechodzi bramkę także przy akcji CZŁOWIEKA — to płatność jak mana
 *   (M103/D), gracz ma widzieć w „Rozgrywka" co i skąd wygnano (CR 400.2:
 *   strefy jawne);
 * - decyzja BOTA (E2, zgłoszenie właściciela 2026-09-10): np. dopłata {1}{W}
 *   z Furious Forebear po śmierci jego stwora — w TURZE CZŁOWIEKA, więc
 *   `botActing` jest fałszem; główny log gracza jej nie przyjmuje
 *   (`isBotDecisionPrompt`), a informacja nie może zniknąć;
 * - rozstrzygnięcie stosu (M99, oś 2 audytu żywym testerem): czar bota
 *   rozstrzyga się dopiero, gdy OBAJ gracze spasują — czyli w wyniku komendy
 *   CZŁOWIEKA, gdy `botActing` jest już false. Bez tego członu rozstrzygnięcie
 *   i skutki („Servant of the Scale dostaje +3/+3") lądowały wyłącznie w logu,
 *   a modal kończył się na „Nieprzyjaciel rzuca Awaken the Bear". Kwalifikacja
 *   po KONTROLERZE obiektu na stosie (dane zdarzenia), nie po nazwie karty
 *   ani fazie;
 * - nagłówkowe zagranie CZŁOWIEKA (M100/E5): jego własna komenda w apply()
 *   też dostaje wpis — kontekst dla odpowiedzi bota w tym samym bloku;
 * - dobranie CZŁOWIEKA (M100/E8, także w kroku dobierania): para nagłówkowa
 *   każdej własnej tury („Tura N — Ty" + „Ty dobiera: X");
 * - transformacja permanentu (E6/A2, zgłoszenie właściciela, Moonscarred
 *   Werewolf s20603): jest publiczna (CR 400.2 — twarz na polu bitwy widzi
 *   każdy: P/T, zdolności, daybound/nightbound) i zmienia ocenę pozycji, więc
 *   jest treścią panelu NIEZALEŻNIE od okna botActing/stosu;
 * - jawne odsłonięcia i bieg discover (UWAGA D, zgłoszenie właściciela
 *   2026-09-25b): `PUBLIC_INFO_EVENTS` — ten sam tryb „niezależnie od okna",
 *   bo CR 701.20 robi z odsłoniętych kart informację publiczną;
 * - tożsamość kopii przy wejściu (E, zgłoszenie właściciela 2026-10-24,
 *   Jwari Shapeshifter): `COPY_DIGEST_EVENTS` — ten sam tryb „niezależnie
 *   od okna", bo pole bitwy jest strefą publiczną (CR 400.2), a to, CZYM
 *   jest permanent-kopia (CR 707.2), widzi każdy gracz.
 */
export function isMainLogEvent(e, ctx = {}) {
  const {
    botActing = false, phase = null, stackSize = 0, humanId = HUMAN_ID,
  } = ctx;
  if (botActing) return true;
  // Zdarzenie bez typu nie jest treścią panelu (odporność: `isRulesZoneMove`
  // czyta `e.type` bez `?.`, więc bramka nie może go wywołać na null).
  if (!e || typeof e.type !== 'string') return false;
  if (e?.type === 'turn_started' || e?.type === 'game_started' || e?.type === 'step_advanced') return true;
  if (phase === 'combat') return true;
  if (isRulesZoneMove(e)) return true;
  // Płatność kosztu przez wygnanie (escape / dodatkowy koszt / delve) — jedna
  // reguła klasy, nie flaga po fladze (F-1 z audytu PR #175, CR 601.2h).
  if (isCostPaymentZoneMove(e)) return true;
  if (isBotDecisionPrompt(e, { humanId })) return true;
  if (stackSize > 0 && BOT_RESOLUTION_EVENTS.has(e?.type)) return true;
  // UWAGA D (2026-09-25b): jawne odsłonięcia i wynik discover — zawsze, dla
  // obu graczy, bez względu na `botActing` i grubość stosu.
  if (PUBLIC_INFO_EVENTS.has(e?.type)) return true;
  if (HUMAN_DIGEST_EVENTS.has(e?.type) && isHumanControllerEvent(e, humanId)) return true;
  if (e?.type === 'card_drawn' && e?.playerId === humanId) return true;
  return TRANSFORM_DIGEST_EVENTS.has(e?.type) || COPY_DIGEST_EVENTS.has(e?.type);
}

/**
 * M167/E (uwaga właściciela): nagłówki FAZ wracają do logu — po wyciszeniu
 * `step_advanced` (M151) zniknęły całkiem, a są pomocne przy śledzeniu błędów.
 * Kompromis szum/użyteczność: wpis TYLKO przy zmianie fazy (nie każdym kroku) —
 * format zgodny z detekcją rodzaju 'step' w renderze (^—…—$).
 * Postać CZYSTA (B5/F5): stan deduplikacji jest jawnym argumentem i wynikiem,
 * więc regułę da się przypiąć testem bez tworzenia sesji.
 */
export function phaseHeaderText(e, lastLoggedPhase = null) {
  if (e?.type !== 'step_advanced' || !e?.phase) return { header: null, lastLoggedPhase };
  if (e.phase === lastLoggedPhase) return { header: null, lastLoggedPhase };
  return { header: `— ${e.phase} —`, lastLoggedPhase: e.phase };
}

/**
 * J (zgłoszenie właściciela, 2026-09-20): „w sekcji «Log partii» chcę widzieć
 * DODATKOWO każdy permanent tapnięty na manę — do debugowania: co i kiedy
 * zostało tapnięte”.
 *
 * Silnik niesie komplet danych w zdarzeniu `mana_produced`
 * (`resources.js`: `{ playerId, source: objectId, amount, colors }`).
 * Świadomie opisujemy PRODUKCJĘ many, nie samo `object_tapped`: tapnięcie nie
 * zna kolorów, a bez nich wpis nie mówi nic o płatności. Każda produkcja to
 * konkretne źródło (ląd, stwór-źródło many, artefakt, Skarb) — a więc i to,
 * czego szuka właściciel.
 *
 * Czysta funkcja (ADR 0011): nazwę źródła i osobę dostaje w argumentach, więc
 * pinuje ją test bez sesji. Zwraca `null`, gdy zdarzenie nie jest produkcją
 * many albo nie umiemy nazwać źródła (`?` = brak wiedzy → wpis byłby szumem).
 */
export function manaSourceLogText(e, { nameOfObject = null, who = null } = {}) {
  if (!e || e.type !== 'mana_produced' || e.source == null) return null;
  if (typeof nameOfObject !== 'function') return null;
  const name = nameOfObject(e.source);
  if (!name || name === '?') return null;
  const ile = Number.isInteger(e.amount) && e.amount > 0 ? e.amount : 1;
  const colors = Array.isArray(e.colors) && e.colors.length > 0 ? e.colors : ['C'];
  // Produkcja wielu many jednego koloru (np. „{T}: Add {C}{C}{C}”) ma pokazać
  // WSZYSTKIE jednostki — inaczej debug płatności nie zgadza się z pulą.
  const symbols = Array.from({ length: Math.max(ile, colors.length) }, (_, i) => `{${colors[i % colors.length]}}`).join('');
  const verb = who === 'Ty' ? 'tapujesz' : 'tapuje';
  return `${who ? `${who} ` : ''}${verb} na manę: ${name} → ${symbols}`;
}

export function createSession(config) {
  const { seed, registry, decks } = config;
  // Feature 2026-08-11: opcje wyciszone przez gracza (ptaszek w panelu akcji)
  // nie przerywają auto-passu. Zbiór współdzielony z UI (main.js) — UI
  // przełącza klucze ptaszkiem; sesja je czyta i — od M2 — usuwa klucze
  // grupy, gdy na stole pojawi się nowa kombinacja celów (wyciszenie nie
  // „wraca” po przywróceniu dawnego układu planszy).
  const ignoredOptionKeys = config.ignoredOptionKeys ?? new Set();
  // U (zgłoszenie właściciela 2026-10-26, Crumbling Vestige → Xu-Ifit):
  // klucze wyciszeń osadzają `objectId` (`commandOptionKey`), a identyfikatory
  // obiektów rodzą się od nowa w KAŻDEJ partii (sekwencja stanu: `hand-N`,
  // `p1-opening-K` — te same wartości wracają co grę). Zbiór żyje w pamięci
  // strony i jest przekazywany kolejnym sesjom, więc wyciszenie z POPRZEDNIEJ
  // partii potrafiło po cichu wyciszyć zupełnie inną kartę o tym samym
  // `objectId` — legalna oferta istniała w `legalCommands`, ale auto-pass
  // jej „nie widział” i partia jechała dalej (objaw: brak oferty rzutu mimo
  // many w puli, przejście wprost do walki). Wyciszenie jest więc decyzją
  // NA PARTIĘ: nowa sesja zaczyna z pustym zbiorem (UI nadal mutuje TEN SAM
  // zbiór w trakcie gry). Ta sama reguła przy podmianie stanu w
  // `resumeReplayText`.
  ignoredOptionKeys.clear();
  // M2: migawki kombinacji celów per grupa wyciszenia (sesyjna pamięć reguły
  // `interruptMutesOnNewTargetCombination`).
  const muteTargetCombinationsSeen = new Map();
  // M232 — tryb wysoko-graficzny: opcjonalny obserwator RZUCENIA czaru /
  // wystawienia non-basic lądu (moment zagrania, nie rozstrzygnięcia). UI
  // (main.js) rejestruje callback i przy włączonym trybie pokazuje pełnoekranową
  // warstwę z ilustracjami. Sesja tylko GO WOŁA — decyzję o wyświetleniu i cały
  // DOM trzyma UI. Zero wpływu na przebieg gry (obserwator, nie mutator).
  const onCast = typeof config.onCast === 'function' ? config.onCast : null;
  // B (uwaga właściciela): obserwator TRANSFORMACJI karty dwustronnej — ten
  // sam kontrakt co `onCast` (zwraca `true` = warstwa się pokazała, prośba o
  // pauzę prezentacyjną), ale dla zdarzenia `object_transformed`. Decyzję
  // o wyświetleniu (tylko PIERWSZE odwrócenie, ptaszek trybu, ilustracje)
  // trzyma UI — sesja tylko go woła, zero wpływu na przebieg gry.
  const onTransform = typeof config.onTransform === 'function' ? config.onTransform : null;
  // AI-OpenRouter (Etap-1): obserwator DOMKNIĘCIA tury — sesja woła go, gdy
  // rekord tury ląduje w turnHistory (granica na `turn_started` + domknięcie
  // ostatniej po końcu partii). UI podpina tu kolejkę zapytań AI.
  // Kontrakt ODWROTNY niż onCast: zwrotka ignorowana, wyjątek POŁYKANY
  // (AI nigdy nie może zepsuć gry — fire-and-forget z gwarancją sesji).
  const onTurnCompleted = typeof config.onTurnCompleted === 'function' ? config.onTurnCompleted : null;
  /**
   * M254/C (zgłoszenie właściciela): pauza PREZENTACYJNA. Osobna od
   * `awaitingBotAck`, bo „Ruch bota" i warstwa grafik to dwie różne warstwy
   * UI — wspólna flaga otwierałaby oba modale naraz. Obserwator `onCast`
   * odpowiada `true`, gdy warstwa naprawdę się pokazała (tryb właczony +
   * karta ma ilustracje); wtedy `advance()` zatrzymuje się po bieżącej
   * komendzie, a wznowienie idzie wyłącznie przez `continueArtPlay()`.
   */
  let awaitingArtAck = false;
  if (!(decks instanceof Map) || decks.size !== 2) throw new TypeError('Sesja wymaga dwóch talii (Map)');
  if (!decks.has(HUMAN_ID) || !decks.has(BOT_ID)) throw new TypeError('Talia musi istnieć dla gracza i bota');
  const botFactory = config.botFactory ?? defaultBotFactory;
  // `ownDeck`: talia BOTA (zgłoszenie B — bot liczy, co jeszcze może być
  // w jego bibliotece; `opponentDeck` to talia człowieka, B3).
  const botCtx = { opponentDeck: decks.get(HUMAN_ID), ownDeck: decks.get(BOT_ID) };
  let bot = botFactory(seed + 1, botCtx);
  const names = Object.entries(PLAYER_NAMES).map(([id, name]) => ({ id, name }));
  let state = setupCardMatch({ seed, players: names, decks, registry });
  const nameById = new Map(registry.all().map((card) => [card.id, card.name]));
  // M188/B (uwaga właściciela): tokeny mają cardId `token_*`, którego NIE MA
  // w rejestrze kart — nameOf zwracał więc surowy identyfikator i log pisał
  // „token_squirrel zadaje 1 obrażenie", „token_squirrel ginie". Nazwa
  // obiektu żywego szła z `object.name` (nameOfObject), ale token po śmierci
  // znika ze stanu (CR 111.7), więc opis miał do dyspozycji tylko cardId.
  // Mapę budujemy GENERYCZNIE ze wszystkich deskryptorów tworzących tokeny
  // w katalogu (ADR 0002 — bez ręcznej listy nazw); strażnik w testach
  // pilnuje, żeby każdy nowy token miał nazwę.
  for (const [cardId, name] of collectTokenNames(registry)) {
    if (!nameById.has(cardId)) nameById.set(cardId, name);
  }
  // B (znalezisko właściciela 2026-09-16, regresja): WIRTUALNE karty poza
  // rejestrem — loch The Undercity i token Day // Night — też nie są w
  // nameById, więc nameOf('undercity') spadał do surowego cardId i etykieta
  // decyzji szukania z pokoju Secret Entrance brzmiała „undercity — wybierz
  // kartę do ręki" (nazwa własna małą literą). Zasiewamy z eksportowanej
  // listy virtualCardNames — jedno źródło dla sesji i testów (wzorzec M188/B).
  for (const { id, name } of virtualCardNames()) {
    if (!nameById.has(id)) nameById.set(id, name);
  }
  const colorsById = new Map(registry.all().map((card) => [card.id, card.colors ?? []]));
  const log = []; // { kind: 'event'|'rejection'|'system', text, turn, playerId }
  /**
   * Zgłoszenie C (2026-09-20, uwagi z gry): „Log partii" ma dostać narzędzia
   * kopiowania po turach, więc każdy wpis niesie numer tury i aktywnego
   * gracza w chwili zdarzenia. `logTurns` trzyma PORZĄDEK pierwszego
   * wystąpienia tury w logu — z niego powstaje lista rozwijana (ta sama
   * etykieta co w panelu AI: „Tura N — Czarodziejka/Nieprzyjaciel"), a tura
   * bieżąca dokłada się w chwili odczytu, żeby select był zawsze kompletny.
   */
  const logTurns = [];
  function rememberLogTurn() {
    const number = state.turn.number;
    const activePlayerId = state.turn.activePlayerId;
    const last = logTurns.at(-1);
    if (!last || last.number !== number || last.activePlayerId !== activePlayerId) {
      logTurns.push({ number, activePlayerId });
    }
    return { number, activePlayerId };
  }
  const sessionLog = (kind, text) => {
    const turn = rememberLogTurn();
    log.push({ kind, text, turn: turn.number, playerId: turn.activePlayerId });
  };
  /**
   * J: tapnięcie/produkcja many trafia do LOGU (a przez to także do tekstu
   * „Log partii”, który czyta ten sam strumień). Świadomie NIE do bufora
   * modala „Rozgrywka” (`botMoves`) — decyzja właściciela (2026-08-02): modal
   * nie pokazuje tapowania many, bo zamienia się w klikanie bez treści.
   *
   * Wpis jest ZWYKŁYM wpisem logu (rodzaj `event`, jak „Zagrywasz Forest”) —
   * bez własnego rodzaju, klasy i koloru: log ma wyglądać dokładnie tak, jak
   * wyglądał (uwaga właściciela 2026-09-20). Jedyna nowość to sama TREŚĆ
   * zdania z nazwą źródła i symbolami wyprodukowanej many.
   */
  const logManaSource = (e) => {
    const text = manaSourceLogText(e, {
      nameOfObject: (id) => nameOfObject(id),
      who: e.playerId != null ? who(e.playerId) : null,
    });
    if (text) sessionLog('event', text);
  };
  // M167/E2: odwrócona mapa nazwa→cardId — render logu owija nazwy kart
  // w klikalne znaczniki (pełnoekranowa ilustracja przez delegację w main).
  const cardIdByName = new Map([...nameById.entries()].map(([id, name]) => [name, id]));
  // Ślad decyzji bota (B5, docs/BOT_ROADMAP.md): po każdym ruchu bota z jego
  // trace() zapisujemy najnowszy wpis — co wybrał, z jaką oceną i które
  // opcje brał pod uwagę. Bufor ograniczony (60), najnowsze na końcu.
  const reasoning = [];
  /**
   * Istotne ruchy bota od ostatniego okna decyzyjnego człowieka (M18).
   * Bot gra „w tle", a większość jego zagrań (czar z ręki, zdolność, trigger)
   * nie zostawia niczego na stole — gracz dowiadywał się o nich wyłącznie
   * z logu, którego łatwo nie zauważyć. Sesja zbiera je tutaj, a UI pokazuje
   * w modalu „Ruch bota" (decyzja właściciela 2026-08-02).
   *
   * Świadomie POMIJAMY passy i tapowanie many — to szum, który zamieniłby
   * modal w klikanie bez treści (decyzja właściciela).
   */
  const botMoves = [];
  /**
   * Przebieg pełnych tur (M25): co robił gracz i bot w poprzednich turach,
   * do zasilania AI fabularnym opisem. Każda ukończona tura to rekord
   * { number, activePlayerId, lines: string[] } w kolejności zakończenia
   * (najstarsza pierwsza). „Pełna tura" = zakończona (nastąpił turn_started
   * następnej); tura bieżąca dołącza dopiero, gdy partia się skończy.
   * Imiona: TURN_NAMES (Czarodziejka / Nieprzyjaciel).
   */
  const turnHistory = [];
  let currentTurn = {
    number: state.turn.number,
    activePlayerId: state.turn.activePlayerId,
    lines: [],
  };
  const TURN_NOISE = new Set(['step_advanced', 'mana_produced', 'turn_started']);
  // M167/E (uwaga właściciela): nagłówki FAZ wracają do logu — po wyciszeniu
  // step_advanced (M151) zniknęły całkiem, a są pomocne przy śledzeniu błędów.
  // Kompromis szum/użyteczność: wpis TYLKO przy zmianie fazy (nie każdym
  // kroku) — format zgodny z detekcją rodzaju 'step' w renderze (^—…—$).
  let lastLoggedPhase = null;
  // B5/F5: logika w `phaseHeaderText` (modułowa, czysta) — tu tylko stan sesji.
  const phaseHeaderFor = (e) => {
    const result = phaseHeaderText(e, lastLoggedPhase);
    lastLoggedPhase = result.lastLoggedPhase;
    return result.header;
  };
  // AI-OpenRouter: powiadomienie o domkniętym rekordzie (try/catch = gwarancja
  // „AI nie psuje gry"; pełny tekst UI bierze samo z turnHistoryTextAll()).
  function emitTurnCompleted(record) {
    if (!onTurnCompleted || !record) return;
    try {
      onTurnCompleted({ number: record.number, activePlayerId: record.activePlayerId });
    } catch (error) {
      if (typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn('[ai] onTurnCompleted rzucił:', error);
      }
    }
  }
  function recordTurnEvent(e) {
    if (e.type === 'turn_started') {
      const done = currentTurn;
      turnHistory.push(done);
      currentTurn = { number: state.turn.number, activePlayerId: e.playerId, lines: [] };
      emitTurnCompleted(done);
      return;
    }
    if (TURN_NOISE.has(e.type)) return;
    // M176: przebieg tur w 3. osobie dla OBU graczy (Czarodziejka/Nieprzyjaciel).
    // M199 (zlecenie właściciela): TYLKO ta sekcja jest w pełnym Fog of War —
    // zapis dla AI ma być relacją obserwatora, więc karty gracza są ukryte
    // dokładnie tak jak karty bota. Główny log stołu i modal „Rozgrywka"
    // zostają bez zmian (gracz widzi tam swoje karty).
    const text = describeEvent(e, TURN_NAMES, { drugaOsoba: false, fogOfWar: true });
    if (!text) return;
    currentTurn.lines.push(text);
  }
  /** Formatuje N ostatnich pełnych tur (1 albo 2) do tekstu dla AI. */
  /**
   * M188/K (zlecenie właściciela): lista WSZYSTKICH ukończonych tur do
   * selecta — „wybieram dowolną turę i ona się pokazuje". Wcześniej panel
   * umiał pokazać tylko 1 albo 2 OSTATNIE tury, więc wcześniejsze przebiegi
   * były nieosiągalne, mimo że sesja trzyma je w komplecie.
   */
  function turnHistoryEntries() {
    flushFinishedTurn();
    return turnHistory.map((record) => ({
      number: record.number,
      activePlayerId: record.activePlayerId,
      label: `Tura ${record.number} — ${TURN_NAMES[record.activePlayerId] ?? record.activePlayerId}`,
    }));
  }

  /** Tekst JEDNEJ, wskazanej tury (pusty, gdy takiej tury nie ma). */
  function turnHistoryTextFor(turnNumber) {
    flushFinishedTurn();
    const record = turnHistory.find((entry) => entry.number === turnNumber);
    if (!record) return '';
    return formatTurnRecord(record);
  }

  /**
   * M197/A1 (zlecenie właściciela): zapis CAŁEJ partii — „kopiuje nie jedną
   * wybraną turę, ale wszystkie tury od początku rozgrywki (ten zapis dla
   * AI)". Ten sam format bloku co pojedyncza tura, sklejony po kolei.
   */
  function turnHistoryTextAll() {
    flushFinishedTurn();
    if (turnHistory.length === 0) return '';
    return turnHistory.map(formatTurnRecord).join('\n\n');
  }

  /** Wspólny format bloku tury (używany przez oba wejścia). */
  function formatTurnRecord(record) {
    const whoName = TURN_NAMES[record.activePlayerId] ?? record.activePlayerId;
    const header = `**Tura ${record.number} — ${whoName}**`;
    const lines = record.lines.length > 0
      ? record.lines.map((line) => `• ${line}`)
      : ['• (nic znaczącego)'];
    return [header, ...lines].join('\n');
  }

  /** Po końcu partii ostatnia (przerwana) tura też jest pełna — domknij ją. */
  function flushFinishedTurn() {
    if (state.status === 'finished' && currentTurn.lines.length > 0) {
      const done = currentTurn;
      turnHistory.push(done);
      currentTurn = { number: state.turn.number, activePlayerId: state.turn.activePlayerId, lines: [] };
      emitTurnCompleted(done);
    }
  }

  function turnHistoryText(count = 1) {
    flushFinishedTurn();
    const records = turnHistory.slice(-Math.max(1, Math.min(2, count)));
    if (records.length === 0) return '';
    return records.map(formatTurnRecord).join('\n\n');
  }

  /**
   * Zgłoszenie C (2026-09-20): zakresy LOGU PARTII — lustro API sekcji
   * „Przebieg tur (dla AI)" (turnHistoryEntries/TextFor/TextAll), żeby panel
   * „Log partii" dostał dokładnie te same narzędzia, ale nad logiem stołu.
   * Log stołu nie ma Fog of War (M199 dotyczy wyłącznie zapisu dla AI) —
   * gracz widzi w nim swoje karty, więc tutaj nic nie ukrywamy.
   */
  function logEntries() {
    return log.map((entry, index) => ({
      index,
      kind: entry.kind,
      text: entry.text,
      turn: entry.turn ?? null,
      activePlayerId: entry.playerId ?? null,
    }));
  }

  /** Wszystkie tury obecne w logu (dla selecta) — etykiety jak w panelu AI. */
  function logTurnEntries() {
    const list = logTurns.slice();
    const current = { number: state.turn.number, activePlayerId: state.turn.activePlayerId };
    if (!list.some((record) => record.number === current.number)) list.push(current);
    return list.map((record) => ({
      number: record.number,
      activePlayerId: record.activePlayerId,
      label: `Tura ${record.number} — ${TURN_NAMES[record.activePlayerId] ?? record.activePlayerId}`,
    }));
  }

  /**
   * Wspólny format tekstu logu (L41/L48 — jedno źródło dla „całej partii"
   * i dla pojedynczej tury): treść wpisów BEZ zmian (te same zdania co na
   * stole), z nagłówkiem `**Tura N — kto` przy zmianie tury — jak blok AI,
   * żeby wklejony tekst był czytelny bez kontekstu.
   */
  function logTextOf(entries) {
    const lines = [];
    let lastTurn = null;
    for (const entry of entries) {
      if (entry.turn != null && entry.turn !== lastTurn) {
        const who = TURN_NAMES[entry.activePlayerId] ?? entry.activePlayerId ?? '';
        if (lines.length > 0) lines.push('');
        lines.push(`**Tura ${entry.turn}${who ? ` — ${who}` : ''}**`);
        lastTurn = entry.turn;
      }
      lines.push(entry.text);
    }
    return lines.join('\n');
  }

  /** Cała partia jako tekst (zakres domyślny) — rośnie z każdym wpisem. */
  function logTextAll() {
    return logTextOf(logEntries());
  }

  /** Tekst jednej tury logu (pusty, gdy tura nie ma wpisów). */
  function logTextFor(turnNumber) {
    return logTextOf(logEntries().filter((entry) => entry.turn === turnNumber));
  }
  const captureBotReasoning = () => {
    const last = bot.trace?.().at(-1);
    if (!last) return;
    reasoning.push({
      turn: last.turn,
      step: last.step,
      chosen: last.chosen,
      score: last.score,
      options: (last.options ?? []).slice(0, 5).map((option) => ({ ...option })),
    });
    if (reasoning.length > 60) reasoning.shift();
  };

  function nameOf(cardId) {
    // E6 (2026-09-12): token mechaniki silnika (np. Servo z fabricate) nie ma
    // wpisu w rejestrze kart — nazwę odtwarzamy z identyfikatora regułą sluga
    // (src/engine/tokens.js), zamiast pokazywać graczowi „token_servo".
    return nameById.get(cardId) ?? tokenNameFromCardId(cardId) ?? cardId ?? '?';
  }

  /**
   * Nazwa obiektu gry (po id obiektu, nie karty) — do opisów ataków i celów.
   * M199: `fogOfWar` maskuje tożsamość WŁASNEGO zakrytego permanentu gracza —
   * w zapisie „Przebieg tur (dla AI)" obserwator nie wie, kto jest morphem
   * (CR 708.2). W logu stołu (domyślnie) własny morph zostaje nazwany.
   */
  /**
   * Numeracja kopii nazw na polu bitwy (zlecenie właściciela 2026-09-16):
   * permanenty JEDNEGO gracza o tej samej nazwie (np. tokeny, lądy) dostają
   * sufiks „ #N" — KAŻDY członek grupy, także pierwsza kopia („Island #1,
   * Island #2"); pojedyncze nie mają licznika. Celowanie pokazywało samą
   * nazwę i nie wiadomo było, o który permanent chodzi (tapnięty? z aurą?).
   *
   * Reguła czysta (testowalna bez sesji): grupowanie per kontroler po kluczu
   * nazwy (object.name dla tokenów, inaczej cardId), ordynał = kolejność
   * w strefie battlefield (kolejność wejścia). Zakryte permanenty (face-down,
   * własna konwencja M319/NA1) i kopie (copyNumber — wyróżnik „(kopia N)")
   * nie biorą udziału w numeracji ani w liczniku grupy. Przeliczenie jest
   * CzytANE przy każdym odpytaniu (nie stan): po odejściu kopii ostatnia
   * zostaje bez numeru — reguła pojedynczych.
   */
  /**
   * Nazwa WYŚWIETLANA permanentu — jedno źródło spójne z `nameOfObject`
   * (token → jawne `name`, karta → nameOf(cardId)). Klucz numeracji kopii
   * musi być tą samą nazwą, którą gracz widzi (O1 audytu PR #124) — inaczej
   * dwa wydruki jednego permanentu u jednego gracza zostają nierozróżnialne.
   */
  const displayedNameOf = (object) => (object.isToken && object.name != null
    ? object.name
    : nameOf(object.cardId));

  function withCopyOrdinal(base, object) {
    return base + nameOrdinalSuffix(object.id);
  }

  /**
   * Sufiks ordynału kopii nazwy („ #N") dla permanentu pola bitwy — patrz
   * battlefieldNameNumbers; pusty string, gdy bez numeru. Eksponowany na
   * sesji dla warstw WIDOKU (kafel cardInfo, etykiety akcji, wizardy), które
   * liczą nazwę bazową z widoku (stubowalne w testach), a ordynał biorą z
   * JEDNEGO źródła wspólnego z nameOfObject (L41). LKI (obiekt, który
   * przestał istnieć) nie dostaje numeru — nie ma go w bieżącej strefie.
   */
  function nameOrdinalSuffix(objectId) {
    const object = state.objects.get(objectId);
    if (!object || object.zone !== 'battlefield' || object.faceDown || object.copyNumber) return '';
    // O1 (audyt PR #124): grupowanie po nazwie WYŚWIETLANEJ — resolver
    // lustrzany wobec nameOfObject (token → jawne `name`, karta → nameOf).
    // Inaczej dwa wydruki tego samego permanentu u jednego gracza pokazałyby
    // identyczną nazwę bez numeru (reguła właściciela: numer KAŻDEJ kopii).
    const ordinal = battlefieldNameNumbers(
      state.zones.battlefield.map((id) => state.objects.get(id)),
      displayedNameOf,
    ).get(objectId);
    return ordinal ? ` #${ordinal}` : '';
  }

  function nameOfObject(objectId, { fogOfWar = false } = {}) {
    // M73d (C): cel-gracz (np. Inspiration „target player draws") — imię
    // zamiast „?" (audyt żywym testerem: „rzuca Inspiration → cel: ?").
    if (state.players.some((pl) => pl.id === objectId)) return who(objectId);
    // M201/M (zgłoszenie właściciela, CR 603.10): obiekt mógł PRZESTAĆ
    // ISTNIEĆ, a odwołanie do niego wciąż żyje — cel czaru na stosie po
    // skontrowaniu celu (Frightful Delusion zostaje na stosie do odrzucenia
    // karty), wpis logu, etykieta akcji. Wcześniej wypadał tu znak zapytania
    // („Frightful Delusion → cel: ?”). Ostatnia znana tożsamość jedzie
    // w rejestrze LKI silnika (jedyny choke point zmian stref).
    const object = state.objects.get(objectId) ?? state.lastKnownObjects?.get(objectId) ?? null;
    if (!object) return '?';
    // Face-down (morph/megamorph, CR 708.2): tożsamość ukryta przed
    // przeciwnikiem — „morph" zamiast „?" w etykietach celów/logu
    // (audyt żywym testerem M73c).
    // M100/E10 (P12 — Żywy Tester h01): własny morph jest nazwany —
    // właściciel może patrzeć na swoje zakryte karty (CR 708.6), a etykieta
    // „poświęć morph" nie pozwalała odróżnić własnych morfów.
    // M100/E12 (pytanie właściciela): nazwa NIE może ukrywać, że to wciąż
    // morph — znacznik „(Morph)" odróżnia zakryte 2/2 od pełnego stwora.
    // M127: brzmienie i wielkość litery z jednego źródła (faceDownName).
    if (object.faceDown) {
      // M331 (audyt PR #102, F6b — Żywy Tester, partia audytowa 2026-09-07):
      // log i podsumowanie „Rozgrywka" to TEŻ konsument etykiety zakrycia.
      // Zmierzone w prawdziwej grze: „Plains (Morph) dostaje +1 licznik flying"
      // o zakryciu z Veiled Ascension — nazwa mechaniki kłamała (cloak to 2/2
      // z ward {2}) i gubiła numer kopii, więc w logu nie dało się rozróżnić
      // dwóch cloak-i. BRAMA nazwy zostaje jak była (własny permanent nazywamy,
      // obserwator dla AI nie — M199/M100/E10); wymieniony jest tylko dobór
      // znacznika, przez wspólne `faceDownLabel` (L41).
      const visibleName = !fogOfWar && object.controllerId === HUMAN_ID;
      return faceDownLabel(object, visibleName ? nameOf : () => null);
    }
    // M155 (audyt żywym testerem): tokeny niosą JAWNĄ nazwę w `object.name`
    // (cardId `token_*` poza rejestrem → nameOf zwracałby „token_squirrel").
    // Nazwa tokenu z pola obiektu, nie z mapy rejestru kart.
    if (object.isToken && object.name != null) {
      // M172/D: token-kopia z numerem — „Nazwa (kopia N)".
      const base = object.copyNumber ? `${object.name} (kopia ${object.copyNumber})` : object.name;
      return withCopyOrdinal(base, object);
    }
    return withCopyOrdinal(nameOf(object.cardId), object);
  }

  function who(playerId) {
    return PLAYER_NAMES[playerId] ?? playerId;
  }

  /** M73d (D): polskie nazwy zdarzeń triggerów — log i stos (audyt żywym testerem). */


  /**
   * M232 — powiadamia obserwatora trybu wysoko-graficznego o RZUCENIU czaru /
   * wystawieniu non-basic lądu. Wołane z obu ścieżek zdarzeń (ruch gracza
   * `apply` i ruchy bota `streamAutoEvents`), więc warstwa pokazuje się dla
   * kart OBU stron. Filtr: czary/permanenty/aury zawsze; land TYLKO gdy
   * NIE jest basic (basic-lądy są nieciekawe wizualnie i nie mają artId).
   */
  const CAST_EVENT_TYPES = new Set([
    'spell_cast', 'permanent_cast', 'aura_spell_cast', 'land_played',
    // Zgłoszenie D (2026-11-16): Suspend i Plot odpalają też warstwę
    // wysoko-graficzną (jak rzut czaru / non-basic ląd).
    'card_suspended', 'card_plotted',
  ]);
  function emitCastEvent(e) {
    if (!onCast || !CAST_EVENT_TYPES.has(e.type)) return;
    const cardId = e.cardId ?? e.object?.cardId ?? null;
    if (!cardId) return;
    if (e.type === 'land_played') {
      const card = registry.get(cardId);
      const isBasic = (card?.types ?? []).includes('Basic') || cardId.startsWith('basic-');
      if (isBasic) return;
    }
    // M254/C: `true` = warstwa się otworzyła (albo czeka w kolejce) — prośba
    // o wstrzymanie gry, żeby gracz zdążył zobaczyć KAŻDY rzut, nie tylko
    // ostatni z sekwencji (zgłoszenie: mój czar zniknął, pokazał się cudzy).
    // M257 r3 (uwaga A): `faceDown` (CR 708.2 — twarzą w dół = 2/2;
    // tożsamość ukryta przed PRZECIWNIKIEM, rzucający zna swoją kartę,
    // CR 708.5) — UI decyduje widokowo (main.js: ukryte zagranie bota jest
    // z warstwy ilustracji wykluczane, własny morph gracza warstwę otwiera).
    if (onCast({ cardId, playerId: e.playerId ?? null, eventType: e.type,
      faceDown: Boolean(e.faceDown ?? e.object?.faceDown) }) === true) {
      awaitingArtAck = true;
    }
  }

  /**
   * B (uwaga właściciela): powiadamia obserwatora trybu wysoko-graficznego
   * o TRANSFORMACJI karty dwustronnej (`object_transformed`). Wołane z obu
   * ścieżek zdarzeń (ruch gracza `apply` i ruchy bota `streamAutoEvents`),
   * dokładnie jak `emitCastEvent` — więc warstwa pokazuje się dla kart OBU
   * stron. `cardId` to NOWA strona (twarz, w którą karta się obróciła);
   * `fromCardId` — strona opuszczana. UI (main.js) decyduje, czy pokazać
   * (tylko pierwsze odwrócenie danego permanentu).
   */
  function emitTransformEvent(e) {
    if (!onTransform || e.type !== 'object_transformed') return;
    const cardId = e.cardId ?? null;
    if (!cardId) return;
    if (onTransform({
      cardId,
      playerId: e.controllerId ?? null,
      objectId: e.objectId ?? null,
      fromCardId: e.fromCardId ?? null,
    }) === true) {
      awaitingArtAck = true;
    }
  }

/** Opis zdarzenia przez modułowego czytelnika (wstrzyknięte nazwy stanu). */
  function describeEvent(e, names = PLAYER_NAMES, options = {}) {
    // Uwaga A (2026-08-12): tłumimy natychmiastowy library_searched po
    // search_choice_resolved — search_choice_resolved już opisuje wynik
    // („znajduje kartę i tasuje bibliotekę"). library_searched z innych ścieżek
    // (typecycling, pokoje lochu, bez search_choice) nadal się loguje.
    if (e.type === 'library_searched' && suppressNextLibrarySearched) {
      suppressNextLibrarySearched = false;
      return null;
    }
    if (e.type === 'search_choice_resolved') {
      suppressNextLibrarySearched = e.shuffled !== false;
    }
    return describeGameEvent(e, {
      nameOf,
      // M199: w trybie FoW także nazwy obiektów maskują własnego morpha.
      nameOfObject: (id) => nameOfObject(id, { fogOfWar: options.fogOfWar === true }),
      cardIdByName,
    // M168/B: efektywne keywordy obiektu (render kafla liczy badge'e grantów).
    effectiveKeywordsOf: (object) => effectiveKeywords(object, state),
      isPlayer: (id) => state.players.some((player) => player.id === id),
      controllerOf: (objectId) => state.objects.get(objectId)?.controllerId ?? null,
    }, names, options);
  }

  /**
   * Czy zdarzenie bota warto pokazać graczowi w modalu? Pomijamy szum
   * (passy, mana, kroki tury, techniczne przenosiny obiektów) — reszta
   * (czary, zdolności, triggery, walka, tokeny, liczniki, życie) to realna
   * informacja o tym, co zrobił przeciwnik.
   */
  // Uwaga C (2026-08-12): w modalu ruchu bota pokazujemy zmiany TURY i FAZY
  // („Tura 5 — Nieprzyjaciel"/„Faza: Walka") podczas ciągłego ruchu bota —
  // bez tego gracz nie wie, że przed akcją zaczęła się nowa tura/faza.
  const STEP_LABELS = Object.freeze({
    untap: 'Odkręcenie', upkeep: 'Podtrzymanie', draw: 'Dobieranie',
    beginning_of_combat: 'Początek walki', declare_attackers: 'Deklaracja atakujących',
    declare_blockers: 'Deklaracja blokujących', combat_damage: 'Obrażenia w walce',
    end_of_combat: 'Koniec walki', end: 'Krok końcowy', cleanup: 'Sprzątanie',
  });
  // Etykieta fazy dla nagłówka „Faza: …" — BEZ słowa „faza" w środku, żeby
  // nie dublować prefiksu (audyt M83: „Faza: Faza główna").
  const stepLabelOf = (e) => (e.step === 'main1' || e.step === 'main2'
    ? (e.step === 'main2' ? 'Główna 2' : 'Główna 1')
    : (STEP_LABELS[e.step] ?? e.step));

  // card_drawn z draw_step to szum (krok tury) — pomijamy w modalu.
  // card_drawn z source="effect" (draw_cards z czaru: Curate, Phyrexian
  // Rager, Evangel, Curiosity itd.) jest istotny — gracz chce widzieć,
  // że przeciwnik dobrał X kart (zgłoszenie właściciela 2026-08-13,
  // M89 zadanie A).



  /** Zdarzenia, przy których warto pokazać ilustrację zagranej karty. */
  const BOT_MOVE_CARD_EVENTS = new Set([
    'spell_cast', 'permanent_cast', 'aura_spell_cast', 'ability_activated', 'trigger_target_required', 'trigger_target_resolved', 'trigger_resolved', 'modal_trigger_required', 'modal_trigger_resolved', 'optional_trigger_required', 'optional_trigger_resolved', 'mulligan_choice_resolved', 'mulligan_taken', 'mulligan_bottom_required', 'mulligan_bottom_resolved', 'game_started', 'regeneration_shield_added', 'permanent_regenerated', 'permanent_destroyed', 'cant_be_regenerated_set',
    'ability_triggered', 'spell_resolved', 'permanent_entered_battlefield',
    // Zagranie lądu też pokazuje skan (zgłoszenie 2026-08-06: „zagrywa
    // Swamp" bez ilustracji) — landy podstawowe mają imageUri.
    'land_played',
    // E6/A2: transform pokazuje NOWĄ twarz (publiczna, CR 400.2) — bez tego
    // wpis „X przemienia się w Y" szedł bez miniatury nawet w oknie bota.
    'object_transformed',
    // M89 (Curate modal): card_drawn z draw_cards efektu — modal ruchu
    // bota pokazuje dobraną kartę (gracz chce widzieć, co bot dobrał
    // z efektu czaru, np. Curate Surveil 2 + Draw 1).
    'card_drawn',
    // C (Civilized Scholar 309, zgłoszenie właściciela): karta odrzucana
    // przez bota (draw_then_discard) — modal „Rozgrywka" musi pokazać
    // MINIATURĘ odrzucanej karty (nie tylko log), inaczej gracz nie wie,
    // CO bot odrzucił. CR 400.2 — odrzucenie do grobu jest jawne.
    'card_discarded',
    // M89 cd. (bug C): token_created (Carrion Call, Raise the Alarm,
    // Scourge of Skemfar itd.) — modal ruchu bota MUSI pokazać wpis
    // o tokenie, choćby z syntetyczną twarzą (tokeny mają cardId typu
    // `token_*` bez imageUri — render wyświetli syntetyczną miniaturę).
    // Wcześniej token_created było w BOT_PAUSE_EVENTS (pauza), ale brak
    // cardId w botMoves powodował pominięcie wpisu w modalu.
    'token_created',
    // Zgłoszenie D (2026-11-16): Suspend i Plot przenoszą jawną kartę do
    // wygnania (CR 400.2) — wpis w „Rozgrywce" obu graczy nosi jej miniaturę.
    'card_suspended', 'card_plotted',
  ]);

  /**
   * „Istotne zagranie" — po takim zdarzeniu z akcji bota/auto-przewijania
   * sesja pauzuje na klik gracza (opcja `pauseOnBotMoves`; decyzja
   * właściciela 2026-08-05: pauza po każdym rzuceniu czaru przez bota,
   * wystawieniu lądu, użyciu zdolności i zmianie strefy karty — nawet gdy
   * gracz nie ma żadnej możliwej odpowiedzi). Tylko `object_moved` jest
   * jednocześnie szumem logu — dostaje własny opis w noteBotMove.
   *
   * Zgłoszenie H (kontynuacja 2026-11-07): `card_suspended`/`card_plotted`
   * to TEŻ zmiana strefy karty (ręka → exile), ale specjalne akcje idą
   * przez ciche `moveObjectDirectly` (bez `object_moved`), więc ogólna
   * reguła ich nie łapała. Skutek: ogłoszenie „zawiesza/plotuje X" czekało
   * w buforze do następnego przystanku — zwykle granicy tury — i modal
   * „Rozgrywka" pokazywał je W PODTRZYMANIU następnej tury (właściciel
   * czytał to jako zawieszenie w upkeep). Pauza przy samym akcie daje
   * ogłoszenie we właściwej fazie, z nagłówkiem „Faza: Główna …" tuż nad nim.
   */
  const BOT_PAUSE_EVENTS = new Set([
    'spell_cast', 'permanent_cast', 'aura_spell_cast',
    'land_played',
    'ability_activated', 'ability_resolved', 'ability_triggered',
    'object_moved', 'object_exiled', 'permanent_destroyed', 'creature_destroyed',
    'permanent_sacrificed', 'permanent_put_into_graveyard',
    'token_created', 'permanent_entered_battlefield',
    'card_suspended', 'card_plotted',
  ]);

  // Uwaga C (2026-08-12): śledzimy ostatnią FAZĘ pokazaną w modalu ruchu bota,
  // żeby dodawać nagłówek „Faza: …" tylko przy ZMIANIE fazy (nie co krok).
  let lastBotPhaseKey = null;
  // M157/D (uwaga właściciela, Lodestone Needle): obiekty, które zdjęły
  // licznik stun (blokada untap, CR 122.1d). Ich KOLEJNY untap jest istotny —
  // bez pauzy kreatura „nigdy nie odkręcała się wizualnie" (engine ją
  // odkręcał w upkeepie i legalnie atakowała, ale między upkeepem bota
  // a jego atakiem nie było żadnego renderu stołu).
  const stunLockedObjectIds = new Set();
  // Uwaga A (2026-08-12, po merge PR #44): nagłówek fazy jest OCZEKUJĄCY —
  // wypychamy go dopiero, gdy w tej fazie pojawi się prawdziwa akcja.
  // Puste „Faza: Odkręcenie / Dobieranie / Sprzątanie" znikały z raportu.
  let pendingBotPhase = null;
  // Uwaga A (2026-08-12): search_choice_resolved i library_searched są emitowane
  // razem dla tego samego szukania (game-state). W logu/modalu pokazujemy tylko
  // search_choice_resolved („znajduje kartę i tasuje"); natychmiastowy
  // library_searched był DUBLETEM. Flaga tłumi go, dopóki nie pojawi się
  // inny event (szukania z innych ścieżek — typecycling, pokoje — logują się).
  let suppressNextLibrarySearched = false;
  // Uwaga A: dla modala — jeśli poprzednim ruchem był search_choice_resolved,
  // kolejny library_searched (ten sam szukanie) pomijamy (dublet).
  let lastBotMoveWasSearchResolved = false;
  // M99 + M100/E2 (symetria, uwaga właściciela): dopóki na stosie jest
  // czar/zdolność KTÓREGOKOLWIEK z graczy, jego rozstrzygnięcie i skutki
  // są treścią modala „Rozgrywka" — nawet gdy technicznie wywołał je pass
  // drugiego gracza. M99 śledził wyłącznie czary BOTA; E2 dokłada
  // rozstrzygnięcia (i skutki) czarów CZŁOWIEKA, także modalnych z trybem.
  const stackObjects = new Set();

  /** Utrzymuje `stackObjects` — obiekty stosu OBU graczy (M100/E2 symetria). */
  function trackStack(e) {
    const PUTS_OBJECT_ON_STACK = ['spell_cast', 'permanent_cast', 'aura_spell_cast', 'ability_activated', 'ability_triggered'];
    if (!PUTS_OBJECT_ON_STACK.includes(e.type)) return;
    // M101/D (root cause nr 2): wymaganie kontrolera Z POLA ZDARZENIA gubiło
    // wszystkie triggery — `ability_triggered` niesie tylko
    // { objectId, cardId, trigger }, bez controllerId/playerId. Trigger nie
    // otwierał więc okna rozstrzygnięcia i gdy był JEDYNYM obiektem na stosie
    // (opóźniony trigger w upkeep/cleanup, trigger śmierci po walce), cały jego
    // skutek przepadał: `stackObjects` było puste, więc człon rozstrzygnięcia
    // stosu w `isMainLogEvent` nigdy nie stawał się prawdą. Kontrolera dobieramy z obiektu w stanie gry,
    // a gdy i tego nie ma — trigger i tak jest obiektem na stosie (CR 603.3)
    // i jego rozstrzygnięcie należy do panelu.
    const controller = e.controllerId ?? e.playerId
      ?? state.objects.get(e.objectId ?? e.sourceId)?.controllerId ?? null;
    if (!controller && !['ability_triggered'].includes(e.type)) return;
    stackObjects.add(e.toId ?? e.objectId ?? e.sourceId ?? e.cardId ?? true);
    // spell_resolved/ability_resolved NIE zamykają okna — skutki czaru idą
    // zaraz po rozstrzygnięciu (M99). Okno zamyka turn_started (noteBotMove).
  }

  function pushBotMove(entry) {
    botMoves.push(entry);
  }

  function noteBotMove(e) {
    trackStack(e);
    // B5/F5: bramka głównego logu gracza jest czystą funkcją modułową
    // `isMainLogEvent` — uzasadnienia wszystkich członów (D/E, M99, M100/E5,
    // M100/E8, M106/Z3, M151, E2, E6/A2, E7/E) przy jej definicji.
    if (!isMainLogEvent(e, {
      botActing, phase: state.turn.phase, stackSize: stackObjects.size,
    })) return;
    let text;
    // Nowa tura: nagłówek „Tura N — <gracz>". Zawsze (uwaga A).
    // M261 (korekta właściciela 2026-08-31): `turn_started` emituje engine
    // dopiero od tury 2 — pierwszą turę otwiera `game_started`, więc nagłówek
    // „Tura 1 — …" syntezujemy tutaj, żeby kontrakt „nagłówek tury jest
    // obowiązkowy i niepomijalny" obejmował też start partii.
    if (e.type === 'game_started') {
      pendingBotPhase = null;
      lastBotPhaseKey = null;
      stackObjects.clear();
      pushBotMove({ type: 'turn_started', text: `Tura ${state.turn.number} — ${who(state.turn.activePlayerId)}`, cardId: null });
      return;
    }
    if (e.type === 'turn_started') {
      // M261 (korekta właściciela 2026-08-31): nagłówek tury jest
      // OBOWIĄZKOWY i NIEpomijalny — nigdy nie czeka w osobnym buforze
      // (dotąd `heldBotMoves` chował go przed granicą tury, a pauza
      // zależała od niepustego botMoves — przy autopass bez komend cała
      // tura bota leciała bez zatrzymania). Nagłówek wchodzi do bufora
      // natychmiast; pauza następuje ZARAZ PO nim (turn_started jako
      // significant w streamAutoEvents / pauza w apply).
      pendingBotPhase = null;
      lastBotPhaseKey = null;
      stackObjects.clear();
      pushBotMove({ type: 'turn_started', text: `Tura ${state.turn.number} — ${who(e.playerId)}`, cardId: null });
      return;
    }
    // Uwaga A (modal): pomiń library_searched bezpośrednio po
    // search_choice_resolved — wynik szukania już pokazany.
    if (e.type === 'library_searched' && lastBotMoveWasSearchResolved) {
      lastBotMoveWasSearchResolved = false;
      return;
    }
    if (e.type === 'search_choice_resolved') lastBotMoveWasSearchResolved = e.shuffled !== false;
    else lastBotMoveWasSearchResolved = false;
    if (e.type === 'step_advanced') {
      const key = `${e.number}:${e.phase}:${e.step}`;
      if (key !== lastBotPhaseKey) {
        lastBotPhaseKey = key;
        pendingBotPhase = { type: 'step_advanced', text: `Faza: ${stepLabelOf(e)}`, cardId: null };
      }
      return;
    }

    // M80 (audyt żywym testerem): „Brak ataku" to nie-pozycja — brak ataku
    // przeciwnika nie zasługuje na modal „Rozgrywka" (szum, pusta faza).
    // Zdarzenie z pustą listą atakujących pomijamy w całości (także nie zostawiamy
    // pustego nagłówka fazy dla tej akcji).
    if (e.type === 'attackers_declared' && !(e.attackerIds?.length)) return;
    // M83 (audyt żywym testerem): „Brak bloków" (puste przypisania) to też
    // nie-pozycja — nie zasługuje na modal (szum jak „Brak ataku").
    if (e.type === 'blockers_declared' && Object.keys(e.assignments ?? {}).length === 0) return;
    // M99 (oś 2): `stats_modified` jest globalnie szumem (P/T przelicza się
    // przy każdym zdarzeniu), ALE gdy rozstrzyga się czar/zdolność BOTA, to
    // jest właśnie SKUTEK, o który pyta gracz: „Servant of the Scale dostaje
    // +3/+3". Bez tego modal mówił tylko „zyskuje: zadeptywanie", a gracz nie
    // rozumiał, dlaczego przegrywa walkę.
    // M99 + M255/A: reguła „szum czy skutek" mieszka w czystym predykacie
    // `isBotMoveNoise` (test: test/m255-petla-jakosci.test.js A3).
    if (isBotMoveNoise(e, { botActing, stackSize: stackObjects.size, humanId: HUMAN_ID })) {
      // Szum logu — pomijamy, CHYBA że zdarzenie jest pauzowalne: zmiana
      // strefy karty (object_moved) ma być pokazana w modalu ruchu bota,
      // choć do logu nie trafia (decyzja o gadatliwości logu zostaje).
      if (!BOT_PAUSE_EVENTS.has(e.type)) return;
      // M192/Z1 (audyt zywym testerem, CR 400.2): ta galaz opisuje ruch karty
      // wlasnym tekstem, bo `object_moved` jest szumem LOGU. M123 zalatalo
      // tylko MINIATURKE (`cardId`) — nazwa w TEKSCIE nie miala zadnej bramki
      // mgly wojny, wiec modal wypisywal wprost karty, ktore przeciwnik
      // ogladal prywatnie (Rediscover the Way: „Krumar Initiate — biblioteka
      // → reka", „Mountain — biblioteka → biblioteka" = pelny podglad decyzji).
      //
      // Regula generyczna, nie latka na jedna kartę: gdy karta PRZECIWNIKA
      // wedruje miedzy strefami UKRYTYMI (reka, biblioteka), gracz ma prawo
      // wiedziec, ZE ruch nastapil, ale nie CO to za karta. Ruch z/do strefy
      // jawnej (pole bitwy, grob, wygnanie) nazywamy dalej — tam informacja
      // jest publiczna. Jawne odsloniecie (`revealed`) tez nazywamy.
      const movedController = e.object?.controllerId ?? state.objects.get(e.fromId)?.controllerId;
      // Reguła nazewnictwa w `czyNazwacKarteRuchu` (ukryte strefy + zakryte wejście).
      const movedName = czyNazwacKarteRuchu(e, state, HUMAN_ID)
        ? nameOf(e.object?.cardId ?? state.objects.get(e.fromId)?.cardId)
        : 'karta';
      text = `${who(movedController)}: ${movedName} — ${trasaRuchuStref(e)}`;
    } else {
      text = describeEvent(e);
      if (!text) return;
    }
    // Faza tylko razem z akcją (uwaga A).
    if (pendingBotPhase) {
      pushBotMove(pendingBotPhase);
      pendingBotPhase = null;
    }
    // Kartę do podglądu bierzemy z samego zdarzenia (cardId) albo z obiektu,
    // którego zdarzenie dotyczy — UI pokaże jej skan ze Scryfalla.
    let cardId = null;
    // Ślad audytowy (M123): zapamiętujemy, że skan ZOSTAŁ ZDJĘTY z powodu
    // ukrytej strefy. Testy regresyjne sprawdzają dzięki temu intencję, a nie
    // tylko brak `cardId` (który może wynikać z całkiem innego powodu).
    let hiddenDestination = null;
    if (BOT_MOVE_CARD_EVENTS.has(e.type)) {
      cardId = e.cardId ?? e.object?.cardId ?? e.sourceCardId ?? null;
      if (!cardId && e.objectId) cardId = state.objects.get(e.objectId)?.cardId ?? null;
      // M100 (BUG A): skan karty face-down PRZECIWNIKA to wyciek nazwy
      // (morph na stosie/stole jest bezimienny — CR 708.2). Odsłonięty przy
      // zmianie strefy (grób/exile — śmierć, kontruj) nazywać wolno
      // (CR 708.8/708.9) — dlatego patrzymy na ŻYWY zakryty obiekt albo
      // flagę faceDown samego zdarzenia, nie na samo cardId.
      if (cardId) {
        // M264 (Żywy Tester, partia 4002): `trigger_resolved` niesie
        // `objectId` WYDELETOWANEGO wpisu ze stosu (l. trackStack) — skan
        // źródła triggera przechodziłby bramkę jako „niezakryty", a cardId
        // (realne!) wyciekał do miniatury przy „trigger się rozstrzyga".
        // Źródło jedzie w `sourceId` (M258/W12) — obejmujemy je w tej samej
        // bramce co żywy obiekt (reguła M100: face-down ⇒ bez nazwy/skanu).
        const hiddenLive = [e.objectId, e.object?.id, e.sourceId]
          .filter((id) => id != null)
          .map((id) => state.objects.get(id))
          .some((o) => o?.faceDown && o.controllerId !== HUMAN_ID);
        const explicitFaceDown = e.faceDown === true && e.playerId !== HUMAN_ID;
        if (hiddenLive || explicitFaceDown) cardId = null;
      }
      // M123 (zgłoszenie właściciela): modal „Rozgrywka" pokazywał SKAN karty
      // przy wpisie „Nieprzyjaciel dobiera kartę". TEKST poprawnie ukrywał
      // nazwę (FoW), ale miniaturka szła obok tekstu z `e.object.cardId`
      // i zdradzała dokładnie tę kartę, którą bot wziął do RĘKI — czyli
      // informację ukrytą (CR 400.2). Właściciel rozpoznał ilustracje jako
      // „swoje", bo obie talie mają te same landy; w istocie to był podgląd
      // ręki przeciwnika.
      //
      // Reguła generyczna: karta wędrująca do UKRYTEJ strefy przeciwnika
      // (ręka, biblioteka) nie ma prawa do miniaturki. Grób i wygnanie są
      // jawne (CR 400.2) — tam skan zostaje.
      if (cardId && e.playerId != null && e.playerId !== HUMAN_ID) {
        const destination = e.object?.zone
          ?? (e.object?.id ? state.objects.get(e.object.id)?.zone : null);
        if (destination === 'hand' || destination === 'library') {
          cardId = null;
          hiddenDestination = destination;
        }
      }
    }
    pushBotMove({ type: e.type, text, cardId, hiddenDestination });
  }

  // Filter: only record bot events in the modal
  function isHumanEvent(e) {
    return (e.playerId ?? e.object?.controllerId ?? e.sourceControllerId) === HUMAN_ID;
  }

  // Pauza po każdym istotnym zagraniu bota (decyzja właściciela 2026-08-05):
  // gdy `pauseOnBotMoves` jest włączone, sesja zatrzymuje się po zagraniu,
  // którego strumień zdarzeń niesie BOT_PAUSE_EVENTS, i czeka na klik
  // (session.continueBotPlay). Domyślnie wyłączone, żeby konsumenci
  // synchroniczni (testy, narzędzia) zachowali dotychczasowy przebieg.
  const pauseOnBotMoves = config.pauseOnBotMoves === true;
  let awaitingBotAck = false;
  // F-OGŁ (pozycja 2 z handoffu 2026-11-06-audyt-pr180): czy trwa JEDNOSTKA
  // OGŁOSZEŃ płatności kreatora many. Płatność to SEKWENCJA komend człowieka
  // (tap_for_mana × N → pass drenażu → commit), a polityka „jedna komenda =
  // jedna jednostka modala Rozgrywka" czyściła bufor przy każdej z nich —
  // drugie tapnięcie gubiło ogłoszenie triggera, commit wycierał skutki
  // drenażu (mielenia z Chronic Flooding). Komendy z `paymentUnit` doklejają
  // się do jednej jednostki; zamyka ją commit ('end') albo pierwsza zwykła
  // komenda (samonaprawa po anulowaniu kreatora).
  let wizardPaymentUnitOpen = false;
  let isBotAdvancing = false;
  // M261 (korekta właściciela 2026-08-31): silnik generuje w JEDNYM execute
  // cały strumień granicy tury (`turn_started` + untapy + upkeep + triggery).
  // STOP ma być ZARAZ PO NAGŁÓWKU — zdarzenia idące za nim w tym samym
  // strumieniu odkładamy i wypuszczamy dopiero po „Rozumiem" (continueBotPlay),
  // żeby modal nie pokazywał „Faza: Podtrzymanie" przed pauzą.
  // Trzymamy też kontekst `botActing` z momentu odkładania: ogon po nagłówku
  // z ruchu bota ma wejść do modala (jak wcześniej), a ogon z auto-passu
  // człowieka — nie (bramka noteBotMove dla zdarzeń spoza ruchu bota stoi).
  let deferredTurnTail = { botActing: false, events: [] };
  /**
   * Undo (zlecenie właściciela 2026-11-06): migawki „początku tury” — po
   * jednej na turę, nagrywane w chwili obowiązkowej pauzy po nagłówku
   * „Tura N — …” (M261). Migawka pamięta WSZYSTKO, co sesja wie o partii
   * w tym punkcie: liczbę wykonanych komend (prefiks replayu — ADR 0005),
   * treść logu, przebieg tur, bufor modala „Rozgrywka” (z nagłówkiem tury),
   * odłożony ogon upkeep/draw (`deferredTurnTail`) i stan pomocniczych
   * buforów. `undoToTurnStart()` odtwarza stan z ziarna + prefiksu komend
   * (determinizm zapisu, ADR 0005) i przywraca resztę z migawki — gra stoi
   * dokładnie tak, jak stała po raz pierwszy: otwarty panel „Rozgrywka”
   * z „Tura N — …” i przyciskiem „Rozumiem”.
   *
   * JEDNA migawka na turę (guard numer+gracz): pauza nagłówka i ewentualna
   * pauza własnego dobrania (M100/E8) to wciąż TEN SAM „początek tury N” —
   * kolejne kliknięcia Undo mają schodzić do poprzednich tur, nie kręcić
   * się w pętli w jednej.
   */
  const turnCheckpoints = [];
  // Uwaga D/E: prawda tylko w gałęzi BOTA w advance() — botMoves/pauza dotyczą
  // wyłącznie ruchu bota, nie auto-passu faz człowieka.
  let botActing = false;

  /**
   * Wspólny strumień auto-przewijania (ruch bota, auto-resolve walki,
   * auto-pass człowieka): logowanie opisanych zdarzeń + bufor modala
   * + przebieg tur. Zwraca, czy strumień niosł zdarzenie pauzowalne
   * (istotne zagranie / zmiana strefy). Historia: rozstrzygnięcia stosu przy
   * auto-passie wcześniej NIE trafiały do logu ani przebiegu tur — teraz
   * są ujęte tą samą ścieżką co ruchy bota.
   */
  function streamAutoEvents(events) {
    let significant = false;
    // M261 (korekta właściciela 2026-08-31): strumień silnika może nieść CAŁĄ
    // granicę tury w jednym execute (turn_started → untapy → upkeep → triggery).
    // Pauza ma być ZARAZ PO NAGŁÓWKU — przetwarzamy zdarzenia tylko do włącznie
    // nagłówka, resztę odkładamy (`deferredTurnTail`) i wypuszczamy po „Rozumiem".
    for (let i = 0; i < events.length; i += 1) {
      const e = events[i];
      // M151: główny log gracza nie przyjmuje szumu (mana/fazy) — patrz
      // MAIN_LOG_NOISE. noteBotMove/recordTurnEvent mają własne bramki.
      if (MAIN_LOG_NOISE.has(e.type)) {
        const header = phaseHeaderFor(e);
        if (header) sessionLog('event', header);
        // J: tapnięcie na manę ma WŁASNY wpis w logu stołu (szum modala
        // „Rozgrywka” zostaje bez zmian — patrz `logManaSource`).
        logManaSource(e);
        noteBotMove(e); recordTurnEvent(e); continue;
      }
      // Zgłoszenie właściciela E2: prompt decyzji BOTA nie należy do logu
      // gracza (idzie do sekcji ruchu bota — noteBotMove niżej).
      const text = isBotDecisionPrompt(e) ? null : describeEvent(e);
      if (text) sessionLog('event', text);
      noteBotMove(e);
      recordTurnEvent(e);
      emitCastEvent(e);
      emitTransformEvent(e);
      // A (zgłoszenie właściciela 2026-09-10): auto-pass BOTA może jedynie
      // rozstrzygać czar CZŁOWIEKA (bot spasował bez odpowiedzi) — to nie
      // jest „istotne zagranie bota". Pauza na własnym rozstrzygającym się
      // czarze („Zagrywasz X / wchodzi / zostaje rozstrzygnięty" jako jedyna
      // treść modala) to szum, który stawia grę w pół tury i prowokuje
      // klikanie W TRAKCIE pauzy (a to zjada nagłówki tur — patrz niżej
      // i M261). Istotne są zdarzenia, których kontrolerem NIE jest człowiek;
      // wpis do bufora i tak zostaje (noteBotMove), tylko nie wymusza pauzy.
      // Kontroler wyprowadzamy jak trackStack: zdarzenie → obiekt w stanie.
      if (BOT_PAUSE_EVENTS.has(e.type)) {
        const ctrl = e.controllerId ?? e.playerId
          ?? state.objects.get(e.objectId ?? e.sourceId)?.controllerId ?? null;
        if (ctrl !== HUMAN_ID) significant = true;
      }
      // M157/D: koniec blokady stun ma być WIDOCZNY na stole. (a) zdjęcie
      // licznika stun = pauza (gracz widzi zejście licznika na kaflu);
      // (b) pierwszy untap po stunie = pauza z jawnym wpisem w modalu —
      // object_untapped to normalnie szum (BOT_MOVE_NOISE), więc bez tego
      // bufor pauzy byłby pusty (L24), a kafel zostałby narysowany
      // tapowany aż do okna ataku.
      if (e.type === 'counter_removed' && e.counter === 'stun') {
        stunLockedObjectIds.add(e.objectId);
        significant = true;
      } else if (e.type === 'object_untapped' && stunLockedObjectIds.has(e.objectId)) {
        stunLockedObjectIds.delete(e.objectId);
        significant = true;
        pushBotMove({
          type: 'object_untapped',
          text: `${nameOfObject(e.objectId)} odkręca się (koniec liczników ${counterLabelGen('stun')})`,
          cardId: e.cardId ?? null,
        });
      }
      // M100/E8: bez pauzy własna linia dobrania zginęłaby wyczyszczona
      // przez następną komendę gracza (apply czyści bufor) — komunikat
      // pojawia się na starcie własnej tury jak ruch bota.
      if (e.type === 'card_drawn' && e.playerId === HUMAN_ID) significant = true;
      // M261: granica tury (też `game_started` — otwarcie tury 1) w tym
      // strumieniu — pauza PO nagłówku, zdarzenia zza nagłówka odkładamy.
      if (e.type === 'turn_started' || e.type === 'game_started') {
        deferredTurnTail = { botActing, events: events.slice(i + 1) };
        return true;
      }
    }
    // M261 (korekta właściciela 2026-08-31): granica tury = obowiązkowa
    // pauza ZARAZ PO nagłówku. Sygnał niesie samo zdarzenie `turn_started`
    // (a nie stan bufora — stary `botTurnSplit` zawodził przy autopass
    // bez komend, gdzie bufor bywał pusty i cała tura bota leciała bez
    // zatrzymania). Nagłówek jest już w buforze (noteBotMove).
    return significant;
  }

  /**
   * M261 (korekta właściciela 2026-08-31): wypuszcza ogon strumienia, który
   * silnik wygenerował w tym samym execute co nagłówek tury (untapy, upkeep,
   * triggery). Zwraca, czy ogon niósł zdarzenie pauzowalne (wtedy gracz
   * dostaje kolejny blok modala — np. „Faza: Podtrzymanie" + upkeep — zamiast
   * widzieć go przed pauzą po nagłówku).
   */
  function flushDeferredTurnTail() {
    if (deferredTurnTail.events.length === 0) return false;
    const { botActing: wasBotActing, events: tail } = deferredTurnTail;
    deferredTurnTail = { botActing: false, events: [] };
    const prevBotActing = botActing;
    botActing = wasBotActing;
    try {
      return streamAutoEvents(tail);
    } finally {
      botActing = prevBotActing;
    }
  }

  /**
   * Undo: zapisuje migawkę „początku tury”, jeżeli sesja właśnie stanęła
   * w pauzie z nagłówkiem tury w buforze (`botPauseAtTurnBoundary`). Wołane
   * z każdego miejsca, które uzbraja pauzę (`apply`, `advance`) — no-op,
   * gdy pauza dotyczy zwykłego zagrania bota albo migawka tej tury już jest.
   */
  function noteTurnBoundaryPause() {
    if (!awaitingBotAck) return;
    if (!botMoves.some((m) => m.type === 'turn_started')) return;
    const last = turnCheckpoints.at(-1);
    if (last && last.turnNumber === state.turn.number
      && last.activePlayerId === state.turn.activePlayerId) return;
    turnCheckpoints.push({
      turnNumber: state.turn.number,
      activePlayerId: state.turn.activePlayerId,
      commandsCount: state.commands.length,
      log: log.slice(),
      logTurns: logTurns.slice(),
      turnHistory: turnHistory.slice(),
      currentTurn: { ...currentTurn, lines: currentTurn.lines.slice() },
      lastLoggedPhase,
      reasoning: reasoning.slice(),
      botMoves: botMoves.slice(),
      deferredTurnTail: deferredTurnTail
        ? { botActing: deferredTurnTail.botActing, events: deferredTurnTail.events.slice() }
        : null,
      stackObjects: new Set(stackObjects),
      stunLockedObjectIds: new Set(stunLockedObjectIds),
      lastBotPhaseKey,
      pendingBotPhase: pendingBotPhase ? { ...pendingBotPhase } : null,
      lastBotMoveWasSearchResolved,
      awaitingArtAck,
    });
  }

  /**
   * Prowadzi partię do przodu: ruchy bota i auto-przewijanie okien człowieka
   * bez realnej decyzji (sam pass, puste deklaracje, rozstrzyganie walki).
   * Zatrzymuje się na pierwszym z: koniec partii, okno decyzyjne człowieka
   * albo — przy włączonym pauseOnBotMoves — istotne zagranie z pauzą
   * (`awaitingBotAck`, wznowienie przez continueBotPlay).
   */
  function advance() {
    let guard = 0;
    awaitingBotAck = false;
    isBotAdvancing = true;
    while (state.status === 'active') {
      if (guard++ > 5000) throw new Error('advance: brak postępu sesji');
      // M254/C: warstwa grafik (tryb wysoko-graficzny) wstrzymuje grę — bez
      // tego pętla przelatywała przez kolejne rzuty i gracz widział tylko
      // ostatni (a własny znikał w tej samej komendzie).
      if (awaitingArtAck) { isBotAdvancing = false; return; }
      // M261 (korekta właściciela 2026-08-31): ogon strumienia po nagłówku
      // tury (np. „Faza: Podtrzymanie" + upkeep z tego samego execute) był
      // odłożony przy pauzie po nagłówku — wypuszczamy go PRZED kolejnym
      // ruchem, żeby kolejność zdarzeń w logu i modalu się nie popsuła.
      // (Przy włączonej pauzie tail może być niepusty tylko po continueBotPlay;
      // przy wyłączonej — bo turn_started nie pauzuje — tutaj, w tej samej
      // pętli, jeszcze przed następnym execute.)
      if (flushDeferredTurnTail() && pauseOnBotMoves) {
        awaitingBotAck = true;
        noteTurnBoundaryPause();
        isBotAdvancing = false;
        return;
      }
      if (state.turn.priorityPlayerId === BOT_ID) {
        const helpers = { simulate: makeSimulate(state) };
        const cmd = bot.chooseCommand(playerView(state, BOT_ID), helpers);
        captureBotReasoning();
        botActing = true;
        const result = execute(state, cmd);
        if (!result.ok) throw new Error(`Bot wybrał nielegalną komendę: ${result.events[0]?.reason}`);
        const significant = streamAutoEvents(result.events);
        botActing = false;
        if (pauseOnBotMoves && significant) {
          awaitingBotAck = true;
          // Undo: komenda bota potrafi sama otworzyć nową turę (pass bota
          // kończący jego turę) — wtedy pauza niesie nagłówek „Tura N — Ty”.
          noteTurnBoundaryPause();
          isBotAdvancing = false;
          return;
        }
        continue;
      }
      const view = playerView(state, HUMAN_ID);
      if (hasMeaningfulDecision(view)) { isBotAdvancing = false; return; }
      // Rozstrzygnięcie walki idzie automatycznie (pass jest tam zablokowany).
      const resolve = view.legalCommands.find((cmd) => cmd.type === 'resolve_combat');
      if (resolve) {
        const result = execute(state, resolve);
        if (!result.ok) throw new Error(`Auto-resolve odrzucony: ${result.events[0]?.reason}`);
        // Uwaga E (2026-08-11): pauza dotyczy ruchów BOTA — auto-resolve walki
        // CZŁOWIEKA nie otwiera „Ruchu przeciwnika". Log/botMoves mimo to
        // zbieramy (streamAutoEvents); significant ignorujemy.
        streamAutoEvents(result.events);
        continue;
      }
      // M180/Z4: blokująca decyzja OPCJONALNA z wyciszonymi wariantami —
      // pass nie jest oferowany (decyzja blokuje), więc auto-pass wykonuje
      // wariant rezygnacji (decline/skip) zamiast wywracać sesję wyjątkiem.
      if (!view.legalCommands.some((cmd) => cmd.type === 'pass_priority')) {
        // M186/Z3: „zakończ” pętli opcjonalnej (Epic Experiment, devour)
        // niesie done: true — to też czysta rezygnacja.
        const resign = view.legalCommands.find((cmd) => cmd.decline === true || cmd.skip === true || cmd.done === true);
        if (resign) {
          const declined = execute(state, resign);
          if (!declined.ok) throw new Error(`Auto-decline odrzucony: ${declined.events[0]?.reason}`);
          streamAutoEvents(declined.events);
          continue;
        }
      }
      // M205 (audyt PR #77): auto-pass przy NIEPUSTYM stosie to moment, w
      // którym gracz formalnie dostał priorytet i go oddał (CR 117.3b/117.4) —
      // czar bota rozstrzyga się dopiero po tym passie. Dotąd nie zostawiał
      // po sobie ŻADNEGO śladu, więc z logu i transkryptu nie dało się
      // odróżnić „gracz oddał priorytet, bo nie miał odpowiedzi" od „stół
      // pominął okno na odpowiedź" — detektor `detectNoResponseWindow`
      // zgłaszał to jako podejrzenie (Withstand, Toll of the Invasion,
      // Courage in Crisis). Klasa L24: skutek bez śladu nie istnieje dla
      // gracza. Notujemy wpis BEZ pauzy — pauza w tym miejscu pogarszała
      // inne przebiegi (pomiar M204), a informacja i tak jest w logu.
      const stackBeforePass = state.zones.stack.length;
      const pass = execute(state, { type: 'pass_priority', playerId: HUMAN_ID });
      if (!pass.ok) throw new Error(`Auto-pass odrzucony: ${pass.events[0]?.reason}`);
      if (stackBeforePass > 0) {
        sessionLog('event', 'Auto-pass: nie masz odpowiedzi — oddajesz priorytet, stos się rozstrzyga');
      }
      // Uwaga E: auto-pass faz CZŁOWIEKA (koniec tury, cleanup) nie pauzuje —
      // „Brak akcji"/modale ruchu przeciwnika w środku własnej tury (audyt:
      // auto-pass zatrzymał się w Głównej 2 po wyciszeniu opcji).
      //
      // M252 (audyt Żywym Testerem, seed 127): ...ALE strumień passa może
      // nieść PRZEJŚCIE GRANICY TURY — wtedy wypadają tu `turn_started` i
      // (auto)card_drawn własnego dobrania. M100/E8 oznacza to dobranie jako
      // `significant` właśnie po to, by para „Tura N — Ty" + „Dobierasz"
      // nie zginęła bezalarmowo: dotąd `significant` czytała tylko gałąź
      // bota, więc przy „cichej" turze bota bufor dokładał nagłówek+dobranie
      // BEZ pauzy, a najbliższa komenda człowieka (apply) czyściła obie linie
      // przed jakimkolwiek pokazaniem. Pauza uruchamia się tu TYLKO gdy
      // stream niósł istotne zdarzenie turnowe (dobranie człowieka / stun),
      // zgodnie z ustalonym kontraktem — zwykły pass: bez zmian.
      const passSig = streamAutoEvents(pass.events);
      if (pauseOnBotMoves && passSig) {
        awaitingBotAck = true;
        // Undo: auto-pass kończący turę człowieka otwiera turę bota —
        // pauza z nagłówkiem „Tura N — Nieprzyjaciel” to początek tury N.
        noteTurnBoundaryPause();
        isBotAdvancing = false;
        return;
      }
    }
  }

  /**
   * M201/N1b (zgłoszenie właściciela): pętla bota może rzucić wyjątkiem
   * (w przeglądarce zrobił to debug `process.env` — M201/N1). Taki wyjątek
   * NIE MOŻE wyjść poza sesję: w UI leciał przez handler kliknięcia, więc
   * render się nie wykonywał, log milczał, a stan gry był już po komendzie
   * gracza — stół wyglądał na zawieszony („nic się nie dzieje”, a drugi klik
   * dawał `mulligan_not_your_decision`). Klasa L24: skutek bez śladu nie
   * istnieje dla gracza.
   *
   * Awarię ZGŁASZAMY (log + pole `internalError`), nie maskujemy: partia się
   * zatrzymuje w miejscu, w którym pętla padła, ale gracz wie dlaczego i może
   * wyeksportować replay.
   */
  function advanceGuarded() {
    try {
      advance();
      return null;
    } catch (error) {
      const message = error?.message ?? String(error);
      isBotAdvancing = false;
      botActing = false;
      awaitingBotAck = false;
      sessionLog('rejection', `Błąd wewnętrzny stołu: ${message}. Partia zatrzymana — wyeksportuj zapis i zgłoś problem.`);
      return message;
    }
  }

  /**
   * Czy człowiek ma teraz realną decyzję? Sam pass, samo tapnięcie lądu,
   * pusta deklaracja ataku/bloków i rozstrzygnięcie walki bez odpowiedzi
   * NIE są decyzją — auto-pass ma przewijać sekcje tury, w których gracz
   * nie może zrobić nic sensownego (untap, upkeep, własne puste main itd.).
   *
   * Źródłem prawdy jest wyłącznie PlayerView.legalCommands — to engine
   * (a nie heurystyki UI) decyduje, co jest wykonalne: oferty rzutów idą
   * po manie PRODUKOWALNEJ z auto-tapem (M34) i po kolorowej walidacji
   * many (M41), a zdolności/cele — po pełnej legalności. Historia: sesja
   * liczyła „potencjał" ręcznie (mana za nietapnięte landy, bez kolorów)
   * i zatrzymywała grę w oknach, gdzie gracz miał tylko pass — np. biała
   * karta w ręce przy samych górach (pip koloru niespłacalny) albo zdolność
   * z wymaganiami, których engine nie oferuje. Takie okna to fałszywe
   * pozytywy: gracz klikał „Dalej" w każdej sekcji tury.
   */
  function hasMeaningfulDecision(view) {
    // M2 (Revealing Wind): nowa kombinacja celów trwale przerywa wyciszenie
    // grupy PRZED oceną okna — inaczej powrót planszy do dawnego układu
    // (nowe stworzenie zdąży wejść i zginąć) przywracałby auto-pass bez
    // decyzji gracza, bo stare klucze zawierały dokładny zestaw celów.
    interruptMutesOnNewTargetCombination(view, ignoredOptionKeys, muteTargetCombinationsSeen);
    return hasMeaningfulDecisionOf(view, {
      isIgnored: (cmd) => ignoredOptionKeys.has(commandOptionKey(cmd)),
      // J: czysta zdolność many (CR 605.1a) to ta sama oferta, której NIE ma
      // panel (render.js → engine `isPureManaAbilityCommand`). Jedno źródło
      // predykatu dla panelu i auto-passu (L41).
      isManaOnly: (cmd) => {
        const object = state.objects.get(cmd.objectId);
        // Deskryptory z rejestru to fallback dla obiektów, których stan nie
        // niesie zdolności (tokeny tworzone poza katalogiem) — ten sam zestaw
        // danych, którego używa panel (render.js → session.abilitiesOf).
        const fallback = object?.cardId ? registry.get(object.cardId)?.abilities ?? null : null;
        // Audyt PR #164 (A-1): `state` jest OBOWIĄZKOWYM argumentem — predykat
        // czyta zdolność przez `activatableAbilities(state, obj)`, które bez
        // stanu nie widzi warstwy `grantedActivatedAbilities` (statyki nadające
        // zdolności, `scope.grantsAbilities`). Panel przekazuje `session.state`
        // (render.js:941), więc auto-pass musi tak samo, inaczej oba czytają
        // różne listy zdolności (L41) i gracz widzi zatrzymany auto-pass bez
        // żadnego przycisku w panelu.
        return isPureManaAbilityCommand(cmd, object, fallback, state);
      },
    });
  }

  sessionLog('system', `Nowa partia (seed ${seed}). Powodzenia!`);
  // Log ręki startowej gracza (A) – FoW: pokazujemy tylko własną rękę, nie przeciwnika.
  {
    const humanHandIds = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === HUMAN_ID);
    const humanHandNames = humanHandIds.map((id) => nameOf(state.objects.get(id)?.cardId)).filter(Boolean);
    if (humanHandNames.length > 0) {
      sessionLog('system', `Ręka startowa ${PLAYER_NAMES[HUMAN_ID]}: ${humanHandNames.join(', ')}`);
    }
    const botHandCount = state.zones.hand.filter((id) => state.objects.get(id)?.controllerId === BOT_ID).length;
    if (botHandCount > 0) {
      sessionLog('system', `Ręka startowa ${PLAYER_NAMES[BOT_ID]}: ${botHandCount} ${polishPluralCount(botHandCount, 'karta', 'karty', 'kart')}`);
    }
  }
  advance();

  const exposed = {
    get state() { return state; },
    nameOf,
    nameOfObject,
    nameOrdinalSuffix,
    // M200/B (uwaga właściciela): nazwy kart w logu są klikalne (M167/E2) —
    // render.js czyta tę mapę, żeby owinać nazwy w <span class="log-card">.
    // Karta NIGDY nie działała, bo mapa istniała tylko w closure sesji
    // (klasa L5: test testował funkcję z rękodziełem, nie wiring).
    cardIdByName,
    /** Kolory karty (do akcentów w UI); nieznane id → pusta lista. */
    colorsOf(cardId) {
      return colorsById.get(cardId) ?? [];
    },
    cardDetails(cardId) {
      const card = registry.get(cardId);
      if (card) return card;
      // M173/B: tokeny (cardId token_*) nie są kartami rejestru — kafel
      // i pełny ekran dostają druk Scryfalla z mapy TOKEN_IMAGES.
      const tokenImage = TOKEN_IMAGES[cardId];
      return tokenImage ? { imageUri: tokenImage } : null;
    },
    abilitiesOf(cardId) {
      const card = registry.get(cardId);
      return card?.abilities ?? [];
    },
    log,
    /** Zgłoszenie C: wpisy logu z numerem tury i aktywnym graczem. */
    logEntries,
    /** Zgłoszenie C: tury w logu + etykiety dla selecta („Tura N — …"). */
    logTurnEntries,
    /** Zgłoszenie C: tekst całej partii z logu (zakres domyślny w panelu). */
    logTextAll,
    /** Zgłoszenie C: tekst jednej wybranej tury logu. */
    logTextFor,
    /** M348/F10: komunikat UI, bez podszywania się pod zdarzenie silnika. */
    logSystem(text) { sessionLog('system', text); },
    reasoning,
    /** E1 planu 2026-09-07: licznik „akcji bez wyceny” bota (typ → trafienia). */
    botUnvaluedDecisions() {
      return typeof bot.unvaluedDecisions === 'function' ? bot.unvaluedDecisions() : {};
    },
    /** Istotne ruchy bota od ostatniego okna decyzji człowieka (M18). */
    botMoves,
    /** Czyści bufor po pokazaniu go graczowi. */
    clearBotMoves() { botMoves.length = 0; lastBotPhaseKey = null; pendingBotPhase = null; lastBotMoveWasSearchResolved = false; },
    /**
     * UWAGA D (2026-09-25b): konsumpcja przeczytanego PREFIKSU bufora —
     * `n` pierwszych pozycji znika, reszta (w tym niepokazane wpisy i ewentualny
     * nagłówek tury, kontrakt M261) zostaje na własny blok modala. Bez tego
     * „Rozumiem" kasowało CAŁY bufor i każdy skutek docierający po renderze
     * przepadał (najbliższe `apply()` czyściło to, co zdążyło dojść).
     */
    consumeBotMoves(n = 0) {
      const count = Number.isInteger(n) && n > 0 ? Math.min(n, botMoves.length) : 0;
      if (count > 0) botMoves.splice(0, count);
      return botMoves.length;
    },
    /** Pełne tury w kolejności zakończenia (M25, sekcja „Przebieg tur"). */
    turnHistory,
    /** Tekst N ostatnich pełnych tur (1–2) dla AI — imiona Czarodziejka/Nieprzyjaciel. */
    turnHistoryText,
    turnHistoryEntries,
    turnHistoryTextFor,
    turnHistoryTextAll,
    exportReplayText() {
      return serializeReplay(replayFromState(state));
    },
    view() {
      return playerView(state, HUMAN_ID);
    },
    /**
     * M103 (L15): fingerprint surowego stanu — mostek diagnostyczny dla
     * Żywego Testera (window.__mtgDebug, artefakt otwarty z ?tester=1).
     * Służy do weryfikacji, czy kliknięcie cokolwiek zmieniło (applied).
     */
    debugFingerprint() {
      return stateFingerprint(state);
    },
    /**
     * M103 (L15): sonda „oferta bez skutku" — komenda z panelu (po kluczu
     * commandOptionKey) wykonana na KLONIE stanu z pasywnym przeciwnikiem;
     * opis skutku dla detektora detectNoEffectOffers. Nigdy nie dotyka
     * prawdziwej partii — klon jest w pełni niezależny (structuredClone).
     */
    probeCommandEffect(optionKey) {
      const view = playerView(state, HUMAN_ID);
      const cmd = view.legalCommands.find((c) => commandOptionKey(c) === optionKey);
      if (!cmd) return { ok: false, reason: 'option_not_found' };
      if (cmd.type === 'pass_priority' || cmd.type === 'concede') {
        return { ok: false, reason: 'pass_or_concede' };
      }
      return probeCommandEffect(state, cmd);
    },
    /** Wykonuje komendę człowieka przez protokół; zwraca { ok, reason?, botPause? }. */
    apply(cmd, { holdPriority = false, paymentUnit = null } = {}) {
      // M90 (bug B, zgłoszenie właściciela 2026-08-14): stan sesji zmienia
      // WYŁĄCZNIE zaakceptowana komenda. Wcześniej `apply` czyścił bufor
      // modala i kasował pauzę bota PRZED `execute()` — gdy engine odrzucił
      // komendę (`not_priority`, bo priorytet miał bot wstrzymany pauzą),
      // gracz zostawał bez pauzy i bez „▶ Wznów grę bota": w legalCommands
      // było samo `concede`, czyli ekran „Poddaj partię" bez wyjścia.
      const result = execute(state, cmd);
      if (!result.ok) {
        sessionLog('rejection', `Ruch odrzucony: ${rejectionReasonLabel(result.events[0]?.reason)}`);
        return { ok: false, reason: result.events[0]?.reason };
      }
      // Modal „Ruch bota" ma pokazywać odpowiedź na TEN ruch gracza,
      // a nie historię od początku partii.
      // M100/E8: zapamiętaj niepokazany nagłówek tury (para z dobraniem —
      // patrz niżej). Zwykła odpowiedź na komendę historii nagłówków nie
      // zatrzymuje (M90 stoi).
      // M252 (audyt Żywym Testerem, seed 127): `find` łapało NAJSTARSZY
      // nagłówek w buforze. Gdy poprzednia tura bota nie wymagała pauzy
      // (modal nieczyny → bufor nie był opróżniany), w buforze siedziało
      // już „Tura N — Nieprzyjaciel", a „Tura N+1 — Ty" leżała dalej (za
      // triggerem upkeepu). Guard `startsWith(Tura N+1)` odpadał i para
      // nagłówkowa własnej tury ginęła przy czyszczeniu bufora. Przywracamy
      // nagłówek BIEŻĄCEJ tury (po numerze), nie „pierwszy z brzegu".
      // A (zgłoszenie właściciela 2026-09-10): komenda potrafi przyjść
      // W TRAKCIE niepotwierdzonej pauzy (ekran dotykowy: podwójne
      // tapnięcie, przycisk z poprzedniego renderu). Taka komenda NIE może
      // skasować niepokazanej zawartości bufora — czeka tam m.in. nagłówek
      // „Tura N — …" (kontrakt M261: nagłówek tury jest OBOWIĄZKOWY
      // i NIEpomijalny; zgłoszenie: „moja tura przeleciała, ale gra nie
      // zatrzymała się, żeby mnie poinformować Tura X — Nieprzyjaciel").
      // Czyścimy tylko bufor już POKAZANY (pauza potwierdzona =
      // awaitingBotAck false); niepokazany zachowujemy i doklejamy do niego
      // skutek tej komendy — gracz dostanie wszystko jednym modalem.
      const hadPendingPause = awaitingBotAck;
      // F-OGŁ: komenda płatności kreatora DOKLEJA się do otwartej jednostki
      // ogłoszeń (paymentUnit: true w trakcie, 'end' na commicie) — bez
      // resetu bufora. Pierwszy krok płatności (jednostka zamknięta) przechodzi
      // przez zwykłe czyszczenie i JEDNOCZEŚNIE otwiera jednostkę.
      const joinPaymentUnit = paymentUnit === 'end' || (paymentUnit === true && wizardPaymentUnitOpen);
      let currentTurnHeader = null;
      if (!hadPendingPause && !joinPaymentUnit) {
        currentTurnHeader = botMoves.find(
          (m) => m.type === 'turn_started' && m.text?.startsWith(`Tura ${state.turn.number} — `),
        );
        botMoves.length = 0;
      }
      wizardPaymentUnitOpen = paymentUnit === true;
      // Konsument nie powinien aplikować komendy w trakcie pauzy (UI blokuje
      // ją modalem) — po UDANEJ komendzie niedokończoną pauzę zamykamy,
      // ale NIEpokazany bufor zostaje (wyżej) i gramy dalej.
      awaitingBotAck = false;
      let ownDraw = false;
      // M261 (korekta właściciela 2026-08-31): granica tury w strumieniu TEJ
      // komendy (własny pass kończący turę → turn_started nowej) wymusza
      // pauzę ZARAZ PO nagłówku, zanim bot ruszy. Sygnał niesie samo
      // zdarzenie turn_started — niezależnie od zawartości bufora.
      let turnStartedNow = false;
      for (let i = 0; i < result.events.length; i += 1) {
        const e = result.events[i];
        // M151: główny log gracza nie przyjmuje szumu (mana/fazy) — patrz
        // MAIN_LOG_NOISE; noteBotMove/recordTurnEvent mają własne bramki.
        if (MAIN_LOG_NOISE.has(e.type)) {
          const header = phaseHeaderFor(e);
          if (header) sessionLog('event', header);
          // J: to samo co w strumieniu auto (jedno źródło reguły).
          logManaSource(e);
          noteBotMove(e); recordTurnEvent(e); continue;
        }
        // Zgłoszenie właściciela E2: prompt decyzji BOTA nie należy do logu
        // gracza (idzie do sekcji ruchu bota — noteBotMove niżej).
        const text = isBotDecisionPrompt(e) ? null : describeEvent(e);
        if (text) sessionLog('event', text);
        // M100/E2 (symetria rozstrzygnięć): komenda CZŁOWIEKA też może
        // rozstrzygnąć stos (jego własny pass, pass bota po jego rzucie).
        // noteBotMove rejestruje rzut na stosie i wpuszcza do modala linie
        // z rodziny rozstrzygnięć; echo decyzji człowieka (jego własny rzut,
        // ląd) filtruje ta sama bramka co dotychczas.
        noteBotMove(e);
        recordTurnEvent(e);
        emitCastEvent(e);
        emitTransformEvent(e);
        // M100/E8: własne dobranie (klik „dobierz kartę" w kroku dobierania
        // albo dobranie z efektu rozstrzygniętego w tej komendzie) ma dać
        // komunikat w „Rozgrywka" (UX właściciela 2026-08-15).
        if (e.type === 'card_drawn' && e.playerId === HUMAN_ID) ownDraw = true;
        // M261: granica tury w tej komendzie — też game_started (tura 1).
        // Resztę strumienia (upkeep po nagłówku) odkładamy — pauza ma być
        // ZARAZ PO nagłówku, a ogon wychodzi po „Rozumiem" (advance → flush).
        if (e.type === 'turn_started' || e.type === 'game_started') {
          turnStartedNow = true;
          deferredTurnTail = { botActing, events: result.events.slice(i + 1) };
          break;
        }
      }
      // M261 (korekta właściciela 2026-08-31): pauza PO nagłówku nowej tury —
      // obowiązkowa, niezależnie od zawartości bufora (stara logika
      // `botTurnSplit` zależała od niepustego botMoves i ginęła przy
      // autopass/fazach bez komend). Nagłówek już jest w buforze (noteBotMove),
      // więc modal pokaże „Tura N — …" i zatrzyma grę przed ruchem bota.
      const turnStartedPause = pauseOnBotMoves && turnStartedNow;
      // Kreator zbiera manę w jednym oknie priorytetu, nawet gdy docelowa
      // aktywacja jest wyciszona. Anulowanie zostawia pulę; nowa akcja
      // albo jawny pass przywraca zwykłe automatyczne przewijanie.
      const internalError = turnStartedPause || holdPriority ? null : advanceGuarded();
      // M100/E8: modal własnego dobrania pokazuje parę nagłówkową tury
      // („Tura N — Ty" + „Ty dobiera: X"), nie samą linię — kontekst M98.
      //
      // M252 (audyt Żywym Testerem, seed 127): nagłówek był przywracany
      // tylko przy własnym dobraniu (ownDraw). Ale `turn_started` potrafi
      // wpaść do bufora PRZED pierwszą komendą tury — np. walka kończy
      // turę bota i advance w tej samej `apply` otwiera turę gracza
      // (nagłówek siedział w buforze już przy pierwszym ruchu T13, przed
      // dobraniem). Jeśli tym pierwszym ruchem było cokolwiek innego
      // (zdolność w upkeep!), drain kasował nagłówek raz na zawsze —
      // gracz widział „Dobierasz" bez „Tura N — Ty". Nagłówek w buforze
      // na starcie apply = NIGDY nie był pokazany (pokaz spłukuje bufor),
      // więc przywracamy go ZAWSZE — to kontekst tury (jak Faza:*), nie
      // treść odpowiedzi (M90 stoi: reszta historii nadal jest czyszczona).
      if (currentTurnHeader) {
        botMoves.unshift(currentTurnHeader);
      }
      // M261 (korekta właściciela 2026-08-31): nagłówek nowej tury jest
      // OBOWIĄZKOWY, a pauza następuje ZARAZ PO nim — zamiast zatrzymywać
      // PRZED granicą tury (stary `botTurnSplit`, który zawodził przy
      // autopass/fazach bez komend i chował nagłówek w held). Gramy dalej
      // dopiero po „Rozumiem" (continueBotPlay).
      if (pauseOnBotMoves && turnStartedNow) awaitingBotAck = true;
      else if (pauseOnBotMoves && ownDraw && !awaitingBotAck) awaitingBotAck = true;
      // Undo: komenda gracza może sama domknąć jego turę — pauza po
      // nagłówku nowej tury (M261) to punkt “początek tury N”.
      noteTurnBoundaryPause();
      // M254/C: `artPause` mówi UI, że po tej komendzie czeka warstwa grafik
      // (nie otwieraj modala „Ruch bota" — gracz ogląda teraz ilustracje).
      return { ok: true, botPause: awaitingBotAck, artPause: awaitingArtAck, ...(internalError ? { internalError } : {}) };
    },
    /**
     * Undo (zlecenie właściciela 2026-11-06): czy jest punkt “początek tury”,
     * do którego można cofnąć. Migawki powstają tylko przy pauzie granicy
     * (M261), więc bez `pauseOnBotMoves` cofanie nie ma punktu zaczepienia.
     */
    get canUndoTurn() { return turnCheckpoints.length > 0; },
    /**
     * Undo (zlecenie właściciela 2026-11-06, „Undo [←]”): cofa partiię do
     * początku tury — otwartego panelu „Rozgrywka” z nagłówkiem
     * „Tura N — Gracz X” i przyciskiem „Rozumiem”. Kolejne kliknięcia
     * schodzą do początku poprzednich tur, aż do początku meczu (tura 1).
     *
     * Mechanika (ADR 0005): stan gry odtwarzamy z TE SAMEGO ziarna i
     * prefiksu komend zapisanych w migawce — to ta sama gwarancja
     * determinizmu co przy wznawianiu zapisu partii. Resztę sesji (log,
     * przebieg tur, bufor modala, odłożony ogon upkeep) przywracamy
     * 1:1 z migawki, więc gra STOI dokładnie tak, jak stała, gdy tura
     * się otworzyła. Bot dostaje świeżą fabrykę z seedem przesuniętym
     * o liczbę odtworzonych komend (ta sama konwencja co `resumeReplayText`)
     * — cofnięta tura to alternatywna przyszłość, nie powtórka z gumy.
     *
     * Wyciszenia opcji (ignoredOptionKeys) i pamiątka kombinacji celów
     * zostają: to decyzje gracza na PARTIĘ, a identyfikatory obiektów
     * odtwarzają się deterministycznie (U, zgloszenie 2026-10-26).
     */
    undoToTurnStart() {
      if (turnCheckpoints.length === 0) return { ok: false, reason: 'nothing-to-undo' };
      const checkpoint = turnCheckpoints[turnCheckpoints.length - 1];
      // Odtworzenie prefiksu na ŚWIEŻYM stanie — bieżąca partia pozostaje
      // nietknięta, dopóki replay nie przejdzie w całości (fail-safe).
      const prefix = state.commands.slice(0, checkpoint.commandsCount);
      const fresh = setupCardMatch({ seed, players: names, decks, registry });
      const played = playReplay(createReplay(seed, prefix), () => fresh, execute);
      if (played.results.some((r) => !r.ok)) {
        sessionLog('system', 'Nie udało się cofnąć — zapis partii nie odtwarza się 1:1.');
        return { ok: false, reason: 'replay-failed' };
      }
      turnCheckpoints.pop();
      state = played.state;
      bot = botFactory(seed + 1 + prefix.length, botCtx);
      log.length = 0; log.push(...checkpoint.log);
      logTurns.length = 0; logTurns.push(...checkpoint.logTurns);
      turnHistory.length = 0; turnHistory.push(...checkpoint.turnHistory);
      currentTurn = { ...checkpoint.currentTurn, lines: checkpoint.currentTurn.lines.slice() };
      lastLoggedPhase = checkpoint.lastLoggedPhase;
      reasoning.length = 0; reasoning.push(...checkpoint.reasoning);
      botMoves.length = 0; botMoves.push(...checkpoint.botMoves);
      deferredTurnTail = checkpoint.deferredTurnTail
        ? { botActing: checkpoint.deferredTurnTail.botActing, events: checkpoint.deferredTurnTail.events.slice() }
        : { botActing: false, events: [] };
      stackObjects.clear();
      for (const id of checkpoint.stackObjects) stackObjects.add(id);
      stunLockedObjectIds.clear();
      for (const id of checkpoint.stunLockedObjectIds) stunLockedObjectIds.add(id);
      lastBotPhaseKey = checkpoint.lastBotPhaseKey;
      pendingBotPhase = checkpoint.pendingBotPhase ? { ...checkpoint.pendingBotPhase } : null;
      lastBotMoveWasSearchResolved = checkpoint.lastBotMoveWasSearchResolved;
      awaitingArtAck = checkpoint.awaitingArtAck === true;
      botActing = false;
      isBotAdvancing = false;
      // Pauza granicy tury stoi — UI otworzy panel „Rozgrywka” z nagłówkiem
      // „Tura N — …” i przyciskiem „Rozumiem” (jak przy zwykłym otwarciu tury).
      awaitingBotAck = true;
      sessionLog('system', `Cofnięto do początku tury ${checkpoint.turnNumber} — ${who(checkpoint.activePlayerId)}.`);
      return {
        ok: true,
        turnNumber: checkpoint.turnNumber,
        activePlayerId: checkpoint.activePlayerId,
        undoStepsLeft: turnCheckpoints.length,
      };
    },
    /** Sesja czeka na potwierdzenie istotnego zagraniu bota (klik gracza). */
    get botPausePending() { return awaitingBotAck; },
    /**
     * M261: bieżąca pauza przyszła TUŻ PO nagłówku nowej tury — bufor
     * modala zaczyna się od „Tura N — …". Relacja pomocnicza dla testów
     * i detektorów; pauza na granicy tury jest teraz ZAWSZE obowiązkowa
     * (korekta właściciela 2026-08-31).
     */
    get botPauseAtTurnBoundary() { return awaitingBotAck && botMoves.some((m) => m.type === 'turn_started'); },
    /** M254/C: gra wstrzymana przez warstwę grafik (tryb wysoko-graficzny). */
    get artPausePending() { return awaitingArtAck; },
    /**
     * M254/C: wznowienie po zamknięciu warstwy grafik. Zwalnia flagę i
     * prowadzi partię dalej — jeżeli po drodze pojawi się kolejny rzut,
     * obserwator znowu poprosi o pauzę (`awaitingArtAck` wraca na true).
     */
    continueArtPlay() {
      if (!awaitingArtAck) return { ok: true, artPause: false, botPause: awaitingBotAck };
      awaitingArtAck = false;
      // Zgłoszenie J (właściciel, 2026-11-07): strumień granicy tury zaczyna się
      // od zdarzeń DAY/NIGHT (transformacje DFC — `beginTurnStart` emituje je
      // PRZED `turn_started`), więc warstwa grafik uzbraja się JESZCZE PRZED
      // nagłówkiem nowej tury. Modal pauzy granicy (M261 — obowiązkowa) jest
      // wtedy tłumiony bramką `artPause` w UI, a `advance()` kasuje
      // `awaitingBotAck` NA WEJŚCIU — zamknięcie ilustracji zjadało pauzę
      // granicy i gra przetaczała się prosto do Main1 bota (pierwszy stop =
      // jego zagrywka). Warstwa grafik jest PREZENTACJĄ równoległą, nie
      // potwierdzeniem pauzy granicy: gdy po zamknięciu ilustracji czeka
      // niepotwierdzona pauza, której blok zawiera nagłówek tury (ta sama
      // klasyfikacja co `botPauseAtTurnBoundary`), gra ma nadal STÁĆ — UI
      // pokaże modal z nagłówkiem i czeka na „Rozumiem”. Pauza rzutu bez
      // nagłówka tury (M254/C — warstwa zastępuje modal przy rzucie) dalej
      // jest konsumowana przez obejrzenie ilustracji, bez zmian.
      if (awaitingBotAck && botMoves.some((m) => m.type === 'turn_started')) {
        return { ok: true, artPause: false, botPause: true };
      }
      const internalError = advanceGuarded();
      return { ok: true, artPause: awaitingArtAck, botPause: awaitingBotAck, ...(internalError ? { internalError } : {}) };
    },
    /**
     * Wznawia grę po pauzie na istotnym zagraniu bota: rozgrywa kolejne ruchy
     * do następnej pauzy albo okna decyzyjnego człowieka (klik = „rozumiem").
     * Bez pauzy jest no-op.
     */
    continueBotPlay() {
      if (!awaitingBotAck) return { ok: true, botPause: false };
      const internalError = advanceGuarded();
      return { ok: true, botPause: awaitingBotAck, ...(internalError ? { internalError } : {}) };
    },
    /**
     * Feature 2026-08-11: po zmianie zbioru wyciszonych opcji przewija grę,
     * jeśli bieżące okno człowieka nie ma już żadnej nie-wyciszonej decyzji
     * (auto-pass do następnego realnego okna / tury bota). No-op, gdy okno
     * nadal wymaga decyzji.
     */
    recheckAutoPass() {
      // Zgłoszenie właściciela 2026-11-25 + decyzja Bug #1 (2026-08-08):
      // pauza modala „Rozgrywka" (także po X — wtedy plansza jest żywa)
      // czeka na jawnne Rozumiem albo pass. Przełącznik wyciszenia opcji
      // woła recheckAutoPass z panelu — bez tego guardu advance czyścił
      // awaitingBotAck na wejściu i zjadał pauzę granicy tury bota.
      if (awaitingBotAck) return { ok: true, botPause: true };
      const internalError = advanceGuarded();
      return { ok: true, botPause: awaitingBotAck, ...(internalError ? { internalError } : {}) };
    },
    /** Odtwarza zapis partii w TYM samym składzie talii; zwraca podsumowanie. */
    resumeReplayText(text) {
      const replay = parseReplay(text);
      const fresh = setupCardMatch({ seed: replay.seed, players: names, decks, registry });
      const played = playReplay(replay, () => fresh, execute);
      const rejected = played.results.filter((r) => !r.ok);
      if (rejected.length > 0) {
        throw new Error(`Zapis zawiera ${rejected.length} odrzuconych komend — nie da się wznowić`);
      }
      state = played.state;
      bot = botFactory(seed + 1 + replay.commands.length, botCtx);
      reasoning.length = 0; // świeży bot = świeży ślad decyzji
      // U: stan został podmieniony — klucze wyciszeń niosą `objectId` martwego
      // stanu; identyfikatory w odtworzonym stanie rodzą się od nowa i mogłyby
      // trafić w cudze klucze (jak wyciek między partiami w createSession).
      ignoredOptionKeys.clear();
      muteTargetCombinationsSeen.clear();
      // Świeży przebieg tur: historia przed wznowieniem nie dotyczy nowej gry.
      turnHistory.length = 0;
      currentTurn = { number: state.turn.number, activePlayerId: state.turn.activePlayerId, lines: [] };
      sessionLog('system', `Wznowiono zapis (${replay.commands.length} komend).`);
      // Bufor modala mógł napełnić się przy startowym advance() świeżej
      // sesji (startGame) — wznowienie pokazuje wyłącznie akcję po zapisie.
      botMoves.length = 0;
      deferredTurnTail = { botActing: false, events: [] };
      advance();
      return { steps: replay.commands.length, status: state.status };
    },
    importReplayText(text) {
      const replay = parseReplay(text);
      const fresh = setupCardMatch({ seed: replay.seed, players: names, decks, registry });
      const played = playReplay(replay, () => fresh, execute);
      const rejected = played.results.filter((r) => !r.ok);
      return {
        steps: replay.commands.length,
        rejected: rejected.length,
        status: played.state.status,
        winner: played.state.winnerId == null ? null : who(played.state.winnerId),
        fingerprint: stateFingerprint(played.state),
      };
    },
  };
  return exposed;
}
