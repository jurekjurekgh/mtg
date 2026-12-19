// Batch 78 / E3 (kolekcja 706, właściciel 2026-12-18): kraina z ETB.
// Plan: docs/plans/PLAN_2026-12-18-batch78-kart.md. Oracle i rulingi:
// docs/cards/scryfall-sandstone-bridge.json. Szablon 1:1 Blossoming Sands
// (gainland M20); ETB celowany + kompozycja pump/grant (Diplomatic Relations).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { effectiveKeywords, effectivePower, effectiveToughness } from '../src/engine/permanents.js';

const registry = createCardRegistry();
function game(active = 'p1') {
  const state = createGameState({ seed: 77, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', active);
  state.turn.activePlayerId = state.turn.priorityPlayerId = active;
  return state;
}
function put(s, id, cardId, zone = 'battlefield', player = 'p1') {
  const [e] = createCardDeck({ cardIds: [cardId], ownerId: player, registry });
  const { id: _i, instanceId: _n, cardId: _c, ownerId: _o, controllerId: _k, zone: _z, objectId: _b, ...rest } = e;
  addObject(s, { id, instanceId: `i-${id}`, cardId, ownerId: player, controllerId: player, zone, ...rest });
  if (zone === 'battlefield') {
    s.objects.set(id, Object.freeze({ ...s.objects.get(id), summoningSickness: false }));
  }
  return s.objects.get(id);
}
function putBlank(s, id, player, extra = {}) {
  addObject(s, {
    id, instanceId: `i-${id}`, cardId: extra.cardId ?? `x-${id}`, controllerId: player,
    zone: 'battlefield', kind: extra.kind ?? 'creature',
    power: extra.power ?? 2, toughness: extra.toughness ?? 2, manaCost: 1,
    abilities: [], keywords: [], subtypes: extra.subtypes ?? [],
    types: extra.types ?? ['Creature'], colors: extra.colors ?? [], cardName: extra.cardName ?? id,
  });
  s.objects.set(id, Object.freeze({ ...s.objects.get(id), summoningSickness: false }));
  return s.objects.get(id);
}
const commands = (s, p = 'p1') => playerView(s, p).legalCommands;
function passUntilEmpty(s) {
  for (let i = 0; i < 20 && s.zones.stack.length; i++) {
    const c = commands(s, s.turn.priorityPlayerId).find((x) => x.type === 'pass_priority');
    assert.ok(c, 'pass przy niepustym stosie');
    const r = execute(s, c); assert.ok(r.ok, r.reason);
  }
}
const onBattlefield = (s, cardId) => [...s.objects.values()]
  .filter((o) => o.cardId === cardId && o.zone === 'battlefield');

test('Batch78/E3: dane Sandstone Bridge zgodne z drukiem (snapshot) i pole plan 1:1 z listy właściciela', () => {
  const def = registry.get('sandstone-bridge');
  const snap = JSON.parse(fs.readFileSync('docs/cards/scryfall-sandstone-bridge.json', 'utf8'));
  assert.equal(snap.set, 'bfz'); assert.equal(snap.collector_number, '243');
  assert.ok(snap.rulings, 'snapshot ma rulingi (ADR 0028)');
  assert.equal(def.oracleText, snap.oracle_text, 'Oracle 1:1');
  assert.equal(def.plan, 'Thunder Junction'); assert.equal(def.artId, 706);
  assert.equal(MANA_COSTS['sandstone-bridge'], '');
  assert.deepEqual(def.types, ['Land']);
  assert.deepEqual(def.support, { status: 'supported', limitations: [] });
  assert.ok(def.imageUri.includes(snap.image_uris.large.split('/').at(-1).split('?')[0]), 'obraz z tego druku');
});

test('706 Sandstone Bridge: land drop → wchodzi TAPNIĘTA, ETB pump+vigilance do EOT (auto przy jednym kandydacie)', () => {
  const s = game();
  put(s, 'l0', 'basic-island', 'library');
  put(s, 'bridge', 'sandstone-bridge', 'hand');
  putBlank(s, 'woj', 'p1', { cardId: 'x-woj', cardName: 'Wojownik', power: 2, toughness: 2 });
  const drop = commands(s).find((c) => c.type === 'play_land' && c.objectId === 'bridge');
  assert.ok(drop, 'land drop dostępny z ręki');
  assert.ok(execute(s, drop).ok);
  // ETB celowany obowiązkowy: przy JEDNYM kandydacie silnik wybiera
  // deterministycznie (trigger_target_resolved — patrz zdarzenia), przy
  // kilku pyta (test niżej); „target creature" bez „you may" = bez odmowy.
  passUntilEmpty(s);
  const bridge = onBattlefield(s, 'sandstone-bridge')[0];
  assert.ok(bridge, 'kraina na polu bitwy');
  assert.equal(bridge.tapped, true, '„This land enters tapped" (CR 305.7)');
  const woj = s.objects.get('woj');
  assert.equal(effectivePower(woj, s), 3, 'ETB: +1/+1');
  assert.equal(effectiveToughness(woj, s), 3, 'ETB: +1/+1');
  assert.ok(effectiveKeywords(woj, s).includes('vigilance'), 'ETB: grant vigilance (M431 — świeżość grantów)');
});

test('706 Sandstone Bridge: dwóch kandydatów → pytanie o cel; odmowa niemożliwa (target obowiązkowy)', () => {
  const s = game();
  put(s, 'l0', 'basic-island', 'library');
  put(s, 'bridge', 'sandstone-bridge', 'hand');
  putBlank(s, 'a', 'p1', { cardId: 'x-a', cardName: 'A' });
  putBlank(s, 'b', 'p1', { cardId: 'x-b', cardName: 'B' });
  assert.ok(execute(s, commands(s).find((c) => c.type === 'play_land' && c.objectId === 'bridge')).ok);
  let pick;
  for (let i = 0; i < 20; i++) {
    const cs = commands(s, s.turn.priorityPlayerId);
    pick = cs.find((c) => c.type === 'resolve_trigger_target' && c.targetId === 'b');
    if (pick || !cs.find((c) => c.type === 'pass_priority')) break;
    execute(s, cs.find((c) => c.type === 'pass_priority'));
  }
  assert.ok(pick, 'dwa kandydaty: ETB pyta o cel (a albo b)');
  assert.ok(!commands(s).some((c) => c.type === 'resolve_trigger_target' && c.targetId == null),
    'ETB obowiązkowy: brak oferty odmowy („target creature" bez „you may")');
  assert.ok(execute(s, pick).ok, 'wybór stwora b');
  passUntilEmpty(s);
  assert.equal(effectivePower(s.objects.get('b'), s), 3, 'wybrany cel pompuowany');
  assert.equal(effectivePower(s.objects.get('a'), s), 2, 'nie wybrany — bez pumpa');
});

test('706 Sandstone Bridge: {T} daje {W}; pusta plansza bez stwora — ETB nie pyta', () => {
  const s = game();
  put(s, 'l0', 'basic-island', 'library');
  put(s, 'bridge', 'sandstone-bridge', 'hand');
  assert.ok(execute(s, commands(s).find((c) => c.type === 'play_land' && c.objectId === 'bridge')).ok);
  passUntilEmpty(s);
  assert.equal(s.zones.stack.length, 0, 'brak stwora: ETB bez kandydatów — stos pusty (CR 603.3c analogicznie)');
  assert.equal(commands(s).filter((c) => c.type === 'resolve_trigger_target').length, 0,
    'brak pytań o cel przy pustej planszy');
  // Mana capability {T}: Add {W} — po odkręceniu (następna tura) doda białą.
  const bridgeId = onBattlefield(s, 'sandstone-bridge')[0].id;
  s.objects.set(bridgeId, Object.freeze({ ...s.objects.get(bridgeId), tapped: false }));
  const before = s.players[0].manaPool?.W ?? s.players[0].manaPool?.['W'] ?? 0;
  const tap = commands(s).find((c) => c.type === 'activate_ability' && c.objectId === bridgeId);
  assert.ok(tap, 'zdolność many {T}: Add {W} oferowana');
  assert.ok(execute(s, tap).ok);
  const pool = s.players[0].manaPool;
  const wMana = pool?.W ?? pool?.['W'] ?? Object.values(pool ?? {}).reduce((a, b) => a + b, 0);
  assert.ok(wMana > before, 'pula zyskała jedną białą manę');
});
