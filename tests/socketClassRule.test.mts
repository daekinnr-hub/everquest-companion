// THE SOCKET CLASS RULE (owner's game fact, 2026-12-10): a socketed item is usable only by
// host ∩ donor classes; an empty intersection means the socket is refused.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { socketedClasses, socketUsableBy } from '../src/shared/planner/rules'
import { seatFits } from '../src/renderer/src/features/character/socketRecommend'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { GearRow } from '../src/shared/planner/gear'

const HOST: ClassAbbr[] = ['MNK', 'WAR', 'SHD']
const SHARES_WAR: ClassAbbr[] = ['ENC', 'WAR', 'BRD']
const SHARES_NONE: ClassAbbr[] = ['ENC', 'BRD', 'NEC']

test('host MNK WAR SHD + donor ENC WAR BRD leaves WAR only', () => {
  assert.deepEqual(socketedClasses(HOST, SHARES_WAR), ['WAR'])
  assert.equal(socketUsableBy(HOST, SHARES_WAR, ['WAR']), true)
  assert.equal(socketUsableBy(HOST, SHARES_WAR, ['MNK']), false, 'the monk loses the item')
  assert.equal(socketUsableBy(HOST, SHARES_WAR, ['ENC']), false, 'the donor class alone is not enough')
})

test('host MNK WAR SHD + donor ENC BRD NEC cannot be socketed at all', () => {
  assert.equal(socketedClasses(HOST, SHARES_NONE), null)
  assert.equal(socketUsableBy(HOST, SHARES_NONE, []), false, 'refused even with no class chosen')
  assert.equal(socketUsableBy(HOST, SHARES_NONE, ['ENC']), false)
})

test('an unstated list on either side is unknown and narrows nothing', () => {
  assert.deepEqual(socketedClasses([], SHARES_WAR), SHARES_WAR)
  assert.deepEqual(socketedClasses(HOST, []), HOST)
  assert.equal(socketUsableBy(HOST, [], ['MNK']), true)
})

test('seatFits applies the whole rule', () => {
  const row = (classes: ClassAbbr[]): GearRow => ({ slots: ['WRIST'], classes }) as unknown as GearRow
  const seat = { slot: 'WRIST' } as Parameters<typeof seatFits>[1]
  assert.equal(seatFits(row(SHARES_NONE), seat, row(HOST)), false)
  assert.equal(seatFits(row(SHARES_WAR), seat, row(HOST), { classes: ['WAR'] } as never), true)
  assert.equal(seatFits(row(SHARES_WAR), seat, row(HOST), { classes: ['MNK'] } as never), false)
})
