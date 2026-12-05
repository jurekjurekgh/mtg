// Decyzja właściciela 2026-12-04 (PR #195): koszt „discard N” w każdym oknie
// rzutu (Baral, Vaan, Discover, grób, suspend, rebound) przychodzi jako JEDNO
// ziarno z deskryptorem `discardChoice`. Stół nie wykonuje ziarna z kartami
// domyślnymi — play() otwiera kreator kart, a komenda z wyboru wraca bez
// deskryptora (drugie wejście do play() idzie dalej zwykłą ścieżką).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { discardCostPlanOf, commandForEpicDiscardSelection } from '../src/table/multi-target.js';

const source = readFileSync(new URL('../src/table/main.js', import.meta.url), 'utf8');
function localFunction(name) {
  const from = source.indexOf(`  function ${name}(`);
  assert.notEqual(from, -1, `${name} w main.js`);
  return source.slice(from, source.indexOf('\n  }', from) + '\n  }'.length);
}

const seed = {
  type: 'resolve_hand_free_cast', playerId: 'p1', objectId: 'cr', cardId: 'cathartic-reunion', targets: [],
  discardCardIds: ['h1', 'h2'], discardChoice: { candidateIds: ['h1', 'h2', 'h3'], count: 2 },
};

test('plan kosztu z deskryptora: pula kart i liczba, wybór buduje komendę bez deskryptora', () => {
  const plan = discardCostPlanOf(seed);
  assert.deepEqual(plan.targets, ['h1', 'h2', 'h3']);
  assert.equal(plan.count, 2);
  assert.equal(discardCostPlanOf({ ...seed, discardChoice: undefined }), null);
  const { discardChoice: _d, ...template } = seed;
  assert.deepEqual(commandForEpicDiscardSelection([seed], ['h3', 'h1'], 2), { ...template, discardCardIds: ['h3', 'h1'] });
  assert.equal(commandForEpicDiscardSelection([seed], ['h1'], 2), null, 'za mało kart');
  assert.equal(commandForEpicDiscardSelection([seed], ['h1', 'x'], 2), null, 'karta spoza puli');
});

test('play(): ziarno z kosztem odrzucenia otwiera kreator kart, nie wykonuje kart domyślnych', () => {
  const calls = [];
  const ctx = createContext({
    session: {}, manaWizardDescriptor: null, discardCostPlanOf, targetChoicePlanOf: () => null, paymentChoicePlanOf: () => null, sacrificeChoicePlanOf: () => null,
    openDiscardCostWizard: (cmd, plan) => calls.push(['wizard', cmd, plan.count]),
    crewPlanFor: () => null, tapArtifactsPlanFor: () => null, manaWizardFor: () => null,
    playDirect: (cmd) => calls.push(['direct', cmd]),
  });
  const play = runInContext(`${localFunction('play')}\nplay;`, ctx);
  play(seed);
  assert.deepEqual(calls.map(([kind]) => kind), ['wizard']);
  const built = commandForEpicDiscardSelection([seed], ['h2', 'h3'], 2);
  play(built);
  assert.deepEqual(calls.map(([kind]) => kind), ['wizard', 'direct']);
  assert.equal(calls[1][1], built);
});
