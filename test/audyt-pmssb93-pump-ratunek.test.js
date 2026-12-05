import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stan, decyzja } from '../tools/pmssb92-batch75-sonda.mjs';
import { playerView, execute } from '../src/engine/game-state.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { withTarget } from './helpers/target-offer.js';
const card=(id,karta,gracz='p1')=>({id,karta,gracz});
function scene({targetToughness=2,prevent=false,indestructible=false,damage=2}={}){
 const s=stan({krok:'main1',aktywny:'p2',priorytet:'p2',pole:[card('friend','seven-dwarves'),card('plains1','basic-plains'),card('plains2','basic-plains'),card('mountain','basic-mountain','p2')],reka:[card('trick','riverguards-reflexes'),card('shock','shock','p2')]});
 s.objects.set('friend',Object.freeze({...s.objects.get('friend'),toughness:targetToughness,keywords:indestructible?['indestructible']:[]}));
 if(prevent)s.damageShields=[{targetId:'friend',remaining:damage}];
 const c=withTarget(playerView(s,'p2').legalCommands, 'friend', (c) => c.type==='cast_spell' && c.objectId==='shock', 0);assert.ok(c);assert.ok(execute(s,c).ok);
 const stackId=s.zones.stack.at(-1);if(damage!==2){const o=s.objects.get(stackId);s.objects.set(stackId,Object.freeze({...o,spell:{...o.spell,effects:[{type:'damage',amount:damage}]}}));}
 assert.ok(execute(s,{type:'pass_priority',playerId:'p2'}).ok);assert.equal(s.turn.priorityPlayerId,'p1');return s;
}
function decide(s,params){const d=decyzja(s,'p1',params);assert.ok(!d.cmd.targetChoice&&(d.view.legalCommands.some(c=>JSON.stringify(c)===JSON.stringify(d.cmd))||d.view.legalCommands.some(c=>c.targetChoice&&c.type===d.cmd.type&&c.objectId===d.cmd.objectId)),'komenda z oferty albo zbudowana z jej ziarna');assert.equal(execute(structuredClone(s),d.cmd).ok,true);return d;}
function settle(s){for(let i=0;i<10&&s.zones.stack.length;i++)assert.ok(execute(s,{type:'pass_priority',playerId:s.turn.priorityPlayerId}).ok);assert.equal(s.zones.stack.length,0);}
test('PMSSB93/F2: +2/+2 jako odpowiedź na śmiertelny Shock ratuje cel',()=>{
 const s=scene();const d=decide(s);assert.equal(d.cmd.type,'cast_spell',JSON.stringify(d.opcje));assert.deepEqual(d.cmd.targets,['friend']);assert.ok(execute(s,d.cmd).ok);settle(s);assert.equal(s.objects.get('friend')?.zone,'battlefield');assert.equal(s.objects.get('friend')?.damage,2);
});
test('PMSSB93/F2: nie używaj pumpu, gdy Shock nie zabija, jest zapobiegany albo indestructible',()=>{
 assert.equal(decide(scene({targetToughness:3})).cmd.type,'pass_priority');assert.equal(decide(scene({prevent:true})).cmd.type,'pass_priority');assert.equal(decide(scene({indestructible:true})).cmd.type,'pass_priority');
});
test('PMSSB93/F2: +2 wytrzymałości nie ratuje, gdy śmiertelne pozostaną 4 obrażenia',()=>{
 assert.equal(decide(scene({damage:4})).cmd.type,'pass_priority');
});
test('PMSSB93/F2: wyzerowanie pokrętła usuwa wyjątek',()=>{
 assert.equal(decide(scene(),{tempPumpStackSaveBonus:0}).cmd.type,'pass_priority');
});

test('PMSSB93/F2: Savage Surge też ratuje — ta sama semantyka, nie nazwa karty',()=>{
 const s=scene();const trick=s.objects.get('trick');const def=stan({reka:[card('other','savage-surge')]}).objects.get('other');
 s.objects.set('trick',Object.freeze({...trick,cardId:def.cardId,cardName:def.cardName,spell:def.spell,colors:def.colors}));
 for(const id of ['plains1','plains2']){const o=s.objects.get(id);s.objects.set(id,Object.freeze({...o,cardId:'basic-forest',cardName:'Forest',subtypes:['Forest']}));}
 const d=decide(s);assert.equal(d.cmd.type,'cast_spell',JSON.stringify(d.opcje));assert.deepEqual(d.cmd.targets,['friend']);assert.ok(execute(s,d.cmd).ok);settle(s);assert.equal(s.objects.get('friend')?.zone,'battlefield');
});

test('PMSSB93/F2: aktywowany pump Snarling Wolfa ratuje 1/1 przed Shockiem',()=>{
 const s=stan({krok:'main1',aktywny:'p2',priorytet:'p2',pole:[card('friend','snarling-wolf'),card('forest1','basic-forest'),card('forest2','basic-forest'),card('mountain','basic-mountain','p2')],reka:[card('shock','shock','p2')]});
 const c=withTarget(playerView(s,'p2').legalCommands, 'friend', (c) => c.type==='cast_spell' && c.objectId==='shock', 0);assert.ok(execute(s,c).ok);assert.ok(execute(s,{type:'pass_priority',playerId:'p2'}).ok);
 const d=decide(s);assert.equal(d.cmd.type,'activate_ability',JSON.stringify(d.opcje));assert.equal(d.cmd.objectId,'friend');assert.ok(execute(s,d.cmd).ok);settle(s);assert.equal(s.objects.get('friend')?.zone,'battlefield');assert.equal(s.objects.get('friend')?.damage,2);
});

test('PMSSB93/F2: nie deklaruj ratunku przed ujawnionym deathtouch',()=>{
 const s=scene();const id=s.zones.stack.at(-1),o=s.objects.get(id);s.objects.set(id,Object.freeze({...o,keywords:['deathtouch']}));
 // PlayerView może nie ujawniać keywordów czaru na stosie: sprawdzamy kontrakt
 // na jawnie ujawnionym widoku, nie fabrykujemy wiedzy w rzeczywistym stanie.
 const view=playerView(s,'p1');view.zones.stack[0].keywords=['deathtouch'];
 const bot=createHeuristicBot({seed:90,randomness:0,lookahead:0});const cmd=bot.chooseCommand(view);assert.equal(cmd.type,'pass_priority',JSON.stringify(bot.trace().at(-1))); 
});
