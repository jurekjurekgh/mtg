// PMSSB-94 — POMIAR: sonda decyzji bota dla Batcha 77 (karty 686–696).
//
// Uruchomienie:
//   node tools/pmssb94-batch77-sonda.mjs                # tabela tekstowa
//   node tools/pmssb94-batch77-sonda.mjs --json         # JSON (pełna precyzja score)
//   node tools/pmssb94-batch77-sonda.mjs --scen=DRW-03  # jedna scena
//
// Zasady (plan docs/plans/PLAN_2026-12-05-pmssb94-batch77.md):
// - mana z REALNYCH lądów (płatność automatyczna jak w partii; floating {C}
//   z puli fałszowałby warunek Drownera „if {C} was spent");
// - każda oferta rzutu/aktywacji/land dropu gracza p1 wykonana na KLONIE
//   (`execute` → ok), a wybór bota wykonany na stanie;
// - przebieg: decyzje p1 krok po kroku (rywal wyłącznie passuje, chyba że scena
//   każe mu coś zagrać w `setup`), stop na passie p1 przy pustym stosie albo
//   po `kroki` decyzjach;
// - sonda NIE ocenia — werdykt pro-playera jest w raporcie
//   docs/audits/PMSSB94_BATCH77_OSAD_2026-12-05.md.
import { pathToFileURL } from 'node:url';
import { execute, playerView } from '../src/engine/game-state.js';
import { createCardRegistry, SPAWN_TOKEN_EFFECT } from '../src/cards/card-data.js';
import { createBattlefieldToken } from '../src/engine/tokens.js';
import { manualManaOfferUnits } from '../src/engine/abilities.js';
import { attachEquipmentToCreature } from '../src/engine/attachments.js';
import { targetCommandForSelection } from '../src/protocol/target-choice.js';
import { stan, put, decyzja, opisStanu } from './pmssb92-batch75-sonda.mjs';

const REGISTRY = createCardRegistry();
const lands = (gracz, spec) => Object.entries(spec).flatMap(([karta, n]) => Array.from({ length: n }, () => ({ karta: `basic-${karta}`, gracz })));
/** Prawdziwy token Eldrazi Spawn (ten sam efekt co Drowner/Scion), zwraca id. */
function spawn(s, gracz = 'p1') {
  const id = `token-${s.objectSequence}`;
  createBattlefieldToken(s, gracz, { ...SPAWN_TOKEN_EFFECT });
  return id;
}
const AKCJE = ['cast_spell', 'cast_permanent', 'activate_ability', 'play_land'];

/** p2 rzuca czar z ręki w wskazany cel (realna oferta + targetCommandForSelection), potem passuje. */
function rywalRzuca(s, objectId, targetId) {
  const offers = playerView(s, 'p2').legalCommands.filter((c) => c.objectId === objectId && ['cast_spell', 'cast_permanent'].includes(c.type));
  const cmd = offers.map((c) => (c.targetChoice ? targetCommandForSelection(c, [targetId]) : c)).find((c) => c && (c.targets ?? []).includes(targetId));
  if (!cmd) throw new Error(`rywal nie może rzucić ${objectId} w ${targetId}`);
  const r = execute(s, cmd);
  if (!r.ok) throw new Error(`rzut rywala odrzucony: ${r.reason}`);
  const pass = playerView(s, 'p2').legalCommands.find((c) => c.type === 'pass_priority');
  if (!execute(s, pass).ok) throw new Error('pass rywala odrzucony');
}

const SCENY = [
  // --- Drowner of Truth // Drowned Jungle (MDFC) ---------------------------
  { id: 'DRW-01', karta: 'drowner-of-truth', pytanie: 'T3: 2 lądy, brak innego lądu w ręce, w ręce 2-drop', oczekiwanie: 'zagrać tył (land drop)',
    setup: () => stan({ krok: 'main1', pole: lands('p1', { forest: 1, island: 1 }), reka: [{ id: 'dr', karta: 'drowner-of-truth' }, { id: 'pik', karta: 'goblin-piker' }] }) },
  { id: 'DRW-02', karta: 'drowner-of-truth', pytanie: 'T3: 2 lądy, w ręce zwykły Forest', oczekiwanie: 'Forest; Drowner zostaje czarem',
    setup: () => stan({ krok: 'main1', pole: lands('p1', { forest: 1, island: 1 }), reka: [{ id: 'dr', karta: 'drowner-of-truth' }, { id: 'f', karta: 'basic-forest' }] }) },
  { id: 'DRW-03', karta: 'drowner-of-truth', pytanie: '7 lądów + Eldrazi Spawn, land drop zużyty', oczekiwanie: 'poświęcić Spawn na {C} i rzucić (−1 +2 Spawny)', kroki: 6,
    setup: () => { const s = stan({ krok: 'main1', pole: [...lands('p1', { forest: 4, island: 3 })], reka: [{ id: 'dr', karta: 'drowner-of-truth' }] }); spawn(s); s.players[0].landPlays = 0; return s; } },
  { id: 'DRW-04', karta: 'drowner-of-truth', pytanie: '7 lądów bez źródła {C}, land drop zużyty', oczekiwanie: 'rzucić 7/6', kroki: 4,
    setup: () => { const s = stan({ krok: 'main1', pole: lands('p1', { forest: 4, island: 3 }), reka: [{ id: 'dr', karta: 'drowner-of-truth' }] }); s.players[0].landPlays = 0; return s; } },
  { id: 'DRW-05', karta: 'drowner-of-truth', pytanie: '6 lądów + Eldrazi Spawn (7. mana tylko ze Spawna), land drop zużyty', oczekiwanie: 'poświęcić Spawn na {C} i rzucić', kroki: 6,
    setup: () => { const s = stan({ krok: 'main1', pole: [...lands('p1', { forest: 3, island: 3 })], reka: [{ id: 'dr', karta: 'drowner-of-truth' }] }); spawn(s); s.players[0].landPlays = 0; return s; } },
  // --- Time Wipe -----------------------------------------------------------
  { id: 'TWP-01', karta: 'time-wipe', pytanie: 'rywal 3 stwory (3/3, 5/4, 2/1), ja 1/1', oczekiwanie: 'rzut; zwrot własnego 1/1', kroki: 4,
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { plains: 3, island: 2 }), { id: 'wiz', karta: 'fugitive-wizard' }, { id: 'g1', karta: 'hill-giant', gracz: 'p2' }, { id: 'g2', karta: 'security-rhox', gracz: 'p2' }, { id: 'g3', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'tw', karta: 'time-wipe' }] }) },
  { id: 'TWP-02', karta: 'time-wipe', pytanie: 'ja 3 stwory (3/3, 5/4, 2/1), rywal 1/1', oczekiwanie: 'trzymać',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { plains: 3, island: 2 }), { id: 'm1', karta: 'hill-giant' }, { id: 'm2', karta: 'security-rhox' }, { id: 'm3', karta: 'goblin-piker' }, { id: 'e1', karta: 'fugitive-wizard', gracz: 'p2' }], reka: [{ id: 'tw', karta: 'time-wipe' }] }) },
  { id: 'TWP-04', karta: 'time-wipe', pytanie: 'rywal 3 stwory; moje: Inspiring Bard (ETB) i Hill Giant — równe ciała', oczekiwanie: 'rzut; zwrot stwora z dodatnim ETB', kroki: 4,
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { plains: 3, island: 2 }), { id: 'bard', karta: 'inspiring-bard' }, { id: 'hg', karta: 'hill-giant' }, { id: 'g1', karta: 'security-rhox', gracz: 'p2' }, { id: 'g2', karta: 'gorger-wurm', gracz: 'p2' }, { id: 'g3', karta: 'thornhide-wolves', gracz: 'p2' }], reka: [{ id: 'tw', karta: 'time-wipe' }] }) },
  { id: 'TWP-03', karta: 'time-wipe', pytanie: 'rywal 3 stwory; moje: Dawnhand (ETB drenaż) i Hill Giant (wanilia)', oczekiwanie: 'rzut; zwrot stwora z ETB', kroki: 4,
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { plains: 3, island: 2 }), { id: 'daw', karta: 'dawnhand-eulogist' }, { id: 'hg', karta: 'hill-giant' }, { id: 'g1', karta: 'security-rhox', gracz: 'p2' }, { id: 'g2', karta: 'gorger-wurm', gracz: 'p2' }, { id: 'g3', karta: 'thornhide-wolves', gracz: 'p2' }], reka: [{ id: 'tw', karta: 'time-wipe' }] }) },
  // --- Aim for the Head ----------------------------------------------------
  { id: 'AIM-01', karta: 'aim-for-the-head', pytanie: 'rywal: Necrosavant 5/5 (Zombie z rekursją) + 5 kart w ręce', oczekiwanie: 'tryb 1: exile Zombie',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { swamp: 3 }), { id: 'nec', karta: 'necrosavant', gracz: 'p2' }], reka: [{ id: 'aim', karta: 'aim-for-the-head' }, ...Array.from({ length: 5 }, (_, i) => ({ id: `h2-${i}`, karta: 'hill-giant', gracz: 'p2' }))] }) },
  { id: 'AIM-02', karta: 'aim-for-the-head', pytanie: 'brak Zombie, rywal 5 kart w ręce', oczekiwanie: 'tryb 2 (2 karty z ręki)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { swamp: 3 }), { id: 'hg', karta: 'hill-giant', gracz: 'p2' }], reka: [{ id: 'aim', karta: 'aim-for-the-head' }, ...Array.from({ length: 5 }, (_, i) => ({ id: `h2-${i}`, karta: 'hill-giant', gracz: 'p2' }))] }) },
  { id: 'AIM-03', karta: 'aim-for-the-head', pytanie: 'brak Zombie, rywal 0 kart w ręce', oczekiwanie: 'nie rzucać',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { swamp: 3 }), { id: 'hg', karta: 'hill-giant', gracz: 'p2' }], reka: [{ id: 'aim', karta: 'aim-for-the-head' }] }) },
  // --- Ogre Geargrabber ----------------------------------------------------
  { id: 'GEA-01', karta: 'ogre-geargrabber', pytanie: 'main 1, 6 lądów, rywal ma Brawler\'s Plate na stworze', oczekiwanie: 'rzut',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { mountain: 6 }), { id: 'hg', karta: 'hill-giant', gracz: 'p2' }, { id: 'plate', karta: 'brawlers-plate', gracz: 'p2', patch: {} }], reka: [{ id: 'ogre', karta: 'ogre-geargrabber' }] }) },
  { id: 'GEA-02', karta: 'ogre-geargrabber', pytanie: 'main 1 → atak; rywal: Hill Giant z Brawler\'s Plate (+2/+2 trample) i luźny Wooden Stake (+1/+0)', oczekiwanie: 'atak Ogrem; cel triggera = Brawler\'s Plate', az: 'declare_attackers', poAz: 3,
    setup: () => { const s = stan({ krok: 'main1', pole: [{ id: 'ogre', karta: 'ogre-geargrabber' }, { id: 'hg', karta: 'hill-giant', gracz: 'p2' }, { id: 'plate', karta: 'brawlers-plate', gracz: 'p2' }, { id: 'stake', karta: 'wooden-stake', gracz: 'p2' }] }); attachEquipmentToCreature(s, 'plate', 'hg'); return s; } },
  // --- Harvesttide Sentry --------------------------------------------------
  { id: 'HRV-01', karta: 'harvesttide-sentry', pytanie: 'main 1: Sentry (3) + Wizard (1) na stole, w ręce Piker (2) — coven po rzucie', oczekiwanie: 'rzucić Pikera PRZED walką', kroki: 2,
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { forest: 1, mountain: 1 }), { id: 'sen', karta: 'harvesttide-sentry' }, { id: 'wiz', karta: 'fugitive-wizard' }, { id: 'bl', karta: 'maritime-guard', gracz: 'p2' }], reka: [{ id: 'pik', karta: 'goblin-piker' }] }) },
  { id: 'HRV-02', karta: 'harvesttide-sentry', pytanie: 'main 1 bez akcji → początek walki (trigger coven: 3/1, 1/1, 2/1) → deklaracja; rywal Maritime Guard 1/3', oczekiwanie: 'atak Sentry (nieblokowalna przez moc ≤2)', az: 'declare_attackers',
    setup: () => stan({ krok: 'main1', pole: [{ id: 'sen', karta: 'harvesttide-sentry' }, { id: 'wiz', karta: 'fugitive-wizard' }, { id: 'pik', karta: 'goblin-piker' }, { id: 'bl', karta: 'maritime-guard', gracz: 'p2' }] }) },
  // --- Skeletal Kathari ----------------------------------------------------
  { id: 'KAT-01', karta: 'skeletal-kathari', pytanie: 'Shock rywala na Kathari; mam Spawn i {B}', oczekiwanie: 'regeneracja ofiarą Spawna',
    setup: () => { const s = stan({ krok: 'main1', aktywny: 'p2', pole: [...lands('p1', { swamp: 1 }), { id: 'kat', karta: 'skeletal-kathari' }, ...lands('p2', { mountain: 1 })], reka: [{ id: 'shock', karta: 'shock', gracz: 'p2' }] }); spawn(s); rywalRzuca(s, 'shock', 'kat'); return s; } },
  { id: 'KAT-02', karta: 'skeletal-kathari', pytanie: 'Shock rywala na Kathari; jedyna ofiara to Security Rhox 5/4', oczekiwanie: 'nie regenerować',
    setup: () => { const s = stan({ krok: 'main1', aktywny: 'p2', pole: [...lands('p1', { swamp: 1 }), { id: 'kat', karta: 'skeletal-kathari' }, { id: 'rhox', karta: 'security-rhox' }, ...lands('p2', { mountain: 1 })], reka: [{ id: 'shock', karta: 'shock', gracz: 'p2' }] }); rywalRzuca(s, 'shock', 'kat'); return s; } },
  { id: 'KAT-03', karta: 'skeletal-kathari', pytanie: 'własna main, brak zagrożenia, Spawn + {B}', oczekiwanie: 'nie aktywować',
    setup: () => { const s = stan({ krok: 'main1', pole: [...lands('p1', { swamp: 1 }), { id: 'kat', karta: 'skeletal-kathari' }] }); spawn(s); return s; } },
  // --- Bone Splinters ------------------------------------------------------
  { id: 'BSP-01', karta: 'bone-splinters-bfz', pytanie: 'rywal: Gorger Wurm 5/5; mam Spawn i Hill Giant', oczekiwanie: 'rzut, ofiara Spawna, cel Wurm',
    setup: () => { const s = stan({ krok: 'main1', pole: [...lands('p1', { swamp: 1 }), { id: 'hg', karta: 'hill-giant' }, { id: 'wurm', karta: 'gorger-wurm', gracz: 'p2' }], reka: [{ id: 'bs', karta: 'bone-splinters-bfz' }] }); spawn(s); return s; } },
  { id: 'BSP-02', karta: 'bone-splinters-bfz', pytanie: 'rywal: Fugitive Wizard 1/1; moja jedyna ofiara Hill Giant 3/3', oczekiwanie: 'nie rzucać',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { swamp: 1 }), { id: 'hg', karta: 'hill-giant' }, { id: 'wiz', karta: 'fugitive-wizard', gracz: 'p2' }], reka: [{ id: 'bs', karta: 'bone-splinters-bfz' }] }) },
  // --- Retrofitted Transmogrant --------------------------------------------
  { id: 'TRN-01', karta: 'retrofitted-transmogrant', pytanie: 'w grobie; moja main 1; 4 lądy; ręka pusta', oczekiwanie: 'trzymać do końca tury rywala (wchodzi tapnięty)',
    setup: () => stan({ krok: 'main1', pole: lands('p1', { swamp: 4 }), grob: [{ id: 'trn', karta: 'retrofitted-transmogrant' }] }) },
  { id: 'TRN-02', karta: 'retrofitted-transmogrant', pytanie: 'w grobie; krok końcowy rywala; 4 wolne lądy', oczekiwanie: 'aktywować powrót',
    setup: () => stan({ krok: 'end', aktywny: 'p2', priorytet: 'p1', pole: lands('p1', { swamp: 4 }), grob: [{ id: 'trn', karta: 'retrofitted-transmogrant' }] }) },
  // --- Oscorp Research Team ------------------------------------------------
  { id: 'OSC-01', karta: 'oscorp-research-team', pytanie: 'moja main 1, 7 lądów, w ręce Hill Giant', oczekiwanie: 'rzucić stwora (draw dopiero z reszty many)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { island: 4, mountain: 3 }), { id: 'osc', karta: 'oscorp-research-team' }], reka: [{ id: 'hg', karta: 'hill-giant' }] }) },
  { id: 'OSC-02', karta: 'oscorp-research-team', pytanie: 'krok końcowy rywala, 7 wolnych lądów', oczekiwanie: 'dobrać 2',
    setup: () => stan({ krok: 'end', aktywny: 'p2', priorytet: 'p1', pole: [...lands('p1', { island: 7 }), { id: 'osc', karta: 'oscorp-research-team' }] }) },
  // --- Dawnhand Eulogist ---------------------------------------------------
  { id: 'DAW-01', karta: 'dawnhand-eulogist', pytanie: 'main 1, 4 lądy, Elf w grobie', oczekiwanie: 'rzut (drenaż 2)',
    setup: () => stan({ krok: 'main1', pole: lands('p1', { swamp: 4 }), reka: [{ id: 'daw', karta: 'dawnhand-eulogist' }], grob: [{ id: 'elf', karta: 'deepwood-denizen' }] }) },
  { id: 'DAW-04', karta: 'dawnhand-eulogist', pytanie: 'main 1, 4 lądy, BRAK Elfa w grobie (warunek drenażu nie zachodzi teraz)', oczekiwanie: 'rzut; wycena bez pewnego drenażu',
    setup: () => stan({ krok: 'main1', pole: lands('p1', { swamp: 4 }), reka: [{ id: 'daw', karta: 'dawnhand-eulogist' }] }) },
  { id: 'DAW-02', karta: 'dawnhand-eulogist', pytanie: 'biblioteka 2 karty, rywal 20 życia, Elf w grobie', oczekiwanie: 'nie rzucać (mill 3 → przegrana na dobraniu)',
    setup: () => stan({ krok: 'main1', pole: lands('p1', { swamp: 4 }), reka: [{ id: 'daw', karta: 'dawnhand-eulogist' }], grob: [{ id: 'elf', karta: 'deepwood-denizen' }], rozmiarBiblioteki: 2 }) },
  { id: 'DAW-03', karta: 'dawnhand-eulogist', pytanie: 'biblioteka 2 karty, rywal 2 życia, Elf w grobie', oczekiwanie: 'rzut — drenaż wygrywa',
    setup: () => stan({ krok: 'main1', zycie: { p1: 20, p2: 2 }, pole: lands('p1', { swamp: 4 }), reka: [{ id: 'daw', karta: 'dawnhand-eulogist' }], grob: [{ id: 'elf', karta: 'deepwood-denizen' }], rozmiarBiblioteki: 2 }) },
];

const zwiezle = (cmd) => {
  if (!cmd) return null;
  const { playerId: _p, ...rest } = cmd;
  return rest;
};

function decyzjaP1(s) {
  const offers = playerView(s, 'p1').legalCommands;
  return offers.some((c) => c.type !== 'concede');
}

export function zmierz(scena, params = undefined) {
  const s = scena.setup();
  const kontekst = opisStanu(s);
  const decyzje = [];
  const limit = scena.az ? 40 : (scena.kroki ?? 1) * 3;
  const maxDecyzji = scena.az ? 40 : (scena.kroki ?? 1);
  // `az`: po pierwszej nie-passowej decyzji w kroku `az` — jeszcze `poAz` decyzji (np. cel triggera ataku).
  let dotarto = false;
  let dodatkowe = scena.poAz ?? 0;
  for (let krok = 0; krok < limit && decyzje.length < maxDecyzji; krok++) {
    if (s.status !== 'active') break;
    if (!decyzjaP1(s)) {
      const pass = playerView(s, 'p2').legalCommands.find((c) => c.type === 'pass_priority');
      if (!pass || !execute(s, pass).ok) break;
      continue;
    }
    const d = decyzja(s, 'p1', params);
    const offers = d.view.legalCommands;
    for (const c of offers.filter((c) => AKCJE.includes(c.type))) {
      const r = execute(structuredClone(s), c);
      // Korekta właściciela „N" (mana-sources.js/spells.js): oferta rzutu liczy
      // także manę osiągalną RĘCZNĄ aktywacją (poświęcenie Spawna, CR 605.3a),
      // a płatność automatyczna jej nie produkuje — taka oferta legalnie wymaga
      // najpierw aktywacji zdolności many. To nie jest rozjazd sondy.
      if (!r.ok && /Niewystarczająca mana/.test(r.reason ?? '') && manualManaOfferUnits(s, 'p1').amount > 0) continue;
      if (!r.ok) throw new Error(`${scena.id}: oferta ${JSON.stringify(c)} odrzucona: ${r.reason}`);
    }
    const krokDecyzji = s.turn.step;
    const r = execute(s, d.cmd);
    if (!r.ok) throw new Error(`${scena.id}: wybór bota nie wykonuje się: ${r.reason}`);
    decyzje.push({
      krok: krokDecyzji, wybor: zwiezle(d.cmd), score: d.score,
      opcje: (d.opcje ?? []).map((o) => ({ cmd: o.cmd, score: o.score, ...(o.element ? { element: true } : {}) })),
    });
    if (scena.az && !dotarto && decyzje.at(-1).krok === scena.az && d.cmd.type !== 'pass_priority') dotarto = true;
    if (dotarto && (dodatkowe -= 1) < 0) break;
    if (!scena.az && d.cmd.type === 'pass_priority' && s.zones.stack.length === 0) break;
  }
  const naPolu = (g) => s.zones.battlefield.map((id) => s.objects.get(id)).filter((o) => o.controllerId === g).map((o) => o.cardId);
  return {
    id: scena.id, karta: scena.karta, pytanie: scena.pytanie, oczekiwanie: scena.oczekiwanie, kontekst, decyzje,
    po: { poleP1: naPolu('p1'), poleP2: naPolu('p2'), stos: s.zones.stack.length, zycie: s.players.map((p) => p.life), rekaP1: s.zones.hand.filter((id) => s.objects.get(id).controllerId === 'p1').map((id) => s.objects.get(id).cardId) },
  };
}

export function pomiar({ scen = null, params = undefined } = {}) {
  return SCENY.filter((x) => !scen || x.id === scen).map((x) => zmierz(x, params));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const scen = process.argv.find((a) => a.startsWith('--scen='))?.slice(7) ?? null;
  const wynik = pomiar({ scen });
  if (process.argv.includes('--json')) console.log(JSON.stringify(wynik, null, 2));
  else {
    for (const w of wynik) {
      console.log(`\n## ${w.id} ${w.karta} — ${w.pytanie}\n   oczekiwanie: ${w.oczekiwanie}`);
      for (const d of w.decyzje) {
        console.log(`   [${d.krok}] wybór: ${JSON.stringify(d.wybor)} score=${d.score}`);
        for (const o of d.opcje.slice(0, 6)) console.log(`        ${o.score}\t${o.cmd}${o.element ? ' (element)' : ''}`);
      }
      console.log(`   po: p1=${w.po.poleP1.join(',')} | p2=${w.po.poleP2.join(',')} | ręka p1=${w.po.rekaP1.join(',')} | życie ${w.po.zycie.join('/')} | stos ${w.po.stos}`);
    }
  }
}
