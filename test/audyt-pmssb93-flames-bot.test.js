import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stan,decyzja} from '../tools/pmssb92-batch75-sonda.mjs';
import {addMana} from '../src/engine/resources.js';
import {execute,playerView} from '../src/engine/game-state.js';
function scene(){const s=stan({pole:[{id:'x',karta:'goblin-piker',gracz:'p2'},{id:'y',karta:'seven-dwarves',gracz:'p2'}],reka:[{id:'flames',karta:'flames-of-the-firebrand'}]});addMana(s,'p1',3,{colors:['R']});return s;}
test('PMSSB93/F4: bot może zabić stwory o wytrzymałości 1 i 2 podziałem 1+2, nie tylko jeden cel',()=>{
 const s=scene();const d=decyzja(s);assert.equal(d.cmd.type,'cast_spell',JSON.stringify(d.opcje));assert.deepEqual(Object.fromEntries(d.cmd.damageDivision.map(x=>[x.id,x.amount])),{x:1,y:2});assert.ok(execute(s,d.cmd).ok);
 for(let i=0;i<8&&s.zones.stack.length;i++)assert.ok(execute(s,{type:'pass_priority',playerId:s.turn.priorityPlayerId}).ok);assert.equal(s.zones.stack.length,0);assert.notEqual(s.objects.get('x')?.zone,'battlefield');assert.notEqual(s.objects.get('y')?.zone,'battlefield');
});
test('PMSSB93/F4: oferty czaru bez many nie istnieją',()=>{const s=scene();s.players[0].manaPool={};assert.ok(!playerView(s,'p1').legalCommands.some(c=>c.type==='cast_spell'&&c.objectId==='flames'));});
test('PMSSB93/F4: każde ziarno wykonuje się na klonie i nie duplikuje podziału',()=>{
 const s=scene();const offers=playerView(s,'p1').legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='flames');const seen=new Set();
 for(const c of offers){const key=c.damageDivision.map(d=>`${d.id}:${d.amount}`).sort().join('|');assert.ok(!seen.has(key),key);seen.add(key);assert.ok(execute(structuredClone(s),c).ok,JSON.stringify(c));}
});
test('PMSSB93/F4: liczba ziaren rośnie liniowo, bez enumeracji wszystkich par',async()=>{
 const {dividedDamageDivisions}=await import('../src/engine/spells.js');
 const count=n=>{const s=stan({pole:Array.from({length:n},(_,i)=>({id:`f${i}`,karta:'goblin-piker',gracz:'p2'})),reka:[{id:'flames',karta:'flames-of-the-firebrand'}]});return dividedDamageDivisions(s,'p1',s.objects.get('flames')).length;};
 const a=count(30),b=count(60);assert.ok(b<=2*a+8,`${a} → ${b}`);assert.ok(b<=6*(60+2),`${b}`);
});
