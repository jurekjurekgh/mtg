// E7 (audyt PR #195, sesja 2026-12-05c — polowanie CR inną ścieżką: skan
// inwarantów warunków triggerów w kanałach botowych). Repro headless PRZED
// naprawą (L11): Delta Bloodflies (TDM) — „Whenever this creature attacks,
// if you control a creature with a counter on it, each opponent loses 1
// life" — wycena rzutu była IDENTYCZNA w obu stanach (68.1009 z licznikiem
// na polu i bez), bo `anticipatedAttacksValue` liczy nogę `lose_life`
// (+4 = 4×amount) bez warunku triggera. Silnik warunek sprawdza
// (triggers.js:191, CR 603.4 — dosłowny cytat w
// docs/audits/BATCH77_ZRODLA_REGUL_2026-12-05.md). Fix: bramka z lustra
// silnika czytana z widoku (liczniki na obiektach pola bitwy są jawne dla
// decydenta). Warunki zależne od PRZYSZŁEGO kontekstu (attackedWithGreater-
// Power, saddled, anotherOpponentExists) i od stanu śmierci (dies:
// notBlocking, noMinusCountersWhenDied) zostają przy likelihood-0.5 —
// świadomy wybór, inwentarz w teście strażnika (test 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';
import { createGameState, addObject, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addCounter } from '../src/engine/counters.js';
import { createCardDeck } from '../src/cards/materialize.js';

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

function bloodfliesScene(withCounter) {
  const s = game();
  for (let i = 0; i < 4; i++) put(s, `lad-${i}`, 'basic-swamp');
  put(s, 'fly', 'delta-bloodflies', 'hand');
  if (withCounter) {
    put(s, 'nosnik', 'goblin-piker');
    addCounter(s, 'nosnik', '+1/+1', 1);
  }
  return s;
}

function bloodfliesCast(view) {
  const cmd = view.legalCommands.find(
    (c) => (c.type === 'cast_permanent' || c.type === 'cast_spell') && c.objectId === 'fly',
  );
  assert.ok(cmd, 'rzut Delta Bloodflies dostępny');
  return cmd;
}

test('Delta Bloodflies: premia triggera ataku tylko, gdy kontroluję stwora z licznikiem (CR 603.4)', () => {
  const bot = createHeuristicBot({ seed: 90, randomness: 0, lookahead: 0, registry });
  const zLicznikiem = playerView(bloodfliesScene(true), 'p1');
  const bez = playerView(bloodfliesScene(false), 'p1');
  const a = bot.scoreOf(zLicznikiem, bloodfliesCast(zLicznikiem));
  const b = bot.scoreOf(bez, bloodfliesCast(bez));
  // Noga lose_life each_opponent = 4×1; likelihood ataku 0.5; waga cast ×0.9
  // → oczekiwana delta ≈ 1.8. Prog 0.5 odcina dudnienie, a przed fixem delta = 0.
  assert.ok(a - b > 0.5, `noga (+4→0.5→0.9) ma wchodzić tylko przy zachodzącym warunku: z licznikiem ${a}, bez ${b}`);
});

test('strażnik katalogowy: każdy warunek triggera attacks/dies ma jawną obsługę w wycenie', () => {
  // Inwentarz (E7) — klucz → sposób obsługi w anticipatedAttacksValue /
  // anticipatedDiesValue:
  //  - MIRRORED_IN_ANTICIPATED_ATTACKS: bramka z lustra silnika
  //    (triggers.js), stan pola bitwy znany decydentowi:
  //    controlsCreatureWithCounter (Delta Bloodflies);
  //  - FUTURE_STATE_LEFT: warunek zależy od PRZYSZŁEGO kontekstu ataku
  //    (towarzysze ataku, saddle), nieosiągalny z widoku rzutu — likelihood
  //    0.5 absorbuje niepewność (świadomy wybór, pomiar PRZED/PO):
  //    attackedWithGreaterPower (Gryffwing Cavalry), saddled (Trained Arynx,
  //    Gila Courser), anotherOpponentExists (Gnoll War Band; noga pusta);
  //  - DIES_FUTURE_STATE_LEFT: warunek zależy od stanu W CHWILI ŚMIERCI
  //    (blok? liczniki na nosicielu?) — nieznany w chwili rzutu, model 0.5:
  //    notBlocking (Guildsworn Prowler), noMinusCountersWhenDied
  //    (Puppeteer Clique; noga return_with_counter i tak SKIP w dies);
  //  - NO_LEG_VALUE: noga triggera nie ma wpisu w tabeli ETB_EFFECT_BONUS →
  //    wartość 0, fantom niemożliwy: minTotalPowerYouControl
  //    (Stampeding Elk Herd; noga `your_creatures_gain_keywords_until_end_of_turn`
  //    bez wpisu — UWAGA: dodanie wpisu dla tego typu efektu = fantom wraca).
  const ALLOWED = new Set([
    'controlsCreatureWithCounter', // bramka w anticipatedAttacksValue
    'attackedWithGreaterPower', 'saddled', 'anotherOpponentExists', // future-attacks
    'noMinusCountersWhenDied', 'notBlocking', // dies — stan śmierci nieznany
    'minTotalPowerYouControl', // noga bez wartości (brak wpisu w tabeli)
  ]);
  const nieobsluzone = [];
  for (const def of registry.all()) {
    for (const ability of def.abilities ?? []) {
      if (ability?.type !== 'triggered') continue;
      const ev = ability.trigger?.event;
      if (ev !== 'attacks' && ev !== 'attacks_alone' && ev !== 'dies') continue;
      for (const key of Object.keys(ability.trigger?.condition ?? {})) {
        if (!ALLOWED.has(key)) nieobsluzone.push(`${def.id}:${ev}:${key}`);
      }
    }
  }
  assert.deepEqual(
    nieobsluzone.sort(),
    [],
    'Nowy warunek triggera ataku/dies w katalogu: jeśli stan pola bitwy jest '
      + 'znany z widoku — dodaj bramkę w anticipatedAttacksValue (lustro '
      + 'silnika — src/engine/triggers.js, CR 603.4, cytat w BATCH77_ZRODLA); '
      + 'jeśli zależy od przyszłego kontekstu ataku/śmierci — świadomy skip '
      + 'z uzasadnieniem; wpisz klucz do inwentarzu ALLOWED w tym teście. '
      + 'Bez tego wycena liczy nogę bez warunku — luka typu Delta Bloodflies '
      + '(audyt PR #195, E7).',
  );
});
