/**
 * E4 (pętla jakości po audycie PR #199): rulingi WotC vs silnik dla starszych
 * kart — klauzule brzegowe, których testy batchowe nie przypinały. Źródło
 * tekstów: tablice `rulings` w `docs/cards/scryfall-<karta>.json` (ADR 0010).
 * Wynik 2026-12-22: 16 scen zgodnych, bez zmiany kodu; to są piny regresji.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { addMana, choices, creature, game, put, registry, run } from './helpers/pmssb58.js';
import { effectivePower, effectiveToughness } from '../src/engine/permanents.js';

const DUZY = { power: 3, toughness: 5 };
const pas = (s) => run(s, { type: 'pass_priority', playerId: s.turn.priorityPlayerId });
const decyzje = (s) => choices(s).filter((c) => c.type.startsWith('resolve_') && c.type !== 'resolve_combat');
/** Rozstrzyga stos do głębokości `stop`; zatrzymuje się na decyzji gracza. */
function stos(s, stop = 0) {
  for (let i = 0; i < 14 && s.zones.stack.length > stop && decyzje(s).length === 0; i += 1) pas(s);
}
function rzut(s, cardId, targets, pid = 'p1') {
  const def = registry.get(cardId);
  const id = `${cardId}-${s.objects.size}`;
  put(s, id, cardId, pid, 'hand');
  addMana(s, pid, def.manaCost, { colors: def.colors });
  s.turn.priorityPlayerId = pid;
  run(s, { type: 'cast_spell', playerId: pid, objectId: id, ...(targets ? { targets } : {}) });
  return s.zones.stack[0]; // wierzch stosu
}
const ile = (s, zone, pid) => [...s.objects.values()].filter((o) => o.zone === zone && o.controllerId === pid).length;
const pt = (s, id) => [effectivePower(s.objects.get(id), s), effectiveToughness(s.objects.get(id), s)];

test('Hunt the Weak: znika cudzy stwór → licznik zostaje, walki nie ma; znika mój → wróg bez obrażeń', () => {
  for (const [znika, zostaje] of [['w', 'a'], ['a', 'w']]) {
    const s = game();
    creature(s, 'a', 'p1', DUZY);
    creature(s, 'w', 'p2', DUZY);
    rzut(s, 'hunt-the-weak', ['a', 'w']);
    rzut(s, 'force-away', [znika], 'p2');
    stos(s);
    const o = s.objects.get(zostaje);
    assert.equal(o.damage ?? 0, 0, `${zostaje}: bez obrażeń`);
    assert.equal(o.counters?.['+1/+1'] ?? 0, zostaje === 'a' ? 1 : 0, `${zostaje}: licznik`);
  }
});

test('Lost in the Mist: nielegalny jeden cel nie gasi drugiego', () => {
  // Permanent znika w odpowiedzi → czar i tak skontrowany.
  const s = game({ active: 'p2' });
  creature(s, 'w', 'p2', DUZY);
  const czar = rzut(s, 'urborg-uprising', [null, null], 'p2');
  rzut(s, 'lost-in-the-mist', [czar, 'w']);
  rzut(s, 'force-away', ['w'], 'p2');
  stos(s, 2);
  const biblioteka = ile(s, 'library', 'p2');
  stos(s);
  assert.equal(ile(s, 'library', 'p2'), biblioteka, 'Urborg Uprising skontrowany — bez dobrania');

  // Czar znika w odpowiedzi → permanent i tak wraca na rękę.
  const t = game({ active: 'p2' });
  creature(t, 'w', 'p2', DUZY);
  const drugi = rzut(t, 'urborg-uprising', [null, null], 'p2');
  rzut(t, 'lost-in-the-mist', [drugi, 'w']);
  rzut(t, 'stymied-hopes', [drugi]);
  for (let i = 0; i < 6 && t.zones.stack.length > 1; i += 1) {
    const d = decyzje(t);
    if (d.length) run(t, d.find((c) => c.pay === false) ?? d[0]); else pas(t);
  }
  assert.equal(t.zones.stack.length, 1, 'przesłanka: czar zniknął, Lost in the Mist czeka');
  stos(t);
  assert.ok(!t.zones.battlefield.includes('w'));
  assert.equal(ile(t, 'hand', 'p2'), 1, 'stwór na ręce właściciela');
});

test('Urborg Uprising: 0 celów dobiera; jeden z dwóch celów zniknął — dobiera; oba — nie dobiera', () => {
  const wynik = (cele, znikaja) => {
    const s = game();
    for (const id of ['x1', 'x2']) put(s, id, 'hill-giant', 'p1', 'graveyard');
    rzut(s, 'urborg-uprising', cele);
    if (znikaja.length) rzut(s, 'memory-s-journey', ['p1', ...znikaja, ...Array(3 - znikaja.length).fill(null)], 'p2');
    stos(s, 1);
    const przed = ile(s, 'library', 'p1');
    stos(s);
    return { dobrane: przed - ile(s, 'library', 'p1'), reka: ile(s, 'hand', 'p1') };
  };
  assert.deepEqual(wynik([null, null], []), { dobrane: 1, reka: 1 });
  assert.deepEqual(wynik(['x1', 'x2'], ['x1']), { dobrane: 1, reka: 2 });
  assert.deepEqual(wynik(['x1', 'x2'], ['x1', 'x2']), { dobrane: 0, reka: 0 });
});

test("Memory's Journey: bez kart gracz i tak tasuje; z flashbacku nie może wskazać samej siebie", () => {
  const s = game();
  rzut(s, 'memory-s-journey', ['p2', null, null, null]);
  stos(s);
  assert.deepEqual(s.events.filter((e) => e.type === 'library_shuffled').map((e) => e.playerId), ['p2']);

  const t = game();
  put(t, 'mj', 'memory-s-journey', 'p1', 'graveyard');
  put(t, 'g', 'hill-giant', 'p1', 'graveyard');
  addMana(t, 'p1', 1, { colors: ['G'] });
  const [oferta] = choices(t).filter((c) => c.objectId === 'mj');
  assert.equal(oferta.type, 'cast_flashback');
  assert.throws(() => run(structuredClone(t), { ...oferta, targets: ['p1', 'mj', null, null] }));
  run(t, { ...oferta, targets: ['p1', 'g', null, null] });
});

test('Stymied Hopes: scry następuje także wtedy, gdy przeciwnik zapłacił {1}', () => {
  const s = game({ active: 'p2' });
  const czar = rzut(s, 'urborg-uprising', [null, null], 'p2');
  addMana(s, 'p2', 1, { colors: ['B'] });
  rzut(s, 'stymied-hopes', [czar]);
  stos(s);
  run(s, decyzje(s).find((c) => c.type === 'resolve_counter_pay_choice' && c.pay === true));
  assert.equal(s.pendingScry?.playerId, 'p1');
  assert.ok(s.zones.stack.includes(czar), 'opłacony czar zostaje na stosie');
});

test('Jolrael: X ustala się przy rozstrzygnięciu, liczniki działają nadal, nowy stwór jest poza efektem', () => {
  const s = game();
  put(s, 'j', 'jolrael-mwonvuli-recluse');
  creature(s, 'a', 'p1', { counters: { '+1/+1': 1 } });
  for (let i = 0; i < 4; i += 1) put(s, `r${i}`, 'hill-giant', 'p1', 'hand');
  addMana(s, 'p1', 6, { colors: ['G'] });
  run(s, choices(s).find((c) => c.type === 'activate_ability' && c.objectId === 'j'));
  stos(s);
  assert.deepEqual(pt(s, 'a'), [5, 5], '4 karty w ręce + licznik');
  rzut(s, 'urborg-uprising', [null, null]);
  stos(s);
  creature(s, 'nowy', 'p1');
  assert.equal(ile(s, 'hand', 'p1'), 5, 'przesłanka: ręka urosła');
  assert.deepEqual([pt(s, 'a'), pt(s, 'nowy')], [[5, 5], [2, 2]]);
});

test('Vulturous Aven: bez źródła na polu exploit pozwala poświęcić stwora, ale nie daje kart ani utraty życia', () => {
  const s = game();
  creature(s, 'ofiara', 'p1');
  put(s, 'v', 'vulturous-aven', 'p1', 'hand');
  addMana(s, 'p1', 4, { colors: ['B'] });
  run(s, choices(s).find((c) => c.type === 'cast_permanent' && c.objectId === 'v'));
  pas(s); pas(s);
  assert.equal(s.zones.stack.length, 1, 'przesłanka: exploit na stosie');
  const aven = [...s.objects.values()].find((o) => o.cardId === 'vulturous-aven' && o.zone === 'battlefield');
  rzut(s, 'force-away', [aven.id], 'p2');
  stos(s);
  run(s, decyzje(s).find((c) => c.type === 'resolve_exploit_choice' && c.targetId === 'ofiara'));
  stos(s);
  assert.ok(!s.zones.battlefield.includes('ofiara'));
  assert.equal(ile(s, 'hand', 'p1'), 1, 'na ręce tylko odesłany Aven');
  assert.equal(s.players[0].life, 20);
});

test('Treefolk Umbra: dwie aury i Time Wipe — wybiera kontroler stwora, ginie tylko jedna; walka używa mocy', () => {
  const s = game({ active: 'p2' });
  creature(s, 'a', 'p2', DUZY);
  for (const id of ['t1', 't2']) {
    put(s, id, 'treefolk-umbra', 'p2', 'hand');
    addMana(s, 'p2', 3, { colors: ['G'] });
    run(s, { ...choices(s).find((c) => c.objectId === id), targets: ['a'] });
    stos(s);
  }
  s.turn.activePlayerId = 'p1';
  rzut(s, 'time-wipe', null);
  stos(s);
  const d = decyzje(s);
  assert.deepEqual([...new Set(d.map((c) => `${c.type}:${c.playerId}`))], ['resolve_replacement_choice:p2']);
  run(s, d[0]);
  stos(s);
  assert.equal(s.objects.get('a').zone, 'battlefield', 'stwór przeżywa');
  assert.equal([...s.objects.values()].filter((o) => o.cardId === 'treefolk-umbra' && o.zone === 'battlefield').length, 1);

  creature(s, 'moj', 'p1', { power: 2, toughness: 6 });
  rzut(s, 'prey-upon', ['moj', 'a']);
  stos(s);
  assert.equal(s.objects.get('moj').damage, 3, 'fight: moc 3, nie wytrzymałość 7');
});
