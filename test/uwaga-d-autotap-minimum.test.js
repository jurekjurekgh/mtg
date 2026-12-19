// =============================================================================
// Uwaga D z testów właściciela (2026-12-19) — auto-tap płaci MINIMALNIE (M34).
//
// Scenariusz właściciela: Nature's Embrace (aura.grantMana: { amount: 2 } —
// „{T}: Add two mana of any one color") na Forest; 4 Swampy + 1 Forest.
// Rzut Polluted Dead ({4}{B} = 5 many): auto-tap zapłacił 6 many (wszystkie
// 5 lądów) zamiast 5 — mógł Forest(grant BB) + 3 Swampy = 5 dokładnie
// i zostawić 1 Swamp nietknięty. Bez mana wizarda (płatność jednoznaczna).
// D2 (log „Forest → BB") zamknięte — grant enchantmenta poprawny.
//
// Root cause (PLAN_2026-12-19-mana-autotap-minimum.md): faza SUMY w
// `spendMana` (resources.js) tapowała zachłannie w kolejności preferencji
// aż do pokrycia — źródło wielomandowe tapowane w OGONIE zawsze przestrzeliwa.
// Kontrakt M34 (solver wizarda `countPaymentVariants`): „nad-tapnięcia nigdy
// nie są wymagane — auto-tap płaci minimalnie".
//
// Weryfikacja mutacyjna (L13): pominięcie planera (powrót do pętli
// zachłannej) → D1/D2/D3 czerwone; przywrócenie → zielone.
// =============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { spendMana, addMana } from '../src/engine/resources.js';
import { createAbility, ABILITY_TYPE } from '../src/engine/abilities.js';

const REGISTRY = createCardRegistry();
const READY = { summoningSick: false, summoningSickness: false };

function put(s, id, cardId, playerId, patch = {}, zone = 'battlefield') {
  const def = REGISTRY.get(cardId);
  assert.ok(def, `${cardId} w rejestrze`);
  addObject(s, {
    id, instanceId: `i-${id}`, cardId, controllerId: playerId, ownerId: playerId,
    zone, ...gameObjectDataOf(def), types: def.types ?? [],
    subtypes: def.subtypes ?? [], keywords: def.keywords ?? [], spell: def.spell,
  });
  if (Object.keys(patch).length) s.objects.set(id, Object.freeze({ ...s.objects.get(id), ...patch }));
  return s.objects.get(id);
}

function gra({ reka = [] } = {}) {
  const s = createGameState({ seed: 19, players: [{ id: 'p1' }, { id: 'p2' }] });
  for (const { id, cardId } of reka) put(s, id, cardId, 'p1', { ...READY }, 'hand');
  return s;
}

const tapniety = (s, id) => s.objects.get(id).tapped === true;

/** Nature's Embrace na wskazanym lądzie (grant 2 many dowolnego koloru). */
function embrace(s, landId, auraId = 'embrace') {
  put(s, auraId, 'natures-embrace', 'p1', { ...READY, kind: 'aura', attachedTo: landId, aura: { grantMana: { amount: 2 } } });
}

// ---------------------------------------------------------------------------
// D1 — scenariusz właściciela: {4}{B} z 4 Swampów + Forest-grant = 5, nie 6
// ---------------------------------------------------------------------------

test('D1: auto-tap płaci DOKŁADNIE 5 many (Forest-grant + 3 Swampy), 1 Swamp nietknięty (RED przed fixem: 6 many, 5 lądów)', () => {
  const s = gra();
  put(s, 's1', 'basic-swamp', 'p1', { ...READY });
  put(s, 's2', 'basic-swamp', 'p1', { ...READY });
  put(s, 's3', 'basic-swamp', 'p1', { ...READY });
  put(s, 's4', 'basic-swamp', 'p1', { ...READY });
  put(s, 'f1', 'basic-forest', 'p1', { ...READY });
  embrace(s, 'f1');
  spendMana(s, 'p1', 5, [['B']]);
  const tapniete = ['s1', 's2', 's3', 's4', 'f1'].filter((id) => tapniety(s, id));
  assert.equal(tapniete.length, 4, `4 lądy = 5 many; tapnięte: ${tapniete.join(',')}`);
  assert.ok(tapniety(s, 'f1'), 'Forest-grant (2 many) jest w każdym minimalnym zbiorze');
  const nietkniete = ['s1', 's2', 's3', 's4'].filter((id) => !tapniety(s, id));
  assert.equal(nietkniete.length, 1, `dokładnie 1 Swamp nietknięty; wolne: ${nietkniete.join(',')}`);
  const wyprodukowane = s.events.filter((e) => e.type === 'mana_produced')
    .reduce((suma, e) => suma + (e.amount ?? 0), 0);
  assert.equal(wyprodukowane, 5, 'suma produkcji = kwota kosztu (bez przepłacania)');
});

// ---------------------------------------------------------------------------
// D2 — „middle coin": dokładne 4 z dwóch grantów, Swamp nietknięty
// ---------------------------------------------------------------------------

test('D2: plan wybiera dokładne 4 (2× Forest-grant), nie 5 z Swampem w ogonie (RED przed fixem)', () => {
  const s = gra();
  put(s, 's1', 'basic-swamp', 'p1', { ...READY }); // pierwszy w kolejności — chciwość brała go jako „bezpiecznego"
  put(s, 'f1', 'basic-forest', 'p1', { ...READY });
  put(s, 'f2', 'basic-forest', 'p1', { ...READY });
  embrace(s, 'f1', 'e1');
  embrace(s, 'f2', 'e2');
  spendMana(s, 'p1', 4, []);
  assert.equal(tapniety(s, 's1'), false, 'Swamp zostaje — 2× grant = 4 dokładnie');
  assert.ok(tapniety(s, 'f1') && tapniety(s, 'f2'), 'oba granty w planie');
});

// ---------------------------------------------------------------------------
// D3 — koszt 1: exact-fit bije wielomandowe (anty-overfix „multi najpierw")
// ---------------------------------------------------------------------------

test('D3: koszt 1 płaci SAMYM Swampem — Forest-grant (2) nie przestrzeliwa (RED przed fixem)', () => {
  const s = gra();
  put(s, 'f1', 'basic-forest', 'p1', { ...READY }); // pierwszy — chciwość tapnęła go dla 1 many
  put(s, 's1', 'basic-swamp', 'p1', { ...READY });
  embrace(s, 'f1');
  spendMana(s, 'p1', 1, []);
  assert.ok(tapniety(s, 's1'), 'dokładne 1 = Swamp');
  assert.equal(tapniety(s, 'f1'), false, 'Forest-grant (2) nietknięty — brak przestrzelenia');
});

// ---------------------------------------------------------------------------
// D4 — anty-overfix: ochrona kolorów następnego czaru (2026-11-11) w planie
// ---------------------------------------------------------------------------

test('D4: plan pali kolory bezpieczne — źródło {U} potrzebne następnemu czarowi zostaje (2026-11-11)', () => {
  const s = gra({ reka: [{ id: 'h1', cardId: 'enter-the-enigma' }] }); // {U}, koszt 1 — realnie rzucalny po płatności
  put(s, 'i1', 'basic-island', 'p1', { ...READY });
  put(s, 'pl1', 'basic-plains', 'p1', { ...READY });
  put(s, 'b1', 'basic-swamp', 'p1', { ...READY });
  spendMana(s, 'p1', 2, []);
  assert.equal(tapniety(s, 'i1'), false, 'Wyspa dla {U} następnego czaru zostaje nietknięta');
  assert.ok(tapniety(s, 'pl1') && tapniety(s, 'b1'), 'biała i czarna płacą część generyczną');
});

// ---------------------------------------------------------------------------
// D5 — anty-overfix: brak milowania przy darmowym wyborze (Chronic Flooding)
// ---------------------------------------------------------------------------

test('D5: plan nie tapniecia zrodla milujacego, gdy wybor darmowy (Chronic Flooding)', () => {
  const s = gra();
  put(s, 's1', 'basic-swamp', 'p1', { ...READY });
  put(s, 's2', 'basic-swamp', 'p1', { ...READY });
  put(s, 'mill', 'natures-embrace', 'p1', {
    ...READY, kind: 'aura', attachedTo: 's2', aura: {},
    abilities: [createAbility({
      type: ABILITY_TYPE.triggered,
      trigger: { event: 'enchanted_permanent_tapped' },
      effect: { type: 'mill_cards', amount: 3, applyTo: 'enchanted_controller' },
    })],
  });
  spendMana(s, 'p1', 1, []);
  assert.ok(tapniety(s, 's1'), 'niemielący Swamp płaci');
  assert.equal(tapniety(s, 's2'), false, 'zamielony (Chronic Flooding) zostaje — wybór darmowy');
});
