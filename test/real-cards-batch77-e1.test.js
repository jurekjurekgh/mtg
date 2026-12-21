// Batch 77 / E1 (kolekcja 690–692, właściciel 2026-12-05): karty na
// istniejących mechanikach. Plan: docs/plans/PLAN_2026-12-05-batch77-kart.md.
// Oracle i rulingi: docs/cards/scryfall-{oscorp-research-team,
// bone-splinters-bfz,skeletal-kathari}.json. Sceny REALNE: obiekty przez
// createCardDeck (ścieżka produktu — pola katalogu docierają do obiektu gry),
// akcje wyłącznie z playerView(...).legalCommands + execute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck, gameObjectDataOf } from '../src/cards/materialize.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { effectiveKeywords } from '../src/engine/permanents.js';
import { withTargets } from './helpers/target-offer.js';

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
function passUntilEmpty(s) {
  for (let i = 0; i < 20 && s.zones.stack.length; i++) {
    const c = commands(s, s.turn.priorityPlayerId).find((x) => x.type === 'pass_priority');
    assert.ok(c, 'pass przy niepustym stosie');
    const r = execute(s, c); assert.ok(r.ok, r.reason);
  }
}
function seedLibrary(s, player = 'p1', n = 8) {
  for (let i = 0; i < n; i++) put(s, `${player}-l${i}`, 'basic-island', 'library', player);
}
const onBattlefield = (s, cardId) => [...s.objects.values()].filter((o) => o.cardId === cardId && o.zone === 'battlefield');
const inGraveyard = (s, cardId) => [...s.objects.values()].filter((o) => o.cardId === cardId && o.zone === 'graveyard');

test('Batch77/E1: dane trzech kart zgodne z drukiem (snapshot) i pole plan 1:1 z listy właściciela', () => {
  const expected = [
    ['oscorp-research-team', 'spm', '40', 'Super Robot Wars Multiverse', 692, '{3}{U}'],
    ['bone-splinters-bfz', 'bfz', '105', 'Zendikar', 691, '{B}'],
    ['skeletal-kathari', 'ala', '88', 'Alara', 690, '{4}{B}'],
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

test('692 Oscorp Research Team: {6}{U} dobiera dwie; bez siedmiu many z {U} oferty nie ma', () => {
  const s = game(); seedLibrary(s); put(s, 'oscorp', 'oscorp-research-team');
  const offer = () => commands(s).find((c) => c.type === 'activate_ability' && c.objectId === 'oscorp');
  addMana(s, 'p1', 6, { colors: ['U'] });
  assert.equal(offer(), undefined, '6 many nie wystarcza na {6}{U}');
  s.players[0].manaPool = {};
  addMana(s, 'p1', 7, { colors: ['R'] });
  assert.equal(offer(), undefined, '7 czerwonej many nie płaci pipa {U}');
  s.players[0].manaPool = {};
  addMana(s, 'p1', 6, { colors: ['R'] }); addMana(s, 'p1', 1, { colors: ['U'] });
  const c = offer(); assert.ok(c, 'siedem many z {U} — oferta jest');
  const handBefore = s.zones.hand.filter((id) => s.objects.get(id).ownerId === 'p1').length;
  assert.ok(execute(s, c).ok);
  assert.equal(s.zones.stack.length, 1, 'zdolność aktywowana używa stosu (to nie zdolność many)');
  passUntilEmpty(s);
  assert.equal(s.zones.hand.filter((id) => s.objects.get(id).ownerId === 'p1').length, handBefore + 2, 'dobrane dwie karty');
  assert.equal(onBattlefield(s, 'oscorp-research-team')[0].tapped, false, 'koszt bez {T} — stwór zostaje odtapowany');
});

test('691 Bone Splinters (BFZ): deskryptor identyczny z drukiem ALA — jedna reguła, dwa druki z własnym planem', () => {
  const ala = gameObjectDataOf(registry.get('bone-splinters'));
  const bfz = gameObjectDataOf(registry.get('bone-splinters-bfz'));
  assert.deepEqual(bfz.spell, ala.spell, 'ta sama mechanika (dodatkowy koszt ofiary + destroy)');
  assert.equal(registry.get('bone-splinters').plan, 'Alara');
  assert.equal(registry.get('bone-splinters-bfz').plan, 'Zendikar');
  assert.notEqual(registry.get('bone-splinters').imageUri, registry.get('bone-splinters-bfz').imageUri, 'własna ilustracja druku');
});

test('691 Bone Splinters (BFZ): bez własnego stwora brak oferty; ofiara jest KOSZTEM (zostaje w grobie mimo kontry celu)', () => {
  const s = game(); seedLibrary(s); put(s, 'splinters', 'bone-splinters-bfz', 'hand');
  put(s, 'enemy', 'oscorp-research-team', 'battlefield', 'p2');
  addMana(s, 'p1', 1, { colors: ['B'] });
  assert.ok(!commands(s).some((c) => c.type === 'cast_spell' && c.objectId === 'splinters'),
    'ruling 2022-09-09: trzeba poświęcić dokładnie jednego stwora — bez stwora czaru nie da się rzucić');
  put(s, 'fodder', 'oscorp-research-team');
  const cast = withTargets(commands(s), ['enemy'], (c) => c.type === 'cast_spell' && c.objectId === 'splinters' && c.sacrificeTargetId === 'fodder');
  assert.ok(cast, 'z własnym stworem oferta jest (cel z deskryptora, ofiara z oferty)');
  const r = execute(s, cast);
  assert.ok(r.ok, r.reason);
  assert.equal(inGraveyard(s, 'oscorp-research-team').length, 1, 'ofiara poniesiona przy rzucie (CR 601.2h), przed rozstrzygnięciem');
  // Cel znika w odpowiedzi (np. bounce) — czar się nie rozstrzyga (608.2b), ale koszt zostaje zapłacony.
  const enemy = s.objects.get('enemy');
  s.objects.set('enemy', Object.freeze({ ...enemy, zone: 'hand' }));
  s.zones.battlefield = s.zones.battlefield.filter((id) => id !== 'enemy'); s.zones.hand = [...s.zones.hand, 'enemy'];
  passUntilEmpty(s);
  assert.equal(inGraveyard(s, 'oscorp-research-team').length, 1, 'poświęcony stwór nie wraca');
  assert.equal(inGraveyard(s, 'bone-splinters-bfz').length, 1, 'czar w grobie właściciela');
});

test('690 Skeletal Kathari: flying z katalogu dociera do obiektu gry; {B}+ofiara daje tarczę — Bone Splinters rywala nie zabija', () => {
  // Scena z obu stron realnymi kartami: p2 (aktywny) rzuca Bone Splinters BFZ
  // w Kathari, p1 odpowiada regeneracją, poświęcając innego stwora.
  const s = game('p2'); seedLibrary(s, 'p1'); seedLibrary(s, 'p2');
  put(s, 'kathari', 'skeletal-kathari');
  put(s, 'p1-fodder', 'oscorp-research-team');
  put(s, 'p2-fodder', 'oscorp-research-team', 'battlefield', 'p2');
  put(s, 'splinters', 'bone-splinters-bfz', 'hand', 'p2');
  assert.ok(effectiveKeywords(s.objects.get('kathari'), s).includes('flying'), 'flying (CR 702.9)');
  addMana(s, 'p2', 1, { colors: ['B'] });
  const cast = withTargets(commands(s, 'p2'), ['kathari'],
    (c) => c.type === 'cast_spell' && c.objectId === 'splinters' && c.sacrificeTargetId === 'p2-fodder');
  assert.ok(cast, 'oferta: cel Kathari, ofiara własnego stwora p2');
  assert.ok(execute(s, cast).ok);
  const pass = commands(s, 'p2').find((c) => c.type === 'pass_priority'); assert.ok(execute(s, pass).ok);
  assert.equal(s.turn.priorityPlayerId, 'p1');
  addMana(s, 'p1', 1, { colors: ['B'] });
  const regen = commands(s, 'p1').filter((c) => c.type === 'activate_ability' && c.objectId === 'kathari');
  assert.deepEqual(regen.map((c) => c.sacrificeCreatureId).sort(), ['kathari', 'p1-fodder'],
    'kandydaci ofiary: każdy własny stwór, łącznie z samym Kathari (Oracle bez „another")');
  assert.ok(execute(s, regen.find((c) => c.sacrificeCreatureId === 'p1-fodder')).ok);
  passUntilEmpty(s);
  const k = s.objects.get('kathari');
  assert.equal(k?.zone, 'battlefield', 'regeneracja zastąpiła zniszczenie (CR 701.19a)');
  assert.equal(k.tapped, true, 'zregenerowany stwór zostaje stapowany');
  assert.equal(inGraveyard(s, 'skeletal-kathari').length, 0);
});

test('690 Skeletal Kathari: ofiara SAMEGO siebie jest legalna, ale nie regeneruje (ruling 2008-10-01)', () => {
  const s = game(); seedLibrary(s); put(s, 'kathari', 'skeletal-kathari');
  addMana(s, 'p1', 1, { colors: ['B'] });
  const self = commands(s).find((c) => c.type === 'activate_ability' && c.objectId === 'kathari' && c.sacrificeCreatureId === 'kathari');
  assert.ok(self, 'oferta poświęcenia samego siebie istnieje');
  assert.ok(execute(s, self).ok);
  passUntilEmpty(s);
  assert.equal(inGraveyard(s, 'skeletal-kathari').length, 1, 'Kathari w grobie — poświęcenie to nie zniszczenie (701.8b)');
  assert.deepEqual(s.regenerationShields ?? [], [], 'brak tarczy dla obiektu, którego nie ma (nowy obiekt w grobie, 400.7)');
});

test('690 Skeletal Kathari: bez stwora do poświęcenia… jest sam Kathari; bez {B} oferty nie ma', () => {
  const s = game(); seedLibrary(s); put(s, 'kathari', 'skeletal-kathari');
  addMana(s, 'p1', 3, { colors: ['G'] });
  assert.ok(!commands(s).some((c) => c.type === 'activate_ability' && c.objectId === 'kathari'), 'pip {B} wymagany');
});

test('Batch77/E1: talie z generatora zawierają nowe karty w planach właściciela', () => {
  const deck = (name) => fs.readFileSync(`decks/${name}.txt`, 'utf8');
  // Rewolucja worków (ADR 0033): „Super Robot Wars Multiverse" ma 9 kart —
  // plan poniżej progu, więc Oscorp czeka na próg POZA taliami (generator).
  const oscorpW = fs.readdirSync('decks').filter((f) => f.endsWith('.txt'))
    .filter((f) => new RegExp('^1x Oscorp Research Team$', 'm').test(deck(f.replace(/\.txt$/, ''))));
  assert.deepEqual(oscorpW, [], 'SRW poniżej progu — Oscorp w żadnej talii');
  assert.match(deck('zendikar-brg'), /^1x Bone Splinters \(BFZ\)$/m, 'Zendikar: druk BFZ z dopiskiem setu');
  assert.match(deck('alara'), /^1x Bone Splinters \(ALA\)$/m, 'Alara: druk ALA z dopiskiem setu (duplikat nazwy)');
  assert.match(deck('alara'), /^1x Skeletal Kathari$/m);
  assert.ok(!fs.existsSync('decks/zendikar-rg.txt'), 'stara nazwa strony Zendikaru usunięta przez generator');
});
