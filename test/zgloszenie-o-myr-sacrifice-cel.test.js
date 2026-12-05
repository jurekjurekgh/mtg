// Zgłoszenie O: legalny wybór celu przed zapłatą kosztu nie oznacza, że
// cel pozostanie legalny w chwili rozstrzygnięcia (CR 602.2b, 608.2b).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { game, put, addMana, playerView, execute, decide, settle, run } from './helpers/pmssb58.js';
import { withTarget } from './helpers/target-offer.js';

function afterMyrCast() {
  const s = game({ active: 'p2' });
  s.pendingMulligans = [];
  put(s, 'myr', 'myr-scrapling', 'p2', 'hand');
  addMana(s, 'p2', 1);
  const cast = playerView(s, 'p2').legalCommands.find((c) => c.type === 'cast_permanent' && c.objectId === 'myr');
  run(s, cast);
  settle(s);
  const myr = [...s.objects.values()].find((o) => o.cardId === 'myr-scrapling' && o.zone === 'battlefield');
  assert.ok(myr);
  return { s, myr };
}

test('O/1: po wystawieniu bota nie poświęca Myra celując w niego samego', () => {
  const { s, myr } = afterMyrCast();
  const d = decide(s, { playerId: 'p2' });
  const self = d.entry.options.find((o) => o.cmd === `activate_ability(${myr.id}#0->${myr.id})`);
  assert.ok(self, JSON.stringify(d.entry.options));
  assert.ok(self.score < 0, JSON.stringify({ cmd: d.cmd, self }));
  assert.notEqual(d.cmd.type === 'activate_ability' && d.cmd.objectId === myr.id && d.cmd.targets?.includes(myr.id), true, JSON.stringify(d.cmd));
});

test('O/2: człowiek nadal może legalnie wskazać źródło i poświęcić je; zdolność wygasa', () => {
  const { s, myr } = afterMyrCast();
  const cmd = withTarget(playerView(s, 'p2').legalCommands, myr.id, (c) => c.type === 'activate_ability' && c.objectId === myr.id, 0);
  assert.ok(cmd);
  assert.equal(execute(s, cmd).ok, true);
  assert.equal(s.objects.get(myr.id)?.zone === 'battlefield', false);
  settle(s);
  const graveMyr = [...s.objects.values()].find((o) => o.cardId === 'myr-scrapling' && o.zone === 'graveyard');
  assert.ok(graveMyr);
  assert.equal(graveMyr.counters?.['+1/+1'] ?? 0, 0);
});

test('O/3: zdrowy Myr nie jest poświęcany natychmiast dla samego licznika', () => {
  const { s, myr } = afterMyrCast();
  put(s, 'ally', 'hill-giant', 'p2', 'battlefield', { summoningSickness: false });
  const d = decide(s, { playerId: 'p2' });
  assert.notEqual(d.cmd.type === 'activate_ability' && d.cmd.objectId === myr.id, true, JSON.stringify(d.entry));
  // Wciąż legalne dla gracza: koszt i efekt na innym stworze działają.
  const cmd = withTarget(playerView(s, 'p2').legalCommands, 'ally', (c) => c.type === 'activate_ability' && c.objectId === myr.id, 0);
  run(s, cmd);
  settle(s);
  assert.equal(s.objects.get('ally').counters?.['+1/+1'], 1);
});

function combatScene() {
  const s = game({ step: 'declare_attackers', active: 'p1' });
  s.pendingMulligans = [];
  s.players = s.players.map((p) => p.id === 'p2' ? { ...p, life: 3 } : p);
  put(s, 'myr', 'myr-scrapling', 'p2', 'battlefield', { summoningSickness: false });
  put(s, 'ally', 'hill-giant', 'p2', 'battlefield', { summoningSickness: false, tapped: true });
  put(s, 'attacker', 'hill-giant', 'p1', 'battlefield', { summoningSickness: false });
  run(s, playerView(s, 'p1').legalCommands.find((c) => c.type === 'declare_attackers' && c.attackerIds.includes('attacker')));
  for (let i = 0; s.turn.step !== 'declare_blockers' && i < 6; i += 1) {
    run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority'));
  }
  assert.equal(s.turn.step, 'declare_blockers');
  return s;
}

function shockScene(target) {
  const s = game({ active: 'p1' });
  s.pendingMulligans = [];
  put(s, 'myr', 'myr-scrapling', 'p2', 'battlefield', { summoningSickness: false });
  put(s, 'ally', 'hill-giant', 'p2', 'battlefield', { summoningSickness: false, damage: target === 'ally' ? 1 : 0 });
  put(s, 'shock', 'shock', 'p1', 'hand');
  addMana(s, 'p1', 1, { colors: ['R'] });
  run(s, withTarget(playerView(s, 'p1').legalCommands, target, (c) => c.type === 'cast_spell' && c.objectId === 'shock', 0));
  run(s, playerView(s, 'p1').legalCommands.find((c) => c.type === 'pass_priority'));
  assert.equal(s.turn.priorityPlayerId, 'p2');
  return s;
}

function sacrificeToAlly(s) {
  const d = decide(s, { playerId: 'p2' });
  assert.equal(d.cmd.type, 'activate_ability', JSON.stringify(d.entry));
  assert.equal(d.cmd.objectId, 'myr');
  assert.deepEqual(d.cmd.targets, ['ally'], JSON.stringify(d.entry));
  run(s, d.cmd);
}

test('O/4a: Myr blokuje śmiertelny atak, po czym przed obrażeniami poświęca się dla sojusznika', () => {
  const s = combatScene();
  const d = decide(s, { playerId: 'p2' });
  assert.equal(d.cmd.type, 'declare_blockers', JSON.stringify(d.entry));
  assert.deepEqual(d.cmd.assignments, { attacker: ['myr'] }, JSON.stringify(d.entry));
  run(s, d.cmd);
  if (s.turn.priorityPlayerId !== 'p2') run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority'));
  sacrificeToAlly(s);
  settle(s);
  assert.equal(s.objects.get('ally').counters?.['+1/+1'], 1);
  for (let i = 0; s.turn.step !== 'main2' && i < 16; i += 1) {
    const cmds = playerView(s, s.turn.priorityPlayerId).legalCommands;
    run(s, cmds.find((c) => c.type === 'resolve_combat') ?? cmds.find((c) => c.type === 'pass_priority'));
  }
  assert.equal(s.turn.step, 'main2');
  assert.equal(s.players.find((p) => p.id === 'p2').life, 3, 'atak pozostaje zablokowany');
});

test('O/4b: odpowiedź na śmiertelny Shock w Myra wzmacnia sojusznika', () => {
  const s = shockScene('myr');
  sacrificeToAlly(s);
  settle(s);
  assert.equal(s.objects.get('ally').counters?.['+1/+1'], 1);
  assert.ok([...s.objects.values()].some((o) => o.cardId === 'myr-scrapling' && o.zone === 'graveyard'));
});

test('O/4c: licznik ratuje większą kreaturę przed śmiertelnym Shockiem', () => {
  const s = shockScene('ally');
  sacrificeToAlly(s);
  settle(s);
  assert.equal(s.objects.get('ally').zone, 'battlefield');
  assert.equal(s.objects.get('ally').counters?.['+1/+1'], 1);
  assert.equal(s.objects.get('ally').damage, 3);
});

test('O/5: licznik ratuje blokującego sojusznika przed obrażeniami walki', () => {
  const s = game({ step: 'declare_attackers', active: 'p1' });
  s.pendingMulligans = [];
  s.players = s.players.map((p) => p.id === 'p2' ? { ...p, life: 3 } : p);
  put(s, 'myr', 'myr-scrapling', 'p2', 'battlefield', { summoningSickness: false, tapped: true });
  put(s, 'ally', 'hill-giant', 'p2', 'battlefield', { summoningSickness: false });
  put(s, 'attacker', 'hill-giant', 'p1', 'battlefield', { summoningSickness: false });
  run(s, playerView(s, 'p1').legalCommands.find((c) => c.type === 'declare_attackers' && c.attackerIds.includes('attacker')));
  for (let i = 0; s.turn.step !== 'declare_blockers' && i < 6; i += 1) run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority'));
  const block = playerView(s, 'p2').legalCommands.find((c) => c.type === 'declare_blockers' && c.assignments?.attacker?.includes('ally'));
  run(s, block);
  if (s.turn.priorityPlayerId !== 'p2') run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority'));
  sacrificeToAlly(s);
  settle(s);
  for (let i = 0; s.turn.step !== 'main2' && i < 16; i += 1) {
    const cmds = playerView(s, s.turn.priorityPlayerId).legalCommands;
    run(s, cmds.find((c) => c.type === 'resolve_combat') ?? cmds.find((c) => c.type === 'pass_priority'));
  }
  assert.equal(s.turn.step, 'main2');
  assert.equal(s.objects.get('ally').zone, 'battlefield');
  assert.equal(s.objects.get('ally').damage, 3);
  assert.equal(s.objects.get('ally').counters?.['+1/+1'], 1);
  assert.ok([...s.objects.values()].some((o) => o.cardId === 'hill-giant' && o.ownerId === 'p1' && o.zone === 'graveyard'));
});

test('O/6: licznik, który umożliwia natychmiastową wygraną, nie musi czekać na zagrożenie', () => {
  const { s } = afterMyrCast();
  s.players = s.players.map((p) => p.id === 'p1' ? { ...p, life: 4 } : p);
  put(s, 'ally', 'hill-giant', 'p2', 'battlefield', { summoningSickness: false });
  const d = decide(s, { playerId: 'p2' });
  assert.equal(d.cmd.type, 'activate_ability', JSON.stringify(d.entry));
  assert.deepEqual(d.cmd.targets, ['ally']);
  run(s, d.cmd); settle(s);
  assert.equal(s.objects.get('ally').counters?.['+1/+1'], 1);
});

test('O/7: nieśmiertelny Shock w większego stwora nie uzasadnia poświęcenia', () => {
  const s = shockScene('ally');
  s.objects.set('ally', Object.freeze({ ...s.objects.get('ally'), damage: 0 }));
  const d = decide(s, { playerId: 'p2' });
  assert.notEqual(d.cmd.type === 'activate_ability' && d.cmd.objectId === 'myr', true, JSON.stringify(d.entry));
});

test('O/8: Myr pod pełną prewencją obrażeń bojowych nie jest skazany przez blok', () => {
  const s = combatScene();
  s.preventAllCombatDamage = true;
  run(s, playerView(s, 'p2').legalCommands.find((c) => c.type === 'declare_blockers' && c.assignments?.attacker?.includes('myr')));
  if (s.turn.priorityPlayerId !== 'p2') run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority'));
  const d = decide(s, { playerId: 'p2' });
  assert.notEqual(d.cmd.type === 'activate_ability' && d.cmd.objectId === 'myr', true, JSON.stringify(d.entry));
});

test('O/9: tarcza wszystkich obrażeń chroniąca Myra przed Shockiem nie jest powodem poświęcenia', () => {
  const s = shockScene('myr');
  s.preventDamageThisTurn = [{ objectId: 'myr' }];
  const d = decide(s, { playerId: 'p2' });
  assert.notEqual(d.cmd.type === 'activate_ability' && d.cmd.objectId === 'myr', true, JSON.stringify(d.entry));
});

test('O/10: nie usuwa ostatniego blokera przed trample, gdy wtedy ginie gracz', () => {
  const s = combatScene();
  s.objects.set('attacker', Object.freeze({ ...s.objects.get('attacker'), keywords: ['trample'] }));
  run(s, playerView(s, 'p2').legalCommands.find((c) => c.type === 'declare_blockers' && c.assignments?.attacker?.includes('myr')));
  if (s.turn.priorityPlayerId !== 'p2') run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority'));
  const d = decide(s, { playerId: 'p2' });
  assert.notEqual(d.cmd.type === 'activate_ability' && d.cmd.objectId === 'myr', true, JSON.stringify(d.entry));
});

test('O/11: licznik nie musi ratować sojusznika chronionego przed Shockiem', () => {
  const s = shockScene('ally');
  s.preventDamageThisTurn = [{ objectId: 'ally' }];
  const d = decide(s, { playerId: 'p2' });
  assert.notEqual(d.cmd.type === 'activate_ability' && d.cmd.objectId === 'myr', true, JSON.stringify(d.entry));
});

test('O/12: koszt wybranego innego stwora: tylko poświęcony cel wygasa (syntetyczny widok)', () => {
  const s = game({ active: 'p2' });
  s.pendingMulligans = [];
  const myr = put(s, 'myr', 'myr-scrapling', 'p2', 'battlefield', { summoningSickness: false });
  put(s, 'ally', 'hill-giant', 'p2', 'battlefield', { summoningSickness: false });
  const ability = { ...myr.abilities[0], cost: { sacrificeCreature: true } };
  s.objects.set('myr', Object.freeze({ ...myr, abilities: [ability] }));
  const view = playerView(s, 'p2');
  const pass = view.legalCommands.find((c) => c.type === 'pass_priority');
  const command = (sacrificeCreatureId) => ({ type: 'activate_ability', playerId: 'p2', objectId: 'myr', abilityIndex: 0, sacrificeCreatureId, targets: ['ally'] });
  const d = decide(s, { playerId: 'p2', view: { ...view, legalCommands: [pass, command('ally'), command('myr')] } });
  const dead = d.entry.options.find((o) => o.cmd.includes('+sac:ally'));
  const live = d.entry.options.find((o) => o.cmd.includes('+sac:myr'));
  assert.equal(dead.score, -40, JSON.stringify(d.entry));
  assert.notEqual(live.score, -40, JSON.stringify(d.entry));
});

test('O/13: jeden utracony cel nie wygasza zdolności z drugim celem (syntetyczny widok)', () => {
  const s = shockScene('myr');
  const myr = s.objects.get('myr');
  const ability = { ...myr.abilities[0], effect: [myr.abilities[0].effect, { type: 'draw_cards', amount: 1 }] };
  s.objects.set('myr', Object.freeze({ ...myr, abilities: [ability] }));
  const view = playerView(s, 'p2');
  const pass = view.legalCommands.find((c) => c.type === 'pass_priority');
  const command = (targets) => ({ type: 'activate_ability', playerId: 'p2', objectId: 'myr', abilityIndex: 0, targets });
  const d = decide(s, { playerId: 'p2', view: { ...view, legalCommands: [pass, command(['myr']), command(['myr', 'ally'])] } });
  const dead = d.entry.options.find((o) => o.cmd === 'activate_ability(myr#0->myr)');
  const live = d.entry.options.find((o) => o.cmd === 'activate_ability(myr#0->myr+ally)');
  assert.equal(dead.score, -40, JSON.stringify(d.entry));
  assert.notEqual(live.score, -40, JSON.stringify(d.entry));
});

test('O/14: nawet zagrożony Myr nie celuje w siebie, gdy nie ma innego celu', () => {
  const s = game({ active: 'p1' });
  s.pendingMulligans = [];
  put(s, 'myr', 'myr-scrapling', 'p2', 'battlefield', { summoningSickness: false });
  put(s, 'shock', 'shock', 'p1', 'hand');
  addMana(s, 'p1', 1, { colors: ['R'] });
  run(s, withTarget(playerView(s, 'p1').legalCommands, 'myr', (c) => c.type === 'cast_spell' && c.objectId === 'shock', 0));
  run(s, playerView(s, 'p1').legalCommands.find((c) => c.type === 'pass_priority'));
  const d = decide(s, { playerId: 'p2' });
  const self = d.entry.options.find((o) => o.cmd === 'activate_ability(myr#0->myr)');
  assert.ok(self, JSON.stringify(d.entry));
  assert.ok(self.score < 0, JSON.stringify(d.entry));
  assert.equal(d.cmd.type, 'pass_priority', JSON.stringify(d.entry));
  settle(s);
  assert.ok([...s.objects.values()].some((o) => o.cardId === 'myr-scrapling' && o.zone === 'graveyard'));
});

test('O/15: licznik na własnym źródle nie ratuje go w walce, bo koszt już je usunął', () => {
  const s = combatScene();
  s.objects.set('attacker', Object.freeze({ ...s.objects.get('attacker'), power: 1 }));
  run(s, playerView(s, 'p2').legalCommands.find((c) => c.type === 'declare_blockers' && c.assignments?.attacker?.includes('myr')));
  if (s.turn.priorityPlayerId !== 'p2') run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority'));
  const d = decide(s, { playerId: 'p2' });
  const self = d.entry.options.find((o) => o.cmd === 'activate_ability(myr#0->myr)');
  assert.ok(self, JSON.stringify(d.entry));
  assert.equal(self.score, -40, JSON.stringify(d.entry));
});

test('O/16: licznik ratuje atakującego sojusznika przed obrażeniami walki', () => {
  const s = game({ step: 'declare_attackers', active: 'p2' });
  s.pendingMulligans = [];
  put(s, 'myr', 'myr-scrapling', 'p2', 'battlefield', { summoningSickness: false, tapped: true });
  put(s, 'ally', 'hill-giant', 'p2', 'battlefield', { summoningSickness: false });
  put(s, 'blocker', 'hill-giant', 'p1', 'battlefield', { summoningSickness: false });
  run(s, playerView(s, 'p2').legalCommands.find((c) => c.type === 'declare_attackers' && c.attackerIds.length === 1 && c.attackerIds.includes('ally')));
  for (let i = 0; s.turn.step !== 'declare_blockers' && i < 6; i += 1) run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority'));
  const block = playerView(s, 'p1').legalCommands.find((c) => c.type === 'declare_blockers' && c.assignments?.ally?.includes('blocker'));
  run(s, block);
  if (s.turn.priorityPlayerId !== 'p2') run(s, playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority'));
  sacrificeToAlly(s);
  settle(s);
  for (let i = 0; s.turn.step !== 'main2' && i < 16; i += 1) {
    const cmds = playerView(s, s.turn.priorityPlayerId).legalCommands;
    run(s, cmds.find((c) => c.type === 'resolve_combat') ?? cmds.find((c) => c.type === 'pass_priority'));
  }
  assert.equal(s.turn.step, 'main2');
  assert.equal(s.objects.get('ally').zone, 'battlefield');
  assert.equal(s.objects.get('ally').damage, 3);
  assert.equal(s.objects.get('ally').counters?.['+1/+1'], 1);
});
