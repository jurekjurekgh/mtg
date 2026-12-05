import { traceOptions } from './trace-options.js';
// PMSSB-58: sceny rzeczywistego silnika; każda wykonana komenda jest sprawdzana.
import assert from 'node:assert/strict';
import {createGameState, addObject, playerView, execute} from '../../src/engine/game-state.js';
import {createCardRegistry, BLOOD_TOKEN_EFFECT, SPAWN_TOKEN_EFFECT} from '../../src/cards/card-data.js';
import {gameObjectDataOf} from '../../src/cards/materialize.js';
import {jumpToStep} from '../../src/engine/turn.js';
import {addMana} from '../../src/engine/resources.js';
import {createBattlefieldToken} from '../../src/engine/tokens.js';
import {createHeuristicBot} from '../../src/controllers/heuristic-bot.js';
import {targetCommandForSelection} from '../../src/protocol/target-choice.js';
import { variantOption } from './variant-label.js';
export {playerView, execute, addMana, BLOOD_TOKEN_EFFECT, SPAWN_TOKEN_EFFECT};
export const registry=createCardRegistry();
export function put(s,id,cid,pid='p1',zone='battlefield',patch={}){
 const d=registry.get(cid);assert.ok(d,cid);
 addObject(s,{id,instanceId:`i-${id}`,cardId:cid,controllerId:pid,ownerId:pid,zone,
  ...gameObjectDataOf(d),types:d.types,subtypes:d.subtypes,keywords:d.keywords});
 if(Object.keys(patch).length)s.objects.set(id,Object.freeze({...s.objects.get(id),...patch}));
 return s.objects.get(id);
}
export function game({step='main',active='p1',priority=active,lib=24,players=['p1','p2']}={}){
 const s=createGameState({seed:58,players:players.map(id=>({id}))});
 s.turn=jumpToStep(s.turn,step,active);s.turn.activePlayerId=active;s.turn.priorityPlayerId=priority;
 for(const pid of players)for(let i=0;i<lib;i++)put(s,`lib-${pid}-${i}`,'basic-swamp',pid,'library');
 return s;
}
export function creature(s,id,pid='p2',patch={}){
 const p=put(s,id,'maritime-guard',pid,'battlefield',{power:2,toughness:2,summoningSickness:false,...patch});return p;
}
export function lands(s,n,cid='basic-swamp',pid='p1',tapped=false){
 for(let i=0;i<n;i++)put(s,`land-${s.objects.size}-${i}`,cid,pid,'battlefield',{tapped});
}
export function token(s,effect=BLOOD_TOKEN_EFFECT,pid='p1'){return createBattlefieldToken(s,pid,effect);}
export function choices(s,pid=s.turn.priorityPlayerId){return playerView(s,pid).legalCommands;}
export function run(s,cmd){assert.ok(cmd,'oferta istnieje');const r=execute(s,cmd);assert.equal(r.ok,true,JSON.stringify(r.events));return r;}
export function pass(s){return run(s,choices(s).find(c=>c.type==='pass_priority'));}
export function settle(s,until=()=>false){
 for(let i=0;i<64;i++){
  if(until(s))return;
  const dec=choices(s).find(c=>c.type.startsWith('resolve_')&&c.type!=='resolve_combat');
  if(!s.zones.stack.length&&!dec)return;
  if(dec)run(s,dec);else pass(s);
 }
 assert.fail('limit rozstrzygania');
}
export function decide(s,{playerId=s.turn.priorityPlayerId,params,reg=registry,view=playerView(s,playerId),...rest}={}){
 const bot=createHeuristicBot({seed:58,params,registry:reg,...rest});const cmd=bot.chooseCommand(view);
 const entry=bot.trace().at(-1);
 // 2026-12-04 (PR #195): warianty walki spoza śladu (bot buduje jedną
 // deklarację) wyceniamy wprost — `variant(label)`.
 return {cmd,entry,scores:new Map(traceOptions(entry).map(x=>[x.cmd,x.score])),view,bot,variant:(label)=>variantOption(bot,view,entry.options,label)};
}
export function score(s,label,opts={}){
 const d=decide(s,opts);const found=[...d.scores].filter(([k])=>typeof label==='string'?k===label:label.test(k));
 if(found.length===0&&typeof label==='string'){const v=d.variant(label);if(v)return v.score;}
 // Decyzja właściciela 2026-12-04: rzut z ziarnem celów — wariant spoza
 // śladu budujemy z etykiety (`typ(obiekt->a+b)`, pusta pozycja = null)
 // i wyceniamy wprost (`scoreOf`), bez listy krotek.
 const m=found.length===0&&typeof label==='string'&&/^(cast_[a-z_]+)\(([^>-][^>]*?)->(.*)\)$/.exec(label);
 if(m){const seed=d.view.legalCommands.find(c=>c.type===m[1]&&c.objectId===m[2]&&c.targetChoice);
  if(seed){const cmd=targetCommandForSelection(seed,m[3].split('+').map(x=>x===''?null:x));if(cmd)return d.bot.scoreOf(d.view,cmd);}}
 assert.equal(found.length,1,`dokładnie jeden wynik ${label}: ${JSON.stringify([...d.scores])}`);return found[0][1];
}
export function variant(cid,patch){return {...registry,get:id=>id===cid?{...registry.get(id),...patch}:registry.get(id)};}
export function cast(s,cid,id='spell',pid='p1'){
 put(s,id,cid,pid,'hand');addMana(s,pid,registry.get(cid).manaCost,{colors:registry.get(cid).colors});
 const cmd=choices(s).find(c=>(c.type==='cast_permanent'||c.type==='cast_spell')&&c.objectId===id);run(s,cmd);return cmd;
}
/**
 * 2026-12-04 (PR #195): bot konstruuje JEDEN wariant zamiast wyliczać wszystkie,
 * więc ślad zawiera tylko warianty odwiedzone. Wycenę wskazanego wariantu
 * testy pobierają wprost: `castCmd` buduje jedną konkretną komendę z oferty
 * widoku (seed z `targetChoice` + wybrane cele), `scoreCmd` ją wycenia.
 */
export function castCmd(view,objectId,targets,{modeIndex}={}){
 const seeds=view.legalCommands.filter(c=>c.objectId===objectId&&(modeIndex===undefined||c.modeIndex===modeIndex));
 for(const seed of seeds){
  if(!seed.targetChoice){if(JSON.stringify(seed.targets??[])===JSON.stringify(targets))return seed;continue;}
  const cmd=targetCommandForSelection(seed,targets);if(cmd)return cmd;
 }
 assert.fail(`brak oferty ${objectId}->${targets.join('+')} m${modeIndex}`);
}
export function scoreCmd(s,cmd,{playerId=s.turn.priorityPlayerId,params,reg=registry,view=playerView(s,playerId),...rest}={}){
 return createHeuristicBot({seed:58,params,registry:reg,...rest}).scoreOf(view,cmd);
}
