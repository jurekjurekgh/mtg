import {legalSpellCasts} from '../src/engine/spells.js';
// F6: osobne wartościowe cele bez drugiego kosztu karty. Mana w puli.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,addMana,decide,run,playerView} from './helpers/pmssb58.js';
import {addObject,execute} from '../src/engine/game-state.js';
import { traceOptions } from './helpers/trace-options.js';
function scene({robotOwner='p2',robotKeywords=[],robotCounters=0,victim='goblin-piker',shield=0,step='end',active='p2'}={}){
 const s=game({step,active,priority:'p1'});put(s,'pine','pinecone-strike','p1','hand');if(victim)put(s,'victim',victim,'p2');
 addObject(s,{id:'robot',instanceId:'i-robot',cardId:'token_robot',ownerId:robotOwner,controllerId:robotOwner,zone:'battlefield',kind:'creature',types:['Artifact','Creature'],power:2,toughness:2,abilities:[],keywords:robotKeywords,subtypes:[]});
 s.objects.set('robot',Object.freeze({...s.objects.get('robot'),isToken:true,counters:{'+1/+1':robotCounters}}));if(shield)s.damageShields=[{targetId:'victim',remaining:shield}];addMana(s,'p1',2,{colors:['R']});return s;
}
function choice(s,params){const d=decide(s,{params});assert.ok(!d.cmd.targetChoice,'bot oddaje komendę zbudowaną (bez deskryptora)');assert.ok(legalSpellCasts(s,'p1').some(c=>c.objectId===d.cmd.objectId&&(c.modeIndex??null)===(d.cmd.modeIndex??null)),'tryb ma ofertę');assert.equal(execute(structuredClone(s),d.cmd).ok,true);return d.cmd;}
function settle(s){for(let i=0;i<8&&s.zones.stack.length;i++)run(s,playerView(s,s.turn.priorityPlayerId).legalCommands.find(c=>c.type==='pass_priority'));assert.equal(s.zones.stack.length,0);}
test('F6: dwa różne stworzenia usuwane jedną kartą',()=>{
 for(const args of [{},{step:'main1',active:'p1'}]){const s=scene(args),c=choice(s);assert.equal(c.modeIndex,2);assert.deepEqual(c.targets,['victim','robot']);run(s,c);settle(s);assert.notEqual(s.objects.get('victim')?.zone,'battlefield');assert.notEqual(s.objects.get('robot')?.zone,'battlefield');}
});
test('F6: tylko mały token, własny token i indestructible nie uzasadniają drugiego trybu',()=>{
 for(const args of [{victim:null},{robotOwner:'p1'},{robotKeywords:['indestructible']}]){const c=choice(scene(args));assert.notEqual(c.modeIndex,2,JSON.stringify(args));}
});
test('F6: bez śmiertelnych obrażeń w drugim slocie wyjątek nie działa',()=>{
 const a=choice(scene({victim:'hill-giant',shield:1}));assert.notEqual(a.modeIndex,2);
});
test('F6: ×0 odtwarza stary wybór',()=>{
 const c=choice(scene(),{modalIndependentRemovalWeight:0});assert.equal(c.modeIndex,0);assert.deepEqual(c.targets,['victim']);
});
test('F6: tarcze, ward i ten sam cel nie uruchamiają wyjątku (score równy ×0)',()=>{
 const cases=[
  s=>{s.damageShields=[{targetId:'victim',remaining:3}];},
  s=>{s.objects.set('victim',Object.freeze({...s.objects.get('victim'),counters:{shield:1}}));},
  s=>{s.objects.set('robot',Object.freeze({...s.objects.get('robot'),counters:{shield:1}}));},
  s=>{s.objects.set('robot',Object.freeze({...s.objects.get('robot'),ward:2,keywords:['ward']}));},
 ];
 for(const [index,mutate] of cases.entries()){const s=scene();mutate(s);const a=decide(s),b=decide(s,{params:{modalIndependentRemovalWeight:0}});assert.deepEqual(traceOptions(a.entry),traceOptions(b.entry),`case ${index}`);}
 const s=scene({victim:null});const a=decide(s),b=decide(s,{params:{modalIndependentRemovalWeight:0}});assert.deepEqual(traceOptions(a.entry),traceOptions(b.entry));
});
test('F6: częściowa tarcza odbierająca lethal także wyłącza wyjątek',()=>{
 const s=scene({victim:'hill-giant',shield:1});const a=decide(s),b=decide(s,{params:{modalIndependentRemovalWeight:0}});assert.deepEqual(traceOptions(a.entry),traceOptions(b.entry));
});
