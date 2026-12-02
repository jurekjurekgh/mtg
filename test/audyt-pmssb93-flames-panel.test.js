// PMSSB93/F7: Flames bez targets[] ma cele w damageDivision; grupowanie
// MUSI doprowadzić do kreatora, a nie tylko testować jego sam renderer.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,addMana,playerView,registry} from './helpers/pmssb58.js';
import {buildActionEntries,choiceGroupTitle,choiceRequestGroupKey} from '../src/table/render.js';
function scene(){const s=game({step:'main1',active:'p1'});put(s,'flames','flames-of-the-firebrand','p1','hand');put(s,'x','goblin-piker','p2');put(s,'y','fugitive-wizard','p2');put(s,'z','goblin-piker','p2');addMana(s,'p1',3,{colors:['R']});return s;}
test('F7: prawdziwe oferty Flames w jednej grupie z nazwą i ceną, nie osobne przyciski',()=>{
 const s=scene(),v=playerView(s,'p1');const offers=v.legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='flames');assert.equal(offers.length,1);assert.equal(offers[0].divisionChoice.candidateIds.length,5);assert.ok(offers.every(c=>c.targets.length===0&&c.damageDivision.length));
 const session={state:s,nameOf:cid=>registry.get(cid)?.name??cid,cardDetails:cid=>registry.get(cid)};
 const entries=buildActionEntries(v.legalCommands,session,v).filter(e=>(e.first??e.command)?.objectId==='flames');assert.equal(entries.length,1);assert.ok(entries[0].request);assert.equal(entries[0].request.options.length,offers.length);
 assert.match(choiceGroupTitle(entries[0].request,session,v),/Flames of the Firebrand/);assert.match(choiceGroupTitle(entries[0].request,session,v),/koszt/);
});
test('F7: koszt kickera/buyback pozostaje rozdzielony; zwykły bezcelowy rzut nie jest mylony z podziałem',()=>{
 const cmd={type:'cast_spell',objectId:'f',targets:[],damageDivision:[{id:'p2',amount:3}]};assert.ok(choiceRequestGroupKey(cmd));assert.notEqual(choiceRequestGroupKey(cmd),choiceRequestGroupKey({...cmd,kicked:true}));assert.notEqual(choiceRequestGroupKey(cmd),choiceRequestGroupKey({...cmd,buyback:true}));assert.equal(choiceRequestGroupKey({type:'cast_spell',objectId:'f',targets:[]}),null);
});
