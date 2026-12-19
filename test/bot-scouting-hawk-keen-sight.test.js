// E5 (audyt PR #195, docs/audits/AUDYT_PR195_2026-12-05c.md §7.2): Keen Sight
// (Scouting Hawk, CLB) — „When this creature enters, if an opponent controls
// more lands than you, search your library for a basic Plains card…".
// Wycena ETB (`etbEnterBonusValue`) liczyła nogę `search_library_to_battlefield`
// (+10) BEZ warunku triggera — pomiar instrumentacją: sub+10 w OBU stanach
// (z przewagą lądów wroga i bez). Fix: bramka na nodze triggera, lustro
// silnika (src/engine/triggers.js, CR 603.4), odczyt z widoku
// `landsControlledInView` (ten sam co silnik, L41; land-creature = land,
// CR 301.5c). Test 2 = strażnik katalogowy: każdy klucz warunku triggera ETB
// musi być w jawnym inwentarzu obsługi — nowy klucz bez bramki/świadomego
// skipu w wycenie to luka typu Scouting Hawk (czerwony test z instrukcją).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const registry = createCardRegistry();

function game(active = 'p1', step = 'main1') {
  const state = createGameState({ seed: 77, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, step, active);
  state.turn.activePlayerId = state.turn.priorityPlayerId = active;
  return state;
}

function put(s, id, cardId, zone = 'battlefield', player = 'p1', patch = {}) {
  const [e] = createCardDeck({ cardIds: [cardId], ownerId: player, registry });
  const { id: _i, instanceId: _n, cardId: _c, ownerId: _o, controllerId: _k, zone: _z, objectId: _b, ...rest } = e;
  addObject(s, { id, instanceId: `i-${id}`, cardId, ownerId: player, controllerId: player, zone, ...rest, ...patch });
  return s.objects.get(id);
}

// Scena: p1 ma 3 Plains, p2 ma `enemyLands` Islands, Scouting Hawk w ręce p1.
function hawkScene(enemyLands) {
  const s = game();
  for (let i = 0; i < 3; i++) put(s, `moj-lad-${i}`, 'basic-plains');
  for (let i = 0; i < enemyLands; i++) put(s, `wrog-lad-${i}`, 'basic-island', 'battlefield', 'p2');
  put(s, 'hawk', 'scouting-hawk', 'hand');
  return s;
}

function hawkCast(view) {
  const cmd = view.legalCommands.find(
    (c) => (c.type === 'cast_permanent' || c.type === 'cast_spell') && c.objectId === 'hawk',
  );
  assert.ok(cmd, 'rzut Scouting Hawka dostępny');
  return cmd;
}

test('Keen Sight: premia ETB tylko, gdy przeciwnik kontroluje więcej lądów (CR 603.4)', () => {
  const bot = createHeuristicBot({ seed: 90, randomness: 0, lookahead: 0, registry });
  const zPrzewaga = playerView(hawkScene(5), 'p1'); // wroga 5 > moich 3 → trigger wyzwoli się
  const rowno = playerView(hawkScene(3), 'p1'); // 3 = 3 → trigger NIE wyzwoli się
  const a = bot.scoreOf(zPrzewaga, hawkCast(zPrzewaga));
  const b = bot.scoreOf(rowno, hawkCast(rowno));
  // Premia nogi = searchToBattlefieldBase (10); wymóg > 4 odcina dudnienie
  // kosmetyczne, a jednocześnie wykrywa płaską wycenę bez warunku.
  assert.ok(a - b > 4, `premia ETB (+10) ma wchodzić tylko przy zachodzącym warunku: z przewagą ${a}, bez ${b}`);
});

test('strażnik katalogowy: każdy warunek triggera ETB ma jawną obsługę w wycenie', () => {
  // Inwentarz (audyt PR #195, E5) — klucz → sposób obsługi w wycenie:
  //  - GATED_IN_ETB_ENTER_BONUS: bramka `continue` w etbEnterBonusValue
  //    (lustro silnika, triggers.js) — wasKicked, wasOffspring,
  //    opponentControlsMoreLands (Scouting Hawk);
  //  - CONSCIOUSLY_UNSCORED: świadomy skip („zbyt sytuacyjne — bez zmian”),
  //    wartość 0 = brak fantomowej premii — delirium, descendedThisTurn,
  //    controlsCreatureWithCounter;
  //  - CAST_CONTEXT: wszystkie call sites etbEnterBonusValue oceniają
  //    hipotetyczny RZUT (cast_permanent, bounce/recast, saved-from-wipe),
  //    więc „if you cast it” zachodzi z definicji ocenianej akcji — ifCast;
  //  - LAND_PATH: lądy (mystic-sanctuary, idyllic-grange) są wyceniane
  //    ścieżką play_land (landAnaliza), nie etbEnterBonusValue — enteredUntapped.
  const ALLOWED = new Set([
    'wasKicked', 'wasOffspring', 'opponentControlsMoreLands', // bramki w etbEnterBonusValue
    'delirium', 'descendedThisTurn', 'controlsCreatureWithCounter', // świadomy skip
    'ifCast', // kontekst rzutu (wszystkie call sites oceniają cast)
    'enteredUntapped', // ścieżka lądów (landAnaliza), poza etbEnterBonusValue
  ]);
  const nieobsluzone = [];
  for (const def of registry.all()) {
    for (const ability of def.abilities ?? []) {
      if (ability?.type !== 'triggered' || ability.trigger?.event !== 'enter_battlefield') continue;
      for (const key of Object.keys(ability.trigger?.condition ?? {})) {
        if (!ALLOWED.has(key)) nieobsluzone.push(`${def.id}:${key}`);
      }
    }
  }
  assert.deepEqual(
    nieobsluzone.sort(),
    [],
    'Nowy warunek triggera ETB w katalogu: dodaj bramkę w etbEnterBonusValue '
      + '(lustro silnika — src/engine/triggers.js, CR 603.4) albo świadomy skip, '
      + 'i wpisz klucz do inwentarzu ALLOWED w tym teście. Bez tego wycena liczy '
      + 'nogę ETB bez warunku — luka typu Scouting Hawk (audyt PR #195, E5).',
  );
});
