// M: Fleeting Flight chroni przed obrażeniami BOJOWYMI do końca tury.
// Pełna ścieżka: prawdziwy rzut → PlayerView → cardInfo → DOM nakładki.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { moveObjectDirectly } from '../src/engine/objects.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { cardInfo, buildStateOverlay } from '../src/table/render.js';

const registry = createCardRegistry();
class Element {
  constructor() { this.children = []; this.className = ''; this.text = ''; }
  set textContent(value) { this.text = String(value); this.children = []; }
  get textContent() { return this.text + this.children.map((child) => child.textContent).join(''); }
  appendChild(child) { this.children.push(child); return child; }
  descendants() { return this.children.flatMap((child) => [child, ...child.descendants()]); }
}
globalThis.document = { createElement: () => new Element() };
const combatLabel = 'zapobieganie wszystkim obrażeniom bojowym do końca tury';
const allLabel = 'zapobieganie wszystkim obrażeniom do końca tury';
function put(state, id, cardId, zone = 'battlefield', playerId = 'p1') {
  const def = registry.get(cardId);
  addObject(state, { ...gameObjectDataOf(def), id, instanceId: `i-${id}`, cardId,
    controllerId: playerId, ownerId: playerId, zone, types: def.types ?? [],
    subtypes: def.subtypes ?? [], keywords: def.keywords ?? [] });
}
function game() {
  const s = createGameState({ seed: 69, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  s.pendingMulligans = [];
  put(s, 'target', 'hill-giant');
  put(s, 'other', 'ethersworn-shieldmage', 'battlefield', 'p2');
  put(s, 'flight', 'fleeting-flight', 'hand');
  addMana(s, 'p1', 1, { colors: ['W'] });
  return s;
}
function act(s, cmd) { assert.ok(cmd); const r = execute(s, cmd); assert.equal(r.ok, true, JSON.stringify(r)); }
function pass(s) { act(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority')); }
function cast(s) {
  act(s, playerView(s, 'p1').legalCommands.find((c) => c.type === 'cast_spell'
    && c.objectId === 'flight' && c.targets?.[0] === 'target'));
  pass(s); pass(s);
  assert.equal(s.zones.stack.length, 0);
}
function badges(s, viewer, id) {
  const view = playerView(s, viewer);
  const obj = view.zones.battlefield.find((o) => o.id === id);
  assert.ok(obj, `${id} w widoku ${viewer}`);
  const session = { view: () => view, nameOf: (id) => registry.get(id)?.name ?? id,
    nameOfObject: (o) => registry.get(o?.cardId)?.name ?? o?.id,
    cardDetails: (id) => registry.get(id) ?? {}, colorsOf: (id) => registry.get(id)?.colors ?? [] };
  const el = new Element();
  buildStateOverlay(el, cardInfo(session, obj));
  return el.descendants().filter((child) => child.className.split(' ').includes('ovl-badge')).map((child) => child.textContent);
}

test('M/1: prawdziwy Fleeting Flight — licznik, latanie i prewencja bojowa widoczne dla obu graczy', () => {
  const s = game();
  assert.ok(!badges(s, 'p1', 'target').includes(combatLabel));
  cast(s);
  for (const viewer of ['p1', 'p2']) {
    const result = badges(s, viewer, 'target');
    assert.ok(result.includes(combatLabel), `${viewer}: ${result}`);
    assert.ok(!result.includes(allLabel), 'nie sugeruje ochrony przed obrażeniami niebojowymi');
    assert.ok(result.some((b) => b.includes('+1/+1')), `licznik: ${result}`);
    assert.ok(result.includes('Latanie'), `flying: ${result}`);
    assert.ok(!badges(s, viewer, 'other').includes(combatLabel), 'inny stwór bez badge');
  }
});

test('M/2: cleanup usuwa prewencję i flying, ale licznik zostaje', () => {
  const s = game(); cast(s);
  s.turn = jumpToStep(s.turn, 'end', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  pass(s); pass(s);
  assert.deepEqual(s.preventDamageThisTurn, []);
  const result = badges(s, 'p1', 'target');
  assert.ok(!result.includes(combatLabel));
  assert.ok(!result.includes('Latanie'));
  assert.ok(result.some((b) => b.includes('+1/+1')));
});

test('M/3: nowy obiekt po zmianie strefy nie dziedziczy prewencji', () => {
  const s = game(); cast(s);
  moveObjectDirectly(s, 'target', 'hand', 'hand-return');
  moveObjectDirectly(s, 'hand-return', 'battlefield', 'new-object');
  assert.ok(!badges(s, 'p1', 'new-object').includes(combatLabel));
});

test('M/4: filtry typów pokazują właściwy zakres i nie duplikują badge', () => {
  const s = game();
  s.preventDamageThisTurn = [{ typesInclude: ['Artifact'], isCreature: true },
    { objectId: 'other', combatOnly: true }];
  for (const viewer of ['p1', 'p2']) {
    assert.ok(!badges(s, viewer, 'target').includes(allLabel));
    const result = badges(s, viewer, 'other');
    assert.equal(result.filter((b) => b === allLabel).length, 1, `${viewer}: ${result}`);
    assert.ok(!result.includes(combatLabel), 'szersza prewencja obejmuje bojową');
  }
});
