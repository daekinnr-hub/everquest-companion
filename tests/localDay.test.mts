// shared/localDay.ts: the wiki data's date is the player's own calendar day, never the UTC one, and a drawn date
// never breaks at its hyphens.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localDayOfIso, unbrokenDays } from '../src/shared/localDay'

const pad = (n: number): string => String(n).padStart(2, '0')
const local = (d: Date): string => `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

test('an ISO instant reads as its LOCAL day, whatever the zone (the UTC slice was a day ahead every evening in the Americas)', () => {
  for (const iso of ['2026-12-13T02:10:00.000Z', '2026-12-12T23:59:59Z', '2026-06-30T12:00:00+05:00']) {
    assert.equal(localDayOfIso(iso), local(new Date(iso)), iso)
  }
})

test('a bare day stays that day; anything that is not a date is empty', () => {
  assert.equal(localDayOfIso('2026-12-12'), '2026-12-12')
  assert.equal(localDayOfIso(''), '')
  assert.equal(localDayOfIso(undefined), '')
  assert.equal(localDayOfIso(null), '')
  assert.equal(localDayOfIso('not a date'), '')
})

test('a drawn date keeps its hyphens together; other hyphens are left alone', () => {
  assert.equal(unbrokenDays('copy of 2026-11-28 · wiki data of 2026-12-12'), 'copy of 2026‑11‑28 · wiki data of 2026‑12‑12')
  assert.equal(unbrokenDays('a 1.5-x pace, p25-p75'), 'a 1.5-x pace, p25-p75')
})
