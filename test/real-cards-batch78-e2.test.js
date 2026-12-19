// Batch 78 / E2 (kolekcja 699–700, 705, właściciel 2026-12-18): małe
// rozszerzenia deskryptorów. Plan: docs/plans/PLAN_2026-12-18-batch78-kart.md.
// Oracle i rulingi: docs/cards/scryfall-{surrakar-banisher,quicksilver-geyser,
// ultimate-price}.json. Sceny REALNE: createCardDeck + playerView/execute.
// NOWY typ celu `monocolored_creature` (ADR 0002 — generyczny) ma gałęzie
// w OFERCIE i WALIDACJI spells.js (L48) oraz etykietę PL w render.js (M73d).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { validateTargets } from '../src/engine/spells.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { withTargets } from './helpers/target-offer.js';

const registry = createCardRegistry();
function game(active = 'p1') {
  const state = createGameState({ seed: 77, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', active);
  state.turn.activePlayerId = state.turn.priorityPlayerId = active;
  return state;
}
function put(s, id, cardId, zone = 'battlefield', player = 'p1') {
  const [e] = createCardDeck({ cardIds: [cardId], ownerId: player, registry });
  const { id: _i, instanceId: _n, cardId: _c, ownerId: _o, controllerId: _k, zone: _z, objectId: _b, ...rest } = e;
  addObject(s, { id, instanceId: `i-${id}`, cardId, ownerId: player, controllerId: player, zone, ...rest });
  if (zone === 'battlefield') {
    s.objects.set(id, Object.freeze({ ...s.objects.get(id), summoningSickness: false }));
  }
  return s.objects.get(id);
}
function putBlank(s, id, player, extra = {}) {
  addObject(s, {
    id, instanceId: `i-${id}`, cardId: extra.cardId ?? `x-${id}`, controllerId: player,
    zone: 'battlefield', kind: extra.kind ?? 'creature',
    power: extra.power ?? 2, toughness: extra.toughness ?? 2, manaCost: 1,
    abilities: [], keywords: [], subtypes: extra.subtypes ?? [],
    types: extra.types ?? ['Creature'], colors: extra.colors ?? [], cardName: extra.cardName ?? id,
  });
  s.objects.set(id, Object.freeze({
    ...s.objects.get(id), summoningSickness: false, tapped: extra.tapped ?? false,
  }));
  return s.objects.get(id);
}
const commands = (s, p = 'p1') => playerView(s, p).legalCommands;
function passUntilEmpty(s) {
  for (let i = 0; i < 20 && s.zones.stack.length; i++) {
    const c = commands(s, s.turn.priorityPlayerId).find((x) => x.type === 'pass_priority');
    assert.ok(c, 'pass przy niepustym stosie');
    const r = execute(s, c); assert.ok(r.ok, r.reason);
  }
}
const inHandByCardId = (s, cardId, player) => [...s.objects.values()]
  .some((o) => o.cardId === cardId && o.zone === 'hand' && o.ownerId === player);

test('Batch78/E2: dane trzech kart zgodne z drukiem (snapshot) i pole plan 1:1 z listy właściciela', () => {
  const expected = [
    ['surrakar-banisher', 'wwk', '39', 'Zendikar', 699, '{4}{U}'],
    ['quicksilver-geyser', 'mbs', '30', 'Mirrodin', 700, '{4}{U}'],
    ['ultimate-price', 'dtk', '124', 'Tarkir', 705, '{1}{B}'],
  ];
  for (const [id, set, number, plan, artId, cost] of expected) {
    const def = registry.get(id);
    const snap = JSON.parse(fs.readFileSync(`docs/cards/scryfall-${id}.json`, 'utf8'));
    assert.equal(snap.set, set); assert.equal(snap.collector_number, number);
    assert.ok(snap.rulings, `${id}: snapshot ma rulingi (ADR 0028)`);
    assert.equal(def.oracleText, snap.oracle_text, `${id}: Oracle 1:1`);
    assert.equal(def.plan, plan); assert.equal(def.artId, artId);
    assert.equal(MANA_COSTS[id], snap.mana_cost); assert.equal(MANA_COSTS[id], cost);
    assert.equal(def.manaCost, snap.cmc);
    assert.deepEqual(def.support, { status: 'supported', limitations: [] });
    assert.ok(def.imageUri.includes(snap.image_uris.large.split('/').at(-1).split('?')[0]), `${id}: obraz z tego druku`);
  }
});

test('699 Surrakar Banisher: ETB „you may return target tapped creature" — wybór wraca do ręki WŁAŚCICIELA', () => {
  const s = game();
  put(s, 'l0', 'basic-island', 'library');
  putBlank(s, 'tapn', 'p2', { cardId: 'x-tap', cardName: 'Tapni', tapped: true });
  put(s, 'sb', 'surrakar-banisher', 'hand');
  addMana(s, 'p1', 5, { colors: ['U'] });
  const cast = commands(s).find((c) => c.type === 'cast_permanent' && c.objectId === 'sb');
  assert.ok(cast, '{4}{U} — oferta rzutu jest');
  assert.ok(execute(s, cast).ok);
  // mayFire (wzorzec Mnemonic Wall): DWA etapy — najpierw cel
  // (resolve_trigger_target), potem potwierdzenie odpalenia
  // (resolve_optional_trigger_choice fire:true; odmowa = fire:false/null).
  let pick;
  for (let i = 0; i < 20; i++) {
    const cs = commands(s, s.turn.priorityPlayerId);
    pick = cs.find((c) => c.type === 'resolve_trigger_target' && c.targetId === 'tapn');
    if (pick || !cs.find((c) => c.type === 'pass_priority')) break;
    execute(s, cs.find((c) => c.type === 'pass_priority'));
  }
  assert.ok(pick, 'trigger ETB oferuje tapniętego przeciwnika jako cel');
  const decline = commands(s).find((c) => c.type === 'resolve_trigger_target' && c.targetId == null);
  assert.ok(decline, '„you may" — oferta odmowy wyboru celu istnieje (CR 603.3c)');
  assert.ok(execute(s, pick).ok, 'wybór tapniętego wroga');
  let fire;
  for (let i = 0; i < 20; i++) {
    const cs = commands(s, s.turn.priorityPlayerId);
    fire = cs.find((c) => c.type === 'resolve_optional_trigger_choice' && c.fire === true);
    if (fire || !cs.find((c) => c.type === 'pass_priority')) break;
    execute(s, cs.find((c) => c.type === 'pass_priority'));
  }
  assert.ok(fire, 'mayFire: potwierdzenie odpalenia po wyborze celu');
  assert.ok(execute(s, fire).ok);
  passUntilEmpty(s);
  assert.ok(inHandByCardId(s, 'x-tap', 'p2'), 'wrogi stwór wrócił do RĘKI WŁAŚCICIELA p2 (CR 400.7, nie kontrolera)');
  assert.ok([...s.objects.values()].some((o) => o.cardId === 'surrakar-banisher' && o.zone === 'battlefield'),
    'surrakar zostaje na polu bitwy (bounce dotyczy tylko celu)');
});

test('699 Surrakar Banisher: odmowa „you may" nic nie robi; brak tapniętych → trigger się nie pyta', () => {
  const s = game();
  put(s, 'l0', 'basic-island', 'library');
  putBlank(s, 'tapn', 'p2', { cardId: 'x-tap', cardName: 'Tapni', tapped: true });
  put(s, 'sb', 'surrakar-banisher', 'hand');
  addMana(s, 'p1', 5, { colors: ['U'] });
  execute(s, commands(s).find((c) => c.type === 'cast_permanent' && c.objectId === 'sb'));
  let decline;
  for (let i = 0; i < 20; i++) {
    const cs = commands(s, s.turn.priorityPlayerId);
    decline = cs.find((c) => c.type === 'resolve_trigger_target' && c.targetId == null);
    if (decline || !cs.find((c) => c.type === 'pass_priority')) break;
    execute(s, cs.find((c) => c.type === 'pass_priority'));
  }
  assert.ok(decline, 'oferta odmowy jest (jest legalny cel)');
  assert.ok(execute(s, decline).ok, 'odmowa wyboru jest legalną decyzją');
  // Ewentualna decyzja mayFire — odpalamy z fire:false (odmowa).
  const fire = commands(s).find((c) => c.type === 'resolve_optional_trigger_choice');
  if (fire) assert.ok(execute(s, fire).ok, 'decyzja mayFire (fire:false w wariantach odmowy)');
  passUntilEmpty(s);
  assert.equal(s.objects.get('tapn').zone, 'battlefield', 'odmowa: pole nietknięte');
  // Kontrola ujemna: tylko ODKRĘCONY przeciwnik → trigger bez kandydatów
  // nie pyta (optional bez oferty — CR 603.3c analogicznie).
  const s2 = game();
  put(s2, 'l0', 'basic-island', 'library');
  putBlank(s2, 'otw', 'p2', { cardId: 'x-otw', cardName: 'Odkręci', tapped: false });
  put(s2, 'sb', 'surrakar-banisher', 'hand');
  addMana(s2, 'p1', 5, { colors: ['U'] });
  execute(s2, commands(s2).find((c) => c.type === 'cast_permanent' && c.objectId === 'sb'));
  passUntilEmpty(s2);
  assert.equal(s2.zones.stack.length, 0, 'brak tapniętych: stos pusty po wejściu (trigger bez celów nie pyta)');
  assert.equal(s2.objects.get('otw').zone, 'battlefield', 'odkręcony stwór nietknięty');
});

test('700 Quicksilver Geyser: „up to two" — zero/1/2 cele; ląd NIE jest celem; powrót do rąk właścicieli', () => {
  const s = game();
  put(s, 'l0', 'basic-island', 'library');
  put(s, 'myland', 'basic-island'); // ląd własny — NIE legalny cel (nonland)
  putBlank(s, 'ea', 'p2', { cardId: 'x-a', cardName: 'WragA' });
  putBlank(s, 'eb', 'p2', { cardId: 'x-b', cardName: 'WragB' });
  put(s, 'gy', 'quicksilver-geyser', 'hand');
  addMana(s, 'p1', 5, { colors: ['U'] });
  const casts = commands(s).filter((c) => c.type === 'cast_spell' && c.objectId === 'gy');
  assert.ok(casts.length > 0, 'oferta czaru jest');
  // Format oferty 2026-12-04: ziarno + deskryptor targetChoice; wybory budujemy
  // z ziarna (ta sama ścieżka co kontrolery). Dwa opcjonalne sloty — wektor
  // selekcji ma długość 2, `null` = odmowa slotu („up to two").
  const zero = withTargets(casts, [null, null], (c) => c.type === 'cast_spell' && c.objectId === 'gy');
  assert.ok(zero, '„up to two" dopuszcza ZERO celów (wzorzec Urborg Uprising; CR 601.2c)');
  const one = withTargets(casts, ['ea', null], (c) => c.type === 'cast_spell' && c.objectId === 'gy');
  assert.ok(one, 'selekcja jednego celu się buduje');
  assert.ok(!(one.targets ?? []).includes('myland'), 'ląd NIE jest legalnym celem (nonland_permanent)');
  const two = withTargets(casts, ['ea', 'eb'], (c) => c.type === 'cast_spell' && c.objectId === 'gy');
  assert.ok(two, 'deskryptor pozwala zbudować wybór dwóch RÓŻnych wrogów');
  assert.ok(execute(s, two).ok);
  passUntilEmpty(s);
  assert.ok(inHandByCardId(s, 'x-a', 'p2'), 'WragA wrócił do ręki p2');
  assert.ok(inHandByCardId(s, 'x-b', 'p2'), 'WragB wrócił do ręki p2');
  assert.equal(s.objects.get('myland').zone, 'battlefield', 'ląd własny nietknięty');
  assert.ok([...s.objects.values()].some((o) => o.cardId === 'quicksilver-geyser' && o.zone === 'graveyard'),
    'czar rozstrzygnięty i w grobie');
});

test('705 Ultimate Price: pula celów = dokładnie monokolorowi; wielokolorowy i bezkolorowy nielegalni (ruling DTK 2024-01-12)', () => {
  const s = game();
  put(s, 'l0', 'basic-island', 'library');
  putBlank(s, 'w', 'p2', { cardId: 'x-white', cardName: 'Biały', colors: ['W'] });
  putBlank(s, 'wb', 'p2', { cardId: 'x-multi', cardName: 'Dwukolor', colors: ['W', 'B'] });
  putBlank(s, 'nc', 'p2', { cardId: 'x-colorless', cardName: 'Bezkolor', colors: [], types: ['Artifact', 'Creature'] });
  put(s, 'up', 'ultimate-price', 'hand');
  addMana(s, 'p1', 1, { colors: ['B'] });
  addMana(s, 'p1', 1, { colors: ['U'] });
  const cast = commands(s).find((c) => c.type === 'cast_spell' && c.objectId === 'up');
  assert.ok(cast, '{1}{B} — oferta jest');
  const pool = cast.targetChoice
    ? cast.targetChoice.slots.flat()
    : (cast.targets ?? []);
  assert.ok(pool.includes('w'), 'monokolorowy (W) jest w puli');
  assert.ok(!pool.includes('wb'), 'wielokolorowy (W+B) NIE jest monokolorowy');
  assert.ok(!pool.includes('nc'), 'bezkolorowy artefaktowy stwór NIE jest monokolorowy');
  // Walidacja zna to samo zawężenie co oferta (L48) — kontrola wprost.
  const spec = [{ type: 'monocolored_creature' }];
  assert.ok(validateTargets(s, spec, ['w'], 'p1'), 'walidacja: monokolorowy legalny');
  assert.throws(() => validateTargets(s, spec, ['wb'], 'p1'), /monokolorowy/, 'walidacja: wielokolorowy odrzucony');
  assert.throws(() => validateTargets(s, spec, ['nc'], 'p1'), /monokolorowy/, 'walidacja: bezkolorowy odrzucony');
  // Destrukcja działa.
  const built = withTargets([cast], ['w'], (c) => c.type === 'cast_spell' && c.objectId === 'up');
  assert.ok(built);
  assert.ok(execute(s, built).ok);
  passUntilEmpty(s);
  assert.ok([...s.objects.values()].some((o) => o.cardId === 'x-white' && o.zone === 'graveyard'),
    'monokolorowy stwór zniszczony');
  assert.ok([...s.objects.values()].some((o) => o.cardId === 'ultimate-price' && o.zone === 'graveyard'),
    'czar w grobie');
});

test('705 Ultimate Price: NOWY typ celu ma czytelnika w OBU ścieżkach silnika (H1 — oferta + walidacja)', () => {
  // Mutacja w stylu DESK-E: gałąź w ofercie bez gałęzi walidacji (albo odwrotnie)
  // = pułapka M82/L48 — test czerwienieje, gdy jedna z dwóch gałęzi zniknie.
  const slice = (file, header) => {
    const source = fs.readFileSync(file, 'utf8');
    const start = source.indexOf(header);
    assert.ok(start >= 0, `brak nagłówka ${header}`);
    const body = source.indexOf(') {', start);
    let depth = 0;
    for (let i = body; i < source.length; i++) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}') { depth -= 1; if (depth === 0) return source.slice(start, i); }
    }
    throw new Error(`nie domknięto ciała ${header}`);
  };
  const oferta = slice('src/engine/spells.js', 'function targetCandidatesBySpec(');
  const walidacja = slice('src/engine/spells.js', 'export function validateTargets(');
  assert.ok(oferta.includes("case 'monocolored_creature'"), 'oferta zna monocolored_creature');
  assert.ok(walidacja.includes("spec?.type === 'monocolored_creature'"), 'walidacja zna monocolored_creature');
  const render = fs.readFileSync('src/table/render.js', 'utf8');
  assert.match(render, /monocolored_creature: 'stwór jednokolorowy'/, 'etykieta PL (M73d — koniec surowych slugów)');
});
