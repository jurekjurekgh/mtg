// M179 — inwentaryzacja i łatanie dziur (zlecenie właściciela A–F).
// Oś D: nielandowe źródła czystej many w ofercie i płatności.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana, producibleMana, untappedFreeManaSources } from '../src/engine/resources.js';
import {
  createHeuristicBot, IDEMPOTENT_EOT_EFFECTS, STACKING_ACTIVATED_EFFECTS,
  TEMPORARY_PUMP_EFFECTS, temporaryPumpOf, isNegativePump,
} from '../src/controllers/heuristic-bot.js';
import { KEYWORD_LABELS } from '../src/table/render.js';
import { KEYWORD_EVENT_LABELS } from '../src/table/session.js';

const REGISTRY = createCardRegistry();

function game(playerId = 'p1') {
  const state = createGameState({ seed: 179, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', playerId);
  state.turn.activePlayerId = playerId;
  state.turn.priorityPlayerId = playerId;
  return state;
}

function putCard(state, id, cardId, controllerId, zone = 'battlefield', patch = {}) {
  const def = REGISTRY.get(cardId);
  assert.ok(def, `karta ${cardId} w rejestrze`);
  addObject(state, {
    id, instanceId: `i-${id}`, cardId, controllerId, ownerId: controllerId, zone,
    ...gameObjectDataOf(def), types: def.types ?? [], keywords: def.keywords ?? [],
    subtypes: def.subtypes ?? [], spell: def.spell, ...patch,
  });
  return state.objects.get(id);
}

// ---- D: nielandowe źródła czystej many --------------------------------------

test('D1: producibleMana liczy Seer\'s Lantern i Scorned Villager (czysty {T}: add mana)', () => {
  const state = game('p1');
  assert.equal(producibleMana(state, 'p1'), 0, 'bez źródeł zero');
  putCard(state, 'lantern', 'seers-lantern', 'p1');
  putCard(state, 'villager', 'scorned-villager', 'p1', 'battlefield', { summoningSickness: false });
  assert.equal(producibleMana(state, 'p1'), 2, 'artefakt + stwór bez choroby');
  const free = untappedFreeManaSources(state, 'p1');
  assert.equal(free.length, 2);
});

test('D2: stwór z chorobą przywołania NIE liczy się (CR 302.6); źródła z kosztami/skutkami poza listą', () => {
  const state = game('p1');
  putCard(state, 'villager', 'scorned-villager', 'p1');
  // addObject nie przenosi summoningSickness z patcha (L21) — ustaw wprost.
  state.objects.set('villager', Object.freeze({ ...state.objects.get('villager'), summoningSickness: true }));
  assert.equal(producibleMana(state, 'p1'), 0, 'choroba przywołania blokuje {T}');
  // Apprentice Wizard (koszt {1}{U}) NIE wchodzi do auto-many — jego użycie
  // wymaga opłacenia kosztu, więc zostaje decyzją gracza (źródła kosztowe
  // liczy osobna ścieżka `untappedCostedManaSources`).
  putCard(state, 'wizard', 'apprentice-wizard', 'p1', 'battlefield', { summoningSickness: false });
  assert.equal(untappedFreeManaSources(state, 'p1').length, 0, 'wizard poza czystą maną');
  // M409 (REWIZJA PINU, zgłoszenie z gry F 2026-09-22): Pristine Talisman
  // („{T}: Add {C}. You gain 1 life.”) był tu wykluczony razem z Wizardem —
  // i to był BŁĄD, który właściciel zgłosił z gry: „w ogóle nie można nim
  // płacić… mam 4 lądy i nietapnięty Talisman, artefakt za 5, nie mam oferty
  // rzutu”. Rider KORZYSTNY (zysk życia) nie czyni z produkcji decyzji
  // strategicznej — nie ma czego rozważać, bo tapnięcie daje manę I życie
  // (koszt pozostaje samo {T}). Źródło liczy się więc do many, a rider
  // wykonuje się także przy auto-tapie (pin F/0–F/2 w
  // `test/uwaga-z-gry-2026-09-22-f-pristine-talisman.test.js`).
  putCard(state, 'talisman', 'pristine-talisman', 'p1');
  assert.deepEqual(untappedFreeManaSources(state, 'p1').map((e) => e.object.id), ['talisman'],
    'Talisman JEST źródłem many (rider zysku życia nie wyklucza auto-tapu)');
});

test('D3: oferta rzutu widzi manę z Lantern/Villager i płatność je auto-tapuje (L48)', () => {
  const state = game('p1');
  // Highland Game {1}{G}: 1 Forest (na pipa {G}) + Seer\'s Lantern (generic).
  putCard(state, 'forest', 'basic-forest', 'p1');
  putCard(state, 'lantern', 'seers-lantern', 'p1');
  putCard(state, 'game-card', 'highland-game', 'p1', 'hand');
  const cast = playerView(state, 'p1').legalCommands
    .find((c) => c.type === 'cast_permanent' && c.objectId === 'game-card');
  assert.ok(cast, 'oferta rzutu z maną land+artefakt (bez ręcznej aktywacji)');
  assert.ok(execute(state, cast).ok, 'płatność przechodzi');
  assert.equal(state.objects.get('lantern').tapped, true, 'Lantern auto-tapnięty w płatności');
  assert.equal(state.objects.get('forest').tapped, true, 'Forest tapnięty na pipa {G}');
});

test('D3b: pip kolorowy pokrywa nielandowe źródło (Scorned Villager → {G})', () => {
  const state = game('p1');
  putCard(state, 'villager', 'scorned-villager', 'p1', 'battlefield', { summoningSickness: false });
  putCard(state, 'island', 'basic-island', 'p1');
  putCard(state, 'game-card', 'highland-game', 'p1', 'hand'); // {1}{G}
  const cast = playerView(state, 'p1').legalCommands
    .find((c) => c.type === 'cast_permanent' && c.objectId === 'game-card');
  assert.ok(cast, 'oferta: {G} z Villagera + generic z Island');
  assert.ok(execute(state, cast).ok, 'płatność przechodzi');
  assert.equal(state.objects.get('villager').tapped, true, 'Villager tapnięty na pipa {G}');
});

// ---- A1: triki bojowe — czary rzucane we właściwym oknie walki ---------------

function sick(state, id, value) {
  state.objects.set(id, Object.freeze({ ...state.objects.get(id), summoningSickness: value }));
}

test('A1a: bot NIE rzuca instant-trika (Awaken the Bear) we własnej main — czeka na walkę', () => {
  const state = game('p2');
  putCard(state, 'bear-spell', 'awaken-the-bear', 'p2', 'hand');
  putCard(state, 'me', 'highland-game', 'p2');
  sick(state, 'me', false);
  addMana(state, 'p2', 3, { colors: ['G'] });
  const view = playerView(state, 'p2');
  assert.ok(view.legalCommands.some((c) => c.type === 'cast_spell' && c.objectId === 'bear-spell'), 'oferta istnieje');
  const chosen = createHeuristicBot({ seed: 1 }).chooseCommand(view);
  assert.ok(!(chosen.type === 'cast_spell' && chosen.objectId === 'bear-spell'),
    `trik w main = strata okna (wybrał: ${chosen.type})`);
});

test('A1b: bot zachowuje instant-trik na nieblokowanego atakującego (polityka 2026-12-02)', () => {
  const state = game('p2');
  putCard(state, 'bear-spell', 'awaken-the-bear', 'p2', 'hand');
  putCard(state, 'me', 'highland-game', 'p2');
  sick(state, 'me', false);
  addMana(state, 'p2', 3, { colors: ['G'] });
  state.turn = { ...state.turn, phase: 'combat', step: 'declare_attackers', activePlayerId: 'p2', priorityPlayerId: 'p2' };
  assert.ok(execute(state, { type: 'declare_attackers', playerId: 'p2', attackerIds: ['me'] }).ok);
  state.turn.priorityPlayerId = 'p2';
  const view = playerView(state, 'p2');
  const cast = view.legalCommands.find((c) => c.type === 'cast_spell' && c.objectId === 'bear-spell' && c.targets?.[0] === 'me');
  assert.ok(cast, 'oferta trika w walce');
  const chosen = createHeuristicBot({ seed: 1 }).chooseCommand(view);
  assert.ok(!(chosen.type === 'cast_spell' && chosen.objectId === 'bear-spell'),
    `samo istnienie atakującego nie uzasadnia triku: ${JSON.stringify(chosen)}`);
});

// ---- C: sorcery-triki — Główna 1 przed atakiem, nie postcombat ----------------

const SORCERY_PUMP = Object.freeze({
  timing: 'sorcery',
  targets: [{ type: 'creature' }],
  effects: [{ type: 'pump', power: 3, toughness: 1 }],
});

test('C1: sorcery-pump rzucany w Głównej 1, gdy stwór może zaatakować', () => {
  const state = game('p2');
  putCard(state, 'sorc', 'titans-strength', 'p2', 'hand', { spell: SORCERY_PUMP });
  putCard(state, 'me', 'highland-game', 'p2');
  sick(state, 'me', false);
  addMana(state, 'p2', 1, { colors: ['R'] });
  state.turn = { ...state.turn, phase: 'precombat_main', step: 'main' };
  const view = playerView(state, 'p2');
  const cast = view.legalCommands.find((c) => c.type === 'cast_spell' && c.objectId === 'sorc' && c.targets?.[0] === 'me');
  assert.ok(cast, 'oferta sorcery-pumpa w Głównej 1');
  const chosen = createHeuristicBot({ seed: 1 }).chooseCommand(view);
  assert.ok(chosen.type === 'cast_spell' && chosen.objectId === 'sorc',
    `sorcery nie poczeka na combat — Główna 1 przed atakiem to jego okno (wybrał: ${chosen.type})`);
});

test('C2: sorcery-pump NIE rzucany w Głównej 2 (efekt wyparuje w cleanup)', () => {
  const state = game('p2');
  putCard(state, 'sorc', 'titans-strength', 'p2', 'hand', { spell: SORCERY_PUMP });
  putCard(state, 'me', 'highland-game', 'p2');
  sick(state, 'me', false);
  addMana(state, 'p2', 1, { colors: ['R'] });
  state.turn = { ...state.turn, phase: 'postcombat_main', step: 'main' };
  const view = playerView(state, 'p2');
  assert.ok(view.legalCommands.some((c) => c.type === 'cast_spell' && c.objectId === 'sorc'), 'oferta istnieje');
  const chosen = createHeuristicBot({ seed: 1 }).chooseCommand(view);
  assert.ok(!(chosen.type === 'cast_spell' && chosen.objectId === 'sorc'),
    `pump w Głównej 2 nie zdąży pomóc (wybrał: ${chosen.type})`);
});

// ---- A2: strażnik kompletności etykiet keywordów (badge + log) ---------------

function grantableKeywords() {
  const kws = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const x of node) walk(x); return; }
    for (const [key, val] of Object.entries(node)) {
      if (key === 'keywords' && Array.isArray(val) && val.every((v) => typeof v === 'string')) for (const k of val) kws.add(k);
      else walk(val);
    }
  };
  for (const c of REGISTRY.all()) {
    if (c.support?.status !== 'supported') continue;
    // Kontenery GRANTÓW (celowo bez wydrukowanych `keywords` karty — te mają
    // własną linię na kaflu, nie badge).
    walk({ spell: c.spell, abilities: c.abilities, conditionalKeywords: c.conditionalKeywords, aura: c.aura, equipment: c.equipment, backup: c.backup, saga: c.saga });
  }
  return [...kws].sort();
}

test('A2a (strażnik): każdy grantowalny keyword katalogu ma etykietę badge (KEYWORD_LABELS)', () => {
  const missing = grantableKeywords().filter((kw) => !KEYWORD_LABELS[kw]);
  assert.deepEqual(missing, [], `keywordy bez etykiety badge (kafel pokaże surowy slug): ${missing.join(', ')}`);
});

test('A2a-printed (strażnik): każdy wydrukowany keyword karty (c.keywords) ma etykietę w KEYWORD_LABELS', () => {
  const printed = new Set();
  for (const c of REGISTRY.all()) {
    for (const kw of c.keywords ?? []) printed.add(kw);
  }
  const missing = [...printed].sort().filter((kw) => !KEYWORD_LABELS[kw]);
  assert.deepEqual(missing, [], `wydrukowane keywordy bez KEYWORD_LABELS (keywordLine pokaże surowy slug): ${missing.join(', ')}`);
});

test('A2b (strażnik): każdy grantowalny keyword katalogu ma etykietę logu (KEYWORD_EVENT_LABELS)', () => {
  const missing = grantableKeywords().filter((kw) => !KEYWORD_EVENT_LABELS[kw]);
  assert.deepEqual(missing, [], `keywordy bez etykiety logu („zyskuje: surowy_slug”): ${missing.join(', ')}`);
});

test('A2c: keyword nadany CZAREM widoczny jako grantedKeywords w widoku (badge, M175/A3)', () => {
  const state = game('p1');
  putCard(state, 'bear-spell', 'awaken-the-bear', 'p1', 'hand');
  putCard(state, 'me', 'highland-game', 'p1');
  addMana(state, 'p1', 3, { colors: ['G'] });
  const cast = playerView(state, 'p1').legalCommands
    .find((c) => c.type === 'cast_spell' && c.objectId === 'bear-spell' && c.targets?.[0] === 'me');
  assert.ok(cast, 'oferta rzutu');
  assert.ok(execute(state, cast).ok);
  for (let i = 0; i < 8 && state.zones.stack.length > 0; i += 1) {
    execute(state, { type: 'pass_priority', playerId: state.turn.priorityPlayerId });
  }
  const entry = playerView(state, 'p2').zones.battlefield.find((o) => o.id === 'me');
  assert.ok(entry.grantedKeywords?.includes('trample'), `trample z czaru jako badge: ${JSON.stringify(entry.grantedKeywords)}`);
  assert.ok(KEYWORD_LABELS.trample, 'etykieta badge istnieje');
});

// ---- B: aktywowane bez {T} — klasyfikacja i brak dubli na stosie --------------

test('B1 (strażnik): każdy efekt zdolności aktywowanej bez {T} sklasyfikowany (idempotentny/kumulujący)', () => {
  const missing = new Map();
  for (const c of REGISTRY.all()) {
    if (c.support?.status !== 'supported') continue;
    for (const ab of c.abilities ?? []) {
      if (ab?.type !== 'activated') continue;
      if (ab.cost?.tap || ab.cost?.tapHost) continue; // z {T} zdolność sama się wyłącza
      const effects = Array.isArray(ab.effect) ? ab.effect : (ab.effect ? [ab.effect] : []);
      for (const e of effects) {
        if (!e?.type) continue;
        if (IDEMPOTENT_EOT_EFFECTS.has(e.type) || STACKING_ACTIVATED_EFFECTS.has(e.type)) continue;
        if (!missing.has(e.type)) missing.set(e.type, []);
        missing.get(e.type).push(c.id);
      }
    }
  }
  const rows = [...missing.entries()].map(([type, ids]) => `${type} (${ids.join(', ')})`);
  assert.deepEqual(rows, [],
    'typy efektów bez klasyfikacji dubli na stosie (dopisz do IDEMPOTENT_EOT_EFFECTS albo STACKING_ACTIVATED_EFFECTS w heuristic-bocie):\n' + rows.join('\n'));
});

test('B2: bot nie dubluje IDEMPOTENTNEJ aktywacji na stosie (Coralhelm Guide — cant_be_blocked)', () => {
  const state = game('p2');
  putCard(state, 'guide', 'coralhelm-guide', 'p2', 'battlefield');
  sick(state, 'guide', false);
  putCard(state, 'runner', 'highland-game', 'p2');
  sick(state, 'runner', false);
  putCard(state, 'blocker', 'segmented-krotiq', 'p1');
  addMana(state, 'p2', 10, { colors: ['U'] });
  state.turn = { ...state.turn, phase: 'combat', step: 'declare_attackers' };
  assert.ok(execute(state, { type: 'declare_attackers', playerId: 'p2', attackerIds: ['runner'] }).ok);
  state.turn.priorityPlayerId = 'p2';
  // Pierwsza aktywacja: nie do zablokowania na atakującym — legalna i sensowna.
  const first = playerView(state, 'p2').legalCommands
    .find((c) => c.type === 'activate_ability' && c.objectId === 'guide' && c.targets?.[0] === 'runner');
  assert.ok(first, 'oferta aktywacji');
  assert.ok(execute(state, first).ok);
  state.turn.priorityPlayerId = 'p2';
  const view = playerView(state, 'p2');
  const again = view.legalCommands
    .find((c) => c.type === 'activate_ability' && c.objectId === 'guide' && c.targets?.[0] === 'runner');
  if (again) {
    const chosen = createHeuristicBot({ seed: 1 }).chooseCommand(view);
    assert.ok(!(chosen.type === 'activate_ability' && chosen.objectId === 'guide' && chosen.targets?.[0] === 'runner'),
      `identyczna aktywacja wisi na stosie — dubel to strata many (wybrał: ${JSON.stringify(chosen)})`);
  }
});

// ---- E: pozytywne efekty tylko w sojuszników, negatywne tylko we wrogów -------

test('E1: bot NIE pompuje stwora PRZECIWNIKA (klamra friendlyMisaimPenalty)', () => {
  const state = game('p2');
  putCard(state, 'ts', 'titans-strength', 'p2', 'hand');
  putCard(state, 'foe', 'segmented-krotiq', 'p1'); // jedyny legalny cel = wróg
  addMana(state, 'p2', 1, { colors: ['R'] });
  state.turn = { ...state.turn, phase: 'combat', step: 'declare_blockers' };
  const view = playerView(state, 'p2');
  const badCast = view.legalCommands.find((c) => c.type === 'cast_spell' && c.objectId === 'ts' && c.targets?.[0] === 'foe');
  assert.ok(badCast, 'oferta na wroga istnieje (MTG-legalna)');
  const chosen = createHeuristicBot({ seed: 1 }).chooseCommand(view);
  assert.ok(!(chosen.type === 'cast_spell' && chosen.objectId === 'ts'),
    `pump we wroga = wzmacnianie przeciwnika (wybrał: ${JSON.stringify(chosen)})`);
});

test('E2: bot NIE niszczy WŁASNEGO stwora (selfHarmPenalty — regresja centralnej klamry)', () => {
  const state = game('p2');
  putCard(state, 'spin', 'spin-out', 'p2', 'hand');
  putCard(state, 'mine', 'segmented-krotiq', 'p2'); // jedyny legalny cel = własny
  addMana(state, 'p2', 3, { colors: ['B'] });
  const view = playerView(state, 'p2');
  const badCast = view.legalCommands.find((c) => c.type === 'cast_spell' && c.objectId === 'spin' && c.targets?.[0] === 'mine');
  assert.ok(badCast, 'oferta na własnego istnieje (MTG-legalna)');
  const chosen = createHeuristicBot({ seed: 1 }).chooseCommand(view);
  assert.ok(!(chosen.type === 'cast_spell' && chosen.objectId === 'spin'),
    `removal we własnego stwora (wybrał: ${JSON.stringify(chosen)})`);
});

// ---- E3/E4 (Batch 51): wspólny mianownik efektów „pump" --------------------
//
// Zlecenie właściciela do Batcha 51: „wspólny mianownik (pump/buff/potem), a
// nie if po nazwie typu". W Batchu 51 `buff_creature_until_end_of_turn`
// (Savage Surge: „+2/+2 do końca tury") trafił do `FRIENDLY_TARGET_EFFECTS`
// po NAZWIE TYPU — a ten sam typ niesie debuff Downwind Ambushera
// („-1/-1 until end of turn" na stwora przeciwnika). Efekt: bot dostawał karę
// „wzmacniasz przeciwnika" za osłabienie go, czyli porzucał własną kartę
// (klasa M202/G, tylko na innym typie efektu).

test('E3: debuff „-1/-1 do końca tury" NIE jest efektem przyjaznym (wspólny mianownik po znaku, nie po typie)', () => {
  // Downwind Ambusher: „Target creature an opponent controls gets -1/-1".
  assert.equal(isNegativePump({ type: 'buff_creature_until_end_of_turn', power: -1, toughness: -1 }), true,
    'debuff na obcym typie efektu musi być rozpoznany jako WROGI (inaczej klamra M179/E karze bota za osłabienie wroga)');
  // Savage Surge: „+2/+2 until end of turn".
  assert.equal(isNegativePump({ type: 'buff_creature_until_end_of_turn', power: 2, toughness: 2 }), false,
    'dodatni pump to efekt przyjazny');
  assert.equal(isNegativePump({ type: 'pump', power: 2, toughness: 1 }), false, 'klasyczny pump bez zmian');
  assert.equal(isNegativePump({ type: 'damage', amount: 3 }), false, 'efekt nie-pump nie jest „negative pumpem"');
});

test('E4: `temporaryPumpOf` jest wspólnym mianownikiem (tabela typów + jedna funkcja)', () => {
  // Każdy typ o kształcie „nadaj P/T do końca tury" jest rozpoznawany — nowy
  // typ efektu dostaje wycenę przez jeden wpis w tabeli (L28), nie przez
  // dopisek do trzech miejsc.
  for (const type of TEMPORARY_PUMP_EFFECTS.keys()) {
    assert.ok(temporaryPumpOf({ type }, null), `typ ${type} ma kształt pumpa`);
  }
  assert.deepEqual(
    temporaryPumpOf({ type: 'buff_creature_until_end_of_turn', power: 2, toughness: 2 }, null),
    { power: 2, toughness: 2 },
    'P/T z deskryptora',
  );
  assert.equal(temporaryPumpOf({ type: 'damage', amount: 3 }, null), null, 'obrażenia nie mają kształtu pumpa');
  assert.equal(temporaryPumpOf({ type: 'destroy_permanent' }, null), null);
});

test('E5: bot RZUCA Savage Surge (+2/+2 do końca tury) na własnego atakującego w oknie bloków', () => {
  // Batch 51: bez wyceny „wspólnego mianownika" czar dostawał gołe
  // `score = 2` i bot nie odróżniał go od karty bezużytecznej (klasa M96).
  const state = game('p1');
  putCard(state, 'atk', 'hill-giant', 'p1', 'battlefield', { summoningSickness: false });
  putCard(state, 'foe', 'segmented-krotiq', 'p2');
  putCard(state, 'surge', 'savage-surge', 'p1', 'hand');
  addMana(state, 'p1', 4, { colors: ['G'] });
  state.turn = jumpToStep(state.turn, 'declare_attackers', 'p1');
  const attack = playerView(state, 'p1').legalCommands
    .find((c) => c.type === 'declare_attackers' && (c.attackerIds ?? []).includes('atk'));
  assert.ok(attack, 'atak legalny');
  assert.ok(execute(state, attack).ok);
  state.turn = jumpToStep(state.turn, 'declare_blockers', 'p1');
  state.turn.priorityPlayerId = 'p1';
  // Sam skok kroku nie deklaruje blokera. Giant 3/3 przed buffem nie zabija
  // Krotiqa 6/5, po +2/+2 zadaje mu śmiertelne 5.
  state.combat.blockers = new Map([['atk', ['foe']]]);
  state.combat.blockedAttackers = new Set(['atk']);
  const view = playerView(state, 'p1');
  const chosen = createHeuristicBot({ seed: 3 }).chooseCommand(view);
  assert.equal(chosen.type, 'cast_spell', `bot powinien rzucić Savage Surge (wybrał: ${JSON.stringify(chosen)})`);
  assert.deepEqual(chosen.targets, ['atk'], 'pump idzie we własnego atakującego, nie we wroga');
});

test('E6 (anty-over-fix): Savage Surge NIE jest rzucany poza oknem walki (efekt wygasa w cleanup)', () => {
  const state = game('p1');
  putCard(state, 'atk', 'hill-giant', 'p1', 'battlefield', { summoningSickness: false });
  putCard(state, 'surge', 'savage-surge', 'p1', 'hand');
  addMana(state, 'p1', 4, { colors: ['G'] });
  const view = playerView(state, 'p1');
  const chosen = createHeuristicBot({ seed: 3 }).chooseCommand(view);
  assert.ok(!(chosen.type === 'cast_spell' && chosen.objectId === 'surge'),
    `pump „do końca tury" w Głównej 1 to wyrzucanie many (wybrał: ${JSON.stringify(chosen)})`);
});

// ---- Z1 (M180, regresja M179/D): własna mana źródła nie płaci jego zdolności ----

test('Z1: Seer\'s Lantern — „{2},{T}: Scry” nie liczy WŁASNEJ many latarni (L48)', () => {
  const state = game('p1');
  putCard(state, 'lantern', 'seers-lantern', 'p1');
  putCard(state, 'island', 'basic-island', 'p1');
  putCard(state, 'lib', 'basic-forest', 'p1', 'library'); // scry ma na co patrzeć
  // 1 land + latarnia = producibleMana 2, ale po tapnięciu latarni KOSZTEM
  // została 1 mana — oferta scry ({2},{T}) byłaby kłamstwem.
  const offers1 = playerView(state, 'p1').legalCommands
    .filter((c) => c.type === 'activate_ability' && c.objectId === 'lantern' && c.abilityIndex === 1);
  assert.equal(offers1.length, 0, 'bez 2 ZEWNĘTRZNYCH man brak oferty scry');
  // Z drugim landem oferta wraca i PŁATNOŚĆ przechodzi (oferta = płatność).
  putCard(state, 'island2', 'basic-island', 'p1');
  const offer = playerView(state, 'p1').legalCommands
    .find((c) => c.type === 'activate_ability' && c.objectId === 'lantern' && c.abilityIndex === 1);
  assert.ok(offer, 'oferta scry z 2 landami');
  assert.ok(execute(state, offer).ok, 'płatność przechodzi (bez własnej many latarni)');
});
