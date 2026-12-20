// lib/lootedByYou.tsx — WHERE YOU GOT IT: "You looted it: Karnor's Castle · Chest (6 times, last Dec 11)", for every item
// hover (owner, 2026-12-12: *"any item we loot that shows up on any screen needs to tell us where we got it"*).
//
// ONE LOOKUP, ONE LINE. The rows are the `loot` module's, which the app already keeps for this character across its
// archived logs, so nothing re-reads a log and the wiki need not know the item. `lootOf` indexes that history by item
// once per snapshot, on the first hover that asks; the words are `shared/droppedBy.ts`'s. Mount `LootedByYou` inside an
// OPEN hover, never per row. The shared item card (`KnownItemTooltip`) has it; the gear hovers, which draw their own
// cards, mount the same component.
//
// WHERE IT DROPPED (owner, 2026-12-15: "how do we know if it's from the raid instance or the non-raid?"): each place
// carries its chip, Open world, Dungeon Crawl, Instance or Raid (tier on hover), from the row's own `place` and the
// crawl runs (shared/lootPlace.ts). A place split by it is two lines: the same corpse in a crawl and in the open world.

import { useMemo, type JSX } from 'react'
import { keepSameRows, lootedPlaceText, lootedPlaces, lootedWhereText } from '@shared/droppedBy'
import { CRAWL_KILLS_MODULE, asCrawlKillsSnap } from '@shared/crawlKills'
import { crawlStays, placeTitle, type DropPlace } from '@shared/lootPlace'
import { perObject } from '@shared/gapMemo'
import type { LootEvent } from '@shared/types'
import { useLootHistory } from '../features/loot/useLootHistory'
import { formatDate } from './formatDate'
import { CARD_LABEL, CARD_TEXT } from './hoverCards'
import { itemCountKey } from './itemName'
import { PlaceChips } from './PlaceChips'
import { kept, type Kept } from './kept'
import { useModule } from './useModule'

const NONE: readonly LootEvent[] = []

let lastIndex: ReadonlyMap<string, LootEvent[]> = new Map()

const byItem = perObject((history: readonly LootEvent[]): ReadonlyMap<string, LootEvent[]> => {
  const out = new Map<string, LootEvent[]>()
  for (const e of history) {
    const key = itemCountKey(e.item)
    const rows = out.get(key)
    if (rows === undefined) out.set(key, [e])
    else rows.push(e)
  }
  lastIndex = keepSameRows(out, lastIndex)
  return lastIndex
})

/** This character's loot rows for an item, every `+N` of it, oldest first: the same array until one more is looted, so an
 *  open item page works nothing out again for every other thing picked up. */
export function lootOf(history: readonly LootEvent[], item: string): readonly LootEvent[] {
  return byItem(history).get(itemCountKey(item)) ?? NONE
}

const dayText = (ts: number): string => formatDate(ts, { month: 'short', day: 'numeric' })

/** How many places the line names before "and N more". */
const SHOWN = 3

/**
 * HAS THIS CHARACTER LOOTED IT, from a corpse or in a zone the rows name (`lootedPlaces`' own rule, the hover's "You looted
 * it")? For the Best in slot "?" (owner, 2026-12-16: Bracer of the Witless showed "?" though he had looted it): the
 * player's own loot says where to get an item when no data source does.
 */
export function useLootedItem(): (item: string) => boolean {
  const history = useLootHistory()
  return useMemo(() => (item: string) => lootedPlaces(lootOf(history, item)).length > 0, [history])
}

/** Where this character looted the item most often, `Karnor's Castle · Enraged Pawbuster`; undefined when never. */
export function useLootedWhere(item: string): string | undefined {
  return lootedWhereText(lootedPlaces(lootOf(useLootHistory(), item)))
}

/** The starts of the completed Dungeon Crawls, for a loot row's `stay` (shared/lootPlace.ts). */
export function useCrawlStays(): ReadonlySet<number> {
  const raw = useModule<unknown>(CRAWL_KILLS_MODULE)
  // One set per snapshot, kept across mounts: the place lookups fold the loot history per set (mobPlaces.tsx `seenFor`),
  // so a fresh set per mount re-folded it on every Best in slot card mount (about 20 ms a visit, 2026-12-16).
  return kept(CRAWL_STAYS, [raw], () => crawlStays(asCrawlKillsSnap(raw)))
}

const CRAWL_STAYS: Kept<ReadonlySet<number>> = { last: null }

/** One "You looted it" line: its words and, when the rows said, where it dropped. */
export interface LootedLine {
  text: string
  place?: DropPlace
  title?: string
}

/** Where this character looted the item, most often first; empty when the log never shows it looted. */
export function useLootedPlaces(item: string): LootedLine[] {
  const places = lootedPlaces(lootOf(useLootHistory(), item), useCrawlStays())
  const rest = places.length - SHOWN
  return [
    ...places.slice(0, SHOWN).map((p) => ({ text: lootedPlaceText(p, dayText), ...(p.place === undefined ? {} : { place: p.place, title: placeTitle(p.place, p.tiers) }) })),
    ...(rest > 0 ? [{ text: `and ${String(rest)} more` }] : [])
  ]
}

function LineChip({ line }: { line: LootedLine }): JSX.Element | null {
  if (line.place === undefined) return null
  return <PlaceChips places={[line.place]} titles={line.title === undefined ? {} : { [line.place]: line.title }} />
}

/** The line itself; nothing when you never looted the item. `fontSize` is the card's own. */
export function LootedByYou({ item, fontSize = 11 }: { item: string; fontSize?: number }): JSX.Element | null {
  const places = useLootedPlaces(item)
  if (places.length === 0) return null
  return (
    <div data-testid="looted-by-you" style={{ fontSize, lineHeight: 1.4, marginTop: 4, color: CARD_TEXT }}>
      <span style={{ color: CARD_LABEL }}>You looted it: </span>
      {places.length === 1 ? (
        <>
          {places[0].text}
          <LineChip line={places[0]} />
        </>
      ) : (
        places.map((p) => (
          <div key={`${p.text}|${p.place ?? ''}`}>
            {p.text}
            <LineChip line={p} />
          </div>
        ))
      )}
    </div>
  )
}
