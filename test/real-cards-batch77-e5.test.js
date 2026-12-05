// Batch 77 / E5 (kolekcja 689, właściciel 2026-12-05): Ogre Geargrabber.
// Plan: docs/plans/PLAN_2026-12-05-batch77-kart.md. Oracle i rulingi:
// docs/cards/scryfall-ogre-geargrabber.json. Sceny REALNE: obiekty przez
// createCardDeck, akcje z playerView(...).legalCommands + execute.
//
// Źródła reguł (ADR 0030, CR 2026-11-06 z mirrora nwgarne/mtg-data):
// - CR 301.5d: „An Equipment's controller is separate from the equipped
//   creature's controller; the two need not be the same. Changing control of
//   the creature doesn't change control of the Equipment, and vice versa.\"
// - CR 701.3b: „If an effect tries to attach an Aura, Equipment, or
//   Fortification to an object or player it can't be attached to, the Aura,
//   Equipment, or Fortification doesn't move.\"
// - CR 701.3d: „To \"unattach\" an Equipment from a creature means to move it
//   away from that creature so the Equipment is on the battlefield but is not
//   equipping anything.\"
// - CR 603.7b: „A delayed triggered ability will trigger only once—the next
//   time its trigger event occurs—unless it has a stated duration\".
// - CR 603.7c: „if that object is no longer in the zone it's expected to be in
//   at the time the delayed triggered ability resolves, the ability won't
//   affect it.\"
// - CR 514.2: „all damage marked on permanents … is removed and all \"until end
//   of turn\" and \"this turn\" effects end.\"; CR 514.3a: „… those triggered
//   abilities are put on the stack, then the active player gets priority. …
//   Once the stack is empty and all players pass in succession, another
//   cleanup step begins.\"
// - Rulingi 2011-01-01 (4): przypięcie niemożliwe → kontrola zostaje;
//   „whenever equipped creature attacks\" się nie odpala; opóźniony trigger
//   odpala przy KAŻDEJ utracie kontroli i odczepia od dowolnego stwora, także
//   gdy Geargrabbera już nie ma; w cleanupie trigger idzie na stos i po nim
//   zaczyna się kolejny cleanup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createCardDeck } from '../src/cards/materialize.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { jumpToStep } from '../src/engine/turn.js';
import { effectivePower, effectiveToughness, effectiveKeywords } from '../src/engine/permanents.js';
import { attachEquipmentToCreature } from '../src/engine/attachments.js';
import { rulesText } from '../src/table/render.js';
import { describeGameEvent } from '../src/table/session.js';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

const registry = createCardRegistry();
function game(step = 'declare_attackers', active = 'p1') {
  const state = createGameState({ seed: 77, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, step, active);
  state.turn.activePlayerId = state.turn.priorityPlayerId = active;
  return state;
}
function put(s, id, cardId, zone = 'battlefield', player = 'p1', patch = {}) {
  const [e] = createCardDeck({ cardIds: [cardId], ownerId: player, registry });
  const { id: _i, instanceId: _n, cardId: _c, ownerId: _o, controllerId: _k, zone: _z, objectId: _b, ...rest } = e;
  const { attachedTo, ...fields } = patch;
  addObject(s, { id, instanceId: `i-${id}`, cardId, ownerId: player, controllerId: player, zone, ...rest, ...fields });
  // Pola spoza kontraktu addObject: choroba przywołania i przypięcie (realny
  // helper silnika — ten sam co equip).
  if (zone === 'battlefield') s.objects.set(id, Object.freeze({ ...s.objects.get(id), summoningSickness: false }));
  if (attachedTo) attachEquipmentToCreature(s, id, attachedTo);
}
const commands = (s, p = 'p1') => playerView(s, p).legalCommands;
function exec(s, cmd) { assert.ok(cmd, 'komenda w ofercie'); const r = execute(s, cmd); assert.ok(r.ok, r.reason); return r; }
function attack(s, ids = ['ogre']) {
  return exec(s, commands(s).find((c) => c.type === 'declare_attackers' && c.attackerIds.length === ids.length && ids.every((id) => c.attackerIds.includes(id))));
}
const targetChoices = (s, p = 'p1') => commands(s, p).filter((c) => c.type === 'resolve_trigger_target');
/** Cel triggera: decyzja (≥2 kandydatów) albo auto-wybór jedynego (Znalezisko A). */
function chooseTarget(s, id) {
  const offers = targetChoices(s);
  if (offers.length) { exec(s, offers.find((c) => c.targetId === id)); return; }
  const top = s.objects.get(s.zones.stack.at(-1));
  assert.deepEqual(top?.triggerEntry?.targets, [id], 'jedyny kandydat wybrany automatycznie');
}
function passOnce(s) { return exec(s, commands(s, s.turn.priorityPlayerId).find((c) => c.type === 'pass_priority')); }
function resolveStack(s) { for (let i = 0; i < 20 && s.zones.stack.length; i++) passOnce(s); }
/** Przepychanie gry aż do warunku (bez blokowania; decyzje celu wg `pick`). */
function advanceUntil(s, done, max = 80) {
  for (let i = 0; i < max && !done(s); i++) {
    const p = s.turn.priorityPlayerId;
    const cmds = commands(s, p);
    const block = cmds.find((c) => c.type === 'declare_blockers' && (c.blocks ?? c.assignments ?? []).length === 0) ?? cmds.find((c) => c.type === 'declare_blockers');
    const pass = cmds.find((c) => c.type === 'pass_priority');
    exec(s, pass ?? block ?? cmds[0]);
  }
  assert.ok(done(s), 'warunek osiągnięty');
}
/** Scena: mój Geargrabber + wrogi stwór z przypiętym Brawler's Plate. */
function scene({ plateOn = 'bear', extra = [] } = {}) {
  const s = game();
  put(s, 'ogre', 'ogre-geargrabber');
  put(s, 'bear', 'highland-game', 'battlefield', 'p2');
  put(s, 'plate', 'brawlers-plate', 'battlefield', 'p2', plateOn ? { attachedTo: plateOn } : {});
  for (const [id, cardId, owner = 'p2', patch = {}] of extra) put(s, id, cardId, 'battlefield', owner, patch);
  for (let i = 0; i < 5; i++) { put(s, `l1-${i}`, 'basic-mountain', 'library', 'p1'); put(s, `l2-${i}`, 'basic-plains', 'library', 'p2'); }
  return s;
}
const ogre = (s) => s.objects.get('ogre');
const plate = (s) => s.objects.get('plate');

test('Batch77/E5: Ogre Geargrabber — dane zgodne z drukiem SOM #99, plan 1:1, 4 rulingi w snapshocie', () => {
  const def = registry.get('ogre-geargrabber');
  const snap = JSON.parse(fs.readFileSync('docs/cards/scryfall-ogre-geargrabber.json', 'utf8'));
  assert.equal(snap.set, 'som'); assert.equal(snap.collector_number, '99');
  assert.equal(snap.rulings.length, 4, 'ADR 0028');
  assert.equal(def.oracleText, snap.oracle_text);
  assert.equal(def.plan, 'Mirrodin'); assert.equal(def.artId, 689);
  assert.equal(MANA_COSTS['ogre-geargrabber'], '{4}{R}{R}'); assert.equal(def.manaCost, snap.cmc);
  assert.deepEqual([def.power, def.toughness], [Number(snap.power), Number(snap.toughness)]);
  assert.deepEqual(def.subtypes, ['Ogre', 'Warrior']);
  assert.deepEqual(def.support, { status: 'supported', limitations: [] });
  assert.ok(def.imageUri.includes(snap.image_uris.large.split('/').at(-1).split('?')[0]));
});

test('689: atak — cel to WYŁĄCZNIE Equipment przeciwnika; przejęcie bez untap/haste, przypięcie do Geargrabbera, bonus sprzętu działa', () => {
  const s = scene({ extra: [['my-plate', 'brawlers-plate', 'p1'], ['their-art', 'entrancing-lyre']] });
  attack(s);
  // Jedyny legalny kandydat (wrogi Equipment) — wybór automatyczny; mój
  // sprzęt i wrogi artefakt niebędący Equipmentem nie są celami.
  assert.equal(targetChoices(s).length, 0);
  chooseTarget(s, 'plate');
  const tappedBefore = plate(s).tapped === true;
  resolveStack(s);
  assert.equal(plate(s).controllerId, 'p1', 'kontrola przejęta');
  assert.equal(plate(s).ownerId, 'p2');
  assert.equal(plate(s).attachedTo, 'ogre', 'przypięty do Geargrabbera');
  assert.equal(plate(s).tapped === true, tappedBefore, 'bez „untap it\"');
  assert.ok(!(plate(s).keywordGrants ?? []).includes('haste'), 'bez haste');
  assert.equal(effectivePower(ogre(s), s), 6); assert.equal(effectiveToughness(ogre(s), s), 6);
  assert.ok(effectiveKeywords(ogre(s), s).includes('trample'));
  assert.equal(effectivePower(s.objects.get('bear'), s), 2, 'wrogi nosiciel stracił bonus');
  assert.ok(s.combat.attackers.includes('ogre'), 'Geargrabber nadal atakuje');
});

test('689: bez wrogiego Equipmentu trigger nie ma celu — nic nie trafia na stos', () => {
  const s = game();
  put(s, 'ogre', 'ogre-geargrabber');
  put(s, 'my-plate', 'brawlers-plate', 'battlefield', 'p1');
  put(s, 'bear', 'highland-game', 'battlefield', 'p2');
  attack(s);
  assert.equal(targetChoices(s).length, 0);
  assert.equal(s.zones.stack.length, 0);
  assert.equal(s.pendingTriggerTargets.length, 0);
});

test('689 ruling: „whenever equipped creature attacks\" przejętego sprzętu NIE odpala (Geargrabber już atakuje)', () => {
  const s = game();
  put(s, 'ogre', 'ogre-geargrabber');
  put(s, 'bear', 'highland-game', 'battlefield', 'p2');
  put(s, 'sword', 'greatsword-of-tyr', 'battlefield', 'p2', { attachedTo: 'bear' });
  attack(s);
  chooseTarget(s, 'sword');
  resolveStack(s);
  assert.equal(s.objects.get('sword').attachedTo, 'ogre');
  assert.equal(s.objects.get('ogre').counters?.['+1/+1'] ?? 0, 0, 'brak licznika z triggera Greatsworda');
  assert.ok(!s.events.some((e) => e.type === 'ability_triggered' && e.trigger === 'equipped_creature_attacks'));
});

test('689 cleanup (CR 514.2/514.3a): kontrola wraca, opóźniony trigger idzie na stos, po nim sprzęt jest odczepiony u właściciela; potem kolejny cleanup i następna tura', () => {
  const s = scene();
  attack(s);
  chooseTarget(s, 'plate');
  resolveStack(s);
  assert.ok(s.delayedTriggers.some((d) => d.type === 'unattach_on_control_loss' && d.objectId === 'plate'));
  advanceUntil(s, (st) => st.turn.step === 'cleanup' && st.zones.stack.length > 0);
  assert.equal(plate(s).controllerId, 'p2', 'koniec „until end of turn\" w cleanupie');
  assert.equal(plate(s).attachedTo, 'ogre', 'do rozstrzygnięcia triggera wciąż przypięty (CR 301.5d — kontrolerzy mogą się różnić)');
  const top = s.objects.get(s.zones.stack.at(-1));
  assert.equal(top.triggerEntry.extra.delayedType, 'unattach_on_control_loss');
  assert.equal(top.controllerId, 'p1', 'kontroler opóźnionej zdolności = gracz, który stracił kontrolę');
  const turn = s.turn.number;
  passOnce(s); passOnce(s);
  assert.equal(s.zones.stack.length, 0);
  assert.equal(plate(s).attachedTo ?? null, null, 'odczepiony (CR 701.3d)');
  assert.equal(plate(s).zone, 'battlefield');
  assert.equal(s.turn.step, 'cleanup', 'po aktywności — kolejny cleanup, nie od razu następna tura');
  assert.equal(s.delayedTriggers.filter((d) => d.type === 'unattach_on_control_loss').length, 0, 'CR 603.7b: tylko raz');
  advanceUntil(s, (st) => st.turn.number === turn + 1);
  assert.equal(plate(s).controllerId, 'p2');
  assert.equal(plate(s).attachedTo ?? null, null);
});

test('689 ruling: Geargrabber zginął — opóźniony trigger i tak odczepia sprzęt (od dowolnego stwora, niezależnie od źródła)', () => {
  const s = scene();
  attack(s);
  chooseTarget(s, 'plate');
  resolveStack(s);
  // Inny efekt przenosi sprzęt na mojego innego stwora, potem Geargrabber ginie.
  put(s, 'mine', 'armored-skaab', 'battlefield', 'p1');
  s.objects.set('plate', Object.freeze({ ...plate(s), attachedTo: 'mine' }));
  s.objects.set('ogre', Object.freeze({ ...ogre(s), damage: 10 }));
  passOnce(s); // SBA po komendzie
  assert.equal(s.objects.get('ogre'), undefined, 'Geargrabber w grobie');
  advanceUntil(s, (st) => st.turn.step === 'cleanup' && st.zones.stack.length > 0);
  resolveStack(s);
  assert.equal(plate(s).controllerId, 'p2');
  assert.equal(plate(s).attachedTo ?? null, null, 'odczepiony od stwora, do którego był wtedy przypięty');
});

test('689 ruling: utrata kontroli WCZEŚNIEJ niż w cleanupie (inny efekt) → odczepienie wtedy; w cleanupie już nic', async () => {
  const { processTriggers } = await import('../src/engine/triggers.js');
  const s = scene();
  attack(s);
  chooseTarget(s, 'plate');
  resolveStack(s);
  // Inny efekt oddaje kontrolę rywalowi (np. jego „gain control\"): stan
  // silnika po zmianie kontroli + zdarzenie `control_changed`, które skanuje
  // processTriggers (ta sama ścieżka co po każdej komendzie).
  s.objects.set('plate', Object.freeze({ ...plate(s), controllerId: 'p2', tempControlUntilTurn: null, tempControlOwner: null }));
  const lost = { type: 'control_changed', objectId: 'plate', cardId: 'brawlers-plate', controllerId: 'p2', fromControllerId: 'p1' };
  s.events.push(lost);
  processTriggers(s, [lost]);
  assert.equal(s.zones.stack.length, 1, 'opóźniony trigger na stosie od razu po utracie');
  resolveStack(s);
  assert.equal(plate(s).attachedTo ?? null, null, 'odczepiony od razu');
  assert.equal(s.delayedTriggers.filter((d) => d.type === 'unattach_on_control_loss').length, 0, 'CR 603.7b: zużyty');
  advanceUntil(s, (st) => st.turn.step === 'cleanup');
  assert.equal(s.zones.stack.length, 0, 'w cleanupie nic więcej (brak czasowej kontroli i brak wpisu)');
});

test('689 ruling + CR 701.3b: przypięcie niemożliwe (Geargrabber opuścił pole przed rozstrzygnięciem) — kontrola i tak przejęta', () => {
  const s = scene();
  attack(s);
  chooseTarget(s, 'plate');
  // W odpowiedzi Geargrabber znika (np. removal) — symulujemy przeniesieniem.
  s.objects.set('ogre', Object.freeze({ ...ogre(s), damage: 10 }));
  passOnce(s);
  resolveStack(s);
  assert.equal(plate(s).controllerId, 'p1', 'przejęcie kontroli do końca tury mimo braku nosiciela');
  assert.equal(plate(s).attachedTo, 'bear', 'sprzęt się nie ruszył (CR 701.3b) — wciąż na wrogim stworze (CR 301.5d)');
});

test('689 CR 701.3b: Geargrabber z ochroną przed artefaktami — sprzęt się nie przypina (bez wyjątku), kontrola przejęta', () => {
  const s = scene();
  // Ochrona „do końca tury\" przed jakością (stan silnika, CR 702.16).
  s.untilEndOfTurnProtections = [{ objectIds: ['ogre'], quality: { kind: 'artifact' } }];
  attack(s);
  chooseTarget(s, 'plate');
  resolveStack(s);
  assert.equal(plate(s).controllerId, 'p1');
  assert.equal(plate(s).attachedTo, 'bear', 'nie można przypiąć — sprzęt się nie rusza');
});

test('689 pin Awaken the Sleeper: domyślny wariant nadal odkręca i daje haste (tylko stwory)', () => {
  const def = registry.get('awaken-the-sleeper');
  const eff = def.spell.effects.find((e) => e.type === 'gain_control_until_end_of_turn');
  assert.ok(eff && eff.untapAndHaste !== false, 'Awaken: domyślne untap + haste');
});

test('689 etykiety: opis triggera, cel, log odczepienia i uzbrojenia', () => {
  const def = registry.get('ogre-geargrabber');
  const desc = rulesText({ cardId: def.id, controllerId: 'p1', abilities: def.abilities, keywords: [] });
  assert.match(desc, /przejmij kontrolę nad celem do końca tury/);
  assert.match(desc, /przyczep ekwipunek do tego stwora/);
  assert.match(desc, /gdy stracisz nad nim kontrolę — odczep go/);
  assert.doesNotMatch(desc, /odkręć|haste/);
  const helpers = { nameOf: (id) => registry.get(id)?.name ?? id, nameOfObject: (id) => id };
  assert.equal(describeGameEvent({ type: 'object_detached', objectId: 'plate', cardId: 'brawlers-plate', via: 'unattach', becameKind: 'artifact' }, helpers, { p1: 'Ty', p2: 'Rywal' }, { drugaOsoba: false }),
    "Brawler's Plate zostaje odczepiony i zostaje na polu bitwy");
});

test('689 bot: wybiera wrogi Equipment wg per-elementowej wartości (zysk na Geargrabberze + odebranie wrogiemu nosicielowi)', () => {
  const s = game();
  put(s, 'ogre', 'ogre-geargrabber');
  put(s, 'bear', 'highland-game', 'battlefield', 'p2');
  put(s, 'bear2', 'highland-game', 'battlefield', 'p2');
  put(s, 'plate', 'brawlers-plate', 'battlefield', 'p2', { attachedTo: 'bear' });
  put(s, 'loose', 'brawlers-plate', 'battlefield', 'p2');
  attack(s);
  const view = playerView(s, 'p1');
  const bot = createHeuristicBot({ seed: 689 });
  const sc = Object.fromEntries(targetChoices(s).map((c) => [c.targetId, bot.scoreOf(view, c)]));
  assert.ok(sc.plate > sc.loose, `przypięty do wroga = zysk + odebranie (${JSON.stringify(sc)})`);
  assert.ok(sc.loose > 30, 'luźny sprzęt nadal wart tyle, ile daje Geargrabberowi');
  assert.equal(bot.chooseCommand(view).targetId, 'plate');
});
