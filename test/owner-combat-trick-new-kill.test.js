// Strażniki timingu CR510.4 i poprawnych zastosowań combat tricków.
// Nie wymagamy nowego zabójstwa: obrażenia gracza i ratunek też mają wartość.
import test from 'node:test';
import assert from 'node:assert/strict';
import {game, put, lands, decide, run, pass, playerView} from './helpers/pmssb58.js';

function scene({cid = 'riverguards-reflexes', defending = false,
  own = 'goblin-piker', enemy = 'hill-giant', life = 20, block = true,
  beforeBlocks = false, enemyPatch = {}} = {}) {
  const active = defending ? 'p2' : 'p1';
  const s = game({step: 'declare_attackers', active, lib: 20});
  put(s, 'ours', own, 'p1', 'battlefield', {summoningSickness: false});
  if (enemy) put(s, 'enemy', enemy, 'p2', 'battlefield', {summoningSickness: false, ...enemyPatch});
  put(s, 'trick', cid, 'p1', 'hand');
  for (const land of ['basic-plains', 'basic-forest', 'basic-mountain', 'basic-swamp']) lands(s, 2, land);
  s.players.find(p => p.id === 'p2').life = life;
  const attacker = defending ? 'enemy' : 'ours';
  run(s, playerView(s, active).legalCommands.find(c => c.type === 'declare_attackers'
    && c.attackerIds.length === 1 && c.attackerIds[0] === attacker));
  if (!beforeBlocks) {
    pass(s); pass(s);
    const blocker = defending ? 'ours' : 'enemy';
    run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find(c => c.type === 'declare_blockers'
      && (block && enemy ? c.assignments?.[attacker]?.includes(blocker) : Object.keys(c.assignments ?? {}).length === 0)));
  }
  if (s.turn.priorityPlayerId !== 'p1') pass(s);
  return s;
}
function hold(s) {
  const d = decide(s);
  assert.ok(d.view.legalCommands.some(c => c.objectId === 'trick'), 'czar nadal legalny dla człowieka');
  assert.notEqual(d.cmd.objectId, 'trick', JSON.stringify(d.entry.options));
}
function castAndResolve(s, d = decide(s)) {
  assert.equal(d.cmd.objectId, 'trick', JSON.stringify(d.entry.options));
  assert.deepEqual(d.cmd.targets, ['ours']);
  run(s, d.cmd);
  for (let i = 0; i < 12 && s.zones.stack.length; i++) pass(s);
  for (let i = 0; i < 24 && s.combat; i++) {
    const v = playerView(s, s.turn.priorityPlayerId);
    run(s, v.legalCommands.find(c => c.type === 'resolve_combat') ?? v.legalCommands.find(c => c.type === 'pass_priority'));
  }
  assert.ok(!s.zones.battlefield.includes('enemy'), 'nowe zabójstwo potwierdzone przez engine');
}

function afterFirstStrike(cid = 'riverguards-reflexes', normalRecipient = false) {
  // Syntetyczne P/T na rzeczywistych obiektach: 1/4 first strike vs 3/3.
  // Po pierwszym kroku wróg ma 1 obrażenie; sam first strike już nie uderzy.
  const s = game({step: 'declare_attackers', lib: 20});
  put(s, 'ours', 'goblin-piker', 'p1', 'battlefield', {power: normalRecipient ? 2 : 1, toughness: 4,
    keywords: normalRecipient ? [] : ['first_strike'], summoningSickness: false});
  put(s, 'enemy', 'hill-giant', 'p2', 'battlefield', normalRecipient ? {power: 1, toughness: 4, keywords: ['first_strike']} : {});
  put(s, 'trick', cid, 'p1', 'hand');
  lands(s, 2, 'basic-plains'); lands(s, 2, 'basic-mountain');
  if (cid === 'violent-urge') for (const [i, id] of ['goblin-piker', 'shock', 'taigams-scheming', 'basic-forest'].entries()) put(s, 'grave' + i, id, 'p1', 'graveyard');
  run(s, {type: 'declare_attackers', playerId: 'p1', attackerIds: ['ours']});
  pass(s); pass(s);
  run(s, {type: 'declare_blockers', playerId: 'p2', assignments: {ours: ['enemy']}});
  for (let i = 0; i < 8 && !playerView(s, s.turn.priorityPlayerId).legalCommands.some(c => c.type === 'resolve_combat'); i++) pass(s);
  run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find(c => c.type === 'resolve_combat'));
  assert.ok(s.pendingCombatSecondPass);
  assert.equal(s.objects.get('enemy').damage, normalRecipient ? 0 : 1);
  return s;
}

test('po pierwszym kroku obrażeń sam first strike nie kupuje drugiego uderzenia — zachowuje Reflexes', () => hold(afterFirstStrike()));
test('publiczny widok niesie snapshot pierwszego kroku bez referencji do stanu', () => {
  const s = afterFirstStrike(), v = playerView(s, 'p1'), foe = playerView(s, 'p2');
  assert.equal(v.combat.regularDamageOnly, true);
  assert.deepEqual(v.combat.firstStrikeAtStart, ['ours']);
  assert.deepEqual(foe.combat.firstStrikeAtStart, ['ours']);
  v.combat.firstStrikeAtStart.push('enemy');
  assert.deepEqual(s.combat.firstStrikeAtStart, ['ours']);
});
test('po pierwszym kroku nowe double strike ma wartość i daje rzeczywiste zabójstwo (anty-overfix)', () => {
  const s = afterFirstStrike('violent-urge');
  const d = decide(s);
  const option = d.entry.options.find(o => o.cmd === 'cast_spell(trick->ours)');
  assert.ok(option?.score > 0, JSON.stringify(d.entry.options));
  // Nie narzucamy nowej polityki „nowy kill musi zawsze wygrać”. W tej
  // fixture ma49 vs resolve_combat50 — ranking to odrębny problem ekonomii.
  // Sprawdzamy, że timing nie zeruje wartości double strike oraz engine
  // faktycznie wykonuje drugi cios; nie zmieniamy wag dla tego testu.
  const cmd = d.view.legalCommands.find(c => c.objectId === 'trick' && c.targets?.[0] === 'ours');
  castAndResolve(s, {cmd, entry: d.entry});
});

test('first strike nadany dopiero między krokami nie odbiera zwykłego uderzenia — snapshot, nie obecny keyword', () => {
  castAndResolve(afterFirstStrike('riverguards-reflexes', true));
});

// Te zastosowania nie mogą być wykluczone przez bezwzględne weto.
test('pump nieblokowanego atakującego jest poprawny: bot wykorzystuje lethal', () => {
  const s = scene({cid: 'brute-force', enemy: null, block: false, life: 3});
  const d = decide(s);
  assert.equal(d.cmd.objectId, 'trick');
  run(s, d.cmd);
  for (let i = 0; i < 20 && s.status === 'active'; i++) {
    const v = playerView(s, s.turn.priorityPlayerId);
    const cmd = v.legalCommands.find(c => c.type === 'resolve_combat') ?? v.legalCommands.find(c => c.type === 'pass_priority');
    if (!cmd) break;
    run(s, cmd);
  }
  assert.ok(s.players.find(p => p.id === 'p2').life <= 0, 'pump rzeczywiście kończy grę');
});
test('ratunek pumpem poza walką jest poprawny: odpowiedź na Shock zachowuje stwora', () => {
  const s = game({step: 'main', active: 'p2', lib: 20});
  put(s, 'ours', 'goblin-piker', 'p1');
  put(s, 'trick', 'brute-force', 'p1', 'hand');
  put(s, 'removal', 'shock', 'p2', 'hand');
  lands(s, 2, 'basic-mountain', 'p1'); lands(s, 2, 'basic-mountain', 'p2');
  run(s, playerView(s, 'p2').legalCommands.find(c => c.objectId === 'removal' && c.targets?.[0] === 'ours'));
  if (s.turn.priorityPlayerId !== 'p1') pass(s);
  const d = decide(s);
  assert.equal(d.cmd.objectId, 'trick');
  assert.deepEqual(d.cmd.targets, ['ours']);
  run(s, d.cmd);
  for (let i = 0; i < 12 && s.zones.stack.length; i++) pass(s);
  assert.ok(s.zones.battlefield.includes('ours'), 'stwór przeżywa rozstrzygnięcie removalu');
  assert.equal(s.objects.get('ours').damage, 2);
});
