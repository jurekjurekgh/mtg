import test from 'node:test';
import assert from 'node:assert/strict';
import {game,put,addMana,playerView,execute,run,decide,pass} from './helpers/pmssb58.js';
import {legalSpellCasts,legalModeCasts} from '../src/engine/spells.js';
import {buildActionEntries} from '../src/table/render.js';
import {chooseOneOrBothPlanOf,commandForChooseOneOrBoth} from '../src/table/multi-target.js';
import { traceOptions } from './helpers/trace-options.js';
function scene(n=3){
 const s=game({step:'end',active:'p2',priority:'p1'});put(s,'pine','pinecone-strike','p1','hand');
 for(let i=0;i<n;i++)put(s,'r'+i,'token_robot','p2','battlefield',{isToken:true});
 addMana(s,'p1',2,{colors:['R']});return s;
}
const casts=s=>playerView(s,'p1').legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='pine');
// Wzorcowa pełna lista (oracle) budowana w teście — silnik od decyzji
// właściciela 2026-12-04 nie wylicza już par ról (także bez trybu kompaktowego).
const full=s=>{const objs=s.zones.battlefield.map(id=>s.objects.get(id)).filter(o=>o&&!(o.keywords??[]).some(k=>k==='hexproof'||k==='protection'));
 const cre=objs.filter(o=>o.kind==='creature'||(o.types??[]).includes('Creature')).map(o=>o.id);
 const tok=objs.filter(o=>o.isToken&&(o.types??[]).includes('Artifact')).map(o=>o.id);
 const c=(modeIndex,targets)=>({type:'cast_spell',playerId:'p1',objectId:'pine',targets,modeIndex});
 return [...cre.map(a=>c(0,[a])),...tok.map(b=>c(1,[b])),...cre.flatMap(a=>tok.map(b=>c(2,[a,b])))];};
test('Pinecone PlayerView:3 ziarna zamiast N+N+N², pełne role i prywatność',()=>{
 for(const n of [3,10,50]){
  const s=scene(n),os=casts(s);assert.equal(os.length,3);
  assert.deepEqual(os.map(c=>c.targetChoice.slots.map(ids=>ids.length)),[[n],[n],[n,n]]);
  assert.deepEqual(os.map(c=>c.targetChoice.roleIndices),[[0],[1],[0,1]]);
  for(const c of os)run(structuredClone(s),c);
  assert.ok(!playerView(s,'p2').legalCommands.some(c=>c.objectId==='pine'));
  os[0].targetChoice.slots[0].push('not-a-real-id');assert.ok(!casts(s)[0].targetChoice.slots[0].includes('not-a-real-id'));
 }
});
test('kreator składa nieoferowaną parę i ten sam obiekt w obu rolach, bez mapy iloczynu',()=>{
 const s=scene(4),os=casts(s),p=chooseOneOrBothPlanOf(os,s.objects.get('pine').spell);assert.ok(p);
 assert.equal(p.bySelection?.size??0,0,'brak materializacji N² w UI');
 for(const ids of [['r3','r2'],['r3','r3'],['r3',null],[null,'r3']]){
  const c=commandForChooseOneOrBoth(p,ids);assert.ok(c);assert.ok(!c.targetChoice);
  assert.ok(!os.some(o=>o.modeIndex===c.modeIndex&&JSON.stringify(o.targets)===JSON.stringify(c.targets)));
  run(structuredClone(s),c);
 }
 assert.equal(commandForChooseOneOrBoth(p,[null,null]),null);
 assert.equal(commandForChooseOneOrBoth(p,['unknown','r2']),null);
 assert.equal(commandForChooseOneOrBoth(p,['r0','r1','r2']),null);
});
test('jedna legalna rola także ma pełny kreator, nie auto-rzut pierwszego celu',()=>{
 const s=scene(0);put(s,'a','fugitive-wizard','p2');put(s,'b','goblin-piker','p2');
 const os=casts(s);assert.equal(os.length,1);
 const e=buildActionEntries(os,{},playerView(s,'p1'))[0];assert.ok(e.request);
 const p=chooseOneOrBothPlanOf(e.request.options,s.objects.get('pine').spell);assert.ok(p);
 const c=commandForChooseOneOrBoth(p,['b',null]);assert.ok(c);run(s,c);
 const t=scene(0);put(t,'food','token_food','p2','battlefield',{isToken:true});
 const onlyArtifact=chooseOneOrBothPlanOf(casts(t),t.objects.get('pine').spell);assert.ok(onlyArtifact);
 assert.equal(commandForChooseOneOrBoth(onlyArtifact,['food',null]),null);
 run(t,commandForChooseOneOrBoth(onlyArtifact,[null,'food']));
});
// 2026-12-04 (decyzja właściciela): bot nie wylicza par ról — buduje wybór.
// Kryterium: ten sam wybór i wynik co pełny oracle, przy mniejszej liście opcji.
test('heurystyka buduje ten sam wybór i wynik co pełny oracle (bez listy par), wykonuje multikill',()=>{
 const s=scene(3);put(s,'victim','goblin-piker','p2');
 const v=playerView(s,'p1'),os=full(s),old={...v,legalCommands:v.legalCommands.flatMap(c=>c.objectId==='pine'?(c===v.legalCommands.find(o=>o.objectId==='pine')?os:[]):[c])};
 const a=decide(s),b=decide(s,{view:old});assert.deepEqual(a.cmd,b.cmd);assert.equal(a.entry.score,b.entry.score);assert.ok(a.entry.options.length<b.entry.options.length,'bez listy par');
 assert.equal(a.cmd.modeIndex,2);assert.notEqual(a.cmd.targets[0],a.cmd.targets[1]);
 run(s,a.cmd);while(s.zones.stack.length)pass(s);
 for(const id of a.cmd.targets)assert.notEqual(s.objects.get(id)?.zone,'battlefield');
});
test('iterator/count/unranking i random wielokrotny wybór jak pełna lista',async()=>{
 const {targetCommandAt,targetCommandCount}=await import('../src/protocol/target-choice.js');
 const {allTargetCommands}=await import('./helpers/division-oracle.js');
 const {createRandomBot}=await import('../src/controllers/random-bot.js');
 for(const n of [1,3,5]){
  const s=scene(n),v=playerView(s,'p1'),os=casts(s),oracle=full(s);
  assert.deepEqual(os.flatMap(c=>allTargetCommands(c)),oracle);
  for(const c of os){const expected=oracle.filter(o=>o.modeIndex===c.modeIndex);assert.equal(targetCommandCount(c),expected.length);
   for(let i=0;i<expected.length;i++)assert.deepEqual(targetCommandAt(c,i),expected[i]);
   assert.equal(targetCommandAt(c,-1),null);assert.equal(targetCommandAt(c,expected.length),null);
  }
  const old={...v,legalCommands:v.legalCommands.flatMap(c=>c.targetChoice?oracle.filter(o=>o.modeIndex===c.modeIndex):[c])};
  for(let seed=1;seed<=100;seed++){
   const a=createRandomBot({seed,allowConcede:false}),b=createRandomBot({seed,allowConcede:false});
   for(let i=0;i<8;i++){const c=a.chooseCommand(v);assert.deepEqual(c,b.chooseCommand(old),`${n}/${seed}/${i}`);run(structuredClone(s),c);}
  }
 }
});
test('execute przyjmuje wszystkie pary z oracle; zła rola, arność, hexproof/protection odrzucone',()=>{
 const s=scene(3);put(s,'normal','jeskai-banner','p2');put(s,'hex','token_robot','p2','battlefield',{isToken:true,keywords:['hexproof']});put(s,'prot','token_robot','p2','battlefield',{isToken:true,keywords:['protection'],protectionFromColors:['R']});
 // Sprawdzenie ochrony jest także w istniejących testach silnika; nie zmieniamy walidatora.
 for(const c of full(s))run(structuredClone(s),c);
 for(const c of casts(s))assert.ok(c.targetChoice.slots.every(ids=>!ids.includes('hex')&&!ids.includes('prot')));
 const before=structuredClone(s);
 for(const targets of [[],['r1'],['r1','normal'],['r1','hex'],['r1','prot'],['unknown','r2'],['r1','r2','r0']]){
  assert.equal(execute(s,{type:'cast_spell',playerId:'p1',objectId:'pine',modeIndex:2,targets}).ok,false);
  assert.deepEqual(s.players,before.players);assert.deepEqual(s.zones,before.zones);
 }
});
test('kompaktowanie nie traktuje zależnych/grupowych/opcjonalnych celów jako iloczynu',()=>{
 const s=scene(3),mode=s.objects.get('pine').spell.modes[2];
 for(const targets of [
  [{type:'creature',targetWord:0},{type:'creature',targetWord:0}],
  [{type:'creature'},{type:'creature',anotherTarget:true}],
  [{type:'creature',optional:true},{type:'creature'}],
  [{type:'player'},{type:'card_in_graveyard',graveyardOfSlot:0}],
 ]){
  // Decyzja właściciela 2026-12-04: jedno ziarno z ograniczeniami deskryptora
  // (słowo „target”, „another”, „up to”, pula zależna), nie iloczyn pul.
  const m={...mode,targets},a=legalModeCasts(s,'p1','pine',2,m);
  assert.ok(a.length<=1,'jedno ziarno trybu');
  for(const c of a)assert.ok(c.targetChoice&&c.targetChoice.slots.length===targets.length);
 }
});


test('różne koszty/ogłoszenia nie sklejają się i nie gubią wyboru ról',()=>{
 const s=scene(3),v=playerView(s,'p1'),os=casts(s);
 const alt=os.map(c=>({...c,payAltCost:true}));
 assert.equal(chooseOneOrBothPlanOf([...os,...alt]),null);
 const es=buildActionEntries([...os,...alt],{},v);assert.equal(es.length,2);
 for(const [i,e] of es.entries()){
  assert.ok(e.request);assert.equal(e.request.options.length,3);
  const p=chooseOneOrBothPlanOf(e.request.options);
  const c=commandForChooseOneOrBoth(p,['r2','r1']);assert.ok(c);
  assert.equal(c.payAltCost,i===1?true:undefined);assert.deepEqual(c.targets,['r2','r1']);
 }
});


test('random zachowuje łączną wagę gdy w tym samym widoku są role i podziały obrażeń',async()=>{
 const {createRandomBot}=await import('../src/controllers/random-bot.js');
 const s=scene(3);s.turn.activePlayerId='p1';s.turn.step='main1';s.turn.phase='precombat_main';
 put(s,'flames','flames-of-the-firebrand','p1','hand');addMana(s,'p1',3,{colors:['R']});
 const v=playerView(s,'p1'),oracle=legalSpellCasts(s,'p1').map(c=>({type:'cast_spell',playerId:'p1',...c}));
 assert.ok(v.legalCommands.some(c=>c.divisionChoice));assert.ok(v.legalCommands.some(c=>c.targetChoice));
 const old={...v,legalCommands:v.legalCommands.flatMap(c=>c.targetChoice||c.divisionChoice
  ?oracle.filter(o=>o.objectId===c.objectId&&o.modeIndex===c.modeIndex):[c])};
 for(let seed=1;seed<=100;seed++){
  const a=createRandomBot({seed,allowConcede:false}),b=createRandomBot({seed,allowConcede:false});
  for(let i=0;i<8;i++)assert.deepEqual(a.chooseCommand(v),b.chooseCommand(old));
 }
});
