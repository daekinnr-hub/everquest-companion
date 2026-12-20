// The archive re-read epoch (owner, 2026-12-06): an archive is read again when it was folded below the build's epoch,
// not on every version change, and a player who skips versions still crosses every raise.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ARCHIVE_REREAD_EPOCH, needsReread, segmentEpoch, triedAt } from '../src/shared/logArchive/rereadEpoch'

const folded = (rereadEpoch?: number) => ({ producedBy: { app: '0.1.60', engine: '0.1.60', ...(rereadEpoch === undefined ? {} : { rereadEpoch }) } })

test('an archive written before the epoch existed reads as epoch 0 and is read again once', () => {
  assert.equal(segmentEpoch(folded()), 0)
  assert.equal(needsReread(folded()), ARCHIVE_REREAD_EPOCH > 0)
})

test('a version change alone re-reads nothing: the same epoch is current whatever the version', () => {
  assert.equal(needsReread({ producedBy: { app: '0.1.61', engine: '0.1.61', rereadEpoch: 4 } }, 4), false)
  assert.equal(needsReread({ producedBy: { app: '0.1.63', engine: '0.1.63', rereadEpoch: 4 } }, 4), false)
})

test('60 to 63 with a raise at 62: the archive from 60 is read again, one from 62 is not', () => {
  // 60 folded at epoch 4; 62 raised it to 5; 63 kept 5.
  assert.equal(needsReread(folded(4), 5), true, '60 -> 63 crosses the raise')
  assert.equal(needsReread(folded(5), 5), false, '62 -> 63 does not')
})

test('a once-per-epoch try counts only at or above the current epoch', () => {
  assert.equal(triedAt(undefined, 2), false)
  assert.equal(triedAt(1, 2), false)
  assert.equal(triedAt(2, 2), true)
  assert.equal(triedAt(3, 2), true)
})

test('a bad stamp is no epoch', () => {
  assert.equal(segmentEpoch({ producedBy: { app: 'x', engine: 'x', rereadEpoch: Number.NaN } }), 0)
})
