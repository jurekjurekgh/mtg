// Faza/cena Voice: źródła i komendy faktycznego silnika, bez syntetycznej puli.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,decide,run,pass} from './helpers/pmssb58.js';
function scene(lib=20,compete=false,canPlayLand=false){const s=game({step:'main1',active:'p1',lib});put(s,'voice','tormenting-voice','p1','hand');put(s,'spare','basic-swamp','p1','hand');if(compete)put(s,'piker','goblin-piker','p1','hand');put(s,'mountain','basic-mountain','p1');put(s,'island','basic-island','p1');if(!canPlayLand)s.players.find(p=>p.id==='p1').landPlays=0;return s;}
test('Voice: ląd przed rzutem; bez zagrania lądu dobór 2 za discard przy normalnej bibliotece',()=>{
 let s=scene(20,false,true),d=decide(s);assert.equal(d.cmd.type,'play_land');assert.equal(d.cmd.objectId,'spare');run(s,d.cmd);assert.ok(!decide(s).view.legalCommands.some(c=>c.type==='cast_spell'&&c.objectId==='voice'));
 s=scene();d=decide(s);assert.equal(d.cmd.type,'cast_spell');assert.equal(d.cmd.objectId,'voice');run(s,d.cmd);assert.ok(s.zones.graveyard.some(id=>s.objects.get(id).cardId==='basic-swamp'),'jedyny koszt opłacony automatycznie');while(s.zones.stack.length)pass(s);assert.equal(s.zones.hand.filter(id=>s.objects.get(id).ownerId==='p1').length,2);assert.ok(s.objects.get('mountain').tapped&&s.objects.get('island').tapped);
});
test('Voice: brak karty do odrzucenia, krótka biblioteka i konkurencyjny Piker',()=>{
 const only=scene();only.objects.delete('spare');only.zones.hand=only.zones.hand.filter(id=>id!=='spare');assert.ok(!decide(only).view.legalCommands.some(c=>c.type==='cast_spell'&&c.objectId==='voice'));
 for(const n of [0,1,2,3]){const d=decide(scene(n));assert.equal(d.cmd.type,'pass_priority');const v=d.entry.options.find(x=>x.cmd==='cast_spell(voice->)');assert.ok(v.score<0);}
 const d=decide(scene(20,true));assert.equal(d.cmd.type,'cast_permanent');assert.equal(d.cmd.objectId,'piker');assert.ok(d.entry.options.find(x=>x.cmd==='cast_spell(voice->)').score>0);
});
