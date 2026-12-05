// PMSSB-94 (Batch 77, karty 686–696) — osąd pro-playera MOMENTU zagrania.
//
// Raport: docs/audits/PMSSB94_BATCH77_OSAD_2026-12-05.md
// Sonda:  tools/pmssb94-batch77-sonda.mjs (realne lądy, oferty wykonane na klonie)
// PRZED:  tools/pmssb94-batch77-przed.json   PO: tools/pmssb94-batch77-po.json
//
// Każdy finding ma: (1) decyzję pro-playera przy domyślnych parametrach,
// (2) pokrętło ×0 przywracające zmierzoną decyzję PRZED (dowód, że to ta
// zmiana ją niesie — M429), (3) anty-over-fix: najbliższy wariant, w którym
// stara decyzja była poprawna, zostaje bez zmian.
//
// Reguły cytowane w komentarzach kodu (ADR 0030, CR 2026-11-06):
//  - CR 601.2i / 603.4 — trigger „when you cast", intervening-if (Drowner);
//  - CR 701.19a — regeneracja zastępuje ZNISZCZENIE (Kathari);
//  - CR 502.3 / 513.1 — untap / end step (powrót z grobu „tapped");
//  - CR 704.5a / 704.5b — przegrana przy 0 życia / dobraniu z pustej biblioteki;
//  - CR 509.1 — deklaracja blokujących po rozstrzygnięciu triggerów ataku.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pomiar } from '../tools/pmssb94-batch77-sonda.mjs';

const scena = (id, params) => pomiar({ scen: id, params })[0];
const akcje = (wynik) => wynik.decyzje.map((d) => d.wybor).filter((c) => c.type !== 'pass_priority');
const pierwszaAkcja = (wynik) => akcje(wynik)[0] ?? { type: 'pass_priority' };
const ile = (lista, cardId) => lista.filter((x) => x === cardId).length;

// --- F1: Drowner of Truth — {C} ze Spawna PRZED rzutem -----------------------
test('PMSSB-94/F1: 7 lądów + Spawn — Spawn na {C} przed rzutem, trigger daje dwa Spawny', () => {
  const w = scena('DRW-03');
  const [pierwsza, druga] = akcje(w);
  assert.equal(pierwsza.type, 'activate_ability', 'najpierw mana ze Spawna');
  assert.equal(druga.type, 'cast_permanent');
  assert.equal(druga.objectId, 'dr');
  assert.ok(w.po.poleP1.includes('drowner-of-truth'));
  assert.equal(ile(w.po.poleP1, 'token_eldrazi_spawn'), 2, '−1 poświęcony +2 z triggera');
});

test('PMSSB-94/F1 ×0: colorlessCastRewardLeadOn=0 przywraca rzut auto-tapem (1 Spawn, brak triggera)', () => {
  const w = scena('DRW-03', { colorlessCastRewardLeadOn: 0 });
  assert.equal(pierwszaAkcja(w).type, 'cast_permanent');
  assert.equal(ile(w.po.poleP1, 'token_eldrazi_spawn'), 1);
});

test('PMSSB-94/F1 anty-over-fix: bez źródła {C} rzut jak dawniej; 6 lądów + Spawn bez zmian', () => {
  const bez = scena('DRW-04');
  assert.deepEqual(pierwszaAkcja(bez), { type: 'cast_permanent', objectId: 'dr' });
  const szesc = scena('DRW-05');
  assert.equal(akcje(szesc)[0].type, 'activate_ability');
  assert.equal(ile(szesc.po.poleP1, 'token_eldrazi_spawn'), 2);
});

// --- F2: Skeletal Kathari — regeneracja ofiarą = wymiana ciał ---------------
test('PMSSB-94/F2: Shock na Kathari, jedyna ofiara Rhox 5/4 — bot nie regeneruje', () => {
  const w = scena('KAT-02');
  assert.equal(pierwszaAkcja(w).type, 'pass_priority');
  const opcje = w.decyzje[0].opcje;
  const samaSiebie = opcje.find((o) => o.cmd === 'activate_ability(kat#0+sac:kat)');
  assert.ok(samaSiebie && samaSiebie.score < 0, 'ofiara chronionego obiektu niczego nie ratuje');
  assert.ok(w.po.poleP1.includes('security-rhox'));
});

test('PMSSB-94/F2 ×0: regenSacrificeSwapCapOn=0 przywraca ofiarę samej Kathari', () => {
  const w = scena('KAT-02', { regenSacrificeSwapCapOn: 0 });
  assert.deepEqual(pierwszaAkcja(w), { type: 'activate_ability', objectId: 'kat', abilityIndex: 0, sacrificeCreatureId: 'kat' });
});

test('PMSSB-94/F2 anty-over-fix: ze Spawnem 0/1 regeneracja nadal ratuje Kathari; bez zagrożenia — brak aktywacji', () => {
  const w = scena('KAT-01');
  const a = pierwszaAkcja(w);
  assert.equal(a.type, 'activate_ability');
  assert.equal(a.objectId, 'kat');
  assert.match(a.sacrificeCreatureId, /^token-/);
  assert.equal(pierwszaAkcja(scena('KAT-03')).type, 'pass_priority');
});

// --- F3: Retrofitted Transmogrant — powrót z grobu w end stepie rywala --------
test('PMSSB-94/F3: end step przeciwnika, 4 wolne lądy — Transmogrant wraca', () => {
  assert.deepEqual(pierwszaAkcja(scena('TRN-02')), { type: 'activate_ability', objectId: 'trn', abilityIndex: 0 });
});

test('PMSSB-94/F3 ×0: graveyardReturnLastingOn=0 przywraca pass', () => {
  assert.equal(pierwszaAkcja(scena('TRN-02', { graveyardReturnLastingOn: 0 })).type, 'pass_priority');
});

test('PMSSB-94/F3 anty-over-fix: moja main 1 — czekamy (stwór i tak wejdzie tapnięty)', () => {
  const w = scena('TRN-01');
  assert.equal(pierwszaAkcja(w).type, 'pass_priority');
  assert.ok(w.decyzje[0].opcje.find((o) => o.cmd === 'activate_ability(trn#0)').score < 0);
});

// --- F4: Dawnhand Eulogist — warunek Elfa i letalny drenaż -----------------
test('PMSSB-94/F4a: biblioteka 2, rywal 2 życia, Elf w grobie — rzut wygrywa', () => {
  assert.deepEqual(pierwszaAkcja(scena('DAW-03')), { type: 'cast_permanent', objectId: 'daw' });
});

test('PMSSB-94/F4a ×0: lethalDrainOverridesLibraryFloorOn=0 przywraca weto', () => {
  assert.equal(pierwszaAkcja(scena('DAW-03', { lethalDrainOverridesLibraryFloorOn: 0 })).type, 'pass_priority');
});

test('PMSSB-94/F4a anty-over-fix: biblioteka 2 przy 20 życiach rywala — weto zostaje', () => {
  const w = scena('DAW-02');
  assert.equal(pierwszaAkcja(w).type, 'pass_priority');
  assert.equal(w.decyzje[0].opcje.find((o) => o.cmd === 'cast_permanent(daw)').score, Number.NEGATIVE_INFINITY);
});

test('PMSSB-94/F4b: drenaż liczony tylko, gdy Elf JEST w grobie (różnica wyceny = wkład drenażu)', () => {
  const z = scena('DAW-01').decyzje[0];
  const bez = scena('DAW-04').decyzje[0];
  assert.equal(z.wybor.type, 'cast_permanent');
  assert.equal(bez.wybor.type, 'cast_permanent', '3/3 menace za 4 nadal warto rzucić');
  assert.ok(z.score - bez.score > 5, `z Elfem ${z.score}, bez ${bez.score}`);
  const bezOff = scena('DAW-04', { subtypeGraveyardConditionOn: 0 }).decyzje[0];
  assert.equal(bezOff.score, z.score, '×0: warunek ignorowany jak PRZED (ta sama wycena)');
});

// --- F5: Time Wipe — ocalenie stwora z ETB ---------------------------------
test('PMSSB-94/F5: Inspiring Bard (ETB) vs Hill Giant (równe ciała) — wraca Bard z przewagą wyceny', () => {
  const wybor = scena('TWP-04').decyzje.find((d) => d.wybor.type === 'resolve_sacrifice_choice');
  assert.equal(wybor.wybor.targetId, 'bard');
  const bard = wybor.opcje.find((o) => o.cmd === 'resolve_sacrifice_choice(bard)').score;
  const giant = wybor.opcje.find((o) => o.cmd === 'resolve_sacrifice_choice(hg)').score;
  assert.ok(bard > giant, `bard ${bard} > giant ${giant}`);
});

test('PMSSB-94/F5 ×0: wipeSaveEtbWeight=0 przywraca remis', () => {
  const wybor = scena('TWP-04', { wipeSaveEtbWeight: 0 }).decyzje.find((d) => d.wybor.type === 'resolve_sacrifice_choice');
  const bard = wybor.opcje.find((o) => o.cmd === 'resolve_sacrifice_choice(bard)').score;
  const giant = wybor.opcje.find((o) => o.cmd === 'resolve_sacrifice_choice(hg)').score;
  assert.equal(bard, giant);
});

// --- F6: Ogre Geargrabber — atak z przejęciem sprzętu ------------------------
test('PMSSB-94/F6: Ogre 4/4 przeciw 5/5 z Brawler\'s Plate — atak, trigger bierze Plate', () => {
  const w = scena('GEA-02');
  const atak = w.decyzje.find((d) => d.wybor.type === 'declare_attackers');
  assert.deepEqual(atak.wybor.attackerIds, ['ogre']);
  const cel = w.decyzje.find((d) => d.wybor.type === 'resolve_trigger_target');
  assert.equal(cel.wybor.targetId, 'plate');
  assert.ok(w.po.poleP1.includes('brawlers-plate'));
});

test('PMSSB-94/F6 ×0: attackStealEquipmentPumpOn=0 przywraca brak ataku', () => {
  const w = scena('GEA-02', { attackStealEquipmentPumpOn: 0 });
  const atak = w.decyzje.find((d) => d.wybor.type === 'declare_attackers');
  assert.deepEqual(atak.wybor.attackerIds, []);
});

// --- Pozycje OK bez zmian (strażnik regresji osądu) ------------------------
test('PMSSB-94: decyzje ocenione jako poprawne zostają (land drop MDFC, tryby Aim, Time Wipe, Oscorp, coven)', () => {
  assert.deepEqual(pierwszaAkcja(scena('DRW-01')), { type: 'play_land', objectId: 'dr', face: 'back' });
  assert.deepEqual(pierwszaAkcja(scena('DRW-02')), { type: 'play_land', objectId: 'f' });
  assert.equal(pierwszaAkcja(scena('AIM-01')).modeIndex, 0);
  assert.equal(pierwszaAkcja(scena('AIM-02')).modeIndex, 1);
  assert.equal(pierwszaAkcja(scena('AIM-03')).type, 'pass_priority');
  assert.equal(pierwszaAkcja(scena('TWP-01')).objectId, 'tw');
  assert.equal(pierwszaAkcja(scena('TWP-02')).type, 'pass_priority');
  assert.deepEqual(pierwszaAkcja(scena('OSC-01')), { type: 'cast_permanent', objectId: 'hg' });
  assert.equal(pierwszaAkcja(scena('OSC-02')).objectId, 'osc');
  assert.deepEqual(pierwszaAkcja(scena('HRV-01')), { type: 'cast_permanent', objectId: 'pik' });
  const hrv = scena('HRV-02').decyzje.find((d) => d.wybor.type === 'declare_attackers');
  assert.deepEqual(hrv.wybor.attackerIds, ['sen']);
  assert.equal(pierwszaAkcja(scena('GEA-01')).objectId, 'ogre');
  assert.equal(pierwszaAkcja(scena('BSP-02')).type, 'pass_priority');
});
