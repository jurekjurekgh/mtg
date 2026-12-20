/**
 * Uwaga G (właściciel, 2026-12-19 — fala „Uwagi z testów"): Feral Invocation
 * (THS, {2}{G}, Aura z flash, +2/+2) ma działać JAKO COMBAT TRICK „dokładnie
 * tak jak kreatury z Flash" — akceptacja właściciela:
 *  (a) własna faza ataku PO zadeklarowaniu blokerów: pump własnego atakującego
 *      → niespodziewany lethal blokującemu ALBO więcej obrażeń w twarz, jeśli
 *      nieblokowany;
 *  (b) faza ataku przeciwnika PO zadeklarowaniu atakujących i blokujących:
 *      pump własnego blokującego → niespodziewany lethal atakującemu;
 *  (c) ostateczność: faza końcowa tury przeciwnika za manę z niezatapowanych
 *      lądów (darmowy czar — lądy i tak się odtapują);
 *  (d) NIE rzucać za wcześnie (np. Głównej 1 swojej tury) — trzymamy kartę
 *      na okno.
 *
 * Root cause (klasa reguły „okno sztuczki"): reguła K (`flashCreatureCastTooEarly`)
 * obejmuje wyłącznie kreatury z flash, M235 (`flashProtectionAuraOffWindowPenalty`)
 * wyłącznie aury ochronne — pump-aura z flash NIE MIAŁA żadnej reguły okna:
 * friendly pump path liczył wartość statyczną w każdym momencie (pomiar
 * `.arena/repro-g.mjs`: bot rzucał we wszystkich 5 momentach). Fix = helper
 * `flashAuraCastReady` (okna `combat_damage` + M218/2 `pumpChangesOutcome`
 * + fallback `end`/`cleanup` przeciwnika) + `P.flashAuraOffWindowPenalty`.
 *
 * G1–G3/G6 = okna właściciela; G4/G5/G7 = trzymania (RED przed fixem);
 * G8 = klasa (Silken Strength — flash +1/+2 — ten sam fix; ADR 0002).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, createGameState, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();

function scene(step, { active = 'p2', combat = null, ownP = 2, ownT = 2, foeP = 2, foeT = 2, aura = 'feral-invocation' } = {}) {
  const state = createGameState({ seed: 7, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, step, active);
  state.turn.activePlayerId = active;
  state.turn.priorityPlayerId = 'p2';
  addMana(state, 'p2', 6, { colors: ['G', 'G', 'G'] });
  const land = (id, ctrl) => {
    addObject(state, {
      id, instanceId: `i-${id}`, cardId: `t-${id}`, controllerId: ctrl, ownerId: ctrl,
      zone: 'battlefield', kind: 'land', types: ['Land'], subtypes: ['Forest'], colors: [],
    });
  };
  land('l1', 'p2'); land('l2', 'p2'); land('l3', 'p2');
  const cre = (id, ctrl, p, t) => {
    addObject(state, {
      id, instanceId: `i-${id}`, cardId: `t-${id}`, controllerId: ctrl, ownerId: ctrl,
      zone: 'battlefield', kind: 'creature', power: p, toughness: t, manaCost: 2,
      abilities: [], keywords: [], subtypes: [], types: ['Creature'], colors: [],
    });
    state.objects.set(id, { ...state.objects.get(id), summoningSickness: false });
  };
  cre('own', 'p2', ownP, ownT);
  cre('foe', 'p1', foeP, foeT);
  const def = REG.get(aura);
  addObject(state, {
    id: 'fer', instanceId: 'i-f', cardId: aura, controllerId: 'p2', ownerId: 'p2',
    zone: 'hand', ...gameObjectDataOf(def), types: def.types ?? [], keywords: def.keywords ?? [],
    subtypes: def.subtypes ?? [], spell: def.spell,
  });
  if (combat) state.combat = combat;
  return state;
}

function choose(state) {
  return createHeuristicBot({ seed: 7 }).chooseCommand(playerView(state, 'p2'), {});
}

function assertCastsOnOwn(choice, label) {
  assert.equal(choice?.type, 'cast_permanent', `${label}: oczekiwano rzutu aury`);
  assert.equal(choice?.objectId, 'fer', `${label}: rzut Feral Invocation`);
  assert.equal(choice?.targets?.[0], 'own', `${label}: cel = własny gospodarz`);
}

function assertHolds(choice, label) {
  assert.notEqual(choice?.type, 'cast_permanent', `${label}: aura ma czekać na okno (za wcześnie)`);
}

const myAttackBlocked = { attackingPlayerId: 'p2', attackers: ['own'], blockers: new Map([['own', ['foe']]]), blockedAttackers: new Set(['own']) };
const myAttackUnblocked = { attackingPlayerId: 'p2', attackers: ['own'], blockers: new Map(), blockedAttackers: new Set() };
const foeAttackBlocked = { attackingPlayerId: 'p1', attackers: ['foe'], blockers: new Map([['foe', ['own']]]), blockedAttackers: new Set(['foe']) };
const foeAttackPreBlocks = { attackingPlayerId: 'p1', attackers: ['foe'], blockers: new Map(), blockedAttackers: new Set() };

test('G1 [Uwaga G] okno (a): moja faza ataku po blokach — pump atakującego na niespodziewany lethal', () => {
  const state = scene('combat_damage', { active: 'p2', combat: myAttackBlocked });
  assertCastsOnOwn(choose(state), 'G1');
});

test('G2 [Uwaga G] okno (b): faza ataku wroga po atakujących i blokujących — pump blokującego na lethal', () => {
  const state = scene('combat_damage', { active: 'p1', combat: foeAttackBlocked });
  assertCastsOnOwn(choose(state), 'G2');
});

test('G3 [Uwaga G] okno (a-obrażenia): nieblokowany atakujący — pump na więcej obrażeń w twarz', () => {
  const state = scene('combat_damage', { active: 'p2', combat: myAttackUnblocked });
  assertCastsOnOwn(choose(state), 'G3');
});

test('G4 [Uwaga G] zakaz (d): Główna 1 mojej tury — trzymamy kartę na okno', () => {
  const state = scene('main1', { active: 'p2' });
  assertHolds(choose(state), 'G4');
});

test('G5 [Uwaga G] zakaz (d): deklaracja atakujących wroga (przed blokami) — trzymamy kartę', () => {
  const state = scene('declare_attackers', { active: 'p1', combat: foeAttackPreBlocks });
  assertHolds(choose(state), 'G5');
});

test('G6 [Uwaga G] okno (c): faza końcowa tury przeciwnika — fallback „darmowy czar" z lądów', () => {
  const state = scene('end', { active: 'p1' });
  assertCastsOnOwn(choose(state), 'G6');
});

test('G7 [Uwaga G, M218/2] okno, ale pump nie zmienia wyniku walki (1/1 vs 5/5) — czeka na fallback', () => {
  const state = scene('combat_damage', { active: 'p2', combat: myAttackBlocked, ownP: 1, ownT: 1, foeP: 5, foeT: 5 });
  assertHolds(choose(state), 'G7');
});

test('G8 [Uwaga G, klasa] Silken Strength (flash +1/+2) — ten sam fix klasy, nie nazwy', () => {
  const state = scene('combat_damage', { active: 'p1', combat: foeAttackBlocked, aura: 'silken-strength' });
  assertCastsOnOwn(choose(state), 'G8');
});
