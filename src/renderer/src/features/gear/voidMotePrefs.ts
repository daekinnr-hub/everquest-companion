// gear/voidMotePrefs.ts — what the Void motes tab remembers, and the words it uses.
//
// PURE AND NODE-TESTED (the `gearPrefs.ts` precedent): relative value imports, no React. Stored
// by `useVoidMotePrefs` (useGearPrefs.ts), validated on every read.

import type { ClassAbbr } from '../../../../shared/classCombo'
import type { GearStatKey } from '../../../../shared/planner/gear'
import type { PlannerInventoryHost } from '../../../../shared/planner/inventorySlots'
import type { ItemSupply, SupplyGap, SupplyKind } from '../../../../shared/planner/itemSupply'
import type { GearRole } from '../../../../shared/planner/roleWeights'
import {
  MOTE_ORDERS,
  MOTE_RULES,
  MOTE_TARGET_STATS,
  planByItem,
  planUses,
  type MoteAdvice,
  type MoteGate,
  type MoteHand,
  type MoteOrder,
  type MotePlanStep,
  type MoteTarget,
  type MoteWhy,
  type PlanLine
} from '../../../../shared/planner/voidMotes'
import { classDisplayName } from '../../../../shared/spellLevels'
import { ROLE_LABEL } from '../plan/planBlurb'
import { PLAN_ROLES } from './areaMemory'
import { columnLabel, statText } from './gearColumns'
import { hostText } from './gearCompare'

export interface VoidMotePrefs {
  /** what a gain is measured in: a focus, or one stat */
  target: MoteTarget
  order: MoteOrder
  /**
   * how many void motes the player has to spend now, 0 to 3 (owner, 2026-11-23): the week's plan
   * spends exactly that many. Remembered on this machine, like the other two, not per character:
   * the tab's choices are one `localStorage` key (`useVoidMotePrefs`).
   */
  onHand: number
  /** Void Fragments of the Beyond to spend, 0 to 3; absent until picked, when the inventory export's count stands */
  beyond?: number
}

/** The void motes to spend: the picks, and for Fragments never picked what the export holds. */
export function moteHand(p: Pick<VoidMotePrefs, 'onHand' | 'beyond'>, held: { beyond: number | null }): MoteHand {
  return { touched: p.onHand, beyond: p.beyond ?? Math.min(MOTE_RULES.perWeek, held.beyond ?? 0) }
}

/** The picker's choices: none up to the most the game lets you hold. */
export const MOTES_ON_HAND: readonly number[] = Array.from({ length: MOTE_RULES.perWeek + 1 }, (_, i) => i)

/** The Gear tab's own BEST column is the balanced focus, so it leads; a full week's motes by default. */
export const DEFAULT_MOTE_PREFS: VoidMotePrefs = { target: 'balanced', order: 'recommended', onHand: MOTE_RULES.perWeek }

/** The picker's two groups, in the order it draws them. */
export const MOTE_TARGET_ROLES: readonly GearRole[] = PLAN_ROLES
export const MOTE_TARGETS: readonly MoteTarget[] = [...PLAN_ROLES, ...MOTE_TARGET_STATS]

/**
 * A stored choice; each field falls back alone, so one bad value does not reset the rest. A value
 * from the days the list was a panel on the Gear tab carries `open` too: it is ignored.
 */
export function sanitizeMotePrefs(raw: unknown): VoidMotePrefs {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_MOTE_PREFS
  const o = raw as Record<string, unknown>
  const beyond = MOTES_ON_HAND.find((n) => n === o.beyond)
  return {
    target: MOTE_TARGETS.find((t) => t === o.target) ?? DEFAULT_MOTE_PREFS.target,
    order: MOTE_ORDERS.find((v) => v === o.order) ?? DEFAULT_MOTE_PREFS.order,
    onHand: MOTES_ON_HAND.find((n) => n === o.onHand) ?? DEFAULT_MOTE_PREFS.onHand,
    ...(beyond === undefined ? {} : { beyond })
  }
}

export const MOTE_ORDER_LABEL: Record<MoteOrder, string> = {
  recommended: 'Recommended',
  gain: 'Biggest gain',
  effort: 'Most hours saved'
}

/** One clause each (the tooltip diet): what the order ranks by. */
export const MOTE_ORDER_HINT: Record<MoteOrder, string> = {
  recommended: 'Gain times the hours of play the mote saves',
  gain: 'The largest gain for your target, whatever the tier costs',
  effort: 'The tier that would take longest to earn, first'
}

const isRole = (target: MoteTarget): target is GearRole => (PLAN_ROLES as readonly string[]).includes(target)

/** `Tank`, `AC`, `SV FIRE` — a focus by the Plan tab's name, a stat by the table's column name. */
export function moteTargetLabel(target: MoteTarget): string {
  return isRole(target) ? ROLE_LABEL[target] : columnLabel(target)
}

/** The gain cell: a focus score to one decimal, a stat in its own points; blank when nothing is gained. */
export function moteGainText(advice: Pick<MoteAdvice, 'gain'>, target: MoteTarget): string {
  if (advice.gain <= 0) return ''
  return `+${isRole(target) ? advice.gain.toFixed(1) : statText(advice.gain, target)}`
}

/**
 * The Gain header's hover. A focus is scored for the gear area's class pick, which this tab does
 * not show, so the hover names it; one stat's own points do not depend on a class.
 */
export function moteGainHint(target: MoteTarget, classes: readonly ClassAbbr[]): string {
  const base = 'What the next tier adds for your target'
  if (!isRole(target)) return base
  return `${base}, scored for ${classes.length === 0 ? 'every class' : classes.map(classDisplayName).join(', ')}`
}

/** `AC 66→70 · STR 28→30`: every stat the next tier moves; `-` where the worn tier states none. */
export function moteChangesText(advice: Pick<MoteAdvice, 'changes'>): string {
  const one = (key: GearStatKey, from: number | undefined, to: number): string =>
    `${columnLabel(key)} ${from === undefined ? '-' : statText(from, key)}→${statText(to, key)}`
  return advice.changes.map((c) => one(c.key, c.from, c.to)).join(' · ')
}

/** A +10 piece: no play but a Fragment takes it to +11, so its hours are an order, never a figure to show. */
const onlyFragment = (gate: MoteGate | undefined): boolean => gate === 'cross' || gate === 'noFragment'

/** `190 h`, `5.1 h`: the hours of play the mote saves; `no other way` from +10. */
export function moteHoursText(advice: Pick<MoteAdvice, 'hours'> & { gate?: MoteGate }): string {
  if (onlyFragment(advice.gate)) return 'no other way'
  return `${advice.hours >= 20 ? Math.round(advice.hours).toLocaleString('en-US') : String(advice.hours)} h`
}

/**
 * The hours cell's hover: what the tier costs, and which road would mostly pay for it. In item
 * experience, the unit the source hover uses: a dropped +4 copy is worth 16, so 128 is not 128 copies.
 */
export function moteHoursTitle(advice: Pick<MoteAdvice, 'copies' | 'road'> & { gate?: MoteGate }): string {
  if (onlyFragment(advice.gate)) return 'Nothing but a Void Fragment of the Beyond crosses to +11'
  const road = advice.road === 'copies' ? 'mostly by farming copies' : 'mostly by motes and fragments'
  return `Without a mote: ${advice.copies.toLocaleString('en-US')} item experience, ${road}`
}

export const SUPPLY_LABEL: Record<SupplyKind, string> = {
  raid: 'Raid boss',
  raidZone: 'Raid zone',
  camp: 'Camp',
  quest: 'Quest',
  crafted: 'Crafted',
  unknown: 'Not listed'
}

/** `1 in 8`, `89% of kills`: a chance as a player says it (a high one reads as a share, not "1 in 1"). */
function oneIn(chance: number): string {
  if (chance >= 0.95) return 'every kill'
  if (chance > 0.6) return `${String(Math.round(chance * 100))}% of kills`
  return `1 in ${String(Math.max(2, Math.round(1 / chance)))}`
}

/** `9.5 min`, `2 h`: a stated respawn. */
function respawnText(seconds: number): string {
  return seconds >= 3600 ? `${String(Math.round(seconds / 360) / 10)} h` : `${String(Math.round(seconds / 6) / 10)} min`
}

/** The source cell: where copies come from and the one fact that prices them. */
export function moteSourceText(supply: ItemSupply | undefined): string {
  if (supply === undefined) return SUPPLY_LABEL.unknown
  const label = SUPPLY_LABEL[supply.kind]
  if (supply.kind === 'quest' || supply.kind === 'crafted') return `${label}: copies come at +0`
  if (supply.kind === 'raid') {
    // The week's first kill, then the later ones when they count (`itemSupply.RERUN_BOSSES`, `RERUN_FAVOURS`).
    const later = supply.rerun === undefined ? '' : `; daily repeats, ${oneIn(supply.rerun)}`
    return `${label}: weekly kill${supply.chance === undefined ? '' : `, ${oneIn(supply.chance)}`}${later}`
  }
  if (supply.chance === undefined) return label
  const hard = (supply.hard ?? []).some((h) => h === 'level' || h === 'mechanics') ? ', hard fight' : ''
  return `${label}: ${oneIn(supply.chance)}${supply.respawn === undefined ? '' : `, ${respawnText(supply.respawn)} respawn`}${hard}`
}

const GAP_TEXT: Record<SupplyGap, string> = {
  respawn: 'respawn',
  loot: 'loot list',
  spawn: 'spawn points',
  source: 'source'
}

/** The source cell's hover: who, how much a week, and what the estimate had to assume. */
export function moteSourceTitle(supply: ItemSupply | undefined): string {
  if (supply?.perWeek === undefined) return 'No page lists where it comes from, so only motes and fragments are counted'
  const from = supply.from === undefined ? '' : `${supply.from}: `
  const roads = supply.roads > 1 ? ` over ${String(supply.roads)} sources` : ''
  const assumed = supply.assumed === undefined ? '' : `; ${supply.assumed.map((g) => GAP_TEXT[g]).join(', ')} assumed`
  return `${from}about ${String(supply.perWeek)} experience a week${roads}${assumed}`
}

/** Why a row is not a pick yet, or `''` when it may be one. */
export function moteGateText(advice: Pick<MoteAdvice, 'gate' | 'gain'>): string {
  if (advice.gain <= 0) return 'No gain for your target'
  if (advice.gate === 'cross') return 'One void mote fills half the +10 bar, then a Void Fragment of the Beyond crosses to +11'
  if (advice.gate === 'noFragment') return '+11 takes a Void Fragment of the Beyond and one more void mote'
  if (advice.gate === 'early') return `Below +${String(MOTE_RULES.minTier)}: ordinary motes get it there`
  return advice.gate === 'rare' ? `Below +${String(MOTE_RULES.minTier)}, but copies barely exist` : ''
}

/** What the tab knows when it has no row to draw. */
export interface MoteEmptyState {
  /** the item data's first read has settled */
  indexReady: boolean
  /** the item data states a version this build does not know */
  indexRefused: boolean
  /** the item data holds any item at all */
  hasRows: boolean
  inventoryReady: boolean
  hasDump: boolean
  /** worn items below +11 the item data does not know (`moteUnranked`) */
  unranked: number
  /** the in-game command that writes the dump */
  command: string
}

/**
 * Why there is no list: no dump is the command, never "you wear nothing" (the hover card's rule).
 * The item data comes first: without it no worn item finds its row, and that is not "all +11".
 */
export function moteEmptyText(s: MoteEmptyState): string {
  if (s.indexRefused) return 'This build cannot read the gear index it was served - it states a newer version.'
  if (!s.indexReady) return 'Reading the item database…'
  if (!s.hasRows) return 'The item data could not be read, so nothing can be ranked.'
  if (!s.inventoryReady) return 'Reading your inventory…'
  if (!s.hasDump) return `No inventory dump for this character yet. Type ${s.command} in game.`
  // An empty list with a dump proves only this much: nothing it could rank is below +11. It may be
  // that everything is +11, or that nothing is worn at all, so neither is claimed.
  if (s.unranked > 0) return 'Nothing to rank: every worn piece below +11 is missing from the item data.'
  return 'Nothing to rank: no worn piece is below +11.'
}

/** `Not ranked: Bracer of Hate +8 (not in the item data)`: the worn items the list leaves out; `''` for none. */
export function moteUnrankedText(hosts: readonly PlannerInventoryHost[]): string {
  if (hosts.length === 0) return ''
  return `Not ranked: ${hosts.map(hostText).join(', ')} (not in the item data)`
}

/** `2 motes`, `1 mote`. */
const motesText = (n: number): string => `${String(n)} ${n === 1 ? 'mote' : 'motes'}`

/** The same for a plan line, naming the Fragments: `2 motes, 1 a Fragment`, `2 Fragments`. */
function lineMotes(p: PlanLine): string {
  if (p.beyond === 0) return motesText(p.motes)
  if (p.beyond === p.motes) return `${String(p.beyond)} ${p.beyond === 1 ? 'Fragment' : 'Fragments'}`
  return `${motesText(p.motes)}, ${String(p.beyond)} a Fragment`
}

/**
 * `Indicolite Breastplate +9→+10 (1 mote) · Earring of Bashing +8→+10 (2 motes)`: the week's motes,
 * one item each, with the count said in words (Malkil, 2026-11-23, read the table's bare number as
 * the count; the line says it so nobody has to guess).
 */
export function motePlanText(plan: readonly MotePlanStep[]): string {
  return planByItem(plan)
    .map((p) => `${p.name} +${String(p.from)}→+${String(p.to)} (${lineMotes(p)})`)
    .join(' · ')
}

const ORDER_WORDS: Record<MoteOrder, string> = { recommended: 'recommended', gain: 'biggest gain', effort: 'most hours saved' }

/**
 * The line above the table: what a highlighted row and its number mean. The plan is the Recommended
 * one under every sort (owner's default, 2026-11-23), so under another sort the line says so: the
 * tester read "Biggest gain" keeping the highlights as a bug. `''` when nothing is highlighted.
 */
export function moteLegendText(order: MoteOrder, plan: readonly MotePlanStep[]): string {
  if (plan.length === 0) return ''
  const count = 'the number is how many motes that item gets'
  if (order === 'recommended') return `Highlighted rows are where this week's motes go; ${count}. Sorting changes only the order.`
  return `Sorted by ${ORDER_WORDS[order]}. The highlighted rows are still the Recommended plan for this week's motes; ${count}.`
}

/** `copies come from Terror and 3 others (Raid boss: weekly kill, 1 in 8)`: how copies are come by. */
function copiesClause(supply: ItemSupply | undefined): string {
  if (supply?.perWeek === undefined) return 'no page lists where copies come from'
  if (supply.kind === 'crafted') return 'copies are crafted, at +0'
  const others = supply.roads > 1 ? ` and ${String(supply.roads - 1)} ${supply.roads === 2 ? 'other' : 'others'}` : ''
  return `copies come from ${supply.from ?? 'its source'}${others} (${moteSourceText(supply)})`
}

/**
 * Why the first mote went on this item, from the ranking's own numbers: it led the ready rows on
 * gain, on hours, on both, or on neither (then it is the best of the two multiplied, as the
 * Recommended order is).
 */
function whyClause(why: MoteWhy, target: MoteTarget): string {
  const label = moteTargetLabel(target)
  const gain = moteGainText(why, target)
  if (why.gate === 'cross') return `the biggest gain for ${label} of the +10 pieces left (${gain}), and only a Fragment crosses to +11`
  const hours = moteHoursText(why)
  let text: string
  if (why.ready <= 1) text = `the only item ready for one (${gain} ${label}, saves ${hours})`
  else if (why.mostGain && why.mostHours) text = `the biggest gain for ${label} (${gain}) and the most hours saved (${hours})`
  else if (why.mostGain) text = `the biggest gain for ${label} (${gain}), saving ${hours}`
  else if (why.mostHours) text = `the most hours saved (${hours}), for ${gain} ${label}`
  else text = `the best gain times hours saved (${gain} ${label} over ${hours})`
  return why.gate === 'rare' ? `${text}, allowed below +${String(MOTE_RULES.minTier)} because copies barely exist` : text
}

/**
 * The lines beneath the list (tester Malkil, 2026-11-23: "Perhaps it needs to describe its
 * reasoning beneath the list"): one per planned item, then the motes held, if any. Built only from
 * what the plan recorded (`MoteWhy`). No plan, no lines: the line above already says to hold them.
 */
export function motePlanReasons(plan: readonly MotePlanStep[], target: MoteTarget, motes: number | MoteHand = MOTE_RULES.perWeek): string[] {
  if (plan.length === 0) return []
  const lines = planByItem(plan).map((p) => {
    // Copies buy none of +10 to +11, so where they come from is no reason there.
    const copies = p.why.gate === 'cross' ? '' : `; ${copiesClause(p.why.supply)}`
    const again = p.to - p.from > 1 ? ', and still first when weighed again a tier up' : ''
    return `${lineMotes(p)} on ${p.name}, +${String(p.from)} to +${String(p.to)}: ${whyClause(p.why, target)}${again}${copies}.`
  })
  const held = heldAfter(plan, motes)
  if (held.touched > 0) lines.push(`Hold ${String(held.touched)}: nothing else you wear is ready for one yet.`)
  if (held.beyond > 0) lines.push(`Hold ${String(held.beyond)} ${held.beyond === 1 ? 'Fragment' : 'Fragments'} for +10 to +11.`)
  return lines
}

/** What the plan leaves on hand; a bare number is that many Potentials. */
function heldAfter(plan: readonly MotePlanStep[], motes: number | MoteHand): MoteHand {
  const used = planUses(plan)
  const hand = typeof motes === 'number' ? { touched: motes, beyond: 0 } : motes
  return { touched: hand.touched - used.touched, beyond: hand.beyond - used.beyond }
}

/**
 * The line above the list: where the week's motes go, and how many are left to hold. `motes` is
 * how many the player has on hand; with none there is nothing to plan, which is not "not ready".
 */
export function motePlanLine(plan: readonly MotePlanStep[], motes: number | MoteHand = MOTE_RULES.perWeek): string {
  const left = heldAfter(plan, motes)
  const held = left.touched + left.beyond
  if (plan.length === 0) return held <= 0 ? 'No void motes to spend this week' : `Nothing you wear is ready for a mote yet: hold them`
  return `This week: ${motePlanText(plan)}${held > 0 ? ` · hold ${String(held)}` : ''}`
}
