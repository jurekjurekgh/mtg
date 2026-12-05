// Zgłoszenie N (2026-11-27): Fleeting Flight na Lurking Green Dragon
// pod Pacifism podczas ataku Gurmag Drowner — smok nie może blokować.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { put, game, addMana, playerView, execute } from './helpers/pmssb58.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { withTarget } from './helpers/target-offer.js';
import { traceOptions } from './helpers/trace-options.js';

function scene({ step = 'declare_blockers', aura = true, attacking = false, blocker = false } = {}) {
  const s = game({ step, active: 'p1', priority: 'p2' });
  put(s, 'dragon', 'lurking-green-dragon', 'p2', 'battlefield', { summoningSickness: false });
  if (aura) put(s, 'pacifism', 'pacifism', 'p1', 'battlefield', { kind: 'aura', attachedTo: 'dragon' });
  put(s, 'bard', 'inspiring-bard', 'p2', 'battlefield', { tapped: true, summoningSickness: false });
  put(s, 'drowner', 'gurmag-drowner', 'p1', 'battlefield', { tapped: true, summoningSickness: false });
  put(s, 'gate', 'manor-gate', 'p2', 'battlefield', { chosenColor: 'W' });
  put(s, 'flight', 'fleeting-flight', 'p2', 'hand');
  s.combat = { attackingPlayerId: attacking ? 'p2' : 'p1', defendingPlayerId: attacking ? 'p1' : 'p2',
    attackers: [attacking ? 'dragon' : 'drowner'], blockers: blocker ? new Map([['drowner', ['dragon']]]) : new Map(),
    blockedAttackers: blocker ? ['drowner'] : [], unblockedAttackers: blocker ? [] : [attacking ? 'dragon' : 'drowner'] };
  return s;
}
function decision(s) {
  const bot = createHeuristicBot({ seed: 7 });
  const view = playerView(s, 'p2');
  const cmd = bot.chooseCommand(view);
  const options = traceOptions(bot.trace().at(-1)) ?? [];
  const flight = options.find((o) => o.cmd.startsWith('cast_spell(flight->dragon'));
  assert.ok(flight, JSON.stringify(options));
  return { view, cmd, flight, options };
}
for (const step of ['declare_attackers', 'declare_blockers']) {
  test(`N/1: Pacifism blokuje blok, bot nie marnuje Fleeting Flight (${step})`, () => {
    const s = scene({ step });
    const { view, cmd, flight } = decision(s);
    const dragon = view.zones.battlefield.find((o) => o.id === 'dragon');
    assert.equal(dragon.cantBlock, true);
    assert.equal(dragon.cantAttackStatic, true);
    assert.ok(flight.score < 0, JSON.stringify({ cmd, flight }));
    assert.notEqual(cmd.type === 'cast_spell' && cmd.objectId === 'flight', true, JSON.stringify(cmd));
  });
}

test('N/2: jeśli smok może blokować atakującego, trik pozostaje grywalny', () => {
  const s = scene({ aura: false });
  const { cmd, flight } = decision(s);
  assert.ok(flight.score > 0, JSON.stringify({ cmd, flight }));
});

test('N/3: zatrzymany stwór bez aury nie jest niespodziewanym blokerem', () => {
  const s = scene({ aura: false });
  s.objects.set('dragon', Object.freeze({ ...s.objects.get('dragon'), detained: true, detainedUntilTurn: 5 }));
  const { view, cmd, flight } = decision(s);
  assert.equal(view.zones.battlefield.find((o) => o.id === 'dragon').cantBlock, true);
  assert.ok(flight.score < 0, JSON.stringify({ cmd, flight }));
});

test('N/4: własna aura zakazująca bloku nie tworzy niespodziewanego blokera', () => {
  const s = scene({ aura: true });
  s.objects.set('pacifism', Object.freeze({ ...s.objects.get('pacifism'), controllerId: 'p2', ownerId: 'p2' }));
  const { view, cmd, flight } = decision(s);
  assert.equal(view.zones.battlefield.find((o) => o.id === 'dragon').cantBlock, true);
  assert.ok(flight.score < 0, JSON.stringify({ cmd, flight }));
});

test('N/5: w turze przeciwnika zatrzymany smok nie zamyka gry atakiem', () => {
  const s = scene({ aura: false });
  s.objects.set('dragon', Object.freeze({ ...s.objects.get('dragon'), detained: true, detainedUntilTurn: 5 }));
  s.players = s.players.map((p) => p.id === 'p1' ? Object.freeze({ ...p, life: 5 }) : p);
  const { cmd, flight } = decision(s);
  assert.ok(flight.score < 0, JSON.stringify({ cmd, flight }));
});

test('N/6: prawdziwy Pacifism i prawdziwa deklaracja ataku — bieżąca wersja bota nie rzuca', () => {
  const s = game({ step: 'main1', active: 'p1' });
  s.pendingMulligans = [];
  put(s, 'dragon', 'lurking-green-dragon', 'p2', 'battlefield', { summoningSickness: false });
  put(s, 'bard', 'inspiring-bard', 'p2', 'battlefield', { tapped: true, summoningSickness: false });
  put(s, 'drowner', 'gurmag-drowner', 'p1', 'battlefield', { summoningSickness: false });
  put(s, 'gate', 'manor-gate', 'p2', 'battlefield', { chosenColor: 'W' });
  put(s, 'flight', 'fleeting-flight', 'p2', 'hand');
  put(s, 'aura', 'pacifism', 'p1', 'hand');
  addMana(s, 'p1', 2, { colors: ['W'] });
  const cast = withTarget(playerView(s, 'p1').legalCommands, 'dragon', (c) => c.type === 'cast_permanent' && c.objectId === 'aura', 0);
  assert.ok(cast); assert.equal(execute(s, cast).ok, true);
  const pass = () => {
    const cmd = playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority');
    assert.ok(cmd); assert.equal(execute(s, cmd).ok, true);
  };
  pass(); pass();
  assert.ok([...s.objects.values()].some((o) => o.cardId === 'pacifism' && o.attachedTo === 'dragon'));
  for (let i = 0; s.turn.step !== 'declare_attackers' && i < 12; i += 1) pass();
  assert.equal(s.turn.step, 'declare_attackers');
  const attack = playerView(s, 'p1').legalCommands.find((c) => c.type === 'declare_attackers' && c.attackerIds.includes('drowner'));
  assert.ok(attack); assert.equal(execute(s, attack).ok, true);
  if (s.turn.priorityPlayerId !== 'p2') pass();
  const { cmd, flight } = decision(s);
  assert.ok(flight.score < 0, JSON.stringify({ cmd, flight }));
  assert.notEqual(cmd.type === 'cast_spell' && cmd.objectId === 'flight', true);
});

test('N/7: blokujący rzeczywiście w walce może nadal dostać trik', () => {
  const s = scene({ step: 'combat_damage', aura: false, blocker: true });
  const { cmd, flight } = decision(s);
  assert.ok(flight.score > 0, JSON.stringify({ cmd, flight }));
});

test('N/8: odkręcenie nie usuwa zakazu bloku — Dragonscale Boon też czeka', () => {
  const s = scene({ aura: false });
  s.objects.set('dragon', Object.freeze({ ...s.objects.get('dragon'), tapped: true, detained: true, detainedUntilTurn: 5 }));
  put(s, 'boon', 'dragonscale-boon', 'p2', 'hand');
  addMana(s, 'p2', 4, { colors: ['G'] });
  const bot = createHeuristicBot({ seed: 7 });
  const cmd = bot.chooseCommand(playerView(s, 'p2'));
  const result = traceOptions(bot.trace().at(-1)).find((o) => o.cmd.startsWith('cast_spell(boon->dragon'));
  assert.ok(result, JSON.stringify(traceOptions(bot.trace().at(-1))));
  assert.ok(result.score < 0, JSON.stringify({ cmd, result }));
});

test('N/9: po Fleeting Flight na realnego blokera bot rzeczywiście blokuje', () => {
  const s = game({ step: 'declare_attackers', active: 'p1', priority: 'p1' });
  s.pendingMulligans = [];
  put(s, 'druid', 'circle-of-the-land-druid', 'p2', 'battlefield', { summoningSickness: false });
  put(s, 'drowner', 'gurmag-drowner', 'p1', 'battlefield', { summoningSickness: false });
  put(s, 'flight', 'fleeting-flight', 'p2', 'hand');
  put(s, 'gate', 'manor-gate', 'p2', 'battlefield', { chosenColor: 'W' });
  const attack = playerView(s, 'p1').legalCommands.find((c) => c.type === 'declare_attackers' && c.attackerIds.includes('drowner'));
  assert.ok(attack); assert.equal(execute(s, attack).ok, true);
  const pass = () => {
    const cmd = playerView(s, s.turn.priorityPlayerId).legalCommands.find((c) => c.type === 'pass_priority');
    assert.ok(cmd); assert.equal(execute(s, cmd).ok, true);
  };
  pass();
  const bot = createHeuristicBot({ seed: 7 });
  const spell = bot.chooseCommand(playerView(s, 'p2'));
  assert.equal(spell.type, 'cast_spell', JSON.stringify(spell));
  assert.deepEqual(spell.targets, ['druid']);
  assert.equal(execute(s, spell).ok, true);
  pass(); pass(); pass(); pass();
  assert.equal(s.turn.step, 'declare_blockers');
  const block = bot.chooseCommand(playerView(s, 'p2'));
  assert.equal(block.type, 'declare_blockers', JSON.stringify(block));
  assert.deepEqual(block.assignments, { drowner: ['druid'] }, JSON.stringify(bot.trace().at(-1)));
  assert.equal(execute(s, block).ok, true);
  const lifeBefore = s.players.find((p) => p.id === 'p2').life;
  for (let i = 0; s.turn.step !== 'main2' && i < 16; i += 1) {
    const legal = playerView(s, s.turn.priorityPlayerId).legalCommands;
    const next = legal.find((c) => c.type === 'resolve_combat') ?? legal.find((c) => c.type === 'pass_priority');
    assert.ok(next, JSON.stringify({ step: s.turn.step, legal }));
    assert.equal(execute(s, next).ok, true);
  }
  assert.equal(s.turn.step, 'main2');
  assert.equal(s.players.find((p) => p.id === 'p2').life, lifeBefore);
  assert.equal(s.objects.get('druid')?.zone, 'battlefield');
  assert.equal(s.objects.get('druid')?.damage ?? 0, 0);
});

test('N/10: prewencja innego celu nie chroni ginącego blokera', () => {
  const s = game({ step: 'declare_blockers', active: 'p1', priority: 'p2' });
  put(s, 'druid', 'circle-of-the-land-druid', 'p2', 'battlefield', { summoningSickness: false });
  put(s, 'drowner', 'gurmag-drowner', 'p1', 'battlefield', { tapped: true, summoningSickness: false });
  s.combat = { attackingPlayerId: 'p1', defendingPlayerId: 'p2', attackers: ['drowner'], blockers: new Map(), blockedAttackers: [], unblockedAttackers: ['drowner'] };
  s.preventDamageThisTurn = [{ objectId: 'drowner', combatOnly: true }];
  const bot = createHeuristicBot({ seed: 7 });
  const cmd = bot.chooseCommand(playerView(s, 'p2'));
  assert.deepEqual(cmd.assignments, {}, JSON.stringify(bot.trace().at(-1)));
});
