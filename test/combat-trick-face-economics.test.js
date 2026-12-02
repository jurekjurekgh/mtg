// Q1b: nie zakaz pumpa w twarz, tylko timing i marginalny zysk za kartę.
import test from 'node:test';
import assert from 'node:assert/strict';
import {game, put, lands, run, pass, decide, playerView} from './helpers/pmssb58.js';
function scene(life = 17, cid = 'riverguards-reflexes') {
  const s = game({step: 'declare_attackers', lib: 20});
  put(s, 'players', 'thistledown-players', 'p1', 'battlefield', {summoningSickness: false});
  put(s, 'survivor', 'cautious-survivor', 'p1', 'battlefield', {summoningSickness: false});
  put(s, 'trick', cid, 'p1', 'hand');
  lands(s, 2, 'basic-plains'); lands(s, 2, 'basic-mountain');
  s.players[1].life = life;
  run(s, {type: 'declare_attackers', playerId: 'p1', attackerIds: ['players', 'survivor']});
  if (s.pendingTriggerTargets.length) run(s, {type: 'resolve_trigger_target', playerId: 'p1', targetId: 'survivor'});
  return s;
}
function blocks(s) {
  for (let i = 0; i < 12 && !playerView(s, s.turn.priorityPlayerId).legalCommands.some(c => c.type === 'declare_blockers'); i++) pass(s);
  run(s, {type: 'declare_blockers', playerId: 'p2', assignments: {}});
  if (s.turn.priorityPlayerId !== 'p1') pass(s);
  return s;
}
function hold(s) {
  const d = decide(s);
  assert.ok(d.view.legalCommands.some(c => c.objectId === 'trick'), 'legalność człowieka bez zmian');
  assert.ok(['pass_priority', 'resolve_combat'].includes(d.cmd.type), JSON.stringify(d.entry.options));
}
function damage(s, expected, cast = false) {
  if (cast) {
    const d = decide(s);
    assert.equal(d.cmd.objectId, 'trick', JSON.stringify(d.entry.options));
    run(s, d.cmd);
  }
  for (let i = 0; i < 30 && s.combat && s.status === 'active'; i++) {
    const v = playerView(s, s.turn.priorityPlayerId);
    run(s, v.legalCommands.find(c => c.type === 'resolve_combat') ?? v.legalCommands.find(c => c.type === 'pass_priority'));
  }
  assert.equal(s.players[1].life, expected);
}
test('seed194: czeka na własny untap i bloki zamiast zdradzać Reflexes na stosie Players', () => {
  const s = scene();
  assert.deepEqual(playerView(s, 'p1').zones.stack[0].targets, ['survivor']);
  hold(s);
});
test('po untapie bez stosu wciąż czeka na informację o blokach', () => {
  const s = scene(); pass(s); pass(s);
  assert.equal(s.zones.stack.length, 0);
  assert.equal(s.objects.get('survivor').tapped, false);
  hold(s);
});
test('seed194: 2 dodatkowe obrażenia nie kupują karty przy 17 życia i 7 już zapewnionych', () => {
  const s = blocks(scene()); hold(s); damage(s, 10);
  assert.ok(s.zones.hand.includes('trick'));
});
test('nieletalny face-pump nadal poprawny: ta sama karta realnie przyspiesza zegar przy 12 życia', () => {
  // Bez pumpa 7→5, z pumpem 9→3, nie lethal. Przyrost2 z pozostałych5
  // jest wart wydania zasobu wg istniejącej miary skalowalnego burnu.
  const s = blocks(scene(12)); damage(s, 3, true);
});
test('nonlethal: duży marginalny zysk Brute Force nie jest objęty zakazem face-pumpów', () => {
  const s = blocks(scene(17, 'brute-force')); damage(s, 7, true);
});
test('gdy bazowy atak już zabija, zachowuje trik zamiast dokładać overkill', () => {
  const s = blocks(scene(7)); hold(s); damage(s, 0);
});
test('lethal: liczy wszystkie atakujące i wspólny przyrost, nie sam cel pumpa', () => {
  const s = blocks(scene(9)); damage(s, 0, true);
});
