// shared/quests/questEarlier.ts - "Expand earlier quests" (owner 2026-12-16: "we need a "expand all prior uncompleted
// quests" type of button too"). Pure.
//
// Every quest box on a quest's graph is work before it (the "Next" boxes are no nodes), so the button opens each box whose
// quest is not done, then the boxes that brings into view, down to the graph's depth limit. A finished quest stays shut. A
// box the player shut by hand stays shut until the button is pressed again, and one they opened stays open. A box that
// opens on nothing (the depth limit, a page with no steps) is left shut and never counted.
//
// The count is of the boxes a press would open now; with none left the press folds them all back. The choice is one for
// every quest page (questViewPrefs.ts `expandEarlier`, beside Hide complete); which boxes were opened or shut by hand is
// the page's own state (questGraphView.ts).

import type { QuestGraph, QuestGraphNode } from './questGraphTypes'

type Open = Readonly<Record<string, boolean>>

/** What the button reads: the boxes a press would open, and the unfinished ones open now. */
export interface QuestEarlier {
  shut: string[]
  open: string[]
}

export interface QuestEarlierAsk {
  /** boxes (and recipes) opened by hand */
  open: Open
  /** boxes shut by hand while the choice was on */
  shut: Open
  /** the choice */
  expand: boolean
}

/** A quest's box still to do. */
const unfinished = (n: QuestGraphNode): boolean => n.kind === 'quest' && n.quest !== undefined && n.state === 'todo'

/** Opened on nothing: the depth limit cut it, or its quest has no steps to draw. */
const empty = (n: QuestGraphNode): boolean => n.open && n.kids.length === 0

/** The graph with the choice applied (`build` draws it for a set of open nodes), and what the button reads. */
export function questWithEarlier(build: (open: Record<string, boolean>) => QuestGraph, x: QuestEarlierAsk): { graph: QuestGraph; earlier: QuestEarlier } {
  let open: Record<string, boolean> = { ...x.open }
  let graph = build(open)
  const dead = new Set<string>()
  // each round opens one level more; a box never opens twice, so the rounds end
  for (let more = x.expand; more; ) {
    for (const n of graph.nodes) if (unfinished(n) && empty(n) && !x.open[n.key]) dead.add(n.key)
    const add = graph.nodes.filter((n) => unfinished(n) && !n.open && !dead.has(n.key) && !x.shut[n.key]).map((n) => n.key)
    more = add.length > 0 || Object.keys(open).some((k) => dead.has(k))
    if (!more) break
    open = Object.fromEntries([...Object.keys(open), ...add].filter((k) => !dead.has(k)).map((k) => [k, true]))
    graph = build(open)
  }
  const boxes = graph.nodes.filter((n) => unfinished(n) && !dead.has(n.key))
  return { graph, earlier: { shut: boxes.filter((n) => !n.open).map((n) => n.key), open: boxes.filter((n) => n.open && !empty(n)).map((n) => n.key) } }
}

/** One press: open what is shut, else fold everything back. The page's hand marks go with it; recipes stay as they are. */
export function questEarlierPress(e: QuestEarlier, open: Open): { expand: boolean; open: Record<string, boolean>; shut: Record<string, boolean> } {
  if (e.shut.length > 0) return { expand: true, open: { ...open }, shut: {} }
  return { expand: false, open: Object.fromEntries(Object.entries(open).filter(([k]) => !k.startsWith('q:'))), shut: {} }
}

/** A node folded open or shut by hand (`isOpen`: how it is drawn now): a box the button opened is marked shut. */
export function questHandToggle(s: { open: Open; shut: Open }, key: string, isOpen: boolean): { open: Record<string, boolean>; shut: Record<string, boolean> } {
  const open = Object.fromEntries(Object.entries(s.open).filter(([k]) => k !== key))
  const shut = Object.fromEntries(Object.entries(s.shut).filter(([k]) => k !== key))
  if (!isOpen) open[key] = true
  else if (key.startsWith('q:')) shut[key] = true
  return { open, shut }
}
