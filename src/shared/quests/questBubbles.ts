// shared/quests/questBubbles.ts — zone bubbles for the grouped graph (the mockup's v4 rules). Pure.
//
// A bubble is the union of its nodes' padded boxes plus bridges across the gap between two adjacent
// nodes of the same zone (next column over, or the same column at most two rows apart). A bridge is
// laid only when it crosses no other node and no other zone's bubble, so bubbles never overlap each
// other or a foreign node; padded boxes cannot either, because the layout spaces rows and columns
// wider than two paddings. Each label sits in the top band of its bubble's topmost box, which nothing
// foreign covers.

export interface Rect {
  x1: number
  y1: number
  x2: number
  y2: number
}

/** A bubble piece: a node's padded box (rounded corners) or a bridge (square). */
export interface QuestBubbleRect extends Rect {
  node: boolean
}

export interface QuestBubble {
  zone: string
  rects: QuestBubbleRect[]
  /** the graph nodes inside it */
  keys: string[]
  /** where the zone name goes: left/top of its own band, at most `maxWidth` wide */
  label: { x: number; y: number; maxWidth: number }
}

export interface BubbleMetrics {
  NW: number
  NH: number
  BP: number
  BT: number
}

interface Sized {
  x: number
  y: number
  w: number
  h: number
}

interface Box extends Sized {
  key: string
  col: number
  row: number
}

const toRect = (b: Sized): Rect => ({ x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y + b.h })

interface Group {
  zone: string
  keys: string[]
  rects: QuestBubbleRect[]
}

export const rectsHit = (a: Rect, b: Rect): boolean => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2

const padded = (b: Box, m: BubbleMetrics): QuestBubbleRect => ({
  x1: b.x - m.BP,
  y1: b.y - m.BT,
  x2: b.x + m.NW + m.BP,
  y2: b.y + b.h + m.BP,
  node: true
})

/** The bridge two same-zone neighbours would share, with its sort weight (closer first); none when not adjacent. */
function bridgeOf(a: Box, b: Box, m: BubbleMetrics): [number, QuestBubbleRect] | undefined {
  const A = padded(a, m)
  const B = padded(b, m)
  // the same column up to two rows apart (one empty slot between): the guards refuse it across
  // anything foreign; a longer one would draw a tall empty stripe through unrelated steps
  if (a.col === b.col && Math.abs(a.row - b.row) <= 2.01) {
    const [T, U] = A.y1 < B.y1 ? [A, B] : [B, A]
    return [Math.abs(a.row - b.row), { x1: T.x1, x2: T.x2, y1: T.y2 - 12, y2: U.y1 + 12, node: false }]
  }
  if (Math.abs(a.col - b.col) !== 1) return undefined
  const [L, R] = a.col < b.col ? [A, B] : [B, A]
  const y1 = Math.max(L.y1, R.y1)
  const y2 = Math.min(L.y2, R.y2)
  if (y2 - y1 < 30) return undefined
  return [1 + Math.abs(a.row - b.row), { x1: L.x2 - 12, x2: R.x1 + 12, y1, y2, node: false }]
}

interface Candidate {
  weight: number
  a: string
  b: string
  rect: QuestBubbleRect
}

function candidates(zoned: readonly Box[], zones: ReadonlyMap<string, string | undefined>, m: BubbleMetrics): Candidate[] {
  const out: Candidate[] = []
  zoned.forEach((a, i) => {
    for (const b of zoned.slice(i + 1)) {
      if (zones.get(a.key) !== zones.get(b.key)) continue
      const br = bridgeOf(a, b, m)
      if (br) out.push({ weight: br[0], a: a.key, b: b.key, rect: br[1] })
    }
  })
  return out.sort((x, y) => x.weight - y.weight)
}

function labelOf(gr: Group, m: BubbleMetrics): QuestBubble['label'] {
  const top = gr.rects.filter((r) => r.node).sort((p, q) => p.y1 - q.y1 || p.x1 - q.x1)[0]
  return { x: top.x1 + 9, y: top.y1 + 3, maxWidth: m.NW }
}

/** Bubbles for every zoned node; `used` boxes (the used-by column) count as foreign nodes. */
export function zoneBubbles(
  boxes: readonly Box[],
  zones: ReadonlyMap<string, string | undefined>,
  used: readonly Sized[],
  m: BubbleMetrics
): QuestBubble[] {
  const solid: { key: string | null; r: Rect }[] = boxes.map((b) => ({ key: b.key, r: toRect(b) }))
  for (const u of used) solid.push({ key: null, r: toRect(u) })
  const zoned = boxes.filter((b) => zones.get(b.key))
  const grp = new Map<string, Group>(zoned.map((b) => [b.key, { zone: zones.get(b.key) ?? '', keys: [b.key], rects: [padded(b, m)] }]))
  for (const c of candidates(zoned, zones, m)) {
    const ga = grp.get(c.a)
    const gb = grp.get(c.b)
    if (!ga || !gb || ga === gb) continue
    const mine = new Set([...ga.keys, ...gb.keys])
    if (solid.some((o) => (o.key === null || !mine.has(o.key)) && rectsHit(o.r, c.rect))) continue
    if ([...new Set(grp.values())].some((o) => o !== ga && o !== gb && o.rects.some((r) => rectsHit(r, c.rect)))) continue
    const merged: Group = { zone: ga.zone, keys: [...ga.keys, ...gb.keys], rects: [...ga.rects, ...gb.rects, c.rect] }
    for (const k of merged.keys) grp.set(k, merged)
  }
  return [...new Set(grp.values())].map((gr) => ({ zone: gr.zone, rects: gr.rects, keys: gr.keys, label: labelOf(gr, m) }))
}
