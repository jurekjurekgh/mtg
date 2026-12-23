import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCardRegistry } from '../src/cards/card-data.js';
import { createGameState, addObject, execute, playerView } from '../src/engine/game-state.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addCounter } from '../src/engine/counters.js';

/**
 * M277 (kierunek 3 z handoffu M276) — kontrakt widok ↔ WARSTWA RENDERU.
 *
 * M274 (błąd #27) domknął kontrakt widok ↔ BOT dla grobu. Ten strażnik
 * zamyka drugą stronę: `cardInfo` w `src/table/render.js` czyta pola
 * z wpisu widoku, a `playerView` część z nich dokłada WARUNKOWO (tylko gdy
 * cecha istnieje na obiekcie). Dopóki warunki po obu stronach są zgodne,
 * kafla nie da się odróżnić od poprawnego — luka ujawnia się dopiero na
 * karcie, która daną cechę ma (klasa L101/L102: jawna lista pól widoku).
 *
 * Test sprawdza IMPLIKACJĘ: jeśli obiekt na polu bitwy NIESIE cechę, to
 * wpis widoku też ją niesie. Nie wymaga obecności pól, których obiekt nie ma.
 */
const registry = createCardRegistry();

/** Cechy publiczne permanentu na polu bitwy, których render używa do opisu. */
const CECHY_PUBLICZNE = [
  'counters', 'keywords', 'subtypes', 'types', 'kind', 'power', 'toughness',
  'manaCost', 'tapped', 'colors',
];

function niepuste(wartosc) {
  if (wartosc == null) return false;
  if (Array.isArray(wartosc)) return wartosc.length > 0;
  if (typeof wartosc === 'object') return Object.keys(wartosc).length > 0;
  if (typeof wartosc === 'boolean') return wartosc;
  return true;
}

function stanZPermanentem(cardId, { liczniki = 0 } = {}) {
  const karta = registry.get(cardId);
  const state = createGameState({ seed: 1, players: [{ id: 'p1' }, { id: 'p2' }] });
  addObject(state, {
    id: 'b1', instanceId: 'i1', cardId, controllerId: 'p1', ownerId: 'p1',
    zone: 'battlefield', ...gameObjectDataOf(karta), types: karta.types,
  });
  if (liczniki > 0) addCounter(state, 'b1', '+1/+1', liczniki);
  return state;
}

test('widok pola bitwy niesie każdą cechę publiczną, którą ma permanent', () => {
  // Karty dobrane tak, by pokryć różne kształty danych (liczniki wejścia,
  // keywordy, podtypy) — nie po nazwie, tylko po tym, co niosą (ADR 0002).
  for (const cardId of ['gorehorn-minotaurs', 'servant-of-the-scale', 'kappa-tech-wrecker']) {
    const state = stanZPermanentem(cardId, { liczniki: 2 });
    const obiekt = state.objects.get('b1');
    const wpis = playerView(state, 'p1').zones.battlefield[0];
    for (const cecha of CECHY_PUBLICZNE) {
      if (!niepuste(obiekt[cecha])) continue;
      assert.ok(
        cecha in wpis,
        `${cardId}: permanent ma cechę \`${cecha}\`, a widok jej nie niesie — `
        + 'render (cardInfo) dostanie undefined (ADR 0017).',
      );
    }
  }
});

test('F-11 audytu PR #162: widok akumuluje niezależne restrykcje blokowania', () => {
  // RED: `break` po pierwszym trafieniu gubił drugi publiczny skutek. Jeden
  // permanent może mieć równocześnie np. „except by black” oraz „not by flying”.
  const state = stanZPermanentem('skyscythe-engulfer');
  const object = state.objects.get('b1');
  state.objects.set('b1', Object.freeze({
    ...object,
    abilities: Object.freeze([
      Object.freeze({ type: 'static', cantBeBlockedExceptByColors: Object.freeze(['B']) }),
      Object.freeze({ type: 'static', cantBeBlockedByKeywords: Object.freeze(['flying']) }),
    ]),
  }));
  const entry = playerView(state, 'p1').zones.battlefield.find((o) => o.id === 'b1');
  assert.deepEqual(entry.cantBeBlockedExceptByColors, ['B']);
  assert.deepEqual(entry.cantBeBlockedByKeywords, ['flying'],
    'druga niezależna restrykcja nie może zniknąć przez break po pierwszej');
});

test('SKAN ŹRÓDEŁ: cardInfo nie czyta pola spoza kontraktu widoku', () => {
  // Odpowiednik skanu z M274, ale dla warstwy renderu. Lista pól, które
  // `cardInfo` czyta z wpisu, musi mieścić się w tym, co widok potrafi
  // wysłać — inaczej kafel cicho pokazuje „undefined" albo gubi badge.
  const src = fs.readFileSync('src/table/render.js', 'utf8');
  const od = src.indexOf('export function cardInfo(');
  assert.ok(od !== -1, 'cardInfo istnieje w render.js');
  let depth = 0;
  let i = od;
  let started = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '{') { depth += 1; started = true; } else if (ch === '}') {
      depth -= 1;
      if (started && depth === 0) { i += 1; break; }
    }
    i += 1;
  }
  const cialo = src.slice(od, i);
  const czytane = new Set([...cialo.matchAll(/\bobject\.([a-zA-Z_$][\w$]*)/g)].map((m) => m[1]));

  // Zbiór pól, jakie playerView REALNIE wysyła: budujemy kilka wpisów widoku
  // dla różnych kształtów permanentu i sumujemy klucze. Parsowanie źródła
  // `playerView` regexem nie wystarcza — część pól wchodzi spreadem
  // (`...(warunek ? { pole } : {})`), więc skan po tekście dawał fałszywe
  // braki dla pól, które w widoku są (counters, damage, toughness).
  const wysylane = new Set();
  // Batch65 (Skyscythe Engulfer): próbka rozszerzona kartą z ewazją
  // `cantBeBlockedByKeywords` („can't be blocked by creatures with flying") —
  // pole warunkowe, ale JAWNE w próbce (precedens Battle wyżej: rozszerzamy
  // próbkę zamiast wyłączać pole z guardu).
  for (const cardId of ['gorehorn-minotaurs', 'servant-of-the-scale', 'kappa-tech-wrecker', 'skyscythe-engulfer']) {
    for (const liczniki of [0, 2]) {
      const state = stanZPermanentem(cardId, { liczniki });
      for (const strefa of ['battlefield', 'graveyard', 'exile', 'hand', 'stack']) {
        for (const wpisWidoku of playerView(state, 'p1').zones[strefa] ?? []) {
          for (const klucz of Object.keys(wpisWidoku)) wysylane.add(klucz);
        }
      }
    }
  }
  // Batch 70 (Fen Hauler): ewazja „can't be blocked by artifact creatures" to
  // deskryptor WARUNKOWY (żadna karta próbki go nie ma przed E3), więc — jak
  // Battle niżej i jak F-11 wyżej — rozszerzamy PRÓBKĘ runtime permanentem z
  // tą zdolnością, zamiast wyłączać pole z guardu (ADR 0017: to fakt publiczny).
  {
    const evasiveState = stanZPermanentem('skyscythe-engulfer');
    const base = evasiveState.objects.get('b1');
    evasiveState.objects.set('b1', Object.freeze({
      ...base,
      abilities: Object.freeze([
        Object.freeze({ type: 'static', cantBeBlockedByTypes: Object.freeze(['Artifact']) }),
      ]),
    }));
    const evasiveView = playerView(evasiveState, 'p1').zones.battlefield.find((o) => o.id === 'b1');
    assert.deepEqual(evasiveView?.cantBeBlockedByTypes, ['Artifact'],
      'próbka: widok niesie typy zakazanych blokerów');
    for (const key of Object.keys(evasiveView)) wysylane.add(key);
  }
  // Uwaga R: warunkowy wymóg ataku z prawdziwej aury też należy do kontraktu.
  {
    const state = stanZPermanentem('gorehorn-minotaurs');
    const aura = registry.get('infectious-bloodlust');
    addObject(state, { id: 'r-aura', instanceId: 'i-r-aura', cardId: aura.id,
      controllerId: 'p1', ownerId: 'p1', zone: 'battlefield',
      ...gameObjectDataOf(aura), types: aura.types });
    state.objects.set('r-aura', Object.freeze({ ...state.objects.get('r-aura'), kind: 'aura', attachedTo: 'b1' }));
    const entry = playerView(state, 'p1').zones.battlefield.find(o => o.id === 'b1');
    assert.equal(entry.mustAttackFromAttachment, true);
    for (const key of Object.keys(entry)) wysylane.add(key);
  }
  // Batch 63: role Battle są publiczne, lecz katalog nie zawiera jeszcze
  // karty Battle. Rozszerzamy PRÓBKĘ runtime zamiast wyłączać pole z guardu.
  const battleState = createGameState({ seed: 277, players: [{ id: 'p1' }, { id: 'p2' }] });
  addObject(battleState, { id: 'battle', instanceId: 'i-battle', cardId: 'fixture-battle',
    controllerId: 'p1', protectorId: 'p2', zone: 'battlefield', kind: 'battle',
    types: ['Battle'], subtypes: ['Siege'] });
  addCounter(battleState, 'battle', 'defense', 5);
  const battleView = playerView(battleState, 'p1').zones.battlefield.find(o => o.id === 'battle');
  assert.equal(battleView.protectorId, 'p2', 'protektor nie jest kontrolerem');
  for (const key of Object.keys(battleView)) wysylane.add(key);
  // L (Manor Gate, 2026-10-24): `chosenColor` widok dokłada dopiero po
  // rozstrzygniętym wyborze koloru przy wejściu — próbka idzie realnym
  // przepływem (play_land → resolve_color_choice), jak pin A2/widok;
  // cardInfo czyta pole od naprawy badge'a (test/zgloszenie-l…).
  const gateState = createGameState({ seed: 278, players: [{ id: 'p1' }, { id: 'p2' }] });
  gateState.turn = jumpToStep(gateState.turn, 'main', 'p1');
  gateState.turn.activePlayerId = gateState.turn.priorityPlayerId = 'p1';
  const gateDef = registry.get('manor-gate');
  addObject(gateState, {
    id: 'gate', instanceId: 'i-gate', cardId: 'manor-gate',
    controllerId: 'p1', ownerId: 'p1', zone: 'hand', ...gameObjectDataOf(gateDef),
    types: gateDef.types, keywords: [], subtypes: gateDef.subtypes, spell: gateDef.spell,
  });
  assert.ok(execute(gateState, playerView(gateState, 'p1').legalCommands
    .find((c) => c.type === 'play_land' && c.objectId === 'gate')).ok);
  assert.ok(execute(gateState, playerView(gateState, 'p1').legalCommands
    .find((c) => c.type === 'resolve_color_choice' && c.color === 'B')).ok);
  const gateView = playerView(gateState, 'p1').zones.battlefield
    .find((o) => o.cardId === 'manor-gate');
  assert.equal(gateView.chosenColor, 'B', 'widok niesie wybrany kolor (A2)');
  for (const key of Object.keys(gateView)) wysylane.add(key);
  // Pola dokładane wyłącznie przez mechaniki spoza tej próbki (aura/equipment,
  // saga, kopie, efekty tymczasowe) — widok ustawia je warunkowo tam, gdzie
  // występują. Trzymamy je na jawnej liście, żeby skan nie milczał o pomyłce
  // literowej w NOWYM polu (L113: wyjątek z powodu, nie ciche wyciszenie).
  const WARUNKOWE_SPOZA_PROBKI = new Set([
    'attachedTo', 'aura', 'equipment', 'bestow', 'saga', 'spell', 'name',
    // Jwari / enter-as-copy: druki i opis Oracle są obecne tylko dla
    // permanentów-kopii na polu bitwy; same fizyczne cardId pozostaje nietknięte.
    'copyNumber', 'copiedFromCardId', 'copiedByCardId', 'copiedAbilities',
    'faceDown', 'ward', 'cloakReady', 'protection', 'detained', 'goaded',
    // Batch60 (Timely Interference): widok dokłada `blocksIfAble` tylko po
    // rozstrzygnięciu wymogu bloku (jak `goaded`) — konstrukcyjnie:
    // test/real-cards-batch60 (G1.7: flaga, oferty, auto-deklaracja).
    'blocksIfAble',
    'saddled', 'untapLocked', 'dontUntapNextUntapStep', 'tempControlUntilEOT',
    // Audyt PR #205/F4: tylko permanent, który zniknie w tym kroku końcowym —
    // konstrukcyjnie test/audyt-pr205-wygnany-na-koncu-tury, badge test/m173 (C2).
    'exiledAtEndStep',
    // A4 (Balamb Garden, 2026-09-12): rozstrzygnięte crew (CR 702.122e) —
    // widok dokłada `crewed` tylko obsadzonemu pojazdowi (jak `saddled`),
    // więc nie wchodzi w próbkę. Konstrukcyjnie: test/zaloga (A4/1–4)
    // i test/kreator-zalogi (A4/UI1–2).
    'crewed',
    // W-8 (D4b, Krotiq Nestguard): widok dokłada flagę reguły „atak mimo
    // defendera do końca tury” tylko po aktywacji — poza próbką. Konstrukcyjnie:
    // test/m172-uwagi-wlasciciela (B2b) i test/audyt-d4b-…-warstwa-4-i-nowy-obiekt.
    'attacksAsThoughNoDefenderUntilEOT',
    // Zgłoszenie właściciela (Bonds of Faith, 2026-09-29d): widok dokłada
    // `cantAttackStatic` TYLKO gdy `staticAttackPrevented` jest prawdziwe
    // (defender/detain/aura „can't attack”, CR 508.1c) — żadna z trzech kart
    // próbki nie ma takiej restrykcji, więc pole nie wchodzi w `wysylane`
    // (dokładnie jak `cantBlock` linijkę niżej, dodane w Batch 48). Że widok
    // REALNIE je niesie i że kafel nazywa skutek („nie może atakować ani
    // blokować”), mierzą konstrukcyjnie test/m244-equip-heurystyka (M244/F3:
    // `PlayerView niesie cantAttackStatic` — Lurking Green Dragon) i
    // test/zgloszenie-bonds-of-faith-badge-ataku (1–4, odczyt z `playerView`).
    'cantAttackStatic',
    // O1 (2026-10-01): to samo pole co wyżej, ale tylko dla zakazu z INNEGO
    // permanentu/czaru (badge) — dowód: test/o1-badge-zakazu-ataku-zrodlo.test.js.
    'cantAttackExternal',
    // PMSSB-41/D (2026-10-03b, zgłoszenie właściciela: Xu-Ifit): widok dokłada
    // `abilitiesStripped` (utrata zdolności, CR 613.1f) i — obok niego —
    // migawkę `subtypesBeforeStrip` TYLKO permanentowi po rozstrzygnięciu
    // „has no abilities / is a Skeleton in addition". Konstrukcyjnie:
    // test/audyt-pmssb41-uwagi-testow (D1: `playerView` niesie oba pola,
    // D2–D3: kafel nazywa skutek badge'ami „bez zdolności" i „typ: +Skeleton").
    'abilitiesStripped', 'subtypesBeforeStrip',
    'cantBeBlocked', 'cantBlock', 'cantBlockPrinted', 'cantBeRegeneratedThisTurn',
    'grantedKeywords', 'grantedPower', 'grantedToughness', 'lostKeywordsUntilEOT',
    // L (zgłoszenie właściciela 2026-09-19b, Óin the Brave): widok dokłada
    // `grantedStatMechanics` TYLKO gdy nadany bonus pochodzi z nazwanej
    // mechaniki warunkowej (Storied) — próbka w tym pliku nie ma takiej
    // karty, więc pole nie wchodzi do `wysylane`. Że widok REALNIE je niesie
    // i że kafel nazywa mechanikę („Storied: +1/+0”), mierzy konstrukcyjnie
    // test/uwagi-2026-09-19b-e1e2l-division-i-storied.test.js (L/1–L/5) —
    // ta lista pilnuje tylko literówki w nazwie pola (L113).
    'grantedStatMechanics',
    'entersWithCounters', 'subtypes', 'keywords', 'counters',
    // F-A (2026-09-09): tymczasowe NADPISANIE podtypu (Wishful Merfolk
    // „becomes a Human until end of turn\") — widok dokłada field tylko, gdy
    // na permanencie jest aktywne nadpisanie (jak tempControlUntilEOT /
    // grantedKeywords / lostKeywordsUntilEOT), więc nie wchodzi w próbkę.
    'subtypesBeforeOverride',
    // Aktywny link ze źródła spoza próbki; pełny ETB→widok→DOM w owner-animation-badge.
    'linkedAnimationSource',
    // Zgłoszenie właściciela F (2026-09-10): aura na GRACZU (CR 303.4,
    // klątwy) — widok dokłada `enchantedPlayerId` tylko wtedy, gdy permanent
    // jest taką aurą (jak `attachedTo`/`aura` wyżej), a w próbce nie ma
    // klątwy, więc pole nie wchodzi w `wysylane`. Że widok REALNIE je niesie,
    // mierzy konstrukcyjnie test/zgloszenie-f-badge-klatwy-na-graczu.test.js
    // (F/1) — ta lista pilnuje tylko literówki w nazwie pola.
    'enchantedPlayerId',
    // PMSSB-48/A (2026-10-03i): widok dokłada `enteredViaWarp` TYLKO
    // permanentowi rzuconemu za Warp (warped:true, flagę ustawia
    // resources.js przy warp_cast, a resolvePermanentSpell uzbraja wygnanie
    // na EOT). Karty z próbki (gorehorn/servant/kappa) nie są rzucone za
    // Warp, więc pole nie wchodzi w `wysylane`. Że widok REALNIE je niesie
    // i że kafel pokazuje badge „Warp · wygnanie na EOT", mierzy
    // konstrukcyjnie test/pmssb48-warp-indication.test.js (W2+W3) — ta
    // lista pilnuje tylko literówki w nazwie pola (L113).
    'enteredViaWarp',
    // PR #171/T (2026-10-21d, Azorius Justiciar): detain (CR 701.35) — widok
    // ustawia playerView.entry.cantActivateAbilities=true na stworach
    // detained (silnik realnie blokuje zdolności aktywowane, abilities.js:1444).
    // Badge „nie może używać zdolności aktywowanych" wymaga tego pola. Pole
    // jest warunkowe (tylko stwory z aktywnym detainerem), więc nie wchodzi
    // w próbkę widoku (gorehorn/servant/kappa/skyscythe — żaden nie ma
    // znacznika detainowanego). Lista konstrukcyjna pilnuje literówki (L113).
    'cantActivateAbilities',
  ]);

  const poza = [...czytane]
    .filter((pole) => !wysylane.has(pole) && !WARUNKOWE_SPOZA_PROBKI.has(pole))
    .sort();
  assert.deepEqual(
    poza, [],
    'cardInfo czyta z wpisu widoku pola, których playerView nigdzie nie ustawia: '
    + `${poza.join(', ')}. Albo dołóż je do widoku (jeśli to informacja `
    + 'publiczna, ADR 0017), albo usuń martwy odczyt z renderu.',
  );
});

test('mgła wojny: zakryty permanent przeciwnika nie ujawnia cech karty (CR 708.2)', () => {
  // Kontrola negatywna dla obu testów wyżej — kontrakt „widok niesie wszystko"
  // nie może przebić Fog of War.
  const state = stanZPermanentem('gorehorn-minotaurs');
  const obiekt = state.objects.get('b1');
  state.objects.set('b1', Object.freeze({ ...obiekt, faceDown: true, controllerId: 'p2' }));
  const wpis = playerView(state, 'p1').zones.battlefield[0];
  assert.equal(wpis.cardId ?? null, null, 'zakryta karta przeciwnika bez cardId');
  assert.equal(wpis.manaCost, undefined, 'bez kosztu many (CR 708.2)');
});
