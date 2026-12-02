// PMSSB-93: Taigam’s Scheming w zbudowanym artefakcie, pełny wizard surveil.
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
  for(let i=0;i<5;i++) put('lib-p1-'+i,['basic-island','basic-mountain','shock','goblin-piker','fugitive-wizard'][i],'p1','library');for(let i=0;i<15;i++) put('lib-p2-'+i,'basic-mountain','p2','library');
  put('scheme','taigams-scheming','p1','hand');
  
  addMana(s,'p1',2,{colors:['U']});rerender();return session.view();
 },
 snap() {
  const s=session.state;
  return {stack:s.zones.stack.map(id=>s.objects.get(id)),
    library:s.zones.library.filter(id=>s.objects.get(id)?.ownerId==='p1').map(id=>({id,cardId:s.objects.get(id).cardId})),hand:s.zones.hand.filter(id=>s.objects.get(id)?.ownerId==='p1').map(id=>s.objects.get(id).cardId),grave:s.zones.graveyard.filter(id=>s.objects.get(id)?.ownerId==='p1').map(id=>({id,cardId:s.objects.get(id).cardId})),pending:s.pendingSurveil,
    events:s.events.map(e=>({type:e.type,cardId:e.cardId,fizzled:e.fizzled}))};
 }
};`);
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push(String(e)));
const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost:8123/table?tester=1', pretendToBeVisual: true, virtualConsole: vc });
const { window: w } = dom; const doc = w.document;
w.confirm = () => true;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
await wait(100);
assert.ok(w.__p93fixture);
doc.querySelector('#seed').value = '93';
doc.querySelector('#new-game').click();
await wait(100);
const view=w.__p93fixture.setup();const buttons=[...doc.querySelectorAll('#actions button.action')].filter(b=>b.textContent.includes("Taigam's Scheming"));assert.equal(buttons.length,1);buttons[0].click();await wait(200);assert.equal(w.__p93fixture.snap().stack.length,1);
for(let i=0;i<25&&!w.__p93fixture.snap().pending;i++){if(doc.querySelector('#art-showcase').classList.contains('active'))doc.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));else if(doc.querySelector('#bot-move').classList.contains('active'))doc.querySelector('#bot-move-ok').click();else {const pass=[...doc.querySelectorAll('#actions button.action')].find(b=>/pass/i.test(b.textContent));assert.ok(pass);pass.click();}await wait(100);}
assert.equal(w.__p93fixture.snap().pending.objectIds.length,5);const action=[...doc.querySelectorAll('#actions button.action')].find(b=>b.textContent.includes('Surveil'));assert.ok(action);action.click();const modal=doc.querySelector('#choice-request');assert.ok(modal.classList.contains('active'));assert.equal(modal.querySelectorAll('.look-wizard-card').length,5);
function clickText(text){const button=[...modal.querySelectorAll('button.choice-request-option')].find(b=>b.textContent.includes(text));assert.ok(button,`${text} / ${modal.textContent}`);button.click();}
for(const choice of ['Na wierzch','Na cmentarz','Na wierzch','Na cmentarz','Na wierzch'])clickText(choice);
for(const name of ['Fugitive Wizard','Shock','Island'])clickText(name);
for(const name of ['Goblin Piker','Mountain'])clickText(name);
await wait(200);const done=w.__p93fixture.snap();assert.equal(done.pending,null);assert.deepEqual(JSON.parse(JSON.stringify(done.library.map(o=>o.cardId))),['fugitive-wizard','shock','basic-island']);assert.deepEqual(JSON.parse(JSON.stringify(done.grave.map(o=>o.cardId))),['goblin-piker','basic-mountain','taigams-scheming']);assert.deepEqual(JSON.parse(JSON.stringify(done.hand)),[]);assert.deepEqual(errors,[]);
console.log(JSON.stringify({cards:5,graveOrder:['goblin-piker','basic-mountain'],top:['fugitive-wizard','shock','basic-island'],drawn:0,runtimeErrors:0}));dom.window.close();
