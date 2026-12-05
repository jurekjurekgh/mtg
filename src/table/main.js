/**
 * Punkt wejścia standalone Wirtualnego Stołu (M5–M7).
 *
 * Łańcuch dystrybucji: moduły (łącznie z headless engine) -> build ->
 * jeden plik HTML -> przeglądarka (także z file:// na iOS, ADR 0011).
 * Talie z decks/*.txt build wstrzykuje jako globalną REPO_DECKS — przeglądarka
 * otwarta z file:// nie może ich pobrać przez fetch (origin `null`).
 *
 * Granica odpowiedzialności: ten moduł wyłącznie składa elementy DOM,
 * tłumaczy kliknięcia na komendy protokołu i prosi sesję o przerysowanie.
 * M7 dodaje warstwy (inspektor stref, podgląd karty) i hover — sterowane
 * wyłącznie przełączaniem klas, bez dotykania stanu gry.
 * Cała logika gry jest poza warstwą UI.
 */

import { shuffle } from '../engine/shuffle.js';
import { populateDeckSelects, combineDeckSources, deckTitle } from './deck-selects.js';
// AI-OpenRouter (Etap-1): konfiguracja, kolejka, panel, mock-transport.
import { AI_MODES, aiAllModels, aiKeyStatus, aiModelLabel, aiProviderOnly, loadAiConfig, saveAiConfig } from './ai-config.js';
import { buildChatMessagesForMode } from './ai-modes.js';
import { createAiChat } from './ai-chat.js';
import { createAiQueue } from './ai-queue.js';
import { createAiPanel } from './ai-panel.js';
import { createMockTransport, parseMockFlags } from './ai-mock.js';
import { createOpenRouterTransport } from './ai-client.js';
import { createAiDriveLogger } from './ai-drive.js';
import { createRng } from '../engine/rng.js';
import { createGameState, execute, playerView } from '../engine/game-state.js';
import { stateFingerprint } from '../engine/fingerprint.js';
import { formatLocalTimestamp } from './clock.js';
import { createCardRegistry, UNDERCITY_DUNGEON, DAY_NIGHT_TOKEN } from '../cards/card-data.js';
import { parseDeckText } from '../cards/deck-text.js';
import { BOT_ID, HUMAN_ID, createSession, commandOptionKey, faceDownCauseTag, TURN_NAMES, gameOverNotice, botMovesPaintedUpdate } from './session.js';
import { activationAlreadyAppliedWarning, cardInfo, renderBotMoves, renderCardFullscreen, renderCardPreview, renderTableView, commandLabel, labelChoiceOptions, renderMiniFace, selectedTurnHistory, selectedLogTurn, renderPlayerMeta, renderCardArtShowcase, cardHasShowcaseArt, createScryfallHover } from './render.js';
import { installPressActivation, installSwipeGesture, installTapGesture } from './gestures.js';
import { paymentDescriptorOf, shouldOpenManaWizard, wizardProgress, renderManaWizard, manaSourcesOf,
  wizardSourceName, finishWizardPayment, resolveManaSourceTapCost,
} from './mana-wizard.js';
import { delveExileLimit, effectiveSpellManaCost } from '../engine/spells.js';
import { expandManaPool, producibleMana, canPayColoredCost } from '../engine/resources.js';
import { getSourceForObject, manaAbilityProductionOf, isSingleManualTapColorAbility } from '../engine/mana-sources.js';
import { activatableAbilities } from '../engine/permanents.js';
import { parseManaCost, reduceAlternativeCost } from '../engine/mana-cost.js';
import { bestowedSpellCharacteristics } from '../engine/attachments.js';
import { createSpellSoundPlayer, playCastSound } from './spell-sounds.js';
import { createCardSoundPlayer } from './card-sound-player.js';
import { createTopbarToggles } from './topbar-toggles.js';
import { MANA_COSTS } from '../cards/mana-costs-data.js';
import { detectImageMode } from './card-images.js';
// Zgłoszenie F (właściciel, 2026-09-20): panel „Kreator talii” jest wyłączony
// w aplikacji — import i montaż zakomentowane (kod modułu w src/table/
// deck-builder.js zostaje; ADR 0012 bez zmian).
// import { mountDeckBuilder } from './deck-builder.js';
import { createArtShowcaseQueue, isCastHiddenFromViewer, castShowcaseVerbOf } from './art-showcase.js';
import { clashSourceCardIdOf, lookWizardKindOf, previewCardIdOfOption, renderChoiceRequest, renderLookWizard, renderCombatWizard, renderDamageWizard, renderDamageDivisionWizard, renderMultiTargetWizard, renderEscapeExileWizard, renderDelveExileWizard, renderPeekPickOrderWizard, renderPickOneRestBottomWizard, renderSearchBatchWizard } from './choice-request.js';
import { crewWizardPlanFor, tapOtherArtifactsPlanFor, discardPlanOf, multiTargetPlanOf, upToTargetsPlanOf, mulliganBottomPlanOf, sacrificeCastPlanOf, dividedCastPlanOf, commandForDivisionSelection, proliferatePlanOf, singleTargetPlanOf, mulliganKeepPlanOf, castWindowPlanOf, buttonsPlanOf, searchBatchPlanOf, searchBatchStepOf, tapXArtifactsPlanOf, castModePlanOf, chooseOneOrBothPlanOf, chooseModesPlanOf, epicChoiceCardPlanOf, epicChoiceModePlanOf, epicChoiceTargetPlanOf, epicChoiceDiscardPlanOf, discardCostPlanOf, targetChoicePlanOf, commandForTargetChoiceSelection, paymentChoicePlanOf, commandForPaymentChoiceSelection, sacrificeChoicePlanOf, commandForSacrificeChoiceSelection } from './multi-target.js';
import { choiceRequestGroupKey, choiceGroupLabel, choiceGroupTitle, groupCombatDecisions, polishPluralCount, targetTypeLabel } from './render.js';
import { choiceRequest } from '../protocol/types.js';

function runEngineSmoke() {
  // Minimalny, odtwarzalny przebieg: kilka rund passów przez komendy z widoku.
  const runOnce = () => {
    const state = createGameState({ seed: 42, players: [{ id: 'Ty' }, { id: 'Bot' }] });
    for (let i = 0; i < 6; i += 1) {
      const holder = state.turn.priorityPlayerId;
      const offered = playerView(state, holder).legalCommands;
      const pass = offered.find((cmd) => cmd.type === 'pass_priority');
      execute(state, pass ?? offered[0]);
    }
    return stateFingerprint(state);
  };
  return { deterministic: runOnce() === runOnce(), fingerprint: runOnce().slice(0, 80) };
}

function runSelfTest() {
  const checks = [];
  const rngOk = createRng(1)() === createRng(1)();
  checks.push(['Seedowane RNG jest powtarzalne', rngOk]);

  const deck = Array.from({ length: 10 }, (_, i) => i + 1);
  const a = shuffle(deck, 7);
  const b = shuffle(deck, 7);
  checks.push(['Tasowanie jest odtwarzalne', JSON.stringify(a) === JSON.stringify(b)]);
  checks.push(['Tasowanie zachowuje wszystkie karty', a.length === deck.length]);
  checks.push(['Tasowanie nie modyfikuje oryginału', deck[0] === 1]);

  const engine = runEngineSmoke();
  checks.push(['Headless engine wykonuje komendy z PlayerView', true]);
  checks.push(['Przebieg engine jest deterministyczny', engine.deterministic]);

  const el = document.getElementById('selftest');
  el.textContent = '';
  const allOk = checks.every(([, ok]) => ok);

  for (const [label, ok] of checks) {
    const row = document.createElement('div');
    row.style.fontSize = '13px';
    row.textContent = `${ok ? '✓' : '✗'} ${label}`;
    if (ok) row.className = 'ok';
    el.appendChild(row);
  }

  const summary = document.createElement('div');
  summary.style.cssText = 'margin-top:10px; font-weight:600;';
  summary.className = allOk ? 'ok' : '';
  summary.textContent = allOk
    ? 'Wszystko działa — możesz zaczynać partię.'
    : 'Coś nie zadziałało — zgłoś to w PR.';
  el.appendChild(summary);
}

/** Składa UI stołu i podpina je pod sesję gry. */
function bootstrapTable() {
  // W bundle: build wstrzykuje `var REPO_DECKS` przed modułami (w node
  // `new Function` var to zmienna lokalna skryptu, więc czytamy też nazwę).
  const repoDecks = globalThis.REPO_DECKS ?? (typeof REPO_DECKS !== 'undefined' ? REPO_DECKS : {});
  const deckKeys = Object.keys(repoDecks).sort();
  const registry = createCardRegistry();
  // K1: rejestrujemy talie własne (import z pliku / biblioteka IndexedDB).
  const importedDecks = new Map();
  let windowAllDecks = { ...repoDecks };
  // Zgłoszenie F: montaż kreatora talii zakomentowany (panel wyłączony).
  // mountDeckBuilder({ registry, repoDecks, onDeckImported: (name, text) => { importedDecks.set(name, text); rebuildDeckSelects(); } });

  const el = (id) => document.getElementById(id);
  const els = {
    banner: el('banner'),
    // Undo (zlecenie właściciela 2026-11-06): przycisk w górnej belce.
    undoTurn: el('undo-turn'),
    stackZone: el('stack-zone'),
    bfEnemy: el('bf-enemy'),
    bfOwn: el('bf-own'),
    graveEnemy: el('grave-enemy'),
    graveOwn: el('grave-own'),
    exileZone: el('exile-zone'),
    // M262 (reforma stref): cmentarze i wygnanie są BOKSAMI NA STOLE —
    // wrap chowa pusty boks (inspektor stref i poczekalnia usunięte).
    graveOwnWrap: el('grave-own-wrap'),
    exileZoneWrap: el('exile-zone-wrap'),
    graveEnemyWrap: el('grave-enemy-wrap'),
    hand: el('hand'),
    // M201/B (zgłoszenie właściciela): ręka bota (rewersy) — sekcja stołu.
    handEnemy: el('hand-enemy'),
    handEnemyLabel: el('hand-enemy-label'),
    actions: el('actions'),
    log: el('log'),
    // Zgłoszenie C (2026-09-20): narzędzia sekcji „Log partii" — select zakresu
    // + kopiowanie wybranej tury / całej partii. Sekcja zostaje jedną listą
    // logu: żadnego dodatkowego pola z tekstem (uwaga właściciela 2026-09-20d).
    logTurnSelect: el('log-turn-select'),
    logCopyTurn: el('log-copy-turn'),
    logCopyAll: el('log-copy-all'),
    turnHistory: el('turn-history'),
    turnHistoryCount: el('turn-history-count'),
    turnHistoryCopy: el('turn-history-copy'),
    // M197/A1: kopiowanie CAŁEJ partii (wszystkie tury).
    turnHistoryCopyAll: el('turn-history-copy-all'),
    turnHistorySelect: el('turn-history-select'),
    // M198/C: boks danych per gracz (strefy + pula many razem).
    metaFoe: el('meta-foe'),
    metaOwn: el('meta-own'),
    // M198/B: warstwa komunikatów systemowych z guzikiem „Rozumiem".
    noticeBody: el('notice-body'),
    daynight: el('daynight'),
    poison: el('poison'),
    undercity: el('undercity'),
    speed: el('speed'),
    energy: el('energy'),
    // Etap 2D (Batch 74): panel liczników radiacji (rad counters, CR 729).
    rad: el('rad'),
    hoverPreview: el('hover-preview'),
    contextMenu: el('context-menu'),
    contextMenuBody: el('context-menu-body'),
    choiceRequest: el('choice-request'),
    choiceRequestBody: el('choice-request-body'),
    actionsDrawer: el('actions-drawer'),
    actionsFab: el('actions-fab'),
    actionsFabCount: el('actions-fab-count'),
    actionsDrawerClose: el('actions-drawer-close'),
    artShowcase: el('art-showcase'),
    cardFullscreen: el('card-fullscreen'),
    cardFullscreenBody: el('card-fullscreen-body'),
    botMove: el('bot-move'),
    manaWizard: el('mana-wizard'),
    manaWizardBody: el('mana-wizard-body'),
    botMoveBody: el('bot-move-body'),
    // AI-OpenRouter (Etap-1): sub-panel w szufladzie + pola konfiguracji.
    aiWrap: el('ai-wrap'),
    aiLog: el('ai-log'),
    aiKey: el('ai-key'),
    aiKeyStatus: el('ai-key-status'),
    aiModel: el('ai-model'),
    aiModelAdd: el('ai-model-add'),
    aiModelAddBtn: el('ai-model-add-btn'),
    aiMode: el('ai-mode'),
    aiAppScript: el('ai-appscript'),
    aiPing: el('ai-ping'),
    aiPingStatus: el('ai-ping-status'),
  };
  // M257 r5/A (uwaga właściciela): hover na miniaturkach w modalu
  // „Rozgrywka” — powiększona karta ze Scryfall, tor stały (bez trybów
  // FOT i KON). `null` na dotyku (tam tap otwiera pełny ekran).
  const scryfallHover = createScryfallHover(els);
  // Zgłoszenie właściciela 2026-11-05: hover nazwy karty w MODALACH WYBORU —
  // ten sam podgląd co na stole/cmentarzu (ta sama warstwa `hoverPreview`
  // i renderer), zasilany informacją rozwiązaną z identyfikatora wiersza.
  // Na dotyku `scryfallHover` jest nullem, więc callbacki hover też są null
  // i picker wraca do tapnięcia w nazwę (pełny ekran) — jedynej drogi
  // podglądu bez kursora.
  let modalHoverKey = null;
  function modalHoverInfoByCardId(cardId) {
    if (!session) return null;
    // I (zgłoszenie właściciela 2026-11-07): pseudo-id lochu — karta specjalna
    // spoza rejestru. Ten sam druk, który podgląda panel Undercity
    // (attachSpecialCardHover w renderUndercity), tylko kanałem modala
    // wyboru (opcje „Podziemia — idź do: X”).
    if (cardId === 'undercity') {
      return {
        name: UNDERCITY_DUNGEON.name,
        colors: [], kind: 'card', types: ['Dungeon'], subtypes: [], keywords: [],
        manaCost: null, power: undefined, toughness: undefined,
        livePower: undefined, liveToughness: undefined,
        spell: null, abilities: [], morph: null, set: null,
        imageUri: UNDERCITY_DUNGEON.imageUri, artId: null, faceDown: false,
      };
    }
    const details = session.cardDetails(cardId);
    if (!details) return null;
    return {
      name: details.name,
      colors: details.colors ?? [],
      kind: details.kind ?? inferKindForCard(details),
      types: details.types ?? [],
      subtypes: details.subtypes ?? [],
      keywords: details.keywords ?? [],
      manaCost: details.manaCost ?? null,
      power: details.power, toughness: details.toughness,
      livePower: details.power, liveToughness: details.toughness,
      spell: details.spell ?? null,
      abilities: details.abilities ?? [],
      morph: details.morph ?? null,
      set: details.set ?? null,
      imageUri: details.imageUri ?? null,
      artId: details.artId ?? null,
      faceDown: false,
    };
  }
  function modalHoverInfoByObjectId(objectId) {
    if (!session) return null;
    const view = session.view();
    for (const list of Object.values(view.zones ?? {})) {
      const found = (list ?? []).find((o) => o.id === objectId);
      if (found) {
        if (found.hidden) return null; // FoW: cudzej ukrytej karty nie pokazujemy
        return cardInfoForFullscreen(found);
      }
    }
    return null;
  }
  function showModalHover(key, info, e) {
    if (!scryfallHover || !info) return;
    const active = String(els.hoverPreview?.className ?? '').includes('active');
    if (active && modalHoverKey === key) return; // mousemove pod tym samym wierszem
    modalHoverKey = key;
    scryfallHover.start(info, e);
  }
  const modalHoverByObjectId = scryfallHover
    ? (objectId, e) => showModalHover(`obj:${objectId}`, modalHoverInfoByObjectId(objectId), e)
    : null;
  const modalHoverByCardId = scryfallHover
    ? (cardId, e) => showModalHover(`card:${cardId}`, modalHoverInfoByCardId(cardId), e)
    : null;
  const modalHoverEnd = scryfallHover
    ? () => { modalHoverKey = null; scryfallHover.end(); }
    : null;
  /** Props hovera dla kreatorów, których nazwa jest obiektem (cele, walka). */
  const modalObjectHoverProps = {
    onHoverCard: modalHoverByObjectId,
    onHoverCardByCardId: modalHoverByCardId,
    onHoverCardEnd: modalHoverEnd,
  };
  /** Props hovera dla kreatorów, których nazwa jest kartą z katalogu. */
  const modalCardHoverProps = {
    onHoverCard: modalHoverByCardId,
    onHoverCardEnd: modalHoverEnd,
  };
  /** Props hovera dla kreatorów z nazwą po cardId w osobnym kanale. */
  const modalCardIdHoverProps = {
    onHoverCardByCardId: modalHoverByCardId,
    onHoverCardEnd: modalHoverEnd,
  };
  /**
   * M198/B (screenshot właściciela): komunikaty systemowe zamiast pasa
   * czerwonego tekstu w układzie pokazują się w warstwie z guzikiem
   * „Rozumiem". Pusty tekst = nie ma czego pokazywać (dawne czyszczenie
   * pasa), więc modal się nie otwiera.
   */
  function showNotice(text) {
    const message = String(text ?? '').trim();
    if (!message) return;
    if (els.noticeBody) els.noticeBody.textContent = message;
    showModal('notice');
  }

  // Sekcja „Przebieg tur (dla AI)" (M25; M188/K — zlecenie właściciela):
  // lista WSZYSTKICH ukończonych tur; wybór pokazuje turę, guzik kopiuje
  // dokładnie tę wybraną.
  els.turnHistorySelect?.addEventListener('change', () => rerender());
  els.turnHistoryCopy?.addEventListener('click', () => {
    if (!session) return;
    const turn = selectedTurnHistory(els);
    const text = turn != null && typeof session.turnHistoryTextFor === 'function'
      ? session.turnHistoryTextFor(turn)
      : '';
    if (!text) return;
    copyTextToClipboard(text, els.turnHistoryCopy);
  });

  // M197/A1 (zlecenie właściciela): „skopiuj całą partię do schowka" —
  // wszystkie tury od początku rozgrywki, nie tylko wybrana.
  els.turnHistoryCopyAll?.addEventListener('click', () => {
    if (!session) return;
    const text = typeof session.turnHistoryTextAll === 'function' ? session.turnHistoryTextAll() : '';
    if (!text) return;
    copyTextToClipboard(text, els.turnHistoryCopyAll);
  });

  // Zgłoszenie C (2026-09-20): sekcja „Log partii" — ten sam wzorzec co
  // „Przebieg tur (dla AI)", ale źródłem tekstu jest LOG (sesja wystawia
  // logTextFor(n)/logTextAll), a nie zapis dla AI w trzeciej osobie.
  // Lista tur nie ma pozycji „cała partia" (uwaga właściciela 2026-09-20e):
  // select wybiera TYLKO zakres przycisku „Kopiuj wybraną turę", a cały
  // zapis kopiuje osobny „Kopiuj całą partię". Wybór gracza zapamiętujemy,
  // żeby nowa tura nie zrywała mu wyboru (render tylko odbudowuje listę).
  els.logTurnSelect?.addEventListener('change', () => {
    if (els.logTurnSelect.dataset) els.logTurnSelect.dataset.logPick = els.logTurnSelect.value;
    rerender();
  });
  els.logCopyTurn?.addEventListener('click', () => {
    if (!session) return;
    const scope = selectedLogTurn(els);
    if (scope == null) return;
    const text = typeof session.logTextFor === 'function' ? session.logTextFor(scope) : '';
    if (!text) return;
    copyTextToClipboard(text, els.logCopyTurn);
  });

  // „Kopiuj całą partię" kopiuje CAŁY log niezależnie od wyboru w selekcie.
  els.logCopyAll?.addEventListener('click', () => {
    if (!session) return;
    const text = typeof session.logTextAll === 'function' ? session.logTextAll() : '';
    if (!text) return;
    copyTextToClipboard(text, els.logCopyAll);
  });

  /** Kopiuje tekst do schowka: Clipboard API, a przy file:// fallback textarea. */
  function copyTextToClipboard(text, button) {
    const done = () => {
      if (!button) return;
      const original = button.textContent;
      button.textContent = 'Skopiowano ✓';
      setTimeout(() => { button.textContent = original; }, 1500);
    };
    const fallback = () => {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try { document.execCommand('copy'); } catch { /* brak wsparcia — ignorujemy */ }
      document.body.removeChild(textarea);
      done();
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }

  // M189/M (uwaga właściciela): panel „Ustawienia i pomoc" usunięty, więc
  // nie ma już ręcznego przełącznika źródła ilustracji. Zostaje zachowanie
  // domyślne, które i tak było jedynym używanym: AUTODETEKCJA po protokole
  // (adres http(s) → Scryfall, plik z dysku → lokalne ./img/ z fallbackiem).
  const currentImageMode = detectImageMode(typeof location !== 'undefined' ? location.protocol : 'file:');

  // Tor podglądu hover (scryfall → FOT → KON) przełączany MMB nad kartą
  // (zgłoszenie H 2026-09-11; wyzwalacz PPM → MMB w M349/A 2026-09-14; wcześniej
  // scroll jak w legacy HTML). Trzymany w pamięci sesji strony — bez localStorage.
  let currentHoverMode = 'scryfall';

  const AUTOSAVE_KEY = 'mtg-table-autosave-v1';
  const storage = typeof localStorage !== 'undefined' ? localStorage : null;

  // --- AI-OpenRouter (Etap-1): stan, panel, kolejka -------------------------
  // Transport: mock (?ai-mock=1) albo prawdziwy klient OpenRouter (Etap-2).
  let aiConfig = loadAiConfig(storage);
  const aiMockFlags = parseMockFlags(typeof location !== 'undefined' ? location.search : '');
  // AI-OpenRouter (Etap-2): mock tylko z flagą; normalnie prawdziwy klient.
  // Klucz czytany na KAŻDE zapytanie — wklejenie go naprawia „Ponów”.
  const aiTransport = aiMockFlags.enabled
    ? createMockTransport(aiMockFlags)
    : createOpenRouterTransport({
      getApiKey: () => loadAiConfig(storage).apiKey,
      providerOnlyFor: (id) => aiProviderOnly(id), // AI-R3: przypięte modele → tylko swój provider
    });
  const aiPanel = createAiPanel({
    document,
    wrapEl: els.aiWrap,
    logEl: els.aiLog,
    // Ponowienie bierze AKTUALNY model; prompt i messages zostają ORYGINALNE
    // (ta sama tura — historia od zapytania urosła, więc przebudowa
    // kłamałaby; AI-R7: oryginalna rozmowa to DOKŁADNIE kontekst tury N).
    // AI-R6 (A): meta scalana ze starą — świeża etykieta modelu w nagłówku,
    // a tura/tryb/partia bez zmian (panel odświeża nagłówek w slotPending).
    onRetry: (slotId) => {
      aiConfig = loadAiConfig(storage);
      const prev = aiQueue.getSlot(slotId);
      aiQueue.retry(slotId, {
        modelId: aiConfig.modelId,
        meta: { ...(prev?.meta ?? {}), modelLabel: aiModelLabel(aiConfig.modelId) },
      });
    },
    // AI-R6 (E): klik w „Czekam…” przerywa zapytanie (błąd + „Ponów”).
    onAbort: (slotId) => {
      aiQueue.abort(slotId);
    },
  });
  // AI-OpenRouter (Etap-3, AI-R5: Dokument Google, karta na tryb): dopisywanie
  // SUKCESÓW do Dokumentu. Fire-and-forget
  // (logger nigdy nie rzuca); pusty URL = zapis wyłączony. Błędy modelu
  // NIGDY tu nie trafiają (kontrakt planu §6).
  const aiDriveLog = createAiDriveLogger({ getUrl: () => loadAiConfig(storage).appScriptUrl });
  const aiQueue = createAiQueue({
    transport: aiTransport,
    onPending: (slot) => aiPanel.slotPending(slot),
    onResolved: (slot) => {
      aiPanel.slotResolved(slot);
      if (slot.result?.ok) {
        // AI-R7: udana odpowiedź wchodzi do rejestru rozmowy (wstawka
        // assistant przy następnych turach; retry nadpisuje tę samą turę).
        aiChat.recordReply(slot.meta?.turn, slot.result.text);
        void aiDriveLog({
          mode: slot.meta?.mode ?? aiConfig.mode,
          gameId: slot.meta?.gameId ?? '',
          turn: slot.meta?.turn ?? 0,
          model: slot.modelId,
          response: slot.result.text,
          tsClient: new Date().toISOString(),
          decks: slot.meta?.decks ?? '',
        });
      }
    },
  });
  // Świat-lore talii bota = dominujący `plan` jej kart (działa też dla
  // talii własnych); null → prompt użyje tytułu talii.
  const aiWorldOf = (cardIds) => {
    const counts = new Map();
    for (const id of cardIds ?? []) {
      const plan = registry.get(id)?.plan;
      if (plan) counts.set(plan, (counts.get(plan) ?? 0) + 1);
    }
    let best = null;
    for (const [plan, n] of counts) {
      if (!best || n > best[1]) best = [plan, n];
    }
    return best ? best[0] : null;
  };
  // Kontekst promptu bieżącej partii (uzupełniany w startGame).
  let aiGameCtx = null;
  // AI-R7: rejestr rozmowy bieżącej partii (wpis per tura: materiał usera +
  // odpowiedź modelu) — reset w startGame, razem z kolejką i panelem.
  const aiChat = createAiChat();
  // Koniec tury → zapytanie do kolejki. Fire-and-forget: sesja nie czeka,
  // a wyjątek i tak połknęłaby sesja (gwarancja w emitTurnCompleted).
  const onAiTurnCompleted = ({ number }) => {
    if (!session || !topbarToggles.aiOn() || !aiGameCtx) return;
    aiConfig = loadAiConfig(storage); // setup z chwili zapytania
    const turnText = typeof session.turnHistoryTextAll === 'function' ? session.turnHistoryTextAll() : '';
    if (!turnText) return;
    // AI-R7: zapytanie jako ROZMOWA — wycinek każdej tury 1..N (materiał
    // usera) przeplatany odpowiedziami modelu z tur wcześniejszych
    // (wstawki assistant z rejestru). Bez O(n²): każda tura raz.
    const turns = [];
    if (typeof session.turnHistoryTextFor === 'function') {
      for (let n = 1; n <= number; n += 1) {
        const text = session.turnHistoryTextFor(n);
        if (text) turns.push({ number: n, text });
      }
    }
    if (turns.length === 0) turns.push({ number, text: turnText });
    const messages = buildChatMessagesForMode(aiConfig.mode, {
      ...aiGameCtx, turns, replies: aiChat.repliesBefore(number),
    });
    aiChat.recordTurn(number, turns[turns.length - 1].text);
    const lastUser = [...messages].reverse().find((m) => m?.role === 'user');
    aiQueue.enqueue({
      prompt: lastUser?.content ?? '',
      messages,
      modelId: aiConfig.modelId,
      // Matchup do nagłówka partii w Dokumencie (zlecenie właściciela): mrożony
      // w meta przy kolejkowaniu (aiGameCtx może się zmienić, zanim spóźniona
      // odpowiedź poprzedniej partii dotrze do onResolved).
      meta: { turn: number, modelLabel: aiModelLabel(aiConfig.modelId), gameId: aiGameCtx.gameId, mode: aiConfig.mode, decks: `${aiGameCtx.heroDeckTitle} vs ${aiGameCtx.deckTitle}` },
    });
  };
  // --- Koniec bloku AI-Etap-1 ----------------------------------------------

  // 15f (zlecenie właściciela): ikonki-toggle belki + dźwięki czarów.
  // Odtwarzacz PRZED przełącznikami (callback dźwięku go budzi — klik to
  // gest, więc AudioContext wstaje zgodnie z polityką autoplay).
  const castSoundPlayer = createCardSoundPlayer({
    baseUrl: document.baseURI,
    createAudio: () => new window.Audio(),
    syntheticPlayer: createSpellSoundPlayer({
      createContext: () => {
        try {
          const AC = window.AudioContext ?? window.webkitAudioContext;
          return AC ? new AC() : null;
        } catch {
          return null;
        }
      },
    }),
  });
  const topbarToggles = createTopbarToggles({
    document,
    storage,
    onSoundsChange: (on) => {
      castSoundPlayer.setEnabled(on);
      if (on) castSoundPlayer.resume();
    },
    onAiChange: (on) => aiPanel.setVisible(on),
  });
  castSoundPlayer.setEnabled(topbarToggles.soundsOn());
  aiPanel.setVisible(topbarToggles.aiOn());

  // AI-OpenRouter (Etap-1): panel „Konfiguracja AI" — zapis przy zmianie.
  const paintAiKeyStatus = () => {
    if (!els.aiKeyStatus) return;
    const status = aiKeyStatus(aiConfig.apiKey);
    els.aiKeyStatus.textContent = status === 'ok' ? 'klucz wygląda OK'
      : status === 'suspicious' ? 'uwaga: klucz nie zaczyna się od sk-or-'
      : 'brak klucza';
  };
  const fillAiModelSelect = () => {
    const select = els.aiModel;
    if (!select) return;
    if (typeof select.replaceChildren === 'function') select.replaceChildren();
    else select.innerHTML = '';
    for (const id of aiAllModels(aiConfig.customModels)) {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = aiModelLabel(id);
      select.appendChild(option);
    }
    select.value = aiConfig.modelId;
  };
  const fillAiModeSelect = () => {
    const select = els.aiMode;
    if (!select) return;
    if (typeof select.replaceChildren === 'function') select.replaceChildren();
    else select.innerHTML = '';
    for (const mode of AI_MODES) {
      const option = document.createElement('option');
      option.value = mode.id;
      option.textContent = mode.label;
      select.appendChild(option);
    }
    select.value = aiConfig.mode;
  };
  if (els.aiKey) {
    els.aiKey.value = aiConfig.apiKey;
    els.aiKey.addEventListener('change', () => {
      aiConfig = { ...aiConfig, apiKey: String(els.aiKey.value ?? '').trim() };
      saveAiConfig(storage, aiConfig);
      paintAiKeyStatus();
    });
  }
  if (els.aiModel) {
    els.aiModel.addEventListener('change', () => {
      aiConfig = { ...aiConfig, modelId: els.aiModel.value };
      saveAiConfig(storage, aiConfig);
    });
  }
  els.aiModelAddBtn?.addEventListener('click', () => {
    const id = String(els.aiModelAdd?.value ?? '').trim();
    if (!id) return;
    const customModels = aiConfig.customModels.includes(id)
      ? aiConfig.customModels
      : [...aiConfig.customModels, id];
    aiConfig = { ...aiConfig, customModels, modelId: id };
    saveAiConfig(storage, aiConfig);
    fillAiModelSelect();
    if (els.aiModelAdd) els.aiModelAdd.value = '';
  });
  if (els.aiMode) {
    els.aiMode.addEventListener('change', () => {
      aiConfig = { ...aiConfig, mode: els.aiMode.value };
      saveAiConfig(storage, aiConfig);
    });
  }
  if (els.aiAppScript) {
    els.aiAppScript.value = aiConfig.appScriptUrl;
    els.aiAppScript.addEventListener('change', () => {
      aiConfig = { ...aiConfig, appScriptUrl: String(els.aiAppScript.value ?? '').trim() };
      saveAiConfig(storage, aiConfig);
    });
  }
  els.aiPing?.addEventListener('click', async () => {
    if (!els.aiPingStatus) return;
    aiConfig = loadAiConfig(storage);
    if (!aiMockFlags.enabled && aiKeyStatus(aiConfig.apiKey) === 'missing') {
      els.aiPingStatus.textContent = 'wpisz najpierw klucz API';
      return;
    }
    els.aiPingStatus.textContent = 'sprawdzam…';
    try {
      const res = await aiTransport({ prompt: 'ping', modelId: aiConfig.modelId, meta: { ping: true }, signal: null });
      els.aiPingStatus.textContent = res?.ok
        ? `OK (${aiModelLabel(aiConfig.modelId)}${aiMockFlags.enabled ? ', mock' : ''})`
        : `błąd: ${res?.error ?? 'nieznany'}`;
    } catch (error) {
      els.aiPingStatus.textContent = `błąd: ${error instanceof Error ? error.message : String(error)}`;
    }
  });
  fillAiModelSelect();
  fillAiModeSelect();
  paintAiKeyStatus();

  let session = null;
  // UWAGA D (zgłoszenie właściciela 2026-09-25b): ile pozycji bufora
  // „Rozgrywka" już WYRENDEROWALIŚMY. Bufor NIE jest kasowany przy otwarciu
  // modala (było: `clearBotMoves()` tuż po renderze — i każdy wpis, który
  // doszedł po tym czyszczeniu, np. odsłonięcia discover z rozstrzygnięcia
  // odsuniętego triggera, znikał bez śladu przy najbliższym `apply()`), więc
  // odświeżenie = re-render przy ZMIANIE zawartości. 0 = „nic nie pokazane".
  let botMovesPainted = 0;
  // M103 (L15): mostek diagnostyczny Żywego Testera (tools/table-tester) —
  // włączany wyłącznie, gdy artefakt otwarto z ?tester=1. W normalnej grze
  // stan silnika nie jest eksponowany. Sonda wykonuje komendy na KLONACH
  // stanu — prawdziwej partii nigdy nie dotyka. Mostek instalujemy OD RAZU
  // (przed utworzeniem sesji): tester przechwytuje go przy starcie strony,
  // a funkcje domykają zmienną `session` i czytają ją w chwili wywołania.
  let testerBridge = false;
  try {
    testerBridge = new URL(window.location?.href ?? '').searchParams.get('tester') === '1';
  } catch {
    testerBridge = false;
  }
  if (testerBridge) {
    window.__mtgDebug = {
      fingerprint: () => (session ? session.debugFingerprint() : null),
      probe: (optionKey) => (session ? session.probeCommandEffect(optionKey) : { ok: false, reason: 'no_session' }),
      // M252 (audyt Żywym Testerem): sonda strumienia modala „Rozgrywka"
      // — bieżąca zawartość bufora botMoves + stan pauzy. Tylko odczyt
      // (teksty), bez modyfikacji stanu; cel: rozróżnić „nagłówek nigdy
      // nie wszedł do bufora" od „wszedł, ale nie zdążył się pokazać".
      botMovesSnapshot: () => (session ? session.botMoves.map((m) => m.text ?? '') : []),
      botPausePending: () => (session ? session.botPausePending : false),
      // AUDYT PR #100 (HANDOFF 2026-09-05e, fałszywy detektor końca partii):
      // koniec gry ze STRUKTURY stanu, nie z tekstu wskaźnika tury. Skrypt
      // Testera skanował napisy „wygrywa|Koniec partii", a w części ścieżek
      // (poddanie, remis, limit tur) wskaźnik mówi inaczej — partia już
      // zakończona była deptana do limitu kroków i raportowana jako zacięcie.
      // null = sesji jeszcze nie ma (Tester wtedy spada na odczyt tekstu).
      gameOver: () => (session && session.state ? session.state.status !== 'active' : null),
      // E1 planu 2026-09-07: licznik wybranych „akcji bez wyceny” bota
      // (typ → liczba trafień gałęzi default scoreCommand). Tylko odczyt;
      // detektor detectUnvaluedBotChoices pilnuje nowego typu komendy bez case.
      botUnvalued: () => (session ? session.botUnvaluedDecisions() : null),
      // Uwaga właściciela 2026-09-23 pkt (b): przycisk „Poddaj partię” zniknął
      // z panelu, ale KOMENDA `concede` zostaje legalna w silniku. Testy UI,
      // które potrzebują zakończonej partii (wskaźnik zwycięzcy), wywołują ją
      // tędy — zamiast klikać nieistniejący już przycisk.
      concede: () => {
        if (!session) return { ok: false, reason: 'no_session' };
        const result = session.apply({ type: 'concede', playerId: HUMAN_ID });
        rerender();
        return result;
      },
    };
  }
  // Feature 2026-08-11: wyciszone opcje akcji (ptaszek „nie przerywaj
  // auto-passu"). Zbiór kluczy commandOptionKey; sesja czyta go w
  // hasMeaningfulDecision, UI mutuje przez toggleIgnoredOption. Trwałość:
  // JEDNA PARTIA — klucze osadzają `objectId`, a identyfikatory obiektów
  // powtarzają się między partiami, więc `createSession` czyści zbiór na
  // starcie (U, 2026-10-26: wyciek wyciszenia między partiami potrafił
  // ukryć legalną ofertę przed auto-passem).
  const ignoredOptionKeys = new Set();
  // Sygnatura ostatniego okna decyzyjnego — szuflada akcji otwiera się sama
  // przy NOWYM oknie, ale nie walczy z ręcznym zamknięciem w tym samym oknie.
  let lastActionsSignature = '';
  // Czas otwarcia pełnego ekranu karty (patrz openCardFullscreen).
  // M167/E2: klik w nazwę karty w logu otwiera pełnoekranową ilustrację
  // (span.log-card z data-card-id naszywają renderLog; jedna delegacja —
  // podpięta RAZ po utworzeniu els).
  if (els.log && !els.log.__logCardLinksWired) {
    els.log.__logCardLinksWired = true;
    els.log.addEventListener('click', (event) => {
      const span = event.target?.closest?.('.log-card');
      if (span?.dataset?.cardId) openCardFullscreenByCardId(span.dataset.cardId);
    });
  }

  // K1 (decyzja właściciela): talie WŁASNE — import z pliku + biblioteka
  // IndexedDB rejestrowane w selectach stołu jako „(własna)"; startGame
  // czyta z POŁĄCZONEGO źródła (repo + własne).
  function rebuildDeckSelects() {
    const { decks, labelOf } = combineDeckSources(repoDecks, importedDecks);
    windowAllDecks = decks;
    populateDeckSelects([el('deck-human'), el('deck-bot')], decks, { labelOf });
  }
  // Zgłoszenie F (właściciel, 2026-09-20): panel „Kreator talii” nie pokazuje się
  // w aplikacji — montaż zakomentowany. Biblioteka talii własnych (IndexedDB →
  // selecty talii) działa dalej niezależnie od panelu.
  // mountDeckBuilder({
  //   registry, repoDecks,
  //   onDeckImported: (name, text) => { importedDecks.set(name, text); rebuildDeckSelects(); },
  // });
  // Bootstrap: biblioteka IndexedDB (przeżywa reload przeglądarki) — każda
  // zapisana talia od razu dostępna w grze, zanim właściciel ją opublikuje.
  void (async () => {
    try {
      const { listDecks, deckStoreAvailable } = await import('./deck-store.js');
      if (!deckStoreAvailable()) return;
      for (const entry of await listDecks()) {
        if (entry?.name && entry?.text) importedDecks.set(entry.name, entry.text);
      }
      if (importedDecks.size > 0) rebuildDeckSelects();
    } catch { /* brak IndexedDB — tylko talie z repo */ }
  })();
  rebuildDeckSelects();

  let fullscreenOpenedAt = 0;
  // Czas ostatniego swipe'a po pełnym ekranie — syntetyczny `click` po
  // touchend nie może zamknąć warstwy ani być mylony z gestem przewinięcia.
  let fullscreenSwipedAt = 0;
  // Kontekst karuzeli pełnego ekranu: { objectId, zoneKey } — swipe w lewo /
  // w prawo pokazuje kolejną/poprzednią kartę TEJ SAMEJ strefy (np. ręki).
  let fullscreenContext = null;
  // Czy fullscreen został otwarty z miniaturki w modalu „Rozgrywka"
  // (B23). Służy do przywrócenia modala po zamknięciu fullscreen (bug #2).
  let fullscreenOpenedFromBotMove = false;

  // Czas otwarcia każdego modala — klik w tło tuż po otwarciu to „odprysk”
  // gestu otwierającego, a nie intencja zamknięcia (iOS: powolny double-tap
  // otwiera menu timerem pojedynczego tapa, a syntetyczny click drugiego
  // tapnięcia ląduje już na tle świeżego modala i zamykał go w ułamku
  // sekundy — zgłoszone „mrugnięcie"). Taki klik ignorujemy przez krótkie
  // okno; celowe zamknięcie klikiem w tło działa po jego upływie.
  const MODAL_OPEN_GUARD_MS = 450;
  const modalOpenedAt = {};

  // Aktywny kreator płatności many (E.3a): deskryptor komendy rzutu
  // wstrzymanej do zebrania sumy; null = kreator zamknięty. Pokrycie kolorów
  // kreator liczy z KOLOROWEJ PULI many sesji (cz. 8) — nie śledzi committed.
  let manaWizardDescriptor = null;
  // B (uwaga właściciela 2026-10-27c, Apprentice Wizard „{U}, {T}: Add {C}{C}{C}"):
  // kreator PODRZĘDNY. Gdy gracz płaci czar i sięga po zdolność many, która
  // SAMA kosztuje manę (dork/land „{1},{T}: Add {G}"), nie wolno oddać tej
  // płatności auto-tapowi silnika („tapnie pierwszy ląd z brzegu") — otwieramy
  // DRUGI, niezależny kreator na koszt aktywacji i po jego dokończeniu wracamy
  // do nadrzędnego, żeby dokończyć płatność pierwotnego czaru. Stos trzyma
  // deskryptory nadrzędne (puste = brak zagnieżdżenia).
  const manaWizardParents = [];
  function showModal(id) { modalOpenedAt[id] = Date.now(); el(id).className = 'modal active'; }
  function hideModal(id) { el(id).className = 'modal'; }

  /** UI adapter ChoiceRequest: warianty pochodzą wyłącznie z PlayerView. */
  function openChoiceRequest(request) {
    if (!session || !els.choiceRequestBody) return;
    const choiceView = session.view();

    // Epic Experiment: najpierw jedna pozycja na każdą legalną kartę z wygnania
    // (nie na każdą parę karta × cel). Dopiero po potwierdzeniu karty otwieramy
    // jej dalsze decyzje; warianty celu pozostają komendami legalCommands.
    const epicCardPlan = epicChoiceCardPlanOf(request.options ?? []);
    if (epicCardPlan) {
      const epicCardDefinitionId = (objectId) => {
        const cardId = session.state?.objects?.get(objectId)?.cardId ?? null;
        return cardId && session.cardDetails(cardId) ? cardId : null;
      };
      const epicCardLabels = epicCardPlan.commands.map((option) => {
        if (option.done === true) return commandLabel(option, session, choiceView);
        const cardId = epicCardDefinitionId(option.cardId);
        const name = session.nameOfObject?.(option.cardId)
          ?? (cardId ? session.nameOf(cardId) : null)
          ?? option.cardId;
        return `Rzuć bez kosztu — ${name}`;
      });
      const labelCounts = new Map();
      for (const label of epicCardLabels) labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
      const labelSeen = new Map();
      epicCardPlan.rows = epicCardPlan.commands.map((option, i) => {
        const label = epicCardLabels[i];
        const count = labelCounts.get(label) ?? 0;
        const ordinal = (labelSeen.get(label) ?? 0) + 1;
        labelSeen.set(label, ordinal);
        return {
          id: `opt-${i}`,
          label: count > 1 ? `${label} (${ordinal} z ${count})` : label,
          cardId: option.done === true ? null : epicCardDefinitionId(option.cardId),
        };
      });
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: epicCardPlan,
        commands: epicCardPlan.commands,
        intro: `${choiceGroupTitle(request, session, choiceView)} — wybierz kartę:`,
        onOpenCard: openCardFullscreen,
        onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (selected) => {
          if (selected?.done === true) {
            hideModal('choice-request');
            play(selected);
            return;
          }
          const cardOptions = (request.options ?? []).filter((option) =>
            option?.type === 'resolve_epic_choice' && option.done !== true
            && option.cardId === selected?.cardId);
          const hasTargetChoice = cardOptions.some((option) =>
            Array.isArray(option.targets) && option.targets.some((id) => id != null));
          // Ziarno z kosztem „discard N” idzie przez router (krok kart
          // kosztu, `epicChoiceDiscardPlanOf`), nie prosto do wykonania.
          if (cardOptions.length === 1 && !hasTargetChoice && !cardOptions[0].discardChoice) {
            hideModal('choice-request');
            play(cardOptions[0]);
            return;
          }
          openChoiceRequest(choiceRequest({
            id: `${request.id ?? 'epic'}-card-${selected.cardId}`,
            type: request.type ?? 'command',
            options: cardOptions,
          }));
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }

    // Wizard scry/surveil (zgłoszenie 2026-08-06, pkt 4): zamiast listy
    // wszystkich kombinacji — najpierw lista przeglądniętych kart, potem
    // wybory PO KOLEI dla każdej karty osobno; komenda resolve_* składana
    // na końcu kroków (protokół bez zmian — patrz renderLookWizard).
    // M195/C + C1 (uwagi właściciela): czar wielocelowy / z {X} dostaje EKRAN
    // ZAZNACZANIA zamiast listy wszystkich kombinacji. Fireball dawał 232
    // przyciski („kompletnie bez sensu — mam 95 kombinacji obrażeń"), Wrap in
    // Flames 15. Plan liczymy z tych samych komend, które są w request.options,
    // więc zatwierdzenie oddaje komendę znaną silnikowi (L48).
    // M200/C (uwaga właściciela): mulligan „odłóż N kart na spód” — ekran
    // zaznaczania KART (ptaszek) zamiast listy wszystkich podzbiorów
    // („7×7×7 kombinacji”). Te samy kontrakt co wielocelowość: zatwierdzenie
    // wraca do komendy z legalCommands (L48).
    const discardPlan = discardPlanOf(request.options ?? [], choiceView);
    if (discardPlan) {
      const source = discardPlan.sourceCardId ? `${session.nameOf(discardPlan.sourceCardId)} — ` : '';
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView, session, plan: discardPlan, commands: request.options,
        intro: `${source}zaznacz ${discardPlan.count} ${polishPluralCount(discardPlan.count, 'kartę', 'karty', 'kart')} do odrzucenia${discardPlan.purpose === 'cost' ? ' jako koszt' : ''}:`,
        onOpenCard: openCardFullscreen,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    const mulliganPlan = mulliganBottomPlanOf(request.options ?? []);
    if (mulliganPlan) {
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: mulliganPlan,
        commands: request.options,
        // M206: odmiana przez `polishPluralCount` — warunek `count === 1 ?
        // 'kartę' : 'karty'` dawał „zaznacz 5 karty" i „zaznacz 6 karty"
        // (zmierzone w kreatorze mulligana: liczby 1–6 są tam normalne).
        intro: `Mulligan: zaznacz ${mulliganPlan.count} ${polishPluralCount(mulliganPlan.count, 'kartę', 'karty', 'kart')} do odłożenia na spód biblioteki:`,
        onOpenCard: openCardFullscreen,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // M298/A (uwaga właściciela z żywej gry, 2026-09-03): proliferate
    // (Spread the Sickness i inne) — komendy niosą `targetIds`, nie `targets`,
    // więc multiTargetPlanOf ich nie widział i padały na ścianę przycisków
    // (do 64 podzbiorów). Teraz ten sam kreator co cele/bloki: lista obiektów
    // z licznikami, ptaszek, Zatwierdź; komenda wraca z legalCommands (L48).
    const proliferatePlan = proliferatePlanOf(request.options ?? []);
    if (proliferatePlan) {
      const pendingProliferate = choiceView.pendingProliferate;
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: proliferatePlan,
        commands: request.options,
        sourceName: pendingProliferate?.sourceCardId ? session.nameOf(pendingProliferate.sourceCardId) : null,
        onOpenCard: openCardFullscreen,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // B1 (uwaga właściciela 2026-09-23c, Azorius Justiciar): trigger z „up to
    // two target …" enumeruje PODZBIORY celów (11 komend przy 4 kandydatach) —
    // panel dostaje z tego jeden wizard z ptaszkami i walidacją liczby
    // („dowolna liczba legalnych celów", „Zatwierdź wybór"). Właściciel o
    // enumeracji kombinacji: „TO JEST ZABRONIONE!". Ten sam kreator co
    // proliferate (M298/A); zatwierdzenie oddaje komendę z legalCommands.
    // Zgłoszenie E (2026-11-05): decyzja z budżetem podziału obrażeń
    // (damage_division) MUSI wygrać z kreatorami ptaszkowymi niżej —
    // upToTargetsPlanOf przechwytywał komendy resolve_trigger_target
    // i modal Tytana nigdy nie otwierał kreatora kwot (zostawały tylko
    // wyenumerowane warianty celów: przy limicie enumeracji same trójki
    // i wariant pusty). Gałąź stoi więc przed nimi wszystkimi.
    // M172/E (uwaga właściciela): podział obrażeń między cele (Inferno
    // Titan) — jeden wizard z kwotami zamiast enumeracji kombinacji celów.
    // Zatwierdzenie skleja DWIE komendy silnika: wybór celów
    // (resolve_trigger_target) i kwoty (resolve_damage_division — announce
    // otwiera je natychmiast, CR 601.2d/603.3d); pojedynczy cel dostaje
    // całość bez drugiej komendy.
    if (request.type === 'damage_division') {
      const pt = choiceView.pendingTriggerTarget;
      if (!pt || pt.playerId !== choiceView.playerId || !(pt.divisionTotal > 0)) {
        hideModal('choice-request');
        play(request.options[0]);
        return;
      }
      renderDamageDivisionWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView, session,
        candidateIds: pt.candidateIds, total: pt.divisionTotal,
        maxTargets: pt.maxTargets ?? 3,
        sourceName: pt.cardId ? session.nameOf(pt.cardId) : null,
        allowZeroTargets: true,
        onOpenCard: (objectId) => openCardFullscreen(objectId),
        onComplete: ({ targetIds, amounts }) => {
          hideModal('choice-request');
          play({ type: 'resolve_trigger_target', playerId: pt.playerId, targetIds });
          if (targetIds.length >= 2 && session.view().pendingDamageDivision) {
            play({ type: 'resolve_damage_division', playerId: pt.playerId, amounts });
          }
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    const upToPlan = upToTargetsPlanOf(request.options ?? []);
    if (upToPlan) {
      // Nazwa źródła z decyzji triggera (widok niesie kartę źródła), jak przy
      // wizardzie podziału obrażeń — komendy nie znają `sourceId`.
      const upToSource = choiceView.pendingTriggerTarget?.cardId
        ? session.nameOf(choiceView.pendingTriggerTarget.cardId) : null;
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: upToPlan,
        commands: request.options,
        sourceName: upToSource,
        onOpenCard: openCardFullscreen,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // M300 (zlecenie właściciela 2026-09-03): OKNA RZUTU (Vaan, Halo Forager,
    // madness, rebound, suspend) — każda opcja to GOTOWY wariant rzutu
    // (etykiety K1/K2: tryb, stun, X) albo odmowa. Wiersz na opcję + radio +
    // Zatwierdź; plan MUSI biec przed multiTargetPlanOf, bo warianty okien
    // niosą `targets` (multiTargetPlanOf gubił odmowę — test M300/1).
    // M2 (dokończenie zgłoszenia właściciela 2026-09-19b, You're Confronted by
    // Robbers): czar modalny to DWA modale, nie lista kombinacji.
    //   krok 1 — tryb: „Zyskiwanie czasu" / „Wezwanie pomocy" (ten plan),
    //   krok 2 — decyzje WEWNĄTRZ trybu (cele) zwykłym rozgałęzieniem panelu:
    //            rekurencja z pod-zadaniem złożonym z wariantów wybranego trybu,
    //            więc cele zbiera ten sam kreator, co dla zwykłego czaru.
    // Wcześniej panel enumerował iloczyn „tryb × cele" (Robbers: 5 wierszy).
    // M405/C (uwaga z gry — Vandalize): „Choose one or both • Destroy target
    // artifact. • Destroy target land.” — kreator GNIĄZD wyboru: sekcja na
    // tryb-składnik (0–1 kandydata z WSZYSTKICH), tryb „oba” dostarcza
    // kandydatów gniazd, a tryb rzutu wynika z wyboru. Właściciel: „wybrania
    // 0-1 artefaktu ze wszystkich możliwych oraz 0-1 lądu ze wszystkich
    // możliwych” zamiast trzech gotowców z celami „pierwsze z brzegu”.
    // PRZED castModePlanOf — plan bardziej wyspecjalizowany (kontrakt kaskady
    // M300/1: od najwęższego do ogólnego).
    const oneOrBothFirst = (request.options ?? [])[0];
    const oneOrBothSpell = session.state?.objects?.get(oneOrBothFirst?.objectId)?.spell;
    const oneOrBothPlan = chooseOneOrBothPlanOf(request.options ?? [], oneOrBothSpell);
    if (oneOrBothPlan) {
      const oneOrBothLabels = oneOrBothPlan.slots.map((_, role) => {
        const modeIndex = oneOrBothPlan.slotModes?.[role]
          ?? oneOrBothSpell?.modes?.findIndex(mode => mode.oneOrBothSlot === role);
        const src = session.state?.objects?.get(oneOrBothPlan.objectId);
        return src?.spell?.modes?.[modeIndex]?.name ?? `cel ${modeIndex + 1}`;
      });
      const oneOrBothSource = session.state?.objects?.get(oneOrBothPlan.objectId) ?? null;
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: oneOrBothPlan,
        commands: request.options,
        slotLabels: oneOrBothLabels,
        intro: `${choiceGroupTitle(request, session, choiceView)} — ${oneOrBothPlan.selectionHint ?? 'wskaż 0–1 cel na każdą pozycję (co najmniej jedną)'}:`,
        introCard: oneOrBothSource?.cardId && session.cardDetails(oneOrBothSource.cardId)
          ? { cardId: oneOrBothSource.cardId, name: session.cardDetails(oneOrBothSource.cardId)?.name ?? session.nameOf(oneOrBothSource.cardId) }
          : null,
        onOpenCard: openCardFullscreen,
        onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // Wybór wielu trybów pokazuje składniki, nie wszystkie ich kombinacje.
    const modeOptionsForSet = request.options ?? [];
    const componentOptions = modeOptionsForSet.filter(cmd => Number.isInteger(cmd.modeIndex));
    const modeFirst = componentOptions[0];
    const modeSource = session.state?.objects?.get(modeFirst?.objectId ?? modeFirst?.cardId);
    const chooseModesPlan = chooseModesPlanOf(componentOptions, modeSource?.spell);
    const otherModeOptions = modeOptionsForSet.filter(cmd => !Number.isInteger(cmd.modeIndex));
    if (chooseModesPlan && otherModeOptions.length === 1
      && (otherModeOptions[0].decline === true || otherModeOptions[0].cast === false)) {
      // Okna opcjonalnego rzutu: odmowa jest osobną decyzją, nie jednym z
      // sześciu wariantów trybów. Po „Rzuć” wracamy do tego samego kreatora.
      const first = [otherModeOptions[0], componentOptions[0]];
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView, session, commands: first,
        plan: { buttonsMode: true, rows: [{ id: 'opt-0', label: 'Nie rzucaj' }, { id: 'opt-1', label: 'Rzuć — wybierz tryby' }] },
        intro: `${choiceGroupTitle(request, session, choiceView)} — rzuć albo odmów:`,
        introCard: modeSource?.cardId && session.cardDetails(modeSource.cardId)
          ? { cardId: modeSource.cardId, name: session.cardDetails(modeSource.cardId)?.name ?? session.nameOf(modeSource.cardId) }
          : null,
        onComplete: (cmd) => {
          if (cmd === first[0]) { hideModal('choice-request'); play(cmd); return; }
          openChoiceRequest(choiceRequest({ id: `${request.id ?? 'mode'}-wybor`, type: request.type ?? 'command', options: componentOptions }));
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    if (chooseModesPlan && otherModeOptions.length === 0) {
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView, session, plan: chooseModesPlan, commands: modeOptionsForSet,
        intro: `${choiceGroupTitle(request, session, choiceView)} — wybierz ${chooseModesPlan.count} tryby:`,
        introCard: modeSource?.cardId && session.cardDetails(modeSource.cardId)
          ? { cardId: modeSource.cardId, name: session.cardDetails(modeSource.cardId)?.name ?? session.nameOf(modeSource.cardId) }
          : null,
        onOpenCard: openCardFullscreen, onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (representative) => {
          const subset = modeOptionsForSet.filter(cmd => cmd.modeIndex === representative.modeIndex);
          if (subset.length === 1) { hideModal('choice-request'); play(subset[0]); return; }
          openChoiceRequest(choiceRequest({ id: `${request.id ?? 'mode'}-tryb-${representative.modeIndex}`,
            type: request.type ?? 'command', options: subset }));
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    const castModePlan = castModePlanOf(request.options ?? [])
      ?? epicChoiceModePlanOf(request.options ?? []);
    if (castModePlan) {
      const modeOptions = request.options ?? [];
      // Etap 7 (2026-11-05): źródło wyboru trybu ogólnie — nagłówek modala
      // dostaje hoverowalną nazwę czaru (introCard), nie tylko Epic.
      const modeChoiceSource = session.state?.objects?.get(castModePlan.objectId ?? castModePlan.cardId) ?? null;
      const modeChoiceCardId = modeChoiceSource?.cardId
        && session.cardDetails(modeChoiceSource.cardId) ? modeChoiceSource.cardId : null;
      const epicModeCardId = castModePlan.epicChoiceMode ? modeChoiceCardId : null;
      // M406 (uwaga z gry 2026-09-22): wiersz kroku 1 NIGDY nie niesie
      // wpiętego celu „pierwszy z brzegu” („jeden do tapa, jeden do untapa”
      // z etykiet reprezentantów) — etykieta = NAZWA TRYBU z modelu, cele
      // wybiera krok 2 (picker po pełnej liście kandydatów).
      const modeNameList = session.state?.objects?.get(castModePlan.objectId)?.spell?.modes ?? [];
      castModePlan.rows = castModePlan.rows.map((row, i) => ({
        ...row,
        label: modeNameList[castModePlan.modes[i]]?.name ?? `tryb ${castModePlan.modes[i] + 1}`,
        ...(castModePlan.epicChoiceMode ? { cardId: epicModeCardId } : {}),
      }));
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: castModePlan,
        commands: castModePlan.reps,
        intro: `${choiceGroupTitle(request, session, choiceView)} — wybierz tryb:`,
        introCard: modeChoiceCardId ? {
          cardId: modeChoiceCardId,
          name: session.cardDetails(modeChoiceCardId)?.name ?? session.nameOf(modeChoiceCardId),
        } : null,
        onOpenCard: openCardFullscreen,
        onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (repCmd) => {
          const subset = modeOptions.filter((cmd) => cmd.modeIndex === repCmd.modeIndex);
          const epicNeedsTarget = repCmd.type === 'resolve_epic_choice' && subset.some((cmd) =>
            Array.isArray(cmd.targets) && cmd.targets.some((id) => id != null));
          if (subset.length === 1 && !epicNeedsTarget) { hideModal('choice-request'); play(subset[0]); return; }
          openChoiceRequest(choiceRequest({
            id: `${request.id ?? 'mode'}-tryb-${repCmd.modeIndex}`,
            type: request.type ?? 'command',
            options: subset,
          }));
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }

    // Po wyborze karty Epic Experiment dostaje osobny picker celu — jeden
    // wiersz na legalny cel, również gdy istnieje tylko jeden kandydat. Jeśli
    // komenda niesie dalszy wymiar (np. koszt dodatkowy), po wyborze celu
    // zawężamy legalCommands i otwieramy ten następny wybór osobno.
    const epicTargetPlan = request.epicChoiceTargetChosen
      ? null : epicChoiceTargetPlanOf(request.options ?? []);
    if (epicTargetPlan) {
      const options = request.options ?? [];
      const epicObject = session.state?.objects?.get(epicTargetPlan.cardId) ?? null;
      const epicCardId = epicObject?.cardId && session.cardDetails(epicObject.cardId)
        ? epicObject.cardId : null;
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: epicTargetPlan,
        commands: options,
        intro: `${epicTargetPlan.maxTargets === 1 ? 'Wskaż legalny cel' : 'Wskaż legalne cele'}${epicTargetPlan.hasX ? ' i wartość X' : ''}:`,
        introCard: epicCardId ? {
          cardId: epicCardId,
          name: session.cardDetails(epicCardId)?.name ?? session.nameOf(epicCardId),
        } : null,
        onOpenCard: openCardFullscreen,
        onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (selected) => {
          // Ziarno z deskryptorem celów: kreator ZBUDOWAŁ komendę
          // (`targetCommandForSelection`), nie ma listy do zawężania —
          // dalsze kroki (koszt odrzucenia, mana) robi play().
          if (epicTargetPlan.targetChoiceMode && selected) {
            hideModal('choice-request');
            play(selected);
            return;
          }
          const selectedTargets = selected?.targets ?? [];
          const selectedKey = [...selectedTargets].filter((id) => id != null).sort().join('|');
          const sameTargetSelection = (option) => {
            if (!Array.isArray(option?.targets)) return false;
            if (epicTargetPlan.orderedTargets) {
              return option.targets.length === selectedTargets.length
                && option.targets.every((id, i) => id === selectedTargets[i]);
            }
            const optionKey = option.targets.filter((id) => id != null).sort().join('|');
            return optionKey === selectedKey;
          };
          const matchesSelectedDimensions = (option) => {
            if (epicTargetPlan.hasX && option.xValue !== selected?.xValue) return false;
            if (epicTargetPlan.costKey && option[epicTargetPlan.costKey] !== selected?.[epicTargetPlan.costKey]) return false;
            if (epicTargetPlan.stunKey
              && (option[epicTargetPlan.stunKey] ?? null) !== (selected?.[epicTargetPlan.stunKey] ?? null)) return false;
            if (epicTargetPlan.giftMode && Boolean(option.gifted) !== Boolean(selected?.gifted)) return false;
            if ((epicTargetPlan.giftRecipientIds?.length ?? 0) > 1
              && (option.giftRecipientId ?? null) !== (selected?.giftRecipientId ?? null)) return false;
            return true;
          };
          const targetOptions = options.filter((option) =>
            option?.type === 'resolve_epic_choice'
            && sameTargetSelection(option)
            && matchesSelectedDimensions(option));
          if (targetOptions.length === 1) {
            hideModal('choice-request');
            play(targetOptions[0]);
            return;
          }
          const targetLabel = selectedTargets.filter((id) => id != null).join('-') || 'none';
          const followup = choiceRequest({
            id: `${request.id ?? 'epic'}-target-${targetLabel}`,
            type: request.type ?? 'command',
            options: targetOptions,
          });
          openChoiceRequest(Object.freeze({ ...followup, epicChoiceTargetChosen: true }));
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }

    const epicDiscardPlan = epicChoiceDiscardPlanOf(request.options ?? []);
    if (epicDiscardPlan) {
      const epicObject = session.state?.objects?.get(epicDiscardPlan.cardId) ?? null;
      const epicCardId = epicObject?.cardId && session.cardDetails(epicObject.cardId)
        ? epicObject.cardId : null;
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: epicDiscardPlan,
        commands: request.options,
        intro: `Wybierz ${epicDiscardPlan.count} ${polishPluralCount(epicDiscardPlan.count, 'kartę', 'karty', 'kart')} do odrzucenia jako koszt:`,
        introCard: epicCardId ? {
          cardId: epicCardId,
          name: session.cardDetails(epicCardId)?.name ?? session.nameOf(epicCardId),
        } : null,
        onOpenCard: openCardFullscreen,
        onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }

    const castWindowPlan = castWindowPlanOf(request.options ?? []);
    if (castWindowPlan) {
      const opts = request.options ?? [];
      const labels = labelChoiceOptions(opts, session, choiceView);
      castWindowPlan.rows = opts.map((option, i) => ({
        id: castWindowPlan.rows[i].id,
        label: labels[i],
        cardId: cardIdForChoiceOption(option),
      }));
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: castWindowPlan,
        commands: request.options,
        intro: `${choiceGroupTitle(request, session, choiceView)} — wybierz wariant:`,
        onOpenCard: openCardFullscreen,
        onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // Uwaga C1 właściciela (2026-09-19, Merchant's Dockhand): „Tap X
    // untapped artifacts you control” — JEDEN przycisk „Aktywuj”, a po
    // kliknięciu kreator ze stepperem X (0..N) i listą artefaktów do
    // zaznaczenia DOKŁADNIE X. Żadnej enumeracji wariantów (kardynalna
    // zasada właściciela). Musi biec PRZED multiTargetPlanOf (warianty nie
    // niosą `targets`, więc tamten i tak ich nie weźmie — kolejność jawnie
    // odnotowana jak przy castWindowPlanOf).
    const tapXPlan = tapXArtifactsPlanOf(request.options ?? []);
    if (tapXPlan) {
      const tapXSource = (choiceView.zones?.battlefield ?? []).find((o) => o.id === tapXPlan.objectId);
      const tapXName = tapXSource?.cardId ? session.nameOf(tapXSource.cardId) : null;
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: tapXPlan,
        commands: request.options,
        sourceName: tapXName,
        intro: `${tapXName ? `${tapXName} — ` : ''}wybierz X (0–${tapXPlan.xMax}), potem zaznacz dokładnie X artefaktów do tapnięcia:`,
        onOpenCard: openCardFullscreen,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // Batch 62 (Fiery Justice): podział obrażeń wybierany przy rzucie — jeden
    // kreator ze stepperami, nie ściana wariantów. MUSI biec PRZED
    // multiTargetPlanOf (warianty mają ten sam zestaw celów z deskryptora).
    const dividedPlan = dividedCastPlanOf(request.options ?? []);
    if (dividedPlan) {
      const dividedSource = [...(choiceView.zones?.hand ?? []), ...(choiceView.zones?.battlefield ?? []),
        ...(choiceView.zones?.graveyard ?? []), ...(choiceView.zones?.exile ?? [])]
        .find((o) => o.id === dividedPlan.objectId);
      renderDamageDivisionWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        candidateIds: dividedPlan.candidateIds,
        total: dividedPlan.total,
        minTargets: dividedPlan.minTargets ?? 1,
        maxTargets: dividedPlan.maxTargets,
        sourceName: dividedSource?.cardId ? session.nameOf(dividedSource.cardId) : null,
        onOpenCard: openCardFullscreen,
        onComplete: ({ targetIds, amounts }) => {
          const cmd = commandForDivisionSelection(request.options, { targetIds, amounts });
          if (!cmd) return;
          hideModal('choice-request');
          play(cmd);
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    const multiPlan = multiTargetPlanOf(request.options ?? []);
    if (multiPlan) {
      // H (zgłoszenie 2026-10-15, Aerith „Schody”): tryb z `stunAmongTargets` to
      // „tapnij do N celów, jeden z nich dostaje stun”. Warstwa 1 nazywa to
      // tapnięciem, warstwa 2 (stun) dostaje osobny nagłówek z kreatora.
      if (multiPlan.stunKey) {
        const stunMode = session.state?.objects?.get(multiPlan.objectId)?.spell?.modes?.[multiPlan.modeIndex];
        if (stunMode?.stunAmongTargets) multiPlan.targetsLabel = 'Cele do tapnięcia';
      }
      const sourceObject = [...(choiceView.zones?.hand ?? []), ...(choiceView.zones?.battlefield ?? []),
        ...(choiceView.zones?.graveyard ?? []), ...(choiceView.zones?.exile ?? [])]
        .find((o) => o.id === multiPlan.objectId);
      const hasGiftDimension = multiPlan.giftMode || (multiPlan.giftRecipientIds?.length ?? 0) > 1;
      const targetPhrase = multiPlan.minTargets === 1 && multiPlan.maxTargets === 1 ? 'cel' : 'cele';
      const giftPhrase = multiPlan.giftMode
        ? 'zdecyduj, czy obiecać dar'
        : 'wybierz odbiorcę daru';
      const titleRequest = multiPlan.giftMode
        ? { ...request, options: (request.options ?? []).filter((cmd) => !cmd?.gifted) }
        : request;
      const giftIntro = hasGiftDimension
        ? `${choiceGroupTitle(titleRequest, session, choiceView)} — wybierz ${targetPhrase} i ${giftPhrase}:`
        : undefined;
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: multiPlan,
        commands: request.options,
        sourceName: sourceObject?.cardId ? session.nameOf(sourceObject.cardId) : null,
        intro: multiPlan.xOnly && multiPlan.type === 'cast_permanent'
          ? `${choiceGroupTitle(request, session, choiceView)} — wybierz X (${multiPlan.xMin}–${multiPlan.xMax}):`
          : giftIntro,
        // M207: nazwy POZYCJI celu prosto z Oracle karty („twój stwór”,
        // „stwór przeciwnika”, „karta-stwór w grobie”, „gracz”). Kreator sam
        // ich nie wymyśla — bierze deskryptor `spell.targets` (ADR 0002).
        slotLabels: multiPlan.slots
          ? (registry.get(sourceObject?.cardId)?.spell?.targets ?? []).map((spec) => targetTypeLabel(spec))
          : null,
        onOpenCard: openCardFullscreen,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // M257-r5/C (uwaga z testów): koszt dodatkowy „poświęć stwora” (Bone
    // Splinters, Severed Strands) — silnik enumeruje ILOCZYN (ofiara × cel)
    // i panel pokazywał N×M przycisków („dostaję listę wszystkich
    // kombinacji”). Teraz DWA osobne wybory ptaszkiem: cel czaru + stwór do
    // poświęcenia; zatwierdzenie wraca do komendy z legalCommands (L48:
    // bot i silnik bez zmian). Wyzwalacz (sacrificeCastPlanOf): cała grupa
    // ma obowiązkowe poświęcenie, ≥1 cel i ≥2 ofiary — inaczej zwykła
    // lista (Village Rites bez celu; Lash of the Balrog z wariantem
    // payAltCost {4}, którego kreator by ukrył).
    // F1 (zgłoszenie właściciela 2026-11-21, Lash of the Balrog): kwota
    // zapłaty alternatywnej (`additionalCost.orPayMana`) siedzi w pełnym
    // stanie, nie w komendach — plan dostaje ją na wiersz „Zapłać {N}”.
    const sacrificeAltPay = (() => {
      const castId = (request.options ?? []).find((c) => c?.type === 'cast_spell')?.objectId ?? null;
      const spell = castId ? session.state?.objects?.get(castId)?.spell : null;
      return Number.isInteger(spell?.additionalCost?.orPayMana) ? spell.additionalCost.orPayMana : null;
    })();
    const sacrificePlan = sacrificeCastPlanOf(request.options ?? [], { altPayAmount: sacrificeAltPay });
    if (sacrificePlan) {
      const sourceObject = [...(choiceView.zones?.hand ?? []), ...(choiceView.zones?.battlefield ?? []),
        ...(choiceView.zones?.graveyard ?? []), ...(choiceView.zones?.exile ?? [])]
        .find((o) => o.id === sacrificePlan.objectId);
      const targetSpec = ((registry.get(sourceObject?.cardId) ?? {}).spell?.targets ?? [])[0] ?? null;
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: sacrificePlan,
        commands: request.options,
        sourceName: sourceObject?.cardId ? session.nameOf(sourceObject.cardId) : null,
        // Etykiety SEKCJI z Oracle (ADR 0002) + stały opis kosztu.
        slotLabels: [targetSpec ? targetTypeLabel(targetSpec) : 'cel', 'Poświęcenie (koszt)'],
        onOpenCard: openCardFullscreen,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // M298/A: wybór JEDNEGO celu (STS „zniszcz stwór”, ETB Bone Shreddera)
    // padał na ścianę przycisków z mylącym ptaszkiem wyciszenia — teraz ten
    // sam kreator: wiersze radio, podgląd nazwą, Zatwierdź. Plan poświęcenia
    // (sacrificeCastPlanOf) ma PIERWSZEŃSTWO — grupy „cel + ofiara" też są
    // jednocelowe, ale mają dodatkowy wymiar, którego ten plan nie widzi.
    // A (zlecenie właściciela 2026-09-12): WSADOWE szukanie — łańcuch szukań
    // o identycznych parametrach (Springbloom Druid / Roiling Regrowth)
    // to JEDEN modal-stepper („wskaż do N kart łącznie"), nie seria modali
    // pojedynczych. MUSI biec PRZED singleTargetPlanOf, bo warianty
    // resolve_search_choice pasują też do rodziny jednowyborowej.
    // searchBatchPlanOf zwraca null dla Final Parting (mieszane destynacje),
    // wyborów destynacji i szukań bez łańcucha — te idą starą ścieżką.
    const searchOptions = request.options ?? [];
    const searchBatch = searchOptions.length > 0
      && searchOptions.every((cmd) => cmd?.type === 'resolve_search_choice')
      ? searchBatchPlanOf(session.state?.pendingSearchChoice) : null;
    if (searchBatch) {
      // Wiersz na distinct cardId (oferty dedupują po cardId, M122/#2) —
      // licznik wiersza = liczba egzemplarzy u decydenta; kolejność wierszy
      // = kolejność ofert (biblioteki), deterministyczna (ADR 0005).
      const batchCards = choiceView.pendingSearchChoice?.cards ?? [];
      const cardIdOfFound = new Map(batchCards.map((c) => [c?.id, c?.cardId]));
      const counts = new Map();
      for (const c of batchCards) {
        if (c?.cardId == null) continue;
        counts.set(c.cardId, (counts.get(c.cardId) ?? 0) + 1);
      }
      const seenBatchCard = new Set();
      searchBatch.rows = [];
      for (const cmd of searchOptions) {
        if (cmd.found == null) continue; // wariant decline — nie wiersz
        const cardId = cardIdOfFound.get(cmd.found)
          ?? session.state?.objects?.get(cmd.found)?.cardId ?? null;
        if (cardId == null || seenBatchCard.has(cardId)) continue;
        seenBatchCard.add(cardId);
        searchBatch.rows.push({ cardId, count: Math.max(1, counts.get(cardId) ?? 1) });
      }
      renderSearchBatchWizard(els.choiceRequestBody, { ...(typeof modalCardIdHoverProps !== 'undefined' ? modalCardIdHoverProps : {}),
        view: choiceView,
        session,
        plan: searchBatch,
        commands: searchOptions,
        sourceName: choiceView.pendingSearchChoice?.sourceCardId
          ? session.nameOf(choiceView.pendingSearchChoice.sourceCardId) : null,
        intro: `${choiceGroupTitle(request, session, choiceView)} — wskaż karty (do ${searchBatch.maxPicks} łącznie ze wszystkich szukań):`,
        onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (picks) => { hideModal('choice-request'); submitSearchBatch(picks, searchBatch); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    const singlePlan = singleTargetPlanOf(request.options ?? []);
    if (singlePlan) {
      const sourceObject = singlePlan.objectId == null
        ? null
        : [...(choiceView.zones?.hand ?? []), ...(choiceView.zones?.battlefield ?? []),
          ...(choiceView.zones?.graveyard ?? []), ...(choiceView.zones?.exile ?? [])]
          .find((o) => o.id === singlePlan.objectId);
      // ETB (resolve_trigger_target) nie ma objectId — źródło z pendingu.
      const triggerCardId = singlePlan.objectId == null ? choiceView.pendingTriggerTarget?.cardId : null;
      const hasExplicitSource = Boolean(sourceObject?.cardId) || Boolean(triggerCardId);
      // A1/A2 (Final Parting): dla decyzji bez jawnego sourceObject (np.
      // szukanie w bibliotece, gdzie źródło jedzie z innego pendingu niż
      // pendingTriggerTarget) budujemy intro przez choiceGroupTitle, który
      // zna per-typ gałęzie tytułów (w tym nazwę + cel strefy). Dla decyzji
      // z nazwanym źródłem (cel triggera) sourceName wystarczy — intro
      // generuje się automatycznie w kreatorze.
      const intro = hasExplicitSource
        ? null
        : `${choiceGroupTitle(request, session, choiceView)} — wskaż ${singlePlan.itemLabel ?? 'cel'}:`;
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: singlePlan,
        commands: request.options,
        sourceName: sourceObject?.cardId ? session.nameOf(sourceObject.cardId)
          : (triggerCardId ? session.nameOf(triggerCardId) : null),
        intro,
        onOpenCard: openCardFullscreen,
        onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // M298/A: mulligan „zatrzymaj rękę / weź mulligan” — dwa wiersze radio
    // zamiast dwóch wielkich przycisków (ten sam kreator, L48 bez zmian).
    const mulliganKeep = mulliganKeepPlanOf(request.options ?? []);
    if (mulliganKeep) {
      // Widok niesie też UKRYTE karty przeciwnika (`hidden: true`) — licznik
      // „Zatrzymaj rękę (N kart)” dotyczy wyłącznie własnej ręki (zmierzone
      // żywym testerem: bez filtra wychodziło 14 = 7 swoich + 7 wroga).
      const handSize = (choiceView.zones?.hand ?? [])
        .filter((o) => o.controllerId === choiceView.playerId).length;
      mulliganKeep.rows = [
        { id: 'keep', label: `Zatrzymaj rękę (${handSize} ${polishPluralCount(handSize, 'karta', 'karty', 'kart')})` },
        { id: 'mulligan', label: 'Weź mulligan' },
      ];
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: mulliganKeep,
        commands: request.options,
        intro: 'Mulligan — wybierz:',
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    const lookKind = lookWizardKindOf(request, choiceView);
    // M260/A (uwaga właściciela z PR #89): decyzja „zajrzyj?” musi zapaść
    // PRZED pokazaniem kart, dlatego osobny wizard (scry od razu pokazuje
    // karty — tam „look” jest obowiązkowy). Nazwa funkcji idzie po czynności,
    // nie po karcie, która ją wprowadziła (ADR 0002, M293).
    if (lookKind === 'peek-pick') {
      const pending = choiceView.pendingFertileThicket;
      renderPeekPickOrderWizard(els.choiceRequestBody, { ...(typeof modalCardHoverProps !== 'undefined' ? modalCardHoverProps : {}),
        cards: pending.cards.map((card) => ({ id: card.id, cardId: card.cardId, name: session.nameOf(card.cardId) })),
        basicLandIds: pending.basicLandIds ?? [],
        // M201/F: nazwa karty z danych (ADR 0002) — intro nazywa źródło decyzji.
        sourceName: pending.sourceCardId ? session.nameOf(pending.sourceCardId) : null,
        onOpenCard: (cardId) => openCardFullscreenByCardId(cardId),
        // M112: klucz sondy dla kliknięć DOMYKAJĄCYCH wizard (rezygnacja,
        // ostatnia karta sortera) — krok pośredni uczciwie bez klucza.
        probeKeyFor: (built) => commandOptionKey({ type: 'resolve_fertile_thicket', playerId: choiceView.playerId, ...built }),
        onComplete: (built) => {
          hideModal('choice-request');
          play({ type: 'resolve_fertile_thicket', playerId: choiceView.playerId, ...built });
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // Uwaga F właściciela (Impulse): po obowiązkowym wyborze jednej karty
    // zbieramy kolejność reszty po jednym kliknięciu od samego dna. Adapter
    // odwraca ją do engine'owego bottomOrder i dopiero wtedy wysyła JEDNĄ
    // komendę; legalCommands nie enumeruje żadnych permutacji.
    if (lookKind === 'pick-one-rest-bottom') {
      const pending = choiceView.pendingLookTopN;
      renderPickOneRestBottomWizard(els.choiceRequestBody, { ...(typeof modalCardHoverProps !== 'undefined' ? modalCardHoverProps : {}),
        cards: pending.cards.map((card) => ({ id: card.id, cardId: card.cardId, name: session.nameOf(card.cardId) })),
        pickTo: pending.pickTo,
        sourceName: pending.sourceCardId ? session.nameOf(pending.sourceCardId) : null,
        onOpenCard: (cardId) => openCardFullscreenByCardId(cardId),
        // Sonda działa na kanonicznej legalnej ofercie wyboru karty. Dodanie
        // bottomOrder do klucza wymagałoby wygenerowania wszystkich permutacji
        // w legalCommands — dokładnie tego, czego ta interakcja ma unikać.
        probeKeyFor: (built) => commandOptionKey({
          type: 'resolve_look_top_choice', playerId: choiceView.playerId, cardId: built.cardId,
        }),
        onComplete: (built) => {
          hideModal('choice-request');
          play({ type: 'resolve_look_top_choice', playerId: choiceView.playerId, ...built });
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    if (lookKind) {
      const pending = lookKind === 'surveil' ? choiceView.pendingSurveil
        : lookKind === 'index' ? choiceView.pendingIndex
        : choiceView.pendingScry;
      renderLookWizard(els.choiceRequestBody, { ...(typeof modalCardHoverProps !== 'undefined' ? modalCardHoverProps : {}),
        kind: lookKind,
        // M167/C (uwaga właściciela): karty w wizardzie scry/surveil są
        // KLIKALNE — cardId + handler pełnoekranowej ilustracji (jak nazwy
        // stworów w wizardzie walki, M66/B/R).
        cards: pending.cards.map((card) => ({ id: card.id, cardId: card.cardId, name: session.nameOf(card.cardId) })),
        onOpenCard: (cardId) => openCardFullscreenByCardId(cardId),
        // M112: klucz sondy „oferta bez skutku" dla decyzji KOŃCZĄCEJ wizard
        // (wizard sam nie zna playerId ani typu komendy).
        // M136 (backlog): objęty także `index` — dotąd jedyny wizard tej
        // rodziny całkiem poza pomiarem Żywego Testera.
        probeKeyFor: (built) => {
          // Engine oferuje resolve_scry BEZ pola przy pustym wyborze — klucz
          // musi mieć ten sam kształt, inaczej sonda trafi w inny wariant.
          const payload = Object.fromEntries(Object.entries(built)
            .filter(([, value]) => !Array.isArray(value) || value.length > 0));
          const type = lookKind === 'surveil' ? 'resolve_surveil'
            : lookKind === 'index' ? 'resolve_index_choice'
            : 'resolve_scry';
          return commandOptionKey({ type, playerId: choiceView.playerId, ...payload });
        },
        onComplete: (built) => {
          hideModal('choice-request');
          if (lookKind === 'index') {
            play({ type: 'resolve_index_choice', playerId: choiceView.playerId, order: built.order });
          } else {
            play({ type: lookKind === 'surveil' ? 'resolve_surveil' : 'resolve_scry', playerId: choiceView.playerId, ...built });
          }
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // M66 (B/R): walka — zamiast list kombinacji wizard z przełącznikami
    // (atakujący/blokujący) i stepperami (rozdzielanie obrażeń).
    if (request.type === 'declare_attackers' || request.type === 'declare_blockers') {
      renderCombatWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        kind: request.type === 'declare_attackers' ? 'attackers' : 'blockers',
        view: choiceView, session, options: request.options,
        // E6: pula kandydatów na blokerów z widoku — legalny blok musi być
        // osiągalny w wizardzie niezależnie od kształtu menu (CR 509.1b);
        // po zgłoszeniu F (2026-11-05) menu jest kompletne.
        blockCandidates: choiceView.blockCandidates ?? null,
        // G, etap 1: deskryptor problemu walki — kreator buduje deklarację
        // z kandydatów i puli, a `options` niesie tylko ziarna startowe.
        combatDeclaration: choiceView.combatDeclaration ?? null,
        // Uwaga C (2026-08-11): klik w nazwę stwora otwiera pełny ekran karty.
        onOpenCard: (objectId) => openCardFullscreen(objectId),
        onComplete: (built) => {
          hideModal('choice-request');
          play(built);
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // M241 (zgłoszenie J): koszt Escape wybiera się ptaszkami z listy
    // kandydatów (jak resztę multiselektów), bez enumeracji podzbiorów.
    // Zatwierdzenie składa resolve_escape_exile z wybranych identyfikatorów.
    if (request.type === 'escape_exile') {
      const pending = choiceView.pendingEscapeExile;
      if (!pending || pending.sourceCardId == null || !Array.isArray(pending.candidateIds)) {
        hideModal('choice-request');
        play(request.options[0]);
        return;
      }
      const cards = pending.candidateIds.map((id) => {
        const object = session.state?.objects?.get(id);
        return { id, cardId: object?.cardId ?? null, name: session.nameOfObject(id) ?? id };
      });
      renderEscapeExileWizard(els.choiceRequestBody, { ...(typeof modalCardHoverProps !== 'undefined' ? modalCardHoverProps : {}),
        candidates: cards,
        exileCount: pending.exileCount,
        sourceName: pending.sourceCardId ? session.nameOf(pending.sourceCardId) : null,
        manaCost: pending.manaCost ?? null,
        playerId: choiceView.playerId,
        onOpenCard: (cardId) => openCardFullscreenByCardId(cardId),
        onComplete: (exileIds) => {
          hideModal('choice-request');
          play({ type: 'resolve_escape_exile', playerId: choiceView.playerId, exileIds });
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // Batch 57/B4 (Delve, CR 702.66): koszt rzutu to wygnanie DOWOLNEJ liczby
    // kart z własnego grobu (każda `{1}` części generycznej) — jak Escape
    // wybiera się to ptaszkami, ale liczba jest zmienna, więc wizard pokazuje
    // koszt po każdej zmianie i blokuje liczby nieopłacalne (L48).
    if (request.type === 'delve_exile') {
      const pending = choiceView.pendingDelveExile;
      if (!pending || pending.sourceCardId == null || !Array.isArray(pending.candidateIds)) {
        hideModal('choice-request');
        play(request.options[0]);
        return;
      }
      const cards = pending.candidateIds.map((id) => {
        const object = session.state?.objects?.get(id);
        return { id, cardId: object?.cardId ?? null, name: session.nameOfObject(id) ?? id };
      });
      renderDelveExileWizard(els.choiceRequestBody, { ...(typeof modalCardHoverProps !== 'undefined' ? modalCardHoverProps : {}),
        candidates: cards,
        maxExile: pending.maxExile,
        affordableCounts: pending.affordableCounts ?? null,
        sourceName: pending.sourceCardId ? session.nameOf(pending.sourceCardId) : null,
        manaCost: pending.manaCost ?? null,
        playerId: choiceView.playerId,
        onOpenCard: (cardId) => openCardFullscreenByCardId(cardId),
        onComplete: (exileIds) => {
          hideModal('choice-request');
          play({ type: 'resolve_delve_exile', playerId: choiceView.playerId, exileIds });
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    if (request.type === 'damage_assignment') {
      const pending = choiceView.pendingDamageAssignment;
      if (!pending || pending.playerId !== choiceView.playerId || pending.entries.length === 0) {
        // Brak danych (np. blokery zginęli) — domyślny wariant prosto.
        hideModal('choice-request');
        play(request.options[0]);
        return;
      }
      renderDamageWizard(els.choiceRequestBody, {
        view: choiceView, session, pending,
        defaultCommand: request.options[0],
        // M292: jedyny ekran stołu bez tej konwencji — nazwa blokera otwiera
        // kartę jak w walce, podziale obrażeń i kreatorze celów (patrz picker).
        onOpenCard: (objectId) => openCardFullscreen(objectId),
        // M136 (backlog: „damage wizard poza osią noop"): klucz sondy dla
        // przycisku zatwierdzenia — wizard składa komendę ze stepperów, więc
        // sam liczy jej kształt, a tu dokładamy tożsamość komendy.
        probeKeyFor: (built) => commandOptionKey(built),
        ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        onComplete: (cmd) => {
          hideModal('choice-request');
          play(cmd);
        },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // M301→M302 (decyzje właściciela 2026-09-03): WSPÓLNY HELPER domyka
    // WSZYSTKIE pozostałe wybory — plan przyciskowy jest ogólny (bez listy
    // rodzin): małe enumeracje (kolory, tryby, tak/nie…), search_choice,
    // undercity, grupy „1 kandydat + odmowa” (Jill) i każdy przyszły kształt,
    // którego nie wziął dedykowany plan. Wiersz-przycisk: jeden klik =
    // DOKŁADNA komenda z legalCommands (L48), wspólne intro/Anuluj/podgląd
    // kart/klucz sondy (M104). Kolejność CELOWO ostatnia: wizardy typowane
    // (scry/surveil/index, walka, podział obrażeń, escape) i plany celów mają
    // pierwszeństwo — stąd test M302/4 pilnuje tej kolejności.
    const buttonsPlan = buttonsPlanOf(request.options ?? []);
    if (buttonsPlan) {
      const opts = request.options ?? [];
      const labels = labelChoiceOptions(opts, session, choiceView);
      buttonsPlan.rows = opts.map((option, i) => ({
        id: buttonsPlan.rows[i].id,
        label: labels[i],
        cardId: cardIdForChoiceOption(option),
      }));
      renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
        view: choiceView,
        session,
        plan: buttonsPlan,
        commands: request.options,
        intro: choiceGroupTitle(request, session, choiceView),
        // O2: clash — nazwa karty wywołującej na początku nagłówka (klikalna).
        introCard: introCardForRequest(request, choiceView),
        onOpenCard: openCardFullscreen,
        onOpenCardByCardId: openCardFullscreenByCardId,
        onComplete: (cmd) => { hideModal('choice-request'); play(cmd); },
        onCancel: () => hideModal('choice-request'),
      });
      showModal('choice-request');
      return;
    }
    // M102/U3: etykiety liczymy dla CAŁEJ listy naraz — labelChoiceOptions
    // dokleja numer „(2 z 17)" wyłącznie do faktycznych duplikatów, żeby
    // kilka egzemplarzy tej samej karty („Szukanie: Forest" ×17, cztery landy
    // do poświęcenia) dało się od siebie odróżnić.
    const optionLabels = new Map();
    {
      const opts = request.options ?? [];
      const labels = labelChoiceOptions(opts, session, choiceView);
      opts.forEach((option, i) => optionLabels.set(option, labels[i]));
    }
    renderChoiceRequest(els.choiceRequestBody, request, { ...(typeof modalCardHoverProps !== 'undefined' ? modalCardHoverProps : {}),
      // Nagłówek modala = ten sam opis co etykieta w „Twoje działania"
      // („Aura: Benevolent Blessing", „Wybierz: Mulligan" — uwaga A, 2026-08-10).
      introLabel: choiceGroupTitle(request, session, choiceView),
      labelForOption: (option) => optionLabels.get(option) ?? commandLabel(option, session, choiceView),
      // M89 cd. (bug D): ptaszek wyciszenia dla instant z wyborem celu
      // (Fake Your Own Death, Carrion Call, Negate). Dotychczas ptaszek
      // rysowany tylko w panelu akcji dla pojedynczych opcji; dla wariantów
      // wewnątrz wizarda (cast_spell z targets w entry.request) ptaszek
      // nie pojawiał się — auto-pass nie mógł pominąć takiego czaru.
      ignoredOptionKeys, onToggleIgnoredOption: toggleIgnoredOption,
      // M201/C2: karta wskazywana przez opcję → podgląd pełnoekranowy.
      // Identyfikator karty bierzemy z PEŁNEGO stanu sesji (widok chowa
      // cardId kart z ręki przeciwnika — FoW), dokładnie jak commandLabel.
      onOpenCard: openCardFullscreenByCardId,
      cardIdOfOption: (option) => cardIdForChoiceOption(option),
      cardNameOfOption: (option) => {
        const cardId = cardIdForChoiceOption(option);
        // I: pseudo-id lochu nie żyje w rejestrze — nazwa z karty specjalnej
        // (etykieta przycisku podglądu na awaryjnej ścianie renderChoiceRequest).
        if (cardId === 'undercity') return UNDERCITY_DUNGEON.name;
        return cardId && session ? (session.cardDetails(cardId)?.name ?? null) : null;
      },
      onResponse: (response) => {
        hideModal('choice-request');
        play(response.value);
      },
    });
    showModal('choice-request');
  }

  /**
   * M232 — tryb wysoko-graficzny: pełnoekranowa warstwa z ilustracjami
   * rzucanej karty — FOT u góry, pod nią para KON+Scryfall (I2) oraz mała
   * podpowiedź rzucającego (I1). Otwierana z obserwatora `onCast` sesji
   * (moment rzucenia).
   * Klik/tap w dowolnym miejscu zamyka TYLKO tę warstwę (obsługa niżej, przy
   * pozostałych warstwach). Pokazujemy wyłącznie karty z lokalnymi
   * ilustracjami (artId) — inaczej warstwa byłaby pusta.
   */
  let artShowcaseOpenedAt = 0;
  /**
   * B (uwaga właściciela): permanenty, których PIERWSZE odwrócenie już
   * pokazało warstwę wysoko-graficzną. Kolejne odwrócenia tej samej karty
   * (wilkołaki transformują się co upkeep) nie otwierają warstwy — gracz
   * widział już obie strony. Klucz = objectId permanentu (trwały przez
   * całą partię; czyszczony w startGame).
   */
  const transformedShowcaseShown = new Set();
  /**
   * M254/C (zgłoszenie właściciela): KOLEJKA rzutów. Wcześniej warstwa
   * otwierała się w trakcie pętli `advance()`, więc kolejne rzuty w jednej
   * sekwencji nadpisywały ją i gracz widział wyłącznie OSTATNI (własny czar
   * znikał, pokazywał się czar nieprzyjaciela z następnej tury). Teraz:
   *  - `onCast` dokłada rzut do kolejki i prosi sesję o pauzę (zwraca true);
   *  - zamknięcie warstwy otwiera NASTĘPNY rzut z kolejki;
   *  - dopiero po opróżnieniu kolejki gra jest wznawiana.
   */
  function artShowcaseOpen() {
    return els.artShowcase?.className === 'art-showcase active';
  }
  // Moduł czysty (testowalny headless) — kolejka mówi, KIEDY otworzyć warstwę.
  const artShowcaseQueue = createArtShowcaseQueue({
    isOpen: artShowcaseOpen,
    open: ({ cardId, playerId, verb, label }) => openArtShowcase(cardId, playerId, { verb, label }),
  });
  /** Otwiera kolejny rzut z kolejki (jeśli jest). Zwraca true, gdy otwarto. */
  function openNextArtShowcase() {
    return artShowcaseQueue.next();
  }
  function openArtShowcase(cardId, playerId = null, { verb = 'Rzuca', label = null } = {}) {
    if (!session || !els.artShowcase) return false;
    if (!topbarToggles.hiGfxOn()) return false;
    const card = session.cardDetails(cardId);
    if (!cardHasShowcaseArt(card)) return false;
    // I1 (zgłoszenie właściciela 2026-08-28): warstwa odpala się dla kart
    // OBU stron — mała podpowiedź, KTO rzucił („Czarodziejka"/„Nieprzyjaciel",
    // imiona jak w sekcji „Przebieg tur"; fallback: nazwa gracza z widoku).
    // B (DFC): dla transformacji podpis brzmi „Przemiana: <karta>", nie
    // „Rzuca: <gracz>" — `label` nadpisuje podmiot, `verb` — czasownik.
    const casterName = label ?? TURN_NAMES[playerId]
      ?? session.view()?.players?.find((pl) => pl.id === playerId)?.name
      ?? null;
    renderCardArtShowcase(els.artShowcase, card, { casterName, verb });
    els.artShowcase.className = 'art-showcase active';
    els.artShowcase.setAttribute('aria-hidden', 'false');
    artShowcaseOpenedAt = Date.now();
    // 15f: dźwięk czaru GRA RAZEM z warstwą (także porcjami z kolejki).
    playCastSound({ player: castSoundPlayer, card });
    return true;
  }

  /**
   * M254/C: obserwator `onCast` — dokłada rzut do kolejki, otwiera warstwę
   * (gdy wolna) i PROSI o pauzę (`true` → sesja wstrzymuje `advance()`).
   * Gdy tryb jest wyłączony albo karta nie ma ilustracji — zwraca false
   * (gra toczy się dalej bez pauzy, dokładnie jak dotąd).
   */
  function onCastShowcase({ cardId, playerId, eventType, faceDown }) {
    // M257 r3 (uwaga A właściciela + doprecyzowanie): karta twarzą w dół
    // (Morph, CR 708.2) ukrywa tożsamość PRZED PRZECIWNIKIEM — warstwa
    // ilustracji (FOT/KON/Scryfall + podpis „Rzuca: Nieprzyjaciel") nie
    // może zdradzić, co BOT rzucił ukrytego. Właściciel: „w ogóle ta warstwa
    // nie powinna się pokazywać” (przy kartach ukrytych rzucanych przez
    // bota), a potem doprecyzował: „własny morph gracza otwiera warstwę.
    // FoW dotyczy tylko zagrań bota” — stąd krycie tylko gdy rzucający
    // to bot (widok = HUMAN_ID; rzucający zna swoją kartę, CR 708.5).
    if (isCastHiddenFromViewer({ faceDown, playerId }, HUMAN_ID)) return false;
    if (!session) return false;
    // 15f: „moment analogiczny do pokazania warstwy" — gdy warstwy nie
    // będzie (tryb OFF albo karta bez artId), dźwięk gra w chwili rzutu.
    // Ukryty rzut (wyżej) milczy tak jak nie pokazuje warstwy (M257 r3).
    if (!topbarToggles.hiGfxOn()) {
      playCastSound({ player: castSoundPlayer, card: session.cardDetails(cardId) });
      return false;
    }
    const card = session.cardDetails(cardId);
    if (!cardHasShowcaseArt(card)) {
      playCastSound({ player: castSoundPlayer, card });
      return false;
    }
    // 'opened' | 'queued' — w obu przypadkach gra ma stanąć; dźwięk gra
    // w openArtShowcase, czyli RAZEM z obrazem (bez rozjazdu kolejki).
    const verb = castShowcaseVerbOf(eventType);
    return artShowcaseQueue.push({ cardId, playerId, verb }) != null;
  }

  /**
   * B (uwaga właściciela): obserwator `onTransform` — PIERWSZE odwrócenie
   * dwustronnej karty otwiera warstwę wysoko-graficzną (FOT, KON, Scryfall
   * NOWEJ strony), jeśli ptaszek trybu włączony — analogicznie do rzutu
   * czaru. Każde KOLEJNE odwrócenie tego samego permanentu jest pomijane
   * (gracz widział już obie strony). Podpis „Przemiana: <karta>".
   */
  function onTransformShowcase({ cardId, playerId, objectId }) {
    if (!session) return false;
    if (objectId == null || transformedShowcaseShown.has(objectId)) return false;
    if (!topbarToggles.hiGfxOn()) {
      transformedShowcaseShown.add(objectId);
      playCastSound({ player: castSoundPlayer, card: session.cardDetails(cardId) });
      return false;
    }
    const card = session.cardDetails(cardId);
    if (!cardHasShowcaseArt(card)) {
      transformedShowcaseShown.add(objectId);
      playCastSound({ player: castSoundPlayer, card });
      return false;
    }
    transformedShowcaseShown.add(objectId);
    return artShowcaseQueue.push({
      cardId,
      playerId,
      verb: 'Przemiana',
      label: card.name ?? session.nameOf(cardId) ?? null,
    }) != null;
  }

  /** Zamknięcie warstwy: następny rzut z kolejki albo wznowienie gry (M254/C). */
  function closeArtShowcase() {
    castSoundPlayer.stop();
    if (!els.artShowcase) return;
    els.artShowcase.className = 'art-showcase';
    els.artShowcase.setAttribute('aria-hidden', 'true');
    els.artShowcase.textContent = '';
    artShowcaseOpenedAt = 0;
    if (openNextArtShowcase()) return; // kolejny rzut czeka — gra nadal stoi
    if (!session?.artPausePending) return;
    session.continueArtPlay();
    autosave();
    rerender();
    showBotMoves();
  }

  /**
   * Karta na pełnym ekranie (M18): dwuklik/double-tap na dowolnym kaflu oraz
   * pojedyncze tapnięcie karty, która nie ma teraz żadnych akcji (karta
   * przeciwnika, grób) — wtedy menu kontekstowe byłoby pustym oknem.
   * Warstwa pamięta strefę karty — swipe karuzeluje po niej (patrz niżej).
   */
  function openCardFullscreen(objectId) {
    if (!session || !els.cardFullscreenBody) return;
    hideModal('context-menu');
    // B2 (2026-08-12): nie chowamy choice-request — fullscreen (z-index 2600)
    // przykrywa modal (1500). Zamknięcie odsłania wizard ataku/bloku.
    // hideModal('choice-request') wracało na stół (jak B23 przy bot-move).
    const view = session.view();
    let found = null;
    let zoneKey = null;
    for (const [key, list] of Object.entries(view.zones)) {
      const match = (list ?? []).find((o) => o.id === objectId);
      if (match) { found = match; zoneKey = key; break; }
    }
    if (!found || found.hidden) return;
    fullscreenContext = { objectId, zoneKey };
    renderFullscreenFor(found, zoneKey);
    els.cardFullscreen.className = 'fullscreen active';
    fullscreenOpenedAt = Date.now();
  }

  /** Rysuje kartę na pełnym ekranie z pozycją karuzeli strefy („2 / 7"). */
  function renderFullscreenFor(object, zoneKey) {
    const list = (session.view().zones[zoneKey] ?? []).filter((o) => !o.hidden);
    const index = list.findIndex((o) => o.id === object.id);
    const positionText = list.length >= 2 && index >= 0 ? `${index + 1} / ${list.length}` : null;
    renderCardFullscreen(els.cardFullscreenBody, cardInfoForFullscreen(object), { positionText });
  }

  /**
   * Karuzela pełnego ekranu (decyzja właściciela 2026-08-05): swipe w lewo
   * to KOLEJNA karta tej samej strefy (np. ręki), w prawo — POPRZEDNIA;
   * zapętlenie na końcach listy. Zakryte karty (ręka/stos przeciwnika)
   * pomijamy. Karuzela czyta bieżący widok — pomiędzy otwarciem a swipem
   * strefa mogła się zmienić (Akcje w tle) i wtedy po prostu brakuje indeksu.
   */
  function cycleFullscreenCard(direction) {
    if (!session || !els.cardFullscreenBody || !fullscreenContext?.zoneKey) return;
    const list = (session.view().zones[fullscreenContext.zoneKey] ?? []).filter((o) => !o.hidden);
    if (list.length < 2) return;
    const index = list.findIndex((o) => o.id === fullscreenContext.objectId);
    if (index < 0) return;
    const next = list[(index + direction + list.length) % list.length];
    fullscreenContext.objectId = next.id;
    renderFullscreenFor(next, fullscreenContext.zoneKey);
    // Swipe = „ponowne otwarcie": syntetyczny click po touchend nie może
    // zamknąć warstwy (okno w ignoreClick warstwy tapów).
    fullscreenSwipedAt = Date.now();
  }

  function closeCardFullscreen() {
    if (els.cardFullscreen) els.cardFullscreen.className = 'fullscreen';
    fullscreenContext = null;
    // Bug #2: fullscreen z miniaturki w modalu „Rozgrywka" chował
    // modal (hideModal('bot-move') w openCardFullscreenByCardId). Zamknięcie
    // fullscreen musi wrócić do modala, jeśli gra jest nadal wstrzymana
    // (awaitingBotAck). W B23 + fix nie chowamy już modala, więc to jest
    // bezpiecznik dla stanu sprzed fixa oraz dla ręcznego hide.
    if (fullscreenOpenedFromBotMove) {
      fullscreenOpenedFromBotMove = false;
      if (session?.botPausePending && els.botMove && els.botMoveBody) {
        // Treść modala już jest wyrenderowana (renderBotMoves + clearBotMoves),
        // więc wystarczy odkryć warstwę — nie wołamy showBotMoves (wyczyściłby
        // i zrobił continue).
        showModal('bot-move');
      }
    }
  }

  /**
   * Otwiera pełny ekran karty mając tylko `cardId` (gdy nie ma objectId,
   * np. miniaturka w modalu ruchu bota — `botMoves` przechowuje tylko
   * `cardId` z eventu). Dane karty czytamy z registry (analogicznie do
   * `cardInfoForFullscreen`, ale bez obiektu gry).
   */
  /**
   * M201/C2: karta, której dotyczy opcja decyzji (do podglądu w modalu).
   * Generyczne — bez wiedzy o typie komendy; brak karty = brak lupy.
   */
  function cardIdForChoiceOption(option) {
    if (!session) return null;
    // M202/B: polityka kolejności (CEL przed źródłem) żyje w czystej funkcji
    // `previewCardIdOfOption` z własnymi testami; tutaj tylko tłumaczenie
    // identyfikatora na kartę — z PEŁNEGO stanu sesji, bo widok chowa `cardId`
    // kart przeciwnika (FoW), dokładnie jak `commandLabel`.
    return previewCardIdOfOption(option, (id) => {
      if (session.cardDetails(id)) return id; // jawny cardId w komendzie
      const cardId = session.state?.objects?.get(id)?.cardId ?? null;
      return cardId && session.cardDetails(cardId) ? cardId : null;
    },
    // H (zgłoszenie właściciela 2026-09-20): decyzje bez karty w komendzie
    // (Explore) biorą kartę z oczekującej decyzji w widoku.
    session.view());
  }

  /** O2: karta wywołująca clash → nagłówek modala (nazwa z pełnego stanu sesji). */
  function introCardForRequest(request, view) {
    const cardId = clashSourceCardIdOf(request, view);
    if (!cardId || !session) return null;
    return { cardId, name: session.cardDetails(cardId)?.name ?? null };
  }

  function openCardFullscreenByCardId(cardId) {
    if (!session || !els.cardFullscreenBody) return;
    // I (zgłoszenie właściciela 2026-11-07): pseudo-id lochu → pełny ekran
    // Undercity (jak tapnięcie miniatury panelu). Ścieżka dotykowa modala
    // wyboru trasy: brak kursora = brak hovera, tap w nazwę otwiera druk.
    if (cardId === 'undercity') {
      openUndercityFullscreen();
      return;
    }
    const details = session.cardDetails(cardId);
    if (!details) return;
    hideModal('context-menu');
    // B2 (2026-08-12): nie chowamy choice-request — fullscreen przykrywa
    // wizard ataku/bloku (z-index 2600 > 1500); zamknięcie odsłania go.
    // B23 bug #2: nie chowamy modala „Rozgrywka" — fullscreen
    // (z-index 2600) przykrywa modal (z-index 1500), a zamknięcie fullscreen
    // naturalnie odsłania modal z powrotem. Poprzednie hideModal('bot-move')
    // gubiło pauzę (awaitingBotAck zostawał true, ale modal znikał bez
    // powrotu, a w panelu akcji brakowało pass).
    fullscreenOpenedFromBotMove = Boolean(els.botMove && els.botMove.className === 'modal active');
    const info = {
      name: details.name,
      colors: details.colors ?? [],
      kind: details.kind ?? inferKindForCard(details),
      types: details.types ?? [],
      subtypes: details.subtypes ?? [],
      keywords: details.keywords ?? [],
      manaCost: details.manaCost ?? null,
      power: details.power, toughness: details.toughness,
      livePower: details.power, liveToughness: details.toughness,
      spell: details.spell ?? null,
      abilities: details.abilities ?? [],
      morph: details.morph ?? null,
      set: details.set ?? null,
      imageUri: details.imageUri ?? null,
      artId: details.artId ?? null,
      faceDown: false,
    };
    fullscreenContext = null; // brak objectId → bez karuzeli strefy
    renderCardFullscreen(els.cardFullscreenBody, info, { positionText: null });
    els.cardFullscreen.className = 'fullscreen active';
    fullscreenOpenedAt = Date.now();
  }

  /**
   * Zgłoszenie właściciela A (2026-08-11): karta Undercity (inicjatywa) na stole
   * nie dawała się otworzyć na pełnym ekranie. Tapnięcie miniatury lochu
   * renderuje pełnoekranowy druk (renderCardFullscreen) — jak każdy inny kafl.
   */
  function openUndercityFullscreen() {
    if (!els.cardFullscreenBody) return;
    hideModal('context-menu');
    // B2: nie chowamy choice-request (fullscreen przykrywa modal).
    const info = {
      name: UNDERCITY_DUNGEON.name,
      colors: [],
      kind: 'card',
      types: ['Dungeon'],
      subtypes: [],
      keywords: [],
      manaCost: null,
      power: undefined, toughness: undefined,
      livePower: undefined, liveToughness: undefined,
      spell: null, abilities: [], morph: null,
      set: null,
      imageUri: UNDERCITY_DUNGEON.imageUri,
      artId: null,
      faceDown: false,
    };
    fullscreenContext = null; // brak objectId → bez karuzeli strefy
    renderCardFullscreen(els.cardFullscreenBody, info, { positionText: null });
    els.cardFullscreen.className = 'fullscreen active';
    fullscreenOpenedAt = Date.now();
  }

  /**
   * M153/C (uwaga właściciela): karta specjalna Day/Night na stole nie była
   * klikalna (brak pełnego ekranu) i nie miała hovera. Tapnięcie miniatury
   * otwiera pełnoekranowy druk wg bieżącej strony (Day/Night) — jak
   * openUndercityFullscreen dla lochu.
   */
  // M169/M: karta Poison Token (panel trucizny) — pełny ekran; karta
  // specjalna spoza rejestru (jak Day/Night i Undercity).
  function openSpecialCardFullscreen(card) {
    if (!els.cardFullscreenBody || !card) return;
    hideModal('context-menu');
    const info = {
      name: card.name,
      colors: [], kind: 'card', types: ['Card'], subtypes: [], keywords: [],
      manaCost: null, power: undefined, toughness: undefined,
      livePower: undefined, liveToughness: undefined,
      spell: null, abilities: [], morph: null, set: null,
      imageUri: card.imageUri, artId: null, faceDown: false,
    };
    fullscreenContext = null;
    renderCardFullscreen(els.cardFullscreenBody, info, { positionText: null });
    els.cardFullscreen.className = 'fullscreen active';
    fullscreenOpenedAt = Date.now();
  }

  function openDayNightFullscreen() {
    if (!els.cardFullscreenBody) return;
    hideModal('context-menu');
    const designation = session?.view?.().dayNight ?? null;
    const imageUri = designation === 'night' ? DAY_NIGHT_TOKEN.imageUriNight : DAY_NIGHT_TOKEN.imageUriDay;
    const info = {
      name: DAY_NIGHT_TOKEN.name,
      colors: [],
      kind: 'card',
      types: ['Card', 'Card'],
      subtypes: [],
      keywords: [],
      manaCost: null,
      power: undefined, toughness: undefined,
      livePower: undefined, liveToughness: undefined,
      spell: null, abilities: [], morph: null,
      set: null,
      imageUri,
      artId: null,
      faceDown: false,
    };
    fullscreenContext = null; // brak objectId → bez karuzeli strefy
    renderCardFullscreen(els.cardFullscreenBody, info, { positionText: null });
    els.cardFullscreen.className = 'fullscreen active';
    fullscreenOpenedAt = Date.now();
  }

  /** Pomocnik: rodzaj karty z samych typów (gdy `details.kind` nie jest ustawiony). */
  function inferKindForCard(details) {
    const types = details.types ?? [];
    if (types.some((t) => /land/i.test(t))) return 'land';
    if (types.some((t) => /creature/i.test(t))) return 'creature';
    return 'spell';
  }

  /** Jedno źródło pól karty dla kafla, podglądu i pełnego ekranu. */
  function cardInfoForFullscreen(object) {
    // cardInfo zachowuje fizyczny cardId, respektuje mgłę wojny dla face-down
    // i wybiera druk skopiowanej karty wyłącznie dla bieżącego permanentu.
    return cardInfo(session, object);
  }

  function onCardClick(objectId, cardId) {
    if (!session) return;
    const view = session.view();
    const legalCommands = view.legalCommands || [];
    
    // A (uwaga właściciela): karta dwustronna (DFC) NA STOLE. Silnik przy
    // każdej transformacji WYMIENIA `cardId` i `transformTo.cardId`, więc
    // `transformToCardId` w widoku pola bitwy ZAWSZE wskazuje stronę przeciwną
    // (także po craft/incubate, gdzie tył nie ma linku powrotnego w rejestrze).
    // Obie strony są publiczne (CR 711/712). Dla takiej karty kliknięcie
    // ZAWSZE otwiera warstwę Działania z podglądem OBU stron — nawet bez
    // żadnych zdolności. Strefy spoza pola bitwy (grób/wygnanie/ręka) zachowują
    // dotychczasowe zachowanie — tam DFC ma wyłącznie twarz przednią (CR 712.6a).
    const viewEntry = view.zones.battlefield.find((o) => o.id === objectId);
    // Batch 77/E6 (CR 712.4): karta MODALNA w WŁASNEJ ręce — obie twarze są
    // jawne dla właściciela, a wybór twarzy (rzut frontem / ląd tyłem) zapada
    // właśnie z ręki, więc podgląd drugiej strony jest potrzebny już tam.
    const handEntry = viewEntry ? null : view.zones.hand.find((o) => o.id === objectId);
    const otherSideId = viewEntry?.transformToCardId ?? handEntry?.modalBack?.cardId ?? null;
    const isDfc = Boolean(otherSideId);

    // Filtrowanie akcji dla tej karty (także ataki/bloki)
    const actions = legalCommands.filter((cmd) => {
      if (cmd.objectId === objectId) return true;
      if (cmd.attackerIds?.includes(objectId)) return true;
      if (Object.keys(cmd.assignments || {}).includes(objectId)) return true;
      return false;
    });

    if (actions.length === 0 && !isDfc) {
      openCardFullscreen(objectId);
      return;
    }

    const body = el('context-menu-body');
    body.textContent = '';

    const headerWrap = document.createElement('div');
    headerWrap.className = 'context-menu-header';
    headerWrap.style.cursor = 'pointer';
    renderMiniFace(headerWrap, session, objectId);
    headerWrap.addEventListener('click', () => {
      hideModal('context-menu');
      openCardFullscreen(objectId);
    });
    body.appendChild(headerWrap);

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'context-menu-actions';

    // Grupowanie wariantów (cel, X, phyrexian) tak samo jak w panelu akcji,
    // żeby nie było niespójności „Twoje działania vs klik na kartę" (bug D).
    // Klucz grupowania (UI) – deleguje do choiceRequestGroupKey z render.js, reszta lokalnie
    const groupKey = (cmd) => {
      // Batch 54: wspólny klucz rozdziela także CELOWANY czar z kickerem.
      if (cmd.type === 'cast_spell') return choiceRequestGroupKey(cmd) ?? `spell:${cmd.objectId}:${Boolean(cmd.kicked)}${cmd.buyback ? ':buyback' : ''}${cmd.gifted ? `:gift:${cmd.giftRecipientId ?? '?'}` : ''}`;
      if (cmd.type === 'cast_cleave' && cmd.targets?.length) return `cleave:${cmd.objectId}`;
      if (cmd.type === 'cast_permanent' && cmd.targets?.length) return `perm:${cmd.objectId}:${Boolean(cmd.bestow)}`;
      if (cmd.type === 'cast_permanent' && cmd.convokePayments) return `perm-convoke:${cmd.objectId}:${Boolean(cmd.kicked)}`;
      if (cmd.type === 'cast_permanent' && cmd.improvisePayments) return `perm-improvise:${cmd.objectId}:${Boolean(cmd.kicked)}`;
      if (cmd.type === 'cast_permanent' && cmd.phyrexianPayWithLife != null) return `perm-x:${cmd.objectId}`;
      // C (Makeshift Mauler): warianty kosztu „wygnaj stwora" grupują się po
      // karcie — spójnie z choiceRequestGroupKey w render.js (menu kontekstowe
      // pokazuje JEDNĄ opcję otwierającą modal wyboru kreatury do wygnania).
      if (cmd.type === 'cast_permanent' && cmd.exileTargetId != null) return `perm-exile:${cmd.objectId}`;
      if (cmd.type === 'cast_permanent' && cmd.kicked) return `perm-k:${cmd.objectId}`;
      if (cmd.type === 'cast_adventure') return `adv:${cmd.objectId}`;
      if (cmd.type === 'cast_adventure_creature') return `advc:${cmd.objectId}`;
      if (cmd.type === 'activate_ability') return choiceRequestGroupKey(cmd) ?? `ability:${cmd.objectId}:${cmd.abilityIndex}`;
      if (cmd.type === 'resolve_scry') return 'resolve_scry';
      if (cmd.type === 'resolve_surveil') return 'resolve_surveil';
      if (cmd.type === 'resolve_backup') return 'resolve_backup';
      if (cmd.type === 'resolve_sacrifice_choice') return 'resolve_sacrifice';
      // Batch 77/E6 (CR 712.9): zagranie TYŁEM karty modalnej to inna akcja
      // niż zagranie jej frontu (spójnie z `interchangeableKey` w render.js).
      if (cmd.type === 'play_land' && cmd.face === 'back') return `play_land:${cmd.objectId}:back`;
      return cmd.type + ':' + cmd.objectId;
    };
    // M66 (B): walka w menu kontekstowym też bez list kombinacji.
    const combatEntries = groupCombatDecisions(actions, view);
    const groups = new Map();
    for (const entry of combatEntries) {
      const cmd = entry.command ?? entry.first;
      if (entry.request) {
        const btn = document.createElement('button');
        btn.className = 'action choice-request-trigger';
        btn.innerHTML = `<span class="action-label">${commandLabel(cmd, session, view)}</span>`;
        installPressActivation(btn, () => {
          hideModal('context-menu');
          openChoiceRequest(entry.request);
        });
        actionsWrap.appendChild(btn);
        continue;
      }
      const key = groupKey(cmd);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(cmd);
    }

    for (const [key, cmds] of groups) {
      if (cmds.length > 1) {
        // Wiele celów/wariantów – otwieramy modal wyboru (jak w panelu akcji)
        const btn = document.createElement('button');
        btn.className = 'action choice-request-trigger';
        // Etykieta grupy JAK W PANELU AKCJI (uwaga A — „Wybierz wariant (N): …"
        // z pierwszym wariantem zamienione na opis CO wybieramy; 2026-08-10).
        const request = { id: `ctx-${Date.now()}-${key}`, type: cmds[0].targets?.length ? 'target' : 'command', options: cmds };
        btn.innerHTML = `<span class="action-label">${choiceGroupLabel(request, session, view)}</span>`;
        installPressActivation(btn, () => {
          hideModal('context-menu');
          openChoiceRequest(request);
        });
        actionsWrap.appendChild(btn);
      } else {
        const cmd = cmds[0];
        const button = document.createElement('button');
        button.className = 'action';
        if (cmd.type === 'pass_priority') button.className += ' primary';
        if (cmd.type === 'concede') button.className += ' danger';
        button.innerHTML = `<span class="action-label">${commandLabel(cmd, session, view)}</span>`;
        installPressActivation(button, () => {
          hideModal('context-menu');
          play(cmd);
        });
        actionsWrap.appendChild(button);
      }
    }
    
    if (isDfc) {
      // A (uwaga właściciela): DFC zawsze dostaje oba podglądy — bieżącej
      // strony (powiększenie Scryfall na pełną stronę) i DRUGIEJ strony
      // (pełnoekranowy Scryfall tyłu). Kolejność: najpierw druga strona
      // (najczęściej „co jest na odwrocie"), potem bieżąca.
      const backBtn = document.createElement('button');
      backBtn.className = 'ghost-btn';
      backBtn.textContent = 'Pokaż podgląd drugiej strony karty';
      backBtn.addEventListener('click', () => {
        hideModal('context-menu');
        openCardFullscreenByCardId(otherSideId);
      });
      actionsWrap.appendChild(backBtn);

      const frontBtn = document.createElement('button');
      frontBtn.className = 'ghost-btn';
      frontBtn.textContent = 'Pokaż podgląd karty';
      frontBtn.addEventListener('click', () => {
        hideModal('context-menu');
        openCardFullscreen(objectId);
      });
      actionsWrap.appendChild(frontBtn);
    } else {
      const previewBtn = document.createElement('button');
      previewBtn.className = 'ghost-btn';
      previewBtn.textContent = 'Pełny podgląd karty';
      previewBtn.addEventListener('click', () => {
        hideModal('context-menu');
        openCardFullscreen(objectId);
      });
      actionsWrap.appendChild(previewBtn);
    }

    body.appendChild(actionsWrap);
    showModal('context-menu');
  }

  function inspect(cardId) {
    if (!session) return;
    renderCardPreview(el('card-preview-body'), session.cardDetails(cardId), { imageMode: currentImageMode });
    showModal('card-preview');
  }

  function autosave() {
    if (!storage || !session) return;
    try {
      storage.setItem(AUTOSAVE_KEY, JSON.stringify({
        seed: session.state.seed,
        humanDeck: el('deck-human').value,
        botDeck: el('deck-bot').value,
        savedAt: new Date().toISOString(),
        replay: session.exportReplayText(),
      }));
      refreshResumePanel();
    } catch { /* Safari prywatny */ }
  }

  function refreshResumePanel() {
    const slot = el('autosave-info');
    if (!storage) { slot.textContent = ''; return; }
    try {
      const raw = storage.getItem(AUTOSAVE_KEY);
      if (!raw) { slot.textContent = ''; return; }
      const saved = JSON.parse(raw);
      // Znalezisko A (2026-09-17c): ISO z autosave to UTC — pokazujemy czas
      // LOKALNY czytelnika (dotąd `slice()` po ISO kłamał o 2 h w Warszawie).
      const savedLocal = formatLocalTimestamp(saved.savedAt) ?? '?';
      slot.textContent = `Ostatni autosave: ${savedLocal} (seed ${saved.seed}) — możesz wznowić.`;
    } catch { slot.textContent = ''; }
  }

  // M386/A2 (zgłoszenie właściciela 2026-09-18: „odświeżenie skasowało partię,
  // log przepadł"): powód nieudanego wznowienia trzymamy, żeby po starcie
  // świeżej partii gracz zobaczył W LOGU, dlaczego zapis nie wrócił. Wcześniej
  // `resumeFromSaved` pokazywał notice, ale `startGame()` zaraz potem otwierał
  // nową partię i komunikat przepadał — gracz widział „reset" bez wyjaśnienia.
  let lastResumeError = null;
  // F-2 audytu PR #128: siatka bezpieczeństwa `rerender` nie może zalewać logu
  // partii tym samym wpisem przy każdym renderze (log nie jest przycinany —
  // session.js `sessionLog` → `log.push`). Pamiętamy ostatni komunikat.
  let lastRenderLogMessage = null;

  function resumeFromSaved(raw) {
    try {
      const saved = JSON.parse(raw);
      if (!repoDecks[saved.humanDeck] || !repoDecks[saved.botDeck]) throw new Error('talie z zapisu nie istnieją w tym buildzie');
      el('seed').value = String(saved.seed);
      el('deck-human').value = saved.humanDeck;
      el('deck-bot').value = saved.botDeck;
      startGame();
      const summary = session.resumeReplayText(saved.replay);
      // startGame() zapisał do autosave ŚWIEŻĄ grę (0 komend) — po
      // wznowieniu natychmiast nadpisujemy zapis stanem WZNOWIONYM, żeby
      // kolejne odświeżenie nie cofało partii do początku (root cause
      // zgłoszenia 2026-08-07: „odświeżenie przerywa partię").
      autosave();
      showNotice(`Wznowiono partię (${summary.steps} komend).`);
      rerender();
      showBotMoves();
      lastResumeError = null;
      return true;
    } catch (error) {
      lastResumeError = error?.message ?? String(error);
      showNotice(`Nie udało się wznowić: ${lastResumeError}`);
      return false;
    }
  }

  /** Start strony: autosave istnieje → wznowienie, inaczej nowa partia. */
  function resumeOrStart() {
    try {
      const raw = storage?.getItem(AUTOSAVE_KEY);
      if (raw && resumeFromSaved(raw)) return;
    } catch (error) {
      // Uszkodzony zapis — startujemy nową grę, ale z jawnym powodem w logu.
      lastResumeError = error?.message ?? String(error);
    }
    startGame();
    if (lastResumeError && session?.logSystem) {
      session.logSystem(`Nie udało się wznowić zapisu: ${lastResumeError}. To nowa partia.`);
    }
  }

  /** Polskie nazwy faz/kroków tury dla wskaźnika (lewy górny róg). */
  const PHASE_LABELS = {
    // Fazy: „beginning"/„ending" pomijamy (widać sam krok — uwaga A, 2026-08-11).
    beginning: '', combat: 'Walka', ending: '',
    untap: 'Odkręcenie', upkeep: 'Podtrzymanie', draw: 'Dobieranie',
    precombat_main: 'Główna 1', beginning_of_combat: 'Początek walki',
    declare_attackers: 'Atak', declare_blockers: 'Blok',
    combat_damage: 'Obrażenia', end_of_combat: 'Koniec walki',
    postcombat_main: 'Główna 2', end: 'Koniec', cleanup: 'Sprzątanie',
  };

  /** M172/A: nazwy graczy WYŁĄCZNIE dla panelu górnego (Gracz/Bot). */
  function panelPlayerName(name) {
    if (name === 'Ty') return 'Gracz';
    if (name === 'Nieprzyjaciel') return 'Bot';
    return name ?? null;
  }

  /** Aktualizuje stały wskaźnik „Tura N, <gracz>, <faza>" (lewy górny róg). */
  function updateTurnIndicator() {
    const el = document.getElementById('turn-indicator');
    if (!el) return;
    if (!session) { el.textContent = ''; return; }
    const view = session.view();
    if (view.status !== 'active') {
      el.className = 'turn-indicator finished';
      // M73c (audyt żywym testerem): po zakończeniu pokazujemy zwycięzcę —
      // samo „Koniec partii" zmuszało do czytania logu.
      const winner = (view.players ?? []).find((p) => p.id === view.winnerId);
      // M172/A (decyzja właściciela): w PANELU GÓRNYM gracze nazywają się
      // „Gracz" i „Bot" — 3. osoba bez problemów odmiany („wygrywa Ty").
      // Log i modale zachowują dotychczasowe nazwy (Ty/Nieprzyjaciel).
      const winnerName = panelPlayerName(winner?.name) ?? null;
      // CR 104.4b: remis (winnerId null + isDraw) — inaczej gracz widział samo
      // „Koniec partii" i nie wiedział, jak się skończyła.
      // M288/D (uwaga właściciela z żywej gry, 2026-09-02): nakładka ma
      // pomniejszyć się do trzech faktów — werdykt, życia końcowe, przyczyna
      // nieoczywista. Wcześniejszy `textContent` nie pozwalał dołożyć życia i
      // przyczyny bez zduplikowania zdania, więc gałąź buduje teraz <spany>
      // (te same klasy co w trybie aktywnym: ti-life / ti-life foe).
      el.textContent = '';
      // Separator w TEKŚCIE, nie tylko w CSS (`gap` flexa): tester i czytnik
      // ekranu czytają `textContent`, a tam bez spacji wychodziło
      // „wygrywa BotGracz: 0 ż.Bot: 20 ż." (zmierzone w transkrypcie Żywego
      // Testera po M288/D).
      let notei = 0;
      const note = (cls, text) => {
        const s = document.createElement('span');
        s.className = cls;
        s.textContent = (notei++ === 0 ? '' : ' · ') + text;
        el.appendChild(s);
      };
      note('ti-result', view.isDraw ? 'Koniec partii — REMIS'
        : (winnerName ? `Koniec partii — wygrywa ${winnerName}` : 'Koniec partii'));
      // Życia i przyczyny czytamy ze zdarzeń silnika (session.gameOverNotice) —
      // UI nic nie dodaje od siebie (L48). „brak życia" pomijamy: widać je po
      // licznikach; wyczerpanie biblioteki i trucizna są NIEWIDOCZNE i to je
      // właściciel kazał dopisać (CR 104.3b / 704.10).
      const info = gameOverNotice(view, session.state);
      const nameOfId = (id) => panelPlayerName((view.players ?? []).find((p) => p.id === id)?.name) ?? id;
      for (const entry of info.life) {
        const name = nameOfId(entry.playerId);
        note(name === 'Bot' ? 'ti-life foe' : 'ti-life', `${name}: ${entry.life} ż.`);
      }
      for (const loss of info.losses) {
        if (!loss.reason || loss.reason === 'life_zero') continue;
        const name = nameOfId(loss.playerId);
        note('ti-reason', loss.reason === 'empty_library'
          ? `${name} wyczerpał bibliotekę` : `${name}: ${loss.label}`);
      }
      return;
    }
    const who = (view.players ?? []).find((p) => p.id === view.turn.activePlayerId);
    // Uwaga A (2026-08-11): krótkie etykiety, żeby panel mieścił się na
    // telefonie — „T.", „ż."; M172/A: „Gracz"/„Bot" zamiast „Ty"/„On"
    // (odmiana 3. osoby). Przy braku miejsca CSS łamie wiersz.
    const phaseLabel = PHASE_LABELS[view.turn.phase] ?? view.turn.phase;
    const stepLabel = (view.turn.step && view.turn.step !== view.turn.phase && PHASE_LABELS[view.turn.step])
      ? PHASE_LABELS[view.turn.step] : '';
    const phaseText = [phaseLabel, stepLabel].filter(Boolean).join(' / ') || '—';
    const whoName = panelPlayerName(who?.name) ?? view.turn.activePlayerId;
    el.className = 'turn-indicator';
    el.textContent = '';
    const span = (cls, text) => {
      const s = document.createElement('span');
      s.className = cls;
      s.textContent = text;
      el.appendChild(s);
    };
    span('ti-turn', `T. ${view.turn.number}`);
    span('ti-player', whoName);
    // C2 (2026-08-11): życie swoje i przeciwnika w górnym panelu.
    const me = view.players.find((p) => p.id === view.playerId);
    const foe = view.players.find((p) => p.id !== view.playerId);
    if (me) span('ti-life', `Gracz: ${me.life} ż.`);
    if (foe) span('ti-life foe', `Bot: ${foe.life} ż.`);
    span('ti-phase', phaseText);
    // C (2026-08-11): gdy na stosie jest czar/zdolność (w tym rozstrzygana),
    // panel górny pokazuje „Stos — <nazwa wierzchniej karty>" — gracz wie,
    // że może odpowiedzieć instanitem/zdolnością (jest priorytet).
    if (view.zones.stack.length > 0) {
      // Bug wykryty żywym testerem stołu (M73b): view.zones.stack to tablica
      // OBIEKTÓW — `find((o) => o.id === topId)` porównywał id (string) z
      // całym obiektem i zawsze zwracał undefined, więc panel pokazywał
      // „Stos — ?" zamiast nazwy wierzchniej karty. Bierzemy ostatni obiekt.
      const topObj = view.zones.stack[view.zones.stack.length - 1];
      // Face-down czar (morph): tożsamość ukryta (CR 708.2) — pokazujemy
      // „Morph" zamiast „?" („?" sugerowało błąd; zgłoszenie właściciela).
      // M127: pisownia etykiety z jednego źródła. M333 (F6c): tym źródłem jest
      // helper, a nie stała — inaczej stos zapamiętałoby „Morph" na stałe,
      // dokładnie jak kafle przed M326 (szósty konsument z L137). Dziś na stos
      // trafia wyłącznie czar zagrany twarzą w dół przez morph (702.37c), więc
      // wynik jest ten sam, ale etykieta pochodzi z faktu, nie z założenia.
      const topName = topObj
        ? (topObj.faceDown ? faceDownCauseTag(topObj) : (session.nameOf(topObj.cardId) || topObj.cardId))
        : '?';
      const s = document.createElement('span');
      s.className = 'ti-stack';
      s.textContent = `Stos — ${topName}`;
      el.appendChild(s);
    }
  }

  /**
   * Feature 2026-08-11: przełącznik wyciszenia opcji (ptaszek w panelu akcji).
   * Po zmianie zbioru przewijamy grę, jeśli bieżące okno człowieka straciło
   * wszystkie nie-wyciszone decyzje (auto-pass do następnego realnego okna).
   *
   * M104 (znalezisko Żywego Testera): po `recheckAutoPass` BRAKOWAŁO drugiego
   * renderu. Pierwszy `rerender()` rysuje panel sprzed przewinięcia, a gra
   * zaraz potem przewija się (bot gra swoją turę), więc na ekranie zostawał
   * NIEAKTUALNY panel: kolejne tapnięcie wysyłało komendę z minionego okna
   * i gracz dostawał „Ruch odrzucony: illegal_cast / not_priority" (macierz
   * testera: 3 takie odrzucenia przy --tick-rate 0.2, zero przy 0). Przy
   * okazji gubiły się ruchy bota rozegrane w tym przewinięciu — modal
   * „Rozgrywka" nie otwierał się aż do następnej akcji gracza (oś 2).
   * Kolejność jak w playDirect: zapis → render → pokaż ruchy bota.
   */
  function toggleIgnoredOption(key) {
    if (ignoredOptionKeys.has(key)) ignoredOptionKeys.delete(key);
    else ignoredOptionKeys.add(key);
    rerender();
    if (!session?.recheckAutoPass) return;
    session.recheckAutoPass();
    autosave();
    rerender();
    showBotMoves();
  }

  function rerender() {
    // Undo: przycisk jest żywy tylko w trakcie partii z punktem zaczepienia
    // (pauza granicy tury, M261). Bez sesji / bez migawek — wyłączony.
    if (els.undoTurn) els.undoTurn.disabled = !session?.canUndoTurn;
    if (!session) return;
    updateTurnIndicator();
    // M386/A2 (zgłoszenie właściciela 2026-09-18, partia seed 596891): awaria
    // JEDNEGO panelu nie może zjeść ogona tej funkcji — wstrzyknięcia
    // „▶ Wznów grę bota” i modala „Rozgrywka”. Tak wyglądało zamrożenie:
    // `renderEnergyPanel` rzucał `TypeError: hover.attach is not a function`
    // (metoda, której obiekt hover nie ma), gracz widział panel akcji z samym
    // „Poddaj partię”, a sesja czekała na klik wznowienia, którego nie było na
    // ekranie. Ta sama zasada co M201/N1b przy komendach: wyjątek warstwy
    // widoku nie może zablokować partii (L-klasa: jeden panel ≠ cały stół).
    // Błąd NIE jest przemilczany — idzie do logu partii (widoczny dla gracza).
    try {
      renderTableView({
        els, session, play, onCardClick, onChoiceRequest: openChoiceRequest,
        ignoredOptionKeys, onToggleIgnoredOption: toggleIgnoredOption,
        onCardDoubleClick: (objectId) => openCardFullscreen(objectId),
        // Bug C: tapnięcie nazwy karty na stosie — pełny ekran z jej tekstem.
        onStackClick: (objectId) => openCardFullscreen(objectId),
        onUndercityClick: () => openUndercityFullscreen(),
        onDayNightClick: () => openDayNightFullscreen(),
        // M169/M: Poison Token w panelu trucizny — pełny ekran (karta specjalna).
        onPoisonCardClick: (card) => openSpecialCardFullscreen(card),
        // M313: marker prędkości (Start Your Engines!) — pełny ekran.
        onSpeedCardClick: (card) => openSpecialCardFullscreen(card),
        // M386: marker energii („Energy Reserve”, tdrc/17) — pełny ekran jak
        // Poison/Speed (panel energii rysuje się, gdy ktokolwiek ma {E} > 0).
        onEnergyCardClick: (card) => openSpecialCardFullscreen(card),
        // Etap 2D: marker „Radiation” (tpip/22) — pełny ekran jak Energy/Poison.
        onRadCardClick: (card) => openSpecialCardFullscreen(card),
        hoverMode: currentHoverMode,
        onHoverModeChange: (mode) => { currentHoverMode = mode; },
      });
    } catch (error) {
      // Panel, który nie umie się narysować, NIE MOŻE zatrzymać partii —
      // logujemy jawnie (gracz widzi w „Rozgrywce”) i rysujemy resztę stołu.
      // F-2: ten sam komunikat tylko RAZ — trwały błąd renderu nie może
      // zalewać logu identycznym wpisem przy każdym renderze.
      const message = `Błąd rysowania stołu: ${error?.message ?? error}. Zgłoś problem (partia jest kontynuowana).`;
      if (message !== lastRenderLogMessage) {
        lastRenderLogMessage = message;
        try {
          session.logSystem(message);
        } catch { /* log nie może rzucić drugi raz */ }
      }
    }
    const view = session.view();
    const me = view.players.find((p) => p.id === view.playerId);
    const foe = view.players.find((p) => p.id !== view.playerId);
    el('life-own').textContent = String(me?.life ?? '?');
    el('life-enemy').textContent = String(foe?.life ?? '?');
    el('library-own').textContent = String(view.zones.library.filter((o) => o.controllerId === me?.id).length);
    el('library-enemy').textContent = String(view.zones.library.filter((o) => o.controllerId === foe?.id).length);
    // M198/C: dane każdego gracza w JEGO boksie (strefy + pula many).
    if (foe) renderPlayerMeta(els.metaFoe, view, foe.id);
    if (me) renderPlayerMeta(els.metaOwn, view, me.id);

    // Wysuwany panel akcji: licznik w FAB; automatyczne otwarcie przy nowym
    // oknie decyzji (auto-pass w sesji zostawia tu tylko realne wybory).
    const count = view.legalCommands.filter((cmd) => cmd.type !== 'concede').length;
    if (els.actionsFabCount) els.actionsFabCount.textContent = count > 0 ? String(count) : '';
    if (view.status !== 'active') {
      if (els.actionsDrawer) els.actionsDrawer.className = 'drawer';
      lastActionsSignature = '';
      return;
    }
    const signature = `${view.turn.number}:${view.turn.phase}:${view.turn.step}`;
    if (signature !== lastActionsSignature) {
      lastActionsSignature = signature;
      if (els.actionsDrawer && count > 0) els.actionsDrawer.className = 'drawer open';
    }
    // Bug #1: gdy gra jest wstrzymana na istotnym zagraniu bota
    // (awaitingBotAck), a modal został zamknięty krzyżykiem / tłem,
    // gracz zostaje na stole bez widocznego „Rozumiem". Prioritet często
    // nadal ma bot (np. po land_played), więc w legalCommands nie ma
    // pass — w panelu akcji zostaje tylko „Poddaj” i gra wygląda na
    // zawieszoną. Wstrzykujemy przycisk „Wznów grę bota" wywołujący
    // continueBotPlay (to samo co „Rozumiem"), żeby dać jawną drogę
    // wznowienia niezależną od priorytetu w grze.
    if (session.botPausePending) {
      const resumeBtn = document.createElement('button');
      resumeBtn.className = 'action primary';
      resumeBtn.textContent = '▶ Wznów grę bota';
      resumeBtn.addEventListener('click', () => closeBotMoveModalResume());
      if (els.actions) {
        if (els.actions.prepend) els.actions.prepend(resumeBtn);
        else els.actions.appendChild(resumeBtn);
        if (els.actionsDrawer) els.actionsDrawer.className = 'drawer open';
      }
      // Podbij licznik FAB (legalCommands bez wznowienia nie liczy pauzy)
      if (els.actionsFabCount) {
        const cur = parseInt(els.actionsFabCount.textContent || '0', 10);
        const curNum = Number.isFinite(cur) ? cur : 0;
        els.actionsFabCount.textContent = String(curNum + 1);
      }
    }
  }

  /**
   * Modal „Rozgrywka" (M18): bot gra w tle, a jego czary i zdolności
   * nie zostawiają śladu na stole — bez tego okna gracz musiałby wyławiać je
   * z logu. Modal jest blokujący i zamykany przyciskiem (decyzja właściciela).
   *
   * Pauza po każdym istotnym zagraniu bota (decyzja właściciela 2026-08-05):
   * sesja zatrzymuje się po rzucie czaru, wystawieniu lądu, użyciu zdolności
   * i zmianie strefy karty — modal pokazuje JEDNO takie zagranie, a klik
   * wznawia grę do następnej pauzy albo okna decyzyjnego gracza.
   */
  function showBotMoves() {
    if (!session || !els.botMoveBody) return;
    const moves = session.botMoves ?? [];
    // M98 (korekta właściciela): początek tury to ISTOTNA informacja — gracz
    // chce ją widzieć, nawet gdy nic więcej się nie wydarzyło. Modal z wpisem
    // „Tura 5 — Ty" jest więc poprawny i zostaje.
    //
    // Szumem jest wyłącznie sama nazwa FAZY bez żadnego zagrania („Faza:
    // Główna 1") — nagłówek fazy ma sens tylko jako kontekst dla akcji, którą
    // opisuje kolejna linia. Modal zawierający TYLKO takie nagłówki nie niesie
    // graczowi żadnej treści i niepotrzebnie wymusza kliknięcie „Rozumiem".
    const meaningful = moves.filter((m) => !/^Faza:/.test(m.text ?? ''));
    if (meaningful.length === 0 && moves.length > 0) {
      session.clearBotMoves();
      botMovesPainted = 0;
      if (session.botPausePending) continueAfterBotPause();
      return;
    }
    const refresh = botMovesPaintedUpdate({ moves, painted: botMovesPainted });
    // UWAGA D (2026-09-25b) — DOKLEJKA do otwartego modala: tylko gdy gra STOI
    // w pauzie (gracz czyta), czyli kiedy i tak nie ma czego klikać. Tam właśnie
    // wpadają wpisy DOCIERAJĄCE PO RENDERZE (skutek czaru/triggera po „Rozumiem").
    // Poza pauzą modal jest domykany przez „Rozumiem" i nie wolno mu wracać pod
    // mysz gracza (kontrakt: jeden modal = jedna pauza; bez tej bramki
    // `test/table-ui.test.js` wpada w pętlę klikania tego samego okna).
    if (refresh.visible && els.botMove?.className === 'modal active' && session.botPausePending) {
      botMovesPainted = refresh.painted;
      renderBotMoves(els.botMoveBody, moves, session, {
        onCardClick: (cardId) => openCardFullscreenByCardId(cardId),
        hover: scryfallHover,
      });
      return;
    }
    botMovesPainted = refresh.painted;
    if (moves.length > 0) {
      // Miniaturka w modalu otwiera pełny ekran tej samej karty (M18).
      // `onCardClick` dostaje `cardId`, nie `objectId` — modal nie ma objectId
      // (zdarzenia `noteBotMove` niosą tylko cardId). Pełny ekran
      // akceptuje oba: `openCardFullscreen` ma ścieżkę objectId, więc tu
      // otwieramy bezpośrednio `renderCardFullscreen` na podstawie cardId
      // (dane z registry, jak w hover-preview).
      renderBotMoves(els.botMoveBody, moves, session, {
        onCardClick: (cardId) => openCardFullscreenByCardId(cardId),
        hover: scryfallHover,
      });
      showModal('bot-move');
      return;
    }
    // Bezpiecznik: pauza z pustym buforem nie może zablokować partii.
    if (session.botPausePending) continueAfterBotPause();
  }

  /** Wznowienie gry po pauzie na istotnym zagraniu bota. Dwa wywołania:
   *  - klik w przycisk „Rozumiem" w modalu (stare zachowanie, zgłoszenie
   *    właściciela 2026-08-08: Rozumiem = kontynuuj, leć dalej);
   *  - bezpiecznik `showBotMoves` gdy botMoves jest puste.
   *  Nowa ścieżka zamknięcia modala (krzyżyk) NIE wywołuje tej funkcji —
   *  auto-pass zostaje wyłączony do jawnej komendy `pass_priority`. */
  function continueAfterBotPause() {
    if (!session) return;
    session.continueBotPlay();
    autosave();
    rerender();
    showBotMoves();
  }

  /**
   * Zamknięcie modala ruchu bota KRZYŻYKIEM (lub tłem). Ukrywa warstwę,
   * ale NIE wznawia gry — `awaitingBotAck` zostaje `true` i bot czeka
   * na jawną komendę gracza (`pass_priority` w panelu akcji lub
   * „Rozumiem" jeśli zdecyduje się wznowić auto-pass).
   *
   * Decyzja właściciela 2026-08-08: krzyżyk wyłącza auto-pass, gracz
   * przegląda karty we własnym tempie. Wznowienie przez `pass_priority`
   * albo klik „Rozumiem" w modalu (który zostaje na razie w HTML).
   */
  function closeBotMoveModalPause() {
    hideModal('bot-move');
    // UWAGA D: modal niewidoczny, a bufor żyje dalej — następne otwarcie
    // pokazuje go w całości (inaczej samo zamknięcie = utrata linii).
    botMovesPainted = 0;
    // Bug #1: po X auto-pass jest wstrzymany (awaitingBotAck = true), ale
    // w panelu akcji często nie ma pass (priorytet nadal ma bot, np. po
    // land_played). Gracz widzi tylko „Poddaj” i gra wygląda na zawieszoną.
    // Przerysuj stół, żeby wstrzyknąć przycisk „Wznów grę bota”.
    rerender();
  }
  /** Wznowienie gry i zamknięcie modala (klik w „Rozumiem"). Stare
   *  zachowanie, z którego korzysta jawna ścieżka „obejrzałem, jedź dalej". */
  function closeBotMoveModalResume() {
    // UWAGA D: „Rozumiem" = PRZECZYTANE — kasujemy TYLKO pokazany prefiks
    // bufora (`consumeBotMoves`), a nie cały bufor: wpisy, które dojdą po
    // wznowieniu (skutek czaru/triggera), muszą dożyć własnego bloku modala.
    if (session?.botMoves) {
      session.consumeBotMoves(botMovesPainted);
      botMovesPainted = 0;
    }
    hideModal('bot-move');
    if (!session) return;
    session.continueBotPlay();
    autosave();
    rerender();
    showBotMoves();
  }

  /**
   * Undo (zlecenie właściciela 2026-11-06): przycisk [←] w górnej belce
   * cofa partiię do początku tury. Sesja przywraca stan z migawki (ziarno +
   * prefiks komend, ADR 0005) i STOI w pauzie granicy tury — więc zaraz po
   * kliknięciu otwieramy panel „Rozgrywka” z nagłówkiem „Tura N — …”
   * i przyciskiem „Rozumiem” (showBotMoves), dokładnie jak przy zwykłym
   * otwarciu tury. Kolejne kliknięcia [←] schodzą o turę wcześniej, aż do
   * początku meczu; dalej przycisk jest wyłączany (rerender).
   */
  function undoTurnClick() {
    if (!session?.canUndoTurn) return;
    const result = session.undoToTurnStart();
    if (!result.ok) {
      rerender();
      return;
    }
    // Pełny bufor modala wraca — pokazujemy od nagłówka tury.
    botMovesPainted = 0;
    autosave();
    rerender();
    showBotMoves();
  }

  /** Jedyna droga akcji gracza: komenda → sesja → przerysowanie. */
  /**
   * A (wsadowe szukanie): synchroniczna pętla submitu. Zatwierdzenie modala
   * (lista cardId z krotnościami) składamy w sekwencję komend — po jednej na
   * krok łańcucha. KAŻDY krok liczy searchBatchStepOf na ŚWIEŻYCH danych
   * (żywy pending + aktualna oferta): ta sama decyzja (odcisk łańcucha),
   * reprezentant cardId w TEJ ofercie, auto-decline TYLKO gdy oferowany.
   * null = STOP bez submitu (obca decyzja / wyczerpane wybory przy kroku
   * obowiązkowym / nieświeży wybór) — grę przejmuje zwykły przepływ przez
   * panel akcji (gracz dokończy ręcznie; decline kończy łańcuch dowodliwie,
   * więc po auto-decline pętla też staje). Jeden task JS = brak przeplotu:
   * między krokami biblioteka zmienia się wyłącznie naszymi submitami.
   */
  function submitSearchBatch(picks, batch) {
    const list = Array.isArray(picks) ? picks : [];
    for (let index = 0; index < batch.maxPicks; index += 1) {
      const view = session.view();
      const options = (view.legalCommands ?? [])
        .filter((cmd) => cmd?.type === 'resolve_search_choice');
      const cmd = searchBatchStepOf({
        picks: list, index, batch,
        pending: session.state?.pendingSearchChoice ?? null,
        options,
        cards: view.pendingSearchChoice?.cards ?? [],
      });
      if (!cmd) break;
      play(cmd);
      if (cmd.found == null) break; // decline nigdy nie kontynuuje łańcucha
    }
  }

  function playDirect(cmd, options) {
    // M201/N1b (zgłoszenie właściciela): awaria wewnątrz sesji (wyjątek pętli
    // bota) nie może zjeść kliknięcia. Sesja łapie ją i oddaje `internalError`
    // (log partii ma już wpis) — tutaj dokładamy widoczny komunikat, żeby
    // gracz nie patrzył na stół, który „nic nie robi”.
    let result;
    try {
      result = session.apply(cmd, options);
    } catch (error) {
      autosave();
      rerender();
      showNotice(`Błąd wewnętrzny stołu: ${error?.message ?? error}. Wyeksportuj zapis partii i zgłoś problem.`);
      return { ok: false, reason: 'internal_error', internalError: error?.message ?? String(error) };
    }
    autosave();
    rerender();
    if (result?.internalError) {
      showNotice(`Błąd wewnętrzny stołu: ${result.internalError}. Wyeksportuj zapis partii i zgłoś problem.`);
      return result;
    }
    // M254/C: przy wstrzymanej warstwie grafik nie otwieramy modala „Ruch
    // bota" — gracz ogląda ilustrację rzutu; gra ruszy po zamknięciu.
    if (result?.ok !== false && !result?.artPause) showBotMoves();
    return result;
  }

  /**
   * Punkt wejścia akcji UI (panel akcji, menu kontekstowe, ChoiceRequest):
   * rzuty z NIEJEDNOZNACZNĄ płatnością many (kilka wariantów źródeł — np.
   * różne kombinacje kolorów / nonbasic landy, zgłoszenie E.3a 2026-08-06)
   * otwierają kreator „tapnij źródło po jednym"; gdy płatność jest
   * jednoznaczna (0 tapów albo jedyny wariant) zostaje auto-tap M34.
   */
  function play(cmd, { skipCrewWizard = false, skipTapArtifactsWizard = false } = {}) {
    if (!session) { playDirect(cmd); return; }
    // M106/Z10 (audyt stołu): przy OTWARTYM kreatorze many klik w inną akcję
    // szedł prosto do playDirect — wstrzymany rzut przepadał bez śladu, nowa
    // karta była płacona auto-tapem z pominięciem kreatora, a modal zostawał
    // z nieaktualnym deskryptorem. Zamykamy kreator jawnie (z wpisem w logu,
    // żeby gracz wiedział, co się stało z poprzednim rzutem) i obsługujemy
    // nową komendę normalną ścieżką (może otworzyć własny kreator).
    if (manaWizardDescriptor) {
      const abandoned = manaWizardDescriptor.cmd;
      closeManaWizard();
      if (abandoned) {
        // M348/F10: log to tablica dla renderera; zapis idzie przez API sesji.
        session.logSystem(`Przerwano płatność many: ${describeAbandonedCast(abandoned)}. Mana w puli zostaje.`);
      }
    }
    // Decyzja właściciela 2026-12-04: cele z deskryptora (`targetChoice`) —
    // silnik nie wylicza krotek; człowiek wskazuje cel na każdej pozycji
    // (CR 601.2c, przed kosztami 601.2h i maną 601.2g), a komenda z wyborem
    // wraca tu bez deskryptora.
    const targetStep = targetChoicePlanOf(cmd);
    if (targetStep) {
      // M131 (decyzja bez wyboru nie otwiera modala): każda pozycja ma
      // dokładnie jednego kandydata i żadna nie jest opcjonalna — komenda
      // z tym jednym wyborem idzie dalej bez kreatora celów.
      const forced = Array.isArray(targetStep.slots)
        && targetStep.slots.every((ids, i) => ids.length === 1 && !targetStep.slotOptional[i])
        ? commandForTargetChoiceSelection([cmd], targetStep.slots.map((ids) => ids[0])) : null;
      if (forced) { play(forced, { skipCrewWizard, skipTapArtifactsWizard }); return; }
      openTargetChoiceWizard(cmd, targetStep, { skipCrewWizard, skipTapArtifactsWizard }); return;
    }
    // Decyzja właściciela 2026-12-04: koszt „discard N” w oknie rzutu to
    // ziarno z pulą (`discardChoice`), nie lista kombinacji — człowiek
    // zaznacza karty w kreatorze, a komenda z wyborem wraca tu bez deskryptora.
    const discardCost = discardCostPlanOf(cmd);
    if (discardCost) { openDiscardCostWizard(cmd, discardCost, { skipCrewWizard, skipTapArtifactsWizard }); return; }
    // Decyzja właściciela 2026-12-04: convoke/improvise to ziarno z pulą
    // (`paymentChoice`) — człowiek zaznacza źródła do tapnięcia (CR 601.2h,
    // przed maną 601.2g); komenda z wyborem wraca tu bez deskryptora. M131:
    // jedno źródło i jedno tapnięcie — bez kreatora.
    // Ofiary „po jednym stworze każdego koloru” (Angel's Herald): ziarno
    // z pulami per kolor — człowiek wskazuje stwora na każdej pozycji. M131:
    // po jednym kandydacie na pozycję — bez kreatora.
    const sacrificeStep = sacrificeChoicePlanOf(cmd);
    if (sacrificeStep) {
      const forced = sacrificeStep.slots.every((ids) => ids.length === 1)
        ? commandForSacrificeChoiceSelection([cmd], sacrificeStep.slots.map((ids) => ids[0])) : null;
      if (forced) { play(forced, { skipCrewWizard, skipTapArtifactsWizard }); return; }
      openSacrificeChoiceWizard(cmd, sacrificeStep, { skipCrewWizard, skipTapArtifactsWizard }); return;
    }
    const paymentStep = paymentChoicePlanOf(cmd);
    if (paymentStep) {
      const forced = paymentStep.targets.length === 1
        ? commandForPaymentChoiceSelection([cmd], paymentStep.targets) : null;
      if (forced) { play(forced, { skipCrewWizard, skipTapArtifactsWizard }); return; }
      openPaymentChoiceWizard(cmd, paymentStep, { skipCrewWizard, skipTapArtifactsWizard }); return;
    }
    // A2 (znalezisko właściciela 2026-09-12, Balamb Garden): oferta crew
    // to default silnika, nie rozkaz — człowiek wybiera załogę w kreatorze
    // (ptaszek + licznik mocy). PRZED kreatorem many: tapnięcia załogi
    // schodzą z planszy, zanim auto-tap zacznie szukać źródeł (dziś żaden
    // pojazd nie łączy crew z kosztem many, ale kolejność jest z CR 601.2h).
    if (!skipCrewWizard) {
      const crew = crewPlanFor(cmd);
      if (crew) { openCrewWizard(crew); return; }
    }
    // Batch 73 (Bladewheel Chariot, audyt PR #185 F-6): koszt „Tap two other
    // untapped artifacts you control" — oferta silnika niesie DEFAULT (dwa
    // pierwsze artefakty pola bitwy), a człowiek wybiera w kreatorze dokładnie
    // tak samo jak załogę (świadoma zgoda na tapnięcie własnych permanentów,
    // duch M101/B7 i A2). PRZED kreatorem many, z tej samej przyczyny co crew.
    if (!skipTapArtifactsWizard) {
      const tapArtifacts = tapArtifactsPlanFor(cmd);
      if (tapArtifacts) { openTapArtifactsWizard(tapArtifacts); return; }
    }
    const descriptor = manaWizardFor(cmd);
    if (!descriptor) { playDirect(cmd); return; }
    openManaWizard(descriptor);
  }

  // D (Powerstone) + F2 (audyt PR #120): mana ograniczona drukiem jest
  // NIEDOSTĘPNA wyłącznie dla rzutu czaru nie-artefaktowego — mirror
  // `restrictedManaBlocked` z resources.js (Oracle tokena BRO: „This mana
  // can't be spent to cast a nonartifact spell.", weryfikacja ADR 0030
  // 2026-09-15). Zdolności i inne płatności wolno nią opłacać.
  // Jedno źródło dla manaWizardFor i refreshManaWizard (L41/L48); funkcja
  // vm-odporna (brak registry → fail-closed, patrz O1 audytu #121 w ciele),
  // wyjmowana w testach razem z konsumentem.
  function restrictedSpellBlockedFor(cmd, descriptor) {
    if (!cmd || !(String(cmd.type ?? '').startsWith('cast_') || (cmd.type === 'resolve_exile_cast' && cmd.cast === true))) return false;
    // Bestow zawsze tworzy nieartefaktowy czar Aury (CR 702.103b).
    if (cmd.bestow) return true;
    const cardId = descriptor?.cardId ?? session.state?.objects?.get(cmd.objectId)?.cardId ?? null;
    const reg = typeof registry !== 'undefined' ? registry : null;
    // O1 (audyt PR #121, domknięcie 2026-09-16): fail-CLOSED — nieznany
    // cardId albo brak rejestru traktujemy jak czar NIE-artefaktowy (manę
    // ograniczoną UKRYJ). Oferta nie może obiecywać więcej niż walidacja
    // (L48): silnik (restrictedManaBlocked, resources.js) odrzuciłby tę
    // manę przy płatności, a gracz kliknąłby źródło na darmo. Stary kierunek
    // fail-open (od F2 z #120) pokazywał manę w stanie degenerowanym — dziś
    // nieosiągalnym w realnej grze (karta zawsze w session.state), więc
    // zmiana dotyka wyłącznie trybu awaryjnego. Kierunek strict krzyknie
    // za głośno (brak Powerstone w kreatorze), nigdy za cicho.
    if (!cardId || !reg || typeof reg.get !== 'function') return true;
    const card = reg.get(cardId);
    return Boolean(card ? !(card.types ?? []).includes('Artifact') : true);
  }

  /**
   * Połączona lista dostępnych źródeł many gracza (E.3a cz. A): nietapnięte
   * lądy (tap_for_mana) + nie-lądowe permanenty z aktywną zdolnością many
   * (activate_ability). Deskryptory zdolności czytamy z pełnego stanu — widok
   * pola bitwy ich nie niesie. Źródła nie-lądowe pochodzą z legalCommands
   * (gwarancja legalności/timingu/opłacalności w danej chwili).
   */
  function manaSourcesForPlayer(excludeSourceId = null) {
    const view = session.view();
    const abilityInfo = (objectId, abilityIndex) => {
      const obj = session.state?.objects?.get(objectId);
      if (!obj) return null;
      // B (zgłoszenie właściciela 2026-09-10): indeks null = pytanie o
      // produkcję „za samo {T}” całego obiektu — fallback kolorów lądów,
      // których deskryptorów nie niesie widok (Dismal Backwater pokazywał
      // się w kreatorze jako „bezbarwna” zamiast {U}{B}).
      if (abilityIndex == null) {
        const src = getSourceForObject(obj, session.state);
        if (!src || (src.amount ?? 0) <= 0) return null;
        // D (Powerstone): lądy nie mają spendOnly, ale sygnalizujemy jawnie.
        const landSpendOnly = src?.spendOnly ?? null;
        return {
          cardId: obj.cardId, colors: src.colors ?? [], amount: src.amount ?? 1,
          manaCost: 0, costColors: [],
          isLand: obj.kind === 'land' || (obj.types ?? []).includes('Land'),
          spendOnly: landSpendOnly,
        };
      }
      const ability = activatableAbilities(session.state, obj)?.[abilityIndex] ?? obj.abilities?.[abilityIndex];
      const effects = Array.isArray(ability?.effect) ? ability.effect : [ability?.effect];
      if (!effects.some((e) => e?.type === 'add_mana')) return null;
      // M405/B (uwaga z gry — Jeskai Devotee): produkcję TEJ zdolności czytamy
      // z deskryptora add_mana (effect.colors/amount — jak silnik przy
      // rozstrzyganiu, M67), a nie z getSourceForObject = produkcja „za samo
      // {T}”, która celowo pomija zdolności z kosztem many (M193/A). Konwerter
      // walut {1}: Add {U},{R},{W} wypadał z solwera wariantów (amount 0) i
      // kreator many nie miał wyboru — auto-tap pierwszego lepszego źródła.
      const production = manaAbilityProductionOf(obj, ability, session.state);
      const src = getSourceForObject(obj, session.state);
      // D (Powerstone): deskryptor many niesie ograniczenie spendOnly
      // (CR 106.3, token_powerstone — „only to cast artifact spells”).
      const spendOnly = effects.find((e) => e?.type === 'add_mana')?.spendOnly ?? null;
      return {
        cardId: obj.cardId,
        colors: production?.colors ?? src?.colors ?? [],
        amount: production?.amount ?? src?.amount ?? 0,
        manaCost: ability?.cost?.mana ?? 0,
        // M311: kolory kosztu aktywacji — kreator NIE netuje kosztu z
        // produkcją (różne waluty i różne momenty, CR 601.2h), więc pip
        // kolorowy kosztu musi trafić do zapotrzebowania osobno.
        costColors: ability?.cost?.colors ?? [],
        isLand: obj.kind === 'land' || (obj.types ?? []).includes('Land'),
        spendOnly,
        manualTapCreatureOnly: ['W', 'U', 'B', 'R', 'G'].some(color => isSingleManualTapColorAbility(ability, color)),
      };
    };
    return manaSourcesOf(view, HUMAN_ID, abilityInfo, { excludeSourceId });
  }

  /**
   * Deskryptor kreatora dla komendy rzutu albo null (bez kreatora).
   * Kreator tylko dla człowieka przy realnym wyborze źródeł (≥2 warianty).
   */
  /**
   * M190/D (zgłoszenie właściciela, Basilisk Gate): id źródła, którego NIE
   * wolno użyć do zapłaty, bo aktywacja i tak je tapuje jako koszt
   * (CR 602.2a). Zdolność bez tapnięcia może finansować się z własnej many;
   * rezerwujemy również obiekty wskazane do tapnięcia w innych kosztach i
   * wszystkie takie koszty w nadrzędnych kreatorach.
   */
  /**
   * B (uwaga właściciela 2026-10-27c): co zrobić z tapnięciem źródła many
   * w kreatorze. Źródło z KOSZTEM AKTYWACJI (dork typu Apprentice Wizard
   * „{U}, {T}: Add {C}{C}{C}", ląd „{1}, {T}: Add {G}") wymaga drugiego,
   * niezależnego kreatora na ten koszt — `nested: true`. Ląd bez kosztu
   * (tap_for_mana) płaci się jedną komendą. Funkcja jest czysta, żeby pin
   * (test/audyt-pr177-mana-wizard-koszt-aktywacji.test.js) mógł ją wyjąć
   * przez vm i sprawdzić bez DOM (konwencja M348).
   */
  function manaSourceTapPlan(source) {
    if (!source) return null;
    const command = source.command ?? null;
    if (!command) return null;
    return { command, nested: Boolean(source.activationCost) };
  }

  function selfTapExclusionFor(cmd) {
    // Każda wstrzymana komenda rezerwuje permanenty, które później sama
    // tapnie jako koszt. Dotyczy to także płatności rodzicielskich, gdy
    // zbieramy manę w zagnieżdżonym kreatorze zdolności źródła.
    const commands = [...manaWizardParents.map((parent) => parent?.cmd), manaWizardDescriptor?.cmd, cmd];
    const excluded = new Set();
    for (const pending of commands) {
      if (!pending) continue;
      if (pending.type === 'activate_ability' && Number.isInteger(pending.abilityIndex)) {
        const source = session.state?.objects?.get(pending.objectId);
        const ability = (source ? activatableAbilities(session.state, source)?.[pending.abilityIndex] : null)
          ?? source?.abilities?.[pending.abilityIndex];
        if (ability?.cost?.tap) excluded.add(pending.objectId);
        // Wskazane obiekty są kosztami tapnięcia, nie celami efektu. Muszą
        // pozostać nietapnięte aż do wykonania aktywacji, także w rodzicu
        // zagnieżdżonego kreatora (Heap Gate / Holdout / Station).
        if (ability?.cost?.tapUntappedSubtype && pending.tapPermanentCostId) excluded.add(pending.tapPermanentCostId);
        if (ability?.cost?.tapCreature && pending.tapCreatureId) excluded.add(pending.tapCreatureId);
        if (ability?.cost?.tapOtherCreature && pending.tapOtherCreatureId) excluded.add(pending.tapOtherCreatureId);
      }
      for (const payment of pending.convokePayments ?? []) if (payment?.creatureId) excluded.add(payment.creatureId);
      for (const payment of pending.improvisePayments ?? []) if (payment?.artifactId) excluded.add(payment.artifactId);
      for (const id of pending.crewCreatureIds ?? []) if (id) excluded.add(id);
    }
    return excluded.size ? [...excluded] : null;
  }

  /**
   * A2: plan kreatora załogi dla ludzkiej oferty crew/saddle albo null
   * (obcy gracz / brak progu / brak kandydatów). Kandydaci z WIDOKU (kind,
   * controllerId, tapped, power = effectivePower — te same liczby, które
   * widzi gracz); próg N z deskryptora zdolności w pełnym stanie (widok
   * go nie niesie). Kreator otwiera się ZAWSZE i startuje PUSTY
   * (A2-rewizja: spójność z modalami czarów, świadoma zgoda na tapnięcie).
   */
  function crewPlanFor(cmd) {
    const source = session.state?.objects?.get(cmd?.objectId);
    const ability = (source ? activatableAbilities(session.state, source)?.[cmd?.abilityIndex] : null)
      ?? source?.abilities?.[cmd?.abilityIndex];
    const saddle = ability?.cost?.saddlePower != null;
    // Próg N z deskryptora w pełnym stanie (widok go nie niesie);
    // kandydatów i moce bierze czysty moduł z widoku pola bitwy.
    const plan = crewWizardPlanFor({
      cmd,
      playerId: HUMAN_ID,
      neededPower: saddle ? ability.cost.saddlePower : ability?.cost?.crewPower,
      saddle,
      battlefield: session.view().zones?.battlefield,
    });
    if (!plan) return null;
    const verb = saddle ? 'Osiodłaj' : 'Obsadź';
    // Ta sama ocena co etykieta akcji: sama animacja nie oznacza crew,
    // a zdolność wieloefektowa może mieć inne, nadal użyteczne skutki.
    const alreadyWarning = activationAlreadyAppliedWarning(ability, session.view(), cmd.objectId);
    const warn = alreadyWarning ? ` — UWAGA: ${alreadyWarning}` : '';
    return { plan, intro: `${verb}: ${session.nameOf(source?.cardId)}${warn} — zaznacz załogę do tapnięcia:` };
  }

  /**
   * Batch 73 (Bladewheel Chariot, audyt PR #185 F-6): plan kreatora „tapnij N
   * innych artefaktów" dla ludzkiej oferty albo null. N z deskryptora kosztu na
   * PEŁNYM stanie (widok nie niesie `abilities`), kandydaci z widoku pola bitwy
   * — ten sam podział co `crewPlanFor` (czysty moduł liczy, main.js dokleja
   * nazwę i ostrzeżenie).
   */
  function tapArtifactsPlanFor(cmd) {
    const source = session.state?.objects?.get(cmd?.objectId);
    const ability = (source ? activatableAbilities(session.state, source)?.[cmd?.abilityIndex] : null)
      ?? source?.abilities?.[cmd?.abilityIndex];
    const needed = ability?.cost?.tapOtherArtifacts;
    if (!Number.isInteger(needed)) return null;
    const plan = tapOtherArtifactsPlanFor({
      cmd, playerId: HUMAN_ID, needed, battlefield: session.view().zones?.battlefield,
    });
    if (!plan) return null;
    // Ta sama ocena co etykieta akcji: pojazd już animowany do końca tury nie
    // zyskuje na drugim tapnięciu artefaktów, a koszt przepadnie (M230).
    const alreadyWarning = activationAlreadyAppliedWarning(ability, session.view(), cmd.objectId);
    const warn = alreadyWarning ? ` — UWAGA: ${alreadyWarning}` : '';
    return { plan, intro: `Aktywuj: ${session.nameOf(source?.cardId)}${warn} — zaznacz ${needed} inne swoje nietapnięte artefakty do tapnięcia:` };
  }

  /** F-6: modal kreatora „tapnij N artefaktów"; Zatwierdź wraca do play() bez re-wejścia. */
  function openTapArtifactsWizard({ plan, intro }) {
    renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
      view: session.view(),
      session,
      plan,
      commands: [],
      intro,
      onOpenCard: openCardFullscreen,
      onComplete: (built) => { hideModal('choice-request'); play(built, { skipCrewWizard: true, skipTapArtifactsWizard: true }); },
      onCancel: () => hideModal('choice-request'),
    });
    showModal('choice-request');
  }

  /** Cele z deskryptora: Zatwierdź wraca do play() z komendą bez deskryptora. */
  function openTargetChoiceWizard(cmd, plan, { skipCrewWizard = false, skipTapArtifactsWizard = false } = {}) {
    const castObject = session.state?.objects?.get(cmd.objectId ?? cmd.cardId) ?? null;
    const castCardId = castObject?.cardId && session.cardDetails(castObject.cardId) ? castObject.cardId : null;
    renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
      view: session.view(),
      session,
      plan,
      commands: [cmd],
      introCard: castCardId ? { cardId: castCardId, name: session.cardDetails(castCardId)?.name ?? session.nameOf(castCardId) } : null,
      onOpenCard: openCardFullscreen,
      onOpenCardByCardId: openCardFullscreenByCardId,
      onComplete: (built) => { hideModal('choice-request'); play(built, { skipCrewWizard, skipTapArtifactsWizard }); },
      onCancel: () => hideModal('choice-request'),
    });
    showModal('choice-request');
  }

  /** Koszt „discard N” (ziarno + pula): Zatwierdź wraca do play() z komendą bez deskryptora. */
  function openDiscardCostWizard(cmd, plan, { skipCrewWizard = false, skipTapArtifactsWizard = false } = {}) {
    const castObject = session.state?.objects?.get(cmd.objectId ?? cmd.cardId) ?? null;
    const castCardId = castObject?.cardId && session.cardDetails(castObject.cardId) ? castObject.cardId : null;
    renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
      view: session.view(),
      session,
      plan,
      commands: [cmd],
      intro: `Wybierz ${plan.count} ${polishPluralCount(plan.count, 'kartę', 'karty', 'kart')} do odrzucenia jako koszt:`,
      introCard: castCardId ? { cardId: castCardId, name: session.cardDetails(castCardId)?.name ?? session.nameOf(castCardId) } : null,
      onOpenCard: openCardFullscreen,
      onOpenCardByCardId: openCardFullscreenByCardId,
      onComplete: (built) => { hideModal('choice-request'); play(built, { skipCrewWizard, skipTapArtifactsWizard }); },
      onCancel: () => hideModal('choice-request'),
    });
    showModal('choice-request');
  }

  /** Ofiary per kolor (ziarno + pule): Zatwierdź wraca do play() z komendą bez deskryptora. */
  function openSacrificeChoiceWizard(cmd, plan, { skipCrewWizard = false, skipTapArtifactsWizard = false } = {}) {
    const COLOR_NAMES = { W: 'biały', U: 'niebieski', B: 'czarny', R: 'czerwony', G: 'zielony' };
    const source = session.state?.objects?.get(cmd.objectId) ?? null;
    renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
      view: session.view(),
      session,
      plan,
      commands: [cmd],
      intro: `Aktywuj: ${session.nameOf(source?.cardId)} — wskaż stwory do poświęcenia (koszt), po jednym na każdy kolor; każdy stwór może zapłacić tylko jedną pozycję:`,
      slotLabels: plan.colors.map((color) => `Poświęć stwora: ${COLOR_NAMES[color] ?? color}`),
      onOpenCard: openCardFullscreen,
      onComplete: (built) => { hideModal('choice-request'); play(built, { skipCrewWizard, skipTapArtifactsWizard }); },
      onCancel: () => hideModal('choice-request'),
    });
    showModal('choice-request');
  }

  /** Convoke/improvise (ziarno + pula): Zatwierdź wraca do play() z komendą bez deskryptora. */
  function openPaymentChoiceWizard(cmd, plan, { skipCrewWizard = false, skipTapArtifactsWizard = false } = {}) {
    const castObject = session.state?.objects?.get(cmd.objectId) ?? null;
    const castCardId = castObject?.cardId && session.cardDetails(castObject.cardId) ? castObject.cardId : null;
    const convoke = cmd.paymentChoice?.field === 'convokePayments';
    renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
      view: session.view(),
      session,
      plan,
      commands: [cmd],
      intro: convoke
        ? `Convoke: zaznacz stwory do tapnięcia (1–${plan.maxTargets}) — każdy płaci {1} albo manę swojego koloru, resztę zapłacisz maną:`
        : `Improvise: zaznacz artefakty do tapnięcia (1–${plan.maxTargets}) — każdy płaci {1} części generycznej, resztę zapłacisz maną:`,
      introCard: castCardId ? { cardId: castCardId, name: session.cardDetails(castCardId)?.name ?? session.nameOf(castCardId) } : null,
      onOpenCard: openCardFullscreen,
      onOpenCardByCardId: openCardFullscreenByCardId,
      onComplete: (built) => { hideModal('choice-request'); play(built, { skipCrewWizard, skipTapArtifactsWizard }); },
      onCancel: () => hideModal('choice-request'),
    });
    showModal('choice-request');
  }

  /** A2: modal kreatora załogi; Zatwierdź wraca do play() z pominięciem re-wejścia. */
  function openCrewWizard({ plan, intro }) {
    renderMultiTargetWizard(els.choiceRequestBody, { ...(typeof modalObjectHoverProps !== 'undefined' ? modalObjectHoverProps : {}),
      view: session.view(),
      session,
      plan,
      commands: [],
      intro,
      onOpenCard: openCardFullscreen,
      onComplete: (built) => { hideModal('choice-request'); play(built, { skipCrewWizard: true }); },
      onCancel: () => hideModal('choice-request'),
    });
    showModal('choice-request');
  }

  function manaWizardFor(cmd, { guardParentReservations = false } = {}) {
    if (cmd?.type === 'resolve_exile_cast' && !cmd.cast) return null;
    const isExileCast = cmd?.type === 'resolve_exile_cast' && cmd.cast === true;
    const view = session.view();
    // Kreator płaci koszt EFEKTYWNY (CR 601.2f): obniżki z permanentów
    // (Etherium Sculptor) i warunkowe z karty (Metalcraft) liczy silnik na
    // pełnym stanie — widok nie niesie zdolności permanentów.
    const opts = {};
    // M168/C2: koszt activate_ability czytamy z deskryptora zdolności na
    // PEŁNYM stanie (widok nie niesie abilities obiektów) — jak
    // effectiveGeneric wyżej. Dalej wspólna ścieżka (warianty ≥2).
    if (cmd.type === 'activate_ability' && Number.isInteger(cmd.abilityIndex)) {
      const src = session.state?.objects?.get(cmd.objectId);
      const ability = (src ? activatableAbilities(session.state, src)?.[cmd.abilityIndex] : null)
        ?? src?.abilities?.[cmd.abilityIndex];
      if (ability?.cost && Number.isInteger(ability.cost.mana)) opts.ability = ability;
      else return null; // zdolność bez kosztu many — bez kreatora
    }
    const rawStateObject = session.state?.objects?.get(cmd.objectId);
    // Vaan (`resolve_exile_cast`): wygnana karta w exile nosi controllerId
    // właściciela, a podczas rzutu jej kontrolerem staje się rzucający
    // (CR 109.4) — zniżki i cechy kosztu muszą liczyć się dla `HUMAN_ID`.
    const stateObject = isExileCast && rawStateObject && rawStateObject.controllerId !== HUMAN_ID
      ? { ...rawStateObject, controllerId: HUMAN_ID }
      : rawStateObject;
    const parsed = stateObject ? parseManaCost(MANA_COSTS[stateObject.cardId] ?? null) : null;
    if (stateObject && parsed) {
      const nonGeneric = parsed.colored.length + parsed.hybrid.length + parsed.phyrexian.length;
      opts.effectiveGeneric = Math.max(0, effectiveSpellManaCost(session.state, stateObject) - nonGeneric);
    }
    // Koszt alternatywny zna OBA kształty rzutu: permanent (bestow/surge) oraz
    // instant/sorcery (surge, Batch 58/B1) i rzut z okna Vaana (`resolve_exile_cast`)
    // — bez tego kreator liczyłby koszt bazowy karty i zapłaciłby więcej, niż
    // obiecuje etykieta (L48/L93).
    if ((cmd.type === 'cast_permanent' || cmd.type === 'cast_spell' || isExileCast) && (cmd.surgeCast || cmd.bestow)) {
      const alternative = cmd.surgeCast ? stateObject?.surge : stateObject?.bestow;
      if (alternative) opts.alternativeCost = reduceAlternativeCost(
        session.state, cmd.bestow ? bestowedSpellCharacteristics(stateObject) : stateObject,
        alternative.cost, alternative.colors ?? []);
    }
    // Escape (E.3a cz. B): widok GROBÓW nie niesie spell.escape, więc koszt
    // czytamy z pełnego stanu i podajemy deskryptorowi (jak effectiveGeneric).
    // Etap F (CR 118.9 + 601.2f): kwota PO OBNIŻKACH i pipy kosztu escape —
    // te same, które zapłaci castEscape (L48).
    if (cmd.type === 'cast_escape' && Number.isInteger(stateObject?.spell?.escape?.cost)) {
      const escape = stateObject.spell.escape;
      opts.escapeCost = reduceAlternativeCost(session.state, stateObject, escape.cost, escape.colors ?? []);
      opts.escapeColors = [...(escape.colors ?? [])];
    }
    if (cmd.type === 'cast_cleave' && Number.isInteger(stateObject?.spell?.cleave?.manaCost)) {
      const cleave = stateObject.spell.cleave;
      opts.alternativeCost = reduceAlternativeCost(session.state, stateObject, cleave.manaCost, cleave.colors ?? []);
    }
    // PR #171/U (2026-10-21d, Consume Spirit): widok playerView NIE niesie
    // pełnego deskryptora `spell` obiektu (m188/pin L41). Kreator many
    // dostaje więc `xCost.black` przez opts — jedno źródło prawdy dla
    // "Spend only black mana on X" (CR 601.2f/606). Bez tego kreator
    // traktował X jako część generyczną i gracz mógł płacić X generyczną
    // maną z puli, kreator zamykał `progress.done=true`, dopiero silnik
    // odrzucał z "Brak kolorowej many" (komunikat ginął w kreatorze).
    if (cmd.type === 'cast_spell' || cmd.type === 'cast_permanent' || isExileCast) {
      if (stateObject?.spell?.xCost?.black === true) opts.xBlack = true;
      // F2 (zgłoszenie właściciela 2026-11-21): kwota alternatywnego kosztu
      // dodatkowego („pay {4}”, Lash of the Balrog) z pełnego stanu —
      // deskryptor kreatora liczy PEŁNĄ płatność (baza + {4}); bez tego
      // bramka zamykała kreator i silnik tapował lądy sam (auto-tap).
      if (cmd.payAltCost === true && Number.isInteger(stateObject?.spell?.additionalCost?.orPayMana)) {
        opts.altPayAmount = stateObject.spell.additionalCost.orPayMana;
      }
    }
    // M327 (audyt PR #102, F7): koszt ODSŁONIĘCIA (CR 701.58b cloaka,
    // 701.40b manifestu) nosi tylko pełny stan — zakryty permanent ma w widoku
    // `manaCost: 0`, więc kreator brałby liczbę z kosztu karty i musiał ją
    // porównać z prawdą silnika. Podajemy ją jak `escapeCost` wyżej.
    if (cmd.type === 'turn_cloak_face_up' || cmd.type === 'turn_manifest_face_up') {
      const turnUpCost = stateObject?.cloakTurnUpCost ?? stateObject?.manifestTurnUpCost;
      if (Number.isInteger(turnUpCost)) opts.turnUpCost = turnUpCost;
    }
    let descriptor = paymentDescriptorOf(cmd, view, opts);
    if (!descriptor) return null;
    // C/C2 (uwaga z gry 2026-10-11): Delve jest składnikiem TEJ SAMEJ
    // płatności, co mana. Kandydatów i limit bierzemy z pełnego stanu, dokładnie
    // z tej samej reguły co walidacja silnika (`delveExileLimit`); widok służy
    // tylko do publicznej nazwy/karty w wierszu. Set wyboru zostaje w
    // deskryptorze między rerenderami po tapnięciu źródła.
    const isDelveCast = (cmd.type === 'cast_permanent' || cmd.type === 'cast_spell')
      && stateObject?.delve === true && cmd.delveExileIds == null;
    if (isDelveCast) {
      const maxDelve = delveExileLimit(session.state, HUMAN_ID, stateObject);
      if (maxDelve > 0) {
        const visibleGrave = new Map((view.zones?.graveyard ?? []).map((o) => [o.id, o]));
        const delveCandidates = (session.state?.zones?.graveyard ?? [])
          .filter((id) => id !== stateObject.id
            && session.state?.objects?.get(id)?.controllerId === HUMAN_ID)
          .map((id) => {
            const object = visibleGrave.get(id) ?? session.state.objects.get(id);
            return {
              id,
              cardId: object?.cardId ?? null,
              name: session.nameOfObject?.(id) ?? session.nameOf(object?.cardId) ?? id,
            };
          });
        descriptor = {
          ...descriptor,
          delveCandidates,
          maxDelve,
          selectedDelveIds: new Set(),
        };
      }
    }
    // D (Powerstone) + F2: pula i źródła filtrowane WG KONTRAKTU SILNIKA
    // (restrictedManaBlocked — blokada tylko dla rzutu czaru nie-artefaktu).
    const restrictedBlocked = restrictedSpellBlockedFor(cmd, descriptor);
    const humanPlayer = session.state?.players?.find((pl) => pl.id === HUMAN_ID);
    const poolUnitsUnrestricted = expandManaPool(humanPlayer?.manaPool);
    const poolUnits = restrictedBlocked
      ? poolUnitsUnrestricted
      : [...poolUnitsUnrestricted, ...expandManaPool(humanPlayer?.restrictedPool ?? {})];
    const pool = restrictedBlocked ? poolUnitsUnrestricted.length : (humanPlayer?.mana ?? 0);
    const excludedSources = selfTapExclusionFor(cmd);
    const allSources = manaSourcesForPlayer(excludedSources);
    const sources = restrictedBlocked
      ? allSources.filter((s) => s.spendOnly !== 'artifact')
      : allSources;
    // M202/O (uwaga właściciela, Horizon Spellbomb): kreator otwieramy tylko,
    // gdy istnieje REALNY wybór płatności. Przy jednym użytecznym źródle i puli,
    // która sama nie pokrywa kosztu, wyboru nie ma — kreator tylko klika się
    // „dalej”, zamiast zapłacić. Reguła w `shouldOpenManaWizard` (testowalna).
    // Znalezisko B (Esper Stormblade): solver dostaje JEDNOSTKI puli, nie tylko
    // jej rozmiar — pula jest częścią płatności (kolory z puli vs dotapowane).
    // Widok niesie tylko liczbę many; jednostki czyta się z pełnego stanu sesji
    // (jak refreshManaWizard poniżej).
    // K: ile pokryje sam auto-tap silnika (bez ręcznych źródeł, np.
    // poświęcenia Sciona) — poniżej kosztu kreator musi się otworzyć
    // nawet przy jednym kształcie płatności (patrz shouldOpenManaWizard).
    const autoPayableMana = session.state
      ? producibleMana(session.state, HUMAN_ID, excludedSources,
        restrictedBlocked ? { castingSpell: true, artifactSpell: false } : {}, []) : null;
    const autoPayableColors = session.state && descriptor.requirements.length
      ? canPayColoredCost(session.state, HUMAN_ID, descriptor.requirements, excludedSources,
        restrictedBlocked ? { castingSpell: true, artifactSpell: false } : {})
      : null;
    const normallyOpens = shouldOpenManaWizard({
      sources, poolMana: pool, totalNeeded: descriptor.totalNeeded,
      requirements: descriptor.requirements, poolUnits,
      delveCandidates: descriptor.delveCandidates,
      maxDelve: descriptor.maxDelve,
      autoPayableMana, autoPayableColors,
    });
    // Auto-tap silnika nie zna rezerwacji wyższych kreatorów. Nawet jeden
    // profil (np. kilka identycznych ożywionych Wysp) może wybrać Wyspę
    // zarezerwowaną do convoke. Jeśli koszt nie leży już w puli, a taka
    // rezerwacja jest dostępnym źródłem, wymuszamy ręczny wybór WYŁĄCZNIE
    // w płatności podrzędnej. Własny koszt {T} nie jest rezerwacją rodzica.
    const reservedIds = new Set((excludedSources ?? []).filter((id) => id !== cmd.objectId));
    const guardsParent = guardParentReservations && reservedIds.size > 0
      && !wizardProgress(view, HUMAN_ID, descriptor, sources, poolUnits).done
      && manaSourcesForPlayer(null).some((source) => reservedIds.has(source.id));
    if (!normallyOpens && !guardsParent) return null;
    return { ...descriptor, cmd, _restrictedBlocked: restrictedBlocked };
  }

  /** Otwiera modal kreatora many dla wstrzymanej komendy. */
  /** B: otwiera kreator PODRZĘDNY (koszt aktywacji zdolności many) nad bieżącym. */
  function openNestedManaWizard(descriptor) {
    if (!els.manaWizardBody) return;
    if (manaWizardDescriptor) manaWizardParents.push(manaWizardDescriptor);
    // F-CYK (audyt PR #180): linia odcięcia dla drenażu triggerów z płatności
    // w finishWizardPayment — wpisy dodane OD TEJ CHWILI są częścią płatności
    // i mają rozstrzygnąć się PRZED komitowaną komendą (CR 603.3 + 117.5).
    manaWizardDescriptor = { ...descriptor, stackAtOpen: session?.state?.zones?.stack?.length ?? 0 };
    refreshManaWizard();
    showModal('mana-wizard');
  }
  /** B: powrót do kreatora nadrzędnego (po opłaceniu zdolności albo Anuluj
   * w kreatorze podrzędnym). Mana zostaje w puli — spójnie z M106/Z10. */
  function returnToParentManaWizard() {
    if (manaWizardParents.length === 0) { closeManaWizard(); return; }
    manaWizardDescriptor = manaWizardParents.pop();
    refreshManaWizard();
    // Odświeżenie może automatycznie zakończyć także nadrzędną płatność.
    // Wtedy modal jest już zamknięty i nie wolno otwierać pustej nakładki.
    if (manaWizardDescriptor) showModal('mana-wizard');
  }
  /** Krótki opis rzutu porzuconego przy zamknięciu kreatora many (M106/Z10). */
  function describeAbandonedCast(cmd) {
    const view = session?.view?.();
    const object = ['hand', 'battlefield', 'graveyard', 'exile'].flatMap((z) => view?.zones?.[z] ?? [])
      .find((o) => o.id === cmd.objectId);
    return object?.cardId ? session.nameOf(object.cardId) : 'wstrzymana akcja';
  }

  function openManaWizard(descriptor) {
    if (!els.manaWizardBody) return;
    // F-CYK (audyt PR #180): jak w openNestedManaWizard — stackAtOpen oddziela
    // triggery z tej płatności od wpisów, na które gracz ODPOWIADA (te zostają
    // pod komendą; drenuje się tylko nadłożone w trakcie płatności).
    manaWizardDescriptor = { ...descriptor, stackAtOpen: session?.state?.zones?.stack?.length ?? 0 };
    refreshManaWizard();
    showModal('mana-wizard');
  }

  /** Zamyka modal i zapomina wstrzymane komendy (Anuluj / poza kontekstem).
   * Zamyka CAŁY stos — także kreatory nadrzędne (B, 2026-10-27c). */
  function closeManaWizard() {
    manaWizardDescriptor = null;
    manaWizardParents.length = 0;
    hideModal('mana-wizard');
  }

  /**
   * Odświeża postęp kreatora z bieżącego widoku; po zebraniu sumy (pula ≥
   * kosztu i kolory pokryte tapniętymi źródłami) odpala wstrzymaną komendę.
   * Gdyby komenda w międzyczasie wypadła z legalnych (nie powinno — priorytet
   * jest nasze), zamyka kreator bez akcji i zostawia manę w puli.
   */
  function refreshManaWizard() {
    if (!manaWizardDescriptor || !els.manaWizardBody || !session) return;
    const view = session.view();
    // F2 (audyt PR #120): ten sam kontrakt co manaWizardFor — jedna funkcja
    // (L41/L48); flaga z deskryptora to skrót, fallback liczy z kontraktu.
    const restrictedBlocked = manaWizardDescriptor._restrictedBlocked
      ?? restrictedSpellBlockedFor(manaWizardDescriptor.cmd, manaWizardDescriptor);
    const allSources = manaSourcesForPlayer(selfTapExclusionFor(manaWizardDescriptor.cmd));
    const sources = restrictedBlocked
      ? allSources.filter((s) => s.spendOnly !== 'artifact')
      : allSources;
    // Kolorowa pula (cz. 8): pokrycie kolorów z jednostek many W PULI gracza
    // (odzwierciedlają tapnięte źródła). main.js czyta pulę z pełnego stanu sesji.
    // D (Powerstone) + F2: jednostki restricted dołączane, gdy cel dopuszcza
    // manę ograniczoną (mirror restrictedManaBlocked — rzut czaru nie-artefaktu
    // to jedyna blokada; zdolności wolno opłacać).
    const humanPlayer = session.state?.players?.find((pl) => pl.id === HUMAN_ID);
    const poolUnitsUnrestricted = expandManaPool(humanPlayer?.manaPool);
    const poolUnits = restrictedBlocked
      ? poolUnitsUnrestricted
      : [...poolUnitsUnrestricted, ...expandManaPool(humanPlayer?.restrictedPool ?? {})];
    const progress = wizardProgress(view, HUMAN_ID, manaWizardDescriptor, sources, poolUnits);
    const hasDelve = (manaWizardDescriptor.delveCandidates?.length ?? 0) > 0;
    // F10 (zgłoszenie właściciela, audyt PR #171, 2026-10-21d): trigger
    // Chronic Flooding (i każdy trigger „przy tapnięciu lądu") z auto-tapu
    // kreatora wjeżdża na stos PRZED commitem cast. CR 307.1/117.1a blokuje
    // sorcery-speed „Zagranie przy niepustym stosie" — kreator by wtedy
    // zostawiał manę w puli i odpytywał „kliknij ponownie po triggerze".
    // Kreator ma obowiązek GENERYCZNIE ponowić commit po rozstrzygnięciu
    // tych triggerów: sczytujemy co kreator sam odpalił (triggery z
    // tap-niętych źródeł w tej transakcji), przepuszczamy priorytet aż
    // schodzą ze stosu, i dopiero wtedy ponawiamy `cast_*`. Bez tego gracz
    // dostaje „Płatność zebrana, ale zagranie nie jest już dostępne" mimo
    // że cała płatność jest gotowa.
    const finishPayment = () => {
      const pending = manaWizardDescriptor;
      if (!pending) return;
      // B (2026-10-27c): kreator PODRZĘDNY (koszt aktywacji zdolności many)
      // najpierw wykonuje aktywację (pula rośnie o produkcję), a DOPIERO potem
      // wraca do nadrzędnego — kolejność odwrotna niż przy zwykłej płatności,
      // bo `finishWizardPayment` woła onCloseWizard PRZED komendą.
      const nested = manaWizardParents.length > 0;
      const result = finishWizardPayment(session, pending, {
        // Zdolność many jest tylko kolejnym krokiem wstrzymanej płatności.
        // Auto-pass sesji mógłby opuścić krok i wyczyścić pulę, zanim
        // nadrzędny kreator zdąży ją wykorzystać (także dla wyciszonej oferty).
        // F-OGŁ: commit kreatora podrzędnego KONTYNUUJE jednostkę ogłoszeń
        // (paymentUnit: true nadpisuje 'end' z finishWizardPayment) — po nim
        // rodzic dalej dopłaca i dopisuje do TEJ SAMEJ jednostki; zamyka ją
        // dopiero commit kreatora nadrzędnego (opcje bez nadpisania).
        runCommand: (cmd, options) => playDirect(cmd, nested ? { ...options, holdPriority: true, paymentUnit: true } : options),
        onCloseWizard: () => { if (!nested) closeManaWizard(); },
        onSyncUi: () => {
          autosave();
          rerender();
          if (!session.artPausePending) showBotMoves();
        },
        onNotice: (msg) => showNotice(msg),
      });
      if (nested) returnToParentManaWizard();
      return result;
    };
    // Zwykła płatność zachowuje dotychczasowe auto-domknięcie. Delve MUSI
    // zostać na ekranie do jawnego zatwierdzenia: nawet gdy pula już płaci
    // całość, gracz może wybrać wygnanie kart zamiast wydawania tej many.
    if (progress.done && !hasDelve) {
      finishPayment();
      return;
    }
    const selectedCost = manaWizardDescriptor._tapCostSelection;
    const selectedSource = selectedCost && sources.find((source) => source.id === selectedCost.objectId
      && source.command?.type === 'activate_ability' && source.command?.abilityIndex === selectedCost.abilityIndex
      && source.tapCostChoices?.length);
    if (selectedCost && !selectedSource) delete manaWizardDescriptor._tapCostSelection;
    // L (zgłoszenie właściciela 2026-11-07, Nature's Embrace): aktywny wybór
    // koloru grantu many (aura „{T}: Add two mana of any one color” na lądzie).
    // Ten sam wzorzec invalidacji co _tapCostSelection — jeśli źródło zniknęło
    // z bieżącej oferty (tapnięte/usunięte), selekcja wygasa zamiast renderować
    // martwy widok.
    const selectedGrant = manaWizardDescriptor._grantColorSelection;
    const selectedGrantSource = selectedGrant && sources.find((source) => source.id === selectedGrant.objectId && source.grant);
    if (selectedGrant && !selectedGrantSource) delete manaWizardDescriptor._grantColorSelection;
    renderManaWizard(els.manaWizardBody, {
      costStr: manaWizardDescriptor.costStr,
      tapCostSelection: selectedSource
        ? { source: selectedSource, choices: selectedSource.tapCostChoices.map(id => ({ id })) } : null,
      grantColorSelection: selectedGrantSource ? { source: selectedGrantSource } : null,
      remainingTotal: progress.remainingTotal,
      requirements: progress.requirements,
      // G (zgłoszenie właściciela): brakujące KOLORY jadą do renderu — wiersz
      // źródła mówi „— pokrywa {B}”, a pusta lista mówi wprost, że żadne
      // dostępne źródło nie daje tego koloru.
      missingColors: progress.missingColors,
      // G (uwaga z gry 2026-09-23c): liczba nietapniętych źródeł PRZED
      // filtrem — komunikat pustej listy odróżnia „nic nie daje brakującego
      // koloru" od „nie ma czym tapnąć".
      availableCount: progress.availableCount,
      untappedSources: progress.untappedSources.map((src) => ({ ...src, name: wizardSourceName(src, session) })),
      // C/C2: ten sam model renderu dostaje publiczne karty grobu i postęp
      // wyboru. `paymentReady` nie jest drugą regułą — to dokładnie `done`
      // wyliczone wyżej przez wspólny wizardProgress.
      delveCandidates: progress.delveCandidates,
      selectedDelveIds: progress.selectedDelveIds,
      selectedDelveCount: progress.selectedDelveCount,
      maxDelve: progress.maxDelve,
      delveSelectionValid: progress.delveSelectionValid,
      paymentReady: progress.done,
    }, {
      // Tapnięcie źródła: ląd → tap_for_mana, zdolność many → activate_ability
      // (E.3a cz. A). Po komendzie czytamy znowu pulę/widok (Skarb znika, dork
      // tapnięty, pool wzrósł o net zysk).
      onTapSource: (objectId, selectedCommand = null) => {
        // Wiele zdolności jednego lądu ma wspólne id. Wiersz niesie komendę
        // wybranego trybu; dodatkowy argument pozostaje opcjonalny dla starych
        // wywołań (źródło z jednym trybem).
        const src = sources.find((s) => s.id === objectId && (!selectedCommand
          || (s.command?.type === selectedCommand.type
            && s.command?.abilityIndex === selectedCommand.abilityIndex)));
        if (!src) return; // stary wiersz nie może wykonać innego trybu
        if (src.tapCostChoices?.length) {
          manaWizardDescriptor._tapCostSelection = { objectId: src.id, abilityIndex: src.command.abilityIndex };
          refreshManaWizard();
          return;
        }
        // L (zgłoszenie właściciela 2026-11-07, Nature's Embrace): wiersz
        // grantu aury na lądzie („{T}: Add two mana of any one color")
        // wymaga KOLORU od gracza. Deterministyczny tap_for_mana bez
        // grantColor uruchomiłby własną (dominowaną) zdolność lądu — 1 manę
        // pierwotnego koloru. Drugi stopień wybiera kolor; dopiero wtedy
        // leci komenda z grantColor.
        if (src.grant && !selectedCommand?.grantColor) {
          manaWizardDescriptor._grantColorSelection = { objectId: src.id };
          refreshManaWizard();
          return;
        }
        const plan = manaSourceTapPlan(src) ?? {
          command: { type: 'tap_for_mana', playerId: HUMAN_ID, objectId }, nested: false,
        };
        // B (uwaga właściciela 2026-10-27c, Apprentice Wizard / land
        // „{1},{T}: Add {G}"): zdolność many, która SAMA kosztuje manę, nie
        // może być opłacona deterministycznym auto-tapem silnika. Otwieramy
        // drugi, niezależny kreator płatności na koszt aktywacji; po jego
        // dokończeniu wracamy tutaj i kończymy płatność pierwotnego czaru.
        // `manaWizardFor` sam zamyka się, gdy wyboru nie ma (pula pokrywa koszt
        // albo jest jeden kształt płatności) — oferta = walidacja (L48).
        if (plan.nested) {
          const nested = manaWizardFor(plan.command, { guardParentReservations: true });
          if (nested) { openNestedManaWizard(nested); return; }
        }
        // Kolor tapniętego źródła trafia do KOLOROWEJ PULI (engine), więc pokrycie
        // kolorów liczy się samo z puli — bez śledzenia committed (cz. 8).
        // F-OGŁ: tapnięcie źródła = krok płatności (jednostka ogłoszeń).
        playDirect(plan.command, { holdPriority: true, paymentUnit: true });
        refreshManaWizard();
      },
      onSelectTapCost: (creatureId) => {
        // Po wyborze źródła stan mógł się zmienić. Nie uruchamiaj komendy ze
        // starego DOM: pobierz aktualną listę i legalną komendę z widoku.
        const selection = manaWizardDescriptor?._tapCostSelection;
        if (!selection) return;
        const latestSources = manaSourcesForPlayer(selfTapExclusionFor(manaWizardDescriptor.cmd));
        const latestSource = latestSources.find((source) => source.id === selection.objectId
          && source.command?.type === 'activate_ability' && source.command?.abilityIndex === selection.abilityIndex);
        const cmd = resolveManaSourceTapCost(latestSource, creatureId, session.view());
        delete manaWizardDescriptor._tapCostSelection;
        if (cmd) playDirect(cmd, { holdPriority: true, paymentUnit: true });
        refreshManaWizard();
      },
      onCancelTapCost: () => {
        if (manaWizardDescriptor) delete manaWizardDescriptor._tapCostSelection;
        refreshManaWizard();
      },
      // L (zgłoszenie właściciela 2026-11-07, Nature's Embrace): kolor grantu
      // many z aury („two mana of any one color”) — komenda tap_for_mana
      // niesie grantColor; wybór ponawiamy na aktualnym stanie (fail-closed
      // jak onSelectTapCost), bo ląd mógł zostać tapnięty w międzyczasie.
      onSelectGrantColor: (color) => {
        const selection = manaWizardDescriptor?._grantColorSelection;
        if (!selection) return;
        const latestSources = manaSourcesForPlayer(selfTapExclusionFor(manaWizardDescriptor.cmd));
        const latestSource = latestSources.find((source) => source.id === selection.objectId && source.grant);
        delete manaWizardDescriptor._grantColorSelection;
        if (latestSource && ['W', 'U', 'B', 'R', 'G'].includes(color)) {
          playDirect({ type: 'tap_for_mana', playerId: HUMAN_ID, objectId: latestSource.id, grantColor: color },
            { holdPriority: true, paymentUnit: true });
        }
        refreshManaWizard();
      },
      onCancelGrantColor: () => {
        if (manaWizardDescriptor) delete manaWizardDescriptor._grantColorSelection;
        refreshManaWizard();
      },
      onToggleDelve: (objectId, on) => {
        const selected = manaWizardDescriptor?.selectedDelveIds;
        if (!(selected instanceof Set)) return;
        if (on) selected.add(objectId); else selected.delete(objectId);
        refreshManaWizard();
      },
      onConfirm: () => {
        // Handler powstaje wyłącznie z bieżącego renderu. Mimo to ponownie
        // sprawdzamy model po kliknięciu (fail-closed na stary węzeł DOM).
        const latest = wizardProgress(session.view(), HUMAN_ID, manaWizardDescriptor, sources, poolUnits);
        if (latest.done) finishPayment();
      },
      onOpenCard: typeof openCardFullscreenByCardId === 'function'
        ? openCardFullscreenByCardId : null,
      onHoverCard: typeof modalHoverByCardId === 'function' ? modalHoverByCardId : null,
      onHoverCardEnd: typeof modalHoverEnd === 'function' ? modalHoverEnd : null,
      session,
      // B: Anuluj w kreatorze PODRZĘDNYM wraca do nadrzędnego (pierwotny czar
      // nadal czeka); Anuluj w nadrzędnym zamyka całą płatność (M106/Z10).
      onCancel: () => returnToParentManaWizard(),
    });
  }

  /** Losowe ziarno tasowania (przycisk „Tasuj talię", zgłoszenie 2026-08-07). */
  function randomSeed() {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return (buf[0] % 999999) + 1;
    }
    return Math.floor(Math.random() * 999999) + 1;
  }

  function startGame() {
    castSoundPlayer.stop();
    artShowcaseQueue.clear();
    if (els.artShowcase) {
      els.artShowcase.className = 'art-showcase';
      els.artShowcase.setAttribute('aria-hidden', 'true');
      els.artShowcase.textContent = '';
    }
    artShowcaseOpenedAt = 0;
    // M198/B: nowa partia zamyka wiszący komunikat. Dawniej pas tekstu był
    // czyszczony przez `statusNote.textContent = ''`; przy warstwie modala
    // odpowiednikiem jest jej zamknięcie — inaczej komunikat z poprzedniej
    // akcji (np. „Nowe ziarno…") zostawał na ekranie nad świeżą grą.
    hideModal('notice');
    const seed = Number.parseInt(el('seed').value, 10);
    const humanKey = el('deck-human').value;
    const botKey = el('deck-bot').value;
    try {
      if (!Number.isInteger(seed)) throw new Error('Ziarno musi być liczbą całkowitą');
      // Ta sama talia dla gracza i bota jest dozwolona (mirror match) —
      // egzemplarze obiektów mają prefiksy graczy, kolizji nie ma.
      // K1: talie własne (custom:*) żyją obok repozytorium — jedno źródło.
      const decks = new Map([
        [HUMAN_ID, parseDeckText(windowAllDecks[humanKey] ?? repoDecks[humanKey], registry).cardIds],
        [BOT_ID, parseDeckText(windowAllDecks[botKey] ?? repoDecks[botKey], registry).cardIds],
      ]);
      session = createSession({
        seed, registry, decks, pauseOnBotMoves: true, ignoredOptionKeys,
        // M232: obserwator rzutu — otwiera warstwę wysoko-graficzną (jeśli tryb
        // włączony). Zero wpływu na przebieg gry.
        // M254/C: obserwator zwraca `true`, gdy warstwa naprawdę się pokazała
        // — wtedy sesja wstrzymuje grę do jej zamknięcia.
        onCast: (payload) => onCastShowcase(payload),
        // B (uwaga właściciela): obserwator transformacji DFC — pierwsze
        // odwrócenie otwiera warstwę wysoko-graficzną (jeśli tryb włączony).
        onTransform: (payload) => onTransformShowcase(payload),
        // AI-OpenRouter (Etap-1): koniec tury → zapytanie do kolejki AI
        // (fire-and-forget; sesja połyka wyjątki obserwatora).
        onTurnCompleted: onAiTurnCompleted,
      });
      // AI: kontekst promptu bieżącej partii (talia/świat bota) + czyste
      // okno i kolejka (spóźnione odpowiedzi poprzedniej partii giną).
      aiGameCtx = {
        botLogName: TURN_NAMES[BOT_ID] ?? 'Nieprzyjaciel',
        deckTitle: deckTitle(windowAllDecks[botKey] ?? repoDecks[botKey], botKey),
        deckKey: botKey,
        world: aiWorldOf(decks.get(BOT_ID)),
        // AI-R4b: skity potrzebują PRAWDZIWYCH światów obu talii.
        heroDeckTitle: deckTitle(windowAllDecks[humanKey] ?? repoDecks[humanKey], humanKey),
        heroDeckKey: humanKey,
        heroWorld: aiWorldOf(decks.get(HUMAN_ID)),
        gameId: `${seed}-${new Date().toISOString()}`,
      };
      aiQueue.reset();
      aiChat.reset(); // AI-R7: nowa partia zapomina rozmowę poprzedniej
      aiPanel.clear();
      // B: nowa partia czyści rejestr odwróceń pokazanych na warstwie.
      transformedShowcaseShown.clear();
      botMovesPainted = 0; // UWAGA D: nowa partia = nowy bufor modala
      // Nowa gra unieważnia wstrzymany rzut kreatora many (E.3a): deskryptor
      // odnosił się do starej sesji, więc zamykamy modal i zapominamy komendę.
      closeManaWizard();
      renderCardPreview(el('card-preview-body'), null, { imageMode: currentImageMode });
      autosave();
      rerender();
      // Bot mógł zacząć partię — pokaż jego pierwsze istotne zagranie (pauza).
      showBotMoves();
    } catch (error) {
      showNotice(`Nie udało się rozpocząć partii: ${error.message}`);
    }
  }

  function exportReplay() {
    if (!session) { showNotice('Najpierw rozpocznij partię.'); return; }
    const text = session.exportReplayText();
    el('replay-out').value = text;
    // Dla urządzeń z menedżerem plików (iPad/iPhone): dodatkowo prawdziwy download.
    const link = el('replay-download');
    const blob = new Blob([text], { type: 'application/json' });
    if (link.dataset.url) URL.revokeObjectURL(link.dataset.url);
    const url = URL.createObjectURL(blob);
    link.dataset.url = url;
    link.href = url;
    link.textContent = 'Pobierz plik zapisu';
  }

  function importReplay() {
    castSoundPlayer.stop();
    artShowcaseQueue.clear();
    if (!session) { showNotice('Najpierw rozpocznij partię — import odtwarza zapis w składzie bieżących talii.'); return; }
    const text = el('replay-out').value.trim();
    try {
      const summary = session.importReplayText(text);
      el('replay-summary').textContent = [
        `Odtworzono ${summary.steps} komend · odrzuconych: ${summary.rejected} · status: ${summary.status}`,
        summary.winner ? `Zwycięzca: ${summary.winner}` : 'Partia bez rozstrzygnięcia',
        `Odcisk stanu: ${summary.fingerprint.slice(0, 48)}…`,
      ].join(' · ');
    } catch (error) {
      el('replay-summary').textContent = `Nie udało się odtworzyć zapisu: ${error.message}`;
    }
  }

  // --- Wybór talii -----------------------------------------------------
  if (deckKeys.length >= 2) {
    // M162/A (uwaga właściciela): plik zapisany przez „Zapisz jako..."
    // niesie opcje z poprzedniego uruchomienia w DOM — populacja jest
    // IDEMPOTENTNA (czyści select przed wypełnieniem), więc lokalna
    // kopia zapisana z przeglądarki nie dubluje talii.
    populateDeckSelects([el('deck-human'), el('deck-bot')], repoDecks);
    const defaultHuman = deckKeys.includes('synthetic-aggro') ? 'synthetic-aggro' : deckKeys[0];
    const defaultBot = deckKeys.includes('synthetic-growth') ? 'synthetic-growth' : deckKeys.find((key) => key !== defaultHuman);
    el('deck-human').value = defaultHuman;
    el('deck-bot').value = defaultBot;
    el('new-game').addEventListener('click', startGame);
    // „Tasuj talię" (2026-08-07): losowe ziarno — następne „Rozpocznij
    // partię" zagra z nowym tasowaniem. Bieżącej partii nie dotyka.
    el('shuffle-seed')?.addEventListener('click', () => {
      // M257-r5b/A (uwaga z testów): bez komunikatu — „on nic nie wnosi”;
      // nowym stanem jest samo pole seeda (klik „Rozpocznij partię” je czyta).
      el('seed').value = String(randomSeed());
    });
    el('export-replay').addEventListener('click', exportReplay);
    el('import-replay').addEventListener('click', importReplay);
    el('resume-replay').addEventListener('click', () => {
      const text = el('replay-out').value.trim();
      if (!text) { showNotice('Wklej zapis partii do pola tekstowego.'); return; }
      resumeFromSaved(JSON.stringify({ seed: session?.state.seed ?? Number.parseInt(el('seed').value, 10), humanDeck: el('deck-human').value, botDeck: el('deck-bot').value, replay: text }));
    });
    el('resume-save').addEventListener('click', () => {
      try {
        const raw = storage?.getItem(AUTOSAVE_KEY);
        if (!raw) { showNotice('Brak autosave do wznowienia.'); return; }
        resumeFromSaved(raw);
      } catch {
        showNotice('Nie udało się odczytać autosave.');
      }
    });
    refreshResumePanel();
    // M197/A5: sekcja „Biblioteka — podgląd topu (syntetyczny)" usunięta.
    // M262: inspektor stref usunięty — cmentarze i wygnanie widać na stole.
    // M198/B: zamknięcie komunikatu (guzik „Rozumiem" i ✕).
    el('notice-ok')?.addEventListener('click', () => hideModal('notice'));
    el('notice-close')?.addEventListener('click', () => hideModal('notice'));
    el('card-preview-close').addEventListener('click', () => hideModal('card-preview'));
    el('context-menu-close').addEventListener('click', () => hideModal('context-menu'));
    el('choice-request-close').addEventListener('click', () => hideModal('choice-request'));
    // B (2026-10-27c): ✕ w kreatorze PODRZĘDNYM wraca do nadrzędnego — gracz
    // nie traci wstrzymanego czaru, tylko rezygnuje z tego źródła many.
    el('mana-wizard-close').addEventListener('click', () => returnToParentManaWizard());
    // Pełny ekran karty (M18 + poprawka dotyku 2026-08-03): zamyka ten sam
    // gest, który otworzył — tapnięcie/dwuklik w DOWOLNYM miejscu warstwy
    // (także na samej karcie), nie tylko ✕ czy tło. Dotyk przechodzi przez
    // okno double-tapa (gestures.js), a kliknięcie tuż po otwarciu („odprysk"
    // gestu otwierającego) jest ignorowane.
    const fullscreenClose = el('card-fullscreen-close');
    if (fullscreenClose) fullscreenClose.addEventListener('click', closeCardFullscreen);
    if (els.cardFullscreen) {
      // Karuzela kart strefy: swipe w lewo = kolejna, w prawo = poprzednia.
      // Rejestrowana PRZED warstwą tapów — jej timestamp (fullscreenSwipedAt)
      // jest już świeży, gdy warstwa tapów obrabia ten sam touchend, więc
      // szybkie kolejne swipe'y nie są mylone z double-tapem (nie zamykają).
      installSwipeGesture(els.cardFullscreen, {
        onSwipeLeft: () => cycleFullscreenCard(1),
        onSwipeRight: () => cycleFullscreenCard(-1),
      });
      installTapGesture(els.cardFullscreen, {
        onTap: closeCardFullscreen,
        onDoubleTap: closeCardFullscreen,
        // „Odprysk" gestu otwierającego (350 ms) oraz syntetyczny click po
        // swipe'u (800 ms) nie zamykają pełnego ekranu.
        ignoreClick: () => (Date.now() - fullscreenOpenedAt < 350)
          || (Date.now() - fullscreenSwipedAt < 800),
        // iOS: touchend powolnego DRUGIEGO tapnięcia (tuż po auto-otwarciu
        // warstwy przez pierwsze) bez tej bramki uzbrajał timer zamykania —
        // pełny ekran „mrugał" (otwierał się i zamykał po ~0,5 s).
        ignoreTouch: () => Date.now() - fullscreenSwipedAt < 150
          || Date.now() - fullscreenOpenedAt < 350,
      });
      // Desktop: strzałki w karuzeli (→ kolejna, ← poprzednia), Esc zamyka.
      if (typeof document.addEventListener === 'function') {
        document.addEventListener('keydown', (e) => {
          if (!els.cardFullscreen || els.cardFullscreen.className !== 'fullscreen active') return;
          if (e.key === 'ArrowRight') cycleFullscreenCard(1);
          else if (e.key === 'ArrowLeft') cycleFullscreenCard(-1);
          else if (e.key === 'Escape') closeCardFullscreen();
        });
      }
    }
    // M232: warstwa wysoko-graficzna — klik/tap w dowolnym miejscu zamyka
    // TYLKO tę warstwę i wraca do tego, co pod spodem. Bramka „odprysku\"
    // (350 ms), żeby gest, który ją otworzył (np. tapnięcie akcji rzutu),
    // nie zamknął jej natychmiast.
    if (els.artShowcase) {
      installTapGesture(els.artShowcase, {
        onTap: closeArtShowcase,
        onDoubleTap: closeArtShowcase,
        ignoreClick: () => Date.now() - artShowcaseOpenedAt < 350,
        ignoreTouch: () => Date.now() - artShowcaseOpenedAt < 350,
      });
      if (typeof document.addEventListener === 'function') {
        document.addEventListener('keydown', (e) => {
          if (els.artShowcase.className === 'art-showcase active' && e.key === 'Escape') closeArtShowcase();
        });
      }
    }
    // Modal ruchu bota: dwie drogi zamkniecia (decyzja wlasciciela 2026-08-08):
    //   • Rozumiem → stare zachowanie: wznowienie gry (auto-pass jedzie
    //     dalej przez closeBotMoveModalResume).
    //   • X (krzyzyk) → pauzuje auto-pass: zamyka modal BEZ wznawiania
    //     gry, awaitingBotAck zostaje true, gracz musi jawnie kliknac
    //     pass_priority (albo Rozumiem), zeby bot jechal dalej.
    //   • Klik w tlo modala = jak krzyzyk (zamknij, pauzuj), zeby gest
    //     zamkniecia mial jedna konsekwencje bez wzgledu na to, czy gracz
    //     trafil w tlo czy w X.
    const botMoveOk = el('bot-move-ok');
    // Undo: jeden klik = jeden krok wstecz (do początku poprzedniej tury).
    if (els.undoTurn) els.undoTurn.addEventListener('click', undoTurnClick);
    // Zgłoszenie właściciela 2026-11-25 (seed 79892, Tury 12/20): drugi
    // klik dwukliku albo „odprysk" gestu, który zamknął warstwę grafiki/
    // planszy, trafia w WŁAŚNIE otwarty modal pauzy — bez bramki klik w
    // „Rozumiem" uznawał pauzę granicy tury w tym samym geście, w którym
    // gracz dopiero CO zobaczył nagłówek (albo go nie zdążył zobaczyć), i
    // tura bota jechała dalej aż do pierwszego znaczącego zdarzenia.
    // Bramka identyczna jak dla tła modala (MODAL_OPEN_GUARD_MS).
    // `age >= 0`: po resecie mocka zegara (testy) Date potrafi cofnąć się
    // względem znacznika otwarcia — ujemny wiek nie jest „świeżością" i nie
    // może blokować świadomych kliknięć sterownika (w przeglądarce zegar
    // idzie do przodu, więc odprysk nadal łapie się w oknie 450 ms).
    const botMoveFreshOpen = () => {
      const age = Date.now() - (modalOpenedAt['bot-move'] ?? 0);
      return age >= 0 && age < MODAL_OPEN_GUARD_MS;
    };
    if (botMoveOk) botMoveOk.addEventListener('click', () => {
      if (botMoveFreshOpen()) return;
      closeBotMoveModalResume();
    });
    const botMoveClose = el('bot-move-close');
    // X też: odprysk miałby SCHOWAĆ świeżo otwarty nagłówek tury (pauza
    // zostaje, ale gracz nie widzi, na czym stanęła gra).
    if (botMoveClose) botMoveClose.addEventListener('click', () => {
      if (botMoveFreshOpen()) return;
      closeBotMoveModalPause();
    });
    // Wysuwany panel akcji: FAB otwiera, ✕ zamyka (auto-otwarcie w rerender).
    if (els.actionsFab) els.actionsFab.addEventListener('click', () => {
      if (els.actionsDrawer) els.actionsDrawer.className = 'drawer open';
    });
    if (els.actionsDrawerClose) els.actionsDrawerClose.addEventListener('click', () => {
      if (els.actionsDrawer) els.actionsDrawer.className = 'drawer';
    });
    // Klik w tlo warstwy (poza karta modala) zamyka ja; modal ruchu bota
    // PAUZUJE (closeBotMoveModalPause) — klik w tlo to gest „zamknij,
    // pauzuj", taki sam jak X. Wznowienie jest w „Rozumiem" (osobny handler).
    for (const modalId of ['card-preview', 'context-menu', 'choice-request', 'bot-move', 'mana-wizard']) {
      const modal = el(modalId);
      modal.addEventListener('click', (event) => {
        if (event.target !== modal) return;
        // Odprysk gestu otwierajacego (iOS double-tap) — patrz showModal.
        if (Date.now() - (modalOpenedAt[modalId] ?? 0) < MODAL_OPEN_GUARD_MS) return;
        if (modalId === 'bot-move') closeBotMoveModalPause();
        else if (modalId === 'mana-wizard') returnToParentManaWizard();
        else hideModal(modalId);
      });
    }
    const fileInput = el('replay-file');
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.addEventListener('load', () => { el('replay-out').value = String(reader.result ?? ''); });
      reader.readAsText(file);
    });
    resumeOrStart();
  } else {
    showNotice('Brak wstrzykniętych talii (REPO_DECKS) — strona działa tylko z testem silnika. Otwórz plik zbudowany przez tools/build.mjs.');
    for (const id of ['new-game', 'export-replay', 'import-replay']) el(id).disabled = true;
  }
}

runSelfTest();
applyBuildStamp();
bootstrapTable();

// Znalezisko A (2026-09-17c): stempel publikacji jest zapisany w artefakcie jako
// ISO (`datetime`), a widoczna data/godzina powstaje TUTAJ — w strefie
// czytelnika. Bez tego gracz w Warszawie widział czas maszyny budującej (UTC).
function applyBuildStamp() {
  const stamp = document.getElementById('build-stamp');
  const iso = stamp?.getAttribute('datetime');
  if (!stamp || !iso) return;
  const local = formatLocalTimestamp(iso);
  if (local) stamp.textContent = local;
}

// M203/C (uwaga właściciela 2026-08-25, druga próba): panel szybkich
// informacji (#turn-indicator) jest warstwą `position: fixed`, więc nie
// uczestniczy w przepływie dokumentu i nachodzi na pasek startu (ziarno,
// talie, „Rozpocznij partię"). Poprzednia próba dała SZTYWNY odstęp 46 px
// i nie wystarczyła — wysokość panelu zależy od treści i szerokości ekranu
// (ma `flex-wrap`, więc na wąskim ekranie łamie się do dwóch/trzech wierszy).
// Dlatego odstęp jest MIERZONY: tyle, ile panel faktycznie zajmuje, + zapas.
(function syncTurnIndicatorClearance() {
  // Ostrożnie: harness DOM w testach (`test/table-ui.test.js`) nie
  // udostępnia `querySelector`, a ten kod jest wyłącznie kosmetyczny —
  // brak któregoś elementu nie może wywracać modułu.
  if (typeof document?.getElementById !== 'function' || typeof document?.querySelector !== 'function') return;
  let indicator = null;
  let clearance = null;
  try {
    indicator = document.getElementById('turn-indicator');
    clearance = document.querySelector('.turn-indicator-clearance');
  } catch {
    return;
  }
  if (!indicator || !clearance) return;
  const sync = () => {
    const h = indicator.offsetHeight || 0;
    clearance.style.height = `${h > 0 ? h + 10 : 0}px`;
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(sync).observe(indicator);
  window.addEventListener('resize', sync);
  sync();
})();
