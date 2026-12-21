const { order, valid } = require('../ranking.js');
const assert = require('node:assert/strict');
const test = require('node:test');
const catalog = ['bad', 'none', 'good', 'mt3', 'new'].map((id) => ({ id }));
const totals = {
  at: 10000,
  votes: {
    good: { yes: 90, no: 10 },
    bad: { yes: 0, no: 2 },
    mt3: { yes: 0, no: 3 },
    none: { yes: 0, no: 0 },
    new: { yes: 1, no: 0 },
  },
};
test('Pinned first, smoothed approval, then neutral and failed', () => {
  assert.ok(valid(totals, catalog));
  assert.deepEqual(
    order(catalog, totals).map((p) => p.id),
    ['mt3', 'good', 'new', 'none', 'bad'],
  );
  assert.deepEqual(
    order(catalog).map((p) => p.id),
    ['mt3', 'bad', 'none', 'good', 'new'],
  );
  assert.equal(
    order(
      catalog.filter((p) => p.id !== 'mt3'),
      totals,
    )[0].id,
    'good',
  );
});
test('Incomplete or invalid counts are rejected', () => {
  assert.ok(!valid({ ...totals, votes: {} }, catalog));
  assert.ok(!valid({ at: 100, votes: { ...totals.votes, bad: { yes: -1, no: 1 } } }, catalog));
});
