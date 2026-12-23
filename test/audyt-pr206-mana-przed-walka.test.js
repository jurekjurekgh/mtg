/**
 * E3 (audyt PR #206, otwarty temat z handoffu PR #206): bot z przejętym
 * stworem i płatnym poświęceniem go po walce (Malevolent Noble {2}) wydawał
 * resztę many przed walką (morph Ainok Trackera {3}), więc po ataku nie miał
 * czym opłacić ofiary — wróg wracał do właściciela, plan przepadał.
 * Naprawa: bramka rezerwy many w wycenie rzutu (bliźniak `spellSacrificeWaits`
 * po stronie many) — rzut zjadający rezerwę czeka na główną 2.
 * Żywy Tester, lorwyn, ziarno 21, tura 14 (scena zrekonstruowana na fixture).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { choices, creature, decide, game, lands, put, run } from './helpers/pmssb58.js';

function dograj(s) {
  const ruchy = [];
  for (let i = 0; i < 150 && s.turn.activePlayerId === 'p1'; i += 1) {
    if (s.turn.priorityPlayerId === 'p1') {
      const { cmd } = decide(s, { playerId: 'p1', randomness: 0 });
      if (cmd.type === 'cast_spell' || cmd.type === 'cast_permanent') ruchy.push(`rzut:${cmd.objectId}`);
      else if (cmd.type === 'declare_attackers') ruchy.push('atak');
      else if (cmd.type === 'activate_ability') ruchy.push('aktywnosc');
      run(s, cmd);
    } else {
      const c = choices(s);
      run(s, c.find((x) => x.type === 'pass_priority') ?? c.find((x) => x.type === 'declare_blockers') ?? c[0]);
    }
  }
  return ruchy;
}

function scena({ noble = true, landsTotal = 7 } = {}) {
  const s = game({ step: 'main1' });
  lands(s, 2, 'basic-mountain', 'p1');
  lands(s, landsTotal - 2, 'basic-swamp', 'p1');
  if (noble) put(s, 'noble', 'malevolent-noble', 'p1');
  else put(s, 'noble', 'hill-giant', 'p1');
  put(s, 'akt', 'act-of-treason', 'p1', 'hand');
  put(s, 'ainok', 'ainok-tracker', 'p1', 'hand');
  creature(s, 'wrog', 'p2', { power: 5, toughness: 5, manaCost: 5 });
  return s;
}

const wrogWGrobu = (s) => {
  // Obiekt w grobie ma nowe ID (CR 400.7) — szukamy po karcie i właścicielu.
  const w = [...s.objects.values()].find((o) => o.cardId === 'maritime-guard' && o.ownerId === 'p2');
  return w?.zone === 'graveyard';
};
const licznikiNoble = (s) => s.objects.get('noble')?.counters?.['+1/+1'] ?? 0;

test('E3: rzut przed walką nie zjada many na poświęcenie pożyczonego atakującego po walce', () => {
  const s = scena();
  const ruchy = dograj(s);
  assert.ok(ruchy.includes('atak'), `kontrola pozytywna: bot atakuje przejętym, ruchy: ${ruchy.join(' | ')}`);
  const rzutAinok = ruchy.indexOf('rzut:ainok');
  const atak = ruchy.indexOf('atak');
  assert.ok(rzutAinok === -1 || rzutAinok > atak,
    `morph nie może wejść przed walką kosztem rezerwy many (ruchy: ${ruchy.join(' | ')})`);
  assert.ok(licznikiNoble(s) >= 1, `poświęcenie po walce doszło do skutku (licznik na Noble), ruchy: ${ruchy.join(' | ')}`);
  assert.ok(wrogWGrobu(s), 'przejęty wróg skończył w grobie właściciela zamiast wrócić na pole p2');
});

test('E3 anty: bez płatnego poświęcenia w arsenale morph przed walką nadal wchodzi', () => {
  const s = scena({ noble: false });
  const ruchy = dograj(s);
  const rzutAinok = ruchy.indexOf('rzut:ainok');
  const atak = ruchy.indexOf('atak');
  assert.ok(atak > -1 && rzutAinok > -1 && rzutAinok < atak,
    `bez planu poświęcenia nic nie wstrzymuje rzutu przed walką (ruchy: ${ruchy.join(' | ')})`);
});

test('E3 kontrola: przy 8 landach morph przed walką nie łamie rezerwy — obie rzeczy naraz', () => {
  const s = scena({ landsTotal: 8 });
  const ruchy = dograj(s);
  const rzutAinok = ruchy.indexOf('rzut:ainok');
  const atak = ruchy.indexOf('atak');
  assert.ok(rzutAinok > -1 && atak > -1 && rzutAinok < atak,
    `rezerwa niezwiązana nie blokuje rzutu (ruchy: ${ruchy.join(' | ')})`);
  assert.ok(licznikiNoble(s) >= 1 && wrogWGrobu(s),
    `i aktywizacja po walce też zachodzi (ruchy: ${ruchy.join(' | ')})`);
});
