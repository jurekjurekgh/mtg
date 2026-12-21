// =============================================================================
// Audyt PR #199 (E3, ADR 0021) — GROZY tie-audit: remisy przy RÓŻNYCH danych
// w `resolve_trigger_target` (pomiar tools/bot-tie-audit.mjs --kind=trigger_target,
// 6 rozróżnialnych: 5× untapTargetValue, 1× damageTargetValue na własnym celu).
//
// Root cause A (fix E3a): baza odkręcania `8 + 2·moc` gubiła TWARDOŚĆ — waluta
//   ciała w repozytorium to 2P+T (L41, tieProjection i gałąź celów czytają tę
//   samą). Pomierzone pary remisów: 2/3 vs 2/2 vs 2/5 @12 (ravnica seed 4011/
//   4024), 5/3 vs 5/4 @18 (dominaria seed 4012). M314: „odkręcenie przygotowuje
//   blokerę na turę wroga" — lepszy bloker = większe przeżycie. Fix:
//   base = 6 + 2·moc + twardość (stała 8 z pinu K/8 wchłonęła T=2 pomiarowego
//   2/2: dla 2/2 baza pozostaje DOKŁADNIE 12 — pin K/8 nietknięty).
//
// Root cause B (fix E3b): `damageTargetValue` na WŁASNYM celu = płaskie −90
//   niezależnie od danych (warhammer seed 4026: 4 własne stwory @−90 przy
//   wartościach 11/7/6/3). Brak wymiarów: (1) czy ping ZABIJA mój stwór
//   (tracę kartę — jednostka 30 jak w auraStripDelta), (2) wartość ciała.
//   Drabina zachowana: własny ≤ −90 < chip wroga (−80, pin F/3) < twarz.
//
// Weryfikacja mutacyjna (L13): przywrócenie `8 + 2·moc` czerwieni A1
// (remis 12/12); przywrócenie płaskiego `return -90` czerwieni B1/B2.
// =============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REGISTRY = createCardRegistry();
const READY = { summoningSick: false, summoningSickness: false };

function game() {
  const s = createGameState({ seed: 41, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main1', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  for (const p of ['p1', 'p2']) {
    for (let i = 0; i < 10; i += 1) {
      addObject(s, {
        id: `lib-${p}-${i}`, instanceId: `i-lib-${p}-${i}`, cardId: 'basic-plains',
        controllerId: p, ownerId: p, zone: 'library', kind: 'spell', manaCost: 0,
      });
    }
  }
  return s;
}

function put(s, id, cardId, playerId, zone = 'battlefield', patch = {}) {
  const def = REGISTRY.get(cardId);
  assert.ok(def, `${cardId} w rejestrze`);
  addObject(s, {
    id, instanceId: `i-${id}`, cardId, controllerId: playerId, ownerId: playerId, zone,
    ...gameObjectDataOf(def), types: def.types ?? [], subtypes: def.subtypes ?? [],
    keywords: def.keywords ?? [], spell: def.spell,
  });
  if (Object.keys(patch).length) s.objects.set(id, Object.freeze({ ...s.objects.get(id), ...patch }));
  return s.objects.get(id);
}

const creature = (s, id, pid, power, toughness, patch = {}) => {
  const obj = addObject(s, {
    id, instanceId: `i-${id}`, cardId: `test-${id}`, controllerId: pid, ownerId: pid, zone: 'battlefield',
    kind: 'creature', power, toughness, manaCost: 2, abilities: [], keywords: [], subtypes: [],
    types: ['Creature'], colors: [],
  });
  // UWAGa: addObject destrukturyzuje tylko znane pola (`tapped` ginie) —
  // stan nakładamy PO utworzeniu obiektu (jak `put` w zgloszenie-f).
  if (Object.keys(patch).length) s.objects.set(id, Object.freeze({ ...s.objects.get(id), ...patch }));
  return s.objects.get(id) ?? obj;
};

/** Cast permanentu z ręki + przeskok do okna wyboru celu triggera (jak F/Warmaker). */
function castToTriggerWindow(s, objectId) {
  const r = execute(s, { type: 'cast_permanent', playerId: 'p1', objectId });
  assert.equal(r.ok, true, `cast ${objectId}: ${JSON.stringify(r).slice(0, 200)}`);
  for (let i = 0; i < 10; i += 1) {
    const view = playerView(s, 'p1');
    if (view.legalCommands.some((c) => c.type === 'resolve_trigger_target')) return view;
    execute(s, { type: 'pass_priority', playerId: s.turn.priorityPlayerId });
  }
  throw new Error('nie osiągnięto okna wyboru celu triggera');
}

function decyzja(view, seed = 5) {
  const bot = createHeuristicBot({ seed });
  const cmd = bot.chooseCommand(view);
  const scores = {};
  for (const o of bot.trace().at(-1)?.options ?? []) scores[o.cmd] = o.score;
  return { cmd, scores };
}

// ---------------------------------------------------------------------------
// A — untapTargetValue: wymiar TWARDOSCI (waluta ciała 2P+T)
// ---------------------------------------------------------------------------

/** Breaching Hippocamp (flash, ETB: untap another target creature you control). */
function scenaHippocamp({ tap23 = true, tap22 = true, extra = null } = {}) {
  const s = game();
  put(s, 'hippo', 'breaching-hippocamp', 'p1', 'hand');
  addMana(s, 'p1', 5);
  creature(s, 'c23', 'p1', 2, 3, { tapped: tap23, ...READY });
  creature(s, 'c22', 'p1', 2, 2, { tapped: tap22, ...READY });
  if (extra) creature(s, extra.id, 'p1', extra.power, extra.toughness, { tapped: true, ...READY });
  return castToTriggerWindow(s, 'hippo');
}

test('A1: odkręcanie wybiera LEPSZEGO blokera — 2/3 bije 2/2 przy równej mocy (RED przed fixem: remis 12/12)', () => {
  const { cmd, scores } = decyzja(scenaHippocamp());
  assert.equal(cmd.type, 'resolve_trigger_target');
  assert.equal(cmd.targetId, 'c23', `2/3 (twardość 3) musi wygrać z 2/2; wybrał ${cmd.targetId}`);
  assert.equal(scores['resolve_trigger_target(c23)'], 13, '6 + 2×2 + 3 (waluta 2P+T)');
  assert.equal(scores['resolve_trigger_target(c22)'], 12, '6 + 2×2 + 2 = 12 — dokładnie stary pin K/8');
  assert.ok(scores['resolve_trigger_target(c23)'] - scores['resolve_trigger_target(c22)'] >= 1,
    'próg Δ ≥ 1 (L194): różnica danych musi być różnicą punktów');
});

test('A2: pin K/8 żywy — baza odkręcenia 2/2 pozostaje DOKŁADNIE 12 (anty-over-fix)', () => {
  const { scores } = decyzja(scenaHippocamp());
  assert.equal(scores['resolve_trigger_target(c22)'], 12, '8 + 2×moc dla 2/2 = 12 (K/8) — nietknięte');
});

test('A3: odkręcony cel nadal bez wartości (−4) — anty-over-fix wymiaru', () => {
  const { cmd, scores } = decyzja(scenaHippocamp({ tap22: false }));
  assert.equal(cmd.targetId, 'c23');
  assert.equal(scores['resolve_trigger_target(c22)'], -4, 'odkręcony własny = −4 (gałąź jałowa)');
});

test('A4: większa twardość = większa wartość blokera także dla 5/3 vs 5/4 (para dominaria)', () => {
  const s = game();
  put(s, 'hippo', 'breaching-hippocamp', 'p1', 'hand');
  addMana(s, 'p1', 5);
  creature(s, 'c53', 'p1', 5, 3, { tapped: true, ...READY });
  creature(s, 'c54', 'p1', 5, 4, { tapped: true, ...READY });
  const { cmd, scores } = decyzja(castToTriggerWindow(s, 'hippo'));
  assert.equal(cmd.targetId, 'c54', '5/4 bloker lepszy niż 5/3');
  assert.equal(scores['resolve_trigger_target(c54)'], 20, '6 + 2×5 + 4');
  assert.equal(scores['resolve_trigger_target(c53)'], 19, '6 + 2×5 + 3');
});

// ---------------------------------------------------------------------------
// B — damageTargetValue na własnym celu: wymiar STRATY (lethal + wartość ciała)
// ---------------------------------------------------------------------------

/** Forge Devil (ETB: 1 damage to target creature + 1 to you) + kandydaci. */
function scenaForgeDevil({ own = [], enemy = [] } = {}) {
  const s = game();
  put(s, 'devil', 'forge-devil', 'p1', 'hand');
  addMana(s, 'p1', 2);
  for (const c of own) creature(s, c.id, 'p1', c.power, c.toughness, { ...READY });
  for (const c of enemy) creature(s, c.id, 'p2', c.power, c.toughness, { ...READY });
  return castToTriggerWindow(s, 'devil');
}

test('B1: ping na WŁASNYM nie jest płaski — bot wybiera najtańsze ciało, nigdy nie zabija własnego 1/1 (RED przed fixem: wszystko @−90)', () => {
  const { cmd, scores } = decyzja(scenaForgeDevil({
    own: [{ id: 'c11', power: 1, toughness: 1 }, { id: 'c22', power: 2, toughness: 2 },
      { id: 'c43', power: 4, toughness: 3 }],
  }));
  assert.equal(cmd.type, 'resolve_trigger_target');
  assert.equal(cmd.targetId, 'c22', `najtańsze nieletalne ciało (2/2); wybrał ${cmd.targetId}`);
  assert.equal(scores['resolve_trigger_target(c11)'], -123, 'lethal-own: −90 − 30 (karta) − 3 (2P+T)');
  assert.equal(scores['resolve_trigger_target(c22)'], -96, 'nieletalny own: −90 − 6');
  assert.equal(scores['resolve_trigger_target(c43)'], -101, 'nieletalny own: −90 − 11');
  assert.ok(scores['resolve_trigger_target(c11)'] < scores['resolve_trigger_target(c43)'],
    'zabójstwo własnego 1/1 gorsze niż osłabienie 4/3 (L194: Δ ≥ 1)');
});

test('B2: drabina zachowana — własny cel nadal przegrywa z chipem wroga (anty-over-fix)', () => {
  const { cmd, scores } = decyzja(scenaForgeDevil({
    own: [{ id: 'c22', power: 2, toughness: 2 }],
    enemy: [{ id: 'e24', power: 2, toughness: 4 }],
  }));
  assert.equal(cmd.targetId, 'e24', 'nieletalny chip wroga (−80) bije ping własnego (−96)');
  assert.equal(scores['resolve_trigger_target(e24)'], -80, 'pin F/3: nieletalny chip poza walką = −80');
});

test('B3: devil nie strzela w siebie, gdy jest tańsze własne ciało (BUG1 anty-over-fix: auto zostaje dla jedynego kandydata)', () => {
  const { cmd } = decyzja(scenaForgeDevil({
    own: [{ id: 'c22', power: 2, toughness: 2 }],
  }));
  assert.equal(cmd.targetId, 'c22', 'jedyny realny kandydat poza self — 2/2 (devil 1/1 zginąłby)');
});
