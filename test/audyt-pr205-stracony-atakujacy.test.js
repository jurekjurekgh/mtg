/**
 * Audyt PR #205 (2026-12-23), trzy znaleziska wokół „stwora straconego”:
 *  F1 — zablokowany ATAKUJĄCY ginący za nic nie był stracony (bloker był),
 *       a opłacalna ofiara i tak przegrywała z `resolve_combat` (50 pkt);
 *  F2 — własny stwór pod własnym Act of Treason uchodził za pożyczonego;
 *  F3 — czasowa kontrola wracała do WŁAŚCICIELA zamiast do poprzedniego
 *       kontrolera (CR 110.2, 514.2).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachAuraToCreature } from '../src/engine/attachments.js';
import { addMana, castCmd, choices, creature, decide, game, pass, playerView, put, run } from './helpers/pmssb58.js';

const cialo = (n, patch = {}) => ({ power: n, toughness: n, manaCost: n, ...patch });
const doOferty = (s, typ) => {
  for (let i = 0; i < 30 && !choices(s).some((c) => c.type === typ); i += 1) pass(s);
  return choices(s).find((c) => c.type === typ);
};
const NIC = () => {};
/** Mój `mój` zablokowany przez `wróg`, obok stoi zdrowe 1/1; bot decyduje po blokach. */
function poBloku(cardId, { zone = 'battlefield', mana = 2, kolory = ['B', 'G'], moj = cialo(2), wrog = cialo(5), scena = NIC, poBlokach = NIC, karta = null }) {
  const s = game({ step: 'main1' });
  if (karta) put(s, 'moj', karta, 'p1', 'battlefield', { summoningSickness: false });
  else creature(s, 'moj', 'p1', moj);
  creature(s, 'zdrowy', 'p1', cialo(1));
  creature(s, 'wrog', 'p2', wrog);
  put(s, 'zrodlo', cardId, 'p1', zone, zone === 'battlefield' ? { summoningSickness: true } : {});
  scena(s);
  doOferty(s, 'declare_attackers');
  run(s, { type: 'declare_attackers', playerId: 'p1', attackers: ['moj'], attackerIds: ['moj'] });
  run(s, { ...doOferty(s, 'declare_blockers'), assignments: { moj: ['wrog'] } });
  addMana(s, 'p1', mana, { colors: kolory });
  if (s.turn.priorityPlayerId !== 'p1') pass(s);
  poBlokach(s);
  assert.ok(choices(s, 'p1').some((c) => c.type === 'resolve_combat'), 'scena: tuż przed obrażeniami');
  const { cmd } = decide(s, { playerId: 'p1', randomness: 0 });
  if (cmd.type === 'activate_ability') return cmd.sacrificeCreatureId ?? 'siebie';
  return cmd.type === 'cast_spell' ? cmd.sacrificeTargetId : cmd.type;
}

const ZDOLNOSCI = [['malevolent-noble', {}], ['kheru-dreadmaw', {}],
  ['village-rites', { zone: 'hand', mana: 1, kolory: ['B'] }]];
for (const [karta, opcje] of ZDOLNOSCI) {
  test(`F1: ${karta} oddaje atakującego, który zginie za nic, przed obrażeniami`, () => {
    assert.equal(poBloku(karta, opcje), 'moj');
  });
  test(`F1 anty: ${karta} nie oddaje atakującego, który coś jeszcze zrobi`, () => {
    // wymiana, przebicie i życie — ciało pracuje; przeżywający nie jest stracony
    for (const [opis, moj, wrog] of [
      ['wymiana', cialo(3), cialo(3)],
      ['trample', { ...cialo(4), keywords: ['trample'] }, { power: 5, toughness: 3, manaCost: 5, keywords: ['indestructible'] }],
      ['lifelink', { ...cialo(2), keywords: ['lifelink'] }, cialo(5)],
      ['przeżywa', cialo(5), cialo(2)],
    ]) assert.notEqual(poBloku(karta, { ...opcje, moj, wrog }), 'moj', opis);
  });
}

test('F1: przejęty atakujący, który zginie za nic, nie czeka na koniec walki', () => {
  const scena = (s) => s.objects.set('moj', Object.freeze({ ...s.objects.get('moj'),
    ownerId: 'p2', tempControlUntilTurn: s.turn.number, tempControlOwner: 'p2' }));
  assert.equal(poBloku('malevolent-noble', { scena }), 'moj');
  assert.equal(poBloku('malevolent-noble', { scena, moj: cialo(3), wrog: cialo(3) }), 'resolve_combat', 'wymiana: jeszcze walczy');
});

test('F1: Dawntreader Elk, który zginie za nic, poświęca się po ląd', () => {
  assert.equal(poBloku('basic-swamp', { zone: 'graveyard', mana: 1, kolory: ['G'], karta: 'dawntreader-elk' }), 'siebie');
});

test('F1 anty: ochrona zyskana po blokach ratuje atakującego, więc nie jest stracony', () => {
  const poBlokach = (s) => s.objects.set('moj', Object.freeze({ ...s.objects.get('moj'), protectionFromColors: ['U'] }));
  assert.equal(poBloku('malevolent-noble', { wrog: cialo(5, { colors: ['U'] }), poBlokach }), 'resolve_combat');
});

test('F1: Bloodfire Infusion oddaje ginącego nosiciela, gdy zmiecie wrogie stwory', () => {
  const scena = (s) => {
    put(s, 'infuzja', 'bloodfire-infusion', 'p1');
    attachAuraToCreature(s, 'infuzja', 'moj');
    creature(s, 'x', 'p2', cialo(2)); creature(s, 'y', 'p2', cialo(2));
  };
  const opcje = { zone: 'graveyard', mana: 1, kolory: ['R'], scena };
  assert.equal(poBloku('basic-mountain', opcje), 'siebie');
});

test('F2: własny stwór odkręcony Act of Treason nie jest pożyczony ani stracony', () => {
  const s = game({ step: 'main2' });
  creature(s, 'duzy', 'p1', cialo(5, { tapped: true }));
  put(s, 'akt', 'act-of-treason', 'p1', 'hand');
  put(s, 'noble', 'malevolent-noble', 'p1');
  addMana(s, 'p1', 5, { colors: ['R', 'B'] });
  run(s, castCmd(playerView(s, 'p1'), 'akt', ['duzy']));
  for (let i = 0; i < 4 && s.zones.stack.length; i += 1) pass(s);
  assert.equal(s.objects.get('duzy').tapped, false, 'czar zadziałał');
  assert.equal(playerView(s, 'p1').zones.battlefield.find((o) => o.id === 'duzy').tempControlUntilEOT, undefined);
  assert.notEqual(decide(s, { randomness: 0 }).cmd.type, 'activate_ability');
});

/** p2 rzuca Act of Treason na `cel`, tura dobiega końca; zwraca kontrolera i zdarzenia z cleanupu. */
function poAkcie(patch, wTrakcie = NIC) {
  const s = game({ step: 'main1', active: 'p2' });
  creature(s, 'cel', patch.controllerId ?? 'p1', cialo(3, patch));
  put(s, 'akt', 'act-of-treason', 'p2', 'hand');
  addMana(s, 'p2', 3, { colors: ['R'] });
  run(s, castCmd(playerView(s, 'p2'), 'akt', ['cel']));
  for (let i = 0; i < 4 && s.zones.stack.length; i += 1) pass(s);
  assert.equal(s.objects.get('cel').controllerId, 'p2');
  wTrakcie(s);
  const od = s.events.length;
  for (let i = 0; i < 60 && s.turn.activePlayerId === 'p2'; i += 1) {
    const c = choices(s);
    run(s, c.find((x) => x.type === 'pass_priority') ?? c.find((x) => x.type === 'declare_attackers')
      ?? c.find((x) => x.type !== 'concede'));
  }
  assert.equal(s.turn.activePlayerId, 'p1', 'tura minęła');
  return { kto: s.objects.get('cel').controllerId, zmiany: s.events.slice(od).filter((e) => e.type === 'control_changed') };
}

test('F3: po czasowej kontroli stwór wraca do poprzedniego kontrolera, nie do właściciela (CR 110.2)', () => {
  const wskrzeszony = poAkcie({ controllerId: 'p1', ownerId: 'p2' });
  assert.equal(wskrzeszony.kto, 'p1');
  assert.equal(wskrzeszony.zmiany.length, 1);
  assert.notEqual(wskrzeszony.zmiany[0].toOwner, true, 'nie wrócił do właściciela');
  const zwykly = poAkcie({ controllerId: 'p1', ownerId: 'p1' });
  assert.equal(zwykly.kto, 'p1');
  assert.equal(zwykly.zmiany[0].toOwner, true);
});

test('F3: czasowa kontrola nad własnym stworem niczego nie zmienia i nie ogłasza', () => {
  const s = poAkcie({ controllerId: 'p2', ownerId: 'p2' });
  assert.equal(s.kto, 'p2');
  assert.deepEqual(s.zmiany, []);
});

test('F3: późniejsze „każdy przejmuje swoje stwory” przeżywa koniec czasowej kontroli', () => {
  const trostani = poAkcie({ controllerId: 'p1', ownerId: 'p2' }, (s) => {
    // p2 jest właścicielem i czasowym kontrolerem; Trostani p2 daje mu kontrolę na stałe.
    put(s, 'tros', 'trostani-discordant', 'p2');
  });
  assert.equal(trostani.kto, 'p2');
  // p1 jest właścicielem, p2 pożyczył: wraca już w kroku końcowym i cleanup go nie rusza.
  const oddany = poAkcie({ controllerId: 'p1', ownerId: 'p1' }, (s) => put(s, 'tros', 'trostani-discordant', 'p2'));
  assert.equal(oddany.kto, 'p1');
  assert.equal(oddany.zmiany.length, 1, 'jedna zmiana kontroli');
  // stwór p1 na stałe u p2, odkręcony własnym Act of Treason: też wraca do p1 na dobre.
  assert.equal(poAkcie({ controllerId: 'p2', ownerId: 'p1' }, (s) => put(s, 'tros', 'trostani-discordant', 'p2')).kto, 'p1');
});
