import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { createSession, HUMAN_ID, BOT_ID } from '../src/table/session.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { addMana } from '../src/engine/resources.js';

const source = readFileSync(new URL('../src/table/main.js', import.meta.url), 'utf8');
function localFunction(name) {
  const from = source.indexOf(`  function ${name}(`);
  assert.notEqual(from, -1, `${name} w main.js`);
  const end = source.indexOf('\n  }', from);
  assert.ok(end > from);
  return source.slice(from, end + '\n  }'.length);
}
function realSession() {
  return createSession({
    seed: 348, registry: createCardRegistry(),
    decks: new Map([[HUMAN_ID, Array(20).fill('goblin-piker')], [BOT_ID, Array(20).fill('basic-forest')]]),
  });
}

for (const nextNeedsWizard of [false, true]) {
  test(`M348/A: przerwanie kreatora loguje i obsługuje nową komendę (nowy kreator: ${nextNeedsWizard})`, () => {
    // Prawdziwa sesja/log/mana; stubowane są tylko manipulacje DOM i wykonanie
    // kolejnego kroku UI. Legalność kosztów sprawdzają testy mana-wizard/engine.
    const session = realSession();
    addMana(session.state, HUMAN_ID, 1, { colors: ['R'] });
    const oldCard = session.view().zones.hand.find((o) => o.controllerId === HUMAN_ID);
    assert.ok(oldCard);
    const previous = { cmd: { type: 'cast_permanent', objectId: oldCard.id, playerId: HUMAN_ID } };
    const next = { type: 'cast_spell', playerId: HUMAN_ID, objectId: 'next' };
    const following = { cmd: next, totalNeeded: 3 };
    const before = session.debugFingerprint();
    const logCount = session.log.length;
    const calls = [];
    const ctx = createContext({ session, manaWizardDescriptor: previous });
    ctx.closeManaWizard = () => { calls.push('close'); ctx.manaWizardDescriptor = null; };
    ctx.manaWizardFor = (cmd) => {
      assert.equal(cmd, next);
      assert.equal(session.log.at(-1).kind, 'system');
      assert.match(session.log.at(-1).text, /Przerwano płatność many: Goblin Piker/);
      calls.push('plan');
      return nextNeedsWizard ? following : null;
    };
    ctx.playDirect = (cmd) => { assert.equal(cmd, next); calls.push('direct'); };
    // A2: play() woła też crewPlanFor (kreator załogi przed kreatorem
    // many) — M348 bada przerwanie kreatora MANY, więc załoga stubowana na null.
    // Batch 73 (audyt PR #185 F-6): play() woła również tapArtifactsPlanFor
    // (kreator „tapnij N innych artefaktów", Bladewheel Chariot) — ten sam stub.
    ctx.crewPlanFor = () => null;
    ctx.tapArtifactsPlanFor = () => null;
    // 2026-12-04 (PR #195): play() pyta też discardCostPlanOf (kreator kart
    // kosztu „discard N” z deskryptora `discardChoice`) — tu bez kosztu.
    ctx.discardCostPlanOf = () => null;
    ctx.paymentChoicePlanOf = () => null;
    ctx.sacrificeChoicePlanOf = () => null; // convoke/improvise (ziarno + pula, PR #195)
    ctx.targetChoicePlanOf = () => null;
    ctx.openManaWizard = (descriptor) => { assert.equal(descriptor, following); calls.push('open'); ctx.manaWizardDescriptor = descriptor; };
    const play = runInContext(`${localFunction('describeAbandonedCast')}\n${localFunction('play')}\nplay;`, ctx);
    assert.doesNotThrow(() => play(next), 'tablica session.log nie jest funkcją');
    assert.deepEqual(calls, ['close', 'plan', nextNeedsWizard ? 'open' : 'direct']);
    assert.equal(session.log.length, logCount + 1, 'dokładnie jeden wpis o anulowaniu');
    assert.ok(Array.isArray(session.log), 'czytelnicy nadal dostają tablicę');
    assert.equal(session.debugFingerprint(), before, 'samo przerwanie nie wydaje ani nie cofa many');
    assert.equal(ctx.manaWizardDescriptor, nextNeedsWizard ? following : null);
  });
}

test('M348/B: wpis systemowy ma jawne API i nie udaje zdarzenia silnika', () => {
  const session = realSession();
  const before = session.debugFingerprint();
  const count = session.log.length;
  assert.equal(typeof session.logSystem, 'function');
  session.logSystem('Komunikat interfejsu');
  // C (zgłoszenie 2026-09-20): wpis logu niesie dodatkowo numer tury i
  // aktywnego gracza (zakresy kopiowania w „Log partii"). Intencja strażnika
  // bez zmian: jawny kind 'system' i komunikat bez udawania zdarzenia silnika.
  const last = session.log.at(-1);
  assert.equal(last.kind, 'system');
  assert.equal(last.text, 'Komunikat interfejsu');
  assert.equal(last.turn, session.state.turn.number);
  assert.equal(last.playerId, session.state.turn.activePlayerId);
  assert.equal(session.log.length, count + 1);
  assert.equal(session.debugFingerprint(), before);
});

test('M348/C: bez poprzedniego kreatora nie ma anulowania ani próby logowania', () => {
  const session = realSession();
  const count = session.log.length;
  const calls = [];
  const cmd = { type: 'pass_priority', playerId: HUMAN_ID };
  // A2: jw. — play() woła crewPlanFor, stub na null (brak kreatora załogi);
  // F-6 (Batch 73): jw. dla tapArtifactsPlanFor (kreator tapnięcia N artefaktów).
  const ctx = createContext({ session, manaWizardDescriptor: null, manaWizardFor: () => null, playDirect: (c) => calls.push(c), crewPlanFor: () => null, tapArtifactsPlanFor: () => null, discardCostPlanOf: () => null, targetChoicePlanOf: () => null, paymentChoicePlanOf: () => null, sacrificeChoicePlanOf: () => null });
  const play = runInContext(`${localFunction('play')}\nplay;`, ctx);
  play(cmd);
  assert.deepEqual(calls, [cmd]);
  assert.equal(session.log.length, count);
});

test('Batch54 B5 UI: klik źródła w kreatorze przekazuje holdPriority aż do session.apply',()=>{
 const calls=[];let handlers;
 const ctx=createContext({
  HUMAN_ID,manaWizardDescriptor:{cmd:{type:'activate_ability',objectId:'knight'},costStr:'3G'},
  els:{manaWizardBody:{}},session:{view:()=>({legalCommands:[]}),nameOf:id=>id,apply:(cmd,options)=>{calls.push({cmd,options});return {ok:true};}},
  manaSourcesForPlayer:()=>[{id:'forest',cardId:'basic-forest'}],selfTapExclusionFor:()=>null,
  expandManaPool:()=>[],wizardProgress:()=>({done:false,remainingTotal:4,requirements:[['G']],untappedSources:[]}),
  renderManaWizard:(_el,_data,h)=>{handlers=h;},autosave:()=>{},rerender:()=>{},showBotMoves:()=>{},
 });
 // PR #177/B: `onTapSource` pyta teraz `manaSourceTapPlan` (źródło z kosztem
 // aktywacji otwiera kreator podrzędny) — dokładamy tę czystą funkcję do vm.
 runInContext(`${localFunction('playDirect')}\n${localFunction('restrictedSpellBlockedFor')}\n${localFunction('manaSourceTapPlan')}\n${localFunction('refreshManaWizard')}\nrefreshManaWizard();`,ctx);
 handlers.onTapSource('forest');
 assert.equal(calls.length,1);assert.equal(calls[0].cmd.type,'tap_for_mana');assert.equal(calls[0].options.holdPriority,true);
});
