// quests/QuestWayLines.tsx - a step whose item the page offers another way to (shared/quests/questOtherWays.ts, owner
// 2026-12-16: "we just wasted time questing for the robe of the lost circle, only to find out, it's optional and we could
// have just killed some dude for it"): how many steps this one replaces, what the other way is, and the press that shows
// it. The press is on the step itself, "Show alternative option", the route in its hover (owner 2026-12-18, of the steps
// bar's "4 quest steps hidden: ..." line that was here before: "This is confusing it doesn't make sense, just put something
// on that step that says, show alternative option"). The same control on the graph's box, beside the List's row and in the
// step's panel; a pick is a tick of its own, so it is kept per character and the overlay follows it. With Hide complete off
// a done or had step keeps it (owner 2026-12-18, the Warrior Epic done: "right but i have completed steps enabled"); with
// it on, done closes the choice.

import type { JSX, MouseEvent } from 'react'
import { Box, Link } from '@mui/material'
import type { QuestGraphNode } from '@shared/quests/questGraphTypes'
import { questOptionalWords, questTakeWay, questWayBoxSplit, questWayLines, type QuestWayLine } from '@shared/quests/questOtherWays'
import { questWayRoom, WAY_LINE } from '@shared/quests/questLayout'
import { useQuestStepView } from './questStepContext'
import { useQuestViewPrefs } from './questViewPrefs'

/** Finished steps are drawn (Hide complete off), so theirs keep their other ways; the graph's layout reads the same. */
export const useWaysOnDone = (): boolean => !useQuestViewPrefs().hideComplete

type WayNode = Pick<QuestGraphNode, 'key' | 'ways' | 'optionalFor' | 'state'>

const LINE = { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const

/** The hover's words: a cut line in full; on the other ways' control, each way by its route and what a press does. */
function titleOf(n: WayNode, l: QuestWayLine): string {
  if (l.kind === 'optional' && n.optionalFor !== undefined) return questOptionalWords(n.optionalFor)
  return l.tip ?? l.text
}

/** One way's press. */
function Take({ n, l }: { n: WayNode; l: QuestWayLine }): JSX.Element {
  const { setTick, loading } = useQuestStepView()
  const take = (e: MouseEvent): void => {
    e.stopPropagation()
    if (l.other !== undefined) questTakeWay(l.other, setTick)
  }
  return (
    <Link component="button" type="button" color="secondary" disabled={loading} onClick={take} title={titleOf(n, l)} data-testid="quest-way-other" data-way={l.other?.key} sx={{ ...LINE, maxWidth: '100%', font: 'inherit', textAlign: 'left', verticalAlign: 'baseline' }}>
      {l.text}
    </Link>
  )
}

const COLOR = { optional: 'warning.main', replaces: 'text.primary', loss: 'warning.main', other: undefined } as const

function Line({ n, l }: { n: WayNode; l: QuestWayLine }): JSX.Element {
  if (l.kind === 'other') return <Take n={n} l={l} />
  return (
    <Box component="span" data-testid={`quest-way-${l.kind}`} title={titleOf(n, l)} sx={{ ...LINE, color: COLOR[l.kind] }}>
      {l.text}
    </Box>
  )
}

/** How much of a graph box's height is its other ways' chips, under the box's border (questLayout.ts `questWayRoom`). */
export function useWayChipRoom(n: WayNode): number {
  return questWayRoom(questWayLines(n, useWaysOnDone())).below
}

/** A blue chip under a graph box (owner 2026-12-18: "i should have a blue option below it, saying alternative or
 *  something"; "just put something on that step that says, show alternative option"): a press shows the next other way,
 *  the routes are in the hover. */
function Chip({ n, l }: { n: WayNode; l: QuestWayLine }): JSX.Element {
  const { setTick, loading } = useQuestStepView()
  const press = (e: MouseEvent): void => {
    e.stopPropagation()
    if (l.other !== undefined) questTakeWay(l.other, setTick)
  }
  return (
    <Box
      component="button"
      type="button"
      disabled={loading}
      onClick={press}
      title={titleOf(n, l)}
      data-testid="quest-way-other"
      data-way={l.other?.key}
      sx={{ ...LINE, maxWidth: '100%', boxSizing: 'border-box', height: WAY_CHIP_LINE + 2, mt: '2px', px: 0.75, font: 'inherit', textAlign: 'left', cursor: 'pointer', color: 'secondary.main', bgcolor: 'background.paper', border: 1, borderColor: 'secondary.main', borderRadius: '9px', '&:hover': { filter: 'brightness(1.15)' } }}
    >
      {l.text}
    </Box>
  )
}

/** The chip's text line. */
const WAY_CHIP_LINE = WAY_LINE

/** A graph box's way lines: in the box under its three, a line each (replaces, its loss, optional), and under the box the
 *  blue chip of the other ways (questLayout.ts makes the box's slot taller by as much). A press anywhere in the box but on
 *  the chip is the box's own: it opens the panel. */
export function QuestWayBoxLines({ n }: { n: WayNode }): JSX.Element | null {
  const lines = questWayLines(n, useWaysOnDone())
  if (lines.length === 0) return null
  const { inside, below } = questWayBoxSplit(lines)
  const room = questWayRoom(lines).below
  return (
    <>
      {inside.length > 0 && (
        <Box data-testid="quest-way-lines" sx={{ position: 'absolute', left: 8, right: 8, bottom: 5 + room, fontSize: 11, lineHeight: `${String(WAY_LINE)}px`, pointerEvents: 'none' }}>
          {inside.map((l, i) => (
            <Line key={String(i)} n={n} l={l} />
          ))}
        </Box>
      )}
      {below.length > 0 && (
        <Box data-testid="quest-way-chips" sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: room, fontSize: 11, lineHeight: `${String(WAY_CHIP_LINE)}px` }}>
          {below.map((l, i) => (
            <Chip key={String(i)} n={n} l={l} />
          ))}
        </Box>
      )}
    </>
  )
}

/** After a List row, on the same line. */
export function QuestWayInline({ n }: { n: WayNode }): JSX.Element | null {
  const lines = questWayLines(n, useWaysOnDone())
  if (lines.length === 0) return null
  return (
    <Box component="span" data-testid="quest-way-lines" sx={{ display: 'inline-flex', flexWrap: 'wrap', columnGap: 1, fontSize: 12, '& > *': { overflow: 'visible' } }}>
      {lines.map((l, i) => (
        <Line key={String(i)} n={n} l={l} />
      ))}
    </Box>
  )
}

/** In the step's panel, whole sentences. */
export function QuestWayPanel({ n }: { n: WayNode }): JSX.Element | null {
  const all = questWayLines(n, useWaysOnDone())
  if (all.length === 0) return null
  // the optional line is said in full above
  const lines = n.optionalFor === undefined ? all : all.slice(1)
  return (
    <Box data-testid="quest-way-panel" sx={{ mt: 1.5, fontSize: 13, '& > *': { whiteSpace: 'normal' } }}>
      {n.optionalFor !== undefined && <Box sx={{ color: 'warning.main' }}>{questOptionalWords(n.optionalFor)}.</Box>}
      {lines.map((l, i) => (
        <Line key={String(i)} n={n} l={l} />
      ))}
    </Box>
  )
}
