// Q3d: zbudowany HTML, prawdziwe akcje→role→skonstruowany cast→engine.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM,VirtualConsole} from 'jsdom';
let html=fs.readFileSync('dist/mtg-table.html','utf8');
const marker='  let session = null;';assert.equal(html.split(marker).length,2);
html=html.replace(marker,`${marker}
window.__roleFixture={
 setup(kind){const s=session.state;Object.assign(s,createGameState({seed:93,players:[{id:'p1'},{id:'p2'}]}));s.turn=jumpToStep(s.turn,'main1','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';
 function put(id,cid,pid,zone,patch={}){const d=registry.get(cid);addObject(s,{id,instanceId:'i-'+id,cardId:cid,controllerId:pid,ownerId:pid,zone,...gameObjectDataOf(d),types:d.types,subtypes:d.subtypes,keywords:d.keywords});if(Object.keys(patch).length)s.objects.set(id,Object.freeze({...s.objects.get(id),...patch}));}
 for(let i=0;i<15;i++)for(const pid of ['p1','p2'])put('lib-'+pid+i,'basic-mountain',pid,'library');
 put('pine','pinecone-strike','p1','hand');
 if(kind==='food')put('food','token_food','p2','battlefield',{isToken:true});
 else for(let i=0;i<4;i++)put('r'+i,kind==='creatures'?'goblin-piker':'token_robot','p2','battlefield',{isToken:kind!=='creatures'});
 addMana(s,'p1',2,{colors:['R']});rerender();return session.view();},
 snap(){return {stack:session.state.zones.stack.map(id=>session.state.objects.get(id)),events:session.state.events.map(e=>({type:e.type,reason:e.reason}))};}
};`);
const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(String(e)));
const dom=new JSDOM(html,{runScripts:'dangerously',url:'http://localhost:8123/table?tester=1',pretendToBeVisual:true,virtualConsole:vc});
const w=dom.window,doc=w.document,wait=ms=>new Promise(r=>setTimeout(r,ms));w.confirm=()=>true;
const clean=x=>JSON.parse(JSON.stringify(x));
try{
 await wait(100);doc.querySelector('#new-game').click();await wait(100);assert.ok(w.__roleFixture,JSON.stringify(errors));
 const results=[];
 for(const [kind,picks,expectedMode,seeds] of [['robots',['r3','r2'],2,3],['robots',['r3','r3'],2,3],['creatures',['r3',null],0,1],['food',[null,'food'],1,1]]){
  const v=w.__roleFixture.setup(kind),os=v.legalCommands.filter(c=>c.objectId==='pine');assert.equal(os.length,seeds);
  const buttons=[...doc.querySelectorAll('#actions button.action')].filter(b=>b.textContent.includes('Pinecone Strike'));assert.equal(buttons.length,1);buttons[0].click();
  const modal=doc.querySelector('#choice-request');assert.ok(modal.classList.contains('active'));
  assert.equal(w.__roleFixture.snap().stack.length,0,'klik nie rzuca ziarna');
  const labels=[...modal.querySelectorAll('.multi-target-slot-label')].map(e=>e.textContent);assert.equal(labels.length,2);assert.ok(labels[0].includes('Obrażenia stwora'));assert.ok(labels[1].includes('Zniszcz token artefaktu'));
  const confirm=modal.querySelector('.multi-target-confirm');assert.ok(confirm);assert.equal(confirm.disabled,true,'zero ról nie rzuca czaru');
  picks.forEach((id,role)=>{if(id==null)return;
   const c=os.find(c=>c.targetChoice.roleIndices.includes(role)),position=c.targetChoice.roleIndices.indexOf(role);
   const index=c.targetChoice.slots[position].indexOf(id);assert.ok(index>=0);
   const input=[...modal.querySelectorAll(`input[name="multi-target-slot-${role}"]`)][index];
   assert.ok(input,`${kind}/${role}/${id}`);input.click();
  });
  assert.equal(confirm.disabled,false);confirm.click();await wait(100);
  const done=w.__roleFixture.snap();assert.equal(done.stack.length,1);assert.equal(done.stack[0].chosenMode,expectedMode);assert.deepEqual(clean(done.stack[0].chosenTargets),picks.filter(id=>id!=null));assert.ok(!done.events.some(e=>e.type==='command_rejected'));
  results.push({kind,seeds,selected:picks,mode:expectedMode});
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({cases:results,runtimeErrors:errors.length}));
}finally{dom.window.close();}
