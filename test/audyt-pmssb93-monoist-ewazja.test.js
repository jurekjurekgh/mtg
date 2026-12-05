// F16: wrogi latacz nad naziemnym obrońcą, konkurencyjny atak do zablokowania.
import {test} from 'node:test';import assert from 'node:assert/strict';import {game,put,decide,run,pass,playerView,variant} from './helpers/pmssb58.js';
import { withTarget } from './helpers/target-offer.js';
function scene({life=2,tapped=false,reach=false,foeHand=false,foeMana=false}={}){const s=game({step:'main1',active:'p2',priority:'p1',lib:20});s.players[0].life=life;put(s,'pine','pinecone-strike','p1','hand');put(s,'l0','basic-mountain');put(s,'l1','basic-mountain');put(s,'guard','hill-giant','p1','battlefield',{tapped,...(reach?{keywords:['reach']}:{})});put(s,'mono','gravpack-monoist','p2','battlefield',{summoningSickness:false});put(s,'giant','hill-giant','p2','battlefield',{summoningSickness:false});if(foeHand)put(s,'hidden','basic-swamp','p2','hand');if(foeMana)put(s,'enemyLand','basic-mountain','p2');return s;}
function finishAttack(s,attacker){for(let i=0;i<30&&!(s.turn.step==='declare_attackers'&&s.turn.priorityPlayerId==='p2');i++)pass(s);const v=playerView(s,'p2');run(s,v.legalCommands.find(c=>c.type==='declare_attackers'&&c.attackerIds.length===1&&c.attackerIds[0]===attacker));pass(s);pass(s);run(s,decide(s).cmd);for(let i=0;i<30&&s.status==='active'&&s.turn.step!=='main2';i++){const q=playerView(s,s.turn.priorityPlayerId);run(s,q.legalCommands.find(c=>c.type==='resolve_combat')??q.legalCommands.find(c=>c.type==='pass_priority'));}}
test('Pinecone zabija latacza, a Giant jest blokowany; ×0 usuwa zły cel i pozwala na lethal',()=>{
 for(const [params,target,life,status] of [[undefined,'mono',2,'active'],[{imminentAttackRemovalBonus:0},'giant',0,'finished']]){const s=scene(),d=decide(s,{params});assert.equal(d.cmd.targets[0],target);run(s,d.cmd);while(s.zones.stack.length)pass(s);finishAttack(s,target==='mono'?'giant':'mono');assert.equal(s.players[0].life,life);assert.equal(s.status,status);if(target==='mono'){assert.ok(s.zones.exile.some(id=>s.objects.get(id).cardId==='gravpack-monoist'));assert.ok(!s.zones.battlefield.some(id=>s.objects.get(id).cardId==='token_robot'));}}
});
test('bezpośrednia presja jest ograniczona: wystarczające życie, brak obrony, reach, ręka lub mana rywala',()=>{
 for(const args of [{life:3},{tapped:true},{reach:true},{foeHand:true},{foeMana:true}]){const s=scene(args),a=decide(s),z=decide(s,{params:{imminentAttackRemovalBonus:0}});assert.deepEqual(a.entry.options,z.entry.options,JSON.stringify(args));}
});

test('Shock na Monoist także zatrzymuje lethal, a dies rzeczywiście tworzy tapniętego Robota',()=>{
 const s=scene();put(s,'shock','shock','p1','hand');const a=decide(s),z=decide(s,{params:{imminentAttackRemovalBonus:0}});const label='cast_spell(shock->mono)';assert.equal(a.entry.options.find(o=>o.cmd===label).score-z.entry.options.find(o=>o.cmd===label).score,100);const c=withTarget(a.view.legalCommands, 'mono', (x) => x.type==='cast_spell' && x.objectId==='shock', 0);run(s,c);while(s.zones.stack.length)pass(s);const robot=s.zones.battlefield.map(id=>s.objects.get(id)).find(o=>o.cardId==='token_robot');assert.ok(robot);assert.equal(robot.tapped,true);finishAttack(s,'giant');assert.equal(s.players[0].life,2);
});
test('syntetyczny niebezpieczny dies-trigger wyłącza prognozę (brak domysłu o skutku)',()=>{
 const s=scene(),reg=variant('gravpack-monoist',{abilities:[{type:'triggered',trigger:{event:'dies'},effect:[{type:'damage',amount:4}]}]});const a=decide(s,{reg}),z=decide(s,{reg,params:{imminentAttackRemovalBonus:0}});assert.deepEqual(a.entry.options,z.entry.options);
});
