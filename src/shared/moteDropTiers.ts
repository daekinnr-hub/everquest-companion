// shared/moteDropTiers.ts — the item window's DROP CHANCE: of the kills of a mob, how many dropped this item.
//
// Owner, 2026-12-06: "would be nice to see not just times seen, but also drop chance (times killed vs times
// seen). Obviously for motes of major potential and fragments of major potential you can't get those in a +0
// ... so it's not fair to count kills from them. Only count from the level".
//
// THE RULE IS MEASURED (docs/community/audits/2026-12-06-mote-drop-rates.md, the owner's and Malkil's logs
// and archives, 47k D0 and 46k D4 kills): each difficulty has its own mote tier (D0 Infinitesimal, D1 Minor,
// D2 Lesser, D3 plain, D4 Major), Major drops at D3 at a tenth of D4's rate, and the tiers above Major drop
// only at D4. So a mote or fragment's chance counts a mob's kills only in the difficulties of
// `POTENTIAL_DROP_KINDS` (a difficulty counts when both logs saw the tier drop there 3+ times and 0.5+ per
// 1,000 kills), plus the difficulties where that mob itself dropped it. An ordinary item drops at every
// difficulty, so its chance counts every kill of the mob (Bone Chips from a decaying skeleton: 47% in both
// players' logs). PURE, relative imports (the shared house rule) so the node test runner loads it.

import { isPotentialItem } from './currencyLedger'
import { TIER_SUFFIX, zoneKind } from './levelingGuide'
import { killsInZone } from './zoneTallies'

/** A difficulty, open world or Dungeon Crawl: `D4` is "X 4 (Refined)", `DC-D4` a crawl at 4. */
export type DropKind = 'D0' | 'D1' | 'D2' | 'D3' | 'D4' | 'DC-D0' | 'DC-D1' | 'DC-D2' | 'DC-D3' | 'DC-D4'

/** The drop kind of a zone line as printed. */
export function dropKindOfZone(zone: string): DropKind {
  // the leveling guide's own suffix rule ("Befallen 4 (Refined)" is 4; a crawl's " - Solo 3 (Fused)" 3; none is 0)
  const d = `D${TIER_SUFFIX.exec(zone)?.[1] ?? '0'}`
  return (zoneKind(zone) === 'DC' ? `DC-${d}` : d) as DropKind
}

const ABOVE_MAJOR: readonly DropKind[] = ['D4', 'DC-D4']

/**
 * Where each tier drops, keyed `Mote:Major` / `Fragment:plain`, from the audit's pooled table (per 1,000
 * kills; the audit has the intervals). A tier missing here (Infinite: never seen) drops where Superior does.
 */
export const POTENTIAL_DROP_KINDS: Readonly<Record<string, readonly DropKind[]>> = {
  // D0 18.9, D1 1.7, D4 2.7 (low-level mobs), DC-D0 40.7
  'Mote:Infinitesimal': ['D0', 'D1', 'D4', 'DC-D0'],
  // D0 2.5, D1 23.2, D3 1.2, D4 3.2, DC-D0 9.0, DC-D1 39.9
  'Mote:Minor': ['D0', 'D1', 'D3', 'D4', 'DC-D0', 'DC-D1'],
  // D1 2.7, D2 20.4, D3 3.5, D4 3.7, DC-D0 4.5, DC-D1 8.0, DC-D2 57.5 (D0 0.4: not counted)
  'Mote:Lesser': ['D1', 'D2', 'D3', 'D4', 'DC-D0', 'DC-D1', 'DC-D2'],
  // D2 2.7, D3 20.0, D4 4.4, DC-D2 12.8, DC-D3 98.1
  'Mote:plain': ['D2', 'D3', 'D4', 'DC-D2', 'DC-D3'],
  // D3 4.3, D4 49.7, DC-D2 4.8, DC-D3 23.0, DC-D4 85.7 (D2 and D0: one drop each, not counted)
  'Mote:Major': ['D3', 'D4', 'DC-D2', 'DC-D3', 'DC-D4'],
  // D4 4.3, DC-D4 15.2
  'Mote:Greater': ABOVE_MAJOR,
  // D4 0.6 (29 drops), DC-D4 4.8
  'Mote:Superior': ABOVE_MAJOR,
  // 1-2 drops each, all D4 or DC-D4
  'Mote:Grand': ABOVE_MAJOR,
  'Mote:Ascendant': ABOVE_MAJOR,
  // Fragments: Infinitesimal 0.5 and Minor 0.1 per 1,000, D0 only; Major and up D4 and DC-D4
  'Fragment:Infinitesimal': ['D0'],
  'Fragment:Minor': ['D0'],
  'Fragment:Major': ABOVE_MAJOR,
  'Fragment:Greater': ABOVE_MAJOR,
  'Fragment:Superior': ABOVE_MAJOR,
  'Fragment:Grand': ABOVE_MAJOR
}

const POTENTIAL = /^(mote|fragment) of (?:([a-z]+) )?potential$/i

/** `Mote of Major Potential` -> `Mote:Major`, `Fragment of Potential` -> `Fragment:plain`; else undefined. */
export function potentialTierKey(item: string): string | undefined {
  if (!isPotentialItem(item)) return undefined
  const m = POTENTIAL.exec(item.trim().replace(/ \+\d+$/, ''))
  if (m === null) return undefined
  const family = m[1].toLowerCase() === 'mote' ? 'Mote' : 'Fragment'
  const tier = m[2] === undefined ? 'plain' : m[2][0].toUpperCase() + m[2].slice(1).toLowerCase()
  return `${family}:${tier}`
}

/** The difficulties whose kills a tier's chance counts; undefined for an ordinary item (every kill counts). */
export function potentialDropKinds(item: string): readonly DropKind[] | undefined {
  const key = potentialTierKey(item)
  if (key === undefined) return undefined
  return POTENTIAL_DROP_KINDS[key] ?? ABOVE_MAJOR
}

/** Below this many kills the chance shows as "N of K" with no percent: a few kills make a wild percent. */
export const DROP_CHANCE_MIN_KILLS = 10

export interface DropChance {
  /** the mob's drops of this item that the chance counts */
  n: number
  /** the mob's kills the chance counts */
  k: number
  /** n / k, 0..1, when k reaches DROP_CHANCE_MIN_KILLS */
  p?: number
}

/**
 * One mob's chance to drop `item`: its drops (the item's loot events from that mob) over its kills (the kills
 * module's record of it). Undefined when the kills can't say: no kill seen, kills with no zone to judge a
 * mote's difficulty by, or more drops than kills (kills missing from the log).
 */
export function dropChance(
  item: string,
  drops: readonly { zone?: string }[],
  kill: { count: number; zones?: Readonly<Record<string, number>> } | undefined
): DropChance | undefined {
  if (kill === undefined || kill.count <= 0 || drops.length === 0) return undefined
  const kinds = potentialDropKinds(item)
  let n: number
  let k: number | undefined
  if (kinds === undefined) {
    n = drops.length
    k = kill.count
  } else {
    // the mob's own drops add their difficulty: a drop is never divided by kills that exclude it
    const eligible = new Set<DropKind>(kinds)
    const zoned = drops.filter((d) => d.zone !== undefined && d.zone !== '')
    for (const d of zoned) eligible.add(dropKindOfZone(d.zone ?? ''))
    n = zoned.length
    k = killsInZone(kill, (zone) => zone !== undefined && eligible.has(dropKindOfZone(zone)))
  }
  if (k === undefined || k <= 0 || n > k) return undefined
  return k >= DROP_CHANCE_MIN_KILLS ? { n, k, p: n / k } : { n, k }
}

/** "8 of 120 kills (6.7%)", "3 of 7 kills": the Dropped by row's chance. */
export function dropChanceText(c: DropChance): string {
  const base = `${String(c.n)} of ${String(c.k)} kills`
  if (c.p === undefined) return base
  const pct = c.p * 100
  const shown = pct >= 10 ? pct.toFixed(0) : pct >= 1 ? pct.toFixed(1) : pct.toFixed(2)
  return `${base} (${shown}%)`
}
