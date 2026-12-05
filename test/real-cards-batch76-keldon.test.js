import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { processTriggers } from '../src/engine/triggers.js';
import { effectiveKeywords, clearStatModifiers } from '../src/engine/permanents.js';
import { applyEffect } from '../src/engine/effects.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { moveObjectDirectly } from '../src/engine/objects.js';
import { withTarget } from './helpers/target-offer.js';
const registry=createCardRegistry();
const commands=(s,p='p1')=>playerView(s,p).legalCommands;
const pass=s=>assert.ok(execute(s,{type:'pass_priority',playerId:s.turn.priorityPlayerId}).ok);
function game(){ const s=createGameState({seed:678,players:[{id:'p1'},{id:'p2'}]}); s.turn=jumpToStep(s.turn,'main','p1'); s.turn.activePlayerId=s.turn.priorityPlayerId='p1';
 for(let i=0;i<10;i++) put(s,`l${i}`,'basic-forest','library');return s; }
function put(s,id,cardId,zone='hand',player='p1') { const [d]=createCardDeck({cardIds:[cardId],ownerId:player,registry}); const {id:_id,instanceId:_i,cardId:_c,ownerId:_o,controllerId:_p,zone:_z,objectId:_obj,...rest}=d;addObject(s,{id,instanceId:`i-${id}`,cardId,ownerId:player,controllerId:player,zone,...rest}); }
function ready(s){
 put(s,'hal','keldon-halberdier');addMana(s,'p1',1,{colors:['R']});
 const suspend=commands(s).find(c=>c.type==='suspend_card'&&c.objectId==='hal');assert.ok(suspend);assert.ok(execute(s,suspend).ok);
 const id=s.zones.exile.find(id=>s.objects.get(id).cardId==='keldon-halberdier');assert.equal(s.objects.get(id).timeCounters,4);
 for(let n=3;n>=0;n--){s.turn=jumpToStep(s.turn,'upkeep','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';processTriggers(s,[{type:'step_advanced',step:'upkeep',phase:'beginning',activePlayerId:'p1'}]);pass(s);pass(s);assert.equal(s.objects.get(id).timeCounters,n);}
 pass(s);pass(s);assert.ok(s.pendingSuspendCast);return id;
}
test('678 Keldon Halberdier: suspend {R}, cztery liczniki, darmowy czar na stosie i haste',()=>{
 const s=game();ready(s);const offer=commands(s).find(c=>c.type==='resolve_suspend_cast'&&c.cast);assert.ok(offer);assert.ok(execute(s,offer).ok);
 const stacked=s.objects.get(s.zones.stack.at(-1));assert.equal(stacked.cardId,'keldon-halberdier');assert.equal(s.players[0].mana,0);
 pass(s);pass(s);const creature=[...s.objects.values()].find(o=>o.cardId==='keldon-halberdier'&&o.zone==='battlefield');assert.ok(creature);
 assert.ok(effectiveKeywords(creature,s).includes('first_strike'));assert.ok(effectiveKeywords(creature,s).includes('haste'));
 clearStatModifiers(s); assert.ok(effectiveKeywords(s.objects.get(creature.id),s).includes('haste'),'haste nie wygasa w cleanup');
});
test('678 suspend: odmowa pozostawia kartę w exile, bez kolejnej oferty',()=>{
 const s=game();const id=ready(s);assert.ok(execute(s,{type:'resolve_suspend_cast',playerId:'p1',cast:false}).ok);
 assert.equal(s.objects.get(id).suspended,false);assert.equal(s.objects.get(id).zone,'exile');assert.ok(!commands(s).some(c=>c.objectId===id));
});
test('678 haste od suspend wygasa przy zmianie kontrolera i nie wraca po odzyskaniu',()=>{
 const s=game();ready(s);assert.ok(execute(s,commands(s).find(c=>c.type==='resolve_suspend_cast'&&c.cast)).ok);pass(s);pass(s);
 const hal=[...s.objects.values()].find(o=>o.cardId==='keldon-halberdier'&&o.zone==='battlefield');
 applyEffect(s,{type:'gain_control_until_end_of_turn'},{id:'source',controllerId:'p2',cardId:'test'},[hal.id]);
 // Haste nadane kradzieżą jest niezależne; sprawdzamy znacznik suspend.
 assert.equal(s.objects.get(hal.id).suspendHasteController,null);
 applyEffect(s,{type:'control_to_owners_all_creatures'},{id:'source',controllerId:'p1',cardId:'test'},[]);
 assert.equal(s.objects.get(hal.id).controllerId,'p1');assert.equal(s.objects.get(hal.id).suspendHasteController,null);
 clearStatModifiers(s); assert.ok(!effectiveKeywords(s.objects.get(hal.id),s).includes('haste'));
});

test('678 normalny rzut za pięć many nie daje haste z suspend',()=>{
 const s=game();put(s,'hal','keldon-halberdier');addMana(s,'p1',5,{colors:['R']});
 assert.ok(execute(s,commands(s).find(c=>c.type==='cast_permanent'&&c.objectId==='hal')).ok);pass(s);pass(s);
 const hal=[...s.objects.values()].find(o=>o.cardId==='keldon-halberdier'&&o.zone==='battlefield');
 assert.ok(hal);assert.ok(!effectiveKeywords(hal,s).includes('haste'));
});

test('678 decyzja suspend: bot korzysta z legalnej oferty, a haste nie przeżywa zmiany strefy',()=>{
 const s=game();ready(s);const view=playerView(s,'p1');const bot=createHeuristicBot({seed:678});
 const selected=bot.chooseCommand(view);assert.equal(selected.type,'resolve_suspend_cast');assert.equal(selected.cast,true);
 assert.ok(execute(s,selected).ok);pass(s);pass(s);const hal=[...s.objects.values()].find(o=>o.cardId==='keldon-halberdier'&&o.zone==='battlefield');
 moveObjectDirectly(s,hal.id,'hand','returned'); assert.ok(!effectiveKeywords(s.objects.get('returned'),s).includes('haste'));
 addMana(s,'p1',5,{colors:['R']});s.turn=jumpToStep(s.turn,'main','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';
 assert.ok(execute(s,commands(s).find(c=>c.type==='cast_permanent'&&c.objectId==='returned')).ok);pass(s);pass(s);
 const again=[...s.objects.values()].find(o=>o.cardId==='keldon-halberdier'&&o.zone==='battlefield');assert.ok(!effectiveKeywords(again,s).includes('haste'));
});

test('678 suspend: tylko własna główna z pustym stosem i dostępnym {R}',()=>{
 const s=game();put(s,'hal','keldon-halberdier');addMana(s,'p1',1,{colors:['U']});
 assert.ok(!commands(s).some(c=>c.type==='suspend_card'&&c.objectId==='hal'));
 assert.equal(execute(s,{type:'suspend_card',playerId:'p1',objectId:'hal'}).ok,false);
 addMana(s,'p1',1,{colors:['R']});
 for(const [step,active,priority] of [['upkeep','p1','p1'],['main','p2','p1'],['end','p2','p1']]){
  s.turn=jumpToStep(s.turn,step,active);s.turn.activePlayerId=active;s.turn.priorityPlayerId=priority;
  assert.ok(!commands(s).some(c=>c.type==='suspend_card'&&c.objectId==='hal'),`${step}/${active}`);
  assert.equal(execute(s,{type:'suspend_card',playerId:'p1',objectId:'hal'}).ok,false);
 }
 s.turn=jumpToStep(s.turn,'main','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';put(s,'shock','shock','hand');
 assert.ok(execute(s,withTarget(commands(s), 'p2', (c) => c.type==='cast_spell' && c.objectId==='shock')).ok);
 assert.ok(!commands(s).some(c=>c.type==='suspend_card'&&c.objectId==='hal'));assert.equal(execute(s,{type:'suspend_card',playerId:'p1',objectId:'hal'}).ok,false);
});

test('678: rzucony po suspend stwór na stosie daje się skontrować',()=>{
 const s=game();ready(s);assert.ok(execute(s,commands(s).find(c=>c.type==='resolve_suspend_cast'&&c.cast)).ok);
 const stackId=s.zones.stack.at(-1);assert.equal(s.objects.get(stackId).cardId,'keldon-halberdier');
 put(s,'cancel','cancel','hand','p2');addMana(s,'p2',3,{colors:['U']});pass(s);
 const c=withTarget(commands(s,'p2'), stackId, (c) => c.type==='cast_spell' && c.objectId==='cancel');assert.ok(c);assert.ok(execute(s,c).ok);
 for(let i=0;i<10&&s.zones.stack.length;i++)pass(s);assert.equal(s.zones.stack.length,0);
 assert.ok([...s.objects.values()].some(o=>o.cardId==='keldon-halberdier'&&o.zone==='graveyard'));
 assert.ok(![...s.objects.values()].some(o=>o.cardId==='keldon-halberdier'&&o.zone==='battlefield'));
});

test('678: haste pozwala natychmiast zaatakować, first strike wygrywa blok 3/3',()=>{
 const s=game();ready(s);assert.ok(execute(s,commands(s).find(c=>c.type==='resolve_suspend_cast'&&c.cast)).ok);pass(s);pass(s);
 const hal=[...s.objects.values()].find(o=>o.cardId==='keldon-halberdier'&&o.zone==='battlefield');assert.ok(hal);put(s,'blocker','hill-giant','battlefield','p2');
 s.turn=jumpToStep(s.turn,'declare_attackers','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';
 const attack=commands(s).find(c=>c.type==='declare_attackers'&&c.attackerIds.includes(hal.id));assert.ok(attack,'haste pozwala na atak pomimo summoning sickness');assert.ok(execute(s,attack).ok);
 for(let i=0;i<8&&s.turn.step!=='declare_blockers';i++)pass(s);assert.equal(s.turn.step,'declare_blockers');
 const block=commands(s,'p2').find(c=>c.type==='declare_blockers'&&c.assignments?.[hal.id]?.includes('blocker'));assert.ok(block);assert.ok(execute(s,block).ok);
 for(let i=0;i<12&&s.turn.step==='combat_damage';i++){
  const v=commands(s,s.turn.priorityPlayerId);const action=v.find(c=>c.type==='resolve_combat')??v.find(c=>c.type==='pass_priority');assert.ok(action);assert.ok(execute(s,action).ok);
 }
 assert.equal(s.turn.step,'end_of_combat');assert.equal(s.objects.get(hal.id)?.zone,'battlefield');assert.equal(s.objects.get(hal.id)?.damage,0);
 assert.notEqual(s.objects.get('blocker')?.zone,'battlefield');
});
