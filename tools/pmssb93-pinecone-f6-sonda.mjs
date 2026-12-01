// PMSSB-93/F6: osobne dwie ofiary i legalny oba-mody; syntetyczna pula many.
import assert from 'node:assert/strict';
import {game,put,addMana,decide,run,playerView} from '../test/helpers/pmssb58.js';
import {addObject} from '../src/engine/game-state.js';
function scene({counters=0,creature=true,active='p2',step='end'}={}){
 const s=game({active,step,priority:'p1'});put(s,'pine','pinecone-strike','p1','hand');
 if(creature)put(s,'victim','goblin-piker','p2');
 addObject(s,{id:'robot',instanceId:'i-robot',cardId:'token_robot',ownerId:'p2',controllerId:'p2',zone:'battlefield',kind:'creature',types:['Artifact','Creature'],power:2,toughness:2,abilities:[],keywords:[],subtypes:[]});
 s.objects.set('robot',Object.freeze({...s.objects.get('robot'),isToken:true,counters:{'+1/+1':counters}}));addMana(s,'p1',2,{colors:['R']});return s;
}
function outcome(s,cmd){const c=structuredClone(s);run(c,cmd);for(let i=0;i<8&&c.zones.stack.length;i++){const v=playerView(c,c.turn.priorityPlayerId);run(c,v.legalCommands.find(o=>o.type==='pass_priority'));}assert.equal(c.zones.stack.length,0);
 return {robotOnBattlefield:c.objects.get('robot')?.zone==='battlefield',pikerOnBattlefield:c.objects.get('victim')?.zone==='battlefield',pikerExiled:[...c.objects.values()].some(o=>o.cardId==='goblin-piker'&&o.zone==='exile')};}
const cases=[{name:'two-enemies-2-2',args:{}},{name:'two-enemies-4-4',args:{counters:2}},{name:'only-robot-2-2',args:{creature:false}},{name:'main1-2-2',args:{active:'p1',step:'main1'}}];
const scenes=cases.map(({name,args})=>{const s=scene(args),d=decide(s),offers=d.view.legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='pine');assert.ok(d.view.legalCommands.some(c=>JSON.stringify(c)===JSON.stringify(d.cmd)));
 const both=offers.find(c=>c.modeIndex===2&&c.targets[0]==='victim'&&c.targets[1]==='robot');return {name,resources:'2 many w puli, {R} dostępne',turn:{active:s.turn.activePlayerId,step:s.turn.step,priority:s.turn.priorityPlayerId},board:args.creature===false?'Robot 2/2':'Goblin Piker 2/1 i Robot '+(args.counters===2?'4/4':'2/2'),offers,selected:d.cmd,scores:d.entry.options,selectedOutcome:d.cmd.type==='cast_spell'?outcome(s,d.cmd):null,bothOutcome:both?outcome(s,both):null};});
console.log(JSON.stringify({scope:'syntetyczna pula many; przeciwnik pasuje przy rozstrzyganiu; brak prognozy odpowiedzi',scenes},null,2));
