import {test} from 'node:test';import assert from 'node:assert/strict';
import {stan,decyzja} from '../tools/pmssb92-batch75-sonda.mjs';import {addMana} from '../src/engine/resources.js';import {execute} from '../src/engine/game-state.js';import {effectivePower} from '../src/engine/permanents.js';
function scene(n=0){const s=stan({pole:Array.from({length:n},(_,i)=>({id:`d${i}`,karta:'seven-dwarves'})),reka:[{id:'dwarf',karta:'seven-dwarves'},{id:'other',karta:'garruks-companion'}]});addMana(s,'p1',2,{colors:['R','G']});return s;}
test('PMSSB93/F5: dwie własne kopie premiują trzecią ponad konkurencyjne ciało',()=>{
 const s=scene(2),d=decyzja(s);assert.equal(d.cmd.objectId,'dwarf',JSON.stringify(d.opcje));assert.ok(execute(s,d.cmd).ok);for(let i=0;i<8&&s.zones.stack.length;i++)assert.ok(execute(s,{type:'pass_priority',playerId:s.turn.priorityPlayerId}).ok);const dwarves=[...s.objects.values()].filter(o=>o.zone==='battlefield'&&o.cardId==='seven-dwarves');assert.equal(dwarves.length,3);assert.deepEqual(dwarves.map(o=>effectivePower(o,s)),[4,4,4]);
});
test('PMSSB93/F5: bez kopii oraz przy pokrętle ×0 wygrywa 3/2 trample',()=>{
 assert.equal(decyzja(scene()).cmd.objectId,'other');assert.equal(decyzja(scene(2),'p1',{namedCreatureEntryWeight:0}).cmd.objectId,'other');
});
test('PMSSB93/F5: wrogie lub zakryte stwory nie liczą się jako własne nazwane kopie',()=>{
 const s=scene(2);let a=s.objects.get('d0'),b=s.objects.get('d1');s.objects.set('d0',Object.freeze({...a,controllerId:'p2'}));s.objects.set('d1',Object.freeze({...b,faceDown:true}));assert.equal(decyzja(s).cmd.objectId,'other');
});
test('PMSSB93/F5: pozbawione zdolności kopie nadal liczą nazwę, ale nie dostają premii za ich nieistniejący pump',()=>{
 const s=scene(2),normal=decyzja(s),score=d=>d.opcje.find(x=>x.cmd==='cast_permanent(dwarf)').score;
 for(const id of ['d0','d1'])s.objects.set(id,Object.freeze({...s.objects.get(id),abilitiesStripped:true}));
 const stripped=decyzja(s);assert.ok(score(normal)-score(stripped)>2.6 && score(normal)-score(stripped)<2.8);assert.ok(score(stripped)>score(decyzja(scene())));
});
test('PMSSB93/F5: jawne kopie liczą bieżącą nazwę, a nie fizyczny cardId',()=>{
 const s=scene(2);const o=s.objects.get('d0');s.objects.set('d0',Object.freeze({...o,cardId:'garruks-companion',copiedFromCardId:'seven-dwarves',copyNumber:1,name:'Seven Dwarves'}));assert.equal(decyzja(s).cmd.objectId,'dwarf');
});
