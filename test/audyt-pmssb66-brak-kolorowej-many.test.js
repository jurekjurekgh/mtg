// =============================================================================
// PMSSB-66 / L48 — crash symulacji „Brak kolorowej many” (worek-mroczny, seed 3035).
//
// Przyczyna (potwierdzona na stanie): wyspa z NADANĄ zdolnością `{T}: add {R}{G}{W}`
// (efekt karty z New Capenna) ma kolory [U,R,G,W]. Planner (`planGrantManaColors`)
// liczy ją jako jednostkę wyboru, a Skarb (dowolny kolor) dostaje grantColor z
// `firstUncoveredPipColor`. Ten wybór był licznikiem PER KOLOR: jednostka [W,U,R,G]
// wyglądała jak pokrywająca W, R i G naraz, więc deficyt R/G był niewidoczny, a
// Skarb szedł na W. Płatność rzucała PO tapnięciu i poświęceniu źródeł (łamie
// atomowość, CR 601.2h).
//
// Poprawka: wybór koloru patrzy na DOPASOWANIE (maksymalne pokrycie pipów).
// Test 1 — scenariusz jednostkowy (ta sama bramka co oferta: canPayColoredCost).
// Test 2 — dokładnie ta partia, która crashowała (lustro, jeden seed, obie nogi).
// Lekki test: jedna partia, bez 167k komend.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { addObject, createGameState } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { canPayColoredCost, spendMana } from '../src/engine/resources.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { mirrorEval } from '../tools/mirror-eval.mjs';
import { normalizeHeuristicParams } from '../src/controllers/heuristic-params.js';

const REGISTRY = createCardRegistry();
const PURPOSE = Object.freeze({ castingSpell: true, artifactSpell: false });

function put(state, id, cardId, extra = {}) {
  const def = REGISTRY.get(cardId);
  addObject(state, {
    id, instanceId: `i-${id}`, cardId, controllerId: 'p2', ownerId: 'p2',
    zone: 'battlefield', ...gameObjectDataOf(def), ...extra,
  });
  return state.objects.get(id);
}

test('L48 seed 3035: wyspa z nadanym {T}: R/G/W + Skarb + równina — zapłata RGW nie rzuca i zużywa Skarb na R lub G', () => {
  const state = createGameState({ seed: 3035, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main', 'p2');
  state.turn.activePlayerId = 'p2';
  // Nadana zdolność (jak w karcie New Capenna: grant na ląd do czasu rzucenia).
  const granted = Object.freeze({
    type: 'activated', cost: Object.freeze({ tap: true }),
    effect: Object.freeze({ type: 'add_mana', amount: 1, colors: Object.freeze(['R', 'G', 'W']) }),
  });
  // Grant na ląd (linkowany, jak w karcie): addObject gubi pole abilityGrants (L21),
  // więc ustawiamy je na obiekcie na polu bitwy — tyle robi silnik przy rozstrzygnięciu.
  const isl = put(state, 'isl', 'basic-island');
  state.objects.set('isl', { ...isl, abilityGrants: Object.freeze([granted]) });
  put(state, 'pla', 'basic-plains');
  put(state, 'swa', 'basic-swamp');
  put(state, 'tre', 'token_treasure');
  const requirements = [['R'], ['G'], ['W']];

  assert.equal(canPayColoredCost(state, 'p2', requirements, null, PURPOSE), true,
    'planner (oferta) musi widzieć płatność RGW ze Skarbem na R/G');
  assert.doesNotThrow(() => spendMana(state, 'p2', 3, requirements, PURPOSE));
  assert.equal(state.players.find((p) => p.id === 'p2').mana, 0, 'pula po zapłacie RGW pusta');
});

test('L48 seed 3035: partia lustrzana (snapshot worek-mroczny) kończy się bez wyjątku', () => {
  // Dokładnie ustawienia `tools/pmssb66-mirror.mjs` (A = domyślne, B = okno
  // wyłączone). Rewolucja worków (ADR 0033) skasowała decks/worek-mroczny.txt —
  // scenariusz L48 żyje w snapshocie test/fixtures/decks/pmssb66-mirror-3035.txt.
  // SNAPSHOT = skład worka z main w DNIU BŁĘDU (commit dec63896 z 2026-10-15,
  // ostatni przed zgłoszeniem L48 z 2026-10-17; 33 karty — patrz pin niżej).
  // Uczciwie: seed 3035 NA DZISIEJSZYM bocie NIE odtwarza krok po kroku tamtej
  // partii sprzed >2 miesięcy (polityka bota się zmieniła) — test broni tego, że
  // lustrzana partia na tym składzie kończy się bez wyjątku „Brak kolorowej
  // many” (fix L48 żyje). Test 1 wyżej izoluje samą ścieżkę L48 syntetycznie.
  const r = mirrorEval({
    paramsA: normalizeHeuristicParams(),
    paramsB: normalizeHeuristicParams({ lastingManaWindowOn: 0 }),
    decks: ['pmssb66-mirror-3035'],
    decksDir: 'test/fixtures/decks',
    seedsCount: 1,
    seedBase: 3035,
    maxCommands: 8000,
  });
  assert.equal(r.unfinished, 0, `nieukończone partie: ${r.unfinished}`);
});

// F2 (audyt PR #199): piny tożsamości snapshotów L48 (PMSSB-66). Fixture
// 3035 był NIEAKTUALNYM składem (30 kart z 6c054d8^ PO rotacji PMSSB-102:
// +Violent Urge, +Slithering Cryptid, +Halo Scarab), a komentarz twierdził, że
// „seed 3035 odtwarza dokładnie tamtą partię” z dnia błędu (L48!). Prawdziwy
// skład worka z dnia błędu (main @ dec63896, 33 karty, sha256 poniżej) jest
// teraz treścią fixture; pin sha + cech pilnuje, żeby snapshot znowu się nie
// rozjechał z opisem. Fixture `legend` = worek-legend z 6c054d8^ (33 karty;
// Anticipate / Mister Gutsy / Sentry Bot poszły w PR199 (c9c20a5) do
// worek-dziki, stąd mniejszy niż 38 kart @ 8bc0b33 — NIE zgubione).
test('L48: snapshoty fixture odpowiadają swoim opisom (sha256 i cechy)', async () => {
  const { createHash } = await import('node:crypto');
  const sha = (file) => createHash('sha256')
    .update(fs.readFileSync(file)).digest('hex');
  const f3035 = 'test/fixtures/decks/pmssb66-mirror-3035.txt';
  const flegend = 'test/fixtures/decks/pmssb66-mirror-legend.txt';

  // 3035 = worek-mroczny z main w dniu błędu L48 (dec63896, 2026-10-15).
  assert.equal(sha(f3035),
    '20585ac5f12a95cd463d99374c1255b70315bd34f6e8a451bdbc0b2e5e2d19c3',
    'pmssb66-mirror-3035.txt musi być bajtowo zgodny z decks/worek-mroczny.txt '
    + 'z commita dec63896 (stan main w dniu błędu L48)');
  const t3035 = fs.readFileSync(f3035, 'utf8');
  const lines3035 = t3035.split('\n').filter((l) => /^\d+x /.test(l));
  const total = lines3035.reduce((s, l) => s + Number(l.match(/^(\d+)x/)[1]), 0);
  assert.equal(total, 33, 'skład z dnia błędu L48 ma 33 karty (20 nielądów + 13 lądów)');
  assert.match(t3035, /\dx Rakish Revelers/, 'Rakish Revelers (karta z crasha L48) musi być w snapshocie');
  assert.doesNotMatch(t3035, /Halo Scarab/,
    'Halo Scarab pojawił się w worku dzień PO błędzie (34e8676) — w składzie z dnia błędu go NIE ma');
  assert.match(t3035, /# Worek: Mroczne Światy/, 'nagłówek worka zachowany');

  // legend = worek-legend z 6c054d8^ (1f1fe7e) — bajtowo bez zmian od PR199.
  assert.equal(sha(flegend),
    'b28821ace934fe3e2651080b3b78208c94230754b5d3328d1896df5115e945c3',
    'pmssb66-mirror-legend.txt to snapshot 6c054d8^ — chronimy jego istniejącą treść');
});
