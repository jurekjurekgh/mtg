// Uwaga F (właściciel, 2026-12-19): „Karta Glaring Aegis. Bot rzuca ją...
// NA KREATURĘ PRZECIWNIKA. Buffuje ją. Co za bezsens.”
//
// Glaring Aegis (M20): „Enchant creature. When this Aura enters, tap target
// creature an opponent controls. Enchanted creature gets +1/+3.” Naturalne
// zagranie: aura na SWOIM stworze (+1/+3), ETB tapuje ODDZIELNY cel wroga.
//
// Root cause (F-99/1, klasa L50): `auraIsHostile` (heuristic-bot.js) w
// gałęzi „wrogość zapisana w TRIGGERZE wejścia” liczy TYPY efektów z
// HOSTILE_PERMANENT_EFFECTS nie patrząc, w kogo uderzają — `tap_permanent`
// z WŁASNYM celem triggera (`requiresTarget: creature_opponent_controls`)
// to tap w ten cel, NIE w gospodarza. Aura klasyfikowana jako kotwica
// (Pacifism-like) → bot ceni ją jako removal na cudzym stworze i kładzie
// na wrogu, dając mu +1/+3.
//
// F1–F2 RED przed fixem; F3–F5 anty-overfix (wrogość względem gospodarza
// zachowana dla efektów trafiających gospodarza / deskryptora / M206).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { addObject, createGameState, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';

const REG = createCardRegistry();

function scene(cardId, { ownKind = 'creature', foeKind = 'creature' } = {}) {
  const state = createGameState({ seed: 7, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', 'p2');
  state.turn.activePlayerId = 'p2';
  state.turn.priorityPlayerId = 'p2';
  addMana(state, 'p2', 4, { colors: ['W', 'U', 'B', 'R', 'G'] });
  const perm = (id, ctrl, kind) => {
    const isLand = kind === 'land';
    addObject(state, {
      id, instanceId: `i-${id}`, cardId: `t-${id}`, controllerId: ctrl, ownerId: ctrl,
      zone: 'battlefield', kind, power: isLand ? undefined : 2, toughness: isLand ? undefined : 2,
      manaCost: isLand ? undefined : 2,
      abilities: [], keywords: [], subtypes: [], types: [isLand ? 'Land' : 'Creature'], colors: [],
    });
    if (!isLand) state.objects.set(id, { ...state.objects.get(id), summoningSickness: false });
  };
  perm('own', 'p2', ownKind);
  perm('foe', 'p1', foeKind);
  const def = REG.get(cardId);
  addObject(state, {
    id: 'aura', instanceId: 'i-a', cardId, controllerId: 'p2', ownerId: 'p2',
    zone: 'hand', ...gameObjectDataOf(def), types: def.types ?? [], keywords: def.keywords ?? [],
    subtypes: def.subtypes ?? [], spell: def.spell,
  });
  return state;
}

const castOf = (choice) => choice?.type === 'cast_permanent' && choice?.objectId === 'aura'
  ? (choice.targets ?? [])[0] : null;

test('F1: Glaring Aegis (+1/+3 + tap osobnego celu wroga) ląduje na WŁASNYM stworze', () => {
  const view = playerView(scene('glaring-aegis'), 'p2');
  assert.equal(view.legalCommands.filter((c) => c.type === 'cast_permanent' && c.objectId === 'aura').length, 2,
    'warunek wstępny: oba gospodarze legalni');
  const choice = createHeuristicBot({ seed: 7 }).chooseCommand(view, {});
  assert.equal(castOf(choice), 'own',
    `buff +1/+3 dla cudzego stwora to strzał we własną stopę: ${JSON.stringify(choice)}`);
});

test('F2: bez własnego celu bot NIE kładzie Glaring Aegis na wrogu (kara, nie premia)', () => {
  const state = scene('glaring-aegis');
  state.zones.battlefield = state.zones.battlefield.filter((id) => id !== 'own');
  state.objects.delete('own');
  const view = playerView(state, 'p2');
  const choice = createHeuristicBot({ seed: 7 }).chooseCommand(view, {});
  assert.notEqual(castOf(choice), 'foe',
    `+1/+3 dla wroga nigdy nie wchodzi w grę: ${JSON.stringify(choice)}`);
});

test('F3 (anty-overfix): Capture Sphere (ETB tap ZACZAROWANEGO) dalej idzie na WROGA', () => {
  const choice = createHeuristicBot({ seed: 7 }).chooseCommand(playerView(scene('capture-sphere'), 'p2'), {});
  assert.equal(castOf(choice), 'foe', 'kotwica na wrogu = miękki removal');
});

test('F4 (anty-overfix): Spectral Prison (doesntUntap w deskryptorze) dalej na WROGA', () => {
  const choice = createHeuristicBot({ seed: 7 }).chooseCommand(playerView(scene('spectral-prison'), 'p2'), {});
  assert.equal(castOf(choice), 'foe');
});

test('F5 (anty-overfix): Chronic Flooding (M206: mill kontrolera gospodarza) dalej na WROGI ląd', () => {
  const choice = createHeuristicBot({ seed: 7 }).chooseCommand(
    playerView(scene('chronic-flooding', { ownKind: 'land', foeKind: 'land' }), 'p2'), {});
  assert.equal(castOf(choice), 'foe', 'samomill własnym landem = klasa M206');
});
