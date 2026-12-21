// M181 (ADR 0023 §2/§4, ADR 0033 — rewolucja worków 2026-12-19, właściciel):
// plan, który dobija do 15 wspieranych kart nielandowych, AUTOMATYCZNIE
// dostaje własną talię (slug z nazwy planu) — bez ręcznej edycji map.
// Plan poniżej progu NIE ma talii: jego karty leżą z boku (katalog) i czekają
// na przekroczenie progu. Worki usunięte — nie ma z czego „awansować".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDecks, slugifyPlan, waitingPlans, SINGLE_PLAN_DECKS } from '../tools/generate-plan-decks.mjs';
import { createCardRegistry } from '../src/cards/card-data.js';

/** Minimalny rejestr syntetyczny (API: all/get) do symulacji progu. */
function syntheticRegistry(planCounts) {
  const cards = [];
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  let n = 0;
  for (const [plan, count] of Object.entries(planCounts)) {
    for (let i = 0; i < count; i += 1) {
      n += 1;
      cards.push({
        id: `syn-${slugifyPlan(plan)}-${i}`, name: `Syn ${plan} ${i}`,
        plan, types: ['Creature'], colors: [COLORS[n % COLORS.length]],
        manaCost: 2, support: { status: 'supported' },
      });
    }
  }
  // Generator dosypuje basic landy — rejestr musi je znać (walidator talii).
  const BASICS = [
    ['basic-plains', 'Plains'], ['basic-island', 'Island'], ['basic-swamp', 'Swamp'],
    ['basic-mountain', 'Mountain'], ['basic-forest', 'Forest'],
  ];
  for (const [id, name] of BASICS) {
    cards.push({ id, name, types: ['Basic', 'Land'], colors: [], support: { status: 'supported' } });
  }
  const byId = new Map(cards.map((c) => [c.id, c]));
  return { all: () => cards, get: (id) => byId.get(id) };
}

test('M181/a: próg 15 kart = automatyczna talia; poniżej progu plan CZKA (karty poza taliami)', () => {
  // 14 kart — plan czeka: brak talii, karty w żadnym pliku.
  const przed = buildDecks(syntheticRegistry({ Theros: 14, Rabiah: 3 }));
  assert.ok(!przed.has('theros'), '14 kart — plan czeka na próg, brak talii');
  for (const [file, text] of przed) {
    assert.ok(!/Syn Theros /.test(text), `karty Theros poza talią ${file}`);
  }
  // 15 kart — plan dobija do progu i DOSTAJE talię automatycznie (M181).
  const po = buildDecks(syntheticRegistry({ Theros: 15, Rabiah: 3 }));
  assert.ok(po.has('theros'), '15 kart — automatyczna talia theros (slug z nazwy planu)');
  assert.equal((po.get('theros').match(/^1x Syn Theros /gm) ?? []).length, 15, '15 kart planu w nowej talii');
  for (const [file, text] of po) {
    if (file === 'theros') continue;
    assert.ok(!/Syn Theros /.test(text), `karty Theros tylko w talii planu, nie w ${file}`);
  }
});

test('M181/b: plan poniżej progu to nie błąd ani cichy no-op — raportuje go waitingPlans', () => {
  const registry = syntheticRegistry({ Theros: 15, Rabiah: 3, Shandalar: 2 });
  const files = buildDecks(registry); // nie rzuca — karty małych planów po prostu czekają
  assert.ok(files.has('theros'));
  const czekajace = waitingPlans(registry);
  assert.deepEqual(czekajace.map((w) => w.plan), ['Rabiah', 'Shandalar'],
    'widoczny ślad czekania: plany z liczbą kart poniżej progu');
  assert.deepEqual(czekajace.map((w) => w.count), [3, 2]);
  for (const [file, text] of files) {
    assert.ok(!/Syn Rabiah |Syn Shandalar /.test(text), `karty czekające poza talią ${file}`);
  }
});

test('M181/c: slugifyPlan — diakrytyki i spacje', () => {
  assert.equal(slugifyPlan('Śródziemie'), 'srodziemie');
  assert.equal(slugifyPlan('Final Fantasy'), 'final-fantasy');
  assert.equal(slugifyPlan('Wiedźmin'), 'wiedzmin');
  assert.equal(slugifyPlan('Thunder Junction'), 'thunder-junction');
});

test('M181/d: realny katalog — plan z 15+ kartami ma talię; plan czekający nie ma żadnej', () => {
  const registry = createCardRegistry();
  const perPlan = new Map();
  for (const c of registry.all()) {
    if (c.support?.status !== 'supported' || c.id.startsWith('basic-')) continue;
    perPlan.set(c.plan, (perPlan.get(c.plan) ?? 0) + 1);
  }
  const files = buildDecks(registry);
  const czekajace = new Set(waitingPlans(registry).map((w) => w.plan));
  for (const [plan, count] of perPlan) {
    if (!plan) continue;
    if (SINGLE_PLAN_DECKS[plan]) continue; // jawne scalenia/nazwy (np. Świat Wiedźmina → Wiedźmin)
    const slug = slugifyPlan(plan);
    const maTalie = [...files.keys()].some((f) => f === slug || f.startsWith(`${slug}-`));
    if (count >= 15) {
      assert.ok(maTalie, `plan ${plan} (${count} kart) ma mieć talię „${slug}" lub split „${slug}-*"`);
      assert.ok(!czekajace.has(plan), `plan ${plan} nie może figurować jako czekający`);
    } else {
      assert.ok(!maTalie, `plan ${plan} (${count} < 15) czeka — NIE może mieć talii`);
      assert.ok(czekajace.has(plan), `plan ${plan} ma figurować w waitingPlans`);
    }
  }
});
