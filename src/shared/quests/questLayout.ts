// shared/quests/questLayout.ts — pure geometry for the quest graph (the mockup's `layout` + `renderGraph`).
//
// Layered left to right: column = maxDepth - depth, so what to do first is on the left and the reward on
// the right. Which row each box takes is questRows.ts's: a box stands beside what it connects to. A line
// that skips columns runs between the boxes of those columns, never through one. An optional "used by"
// column sits right of the final steps, beside them. Zone bubbles (grouped mode) are in questBubbles.ts;
// rows and columns are spaced wider than two bubble paddings there, so padded boxes never meet.

import { zoneBubbles, type BubbleMetrics, type QuestBubble } from './questBubbles'
import type { QuestGraphNode } from './questGraphTypes'
import { questWayBoxSplit, questWayLines, type QuestWayLine } from './questOtherWays'
import { passKey, questRows, type QuestRows } from './questRows'

export type { QuestBubble, QuestBubbleRect, Rect } from './questBubbles'

/** What the layout reads of a graph (the property tests build these by hand). */
export interface LayoutGraph {
  nodes: readonly (Pick<QuestGraphNode, 'key' | 'kids' | 'col' | 'zone'> & Partial<Pick<QuestGraphNode, 'ways' | 'optionalFor' | 'state'>>)[]
  roots: readonly string[]
  maxDepth: number
}

export interface QuestLayoutOptions {
  /** draw zone bubbles (and sort kids by zone so same-zone steps sit together) */
  grouped?: boolean
  /** quest pages that need this quest's reward: a column right of the root */
  usedBy?: readonly string[]
  /** the next quests in the chain (shared/quests/questNextChain.ts), each beside the final steps it
   *  comes from; wins over `usedBy` */
  next?: readonly { page: string; from: readonly string[]; via?: readonly string[]; more?: number }[]
  /** the width the graph may take before it scrolls sideways (default 1000) */
  availWidth?: number
  /** node box (default 176 x 66: three fixed-height lines, padding and border, 3px slack) */
  nodeW?: number
  nodeH?: number
  /** bubble padding at the sides and bottom (8) and the label band on top (22) */
  bubblePad?: number
  bubbleTop?: number
  /** outer padding (14) and the widest column step (204) */
  pad?: number
  colMax?: number
  /** finished steps keep their other ways' lines (Hide complete off; questOtherWays.ts `questWayLines`) */
  waysOnDone?: boolean
}

export interface QuestLayoutNode {
  key: string
  x: number
  y: number
  w: number
  /** taller where the step offers another way (a line each, `WAY_LINE`); its lines still leave at the usual height */
  h: number
  /** how far down its lines meet it */
  mid: number
  col: number
  /** whole or half: a step fed by two boxes stands between them */
  row: number
}

export interface QuestLayoutUsed {
  /** '' on a "+N more" box */
  page: string
  x: number
  y: number
  w: number
  h: number
  /** the root keys its edges come from */
  from: string[]
  /** a "+N more" box: how many more */
  more?: number
  /** the source quest it comes from first (a "+N more" box opens that source's rest) */
  via?: string
}

export interface QuestLayoutEdge {
  /** the kid (left end) */
  from: string
  /** the parent (right end), or `used:<page>` */
  to: string
  x1: number
  y1: number
  x2: number
  y2: number
  kind: 'need' | 'usedBy'
  /** the columns the line skips: it runs level at `y` from `x1` to `x2` in each */
  via?: { x1: number; x2: number; y: number }[]
}

export interface QuestLayout {
  width: number
  height: number
  nodes: QuestLayoutNode[]
  byKey: Map<string, QuestLayoutNode>
  usedBy: QuestLayoutUsed[]
  edges: QuestLayoutEdge[]
  bubbles: QuestBubble[]
}

type LNode = LayoutGraph['nodes'][number]

/**
 * Grouped mode's kid order: the kids of the parent's own zone in the MIDDLE, so the parent stands level
 * with them, its zone one line, and still between everything that feeds it; the others above and below
 * them, zone by zone (zoneless last), a zone's kids always side by side.
 */
function zoneOrder(n: LNode, byKey: ReadonlyMap<string, LNode>): string[] {
  const zone = (k: string | undefined): string => (k === undefined ? '' : (byKey.get(k)?.zone ?? ''))
  const own = n.zone ? n.kids.filter((k) => zone(k) === n.zone) : []
  const others = n.kids.filter((k) => !own.includes(k))
  // zoneless last, then a plain code-unit compare (Intl collation sorts punctuation before letters)
  const zKey = (k: string): [number, string] => [zone(k) === '' ? 1 : 0, zone(k)]
  others.sort((x, y) => {
    const [a, b] = [zKey(x), zKey(y)]
    return a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)
  })
  // the half-way point, or the nearest place to it that parts no zone
  const parts = (i: number): boolean => zone(others[i]) !== '' && zone(others[i]) === zone(others[i - 1])
  const half = others.length >> 1
  const at = [...others.keys(), others.length].filter((i) => !parts(i)).reduce((b, i) => (Math.abs(i - half) < Math.abs(b - half) ? i : b), 0)
  return [...others.slice(0, at), ...own, ...others.slice(at)]
}

/** The rows of a graph's boxes, and where its long lines pass (`onward`: boxes with a line to the next-quest column). */
function rowsOf(g: LayoutGraph, grouped: boolean, onward: readonly string[]): QuestRows {
  const byKey = new Map(g.nodes.map((n) => [n.key, n]))
  const nodes = g.nodes.map((n) => {
    const kids = n.kids.filter((k) => byKey.has(k))
    return { key: n.key, col: n.col, zone: n.zone, kids: grouped ? zoneOrder({ ...n, kids }, byKey) : kids }
  })
  return questRows({ nodes, roots: g.roots, maxCol: g.maxDepth, grouped, onward })
}

interface Metrics extends BubbleMetrics {
  RH: number
  PAD: number
  PADT: number
  CW: number
  /** how far a passing line keeps from the box above it and the one below (a bubble's padding and zone name in between) */
  OVER: number
  UNDER: number
}

function metrics(o: QuestLayoutOptions, cols: number): Metrics {
  const grouped = !!o.grouped
  const NW = o.nodeW ?? 176
  const NH = o.nodeH ?? 66
  const BP = o.bubblePad ?? 8
  const BT = o.bubbleTop ?? 22
  const PAD = o.pad ?? 14
  const minGap = grouped ? 2 * BP + 8 : 14
  const fit = Math.floor(((o.availWidth ?? 1000) - PAD * 2 - NW) / Math.max(1, cols - 1))
  const RH = grouped ? NH + BT + BP + 6 : NH + 12
  return {
    NW,
    NH,
    BP,
    BT,
    RH,
    PAD,
    PADT: grouped ? BT + 8 : PAD,
    CW: Math.max(NW + minGap, Math.min(o.colMax ?? 204, fit)),
    OVER: grouped ? BP + 3 : (RH - NH) / 2,
    UNDER: grouped ? BT + 3 : (RH - NH) / 2
  }
}

/** One line of a box about another way to its item (questOtherWays.ts `questWayLines`). */
export const WAY_LINE = 16

/** A blue "Show alternative option" chip under a box: its line, its border and 2 px of air (QuestWayLines.tsx). */
export const WAY_CHIP = 20

/** What a box's way lines take: inside it (the replaces, loss and optional lines), and under it (the other ways' chip,
 *  owner 2026-12-18: "i should have a blue option below it"). The box's height is both. */
export function questWayRoom(lines: readonly QuestWayLine[]): { inside: number; below: number } {
  const h = (l: QuestWayLine): number => (l.kind === 'other' ? WAY_CHIP : WAY_LINE)
  const sum = (ls: readonly QuestWayLine[]): number => ls.reduce((t, l) => t + h(l), 0)
  const { inside, below } = questWayBoxSplit(lines)
  return { inside: sum(inside), below: sum(below) }
}

/** Where a row's top is: rows are even, and a row holding a taller box pushes what is below it down by as much. */
function rowTops(g: LayoutGraph, row: ReadonlyMap<string, number>, keepDone: boolean): { extra: (n: LNode) => number; shift: (at: number) => number } {
  const extra = (n: LNode): number => {
    const room = questWayRoom(questWayLines(n, keepDone))
    return room.inside + room.below
  }
  const tall = new Map<number, number>()
  for (const n of g.nodes) {
    const at = row.get(n.key) ?? 0
    if (extra(n) > 0) tall.set(at, Math.max(tall.get(at) ?? 0, extra(n)))
  }
  return { extra, shift: (at) => [...tall].reduce((sum, [r, by]) => sum + by * Math.min(1, Math.max(0, at - r)), 0) }
}

type NextLink = NonNullable<QuestLayoutOptions['next']>[number]

/** A source's next quests stand centred on its final step up to this many (five and "+N more"); the rest go below, so
 *  opening "+N more" moves nothing. */
const CENTRED = 6

/** One source's next-quest boxes, as a block: the final steps they come from, their middle row, the boxes. */
interface NextBlock {
  top: number
  links: NextLink[]
}

/**
 * The next-quest column: each source's boxes as one block centred on the final steps they come from (a
 * shared box between its sources), in row order, none over another. `rowOf`: where a step's line reaches
 * the column's left edge. A block may stand above row 0: the graph then moves down by as much.
 */
function nextBlocks(links: readonly NextLink[], rowOf: (key: string) => number | undefined, rows: number): NextBlock[] {
  const blocks = new Map<string, NextBlock>()
  for (const l of links) {
    const from = l.from.map(rowOf).filter((r): r is number => r !== undefined)
    if (from.length === 0) continue
    const k = l.from.join('|')
    const b = blocks.get(k)
    if (b) b.links.push(l)
    else blocks.set(k, { top: from.reduce((a, c) => a + c, 0) / from.length, links: [l] })
  }
  const out = [...blocks.values()].sort((a, b) => a.top - b.top)
  for (const b of out) b.top = Math.round(2 * b.top - (Math.min(b.links.length, CENTRED) - 1)) / 2
  // each below the one above, then back up where the graph has the room, so the column adds no height it need not
  const size = out.reduce((s, b) => s + b.links.length, 0)
  let next = size > rows ? Number.NEGATIVE_INFINITY : 0
  for (const b of out) {
    b.top = Math.max(next, b.top)
    next = b.top + b.links.length
  }
  let end = rows
  for (const b of size > rows ? [] : [...out].reverse()) {
    b.top = Math.min(b.top, end - b.links.length)
    end = b.top
  }
  return out
}

function nextBoxes(blocks: readonly NextBlock[], x: number, m: Metrics, yOf: (row: number) => number): QuestLayoutUsed[] {
  return blocks.flatMap((b) =>
    b.links.map((l, i) => ({ page: l.page, x, y: yOf(b.top + i), w: m.NW, h: m.NH, from: [...l.from], ...(l.more === undefined ? {} : { more: l.more }), ...(l.via?.[0] === undefined ? {} : { via: l.via[0] }) }))
  )
}

type Pass = NonNullable<QuestLayoutEdge['via']>[number]

/** Where each long line passes a column: level with its pass point, clear of the box above and of the one below. */
function passing(rows: QuestRows, boxes: ReadonlyMap<string, QuestLayoutNode>, m: Metrics, yOf: (row: number) => number): Map<string, Pass> {
  const out = new Map<string, Pass>()
  const room = new Map<string, [number, number]>()
  rows.order.forEach((col, c) => {
    const x1 = m.PAD + c * m.CW
    let above = Number.NEGATIVE_INFINITY
    col.forEach((key, i) => {
      const own = boxes.get(key)
      if (own !== undefined) {
        above = own.y + own.h + m.OVER
        return
      }
      const below = boxes.get(col.slice(i + 1).find((k) => boxes.has(k)) ?? '')
      const at = [above, below === undefined ? Number.POSITIVE_INFINITY : below.y - m.UNDER] as const
      room.set(key, [...at])
      out.set(key, { x1, x2: x1 + m.NW, y: within(yOf(rows.pass.get(key) ?? 0) + m.NH / 2, at) })
    })
  })
  for (const n of boxes.values()) smooth(lineOf(n.key, n.col, rows.order.length), out, room, m.RH / 4)
  return out
}

const within = (y: number, [low, high]: readonly [number, number]): number => Math.min(Math.max(y, low), high)

/** The pass points of a box's line, left to right. */
const lineOf = (key: string, from: number, cols: number): string[] => Array.from({ length: Math.max(0, cols - from - 1) }, (_, i) => passKey(key, from + 1 + i))

/** A line that goes round boxes a few pixels apart takes one level through all of them. */
function smooth(line: readonly string[], at: Map<string, Pass>, room: ReadonlyMap<string, [number, number]>, near: number): void {
  for (const way of [line, [...line].reverse()]) {
    let last: number | undefined
    for (const key of way) {
      const p = at.get(key)
      if (p === undefined) continue
      if (last !== undefined && Math.abs(last - p.y) < near) p.y = within(last, room.get(key) ?? [p.y, p.y])
      last = p.y
    }
  }
}

/** The columns the line out of `box` passes before column `col`. */
function viaOf(box: QuestLayoutNode, col: number, pass: ReadonlyMap<string, Pass>): Pick<QuestLayoutEdge, 'via'> {
  const via: Pass[] = []
  for (let c = box.col + 1; c < col; c++) {
    const at = pass.get(passKey(box.key, c))
    if (at !== undefined) via.push(at)
  }
  return via.length === 0 ? {} : { via }
}

/** One edge per kid -> parent link, from the kid's right middle to the parent's left middle; then each final step's to its
 *  next quests. */
function edgesOf(lay: Pick<QuestLayout, 'byKey' | 'usedBy'>, g: LayoutGraph, pass: ReadonlyMap<string, Pass>): QuestLayoutEdge[] {
  const out: QuestLayoutEdge[] = []
  const line = (kid: QuestLayoutNode, to: { key: string; col: number; x: number; y: number; mid: number }, kind: QuestLayoutEdge['kind']): void => {
    out.push({ from: kid.key, to: to.key, x1: kid.x + kid.w, y1: kid.y + kid.mid, x2: to.x, y2: to.y + to.mid, kind, ...viaOf(kid, to.col, pass) })
  }
  for (const src of g.nodes) {
    const parent = lay.byKey.get(src.key)
    for (const k of src.kids) {
      const kid = lay.byKey.get(k)
      if (kid && parent) line(kid, parent, 'need')
    }
  }
  for (const u of lay.usedBy) {
    for (const k of u.from) {
      const root = lay.byKey.get(k)
      if (root) line(root, { ...u, mid: u.h / 2, key: 'used:' + (u.page === '' ? `more:${k}` : u.page), col: g.maxDepth + 1 }, 'usedBy')
    }
  }
  return out
}

/** Lay the graph out: node boxes, edges, used-by boxes, zone bubbles, total size. */
export function layoutQuestGraph(g: LayoutGraph, o: QuestLayoutOptions = {}): QuestLayout {
  const root0 = g.roots[0]
  const links: readonly NextLink[] = o.next ?? (root0 === undefined ? [] : (o.usedBy ?? []).map((page) => ({ page, from: [root0] })))
  const placed = rowsOf(g, !!o.grouped, links.flatMap((l) => l.from))
  const rows = Math.max(0, ...placed.row.values()) + 1
  const m = metrics(o, g.maxDepth + 1 + (links.length ? 1 : 0))
  // a final step's line reaches the next-quest column level with its last pass point
  const blocks = nextBlocks(links, (k) => placed.pass.get(passKey(k, g.maxDepth)) ?? placed.row.get(k), rows)
  const top = Math.max(0, -(blocks[0]?.top ?? 0))
  for (const b of blocks) b.top += top
  const tall = rowTops(g, placed.row, o.waysOnDone === true)
  const yOf = (row: number): number => m.PADT + row * m.RH + tall.shift(row - top)
  const nodes = g.nodes.map((n) => {
    const row = (placed.row.get(n.key) ?? 0) + top
    return { key: n.key, x: m.PAD + n.col * m.CW, y: yOf(row), w: m.NW, h: m.NH + tall.extra(n), mid: m.NH / 2, col: n.col, row }
  })
  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const usedBy = nextBoxes(blocks, m.PAD + (g.maxDepth + 1) * m.CW, m, yOf)
  const edges = edgesOf({ byKey, usedBy }, g, passing(placed, byKey, m, (row) => yOf(row + top)))
  const cols = g.maxDepth + 1 + (usedBy.length ? 1 : 0)
  const width = m.PAD * 2 + (cols - 1) * m.CW + m.NW
  const last = blocks.reduce((b, c) => Math.max(b, c.top + c.links.length), rows + top)
  const height = yOf(last) - (m.RH - m.NH) + m.PAD + m.BP
  const zones = new Map(g.nodes.map((n) => [n.key, n.zone]))
  const bubbles = o.grouped ? zoneBubbles(nodes, zones, usedBy, m) : []
  return { width, height, nodes, byKey, usedBy, edges, bubbles }
}
