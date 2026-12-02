// Replay 6 decyzji kolejności triggerów bez projekcji tie-audytu; tylko widok gracza.
import fs from 'node:fs';import assert from 'node:assert/strict';
import {runSimulation} from '../src/engine/simulation.js';import {createHeuristicBot} from '../src/controllers/heuristic-bot.js';import {parseDeckText} from '../src/cards/deck-text.js';import {createCardRegistry} from '../src/cards/card-data.js';import {setupCardMatch} from '../src/cards/materialize.js';
const reg=createCardRegistry();let count=0;
for(const [a,b,seed,pid,turns] of [['ravnica-wur','innistrad-wu',4011,'p2',[13]],['dominaria-wrg','mirrodin-wu',4013,'p1',[9]],['dominaria-ub','worek-mroczny',4012,'p2',[9,11,13]]]){
 const A=parseDeckText(fs.readFileSync(`decks/${a}.txt`,'utf8'),reg).cardIds,B=parseDeckText(fs.readFileSync(`decks/${b}.txt`,'utf8'),reg).cardIds;const state=setupCardMatch({seed,players:[{id:'p1'},{id:'p2'}],decks:new Map([['p1',A],['p2',B]]),registry:reg});const controllers=new Map();
 for(const [p,mine,other,n] of [['p1',A,B,1],['p2',B,A,2]]){const bot=createHeuristicBot({seed:seed+n,ownDeck:mine,opponentDeck:other,registry:reg});controllers.set(p,{chooseCommand(v,h){const cmd=bot.chooseCommand(v,h),e=bot.trace().at(-1);if(p===pid&&turns.includes(e.turn)&&cmd.type==='resolve_trigger_order'){const orders=v.legalCommands.filter(c=>c.type==='resolve_trigger_order');if(orders.length>1){count++;console.log(JSON.stringify({pair:[a,b],seed,player:p,turn:v.turn,players:v.players,board:v.zones.battlefield,hand:v.zones.hand,stack:v.zones.stack,orderDecision:v.pendingTriggerOrder,orders,chosen:cmd,trace:e}));}}return cmd;}});}
 runSimulation({state,controllers,maxCommands:8000});
}
assert.equal(count,6,`spodziewano 6 decyzji z oryginalnej próbki, otrzymano ${count}`);
