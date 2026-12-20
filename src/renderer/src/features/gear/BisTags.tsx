// gear/BisTags.tsx: THE SMALL CHIPS UNDER A SHEET CARD'S ITEM (worn, Lore, owned, "$", Legends revamp, one-hander ...),
// and the item's place chip (Raid / Dungeon Crawl loot, lib/mobPlaces.tsx), shared by the Gear tab's sheet (BisCells.tsx)
// and the Pet Den's (pets/PetsBis.tsx, through BisParts.tsx). Each sheet picks its own tags; the look and the shared ones live here. Moved out of BisParts.tsx on 2026-12-14 when the "$"
// came (that file stands at the 440 code-line ceiling).

import type { JSX } from 'react'
import { Chip, Stack } from '@mui/material'
import { actionSentence, type OwnedNote } from '@shared/owned'
import { PLAYER_MARKET_MARK, playerMarketTitle, rowPlayerMarket } from '@shared/itemTrade'
import type { GearRow } from '@shared/planner/gear'
import { sourceUnknown, type SourceFields } from '@shared/planner/sourceText'
import { ItemPlaceChip, useItemPlaceOf, type PlacedItem } from '../../lib/mobPlaces'
import { useQuietHandlers } from '../../lib/quietHover'

export interface CardTag {
  label: string
  color: 'warning' | 'success' | 'info' | 'error' | 'default'
  title?: string
  /** for the specs */
  testId?: string
}

/** The owned tag: "owned", or its place's own words ("in collection") with the take-out sentence (shared/owned.ts). */
export function ownedTag(note: OwnedNote | null, where?: string): CardTag {
  return note === null ? { label: 'owned', color: 'success', ...(where ? { title: where } : {}) } : { label: note.source.toLowerCase(), color: 'success', title: `${actionSentence(note)}. ${note.why}` }
}

/**
 * THE "$" (owner, 2026-12-14: *"can we add a dollar sign to indicate the item is purchaseable from bazaar or other
 * players and dropable?"*): tradeable (Attunable counts) and a mob drops it, by shared/itemTrade.ts. A chip on the card,
 * the same mark after the name on a Next best row (`NextBestRow`'s `badge`); null when the item does not qualify.
 */
export function tradeTag(row: Pick<GearRow, 'flags' | 'dropMobs'>): CardTag | null {
  const m = rowPlayerMarket(row)
  return m === null ? null : { label: PLAYER_MARKET_MARK, color: 'default', title: playerMarketTitle(m), testId: 'bis-tradeable' }
}

/** THE "?" mark and its hover: nothing the app knows says where to get the item. */
export const SOURCE_UNKNOWN_MARK = '?'
export const SOURCE_UNKNOWN_TITLE = 'Where to get it is not known: no mob, quest, recipe, merchant or forage spot the data knows gives it'

/** Has this character looted the item, by name (lib/lootedByYou.tsx `useLootedItem`). */
export type LootedItem = (item: string) => boolean

/**
 * THE "?" (owner, 2026-12-15: *"if we do not know where to get an item, put a ?"*): no source at all, the test that
 * makes the hover say "Source not stated" (`planner/sourceText.sourceUnknown`). Its own tag beside the "$", which
 * keeps its meaning (tradeable): an item can carry both. Null when some source is known, and when the player's own loot
 * says where it drops (owner, 2026-12-16: Bracer of the Witless, looted, showed "?"): `looted`.
 */
export function unknownSourceTag(row: SourceFields & Pick<GearRow, 'name'>, looted: LootedItem): CardTag | null {
  return sourceUnknown(row, looted(row.name)) ? { label: SOURCE_UNKNOWN_MARK, color: 'default', title: SOURCE_UNKNOWN_TITLE, testId: 'bis-source-unknown' } : null
}

/** "replaced by X": a held item a newer one replaced (`GearRow.replacedBy`; the sheets leave an unheld one out). */
export function replacedTag(row: Pick<GearRow, 'replacedBy'>): CardTag | null {
  const by = row.replacedBy ?? []
  return by.length === 0 ? null : { label: `replaced by ${by.join(', ')}`, color: 'warning', title: `The wiki says ${by.join(' or ')} replaced this item; it shows here only because you hold it.`, testId: 'bis-replaced' }
}

/** A card's marks: the "$", the "?" and "replaced by X", each when it applies, in that order. */
export function marksOf(row: GearRow, looted: LootedItem): CardTag[] {
  return [tradeTag(row), unknownSourceTag(row, looted), replacedTag(row)].filter((t): t is CardTag => t !== null)
}

/** The marks said after a Next best name: the "$" and the "?", in that order; empty when neither applies. */
export function nameBadges(row: GearRow, looted: LootedItem): CardTag[] {
  return [tradeTag(row), unknownSourceTag(row, looted)].filter((t): t is CardTag => t !== null)
}

/**
 * The tags in a wrapping row. A tag with a hover of its own keeps the card's compare shut while the pointer is on it
 * (lib/quietHover.tsx). `item`: the item (its name and droppers), for its place chip (Raid or Dungeon Crawl loot,
 * lib/mobPlaces.tsx `ItemPlaceChip`; owner, 2026-12-15), drawn after the first `placeAt` tags (after them all by default).
 */
export function CardTags({ tags, item, placeAt = tags.length }: { tags: readonly CardTag[]; item: PlacedItem; placeAt?: number }): JSX.Element | null {
  const quiet = useQuietHandlers()
  const place = useItemPlaceOf()(item)
  if (tags.length === 0 && place === null) return null
  const chip = (t: CardTag): JSX.Element => (
    <Chip key={t.label} size="small" variant="outlined" color={t.color} label={t.label} title={t.title} data-testid={t.testId} {...(t.title === undefined ? {} : quiet)} sx={{ height: 18, fontSize: 11 }} />
  )
  return (
    <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', alignItems: 'center' }} useFlexGap>
      {tags.slice(0, placeAt).map(chip)}
      <ItemPlaceChip at={place} gap={0} />
      {tags.slice(placeAt).map(chip)}
    </Stack>
  )
}
