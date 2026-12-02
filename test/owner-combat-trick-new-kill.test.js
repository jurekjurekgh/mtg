// Polityka właściciela 2026-12-02: combat trick kupuje NOWE zabójstwo
// wrogiego uczestnika walki, nie same obrażenia gracza ani samo przeżycie.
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
function castAndResolve(s) {
  const d = decide(s);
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

test('Reflexes: pusty stół wroga — nie rzuca przed blokami ani po pustej deklaracji, nawet na lethal gracza', () => {
  for (const beforeBlocks of [true, false]) for (const life of [17, 3]) {
    hold(scene({own: 'cautious-survivor', enemy: null, block: false, life, beforeBlocks}));
  }
});
test('Reflexes: przeciwnik dopiero wybierze blok — czeka zamiast zdradzać trik', () => hold(scene({beforeBlocks: true})));
test('Reflexes: nowy kill Gianta po rzeczywistym bloku — atak i obrona, wynik wykonany', () => {
  for (const defending of [false, true]) castAndResolve(scene({defending}));
});
test('rodzina: nie zużywa pumpa na nieblokowanego atakującego; przyrost obrażeń nie jest nowym zabójstwem', () => {
  for (const cid of ['brute-force', 'savage-surge', 'violent-urge']) hold(scene({cid, enemy: null, block: false}));
});
test('rodzina: nowy kill w rzeczywistej walce nie jest globalnie wyłączony', () => {
  for (const cid of ['brute-force', 'savage-surge', 'violent-urge']) castAndResolve(scene({cid, enemy: cid === 'violent-urge' ? 'maritime-guard' : 'hill-giant'}));
});
test('Reflexes: samo ratowanie własnego stwora / overkill już zabijanego wroga nie wystarcza', () => {
  hold(scene({own: 'hill-giant', enemy: 'hill-giant'}));
  hold(scene({own: 'hill-giant', enemy: 'goblin-piker'}));
});
test('Reflexes: brak nowego zabójstwa po ochronie, indestructible, prewencji lub regeneracji', () => {
  for (const enemyPatch of [{keywords: ['indestructible']}, {protectionFromColors: ['R']}]) hold(scene({enemyPatch}));
  const fog = scene(); fog.preventAllCombatDamage = true; hold(fog);
  const shield = scene(); shield.damageShields = [{targetId: 'enemy', remaining: 10}]; hold(shield);
  const regen = scene(); regen.regenerationShields = ['enemy']; hold(regen);
});

test('Reflexes: untap przyszłego blokera dopiero po ataku przeciwnika, z rzeczywistym nowym zabójstwem', () => {
  const s = scene({defending: true, beforeBlocks: true});
  s.objects.set('ours', Object.freeze({...s.objects.get('ours'), tapped: true}));
  const d = decide(s);
  assert.equal(d.cmd.objectId, 'trick'); run(s, d.cmd);
  for (let i = 0; i < 12 && s.zones.stack.length; i++) pass(s);
  assert.equal(s.objects.get('ours').tapped, false);
  for (let i = 0; i < 6 && !playerView(s, 'p1').legalCommands.some(c => c.type === 'declare_blockers'); i++) pass(s);
  run(s, playerView(s, 'p1').legalCommands.find(c => c.type === 'declare_blockers' && c.assignments?.enemy?.includes('ours')));
  for (let i = 0; i < 24 && s.combat; i++) {
    const v = playerView(s, s.turn.priorityPlayerId);
    run(s, v.legalCommands.find(c => c.type === 'resolve_combat') ?? v.legalCommands.find(c => c.type === 'pass_priority'));
  }
  assert.ok(!s.zones.battlefield.includes('enemy'));
});

test('bramka nie jest nową wagą: ogromny bonus ratunku/untapu nie odblokowuje pustego ataku', () => {
  const s = scene({enemy: null, block: false});
  assert.notEqual(decide(s, {params: {tempPumpStackSaveBonus: 1_000_000}}).cmd.objectId, 'trick');
});

test('darmowy rzut z ręki nie omija polityki zachowania combat tricka', () => {
  for (const block of [false, true]) {
    const s = scene({block});
    s.pendingHandFreeCast = {playerId: 'p1', sourceId: 'baral', sourceCardId: 'baral-and-kari-zev',
      cardTypes: ['Instant'], maxManaValue: 4, elseEffect: null, restorePriorityTo: 'p1'};
    const d = decide(s);
    assert.equal(d.cmd.type, 'resolve_hand_free_cast');
    if (block) {
      assert.equal(d.cmd.objectId, 'trick');
      assert.deepEqual(d.cmd.targets, ['ours']);
      run(s, d.cmd);
    } else assert.equal(d.cmd.decline, true);
  }
});

test('zakończona walka nie uzasadnia triku mimo pozostawionej mapy uczestników w widoku', () => {
  const s = scene();
  const d = decide(s), view = {...d.view, turn: {...d.view.turn, step: 'end_of_combat'}};
  assert.notEqual(decide(s, {view}).cmd.objectId, 'trick');
});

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
test('po pierwszym kroku nowe double strike nadal kupuje rzeczywiste zabójstwo (anty-overfix)', () => {
  const s = afterFirstStrike('violent-urge');
  castAndResolve(s);
});

test('first strike nadany dopiero między krokami nie odbiera zwykłego uderzenia — snapshot, nie obecny keyword', () => {
  castAndResolve(afterFirstStrike('riverguards-reflexes', true));
});
