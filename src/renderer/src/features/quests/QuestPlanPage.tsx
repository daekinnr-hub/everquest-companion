// quests/QuestPlanPage.tsx — the plan (requirement: several quests in one list / graph): the plan's
// quests as coloured chips, four totals on one line, the faction-order conflicts folded to one line, the
// same "What to do" section over one merged graph (shared steps once, counts summed, a dot per quest
// served; its faction line folded), and "Still to get". The folds are the Plan page tidy (owner,
// relayed 2026-12-02: "there is a BARRAGE of information here, can we clean this up somehow?"): the
// Next / Then cards and the graph sit near the top; every fold is remembered (questViewPrefs.ts).
// The epic keep list's fold sits at the foot, empty plan or not (owner, 2026-12-04: "any epic,
// configurable"; QuestEpicKeepFold.tsx), with the /advl Sell box above it on an empty plan.

import { type JSX, useMemo } from 'react'
import { Box, Button, Stack, Typography } from '@mui/material'
import PublicIcon from '@mui/icons-material/Public'
import { questOldSteps } from '@shared/quests/questGraphView'
import { questPlanSummary } from '@shared/quests/questPlan'
import type { QuestEvidence, QuestProgressState } from '@shared/quests/types'
import { useDontCareFactions } from '../factions/useDontCareFactions'
import type { QuestTabData } from './questData'
import { useQuestColors } from './questColors'
import type { RouteGraph } from './questGraphHooks'
import type { QuestPageActions } from './QuestPage'
import type { QuestLinks } from './questPlaces'
import { QuestHeldExportNotice, QuestPlanChips, QuestPlanConflicts, QuestPlanStatCards, QuestStillToGet } from './QuestPlanParts'
import { QuestWhatToDo } from './QuestWhatToDo'
import { useQuestGrab } from './useQuestGrab'
import { QuestPlanSellWarnings } from './QuestPlanSellWarnings'
import { QuestEpicKeepFold } from './QuestEpicKeepFold'

export interface QuestPlanPageProps {
  data: QuestTabData
  progress: QuestProgressState
  evidence: QuestEvidence
  links: QuestLinks
  /** remove and Start over doors; `loading` until main answers */
  actions: QuestPageActions
  /** this page's own state, restored by Back / Forward (the graph's open nodes, view mode, group by zone) */
  pageState: Readonly<Record<string, unknown>>
  onPageState: (patch: Record<string, unknown>) => void
  /** the plan's merged graph, built in QuestsView; null when no plan quest is known */
  routeGraph: RouteGraph | null
  onOpenNode: (key: string) => void
  setTick: (keys: readonly string[], value: boolean | null) => void
  /** back to the list to pick more quests */
  onAddQuests: () => void
}

const NO_PLAN: readonly string[] = []

/** The World map's one-shot ask to show the plan (maps/world/worldPlanPark.ts reads it; the same text). */
const WORLD_PLAN_ASK = 'eq.maps.world.plan-ask'

/** The World map's Plan quests layer is off by default: the plan page's door turns it on for the arrival. */
function askWorldPlan(): void {
  try {
    sessionStorage.setItem(WORLD_PLAN_ASK, '1')
  } catch {
    // private mode: the map opens with the player's own layer choice
  }
}

/** The mockup's plan section title and its one-line footer. */
const PLAN_TITLE = 'The plan'
const PLAN_FOOT = "A step serving several quests is drawn once, its count summed. Conflicts compare each quest's faction losses with the other quests' faction gates."

function Header({ count, onAdd, onMap }: { count: number; onAdd: () => void; onMap?: () => void }): JSX.Element {
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between' }}>
      <Box>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
          Plan
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="quest-plan-count">
          {count} {count === 1 ? 'quest' : 'quests'} in one graph. Shared steps appear once.
        </Typography>
      </Box>
      <Stack direction="row" spacing={1}>
        {onMap !== undefined && (
          <Button
            variant="outlined"
            color="secondary"
            startIcon={<PublicIcon />}
            onClick={() => {
              askWorldPlan()
              onMap()
            }}
            data-testid="quest-plan-world"
            title="The plan's steps and a route on the map of Norrath"
          >
            World map
          </Button>
        )}
        <Button variant="outlined" color="inherit" onClick={onAdd} data-testid="quest-plan-add">
          ＋ Add quests
        </Button>
      </Stack>
    </Stack>
  )
}

function sparseNote(names: readonly string[]): string | undefined {
  if (names.length === 0) return undefined
  return `Built from the page's item list only, in no order: ${names.join(', ')}.`
}

const optionalOf = (rg: RouteGraph | null): RouteGraph['graph']['optionalQuests'] => rg?.graph.optionalQuests

export function QuestPlanPage(p: QuestPlanPageProps): JSX.Element {
  const colors = useQuestColors()
  const { routeGraph: rg, data, progress, setTick } = p
  const plan = rg?.plan ?? NO_PLAN
  const ignored = useDontCareFactions().keys
  const summary = useMemo(() => (rg === null ? null : questPlanSummary(rg.graph, rg.quests, data.items, ignored)), [rg, data, ignored])
  const oldSteps = useMemo(() => (rg === null ? [] : questOldSteps(progress, rg.graph, plan)), [rg, progress, plan])
  const grab = useQuestGrab({ page: null, graph: rg?.graph ?? null, data, progress, evidence: p.evidence })
  if (p.actions.loading) {
    return (
      <Box data-testid="quest-plan">
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
          Plan
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }} data-testid="quest-plan-loading">
          Loading your progress…
        </Typography>
      </Box>
    )
  }
  if (progress.plan.length === 0) {
    return (
      <Box data-testid="quest-plan">
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
          Plan
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }} data-testid="quest-plan-empty">
          Your plan is empty. Open a quest and press Add to plan.
        </Typography>
        <Button variant="outlined" color="inherit" onClick={p.onAddQuests} sx={{ mt: 1.5 }} data-testid="quest-plan-add">
          ＋ Add quests
        </Button>
        <QuestPlanSellWarnings graph={null} plan={NO_PLAN} data={data} onOpenItem={p.links.onOpenItem} onOpenQuest={p.links.onOpenQuest} />
        <QuestEpicKeepFold data={data} onOpenQuest={p.links.onOpenQuest} />
      </Box>
    )
  }
  const sparse = rg === null ? [] : rg.graph.sparseQuests.map((page) => data.byPage.get(page)?.name ?? page)
  return (
    <Box data-testid="quest-plan">
      <Header count={progress.plan.length} onAdd={p.onAddQuests} {...(p.links.onOpenWorldMap === undefined ? {} : { onMap: p.links.onOpenWorldMap })} />
      <QuestPlanChips pages={progress.plan} known={plan} data={data} colors={colors} onOpen={p.links.onOpenQuest} onRemove={p.actions.removeFromPlan} onStartOver={p.actions.startOver} optional={optionalOf(rg)} />
      {rg !== null && summary !== null && (
        <>
          <QuestPlanStatCards stats={summary.stats} />
          <QuestPlanConflicts conflicts={summary.conflicts} name={(page) => data.byPage.get(page)?.name ?? page} />
          <QuestPlanSellWarnings graph={rg.graph} plan={plan} data={data} onOpenItem={p.links.onOpenItem} onOpenQuest={p.links.onOpenQuest} />
          <QuestWhatToDo
            title={PLAN_TITLE}
            graph={rg.graph}
            data={data}
            plan={plan}
            quests={rg.quests}
            {...(sparseNote(sparse) === undefined ? {} : { sparseNote: sparseNote(sparse) })}
            grab={{ list: grab, title: 'your plan', onOpenItem: p.links.onOpenItem }}
            pageState={p.pageState}
            onPageState={p.onPageState}
            onOpenNode={p.onOpenNode}
            onOpenQuest={p.links.onOpenQuest}
            oldSteps={oldSteps}
            onClearOld={(key) => setTick([key], null)}
          />
          <QuestStillToGet rows={summary.stillToGet} plan={plan} data={data} colors={colors} onOpenItem={p.links.onOpenItem} />
          <QuestHeldExportNotice rows={summary.stillToGet} />
          <QuestEpicKeepFold data={data} onOpenQuest={p.links.onOpenQuest} />
          <Typography variant="caption" component="div" data-testid="quest-plan-foot" sx={{ color: 'text.secondary', mt: 2.5, pt: 1.25, borderTop: 1, borderColor: 'divider' }}>
            {PLAN_FOOT}
          </Typography>
        </>
      )}
    </Box>
  )
}
