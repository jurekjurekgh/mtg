// PMSSB-93: Pinecone, zbudowany artefakt w jsdom, klik od panelu do resolution.
// Scena jest syntetyczna: do HTML w PAMIĘCI wstrzykujemy mostek wyłącznie do
// ustawienia stanu i jego odczytu. Panel, grupowanie, modal, play i silnik
// działają jak w buildzie. Narzędzie wymaga npm ci w tools/table-tester.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';

const marker = '  let session = null;';
let html = fs.readFileSync('dist/mtg-table.html', 'utf8');
assert.equal(html.split(marker).length, 2, 'jedno miejsce mostka fixture');
html = html.replace(marker, `${marker}
window.__p93fixture = {
 setup() {
  const s = session.state;
  Object.assign(s, createGameState({seed:93, players:[{id:'p1'},{id:'p2'}]}));
  s.turn = jumpToStep(s.turn, 'main1', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  function put(id,cid,pid,zone) {
   const d=registry.get(cid);
   addObject(s,{id,instanceId:'i-'+id,cardId:cid,controllerId:pid,ownerId:pid,zone,...gameObjectDataOf(d),types:d.types,subtypes:d.subtypes,keywords:d.keywords});
  }
  for(const p of ['p1','p2']) for(let i=0;i<15;i++) put('lib-'+p+'-'+i,'basic-mountain',p,'library');
  put('pine','pinecone-strike','p1','hand');
  put('x','goblin-piker','p2','battlefield'); addObject(s,{id:'robot',instanceId:'i-robot',cardId:'token_robot',ownerId:'p2',controllerId:'p2',zone:'battlefield',kind:'creature',types:['Artifact','Creature'],power:2,toughness:2,abilities:[],keywords:[],subtypes:[]});s.objects.set('robot',Object.freeze({...s.objects.get('robot'),isToken:true}));
  addMana(s,'p1',2,{colors:['R']});rerender();return session.view();
 },
 snap() {
  const s=session.state;
  return {stack:s.zones.stack.map(id=>s.objects.get(id)),
    objects:[...s.objects.values()].filter(o=>['x','robot'].includes(o.id) || o.cardId==='goblin-piker').map(o=>({id:o.id,cardId:o.cardId,zone:o.zone})),
    events:s.events.map(e=>({type:e.type,cardId:e.cardId,fizzled:e.fizzled}))};
 }
};`);
async function probe(which) {
 const errors=[];const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(String(e)));
 const dom=new JSDOM(html,{runScripts:'dangerously',url:'http://localhost:8123/table?tester=1',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window,doc=w.document,wait=ms=>new Promise(r=>setTimeout(r,ms));w.confirm=()=>true;await wait(100);doc.querySelector('#seed').value='93';doc.querySelector('#new-game').click();await wait(100);
 const view=w.__p93fixture.setup();const offers=view.legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='pine');assert.equal(offers.length,5);
 const buttons=[...doc.querySelectorAll('#actions button.action')].filter(b=>b.textContent.includes('Pinecone Strike'));assert.equal(buttons.length,1);buttons[0].click();
 const modal=doc.querySelector('#choice-request');assert.ok(modal.classList.contains('active'));const confirm=modal.querySelector('.multi-target-confirm');assert.equal(confirm.disabled,true);
 function pick(slot,id){const row=[...modal.querySelectorAll('.multi-target-row')].find(r=>r.querySelector(`input[name="multi-target-slot-${slot}"]`)&&r.querySelector(`[data-card-id="${id}"]`));assert.ok(row,`${slot}:${id}`);row.querySelector('input').click();}
 if(which==='distinct'){pick(0,'x');pick(1,'robot');} else if(which==='same'){pick(0,'robot');pick(1,'robot');} else if(which==='damage'){pick(0,'x');} else if(which==='artifact'){pick(1,'robot');}
 assert.equal(confirm.disabled,false);confirm.click();await wait(200);let pending=w.__p93fixture.snap();assert.equal(pending.stack.length,1);const item=pending.stack[0];const expected={distinct:{mode:2,targets:['x','robot']},same:{mode:2,targets:['robot','robot']},damage:{mode:0,targets:['x']},artifact:{mode:1,targets:['robot']}}[which];
 assert.equal(item.chosenMode,expected.mode);assert.deepEqual(JSON.parse(JSON.stringify(item.chosenTargets)),expected.targets);
 for(let i=0;i<25&&w.__p93fixture.snap().stack.length;i++){if(doc.querySelector('#art-showcase').classList.contains('active'))doc.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));else if(doc.querySelector('#bot-move').classList.contains('active'))doc.querySelector('#bot-move-ok').click();else {const pass=[...doc.querySelectorAll('#actions button.action')].find(b=>/pass/i.test(b.textContent));assert.ok(pass);pass.click();}await wait(100);}
 const done=w.__p93fixture.snap();assert.equal(done.stack.length,0);assert.ok(done.events.some(e=>e.type==='spell_resolved'&&e.cardId==='pinecone-strike'&&!e.fizzled));
 assert.equal(done.objects.some(o=>o.id==='x'&&o.zone==='battlefield'),which==='same'||which==='artifact');assert.equal(done.objects.some(o=>o.id==='robot'&&o.zone==='battlefield'),which==='damage');assert.deepEqual(errors,[]);
 console.log(JSON.stringify({which,offers:offers.length,buttons:buttons.length,mode:expected.mode,targets:expected.targets,resolved:true,runtimeErrors:errors.length}));dom.window.close();
}
for(const which of ['distinct','same','damage','artifact'])await probe(which);
