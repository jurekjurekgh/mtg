// Uwaga E (właściciel, 2026-12-19): „Severed Strands pojawia się w sekcji
// Twoje działania 4 (!) razy”. Cztery wiersze = warianty kosztu poświęcenia
// (ofiara × cel), które grupowanie panelu ROZBIJAŁO po S6 (2026-12-04):
// `roleAnnouncement` zostawiał `sacrificeTargetId`, więc oferty z
// `targetChoice` dostawały klucz `announced` per ofiara — 1 wiersz per
// kandydat, a kreator „cel + poświęcenie” (M257-r5/C + F1,
// `sacrificeCastPlanOf`) nigdy nie dostawał grupy mieszanej (spadał do
// utajonego wyboru ofiary: klik wiersza i = poświęć m_i).
//
// Piny idą PEŁNĄ ścieżką panelu: legalCommands (playerView) →
// `buildActionEntries` → `sacrificeCastPlanOf(request.options)` —
// integracja, której testy F1 (karmione ofertami wprost) nie pokrywały.
// E1–E3 RED przed fixem; E4–E6 anty-overfix (zachowanie bez zmian).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildActionEntries, choiceGroupTitle, choiceRequestGroupKey } from '../src/table/render.js';
import { sacrificeCastPlanOf, commandForSacrificeSelection } from '../src/table/multi-target.js';
import { commandOptionKey } from '../src/table/session.js';
import { createGameState, addObject, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';

function scene({ own = [], foes = [], hand = [] } = {}) {
  const REG = createCardRegistry();
  const state = createGameState({ seed: 1912, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', 'p1');
  state.turn.activePlayerId = 'p1';
  state.turn.priorityPlayerId = 'p1';
  addMana(state, 'p1', 10, { colors: ['W', 'U', 'B', 'R', 'G'] });
  const put = (id, cardId, ctrl, zone) => {
    const def = REG.get(cardId);
    addObject(state, {
      id, instanceId: `i-${id}`, cardId, controllerId: ctrl, ownerId: ctrl, zone,
      ...gameObjectDataOf(def), types: def.types ?? [], keywords: def.keywords ?? [],
      subtypes: def.subtypes ?? [], spell: def.spell,
    });
    return state.objects.get(id);
  };
  const cre = (id, ctrl) => {
    addObject(state, {
      id, instanceId: `i-${id}`, cardId: `t-${id}`, controllerId: ctrl, ownerId: ctrl,
      zone: 'battlefield', kind: 'creature', power: 2, toughness: 2, manaCost: 1,
      abilities: [], keywords: [], subtypes: [], types: ['Creature'], colors: [],
    });
    state.objects.set(id, { ...state.objects.get(id), summoningSickness: false });
  };
  for (const id of own) cre(id, 'p1');
  for (const id of foes) cre(id, 'p2');
  for (const { id, cardId } of hand) put(id, cardId, 'p1', 'hand');
  const view = playerView(state, 'p1');
  const session = {
    state,
    nameOf: (cid) => REG.get(cid)?.name ?? cid,
    cardDetails: (cid) => REG.get(cid),
  };
  return { state, REG, view, session };
}

const entriesFor = (view, session, objectId) =>
  buildActionEntries(view.legalCommands, session, view)
    .filter((e) => (e.first ?? e.command ?? e.request?.options?.[0])?.objectId === objectId);

test('E1: Severed Strands (4 ofiary) = JEDEN wiersz „Cel czaru” z kreatorem cel+poświęcenie', () => {
  const { view, session } = scene({
    own: ['m0', 'm1', 'm2', 'm3'], foes: ['f0', 'f1'],
    hand: [{ id: 'ss', cardId: 'severed-strands' }],
  });
  const offers = view.legalCommands.filter((c) => c.type === 'cast_spell' && c.objectId === 'ss');
  assert.equal(offers.length, 4, 'silnik: ziarno na wariant kosztu (ofiara m0–m3)');
  const entries = entriesFor(view, session, 'ss');
  assert.equal(entries.length, 1, 'panel: JEDEN wiersz, nie wiersz per ofiara (uwaga E)');
  const request = entries[0].request;
  assert.ok(request, 'wiersz otwiera kreator');
  assert.equal(request.options.length, 4, 'kreator dostaje WSZYSTKIE warianty kosztu');
  const plan = sacrificeCastPlanOf(request.options);
  assert.ok(plan, 'plan „cel + poświęcenie” (M257-r5/C + F1) — nie lista wariantów');
  assert.equal(plan.sacrificeMode, true);
  assert.deepEqual([...plan.sacrifices].sort(), ['m0', 'm1', 'm2', 'm3']);
  assert.ok(plan.targets.includes('f0') && plan.targets.includes('f1'), 'pula celów');
  assert.match(choiceGroupTitle(request, session, view), /Severed Strands/);
  assert.match(choiceGroupTitle(request, session, view), /koszt/);
  // Zatwierdzenie kreatora wraca do komendy z legalCommands (L48).
  const cmd = commandForSacrificeSelection(request.options, { targets: ['f0'], sacrifice: 'm2' });
  assert.ok(cmd && cmd.sacrificeTargetId === 'm2' && cmd.targets[0] === 'f0');
});

test('E2: Bone Splinters (M257-r5/C) przez panel — jeden wiersz z planem cel+poświęcenie', () => {
  const { view, session } = scene({
    own: ['m0', 'm1'], foes: ['f0'],
    hand: [{ id: 'spl', cardId: 'bone-splinters' }],
  });
  const entries = entriesFor(view, session, 'spl');
  assert.equal(entries.length, 1);
  const plan = sacrificeCastPlanOf(entries[0].request.options);
  assert.ok(plan && plan.sacrificeMode, 'plan z kreatorem, nie permutacje');
  assert.deepEqual([...plan.sacrifices].sort(), ['m0', 'm1']);
});

test('E3: Lash of the Balrog (ofiara albo zapłać {N}) — wiersz kreatora poświęcenia + własny wiersz zapłaty, bez ukrytego wyboru kosztu', () => {
  const { REG, view, session } = scene({
    own: ['m0', 'm1'], foes: ['f0', 'f1'],
    hand: [{ id: 'lash', cardId: 'lash-of-the-balrog' }],
  });
  const entries = entriesFor(view, session, 'lash');
  // Polityka S6 (modal-target-selection-problem: „różne koszty/ogłoszenia nie
  // sklejają się i nie gubią wyboru ról”): wariant „sacrifice OR pay {N}”
  // ma WŁASNY wiersz oferty (M257-r5/C: „wariant, którego kreator by
  // ukrył”); warianty ofiar składają się w kreator cel+poświęcenie.
  assert.equal(entries.length, 2, 'wiersz ofiar (kreator) + osobny wiersz zapłaty — bez permutacji');
  const plan = sacrificeCastPlanOf(entries[0].request.options);
  assert.ok(plan && plan.sacrificeMode, 'wiersz ofiar otwiera kreator cel+poświęcenie (F1: dwa wiersze z ptaszkiem)');
  assert.deepEqual([...plan.sacrifices].sort(), ['m0', 'm1'], 'wymiar ofiar w kreatorze — nie ukryty');
  assert.equal(plan.altPay, false, 'zapłata nie jest w tej grupie — ma własną ofertę');
  const pay = entries[1].request.options;
  assert.equal(pay.length, 1);
  assert.equal(pay[0].payAltCost, true, 'wiersz zapłaty wprost niesie wariant kosztu');
  assert.equal(sacrificeCastPlanOf(pay), null);
  const altPayAmount = REG.get('lash-of-the-balrog').spell.additionalCost.orPayMana;
  assert.ok(Number.isInteger(altPayAmount), 'kwota {N} w definicji (wiersz oferty/kreatora)');
  // Żadna grupa nie miesza wariantów kosztu (żaden wybór nie jest ukryty).
  for (const e of entries) {
    const costKeys = new Set(e.request.options.map((c) => `${c.sacrificeTargetId ?? ''}:${c.payAltCost ?? ''}`));
    assert.ok(costKeys.size <= 1 || e.request.options.every((c) => c.sacrificeTargetId != null),
      'grupa kreatora poświęcenia = same ofiary; grupa zapłaty = sam payAlt');
  }
});

test('E4 (anty-overfix): Village Rites bez celów — bez zmian: jedna grupa, plan cel+poświęcenie niepotrzebny', () => {
  const { view, session } = scene({
    own: ['m0', 'm1', 'm2'], foes: [],
    hand: [{ id: 'vr', cardId: 'village-rites' }],
  });
  const entries = entriesFor(view, session, 'vr');
  assert.equal(entries.length, 1, 'warianty ofiary już się grupowały (key = baseKey)');
  assert.equal(sacrificeCastPlanOf(entries[0].request.options), null,
    'bez celów = zwykła lista ofiar (jak dotąd)');
  assert.equal(choiceRequestGroupKey({ type: 'cast_spell', objectId: 'vr', targets: [], sacrificeTargetId: 'm0' }),
    choiceRequestGroupKey({ type: 'cast_spell', objectId: 'vr', targets: [], sacrificeTargetId: 'm1' }),
    'klucz grupy: warianty ofiary jednej karty to jedna grupa');
});

test('E5 (anty-overfix): kicker zostaje osobną grupą; dar (gift) nadal jedną — sufixy baseKey i strippowanie gift bez zmian', () => {
  const { view, session } = scene({ own: [], foes: ['f0', 'f1'], hand: [] });
  const d = { slots: [['f0', 'f1']] };
  const plain = { type: 'cast_spell', playerId: 'p1', objectId: 'syn', targets: ['f0'], targetChoice: d };
  const kicked = { ...plain, kicked: true };
  const giftNo = { type: 'cast_spell', playerId: 'p1', objectId: 'gft', targets: ['f0'], targetChoice: d };
  const giftYes = { ...giftNo, gifted: true, giftRecipientId: 'p2' };
  const kickerEntries = buildActionEntries([plain, kicked], session, view)
    .filter((e) => (e.first ?? e.command ?? e.request?.options?.[0])?.objectId === 'syn');
  assert.equal(kickerEntries.length, 2, 'wariant kicked ma własną grupę (sufiks baseKey)');
  const giftEntries = buildActionEntries([giftNo, giftYes], session, view)
    .filter((e) => (e.first ?? e.command ?? e.request?.options?.[0])?.objectId === 'gft');
  assert.equal(giftEntries.length, 1, 'dar jest wariantem tego samego rzutu (G/1)');
  assert.equal(giftEntries[0].request.options.length, 2);
});

test('E6 (anty-overfix): 1 kandydat poświęcenia — jeden wariant, ścieżka jednocełowa bez zmian', () => {
  const { view, session } = scene({
    own: ['m0'], foes: ['f0', 'f1'],
    hand: [{ id: 'ss', cardId: 'severed-strands' }],
  });
  const offers = view.legalCommands.filter((c) => c.type === 'cast_spell' && c.objectId === 'ss');
  assert.equal(offers.length, 1, 'jeden wariant kosztu = jedna oferta');
  const entries = entriesFor(view, session, 'ss');
  assert.equal(entries.length, 1);
  // Opcje scalonej grupy zachowują rozróżnialne klucze wyciszania (L32).
  const { view: v2, session: s2 } = scene({
    own: ['m0', 'm1'], foes: ['f0'],
    hand: [{ id: 'ss2', cardId: 'severed-strands' }],
  });
  const merged = entriesFor(v2, s2, 'ss2')[0];
  const keys = new Set((merged.request?.options ?? []).map((c) => commandOptionKey(c)));
  assert.equal(keys.size, merged.request.options.length, 'commandOptionKey różnicuje warianty ofiary');
});
