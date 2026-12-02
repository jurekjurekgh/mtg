// Gravpack: ofiara, wygnanie i kontra triggera; kontra to syntetyczny nośnik,
// nie karta dodana do kolekcji. Wszystkie akcje silnika przez ofertę/execute.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,run,pass,playerView,addMana} from './helpers/pmssb58.js';
import {addObject} from '../src/engine/game-state.js';import {gameObjectDataOf} from '../src/cards/materialize.js';
const carrier={id:'test-counter-trigger',name:'Kontra testowa',types:['Instant'],colors:['U'],manaCost:1,spell:{timing:'instant',targets:[{type:'ability_on_stack'}],effects:[{type:'counter_ability'}]}};
function setup(card,cost){const s=game({step:'main1',active:'p1'});put(s,'mono','gravpack-monoist','p1');put(s,'spell',card,'p1','hand');addMana(s,'p1',cost,{colors:['B']});return s;}
function finish(s){for(let i=0;i<20&&s.zones.stack.length;i++)pass(s);assert.equal(s.zones.stack.length,0);}
function robots(s){return [...s.objects.values()].filter(o=>o.cardId==='token_robot'&&o.zone==='battlefield');}
test('680: poświęcenie za Village Rites kładzie trigger nad czarem i tworzy tapniętego Robota',()=>{
 const s=setup('village-rites',1);const cast=playerView(s,'p1').legalCommands.find(c=>c.objectId==='spell'&&c.sacrificeTargetId==='mono');run(s,cast);const trigger=s.objects.get(s.zones.stack.at(-1));assert.ok(trigger.triggerEntry);assert.equal(trigger.cardId,'gravpack-monoist');assert.equal(robots(s).length,0);finish(s);const [robot]=robots(s);assert.ok(robot);assert.equal(robot.controllerId,'p1');assert.equal(robot.tapped,true);assert.equal(s.zones.hand.filter(id=>s.objects.get(id).ownerId==='p1').length,2);
});
test('680: wygnanie stwora nie jest śmiercią i nie tworzy Robota',()=>{
 const s=setup('merciless-repurposing',6);run(s,playerView(s,'p1').legalCommands.find(c=>c.objectId==='spell'&&c.targets?.includes('mono')));finish(s);assert.ok([...s.objects.values()].some(o=>o.cardId==='gravpack-monoist'&&o.zone==='exile'));assert.equal(robots(s).length,0);
});
test('680: syntetyczna kontra zdolności może skontrować rzeczywisty dies-trigger',()=>{
 const s=setup('village-rites',1);addObject(s,{id:'counter',instanceId:'i-counter',cardId:carrier.id,controllerId:'p2',ownerId:'p2',zone:'hand',...gameObjectDataOf(carrier),types:carrier.types,subtypes:[]});addMana(s,'p2',1,{colors:['U']});run(s,playerView(s,'p1').legalCommands.find(c=>c.objectId==='spell'&&c.sacrificeTargetId==='mono'));const triggerId=s.zones.stack.at(-1);assert.ok(s.objects.get(triggerId)?.triggerEntry);pass(s);const counter=playerView(s,'p2').legalCommands.find(c=>c.objectId==='counter'&&c.targets?.includes(triggerId));run(s,counter);finish(s);assert.equal(robots(s).length,0);assert.ok([...s.objects.values()].some(o=>o.cardId==='gravpack-monoist'&&o.zone==='graveyard'));assert.equal(s.zones.hand.filter(id=>s.objects.get(id).ownerId==='p1').length,2);
});
