// PMSSB-93: usunięcie atakującego, który zabije w tym combat, przed większym stworem z summoning sickness.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {game,put,decide,run,pass,playerView,castCmd,scoreCmd} from './helpers/pmssb58.js';
import { withTarget } from './helpers/target-offer.js';
function scene({life=2,step='main1',active='p2',own=null,haste=false,pikerTapped=false}={}){
 const s=game({step,active,priority:'p1',lib:20});s.players.find(p=>p.id==='p1').life=life;put(s,'pine','pinecone-strike','p1','hand');put(s,'shock','shock','p1','hand');for(let i=0;i<2;i++)put(s,`land${i}`,'basic-mountain','p1');put(s,'piker','goblin-piker','p2','battlefield',{summoningSickness:false,tapped:pikerTapped});put(s,'giant','hill-giant','p2','battlefield',{summoningSickness:!haste});if(own)put(s,'own',own,'p1');return s;
}
const options=s=>decide(s).entry.options;
function progress(s){for(let i=0;i<100&&s.status==='active';i++){if(s.turn.activePlayerId==='p1'&&s.turn.step==='main1')return;const v=playerView(s,s.turn.priorityPlayerId);const attack=v.legalCommands.find(c=>c.type==='declare_attackers'&&c.attackerIds.includes('piker'));const c=attack??v.legalCommands.find(c=>c.type==='declare_attackers'&&c.attackerIds.length===0)??v.legalCommands.find(c=>c.type==='resolve_combat')??v.legalCommands.find(c=>c.type==='pass_priority');run(s,c);}assert.fail('nie osiągnięto następnej głównej');}
test('jedyny możliwy atak jest śmiertelny: priorytet Pikera, nie chorego Gianta',()=>{
 for(const step of ['main1','beginning_of_combat']){const s=scene({step}),d=decide(s);assert.ok(Boolean(withTarget(d.view.legalCommands, 'piker', (c) => c.type==='cast_spell' && c.objectId==='shock')));assert.equal(d.cmd.type,'cast_spell');assert.equal(d.cmd.targets[0],'piker');run(s,d.cmd);while(s.zones.stack.length)pass(s);assert.ok(!s.zones.battlefield.includes('piker'));assert.ok(s.zones.battlefield.includes('giant'));progress(s);assert.equal(s.players.find(p=>p.id==='p1').life,2);}
});
test('poprzednia decyzja usuwa Gianta i przegrywa na atakującym Pikerze',()=>{
 const s=scene(),d=decide(s,{params:{imminentAttackRemovalBonus:0}});assert.equal(d.cmd.targets[0],'giant');run(s,d.cmd);while(s.zones.stack.length)pass(s);for(let i=0;i<100&&s.status==='active';i++){const v=playerView(s,s.turn.priorityPlayerId),c=v.legalCommands.find(c=>c.type==='declare_attackers'&&c.attackerIds.includes('piker'))??v.legalCommands.find(c=>c.type==='resolve_combat')??v.legalCommands.find(c=>c.type==='pass_priority');run(s,c);}assert.equal(s.status,'finished');assert.equal(s.players.find(p=>p.id==='p1').life,0);
});
test('premia jest wspólna: Shock i Pinecone zadają lethal temu samemu Pikerowi',()=>{
 // 2026-12-04 (PR #195): warianty wyceniamy wprost (bot nie wylicza już
 // wszystkich celów trybu, więc nieodwiedzony wariant nie trafia do śladu).
 const s=scene(),v=playerView(s,s.turn.priorityPlayerId),off={params:{imminentAttackRemovalBonus:0}};
 for(const cmd of [castCmd(v,'shock',['piker']),castCmd(v,'pine',['piker'],{modeIndex:0})])assert.equal(scoreCmd(s,cmd)-scoreCmd(s,cmd,off),100,JSON.stringify(cmd));
 const giant=castCmd(v,'pine',['giant'],{modeIndex:0});assert.equal(scoreCmd(s,giant),scoreCmd(s,giant,off));
 // Konstrukcja wybiera wariant z premią.
 assert.deepEqual(decide(s).cmd.targets,['piker']);
});
test('anty-overfix: bez samotnego lethal, z blokerem, po walce, w swojej turze lub z drugim napastnikiem',()=>{
 for(const args of [{life:3},{own:'maritime-guard'},{step:'main2'},{active:'p1'},{haste:true},{pikerTapped:true}]){const s=scene(args),a=decide(s),z=decide(s,{params:{imminentAttackRemovalBonus:0}});assert.deepEqual(a.entry.options,z.entry.options,JSON.stringify(args));}
});
test('otwarty stos wyklucza przewidywanie ataku przed rozstrzygnięciem',()=>{
 const s=scene();put(s,'foeLand','basic-mountain','p2');put(s,'foeShock','shock','p2','hand');s.turn.priorityPlayerId='p2';const v=playerView(s,'p2');const c=withTarget(v.legalCommands, 'p1', (x) => x.type==='cast_spell' && x.objectId==='foeShock');run(s,c);assert.ok(s.zones.stack.length);const a=decide(s),z=decide(s,{params:{imminentAttackRemovalBonus:0}});assert.deepEqual(a.entry.options,z.entry.options);
});
test('aktywowany Lightning Spear używa tej samej wyceny obrażeń',()=>{
 const s=scene();put(s,'spear','lightning-spear','p1');put(s,'land2','basic-mountain','p1');const a=decide(s),z=decide(s,{params:{imminentAttackRemovalBonus:0}});const label=a.entry.options.find(x=>x.cmd.includes('spear#1')&&x.cmd.includes('piker'))?.cmd;assert.ok(label,JSON.stringify(a.entry.options));assert.equal(a.entry.options.find(x=>x.cmd===label).score-z.entry.options.find(x=>x.cmd===label).score,100);
});
