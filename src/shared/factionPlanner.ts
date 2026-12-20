// shared/factionPlanner.ts — the Faction Planner's card (Malkil's idea, owner-approved 2026-12-07): pick a faction a
// quest's turn-in or a mob's kill raises, pick how many, and see every faction it moves after that many. Pure; the
// planner page (factions/FactionPlannerPage.tsx) draws it.
//
//   sides     every faction the turn-in or kill moves, each with its signed change and the character's row (the
//             Factions tab's live standing and the faction's own cap). A quest's change is the logged hit when
//             the log shows this hand-in's real "adjusted by N" (questFactionToMax.ts `questLoggedHits`), else
//             the page's; a mob's is the page's (a range: the smaller gain, the smaller loss).
//   to max    ceil((cap - standing) / change), the same count the To max box and the Ways list say
//   after     standing + change x count, capped at the faction's max and floored at -2000

import { questLoggedAmount, type ToMaxInput } from './quests/questFactionToMax'
import { QUEST_FACTION_FLOOR, questYoursRowFor } from './quests/questFactionYours'
import { sameFaction } from './quests/questFactionNames'
import type { QuestGraphNode } from './quests/questGraphTypes'
import type { QuestItemNeed } from './quests/types'
import { repeatsToMax, repeatsWords, type FactionWay } from './factionWays'

/** What the planner page plans: a quest's turn-in or a mob's kill, for one faction (the one its Ways line was under). */
export interface PlannerTarget {
  faction: string
  kind: 'quest' | 'mob'
  /** the quest's or the mob's name, as the Ways line said it */
  name: string
  /** its wiki page */
  page: string
}

/** One faction a turn-in or kill moves, as a page states it. */
export interface PlanFaction {
  faction: string
  up: boolean
  /** signed change per turn-in or kill, when stated */
  amount?: number
}

/** A planned faction: its change and the character's standing. */
export interface PlanSide {
  faction: string
  up: boolean
  /** the signed change used per turn-in or kill */
  each?: number
  /** `each` is the hit the log showed for this hand-in, not the page's */
  fromLog?: true
  row?: { standing: number; cap: number }
}

export interface PlanAfter {
  faction: string
  up: boolean
  each?: number
  from?: number
  to?: number
  /** the run's whole change, when the change is known but the export has no row */
  total?: number
  state: 'max' | 'min' | 'mid' | 'unknown'
}

/** The sides of a run, each with the character's row (found past spelling) and the logged hit when there is one. */
export function plannerSides(
  factions: readonly PlanFaction[],
  rows: readonly { name: string; standing: number; cap: number }[] | null | undefined,
  logged?: ToMaxInput['logged']
): PlanSide[] {
  return factions.map((f) => {
    const hit = questLoggedAmount(f.faction, logged)
    const each = hit ?? f.amount
    const row = questYoursRowFor(rows, f.faction)
    return {
      faction: f.faction,
      up: f.up,
      ...(each === undefined ? {} : { each }),
      ...(hit === undefined ? {} : { fromLog: true as const }),
      ...(row === undefined ? {} : { row: { standing: row.standing, cap: row.cap } })
    }
  })
}

/** The factions the picker offers: every one the run raises. */
export function plannerPicks(sides: readonly PlanSide[]): PlanSide[] {
  return sides.filter((s) => s.up)
}

/** The raise of `faction` (matched past spelling) with a known change, else the first raise with one. */
export function plannerSideFor(sides: readonly PlanSide[], faction: string): PlanSide | undefined {
  const known = sides.filter((s) => s.up && s.each !== undefined)
  return known.find((s) => sameFaction(s.faction, faction)) ?? known[0]
}

/** Turn-ins or kills to take `side` to its max; 0 at max; undefined when its standing or change is unknown. */
export function plannerToMax(side: PlanSide | undefined): number | undefined {
  if (side?.row === undefined) return undefined
  return repeatsToMax(side.row.cap - side.row.standing, side.each)
}

/** Every side after `count` turn-ins or kills: capped at its max, floored at -2000. */
export function plannerAfter(sides: readonly PlanSide[], count: number): PlanAfter[] {
  return sides.map((s): PlanAfter => {
    const base = { faction: s.faction, up: s.up, ...(s.each === undefined ? {} : { each: s.each }) }
    if (s.each === undefined) return { ...base, ...(s.row === undefined ? {} : { from: s.row.standing }), state: 'unknown' }
    if (s.row === undefined) return { ...base, total: s.each * count, state: 'unknown' }
    const to = Math.min(s.row.cap, Math.max(QUEST_FACTION_FLOOR, s.row.standing + s.each * count))
    const state = to >= s.row.cap ? 'max' : to <= QUEST_FACTION_FLOOR ? 'min' : 'mid'
    return { ...base, from: s.row.standing, to, state }
  })
}

/** A mob's kill as planned factions: the faction it raises at `gainRank` (unstated: none), then every other
 *  faction its page names, a range taken at its smaller change (a gain's low end, a loss's end nearest zero). */
export function killPlanFactions(
  faction: string,
  kill: { gainRank: number; sides: readonly { faction: string; tone: 'gain' | 'loss' | 'mute'; span?: { lo: number; hi: number } }[] }
): PlanFaction[] {
  const self: PlanFaction = { faction, up: true, ...(kill.gainRank > 0 ? { amount: kill.gainRank } : {}) }
  const others = kill.sides.map((s): PlanFaction => {
    const up = s.tone === 'gain'
    const amount = s.span === undefined ? undefined : up ? s.span.lo : s.span.hi
    return { faction: s.faction, up, ...(amount === undefined ? {} : { amount }) }
  })
  return [self, ...others]
}

const num = (n: number): string => n.toLocaleString('en-US')

/** One "After" line's value: "max", "min", "-377", "+60 (not in your export)", "?" */
export function plannerAfterWords(a: PlanAfter): string {
  if (a.state === 'max') return 'max'
  if (a.state === 'min') return 'min'
  if (a.to !== undefined) return num(a.to)
  if (a.total !== undefined) return `${a.total > 0 ? '+' : ''}${num(a.total)} (not in your export)`
  return '?'
}

/** The turn-in a quest planner plans: who takes it, what it takes, every faction it moves. */
export interface PlanTurnIn {
  npc?: string
  gives: QuestItemNeed[]
  factions: PlanFaction[]
}

const planFactions = (fs: readonly { faction: string; up: boolean; amount?: number }[]): PlanFaction[] =>
  fs.map((f) => ({ faction: f.faction, up: f.up, ...(f.amount === undefined ? {} : { amount: f.amount }) }))

/** The quest graph's hand-in step that raises `faction` (matched past spelling) and takes items: the one taking an
 *  item of `prefer` (the clicked Ways line's turn-in: Xelha's Bone Chips step, not her Spiderling Silk one), else the
 *  first. The step the Quests tab's To max box counts. Undefined when no step does. */
export function graphTurnIn(nodes: readonly QuestGraphNode[], faction: string, prefer: readonly string[] = []): PlanTurnIn | undefined {
  const raising = nodes.filter((x) => x.kind === 'hand' && (x.gives?.length ?? 0) > 0 && x.factions?.some((f) => f.up && sameFaction(f.faction, faction)) === true)
  const want = new Set(prefer.map((i) => i.toLowerCase()))
  const n = raising.find((x) => x.gives?.some((g) => want.has(g.item.toLowerCase())) === true) ?? raising[0]
  if (n === undefined) return undefined
  return { ...(n.npc === undefined ? {} : { npc: n.npc }), gives: n.gives ?? [], factions: planFactions(n.factions ?? []) }
}

/** A Factions tab quest line as a turn-in, when the graph has no step for it: the giver, the items (each at the
 *  repeat step's count, else one), the receipt. */
export function refTurnIn(ref: { giver?: string; items: readonly string[]; itemCount?: number; hits: readonly { name: string; up: boolean; amount?: number }[] }): PlanTurnIn {
  return {
    ...(ref.giver === undefined ? {} : { npc: ref.giver }),
    gives: ref.items.map((item) => ({ item, ...(ref.itemCount === undefined ? {} : { count: ref.itemCount }) })),
    factions: planFactions(ref.hits.map((h) => ({ faction: h.name, up: h.up, ...(h.amount === undefined ? {} : { amount: h.amount }) })))
  }
}

/** Each item a run of `count` turn-ins hands over. */
export function plannerItems(gives: readonly QuestItemNeed[], count: number): QuestItemNeed[] {
  return gives.map((g) => ({ item: g.item, count: (g.count ?? 1) * count }))
}

/** The row of a list whose wiki page is `page` (a mob page, a quest page); undefined when none is. */
export function byPage<T extends { page: string }>(list: readonly T[] | null | undefined, page: string): T | undefined {
  return list?.find((x) => x.page === page)
}

// THE TWO PICKERS over the card (owner, 2026-12-07: "I should be able to change the faction, quest/mob from the 2 drop
// downs"; the mockup's "Raise [faction] by [way]"): the Faction picker offers every faction the character can still
// raise that has a way, the Quest-or-mob picker every way that raises the picked faction, in the Ways list's order.

/** One faction the Faction picker offers, with its count of ways (the row's "Ways (N)" chip). */
export interface PlannerFactionOption {
  faction: string
  ways: number
}

/** The Faction picker's options: every faction not at max with at least one way, by name. The faction on screen is
 *  kept even when it no longer qualifies (maxed since, a filter moved), so the picker can still say it. */
export function plannerFactionOptions(rows: readonly { name: string; toMax: number; ways: number }[], current: string): PlannerFactionOption[] {
  const opts = rows.filter((r) => r.toMax > 0 && r.ways > 0).map((r) => ({ faction: r.name, ways: r.ways }))
  if (!opts.some((o) => sameFaction(o.faction, current))) opts.push({ faction: current, ways: 0 })
  return opts.sort((a, b) => a.faction.localeCompare(b.faction))
}

/** The way a target plans: the same kind and the same wiki page. */
export function isPlannedWay(w: { kind: 'quest' | 'mob'; page: string }, t: { kind: 'quest' | 'mob'; page: string }): boolean {
  return w.kind === t.kind && w.page === t.page
}

/** A target as a way with no stated change: what the picker says for a way its list lacks. */
export function bareWay(target: PlannerTarget): FactionWay {
  return { kind: target.kind, name: target.name, page: target.page, where: '', perWords: '+?', also: [] }
}

/** The Quest-or-mob picker's options: the faction's ways in the Ways list's order (fewest repeats first), the one on
 *  screen added last when the list lacks it (a filter moved since it was clicked), as a `bareWay`. */
export function plannerWayOptions(ways: readonly FactionWay[], target: PlannerTarget): FactionWay[] {
  return ways.some((w) => isPlannedWay(w, target)) ? [...ways] : [...ways, bareWay(target)]
}

/** The planner on one way of `faction`. */
export function plannerTargetOf(faction: string, w: FactionWay): PlannerTarget {
  return { faction, kind: w.kind, name: w.name, page: w.page }
}

/** The planner on `faction`'s best way: the first of the Ways list (fewest repeats); undefined when it has none. */
export function plannerBestTarget(faction: string, ways: readonly FactionWay[]): PlannerTarget | undefined {
  const best = ways[0]
  return best === undefined ? undefined : plannerTargetOf(faction, best)
}

/** A way's option tail: "+5 · 412 to max", "+2 · 1,030 kills to max", "+50 · once", "+? · ?" */
export function wayOptionWords(w: FactionWay): string {
  const reps = repeatsWords(w)
  return `${w.perWords} · ${reps === 'once' || reps === '?' ? reps : `${reps} to max`}`
}
