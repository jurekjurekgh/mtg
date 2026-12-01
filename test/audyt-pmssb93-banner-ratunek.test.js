// PMSSB-93/F12: pro-player ma ostatnią główną fazę, by wykorzystać dobór.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {game,put,decide,run,pass} from './helpers/pmssb58.js';
function scene({step='main1',life=2,lib=20,enemy='goblin-piker',own=null,hand=null,lands=4,banner='jeskai-banner'}={}){
 const s=game({step,lib:0});s.players.find(p=>p.id==='p1').life=life;
 for(let i=0;i<lib;i++)put(s,`p1lib${i}`,i===0?'healer-of-the-glade':'basic-island','p1','library');
 for(let i=0;i<20;i++)put(s,`p2lib${i}`,'basic-island','p2','library');
 put(s,'banner',banner);['basic-island','basic-mountain','basic-plains','basic-forest'].slice(0,lands).forEach((cid,i)=>put(s,`land${i}`,cid));
 if(enemy)put(s,'enemy',enemy,'p2','battlefield',{summoningSickness:false});if(own)put(s,'own',own);if(hand)put(s,'hand',hand,'p1','hand');return s;
}
function bannerScore(s,params){return decide(s,{params}).entry.options.find(o=>o.cmd==='activate_ability(banner#1)')?.score;}
test('pusta ręka, brak blokerów i lethal następnego ataku: dobierz teraz, zagraj Healer, przeżyj',()=>{
 for(const step of ['main1','main2']){
  const s=scene({step}),d=decide(s);assert.equal(d.view.zones.hand.filter(x=>x.controllerId==='p1').length,0);assert.ok(!d.view.zones.library.some(x=>x.cardId));
  assert.equal(d.cmd.type,'activate_ability');assert.equal(d.cmd.objectId,'banner');assert.equal(d.cmd.abilityIndex,1);
  assert.equal(decide(s,{params:{lastChanceDrawBonus:0}}).cmd.type,'pass_priority');run(s,d.cmd);while(s.zones.stack.length)pass(s);
  const next=decide(s);assert.equal(next.cmd.type,'cast_permanent');assert.equal(s.objects.get(next.cmd.objectId).cardId,'healer-of-the-glade');run(s,next.cmd);while(s.zones.stack.length)pass(s);
  assert.equal(s.players.find(p=>p.id==='p1').life,5);assert.ok(s.zones.battlefield.some(id=>s.objects.get(id)?.cardId==='healer-of-the-glade'));
 }
});
test('granice: brak premii bez pilności, z ręką, ciałem, bez rezerwy, przy defenderze i pustej bibliotece',()=>{
 for(const args of [{life:3},{enemy:null},{own:'maritime-guard'},{hand:'basic-island'},{lands:3},{enemy:'kheru-dreadmaw'},{lib:0},{lib:4},{step:'upkeep'}]){
  const s=scene(args);const a=bannerScore(s),b=bannerScore(s,{lastChanceDrawBonus:0});assert.equal(a,b,JSON.stringify(args));
 }
});
test('×0 odtwarza scoring PRZED i samoistnie nie powoduje deck-outu',()=>{
 const s=scene();assert.equal(bannerScore(s,{lastChanceDrawBonus:0}),-10);assert.ok(bannerScore(s)>0);
 const empty=scene({lib:0});assert.equal(decide(empty).cmd.type,'pass_priority');
});

test('ten sam deskryptor działa dla Temur Banner bez znajomości wierzchu',()=>{
 const s=scene({banner:'temur-banner'});const d=decide(s);assert.equal(d.cmd.type,'activate_ability');assert.equal(d.cmd.abilityIndex,1);assert.equal(bannerScore(s,{lastChanceDrawBonus:0}),-10);assert.equal(bannerScore(s),4);
});
test('widoczny Shock ma pierwszeństwo, dwie wrogie kreatury nie mieszczą się w wąskiej regule',()=>{
 const withShock=scene({hand:'shock'});assert.equal(decide(withShock).cmd.type,'cast_spell');assert.equal(bannerScore(withShock),bannerScore(withShock,{lastChanceDrawBonus:0}));
 const two=scene();put(two,'other','goblin-piker','p2');assert.equal(bannerScore(two),bannerScore(two,{lastChanceDrawBonus:0}));
});
