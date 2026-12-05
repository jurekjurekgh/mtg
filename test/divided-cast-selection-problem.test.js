import test from 'node:test';
import assert from 'node:assert/strict';
import {game,put,lands,playerView,decide,run,execute} from './helpers/pmssb58.js';
import {dividedDamageDivisions,legalSpellCastsExpanded as legalSpellCasts,allDivisionsOf} from './helpers/division-oracle.js';
import {buildActionEntries} from '../src/table/render.js';
import {dividedCastPlanOf,commandForDivisionSelection,commandForTargetChoiceSelection} from '../src/table/multi-target.js';
function scene(n=3,cid='flames-of-the-firebrand'){
 const s=game();put(s,'spell',cid,'p1','hand');for(const c of ['basic-mountain','basic-forest','basic-plains'])lands(s,3,c);
 for(let i=0;i<n;i++)put(s,'c'+i,i%2?'seven-dwarves':'fugitive-wizard','p2');return s;
}
const casts=s=>playerView(s,'p1').legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='spell');
test('widok Flames:1 seed i descriptor O(N), nie podziały O(N³); przeciwnik nie zna ręki',()=>{
 for(const n of [3,10,50]){
  const s=scene(n),offers=casts(s);assert.equal(offers.length,1);
  const c=offers[0];assert.equal(c.divisionChoice.candidateIds.length,n+2);assert.equal(c.divisionChoice.total,3);
  assert.ok(!playerView(s,'p2').legalCommands.some(c=>c.objectId==='spell'));
  run(s,c);
 }
});
test('pojedynczy seed otwiera wizard z CAŁĄ pulą i wykonuje nieoferowany podział',()=>{
 const s=scene(),v=playerView(s,'p1'),os=casts(s);
 const e=buildActionEntries(v.legalCommands,{},v).find(e=>e.first?.objectId==='spell');assert.ok(e?.request);
 const p=dividedCastPlanOf(os);assert.deepEqual(new Set(p.candidateIds),new Set(['c0','c1','c2','p1','p2']));
 const cmd=commandForDivisionSelection(os,{targetIds:['c2','c1'],amounts:[1,2]});assert.ok(cmd);assert.ok(!os.some(c=>JSON.stringify(c.damageDivision)===JSON.stringify(cmd.damageDivision)));run(s,cmd);
});
test('nie gubi niezależnego celu życia Fiery Justice; lokalne maksimum bota jak pełny oracle',()=>{
 for(const cid of ['flames-of-the-firebrand','fiery-justice']){
  const s=scene(4,cid),v=playerView(s,'p1');assert.equal(casts(s).length,1);
  const full=legalSpellCasts(s,'p1').filter(c=>c.objectId==='spell').map(c=>({type:'cast_spell',playerId:'p1',...c}));
  const oracle=decide(s,{view:{...v,legalCommands:full}}),actual=decide(s);
  assert.equal(actual.entry.score,oracle.entry.score);run(s,actual.cmd);
 }
});
test('execute nadal waliduje wybrane kwoty/cele, a nie członkostwo na liście ziaren',()=>{
 const s=scene(),original=structuredClone(s);
 for(const division of dividedDamageDivisions(s,'p1',s.objects.get('spell'))){run(structuredClone(s),{type:'cast_spell',playerId:'p1',objectId:'spell',targets:[],damageDivision:[...division].reverse()});}
 for(const d of [[{id:'c0',amount:2}],[{id:'c0',amount:0},{id:'c1',amount:3}],[{id:'c0',amount:1},{id:'c0',amount:2}],[{id:'no',amount:3}],null]){
  assert.equal(execute(s,{type:'cast_spell',playerId:'p1',objectId:'spell',targets:[],damageDivision:d}).ok,false);assert.deepEqual(s.players,original.players);assert.deepEqual(s.zones,original.zones);
 }
});

test('unranking/liczba odpowiadają niezależnemu pełnemu enumeratorowi (3 i 5 obrażeń)',async()=>{
 const {divisionChoiceAt,divisionChoiceCount}=await import('../src/protocol/division-choice.js');
 const {dividedDamageChoice}=await import('../src/engine/spells.js');
 for(const cid of ['flames-of-the-firebrand','fiery-justice'])for(const n of [0,1,4,6]){
  const s=scene(n,cid),o=s.objects.get('spell'),d=dividedDamageChoice(s,'p1',o),full=dividedDamageDivisions(s,'p1',o);
  assert.equal(divisionChoiceCount(d),full.length);assert.deepEqual(allDivisionsOf(d),full);
  for(let rank=0;rank<full.length;rank++)assert.deepEqual(divisionChoiceAt(d,rank),full[rank],`${cid}/${n}/${rank}`);
  assert.equal(divisionChoiceAt(d,full.length),null);assert.equal(divisionChoiceAt(d,-1),null);
 }
});
test('random zachowuje wagę rzutu i każdy wynik dawnego losowania bez materializacji listy',async()=>{
 const {createRandomBot}=await import('../src/controllers/random-bot.js');
 for(const cid of ['flames-of-the-firebrand','fiery-justice']){
  const s=scene(3,cid),v=playerView(s,'p1'),full=legalSpellCasts(s,'p1').map(c=>({type:'cast_spell',playerId:'p1',...c}));
  const old={...v,legalCommands:v.legalCommands.flatMap(c=>c.divisionChoice?full:[c])};
  for(let seed=1;seed<=100;seed++){
   const make=()=>createRandomBot({seed,allowConcede:false});
   const cmd=make().chooseCommand(v);assert.deepEqual(cmd,make().chooseCommand(old),`${cid}/${seed}`);run(structuredClone(s),cmd);
  }
 }
});

test('osobne ogłoszenia mają osobne wizardy, zachowują pola kosztu/trybu/celu i minTargets',()=>{
 const multi=game({players:['p1','p2','p3']});
 put(multi,'spell','fiery-justice','p1','hand');
 for(const c of ['basic-mountain','basic-forest','basic-plains'])lands(multi,2,c);
 put(multi,'c0','fugitive-wizard','p2');
 // Decyzja właściciela 2026-12-04: cel życia to deskryptor celów (pula
 // przeciwników), podział — deskryptor podziału; jedno ziarno, dwa kroki.
 const multiSeeds=casts(multi);assert.equal(multiSeeds.length,1);
 assert.deepEqual(new Set(multiSeeds[0].targetChoice.slots[0]),new Set(['p2','p3']));
 const multiView=playerView(multi,'p1');
 const multiEntries=buildActionEntries(multiSeeds,{},multiView);assert.equal(multiEntries.length,1);
 for(const e of multiEntries){
  assert.ok(e.request);assert.equal(e.request.options.length,1);
  const divided=commandForDivisionSelection(e.request.options,{targetIds:['c0','p2'],amounts:[1,4]});
  assert.ok(divided.targetChoice&&!divided.divisionChoice,'po podziale zostaje krok celu (CR 601.2c)');
  for(const life of ['p2','p3']){
   const chosen=commandForTargetChoiceSelection([divided],[life]);
   assert.deepEqual(chosen.targets,[life]);assert.deepEqual(chosen.damageDivision,divided.damageDivision);run(structuredClone(multi),chosen);
  }
 }
 const s=scene(),v=playerView(s,'p1'),seed=casts(s)[0];
 // Kształt protokołu: niezależne wymiary nie mogą skończyć jako przyciski
 // auto-rzucające seed. Sprawdzenie prawdziwych kombinacji silnika wyżej.
 const a={...seed,targets:['p2'],sacrificeTargetId:'cost-a',modeIndex:0};
 const b={...seed,targets:['p1'],sacrificeTargetId:'cost-b',modeIndex:1};
 assert.equal(dividedCastPlanOf([a,b]),null);
 const entries=buildActionEntries([a,b],{},v);assert.equal(entries.length,2);
 for(const [i,e] of entries.entries()){
  assert.ok(e.request);assert.equal(e.request.options.length,1);
  const source=[a,b][i],cmd=commandForDivisionSelection(e.request.options,{targetIds:['c2','c1'],amounts:[1,2]});
  assert.deepEqual(cmd.targets,source.targets);assert.equal(cmd.sacrificeTargetId,source.sacrificeTargetId);assert.equal(cmd.modeIndex,source.modeIndex);assert.ok(!('divisionChoice' in cmd));
 }
 const min2={...seed,damageDivision:[{id:'c0',amount:1},{id:'c1',amount:2}],divisionChoice:{...seed.divisionChoice,minTargets:2}};
 assert.equal(commandForDivisionSelection([min2],{targetIds:['c2'],amounts:[3]}),null);
 assert.ok(commandForDivisionSelection([min2],{targetIds:['c2','c1'],amounts:[1,2]}));
});
