// PMSSB-36 (2026-10-02b) — mechaniki kart batcha 62 pod kątem pętli PMSSB:
// exploit z zasobami (Vulturous Aven), cel własny ETB (Jade Bearer) i wypłata
// liczników na polu (Tackle Artist, Oreplate Pangolin). Plan:
// `docs/plans/PLAN_2026-10-02b-pmssb36-nowe-karty.md`. Wartości „PRZED” to
// pomiar sondą na HEAD `fdc6559` (te same sceny).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { traceOptions } from './helpers/trace-options.js';

const registry = createCardRegistry();

function put(state, id, cardId, playerId = 'p1', zone = 'hand', patch = {}) {
  const def = registry.get(cardId);
  assert.ok(def, `${cardId} w rejestrze`);
  addObject(state, {
    id, instanceId: `i-${id}`, cardId, controllerId: playerId, ownerId: playerId,
    zone, ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords,
  });
  if (Object.keys(patch).length) state.objects.set(id, Object.freeze({ ...state.objects.get(id), ...patch }));
}

function game(lib = 30) {
  const s = createGameState({ seed: 36, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  for (const p of ['p1', 'p2']) for (let i = 0; i < lib; i += 1) put(s, `lib-${p}-${i}`, 'basic-swamp', p, 'library');
  return s;
}

const READY = { summoningSick: false };
const lands = (s, n, kind) => { for (let i = 0; i < n; i += 1) put(s, `L${i}`, kind, 'p1', 'battlefield', { tapped: false }); };

/** Oferty bota: mapa etykieta → wynik + wybrana komenda. */
function oferta(s, params) {
  const bot = createHeuristicBot({ seed: 2026, params });
  const cmd = bot.chooseCommand(playerView(s, 'p1'), {});
  const opcje = new Map();
  for (const o of traceOptions(bot.trace().at(-1)) ?? []) opcje.set(o.cmd, o.score);
  return { cmd, opcje };
}
const wynik = (s, prefix, params) => {
  const hits = [...oferta(s, params).opcje].filter(([k]) => k.startsWith(prefix));
  assert.equal(hits.length, 1, `jedna oferta „${prefix}”, są: ${[...oferta(s, params).opcje.keys()].join(' | ')}`);
  return hits[0][1];
};

// ---- A. Vulturous Aven ----
// Wycenę „zysk − cena zdrowej ofiary” uchyliła decyzja właściciela z 2026-12-23:
// ofiarą może być tylko stwór stracony, a życie < 10 i mała biblioteka blokują
// exploit. Strażnik nowej zasady: `test/audyt-exploit-vulturous-aven.test.js`.

// ---- B. Jade Bearer: cel ETB po stronie własnej ----

test('PMSSB36-B1: Jade Bearer — licznik ma wartość tylko, gdy jest INNY Merfolk (PRZED: 63,901 w obu; wróg → +5,4 bez celu)', () => {
  const rzut = (mine, foes = 0) => {
    const s = game();
    lands(s, 1, 'basic-forest');
    put(s, 'jb', 'jade-bearer');
    mine.forEach((c, i) => put(s, `m${i}`, c, 'p1', 'battlefield', READY));
    for (let i = 0; i < foes; i += 1) put(s, `f${i}`, 'hill-giant', 'p2', 'battlefield', READY);
    return wynik(s, 'cast_permanent(jb)');
  };
  const bezMerfolka = rzut(['hill-giant']);
  const zMerfolkiem = rzut(['maritime-guard']);
  assert.ok(Math.abs((zMerfolkiem - bezMerfolka) - 5.4) < 1e-6, `+6 × 0,9 za licznik (${zMerfolkiem} − ${bezMerfolka})`);
  assert.equal(rzut(['hill-giant'], 1), bezMerfolka, 'wróg na stole nie tworzy wartości, której nie ma cel (PRZED: foes>0 → +5,4)');
  assert.ok(Math.abs(rzut(['coralhelm-guide'], 1) - zMerfolkiem) < 1e-6, 'każdy inny Merfolk jest celem (podtyp z deskryptora)');
});

// ---- C. Wypłata liczników na polu ----

test('PMSSB36-C1: Tackle Artist na polu — rzut instanta/sorcery dostaje wartość licznika (PRZED: 0; Shock wypadał gorzej)', () => {
  const shock = (params, artist = true, spell = 'shock', landsN = 5) => {
    const s = game();
    lands(s, landsN, 'basic-mountain');
    put(s, 'h0', spell);
    if (artist) put(s, 'art', 'tackle-artist', 'p1', 'battlefield', READY);
    put(s, 'b', 'maritime-guard', 'p2', 'battlefield', { ...READY, power: 2, toughness: 2 });
    return wynik(s, 'cast_spell(h0->p2)', params);
  };
  const z = shock();
  const bez0 = shock({ boardPayoffWeight: 0 });
  assert.ok(z > bez0, `Opus: +${(z - bez0).toFixed(2)} za licznik`);
  // M (2026-10-09): Shock czysto-ofensywny (isDamageOnly) — start −1 zamiast
  // bazy 50; wartość twarzy 10 bez zmian → 9. Różnice między wariantami
  // (boardPayoffWeight) bez zmian — pinuje je osobny assert.
  // D etap 8 (K4a): Shock w twarz przy zdrowym wrogu dostaje karę trzymania
  // −120, więc dawne 9 to dziś −111; różnica z Artystą (powyżej) bez zmian.
  assert.equal(shock(undefined, false), -111, 'bez Artysty — dawne 9 minus kara trzymania twarzy D');
  assert.equal(bez0, -111, 'pokrętło 0 = ten sam wynik');
  // gałąź „pięć lub więcej many” = DWA liczniki (Rage of Purphoros {4}{R}, cel: stwór wroga)
  const duzy = (params) => {
    const s = game();
    lands(s, 5, 'basic-mountain');
    put(s, 'h0', 'rage-of-purphoros');
    put(s, 'art', 'tackle-artist', 'p1', 'battlefield', READY);
    put(s, 'b', 'maritime-guard', 'p2', 'battlefield', { ...READY, power: 2, toughness: 2 });
    return wynik(s, 'cast_spell(h0->b)', params);
  };
  const dwaLiczniki = duzy() - duzy({ boardPayoffWeight: 0 });
  // drugi licznik = + counterAmountWeight (4) × boardPayoffWeight (0,5) = +2
  assert.ok(Math.abs(dwaLiczniki - (z - bez0) - 2) < 1e-6, `5+ many → dwa liczniki (${dwaLiczniki.toFixed(2)} vs ${(z - bez0).toFixed(2)})`);
});

test('PMSSB36-C2: Oreplate Pangolin — rzut artefaktu płaci licznikiem tylko, gdy zostaje {1} na dopłatę', () => {
  const rzut = (landsN, params) => {
    const s = game();
    lands(s, landsN, 'basic-mountain');
    put(s, 'pg', 'oreplate-pangolin', 'p1', 'battlefield', READY);
    put(s, 'h0', 'angels-feather');
    return wynik(s, 'cast_permanent(h0)', params);
  };
  const zapas = rzut(3);
  const bezZapasu = rzut(2);
  assert.ok(zapas > rzut(3, { boardPayoffWeight: 0 }), 'jest {1} zapasu → licznik wart rzutu');
  assert.equal(bezZapasu, rzut(2, { boardPayoffWeight: 0 }), 'bez zapasu mana na dopłatę nie istnieje → 0');
});
