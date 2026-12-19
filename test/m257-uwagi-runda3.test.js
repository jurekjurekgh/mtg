// M257 runda 3 — „Uwagi z testów” właściciela (2026-08-29), taliow Warhammer.
//
// A: Bot rzuca kartę z Morph — w logu i Rozgrywce FoW jest zachowane, ALE
//    warstwa wysoko-graficzna (FOT/KON/Scryfall przy rzucaniu) pokazywała
//    DOKŁADNIE co bot rzucił twarzą w dół. Właściciel: „Przy kartach
//    ukrytych rzucanych przez bota w ogóle ta warstwa nie powinna się
//    pokazywać.” Root cause: obserwator onCast dostawał cardId bez żadnej
//    informacji o twarzu — warstwa renderowała pełną definicję karty.
//    Fix: zdarzenie permanent_cast NIESIE faceDown (engine już je znosi,
//    resources.js), sesja przekazuje je w payloaddzie onCast, a warstwa
//    (main.js) wyklucza ukryte zagranie BOTA (doprecyzowanie właściciela:
//    „własny morph gracza otwiera warstwę. FoW dotyczy tylko zagrań bota” —
//    CR 708.2/708.6).
//
// B: „Przygoda: Gray Slaad” (cast_adventure) w menu „Twoje działania”
//    pojawiało się NA SAMYM DOLE, pod pass/poddaniem. Root cause: sort
//    panelu wg ACTION_RANK[type] ?? 99, a mapa ranków nie znała
//    cast_adventure/cast_adventure_creature (ani cast_escape/cast_flashback
//    /turn_manifest_face_up) → 99 > pass(8)/concede(9). Fix: wszystkie
//    rzuty w ranku 5 (razem z czarami) + pass i poddanie Z ZASADY
//    [REWIZJA 2026-09-23 / uwaga Q: pass jest teraz PIERWSZY, a „Poddaj partię”
//    zniknęło z panelu. Poniższy opis pokazuje pierwotną intencję M257 r3.]
//    ostatnie (actionMenuRank 1000/1001), więc żadna nowa komenda
//    (fallback 99) nie wypadnie poniżej „Poddaj partię”.
//
// C: Greatsword of Tyr — Oracle „Equip {W}”, a silnik akceptował JEDNĄ
//    DOWOLNĄ manę (właściciel zapłacił tapując Górę). Root cause (2 pola):
//    (1) deskryptor equipment w danych karty nie niosł `colors` (cały łań-
//    cuch L21: card-data → registry → identity); (2) OFERTA sprawdzała
//    pipy (canPayColoredCost), a PŁATNOŚĆ (activateEquip → spendMana) ich
//    ignorowała — rozjazd L48. Fix: `colors: ['W']` w deskryptorze +
//    koszcie zdolności, przepływ przez registry i identity, spendMana
//    z wymaganiami koloru, pipy na kaflu (equipLine) i w etykiecie wariantu
//    equipFor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

class MiniEl {
  constructor(tag) { this.tagName = tag; }
}
// render.js dotyka `document` tylko w funkcjach renderu — stub na import.
globalThis.document = globalThis.document ?? { createElement: (tag) => new MiniEl(tag) };

import { createCardRegistry } from '../src/cards/card-data.js';
import { gameObjectDataOf } from '../src/cards/materialize.js';
import { createGameState, execute, playerView, addObject } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { addMana } from '../src/engine/resources.js';
import { actionMenuRank } from '../src/table/render.js';
import { isCastHiddenFromViewer } from '../src/table/art-showcase.js';
import { createSession, HUMAN_ID, BOT_ID } from '../src/table/session.js';
import { parseDeckText } from '../src/cards/deck-text.js';

const REGISTRY = createCardRegistry();

/** Stół: p1 (faza główna p1), p2 pusty. Bez many — każdy test karmi pulę. */
function game() {
  const state = createGameState({ seed: 9, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'main1', 'p1');
  state.turn.activePlayerId = 'p1';
  state.turn.priorityPlayerId = 'p1';
  return state;
}

function addHand(state, id, cardId, controllerId = 'p1') {
  const def = REGISTRY.get(cardId);
  addObject(state, {
    id, instanceId: `i-${id}`, cardId, controllerId, ownerId: controllerId,
    zone: 'hand', ...gameObjectDataOf(def),
    types: def.types ?? [], keywords: def.keywords ?? [], subtypes: def.subtypes ?? [],
  });
  return state.objects.get(id);
}

function addEquipmentOnBoard(state, id, cardId, controllerId = 'p1') {
  const def = REGISTRY.get(cardId);
  addObject(state, {
    id, instanceId: `i-${id}`, cardId, controllerId, ownerId: controllerId,
    zone: 'battlefield', kind: 'artifact', ...gameObjectDataOf(def),
    types: def.types ?? ['Artifact'], keywords: def.keywords ?? [], subtypes: def.subtypes ?? [],
    abilities: def.abilities ?? [],
  });
  return state.objects.get(id);
}

function addCreatureOnBoard(state, id, cardId, controllerId = 'p1') {
  const def = REGISTRY.get(cardId);
  addObject(state, {
    id, instanceId: `i-${id}`, cardId, controllerId, ownerId: controllerId,
    zone: 'battlefield', kind: 'creature', ...gameObjectDataOf(def),
    types: def.types ?? ['Creature'], keywords: def.keywords ?? [], subtypes: def.subtypes ?? [],
    abilities: def.abilities ?? [],
  });
  state.objects.set(id, Object.freeze({ ...state.objects.get(id), summoningSickness: false }));
  return state.objects.get(id);
}

/** Pula BEZBARWNA (jak w realnej grze po tapnięciu np. Góry) — `colors: []`. */
function addColorlessMana(state, playerId, amount) {
  addMana(state, playerId, amount, { colors: [] });
}

function addWhiteMana(state, playerId, amount) {
  addMana(state, playerId, amount, { colors: ['W'] });
}

// ---------------------------------------------------------------------------
// C — Greatsword of Tyr: „Equip {W}” (pita biała, nie dowolna)
// ---------------------------------------------------------------------------

test('M257C1: łańcuch L21 — deskryptor equipment niesie colors [W] na każdej warstwie', () => {
  const regDef = REGISTRY.get('greatsword-of-tyr');
  assert.deepEqual([...(regDef.equipment.colors ?? [])], ['W'], 'rejestru: pipy z Oracle „Equip {W}”');
  assert.equal(regDef.equipment.equip, 1, 'jednostek generycznych zero (koszt = {W}, nie {1}{W})');
  const objectDef = gameObjectDataOf(regDef);
  assert.deepEqual([...(objectDef.equipment.colors ?? [])], ['W'], 'materializacja (identity) niesie pipy');
  // Zdolność equip (UI/wizard) spójna z deskryptorem.
  const equipAbility = regDef.abilities.find((a) => a.keyword === 'equip');
  assert.deepEqual([...(equipAbility.cost.colors ?? [])], ['W'], 'koszt zdolności = {W} (etykieta przycisku)');
  assert.equal(equipAbility.cost.mana, 1, 'koszt zdolności niesie 1 jednostkę (pita)');
});

function tyrState() {
  const state = game();
  addEquipmentOnBoard(state, 'sword', 'greatsword-of-tyr');
  addCreatureOnBoard(state, 'host', 'highland-game');
  return state;
}

function tyrOffer(state, playerId = 'p1') {
  return playerView(state, playerId).legalCommands.filter(
    (c) => c.type === 'activate_ability' && c.objectId === 'sword',
  );
}

test('M257C2: oferta — maną BEZBARWNĄ {W} się NIE ZAPŁACI (brak oferty)', () => {
  const state = tyrState();
  addColorlessMana(state, 'p1', 1); // „zapłacił tapując górę” — 1 bezbarwna
  const offers = tyrOffer(state);
  assert.equal(offers.length, 0,
    'bez białej many oferta equipu {W} nie może istnieć (root cause uwagi: była)');
});

test('M257C3: walidacja L48 — bezpośrednia aktywacja za bezbarwną manę ODRZUCONA', () => {
  // UI (po fixie) oferty nie da, ale klient/odsyłka mógłby wysłać komendę
  // — płatność musi ją odrzucić, a nie przyczepić miecz (uwaga C: „można
  // było zapłacić jedną dowolną i zadziałało”).
  const state = tyrState();
  addColorlessMana(state, 'p1', 1);
  const r = execute(state, {
    type: 'activate_ability', playerId: 'p1', objectId: 'sword',
    abilityIndex: 1, targets: ['host'],
  });
  assert.equal(r.ok, false, `spendMana z wymaganiem [W] musi rzucić (powód: ${r.reason ?? '—'})`);
  const sword = state.objects.get('sword');
  assert.equal(sword?.attachedTo, null, 'miecz nie przykleił się za bezbarwną maną');
  // Płatność atomowa (CR 601.2h): bezbarwna jednostka nie zużyta.
  assert.equal(state.players.find((p) => p.id === 'p1').mana, 1, 'mana wróciła (brak częściowej płatności)');
});

test('M257C4: biała mana — oferta istnieje i equip PRZECHODZI (anti-overfix)', () => {
  const state = tyrState();
  addWhiteMana(state, 'p1', 1);
  const offers = tyrOffer(state);
  assert.equal(offers.length, 1, 'biała pita w puli = oferta {W} oferowana');
  const r = execute(state, { ...offers[0], playerId: 'p1' });
  assert.ok(r.ok, `aktywacja za białą manę przechodzi: ${r.reason ?? ''}`);
  // Equip na stosie (CR 602.2a) — rozstrzygnij obie passy i sprawdź założenie.
  assert.ok(execute(state, { type: 'pass_priority', playerId: 'p1' }).ok);
  assert.ok(execute(state, { type: 'pass_priority', playerId: 'p2' }).ok);
  const sword = state.objects.get('sword');
  assert.equal(sword?.zone, 'battlefield', 'miecz wrócił na pole bitwy (przyklejony)');
  assert.equal(sword?.attachedTo, 'host', 'wyposażony do Highland Game');
  assert.equal(state.players.find((p) => p.id === 'p1').mana, 0, 'biała pita zużyta');
});

test('M257C5: inna karta sprzętowa NIE ZMIENIŁA SIĘ — Blazing Torch (generyczny {1}) działa bez kolorów', () => {
  // Anti-overfix klasy L21: przepływ `colors` jest warunkowy (pole tylko
  // gdy niepuste) — bezkolorowe sprzęty zachowują dawną ofertę/walidację.
  const state = game();
  addEquipmentOnBoard(state, 'torch', 'blazing-torch');
  addCreatureOnBoard(state, 'host', 'highland-game');
  addColorlessMana(state, 'p1', 1);
  const offers = playerView(state, 'p1').legalCommands.filter(
    (c) => c.type === 'activate_ability' && c.objectId === 'torch',
  );
  assert.equal(offers.length, 1, 'generyczny {1} nadal płaci się bezbarwną maną');
  const r = execute(state, { ...offers[0], playerId: 'p1' });
  assert.ok(r.ok, `Blazing Torch {1} przechodzi: ${r.reason ?? ''}`);
});

// ---------------------------------------------------------------------------
// B — menu „Twoje działania”: pass i poddanie ZAWSZE ostatnie;
//    Przygoda tam, gdzie inne czary
// ---------------------------------------------------------------------------

test('M257B1: ranki rzutów — adventure/escape/flashback/manifest w ranku 5 (z innymi czarami)', () => {
  const castTypes = ['cast_adventure', 'cast_adventure_creature', 'cast_escape', 'cast_flashback', 'turn_manifest_face_up'];
  for (const type of castTypes) {
    assert.equal(actionMenuRank(type), 5, `${type} w ranku 5 (tam gdzie inne czary)`);
  }
  assert.equal(actionMenuRank('cast_spell'), 5, 'spójność: cast_spell = 5');
});

test('M257B2: pozycja passa jest STRUKTURALNA, nie z tabeli ACTION_RANK', () => {
  // REWIZJA 2026-09-23 (uwaga Q właściciela): kierunek ODWRÓCONY — właściciel
  // poprosił o „Dalej (Pass)” ZAWSZE na górze („raz jest niżej, raz wyżej
  // i czasem mam problem z trafieniem w niego”). Sens pinu zostaje ten sam:
  // pozycja passa nie może wynikać z tabeli ranków, bo wtedy nowa,
  // nierankowana komenda (fallback 99) wypycha go z jego miejsca.
  assert.ok(actionMenuRank('pass_priority') < actionMenuRank('cast_adventure'), 'pass nad przygodą');
  assert.ok(actionMenuRank('pass_priority') < 99, 'pass nad fallbackiem 99 (nowe komendy)');
  assert.ok(actionMenuRank('unknown_future_type') > actionMenuRank('pass_priority'),
    'nierankowana przyszła komenda POD passem (reguła właściciela Q)');
});

test('M257B3: sort panelu — pass na górze, Przygoda nadal w grupie czarów', () => {
  // Ten sam porządkownik co renderTableView (render.js) — pinuje zachowanie
  // menu, nie tylko mapę ranków. REWIZJA 2026-09-23 (Q): pass na GÓRZE;
  // `concede` nie jest już ofertą panelu (filtrowane w renderTableView).
  const commands = [
    { type: 'pass_priority' },
    { type: 'cast_adventure', objectId: 'slaad' },
    { type: 'cast_spell', objectId: 'bolt' },
    { type: 'activate_ability', objectId: 'sword' },
    { type: 'play_land', objectId: 'plains' },
    { type: 'resolve_scry', objectId: 'scry' },
  ];
  const sorted = commands.slice().sort((a, b) => actionMenuRank(a.type) - actionMenuRank(b.type));
  const pos = (type) => sorted.findIndex((c) => c.type === type);
  assert.equal(pos('pass_priority'), 0, 'pass jako pierwszy (uwaga Q)');
  assert.ok(Math.abs(pos('cast_adventure') - pos('cast_spell')) <= 1,
    'Przygoda nadal w grupie czarów (sens uwagi B zachowany)');
});

// ---------------------------------------------------------------------------
// A — Morph twarzą w dół: warstwa ilustracji NIE WYCIEKA tożsamości (FoW)
// ---------------------------------------------------------------------------

function morphGameSession(onCast, { seed = 1 } = {}) {
  const registry = createCardRegistry();
  // Gracz = tarkir-bg (m.in. Woolly Loxodon, Morph {3}, artId 518 — karta,
  // którą właściciel zobaczył na warstwie); bot (p2) = warhammer-ub.
  // Role zamienione (zgłoszenie G, 2026-10-14): ten test pinuje PŁYTKĘ
  // `onCast`, więc rzut morphem musi pochodzić od strony sterowanej SKRYPTEM
  // (pętla zna komendę i jej `faceDown`), a nie od bota — wybór „morph czy
  // twarzą do góry” jest POLITYKĄ strategii (zmienił się przy okazji
  // zgłoszenia G) i pin nie może od niej zależeć (L181).
  const decks = new Map([
    [HUMAN_ID, parseDeckText(fs.readFileSync('decks/tarkir-bg.txt', 'utf8'), registry).cardIds],
    [BOT_ID, parseDeckText(fs.readFileSync('decks/warhammer-ub.txt', 'utf8'), registry).cardIds],
  ]);
  return { registry, session: createSession({ seed, registry, decks, onCast }) };
}

const MORPH_IDS = new Set(['segmented-krotiq', 'woolly-loxodon', 'ainok-tracker', 'monastery-flock', 'willbender']);

test('M257A1: paylod onCast — rzut twarzą w dół niesie faceDown:true (wypływ FoW zamknięty u źródła)', () => {
  const calls = [];
  // Seed 2 (przelosowany po zmianie talii — Batch 64: Sultai Scavenger doszedł
  // do planu Tarkir, więc seed 1 przestał rzucać morpha w limicie 400 kroków;
  // Batch 68: podział talii warhammer-ub (Child of Night, Meteorite) przesunął
  // przebieg, seed 3 nie rzuca już morpha — skan 1..30: pierwszy seed z rzutem
  // morpha to 2; L25: „przelosowany po zmianie X”).
  // Batch 69: podział Ravnicy/Zendikar (ravnica-rg/wub, zendikar-wu/rg) przesunął
  // przebieg; skan 1..30 (2026-10-20): pierwszy seed z rzutem morpha i zielonym
  // testem to 6 (seed 2 już nie rzuca morpha).
  // Batch 78 (Ultimate Price → tarkir-bg + rebalans lasów 3→5/8→6): przebieg
  // seeda 6 przesunął się poza rzut morpha w limicie 400 kroków; skan 1..30
  // (2026-12-18): pierwszy seed z rzutem morpha twarzą w dół to znowu 2.
  const { registry, session } = morphGameSession((p) => calls.push(p), { seed: 2 });
  // Oczekiwania per płytka: dla komend zagranych przez skrypt wiemy, czy
  // rzut był deklarowany twarzą w dół — to jest właściwy kontrakt tej
  // warstwy („payload zgodny z komendą”), niezależny od tego, JAK gra
  // potoczyła się dalej (L181: pin przepływu cementował założenie „każdy
  // rzut karty z morphem jest zakryty”, a to nie jest reguła gry).
  const oczekiwania = new Map();
  for (let i = 0; i < 400 && session.state.status === 'active'; i += 1) {
    if (session.botPausePending) { session.continueBotPlay(); continue; }
    if (session.artPausePending) { session.continueArtPlay(); continue; }
    const view = session.view();
    const meaningful = view.legalCommands.filter(
      (c) => !['pass_priority', 'concede', 'tap_for_mana', 'resolve_combat'].includes(c.type),
    );
    // Preferuj wariant twarzą w dół, gdy oba są legalne — dzięki temu partia
    // faktycznie przechodzi przez rzut morphem (płytka ma co raportować),
    // a nie przez politykę „morph czy twarz” (ta zmienia się wraz z wyceną).
    const zakryty = meaningful.find((c) => c.faceDown === true);
    const cmd = zakryty ?? meaningful[0]
      ?? view.legalCommands.find((c) => c.type === 'pass_priority')
      ?? view.legalCommands.find((c) => c.type !== 'concede');
    if (!cmd) break;
    const przed = calls.length;
    const wynik = session.apply(cmd);
    const nowe = calls.slice(przed);
    if ((cmd.type === 'cast_permanent' || cmd.type === 'cast_spell') && nowe.length === 1) {
      oczekiwania.set(nowe[0], cmd.faceDown === true);
    }
    if (!wynik.ok) break;
  }
  const morphCalls = calls.filter((c) => MORPH_IDS.has(c.cardId));
  assert.ok(morphCalls.length > 0, 'w partii rzut morpha się wydarzył (test nie pusty)');
  // Kontrakt warstwy: płytka `onCast` niesie faceDown DOKŁADNIE wtedy, gdy
  // rzut był deklarowany twarzą w dół.
  for (const [call, oczekiwane] of oczekiwania) {
    assert.equal(call.faceDown, oczekiwane,
      `${call.cardId}: payload faceDown (${call.faceDown}) musi zgadzać się z komendą (${oczekiwane})`);
  }
  // W partii faktycznie wydarzył się rzut morphem twarzą w dół (test nie jest
  // pusty — bez tego „wszystkie zgodne” przechodziłoby na samej jawnej grze).
  assert.ok(morphCalls.some((c) => c.faceDown === true),
    `w partii jest rzut morphem twarzą w dół (płytki: ${JSON.stringify(morphCalls.map((c) => [c.cardId, c.faceDown]))})`);
  // Reszta (jawne czary/permanenty) — flaga fałszywa, warstwa działa jak dotąd.
  const openCalls = calls.filter((c) => !MORPH_IDS.has(c.cardId));
  assert.ok(openCalls.length > 0, 'jawne rzuty też w payloaddzie (anti-overfix: warstwa nie umarła)');
  for (const call of openCalls) {
    assert.equal(call.faceDown, false, `${call.cardId}: jawny rzut = faceDown:false`);
  }
  // Karta, którą warstwa by pokazała, MA ilustracje (cardHasShowcaseArt) —
  // bez flagi leak byłby widoczny dokładnie tak jak w uwadze właściciela.
  const leaky = REGISTRY.get(morphCalls[0].cardId);
  assert.ok(leaky?.artId, 'morph w talii bota ma artId (warstwa by się odpaliła)');
  void registry;
});

test('M257A2: widokowo — ukryty rzut BOTA wykluczony, WŁASNY morph gracza otwiera warstwę', () => {
  // Doprecyzowanie właściciela: „wolałbym, żeby własny morph gracza otwierał
  // warstwę. FoW dotyczy tylko zagrań bota.” Predykat jest czystą funkcją
  // (art-showcase.js) — main.js decyduje na niej (widok = HUMAN_ID).
  assert.equal(isCastHiddenFromViewer({ faceDown: true, playerId: BOT_ID }, HUMAN_ID), true,
    'ukryte zagranie bota = kryte (leak FoW zamknięty)');
  assert.equal(isCastHiddenFromViewer({ faceDown: true, playerId: HUMAN_ID }, HUMAN_ID), false,
    'własny morph gracza NIE jest kryty (warstwa otwiera się)');
  assert.equal(isCastHiddenFromViewer({ faceDown: false, playerId: BOT_ID }, HUMAN_ID), false,
    'jawny rzut bota = warstwa jak dotąd');
  assert.equal(isCastHiddenFromViewer({ faceDown: false, playerId: HUMAN_ID }, HUMAN_ID), false,
    'jawny rzut gracza = warstwa jak dotąd');
  assert.equal(isCastHiddenFromViewer({ faceDown: true, playerId: null }, HUMAN_ID), true,
    'ukryty rzut o nieznanym rzucającym = bezpieczne krycie');
});
