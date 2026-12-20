// lib/useMeasuredRows.ts: only the rows in view, for a table whose rows are as tall as their words make
// them (lib/useWindowedRows.ts needs one height for every row). A drawn row is measured; one never drawn
// stands at the caller's guess until it is, and the browser's own scroll anchoring keeps the row being
// read in place when a guess above it is put right.
//
// Usage:
//   const win = useMeasuredRows({ rows, keyOf, guess, scrollRef, bodyRef })
//   <tbody><pad height={win.topPad} /></tbody>
//   <tbody ref={bodyRef}>{rows.slice(win.start, win.end).map(...)}</tbody>   // these rows and nothing else
//   <tbody><pad height={win.bottomPad} /></tbody>
//
// THE COLUMNS ARE THE CALLER'S: a table that sizes them from its drawn cells would move them as rows come
// and go, so it fits them to every row instead (lib/columnFit.ts, as the Pet Den's storage table does).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { rowOffsets, rowRange, type RowRange } from './rowOffsets'
import { useWindowedRows } from './useWindowedRows'

/** The scroll moves the window in steps of this many pixels, so a notch inside one draws nothing. */
const STEP = 24
/** Steps drawn above and below the view, so a scroll finds its rows already there. */
const OVERSCAN = 12
/** A height within this of the last one is the same height (layout answers in fractions of a pixel). */
const SAME_PX = 0.5

export interface MeasuredRows extends RowRange {
  /** Height (px) of the spacer before the drawn rows. */
  topPad: number
  /** Height (px) of the spacer after them. */
  bottomPad: number
}

/** `held` with the heights just measured, or the same map when none of them moved. */
export function withMeasured(held: ReadonlyMap<string, number>, measured: readonly (readonly [string, number])[]): ReadonlyMap<string, number> {
  const moved = measured.filter(([k, h]) => Math.abs((held.get(k) ?? -1) - h) > SAME_PX)
  return moved.length === 0 ? held : new Map([...held, ...moved])
}

const NONE: ReadonlyMap<string, number> = new Map()

export function useMeasuredRows<R>({ rows, keyOf, guess, scrollRef, bodyRef }: {
  rows: readonly R[]
  /** a row's own key; stable, so the memo below holds */
  keyOf: (r: R) => string
  /** how tall a row not drawn yet is likely to be (px); stable too */
  guess: (r: R) => number
  scrollRef: RefObject<HTMLElement | null>
  /** the element that holds the drawn rows and nothing else */
  bodyRef: RefObject<HTMLElement | null>
}): MeasuredRows {
  const [heights, setHeights] = useState(NONE)
  const offsets = useMemo(() => rowOffsets(rows.map((r) => heights.get(keyOf(r)) ?? guess(r))), [rows, heights, keyOf, guess])
  const total = offsets[offsets.length - 1] ?? 0
  const steps = useWindowedRows({ count: Math.ceil(total / STEP), rowHeight: STEP, scrollRef, overscan: OVERSCAN })
  const { start, end } = rowRange(offsets, steps.start * STEP, steps.end * STEP)

  const measure = useCallback(() => {
    const drawn = [...(bodyRef.current?.children ?? [])]
    // The drawn rows are rows.slice(start, end), in order; a hidden table answers 0 and is left alone.
    const measured = drawn.flatMap((el, i): [string, number][] => {
      const h = el.getBoundingClientRect().height
      const r = rows[start + i]
      return h > 0 && r !== undefined ? [[keyOf(r), h]] : []
    })
    setHeights((held) => withMeasured(held, measured))
  }, [bodyRef, rows, start, keyOf])

  useLayoutEffect(measure, [measure, end])
  // A narrower window wraps the words again. The observer calls the measure of the rows drawn NOW, set at
  // each commit: one made with an older `measure` could report in the frame a scroll redrew the rows,
  // before the effect that replaces it runs, and file the new rows' heights under the old rows' keys.
  const latest = useRef(measure)
  useLayoutEffect(() => {
    latest.current = measure
  }, [measure])
  useEffect(() => {
    const body = bodyRef.current
    if (body === null) return
    const ro = new ResizeObserver(() => latest.current())
    ro.observe(body)
    return () => ro.disconnect()
    // `measure` re-binds it as before, so a body node the table replaced is observed too.
  }, [bodyRef, measure])

  return { start, end, topPad: offsets[start] ?? 0, bottomPad: Math.max(0, total - (offsets[end] ?? 0)) }
}
