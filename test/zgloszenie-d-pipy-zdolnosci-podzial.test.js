// Zgłoszenie D (2026-09-20, uwagi z gry): „Simian Simulacrum... jego zdolność
// (Unearth) wymaga 2 zielonej many. Wkładanie go do talii Dominaria (WU) jest
// mało sensowne. Powinien trafić do talii Dominaria (BRG). Musisz zmodyfikować
// skrypt dzielący karty na talie, żeby przy podziale bezkolorowych kart brał
// pod uwagę pipy kosztów zdolności lub/i wytwarzaną manę."
//
// Reguła podziału: bezkolorowa karta pozostaje bezkolorowa (Devoid, CR 702.114a),
// lecz kolorowe symbole many w jej koszcie rzucenia nadal wymagają właściwego
// koloru many (CR 107.4a). Koszt rzucenia i koszty zdolności są preferencją strony
// dla wypełniacza; nie zmieniają `colors[]` ani wyboru masek/sufiksów podziału.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  abilityCostColorsOf, buildDecks, coloredPips, paymentColorsOf, splitColorsOf,
} from '../tools/generate-plan-decks.mjs';
import { splitPlanByColors, MIN_NONLAND } from '../tools/split-deck-colors.mjs';
import { createCardRegistry } from '../src/cards/card-data.js';
import { parseDeckText } from '../src/cards/deck-text.js';

const registry = createCardRegistry();

test('D/1: pipy kosztów zdolności czytamy z deskryptorów (aktywowane, alternatywne), nie z efektów', () => {
  const pips = (id) => abilityCostColorsOf(registry.get(id)).join('');
  // Zdolność aktywowana (unearth) — sedno zgłoszenia.
  assert.equal(pips('simian-simulacrum'), 'G', 'Simian Simulacrum: unearth {2}{G}{G}');
  assert.equal(pips('welder-automaton'), 'R', 'Welder Automaton: zdolność za {R}');
  assert.equal(pips('balamb-garden-seed-academy'), 'UG', 'dwie zdolności w dwóch kolorach (porządek WUBRG)');
  // Koszt alternatywny/dodatkowy CZARU (deskryptory bezpośrednie `spell.*`).
  assert.equal(pips('sleep-of-the-dead'), 'U', 'escape {U}');
  assert.equal(pips('lunar-rejection'), 'U', 'cleave {U}');
  // PUŁAPKA: efekt tworzący KOLOROWY token nie jest kosztem karty (Chocobo
  // tworzy zielonego ptaka, ale jego pip jest czerwony — z flashbacku).
  assert.equal(pips('call-the-mountain-chocobo'), 'R', 'kolor tokenu z efektu NIE liczy się do kart');
  // Karta bez zdolności z kolorowym kosztem — brak pipów.
  assert.equal(pips('lightwalker'), '', 'zwykły stwór bez kolorowych kosztów zdolności');
  assert.equal(pips('basic-forest'), '', 'land podstawowy');
});

test('D/2: karta bezkolorowa z pipami idzie na stronę, która może je zapłacić (nie na balans)', () => {
  // 16 kart W + 16 kart G (obie strony >= MIN_NONLAND) + bezkolorowe
  // wypełniacze; jeden z nich ma zielony pip zdolności.
  const w = Array.from({ length: MIN_NONLAND + 1 }, (_, i) => ({ id: `w${i}`, colors: ['W'], types: ['Creature'] }));
  const g = Array.from({ length: MIN_NONLAND + 1 }, (_, i) => ({ id: `g${i}`, colors: ['G'], types: ['Creature'] }));
  const fillers = [
    { id: 'neutral-1', colors: [], types: ['Artifact'] },
    { id: 'neutral-2', colors: [], types: ['Artifact'] },
    { id: 'green-ability', colors: [], types: ['Artifact'] },
  ];
  const pipsOf = (card) => (card.id === 'green-ability' ? ['G'] : []);
  const withPips = splitPlanByColors([...w, ...g, ...fillers], (c) => c.colors, pipsOf);
  const greenSide = withPips.a.some((c) => c.id === 'green-ability') ? withPips.a : withPips.b;
  const whiteSide = greenSide === withPips.a ? withPips.b : withPips.a;
  assert.ok(greenSide.some((c) => c.id === 'green-ability'),
    'karta z pipem {G} musi być po stronie z zielenią');
  assert.ok(!whiteSide.some((c) => c.id === 'green-ability'), 'nie po stronie bez zieleni');
  // Kompatybilność: bez preferencji (stary kontrakt dwuargumentowy) wynik jest
  // taki jak przed zgłoszeniem — balans liczności.
  const withoutPips = splitPlanByColors([...w, ...g, ...fillers], (c) => c.colors);
  assert.equal(withoutPips.a.length + withoutPips.b.length, withPips.a.length + withPips.b.length,
    'preferencja nie gubi kart');
  assert.equal(withPips.a.length + withPips.b.length, w.length + g.length + fillers.length);
});

test('D/3: realny generator — Simian Simulacrum w Dominaria (WRG), nie w (UB)', () => {
  const files = buildDecks(registry);
  const dominariaUb = files.get('dominaria-ub');
  const dominariaWrg = files.get('dominaria-wrg');
  assert.ok(dominariaUb && dominariaWrg,
    'podział Dominarii: strony to UB i WRG');
  assert.match(dominariaWrg, /1x Simian Simulacrum/,
    'karta z unearth {2}{G}{G} trafia do talii, która ma zieleń (WRG)');
  assert.doesNotMatch(dominariaUb, /Simian Simulacrum/,
    'i NIE zostaje w talii bez zieleni (UB)');
  // Mirrodin: Trigon of Corruption ({B} w koszcie zdolności) po stronie z B.
  assert.match(files.get('mirrodin-brg'), /1x Trigon of Corruption/);
  assert.doesNotMatch(files.get('mirrodin-wu'), /Trigon of Corruption/);
  // Talie zachowują próg ADR 0024 (obie strony >= 15 kart nielandowych).
  // „Nielandowe" w ADR 0024 = wszystko poza landami PODSTAWOWYMI (plan
  // dopisuje basic landy pod pipy, a te nie liczą się do progu).
  const nonland = (text) => parseDeckText(text, registry).cardIds
    .filter((cardId) => !cardId.startsWith('basic-')).length;
  assert.ok(nonland(dominariaUb) >= MIN_NONLAND, `dominaria-ub ma ${nonland(dominariaUb)} kart nielandowych`);
  assert.ok(nonland(dominariaWrg) >= MIN_NONLAND, `dominaria-wrg ma ${nonland(dominariaWrg)} kart nielandowych`);
});

test('Scion Summoner: koszt rzucenia {G} kieruje bezkolorowy wypełniacz do Zendikar BRG', () => {
  const scion = registry.get('scion-summoner');
  assert.ok(scion, 'Scion Summoner jest kartą wspieraną w rejestrze');
  assert.deepEqual(scion.colors, [], 'Devoid zachowuje bezkolorowość karty (CR 702.114a)');
  assert.deepEqual(splitColorsOf(scion), [], 'koszt {G} nie zmienia koloru ani tożsamości podziału');
  assert.deepEqual(abilityCostColorsOf(scion), [], 'zielony symbol nie pochodzi z kosztu zdolności');
  assert.equal(coloredPips(scion).G, 1, 'koszt {2}{G} wymaga zielonej many (CR 107.4a)');
  assert.deepEqual(paymentColorsOf(scion), ['G'], 'zielony pip rzucenia służy wyłącznie do preferencji płatności');

  const files = buildDecks(registry);
  const zendikarWu = files.get('zendikar-wu');
  // Batch 77 E1 (2026-12-05): drugi czarny druk planu (Bone Splinters BFZ, obok
  // Kozilek's Translator) dopisał B do sufiksu strony — generator przemianował
  // `zendikar-rg` na `zendikar-brg` (ADR 0024; migracja jak Dominaria, F-22).
  const zendikarRg = files.get('zendikar-brg');
  assert.ok(zendikarWu && zendikarRg, 'Zendikar pozostaje podzielony na WU i BRG');
  assert.equal(files.get('zendikar-rg'), undefined, 'stara nazwa strony nie wraca');
  assert.match(zendikarRg, /1x Scion Summoner/, 'Scion Summoner trafia do strony zielonej');
  assert.doesNotMatch(zendikarWu, /Scion Summoner/, 'Scion Summoner nie trafia do WU');
  assert.match(fs.readFileSync('decks/zendikar-brg.txt', 'utf8'), /1x Scion Summoner/,
    'wygenerowana talia BRG została zapisana z poprawnym przydziałem');
  assert.doesNotMatch(fs.readFileSync('decks/zendikar-wu.txt', 'utf8'), /Scion Summoner/,
    'wygenerowana talia WU nie zawiera karty');

  const nonlands = (text) => parseDeckText(text, registry).cardIds
    .filter((cardId) => !cardId.startsWith('basic-'));
  const wuIds = nonlands(zendikarWu);
  const rgIds = nonlands(zendikarRg);
  assert.ok(wuIds.length >= MIN_NONLAND && rgIds.length >= MIN_NONLAND,
    `obie strony zachowują minimum ${MIN_NONLAND} kart nielądowych`);
  // Batch 75: plan Zendikar +2 (Battle Hurda → WU, Kozilek's Translator → RG) → 32.
  // Batch 77 E1: +1 (Bone Splinters BFZ → BRG) → 33.
  // Batch 77 E6: +1 (Drowner of Truth — devoid, hybryda {G/U} liczona do U
  // w kolejności WUBRG, `coloredPips`) → WU → 34.
  // Batch 78 E2: +1 (Surrakar Banisher → WU) → 35.
  assert.equal(wuIds.length + rgIds.length, 35, 'żadna z 35 kart planu nie znika');
  assert.equal(new Set([...wuIds, ...rgIds]).size, 35, 'każda karta planu pozostaje singletonem');
});

/**
 * Wyjątki D/4 (karty BEZKOLOROWE) — nazwane, zliczone i sprawdzone
 * MECHANICZNIE, jak wyjątki D/5. Wpis dopuszczalny tylko wtedy, gdy talia
 * NAPRAWDĘ płaci pip: strażnik wymaga w niej źródła many (basic land) na
 * każdy kolor spoza sufiksu — inaczej wyjątek byłby cichym przyzwoleniem.
 *
 * Batch 74/663 (Temur Banner): `{G}{U}{R}, {T}, Sacrifice: draw a card`.
 * Generator (ADR 0024, `splitPlanByColors`) trzyma kartę po stronie z
 * WIĘKSZOŚCIĄ kolorów produkcji — U i R (sufiks `wur`), a G przypada stronie
 * `bg`. Koszt zdolności nadal jest płacalny: `landSplit` (reguła Batch 69)
 * dokłada do talii basic land KAŻDEGO koloru pipa, więc `tarkir-wur` ma
 * Las. Wyjątek jest więc o SUFIKSIE (nazwie), nie o rzucalności — dlatego
 * test niżej dodatkowo weryfikuje obecność źródła.
 */
const WYJATKI_PIPY_BEZBARWNYCH = new Map([
  ['temur-banner', { talia: 'tarkir-wur.txt', pipyPozaSufiksem: 'g' }],
]);

test('D/4: niezmiennik talii dzielonych — bezkolorowa karta z pipami ma je pokryte sufiksem', () => {
  // Strażnik ogólny (nie na jedną kartę): każda talia o sufiksie kolorów
  // (efekt podziału ADR 0024) musi mieć źródła na pipy WSZYSTKICH swoich
  // bezkolorowych kart z kolorowymi kosztami zdolności — inaczej karta
  // siedzi w talii, która nie może użyć jej zdolności (klasa zgłoszenia D).
  const splitDecks = fs.readdirSync('decks')
    .filter((file) => file.endsWith('.txt'))
    .filter((file) => {
      const suffix = file.replace(/\.txt$/, '').split('-').pop() ?? '';
      return /^[wubrg]+$/.test(suffix) && new Set(suffix).size === suffix.length;
    });
  assert.ok(splitDecks.length >= 8, `znaleziono talie dzielone: ${splitDecks.length}`);
  const naruszenia = [];
  for (const file of splitDecks) {
    const suffix = file.replace(/\.txt$/, '').split('-').pop();
    const cardIds = parseDeckText(fs.readFileSync(`decks/${file}`, 'utf8'), registry).cardIds;
    for (const cardId of cardIds) {
      const card = registry.get(cardId);
      if (!card || (card.colors ?? []).some((color) => 'WUBRG'.includes(color))) continue;
      const missing = abilityCostColorsOf(card)
        .filter((color) => !suffix.includes(color.toLowerCase()));
      if (missing.length === 0) continue;
      // Nazwany wyjątek (jak D/5) — inaczej czerwony, żeby luka nie była cicha.
      const w = WYJATKI_PIPY_BEZBARWNYCH.get(cardId);
      assert.ok(w, `${file}: karta ${cardId} ma pipy ${abilityCostColorsOf(card).join('')} `
        + `poza sufiksem ${suffix} — przenieś ją do talii, która je płaci, albo dopisz `
        + 'nazwany wyjątek z usprawiedliwieniem (D/4)');
      assert.equal(w.talia, file, `wyjątek dla ${cardId} wskazuje ${w.talia}, a karta jest w ${file}`);
      assert.equal(w.pipyPozaSufiksem, missing.map((c) => c.toLowerCase()).join(''),
        `wyjątek dla ${cardId} opisuje pipy ${w.pipyPozaSufiksem}, a brakujące to `
        + missing.map((c) => c.toLowerCase()).join(''));
      // …i wyjątek jest PŁACALNY: talia ma basic land każdego brakującego koloru.
      for (const color of missing) {
        assert.ok(talieMaZrodlo(cardIds, color),
          `${cardId}: pipy ${missing.join('')} poza sufiksem ${suffix} i BEZ źródła many `
          + `w talii — to nie jest wyjątek nazewniczy, tylko karta nie do użycia`);
      }
      naruszenia.push(cardId);
    }
  }
  // (b) ratchet: martwy wyjątek (naruszenie zniknęło) też czerwieni.
  const trafione = new Set(naruszenia);
  for (const cardId of WYJATKI_PIPY_BEZBARWNYCH.keys()) {
    assert.ok(trafione.has(cardId),
      `wyjątek D/4 dla ${cardId} jest MARTWY (karta nie łamie już sufiksu) — usuń wpis`);
  }
  // Karta bezkolorowa bez pipów zdolności nadal jest wypełniaczem (balans).
  assert.deepEqual(abilityCostColorsOf(registry.get('simian-simulacrum')).length > 0, true);
  assert.equal(typeof splitColorsOf, 'function', 'tożsamość z produkcji many zostaje jedną funkcją (L41)');
});

// -----------------------------------------------------------------------------
// D/5 (uzupełnienie 2026-09-20c) — ten sam niezmiennik co D/4, ale dla KART
// KOLOROWYCH. Zgłoszenie właściciela: „Czemu świadomie nie naprawiane? Błędy
// powinny być natychmiast naprawiane" — pozycja audytu PR #130 §6 („pipy
// zdolności kart kolorowych") była dziurą w pinie: D/4 pomija karty z kolorem
// w tożsamości (`continue`), więc klasa była NIEZMIERZONA, nie „świadomie
// nienaprawiona".
//
// Pomiar 2026-09-20c (wszystkie 25 talii w `decks/`, pipy z
// `abilityCostColorsOf` vs sufiks talii): DWA naruszenia, oba poniżej nazwane i
// usprawiedliwione mechanicznie. Drugie (Dragonbroods' Relic) znalazł DOPIERO
// ten strażnik — jednorazowy skrypt pomiarowy z audytu go nie pokazał, co jest
// najlepszym dowodem, że klasa potrzebuje pinu, a nie sprzątania (L5).
// „Pary" z raportu audytu (balamb-garden-seed-academy UG, merchants-dockhand /
// welder-automaton R, secluded-steppe W, immersturm-skullcairn) naruszeniami NIE
// są: sufiksy ich talii pokrywają te pipy.
//
// Strażnik wymaga, by każdy taki przypadek był (a) nazwany, (b) zliczony
// (ratchet w obie strony — martwy wyjątek też czerwieni), (c) usprawiedliwiony
// MECHANICZNIE: talia pokrywa kolory karty (rzucalność wg `MANA_COSTS`), talia
// siostrzana płaci brakujące pipy, ale NIE pokrywa kolorów karty (przeniesienie
// byłoby stratą większą), a pipy zdolności są zgodne z rejestrem.
const WYJATKI_PIPY_KART_KOLOROWYCH = new Map([
]);

const BASIC_ZRODLA = Object.freeze({ W: 'basic-plains', U: 'basic-island', B: 'basic-swamp', R: 'basic-mountain', G: 'basic-forest' });
function talieMaZrodlo(cardIds, color) {
  return cardIds.includes(BASIC_ZRODLA[color.toUpperCase()]);
}

function sufiksTalii(plik) {
  const suffix = plik.replace(/\.txt$/, '').split('-').pop() ?? '';
  return /^[wubrg]+$/.test(suffix) && new Set(suffix).size === suffix.length ? suffix : null;
}

function talieDzielone() {
  return fs.readdirSync('decks').filter((plik) => plik.endsWith('.txt') && sufiksTalii(plik));
}

function rodzinaTalii(plik) {
  return plik.replace(/\.txt$/, '').split('-').slice(0, -1).join('-');
}

test('D/5: niezmiennik talii dzielonych — kolorowa karta z pipami zdolności poza sufiksem musi być nazwanym, usprawiedliwionym wyjątkiem', () => {
  const talie = talieDzielone();
  assert.ok(talie.length >= 8, `talie dzielone: ${talie.length}`);

  const naruszenia = [];
  for (const plik of talie) {
    const suffix = sufiksTalii(plik);
    const cardIds = parseDeckText(fs.readFileSync(`decks/${plik}`, 'utf8'), registry).cardIds;
    for (const cardId of cardIds) {
      const card = registry.get(cardId);
      // D/4 pilnuje kart BEZKOLOROWYCH — tu domykamy kolorowe (ta sama klasa).
      if (!card || !(card.colors ?? []).some((color) => 'WUBRG'.includes(color))) continue;
      // Batch 69 (zasada właściciela): pip zdolności wymaga ŹRÓDŁA w talii — co
      // najmniej jednego podstawowego lądu tego koloru (generator dokłada go
      // przy rozkładzie landów), a nie samego sufiksu nazwy talii.
      const missing = abilityCostColorsOf(card)
        .filter((color) => !talieMaZrodlo(cardIds, color));
      if (missing.length > 0) {
        naruszenia.push({
          plik, cardId,
          missing: missing.map((c) => c.toLowerCase()).join(''), // porządek WUBRG (jak abilityCostColorsOf)
          kolory: (card.colors ?? []).join(''),
        });
      }
    }
  }

  // (a) każde naruszenie ma nazwany wyjątek — inaczej jest dziurą po cichu.
  for (const n of naruszenia) {
    const w = WYJATKI_PIPY_KART_KOLOROWYCH.get(n.cardId);
    assert.ok(w,
      `${n.plik}: kolorowa karta ${n.cardId} (kolory ${n.kolory}) ma pipy {${n.missing.toUpperCase()}} `
      + 'poza sufiksem talii — przenieś ją do talii, która je płaci, albo dopisz nazwany '
      + 'wyjątek z usprawiedliwieniem (D/5)');
    assert.equal(w.talia, n.plik,
      `wyjątek dla ${n.cardId} wskazuje ${w.talia}, a naruszenie jest w ${n.plik}`);
    assert.equal(w.pipyPozaSufiksem, n.missing,
      `wyjątek dla ${n.cardId} opisuje pipy poza sufiksem ${w.pipyPozaSufiksem}, a brakujące to ${n.missing}`);
  }

  // (b) ratchet w dół: martwy wyjątek (naruszenie zniknęło) czerwieni test.
  const trafione = new Set(naruszenia.map((n) => n.cardId));
  for (const cardId of WYJATKI_PIPY_KART_KOLOROWYCH.keys()) {
    assert.ok(trafione.has(cardId),
      `wyjątek ${cardId} jest martwy — naruszenie zniknęło (karta przeniesiona albo zmieniona), usuń wpis`);
  }
  // (b) ratchet w górę: liczba wyjątków jest przypięta do pomiaru.
  // Batch 69 (2026-10-20, decyzja właściciela): pip zdolności poza sufiksem nie
  // jest już wyjątkiem — generator daje talii źródło brakującego koloru (jeden
  // podstawowy ląd, `landSplit`). Oba dawne wpisy (mournful-zombie,
  // dragonbroods-relic) padły na ratchecie, więc mapa jest pusta.
  assert.equal(WYJATKI_PIPY_KART_KOLOROWYCH.size, 0,
    `nazwanych wyjątków „kolorowa karta z niepłacalnym pipem zdolności\" jest `
    + `${WYJATKI_PIPY_KART_KOLOROWYCH.size}, po zasadzie źródła w talii ma być 0`);

  // (c) usprawiedliwienie mechaniczne (nie „bo tak"): rzucalność tu, strata tam.
  for (const [cardId, w] of WYJATKI_PIPY_KART_KOLOROWYCH) {
    assert.ok(w.powod && w.powod.length > 40, `wyjątek ${cardId} musi mieć opisane usprawiedliwienie`);
    const card = registry.get(cardId);
    assert.ok(card, `wyjątek ${cardId} dotyczy karty nieobecnej w rejestrze`);
    assert.equal(abilityCostColorsOf(card).join(''), w.pipyZdolnosci,
      `wyjątek ${cardId} opisuje pipy zdolności ${w.pipyZdolnosci}, a rejestr daje ${abilityCostColorsOf(card).join('')}`);
    const suffix = sufiksTalii(w.talia);
    assert.ok(suffix, `wyjątek ${cardId} wskazuje talię bez sufiksu kolorów: ${w.talia}`);
    const kolory = (card.colors ?? []).map((c) => c.toLowerCase());
    assert.deepEqual(kolory.filter((c) => !suffix.includes(c)), [],
      `${w.talia} nie pokrywa kolorów karty ${cardId} (${kolory.join('')}) — karta byłaby `
      + 'nierzuca, więc wyjątek nie dotyczy pipów zdolności, tylko złego podziału');
    const missing = w.pipyPozaSufiksem.split('');
    const siostry = talie.filter((plik) => plik !== w.talia && rodzinaTalii(plik) === rodzinaTalii(w.talia));
    assert.ok(siostry.length >= 1,
      `${w.talia} nie ma talii siostrzanej (rodzina ${rodzinaTalii(w.talia)}) — przypadek nie jest `
      + 'konfliktem dwustronnym, więc kartę da się po prostu przenieść');
    for (const siostra of siostry) {
      const suffixS = sufiksTalii(siostra);
      assert.ok(missing.every((pip) => suffixS.includes(pip)),
        `${siostra} nie płaci pipów {${missing.join('').toUpperCase()}} karty ${cardId} — `
        + 'przeniesienie nic by nie dało, więc wyjątek jest bezprzedmiotowy');
      assert.ok(kolory.some((c) => !suffixS.includes(c)),
        `${siostra} pokrywa kolory karty ${cardId} (${kolory.join('')}) — przeniesienie tam byłoby `
        + `lepsze niż ${w.talia}; popraw podział zamiast trzymać wyjątek`);
    }
  }
});
