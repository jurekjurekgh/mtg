// Batch 78 / E4 (kolekcja 698, właściciel 2026-12-18): statyk warunkowy
// nadpisujący podtypy i bazowe P/T. Plan: docs/plans/PLAN_2026-12-18-batch78-kart.md.
// Oracle i rulingi: docs/cards/scryfall-circle-of-the-moon-druid.json.
// NOWY kształt deskryptora: `subtypesSet` (warstwa 4, CR 613.1d) + `basePT`
// (warstwa 7b, CR 613.4b) na zdolności statycznej z warunkiem
// `activePlayerIsController` (wzorzec Leonin Surveyor) — czytane W LOCIE
// (permanents.baseStat/effectiveSubtypes), bez pola na obiekcie i cleanupu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck, gameObjectDataOf } from '../src/cards/materialize.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { effectivePower, effectiveToughness, effectiveSubtypesOnBattlefield, hasCreatureType } from '../src/engine/permanents.js';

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
  s.objects.set(id, Object.freeze({ ...s.objects.get(id), summoningSickness: false }));
  return s.objects.get(id);
}
const commands = (s, p = 'p1') => playerView(s, p).legalCommands;

test('Batch78/E4: dane Circle of the Moon Druid zgodne z drukiem (snapshot) i pole plan 1:1', () => {
  const def = registry.get('circle-of-the-moon-druid');
  const snap = JSON.parse(fs.readFileSync('docs/cards/scryfall-circle-of-the-moon-druid.json', 'utf8'));
  assert.equal(snap.set, 'afr'); assert.equal(snap.collector_number, '177');
  assert.ok(snap.rulings, 'snapshot ma rulingi (ADR 0028)');
  assert.equal(def.oracleText, snap.oracle_text, 'Oracle 1:1');
  assert.equal(def.plan, 'Forgotten Realms'); assert.equal(def.artId, 698);
  assert.equal(MANA_COSTS['circle-of-the-moon-druid'], '{2}{G}');
  assert.equal(def.manaCost, snap.cmc);
  assert.deepEqual(def.support, { status: 'supported', limitations: [] });
  assert.ok(def.imageUri.includes(snap.image_uris.large.split('/').at(-1).split('?')[0]), 'obraz z tego druku');
  // Deskryptor statyku: drukowane 2/4 Human Elf Druid; formularz Bear Form.
  assert.deepEqual(def.subtypes, ['Human', 'Elf', 'Druid']);
  assert.equal(def.power, 2); assert.equal(def.toughness, 4);
  const statyk = def.abilities.find((a) => a.type === 'static');
  assert.ok(statyk, 'Bear Form to zdolność statyczna');
  assert.deepEqual(statyk.condition, { activePlayerIsController: true });
  assert.deepEqual(statyk.subtypesSet, ['Bear']);
  assert.deepEqual(statyk.basePT, { power: 4, toughness: 2 });
  const data = gameObjectDataOf(def);
  assert.ok((data.abilities ?? []).some((a) => a.type === 'static' && a.basePT), 'statyk dociera do obiektu gry (ścieżka produktu)');
});

test('698 Circle of the Moon Druid: w TWOJEJ turze Bear o bazowym 4/2; w turze przeciwnika 2/4 Human Elf Druid', () => {
  const s = game('p1');
  put(s, 'druid', 'circle-of-the-moon-druid');
  assert.equal(effectivePower(s.objects.get('druid'), s), 4, 'mój turn: bazowe 4/2');
  assert.equal(effectiveToughness(s.objects.get('druid'), s), 2, 'mój turn: bazowe 4/2');
  assert.deepEqual(effectiveSubtypesOnBattlefield(s, s.objects.get('druid')), ['Bear'],
    'mój turn: traci Human/Elf/Druid — zostaje Bear (CR 613.1d)');
  assert.ok(hasCreatureType(s.objects.get('druid'), 'Bear', s), 'hasCreatureType(state) widzi Bear');
  assert.ok(!hasCreatureType(s.objects.get('druid'), 'Elf', s), 'Elf zniknął w mojej turze');
  // Tura przeciwnika — te same obiekty, inny aktywny.
  const s2 = game('p2');
  put(s2, 'druid', 'circle-of-the-moon-druid', 'battlefield', 'p1');
  assert.equal(effectivePower(s2.objects.get('druid'), s2), 2, 'tura przeciwnika: drukowane 2/4');
  assert.equal(effectiveToughness(s2.objects.get('druid'), s2), 4);
  assert.deepEqual(effectiveSubtypesOnBattlefield(s2, s2.objects.get('druid')), ['Human', 'Elf', 'Druid'],
    'tura przeciwnika: typy drukowane wracają (odczyt w locie — bez cleanupu)');
});

test('698 Circle of the Moon Druid: bufy i liczniki liczą się NA WIERZCHU bazowego 4/2 (warstwy 7c+)', () => {
  const s = game('p1');
  put(s, 'druid', 'circle-of-the-moon-druid');
  put(s, 'l0', 'basic-island', 'library');
  put(s, 'hyd', 'hydrosurge', 'hand');
  put(s, 'prey', 'prey-upon', 'hand');
  // Licznik +1/+1: 4+1/2+1 (ustalenie bazowych 7b = CR 613.4b, liczniki 7c = CR 613.7c).
  s.objects.set('druid', Object.freeze({ ...s.objects.get('druid'), counters: { '+1/+1': 1 } }));
  assert.equal(effectivePower(s.objects.get('druid'), s), 5, '4/2 + licznik +1/+1 = 5/3');
  assert.equal(effectiveToughness(s.objects.get('druid'), s), 3);
  s.objects.set('druid', Object.freeze({ ...s.objects.get('druid'), counters: {} }));
  // Buf EOT (Hydrosurge −5/−0): 4−5=0/2 w mojej turze.
  addMana(s, 'p1', 1, { colors: ['U'] });
  const cast = commands(s).find((c) => c.type === 'cast_spell' && c.objectId === 'hyd');
  assert.ok(cast);
  assert.ok(execute(s, cast).ok);
  // rozstrzygnij (oferta celów: budujemy komendę z celem druid)
  const withT = commands(s).find((c) => c.type === 'pass_priority');
  assert.ok(withT);
  execute(s, withT);
  let pass;
  for (let i = 0; i < 8 && s.zones.stack.length; i++) {
    pass = commands(s, s.turn.priorityPlayerId).find((c) => c.type === 'pass_priority');
    if (!pass) break;
    execute(s, pass);
  }
  assert.equal(effectivePower(s.objects.get('druid'), s), -1, '4/2 − 5/−0 = −1 (silnik liczy surowe sumy warstw; clamp maks(0,·) jest dopiero przy zadawaniu obrażeń)');
  assert.equal(effectiveToughness(s.objects.get('druid'), s), 2);
});

test('698 Circle of the Moon Druid: NOWY deskryptor ma czytelnik w silniku (H1 — skan kodu) i etykietę PL', () => {
  const permanents = fs.readFileSync('src/engine/permanents.js', 'utf8');
  assert.match(permanents, /ability\.basePT\[stat\] != null/, 'baseStat czyta basePT (H1: nowy klucz ma czytelnika)');
  assert.match(permanents, /Array\.isArray\(ability\.subtypesSet\)/, 'effectiveSubtypes czyta subtypesSet');
  assert.match(permanents, /ability\.subtypesSet\.length === 0\) continue;/, 'guard pustej listy subtypesSet');
  const abilities = fs.readFileSync('src/engine/abilities.js', 'utf8');
  assert.match(abilities, /subtypesSet: subtypesSet \? Object\.freeze\(\[\.\.\.subtypesSet\]\) : null/,
    'createAbility nie gubi deskryptora (kontrakt pól)');
  assert.match(abilities, /basePT: basePT \? Object\.freeze\(\{ \.\.\.basePT \}\) : null/);
  const render = fs.readFileSync('src/table/render.js', 'utf8');
  assert.match(render, /bazowe P \$\{|\$\{ptPair\(ability\.basePT\.power/, 'etykieta PL bazowego P/T (M73d)');
  assert.match(render, /podtyp: \$\{ability\.subtypesSet\.join/, 'etykieta PL podtypu Bear');
});

test('W1 (audyt PR #197): widok niesie EFEKTYWNE podtypy — Bear w twojej turze (ADR 0017, L21)', () => {
  // Pin naprawy W1: playerView projektuje podtypy przez
  // effectiveSubtypesOnBattlefield (subtypesSet statyku + typeGrant + granty
  // z załączników) — PRZED naprawą widok niósł druk ['Human','Elf','Druid']
  // w turze kontrolera (linia typów jest informacją publiczną, M92).
  const s = game('p1');
  put(s, 'druid', 'circle-of-the-moon-druid');
  const widz = (st, who) => playerView(st, who).zones.battlefield.find((o) => o.id === 'druid');
  assert.deepEqual(widz(s, 'p1').subtypes, ['Bear'], 'mój turn: widok = Bear (nie druk Human/Elf/Druid)');
  assert.deepEqual(widz(s, 'p2').subtypes, ['Bear'], 'widok przeciwnika też widzi Bear (informacja publiczna)');
  assert.equal(widz(s, 'p1').power, 4); assert.equal(widz(s, 'p1').toughness, 2);
  const s2 = game('p2');
  put(s2, 'druid', 'circle-of-the-moon-druid');
  assert.deepEqual(widz(s2, 'p2').subtypes, ['Human', 'Elf', 'Druid'], 'tura przeciwnika: druk wraca (warunek nieaktywny)');
  assert.equal(widz(s2, 'p2').power, 2); assert.equal(widz(s2, 'p2').toughness, 4);
});
