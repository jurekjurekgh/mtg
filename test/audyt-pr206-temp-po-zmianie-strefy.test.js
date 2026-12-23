/**
 * Audyt PR #206, znalezisko F-A (2026-12-23): pola czasowej kontroli
 * (`tempControlUntilTurn/tempControlOwner`) przeżywały zmianę strefy.
 * CR 400.7: "An object that moves from one zone to another becomes a new
 * object with no memory of, or relation to, its previous existence."
 * CR 611.2c: zbiór obiektów efektu ciągłego ustala się, gdy efekt się
 * zaczyna — nowy obiekt po zmianie strefy nie jest jego członkiem.
 * Scena na realnych zaklęciach: przeciwnik przejmuje stwora działającego
 * pod cudzą kontrolą (Act of Treason), odbija go do ręki właściciela
 * (Force Away) i właściciel rzuca go ponownie w tej samej turze.
 * W cleanupie stwor ma zostać u właściciela — nie wracać do gracza,
 * który tylko wcześniej trzymał go czasowo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { addMana, castCmd, choices, creature, game, pass, playerView, put, run } from './helpers/pmssb58.js';

test('F-A: odbicie do ręki i ponowny rzut w tej samej turze kasują czasową kontrolę (CR 400.7)', () => {
  const s = game({ step: 'main1', active: 'p2' });
  // Należy do p2, ale wszedł pod kontrolą p1 (np. wskrzeszony przez p1 z grobu p2).
  creature(s, 'cel', 'p1', { power: 3, toughness: 3, manaCost: 3, ownerId: 'p2' });
  put(s, 'akt', 'act-of-treason', 'p2', 'hand');
  put(s, 'odbijak', 'force-away', 'p1', 'hand');
  addMana(s, 'p2', 3, { colors: ['R'] });
  addMana(s, 'p1', 2, { colors: ['U'] });

  run(s, castCmd(playerView(s, 'p2'), 'akt', ['cel']));
  for (let i = 0; i < 6 && s.zones.stack.length; i += 1) pass(s);
  assert.equal(s.objects.get('cel').controllerId, 'p2', 'kontrola pozytywna: przejęcie doszło do skutku');
  assert.equal(s.objects.get('cel').tempControlOwner, 'p1', 'kontrola pozytywna: znacznik poprzedniego kontrolera');

  if (s.turn.priorityPlayerId !== 'p1') pass(s);
  run(s, castCmd(playerView(s, 'p1'), 'odbijak', ['cel']));
  for (let i = 0; i < 8 && s.zones.stack.length; i += 1) {
    const decyzja = choices(s).find((c) => String(c.type).startsWith('resolve_'));
    if (decyzja) { run(s, decyzja); continue; }
    pass(s);
  }
  const wRece = [...s.objects.values()].find((o) => o.zone === 'hand' && o.cardId === 'maritime-guard');
  assert.ok(wRece, 'stwor wrócił do ręki właściciela');
  assert.equal(wRece.controllerId, 'p2');
  assert.equal(wRece.tempControlUntilTurn ?? null, null, 'zmiana strefy = nowy obiekt (CR 400.7): pola czasowej kontroli znikają');
  assert.equal(wRece.tempControlOwner ?? null, null);

  while (s.turn.priorityPlayerId !== 'p2') pass(s);
  addMana(s, 'p2', 3, { colors: ['U'] });
  const oferta = choices(s, 'p2').filter((c) => c.type === 'cast_permanent' && c.objectId === wRece.id);
  assert.equal(oferta.length, 1, 'kontrola pozytywna: właściciel może rzucić stwora ponownie');
  run(s, oferta[0]);
  for (let i = 0; i < 6 && s.zones.stack.length; i += 1) pass(s);

  const naPolu = [...s.objects.values()].find((o) => o.zone === 'battlefield' && o.cardId === 'maritime-guard');
  assert.ok(naPolu, 'stwor po ponownym rzucie jest na polu bitwy');
  assert.equal(naPolu.controllerId, 'p2', 'nowy obiekt: kontroler = rzucający');
  assert.equal(
    playerView(s, 'p2').zones.battlefield.find((o) => o.id === naPolu.id)?.tempControlUntilEOT,
    undefined,
    'widok nie może flagować nowego obiektu jako pożyczonego',
  );

  for (let i = 0; i < 80 && s.turn.activePlayerId === 'p2'; i += 1) {
    const c = choices(s);
    const cmd = c.find((x) => x.type === 'pass_priority')
      ?? c.find((x) => x.type === 'declare_attackers')
      ?? c.find((x) => x.type !== 'concede');
    assert.ok(cmd, 'tura p2 ma zawsze legalną komendę');
    run(s, cmd);
  }
  assert.equal(s.turn.activePlayerId, 'p1', 'tura minęła (cleanup wykonany)');
  assert.equal(
    [...s.objects.values()].find((o) => o.zone === 'battlefield' && o.cardId === 'maritime-guard')?.controllerId,
    'p2',
    'cleanup nie oddaje na powrót rzuconego stwora graczowi sprzed zmiany strefy',
  );
});
