// lib/rowOffsets.ts: where each row of a list of rows of different heights starts, and which row a
// pixel falls in. The arithmetic under the lists that draw only the rows in view (the Achievements
// list, achievements/listWindow.ts; any table, lib/useMeasuredRows.ts).

/** Each row's top edge, and one more: the end of the list. */
export function rowOffsets(heights: readonly number[]): number[] {
  const offsets = new Array<number>(heights.length + 1)
  let at = 0
  for (let i = 0; i < heights.length; i++) {
    offsets[i] = at
    at += Math.max(0, heights[i])
  }
  offsets[heights.length] = at
  return offsets
}

/** The last row whose top edge is at or above `px`: the row `px` falls in. 0 before the list. */
export function rowAt(offsets: readonly number[], px: number): number {
  let lo = 0
  let hi = Math.max(0, offsets.length - 2)
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (offsets[mid] <= px) lo = mid
    else hi = mid - 1
  }
  return lo
}

export interface RowRange {
  /** First row to render (inclusive). */
  start: number
  /** One past the last row to render (exclusive). */
  end: number
}

/** The rows that overlap the pixel range [from, to). Empty only for an empty list. */
export function rowRange(offsets: readonly number[], from: number, to: number): RowRange {
  const n = offsets.length - 1
  if (n <= 0) return { start: 0, end: 0 }
  const start = rowAt(offsets, from)
  return { start, end: Math.max(start, Math.min(n, rowAt(offsets, Math.max(from, to - 1)) + 1)) }
}
