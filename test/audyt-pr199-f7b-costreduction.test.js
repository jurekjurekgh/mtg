/**
 * F7b (audyt PR #199; pre-existing): `cardCostReductionForView` — odczyt
 * obniżki kosztu z WIDOKU bota — znał 3 z 7 warunków silnikowego
 * `conditionalCostReduction` i tylko `def.costReduction` (deskryptor instantów
 * i sorcery żyje w `def.spell.costReduction`).
 *
 * Pomiar PRZED (silnik vs bot, `cast_permanent`):
 *  - Steelfin Whale (affinity for artifacts): 6/4/2 many przy 0/2/4
 *    artefaktach, bot 65,7027 płasko;
 *  - Academy Journeymage (Wizard): 5/4 many, bot 64,8018 płasko;
 *  - Gnoll War Band (obrażenia przeciwnika w tej turze): 6/5 many, bot 74,7072
 *    płasko — widok nie niósł mapy obrażeń tury (ADR 0017).
 *
 * Dla czarów (Stoic Rebuttal, Chill of the Grave) pin porównuje sam odczyt
 * z widoku z silnikiem; wycena `cast_spell` tej ceny nie czyta (ograniczenie
 * opisane w raporcie audytu §6.1).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addObject, createGameState, playerView } from '../src/engine/game-state.js';
import { conditionalCostReduction } from '../src/engine/mana-cost.js';
import { jumpToStep } from '../src/engine/turn.js';
import * as bot from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();

function stan(karta, lad, ileLadow, { moje = [], wroga = [], obrazenia = null, patch = {} } = {}) {
  const s = createGameState({ seed: 11, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main', 'p1');
  s.turn.activePlayerId = s.turn.priorityPlayerId = 'p1';
  const put = (id, cardId, zone, kto = 'p1', over = {}) => {
    const def = REG.get(cardId);
    assert.ok(def, `${cardId} w rejestrze`);
    addObject(s, {
      id, instanceId: `i-${id}`, cardId, controllerId: kto, ownerId: kto, zone,
      ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords,
    });
    s.objects.set(id, Object.freeze({ ...s.objects.get(id), ...over }));
  };
  put('hcard', karta, 'hand');
  for (let i = 0; i < ileLadow; i += 1) put(`l${i}`, lad, 'battlefield');
  moje.forEach((c, i) => put(`m${i}`, c, 'battlefield', 'p1', patch));
  wroga.forEach((c, i) => put(`w${i}`, c, 'battlefield', 'p2'));
  if (obrazenia) s.damageTakenByPlayerThisTurn = obrazenia;
  return s;
}

function score(s) {
  const b = bot.createHeuristicBot({ seed: 6, randomness: 0, lookahead: 0, registry: REG });
  b.chooseCommand(playerView(s, 'p1'));
  const rows = (b.trace().at(-1)?.options ?? []).filter((o) => String(o.cmd).startsWith('cast_permanent(hcard'));
  assert.equal(rows.length, 1, 'dokładnie jedna oferta rzutu badanej karty');
  return rows[0].score;
}

/** Odczyt bota z widoku = odczyt silnika ze stanu, i oba równe `ile`. */
function zgodne(s, ile, opis) {
  const obj = s.objects.get('hcard');
  assert.equal(conditionalCostReduction(s, obj), ile, `przesłanka silnika: ${opis}`);
  assert.equal(typeof bot.cardCostReductionForView, 'function', 'odczyt z widoku jest eksportowany');
  assert.equal(bot.cardCostReductionForView(playerView(s, 'p1'), REG.get(obj.cardId)), ile, `bot: ${opis}`);
}

const ART = 'entrancing-lyre';
const ART_STWOR = 'sentry-bot';

test('F7b: Steelfin Whale — wycena rośnie z każdym WŁASNYM artefaktem, także artefaktem-stworem', () => {
  const whale = (o) => stan('steelfin-whale', 'basic-island', 10, o);
  zgodne(whale({ moje: [ART, ART_STWOR] }), 2, 'artefakt + artefakt-stwór');
  zgodne(whale({ wroga: [ART, ART] }), 0, 'cudze artefakty');
  const [z, d, c] = [0, 2, 4].map((n) => score(whale({ moje: Array(n).fill(ART) })));
  assert.ok(z < d && d < c, `0/2/4 artefakty: ${z} / ${d} / ${c}`);
  assert.equal(score(whale({ wroga: [ART, ART] })), z, 'artefakty przeciwnika nic nie obniżają');
});

test('F7b: Academy Journeymage — Wizard albo changeling pod moją kontrolą, nie cudzy i nie zakryty', () => {
  const mage = (o) => stan('academy-journeymage', 'basic-island', 7, o);
  const WIZARD = REG.all().find((c) => (c.subtypes ?? []).includes('Wizard') && !(c.keywords ?? []).includes('changeling')
    && c.support?.status === 'supported' && !(c.abilities ?? []).length && !c.keywords?.length)?.id ?? 'academy-journeymage';
  zgodne(mage({}), 0, 'brak Wizarda');
  zgodne(mage({ moje: [WIZARD] }), 1, 'własny Wizard');
  zgodne(mage({ moje: ['barkform-harvester'] }), 1, 'changeling jest każdym typem stwora (CR 702.73a)');
  zgodne(mage({ moje: [WIZARD, WIZARD] }), 1, 'próg, nie licznik: dwóch Wizardów to wciąż {1}');
  zgodne(mage({ wroga: [WIZARD] }), 0, 'cudzy Wizard');
  zgodne(mage({ moje: [WIZARD], patch: { faceDown: true } }), 0, 'zakryty Wizard nie ma podtypów');
  // Porównanie z PUSTYM stołem: cudzy stwór podnosi wycenę z innego powodu
  // (ETB Journeymage odsyła go na rękę), więc nie jest tu kontrolą.
  const [brak, wizard, changeling] = [[], [WIZARD], ['barkform-harvester']].map((moje) => score(mage({ moje })));
  assert.ok(wizard > brak, `własny Wizard podnosi wycenę rzutu: ${wizard} vs ${brak}`);
  assert.ok(Math.abs(wizard - changeling) < 1e-6, `changeling daje tę samą zniżkę: ${changeling} vs ${wizard}`);
});

test('F7b: Gnoll War Band — widok niesie obrażenia tury, liczą się tylko przeciwnicy', () => {
  const gnoll = (obrazenia) => stan('gnoll-war-band', 'basic-mountain', 8, { obrazenia });
  zgodne(gnoll({ p2: true }), 1, 'przeciwnik oberwał');
  zgodne(gnoll({ p1: true }), 0, 'oberwałem ja');
  assert.ok(score(gnoll({ p2: true })) > score(gnoll({})), 'obrażenia przeciwnika podnoszą wycenę');
  assert.equal(score(gnoll({ p1: true })), score(gnoll({})), 'własne obrażenia nic nie zmieniają');
  const s = gnoll({ p2: true });
  for (const kto of ['p1', 'p2']) {
    const view = playerView(s, kto);
    assert.deepEqual(view.damageTakenByPlayerThisTurn, { p2: true }, `informacja jawna dla ${kto}`);
    assert.notEqual(view.damageTakenByPlayerThisTurn, s.damageTakenByPlayerThisTurn, 'kopia, nie referencja do stanu');
  }
});

test('F7b: Stoic Rebuttal (deskryptor w `spell`) — Metalcraft to próg 3, nie licznik', () => {
  const stoic = (o) => stan('stoic-rebuttal', 'basic-island', 4, o);
  zgodne(stoic({}), 0, '0 artefaktów');
  zgodne(stoic({ moje: [ART, ART_STWOR] }), 0, '2 artefakty');
  zgodne(stoic({ moje: [ART, ART, ART_STWOR] }), 1, '3 artefakty');
  zgodne(stoic({ moje: [ART, ART, ART, ART] }), 1, '4 artefakty — wciąż {1}');
  zgodne(stoic({ wroga: [ART, ART, ART] }), 0, '3 cudze artefakty');
});

test('F7b: Chill of the Grave (deskryptor w `spell`) — własny Zombie obniża koszt, cudzy nie', () => {
  const chill = (o) => stan('chill-of-the-grave', 'basic-island', 4, o);
  zgodne(chill({}), 0, 'bez Zombie');
  zgodne(chill({ moje: ['armored-skaab'] }), 1, 'własny Zombie');
  zgodne(chill({ wroga: ['armored-skaab'] }), 0, 'cudzy Zombie');
});

test('F7b strażnik klasy: każdy warunek obniżki z katalogu zna odczyt z widoku bota (L28/L41)', () => {
  // Nowa karta z nieznanym warunkiem = 0 w bocie przy realnej obniżce w
  // silniku. Lista odpowiada pinom: powyższym oraz F7a / PMSSB-60 / PMSSB-62 /
  // Batch 78. Nowy warunek → gałąź w `cardCostReductionForView` + pin zgodności.
  const zPinem = ['affinityToArtifacts', 'affinityToEnchantments', 'affinityToOwnedCreaturesInExileAndGraveyard',
    'controlsArtifactsAtLeast', 'controlsSubtype', 'perCreatureAttackingYou', 'perOpponentDealtDamageThisTurn'];
  const wKatalogu = new Set(REG.all().flatMap((c) =>
    [c.costReduction, c.spell?.costReduction].flatMap((d) => Object.keys(d?.condition ?? {}))));
  assert.deepEqual([...wKatalogu].sort(), zPinem);
});
