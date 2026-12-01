// CR 701.25a/c/d: surveil nie jest mill; trigger dopiero po akcji, także przy pustej bibliotece.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,run,pass,playerView,addMana,execute} from './helpers/pmssb58.js';
function scenario({lib=5,amount=5,watch=true}={}){
 const s=game({active:'p1',step:'main1',lib:0});put(s,'scheme','taigams-scheming','p1','hand');
 for(let i=0;i<lib;i++)put(s,'lib'+i,i===0?'fugitive-wizard':'basic-mountain','p1','library');
 for(let i=0;i<10;i++)put(s,'otherlib'+i,'basic-mountain','p2','library');
 put(s,'queen','mirelurk-queen','p2');
 if(watch){for(const p of ['p1','p2']){put(s,'observer-'+p,'fugitive-wizard',p);const o=s.objects.get('observer-'+p);s.objects.set(o.id,Object.freeze({...o,abilities:[{type:'triggered',trigger:{event:'you_surveil'},effect:[{type:'gain_life',amount:1}]}]}));}}
 if(amount!==5){const o=s.objects.get('scheme');s.objects.set('scheme',Object.freeze({...o,spell:{...o.spell,effects:[{type:'surveil',amount}]}}));}
 addMana(s,'p1',2,{colors:['U']});run(s,playerView(s,'p1').legalCommands.find(c=>c.type==='cast_spell'&&c.objectId==='scheme'));return s;
}
function reachChoice(s){for(let i=0;i<10&&s.zones.stack.length&&!s.pendingSurveil&&!triggerIds(s).length;i++)pass(s);}
function triggerIds(s){return s.zones.stack.filter(id=>s.objects.get(id)?.triggerEntry);}
test('Surveil nonland to grób, NIE mill: Mirelurk Queen nie wyzwala się',()=>{
 const s=scenario({watch:false});reachChoice(s);assert.ok(s.pendingSurveil);const result=execute(s,{type:'resolve_surveil',playerId:'p1',millIds:['lib0']});assert.equal(result.ok,true);assert.ok(s.zones.graveyard.some(id=>s.objects.get(id)?.cardId==='fugitive-wizard'));assert.equal(triggerIds(s).length,0);assert.ok(!result.events.some(e=>e.type==='cards_milled'||e.type==='card_milled'));assert.ok(result.events.some(e=>e.type==='card_put_into_graveyard_from_library'));
});
test('You surveil: jeden trigger po wyborze, tylko kontroler przeglądający; 0/1/5 kart',()=>{
 for(const n of [0,1,5]){const s=scenario({lib:n});reachChoice(s);if(n){assert.equal(triggerIds(s).length,0,'nie przed decyzją');run(s,{type:'resolve_surveil',playerId:'p1',millIds:[]});}const ids=triggerIds(s);assert.equal(ids.length,1,`biblioteka ${n}`);assert.equal(s.objects.get(ids[0]).controllerId,'p1');for(let i=0;i<10&&s.zones.stack.length;i++)pass(s);assert.equal(s.players.find(p=>p.id==='p1').life,21);assert.equal(s.players.find(p=>p.id==='p2').life,20);}
});
test('Surveil 0 nie zachodzi i nie wyzwala zdolności',()=>{
 const s=scenario({amount:0});reachChoice(s);assert.equal(s.pendingSurveil,null);assert.equal(triggerIds(s).length,0);assert.ok(!s.events.some(e=>e.type==='surveil_resolved'));
});
test('Zwykły mill nadal wyzwala Mirelurk Queen',()=>{
 const s=game({active:'p1',step:'main1',lib:0});put(s,'queen','mirelurk-queen','p2');put(s,'spell','tome-scour','p1','hand');put(s,'card','fugitive-wizard','p1','library');for(let i=0;i<10;i++)put(s,'enemy'+i,'basic-mountain','p2','library');addMana(s,'p1',1,{colors:['U']});run(s,playerView(s,'p1').legalCommands.find(c=>c.objectId==='spell'&&c.targets?.includes('p1')));for(let i=0;i<10&&!triggerIds(s).length;i++)pass(s);assert.equal(triggerIds(s).length,1);assert.ok(s.events.some(e=>e.type==='cards_milled'));
});
test('Surveil: odłożenie do grobu nadal wyzwala zdolność wejścia karty z innej strefy',()=>{
 const s=scenario({lib:1,watch:false});put(s,'zone-watch','fugitive-wizard','p1');const o=s.objects.get('zone-watch');s.objects.set(o.id,Object.freeze({...o,abilities:[{type:'triggered',trigger:{event:'card_put_into_graveyard_from_nonbattlefield'},effect:[{type:'gain_life',amount:1}]}]}));reachChoice(s);run(s,{type:'resolve_surveil',playerId:'p1',millIds:['lib0']});assert.equal(triggerIds(s).length,1);while(s.zones.stack.length)pass(s);assert.equal(s.players.find(p=>p.id==='p1').life,21);
});
test('Curate: surveil, potem draw; trigger trafia na stos dopiero po dobieraniu',()=>{
 const s=game({active:'p1',step:'main1',lib:0});put(s,'curate','curate','p1','hand');for(let i=0;i<2;i++)put(s,'lib'+i,'basic-mountain','p1','library');for(let i=0;i<10;i++)put(s,'opp'+i,'basic-island','p2','library');put(s,'watch','fugitive-wizard','p1');const o=s.objects.get('watch');s.objects.set(o.id,Object.freeze({...o,abilities:[{type:'triggered',trigger:{event:'you_surveil'},effect:[{type:'gain_life',amount:1}]}]}));addMana(s,'p1',2,{colors:['U']});run(s,playerView(s,'p1').legalCommands.find(c=>c.objectId==='curate'));reachChoice(s);assert.equal(s.zones.hand.length,0);assert.equal(triggerIds(s).length,0);run(s,{type:'resolve_surveil',playerId:'p1',millIds:[]});assert.equal(s.zones.hand.length,1);assert.equal(triggerIds(s).length,1);assert.equal(s.objects.get(s.zones.stack.at(-1)).cardId,'fugitive-wizard');
});
test('Surveil 5: nielegalne/zdublowane ID i kolejność nie zmieniają stref ani decyzji',()=>{
 const s=scenario({lib:5,watch:false});reachChoice(s);const before=[...s.zones.library];const invalid=[{playerId:'p2',millIds:[]},{playerId:'p1',millIds:['lib0','lib0']},{playerId:'p1',millIds:['otherlib0']},{playerId:'p1',millIds:['lib0'],topOrder:['lib1','lib1','lib3','lib4']},{playerId:'p1',millIds:['lib0'],topOrder:['lib0','lib1','lib2','lib3']}];
 for(const data of invalid){const r=execute(s,{type:'resolve_surveil',...data});assert.equal(r.ok,false);assert.deepEqual(s.zones.library,before);assert.ok(s.pendingSurveil);}
});
test('Surveil 5: oferty ograniczają 5!; reverse poza ofertą jest legalny w execute',()=>{
 const s=scenario({lib:5,watch:false});reachChoice(s);const offers=playerView(s,'p1').legalCommands.filter(c=>c.type==='resolve_surveil');assert.equal(offers.length,207);const reverse=['lib4','lib3','lib2','lib1','lib0'];assert.ok(!offers.some(c=>c.millIds.length===0&&JSON.stringify(c.topOrder)===JSON.stringify(reverse)));const opp=playerView(s,'p2');assert.ok(!opp.pendingSurveil?.cards?.some(c=>c.cardId),'przeciwnik nie zna przeglądanych kart');run(s,{type:'resolve_surveil',playerId:'p1',millIds:[],topOrder:reverse});assert.deepEqual(s.zones.library.filter(id=>s.objects.get(id)?.ownerId==='p1'),reverse);
});
