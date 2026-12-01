// F9: pomiar po deklaracji ataku; realne lądy, stos i obrażenia walki.
import assert from 'node:assert/strict';
import {game,put,run,pass,playerView,decide} from '../test/helpers/pmssb58.js';
function scene(blocker=false, enemy='woolly-loxodon') {
 const s=game({active:'p2',step:'declare_attackers'});
 put(s,'pine','pinecone-strike','p1','hand');put(s,'island','basic-island','p1');put(s,'mountain','basic-mountain','p1');
 if(blocker)put(s,'friend','woolly-loxodon','p1');
 put(s,'enemy',enemy,'p2','battlefield',{summoningSickness:false});
 run(s,{type:'declare_attackers',playerId:'p2',attackerIds:['enemy']});pass(s);
 assert.equal(s.turn.priorityPlayerId,'p1');return s;
}
function outcome(s,choice,block){const c=structuredClone(s);run(c,choice);
 for(let i=0;i<20 && c.zones.stack.length;i++)pass(c);
 for(let i=0;i<30 && c.turn.step!=='end_of_combat';i++) {
  const v=playerView(c,c.turn.priorityPlayerId);
  const cmd=(c.turn.step==='declare_blockers'&&c.turn.priorityPlayerId==='p1')
    ? v.legalCommands.find(x=>x.type==='declare_blockers' && (block?x.assignments?.enemy?.includes('friend'):Object.keys(x.assignments??{}).length===0))
    : v.legalCommands.find(x=>x.type==='resolve_combat')??v.legalCommands.find(x=>x.type==='pass_priority');
  run(c,cmd);
 }
 assert.equal(c.turn.step,'end_of_combat');
 return {life:c.players.find(p=>p.id==='p1').life,attackerOnBoard:c.objects.get('enemy')?.zone==='battlefield',attackerZone:[...c.objects.values()].find(o=>o.cardId===s.objects.get('enemy').cardId&&o.ownerId==='p2')?.zone,blockerOnBoard:!!c.objects.get('friend')&&c.objects.get('friend').zone==='battlefield',blockerDamage:c.objects.get('friend')?.damage??null,hand:c.zones.hand.filter(id=>c.objects.get(id)?.ownerId==='p1').map(id=>c.objects.get(id).cardId),lands:['island','mountain'].map(id=>({id,tapped:c.objects.get(id).tapped}))};
}
const cases=[{name:'nonlethal-no-block',block:false,enemy:'woolly-loxodon'},{name:'nonlethal-enable-block',block:true,enemy:'woolly-loxodon'},{name:'lethal-attacker',block:false,enemy:'hill-giant'}];
const scenes=cases.map(({name,block,enemy})=>{const s=scene(block,enemy),d=decide(s);const cast=d.view.legalCommands.find(x=>x.type==='cast_spell'&&x.objectId==='pine'&&x.modeIndex===0&&x.targets?.[0]==='enemy');const wait=d.view.legalCommands.find(x=>x.type==='pass_priority');assert.ok(cast&&wait);return {name,turn:{step:s.turn.step,active:s.turn.activePlayerId,priority:s.turn.priorityPlayerId},board:{attacker:enemy,blocker:block?'woolly-loxodon':null,life:20,lands:['Island','Mountain']},offers:d.view.legalCommands.filter(c=>['cast_spell','pass_priority'].includes(c.type)),selected:d.cmd,options:d.entry.options,castOutcome:outcome(s,cast,block),passOutcome:outcome(s,wait,block)};});
console.log(JSON.stringify({scope:'Legalny rzut w oknie po ataku; rywal pasuje; przy scenie bloku ręczny blok identyczny w obu klonach. Nie modeluje odpowiedzi.',scenes},null,2));
