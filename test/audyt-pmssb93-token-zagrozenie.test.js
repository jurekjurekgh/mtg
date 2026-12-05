import {legalSpellCasts} from '../src/engine/spells.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stan, decyzja } from '../tools/pmssb92-batch75-sonda.mjs';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, execute, playerView } from '../src/engine/game-state.js';
import { addMana } from '../src/engine/resources.js';
import { effectivePower, effectiveToughness } from '../src/engine/permanents.js';
const registry=createCardRegistry();
function scene({step='end',active='p2',controller='p2',counters=2,indestructible=false}={}){
 const s=stan({krok:step,aktywny:active,priorytet:'p1',reka:[{id:'spell',karta:'pinecone-strike'}]});
 const def=registry.get('token_robot');addObject(s,{id:'robot',instanceId:'i-robot',cardId:'token_robot',ownerId:controller,controllerId:controller,zone:'battlefield',...gameObjectDataOf(def),types:def.types,subtypes:def.subtypes,keywords:def.keywords});
 s.objects.set('robot',Object.freeze({...s.objects.get('robot'),isToken:true,counters:{'+1/+1':counters},keywords:indestructible?['indestructible']:[]}));addMana(s,'p1',2,{colors:['R']});
 assert.equal(effectivePower(s.objects.get('robot'),s),2+counters);assert.equal(effectiveToughness(s.objects.get('robot'),s),2+counters);
 return s;
}
function choose(s,params){const v=playerView(s,'p1'), d=decyzja(s,'p1',params);assert.ok(!d.cmd.targetChoice&&(v.legalCommands.some(c=>JSON.stringify(c)===JSON.stringify(d.cmd))||v.legalCommands.some(c=>c.targetChoice&&c.type===d.cmd.type&&c.objectId===d.cmd.objectId)),'komenda z oferty albo zbudowana z jej ziarna');assert.equal(execute(structuredClone(s),d.cmd).ok,true);return d;}
test('PMSSB93/F1: w końcu tury rywala usuwamy duży token, nie marnujemy obrażeń',()=>{
 const s=scene();const d=choose(s);assert.equal(d.cmd.type,'cast_spell');assert.equal(d.cmd.modeIndex,1);assert.deepEqual(d.cmd.targets,['robot']);assert.ok(execute(s,d.cmd).ok);
 for(let i=0;i<4&&s.zones.stack.length;i++)assert.ok(execute(s,{type:'pass_priority',playerId:s.turn.priorityPlayerId}).ok);
 assert.ok(!s.objects.get('robot')||s.objects.get('robot').zone!=='battlefield');
});
test('PMSSB93/F1: mały token 2/2 lepiej zdjąć samymi obrażeniami; własnego nie niszczymy',()=>{
 let d=choose(scene({counters:0}));assert.equal(d.cmd.type,'cast_spell');assert.equal(d.cmd.modeIndex,0);
 d=choose(scene({controller:'p1'}));assert.notEqual(d.cmd.type,'cast_spell');
});
test('PMSSB93/F1: w głównej 1 i przy indestructible nie spalamy czaru',()=>{
 assert.equal(choose(scene({step:'main1',active:'p1'})).cmd.type,'pass_priority');
 assert.equal(choose(scene({indestructible:true})).cmd.type,'pass_priority');
});
test('PMSSB93/F1: wyłączenie nowego wymiaru przywraca starą decyzję',()=>{
 assert.equal(choose(scene(),{removalTokenThreatCostMultiplier:0}).cmd.type,'pass_priority');
});
test('PMSSB93/F1: koszt ma znaczenie — duży token nie usprawiedliwia dowolnie drogiego removal',()=>{
 const s=scene();const card=s.objects.get('spell');s.objects.set('spell',Object.freeze({...card,manaCost:5}));addMana(s,'p1',3,{colors:['R']});
 assert.equal(choose(s).cmd.type,'pass_priority');
});
