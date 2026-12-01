import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { effectivePower, effectiveToughness, effectiveKeywords } from '../src/engine/permanents.js';

const registry = createCardRegistry();
function game() {
  const state = createGameState({ seed: 76, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', 'p1');
  state.turn.activePlayerId = state.turn.priorityPlayerId = 'p1';
  return state;
}
function put(s, id, cardId, zone = 'battlefield', player = 'p1', patch = {}) {
  const [e] = createCardDeck({cardIds: [cardId], ownerId: player, registry});
  const {id: _id, instanceId: _instance, cardId: _card, ownerId: _owner, controllerId: _controller, zone: _zone, objectId: _object, ...rest} = e;
  addObject(s, {id, instanceId: `i-${id}`, cardId, ownerId: player, controllerId: player, zone, ...rest, ...patch});
}
const commands = (s, p='p1') => playerView(s,p).legalCommands;
function resolve(s) {
  for (let i=0; i<20 && s.zones.stack.length && !s.pendingSurveil; i++) {
    const c = commands(s,s.turn.priorityPlayerId).find(c => c.type === 'pass_priority');
    assert.ok(c, 'pass while stack pending');
    const result = execute(s,c); assert.ok(result.ok, result.reason);
  }
}
function seedLibrary(s,n=10) { for(let i=0;i<n;i++) put(s,`l${i}`,'basic-forest','library'); }

test('676 Tormenting Voice: koszt odrzucenia z ręki opłacany przy rzucie, potem dobiera dwa', () => {
  const s=game(); seedLibrary(s); put(s,'voice','tormenting-voice','hand'); addMana(s,'p1',2,{colors:['R']});
  assert.ok(!commands(s).some(c=>c.type==='cast_spell' && c.objectId==='voice'), 'nie można odrzucić samego czaru');
  put(s,'excess','basic-mountain','hand');
  const cast=commands(s).find(c=>c.type==='cast_spell' && c.objectId==='voice');
  assert.ok(cast); assert.ok(execute(s,cast).ok);
  assert.ok(s.zones.graveyard.some(id=>s.objects.get(id).cardId==='basic-mountain'));
  assert.equal(s.zones.hand.length,0); resolve(s); assert.equal(s.zones.hand.length,2);
});

test('683 Fugitive Wizard: realna karta vanilla z odpowiednimi danymi', () => {
  const s=game(); seedLibrary(s); put(s,'wizard','fugitive-wizard','hand'); addMana(s,'p1',1,{colors:['U']});
  const cast=commands(s).find(c=>c.type==='cast_permanent' && c.objectId==='wizard'); assert.ok(cast); assert.ok(execute(s,cast).ok); resolve(s);
  const o=[...s.objects.values()].find(x=>x.cardId==='fugitive-wizard' && x.zone==='battlefield');
  assert.ok(o); assert.equal(effectivePower(o,s),1); assert.equal(effectiveToughness(o,s),1); assert.deepEqual(o.subtypes,['Human','Wizard']);
});

test('679 Jeskai Banner: mana U/R/W i koszt ofiary przed dobraniem', () => {
  const s=game(); seedLibrary(s); put(s,'banner','jeskai-banner');
  const mana=commands(s).find(c=>c.type==='activate_ability' && c.objectId==='banner' && c.abilityIndex===0);
  assert.ok(mana); assert.ok(execute(s,mana).ok); assert.deepEqual(s.players[0].manaPool,{WUR:1});
  s.objects.set('banner',Object.freeze({...s.objects.get('banner'),tapped:false}));
  addMana(s,'p1',3,{colors:['U','R','W']});
  const draw=commands(s).find(c=>c.type==='activate_ability' && c.objectId==='banner' && c.abilityIndex===1);
  assert.ok(draw); assert.ok(execute(s,draw).ok); assert.ok(s.zones.graveyard.some(id=>s.objects.get(id).cardId==='jeskai-banner'));
  assert.equal(s.zones.hand.length,0); resolve(s); assert.equal(s.zones.hand.length,1);
});

test('681 Riverguard: cel także u przeciwnika, +2/+2, first strike i odkręcenie', () => {
  const s=game(); seedLibrary(s); put(s,'trick','riverguards-reflexes','hand'); put(s,'victim','goblin-piker','battlefield','p2');
  s.objects.set('victim',Object.freeze({...s.objects.get('victim'),tapped:true}));
  addMana(s,'p1',2,{colors:['W']});
  const cast=commands(s).find(c=>c.type==='cast_spell' && c.objectId==='trick' && c.targets?.includes('victim'));
  assert.ok(cast); assert.ok(execute(s,cast).ok); resolve(s);
  const o=s.objects.get('victim'); assert.equal(effectivePower(o,s),4); assert.equal(effectiveToughness(o,s),3);
  assert.ok(effectiveKeywords(o,s).includes('first_strike')); assert.equal(o.tapped,false);
});
