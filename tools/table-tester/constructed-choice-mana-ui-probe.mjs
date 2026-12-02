// Q3e: pełna ścieżka wyboru spoza ziaren ORAZ płatności ze źródeł.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM,VirtualConsole} from 'jsdom';
let html=fs.readFileSync('dist/mtg-table.html','utf8');
const marker='  let session = null;';assert.equal(html.split(marker).length,2);
html=html.replace(marker,`${marker}
window.__paidChoiceFixture={
 setup(cid){const s=session.state;Object.assign(s,createGameState({seed:93,players:[{id:'p1'},{id:'p2'}]}));s.turn=jumpToStep(s.turn,'main1','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';
 function put(id,cid,pid,zone,patch={}){const d=registry.get(cid);addObject(s,{id,instanceId:'i-'+id,cardId:cid,controllerId:pid,ownerId:pid,zone,...gameObjectDataOf(d),types:d.types,subtypes:d.subtypes,keywords:d.keywords});if(Object.keys(patch).length)s.objects.set(id,Object.freeze({...s.objects.get(id),...patch}));}
 for(let i=0;i<15;i++)for(const pid of ['p1','p2'])put('lib-'+pid+i,'basic-mountain',pid,'library');
 put('spell',cid,'p1','hand');for(let i=0;i<4;i++)put('r'+i,'token_robot','p2','battlefield',{isToken:true});
 for(let i=0;i<4;i++)put('land'+i,i<2?'basic-mountain':'basic-forest','p1','battlefield');
 rerender();return session.view();},
 snap(){return {stack:session.state.zones.stack.map(id=>session.state.objects.get(id)),mana:session.state.players.find(p=>p.id==='p1').mana,tapped:session.state.zones.battlefield.filter(id=>id.startsWith('land')&&session.state.objects.get(id).tapped).length,events:session.state.events.map(e=>({type:e.type,reason:e.reason}))};}
};`);
const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(String(e)));
const dom=new JSDOM(html,{runScripts:'dangerously',url:'http://localhost:8123/table?tester=1',pretendToBeVisual:true,virtualConsole:vc});
const w=dom.window,doc=w.document,wait=ms=>new Promise(r=>setTimeout(r,ms));w.confirm=()=>true;
const clean=x=>JSON.parse(JSON.stringify(x));
try{
 await wait(100);doc.querySelector('#new-game').click();await wait(100);assert.ok(w.__paidChoiceFixture,JSON.stringify(errors));
 const results=[];
 for(const cid of ['pinecone-strike','flames-of-the-firebrand']){
  w.__paidChoiceFixture.setup(cid);const pine=cid==='pinecone-strike',name=pine?'Pinecone Strike':'Flames of the Firebrand';
  const button=[...doc.querySelectorAll('#actions button.action')].find(b=>b.textContent.includes(name));assert.ok(button);button.click();
  const modal=doc.querySelector('#choice-request');assert.ok(modal.classList.contains('active'));
  if(pine){for(const [role,index] of [[0,3],[1,2]]){const inputs=[...modal.querySelectorAll(`input[name="multi-target-slot-${role}"]`)];assert.equal(inputs.length,4);inputs[index].click();}
   modal.querySelector('.multi-target-confirm').click();
  }else{
   const rows=[...modal.querySelectorAll('.damage-wizard-row')];
   for(const [id,n] of [['r3',1],['r2',2]]){const row=rows.find(r=>r.querySelector('[data-object-id]')?.dataset.objectId===id);assert.ok(row);for(let i=0;i<n;i++)row.querySelector('.damage-wizard-plus').click();}
   modal.querySelector('.damage-division-confirm').click();
  }
  assert.equal(w.__paidChoiceFixture.snap().stack.length,0,'wybór nie rzuca przed płatnością');
  const mana=doc.querySelector('#mana-wizard');assert.ok(mana.classList.contains('active'),'realny kreator many, nie auto-tap lub gotowa pula');
  const cost=pine?2:3;
  for(let i=0;i<cost;i++){const source=mana.querySelector('.mana-wizard-source');assert.ok(source,`${cid}/${i}`);source.click();}
  await wait(100);const done=w.__paidChoiceFixture.snap();assert.equal(done.stack.length,1,`${cid}: opłacona komenda musi trafić na stos`);
  assert.equal(done.mana,0);assert.equal(done.tapped,cost);assert.ok(!done.events.some(e=>e.type==='command_rejected'));
  if(pine){assert.equal(done.stack[0].chosenMode,2);assert.deepEqual(clean(done.stack[0].chosenTargets),['r3','r2']);}
  else assert.deepEqual(clean(done.stack[0].damageDivision),[{id:'r2',amount:2},{id:'r3',amount:1}]);
  results.push({card:cid,manaSourcesTapped:cost,stack:1});
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({cases:results,runtimeErrors:errors.length}));
}finally{dom.window.close();}
