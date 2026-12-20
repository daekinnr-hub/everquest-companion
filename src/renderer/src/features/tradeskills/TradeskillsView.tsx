// tradeskills/TradeskillsView.tsx — the Tradeskills section (fork #6; owner, 2026-11-20: "a
// dedicated tradeskill section"). One view, three screens: Home (a tile per tradeskill), a
// workbench (one tradeskill's recipe book) and Make an item (Planner.tsx: one item's plan). Which
// one is up is the tab's own remembered state, so coming back reopens the screen the player left.
//
// Recipes are the committed wiki data, served once by main (`tradeskillBook`); levels are the
// engine's `skills` module; counts held are the inventory dump. Every fold is
// shared/tradeskillBook.ts. Links out go through the app router, so Back comes home here.
//
// Links IN (appRouting `openTradeskills`, from the Loot page, the Bazaar, the Skills tab, the wish
// list, the Gear table, the item card and the item page's recipe icon) arrive as a focus: the
// tradeskill's workbench is opened on the recipe the link's item names, and the header shows a Back
// to the tab the link was on.

import { type JSX, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { Box, CircularProgress, Stack, Typography } from '@mui/material'
import type { BookIndex } from '@shared/tradeskillBook'
import { HOME_SUBTITLE } from '@shared/tradeskillHome'
import { linkedRecipe } from '@shared/tradeskillItemDoor'
import { withItem, type PlanMemory } from '@shared/tradeskillPlanMemory'
import type { Tradeskill } from '@shared/tradeskills'
import type { AppRouting, NavBack } from '../../appRouting'
import type { View } from '../../appViews'
import { OriginBack } from '../../lib/OriginBack'
import { useRestored, useViewPart } from '../../lib/useViewHistory'
import type { TradeskillFocus } from '../../lib/tradeskillLink'
import { useEraOnly } from '../planner/plannerData'
import { Planner, PlannerHomePanel, isPlanReturn, type PlanReturn } from './Planner'
import { clearPlanTrail, restorePlanner, usePlanMemory, usePlannerOpen } from './plannerMemory'
import { TradeskillsHome } from './TradeskillsHome'
import { Workbench, type BenchReturn } from './Workbench'
import { useBookIndex } from './tradeskillData'
import { DoorsProvider, type TradeskillDoors } from './tradeskillLinks'
import { benchMemoryNow, rememberLinkedPick, restoreBench, useOpenTradeskill, type BenchMemory } from './tradeskillMemory'
import { EraFilterChip } from '../../components/EraFilterChip'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { useEraView } from '../../lib/useEraFilter'
import type { EraAsk } from '@shared/eraView'

/** The doors the app's router hands the section; the section adds its own (the planner's, and which items it can plan). */
export type RouterDoors = Omit<TradeskillDoors, 'onPlanRecipe' | 'canPlan'>

/** The tab's Era chip (its last row the shared Current era switch, `eq.planner.era`), and what it hides here. */
function EraBar({ eraOnly, setEraOnly, hidden }: { eraOnly: boolean; setEraOnly: (v: boolean) => void; hidden: number }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexShrink: 0 }}>
      <HiddenByFiltersNote count={hidden} one="recipe" many="recipes" title="Recipes the Era chip leaves out. Tick their expansion there to list them." testId="tradeskills-era-hidden" />
      <EraFilterChip tab="tradeskills" later={!eraOnly} onLater={(later) => setEraOnly(!later)} />
    </Stack>
  )
}

/** How many recipes the era setting hides: the open tradeskill's, or every tradeskill's on Home. */
function hiddenCount(index: BookIndex | null, open: Tradeskill | null): number {
  if (index === null) return 0
  if (open !== null) return index.eraHidden.get(open) ?? 0
  let total = 0
  for (const n of index.eraHidden.values()) total += n
  return total
}

/** A link in from another tab: what it asked for, and the router's way to retire it once applied. */
export interface TradeskillArrival {
  focus: TradeskillFocus | null
  onConsumed: () => void
}

/**
 * Applies a link in once the book is here: writes the recipe the link's item names as the
 * workbench's pick, opens that workbench, and retires the focus. The caller draws no screen while
 * a focus waits, so the workbench mounts after the pick is written and reads it like any other.
 * An item with no recipe on that tradeskill opens the workbench as the player left it.
 */
function useArrival(arrival: TradeskillArrival, index: BookIndex | null, screens: Pick<Screens, 'show' | 'openPlan'>): void {
  const { focus, onConsumed } = arrival
  const { show, openPlan } = screens
  useEffect(() => {
    if (focus === null || index === null) return
    const { tradeskill, item } = focus
    const recipe = item === undefined ? null : linkedRecipe(index, item, tradeskill)
    if (recipe !== null && tradeskill !== undefined) rememberLinkedPick(tradeskill, recipe.id)
    show(tradeskill ?? null)
    // "Plan this item" and the item page's recipe icon: the planner over that workbench, so its
    // Back lands on the recipe; over Home for a no-skill combine, which no workbench lists.
    if (focus.plan === true && recipe !== null) openPlan(recipe.key, recipe.id)
    onConsumed()
  }, [focus, index, show, openPlan, onConsumed])
}

/** The section's screen as a link left it (the history part `screen`). */
interface ScreenMemory {
  open: Tradeskill | null
  planOpen: boolean
  plan: PlanMemory
  bench: BenchMemory | null
}

/** Which screen is up, and the moves between the three. */
interface Screens {
  /** The open workbench's tradeskill, or null for Home. Kept while the planner is over it. */
  open: Tradeskill | null
  planOpen: boolean
  plan: PlanMemory
  setPlan: (next: PlanMemory) => void
  /** What a Back from a link out restores; null on every other arrival and after any move. */
  returned: BenchReturn | PlanReturn | null
  /** Home (null) or a workbench; closes the planner. */
  show: (next: Tradeskill | null) => void
  /** The planner: on a recipe's item, on an item, or on the plan it remembers. */
  openPlan: (item?: string, recipe?: string) => void
  /** Back from the planner to what it was opened over. */
  closePlan: () => void
}

/**
 * The section's remembered screen state. A Back (or Forward) from a link out restores where the
 * recipe table (or the plan) stood: the table or the planner registers it as the history part
 * `return` (lib/viewHistory.ts). Every move here starts the planner's own way back afresh
 * (Planner.tsx walks it while it is up).
 */
function useScreens(): Screens {
  // THE SCREEN PER BACK STEP (owner 2026-12-05, "It should remember when i go back where i came from
  // always"): the open workbench, the planner, the plan and the workbench's search and pick are kept
  // in storage for every visit, so a later visit by another link would win on Back. The history part
  // `screen` holds them as THIS step left them, and is written back before the hooks below read it.
  const screen = useRestored<ScreenMemory>('tradeskills', 'screen')
  useState(() => {
    if (screen !== undefined) {
      restoreBench(screen.open, screen.bench)
      restorePlanner(screen.planOpen, screen.plan)
    }
    return null
  })
  const [open, setOpen] = useOpenTradeskill()
  const [planOpen, setPlanOpen] = usePlannerOpen()
  const [plan, setPlan] = usePlanMemory()
  useViewPart('tradeskills', 'screen', (): ScreenMemory => ({ open, planOpen, plan, bench: open === null ? null : benchMemoryNow(open) }))
  const restored = useRestored<BenchReturn | PlanReturn>('tradeskills', 'return')
  const [returned, setReturned] = useState<BenchReturn | PlanReturn | null>(restored ?? null)
  const show = useCallback(
    (next: Tradeskill | null): void => {
      setReturned(null)
      clearPlanTrail()
      setPlanOpen(false)
      setOpen(next)
    },
    [setOpen, setPlanOpen]
  )
  const openPlan = useCallback(
    (item?: string, recipe?: string): void => {
      setReturned(null)
      clearPlanTrail()
      if (item !== undefined) setPlan(withItem(plan, item, recipe ?? null))
      setPlanOpen(true)
    },
    [plan, setPlan, setPlanOpen]
  )
  const closePlan = useCallback((): void => {
    setReturned(null)
    clearPlanTrail()
    setPlanOpen(false)
  }, [setPlanOpen])
  return { open, planOpen, plan, setPlan, returned, show, openPlan, closePlan }
}

/** The screen that is up: the planner over everything, else the open workbench, else Home. */
function Screen({ screens, index, eraOnly }: { screens: Screens; index: BookIndex; eraOnly: EraAsk }): JSX.Element {
  const { open, planOpen, plan, setPlan, returned, show, openPlan, closePlan } = screens
  if (planOpen) {
    const back = { label: open === null ? 'All tradeskills' : `Back to ${open}`, go: closePlan }
    return <Planner index={index} eraOnly={eraOnly} plan={plan} setPlan={setPlan} back={back} onOpenBench={show} restoreTop={isPlanReturn(returned) ? returned.scrollTop : null} />
  }
  if (open === null) {
    const planner: ReactNode = <PlannerHomePanel index={index} eraOnly={eraOnly} plan={plan} onPlan={openPlan} />
    // A "Next" name: that workbench, on that recipe (the pick a link in from another tab writes).
    const openRecipe = (tradeskill: Tradeskill, recipeId: string): void => {
      rememberLinkedPick(tradeskill, recipeId)
      show(tradeskill)
    }
    return <TradeskillsHome index={index} onOpen={show} onOpenRecipe={openRecipe} onPlan={openPlan} planner={planner} />
  }
  return (
    <Workbench
      key={open}
      tradeskill={open}
      index={index}
      eraOnly={eraOnly}
      onHome={() => {
        show(null)
      }}
      restoreTop={returned !== null && !isPlanReturn(returned) && returned.tradeskill === open ? returned.scrollTop : null}
    />
  )
}

function TradeskillsView({ doors, nav, arrival }: { doors: RouterDoors; nav: NavBack; arrival: TradeskillArrival }): JSX.Element {
  const [eraOnly, setEraOnly] = useEraOnly()
  const era = useEraView('tradeskills', !eraOnly)
  const index = useBookIndex(era)
  const screens = useScreens()
  const { open, planOpen, openPlan } = screens
  useArrival(arrival, index, screens)
  // "Plan this item" on a workbench's recipe, and the recipe button after a craftable item's name,
  // are the section's own door, added to the router's. Inside the planner, Planner.tsx takes the button.
  const allDoors = useMemo(
    (): TradeskillDoors => ({
      ...doors,
      onPlanRecipe: (recipe) => {
        openPlan(recipe.key, recipe.id)
      },
      canPlan: (key) => index?.byItem.has(key) === true
    }),
    [doors, openPlan, index]
  )
  // While a link in waits to be applied no screen is drawn: not the workbench it is about to replace.
  const ready = index !== null && arrival.focus === null
  return (
    <DoorsProvider value={allDoors}>
      <Box data-testid="tradeskills-view" sx={{ height: '100%', display: 'flex', flexDirection: 'column', p: 2, minHeight: 0 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 1 }}>
          <OriginBack nav={nav} testId="tradeskills-back" />
          <Typography variant="h6">Tradeskills</Typography>
          {/* On Home only: what the section draws on, in one line that gives way before the title does. */}
          {ready && open === null && !planOpen && (
            <Typography variant="body2" noWrap sx={{ color: 'text.secondary', minWidth: 0 }} data-testid="tradeskills-subtitle">
              {HOME_SUBTITLE}
            </Typography>
          )}
          <Box sx={{ flexGrow: 1 }} />
          {/* The planner searches every tradeskill, so it counts what the setting hides across all of them, as Home does. */}
          <EraBar eraOnly={eraOnly} setEraOnly={setEraOnly} hidden={hiddenCount(index, planOpen ? null : open)} />
        </Stack>
        {!ready && <CircularProgress size={20} data-testid="tradeskills-loading" />}
        {ready && <Screen screens={screens} index={index} eraOnly={era} />}
      </Box>
    </DoorsProvider>
  )
}

/** The Tradeskills tab: nothing on any other view. The check lives here for App.tsx's SpellDrill reason. */
export function TradeskillsTab({ view, viewKey, routing }: { view: View; viewKey: string; routing: AppRouting }): JSX.Element | null {
  const { openLoot, openMob, openMapZone, openMapAt, openGearSearch, tradeskillFocus, clearTradeskillFocus } = routing
  const doors = useMemo(
    (): RouterDoors => ({ onOpenLoot: openLoot, onOpenMob: openMob, onOpenMapZone: openMapZone, onOpenMapAt: openMapAt, onOpenGearSearch: openGearSearch }),
    [openLoot, openMob, openMapZone, openMapAt, openGearSearch]
  )
  const arrival = useMemo((): TradeskillArrival => ({ focus: tradeskillFocus, onConsumed: clearTradeskillFocus }), [tradeskillFocus, clearTradeskillFocus])
  return view === 'tradeskills' ? <TradeskillsView key={viewKey} doors={doors} nav={routing.nav} arrival={arrival} /> : null
}
