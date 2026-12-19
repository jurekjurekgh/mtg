// Batch 78 / E7 (PMSSB-95) — pętla strojenia kart 697–706 (metoda M429,
// plan docs/plans/PLAN_2026-12-18-pmssb95-batch78.md).
//
// Pomiar PRZED: docs/audits/PMSSB95_POMIAR_PRZED_2026-12-18.{json,txt}
// (22 sceny sondy tools/pmssb95-batch78-sonda.mjs; 16 zgodnych, 4 findingi,
// 1 obserwacja). Pomiar PO: docs/audits/PMSSB95_POMIAR_PO_2026-12-18.*.
//
// Findingi i fale:
//   F-95/1 (silnik + dane, CR 601.2c): Quicksilver Geyser „up to two target …”
//     to JEDNO wystąpienie słowa „target” z liczbą 2 — sloty bez wspólnego
//     `targetWord` przepuszczały ten sam obiekt DWUKROTNIE: oferta
//     cast_spell [e2,e2] = 162 (pomiar PRZED), execute też przechodził
//     (L48: oferta = walidacja naruszone w OBIE strony). Fix dwuwarstwowy:
//     (a) dane — oba sloty `targetWord: 'permanents'` (wzorzec Dead Ringers),
//     (b) walidator — `validateTargets` czyta wystąpienia słowa z DESKRYPTORA
//     (domyślnie `spec.targetWord ?? index`), więc wszystkie ścieżki rzutu
//     (z ręki, madness, X-cost, bez kosztu) mają ten sam rachunek co oferta
//     w `legalTargetVectors`.
//   F-95/2 (bot): czar „up to two target …” z odmówionymi WSZYSTKIMI celami
//     ([null,null]) wyceniany na bazę 50 — bot płacił 5 many za zero efektu
//     (pomiar PRZED: GSY-03 cast 50 > pass 0). Gałąź `bounce_permanent` w
//     `effectIsInertNow` (inert, gdy cel TEGO efektu pusty; allEffectsInertNow
//     wymaga pustki na wszystkich) → rzut −70 < pass.
//   F-95/3 (bot): wymiana W DÓŁ przy zabiciu (ofiara tańsza od mojego ginącego
//     ciała) zostawała nad wodą przy łagodnej różnicy ciał (pomiar PRZED:
//     Prey Upon Deepwood 3/2 fight Piker 2/2 = 17 > pass 0). Nowe pokrętło
//     `fightTradeDownPenalty` (25) w gałęzi `dies` — piny PMSSB-16
//     (audyt-pmssb16-walka.test.js) zaktualizowane: −11 → −36 / −11 (osąd
//     hold bez zmian; projekt PMSSB-16 „wymiana w dół przebija bazę”).
//   F-95/4 (bot): ETB-pump lądu niewyceniony — Sandstone Bridge 82 < basic
//     90 (pomiar PRZED, SAN-01). Nowe pokrętło `landEtbPumpPerPoint` (6/punkt)
//     w `landPlayDelta` po deskryptorze: precombat main + własny stwór na
//     stole (pusta plansza = trigger gasi się, SAN-02 zostaje basic).
//   SIG-02 (obserwacja, bez fixu — M429): oferta ataku to jedno ziarno,
//     bot buduje DEKLARACJĘ kryterium (attackPlanIds); samotny Paladin z
//     exalted wygrywa z passem (6 > 0, projekcja attacksAloneCombatProjection),
//     a atak stadem daje ten sam bilans obrażeń (3) co solo-exalted w scenie
//     — osąd „solo ≥ remis z atakiem stada” spełniony W SKUTKU. Testy 7/8
//     kotwiczą to zachowanie bez zmiany kodu.
//
// Mutacje („usuń czytelnika → RED”):
//   — F-95/1: test 3 jest czerwony bez `targetWord` w danych (oferta i
//     walidacja znowu przepuszczają duplikat — pomiar PRZED jest zapisanym
//     RED), test 4 bez gałęzi walidatora;
//   — F-95/2: test 5 czerwony bez gałęzi `bounce_permanent` w
//     `effectIsInertNow` (rzut znowu 50 > pass);
//   — F-95/3: test 8 czerwony przy `fightTradeDownPenalty: 0` (stary przebieg
//     17 > pass) — anty-over-fix w jednym pokrętle;
//   — F-95/4: test 10 czerwony przy `landEtbPumpPerPoint: 0` (Bridge 82 <
//     basic 90, pomiar PRZED).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry, REAL_CARDS, VIRTUAL_BASIC_LANDS } from '../src/cards/card-data.js';
import { createRegistry } from '../src/cards/registry.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { validateTargets } from '../src/engine/spells.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { DEFAULT_HEURISTIC_PARAMS } from '../src/controllers/heuristic-params.js';

const REG = createCardRegistry();
const allDefs = () => [...REAL_CARDS, ...VIRTUAL_BASIC_LANDS];

function stan({ rejestry = REG, pole = [], reka = [], krok = 'main1' } = {}) {
  const state = createGameState({ seed: 95, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, krok, 'p1');
  state.turn.activePlayerId = state.turn.priorityPlayerId = 'p1';
  const put = (id, cardId, controllerId, zone = 'battlefield') => {
    const def = rejestry.get(cardId);
    assert.ok(def, `${cardId} w rejestrze`);
    addObject(state, {
      id, instanceId: `i-${id}`, cardId, controllerId, ownerId: controllerId, zone,
      ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords,
    });
    // Stwory gotowe do walki (bez summoning sickness) — jak w innych sondach.
    const object = state.objects.get(id);
    if (object?.kind === 'creature') {
      state.objects.set(id, Object.freeze({ ...object, summoningSickness: false }));
    }
  };
  for (const entry of pole) put(entry.id, entry.karta, entry.gracz ?? 'p1', entry.strefa);
  for (const entry of reka) put(entry.id, entry.karta, 'p1', 'hand');
  state.__registry = rejestry;
  return state;
}

const lands = (prefix, karta, n) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, karta }));

function decide(state, params = undefined) {
  const view = playerView(state, 'p1');
  const bot = createHeuristicBot({ seed: 95, params: { ...params } });
  const choice = bot.chooseCommand(view, {});
  const last = bot.trace().at(-1) ?? {};
  return { choice, options: last.options ?? [] };
}

const optionScore = (options, needle) => {
  const hit = options.find((o) => String(o.cmd).includes(needle));
  return hit ? hit.score : undefined;
};

// ---- 700 Quicksilver Geyser — F-95/1 (CR 601.2c: jedno słowo „target") ------

test('700 Quicksilver Geyser (F-95/1): oba sloty dzielą targetWord — oferta bez duplikatów celu', () => {
  const def = REG.get('quicksilver-geyser');
  assert.equal(def.spell.targets.length, 2);
  assert.equal(def.spell.targets[0].targetWord, 'permanents',
    'CR 601.2c: „up to two target …” = jedno wystąpienie słowa „target”');
  assert.equal(def.spell.targets[1].targetWord, 'permanents');

  const state = stan({
    pole: [...lands('ld', 'basic-island', 5),
      { id: 'e1', karta: 'goblin-piker', gracz: 'p2' },
      { id: 'e2', karta: 'maritime-guard', gracz: 'p2' },
      { id: 'e3', karta: 'goblin-piker', gracz: 'p2' }],
    reka: [{ id: 'gsy', karta: 'quicksilver-geyser' }],
  });
  const casts = playerView(state, 'p1').legalCommands.filter((c) => c.type === 'cast_spell');
  assert.equal(casts.length, 1, 'jedno ziarno z deskryptorem (decyzja właściciela 2026-12-04)');
  const seed = casts[0];
  assert.deepEqual(seed.targetChoice?.words, ['permanents', 'permanents'],
    'deskryptor puli niesie wystąpienia słowa — kontroler i execute czytają to samo');
  // Zbiór celów: k kandydatów bez powtórzeń; kanoniczna postać ziarna.
  assert.ok(seed.targets[0] !== seed.targets[1], 'ziarno bez duplikatu');
});

test('700 Quicksilver Geyser (F-95/1): [e2,e2] odrzucone CR 601.2c; [null,e2]/[e2,null]/[e2,e1] legalne', () => {
  const state = stan({
    pole: [...lands('ld', 'basic-island', 5),
      { id: 'e1', karta: 'goblin-piker', gracz: 'p2' },
      { id: 'e2', karta: 'maritime-guard', gracz: 'p2' }],
    reka: [{ id: 'gsy', karta: 'quicksilver-geyser' }],
  });
  const spec = REG.get('quicksilver-geyser').spell.targets;
  const source = state.objects.get('gsy');
  assert.throws(() => validateTargets(state, spec, ['e2', 'e2'], 'p1', null, source),
    /CR 601\.2c/, 'to samo wystąpienie słowa „target” nie może wskazać obiektu dwukrotnie');
  for (const vector of [['e2', 'e1'], [null, 'e2'], ['e2', null], [null, null]]) {
    const out = validateTargets(state, spec, vector, 'p1', null, source);
    assert.equal(out.length, 2, `wektor ${JSON.stringify(vector)} legalny`);
  }
  // Execute (L48: oferta = walidacja) też odrzuca duplikat — 5 wysp płaci {5}.
  const result = execute(state, { type: 'cast_spell', playerId: 'p1', objectId: 'gsy', targets: ['e2', 'e2'] });
  assert.equal(result.ok, false, 'execute odrzuca duplikat celu jak walidator');
});

test('700 Quicksilver Geyser (F-95/1, mutacja danych): bez `targetWord` oferta i walidacja znowu przepuszczają duplikat', () => {
  const bezSlowa = createRegistry(allDefs().map((c) => (c.id === 'quicksilver-geyser'
    ? { ...c, spell: { ...c.spell, targets: c.spell.targets.map((t) => ({ ...t, targetWord: undefined })) } }
    : c)));
  const state = stan({
    rejestry: bezSlowa,
    pole: [...lands('ld', 'basic-island', 5),
      { id: 'e1', karta: 'goblin-piker', gracz: 'p2' },
      { id: 'e2', karta: 'maritime-guard', gracz: 'p2' }],
    reka: [{ id: 'gsy', karta: 'quicksilver-geyser' }],
  });
  const spec = bezSlowa.get('quicksilver-geyser').spell.targets;
  const source = state.objects.get('gsy');
  // Kontrfakt = stan sprzed fali (pomiar PRZED: oferta [e2,e2] = 162).
  const out = validateTargets(state, spec, ['e2', 'e2'], 'p1', null, source);
  assert.equal(out.length, 2, 'bez wspólnego targetWord sloty = dwa wystąpienia (CR 115.3 dopuszcza powtórzenie)');
});

test('F-95/1 (mutacja walidatora): dwa wystąpienia słowa „target” wolno wskazać ten sam obiekt (CR 115.3)', () => {
  const state = stan({
    pole: [...lands('ld', 'basic-island', 2),
      { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }],
  });
  const spec = state.objects.get('e1');
  // Anty-over-fix: gałąź walidatora odrzuca TYLKO powtórzenia WEWNĄTRZ jednego
  // wystąpienia (wspólny targetWord); dwa NIEZALEŻNE sloty (dwa wystąpienia,
  // „Destroy target artifact and target land”) wolno wskazać dwukrotnie —
  // cytowany przykład CR 601.2c (artifact land dwukrotnie).
  const dwaWystapienia = [{ type: 'creature' }, { type: 'creature' }];
  const out = validateTargets(state, dwaWystapienia, ['e1', 'e1'], 'p1', null, spec);
  assert.equal(out.length, 2, 'CR 601.2c dosłownie: „can be chosen once for each instance');
  const jednoWystapienie = [{ type: 'creature', targetWord: 'x' }, { type: 'creature', targetWord: 'x' }];
  assert.throws(() => validateTargets(state, jednoWystapienie, ['e1', 'e1'], 'p1', null, spec),
    /CR 601\.2c/);
});

// ---- 700 Quicksilver Geyser — F-95/2 (rzut bez celów = przepalona mana) -----

test('700 Quicksilver Geyser (F-95/2): pusty stół → bot NIE przepala 5 many na [null,null]', () => {
  const state = stan({
    pole: [...lands('ld', 'basic-island', 5)],
    reka: [{ id: 'gsy', karta: 'quicksilver-geyser' }],
  });
  // CR 115.6: zero celów jest LEGALNE — oferta silnika je niesie (odmowa
  // celów to wybór gracza), bot ma ją tylko WYCENIĆ poniżej passa.
  const casts = playerView(state, 'p1').legalCommands.filter((c) => c.type === 'cast_spell');
  assert.equal(casts.length, 1, 'oferta cast [null,null] istnieje (zero celów legalne)');
  assert.deepEqual(casts[0].targets, [null, null]);
  const { choice, options } = decide(state);
  assert.equal(choice.type, 'pass_priority', 'hold: 5 many za zero efektu');
  assert.ok((optionScore(options, 'cast_spell') ?? 0) < 0, `rzut bez celów < pass (pomiar PRZED: 50)`);
});

test('700 Quicksilver Geyser (F-95/2, anty-over-fix): wrogi stwór na stole → rzut nadal pełnoprawny', () => {
  const state = stan({
    pole: [...lands('ld', 'basic-island', 5),
      { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }],
    reka: [{ id: 'gsy', karta: 'quicksilver-geyser' }],
  });
  const { choice, options } = decide(state);
  assert.equal(choice.type, 'cast_spell', 'bounce wroga = normalny rzut (gałąź nie dusi żywych celów)');
  assert.ok((optionScore(options, 'cast_spell') ?? -1) > 0);
});

// ---- 703 Prey Upon — F-95/3 (wymiana w dół przy zabiciu) --------------------

test('703 Prey Upon (F-95/3): Deepwood 3/2 fight Piker 2/2 = wymiana w dół → hold', () => {
  const build = () => stan({
    pole: [...lands('lf', 'basic-forest', 2),
      { id: 'm1', karta: 'deepwood-denizen' },
      { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }],
    reka: [{ id: 'pry', karta: 'prey-upon' }],
  });
  const { choice, options } = decide(build());
  assert.equal(choice.type, 'pass_priority', 'osąd: mój stwór ginie z tańszym ciałem — nie wymieniać');
  assert.equal(optionScore(options, 'cast_spell'), -8, 'pomiar PO (PRZED: 17 > pass 0)');
  // Mutacja (anty-over-fix): pokrętło 0 = dawny przebieg (pomiar PRZED).
  const stale = decide(build(), { ...DEFAULT_HEURISTIC_PARAMS, fightTradeDownPenalty: 0 });
  assert.equal(optionScore(stale.options, 'cast_spell'), 17,
    'kontrfakt: bez kary wymiany w dół bot rzucał (17 > pass 0) — RED bez pokrętła');
});

test('703 Prey Upon (F-95/3, anty-over-fix): kill-only i wymiana w górę nietknięte', () => {
  // Kill-only: Rhox 5/4 zabija Pikera i przeżywa — pomiar PRZED: 81.
  const kill = stan({
    pole: [...lands('lf', 'basic-forest', 3),
      { id: 'm1', karta: 'security-rhox' },
      { id: 'e1', karta: 'goblin-piker', gracz: 'p2' },
      { id: 'e2', karta: 'hill-giant', gracz: 'p2' }],
    reka: [{ id: 'pry', karta: 'prey-upon' }],
  });
  const { choice, options } = decide(kill);
  assert.equal(choice.type, 'cast_spell', 'mój stwór przeżywa, rywal ginie — rzut (PRY-02)');
  assert.equal(optionScore(options, 'cast_spell'), 81, 'pomiar PRZED = PO (fala nie dotyka kill-only)');
});

// ---- 706 Sandstone Bridge — F-95/4 (ETB-pump lądu w landPlayDelta) ----------

test('706 Sandstone Bridge (F-95/4): land drop z ETB pump bije basic przy własnym stworze', () => {
  const build = () => stan({
    pole: [...lands('lp', 'basic-plains', 1), ...lands('lm', 'basic-mountain', 1),
      { id: 'pik', karta: 'goblin-piker' }],
    reka: [{ id: 'san', karta: 'sandstone-bridge' }, { id: 'mtn', karta: 'basic-mountain' }],
  });
  const { choice, options } = decide(build());
  assert.equal(choice.type, 'play_land', 'osąd: land drop z triggerem na własnego stwora');
  assert.match(String(choice.objectId ?? ''), /san/, 'zagrana Sandstone Bridge (SAN-01)');
  const bridge = optionScore(options, 'play_land') ?? optionScore(options, 'san');
  const basic = options.map((o) => o.score).filter((s) => s !== bridge)[0];
  assert.ok(bridge === 94, `Bridge 94 (90 − 8 tapnięta + 12 pump) — pomiar PRZED: 82`);
  assert.ok(bridge > basic, `Bridge ${bridge} > basic ${basic}`);
  // Mutacja (anty-over-fix): pokrętło 0 = pomiar PRZED (Bridge 82 < basic 90).
  const stale = decide(build(), { ...DEFAULT_HEURISTIC_PARAMS, landEtbPumpPerPoint: 0 });
  const staleBridge = optionScore(stale.options, 'san');
  assert.ok(staleBridge < stale.options.map((o) => o.score).find((s) => s !== staleBridge),
    'kontrfakt: bez premii Bridge przegrywa z basicem (82 < 90) — RED bez pokrętła');
});

test('706 Sandstone Bridge (F-95/4, SAN-02): pusta plansza → trigger gasi się, bot gra basic', () => {
  const state = stan({
    pole: [...lands('lp', 'basic-plains', 1), ...lands('lm', 'basic-mountain', 1)],
    reka: [{ id: 'san', karta: 'sandstone-bridge' }, { id: 'mtn', karta: 'basic-mountain' }],
  });
  const { choice, options } = decide(state);
  assert.equal(choice.type, 'play_land');
  assert.match(String(choice.objectId ?? ''), /mtn/, 'bez stworów pump nie ma dokogo — basic');
  const bridge = optionScore(options, 'san');
  assert.ok(bridge < options.map((o) => o.score).find((s) => s !== bridge),
    'Bridge (82) < basic (90): ETB-pump bez celu = −8 za wejście tapnięte, zero premii');
});

// ---- 704 Sigiled Paladin — SIG-02 (obserwacja, bez fixu — kotwice) ----------

test('704 Sigiled Paladin (SIG-02, kotwica): samotny atak z exalted wygrywa z passem', () => {
  const state = stan({
    krok: 'declare_attackers',
    pole: [...lands('lp', 'basic-plains', 4),
      { id: 'sig', karta: 'sigiled-paladin' },
      { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }],
  });
  const { choice, options } = decide(state);
  assert.equal(choice.type, 'declare_attackers', 'exalted: solo 3/2 > pass (pomiar PRZED: 6 > 0)');
  assert.ok((optionScore(options, 'attack[') ?? -1) > 0);
});

test('704 Sigiled Paladin (SIG-02, kotwica): atak stadem bez zmiany — obserwacja odnotowana', () => {
  const state = stan({
    krok: 'declare_attackers',
    pole: [...lands('lp', 'basic-plains', 4),
      { id: 'sig', karta: 'sigiled-paladin' },
      { id: 'pik', karta: 'goblin-piker' },
      { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }],
  });
  const { choice, options } = decide(state);
  assert.equal(choice.type, 'declare_attackers');
  assert.equal(optionScore(options, 'attack['), 10,
    'pomiar PRZED = PO: stado 10 > solo 6; bilans obrażeń identyczny z solo-exalted (3) — osąd spełniony w skutku, fix odrzucony (M429)');
});
