// F-192/1: sonda PO nie może mieszać historycznej oferty z asercjami PO.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const probe = new URL('../tools/pmssb93-scheming-5-po.mjs', import.meta.url);
function runProbe(args = []) {
  return spawnSync(process.execPath, [probe.pathname, ...args], {
    encoding: 'utf8', timeout: 30_000, maxBuffer: 1024 * 1024,
  });
}

test('Scheming PO: --legacy odsyła do sondy PRZED zamiast zgłaszać fałszywą regresję 720 ofert', () => {
  const result = runProbe(['--legacy']);
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Użyj: node tools\/pmssb93-scheming-5-przed\.mjs --legacy/);
  assert.doesNotMatch(result.stderr, /601 !== 720/);
  assert.equal(result.stdout, '');
});

test('Scheming PO: bez flagi nadal wykonuje pełną ofertę i rzeczywisty dobór oraz zagranie', () => {
  const result = runProbe();
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.selection.offerCount, 720);
  assert.equal(report.selection.keepAllOffers, 120);
  assert.equal(report.branches.bot.draw, 'hill-giant');
  assert.equal(report.branches.bot.body.cardId, 'hill-giant');
});
