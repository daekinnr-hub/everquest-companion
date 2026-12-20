// tradeskills/Planner.tsx — "Make an item" (owner, 2026-11-20: "perhaps you want to level a
// tradeskill to make 1 specific item (like the quiver everyone wants)"). The section's third
// screen, beside Home and a workbench: a search over every craftable item, and the chosen item's
// plan (ItemPlan.tsx).
//
// It is reached from Home's "Make an item" row (`PlannerHomePanel` below) and from "Plan this
// item" on a workbench's picked recipe. The chosen item, its recipe, the count and the materials
// marked "get it instead" are remembered across restarts, the search text for the session
// (plannerMemory.ts), so Back from a link out (an item's Loot page, a mob, the Maps tab) returns
// to the same plan; the scroll position rides the history entry (lib/viewHistory.ts), the recipe
// table's way.
//
// The recipe button after a craftable item's name (tradeskillLinks.tsx `RecipeButton`) opens that
// item's plan HERE, in place of the plan on screen, and the plan it left goes on the planner's own
// way back (the session's, plannerMemory.ts `usePlanTrail`): the Back button then names that item
// and returns to it as it stood (its recipe, count, unfolded materials and scroll). With nothing on
// the way back, Back leaves the planner as before. The mouse's Back button walks it too.

import type { EraAsk } from '@shared/eraView'
import { type JSX, type RefObject, useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { Box, Button, Paper, Stack, Typography } from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import type { BookIndex } from '@shared/tradeskillBook'
import { PLAN_HOME_TIP, itemRecipes, pickRecipe, type PlanChoice, type PlanDeps } from '@shared/tradeskillPlan'
import { pushPlanTrail, withItem, type PlanMemory } from '@shared/tradeskillPlanMemory'
import { useBackTarget } from '../../appBack'
import { useViewPart } from '../../lib/useViewHistory'
import { Tooltip } from '../../lib/Tooltip'
import type { BenchFacts } from './benchFacts'
import { ItemPlan } from './ItemPlan'
import type { OpenBench } from './ItemPlanSkills'
import { PlanSearchBox, PlanSearchResults, usePlanSearchState } from './PlannerSearch'
import { usePlanSearch, usePlanTrail } from './plannerMemory'
import { useCrafting, useGuides, useHeld, useSkillLevels } from './tradeskillData'
import { DoorsProvider, ItemLabel, useDoors, type PlanTarget, type TradeskillDoors } from './tradeskillLinks'

/** What Back restores (the history part `return`, lib/viewHistory.ts) when the reader left from the planner: where it was scrolled. */
export interface PlanReturn {
  planner: true
  scrollTop: number
}

export function isPlanReturn(state: unknown): state is PlanReturn {
  return typeof state === 'object' && state !== null && (state as { planner?: unknown }).planner === true
}

/** The plan's facts and its dependencies, read the workbench's way. */
function usePlanFacts(index: BookIndex, eraOnly: EraAsk): { facts: BenchFacts; deps: PlanDeps } {
  const held = useHeld()
  const guides = useGuides()
  const { craft, money } = useCrafting(index)
  const facts = useMemo((): BenchFacts => ({ index, held, eraOnly, craft, money, guides }), [index, held, eraOnly, craft, money, guides])
  const deps = useMemo((): PlanDeps => ({ index, guides }), [index, guides])
  return { facts, deps }
}

interface PlanScroll {
  ref: RefObject<HTMLDivElement | null>
  onScroll: () => void
  /** Where the scroller stands now. */
  top: () => number
  /** Puts the scroller at `top` once the plan on screen is `item`'s (the render after a jump). */
  jump: (item: string | null, top: number) => void
}

/**
 * The scroller's place: put back once where Back left it, and parked when the screen unmounts.
 * The parked value is kept from the last scroll, since the node is gone when a cleanup runs. A
 * jump (the recipe button, the planner's own Back) waits for the plan it is for to be drawn.
 */
function usePlanScroll(restoreTop: number | null, item: string | null): PlanScroll {
  const ref = useRef<HTMLDivElement>(null)
  const top = useRef(restoreTop ?? 0)
  const want = useRef<{ item: string | null; top: number } | null>(null)
  useLayoutEffect(() => {
    if (restoreTop !== null && ref.current !== null) ref.current.scrollTop = restoreTop
  }, [restoreTop])
  useLayoutEffect(() => {
    const wanted = want.current
    if (wanted?.item !== item || ref.current === null) return
    ref.current.scrollTop = wanted.top
    top.current = wanted.top
    want.current = null
  })
  useViewPart('tradeskills', 'return', (): PlanReturn => ({ planner: true, scrollTop: ref.current?.scrollTop ?? top.current }))
  const onScroll = useCallback((): void => {
    if (ref.current !== null) top.current = ref.current.scrollTop
  }, [])
  const at = useCallback((): number => ref.current?.scrollTop ?? top.current, [])
  const jump = useCallback((next: string | null, place: number): void => {
    want.current = { item: next, top: place }
  }, [])
  return useMemo(() => ({ ref, onScroll, top: at, jump }), [onScroll, at, jump])
}

interface TrailArgs {
  plan: PlanMemory
  setPlan: (next: PlanMemory) => void
  /** The planned item's name as drawn, for the Back button of the plan that replaces it. */
  name: string | null
  back: { label: string; go: () => void }
  scroll: PlanScroll
}

interface PlanTrailNav {
  /** The Back button: to the plan the recipe button left, else out of the planner. */
  back: { label: string; go: () => void }
  /** The section's doors with the recipe button taken here; null outside the provider (plain names). */
  doors: TradeskillDoors | null
  /** A fresh choice from the search: the way back starts again. */
  reset: () => void
}

/** The planner's own way back through the plans the recipe button opened (the header says why). */
function usePlanTrailNav({ plan, setPlan, name, back, scroll }: TrailArgs): PlanTrailNav {
  const outer = useDoors()
  const [trail, setTrail] = usePlanTrail()
  const prev = trail.at(-1) ?? null
  const stepBack = (): boolean => {
    if (prev === null) return false
    setTrail(trail.slice(0, -1))
    setPlan(prev.plan)
    scroll.jump(prev.plan.item, prev.top)
    return true
  }
  useBackTarget(stepBack)
  const doors = useMemo((): TradeskillDoors | null => {
    if (outer === null) return null
    const open = (target: PlanTarget): void => {
      // The item on screen (a material made from itself): only its recipe changes, nothing to come back to.
      if (plan.item !== null && name !== null && target.key !== plan.item) {
        setTrail(pushPlanTrail(trail, { plan, name, top: scroll.top() }))
        scroll.jump(target.key, 0)
      }
      setPlan(withItem(plan, target.key, target.id ?? null))
    }
    return { ...outer, onPlanRecipe: open }
  }, [outer, plan, setPlan, name, trail, setTrail, scroll])
  const reset = (): void => {
    if (trail.length > 0) setTrail([])
  }
  const button = prev === null ? back : { label: `Back to ${prev.name}`, go: () => void stepBack() }
  return { back: button, doors, reset }
}

export interface PlannerProps {
  index: BookIndex
  eraOnly: EraAsk
  plan: PlanMemory
  setPlan: (next: PlanMemory) => void
  /** The way out of the planner: Home, or the workbench it was opened over. */
  back: { label: string; go: () => void }
  onOpenBench: OpenBench
  /** Where the plan was scrolled when a link left the tab, after Back; null on every other arrival. */
  restoreTop: number | null
}

export function Planner({ index, eraOnly, plan, setPlan, back, onOpenBench, restoreTop }: PlannerProps): JSX.Element {
  const levels = useSkillLevels()
  const { facts, deps } = usePlanFacts(index, eraOnly)
  const [query, setQuery] = usePlanSearch()
  const search = usePlanSearchState(deps, eraOnly, query)
  const scroll = usePlanScroll(restoreTop, plan.item)
  const recipes = useMemo(() => (plan.item === null ? [] : itemRecipes(deps, plan.item)), [deps, plan.item])
  const recipe = pickRecipe(recipes, plan.recipe)
  const trail = usePlanTrailNav({ plan, setPlan, name: recipe?.item ?? null, back, scroll })
  const onPlan = (choice: PlanChoice): void => {
    setQuery('')
    trail.reset()
    setPlan(withItem(plan, choice.key))
  }
  const body = (
    <Box ref={scroll.ref} onScroll={scroll.onScroll} sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' }} data-testid="tradeskill-plan-scroll">
      <PlanSearchResults state={search} eraOnly={eraOnly} onPlan={onPlan} hint={recipe === null} />
      {!search.typed && recipe !== null && (
        <ItemPlan recipe={recipe} recipes={recipes} deps={deps} facts={facts} levels={levels} plan={plan} setPlan={setPlan} onOpenBench={onOpenBench} />
      )}
    </Box>
  )
  return (
    <Stack spacing={1} sx={{ flexGrow: 1, minHeight: 0 }} data-testid="tradeskill-planner">
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5, flexShrink: 0 }}>
        <Button size="small" startIcon={<ArrowBackIcon />} onClick={trail.back.go} data-testid="tradeskill-plan-back">
          {trail.back.label}
        </Button>
        <Typography variant="h6">Make an item</Typography>
        <PlanSearchBox query={query} onQuery={setQuery} state={search} />
      </Stack>
      <DoorsProvider value={trail.doors}>{body}</DoorsProvider>
    </Stack>
  )
}

export interface PlannerHomePanelProps {
  index: BookIndex
  eraOnly: EraAsk
  plan: PlanMemory
  /** Opens the planner, on an item when one is given, else on the plan it remembers. */
  onPlan: (item?: string) => void
}

/**
 * Home's door to the planner, on ONE row: the heading (its hover says what a plan is), the search
 * over every craftable item with how many there are, and the plan left open last time. The
 * results of a typed search open under the row.
 */
export function PlannerHomePanel({ index, eraOnly, plan, onPlan }: PlannerHomePanelProps): JSX.Element {
  const guides = useGuides()
  const deps = useMemo((): PlanDeps => ({ index, guides }), [index, guides])
  const [query, setQuery] = usePlanSearch()
  const search = usePlanSearchState(deps, eraOnly, query)
  const last = plan.item === null ? null : pickRecipe(itemRecipes(deps, plan.item), plan.recipe)
  return (
    <Paper variant="outlined" sx={{ px: 1.5, py: 1, mb: 1.5 }} data-testid="tradeskill-plan-home">
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
        <Tooltip title={PLAN_HOME_TIP}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600, flexShrink: 0 }}>
            Make an item
          </Typography>
        </Tooltip>
        <PlanSearchBox query={query} onQuery={setQuery} state={search} />
        {!search.typed && last !== null && (
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }} data-testid="tradeskill-plan-continue">
            <Typography variant="caption" sx={{ color: 'text.secondary', flexShrink: 0 }}>
              Your plan:
            </Typography>
            {/* The name opens the plan: its item page is one click further, on the plan's own head. */}
            <Box sx={{ minWidth: 0, display: 'flex' }} data-testid="tradeskill-plan-open">
              <ItemLabel
                name={last.item}
                act={() => {
                  onPlan()
                }}
              />
            </Box>
          </Stack>
        )}
      </Stack>
      <Box sx={{ mt: search.typed ? 0.5 : 0, maxHeight: '40vh', overflow: 'auto' }}>
        <PlanSearchResults
          state={search}
          eraOnly={eraOnly}
          onPlan={(choice) => {
            setQuery('')
            onPlan(choice.key)
          }}
        />
      </Box>
    </Paper>
  )
}
