import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HEURISTIC_PARAMS,
  HEURISTIC_PARAM_KEYS,
  normalizeHeuristicParams,
} from '../src/controllers/heuristic-params.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { initializeResources, addMana } from '../src/engine/resources.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createCardRegistry } from '../src/cards/card-data.js';

const registry = createCardRegistry();

/**
 * B6 T1 — parametry deskryptorowe wyceny (rodzina „wyceny bazowe").
 * Sprawdza walidację modułu ORAZ że niedomyślny parametr REALNIE przepływa
 * do wyceny (pokrętło nie jest atrapą). Defaulty == dawne stałe pilnuje pin
 * niżej; golden-master (bot-scoring-snapshot) usunięty decyzją właściciela
 * 2026-12-19 (docs/plans/PLAN_2026-12-19-usuniecie-golden-mastera.md).
 */

test('params: wartości domyślne są dokładnie dawnymi stałymi', () => {
  assert.equal(DEFAULT_HEURISTIC_PARAMS.creatureBase, 70);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.creaturePowerWeight, 2);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.creatureToughnessWeight, 1);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.spellBase, 50);
  // Rodzina „premie agresji w ataku".
  assert.equal(DEFAULT_HEURISTIC_PARAMS.attackThroughBonus, 3);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.attackOpenBoardBonus, 8);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.attackEvasionBonus, 3);
  // Rodzina „removal, obrażenia i przewaga kartowa".
  assert.equal(DEFAULT_HEURISTIC_PARAMS.removalEnemyBase, 22);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.removalWorthWeight, 2);
  // L (zgłoszenie właściciela 2026-10-09, Steel Sabotage): waga TMC
  // zatrzymywanego czaru przy kontrze (parytet z wagą removalu + 4 trwałość).
  // G (2026-10-29): 6 → 10, bo bounce dostał wagę TMC 6 — parytet idzie za
  // nią (6 + 4 trwałości), inaczej kontra MV3 przegrywała z odbiciem drobiazgu.
  assert.equal(DEFAULT_HEURISTIC_PARAMS.counterspellTmcWeight, 10);
  // PMSSB-1/A (M239/2): bounceEnemyBase/Weight usunięte (typ
  // return_to_hand nie istnieje); rodzina „bounce” (wartości przemyślane —
  // test/audyt-pmssb1-bounce.test.js).
  assert.equal(DEFAULT_HEURISTIC_PARAMS.bounceLibraryTopBonus, 8);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.bounceLibraryBottomBonus, 18);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.bounceTokenBonus, 12);
  // G (2026-10-29): 1 → 2 — pojedyncza kara ETB przestawała rozstrzygać przy
  // wadze TMC 6 (drogi stwór z ETB wracał jako cel bounce, pin PMSSB-1/A/F6).
  assert.equal(DEFAULT_HEURISTIC_PARAMS.bounceFoeEtbWeight, 2);
  // PMSSB-1/B: kierunek własny (ratunek F5 + reuse F4).
  assert.equal(DEFAULT_HEURISTIC_PARAMS.bounceRecastManaWeight, 3);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.bounceTempoPenalty, 10);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.drawCardValue, 6);
  // Rodzina „efektywność removalu" (M234) — WŁĄCZONA wprost (zlecenie właściciela).
  assert.equal(DEFAULT_HEURISTIC_PARAMS.removalTmcWeight, 2);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.removalDeathtouchBonus, 14);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.removalProtectionBonus, 18);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.removalCombatHandledPenalty, 12);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.flashProtectionAuraOffWindowPenalty, 120);
  // K (zgłoszenie właściciela 2026-10-08, Village Bell-Ringer): margines, o jaki
  // kreatura z flash w oknie „za wcześnie” schodzi PONIŻEJ passu.
  assert.equal(DEFAULT_HEURISTIC_PARAMS.flashCreatureEarlyWindowPenalty, 10);
});

test('params: normalize bez nadpisań zwraca zamrożone defaulty', () => {
  const p = normalizeHeuristicParams();
  assert.deepEqual(p, DEFAULT_HEURISTIC_PARAMS);
  assert.ok(Object.isFrozen(p));
});

test('params: nadpisanie łączy się z defaultami i jest zamrożone', () => {
  const p = normalizeHeuristicParams({ creatureBase: 100 });
  assert.equal(p.creatureBase, 100);
  assert.equal(p.spellBase, 50); // niezmieniony
  assert.ok(Object.isFrozen(p));
});

test('params: literówka klucza jest odrzucana', () => {
  assert.throws(() => normalizeHeuristicParams({ creatureBaze: 100 }), /Nieznane parametry/);
});

test('params: nieliczbowa / nieskończona wartość jest odrzucana', () => {
  assert.throws(() => normalizeHeuristicParams({ creatureBase: 'x' }), /musi być skończoną liczbą/);
  assert.throws(() => normalizeHeuristicParams({ creatureBase: Infinity }), /musi być skończoną liczbą/);
});

test('params: klucze modułu są stabilnym kontraktem', () => {
  assert.deepEqual([...HEURISTIC_PARAM_KEYS].sort(), Object.keys(DEFAULT_HEURISTIC_PARAMS).sort());
});

/** Scena: bot z landem na ręce w fazie głównej — do wyceny cast/land. */
function creatureOnHandState() {
  const state = createGameState({ seed: 7, players: [{ id: 'p1' }, { id: 'p2' }] });
  initializeResources(state);
  state.turn = jumpToStep(state.turn, 'main', 'p1');
  return state;
}

test('params: creatureBase realnie przepływa do wyceny cast_permanent', () => {
  // Ten sam widok, dwa boty: domyślny i z podbitą bazą stwora. Wycena
  // cast_permanent musi wzrosnąć dokładnie o różnicę bazy — dowód, że
  // pokrętło działa (nie atrapa) i że golden-master ma czego pilnować.
  const build = () => {
    const state = creatureOnHandState();
    addObject(state, {
      id: 'c', instanceId: 'ic', cardId: 'razorfoot-griffin', controllerId: 'p1',
      zone: 'hand', kind: 'creature', power: 2, toughness: 2, manaCost: 4,
    });
    addMana(state, 'p1', 4); // {3}{W} — żeby cast_permanent był legalny
    return playerView(state, 'p1');
  };
  const scoreOf = (bot) => {
    const view = build();
    bot.chooseCommand(view);
    const entry = bot.trace().at(-1);
    const cast = entry.options.find((o) => o.cmd.startsWith('cast_permanent'));
    return cast ? cast.score : null;
  };
  const base = scoreOf(createHeuristicBot({ seed: 1 }));
  const bumped = scoreOf(createHeuristicBot({ seed: 1, params: { creatureBase: 90 } }));
  assert.ok(base != null && bumped != null, 'oba boty muszą widzieć cast_permanent');
  // +20 bazy → +20 wyceny (przed pomnożeniem przez wagę rodziny 'permanent'=0.9).
  assert.ok(bumped > base, `podbita baza ma zwiększyć wycenę (${bumped} > ${base})`);
});

test('params: attackOpenBoardBonus realnie przepływa do wyceny declare_attackers', () => {
  // Scena: własny 2/2 w kroku deklaracji atakujących, przeciwnik ma PUSTĄ
  // planszę (żaden bloker). Premia za atak w otwartą planszę wchodzi w grę.
  // Podbicie attackOpenBoardBonus musi zwiększyć wycenę ataku — dowód, że
  // pokrętło działa (nie atrapa).
  const build = () => {
    const state = createGameState({ seed: 7, players: [{ id: 'p1' }, { id: 'p2' }] });
    initializeResources(state);
    state.turn = jumpToStep(state.turn, 'declare_attackers', 'p1');
    addObject(state, {
      id: 'a', instanceId: 'ia', cardId: 'A', controllerId: 'p1',
      zone: 'battlefield', kind: 'creature', power: 2, toughness: 2,
    });
    return playerView(state, 'p1');
  };
  const scoreOf = (bot) => {
    const view = build();
    bot.chooseCommand(view);
    const entry = bot.trace().at(-1);
    // Wariant atakujący naszym stworem (nie pusty attack[]).
    const atk = entry.options.find((o) => o.cmd.startsWith('attack') && o.cmd.includes('a'));
    return atk ? atk.score : null;
  };
  const base = scoreOf(createHeuristicBot({ seed: 1 }));
  const bumped = scoreOf(createHeuristicBot({ seed: 1, params: { attackOpenBoardBonus: 40 } }));
  assert.ok(base != null && bumped != null, 'oba boty muszą widzieć wariant ataku');
  assert.ok(bumped > base, `podbita premia otwartej planszy ma zwiększyć wycenę ataku (${bumped} > ${base})`);
});

test('params: removalEnemyBase realnie przepływa do wyceny czaru usuwającego', () => {
  // Scena: czar „zniszcz stwora" (spin-out) w ręce + mana, wrogi stwór na stole.
  // Podbicie removalEnemyBase musi zwiększyć wycenę rzutu w cel wroga — dowód,
  // że pokrętło działa (nie atrapa).
  const build = () => {
    const state = creatureOnHandState();
    const spell = registry.get('spin-out').spell;
    addObject(state, {
      id: 's', instanceId: 'is', cardId: 'spin-out', controllerId: 'p1',
      zone: 'hand', kind: 'spell', power: null, toughness: null, manaCost: 3,
      spell, abilities: [], keywords: [], subtypes: [], types: ['Instant'],
    });
    addObject(state, {
      id: 'foe', instanceId: 'ifoe', cardId: 'F', controllerId: 'p2',
      zone: 'battlefield', kind: 'creature', power: 3, toughness: 3,
    });
    addMana(state, 'p1', 3); // {1}{B}{B}
    return playerView(state, 'p1');
  };
  const scoreOf = (bot) => {
    const view = build();
    bot.chooseCommand(view);
    const entry = bot.trace().at(-1);
    const cast = entry.options.find((o) => o.cmd.startsWith('cast_spell'));
    return cast ? cast.score : null;
  };
  const base = scoreOf(createHeuristicBot({ seed: 1, registry }));
  const bumped = scoreOf(createHeuristicBot({ seed: 1, params: { removalEnemyBase: 80 }, registry }));
  assert.ok(base != null && bumped != null, 'oba boty muszą widzieć wariant rzutu removalu');
  assert.ok(bumped > base, `podbita baza removalu ma zwiększyć wycenę (${bumped} > ${base})`);
});

test('params: counterspellTmcWeight realnie przepływa do wyceny kontry', () => {
  // L (zgłoszenie właściciela 2026-10-09, Steel Sabotage): negate w ręce +
  // wrogi fireball (MV1) na stosie. Podbicie wagi 10→60 musi podnieść wycenę
  // DOKŁADNIE o (60−10)×1 = 50 — dowód, że pokrętło działa (nie atrapa).
  const build = () => {
    const state = createGameState({ seed: 11, players: [{ id: 'p1' }, { id: 'p2' }] });
    initializeResources(state);
    state.turn = jumpToStep(state.turn, 'main', 'p2');
    state.turn.activePlayerId = 'p2';
    state.turn.priorityPlayerId = 'p1';
    const neg = registry.get('negate');
    const fb = registry.get('fireball');
    addObject(state, {
      id: 'ng', instanceId: 'ing', cardId: 'negate', controllerId: 'p1',
      zone: 'hand', kind: 'spell', manaCost: neg.manaCost, spell: neg.spell,
      abilities: [], keywords: [], subtypes: [], types: ['Instant'],
    });
    addObject(state, {
      id: 'fb', instanceId: 'ifb', cardId: 'fireball', controllerId: 'p2', ownerId: 'p2',
      zone: 'stack', kind: 'spell', manaCost: fb.manaCost, spell: fb.spell,
      abilities: [], keywords: [], subtypes: [], types: ['Sorcery'],
    });
    addMana(state, 'p1', 9);
    return playerView(state, 'p1');
  };
  const scoreOf = (bot) => {
    bot.chooseCommand(build());
    const cast = bot.trace().at(-1).options.find((o) => o.cmd.startsWith('cast_spell(ng'));
    return cast ? cast.score : null;
  };
  const base = scoreOf(createHeuristicBot({ seed: 1, registry }));
  const bumped = scoreOf(createHeuristicBot({ seed: 1, params: { counterspellTmcWeight: 60 }, registry }));
  assert.equal(base, 82);
  assert.equal(bumped, 132);
});

// --- M257 r4/B6 T1: rodzina „aura” -------------------------------------------

test('params: rodzina aura — wartości domyślne są dokładnie dawnymi stałymi', () => {
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraBase, 66);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraBuffWorthWeight, 2);
  // M257 r4/B6 T4: 55 → 65 — pierwsze strojenie rodziny aura (tuner
  // tune-card.mjs, Hobble: proxy 0.5642 → 0.5668 na 12 seedach lustrzanych,
  // monotonnie w dwóch krokach; benchmark 50 seedów bez regresji).
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraHostileEnemyBase, 65);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraHostileEnemyWorthWeight, 2);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraHostileOwnPenalty, 70);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraHostileWorthWeight, 1);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraNoTargetPenalty, 50);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraLosesKeywordsWastedPenalty, 80);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraProtectionNoThreatPenalty, 40);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraProtectionBase, 20);
  assert.equal(DEFAULT_HEURISTIC_PARAMS.auraProtectionThreatWeight, 12);
  assert.ok(HEURISTIC_PARAM_KEYS.includes('auraBase'), 'auraBase w kontrakcie kluczy');
});

test('params: auraBase realnie przepływa do wyceny rzutu buff-aury', () => {
  // Scena: własny 2/2 na stole + Nature's Embrace (+2/+2, {2}{G}) w ręce
  // + 3 many. Podbicie auraBase musi zwiększyć wycenę rzutu na własnego
  // stwora — dowód, że pokrętło działa (nie atrapa).
  const build = () => {
    const state = createGameState({ seed: 7, players: [{ id: 'p1' }, { id: 'p2' }] });
    initializeResources(state);
    state.turn = jumpToStep(state.turn, 'main1', 'p1');
    state.turn.activePlayerId = 'p1';
    state.turn.priorityPlayerId = 'p1';
    addObject(state, {
      id: 'c', instanceId: 'ic', cardId: 'C', controllerId: 'p1',
      zone: 'battlefield', kind: 'creature', power: 2, toughness: 2,
    });
    const aura = registry.get('natures-embrace');
    addObject(state, {
      id: 'a', instanceId: 'ia', cardId: 'natures-embrace', controllerId: 'p1',
      zone: 'hand', kind: 'enchantment', power: null, toughness: null, manaCost: aura.manaCost,
      aura: aura.aura, types: ['Enchantment'], keywords: [], subtypes: [], abilities: [],
    });
    addMana(state, 'p1', 3);
    return playerView(state, 'p1');
  };
  const scoreOf = (bot) => {
    const view = build();
    bot.chooseCommand(view);
    const entry = bot.trace().at(-1);
    const cast = entry.options.find((o) => o.cmd.startsWith('cast_permanent') && o.cmd.includes('a->c'));
    return cast ? cast.score : null;
  };
  const base = scoreOf(createHeuristicBot({ seed: 1, registry }));
  const bumped = scoreOf(createHeuristicBot({ seed: 1, params: { auraBase: 150 }, registry }));
  assert.ok(base != null && bumped != null, 'oba boty muszą widzieć wariant rzutu aury');
  assert.ok(bumped > base, `podbita baza aury ma zwiększyć wycenę rzutu (${bumped} > ${base})`);
});

test('params: auraHostileEnemyBase realnie przepływa do wyceny wrogiej aury', () => {
  // Scena: wrogi 4/4 na stole + Hobble („can't attack”, auraIsHostile)
  // w ręce + mana. Podbicie auraHostileEnemyBase musi zwiększyć wycenę
  // rzutu na stwora WROGA (gałąź hostile, inna droga niż buff).
  const build = () => {
    const state = createGameState({ seed: 7, players: [{ id: 'p1' }, { id: 'p2' }] });
    initializeResources(state);
    state.turn = jumpToStep(state.turn, 'main1', 'p1');
    state.turn.activePlayerId = 'p1';
    state.turn.priorityPlayerId = 'p1';
    addObject(state, {
      id: 'foe', instanceId: 'ifoe', cardId: 'F', controllerId: 'p2',
      zone: 'battlefield', kind: 'creature', power: 4, toughness: 4,
    });
    const aura = registry.get('hobble');
    addObject(state, {
      id: 'h', instanceId: 'ih', cardId: 'hobble', controllerId: 'p1',
      zone: 'hand', kind: 'enchantment', power: null, toughness: null, manaCost: aura.manaCost,
      aura: aura.aura, types: ['Enchantment'], keywords: [], subtypes: [], abilities: [],
    });
    addMana(state, 'p1', 3);
    return playerView(state, 'p1');
  };
  const scoreOf = (bot) => {
    const view = build();
    bot.chooseCommand(view);
    const entry = bot.trace().at(-1);
    const cast = entry.options.find((o) => o.cmd.startsWith('cast_permanent') && o.cmd.includes('h->foe'));
    return cast ? cast.score : null;
  };
  const base = scoreOf(createHeuristicBot({ seed: 1, registry }));
  const bumped = scoreOf(createHeuristicBot({ seed: 1, params: { auraHostileEnemyBase: 150 }, registry }));
  assert.ok(base != null && bumped != null, 'oba boty muszą widzieć wariant wrogiej aury');
  assert.ok(bumped > base, `podbita baza wrogiej aury ma zwiększyć wycenę (${bumped} > ${base})`);
});

/**
 * M431 (uwaga z gry właściciela 2026-09-25, CR 502.3): rodzina decyzji kroku
 * odkręcania („You may choose not to untap…" — rodzina kart, nie jedna lira).
 * Pokrętła MUSZĄ przepływać do wyceny, inaczej ocena wariantów jest atrapą i
 * wybór zapada kolejnością enumeracji (L169; wzorzec testu 7-9).
 */
/** Pola bojowe NIE przechodzą przez kontrakt `addObject` (L21) — nadajemy je potem. */
function setFlag(state, id, patch) {
  state.objects.set(id, Object.freeze({ ...state.objects.get(id), ...patch }));
}

function stolUntapChoice({ wrag = true } = {}) {
  const state = createGameState({ players: [{ id: 'p1' }, { id: 'p2' }], registry, seed: 41 });
  initializeResources(state);
  state.turn.number = 3;
  state.turn.activePlayerId = 'p2';
  state.turn.priorityPlayerId = 'p2';
  state.turn = jumpToStep(state.turn, 'end', 'p2');
  addObject(state, {
    id: 'lyre', instanceId: 'lyre-i', cardId: 'entrancing-lyre', controllerId: 'p1', ownerId: 'p1',
    zone: 'battlefield', kind: 'artifact', manaCost: 3, types: ['Artifact'], keywords: [],
    abilities: registry.get('entrancing-lyre').abilities, untapChoice: true,
  });
  setFlag(state, 'lyre', { tapped: true });
  addObject(state, {
    id: 'ofiara', instanceId: 'i-ofiara', cardId: 'F', controllerId: wrag ? 'p2' : 'p1', ownerId: wrag ? 'p2' : 'p1',
    zone: 'battlefield', kind: 'creature', power: 3, toughness: 3,
    untapChoice: false,
  });
  setFlag(state, 'ofiara', { tapped: true, summoningSickness: false, untapLockedBy: ['lyre'] });
  for (let i = 0; i < 4; i += 1) {
    addObject(state, {
      id: `land${i}`, instanceId: `il${i}`, cardId: 'plains', controllerId: 'p1', ownerId: 'p1',
      zone: 'battlefield', kind: 'land', power: 0, toughness: 0, types: ['Land'], subtypes: ['Plains'],
    });
  }
  for (const pid of ['p1', 'p2']) {
    for (let i = 0; i < 12; i += 1) {
      addObject(state, {
        id: `lib-${pid}-${i}`, instanceId: `libl-${pid}-${i}`, cardId: 'plains', controllerId: pid, ownerId: pid,
        zone: 'library', kind: 'land', power: 0, toughness: 0, types: ['Land'], subtypes: ['Plains'],
      });
    }
  }
  doStartuTury(state);
  return playerView(state, 'p1');
}

function doStartuTury(state, aktywny = 'p2') {
  const przed = state.turn.number;
  for (let i = 0; i < 6 && state.turn.number === przed; i += 1) {
    execute(state, { type: 'pass_priority', playerId: state.turn.priorityPlayerId ?? aktywny });
  }
}

function wycenaOdkrecania(view, params) {
  // 2026-12-04 (PR #195): bot buduje JEDEN wariant odkręcania kryterium per
  // źródło, więc obie gałęzie wyceniamy wprost (`scoreOf`), nie ze śladu.
  const bot = createHeuristicBot({ seed: 1, params, registry });
  bot.chooseCommand(view);
  const opcje = bot.trace().at(-1).options;
  const of = (keepTappedIds) => ({ type: 'resolve_untap_choice', playerId: view.playerId, keepTappedIds });
  const kandydaci = view.pendingUntapChoice?.candidateIds ?? [];
  return {
    zostaw: kandydaci.length ? bot.scoreOf(view, of([...kandydaci])) : null,
    odtapuj: view.pendingUntapChoice ? bot.scoreOf(view, of([])) : null,
    opcje,
  };
}

test('params: untapChoiceLockValue realnie przepływa do wyceny decyzji odkręcania (M431)', () => {
  const widok = stolUntapChoice({ wrag: true });
  const bazowo = wycenaOdkrecania(widok, undefined);
  const podbite = wycenaOdkrecania(widok, { untapChoiceLockValue: 60 });
  assert.ok(bazowo.zostaw != null && bazowo.odtapuj != null && podbite.zostaw != null && podbite.odtapuj != null,
    `obie gałęzie muszą być wycenione: ${JSON.stringify(podbite.opcje?.map((o) => o.cmd))}`);
  // Co do joty: podbicie bazy o 50 musi podnieść PRECYZYJNIE o 50 — brak
  // reakcji = pokrętło atrapą, reakcja inna niż Δ = wycena czyta inny klucz.
  assert.equal(podbite.zostaw - podbite.odtapuj, bazowo.zostaw - bazowo.odtapuj + 50,
    `Δ(Δoceny) musi == Δparametru: bazowo ${bazowo.zostaw}/${bazowo.odtapuj}, podbite ${podbite.zostaw}/${podbite.odtapuj}`);
  assert.ok(bazowo.zostaw > bazowo.odtapuj,
    'przy defaultach trzymanie wroga w tapie (10 + 2·6 = 22) bije „odtapuj wszystko" (0)');
});

test('params: untapChoiceOwnLockPenalty realnie przepływa do wyceny (M431)', () => {
  const widok = stolUntapChoice({ wrag: false });
  const bazowo = wycenaOdkrecania(widok, undefined);
  const podbite = wycenaOdkrecania(widok, { untapChoiceOwnLockPenalty: 60 });
  assert.ok(bazowo.zostaw != null && podbite.zostaw != null, 'warianty muszą być wycenione');
  assert.equal(bazowo.zostaw - podbite.zostaw, 52,
    `kara za trzymanie WŁASNEGO permanentu musi obniżyć ocenę dokładnie o Δparametru (${bazowo.zostaw} → ${podbite.zostaw})`);
});

test('params: untapChoiceSourceTapCost realnie przepływa do wyceny (M431)', () => {
  const widok = stolUntapChoice({ wrag: true });
  const bazowo = wycenaOdkrecania(widok, undefined);
  const podbite = wycenaOdkrecania(widok, { untapChoiceSourceTapCost: 60 });
  assert.ok(bazowo.zostaw != null && podbite.zostaw != null, 'warianty muszą być wycenione');
  assert.equal(bazowo.zostaw - podbite.zostaw, 54,
    `koszt zostawienia w tapie źródła z {T} musi obniżyć ocenę dokładnie o Δparametru (${bazowo.zostaw} → ${podbite.zostaw})`);
});
