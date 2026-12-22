// M178 (rewolucja talii, ADR 0023): generator talii per PLAN.
//
// Źródło prawdy przydziału planów do talii. Zasady:
//  - plan z >= 15 kartami wspieranymi = własna talia jednoplanowa;
//  - mniejsze plany czekają poza taliami na próg 15 kart (ADR 0033 — od
//    rewolucji worków 2026-12-19 NIE ma worków ani map przydziału);
//  - singleton (1x każda karta), każda wspierana karta w 0 lub 1 talii;
//  - basic landy: ceil(nielandów / 2), kolory proporcjonalnie do pipów
//    kosztów many (każdy kolor z >= 1 pipem dostaje >= 1 land);
//  - deterministycznie: karty sortowane po (manaCost, nazwa), landy na końcu
//    w stałej kolejności WUBRG; format = writeDeckText (round-trip).
//
// Użycie: node tools/generate-plan-decks.mjs   (nadpisuje decks/*.txt)

import fs from 'node:fs';
import { createCardRegistry } from '../src/cards/card-data.js';
import { MANA_COSTS } from '../src/cards/mana-costs-data.js';
import { writeDeckText } from '../src/cards/deck-text.js';
import { splitPlanByColors, needsSplit, SPLIT_THRESHOLD } from './split-deck-colors.mjs';
import { getSourceForObject } from '../src/engine/mana-sources.js';

const SINGLE_PLAN_MIN = 15;

/** Karta liczy się do progu podziału i minimum 15, o ile NIE jest basic-landem. */
function isNonBasic(card) {
  return !card.id.startsWith('basic-');
}

/**
 * Tożsamość kolorystyczna karty dla podziału (ADR 0024, poprawki właściciela):
 *  1. Karta z kolorami w definicji (colors[]) → te kolory (zwykłe czary/stwory).
 *  2. Karta BEZKOLOROWA (ląd, artefakt-„mana rock", stwór devoid) → kolory
 *     MANY, jaką PRODUKUJE, z engine'owego getSourceForObject (L41: jedna
 *     reguła produkcji many, jeden odczyt). Dotyczy WSZYSTKICH kart, nie tylko
 *     lądów: Mind Stone-owy artefakt dający {U} idzie do talii z U tak samo jak
 *     Dimir Guildgate.
 *  3. Źródło bezbarwne ({C}), any-color albo NIE-źródło many → pusta lista →
 *     wypełniacz (balansuje strony, bez tożsamości koloru).
 */
/**
 * D/G (zgłoszenia właściciela): `abilityCostColorsOf` zbiera kolorowe symbole
 * z kosztów zdolności i alternatywnych/dodatkowych kosztów czaru — aktywowanych
 * (`ability.cost.colors`, np. unearth, cycling, equip), opcjonalnej płatności
 * triggera (`trigger.payColors`) oraz deskryptorów `spell.*` (escape,
 * flashback, buyback, cleave). Generator używa tych kosztów wyłącznie jako
 * preferencji płatności dla bezkolorowego wypełniacza, nie zmieniając `colors`
 * karty ani jej strony w głównym podziale.
 *
 * ŚWIADOMY ZAKRES: NIE czytamy `effects[]` ani `qualifier` — tamte `colors`
 * opisują np. TOKEN albo wybór w efekcie, nie koszt karty (Call the Mountain
 * Chocobo tworzy zielonego ptaka, ale sam jest czerwony). Pipy ukryte głębiej
 * niż jedno piętro (np. w `additionalCost.*`) też pomijamy — katalog dziś ich
 * nie ma, a nowy kształt danych wymaga świadomej decyzji.
 *
 * G (2026-09-22, Panic Spellbomb): opcjonalna płatność triggera {R} jest
 * zapisana w `trigger.payColors` i musi kierować bezkolorowy wypełniacz ku R.
 * `abilityCostColorsOf` zachowuje ten koszt razem z pozostałymi kosztami.
 */
export function abilityCostColorsOf(card) {
  const found = new Set();
  const add = (colors) => {
    for (const color of Array.isArray(colors) ? colors : []) {
      if (COLOR_ORDER.includes(color)) found.add(color);
    }
  };
  const objectsIn = (block) => (block && typeof block === 'object' && !Array.isArray(block)
    ? Object.values(block).filter((value) => value && typeof value === 'object' && !Array.isArray(value))
    : []);
  for (const ability of card.abilities ?? []) {
    add(ability?.cost?.colors);
    for (const nested of objectsIn(ability?.cost)) add(nested.colors);
    // G (2026-09-22): opcjonalna płatność wyzwalacza („you may pay {R}”) —
    // ten sam rodzaj faktu co koszt aktywacji, tylko inne pole deskryptora.
    add(ability?.trigger?.payColors);
  }
  const spell = card.spell && typeof card.spell === 'object' ? card.spell : null;
  for (const descriptor of objectsIn(spell)) add(descriptor.colors);
  for (const key of ['additionalCost', 'additionalCosts']) {
    for (const nested of objectsIn(spell?.[key])) add(nested.colors);
  }
  return COLOR_ORDER.filter((color) => found.has(color));
}

export function splitColorsOf(card) {
  const declared = Array.isArray(card.colors) ? card.colors.filter((c) => 'WUBRG'.includes(c)) : [];
  if (declared.length > 0) return declared;
  // Bezkolorowa: sprawdź produkcję many (ląd / artefakt / devoid — bez różnicy).
  const kind = (card.types ?? []).includes('Land') ? 'land'
    : (card.types ?? []).includes('Creature') ? 'creature' : 'artifact';
  const src = getSourceForObject({
    id: card.id, cardId: card.id, kind,
    types: card.types ?? [], subtypes: card.subtypes ?? [],
    abilities: card.abilities ?? [], colors: [],
  }, null);
  // Casting-cost pips (np. Scion Summoner {2}{G}) i ability-cost pips nie
  // zmieniają koloru karty ani jej strony w WYBORZE podziału: Devoid pozostaje
  // bezkolorowy (CR 702.114a), choć {G} nadal wymaga zielonej many (CR 107.4a).
  // Zamiast przenosić cały podział planu, oba rodzaje kosztów kierują wyłącznie
  // wypełniaczem w `distributeColorless` (trzeci argument splitPlanByColors).
  return src?.colors ?? [];
}

/**
 * M181 (ADR 0023 §2/§4, zlecenie właściciela): slug pliku talii z nazwy
 * planu — małe litery, bez diakrytyków, spacje/apostrofy → myślniki.
 * Używany przy AUTOMATYCZNYM powstaniu talii planu, który dobija do 15 kart
 * (ADR 0033: poniżej progu plan czeka poza taliami — nie ma worków).
 */
export function slugifyPlan(plan) {
  const folded = String(plan)
    .replaceAll('ł', 'l').replaceAll('Ł', 'L')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return folded.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * Plany czekające na próg (ADR 0033): 0 < liczba kart nielandowych
 * < SINGLE_PLAN_MIN i bez ręcznego nadpisania w SINGLE_PLAN_DECKS.
 * Karty tych planów nie trafiają do żadnej talii.
 */
export function waitingPlans(registry = createCardRegistry()) {
  const supported = registry.all()
    .filter((c) => c.support?.status === 'supported' && !c.id.startsWith('basic-'));
  const perPlan = new Map();
  for (const card of supported) {
    if (!card.plan) continue;
    perPlan.set(card.plan, (perPlan.get(card.plan) ?? 0) + 1);
  }
  return [...perPlan.entries()]
    .filter(([plan, count]) => count < SINGLE_PLAN_MIN && !SINGLE_PLAN_DECKS[plan])
    .map(([plan, count]) => ({ plan, count }))
    .sort((a, b) => b.count - a.count || a.plan.localeCompare(b.plan));
}

/** Talie jednoplanowe: plan → (plik, nazwa). Wiedźmin wchłania Świat Wiedźmina. */
export const SINGLE_PLAN_DECKS = Object.freeze({
  Innistrad: { file: 'innistrad', name: 'Innistrad' },
  Tarkir: { file: 'tarkir', name: 'Tarkir' },
  Mirrodin: { file: 'mirrodin', name: 'Mirrodin' },
  Dominaria: { file: 'dominaria', name: 'Dominaria' },
  'Warhammer Fantasy': { file: 'warhammer', name: 'Warhammer Fantasy' },
  'Wiedźmin': { file: 'wiedzmin', name: 'Wiedźmin' },
  'Świat Wiedźmina': { file: 'wiedzmin', name: 'Wiedźmin' },
  Alara: { file: 'alara', name: 'Alara' },
  'Forgotten Realms': { file: 'forgotten-realms', name: 'Forgotten Realms' },
  Zendikar: { file: 'zendikar', name: 'Zendikar' },
  Ravnica: { file: 'ravnica', name: 'Ravnica' },
});

const BASIC_BY_COLOR = Object.freeze({ W: 'basic-plains', U: 'basic-island', B: 'basic-swamp', R: 'basic-mountain', G: 'basic-forest' });
const COLOR_ORDER = ['W', 'U', 'B', 'R', 'G'];

/** Kolorowe symbole kosztu many z MANA_COSTS (np. "{2}{B}{G}{U}"), fallback: colors. */
export function coloredPips(card) {
  const cost = MANA_COSTS[card.id];
  const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  if (cost) {
    // M389 (Batch 57, Messenger Falcons {2}{G/U}{W}; usterka ukryta na Esper
    // Stormblade {W/B}{U} w alara.txt): symbol hybrydowy `{X/Y}` płaci JEDEN
    // z dwóch kolorów, więc talia musi mieć co najmniej jedno źródło KTÓREGÓ-
    // KOLWIEK z pary. Rozstrzygamy deterministycznie: pip liczy się do
    // PIERWSZEGO koloru pary w kolejności WUBRG (stabilne, niezależne od
    // kolejności kart; proporcja liczona jak dotąd — jeden pip = jedno
    // wymaganie). Stary regex `\{([WUBRG])\}` gubił cały symbol, więc talia
    // dostawała wyłącznie źródła drugiego koloru pary.
    //
    // ŚWIADOMY ZAKRES: liczy się WYŁĄCZNIE hybryda dwóch KOLORÓW (`{G/U}`).
    // `{W/P}` (Phyrexian, Porcelain Legionnaire) i `{2/W}` (dwubrid) mają
    // alternatywę płatną bez koloru (2 życia / 2 generyczne), więc nie nakładają
    // wymogu źródła — liczenie ich jak pip koloru zawyżałoby proporcję
    // (mirrodin-wu: 4/6 → 5/5 bez powodu; zmierzone w B2).
    for (const m of cost.matchAll(/\{([^}]+)\}/g)) {
      const parts = m[1].split('/');
      if (parts.length === 1) {
        if (pips[parts[0]] != null) pips[parts[0]] += 1;
        continue;
      }
      if (parts.length !== 2 || !parts.every((symbol) => pips[symbol] != null)) continue;
      const color = COLOR_ORDER.indexOf(parts[0]) < COLOR_ORDER.indexOf(parts[1]) ? parts[0] : parts[1];
      pips[color] += 1;
    }
  } else {
    for (const c of card.colors ?? []) if (pips[c] != null) pips[c] += 1;
  }
  return pips;
}

/**
 * Kolory, które karta bezkolorowa może wymagać przy rzuceniu lub użyciu zdolności.
 * `coloredPips` czyta wydrukowany koszt many; `abilityCostColorsOf` zbiera
 * pozostałe koszty. To preferencja strony dla bezkolorowego wypełniacza, nie
 * zmiana `card.colors` ani tożsamości sterującej wyborem podziału.
 */
export function paymentColorsOf(card) {
  const found = new Set(abilityCostColorsOf(card));
  const castingPips = coloredPips(card);
  for (const color of COLOR_ORDER) if (castingPips[color] > 0) found.add(color);
  return COLOR_ORDER.filter((color) => found.has(color));
}

/** Rozkład landów: ceil(n/2) proporcjonalnie do pipów, min 1 na używany kolor.
 * 15g/C (zlecenie właściciela): minimum per kolor to maks pipów JEDNEJ karty
 * (karta z {R}{R} wymusza 2 Góry — proporcja dałaby czasem 1, nie do
 * rzucenia). Niedobór dobierany kosztem innych kolorów (suma stała, nie
 * poniżej ICH minimów); gdy suma minimów przekracza total, total rośnie. */
export function landSplit(cards) {
  let total = Math.ceil(cards.length / 2);
  const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const minNeed = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  // Batch 69 (zasada właściciela): kolor pipa ZDOLNOŚCI (aktywowanej, wyzwalacza
  // z „you may pay", alternatywnego kosztu) też wymaga źródła w talii — nawet
  // gdy koszt czaru go nie zawiera. Ten zbiór wchodzi do „używanych” kolorów,
  // więc dostaje co najmniej jeden ląd (minimum per kolor, bez zmiany sumy).
  const abilityColors = new Set();
  const abilityWeight = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  for (const card of cards) {
    const p = coloredPips(card);
    for (const c of COLOR_ORDER) {
      pips[c] += p[c];
      if (p[c] > minNeed[c]) minNeed[c] = p[c];
    }
    for (const c of abilityCostColorsOf(card)) {
      abilityColors.add(c);
      abilityWeight[c] += 1; // liczba kart wymagających koloru w zdolności
    }
  }
  const used = COLOR_ORDER.filter((c) => pips[c] > 0 || abilityColors.has(c));
  // O1 (audyt PR #123): talia w całości bezkolorowa → JAWNY błąd zamiast
  // NaN-crashu (`remainders[i % 0]` → TypeError głęboko w pętli doboru).
  // Kontrakt narzędzia: basic landy dobieramy pod KOLOROWE pipy — plan bez
  // żadnego pipa nie ma czego rozkładać (ewentualne Wastes to świadoma
  // decyzja projektowa, nie wypadkowa proporcji).
  if (used.length === 0) {
    throw new Error(`landSplit: plan bez kolorowych pipów (${cards.length} kart) — co najmniej jedna karta musi mieć kolorowy symbol many`);
  }
  for (const c of used) if (minNeed[c] < 1) minNeed[c] = 1;
  const minSum = used.reduce((acc, c) => acc + minNeed[c], 0);
  if (minSum > total) total = minSum;
  // Audyt PR #168/A-5: po dodaniu pipów zdolności do `used` plan może NIE
  // mieć żadnego pipa drukowanego (np. same Secluded Steppe + cycling {W}).
  // Samo minimum nie wystarcza: `0 / sum(pips)=0/0` dałoby NaN. W TYM JEDNYM
  // przypadku używamy wag zdolności; dla planów z drukowanym pipem wynik
  // musi zostać identyczny z dotychczasowym (zdolność nadal daje min. 1).
  const printedSum = used.reduce((acc, c) => acc + pips[c], 0);
  const weights = printedSum > 0 ? pips : abilityWeight;
  const sum = used.reduce((acc, c) => acc + weights[c], 0);
  const out = {};
  let assigned = 0;
  const remainders = [];
  for (const c of used) {
    const exact = (weights[c] / sum) * total;
    const base = Math.max(minNeed[c], Math.floor(exact));
    out[c] = base;
    assigned += base;
    remainders.push([c, exact - Math.floor(exact)]);
  }
  // Dobierz/odbierz do sumy: największe reszty dostają (deterministycznie,
  // remis → kolejność WUBRG); przy nadmiarze zabieraj od najmniejszych reszt,
  // nie schodząc poniżej minimum koloru (15g/C).
  remainders.sort((a, b) => (b[1] - a[1]) || (COLOR_ORDER.indexOf(a[0]) - COLOR_ORDER.indexOf(b[0])));
  let i = 0;
  while (assigned < total) { out[remainders[i % remainders.length][0]] += 1; assigned += 1; i += 1; }
  i = remainders.length - 1;
  while (assigned > total && i >= 0) {
    const c = remainders[i][0];
    if (out[c] > minNeed[c]) { out[c] -= 1; assigned -= 1; } else { i -= 1; }
  }
  return out;
}

export function buildDecks(registry = createCardRegistry()) {
  // Basic landy poznajemy po id (UWAGA: tablica VIRTUAL_BASIC_LANDS zawiera
  // historycznie także realne karty batchów 24+ — nie nadaje się na filtr).
  const supported = registry.all().filter((c) => c.support?.status === 'supported'
    && !c.id.startsWith('basic-'));
  // M181 (ADR 0023): najpierw liczymy karty per plan — próg decyduje
  // o AUTOMATYCZNYM utworzeniu własnej talii planu (ADR 0033: bez worków).
  const perPlan = new Map();
  for (const card of supported) perPlan.set(card.plan, (perPlan.get(card.plan) ?? 0) + 1);

  // Rewolucja worków (właściciel 2026-12-19, ADR 0033): talie budują
  // wyłącznie plany łapiące się na limity (≥ SINGLE_PLAN_MIN kart
  // nielandowych; scalone plany przez SINGLE_PLAN_DECKS). Karty planów
  // poniżej progu NIE trafiają do żadnej talii — czekają na przekroczenie
  // progu; raport `waitingPlans` (wyjście generatora) to ich widoczny ślad,
  // nie cichy no-op. Próg → automatyczna talia (M181): nie ma worków,
  // z których plan mógłby „awansować".
  const decks = new Map(); // file -> { name, cards: [] }
  for (const card of supported) {
    const plan = card.plan;
    if (!plan) throw new Error(`Karta bez planu: ${card.id} — uzupełnij plan w card-data`);
    let file; let name;
    if (SINGLE_PLAN_DECKS[plan]) {
      // Jawne nadpisania nazw/plików (np. wiedzmin ← Wiedźmin + Świat
      // Wiedźmina) mają pierwszeństwo przed automatem.
      ({ file, name } = SINGLE_PLAN_DECKS[plan]);
    } else if ((perPlan.get(plan) ?? 0) >= SINGLE_PLAN_MIN) {
      // M181: plan dobił do progu — automatyczna talia slugiem planu.
      file = slugifyPlan(plan);
      name = plan;
    } else {
      continue; // plan czeka na próg (ADR 0033) — karta poza taliami
    }
    if (!decks.has(file)) decks.set(file, { name, cards: [] });
    decks.get(file).cards.push(card);
  }

  // M228 (ADR 0024): OBOWIĄZKOWY podział kolorystyczny talii planu,
  // która osiągnęła próg (>= SPLIT_THRESHOLD kart nielandowych, tzn. poza
  // basic-landami). „Nieland" = wszystko poza basic-landami (spójnie
  // z validateDeck: karty utility-land liczą się do progu i minimum 15).
  const splitDecks = new Map();
  for (const [file, entry] of decks) {
    const nonBasic = entry.cards.filter(isNonBasic);
    if (!needsSplit(nonBasic.length)) { splitDecks.set(file, entry); continue; }
    const split = splitPlanByColors(nonBasic, splitColorsOf, paymentColorsOf);
    if (!split) {
      // Fallback (decyzja właściciela „fill_then_keep"): plan zbyt jednokolorowy,
      // by dać dwie talie >=15 — ZOSTAW jedną talię i ostrzeż. Nie tworzymy
      // sztucznej, niespójnej talii.
      console.warn(`[generator] UWAGA: plan „${entry.name}” ma ${nonBasic.length} kart nielandowych `
        + `(>= ${SPLIT_THRESHOLD}), ale nie da się go podzielić kolorystycznie na dwie talie `
        + `>=${SINGLE_PLAN_MIN} — zostaje jedną talią (ADR 0024, fallback).`);
      splitDecks.set(file, entry);
      continue;
    }
    // Dwie talie: <slug>-<koloryA> i <slug>-<koloryB>. Nazwa czytelna z kolorami.
    const nameA = `${entry.name} (${split.suffixA.toUpperCase()})`;
    const nameB = `${entry.name} (${split.suffixB.toUpperCase()})`;
    splitDecks.set(`${file}-${split.suffixA}`, { name: nameA, cards: split.a });
    splitDecks.set(`${file}-${split.suffixB}`, { name: nameB, cards: split.b });
    console.warn(`[generator] PODZIAŁ: „${entry.name}” (${nonBasic.length} kart) → `
      + `„${file}-${split.suffixA}” (${split.a.length}) + „${file}-${split.suffixB}” (${split.b.length}) `
      + `[leak ${split.leak}, imbalance ${split.imbalance}] (ADR 0024).`);
  }

  const files = new Map();
  for (const [file, { name, cards }] of [...splitDecks.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    cards.sort((a, b) => ((a.manaCost ?? 0) - (b.manaCost ?? 0)) || a.name.localeCompare(b.name));
    const lands = landSplit(cards);
    const cardIds = [...cards.map((c) => c.id)];
    for (const c of COLOR_ORDER) {
      for (let k = 0; k < (lands[c] ?? 0); k += 1) cardIds.push(BASIC_BY_COLOR[c]);
    }
    files.set(file, writeDeckText({ name, cardIds }, registry));
  }
  return files;
}

const isMain = process.argv[1] && process.argv[1].endsWith('generate-plan-decks.mjs');
if (isMain) {
  const files = buildDecks();
  for (const old of fs.readdirSync('decks').filter((f) => f.endsWith('.txt'))) {
    if (!files.has(old.replace(/\.txt$/, ''))) fs.unlinkSync(`decks/${old}`);
  }
  for (const [file, text] of files) fs.writeFileSync(`decks/${file}.txt`, text);
  const waiting = waitingPlans();
  if (waiting.length) {
    console.log(`[generator] Poza taliami (plan < ${SINGLE_PLAN_MIN} nielandowych — czekają na próg, ADR 0033):`,
      waiting.map((w) => `${w.plan} (${w.count})`).join(', '));
  }
  console.log(`Zapisano ${files.size} talii:`, [...files.keys()].join(', '));
}
