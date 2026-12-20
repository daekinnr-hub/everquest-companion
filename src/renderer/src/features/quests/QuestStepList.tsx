// quests/QuestStepList.tsx — the List and Tree views. The List (issue #40, 2026-12-17: "the checklist is
// backwards, with the end at the top and the start at the bottom"; owner: "have the LIST just be a list of steps (in
// order)"): every step once, numbered, in the order you do them (questStepOrder: a step's feeders before it, the
// final hand-in last), each row its verb line and place, like the wiki's checklist. The Tree (the List until then,
// the mockup's `renderTree`): the graph as an indented tree from the reward down, a node met again said once as
// "(shown above)". With Group by zone on, both draw the travel plan instead: zone headers ("N to do of M", the zone's level band), each step's verb line.
// Every row but a "(shown above)" repeat leads with its Done box (plan D22) and ends with the step's
// faction and danger marks in words (plan D20); a step that lowers a faction or carries a danger also
// wears a stripe down its left (solid: lowers, dashed: danger). A step with words to say ends in a `/say` chip that
// copies the game command (QuestSayCommands.tsx), beside the row's button, never inside it.

import { type JSX, type ReactNode, memo, useMemo } from 'react'
import { Box } from '@mui/material'
import type { QuestGraph, QuestGraphNode } from '@shared/quests/questGraphTypes'
import { questStepOrder, questTree, type QuestTreeItem } from '@shared/quests/questGraphView'
import { questNodeItems } from '@shared/quests/questItemCard'
import { questZoneGroups, type QuestZoneGroup } from '@shared/quests/questPlan'
import { questInHand, questMakeWords } from '@shared/quests/questTakes'
import { questZonesShort } from '@shared/quests/questZoneWords'
import { questNodeSays } from '@shared/quests/questSay'
import { QUEST_AFTER_GIVE_TITLE } from '@shared/quests/questOverlayView'
import { questAwayLine } from '@shared/quests/questAway'
import { QUEST_AWAY_COLOR, questAwayTime } from './QuestAwayTag'
import { QUEST_DIM_TEXT, questNodeFinished, type QuestMarkColors } from '@shared/quests/questLegend'
import { caredHurts, NO_MARKS, noteWords, type QuestNodeMarks } from '@shared/quests/questMarks'
import type { QuestColors } from './questColors'
import { QUEST_DONE_BOX, QuestDoneCheck } from './QuestDoneCheck'
import { QuestItemText } from './QuestItemText'
import { zoneTint } from './QuestGraphBubbles'
import { useQuestMarkColors } from './questMarkColors'
import { useGraphMarks } from './questMarksUi'
import { QuestRowMarks } from './QuestNodeMarks'
import { QuestSayCommands } from './QuestSayCommands'
import { QuestStepFlags } from './QuestEraMark'
import { QuestWayInline } from './QuestWayLines'
import { zoneBandFor } from './questPlaces'
import { PlanDotRow } from './QuestStepsParts'
import { QUEST_GUIDE_FOCUS_SX, useQuestGuideRing } from './questGuideFocus'
import { bandText, ZoneNameLink } from './questUi'

export interface QuestStepListProps {
  graph: QuestGraph
  /** the List (steps in doing order) or the Tree (from the reward down); Group by zone draws the same for both */
  view: 'list' | 'tree'
  grouped: boolean
  plan: readonly string[] | undefined
  colors: QuestColors
  onNode: (key: string) => void
}

/** The list's props plus the marks every row reads. */
interface ListCtx extends QuestStepListProps {
  marks: ReadonlyMap<string, QuestNodeMarks>
  m: QuestMarkColors
}

const ROW = { display: 'flex', gap: 0.75, alignItems: 'baseline', bgcolor: 'transparent', border: 0, py: '2px', px: 0, m: 0, cursor: 'pointer', color: 'text.primary', textAlign: 'left', font: 'inherit', '&:hover .ql-t': { textDecoration: 'underline' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } } as const

/** px per tree level, and at most this share of the list's width per level: ten levels (QUEST_TREE_MAX_LEVEL) take
 *  120 px on a normal window, and on a narrow one (the phone, the list only) never more than 30% of the row, so
 *  the step's words keep their room (owner, 2026-12-07: "let it go as deep as 10 levels"; it was 14 px for six). */
const INDENT_PX = 12
const INDENT_PCT = 3

/** A row's left padding at `level`, plus `extra` px (a percentage padding is of the list's width: every row's
 *  containing block is its full-width `li`). */
const listIndent = (level: number, extra = 0): string => `calc(min(${String(level * INDENT_PX)}px, ${String(level * INDENT_PCT)}%) + ${String(extra)}px)`

/** The state mark after the Done box: ready a gold dot, held / met a green tick (the box says done). */
function StateIcon({ n, m }: { n: QuestGraphNode; m: QuestMarkColors }): JSX.Element {
  // held but not on you, or ready with an input not on you: a yellow mark (owner 2026-12-08, "It's not in my hand it's in my bank")
  const away = questAwayLine(n, questAwayTime)
  const [mark, color] = away !== '' ? ['▲', QUEST_AWAY_COLOR] : n.state === 'ready' ? ['●', m.ready] : n.state === 'held' || n.state === 'met' ? ['✓', m.held] : ['', 'text.secondary']
  return (
    <Box component="span" aria-hidden title={mark === '' ? undefined : away !== '' ? away : n.state} sx={{ width: 14, flex: 'none', textAlign: 'center', color }}>
      {mark}
    </Box>
  )
}

/** A finished row's text steps back, as a finished node's does (its state mark, box and marks do not). */
const DIM_ROW = { '& .ql-t': { color: QUEST_DIM_TEXT.title }, '& .ql-s': { color: QUEST_DIM_TEXT.sub } } as const

/** A row: the Done box beside the row's button (never inside it), so a tick does not open the panel; `lead` (the
 *  List's number) sits between them, outside the button's stripe, so the numbers line up. */
function Row({ n, p, pl, lead, children }: { n: QuestGraphNode; p: ListCtx; pl: number | string; lead?: ReactNode; children: ReactNode }): JSX.Element {
  const marks = p.marks.get(n.key) ?? NO_MARKS
  const stripe = marks.danger !== undefined ? `3px dashed ${p.m.danger}` : caredHurts(marks).length > 0 ? `3px solid ${p.m.hurts}` : undefined
  const ring = useQuestGuideRing<HTMLDivElement>(n.key)
  return (
    <Box ref={ring.ref} data-guide-focus={ring.rung ? 'true' : undefined} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, pl, ...(ring.rung ? QUEST_GUIDE_FOCUS_SX : {}) }}>
      <Box sx={{ width: QUEST_DONE_BOX, flex: 'none', display: 'flex' }}>
        <QuestDoneCheck node={n} color={p.m.done} />
      </Box>
      {lead}
      <Box component="button" type="button" onClick={() => p.onNode(n.key)} title={marks.note === undefined ? undefined : noteWords(marks.note)} data-testid="quest-list-row" data-key={n.key} data-state={n.state} sx={{ ...ROW, ...(stripe === undefined ? {} : { borderLeft: stripe, pl: 0.75 }), ...(questNodeFinished(n.state) ? DIM_ROW : {}) }}>
        {children}
        {n.afterLead !== undefined && (
          <Box component="span" data-testid="quest-list-after" sx={{ display: 'block', fontSize: 11, opacity: 0.85, whiteSpace: 'normal' }}>
            {`${QUEST_AFTER_GIVE_TITLE}: ${n.afterLead}`}
          </Box>
        )}
        <QuestStepFlags n={n} inline />
        <QuestRowMarks marks={marks} colors={p.m} />
      </Box>
      <QuestSayCommands lines={questNodeSays(n)} npc={n.npc} />
      <QuestWayInline n={n} />
    </Box>
  )
}

function TreeItem({ item, p }: { item: QuestTreeItem; p: ListCtx }): JSX.Element | null {
  const n = p.graph.byKey.get(item.key)
  if (n === undefined) return null
  const sub = [n.lines[0], n.lines[2], questInHand(n), questMakeWords(n)].filter((s) => s !== '').join(' · ')
  return (
    <Box component="li" sx={{ my: 0.5 }}>
      {item.repeat ? (
        <Box component="button" type="button" onClick={() => p.onNode(n.key)} data-testid="quest-list-row" data-key={n.key} data-state={n.state} sx={{ ...ROW, pl: listIndent(item.level, QUEST_DONE_BOX + 6) }}>
          <Box component="span" aria-hidden sx={{ width: 16, flex: 'none', textAlign: 'center', color: 'text.secondary' }}>↑</Box>
          <Box component="span" sx={{ color: 'text.secondary' }}>{n.lines[1]} (shown above)</Box>
        </Box>
      ) : (
        <Row n={n} p={p} pl={listIndent(item.level)}>
          <StateIcon n={n} m={p.m} />
          <span>
            <b className="ql-t">
              <QuestItemText text={n.lines[1]} items={questNodeItems(n)} />
            </b>{' '}
            <Box component="span" className="ql-s" sx={{ color: 'text.secondary', fontSize: 12 }}>{sub}</Box>
            <PlanDotRow qs={n.qs} plan={p.plan} colors={p.colors} />
          </span>
        </Row>
      )}
      {item.kids.length > 0 && <TreeList items={item.kids} p={p} />}
    </Box>
  )
}

/** Rows indent by their own level (one level under the step they feed, an only child too, at most QUEST_TREE_MAX_LEVEL, ten, steps in). */
function TreeList({ items, p }: { items: readonly QuestTreeItem[]; p: ListCtx }): JSX.Element {
  return (
    <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {items.map((it, i) => (
        <TreeItem key={`${it.key}:${String(i)}`} item={it} p={p} />
      ))}
    </Box>
  )
}

/** "· 1 of 3 in hand" after a travel-plan row's verb, on a step that takes several things. */
function InHand({ n }: { n: QuestGraphNode }): JSX.Element | null {
  const words = questInHand(n)
  if (words === '') return null
  return (
    <Box component="span" className="ql-s" data-testid="quest-list-in-hand" sx={{ color: 'text.secondary', fontSize: 12 }}>
      {` · ${words}`}
    </Box>
  )
}

/** "· Najena, Befallen and 3 more" after a travel-plan row's verb, on a step that can be done in several zones: its group
 *  names one of them, or none. */
function SeveralZones({ n }: { n: QuestGraphNode }): JSX.Element | null {
  if (n.zones === undefined) return null
  return (
    <Box component="span" className="ql-s" data-testid="quest-list-zones" sx={{ color: 'text.secondary', fontSize: 12 }}>
      {` · ${questZonesShort(n)}`}
    </Box>
  )
}

function ZoneGroup({ group, p }: { group: QuestZoneGroup; p: ListCtx }): JSX.Element {
  const c = p.colors
  const band = bandText(zoneBandFor(group.zone))
  return (
    <Box sx={{ mb: 1.5 }} data-testid="quest-zone-group" data-zone={group.zone ?? ''}>
      <Box sx={{ borderLeft: 3, borderColor: group.zone === undefined ? c.noZone : zoneTint(c, group.zone), px: 1, py: '2px', mb: 0.5 }}>
        <b>{group.zone === undefined ? 'No fixed zone' : <ZoneNameLink zone={group.zone} />}</b>{' '}
        <Box component="span" sx={{ color: 'text.secondary', fontSize: 12 }}>
          {group.open} to do of {group.total}
          {band !== '' && ` · ${band}`}
        </Box>
      </Box>
      {group.keys.map((key) => {
        const n = p.graph.byKey.get(key)
        if (n === undefined) return null
        return (
          <Row key={key} n={n} p={p} pl={1.5}>
            <StateIcon n={n} m={p.m} />
            <span>
              <span className="ql-t">
                <QuestItemText text={n.verb} items={questNodeItems(n)} />
              </span>
              <InHand n={n} />
              <SeveralZones n={n} />
              <PlanDotRow qs={n.qs} plan={p.plan} colors={c} />
            </span>
          </Row>
        )
      })}
    </Box>
  )
}

/** A List row's place in the order: "1." in a fixed column, so the words line up down the list. */
function StepNum({ num }: { num: number }): JSX.Element {
  return (
    <Box component="span" data-testid="quest-list-num" sx={{ minWidth: 26, flex: 'none', textAlign: 'right', color: 'text.secondary', fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
      {`${String(num)}.`}
    </Box>
  )
}

/** "· Everfrost Peaks · L53" after a List row's verb: the step's place line, or its zones when it has several. */
function PlaceLine({ n }: { n: QuestGraphNode }): JSX.Element | null {
  const place = n.zones === undefined ? n.lines[2] : questZonesShort(n)
  if (place === '') return null
  return (
    <Box component="span" className="ql-s" data-testid="quest-list-place" sx={{ color: 'text.secondary', fontSize: 12 }}>
      {` · ${place}`}
    </Box>
  )
}

/** The List: every step once, numbered, first step at the top and the final hand-in last (questStepOrder). */
function StepOrder({ p }: { p: ListCtx }): JSX.Element {
  const keys = useMemo(() => questStepOrder(p.graph), [p.graph])
  return (
    <Box component="ol" data-testid="quest-step-order" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {keys.map((key, i) => {
        const n = p.graph.byKey.get(key)
        if (n === undefined) return null
        return (
          <Box component="li" key={key} sx={{ my: 0.5 }}>
            <Row n={n} p={p} pl={0} lead={<StepNum num={i + 1} />}>
              <StateIcon n={n} m={p.m} />
              <span>
                <span className="ql-t">
                  <QuestItemText text={n.verb} items={questNodeItems(n)} />
                </span>
                <PlaceLine n={n} />
                <InHand n={n} />
                <PlanDotRow qs={n.qs} plan={p.plan} colors={p.colors} />
              </span>
            </Row>
          </Box>
        )
      })}
    </Box>
  )
}

export const QuestStepList = memo(function QuestStepList(props: QuestStepListProps): JSX.Element {
  const marks = useGraphMarks(props.graph)
  const m = useQuestMarkColors()
  const p: ListCtx = { ...props, marks, m }
  return (
    <Box data-testid="quest-list" data-view={p.view} sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, px: 1.75, py: 1.5, fontSize: 14 }}>
      {p.grouped
        ? questZoneGroups(p.graph).map((g) => <ZoneGroup key={g.zone ?? ''} group={g} p={p} />)
        : p.view === 'list'
          ? <StepOrder p={p} />
          : <TreeList items={questTree(p.graph)} p={p} />}
    </Box>
  )
})
