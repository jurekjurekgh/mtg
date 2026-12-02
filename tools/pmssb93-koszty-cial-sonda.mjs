// PMSSB-93: rzeczywiste źródła i legalna oferta; syntetyczne stany, bez ukrytych kart rywala.
import assert from 'node:assert/strict';
import {game,put,playerView,decide,run,pass} from '../test/helpers/pmssb58.js';
const scenarios=[
 {id:'wizard-island-solo',hand:['fugitive-wizard'],lands:['basic-island']},
 {id:'wizard-vs-piker',hand:['fugitive-wizard','goblin-piker'],lands:['basic-island','basic-mountain']},
 {id:'wizard-vs-piker-pressure',hand:['fugitive-wizard','goblin-piker'],lands:['basic-island','basic-mountain'],enemy:'hill-giant'},
 {id:'monoist-alone',hand:['gravpack-monoist'],lands:['basic-swamp','basic-island','basic-mountain']},
 {id:'monoist-vs-giant',hand:['gravpack-monoist','hill-giant'],lands:['basic-swamp','basic-island','basic-mountain','basic-mountain']},
 {id:'monoist-vs-giant-ground',hand:['gravpack-monoist','hill-giant'],lands:['basic-swamp','basic-island','basic-mountain','basic-mountain'],enemy:'hill-giant'},
 {id:'banner-vs-monoist-3',hand:['jeskai-banner','gravpack-monoist'],lands:['basic-swamp','basic-island','basic-mountain']},
 {id:'banner-vs-monoist-3-pressure',hand:['jeskai-banner','gravpack-monoist'],lands:['basic-swamp','basic-island','basic-mountain'],enemy:'hill-giant'},
 {id:'keldon-five-unopposed',hand:['keldon-halberdier'],lands:['basic-mountain','basic-forest','basic-island','basic-swamp','basic-plains']},
 {id:'keldon-five-vs-giant',hand:['keldon-halberdier'],lands:['basic-mountain','basic-forest','basic-island','basic-swamp','basic-plains'],enemy:'hill-giant'},
 {id:'keldon-five-competition',hand:['keldon-halberdier','hill-giant'],lands:['basic-mountain','basic-forest','basic-island','basic-swamp','basic-plains'],enemy:'hill-giant'},
];
for(const spec of scenarios){const s=game({step:'main1',active:'p1',lib:20});s.players.find(p=>p.id==='p1').landPlays=0;
 for(const [i,cid] of spec.lands.entries())put(s,`land-${i}`,cid,'p1');for(const [i,cid] of spec.hand.entries())put(s,`hand-${i}`,cid,'p1','hand');if(spec.enemy)put(s,'enemy',spec.enemy,'p2');put(s,'hidden','basic-swamp','p2','hand');
 const d=decide(s);assert.equal(s.turn.activePlayerId,'p1');assert.equal(s.turn.step,'main1');assert.equal(s.players.find(p=>p.id==='p1').mana,0);assert.equal(s.zones.library.filter(id=>s.objects.get(id)?.ownerId==='p1').length,20);assert.equal(d.view.zones.hand.find(o=>o.id==='hidden')?.cardId,undefined);assert.ok(d.view.legalCommands.some(c=>JSON.stringify(c)===JSON.stringify(d.cmd)));const board=d.view.zones.battlefield.map(o=>({id:o.id,cardId:o.cardId,controllerId:o.controllerId,tapped:o.tapped,power:o.power,toughness:o.toughness}));const hands=d.view.zones.hand.map(o=>({id:o.id,cardId:o.cardId,ownerId:o.ownerId}));
 run(s,d.cmd);for(let i=0;i<10&&s.zones.stack.length;i++)pass(s);const after={battlefield:s.zones.battlefield.map(id=>({id,cardId:s.objects.get(id)?.cardId,controllerId:s.objects.get(id)?.controllerId,tapped:s.objects.get(id)?.tapped})),hand:s.zones.hand.filter(id=>s.objects.get(id)?.ownerId==='p1').map(id=>s.objects.get(id)?.cardId),stack:s.zones.stack.length};console.log(JSON.stringify({scenario:spec.id,turn:d.view.turn,board,hands,library:20,choice:d.cmd,trace:d.entry,after}));
}
