// shared/quests/questLinks.ts - a box's own lines on the quest graph (owner 2026-12-16: "hovering over an item should show
// incoming and outgoing connections highlighted, incoming maybe yellow or orange and outgoing green?"). Pure.
//
// A line runs left to right, from what a step needs to the step. So the lines INTO a box come from what it needs, the
// lines OUT of it go to what it is for (a final step's dashed line to a next quest too). Direct lines only.

import type { QuestLayoutEdge } from './questLayout'

export interface QuestLinks {
  /** lines from what the box needs */
  into: QuestLayoutEdge[]
  /** lines to what the box is for */
  out: QuestLayoutEdge[]
}

/** Every box's own lines, by the key its lines name it with. Worked out once per layout, so a hover only looks it up. */
export function questLinks(edges: readonly QuestLayoutEdge[]): Map<string, QuestLinks> {
  const of = new Map<string, QuestLinks>()
  const at = (key: string): QuestLinks => {
    const had = of.get(key)
    if (had !== undefined) return had
    const none: QuestLinks = { into: [], out: [] }
    of.set(key, none)
    return none
  }
  for (const e of edges) {
    at(e.to).into.push(e)
    at(e.from).out.push(e)
  }
  return of
}

interface Area {
  left: number
  top: number
  right: number
  bottom: number
}

/** Px between the box and its hover words: past the ring and the tag a linked box wears. */
const TIP_GAP = 14

/**
 * Where a box's hover words go, in window pixels: above or below it, the side fewer of its own lines head to (below when
 * even), never over the box; the other side when they do not fit there. Centred on the box and kept inside the window.
 */
export function questTipPlace(box: Area, tip: { w: number; h: number }, links: QuestLinks | undefined, win: { w: number; h: number }): { left: number; top: number; side: 'above' | 'below' } {
  // a line that skips columns heads to where it passes the column beside the box, not straight to its far end
  const slopes = [...(links?.into ?? []).map((e) => (e.via?.at(-1)?.y ?? e.y1) - e.y2), ...(links?.out ?? []).map((e) => (e.via?.[0]?.y ?? e.y2) - e.y1)]
  const up = slopes.filter((d) => d < 0).length
  const down = slopes.filter((d) => d > 0).length
  const room = { above: box.top - TIP_GAP - tip.h >= 0, below: box.bottom + TIP_GAP + tip.h <= win.h }
  const want = down > up ? 'above' : 'below'
  const other = want === 'above' ? 'below' : 'above'
  const side = room[want] || !room[other] ? want : other
  const left = Math.max(4, Math.min(win.w - tip.w - 4, (box.left + box.right) / 2 - tip.w / 2))
  return { left, top: side === 'above' ? box.top - TIP_GAP - tip.h : box.bottom + TIP_GAP, side }
}
