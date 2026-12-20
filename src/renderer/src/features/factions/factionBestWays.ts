// factions/factionBestWays.ts — THE WORK FIRST, as the Factions tab remake asked (owner, 2026-12-07, from the approved
// mockup): which races are closest to unlocking, each faction's best way in one short line, and the quick wins.
// PURE (no React, no IPC), node-testable, the factionRepeatRank.ts arrangement.
//
//   raceCards   the race unlocks still to earn as cards, closest first: the points left over every required
//               faction not yet done (live standing to the faction's own cap), fewest first; a faction the
//               faction export does not list has no known distance, so its race sorts after the measured ones.
//               A requirement is done when the achievements export marked it complete or the live standing is at
//               the cap; a race is open when the export OR the log completed it (useFactionRows'
//               `withLoggedRaceUnlocks`, already applied to the claims this reads).
//   bestWay     a faction's best way: the first of the Ways list (shared/factionWays.ts `factionWays`, `byBestWay`:
//               buyable first, then the least cared-about loss, then fewest repeats to max), the ranking the opened
//               row's Best ways tab draws, and its cost in words; `bestLineOf` adds its buyable mark and run loss.
//   quickWins   the factions closest to their next rung or to max, with a known way: the repeats of the best way
//               to that mark, fewest first. Untouched factions (standing 0) and Ignored ones are left out: a quick
//               win is work on a faction the player is already raising.
//   folded…     which race cards are folded to their title row (owner, 2026-12-07: "make it so i can minimize each
//               faction to just the title row"): the stored pref is a JSON list of race names, null when none is
//               folded; a garbled value reads as none folded rather than throwing in a render.

import { lossWords, type FactionWay, type WayBuy } from '../../../../shared/factionWays'
import { plannableWays } from '../../../../shared/factionLogWays'
import { factionNameKey } from '../../../../shared/outputs/factions'
import type { RaceUnlockClaim } from '../../../../shared/outputs/achievements'
import { CONSIDER_FACTION_LABEL } from '../../../../shared/considerFaction'
import { nextTier } from './factionTiers'

/** What these helpers read of a standings row (useFactionRows.ts `FactionRowVm`). */
export interface StandingRow {
  id: number
  name: string
  key: string
  standing: number
  cap: number
  toMax: number
  /** 0 to 100 from the scale floor to the cap */
  pct: number
}

/** One faction a race still needs, or has. */
export interface RaceNeed {
  name: string
  done: boolean
  /** the standings row; absent when the faction export does not list the faction */
  row?: StandingRow
  /** points to the cap; 0 when done; undefined when unknown */
  toGo?: number
}

export interface RaceCard {
  race: string
  needs: RaceNeed[]
  /** the points left over the needs whose distance is known */
  pointsLeft: number
  /** how many needs are not done */
  missing: number
  /** a need whose distance is unknown (not in the faction export) */
  unknown: boolean
}

function needOf(f: RaceUnlockClaim['factions'][number], byKey: ReadonlyMap<string, StandingRow>): RaceNeed {
  const row = byKey.get(factionNameKey(f.name))
  const done = f.complete || (row !== undefined && row.toMax <= 0)
  const toGo = done ? 0 : row?.toMax
  return { name: row?.name ?? f.name, done, ...(row === undefined ? {} : { row }), ...(toGo === undefined ? {} : { toGo }) }
}

function cardOf(c: RaceUnlockClaim, byKey: ReadonlyMap<string, StandingRow>): RaceCard {
  const needs = c.factions.map((f) => needOf(f, byKey))
  return {
    race: c.race,
    needs,
    pointsLeft: needs.reduce((s, n) => s + (n.toGo ?? 0), 0),
    missing: needs.filter((n) => !n.done).length,
    unknown: needs.some((n) => !n.done && n.toGo === undefined)
  }
}

/**
 * The open races (names, the claims' order), the same races as cards (`openCards`, same order: a click on a ✓
 * name opens its card; owner, 2026-12-09: "click a done one to expand it back to a normal panel so i can see what
 * the 3 factions are"), and the races to earn as cards, closest first. Which race is open is the claim's word alone.
 */
export function raceCards(
  races: readonly RaceUnlockClaim[],
  rows: readonly StandingRow[]
): { open: string[]; openCards: RaceCard[]; toEarn: RaceCard[] } {
  const byKey = new Map(rows.map((r) => [factionNameKey(r.name), r]))
  const open: string[] = []
  const openCards: RaceCard[] = []
  const toEarn: RaceCard[] = []
  for (const c of races) {
    if (c.complete) {
      open.push(c.race)
      openCards.push(cardOf(c, byKey))
      continue
    }
    toEarn.push(cardOf(c, byKey))
  }
  toEarn.sort((a, b) => Number(a.unknown) - Number(b.unknown) || a.pointsLeft - b.pointsLeft || a.race.localeCompare(b.race))
  return { open, openCards, toEarn }
}

/** The ✓ races whose cards are opened this session, after one ✓ name or its card's fold is clicked. */
export function toggleOpenedRace(opened: ReadonlySet<string>, race: string): Set<string> {
  const next = new Set(opened)
  if (next.has(race)) next.delete(race)
  else next.add(race)
  return next
}

/** The races folded to their title row, from the stored pref (a JSON list of names; anything else ⇒ none). */
export function foldedRaces(raw: string | null): Set<string> {
  if (raw === null) return new Set()
  try {
    const v: unknown = JSON.parse(raw)
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

/** The pref to store for a folded set: names sorted, null when empty (the key is removed). */
export function foldedRacesPref(folded: ReadonlySet<string>): string | null {
  return folded.size === 0 ? null : JSON.stringify([...folded].sort((a, b) => a.localeCompare(b)))
}

/** The pref after one race's card is folded or unfolded. */
export function toggleFoldedRace(raw: string | null, race: string): string | null {
  const folded = foldedRaces(raw)
  if (folded.has(race)) folded.delete(race)
  else folded.add(race)
  return foldedRacesPref(folded)
}

/** "Collapse all" while any card on screen is unfolded, else "Expand all". */
export function allFolded(raw: string | null, races: readonly string[]): boolean {
  const folded = foldedRaces(raw)
  return races.length > 0 && races.every((r) => folded.has(r))
}

/** The pref after Collapse all (every race on screen folded, others kept) or Expand all (every race on screen unfolded). */
export function foldAllRaces(raw: string | null, races: readonly string[], fold: boolean): string | null {
  const folded = foldedRaces(raw)
  for (const r of races) {
    if (fold) folded.add(r)
    else folded.delete(r)
  }
  return foldedRacesPref(folded)
}

/** A way's cost in short words: "400 turn-ins", "300 kills", "once, +25", "+? each". */
export function wayCost(w: FactionWay, repeats = w.repeats): string {
  if (w.once === true) return `once, ${w.perWords}`
  if (repeats === undefined) return `${w.perWords} each`
  const n = repeats.toLocaleString('en-US')
  if (w.kind === 'mob') return `${n} kill${repeats === 1 ? '' : 's'}`
  return `${n} turn-in${repeats === 1 ? '' : 's'}`
}

/** The best way of a list already in the Ways order (fewest repeats first), with its cost; null for none. */
export function bestWay(ways: readonly FactionWay[]): { way: FactionWay; cost: string } | null {
  const way = ways[0]
  return way === undefined ? null : { way, cost: wayCost(way) }
}

/** The collapsed row's line: "Best: Rogue Errands, 400 turn-ins"; null when no way is known. */
export function bestWayLine(ways: readonly FactionWay[]): string | null {
  return bestLineOf(ways)?.text ?? null
}

/** The collapsed row's line with its marks: the text, the buyable turn-in, the run's cared-about loss in words. */
export interface BestLine {
  text: string
  buy?: WayBuy
  /** "−6,720 on 4 factions" */
  loss?: string
  /** the faction's wiki page names this way as its best: the sentence */
  wiki?: string
  /** the way is a kill only the player's own log saw raise the faction (shared/factionLogWays.ts) */
  log?: true
}

export function bestLineOf(ways: readonly FactionWay[]): BestLine | null {
  const best = bestWay(ways)
  if (best === null) return null
  const { way } = best
  return {
    text: `Best: ${way.name}, ${best.cost}`,
    ...(way.buy === undefined ? {} : { buy: way.buy }),
    ...(way.loss === undefined ? {} : { loss: lossWords(way.loss) }),
    ...(way.wikiPick === undefined ? {} : { wiki: way.wikiPick }),
    ...(way.logOnly === true ? { log: true as const } : {})
  }
}

/** No way listed and nothing known at all, before any filter: neither the wiki nor the player's log raises it (owner,
 *  2026-12-17, of Frogloks of Kunark: "sure [change the wording]"). */
export const NO_KNOWN_WAY = 'No known way to raise this'
/** No way listed, but the filters set ways aside: the line goes on to say how many, with Show. */
export const NO_WAY_WITH_FILTERS = 'no known way with these filters'

/** The best line's words when no way is listed: `hidden` is how many ways the filters set aside (total less listed). */
export function noWayWords(hidden: number): string {
  return hidden > 0 ? NO_WAY_WITH_FILTERS : NO_KNOWN_WAY
}

/** The way the Faction Planner opens on: the first the planner can count, never a kill only the log saw (it has no
 *  wiki page to plan from); null for none. */
export function plannableWay(ways: readonly FactionWay[]): { way: FactionWay; cost: string } | null {
  return bestWay(plannableWays(ways))
}

export interface QuickWin {
  row: StandingRow
  way: FactionWay
  /** "to max" or "to kindly" */
  target: string
  /** points to that mark */
  gap: number
  /** repeats of the way to that mark */
  repeats: number
}

/** The factions closest to their next rung or to max, by repeats of their best repeatable way; at most `max`. */
export function quickWins(
  rows: readonly StandingRow[],
  waysOf: (row: StandingRow) => readonly FactionWay[],
  opts: { max: number; ignored?: ReadonlySet<string> }
): QuickWin[] {
  const wins: QuickWin[] = []
  for (const row of rows) {
    if (row.toMax <= 0 || row.standing === 0 || opts.ignored?.has(row.key) === true) continue
    const way = waysOf(row).find((w) => w.once !== true && w.per !== undefined && w.per > 0)
    if (way?.per === undefined) continue
    const next = nextTier(row.standing)
    const toRung = next === null ? Infinity : next.floor - row.standing
    const toMax = row.toMax <= toRung
    const gap = toMax ? row.toMax : toRung
    const target = toMax || next === null ? 'to max' : `to ${CONSIDER_FACTION_LABEL[next.faction]}`
    wins.push({ row, way, target, gap, repeats: Math.ceil(gap / way.per) })
  }
  wins.sort((a, b) => a.repeats - b.repeats || a.gap - b.gap || a.row.name.localeCompare(b.row.name))
  return wins.slice(0, opts.max)
}

/** A race card's "needs N of M factions" line; a race whose data lists no faction says so, not "0 of 0" (UI review 2026-12-11). */
export function needsCaption(missing: number, total: number): string {
  if (total === 0) return 'no factions listed yet'
  return `needs ${String(missing)} of ${String(total)} factions`
}
