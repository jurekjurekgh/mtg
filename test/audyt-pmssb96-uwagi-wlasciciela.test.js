// F7a (audyt PR #199): noty rzutu permanentu przeliczone o +0,9 × liczba pipów karty —
// bot nie dolicza już pipów drugi raz do mana value (CR 202.3).
// PMSSB-96 (metoda M429) — uwagi właściciela z testów (plan
// docs/plans/PLAN_2026-12-19-pmssb96-uwagi-wlasciciela.md, commit PRZED kodem):
//
//   F-96/1 — Gorehorn Minotaurs (MM2, Bloodthirst 2, bez haste): bot rzucał
//     w main1 (pomiar PRZED: 65,7027 > pass 0), choć choroba przywołania
//     (CR 302.6) i tak wyłącza atak w tej fazie, a blok w turze rywala
//     dostępny jest także z main2. Main2 daje SZANSĘ na liczniki (CR
//     702.54a). Pokrętło `bloodthirstMain2HoldPenalty` (80) w gałęzi
//     `cast_permanent`; zgłoszenie kategoryczne — bez bramki planu ataku.
//   F-96/2 — Goblin Battle Jester (M13): trigger „target creature can’t
//     block this turn" na celu już niemogącym blokować (widok `cantBlock`:
//     aura typu Hobble z warunkiem `hostHasColor`, detain, druk, efekt EOT;
//     albo `tapped` — CR 509.1b) to strata zdolności. Pokrętło
//     `cantBlockInertTargetPenalty` (60) w gałęzi `resolve_trigger_target`;
//     60 < kara za cel własny (−20−v) — przy braku żywego wroga no-op
//     zostaje lepszy niż samookaleczenie.
//
// Nota rzeczowa (plan §C): druk Hobble (PLS) odbiera blok TYLKO czarnym —
// czerwony Bedhead Beastie z logu właściciela per Oracle mógł blokować
// (silnik: attachmentRestrictions = cantAttack:true, cantBlock:false), więc
// tamten konkretny wybór nie był stracony. Fala naprawia KLASĘ naprawdę
// inertnych stanów; „Hobble bezwarunkowe" = zmiana danych wbrew drukowi,
// wyłącznie decyzją właściciela.
//
// POMIAR PRZED/PO: docs/audits/PMSSB96_POMIAR_{PRZED,PO}_2026-12-19.*
// (PRZED = sonda na pokrętłach 0 — konwencja M429: pokrętło = jedyne
// miejsce z wartością; 0 odtwarza zachowanie sprzed fali).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { attachAuraToCreature } from '../src/engine/attachments.js';
import { createCardRegistry, REAL_CARDS, VIRTUAL_BASIC_LANDS } from '../src/cards/card-data.js';
import { createRegistry } from '../src/cards/registry.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { DEFAULT_HEURISTIC_PARAMS } from '../src/controllers/heuristic-params.js';

const REGISTRY = createCardRegistry();

function put(state, id, cardId, controllerId, zone = 'battlefield', patch = {}) {
  const def = REGISTRY.get(cardId);
  assert.ok(def, `${cardId} w rejestrze`);
  addObject(state, {
    id, instanceId: `i-${id}`, cardId, controllerId, ownerId: controllerId, zone,
    ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes,
    keywords: def.keywords, ...patch,
  });
  const object = state.objects.get(id);
  if (zone === 'battlefield' && object?.kind === 'creature') {
    state.objects.set(id, Object.freeze({ ...object, summoningSickness: false }));
  }
  return object;
}

function decide(state, params = undefined, registry = undefined) {
  const view = playerView(state, 'p1');
  const bot = createHeuristicBot({
    seed: 96, randomness: 0, lookahead: 0, ...(params ? { params } : {}), ...(registry ? { registry } : {}),
  });
  const choice = bot.chooseCommand(view, {});
  const last = bot.trace().at(-1) ?? {};
  return { choice, options: last.options ?? [] };
}

const optionScore = (options, needle) => {
  const hit = options.find((o) => String(o.cmd).includes(needle));
  return hit ? hit.score : undefined;
};

// Wartości pinów pochodzą z wyceny float (weightedScore ×0,9 + epsilon
// remisów) — porównujemy z tolerancją 1e-9 (jak piny PMSSB-95).
const pin = (actual, expected, label) => {
  assert.ok(actual != null && Math.abs(actual - expected) < 1e-9,
    `${label}: ${actual} ≠ ${expected}`);
};

const gorehornBoard = (krok = 'main1') => {
  const state = createGameState({ seed: 96, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, krok, 'p1');
  state.turn.activePlayerId = state.turn.priorityPlayerId = 'p1';
  for (let i = 0; i < 5; i++) put(state, `l${i}`, 'basic-mountain', 'p1');
  put(state, 'gor', 'gorehorn-minotaurs', 'p1', 'hand');
  return state;
};

const jesterBoard = ({ hobble = true, tap = false } = {}) => {
  const state = createGameState({ seed: 96, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main1', 'p1');
  state.turn.activePlayerId = state.turn.priorityPlayerId = 'p1';
  put(state, 'l1', 'basic-mountain', 'p1');
  put(state, 'jes', 'goblin-battle-jester', 'p1');
  // Czarny Wurm 5/5 (patch koloru = warunek Hobble `hostHasColor: 'B'`;
  // wzorzec patcha kolorów z scen ULT-01 pmssb95) + żywy Piker 2/1.
  put(state, 'wur', 'gorger-wurm', 'p2', 'battlefield', hobble ? { colors: ['B'] } : {});
  put(state, 'e1', 'goblin-piker', 'p2');
  if (tap) state.objects.set('wur', Object.freeze({ ...state.objects.get('wur'), tapped: true }));
  if (hobble) {
    put(state, 'hob', 'hobble', 'p1');
    attachAuraToCreature(state, 'hob', 'wur');
  }
  put(state, 'shk', 'shock', 'p1', 'hand');
  return state;
};

/** Rzuca Shocka (wybór bota) i dochodzi automatem do pendingu triggera. */
function castShockAndReachTrigger(state, params = undefined) {
  const first = decide(state, params);
  assert.equal(first.choice.type, 'cast_spell', 'decyzja 1: rzut Shocka wyzwala trigger');
  const r = execute(state, first.choice);
  assert.ok(r.ok, JSON.stringify(r.reason ?? ''));
  for (let i = 0; i < 40; i += 1) {
    const view = playerView(state, 'p1');
    if (view.pendingTriggerTarget) return;
    const who = state.turn.priorityPlayerId;
    const pass = playerView(state, who).legalCommands.find((c) => c.type === 'pass_priority');
    if (!pass) break;
    const result = execute(state, pass);
    assert.ok(result.ok, JSON.stringify(result.reason ?? ''));
  }
  assert.fail("trigger „can’t block” nie czeka na cel");
}

// ---- F-96/1: timing Bloodthirst ---------------------------------------------

test('PMSSB-96/F-96-1: Gorehorn (Bloodthirst 2, bez haste) w main1 = HOLD do main2', () => {
  const { choice, options } = decide(gorehornBoard('main1'));
  assert.equal(choice.type, 'pass_priority', 'osąd: main1 nic nie daje — trzymanie do main2');
  // Pomiar PRZED: 65,7027 (rzut) — kara 80 schodzi pod pass.
  pin(optionScore(options, 'cast_permanent'), -4.4973, 'pomiar PO (PRZED: 65,7027)');
});

test('PMSSB-96/F-96-1: rzut w main2 (postcombat) nietknięty — 65,7027', () => {
  const { choice, options } = decide(gorehornBoard('main2'));
  assert.equal(choice.type, 'cast_permanent', 'main2: warunek bloodthirst miał szansę w mojej walce');
  pin(optionScore(options, 'cast_permanent'), 67.5027, 'rzut w main2');
});

test('PMSSB-96/F-96-1 (mutacja pokrętła 0): pomiar PRZED — bot rzucał w main1', () => {
  const stale = decide(gorehornBoard('main1'), { ...DEFAULT_HEURISTIC_PARAMS, bloodthirstMain2HoldPenalty: 0 });
  assert.equal(stale.choice.type, 'cast_permanent', 'kontrfakt: bez kary bot rzuca w main1');
  pin(optionScore(stale.options, 'cast_permanent'), 67.5027, 'kontrfakt main1');
});

test('PMSSB-96/F-96-1 (mutacja anty-over-fix): kreatura z Bloodthirst i HASTE rzuca w main1', () => {
  const zHaste = createRegistry([...REAL_CARDS, ...VIRTUAL_BASIC_LANDS].map((c) => (c.id === 'gorehorn-minotaurs'
    ? { ...c, keywords: [...(c.keywords ?? []), 'haste'] } : c)));
  const { choice, options } = decide(gorehornBoard('main1'), undefined, zHaste);
  assert.equal(choice.type, 'cast_permanent', 'haste: main1 = atak TERAZ (zgłoszenie wyłącza haste)');
    // haste podnosi wycenę słowa (+6×0,9 = +5,4): 65,7027 + 5,4 = 71,1027
  pin(optionScore(options, 'cast_permanent'), 72.9027, 'haste rzuca w main1');
});

// ---- F-96/2: cel triggera „can’t block" --------------------------------------

test('PMSSB-96/F-96-2: trigger „can’t block" idzie na ŻYWEGO Pikera, nie na zahobbleowanego Wurma', () => {
  const state = jesterBoard({ hobble: true });
  castShockAndReachTrigger(state);
  const second = decide(state);
  assert.equal(second.choice.type, 'resolve_trigger_target');
  assert.match(String(second.choice.targetId), /e1/, 'osąd: żywy cel ma wartość krańcową');
  pin(optionScore(second.options, 'resolve_trigger_target(e1)'), 35, 'żywy cel');
  pin(optionScore(second.options, 'resolve_trigger_target(wur)'), -15,
    'zahobbleowany Wurm schodzi pod żywego (30+15−60; PRZED: 45)');
  // porządek no-op > samookaleczenie: martwy wróg (−15) lepszy niż własny stwór (−26)
  assert.ok(optionScore(second.options, 'resolve_trigger_target(wur)')
    > optionScore(second.options, 'resolve_trigger_target(jes)'));
});

test('PMSSB-96/F-96-2 (mutacja pokrętła 0): pomiar PRZED — trigger marnował się na zahobbleowanym', () => {
  const state = jesterBoard({ hobble: true });
  castShockAndReachTrigger(state, { ...DEFAULT_HEURISTIC_PARAMS, cantBlockInertTargetPenalty: 0 });
  const stale = decide(state, { ...DEFAULT_HEURISTIC_PARAMS, cantBlockInertTargetPenalty: 0 });
  assert.match(String(stale.choice.targetId), /wur/, 'kontrfakt: największy (martwy) cel wygrywał — zgłoszenie właściciela');
});

test('PMSSB-96/F-96-2 (anty-over-fix): bez inertu trigger idzie na największego ŻYWEGO', () => {
  const state = jesterBoard({ hobble: false });
  castShockAndReachTrigger(state);
  const second = decide(state);
  assert.match(String(second.choice.targetId), /wur/, 'żywy Wurm 5/5 = normalny cel (PRZED = PO: 45)');
});

test('PMSSB-96/F-96-2 (tapnięty cel): „can’t block" na TAPNIĘTYM to no-op (CR 509.1b)', () => {
  const state = jesterBoard({ hobble: false, tap: true });
  castShockAndReachTrigger(state);
  const second = decide(state);
  assert.match(String(second.choice.targetId), /e1/, 'tapnięty Wurm i tak nie zablokuje — żywy Piker wygrywa');
});
