// Q1a: cele wybranego triggera są publiczne (CR603.3d/601.2c),
// nie tylko efekty i nie tylko cele czarów/aktywacji.
import test from 'node:test';
import assert from 'node:assert/strict';
import {game, put, run, pass, playerView} from './helpers/pmssb58.js';
import {queueTriggerToStack} from '../src/engine/triggers.js';

function attackTrigger() {
  const s = game({step: 'declare_attackers'});
  put(s, 'players', 'thistledown-players', 'p1', 'battlefield', {summoningSickness: false});
  put(s, 'survivor', 'cautious-survivor', 'p1', 'battlefield', {summoningSickness: false});
  put(s, 'kit', 'blade-blizzard-kitsune', 'p1');
  run(s, {type: 'declare_attackers', playerId: 'p1', attackerIds: ['players', 'survivor']});
  assert.ok(s.pendingTriggerTargets.length);
  const cmd = playerView(s, 'p1').legalCommands.find(c => c.type === 'resolve_trigger_target' && c.targetId === 'survivor');
  run(s, cmd);
  return s;
}

test('po rzeczywistym wyborze untapu oba widoki stosu znają zadeklarowany cel', () => {
  const s = attackTrigger();
  for (const pid of ['p1', 'p2']) {
    const entry = playerView(s, pid).zones.stack.find(o => o.trigger);
    assert.deepEqual(entry.abilityEffects, [{type: 'untap_permanent'}]);
    assert.deepEqual(entry.targets, ['survivor']);
  }
  assert.equal(s.objects.get('survivor').tapped, true);
  for (let i = 0; i < 8 && s.zones.stack.length; i++) pass(s);
  assert.equal(s.objects.get('survivor').tapped, false, 'rozstrzyga się właśnie zadeklarowany untap');
});
test('lista publicznych celów nie pozwala zmienić zapisanego wyboru ani widoku przeciwnika', () => {
  const s = attackTrigger(), mine = playerView(s, 'p1'), foe = playerView(s, 'p2');
  const entry = mine.zones.stack.find(o => o.trigger), other = foe.zones.stack.find(o => o.trigger);
  assert.deepEqual(entry.targets, ['survivor']);
  entry.targets.push('kit');
  assert.deepEqual(other.targets, ['survivor']);
  assert.deepEqual(s.objects.get(entry.id).triggerEntry.targets, ['survivor']);
});
test('wewnętrzny odbiorca efektu triggera bez target nie staje się pozornym celem w UI', () => {
  const s = game();
  const source = put(s, 'healer', 'healer-of-the-glade', 'p1');
  const ability = source.abilities.find(a => a.type === 'triggered');
  assert.ok(ability);
  assert.equal(ability.trigger.requiresTarget, undefined);
  queueTriggerToStack(s, ability, source, [source.id], []);
  for (const pid of ['p1', 'p2']) {
    const entry = playerView(s, pid).zones.stack.find(o => o.trigger);
    assert.ok(entry);
    assert.equal(entry.targets, undefined, 'gain life nie celuje w źródło');
  }
});
