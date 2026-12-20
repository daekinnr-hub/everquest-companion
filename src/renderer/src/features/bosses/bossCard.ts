// bosses/bossCard.ts — what one roster entry SAYS, whichever way it is drawn (a List row or a Tile):
// the corner chip and whether the entry reads as "you have this one", the date line's hover, the
// mob page a click opens, and the initials a missing portrait falls back to. Pure, so a node test
// pins the sentences the two views share; BossListRow.tsx and BossTile.tsx only draw them.

import type { TargetStatus } from './bossStatus'
import type { BossDensity } from './raidBoard'
import type { LadderRung, TierLock } from './lockout'
import type { BaseRungMark } from './DifficultyLadder'
import type { MobTarget } from '../mobs/mobTarget'
import type { BossReading } from './bossReadings'
// RELATIVE value imports (the lockout.ts precedent): this module is node-tested, where `@shared`
// does not resolve. tierChip.ts reaches shared/kills.ts the same way.
import { LIST_KILL_STYLE, tierStyle, type TierStyle } from '../../lib/tierChip'
import { formatDateTime } from '../../lib/formatDate'
import { TIER_OPEN_WORLD, TIER_UNKNOWN } from '../../../../shared/kills'

/**
 * One roster entry as a view draws it - a List row or a Tile. `s` is what the entry DRAWS (under the
 * loadout grouping, the target seen through one tier run); the ladder, the hand mark and the mob page
 * read the WHOLE target (BossSections.tsx says why).
 */
export interface EntryProps {
  s: TargetStatus
  /** the boss's facts, marks and voidling as the board reads them (bossReadings.ts) */
  reading: BossReading
  /** how much the entry shows: the toolbar's four sizes, smallest to biggest (raidBoard.BOSS_DENSITIES) */
  density: BossDensity
  flash: boolean
  /** present = THIS WEEK: the difficulties this entry is locked at (empty = open) */
  lock?: TierLock[]
  /** the five rungs (week only), from the whole target */
  ladder?: LadderRung[]
  /** the d0 hand mark (week only) */
  baseMark?: BaseRungMark
  onOpen: () => void
  /** hidden from the board (issue #32): drawn only under the toolbar's peek, dimmed */
  hidden: boolean
  onToggleHidden?: () => void
}

/** The chip's text and colour, and whether the entry lights up. */
export interface ChipFacts {
  on: boolean
  label: string
  style: TierStyle
}

/**
 * What the corner chip says, and whether the entry reads as "you have this one".
 *
 * TWO READINGS, ONE ENTRY (JOS-74). Without a `lock` this is the OVERALL roster: the chip is the
 * highest tier you have ever killed the target at, and an undefeated target greys out under a
 * neutral "not defeated". WITH a `lock` (THIS WEEK) the same slot reports the highest difficulty
 * you are on lockout at, so the entry lights up for what you have taken this week and greys out
 * for what is still open. An empty `lock` is "open", which is not the same as "never killed".
 * The chip states the highest tier and nothing else (owner ruling 2026-08-09); the ladder carries
 * the per-tier picture.
 */
export function chipFacts(s: TargetStatus, lock?: TierLock[]): ChipFacts {
  // A kill only the achievements export states (raidListKills.ts): D?, never a difficulty it does not give.
  if (!lock && s.fromList) return { on: true, label: LIST_KILL_STYLE.label, style: LIST_KILL_STYLE }
  const tier = tierStyle(s.bestTier)
  if (!lock) return { on: s.killed, label: s.killed ? tier.label : 'not defeated', style: tier }
  const top = lock[lock.length - 1]
  if (!top) return { on: false, label: 'open', style: tier }
  const style = tierStyle(top.tier)
  return { on: true, label: style.label, style }
}

/** One row of the detail panel's summary (no boss shown): a chip and how many targets it holds. */
export interface SummaryRow {
  style: TierStyle
  n: number
}

/**
 * The summary's rows, highest difficulty first, in the mode's reading.
 *
 * THIS WEEK: the five rungs, each the targets with that difficulty cleared this week (a target counts on every rung
 * it cleared, as the ladders show it). OVERALL: each defeated target ONCE, under the chip its card shows, so the rows
 * add up to the tally (coordinator, 2026-12-14): D4 to D0, then D? (the difficulty is not known: no zone line, or a
 * kill only the achievements export states), always; then OW (open world only) when any target reads so.
 */
export function summaryRows(roster: readonly TargetStatus[], lockOf?: (s: TargetStatus) => TierLock[]): SummaryRow[] {
  const ladder = [4, 3, 2, 1, 0].map((t) => tierStyle(t))
  if (lockOf) return ladder.map((style, i) => ({ style, n: roster.filter((s) => lockOf(s).some((l) => l.tier === 4 - i)).length }))
  const byLabel = new Map<string, number>()
  for (const s of roster) {
    if (!s.killed) continue
    const { label } = chipFacts(s)
    byLabel.set(label, (byLabel.get(label) ?? 0) + 1)
  }
  const of = (style: TierStyle): SummaryRow => ({ style, n: byLabel.get(style.label) ?? 0 })
  const rows = [...ladder, tierStyle(TIER_UNKNOWN)].map(of)
  const ow = of(tierStyle(TIER_OPEN_WORLD))
  return ow.n > 0 ? [...rows, ow] : rows
}

/** One boss in the summary's need lists (your class quests, your wish list): why it qualifies and the chip's words. */
export interface SummaryPick {
  s: TargetStatus
  why: readonly string[]
  label: string
}

/** The words a mini's need chip adds while "Show mini bosses" is off: the board does not draw it, so the chip says why. */
export const MINI_PICK_MARK = '(mini boss)'

/**
 * The summary's need list over `needs`, the roster BEFORE the minis cut: A NEED IS NEVER HIDDEN (coordinator,
 * 2026-12-15, on the "Show mini bosses" switch). A mini whose drop a class quest or the wish list needs is listed even
 * while the switch is off, marked `(mini boss)`; its chip pins it in the panel like any other. `whyOf` is the target's
 * quests or wished drops (empty = it does not qualify).
 */
export function summaryPicks(needs: readonly TargetStatus[], whyOf: (s: TargetStatus) => readonly string[], showMinis: boolean): SummaryPick[] {
  return needs.flatMap((s) => {
    const why = whyOf(s)
    if (why.length === 0) return []
    const marked = !showMinis && s.target.mini === true
    return [{ s, why, label: marked ? `${s.target.name} ${MINI_PICK_MARK}` : s.target.name }]
  })
}

/** Where a date would be, for a kill only the achievements export states: a narrow cell's word, a wide one's. */
export const LIST_KILL_SHORT = 'export'
export const LIST_KILL_LONG = 'achievements export'

/** That kill's hover and the detail panel's source line: what it rests on and what it cannot say. */
export const LIST_KILL_NOTE =
  'Your /outputfile achievements export marks this boss killed; the log never saw the kill, so its date and difficulty are not known (D?).'

/** The date line's hover: first and last kill when they differ, else the one kill; a list-only kill, its source. */
export function killDateTitle(s: Pick<TargetStatus, 'firstTs' | 'lastTs' | 'fromList'>): string {
  if (s.fromList) return LIST_KILL_NOTE
  return s.firstTs && s.firstTs !== s.lastTs
    ? `First ${formatDateTime(s.firstTs)} · Last ${formatDateTime(s.lastTs)}`
    : `Defeated ${formatDateTime(s.lastTs || s.firstTs)}`
}

/** The tier's word without its label, for beside its own chip: `D1 · Awakened` → `Awakened` (and `D? · ...`). */
export const tierWord = (style: TierStyle): string => style.long.replace(/^D[\d?] · /, '')

/** A drop chip's label: the full name, cut with an ellipsis only past `CHIP_NAME_MAX` (the hover has it all). */
export const CHIP_NAME_MAX = 22
export const chipName = (item: string): string => (item.length > CHIP_NAME_MAX ? `${item.slice(0, CHIP_NAME_MAX - 1).trimEnd()}…` : item)

/** `1 kill` / `12 kills`. */
export const killCountText = (n: number): string => `${String(n)} kill${n === 1 ? '' : 's'}`

/**
 * The entry's name as the e2e reads it: `data-boss` (the entry's own text names it for a screen reader).
 * There is no hover title any more (owner, 2026-12-12): resting on the entry fills the detail panel, and a
 * native tooltip with the old "<name> - drops, quests, your kills" popped up over it.
 */
export const entryLabel = (name: string): { 'data-boss': string } => ({ 'data-boss': name })

/**
 * What an entry hands the app-wide mob page. A roster entry carries no consider, so the page
 * renders without the con block; the kill facts are the status the roster already computed.
 */
export function mobTargetForStatus(t: TargetStatus): MobTarget {
  return {
    mob: t.target.name,
    kill: t.count > 0 ? { count: t.count, bestTier: t.bestTier, firstTs: t.firstTs, lastTs: t.lastTs } : undefined
  }
}

/** `Lord Nagafen` → `LN`: the portrait's fallback when the image is missing or fails. */
export function bossInitials(name: string): string {
  return name
    .replace(/[^A-Za-z ]/g, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
}
