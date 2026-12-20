// quests/QuestGraphChart.tsx — the step graph (the mockup's `renderGraph`): node buttons placed over an
// SVG of curved edges, from layoutQuestGraph. Full height, no inner vertical scroll (requirement: the
// chart extends as far down as it needs); it scrolls sideways only when the layout is wider than the
// pane. A "Next: uses this reward" column right of each final step names the quests that need its
// reward (shared/quests/questNextChain.ts): the name opens that quest, the plan button adds it to the
// plan in place (owner, relayed 2026-12-02: "I shouldn't have to exit the plan to go look at the next
// quest in the chain"); a quest two final steps lead to is one box with an edge from each. The name
// shows the quest's first reward's item card on hover (owner, relayed 2026-12-02: "Hovering over these
// should maybe show the item?"); the box keeps the "Open <quest>" words hover around it.
// The empty background pans the graph by dragging, both ways, like grabbing a map (owner, 2026-12-10;
// lib/useDragScroll.ts): sideways the pane, up and down the page; the boxes are stops (DRAG_SCROLL_STOP).

import { type JSX, type RefObject, memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Box } from '@mui/material'
import { DRAG_SCROLL_STOP, DRAG_SCROLL_SX } from '../../lib/dragScroll'
import { useDragScroll } from '../../lib/useDragScroll'
import type { QuestGraph, QuestNodeState } from '@shared/quests/questGraphTypes'
import { layoutQuestGraph, type QuestLayout, type QuestLayoutEdge, type QuestLayoutUsed } from '@shared/quests/questLayout'
import type { QuestNextLink } from '@shared/quests/questNextChain'
import { QuestItemCardOn } from './QuestItemText'
import { QuestPlanToggle } from './QuestPlanButton'
import { planDots, questKeepPlace, questTabOrder, scrollToShow } from '@shared/quests/questGraphView'
import type { QuestColors } from './questColors'
import { QuestGraphBubbles } from './QuestGraphBubbles'
import { linkKeyOf, QUEST_LIT_SX, QuestGraphTip, QuestLitLines, useQuestLinkHover, type QuestShowTip } from './QuestGraphHover'
import { QuestGraphNodeBox } from './QuestGraphNode'
import { questEdgePath } from './questEdgePath'
import { useQuestMarkColors } from './questMarkColors'
import { useGraphMarks } from './questMarksUi'
import { useQuestPanelView } from './questPanelContext'
import { useQuestGuideFocusKey } from './questGuideFocus'
import { useWaysOnDone } from './QuestWayLines'

export interface QuestGraphChartProps {
  graph: QuestGraph
  /** the pane's inner width (0 until measured) */
  width: number
  grouped: boolean
  /** the next quests in the chain, each beside the final steps it comes from */
  next: readonly QuestNextLink[]
  usedByName: (page: string) => string
  /** the item a next quest's name shows the card of (its first reward), or undefined */
  usedByReward: (page: string) => string | undefined
  /** open a source's "+N more" in place */
  onExpandNext: (via: string) => void
  plan: readonly string[] | undefined
  colors: QuestColors
  onNode: (key: string) => void
  onOpenQuest: (page: string) => void
}

const SATISFIED = new Set<QuestNodeState>(['done', 'held', 'met'])

function Edges({ edges, graph, colors: c, width, height }: { edges: readonly QuestLayoutEdge[]; graph: QuestGraph; colors: QuestColors; width: number; height: number }): JSX.Element {
  const stroke = (e: QuestLayoutEdge): string => {
    if (e.kind === 'usedBy') return c.edgeUsed
    const kid = graph.byKey.get(e.from)
    return kid !== undefined && SATISFIED.has(kid.state) ? c.edgeDone : c.edge
  }
  return (
    <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }} aria-hidden data-edges>
      {edges.map((e) => (
        <path key={`${e.from}>${e.to}`} d={questEdgePath(e)} fill="none" stroke={stroke(e)} strokeWidth={1.5} strokeDasharray={e.kind === 'usedBy' ? '4 3' : undefined} />
      ))}
    </svg>
  )
}

/** "Next: uses this reward": the next quest's name (opens it) and the plan button (adds it in place). */
function UsedByBox({ u, name, reward, colors: c, onOpen }: { u: QuestLayoutUsed; name: string; reward: string | undefined; colors: QuestColors; onOpen: (page: string) => void }): JSX.Element {
  const line = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const
  return (
    <Box
      {...DRAG_SCROLL_STOP}
      data-testid="quest-used-by"
      data-page={u.page}
      {...linkKeyOf('used:' + u.page)}
      // the "Open <quest>" words hover answers on the box; the name itself shows the reward's item card
      title={`Open ${name}`}
      sx={{
        position: 'absolute',
        left: u.x,
        top: u.y,
        width: u.w,
        height: u.h,
        boxSizing: 'border-box',
        border: `1px solid ${c.gold}`,
        boxShadow: `inset 0 0 0 2px ${c.ground}, inset 0 0 0 3px ${c.gold}73`,
        borderRadius: '7px',
        bgcolor: c.paper,
        color: 'text.primary',
        px: 1,
        py: '5px',
        m: 0
      }}
    >
      <Box sx={{ ...line, fontSize: 11, lineHeight: '16px', color: 'text.secondary' }}>Next: uses this reward</Box>
      <QuestItemCardOn item={reward}>
      <Box
        component="button"
        type="button"
        onClick={() => onOpen(u.page)}
        aria-label={`${name}: open that quest`}
        title={reward === undefined ? `Open ${name}` : ''}
        data-testid="quest-used-by-open"
        data-item={reward}
        sx={{ ...line, display: 'block', width: '100%', p: 0, m: 0, border: 0, bgcolor: 'transparent', color: 'inherit', font: 'inherit', fontSize: 13, lineHeight: '19px', fontWeight: 600, textAlign: 'left', cursor: 'pointer', '&:hover': { textDecoration: 'underline' }, '&:focus-visible': { outline: `2px solid ${c.gold}`, outlineOffset: '1px' } }}
      >
        {name}
      </Box>
      </QuestItemCardOn>
      <QuestPlanToggle page={u.page} name={name} compact testId="quest-used-by-plan" />
    </Box>
  )
}

/** "+N more" in the next-quest column: opens the rest of that source's boxes in place. */
function MoreBox({ u, colors: c, onExpand }: { u: QuestLayoutUsed; colors: QuestColors; onExpand: () => void }): JSX.Element {
  return (
    <Box
      component="button"
      type="button"
      onClick={onExpand}
      data-testid="quest-used-by-more"
      {...linkKeyOf(`used:more:${u.from[0] ?? ''}`)}
      aria-label={`Show ${String(u.more ?? 0)} more quests that use this reward`}
      sx={{ position: 'absolute', left: u.x, top: u.y, width: u.w, height: u.h, boxSizing: 'border-box', border: `1px dashed ${c.gold}`, borderRadius: '7px', bgcolor: 'transparent', color: c.gold, font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer', '&:focus-visible': { outline: `2px solid ${c.gold}`, outlineOffset: '1px' } }}
    >
      +{u.more ?? 0} more
    </Box>
  )
}

/** On a panel opening on a node, scroll the pane so that node sits left of the panel. */
function useKeepInView(pane: RefObject<HTMLDivElement | null>, lay: QuestLayout, nodeKey: string | null, room: number): void {
  useEffect(() => {
    const el = pane.current
    const box = nodeKey === null ? undefined : lay.byKey.get(nodeKey)
    if (el === null || box === undefined) return
    const r = el.getBoundingClientRect()
    // only a panel docked on the right covers the pane's right side (below or full width: room 0)
    const panelLeft = room > 0 ? window.innerWidth - room : Number.POSITIVE_INFINITY
    el.scrollLeft = scrollToShow({ boxX: box.x, boxW: box.w, scrollLeft: el.scrollLeft, paneLeft: r.left, paneRight: r.right, panelLeft })
  }, [pane, lay, nodeKey, room])
}

/**
 * The player's place kept when steps come or go (a quest box opened or folded, "Expand earlier quests", Hide complete): the
 * new columns come in on the LEFT, so the pane would show other steps under the same scroll. The step box last clicked
 * stays where it is on screen, across and down; else the step nearest the pane's middle keeps its column, and the page
 * does not move (the button pressed is above the graph). Before paint, so nothing jumps.
 */
function useKeepPlace(pane: RefObject<HTMLDivElement | null>, lay: QuestLayout): void {
  const last = useRef<QuestLayout>(lay)
  useLayoutEffect(() => {
    const was = last.current
    last.current = lay
    const el = pane.current
    if (el === null || was === lay || (was.nodes.length === lay.nodes.length && was.nodes.every((n) => lay.byKey.has(n.key)))) return
    const clicked = document.activeElement?.closest<HTMLElement>('[data-testid="quest-node"]')
    const held = clicked !== null && clicked !== undefined && el.contains(clicked) ? clicked.dataset.key : undefined
    const move = questKeepPlace(was, lay, { held, middle: el.scrollLeft + el.clientWidth / 2 })
    el.scrollLeft += move.dx
    const page = el.closest<HTMLElement>('[data-testid="app-content"]')
    if (page !== null) page.scrollTop += move.dy
  }, [pane, lay])
}

export const QuestGraphChart = memo(function QuestGraphChart(p: QuestGraphChartProps): JSX.Element {
  const { graph, width, grouped, next, colors: c } = p
  const waysOnDone = useWaysOnDone()
  const lay = useMemo(() => layoutQuestGraph(graph, { availWidth: width > 0 ? width - 2 : 1000, grouped, next, waysOnDone }), [graph, width, grouped, next, waysOnDone])
  const order = useMemo(() => questTabOrder(lay), [lay])
  const pane = useRef<HTMLDivElement>(null)
  const boxes = useRef<HTMLDivElement>(null)
  const lit = useRef<SVGGElement>(null)
  const tip = useRef<QuestShowTip | null>(null)
  useQuestLinkHover(boxes, lit, tip, lay)
  const pan = useDragScroll(pane)
  const panel = useQuestPanelView()
  const marks = useGraphMarks(graph)
  const markColors = useQuestMarkColors()
  // the step a Wiki guide Checklist line rang (questGuideFocus.ts), when no step panel is open
  const guideKey = useQuestGuideFocusKey()
  useKeepPlace(pane, lay)
  useKeepInView(pane, lay, panel.nodeKey ?? guideKey, panel.room)
  // with the panel open on the right, room so the last column can scroll clear of it (its width as dragged)
  const room = panel.open && panel.room > 0 && lay.width > width - panel.room ? panel.room : 0
  return (
    <Box ref={pane} data-testid="quest-graph" onPointerDown={pan.onPointerDown} sx={{ ...DRAG_SCROLL_SX, overflowX: 'auto', overflowY: 'hidden', border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: c.ground }}>
      <Box ref={boxes} sx={{ position: 'relative', width: lay.width + room, height: lay.height, ...QUEST_LIT_SX }}>
        <QuestGraphBubbles bubbles={lay.bubbles} width={lay.width} height={lay.height} colors={c} />
        <Edges edges={lay.edges} graph={graph} colors={c} width={lay.width} height={lay.height} />
        {order.map((key) => {
          const n = graph.byKey.get(key)
          const box = lay.byKey.get(key)
          if (n === undefined || box === undefined) return null
          const mk = marks.get(key)
          return <QuestGraphNodeBox key={key} node={n} box={box} colors={c} markColors={markColors} {...(mk === undefined ? {} : { marks: mk })} dots={planDots(n.qs, p.plan)} plan={p.plan} onClick={p.onNode} />
        })}
        {lay.usedBy.map((u) =>
          u.more === undefined ? (
            <UsedByBox key={u.page} u={u} name={p.usedByName(u.page)} reward={p.usedByReward(u.page)} colors={c} onOpen={p.onOpenQuest} />
          ) : (
            <MoreBox key={`more:${u.from.join('|')}`} u={u} colors={c} onExpand={() => p.onExpandNext(u.via ?? '')} />
          )
        )}
        <QuestLitLines layer={lit} width={lay.width} height={lay.height} />
      </Box>
      <QuestGraphTip show={tip} />
    </Box>
  )
})
