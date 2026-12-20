// BazaarItemCells — an item as the Auction House tab draws it: its icon (the Gear tab's way), its name (the
// in-game window on hover), and a price that says when it is an estimate. In a list a click on the name
// opens the item's prices on the tab (`PickName`); on those prices it opens its Loot page (`ItemName`),
// as everywhere else an item is named.

import { type JSX } from 'react'
import { Box } from '@mui/material'
import { formatPlat, type BazaarItem } from '@shared/bazaar'
import { EQ_ITEM_COLORS, itemIconUrl } from '../../lib/ItemWindow'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { DonorName } from '../planner/PlannerChips'

export const nameOf = (i: BazaarItem): string => (i.combined !== undefined ? i.item : `${i.item}${i.tier > 0 ? ` +${i.tier}` : ''}`)

/** The item's icon, the Gear tab's way: hidden when the image fails or the page names none. */
export function ItemIcon({ iconId }: { iconId: number | undefined }): JSX.Element {
  if (iconId === undefined) return <Box sx={{ width: 22, flexShrink: 0 }} />
  return (
    <Box
      component="img"
      src={itemIconUrl(iconId)}
      alt=""
      onError={(e: React.SyntheticEvent<HTMLImageElement>) => {
        e.currentTarget.style.display = 'none'
      }}
      sx={{ width: 22, height: 22, imageRendering: 'pixelated', flexShrink: 0 }}
    />
  )
}

/** A price, with ≈ when a combined row is read at a tier nobody priced: the rate's estimate, not a listing. */
export function priceOf(item: BazaarItem, pp: number | null): string {
  const guessed = item.combined !== undefined && !item.combined.atSeen && pp !== null
  return `${guessed ? '≈' : ''}${formatPlat(pp)}`
}

/** The item's name: its in-game window on hover, its page on the Loot tab on click. */
export function ItemName({ item, bold, onOpenLoot }: { item: BazaarItem; bold?: boolean; onOpenLoot: (item: string) => void }): JSX.Element {
  return (
    <KnownItemTooltip name={item.item} clickThrough>
      {/* Shrinks with a dotted end in the list's Item column; the card and the title hold the whole name. */}
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        <DonorName name={nameOf(item)} bold={bold} onOpen={() => onOpenLoot(item.item)} />
      </span>
    </KnownItemTooltip>
  )
}

/** The item's name in a list: its in-game window on hover, its prices on this tab on click. */
export function PickName({ item, tier, onPick }: { item: string; tier: number; onPick: (item: string, tier: number) => void }): JSX.Element {
  return (
    <KnownItemTooltip name={item} clickThrough>
      {/* A name too long for its room is cut before its +N, never over it: +1 and +4 are two prices. */}
      <span style={{ minWidth: 0, display: 'inline-flex', maxWidth: '100%', whiteSpace: 'nowrap' }}>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          <DonorName name={item} onOpen={() => onPick(item, tier)} />
        </span>
        {tier > 0 && <Box component="span" sx={{ flexShrink: 0, color: EQ_ITEM_COLORS.name }}>{`\u00a0+${String(tier)}`}</Box>}
      </span>
    </KnownItemTooltip>
  )
}
