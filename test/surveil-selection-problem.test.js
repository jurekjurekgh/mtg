// Q3: legalCommands to ziarno wyboru, nie lista wszystkich (N+1)! rozwiązań.
import test from 'node:test';
import assert from 'node:assert/strict';
import {game, put, lands, decide, run, playerView, execute} from './helpers/pmssb58.js';
import {buildActionEntries} from '../src/table/render.js';
import {lookWizardKindOf} from '../src/table/choice-request.js';
import {createRandomBot} from '../src/controllers/random-bot.js';

function scene(count = 5) {
  const s = game({lib: 0});
  const kinds = ['fugitive-wizard', 'goblin-piker', 'hill-giant', 'basic-mountain', 'shock'];
  for (let i = 0; i < count + 20; i++) put(s, 'c' + i, kinds[i % kinds.length], 'p1', 'library');
  for (let i = 0; i < 20; i++) put(s, 'o' + i, 'basic-swamp', 'p2', 'library');
  lands(s, 4, 'basic-mountain');
  s.pendingSurveil = {playerId: 'p1', objectIds: Array.from({length: count}, (_, i) => 'c' + i)};
  return s;
}
function permutations(ids) {
  if (!ids.length) return [[]];
  return ids.flatMap((id, i) => permutations(ids.filter((_, j) => i !== j)).map(tail => [id, ...tail]));
}
function exhaustive(ids) {
  const all = [];
  for (const order of permutations(ids)) for (let cut = 0; cut <= ids.length; cut++) {
    all.push({type: 'resolve_surveil', playerId: 'p1', millIds: order.slice(0, cut), topOrder: order.slice(cut)});
  }
  return all;
}

test('surveil: jeden seed i deskryptor, nie 720/5040/faktorialna lista; wybór nie ujawnia kart wrogowi', () => {
  for (const count of [5, 6, 10]) {
    const s = scene(count), v = playerView(s, 'p1');
    assert.equal(v.legalCommands.filter(c => c.type === 'resolve_surveil').length, 1);
    assert.equal(v.pendingSurveil.cards.length, count);
    const foe = playerView(s, 'p2');
    assert.equal(foe.pendingSurveil.cards, null);
    assert.ok(!foe.legalCommands.some(c => c.type === 'resolve_surveil'));
    const reverse = v.pendingSurveil.cards.map(c => c.id).reverse();
    run(s, {type: 'resolve_surveil', playerId: 'p1', millIds: reverse.slice(0, 2), topOrder: reverse.slice(2)});
    assert.deepEqual(s.zones.library.slice(0, count - 2), reverse.slice(2));
  }
});
test('jedna oferta nadal otwiera pełny kreator, nie wykonuje automatycznie keep-all', () => {
  const s = scene(), v = playerView(s, 'p1');
  const entry = buildActionEntries(v.legalCommands, {}, v).find(e => e.first?.type === 'resolve_surveil');
  assert.ok(entry?.request);
  assert.equal(entry.request.options.length, 1);
  assert.equal(lookWizardKindOf(entry.request, v), 'surveil');
});
test('bot buduje własną komendę z pełnego descriptoru: bez spadku maksimum dotychczasowej wyceny', () => {
  for (const count of [3, 5]) for (const params of [{}, {scryOrderWeight: 0}, {scryOrderDiscount: 1.2}, {scryOrderWeight: -1}]) {
    const s = scene(count), view = playerView(s, 'p1');
    const commands = exhaustive(view.pendingSurveil.cards.map(c => c.id));
    const oracle = decide(s, {params, view: {...view, legalCommands: commands}});
    const d = decide(s, {params});
    const score = d.entry.options.find(o => o.cmd === d.entry.chosen)?.score ?? d.entry.score;
    assert.equal(score, oracle.entry.score, JSON.stringify({count, params, cmd: d.cmd}));
    assert.ok(d.entry.options.length <= 2 ** (count + 1) + 1, 'bez permutacji w kandydaturach bota');
    run(s, d.cmd);
    assert.equal(s.pendingSurveil, null);
  }
});
test('wszystkie 24 partycje/kolejności trzech kart dostępne w execute mimo jednego ziarna; błędne nie mutują', () => {
  const s = scene(3), before = [...s.zones.library];
  for (const cmd of exhaustive(['c0', 'c1', 'c2'])) run(structuredClone(s), cmd);
  for (const cmd of [
    {millIds: ['c0', 'c0']}, {millIds: ['o0']},
    {millIds: ['c0'], topOrder: ['c1', 'c1']}, {millIds: ['c0'], topOrder: ['c0', 'c1']},
  ]) {
    assert.equal(execute(s, {type: 'resolve_surveil', playerId: 'p1', ...cmd}).ok, false);
    assert.deepEqual(s.zones.library, before);
    assert.ok(s.pendingSurveil);
  }
});

test('losowy kontroler też buduje wybór zamiast ograniczać się do keep-all; deterministyczny, wykonany', () => {
  const s = scene(5), view = playerView(s, 'p1'), choices = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const make = () => createRandomBot({seed, allowConcede: false});
    const cmd = make().chooseCommand(view);
    assert.deepEqual(make().chooseCommand(view), cmd);
    assert.equal(cmd.type, 'resolve_surveil');
    choices.add(JSON.stringify([cmd.millIds, cmd.topOrder]));
    run(structuredClone(s), cmd);
  }
  assert.ok(choices.size > 5, 'nie ograniczono losowania do ziarna');
});

test('walidacja faktycznej komendy: błędny typ list nie jest milcząco zatwierdzanym domyślnym wyborem', () => {
  const s = scene(3), before = [...s.zones.library];
  for (const data of [{millIds: 'c0'}, {millIds: null}, {millIds: 0},
    {millIds: {}, topOrder: ['c2', 'c1', 'c0']}, {topOrder: 'c0'},
    {topOrder: null}, {topOrder: {0: 'c2', 1: 'c1', 2: 'c0'}}]) {
    const result = execute(s, {type: 'resolve_surveil', playerId: 'p1', ...data});
    assert.equal(result.ok, false, JSON.stringify(data));
    assert.deepEqual(s.zones.library, before);
    assert.ok(s.pendingSurveil, 'błędna odpowiedź nie zamyka decyzji');
  }
  // Pominięte pola nadal oznaczają legalne keep-all w kolejności źródłowej.
  run(s, {type: 'resolve_surveil', playerId: 'p1'});
  assert.deepEqual(s.zones.library, before);
});
