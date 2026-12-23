// F7a (audyt PR #199): noty rzutu permanentu przeliczone o +0,9 × liczba pipów karty —
// bot nie dolicza już pipów drugi raz do mana value (CR 202.3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();
function setup(setupFn) {
  const s = createGameState({ seed: 42, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main', 'p1');
  s.turn.activePlayerId = 'p1';
  s.turn.priorityPlayerId = 'p1';
  addMana(s, 'p1', 14);
  for (let i = 0; i < 30; i++) addObject(s, { id: 'lb' + i, instanceId: 'i-lb' + i, cardId: 'x', controllerId: 'p1', zone: 'library', kind: 'sorcery', power: 0, toughness: 0, manaCost: 2, abilities: [], keywords: [], subtypes: [], types: ['Sorcery'], colors: [], cardName: 'lb' });
  if (setupFn) setupFn(s);
  return s;
}
function castScore(cardId, setupFn) {
  const s = setup(setupFn);
  const d = REG.get(cardId);
  addObject(s, { id: 'c1', instanceId: 'i-c1', cardId, controllerId: 'p1', ownerId: 'p1', zone: 'hand', ...gameObjectDataOf(d) });
  const b = createHeuristicBot({ seed: 9 });
  b.chooseCommand(playerView(s, 'p1'));
  const o = b.trace().at(-1).options.find((x) => x.cmd.includes('cast_permanent(c1'));
  return o ? o.score.toFixed(2) : 'no-offer';
}
function tapAlly(s, id) {
  addObject(s, { id, instanceId: 'i-' + id, cardId: 'x', controllerId: 'p1', ownerId: 'p1', zone: 'battlefield', kind: 'creature', power: 2, toughness: 2, manaCost: 2, abilities: [], keywords: [], subtypes: [], types: ['Creature'], colors: [], cardName: 'tap' });
  s.objects.set(id, Object.freeze({ ...s.objects.get(id), tapped: true }));
}
function foeVanilla(s, id) {
  addObject(s, { id, instanceId: 'i-' + id, cardId: 'x', controllerId: 'p2', ownerId: 'p2', zone: 'battlefield', kind: 'creature', power: 2, toughness: 2, manaCost: 2, abilities: [], keywords: [], subtypes: [], types: ['Creature'], colors: [], cardName: 'foe' });
}

// PMSSB-10 Wave-B2 (F-O3): end-conditional + singletons-conditional.
// FIRES:
test('PMSSB10-B2: nefarious-imp leaves-scry +1.08 (70.68; PMSSB-64 latanie 2-mocy +2.1)', () => {
  assert.equal(castScore('nefarious-imp'), '70.68');
});
test('PMSSB10-B2: selhoff-occultist any_dies-mill +14.49 (81.09)', () => {
  assert.equal(castScore('selhoff-occultist'), '81.09');
});
test('PMSSB10-B2: battle-rattle-shaman may-pump +1.8 (66.60)', () => {
  assert.equal(castScore('battle-rattle-shaman'), '66.60');
});
// Zgłoszenie G (2026-10-14): wynik to teraz wariant ZAKRYTY (morph) — oferta
// „twarzą w dół” jest pierwsza, a od zmiany polityki morpha warianty mają
// OSOBNĄ arytmetykę: ciało 2/2 (CR 708.2), koszt morpha bezbarwny {3}
// (CR 702.37a) i premia za ambush; trafienie przekierowania po obrocie liczy
// `anticipatedTailValue` (+2.16) — jak przed zmianą. Wariant twarzą do góry
// schodzi pod zero karą `morphFaceUpHoldPenalty` (morph jest oferowany).
// 75.06 = 0.9 × 83.4, gdzie 83.4 = 70 (baza ciała) + 2×2 (siła 2/2) + 2×1
// (wytrzymałość 2/2) − 3 (koszt morpha) + 8 (premia ambush) + 2.4 (ogon
// przekierowania; po wadze rodziny komend 0.9 daje +2.16 — tyle, ile pinował
// tytuł testu). Waga 0.9 to `scoreWeights` rodziny `cast_permanent`.
test('PMSSB10-B2: willbender redirect +2.16 (75.06 — wariant zakryty/morph)', () => {
  assert.equal(castScore('willbender'), '75.06');
});
test('PMSSB10-B2: wavecrash-triton heroic-tap gate: empty-SAME, foe +1.62', () => {
  assert.equal(castScore('wavecrash-triton'), '65.70');
  assert.equal(castScore('wavecrash-triton', (s) => foeVanilla(s, 'f1')), '70.92');
});
test('PMSSB10-B2: veiled-ascension cloak +4.5 (63.90)', () => {
  assert.equal(castScore('veiled-ascension'), '63.90');
});
// PMSSB-67/F2: re-pin 62.55 → 70.05. Stara wartość liczyła ciało 0/0; Necrosquito wchodzi z 2 oil
// (= +2/+2 jak w karcie). Pin kodował defekt, nie tor wzrostu. Patrz test/audyt-pmssb67-necrosquito.test.js.
test('PMSSB10-B2: necrosquito 2 oil (PMSSB-67/F2: 70.95, było 62.55 przy 0/0)', () => {
  assert.equal(castScore('necrosquito'), '70.95');
});
test('PMSSB10-B2: frontline-war-rager tapped-gate: empty-SAME, 2tap +2.25', () => {
  assert.equal(castScore('frontline-war-rager'), '66.60');
  // PMSSB-71 v3: licznik na sobie w end_step bez celu = wartość kontekstowa (neutralnie 3): +2.25 → +1.35.
  assert.equal(castScore('frontline-war-rager', (s) => { tapAlly(s, 't1'); tapAlly(s, 't2'); }), '67.95');
});
// O (zgłoszenie właściciela 2026-10-30, Plague Reaver): re-pin 91.81 → 78.31.
// Stara wartość kodowała BŁĄD: trigger „sacrifice each other creature you
// control” liczono jak symetryczny wrath („edge = enemy − mine” × 10), więc
// trzech wrogich stworów dawało +17,1 premii, choć karta nie zabiera wrogowi
// ANI JEDNEGO stworu (silnik: effects.js `otherCreaturesYouControl`). Teraz
// brak własnych stworów = brak kary za własną planszę. Test obejmuje też inne
// wymiary oceny rzutu: wartości 74,71 i 78,31 NIE są równe, więc ten pin sam
// w sobie nie dowodzi zerowego wpływu obecności przeciwników na całą wycenę.
// Kara za własną planszę: `selfSacrificeWrathOwnBoardPenalty`.
test('PMSSB10-B2: plague-reaver — rzut bez własnych stworów, pusty stół i 3 wrogów', () => {
  assert.equal(castScore('plague-reaver'), '75.61');
  assert.equal(castScore('plague-reaver', (s) => { foeVanilla(s, 'f1'); foeVanilla(s, 'f2'); foeVanilla(s, 'f3'); }), '79.21');
});
// SAME (SKIP-proofs):
test('PMSSB10-B2: SKIP-proofs SAME (canonized/trostani/silumgar/jyoti/sword/challenger/disa/brute)', () => {
  assert.equal(castScore('canonized-in-blood'), '61.20');
  assert.equal(castScore('trostani-discordant'), '89.10');
  assert.equal(castScore('silumgar-butcher'), '66.60');
  assert.equal(castScore('gurmag-drowner'), '66.60');
  assert.equal(castScore('jyoti-moag-ancient'), '66.60');
  assert.equal(castScore('greatsword-of-tyr'), '-6.30');
  assert.equal(castScore('boros-challenger'), '67.50');
  assert.equal(castScore('disa-the-restless'), '72.91');
  assert.equal(castScore('homicidal-brute'), '72.91');
});
// PMSSB-90/F-90-9: re-pin 70.20 → 81.00 (karta WYJĘTA z listy „SAME" wyżej — jej
// wartość już nie jest taka sama). Stary pin kodował defekt: wpis tabeli
// `ETB_EFFECT_BONUS.damage_each_opponent` miał PŁASKIE 4, więc ETB „zadaj 4 obrażenia
// każdemu przeciwnikowi" był wart tyle samo co ping za 1, a dobijające obrażenia nie
// były rozpoznawane wcale (pomiar KF-05: 100,00 przy życiu wroga 20 / 6 / 2 / 1).
// Naprawa deleguje do wspólnej skali `opponentLifeEffectValue` (4×N, dobicie = 80),
// którą już miały cztery inne ścieżki tej samej instrukcji (modalny trigger, pętla
// czarów, `lose_life` z zakresem each_opponent, legacy) — L41: jedna skala, nie piąta
// arytmetyka. Pomiar po naprawie: życie 20 / 5 → 81.00, życie 4 / 3 (dobijające 4) →
// 138.60. Skala 16 (4×4) jest spójna z `damage` skierowanym (`min(3×N, 15)` = 12):
// ping „każdemu przeciwnikowi" nie ma celu (ward/hexproof go nie zatrzymują) i w
// multiplayerze trafia wszystkich.
test('PMSSB-90/F-90-9: fear-of-burning-alive — ETB „4 obrażenia każdemu przeciwnikowi" w skali życia', () => {
  assert.equal(castScore('fear-of-burning-alive'), '82.80');
  assert.equal(castScore('fear-of-burning-alive', (s) => { s.players.find((p) => p.id === 'p2').life = 4; }), '140.40',
    'dobijające obrażenia z ETB muszą być warte więcej niż chip (wspólna skala życia)');
});
