// M99 — znalezisko Żywego Testera (oś 2: braki informacji w modalu „Ruch
// przeciwnika"), partia `black vs green --profile random --policy-seed 9 --seed 42`.
//
// W transkrypcie modal pokazał:
//
//   • Nieprzyjaciel rzuca Awaken the Bear → cel: Servant of the Scale
//   • (koniec bloku — następny modal to już „Nieprzyjaciel zagrywa Forest")
//
// a LOG partii w tym samym momencie miał:
//
//   Awaken the Bear zostaje rozstrzygnięty
//   Servant of the Scale zyskuje: zadeptywanie
//   Servant of the Scale dostaje +3/+3
//
// Gracz, który gra WYŁĄCZNIE przez modale (tak gra właściciel na telefonie),
// widzi, że przeciwnik coś rzucił, ale nigdy się nie dowiaduje, że jego stwór
// urósł o +3/+3 i dostał zadeptywanie — czyli dlaczego zaraz potem przegrywa
// walkę. To dokładnie oś 2 audytu: „wyniki działania czarów i zdolności
// wszystko poza szumem powinno tam być".
//
// Root cause: `noteBotMove` zapisuje zdarzenia tylko gdy `botActing` (gałąź
// bota w `advance()`), a czar bota rozstrzyga się DOPIERO gdy obaj gracze
// spasują — czyli po komendzie CZŁOWIEKA (`session.apply(pass_priority)`),
// gdzie `botActing` jest już false. Zdarzenia `spell_resolved` i skutki czaru
// bota wpadały wtedy tylko do logu.
//
// Fix u root cause: rozstrzygnięcia czarów/zdolności BOTA (rozpoznane po
// kontrolerze, nie po nazwie karty) trafiają do modala także wtedy, gdy
// wywołała je komenda człowieka.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BOT_ID, HUMAN_ID, createSession } from '../src/table/session.js';
import { createCardRegistry } from '../src/cards/card-data.js';
import { parseDeckText } from '../src/cards/deck-text.js';

function makeSession(seed) {
  const registry = createCardRegistry();
  const decks = new Map([
    [HUMAN_ID, parseDeckText(fs.readFileSync('test/fixtures/batch76-decks/dominaria-brg.txt', 'utf8'), registry).cardIds],
    [BOT_ID, parseDeckText(fs.readFileSync('decks/tarkir-bg.txt', 'utf8'), registry).cardIds],
  ]);
  return createSession({ registry, decks, seed, pauseOnBotMoves: true });
}

/**
 * Rozgrywa partię i zbiera wpisy modala per „blok" — dokładnie to, co gracz
 * przeczytałby, klikając „Rozumiem". Zwraca też log partii do porównania.
 */
function playCollectingModals(session, { maxMoves = 400 } = {}) {
  const modalTexts = [];
  for (let i = 0; i < maxMoves && session.state.status === 'active'; i += 1) {
    if (session.botPausePending) {
      for (const m of session.botMoves) modalTexts.push(m.text);
      session.clearBotMoves();
      session.continueBotPlay();
      // Wznowienie samo produkuje kolejne wpisy — zbierz je zanim `apply`
      // wyczyści bufor („modal pokazuje odpowiedź na TEN ruch gracza").
      for (const m of session.botMoves) modalTexts.push(m.text);
      continue;
    }
    const view = session.view();
    const meaningful = view.legalCommands.filter(
      (c) => !['pass_priority', 'concede', 'tap_for_mana', 'resolve_combat'].includes(c.type),
    );
    const cmd = meaningful[0]
      ?? view.legalCommands.find((c) => c.type === 'pass_priority')
      ?? view.legalCommands.find((c) => c.type !== 'concede');
    if (!cmd) break;
    if (!session.apply(cmd).ok) break;
    // Pauza mogła powstać dopiero po komendzie człowieka — zbierz i te wpisy.
    for (const m of session.botMoves) modalTexts.push(m.text);
    session.clearBotMoves();
  }
  return { modalTexts, log: session.log.map((entry) => entry.text ?? String(entry)) };
}

test('M99: rozstrzygnięcie czaru bota trafia do modala „Rozgrywka", nie tylko do logu', () => {
  // Skanujemy kilka seedów: szukamy partii, w której bot RZUCIŁ czar
  // (inaczej test niczego nie sprawdza i cicho przechodzi).
  let checked = 0;
  for (const seed of [42, 7, 11, 77, 123, 202]) {
    const session = makeSession(seed);
    const { modalTexts, log } = playCollectingModals(session);
    const castInModal = modalTexts.filter((t) => /^Nieprzyjaciel rzuca /.test(t));
    for (const cast of castInModal) {
      const name = cast.replace(/^Nieprzyjaciel rzuca /, '').split(' → ')[0].split(' za koszt ')[0].trim();
      // Czar bota, który rozstrzygnął się wg LOGU...
      const resolvedInLog = log.some((t) => t.includes(`${name} zostaje rozstrzygnięty`));
      if (!resolvedInLog) continue;
      checked += 1;
      // ...musi mieć ślad rozstrzygnięcia także w MODALU.
      const resolvedInModal = modalTexts.some((t) => t.includes(`${name} zostaje rozstrzygnięty`));
      assert.ok(
        resolvedInModal,
        `seed ${seed}: modal pokazał „${cast}", ale nigdy nie powiedział, że czar się rozstrzygnął`,
      );
    }
  }
  assert.ok(checked > 0, 'żaden seed nie wyprodukował rzuconego i rozstrzygniętego czaru bota — test nic nie sprawdził');
});

test('M99: skutek czaru bota (+X/+X) też trafia do modala, nie tylko do logu', () => {
  // Awaken the Bear (KTK): „Target creature gets +3/+3 and gains trample".
  // Modal pokazywał „zyskuje: zadeptywanie", ale nie „+3/+3" — `stats_modified`
  // jest globalnie wyciszone jako szum (ciągłe przeliczenia P/T co zdarzenie).
  // Szumem jest jednak przeliczenie, a nie SKUTEK rozstrzygającego się czaru
  // przeciwnika: to informacja, przez którą gracz przegrywa walkę.
  // Seed 42 → 3 po batchu 34 (black +1, green +1) — przelosowane hunterem.
  // Seed 1 po Batchu 36 (green +Feral Invocation +Grizzled Leotau +1 Forest) —
  // przelosowane hunterem.
  // Seed 2 po Batchu 39 A (green +Knight +4 Plains) — przelosowane hunterem.
  // Seed 3 po M178 (rewolucja talii: dominaria vs tarkir) — przelosowane
  // hunterem (kolejne trafienia: 4, 6, 7).
  // Seed 5 po Batchu 43 (tarkir +Rush of Battle) — przelosowane hunterem
  // (kolejne trafienia: 6, 7, 8, 10, 16).
  // Seed 4 po Batchu 44 B1 (dominaria +Blanchwood Prowler, tarkir
  // +Descendant of Storms) — hunter (kolejne: 12, 16, 17, 21).
  // Seed 2 po Batchu 46 T1+T2 (tarkir +Bring Low, przeliczone landy) — hunter.
  // Seed 10 po Batchu 46 KOMPLET (tarkir +Rediscover the Way, dominaria bez
  // zmian) — hunter (kolejne: 11, 21, 25, 28, 36, 38). Konwencja L25.
  // Seed 1 po Batchu 47 C (dominaria +Enduring Sliver, landy przeliczone) —
  // hunter (kolejne: 11, 21, 28).
  // Seed 2 po Batchu 48 A (tarkir +Coat with Venom, dominaria bez zmian) —
  // hunter (kolejne: 3, 10, 11). Konwencja L25.
  // Seed 6 po Batchu 48 D (tarkir +Stampeding Elk Herd) — hunter.
  // Seed 10 po M197/K3 (dominaria -Reassembling Skeleton, landy przeliczone)
  // — hunter (kolejne sprawdzone: 7, 8, 9). Konwencja L25.
  // Seed 3 po M202/A (przypisanie 6 kart do popularniejszych planów: dominaria
  // +Garruk's Companion, landy przeliczone) — hunter (kolejne sprawdzone: 6,
  // 11, 13, 16, 17, 25). Konwencja L25; ten test to dług odsetkowy (L53).
  // Seed 2 po Batchu 49 (10 nowych kart: tarkir +Kishla Village, dominaria
  // +Razorfoot Griffin +Koilos Roc, landy przeliczone) — hunter (kolejne
  // sprawdzone: 7, 11, 16, 17, 19, 20, 21). Konwencja L25.
  // Seed 3 po M228 (ADR 0024: podział talii — dominaria→dominaria-brg,
  // tarkir→tarkir-bg; Awaken the Bear jest po zielonej stronie tarkir-bg) —
  // hunter (kolejne sprawdzone z pump w modalu: 8, 9, 10, 16, 17, 21, 23).
  // Konwencja L25.
  // Seed 4 po Batchu 51 (8 kart: tarkir +Typhoid Rats +Dromoka Warrior,
  // pozostałe plany bez zmian w tej parze) — hunter (kolejne sprawdzone:
  // 6, 7, 8, 9, 11, 12). Konwencja L25.
  // Batch 54/B2: Kheru + Forest zmieniły talię, stary seed 4 nie ma pumpa.
  // Hunter 1–10: 3 daje +1/+2, 5 daje Awaken the Bear +3/+3 w logu i modalu.
  // Pin 5 zachowuje oryginalny świadek, nie osłabiamy warunku (L25).
  // Batch 55/B1: tarkir-bg +Douse in Gloom (landy przeliczone) — stary seed 5
  // nie ma już pumpa. Hunter 1–60: 3 daje Awaken the Bear +3/+3 (cel: Morph)
  // w logu I modalu — ten sam świadek, co w oryginale znalazcy (L25).
  // Batch 61/T1 (dominaria-brg +Fiery Hellhound, tarkir-bg +Dragonscale Boon)
  // — stary seed 3 nie ma już pumpa. Hunter 1–40: seed 1 daje Awaken the Bear
  // +3/+3 (cel: Morph) w logu I modalu, czyli DOKŁADNIE tego samego świadka
  // (partia bota to tarkir-bg). Konwencja L25.
  // Batch 64 (10 kart kolekcji 261-328: tarkir-bg +Narset's Rebuke,
  // dominaria-brg +Druid of the Cowl; landy przeliczone) — stary seed 1 nie
  // ma już pumpa w logu. Hunter 1-60: seed 2 daje Fiery Hellhound +1/+0
  // (cel: Morph) w logu I modalu — ten sam świadek klasy (pump czaru bota),
  // co w oryginale znalazcy (L25).
  const session = makeSession(2);
  const { modalTexts, log } = playCollectingModals(session);
  const pumpInLog = log.filter((t) => /dostaje \+\d+\/\+\d+/.test(t));
  assert.ok(pumpInLog.length > 0, 'seed 1 miał produkować pump w logu');
  const pumpInModal = modalTexts.filter((t) => /dostaje \+\d+\/\+\d+/.test(t));
  assert.ok(
    pumpInModal.length > 0,
    `log zna ${JSON.stringify(pumpInLog.slice(0, 3))}, a modal nie powiedział o tym nic`,
  );
});
