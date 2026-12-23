// F7a (audyt PR #199): noty rzutu permanentu przeliczone o +0,9 × liczba pipów karty —
// bot nie dolicza już pipów drugi raz do mana value (CR 202.3).
// PMSSB-9 Wave-A: anticipacja-dies (F-T1: 0.5 × tabela-ETB).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addObject, playerView } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const REG = createCardRegistry();
const mk = () => {
  const s = createGameState({ seed: 42, players: [{ id: 'p1' }, { id: 'p2' }] });
  s.turn = jumpToStep(s.turn, 'main', 'p1');
  s.turn.activePlayerId = 'p1'; s.turn.priorityPlayerId = 'p1';
  addMana(s, 'p1', 14); return s;
};
const put = (s, id, cid, ctl = 'p1', zone = 'hand') => {
  const d = REG.get(cid);
  addObject(s, { id, instanceId: 'i-' + id, cardId: cid, controllerId: ctl, ownerId: ctl, zone, ...gameObjectDataOf(d) });
};
const fillLib = (s, n = 30) => {
  for (let i = 0; i < n; i++) addObject(s, { id: `lb${i}`, instanceId: `i-lb${i}`, cardId: `x-lb${i}`, controllerId: 'p1', zone: 'library', kind: 'sorcery', power: 0, toughness: 0, manaCost: 2, abilities: [], keywords: [], subtypes: [], types: ['Sorcery'], colors: [], cardName: `lb${i}` });
};
const decide = (s) => {
  const v = playerView(s, 'p1');
  const b = createHeuristicBot({ seed: 9 });
  b.chooseCommand(v);
  return b.trace().at(-1).options;
};
const disp = (opts, frag) => Number(opts.find((o) => o.cmd.includes(frag))?.score.toFixed(1));

describe('PMSSB-9 Wave-A: anticipacja-dies', () => {
  it('F-T1: prowler = 70.2 (PMSSB-67/F4 deathtouch na pustym stole +1.8; PMSSB-64 było 71.1; przed anticypacją 64.8)', () => {
    const s = mk(); fillLib(s); put(s, 'pr', 'guildsworn-prowler');
    assert.equal(disp(decide(s), 'cast_permanent(pr'), 70.2);
  });
  it('F-T1: piker-twin = 65.7 BEZ ZMIAN (różnica izoluje anticipację)', () => {
    const s = mk(); fillLib(s); put(s, 'pk', 'goblin-piker');
    assert.equal(disp(decide(s), 'cast_permanent(pk'), 65.7);
  });
  it('F-T1: game = 66.6 (dies-gain: 0.5×drabina-bufora)', () => {
    const s = mk(); fillLib(s); put(s, 'hg', 'highland-game');
    assert.equal(disp(decide(s), 'cast_permanent(hg'), 66.6);
  });
  it('F-T1: dissenter = 72.9 (dies-token: 0.5×tokenBody-duch-20!)', () => {
    const s = mk(); fillLib(s); put(s, 'dd', 'doomed-dissenter');
    assert.equal(disp(decide(s), 'cast_permanent(dd'), 72.9);
  });
  it('F-T1: clique = 76.5 (PMSSB-64 latanie 3-mocy +4.5; PMSSB-13 OVERRIDE: persist-model 0.5xbody)', () => {
    const s = mk(); fillLib(s); put(s, 'pc', 'puppeteer-clique');
    assert.equal(disp(decide(s), 'cast_permanent(pc'), 76.5);
  });
  it('F-T1: spellbomb = 62.1 (pay-gated-dies SKIP, konserwatywnie 0)', () => {
    const s = mk(); fillLib(s); put(s, 'sb', 'panic-spellbomb');
    assert.equal(disp(decide(s), 'cast_permanent(sb'), 62.1);
  });
  it('F-T1: selhoff = 81.1 (PMSSB-10-B2 OVERRIDE: any_dies-0.7 +14.5 — każdy-combat-death melli wroga!)', () => {
    const s = mk(); fillLib(s); put(s, 'so', 'selhoff-occultist');
    assert.equal(disp(decide(s), 'cast_permanent(so'), 81.1);
  });
  it('F-T1: prowler-lib0 = 13.5 (PMSSB-67/F4 deathtouch +1.8; PMSSB-64 było 14.4; drabina deck-outu żyje w anticipacji!)', () => {
    const s = mk(); put(s, 'pr', 'guildsworn-prowler');
    assert.equal(disp(decide(s), 'cast_permanent(pr'), 13.5);
  });
  it('guard: bloodflies = 67.2 (E7 audyt PR #195: bramka controlsCreatureWithCounter — scena bez stwora z licznikiem, noga +4→0.5→0.9 = −1.8; Wave-B/F-T2 było 68.1; PMSSB-67/F5 (próg latania skalowany mocą): lot 1-mocowy −0.3)', () => {
    const s = mk(); fillLib(s); put(s, 'bf', 'delta-bloodflies');
    assert.equal(disp(decide(s), 'cast_permanent(bf'), 67.2);
  });
  it('guard: butcher/oryx = 60.3/65.7 (PMSSB-10/B1: leaves-risk −5.4!)', () => {
    const a = mk(); fillLib(a); put(a, 'fb', 'faceless-butcher');
    assert.equal(disp(decide(a), 'cast_permanent(fb'), 60.3);
    const b = mk(); fillLib(b); put(b, 'ox', 'emerald-oryx');
    assert.equal(disp(decide(b), 'cast_permanent(ox'), 65.7);
  });
});
