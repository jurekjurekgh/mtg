// Audyt #168/A-9 — oferta convoke nie może zawiesić widoku, gdy żaden
// nietapnięty stwór ani źródło many nie pokrywa obowiązkowego pipa koloru.
// Kavu Primarch z kickerem {4}: nawet przy 27 bezbarwnych Myrach {G} jest
// nieosiągalne. Spawn z watchdogiem chroni cały test runner przed regresją.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createGameState, addObject } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { addMana, convokePaymentSeed } from '../src/engine/resources.js';

function scene(myrs, green) {
  const registry = createCardRegistry();
  const state = createGameState({ seed: 168, players: [{ id: 'p1' }, { id: 'p2' }] });
  const add = (id, cardId, zone) => {
    const def = registry.get(cardId);
    addObject(state, { id, instanceId: `i-${id}`, cardId, ownerId: 'p1', controllerId: 'p1',
      zone, ...gameObjectDataOf(def), types: def.types, subtypes: def.subtypes, keywords: def.keywords });
  };
  add('kavu', 'kavu-primarch', 'hand');
  if (green) add('green', 'tuskguard-captain', 'battlefield');
  for (let i = 0; i < myrs; i += 1) add(`myr-${i}`, 'myr-scrapling', 'battlefield');
  return state;
}

if (process.argv[2] === 'probe' || process.argv[2] === 'probe-optional') {
  const optional = process.argv[2] === 'probe-optional';
  const state = scene(27, false);
  if (optional) addMana(state, 'p1', 8, { colors: ['G'] });
  const seed = convokePaymentSeed(state, 'p1', state.objects.get('kavu'), 8, [['G']], {});
  // Decyzja właściciela 2026-12-04: zamiast do 64 wariantów — jedno ziarno
  // z pulą WSZYSTKICH 27 stworów (bez ucinania), wybór buduje kontroler.
  if (optional) {
    assert.equal(seed?.paymentChoice.candidates.length, 27);
    assert.equal(seed.paymentChoice.max, 8);
  } else assert.equal(seed, null);
  console.log(optional ? 'A-12: jedno ziarno, pula 27' : 'A-9: brak ziarna; brak zielonego pipa');
} else {
  test('A-9: niewykonalny zielony pip odcina enumerację dla 27 stworów i kickera', () => {
    const probe = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'probe'],
      { encoding: 'utf8', timeout: 2000 });
    assert.equal(probe.error?.code, undefined, `widok convoke nie może wisieć >2s: ${probe.error?.message}`);
    assert.equal(probe.status, 0, `sonda zakończona błędem: ${probe.stderr}`);
    assert.match(probe.stdout, /A-9: brak ziarna/);
  });

  test('A-12: przy dużej planszy i wystarczającej manie jedno ziarno z pełną pulą (bez limitu 64) i watchdog', () => {
    const probe = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'probe-optional'],
      { encoding: 'utf8', timeout: 2000 });
    assert.equal(probe.error?.code, undefined, `widok nie może wisieć >2s: ${probe.error?.message}`);
    assert.equal(probe.status, 0, `sonda zakończona błędem: ${probe.stderr}`);
    assert.match(probe.stdout, /A-12: jedno ziarno, pula 27/);
  });

  test('A-9 anty-over-fix: zielony stwór na początku listy dalej może zapłacić obowiązkowy pip', () => {
    const state = scene(5, true); // brak zielonej many, ale zielony Tuskguard + trzy Myry pokrywają {3}{G}
    const seed = convokePaymentSeed(state, 'p1', state.objects.get('kavu'), 4, [['G']], {});
    assert.ok(seed, 'zielony stwór pozwala opłacić pip — ziarno istnieje');
    assert.ok(seed.convokePayments.some((p) => p.creatureId === 'green' && p.color === 'G'),
      'ziarno (pierwsza legalna płatność) używa zielonego stwora na zielony pip');
  });
}
