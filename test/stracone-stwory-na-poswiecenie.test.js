/**
 * Decyzja właściciela (2026-12-23): „Zdolności, które pozwalają na poświęcenie
 * kreatury, takie jak exploit powinny z definicji zjadać stwory stracone,
 * przejęty, unieruchomione.” Jedna zasada dla całej rodziny: devour, exploit,
 * refleks, champion, koszty zdolności i wymuszone poświęcenia. Exploit za karty
 * (Drowner, Aven) pilnuje `audyt-exploit-vulturous-aven.test.js`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachAuraToCreature } from '../src/engine/attachments.js';
import { addMana, castCmd, choices, creature, decide, game, lands, pass, playerView, put, run, token, variant } from './helpers/pmssb58.js';

const zdrowy = (id, p, patch = {}) => (s) => creature(s, id, 'p1', { power: p, toughness: p, manaCost: p, ...patch });
const pozyczka = (s) => ({ ownerId: 'p2', tempControlUntilTurn: s.turn.number, tempControlOwner: 'p2' });
const przejety = (id, p, patch = {}) => (s) => zdrowy(id, p, { ...pozyczka(s), ...patch })(s);
const podAura = (id, p, patch = {}) => (s) => {
  zdrowy(id, p, patch)(s);
  put(s, `aura-${id}`, 'pacifism', 'p2');
  attachAuraToCreature(s, `aura-${id}`, id);
};
const wrog = (p, patch = {}) => (s) => creature(s, 'wrog', 'p2', { power: p, toughness: p, manaCost: p, ...patch });
const bot = (s, opts = {}) => decide(s, { randomness: 0, ...opts });

/** Rzut karty z ręki aż do decyzji `typ`; zwraca wybraną ofiarę albo „rezygnuje”. */
function przyWejsciu(cardId, mana, kolor, typ, ...sceny) {
  const s = game({ step: 'main2' });
  sceny.forEach((scena) => scena(s));
  put(s, 'zrodlo', cardId, 'p1', 'hand');
  addMana(s, 'p1', mana, { colors: kolor });
  run(s, choices(s).find((c) => c.type === 'cast_permanent' && c.objectId === 'zrodlo'));
  for (let i = 0; i < 6 && !choices(s).some((c) => c.type === typ); i += 1) pass(s);
  assert.ok(choices(s).some((c) => c.type === typ), `${cardId}: decyzja ${typ}`);
  const wybrane = [];
  while (choices(s).some((c) => c.type === typ)) {
    const { cmd } = bot(s);
    if (!cmd.targetId) { run(s, cmd); break; }
    wybrane.push(cmd.targetId);
    run(s, cmd);
  }
  return wybrane.join() || 'rezygnuje';
}
const wurm = (...sceny) => przyWejsciu('gorger-wurm', 5, ['R', 'G'], 'resolve_devour_choice', ...sceny);
const butcher = (...sceny) => przyWejsciu('silumgar-butcher', 5, ['B'], 'resolve_exploit_choice', ...sceny);
const glorifier = (...sceny) => przyWejsciu('glorifier-of-suffering', 3, ['W'], 'resolve_sacrifice_choice', ...sceny);
const berserker = (...sceny) => przyWejsciu('changeling-berserker', 4, ['R'], 'resolve_sacrifice_choice', ...sceny);

/** Zdolność ze stołu (lub grobu): czym bot płaci w danym kroku. */
function kosztem(cardId, mana, kolor, { step = 'main2', active = 'p1', zone = 'battlefield', patch = {} } = {}, ...sceny) {
  const s = game({ step, active, priority: 'p1' });
  put(s, 'zrodlo', cardId, 'p1', zone, { summoningSickness: false, ...(typeof patch === 'function' ? patch(s) : patch) });
  sceny.forEach((scena) => scena(s));
  addMana(s, 'p1', mana, { colors: kolor });
  const { cmd } = bot(s);
  if (cmd.type !== 'activate_ability') return 'pas';
  return cmd.sacrificeCreatureId ?? cmd.sacrificeCreatureIds?.join() ?? 'siebie';
}

test('Gorger Wurm zjada każdego straconego stwora, zdrowego cenniejszego zostawia', () => {
  assert.equal(wurm(przejety('v', 5), zdrowy('z', 3)), 'v', 'przejęty');
  assert.equal(wurm(podAura('v', 4), zdrowy('z', 3)), 'v', 'pod wrogą aurą');
  assert.equal(wurm(zdrowy('tani', 1), podAura('aura', 4), przejety('p', 2)), 'p,aura,tani', 'wszystkie, stracone najpierw');
});

test('Silumgar Butcher: stracona ofiara nie musi być tańsza od zabijanego', () => {
  assert.equal(butcher(przejety('v', 5), zdrowy('z', 1), wrog(3)), 'v', 'przejęty');
  assert.equal(butcher(podAura('v', 5), zdrowy('z', 1, { isToken: true }), wrog(3)), 'v', 'pod aurą, przed zdrowym tokenem');
  assert.equal(butcher(zdrowy('z', 3), wrog(3)), 'rezygnuje', 'zdrowy: bez zmian, wymiana w górę TMC');
  assert.equal(butcher(zdrowy('z', 1), wrog(3)), 'z', 'zdrowy tańszy: bez zmian');
});

test('Silumgar Butcher bez zabójstwa: oddaje tylko przejętego i tylko gdy −3/−3 trafi we wroga', () => {
  assert.equal(butcher(przejety('v', 5), wrog(5)), 'v', 'przejęty nie wraca do wroga');
  assert.equal(butcher(podAura('v', 5), wrog(5)), 'rezygnuje', 'własny za nic');
  assert.equal(butcher(przejety('v', 5)), 'rezygnuje', 'brak wrogiego celu: −3/−3 zabiłoby Butchera');
  assert.equal(butcher(przejety('v', 5), wrog(5, { keywords: ['hexproof'] })), 'rezygnuje', 'jedyny wróg poza zasięgiem');
});

test('Glorifier i champion: stracony stwór idzie przed zdrowym', () => {
  for (const [nazwa, karta] of [['Glorifier', glorifier], ['Berserker', berserker]]) {
    assert.equal(karta(zdrowy('z', 1), przejety('v', 5)), 'v', `${nazwa}: przejęty`);
    assert.equal(karta(zdrowy('z', 1), podAura('v', 5)), 'v', `${nazwa}: pod aurą`);
  }
  assert.equal(glorifier(zdrowy('z', 3)), 'rezygnuje', 'zdrowy 3/3 zostaje');
});

test('wymuszone poświęcenie (Liliana\'s Triumph wroga): idzie stracony, nie najsłabszy', () => {
  for (const ofiara of [podAura('v', 5), przejety('v', 5)]) {
    const s = game({ step: 'main1', active: 'p2' });
    zdrowy('z', 1)(s);
    ofiara(s);
    put(s, 'triumf', 'lilianas-triumph', 'p2', 'hand');
    addMana(s, 'p2', 2, { colors: ['B'] });
    run(s, choices(s).find((c) => c.type === 'cast_spell' && c.objectId === 'triumf'));
    for (let i = 0; i < 6 && !choices(s, 'p1').some((c) => c.type === 'resolve_sacrifice_choice'); i += 1) pass(s);
    assert.equal(bot(s, { playerId: 'p1' }).cmd.targetId, 'v');
  }
});

test('koszty zdolności: przejęty idzie po walce, unieruchomiony od razu, gdy zdolność coś daje', () => {
  const noble = (opcje, ...sceny) => kosztem('malevolent-noble', 2, ['B'], opcje, ...sceny);
  const dreadmaw = (opcje, ...sceny) => kosztem('kheru-dreadmaw', 2, ['G'], opcje, ...sceny);
  const kathari = (opcje, ...sceny) => kosztem('skeletal-kathari', 1, ['B'], opcje, ...sceny);
  for (const [nazwa, karta] of [['Noble', noble], ['Dreadmaw', dreadmaw], ['Kathari', kathari]]) {
    assert.equal(karta({ step: 'main1' }, przejety('v', 5)), 'pas', `${nazwa}: najpierw atak`);
    assert.equal(karta({ step: 'main1' }, przejety('v', 5, { tapped: true })), 'v', `${nazwa}: już nie zaatakuje`);
    assert.equal(karta({}, zdrowy('z', 1, { manaCost: 3 }), przejety('v', 5)), 'v', `${nazwa}: po walce`);
  }
  assert.equal(dreadmaw({}, podAura('v', 3)), 'v', 'Dreadmaw: życie za unieruchomionego');
  assert.equal(dreadmaw({}, zdrowy('z', 3)), 'pas', 'Dreadmaw: zdrowy zostaje');
  assert.equal(noble({ step: 'end', active: 'p2' }, zdrowy('z', 1), podAura('v', 5)), 'v', 'Noble: licznik kosztem unieruchomionego');
  assert.equal(kathari({}, podAura('v', 3)), 'pas', 'Kathari: tarcza bez zagrożenia nic nie daje');
  assert.equal(kathari({ patch: pozyczka }, zdrowy('z', 3)), 'zrodlo', 'przejęta Kathari poświęca siebie');
});

test('przejęty na ofiarę jest wart więcej niż drobna zdolność za tę samą manę', () => {
  const zeWskazowka = (scena) => kosztem('kheru-dreadmaw', 2, ['G'], {}, scena, (s) => put(s, 'wskazowka', 'token_clue'));
  assert.equal(zeWskazowka(przejety('v', 5)), 'v');
  assert.equal(zeWskazowka(podAura('v', 5)), 'siebie', 'unieruchomiony nie ucieknie: najpierw karta ze Wskazówki');
});

test('przejęty atakuje do końca: Kathari zjada go dopiero po obrażeniach', () => {
  const s = game({ step: 'main1' });
  put(s, 'zrodlo', 'skeletal-kathari', 'p1', 'battlefield', { summoningSickness: true });
  przejety('v', 5)(s);
  lands(s, 1, 'basic-swamp');
  for (let i = 0; i < 60 && s.turn.activePlayerId === 'p1'; i += 1) run(s, bot(s).cmd);
  assert.equal(s.players.find((p) => p.id === 'p2').life, 15, 'przejęty zadał 5');
  assert.notEqual(s.objects.get('v')?.zone, 'battlefield', 'nie wrócił do wroga');
});

test('skazany stwór (wrogie usunięcie na stosie) idzie na koszt, zanim zginie', () => {
  const s = game({ step: 'main1', active: 'p2' });
  put(s, 'zrodlo', 'malevolent-noble', 'p1', 'battlefield', { summoningSickness: false });
  zdrowy('z', 1)(s);
  zdrowy('v', 5)(s);
  put(s, 'mord', 'spin-out', 'p2', 'hand');
  addMana(s, 'p2', 3, { colors: ['B'] });
  run(s, castCmd(playerView(s, 'p2'), 'mord', ['v']));
  addMana(s, 'p1', 2, { colors: ['B'] });
  if (s.turn.priorityPlayerId === 'p2') pass(s);
  assert.equal(bot(s).cmd.sacrificeCreatureId, 'v');
});

test('Angel\'s Herald: idą stracone, a przejęty nie spłaca dwóch zdrowych', () => {
  const herald = (step, ...stracone) => {
    const s = game({ step });
    put(s, 'zrodlo', 'angels-herald', 'p1', 'battlefield', { summoningSickness: false });
    for (const kolor of ['G', 'W', 'U']) zdrowy(`zdrowy-${kolor}`, 1, { colors: [kolor] })(s);
    stracone.forEach((scena) => scena(s));
    addMana(s, 'p1', 3, { colors: ['W'] });
    return bot(s).cmd.sacrificeCreatureIds?.join() ?? 'pas';
  };
  const podAuraWU = [podAura('w', 3, { colors: ['W'] }), podAura('u', 3, { colors: ['U'] })];
  assert.equal(herald('main2', podAura('g', 3, { colors: ['G'] }), ...podAuraWU), 'g,w,u');
  assert.equal(herald('main2', przejety('g', 5, { colors: ['G'] }), ...podAuraWU), 'g,w,u');
  assert.equal(herald('main1', przejety('g', 5, { colors: ['G'] }), ...podAuraWU), 'pas', 'najpierw atak');
  assert.equal(herald('main2', przejety('g', 5, { colors: ['G'] })), 'pas');
});

test('Bloodfire Infusion: oddanie straconego gospodarza nic nie kosztuje', () => {
  const infuzja = (gospodarz, scena, step = 'main2') => {
    const s = game({ step });
    gospodarz(s);
    put(s, 'zrodlo', 'bloodfire-infusion', 'p1');
    attachAuraToCreature(s, 'zrodlo', 'v');
    scena(s);
    addMana(s, 'p1', 1, { colors: ['R'] });
    return bot(s).cmd.type;
  };
  assert.equal(infuzja(zdrowy('v', 3), wrog(2)), 'pass_priority');
  assert.equal(infuzja(podAura('v', 3), wrog(2)), 'activate_ability');
  assert.equal(infuzja(przejety('v', 3), wrog(2)), 'activate_ability');
  assert.equal(infuzja(przejety('v', 3), wrog(2), 'main1'), 'pass_priority', 'najpierw atak');
});

test('Bloodtithe Harvester: unieruchomiony ginie także za słabszego wroga', () => {
  const harvester = (stracony) => {
    const s = game({ step: 'main2' });
    put(s, 'zrodlo', 'bloodtithe-harvester', 'p1', 'battlefield', { summoningSickness: false });
    if (stracony) { put(s, 'aura', 'pacifism', 'p2'); attachAuraToCreature(s, 'aura', 'zrodlo'); }
    token(s);
    wrog(1)(s);
    return bot(s).cmd.type;
  };
  assert.equal(harvester(false), 'pass_priority');
  assert.equal(harvester(true), 'activate_ability');
});

test('Necrosavant oddaje straconego, a bez niego najsłabszego, nie pierwszego z listy', () => {
  const necro = (...sceny) => kosztem('necrosavant', 6, ['B'], { step: 'upkeep', zone: 'graveyard' }, ...sceny);
  assert.equal(necro(zdrowy('duzy', 6), zdrowy('maly', 2)), 'maly');
  assert.equal(necro(zdrowy('duzy', 6), zdrowy('maly', 2), podAura('v', 4)), 'v');
});

test('zdolność „poświęć tego stwora”: stracone źródło nic nie kosztuje', () => {
  const nietoperz = (step, patch = () => ({}), unieruchomiony = false) => {
    const s = game({ step });
    put(s, 'zrodlo', 'dementia-bat', 'p1', 'battlefield', { summoningSickness: false, ...patch(s) });
    if (unieruchomiony) { put(s, 'aura', 'pacifism', 'p2'); attachAuraToCreature(s, 'aura', 'zrodlo'); }
    put(s, 'karta', 'grave-exchange', 'p2', 'hand');
    addMana(s, 'p1', 5, { colors: ['B'] });
    return bot(s).cmd.type;
  };
  assert.equal(nietoperz('main2'), 'pass_priority');
  assert.equal(nietoperz('main2', undefined, true), 'activate_ability');
  assert.equal(nietoperz('main2', pozyczka), 'activate_ability');
  assert.equal(nietoperz('main1', pozyczka), 'pass_priority', 'najpierw atak');
});

test('unieruchomiony przez Entrancing Lyre też jest stracony, dopóki Lira go trzyma', () => {
  const lira = (tapped) => (s) => {
    put(s, 'lira', 'entrancing-lyre', 'p2', 'battlefield', { tapped });
    zdrowy('v', 4, { tapped: true, untapLockedBy: ['lira'] })(s);
  };
  assert.equal(wurm(lira(true)), 'v');
  assert.equal(wurm(lira(false)), 'rezygnuje', 'Lira odtapowana, blokada nie działa');
});

test('karta, która zjada przy wejściu, czeka, aż przejęty stwór zaatakuje', () => {
  const rzut = (cardId, mana, kolor, step, ...sceny) => {
    const s = game({ step });
    sceny.forEach((scena) => scena(s));
    put(s, 'zrodlo', cardId, 'p1', 'hand');
    addMana(s, 'p1', mana, { colors: kolor });
    return bot(s, opts).cmd.type;
  };
  let opts = {};
  for (const [cardId, mana, kolor] of [['gorger-wurm', 5, ['R', 'G']], ['silumgar-butcher', 5, ['B']],
    ['vulturous-aven', 4, ['B']], ['gurmag-drowner', 4, ['U']], ['glorifier-of-suffering', 3, ['W']]]) {
    assert.equal(rzut(cardId, mana, kolor, 'main1', przejety('v', 5)), 'pass_priority', `${cardId}: przed walką`);
    assert.equal(rzut(cardId, mana, kolor, 'main2', przejety('v', 5)), 'cast_permanent', `${cardId}: po walce`);
    assert.equal(rzut(cardId, mana, kolor, 'main1', podAura('v', 5)), 'cast_permanent', `${cardId}: unieruchomiony i tak nie zaatakuje`);
  }
  assert.equal(rzut('changeling-berserker', 4, ['R'], 'main1', przejety('v', 5)), 'cast_permanent', 'haste: sam zaatakuje');
  opts = { reg: variant('changeling-berserker', { keywords: ['changeling'], haste: false }) };
  assert.equal(rzut('changeling-berserker', 4, ['R'], 'main1', przejety('v', 5)), 'pass_priority', 'champion bez haste czeka');
});

test('wycena rzutu liczy straconą ofiarę tak samo jak decyzja', () => {
  const nota = (cardId, mana, kolor, ...sceny) => {
    const s = game({ step: 'main2' });
    sceny.forEach((scena) => scena(s));
    put(s, 'zrodlo', cardId, 'p1', 'hand');
    addMana(s, 'p1', mana, { colors: kolor });
    return [...bot(s).scores].find(([k]) => k.startsWith('cast_permanent(zrodlo'))[1];
  };
  const notaWurma = (...sceny) => nota('gorger-wurm', 5, ['R', 'G'], ...sceny);
  const notaButchera = (...sceny) => nota('silumgar-butcher', 5, ['B'], ...sceny);
  assert.ok(notaWurma(podAura('v', 4)) > notaWurma(zdrowy('v', 4)));
  assert.ok(notaButchera(podAura('v', 5), wrog(3)) > notaButchera(zdrowy('v', 5), wrog(3)));
});

test('cała tura: Act of Treason, atak przejętym, potem Gorger Wurm go zjada', () => {
  const s = game({ step: 'main1' });
  creature(s, 'cel', 'p2', { power: 5, toughness: 5, manaCost: 5 });
  put(s, 'akt', 'act-of-treason', 'p1', 'hand');
  lands(s, 5, 'basic-mountain');
  lands(s, 3, 'basic-forest');
  run(s, choices(s).find((c) => c.type === 'cast_spell' && c.targets?.includes('cel')) ?? bot(s).cmd);
  put(s, 'wurm', 'gorger-wurm', 'p1', 'hand');
  for (let i = 0; i < 80 && s.turn.activePlayerId === 'p1'; i += 1) run(s, bot(s).cmd);
  assert.equal(s.players.find((p) => p.id === 'p2').life, 15, 'przejęty zadał 5');
  assert.notEqual(s.objects.get('cel')?.zone, 'battlefield', 'nie wrócił do wroga');
  const zjadacz = [...s.objects.values()].find((o) => o.cardId === 'gorger-wurm' && o.zone === 'battlefield');
  assert.equal(zjadacz?.counters?.['+1/+1'], 1);
});
