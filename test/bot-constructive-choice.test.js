// Decyzja właściciela (2026-12-04): nigdzie nie wyliczamy wszystkich
// wariantów (iloczynów celów, podzbiorów, permutacji, podziałów). Kontroler
// buduje JEDEN wybór z deskryptora ziarna, a silnik waliduje tylko jego.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {game, put, lands, addMana, playerView, decide, run} from './helpers/pmssb58.js';

test('kontrolery nie importują pełnych enumeratorów wariantów', () => {
  const banned = /\b(divisionChoices|targetCommandChoices|dividedDamageDivisions|legalTargetCombos)\b/;
  for (const file of fs.readdirSync('src/controllers')) {
    const text = fs.readFileSync(`src/controllers/${file}`, 'utf8');
    assert.ok(!banned.test(text), `${file} używa pełnej enumeracji`);
  }
});

test('src/ nie zawiera pełnych enumeratorów wariantów ani ścieżki niekompaktowej (S6)', () => {
  // Oracle pełnej listy żyje wyłącznie w test/helpers/division-oracle.js.
  const banned = /\b(divisionChoices|targetCommandChoices|dividedDamageDivisions|legalTargetCombos|compactDivisions|convokePaymentVariants|improvisePaymentVariants)\b/;
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []);
  const offenders = walk('src').filter((file) => banned.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(offenders, []);
});

test('Flames przy 50 stworach: jedna zbudowana komenda na ziarno, wykonywalna', () => {
  const s = game();
  put(s, 'flames', 'flames-of-the-firebrand', 'p1', 'hand');
  lands(s, 3, 'basic-mountain');
  for (let i = 0; i < 50; i++) put(s, 'c' + i, i % 2 ? 'seven-dwarves' : 'fugitive-wizard', 'p2');
  const d = decide(s);
  const flames = d.entry.options.filter((o) => /flames|Flames/.test(o.cmd));
  assert.ok(flames.length <= 1, `opcje Flames: ${flames.length}`);
  if (d.cmd.objectId === 'flames') assert.ok(!('divisionChoice' in d.cmd));
  run(s, d.cmd);
});

test('Pinecone przy 50 tokenach: po jednej komendzie na ziarno (3), nie N²', () => {
  const s = game({step: 'end', active: 'p2', priority: 'p1'});
  put(s, 'pine', 'pinecone-strike', 'p1', 'hand');
  for (let i = 0; i < 50; i++) put(s, 'r' + i, 'token_robot', 'p2', 'battlefield', {isToken: true});
  addMana(s, 'p1', 2, {colors: ['R']});
  const d = decide(s);
  const pine = d.entry.options.filter((o) => /pine|Pinecone/.test(o.cmd));
  assert.ok(pine.length <= 3, `opcje Pinecone: ${pine.length}`);
  assert.ok(!('targetChoice' in d.cmd));
  run(s, d.cmd);
});

test('surveil 10 kart: zbudowany wybór zamiast 2^10 podzbiorów', () => {
  const s = game({lib: 0});
  const kinds = ['fugitive-wizard', 'goblin-piker', 'hill-giant', 'basic-mountain', 'shock'];
  for (let i = 0; i < 30; i++) put(s, 'c' + i, kinds[i % kinds.length], 'p1', 'library');
  for (let i = 0; i < 20; i++) put(s, 'o' + i, 'basic-swamp', 'p2', 'library');
  lands(s, 4, 'basic-mountain');
  s.pendingSurveil = {playerId: 'p1', objectIds: Array.from({length: 10}, (_, i) => 'c' + i)};
  const d = decide(s);
  assert.ok(d.entry.options.length <= 3, `opcje surveil: ${d.entry.options.length}`);
  run(s, d.cmd);
  assert.equal(s.pendingSurveil, null);
});

test('scry 4 kart: silnik daje jedno ziarno, bot buduje wybór (dawniej 2^4 × permutacje = 65 ofert)', () => {
  const s = game({lib: 0});
  const kinds = ['fugitive-wizard', 'basic-mountain', 'hill-giant', 'basic-mountain', 'shock'];
  for (let i = 0; i < 30; i++) put(s, 'c' + i, kinds[i % kinds.length], 'p1', 'library');
  for (let i = 0; i < 20; i++) put(s, 'o' + i, 'basic-swamp', 'p2', 'library');
  lands(s, 6, 'basic-mountain');
  s.pendingScry = {playerId: 'p1', objectIds: ['c0', 'c1', 'c2', 'c3'], restorePriorityTo: 'p1'};
  const offers = playerView(s, 'p1').legalCommands.filter(c => c.type === 'resolve_scry');
  assert.equal(offers.length, 1, JSON.stringify(offers));
  const d = decide(s);
  assert.ok(d.entry.options.length <= 3, `opcje scry: ${d.entry.options.length}`);
  run(s, d.cmd);
  assert.equal(s.pendingScry, null);
});

test('proliferate 6 kandydatów: silnik daje ziarna (pełny/singletony/pusty), nie 2^6 = 64 podzbiory', () => {
  const s = game();
  const ids = Array.from({length: 6}, (_, i) => 'k' + i);
  for (const id of ids) put(s, id, 'goblin-piker', 'p1', 'battlefield', {counters: {'+1/+1': 1}});
  put(s, 'src', 'basic-mountain', 'p1');
  s.pendingProliferate = {playerId: 'p1', sourceId: 'src', candidateIds: ids};
  const offers = playerView(s, 'p1').legalCommands.filter(c => c.type === 'resolve_proliferate');
  assert.equal(offers.length, 8, JSON.stringify(offers));
});

test('koszt „discard 2” przy 10 kartach w ręce: jedno ziarno z pulą (dawniej C(10,2) = 45 ofert), boty budują wybór', async () => {
  const {createAggroBot} = await import('../src/controllers/aggro-bot.js');
  const {createRandomBot} = await import('../src/controllers/random-bot.js');
  const scene = () => {
    const s = game();
    put(s, 'cr', 'cathartic-reunion', 'p1', 'exile');
    for (let i = 0; i < 5; i++) put(s, 'l' + i, 'basic-mountain', 'p1', 'hand');
    for (let i = 0; i < 5; i++) put(s, 's' + i, i % 2 ? 'flames-of-the-firebrand' : 'pinecone-strike', 'p1', 'hand');
    s.pendingDiscover = {playerId: 'p1', foundExileId: 'cr', foundCardId: 'cathartic-reunion', restExileIds: [], restorePriorityTo: 'p1', amount: 5};
    return s;
  };
  const free = playerView(scene(), 'p1').legalCommands.filter((c) => c.type === 'resolve_discover_choice' && c.castFree);
  assert.equal(free.length, 1, `oferty rzutu: ${free.length}`);
  assert.equal(free[0].discardChoice.candidateIds.length, 10);
  assert.equal(free[0].discardChoice.count, 2);
  const flamesCost = playerView(scene(), 'p1').zones.hand.find((o) => o.id === 's1').manaCost;
  const pineCost = playerView(scene(), 'p1').zones.hand.find((o) => o.id === 's0').manaCost;
  for (const [name, bot] of [['aggro', createAggroBot()], ['random', createRandomBot({seed: 7, allowConcede: false})]]) {
    const s = scene();
    let cmd = bot.chooseCommand(playerView(s, 'p1'));
    if (!cmd.castFree) cmd = bot.chooseCommand({...playerView(s, 'p1'), legalCommands: free});
    assert.ok(!('discardChoice' in cmd), `${name}: bez deskryptora`);
    assert.equal(new Set(cmd.discardCardIds).size, 2, `${name}: dwie różne karty`);
    if (name === 'aggro') {
      const costs = cmd.discardCardIds.map((id) => (id === 's1' || id === 's3') ? flamesCost : id.startsWith('s') ? pineCost : 0);
      assert.equal(Math.min(...costs), Math.max(flamesCost, pineCost), 'aggro: najdroższe karty idą pierwsze');
    }
    run(s, cmd);
  }
  const s = scene();
  const d = decide(s);
  if (d.cmd.castFree) {
    assert.ok(!('discardChoice' in d.cmd), 'heuristic: bez deskryptora');
    assert.equal(new Set(d.cmd.discardCardIds).size, 2);
    run(s, d.cmd);
  }
  const casts = d.entry.options.filter((o) => /castFree|cathartic|discover/i.test(o.cmd));
  assert.ok(casts.length <= 2, `opcje heurystyka: ${casts.length}`);
});

test('okna rzutu (epicCastOffers) nie wyliczają krotek celów ani podziałów — ziarno + deskryptor', () => {
  const text = fs.readFileSync('src/engine/game-state.js', 'utf8');
  const start = text.indexOf('function epicCastOffers(');
  assert.ok(start >= 0, 'epicCastOffers istnieje');
  const end = text.indexOf('\n}\n', start);
  const body = text.slice(start, end);
  assert.ok(!/\b(legalTargetCombos|dividedDamageDivisions|legalTargetVectors)\b/.test(body),
    'epicCastOffers używa pełnej enumeracji celów/podziałów');
  assert.ok(/\btargetChoiceSeed\b/.test(body), 'epicCastOffers buduje ziarno celów');
});
