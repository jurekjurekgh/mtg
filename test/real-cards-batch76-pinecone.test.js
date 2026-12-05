import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { moveObjectDirectly } from '../src/engine/objects.js';
import { chooseOneOrBothPlanOf, commandForChooseOneOrBoth } from '../src/table/multi-target.js';
import { withTarget } from './helpers/target-offer.js';
const registry=createCardRegistry();
function put(s,id,cardId,zone='battlefield',player='p1') {const [d]=createCardDeck({cardIds:[cardId],ownerId:player,registry});const {id:_id,instanceId:_i,cardId:_c,ownerId:_o,controllerId:_p,zone:_z,objectId:_obj,...rest}=d;addObject(s,{id,instanceId:`i-${id}`,cardId,ownerId:player,controllerId:player,zone,...rest});}
function token(s,id,creature=false){addObject(s,{id,instanceId:`i-${id}`,cardId:'token_robot',ownerId:'p2',controllerId:'p2',zone:'battlefield',kind:creature?'creature':'artifact',types:creature?['Artifact','Creature']:['Artifact'],power:creature?2:null,toughness:creature?2:null,abilities:[],keywords:[],subtypes:[]});s.objects.set(id,Object.freeze({...s.objects.get(id),isToken:true}));}
function game(){const s=createGameState({seed:684,players:[{id:'p1'},{id:'p2'}]});s.turn=jumpToStep(s.turn,'main','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';for(let i=0;i<8;i++)put(s,`l${i}`,'basic-forest','library');put(s,'pine','pinecone-strike','hand');addMana(s,'p1',2,{colors:['R']});return s;}
const offers=s=>playerView(s,'p1').legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='pine');
function resolve(s){for(let i=0;i<10&&s.zones.stack.length;i++)assert.ok(execute(s,{type:'pass_priority',playerId:s.turn.priorityPlayerId}).ok);}
test('684 Pinecone: oba, pojedyncze tryby, tylko token-artefakt i ten sam cel w obu trybach',()=>{
 const s=game();put(s,'c','goblin-piker','battlefield','p2');put(s,'artifact','jeskai-banner','battlefield','p2');token(s,'treasure');token(s,'robot',true);
 const os=offers(s);assert.ok(Boolean(withTarget(os, 'c', (c) => c.modeIndex===0, 0)));assert.ok(Boolean(withTarget(os, 'treasure', (c) => c.modeIndex===1, 0)));
 const same=commandForChooseOneOrBoth(chooseOneOrBothPlanOf(os),['robot','robot']);assert.ok(same,'CR 601.2c: dwa wystąpienia target');assert.equal(execute(structuredClone(s),same).ok,true);
 assert.ok(!Boolean(withTarget(os, 'artifact', (c) => c.modeIndex===1)),'nietokenowy artefakt jest nielegalny');
 assert.equal(execute(s,{type:'cast_spell',playerId:'p1',objectId:'pine',modeIndex:1,targets:['artifact']}).ok,false);
});
test('684 Pinecone: oba tryby, utrata pierwszego celu nie odwraca indeksu drugiego',()=>{
 const s=game();put(s,'c','goblin-piker','battlefield','p2');token(s,'treasure');
 const cast=offers(s).find(c=>c.modeIndex===2&&c.targets[0]==='c'&&c.targets[1]==='treasure');assert.ok(cast);assert.ok(execute(s,cast).ok);
 moveObjectDirectly(s,'c','exile','ex-c');resolve(s);assert.ok(!s.objects.has('treasure')||s.objects.get('treasure').zone!=='battlefield');
});
test('684 Pinecone: utrata drugiego celu nie znosi obrażeń, śmierć celu prowadzi do exile',()=>{
 const s=game();put(s,'c','goblin-piker','battlefield','p2');token(s,'treasure');
 const cast=offers(s).find(c=>c.modeIndex===2&&c.targets[0]==='c'&&c.targets[1]==='treasure');assert.ok(execute(s,cast).ok);
 moveObjectDirectly(s,'treasure','exile','ex-treasure');resolve(s);
 assert.ok([...s.objects.values()].some(o=>o.cardId==='goblin-piker'&&o.zone==='exile'));assert.ok(![...s.objects.values()].some(o=>o.cardId==='goblin-piker'&&o.zone==='graveyard'));
});
test('684 Pinecone: UI potrafi wskazać każdą z niezależnych pozycji i oba tryby',()=>{
 const s=game();put(s,'c','goblin-piker','battlefield','p2');token(s,'treasure');const os=offers(s);const plan=chooseOneOrBothPlanOf(os);assert.ok(plan);
 assert.deepEqual(commandForChooseOneOrBoth(plan,['c','treasure'])?.targets,['c','treasure']);
 assert.equal(commandForChooseOneOrBoth(plan,['c',null])?.modeIndex,0);assert.equal(commandForChooseOneOrBoth(plan,[null,'treasure'])?.modeIndex,1);
 assert.equal(commandForChooseOneOrBoth(plan,[null,null]),null);
});
test('684 Pinecone: jeden artifact creature token może być wybrany w obu slotach i wykonany',()=>{
 const s=game();token(s,'robot',true);const os=offers(s);const plan=chooseOneOrBothPlanOf(os,s.objects.get('pine').spell);assert.ok(plan);
 const cast=commandForChooseOneOrBoth(plan,['robot','robot']);assert.ok(cast);assert.ok(execute(s,cast).ok);resolve(s);
 assert.ok(!s.objects.get('robot')||s.objects.get('robot').zone!=='battlefield');
});
test('684 Pinecone: oba cele nielegalne — czar nie rozstrzyga się',()=>{
 const s=game();put(s,'c','goblin-piker','battlefield','p2');token(s,'treasure');const cast=offers(s).find(c=>c.modeIndex===2&&c.targets[0]==='c'&&c.targets[1]==='treasure');assert.ok(execute(s,cast).ok);
 moveObjectDirectly(s,'c','exile','ex-c');moveObjectDirectly(s,'treasure','exile','ex-t');resolve(s);
 assert.ok(s.events.some(e=>e.type==='spell_resolved'&&e.fizzled&&e.cardId==='pinecone-strike'));
});
test('684 Pinecone: ocalała ofiara ginie później w tej samej turze do exile, bez triggera dies',()=>{
 const s=game();put(s,'c','gravpack-monoist','battlefield','p2');s.objects.set('c',Object.freeze({...s.objects.get('c'),toughness:4}));
 const cast=withTarget(offers(s), 'c', (c) => c.modeIndex===0, 0);assert.ok(execute(s,cast).ok);resolve(s);assert.equal(s.objects.get('c')?.damage,3);
 put(s,'shock','shock','hand');addMana(s,'p1',1,{colors:['R']});const shock=withTarget(playerView(s,'p1').legalCommands, 'c', (c) => c.type==='cast_spell' && c.objectId==='shock', 0);assert.ok(shock);assert.ok(execute(s,shock).ok);resolve(s);
 assert.ok([...s.objects.values()].some(o=>o.cardId==='gravpack-monoist'&&o.zone==='exile'));assert.ok(![...s.objects.values()].some(o=>o.cardId==='token_robot'&&o.zone==='battlefield'));
});
test('684 Pinecone: znacznik wygnania wygasa podczas rzeczywistego cleanupu',()=>{
 const s=game();put(s,'c','goblin-piker','battlefield','p2');s.objects.set('c',Object.freeze({...s.objects.get('c'),toughness:4}));
 assert.ok(execute(s,withTarget(offers(s), 'c', (c) => c.modeIndex===0, 0)).ok);resolve(s);assert.ok(s.exileIfDiesThisTurn.some(e=>e.id==='c'));
 s.turn=jumpToStep(s.turn,'end','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';
 for(let i=0;i<4&&s.exileIfDiesThisTurn.length;i++)assert.ok(execute(s,{type:'pass_priority',playerId:s.turn.priorityPlayerId}).ok);
 assert.equal(s.exileIfDiesThisTurn.length,0);assert.equal(s.objects.get('c').damage,0);
 s.turn=jumpToStep(s.turn,'main','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';put(s,'shock','shock','hand');addMana(s,'p1',1,{colors:['R']});
 // Dwa kolejne Shocki są zbędne: ponownie oznaczamy śmiertelne obrażenia i uruchamiamy SBA na realnym stanie.
 s.objects.set('c',Object.freeze({...s.objects.get('c'),damage:3}));const shock=withTarget(playerView(s,'p1').legalCommands, 'c', (c) => c.type==='cast_spell' && c.objectId==='shock', 0);assert.ok(execute(s,shock).ok);resolve(s);
 assert.ok([...s.objects.values()].some(o=>o.cardId==='goblin-piker'&&o.zone==='graveyard'));
});
test('684 Pinecone: indestructible artifact token nie ulega zniszczeniu',()=>{
 const s=game();token(s,'treasure');s.objects.set('treasure',Object.freeze({...s.objects.get('treasure'),keywords:['indestructible']}));
 assert.ok(execute(s,withTarget(offers(s), 'treasure', (c) => c.modeIndex===1, 0)).ok);resolve(s);assert.equal(s.objects.get('treasure')?.zone,'battlefield');
});
test('684 Pinecone: zapobieżenie obrażeniom nie znosi zastąpienia śmierci w tej turze',()=>{
 const s=game();put(s,'c','goblin-piker','battlefield','p2');s.damageShields=[{targetId:'c',remaining:3}];
 assert.ok(execute(s,withTarget(offers(s), 'c', (c) => c.modeIndex===0, 0)).ok);resolve(s);
 assert.equal(s.objects.get('c').damage,0);assert.ok(s.exileIfDiesThisTurn.some(e=>e.id==='c'));
 put(s,'shock','shock','hand');addMana(s,'p1',1,{colors:['R']});const shock=withTarget(playerView(s,'p1').legalCommands, 'c', (c) => c.type==='cast_spell' && c.objectId==='shock', 0);assert.ok(shock);assert.ok(execute(s,shock).ok);resolve(s);
 assert.ok([...s.objects.values()].some(o=>o.cardId==='goblin-piker'&&o.zone==='exile'));
});
