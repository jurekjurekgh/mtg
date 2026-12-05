// Batch 77 / E2 (kolekcja 686, 693, 696 — właściciel 2026-12-05): małe
// rozszerzenia deskryptorów. Plan: docs/plans/PLAN_2026-12-05-batch77-kart.md.
// Oracle/rulingi: docs/cards/scryfall-{dawnhand-eulogist,
// retrofitted-transmogrant,harvesttide-sentry}.json; CR dosłownie:
// docs/audits/BATCH77_ZRODLA_REGUL_2026-12-05.md.
// Sceny realne: obiekty przez createCardDeck (ścieżka produktu), akcje
// z playerView(...).legalCommands + execute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addCounter } from '../src/engine/counters.js';
import { addMana } from '../src/engine/resources.js';
import { effectiveKeywords, effectivePower, effectiveToughness } from '../src/engine/permanents.js';
import { attackerBlockPowerRestriction } from '../src/engine/combat.js';
import { rulesText } from '../src/table/render.js';
import { describeGameEvent } from '../src/table/session.js';

const registry = createCardRegistry();
function game(active = 'p1', step = 'main') {
  const state = createGameState({ seed: 77, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, step, active);
  state.turn.activePlayerId = state.turn.priorityPlayerId = active;
  return state;
}
function put(s, id, cardId, zone = 'battlefield', player = 'p1', patch = {}) {
  const [e] = createCardDeck({ cardIds: [cardId], ownerId: player, registry });
  const { id: _i, instanceId: _n, cardId: _c, ownerId: _o, controllerId: _k, zone: _z, objectId: _b, ...rest } = e;
  addObject(s, { id, instanceId: `i-${id}`, cardId, ownerId: player, controllerId: player, zone, ...rest, ...patch });
  return s.objects.get(id);
}
const commands = (s, p = s.turn.priorityPlayerId) => playerView(s, p).legalCommands;
function passOnce(s) {
  const c = commands(s).find((x) => x.type === 'pass_priority');
  assert.ok(c, 'pass dostępny'); const r = execute(s, c); assert.ok(r.ok, r.reason);
}
function passUntilEmpty(s) {
  for (let i = 0; i < 30 && s.zones.stack.length; i++) passOnce(s);
  assert.equal(s.zones.stack.length, 0, 'stos rozstrzygnięty');
}
function enterEndStep(s) {
  s.turn = jumpToStep(s.turn, 'end_of_combat', s.turn.activePlayerId);
  for (let i = 0; i < 10 && s.turn.step !== 'end'; i++) passOnce(s);
  assert.equal(s.turn.step, 'end');
}

// ---------------------------------------------------------------------------
// Naprawa po drodze (E2, H2): „Elf card in your graveyard" a changeling.
// CR 702.73a: „Changeling … means 'This object is every creature type.' This
// ability works everywhere, even outside the game." — karta z changelingiem
// w grobie JEST „Elf card". Warunek triggera Creakwood Safewright czytał
// surowe `card.subtypes`, więc Changeling Berserker w grobie nie spełniał
// warunku. Wspólny predykat (L41) obsługuje teraz i trigger, i nowy warunek
// EFEKTU (Dawnhand Eulogist).
// ---------------------------------------------------------------------------

test('E2/fix: Creakwood Safewright — karta z changelingiem w grobie to „Elf card" (CR 702.73a)', () => {
  const s = game();
  put(s, 'creak', 'creakwood-safewright'); addCounter(s, 'creak', '-1/-1', 3);
  put(s, 'chg', 'changeling-berserker', 'graveyard');
  enterEndStep(s); passUntilEmpty(s);
  assert.equal(s.objects.get('creak').counters['-1/-1'], 2, 'changeling w grobie spełnia warunek — licznik zdjęty');
});

test('E2/fix: „your graveyard" — Elf w grobie RYWALA nie spełnia warunku (kontrola ujemna)', () => {
  const s = game();
  put(s, 'creak', 'creakwood-safewright'); addCounter(s, 'creak', '-1/-1', 3);
  put(s, 'elf-opp', 'creakwood-safewright', 'graveyard', 'p2');
  put(s, 'chg-opp', 'changeling-berserker', 'graveyard', 'p2');
  enterEndStep(s); passUntilEmpty(s);
  assert.equal(s.objects.get('creak').counters['-1/-1'], 3, 'karty w grobie przeciwnika się nie liczą');
});

// ---------------------------------------------------------------------------
// 686 Dawnhand Eulogist — ETB: mill 3, potem (warunek EFEKTU, CR 608.2c)
// drenaż 2, jeśli w grobie jest Elf. Menace.
// ---------------------------------------------------------------------------
function castDawnhand(s) {
  addMana(s, 'p1', 4, { colors: ['B'] });
  const cast = commands(s, 'p1').find((c) => c.type === 'cast_permanent' && c.objectId === 'dawn');
  assert.ok(cast, 'oferta rzutu Dawnhand Eulogist'); assert.ok(execute(s, cast).ok);
  passUntilEmpty(s);
}
const life = (s, p) => s.players.find((x) => x.id === p).life;

test('686 Dawnhand Eulogist: Elf zmielony TYM SAMYM triggerem się liczy — rywal −2, ja +2', () => {
  const s = game(); put(s, 'dawn', 'dawnhand-eulogist', 'hand');
  put(s, 'lib-a', 'hill-giant', 'library'); put(s, 'lib-elf', 'creakwood-safewright', 'library'); put(s, 'lib-b', 'gorger-wurm', 'library');
  castDawnhand(s);
  assert.equal(s.zones.library.filter((id) => s.objects.get(id).ownerId === 'p1').length, 0, 'mill 3');
  assert.equal(life(s, 'p2'), 18); assert.equal(life(s, 'p1'), 22);
  const dawn = [...s.objects.values()].find((o) => o.cardId === 'dawnhand-eulogist' && o.zone === 'battlefield');
  assert.ok(effectiveKeywords(dawn, s).includes('menace'), 'menace z katalogu na obiekcie gry');
});

test('686 Dawnhand Eulogist: bez Elfa w grobie mill bez drenażu (kontrola ujemna); sam Eulogist na polu się nie liczy', () => {
  const s = game(); put(s, 'dawn', 'dawnhand-eulogist', 'hand');
  for (const [i, c] of ['hill-giant', 'gorger-wurm', 'goblin-piker'].entries()) put(s, `lib-${i}`, c, 'library');
  castDawnhand(s);
  assert.equal(s.zones.graveyard.filter((id) => s.objects.get(id).ownerId === 'p1').length, 3, 'zmielone 3 karty');
  assert.equal(life(s, 'p2'), 20); assert.equal(life(s, 'p1'), 20);
});

test('686 Dawnhand Eulogist: changeling zmielony to „Elf card" (CR 702.73a); Elf w grobie RYWALA nie', () => {
  const a = game(); put(a, 'dawn', 'dawnhand-eulogist', 'hand');
  put(a, 'lib-0', 'hill-giant', 'library'); put(a, 'lib-1', 'changeling-berserker', 'library'); put(a, 'lib-2', 'gorger-wurm', 'library');
  castDawnhand(a);
  assert.equal(life(a, 'p2'), 18, 'changeling w grobie spełnia warunek');
  const b = game(); put(b, 'dawn', 'dawnhand-eulogist', 'hand');
  for (const [i, c] of ['hill-giant', 'gorger-wurm', 'goblin-piker'].entries()) put(b, `lib-${i}`, c, 'library');
  put(b, 'opp-elf', 'creakwood-safewright', 'graveyard', 'p2');
  castDawnhand(b);
  assert.equal(life(b, 'p2'), 20, '„your graveyard" — Elf przeciwnika się nie liczy');
});

test('686 Dawnhand Eulogist: pusta biblioteka — mill 0, Elf już w grobie wystarcza', () => {
  const s = game(); put(s, 'dawn', 'dawnhand-eulogist', 'hand'); put(s, 'old-elf', 'creakwood-safewright', 'graveyard');
  castDawnhand(s);
  assert.equal(life(s, 'p2'), 18); assert.equal(life(s, 'p1'), 22);
});

// ---------------------------------------------------------------------------
// 693 Retrofitted Transmogrant — {3}{B}: z grobu na pole tapnięty z dwoma +1/+1.
// ---------------------------------------------------------------------------
test('693 Retrofitted Transmogrant: aktywacja z grobu (także w turze rywala) — nowy obiekt, tapnięty, 3/3', () => {
  const s = game('p2'); put(s, 'tm', 'retrofitted-transmogrant', 'graveyard', 'p1');
  // Okno priorytetu p1 w turze p2 (instant-speed, CR 117.1): stawiamy na stos
  // nic — wystarczy, że p2 odda priorytet w main; p1 dostaje okno.
  s.turn.priorityPlayerId = 'p1';
  addMana(s, 'p1', 3, { colors: ['G'] });
  assert.ok(!commands(s, 'p1').some((c) => c.type === 'activate_ability' && c.objectId === 'tm'), 'bez {B} brak oferty');
  addMana(s, 'p1', 1, { colors: ['B'] });
  const act = commands(s, 'p1').find((c) => c.type === 'activate_ability' && c.objectId === 'tm');
  assert.ok(act, 'oferta z grobu w turze przeciwnika'); assert.ok(execute(s, act).ok);
  passUntilEmpty(s);
  const tm = [...s.objects.values()].find((o) => o.cardId === 'retrofitted-transmogrant' && o.zone === 'battlefield');
  assert.ok(tm, 'wrócił na pole'); assert.notEqual(tm.id, 'tm', 'nowy obiekt (CR 400.7)');
  assert.equal(tm.tapped, true); assert.equal(tm.counters['+1/+1'], 2);
  assert.equal(effectivePower(tm, s), 3); assert.equal(effectiveToughness(tm, s), 3);
  assert.equal(tm.controllerId, 'p1');
});

test('693 Retrofitted Transmogrant: zdolność NIE działa z pola bitwy ani z grobu przeciwnika (CR 113.6m)', () => {
  const s = game(); put(s, 'tm-bf', 'retrofitted-transmogrant');
  put(s, 'tm-opp', 'retrofitted-transmogrant', 'graveyard', 'p2');
  addMana(s, 'p1', 4, { colors: ['B'] });
  const acts = commands(s, 'p1').filter((c) => c.type === 'activate_ability' && ['tm-bf', 'tm-opp'].includes(c.objectId));
  assert.deepEqual(acts, [], 'tylko „this card from YOUR graveyard"');
});

// ---------------------------------------------------------------------------
// 696 Harvesttide Sentry — coven na początku walki: próg mocy blokera ≤2 do końca tury.
// ---------------------------------------------------------------------------
function covenScene({ powers = ['oscorp-research-team', 'changeling-berserker'] } = {}) {
  const s = game();
  put(s, 'sentry', 'harvesttide-sentry', 'battlefield', 'p1', { summoningSickness: false });
  powers.forEach((c, i) => put(s, `ally-${i}`, c, 'battlefield', 'p1', { summoningSickness: false }));
  put(s, 'blk2', 'goblin-piker', 'battlefield', 'p2'); put(s, 'blk3', 'hill-giant', 'battlefield', 'p2');
  return s;
}
function toBeginningOfCombat(s) {
  for (let i = 0; i < 4 && s.turn.step !== 'beginning_of_combat'; i++) passOnce(s);
  assert.equal(s.turn.step, 'beginning_of_combat');
}
function attackWithSentryAndTryBlock(s, blockerId) {
  passUntilEmpty(s);
  for (let i = 0; i < 4 && s.turn.step !== 'declare_attackers'; i++) passOnce(s);
  assert.ok(execute(s, { type: 'declare_attackers', playerId: 'p1', attackerIds: ['sentry'] }).ok);
  for (let i = 0; i < 6 && s.turn.step !== 'declare_blockers'; i++) passOnce(s);
  return execute(s, { type: 'declare_blockers', playerId: 'p2', assignments: { sentry: [blockerId] } });
}

test('696 Harvesttide Sentry: coven (moce 3/1/5) — bloker o mocy 2 odrzucony, o mocy 3 legalny; widok gracza widzi próg', () => {
  const s = covenScene(); toBeginningOfCombat(s);
  assert.equal(s.zones.stack.length, 1, 'trigger coven na stosie');
  passUntilEmpty(s);
  assert.equal(attackerBlockPowerRestriction(s, s.objects.get('sentry')), 2);
  const entry = playerView(s, 'p2').zones.battlefield.find((o) => o.id === 'sentry');
  assert.equal(entry?.cantBeBlockedByPower, 2, 'próg publiczny w widoku rywala (ADR 0017) — bot i kafel czytają go stąd');
  assert.ok(s.events.some((e) => e.type === 'block_power_restriction_granted'), 'zdarzenie dla logu');
  const bad = attackWithSentryAndTryBlock(s, 'blk2');
  assert.equal(bad.ok, false, 'Goblin Piker (moc 2) nie może blokować');
  const good = execute(s, { type: 'declare_blockers', playerId: 'p2', assignments: { sentry: ['blk3'] } });
  assert.ok(good.ok, good.reason);
});

test('696 Harvesttide Sentry: bez coven (moce 3/1/1) trigger się nie odpala (kontrola ujemna)', () => {
  const s = covenScene({ powers: ['oscorp-research-team', 'fugitive-wizard'] }); toBeginningOfCombat(s);
  assert.equal(s.zones.stack.length, 0, 'brak triggera');
  assert.equal(attackerBlockPowerRestriction(s, s.objects.get('sentry')), null);
  assert.ok(attackWithSentryAndTryBlock(s, 'blk2').ok, 'Goblin Piker może blokować');
});

test('696 Harvesttide Sentry: intervening-if — coven utracony przed rozstrzygnięciem = brak efektu (CR 603.4)', () => {
  const s = covenScene(); toBeginningOfCombat(s);
  assert.equal(s.zones.stack.length, 1);
  // W odpowiedzi znika stwór o mocy 5 — zostają moce 3 i 1.
  const gone = s.objects.get('ally-1');
  s.objects.set('ally-1', Object.freeze({ ...gone, zone: 'graveyard' }));
  s.zones.battlefield = s.zones.battlefield.filter((id) => id !== 'ally-1'); s.zones.graveyard = [...s.zones.graveyard, 'ally-1'];
  passUntilEmpty(s);
  assert.equal(attackerBlockPowerRestriction(s, s.objects.get('sentry')), null, 'warunek sprawdzony ponownie przy rozstrzyganiu');
});

test('696 Harvesttide Sentry: po rozstrzygnięciu utrata coven nie znosi progu (ruling 2021-09-24); próg wygasa w następnej turze', () => {
  const s = covenScene(); toBeginningOfCombat(s); passUntilEmpty(s);
  const gone = s.objects.get('ally-1');
  s.objects.set('ally-1', Object.freeze({ ...gone, zone: 'graveyard' }));
  s.zones.battlefield = s.zones.battlefield.filter((id) => id !== 'ally-1');
  assert.equal(attackerBlockPowerRestriction(s, s.objects.get('sentry')), 2, 'efekt trwa do końca tury');
  s.turn = { ...s.turn, number: s.turn.number + 1 };
  assert.equal(attackerBlockPowerRestriction(s, s.objects.get('sentry')), null, 'wygasł (CR 514.2)');
});

test('E2/fix: kilka źródeł progu mocy blokera — obowiązuje NAJWYŻSZY (CR 509.1b)', () => {
  const s = game();
  put(s, 'wolf', 'arlinns-wolf');
  const wolf = s.objects.get('wolf');
  assert.equal(attackerBlockPowerRestriction(s, wolf), 2, 'statyka Arlinn\'s Wolf');
  s.objects.set('wolf', Object.freeze({ ...wolf, cantBeBlockedByPowerUntil: Object.freeze({ maxPower: 3, untilTurn: s.turn.number + 1 }) }));
  assert.equal(attackerBlockPowerRestriction(s, s.objects.get('wolf')), 3, 'wyższy próg czasowy wygrywa ze statyką 2');
  s.objects.set('wolf', Object.freeze({ ...wolf, cantBeBlockedByPowerUntil: Object.freeze({ maxPower: 1, untilTurn: s.turn.number + 1 }) }));
  assert.equal(attackerBlockPowerRestriction(s, s.objects.get('wolf')), 2, 'niższy próg czasowy nie osłabia statyki');
});

test('E2: kafle i log po polsku — warunek efektu, zakres utraty życia, liczniki powrotu, próg mocy', () => {
  const text = (id) => rulesText({ cardId: id, controllerId: 'p1', abilities: registry.get(id).abilities, keywords: [] });
  assert.match(text('dawnhand-eulogist'), /jeśli w twoim grobie jest karta Elf: każdy przeciwnik traci 2 życia/);
  assert.match(text('dawnhand-eulogist'), /jeśli w twoim grobie jest karta Elf: zyskaj 2 życia/);
  assert.match(text('retrofitted-transmogrant'), /wróć na pole bitwy tapnięte z 2 licznikami \+1\/\+1/);
  assert.match(text('harvesttide-sentry'), /nie może być blokowane przez stwory o sile 2 lub mniejszej w tej turze/);
  assert.match(text('harvesttide-sentry'), /coven/);
  assert.match(describeGameEvent({ type: 'block_power_restriction_granted', cardId: 'harvesttide-sentry', maxPower: 2 },
    { nameOf: (id) => registry.get(id)?.name ?? id, nameOfObject: (id) => id }, { p1: 'Ty', p2: 'Rywal' }),
    /o sile 2 lub mniejszej do końca tury/);
});
