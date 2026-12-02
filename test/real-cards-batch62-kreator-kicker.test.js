// Batch 62 / T5 — kreator rzutu Chocobo Kick: trzeci wymiar „ląd do zwrotu"
// (koszt niemanowy kickera, CR 702.33a). Plan z KSZTAŁTU komend silnika
// (ADR 0002), zatwierdzenie zwraca komendę z legalCommands (L48).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMultiTargetWizard, renderDamageDivisionWizard } from '../src/table/choice-request.js';
import { multiTargetPlanOf, dividedCastPlanOf, commandForDivisionSelection } from '../src/table/multi-target.js';
import { commandOptionKey } from '../src/table/session.js';

function withMiniDom(run) {
  class MiniEl {
    constructor(tag) {
      this.tagName = tag; this.children = []; this.listeners = {};
      this.className = ''; this.text = ''; this.dataset = {}; this.disabled = false;
      this.style = {}; this.type = ''; this.checked = false;
      this.classList = { toggle: () => {}, add: () => {}, remove: () => {} };
    }
    set textContent(v) { this.text = String(v); this.children = []; }
    get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
    appendChild(c) { this.children.push(c); return c; }
    replaceChildren(...n) { this.children = n.flat(); }
    addEventListener(t, l) { (this.listeners[t] ??= []).push(l); }
    /**
     * Klik z natywną AKTYWACJĄ (jak w jsdomie Żywego Testera): klik w
     * `<input type=checkbox|radio>` przełącza zaznaczenie i ogłasza `change`;
     * klik w `<label>` trafia w jego ptaszek. M288/A — kreator wielocelowy
     * używa ptaszków `<input>` (takich samych jak wizard walki), więc klik
     * w wiersz MUSI coś znaczyć, inaczej test mierzy pustkę.
     */
    click() {
      const input = this.tagName === 'input' ? this
        : (this.children ?? []).find((c) => c.tagName === 'input') ?? null;
      if (input && (input.type === 'checkbox' || input.type === 'radio')) {
        if (input.disabled) return;
        input.checked = input.type === 'radio' ? true : !input.checked;
        for (const l of input.listeners.change ?? []) l({});
        return;
      }
      for (const l of this.listeners.click ?? []) l({});
    }
    fire(type, e = {}) { for (const l of this.listeners[type] ?? []) l(e); }
    all() { return [this, ...this.children.flatMap((c) => (c.all ? c.all() : [c]))]; }
    find(pred) { return this.all().find(pred); }
    findAll(pred) { return this.all().filter(pred); }
  }
  globalThis.document = globalThis.document ?? {};
  const old = globalThis.document.createElement;
  globalThis.document.createElement = (tag) => new MiniEl(tag);
  try { return run(new MiniEl('div')); } finally {
    if (old) globalThis.document.createElement = old; else delete globalThis.document.createElement;
  }
}


const kick = (mine, foe, land) => ({ type: 'cast_spell', playerId: 'p1', objectId: 'k', targets: [mine, foe], kicked: true, kickerLandId: land });
const CMDS = [kick('m1', 'f1', 'forest'), kick('m1', 'f1', 'island'), kick('m1', 'f2', 'forest'), kick('m1', 'f2', 'island'),
  kick('m2', 'f1', 'forest'), kick('m2', 'f1', 'island'), kick('m2', 'f2', 'forest'), kick('m2', 'f2', 'island')];
const VIEW = { players: [{ id: 'p1' }, { id: 'p2' }], zones: { battlefield: [] } };
const SESSION = { nameOf: (id) => id, nameOfObject: (id) => id, cardDetails: () => null };

test('B62/176 UI: plan wielocelowy dostaje wymiar kosztu z lądami z komend silnika', () => {
  const plan = multiTargetPlanOf(CMDS);
  assert.equal(plan.costKey, 'kickerLandId');
  assert.deepEqual(plan.costs, ['forest', 'island']);
  assert.match(plan.costLabel, /Zwrot lądu/);
  assert.equal(plan.slots.length, 2, 'dwie pozycje celu zostają');
  // Jeden ląd w całej grupie = brak wyboru, brak wymiaru.
  assert.equal(multiTargetPlanOf(CMDS.filter((c) => c.kickerLandId === 'forest')).costKey, undefined);
});

test('B62/176 UI: kreator wymaga wyboru lądu i oddaje komendę z DOKŁADNIE tym lądem', () => {
  withMiniDom((host) => {
    let done = null;
    renderMultiTargetWizard(host, {
      view: VIEW, session: SESSION, plan: multiTargetPlanOf(CMDS), commands: CMDS,
      sourceName: 'Chocobo Kick', slotLabels: ['twój stwór', 'stwór przeciwnika'],
      onComplete: (cmd) => { done = cmd; },
    });
    const labels = host.findAll((n) => String(n.className).includes('multi-target-slot-label')).map((n) => n.textContent);
    assert.ok(labels.some((l) => l.includes('Zwrot lądu')), `sekcja kosztu (${JSON.stringify(labels)})`);
    const confirm = host.find((n) => String(n.className).includes('multi-target-confirm'));
    const pick = (text, nth = 0) => host.findAll((n) => String(n.className).includes('multi-target-row'))
      .filter((row) => row.textContent.includes(text))[nth]
      .children.find((c) => String(c.tagName).toLowerCase() === 'input');
    pick('m2').click(); pick('f1').click();
    assert.ok(confirm.disabled, 'cele wybrane, ląd NIE — dalej wyłączone (nie wolno wybrać lądu za gracza)');
    const status = host.find((n) => String(n.className).includes('multi-target-status')).textContent;
    assert.match(status, /Zwrot lądu/);
    pick('island').click();
    assert.ok(!confirm.disabled, 'komplet wyborów odblokowuje Zatwierdź');
    confirm.click();
    assert.deepEqual([done.targets, done.kickerLandId], [['m2', 'f1'], 'island']);
  });
});

test('B62/176 UI: klucz opcji komendy rozróżnia wariant kicked i ląd (ptaszek wyciszenia, sonda)', () => {
  const keys = new Set([...CMDS, { ...CMDS[0], kicked: undefined, kickerLandId: undefined }].map(commandOptionKey));
  assert.equal(keys.size, 9, 'osiem wariantów kicked + zwykły rzut mają osobne klucze');
});

// ---- Fiery Justice: kreator podziału obrażeń przy rzucie (CR 601.2d) --------
const split = (...pairs) => ({ type: 'cast_spell', playerId: 'p1', objectId: 'fj', targets: ['p2'],
  damageDivision: pairs.map(([id, amount]) => ({ id, amount })) });
const DIV = [split(['a', 5]), split(['b', 5]), split(['a', 2], ['b', 3]), split(['a', 3], ['b', 2]), split(['a', 4], ['b', 1]), split(['a', 1], ['b', 4])];

test('B62/210 UI: plan podziału — kandydaci, suma i maks. celów z komend silnika', () => {
  const plan = dividedCastPlanOf(DIV);
  assert.deepEqual([plan.candidateIds, plan.total, plan.maxTargets, plan.targets], [['a', 'b'], 5, 2, ['p2']]);
  assert.equal(dividedCastPlanOf(DIV.slice(0, 1)), null, 'jedna komenda — bez kreatora');
  assert.equal(dividedCastPlanOf([...DIV, { ...DIV[0], targets: ['p3'] }]), null, 'dwóch przeciwników — zwykła lista');
  assert.equal(dividedCastPlanOf([...DIV, { type: 'pass_priority' }]), null, 'mieszana grupa');
});

test('B62/210 UI: kreator oddaje komendę z legalCommands dla wybranego podziału; niedozwolony podział = brak komendy', () => {
  assert.equal(commandForDivisionSelection(DIV, { targetIds: ['a', 'b'], amounts: [2, 3] }), DIV[2]);
  assert.equal(commandForDivisionSelection(DIV, { targetIds: ['b', 'a'], amounts: [3, 2] }), DIV[2], 'kolejność nieistotna');
  assert.equal(commandForDivisionSelection(DIV, { targetIds: ['a'], amounts: [3] }), null);
  withMiniDom((host) => {
    let done = null;
    const plan = dividedCastPlanOf(DIV);
    renderDamageDivisionWizard(host, {
      view: { players: [{ id: 'p1' }, { id: 'p2' }], zones: { battlefield: [] } }, session: SESSION,
      candidateIds: plan.candidateIds, total: plan.total, maxTargets: plan.maxTargets,
      onComplete: (r) => { done = commandForDivisionSelection(DIV, r); },
    });
    const plus = host.findAll((n) => String(n.className).includes('damage-wizard-plus'));
    const confirm = host.find((n) => String(n.className).includes('damage-division-confirm'));
    for (let i = 0; i < 3; i += 1) plus[0].click();
    for (let i = 0; i < 2; i += 1) plus[1].click();
    assert.ok(!confirm.disabled, '3 + 2 = 5 odblokowuje zatwierdzenie');
    confirm.click();
    assert.equal(done, DIV[3]);
  });
});

test('PMSSB93/F3: pełna oferta Flames zawiera 1+2; kreator potrafi też skonstruować komendę przy niepełnej próbce', async () => {
  const { stan } = await import('../tools/pmssb92-batch75-sonda.mjs');
  const { addMana } = await import('../src/engine/resources.js');
  const { playerView, execute } = await import('../src/engine/game-state.js');
  const s=stan({pole:[{id:'x',karta:'goblin-piker',gracz:'p2'},{id:'y',karta:'fugitive-wizard',gracz:'p2'},{id:'z',karta:'goblin-piker',gracz:'p2'}],reka:[{id:'flames',karta:'flames-of-the-firebrand'}]});
  addMana(s,'p1',3,{colors:['R']});
  const offers=playerView(s,'p1').legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='flames');
  const wanted=c=>c.damageDivision.length===2 && c.damageDivision.some(e=>e.id==='y'&&e.amount===1) && c.damageDivision.some(e=>e.id==='z'&&e.amount===2);
  assert.ok(offers.some(wanted),'podział należy do pełnej oferty');
  const partial=offers.filter(c=>!wanted(c));const plan=dividedCastPlanOf(partial);assert.ok(plan);
  withMiniDom(host=>{
    let done=null;renderDamageDivisionWizard(host,{view:playerView(s,'p1'),session:SESSION,candidateIds:plan.candidateIds,total:plan.total,maxTargets:plan.maxTargets,onComplete:r=>{done=commandForDivisionSelection(partial,r);}});
    const plus=host.findAll(n=>String(n.className).includes('damage-wizard-plus'));
    plus[plan.candidateIds.indexOf('y')].click();plus[plan.candidateIds.indexOf('z')].click();plus[plan.candidateIds.indexOf('z')].click();
    const confirm=host.find(n=>String(n.className).includes('damage-division-confirm'));assert.equal(confirm.disabled,false);confirm.click();
    assert.ok(done,'wybór nie musi być ziarnem');assert.deepEqual(done.damageDivision,[{id:'y',amount:1},{id:'z',amount:2}]);
    assert.ok(execute(s,done).ok);for(let i=0;i<8&&s.zones.stack.length;i++)assert.ok(execute(s,{type:'pass_priority',playerId:s.turn.priorityPlayerId}).ok);
    assert.equal(s.zones.stack.length,0);assert.notEqual(s.objects.get('y')?.zone,'battlefield');assert.notEqual(s.objects.get('z')?.zone,'battlefield');
  });
});

test('PMSSB93/F3: konstrukcja nie dopuszcza duplikatów, obcych kandydatów i złych kwot',()=>{
  for(const selection of [
    {targetIds:['a','a'],amounts:[2,3]}, {targetIds:['a','z'],amounts:[2,3]},
    {targetIds:['a','b'],amounts:[0,5]}, {targetIds:['a','b'],amounts:[2,2]},
    {targetIds:['a','b'],amounts:[2]}, {targetIds:['a','b'],amounts:[2,3.1]},
  ]) assert.equal(commandForDivisionSelection(DIV,selection),null,JSON.stringify(selection));
});

test('PMSSB93/F3: Fiery Justice zachowuje cel niepowiązany z podziałem i odrzuca niejednolity koszt',()=>{
 const seeds=[split(['a',5]),split(['b',5]),split(['a',4],['b',1])];
 const cmd=commandForDivisionSelection(seeds,{targetIds:['a','b'],amounts:[2,3]});
 assert.deepEqual(cmd,{...seeds[0],damageDivision:[{id:'a',amount:2},{id:'b',amount:3}]});
 const mixed=seeds.map((c,i)=>({...c,payAltCost:i===0}));
 assert.equal(dividedCastPlanOf(mixed),null,'wybór kosztu nie może zostać ukryty');
 assert.equal(commandForDivisionSelection(mixed,{targetIds:['a','b'],amounts:[2,3]}),null);
});

test('PMSSB93/F3: silnik ponownie waliduje nieaktualny cel i manę konstrukcyjnego rzutu', async()=>{
 const {stan}=await import('../tools/pmssb92-batch75-sonda.mjs');const {addMana}=await import('../src/engine/resources.js');const {playerView,execute}=await import('../src/engine/game-state.js');const {moveObjectDirectly}=await import('../src/engine/objects.js');
 const s=stan({pole:[{id:'x',karta:'goblin-piker',gracz:'p2'},{id:'y',karta:'fugitive-wizard',gracz:'p2'}],reka:[{id:'flames',karta:'flames-of-the-firebrand'}]});addMana(s,'p1',3,{colors:['R']});
 const offers=playerView(s,'p1').legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='flames');const cmd=commandForDivisionSelection(offers,{targetIds:['x','y'],amounts:[1,2]});assert.ok(cmd);
 const noMana=structuredClone(s);noMana.players[0].manaPool={};assert.equal(execute(noMana,cmd).ok,false);
 const noTarget=structuredClone(s);moveObjectDirectly(noTarget,'y','exile','ex-y');assert.equal(execute(noTarget,cmd).ok,false);
});
