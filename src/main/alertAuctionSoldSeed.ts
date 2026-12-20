// alertAuctionSoldSeed.ts - "something sold" (owner, 2026-12-16, the Auction House tab): an ordinary seeded alert on the
// line the game prints the moment one of your listings sells while you are logged in, so its sound, banner, voice and
// history are the Alerts tab's. OFF as shipped: the player turns it on there. A sale made while you were away prints
// nothing until its money is picked up, and then names no item, so it raises none. Seeded once, in its own file, for
// alertRespawnSeed.ts's reasons.

import { DEFAULT_ALERT_PACK_ID, DEFAULT_ALERT_SOUNDS } from './data/defaultPacks'
import { seedAlertsWith } from './alertSeeds'
import type { CachedStore } from './storeCache'
import type { StoreShape } from './storeShape'
import type { AlertDef } from '../shared/types'

export const AUCTION_SOLD_ALERT_ID = 'auction-sold'

/** The sale line, held to its own line so a player quoting one in chat raises nothing. The engine reads the same line into the ledger (auction_house.rs). */
export const AUCTION_SOLD_REGEX =
  '^\\[[^\\]]+\\] Your Auction House listing of (?<item>.+) x(?<count>[\\d,]+) sold for (?<price>[\\d,]+) platinum\\. After commission, (?<net>[\\d,]+) platinum has been sent'

const AUCTION_SOLD_ALERT: AlertDef = {
  id: AUCTION_SOLD_ALERT_ID,
  name: 'Something sold at the Auction House',
  enabled: false,
  trigger: { type: 'raw', regex: AUCTION_SOLD_REGEX },
  sound: { packId: DEFAULT_ALERT_PACK_ID, soundId: DEFAULT_ALERT_SOUNDS.buffFade },
  volume: 0.35,
  bannerText: 'Sold {count} {item} for {price}p ({net}p to you)',
  bannerColor: 'green',
  // Two listings can sell in the same second, and each is news.
  cooldownMs: 0,
  note: 'Seeded default, off - fires when one of your Auction House listings sells while you are logged in.'
}

/** The list with the alert added, when the list has none (Reset alerts too). `seed` as in alertRespawnSeed.ts. */
export function withAuctionSoldAlert(alerts: AlertDef[], storedPrefs: unknown, seed: typeof seedAlertsWith = seedAlertsWith): AlertDef[] {
  return alerts.some((a) => a.id === AUCTION_SOLD_ALERT_ID) ? alerts : [...alerts, ...seed([AUCTION_SOLD_ALERT], storedPrefs)]
}

/** The stored list with the alert added the first time only; a player who deletes it keeps it deleted. */
export function seedAuctionSoldAlertOnce(alerts: AlertDef[], store: Pick<CachedStore<StoreShape>, 'get' | 'set'>, seed: typeof seedAlertsWith = seedAlertsWith): AlertDef[] {
  if (store.get('alertAuctionSoldSeed') === true) return alerts
  const next = withAuctionSoldAlert(alerts, store.get('soundPacks'), seed)
  if (next !== alerts) store.set('alerts', next)
  store.set('alertAuctionSoldSeed', true)
  return next
}
