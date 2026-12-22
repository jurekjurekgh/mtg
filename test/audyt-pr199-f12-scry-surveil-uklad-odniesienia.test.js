/**
 * F12 (pętla E3 po audycie PR #199; pre-existing od PMSSB-24/F1): premia za
 * kolejność kart na wierzchu była liczona względem kart ZATRZYMANYCH w danym
 * wariancie, a nie względem jednego wspólnego układu. Zostawienie zbędnego
 * lądu i przestawienie go w głąb dostawało więc premię, której nie dostawało
 * odłożenie go na spód albo do grobu.
 *
 * Pomiar PRZED (4 Lasy na stole, surveil 2): wierzch „Las, Hill Giant" → bot
 * zostawia Las; „Hill Giant, Las" → mieli Las. Te same karty, inna decyzja.
 * W Żywym Testerze: Taigam's Scheming trzy razy z rzędu „0 kart do grobu".
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, createGameState, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();
const RODZINY = [['pendingScry', 'bottomIds'], ['pendingSurveil', 'millIds']];

function scena(kind, wierzch, podSpodem = 30) {
  const s = createGameState({ seed: 3, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main2', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  const put = (id, cardId, zone) => {
    const def = REG.get(cardId);
    addObject(s, {
      id, instanceId: `i-${id}`, cardId, controllerId: 'p1', ownerId: 'p1', zone,
      ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords,
    });
  };
  for (let i = 0; i < 4; i += 1) put(`l${i}`, 'basic-forest', 'battlefield');
  wierzch.forEach((c, i) => put(`t${i}`, c, 'library'));
  for (let i = 0; i < podSpodem; i += 1) put(`b${i}`, 'hill-giant', 'library');
  s[kind] = { playerId: 'p1', objectIds: wierzch.map((_, i) => `t${i}`), sourceId: 'l0' };
  return playerView(s, 'p1');
}

const bot = () => createHeuristicBot({ seed: 5, randomness: 0, registry: REG });

/** Zwraca karty odłożone i zostawione przez bota — jako ID kart, nie obiektów. */
function decyzja(kind, pole, wierzch, podSpodem) {
  const cmd = bot().chooseCommand(scena(kind, wierzch, podSpodem));
  const nazwa = (id) => wierzch[Number(id.slice(1))];
  return { odlozone: (cmd[pole] ?? []).map(nazwa).sort(), zostawione: (cmd.topOrder ?? []).map(nazwa) };
}

for (const [kind, pole] of RODZINY) {
  test(`F12 ${kind}: zbędny ląd znika niezależnie od pozycji na wierzchu`, () => {
    const oczekiwane = { odlozone: ['basic-forest'], zostawione: ['hill-giant'] };
    assert.deepEqual(decyzja(kind, pole, ['hill-giant', 'basic-forest']), oczekiwane);
    assert.deepEqual(decyzja(kind, pole, ['basic-forest', 'hill-giant']), oczekiwane);
  });

  test(`F12 ${kind}: brakujący kolor pod zbędnymi lądami — zbędne odłożone, potrzebny na wierzchu`, () => {
    assert.deepEqual(decyzja(kind, pole, ['basic-forest', 'basic-forest', 'basic-forest', 'basic-plains']),
      { odlozone: ['basic-forest', 'basic-forest', 'basic-forest'], zostawione: ['basic-plains'] });
  });

  test(`F12 ${kind} (anty-over-fix): potrzebny ląd liczy się w układzie pierwotnym — „zostaw jak jest” = 20`, () => {
    const cmd = { type: kind === 'pendingScry' ? 'resolve_scry' : 'resolve_surveil', playerId: 'p1', [pole]: [], topOrder: ['t0', 't1'] };
    assert.equal(bot().scoreOf(scena(kind, ['basic-plains', 'hill-giant']), cmd), 20);
  });

  test(`F12 ${kind} (anty-over-fix): dobrych kart bot nie odkłada, tylko układa lepszą wyżej`, () => {
    assert.deepEqual(decyzja(kind, pole, ['fugitive-wizard', 'hill-giant']),
      { odlozone: [], zostawione: ['hill-giant', 'fugitive-wizard'] });
  });
}

test('F12 surveil (anty-over-fix): oglądane karty to cała biblioteka — zbędny ląd idzie na koniec, nie do grobu', () => {
  // Zmielony ląd nie ustąpiłby miejsca innej karcie, tylko przyspieszył pustą
  // bibliotekę (CR 704.5b) — sąsiedni pin: audyt-pmssb93-pozostale-kontrasty.
  const wierzch = ['basic-forest', 'basic-plains', 'hill-giant', 'fugitive-wizard', 'hill-giant'];
  const { odlozone, zostawione } = decyzja('pendingSurveil', 'millIds', wierzch, 0);
  assert.deepEqual(odlozone, []);
  assert.equal(zostawione.at(-1), 'basic-forest');
  assert.deepEqual(decyzja('pendingSurveil', 'millIds', wierzch, 30).odlozone, ['basic-forest'], 'kontrola: z biblioteką pod spodem mieli');
});
