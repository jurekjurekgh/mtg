// F8: decyzja z rzeczywistą maną z lądów; test nie zna ukrytego wierzchu.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {game,put,playerView,run,decide} from './helpers/pmssb58.js';
function scene(n=1){const s=game({step:'main2',active:'p1',lib:0});put(s,'spell','taigams-scheming','p1','hand');put(s,'island','basic-island','p1');put(s,'mountain','basic-mountain','p1');for(let i=0;i<n;i++)put(s,`p1lib${i}`,'basic-swamp','p1','library');for(let i=0;i<10;i++)put(s,`p2lib${i}`,'basic-swamp','p2','library');return s;}
const castScore=d=>d.entry.options.find(o=>o.cmd==='cast_spell(spell->)')?.score;
test('F8: przy jednej karcie i braku innych zasobów bot nie pali surveil',()=>{
 const s=scene(),d=decide(s);assert.equal(d.cmd.type,'pass_priority',JSON.stringify(d.entry));assert.ok(castScore(d)<0);assert.equal(s.objects.get('island').tapped,false);assert.equal(s.objects.get('mountain').tapped,false);
});
test('F8: ×0 odtwarza rzut, 0 kart to pass, 2 i 5 kart dalej rzut',()=>{
 assert.equal(decide(scene(),{params:{pureSurveilLastCardPenalty:0}}).cmd.type,'cast_spell');assert.equal(decide(scene(0)).cmd.type,'pass_priority');for(const n of [2,5])assert.equal(decide(scene(n)).cmd.type,'cast_spell');
});
test('F8: drugi efekt, inna karta w ręce, grób lub niebanalny permanent wyłączają wyjątek',()=>{
 const mutations=[s=>put(s,'extra','shock','p1','hand'),s=>put(s,'grave','shock','p1','graveyard'),s=>put(s,'creature','fugitive-wizard','p1'),s=>{const o=s.objects.get('spell');s.objects.set('spell',Object.freeze({...o,spell:{...o.spell,effects:[...o.spell.effects,{type:'draw_cards',amount:1}]}}));}];
 for(const mutate of mutations){const s=scene();mutate(s);assert.equal(castScore(decide(s)),castScore(decide(s,{params:{pureSurveilLastCardPenalty:0}})));}
});
test('F8: na 5 kartach bot rzeczywiście rzuca i rozstrzyga surveil bez dobierania',()=>{
 const s=scene(5),d=decide(s);assert.equal(d.cmd.type,'cast_spell');run(s,d.cmd);
 for(let i=0;i<8&&s.zones.stack.length&&!s.pendingSurveil;i++)run(s,playerView(s,s.turn.priorityPlayerId).legalCommands.find(c=>c.type==='pass_priority'));
 assert.equal(s.pendingSurveil?.objectIds.length,5);const v=decide(s);assert.equal(v.cmd.type,'resolve_surveil');run(s,v.cmd);assert.equal(s.zones.hand.length,0);assert.equal(s.pendingSurveil,null);
});
test('F8: wynik nie zależy od niejawnej tożsamości ostatniej karty',()=>{
 const a=scene(),b=scene();const o=b.objects.get('p1lib0');b.objects.set('p1lib0',Object.freeze({...o,cardId:'shock'}));
 assert.equal(castScore(decide(a)),castScore(decide(b)));assert.equal(decide(b).cmd.type,'pass_priority');
});
