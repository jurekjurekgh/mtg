import {targetCommandForSelection} from '../src/protocol/target-choice.js';
// PMSSB-93: pomiar rzeczywistych ofert/wyborów, nie ocena przez samą liczbę punktów.
// Plansze syntetyczne; kolorowa pula wszechkolorowa oznacza pełną elastyczność
// już wyprodukowanej many, NIE symuluje źródeł ani przyszłej krzywej many.
import { stan, decyzja, opisStanu } from './pmssb92-batch75-sonda.mjs';
import { addMana } from '../src/engine/resources.js';
import { execute, addObject } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
const registry = createCardRegistry();

const card=(id,karta,gracz='p1')=>({id,karta,gracz});
const piker=()=>card('foe','goblin-piker','p2');
const wizard=()=>card('friend','fugitive-wizard');
const specs=[
 {id:'voice-early',card:'tormenting-voice',mana:2,hand:[card('extra','basic-mountain')]},
 {id:'voice-no-discard',card:'tormenting-voice',mana:2},
 {id:'dwarves-alone',card:'seven-dwarves',mana:2},
 {id:'dwarves-friends',card:'seven-dwarves',mana:2,board:[card('friend','seven-dwarves'),card('friend2','seven-dwarves'),card('enemy','seven-dwarves','p2')]},
 {id:'halberdier-early',card:'keldon-halberdier',mana:1},
 {id:'halberdier-main2',card:'keldon-halberdier',mana:1,step:'main2'},
 {id:'halberdier-full',card:'keldon-halberdier',mana:5,board:[piker()]},
 {id:'banner-early',card:'jeskai-banner',mana:3},
 {id:'banner-draw-main',card:null,mana:3,board:[card('banner','jeskai-banner')]},
 {id:'banner-draw-end',card:null,mana:3,board:[card('banner','jeskai-banner')],step:'end',active:'p2'},
 {id:'monoist-unopposed',card:'gravpack-monoist',mana:3},
 {id:'monoist-vs-creature',card:'gravpack-monoist',mana:3,board:[piker()]},
 {id:'reflexes-own-main',card:'riverguards-reflexes',mana:2,board:[wizard(),piker()]},
 {id:'reflexes-own-end',card:'riverguards-reflexes',mana:2,board:[wizard(),piker()],step:'end',active:'p2'},
 {id:'flames-two-targets',card:'flames-of-the-firebrand',mana:3,board:[piker(),card('foe2','fugitive-wizard','p2')]},
 {id:'flames-lethal-player',card:'flames-of-the-firebrand',mana:3,board:[piker()],life2:3},
 {id:'wizard-early',card:'fugitive-wizard',mana:1},
 {id:'wizard-competition',card:'fugitive-wizard',mana:2,hand:[card('dwarves','seven-dwarves')]},
 {id:'pine-creature-main',card:'pinecone-strike',mana:2,board:[piker()]},
 {id:'pine-creature-end',card:'pinecone-strike',mana:2,board:[piker()],step:'end',active:'p2'},
 {id:'pine-two-objects',card:'pinecone-strike',mana:2,board:[piker(),card('food','token_food','p2')],tokens:['food']},
 {id:'pine-same-robot',card:'pinecone-strike',mana:2,board:[card('robot','token_robot','p2')],tokens:['robot']},
 {id:'pine-large-robot',card:'pinecone-strike',mana:2,board:[card('robot','token_robot','p2')],tokens:['robot'],counters:{robot:2}},
 {id:'pine-large-robot-end',card:'pinecone-strike',mana:2,step:'end',active:'p2',board:[card('robot','token_robot','p2')],tokens:['robot'],counters:{robot:2}},
 {id:'pine-own-food',card:'pinecone-strike',mana:2,board:[piker(),card('food','token_food')],tokens:['food']},
 {id:'pine-not-token',card:'pinecone-strike',mana:2,board:[card('artifact','jeskai-banner','p2')]},
 {id:'scheming-empty',card:'taigams-scheming',mana:2},
 {id:'scheming-pressure',card:'taigams-scheming',mana:2,board:[piker()],hand:[card('wizard','fugitive-wizard')]},
];
function makeScenario(a){
 const hand=[...(a.card?[card('spell',a.card)]:[]),...(a.hand??[])];
 const s=stan({krok:a.step??'main1',aktywny:a.active??'p1',priorytet:'p1',pole:(a.board??[]).filter(o => !(a.tokens??[]).includes(o.id)),reka:hand,zycie:{p1:20,p2:a.life2??20}});
 for(const id of a.tokens??[]){const spec=a.board.find(o=>o.id===id);const def=registry.get(spec.karta);addObject(s,{id,instanceId:`i-${id}`,cardId:spec.karta,ownerId:spec.gracz,controllerId:spec.gracz,zone:'battlefield',...gameObjectDataOf(def),types:def.types,subtypes:def.subtypes,keywords:def.keywords});const o=s.objects.get(id);s.objects.set(id,Object.freeze({...o,isToken:true,counters:{...(o.counters??{}),'+1/+1':a.counters?.[id]??0}}));}
 addMana(s,'p1',a.mana,{colors:['W','U','B','R','G']});
 return s;
}
export function measure(){return specs.map(a=>{
 const s=makeScenario(a);const d=decyzja(s);const offers=d.view.legalCommands;
 if(!offers.some(c=>c.type==='pass_priority')) throw Error(`${a.id}: brak pass`);
 if(a.card && !s.objects.get('spell')) throw Error(`${a.id}: brak karty`);
 if(a.tokens?.some(id=>!s.objects.get(id)?.isToken || !s.objects.get(id)?.types?.includes('Artifact')))throw Error(`${a.id}: błąd fixture tokena`);
 if(a.id==='pine-same-robot' && !offers.some(c=>c.modeIndex===2 && (c.targetChoice ? Boolean(targetCommandForSelection(c,['robot','robot'])) : c.targets?.[0]==='robot' && c.targets?.[1]==='robot')))throw Error('brak legalnej podwójnej oferty na token');
 for(const c of offers.filter(c=>['cast_spell','cast_permanent','suspend_card','activate_ability','play_land'].includes(c.type))){const result=execute(structuredClone(s),c);if(!result.ok)throw Error(`${a.id}: oferta ${JSON.stringify(c)} odrzucona: ${result.reason}`);}
 const selected=d.cmd;const announcement=({damageDivision,divisionChoice,...rest})=>JSON.stringify(rest);
 if(!offers.some(c=>JSON.stringify(c)===JSON.stringify(selected) || (c.divisionChoice&&announcement(c)===announcement(selected)) || (c.targetChoice&&JSON.stringify(targetCommandForSelection(c,selected.targets))===JSON.stringify(selected))))throw Error(`${a.id}: wybór bez odpowiadającego szablonu`);const result=execute(s,selected);
 if(!result.ok)throw Error(`${a.id}: wybrana oferta nie wykonuje się: ${result.reason}`);
 return {id:a.id,card:a.card??'jeskai-banner',context:opisStanu(makeScenario(a)),selected,chosen:d.wybrano,score:d.score,options:d.opcje,legalActions:offers.filter(c=>['cast_spell','cast_permanent','suspend_card','activate_ability','play_land','pass_priority'].includes(c.type)),executed:result.ok};
});}
if(import.meta.url===new URL(process.argv[1],`file://${process.cwd()}/`).href) console.log(JSON.stringify(measure(),null,2));
