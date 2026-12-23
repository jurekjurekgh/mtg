/**
 * F5 (audyt PR #199, uwaga G akceptacja (d) niedokończona) — liniowa kara
 * `flashAuraScore - P.flashAuraOffWindowPenalty` NIE trzyma flash-pump-aury
 * przy dużym hoście: `flashAuraScore` rośnie z ciałem gospodarza
 * (`auraBuffWorthWeight * (power + toughness)`), więc przy 16/16 wynosi już
 * ~120 i po odjęciu kary (120) wariant off-window wychodzi ≥ 0 = bot RZUCA
 * własnej Głównej 1 zamiast trzymać na okno (pomiar audytu: 2/2 = −37,8;
 * 16/16 = 0 i rzut; 30/30 = +37,8). Piny PR199 (G4) przeszły tylko dlatego,
 * że G4 miało hosta 2/2.
 *
 * Naprawa (L183 — kara okna wyzerowuje wycenę, nie „przebija” bazy):
 * poza gotowym oknem `flashAuraCastReady` wariant schodzi gwarantowanie
 * poniżej passa: `Math.min(flashAuraScore, 0) - P.flashAuraOffWindowPenalty`.
 * Ścieżki ochronne (`isPureProtection`, `chooseColor`,
 * `offWindowFlashProtectionPenalty`) i wyjątek `landsOnly` w definicji
 * gotowości — nietknięte. Oczekiwanie właściciela (d): „rzucanie jej za
 * wcześnie … jest po prostu za wcześnie … Dokładnie tak jak kreatury z Flash”.
 *
 * Piny: hold 16/16 i 30/30 na własnym `main1` (lądy nietknięte), na `main2`
 * i `declare_attackers` tury przeciwnika (poza oknami (a)/(b)/(c)) — dla
 * Feral Invocation i klasy Silken Strength; okna pozytywne G1–G3/G6/G8 oraz
 * kontrola 30/30 w oknie (a) zostają GREEN (nie over-fix).
 * Mutacja (przywrócenie liniowej kary) = RED pinów hold.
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

function assertHolds(choice, label) {
  assert.notEqual(choice?.type, 'cast_permanent', `${label}: aura ma czekać na okno (za wcześnie), a bot wybrał: ${choice?.type}`);
}

function assertCastsOnOwn(choice, label) {
  assert.equal(choice?.type, 'cast_permanent', `${label}: oczekiwano rzutu aury w oknie`);
  assert.equal(choice?.objectId, 'fer', `${label}: rzut aury`);
  assert.equal(choice?.targets?.[0], 'own', `${label}: cel = własny gospodarz`);
}

const myAttackBlocked = { attackingPlayerId: 'p2', attackers: ['own'], blockers: new Map([['own', ['foe']]]), blockedAttackers: new Set(['own']) };

test('F5: hold 16/16 na własnym main1 — liniowa kara przepuszczała duży host', () => {
  assertHolds(choose(scene('main1', { active: 'p2', ownP: 16, ownT: 16 })), 'F5/16');
});

test('F5: hold 30/30 na własnym main1 — kara ma gwarantować zejście pod passa', () => {
  assertHolds(choose(scene('main1', { active: 'p2', ownP: 30, ownT: 30 })), 'F5/30');
});

test('F5: hold 30/30 na main2 tury przeciwnika (poza oknami (a)/(b)/(c))', () => {
  assertHolds(choose(scene('main2', { active: 'p1', ownP: 30, ownT: 30 })), 'F5/main2');
});

test('F5: hold 30/30 na declare_attackers tury przeciwnika (przed blokami)', () => {
  const foeAttackPreBlocks = { attackingPlayerId: 'p1', attackers: ['foe'], blockers: new Map(), blockedAttackers: new Set() };
  assertHolds(choose(scene('declare_attackers', { active: 'p1', combat: foeAttackPreBlocks, ownP: 30, ownT: 30 })), 'F5/atk');
});

test('F5 klasa: Silken Strength 30/30 hold na main1 (flash +1/+2 — ten sam wzór)', () => {
  assertHolds(choose(scene('main1', { active: 'p2', ownP: 30, ownT: 30, aura: 'silken-strength' })), 'F5/silken');
});

test('F5 (anti-overfix): 30/30 w oknie (a) po blokach — nadal rzucamy', () => {
  assertCastsOnOwn(choose(scene('combat_damage', { active: 'p2', combat: myAttackBlocked, ownP: 30, ownT: 30, foeP: 30, foeT: 30 })), 'F5/okno-a');
});

test('F5 (anti-overfix): 30/30 w fallbacku (c) end tury przeciwnika — nadal rzucamy', () => {
  assertCastsOnOwn(choose(scene('end', { active: 'p1', ownP: 30, ownT: 30 })), 'F5/okno-c');
});
