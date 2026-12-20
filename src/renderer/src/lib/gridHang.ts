// lib/gridHang.ts: how far the open card of an aligned card grid hangs below its row, and which cards it pushes.
// Pure; lib/AlignedGrid.tsx measures and draws.
//
// THE OWNER'S ASKS (2026-12-12/13, Gear > Best in slot):
//  - a plain grid stretched every card in the open card's row as tall as it ("Each recommended item should sort
//    automatically to the next row if needed, some sort of stretch panel grid or something");
//  - a packed (masonry) grid fixed that but staggered the card tops across columns ("ewwww ugly", "no longer
//    aligned").
// SO: with nothing open the cards stand in aligned rows, each row as tall as its tallest card (CSS grid). An open
// card grows by what its rows of Next best need past its row's height, and only the cards under it in its own
// column move down by that much; no other card moves or stretches. Closing it gives the aligned grid back.

export interface HeldHang {
  /** px the open card reaches below its row's bottom (0 when its row is already tall enough) */
  hang: number
  /** indices of the cards under it in its column: each moves down by `hang` */
  below: number[]
}

/**
 * `natural[i]`: card i's own height, not stretched (the open card's with its Next best rows); `held`: the open card's
 * index; `extra`: px its open part adds; `cols`: the grid's column count (cards fill it row by row, in order).
 */
export function heldHang(natural: readonly number[], held: number, extra: number, cols: number): HeldHang {
  const n = Math.max(1, cols)
  if (held < 0 || held >= natural.length) return { hang: 0, below: [] }
  const start = held - (held % n)
  const shut = natural[held] - Math.max(0, extra)
  let row = shut
  for (let j = start; j < Math.min(start + n, natural.length); j++) if (j !== held) row = Math.max(row, natural[j])
  const hang = Math.max(0, natural[held] - row)
  const below: number[] = []
  if (hang > 0) for (let j = held + n; j < natural.length; j += n) below.push(j)
  return { hang, below }
}

/** The column count of a grid whose computed `grid-template-columns` is `template` ("222px 222px 222px"). */
export function trackCount(template: string): number {
  const t = template.trim()
  if (t === '' || t === 'none') return 1
  return Math.max(1, t.split(/\s+/).length)
}
