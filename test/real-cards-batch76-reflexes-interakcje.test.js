// Riverguard: wykonanie na realnym stosie, odpowiedź, wygaśnięcie i koszt koloru.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,run,pass,playerView,addMana} from './helpers/pmssb58.js';
import {jumpToStep} from '../src/engine/turn.js';
import {effectivePower,effectiveToughness,effectiveKeywords} from '../src/engine/permanents.js';
import { withTarget } from './helpers/target-offer.js';
function start(tapped=false){const s=game({step:'main1',active:'p1'});put(s,'trick','riverguards-reflexes','p1','hand');put(s,'target','goblin-piker','p1','battlefield',{tapped});put(s,'plain','basic-plains','p1');put(s,'island','basic-island','p1');const cmd=withTarget(playerView(s,'p1').legalCommands, 'target', (c) => c.objectId==='trick');run(s,cmd);return s;}
function finish(s){for(let i=0;i<12&&s.zones.stack.length;i++)pass(s);assert.equal(s.zones.stack.length,0);}
test('Reflexes: niezależnie od tap odkręca, dodaje +2/+2 i first strike tylko do cleanup',()=>{
 for(const tapped of [false,true]){const s=start(tapped);finish(s);let o=s.objects.get('target');assert.equal(o.tapped,false);assert.equal(effectivePower(o,s),4);assert.equal(effectiveToughness(o,s),3);assert.ok(effectiveKeywords(o,s).includes('first_strike'));s.turn=jumpToStep(s.turn,'end','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';for(let i=0;i<4&&effectivePower(s.objects.get('target'),s)!==2;i++)pass(s);o=s.objects.get('target');assert.equal(effectivePower(o,s),2);assert.equal(effectiveToughness(o,s),1);assert.ok(!effectiveKeywords(o,s).includes('first_strike'));}
});
test('Reflexes: przeciwnik rzeczywiście usuwa jedyny cel Shockiem, czar fizzle i nie odkręca',()=>{
 const s=start(true);put(s,'shock','shock','p2','hand');put(s,'mountain','basic-mountain','p2');pass(s);const shock=withTarget(playerView(s,'p2').legalCommands, 'target', (c) => c.objectId==='shock');run(s,shock);finish(s);assert.ok(s.zones.graveyard.some(id=>s.objects.get(id)?.cardId==='goblin-piker'));assert.ok(s.events.some(e=>e.type==='spell_resolved'&&e.cardId==='riverguards-reflexes'&&e.fizzled));
});
test('Reflexes: 2 mana bez białego nie dają oferty; zwykły target przeciwnika legalny',()=>{
 const s=game({step:'main1',active:'p1'});put(s,'trick','riverguards-reflexes','p1','hand');put(s,'target','goblin-piker','p2');put(s,'island1','basic-island','p1');put(s,'island2','basic-island','p1');assert.ok(!playerView(s,'p1').legalCommands.some(c=>c.objectId==='trick'));addMana(s,'p1',1,{colors:['W']});assert.ok(Boolean(withTarget(playerView(s,'p1').legalCommands, 'target', (c) => c.objectId==='trick')));
});
