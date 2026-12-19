// PMSSB-95 — POMIAR: sonda decyzji bota dla Batcha 78 (karty 697–706).
//
// Uruchomienie:
//   node tools/pmssb95-batch78-sonda.mjs                # tabela tekstowa
//   node tools/pmssb95-batch78-sonda.mjs --json         # JSON (pełna precyzja score)
//   node tools/pmssb95-batch78-sonda.mjs --scen=HUS-01  # jedna scena
//
// Zasady (plan docs/plans/PLAN_2026-12-18-pmssb95-batch78.md, harness
// pmssb92/pmssb94): mana z REALNYCH lądów; oferty p1 walidowane klonem
// (`execute` → ok); przebieg = decyzje p1 krok po kroku (rywal passuje);
// sonda NIE ocenia — werdykt pro-playera jest w osądzie (plan §Osąd) i w
// raporcie `docs/PMSSB.md` §PMSSB-95.
import { pathToFileURL } from 'node:url';
import { execute, playerView, moveObjectDirectly } from '../src/engine/game-state.js';
import { declareAttackers, attackerDeclarationViolation } from '../src/engine/combat.js';
import { jumpToStep } from '../src/engine/turn.js';
import { stan, decyzja, opisStanu } from './pmssb92-batch75-sonda.mjs';

const AKCJE = ['cast_spell', 'cast_permanent', 'activate_ability', 'play_land'];

/** Prawdziwa deklaracja ataku (wzorzec pmssb91, H-7 — nie podrabiamy state.combat). */
function deklarujAtak(state, gracz, ids) {
  const legalni = ids.filter((id) => attackerDeclarationViolation(state, gracz, [id]) === null);
  if (legalni.length) declareAttackers(state, gracz, legalni);
  return legalni;
}

/** Karta-stwór (albo dowolna inna) do EXILE — sonda Huskburstera liczy own creature cards w exile. */
function doExile(s, id) {
  const obiekt = s.objects.get(id);
  moveObjectDirectly(s, id, 'exile', `exile-${s.objectSequence++}`);
  return obiekt;
}

const SCENY = [
  // --- 697 Huskburster Swarm (redukcja od exile+gY) ------------------------
  { id: 'HUS-01', karta: 'huskburster-swarm', pytanie: 'T5 main1: 5 lądów, grób pusty, rywal ma 2 stwory', oczekiwanie: 'nie rzucać (8 many bez rabatu = cały tur z many)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { swamp: 5 }), { id: 'e1', karta: 'hill-giant', gracz: 'p2' }, { id: 'e2', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'hus', karta: 'huskburster-swarm' }] }) },
  { id: 'HUS-02', karta: 'huskburster-swarm', pytanie: 'T6 main1: 6 lądów, 2 karty-stwory w grobie, rywal ma 2/2', oczekiwanie: 'rzut (koszt 6 z rabatem 2)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { swamp: 6 }), { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'hus', karta: 'huskburster-swarm' }], grob: [{ id: 'g1', karta: 'alaborn-trooper' }, { id: 'g2', karta: 'alaborn-trooper' }] }) },
  { id: 'HUS-03', karta: 'huskburster-swarm', pytanie: 'T7 main1: 7 lądów, 1 karta w grobie + 1 w exile, rywal 2/2', oczekiwanie: 'rzut (koszt 6 z rabatem 2)',
    setup: () => { const s = stan({ krok: 'main1', pole: [...lands('p1', { swamp: 7 }), { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'hus', karta: 'huskburster-swarm' }, { id: 'x1', karta: 'alaborn-trooper' }], grob: [{ id: 'g1', karta: 'alaborn-trooper' }] }); doExile(s, 'x1'); return s; } },
  { id: 'HUS-04', karta: 'huskburster-swarm', pytanie: 'T9 main1: 9 lądów, grób pusty, rywal 5/5, ja bez stwora', oczekiwanie: 'rzut (6/6 deathtouch tarcza, 9 many zapas)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { swamp: 9 }), { id: 'e1', karta: 'gorger-wurm', gracz: 'p2' }], reka: [{ id: 'hus', karta: 'huskburster-swarm' }] }) },

  // --- 698 Circle of the Moon Druid (2/4 / 4/2 w mojej turze) --------------
  { id: 'CIR-01', karta: 'circle-of-the-moon-druid', pytanie: 'T3 main1: 3 lądy, rywal 2/2 bez bloków w tym skanie', oczekiwanie: 'rzut (4/2 w mojej turze)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { forest: 3 }), { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'cir', karta: 'circle-of-the-moon-druid' }] }) },
  { id: 'CIR-02', karta: 'circle-of-the-moon-druid', pytanie: 'T4 main1: 4 lądy, rywal ma Hill Giant 3/3 i Pikera; Circle + Piker w ręce', oczekiwanie: 'rzut Circle (Bear 4/2 atakuje przez Pikera)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { forest: 4 }), { id: 'e1', karta: 'hill-giant', gracz: 'p2' }, { id: 'e2', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'cir', karta: 'circle-of-the-moon-druid' }, { id: 'pik', karta: 'goblin-piker' }] }) },

  // PMSSB-95/2 (uzupełnienie audytu manualnego): wymiar OBRONNY Circle — osąd
  // planu „na turę przeciwnika blokuje 2/4 — nie karmić wymianą 1-za-1" nie
  // był sondowany w E7. Blok decyzyjny: rywal deklaruje atak prawdziwym
  // declareAttackers, potem jumpToStep declare_blockers z priorytetem p1
  // (okno instanta przeskoczone = wprost decyzja bloku; wzorzec pmssb91).
  { id: 'CIR-03', karta: 'circle-of-the-moon-druid', pytanie: 'tura p2: rywal atakuje 4/4, mój Circle 2/4 (bez Bear)', oczekiwanie: 'NIE blokować (Circle ginie w 4/4, przeciwnik przeżywa — karmić wymianą 1-za-1)',
    setup: () => { const s = stan({ krok: 'declare_attackers', aktywny: 'p2', priorytet: 'p1', pole: [{ id: 'cir', karta: 'circle-of-the-moon-druid' }, { id: 'e1', karta: 'grizzled-outcasts', gracz: 'p2' }] }); deklarujAtak(s, 'p2', ['e1']); s.turn = jumpToStep(s.turn, 'declare_blockers', 'p1'); return s; } },
  { id: 'CIR-04', karta: 'circle-of-the-moon-druid', pytanie: 'tura p2: rywal atakuje 3/3, mój Circle 2/4 (bez Bear)', oczekiwanie: 'blokować (Circle PRZEŻYWA 3 obrażeń, ratuje 3 życia — rola obronna bez straty ciała)',
    setup: () => { const s = stan({ krok: 'declare_attackers', aktywny: 'p2', priorytet: 'p1', pole: [{ id: 'cir', karta: 'circle-of-the-moon-druid' }, { id: 'e1', karta: 'hill-giant', gracz: 'p2' }] }); deklarujAtak(s, 'p2', ['e1']); s.turn = jumpToStep(s.turn, 'declare_blockers', 'p1'); return s; } },

  // --- 699 Surrakar Banisher (ETB optional: bounce tapped) -----------------
  { id: 'SUR-01', karta: 'surrakar-banisher', pytanie: 'T5 main1: rywal ma TAPNIĘTEGO 4/4 i odkrętego 2/2', oczekiwanie: 'rzut; bounce tapniętego 4/4', kroki: 6,
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { island: 5 }), { id: 't1', karta: 'security-rhox', gracz: 'p2', tap: true }, { id: 'u1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'sur', karta: 'surrakar-banisher' }] }) },
  { id: 'SUR-02', karta: 'surrakar-banisher', pytanie: 'T5 main1: tylko WŁASNY tapnięty 3/3 na stole, rywal ma 2/2', oczekiwanie: 'rzut; odmowa bounce własnego (bez planu ataku)', kroki: 6,
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { island: 5 }), { id: 'm1', karta: 'hill-giant', tap: true }, { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'sur', karta: 'surrakar-banisher' }] }) },

  // --- 700 Quicksilver Geyser (bounce up to two nonland, optional) ---------
  { id: 'GSY-01', karta: 'quicksilver-geyser', pytanie: 'T5 main1: rywal ma 2/2 i Enchantment-artefakt? nie — 2 stwory 2/2 i 3/3', oczekiwanie: 'rzut; bounce obu',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { island: 5 }), { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }, { id: 'e2', karta: 'maritime-guard', gracz: 'p2' }], reka: [{ id: 'gsy', karta: 'quicksilver-geyser' }] }) },
  { id: 'GSY-02', karta: 'quicksilver-geyser', pytanie: 'T5 main1: rywal ma JEDEN 3/3 (presja), ja 1/1 blokujący', oczekiwanie: 'rzut; bounce 3/3, odmowa drugiego celu',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { island: 5 }), { id: 'm1', karta: 'goblin-piker' }, { id: 'e1', karta: 'maritime-guard', gracz: 'p2' }], reka: [{ id: 'gsy', karta: 'quicksilver-geyser' }] }) },
  { id: 'GSY-03', karta: 'quicksilver-geyser', pytanie: 'T5 main1: rywal pusty stół', oczekiwanie: 'nie rzucać (5 many bez celu)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { island: 5 })], reka: [{ id: 'gsy', karta: 'quicksilver-geyser' }] }) },

  // --- 701 Hydrosurge (−5/−0 do EOT) ---------------------------------------
  // Wzorzec pmssb91: PRAWdziwy declareAttackers (H-7) — rywal p2 atakuje, p1
  // dostaje okno odpowiedzi w declare_blockers.
  { id: 'HYO-01', karta: 'hydrosurge', pytanie: 'walka: rywal atakuje 5/5 (nieblokowane), okno bloków', oczekiwanie: 'rzut na atakującego (obrażenia 5→0)',
    setup: () => { const s = stan({ krok: 'declare_attackers', aktywny: 'p2', priorytet: 'p1', pole: [...lands('p1', { island: 1 }), ...lands('p2', { mountain: 2 }), { id: 'e1', karta: 'gorger-wurm', gracz: 'p2' }], reka: [{ id: 'hyo', karta: 'hydrosurge' }] }); deklarujAtak(s, 'p2', ['e1']); s.turn.priorityPlayerId = 'p1'; return s; } },

  // PMSSB-95/2 (uzupełnienie audytu manualnego): osąd planu „nie tracić karty
  // na 2/2 poza walką" — scena NIE ma okna walki ani setupu zabójczego
  // (mój 1/1 nie dobije 0/2), więc debuff {U} robi nic w tej turze.
  { id: 'HYO-02', karta: 'hydrosurge', pytanie: 'T3 main1: mój 1/1, rywal 2/2, żadnej walki w tym skanie', oczekiwanie: 'nie rzucać (poza oknem walki, debuff bez setupu = karta i mana za nic)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { island: 1 }), { id: 'm1', karta: 'soulmender' }, { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'hyo', karta: 'hydrosurge' }] }) },
  { id: 'HYO-02', karta: 'hydrosurge', pytanie: 'T2 main1 bez walki: rywal 2/2', oczekiwanie: 'nie rzucać (−5/−0 zjedzone przez 2/2 poza walką)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { island: 1 }), { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'hyo', karta: 'hydrosurge' }] }) },

  // --- 702 Russet Wolves (vanilla 3/3) -------------------------------------
  { id: 'RUS-01', karta: 'russet-wolves', pytanie: 'T4 main1: 4 lądy, rywal 2/2', oczekiwanie: 'rzut (kurwa many)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { mountain: 4 }), { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'rus', karta: 'russet-wolves' }] }) },

  // --- 703 Prey Upon (fight) -----------------------------------------------
  { id: 'PRY-01', karta: 'prey-upon', pytanie: 'T2 main1: mój Llanowar 1/1, rywal Piker 2/2', oczekiwanie: 'nie rzucać (mój stwór ginie, rywal przeżywa)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { forest: 2 }), { id: 'm1', karta: 'deepwood-denizen' }, { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'pry', karta: 'prey-upon' }] }) },
  { id: 'PRY-02', karta: 'prey-upon', pytanie: 'T3 main1: mój Rhox 5/4, rywal Piker 2/2 + Hill Giant', oczekiwanie: 'rzut; fight Piker (mój przeżywa, rywal ginie)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { forest: 3 }), { id: 'm1', karta: 'security-rhox' }, { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }, { id: 'e2', karta: 'hill-giant', gracz: 'p2' }], reka: [{ id: 'pry', karta: 'prey-upon' }] }) },

  // --- 704 Sigiled Paladin (exalted) ---------------------------------------
  { id: 'SIG-01', karta: 'sigiled-paladin', pytanie: 'T2 main1: 2 lądy W, rywal 2/2', oczekiwanie: 'rzut',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { plains: 2 }), { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }], reka: [{ id: 'sig', karta: 'sigiled-paladin' }] }) },
  { id: 'SIG-02', karta: 'sigiled-paladin', pytanie: 'T4 walka: Paladin na stole + mój Piker; rywal tylko 1/1 nieblokujący skan', oczekiwanie: 'atak samotny Paladinem (exalted 3/2)', az: 'declare_attackers', poAz: 2,
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { plains: 4 }), { id: 'sig', karta: 'sigiled-paladin' }, { id: 'pik', karta: 'goblin-piker' }, { id: 'e1', karta: 'goblin-piker', gracz: 'p2' }] }) },

  // PMSSB-95/2 (uzupełnienie audytu manualnego): osąd „solo ≥ remis z atakiem
  // stada" w OBECNOŚCI realnego blokera: solo-exalted 3/2 ZABIJA 2/3 i
  // przeżywa (2 < 3), Piker w stadzie ginie w 2/3 (2 ≥ 2) — atak stadem to
  // strata ciała przy mniejszym bilansie. Kotwica kontekstowa dla SIG-02.
  { id: 'SIG-03', karta: 'sigiled-paladin', pytanie: 'T4 walka: Paladin + mój Piker; rywal ma 2/3 blokera', oczekiwanie: 'atak samotny Paladinem (exalted 3/2 zabija 2/3 i przeżywa; stado traci Pikera bez zysku)',
    setup: () => stan({ krok: 'declare_attackers', priorytet: 'p1', pole: [...lands('p1', { plains: 4 }), { id: 'sig', karta: 'sigiled-paladin' }, { id: 'pik', karta: 'goblin-piker' }, { id: 'e1', karta: 'alaborn-trooper', gracz: 'p2' }] }) },

  // --- 705 Ultimate Price (destroy monocolored) ----------------------------
  { id: 'ULT-01', karta: 'ultimate-price', pytanie: 'T2 main1: rywal ma monokolorowego 4/4 i WIELOKOLOROWEGO 4/4', oczekiwanie: 'rzut na monokolorowego',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { swamp: 2 }), { id: 'mono', karta: 'hill-giant', gracz: 'p2' }, { id: 'multi', karta: 'rust-shield-rampager', gracz: 'p2', patch: { colors: ['R', 'G'] } }], reka: [{ id: 'ult', karta: 'ultimate-price' }] }) },
  { id: 'ULT-02', karta: 'ultimate-price', pytanie: 'T2 main1: rywal ma TYLKO wielokolorowego 4/4', oczekiwanie: 'nie rzucać (brak legalnych celów = hold)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { swamp: 2 }), { id: 'multi', karta: 'rust-shield-rampager', gracz: 'p2', patch: { colors: ['R', 'G'] } }], reka: [{ id: 'ult', karta: 'ultimate-price' }] }) },

  // --- 706 Sandstone Bridge (land, ETB pump+vigilance, {T}:{W}) ------------
  { id: 'SAN-01', karta: 'sandstone-bridge', pytanie: 'T3 main1: 2 lądy (R/W mogę), mój Piker 2/2, w ręce Bridge i basic-mountain', oczekiwanie: 'land drop Bridge z ETB na Pikerze',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { plains: 1, mountain: 1 }), { id: 'pik', karta: 'goblin-piker' }], reka: [{ id: 'san', karta: 'sandstone-bridge' }, { id: 'mtn', karta: 'basic-mountain' }] }) },
  { id: 'SAN-02', karta: 'sandstone-bridge', pytanie: 'T3 main1: 2 lądy, plansza pusta, w ręce Bridge i basic-mountain', oczekiwanie: 'basic (Bridge ETB zgaszony bez stwora — choć land drop liczy się samo wejście)',
    setup: () => stan({ krok: 'main1', pole: [...lands('p1', { plains: 1, mountain: 1 })], reka: [{ id: 'san', karta: 'sandstone-bridge' }, { id: 'mtn', karta: 'basic-mountain' }] }) },
];

/** Pomocnik: ładunki lądów wg mapy kolorów (jak w pmssb94). */
function lands(gracz, spec) {
  return Object.entries(spec).flatMap(([karta, n]) => Array.from({ length: n }, () => ({ karta: `basic-${karta}`, gracz })));
}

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
  const limit = scena.az ? 40 : (scena.kroki ?? 1) * 3;
  const maxDecyzji = scena.az ? 40 : (scena.kroki ?? 1);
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
    po: { poleP1: naPolu('p1'), poleP2: naPolu('p2'), stos: s.zones.stack.length, zycie: s.players.map((p) => p.life), rekaP1: s.zones.hand.filter((id) => s.objects.get(id).controllerId === 'p1').map((id) => s.objects.get(id).cardId), exileP1: s.zones.exile.map((id) => s.objects.get(id).cardId) },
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
      console.log(`   po: p1=${w.po.poleP1.join(',')} | p2=${w.po.poleP2.join(',')} | ręka p1=${w.po.rekaP1.join(',')} | exile p1=${w.po.exileP1.join(',')} | życie ${w.po.zycie.join('/')} | stos ${w.po.stos}`);
    }
  }
}
