import test from 'node:test';
import assert from 'node:assert/strict';
import {game,put,addMana,playerView,execute} from './helpers/pmssb58.js';
import {chooseOneOrBothPlanOf,commandForChooseOneOrBoth,commandForDivisionSelection} from '../src/table/multi-target.js';
import {isWizardCommandLegal,finishWizardPayment} from '../src/table/mana-wizard.js';
function fixture(cid){
 const s=game();put(s,'spell',cid,'p1','hand');
 for(let i=0;i<3;i++)put(s,'r'+i,'token_robot','p2','battlefield',{isToken:true});
 addMana(s,'p1',5,{colors:['R']});
 const offers=()=>playerView(s,'p1').legalCommands.filter(c=>c.objectId==='spell');
 const cmd=cid==='pinecone-strike'
  ?commandForChooseOneOrBoth(chooseOneOrBothPlanOf(offers()),['r2','r1'])
  :commandForDivisionSelection(offers(),{targetIds:['r2','r1'],amounts:[1,2]});
 assert.ok(cmd);return {s,cmd,session:{view:()=>playerView(s,'p1'),apply:c=>execute(s,c)}};
}
test('kreator płatności akceptuje aktualny konstrukcyjny wybór Pinecone/Flames i faktycznie rzuca',()=>{
 for(const cid of ['pinecone-strike','flames-of-the-firebrand']){
  const {s,cmd,session}=fixture(cid);
  assert.equal(isWizardCommandLegal(session.view(),cmd),true,cid);
  const result=finishWizardPayment(session,{cmd});assert.equal(result.committed,true,cid);
  assert.equal(s.zones.stack.length,1);assert.equal(s.players.find(p=>p.id==='p1').mana,cid==='pinecone-strike'?3:2);
  const o=s.objects.get(s.zones.stack[0]);
  if(cid==='pinecone-strike'){assert.deepEqual(o.chosenTargets,['r2','r1']);assert.equal(o.chosenMode,2);}
  else assert.deepEqual(o.damageDivision,[{id:'r2',amount:1},{id:'r1',amount:2}]);
 }
});
test('płatność nie gubi innego trybu/kosztu ani nie przepuszcza nieaktualnego celu',()=>{
 for(const cid of ['pinecone-strike','flames-of-the-firebrand']){
  const {s,cmd,session}=fixture(cid),view=session.view();
  for(const changed of [{...cmd,payAltCost:true},{...cmd,objectId:'other'},
   ...(cid==='pinecone-strike'?[{...cmd,modeIndex:1}]:[{...cmd,damageDivision:[{id:'r2',amount:2}]}])])
   assert.equal(isWizardCommandLegal(view,changed),false);
  s.objects.set('r1',Object.freeze({...s.objects.get('r1'),keywords:['hexproof']}));
  assert.equal(isWizardCommandLegal(session.view(),cmd),false);
  const before=s.players.find(p=>p.id==='p1').mana;
  assert.equal(finishWizardPayment(session,{cmd}).committed,false);
  assert.equal(s.zones.stack.length,0);assert.equal(s.players.find(p=>p.id==='p1').mana,before);
 }
});
test('podział w płatności musi mieć legalną pulę, sumę, dodatnie całkowite kwoty i unikalne cele',()=>{
 const {session,cmd}=fixture('flames-of-the-firebrand');
 for(const damageDivision of [null,[],[{id:'r1',amount:3.5}],
  [{id:'r1',amount:0},{id:'r2',amount:3}],[{id:'r1',amount:1},{id:'r1',amount:2}],
  [{id:'unknown',amount:3}],[{id:'r1',amount:1},{id:'r2',amount:1}],
  [null]])assert.equal(isWizardCommandLegal(session.view(),{...cmd,damageDivision}),false);
});
