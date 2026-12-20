// gear/bisAimText.ts: WHAT THE BEST IN SLOT TAB SAYS WHILE IT AIMS FOR THE PLAYER'S OWN NUMBERS ("Hit my
// targets"; owner, 2026-12-12): the line above the cards, the totals rows with a target each, and the
// words on a card. Pure, like `bisText.ts`, whose row helpers it uses. It says what is reached and what is
// short, never more: CHA 553 cannot be had at all, and the table says so beside it.

import type { GearRow } from '../../../../shared/planner/gear'
import { aimGear, aimLabel, aimShort, aimLane, aimStats, aimTotal, reaches, type AimReading, type AimTargets } from '../../../../shared/planner/aimStats'
import type { OutsideStats } from '../../../../shared/planner/statOutside'
import { WORN_CAPS, isAttribute } from '../../../../shared/planner/statCaps'
import { RANKED_TIERS, type AimStat, type TierSetup } from '../../../../shared/planner/tierChips'
import type { TierModel, TierTerm } from '../../../../shared/planner/tierWeights'
import { ITEM_AC_NOTE, buffWords, changeOf, countedText, fillOf, outsideText, totalText, type TotalsRow } from './bisText'

/** The most of a stat any gear gives, where worked out (`mostPossible`). */
export type MostPossible = Readonly<Partial<Record<AimStat, number>>>

/** How far short, in whole points, never "0 short". */
const missing = (total: number, target: number): string => String(Math.max(1, Math.ceil(target - total - 1e-6)))

/** A target this stat cannot reach even alone: the most there is, else undefined. */
function ceiling(stat: AimStat, target: number, most: MostPossible): string | undefined {
  const top = most[stat]
  return top === undefined || reaches(top, target) ? undefined : String(Math.floor(top))
}

/** The targets set on stats the board has Unassigned: they are not aimed for. */
const unassigned = (setup: TierSetup, targets: AimTargets): AimStat[] => aimStats(setup.split).filter((s) => (targets[s] ?? 0) > 0 && aimLane(s, setup) === 'Off')

/**
 * The line above the cards: `Reaches 4 of 6 targets. Short: AGI 18, CHA 344 (most possible 492).` and, for a
 * target on a stat in Unassigned, that it is not aimed for. With no target in force the sheet is by tier.
 */
export function aimSummary(readings: readonly AimReading[] | undefined, setup: TierSetup, targets: AimTargets, most: MostPossible = {}): string {
  const off = unassigned(setup, targets).map(aimLabel)
  const idle = off.length === 0 ? '' : ` Not aimed for, Unassigned on your board: ${off.join(', ')}.`
  if (readings === undefined || readings.length === 0) {
    return off.length === 0 ? 'No targets yet, so this is best by tier. Pick a set or type your own numbers in the Target column below.' : `No target counts yet, so this is best by tier.${idle}`
  }
  const short = aimShort(readings)
  const reached = readings.length - short.length
  const head = short.length === 0 ? `Reaches ${readings.length === 1 ? 'your target' : `all ${String(readings.length)} targets`}.` : `Reaches ${String(reached)} of ${String(readings.length)} targets.`
  if (short.length === 0) return `${head}${idle}`
  const words = short.map((r) => {
    const top = ceiling(r.stat, r.target, most)
    return `${aimLabel(r.stat)} ${missing(r.total, r.target)}${top === undefined ? '' : ` (most possible ${top})`}`
  })
  return `${head} Short: ${words.join(', ')}.${idle}`
}

/** A row's stat in full: what an HP or Mana target leaves to the attribute that has its own. */
function rowLabel(stat: AimStat): string {
  if (stat === 'HP') return 'HP (without STA)'
  return stat === 'MANA' ? 'Mana (without INT/WIS)' : aimLabel(stat)
}

/** What stands beside the gear, in words. */
function besideWhy(stat: AimStat, outside: OutsideStats): string | undefined {
  if (isAttribute(stat)) return outsideText(stat, outside)
  // A stat no counted buff gives still names the suggested ones not counted (and AC its unit).
  const why = buffWords(stat === 'HP' ? ['HP'] : stat === 'MANA' ? ['MP'] : undefined, stat, outside)
  return why === '' ? undefined : why
}

export interface AimTable {
  setup: TierSetup
  targets: AimTargets
  beside: AimTargets
  outside: OutsideStats
  model: Pick<TierModel, 'valuesOf'>
  hasteCap?: number
  most?: MostPossible
}

/** The target half of a row. */
function targetOf(stat: AimStat, total: number, worn: number, { targets, setup, most = {} }: AimTable): Pick<TotalsRow, 'cap' | 'capped' | 'capValue' | 'wornReached' | 'fill' | 'aim'> {
  const target = targets[stat]
  if (target === undefined) return { cap: '', capped: false, wornReached: false }
  const reached = reaches(total, target)
  const idle = aimLane(stat, setup) === 'Off'
  const top = idle ? undefined : ceiling(stat, target, most)
  const note = idle ? 'not aimed for' : reached ? 'reached' : `${missing(total, target)} short`
  return { cap: String(target), capped: reached, capValue: target, wornReached: reaches(worn, target), ...fillOf(total, target), aim: { reached, idle, note, ...(top === undefined ? {} : { most: `most possible: ${top}` }) } }
}

const END_REGEN_WHY = `Worn gear counts up to ${String(WORN_CAPS.END_REGEN?.value)} endurance regen.`

/**
 * The totals rows: every stat the board ranks, and every one with a target, best lane first. STA, WIS and
 * INT have rows of their own here; "Best with buffs" is what is held to the target.
 */
export function aimRows(best: readonly Pick<GearRow, 'stats'>[], worn: readonly Pick<GearRow, 'stats'>[], table: AimTable): TotalsRow[] {
  const { setup, targets, beside, outside, model, hasteCap } = table
  const rank = (s: AimStat): number => (RANKED_TIERS as readonly string[]).indexOf(aimLane(s, setup))
  const laneOrder = (s: AimStat): number => (rank(s) < 0 ? RANKED_TIERS.length : rank(s))
  const rows = aimStats(setup.split).flatMap((stat): TotalsRow[] => {
    const gear = { best: aimGear(best, stat, model, hasteCap), worn: aimGear(worn, stat, model, hasteCap) }
    const n = beside[stat] ?? 0
    const silent = gear.best === 0 && gear.worn === 0 && n === 0
    if (targets[stat] === undefined && (rank(stat) < 0 || silent)) return []
    const total = { best: aimTotal(stat, gear.best, n), worn: aimTotal(stat, gear.worn, n) }
    const target = targetOf(stat, total.best, total.worn, table)
    return [
      {
        chip: stat,
        label: rowLabel(stat),
        ...(stat === 'AC' ? { labelWhy: ITEM_AC_NOTE } : {}),
        tier: aimLane(stat, setup),
        best: totalText(stat, gear.best),
        worn: totalText(stat, gear.worn),
        ...(n === 0 ? {} : { outside: `${n > 0 ? '+' : ''}${totalText(stat, n)}`, outsideN: n }),
        outsideWhy: besideWhy(stat, outside),
        withBuffs: totalText(stat, total.best),
        ...(stat === 'END_REGEN' && gear.best > total.best - n ? { withBuffsWhy: END_REGEN_WHY } : {}),
        ...target,
        ...changeOf(stat, gear.best, gear.worn, target.capped && target.wornReached)
      }
    ]
  })
  return rows.sort((a, b) => laneOrder(a.chip as AimStat) - laneOrder(b.chip as AimStat))
}

/** In the hover, for an item only partly under a target: how much of each stat still goes towards it. */
export function pastTargetText(name: string, terms: readonly Pick<TierTerm, 'chip' | 'stat' | 'value' | 'counted'>[]): string | undefined {
  const over = terms.filter((t) => t.counted !== undefined)
  if (over.length === 0) return undefined
  const words = over.map((t) => `${countedText(t.counted ?? 0)} of its ${countedText(t.value)} ${aimLabel(t.stat ?? (t.chip as AimStat))}`)
  return `${name}: your targets still need ${words.join(', ')}.`
}
