// quests/QuestWhatToDo.tsx — the "What to do" section a quest page and the plan share (the mockup's
// `graphSection`): Graph | List | Tree and Group by zone on the LEFT (plan D21: on the right players missed
// them), "N of M steps done" with a caution when the reading may miss steps and the wiki link, the
// Next / Then tiles, the graph or the list, the legend, and the old-steps fold.
//
// ORDER (owner, relayed 2026-12-02, on the Plan page: "These buttons need to be DIRECTLY ABOVE the
// graph/list, not above all that noise."): the notes, the Factions panel (the Plan only: the quest page has
// it in its top row, owner 2026-12-05), the Next /
// Then tiles, then the Graph / List row with the heading and the hidden-steps line, then the graph or
// the list with nothing between. The same on a quest page.
//
// WIKI GUIDE (owner, 2026-12-05): SECONDARY ("Guide needs to be optional they can read, I like my graph and
// tree list and map options"). Graph / List are the only views; "Read full Wiki guide · View on wiki" sit ONCE,
// in the quest page's header (QuestPage.tsx; this header's copy went, owner via the coordinator 2026-12-05).
//
// PAGE STATE (Back / Forward restores it): `open` (expanded sub-quests and recipes), `mode` (absent
// = the width decides: the graph at normal width, the list when narrow; no graph on a phone. The List reads
// first step first, the Tree from the reward down: issue #40, 2026-12-17) and
// `zones`. Hide complete is NOT page state: one app-wide choice, remembered across restarts (owner,
// relayed 2026-12-02; questViewPrefs.ts). This zone (the plan page and every quest page, owner 2026-12-08) is one too: it
// draws only the steps in the character's current zone (QuestPlanHere.tsx), after Hide complete.

import { type JSX, useCallback, useMemo, useRef, useState } from 'react'
import { Box, Link, Typography } from '@mui/material'
import type { QuestEntry } from '@shared/types'
import type { QuestGraph } from '@shared/quests/questGraphTypes'
import { questEarlierPress, questHandToggle, type QuestEarlier } from '@shared/quests/questEarlier'
import { questNextSteps } from '@shared/quests/questNext'
import { questRewardItem } from '@shared/quests/questItemCard'
import { questNextInChain, questNextUndrawn, questsBefore, type QuestNextLink } from '@shared/quests/questNextChain'
import { questOutOfEra } from '@shared/questEra'
import { useMetVersion } from '../../lib/useMetInLog'
import { QuestNextList } from './QuestNextList'
import { expandsOnClick, questStepCount, questViewMode, readQuestGraphState, type QuestGraphPageState, type QuestViewMode } from '@shared/quests/questGraphView'
import type { QuestTabData } from './questData'
import { useQuestColors, type QuestColors } from './questColors'
import { useHideComplete } from './useHideComplete'
import { setQuestViewPrefs, useQuestViewPrefs } from './questViewPrefs'
import { useElementWidth } from '../../lib/useElementWidth'
import { QuestPlanFactions } from './QuestFactionCare'
import { QuestFactionsCard } from './QuestFactCards'
import { QuestGraphChart } from './QuestGraphChart'
import { QuestStepList } from './QuestStepList'
import { QuestGraphLegend } from './QuestGraphLegend'
import { QuestModeToggles, QuestNextTiles, QuestOldSteps, type QuestEarlierControl } from './QuestStepsParts'
import { QUEST_TICKS_PENDING, useQuestStepView } from './questStepContext'
import { QuestGrabButton, type QuestGrabView } from './QuestGrabButton'
import { QuestHereEmpty, QuestHereLine, useQuestPlanHere } from './QuestPlanHere'
import { questZoneChoice, questZoneChoiceWrite, type QuestZoneChoice } from '@shared/quests/questViewPrefs'

/** "N of M steps done", or, while the log's ticks are still coming, the total and that word. */
function StepsDone({ done, total }: { done: number; total: number }): JSX.Element {
  const pending = useQuestStepView().logPending === true
  return <>{pending ? `${String(total)} steps, ${QUEST_TICKS_PENDING}` : `${String(done)} of ${String(total)} steps done`}</>
}

export interface QuestWhatToDoProps {
  title: string
  graph: QuestGraph
  data: QuestTabData
  /** the plan's pages on the plan page (dots, colours, 4 tiles); undefined on a quest page */
  plan?: readonly string[]
  /** the quests the graph is built for (the faction line: what they lower and need) */
  quests?: readonly QuestEntry[]
  /** a short caution beside the step count ("May miss steps"), or '' (where the steps came from is
   *  said quietly at the foot of the quest page, plan D23) */
  caution?: string
  /** a warning-tone note (the steps miss hand-ins the walkthrough names) */
  warnNote?: string
  /** said when steps were built from an item list only */
  sparseNote?: string
  /** the Grab from bank list (useQuestGrab.ts) */
  grab: QuestGrabView
  pageState: Readonly<Record<string, unknown>>
  onPageState: (patch: Record<string, unknown>) => void
  onOpenNode: (key: string) => void
  onOpenQuest: (page: string) => void
  oldSteps?: readonly string[]
  onClearOld?: (key: string) => void
}

const dim = { color: 'text.secondary', fontSize: 12 }
const NO_PAGES: readonly string[] = []
const NO_QUESTS: readonly QuestEntry[] = []

/** The next quests in the chain after each final step (questNextChain.ts): on the plan page, those not
 *  already planned; out-of-era quests are never offered; "+N more" opens in place (this page only). */
function useNextInChain(p: QuestWhatToDoProps): { links: QuestNextLink[]; expand: (via: string) => void } {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
  const { graph, data, plan } = p
  const met = useMetVersion() // the era scope (`questOutOfEra`) moves with it
  const sources = p.quests ?? NO_QUESTS
  const links = useMemo(
    () => (void met, questNextInChain({ sources, roots: graph.questRoots, finals: graph.questFinals, before: questsBefore(graph), items: data.items, quests: data.quests, details: data.details, byPage: data.byPage, skip: new Set(plan ?? NO_PAGES), outOfEra: (q) => questOutOfEra(q), expanded })),
    [sources, graph, data, plan, expanded, met]
  )
  const expand = useCallback((via: string) => setExpanded((s) => new Set([...s, via])), [])
  return { links, expand }
}

/** Click on a node: the panel opens on it; a sub-quest also folds open or shut in place (a recipe opens from the panel). */
function useNodeClick(p: QuestWhatToDoProps, st: Pick<QuestGraphPageState, 'open' | 'shut'>): (key: string) => void {
  const { graph, onOpenNode, onPageState } = p
  return useCallback(
    (key: string) => {
      onOpenNode(key)
      const n = graph.byKey.get(key)
      if (expandsOnClick(n)) onPageState(questHandToggle(st, key, n?.open === true))
    },
    [graph, st, onOpenNode, onPageState]
  )
}

interface StepsPaneProps {
  p: QuestWhatToDoProps
  /** the graph less what Hide complete took off (useHideComplete, read once in QuestWhatToDo) */
  shown: QuestGraph
  grouped: boolean
  mode: QuestViewMode
  width: number
  colors: QuestColors
  onNode: (key: string) => void
  usedByName: (page: string) => string
  usedByReward: (page: string) => string | undefined
  /** the next quests in the chain (questNextChain.ts) */
  next: readonly QuestNextLink[]
  onExpandNext: (via: string) => void
}

/** The graph or the list, less the finished steps under "Hide complete" (useHideComplete: a step
 *  finished while it is on waits a few seconds, drawn finished, before it leaves), and "All done"
 *  when nothing is left to draw. Nothing sits between the Graph / List row and this (owner, relayed
 *  2026-12-02: "These buttons need to be DIRECTLY ABOVE the graph/list"). */
function StepsPane({ p, shown, grouped, mode, width, colors, onNode, usedByName, usedByReward, next, onExpandNext }: StepsPaneProps): JSX.Element {
  const allDone = shown.nodes.length === 0
  // what the graph cannot draw beside a final step: all of it in the List view, the hidden ones here
  const undrawn = useMemo(() => questNextUndrawn(next, mode === 'graph' && !allDone ? shown.byKey : null), [next, mode, allDone, shown])
  const list = (title?: string): JSX.Element => <QuestNextList links={undrawn} byPage={p.data.byPage} onOpenQuest={p.onOpenQuest} onExpand={onExpandNext} finals={p.graph.questFinals} {...(title === undefined ? {} : { title })} />
  return (
    <>
      {allDone ? (
        // never a dead end: what the reward leads to, with the plan button (owner, relayed 2026-12-02)
        <Box data-testid="quest-all-hidden" sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, px: 1.75, py: 1.5 }}>
          <Box sx={{ fontWeight: 600 }}>All done</Box>
          {list()}
        </Box>
      ) : mode === 'graph' ? (
        <QuestGraphChart graph={shown} width={width} grouped={grouped} next={next} usedByName={usedByName} usedByReward={usedByReward} onExpandNext={onExpandNext} plan={p.plan} colors={colors} onNode={onNode} onOpenQuest={p.onOpenQuest} />
      ) : (
        <QuestStepList graph={shown} view={mode} grouped={grouped} plan={p.plan} colors={colors} onNode={p.onOpenNode} />
      )}
      {!allDone && undrawn.length > 0 && list('Next in chain')}
    </>
  )
}

/** Group by zone and This zone as one choice, on the plan page and every quest page (questZoneChoice: both
 *  saved on reads as This zone). */
function useZoneChoice(zones: boolean, thisZone: boolean, onPageState: (patch: Record<string, unknown>) => void): { grouped: boolean; here: boolean; pair: { value: QuestZoneChoice; onChange: (c: QuestZoneChoice) => void } } {
  const value = questZoneChoice(zones, thisZone)
  const onChange = useCallback(
    (c: QuestZoneChoice) => {
      const w = questZoneChoiceWrite(c)
      onPageState({ zones: w.zones })
      setQuestViewPrefs({ thisZone: w.thisZone })
    },
    [onPageState]
  )
  return { grouped: value === 'group', here: value === 'here', pair: { value, onChange } }
}

/** "Expand earlier quests" (questEarlier.ts), only where the quest has unfinished ones; one choice for every quest page,
 *  remembered like Hide complete. */
function useEarlierQuests(e: QuestEarlier | undefined, open: Readonly<Record<string, boolean>>, onPageState: (patch: Record<string, unknown>) => void): QuestEarlierControl | undefined {
  return useMemo(() => {
    if (e === undefined || e.shut.length + e.open.length === 0) return undefined
    return {
      shut: e.shut.length,
      onPress: () => {
        const next = questEarlierPress(e, open)
        onPageState({ open: next.open, shut: next.shut })
        setQuestViewPrefs({ expandEarlier: next.expand })
      }
    }
  }, [e, open, onPageState])
}

/** "N finished steps hidden · show", at the end of the Graph / List row. */
function HiddenLine({ hidden }: { hidden: number }): JSX.Element | null {
  if (hidden === 0) return null
  return (
    <Box data-testid="quest-hidden-line" data-hidden={hidden} sx={dim}>
      {hidden} finished {hidden === 1 ? 'step' : 'steps'} hidden ·{' '}
      <Link component="button" type="button" color="secondary" onClick={() => setQuestViewPrefs({ hideComplete: false })} data-testid="quest-hidden-show" sx={{ fontSize: 12, verticalAlign: 'baseline' }}>
        show
      </Link>
    </Box>
  )
}

export function QuestWhatToDo(p: QuestWhatToDoProps): JSX.Element {
  const ref = useRef<HTMLElement>(null)
  const width = useElementWidth(ref)
  const colors = useQuestColors()
  const st = useMemo(() => readQuestGraphState(p.pageState), [p.pageState])
  const { hideComplete: hideDone, combineYields, thisZone, optionalSteps } = useQuestViewPrefs()
  const { mode, graphAllowed } = questViewMode(st.mode, width)
  const count = questStepCount(p.graph)
  const tiles = useMemo(() => questNextSteps(p.graph, { items: p.data.items, npcs: p.data.npcs }, p.plan === undefined ? 3 : 4), [p.graph, p.data, p.plan])
  const onNode = useNodeClick(p, st)
  const next = useNextInChain(p)
  const { onPageState, data } = p
  const usedByName = useCallback((page: string) => data.byPage.get(page)?.name ?? page, [data])
  const usedByReward = useCallback((page: string) => questRewardItem(data.byPage.get(page)), [data])
  const earlier = useEarlierQuests(p.graph.earlier, st.open, onPageState)
  const { shown, hidden } = useHideComplete(p.graph, hideDone)
  const zone = useZoneChoice(st.zones, thisZone, onPageState)
  const zoned = useQuestPlanHere(shown, zone.here, data.npcs)
  return (
    <Box component="section" ref={ref} data-testid="quest-steps" sx={{ my: 2 }}>
      <Notes p={p} />
      {/* the Plan's Factions panel is the quest page's (QuestFactCards.tsx); the quest page draws it in its top row */}
      {p.plan !== undefined && p.quests !== undefined && (
        <Box sx={{ my: 0.75 }}>
          <QuestFactionsCard quests={p.quests} details={data.details} graph={p.graph} plan questName={usedByName} onOpenQuest={p.onOpenQuest} />
        </Box>
      )}
      <QuestNextTiles tiles={tiles} plan={p.plan} colors={colors} onNode={p.onOpenNode} />
      <Box data-testid="quest-steps-bar" sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'center', justifyContent: 'flex-start', mb: 1 }}>
        <QuestModeToggles
          mode={mode}
          graphAllowed={graphAllowed}
          hideDone={hideDone}
          onMode={(m: QuestViewMode) => onPageState({ mode: m })}
          onHideDone={(on) => setQuestViewPrefs({ hideComplete: on })}
          {...(p.graph.combinable > 0 ? { combine: { on: combineYields, onToggle: (on: boolean) => setQuestViewPrefs({ combineYields: on }) } } : {})}
          zoneChoice={zone.pair}
          {...(p.graph.optionalSteps === undefined ? {} : { optional: { on: optionalSteps, count: p.graph.optionalSteps, onToggle: (on: boolean) => setQuestViewPrefs({ optionalSteps: on }) } })}
          {...(earlier === undefined ? {} : { earlier })}
          grab={<QuestGrabButton view={p.grab} data={data} />}
        />
        <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>
          {p.title}{' '}
          <Box component="span" sx={{ ...dim, fontWeight: 400 }} data-testid="quest-steps-count">
            <StepsDone done={count.done} total={count.total} />
            {p.caution !== undefined && p.caution !== '' && (
              <Box component="span" data-testid="quest-steps-caution" sx={{ color: 'warning.main' }}>
                {' · '}
                {p.caution}
              </Box>
            )}
          </Box>
        </Typography>
        <HiddenLine hidden={hidden} />
        <QuestHereLine h={zoned} />
      </Box>
      <QuestHereEmpty h={zoned} plan={p.plan !== undefined} hidden={shown.nodes.length === 0} full={p.graph} npcs={data.npcs}>
        <StepsPane p={p} shown={zoned.graph} grouped={zone.grouped} mode={mode} width={width} colors={colors} onNode={onNode} usedByName={usedByName} usedByReward={usedByReward} next={next.links} onExpandNext={next.expand} />
      </QuestHereEmpty>
      <QuestGraphLegend zones={zone.grouped && mode === 'graph'} colors={colors} />
      <QuestPlanFactions graph={p.graph} quests={p.quests} />
      {p.onClearOld !== undefined && <QuestOldSteps keys={p.oldSteps ?? NO_PAGES} details={p.data.details} onClear={p.onClearOld} />}
    </Box>
  )
}

/** The warning-tone note (steps miss hand-ins) and the sparse note, above the faction line. */
function Notes({ p }: { p: QuestWhatToDoProps }): JSX.Element {
  return (
    <>
      {p.warnNote !== undefined && (
        <Box data-testid="quest-steps-partial" sx={{ bgcolor: '#3a2a17', border: 1, borderColor: '#6b4a1f', color: '#f3d9ae', borderLeft: 3, borderLeftColor: 'warning.main', borderRadius: 1.5, px: 1.5, py: 1, my: 1, fontSize: 13 }}>
          {p.warnNote}
        </Box>
      )}
      {p.sparseNote !== undefined && (
        <Box data-testid="quest-sparse" sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderLeft: 3, borderLeftColor: 'primary.main', borderRadius: 1.5, px: 1.5, py: 1, my: 1, fontSize: 13 }}>
          {p.sparseNote}
        </Box>
      )}
    </>
  )
}
