/**
 * F13 (Żywy Tester, E4 po audycie PR #199): dwa zdania logu mijały się z grą.
 *
 *  A. Po wyborze »may not untap« (Entrancing Lyre) start tury był w strumieniu
 *     zdarzeń dwa razy — „Tura gracza Nieprzyjaciel ⏎ Tura gracza Nieprzyjaciel".
 *     Tak samo dublowały się zdjęte liczniki ogłuszenia.
 *  B. „Whenever equipped creature attacks, put a +1/+1 counter on it and tap up
 *     to one target creature" (Greatsword of Tyr) bez celu: log pisał „cel
 *     odrzucony, trigger bez efektu", a licznik zaraz potem lądował.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { describeGameEvent } from '../src/table/session.js';

const REG = createCardRegistry();
const HELPERS = { nameOf: (id) => REG.get(id)?.name ?? '?', nameOfObject: () => 'Obiekt' };
const opis = (e) => describeGameEvent(e, HELPERS, { p1: 'Ty', p2: 'Nieprzyjaciel' });

function gra(step, aktywny) {
  const s = createGameState({ seed: 3, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, step, aktywny);
  s.turn.activePlayerId = s.turn.priorityPlayerId = aktywny;
  return s;
}
function put(s, id, cardId, zone, kto, patch = {}) {
  const def = REG.get(cardId);
  addObject(s, {
    id, instanceId: `i-${id}`, cardId, controllerId: kto, ownerId: kto, zone,
    ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords,
  });
  s.objects.set(id, Object.freeze({ ...s.objects.get(id), summoningSickness: false, ...patch }));
}
const pas = (s) => {
  const r = execute(s, { type: 'pass_priority', playerId: s.turn.priorityPlayerId });
  assert.ok(r.ok, JSON.stringify(r.events));
};

test('F13/A: start tury po wyborze »may not untap« jest w strumieniu i wyniku komendy dokładnie raz', () => {
  const s = gra('end', 'p2');
  for (const pid of ['p1', 'p2']) for (let i = 0; i < 5; i += 1) put(s, `${pid}${i}`, 'hill-giant', 'library', pid);
  put(s, 'lira', 'entrancing-lyre', 'battlefield', 'p1', { tapped: true });
  put(s, 'ogl', 'hill-giant', 'battlefield', 'p1', { tapped: true, counters: { stun: 1 } });
  for (let i = 0; i < 4 && !s.pendingUntapChoice; i += 1) pas(s);
  assert.ok(s.pendingUntapChoice, 'przesłanka: czeka wybór odkręcania');
  const od = s.events.length;
  const r = execute(s, { type: 'resolve_untap_choice', playerId: 'p1', keepTappedIds: ['lira'] });
  assert.ok(r.ok);
  const nowe = s.events.slice(od);
  assert.equal(nowe.filter((e) => e.type === 'turn_started').length, 1);
  assert.equal(new Set(nowe).size, nowe.length, 'żadne zdarzenie nie jest wpisane dwa razy');
  assert.deepEqual(r.events, nowe, 'wynik komendy = strumień');
  assert.ok(nowe.some((e) => e.type === 'step_advanced' && e.step === 'upkeep'), 'kontrola: krok upkeep jest w strumieniu');
});

test('F13/B: „up to one target” bez celu — trigger idzie na stos, log nie mówi „bez efektu”', () => {
  const s = gra('declare_attackers', 'p1');
  put(s, 'att', 'hill-giant', 'battlefield', 'p1');
  put(s, 'miecz', 'greatsword-of-tyr', 'battlefield', 'p1', { attachedTo: 'att' });
  put(s, 'wrog', 'hill-giant', 'battlefield', 'p2');
  const atak = playerView(s, 'p1').legalCommands.find((c) => c.type === 'declare_attackers');
  assert.ok(execute(s, { ...atak, attackerIds: ['att'] }).ok);
  assert.equal(s.pendingTriggerTargets.length, 1, 'przesłanka: decyzja o opcjonalnym celu');
  const r = execute(s, { type: 'resolve_trigger_target', playerId: 'p1', targetId: null });
  assert.ok(r.ok, JSON.stringify(r.events));
  const e = r.events.find((x) => x.type === 'trigger_target_resolved');
  assert.equal(e.noEffect, false);
  assert.match(opis(e), / — bez opcjonalnego celu$/);
  pas(s); pas(s);
  assert.equal(s.objects.get('att').counters['+1/+1'], 1, 'licznik ląduje na nosicielu');
  assert.equal(s.objects.get('wrog').tapped, false, 'nikt nie jest tapnięty');
});

test('F13/B (anty-over-fix): odmowa „you may” nadal znaczy „trigger bez efektu”', () => {
  const s = gra('main1', 'p1');
  put(s, 'art', 'reclusive-artificer', 'hand', 'p1');
  put(s, 'wrog', 'hill-giant', 'battlefield', 'p2');
  for (let i = 0; i < 4; i += 1) put(s, `l${i}`, i % 2 ? 'basic-island' : 'basic-mountain', 'battlefield', 'p1');
  assert.ok(execute(s, playerView(s, 'p1').legalCommands.find((c) => c.type === 'cast_permanent')).ok);
  pas(s); pas(s);
  assert.equal(s.pendingTriggerTargets.length, 1, 'przesłanka: decyzja o celu');
  const r = execute(s, { type: 'resolve_trigger_target', playerId: 'p1', targetId: null });
  const e = r.events.find((x) => x.type === 'trigger_target_resolved');
  assert.equal(e.noEffect, true);
  assert.match(opis(e), /cel odrzucony, trigger bez efektu/);
  assert.equal(s.zones.stack.length, 0, 'nic nie trafiło na stos');
});
