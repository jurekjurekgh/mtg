/**
 * F6 (audyt PR #199; pre-existing od Batch 78/E4 na 8bc0b33 — L192):
 * warunkowe `subtypesSet` i `staticBasePT` (Circle of the Moon Druid, „During
 * your turn, this creature is a Bear with base power and toughness 4/2”)
 * sprawdzały warunek (`activePlayerIsController`), ale NIE strefę obiektu —
 * w turze kontrolera karta w ręce/grobie/bibliotece/wygnaniu/stosie też była
 * Bear 4/2. Reguły (pobrane i zweryfikowane w dwóch niezależnych kopiach CR —
 * cytaty i źródła w docs/audits/AUDYT_PR199_2026-12-21.md §7, ADR 0030):
 *  - CR 604.2: statyczne działają, dopóki permanent z zdolnością JEST na
 *    battlefield (albo obiekt w odpowiedniej strefie — 113.6);
 *  - CR 113.6: zdolności obiektów innych niż instants/sorcery działają
 *    zwykle tylko na battlefield (wyjątki 113.6a–p nie przenoszą warunkowego
 *    subtypesSet poza battlefield — sprawdzone w audycie);
 *  - 611.3b: efekt działa, gdy permanent-źródło jest na battlefield.
 * Kryterium 604.3a (5) wyłącza CDA („During your turn” to warunek) — dlatego
 * to zwykły statyk, nie characteristic-defining ability (604.3).
 *
 * Skutek regułowy na prawdziwej ścieżce (L48-klasa): z grantem flash dla
 * Bearów (`state.subtypeFlashThisTurn`, ten sam mechanizm co Cherished
 * Hatchling) silnik traktował kartę w RĘCE jako Bear — oferta `cast_permanent`
 * poza main phase i `castPermanent` przyjmowało rzut. Po fixie: oferta i
 * walidacja (JEDNO źródło `hasFlashPermission` → `hasCreatureType` →
 * `effectiveSubtypesOnBattlefield` → `effectiveSubtypes`) czytają druk;
 * prawdziwy Bear z katalogu (printed `subtypes: ['Bear']`, bez `subtypesSet`)
 * nadal dostaje grant i rzuca się w `end` — mechanizm żyje, naprawione tylko
 * czytanie warunku ze złej strefy.
 *
 * Fix: 2 strażniki strefy (`zone !== 'battlefield'` pomija `subtypesSet`/
 * `staticBasePT`) — `typeGrant`, CDA, 1-arg `hasCreatureType` (grzebanie po
 * druku, changeling 702.73a) i `matchesSubtypeQualifier` NIE ruszone.
 * Mutacja (usunięcie strażnika z którejkolwiek funkcji) = RED pinów.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { addObject, createGameState, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { castPermanent } from '../src/engine/resources.js';
import { applyEffect } from '../src/engine/effects.js';
import {
  effectivePower, effectiveToughness, effectiveSubtypes, hasCreatureType,
} from '../src/engine/permanents.js';

const registry = createCardRegistry();

function game(active = 'p1', step = 'main') {
  const state = createGameState({ seed: 9, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, step, active);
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

function putForest(s, id, player) {
  addObject(s, {
    id, instanceId: `i-${id}`, cardId: `f-${id}`, controllerId: player, ownerId: player,
    zone: 'battlefield', kind: 'land', types: ['Land'], subtypes: ['Forest'], colors: [],
  });
  return s.objects.get(id);
}

const PRINTED = ['Human', 'Elf', 'Druid'];

test('F6/a: Moon Druid poza battlefield (hand/graveyard/library/exile) ma DRUK 2/4 Human Elf Druid, nie Bear', () => {
  for (const zone of ['hand', 'graveyard', 'library', 'exile']) {
    const s = game('p1', 'main');
    put(s, 'druid', 'circle-of-the-moon-druid', zone);
    const o = s.objects.get('druid');
    assert.equal(effectivePower(o, s), 2, `${zone}: moc drukowana 2 (nie 4)`);
    assert.equal(effectiveToughness(o, s), 4, `${zone}: wytrzymałość drukowana 4 (nie 2)`);
    assert.deepEqual([...effectiveSubtypes(o, s)].sort(), [...PRINTED].sort(), `${zone}: podtypy druku`);
    assert.equal(hasCreatureType(o, 'Bear', s), false, `${zone}: NIE jest Bear poza battlefield`);
  }
});

test('F6/a: Moon Druid na STOSIE (prawdziwy rzut z main1) też czyta druk', () => {
  const s = game('p1', 'main');
  putForest(s, 'f1', 'p1'); putForest(s, 'f2', 'p1'); putForest(s, 'f3', 'p1');
  put(s, 'druid', 'circle-of-the-moon-druid', 'hand');
  castPermanent(s, 'p1', 'druid');
  const spellId = s.zones.stack[s.zones.stack.length - 1];
  const o = s.objects.get(spellId);
  assert.equal(o.zone, 'stack', 'czar jest na stosie');
  assert.equal(o.cardId, 'circle-of-the-moon-druid');
  assert.equal(effectivePower(o, s), 2, 'stos: moc drukowana 2');
  assert.equal(effectiveToughness(o, s), 4, 'stos: wytrzymałość drukowana 4');
  assert.deepEqual([...effectiveSubtypes(o, s)].sort(), [...PRINTED].sort(), 'stos: podtypy druku');
});

test('F6/a (anti-overfix): na battlefield w swojej turze 4/2 Bear; w turze przeciwnika 2/4 druk', () => {
  const s = game('p1', 'main');
  put(s, 'druid', 'circle-of-the-moon-druid', 'battlefield');
  const o = s.objects.get('druid');
  assert.equal(effectivePower(o, s), 4, 'battlefield, moja tura: bazowe 4/2');
  assert.equal(effectiveToughness(o, s), 2);
  assert.deepEqual([...effectiveSubtypes(o, s)], ['Bear'], 'battlefield, moja tura: Bear (subtypesSet działa)');
  assert.equal(hasCreatureType(o, 'Bear', s), true);
  // Tura przeciwnika: warunek `activePlayerIsController` znika — 2/4 druk.
  const s2 = game('p2', 'main');
  put(s2, 'druid', 'circle-of-the-moon-druid', 'battlefield');
  const o2 = s2.objects.get('druid');
  assert.equal(effectivePower(o2, s2), 2, 'battlefield, tura wroga: 2/4 druk');
  assert.equal(effectiveToughness(o2, s2), 4);
  assert.deepEqual([...effectiveSubtypes(o2, s2)].sort(), [...PRINTED].sort());
});

test('F6/b: grant flash dla Bearów w end tury — karta w ręce NIE jest Bear (brak oferty i timing reject)', () => {
  const s = game('p2', 'end');
  putForest(s, 'f1', 'p2'); putForest(s, 'f2', 'p2');
  putForest(s, 'f3', 'p2'); putForest(s, 'f4', 'p2');
  put(s, 'druid', 'circle-of-the-moon-druid', 'hand', 'p2');
  put(s, 'bear', 'ordinary-bear', 'hand', 'p2');
  // Ten sam mechanizm co Cherished Hatchling (deskryptor, ADR 0002).
  applyEffect(s, { type: 'subtype_spells_gain_flash_and_etb_fight_this_turn', subtype: 'Bear' },
    { controllerId: 'p2' }, []);
  const offers = playerView(s, 'p2').legalCommands;
  assert.ok(!offers.some((c) => c.type === 'cast_permanent' && c.objectId === 'druid'),
    'Moon Druid w ręce NIE dostaje oferty cast_permanent w end (nie jest Bear — CR 604.2)');
  assert.throws(() => castPermanent(s, 'p2', 'druid'), /poza main phase|Zagranie/,
    'castPermanent odrzuca rzut Moon Druida z ręki w end (timing)');

  // Kontrola pozytywna: PRAWDZIWY Bear (printed subtypes, bez subtypesSet)
  // dostaje ten sam grant i rzuca się w end — mechanizm subtypeFlashThisTurn żyje.
  const bearOffer = offers.some((c) => c.type === 'cast_permanent' && c.objectId === 'bear');
  assert.ok(bearOffer, 'ordinary-bear z grantem Bear-flash MA ofertę w end');
  assert.doesNotThrow(() => castPermanent(s, 'p2', 'bear'), 'ordinary-bear rzuca się w end dzięki grantowi flash');
});

test('F6: kod trzyma strażniki strefy w obu funkcjach (skan źródła)', () => {
  const src = fs.readFileSync('src/engine/permanents.js', 'utf8');
  const staticBasePT = src.slice(src.indexOf('function staticBasePT'), src.indexOf('function baseStat'));
  assert.match(staticBasePT, /\.zone\s*(!==|===)\s*'battlefield'/,
    'staticBasePT musi pomijać statyk poza battlefield (CR 604.2/113.6)');
  const effStart = src.indexOf('export function effectiveSubtypes');
  const effSub = src.slice(effStart, src.indexOf('export function hasCreatureType', effStart));
  assert.match(effSub, /\.zone\s*(!==|===)\s*'battlefield'/,
    'effectiveSubtypes musi pomijać subtypesSet poza battlefield (CR 604.2/113.6)');
  // Zachowane czytniki pinowane w real-cards-batch78-e4 (H1).
  assert.match(src, /ability\.basePT\[stat\] != null/, 'baseStat czyta basePT (pin e4)');
  assert.match(src, /Array\.isArray\(ability\.subtypesSet\)/, 'effectiveSubtypes czyta subtypesSet (pin e4)');
  assert.match(src, /ability\.subtypesSet\.length === 0\) continue;/, 'guard pustej listy (pin e4)');
});
