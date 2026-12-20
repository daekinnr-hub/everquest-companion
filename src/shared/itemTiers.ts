// itemTiers.ts — every item window kept for one item, one per tier, worked together into the item's
// +0 stats (owner, 2026-12-14, "sure": "Wiki Gaps should keep every item window pasted/captured for an
// item and combine them to work out the base (+0) stats"). One +4 window gives each stat only a range
// at +0 (Tunic of Wrath +4: AC 38 or 40, STR 13 or 14, WT 19.9 to 22.9); a +1 window of the same item
// gives other ranges; the base values every kept window allows are the ones in ALL the ranges. When each
// stat is left with one value it is filled exactly. Pure: itemDelevel.ts holds the rules run backwards.
//
//   A +0 WINDOW wins outright: its numbers are the base ones.
//   WINDOWS THAT DISAGREE (a stat no +0 value gives in all of them: a misread, or another item): said in
//   one line, and the lowest tier's window alone is used, as before.
//   THE CLICK EFFECT. A window with a filled exaltation slot of that kind cannot tell the effect from the
//   exaltation's (itemWindow.ts `exaltNote`), so its block leaves it out. A window without one (the +1:
//   no exaltation slots) shows the item's own, so any kept window's effect line is the item's.

import { delevel, stateBases, type StateBases } from './itemDelevel'

/** One kept window of an item: the numbers its tier shows, and what is needed to take them back. */
export interface TierWindow {
  tier: number
  /** The window's statsblock as read (the `+N` numbers). */
  statsblock: string
  /** The merge progress its Tier bar showed, when read. */
  fraction?: number
  /** That window's own +0 guess (itemWindow.ts `baseStatsblock`), `?` where it is a range. */
  base?: string
}

/** The windows worked together. */
export interface Combined {
  /** The +0 statsblock; absent when no window could be taken back. */
  block?: string
  /** No number is left `?`. */
  exact: boolean
  /** The tiers worked together, low to high. */
  used: number[]
  /** A +0 window gave the numbers. */
  zero: boolean
  /** The stats no +0 value gives in every window: set when the windows disagree. */
  disagree: string[]
  /** Numbers still `?` after the windows were worked together. */
  left: number
  /** Numbers taken as the one likely value of several that fit (`WT 20.0`). */
  assumed: string[]
}

const EFFECT = /^Effect: .*?\((\w+)[,)]/

const byTier = (a: TierWindow, b: TierWindow): number => a.tier - b.tier

/** A window's own +0 block: the one kept with it, else worked out again. */
const baseOf = (w: TierWindow): string | undefined => w.base ?? delevel(w.statsblock, w.tier, w.fraction).block

const unknowns = (block: string | undefined): number => (block?.match(/:\s*\?/g) ?? []).length

/** The effect lines of `windows` the block lacks, put above the Size line (itemWindow.ts `statsLines`). */
function withEffects(block: string, windows: readonly TierWindow[]): string {
  const lines = block.split('\n')
  const have = new Set(lines.map((l) => EFFECT.exec(l)?.[1]).filter((k): k is string => k !== undefined))
  const add: string[] = []
  for (const w of windows) {
    for (const l of w.statsblock.split('\n')) {
      const kind = EFFECT.exec(l)?.[1]
      if (kind === undefined || have.has(kind)) continue
      have.add(kind)
      add.push(l)
    }
  }
  if (add.length === 0) return block
  const at = lines.findIndex((l) => l.startsWith('Size:'))
  return at < 0 ? [...lines, ...add].join('\n') : [...lines.slice(0, at), ...add, ...lines.slice(at)].join('\n')
}

/** `KEY: ?` in the block made `KEY: value`, the `%` kept. */
function filled(block: string, key: string, value: string): string {
  const k = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return block.replace(new RegExp(`(?<![A-Za-z])(${k}):\\s*\\?`), (_m, g: string) => `${g}: ${value}`)
}

/** The most state combinations tried: beyond it the windows are not worked together (a window at +10 has one state, so this is rarely near). */
const MAX_COMBOS = 200000

/**
 * The +0 values of each stat that some choice of one state per window explains for every window at once. A
 * window's numbers are all of one state, so each stat's range is narrowed by the others' (Tunic of Wrath: the
 * +1's AC 38 or 40 and the +4's AC 38 or 40 hold only for 40 once the other stats' states agree).
 */
function allowedBases(windows: readonly StateBases[]): Map<string, number[]> {
  const out = new Map<string, Set<number>>()
  let tried = 0
  const walk = (i: number, running: Map<string, number[]>): void => {
    if (tried > MAX_COMBOS) return
    if (i === windows.length) {
      tried++
      for (const [k, v] of running) {
        const set = out.get(k) ?? new Set<number>()
        for (const n of v) set.add(n)
        out.set(k, set)
      }
      return
    }
    for (const st of windows[i].states) {
      const next = new Map(running)
      let ok = true
      for (const [k, v] of st) {
        const have = next.get(k)
        const merged = have === undefined ? v : have.filter((n) => v.includes(n))
        if (merged.length === 0) {
          ok = false
          break
        }
        next.set(k, merged)
      }
      if (ok) walk(i + 1, next)
    }
  }
  walk(0, new Map())
  return new Map([...out].map(([k, v]) => [k, [...v].sort((a, b) => a - b)]))
}

/** The stats whose +0 values, over every state, have none in common across the windows. */
function apart(windows: readonly StateBases[]): string[] {
  return windows[0].keys.map((k) => k.key).filter((key) => {
    const per = windows.map((w) => new Set(w.states.flatMap((st) => st.get(key) ?? [])))
    return per.some((p) => p.size > 0) && ![...per[0]].some((v) => per.every((p) => p.size === 0 || p.has(v)))
  })
}

/** The +0 value of a stat several values fit: the one whole or half weight (Weight is ceiled to a tenth, so 19.9 and 20.0 can give the same numbers in every window; the owner's Tunic of Wrath, 2026-12-14: WT 20.0). */
function roundWeight(key: string, common: readonly number[]): number | undefined {
  if (key !== 'WT') return undefined
  const round = common.filter((v) => Math.abs(v * 2 - Math.round(v * 2)) < 1e-6)
  return round.length === 1 ? round[0] : undefined
}

/** The template block with each stat the windows leave one value filled in, and the stats they leave none. */
function filledFrom(own: string, taken: readonly StateBases[]): { block: string; disagree: string[]; assumed: string[] } {
  const allowed = allowedBases(taken)
  // No state of each window explains every number at once: name the stats whose +0 values share nothing, else the states.
  if (allowed.size === 0) {
    const stats = apart(taken)
    return { block: own, disagree: stats.length > 0 ? stats : ['the merge progress'], assumed: [] }
  }
  let block = own
  const disagree: string[] = []
  const assumed: string[] = []
  for (const o of taken[0].keys) {
    const common = allowed.get(o.key) ?? []
    const one = common.length === 1 ? common[0] : roundWeight(o.key, common)
    if (common.length === 0) disagree.push(o.key)
    else if (one !== undefined) block = filled(block, o.key, o.show(one))
    if (one !== undefined && common.length > 1) assumed.push(`WT ${o.show(one)}`)
  }
  return { block, disagree, assumed }
}

/** The windows' base stats worked together (see the file head). */
export function combineTiers(windows: readonly TierWindow[]): Combined {
  const ws = [...windows].sort(byTier)
  const used = ws.map((w) => w.tier)
  const none: Combined = { exact: false, used, zero: false, disagree: [], left: 0, assumed: [] }
  if (ws.length === 0) return none
  const zero = ws.find((w) => w.tier === 0)
  if (zero !== undefined) return { ...none, block: zero.statsblock, exact: unknowns(zero.statsblock) === 0, zero: true, left: unknowns(zero.statsblock) }
  const own = baseOf(ws[0])
  if (own === undefined) return none
  const together = ws.length > 1 ? filledFrom(own, ws.map((w) => stateBases(w.statsblock, w.tier, w.fraction))) : { block: own, disagree: [], assumed: [] }
  // Windows that disagree: the lowest tier's alone, as before.
  const block = withEffects(together.disagree.length > 0 ? own : together.block, ws)
  const left = unknowns(block)
  return { block, exact: left === 0, used, zero: false, disagree: together.disagree, left, assumed: together.disagree.length > 0 ? [] : together.assumed }
}
