// F9: legalna walka, fizyczna mana i kontrasty nieletalnego trybu.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,run,pass,decide,playerView} from './helpers/pmssb58.js';
function scene({blocker=null,enemy='woolly-loxodon',otherPermanent=false,otherHand=false}={}){
 const s=game({step:'declare_attackers',active:'p2'});put(s,'spell','pinecone-strike','p1','hand');put(s,'land1','basic-island','p1');put(s,'land2','basic-mountain','p1');
 if(blocker)put(s,'friend',blocker,'p1');if(otherPermanent)put(s,'banner','jeskai-banner','p1');if(otherHand)put(s,'extra','shock','p1','hand');
 put(s,'enemy',enemy,'p2','battlefield',{summoningSickness:false});run(s,{type:'declare_attackers',playerId:'p2',attackerIds:['enemy']});pass(s);return s;
}
const pineScore=d=>d.entry.options.find(x=>x.cmd==='cast_spell(spell->enemy,m0)')?.score;
test('F9: nieletalny chip bez bloku w izolowanej walce nie marnuje karty; ×0 przywraca poprzedni wybór',()=>{
 const s=scene(),d=decide(s);assert.equal(d.cmd.type,'pass_priority');assert.ok(pineScore(d)<0);const old=decide(s,{params:{isolatedCombatChipPenalty:0}});assert.equal(old.cmd.type,'cast_spell');assert.equal(pineScore(old),50);
});
test('F9: lethal i chip umożliwiający zabójstwo przez blok pozostają opłacalne',()=>{
 for(const options of [{enemy:'hill-giant'},{blocker:'woolly-loxodon'}]){const s=scene(options),d=decide(s);assert.equal(d.cmd.type,'cast_spell');assert.ok(pineScore(d)>0);run(s,d.cmd);for(let i=0;i<8&&s.zones.stack.length;i++)pass(s);if(options.blocker){while(s.turn.step!=='declare_blockers')pass(s);run(s,playerView(s,'p1').legalCommands.find(c=>c.type==='declare_blockers'&&c.assignments?.enemy?.includes('friend')));for(let i=0;i<16&&s.turn.step!=='end_of_combat';i++){const v=playerView(s,s.turn.priorityPlayerId);run(s,v.legalCommands.find(c=>c.type==='resolve_combat')??v.legalCommands.find(c=>c.type==='pass_priority'));}assert.notEqual(s.objects.get('enemy')?.zone,'battlefield');}else assert.notEqual(s.objects.get('enemy')?.zone,'battlefield');}
});
test('F9: zasoby inne niż podstawowe lądy albo dodatkowa karta nie uruchamiają wąskiego wyjątku',()=>{
 for(const opt of [{otherPermanent:true},{otherHand:true}]){const d=decide(scene(opt));assert.equal(pineScore(d),50);}
});
test('F9: cmentarz i rider innego typu nie przechodzą przez wyjątek',()=>{
 const grave=scene();put(grave,'old','shock','p1','graveyard');assert.equal(pineScore(decide(grave)),pineScore(decide(grave,{params:{isolatedCombatChipPenalty:0}})));
 const other=scene(),o=other.objects.get('spell');other.objects.set('spell',Object.freeze({...o,spell:{...o.spell,modes:o.spell.modes.map((m,i)=>i===0?{...m,effects:m.effects.map(e=>e.type==='exile_if_dies_this_turn'?{...e,type:'unknown_rider'}:e)}:m)}}));assert.equal(pineScore(decide(other)),pineScore(decide(other,{params:{isolatedCombatChipPenalty:0}})));
});
