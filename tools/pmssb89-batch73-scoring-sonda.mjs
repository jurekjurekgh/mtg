// PMSSB-89 — Batch 73 card-scoring cross-check and probes for uncovered paths.
// Run with: node tools/pmssb89-batch73-scoring-sonda.mjs
//
// Audyt PR #185 (F-20): blok main był strzeżony przez `import.meta.url ===
// process.argv[1]`, więc ta komenda kończyła się kodem 0 i PUSTYM stdoutem
// (`process.argv[1]` to ścieżka względna, `import.meta.url` to URL pliku).
// Strażnik jest teraz w konwencji repo (`tools/benchmark.mjs:763`,
// `tools/bot-scoring-snapshot.mjs:176`). Audyt PR #185 (F-16): etykiety kart
// poniżej kłamały wobec Oracle — opisują fabrykowane zdolności aktywowane
// („Leonin Lightbringer ({W},{T} tap target)", „Kessig Flamebreather ({1}{R},{T}
// damage 2"), cudze cechy („Seton's Desire … ward {2}" — ward {2} ma Leonin) i
// efekty, których nie ma w tekście kart („Messenger's Speed +1/+1", „Might Beyond
// Reason +X/+X board pump"). Etykiety przepisane z `docs/cards/scryfall-*.json`
// (ADR 0030/L57); pin: `test/audyt-pr185-f20-sonda-pmssb89.test.js`.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { addObject, createGameState, execute, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { traceOptions } from '../src/controllers/trace-options.js';

const REGISTRY = createCardRegistry();

function stateAt(step = 'main') {
  const state = createGameState({ seed: 89, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, step, 'p1');
  state.turn.activePlayerId = state.turn.priorityPlayerId = 'p1';
  return state;
}

function put(state, id, cardId, controllerId = 'p1', zone = 'battlefield', overrides = {}) {
  const def = REGISTRY.get(cardId);
  if (!def) throw new Error(`unknown card definition: ${cardId}`);
  addObject(state, {
    id, instanceId: `i-${id}`, cardId, controllerId, ownerId: controllerId, zone,
    ...gameObjectDataOf(def), types: def.types ?? [], subtypes: def.subtypes ?? [],
    keywords: def.keywords ?? [], ...overrides,
  });
  if (zone === 'battlefield') {
    state.objects.set(id, Object.freeze({ ...state.objects.get(id), summoningSickness: false }));
  }
  return state.objects.get(id);
}

function trace(state, { playerId = 'p1', params = undefined } = {}) {
  const bot = createHeuristicBot({ seed: 89, randomness: 0, lookahead: 0, registry: REGISTRY,
    ...(params ? { params } : {}) });
  const choice = bot.chooseCommand(playerView(state, playerId), {});
  return { choice, options: traceOptions(bot.trace().at(-1)) ?? [] };
}

function optionScore(options, predicate) {
  const values = options.filter((option) => predicate(option.cmd)).map((option) => option.score);
  return values.length ? Math.max(...values) : null;
}

function cmdKey(cmd) {
  if (typeof cmd === 'string') return cmd;
  if (cmd && typeof cmd === 'object') {
    return `${cmd.type}(${cmd.objectId || cmd.id || '?'})`;
  }
  return String(cmd);
}

function richMana(state, playerId) {
  for (const c of ['W', 'U', 'B', 'R', 'G']) addMana(state, playerId, 10, { colors: [c] });
}

export function probePlummet(setup = () => {}) {
  const state = stateAt();
  put(state, 'plummet-hand', 'plummet', 'p1', 'hand');
  richMana(state, 'p1');
  setup(state);
  put(state, 'target', 'illusory-demon', 'p2', 'battlefield'); // flying target
  const view = playerView(state, 'p1');
  const castOffer = view.legalCommands.find((c) => c.type === 'cast_spell' && c.objectId === 'plummet-hand');
  const result = trace(state);
  const castScore = optionScore(result.options, (o) => cmdKey(o).startsWith('cast_spell(plummet-hand'));
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: 'plummet', hasCastOffer: Boolean(castOffer), castScore, chosen };
}

export function probeGetThePoint(setup = () => {}) {
  const state = stateAt();
  put(state, 'gtp-hand', 'get-the-point', 'p1', 'hand');
  richMana(state, 'p1');
  setup(state);
  put(state, 'target', 'leonin-lightbringer', 'p2', 'battlefield');
  const view = playerView(state, 'p1');
  const castOffer = view.legalCommands.find((c) => c.type === 'cast_spell' && c.objectId === 'gtp-hand');
  const result = trace(state);
  const castScore = optionScore(result.options, (o) => cmdKey(o).startsWith('cast_spell(gtp-hand'));
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: 'get-the-point', hasCastOffer: Boolean(castOffer), castScore, chosen };
}

export function probeMessengersSpeed(setup = () => {}) {
  const state = stateAt();
  put(state, 'ms-hand', "messengers-speed", 'p1', 'hand');
  richMana(state, 'p1');
  setup(state);
  put(state, 'target', 'leonin-lightbringer', 'p1', 'battlefield');
  const result = trace(state);
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: "messengers-speed", chosen };
}

export function probeMightBeyondReason(setup = () => {}) {
  const state = stateAt();
  put(state, 'mbr-hand', 'might-beyond-reason', 'p1', 'hand');
  richMana(state, 'p1');
  setup(state);
  put(state, 'body', 'leonin-lightbringer', 'p1', 'battlefield'); // 3/2 body
  put(state, 'target', 'kessig-flamebreather', 'p1', 'battlefield'); // target to pump
  const view = playerView(state, 'p1');
  const castOffer = view.legalCommands.find((c) => c.type === 'cast_spell' && c.objectId === 'mbr-hand');
  const result = trace(state);
  const castScore = optionScore(result.options, (o) => cmdKey(o).startsWith('cast_spell(mbr-hand'));
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: 'might-beyond-reason', hasCastOffer: Boolean(castOffer), castScore, chosen };
}

export function probeRiverHeraldGuide(setup = () => {}) {
  const state = stateAt();
  put(state, 'rhg-hand', 'river-herald-guide', 'p1', 'hand');
  richMana(state, 'p1');
  setup(state);
  for (let i = 0; i < 5; i += 1) put(state, `lib-${i}`, 'basic-forest', 'p1', 'library');
  const result = trace(state);
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: 'river-herald-guide', chosen };
}

export function probeSetonsDesire(setup = () => {}) {
  const state = stateAt();
  put(state, 'sd-hand', 'setons-desire', 'p1', 'hand');
  richMana(state, 'p1');
  setup(state);
  put(state, 'target', 'leonin-lightbringer', 'p1', 'battlefield');
  const result = trace(state);
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: 'setons-desire', chosen };
}

export function probeSpringLoadedSawblades(setup = () => {}) {
  const state = stateAt();
  put(state, 'sls-hand', 'spring-loaded-sawblades', 'p1', 'hand');
  richMana(state, 'p1');
  setup(state);
  const view = playerView(state, 'p1');
  const castOffer = view.legalCommands.find((c) => c.type === 'cast_permanent' && c.objectId === 'sls-hand');
  const result = trace(state);
  const castScore = optionScore(result.options, (o) => cmdKey(o).startsWith('cast_permanent(sls-hand'));
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: 'spring-loaded-sawblades', hasCastOffer: Boolean(castOffer), castScore, chosen };
}

export function probeLeoninLightbringer(setup = () => {}) {
  const state = stateAt();
  put(state, 'll-bf', 'leonin-lightbringer', 'p1', 'battlefield');
  richMana(state, 'p1');
  setup(state);
  put(state, 'target', 'kessig-flamebreather', 'p2', 'battlefield');
  const result = trace(state);
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: 'leonin-lightbringer', chosen };
}

export function probeNecrosavant(setup = () => {}) {
  const state = stateAt('upkeep'); // Necrosavant: „Activate only during your upkeep”
  put(state, 'necro-grave', 'necrosavant', 'p1', 'graveyard'); // fromGraveyard ability — musi być w grobie
  richMana(state, 'p1');
  put(state, 'sac-victim', 'leonin-lightbringer', 'p1', 'battlefield'); // creature do poświęcenia jako koszt
  setup(state);
  const result = trace(state);
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: 'necrosavant', chosen };
}

export function probeKessigFlamebreather(setup = () => {}) {
  const state = stateAt();
  put(state, 'kf-bf', 'kessig-flamebreather', 'p1', 'battlefield');
  richMana(state, 'p1');
  setup(state);
  put(state, 'target', 'leonin-lightbringer', 'p2', 'battlefield');
  const result = trace(state);
  const chosen = result.choice ? cmdKey(result.choice) : '(none)';
  return { cardId: 'kessig-flamebreather', chosen };
}

const uruchomionaBezposrednio = () =>
  import.meta.url === pathToFileURL(path.resolve(fs.realpathSync(process.argv[1]))).href;

if (uruchomionaBezposrednio()) {
  console.log('=== PMSSB-89 — Batch 73 scoring probe ===\n');

  console.log('Plummet (destroy target creature with flying):', JSON.stringify(probePlummet()));
  console.log('Get the Point (destroy target creature, then scry 1):', JSON.stringify(probeGetThePoint()));
  console.log("Messenger's Speed (aura: trample i haste, BEZ pump):", JSON.stringify(probeMessengersSpeed()));
  console.log('Might Beyond Reason (liczniki +1/+1 ×2 na cel; delirium ×3):', JSON.stringify(probeMightBeyondReason()));
  console.log('River Herald Guide (vigilance + ETB explore):', JSON.stringify(probeRiverHeraldGuide()));
  console.log("Seton's Desire (aura +2/+2 + Threshold 7+: must-block):", JSON.stringify(probeSetonsDesire()));
  console.log('Spring-Loaded Sawblades (flash, ETB 5 obrażeń w tapniętego stwora, craft → Bladewheel Chariot):', JSON.stringify(probeSpringLoadedSawblades()));
  console.log('Leonin Lightbringer (ward {2} + pump +1/+1 gdy wyekwipowany — BRAK zdolności aktywowanej):', JSON.stringify(probeLeoninLightbringer()));
  console.log('Necrosavant (reanimacja z grobu: {3}{B}{B} + poświęć stwora, tylko w upkeep):', JSON.stringify(probeNecrosavant()));
  console.log('Kessig Flamebreather (trigger: rzucasz noncreature spell → 1 obrażenie każdemu przeciwnikowi):', JSON.stringify(probeKessigFlamebreather()));
  console.log('\n=== Probe complete ===');
}
