// Batch 76: realne decyzje bota, koszty i combat (fixture syntetyczny).
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,addMana,playerView,run,decide} from './helpers/pmssb58.js';
const view=s=>playerView(s,s.turn.priorityPlayerId);
const pass=s=>run(s,view(s).legalCommands.find(c=>c.type==='pass_priority'));
function finish(s){for(let i=0;i<40&&(s.turn.step==='declare_blockers'||s.turn.step==='combat_damage'||s.zones.stack.length);i++){let v=view(s),c=v.legalCommands.find(c=>c.type==='resolve_combat')??v.legalCommands.find(c=>c.type==='pass_priority');assert.ok(c,JSON.stringify(v.legalCommands));run(s,c);}}
function banner({step='end',active='p2',lib=20,landN=3}={}){const s=game({step,active,priority:'p1',lib});put(s,'banner','jeskai-banner','p1');['basic-island','basic-mountain','basic-plains'].slice(0,landN).forEach((c,i)=>put(s,'land'+i,c,'p1'));return s;}
test('Banner: w main czeka, w end rywala płaci U/R/W i poświęca przed doborem',()=>{
 for(const step of ['main1','main2'])assert.equal(decide(banner({step,active:'p1'})).cmd.type,'pass_priority');
 const s=banner(),d=decide(s);assert.equal(d.cmd.type,'activate_ability');assert.equal(d.cmd.abilityIndex,1);const lib=s.zones.library.filter(id=>s.objects.get(id).controllerId==='p1').length;run(s,d.cmd);
 assert.ok(s.zones.graveyard.some(id=>s.objects.get(id).cardId==='jeskai-banner'));assert.equal(s.zones.library.filter(id=>s.objects.get(id).controllerId==='p1').length,lib);assert.ok(s.zones.stack.length);
 while(s.zones.stack.length)pass(s);assert.equal(s.zones.library.filter(id=>s.objects.get(id).controllerId==='p1').length,lib-1);assert.equal(s.zones.hand.filter(id=>s.objects.get(id).controllerId==='p1').length,1);
});
test('Banner: zbyt krótka biblioteka oznacza pass; dwa źródła nie płacą pełnego U/R/W',()=>{
 for(const n of [0,1,2,3])assert.equal(decide(banner({lib:n})).cmd.type,'pass_priority');const s=banner({landN:2});assert.ok(!playerView(s,'p1').legalCommands.some(c=>c.type==='activate_ability'&&c.objectId==='banner'&&c.abilityIndex===1));
});
function attackers(cid,foe){const s=game({active:'p1',step:'declare_attackers'});put(s,'hero',cid,'p1','battlefield',{summoningSickness:false});if(foe)put(s,'opp',foe,'p2');return s;}
test('Monoist atakuje nad naziemnym 2/1; Wizard 1/1 nie atakuje w 2/1',()=>{
 let s=attackers('gravpack-monoist','goblin-piker'),d=decide(s);assert.deepEqual(d.cmd.attackerIds,['hero']);run(s,d.cmd);pass(s);pass(s);run(s,view(s).legalCommands.find(c=>c.type==='declare_blockers'&&Object.keys(c.assignments??{}).length===0));finish(s);assert.equal(s.players.find(p=>p.id==='p2').life,18);
 s=attackers('fugitive-wizard','goblin-piker');d=decide(s);assert.deepEqual(d.cmd.attackerIds,[]);
});
function block(life,cid){const s=game({active:'p2',step:'declare_attackers'});put(s,'hero',cid,'p1');put(s,'enemy','hill-giant','p2','battlefield',{summoningSickness:false});s.players.find(p=>p.id==='p1').life=life;run(s,{type:'declare_attackers',playerId:'p2',attackerIds:['enemy']});pass(s);pass(s);return s;}
test('Monoist i Wizard realnie blokują śmiertelne obrażenia, Monoist zostawia tapniętego Robota',()=>{
 for(const [cid,life] of [['gravpack-monoist',2],['fugitive-wizard',1]]){const s=block(life,cid),d=decide(s);assert.deepEqual(d.cmd.assignments,{enemy:['hero']});run(s,d.cmd);finish(s);assert.equal(s.players.find(p=>p.id==='p1').life,life);assert.ok([...s.objects.values()].some(o=>o.cardId===cid&&o.zone==='graveyard'));if(cid==='gravpack-monoist'){const t=[...s.objects.values()].find(o=>o.cardId==='token_robot'&&o.zone==='battlefield');assert.ok(t);assert.equal(t.tapped,true);assert.equal(t.controllerId,'p1');}}
});
function scheming(n,lands){const s=game({step:'main1',active:'p1',lib:0});put(s,'spell','taigams-scheming','p1','hand');const ids=['basic-mountain','basic-island','shock','keldon-halberdier','pinecone-strike'];for(let i=0;i<n;i++)put(s,'l'+i,ids[i],'p1','library');for(let i=0;i<10;i++)put(s,'enemy-lib'+i,'basic-mountain','p2','library');for(let i=0;i<lands;i++)put(s,'b'+i,'basic-mountain','p1');addMana(s,'p1',2,{colors:['U']});return s;}
test('Scheming: po ręcznie wybranym legalnym rzucie bot układa 5, inaczej przy 0 i 6 lądach',()=>{
 for(const [lands,top,mill] of [[0,'l0',['l3']],[6,'l1',[]]]){const s=scheming(5,lands);assert.equal(decide(s).cmd.type,'pass_priority');run(s,playerView(s,'p1').legalCommands.find(c=>c.type==='cast_spell'&&c.objectId==='spell'));
  for(let i=0;i<8&&s.zones.stack.length&&!s.pendingSurveil;i++)pass(s);assert.equal(s.pendingSurveil?.objectIds.length,5);const d=decide(s);assert.equal(d.cmd.type,'resolve_surveil');assert.equal(d.cmd.topOrder[0],top);assert.deepEqual(d.cmd.millIds,mill);run(s,d.cmd);assert.equal(s.zones.hand.length,0);assert.equal(s.zones.library.filter(id=>s.objects.get(id).controllerId==='p1')[0],top);for(const id of mill)assert.ok(s.zones.graveyard.some(o=>s.objects.get(o).instanceId===`i-${id}`));if(lands===6){assert.equal(s.zones.library.filter(id=>s.objects.get(id).controllerId==='p1')[4],'l0');assert.ok(s.zones.library.includes('l4'),'Pinecone nie jest oddawany do grobu');}
 }
});
test('Scheming: krótka biblioteka 0/1/4 ogląda co najwyżej tyle, bez doboru',()=>{
 for(const n of [0,1,4]){const s=scheming(n,0);run(s,playerView(s,'p1').legalCommands.find(c=>c.type==='cast_spell'&&c.objectId==='spell'));for(let i=0;i<8&&s.zones.stack.length&&!s.pendingSurveil;i++)pass(s);
  if(n===0){assert.equal(s.pendingSurveil,null);}else{assert.equal(s.pendingSurveil?.objectIds.length,n);run(s,decide(s).cmd);}assert.equal(s.zones.hand.length,0);
 }
});
function sevenBlock(copies){const s=game({step:'declare_attackers',active:'p2'});put(s,'d0','seven-dwarves','p1');for(let i=1;i<=copies;i++)put(s,'d'+i,'seven-dwarves','p1');put(s,'enemy','hill-giant','p2','battlefield',{summoningSickness:false});run(s,{type:'declare_attackers',playerId:'p2',attackerIds:['enemy']});pass(s);pass(s);return s;}
test('Seven: 2/2 przepuszcza 3/3, trzy syntetyczne kopie 4/4 blokują i przeżywają',()=>{
 let s=sevenBlock(0),d=decide(s);assert.deepEqual(d.cmd.assignments,{});run(s,d.cmd);finish(s);assert.equal(s.players.find(p=>p.id==='p1').life,17);assert.equal(s.objects.get('d0')?.zone,'battlefield');
 s=sevenBlock(2);d=decide(s);assert.deepEqual(d.cmd.assignments,{enemy:['d0']});run(s,d.cmd);finish(s);assert.equal(s.players.find(p=>p.id==='p1').life,20);assert.equal(s.objects.get('d0')?.zone,'battlefield');assert.equal(s.objects.get('d0')?.damage,3);assert.notEqual(s.objects.get('enemy')?.zone,'battlefield');
});
test('Seven: pojedynczy 2/2 nie atakuje 3/3, syntetyczne trzy 4/4 atakują',()=>{
 for(const n of [0,2]){const s=game({step:'declare_attackers',active:'p1'});put(s,'d0','seven-dwarves','p1','battlefield',{summoningSickness:false});for(let i=1;i<=n;i++)put(s,'d'+i,'seven-dwarves','p1','battlefield',{summoningSickness:false});put(s,'enemy','hill-giant','p2');const d=decide(s);assert.deepEqual(d.cmd.attackerIds,n===0?[]:['d0','d1','d2']);run(s,d.cmd);}
});
