// PMSSB-93/F7: zbudowany artefakt w jsdom, klik od panelu do resolution.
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
  put('flames','flames-of-the-firebrand','p1','hand');
  put('x','goblin-piker','p2','battlefield');put('y','fugitive-wizard','p2','battlefield');put('z','goblin-piker','p2','battlefield');
  addMana(s,'p1',3,{colors:['R']});rerender();return session.view();
 },
 snap() {
  const s=session.state;
  return {stack:s.zones.stack.map(id=>s.objects.get(id)),
    objects:[...s.objects.values()].filter(o=>['x','y','z'].includes(o.id)).map(o=>({id:o.id,zone:o.zone})),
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
const view = w.__p93fixture.setup();
const offers = view.legalCommands.filter(c => c.type === 'cast_spell' && c.objectId === 'flames');
assert.ok(offers.length > 2);
assert.ok(!offers.some(c => c.damageDivision.length === 2 && c.damageDivision.some(d => d.id === 'y' && d.amount === 1) && c.damageDivision.some(d => d.id === 'z' && d.amount === 2)), 'wybrany podział nie jest ziarnem ofert');
const buttons = [...doc.querySelectorAll('#actions button.action')].filter(b => b.textContent.includes('Flames of the Firebrand'));
assert.equal(buttons.length, 1, 'jedna akcja rzutu, nie lista ziaren');
assert.ok(buttons[0].classList.contains('choice-request-trigger'));
buttons[0].click();
assert.ok(doc.querySelector('#choice-request').classList.contains('active'));
function row(id) { return [...doc.querySelectorAll('#choice-request .damage-wizard-row')].find(r => r.querySelector(`[data-object-id="${id}"]`)); }
const y = row('y'), z = row('z'); assert.ok(y && z);
y.querySelector('.damage-wizard-plus').click();
z.querySelector('.damage-wizard-plus').click(); z.querySelector('.damage-wizard-plus').click();
const confirm = doc.querySelector('.damage-division-confirm');
assert.equal(confirm.disabled, false); confirm.click(); await wait(200);
const pending = w.__p93fixture.snap();
assert.equal(pending.stack.length, 1);
assert.deepEqual(JSON.parse(JSON.stringify(pending.stack[0].damageDivision)), [{id:'y',amount:1},{id:'z',amount:2}]);
assert.ok(!doc.querySelector('#choice-request').classList.contains('active'));
// Zamknięcie rzeczywistych warstw i oddanie priorytetu jak w Żywym Testerze.
for (let i=0; i<20 && w.__p93fixture.snap().stack.length; i++) {
 if (doc.querySelector('#art-showcase').classList.contains('active')) doc.dispatchEvent(new w.KeyboardEvent('keydown', {key:'Escape'}));
 else if (doc.querySelector('#bot-move').classList.contains('active')) doc.querySelector('#bot-move-ok').click();
 else {
  const pass = [...doc.querySelectorAll('#actions button.action')].find(b => /pass/i.test(b.textContent));
  assert.ok(pass, 'dostępny pass lub warstwa do zamknięcia'); pass.click();
 }
 await wait(100);
}
const final = w.__p93fixture.snap();
assert.equal(final.stack.length, 0, 'rzut rozstrzygnięty');
assert.ok(final.objects.some(o => o.id === 'x' && o.zone === 'battlefield'));
assert.ok(!final.objects.some(o => o.id === 'y' && o.zone === 'battlefield'));
assert.ok(!final.objects.some(o => o.id === 'z' && o.zone === 'battlefield'));
assert.ok(final.events.some(e => e.type === 'spell_resolved' && e.cardId === 'flames-of-the-firebrand' && !e.fizzled));
assert.deepEqual(errors, []);
console.log(JSON.stringify({ offers: offers.length, actionButtons: buttons.length, division: [{id:'y',amount:1},{id:'z',amount:2}], onStack:true, resolved:true, xSurvives:true, yAndZGone:true, runtimeErrors:errors.length }));
dom.window.close();
