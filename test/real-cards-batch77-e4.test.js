// Batch 77 / E4 (kolekcja 695, właściciel 2026-12-05): Time Wipe.
// Plan: docs/plans/PLAN_2026-12-05-batch77-kart.md. Oracle i rulingi:
// docs/cards/scryfall-time-wipe.json. Sceny REALNE: obiekty przez
// createCardDeck, akcje wyłącznie z playerView(...).legalCommands + execute.
//
// Źródła reguł (ADR 0030, CR 2026-11-06 z mirrora nwgarne/mtg-data):
// - CR 608.2c: „The controller of the spell or ability follows its
//   instructions in the order written.\" — najpierw powrót, potem zniszczenie.
// - CR 108.3: „The owner of a card in the game is the player who started the
//   game with it in their deck.\" — powrót „to its owner's hand\".
// - CR 701.8a: „To destroy a permanent, move it from the battlefield to its
//   owner's graveyard.\" — regeneracja działa (Oracle jej nie zabrania).
// - CR 111.8: „A token that has left the battlefield can't move to another
//   zone or come back onto the battlefield.\"; CR 704.5d: „If a token is in a
//   zone other than the battlefield, it ceases to exist.\"
// - Ruling 2019-05-03: „You chose which creature to return to its owner's hand
//   while Time Wipe is resolving. No player may take any actions between the
//   time you choose the creature to return and the time other creatures are
//   destroyed.\"
// - Ruling 2019-05-03: „If you control no creatures, you simply destroy all
//   creatures.\"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { createBattlefieldToken } from '../src/engine/tokens.js';
import { describeSpellEffects, commandLabel, choiceGroupTitle } from '../src/table/render.js';
import { describeGameEvent } from '../src/table/session.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const registry = createCardRegistry();
function game(active = 'p1') {
  const state = createGameState({ seed: 77, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', active);
  state.turn.activePlayerId = state.turn.priorityPlayerId = active;
  return state;
}
function put(s, id, cardId, zone = 'battlefield', player = 'p1', patch = {}) {
  const [e] = createCardDeck({ cardIds: [cardId], ownerId: player, registry });
  const { id: _i, instanceId: _n, cardId: _c, ownerId: _o, controllerId: _k, zone: _z, objectId: _b, ...rest } = e;
  addObject(s, { id, instanceId: `i-${id}`, cardId, ownerId: player, controllerId: player, zone, ...rest, ...patch });
}
const commands = (s, p = 'p1') => playerView(s, p).legalCommands;
const isWipe = (c) => c.type === 'cast_spell' && c.objectId === 'wipe';
const choices = (s, p = 'p1') => commands(s, p).filter((c) => c.type === 'resolve_sacrifice_choice');
/** Token 6/5 (realna ścieżka tworzenia — addObject nie przyjmuje `isToken`). */
const TOKEN = Symbol('token');
function scene(creatures = []) {
  const s = game();
  put(s, 'wipe', 'time-wipe', 'hand');
  for (const [id, cardId, owner = 'p1', patch = {}] of creatures) {
    if (cardId === TOKEN) {
      const t = createBattlefieldToken(s, owner, { cardId: 'token_beast', name: 'Beast', power: 6, toughness: 5, types: ['Creature'], subtypes: ['Beast'], colors: ['G'] });
      tokenIds.set(id, t.id ?? t);
      continue;
    }
    put(s, id, cardId, 'battlefield', owner, patch);
  }
  addMana(s, 'p1', 2, { colors: ['W'] });
  addMana(s, 'p1', 1, { colors: ['U'] });
  addMana(s, 'p1', 2);
  return s;
}
/** Rzut + przekazywanie priorytetu aż do decyzji albo pustego stosu. */
function castAndPass(s) {
  const cast = commands(s).find(isWipe);
  assert.ok(cast, 'Time Wipe (bez celu) w ofercie');
  const r = execute(s, cast); assert.ok(r.ok, r.reason);
  for (let i = 0; i < 20 && s.zones.stack.length && !s.pendingSacrifice; i++) {
    const p = commands(s, s.turn.priorityPlayerId).find((x) => x.type === 'pass_priority');
    assert.ok(p, 'pass przy niepustym stosie');
    const rr = execute(s, p); assert.ok(rr.ok, rr.reason);
  }
}
/** Dokończenie: przekazywanie priorytetu (np. triggery dies) aż do pustego stosu. */
function drain(s) {
  for (let i = 0; i < 20 && s.zones.stack.length; i++) {
    const p = commands(s, s.turn.priorityPlayerId).find((x) => x.type === 'pass_priority');
    const rr = execute(s, p); assert.ok(rr.ok, rr.reason);
  }
}
const tokenIds = new Map();
const cardsIn = (s, zone, p) => [...s.objects.values()].filter((o) => o.zone === zone && o.ownerId === p).map((o) => o.cardId).sort();
const creaturesOnField = (s) => s.zones.battlefield.filter((id) => s.objects.get(id)?.kind === 'creature');

test('Batch77/E4: Time Wipe — dane zgodne z drukiem TDC #308, plan 1:1, rulingi w snapshocie', () => {
  const def = registry.get('time-wipe');
  const snap = JSON.parse(fs.readFileSync('docs/cards/scryfall-time-wipe.json', 'utf8'));
  assert.equal(snap.set, 'tdc'); assert.equal(snap.collector_number, '308');
  assert.equal(snap.rulings.length, 2, 'ADR 0028: oba rulingi 2019-05-03 w snapshocie');
  assert.equal(def.oracleText, snap.oracle_text);
  assert.equal(def.plan, 'Ravnica'); assert.equal(def.artId, 695);
  assert.equal(MANA_COSTS['time-wipe'], '{2}{W}{W}{U}'); assert.equal(def.manaCost, snap.cmc);
  assert.deepEqual(def.colors, ['W', 'U']);
  assert.deepEqual(def.support, { status: 'supported', limitations: [] });
  assert.equal(def.spell.timing, 'sorcery');
  assert.deepEqual(def.spell.effects.map((e) => e.type), ['return_creature_you_control_to_owners_hand', 'destroy_all'], 'CR 608.2c: kolejność Oracle');
  assert.ok(def.imageUri.includes(snap.image_uris.large.split('/').at(-1).split('?')[0]));
});

test('695: bez celu — wybór przy rozstrzyganiu, kandydaci to WYŁĄCZNIE moje stwory; cudzego nie da się wskazać', () => {
  const s = scene([['mine-a', 'armored-skaab'], ['mine-b', 'highland-game'], ['theirs', 'dawnhand-eulogist', 'p2']]);
  const cast = commands(s).find(isWipe);
  assert.ok(!cast.targets?.length && !cast.targetChoice, 'rzut bez celów (ruling: wybór przy rozstrzyganiu)');
  castAndPass(s);
  assert.ok(s.pendingSacrifice, 'decyzja przy rozstrzyganiu');
  assert.equal(s.pendingSacrifice.moveTo, 'hand');
  assert.deepEqual(choices(s).map((c) => c.targetId).sort(), ['mine-a', 'mine-b']);
  assert.deepEqual(choices(s, 'p2'), [], 'rywal nie podejmuje tej decyzji');
  assert.equal(playerView(s, 'p1').pendingSacrifice.moveTo, 'hand', 'PlayerView niesie wariant decyzji');
  const bad = execute(s, { type: 'resolve_sacrifice_choice', playerId: 'p1', targetId: 'theirs' });
  assert.equal(bad.ok, false, 'stwór rywala nie jest „a creature you control\"');
  assert.ok(s.pendingSacrifice, 'odrzucona komenda nie rozstrzyga decyzji');
});

test('695: wybrany wraca na rękę, wszystkie inne stwory OBU stron giną w tej samej komendzie (bez okna priorytetu); triggery dies odpalają', () => {
  const s = scene([['keep', 'dawnhand-eulogist'], ['mine-dies', 'highland-game'], ['theirs-dies', 'highland-game', 'p2'], ['theirs-b', 'armored-skaab', 'p2']]);
  castAndPass(s);
  const life = { p1: s.players.find((p) => p.id === 'p1').life, p2: s.players.find((p) => p.id === 'p2').life };
  const pick = choices(s).find((c) => c.targetId === 'keep');
  const r = execute(s, pick); assert.ok(r.ok, r.reason);
  // Ruling: nikt nie działa między wyborem a zniszczeniem — po tej jednej
  // komendzie pole jest już puste, a czar w grobie.
  assert.deepEqual(creaturesOnField(s), [], 'zniszczenie w tej samej komendzie co wybór');
  assert.equal(s.pendingSacrifice, null);
  assert.ok(cardsIn(s, 'hand', 'p1').includes('dawnhand-eulogist'), 'wybrany na ręce właściciela');
  assert.ok(!cardsIn(s, 'graveyard', 'p1').includes('dawnhand-eulogist'));
  assert.deepEqual(cardsIn(s, 'graveyard', 'p1'), ['highland-game', 'time-wipe']);
  assert.deepEqual(cardsIn(s, 'graveyard', 'p2'), ['armored-skaab', 'highland-game']);
  // CR 608.2c: kolejność zdarzeń tej komendy — najpierw powrót, potem śmierci.
  const bounceAt = r.events.findIndex((e) => e.type === 'object_moved' && e.toZone === 'hand');
  const firstDeath = r.events.findIndex((e) => e.type === 'permanent_destroyed');
  assert.ok(bounceAt >= 0 && firstDeath > bounceAt, `powrót przed zniszczeniem (${bounceAt} < ${firstDeath})`);
  drain(s);
  assert.equal(s.players.find((p) => p.id === 'p1').life, life.p1 + 2, 'Highland Game p1: dies → +2');
  assert.equal(s.players.find((p) => p.id === 'p2').life, life.p2 + 2, 'Highland Game p2: dies → +2');
});

test('695 CR 108.3: przejęty stwór rywala wraca na rękę WŁAŚCICIELA, nie kontrolera', () => {
  const s = scene([['stolen', 'dawnhand-eulogist', 'p2', { controllerId: 'p1' }], ['mine', 'armored-skaab']]);
  castAndPass(s);
  assert.deepEqual(choices(s).map((c) => c.targetId).sort(), ['mine', 'stolen'], 'kontroluję przejętego — jest kandydatem');
  const r = execute(s, choices(s).find((c) => c.targetId === 'stolen')); assert.ok(r.ok, r.reason);
  assert.ok(cardsIn(s, 'hand', 'p2').includes('dawnhand-eulogist'), 'ręka właściciela (p2)');
  assert.ok(!cardsIn(s, 'hand', 'p1').includes('dawnhand-eulogist'));
  assert.deepEqual(cardsIn(s, 'graveyard', 'p1'), ['armored-skaab', 'time-wipe']);
});

test('695 ruling: bez moich stworów — samo zniszczenie, bez decyzji; jeden kandydat — bez decyzji (brak wyboru)', () => {
  const none = scene([['theirs', 'highland-game', 'p2'], ['theirs-b', 'armored-skaab', 'p2']]);
  castAndPass(none);
  assert.equal(none.pendingSacrifice, null, 'nic do wyboru');
  assert.deepEqual(creaturesOnField(none), []);
  assert.deepEqual(cardsIn(none, 'graveyard', 'p2'), ['armored-skaab', 'highland-game']);

  const one = scene([['only', 'dawnhand-eulogist'], ['theirs', 'armored-skaab', 'p2']]);
  castAndPass(one);
  assert.equal(one.pendingSacrifice, null, 'jedyny kandydat — wynik wymuszony');
  assert.deepEqual(creaturesOnField(one), []);
  assert.ok(cardsIn(one, 'hand', 'p1').includes('dawnhand-eulogist'));
  assert.deepEqual(cardsIn(one, 'graveyard', 'p2'), ['armored-skaab']);
});

test('695 CR 701.8a: zniszczenie, nie „can\'t be regenerated\" — tarcza regeneracji ratuje stwora rywala', () => {
  const s = scene([['theirs', 'armored-skaab', 'p2'], ['theirs-b', 'highland-game', 'p2']]);
  s.regenerationShields = ['theirs'];
  castAndPass(s);
  assert.deepEqual(creaturesOnField(s), ['theirs'], 'zregenerowany zostaje na polu');
  assert.equal(s.objects.get('theirs').tapped, true, 'CR 701.19a: regeneracja tapuje');
  assert.deepEqual(cardsIn(s, 'graveyard', 'p2'), ['highland-game']);
});

test('695 CR 111.8/704.5d: wybrany token „wraca na rękę\" i przestaje istnieć', () => {
  const s = scene([['tok', TOKEN], ['mine', 'armored-skaab']]);
  castAndPass(s);
  const tokId = tokenIds.get('tok');
  assert.ok(s.objects.get(tokId)?.isToken, 'token na polu');
  const r = execute(s, choices(s).find((c) => c.targetId === tokId)); assert.ok(r.ok, r.reason);
  assert.equal([...s.objects.values()].filter((o) => o.isToken && o.zone !== 'battlefield' && o.zone !== undefined).length, 0, 'token nie istnieje poza polem');
  assert.deepEqual(cardsIn(s, 'graveyard', 'p1'), ['armored-skaab', 'time-wipe']);
});

test('695 etykiety: opis czaru, tytuł decyzji, etykieta opcji i log mówią „wraca na rękę\", nie „poświęć\"', () => {
  const def = registry.get('time-wipe');
  const desc = describeSpellEffects(def.spell);
  assert.match(desc, /wraca na rękę właściciela/);
  assert.match(desc, /zniszcz wszystkie stwory/);
  const s = scene([['a', 'armored-skaab'], ['b', 'highland-game']]);
  castAndPass(s);
  const view = playerView(s, 'p1');
  const opts = choices(s);
  const session = { nameOf: (id) => registry.get(id)?.name ?? id, nameOfObject: (id) => registry.get(s.objects.get(id)?.cardId)?.name ?? id };
  assert.equal(choiceGroupTitle({ options: opts }, session, view), 'Time Wipe — wybierz stwora, który wraca na rękę (reszta zostanie zniszczona)');
  assert.deepEqual(opts.map((o) => commandLabel(o, session, view)).sort(), ['Wróć na rękę: Armored Skaab (Ty)', 'Wróć na rękę: Highland Game (Ty)']);
  const ev = s.events.find((e) => e.type === 'sacrifice_choice_required');
  assert.ok(ev, 'zdarzenie decyzji wyemitowane');
  assert.equal(ev.moveTo, 'hand');
  const helpers = { nameOf: session.nameOf, nameOfObject: (id) => id };
  assert.equal(describeGameEvent(ev, helpers, { p1: 'Ty', p2: 'Rywal' }, { drugaOsoba: false }),
    'Time Wipe: Ty wskazuje własnego stwora, który wraca na rękę właściciela');
});

test('695 bot (decyzja): ocala NAJCENNIEJSZEGO własnego stwora; token i przejęty cudzy są warte 0 (scoreOf)', () => {
  const s = scene([['small', 'highland-game'], ['big', 'segmented-krotiq'], ['mid', 'dawnhand-eulogist'],
    ['tok', TOKEN], ['stolen', 'segmented-krotiq', 'p2', { controllerId: 'p1' }]]);
  castAndPass(s);
  const view = playerView(s, 'p1');
  const bot = createHeuristicBot({ seed: 695 });
  assert.equal(bot.chooseCommand(view).targetId, 'big');
  const tokId = tokenIds.get('tok');
  const sc = Object.fromEntries(choices(s).map((c) => [c.targetId === tokId ? 'tok' : c.targetId, bot.scoreOf(view, c)]));
  assert.ok(sc.big > sc.mid && sc.mid > sc.small, `kolejność wartości: ${JSON.stringify(sc)}`);
  assert.equal(sc.tok, sc.stolen, 'token i cudzy — ta sama (zerowa) wartość ocalenia');
  assert.ok(sc.small > sc.tok, 'nawet mały własny stwór > token / cudzy');
  assert.equal(sc.big - sc.mid, (6 * 2 + 5) - (3 * 2 + 3), 'różnica = różnica strat 2P+T (sacrificePermanentLoss)');
});

test('695 bot (rzut): ocalony własny stwór nie wchodzi do trafionych — wipe przy przewadze rywala na stole opłaca się', () => {
  const score = (mine) => {
    const s = scene([...mine, ['t1', 'dawnhand-eulogist', 'p2'], ['t2', 'skeletal-kathari', 'p2']]);
    const view = playerView(s, 'p1');
    return createHeuristicBot({ seed: 695 }).scoreOf(view, view.legalCommands.find(isWipe));
  };
  const alone = score([['big', 'segmented-krotiq']]);
  const none = score([]);
  // Jedyny własny stwór zostaje ocalony — strata własna 0. Różnica względem
  // „bez stworów" to wyłącznie składnik zagrożenia życia: mój bloker już dziś
  // ogranicza nieblokowany atak rywala, więc zamiatanie zdejmuje mniej
  // zagrożenia (kilka punktów), a nie strata ciała 6/5 (dziesiątki punktów).
  assert.ok(alone <= none && none - alone < 5, `ocalony nie liczy się do strat (alone=${alone}, none=${none})`);
  const withSecond = score([['big', 'segmented-krotiq'], ['small', 'highland-game']]);
  assert.ok(withSecond < alone, 'drugi własny stwór (nieocalony) obniża wartość');
  const tokenOnly = score([['tok', TOKEN]]);
  assert.ok(none - tokenOnly > 10, `token nie jest „ocalony" (przestaje istnieć) — liczy się do strat jak ciało 6/5 (none=${none}, token=${tokenOnly})`);
});

test('695 bot (rzut): Time Wipe liczy się jak czysty czar masowy — start od kosztu karty (massDestroyCastCost), nie od spellBase', () => {
  const s = scene([['big', 'segmented-krotiq'], ['t1', 'dawnhand-eulogist', 'p2'], ['t2', 'skeletal-kathari', 'p2']]);
  const view = playerView(s, 'p1');
  const cast = view.legalCommands.find(isWipe);
  const at = (params) => createHeuristicBot({ seed: 695, params }).scoreOf(view, cast);
  assert.equal(at({ massDestroyCastCost: 10 }) - at({ massDestroyCastCost: 20 }), 10, 'koszt karty masowej odejmowany 1:1');
  assert.equal(at({ spellBase: 0 }), at({ spellBase: 100 }), 'premia spellBase nie dotyczy czaru masowego');
});

test('695 bot (rzut): ocalony stwór schodzi ze stołu także jako BLOKER — model zagrożenia nie liczy go po zamiataniu', () => {
  // Rywal: niezniszczalny 3/2 (przeżyje) + 3/3. Ja: 6/5 (ocalony → ręka).
  // Dziś mój 6/5 blokuje jednego, więc nieblokowany atak = 3; po Time Wipe
  // zostaje niezniszczalny 3/2 i NIC na mojej stronie → wciąż 3. Zagrożenie
  // zdjęte = 0, więc waga składnika zagrożenia nie może zmieniać oceny.
  const s = scene([['big', 'segmented-krotiq'], ['ind', 'skeletal-kathari', 'p2', { keywords: ['indestructible'] }], ['t2', 'dawnhand-eulogist', 'p2']]);
  const view = playerView(s, 'p1');
  assert.ok(view.zones.battlefield.find((o) => o.id === 'ind').keywords.includes('indestructible'));
  const cast = view.legalCommands.find(isWipe);
  const at = (params) => createHeuristicBot({ seed: 695, params }).scoreOf(view, cast);
  assert.equal(at({ massDestroyThreatWeight: 0 }), at({ massDestroyThreatWeight: 100 }), 'brak zdjętego zagrożenia');
});
