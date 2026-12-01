// F14: opłacalny, wymuszający blok atak z gotowym first strike trickiem.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,decide,run,pass,playerView} from './helpers/pmssb58.js';
function scene({foeLife=2,lands=2,reflex=true,secondBlocker=false,foeHand=false,foeMana=false}={}){
 const s=game({active:'p1',step:'declare_attackers',lib:20});s.players.find(p=>p.id==='p2').life=foeLife;put(s,'piker','goblin-piker','p1','battlefield',{summoningSickness:false});put(s,'giant','hill-giant','p2');if(reflex)put(s,'reflex','riverguards-reflexes','p1','hand');for(let i=0;i<lands;i++)put(s,'land'+i,'basic-plains');if(secondBlocker)put(s,'blocker','goblin-piker','p2');if(foeHand)put(s,'hidden','basic-mountain','p2','hand');if(foeMana)put(s,'enemy-land','basic-mountain','p2');return s;
}
function combat(s,block){const d=decide(s);assert.deepEqual(d.cmd.attackerIds,['piker']);run(s,d.cmd);pass(s);pass(s);const v=playerView(s,'p2'),b=v.legalCommands.find(c=>c.type==='declare_blockers'&&(block?c.assignments?.piker?.includes('giant'):Object.keys(c.assignments??{}).length===0));run(s,b);if(block){pass(s);const next=decide(s);assert.equal(next.cmd.objectId,'reflex');assert.equal(next.cmd.targets[0],'piker');run(s,next.cmd);while(s.zones.stack.length)pass(s);}for(let i=0;i<32&&s.status==='active'&&s.turn.step!=='main2';i++){const x=playerView(s,s.turn.priorityPlayerId);run(s,x.legalCommands.find(c=>c.type==='resolve_combat')??x.legalCommands.find(c=>c.type==='pass_priority'));}}
test('atak stawia rywala przed wymuszonym blokiem: bez bloku lethal, z blokiem first strike zabija Gianta',()=>{
 const a=scene();combat(a,false);assert.equal(a.status,'finished');assert.equal(a.winnerId,'p1');const b=scene();combat(b,true);assert.equal(b.status,'active');assert.ok(b.zones.battlefield.includes('piker'));assert.ok(!b.zones.battlefield.includes('giant'));assert.equal(b.objects.get('piker').tapped,false);
});
test('×0 odtwarza starą decyzję: nie atakuje nawet przy wymuszonym bloku',()=>{const s=scene(),d=decide(s,{params:{forcedBlockTrickBonus:0}});assert.deepEqual(d.cmd.attackerIds,[]);assert.equal(d.entry.options.find(x=>x.cmd==='attack[piker]').score,-10);});
test('granice: brak skutecznego płatnego triku lub wymuszenia, dodatkowy bloker, zakryta ręka i otwarta mana przeciwnika',()=>{
 for(const args of [{foeLife:3},{lands:1},{reflex:false},{secondBlocker:true},{foeHand:true},{foeMana:true}]){const s=scene(args),a=decide(s),z=decide(s,{params:{forcedBlockTrickBonus:0}});assert.deepEqual(a.entry.options,z.entry.options,JSON.stringify(args));}
});

test('ochrona lub licznik shield na blokerze wyklucza prognozę wygranej wymiany',()=>{
 for(const patch of [{counters:{shield:1}},{protectionFromColors:['R']}]){const s=scene();s.objects.set('giant',Object.freeze({...s.objects.get('giant'),...patch}));const a=decide(s),z=decide(s,{params:{forcedBlockTrickBonus:0}});assert.deepEqual(a.entry.options,z.entry.options);}
});
test('dwa lądy bez białej many nie pozwalają planować nieopłaconego Reflexes',()=>{
 const s=scene({lands:0});put(s,'m0','basic-mountain');put(s,'m1','basic-mountain');const a=decide(s),z=decide(s,{params:{forcedBlockTrickBonus:0}});assert.ok(!a.view.legalCommands.some(c=>c.type==='cast_spell'&&c.objectId==='reflex'));assert.deepEqual(a.entry.options,z.entry.options);
});
