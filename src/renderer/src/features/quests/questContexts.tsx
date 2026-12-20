// quests/questContexts.tsx — what a quest page needs around it, ONE copy for every host (RULES.md 21): the Quests tab
// (QuestsView.tsx) and a quest page drawn on another tab (QuestPageHost.tsx: the Faction Planner, Malkil's idea,
// owner 2026-12-07). Lifted out of QuestsView unchanged: the doors a name opens (`useQuestLinks`), the three contexts
// the graph, the step panel and the plan button read, and the node panel's context (`useQuestPageContexts`).

import { type JSX, type ReactNode, useMemo } from 'react'
import type { ZoneShort } from '@shared/maps'
import type { TradeskillItemDoor } from '@shared/tradeskillItemDoor'
import { questHandToggle } from '@shared/quests/questEarlier'
import { readQuestGraphState } from '@shared/quests/questGraphView'
import { ticksFull } from '@shared/quests/questProgressStore'
import { dockRoom } from '@shared/dockPanel'
import { useDockWide } from '../../lib/DockPanel'
import type { MobTarget } from '../mobs/mobTarget'
import type { MapFocus } from '../maps/mapFocus'
import { questDockKind, type QuestPanelTarget } from './QuestSidePanel'
import type { QuestNodePanelCtx } from './QuestNodePanel'
import { useQuestViewPrefs } from './questViewPrefs'
import type { QuestTabData } from './questData'
import type { RouteGraph } from './questGraphHooks'
import { zoneShortFor, type QuestLinks } from './questPlaces'
import { QuestPanelContext, type QuestPanelView } from './questPanelContext'
import type { QuestTabProgress } from './questProgressSeam'
import { QuestStepContext, type QuestStepView } from './questStepContext'
import { QuestPlanContext, type QuestPlanActions } from './QuestPlanButton'

/** The doors out of a quest page to other tabs, as the app's router hands them over. */
export interface QuestDoors {
  onOpenMob?: (t: MobTarget) => void
  onOpenMapZone?: (zone: ZoneShort) => void
  /** the Zone map with one mob's pin ringed (`appRouting.openMapAt`): the NPC panel's "Show on map" */
  onOpenMapAt?: (focus: MapFocus) => void
  onOpenTradeskills?: (door: TradeskillItemDoor) => void
  /** the Maps tab's World map (the plan page's "World map") */
  onOpenWorldMap?: () => void
}

/** The doors a name opens: the side panel, another quest (`onOpenQuest`: the host's own way), the Maps, Mobs and
 *  Tradeskills tabs. */
export function useQuestLinks(doors: QuestDoors, onOpenQuest: (page: string) => void, setPanel: (t: QuestPanelTarget | null) => void): QuestLinks {
  const { onOpenMapZone, onOpenMapAt, onOpenMob, onOpenTradeskills, onOpenWorldMap } = doors
  return useMemo(
    () => ({
      onOpenItem: (name: string) => setPanel({ kind: 'item', name }),
      onOpenNpc: (name: string) => setPanel({ kind: 'npc', name }),
      onOpenZone: (name: string) => setPanel({ kind: 'zone', name }),
      onOpenQuest,
      onOpenGuide: (page: string) => setPanel({ kind: 'guide', name: page }),
      ...(onOpenMapZone === undefined
        ? {}
        : {
            onOpenMap: (zone: string) => {
              const short = zoneShortFor(zone)
              if (short !== null) onOpenMapZone(short)
            }
          }),
      ...(onOpenMapAt === undefined ? {} : { onOpenMapAt }),
      ...(onOpenMob === undefined ? {} : { onOpenMob: (mob: string) => onOpenMob({ mob }) }),
      ...(onOpenTradeskills === undefined ? {} : { onOpenTradeskills }),
      ...(onOpenWorldMap === undefined ? {} : { onOpenWorldMap })
    }),
    [onOpenQuest, setPanel, onOpenMapZone, onOpenMapAt, onOpenMob, onOpenTradeskills, onOpenWorldMap]
  )
}

export interface QuestPageContexts {
  planActions: QuestPlanActions
  panelView: QuestPanelView
  stepView: QuestStepView
  /** the node panel's context; undefined until the graph is built */
  nodeCtx: QuestNodePanelCtx | undefined
}

/** The contexts for the page on screen, from its graph, the progress seam, the open panel and the page state. */
export function useQuestPageContexts(x: {
  data: QuestTabData
  prog: QuestTabProgress
  rg: RouteGraph | null
  panel: QuestPanelTarget | null
  pageState: Readonly<Record<string, unknown>>
  patchPageState: (patch: Record<string, unknown>) => void
  evidenceServed: boolean
}): QuestPageContexts {
  const { data, prog, rg, panel, pageState, patchPageState, evidenceServed } = x
  const nodeCtx = useMemo(
    () =>
      rg === null
        ? undefined
        : {
            graph: rg.graph,
            ...(rg.plan === undefined ? {} : { plan: rg.plan }),
            progress: prog.progress,
            evidence: prog.evidence,
            setTick: prog.setTick,
            loading: prog.loading,
            onToggleOpen: (key: string) => patchPageState(questHandToggle(readQuestGraphState(pageState), key, rg.graph.byKey.get(key)?.open === true))
          },
    [rg, prog, pageState, patchPageState]
  )
  // the room the graph leaves on its right: the panel's width as the player left it, docked on the right only
  const dock = useQuestViewPrefs().dock
  const wide = useDockWide()
  const room = panel === null ? 0 : dockRoom(dock[questDockKind(panel.kind)], wide, window.innerWidth)
  const panelView = useMemo(() => ({ nodeKey: panel?.kind === 'node' ? panel.name : null, open: panel !== null, room }), [panel, room])
  const { progress, setTick, loading, evidence } = prog
  const items = data.items
  const logPending = !evidenceServed
  const stepView = useMemo(() => ({ ticks: progress.ticks, full: ticksFull(progress), loading, setTick, evidence, items, logPending }), [progress, loading, setTick, evidence, items, logPending])
  const { addToPlan, removeFromPlan } = prog
  const planActions = useMemo<QuestPlanActions>(
    () => ({
      plan: new Set(progress.plan),
      busy: loading,
      // explicit operations, and none while progress is unknown (the quest page's own button waits too)
      toggle: (page, planned) => {
        if (loading) return
        if (planned) removeFromPlan(page)
        else addToPlan(page)
      }
    }),
    [progress.plan, loading, addToPlan, removeFromPlan]
  )
  return { planActions, panelView, stepView, nodeCtx }
}

/** The three providers a quest page's parts read. */
export function QuestContextProviders({ ctx, children }: { ctx: QuestPageContexts; children: ReactNode }): JSX.Element {
  return (
    <QuestPlanContext.Provider value={ctx.planActions}>
      <QuestPanelContext.Provider value={ctx.panelView}>
        <QuestStepContext.Provider value={ctx.stepView}>{children}</QuestStepContext.Provider>
      </QuestPanelContext.Provider>
    </QuestPlanContext.Provider>
  )
}
