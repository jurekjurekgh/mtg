// Batch 78 / E1 (kolekcja 701–704, właściciel 2026-12-18): karty na
// istniejących mechanikach. Plan: docs/plans/PLAN_2026-12-18-batch78-kart.md.
// Oracle i rulingi: docs/cards/scryfall-{hydrosurge,russet-wolves,prey-upon,
// sigiled-paladin}.json. Sceny REALNE: obiekty przez createCardDeck (ścieżka
// produktu), akcje wyłącznie z playerView(...).legalCommands + execute.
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
import { withTargets } from './helpers/target-offer.js';

const registry = createCardRegistry();
function game(active = 'p1', step = 'main') {
  const state = createGameState({ seed: 77, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, step, active);
  state.turn.activePlayerId = state.turn.priorityPlayerId = active;
  return state;
}
function put(s, id, cardId, zone = 'battlefield', player = 'p1', patch = {}) {
  const [e] = createCardDeck({ cardIds: [cardId], ownerId: player, registry });
  const { id: _i, instanceId: _n, cardId: _c, ownerId: _o, controllerId: _k, zone: _z, objectId: _b, ...rest } = e;
  addObject(s, { id, instanceId: `i-${id}`, cardId, ownerId: player, controllerId: player, zone, ...rest, ...patch });
  if (zone === 'battlefield') {
    s.objects.set(id, Object.freeze({ ...s.objects.get(id), summoningSickness: false }));
  }
  return s.objects.get(id);
}
function putBlank(s, id, controllerId, extra = {}) {
  addObject(s, {
    id, instanceId: `i-${id}`, cardId: extra.cardId ?? `x-${id}`, controllerId,
    zone: extra.zone ?? 'battlefield', kind: extra.kind ?? 'creature',
    power: extra.power ?? 2, toughness: extra.toughness ?? 2, manaCost: 1,
    abilities: [], keywords: extra.keywords ?? [], subtypes: extra.subtypes ?? [],
    types: extra.types ?? ['Creature'], colors: [], cardName: extra.cardName ?? id,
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
const resolveStack = (state) => {
  for (let i = 0; i < 14 && state.zones.stack.length > 0; i += 1) {
    const view = playerView(state, state.turn.priorityPlayerId);
    const next = view.legalCommands.find((c) => c.type.startsWith('resolve_'))
      ?? view.legalCommands.find((c) => c.type === 'pass_priority');
    if (!next) break;
    execute(state, next);
  }
};
function seedLibrary(s, player = 'p1', n = 8) {
  for (let i = 0; i < n; i++) put(s, `${player}-l${i}`, 'basic-island', 'library', player);
}
const onBattlefield = (s, cardId) => [...s.objects.values()].filter((o) => o.cardId === cardId && o.zone === 'battlefield');
const inGraveyard = (s, cardId) => [...s.objects.values()].filter((o) => o.cardId === cardId && o.zone === 'graveyard');

test('Batch78/E1: dane czterech kart zgodne z drukiem (snapshot) i pole plan 1:1 z listy właściciela', () => {
  const expected = [
    ['hydrosurge', 'm15', '58', 'Bloomburrow', 701, '{U}'],
    ['russet-wolves', 'dka', '102', 'Innistrad', 702, '{3}{R}'],
    ['prey-upon', 'm13', '181', 'Innistrad', 703, '{G}'],
    ['sigiled-paladin', 'ala', '27', 'Śródziemie', 704, '{W}{W}'],
  ];
  for (const [id, set, number, plan, artId, cost] of expected) {
    const def = registry.get(id);
    const snap = JSON.parse(fs.readFileSync(`docs/cards/scryfall-${id}.json`, 'utf8'));
    assert.equal(snap.set, set); assert.equal(snap.collector_number, number);
    assert.ok(snap.rulings, `${id}: snapshot ma rulingi (ADR 0028)`);
    assert.equal(def.oracleText, snap.oracle_text, `${id}: Oracle 1:1`);
    assert.equal(def.plan, plan); assert.equal(def.artId, artId);
    assert.equal(MANA_COSTS[id], snap.mana_cost); assert.equal(MANA_COSTS[id], cost);
    assert.equal(def.manaCost, snap.cmc);
    assert.deepEqual(def.support, { status: 'supported', limitations: [] });
    assert.ok(def.imageUri.includes(snap.image_uris.large.split('/').at(-1).split('?')[0]), `${id}: obraz z tego druku`);
  }
});

test('701 Hydrosurge: {U} −5/−0 do końca tury; bez many brak oferty; wytrzymałość nietknięta', () => {
  const s = game(); seedLibrary(s);
  put(s, 'hyd', 'hydrosurge', 'hand');
  putBlank(s, 'enemy', 'p2', { power: 5, toughness: 5 });
  assert.ok(!commands(s).some((c) => c.type === 'cast_spell' && c.objectId === 'hyd'),
    'bez many oferty czaru brak');
  addMana(s, 'p1', 1, { colors: ['U'] });
  const cast = withTargets(commands(s), ['enemy'], (c) => c.type === 'cast_spell' && c.objectId === 'hyd');
  assert.ok(cast, 'z {U} oferta czaru jest (cel: dowolny stwór)');
  assert.ok(execute(s, cast).ok, 'rzut opłacony {U}');
  passUntilEmpty(s);
  const enemy = s.objects.get('enemy');
  assert.equal(effectivePower(enemy, s), 0, '−5/−0: moc 5/5 spada do 0 (warstwa 7b, CR 613.4b — jak cytuje silnik effects.js)');
  assert.equal(effectiveToughness(enemy, s), 5, 'tylko −0 po mocy: wytrzymałość 5 nietknięta');
});

test('702 Russet Wolves: {3}{R} 3/3 Wolf vanilla — bez zdolności, bez ofert aktywacji', () => {
  const def = registry.get('russet-wolves');
  assert.deepEqual(def.subtypes, ['Wolf'], 'podtyp wg Oracle (Creature — Wolf)');
  assert.equal((def.abilities ?? []).length, 0, 'vanilla: katalog nie definiuje zdolności');
  assert.equal(def.oracleText, '', 'oracle puste (druk bez tekstu)');
  const s = game(); seedLibrary(s);
  put(s, 'wolves', 'russet-wolves', 'hand');
  addMana(s, 'p1', 4, { colors: ['R'] });
  const cast = commands(s).find((c) => (c.type === 'cast_permanent' || c.type === 'cast_spell') && c.objectId === 'wolves');
  assert.ok(cast, 'cztery czerwone many płacą {3}{R} — oferta jest');
  assert.ok(execute(s, cast).ok);
  passUntilEmpty(s);
  assert.equal(onBattlefield(s, 'russet-wolves').length, 1, 'wilk na polu bitwy');
  const w = onBattlefield(s, 'russet-wolves')[0];
  assert.equal(effectivePower(w, s), 3);
  assert.equal(effectiveToughness(w, s), 3);
  assert.equal(commands(s).filter((c) => c.type === 'activate_ability' && c.objectId === w.id).length, 0,
    'vanilla: brak zdolności do aktywacji');
});

test('703 Prey Upon: bez własnego stwora brak oferty; fight — 3/3 zabija 1/1 i dostaje 1 obrażenie', () => {
  const s = game(); seedLibrary(s);
  put(s, 'prey', 'prey-upon', 'hand');
  putBlank(s, 'enemy', 'p2', { power: 1, toughness: 1 });
  addMana(s, 'p1', 1, { colors: ['G'] });
  assert.ok(!commands(s).some((c) => c.type === 'cast_spell' && c.objectId === 'prey'),
    'oracle wymaga DWÓCH celów (mój stwór + nie mój) — bez własnego stwora brak oferty');
  put(s, 'wolves', 'russet-wolves');
  const cast = withTargets(commands(s), ['wolves', 'enemy'], (c) => c.type === 'cast_spell' && c.objectId === 'prey');
  assert.ok(cast, 'z oboma celami oferta jest');
  assert.ok(execute(s, cast).ok);
  passUntilEmpty(s);
  assert.equal(inGraveyard(s, 'x-enemy').length, 1, '1/1 dostaje 3 obrażenia i umiera (CR 701.14a)');
  const wolves = onBattlefield(s, 'russet-wolves')[0];
  assert.equal(onBattlefield(s, 'russet-wolves').length, 1, '3/3 przeżywa otrzymane 1 obrażenie');
  assert.equal(wolves.damage, 1, 'moc obu liczona PRZED zadaniem (jednoczesność); wilk oznaczony 1 obrażeniem');
  assert.equal(effectivePower(wolves, s), 3, 'fight nie zmienia mocy');
});

test('703 Prey Upon: ruling M13 2018-12-07 — cel nielegalny przy rozstrzyganiu → NIKT nie zadaje obrażeń', () => {
  const s = game(); seedLibrary(s);
  put(s, 'prey', 'prey-upon', 'hand');
  put(s, 'wolves', 'russet-wolves');
  putBlank(s, 'enemy', 'p2', { power: 4, toughness: 4 });
  addMana(s, 'p1', 1, { colors: ['G'] });
  const cast = withTargets(commands(s), ['wolves', 'enemy'], (c) => c.type === 'cast_spell' && c.objectId === 'prey');
  assert.ok(cast);
  assert.ok(execute(s, cast).ok);
  // Cel znika w odpowiedzi (np. bounce) — przy rozstrzyganiu nielegalny (608.2b).
  const enemy = s.objects.get('enemy');
  s.objects.set('enemy', Object.freeze({ ...enemy, zone: 'hand' }));
  s.zones.battlefield = s.zones.battlefield.filter((id) => id !== 'enemy'); s.zones.hand = [...s.zones.hand, 'enemy'];
  passUntilEmpty(s);
  assert.equal(onBattlefield(s, 'russet-wolves')[0].damage, 0, 'wilk bez obrażeń — akcja Fight (CR 701.14b): żaden nie zadaje');
  assert.equal(effectivePower(s.objects.get('enemy'), s), 4, 'wrogowi 4/4 też nic nie zabrakło');
  assert.equal(inGraveyard(s, 'prey-upon').length, 1, 'czar rozstrzygnięty (bez efektu) i w grobie');
});

test('704 Sigiled Paladin: first strike + exalted — samotny atak +1/+1 dla atakującego, dwa atakujące brak', () => {
  const def = registry.get('sigiled-paladin');
  assert.deepEqual(def.keywords, ['exalted', 'first_strike']);
  assert.equal(def.abilities[0].trigger.event, 'attacks_alone');
  // Samotny atak: exalted pompuje ATAKUJĄCEGO (ruling ALA 2008-10-01), nie paladyna.
  const s = game('p1', 'declare_attackers');
  seedLibrary(s);
  put(s, 'paladin', 'sigiled-paladin');
  putBlank(s, 'woj', 'p1', { power: 2, toughness: 2 });
  assert.ok(effectiveKeywords(s.objects.get('paladin'), s).includes('first_strike'), 'first strike (CR 702.7)');
  execute(s, { type: 'declare_attackers', playerId: 'p1', attackerIds: ['woj'] });
  resolveStack(s);
  assert.equal(effectivePower(s.objects.get('woj'), s), 3, 'exalted +1/+1 dla samotnego atakującego');
  assert.equal(effectivePower(s.objects.get('paladin'), s), 2, 'paladin NIE atakował sam — bez bonusu dla siebie');
});

test('704 Sigiled Paladin: atak DWÓCH stworów nie odpala exalted (deklaracja, nie stan pola)', () => {
  const s = game('p1', 'declare_attackers');
  seedLibrary(s);
  put(s, 'paladin', 'sigiled-paladin');
  putBlank(s, 'a', 'p1', { power: 2, toughness: 2 });
  putBlank(s, 'b', 'p1', { power: 2, toughness: 2 });
  execute(s, { type: 'declare_attackers', playerId: 'p1', attackerIds: ['a', 'b'] });
  resolveStack(s);
  assert.equal(effectivePower(s.objects.get('a'), s), 2, 'drugi atakujący wyłącza wszystkie exalted');
});
