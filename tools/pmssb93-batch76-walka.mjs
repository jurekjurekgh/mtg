// PMSSB-93: stany budowane z prawdziwych deklaracji i ofert silnika.
import assert from 'node:assert/strict';
import { stan, decyzja, opisStanu } from './pmssb92-batch75-sonda.mjs';
import { playerView, execute } from '../src/engine/game-state.js';
import { effectiveKeywords, effectivePower, effectiveToughness } from '../src/engine/permanents.js';
const C=(id,karta,gracz='p1')=>({id,karta,gracz});
function run(s,c){assert.ok(c,'brak komendy');const r=execute(s,c);assert.ok(r.ok,JSON.stringify({c,reason:r.reason}));}
function pass(s){run(s,playerView(s,s.turn.priorityPlayerId).legalCommands.find(c=>c.type==='pass_priority'));}
function settle(s){for(let i=0;i<16&&s.zones.stack.length;i++)pass(s);assert.equal(s.zones.stack.length,0);}
function finishCombat(s){for(let i=0;i<16&&s.turn.step==='combat_damage';i++){
 const opts=playerView(s,s.turn.priorityPlayerId).legalCommands;run(s,opts.find(c=>c.type==='resolve_combat')??opts.find(c=>c.type==='pass_priority'));
}assert.equal(s.turn.step,'end_of_combat');}
function base(){return stan({krok:'declare_attackers',aktywny:'p2',priorytet:'p2',pole:[C('friend','seven-dwarves'),C('foe','etherium-abomination','p2'),C('plains1','basic-plains'),C('plains2','basic-plains')],reka:[C('trick','riverguards-reflexes')]});}
function battle(){
 const s=base();run(s,playerView(s,'p2').legalCommands.find(c=>c.type==='declare_attackers'&&c.attackerIds.includes('foe')));
 for(let i=0;i<8&&s.turn.step!=='declare_blockers';i++)pass(s);assert.equal(s.turn.step,'declare_blockers');
 run(s,playerView(s,'p1').legalCommands.find(c=>c.type==='declare_blockers'&&c.assignments?.foe?.includes('friend')));
 assert.deepEqual(s.combat.blockers.get('foe'),['friend']);assert.equal(s.turn.priorityPlayerId,'p1');assert.equal(s.turn.step,'combat_damage');return s;
}
function observe(s){const d=decyzja(s);const offers=d.view.legalCommands;
 assert.ok(offers.some(c=>JSON.stringify(c)===JSON.stringify(d.cmd)));for(const c of offers.filter(c=>c.type==='cast_spell'))assert.ok(execute(structuredClone(s),c).ok);
 return {context:opisStanu(s),attackerIds:[...(s.combat?.attackers??[])],blocks:[...(s.combat?.blockers??new Map())],stack:d.view.zones.stack,selected:d.cmd,score:d.score,options:d.opcje,offers:offers.filter(c=>['cast_spell','pass_priority','resolve_combat'].includes(c.type))};}
const s=battle();const reading=observe(s);const without=structuredClone(s);finishCombat(without);
assert.equal(without.objects.get('friend')?.zone==='battlefield',false);assert.equal(without.objects.get('foe')?.zone,'battlefield');
assert.equal(reading.selected.type,'cast_spell');assert.deepEqual(reading.selected.targets,['friend']);run(s,reading.selected);settle(s);
assert.ok(effectiveKeywords(s.objects.get('friend'),s).includes('first_strike'));assert.equal(effectivePower(s.objects.get('friend'),s),4);assert.equal(effectiveToughness(s.objects.get('friend'),s),4);finishCombat(s);
assert.equal(s.objects.get('friend')?.zone,'battlefield');assert.equal(s.objects.get('friend')?.damage,0);assert.equal(s.objects.get('foe')?.zone==='battlefield',false);
const shock=stan({krok:'main1',aktywny:'p2',priorytet:'p2',pole:[C('friend','seven-dwarves'),C('plains1','basic-plains'),C('plains2','basic-plains'),C('mountain','basic-mountain','p2')],reka:[C('trick','riverguards-reflexes'),C('shock','shock','p2')]});
run(shock,playerView(shock,'p2').legalCommands.find(c=>c.type==='cast_spell'&&c.objectId==='shock'&&c.targets?.[0]==='friend'));pass(shock);assert.equal(shock.turn.priorityPlayerId,'p1');
const answer=observe(shock);const noAnswer=structuredClone(shock);pass(noAnswer);assert.equal(noAnswer.objects.get('friend')?.zone==='battlefield',false);
const saved=structuredClone(shock);const rescue=playerView(saved,'p1').legalCommands.find(c=>c.type==='cast_spell'&&c.objectId==='trick'&&c.targets?.[0]==='friend');assert.ok(rescue);run(saved,rescue);settle(saved);assert.equal(saved.objects.get('friend')?.zone,'battlefield');assert.equal(saved.objects.get('friend')?.damage,2);
console.log(JSON.stringify({label:'PMSSB-93: legalne sceny po poprawce F1; heurystyka Reflexes niezmieniona',battle:{...reading,withoutTrick:{friend:'graveyard',enemy:'battlefield'},withTrick:{friend:'battlefield',damage:0,enemy:'graveyard',firstStrike:true}},response:{...answer,withoutTrick:'friend graveyard',withTrick:'friend battlefield, 2 damage'}},null,2));
