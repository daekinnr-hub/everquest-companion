// factions/factionRepeatRank.ts — THE ONE ranking of a faction's raises against what the player holds, and the
// words both pages say it in. PURE (no React, no IPC), node-testable, the factionQuests.ts arrangement.
//
// Owner, 2026-12-05, on Assist the Great Xelha (Dismal Rage Dubious, 1,687 Bone Chips in the bags): "why do we not
// show this as the recommended and REPEATABLE option for getting dismal faction up?" A repeatable turn-in is the
// easy route to a standing; one the player can do NOW, with items already held, is the best of them.
//
// THE ORDER of a faction's raises: sure repeats (marked repeatable, their receipt their own; factionQuests.ts
// `repeatsSurely`) the player can do now first, the biggest gain now leading; then the index's own order (other
// sure repeats, then one-time quests by payout). The Factions tab sorts its quest list with it, and the Quests
// tab's Factions panel points an unmet need at its first sure repeats (FactionRepeatPointer.tsx), so the two pages
// never recommend differently.
//
// HELD COUNTS are each page's own (`HeldOf`): the Factions tab reads the inventory export (its "(have N)"), the
// Quests tab its held count (loot and the export, less hand-ins and sales). Only a REPEAT STEP's row is counted:
// the page read its one item and how many a turn-in takes. A whole-quest row (a category mark, no step) does not
// say whether one turn-in takes one of each item or all of them, so it gets no count, never a guess.

import type { HeldCounts } from '@shared/types'
import { itemCountKey } from '../../lib/itemName'
import { FACTION_TIER_FLOORS } from './factionTiers'
import { repeatsSurely, type FactionQuestRef, type FactionWork } from './factionQuests'
import type { TurnInEffort } from './factionRepeatEffort'

/** How many of an item the player holds, by the item's catalog name. */
export type HeldOf = (item: string) => number

/** One faction a repeat moves besides the one being raised, summed over the turn-ins held items allow. */
export interface RepeatSide {
  name: string
  key: string
  up: boolean
  /** the signed change per turn-in, when the page states it */
  each?: number
  /** `each × now`, when stated and `now` > 0 */
  total?: number
}

/** A repeatable turn-in worked out against what the player holds. */
export interface RepeatPlan {
  /** the one item a turn-in takes; absent for a coin turn-in */
  item?: string
  /** how many of it one turn-in takes */
  per: number
  /** how many the player holds */
  have: number
  /** the turn-ins the held items allow now */
  now: number
  /** this faction's signed change per turn-in, when the page states it */
  each?: number
  /** `each × now`, when stated */
  gain?: number
  /** every other faction on the receipt, gains then losses (the receipt's own order) */
  sides: RepeatSide[]
}

/**
 * The inventory export's counts as a `HeldOf`, FOLDED onto the counting key (`foldInventory`: `+N` and a
 * trailing `*` dropped, lowercased); the item is looked up by the same key. A wiki disambiguator ("(drop)")
 * is tried bare.
 */
export function heldOfCounts(held: HeldCounts | undefined): HeldOf {
  return (item) => {
    if (held === undefined) return 0
    const name = itemCountKey(item)
    return held[name] ?? held[itemCountKey(item.replace(/\s*\([^)]*\)$/, ''))] ?? 0
  }
}

/** A sure repeat whose page read the step (one item and its count, or coin): the rows a count can be made for. */
export function repeatPlanOf(ref: FactionQuestRef, selfKey: string, held: HeldOf): RepeatPlan | null {
  if (!repeatsSurely(ref) || ref.stepOfPage === undefined) return null
  const item = ref.items.length === 1 ? ref.items[0] : undefined
  const per = ref.itemCount ?? 1
  const have = item === undefined ? 0 : held(item)
  const now = Math.floor(have / per)
  const self = ref.hits.find((h) => h.key === selfKey && h.up)
  const each = self?.amount ?? ref.amount
  const sides = ref.hits
    .filter((h) => h !== self)
    .map((h): RepeatSide => ({
      name: h.name,
      key: h.key,
      up: h.up,
      ...(h.amount === undefined ? {} : { each: h.amount }),
      ...(h.amount === undefined || now === 0 ? {} : { total: h.amount * now })
    }))
  return {
    ...(item === undefined ? {} : { item }),
    per,
    have,
    now,
    ...(each === undefined ? {} : { each, gain: each * now }),
    sides
  }
}

/** A raise's estimated effort (factionRepeatEffort.ts), or undefined when it cannot be said. */
export type EffortOf = (ref: FactionQuestRef) => TurnInEffort | undefined

/** What a raise ranks by: 0 a sure repeat doable now, 1 one whose effort is known (owner, 2026-12-06: "it's easier
 *  than camping minos"), 2 everything else (kept in the index's order). */
function tierOf(plan: RepeatPlan | null, effort: TurnInEffort | undefined): number {
  if (plan !== null && plan.now > 0) return 0
  return effort === undefined ? 2 : 1
}

/** A faction's raises: those the player can repeat NOW first (biggest gain now leading), then those with an effort
 *  estimate by faction gained a minute, the rest in their order. */
export function rankRaises(raise: readonly FactionQuestRef[], selfKey: string, held: HeldOf, effortOf?: EffortOf): FactionQuestRef[] {
  const plans = new Map(raise.map((r) => [r, repeatPlanOf(r, selfKey, held)]))
  const efforts = new Map(raise.map((r) => [r, effortOf?.(r)]))
  const gainOf = (r: FactionQuestRef): number => plans.get(r)?.gain ?? -1
  const rateOf = (r: FactionQuestRef): number => efforts.get(r)?.perMinute ?? 0
  return raise
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const ta = tierOf(plans.get(a.r) ?? null, efforts.get(a.r))
      const tb = tierOf(plans.get(b.r) ?? null, efforts.get(b.r))
      if (ta !== tb) return ta - tb
      if (ta === 0 && gainOf(a.r) !== gainOf(b.r)) return gainOf(b.r) - gainOf(a.r)
      if (ta === 1 && rateOf(a.r) !== rateOf(b.r)) return rateOf(b.r) - rateOf(a.r)
      return a.i - b.i
    })
    .map(({ r }) => r)
}

/** A recommendation: a sure repeat for the faction, with its plan when the step was read. */
export interface RepeatPick {
  ref: FactionQuestRef
  plan: RepeatPlan | null
}

/** The faction's best sure repeats in the one order (`rankRaises`), at most `max`; quests in `skip` (pages) left out. */
export function bestRepeats(
  work: FactionWork | undefined,
  selfKey: string,
  held: HeldOf,
  { max, skip, effortOf }: { max: number; skip?: ReadonlySet<string>; effortOf?: EffortOf }
): RepeatPick[] {
  const sure = (work?.raise ?? []).filter((r) => repeatsSurely(r) && skip?.has(r.page) !== true)
  return rankRaises(sure, selfKey, held, effortOf)
    .slice(0, max)
    .map((ref) => ({ ref, plan: repeatPlanOf(ref, selfKey, held) }))
}

/** The points floor of a standing word ("Kindly" 500, "Amiable" 100), or undefined when it is no rung. */
export function standingFloor(word: string): number | undefined {
  const w = word.trim().toLowerCase()
  const rung = w === 'amiable' ? 'amiably' : w === 'scowling' ? 'scowls' : w
  return FACTION_TIER_FLOORS.find((t) => t.faction === rung)?.floor
}

/** Turn-ins from `points` to `floor` at `each` a turn-in; undefined when it cannot be said (or is already reached). */
export function turnInsToReach(points: number | undefined, floor: number | undefined, each: number | undefined): number | undefined {
  if (points === undefined || floor === undefined || each === undefined || each <= 0 || points >= floor) return undefined
  return Math.ceil((floor - points) / each)
}

const signed = (n: number): string => (n > 0 ? `+${String(n)}` : n < 0 ? `−${String(-n)}` : '0')

/** "+5 each", or '' when the page states no amount. */
export function repeatEachWords(plan: RepeatPlan): string {
  return plan.each === undefined ? '' : `${signed(plan.each)} each`
}

/** "you can do 421 now = +2105", "you have 2 of 4", or '' with none held (a coin turn-in says nothing). */
export function repeatNowWords(plan: RepeatPlan): string {
  if (plan.now > 0) return `you can do ${String(plan.now)} now${plan.gain === undefined ? '' : ` = ${signed(plan.gain)}`}`
  return plan.have > 0 ? `you have ${String(plan.have)} of ${String(plan.per)}` : ''
}

/** A side faction in words: "−421 Knights of Truth" over the turn-ins now, else per turn-in, else its direction. */
export function repeatSideWords(side: RepeatSide): string {
  if (side.total !== undefined) return `${signed(side.total)} ${side.name}`
  if (side.each !== undefined) return `${signed(side.each)} ${side.name} each`
  return `${side.name} ${side.up ? 'up' : 'down'}`
}

/** "4 x Bone Chips" / "Bone Chips" / '' for a coin turn-in. */
export function repeatCostWords(plan: RepeatPlan): string {
  if (plan.item === undefined) return ''
  return plan.per > 1 ? `${String(plan.per)} x ${plan.item}` : plan.item
}
