// shared/quests/questRows.ts - which row each box of the quest graph stands on. Pure. The columns are given (the order of
// doing); this picks the order in a column and the rows, so a box stands beside what it connects to (owner 2026-12-16, the
// Monk Epic Quest's Charred Scale: "why stack this step way up at the top instead of directly to the left?").
//
// The usual way to lay out a layered graph, in three steps:
//   1. ORDER. A line that skips columns gets a pass point in each one (no height of its own: it runs in the gap between two
//      boxes), so every link joins neighbouring columns. Walking down from the final steps, each step's kids in page order,
//      gives an order where a tree's lines never cross. Where steps are shared, sweeps left and right sort each column by
//      the middle of the boxes it connects to; a sweep is kept only when fewer lines cross, so nothing moves for nothing.
//   2. ROWS. The shortest lines that order allows (questRowsSolve.ts), against the height they cost. A link between two
//      steps that have only each other weighs most, so a chain is one straight row.
//   3. CENTRE. What may slide without making any line longer slides to the middle of the boxes that feed it.
// Rows are counted in halves, so boxes stand level or half a row apart, never a few pixels off.

import { solveRows, type RowGap, type RowPull } from './questRowsSolve'

/** What the rows read of a graph: `kids` in the order they should stand. */
export interface RowNode {
  key: string
  kids: readonly string[]
  col: number
  zone?: string | undefined
}

export interface QuestRows {
  /** each box's row, the top one's 0; whole or half */
  row: Map<string, number>
  /** where the line right of a box passes a later column: `passKey(box, column)` */
  pass: Map<string, number>
  /** each column from top to bottom, boxes and pass points */
  order: string[][]
}

export interface RowsAsk {
  nodes: readonly RowNode[]
  roots: readonly string[]
  /** the last column */
  maxCol: number
  /** Group by zone: a link inside one zone weighs more, so a zone's steps stay level and share a bubble */
  grouped: boolean
  /** boxes with a line to the next-quest column, right of the last one */
  onward?: readonly string[]
}

/** The point where the line out of `key` passes column `col` (a box's own column: the box). */
export const passKey = (key: string, col: number): string => `${key}\n${String(col)}`

interface Link {
  a: string
  b: string
  w: number
}

interface Layers {
  /** box or pass point -> its column, boxes true */
  box: Map<string, boolean>
  cols: string[][]
  links: Link[]
  /** right end -> its left ends, in standing order */
  left: Map<string, string[]>
  right: Map<string, string[]>
}

/** How much a link's length weighs. A chain's most, and a zone's own steps with Group by zone: those stand level before
 *  anything else is made short. A long line's ends least, so it goes round a box and the box's own lines stay straight. */
const W = { again: 2, end: 2, plain: 4, middle: 5, chain: 24, zone: 30 }
/** What one row of height is worth, in the same coin. */
const TALL = 12
/** Lengths count this much more than "stand high", which only decides what the lines leave open. */
const SCALE = 1000
const SWEEPS = 8

const push = <T>(m: Map<string, T[]>, k: string, v: T): void => {
  const had = m.get(k)
  if (had === undefined) m.set(k, [v])
  else had.push(v)
}

/** Links that only say again what the steps between say: a step handed to the next and to the one after (`a > b > c` beside
 *  `a > c`). Their line counts little, and they do not stop a chain being one. Key: the kid, then the step. */
function shortcuts(x: RowsAsk, byKey: ReadonlyMap<string, RowNode>): Set<string> {
  const out = new Set<string>()
  const under = (from: RowNode, key: string, col: number, seen: Set<string>): boolean => {
    if (from.col <= col || seen.has(from.key)) return false
    seen.add(from.key)
    return from.kids.some((k) => k === key || under(byKey.get(k) ?? from, key, col, seen))
  }
  for (const n of x.nodes) {
    for (const k of n.kids) {
      const kid = byKey.get(k)
      // only a line that skips a column can have steps between its ends
      if (kid === undefined || kid.col >= n.col - 1) continue
      const seen = new Set<string>()
      if (n.kids.some((o) => o !== k && under(byKey.get(o) ?? n, k, kid.col, seen))) out.add(`${k}\n${n.key}`)
    }
  }
  return out
}

/** The weight of each step -> kid link. */
function weigh(x: RowsAsk, byKey: ReadonlyMap<string, RowNode>): (parent: RowNode, kid: RowNode) => number {
  const again = shortcuts(x, byKey)
  const said = (n: RowNode): string[] => n.kids.filter((k) => !again.has(`${k}\n${n.key}`))
  const uses = new Map<string, number>()
  for (const n of x.nodes) for (const k of said(n)) uses.set(k, (uses.get(k) ?? 0) + 1)
  return (parent, kid) => {
    if (again.has(`${kid.key}\n${parent.key}`)) return W.again
    const chain = said(parent).length === 1 && uses.get(kid.key) === 1 ? W.chain : W.plain
    return x.grouped && kid.zone && kid.zone === parent.zone ? Math.max(chain, W.zone) : chain
  }
}

/** The columns in walking order, with a pass point wherever a line skips a column. One line leaves a box and branches off
 *  at each step it feeds, so a step used in three places has one long line, not three side by side. */
function layersOf(x: RowsAsk): Layers {
  const byKey = new Map(x.nodes.map((n) => [n.key, n]))
  const out: Layers = { box: new Map(), cols: Array.from({ length: x.maxCol + 1 }, () => []), links: [], left: new Map(), right: new Map() }
  const weight = weigh(x, byKey)
  const link = (a: string, b: string, w: number): void => {
    out.links.push({ a, b, w })
    push(out.left, b, a)
    push(out.right, a, b)
  }
  const put = (key: string, col: number, box: boolean): void => {
    out.box.set(key, box)
    out.cols[col].push(key)
  }
  const visit = (n: RowNode): void => {
    if (out.box.has(n.key)) return
    put(n.key, n.col, true)
    for (const k of n.kids) {
      const kid = byKey.get(k)
      if (kid !== undefined) link(reach(kid, n.col - 1), n.key, Math.min(weight(n, kid), kid.col === n.col - 1 ? W.zone : W.end))
    }
  }
  /** The end of `n`'s line in column `col`, laid from there back to the box. */
  const reach = (n: RowNode, col: number): string => {
    if (col <= n.col) {
      visit(n)
      return n.key
    }
    const key = passKey(n.key, col)
    if (out.box.has(key)) return key
    put(key, col, false)
    link(reach(n, col - 1), key, col - 1 === n.col ? W.end : W.middle)
    return key
  }
  const onward = new Set(x.onward)
  for (const k of [...x.roots, ...x.nodes.map((n) => n.key)]) {
    const n = byKey.get(k)
    if (n !== undefined) reach(n, onward.has(k) ? x.maxCol : n.col)
  }
  return out
}

/** How many pairs of lines cross between two neighbouring columns. */
function crossings(l: Layers, cols: readonly (readonly string[])[]): number {
  let n = 0
  for (let c = 1; c < cols.length; c++) {
    const at = new Map(cols[c - 1].map((k, i) => [k, i]))
    const ends = cols[c].flatMap((k) => (l.left.get(k) ?? []).map((a) => at.get(a) ?? 0).sort((p, q) => p - q))
    ends.forEach((e, i) => {
      for (let j = i + 1; j < ends.length; j++) if (ends[j] < e) n++
    })
  }
  return n
}

/** One column sorted by the middle of what each thing connects to in the column beside it; a thing with no link there stays. */
function sortByMiddle(col: readonly string[], beside: readonly string[], ends: ReadonlyMap<string, string[]>): string[] {
  const at = new Map(beside.map((k, i) => [k, i]))
  const middle = (k: string): number | undefined => {
    const p = (ends.get(k) ?? []).flatMap((e) => at.get(e) ?? []).sort((a, b) => a - b)
    return p.length === 0 ? undefined : (p[(p.length - 1) >> 1] + p[p.length >> 1]) / 2
  }
  const moving = col.map((k, i) => ({ k, i, m: middle(k) })).filter((t) => t.m !== undefined)
  const sorted = [...moving].sort((a, b) => (a.m ?? 0) - (b.m ?? 0) || a.i - b.i)
  const out = [...col]
  moving.forEach((t, i) => {
    out[t.i] = sorted[i].k
  })
  return out
}

/** Fewer crossings, by sweeps right and left; the walking order stands unless a sweep beats it. */
function untangle(l: Layers): string[][] {
  let best = l.cols
  let least = crossings(l, best)
  let cols = best.map((c) => [...c])
  for (let s = 0; s < SWEEPS && least > 0; s++) {
    const right = s % 2 === 1
    const from = right ? cols.map((_, c) => c).slice(1) : cols.map((_, c) => c).slice(0, -1).reverse()
    for (const c of from) cols[c] = sortByMiddle(cols[c], cols[right ? c - 1 : c + 1], right ? l.left : l.right)
    const n = crossings(l, cols)
    if (n >= least) continue
    best = cols
    least = n
    cols = cols.map((c) => [...c])
  }
  return best
}

/** Positions in half rows, the solver's input: thing 0 is the top edge, 1 the bottom edge, then the columns' things. */
interface Placing {
  keys: string[]
  id: Map<string, number>
  links: RowPull[]
  gaps: RowGap[]
  /** a thing's neighbours in its column, with the room they need */
  above: Map<number, RowGap>
  below: Map<number, RowGap>
}

function placing(l: Layers, order: readonly (readonly string[])[]): Placing {
  const keys = ['', ' ', ...order.flat()]
  const id = new Map(keys.map((k, i) => [k, i]))
  const of = (k: string): number => id.get(k) ?? 0
  const half = (k: string): number => (l.box.get(k) === true ? 1 : 0)
  const p: Placing = { keys, id, links: l.links.map((e) => ({ a: of(e.a), b: of(e.b), w: e.w })), gaps: [], above: new Map(), below: new Map() }
  for (const c of order) {
    c.forEach((k, i) => {
      const prev = i === 0 ? undefined : c[i - 1]
      const g = { a: prev === undefined ? 0 : of(prev), b: of(k), min: half(k) + (prev === undefined ? 0 : half(prev)) }
      p.gaps.push(g)
      p.above.set(g.b, g)
      if (prev !== undefined) p.below.set(g.a, g)
      if (i === c.length - 1) {
        const end = { a: of(k), b: 1, min: half(k) }
        p.gaps.push(end)
        p.below.set(of(k), end)
      }
    })
  }
  return p
}

/** Each column packed from the top: rows that keep every gap, to start from. */
function packed(p: Placing): number[] {
  const at = p.keys.map(() => 0)
  for (const g of p.gaps) at[g.b] = Math.max(at[g.b], at[g.a] + g.min)
  return at
}

/** Slides what may slide, with the lines no longer in all, so a step stands in the middle of the boxes feeding it; half a row at a time. */
class Centring {
  private readonly touching = new Map<number, RowPull[]>()
  private readonly feeds = new Map<number, number[]>()

  constructor(
    private readonly p: Placing,
    private readonly at: number[]
  ) {
    for (const e of p.links) {
      for (const k of [e.a, e.b]) this.touching.set(k, [...(this.touching.get(k) ?? []), e])
      this.feeds.set(e.b, [...(this.feeds.get(e.b) ?? []), e.a])
    }
  }

  /** How far a step stands from the middle of two or more boxes feeding it. */
  private off(step: number, y: (k: number) => number): number {
    const kids = this.feeds.get(step) ?? []
    if (kids.length < 2) return 0
    const ys = kids.map(y)
    return Math.abs(y(step) - (Math.min(...ys) + Math.max(...ys)) / 2)
  }

  /** The part fits one half row further. */
  private fits(part: readonly number[], inPart: ReadonlySet<number>, by: number): boolean {
    return part.every((k) => {
      const g = by > 0 ? this.p.below.get(k) : this.p.above.get(k)
      return g === undefined || inPart.has(g.a) === inPart.has(g.b) || this.at[g.b] - this.at[g.a] - 1 >= g.min
    })
  }

  /** The slide makes no line longer in all, and stands some step nearer its middle. */
  private helps(part: readonly number[], inPart: ReadonlySet<number>, by: number): boolean {
    const to = (k: number): number => this.at[k] + (inPart.has(k) ? by : 0)
    const was = (k: number): number => this.at[k]
    const cut = part.flatMap((k) => this.touching.get(k) ?? []).filter((e) => inPart.has(e.a) !== inPart.has(e.b))
    if (cut.reduce((s, e) => s + e.w * (Math.abs(to(e.a) - to(e.b)) - Math.abs(was(e.a) - was(e.b))), 0) > 0) return false
    const steps = new Set(cut.map((e) => e.b))
    return [...steps].reduce((s, k) => s + this.off(k, to) - this.off(k, was), 0) < 0
  }

  /** Slides one part as far as it helps; true when it moved. */
  private slide(part: readonly number[]): boolean {
    const inPart = new Set(part)
    let moved = false
    for (const by of [1, -1]) {
      while (this.fits(part, inPart, by) && this.helps(part, inPart, by)) {
        for (const k of part) this.at[k] += by
        moved = true
      }
    }
    return moved
  }

  run(parts: readonly (readonly number[])[]): void {
    const loose = parts.filter((s) => !s.includes(0) && !s.includes(1))
    for (let n = 0; n < SWEEPS; n++) {
      if (loose.filter((s) => this.slide(s)).length === 0) return
    }
  }
}

/** Order, rows, centre. */
export function questRows(x: RowsAsk): QuestRows {
  const l = layersOf(x)
  const order = untangle(l)
  const p = placing(l, order)
  const high = p.keys.map((k, i) => ({ a: 0, b: i, w: l.box.get(k) === true ? 1 : 0 })).filter((e) => e.w > 0)
  const pulls = [...p.links.map((e) => ({ ...e, w: e.w * SCALE })), { a: 0, b: 1, w: TALL * SCALE }, ...high]
  const solved = solveRows(packed(p), p.gaps, pulls)
  new Centring(p, solved.at).run(solved.parts)
  const row = new Map<string, number>()
  const pass = new Map<string, number>()
  // the first box's middle is one half row below the top edge
  for (const [k, box] of l.box) (box ? row : pass).set(k, (solved.at[p.id.get(k) ?? 0] - 1) / 2)
  return { row, pass, order }
}
