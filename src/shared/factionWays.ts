// shared/factionWays.ts — the Faction Planner's WAYS list (Malkil's idea, owner-approved 2026-12-07): every quest and
// every mob that raises one faction, on one list, fewest repeats to max first. Pure; the Factions tab's opened row
// draws it (FactionWaysList.tsx) and each line opens the planner page (FactionPlannerPage.tsx).
//
// THE INPUTS are what the tab already reads, never a second reading: the quests that raise the faction
// (factionQuests.ts `FactionWork.raise`, after the tab's quest filters) and its kills (shared/factionKills.ts
// `factionKillRows`, one row per mob name, after the tab's kill filters).
//
//   per       a quest: the page's stated change for THIS faction on its receipt (else the row's `amount`);
//             a mob: the low end of the page's stated gain (`gainRank`), the same number the Kills table ranks by
//   repeats   ceil(points to max / per): the points are the live standing to the faction's own cap (the export's
//             PointsToMax, corrected by the log), never a hard 2000. Unknown when the page states no amount.
//   once      a quest that does not repeat: it raises the faction once, so it has no repeat count
//   also      every other faction the turn-in or the kill moves, gains then losses, as the page states them
//
// THE ORDER (`byBestWay`, the ONE ranking: the Best ways tab, each row's "Best:" line, Quick wins, the race cards'
// best ways and the planner's default way all take this list's order):
//   0. THE WIKI'S PICK (owner, 2026-12-07: "if any wiki information points to a specific one, we should use that"):
//      a way the faction's own wiki page names as its fastest or easiest (shared/factionWikiPicks.ts), above all.
//   1. BUYABLE FIRST (owner, 2026-12-07, Merchants of Rivervale's Bandages for Honeybugger under a 224-kill mob:
//      "Anything that's 100% merchant purchasable is always going to be the easiest way"): a quest whose turn-in
//      items are ALL sold by a merchant (`WayRank.buyOf`: an in-era wiki seller, a purchase in the log, or a recipe
//      sourcing it "Bought") ranks above every way that needs drops or kills. A coin-only turn-in, or a quest
//      whose page lists no items, is not marked buyable.
//   2. LESS LOSS (owner, same day, of a +10 kill that costs four factions -30 each: "we want to minimize faction
//      loss also"): inside each group, a way that lowers no faction the player cares about (`WayRank.care`, the
//      tab's "No loss I care about" rule: not Ignored, in the faction dump, above the floor) beats any that does;
//      then the fewer points lost on cared-about factions over the whole run to max (per turn-in or kill, times
//      the repeats, each faction capped at what it has left above -2000). A kill's stated range counts at its
//      bigger loss; a loss the page states no amount for marks the way as losing but adds no points.
//   3. the fewest repeats; then the one-time quests, the biggest raise first; then what states no amount;
//      among buyable ways the cheaper turn-in when both have a price from the log; ties by name.

import type { Care } from './factionKills'
import { wikiPickFor, type FactionWikiPick } from './factionWikiPicks'
import { factionSquash } from './quests/questMarks'
import type { SortValue } from './tableSort'

/** One faction a quest's receipt names (factionQuests.ts `ReceiptHit`). */
export interface WayQuestHit {
  name: string
  key: string
  up: boolean
  amount?: number
}

/** A quest that raises the faction, as the Factions tab projects it (factionQuests.ts `FactionQuestRef`). */
export interface WayQuestIn {
  name: string
  page: string
  giver?: string
  startZone?: string
  amount?: number
  repeatable?: true
  hits: readonly WayQuestHit[]
  /** the items one turn-in takes (factionQuests.ts `FactionQuestRef.items`); what "buyable" is judged on */
  items?: readonly string[]
  /** how many of each item one turn-in takes, when the page says */
  itemCount?: number
}

/** A mob whose kill raises the faction (shared/factionKills.ts `FactionKill`). */
export interface WayKillIn {
  mob: string
  page: string
  zone?: string
  /** "+5", "+5..+10", "+?" */
  gain: string
  /** the low end of the stated gain; -1 when the page states none */
  gainRank: number
  sides: readonly { faction: string; key: string; words: string; tone: 'gain' | 'loss' | 'mute'; span?: { lo: number; hi: number } }[]
}

/** One other faction a way moves. */
export interface WayAlso {
  faction: string
  key: string
  up: boolean
  /** "+5", "−1", "−30..−10", "+?" when the page states no amount */
  words: string
  /** a loss the player does not feel (Ignored, not in the export, at the floor): drawn dim */
  mute?: true
}

/** How one item can be bought: who sells it (the log's last merchant, else the first in-era wiki seller) and the
 *  log's price for one. */
export interface WayItemBuy {
  merchant?: string
  /** copper for one, from the log's newest purchase line */
  unit?: number
}

/** What ranks a way beyond its repeats: whether an item is buyable (null: not sold), and what a loss on a faction
 *  means to the player (shared/factionKills.ts `careReader`). Either absent: that rule does not apply. */
export interface WayRank {
  buyOf?: (item: string) => WayItemBuy | null
  care?: (faction: string) => Pick<Care, 'tone' | 'room'>
  /** the faction pages' best-way sentences (factionWikiPicks.json) */
  picks?: readonly FactionWikiPick[]
}

/** A buyable quest's turn-in: where to buy it, and its price when the log priced every item. */
export interface WayBuy {
  at?: string
  /** copper for one turn-in's items */
  copper?: number
}

/** The run's loss on factions the player cares about: points over the whole run to max, on how many factions. */
export interface WayLoss {
  points: number
  factions: number
  /** a loss the page states no amount for: counted as a loss, not in the points */
  unknown?: true
}

export interface FactionWay {
  kind: 'quest' | 'mob'
  name: string
  page: string
  /** who and where: "Niola Impholder, Southern Felwithe" for a quest, the zone for a mob; '' when unknown */
  where: string
  /** the change per turn-in or kill used for the count; absent when the page states none */
  per?: number
  /** the change in words: "+5", "+5..+10", "+?" */
  perWords: string
  /** turn-ins or kills to max; absent when `per` is, or for a one-time quest */
  repeats?: number
  /** a quest that does not repeat */
  once?: true
  also: WayAlso[]
  /** every turn-in item is sold by a merchant (`WayRank.buyOf`) */
  buy?: WayBuy
  /** the run loses points on factions the player cares about (`WayRank.care`) */
  loss?: WayLoss
  /** the faction's wiki page names this way as its best: the sentence, plain text */
  wikiPick?: string
  /** what the player's own log saw of this kill raising the faction (shared/factionLogWays.ts) */
  seen?: WaySeen
  /** no wiki page lists it: only the player's log saw the kill raise the faction */
  logOnly?: true
}

/** The player's own kills of a mob whose faction line raised the faction (shared/factionLogWays.ts `LogKill`). */
export interface WaySeen {
  kills: number
  /** the zone of the last such kill; '' when none was in a zone */
  zone: string
  /** the newest kill of the mob (the kills module), ms */
  lastTs?: number
  /** the amount most of its lines stated; absent when every line was the at-max line */
  amount?: number
}

const signed = (n: number): string => (n > 0 ? `+${String(n)}` : n < 0 ? `−${String(-n)}` : '0')

/** Turn-ins (or kills) from `toMax` points short of the cap at `per` each; 0 at max; undefined when `per` is unknown. */
export function repeatsToMax(toMax: number, per: number | undefined): number | undefined {
  if (per === undefined || per <= 0) return undefined
  return toMax <= 0 ? 0 : Math.ceil(toMax / per)
}

/** The quest's hit on the faction being raised (matched past spelling). */
function selfHit(q: WayQuestIn, faction: string): WayQuestHit | undefined {
  const sq = factionSquash(faction)
  return q.hits.find((h) => h.up && factionSquash(h.name) === sq)
}

/** One loss a way causes per turn-in or kill: the faction and the points (absent when the page states none). */
interface PerLoss {
  faction: string
  per?: number
}

/** The run's cared-about loss: each loss times the runs, capped at what the faction has above the floor. */
export function runLoss(losses: readonly PerLoss[], runs: number, care: WayRank['care']): WayLoss | undefined {
  if (care === undefined) return undefined
  let points = 0
  let factions = 0
  let unknown = false
  for (const l of losses) {
    const c = care(l.faction)
    if (c.tone !== 'loss') continue
    factions++
    if (l.per === undefined) unknown = true
    else points += Math.min(l.per * runs, c.room ?? Infinity)
  }
  return factions === 0 ? undefined : { points, factions, ...(unknown ? { unknown: true as const } : {}) }
}

/** A quest's turn-in at a merchant: every item buyable, else undefined. */
export function questBuy(items: readonly string[] | undefined, count: number, buyOf: WayRank['buyOf']): WayBuy | undefined {
  if (buyOf === undefined || items === undefined || items.length === 0) return undefined
  const buys: WayItemBuy[] = []
  for (const item of items) {
    const b = buyOf(item)
    if (b === null) return undefined
    buys.push(b)
  }
  const at = buys.find((b) => b.merchant !== undefined)?.merchant
  const priced = buys.every((b) => b.unit !== undefined)
  return { ...(at === undefined ? {} : { at }), ...(priced ? { copper: buys.reduce((sum, b) => sum + (b.unit ?? 0) * count, 0) } : {}) }
}

/** The runs a loss is multiplied by: the repeats to max, one for a one-time quest or an unknown count. */
const runsOf = (repeats: number | undefined): number => repeats ?? 1

function questWay(q: WayQuestIn, faction: string, toMax: number, rank: WayRank): FactionWay {
  const self = selfHit(q, faction)
  const per = self?.amount ?? q.amount
  const once = q.repeatable !== true
  const repeats = once ? undefined : repeatsToMax(toMax, per)
  const buy = questBuy(q.items, q.itemCount ?? 1, rank.buyOf)
  const losses = q.hits.filter((h) => h !== self && !h.up).map((h) => ({ faction: h.name, ...(h.amount === undefined ? {} : { per: Math.abs(h.amount) }) }))
  const loss = runLoss(losses, runsOf(repeats), rank.care)
  return {
    kind: 'quest',
    name: q.name,
    page: q.page,
    where: [q.giver, q.startZone].filter((w): w is string => w !== undefined && w !== '').join(', '),
    ...(per === undefined ? {} : { per }),
    perWords: per === undefined ? '+' : signed(per),
    ...(repeats === undefined ? {} : { repeats }),
    ...(once ? { once: true as const } : {}),
    also: q.hits
      .filter((h) => h !== self)
      .map((h) => ({ faction: h.name, key: h.key, up: h.up, words: h.amount === undefined ? (h.up ? '+?' : '−?') : signed(h.amount) })),
    ...(buy === undefined ? {} : { buy }),
    ...(loss === undefined ? {} : { loss })
  }
}

function killWay(k: WayKillIn, toMax: number, rank: WayRank): FactionWay {
  const per = k.gainRank > 0 ? k.gainRank : undefined
  const repeats = repeatsToMax(toMax, per)
  const losses = k.sides
    .filter((s) => s.tone !== 'gain')
    .map((s) => ({ faction: s.faction, ...(s.span === undefined ? {} : { per: Math.max(Math.abs(s.span.lo), Math.abs(s.span.hi)) }) }))
  const loss = runLoss(losses, runsOf(repeats), rank.care)
  return {
    kind: 'mob',
    name: k.mob,
    page: k.page,
    where: k.zone ?? '',
    ...(per === undefined ? {} : { per }),
    perWords: k.gain,
    ...(repeats === undefined ? {} : { repeats }),
    also: k.sides.map((s) => ({ faction: s.faction, key: s.key, up: s.tone === 'gain', words: s.words, ...(s.tone === 'mute' ? { mute: true as const } : {}) })),
    ...(loss === undefined ? {} : { loss })
  }
}

/** Where a way sorts: 0 a repeat count, 1 a one-time quest, 2 no stated amount. */
function band(w: FactionWay): number {
  if (w.repeats !== undefined) return 0
  return w.once === true && w.per !== undefined ? 1 : 2
}

/** The repeats part of the order: fewest repeats, then the biggest one-time raise, then the rest; 0 on a tie. */
function byRepeats(a: FactionWay, b: FactionWay): number {
  const ba = band(a)
  const bb = band(b)
  if (ba !== bb) return ba - bb
  if (ba === 0 && a.repeats !== b.repeats) return (a.repeats ?? 0) - (b.repeats ?? 0)
  if (ba === 1 && a.per !== b.per) return (b.per ?? 0) - (a.per ?? 0)
  return 0
}

/** THE ranking (the header's ORDER): buyable first, then no cared-about loss, then less of it, then the fewest repeats. */
/** The order's first keys: the wiki's pick, then buyable, then no cared-about loss, then less of it; 0 on a tie. */
function byPick(a: FactionWay, b: FactionWay): number {
  const wiki = Number(a.wikiPick === undefined) - Number(b.wikiPick === undefined)
  if (wiki !== 0) return wiki
  const group = Number(a.buy === undefined) - Number(b.buy === undefined)
  if (group !== 0) return group
  const loses = Number(a.loss !== undefined) - Number(b.loss !== undefined)
  if (loses !== 0) return loses
  return (a.loss?.points ?? 0) - (b.loss?.points ?? 0)
}

export function byBestWay(a: FactionWay, b: FactionWay): number {
  const pick = byPick(a, b)
  if (pick !== 0) return pick
  const reps = byRepeats(a, b)
  if (reps !== 0) return reps
  const ca = a.buy?.copper
  const cb = b.buy?.copper
  if (ca !== undefined && cb !== undefined && ca !== cb) return ca - cb
  return a.name.localeCompare(b.name)
}

/** Every quest and mob that raises `faction`, `toMax` points short of its cap, best first (`byBestWay`). */
export function factionWays(x: { faction: string; toMax: number; quests: readonly WayQuestIn[]; kills: readonly WayKillIn[]; rank?: WayRank }): FactionWay[] {
  const rank = x.rank ?? {}
  const picks = rank.picks ?? []
  const withPick = (w: FactionWay): FactionWay => {
    const pick = picks.length === 0 ? undefined : wikiPickFor(picks, x.faction, w)
    return pick === undefined ? w : { ...w, wikiPick: pick.line }
  }
  return [...x.quests.map((q) => questWay(q, x.faction, x.toMax, rank)), ...x.kills.map((k) => killWay(k, x.toMax, rank))].map(withPick).sort(byBestWay)
}

/** A run's loss in words: "−6,720 on 4 factions", "−30 on 1 faction", "a loss on 2 factions" when no amount is stated. */
export function lossWords(l: WayLoss): string {
  const on = `on ${String(l.factions)} faction${l.factions === 1 ? '' : 's'}`
  if (l.points === 0) return `a loss ${on}`
  return `−${l.points.toLocaleString('en-US')}${l.unknown === true ? '+' : ''} ${on}`
}

/** "412", "412 kills", "once", "?" */
export function repeatsWords(w: FactionWay): string {
  if (w.once === true) return 'once'
  if (w.repeats === undefined) return '?'
  const n = w.repeats.toLocaleString('en-US')
  return w.kind === 'mob' ? `${n} kill${w.repeats === 1 ? '' : 's'}` : n
}

/** The Ways table's columns; with no header clicked it keeps `factionWays`' own order (fewest repeats first). */
export type WayColumn = 'way' | 'per' | 'repeats' | 'also'

/** A way's value under a column: an unknown change or repeat count sorts last either way. */
export function waySortValue(w: FactionWay, col: WayColumn): SortValue {
  if (col === 'way') return w.name
  if (col === 'per') return w.per ?? null
  if (col === 'repeats') return w.repeats ?? null
  return w.also.length
}
