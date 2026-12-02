// PMSSB-93 F5: syntetyczne kopie Seven (singleton talii pozostaje bez zmian).
import assert from 'node:assert/strict';
import {stan,decyzja,opisStanu} from './pmssb92-batch75-sonda.mjs';
import {addMana} from '../src/engine/resources.js';
import {execute} from '../src/engine/game-state.js';
import {effectivePower,effectiveToughness} from '../src/engine/permanents.js';
function scene(n){const s=stan({pole:Array.from({length:n},(_,i)=>({id:`friend${i}`,karta:'seven-dwarves'})),reka:[{id:'dwarf',karta:'seven-dwarves'},{id:'other',karta:'garruks-companion'}]});addMana(s,'p1',2,{colors:['R','G']});return s;}
function result(s,cmd){const state=structuredClone(s);assert.ok(execute(state,cmd).ok);for(let i=0;i<8&&state.zones.stack.length;i++)assert.ok(execute(state,{type:'pass_priority',playerId:state.turn.priorityPlayerId}).ok);assert.equal(state.zones.stack.length,0);return [...state.objects.values()].filter(o=>o.zone==='battlefield'&&o.kind==='creature'&&o.controllerId==='p1').map(o=>({card:o.cardId,power:effectivePower(o,state),toughness:effectiveToughness(o,state)}));}
const out=[];for(const n of [0,2]){const s=scene(n),d=decyzja(s),casts=d.view.legalCommands.filter(c=>c.type==='cast_permanent');const dwarf=casts.find(c=>c.objectId==='dwarf');const other=casts.find(c=>c.objectId==='other');assert.ok(dwarf&&other);out.push({n,context:opisStanu(s),offers:casts,selected:d.cmd,score:d.score,options:d.opcje,selectedOutcome:result(s,d.cmd),dwarfOutcome:result(s,dwarf),otherOutcome:result(s,other)});}
console.log(JSON.stringify({scope:'syntetyczne kopie; singleton decku niezmieniony',scenes:out},null,2));
