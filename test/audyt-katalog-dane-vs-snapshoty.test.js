// Audyt batcha 64 / R-3 — STRAŻ katalog–snapshot (PR #159).
//
// Źródłem porównania są snapshoty właściciela w `docs/cards/`. Test nie może
// uznawać luk pokrycia za zielony wynik: dokładna lista brakujących snapshotów
// i osierocony snapshot są przypięte osobno. Dla kart wielostronnych cechy
// porównujemy z przednią twarzą, jeśli snapshot ją rozbija w `card_faces`.
//
// Granice danych:
//   • `cmc` jest snapshotowym polem mana value; tokeny mają inny koszt druku niż
//     reprezentacja tokenu w katalogu, więc nie porównujemy tokenowego MV/setu;
//   • P/T z `*`, X lub `+` jest dynamiczne i nie jest tu przypinane;
//   • Scryfall top-level `keywords` może agregować obie strony oraz keyword
//     actions. Kierunek odwrotny ograniczony jest do jawnej listy keyword
//     abilities modelowanych przez `def.keywords`; DFC muszą też drukować je na
//     froncie. Devoid jest mapowane na kolor, a `transform` pomijane jako akcja.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCardRegistry } from '../src/cards/card-data.js';

const KORZEN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KATALOG_SNAPSHOTOW = path.join(KORZEN, 'docs', 'cards');
const registry = createCardRegistry();

// Właściciel dopuszcza brak snapshotu dla tych 61 wpisów; każdy nowy wyjątek
// wymaga jawnej aktualizacji tej listy albo dodania snapshotu do repo.
const BEZ_SNAPSHOTU = Object.freeze([
  'balamb-garden-airborne',
  'ballista-wielder',
  'basic-forest',
  'basic-island',
  'basic-mountain',
  'basic-plains',
  'basic-swamp',
  'bladewheel-chariot',
  'dire-strain-brawler',
  // Batch 77/E6: tył MDFC — pokryty snapshotem frontu (drowner-of-truth).
  'drowned-jungle',
  'guidestone-compass',
  'homicidal-brute',
  'krallenhorde-wantons',
  'shiva-warden-of-ice',
  'token_bird_chocobo',
  'token_bird_soldier',
  'token_boar',
  'token_cat',
  'token_citizen',
  'token_clone',
  'token_clue',
  'token_dinosaur',
  'token_eldrazi_scion',
  'token_elemental',
  'token_elf_warrior',
  'token_faerie',
  'token_food',
  'token_forest_dryad',
  'token_germ',
  'token_goblin',
  'token_goblin_construct',
  'token_hero',
  'token_heron_spirit',
  'token_human',
  'token_human_citizen',
  'token_incubator',
  'token_insect',
  // Batch 75: token Junk (Mister Gutsy) — jak pozostałe tokeny, bez snapshotu.
  'token_junk',
  'token_kithkin',
  'token_knight',
  'token_merfolk',
  // Batch 74: tokeny Ról (Royal/Sorcerer/Monster) — druk TWOE, bez osobnych plików.
  'token_monster_role',
  'token_mutagen',
  'token_orc_army',
  'token_phyrexian',
  'token_phyrexian_mite',
  'token_powerstone',
  'token_rat',
  'token_reliquary_dragon',
  'token_robot',
  // Batch 74: tokeny Ról — j.w.
  'token_royal_role',
  'token_skeleton',
  'token_soldier',
  'token_soldier_lifelink',
  // Batch 74: token Ról — j.w.
  'token_sorcerer_role',
  'token_spirit',
  'token_spirit_flying',
  'token_spirit_red_white',
  'token_squirrel',
  'token_thopter',
  'token_treasure',
  'token_vampire_demon',
  'token_wizard',
  'token_wolf',
  'token_zombie',
  'token_zombie_army',
  'wing-shredder',
  // Batch 73: Bladewheel Chariot — tył TDFC Spring-Loaded Sawblades, brak
  // osobnego pliku Scryfall (w scryfall-spring-loaded-sawblades.json).
]);
// Batch 67 (2026-10-14): snapshoty 10 kart leżą w repo PRZED definicjami
// (procedura `HOW_TO_ADD_CARD.md` krok 1 — pobór ze Scryfall jest pierwszy;
// plan: docs/plans/PLAN_2026-10-14-batch67-kolekcja-369-398.md). Wpisy schodzą
// z tej listy wraz z implementacją kolejnych fal; do tego czasu są OSIEROCONE.
const OSIEROCONE_SNAPSHOTY = Object.freeze([
  // Batch 74 (2026-11-16, Etap 3): obiekt wsparcia `undercity` bez snapshotu.
  // Batch 75 (2026-11-27): wszystkie 10 snapshotów dostało definicje w grupach
  // B1/B2/C. Token Junk (pip) nie ma osobnego pliku — jak pozostałe tokeny.
  // Batch 76 — snapshoty czekające na wdrożenie pozostałych kart.
  // Batch 77 (2026-12-05, E0): 10 snapshotów druków przed definicjami (plan
  // docs/plans/PLAN_2026-12-05-batch77-kart.md); etapy E1–E6 zdejmują swoje id.
  // Batch 78 (2026-12-18, E0): 10 snapshotów druków przed definicjami (plan
  // docs/plans/PLAN_2026-12-18-batch78-kart.md); etapy E1–E5 zdejmują swoje id.
  // Batch 78 E1 zdejmie 701/702/703/704 (hydrosurge, russet-wolves, prey-upon,
  // sigiled-paladin); E2 zdejmie 699/700/705 (surrakar-banisher,
  // quicksilver-geyser, ultimate-price); E3 zdejmie 706 (sandstone-bridge);
  // E4 zdejmie 698 (circle-of-the-moon-druid); E5 zdejmie 697
  // (huskburster-swarm) — zostaje 1 (obiekt wsparcia `undercity`).
  'undercity',
]);

// Słowa-umowne (ability words, CR 207.2c) — same nie są zdolnościami.
const ABILITY_WORDS = new Set(['clash', 'delirium', 'delve', 'keen_sight', 'landwalk', 'radiance']);

// Jawny zakres odwrotnej straży: keyword abilities, których katalog używa w
// `def.keywords`. Nie obejmuje keyword actions (np. transform/incubate/scry)
// ani morph/saddle, które mają osobne deskryptory (`def.morph`, abilities).
const MODELOWANE_KEYWORD_ABILITIES = new Set([
  'battle_cry', 'changeling', 'daybound', 'deathtouch', 'defender', 'double_strike', 'echo',
  'exalted', 'first_strike', 'flash', 'flying', 'haste', 'infect', 'level_up',
  'lifelink', 'menace', 'nightbound', 'outlast', 'persist', 'reach', 'shroud',
  'toxic', 'training', 'trample', 'vigilance',
]);
const ODDZIELNE_REPREZENTACJE_KEYWORDOW = Object.freeze({
  morph: (def) => Boolean(def.morph),
  saddle: (def) => (def.abilities ?? []).some((ability) => ability.keyword === 'saddle'),
});

function snapshot(id) {
  const p = path.join(KATALOG_SNAPSHOTOW, `scryfall-${id}.json`);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}

function frontFace(snap) {
  return Array.isArray(snap.card_faces) && snap.card_faces.length > 0
    ? snap.card_faces[0]
    : null;
}

function wielostronna(snap) {
  return (Array.isArray(snap.card_faces) && snap.card_faces.length > 1)
    || String(snap.type_line ?? '').includes('//');
}

function frontName(snap) {
  const face = frontFace(snap);
  if (typeof face?.name === 'string' && face.name.length > 0) return face.name;
  return String(snap.name ?? '').split('//')[0].trim();
}

function frontTypeLine(snap) {
  const face = frontFace(snap);
  if (typeof face?.type_line === 'string') return face.type_line;
  if (typeof snap.type_line === 'string') return snap.type_line.split('//')[0].trim();
  return null;
}

function frontOracleText(snap) {
  const face = frontFace(snap);
  if (typeof face?.oracle_text === 'string') return face.oracle_text;
  if (typeof snap.oracle_text === 'string') return snap.oracle_text.split(/\s+\/\/\s+/)[0];
  return null;
}

function frontDefinitionOracleText(def, snap) {
  let text = String(def.oracleText ?? '');
  const faces = Array.isArray(snap.card_faces) ? snap.card_faces : [];
  // Adventure Gray Slaad: katalog oracleText dokleja nazwę/koszt drugiej twarzy;
  // reguły stwora porównujemy z `card_faces[0]`, po odcięciu tej etykiety.
  if (def.adventure && typeof faces[1]?.name === 'string') {
    const label = `\n${faces[1].name} —`;
    const labelAt = text.indexOf(label);
    if (labelAt >= 0) text = text.slice(0, labelAt);
  }
  if (wielostronna(snap)) text = text.split(/\s+\/\/\s+/)[0];
  return text;
}

function podzielTlinie(typeLine) {
  const [typ, pod] = (typeLine ?? '').split('—');
  return {
    typy: (typ ?? '').split(/\s+/).filter(Boolean),
    // Podtypy WIELOWYRAZOWE istnieją („Urza's Mine", „Bolas's Citadel").
    podtypy: (pod ?? '').trim(),
  };
}

/**
 * Reminder text (CR 207.2a) podsumowuje regułę, ale samą regułą nie jest.
 * Definicje raz go mają, raz nie; wycinamy go po obu stronach.
 */
function bezReminder(tekst) {
  return String(tekst ?? '')
    .replace(/\([^()]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// P/T zmienne (gwiazdka, „X/X", „1+*") — silnik liczy je zdolnością, nie drukiem.
const zmiennePT = (v) => v == null || /[*X+]/.test(String(v));
const normalizujKeyword = (k) => String(k).toLowerCase().replace(/\s+/g, '_');

function zawieraSlowo(tekst, keyword) {
  const slowo = normalizujKeyword(keyword).replace(/_/g, ' ')
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z])${slowo}([^a-z]|$)`, 'i').test(String(tekst ?? ''));
}

/** Keyword ability jest drukowana jako wpis/linia, nie tylko wspomniana w Oracle. */
function oracleMaLinieKeywordu(oracle, keyword) {
  const slowo = normalizujKeyword(keyword).replace(/_/g, ' ')
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const poczatek = new RegExp(`^\\s*${slowo}(?=$|[\\s,{(])`, 'i');
  return String(oracle ?? '').split(/\r?\n/).some((linia) => poczatek.test(linia));
}

function keywordJestNaFroncie(snap, keyword, snapKeywords, oracle) {
  if (!snapKeywords.has(keyword)) return false;
  if (!wielostronna(snap)) return true;
  if (MODELOWANE_KEYWORD_ABILITIES.has(keyword)) return oracleMaLinieKeywordu(oracle, keyword);
  // „Transform" w danych Scryfall jest także zapisywane dla keyword action.
  return zawieraSlowo(oracle, keyword);
}

test('pokrycie snapshotów katalogu jest jawne i dokładne', () => {
  const pliki = fs.readdirSync(KATALOG_SNAPSHOTOW)
    .filter((nazwa) => /^scryfall-.+\.json$/.test(nazwa));
  const idsSnapshotow = pliki
    .map((nazwa) => nazwa.slice('scryfall-'.length, -'.json'.length))
    .sort();
  const idsDefinicji = new Set(registry.all().map((def) => def.id));
  const brakujace = registry.all()
    .filter((def) => !fs.existsSync(path.join(KATALOG_SNAPSHOTOW, `scryfall-${def.id}.json`)))
    .map((def) => def.id)
    .sort();
  const osierocone = idsSnapshotow.filter((id) => !idsDefinicji.has(id));

  // Batch 66: +10 kart i +Citizen = 637 definicji; snapshoty dotyczą 10
  // regularnych kart, token ma jawny wyjątek i własny kanoniczny imageUri.
  // Batch 67 (fala A, 2026-10-14): 637 + 5 kart (Spellkeeper Weird, Artful
  // Maneuver, Cancel, Render Speechless, Intrepid Tenderfoot).
  // Batch 70 (E3): +10 definicji → 680.
  // Batch 71 (B3): +10 kart i +token Elf Warrior → 691.
  // Batch 72 (B3): +10 kart i +token Spirit → 702.
  // Batch 74 (Etap 3): +10 kart i +3 tokeny Ról (Royal/Sorcerer/Monster) → 726.
  // Batch 75 (fala B1, 2026-11-27): +4 definicje (666/667/668/673) → 730.
  // Batch 75 (grupa B, 2026-11-27): +3 definicje (670/671/675) → 733.
  // Batch 75 (grupa C, 2026-11-27): +3 definicje i +token Junk (669/672/674) → 737.
  // Batch 76: +10 → 747. Batch 77 E1: +3 (690/691/692) → 750; E2: +3 (686/693/696) → 753; E3: +1 (694) → 754; E4: +1 (695) → 755; E5: +1 (689) → 756; E6: +2 (front 687 + tył 688 MDFC) → 758.
  // Batch 78 E1: +4 (701/702/703/704) → 762; E2: +3 (699/700/705) → 765; E3: +1 (706) → 766; E4: +1 (698) → 767; E5: +1 (697) → 768.
  assert.equal(registry.all().length, 768, 'liczba definicji wymaga przeglądu po zmianie katalogu (Batch 78 E5: +1 karta)');
  // Batch 67: 582 + 10 snapshotów nowego batcha (definicje wchodzą falami, E1–E6).
  // Batch 68: +10 snapshotów (docs/cards/scryfall-*.json) → 602.
  // Batch 69: +10 snapshotów (412–425) → 612.
  // Batch 70: +10 snapshotów (426–624) → 622; definicje wchodzą w E3.
  // Batch 71 (B1): +10 snapshotów (625–634) → 632.
  // Batch 73: +10 nowych snapshotów (TDFC jako 1 plik) → 651.
  // Batch 74 (Etap 1): +10 snapshotów w toku (656–665) → 662 plików; par sparowanych nadal 651 do Etapu 3.
  // Batch 75 (fala B1): +4 snapshotów (666/667/668/673) → 666 plików.
  // Batch 75 (grupa B): +6 snapshotów (669/670/671/672/674/675) → 672 plików.
  // Batch 76: +10 snapshotów → 682. Batch 77 (E0): +10 snapshotów w toku (MDFC 687/688 jako 1 plik) → 692.
  // Batch 78 (E0): +10 snapshotów w toku (697–706) → 702.
  assert.equal(idsSnapshotow.length, 702, 'liczba snapshotów wymaga przeglądu po zmianie dokumentów');
  assert.deepEqual(brakujace, [...BEZ_SNAPSHOTU], 'zmieniła się jawna lista kart bez snapshotu');
  assert.deepEqual(osierocone, [...OSIEROCONE_SNAPSHOTY], 'zmieniły się snapshoty bez definicji katalogowej');
  // Batch 67: 581 + 5 snapshotów fali A (pary snapshot↔definicja już istnieją).
  // Batch 69: +10 par snapshot↔definicja (412–425) → 611.
  // Batch 70: 611 + 10 nowych par snapshot↔definicja po E3 → 621 (622 − 1 osierocony).
  // Batch 71/B3: 632 snapshotów − 1 osierocony (undercity) = 631 par.
  // Batch 72: +10 sparowanych snapshotów; token nie ma własnego snapshotu → 641.
  // Batch 73: +10 nowych snapshotów (TDFC jako 1 plik) → 651.
  // Batch 74 (Etap 3): +10 par snapshot↔definicja (656–665) → 661.
  // Batch 75 (fala B1): +4 pary snapshot↔definicja → 665.
  // Batch 75 (grupa C): +3 pary (669/672/674) → 671 (672 snapshotów − 1
  // osierocony undercity). Token Junk bez osobnego pliku snapshotu.
  // Batch 77 E1: +3 pary (690/691/692) → 684; E2: +3 (686/693/696) → 687; E3: +1 (694) → 688; E4: +1 (695) → 689; E5: +1 (689) → 690; E6: +1 (MDFC 687/688 — jeden plik, para z frontem) → 691.
  // Batch 78 E1: +4 par → 695; E2: +3 par → 698; E3: +1 para → 699; E4: +1 para (698) → 700; E5: +1 para (697) → 701 (702 plików − 1 osierocony undercity).
  assert.equal(idsSnapshotow.length - osierocone.length, 701,
    'liczba dopasowanych snapshotów wymaga aktualizacji wraz z allowlistą');
});

test('dane katalogu zgodne ze snapshotami Oracle (front face, coverage, keywords w obie strony)', () => {
  const rozjazdy = [];
  let bezSnapshotu = 0;
  let oracleTopNull = 0;
  let oracleTopEmpty = 0;
  let oracleTopNullMultiface = 0;
  let oracleTopEmptySingleFace = 0;
  let wielostronnych = 0;
  let frontTypePorownano = 0;
  let frontOraclePorownano = 0;
  let porownano = 0;

  for (const def of registry.all()) {
    const snap = snapshot(def.id);
    if (!snap) { bezSnapshotu += 1; continue; }
    porownano += 1;
    const oracle = frontOracleText(snap);
    const typeLine = frontTypeLine(snap);
    const dwustronna = wielostronna(snap);
    if (dwustronna) wielostronnych += 1;
    if (snap.oracle_text === null || snap.oracle_text === undefined) {
      oracleTopNull += 1;
      if (dwustronna) oracleTopNullMultiface += 1;
    } else if (snap.oracle_text === '') {
      oracleTopEmpty += 1;
      if (!dwustronna) oracleTopEmptySingleFace += 1;
    }
    if (oracle !== null) frontOraclePorownano += 1;
    if (typeLine !== null) frontTypePorownano += 1;
    const snapName = frontName(snap);
    if (snapName && snapName !== String(def.name ?? '').trim()) {
      rozjazdy.push(`${def.id}: name „${snapName}" vs „${def.name}"`);
    }

    // Tokeny nie mają dodatku w definicji (`set: null`), a snapshot niesie kod
    // dodatku wydruku tokenu (tkld, tvow…) — nie porównujemy.
    const czyToken = def.id.startsWith('token_');
    if (!czyToken && snap.set && String(snap.set).toUpperCase() !== String(def.set ?? '').toUpperCase()) {
      rozjazdy.push(`${def.id}: set ${snap.set} vs ${def.set}`);
    }

    // Front DFC ma osobną type_line nawet wtedy, gdy Oracle tekstu top-level brak.
    if (typeLine !== null) {
      const { typy, podtypy } = podzielTlinie(typeLine);
      const typyBezTokena = typy.filter((t) => t !== 'Token');
      const typyDefBezTokena = (def.types ?? []).filter((t) => t !== 'Token');
      if (JSON.stringify(typyBezTokena) !== JSON.stringify(typyDefBezTokena)) {
        rozjazdy.push(`${def.id}: typy ${JSON.stringify(typyBezTokena)} vs ${JSON.stringify(typyDefBezTokena)}`);
      }
      const podtypyDef = (def.subtypes ?? []).join(' ').trim();
      if (podtypy !== podtypyDef) {
        rozjazdy.push(`${def.id}: podtypy „${podtypy}" vs „${podtypyDef}"`);
      }
    }

    // Tokeny: definicja niesie manaCost 0, snapshot może nieść koszt druku tokenu.
    if (!czyToken && snap.cmc != null && Number(snap.cmc) !== Number(def.manaCost)) {
      rozjazdy.push(`${def.id}: mana value ${snap.cmc} (${snap.mana_cost}) vs manaCost ${def.manaCost}`);
    }

    const face = frontFace(snap);
    const snapColors = Array.isArray(face?.colors) ? face.colors : snap.colors;
    if (Array.isArray(snapColors)) {
      const a = [...snapColors].sort();
      const b = [...(def.colors ?? [])].sort();
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        rozjazdy.push(`${def.id}: kolory ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
      }
    }

    const snapPower = face?.power ?? snap.power;
    const snapToughness = face?.toughness ?? snap.toughness;
    if (snapPower != null && !zmiennePT(snapPower) && !zmiennePT(snapToughness)
      && (String(snapPower) !== String(def.power) || String(snapToughness) !== String(def.toughness))) {
      rozjazdy.push(`${def.id}: P/T ${snapPower}/${snapToughness} vs ${def.power}/${def.toughness}`);
    }

    const snapKw = new Set((snap.keywords ?? []).map(normalizujKeyword));
    const defKw = new Set((def.keywords ?? []).map(normalizujKeyword));
    const tekst = `${oracle ?? ''}\n${typeLine ?? ''}`.toLowerCase();

    // Kierunek katalog → snapshot/Oracle. Null oznacza brak dowodu; pusty
    // string jest dowodem ujemnym i nie może być pomylony z brakiem pola.
    for (const k of defKw) {
      if (keywordJestNaFroncie(snap, k, snapKw, oracle)) continue;
      if (ABILITY_WORDS.has(k) && zawieraSlowo(tekst, k)) continue;
      if (oracle === null) continue;
      if (zawieraSlowo(tekst, k)) continue;
      rozjazdy.push(`${def.id}: definicja ma słowo kluczowe „${k}", którego nie ma na przedniej twarzy Oracle`
        + ` (snapshot keywords: ${JSON.stringify(snap.keywords ?? null)})`);
    }

    // Kierunek Oracle/Scryfall → katalog. Top-level keywords DFC są agregatem;
    // wymagamy albo jawnej linii keywordu na froncie, albo metadata single-face.
    for (const k of MODELOWANE_KEYWORD_ABILITIES) {
      const wTekscieFrontu = oracleMaLinieKeywordu(oracle, k);
      if ((wTekscieFrontu || keywordJestNaFroncie(snap, k, snapKw, oracle)) && !defKw.has(k)) {
        rozjazdy.push(`${def.id}: front Oracle/snapshot ma słowo kluczowe „${k}", którego brak w def.keywords`);
      }
    }
    for (const [k, maReprezentacje] of Object.entries(ODDZIELNE_REPREZENTACJE_KEYWORDOW)) {
      const wTekscieFrontu = oracleMaLinieKeywordu(oracle, k);
      if ((wTekscieFrontu || keywordJestNaFroncie(snap, k, snapKw, oracle)) && !maReprezentacje(def)) {
        rozjazdy.push(`${def.id}: front Oracle/snapshot ma „${k}", którego brak w jego deskryptorze`);
      }
    }
    const devoidNaFroncie = oracleMaLinieKeywordu(oracle, 'devoid')
      || keywordJestNaFroncie(snap, 'devoid', snapKw, oracle);
    if (devoidNaFroncie && Array.isArray(snapColors) && snapColors.length > 0) {
      rozjazdy.push(`${def.id}: Devoid powinien dawać bezbarwny front, snapshot ma kolory ${JSON.stringify(snapColors)}`);
    }

    // DFC porównują wyłącznie przednią twarz; Adventure dopina w niektórych
    // definicjach nazwę/koszt drugiej twarzy, odcięte przez helper powyżej.
    if (oracle !== null) {
      const a = bezReminder(oracle);
      const b = bezReminder(frontDefinitionOracleText(def, snap));
      if (a !== b) {
        rozjazdy.push(`${def.id}: oracleText różny od snapshotu frontu (po wycięciu reminder text):\n`
          + `      snap: ${JSON.stringify(a)}\n      def : ${JSON.stringify(b)}`);
      }
    }
  }

  // Batch 71/B3: 621 + 10 par (625–634) → 631; Batch 72: +10 par → 641.
  // Batch 74 (Etap 3): +10 par (656–665) → 661. Batch 75 (fala B1): +4 pary → 665.
  // Batch 77 E1: +3 pary (690/691/692) → 684; E2: +3 → 687; E3: +1 → 688; E4: +1 → 689; E5: +1 → 690; E6: +1 (front MDFC) → 691.
  // Batch 78 E1: +4 pary → 695; E2: +3 pary → 698; E3: +1 para → 699; E4: +1 para (698) → 700; E5: +1 para (697) → 701.
  assert.equal(porownano, 701, `zmieniła się liczba dopasowanych snapshotów: ${porownano}`);
  // Batch 69: +token_heron_spirit (token bez pliku Scryfall) → 59.
  // Batch 71/B3: +1 token (Elf Warrior) → 60; Batch 72/B3: +1 Spirit token → 61.
  // Batch 74 (Etap 3): +3 tokeny Ról (bez plików Scryfall) → 65.
  // Batch 75 (grupa C): +token Junk (bez pliku Scryfall) → 66.
  // Batch 77 E6: +tył MDFC Drowned Jungle (snapshot frontu) → 67.
  assert.equal(bezSnapshotu, 67, `zmieniła się liczba brakujących snapshotów: ${bezSnapshotu}`);
  // Batch 77 E6: +Drowner of Truth (MDFC, card_faces) → 13.
  assert.equal(wielostronnych, 13, `zmieniła się liczba kart wielostronnych: ${wielostronnych}`);
  // Batch 77 E1: oczekiwanie w JEDNEJ stałej — komunikat liczył różnicę od
  // nieaktualnego 671 (dawał „-13 snapshotów" przy każdym rozjeździe).
  const OCZEKIWANE_PARY = 701; // Batch 78 E1–E5: +10 par — katalog batcha 78 kompletny
  assert.equal(frontTypePorownano, OCZEKIWANE_PARY, `typy/podtypy nie porównano dla ${OCZEKIWANE_PARY - frontTypePorownano} snapshotów`);
  assert.equal(frontOraclePorownano, OCZEKIWANE_PARY, `Oracle frontu nie porównano dla ${OCZEKIWANE_PARY - frontOraclePorownano} snapshotów`);
  // Batch 77 E6: +MDFC Drowner of Truth (Oracle tylko w card_faces) → 11.
  assert.equal(oracleTopNull, 11, `oracle_text null/brak: oczekiwano 11, jest ${oracleTopNull}`);
  assert.equal(oracleTopNullMultiface, 11, `oracle_text null/brak na DFC: oczekiwano 11, jest ${oracleTopNullMultiface}`);
  // Batch 78 E1: +vanilla Russet Wolves (oracle pusty) → 16.
  assert.equal(oracleTopEmpty, 16, `pusty oracle_text: oczekiwano 15, jest ${oracleTopEmpty}`);
  assert.equal(oracleTopEmptySingleFace, 16, `puste Oracle kart jednostronnych: oczekiwano 15, jest ${oracleTopEmptySingleFace}`);
  assert.deepEqual(rozjazdy, [],
    `Rozjazdy definicja ↔ snapshot (${rozjazdy.length}); porównano ${porownano} kart; `
    + `bez snapshotu ${bezSnapshotu}; oracle_text top-level null/brak: ${oracleTopNull}, `
    + `pusty string: ${oracleTopEmpty}; rozjazdy:\n  ` + rozjazdy.join('\n  '));
});

// Pin B-1: Man-o'-War nie lata. Osobno, żeby komunikat był jednoznaczny,
// gdyby ktoś przywrócił lot bez czytania straży katalogowej.
test('B-1: Man-o\'-War nie ma flying (Oracle MH1: „When this creature enters, return target creature to its owner\'s hand.")', () => {
  const def = registry.get('man-o-war');
  assert.deepEqual(def.keywords ?? [], [], 'Oracle nie zawiera słowa kluczowego');
  assert.equal(def.power, 2);
  assert.equal(def.toughness, 2);
  const snap = snapshot('man-o-war');
  assert.ok(snap, 'snapshot istnieje');
  assert.deepEqual(snap.keywords ?? [], [], 'snapshot: keywords puste');
  assert.equal(snap.type_line, 'Creature — Jellyfish');
  assert.ok(!/flying/i.test(snap.oracle_text ?? ''), 'w tekście Oracle nie ma flying');
});
