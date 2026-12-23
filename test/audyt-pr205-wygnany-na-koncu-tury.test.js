/**
 * Audyt PR #205, F4 (Żywy Tester, 2026-12-23): stwór „exile it at the beginning
 * of your next end step” (Puppeteer Clique, unearth) przepada w tej turze, więc
 * jest stracony jak przejęty: najpierw atakuje, potem idzie na ofiarę. Los
 * stwora jest publiczny — widok i kafel stołu muszą go nieść (ADR 0017).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { addMana, choices, creature, decide, game, lands, pass, playerView, put, run } from './helpers/pmssb58.js';

const poRozstrzygnieciu = (s) => {
  for (let i = 0; i < 20; i += 1) {
    const wybor = choices(s).find((c) => /^resolve_/.test(c.type));
    if (wybor) run(s, wybor);
    else if (s.zones.stack.length) pass(s);
    else return;
  }
};
/** Moja Puppeteer Clique wskrzesiła `cardId` z grobu wroga. */
function poClique({ cardId = 'hill-giant', step = 'main1' } = {}) {
  const s = game({ step });
  put(s, 'trup', cardId, 'p2', 'graveyard');
  put(s, 'clique', 'puppeteer-clique', 'p1', 'hand');
  addMana(s, 'p1', 5, { colors: ['B'] });
  run(s, choices(s).find((c) => c.type === 'cast_permanent' && c.objectId === 'clique'));
  poRozstrzygnieciu(s);
  const stwor = [...s.objects.values()].find((o) => o.zone === 'battlefield' && o.cardId === cardId);
  assert.equal(stwor?.controllerId, 'p1', 'wskrzeszony pod moją kontrolą');
  return { s, id: stwor.id };
}
const wpis = (s, id, kto = 'p1') => playerView(s, kto).zones.battlefield.find((o) => o.id === id);
/** Bot gra p1 do końca tury; zwraca ciąg istotnych ruchów. */
function dograj(s) {
  const ruchy = [];
  for (let i = 0; i < 80 && s.turn.activePlayerId === 'p1'; i += 1) {
    if (s.turn.priorityPlayerId === 'p1') {
      const { cmd } = decide(s, { randomness: 0 });
      if (cmd.type === 'declare_attackers') ruchy.push(`atak:${[...(cmd.attackerIds ?? cmd.attackers)].sort().join()}`);
      if (cmd.sacrificeTargetId || cmd.sacrificeCreatureId) ruchy.push(`ofiara:${cmd.sacrificeTargetId ?? cmd.sacrificeCreatureId}`);
      run(s, cmd);
    } else {
      const c = choices(s);
      run(s, c.find((x) => x.type === 'pass_priority') ?? c.find((x) => x.type === 'declare_blockers') ?? c[0]);
    }
  }
  return ruchy;
}

test('F4: widok obu graczy niesie wygnanie w tym kroku końcowym', () => {
  const { s, id } = poClique();
  assert.equal(wpis(s, id).exiledAtEndStep, true);
  assert.equal(wpis(s, id, 'p2').exiledAtEndStep, true, 'informacja publiczna');
  assert.equal(wpis(s, 'clique')?.exiledAtEndStep, undefined, 'sama Clique zostaje');
  // „your next end step”: w turze przeciwnika nic go jeszcze nie wygna
  s.turn.activePlayerId = 'p2';
  assert.equal(wpis(s, id).exiledAtEndStep, undefined);
  s.turn.activePlayerId = 'p1';
  // w samym kroku końcowym „następny” to już kolejna tura
  s.turn.step = 'end';
  assert.equal(wpis(s, id).exiledAtEndStep, undefined);
});

test('F4: karta z warp wraca z wygnania, więc nie jest stracona', () => {
  const { s, id } = poClique();
  s.delayedTriggers = s.delayedTriggers.map((d) => ({ ...d, warp: true }));
  assert.equal(wpis(s, id).exiledAtEndStep, undefined);
});

test('F4: wskrzeszony na jedną turę atakuje, a potem opłaca Village Rites', () => {
  const { s, id } = poClique();
  put(s, 'rites', 'village-rites', 'p1', 'hand');
  creature(s, 'zdrowy', 'p1', { power: 1, toughness: 1, manaCost: 1 });
  lands(s, 1);
  assert.deepEqual(dograj(s), [`atak:${id},zdrowy`, `ofiara:${id}`]);
});

test('F4: Malevolent Noble zjada go po walce, zdrowego zostawia', () => {
  const { s, id } = poClique({ step: 'main2' });
  put(s, 'noble', 'malevolent-noble', 'p1');
  creature(s, 'zdrowy', 'p1', { power: 1, toughness: 1, manaCost: 1 });
  lands(s, 2);
  assert.deepEqual(dograj(s), [`ofiara:${id}`]);
});

test('F4: atakuje nawet pod większego blokera, bo i tak zniknie; zdrowy taki sam zostaje', () => {
  const scena = (jednorazowy) => {
    const { s, id } = poClique();
    if (!jednorazowy) s.delayedTriggers = [];
    creature(s, 'mur', 'p2', { power: 5, toughness: 5, manaCost: 5 });
    return dograj(s).some((r) => r.startsWith('atak:') && r.includes(id));
  };
  assert.equal(scena(true), true);
  assert.equal(scena(false), false);
});
