// ItemIcon — an item's wiki icon the Gear tab's way, for list rows: a fixed box (22 px unless the
// row asks for another size) so rows with and without one line up, hidden when the page names none
// or the image fails. Asks for the id by item NAME through `itemMarks.ts`, which batches every row of
// a paint into one call, so only the rows a windowed table has mounted are ever looked up (owner,
// 2026-10-10). Every list that names an item draws one (owner, 2026-12-15: "find all pages we are
// not showing item icons and fix it"; requirements/item-icons-pack.md): ~16 to 18 px in dense
// lists, 22 px in cards and the usual rows.

import { type JSX } from 'react'
import { Box } from '@mui/material'
import { useItemMarks } from './itemMarks'
import { ITEM_ICON_PX, itemIconSx, itemIconUrl } from './itemIconBox'

export { ITEM_ICON_PX, ITEM_ICON_DENSE_PX } from './itemIconBox'

export function ItemIcon({
  name,
  size = ITEM_ICON_PX,
  inline = false,
  hold = true,
  sx
}: {
  name: string
  /** the square's side in px (default 22; ITEM_ICON_DENSE_PX in a dense list) */
  size?: number
  /** on a line of text or in a baseline-aligned row: centred on the line, not sat on its baseline */
  inline?: boolean
  /** no icon: hold the box empty so a column of names lines up (default), or draw nothing (a name in a
   *  comma list, where an empty gap reads as a stray space) */
  hold?: boolean
  /** a few plain style keys on top (a margin, `alignSelf`) */
  sx?: Readonly<Record<string, string | number>>
}): JSX.Element | null {
  const iconId = useItemMarks(name)?.iconId
  const box = itemIconSx(size, inline)
  // No icon: the same width held empty, so the names still line up (a row's own height stands).
  if (iconId === undefined) {
    if (!hold) return null
    return inline ? <Box component="span" sx={{ ...box, ...sx }} /> : <Box sx={{ width: size, flexShrink: 0, ...sx }} />
  }
  return (
    <Box
      component="img"
      src={itemIconUrl(iconId)}
      alt=""
      onError={(e: React.SyntheticEvent<HTMLImageElement>) => {
        e.currentTarget.style.display = 'none'
      }}
      sx={{ ...box, imageRendering: 'pixelated', ...sx }}
    />
  )
}
