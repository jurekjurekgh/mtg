// Batch 77 / E6 (kolekcja 687+688, właściciel 2026-12-05): Drowner of Truth //
// Drowned Jungle — karta MODALNA dwustronna (MH3 #253, `layout: modal_dfc`).
// Plan: docs/plans/PLAN_2026-12-05-batch77-kart.md. Oracle i rulingi:
// docs/cards/scryfall-drowner-of-truth.json. Sceny REALNE: obiekty przez
// createCardDeck, akcje z playerView(...).legalCommands + execute.
//
// Źródła reguł (ADR 0030, CR 2026-11-06 z mirrora nwgarne/mtg-data):
// - CR 712.6a: „While a double-faced card is outside the game or in a zone
//   other than the battlefield or stack, it has only the characteristics of
//   its front face.”
// - CR 712.6e: „While a modal double-faced spell is on the stack or a modal
//   double-faced permanent is on the battlefield, it has only the
//   characteristics of the face that's up.”
// - CR 712.9: „A player playing a modal double-faced card … as a land chooses
//   one of its faces that's a land before putting it onto the battlefield. It
//   enters the battlefield with that face up.”
// - CR 202.3a: „The mana value of an object with no mana cost is 0, unless
//   that object is the back face of a nonmodal double-faced permanent…” (tył
//   MDFC-ląd ma MV 0, inaczej niż transform — 202.3b).
// - CR 113.6k: „A trigger condition that can't trigger from the battlefield
//   functions in all zones it can trigger from.” + 601.2i („…Any abilities
//   that trigger when a spell is cast or put onto the stack trigger at this
//   time.”).
// - CR 603.4 (intervening „if”): warunek przy wyzwoleniu i przy rozstrzyganiu.
// - Rulingi MH3 2024-06-07: trigger rozstrzyga się przed Drownerem i działa,
//   nawet gdy czar zostanie skontrowany; legalność zagrania ocenia się po
//   cechach wybranej twarzy; w grobie karta ma wyłącznie cechy frontu (efekt
//   „land card from your graveyard” jej nie widzi); MV poza stosem/polem =
//   front.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry, SPAWN_TOKEN_EFFECT } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { parseDeckText } from '../src/cards/deck-text.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createBattlefieldToken } from '../src/engine/tokens.js';
import { moveObjectDirectly } from '../src/engine/objects.js';
import { countColorsOfManaSpent, addMana } from '../src/engine/resources.js';
import { effectiveColors } from '../src/engine/permanents.js';
import { rulesText, commandLabel } from '../src/table/render.js';
import { describeGameEvent } from '../src/table/session.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { createAggroBot } from '../src/controllers/aggro-bot.js';
import { withTarget } from './helpers/target-offer.js';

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
  if (zone === 'battlefield') s.objects.set(id, Object.freeze({ ...s.objects.get(id), summoningSickness: false }));
}
const commands = (s, p = 'p1') => playerView(s, p).legalCommands;
function exec(s, cmd) { assert.ok(cmd, 'komenda w ofercie'); const r = execute(s, cmd); assert.ok(r.ok, r.reason); return r; }
function passOnce(s) { return exec(s, commands(s, s.turn.priorityPlayerId).find((c) => c.type === 'pass_priority')); }
const onBattlefield = (s, cardId, player = 'p1') => s.zones.battlefield
  .map((id) => s.objects.get(id)).filter((o) => o.cardId === cardId && o.controllerId === player);
const landPlay = (s) => commands(s).find((c) => c.type === 'play_land' && c.objectId === 'dr');
const castDrowner = (s) => commands(s).find((c) => c.type === 'cast_permanent' && c.objectId === 'dr');

/** Scena: Drowner w ręce, `lands` ziem (Forest/Island na zmianę), opcjonalny Spawn. */
function scene({ lands = 6, spawn = false, hand = [] } = {}) {
  const s = game();
  put(s, 'dr', 'drowner-of-truth', 'hand');
  for (const [id, cardId] of hand) put(s, id, cardId, 'hand');
  for (let i = 0; i < lands; i++) put(s, `l${i}`, i % 2 ? 'basic-forest' : 'basic-island');
  if (spawn) createBattlefieldToken(s, 'p1', { ...SPAWN_TOKEN_EFFECT });
  for (let i = 0; i < 4; i++) { put(s, `lib1-${i}`, 'basic-forest', 'library', 'p1'); put(s, `lib2-${i}`, 'basic-island', 'library', 'p2'); }
  return s;
}
/** Ręczna aktywacja many Spawna (silnik nigdy nie poświęca sam — kreator/bot robią to przed rzutem). */
function sacrificeSpawn(s) {
  const spawn = onBattlefield(s, 'token_eldrazi_spawn')[0];
  exec(s, commands(s).find((c) => c.type === 'activate_ability' && c.objectId === spawn.id));
}

test('687/688 dane: obie twarze 1:1 ze snapshotem MDFC, koszt hybrydowy, CSV, plan, status tyłu', () => {
  const snap = JSON.parse(fs.readFileSync('docs/cards/scryfall-drowner-of-truth.json', 'utf8'));
  assert.equal(snap.layout, 'modal_dfc');
  const [frontFace, backFace] = snap.card_faces;
  const front = registry.get('drowner-of-truth');
  const back = registry.get('drowned-jungle');
  assert.equal(front.oracleText, frontFace.oracle_text);
  assert.equal(back.oracleText, backFace.oracle_text);
  assert.equal(front.imageUri, frontFace.image_uris.large);
  assert.equal(back.imageUri, backFace.image_uris.large);
  assert.deepEqual([front.power, front.toughness, front.manaCost], [7, 6, 7]);
  assert.deepEqual(front.colors, [], 'devoid — karta bezbarwna we wszystkich strefach');
  assert.ok(front.keywords.includes('devoid'));
  assert.equal(MANA_COSTS['drowner-of-truth'], '{5}{G/U}{G/U}');
  assert.equal(front.modalBackFace, 'drowned-jungle');
  assert.deepEqual([front.artId, back.artId, front.plan, back.plan], [687, 688, 'Zendikar', 'Zendikar']);
  assert.equal(front.support.status, 'supported');
  assert.equal(back.support.status, 'back');
  assert.match(back.support.limitations[0], /Tył karty dwustronnej/);
  const csv = fs.readFileSync('tools/collection-art-ids.csv', 'utf8');
  assert.match(csv, /^687MH3,Drowner of Truth,Zendikar$/m);
  assert.match(csv, /^688MH3,Drowned Jungle,Zendikar$/m);
  // Wpis tyłu w talii oznacza kartę fizyczną — parser zamienia go na front.
  assert.deepEqual(parseDeckText('# t\n\n1x Drowned Jungle\n', registry).cardIds, ['drowner-of-truth']);
});

test('688 CR 712.9: z ręki oferta rzutu frontem I zagrania tyłem; tył zużywa land drop, wchodzi tapnięty, MV 0, daje G albo U', () => {
  const s = scene({ lands: 7 });
  const play = landPlay(s);
  assert.deepEqual(play, { type: 'play_land', playerId: 'p1', objectId: 'dr', face: 'back' });
  assert.ok(commands(s).some((c) => c.type === 'cast_permanent' && c.objectId === 'dr'), 'rzut frontem nadal w ofercie (712.8b)');
  const view = playerView(s, 'p1');
  assert.deepEqual(view.zones.hand.find((o) => o.id === 'dr').modalBack, { cardId: 'drowned-jungle', kind: 'land', types: ['Land'], entersTapped: true });
  const r = exec(s, play);
  const jungle = onBattlefield(s, 'drowned-jungle')[0];
  assert.ok(jungle, 'na polu bitwy tył');
  assert.deepEqual([jungle.kind, jungle.tapped, jungle.manaCost, jungle.power, jungle.cardName], ['land', true, 0, null, 'Drowned Jungle']);
  assert.equal(jungle.frontFaceId, 'drowner-of-truth');
  assert.equal(s.players[0].landPlays, 0, 'land drop zużyty');
  assert.ok(!commands(s).some((c) => c.type === 'play_land'), 'drugi land drop niedostępny');
  const ev = r.events.find((e) => e.type === 'land_played');
  assert.deepEqual([ev.modalBack, ev.frontCardId, ev.entersTapped], [true, 'drowner-of-truth', true]);
  // Widok pola bitwy zna drugą stronę (712.4 — obie twarze jawne).
  assert.equal(playerView(s, 'p2').zones.battlefield.find((o) => o.id === jungle.id).transformToCardId, 'drowner-of-truth');
  // {T}: Add {G} or {U} — po odkręceniu jednostka GU w puli.
  s.objects.set(jungle.id, Object.freeze({ ...s.objects.get(jungle.id), tapped: false }));
  exec(s, commands(s).find((c) => c.type === 'activate_ability' && c.objectId === jungle.id));
  assert.deepEqual(s.players[0].manaPool, { UG: 1 }, 'jednostka „G albo U"');
});

test('688 timing: bez land dropu i przy niepustym stosie brak oferty zagrania tyłem', () => {
  const s = scene();
  s.players[0].landPlays = 0;
  assert.equal(landPlay(s), undefined);
  assert.throws(() => { const r = execute(s, { type: 'play_land', playerId: 'p1', objectId: 'dr', face: 'back' }); if (!r.ok) throw new Error(r.reason); }, /illegal_land/);
  const s2 = scene({ hand: [['forest', 'basic-forest']] });
  s2.turn = jumpToStep(s2.turn, 'beginning_of_combat', 'p1');
  s2.turn.activePlayerId = s2.turn.priorityPlayerId = 'p1';
  assert.equal(landPlay(s2), undefined, 'poza fazą główną');
});

test('688 ruling „play" z wygnania (okno impulsu, CR 701.18a): tył zagrywalny z exile; po wygaśnięciu okna — nie', () => {
  const s = scene({ lands: 2 });
  moveObjectDirectly(s, 'dr', 'exile', 'ex-dr');
  s.objects.set('ex-dr', Object.freeze({ ...s.objects.get('ex-dr'), playableUntilTurn: s.turn.number }));
  const play = commands(s).find((c) => c.type === 'play_land' && c.objectId === 'ex-dr');
  assert.deepEqual(play, { type: 'play_land', playerId: 'p1', objectId: 'ex-dr', face: 'back' });
  exec(s, play);
  assert.equal(onBattlefield(s, 'drowned-jungle').length, 1);
  const s2 = scene({ lands: 2 });
  moveObjectDirectly(s2, 'dr', 'exile', 'ex-dr');
  s2.objects.set('ex-dr', Object.freeze({ ...s2.objects.get('ex-dr'), playableUntilTurn: s2.turn.number - 1 }));
  assert.ok(!commands(s2).some((c) => c.type === 'play_land'));
  assert.equal(execute(s2, { type: 'play_land', playerId: 'p1', objectId: 'ex-dr', face: 'back' }).ok, false);
});

test('687 CR 712.6a: tył opuszczający pole bitwy jest znowu kartą FRONTU (grób: MV 7, stwór, nie „land card”), z ręki znów do wyboru', () => {
  const s = scene();
  exec(s, landPlay(s));
  const jungle = onBattlefield(s, 'drowned-jungle')[0];
  moveObjectDirectly(s, jungle.id, 'graveyard', 'gy-dr');
  const inGrave = s.objects.get('gy-dr');
  assert.deepEqual([inGrave.cardId, inGrave.kind, inGrave.manaCost, inGrave.power, inGrave.toughness, inGrave.cardName],
    ['drowner-of-truth', 'creature', 7, 7, 6, 'Drowner of Truth']);
  assert.ok(!(inGrave.types ?? []).includes('Land'), 'ruling: „return target land card\" go nie widzi');
  assert.equal(inGrave.entersTapped, false, 'cechy tyłu nie przeciekają na front');
  assert.ok(inGrave.modalFaces?.back, 'para twarzy zostaje na karcie');
  moveObjectDirectly(s, 'gy-dr', 'hand', 'dr2');
  s.players[0].landPlays = 1;
  assert.ok(commands(s).some((c) => c.type === 'play_land' && c.objectId === 'dr2' && c.face === 'back'));
});

test('687 ruling (realna scena): Circle of the Land Druid „return target land card" nie widzi Drownera w grobie (był Drowned Jungle na polu)', () => {
  const s = scene({ lands: 2 });
  exec(s, landPlay(s));
  moveObjectDirectly(s, onBattlefield(s, 'drowned-jungle')[0].id, 'graveyard', 'gy-dr');
  put(s, 'gy-f1', 'basic-forest', 'graveyard');
  put(s, 'gy-f2', 'basic-forest', 'graveyard');
  put(s, 'druid', 'circle-of-the-land-druid');
  put(s, 'shock', 'shock', 'hand');
  addMana(s, 'p1', 1, { colors: ['R'] });
  exec(s, withTarget(commands(s), 'druid', (c) => c.type === 'cast_spell' && c.objectId === 'shock'));
  passOnce(s); passOnce(s);
  const offers = commands(s).filter((c) => c.type === 'resolve_trigger_target');
  assert.deepEqual(offers.map((c) => c.targetId).sort(), ['gy-f1', 'gy-f2'], 'tylko prawdziwe karty-lądy');
  assert.equal(execute(s, { type: 'resolve_trigger_target', playerId: 'p1', targetId: 'gy-dr' }).ok, false);
});

test('687 rzut z {C} (Spawn poświęcony przed rzutem): trigger NAD czarem → dwa Spawny, potem 7/6 bezbarwny Drowner', () => {
  const s = scene({ lands: 6, spawn: true });
  sacrificeSpawn(s);
  const r = exec(s, castDrowner(s));
  assert.ok(r.events.some((e) => e.type === 'ability_triggered'), 'trigger przy rzucie (601.2i)');
  assert.equal(s.zones.stack.length, 2, 'trigger nad czarem');
  const top = s.objects.get(s.zones.stack.at(-1));
  assert.notEqual(top.cardId === 'drowner-of-truth' && top.kind === 'creature' && !top.triggerEntry, true, 'na wierzchu trigger, nie czar');
  passOnce(s); passOnce(s);
  assert.equal(onBattlefield(s, 'token_eldrazi_spawn').length, 2, 'dwa Spawny');
  assert.equal(s.zones.stack.length, 1, 'Drowner wciąż na stosie');
  passOnce(s); passOnce(s);
  const drowner = onBattlefield(s, 'drowner-of-truth')[0];
  assert.ok(drowner, 'Drowner na polu bitwy');
  assert.deepEqual([drowner.power, drowner.toughness, drowner.manaCost], [7, 6, 7]);
  assert.deepEqual(effectiveColors(drowner), [], 'devoid');
});

test('687 rzut BEZ {C} (7 ziem kolorowych): warunek nie zachodzi — brak triggera i tokenów', () => {
  const s = scene({ lands: 7 });
  const r = exec(s, castDrowner(s));
  assert.ok(!r.events.some((e) => e.type === 'ability_triggered'));
  assert.equal(s.zones.stack.length, 1);
  passOnce(s); passOnce(s);
  assert.equal(onBattlefield(s, 'token_eldrazi_spawn').length, 0);
  assert.ok(onBattlefield(s, 'drowner-of-truth')[0]);
});

test('687 ruling: Drowner skontrowany w odpowiedzi na trigger — trigger i tak tworzy dwa Spawny', () => {
  const s = scene({ lands: 6, spawn: true });
  put(s, 'cancel', 'cancel', 'hand', 'p2');
  for (let i = 0; i < 3; i++) put(s, `i2-${i}`, 'basic-island', 'battlefield', 'p2');
  sacrificeSpawn(s);
  exec(s, castDrowner(s));
  const spellId = s.zones.stack[0];
  passOnce(s); // p1 → p2 dostaje priorytet
  const counter = commands(s, 'p2').find((c) => c.type === 'cast_spell' && c.objectId === 'cancel' && (c.targets ?? []).includes(spellId));
  exec(s, counter);
  for (let i = 0; i < 10 && s.zones.stack.length; i++) passOnce(s);
  assert.equal(onBattlefield(s, 'drowner-of-truth').length, 0, 'Drowner skontrowany');
  assert.ok(s.zones.graveyard.some((id) => s.objects.get(id)?.cardId === 'drowner-of-truth'));
  assert.equal(onBattlefield(s, 'token_eldrazi_spawn').length, 2, 'trigger rozstrzygnięty mimo kontry');
});

test('687 księgowanie {C}: wpis \'C\' nie jest kolorem — Converge/Adamant liczą wyłącznie WUBRG', () => {
  assert.equal(countColorsOfManaSpent(['C', 'C', 'U']), 1);
  assert.equal(countColorsOfManaSpent(['C']), 0);
  const s = scene({ lands: 6, spawn: true });
  sacrificeSpawn(s);
  exec(s, castDrowner(s));
  const spell = s.objects.get(s.zones.stack[0]);
  assert.equal(spell.manaColorsSpent.filter((c) => c === 'C').length, 1, 'jedna jednostka {C} ze Spawna');
  assert.equal(countColorsOfManaSpent(spell.manaColorsSpent), 2, 'G i U');
});

test('687/688 etykiety: tekst triggera, akcja „Zagraj jako ląd\", log zagrania tyłem', () => {
  const def = registry.get('drowner-of-truth');
  const desc = rulesText({ cardId: def.id, controllerId: 'p1', abilities: def.abilities, keywords: [] });
  assert.match(desc, /Gdy rzucisz ten czar, jeśli na jego rzucenie wydano \{C\}: stwórz ×2 token Eldrazi Spawn/);
  assert.match(desc, /na jego rzucenie wydano \{C\}/);
  const s = scene();
  const view = playerView(s, 'p1');
  const session = { nameOf: (id) => registry.get(id)?.name ?? id, nameOfObject: (id) => registry.get(s.objects.get(id)?.cardId)?.name ?? id };
  assert.equal(commandLabel(landPlay(s), session, view), 'Zagraj jako ląd: Drowned Jungle (tył karty Drowner of Truth)');
  const helpers = { nameOf: session.nameOf, nameOfObject: (id) => id };
  assert.equal(describeGameEvent({ type: 'land_played', playerId: 'p2', object: { cardId: 'drowned-jungle' }, entersTapped: true, modalBack: true, frontCardId: 'drowner-of-truth' }, helpers, { p1: 'Ty', p2: 'Rywal' }, { drugaOsoba: false }),
    'Rywal zagrywa Drowned Jungle (tył karty Drowner of Truth) (wchodzi tapnięty)');
});

test('688 bot: tył MDFC przegrywa ze zwykłym lądem z ręki; bez innego lądu i z odległym frontem gra się jak ląd', () => {
  const bot = createHeuristicBot({ seed: 687 });
  // (1) zwykły Forest w ręce — Forest wygrywa, front zostaje czarem.
  const s = scene({ lands: 2, hand: [['forest', 'basic-forest']] });
  const view = playerView(s, 'p1');
  const plays = commands(s).filter((c) => c.type === 'play_land');
  const back = plays.find((c) => c.face === 'back');
  const forest = plays.find((c) => c.objectId === 'forest');
  assert.ok(bot.scoreOf(view, forest) > bot.scoreOf(view, back), 'zwykły ląd przed tyłem MDFC');
  // (2) brak innych lądów, front daleko (2 ziemie, MV 7) — tył to pełnoprawny land drop.
  const s2 = scene({ lands: 2 });
  const v2 = playerView(s2, 'p1');
  const back2 = landPlay(s2);
  assert.ok(bot.scoreOf(v2, back2) > 40, `tył jako land drop (${bot.scoreOf(v2, back2)})`);
  assert.equal(bot.chooseCommand(v2).face, 'back');
  // (3) front rzucalny w następnej turze (6 ziem): kara za utratę czaru.
  const s3 = scene({ lands: 6 });
  const v3 = playerView(s3, 'p1');
  assert.ok(bot.scoreOf(v3, landPlay(s3)) < bot.scoreOf(v2, back2) - 30, 'bliski front obniża zagranie tyłem');
});

test('688 bot: wycena land dropu czyta cechy TYŁU (kolory G/U), nie frontu-stwora', () => {
  const bot = createHeuristicBot({ seed: 688 });
  const score = (extra) => {
    const s = game();
    put(s, 'dr', 'drowner-of-truth', 'hand');
    put(s, 'x', extra, 'hand');
    put(s, 'm0', 'basic-mountain'); put(s, 'm1', 'basic-mountain');
    for (let i = 0; i < 4; i++) { put(s, `lib1-${i}`, 'basic-forest', 'library', 'p1'); put(s, `lib2-${i}`, 'basic-island', 'library', 'p2'); }
    return bot.scoreOf(playerView(s, 'p1'), landPlay(s));
  };
  // Cancel ({1}{U}{U}) czeka na niebieskie źródło, Shock ({R}) jest już pokryty
  // Mountainami — tylko ląd dający U (tył) różnicuje te ręce na korzyść Cancel.
  assert.ok(score('cancel') > score('shock'), `${score('cancel')} vs ${score('shock')}`);
});

test('688 walidacja execute: face:\'back\' na karcie bez tyłu-lądu jest odrzucone, stan bez zmian', () => {
  const s = scene();
  put(s, 'bear', 'cancel', 'hand');
  put(s, 'forest', 'basic-forest', 'hand');
  for (const objectId of ['bear', 'forest']) {
    const r = execute(s, { type: 'play_land', playerId: 'p1', objectId, face: 'back' });
    assert.equal(r.ok, false, objectId);
  }
  assert.equal(s.players[0].landPlays, 1);
  assert.equal(s.zones.battlefield.filter((id) => s.objects.get(id).controllerId === 'p1').length, 6);
});

test('688 aggro-bot: zwykły ląd przed tyłem MDFC (niezależnie od kolejności ręki); sam tył — zagrany', () => {
  const bot = createAggroBot();
  const s = scene({ lands: 1, hand: [['forest', 'basic-forest']] });
  assert.equal(bot.chooseCommand(playerView(s, 'p1')).objectId, 'forest');
  const s2 = scene({ lands: 1 });
  assert.deepEqual(bot.chooseCommand(playerView(s2, 'p1')), { type: 'play_land', playerId: 'p1', objectId: 'dr', face: 'back' });
});

test('688 ścieżka stołu (createSession): oferta „Zagraj jako ląd\", apply, log w 2. osobie, widok pola z drugą twarzą', async () => {
  const { BOT_ID, HUMAN_ID, createSession } = await import('../src/table/session.js');
  const session = createSession({ registry, decks: new Map([[HUMAN_ID, Array(40).fill('drowner-of-truth')], [BOT_ID, Array(40).fill('basic-plains')]]), seed: 7, pauseOnBotMoves: true });
  let play = null;
  for (let i = 0; i < 50 && !play; i++) {
    if (session.botPausePending) { session.clearBotMoves(); session.continueBotPlay(); continue; }
    const v = session.view();
    play = v.legalCommands.find((c) => c.type === 'play_land' && c.face === 'back') ?? null;
    if (play) break;
    const cmd = v.legalCommands.find((c) => c.type !== 'concede');
    assert.ok(cmd && session.apply(cmd).ok);
  }
  assert.ok(play, 'oferta zagrania tyłem dotarła do stołu');
  assert.equal(commandLabel(play, session, session.view()), 'Zagraj jako ląd: Drowned Jungle (tył karty Drowner of Truth)');
  assert.ok(session.apply(play).ok);
  assert.ok(session.logTextAll().split('\n').includes('Zagrywasz Drowned Jungle (tył karty Drowner of Truth) (wchodzi tapnięty)'));
  const jungle = session.view().zones.battlefield.find((o) => o.cardId === 'drowned-jungle');
  assert.equal(jungle?.transformToCardId, 'drowner-of-truth', 'podgląd drugiej strony (712.4)');
});
