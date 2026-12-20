// moteScreen.ts — what the mote calculator's "Read screen" makes of one capture of the game's window (Malkil, relayed by
// the owner, 2026-12-16: "if the item is up it automatically lists all items it sees and the data for it"). Pure
// (tests/moteScreen.test.mts); main/ipc/moteScreen.ts takes the capture with the screenshot-to-wiki reader
// (shot/captureRead.ts) and hands the answer back to the window that asked. Nothing of it is kept for Wiki Gaps.

import { tierBar } from './itemDelevel'
import { isNotUpgradeable } from './itemNotUpgradeable'
import { ITEM_MERGE_MAX_TIER } from './itemStats'
import type { ItemShotReply } from './itemWindow'
import { isPotentialItem } from './currencyLedger'

/** One item window found. */
export interface MoteScreenItem {
  name: string
  tier: number
  /** the bar's points; absent when the window shows no bar or it could not be read */
  fraction?: number
  /** it takes no upgrade (a mote, an exaltation, a +11): listed, not offered */
  fixed?: true
}

export interface MoteScreenReply {
  items: MoteScreenItem[]
  /** mote and fragment rows read off an open Currencies window (handed to the Currencies section's own store); absent
   *  when it is not open */
  currencyRows?: number
  /** why nothing could be read at all */
  error?: string
}

/** What the reader saw of one window: the part used here. */
type WindowRead = Pick<ItemShotReply, 'read' | 'lines' | 'known'>

/** The name as the catalog spells it when only one name is within the reader's slips of it; a page's trailing `*`, which
 *  the game does not print, dropped. */
const nameOf = (w: WindowRead): string => (w.known?.length === 1 ? w.known[0].replace(/\*$/, '') : (w.read.name ?? 'Name not read'))

/** A mote, a fragment or a void fragment: its own window says what it upgrades. */
const UPGRADER = /^(?:Item|Max) Upgrade:/m

/** "This item cannot be upgraded": an exaltation's window. A +10 window said it too before +11 existed. */
const SAYS_NO = /\bcannot be upgraded\b/i

function itemOf(w: WindowRead): MoteScreenItem {
  const name = nameOf(w)
  const bar = tierBar(w.lines)
  const tier = w.read.tier ?? bar?.tier ?? 0
  const fixed = tier > ITEM_MERGE_MAX_TIER || isNotUpgradeable(name) || isPotentialItem(name) || UPGRADER.test(w.read.statsblock) || (tier < ITEM_MERGE_MAX_TIER && w.lines.some((l) => SAYS_NO.test(l)))
  return { name, tier, ...(bar?.tier === tier ? { fraction: bar.fraction } : {}), ...(fixed ? { fixed: true as const } : {}) }
}

/** The windows' items, in the order found; a second window of the same item at the same point is one row. */
export function moteScreenItems(windows: readonly WindowRead[]): MoteScreenItem[] {
  const seen = new Set<string>()
  return windows.map(itemOf).filter((i) => {
    const key = `${i.name}|${String(i.tier)}|${String(i.fraction)}`
    return !seen.has(key) && seen.add(key)
  })
}

/** `+6, 2 / 64`; a bar not read says so, since the player then types it. */
export function moteScreenLine(i: MoteScreenItem): string {
  if (i.fixed === true) return 'Takes no upgrade'
  if (i.tier === 0) return '+0'
  const size = 2 ** i.tier
  return `+${String(i.tier)}, ${i.fraction === undefined ? 'progress not read, you type it' : `${i.fraction.toLocaleString('en-US')} / ${size.toLocaleString('en-US')}`}`
}

/** The line over the list: what was found, or what to open. */
export function moteScreenSays(r: MoteScreenReply): string {
  if (r.error !== undefined) return r.error
  const counts = r.currencyRows === undefined ? '' : r.currencyRows > 0 ? 'Your counts are filled in from your Currencies window.' : 'No mote or fragment shows in your Currencies window: scroll to them and read again.'
  const found = r.items.length === 0 ? '' : `Found ${String(r.items.length)} ${r.items.length === 1 ? 'item' : 'items'}. Pick one.`
  if (counts !== '' || found !== '') return [counts, found].filter(Boolean).join(' ')
  return 'No item window found. Open the item in the game (or Storage > Currencies for your motes) and try again. Spells are not read yet.'
}
