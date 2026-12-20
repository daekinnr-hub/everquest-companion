// shared/zoneLootStats.ts — a Zone & loot row's drops (owner, 2026-11-28): grouped, counted from
// the player's own loot log, and their stats filtered by the Best in Slot board's tiers. PURE.

import type { ClassAbbr } from './classCombo'
import { sourceItemKey } from './itemSources'
import { isAcquisition } from './lootDisposition'
import { laneOf, type ScoredChip, type Tier, type TierBoard } from './planner/tierChips'
import type { ManaStat } from './planner/roleWeights'
import { MANA_STAT } from './planner/tierWeights'
import type { LootEvent } from './types'
import { ZONE_LOOT_TIERS, type ZoneLootDrop, type ZoneLootStat } from './zoneLoot'

export interface ZoneLootGroup {
  name: string
  /** The app's guess, not a wiki drop group. */
  guess: boolean
  items: ZoneLootDrop[]
}

/**
 * A row's drops as singles and groups. A group of one is a single, so
 * a header never hides one line. Magic items lead the singles.
 */
export function splitDrops(drops: readonly ZoneLootDrop[]): { singles: ZoneLootDrop[]; groups: ZoneLootGroup[] } {
  const singles: ZoneLootDrop[] = []
  const groups = new Map<string, ZoneLootGroup>()
  for (const d of drops) {
    if (d.group === undefined) {
      singles.push(d)
      continue
    }
    const g = groups.get(d.group) ?? { name: d.group, guess: d.guess === true, items: [] }
    g.items.push(d)
    groups.set(d.group, g)
  }
  for (const [k, g] of groups) {
    if (g.items.length < 2) {
      singles.push(...g.items)
      groups.delete(k)
    }
  }
  singles.sort((a, b) => Number(b.magic) - Number(a.magic))
  return { singles, groups: [...groups.values()] }
}

/** "Helm, Mask": a group's first two members with the words they all share taken off. */
export function groupPreview(g: ZoneLootGroup): string {
  const names = g.items.map((d) => d.name)
  const first = names[0]?.split(' ') ?? []
  let shared = 0
  while (shared < first.length - 1 && names.every((n) => n.split(' ')[shared] === first[shared])) shared += 1
  return names
    .slice(0, 2)
    .map((n) => n.split(' ').slice(shared).join(' '))
    .join(', ')
}

/** A group's looted total: its members' counts added. */
export function groupLooted(g: ZoneLootGroup, counts: ReadonlyMap<string, number>): number {
  return g.items.reduce((s, d) => s + (counts.get(d.key) ?? 0), 0)
}

/** How many times the player looted each item, by item key, from their own loot log. A destroy
 *  rides the loot lane but was never looted, so it is not counted (lootDisposition.ts). */
export function lootCounts(loot: readonly LootEvent[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const e of loot) {
    if (e.disposition === 'currency' || !isAcquisition(e)) continue
    const k = sourceItemKey(e.item)
    out.set(k, (out.get(k) ?? 0) + (e.count ?? 1))
  }
  return out
}

/** What the board needs to rank an item's stat: the class's mana stat and the resists split. */
export interface TierLens {
  board: TierBoard
  /** The mana stat the picked classes cast from, as the BiS sheet counts it; empty when no picked class has mana. For
   *  classes that cast from both (or none picked) only the character's higher one gives mana (owner, 2026-12-16;
   *  `planner/manaStat.ts`): that one alone once a sheet has said which, both while it is not known. */
  manaStats: readonly ManaStat[]
  split: boolean
}

function manaStatsOf(classes: readonly ClassAbbr[]): readonly ManaStat[] {
  if (classes.length === 0) return ['INT', 'WIS']
  const out = new Set<ManaStat>()
  for (const c of classes) {
    const s = MANA_STAT[c]
    if (s !== undefined) out.add(s)
  }
  return [...out]
}

/** The lens for a class list; `higher` is the one of INT and WIS that gives the mana where the classes cast from both. */
export function tierLens(board: TierBoard, classes: readonly ClassAbbr[], split: boolean, higher?: ManaStat): TierLens {
  const casts = manaStatsOf(classes)
  return { board, manaStats: casts.length > 1 && higher !== undefined ? [higher] : casts, split }
}

const PLAIN: Readonly<Record<string, ScoredChip>> = {
  AC: 'AC',
  HP: 'HP',
  STA: 'HP',
  STR: 'STR',
  AGI: 'AGI',
  DEX: 'DEX',
  CHA: 'CHA',
  MANA: 'MANA',
  HASTE: 'HASTE',
  ATTACK: 'ATTACK',
  'HP REGEN': 'HP_REGEN',
  'MANA REGEN': 'MANA_REGEN',
  END: 'END',
  ENDUR: 'END',
  'END REGEN': 'END_REGEN'
}

/** The board stat an item stat counts toward, or null when the board does not rank it: INT and WIS their own Mana chip, plain Mana the higher of the two. */
export function statChip(key: string, lens: Pick<TierLens, 'manaStats' | 'split'>): ScoredChip | null {
  const k = key.trim().toUpperCase()
  if (k === 'INT' || k === 'WIS') return lens.manaStats.includes(k) ? `MANA_${k}` : null
  const sv = /^SV (FIRE|COLD|MAGIC|DISEASE|POISON|VOID)$/.exec(k)
  if (sv) {
    if (sv[1] === 'VOID') return 'SV_VOID'
    return lens.split ? (`SV_${sv[1]}` as ScoredChip) : 'RESISTS'
  }
  return PLAIN[k] ?? null
}

/** The rank of a tier on the slider (S = 0 .. F = 5); Off and unknown rank past the end. */
export function tierRank(t: Tier | undefined): number {
  const i = (ZONE_LOOT_TIERS as readonly string[]).indexOf(t ?? 'Off')
  return i < 0 ? ZONE_LOOT_TIERS.length : i
}

export interface TieredStat extends ZoneLootStat {
  tier: Exclude<Tier, 'Off'>
}

/** The stats inside the slider's span (S down to `tierMax`), best tier first, each with its letter. */
export function tieredStats(stats: readonly ZoneLootStat[], lens: TierLens, tierMax: number): TieredStat[] {
  const out: TieredStat[] = []
  for (const s of stats) {
    const chip = statChip(s.key, lens)
    if (chip === null) continue
    const tier = laneOf(lens.board, chip) as Tier | undefined
    const rank = tierRank(tier)
    if (tier === undefined || tier === 'Off' || rank > tierMax) continue
    out.push({ ...s, tier })
  }
  return out.sort((a, b) => tierRank(a.tier) - tierRank(b.tier))
}
