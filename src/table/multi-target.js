import { discardCommandForSelection } from '../protocol/discard-choice.js';
import { targetCommandForSelection, targetSlotPool, withAmongTarget } from '../protocol/target-choice.js';
import { paymentCommandForSelection, sacrificeCommandForSelection } from '../protocol/payment-choice.js';
/**
 * M195/C + C1 (uwagi właściciela): WIELOCELOWOŚĆ JAKO LISTA WYBORU.
 *
 * Zgłoszenie:
 *   „Fireball — mam 95 kombinacji obrażeń. Kompletnie bez sensu. To powinno
 *    być zrobione na zasadzie listy legalnych celów do wyboru (ptaszek)
 *    i osobnego licznika +- do określenia obrażeń (X) i kosztu czaru.
 *    Po zatwierdzeniu silnik sprawdza czy wybór jest legalny."
 *   „Wrap in Flames — zamiast 50 kombinacji lista legalnych celów
 *    z możliwością dodania ptaszka i potem sprawdzeniem legalności."
 *
 * Silnik enumeruje KAŻDĄ kombinację celów i wartości X jako osobną legalną
 * komendę (kartezjański iloczyn). To poprawne dla botów — one wybierają
 * z listy — ale dla człowieka panel zamieniał się w ścianę setek przycisków
 * („95 kombinacji", zmierzone 232 przy 4 stworach i 8 lądach).
 *
 * Ten moduł NIE zmienia silnika ani protokołu: czyta gotowe komendy
 * i wyprowadza z nich niezależne wymiary decyzji — cele, X, dodatkowe koszty,
 * stun i obietnicę daru. Po zaznaczeniu wracamy do TEJ SAMEJ komendy z
 * legalCommands. Wyjątek: podziały obrażeń mają ziarna, więc UI konstruuje
 * wybrany podział z jednolitego szablonu i kandydatów; execute ponownie
 * sprawdza legalność i płatność (L48).
 */

/**
 * Kanoniczny klucz zbioru celów — kolejność zaznaczania jest nieistotna.
 *
 * F-4 (audyt PR #136, żywy Tester seed 78): klucz LICZY TYLKO REALNE CELE.
 * Pozycje opcjonalne (Batch 45 i 59: „up to one/three target …") są w wektorze
 * komendy zapisane jako `null`, więc dawniej wybór „gracz + 2 karty" dawał key
 * "a|b|p2", a wariant silnika "a|b|null|p2" — `commandForSelection` nie szukał
 * żadnego dopasowania, „Zatwierdź" gasł, a karta z oferty silnika była nie do
 * zagrania z UI (Memory's Journey). Jedno miejsce (L41): wszystkie tryby
 * (worki, poświęcenie, `targetIds`) przechodzą przez tę składankę.
 */
function targetKey(targets) {
  return [...(targets ?? [])].filter((id) => id != null).sort().join('|');
}

/**
 * Wspólna straż dla planów, które nie mają osobnego wymiaru daru. Gift jest
 * wyborem rzutu (CR 702.174a), więc te plany nie mogą po cichu spłaszczyć
 * wariantów `gifted` / `giftRecipientId` do jednej komendy.
 */
function uniformGiftOf(list) {
  return new Set((list ?? []).map((cmd) => `${Boolean(cmd?.gifted)}:${cmd?.giftRecipientId ?? ''}`)).size <= 1;
}

/**
 * Wymiar Gift z legalnych komend. Obietnica (tak/nie) jest niezależna od celu;
 * w grach wieloosobowych wybór odbiorcy też pozostaje jawny, zamiast
 * arbitralnie brać pierwszego przeciwnika. `null` odbiorca jest akceptowany,
 * gdy to jedyna postać w legalnych komendach (silnik sam rozstrzyga 1v1).
 */
function giftDimensionOf(list) {
  const giftValues = [...new Set((list ?? []).map((cmd) => Boolean(cmd?.gifted)))];
  const giftRecipientIds = [];
  for (const cmd of list ?? []) {
    if (!cmd?.gifted) continue;
    const recipientId = cmd.giftRecipientId ?? null;
    if (!giftRecipientIds.includes(recipientId)) giftRecipientIds.push(recipientId);
  }
  const giftMode = giftValues.length > 1;
  const recipientMode = giftRecipientIds.length > 1;
  if (!giftMode && !recipientMode) return null;
  // Nie ukrywaj wariantu bez jawnego odbiorcy, jeżeli występuje obok innych
  // odbiorców: nie da się go bezpiecznie przedstawić jako wybór przeciwnika.
  if (recipientMode && giftRecipientIds.includes(null)) return null;
  return {
    giftMode,
    giftDefault: giftMode ? null : giftValues[0],
    giftRecipientIds,
    giftLabel: 'Obietnica daru',
    giftRecipientLabel: 'Odbiorca daru',
  };
}

/**
 * Plan wyboru dla grupy wariantów tego samego rzutu albo null, gdy grupa nie
 * jest „wielowymiarowa" (zwykły czar celowany radzi sobie listą celów).
 *
 * Zwraca:
 *  - `targets`   — pełna lista celów, jakie da się zaznaczyć (suma wariantów),
 *  - `minTargets`/`maxTargets` — ile celów wolno wskazać („up to three"),
 *  - `hasX`, `xMin`, `xMax` — czy jest licznik X i w jakim zakresie;
 *  - `giftMode` / `giftRecipientIds` — obietnica daru (tak/nie) i, gdy
 *    potrzeba, odbiorca; obie decyzje są oddzielone od wyboru celów.
 */
// Permanent z samym X nie ma `targets`. Tylko znany, prosty kształt:
// nie wolno ukryć innych decyzji (kicker, koszt alternatywny, cel itd.).
export function isPlainPermanentXCommand(cmd) {
  return cmd?.type === 'cast_permanent' && Number.isInteger(cmd.xValue) && cmd.xValue >= 0
    && Object.keys(cmd).every((key) => ['type', 'playerId', 'objectId', 'xValue'].includes(key));
}

export function multiTargetPlanOf(commands) {
  const all = commands ?? [];
  if (all.length > 0 && all.every(isPlainPermanentXCommand)
    && all.every((cmd) => cmd.objectId === all[0].objectId && cmd.playerId === all[0].playerId)) {
    const values = all.map((cmd) => cmd.xValue);
    return { targets: [], minTargets: 0, maxTargets: 0, hasX: true, xOnly: true,
      xMin: Math.min(...values), xMax: Math.max(...values), slots: null,
      objectId: all[0].objectId, type: all[0].type, modeIndex: null };
  }
  const list = all.filter((cmd) => cmd && Array.isArray(cmd.targets));
  // „Up to N target …” jednego słowa (`packed`): wór z puli, N wymiennych
  // miejsc, opcjonalnie „one of them” (stun) z wybranych — jeden plan,
  // komenda budowana z zaznaczenia (decyzja właściciela 2026-12-04).
  if (all.length === 1 && list.length === 1 && list[0].targetChoice?.packed) {
    const seed = list[0];
    const d = seed.targetChoice;
    const pool = [...d.slots[0]];
    return {
      targets: pool,
      minTargets: d.slots.filter((_, i) => !d.optional?.[i]).length,
      maxTargets: d.slots.length,
      hasX: false, xOnly: false, xMin: null, xMax: null,
      slots: null,
      ...(d.amongTargets === 'stunTargetId' ? { stunKey: 'stunTargetId', stunIds: pool, stunLabel: 'Stun counter' } : {}),
      slotOptional: null,
      objectId: seed.objectId,
      type: seed.type,
      modeIndex: seed.modeIndex ?? null,
    };
  }
  // Jedno ziarno z deskryptorem kilku pozycji też jest planem (pule per
  // pozycja); jedno ziarno jednej pozycji obsługuje plan pojedynczego celu.
  const seededSlots = descriptorSlotsOf(list);
  if (list.length < 2 && !(seededSlots && seededSlots.length >= 2)) return null;
  // M300 (audyt okien rzutu): plan nie może POWSTAĆ z podzbioru opcji —
  // okno rzutu z odmową (decline/cast:false) i wariantami celowanymi
  // dawało kreator wielocelowy BEZ wiersza odmowy (zmierzone: Vaan + czar
  // z {X}). Jeżeli którakolwiek opcja nie niesie `targets`, ta rodzina ma
  // własny kształt (okna rzutu → castWindowPlanOf, fallback → przyciski).
  if (list.length !== all.length) return null;
  // Tryb modalny musi już być rozstrzygnięty (castModePlanOf otwiera kolejny
  // wybór dla wybranego trybu); ten kreator nie dopasowuje `modeIndex`.
  if (new Set(list.map((cmd) => cmd.modeIndex ?? null)).size > 1) return null;

  const xValues = [...new Set(list.map((cmd) => cmd.xValue).filter((x) => Number.isInteger(x)))]
    .sort((a, b) => a - b);
  const hasX = xValues.length > 1;

  const sizes = [...new Set(list.map((cmd) => cmd.targets.length))];
  const multiTarget = sizes.some((size) => size !== sizes[0]) || sizes[0] > 1;
  // F-4 (audyt PR #136): ile celów GRACZ NAPRAWDĘ zaznacza — padding `null`
  // pozycji opcjonalnych nie jest celem. Detekcja „czy to wielowymiarowe” i
  // rozbicie na pozycje zostają na długości wektora (żadna inna karta nie
  // zmienia kształtu panelu), a widełki etykiety/limitu — na liczbie realnej.
  const realSizes = seededSlots
    ? [seededSlots.length - seededSlots.filter((_, i) => descriptorSlotOptional(list, i)).length, descriptorMaxTargets(list)]
    : [...new Set(list.map((cmd) => cmd.targets.filter((id) => id != null).length))];

  // Batch 62 (Chocobo Kick): trzeci wymiar — NIEMANOWY koszt kickera „zwróć
  // ląd" (`kickerLandId`). Silnik enumeruje iloczyn (cele × ląd), a kreator
  // dostaje osobną sekcję z lądami; bez niej zatwierdzenie brałoby pierwszy
  // pasujący wariant, czyli ląd wybrany „za gracza".
  const cost = costDimensionOf(list);
  // H (zgłoszenie testera, Aerith Rescue Mission „Schody”): warstwa 2 —
  // który z WYBRANYCH celów dostaje stun counter. Wymiar z komend (cele ×
  // stun), nie z karty (ADR 0002).
  const stun = stunDimensionOf(list);
  // Gift (CR 702.174a): osobna decyzja rzutu, niezależna od celu. Planujemy ją
  // z legalnych komend zamiast generować jeden wiersz na każdą permutację.
  const gift = giftDimensionOf(list);

  // Bez żadnego z tych wymiarów to zwykła lista celów (Shock: jedna komenda
  // na cel) — panel pokazuje ją od dawna poprawnie, nie ma czego zastępować.
  if (!hasX && !multiTarget && !cost && !gift) return null;

  const targets = [];
  for (const cmd of list) {
    // F-4: pusta pozycja opcjonalna (`null`) NIE jest kandydatem — bez tego do
    // worka trafiał pusty wiersz, którego żaden wybór nie dotyczył.
    for (const id of cmd.targets) if (id != null && !targets.includes(id)) targets.push(id);
  }
  // Ziarna: kandydaci = pule deskryptora (nie tylko cele ziarna).
  for (const pool of seededSlots ?? []) for (const id of pool) if (!targets.includes(id)) targets.push(id);

  // M328 (audyt PR #102, F8): `targetSlotsOf` przechodzi po WSZYSTKICH
  // wariantach i pozycjach, a tu wołano go trzy razy pod rząd (raz dla pola
  // `slots`, dwa dla `slotOptional`) — trzykrotna praca przy każdym
  // zbudowaniu planu, przy czym dwa wywołania liczyły DOKŁADNIE to samo.
  // Jedno wyliczenie, jedno źródło wartości (L41).
  const slots = targetSlotsOf(list, sizes);
  const slotOptional = slots
    ? [...slots.keys()].map((i) => (seededSlots
      ? descriptorSlotOptional(list, i)
      : list.some((cmd) => cmd.targets[i] == null)))
    : null;

  return {
    targets,
    minTargets: Math.min(...realSizes),
    maxTargets: Math.max(...realSizes),
    hasX,
    // J (uwaga właściciela 2026-09-23c, Epic Experiment): grupa, w której
    // JEDYNĄ decyzją jest X (brak celów) — kreator pokazuje sam stepper,
    // a nie „zaznacz cele (0) oraz wartość X".
    xOnly: hasX && targets.length === 0,
    xMin: hasX ? xValues[0] : null,
    xMax: hasX ? xValues[xValues.length - 1] : null,
    // M207: rozbicie na POZYCJE CELU (patrz `targetSlotsOf`) albo null, gdy
    // czar bierze jednorodną listę („dowolna liczba celów").
    slots,
    // Wymiar kosztu (`costKey`/`costs`/`costLabel`) albo brak pól.
    ...(cost ?? {}),
    // H: warstwa stuna (`stunKey`/`stunIds`/`stunLabel`) albo brak pól.
    ...(stun ?? {}),
    // Gift (CR 702.174a): obietnica tak/nie i osobna pula odbiorców (wieloosobowa).
    ...(gift ?? {}),
    // F3 (Żywy Tester, sesja 01a07711): pozycja OPCJONALNA („up to one target",
    // B45/9 — Assert Perfection) bywa w komendach silnika `null` na tej pozycji.
    // Deskryptor czytany z KOMEND (silnik = źródło prawdy), nie z karty —
    // kreator i tak nie zna rejestru. Pozycja opcjonalna bez zaznaczenia
    // mapuje się w kreatorze na ten właśnie wariant `null`.
    slotOptional,
    // Wspólne pola komendy — UI potrzebuje ich do opisu (nazwa karty, tryb).
    objectId: list[0].objectId,
    type: list[0].type,
    modeIndex: list[0].modeIndex ?? null,
  };
}

/**
 * M207 (audyt rozgrywek): czar o KILKU RÓŻNYCH pozycjach celu — „target
 * creature you control … target creature an opponent controls" (Knockout
 * Maneuver), „target creature card from your graveyard … target player"
 * (Grave Exchange).
 *
 * Silnik enumeruje iloczyn kartezjański pozycji, więc pozycja jest zapisana
 * w KOLEJNOŚCI tablicy `targets` (indeks = numer pozycji z `spell.targets`).
 * Płaska lista „zaznacz cele (2)" tę informację gubiła: gracz dostawał jeden
 * wór z kartą z grobu i dwoma graczami, w kolejności wynikającej z porządku
 * odkrywania, i mógł zaznaczyć dwie pozycje z tej samej szufladki. Wybór był
 * wtedy nielegalny (`commandForSelection` → null), a jedyną informacją zwrotną
 * pozostawało wyszarzone „Zatwierdź" — bez słowa, CZEGO brakuje.
 *
 * Zwraca tablicę zbiorów kandydatów (po jednym na pozycję) albo null, gdy
 * rozbicie nie ma sensu:
 *  - warianty mają RÓŻNE długości („up to three" — pozycje są wymienne),
 *  - któraś pozycja dzieli kandydatów z inną (lista jednorodna: Fireball
 *    „any number of targets" — tam wór jest poprawną formą).
 */
/** Pule per pozycja z deskryptora celów, gdy WSZYSTKIE komendy listy niosą
 * `targetChoice` o tej samej liczbie pozycji (bez ról one-or-both); pula
 * zależna (grób wskazanego gracza) = suma pul graczy. Inaczej null. */
function descriptorSlotsOf(list) {
  if (!list.length || !list.every((cmd) => cmd?.targetChoice && !cmd.targetChoice.roleIndices)) return null;
  const arity = list[0].targetChoice.slots.length;
  if (!list.every((cmd) => cmd.targetChoice.slots.length === arity)) return null;
  const slots = Array.from({ length: arity }, () => []);
  for (const cmd of list) {
    const d = cmd.targetChoice;
    for (let i = 0; i < arity; i += 1) {
      const dep = d.dependent?.[i];
      const pool = dep ? Object.values(dep.byPlayer ?? {}).flat() : d.slots[i];
      for (const id of pool) if (!slots[i].includes(id)) slots[i].push(id);
    }
  }
  return slots;
}

/** Czy pozycja `i` jest opcjonalna w deskryptorze którejś komendy listy. */
/**
 * Największa realna liczba celów ziaren: pozycje jednego słowa „target”
 * (wspólne `words`) albo zależne od tej samej pozycji gracza wymagają
 * RÓŻNYCH obiektów (CR 115.3), więc grupa daje co najwyżej tyle celów, ile
 * ma kandydatów (dla zależnych — największa pula jednego gracza). Liczone z
 * rozmiarów pul, bez przeglądania wyborów.
 */
function descriptorMaxTargets(list) {
  let best = 0;
  for (const cmd of list) {
    const d = cmd.targetChoice;
    const groups = new Map();
    d.slots.forEach((pool, i) => {
      const dep = d.dependent?.[i];
      const key = dep ? `dep:${dep.ofSlot}:${d.words?.[i] ?? i}` : `w:${d.words?.[i] ?? `i${i}`}`;
      const g = groups.get(key) ?? { slots: 0, ids: new Set(), depSize: 0 };
      g.slots += 1;
      if (dep) g.depSize = Math.max(g.depSize, ...Object.values(dep.byPlayer ?? {}).map((ids) => ids.length));
      else for (const id of pool) g.ids.add(id);
      g.dep = Boolean(dep);
      groups.set(key, g);
    });
    let total = 0;
    for (const g of groups.values()) total += Math.min(g.slots, g.dep ? g.depSize : g.ids.size);
    best = Math.max(best, total);
  }
  return best;
}

function descriptorSlotOptional(list, i) {
  return list.some((cmd) => Boolean(cmd.targetChoice?.optional?.[i]));
}

function targetSlotsOf(list, sizes) {
  // Decyzja właściciela 2026-12-04: ziarna z deskryptorem celów niosą pule
  // per pozycja wprost (bez krotek) — pozycje są znane, także gdy pule się
  // nakładają (CR 115.3 pilnuje `targetSelectionFits`).
  const seeded = descriptorSlotsOf(list);
  if (seeded) return seeded.length >= 2 ? seeded : null;
  if (sizes.length !== 1) return null;          // „up to N" — pozycje wymienne
  const arity = sizes[0];
  if (arity < 2) return null;
  const slots = [];
  for (let i = 0; i < arity; i += 1) {
    const ids = [];
    for (const cmd of list) {
      const id = cmd.targets[i];
      if (id != null && !ids.includes(id)) ids.push(id);
    }
    slots.push(ids);
  }
  // Jednorodne (te same kandydatury na każdej pozycji) = zwykła lista celów.
  const seen = new Set();
  for (const ids of slots) {
    for (const id of ids) {
      if (seen.has(id)) return null;
      seen.add(id);
    }
  }
  return slots;
}

/**
 * Batch 62: wymiar KOSZTU niemanowego w grupie wariantów jednego rzutu —
 * rozpoznawany po KSZTAŁCIE komend (ADR 0002), nie po karcie. Dziś:
 * `kickerLandId` (kicker „Return a land you control to its owner's hand",
 * CR 702.33a — dodatkowy koszt wybierany przy rzucie, CR 601.2b). Zwraca
 * `{ costKey, costs, costLabel }` albo null, gdy wszystkie warianty niosą to
 * samo id (nie ma czego wybierać) albo któryś go nie niesie.
 */
function costDimensionOf(list) {
  if (!list.length || !list.every((cmd) => cmd.kickerLandId != null)) return null;
  const costs = [];
  for (const cmd of list) if (!costs.includes(cmd.kickerLandId)) costs.push(cmd.kickerLandId);
  if (costs.length < 2) return null;
  return { costKey: 'kickerLandId', costs, costLabel: 'Zwrot lądu do ręki (koszt)' };
}

/**
 * H (zgłoszenie testera 2026-10-15, Aerith Rescue Mission, tryb „Schody”):
 * wymiar STUNA w grupie wariantów jednego rzutu — `stunTargetId` (CR 701 stun
 * counter — dokładanie licznika na jednym z wybranych celów). Silnik
 * enumeruje pary (zbiór celów × stun), a kreator dostaje drugą warstwę
 * wyboru: najpierw cele (tap), potem jeden z nich dostaje stun. Zwraca
 * `{ stunKey, stunIds, stunLabel }` albo null, gdy stun nie różnicuje wariantów
 * (brak pola albo jeden możliwy stun — nie ma czego wybierać).
 */
function stunDimensionOf(list) {
  const stunIds = [];
  for (const cmd of list) {
    if (cmd.stunTargetId != null && !stunIds.includes(cmd.stunTargetId)) stunIds.push(cmd.stunTargetId);
  }
  if (stunIds.length < 2) return null;
  return { stunKey: 'stunTargetId', stunIds, stunLabel: 'Stun counter' };
}

/**
 * H: kandydaci stuna dla KONKRETNEGO zbioru celów — stuny wariantów o dokładnie
 * tym zbiorze (kolejność nieistotna, jak w `targetKey`). Pusty zbiór = brak
 * stuna (pusty wybór nie niesie licznika). Źródło: legalCommands silnika.
 */
export function stunCandidatesFor(commands, targets) {
  // Ziarno z polem „one of them” (`amongTargets`): kandydaci = wybrane cele.
  if ((commands ?? []).some((cmd) => cmd?.targetChoice?.amongTargets === 'stunTargetId')) {
    return (targets ?? []).filter((id) => id != null);
  }
  const key = targetKey(targets);
  const out = [];
  for (const cmd of commands ?? []) {
    if (!cmd || !Array.isArray(cmd.targets) || cmd.stunTargetId == null) continue;
    if (targetKey(cmd.targets) !== key) continue;
    if (!out.includes(cmd.stunTargetId)) out.push(cmd.stunTargetId);
  }
  return out;
}

/**
 * Komenda odpowiadająca zaznaczeniu gracza albo null, gdy taki wybór nie jest
 * legalny. Nie budujemy komendy „z palca" — szukamy jej wśród wariantów, które
 * silnik już uznał za legalne (dlatego nielegalny wybór po prostu jej nie ma).
 */
/**
 * Wybór-worek (kreator bez pozycji) → pozycje deskryptora: każda pozycja po
 * kolei bierze pierwszy jeszcze nieprzydzielony wybrany obiekt ze swojej
 * puli (pula zależna liczona z już przydzielonych). Pusta pozycja
 * opcjonalna = null. Jedna konstrukcja; legalność sprawdza deskryptor.
 */
function assignToSlots(d, picked) {
  const left = [...picked];
  const out = [];
  for (let j = 0; j < d.slots.length; j += 1) {
    const pool = targetSlotPool(d, j, out);
    const k = left.findIndex((id) => pool.includes(id));
    if (k < 0) { out.push(null); continue; }
    out.push(left.splice(k, 1)[0]);
  }
  return left.length ? null : out;
}

export function commandForSelection(commands, {
  targets = [], xValue = null, stunTargetId = undefined,
  gifted = undefined, giftRecipientId = undefined,
} = {}) {
  const key = targetKey(targets);
  const dimsMatch = (cmd) => {
    if (stunTargetId !== undefined && (cmd.stunTargetId ?? null) !== stunTargetId) return false;
    if (gifted !== undefined && Boolean(cmd.gifted) !== Boolean(gifted)) return false;
    if (giftRecipientId !== undefined && (cmd.giftRecipientId ?? null) !== giftRecipientId) return false;
    return xValue == null || cmd.xValue === xValue;
  };
  // Ziarno z deskryptorem celów: komenda BUDOWANA z wyboru (kolejność pozycji
  // jak w wyborze), legalność — silnik (decyzja właściciela 2026-12-04).
  for (const cmd of commands ?? []) {
    if (!cmd?.targetChoice) continue;
    // Pole „one of them” ziarna jest wyborem, nie wymiarem do dopasowania.
    const amongStun = cmd.targetChoice.amongTargets === 'stunTargetId';
    if (!dimsMatch(amongStun ? { ...cmd, stunTargetId: stunTargetId ?? cmd.stunTargetId } : cmd)) continue;
    const assigned = targetCommandForSelection(cmd, targets) ? null : assignToSlots(cmd.targetChoice, targets);
    const built = targetCommandForSelection(cmd, targets) ?? (assigned && targetCommandForSelection(cmd, assigned));
    if (!built) continue;
    if (amongStun && stunTargetId !== undefined && built.targets.length > 0) return withAmongTarget(cmd, built, stunTargetId);
    return built;
  }
  return (commands ?? []).find((cmd) => {
    if (!cmd || cmd.targetChoice || (!Array.isArray(cmd.targets) && !isPlainPermanentXCommand(cmd))) return false;
    if (targetKey(cmd.targets ?? []) !== key) return false;
    // H: `stunTargetId` podany = wybór stuna z kreatora (null = brak legalnego
    // stuna dla zbioru → brak komendy). Nie podany = dawne zachowanie.
    if (stunTargetId !== undefined && (cmd.stunTargetId ?? null) !== stunTargetId) return false;
    // Gift (CR 702.174a): kiedy wybór jest jawny, nie dopuść do znalezienia
    // wariantu z inną obietnicą albo innym wskazanym odbiorcą.
    if (gifted !== undefined && Boolean(cmd.gifted) !== Boolean(gifted)) return false;
    if (giftRecipientId !== undefined && (cmd.giftRecipientId ?? null) !== giftRecipientId) return false;
    if (xValue == null) return true;
    return cmd.xValue === xValue;
  }) ?? null;
}

/**
 * G, etap 3 (wzorzec kreatora walki): komenda dla wyboru ze stepperem X.
 * Najpierw dokładny wariant z oferty (dawne zachowanie), a gdy X/celów
 * nie ma wśród ZIAREN oferty — konstrukcja z planu (cele z puli planu,
 * liczba celów w widełkach, X w [xMin, xMax]) na szablonie oferty tego
 * samego czaru. Silnik waliduje rzut przy wykonaniu, więc kreator nie
 * klinuje się na wartości X spoza ziaren. Poza zakresem X (brak hasX)
 * albo przy wyborze spoza reguł planu zwraca null jak dawniej.
 */
export function commandForXSelection(plan, commands, {
  targets = [], xValue = null, stunTargetId = undefined,
  gifted = undefined, giftRecipientId = undefined,
} = {}) {
  const offered = commandForSelection(commands, {
    targets, xValue, stunTargetId, gifted, giftRecipientId,
  });
  if (offered) return offered;
  if (!plan?.hasX || !Number.isInteger(xValue)) return null;
  if (xValue < plan.xMin || xValue > plan.xMax) return null;
  const chosen = (targets ?? []).filter((id) => id != null);
  if (chosen.some((id) => !(plan.targets ?? []).includes(id))) return null;
  if (!plan.xOnly && (chosen.length < plan.minTargets || chosen.length > plan.maxTargets)) return null;
  const template = (commands ?? []).find((cmd) => cmd
    && (Array.isArray(cmd.targets) || isPlainPermanentXCommand(cmd)));
  if (!template) return null;
  const constructed = { ...template, xValue };
  if (Array.isArray(template.targets)) constructed.targets = [...targets];
  // Pole `cost` ofert jest łącznym kosztem wariantu: konstrukcja koryguje
  // je o deltę X oraz dopłatę za dodatkowe cele, ESTYMOWANĄ z ofert tej
  // samej grupy (dwa warianty o tym samym X i liczbie celów +-1) — bez
  // niej etykiety i deskryptor płatności pokazywałyby koszt szablonu.
  if (Number.isFinite(template.cost) && Number.isInteger(template.xValue)) {
    let surcharge = 0;
    const excessByLength = new Map();
    for (const cmd of commands ?? []) {
      if (Number.isInteger(cmd?.xValue) && Array.isArray(cmd.targets) && Number.isFinite(cmd.cost)
        && !excessByLength.has(cmd.targets.length)) {
        excessByLength.set(cmd.targets.length, cmd.cost - cmd.xValue);
      }
    }
    for (const [len, excess] of excessByLength) {
      if (excessByLength.has(len + 1)) {
        surcharge = Math.max(0, excessByLength.get(len + 1) - excess);
        break;
      }
    }
    constructed.cost = template.cost + (xValue - template.xValue)
      + surcharge * (chosen.length - (template.targets?.length ?? chosen.length));
  }
  if (stunTargetId !== undefined) constructed.stunTargetId = stunTargetId;
  if (gifted !== undefined) constructed.gifted = gifted;
  if (giftRecipientId !== undefined) constructed.giftRecipientId = giftRecipientId;
  return constructed;
}
// ===========================================================================
// M257-r5/C (uwaga z testów): koszt dodatkowy „poświęć stwora” — OSOBNE
// wybory zamiast iloczynu.
//
// Zgłoszenie: „Bone Splinters — są dwa osobne wybory: cel czaru i stwór do
// poświęcenia. Zamiast tego dostaję listę WSZYSTKICH kombinacji (cel ×
// ofiara).” Silnik NIE zmienia się: bierze z legalCommands (bot + L48), a
// człowiek dostaje DWA wiersze z ptaszkiem — cel czaru oraz stwór do
// poświęcenia (koszt). Zatwierdzenie wraca do tej samej komendy z
// legalCommands, więc walidacja silnika zostaje jedynym źródłem prawdy.
// ===========================================================================

/**
 * Plan „cel + poświęcenie” dla grupy wariantów jednego rzutu albo null, gdy
 * grupa nie pasuje. Wyzwalacz:
 *  - CAŁA grupa to `cast_spell`, którego warianty są albo poświęceniem
 *    (`sacrificeTargetId`), albo zapłatą alternatywną (`payAltCost`);
 *  - czar ma co najmniej JEDEN cel (Village Rites `targets: []` = zwykła
 *    lista ofiar — i tak jest czytelna);
 *  - wymiar wyboru istnieje: ≥2 różne ofiary, albo (grupa mieszana
 *    Lash of the Balrog „sacrifice a creature OR pay {4}”) ≥1 ofiara
 *    + wariant zapłaty — zapłata dostaje WŁASNY wiersz w sekcji kosztu;
 *  - wspólny obiekt rzutu (jedna karta, jeden tryb).
 *
 * Zgłoszenie właściciela F1 (2026-11-21): grupy mieszane MUSZĄ iść tym
 * kreatorem (dwie sekcje: cel + koszt/albo zapłata), nigdy listą
 * permutacji „wszystkich kombinacji” — nawet jako fallback.
 */
export function sacrificeCastPlanOf(commands, { altPayAmount = null } = {}) {
  const options = commands ?? [];
  if (options.length < 2) return null;
  const isCast = (cmd) => cmd?.type === 'cast_spell'
    && Array.isArray(cmd.targets) && cmd.targets.length >= 1;
  const payList = options.filter((cmd) => isCast(cmd) && cmd.payAltCost === true);
  const sacList = options.filter((cmd) => isCast(cmd) && cmd.payAltCost !== true
    && cmd.sacrificeTargetId != null);
  const list = [...sacList, ...payList];
  if (list.length !== options.length) return null;
  // N: niejednolity dar — commandForSacrificeSelection nie zna `gifted`.
  if (!uniformGiftOf(list)) return null;
  if (!list.every((cmd) => cmd.objectId === list[0].objectId
    && (cmd.modeIndex ?? null) === (list[0].modeIndex ?? null))) return null;
  const sacrifices = [];
  for (const cmd of sacList) if (!sacrifices.includes(cmd.sacrificeTargetId)) sacrifices.push(cmd.sacrificeTargetId);
  const mixed = payList.length > 0;
  if (mixed) {
    // Grupa czysto-pay (sama zapłata per cel) = jeden wymiar (cele) — zwykła
    // lista. Plan tylko wtedy, gdy sekcja kosztu ma CO WYBIERAĆ.
    if (sacrifices.length < 1) return null;
  } else if (sacrifices.length < 2) return null;
  const targets = [];
  // Ziarna (decyzja właściciela 2026-12-04): kandydaci z pul deskryptora,
  // liczba celów z pozycji (opcjonalne zmniejszają minimum).
  const seeded = descriptorSlotsOf(list);
  if (!seeded && list.some((cmd) => cmd.targetChoice)) return null;
  if (seeded) {
    for (const pool of seeded) for (const id of pool) if (!targets.includes(id)) targets.push(id);
  } else {
    for (const cmd of list) for (const id of cmd.targets) if (!targets.includes(id)) targets.push(id);
  }
  const sizes = seeded
    ? [seeded.filter((_, i) => !descriptorSlotOptional(list, i)).length, seeded.length]
    : [...new Set(list.map((cmd) => cmd.targets.length))];
  return {
    type: 'cast_spell',
    objectId: list[0].objectId,
    modeIndex: list[0].modeIndex ?? null,
    targets,
    sacrifices,
    // Pola w kształcie planu wielocelowego — renderMultiTargetWizard jest
    // wspólny (`sacrificeMode` przełącza drugą sekcję + szukanie komendy).
    minTargets: Math.min(...sizes),
    maxTargets: Math.max(...sizes),
    hasX: false,
    sacrificeMode: true,
    // F1: wariant „Zapłać {N} zamiast poświęcenia” ma własny wiersz w
    // sekcji kosztu (kwota z pełnego stanu, patrz main.js).
    altPay: mixed,
    altPayAmount: Number.isInteger(altPayAmount) ? altPayAmount : null,
  };
}

/** Id wiersza „Zapłać {N} zamiast poświęcenia” w sekcji kosztu (radio). */
export const ALT_PAY_ROW_ID = '__alt-pay-cost__';

/**
 * Komenda odpowiadająca parze (cele, ofiara) albo wariantowi zapłaty
 * alternatywnej (`payAlt: true`) — szukana wśród wariantów legalnych
 * silnika (L48: UI nie buduje komendy z palca).
 * Fizzle (cel = ofiara, CR 601.2c/608.2b) pozostaje osiągalny: taki wariant
 * jest w legalCommands, więc zatwierdzenie go legalne.
 */
export function commandForSacrificeSelection(commands, { targets = [], sacrifice = null, payAlt = false } = {}) {
  const key = targetKey(targets);
  const costMatches = (cmd) => (payAlt
    ? cmd.payAltCost === true && cmd.sacrificeTargetId == null
    : cmd.payAltCost !== true && cmd.sacrificeTargetId === sacrifice);
  // Ziarno wariantu kosztu: JEDNA komenda z wybranych celów, legalność
  // kształtu sprawdza deskryptor, resztę — silnik przy rzucie.
  for (const cmd of commands ?? []) {
    if (cmd?.type !== 'cast_spell' || !cmd.targetChoice || !costMatches(cmd)) continue;
    const padded = [...targets];
    while (padded.length < cmd.targetChoice.slots.length) padded.push(null);
    const built = targetCommandForSelection(cmd, padded);
    if (built) return built;
  }
  return (commands ?? []).find((cmd) => {
    if (cmd?.targetChoice) return false;
    if (cmd?.type !== 'cast_spell' || !Array.isArray(cmd.targets)) return false;
    if (targetKey(cmd.targets) !== key) return false;
    // F1: payAlt wymaga jawnego wskazania — sam `sacrifice: null` NIE
    // może trafić w wariant zapłaty (w grupie mieszanej null = „brak
    // poświęcenia”, a nie „zapłać”).
    if (payAlt) return cmd.payAltCost === true && cmd.sacrificeTargetId == null;
    return cmd.payAltCost !== true && cmd.sacrificeTargetId === sacrifice;
  }) ?? null;
}

// ===========================================================================
// Batch 62 (Fiery Justice): czar dzieli obrażenia WYBRANYM przy rzucie
// podziałem (CR 601.2d). Silnik enumeruje każdy podział jako osobną komendę
// `cast_spell` z `damageDivision: [{ id, amount }]` (dla botów), a człowiek
// dostaje JEDEN kreator ze stepperami +/− przy kandydatach (ten sam komponent
// co rozdzielanie obrażeń Inferno Titana) — nie ścianę setek wariantów.
// Zatwierdzenie wraca do komendy z legalCommands lub konstruuje podział
// poza ziarnami; silnik ponownie waliduje przy rzucie (L48).
// ===========================================================================

/**
 * Plan „podziel obrażenia przy rzucie" albo null, gdy grupa nie pasuje: CAŁA
 * grupa to `cast_spell` z `damageDivision`, jednej karty i JEDNEGO zestawu
 * celów z deskryptora (wielu przeciwników = zwykła lista przycisków, bo
 * kreator ukryłby wybór przeciwnika).
 */
export function dividedCastPlanOf(commands) {
  const list = (commands ?? []).filter((cmd) => cmd?.type === 'cast_spell' && Array.isArray(cmd.damageDivision));
  if (!list.length || list.length !== (commands ?? []).length
    || (list.length < 2 && !list[0].divisionChoice)) return null;
  // Konstrukcyjny podział wymaga jednolitego ogłoszenia: nie chowaj
  // wyboru alternatywnego kosztu lub innego pola w kreatorze obrażeń.
  const announcement = ({ damageDivision, ...rest }) => JSON.stringify(rest);
  if (!list.every((cmd) => announcement(cmd) === announcement(list[0]))) return null;
  // N: niejednolity dar — commandForDivisionSelection nie zna `gifted`.
  if (!uniformGiftOf(list)) return null;
  if (!list.every((cmd) => cmd.objectId === list[0].objectId
    && targetKey(cmd.targets ?? []) === targetKey(list[0].targets ?? []))) return null;
  const descriptor = list[0].divisionChoice;
  if (descriptor) {
    return {type: 'cast_spell', objectId: list[0].objectId,
      targets: [...(list[0].targets ?? [])], candidateIds: [...descriptor.candidateIds],
      total: descriptor.total, minTargets: descriptor.minTargets,
      maxTargets: descriptor.maxTargets, dividedMode: true};
  }
  const candidateIds = [];
  for (const cmd of list) {
    for (const entry of cmd.damageDivision) if (!candidateIds.includes(entry.id)) candidateIds.push(entry.id);
  }
  const sums = list.map((cmd) => cmd.damageDivision.reduce((sum, entry) => sum + entry.amount, 0));
  if (new Set(sums).size !== 1) return null;
  return {
    type: 'cast_spell',
    objectId: list[0].objectId,
    targets: [...(list[0].targets ?? [])],
    candidateIds,
    total: sums[0],
    maxTargets: Math.max(...list.map((cmd) => cmd.damageDivision.length)),
    dividedMode: true,
  };
}

/** Komenda z oferty lub konstrukcyjny podział ze wspólnego szablonu.
 * Ziarna ofert nie wyliczają wszystkich podziałów. Silnik jest ostateczną
 * walidacją płatności/celów przy execute; UI ogranicza konstrukcję do
 * kandydatów i budżetu widocznych w jednolitej grupie (CR 601.2d).
 */
export function commandForDivisionSelection(commands, { targetIds = [], amounts = [] } = {}) {
  if (!Array.isArray(targetIds) || !Array.isArray(amounts) || targetIds.length !== amounts.length
    || new Set(targetIds).size !== targetIds.length
    || amounts.some((n) => !Number.isInteger(n) || n < 1)) return null;
  const wanted = new Map(targetIds.map((id, i) => [id, amounts[i]]));
  const existing = (commands ?? []).find((cmd) => cmd?.type === 'cast_spell' && Array.isArray(cmd.damageDivision)
    && cmd.damageDivision.length === wanted.size
    && cmd.damageDivision.every((entry) => wanted.get(entry.id) === entry.amount));
  if (existing) {
    // Ziarno z tym samym podziałem: komenda bez deskryptora podziału
    // (deskryptor celów — osobny krok wyboru — zostaje).
    if (!existing.divisionChoice) return existing;
    const { divisionChoice: _d, ...chosen } = existing;
    return chosen;
  }
  const plan = dividedCastPlanOf(commands);
  if (!plan || targetIds.length < (plan.minTargets ?? 1) || targetIds.length > plan.maxTargets
    || targetIds.some((id) => !plan.candidateIds.includes(id))
    || amounts.reduce((sum, n) => sum + n, 0) !== plan.total) return null;
  // Nigdy nie gub trybu, dodatkowego kosztu lub opcji rzutu: wszystkie pola
  // poza samym podziałem muszą być identyczne w całej grupie.
  const template = ({ damageDivision, divisionChoice, ...rest }) => rest;
  const first = template(commands[0]);
  const key = JSON.stringify(first);
  if (!commands.every((cmd) => JSON.stringify(template(cmd)) === key)) return null;
  return { ...first, damageDivision: targetIds.map((id, i) => ({ id, amount: amounts[i] })) };
}

// ===========================================================================
// M200/C (uwaga właściciela 2026-08-23): mulligan — odłożenie N kart na spód.
//
// Zgłoszenie: „zamiast dać wszystkie opcje kart z ptaszkiem do zaznaczania
// tych, które chcę oddać, mam wszystkie możliwe kombinacje — przy 3 kartach
// do odłożenia to będzie 7×7×7 kombinacji!”. Te samy wzorzec co wielocelowość:
// silnik enumeruje podzbiory jako osobne legalne komendy (poprawne dla botów),
// a człowiek dostaje listę kart z ptaszkiem. Zatwierdzenie wraca do komendy
// z legalCommands — silnik pozostaje jedynym źródłem prawdy o legalności.
// ===========================================================================

/**
 * Plan odłożenia kart po mulliganie albo null, gdy grupa nie jest
 * „karty-do-zaznaczenia” (np. pojedyncza komenda po deduplikacji — zwykła
 * lista radzi sobie sama). Wszystkie komendy grupy mają ten sam `count`.
 */
export function mulliganBottomPlanOf(commands) {
  const list = (commands ?? []).filter((cmd) =>
    cmd?.type === 'resolve_mulligan_bottom_choice' && Array.isArray(cmd.cardIds));
  if (list.length < 2) return null;
  const count = list[0].cardIds.length;
  if (!list.every((cmd) => cmd.cardIds.length === count)) return null;
  const cardIds = [];
  for (const cmd of list) {
    for (const id of cmd.cardIds) if (!cardIds.includes(id)) cardIds.push(id);
  }
  return {
    type: 'resolve_mulligan_bottom_choice',
    cardIds,
    count,
    playerId: list[0].playerId ?? null,
    // Pola w kształcie planu wielocelowego — renderMultiTargetWizard jest
    // wspólny (cardIdsMode przełącza szukanie komendy na cardIds).
    targets: cardIds,
    minTargets: count,
    maxTargets: count,
    hasX: false,
    cardIdsMode: true,
    itemLabel: 'karty',
  };
}

// ===========================================================================
// M298/A (uwaga właściciela z żywej gry, 2026-09-03): modale wyboru dla
// proliferate, pojedynczego celu i mulligana wyglądały inaczej niż wybór
// bloków/atakujących, bo multiTargetPlanOf filtrował tylko komendy z polem
// `targets` — te trzy rodziny spadały do awaryjnego renderChoiceRequest
// (ściana przycisków + mylący ptaszek wyciszenia w przycisku). Dostają plany
// i przechodzą przez TEN SAM kreator; zatwierdzenie oddaje komendę
// z legalCommands (L48: UI nie wymyśla ruchów, tylko inaczej je pokazuje).
// ===========================================================================

/**
 * Plan proliferate (CR 701.34, Spread the Sickness): komendy
 * `resolve_proliferate` niosą `targetIds` (podzbiory kandydatów z
 * licznikami), a NIE `targets` — stąd osobny plan zamiast multiTargetPlanOf.
 * Null dla grupy jednoelementowej (pojedyncza oferta nie wymaga kreatora).
 */
export function proliferatePlanOf(commands) {
  const options = commands ?? [];
  const list = options.filter((cmd) => cmd?.type === 'resolve_proliferate');
  if (list.length !== options.length || list.length < 2) return null;
  const sizes = list.map((cmd) => (cmd.targetIds ?? []).length);
  const targets = [];
  for (const cmd of list) {
    for (const id of cmd.targetIds ?? []) if (!targets.includes(id)) targets.push(id);
  }
  // Zgłoszenie V: widełki zostają na rozpiętości ziaren, bo ziarno „pełne"
  // ma tu WSZYSTKICH kandydatów (proliferate = dowolna liczba, CR 701.34).
  // Naprawa dotyczyła braku KOMENDY dla wyboru spoza ziaren, nie widełek —
  // mutant tej linii przechodził GREEN, więc zmiany nie ma.
  return {
    type: 'resolve_proliferate',
    targets,
    minTargets: Math.min(...sizes),
    maxTargets: Math.max(...sizes),
    hasX: false,
    // Wariant z targetIds zamiast targets — przełącza dopasowanie komendy
    // (commandForProliferateSelection) w renderMultiTargetWizard.
    targetIdsMode: true,
    itemLabel: 'obiekty z licznikami',
    playerId: list[0].playerId ?? null,
  };
}

/**
 * Komenda odpowiadająca zaznaczonym obiektom proliferate albo null — szukana
 * wśród wariantów legalnych silnika (porządek kliknięć nieistotny, pusty
 * wybór = komenda bez targetIds).
 *
 * Zawężenie po typie jest OBOWIĄZKOWE (audyt PR #134, F-4): wspólny
 * `commandForTargetIdsSelection` traktuje „brak pola `targetIds`” jako zbiór
 * pusty, więc bez niego pusty wybór zwracałby PIERWSZĄ komendę oferty bez
 * `targetIds` — w realnej decyzji to `concede`/`pass_priority`, gdyby tylko
 * wyprzedziły wariant `resolve_proliferate` (dziś chroni sama kolejność).
 */
export function commandForProliferateSelection(commands, targetIds) {
  return commandForTargetIdsSelection(commands, targetIds, { type: 'resolve_proliferate' });
}

/**
 * Komenda wybierająca DOKŁADNIE zbiór `targetIds` spośród legalnych wariantów
 * silnika. Wspólna dla rodzin, które niosą wybór zbiorem, nie pojedynczym
 * polem (proliferate, wielocelowy trigger) — jedno źródło dopasowania (L41),
 * więc nowa rodzina nie potrzebuje własnej kopii.
 */
export function commandForTargetIdsSelection(commands, targetIds, { type = null } = {}) {
  const key = targetKey(targetIds ?? []);
  return (commands ?? []).find((cmd) => {
    if (!cmd) return false;
    if (type != null && cmd.type !== type) return false;
    if (cmd.targetIds != null && !Array.isArray(cmd.targetIds)) return false;
    // Brak pola = zbiór pusty (tak silnik koduje wariant „nic nie wybieram").
    return targetKey(cmd.targetIds ?? []) === key;
  }) ?? null;
}

/**
 * B1 (uwaga właściciela 2026-09-23c, Azorius Justiciar): trigger z „up to
 * two target …" (= `requiresTarget.count > 1`) enumeruje PODZBIORY celów jako
 * osobne komendy — 4 kandydaci dają 11 wariantów (2-elementowe, 1-elementowe
 * i pusty przy „up to"), a panel pokazywał z tego ścianę przycisków.
 * Właściciel: „TO JEST ZABRONIONE! ma być zaznaczanie dowolnej liczby legalnych
 * celów + Zatwierdź wybór z walidacją up to two".
 *
 * Plan oddaje ten sam kreator co proliferate (M298/A): lista kandydatów
 * z ptaszkami, walidacja liczby, zatwierdzenie wraca do komendy z
 * legalCommands (L48) — nic nie jest budowane „z palca", a pusty wybór jest
 * legalny tylko wtedy, gdy silnik oferuje wariant pusty (upTo).
 */
export function upToTargetsPlanOf(commands) {
  const options = commands ?? [];
  const list = options.filter((cmd) => Array.isArray(cmd?.targetIds));
  if (list.length !== options.length || list.length < 2) return null;
  // Zgłoszenie V (2026-11-09): widełki zostają na rozpiętości ziaren, bo
  // ziarno zachłanne ma dokładnie `count` celów (przy „up to two" = 2), więc
  // górna granica jest poprawna. Mutant poszerzania widełek (limit z
  // deskryptora, liczenie kandydatów) przechodził GREEN — czyli nie był
  // potrzebny do naprawy; defektem był brak KOMENDY, nie widełki.
  const sizes = list.map((cmd) => cmd.targetIds.length);
  const minTargets = Math.min(...sizes);
  const maxTargets = Math.max(...sizes);
  const targets = [];
  for (const cmd of list) {
    for (const id of cmd.targetIds) if (!targets.includes(id)) targets.push(id);
  }
  // J (uwaga właściciela 2026-10-15, Azorius Justiciar z dwoma przeciwnikami):
  // NIE wolno tu zwrócić `null`, gdy kandydatów jest ≤ maxTargets albo gdy
  // największy wariant ma 1 cel. „Up to” daje realny wybór (0, 1 albo 2 z
  // kandydatów), więc zwrot `null` wrzucał panel w listę podzbiorów — modal
  // ze wszystkimi permutacjami. Jedyny brak wyboru to pojedyncza opcja.
  return {
    type: list[0].type,
    targets,
    minTargets,
    maxTargets,
    hasX: false,
    // Warianty niosą `targetIds` zamiast `targets` — przełącza dopasowanie
    // komendy (commandForTargetIdsSelection) w renderMultiTargetWizard.
    targetIdsMode: true,
    itemLabel: 'cele',
    playerId: list[0].playerId ?? null,
  };
}

/**
 * Pola, którymi komendy jednowyborowe niosą WYBRANEGO kandydata (audyt
 * modali wyboru 2026-09-03, §3a): ~24 typy resolve_* o tym samym kształcie
 * decyzji co resolve_trigger_target. Świadomie NIE ma tu pól okien rzutu
 * (exile/grave-free/madness/rebound/suspend cast) — tam `cardId` oznacza
 * kartę rzutu, nie wybór z listy.
 */
// M301 (zmierzone żywo: Wedgelight Rammer, Makeshift Mauler): pola KOSZTÓW
// „tapnij stwora” i „wygnij kartę” to ten sam kształt „wybierz jednego
// kandydata” — bez nich grupy padały na ścianę przycisków.
const SINGLE_PICK_FIELDS = ['targetId', 'cardId', 'keepId', 'pickId', 'found', 'sacrificeLandId', 'sacrificeCreatureId', 'armyId',
  'tapCreatureId', 'tapOtherCreatureId', 'exileTargetId'];

/**
 * M301: typy komend „rzuć/aktywuj w JEDEN cel" — wybór niesie `targets[1]`
 * (gospodarz aury, cel equip). Razem z `resolve_trigger_target` i ogólną
 * rodziną pól (SINGLE_PICK_FIELDS) wyczerpują kształt „wskaż cel (1)”.
 */
const SINGLE_TARGET_CAST_TYPES = ['cast_spell', 'cast_permanent', 'activate_ability', 'resolve_epic_choice'];

/**
 * Typy WYKLUCZONE z ogólnej rodziny jednowyborowej: OKNA RZUTU, w których
 * każda opcja to OSOBNY rzut z własnymi celami/X/stun (etykiety K1/K2),
 * a nie wybór jednego kandydata z listy — tam `cardId` oznacza kartę rzutu.
 *
 * S (zgłoszenie właściciela 2026-10-26, Clone Shell/Impulse):
 * `resolve_look_top_choice` przy `restTo: 'library_bottom'` niesie DRUGI
 * wymiar decyzji — kolejność reszty na spodzie (`bottomOrder`) — którego
 * oferty silnika świadomie NIE enumerują (przyjmuje go komenda wykonawcza,
 * `effects.js`). Detektor oparty wyłącznie na komendach nie widzi tego
 * wymiaru, więc przejęcie grupy po samym `cardId` kończyło gołą komendą
 * i gracz nigdy nie widział sortownika spodu (`renderPickOneRestBottomWizard`
 * w kaskadzie `openChoiceRequest` biegnie za single-pick — sonda S).
 * Rodzina look-top ma własny wyspecjalizowany kreator (`lookWizardKindOf`);
 * przy `restTo: 'graveyard'` kolejność reszty nie istnieje i zwykła lista
 * opcji wystarcza, więc wykluczenie całej rodziny jest bezpieczne.
 */
const SINGLE_PICK_EXCLUDED_TYPES = new Set([
  'resolve_exile_cast', 'resolve_grave_free_cast', 'resolve_madness_cast',
  'resolve_rebound_cast', 'resolve_suspend_cast',
  'resolve_look_top_choice',
  // K (zgłoszenie właściciela 2026-11-07, kolejność równoczesnych triggerów):
  // każda opcja `resolve_trigger_order` niesie `cardId` ŹRÓDŁA zdolności, więc
  // ogólna rodzina jednowyborowa porywała grupę jako „wybór kartę” — modal
  // pokazywał „wskaż kartę:” z wierszami „?” (cardId nie jest objectId w
  // strefach). To decyzja o KOLEJNOŚCI zdolności, nie wybór karty: zostaje
  // przy wspólnej liście przycisków (M302), gdzie etykieta komendy nazywa
  // kartę, zdarzenie i skutek zdolności.
  'resolve_trigger_order',
]);

/** Czy komenda jest wariantem ODMOWY rodziny jednowyborowej. */
function isNonePickCommand(cmd, field) {
  if (!cmd) return false;
  if (field === 'cardId' && cmd.cardId === null) return true;
  // Szukanie w bibliotece: odmowa (fail to find) to `found == null` (CR 701.23b).
  // Sprawdzania `mandatory` TU nie ma i być nie może: gwarancja jest
  // strukturalna po stronie silnika — oferta odmowy jest emitowana wyłącznie
  // w gałęzi `if (!pending.mandatory)` (game-state ~6210), więc komenda z
  // `found: null` NIE ISTNIEJE przy szukaniu obowiązkowym. Sprawdzanie flagi
  // z komendy byłoby warunkiem martwym (L5): komenda `found: null` nie niesie
  // `mandatory` (dane decyzji siedzą w `view.pendingSearchChoice`).
  if (field === 'found' && cmd.found == null) return true;
  return cmd.done === true || cmd.skip === true;
}

/** Etykieta wiersza odmowy zależy od tego, JAK rodzina odmawia. */
function noneLabelOf(commands, field) {
  if (commands.some((cmd) => cmd?.done === true)) return 'Gotowe — bez wyboru';
  if (commands.some((cmd) => cmd?.skip === true)) return 'Pomiń';
  // M109-kształt (Nightsnare „If you don't”): rezygnacja z wyboru karty
  // z CUDZEJ ręki = cel odrzuca declineAmount sam. Oferta cardId:null
  // istnieje wyłącznie przy pending.allowDecline (game-state, oferta
  // jawnej rezygnacji) — a flagę stawia tylko nie-mandatory
  // reveal_hand_choose_discard — więc gałąź po typie komendy jest
  // precyzyjna (ADR 0002: po kształcie, nie po nazwie karty).
  // Uproszczenie jak w render.js („przeciwnik odrzuci dwie wedle wyboru”):
  // jedyna taka karta ma declineAmount 2; karta z inną liczbą będzie
  // wymagała przepchnięcia declineAmount do widoku.
  if (field === 'cardId' && commands.some((cmd) => cmd?.type === 'resolve_discard_choice')) {
    return 'Zakończ bez wyboru (nieprzyjaciel wybiera i odrzuca dwie karty)';
  }
  if (field === 'cardId') return 'Zakończ bez wyboru';
  if (field === 'found') return 'Nie znajduj karty (rezygnacja)';
  return 'Nie wskazuj celu';
}

/** Nazwa wybieranego obiektu per pole — intro kreatora („wskaż …”). */
function itemLabelOf(field) {
  if (field === 'cardId' || field === 'pickId' || field === 'found') return 'kartę';
  if (field === 'sacrificeLandId') return 'ląd do poświęcenia';
  if (field === 'sacrificeCreatureId') return 'stwora do poświęcenia';
  if (field === 'armyId') return 'armię';
  if (field === 'keepId') return 'legendę do zachowania';
  // M301: koszty „tapnij stwora” / „wygnij kartę” nazywają czynność z Oracle.
  if (field === 'tapCreatureId' || field === 'tapOtherCreatureId') return 'stwora do tapnięcia';
  if (field === 'exileTargetId') return 'kartę do wygnania';
  return 'cel';
}

/**
 * Plan wyboru JEDNEGO celu: grupa, w której KAŻDA komenda wskazuje dokładnie
 * jeden cel — trzy źródła:
 *  - `cast_spell` z `targets[1]` (Spread the Sickness: „zniszcz stwór”),
 *  - `resolve_trigger_target` z `targetId` (ETB Bone Shredder),
 *  - M299 (audyt modali wyboru): każda inna jednorodna grupa, której komendy
 *    wybierają kandydata polem z SINGLE_PICK_FIELDS (resolve_graveyard_top_
 *    choice, resolve_discard_choice, resolve_springbloom, resolve_amass_
 *    choice, resolve_opponent_target itd.); wariant odmowy (`done`/`skip`/
 *    null) daje dodatkowy wiersz (`allowNone`).
 * Wykluczenia: pojedyncza opcja (zwykła lista wystarczy), różne `xValue`
 * (licznik X musi zostać — obsługuje go multiTargetPlanOf).
 */
function singleTargetVariantKey(command) {
  // Ten kreator może wybrać wyłącznie `targets[0]`; każde inne pole komendy
  // musi więc być wspólne dla grupy. W przeciwnym razie (np. sacrificeTargetId,
  // payAltCost, kicker, dar, stuna) wybór celu wskazałby `.find()` pierwszy
  // wariant i po cichu zgubił drugą decyzję. Znormalizowane, serializowalne
  // pola zachowują się jak klucz bez zależności od kolejności właściwości.
  return JSON.stringify(Object.keys(command ?? {})
    .filter((key) => key !== 'targets')
    .sort()
    .map((key) => [key, command[key]]));
}

export function singleTargetPlanOf(commands) {
  const options = commands ?? [];
  // Ziarno jednej obowiązkowej pozycji (decyzja właściciela 2026-12-04):
  // wiersz na element puli, komendę buduje `commandForSingleTargetSelection`.
  const lone = options.length === 1 ? options[0] : null;
  const d = lone?.targetChoice;
  if (d && !d.roleIndices && d.slots.length === 1 && !d.optional?.[0] && !d.dependent
    && SINGLE_TARGET_CAST_TYPES.includes(lone.type)) {
    return {
      type: lone.type, objectId: lone.objectId, modeIndex: lone.modeIndex ?? null,
      targets: [...d.slots[0]], minTargets: 1, maxTargets: 1, hasX: false,
      singleMode: 'targets', allowNone: false, itemLabel: 'cel',
    };
  }
  if (options.length < 2) return null;
  // M301 (zlecenie właściciela — „podgląd kart targetów itp."): wybór
  // JEDNEGO celu to nie tylko cast_spell — aura castowana na gospodarza
  // (cast_permanent z targets[1]) i aktywacje z jednym celem (equip) mają
  // DOKŁADNIE ten sam kształt, a padały na ścianę przycisków (rozmiar 1 jest
  // poniżej progu multiTargetPlanOf). Typy wprost, nie „dowolny z targets":
  // L48 — plan prowadzi tylko rodziny o znanym sposobie wyboru.
  const spells = options.filter((cmd) => SINGLE_TARGET_CAST_TYPES.includes(cmd?.type)
    && Array.isArray(cmd.targets) && cmd.targets.length === 1);
  if (spells.length === options.length) {
    const xValues = new Set(spells.map((cmd) => cmd.xValue ?? null));
    if (xValues.size > 1) return null; // grupa z {X} → kreator z licznikiem
    // N: cel-only kreator nie zna Gift; nie łącz wyboru obietnicy tutaj.
    // Gdy gift jest mieszany, multiTargetPlanOf obsłuży oba wymiary osobno.
    if (!uniformGiftOf(spells)) return null;
    if (!spells.every((cmd) => cmd.objectId === spells[0].objectId
      && (cmd.modeIndex ?? null) === (spells[0].modeIndex ?? null))) return null;
    // A single-target wizard only represents the target choice. If the same
    // target group also varies by any other legal-command field, preserve every
    // option for the generic button fallback rather than selecting the first
    // command that matches the target (CR 601.2b/601.2h: cost choice/payment).
    if (new Set(spells.map(singleTargetVariantKey)).size > 1) return null;
    const targets = [];
    for (const cmd of spells) if (!targets.includes(cmd.targets[0])) targets.push(cmd.targets[0]);
    return {
      // M301: typ z komend (cast_spell / cast_permanent aury / activate_ability).
      type: spells[0].type,
      objectId: spells[0].objectId,
      modeIndex: spells[0].modeIndex ?? null,
      targets,
      minTargets: 1,
      maxTargets: 1,
      hasX: false,
      singleMode: 'targets',
      allowNone: false, // rzutu/aktywacji nie „odmawia się” — brak wiersza none
      itemLabel: 'cel',
    };
  }
  const triggers = options.filter((cmd) => cmd?.type === 'resolve_trigger_target' && 'targetId' in cmd);
  if (triggers.length === options.length) {
    const targets = [];
    for (const cmd of triggers) {
      if (cmd.targetId != null && !targets.includes(cmd.targetId)) targets.push(cmd.targetId);
    }
    if (targets.length < 2) return null; // jeden kandydat = zwykła lista
    return {
      type: 'resolve_trigger_target',
      targets,
      minTargets: 1,
      maxTargets: 1,
      hasX: false,
      singleMode: 'targetId',
      allowNone: triggers.some((cmd) => cmd.targetId == null),
      itemLabel: 'cel',
    };
  }
  // M299: ogólna rodzina jednowyborowa — jeden typ komendy, każdy wariant
  // wybiera kandydata tym samym polem albo jest odmową. Okna rzutu mają
  // własne etykiety K1/K2 (każda opcja = osobny rzut), stąd wykluczenie.
  if (SINGLE_PICK_EXCLUDED_TYPES.has(options[0]?.type)) return null;
  if (!options.every((cmd) => cmd?.type === options[0].type)) return null;
  const field = SINGLE_PICK_FIELDS.find((name) => options.some((cmd) => cmd[name] != null));
  if (!field) return null;
  if (!options.every((cmd) => isNonePickCommand(cmd, field) || cmd[field] != null)) return null;
  const targets = [];
  let liczbaWariantow = 0;
  for (const cmd of options) {
    if (isNonePickCommand(cmd, field)) continue;
    liczbaWariantow += 1;
    if (!targets.includes(cmd[field])) targets.push(cmd[field]);
  }
  if (targets.length < 2) return null; // jeden kandydat = zwykła lista
  // A2 (audyt PR #100): jeśli pod jednym kandydatem kryje się WIĘCEJ komend
  // niż jest kandydatów, decyzja ma drugi wymiar, którego ten kreator nie
  // potrafi wyrazić (szukanie z wieloma destynacjami: `cardId|destination` — silnik
  // dedupuje po krotce, gra oddaje wiersz na kandydata). Zwracamy null: lista
  // ofert silnika pokazuje wtedy każdy wariant osobno, z etykietą celu.
  if (liczbaWariantow !== targets.length) return null;
  return {
    type: options[0].type,
    targets,
    minTargets: 1,
    maxTargets: 1,
    hasX: false,
    singleMode: 'field',
    singleField: field,
    allowNone: options.some((cmd) => isNonePickCommand(cmd, field)),
    noneLabel: noneLabelOf(options, field),
    itemLabel: itemLabelOf(field),
  };
}

/**
 * Komenda odpowiadająca wskazanemu celowi (albo odmowie — `targetId: null`)
 * albo null; szukana wśród wariantów legalnych silnika (L48).
 */
export function commandForSingleTargetSelection(commands, { targetId, field = null }) {
  // Ziarno z jednopozycyjnym deskryptorem celów: komenda budowana, nie szukana.
  const seed = !field && commands?.length === 1 && commands[0]?.targetChoice?.slots?.length === 1
    && !commands[0].targetChoice.roleIndices ? commands[0] : null;
  if (seed) return targetId == null ? null : targetCommandForSelection(seed, [targetId]);
  return (commands ?? []).find((cmd) => {
    if (!cmd) return false;
    if (field) {
      // Ogólna rodzina jednowyborowa (M299): kandydat siedzi w `field`,
      // a pusty wybór = wariant odmowy (done/skip/null). M301: gałąź pola
      // idzie PIERWSZA — pola kosztów (tapCreatureId, exileTargetId…) bywają
      // na komendach typów z SINGLE_TARGET_CAST_TYPES (activate_ability,
      // cast_permanent) i tamten kształt (`targets[1]`) ich nie opisuje.
      if (targetId == null) return isNonePickCommand(cmd, field);
      return cmd[field] === targetId && !isNonePickCommand(cmd, field);
    }
    // M301: wspólny kształt „jeden cel w targets[1]" — cast_spell, aura
    // (cast_permanent) i aktywacje (equip); patrz singleTargetPlanOf.
    if (SINGLE_TARGET_CAST_TYPES.includes(cmd.type)) {
      return Array.isArray(cmd.targets) && cmd.targets.length === 1 && cmd.targets[0] === targetId;
    }
    if (cmd.type === 'resolve_trigger_target') {
      return 'targetId' in cmd && cmd.targetId === targetId;
    }
    return false;
  }) ?? null;
}

/**
 * Plan mulligana „zatrzymaj rękę albo weź mulligan” (`resolve_mulligan_choice`,
 * dwa warianty) — dwa czytelne wiersze zamiast dwóch wielkich przycisków.
 * Przy siódmym mulliganie oferta jest jednoelementowa → zwykła lista.
 * Etykiety wierszy (liczba kart w ręce) dokleja wywołujący (`plan.rows`).
 */
export function mulliganKeepPlanOf(commands) {
  const options = commands ?? [];
  if (options.length !== 2) return null;
  const list = options.filter((cmd) => cmd?.type === 'resolve_mulligan_choice' && typeof cmd.keep === 'boolean');
  if (list.length !== 2) return null;
  return {
    type: 'resolve_mulligan_choice',
    mulliganKeepMode: true,
    targets: [],
    hasX: false,
  };
}

// ===========================================================================
// M300 (zlecenie właściciela 2026-09-03): OKNA RZUTU do wspólnego kreatora.
//
// Okno Vaana (`resolve_exile_cast`), Halo Foragera (`resolve_grave_free_cast`),
// madness, rebound i suspend to grupy, w których KAŻDA opcja jest GOTOWYM
// wariantem rzutu (cele/X/tryb/stun — etykiety K1/K2 z audytu PR #94) albo
// odmową (`cast: false` / `decline: true`). To NIE jest „skomponuj cele”
// (multiTargetPlanOf) ani „wybierz jednego kandydata” (singleTargetPlanOf) —
// to „wybierz jedną z etykietowanych opcji”: jeden wiersz na opcję, radio,
// Zatwierdź oddaje komendę z legalCommands (L48).
// ===========================================================================

/** Typy komend okien rzutu — patrz nagłówek sekcji. */
export const CAST_WINDOW_TYPES = Object.freeze([
  'resolve_exile_cast', 'resolve_grave_free_cast', 'resolve_madness_cast',
  'resolve_rebound_cast', 'resolve_suspend_cast',
]);

/**
 * Plan okna rzutu albo null. Wiersze (`rows`: `{ id, label, cardId }`)
 * wypełnia wywołujący ETYKIETAMI z `labelChoiceOptions` (K1/K2: tryb, stun,
 * numeracja duplikatów) i cardId do podglądu — silnik planu nie zna sesji.
 */
export function castWindowPlanOf(commands) {
  const options = commands ?? [];
  if (options.length < 2) return null;
  const type = options[0]?.type;
  if (!CAST_WINDOW_TYPES.includes(type)) return null;
  if (!options.every((cmd) => cmd?.type === type)) return null;
  return {
    type,
    castWindowMode: true,
    targets: [],
    hasX: false,
    itemLabel: 'wariant',
    rows: options.map((cmd, i) => ({ id: `opt-${i}`, label: null, cardId: cmd.cardId ?? null })),
  };
}

/**
 * Komenda spod wiersza `opt-N` — tożsamościowo z oferty silnika (L48),
 * bo warianty różnią się polami, których plan nie zna (stun, X, tryb…).
 */
export function commandForCastWindowSelection(commands, rowId) {
  return commandForOptionRow(commands, rowId);
}

/**
 * A1/A2 cd. (zgłoszenie właściciela: modal z lupą → radio + Zatwierdź):
 * ta sama logika opt-N co okna rzutu, wyeksportowana dla ogólnego planu
 * przyciskowego (buttonsMode), żeby i tam Zatwierdź dawało właściwą komendę.
 */
export function commandForButtonsSelection(commands, rowId) {
  return commandForOptionRow(commands, rowId);
}

/**
 * Epic Experiment — pierwszy krok wyboru: karta, a nie para „karta × cel".
 * LegalCommands nadal zawiera pełne warianty (dla bota i walidacji), ale UI
 * dostaje jedną reprezentatywną, legalną komendę na każdą kartę w wygnaniu
 * oraz legalną opcję zakończenia. Po wybraniu karty wywołujący otwiera
 * następny krok z pełnym podzbiorem jej wariantów.
 */
export function epicChoiceCardPlanOf(commands) {
  const options = commands ?? [];
  if (options.length < 2 || !options.every((cmd) => cmd?.type === 'resolve_epic_choice')) return null;
  const finish = options.filter((cmd) => cmd.done === true);
  if (finish.length !== 1) return null;
  const byCard = new Map();
  for (const cmd of options) {
    if (cmd.done === true) continue;
    if (typeof cmd.cardId !== 'string' || cmd.cardId.length === 0) return null;
    if (!byCard.has(cmd.cardId)) byCard.set(cmd.cardId, cmd);
  }
  if (byCard.size === 0) return null;
  // Karty w kolejności legalCommands; „Zakończ” jest na końcu, po kartach.
  const cardChoices = [...byCard.values()];
  const cardCommands = [...cardChoices, finish[0]];
  return {
    type: 'resolve_epic_choice',
    epicChoiceCardMode: true,
    buttonsMode: true,
    targets: [],
    hasX: false,
    itemLabel: 'kartę do rzucenia',
    cardChoices,
    finishCommand: finish[0],
    commands: cardCommands,
    rows: cardCommands.map((_, i) => ({ id: `opt-${i}`, label: null, cardId: null })),
  };
}

/**
 * Epic Experiment — wybór trybu po wybraniu karty. Reprezentant nie jest
 * wysyłany do silnika: po potwierdzeniu wywołujący filtruje oryginalne
 * legalCommands po modeIndex i dopiero wtedy otwiera wybór celu/kosztu.
 */
export function epicChoiceModePlanOf(commands) {
  const options = commands ?? [];
  if (options.length < 2 || !options.every((cmd) => cmd?.type === 'resolve_epic_choice'
    && cmd.modeIndex != null && typeof cmd.cardId === 'string')) return null;
  const cardId = options[0].cardId;
  if (!options.every((cmd) => cmd.cardId === cardId)) return null;
  const modes = [...new Set(options.map((cmd) => cmd.modeIndex))].sort((a, b) => a - b);
  if (modes.length < 2) return null;
  const reps = modes.map((modeIndex) => options
    .filter((cmd) => cmd.modeIndex === modeIndex)
    .reduce((best, cmd) => ((cmd.targets?.length ?? 0) < (best.targets?.length ?? 0) ? cmd : best)));
  return {
    type: 'resolve_epic_choice',
    epicChoiceMode: true,
    objectId: cardId,
    cardId,
    modes,
    reps,
    targets: [],
    hasX: false,
    itemLabel: 'tryb',
    castWindowMode: true,
    rows: reps.map((_, i) => ({ id: `opt-${i}`, label: null, cardId: null })),
  };
}

/**
 * Epic Experiment — wybór jednego celu po wybraniu karty/trybu. Warianty
 * innych kosztów (np. „poświęć stwora”) mogą współistnieć z tym samym celem;
 * dlatego plan służy wyłącznie do wskazania celu, a wywołujący zawęża pełne
 * legalCommands po zatwierdzeniu i prowadzi ewentualny kolejny krok.
 *
 * Obsługuje także pojedynczą legalną komendę: nawet gdy jest tylko jeden
 * kandydat, cel pozostaje widocznym, potwierdzanym krokiem po wyborze karty.
 */
export function epicChoiceTargetPlanOf(commands) {
  const options = commands ?? [];
  if (options.length === 0 || !options.every((cmd) => cmd?.type === 'resolve_epic_choice'
    && typeof cmd.cardId === 'string' && Array.isArray(cmd.targets))) return null;
  const cardId = options[0].cardId;
  const modeIndex = options[0].modeIndex ?? null;
  if (!options.every((cmd) => cmd.cardId === cardId && (cmd.modeIndex ?? null) === modeIndex)) return null;

  // Ziarno z deskryptorem celów (decyzja właściciela 2026-12-04): jeden
  // wiersz na element puli pozycji (jedna pozycja — lista jak dawniej,
  // wiele — sekcje per pozycja); komendę buduje `targetCommandForSelection`.
  const descriptorPlan = options.length === 1 ? targetChoicePlanOf(options[0]) : null;
  if (descriptorPlan) {
    const single = descriptorPlan.slots.length === 1 && !descriptorPlan.slotOptional[0];
    return {
      ...(single ? { targets: descriptorPlan.slots[0], minTargets: 1, maxTargets: 1, hasX: false,
        singleMode: 'targets', allowNone: false } : descriptorPlan),
      type: 'resolve_epic_choice',
      epicChoiceTargetMode: true,
      targetChoiceMode: true,
      cardId,
      orderedTargets: true,
      itemLabel: single ? 'cel' : 'cele',
    };
  }

  // Zachowaj pozostałe wymiary, które wspólny picker potrafi przedstawić
  // (X, dodatkowy koszt, stun i Gift) obok celów w DRUGIM kroku. Nadal są
  // planowane z legalCommands, więc nie powstaje lista ich iloczynu z celami.
  const multi = multiTargetPlanOf(options);
  if (multi?.targets?.length > 0) {
    return {
      ...multi,
      type: 'resolve_epic_choice',
      epicChoiceTargetMode: true,
      cardId,
      orderedTargets: Boolean(multi.slots),
      itemLabel: multi.multiTarget ? 'cele' : 'cel',
    };
  }

  // Zwykły cel pojedynczy (Shock itp.) — cel jest osobnym krokiem nawet przy
  // jednym legalnym kandydacie, także gdy silnik zwrócił tylko jedną legalną
  // komendę. Nierozpoznane dalsze wymiary zostaną zawężone po wyborze celu.
  if (options.every((cmd) => cmd.targets.length === 1 && cmd.targets[0] != null)) {
    return {
      type: 'resolve_epic_choice',
      epicChoiceTargetMode: true,
      cardId,
      targets: [...new Set(options.map((cmd) => cmd.targets[0]))],
      minTargets: 1,
      maxTargets: 1,
      hasX: false,
      singleMode: 'targets',
      allowNone: false,
      itemLabel: 'cel',
    };
  }
  return null;
}

/**
 * Cele z deskryptora (`targetChoice`) — decyzja właściciela 2026-12-04:
 * silnik nie wylicza krotek celów, oferta niesie ziarno i pule per pozycja.
 * Stół pokazuje sekcję na każdą pozycję (pula; pozycja „up to” może zostać
 * pusta), komendę buduje `targetCommandForSelection`, a legalność sprawdza
 * silnik dla tej jednej komendy. Pula zależna (Memory's Journey: karty z
 * grobu wskazanego gracza) pokazuje sumę pul graczy — wybór spoza puli
 * wskazanego gracza nie daje komendy (Zatwierdź gaśnie). Role one-or-both
 * (`roleIndices`) mają własny plan (`chooseOneOrBothPlanOf`).
 */
export function targetChoicePlanOf(cmd) {
  const d = cmd?.targetChoice;
  if (!d || d.roleIndices || !Array.isArray(d.slots) || d.slots.length === 0) return null;
  // „Up to N” jako zbiór: wór z puli (+ warstwa „one of them”), nie pozycje.
  if (d.packed) {
    const bag = multiTargetPlanOf([cmd]);
    return bag ? { ...bag, targetChoiceMode: true, objectId: cmd.objectId ?? cmd.cardId ?? null } : null;
  }
  const slots = d.slots.map((pool, i) => {
    const dep = d.dependent?.[i];
    return dep ? [...new Set(Object.values(dep.byPlayer ?? {}).flat())] : [...pool];
  });
  const targets = [...new Set(slots.flat())];
  const optionalCount = d.slots.filter((_, i) => d.optional?.[i]).length;
  return {
    type: cmd.type,
    targetChoiceMode: true,
    targets,
    slots,
    slotOptional: d.slots.map((_, i) => Boolean(d.optional?.[i])),
    minTargets: d.slots.length - optionalCount,
    maxTargets: d.slots.length,
    hasX: false,
    objectId: cmd.objectId ?? cmd.cardId ?? null,
    modeIndex: cmd.modeIndex ?? null,
  };
}

/**
 * Ofiary „po jednym stworze każdego koloru” (Angel's Herald) z deskryptora
 * `sacrificeChoice` (kształt `targetChoice`: pozycja = kolor, stwory różne):
 * ten sam kreator pozycji co cele, komenda budowana z wyboru per pozycja
 * (decyzja właściciela 2026-12-04 — bez listy trójek).
 */
export function sacrificeChoicePlanOf(cmd) {
  const d = cmd?.sacrificeChoice;
  if (!d || !Array.isArray(d.slots) || d.slots.length === 0) return null;
  const plan = targetChoicePlanOf({ type: cmd.type, objectId: cmd.objectId, targetChoice: d });
  return plan ? { ...plan, targetChoiceMode: false, sacrificeChoiceMode: true, colors: d.colors ?? [] } : null;
}

export function commandForSacrificeChoiceSelection(commands, slotChoice) {
  const seed = (commands ?? []).find((cmd) => cmd?.sacrificeChoice);
  return seed ? sacrificeCommandForSelection(seed, slotChoice) : null;
}

/** Komenda z wyboru per pozycja (null = pusta pozycja „up to”). */
export function commandForTargetChoiceSelection(commands, slotChoice) {
  const seed = (commands ?? []).find((cmd) => cmd?.targetChoice);
  return seed ? targetCommandForSelection(seed, slotChoice) : null;
}

/**
 * Koszt dodatkowy „discard N cards” (CR 601.2h) w każdym oknie rzutu (Epic
 * Experiment, Discover, Baral, Vaan, grób, suspend, rebound). Decyzja
 * właściciela 2026-12-04: silnik NIE wylicza kombinacji kart — oferta niesie
 * jedno ziarno z deskryptorem `discardChoice` ({ candidateIds, count }).
 * Stół pokazuje karty puli jako jeden krok wielokrotnego wyboru, buduje
 * komendę z zaznaczenia (`discardCommandForSelection`), a legalność
 * sprawdza silnik dla tej jednej komendy.
 */
export function discardCostPlanOf(cmd) {
  const d = cmd?.discardChoice;
  if (!d || !Array.isArray(d.candidateIds) || !Number.isInteger(d.count) || d.count < 1
    || d.candidateIds.length < d.count || !d.candidateIds.every((id) => typeof id === 'string')) return null;
  return {
    type: cmd.type,
    epicChoiceDiscardMode: true,
    discardMode: true,
    cardId: cmd.cardId ?? cmd.objectId ?? null,
    targets: [...d.candidateIds],
    minTargets: d.count,
    maxTargets: d.count,
    count: d.count,
    hasX: false,
    itemLabel: 'karty do odrzucenia',
  };
}

/**
 * Convoke/improvise (CR 702.51a/702.126a) z deskryptora `paymentChoice`:
 * człowiek zaznacza źródła do tapnięcia (1..max) — silnik nie wylicza
 * podzbiorów (decyzja właściciela 2026-12-04). Kolory płatności dobiera
 * protokół jednym dopasowaniem; legalność reszty kosztu sprawdza execute.
 */
export function paymentChoicePlanOf(cmd) {
  const d = cmd?.paymentChoice;
  if (!d || !Array.isArray(d.candidates) || !Number.isInteger(d.max) || d.max < 1
    || d.candidates.length < 1) return null;
  const convoke = d.field === 'convokePayments';
  return {
    type: cmd.type,
    paymentChoiceMode: true,
    cardId: cmd.objectId ?? null,
    targets: d.candidates.map((c) => c.id),
    minTargets: 1,
    maxTargets: d.max,
    hasX: false,
    itemLabel: convoke ? 'stwory do tapnięcia (convoke)' : 'artefakty do tapnięcia (improvise)',
  };
}

export function commandForPaymentChoiceSelection(commands, selected) {
  const seed = (commands ?? []).find((cmd) => cmd?.paymentChoice);
  return seed ? paymentCommandForSelection(seed, Array.isArray(selected) ? selected : []) : null;
}

/** Router modali: prośba z JEDNYM ziarnem kosztu odrzucenia → krok kart. */
export function epicChoiceDiscardPlanOf(commands) {
  const options = commands ?? [];
  return options.length === 1 ? discardCostPlanOf(options[0]) : null;
}

export function commandForEpicDiscardSelection(commands, selected, count) {
  const seed = (commands ?? []).find((cmd) => cmd?.discardChoice?.count === count);
  return seed ? discardCommandForSelection(seed, Array.isArray(selected) ? selected : []) : null;
}

/**
 * M2 (dokończenie zgłoszenia właściciela 2026-09-19b, Robbers) — KROK 1
 * dwustopniowego rzutu czaru modalnego:
 *
 *   „(1) Klikam w »Twoje działania« w »Rzuć: You're Confronted by Robbers
 *    (koszt)« → (2) Wybieram Stall for Time albo Call for Aid → (3) Otwiera
 *    się nowy modal z możliwymi do tapnięcia kreaturami, których mogę
 *    zaznaczyć »up to 3« i zatwierdzić.”
 *
 * Plan kroku 1: wiersz na TRYB (ten sam komponent co okna rzutu —
 * `castWindowMode`: radio + Zatwierdź), a `reps` to komendy-reprezentanty
 * trybów. Reprezentant = wariant z NAJMNIEJSZĄ liczbą celów: tryb „up to N”
 * zawsze oferuje wariant pusty, więc wybór jest wykonalny dla każdego trybu
 * (cele wybiera krok 2). Sam plan nie buduje komend (L48) — `reps` to
 * komendy z ofert silnika.
 */
/**
 * M405/C (uwaga z gry — Vandalize): „Choose one or both — Destroy target
 * artifact. Destroy target land.” Model katalogu spłaszcza „one or both”
 * do trzech trybów (artifact / land / both — komentarz przy karcie), więc
 * surowa lista wariantów to trzy WIELOSKŁADNIKOWE opcje z celami wpiętymi
 * „pierwsze z brzegu”. Właściciel: „Zamiast multi-target modal z możliwością
 * wybrania 0-1 artefaktu ze wszystkich możliwych oraz 0-1 lądu ze wszystkich
 * możliwych dostałem jakiś bezsensowny modal wyboru z trzema opcjami”.
 *
 * Plan czyta kształt RODZINY KOMEND (ADR 0002 — zero nazw kart):
 *  - dokładnie jeden tryb ZŁOŻONY (arność ≥ 2) dostarcza GNIAZDA wyboru
 *    (kandydaci pozycji z jego wariantów),
 *  - każdy tryb prostszy (arność 1, jednolita w rodzinie) ma kandydatów
 *    zawartych w DOKŁADNIE jednym gnieździe — to tryb „tylko to gniazdo”
 *    (znika, gdy gracz zostawi gniazdo puste),
 *  - każde gniazdo ma swój tryb; wybór = komenda z legalCommands (L48).
 *
 * Gniazda są OPCJONALNE (0–1), wymagane co najmniej jedno — „choose one or
 * both”. Kandydat może należeć do kilku gniazd (ląd-artefakt typu Great
 * Furnace: „zniszcz artefakt” i „zniszcz ląd” to RÓŻNE tryby na tym samym
 * obiekcie) — stąd dopasowanie po zawartości, nie po rozłączności (M207).
 */
/**
 * Ziarna trybów bez jawnych ról (decyzja właściciela 2026-12-04: każdy tryb
 * to JEDNO ziarno z deskryptorem, nie lista krotek) — role wyprowadzamy z
 * pul deskryptorów tak, jak dawny plan z wyliczonych krotek: tryb o
 * największej arności wyznacza gniazda, tryby 1-celowe wiążą gniazdo, którego
 * pula zawiera ich pulę (przy pełnym pokryciu decyduje `oneOrBothSlot`).
 * Same tryby 1-celowe = kształt „jeden z trybów” (gniazdo na tryb).
 */
function withDerivedRoles(options, spell) {
  if (options.every(c => Array.isArray(c.targetChoice.roleIndices))) return {options, oneOfModes: false};
  if (options.length < 2 || options.some(c => !Number.isInteger(c.modeIndex) || c.targetChoice.dependent
    || (c.targetChoice.optional ?? []).some(Boolean))) return null;
  const modes = options.map(c => c.modeIndex);
  if (new Set(modes).size !== modes.length) return null;
  const arity = c => c.targetChoice.slots.length;
  const maxArity = Math.max(...options.map(arity));
  if (options.some(c => arity(c) === 0)) return null;
  const withRoles = (c, roleIndices) => ({...c, targetChoice: {...c.targetChoice, roleIndices}});
  if (maxArity === 1) {
    return {options: options.map((c, i) => withRoles(c, [i])), oneOfModes: true};
  }
  const combos = options.filter(c => arity(c) === maxArity);
  if (combos.length !== 1) return null;
  const combo = combos[0];
  const taken = new Set();
  const out = [];
  for (const c of options) {
    if (c === combo) { out.push(withRoles(c, combo.targetChoice.slots.map((_, i) => i))); continue; }
    if (arity(c) !== 1) return null;
    const pool = c.targetChoice.slots[0];
    const fits = combo.targetChoice.slots.flatMap((ids, i) => pool.every(id => ids.includes(id)) ? [i] : []);
    const declared = spell?.modes?.[c.modeIndex]?.oneOrBothSlot;
    const slot = Number.isInteger(declared) && fits.includes(declared) ? declared : (fits.length === 1 ? fits[0] : null);
    if (slot == null || taken.has(slot)) return null;
    taken.add(slot);
    out.push(withRoles(c, [slot]));
  }
  if (taken.size !== maxArity) return null;
  return {options: out, oneOfModes: false};
}

export function chooseOneOrBothPlanOf(commands, spell = null) {
  const seeded = commands ?? [];
  const derived = seeded.length && seeded.every(c => c?.type === 'cast_spell' && c.targetChoice)
    ? withDerivedRoles(seeded, spell) : null;
  if (seeded.length && seeded.every(c => c?.type === 'cast_spell' && c.targetChoice) && !derived) return null;
  const options = derived?.options ?? seeded;
  if (derived) {
    // Warianty jednej intencji różnią się tylko trybem/wybranymi celami.
    // Odmienne koszty/dary nie mogą zostać cicho sklejone w plan ról.
    const announcement = ({targets, modeIndex, targetChoice, ...rest}) => JSON.stringify(rest);
    if (!options.every(c => announcement(c) === announcement(options[0]))) return null;
    const slots = [], slotModes = [];
    for (const c of options) {
      const d = c.targetChoice;
      d.roleIndices.forEach((role, i) => {
        slots[role] ??= [];
        for (const id of d.slots[i]) if (!slots[role].includes(id)) slots[role].push(id);
        if (d.roleIndices.length === 1) slotModes[role] = c.modeIndex;
      });
    }
    // Obie role istnieją również wtedy, gdy legalna jest tylko druga.
    const count = Math.max(2, slots.length);
    return {chooseOneOrBothMode: true, type: 'cast_spell', objectId: options[0].objectId,
      ...(derived.oneOfModes ? {oneOfModesShape: true, modeIndex: null} : {}),
      slots: Array.from({length: count}, (_, i) => slots[i] ?? []),
      slotOptional: Array(count).fill(true), slotModes, roleCommands: options,
      targets: [...new Set(slots.flat())], minTargets: 0, maxTargets: count,
      hasX: false, itemLabel: 'cele', selectionHint: derived.oneOfModes
        ? 'wskaż cel DOKŁADNIE jednej pozycji (0–1)' : 'wskaż 0–1 cel na każdą pozycję (co najmniej jedną)'};
  }
  if (options.length < 2) return null;
  if (!options.every((cmd) => cmd?.type === 'cast_spell' && cmd.modeIndex != null
    && Array.isArray(cmd.targets) && cmd.targets.length > 0)) return null;
  // N (uzupełnienie audytu PR #161): niejednolity dar (tryb × obietnica,
  // CR 702.174a) — jedyny plan składający warianty BEZ guardu `uniformGiftOf`
  // (L72: pięć planów go miało, temu brakowało). Mapa `bySelection` jest
  // kluczowana samymi gniazdami (`a|b`) i nie zna `gifted` — wariant z darem
  // nadpisywałby wpis wariantu bez daru przy tym samym zestawie wyborów
  // (cicha utrata obietnicy). Kontrakt K trzyma warianty daru w jednej
  // grupie modalnej, więc plan musi je rozdzielać przez fallback
  // `buttonsPlanOf` (wiersz na wariant).
  if (!uniformGiftOf(options)) return null;
  const objectId = options[0].objectId;
  if (!options.every((cmd) => cmd.objectId === objectId)) return null;
  const byMode = new Map();
  for (const cmd of options) {
    const list = byMode.get(cmd.modeIndex) ?? [];
    list.push(cmd);
    byMode.set(cmd.modeIndex, list);
  }
  if (byMode.size < 2) return null;
  const arityOf = new Map();
  for (const [mode, list] of byMode) {
    const arities = new Set(list.map((c) => c.targets.length));
    if (arities.size !== 1) return null; // tryb o mieszanej arności = nie ten kształt
    arityOf.set(mode, [...arities][0]);
  }
  const maxArity = Math.max(...arityOf.values());
  if (maxArity < 2) {
    // Kształt B: same tryby 1-CELOWE („kontra albo zwrot”, np. Steel Sabotage).
    // Historyczne zgłoszenie dotyczyło Twiddle; od F7/PR140 ta karta jest
    // niemodalna i NIE używa tej gałęzi. Właściciel zgłaszał:
    // „zamiast modala wyboru wszystkich możliwych celów do tapnięcia
    // i odtapowania dostaję jakieś losowe (pewnie pierwsze możliwe) targety —
    // jeden do tapa, jeden do untapa”. Gniazdo = KAŻDY tryb (kandydaci tego
    // trybu w wierszach 0–1); wypełnienie jednego gniazda = ten tryb z tym
    // celem, więcej gniazd = brak komendy (czar jest „choose one”), zero = brak.
    if (maxArity !== 1) return null; // tryby 0-celowe/mieszane → castMode (krok 1–2)
    if (![...arityOf.values()].every((a) => a === 1)) return null;
    const modeList = [...byMode.keys()].sort((a, b) => a - b);
    if (modeList.length < 2) return null;
    const slots = [];
    const slotModes = [];
    const modeSlot = new Map();
    for (const [i, mode] of modeList.entries()) {
      const ids = [];
      for (const cmd of byMode.get(mode)) {
        const id = cmd.targets[0];
        if (id != null && !ids.includes(id)) ids.push(id);
      }
      if (ids.length === 0) return null;
      slots.push(ids);
      slotModes.push(mode);
      modeSlot.set(mode, [i]);
    }
    const bySelection = new Map();
    for (const cmd of options) {
      const picks = new Array(modeList.length).fill('');
      picks[modeSlot.get(cmd.modeIndex)[0]] = String(cmd.targets[0]);
      bySelection.set(picks.join('|'), cmd);
    }
    const targets = [];
    for (const ids of slots) for (const id of ids) if (!targets.includes(id)) targets.push(id);
    return {
      chooseOneOrBothMode: true,
      oneOfModesShape: true,
      type: 'cast_spell',
      objectId,
      modeIndex: null,
      slots,
      slotOptional: slots.map(() => true),
      slotModes,
      targets,
      minTargets: 0,
      maxTargets: slots.length,
      hasX: false,
      itemLabel: 'cele',
      selectionHint: 'wskaż cel DOKŁADNIE jednej pozycji (0–1)',
      bySelection,
    };
  }
  const comboModes = [...byMode.keys()].filter((m) => arityOf.get(m) === maxArity);
  if (comboModes.length !== 1) return null;
  const comboMode = comboModes[0];
  const slots = [];
  for (let i = 0; i < maxArity; i += 1) {
    const ids = [];
    for (const cmd of byMode.get(comboMode)) {
      const id = cmd.targets[i];
      if (id != null && !ids.includes(id)) ids.push(id);
    }
    if (ids.length === 0) return null;
    slots.push(ids);
  }
  // tryby 1-celowe wiążą dokładnie jedno gniazdo (kandydaci ⊆ gniazda)
  const slotModes = new Array(maxArity).fill(null);
  const modeSlot = new Map([[comboMode, slots.map((_, i) => i)]]);
  for (const [mode, list] of byMode) {
    if (mode === comboMode) continue;
    if (arityOf.get(mode) !== 1) return null;
    const cands = [...new Set(list.flatMap((c) => c.targets))];
    const fits = [];
    slots.forEach((ids, i) => {
      if (cands.every((id) => ids.includes(id))) fits.push(i);
    });
    // Pule mogą się pokrywać w całości (jeden artifact creature token). Dane
    // trybu jawnie określają wtedy slot; bez nich nie zgadujemy po kolejności.
    const declared = spell?.modes?.[mode]?.oneOrBothSlot;
    const slot = Number.isInteger(declared) && fits.includes(declared)
      ? declared : (fits.length === 1 ? fits[0] : null);
    if (slot == null || slotModes[slot] != null) return null;
    slotModes[slot] = mode;
    modeSlot.set(mode, [slot]);
  }
  if (slotModes.some((m) => m == null)) return null;
  // mapa WYBÓR→KOMENDA (klucz `a|b`, '' = gniazdo puste)
  const bySelection = new Map();
  for (const cmd of options) {
    const picks = new Array(maxArity).fill('');
    const binding = modeSlot.get(cmd.modeIndex);
    cmd.targets.forEach((id, j) => { picks[binding[j]] = String(id); });
    bySelection.set(picks.join('|'), cmd);
  }
  const targets = [];
  for (const ids of slots) for (const id of ids) if (!targets.includes(id)) targets.push(id);
  return {
    chooseOneOrBothMode: true,
    type: 'cast_spell',
    objectId,
    modeIndex: null,
    slots,
    slotOptional: slots.map(() => true),
    slotModes,
    targets,
    minTargets: 0,
    maxTargets: maxArity,
    hasX: false,
    itemLabel: 'cele',
    selectionHint: 'wskaż 0–1 cel na każdą pozycję (co najmniej jedną)',
    bySelection,
  };
}

/** Dobór komendy dla wyboru gniazd (null = brak wariantu, „Zatwierdź” gaśnie). */
export function commandForChooseOneOrBoth(plan, slotChoice) {
  if (!plan?.chooseOneOrBothMode) return null;
  if (plan.roleCommands) {
    const picks = slotChoice ?? plan.slots.map(() => null);
    if (!Array.isArray(picks) || picks.length !== plan.slots.length) return null;
    const roles = picks.flatMap((id, i) => id == null ? [] : [i]);
    const template = plan.roleCommands.find(c => c.targetChoice.roleIndices.length === roles.length
      && c.targetChoice.roleIndices.every((role, i) => role === roles[i]));
    return template ? targetCommandForSelection(template, roles.map(role => picks[role])) : null;
  }
  const key = (slotChoice ?? plan.slots.map(() => null))
    .map((id) => (id == null ? '' : String(id))).join('|');
  return plan.bySelection.get(key) ?? null;
}

/** Niezależne składniki trybów złożonych; komenda nadal pochodzi z oferty. */
export function chooseModesPlanOf(commands, spell) {
  const options = commands ?? [];
  const type = options[0]?.type;
  const idOf = c => type === 'resolve_epic_choice' ? c.cardId : c.objectId;
  if (options.length < 2 || !['cast_spell', 'resolve_epic_choice', 'resolve_exile_cast', 'resolve_grave_free_cast', 'resolve_hand_free_cast', 'resolve_madness_cast', 'resolve_rebound_cast', 'resolve_suspend_cast'].includes(type)
    || !idOf(options[0]) || !options.every(c => c?.type === type
      && idOf(c) === idOf(options[0]) && Number.isInteger(c.modeIndex))) return null;
  if (new Set(options.map(c => c.modeIndex)).size < 2) return null;
  const modes = spell?.modes ?? [];
  const bySelection = new Map(), labels = new Map();
  let count = null;
  for (const cmd of options) {
    const components = modes[cmd.modeIndex]?.choiceComponents;
    if (!Array.isArray(components) || components.length < 2
      || components.some(c => !Number.isInteger(c?.index) || typeof c.name !== 'string')) return null;
    count ??= components.length;
    if (components.length !== count || new Set(components.map(c => c.index)).size !== count) return null;
    for (const c of components) {
      if (labels.has(c.index) && labels.get(c.index) !== c.name) return null;
      labels.set(c.index, c.name);
    }
    const key = components.map(c => c.index).sort((a,b) => a-b).join(',');
    // Dodatkowe warianty tego samego trybu rozwiązuje kolejny krok kaskady.
    if (!bySelection.has(key)) bySelection.set(key, cmd);
  }
  const rows = [...labels].sort((a,b) => a[0]-b[0]).map(([id,label]) => ({ id: String(id), label }));
  return { chooseModesMode: true, rows, count, bySelection, itemLabel: 'tryby',
    minTargets: count, maxTargets: count, targets: rows.map(r => r.id), hasX: false };
}

export function commandForChooseModes(plan, chosen) {
  if (!plan?.chooseModesMode || chosen?.length !== plan.count || new Set(chosen).size !== plan.count) return null;
  const ids = chosen.map(Number);
  if (ids.some(id => !Number.isInteger(id))) return null;
  return plan.bySelection.get(ids.sort((a,b) => a-b).join(',')) ?? null;
}

export function castModePlanOf(commands) {
  const options = commands ?? [];
  if (options.length < 2) return null;
  // Wyłącznie warianty JEDNEGO rzutu: ta sama karta, ten sam typ komendy,
  // każda komenda niesie tryb (deskryptor `modeIndex`, ADR 0002 — zero nazw kart).
  if (!options.every((cmd) => cmd?.type === 'cast_spell' && cmd.modeIndex != null)) return null;
  // N: niejednolity dar (tryb × obietnica) — reps biorą pierwszy wariant,
  // wybór daru przepadłby w kroku 2 (kreator celów, patrz uniformGiftOf).
  if (!uniformGiftOf(options)) return null;
  const objectId = options[0].objectId;
  if (!options.every((cmd) => cmd.objectId === objectId)) return null;
  const modes = [...new Set(options.map((cmd) => cmd.modeIndex))].sort((a, b) => a - b);
  if (modes.length < 2) return null;
  const reps = modes.map((modeIndex) => {
    const variants = options.filter((cmd) => cmd.modeIndex === modeIndex);
    return variants.reduce((best, cmd) =>
      ((cmd.targets?.length ?? 0) < (best.targets?.length ?? 0) ? cmd : best));
  });
  return {
    castModeMode: true,
    type: 'cast_spell',
    objectId,
    modes,
    reps,
    targets: [],
    hasX: false,
    itemLabel: 'tryb',
    // Ten sam komponent co okna rzutu (wiersz + radio + Zatwierdź).
    castWindowMode: true,
    rows: reps.map((cmd, i) => ({ id: `opt-${i}`, label: null, cardId: cmd.cardId ?? cmd.objectId })),
  };
}

// E7 (2026-09-20c): usunięto stąd `modeFollowUpPlanOf` — lustrzaną kopię kaskady
// panelu z `main.js` („co jest krokiem 2 po wyborze trybu"). Produkcja po wyborze
// trybu wchodzi PONOWNIE w tę samą kaskadę (`openChoiceRequest` z podzbiorem
// wariantów), więc krok 2 ma jedno źródło i zna wszystkie plany; lustro znało ich
// cztery i w INNEJ kolejności (multi przed window, choć M300/1 wymaga odwrotnie —
// `castWindowPlanOf` musi biec pierwszy, bo warianty okien niosą `targets`).
// Kopię wołały wyłącznie testy M2/2–M2/4, które teraz pinują funkcje produkcji
// (L5: pin ma opisywać ścieżkę gracza; L41: jedna reguła — jedno miejsce).

function commandForOptionRow(commands, rowId) {
  const match = /^opt-(\d+)$/.exec(String(rowId ?? ''));
  if (!match) return null;
  return (commands ?? [])[Number(match[1])] ?? null;
}

// ===========================================================================
// M301→M302 (decyzje właściciela 2026-09-03): KAŻDY modal wyboru stoi na tym
// samym helperze — różnią się parametry, podstawa jest jedna („żeby wszelkie
// zmiany — np. czcionki, ikonki podglądu itp. — były w jednym miejscu”).
//
// M301 zaczął od małych enumeracji (2–5 opcji, 18 rodzin §3b). M302 domyka:
// plan przyciskowy jest OGÓLNY — każda grupa ≥2 opcji, której nie wziął
// wcześniejszy dedykowany plan albo wizard typowany (scry/surveil/index,
// walka, podział obrażeń, escape), dostaje wiersze-przyciski we wspólnym
// kreatorze. Odpadają „rodziny odroczone”: search_choice, undercity, grupy
// „1 kandydat + odmowa” (Jill) — wszystko jedzie przez jeden komponent.
//
// Semantyka przyciskowa: JEDEN klik = DOKŁADNA komenda silnika (tożsamość
// z legalCommands — lookup opt-N, L48). Awaryjna ściana renderChoiceRequest
// zostaje wyłącznie jako siatka bezpieczeństwa dla grup pustych.
// ===========================================================================

/**
 * Ogólny plan przyciskowy albo null (grupy <2 opcji nie otwierają modala —
 * panel akcji). Wiersze (`rows`: `{ id, label, cardId }`) wypełnia
 * wywołujący etykietami z `labelChoiceOptions` i cardId do podglądu — jak
 * okna rzutu (M300). Plan nie zna typów komend: przycisk niesie swoją
 * komendę, więc jednorodność typu NIE jest warunkiem (M302).
 */
export function buttonsPlanOf(commands) {
  const options = commands ?? [];
  if (options.length < 2) return null;
  return {
    type: options[0]?.type ?? null,
    buttonsMode: true,
    targets: [],
    hasX: false,
    rows: options.map((_, i) => ({ id: `opt-${i}`, label: null, cardId: null })),
  };
}

/**
 * Komenda odpowiadająca zaznaczonym kartom albo null (wybór nielegalny =
 * brak takiej komendy — UI nie buduje komendy z palca, L48).
 *
 * M304 (klin znaleziony Żywym Testerem): silnik deduplikuje kombinacje
 * „odłóż N na spód" po multizbiorze DEFINICJI kart i zostawia JEDNEGO
 * reprezentanta z konkretnymi INSTANCJAMI (M119/Z3), a kreator rysuje wiersz
 * na każdą instancję. Szukanie po dokładnych id instancji gubiło wybór
 * „tej drugiej kopii" tej samej karty — Zatwierdź milczało przy legalnej
 * decyzji. Z tłumaczem `defOf(instancja) → definicja` porównujemy multi-zbiory
 * DEFINICJI: reprezentant jest semantycznie tą samą decyzją (tak definiuje ją
 * sam dedup silnika), więc jego komenda jest prawidłowym wynikiem wyboru.
 * Bez tłumacza — dotychczasowe dokładne dopasowanie (kompatybilność).
 */
export function commandForMulliganSelection(commands, cardIds, defOf = null) {
  const list = cardIds ?? [];
  const keyOf = (ids) => [...ids].map((id) => (defOf ? (defOf(id) ?? id) : id)).sort().join('|');
  const selection = keyOf(list);
  const cmd = (commands ?? []).find((entry) =>
    entry?.type === 'resolve_mulligan_bottom_choice'
    && Array.isArray(entry.cardIds)
    && entry.cardIds.length === list.length
    && keyOf(entry.cardIds) === selection);
  return cmd ?? null;
}

/**
 * G, etap 3 (wzorzec kreatora walki z etapu 1): komenda dla wyboru
 * mulligan-bottom. Najpierw reprezentant z oferty (dawne zachowanie,
 * M304), a gdy wyboru nie ma wśród ZIAREN oferty — konstrukcja z planu
 * (kandydaci + wymagana liczba), bo silnik waliduje każdy legalny zestaw
 * przy execute; kreator nie może klinować się na nieobecności wariantu.
 * Wybór spoza puli albo o złej liczbie nadal daje null (brak komendy).
 */
export function commandForMulliganBottomSelection(plan, commands, cardIds, defOf = null) {
  const offered = commandForMulliganSelection(commands, cardIds, defOf);
  if (offered) return offered;
  const list = [...(cardIds ?? [])];
  const pool = plan?.cardIds ?? plan?.targets ?? [];
  if (!plan || plan.type !== 'resolve_mulligan_bottom_choice') return null;
  if (list.length !== (plan.count ?? -1)) return null;
  if (new Set(list).size !== list.length) return null;
  if (list.some((id) => !pool.includes(id))) return null;
  return {
    type: 'resolve_mulligan_bottom_choice',
    playerId: plan.playerId ?? commands?.[0]?.playerId ?? null,
    cardIds: list,
  };
}


/** Odrzuć N kart: zwarty plan z oferty pojedynczych kandydatów i decyzji.
 * Bez generowania podzbiorów ręki; engine waliduje pełną listę cardIds. */
export function discardPlanOf(commands, view) {
  const pending = view?.pendingDiscardChoice;
  const list = commands ?? [];
  if (!pending || pending.count <= 1 || pending.allowDecline || list.length === 0
    || !list.every(c => c.type === 'resolve_discard_choice' && c.cardId != null && c.playerId === view.playerId)) return null;
  const targets = [...new Set(list.map(c => c.cardId))];
  if (targets.length < pending.count) return null;
  return { type: 'resolve_discard_choice', playerId: view.playerId, targets,
    count: pending.count, minTargets: pending.count, maxTargets: pending.count,
    hasX: false, discardMode: true, itemLabel: 'karty',
    purpose: pending.purpose, sourceCardId: pending.sourceCardId };
}
export function commandForDiscardSelection(plan, selected) {
  if (!plan?.discardMode || !Array.isArray(selected) || selected.length !== plan.count
    || new Set(selected).size !== selected.length || selected.some(id => !plan.targets.includes(id))) return null;
  return { type: 'resolve_discard_choice', playerId: plan.playerId, cardIds: [...selected] };
}

// ===========================================================================
// A2 (znalezisko właściciela 2026-09-12, Balamb Garden): WYBÓR ZAŁOGI.
// Klik w „Obsadź/Osiodłaj" nie wykonuje od razu domyślnego podzbioru ani nie
// pokazuje ściany kombinacji (E2 usunął enumerację z silnika) — otwiera ten
// kreator: lista kandydatów z ptaszkiem, licznik mocy na żywo, Zatwierdź.
// Wzorzec discardMode (M195/C + C1): silnik daje JEDNĄ ofertę z defaultem,
// UI buduje komendę z zaznaczenia, a silnik ją WALIDUJE (L48 — walidacja
// crewCreatureIds w performActivation; kreator nie wymyśla legalności).
// ===========================================================================

/**
 * Plan wyboru załogi albo null. Wejścia (z main.js — pełny stan daje N
 * i moce, bo widok nie niesie deskryptorów zdolności):
 *  - `base`: pola komendy silnika (type/playerId/objectId/abilityIndex),
 *  - `candidates`: id własnych nietapniętych stworów poza źródłem (filtr
 *    jak w silniku, CR 702.122a/702.171a „other untapped creatures"),
 *  - `powers`: moc efektywna kandydata (ta sama, którą liczy default),
 *  - `neededPower`: próg N z kosztu zdolności,
 *  - `saddle`: true dla Saddle (etykiety „osiodłaj", inaczej „obsadź").
 * (A2-rewizja: BEZ defaultIds — kreator startuje pusty jak modale czarów;
 * oferta silnika niesie default tylko jako fallback wykonania.)
 */
export function crewPlanOf({ base, candidates, powers, neededPower, saddle = false }) {
  if (!base || base.type !== 'activate_ability' || base.objectId == null
    || !Number.isInteger(base.abilityIndex) || base.playerId == null) return null;
  const list = Array.isArray(candidates) ? [...new Set(candidates)] : [];
  if (list.length === 0 || !(neededPower > 0)) return null;
  if (list.some((id) => !Number.isFinite(powers?.[id]))) return null;
  return {
    type: 'activate_ability',
    playerId: base.playerId,
    objectId: base.objectId,
    abilityIndex: base.abilityIndex,
    targets: list,
    powers: { ...powers },
    neededPower,
    minTargets: 1,
    maxTargets: list.length,
    hasX: false,
    crewMode: true,
    saddle: Boolean(saddle),
    itemLabel: saddle ? 'stwory do osiodłania' : 'załoga',
  };
}

/**
 * A2: plan kreatora załogi z oferty silnika albo null. Czysta asemblacja
 * (testowalna bez DOM) — main.js dokleja tylko intro z nazwą: próg N
 * i flaga saddle z deskryptora zdolności (pełny stan), kandydaci z widoku.
 * Filtr to LUSTRO oferty silnika (abilities.js, CR 702.122a/702.171a
 * „other untapped creatures you control"): własne, nietapnięte, stwory
 * (`kind === 'creature'` — te same, które liczy default), poza źródłem.
 * Choroba przywoływania NIE wyklucza (crew nie atakuje, nie ma C-hasta).
 * Kreator otwiera się ZAWSZE (także na 1 kandydata — jak modale czarów
 * „wskaż cel (1)", M301/B): to ekran ŚWIADOMEJ ZGODY na tapnięcie własnych
 * stworów (duch M101/B7), a nie skrót do wykonania. Decyzja właściciela
 * 2026-09-12 (spójność z modalami czarów > oszczędzony klik).
 */
export function crewWizardPlanFor({ cmd, playerId, neededPower, saddle = false, battlefield }) {
  if (cmd?.type !== 'activate_ability' || !Array.isArray(cmd.crewCreatureIds)) return null;
  if (cmd.playerId !== playerId) return null;
  if (!(neededPower > 0)) return null;
  const cands = (battlefield ?? []).filter((o) =>
    o && o.id !== cmd.objectId && o.controllerId === playerId
    && o.kind === 'creature' && !o.tapped);
  if (cands.length < 1) return null;
  const powers = Object.fromEntries(cands.map((o) => [o.id, o.power ?? 0]));
  return crewPlanOf({
    base: cmd,
    candidates: cands.map((o) => o.id),
    powers,
    neededPower,
    saddle: Boolean(saddle),
  });
}

/** Suma mocy zaznaczenia (licznik kreatora). */
export function crewSelectionPower(plan, selected) {
  if (!plan?.crewMode || !Array.isArray(selected)) return 0;
  return selected.reduce((sum, id) => sum + (plan.powers?.[id] ?? 0), 0);
}

/**
 * Komenda z zaznaczenia załogi albo null (za mało mocy / pusty wybór /
 * obcy kandydat / dublet). Kształt jak oferta silnika — silnik i tak
 * re-waliduje przy aktywacji (staleness: stan mógł drgnąć między
 * otwarciem kreatora a Zatwierdź — wtedy odrzucenie, nie cichy zły ruch).
 */
export function commandForCrewSelection(plan, selected) {
  if (!plan?.crewMode || !Array.isArray(selected) || selected.length === 0) return null;
  if (new Set(selected).size !== selected.length) return null;
  if (selected.some((id) => !plan.targets.includes(id))) return null;
  if (crewSelectionPower(plan, selected) < plan.neededPower) return null;
  return {
    type: 'activate_ability',
    playerId: plan.playerId,
    objectId: plan.objectId,
    abilityIndex: plan.abilityIndex,
    crewCreatureIds: [...selected],
  };
}

// ===========================================================================
// Uwaga C1 właściciela (2026-09-19, Merchant's Dockhand): koszt „Tap X
// untapped artifacts you control” — JEDNA decyzja ze stepperem X (0..N)
// i listą artefaktów do zaznaczenia DOKŁADNIE X. Żadnej enumeracji wariantów
// (kardynalna zasada właściciela); kontrakt jak crewMode: UI buduje komendę,
// silnik re-waliduje przy aktywacji (L48). Warianty X=0..N wchodzą do oferty
// po E2 (CR 107.3: X może być 0 — aktywacja jałowa, ale legalna).
// ===========================================================================

/**
 * Plan kreatora „Tap X artefaktów” z grupy wariantów oferty (jeden przycisk
 * „Aktywuj” w panelu) albo null dla obcego kształtu. Pula kandydatów to suma
 * list `tapArtifactIds` wszystkich wariantów (największy wariant niesie całą
 * pulę — oferta jest prefiksowa), bez duplikatów, w kolejności pola bitwy.
 */
export function tapXArtifactsPlanOf(commands) {
  const all = commands ?? [];
  if (all.length === 0) return null;
  const first = all[0];
  if (!all.every((cmd) => cmd?.type === 'activate_ability'
    && cmd?.objectId === first.objectId
    && cmd?.abilityIndex === first.abilityIndex
    && Number.isInteger(cmd?.xValue)
    && Array.isArray(cmd?.tapArtifactIds))) return null;
  const targets = [];
  for (const cmd of all) {
    for (const id of cmd.tapArtifactIds) if (!targets.includes(id)) targets.push(id);
  }
  const maxX = Math.max(...all.map((cmd) => cmd.xValue));
  return {
    tapXMode: true,
    hasX: true,
    xMin: 0,
    xMax: Math.max(maxX, targets.length),
    targets,
    objectId: first.objectId,
    abilityIndex: first.abilityIndex,
    playerId: first.playerId,
    itemLabel: 'artefakty',
  };
}

/**
 * Komenda z zaznaczenia kreatora tapX albo null (liczba zaznaczeń ≠ X,
 * dublet, obcy artefakt). X=0 z pustym zaznaczeniem jest LEGALNE — to
 * jałowa aktywacja (CR 107.3), silnik i tak re-waliduje (L48).
 */
export function commandForTapXSelection(plan, selected, xValue) {
  if (!plan?.tapXMode || !Array.isArray(selected)) return null;
  if (new Set(selected).size !== selected.length) return null;
  if (selected.some((id) => !plan.targets.includes(id))) return null;
  // Batch 73 (Bladewheel Chariot, audyt PR #185 F-6): koszt o STAŁEJ liczbie
  // artefaktów („Tap two other untapped artifacts you control") — ten sam
  // kreator bez steppera X, bramka to dokładnie `tapFixedCount` zaznaczeń.
  if (Number.isInteger(plan.tapFixedCount)) {
    if (selected.length !== plan.tapFixedCount) return null;
    return {
      type: 'activate_ability',
      playerId: plan.playerId,
      objectId: plan.objectId,
      abilityIndex: plan.abilityIndex,
      tapArtifactIds: [...selected],
    };
  }
  if (!Number.isInteger(xValue) || xValue < 0 || xValue > (plan.xMax ?? 0)) return null;
  if (selected.length !== xValue) return null;
  return {
    type: 'activate_ability',
    playerId: plan.playerId,
    objectId: plan.objectId,
    abilityIndex: plan.abilityIndex,
    xValue,
    tapArtifactIds: [...selected],
  };
}

// ===========================================================================
// Batch 73 (Bladewheel Chariot, audyt PR #185 F-6): koszt „Tap two other
// untapped artifacts you control" — STAŁA liczba artefaktów, nie X (Merchant's
// Dockhand). Jeden przycisk „Aktywuj" i ten sam kreator (`tapXMode`) BEZ
// steppera X: gracz zaznacza dokładnie N wierszy. Kontrakt jak crewMode/tapXMode
// (kardynalna zasada właściciela: żadnej enumeracji wariantów — oferta silnika
// niesie default, człowiek wybiera, silnik re-waliduje przy aktywacji, L48).
// ===========================================================================

/**
 * Plan kreatora „tapnij N innych artefaktów" z oferty silnika albo null.
 * Filtr to LUSTRO puli silnika (`otherUntappedArtifactIds` w abilities.js):
 * własne, nietapnięte, ARTEFAKTY, poza źródłem zdolności („other"). Mniejsza
 * pula niż N = koszt niezapłacalny (CR 118.3) → brak planu (brak kreatora).
 */
export function tapOtherArtifactsPlanFor({ cmd, playerId, needed, battlefield }) {
  if (cmd?.type !== 'activate_ability' || !Array.isArray(cmd.tapArtifactIds)) return null;
  if (cmd.crewCreatureIds != null) return null; // crew/saddle ma własny kreator
  if (cmd.playerId !== playerId) return null;
  if (!Number.isInteger(needed) || needed < 1) return null;
  const pool = (battlefield ?? []).filter((o) => o && o.id !== cmd.objectId
    && o.controllerId === playerId && !o.tapped
    && (o.kind === 'artifact' || (o.types ?? []).includes('Artifact')));
  if (pool.length < needed) return null;
  return {
    tapXMode: true,
    hasX: false,
    tapFixedCount: needed,
    minTargets: needed,
    maxTargets: needed,
    targets: pool.map((o) => o.id),
    objectId: cmd.objectId,
    abilityIndex: cmd.abilityIndex,
    playerId: cmd.playerId,
    itemLabel: 'artefakty',
  };
}

// ===========================================================================
// A (zlecenie właściciela 2026-09-12): WSADOWE szukanie w bibliotece.
//
// Springbloom Druid / Roiling Regrowth („up to two basic lands") to ŁAŃCUCH
// dwóch decyzji resolve_search_choice o IDENTYCZNYCH parametrach (silnik:
// pending.chain, game-state.js). Dotąd każda decyzja otwierała osobny modal
// pojedynczego wyboru — dwa klikalne okna pod rząd dla jednego zamiaru
// („znajdź dwa lądy"). Od teraz JEDEN modal-stepper: wiersz na distinct
// kartę, licznik „ile egzemplarzy", łącznie do maxPicks — a pętla w main.js
// (submitSearchBatch) składa zatwierdzenie w sekwencję legalnych komend,
// po jednej na krok łańcucha (L48: każda komenda pochodzi z AKTUALNEJ oferty
// silnika dla TEGO kroku, walidowana na świeżo — staleness kończy pętlę,
// a grę przejmuje zwykły przepływ przez panel akcji).
//
// KLUCZOWA obserwacja (M122/#2): oferty silnika dedupują po (cardId,
// destination) — wariant niesie tylko REPREZENTANTA instancji. Dlatego
// wybory niosą cardId (nie id instancji!), a reprezentanta rozwiązujemy
// per krok w searchBatchStepOf. Pętla jest synchroniczna (jeden task JS —
// brak przeplotu), więc biblioteka między krokami zmienia się wyłącznie
// naszymi submitami.
// ===========================================================================

/** Kanoniczny klucz kwalifikatora szukania (porównanie kroków łańcucha). */
function searchQualifierKey(qualifier) {
  return JSON.stringify(qualifier ?? {});
}

/**
 * Plan wsadowego szukania albo null (wtedy zwykła ścieżka sekwencyjna).
 * `pending` = ŻYWY pendingSearchChoice ze stanu silnika (ma `qualifier`,
 * którego widok nie rzutuje) — main.js podaje session.state.pendingSearchChoice.
 * Bramki batchowania (WSZYSTKIE naraz):
 *  - łańcuch trwa (chain.remaining >= 1 — jest co batchować),
 *  - brak wyboru destynacji (destinations == null — jeden cel dla całości),
 *  - NASTĘPNE kroki mają tę samą destynację i ten sam kwalifikator co
 *    bieżący (spread `{...chain, remaining - 1}` w silniku niesie je dalej
 *    bez zmian, więc dowód z poziomu 0 obejmuje cały łańcuch).
 * Final Parting (ręka→grób, różne destynacje) ZOSTAJE sekwencyjny — mieszane
 * destynacje wymagają osobnej decyzji „która karta gdzie".
 */
export function searchBatchPlanOf(pending) {
  const remaining = pending?.chain?.remaining;
  if (!Number.isInteger(remaining) || remaining < 1) return null;
  if (pending.destinations != null) return null;
  const nextDestination = pending.chain.destination ?? pending.destination;
  if (nextDestination !== pending.destination) return null;
  if (searchQualifierKey(pending.chain.qualifier ?? pending.qualifier)
      !== searchQualifierKey(pending.qualifier)) return null;
  const maxPicks = 1 + remaining;
  return {
    type: 'resolve_search_choice',
    searchBatchMode: true,
    maxPicks,
    // Krok 0 obowiązkowy (mandatory, brak oferty decline) = trzeba wziąć
    // co najmniej 1 (kandydaci istnieją — żywy pending obowiązkowy je ma,
    // bo queueSearchChoice bez kandydatów nie kolejkuje). Krok 0
    // opcjonalny = 0 wyborów to rezygnacja z CAŁEGO szukania (decline
    // nigdy nie kontynuuje łańcucha — game-state.js).
    minPicks: pending.mandatory ? 1 : 0,
    declinable: !pending.mandatory,
    // Odcisk palca wsadu — pętla weryfikuje nim KAŻDY krok (ten sam łańcuch,
    // nie obca decyzja, która pojawiła się po drodze, np. z pendingSpell).
    sourceCardId: pending.sourceCardId ?? null,
    destination: pending.destination ?? null,
    qualifierKey: searchQualifierKey(pending.qualifier),
  };
}

/**
 * JEDEN krok pętli wsadowej (czysty): która komenda dla kroku `index`,
 * albo null (= STOP — grę przejmuje zwykły przepływ: panel akcji pokaże
 * kolejną decyzję, obowiązkową resztę gracz dokończy ręcznie).
 * `picks` = zatwierdzone cardId (z krotnościami, w kolejności wierszy);
 * `pending` = żywy pendingSearchChoice PRZED tym krokiem (stan silnika);
 * `options` = AKTUALNE warianty resolve_search_choice tego kroku;
 * `cards` = view.pendingSearchChoice.cards (mapa id instancji → cardId).
 * Zwracana komenda ZAWSZE pochodzi z `options` (L48).
 */
export function searchBatchStepOf({ picks, index, batch, pending, options, cards }) {
  if (!pending || !Array.isArray(options) || options.length === 0) return null;
  // Wciąż ten sam łańcuch? Licznik remaining schodzi deterministycznie
  // (krok `index` ma remaining = maxPicks-1-index; ostatni krok: chain null
  // = 0) — obca decyzja (np. nowe szukanie z pendingSpell po naszym
  // decline) ma inny odcisk i pętla oddaje jej stery, zamiast w nią klikać.
  if ((pending.chain?.remaining ?? 0) !== batch.maxPicks - 1 - index) return null;
  if ((pending.sourceCardId ?? null) !== batch.sourceCardId) return null;
  if ((pending.destination ?? null) !== batch.destination) return null;
  if (pending.destinations != null) return null;
  if (searchQualifierKey(pending.qualifier) !== batch.qualifierKey) return null;
  // Wybory wyczerpane = auto-decline reszty — TYLKO gdy silnik go oferuje
  // (krok opcjonalny). Krok obowiązkowy bez wyborów = STOP (gracz bierze
  // resztę ręcznie przez panel; zmyślanie decline byłoby odrzutem silnika).
  if (index >= picks.length) {
    return options.find((cmd) => cmd?.type === 'resolve_search_choice' && cmd.found == null) ?? null;
  }
  // Reprezentant cardId w TEJ ofercie (instancje przesuwają się po każdym
  // wyjęciu — stąd rozwiązywanie per krok, nie niesienie id z modala).
  const cardIdOf = new Map((cards ?? []).map((c) => [c?.id, c?.cardId]));
  const want = picks[index];
  return options.find((cmd) => cmd?.type === 'resolve_search_choice'
    && cmd.found != null && (cardIdOf.get(cmd.found) ?? null) === want) ?? null;
}
