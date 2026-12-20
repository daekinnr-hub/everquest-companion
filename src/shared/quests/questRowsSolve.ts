// shared/quests/questRowsSolve.ts - the rows that make a layered graph's lines shortest: the "network simplex" method
// Graphviz and dagre place their boxes with (Gansner, Koutsofios, North, Vo, "A Technique for Drawing Directed Graphs",
// 1993). Pure, whole numbers only, so the same graph always gives the same rows.
//
// Asked: a position for each thing, so that each `gap` holds (b at least `min` below a) and the sum over the `pulls` of
// weight x distance is the least it can be. A pull's distance is written as a point standing above both its ends; then every
// rule is one arrow "`to` at least `min` below `from`, each step further costs `w`". A spanning tree of arrows with nothing
// to spare fixes every position. Cutting one of its arrows gives a part that can slide: while some part gets cheaper by
// sliding, it slides until the next arrow is tight and takes its place.

export interface RowGap {
  a: number
  b: number
  min: number
}

export interface RowPull {
  a: number
  b: number
  w: number
}

export interface RowsSolved {
  /** a position for each thing, the first thing's at 0 */
  at: number[]
  /** the parts the solved tree falls into when one arrow is cut (things only): what may slide together */
  parts: number[][]
}

interface Arrow {
  from: number
  to: number
  min: number
  w: number
}

interface Walk {
  /** the tree's points, each before all that hangs below it */
  order: number[]
  /** a point's place in `order` */
  place: number[]
  /** how many points hang below a point, itself included: they follow it in `order` */
  size: number[]
  /** the arrow a point hangs by (-1 for the first) */
  by: number[]
}

const slack = (e: Arrow, at: readonly number[]): number => at[e.to] - at[e.from] - e.min

class Tree {
  /** each point's arrows that are in the tree */
  private readonly own: number[][]

  constructor(
    private readonly arrows: readonly Arrow[],
    readonly at: number[]
  ) {
    this.own = at.map(() => [])
    this.grow()
  }

  private other(arrow: number, point: number): number {
    const e = this.arrows[arrow]
    return e.from === point ? e.to : e.from
  }

  private link(arrow: number): void {
    this.own[this.arrows[arrow].from].push(arrow)
    this.own[this.arrows[arrow].to].push(arrow)
  }

  /** The first tree: from point 0 over arrows with nothing to spare; where none is left, the tree slides up to the nearest. */
  private grow(): void {
    const all: number[][] = this.at.map(() => [])
    this.arrows.forEach((e, i) => {
      all[e.from].push(i)
      all[e.to].push(i)
    })
    const held = new Set<number>([0])
    const spread = (from: Iterable<number>): void => {
      const todo = [...from]
      for (let p = todo.pop(); p !== undefined; p = todo.pop()) {
        for (const i of all[p]) {
          const q = this.other(i, p)
          if (held.has(q) || slack(this.arrows[i], this.at) !== 0) continue
          held.add(q)
          this.link(i)
          todo.push(q)
        }
      }
    }
    spread([0])
    while (held.size < this.at.length) {
      const out = this.arrows.filter((e) => held.has(e.from) !== held.has(e.to))
      if (out.length === 0) return
      const near = out.reduce((b, e) => (slack(e, this.at) < slack(b, this.at) ? e : b))
      const by = held.has(near.from) ? slack(near, this.at) : -slack(near, this.at)
      for (const p of held) this.at[p] += by
      spread(held)
    }
  }

  walk(): Walk {
    const n = this.at.length
    const w: Walk = { order: [], place: new Array<number>(n).fill(-1), size: new Array<number>(n).fill(1), by: new Array<number>(n).fill(-1) }
    const todo = [0]
    for (let p = todo.pop(); p !== undefined; p = todo.pop()) {
      w.place[p] = w.order.length
      w.order.push(p)
      for (const i of this.own[p]) {
        const q = this.other(i, p)
        if (i === w.by[p]) continue
        w.by[q] = i
        todo.push(q)
      }
    }
    for (let i = w.order.length - 1; i > 0; i--) {
      const p = w.order[i]
      w.size[this.other(w.by[p], p)] += w.size[p]
    }
    return w
  }

  /** Cuts the part under `p` loose and slides it (`down` or up) to the next arrow that stops it. False when none does. */
  swap(p: number, w: Walk, down: boolean): number | undefined {
    const inPart = (q: number): boolean => w.place[q] >= w.place[p] && w.place[q] < w.place[p] + w.size[p]
    let stop = -1
    let room = Number.POSITIVE_INFINITY
    this.arrows.forEach((e, i) => {
      // sliding down uses up what its own arrows out have to spare; sliding up, what the arrows into it have
      if (inPart(e.from) !== down || inPart(e.to) === down) return
      const s = slack(e, this.at)
      if (s < room) [stop, room] = [i, s]
    })
    if (stop < 0) return undefined
    for (const q of w.order.slice(w.place[p], w.place[p] + w.size[p])) this.at[q] += down ? room : -room
    const cut = w.by[p]
    for (const q of [this.arrows[cut].from, this.arrows[cut].to]) this.own[q] = this.own[q].filter((i) => i !== cut)
    this.link(stop)
    return room
  }
}

/** What sliding each part by one step down costs, by the part's first point. */
function costs(arrows: readonly Arrow[], w: Walk): number[] {
  const c = w.place.map(() => 0)
  for (const e of arrows) {
    c[e.to] += e.w
    c[e.from] -= e.w
  }
  for (let i = w.order.length - 1; i > 0; i--) {
    const p = w.order[i]
    const e = arrows[w.by[p]]
    c[e.from === p ? e.to : e.from] += c[p]
  }
  return c
}

/** The part whose slide saves the most (`first`: the first that saves at all, which cannot go in circles), and which way. */
function best(arrows: readonly Arrow[], w: Walk, first: boolean): { p: number; down: boolean } | undefined {
  const c = costs(arrows, w)
  let out: { p: number; down: boolean; saves: number; by: number } | undefined
  for (const p of w.order.slice(1)) {
    const down = arrows[w.by[p]].to === p
    const saves = down ? -c[p] : c[p]
    if (saves <= 0) continue
    const better = out === undefined || (first ? w.by[p] < out.by : saves > out.saves)
    if (better) out = { p, down, saves, by: w.by[p] }
  }
  return out
}

/** Still slides in a row before the careful rule takes over. */
const STILL = 40

/** The rows. `start` is any position of the things that keeps every gap; thing 0 has every other one at or below it. */
export function solveRows(start: readonly number[], gaps: readonly RowGap[], pulls: readonly RowPull[]): RowsSolved {
  const at = [...start]
  const arrows: Arrow[] = gaps.map((g) => ({ from: g.a, to: g.b, min: g.min, w: 0 }))
  for (const p of pulls) {
    const above = at.push(Math.min(start[p.a], start[p.b])) - 1
    arrows.push({ from: above, to: p.a, min: 0, w: p.w }, { from: above, to: p.b, min: 0, w: p.w })
  }
  const tree = new Tree(arrows, at)
  let w = tree.walk()
  let still = 0
  for (let left = 20 * at.length; left > 0; left--) {
    const next = best(arrows, w, still > STILL)
    const moved = next === undefined ? undefined : tree.swap(next.p, w, next.down)
    if (moved === undefined) break
    still = moved === 0 ? still + 1 : 0
    w = tree.walk()
  }
  const n = start.length
  const parts = w.order.slice(1).map((p) => w.order.slice(w.place[p], w.place[p] + w.size[p]).filter((q) => q < n))
  return { at: at.slice(0, n).map((y) => y - at[0]), parts: parts.filter((s) => s.length > 0) }
}
