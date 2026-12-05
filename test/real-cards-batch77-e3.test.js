// Batch 77 / E3 (kolekcja 694, właściciel 2026-12-05): Aim for the Head.
// Plan: docs/plans/PLAN_2026-12-05-batch77-kart.md. Oracle i ruling:
// docs/cards/scryfall-aim-for-the-head.json. Sceny REALNE: obiekty przez
// createCardDeck, akcje wyłącznie z playerView(...).legalCommands + execute.
//
// Źródła reguł (ADR 0030, CR 2026-11-06 z mirrora nwgarne/mtg-data):
// - CR 205.3m: „Creatures and kindreds share their lists of subtypes; these
//   subtypes are called creature types.\" — „target Zombie\" to PERMANENT
//   z typem stwora Zombie (stwór albo Kindred).
// - CR 702.73a: „Changeling … means “This object is every creature type.”\"
// - CR 700.2a: „If one of the modes would be illegal (due to an inability to
//   choose legal targets, for example), that mode can't be chosen.\"
// - CR 608.2b: cel, który przestał być legalny, nie jest dotknięty efektem.
// - CR 701.9a: „To discard a card, move it from its owner's hand to that
//   player's graveyard.\"; CR 701.13a: „To exile an object, move it to the
//   exile zone from wherever it is.\" — wygnanie z ręki NIE jest discardem.
// - CR 701.9b (analogia wyboru): domyślnie wybiera gracz, którego karty
//   dotyczą — tu Oracle wprost: „Target opponent exiles two cards from
//   THEIR hand\".
// - Ruling 2021-11-19: „If the target opponent only has one card in hand,
//   they will exile that card.\"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { describeSpellEffects, commandLabel, choiceGroupTitle } from '../src/table/render.js';
import { describeGameEvent } from '../src/table/session.js';
import { withTargets } from './helpers/target-offer.js';
import { targetCommandForSelection } from '../src/protocol/target-choice.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { chooseOneOrBothPlanOf, commandForChooseOneOrBoth } from '../src/table/multi-target.js';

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
const isAim = (modeIndex) => (c) => c.type === 'cast_spell' && c.objectId === 'aim' && c.modeIndex === modeIndex;
function passUntilEmpty(s) {
  for (let i = 0; i < 20 && s.zones.stack.length && !s.pendingDiscardChoice; i++) {
    const c = commands(s, s.turn.priorityPlayerId).find((x) => x.type === 'pass_priority');
    assert.ok(c, 'pass przy niepustym stosie');
    const r = execute(s, c); assert.ok(r.ok, r.reason);
  }
}
const handOf = (s, p) => s.zones.hand.filter((id) => s.objects.get(id)?.ownerId === p);
const cardsIn = (s, zone, p) => [...s.objects.values()].filter((o) => o.zone === zone && o.ownerId === p).map((o) => o.cardId).sort();
function scene({ zombies = [], hand = [] } = {}) {
  const s = game();
  put(s, 'aim', 'aim-for-the-head', 'hand');
  for (const [id, cardId, owner = 'p2', patch = {}] of zombies) put(s, id, cardId, 'battlefield', owner, patch);
  hand.forEach((cardId, i) => put(s, `h${i}`, cardId, 'hand', 'p2'));
  addMana(s, 'p1', 3, { colors: ['B'] });
  return s;
}
function castExileFromHand(s) {
  const cast = withTargets(commands(s), ['p2'], isAim(1));
  assert.ok(cast, 'tryb 2 z celem „target opponent\" jest w ofercie');
  const r = execute(s, cast); assert.ok(r.ok, r.reason);
  passUntilEmpty(s);
}

test('Batch77/E3: Aim for the Head — dane zgodne z drukiem VOW #92, plan 1:1, ruling w snapshocie', () => {
  const def = registry.get('aim-for-the-head');
  const snap = JSON.parse(fs.readFileSync('docs/cards/scryfall-aim-for-the-head.json', 'utf8'));
  assert.equal(snap.set, 'vow'); assert.equal(snap.collector_number, '92');
  assert.equal(snap.rulings.length, 1, 'ADR 0028: ruling 2021-11-19 w snapshocie');
  assert.equal(def.oracleText, snap.oracle_text);
  assert.equal(def.plan, 'Innistrad'); assert.equal(def.artId, 694);
  assert.equal(MANA_COSTS['aim-for-the-head'], '{2}{B}'); assert.equal(def.manaCost, snap.cmc);
  assert.deepEqual(def.support, { status: 'supported', limitations: [] });
  assert.equal(def.spell.timing, 'sorcery');
  assert.ok(def.imageUri.includes(snap.image_uris.large.split('/').at(-1).split('?')[0]));
});

test('694 tryb 1: „target Zombie\" = permanent z typem stwora — Zombie, changeling i Kindred Zombie tak; zwykły stwór i Kindred bez Zombie nie', () => {
  const s = scene({
    zombies: [
      ['zombie', 'armored-skaab'],
      ['changeling', 'changeling-berserker'],
      // Syntetyczny Kindred Zombie (w katalogu nie ma takiego druku) — obiekt
      // testowy z realnej karty Kindred z podmienionym podtypem (CR 205.3m).
      ['kindred-zombie', 'altar-of-the-goyf', 'p2', { subtypes: ['Zombie'] }],
      ['kindred-other', 'altar-of-the-goyf'],
      ['human', 'oscorp-research-team'],
      ['own-zombie', 'armored-skaab', 'p1'],
    ],
  });
  const seed = commands(s).find(isAim(0));
  assert.ok(seed, 'tryb 1 w ofercie, gdy jest legalny Zombie');
  for (const id of ['zombie', 'changeling', 'kindred-zombie', 'own-zombie']) {
    assert.ok(withTargets(commands(s), [id], isAim(0)), `${id}: legalny cel „target Zombie\"`);
  }
  for (const id of ['kindred-other', 'human']) {
    assert.equal(withTargets(commands(s), [id], isAim(0)), null, `${id}: brak typu Zombie — nie jest celem`);
  }
  // Wykonanie: wygnanie, nie zniszczenie.
  const r = execute(s, withTargets(commands(s), ['changeling'], isAim(0))); assert.ok(r.ok, r.reason);
  passUntilEmpty(s);
  assert.equal(s.objects.get('changeling'), undefined, 'obiekt opuścił pole (nowe id w nowej strefie, CR 400.7)');
  assert.deepEqual(cardsIn(s, 'exile', 'p2'), ['changeling-berserker'], 'wygnany, nie w grobie');
  assert.ok(!cardsIn(s, 'graveyard', 'p2').includes('changeling-berserker'));
});

test('694 CR 700.2a: bez legalnego Zombie trybu 1 nie ma w ofercie; tryb 2 („target opponent\") jest zawsze', () => {
  const s = scene({ zombies: [['human', 'oscorp-research-team']], hand: [] });
  assert.equal(commands(s).find(isAim(0)), undefined, 'tryb bez legalnego celu nie może być wybrany');
  const mode2 = withTargets(commands(s), ['p2'], isAim(1));
  assert.ok(mode2, 'przeciwnik jest legalnym celem nawet z pustą ręką');
  assert.equal(withTargets(commands(s), ['p1'], isAim(1)), null, '„target OPPONENT\" — rzucający nie jest celem');
});

test('694 CR 608.2b: Zombie traci typ przed rozstrzygnięciem — cel nielegalny, nic nie zostaje wygnane', () => {
  const s = scene({ zombies: [['zombie', 'armored-skaab']] });
  const r = execute(s, withTargets(commands(s), ['zombie'], isAim(0))); assert.ok(r.ok, r.reason);
  const z = s.objects.get('zombie');
  s.objects.set('zombie', Object.freeze({ ...z, subtypes: ['Human'] }));
  passUntilEmpty(s);
  assert.equal(s.objects.get('zombie')?.zone, 'battlefield', 'stwór bez typu Zombie zostaje na polu');
  assert.deepEqual(cardsIn(s, 'exile', 'p2'), []);
});

test('694 tryb 2: wybiera PRZECIWNIK (nie rzucający), dwie karty z jego ręki idą na wygnanie — nie do grobu, bez madness i bez card_discarded', () => {
  const s = scene({ hand: ['terminal-agony', 'armored-skaab', 'oscorp-research-team', 'basic-swamp', 'basic-island'] });
  const eventsBefore = s.events.length;
  castExileFromHand(s);
  assert.ok(s.pendingDiscardChoice, 'blokująca decyzja wyboru kart');
  assert.equal(s.pendingDiscardChoice.destination, 'exile');
  assert.equal(s.turn.priorityPlayerId, 'p2', 'decyduje przeciwnik-cel');
  assert.ok(!commands(s, 'p1').some((c) => c.type === 'resolve_discard_choice'), 'rzucający nie wybiera kart');
  const view = playerView(s, 'p2');
  assert.deepEqual({ count: view.pendingDiscardChoice.count, destination: view.pendingDiscardChoice.destination }, { count: 2, destination: 'exile' });
  const offers = view.legalCommands.filter((c) => c.type === 'resolve_discard_choice');
  assert.equal(offers.length, 5, 'każda karta ręki jest kandydatem');
  // Przeciwnik wybiera dwie karty pojedynczo (ścieżka sekwencyjna silnika),
  // w tym kartę z madness.
  const pick = (cardId) => playerView(s, 'p2').legalCommands.find((c) => c.type === 'resolve_discard_choice' && s.objects.get(c.cardId)?.cardId === cardId);
  assert.ok(execute(s, pick('terminal-agony')).ok);
  assert.ok(s.pendingDiscardChoice, 'druga karta — decyzja trwa');
  assert.equal(s.pendingDiscardChoice.destination, 'exile', 'kolejny krok zachowuje strefę docelową');
  assert.ok(execute(s, pick('armored-skaab')).ok);
  passUntilEmpty(s);
  assert.equal(s.pendingDiscardChoice, null);
  assert.deepEqual(cardsIn(s, 'exile', 'p2'), ['armored-skaab', 'terminal-agony'], 'obie wybrane karty na wygnaniu');
  assert.deepEqual(cardsIn(s, 'graveyard', 'p2'), [], 'nic nie trafia do grobu (to nie discard, CR 701.9a)');
  assert.equal(handOf(s, 'p2').length, 3);
  const evs = s.events.slice(eventsBefore);
  assert.equal(evs.filter((e) => e.type === 'card_discarded').length, 0, 'brak zdarzeń odrzucenia (triggery „discards\" nie odpalają)');
  assert.equal(s.madnessQueue.length, 0, 'madness działa tylko przy odrzuceniu (CR 702.35a)');
  const moved = evs.filter((e) => e.type === 'object_moved' && e.exiledFromHand);
  assert.equal(moved.length, 2);
  assert.ok(moved.every((e) => e.fromZone === 'hand' && e.toZone === 'exile' && e.playerId === 'p2' && e.sourceCardId === 'aim-for-the-head'));
  assert.deepEqual(cardsIn(s, 'graveyard', 'p1'), ['aim-for-the-head'], 'czar w grobie po rozstrzygnięciu');
});

test('694 tryb 2: wybór jednym poleceniem `cardIds` (kreator UI) — dokładnie dwie różne karty; inna liczba odrzucona', () => {
  const s = scene({ hand: ['armored-skaab', 'oscorp-research-team', 'basic-swamp'] });
  castExileFromHand(s);
  const ids = handOf(s, 'p2');
  assert.equal(execute(s, { type: 'resolve_discard_choice', playerId: 'p2', cardIds: [ids[0]] }).ok, false, 'jedna karta przy wymaganych dwóch');
  assert.equal(execute(s, { type: 'resolve_discard_choice', playerId: 'p1', cardIds: ids.slice(0, 2) }).ok, false, 'rzucający nie decyduje');
  assert.ok(execute(s, { type: 'resolve_discard_choice', playerId: 'p2', cardIds: ids.slice(0, 2) }).ok);
  passUntilEmpty(s);
  assert.equal(cardsIn(s, 'exile', 'p2').length, 2);
  assert.equal(cardsIn(s, 'graveyard', 'p2').length, 0);
});

test('694 ruling 2021-11-19: przy jednej karcie w ręce przeciwnik wygnuje ją bez decyzji; przy dwóch — obie; przy zerze nic', () => {
  for (const [hand, expectedExile] of [[['armored-skaab'], 1], [['armored-skaab', 'basic-swamp'], 2], [[], 0]]) {
    const s = scene({ hand });
    castExileFromHand(s);
    assert.equal(s.pendingDiscardChoice, null, `ręka ${hand.length}: brak wyboru (wymuszone w całości)`);
    assert.equal(s.zones.stack.length, 0, 'czar rozstrzygnięty w tej samej sekwencji');
    assert.equal(cardsIn(s, 'exile', 'p2').length, expectedExile);
    assert.equal(handOf(s, 'p2').length, 0);
    assert.equal(cardsIn(s, 'graveyard', 'p2').length, 0);
  }
});

test('694 etykiety PL: kafel opisuje oba tryby z celami; decyzja i log mówią „wygnaj/wygnuje\", nie „odrzuć\"', () => {
  const text = describeSpellEffects(registry.get('aim-for-the-head').spell);
  assert.match(text, /^wybierz jedno — /);
  assert.match(text, /Wygnanie Zombie: wygnaj cel · cel: permanent z typem stwora Zombie/);
  assert.match(text, /Wygnanie z ręki: cel wygnuje 2 karty z własnej ręki \(wedle swojego wyboru\) · cel: /);
  assert.doesNotMatch(text, /artefakt\/zaklęcie/, 'stara etykieta zaszyta z jednej karty nie wraca');

  const s = scene({ hand: ['armored-skaab', 'oscorp-research-team', 'basic-swamp'] });
  castExileFromHand(s);
  const view = playerView(s, 'p2');
  const session = { nameOf: (id) => registry.get(id)?.name ?? id, nameOfObject: (id) => registry.get(s.objects.get(id)?.cardId)?.name ?? id };
  const offer = view.legalCommands.find((c) => c.type === 'resolve_discard_choice');
  assert.match(commandLabel(offer, session, view), /^Wygnaj z ręki: /);
  assert.equal(choiceGroupTitle({ options: [offer] }, session, view), 'Aim for the Head — wygnaj z ręki 2 karty');

  const names = { p1: 'Ty', p2: 'Rywal' };
  const helpers = { nameOf: session.nameOf, nameOfObject: (id) => id };
  assert.equal(describeGameEvent({ type: 'discard_choice_required', playerId: 'p2', count: 2, purpose: 'effect', sourceCardId: 'aim-for-the-head', destination: 'exile' }, helpers, names, { drugaOsoba: false }),
    'Rywal wybiera 2 karty do wygnania z ręki (Aim for the Head)');
  assert.equal(describeGameEvent({ type: 'object_moved', fromZone: 'hand', toZone: 'exile', exiledFromHand: true, playerId: 'p2', sourceCardId: 'aim-for-the-head', object: { cardId: 'armored-skaab' } }, helpers, names, { drugaOsoba: false }),
    'Rywal wygnuje z ręki Armored Skaab (Aim for the Head)');
});

test('694 bot: wycena trybów z deskryptora — ręka rywala → tryb 2; pusta ręka (fizzle) → nie rzuca; Zombie na polu → tryb 1', () => {
  const botScene = (hand, zombie) => {
    const s = scene({ hand: Array(hand).fill('oscorp-research-team'), zombies: zombie ? [['z', 'armored-skaab']] : [] });
    for (let i = 0; i < 6; i++) { put(s, `l1${i}`, 'basic-swamp', 'library', 'p1'); put(s, `l2${i}`, 'basic-swamp', 'library', 'p2'); }
    return createHeuristicBot({ seed: 694 }).chooseCommand(playerView(s, 'p1'));
  };
  const full = botScene(4, false);
  assert.deepEqual([full.type, full.objectId, full.modeIndex, full.targets], ['cast_spell', 'aim', 1, ['p2']],
    'wygnanie dwóch kart z ręki rywala ma wartość (foeRipValue, wspólna miara z discardem)');
  const empty = botScene(0, false);
  assert.ok(!(empty.type === 'cast_spell' && empty.objectId === 'aim'), 'rip w pustą rękę = fizzle — bot nie pali karty');
  const zombie = botScene(0, true);
  assert.deepEqual([zombie.type, zombie.modeIndex, zombie.targets], ['cast_spell', 0, ['z']], 'jedyny sensowny tryb: wygnanie Zombie rywala');
});

test('694 bot-przeciwnik: decyzja „wygnaj dwie z ręki" jest dla bota legalna i rozstrzyga czar', () => {
  const s = scene({ hand: ['armored-skaab', 'oscorp-research-team', 'basic-swamp', 'basic-island'] });
  castExileFromHand(s);
  const bot = createHeuristicBot({ seed: 77 });
  for (let i = 0; i < 4 && s.pendingDiscardChoice; i++) {
    const cmd = bot.chooseCommand(playerView(s, 'p2'));
    assert.equal(cmd.type, 'resolve_discard_choice');
    const r = execute(s, cmd); assert.ok(r.ok, r.reason);
  }
  passUntilEmpty(s);
  assert.equal(cardsIn(s, 'exile', 'p2').length, 2);
  assert.equal(handOf(s, 'p2').length, 2);
});

test('694 bot: wartość trybu 2 rośnie z ręką celu do dwóch kart i dalej nie (foeRipValue: 4 × min(2, ręka))', () => {
  const score = (hand) => {
    const s = scene({ hand: Array(hand).fill('oscorp-research-team') });
    for (let i = 0; i < 6; i++) { put(s, `l1${i}`, 'basic-swamp', 'library', 'p1'); put(s, `l2${i}`, 'basic-swamp', 'library', 'p2'); }
    const view = playerView(s, 'p1');
    const seed = view.legalCommands.find(isAim(1));
    const cmd = seed.targetChoice ? targetCommandForSelection(seed, ['p2']) : seed;
    return createHeuristicBot({ seed: 694 }).scoreOf(view, cmd);
  };
  const [one, two, four] = [score(1), score(2), score(4)];
  assert.equal(two - one, 4, 'druga karta do wygnania = +4 (ta sama miara co discard_cards)');
  assert.equal(four, two, 'Oracle: dwie karty — trzecia i czwarta w ręce nic nie dodają');
});

test('694 klasa B czarów modalnych (strażnik CM/2): jeden modal, gniazdo na tryb — Zombie albo przeciwnik; komenda z gniazda wykonalna', () => {
  const s = scene({ zombies: [['zombie', 'armored-skaab'], ['changeling', 'changeling-berserker'], ['human', 'oscorp-research-team']], hand: ['basic-swamp', 'basic-island', 'armored-skaab'] });
  const offers = commands(s).filter((c) => c.type === 'cast_spell' && c.objectId === 'aim');
  const plan = chooseOneOrBothPlanOf(offers);
  assert.ok(plan?.oneOfModesShape, '„Choose one" — dokładnie jedno gniazdo');
  assert.deepEqual(plan.slotModes, [0, 1]);
  assert.deepEqual([...plan.slots[0]].sort(), ['changeling', 'zombie'], 'gniazdo trybu 1: tylko permanenty z typem Zombie');
  assert.deepEqual(plan.slots[1], ['p2'], 'gniazdo trybu 2: tylko przeciwnik');
  assert.equal(commandForChooseOneOrBoth(plan, ['zombie', 'p2']), null, 'oba gniazda = brak komendy');
  const cmd = commandForChooseOneOrBoth(plan, [null, 'p2']);
  assert.deepEqual([cmd?.modeIndex, cmd?.targets], [1, ['p2']]);
  const r = execute(s, cmd); assert.ok(r.ok, r.reason);
  passUntilEmpty(s);
  assert.ok(s.pendingDiscardChoice, 'przeciwnik wybiera dwie z trzech kart');
  assert.equal(s.turn.priorityPlayerId, 'p2');
});
