/**
 * A5 (otwarte w `docs/audits/AUDYT_PR193_POWTORKA_2026-12-04.md`, domknięte
 * 2026-12-22): silnik przyjmuje tryb `preserveTargetSlots: true` także wtedy,
 * gdy tryby pojedyncze NIE mają `oneOrBothSlot`, a kreator stołu zakładał
 * kształt „one or both". Dziś takiej karty nie ma — test buduje ten kształt
 * z Pinecone Strike przez zdjęcie znaczników i przechodzi pełną ścieżkę:
 * `playerView` → plan kreatora → komenda → `execute`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { game, put, addMana, playerView, run } from './helpers/pmssb58.js';
import { castModePlanOf, chooseOneOrBothPlanOf, commandForChooseOneOrBoth } from '../src/table/multi-target.js';

/** `stwory`/`zetony`: wyłączne pule obu ról; `oba` pasuje do obu (artefakt-stwór). */
function scena({ stwory = 2, zetony = 2, oba = 1 } = {}) {
  const s = game({ step: 'end', active: 'p2', priority: 'p1' });
  put(s, 'pine', 'pinecone-strike', 'p1', 'hand');
  const pine = s.objects.get('pine');
  const modes = pine.spell.modes.map(({ oneOrBothSlot, ...mode }) => mode);
  assert.ok(modes.some((m) => m.preserveTargetSlots === true), 'przesłanka: tryb obu ról zachowuje sloty');
  s.objects.set('pine', Object.freeze({ ...pine, spell: { ...pine.spell, modes } }));
  for (let i = 0; i < stwory; i += 1) put(s, `c${i}`, 'goblin-piker', 'p2');
  for (let i = 0; i < zetony; i += 1) put(s, `f${i}`, 'token_food', 'p2', 'battlefield', { isToken: true });
  for (let i = 0; i < oba; i += 1) put(s, `r${i}`, 'token_robot', 'p2', 'battlefield', { isToken: true });
  addMana(s, 'p1', 2, { colors: ['R'] });
  return s;
}
const oferty = (s) => playerView(s, 'p1').legalCommands.filter((c) => c.type === 'cast_spell' && c.objectId === 'pine');

test('A5: kreator wyprowadza obie role z pul i składa każdy wybór, który silnik przyjmuje', () => {
  const s = scena();
  const plan = chooseOneOrBothPlanOf(oferty(s), s.objects.get('pine').spell);
  assert.ok(plan, 'plan ról istnieje bez `oneOrBothSlot`');
  assert.deepEqual(plan.slots.map((ids) => [...ids].sort()), [['c0', 'c1', 'r0'], ['f0', 'f1', 'r0']]);
  for (const [wybor, tryb, cele] of [
    [['c1', null], 0, ['c1']], [[null, 'f1'], 1, ['f1']], [['c1', 'f1'], 2, ['c1', 'f1']], [['r0', 'r0'], 2, ['r0', 'r0']],
  ]) {
    const cmd = commandForChooseOneOrBoth(plan, wybor);
    assert.deepEqual([cmd?.modeIndex, cmd?.targets], [tryb, cele], JSON.stringify(wybor));
    run(structuredClone(s), cmd);
  }
});

test('A5: pusta pula drugiej roli nie gubi pierwszej — zostaje zwykły wybór celu trybu', () => {
  for (const [opis, sc, pula] of [
    ['same stwory', { stwory: 2, zetony: 0, oba: 0 }, ['c0', 'c1']],
    ['same żetony', { stwory: 0, zetony: 2, oba: 0 }, ['f0', 'f1']],
  ]) {
    const s = scena(sc);
    const os = oferty(s);
    assert.equal(os.length, 1, opis);
    assert.deepEqual(os[0].targetChoice.slots, [pula], `${opis}: pełna pula, nie tylko ziarno`);
    for (const id of pula) run(structuredClone(s), { type: 'cast_spell', playerId: 'p1', objectId: 'pine', modeIndex: os[0].modeIndex, targets: [id] });
  }
});

test('A5: pule nie do odróżnienia (sam artefakt-stwór) → kreator nie zgaduje roli, wraca do wyboru trybu', () => {
  const s = scena({ stwory: 0, zetony: 0, oba: 2 });
  const os = oferty(s);
  assert.equal(chooseOneOrBothPlanOf(os, s.objects.get('pine').spell), null);
  const tryby = castModePlanOf(os);
  assert.ok(tryby, 'krok „tryb” przejmuje, więc żaden wybór nie znika');
});
