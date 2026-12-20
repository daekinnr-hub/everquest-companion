import test from 'node:test'
import assert from 'node:assert/strict'
import { aaItemSpend, aaRecommend, aaSpendRows, type AaRecs } from '../src/shared/aaRecommend'

// A buyable board row: held `rank`, prices per rank, `max` ranks.
const row = (key: string, rank: number, costs: number[]): never =>
  ({
    r: { key, rank, row: { cost: costs.join('/'), ranks: costs.length } },
    buyable: true,
    max: costs.length,
    effect: { values: null },
    cost: { next: costs[rank] ?? null, total: costs.reduce((s, c) => s + c, 0), spent: costs.slice(0, rank).reduce((s, c) => s + c, 0) }
  }) as never

test('the spend card lists the rows the points buy, even when an unbought row sorts first', () => {
  // "A-big" sorts before the cheap ones (equal next price 1, but 9 to max), and is not bought with 3 points.
  const board = [row('A-big', 0, [1, 4, 4]), row('B', 0, [1, 1]), row('C', 0, [1, 1]), row('D', 0, [1, 1])]
  const recs = aaRecommend(board, 3)
  const { shown, more } = aaSpendRows(recs, 2)
  assert.ok(shown.every((i) => i.reach > i.b.r.rank), 'every listed row is one the plan buys')
  assert.equal(shown.length + more, recs.items.filter((i) => i.reach > i.b.r.rank).length)
  assert.equal(recs.used, 3)
})

test('a tie on the next price puts the rows the points buy first (plan and list agree)', () => {
  const board = [row('A-big', 0, [1, 4, 4]), row('B', 0, [1, 1]), row('C', 0, [1, 1])]
  const recs = aaRecommend(board, 3)
  assert.deepEqual(recs.items.slice(0, 2).map((i) => i.b.r.key), ['B', 'C'])
  assert.ok(recs.items.slice(0, 2).every((i) => i.reach > i.b.r.rank))
})

test('a row spends the prices of every rank the plan reaches', () => {
  const recs = aaRecommend([row('X', 0, [1, 2, 3])], 3)
  assert.equal(aaItemSpend(recs.items[0]), 3)
  assert.equal(recs.items[0].reach, 2)
})

test('the rest are counted as rows and points', () => {
  const recs = aaRecommend([row('A', 0, [1]), row('B', 0, [1]), row('C', 0, [1])], 3)
  const { shown, more, morePts } = aaSpendRows(recs, 2)
  assert.equal(shown.length, 2)
  assert.equal(more, 1)
  assert.equal(morePts, 1)
})

test('with nothing bought it lists the plan head and no more', () => {
  const recs: AaRecs = aaRecommend([row('A', 0, [5]), row('B', 0, [5])], 0)
  const out = aaSpendRows(recs, 1)
  assert.equal(out.shown.length, 1)
  assert.equal(out.more, 0)
})

test('an unbought row listed first is skipped: a plain first-four slice would list it', () => {
  const mk = (key: string, reach: number): AaRecs['items'][number] => ({ b: { r: { key, rank: 0, row: { cost: '1', ranks: 1 } } }, next: 1, toMax: 1, gives: null, reach }) as never
  const recs: AaRecs = { items: [mk('U1', 0), mk('U2', 0), mk('b1', 1), mk('b2', 1), mk('b3', 1), mk('b4', 1), mk('b5', 1)], used: 5, total: 7 }
  const { shown, more } = aaSpendRows(recs, 4)
  assert.deepEqual(shown.map((i) => i.b.r.key), ['b1', 'b2', 'b3', 'b4'])
  assert.equal(more, 1)
})
