// alertQuestItemSeed.ts - the quest item warning (plan D31, owner 2026-12-02: "some sort of loot
// warning (drops, pickup, vendor offered to buy) so the user doesn't accidently sell somethihng they
// need"; "(fro tracked quests only)"): three ordinary seeded alerts on the 'questItemKeep',
// 'questItemOffer' and 'questItemLost' app signals, so each has its own on/off, sound, banner and
// history in the Alerts tab. All three on, each a line in the Event log and the Quests overlay's
// Status section (the loot note orange, the merchant's offer red, the loss after the fact red; owner
// 2026-12-06: "Lets make it default to orange", "sold to red is fine"; `recolorQuestItemAlertsOnce`
// moves an install still on the old defaults, green and orange).
//
// SILENT BY DEFAULT (owner, 2026-12-02: "noises? we play audible alerts??? this better be opt in").
// Each is seeded at volume 0: the message shows, nothing plays, and the player turns a sound on per
// alert with its volume slider, the way every alert's sound is set. An install that already has them
// from the first build (sounds on) is silenced once (`silenceQuestItemAlertsOnce`) unless the player
// set a volume of their own. Seeded once, in its own file, for alertBazaarSeed.ts's reasons. The
// decision and the words: shared/quests/questLootWarn.ts.

import { DEFAULT_ALERT_PACK_ID, DEFAULT_ALERT_SOUNDS } from './data/defaultPacks'
import { seedAlertsWith } from './alertSeeds'
import type { CachedStore } from './storeCache'
import type { StoreShape } from './storeShape'
import { QUEST_ITEM_KEEP_BANNER, QUEST_ITEM_LOST_BANNER, QUEST_ITEM_OFFER_BANNER } from '../shared/quests/questLootWarn'
import type { AlertDef } from '../shared/types'

export const QUEST_ITEM_ALERT_IDS = ['quest-item-keep', 'quest-item-offer', 'quest-item-lost'] as const

// The epic keep list (2026-12-04) fires these same three; its switch and list are on the Quests Plan
// page. A note already stored keeps its old words (a seed writes once).
const NOTE = 'Seeded default - items the Quests tab plan still needs, and epic items (the epic keep list: Quests > Plan, where it is turned off or trimmed). A line in the Event log; no sound until you raise its volume.'

const QUEST_ITEM_ALERTS: AlertDef[] = [
  {
    id: 'quest-item-keep',
    name: 'Quest item looted (keep it)',
    enabled: true,
    trigger: { type: 'app', signal: 'questItemKeep' },
    sound: { packId: DEFAULT_ALERT_PACK_ID, soundId: DEFAULT_ALERT_SOUNDS.buffFade },
    volume: 0,
    bannerText: QUEST_ITEM_KEEP_BANNER,
    bannerColor: 'orange',
    // Two needed items in one corpse are two notes.
    cooldownMs: 0,
    note: `${NOTE} Fires when you loot one the plan is still short of.`
  },
  {
    id: 'quest-item-offer',
    name: 'Quest item offered to a merchant',
    enabled: true,
    trigger: { type: 'app', signal: 'questItemOffer' },
    sound: { packId: DEFAULT_ALERT_PACK_ID, soundId: DEFAULT_ALERT_SOUNDS.charmBreak },
    volume: 0,
    bannerText: QUEST_ITEM_OFFER_BANNER,
    bannerColor: 'red',
    cooldownMs: 0,
    note: `${NOTE} Fires when a merchant names a price for one, before you sell it.`
  },
  {
    id: 'quest-item-lost',
    name: 'Quest item sold or destroyed',
    enabled: true,
    trigger: { type: 'app', signal: 'questItemLost' },
    sound: { packId: DEFAULT_ALERT_PACK_ID, soundId: DEFAULT_ALERT_SOUNDS.buffWearsOff },
    volume: 0,
    bannerText: QUEST_ITEM_LOST_BANNER,
    bannerColor: 'red',
    cooldownMs: 0,
    note: `${NOTE} Fires after you sell or destroy one you still need.`
  }
]

/** The list with the quest item alerts added, each one the list lacks. `seed` as in alertRespawnSeed.ts. */
export function withQuestItemAlerts(alerts: AlertDef[], storedPrefs: unknown, seed: typeof seedAlertsWith = seedAlertsWith): AlertDef[] {
  const missing = QUEST_ITEM_ALERTS.filter((d) => !alerts.some((a) => a.id === d.id))
  return missing.length === 0 ? alerts : [...alerts, ...seed(missing, storedPrefs)]
}

/** The stored list with the quest item alerts added the first time only. */
export function seedQuestItemAlertsOnce(
  alerts: AlertDef[],
  store: Pick<CachedStore<StoreShape>, 'get' | 'set'>,
  seed: typeof seedAlertsWith = seedAlertsWith
): AlertDef[] {
  if (store.get('alertQuestItemSeed') === true) return alerts
  const next = withQuestItemAlerts(alerts, store.get('soundPacks'), seed)
  if (next !== alerts) store.set('alerts', next)
  store.set('alertQuestItemSeed', true)
  return next
}

/**
 * The volume the FIRST build seeded each alert with (sounds on), and what an untouched def reads as:
 * the loot note 0.35; the offer and the loss no key, which plays at full. The Alerts dialog writes the
 * slider's value on every save, so a full-volume offer or loss saved through it (1) cannot be told
 * from the seed and is silenced too; any other volume is the player's own and stands.
 */
const FIRST_SEED_VOLUMES: Record<string, readonly (number | undefined)[]> = {
  'quest-item-keep': [undefined, 0.35],
  'quest-item-offer': [undefined, 1],
  'quest-item-lost': [undefined, 1]
}

/** One alert of the first build made silent, or the same def when the player chose a sound of their own
 *  (a volume the seed never had, or a spoken alert). The first build's always-play on the offer goes. */
export function silencedQuestItemAlert(def: AlertDef): AlertDef {
  const seeded = FIRST_SEED_VOLUMES[def.id]
  if (seeded === undefined || def.audio === 'speech' || !seeded.includes(def.volume)) return def
  const next: AlertDef = { ...def, volume: 0 }
  if (def.id === 'quest-item-offer') delete next.alwaysPlay
  return next
}

/** The stored list with the first build's quest item alerts silenced, once per install. */
export function silenceQuestItemAlertsOnce(alerts: AlertDef[], store: Pick<CachedStore<StoreShape>, 'get' | 'set'>): AlertDef[] {
  if (store.get('alertQuestItemQuiet') === true) return alerts
  const next = alerts.map(silencedQuestItemAlert)
  const changed = next.some((d, i) => d !== alerts[i])
  if (changed) store.set('alerts', next)
  store.set('alertQuestItemQuiet', true)
  return changed ? next : alerts
}

/**
 * THE 2026-12-06 COLOURS (owner: "Lets make it default to orange" for the loot note, "sold to red is fine"
 * for the loss). The colour each alert was seeded with before, and the one it has now: a def still on its
 * old default moves; any other colour is the player's own choice and stands.
 */
const RECOLOR: Record<string, { from: string; to: AlertDef['bannerColor'] }> = {
  'quest-item-keep': { from: 'green', to: 'orange' },
  'quest-item-lost': { from: 'orange', to: 'red' }
}

/** One quest item alert moved to the new default colour, or the same def (a colour of the player's own). */
export function recoloredQuestItemAlert(def: AlertDef): AlertDef {
  const move = RECOLOR[def.id]
  return move !== undefined && def.bannerColor === move.from ? { ...def, bannerColor: move.to } : def
}

/** The stored list with the quest item alerts on their old default colours moved, once per install. */
export function recolorQuestItemAlertsOnce(alerts: AlertDef[], store: Pick<CachedStore<StoreShape>, 'get' | 'set'>): AlertDef[] {
  if (store.get('alertQuestItemRecolor') === true) return alerts
  const next = alerts.map(recoloredQuestItemAlert)
  const changed = next.some((d, i) => d !== alerts[i])
  if (changed) store.set('alerts', next)
  store.set('alertQuestItemRecolor', true)
  return changed ? next : alerts
}
