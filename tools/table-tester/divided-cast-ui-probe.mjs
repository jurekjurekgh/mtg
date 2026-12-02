// Q3c: zbudowany HTML, prawdziwe grupowanie→wizard→komenda→silnik.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM, VirtualConsole} from 'jsdom';
let html=fs.readFileSync('dist/mtg-table.html','utf8');
const marker='  let session = null;';assert.equal(html.split(marker).length,2);
html=html.replace(marker,`${marker}
window.__divisionFixture={
 setup(){const s=session.state;Object.assign(s,createGameState({seed:93,players:[{id:'p1'},{id:'p2'}]}));s.turn=jumpToStep(s.turn,'main1','p1');s.turn.activePlayerId=s.turn.priorityPlayerId='p1';
 function put(id,cid,pid,zone){const d=registry.get(cid);addObject(s,{id,instanceId:'i-'+id,cardId:cid,controllerId:pid,ownerId:pid,zone,...gameObjectDataOf(d),types:d.types,subtypes:d.subtypes,keywords:d.keywords});}
 for(let i=0;i<15;i++)for(const pid of ['p1','p2'])put('lib-'+pid+i,'basic-mountain',pid,'library');
 put('flames','flames-of-the-firebrand','p1','hand');for(let i=0;i<5;i++)put('c'+i,i===4?'seven-dwarves':'fugitive-wizard','p2','battlefield');addMana(s,'p1',3,{colors:['R']});rerender();return session.view();},
 snap(){return {stack:session.state.zones.stack.map(id=>session.state.objects.get(id)),events:session.state.events.map(e=>({type:e.type,reason:e.reason}))};}
};`);
const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(String(e)));
const dom=new JSDOM(html,{runScripts:'dangerously',url:'http://localhost:8123/table?tester=1',pretendToBeVisual:true,virtualConsole:vc});
const w=dom.window,doc=w.document,wait=ms=>new Promise(r=>setTimeout(r,ms));w.confirm=()=>true;
try{
 await wait(100);doc.querySelector('#new-game').click();await wait(100);
 assert.ok(w.__divisionFixture,JSON.stringify(errors));const v=w.__divisionFixture.setup(),offers=v.legalCommands.filter(c=>c.objectId==='flames');assert.equal(offers.length,1);
 const button=[...doc.querySelectorAll('#actions button.action')].find(b=>b.textContent.includes('Flames of the Firebrand'));assert.ok(button);button.click();
 const modal=doc.querySelector('#choice-request');assert.ok(modal.classList.contains('active'));
 const rows=[...modal.querySelectorAll('.damage-wizard-row')];assert.equal(rows.length,7);
 assert.equal(w.__divisionFixture.snap().stack.length,0,'klik nie rzuca automatycznie seedowej porcji3');
 const give=(id,n)=>{const row=rows.find(r=>r.querySelector('[data-object-id]')?.dataset.objectId===id);assert.ok(row,id);for(let i=0;i<n;i++)row.querySelector('.damage-wizard-plus').click();};
 give('c3',1);give('c4',2);const confirm=modal.querySelector('.damage-division-confirm');assert.equal(confirm.disabled,false);confirm.click();await wait(200);
 const done=w.__divisionFixture.snap();assert.equal(done.stack.length,1);assert.deepEqual(JSON.parse(JSON.stringify(done.stack[0].damageDivision)),[{id:'c3',amount:1},{id:'c4',amount:2}]);assert.ok(!done.events.some(e=>e.type==='command_rejected'));assert.deepEqual(errors,[]);
 console.log(JSON.stringify({seeds:1,candidates:rows.length,selected:done.stack[0].damageDivision,runtimeErrors:errors.length}));
}finally{dom.window.close();}
