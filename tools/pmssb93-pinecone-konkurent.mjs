// Kontrfakty konkretnej legalnej planszy; wróg ma nieujawnionego Gianta.
// Gałąź pass zawiera dwie jawne kontynuacje, nie wszystkie możliwe odpowiedzi.
import assert from 'node:assert/strict';
import {game,put,decide,run,pass,playerView} from '../test/helpers/pmssb58.js';
function scene(){const s=game({step:'main2',lib:20});put(s,'pine','pinecone-strike','p1','hand');put(s,'shock','shock','p1','hand');put(s,'piker','goblin-piker','p2','battlefield',{summoningSickness:false});put(s,'giant','hill-giant','p2','hand');for(let i=0;i<2;i++)put(s,`red${i}`,'basic-mountain');for(let i=0;i<4;i++)put(s,`opp${i}`,'basic-mountain','p2');return s;}
const view=s=>playerView(s,s.turn.priorityPlayerId);
function settle(s){for(let i=0;s.zones.stack.length&&i<20;i++)pass(s);assert.equal(s.zones.stack.length,0);}
function advance(s,predicate){for(let i=0;!predicate(s)&&i<100;i++){const x=view(s);const c=x.legalCommands.find(c=>c.type==='declare_attackers'&&c.attackerIds?.length===0)??x.legalCommands.find(c=>c.type==='resolve_combat')??x.legalCommands.find(c=>c.type==='pass_priority');run(s,c);}assert.ok(predicate(s),JSON.stringify(s.turn));}
const initial=scene(),decision=decide(initial);assert.equal(decision.view.zones.hand.find(o=>o.id==='giant')?.cardId,undefined);const out={context:'main2 p1, obie strony 20 życia, dwa Mountain, Pinecone i Shock w ręce, wróg Goblin Piker 2/1, cztery Mountain i ukryty Hill Giant; reszta 20 Swamp w każdej bibliotece',limitations:'Warunkowe natychmiastowe odpowiedzi, a nie dowód wyższości wobec passu; Hill Giant jest ukryty, nie wolno zakładać znajomości wierzchu/ręki ani braku odpowiedzi w prawdziwej grze.',decision:{chosen:decision.cmd,options:decision.entry.options},branches:{}};
for(const id of ['shock','pine']){const s=structuredClone(initial);const cast=view(s).legalCommands.find(c=>c.type==='cast_spell'&&c.objectId===id&&c.targets?.includes('piker'));assert.ok(cast);run(s,cast);settle(s);assert.notEqual(s.objects.get('piker')?.zone,'battlefield');const landsAfter=s.zones.battlefield.filter(x=>x.startsWith('red')&&!s.objects.get(x).tapped).length;
 advance(s,s=>s.turn.activePlayerId==='p2'&&s.turn.step==='main1'&&s.turn.priorityPlayerId==='p2');const giant=view(s).legalCommands.find(c=>c.type==='cast_permanent'&&c.objectId==='giant');run(s,giant);settle(s);const giantId=s.zones.battlefield.find(x=>s.objects.get(x)?.cardId==='hill-giant');assert.ok(giantId);
 advance(s,s=>s.turn.activePlayerId==='p1'&&s.turn.step==='main1'&&s.turn.priorityPlayerId==='p1');const land=decide(s);assert.equal(land.cmd.type,'play_land');run(s,land.cmd);const next=decide(s);let removed=false;if(id==='shock'){assert.equal(next.cmd.objectId,'pine');assert.equal(next.cmd.targets[0],giantId);run(s,next.cmd);settle(s);removed=!s.zones.battlefield.includes(giantId);assert.ok(removed);}else {assert.equal(next.cmd.type,'pass_priority');assert.ok(s.zones.battlefield.includes(giantId));}
 out.branches[id]={initialCast:cast,openMountainsAfter:landsAfter,opponentCast:giant,nextMain:next.cmd,nextOptions:next.entry.options,giantRemoved:removed,life:s.players.map(p=>p.life)};
}
// Trzecia gałąź: pass w main2, wróg najpierw rzuca ukrytego Gianta w main1;
// po jego resolve daje priorytet. Nie jest to enumeracja wszystkich odpowiedzi.
{
 const s=structuredClone(initial);pass(s);advance(s,s=>s.turn.activePlayerId==='p2'&&s.turn.step==='main1'&&s.turn.priorityPlayerId==='p2');
 const giant=view(s).legalCommands.find(c=>c.type==='cast_permanent'&&c.objectId==='giant');run(s,giant);settle(s);
 if(s.turn.priorityPlayerId==='p2')pass(s);assert.equal(s.turn.priorityPlayerId,'p1');const response=decide(s);
 const giantId=response.cmd.targets?.[0];assert.equal(s.objects.get(giantId)?.cardId,'hill-giant');run(s,response.cmd);settle(s);assert.ok(!s.zones.battlefield.includes(giantId));
 advance(s,s=>s.turn.activePlayerId==='p2'&&s.turn.step==='declare_attackers'&&s.turn.priorityPlayerId==='p2');const attack=view(s).legalCommands.find(c=>c.type==='declare_attackers'&&c.attackerIds?.includes('piker'));run(s,attack);
 advance(s,s=>s.turn.activePlayerId==='p1'&&s.turn.step==='main1'&&s.turn.priorityPlayerId==='p1');assert.equal(s.players.find(p=>p.id==='p1').life,18);const land=decide(s);assert.equal(land.cmd.type,'play_land');run(s,land.cmd);const answer=decide(s);assert.equal(answer.cmd.objectId,'shock');assert.ok(answer.cmd.targets.includes('piker'));run(s,answer.cmd);settle(s);assert.ok(!s.zones.battlefield.includes('piker'));
 out.passAfterGiant={enemyCast:giant,chosen:response.cmd,options:response.entry.options,attack,lifeAfterAttack:18,nextMain:answer.cmd,pikerRemoved:true};
}
// W analogicznym oknie można też usunąć Pikera Shockiem przed atakiem,
// zachować Pinecone i usunąć Gianta po odkręceniu własnych lądów.
{
 const s=structuredClone(initial);pass(s);advance(s,s=>s.turn.activePlayerId==='p2'&&s.turn.step==='main1'&&s.turn.priorityPlayerId==='p2');
 run(s,view(s).legalCommands.find(c=>c.type==='cast_permanent'&&c.objectId==='giant'));settle(s);if(s.turn.priorityPlayerId==='p2')pass(s);
 const shock=view(s).legalCommands.find(c=>c.type==='cast_spell'&&c.objectId==='shock'&&c.targets?.includes('piker'));run(s,shock);settle(s);assert.ok(!s.zones.battlefield.includes('piker'));
 advance(s,s=>s.turn.activePlayerId==='p1'&&s.turn.step==='main1'&&s.turn.priorityPlayerId==='p1');assert.equal(s.players.find(p=>p.id==='p1').life,20);run(s,decide(s).cmd);const answer=decide(s);assert.equal(answer.cmd.objectId,'pine');run(s,answer.cmd);settle(s);assert.ok(!s.zones.battlefield.some(x=>s.objects.get(x)?.cardId==='hill-giant'));
 out.passThenShock={manualShock:shock,nextMain:answer.cmd,lifeAfterAttack:20,giantRemoved:true};
}
console.log(JSON.stringify(out,null,2));
