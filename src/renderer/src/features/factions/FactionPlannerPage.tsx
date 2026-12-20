// factions/FactionPlannerPage.tsx — THE FACTION PLANNER (Malkil's idea, owner-approved 2026-12-07; the mockup's
// second view): a quest or a mob clicked on an opened row's Ways list (FactionWaysList.tsx). A view WITHIN the
// Factions tab, not a tab of its own: its breadcrumb "Faction Planner / <Faction> / <Quest or Mob>" is its header, it
// rides the tab's history entry (the `planner` part, lib/viewHistory.ts: a link out to Loot or Mobs and Back finds
// it again), and Back (the button, the crumbs, the mouse's Back, Alt+Left) returns to the list with the faction
// still open, because the list stays mounted beneath it (FactionsView.tsx).
//
// THE TWO PICKERS under the breadcrumb (FactionPlannerPick.tsx, owner 2026-12-07): "Raise [Faction] by [Quest or mob]";
// a pick replaces the target, and the card and the page below remount on it (the pickers stay, keyed outside).
//
// THE CARD on top (FactionPlannerCard.tsx), then THE ACTUAL PAGE below it, never a re-drawing: the Quests tab's quest
// page (quests/QuestPageHost.tsx: the same QuestPage, progress, held counts and step panel) or the Mobs tab's mob
// page (mobs/MobPage.tsx).

import { type JSX, useCallback, useMemo } from 'react'
import { Box, Button, CircularProgress, Stack, Typography } from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { byPage, graphTurnIn, killPlanFactions, plannerItems, plannerSideFor, plannerSides, refTurnIn, type PlannerTarget, type PlanSide, type PlanTurnIn } from '@shared/factionPlanner'
import { factionKillRows } from '@shared/factionKills'
import { factionNameKey } from '@shared/outputs/factions'
import { questLoggedHits, toMaxCostWords, toMaxPerNote, type ToMaxInput } from '@shared/quests/questFactionToMax'
import { questCountKey } from '@shared/quests/questEvidence'
import { questConWhen } from '@shared/quests/questFactionCon'
import { killIndex, killsFor, type KillsSnap } from '@shared/kills'
import { CRAFTING_MODULE, type CraftingSnap } from '@shared/crafting'
import type { QuestEvidence } from '@shared/quests/types'
import { useBackTarget } from '../../appBack'
import { useModule } from '../../lib/useModule'
import { useHistoryState } from '../../lib/useViewHistory'
import { MobPage } from '../mobs/MobPage'
import { loadedMobCatalog } from '../mobs/mobCatalog'
import { QuestPageHost } from '../quests/QuestPageHost'
import type { QuestDoors } from '../quests/questContexts'
import { useQuestData } from '../quests/questData'
import { useRouteGraph } from '../quests/questGraphHooks'
import { useQuestTabProgress } from '../quests/questProgressSeam'
import { boughtOf } from '@shared/quests/questBought'
import { heldOf } from '../quests/QuestToMaxBox'
import FactionPlannerCard from './FactionPlannerCard'
import { PlannerMobMap, PlannerNpcMap } from './FactionPlannerMap'
import FactionPlannerPick from './FactionPlannerPick'
import type { RowDerived } from './factionDerive'
import { factionWorkIndex, type FactionQuestRef } from './factionQuests'
import type { FactionRowVm } from './useFactionRows'
import { killsOf, type RaiseContext } from './useFactionKills'

const small = { fontSize: 13, color: 'text.secondary' } as const
const num = (n: number): string => n.toLocaleString('en-US')

/** The doors the pages below the card open: the quest page's and the mob page's. */
export interface PlannerDoors extends QuestDoors {
  onOpenLoot?: (item: string) => void
}

export interface PlannerPageProps {
  target: PlannerTarget
  /** the Factions tab's live rows: every standing the card reads */
  rows: readonly FactionRowVm[] | null
  raise: RaiseContext
  /** each row's work after the work filters (not the search): the pickers' ways */
  derived: ReadonlyMap<number, RowDerived>
  /** each row's kill count after the kill filters; null while the mob catalog loads */
  killCounts: ReadonlyMap<number, number> | null
  doors: PlannerDoors
  /** plan another faction or way (the pickers) */
  onPlan: (t: PlannerTarget) => void
  /** back to the list, the faction still open */
  onClose: () => void
}

/** "Faction Planner / Keepers of the Art / Bat Wings": the first two return to the list. */
function Crumbs({ target, onClose }: { target: PlannerTarget; onClose: () => void }): JSX.Element {
  const crumb = { cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: 2, '&:hover': { color: 'primary.main' } } as const
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 1.5 }} data-testid="planner-crumbs">
      <Button size="small" startIcon={<ArrowBackIcon />} onClick={onClose} data-testid="planner-back">
        Factions
      </Button>
      <Typography component="span" sx={{ ...small, ...crumb }} onClick={onClose}>
        Faction Planner
      </Typography>
      <Typography component="span" sx={small}>/</Typography>
      <Typography component="span" sx={{ ...small, ...crumb }} onClick={onClose}>
        {target.faction}
      </Typography>
      <Typography component="span" sx={small}>/</Typography>
      <Typography component="span" sx={{ fontSize: 14, fontWeight: 700 }} data-testid="planner-crumb-name">
        {target.name}
      </Typography>
    </Stack>
  )
}

/** The Buy box: each item times the count, its cost at the newest price the log saw paid, and how many are held. */
function BuyBox({ turnIn, count, evidence }: { turnIn: PlanTurnIn; count: number; evidence: QuestEvidence }): JSX.Element {
  const crafting = useModule<CraftingSnap>(CRAFTING_MODULE)
  const items = plannerItems(turnIn.gives, count)
  return (
    <Box data-testid="planner-buy">
      <Typography sx={small}>Buy</Typography>
      {items.length === 0 && <Typography sx={small}>The turn-in takes no item the page names.</Typography>}
      {items.map((i) => {
        const buy = boughtOf(i.item, crafting?.bought)
        const cost = buy === undefined ? '' : toMaxCostWords(i.count ?? 1, buy)
        const held = heldOf(i.item, evidence)
        return (
          <Box key={i.item} sx={{ mt: 0.5 }} data-testid="planner-buy-item">
            <Typography sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.2 }}>{`${num(i.count ?? 1)} ${i.item}`}</Typography>
            <Typography sx={small}>
              {cost === '' ? 'No purchase of it in your log' : cost}
              {' · '}
              <span title={held.title}>{held.words}</span>
            </Typography>
          </Box>
        )
      })}
    </Box>
  )
}

/** The Factions tab's quest line for the clicked quest (the Ways line's own row). */
function refOf(target: PlannerTarget): FactionQuestRef | undefined {
  return byPage(factionWorkIndex().get(factionNameKey(target.faction))?.raise, target.page)
}

/** Where the clicked faction's change per turn-in comes from (the logged hit or the page's); '' when none is known. */
function perNote(sides: readonly PlanSide[], faction: string, logged: ToMaxInput['logged']): string {
  const side = plannerSideFor(sides, faction)
  if (side?.each === undefined) return ''
  return toMaxPerNote({ per: side.each, perFrom: side.fromLog === true ? 'log' : 'page', ...(logged === undefined ? {} : { loggedAt: logged.ts }), ...(logged?.dryAt === undefined ? {} : { dryAt: logged.dryAt }) }, questConWhen)
}

/** The minimap's "Show on map ›" door, when the router handed one over. */
function mapAt(doors: PlannerDoors): Pick<QuestDoors, 'onOpenMapAt'> {
  return doors.onOpenMapAt === undefined ? {} : { onOpenMapAt: doors.onOpenMapAt }
}

type BodyProps = Pick<PlannerPageProps, 'target' | 'rows' | 'raise' | 'doors'>

function QuestPlanner({ target, rows, doors }: Omit<BodyProps, 'raise'>): JSX.Element {
  const data = useQuestData()
  const prog = useQuestTabProgress(data)
  const [pageState, setPageState] = useHistoryState<Readonly<Record<string, unknown>>>('factions', 'plannerPage', {})
  const patchPageState = useCallback((patch: Record<string, unknown>) => setPageState((cur) => ({ ...cur, ...patch })), [setPageState])
  const route = useMemo(() => ({ kind: 'quest' as const, page: target.page }), [target.page])
  const rg = useRouteGraph(route, data, prog, pageState)
  const quest = data.byPage.get(target.page)
  const ref = refOf(target)
  // the graph's step for the clicked line's items, else the line itself
  const turnIn = (rg === null ? undefined : graphTurnIn(rg.graph.nodes, target.faction, ref?.items)) ?? (ref === undefined ? undefined : refTurnIn(ref))
  if (data.loading) return <CircularProgress size={20} />
  const logged = turnIn === undefined ? undefined : questLoggedHits(prog.evidence.handIns, turnIn, questCountKey)
  const sides = turnIn === undefined ? [] : plannerSides(turnIn.factions, rows, logged)
  const note = perNote(sides, target.faction, logged)
  return (
    <>
      {turnIn === undefined ? (
        <Typography sx={small} data-testid="planner-no-turnin">No turn-in of this quest raising {target.faction} is on record.</Typography>
      ) : (
        <FactionPlannerCard
          title="Turn-in planner"
          unit="turn-in"
          doing={`the ${target.name} turn-in${turnIn.npc === undefined ? '' : ` to ${turnIn.npc}`}`}
          sides={sides}
          faction={target.faction}
          left={(n) => <BuyBox turnIn={turnIn} count={n} evidence={prog.evidence} />}
          note={note}
          aside={<PlannerNpcMap npc={turnIn.npc} info={turnIn.npc === undefined ? undefined : data.npcs[turnIn.npc]} {...mapAt(doors)} />}
        />
      )}
      <Typography sx={{ ...small, mt: 2.5, mb: 0.5 }}>The quest&apos;s own page, as on the Quests tab</Typography>
      {quest === undefined ? (
        <Typography sx={small}>&quot;{target.page}&quot; is not in the app&apos;s quest data any more.</Typography>
      ) : (
        <QuestPageHost quest={quest} data={data} prog={prog} rg={rg} pageState={pageState} patchPageState={patchPageState} {...doors} />
      )}
    </>
  )
}

/** The Kill box: the count, and the kills the log credits you with on this mob. */
function KillBox({ count, mob, killed }: { count: number; mob: string; killed: number }): JSX.Element {
  return (
    <Box data-testid="planner-kill">
      <Typography sx={small}>Kill</Typography>
      <Typography sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.2 }}>{`${num(count)} ${mob}`}</Typography>
      <Typography sx={small}>{`You have killed ${num(killed)} (your log). The app has no respawn time on record for a time estimate.`}</Typography>
    </Box>
  )
}

function useKills(): ReturnType<typeof killIndex> {
  const snap = useModule<KillsSnap>('kills')
  return useMemo(() => killIndex(snap?.mobs ?? {}), [snap])
}

function MobPlanner({ target, rows, raise, doors }: BodyProps): JSX.Element {
  const kills = useKills()
  const raw = killsOf(raise.index, target.faction)
  const kill = useMemo(() => factionKillRows(raw, raise.care, { clean: false, around: null }), [raw, raise.care])
  const k = byPage(kill, target.page)
  if (raise.index === null) return <Typography sx={small}>Reading the mob pages…</Typography>
  const sides = k === undefined ? [] : plannerSides(killPlanFactions(target.faction, k), rows)
  const entry = byPage(loadedMobCatalog(), target.page)
  const killed = killsFor(kills, target.name)?.count ?? 0
  return (
    <>
      {k === undefined ? (
        <Typography sx={small} data-testid="planner-no-kill">No in-era mob page of {target.name} says a kill raises {target.faction}.</Typography>
      ) : (
        <FactionPlannerCard
          title="Kill planner"
          unit="kill"
          doing={`killing ${target.name}`}
          sides={sides}
          faction={target.faction}
          left={(n) => <KillBox count={n} mob={target.name} killed={killed} />}
          note="Counts the change the mob's wiki page states (a range: its smaller change)."
          aside={<PlannerMobMap entry={entry} {...mapAt(doors)} />}
        />
      )}
      <Typography sx={{ ...small, mt: 2.5, mb: 0.5 }}>The mob&apos;s own page, as on the Mobs tab</Typography>
      <MobPage
        key={target.page}
        target={{ mob: target.name, ...(entry === undefined ? {} : { entry }) }}
        kills={kills}
        {...(doors.onOpenLoot === undefined ? {} : { onOpenLoot: doors.onOpenLoot })}
        {...(doors.onOpenMapZone === undefined ? {} : { onOpenMapZone: doors.onOpenMapZone })}
        {...mapAt(doors)}
        {...(doors.onOpenMob === undefined ? {} : { onOpenMob: doors.onOpenMob })}
        // the Kill planner card above draws this mob's minimap already
        miniMap={false}
      />
    </>
  )
}

export default function FactionPlannerPage(p: PlannerPageProps): JSX.Element {
  const { onClose } = p
  // a new pick starts the card (To max) and the page below afresh
  const key = `${p.target.kind}:${p.target.page}:${p.target.faction}`
  // the mouse's Back and Alt+Left run the same as the button: back to the list, the faction still open
  useBackTarget(() => {
    onClose()
    return true
  })
  return (
    <Box data-testid="planner-page" data-kind={p.target.kind} sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto', pb: 4 }}>
      <Crumbs target={p.target} onClose={onClose} />
      <FactionPlannerPick target={p.target} rows={p.rows} derived={p.derived} raise={p.raise} killCounts={p.killCounts} onPlan={p.onPlan} />
      {p.target.kind === 'quest' ? (
        <QuestPlanner key={key} target={p.target} rows={p.rows} doors={p.doors} />
      ) : (
        <MobPlanner key={key} target={p.target} rows={p.rows} raise={p.raise} doors={p.doors} />
      )}
    </Box>
  )
}
