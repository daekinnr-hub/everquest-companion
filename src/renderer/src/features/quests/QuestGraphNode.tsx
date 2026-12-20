// quests/QuestGraphNode.tsx — one step box on the graph (the mockup's `.nd`): three fixed lines (kind,
// name, place), the Done box top right with the state word left of it, the faction / danger badges and
// plan dots bottom right. The node is a positioned holder: the button (opens the panel) and the Done
// box are siblings in it, so a tick never opens the panel and the box is its own control.
//
// LOOK (the legend's marks, questLegend.ts; colours the player's, shapes fixed): a solid bar down the
// left for a hand-in, a striped bar for a kill, a dashed border for a faction gate, a double border for
// a quest, a coin border; done a tinted fill, held / met a solid border, ready a ring. LOUD MARKS read
// from the node itself (plan D20): a step that lowers a faction wears a bar along its bottom edge, a
// step with a danger a dashed ring outside it; both also show their icon in the badge row.

import { type JSX, memo } from 'react'
import { Box } from '@mui/material'
import type { QuestGraphNode, QuestNodeState } from '@shared/quests/questGraphTypes'
import type { QuestLayoutNode } from '@shared/quests/questLayout'
import { mixHex, nodeMoreText, questNodeName, questNodeTitle, splitCount } from '@shared/quests/questGraphView'
import { questNodeHave } from '@shared/quests/questHeld'
import { QUEST_DIM_TEXT, questNodeFinished, type QuestMarkColors } from '@shared/quests/questLegend'
import { caredHurts, NO_MARKS, questBadgeRoom, questMarkBadges, questMarkWords, type QuestNodeMarks } from '@shared/quests/questMarks'
import { questNodeItems } from '@shared/quests/questItemCard'
import { questMakeWords, questNodeTally, questTakesLines, questYieldsLine } from '@shared/quests/questTakes'
import type { QuestEvidence } from '@shared/quests/types'
import { planColor, type QuestColors } from './questColors'
import { QUEST_DONE_BOX, QuestDoneCheck } from './QuestDoneCheck'
import { questHeldWords } from './questHeldUi'
import { questAwayBadge, questAwayLine } from '@shared/quests/questAway'
import { QUEST_AWAY_COLOR, questAwayTime } from './QuestAwayTag'
import { QuestItemText } from './QuestItemText'
import { QuestNodeBadges } from './QuestNodeMarks'
import { QuestWayBoxLines, useWayChipRoom } from './QuestWayLines'
import { QuestPlanToggle } from './QuestPlanButton'
import { useQuestStepView } from './questStepContext'
import { linkKeyOf } from './QuestGraphHover'
import { QUEST_GUIDE_FOCUS_SX, useQuestGuideRing } from './questGuideFocus'
import { DRAG_SCROLL_STOP } from '../../lib/dragScroll'

const LINE = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const

/** The state word top right, left of the Done box (which says done itself). */
const BADGE: Record<QuestNodeState, string> = { done: '', held: 'held', met: 'met', ready: 'ready', todo: '' }

/** Room the Done box takes at the top right (its 14 px, the 6 px inset, a 4 px gap), and the badge word's. */
const CHECK_ROOM = 6 + QUEST_DONE_BOX + 4
const BADGE_ROOM = 34
const DOT = 11

/** Border and fill by kind (the reward tinted gold). */
function kindLook(n: QuestGraphNode, c: QuestColors, m: QuestMarkColors): Record<string, unknown> {
  const s: Record<string, unknown> = { borderColor: n.kind === 'item' ? mixHex(c.paper, m.item, 0.3) : c.line, bgcolor: c.paper }
  if (n.kind === 'gate') Object.assign(s, { borderStyle: 'dashed', borderColor: m.gate })
  if (n.kind === 'coin') s.borderColor = m.coin
  if (n.kind === 'quest') Object.assign(s, { borderColor: m.quest, boxShadow: `inset 0 0 0 2px ${c.ground}, inset 0 0 0 3px ${m.quest}73` })
  if (n.depth === 0) Object.assign(s, { borderColor: m.quest, bgcolor: c.rootFill })
  return s
}

/** The state over the kind's look. */
function lookOf(n: QuestGraphNode, c: QuestColors, m: QuestMarkColors): Record<string, unknown> {
  const s = kindLook(n, c, m)
  if (n.state === 'done') Object.assign(s, { bgcolor: c.doneFill, borderColor: `${m.done}b3` })
  if (n.state === 'held' || n.state === 'met') s.borderColor = m.held
  if (n.state === 'ready') s.boxShadow = `0 0 0 2px ${n.fetch === undefined ? m.ready : QUEST_AWAY_COLOR}`
  // held, but not on you: yellow, never the held green (owner 2026-12-08: "make it like YELLOW with IN bank")
  if (n.away !== undefined) s.borderColor = QUEST_AWAY_COLOR
  // finished: the text steps back (border, state word, Done box and marks keep their strength)
  if (questNodeFinished(n.state)) Object.assign(s, { '& .qn-k, & .qn-p': { color: QUEST_DIM_TEXT.sub }, '& .qn-b, & .qn-c': { color: QUEST_DIM_TEXT.title } })
  return s
}

/** The bar down the left edge: solid for a hand-in or combine, striped for a kill. */
function KindBar({ kind, m }: { kind: QuestGraphNode['kind']; m: QuestMarkColors }): JSX.Element | null {
  if (kind !== 'hand' && kind !== 'kill' && kind !== 'combine') return null
  const bg = kind === 'kill' ? `repeating-linear-gradient(180deg, ${m.kill} 0 4px, transparent 4px 7px)` : m.hand
  return <Box component="span" aria-hidden data-bar={kind} sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: bg }} />
}

export interface QuestGraphNodeProps {
  node: QuestGraphNode
  box: QuestLayoutNode
  colors: QuestColors
  /** the legend's colours (the player's picks) */
  markColors: QuestMarkColors
  /** the step's faction and danger marks */
  marks?: QuestNodeMarks
  /** plan colour slots of the plan quests this step serves */
  dots: readonly number[]
  plan: readonly string[] | undefined
  onClick: (key: string) => void
}

function Dots({ dots, plan, colors }: { dots: readonly number[]; plan: readonly string[] | undefined; colors: QuestColors }): JSX.Element | null {
  if (dots.length === 0) return null
  return (
    <Box component="span" aria-hidden sx={{ position: 'absolute', right: 7, bottom: 9, display: 'flex', gap: '3px' }}>
      {dots.map((i) => (
        <Box component="i" key={i} title={plan?.[i]} sx={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', bgcolor: planColor(colors, i) }} />
      ))}
    </Box>
  )
}

/** The ONE gold count after the name (questNodeTally): "1 of 3 in hand" on a step taking several things, else have / need
 *  (or ×N). It never pushes the name out (owner 2026-12-16: the Orange Headband box had no name at all). */
function NameCount({ v, gold }: { v: { tally: { text: string; inHand: boolean }; have: string }; gold: string }): JSX.Element | null {
  if (v.tally.text === '') return null
  return (
    <Box component="span" className="qn-c" data-testid={v.tally.inHand ? 'quest-node-in-hand' : v.have === '' ? undefined : 'quest-node-have'} sx={{ flex: 'none', color: gold, fontSize: 11, ml: 0.5 }}>
      {v.tally.text}
    </Box>
  )
}

/** px the place line leaves free for a quest-first node's plan button */
const PLAN_CHIP_ROOM = 88

/** A quest-first node's sub-quest page, when it names one: such a node carries the plan button. */
const questFirst = (n: QuestGraphNode): string | undefined => (n.kind === 'quest' ? n.quest : undefined)

/** A quest to do first can join the plan from its node, without opening it (owner, relayed
 *  2026-12-02): the shared plan button, a sibling of the node's button like the Done box. */
function QuestFirstPlan({ n, up }: { n: QuestGraphNode; up: number }): JSX.Element | null {
  const page = questFirst(n)
  if (page === undefined) return null
  return (
    <Box sx={{ position: 'absolute', right: 6, bottom: 5 + up }}>
      <QuestPlanToggle page={page} name={n.lines[1] === '' ? page : n.lines[1]} compact testId="quest-node-plan" />
    </Box>
  )
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** What the node draws, worked out once: name and count, the hover and the accessible name, the room
 *  the badge row and plan dots take on the place line, and which loud marks it wears. */
function nodeView(n: QuestGraphNode, marks: QuestNodeMarks, dotCount: number, ev: QuestEvidence) {
  const [name, need] = splitCount(n.lines[1])
  const have = questNodeHave(n)
  const held = have !== '' && n.item !== undefined ? questHeldWords(n.item, n.have, ev).caption : ''
  const words = questMarkWords(marks)
  const make = questMakeWords(n)
  const dotsRoom = dotCount > 0 ? 7 + dotCount * DOT : 0
  return {
    name,
    have,
    tally: questNodeTally(n, { name, have, need }),
    // a step to do more than once says so before its kind line: "Make 2: give to Phin Esrinap"
    make,
    place: [n.lines[2], nodeMoreText(n.more)].filter((s) => s !== '').join(' · '),
    title: [questNodeTitle(n), questAwayLine(n, questAwayTime), held === '' ? '' : `Have ${have}: ${held}`, make === '' ? '' : capital(make), questYieldsLine(n), ...questTakesLines(n), ...words].filter((s) => s !== '').join('\n'),
    label: [questNodeName(n), ...words].join(', '),
    dotsRoom,
    placeRoom: dotsRoom + questBadgeRoom(questMarkBadges(marks)) + (questFirst(n) === undefined ? 0 : PLAN_CHIP_ROOM),
    hurts: caredHurts(marks).length > 0,
    danger: marks.danger !== undefined
  }
}

/** The state word at the top right and its colour: the place in yellow when held but not on you (owner 2026-12-08). */
function badgeOf(n: QuestGraphNode, m: QuestMarkColors): [string, string] {
  const away = questAwayBadge(n)
  if (away !== undefined) return [away, QUEST_AWAY_COLOR]
  return [BADGE[n.state], n.state === 'ready' ? m.ready : m.held]
}

export const QuestGraphNodeBox = memo(function QuestGraphNodeBox({ node: n, box, colors: c, markColors: m, marks = NO_MARKS, dots, plan, onClick }: QuestGraphNodeProps): JSX.Element {
  const v = nodeView(n, marks, dots.length, useQuestStepView().evidence)
  const [badge, badgeColor] = badgeOf(n, m)
  const ring = useQuestGuideRing<HTMLDivElement>(n.key)
  // the other ways' blue chips stand under the box's border, in its slot (QuestWayLines.tsx)
  const chips = useWayChipRoom(n)
  return (
    <Box
      ref={ring.ref}
      // a press on a step box never pans the graph (QuestGraphChart, lib/useDragScroll.ts)
      {...DRAG_SCROLL_STOP}
      data-testid="quest-node-box"
      data-key={n.key}
      {...linkKeyOf(n.key)}
      data-loud={v.hurts || v.danger ? 'true' : undefined}
      data-guide-focus={ring.rung ? 'true' : undefined}
      sx={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: '9px', ...(v.danger ? { outline: `2px dashed ${m.danger}`, outlineOffset: '2px' } : {}), ...(ring.rung ? QUEST_GUIDE_FOCUS_SX : {}) }}
    >
      <Box
        component="button"
        type="button"
        onClick={() => onClick(n.key)}
        aria-label={v.label}
        // the hover words, placed clear of the box's lines (QuestGraphHover.tsx); the browser's own tooltip sat on them
        data-tip={v.title}
        aria-description={v.title}
        data-testid="quest-node"
        data-key={n.key}
        data-kind={n.kind}
        data-state={n.state}
        data-zone={n.zone}
        sx={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: box.h - chips,
          boxSizing: 'border-box',
          border: '1px solid',
          borderRadius: '7px',
          px: 1,
          py: '5px',
          m: 0,
          cursor: 'pointer',
          textAlign: 'left',
          overflow: 'hidden',
          font: 'inherit',
          color: 'text.primary',
          '&:hover': { filter: 'brightness(1.12)' },
          '&:focus-visible': { outline: `2px solid ${c.gold}`, outlineOffset: '1px' },
          ...lookOf(n, c, m)
        }}
      >
        <KindBar kind={n.kind} m={m} />
        {/* the three lines and the marks keep their place in a box made taller by its other ways */}
        <Box component="span" sx={{ position: 'absolute', left: 0, right: 0, top: 0, height: box.mid * 2 - 2, px: 1, py: '5px', boxSizing: 'border-box' }}>
        <Box className="qn-k" sx={{ ...LINE, fontSize: 11, lineHeight: '16px', height: 16, pr: badge === '' ? `${String(CHECK_ROOM)}px` : `${String(CHECK_ROOM + BADGE_ROOM)}px`, color: 'text.secondary' }}>
          {v.make !== '' && <Box component="span" data-testid="quest-node-make" sx={{ color: c.gold }}>{`${capital(v.make)}: `}</Box>}
          {n.lines[0]}
        </Box>
        <Box className="qn-b" sx={{ display: 'flex', alignItems: 'baseline', fontSize: 13, lineHeight: '19px', height: 19, fontWeight: 600 }}>
          <Box component="span" sx={{ ...LINE, minWidth: 0 }}>
            <QuestItemText text={v.name} items={questNodeItems(n)} />
          </Box>
          <NameCount v={v} gold={c.gold} />
        </Box>
        <Box className="qn-p" sx={{ ...LINE, fontSize: 11, lineHeight: '16px', height: 16, color: 'text.secondary', pr: `${String(v.placeRoom)}px` }}>{v.place}</Box>
        {badge !== '' && (
          <Box component="span" aria-hidden sx={{ position: 'absolute', right: CHECK_ROOM, top: 4, fontSize: 11, lineHeight: '16px', color: badgeColor }}>
            {badge}
          </Box>
        )}
        <QuestNodeBadges marks={marks} colors={m} right={(v.dotsRoom > 0 ? v.dotsRoom : 6) + (questFirst(n) === undefined ? 0 : PLAN_CHIP_ROOM)} />
        <Dots dots={dots} plan={plan} colors={c} />
        </Box>
        {v.hurts && <Box component="span" aria-hidden data-testid="quest-node-hurts-bar" sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, bgcolor: m.hurts }} />}
      </Box>
      <QuestDoneCheck node={n} color={m.done} sx={{ position: 'absolute', right: 6, top: 6 }} />
      <QuestFirstPlan n={n} up={box.h - box.mid * 2} />
      <QuestWayBoxLines n={n} />
    </Box>
  )
})
