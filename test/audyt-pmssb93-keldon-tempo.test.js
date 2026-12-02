// PMSSB-93: naturalna sekwencja priorytetów i czterech upkeepów; przeciwnik
// pasuje, nie symulujemy, że to pełna partia z optymalnym rywalem.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,playerView,run,decide} from './helpers/pmssb58.js';
import {effectiveKeywords} from '../src/engine/permanents.js';
test('PMSSB93: bot gra 2/1, potem zawiesza za pozostały Mountain i rzuca po 4 upkeepach',()=>{
 const s=game({step:'main1',active:'p1'});s.pendingMulligans=[];put(s,'hal','keldon-halberdier','p1','hand');put(s,'piker','goblin-piker','p1','hand');for(let i=0;i<3;i++)put(s,`land${i}`,'basic-mountain','p1');
 let d=decide(s);assert.equal(d.cmd.type,'cast_permanent',JSON.stringify(d.entry));assert.equal(d.cmd.objectId,'piker');run(s,d.cmd);
 for(let i=0;i<60&&s.turn.step!=='main2';i++){const v=playerView(s,s.turn.priorityPlayerId);run(s,v.legalCommands.find(c=>c.type==='resolve_combat')??v.legalCommands.find(c=>c.type==='pass_priority'));}
 assert.equal(s.turn.step,'main2');assert.equal(s.turn.priorityPlayerId,'p1');assert.equal([...s.objects.values()].filter(o=>o.zone==='battlefield'&&o.cardId==='basic-mountain'&&!o.tapped).length,1);
 d=decide(s);assert.equal(d.cmd.type,'suspend_card',JSON.stringify(d.entry));assert.equal(d.cmd.objectId,'hal');run(s,d.cmd);
 const id=s.zones.exile.find(x=>s.objects.get(x)?.cardId==='keldon-halberdier');assert.equal(s.objects.get(id).timeCounters,4);
 for(let i=0;i<200&&!s.pendingSuspendCast;i++){const v=playerView(s,s.turn.priorityPlayerId);run(s,v.legalCommands.find(c=>c.type==='resolve_combat')??v.legalCommands.find(c=>c.type==='pass_priority'));}
 assert.equal(s.turn.step,'upkeep');assert.ok(s.pendingSuspendCast);assert.equal(s.objects.get(id).timeCounters,0);
 assert.equal(s.events.filter(e=>e.type==='time_counter_removed'&&e.objectId===id).length,4);
 d=decide(s);assert.equal(d.cmd.type,'resolve_suspend_cast');assert.equal(d.cmd.cast,true);run(s,d.cmd);
 for(let i=0;i<10&&s.zones.stack.length;i++){const v=playerView(s,s.turn.priorityPlayerId);run(s,v.legalCommands.find(c=>c.type==='pass_priority'));}
 const hal=[...s.objects.values()].find(o=>o.cardId==='keldon-halberdier'&&o.zone==='battlefield');assert.ok(hal);assert.ok(effectiveKeywords(hal,s).includes('haste'));assert.ok(effectiveKeywords(hal,s).includes('first_strike'));
});
