// PMSSB-93 F4: legalna pozycja i porównanie wyniku bota ze wskazanym podziałem.
import assert from 'node:assert/strict';
import {stan,decyzja,opisStanu} from './pmssb92-batch75-sonda.mjs';
import {addMana} from '../src/engine/resources.js';
import {execute,playerView} from '../src/engine/game-state.js';
const s=stan({pole:[{id:'x',karta:'goblin-piker',gracz:'p2'},{id:'y',karta:'seven-dwarves',gracz:'p2'}],reka:[{id:'flames',karta:'flames-of-the-firebrand'}]});addMana(s,'p1',3,{colors:['R']});
const d=decyzja(s);const offers=d.view.legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='flames');
const alternative={type:'cast_spell',playerId:'p1',objectId:'flames',targets:[],damageDivision:[{id:'x',amount:1},{id:'y',amount:2}]};
function resolve(c){const state=structuredClone(s);assert.ok(execute(state,c).ok);for(let i=0;i<8&&state.zones.stack.length;i++)assert.ok(execute(state,{type:'pass_priority',playerId:state.turn.priorityPlayerId}).ok);assert.equal(state.zones.stack.length,0);return {x:state.objects.get('x')?.zone??'moved',y:state.objects.get('y')?.zone??'moved',life:state.players.map(p=>({id:p.id,life:p.life}))};}
console.log(JSON.stringify({context:opisStanu(s),offers,selected:d.cmd,score:d.score,trace:d.opcje,selectedOutcome:resolve(d.cmd),alternative,alternativeOffered:offers.some(c=>JSON.stringify(c.damageDivision)===JSON.stringify(alternative.damageDivision)),alternativeOutcome:resolve(alternative)},null,2));
