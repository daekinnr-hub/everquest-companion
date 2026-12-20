// alertSpellOfferSeed.ts - the "someone offers a spell you want" alert (owner, 2026-12-16, on PR #35): an ordinary seeded
// alert on the 'spellOffer' app signal, so its sound, banner, colour and history are the Alerts tab's. OFF as shipped (owner,
// same day: "by default alerts off and only event log"); the Spells to share tab has the same switch, and which spells count
// (classes, levels, not already had). Seeded once, in its own file, for alertRespawnSeed.ts's reasons.

import { DEFAULT_ALERT_PACK_ID, DEFAULT_ALERT_SOUNDS } from './data/defaultPacks'
import { seedAlertsWith } from './alertSeeds'
import type { CachedStore } from './storeCache'
import type { StoreShape } from './storeShape'
import { SPELL_OFFER_ALERT_ID, SPELL_OFFER_BANNER } from '../shared/spellOffers'
import type { AlertDef } from '../shared/types'

const SPELL_OFFER_ALERT: AlertDef = {
  id: SPELL_OFFER_ALERT_ID,
  name: 'Spell scroll offered in chat',
  enabled: false,
  trigger: { type: 'app', signal: 'spellOffer' },
  sound: { packId: DEFAULT_ALERT_PACK_ID, soundId: DEFAULT_ALERT_SOUNDS.buffFade },
  volume: 0.35,
  bannerText: SPELL_OFFER_BANNER,
  bannerColor: 'blue',
  // Two players can offer in the same second; the watcher drops a repeated offer and caps one player's alerts.
  cooldownMs: 0,
  note: 'Seeded default, off - fires when another player offers a spell you want, on any channel. Which spells count is set on Spells > Spells to share.'
}

/** The list with the alert added, when the list has none (Reset alerts too). `seed` as in alertRespawnSeed.ts. */
export function withSpellOfferAlert(alerts: AlertDef[], storedPrefs: unknown, seed: typeof seedAlertsWith = seedAlertsWith): AlertDef[] {
  return alerts.some((a) => a.id === SPELL_OFFER_ALERT_ID) ? alerts : [...alerts, ...seed([SPELL_OFFER_ALERT], storedPrefs)]
}

/** The stored list with the alert added the first time only; a player who deletes it keeps it deleted. */
export function seedSpellOfferAlertOnce(alerts: AlertDef[], store: Pick<CachedStore<StoreShape>, 'get' | 'set'>, seed: typeof seedAlertsWith = seedAlertsWith): AlertDef[] {
  if (store.get('alertSpellOfferSeed') === true) return alerts
  const next = withSpellOfferAlert(alerts, store.get('soundPacks'), seed)
  if (next !== alerts) store.set('alerts', next)
  store.set('alertSpellOfferSeed', true)
  return next
}
