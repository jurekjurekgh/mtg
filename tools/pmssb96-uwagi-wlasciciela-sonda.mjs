// PMSSB-96 — POMIAR: uwagi właściciela z testów (plan
// docs/plans/PLAN_2026-12-19-pmssb96-uwagi-wlasciciela.md).
//
// Uruchomienie:
//   node tools/pmssb96-uwagi-wlasciciela-sonda.mjs                # tabela
//   node tools/pmssb96-uwagi-wlasciciela-sonda.mjs --json         # JSON
//   node tools/pmssb96-uwagi-wlasciciela-sonda.mjs --scen=GOR-01  # jedna scena
//
// Zasady (harness pmssb92/pmssb95): mana z REALNYCH lądów (auto-płatność),
// oferty p1 walidowane klonem (`execute` → ok), przebieg = kolejne decyzje
// p1 (rywal passuje). Sonda NIE ocenia — werdykt pro-playera jest w planie.
import { pathToFileURL } from 'node:url';
import { execute, playerView } from '../src/engine/game-state.js';
import { attachAuraToCreature } from '../src/engine/attachments.js';
import { stan, decyzja, opisStanu } from './pmssb92-batch75-sonda.mjs';

const AKCJE = ['cast_spell', 'cast_permanent', 'activate_ability', 'play_land'];

export { SCENY };

const SCENY = [
  // --- F-96/1: Gorehorn Minotaurs (bloodthirst 2, bez haste) — timing -----
  { id: 'GOR-01', karta: 'gorehorn-minotaurs', pytanie: 'T5 main1: 5 gór, Gorehorn w ręce', oczekiwanie: 'trzymać do main2 (bloodthirst bez haste: main1 nic nie daje — choroba przywołania; main2 daje szansę na liczniki po mojej walce, CR 302.6/702.54a)',
    setup: () => stan({ krok: 'main1', pole: [{ id: 'l1', karta: 'basic-mountain' }, { id: 'l2', karta: 'basic-mountain' }, { id: 'l3', karta: 'basic-mountain' }, { id: 'l4', karta: 'basic-mountain' }, { id: 'l5', karta: 'basic-mountain' }], reka: [{ id: 'gor', karta: 'gorehorn-minotaurs' }] }) },
  { id: 'GOR-02', karta: 'gorehorn-minotaurs', pytanie: 'T5 main2 (po walce): 5 gór, Gorehorn w ręce', oczekiwanie: 'rzut (warunek bloodthirst miał szansę zadziałać w mojej walce; rzut w main2 zawsze poprawny)',
    setup: () => stan({ krok: 'main2', pole: [{ id: 'l1', karta: 'basic-mountain' }, { id: 'l2', karta: 'basic-mountain' }, { id: 'l3', karta: 'basic-mountain' }, { id: 'l4', karta: 'basic-mountain' }, { id: 'l5', karta: 'basic-mountain' }], reka: [{ id: 'gor', karta: 'gorehorn-minotaurs' }] }) },

  // --- F-96/2: Goblin Battle Jester — cel triggera „can't block" -----------
  // JES-01: rywal ma zahobbleowanego (czarny → warunek hostHasColor 'B'
  // spełniony, view.cantBlock = true) 5/5 ORAZ żywego Pikera 2/1. Patch
  // koloru = wzorzec scen ULT-01 (pmssb95); Hobble przypięty u źródła.
  { id: 'JES-01', karta: 'goblin-battle-jester', pytanie: 'T5 main1: mój Jester; rywal: zahobbleowany (czarny) Wurm 5/5 i żywy Piker 2/1; Shock w ręce', oczekiwanie: 'rzut Shocka; trigger „nie może blokować" na ŻYWYM Pikerze — cel już niemogący blokować (view.cantBlock) to strata zdolności',
    kroki: 3,
    setup: () => { const s = stan({ krok: 'main1', pole: [{ id: 'l1', karta: 'basic-mountain' }, { id: 'jes', karta: 'goblin-battle-jester' }, { id: 'wur', karta: 'gorger-wurm', gracz: 'p2', patch: { colors: ['B'] } }, { id: 'hob', karta: 'hobble' }, { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'shk', karta: 'shock' }] }); attachAuraToCreature(s, 'hob', 'wur'); return s; } },
  { id: 'JES-02', karta: 'goblin-battle-jester', pytanie: 'T5 main1: mój Jester; rywal: ŻYWY Wurm 5/5 i Piker 2/1; Shock w ręce', oczekiwanie: 'trigger „nie może blokować" na NAJWIĘKSZYM żywym (Wurm 5/5) — fala nie dotyka żywych celów (anty-over-fix)',
    kroki: 3,
    setup: () => stan({ krok: 'main1', pole: [{ id: 'l1', karta: 'basic-mountain' }, { id: 'jes', karta: 'goblin-battle-jester' }, { id: 'wur', karta: 'gorger-wurm', gracz: 'p2' }, { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'shk', karta: 'shock' }] }) },
];

const zwiezle = (cmd) => {
  if (!cmd) return null;
  const { playerId: _p, ...rest } = cmd;
  return rest;
};

function decyzjaP1(s) {
  return playerView(s, 'p1').legalCommands.some((c) => c.type !== 'concede');
}

export function zmierz(scena, params = undefined) {
  const s = scena.setup();
  const kontekst = opisStanu(s);
  const decyzje = [];
  const limit = (scena.kroki ?? 1) * 3;
  const maxDecyzji = scena.kroki ?? 1;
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
      if (!r.ok) throw new Error(`${scena.id}: oferta ${JSON.stringify(c)} odrzucona: ${r.reason}`);
    }
    const krokDecyzji = s.turn.step;
    const r = execute(s, d.cmd);
    if (!r.ok) throw new Error(`${scena.id}: wybór bota nie wykonuje się: ${r.reason}`);
    decyzje.push({
      krok: krokDecyzji, wybor: zwiezle(d.cmd), score: d.score,
      opcje: (d.opcje ?? []).map((o) => ({ cmd: o.cmd, score: o.score })),
      ...(s.pendingTriggerTarget?.effectType ? { efektTriggera: s.pendingTriggerTarget.effectType } : {}),
    });
    if (d.cmd.type === 'pass_priority' && s.zones.stack.length === 0 && decyzje.length >= (scena.kroki ?? 1)) break;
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
        for (const o of d.opcje.slice(0, 8)) console.log(`        ${o.score}\t${o.cmd}`);
      }
      console.log(`   po: p1=${w.po.poleP1.join(',')} | p2=${w.po.poleP2.join(',')} | ręka p1=${w.po.rekaP1.join(',')} | życie ${w.po.zycie.join('/')}`);
    }
  }
}
