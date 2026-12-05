import { assertNoCombinationRows } from './no-combination-rows.js';
import { builtTargetSetCommand } from './target-set-commands.js';
import { blockingRequirementCount } from '../engine/permanents.js';
import { choiceResponse } from '../protocol/types.js';
import { installPressActivation } from './gestures.js';
import { renderPickerCancel, renderPickerChipList, renderPickerRow, renderPickerSection } from './picker.js';
import { OPTION_IGNORABLE_TYPES, polishPluralCount } from './render.js';
import { commandOptionKey, faceDownLabel } from './session.js';
import { commandForCrewSelection, crewSelectionPower, commandForDiscardSelection, commandForEpicDiscardSelection, commandForSelection, commandForMulliganSelection, commandForMulliganBottomSelection, commandForXSelection, commandForSacrificeSelection, ALT_PAY_ROW_ID, commandForTargetIdsSelection, commandForSingleTargetSelection, commandForCastWindowSelection, commandForButtonsSelection, commandForTapXSelection, commandForChooseOneOrBoth, commandForChooseModes, stunCandidatesFor, commandForTargetChoiceSelection, commandForPaymentChoiceSelection, commandForSacrificeChoiceSelection } from './multi-target.js';

function clearChoiceElement(element) {
  if (element) element.textContent = '';
}

function choiceNode(parent, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = String(text);
  parent?.appendChild(element);
  return element;
}

/**
 * Renderuje protokołowy ChoiceRequest w modalnym panelu UI.
 * `labelForOption` pozostaje po stronie stołu, bo tylko sesja zna nazwy kart
 * i polskie etykiety komend. Odpowiedź jest walidowana przez protocol/types.js.
 */
/** Polskie nazwy typów wyboru w nagłówku modala. */
const CHOICE_TYPE_LABELS = Object.freeze({
  scry: 'Scry',
  surveil: 'Surveil — karty do grobu i kolejność na wierzchu',
  clash: 'Clash — wierzch albo spód biblioteki',
  // Zgłoszenie „J. Undercity” (2026-11-07): fallback nazywa czynność po
  // polsku; realny tytuł (z pokojem i efektem) przychodzi z choiceGroupTitle
  // jako introLabel — to mapa awaryjna, gdy go zabraknie.
  'room-target': 'Wybór celu — pokój lochu Undercity',
  sacrifice: 'Poświęć stwora (własnego wyboru)',
  phyrexian: 'Płatność phyrexian many ({W/P}: mana albo 2 życia)',
  target: 'Cel',
  value: 'Wartość X',
  command: 'Działanie',
});

/**
 * M201/C2 (zgłoszenie właściciela, Dreams of Steel and Oil): „karty możliwe
 * do wybrania w modalu powinny być klikalne (img na całą stronę), bo mogę ich
 * nie znać”. Opcja, która wskazuje KARTĘ, dostaje przycisk lupy otwierający
 * pełny ekran — dokładnie ten sam, co przy scry/surveil. Rozpoznanie karty
 * jest generyczne (`cardIdOfOption` dostarcza wywołujący, bo tylko on ma
 * pełny stan sesji), więc działa dla każdej rodziny decyzji.
 */
/**
 * M202/B (uwaga właściciela 2026-08-24): karta, którą podgląda lupa przy opcji
 * decyzji.
 *
 * Zgłoszenie: „Przycisk «Podejrzyj kartę» podgląda kartę używającą zdolności,
 * a nie kartę celu zdolności — przy Ghost Warden i 4 celach mogę 4 razy
 * podejrzeć Ghost Warden”. Opcja wyboru CELU dotyczy celu, a karta używająca
 * zdolności jest i tak widoczna (ręka/stół). Dlatego identyfikatory CELU idą
 * przed `cardId`/`objectId` komendy; opcja bez celu (rzut czaru, rezygnacja)
 * nadal podgląda kartę, której dotyczy.
 *
 * `resolveCardId(id)` tłumaczy identyfikator (cardId albo objectId) na cardId
 * znany katalogowi i zwraca `null`, gdy to nie karta (np. cel-gracz) — dzięki
 * temu funkcja jest czysta i testowalna bez sesji (wstrzyknięcie, nie import).
 */
export function previewCardIdOfOption(option, resolveCardId, view = null) {
  if (!option || typeof option !== 'object' || typeof resolveCardId !== 'function') return null;
  // I (zgłoszenie właściciela 2026-11-07): „Podziemia — idź do: X” — trasa
  // wskazuje KARTĘ LOCHU Undercity: specjalną, spoza rejestru (jak Day/Night
  // czy Poison Counter), więc `resolveCardId` jej nie zna. Zwracamy pseudo-id
  // rozpoznawany przez warstwę stołu (main.js: hover info + pełny ekran) —
  // hover na nazwie ścieżki pokazuje ten sam druk, co panel Undercity.
  // Wcześnie, bo identyfikator nie przechodzi przez tłumacza kart.
  if (option.type === 'resolve_undercity_route') return 'undercity';
  // K (zgłoszenie właściciela 2026-11-07): kolejność zdolności — wybór dotyczy
  // ŹRÓDŁA zdolności (cmd.cardId), a nie jej celu; lupa pokazuje kartę, której
  // kolejność rozstrzygamy, zanim cele zaciemnią podgląd (polityka „cel przed
  // źródłem” służy czarom, nie układaniu stosu).
  if (option.type === 'resolve_trigger_order') {
    return typeof option.cardId === 'string' ? resolveCardId(option.cardId) : null;
  }
  const ordered = [
    // cele (zdolności, czary, decyzje wyboru celu)
    ...(Array.isArray(option.targets) ? option.targets : []),
    ...(Array.isArray(option.targetIds) ? option.targetIds : []),
    option.targetId, option.keepId, option.sacrificeTargetId, option.chosenCardId,
    option.exileTargetId, option.tapCreatureId,
    // A1/A2 (Final Parting): szukanie w bibliotece — pole `found` niesie
    // objectId wybranej karty; trafia do kolejki przed cardId/objectId, bo
    // to właśnie jest kartą, którą gracz wybiera w tym wizardzie.
    option.found,
    ...(Array.isArray(option.cardIds) ? option.cardIds : []),
    // dopiero potem karta, której dotyczy sama komenda
    option.cardId, option.objectId,
  ];
  for (const id of ordered) {
    if (typeof id !== 'string') continue;
    const cardId = resolveCardId(id);
    if (cardId) return cardId;
  }
  // H (zgłoszenie właściciela 2026-09-20, Guidestone Compass): są decyzje,
  // których KOMENDA nie niesie żadnej karty — „Explore: co z odsłoniętą
  // kartą?” ma dwa warianty (wierzch/grób) bez identyfikatora karty, bo
  // przedmiot decyzji siedzi w OCZEKUJĄCEJ decyzji. Bez tego gracz nie miał
  // jak zobaczyć karty, o której wybiera (musiał szukać jej w logu).
  // `view` jest opcjonalny — bez niego zachowanie jak dotąd.
  if (view && option.type === 'resolve_explore_choice') {
    const revealed = view.pendingExplore?.cardId;
    return typeof revealed === 'string' && revealed ? revealed : null;
  }
  // O (testy właściciela 2026-10-18, Release the Ants): Clash — wierzch albo spód
  // — komenda nie niesie karty, a odsłoniętą kartę decydenta ma widok decyzji
  // (`pendingClash.cards`, jawne: obie karty są odsłonięte). Ten sam wzorzec co H.
  if (view && option.type === 'resolve_clash_choice') {
    const revealed = view.pendingClash?.cards?.[option.playerId ?? view.playerId];
    return typeof revealed === 'string' && revealed ? revealed : null;
  }
  return null;
}

/**
 * O2 (uwaga właściciela 2026-10-18, Release the Ants): nagłówek modala clash
 * ma zaczynać się od nazwy KARTY, która wywołała clash — klikalnej, żeby ją
 * można było podejrzeć. Komenda `resolve_clash_choice` jej nie niesie, więc
 * źródło bierzemy z widoku decyzji (`pendingClash.sourceCardId`, jawne).
 * Zwraca cardId albo null (nie clash / brak źródła).
 */
export function clashSourceCardIdOf(request, view) {
  if (request?.options?.[0]?.type !== 'resolve_clash_choice') return null;
  const id = view?.pendingClash?.sourceCardId;
  return typeof id === 'string' && id ? id : null;
}

/**
 * M303/O2/A-7: JEDEN komponent klikalnej nazwy karty bez ikony (wcześniej
 * lepiony ręcznie w dwóch miejscach). Podgląd w opcji i w nagłówku clash
 * działa tak samo myszą i klawiaturą (natywny przycisk).
 * `stopPropagation`: podgląd to podgląd — klik nie zatwierdza wyboru
 * (rodzic może mieć własny `click` na wierszu przyciskowym).
 */
export function renderPeekButton(parent, { cardId, onOpen, onHover = null, onHoverEnd = null, label = null }) {
  // O2 (uwaga właściciela 2026-10-18): żadnych ikonek w modalach. Podgląd to
  // NAZWA karty — ten sam wzorzec co `picker-name` w kreatorach.
  // Zgłoszenie właściciela 2026-11-05: podgląd daje HOVER nad nazwą, nie klik.
  // Gdy wywołujący poda `onHover`, nazwa nie niesie klasy `log-card` ani
  // `dataset.cardId` (delegacja pełnego ekranu) i klik w nią nic nie otwiera;
  // `onOpen` zostaje wyłącznie ścieżką dotykową (brak kursora).
  // Natywny button jest fokusowalny; CSS usuwa wygląd przycisku, nie semantykę.
  const hoverable = typeof onHover === 'function';
  const peek = choiceNode(parent, 'button', hoverable
    ? 'choice-request-peek picker-name is-openable'
    : 'choice-request-peek picker-name is-openable log-card', label ?? 'Podgląd karty');
  peek.type = 'button';
  if (peek.dataset) {
    peek.dataset.previewCardId = String(cardId ?? '');
    if (!hoverable) peek.dataset.cardId = String(cardId ?? '');
  }
  if (hoverable) {
    peek.addEventListener('mouseenter', (event) => onHover(cardId, event));
    peek.addEventListener('mousemove', (event) => onHover(cardId, event));
    if (typeof onHoverEnd === 'function') {
      peek.addEventListener('mouseleave', () => onHoverEnd());
    }
  } else {
    peek.addEventListener('click', (event) => {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      onOpen?.(cardId);
    });
  }
  return peek;
}

/**
 * Siatka bezpieczeństwa dla modalnych wyborów. Po M302 każda grupa wyborów
 * z ≥2 opcjami idzie przez tryb przyciskowy wspólnego helpera (routing na
 * KOŃCU openChoiceRequest); ta funkcja rysuje już tylko grupy bez opcji
 * (np. wybór celu na pusty stos — jedyna legalna komenda, brak listy) oraz
 * wszystko, co przyszłe typy zgłoszeń przyniosą, zanim dostaną własny tryb.
 */
export function renderChoiceRequest(host, request, { labelForOption, onResponse, introLabel, ignoredOptionKeys = null, onToggleIgnoredOption = null, onOpenCard = null, onHoverCard = null, onHoverCardEnd = null, cardIdOfOption = null, cardNameOfOption = null }) {
  assertNoCombinationRows(request.options);
  clearChoiceElement(host);
  // introLabel (choiceGroupTitle) — opis wyboru jak w panelu akcji (uwaga A);
  // bez niego fallback na mapę typów.
  // M86: textContent body skleja bloki bez separatora („MulliganMulligan:").
  // Kończymy intro nową linią; każda opcja też zaczyna się od \n.
  choiceNode(host, 'div', 'choice-request-intro', `${introLabel ?? `Wybierz: ${CHOICE_TYPE_LABELS[request.type] ?? request.type}`}\n`);
  const options = choiceNode(host, 'div', 'choice-request-options');
  // Feature 2026-08-11 + M89 cd.: opcje z OPTION_IGNORABLE_TYPES dostają
  // ptaszek wyciszenia (nie przerywaj auto-passu). Dotychczas ptaszek
  // rysowany był wyłącznie w panelu akcji dla pojedynczych komend — dla
  // opcji wewnątrz wizarda wyboru (np. cast_spell z targets w modalnym
  // wyborze celu) ptaszek się nie pojawiał. Bez ptaszka Fake Your Own
  // Death (instant z wyborem celu) nie mógł być wyciszony i auto-pass
  // zatrzymywał się na nim, mimo że właściciel chciał go pominąć.
  // M180/Z4: JEDNA lista typów wyciszalnych (render.OPTION_IGNORABLE_TYPES)
  // dla panelu akcji I modala wyboru — w tym grupa Halo Foragera.
  const IGNORABLE_IN_CHOICE = new Set(OPTION_IGNORABLE_TYPES);
  for (const option of request.options) {
    const button = choiceNode(options, 'button', 'action choice-request-option');
    button.type = 'button';
    // M104 (oś 4 detektorów): klucz opcji dla sondy „oferta bez skutku\"
    // Żywego Testera — dokładnie tak jak przyciski panelu „Twoje działania\"
    // (render.js). Opcje modala to KOMENDY z legalCommands, więc mostek
    // window.__mtgDebug znajduje je po tym samym `commandOptionKey`. Bez
    // tego sonda widziała wyłącznie WARIANT PIERWSZY grupy (klucz z panelu),
    // a to w modalu zapadają decyzje o celu, trybie i wariancie kosztu.
    if (option && typeof option === 'object' && button.dataset) {
      button.dataset.optionKey = commandOptionKey(option);
    }
    // Etykiety opcji pochodzą z commandLabel i zawierają HTML (ikony many z
    // manaCostHtml; nazwy kart już escape'owane) — przez innerHTML, tak jak
    // przyciski panelu „Twoje działania". textContent pokazywał surowy
    // „<span class=\"ms-group\">…" (uwaga właściciela A2, 2026-08-10).
    if (labelForOption) button.innerHTML = `<span class="action-label">\n${labelForOption(option)}</span>`;
    else button.textContent = `\n${option}`;
    // Ptaszek wyciszenia (label z paddingiem) dla opcji ignorowalnych.
    // Identyczny kontrakt jak w render.js panelu akcji: klik w label
    // przełącza checkbox natywnie; stopPropagation chroni przycisk.
    if (onToggleIgnoredOption && IGNORABLE_IN_CHOICE.has(option.type)) {
      const key = commandOptionKey(option);
      // M292 (punkt 3 decyzji właściciela): ptaszek wyciszenia NIE jest wierszem
      // wyboru — siedzi WEWNĄTRZ przycisku opcji — więc bierze ze wspólnego
      // komponentu wyłącznie OBSŁUGĘ (label→input, `stopPropagation` chroniący
      // przycisk, tytuł, stan z modelu), a wygląd zostaje rodzinny
      // (`.action .action-ignore`). Dawniej ten sam układ był lepiony ręcznie
      // dwa razy: tu i w panelu akcji (`render.js`) — czyli dokładnie ten
      // równoległy sposób wizualizacji, o którego skasowaniu była prośba.
      renderPickerRow(button, {
        kind: 'checkbox',
        variant: 'inline',
        rowClassName: 'action-ignore',
        toggleClassName: 'action-ignore-input',
        label: null,
        title: 'Zaznacz: ta opcja nie przerywa auto-passu',
        checked: Boolean(ignoredOptionKeys && ignoredOptionKeys.has(key)),
        stopRowPropagation: true,
        onToggle: () => onToggleIgnoredOption(key),
      });
    }
    // UWAGA C2 (właściciel 2026-09-25f): ta sama bramka gestu co w panelu
    // akcji (L170 — moduł gesturów, nie CSS). Goły `click` wystarczał tylko
    // przy szczęśliwym targetowaniu: press z etykiety zwolniony nad ptaszkiem
    // daje click na wspólnym przodku (= ten przycisk), który omija
    // `stopPropagation` wiersza i odsyłałby odpowiedź (rzut czaru).
    // `installPressActivation` połyka taki click, przekazuje tap wyspie
    // (ptaszek się zaznacza), a zwykły press i klawiatura (`detail === 0`)
    // odpowiadają dokładnie raz — tak jak dotąd.
    installPressActivation(button, () => {
      onResponse?.(choiceResponse(request, option));
    });
    // M201/C2: podgląd karty przy opcji (osobny przycisk — klik w samą opcję
    // ma nadal ZATWIERDZAĆ wybór, a nie otwierać obrazek).
    const previewCardId = (onOpenCard || onHoverCard) && cardIdOfOption ? cardIdOfOption(option) : null;
    if (previewCardId) {
      renderPeekButton(options, {
        cardId: previewCardId, onOpen: onOpenCard,
        onHover: onHoverCard, onHoverEnd: onHoverCardEnd,
        label: cardNameOfOption?.(option) ?? null,
      });
    }
  }
  if (request.options.length === 0) {
    choiceNode(host, 'div', 'zone-empty', 'Brak dostępnych wariantów.');
  }
  return host;
}
// =============================================================================
// Sekwencyjny wizard scry/surveil (zgłoszenie właściciela 2026-08-06, pkt 4)
// =============================================================================

/**
 * Czy żądanie wyboru to komplet wariantów przeglądania kart dla TEGO gracza —
 * wtedy zamiast płaskiej listy albo wszystkich kombinacji pokazujemy wizard
 * krok po kroku. Bez zmiany protokołu: warstwa UI wysyła jedną pełną komendę
 * resolve_* dopiero na końcu kroków.
 */
export function lookWizardKindOf(request, view) {
  const options = request?.options ?? [];
  if (options.length === 0) return null;
  const type = options[0]?.type;
  if (!options.every((cmd) => cmd.type === type)) return null;
  // Index (APC): pojedyncza komenda resolve_index_choice (engine nie
  // enumeruje 5! permutacji) — wizard układa karty od góry (M65).
  if (type === 'resolve_index_choice') {
    const pending = view?.pendingIndex;
    if (!pending || pending.playerId !== view?.playerId || !Array.isArray(pending.cards) || pending.cards.length === 0) {
      return null;
    }
    return 'index';
  }
  // M260/A: decyzja „zaglądnąć?” musi zapaść PRZED pokazaniem kart, więc
  // zwykła lista opcji (z nazwami landów w etykietach) psuje „you may look”.
  // Wizard dostaje karty z pendingFertileThicket; `kind` nazywa CZYNNOŚĆ, nie
  // kartę (M293, ADR 0002).
  if (type === 'resolve_fertile_thicket') {
    const pending = view?.pendingFertileThicket;
    if (!pending || pending.playerId !== view?.playerId || !Array.isArray(pending.cards) || pending.cards.length === 0) {
      return null;
    }
    return 'peek-pick';
  }
  // Uwaga F właściciela (Impulse): wybór jednej karty jest dopiero pierwszym
  // krokiem. Gdy reszta idzie na spód „in any order”, lokalny wizard zbiera
  // kolejność po jednej karcie — legalCommands nadal zawiera tylko N wyborów
  // karty, nigdy N×(N-1)! permutacji. Wariant do grobu (Gurmag Drowner) nie
  // potrzebuje sortera i zostaje zwykłą listą.
  if (type === 'resolve_look_top_choice') {
    const pending = view?.pendingLookTopN;
    if (!pending || pending.playerId !== view?.playerId || pending.restTo !== 'library_bottom'
      || !Array.isArray(pending.cards) || pending.cards.length === 0) {
      return null;
    }
    return 'pick-one-rest-bottom';
  }
  if (type !== 'resolve_surveil' && type !== 'resolve_scry') return null;
  const pending = type === 'resolve_surveil' ? view?.pendingSurveil : view?.pendingScry;
  if (!pending || pending.playerId !== view?.playerId || !Array.isArray(pending.cards) || pending.cards.length === 0) {
    return null;
  }
  return type === 'resolve_surveil' ? 'surveil' : 'scry';
}

/**
 * M293 (decyzja właściciela z tury 14: „jeśli można te dwa ostatnie
 * sparametryzować i obsłużyć tym samym wizardem, powinniśmy to zrobić dla
 * czystości projektu — poza tym thicket-card brzmi bardzo blisko zabronionego
 * kodu pod nazwaną kartę").
 *
 * Przed tym commitem istniały DWA kreatory rysujące ten sam układ:
 * `renderLookWizard` (scry / surveil / „ułóż wierzch biblioteki") oraz kreator
 * „zajrzyj → weź jeden basic land → reszta na spód" (M260/A), nazwany od karty,
 * która mechanikę wprowadziła. Duplikat był mierzalny: budowniczy listy
 * obejrzanych kart 981 vs 868 znaków (różnił go jeden dopisek i jeden znacznik),
 * identyczne pięć linii przycisku „Zamknij", dwa osobne sortery kolejności i
 * DWIE niezależne implementacje polityki klucza sondy (M112/M136).
 *
 * Teraz: JEDEN silnik kroków, JEDEN rysownik chipa (`src/table/picker.js`,
 * kształt `chip`), JEDNA polityka klucza. Logika decyzji zostaje własna per
 * efekt — dokładnie tak, jak brzmiała prośba z tury 8: „logika musi być w
 * każdym typie efektu inna, ale wygląd może być taki sam (elastyczny helper)".
 *
 * `spec` (wszystkie pola opcjonalne poza `cards`/`payload`):
 *   cards                    [{ id, cardId, name }] w kolejności z widoku
 *   header(view)             stały nagłówek nad listą kart (np. „Scry 3 — …")
 *   gate {intro, lookLabel, declineLabel}   krok „czy w ogóle zaglądam?"
 *   flow 'decide'|'pick'|'order-only'       środek decyzji
 *   decide {toBad, toGood, current(card, view)}      decyzja per karta
 *   pick {intro, eligible:Set, labelFor, noneLabel?} wybór JEDNEJ karty; brak noneLabel = obowiązkowy
 *   order {intro, pool(view), ask(view, len), itemLabel(pos, name), chipsAfter}
 *   markOf(card, view) / badgeOf(card, view)         dopisek i znacznik chipa
 *   payload(view, list)      co dostaje onComplete ORAZ probeKeyFor
 *   onOpenCard / onCancel / onComplete / probeKeyFor
 *
 * Polityka klucza sondy jest jedna i policzalna: klik niesie
 * `dataset.optionKey` wtedy i tylko wtedy, gdy po nim nie ma już żadnego kroku,
 * czyli gracz zna całą komendę (M112/M136).
 */
function renderPeekWizard(host, spec) {
  const list = Array.isArray(spec.cards) ? spec.cards.slice() : [];
  const state = {
    marked: new Map(),   // id → 'off' | 'stay' (decyzja per karta)
    off: [],             // odłożone poza wierzch (cmentarz / spód)
    stay: [],            // zostające na wierzchu (kolejność z listy)
    chosenId: undefined, // flow 'pick': wybrana karta, null = żadna
    ordered: [],         // sorter: kolejność wskazana przez gracza
    graveOrdered: [],    // CR 404.3: kolejność wkładania do cmentarza
    index: 0,            // flow 'decide': której karty dotyczy krok
    looked: !spec.gate,  // gate: czy gracz już zajrzał
    skipped: false,
  };
  /** Kopia stanu — po to, żeby policzyć „co będzie PO tym kliknięciu". */
  const view = (over = {}) => ({
    marked: new Map(state.marked), off: [...state.off], stay: [...state.stay],
    chosenId: state.chosenId, ordered: [...state.ordered], graveOrdered: [...state.graveOrdered], index: state.index,
    looked: state.looked, skipped: state.skipped, ...over,
  });
  const orderPool = (v) => (spec.order ? spec.order.pool(v, list) : []);
  const orderAsked = (v) => Boolean(spec.order) && spec.order.ask(v, orderPool(v).length);
  // Kolejność kart odłożonych poza wierzch: cmentarz surveil (CR 404.3) albo
  // spód biblioteki scry (CR 701.22a „on the bottom … in any order”).
  const graveOrderAsked = (v) => Boolean(spec.offOrder) && v.off.length > 1;
  /**
   * Sortera nie pytamy, gdy nie wnosi nic (0 albo 1 karta — „in any order",
   * scry/surveil, CR 701.22/701.25): wtedy kolejność bierzemy z listy, tak jak robił to
   * wizard przed M148. Jedno miejsce, obie rodziny.
   */
  const finalView = (v) => {
    if (v.ordered.length > 0 || orderAsked(v)) return v;
    return { ...v, ordered: [...v.ordered, ...orderPool(v)] };
  };
  const payloadOf = (v) => spec.payload(v, list);
  const keyFor = (v) => (typeof spec.probeKeyFor === 'function' ? (spec.probeKeyFor(payloadOf(v)) ?? null) : null);
  const finish = (v) => spec.onComplete?.(payloadOf(finalView(v)));

  const emitChips = () => renderPickerChipList(host, {
    items: list.map((card) => ({
      id: card.id,
      cardId: card.cardId ?? null,
      name: card.name ?? '',
      badge: spec.badgeOf ? spec.badgeOf(card, state) : null,
      marks: spec.markOf ? [spec.markOf(card, state)].filter(Boolean) : [],
    })),
    listClassName: 'look-wizard-cards',
    rowClassName: 'look-wizard-card',
    // Tryb hover (mysz): nazwa bez haka `log-card` — podgląd daje najechanie.
    // Tryb dotykowy: `log-card` + `dataset.cardId` to delegacja pełnego ekranu
    // karty (main.js, M167/C) — klasy wolno dać tylko nazwie, która coś otwiera.
    nameClassName: (() => {
      const base = 'look-wizard-card-name';
      if (typeof spec.onHoverCard === 'function') return base;
      return typeof spec.onOpenCard === 'function' ? `${base} log-card` : '';
    })(),
    onOpenCard: typeof spec.onOpenCard === 'function' ? (cardId) => spec.onOpenCard(cardId) : null,
    onHoverCard: typeof spec.onHoverCard === 'function' ? (cardId, e) => spec.onHoverCard(cardId, e) : null,
    onHoverCardEnd: typeof spec.onHoverCardEnd === 'function' ? () => spec.onHoverCardEnd() : null,
  });

  /** Opcja kroku = jedno tapnięcie w całym wierszu (picker `kind:'button'`). */
  const emitOption = (options, { label, key = null, onClick }) => {
    const handle = renderPickerRow(options, {
      kind: 'button',
      label,
      rowClassName: 'action choice-request-option',
      onActivate: () => onClick(),
    });
    if (key && handle.row.dataset) handle.row.dataset.optionKey = key;
    return handle;
  };

  const renderCancel = () => renderPickerCancel(host, { onClick: () => spec.onCancel?.() });

  /**
   * Układ kroku: nagłówek+chipy i/lub tekst instrukcji (kolejność zadana przez
   * `introBeforeChips`), opcjonalna linia „która karta", opcje, „Zamknij".
   */
  const renderStep = ({ intro = null, introBeforeChips = true, chips = false, current = null, options = [] }) => {
    clearChoiceElement(host);
    const emitChipsBlock = () => {
      if (!chips) return;
      if (spec.header) choiceNode(host, 'div', 'choice-request-intro', `${spec.header(state)}\n`);
      emitChips();
    };
    const emitIntro = () => { if (intro != null) choiceNode(host, 'div', 'choice-request-intro', `${intro}\n`); };
    if (introBeforeChips) { emitIntro(); emitChipsBlock(); } else { emitChipsBlock(); emitIntro(); }
    if (current) choiceNode(host, 'div', 'look-wizard-current', current);
    const optionsEl = choiceNode(host, 'div', 'choice-request-options');
    for (const option of options) emitOption(optionsEl, option);
    renderCancel();
  };

  // ---- krok „czy zaglądam?" — tylko tam, gdzie samo spojrzenie jest decyzją ---
  const stepGate = () => renderStep({
    intro: spec.gate.intro,
    options: [
      { label: spec.gate.lookLabel, onClick: () => { state.looked = true; stepMain(); } },
      {
        // Rezygnacja domyka decyzję od razu — cała komenda jest znana (M112).
        label: spec.gate.declineLabel,
        key: keyFor(view({ skipped: true })),
        onClick: () => { state.skipped = true; finish(view({ skipped: true })); },
      },
    ],
  });

  /** Klucz dla decyzji per karta: tylko gdy to ostatnia karta i sorter nie zapyta. */
  const decideKey = (bucket, id) => {
    if (typeof spec.probeKeyFor !== 'function') return null;
    const next = view(bucket === 'off'
      ? { index: state.index + 1, off: [...state.off, id] }
      : { index: state.index + 1, stay: [...state.stay, id] });
    if (next.index < list.length || orderAsked(next) || graveOrderAsked(next)) return null;
    return keyFor(finalView(next));
  };

  // ---- krok: decyzja per karta (scry / surveil) ==============================
  const stepDecide = () => {
    const card = list[state.index];
    renderStep({
      chips: true,
      // M149 (uwaga B właściciela): komunikat enumeruje KONKRETNĄ kartę i jej
      // pozycję, zamiast brzmieć generycznie („Kolejna karta na wierzchu").
      current: spec.decide.current(card, state),
      options: [
        {
          label: spec.decide.toBad,
          key: decideKey('off', card.id),
          onClick: () => { state.marked.set(card.id, 'off'); state.off.push(card.id); stepAdvance(); },
        },
        {
          label: spec.decide.toGood,
          key: decideKey('stay', card.id),
          onClick: () => { state.marked.set(card.id, 'stay'); state.stay.push(card.id); stepAdvance(); },
        },
      ],
    });
  };

  /** Wybór karty domyka wizard tylko gdy sorter nie zapyta (0/1 karty do odłożenia). */
  const pickKey = (chosenId) => {
    if (typeof spec.probeKeyFor !== 'function') return null;
    const next = view({ chosenId, ordered: [] });
    return orderAsked(next) ? null : keyFor(finalView(next));
  };

  // ---- krok: wybór JEDNEJ karty spośród oznaczonych (basic landy) ============
  const stepPick = () => renderStep({
    intro: spec.pick.intro(state, list),
    chips: true,
    options: [
      ...list.filter((card) => spec.pick.eligible.has(card.id)).map((card) => ({
        label: spec.pick.labelFor(card),
        key: pickKey(card.id),
        onClick: () => { state.chosenId = card.id; state.ordered = []; stepOrderOrFinish(); },
      })),
      // Nie każda rodzina mówi „you may”. Fertile Thicket ma legalne „bez
      // landa”, natomiast Impulse/Clone Shell wymagają wybrania dokładnie jednej
      // karty. Brak etykiety oznacza brak pozornej opcji odmowy.
      ...(spec.pick.noneLabel == null ? [] : [{
        label: spec.pick.noneLabel,
        key: pickKey(null),
        onClick: () => { state.chosenId = null; state.ordered = []; stepOrderOrFinish(); },
      }]),
    ],
  });

  // ---- krok: sorter kolejności (identyczny układ dla obu rodzin) =============
  const stepOrder = () => {
    const pool = orderPool(state);
    const remaining = pool.filter((id) => !state.ordered.includes(id));
    renderStep({
      intro: spec.order.intro(state, list),
      introBeforeChips: Boolean(spec.order.chipsAfter),
      chips: true,
      options: remaining.map((id) => {
        const card = list.find((c) => c.id === id);
        const pos = state.ordered.length + 1;
        return {
          label: spec.order.itemLabel(pos, card?.name ?? id),
          // To kliknięcie kończy sorter, gdy do pełnej permutacji brakuje jednej.
          key: pos === pool.length && !graveOrderAsked(state) ? keyFor(finalView(view({ ordered: [...state.ordered, id] }))) : null,
          onClick: () => {
            state.ordered.push(id);
            if (state.ordered.length === pool.length) stepGraveOrFinish();
            else stepOrder();
          },
        };
      }),
    });
  };

  // Karty surveil trafiają jednocześnie do cmentarza; CR 404.3 daje
  // właścicielowi wybór ich kolejności. Od spodu do wierzchu dokładania.
  // Scry: spód biblioteki „in any order” (CR 701.22a) — ten sam krok.
  const stepGraveOrder = () => {
    const remaining = state.off.filter(id => !state.graveOrdered.includes(id));
    renderStep({
      intro: spec.offOrder.intro,
      chips: true,
      options: remaining.map(id => {
        const card = list.find(c => c.id === id);
        const pos = state.graveOrdered.length + 1;
        return {
          label: spec.offOrder.itemLabel(pos, card?.name ?? id),
          key: pos === state.off.length ? keyFor(finalView(view({ graveOrdered: [...state.graveOrdered, id] }))) : null,
          onClick: () => {
            state.graveOrdered.push(id);
            if (state.graveOrdered.length === state.off.length) finish(view());
            else stepGraveOrder();
          },
        };
      }),
    });
  };
  const stepGraveOrFinish = () => graveOrderAsked(state) ? stepGraveOrder() : finish(view());
  const stepOrderOrFinish = () => (orderAsked(state) ? stepOrder() : stepGraveOrFinish());
  const stepAdvance = () => {
    if (state.index + 1 < list.length) {
      state.index += 1;
      stepDecide();
      return;
    }
    stepOrderOrFinish();
  };
  const stepMain = () => (spec.flow === 'decide' ? stepDecide()
    : spec.flow === 'pick' ? stepPick() : stepOrderOrFinish());

  clearChoiceElement(host);
  if (list.length === 0 && spec.flow !== 'order-only') {
    // Brak kart = brak decyzji; wariant „ułożę wierzch" renderuje się nawet z
    // pustą listą, bo jego krokiem jest kolejność, a nie wybór z listy.
    choiceNode(host, 'div', 'zone-empty', 'Brak kart do decyzji.');
    return host;
  }
  if (spec.gate && !state.looked) {
    stepGate();
    return host;
  }
  stepMain();
  return host;
}

// -----------------------------------------------------------------------------
// Dwa publiczne wejścia: tablica parametrów, nie dwa rysowniki.
// -----------------------------------------------------------------------------

/** Etykiety kroków kreatora „obejrzyj i zdecyduj" — jedno miejsce, trzy tryby. */
const LOOK_WIZARD_LABELS = {
  surveil: {
    intro: (n) => `Surveil ${n} — obejrzane karty:`,
    toBad: 'Na cmentarz', toGood: 'Na wierzch biblioteki', badMark: '→ cmentarz', goodMark: '→ wierzch',
  },
  scry: {
    intro: (n) => `Scry ${n} — obejrzane karty:`,
    toBad: 'Na spód biblioteki', toGood: 'Zostaw na wierzchu', badMark: '→ spód', goodMark: '→ wierzch',
  },
  index: {
    intro: (n) => `Wierzch biblioteki — ${n} ${polishPluralCount(n, 'karta', 'karty', 'kart')} (ułóż w dowolnej kolejności):`,
    toBad: '', toGood: '', badMark: '', goodMark: '',
  },
};

/**
 * Wizard decyzji scry/surveil: najpierw PEŁNA LISTA przeglądniętych kart
 * (zgłoszenie: „piszesz jakie karty wyciągnęło Surveil"), potem JEDNA decyzja
 * na kartę po kolei (grób/wierzch albo spód/wierzch) — NIE lista wszystkich
 * kombinacji. Scry i surveil z ≥2 kartami zostającymi na wierzchu mają jeszcze
 * krok kolejności (klikane od góry, M148). Po ostatnim kroku onComplete:
 * surveil → { millIds, topOrder }, scry → { bottomIds, topOrder },
 * index → { order }.
 */
export function renderLookWizard(host, { kind, cards, onComplete, onCancel, probeKeyFor = null, onOpenCard = null, onHoverCard = null, onHoverCardEnd = null }) {
  const labels = LOOK_WIZARD_LABELS[kind] ?? LOOK_WIZARD_LABELS.scry;
  const list = Array.isArray(cards) ? cards.slice() : [];
  return renderPeekWizard(host, {
    cards: list,
    flow: kind === 'index' ? 'order-only' : 'decide',
    offOrder: kind === 'surveil' ? {
      intro: 'Ułóż karty na cmentarzu — wybieraj od najniższej do najwyższej:',
      itemLabel: (pos, name) => `${pos}. na cmentarzu: ${name}`,
    } : kind === 'scry' ? {
      intro: 'Ułóż karty na spodzie biblioteki — od najbliższej reszty biblioteki do samego spodu:',
      itemLabel: (pos, name) => `${pos}. na spodzie: ${name}`,
    } : null,
    decide: kind === 'index' ? null : {
      toBad: labels.toBad,
      toGood: labels.toGood,
      current: (card, v) => `Karta ${v.index + 1} z ${list.length}: ${card.name}`,
    },
    // M148: „reszta na wierzchu in any order" — przy ≥2 pytamy o kolejność.
    // `index` nie ma decyzji „czy zostaje": pytamy zawsze, bo przedmiotem wyboru
    // jest sama kolejność (też przy jednej karcie — tak było od M65).
    order: {
      intro: () => (kind === 'index'
        ? 'Ustaw nową kolejność od góry — wybieraj karty po kolei:'
        : 'Wybierz w kolejności od najwyższej do najniższej na szczycie biblioteki:'),
      // `index` nie ma decyzji, więc `stay` jest puste — basenem jest cała
      // lista. Przy `decide` basenem jest TYLKO to, co zostało na wierzchu
      // (inaczy sorter pyta o karty odłożone na spód, a M112 gubi klucz).
      pool: (v) => (kind === 'index' ? list.map((c) => c.id) : v.stay),
      ask: (v, len) => (kind === 'index' ? true : len >= 2),
      itemLabel: (pos, name) => `${pos}. na wierzchu: ${name}`,
      chipsAfter: false,
    },
    markOf: (card, v) => {
      const mark = v.marked.get(card.id);
      return mark === 'off' ? ` ${labels.badMark}` : mark === 'stay' ? ` ${labels.goodMark}` : '';
    },
    header: () => labels.intro(list.length),
    payload: (v) => {
      const topOrder = v.ordered.length > 0 ? [...v.ordered] : [...v.stay];
      if (kind === 'index') return { order: topOrder };
      if (kind === 'surveil') return { millIds: v.graveOrdered.length ? [...v.graveOrdered] : [...v.off], topOrder };
      return { bottomIds: v.graveOrdered.length ? [...v.graveOrdered] : [...v.off], topOrder };
    },
    onOpenCard,
    onHoverCard,
    onHoverCardEnd,
    onCancel,
    onComplete,
    probeKeyFor,
  });
}

/**
 * M293 (wcześniej M260/A): decyzja „zajrzyj na wierzch biblioteki → weź JEDEN
 * basic land albo żaden → resztę odłóż na spód w dowolnej kolejności".
 * Zgłoszenia A1/A2/A3 dotyczyły karty, która tę mechanikę wprowadziła, ale
 * nazwy karty w kodzie nie ma i być nie może (ADR 0002 — UI nie rozpoznaje kart
 * po imieniu; stąd dawniejsza nazwa funkcji i klasa `.thicket-*` znikają, a
 * zostaje nazwa po CZYNNOŚCI).
 *
 * Trzy kroki, dokładnie jak w oryginale z M260:
 *  1. „Zajrzyj?" — decyduje O PATRZENIU, zanim UI pokaże JAKĄKOLWIEK nazwę
 *     karty (inaczej rezygnacja jest pozorna: gracz i tak widział karty w
 *     etykietach opcji).
 *  2. Po zajrzeniu — pełna lista obejrzanych kart (klikalne nazwy) + przycisk
 *     „… na wierzch biblioteki" dla KAŻDEGO basic landa (spoza listy nic nie
 *     jest do wzięcia — A2) + „Bez basic landa".
 *  3. Sorter kolejności spodu — klikane od najbliższej wierzchu, ten sam układ
 *     co krok kolejności wierzchu w scry/surveil (A3; silnik waliduje permutację).
 *
 * onComplete: { skip: true } | { chosenCardId, bottomOrder } — `chosenCardId`
 * może być null („bez landa"), wtedy `bottomOrder` to cała obejrzana lista.
 */
export function renderPeekPickOrderWizard(host, {
  cards, basicLandIds = [], sourceName = null, onComplete, onCancel, onOpenCard = null, onHoverCard = null, onHoverCardEnd = null, probeKeyFor = null,
} = {}) {
  const list = Array.isArray(cards) ? cards.slice() : [];
  const basic = new Set(basicLandIds);
  const nameOf = (id) => list.find((c) => c.id === id)?.name ?? 'Wybrany land';
  return renderPeekWizard(host, {
    cards: list,
    flow: 'pick',
    // M201/F: nazwa karty przychodzi z DANYCH (sourceName ← karta źródłowa
    // decyzji); fallback opisuje czynność, nie kartę.
    gate: {
      intro: `${sourceName ?? 'Zajrzenie w wierzch biblioteki'} — możesz zajrzeć w ${list.length} ${polishPluralCount(list.length, 'kartę', 'karty', 'kart')} z wierzchu biblioteki.`,
      lookLabel: 'Zajrzyj (obejrzyj karty)',
      declineLabel: 'Zrezygnuj — nie zaglądam',
    },
    pick: {
      intro: () => 'Obejrzane karty (wybierz basic land na wierzch):',
      eligible: basic,
      labelFor: (card) => `${card.name} na wierzch biblioteki`,
      noneLabel: 'Bez basic landa — wszystko na spód',
    },
    order: {
      intro: (v) => (v.chosenId != null
        ? `${nameOf(v.chosenId)} na wierzch biblioteki. Odłóż pozostałe na spód — wybieraj po kolei (pierwsza wybrana będzie najbliżej wierzchu):`
        : 'Odłóż obejrzane karty na spód — wybieraj po kolei (pierwsza wybrana będzie najbliżej wierzchu):'),
      pool: (v) => list.map((c) => c.id).filter((id) => id !== v.chosenId),
      ask: (v, len) => len >= 2,
      itemLabel: (pos, name) => `${pos}. na spód: ${name}`,
      chipsAfter: true,
    },
    badgeOf: (card) => (basic.has(card.id) ? ' · basic land' : ''),
    markOf: (card, v) => (v.chosenId === card.id
      ? ' → wierzch'
      : v.ordered.includes(card.id) ? ` → spód (${v.ordered.indexOf(card.id) + 1}.)` : ''),
    payload: (v) => (v.skipped
      ? { skip: true }
      : { chosenCardId: v.chosenId ?? null, bottomOrder: [...v.ordered] }),
    header: null,
    onOpenCard,
    onHoverCard,
    onHoverCardEnd,
    onCancel,
    onComplete,
    probeKeyFor,
  });
}

/**
 * Uwaga F właściciela (Impulse): obowiązkowo wybierz jedną z obejrzanych kart,
 * a pozostałe ułóż na spodzie po jednej — OD SAMEGO DNA. To cienki adapter
 * tego samego `renderPeekWizard`, nie drugi rysownik i nie lista permutacji.
 *
 * Kontrakt engine ma `bottomOrder` w kierunku od najbliższej wierzchu do dna,
 * bo tablica biblioteki ma wierzch na początku. UI celowo zbiera odwrotnie:
 * pierwszy klik oznacza samo dno, dlatego payload odwraca `ordered`.
 *
 * `pickTo` parametryzuje wariant rodziny: zwykle wybrana karta idzie do ręki,
 * Clone Shell wygania ją zakrytą i linkuje ze źródłem. Żadnych nazw/cardId.
 */
export function renderPickOneRestBottomWizard(host, {
  cards, pickTo = 'hand', sourceName = null, onComplete, onCancel,
  onOpenCard = null, onHoverCard = null, onHoverCardEnd = null, probeKeyFor = null,
} = {}) {
  const list = Array.isArray(cards) ? cards.slice() : [];
  const allIds = new Set(list.map((card) => card.id));
  const exileFaceDown = pickTo === 'exile_face_down_linked';
  const pickedName = (id) => list.find((card) => card.id === id)?.name ?? 'Wybrana karta';
  const sourcePrefix = sourceName ? `${sourceName} — ` : '';
  return renderPeekWizard(host, {
    cards: list,
    flow: 'pick',
    pick: {
      intro: () => exileFaceDown
        ? `${sourcePrefix}obejrzane karty (wybierz jedną, którą wygnasz zakrytą):`
        : `${sourcePrefix}obejrzane karty (wybierz jedną do ręki):`,
      eligible: allIds,
      labelFor: (card) => exileFaceDown
        ? `${card.name} — wygnaj zakrytą`
        : `${card.name} do ręki`,
      // Oba warianty mówią „one” bez „may” — brak opcji odmowy.
      noneLabel: null,
    },
    order: {
      intro: (v) => `${pickedName(v.chosenId)} ${exileFaceDown ? 'wygnana zakryta' : 'do ręki'}. `
        + 'Odłóż pozostałe na spód — wybieraj od samego dołu '
        + '(pierwsza wybrana karta będzie na samym dole):',
      pool: (v) => list.map((card) => card.id).filter((id) => id !== v.chosenId),
      ask: (v, len) => len >= 2,
      itemLabel: (pos, name) => `${pos}. od dołu: ${name}`,
      chipsAfter: true,
    },
    markOf: (card, v) => {
      if (v.chosenId === card.id) return exileFaceDown ? ' → wygnanie (zakryta)' : ' → ręka';
      const bottomIndex = v.ordered.indexOf(card.id);
      return bottomIndex >= 0 ? ` → spód (${bottomIndex + 1}. od dołu)` : '';
    },
    payload: (v) => ({
      cardId: v.chosenId,
      bottomOrder: [...v.ordered].reverse(),
    }),
    header: null,
    onOpenCard,
    onHoverCard,
    onHoverCardEnd,
    onCancel,
    onComplete,
    probeKeyFor,
  });
}

// =============================================================================
// M66 (B/R): wizardy walki — atakujący/blokujący (przełączniki, NIE kombinacje)
// oraz rozdzielanie obrażeń (steppery przy blokerach).
// =============================================================================

/** Pomocnik: nazwa obiektu z widoku (battlefield/hand) albo id. */
function objectName(view, session, id) {
  const zones = [view.zones.battlefield, view.zones.hand, view.zones.stack, view.zones.graveyard, view.zones.library];
  for (const zone of zones) {
    const object = (zone ?? []).find((o) => o.id === id);
    if (object) {
      // Face-down (morph/megamorph, CR 708.2): tożsamość ukryta — „Morph"
      // zamiast „?" (audyt żywym testerem M73c; pisownia M127 z jednego źródła).
      // M319/NA1: WŁASNY cloak to mechanika CLOAK — „Nazwa (Cloak N)"
      // (cloakFaceDownName), nie gołe „Morph", które kłamało o ward {2}
      // i nie odróżniało kilku zakrytych kart tej samej nazwy.
      // M326 (audyt PR #102, F6): jedno źródło brzmienia (session.faceDownLabel)
      // — przyczynę zakrycia zna od teraz KAŻDY gracz (CR 708.6), a nie tylko
      // kontroler przez `cloakReady`; przeciwnik dalej nie widzi card_ID
      // (FoW, CR 708.2a), więc dostaje „Cloak 1" zamiast kłamiącego „Morph".
      if (object.faceDown) return faceDownLabel(object, session.nameOf);
      // Numeracja kopii nazw (zlecenie właściciela 2026-09-16): duplikaty
      // nazwy u jednego gracza dostają „ #N" — ordynał z sesji (jedno źródło
      // z nameOfObject), baza po widoku; stuby bez nameOrdinalSuffix nie
      // numerują (L41).
      const copyOrdinal = object.zone === 'battlefield' && !object.copyNumber
        && session.nameOrdinalSuffix ? session.nameOrdinalSuffix(id) : '';
      // A1/A2 + M155: tokeny niosą JAWNĄ nazwę w polu `name` w playerView
      // (cardId typu token_servo nie istnieje w katalogu kart — nameOf zwracałby
      // surowe id, co psuje etykiety w wizardach przydziału obrażeń i celu).
      // Tak samo w nameOfObject w session.js (M155) — tu powtarzamy tę samą
      // regułę, bo wizard damage/celny szuka najpierw w widoku.
      if (object.isToken && object.name) return object.name + copyOrdinal;
      // Karty w library przeciwnika nie mają cardId w widoku (FoW) – pomiń
      // i szukaj dalej (pendingSearchChoice.cards ma pełne dane dla decydenta).
      if (object.cardId) return session.nameOf(object.cardId) + copyOrdinal;
    }
  }
  // A1 (Final Parting): szukanie w bibliotece ujawnia karty TYLKO decydentowi
  // w `pendingSearchChoice.cards` (biblioteka w view.zones.library jest ukryta
  // nawet dla właściciela — patrzyliśmy na strefę, ale karty wyboru siedzą
  // w pendingu, analogicznie do Manifest Dread / Scry).
  const searchCards = view?.pendingSearchChoice?.cards;
  if (Array.isArray(searchCards)) {
    const card = searchCards.find((c) => c.id === id);
    if (card?.cardId) return session.nameOf(card.cardId);
  }
  return session.nameOfObject ? session.nameOfObject(id) : String(id);
}

/**
 * E1 (zgłoszenie właściciela 2026-09-19b, Inferno Titan): „modal podziału
 * obrażeń nie mówi, KTO kontroluje kandydatów”. Lista celów miesza stwory
 * obu graczy (i to nie jest szum — rozdzielenie 3 obrażeń między własnego
 * stwora a cudzego to różne plany gry), a sama nazwa tego nie rozstrzyga,
 * gdy obie strony mają ten sam stwór (np. dwie kopie tego samego elka).
 *
 * Zwraca dopisek kontrolera dla celu-permanentu wg widoku DECYDENTA
 * (`view.playerId`): „Twój” / „Nieprzyjaciela”. Celem gracza (id w
 * `view.players`) zajmuje się wołający — tam nazwę gracza niesie widok.
 * Bez wpisu w widoku (np. cel spoza stref widocznych) — brak dopisku, nie
 * zgadywanie (L41).
 */
function controllerSuffix(view, id) {
  const zones = [view?.zones?.battlefield, view?.zones?.hand, view?.zones?.stack,
    view?.zones?.graveyard, view?.zones?.library];
  for (const zone of zones) {
    const object = (zone ?? []).find((o) => o.id === id);
    if (object?.controllerId) {
      // Bez znanego decydenta (widok bez `playerId` — np. stub w teście albo
      // stara ścieżka) NIE zgadujemy strony (L41): brak dopisku jest uczciwszy
      // niż „Nieprzyjaciela” nad własnym stworem.
      if (view?.playerId == null) return null;
      return object.controllerId === view.playerId ? 'Twój' : 'Nieprzyjaciela';
    }
  }
  return null;
}

/** Uwaga C (2026-08-11): „(atak, obrona)" stwora w wizardzie walki — żywe
 * P/T z widoku (jak na kaflu). Puste, gdy brak P/T (nie-stwór). */
function creaturePT(view, id) {
  for (const zone of [view.zones.battlefield, view.zones.hand, view.zones.stack, view.zones.graveyard, view.zones.library]) {
    const object = (zone ?? []).find((o) => o.id === id);
    if (object && object.power != null && object.toughness != null) {
      return ` (${object.power}/${object.toughness})`;
    }
  }
  return '';
}

/** Czy stwór ma statyczną zdolność (np. cantAttackAlone) wg widoku. */
function viewCreatureHasStatic(view, id, field) {
  const object = (view.zones.battlefield ?? []).find((o) => o.id === id);
  // M186/Z1: widok niesie flagę JAWNIE (entry.cantAttackAlone/cantBlockAlone)
  // — wcześniej czytaliśmy entry.abilities, których playerView nie wysyła
  // (martwa walidacja); fallback po abilities zostaje dla starych widoków.
  return Boolean(object && (object[field] === true
    || (object.abilities ?? []).some((a) => a.type === 'static' && a[field] === true)));
}

/**
 * Wizard deklaracji ataku/bloków: zamiast listy WSZYSTKICH kombinacji
 * (2^n atakujących, iloczyn przy blokach) — przełącznik tak/nie przy każdym
 * zdolnym stworze + „Zatwierdź". Finalną komendę buduje się z zaznaczonych.
 */
export function renderCombatWizard(host, { kind, view, session, options, blockCandidates = null, combatDeclaration = null, onComplete, onCancel, onOpenCard, onHoverCard = null, onHoverCardEnd = null }) {
  clearChoiceElement(host);
  const isAttackers = kind === 'attackers';
  // G, etap 1: deskryptor problemu z widoku (kandydaci/wymuszeni/pula) jest
  // źródłem wierszy kreatora; `options` niesie już tylko ziarna startowe.
  // Bez deskryptora (stare wywołania/testy) wraca wywodzenie z sumy ofert.
  const declaration = combatDeclaration?.role === (isAttackers ? 'attackers' : 'blockers')
    ? combatDeclaration : null;
  const effectiveBlockCandidates = declaration?.pool ?? blockCandidates;
  // Unikalni kandydaci: deskryptor, a w fallbacku suma id z oferowanych wariantów.
  const candidateIds = [];
  const seenIds = new Set();
  const pushId = (id) => { if (!seenIds.has(id)) { seenIds.add(id); candidateIds.push(id); } };
  if (isAttackers) {
    if (declaration) for (const id of declaration.candidateIds ?? []) pushId(id);
    else for (const cmd of options) for (const id of cmd.attackerIds ?? []) pushId(id);
  } else {
    for (const cmd of options) {
      for (const [attackerId, blockerIds] of Object.entries(cmd.assignments ?? {})) {
        pushId(attackerId);
        for (const id of blockerIds) pushId(id);
      }
    }
    // E6 (2026-09-20c): pula kandydatów z widoku jest liczona wprost z reguł;
    // historycznie menu było ograniczone capem i pary bez wiersza były
    // nieosiągalne (CR 509.1a). Po zgłoszeniu F/G (2026-11-05) pula jest bez
    // limitu i zostaje bezpośrednim źródłem wierszy wizarda (wiersze dla każdej
    // legalnej pary), a dowolny wariant składa
    // kreator — walidacja silnika jest i tak niezależna.
    for (const [attackerId, blockerIds] of Object.entries(effectiveBlockCandidates ?? {})) {
      pushId(attackerId);
      for (const id of blockerIds ?? []) pushId(id);
    }
  }
  // Obowiązkowi (goad / must-attack): obecni w KAŻDYM wariancie.
  const inEvery = (id) => options.every((cmd) => (isAttackers
    ? (cmd.attackerIds ?? []).includes(id)
    : Object.keys(cmd.assignments ?? {}).includes(id)));
  const mandatory = declaration && isAttackers
    ? new Set(declaration.mandatoryIds ?? [])
    : new Set(candidateIds.filter(inEvery));

  const selected = new Set(mandatory);
  const blockedBy = new Map(); // atakujący → wybrani blokerzy (dla bloków)
  const requirementCounts = new Map((view.zones.battlefield ?? []).map((o) => [o.id, blockingRequirementCount(o)]));
  const requirementTotal = (assignments) => [...new Set(Object.values(assignments ?? {}).flat())]
    .reduce((n, id) => n + (requirementCounts.get(id) ?? 0), 0);
  // Każda legalna oferta silnika osiąga maksimum (nie rekonstruujemy solvera w UI).
  const requiredCount = isAttackers ? 0 : Math.max(0, ...options.map((c) => requirementTotal(c.assignments)));
  const meetsRequirements = (assignments) => {
    if (requirementTotal(assignments) >= requiredCount) return true;
    const hint = choiceNode(host, 'div', 'zone-empty',
      `Ta deklaracja musi spełnić maksymalną możliwą liczbę wymogów blokowania (${requiredCount}).`);
    hint.className = 'zone-empty combat-wizard-error';
    return false;
  };
  if (!isAttackers) {
    // Domyślnie zaznaczamy „bez bloków".
    for (const [attackerId] of Object.entries(options[0]?.assignments ?? {})) blockedBy.set(attackerId, []);
  }

  const intro = isAttackers
    ? 'Wybierz atakujących (zaznacz stwory, które mają atakować):'
    : 'Wybierz blokujących (przełączniki przy każdym atakującym):';
  choiceNode(host, 'div', 'choice-request-intro', intro);
  const list = choiceNode(host, 'div', 'combat-wizard-list');

  // M288/A: wiersz buduje WSPÓLNY picker (picker.js) — ten sam co kreator
  // wielocelowy i kreator kosztu escape. Klasy `combat-wizard-*` zostają, więc
  // CSS z M129/C i testy dotyku (m129-*) nie widzą różnicy; zmieniło się tylko
  // to, że markup przestał być kopiowany w trzech miejscach.
  const renderRow = (id, checked, disabled, label, onChange) => renderPickerRow(list, {
    id,
    label,
    checked,
    disabled,
    rowClassName: 'combat-wizard-row',
    toggleClassName: 'combat-wizard-toggle',
    nameClassName: 'combat-wizard-name',
    onToggle: (on) => {
      onChange(on);
      // M112: po zmianie zaznaczenia klucz sondy musi opisywać NOWY wybór.
      if (typeof host.__refreshCombatProbeKey === 'function') host.__refreshCombatProbeKey();
    },
    // Podgląd nazwy stwora: hover (mysz) / tap = pełny ekran (dotyk) + P/T.
    onOpenCard: onOpenCard ?? undefined,
    onHoverCard: onHoverCard ?? undefined,
    onHoverCardEnd: onHoverCardEnd ?? undefined,
  }).row;

  const renderAttackerBlockers = (attackerId) => {
    const attackerLabel = objectName(view, session, attackerId) + creaturePT(view, attackerId);
    const wrapper = choiceNode(list, 'div', 'combat-wizard-attacker');
    choiceNode(wrapper, 'div', 'combat-wizard-sub', `${attackerLabel} — blokujący:`);
    const cand = [];
    const seen = new Set();
    for (const cmd of options) {
      for (const id of cmd.assignments?.[attackerId] ?? []) {
        if (!seen.has(id)) { seen.add(id); cand.push(id); }
      }
    }
    // E6: pula z widoku domyka kandydatów, których menu (cap) nie pokazało.
    for (const id of effectiveBlockCandidates?.[attackerId] ?? []) {
      if (!seen.has(id)) { seen.add(id); cand.push(id); }
    }
    const current = blockedBy.get(attackerId) ?? [];
    for (const blockerId of cand) {
      const label = objectName(view, session, blockerId) + creaturePT(view, blockerId);
      renderRow(blockerId, current.includes(blockerId), false, label, (checked) => {
        const listIds = (blockedBy.get(attackerId) ?? []).filter((id) => id !== blockerId);
        if (checked) listIds.push(blockerId);
        blockedBy.set(attackerId, listIds);
      });
    }
    return wrapper;
  };

  if (isAttackers) {
    for (const id of candidateIds) {
      const label = objectName(view, session, id) + creaturePT(view, id);
      renderRow(id, mandatory.has(id), mandatory.has(id), label, (checked) => {
        if (checked) selected.add(id); else selected.delete(id);
      });
    }
  } else {
    const attackerIds = [];
    const seen = new Set();
    for (const cmd of options) for (const id of Object.keys(cmd.assignments ?? {})) {
      if (!seen.has(id)) { seen.add(id); attackerIds.push(id); }
    }
    // E6: atakujący, dla którego cap wyciął WSZYSTKIE oferty bloku, i tak musi
    // mieć sekcję (pula może dla niego mieć kandydatów).
    for (const id of Object.keys(effectiveBlockCandidates ?? {})) {
      if (!seen.has(id)) { seen.add(id); attackerIds.push(id); }
    }
    for (const attackerId of attackerIds) renderAttackerBlockers(attackerId);
  }

  const actions = choiceNode(host, 'div', 'choice-request-options');
  const confirm = choiceNode(actions, 'button', 'action choice-request-option combat-wizard-confirm',
    isAttackers ? 'Zatwierdź atak' : 'Zatwierdź bloki');
  confirm.type = 'button';
  // M112 (oś „noop" Żywego Testera): wizard walki BUDUJE komendę z zaznaczeń,
  // więc przycisk zatwierdzenia nie miał `data-option-key` i sonda „oferta bez
  // skutku" w ogóle go nie widziała — cała walka była poza pomiarem. Klucz
  // liczymy z BIEŻĄCEGO wyboru i odświeżamy po każdym przełączniku, żeby
  // tester mógł zmierzyć dokładnie tę komendę, którą za chwilę wyśle.
  const pendingCombatCommand = () => (isAttackers
    ? { type: 'declare_attackers', playerId: view.playerId, attackerIds: candidateIds.filter((id) => selected.has(id)) }
    : {
      type: 'declare_blockers',
      playerId: view.playerId,
      assignments: Object.fromEntries([...blockedBy].map(([attackerId, ids]) => [attackerId, [...ids]])),
    });
  const refreshProbeKey = () => {
    if (!confirm.dataset) return;
    confirm.dataset.optionKey = commandOptionKey(pendingCombatCommand());
  };
  host.__refreshCombatProbeKey = refreshProbeKey;
  refreshProbeKey();
  confirm.addEventListener('click', () => {
    if (isAttackers) {
      const ids = candidateIds.filter((id) => selected.has(id));
      // „Can't attack alone" (Ember Beast): pojedynczy taki atakujący jest
      // nielegalny — nie wysyłamy, tylko podpowiadamy.
      const alone = ids.length === 1 && viewCreatureHasStatic(view, ids[0], 'cantAttackAlone');
      if (alone) {
        const hint = choiceNode(host, 'div', 'zone-empty', 'Ten stwór nie może atakować sam (can’t attack alone).');
        hint.className = 'zone-empty combat-wizard-error';
        return;
      }
      onComplete?.(pendingCombatCommand());
    } else {
      // F14 (audyt PR #131, L48 — oferta = walidacja): silnik odrzuca użycie
      // tego samego blokera więcej razy, niż wynosi `blockSlotsFor` (CR 509.1a;
      // wyjątek „can block an additional creature” — Cenn's Tactician). Wizard
      // rysuje wiersze z PULI (E6), więc ten sam bloker ma wiersz pod KAŻDYM
      // atakującym: bez tej bramki gracz zaznaczał go dwa razy i dowiadywał się
      // o błędzie dopiero z odrzuconej komendy („Bloker jest użyty więcej niż
      // raz”). Liczba slotów jest w widoku, bo zależy od statyk i liczników
      // kontrolera — wizard sam jej nie policzy.
      const uses = new Map();
      for (const ids of blockedBy.values()) for (const id of ids) uses.set(id, (uses.get(id) ?? 0) + 1);
      for (const [blockerId, count] of uses) {
        const slots = view.blockerSlots?.[blockerId] ?? 1;
        if (count > slots) {
          const label = slots === 1 ? 'jednego atakującego' : `${slots} atakujących`;
          const hint = choiceNode(host, 'div', 'zone-empty',
            `${objectName(view, session, blockerId)} może blokować tylko ${label} — odznacz go w jednej z sekcji.`);
          hint.className = 'zone-empty combat-wizard-error';
          return;
        }
      }
      // Alone liczy różne STWORY w całej deklaracji (CR 506.5), nie grupę.
      if (uses.size === 1 && viewCreatureHasStatic(view, [...uses.keys()][0], 'cantBlockAlone')) {
        const hint = choiceNode(host, 'div', 'zone-empty', 'Ten stwór nie może blokować sam (can’t block alone).');
        hint.className = 'zone-empty combat-wizard-error';
        return;
      }
      // Menace nadal dotyczy grupy pod jednym atakującym.
      const assignments = {};
      for (const [attackerId, blockerIds] of blockedBy) {
        const attacker = (view.zones.battlefield ?? []).find((o) => o.id === attackerId);
        const menace = Boolean(attacker && (attacker.keywords ?? []).includes('menace'));
        if (menace && blockerIds.length === 1) {
          const hint = choiceNode(host, 'div', 'zone-empty', 'Atakujący z menace wymaga 0 albo co najmniej 2 blokujących.');
          hint.className = 'zone-empty combat-wizard-error';
          return;
        }
        assignments[attackerId] = blockerIds;
      }
      if (!meetsRequirements(assignments)) return;
      onComplete?.({ type: 'declare_blockers', playerId: view.playerId, assignments });

    }
  });
  const clear = choiceNode(actions, 'button', 'ghost-btn combat-wizard-clear', isAttackers ? 'Bez ataku' : 'Bez bloków');
  clear.type = 'button';
  clear.addEventListener('click', () => {
    // M124 (zgłoszenie właściciela: „przycisk Bez bloków jest nieaktywny").
    // Przycisk nigdy nie był `disabled` — po prostu WYGLĄDAŁ na martwy, bo
    // jedyne, co robił, to czyszczenie zaznaczeń i przerysowanie wizarda.
    // Przy pustym wyborze (typowy przypadek: gracz od razu nie chce blokować)
    // nie zmieniał NICZEGO na ekranie, więc klik sprawiał wrażenie ignorowanego.
    //
    // Naprawa zgodna z nazwą: „Bez bloków"/„Bez ataku" to DEKLARACJA, a nie
    // reset formularza — wysyłamy pustą deklarację i zamykamy wizard. Gdy
    // istnieją stwory z przymusem ataku (`mandatory`), pusta deklaracja byłaby
    // nielegalna, więc zachowujemy stare zachowanie (czyszczenie opcjonalnych)
    // i mówimy wprost dlaczego.
    if (isAttackers) {
      for (const id of candidateIds) if (!mandatory.has(id)) selected.delete(id);
      if (mandatory.size > 0) {
        const hint = choiceNode(host, 'div', 'zone-empty', 'Stwory z przymusem ataku muszą atakować — odznaczono pozostałe.');
        hint.className = 'zone-empty combat-wizard-error';
        renderCombatWizard(host, { kind, view, session, options, blockCandidates, combatDeclaration, onComplete, onCancel });
        return;
      }
      const wanted = [...mandatory];
      const attackOffer = (options ?? []).find((cmd) => {
        const ids = [...(cmd.attackerIds ?? [])].sort();
        return ids.length === wanted.length && ids.every((id, i) => id === [...wanted].sort()[i]);
      });
      onComplete?.(attackOffer ?? { type: 'declare_attackers', playerId: view.playerId, attackerIds: wanted });
      return;
    }
    if (!meetsRequirements({})) return;
    for (const key of blockedBy.keys()) blockedBy.set(key, []);
    // Engine oferuje „brak bloków" jako PUSTĄ mapę przypisań (`{}`), a nie
    // jako `{atakujący: []}` — wysłanie tej drugiej formy nie odpowiada żadnej
    // legalnej komendzie. Bierzemy wprost ofertę z widoku, jeśli istnieje.
    const emptyOffer = (options ?? []).find((cmd) => Object.values(cmd.assignments ?? {})
      .every((ids) => (ids ?? []).length === 0));
    onComplete?.(emptyOffer ?? { type: 'declare_blockers', playerId: view.playerId, assignments: {} });
  });
  if (onCancel) renderPickerCancel(host, { onClick: () => onCancel() });
  return host;
}

/**
 * Wizard rozdzielania obrażeń combat (CR 510.1c/d): steppery +/− przy każdym
 * blokerze (kolejność deklaracji), reguła „>= lethal przed następnym" pilnowana
 * na żywo. Trample: niewykorzystana moc idzie na gracza (pokazana).
 */
/**
 * M172/E (uwaga właściciela, Inferno Titan): „deals N damage divided as you
 * choose among one, two, or three targets" — zamiast enumeracji kombinacji
 * celów (33 opcje) JEDEN wizard: wszyscy kandydaci z licznikiem obrażeń
 * i przyciskami +/− (wzorzec rozdzielania obrażeń po walce). Suma musi
 * wynosić dokładnie `total`; celami zostają kandydaci z kwotą > 0 (to
 * realizuje „among one, two, or three"), maksymalnie `maxTargets`.
 * onComplete dostaje { targetIds, amounts } w kolejności kandydatów.
 */
export function renderDamageDivisionWizard(host, { view, session, candidateIds, total, minTargets = 1, maxTargets = 3, sourceName = null, allowZeroTargets = false, onComplete, onCancel, onOpenCard = null, onHoverCard = null, onHoverCardEnd = null }) {
  clearChoiceElement(host);
  choiceNode(host, 'div', 'choice-request-intro',
    `${sourceName ? `${sourceName} — ` : ''}podziel ${total} obraż${total === 1 ? 'enie' : (total >= 2 && total <= 4 ? 'enia' : 'eń')} między maks. ${maxTargets} celów (suma musi wynosić ${total})${allowZeroTargets ? ' — możesz też nie wybrać żadnego celu (obrażenia przepadają)' : ''}:`);
  const list = choiceNode(host, 'div', 'damage-wizard-list');
  const amounts = candidateIds.map(() => 0);
  const rows = [];
  let confirm = null;
  let sumEl = null;
  const sum = () => amounts.reduce((a, b) => a + b, 0);
  const chosenCount = () => amounts.filter((n) => n > 0).length;
  // Zgłoszenie E (2026-11-05): decyzja triggera „up to N” wolno też zamknąć
  // bez celu (obrażenia przepadają) — tylko gdy wołający na to pozwala
  // (rzut czaru dzielonego nadal wymaga co najmniej jednego celu).
  const legal = () => (sum() === total && chosenCount() >= minTargets && chosenCount() <= maxTargets)
    || (allowZeroTargets && chosenCount() === 0);
  // M292: warunki legalności dokładań wyjeżdżą z handlerów przycisków do
  // predykatów pickera — ten sam warunek rządzi wtedy i akcją, i stanem `disabled`,
  // więc widełki nie rozjadą się z wizualnym stanem (był to klasyczny rozjazd
  // w stepperskich kreatorach przed tym commitem).
  const canGive = (idx) => sum() < total
    && !(amounts[idx] === 0 && chosenCount() >= maxTargets); // nowy cel: wolny slot
  const refresh = () => {
    candidateIds.forEach((id, idx) => { rows[idx]?.setValue(amounts[idx]); });
    if (sumEl) sumEl.textContent = `Przydzielono: ${sum()} / ${total}${chosenCount() > maxTargets ? ` — za dużo celów (maks. ${maxTargets})` : ''}`;
    if (confirm) {
      const ok = legal();
      confirm.disabled = !ok;
      confirm.classList?.toggle?.('is-disabled', !ok);
    }
  };
  candidateIds.forEach((id, idx) => {
    const isPlayer = Boolean(view.players?.some((pl) => pl.id === id));
    // E1: cel-permanent niesie kontrolera („(Twój)” / „(Nieprzyjaciela)”) —
    // inaczej lista kandydatów nie mówi, czyje stwory dzielą obrażenia.
    const suffix = isPlayer ? null : controllerSuffix(view, id);
    const name = isPlayer
      ? (view.players.find((pl) => pl.id === id)?.name ?? id)
      : `${objectName(view, session, id)}${suffix ? ` (${suffix})` : ''}`;
    // Wiersz buduje JEDEN komponent (picker.js, `kind: 'stepper'`) — te same
    // 44 px i ta sama klikalna nazwa co w kreatorze wielocelowym i walce.
    // Klasy `damage-wizard-*` zostają jako haki `m136-*`, `m172-*` i Testera
    // (`$$('#choice-request .damage-wizard-plus')`).
    const handle = renderPickerRow(list, {
      id,
      kind: 'stepper',
      label: name,
      min: 0,
      max: total,
      rowClassName: 'damage-wizard-row',
      nameClassName: 'damage-wizard-name',
      valueClassName: 'damage-wizard-count',
      decClassName: 'ghost-btn damage-wizard-minus',
      incClassName: 'ghost-btn damage-wizard-plus',
      canDecrement: () => amounts[idx] > 0,
      canIncrement: () => canGive(idx),
      onStep: (delta) => {
        const next = amounts[idx] + delta;
        if (next < 0) return;
        if (delta > 0 && !canGive(idx)) return;
        amounts[idx] = next;
        refresh();
      },
      onOpenCard: isPlayer || typeof onOpenCard !== 'function' ? null : (oid) => onOpenCard(oid),
      onHoverCard: isPlayer || typeof onHoverCard !== 'function' ? null : (oid, e) => onHoverCard(oid, e),
      onHoverCardEnd: typeof onHoverCardEnd === 'function' ? onHoverCardEnd : null,
    });
    if (!isPlayer && handle.label?.dataset) handle.label.dataset.objectId = id;
    rows[idx] = handle;
  });
  sumEl = choiceNode(host, 'div', 'damage-wizard-remaining', `Przydzielono: 0 / ${total}`);
  const buttons = choiceNode(host, 'div', 'choice-request-actions');
  confirm = choiceNode(buttons, 'button', 'primary-btn damage-division-confirm', 'Zatwierdź podział');
  confirm.disabled = true;
  confirm.addEventListener('click', () => {
    if (!legal()) return;
    const targetIds = [];
    const chosenAmounts = [];
    candidateIds.forEach((id, idx) => {
      if (amounts[idx] > 0) { targetIds.push(id); chosenAmounts.push(amounts[idx]); }
    });
    onComplete({ targetIds, amounts: chosenAmounts });
  });
  const cancel = choiceNode(buttons, 'button', 'ghost-btn', 'Anuluj');
  cancel.addEventListener('click', () => onCancel?.());
  refresh();
}

/**
 * M195/C + C1 (uwagi właściciela): EKRAN WYBORU CELÓW zamiast setek przycisków.
 *
 * „Fireball — mam 95 kombinacji obrażeń. Powinna być lista legalnych celów do
 * wyboru (ptaszek) i osobny licznik +- do określenia obrażeń (X) i kosztu."
 * „Wrap in Flames — zamiast 50 kombinacji lista legalnych celów z ptaszkiem."
 *
 * Wiersz na CEL (nie na kombinację) + opcjonalny licznik X. Zatwierdzenie
 * mapuje wybór z powrotem na komendę z `legalCommands` (multi-target.js), więc
 * legalność rozstrzyga silnik — UI nie wymyśla ruchów (L48). Przycisk
 * „Zatwierdź" jest wyłączony, dopóki wybór nie odpowiada żadnej komendzie.
 */
/**
 * M298/A: mulligan „zatrzymaj albo weź mulligan" — wiersz o id `keep` szuka
 * wariantu `keep: true`, pozostały wiersz — `keep: false`. Komenda i tak
 * musi istnieć w ofercie silnika (L48).
 */
function commandForMulliganKeepSelection(commands, pickedRowId) {
  if (pickedRowId == null) return null;
  const keep = pickedRowId === 'keep';
  return (commands ?? []).find((cmd) =>
    cmd?.type === 'resolve_mulligan_choice' && cmd.keep === keep) ?? null;
}

/** Wartownik wiersza odmowy („bez celu") w wyborze pojedynczym z `allowNone`. */
const NONE_PICK = '__none__';

/**
 * Czy etykieta z `commandLabel` jest HTML-em do kanału innerHTML: markup
 * (ikony many) ALBO encja HTML (escapeHtml nazw kart — `&amp;`, `&#39;`…).
 * Czysty tekst zostaje textContent (testowe mini-DOMy czytają tekst).
 */
function labelLooksLikeHtml(label) {
  return label.includes('<') || /&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/.test(label);
}

export function renderMultiTargetWizard(host, { view, session, plan, commands, sourceName = null, intro = null, introCard = null, slotLabels: slotLabels_ = null, onComplete, onCancel, onOpenCard = null, onOpenCardByCardId = null, onHoverCard = null, onHoverCardByCardId = null, onHoverCardEnd = null }) {
  if (plan.buttonsMode || plan.castWindowMode) assertNoCombinationRows(commands, session,
    // M300: okno rzutu to lista GOTOWYCH rzutów (jeden wiersz = jedna
    // komenda), nie modal wyboru kombinacji — F1 go nie rusza.
    { allowScalarProduct: Boolean(plan.castWindowMode) });
  clearChoiceElement(host);
  // M257-r5/C: druga sekcja kreatora — stwór do poświęcenia (koszt dodatkowy).
  // Wybór JEDNOKROTNY (jeden stwór = jedna płatność), niezależny od celu czaru.
  const sacMode = Boolean(plan.sacrificeMode);
  const singleMode = Boolean(plan.singleMode);
  const keepMode = Boolean(plan.mulliganKeepMode);
  // M300: okna rzutu — wiersz na każdą GOTOWĄ opcję (wariant rzutu / odmowa).
  const castWindowMode = Boolean(plan.castWindowMode);
  // M301→M302 (decyzje właściciela): tryb przyciskowy wspólnego helpera —
  // semantyka przyciskowa (jeden klik = decyzja), rysowana przez ten sam
  // kreator: wspólna lista, podgląd kart, klucz sondy (M104), Anuluj.
  // M302: tryb jest OGÓLNY — obsługuje każdą grupę, której nie wziął
  // dedykowany plan/wizard (enumeracje, search, undercity, „1 kandydat
  // + odmowa”, wszystkie przyszłe kształty bez osobnych planów).
  const buttonsMode = Boolean(plan.buttonsMode);
  // A2: wybór załogi — checkboksy + licznik mocy + default z oferty.
  const crewMode = Boolean(plan.crewMode);
  // Uwaga C1 właściciela (2026-09-19, Merchant's Dockhand): „Tap X untapped
  // artifacts” — stepper X (0..N, hasX) + checkboksy artefaktów sprzężone
  // z licznikiem: legalne jest DOKŁADNIE X zaznaczeń (X=0 = pusty wybór).
  const tapXMode = Boolean(plan.tapXMode);
  const xLabel = plan.hasX ? ` oraz wartość X (${plan.xMin}–${plan.xMax})` : '';
  // J (uwaga właściciela 2026-09-23c, Epic Experiment): gdy JEDYNĄ decyzją
  // jest X (brak celów), kreator mówi o X — bez „zaznacz cele (0)".
  const xOnly = Boolean(plan.xOnly);
  const range = plan.minTargets === plan.maxTargets
    ? `${plan.maxTargets}`
    : `${plan.minTargets}–${plan.maxTargets}`;
  // M200/C: mulligan (odłożenie N kart na spód) używa tegoż ekranu — wiersz
  // na KARTĘ (nie kombinację), zatwierdzenie = komenda z legalCommands.
  const itemWord = plan.itemLabel ?? 'cele';
  // M207: czar o RÓŻNYCH pozycjach celu dostaje sekcję na każdą pozycję,
  // a nie jeden wór („zaznacz cele (2)"). Etykiety pozycji przekazuje
  // wywołujący z Oracle (`spell.targets`); bez nich zostaje numeracja.
  const slots = plan.slots ?? null;
  // M257-r5/C: w trybie poświęcenia etykiety = nazwy SEKCJI („stwor" +
  // „Poświęcenie (koszt)"), nie pozycji celu.
  const slotLabels = slots || sacMode ? (slotLabels_ ?? []) : [];
  const introText = intro ?? (xOnly
      ? `${sourceName ? `${sourceName} — ` : ''}wybierz X (${plan.xMin}–${plan.xMax}):\n`
      : slots
      ? `${sourceName ? `${sourceName} — ` : ''}wskaż po jednym celu dla każdej pozycji:\n`
      : sacMode
        ? `${sourceName ? `${sourceName} — ` : ''}wskaż cel czaru oraz stwora do poświęcenia${plan.altPay ? ` albo zapłatę ${plan.altPayAmount != null ? `{${plan.altPayAmount}}` : 'kosztu alternatywnego'}` : ' (koszt)'}:\n`
        : singleMode
          ? `${sourceName ? `${sourceName} — ` : ''}wskaż ${itemWord} (${range})${xLabel}:\n`
          : keepMode
            ? `${sourceName ? `${sourceName} — ` : ''}wybierz:\n`
            : `${sourceName ? `${sourceName} — ` : ''}zaznacz ${itemWord} (${range})${xLabel}:\n`);
  // O2 (uwaga właściciela 2026-10-18): gdy nagłówek ma kartę źródłową (clash),
  // zaczyna się KLIKALNĄ nazwą tej karty — ten sam klik co nazwy wierszy
  // (pełny ekran po cardId). Bez `introCard` tekst jak dotąd.
  const introNode = choiceNode(host, 'div', 'choice-request-intro');
  if (introCard?.cardId && introCard.name && (typeof onOpenCardByCardId === 'function' || typeof onHoverCardByCardId === 'function')) {
    // A-7: także źródło clash używa wspólnej nazwy karty; podgląd daje hover
    // (mysz), a tap w nazwę otwiera pełny ekran tylko na dotyku.
    // Zgłoszenie właściciela 2026-11-05 (etap 7): gdy zdanie nagłówka już
    // zawiera nazwę karty („Rzuć: X (koszt…) — wybierz tryb:”), nazwa staje
    // się segmentem-podglądem WEWNĄTRZ zdania — bez dublowania jej na
    // początku. Dopiero gdy zdanie nazwy nie zawiera (clash, Epic), nazwa
    // otwiera nagłówek jak dotąd.
    const peekArgs = {
      cardId: introCard.cardId, label: introCard.name, onOpen: onOpenCardByCardId,
      onHover: onHoverCardByCardId, onHoverEnd: onHoverCardEnd,
    };
    const at = introText.indexOf(introCard.name);
    if (at >= 0) {
      if (at > 0) choiceNode(introNode, 'span', null, introText.slice(0, at));
      renderPeekButton(introNode, peekArgs);
      const rest = introText.slice(at + introCard.name.length);
      if (rest) choiceNode(introNode, 'span', null, rest);
    } else {
      renderPeekButton(introNode, peekArgs);
      choiceNode(introNode, 'span', null, ` — ${introText}`);
    }
  } else {
    introNode.textContent = introText;
  }

  // =====================================================================
  // M288/A (uwaga właściciela z żywej gry): wiersze wyboru NIE są już własną
  // konstrukcją tego kreatora (button z marką `[ ]`/`[x]` w tekście + osobny
  // przycisk „Podgląd", bez ani jednej reguły CSS), tylko wspólnym pickerem
  // z `src/table/picker.js` — tym samym, na którym stoi wybór atakujących,
  // bloków i kosztu escape. Logika wyboru (które wiersze, kiedy „Zatwierdź"
  // gaśnie) zostaje per efekt, bo taką ustala silnik przez `legalCommands`.
  // =====================================================================
  const chosen = new Set();
  let xValue = plan.hasX ? plan.xMin : null;
  let sacrificeChoice = null;
  // Batch 62: osobna sekcja KOSZTU niemanowego (zwrot lądu — Chocobo Kick);
  // plan niesie `costKey` (pole komendy), `costs` (kandydaci) i `costLabel`.
  const costKey = plan.costKey ?? null;
  let costChoice = null;
  const costMatches = (cmd) => !costKey || cmd[costKey] === costChoice;
  // H (zgłoszenie testera, Aerith „Schody”): warstwa 2 — stun counter na jednym
  // z WYBRANYCH celów. Kandydaci to stuny wariantów o dokładnie tym zbiorze celów
  // (z legalCommands). Jeden kandydat = wybór jednoznaczny (auto), więcej —
  // gracz wskazuje radiem. Bez wybranego celu stun nie istnieje.
  const stunKey = plan.stunKey ?? null;
  let stunChoice = null;
  const stunCandidates = () => (stunKey ? stunCandidatesFor(commands, [...chosen]) : []);
  const effectiveStun = () => {
    if (!stunKey || chosen.size === 0) return null;
    const candidates = stunCandidates();
    if (candidates.length === 1) return candidates[0];
    return candidates.includes(stunChoice) ? stunChoice : null;
  };
  // Gift (CR 702.174a): osobne radio tak/nie i — tylko w grze
  // wieloosobowej — wybór odbiorcy. Każda kombinacja poniżej i tak musi
  // istnieć w `commands`; te ustawienia nie budują legalnej komendy.
  const giftMode = Boolean(plan.giftMode);
  const giftRecipientIds = Array.isArray(plan.giftRecipientIds) ? plan.giftRecipientIds : [];
  const hasGiftDimension = giftMode || giftRecipientIds.length > 1;
  let giftChoice = giftMode ? null : (typeof plan.giftDefault === 'boolean' ? plan.giftDefault : null);
  let giftRecipientChoice = giftRecipientIds.length === 1 ? giftRecipientIds[0] : null;
  const effectiveGiftChoice = () => (giftMode ? giftChoice : plan.giftDefault);
  const giftSelectionArgs = () => {
    if (!hasGiftDimension) return {};
    const gifted = effectiveGiftChoice();
    if (gifted == null) return null;
    if (!gifted) return { gifted: false };
    if (giftRecipientIds.length > 1 && giftRecipientChoice == null) return null;
    const giftRecipientId = giftRecipientIds.length > 1
      ? giftRecipientChoice
      : (giftRecipientIds[0] ?? null);
    return { gifted: true, giftRecipientId };
  };
  const giftMissingLabel = () => {
    if (giftMode && giftChoice == null) return 'obietnica daru';
    if (effectiveGiftChoice() && giftRecipientIds.length > 1 && giftRecipientChoice == null) return 'odbiorca daru';
    return null;
  };
  const giftMatches = (cmd) => {
    const selection = giftSelectionArgs();
    if (selection == null) return false;
    if (selection.gifted !== undefined && Boolean(cmd?.gifted) !== selection.gifted) return false;
    if (selection.giftRecipientId !== undefined
      && (cmd?.giftRecipientId ?? null) !== selection.giftRecipientId) return false;
    return true;
  };
  // M257-r5/C: klucze toggles są ZAKRESOWE (`slot` = 'sac' | numer pozycji | null).
  // W trybie poświęcenia pule CELU i OFIARY się nakładają (własny stwór jest
  // i celem czaru, i kosztem), więc nie mogą współdzielić zbioru `chosen`.
  const rows = [];
  const list = choiceNode(host, 'div', 'multi-target-list picker-list');
  let confirm = null;
  let statusEl = null;
  let xCounter = null;

  const isPlayer = (id) => (view?.players ?? []).some((pl) => pl.id === id);

  // M207: w trybie pozycyjnym kolejność celów NIESIE ZNACZENIE (pozycja 0 to
  // inny slot niż pozycja 1), więc komendę składamy z wyborów per-pozycja,
  // a nie ze zbioru `chosen`. `commandForSelection` porównuje zbiory
  // (targetKey sortuje), więc dla pozycji używamy dopasowania po kolejności.
  const slotChoice = slots ? slots.map(() => null) : null;
  const commandForSlots = () => {
    // F3 (Żywy Tester, sesja 01a07711): pusta pozycja OPCJONALNA („up to one
    // target", B45/9) = wariant silnika z `null` na tej pozycji — wybór jest
    // wtedy KOMPLETNY. Pozycja OBOWIĄZKOWA bez zaznaczenia nadal blokuje
    // (wybór niekompletny). Deskryptor `slotOptional` pochodzi z komend
    // silnika (multiTargetPlanOf), więc legalność rozstrzyga dalej silnik (L48).
    const niekompletne = (id, i) => id == null && !(plan.slotOptional?.[i]);
    if (slotChoice.some(niekompletne)) return null;
    // Decyzja właściciela 2026-12-04: plan z deskryptora celów — komenda
    // budowana z ziarna, nie szukana na liście krotek (silnik waliduje).
    if (plan.targetChoiceMode) return commandForTargetChoiceSelection(commands, slotChoice);
    if (plan.sacrificeChoiceMode) return commandForSacrificeChoiceSelection(commands, slotChoice);
    if (costKey && costChoice == null) return null;
    if (giftSelectionArgs() == null) return null;
    // Ziarno z deskryptorem: komenda z wyboru pozycji na ziarnie o zgodnym
    // koszcie/darze (pozostałe wymiary są osobnymi ziarnami).
    for (const cmd of commands ?? []) {
      if (!cmd?.targetChoice || !costMatches(cmd) || !giftMatches(cmd)) continue;
      const built = commandForTargetChoiceSelection([cmd], slotChoice);
      if (built) return built;
    }
    return (commands ?? []).find((cmd) => Array.isArray(cmd.targets)
      && !cmd.targetChoice
      && cmd.targets.length === slotChoice.length
      && costMatches(cmd)
      && giftMatches(cmd)
      && cmd.targets.every((id, i) => id === slotChoice[i])) ?? null;
  };
  const commandForTargetSelection = () => {
    if (costKey && costChoice == null) return null;
    const giftArgs = giftSelectionArgs();
    if (giftArgs == null) return null;
    return commandForXSelection(plan, (commands ?? []).filter(costMatches), {
      targets: [...chosen],
      xValue: plan.hasX ? xValue : null,
      // H: bez wybranego celu nie podajemy stuna (wariant pusty);
      // z celami — stun z warstwy 2 (null = brak komendy).
      ...(stunKey && chosen.size > 0 ? { stunTargetId: effectiveStun() } : {}),
      ...giftArgs,
    });
  };
  // M298/A: wybór pojedynczy trzyma dokładnie JEDNO id w `chosen` (radio),
  // a wiersz odmowy („you may") siedzi pod wartownikiem NONE_PICK.
  const singlePick = () => (chosen.size > 0
    ? ([...chosen][0] === NONE_PICK ? null : [...chosen][0])
    : undefined);
  // A1/A2 cd.: ogólny tryb przyciskowy też jest jednowyborowy — wiersz
  // `opt-N` mapuje się indeksem na komendę z oferty silnika (L48, ten sam
  // wzorzec co okna rzutu M300).
  // M304: tłumacz instancja→definicja do dopasowania mulligan-bottom.
  // Silnik deduplikuje kombinacje po definicjach kart (reprezentant z
  // konkretnymi instancjami), więc wybór „drugiej kopii" musi mapować się
  // na reprezentanta klasy — inaczej Zatwierdź milczy (klin z żywca).
  const defOfMulliganCard = (id) => session?.state?.objects?.get(id)?.cardId ?? null;
  const currentCommand = () => (plan.chooseModesMode
    ? commandForChooseModes(plan, [...chosen])
    : plan.tapXMode
    ? commandForTapXSelection(plan, [...chosen], xValue)
    : plan.crewMode
    ? commandForCrewSelection(plan, [...chosen])
    : plan.paymentChoiceMode
    ? commandForPaymentChoiceSelection(commands, [...chosen])
    : plan.epicChoiceDiscardMode
    ? commandForEpicDiscardSelection(commands, [...chosen], plan.count)
    : plan.discardMode
    ? commandForDiscardSelection(plan, [...chosen])
    : plan.cardIdsMode
    ? commandForMulliganBottomSelection(plan, commands, [...chosen], defOfMulliganCard)
    : keepMode
      ? commandForMulliganKeepSelection(commands, [...chosen][0] ?? null)
      : buttonsMode
        ? commandForButtonsSelection(commands, [...chosen][0] ?? null)
        : castWindowMode
          ? commandForCastWindowSelection(commands, [...chosen][0] ?? null)
          : sacMode
        ? commandForSacrificeSelection(commands, {
          targets: [...chosen],
          sacrifice: sacrificeChoice === ALT_PAY_ROW_ID ? null : sacrificeChoice,
          payAlt: sacrificeChoice === ALT_PAY_ROW_ID,
        })
        : plan.chooseOneOrBothMode
          ? commandForChooseOneOrBoth(plan, slotChoice)
          : slots
          ? commandForSlots()
          : plan.targetIdsMode
            // Zgłoszenie V (2026-11-09): wybór gracza nie musi mieć gotowej
            // komendy w ofercie — silnik publikuje ZIARNA (reprezentantów
            // klas zbiorów), a sam waliduje każdy legalny podzbiór w
            // `execute`, bez znaczników (pin E/4). Kreator oddaje więc
            // ofertę, gdy istnieje, a poza nią buduje komendę
            // z szablonu grupy (jedna reguła: `builtTargetSetCommand`, L41).
            ? (chosen.size >= plan.minTargets && chosen.size <= plan.maxTargets
              // Liczba celów to jedyna rzecz, którą kreator wie z góry (z
              // planu = Oracle/deskryptor). Wybór poza widełkami nie ma
              // komendy — „Zatwierdź" gaśnie, jak przy trzech celach „up to
              // two" (pin B1/3). Którzy KANDYDACI są legalni: nadal wyłącznie
              // silnik (L48) — UI nie filtruje nielegalności.
              ? builtTargetSetCommand(commands, [...chosen], { type: plan.type ?? null })
              : null)
            : singleMode
              // Pusty wybór (nic nie zaznaczono) NIE jest odmową — odmowę
              // zaznacza się jawnym wierszem (NONE_PICK). Bez tej straży
              // `undefined == null` dopasowywałoby wariant done/skip i
              // Zatwierdź wysyłałoby odmowę mimo braku decyzji (zmierzone
              // żywym testerem: status „Wybrano: cel” przy pustym wyborze).
              ? (chosen.size > 0
                ? commandForSingleTargetSelection(commands, { targetId: singlePick(), field: plan.singleField ?? null })
                : null)
              : commandForTargetSelection());

  const pickOf = ({ id, slot }) => (slot == null
    ? chosen.has(id)
    : slot === 'sac'
      ? id === sacrificeChoice
      : slot === 'cost'
        ? id === costChoice
        : slot === 'stun'
          ? id === effectiveStun()
          : slot === 'gift'
            ? (id === 'gift-yes' ? giftChoice === true : id === 'gift-no' ? giftChoice === false : false)
            : slot === 'gift-recipient'
              ? id === giftRecipientChoice
              : slotChoice[slot] === id);

  /**
   * B (zgłoszenie właściciela z żywej gry, 2026-09-21, Toll of the Invasion):
   * „kliknięcie NAZW kart powinno otwierać obrazki tych kart — nie działa".
   *
   * Wiersz decyzji nazywa kartę, której NIE MA w widocznych strefach gracza:
   * karta z ODKRYTEJ ręki przeciwnika to w widoku wpis `{id, hidden: true}`
   * (FoW — playerView zakrywa cudzą rękę). Takie wiersze niosą objectId, a
   * ścieżka podglądu po objectId (`openCardFullscreen`) wymaga obiektu
   * z widocznej strefy — nie znajduje go i MILCZY, więc klik nic nie robi.
   *
   * Skoro etykieta wiersza JUŻ pokazuje nazwę karty (`objectName` czyta ją
   * z sesji — tak samo jak nazwy w logu), obraz otwieramy po `cardId`
   * z pełnego stanu sesji, tą samą drogą co linki kart w logu
   * (`onOpenCardByCardId`). Zwracamy null, gdy obiekt JEST widoczny (wtedy
   * zostaje ścieżka objectId — karuzela strefy „2 / 7" działa jak dotąd)
   * albo gdy karta leży w BIBLIOTECE: zakryty wierzch biblioteki nie może
   * stać się klikalny (FoW; CR 401.2 — kolejność i tożsamość kart są ukryte).
   */
  const hiddenObjectCardId = (id) => {
    if (typeof id !== 'string' || id.length === 0) return null;
    const visible = Object.values(view?.zones ?? {})
      .some((lista) => (lista ?? []).some((o) => o?.id === id && !o.hidden));
    if (visible) return null;
    // D (zgłoszenie właściciela z gry, 2026-10-01, Prishe's Wanderings):
    // kandydat SZUKANIA w bibliotece jest UJAWNIONY decydentowi — modal
    // pokazuje jego nazwę (objectName czyta `pendingSearchChoice.cards`),
    // więc klik w nazwę MA otwierać pełny ekran. Wcześniej gałąź niżej
    // odrzucała CAŁĄ bibliotekę (ochrona FoW wierzchu), więc klik milczał:
    // ścieżka objectId nie znajduje karty poza widocznymi strefami, a tu nie
    // było cardId. Pole `cards` widzi WYŁĄCZNIE decydent (playerView), więc
    // FoW nie pęka; reszta biblioteki zostaje zakryta (piny B/3 i D/2).
    // E (zgłoszenie właściciela z gry, 2026-10-01, Throne of the Dead Three):
    // TA SAMA klasa dla KAŻDEJ decyzji, której kandydaci leżą w bibliotece, ale
    // są jawni decydentowi — odsłonięte stwory pokoju lochu
    // (`pendingRoomTarget.cards`), wierzch Manifest dread (`pendingManifestDread`),
    // oglądane karty itd. Zamiast listy per-decyzja (kolejna recydywa po
    // Prishe) czytamy WSZYSTKIE `pending*.cards` widoku: pole jest scopowane
    // przez playerView (dla nie-decydenta `null`; Throne odsłania karty
    // publicznie), więc FoW nie pęka. Reszta biblioteki zostaje zakryta
    // (piny D/2 i E/2).
    const kandydat = Object.entries(view ?? {})
      .filter(([klucz, wartosc]) => klucz.startsWith('pending') && Array.isArray(wartosc?.cards))
      .flatMap(([, wartosc]) => wartosc.cards)
      .find((c) => c?.id === id && c.cardId);
    if (kandydat?.cardId) return kandydat.cardId;
    const object = session?.state?.objects?.get?.(id) ?? null;
    if (!object || object.zone === 'library') return null;
    return object.cardId ?? null;
  };

  const syncRows = () => {
    // H: wiersz stuna jest dostępny tylko dla kandydata (cel wybrany).
    const candidates = stunKey ? stunCandidates() : [];
    const giftRecipientsEnabled = effectiveGiftChoice() === true;
    for (const row of rows) {
      if (row.slot === 'stun') row.handle.setDisabled(!candidates.includes(row.id));
      if (row.slot === 'gift-recipient') row.handle.setDisabled(!giftRecipientsEnabled);
      row.handle.setChecked(pickOf(row));
    }
  };

  const addRow = (id, slot, { labelOverride = null, forceKind = null, groupOverride = undefined, cardId = null, nameSuffix = '' } = {}) => {
    // M298/A: wybór pojedynczy, mulligan, okna rzutu i tryb przyciskowy są
    // JEDNOWYBOROWE — radio w grupie, a model (`chosen`) czyści się przy
    // każdym nowym zaznaczeniu. Pula z dokładnie jednym wymaganym celem też
    // jest radio (np. cel czaru × obietnica daru).
    const exclusive = singleMode || keepMode || castWindowMode || buttonsMode
      || (slot == null && !slots && plan.minTargets === 1 && plan.maxTargets === 1);
    const kind = forceKind ?? ((typeof slot === 'number' || slot === 'sac' || slot === 'cost'
      || slot === 'stun' || slot === 'gift' || slot === 'gift-recipient' || exclusive) ? 'radio' : 'checkbox');
    const group = groupOverride !== undefined ? groupOverride
      : (typeof slot === 'number' ? `multi-target-slot-${slot}`
        : (slot === 'sac' ? 'multi-target-sac'
          : slot === 'cost' ? 'multi-target-cost'
            : slot === 'stun' ? 'multi-target-stun'
              : slot === 'gift' ? 'multi-target-gift'
                : slot === 'gift-recipient' ? 'multi-target-gift-recipient'
                  : (exclusive ? 'multi-target-single' : null)));
    // B (2026-09-21): wiersz z jawnym cardId (okna rzutu, tryb przyciskowy) ma
    // go od wywołującego; wiersz-obiekt z zakrytej strefy dostaje kartę
    // z `hiddenObjectCardId` — inaczej klik w nazwę milczał (szczegóły przy
    // definicji helpera). Widoczny obiekt zostaje przy objectId (karuzela).
    const previewCardId = cardId ?? hiddenObjectCardId(id);
    const handle = renderPickerRow(list, {
      id,
      // M312 (zgłoszenie właściciela, Village Rites): etykieta od wywołującego
      // (labelOverride) pochodzi z `commandLabel` i może zawierać HTML ikon
      // many — kontrakt M104/A2 („przez innerHTML; textContent pokazywał
      // surowy <span…"). Etykieta Z MARKUPEM idzie kanałem `html` (innerHTML);
      // czysty tekst (keepMode „Weź mulligan", odmowa, nazwy obiektów) zostaje
      // kanałem `label` (textContent) — identyczny wynik w przeglądarce, a
      // testowe mini-DOMy bez parsera dalej czytają tekst. Kanał rozpoznaje
      // treść („<"), nie tryb wizarda, bo o HTML decyduje źródło etykiety
      // (commandLabel), nie kształt wyboru.
      // C (zgłoszenie właściciela 2026-09-28e, Ojutai's Breath — „hashe
      // i krzaczki”): sam znak „<” nie wyczerpuje sygnału HTML — `commandLabel`
      // escapuje nazwy kart, więc etykieta bez markupu, za to z ENCJĄ
      // („Ojutai&#39;s Breath”), jechała textContent i przeglądarka pokazywała
      // encje dosłownie (klasa M87 przeniesiona na wiersze opcji). Kanał
      // rozpoznaje treść (markup ALBO encja HTML), nie tryb wizarda — o HTML
      // decyduje źródło etykiety (commandLabel), nie kształt wyboru.
      label: (typeof labelOverride === 'string' && labelLooksLikeHtml(labelOverride))
        ? null
        : (labelOverride ?? (objectOrPlayerName(view, session, id) + nameSuffix)),
      html: (typeof labelOverride === 'string' && labelLooksLikeHtml(labelOverride))
        ? labelOverride
        : null,
      kind,
      group,
      rowClassName: slot == null ? 'multi-target-row' : 'multi-target-row multi-target-slot-row',
      toggleClassName: 'multi-target-toggle',
      nameClassName: 'multi-target-name',
      onToggle: (on) => {
        if (slot == null && exclusive) {
          // Radio: zaznaczenie zastępuje wybór; odznaczenie nie zwalnia
          // (jak w natywnym radio — wraca się tylko przez inny wiersz).
          if (on) { chosen.clear(); chosen.add(id); }
        } else if (slot == null) {
          if (on) chosen.add(id); else chosen.delete(id);
        } else if (slot === 'sac') {
          if (on) sacrificeChoice = id;
          else if (sacrificeChoice === id) sacrificeChoice = null;
        } else if (slot === 'cost') {
          if (on) costChoice = id;
          else if (costChoice === id) costChoice = null;
        } else if (slot === 'stun') {
          if (on) stunChoice = id;
          else if (stunChoice === id) stunChoice = null;
        } else if (slot === 'gift') {
          if (on) giftChoice = id === 'gift-yes';
        } else if (slot === 'gift-recipient') {
          if (on) giftRecipientChoice = id;
          else if (giftRecipientChoice === id) giftRecipientChoice = null;
        } else {
          if (on) slotChoice[slot] = id;
          else if (slotChoice[slot] === id) slotChoice[slot] = null;
        }
        refresh();
      },
      // Gracz nie ma karty do pokazania — dawny `addPeek` pomijał go w ten sam
      // sposób (M206); nazwa zostaje wtedy zwykłym tekstem. M300/A1: wiersze z
      // cardId (karty rzutu, enumy z kartami) mają klikalną nazwę otwierającą
      // pełny ekran; nazwy kart z obiektów używają objectId → pełny ekran przez
      // `openCardFullscreen` (który tłumaczy objectId na cardId wewnętrznie).
      // B (2026-09-21): obiektu z zakrytej strefy nie otworzy ścieżka objectId
      // — `hiddenObjectCardId` daje wtedy kartę do podglądu po cardId.
      onOpenCard: previewCardId != null
        ? (cid) => onOpenCardByCardId?.(cid)
        : ((isPlayer(id) || id === NONE_PICK || labelOverride != null) ? null : onOpenCard),
      onHoverCard: previewCardId != null
        ? (typeof onHoverCardByCardId === 'function' ? (cid, e) => onHoverCardByCardId(cid, e) : null)
        : ((isPlayer(id) || id === NONE_PICK || labelOverride != null) ? null : onHoverCard),
      onHoverCardEnd: onHoverCardEnd ?? null,
      openCardId: previewCardId ?? null,
    });
    rows.push({ id, slot, handle });
  };

  const setStatus = (text, problem) => {
    if (!statusEl) return;
    statusEl.textContent = String(text);
    statusEl.className = problem
      ? 'picker-status multi-target-status is-problem'
      : 'picker-status multi-target-status';
  };

  const refresh = () => {
    // H: wybór stuna wygasa, gdy jego cel przestał być zaznaczony.
    if (stunKey && stunChoice != null && !stunCandidates().includes(stunChoice)) stunChoice = null;
    syncRows();
    if (xCounter) xCounter.textContent = String(xValue ?? '');
    const cmd = currentCommand();
    if (slots) {
      // Pozycje bez wyboru trzeba WYMIENIĆ — samo wyszarzone „Zatwierdź"
      // nie mówi graczowi, czego brakuje (to było sedno zgłoszenia).
      // F3: pozycja OPCJONALNA bez zaznaczenia NIE jest brakiem — to legalny
      // wariant „bez celu na tej pozycji" (B45/9).
      const missing = slotChoice
        .map((id, i) => (id == null && !plan.slotOptional?.[i] ? (slotLabels[i] ?? `cel ${i + 1}`) : null))
        .filter(Boolean);
      if (costKey && costChoice == null) missing.push(plan.costLabel ?? 'koszt');
      const missingGift = giftMissingLabel();
      if (missingGift) missing.push(missingGift);
      if (missing.length > 0) setStatus(`Brakuje: ${missing.join(', ')}`, true);
      else setStatus(cmd ? 'Wybrano komplet celów' : 'Wybór niedozwolony', !cmd);
    } else if (sacMode) {
      // M257-r5/C: status wymienia brakujące SEKCJE, nie tylko licznik.
      const sacLabel = slotLabels[1] ?? 'Poświęcenie (koszt)';
      const missing = [
        chosen.size === 0 ? (slotLabels[0] ?? 'cel') : null,
        sacrificeChoice == null ? sacLabel : null,
      ].filter(Boolean);
      if (missing.length > 0) setStatus(`Brakuje: ${missing.join(', ')}`, true);
      else setStatus(cmd ? `Wybrano: ${slotLabels[0] ?? 'cel'} + ${sacLabel}` : 'Wybór niedozwolony', !cmd);
    } else if (plan.discardMode) {
      setStatus(`Wybrano do odrzucenia: ${chosen.size} / ${plan.count}`, !cmd);
    } else if ((singleMode || keepMode || castWindowMode || buttonsMode)) {
      // M298/A: przy wyborze pojedynczym licznik „1" nic nie mówi — status
      // pokazuje WYBRANY wiersz („Wybrano: Karta:sts-target-b (Nieprzyjaciel)").
      if (cmd) {
        const picked = rows.find((row) => chosen.has(row.id));
        const label = picked?.handle?.label?.textContent ?? itemWord;
        setStatus(`Wybrano: ${label}`, false);
      } else {
        setStatus('Wskaż jeden wiersz', true);
      }
    } else if (tapXMode) {
      // Uwaga C1 właściciela (2026-09-19): status sprzęga licznik X
      // z zaznaczeniami — „wybierz dokładnie X artefaktów” (X=0 = pusto).
      // Batch 73 (Bladewheel Chariot, audyt PR #185 F-6): przy STAŁEJ liczbie
      // (`tapFixedCount`) nie ma steppera X, więc status mówi tylko o liczbie
      // zaznaczeń — inaczej ekran pokazywałby „X = null" (L29: wyciek stanu).
      const fixed = Number.isInteger(plan.tapFixedCount) ? plan.tapFixedCount : null;
      if (fixed != null) {
        if (cmd) setStatus(`Zaznaczono ${chosen.size}/${fixed} artefaktów — gotowe`, false);
        else setStatus(`Zaznacz dokładnie ${fixed} artefakty (masz ${chosen.size})`, true);
      } else if (cmd) {
        setStatus(xValue === 0
          ? 'X = 0 — aktywacja bez efektu (jałowa, ale legalna)'
          : `X = ${xValue} — zaznaczono ${chosen.size}/${xValue} artefaktów — gotowe`, false);
      } else {
        setStatus(`X = ${xValue} — zaznacz dokładnie ${xValue} artefaktów (masz ${chosen.size})`, true);
      }
    } else if (crewMode) {
      // A2: licznik progu — ile mocy zaznaczono, ile brakuje do N.
      const have = crewSelectionPower(plan, [...chosen]);
      const need = plan.neededPower;
      if (cmd) setStatus(`Moc załogi: ${have} / ≥ ${need} — gotowe`, false);
      else if (chosen.size === 0) setStatus(`Wybierz załogę o łącznej mocy ≥ ${need}`, true);
      else setStatus(`Moc załogi: ${have} / ≥ ${need} — brakuje ${need - have}`, true);
    } else if (xOnly) {
      // J: sam X — status nazywa wybraną wartość i (gdy silnik ją niesie)
      // łączny koszt wariantu, żeby gracz wiedział, ile zapłaci, zanim
      // otworzy się kreator many.
      const costPart = Number.isInteger(cmd?.cost) ? ` · koszt: ${cmd.cost} many` : '';
      setStatus(`X = ${xValue}${costPart}`, !cmd);
    } else if (costKey && costChoice == null) {
      setStatus(`Brakuje: ${plan.costLabel ?? 'koszt'}`, true);
    } else if (stunKey && chosen.size > 0 && !cmd) {
      // H: cele są, stun nie — status nazywa brakującą warstwę (nie samo „niedozwolony”).
      setStatus(`Brakuje: ${plan.stunLabel ?? 'stun'} (wskaż jeden z zaznaczonych celów)`, true);
    } else if (hasGiftDimension) {
      const missing = [];
      if (chosen.size < plan.minTargets) missing.push(plan.minTargets === 1 ? 'cel' : 'cele');
      const missingGift = giftMissingLabel();
      if (missingGift) missing.push(missingGift);
      if (missing.length > 0) setStatus(`Brakuje: ${missing.join(', ')}`, true);
      else if (cmd) setStatus('Wybrany cel i obietnica daru są legalne', false);
      else setStatus('Wybrana kombinacja nie jest dozwolona', true);
    } else if (cmd) {
      // C1 (zgłoszenie właściciela 2026-09-10): łączny koszt wariantu
      // (`cmd.cost` z silnika — np. Fireball: X + {R} + {1}/cel ponad
      // pierwszy) na żywo w statusie, żeby gracz widział, ile many będzie
      // zapłacone, zanim kliknie „Zatwierdź wybór".
      const costPart = Number.isInteger(cmd.cost) ? ` · koszt: ${cmd.cost} many` : '';
      const stunId = stunKey ? effectiveStun() : null;
      const stunPart = stunId != null ? ` · ${plan.stunLabel ?? 'stun'}: ${objectOrPlayerName(view, session, stunId)}` : '';
      setStatus(`Wybrano ${itemWord}: ${chosen.size}${plan.hasX ? ` · X = ${xValue}` : ''}${costPart}${stunPart}`, false);
    } else {
      setStatus(`Wybór niedozwolony (${itemWord}: ${chosen.size}${plan.hasX ? `, X = ${xValue}` : ''})`, true);
    }
    if (confirm) {
      confirm.disabled = !cmd;
      confirm.classList?.toggle?.('is-disabled', !cmd);
    }
  };

  if (slots) {
    // Sekcja na KAŻDĄ pozycję celu, z nagłówkiem z Oracle („twój stwór",
    // „stwór przeciwnika", „karta-stwór w grobie", „gracz"). W obrębie
    // pozycji wybór jest JEDNOKROTNY — kliknięcie zastępuje poprzedni.
    slots.forEach((ids, slotIndex) => {
      const label = slotLabels[slotIndex] ?? `cel ${slotIndex + 1}`;
      renderPickerSection(list, `${slotIndex + 1}. ${label}:`, { className: 'multi-target-slot-label' });
      for (const id of ids) addRow(id, slotIndex);
    });
  } else if (plan.chooseModesMode) {
    for (const row of plan.rows ?? []) addRow(row.id, null, { labelOverride: row.label });
  } else if (buttonsMode) {
    // A1/A2 cd.: tryb przyciskowy (wszystkie ogólne enumeracje: kolory, tryby,
    // you-may, warianty efektu, itp.) używa TEGO SAMEGO komponentu co okna
    // rzutu — wiersz z radiem + Zatwierdź, nazwa karty klikalna (bez osobnej
    // lupy 🔍). Poprzednio tu była ściana przycisków wysyłających komendę
    // natychmiast po kliknięciu — odrębny wzorzec od reszty.
    for (const row of plan.rows ?? []) addRow(row.id, null, { labelOverride: row.label, cardId: row.cardId ?? null });
  } else if (castWindowMode) {
    // M300: okno rzutu — wiersz na każdą opcję (wariant rzutu K1/K2 albo
    // odmowa); cardId wiersza daje podgląd kliknięciem w nazwę.
    for (const row of plan.rows ?? []) addRow(row.id, null, { labelOverride: row.label, cardId: row.cardId ?? null });
  } else if (keepMode) {
    // M298/A: mulligan — wiersze z ETYKIETAMI od wywołującego („Zatrzymaj
    // rękę (7 kart)” / „Weź mulligan”), nie z nazw obiektów.
    for (const row of plan.rows ?? []) addRow(row.id, null, { labelOverride: row.label });
  } else if (tapXMode) {
    // Uwaga C1 właściciela (2026-09-19): wiersz na każdy nietapnięty artefakt
    // gracza — gracz zaznacza dokładnie X (stepper nad listą, jak w crew).
    for (const id of plan.targets) addRow(id, null);
  } else if (crewMode) {
    // A2: wiersz na kandydata z jego mocą (licznik progu N); podgląd karty
    // działa jak w innych trybach (dopisek, nie labelOverride).
    for (const id of plan.targets) {
      addRow(id, null, { nameSuffix: ` (moc ${plan.powers?.[id] ?? '?'})` });
    }
  } else if (singleMode) {
    // M298/A: wybór jednego celu — po wierszu na kandydata + opcjonalny
    // wiersz odmowy („you may”: targetId null w ofercie silnika).
    for (const id of plan.targets) addRow(id, null);
    if (plan.allowNone) addRow(NONE_PICK, null, { labelOverride: plan.noneLabel ?? 'Nie wskazuj celu' });
  } else {
    // M257-r5/C: tryb poświęcenia dostaje NAGŁÓWKI sekcji (cele / ofiara).
    if (sacMode) renderPickerSection(list, `${slotLabels[0] ?? 'Cel'}:`, { className: 'multi-target-slot-label' });
    // H: warstwa 1 ma własny nagłówek — wybór celów przed warstwą stuna.
    if (stunKey) renderPickerSection(list, `${plan.targetsLabel ?? 'Cele'} (zaznacz ${range}):`, { className: 'multi-target-slot-label' });
    if (hasGiftDimension && plan.targets.length > 0) {
      const targetLabel = plan.targetsLabel
        ?? (plan.minTargets === 1 && plan.maxTargets === 1 ? 'Cel (wybierz jeden)' : `Cele (zaznacz ${range})`);
      renderPickerSection(list, `${targetLabel}:`, { className: 'multi-target-slot-label' });
    }
    for (const id of plan.targets) addRow(id, null);
  }

  // Gift (CR 702.174a): dwie niezależne opcje obietnicy, nigdy wiersz na
  // każdą parę celu i daru.
  if (giftMode) {
    renderPickerSection(list, `${plan.giftLabel ?? 'Obietnica daru'}:`, { className: 'multi-target-slot-label' });
    addRow('gift-yes', 'gift', { labelOverride: 'Tak — obiecaj dar' });
    addRow('gift-no', 'gift', { labelOverride: 'Nie — bez daru' });
  }
  // CR 702.174a: jeśli legalCommands oferuje kilku przeciwników, wybór odbiorcy
  // jest osobny od tak/nie i nie zostaje ukryty ani związany z celem.
  if (giftRecipientIds.length > 1) {
    renderPickerSection(list, `${plan.giftRecipientLabel ?? 'Odbiorca daru'} (jeśli obiecasz):`, { className: 'multi-target-slot-label' });
    for (const id of giftRecipientIds) {
      addRow(id, 'gift-recipient', { labelOverride: objectOrPlayerName(view, session, id) });
    }
  }

  // M257-r5/C: DRUGA sekcja — ofiara kosztu dodatkowego. Pule celów i ofiar
  // się nakładają (własny stwór bywa celem i kosztem), stąd wybór jedyny,
  // zakresowy (radio w grupie), a nie współdzielony z celami zbiór `chosen`.
  if (sacMode) {
    renderPickerSection(list, `${slotLabels[1] ?? 'Poświęcenie (koszt)'}:`, { className: 'multi-target-slot-label' });
    for (const id of plan.sacrifices) addRow(id, 'sac');
    // F1 (zgłoszenie właściciela 2026-11-21, Lash of the Balrog): wariant
    // „Zapłać {N} zamiast poświęcenia” to PEŁNY wiersz tej samej sekcji
    // (radio), nie Osobna lista permutacji. Komendę dobiera
    // commandForSacrificeSelection({ payAlt: true }) z legalCommands (L48).
    if (plan.altPay) {
      const amount = plan.altPayAmount != null ? `{${plan.altPayAmount}}` : 'koszt alternatywny';
      addRow(ALT_PAY_ROW_ID, 'sac', { labelOverride: `Zapłać ${amount} zamiast poświęcenia` });
    }
  }

  // Batch 62: sekcja kosztu niemanowego (np. ląd do zwrotu przy kickerze) —
  // na końcu listy, po celach; wybór jednokrotny (radio w grupie).
  if (costKey) {
    renderPickerSection(list, `${plan.costLabel ?? 'Koszt'}:`, { className: 'multi-target-slot-label' });
    for (const id of plan.costs) addRow(id, 'cost');
  }

  // H: WARSTWA 2 — stun counter na jednym z wybranych celów. Wiersze są
  // dostępne tylko dla kandydatów (patrz syncRows), więc gracz widzi, który
  // cel dostanie licznik, dopiero po zaznaczeniu go w warstwie 1.
  if (stunKey) {
    renderPickerSection(list, `${plan.stunLabel ?? 'Stun counter'} — jeden z zaznaczonych celów:`, { className: 'multi-target-slot-label' });
    for (const id of plan.stunIds) addRow(id, 'stun');
  }

  // A2-rewizja (decyzja właściciela 2026-09-12): kreator załogi startuje
  // PUSTY — jak modale czarów (Fireball, Wrap in Flames): nic wstępnie
  // zaznaczonego, gracz klika od zera, a bramka progu pilnuje sumy mocy.
  // (Celowo brak pre-checku defaultu silnika — spójność z innymi modalami.)

  if (plan.hasX) {
    const xRow = choiceNode(host, 'div', 'multi-target-x');
    choiceNode(xRow, 'span', 'multi-target-x-label', 'X:');
    const minus = choiceNode(xRow, 'button', 'ghost-btn multi-target-x-minus', '−1');
    xCounter = choiceNode(xRow, 'span', 'multi-target-x-count', String(xValue));
    const plus = choiceNode(xRow, 'button', 'ghost-btn multi-target-x-plus', '+1');
    minus.addEventListener('click', () => { if (xValue > plan.xMin) { xValue -= 1; refresh(); } });
    plus.addEventListener('click', () => { if (xValue < plan.xMax) { xValue += 1; refresh(); } });
  }

  // A1/A2 cd.: wszystkie tryby (w tym buttonsMode) mają status + „Zatwierdź”.
  statusEl = choiceNode(host, 'div', 'picker-status multi-target-status', '');
  const buttons = choiceNode(host, 'div', 'choice-request-actions');
  confirm = choiceNode(buttons, 'button', 'primary-btn multi-target-confirm', 'Zatwierdź wybór');
  confirm.type = 'button';
  confirm.disabled = true;
  confirm.addEventListener('click', () => {
    const cmd = currentCommand();
    if (cmd) onComplete(cmd);
  });
  const cancel = choiceNode(buttons, 'button', 'ghost-btn multi-target-cancel', 'Anuluj');
  cancel.type = 'button';
  cancel.addEventListener('click', () => onCancel?.());
  // M112 (oś probe): przycisk Zatwierdź zawsze ma optionKey aktualizowany
  // przez refresh() — wymagane dla sondy Żywego Testera (M104).
  refresh();
}

/** Nazwa celu: gracz („Nieprzyjaciel") albo karta na polu bitwy. */
function objectOrPlayerName(view, session, id) {
  const player = view.players?.find((pl) => pl.id === id);
  if (player) return player.name ?? id;
  return objectName(view, session, id) + controllerTag(view, id);
}

/**
 * M206 (audyt Zywym Testerem): znacznik kontrolera przy nazwie permanentu na
 * polu bitwy - " (Ty)" / " (Nieprzyjaciel)".
 *
 * Zwykle listy celow robia to od E (2026-08-11): "Rzuc: Brute Force -> cel:
 * Rat (Ty)", "-> cel: Ghost Warden (Nieprzyjaciel)" (nameOfObjectId
 * w render.js). Kreator wielocelowy tego nie dostal i przy lustrzanej planszy
 * pokazywal dwa nierozroznialne wiersze ("[ ] Squirrel", "[ ] Squirrel" -
 * jeden moj, jeden wroga). Przy Wrap in Flames ("1 obrazenie kazdemu z celow")
 * to roznica miedzy zabiciem swojego a cudzego stwora, a wiersze roznia sie
 * TYLKO ukrytym id obiektu.
 *
 * Pomijamy wlasny face-down: ma juz znacznik "(morph)", drugi nawias szumi
 * (ta sama zasada co w render.js).
 */
function controllerTag(view, id) {
  const object = (view?.zones?.battlefield ?? []).find((o) => o.id === id);
  if (!object || object.controllerId == null) return '';
  if (object.faceDown && object.cardId != null) return '';
  if (!(view.players?.length > 1)) return '';
  const controller = view.players.find((pl) => pl.id === object.controllerId);
  return ` (${controller?.name ?? object.controllerId})`;
}

export function renderDamageWizard(host, { view, session, pending, defaultCommand, onComplete, onCancel, probeKeyFor = null, onOpenCard = null, onHoverCard = null, onHoverCardEnd = null }) {
  clearChoiceElement(host);
  // W3 (CR 510.1d): ten sam wizard obsługuje podział po stronie BLOKERA (moc
  // dzielona między atakujących, których blokuje) — role odwrócone, więc wpis
  // normalizujemy: `sourceId` (stwór dzielący moc), `targets` (cele),
  // `targetKey` (pole klucza celu w komendzie), `sourceCardId` (LKI nazwy).
  // Trample istnieje tylko po stronie atakującego (CR 702.19b).
  const isBlockerSide = pending.role === 'blocker';
  const entries = pending.entries.map((entry) => (isBlockerSide
    ? { ...entry, sourceId: entry.blockerId, sourceCardId: entry.cardId, targets: entry.attackers, targetKey: 'attackerId', trample: false }
    : { ...entry, sourceId: entry.attackerId, sourceCardId: entry.attackerCardId, targets: entry.blockers, targetKey: 'blockerId' }));
  choiceNode(host, 'div', 'choice-request-intro', isBlockerSide
    ? 'Rozdziel obrażenia bojowe — przydziel moc blokera atakującym, których blokuje:'
    : 'Rozdziel obrażenia bojowe — przydziel moc atakujących blokującym:');
  const list = choiceNode(host, 'div', 'damage-wizard-list');
  const state = { entries: [], renders: [] };
  let confirm = null;
  // CR 702.19b: przydział trample jest legalny, gdy albo cała moc poszła
  // w blokerów, albo każdy blokujący dostał co najmniej lethal.
  // E8/B3 (CR 510.1a): bez trample suma MUSI równać się mocy — „niedopri-
  // dzielonej" części nie wolno zgubić (wizard dotąd bramkował tylko sufit
  // i warunek trample, przyjmując sumę < moc).
  // W5 (CR 702.19b): lethal blokera może być pokryty także przez obrażenia,
  // które przydzielają mu w tym samym kroku inni atakujący (`assignedByOthers`
  // z widoku) — inaczej wizard blokowałby legalny przydział 0 + całość na gracza.
  const trampleCovered = (entry, amounts) => entry.targets
    .every((b, idx) => b.lethalByOthers || amounts[idx] + (b.assignedByOthers ?? 0) >= b.lethal);
  const assignmentLegal = () => state.entries.every((e) => {
    const total = e.amounts.reduce((a, b) => a + b, 0);
    if (!e.trample) return total === e.power;
    return total >= e.power || trampleCovered(e, e.amounts);
  });
  const refreshConfirm = () => {
    if (!confirm) return;
    const legal = assignmentLegal();
    confirm.disabled = !legal;
    confirm.classList?.toggle?.('is-disabled', !legal);
  };

  for (const entry of entries) {
    const wrapper = choiceNode(list, 'div', 'damage-wizard-attacker');
    const trample = entry.trample ? ', trample' : '';
    // M100 (BUG A): etykieta z ŻYWEGO obiektu widoku — face-down pokazuje
    // „morph" (P/T zostają — informacja publiczna); cardId używamy dopiero,
    // gdy obiekt zniknął z widoku (LKI) albo jest odkryty.
    const liveAttackerName = objectName(view, session, entry.sourceId);
    const attackerName = liveAttackerName !== '?'
      ? liveAttackerName
      : (entry.sourceCardId ? session.nameOf(entry.sourceCardId) : '?');
    choiceNode(wrapper, 'div', 'damage-wizard-head',
      `${attackerName} (${entry.byToughness ? 'obrażenia wg wytrzymałości' : 'moc'} ${entry.power}${trample})`);
    const rows = choiceNode(wrapper, 'div', 'damage-wizard-blockers');
    // H (zgłoszenie właściciela 2026-09-25): start wizarda to plan domyślny
    // SILNIKA (defaultCommand.assignments — dokładnie ten, który bierze bot),
    // nie lokalnie liczony lethal-first. Jedno źródło prawdy: poprawka
    // jakości planu w silniku od razu poprawia i start człowieka, i grę bota.
    // Legalność startu: plan silnika jest legalny z konstrukcji (M101/B6 przy
    // trample, E8/B3 pełna suma bez trample) — gracz może go tylko świadomie
    // zmienić. Awaryjnie (brak planu w ofercie): lethal-first + reszta do
    // ostatniego — legalny start jak dotąd.
    const seedFromDefault = (() => {
      const planned = defaultCommand?.assignments?.[entry.sourceId];
      if (!Array.isArray(planned)) return null;
      const byTarget = new Map(planned.map((e) => [e?.[entry.targetKey], e?.amount]));
      if (!entry.targets.every((t) => Number.isInteger(byTarget.get(t.id)))) return null;
      return entry.targets.map((t) => byTarget.get(t.id));
    })();
    const amounts = seedFromDefault ?? entry.targets.map(() => 0);
    if (!seedFromDefault) {
      let left = entry.power;
      entry.targets.forEach((b, idx) => {
        const give = Math.min(left, b.lethal);
        amounts[idx] = give;
        left -= give;
      });
      if (!entry.trample && left > 0 && amounts.length > 0) {
        amounts[amounts.length - 1] += left;
      }
    }
    const remainingEl = choiceNode(wrapper, 'div', 'damage-wizard-remaining',
      entry.trample ? `do gracza: ${entry.power}` : '');
    const key = entry.sourceId;

    const rowHandles = [];
    const sum = () => amounts.reduce((a, b) => a + b, 0);
    // CR 510.1c: dowolny podział między blokerów, ograniczony tylko mocą.
    const canIncrease = () => sum() < entry.power;
    const render = () => {
      // odśwież liczniki w wierszach (picker liczy z tego samego modelu, co
      // pozwala +/− — `setValue` wywołuje w środku `paint()`)
      for (let idx = 0; idx < entry.targets.length; idx += 1) {
        rowHandles[idx]?.setValue(amounts[idx]);
      }
      // M101/B6 (CR 702.19b): nadmiar trample idzie na gracza DOPIERO, gdy
      // każdy bloker ma lethal — inaczej silnik odrzuci przydział. Pokazujemy
      // to wprost, zamiast pozwolić graczowi zatwierdzić nielegalny wybór.
      if (entry.trample) {
        const toPlayer = entry.power - sum();
        remainingEl.textContent = toPlayer > 0 && !trampleCovered(entry, amounts)
          ? 'do gracza: 0 — najpierw przydziel śmiertelne obrażenia każdemu blokującemu'
          : `do gracza: ${toPlayer}`;
      } else {
        remainingEl.textContent = '';
      }
      refreshConfirm();
      // M136: po zmianie przydziału klucz sondy musi opisywać NOWY stan.
      if (typeof host.__refreshDamageProbeKey === 'function') host.__refreshDamageProbeKey();
    };
    // Kolejność wierszy to wygoda UI i kolejność domyślnego przydziału,
    // nie wymóg lethal-first. CR 510.1c pozwala dzielić obrażenia dowolnie.
    const swapBlockerOrder = (idx, targetIdx) => {
      const list = entry.targets;
      const am = amounts;
      [list[idx], list[targetIdx]] = [list[targetIdx], list[idx]];
      [am[idx], am[targetIdx]] = [am[targetIdx], am[idx]];
      buildRows();
      render();
    };
    const buildRows = () => {
      // Wyczyść wiersze blokerów przed przebudową. `innerHTML = ''` działa
      // i w przeglądarce, i w stubach MiniEl testów (nie każda ma
      // replaceChildren).
      rows.innerHTML = '';
      rowHandles.length = 0;
      entry.targets.forEach((b, idx) => {
        const liveBlockerName = objectName(view, session, b.id);
        const blockerName = liveBlockerName !== '?'
          ? liveBlockerName
          : (b.cardId ? session.nameOf(b.cardId) : '?');
        // M292: wiersz-stepper z `src/table/picker.js` — te same 44 px, ten sam
        // licznik i TA SAMA klikalna nazwa co w kreatorze wielocelowym, walce i
        // podziale obrażeń. Przed tym commitem ten ekran był jedynym w todo-stole,
        // który nie przyjmował `onOpenCard` (uwaga właściciela: „elastyczne
        // komponenty z parametrami, nie równoległe funkcje" — konwencja była
        // złamana dokładnie w jednym miejscu i nikt jej nie pilnował).
        // W5 (CR 702.19b/702.2c): gracz musi WIDZIEĆ, dlaczego bramka pozwala
        // przydzielić mniej niż „śmiertelne" — lethal tego blokera pokrywają
        // obrażenia przydzielane mu w tym samym kroku przez inne stwory (albo
        // niezerowy przydział od źródła z deathtouch). Bez tej informacji
        // poluzowanie bramki wyglądałoby na błąd UI.
        const othersNote = (b.assignedByOthers ?? 0) > 0 || b.lethalByOthers
          ? `, od innych w tym kroku: ${b.assignedByOthers ?? 0}${b.lethalByOthers ? ' (śmiertelne pokryte)' : ''}`
          : '';
        const handle = renderPickerRow(rows, {
          id: b.id,
          kind: 'stepper',
          label: `${blockerName} (wytrz. ${b.toughness}${b.damage ? `, obrażenia ${b.damage}` : ''}, śmiertelne ${b.lethal}${othersNote})`,
          min: 0,
          max: entry.power,
          rowClassName: 'damage-wizard-row',
          nameClassName: 'damage-wizard-name',
          valueClassName: 'damage-wizard-amount',
          decClassName: 'ghost-btn damage-wizard-minus',
          incClassName: 'ghost-btn damage-wizard-plus',
          canDecrement: () => amounts[idx] > 0,
          canIncrement: () => canIncrease(idx),
          onStep: (delta) => {
            if (delta < 0) {
              if (amounts[idx] <= 0) return;
              amounts[idx] -= 1;
            } else {
              if (!canIncrease(idx)) return;
              amounts[idx] += 1;
            }
            render();
          },
          onOpenCard: typeof onOpenCard === 'function' ? (oid) => onOpenCard(oid) : null,
          onHoverCard: typeof onHoverCard === 'function' ? (oid, e) => onHoverCard(oid, e) : null,
          onHoverCardEnd: typeof onHoverCardEnd === 'function' ? onHoverCardEnd : null,
        });
        if (handle.label?.dataset && b.cardId) handle.label.dataset.objectId = b.id;
        rowHandles[idx] = handle;
        // ↑/↓ (kolejność przydziału, M150/B) jadą w tym samym wierszu, w
        // hakcie `actions`, który picker oddaje wywołującemu na własne kontrolki.
        const up = choiceNode(handle.actions, 'button', 'ghost-btn damage-wizard-up', '↑');
        up.type = 'button';
        up.title = 'Przesuń wyżej w kolejności przydziału';
        up.addEventListener('click', () => { if (idx > 0) swapBlockerOrder(idx, idx - 1); });
        const down = choiceNode(handle.actions, 'button', 'ghost-btn damage-wizard-down', '↓');
        down.type = 'button';
        down.title = 'Przesuń niżej w kolejności przydziału';
        down.addEventListener('click', () => { if (idx < entry.targets.length - 1) swapBlockerOrder(idx, idx + 1); });
      });
    };
    buildRows();
    state.entries.push({
      sourceId: key, targets: entry.targets ?? entry.blockers, targetKey: entry.targetKey, amounts,
      trample: Boolean(entry.trample), power: entry.power,
    });
    state.renders.push(render);
    render(); // stan początkowy (0 obrażeń) — także komunikat trample
  }

  const actions = choiceNode(host, 'div', 'choice-request-options');
  confirm = choiceNode(actions, 'button', 'action choice-request-option damage-wizard-confirm', 'Zatwierdź przydział');
  confirm.type = 'button';
  // M136 (backlog: „damage wizard poza osią noop"): wizard BUDUJE komendę ze
  // stepperów, więc — jak walka przed M112 — przycisk zatwierdzenia nie miał
  // `data-option-key` i sonda „oferta bez skutku" w ogóle go nie widziała.
  // Cały przydział obrażeń był poza pomiarem Żywego Testera. Klucz liczymy
  // z BIEŻĄCEGO stanu stepperów i odświeżamy po każdej zmianie, żeby tester
  // mierzył dokładnie tę komendę, którą za chwilę wyśle gracz.
  const pendingDamageCommand = () => {
    const assignments = {};
    for (const e of state.entries) {
      assignments[e.sourceId] = e.targets.map((target, idx) => ({
        [e.targetKey]: target.id, amount: e.amounts[idx],
      }));
    }
    return { type: 'resolve_damage_assignment', playerId: view.playerId, assignments };
  };
  const refreshDamageProbeKey = () => {
    if (!probeKeyFor || !confirm.dataset) return;
    const key = probeKeyFor(pendingDamageCommand());
    if (key) confirm.dataset.optionKey = key;
  };
  host.__refreshDamageProbeKey = refreshDamageProbeKey;
  refreshDamageProbeKey();
  refreshConfirm();
  confirm.addEventListener('click', () => {
    if (!assignmentLegal()) return; // CR 702.19b — silnik i tak by odrzucił
    const assignments = {};
    for (const e of state.entries) {
      assignments[e.sourceId] = e.targets.map((b, idx) => ({ [e.targetKey]: b.id, amount: e.amounts[idx] }));
    }
    onComplete?.({ type: 'resolve_damage_assignment', playerId: view.playerId, assignments });
  });
  if (defaultCommand) {
    // M251 (audyt Żywym Testerem, w8): etykieta mówiła „Domyślnie
    // (lethal-first)" — żargon implementacji na stole gracza (polski opis,
    // oś 2). Przycisk stosuje silnikowy przydział domyślny: każdy kolejny
    // bloker dostaje lethal przed następnym — to polityka domyślna,
    // nie ograniczenie legalnego podziału gracza (CR 510.1c).
    // W3 (CR 510.1d): wizard obsługuje obie role, więc etykieta też musi — przy
    // podziale BLOKERA celami są atakujący, a „po kolei blokerów” opisywało cudzą
    // sytuację (pomiar 2026-09-12: intro było role-aware, ten przycisk nie).
    const def = choiceNode(actions, 'button', 'action choice-request-option damage-wizard-default',
      isBlockerSide
        ? 'Użyj domyślnego przydziału (zabójcze obrażenia po kolei atakujących)'
        : 'Użyj domyślnego przydziału (zabójcze obrażenia po kolei blokerów)');
    def.type = 'button';
    def.addEventListener('click', () => onComplete?.(defaultCommand));
  }
  if (onCancel) renderPickerCancel(host, { onClick: () => onCancel() });
  return host;
}

/**
 * M241 (zgłoszenie J/K/L): koszt Escape — „wygnij N innych kart z własnego
 * grobu”. Dawniej UI pokazywało enumerację podzbiorów C(n,k) × cele (Sleep
 * of the Dead przy 9 kartach w grobie → 80+ wierszy) z WPIEKANYM celem —
 * zgłaszane: „kombinacje dziesiątek kart” i „Sweet Oblivion millował
 * sam siebie” (pierwszy cel z enumeracji).
 *
 * Teraz (jak inne dobrze zakodowane decyzje tego typu): niestała lista
 * legalnych kandydatów jako ptaszki, „Zatwierdź” wolne dopiero przy
 * dokładnie N zaznaczonych. Komenda składana z wyboru gracza —
 * silnik waliduje niezależnie (L48: oferta i protokół zgodne).
 *
 * Ptaszek = „wygnij tę kartę” (koszt), odznaczenie cofa — wiersze
 * klikalne całą nazwą; lupa (onOpenCard) jak w innych wizardach.
 */
export function renderEscapeExileWizard(host, { candidates, exileCount, sourceName, manaCost, onComplete, onCancel, onOpenCard, onHoverCard = null, onHoverCardEnd = null, playerId = null }) {
  clearChoiceElement(host);
  const picked = new Set();
  const intro = choiceNode(host, 'div', 'choice-request-intro');
  const countN = `${exileCount} ${polishPluralCount(exileCount, 'kartę', 'karty', 'kart')}`;
  intro.textContent = (sourceName ? `${sourceName} — ` : '')
    + `Ucieczka (Escape): zaznacz ${countN} do wygnania z własnego grobu`
    + (Number.isInteger(manaCost) ? ` (pozostały koszt: ${manaCost} many)` : '');
  const progress = choiceNode(host, 'div', 'escape-exile-progress', `Wybrano 0 z ${exileCount}`);
  const list = choiceNode(host, 'div', 'escape-exile-list');
  const buttons = choiceNode(host, 'div', 'choice-request-buttons');
  const confirm = choiceNode(buttons, 'button', 'primary-btn escape-exile-confirm', 'Zatwierdź');
  confirm.disabled = true;
  const cancel = choiceNode(buttons, 'button', 'secondary-btn', 'Anuluj');
  cancel.addEventListener('click', () => { if (onCancel) onCancel(); });

  const refresh = () => {
    progress.textContent = `Wybrano ${picked.size} z ${exileCount}`;
    confirm.disabled = picked.size !== exileCount;
    // Klucz sondy aktualizuje się po każdej zmianie — jak w M112.
    if (playerId) {
      const ids = [...picked].sort();
      confirm.dataset.optionKey = commandOptionKey({ type: 'resolve_escape_exile', playerId, exileIds: ids });
    }
  };
  confirm.addEventListener('click', () => {
    if (confirm.disabled) return;
    onComplete([...picked].sort());
  });

  for (const candidate of candidates) {
    // M288/A: te same wiersze co w wizardzie walki i kreatorze celów — przez
    // wspólny picker. Osobny przycisk podglądu 🔍 zniknął: nazwa karty
    // otwiera pełny ekran (jedna konwencja dla wszystkich kreatorów).
    renderPickerRow(list, {
      id: candidate.cardId ?? candidate.id,
      label: candidate.name ?? candidate.id,
      rowClassName: 'escape-exile-row',
      toggleClassName: 'escape-exile-toggle',
      nameClassName: 'escape-exile-name',
      onToggle: (on) => {
        if (on) picked.add(candidate.id); else picked.delete(candidate.id);
        refresh();
      },
      onOpenCard: typeof onOpenCard === 'function' ? (cardId) => onOpenCard(cardId) : undefined,
      onHoverCard: typeof onHoverCard === 'function' ? (cardId, e) => onHoverCard(cardId, e) : undefined,
      onHoverCardEnd: typeof onHoverCardEnd === 'function' ? onHoverCardEnd : undefined,
    });
  }
  refresh();
  return host;
}

/**
 * Batch 57/B4 (Delve, CR 702.66 — Hooting Mandrills): koszt rzutu wybiera się
 * ptaszkami z listy kart WŁASNEGO grobu, ale — inaczej niż Escape (M241) —
 * liczba kart jest DOWOLNA (0..limit), bo każda wygnana karta pokrywa `{1}`
 * części generycznej (ruling KTK 2021-03-19: nigdy więcej niż część
 * generyczna). Wizard pokazuje koszt pozostały po wygnaniu i blokuje
 * „Zatwierdź” dla liczby, której płatność odrzuci (L48: oferta = protokół),
 * a listę opłacalnych liczb dostaje w `affordableCounts`.
 *
 * Ptaszek = „wygnij tę kartę” (koszt), odznaczenie cofa — wiersze klikalne
 * całą nazwą; lupa (onOpenCard) jak w innych wizardach.
 */
export function renderDelveExileWizard(host, { candidates, maxExile, affordableCounts = null, sourceName, manaCost, onComplete, onCancel, onOpenCard, onHoverCard = null, onHoverCardEnd = null, playerId = null }) {
  clearChoiceElement(host);
  const picked = new Set();
  const affordable = new Set(Array.isArray(affordableCounts) && affordableCounts.length > 0
    ? affordableCounts
    : Array.from({ length: maxExile + 1 }, (_, i) => i));
  const baseMana = Number.isInteger(manaCost) ? manaCost : null;
  const intro = choiceNode(host, 'div', 'choice-request-intro');
  intro.textContent = (sourceName ? `${sourceName} — ` : '')
    + `Delve: wygnij dowolną liczbę kart z własnego grobu (0–${maxExile}); każda pokrywa {1} kosztu.`;
  const progress = choiceNode(host, 'div', 'delve-exile-progress', `Wybrano 0 z ${maxExile}`);
  const hint = choiceNode(host, 'div', 'delve-exile-hint');
  const list = choiceNode(host, 'div', 'delve-exile-list');
  const buttons = choiceNode(host, 'div', 'choice-request-buttons');
  const confirm = choiceNode(buttons, 'button', 'primary-btn delve-exile-confirm', 'Zatwierdź');
  const cancel = choiceNode(buttons, 'button', 'secondary-btn', 'Anuluj');
  cancel.addEventListener('click', () => { if (onCancel) onCancel(); });

  const affordableNow = () => affordable.has(picked.size);
  const refresh = () => {
    const left = baseMana == null ? null : baseMana - picked.size;
    progress.textContent = `Wybrano ${picked.size} z ${maxExile}`
      + (left == null ? '' : ` (pozostały koszt: ${left} many)`);
    const legal = affordableNow();
    confirm.disabled = !legal;
    hint.textContent = legal ? '' : 'Za mało many na tyle wygnania — wygnij więcej kart albo wybierz inną liczbę.';
    // Klucz sondy aktualizuje się po każdej zmianie — jak w M112.
    if (playerId) {
      const ids = [...picked].sort();
      confirm.dataset.optionKey = commandOptionKey({ type: 'resolve_delve_exile', playerId, exileIds: ids });
    }
  };
  confirm.addEventListener('click', () => {
    if (confirm.disabled) return;
    onComplete([...picked].sort());
  });

  for (const candidate of candidates) {
    renderPickerRow(list, {
      id: candidate.cardId ?? candidate.id,
      label: candidate.name ?? candidate.id,
      rowClassName: 'delve-exile-row',
      toggleClassName: 'delve-exile-toggle',
      nameClassName: 'delve-exile-name',
      onToggle: (on) => {
        if (on) picked.add(candidate.id); else picked.delete(candidate.id);
        refresh();
      },
      onOpenCard: typeof onOpenCard === 'function' ? (cardId) => onOpenCard(cardId) : undefined,
      onHoverCard: typeof onHoverCard === 'function' ? (cardId, e) => onHoverCard(cardId, e) : undefined,
      onHoverCardEnd: typeof onHoverCardEnd === 'function' ? onHoverCardEnd : undefined,
    });
  }
  refresh();
  return host;
}

/**
 * A (zlecenie właściciela 2026-09-12): WSADOWY kreator szukania w bibliotece.
 *
 * Łańcuch szukań o identycznych parametrach (Springbloom Druid / Roiling
 * Regrowth — „up to two basic lands") to JEDEN zamiar gracza („znajdź dwa
 * lądy"), a otwierał DWA modale pojedynczego wyboru pod rząd. Ten kreator
 * zbiera całość naraz: wiersz-stepper na distinct kartę (oferty silnika
 * dedupują po cardId, M122/#2), łącznie do plan.maxPicks. Zatwierdzenie
 * zwraca listę cardId z krotnościami (np. ['forest','forest']), a pętla
 * w main.js składa ją w sekwencję legalnych komend (po jednej na krok).
 * 0 wyborów = rezygnacja z CAŁEGO szukania (dozwolona tylko gdy krok 0
 * jest opcjonalny — plan.minPicks pilnuje kroku obowiązkowego).
 * Wiersze buduje wywołujący (plan.rows: [{cardId, count}]) — ten sam wzorzec
 * co mulliganKeep/castWindow. Nazwa wiersza otwiera pełny ekran po cardId (M201/C2).
 */
export function renderSearchBatchWizard(host, { view, session, plan, commands, sourceName = null, intro = null, onComplete, onCancel, onOpenCardByCardId = null, onHoverCardByCardId = null, onHoverCardEnd = null }) {
  clearChoiceElement(host);
  const rows = plan.rows ?? [];
  const maxPicks = plan.maxPicks;
  const minPicks = plan.minPicks ?? 0;
  choiceNode(host, 'div', 'choice-request-intro',
    intro ?? `${sourceName ? `${sourceName} — ` : ''}wskaż do ${maxPicks} ${polishPluralCount(maxPicks, 'karty', 'karty', 'kart')} (łącznie ze wszystkich szukań):`);
  const list = choiceNode(host, 'div', 'search-batch-list picker-list');
  const amounts = rows.map(() => 0);
  const handles = [];
  let confirm = null;
  let statusEl = null;
  const total = () => amounts.reduce((a, b) => a + b, 0);
  const legal = () => total() >= minPicks && total() <= maxPicks;
  // M292: ten sam predykat rządzi akcją i stanem `disabled` (jak w podziale
  // obrażeń) — widełki nie rozjadą się z wizualnym stanem przycisków.
  const canGive = (idx) => total() < maxPicks && amounts[idx] < rows[idx].count;
  const setStatus = (text, problem) => {
    if (!statusEl) return;
    statusEl.textContent = String(text);
    statusEl.className = problem
      ? 'picker-status search-batch-status is-problem'
      : 'picker-status search-batch-status';
  };
  const refresh = () => {
    rows.forEach((row, idx) => { handles[idx]?.setValue(amounts[idx]); });
    const n = total();
    if (n < minPicks) setStatus(`Wskaż co najmniej ${minPicks} ${polishPluralCount(minPicks, 'kartę', 'karty', 'kart')} (szukanie obowiązkowe)`, true);
    else if (n === 0) setStatus('Wybrano: 0 (puste = rezygnacja z szukania)', false);
    else setStatus(`Wybrano: ${n} / ${maxPicks}`, false);
    if (confirm) {
      const ok = legal();
      confirm.disabled = !ok;
      confirm.classList?.toggle?.('is-disabled', !ok);
    }
  };
  rows.forEach((row, idx) => {
    const name = session.nameOf(row.cardId)
      + (row.count > 1 ? ` (×${row.count} w bibliotece)` : '');
    const handle = renderPickerRow(list, {
      id: row.cardId,
      kind: 'stepper',
      label: name,
      min: 0,
      max: row.count,
      rowClassName: 'search-batch-row',
      nameClassName: 'search-batch-name',
      valueClassName: 'search-batch-count',
      decClassName: 'ghost-btn search-batch-minus',
      incClassName: 'ghost-btn search-batch-plus',
      canDecrement: () => amounts[idx] > 0,
      canIncrement: () => canGive(idx),
      onStep: (delta) => {
        const next = amounts[idx] + delta;
        if (next < 0) return;
        if (delta > 0 && !canGive(idx)) return;
        amounts[idx] = next;
        refresh();
      },
      onOpenCard: typeof onOpenCardByCardId === 'function' ? (cid) => onOpenCardByCardId(cid) : null,
      onHoverCard: typeof onHoverCardByCardId === 'function' ? (cid, e) => onHoverCardByCardId(cid, e) : null,
      onHoverCardEnd: typeof onHoverCardEnd === 'function' ? onHoverCardEnd : null,
      openCardId: row.cardId,
    });
    handles[idx] = handle;
  });
  statusEl = choiceNode(host, 'div', 'picker-status search-batch-status', '');
  const buttons = choiceNode(host, 'div', 'choice-request-actions');
  confirm = choiceNode(buttons, 'button', 'primary-btn search-batch-confirm', 'Zatwierdź wybór');
  confirm.disabled = !legal();
  confirm.addEventListener('click', () => {
    if (!legal()) return;
    const picks = [];
    rows.forEach((row, idx) => {
      for (let k = 0; k < amounts[idx]; k += 1) picks.push(row.cardId);
    });
    onComplete(picks);
  });
  const cancel = choiceNode(buttons, 'button', 'ghost-btn', 'Anuluj');
  cancel.addEventListener('click', () => onCancel?.());
  refresh();
}
