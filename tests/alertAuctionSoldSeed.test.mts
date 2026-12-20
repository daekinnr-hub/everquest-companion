// The "something sold" alert (src/main/alertAuctionSoldSeed.ts; owner, 2026-12-16): off as shipped, seeded once, and
// read off the game's own line alone. Run: `node --import tsx --test tests/alertAuctionSoldSeed.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AUCTION_SOLD_ALERT_ID, AUCTION_SOLD_REGEX, seedAuctionSoldAlertOnce, withAuctionSoldAlert } from '../src/main/alertAuctionSoldSeed'
import { applyCaptures } from '../src/shared/alertCaptures'
import type { AlertDef } from '../src/shared/types'

const copySeed = (seeds: readonly AlertDef[]): AlertDef[] => seeds.map((a) => ({ ...a }))
const LINE = '[Sat Dec 12 16:04:43 2026] Your Auction House listing of Spell: Aegis of Ro x18 sold for 1,350 platinum. After commission, 1,282 platinum has been sent to your parcels.'

test('seeded once, off, and a player who deletes it keeps it deleted', () => {
  const data: Record<string, unknown> = {}
  const store = { get: (k: string) => data[k], set: (k: string, v: unknown) => { data[k] = v } } as unknown as Parameters<typeof seedAuctionSoldAlertOnce>[1]
  const [def] = seedAuctionSoldAlertOnce([], store, copySeed)
  assert.equal(def.id, AUCTION_SOLD_ALERT_ID)
  assert.equal(def.enabled, false)
  assert.equal(data.alertAuctionSoldSeed, true)
  assert.deepEqual(seedAuctionSoldAlertOnce([], store, copySeed), [])
})

test("Reset alerts brings it back, and the player's own copy stands", () => {
  const list = withAuctionSoldAlert([], undefined, copySeed)
  assert.equal(list.length, 1)
  assert.equal(withAuctionSoldAlert(list, undefined, copySeed), list)
})

test('the banner says what sold, how many and for how much', () => {
  const groups = new RegExp(AUCTION_SOLD_REGEX, 'i').exec(LINE)?.groups
  assert.deepEqual({ ...groups }, { item: 'Spell: Aegis of Ro', count: '18', price: '1,350', net: '1,282' })
  const [def] = withAuctionSoldAlert([], undefined, copySeed)
  assert.equal(applyCaptures(def.bannerText ?? '', { ...groups }), 'Sold 18 Spell: Aegis of Ro for 1,350p (1,282p to you)')
})

test('a player quoting the line, a pickup and a purchase raise nothing', () => {
  const re = new RegExp(AUCTION_SOLD_REGEX, 'i')
  for (const line of [
    "[Sat Dec 12 13:48:24 2026] Soandso tells General:1, 'Your Auction House listing of Malo x1 sold for 100 platinum. After commission, 95 platinum has been sent to your parcels.'",
    '[Sat Dec 12 16:20:00 2026] Klok Koglin hands you the Money (1282p) that was sent from Auction House.',
    '[Thu Dec 10 17:54:27 2026] You successfully purchased 4 Spell: Manastorm(s) from Soandso. The item has been sent to your parcels.'
  ]) assert.equal(re.test(line), false, line)
})
