// factions/factionRepeatEffort.ts — HOW HARD a raise is, in minutes per turn-in, so an easy loop ranks above a grind.
// PURE (no React, no IPC), node-testable, the factionRepeatRank.ts arrangement.
//
// Owner, 2026-12-06, on the Eldritch Collective quests (Series C Black Boxes below Minotaur Horns): "our factions
// should report this as best as it's easier than camping minos...". The list ranked by payout (+20 a Minotaur Horns
// turn-in against +5 a Black Box card) and never asked what a turn-in costs.
//
// THE MODEL, per turn-in of the step that moves the faction (the quest's `give` step whose receipt names it; else
// the whole quest's items and stated amount):
//   gain     that step's stated raise for this faction
//   minutes  the sum over the items it takes, each by where it comes from:
//     dialogue  another step of the same quest hands it out for a say line ("I am a new warrior" to Manik
//               Compolten gives the Shiny Card): DIALOGUE_MIN each. Player report, General:1 2026-12-06 22:27-22:36
//               (Binamar): "I just maxed Gnome earlier today in like 45 minutes ... Do the Clockwork turn in quest
//               400 times ... you don't have to kill anything": 45 min / 400 turn-ins ≈ 7 s a turn-in.
//     bought    the same quest has a `buy` step for it, or a merchant sells it (the caller's `BuyOf`: the log's
//               purchase, an in-era wiki seller, a recipe's "Bought"; factionBuy.ts): BUY_MIN each, and the row
//               says "buy <item> at <merchant>". A buyable item is never priced by its drop rate (owner,
//               2026-12-07: "it's incorrectly penalizing it based off bandage DROP rate").
//     drop      the player's own log: drops of the item over kills of the mobs that dropped it, pooled
//               (`ItemRateOf`, 10 kills at least); count ÷ chance kills at KILL_MIN a kill.
//     unknown   anything else: no estimate, and the row keeps its place in the old order.
// Rank by faction gained per minute (factionRepeatRank.ts `rankRaises`). The numbers are estimates and the row says
// how they were made ("say 'I am a new warrior' to Manik Compolten for the items · no kills").

import type { WayItemBuy } from '@shared/factionWays'
import type { QuestStep } from '@shared/quests/types'
import { factionNameKey } from '../../../../shared/outputs/factions'
import type { FactionQuestRef } from './factionQuests'

/** Minutes a dialogue-given item costs (player report: 400 turn-ins in about 45 minutes, items from a say line). */
export const DIALOGUE_MIN = 45 / 400
/** Minutes a bought item costs: a merchant's list, no fight. */
export const BUY_MIN = 0.5
/** Minutes one kill costs, travel and rest included: a plain estimate, said on the row as one. */
export const KILL_MIN = 1
/** Kills the pooled drop chance needs before it is trusted (moteDropTiers.ts DROP_CHANCE_MIN_KILLS's rule). */
export const RATE_MIN_KILLS = 10

/** The player's measured drop chance of an item: drops ÷ kills of the mobs that dropped it, and the main source. */
export interface ItemRate {
  drops: number
  kills: number
  /** the source with the most drops */
  from?: string
}
export type ItemRateOf = (item: string) => ItemRate | undefined
/** Whether a merchant sells an item, and who (factionBuy.ts `itemBuy`); null when nothing says so. */
export type BuyOf = (item: string) => WayItemBuy | null
/** Where items come from beyond the quest's own steps: the player's drop chances, and the merchants. */
export interface ItemLookups {
  rateOf: ItemRateOf
  buyOf?: BuyOf
}

/** Where one item of a turn-in comes from, and what it costs in minutes. */
export type ItemSource =
  | { kind: 'dialogue'; item: string; npc?: string; say: string; minutes: number }
  | { kind: 'bought'; item: string; minutes: number; at?: string }
  | { kind: 'drop'; item: string; chance: number; from?: string; minutes: number }

/** A turn-in's effort: what it raises this faction by, and what it costs. */
export interface TurnInEffort {
  gain: number
  minutes: number
  /** faction points a minute: the ranking key */
  perMinute: number
  sources: ItemSource[]
  /** who takes the turn-in, when the step names them */
  to?: string
}

const base = (name: string): string => name.trim().replace(/ \+\d+$/, '').toLowerCase()

/** The step that moves `selfKey` up, with a stated amount: the quest's turn-in for this faction. */
function selfStep(steps: readonly QuestStep[], selfKey: string): { step: QuestStep; gain: number } | undefined {
  for (const step of steps) {
    const hit = step.factions?.find((f) => f.up && f.amount !== undefined && f.amount > 0 && factionNameKey(f.faction) === selfKey)
    if (hit?.amount !== undefined && (step.gives?.length ?? 0) > 0) return { step, gain: hit.amount }
  }
  return undefined
}

/** Does a step work on the item (its text, container or needs name it)? */
function mentions(s: QuestStep, key: string): boolean {
  if (s.container !== undefined && base(s.container) === key) return true
  if ((s.needs ?? []).some((n) => base(n.item) === key)) return true
  return s.text.toLowerCase().includes(key)
}

/** Where `count` of one item come from inside this quest's own steps: a say line that hands it out, or a buy step. */
function stepSource(item: string, count: number, steps: readonly QuestStep[]): ItemSource | undefined {
  const key = base(item)
  // more work on the item than handing it over (Air Tight Box: "Combine 10 Infected Rat Livers in the Air Tight Box"
  // before the turn-in) is a cost this model cannot price: no estimate rather than a free item
  if (steps.some((s) => s.kind !== 'give' && s.kind !== 'talk' && s.kind !== 'buy' && mentions(s, key))) return undefined
  const talk = steps.find((s) => s.say !== undefined && (s.receives ?? []).some((r) => base(r) === key))
  if (talk?.say !== undefined) {
    return { kind: 'dialogue', item, say: talk.say, ...(talk.npc === undefined ? {} : { npc: talk.npc }), minutes: DIALOGUE_MIN * count }
  }
  const buy = steps.find((s) => s.kind === 'buy' && [...(s.needs ?? []), ...(s.gives ?? [])].some((n) => base(n.item) === key))
  return buy === undefined ? undefined : { kind: 'bought', item, minutes: BUY_MIN * count }
}

/** One item's source and its cost for `count` of it, or undefined when nothing says where it comes from. */
function sourceOf(item: string, count: number, steps: readonly QuestStep[], look: ItemLookups): ItemSource | undefined {
  const own = stepSource(item, count, steps)
  if (own !== undefined) return own
  const buy = look.buyOf?.(item) ?? null
  if (buy !== null) return { kind: 'bought', item, minutes: BUY_MIN * count, ...(buy.merchant === undefined ? {} : { at: buy.merchant }) }
  const rate = look.rateOf(item)
  if (rate === undefined || rate.kills < RATE_MIN_KILLS || rate.drops <= 0) return undefined
  const chance = Math.min(1, rate.drops / rate.kills)
  return { kind: 'drop', item, chance, ...(rate.from === undefined ? {} : { from: rate.from }), minutes: (count / chance) * KILL_MIN }
}

/** The items one turn-in takes: the faction's own step's hand-over, else the whole quest's items. */
function turnInNeeds(ref: FactionQuestRef, own: { step: QuestStep } | undefined): { item: string; count: number }[] {
  if (own !== undefined) return (own.step.gives ?? []).map((g) => ({ item: g.item, count: g.count ?? 1 }))
  return ref.items.map((item) => ({ item, count: ref.itemCount ?? 1 }))
}

/** Every item's source, or undefined as soon as one cannot be said. */
function sourcesOf(needs: readonly { item: string; count: number }[], steps: readonly QuestStep[], look: ItemLookups): ItemSource[] | undefined {
  const sources: ItemSource[] = []
  for (const n of needs) {
    const s = sourceOf(n.item, n.count, steps, look)
    if (s === undefined) return undefined
    sources.push(s)
  }
  return sources
}

/** The effort of one turn-in of `ref` for the faction `selfKey`, or undefined when an item's source is unknown.
 *  `lookups`: the drop chances alone, or with the merchants (a buyable item is priced as bought, never by drops). */
export function turnInEffort(ref: FactionQuestRef, selfKey: string, steps: readonly QuestStep[] | undefined, lookups: ItemRateOf | ItemLookups): TurnInEffort | undefined {
  return effortOf(ref, selfKey, steps, typeof lookups === 'function' ? { rateOf: lookups } : lookups)
}

function effortOf(ref: FactionQuestRef, selfKey: string, steps: readonly QuestStep[] | undefined, look: ItemLookups): TurnInEffort | undefined {
  const own = steps === undefined ? undefined : selfStep(steps, selfKey)
  const gain = own?.gain ?? ref.amount
  if (gain === undefined || gain <= 0) return undefined
  const needs = turnInNeeds(ref, own)
  const sources = needs.length === 0 ? undefined : sourcesOf(needs, steps ?? [], look)
  if (sources === undefined) return undefined
  const minutes = sources.reduce((sum, s) => sum + s.minutes, 0)
  if (!(minutes > 0)) return undefined
  const to = own?.step.npc ?? ref.giver
  return { gain, minutes, perMinute: gain / minutes, sources, ...(to === undefined ? {} : { to }) }
}

const signed = (n: number): string => (n > 0 ? `+${String(n)}` : String(n))

/** "~26 min per +20", "under a minute per +5". */
export function effortCostWords(e: TurnInEffort): string {
  if (e.minutes < 1) return `under a minute per ${signed(e.gain)}`
  return `~${String(Math.round(e.minutes))} min per ${signed(e.gain)}`
}

const pct = (p: number): string => {
  const v = p * 100
  return `${v >= 10 ? v.toFixed(0) : v.toFixed(1)}%`
}

/** How the items are had, in a few words: "say 'I am a new warrior' to Manik Compolten for the items · no kills". */
export function effortHowWords(e: TurnInEffort): string {
  const parts: string[] = []
  for (const s of e.sources) {
    if (s.kind === 'dialogue') parts.push(`say '${s.say}'${s.npc === undefined ? '' : ` to ${s.npc}`} for ${s.item}`)
    else if (s.kind === 'bought') parts.push(`buy ${s.item}${s.at === undefined ? '' : ` at ${s.at}`}`)
    else parts.push(`${s.item} drops ${pct(s.chance)}${s.from === undefined ? '' : ` from ${s.from}`} (your log)`)
  }
  if (e.to !== undefined) parts.push(`hand in to ${e.to}`)
  if (e.sources.every((s) => s.kind !== 'drop')) parts.push('no kills')
  return parts.join(' · ')
}

/** Pool the player's drops of each wanted item over the kills of the mobs that dropped it. One pass over the loot. */
export function itemRates(
  wanted: ReadonlySet<string>,
  loot: readonly { item: string; source?: string }[],
  killsOf: (mob: string) => number | undefined
): Map<string, ItemRate> {
  const bySource = new Map<string, Map<string, number>>()
  for (const e of loot) {
    if (e.source === undefined) continue
    const key = base(e.item)
    if (!wanted.has(key)) continue
    let m = bySource.get(key)
    if (m === undefined) bySource.set(key, (m = new Map<string, number>()))
    m.set(e.source, (m.get(e.source) ?? 0) + 1)
  }
  const out = new Map<string, ItemRate>()
  for (const [key, sources] of bySource) {
    let drops = 0
    let kills = 0
    let from: string | undefined
    let best = 0
    for (const [src, n] of sources) {
      const k = killsOf(src)
      if (k === undefined || k <= 0) continue
      drops += n
      kills += k
      if (n > best) {
        best = n
        from = src
      }
    }
    if (kills > 0) out.set(key, { drops, kills, ...(from === undefined ? {} : { from }) })
  }
  return out
}

/** The item names a list of raises would ask about, by the base key `itemRates` uses. */
export function wantedItems(refs: readonly FactionQuestRef[], stepsOf: (page: string) => readonly QuestStep[] | undefined): Set<string> {
  const out = new Set<string>()
  for (const r of refs) {
    for (const i of r.items) out.add(base(i))
    for (const s of stepsOf(r.page) ?? []) for (const g of s.gives ?? []) out.add(base(g.item))
  }
  return out
}

/** The base key `itemRates` files an item under (for a caller's lookup). */
export const itemRateKey = base
