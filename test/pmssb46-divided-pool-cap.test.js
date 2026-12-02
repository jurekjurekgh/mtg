// PMSSB-46 (2026-10-03g, O1 z audytu PR #150): DIVIDED_POOL_CAP —
// gracz-wróg nie znika z puli celów obrażeń podzielonych przy 8+ wrogich
// stworach (Fiery Justice mógł trafić tylko stwory, nie gracza = nie mógł
// dobić przy szerokim stole).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { execute } from '../src/engine/game-state.js';
import { commandForDivisionSelection } from '../src/table/multi-target.js';
import { jumpToStep } from '../src/engine/turn.js';

const R = createCardRegistry();

function put(state, id, cardId, ctl, zone, patch = {}) {
  const d = R.get(cardId);
  addObject(state, {
    id, instanceId: 'i-' + id, cardId, controllerId: ctl, ownerId: ctl, zone,
    ...gameObjectDataOf(d), types: d.types ?? [], keywords: d.keywords ?? [],
    subtypes: d.subtypes ?? [], spell: d.spell, manaCost: d.manaCost,
  });
  if (Object.keys(patch).length) {
    state.objects.set(id, Object.freeze({ ...state.objects.get(id), ...patch }));
  }
}

function makeLands(state) {
  const types = ['basic-mountain', 'basic-forest', 'basic-plains'];
  const subs = ['Mountain', 'Forest', 'Plains'];
  for (let t = 0; t < types.length; t++) {
    for (let i = 0; i < 2; i++) {
      put(state, `l${t}${i}`, types[t], 'p1', 'battlefield', { subtypes: [subs[t]] });
    }
  }
}

function setup(nEnemy) {
  const state = createGameState({ seed: 1, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = { ...jumpToStep(state.turn, 'main', 'p1'), activePlayerId: 'p1', priorityPlayerId: 'p1' };
  makeLands(state);
  for (let i = 0; i < nEnemy; i++) {
    put(state, `e${i}`, 'goblin-piker', 'p2', 'battlefield', { power: 1, toughness: 1 });
  }
  put(state, 'sp', 'fiery-justice', 'p1', 'hand');
  return state;
}

function damageTargetIds(view) {
  const ids = new Set();
  for (const c of view.legalCommands) {
    if (!c.type?.startsWith('cast')) continue;
    for (const id of (c.divisionChoice?.candidateIds ?? c.damageDivision?.map(d=>d.id) ?? [])) ids.add(id);
  }
  return ids;
}

/** Pierwsza oferta rzutu z podziałem — determinuje `pool[0]` (kolejność = treść). */
function firstDivision(view) {
  const cmd = view.legalCommands.find((c) => c.type?.startsWith('cast') && Array.isArray(c.damageDivision));
  return cmd?.damageDivision ?? null;
}

describe('PMSSB-46: DIVIDED_POOL_CAP rezerwuje miejsce dla gracza-wroga', () => {
  it('O1 przy 8 wrogich stworach Fiery Justice nadal celuje w przeciwnika', () => {
    const view = playerView(setup(8), 'p1');
    const ids = damageTargetIds(view);
    assert.ok(ids.has('p2'), 'gracz p2 jest w puli podziału przy 8 wrogach');
  });

  it('O2 przy 12 wrogich stworach Fiery Justice nadal celuje w przeciwnika', () => {
    const view = playerView(setup(12), 'p1');
    const ids = damageTargetIds(view);
    assert.ok(ids.has('p2'), 'gracz p2 jest w puli podziału przy 12 wrogach');
  });

  it('O3 (regresja): przy 7 wrogich stworach pula ma 7/7 stworów + gracza', () => {
    const view = playerView(setup(7), 'p1');
    const ids = damageTargetIds(view);
    for (let i = 0; i < 7; i++) assert.ok(ids.has(`e${i}`), `e${i} jest w puli`);
    assert.ok(ids.has('p2'));
  });

  it('O4 solo na p2 konstruuje się z pełnej puli i legalnie rzuca (execute przechodzi)', () => {
    const state = setup(10);
    const view = playerView(state, 'p1');
    const seeds = view.legalCommands.filter(c=>c.type==='cast_spell'&&c.objectId==='sp');
    assert.equal(seeds.length,1);
    const soloP2 = commandForDivisionSelection(seeds,{targetIds:['p2'],amounts:[5]});
    assert.ok(soloP2, 'pełna pula pozwala skonstruować 5 obrażeń w p2');
    assert.equal(execute(state,soloP2).ok,true);
  });

  // Audyt PR #153 (F2): rezerwacja klas NIE MOŻE zmieniać kolejności puli,
  // gdy pula nie jest przycinana — docblock kontraktuje „najpierw stwory
  // przeciwników, potem gracze…”, a pierwsza oferta to `pool[0]` (kolejność
  // jest tie-breakerem wyceny i prezentacji, L-M203/2).
  it('O5 (kontrakt kolejności): bez przycięcia pula zostaje w porządku ranków — pierwsza oferta celuje w stwora wroga', () => {
    const view = playerView(setup(3), 'p1');
    assert.deepEqual(firstDivision(view), [{ id: 'e0', amount: 5 }],
      'przy 3 wrogach (5 kandydatów ≤ CAP) kolejność ofert jak przed PMSSB-46');
  });

  it('O6 (kontrakt kolejności): przy przycięciu rezerwacja wchodzi na pozycję ranku, nie na czoło puli', () => {
    const view = playerView(setup(8), 'p1');
    assert.deepEqual(firstDivision(view), [{ id: 'e0', amount: 5 }],
      'stwory wroga zachowują przód puli; gracz-wróg jest dalej osiągalny (O1)');
    assert.ok(damageTargetIds(view).has('p2'));
  });
});
