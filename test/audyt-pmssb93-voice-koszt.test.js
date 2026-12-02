// PMSSB-93: prawdziwa decyzja kosztu Voice; rzut wybrany jawnie, pula syntetyczna.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,addMana,run,decide,playerView,execute} from './helpers/pmssb58.js';
function scene(lands){const s=game({active:'p1',step:'main1'});put(s,'voice','tormenting-voice','p1','hand');put(s,'extra','basic-mountain','p1','hand');put(s,'piker','goblin-piker','p1','hand');for(let i=0;i<lands;i++)put(s,`land${i}`,'basic-mountain','p1');addMana(s,'p1',2,{colors:['R']});return s;}
function start(s){const cast=playerView(s,'p1').legalCommands.find(c=>c.type==='cast_spell'&&c.objectId==='voice');run(s,cast);assert.equal(s.objects.get(s.zones.stack.at(-1)).cardId,'tormenting-voice');assert.equal(s.pendingDiscardChoice?.purpose,'cost');}
function complete(s){for(let i=0;i<10&&s.zones.stack.length;i++)run(s,playerView(s,s.turn.priorityPlayerId).legalCommands.find(c=>c.type==='pass_priority'));assert.equal(s.zones.stack.length,0);}
test('676: bot odrzuca land przy 8 źródłach, a potrzebny pierwszy land zachowuje',()=>{
 for(const [lands,expected] of [[0,'piker'],[8,'extra']]){const s=scene(lands);const lib=s.zones.library.length;start(s);
  const d=decide(s);assert.equal(d.cmd.type,'resolve_discard_choice');assert.equal(d.cmd.cardId,expected,JSON.stringify(d.entry));
  assert.equal(execute(s,{type:'resolve_discard_choice',playerId:'p1',cardId:'voice'}).ok,false,'nie można odrzucić rzucanego czaru');
  run(s,d.cmd);assert.equal(s.zones.library.length,lib,'dobieranie nie nastąpiło przed rozstrzygnięciem');assert.ok(s.zones.graveyard.some(id=>s.objects.get(id).cardId===(expected==='extra'?'basic-mountain':'goblin-piker')));
  complete(s);assert.equal(s.zones.library.length,lib-2);assert.equal(s.zones.hand.filter(id=>s.objects.get(id).controllerId==='p1').length,3);
 }
});
test('676: Counterspell po zapłacie nie zwraca kosztu ani nie dobiera',()=>{
 const s=scene(8);const lib=s.zones.library.length;start(s);run(s,decide(s).cmd);const target=s.zones.stack.at(-1);put(s,'cancel','cancel','p2','hand');addMana(s,'p2',3,{colors:['U']});
 run(s,playerView(s,'p1').legalCommands.find(c=>c.type==='pass_priority'));const counter=playerView(s,'p2').legalCommands.find(c=>c.type==='cast_spell'&&c.objectId==='cancel'&&c.targets?.includes(target));run(s,counter);complete(s);
 assert.equal(s.zones.library.length,lib);assert.ok(s.zones.graveyard.some(id=>s.objects.get(id).cardId==='basic-mountain'));assert.ok(s.zones.graveyard.some(id=>s.objects.get(id).cardId==='tormenting-voice'));assert.ok(s.zones.hand.some(id=>s.objects.get(id).cardId==='goblin-piker'));
});
