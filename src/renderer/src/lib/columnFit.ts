// lib/columnFit.ts: HOW WIDE EACH COLUMN OF A TABLE OR LIST IS, from the words it draws (owner, 2026-12-12,
// after a visual review found tables squeezing columns until "ADD" read "ADI" and "Level" read "Leve":
// "just allow things to increase to maximums if they need to (set some max)").
//
// THE RULE, for every table and grid list that uses it:
//   1. A column is as wide as its widest content: its header (with the sort arrow) and its cells, each
//      measured as one line of text in the app's font (`lib/textWidth.ts`, a canvas; nothing is laid out),
//      plus what sits beside the text (an icon, a chip's border, buttons) and the cell's padding.
//   2. ...up to a maximum per column kind (`FIT_MAX_PX`: a name 280, a zone or mob 200, a number 120). Text
//      past the maximum wraps at spaces or ellipsises with a hover title, as the table already does.
//   3. It is never squeezed below that: the table states the sum as its `minWidth`, so a pane narrower than
//      the columns scrolls the TABLE sideways inside its own box, never the page.
//   4. A width the user dragged wins (owner, 2026-12-17: "allow users to adjust column widths if they want to"),
//      never under the header's floor and up to `USER_MAX_PX`, wider than any kind's fit max (`userBounds`).
// One column may be the FLEX column (usually the name): it states no width and takes what the others leave,
// never less than its own fit.
//
// The widths are worked out once per data change (the hooks memoise on the rows), never by reading the DOM.
// For a big table only the longest few texts of each column are measured (`SAMPLE`): a text's width tracks
// its length closely enough that the widest is among them, and the maximum caps the rest.
//
// PURE AND NODE-TESTABLE: the measure is handed in (`tests/columnFit.test.mts`). `useColumnFit.ts` is the
// React side (the app's font, the memo) and `FitColGroup.tsx` states the widths on a `<table>`.

/** What a column holds, and so how wide it may grow. */
export type FitKind = 'name' | 'place' | 'text' | 'number' | 'chip' | 'control'

/**
 * The widest each kind of column may grow, in px. A name (an item, a mob, an AA) is the longest thing a row
 * says; a zone or a mob's name in a side column less; a number never needs much. A control column (buttons)
 * and a chip column fit their content and rarely reach the cap.
 */
export const FIT_MAX_PX: Readonly<Record<FitKind, number>> = { name: 280, place: 200, text: 260, number: 120, chip: 220, control: 200 }

/** The narrowest any column is drawn, whatever it holds. */
export const FIT_MIN_PX = 32

/** One piece of a cell's line: a text at a size and weight, and px beside it (a chip's padding and border). */
export interface FitPiece {
  text: string
  /** px; the column's (or the table's) size unless said */
  size?: number
  /** CSS weight; 400 unless said */
  weight?: number
  /** px drawn beside this piece: a chip's padding, a gap */
  pad?: number
  /**
   * A tag that is never cut (owner, 2026-12-17, the Inventory's Used for: "things are cut off"): a column fitted to
   * its typical cell (`cover`) still holds every cell with a whole piece, up to its max.
   */
  whole?: boolean
}

/** What a cell draws on one line: one text, or pieces side by side (a name, then its chips). */
export type FitCell = string | readonly FitPiece[]

/** One column: its header words, its kind, and what each row's cell draws. */
export interface FitColumn<R> {
  id: string
  /** the header's words as drawn; '' for none */
  label: string
  kind: FitKind
  /** the cell's line for a row; a column with no text (only buttons) leaves it out and states `extra` */
  cell?: (row: R) => FitCell
  /** px every cell draws beside its text: an icon, a fixed control, the gaps between them */
  extra?: number
  /** the cell text's size in px, when not the table's */
  size?: number
  /** the cell text's weight, when not 400 */
  weight?: number
  /** the cell's horizontal padding, both sides together, when not the table's */
  pad?: number
  /** the header has a sort arrow beside its label */
  sortable?: boolean
  /** never narrower than this */
  min?: number
  /** never wider than this; the kind's `FIT_MAX_PX` unless said */
  max?: number
  /**
   * The share of this column's non-empty cells it fits whole, when not the table's (`FitMetrics.cover`): a side
   * column sized to its TYPICAL text (Gear's slot, zone and mob at 0.7, owner 2026-12-14) while the numbers keep
   * the table's.
   */
  cover?: number
}

/** A text's drawn width in px at a size and weight. */
export type Measure = (text: string, size: number, weight: number) => number

/** The table's text and padding, so one helper serves a MUI table and a grid list alike. */
export interface FitMetrics {
  /** a body cell's text size, px (MUI's small table cell: body2, 14) */
  size: number
  /** the header's text size and weight (MUI's head cell: 14, 500) */
  headSize: number
  headWeight: number
  /** a body cell's horizontal padding, both sides together (MUI's small cell: 16 + 16) */
  pad: number
  /** a header cell's, both sides together */
  headPad: number
  /**
   * The share of a column's non-empty cells it fits whole, 1 (all of them, the default) or less for a big
   * windowed table whose every cell says itself on hover: at 0.95 the widest 5% (Gear's "Iceclad Ocean 30 - 34,
   * Great Divide: 34 - 36, ..." in a Level column of "65"s) ellipsize with their title instead of widening the
   * column for every row.
   */
  cover?: number
}

/**
 * MUI's `size="small"` table cell, at the padding `fitTableSx` (FitColGroup.tsx) draws: 8 px a side in the body, 4 in
 * the header (owner, 2026-12-17: "i want them to be able to be as SMALL and SHORT as possible, without sacrificing
 * UI/UX and information"; MUI's own 16 a side made a header like "Times looted" 141 px over counts 55 px wide).
 */
export const MUI_TABLE_METRICS: FitMetrics = { size: 14, headSize: 14, headWeight: 500, pad: 16, headPad: 8 }

/** The sort arrow beside a header label: a 14px icon and 2px each side (lib/SortHeadCell.tsx `SORT_ICON_SX`). */
export const SORT_ARROW_PX = 18

/** The widest a header's whole label may make its column; a longer header wraps at its spaces. */
export const HEADER_MAX_PX = 200

/** How many of a column's longest texts are measured, per column (see the file header). */
export const SAMPLE = 40

/** The widths of a table's columns, by id, and their sum: the table's `minWidth`. */
export interface FitWidths {
  widths: Readonly<Record<string, number>>
  total: number
}

const piecesOf = (c: FitCell): readonly FitPiece[] => (typeof c === 'string' ? [{ text: c }] : c)
const lengthOf = (c: FitCell): number => piecesOf(c).reduce((n, p) => n + p.text.length, 0)

/** A column's legal width: never under its min (or `FIT_MIN_PX`), never over its max. */
export function clampColumnPx<R>(col: FitColumn<R>, px: number): number {
  const max = col.max ?? FIT_MAX_PX[col.kind]
  const min = Math.min(max, Math.max(FIT_MIN_PX, col.min ?? 0))
  return Math.round(Math.min(max, Math.max(min, px)))
}

/** The header's width: its label, the sort arrow, the padding. */
export function headerPx<R>(col: FitColumn<R>, measure: Measure, m: FitMetrics = MUI_TABLE_METRICS): number {
  const label = col.label === '' ? 0 : measure(col.label, m.headSize, m.headWeight)
  return label + (col.sortable === true ? SORT_ARROW_PX : 0) + m.headPad
}

/** One cell's width: its pieces side by side, what sits beside them, the padding. */
export function cellPx<R>(col: FitColumn<R>, cell: FitCell, measure: Measure, m: FitMetrics = MUI_TABLE_METRICS): number {
  let w = (col.extra ?? 0) + (col.pad ?? m.pad)
  for (const p of piecesOf(cell)) {
    if (p.text !== '') w += measure(p.text, p.size ?? col.size ?? m.size, p.weight ?? col.weight ?? 400)
    w += p.pad ?? 0
  }
  return w
}

/** The cells with the longest texts, at most `SAMPLE` (all of them for a short table). */
function longest(cells: readonly FitCell[]): readonly FitCell[] {
  if (cells.length <= SAMPLE) return cells
  const lengths = cells.map(lengthOf)
  const cut = [...lengths].sort((a, b) => b - a)[SAMPLE - 1] ?? 0
  const over = cells.filter((_, i) => lengths[i] > cut)
  const at = cells.filter((_, i) => lengths[i] === cut)
  return [...over, ...at.slice(0, SAMPLE - over.length)]
}

/**
 * The header's floor: its longest word (with the arrow and padding), so a header wraps at its spaces and is
 * never cut; and its whole label when that fits in `HEADER_MAX_PX`, so a short header stays on one line even
 * over a narrow numeric column ("Times looted" over its counts).
 */
export function headerFloorPx<R>(col: FitColumn<R>, measure: Measure, m: FitMetrics = MUI_TABLE_METRICS): number {
  const whole = headerPx(col, measure, m)
  if (whole <= HEADER_MAX_PX) return whole
  const words = col.label.split(/\s+/).map((w) => measure(w, m.headSize, m.headWeight))
  return Math.max(0, ...words) + (col.sortable === true ? SORT_ARROW_PX : 0) + m.headPad
}

/** A table's rows, or a list's rows in its sections (the AA list's groups), measured as one table. */
export type FitRows<R> = readonly R[] | { readonly sections: readonly (readonly R[])[] }

/** Every cell a column draws over the rows, section by section. */
function cellsOf<R>(cellOf: (row: R) => FitCell, rows: FitRows<R>): FitCell[] {
  const out: FitCell[] = []
  for (const part of 'sections' in rows ? rows.sections : [rows]) for (const r of part) out.push(cellOf(r))
  return out
}

/**
 * One column's fit over `rows`: the widest of its cells, clamped to its min and max, and never under its
 * header's floor (`headerFloorPx`).
 */
export function fitColumnPx<R>(col: FitColumn<R>, rows: FitRows<R>, measure: Measure, m: FitMetrics = MUI_TABLE_METRICS): number {
  let want = 0
  const cover = col.cover ?? m.cover ?? 1
  if (col.cell === undefined) want = (col.extra ?? 0) + (col.pad ?? m.pad)
  else if (cover < 1) want = coverPx(col, cellsOf(col.cell, rows), measure, { ...m, cover })
  else for (const c of longest(cellsOf(col.cell, rows))) want = Math.max(want, cellPx(col, c, measure, m))
  return Math.max(clampColumnPx(col, Math.ceil(want)), Math.ceil(headerFloorPx(col, measure, m)))
}

/**
 * The width that holds `m.cover` of the column's non-empty cells whole (each distinct text measured once), and every cell
 * with a `whole` piece (a tag). An all-empty column is 0: its header sets it.
 */
function coverPx<R>(col: FitColumn<R>, cells: readonly FitCell[], measure: Measure, m: FitMetrics): number {
  const seen = new Map<string, number>()
  const widths: number[] = []
  let whole = 0
  for (const c of cells) {
    if (lengthOf(c) === 0) continue
    const key = typeof c === 'string' ? c : c.map((p) => p.text).join('\u0000')
    let w = seen.get(key)
    if (w === undefined) {
      w = cellPx(col, c, measure, m)
      seen.set(key, w)
      if (typeof c !== 'string' && c.some((p) => p.whole === true)) whole = Math.max(whole, w)
    }
    widths.push(w)
  }
  if (widths.length === 0) return 0
  widths.sort((a, b) => a - b)
  return Math.max(whole, widths[Math.min(widths.length - 1, Math.ceil(widths.length * (m.cover ?? 1)) - 1)] ?? 0)
}

/**
 * THE WIDEST A USER MAY DRAG A COLUMN, px (owner, 2026-12-17, the Inventory at a very wide window: "allow users to
 * adjust column widths if they want to"). Past every kind's fit max (a name's 280): the fit is what the app chooses,
 * this is the room a player may give a column on purpose, a Used for with every tag on one line among them.
 */
export const USER_MAX_PX = 900

/** A column's legal dragged width, px. */
export interface ColumnBounds {
  min: number
  max: number
}

/**
 * The bounds a dragged width is held in: never under the header's floor (its longest word, or its whole label when
 * short: `headerFloorPx`), the column's own `min` or `FIT_MIN_PX`; never over `USER_MAX_PX` (or the column's fit
 * max, when that is wider).
 */
export function userBounds<R>(col: FitColumn<R>, measure: Measure, m: FitMetrics = MUI_TABLE_METRICS): ColumnBounds {
  const max = Math.max(USER_MAX_PX, col.max ?? FIT_MAX_PX[col.kind])
  const min = Math.min(max, Math.max(FIT_MIN_PX, col.min ?? 0, Math.ceil(headerFloorPx(col, measure, m))))
  return { min, max }
}

/** A width held inside its bounds, in whole px. */
export function clampToBounds(px: number, b: ColumnBounds): number {
  return Math.round(Math.min(b.max, Math.max(b.min, px)))
}

/** How a table is measured: its text and padding, and the widths the user dragged. */
export interface FitOptions {
  /** the table's metrics; MUI's small cell unless said */
  metrics?: FitMetrics
  /** a width map the user dragged: a column it names takes that width (inside `userBounds`) instead of its fit */
  user?: Readonly<Record<string, number>> | null
}

/** Every column's fit over `rows`, and their sum. */
export function fitColumns<R>(cols: readonly FitColumn<R>[], rows: FitRows<R>, measure: Measure, opts: FitOptions = {}): FitWidths {
  const m = opts.metrics ?? MUI_TABLE_METRICS
  const user = opts.user ?? null
  const widths: Record<string, number> = {}
  let total = 0
  for (const c of cols) {
    const mine = user?.[c.id]
    const w = mine === undefined ? fitColumnPx(c, rows, measure, m) : clampToBounds(mine, userBounds(c, measure, m))
    widths[c.id] = w
    total += w
  }
  return { widths, total }
}

/**
 * A CSS grid's `gridTemplateColumns` for a list laid out as a grid (the AA list): every column its fitted px,
 * and the `flex` one `minmax(fit, 1fr)` so it takes the room left and never less than its fit. Pair it with
 * the grid's `minWidth: total + gaps` and an `overflowX: auto` box around the list.
 */
export function fitGridTemplate(ids: readonly string[], fit: FitWidths, flex?: string): string {
  return ids.map((id) => (id === flex ? `minmax(${String(fit.widths[id] ?? FIT_MIN_PX)}px, 1fr)` : `${String(fit.widths[id] ?? FIT_MIN_PX)}px`)).join(' ')
}

/** px the spread leaves unspent, so a rounding in the drawn table never scrolls it sideways. */
export const ROOM_MARGIN_PX = 8

/**
 * THE PANE'S SPARE ROOM GOES TO A COLUMN FITTED TO ITS TYPICAL CELL BEFORE THE FLEX ONE (owner, 2026-12-17, the
 * Inventory's Used for at a wide window: "things are cut off"; Gear's own `spreadSpareRoom` before it). `fit` is the
 * table's fit, `whole` each roomy column's width over every cell (cover 1, up to its max), `pane` the list box's inner
 * width (0 until measured). What the pane has past the columns' sum widens the `order` columns toward `whole`, in
 * that order; the table never gets wider than the pane, so nothing scrolls that did not, and the flex column keeps
 * the rest.
 */
export function growIntoRoom(fit: FitWidths, whole: Readonly<Record<string, number>>, pane: number, order: readonly string[]): FitWidths {
  let spare = pane - ROOM_MARGIN_PX - fit.total
  if (pane <= 0 || spare <= 0) return fit
  const widths: Record<string, number> = { ...fit.widths }
  let grown = 0
  for (const id of order) {
    const have = widths[id]
    const want = whole[id]
    if (have === undefined || want === undefined || want <= have) continue
    const more = Math.min(want - have, spare)
    widths[id] = have + more
    grown += more
    spare -= more
    if (spare <= 0) break
  }
  return grown === 0 ? fit : { widths, total: fit.total + grown }
}

/**
 * A NARROW PANE TAKES ITS ROOM FROM THE FLEX COLUMN'S FIT BEFORE IT SCROLLS SIDEWAYS (owner, 2026-12-17: the Inventory's
 * Used for tags whole and the default columns still in a 1100 px window; Gear's `NAME_GIVES_TO_PX` before it). The flex
 * column (a name, with its hover card for a cut tail) states no width and takes what the others leave; its fit only
 * sets the table's floor (`total`). When the pane is narrower than that floor, the flex column's share of it gives way
 * down to `floor` px, so the name is cut short instead of the table scrolling; under that, the table scrolls.
 */
export function flexGivesWay(fit: FitWidths, flex: string, pane: number, floor: number): FitWidths {
  const over = fit.total - (pane - ROOM_MARGIN_PX)
  const have = fit.widths[flex]
  if (pane <= 0 || over <= 0 || have === undefined || have <= floor) return fit
  const give = Math.min(over, have - floor)
  return { widths: { ...fit.widths, [flex]: have - give }, total: fit.total - give }
}
