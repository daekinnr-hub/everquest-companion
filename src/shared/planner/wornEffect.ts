// planner/wornEffect.ts — WHAT A WORN EFFECT ADDS, as gear stats (owner, 2026-12-14: "yes", the
// Character tab, Best in slot and the Plan count worn-effect stats, for gear and for worn exaltations).
//
// A worn effect is a SPELL the item keeps on you ("Golem Plating": Increases Armor Class by 12), so
// its value is read off the spell's effect lines in the wiki spell list (spells.json with our
// corrections, the list the spell cards and the Pets tab read): `spellStatGrants` for the stat lines,
// the pool reader for `per tick` regen, and the `HP regen` / `MP regen` spelling (Heritage of
// Mistmoore). The game's own spells_us.txt has no measured effect-column map here
// (gapSpellFacts.ts), so it is not a source. A worn spell the list does not have counts NOTHING and
// says "effect not known"; a sight, breath, proc, focus or bash effect has no stat line and counts
// nothing (law 1: no invented values).
//
// THREE RULES, each from the data or the game:
//   1. THE SAME NUMBER IS NOT COUNTED TWICE. Where the item's own block states a stat at exactly the
//      worn effect's value, the block is showing the effect (Ragebringer: `ATTACK +40`, `HASTE 40%`
//      and Seething Fury's ATK 40 and haste 40%; Blade of Tactics' ATK 30; Tolan's haste 40%), so
//      only the rest of the effect is added (`wornBeyondOwn`). Census, 2026-12-14: every one of the
//      five same-key pairs with equal values is ATK or haste; the three that differ (DEX, resists) add.
//   2. WORN HASTE DOES NOT STACK: on one item the higher of the two counts (`statsWithWorn`), across
//      a loadout the sheets' once-per-loadout haste rule already applies.
//   3. ONE EFFECT, ONCE: the same worn effect from two items does not stack, so a family (the name
//      with its rank numeral cut, "Flowing Thought I" and "II" are one) counts once, the highest rank
//      (`wornInForce`), as on the Pets tab (MEASURED.md "Exaltations").
//
// A LEVEL RAMP ("16 (L6) to 20 (L10)") is read at the effect's own stated level where the item page
// states one, else at its LOW end: no source states a worn effect's level, and the low end is the
// least the line can give (Pets read it at the pet's level instead: `petExaltWorn.ts`).
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import { isGearStatKey, type GearRow, type GearStatKey, type GearStats } from './gear'
import { spellStatGrants, type SpellStatGrant } from '../spellStats'
import { parseHpLine, parseManaLine } from '../spellPoolLine'

/** `Increase HP regen by 1` / `Increase MP regen by 1`: the spell list's other spelling of regen. */
const REGEN_LINE = /^increase (hp|mp) regen by (\d+)$/i

function addStat(out: GearStats, key: GearStatKey, n: number): void {
  out[key] = (out[key] ?? 0) + n
}

/** A gear stat a grant can add to: points, or haste in percent (a percent never adds to points). */
const gearKeyOf = (g: SpellStatGrant): GearStatKey | null => (isGearStatKey(g.key) && g.percent === (g.key === 'HASTE') ? g.key : null)

/** The regen one line states per tick: the pool reader's `per tick` lines, then the `HP regen` spelling. */
function regenOf(line: string, level: number): [GearStatKey, number] | null {
  const hp = parseHpLine(line, level)
  if (hp?.perTick && hp.direction === 'up') return ['HP_REGEN', Math.trunc(hp.amount)]
  const mana = parseManaLine(line, level)
  if (mana?.perTick && mana.direction === 'up') return ['MANA_REGEN', Math.trunc(mana.amount)]
  const regen = REGEN_LINE.exec(line.trim())
  return regen ? [regen[1].toLowerCase() === 'hp' ? 'HP_REGEN' : 'MANA_REGEN', Number(regen[2])] : null
}

/** What a worn effect's lines add, in the gear vocabulary: points, haste as a percent. */
export function wornStats(lines: readonly string[] | undefined, level: number): GearStats {
  const out: GearStats = {}
  for (const g of spellStatGrants(lines, level)) {
    const key = gearKeyOf(g)
    if (key !== null) addStat(out, key, g.amount)
  }
  for (const line of lines ?? []) {
    const r = regenOf(line, level)
    if (r !== null) addStat(out, r[0], r[1])
  }
  return out
}

/** The stats in words ("ATK +10, HP regen +2"), for a table cell. */
export function statsText(stats: GearStats): string {
  const words: Partial<Record<GearStatKey, string>> = { HP_REGEN: 'HP regen', MANA_REGEN: 'mana regen', MP: 'mana', ATTACK: 'ATK' }
  return Object.entries(stats)
    .map(([k, v]) => `${words[k as GearStatKey] ?? k.replace('SV_', 'SV ')} ${v >= 0 ? '+' : ''}${String(v)}${k === 'HASTE' ? '%' : ''}`)
    .join(', ')
}

/** The stats as a worn line words them ("+12 AC, +10 ATK, +40% haste"). */
export function wornStatsWords(stats: GearStats): string {
  const words: Partial<Record<GearStatKey, string>> = { HP_REGEN: 'HP regen', MANA_REGEN: 'mana regen', END_REGEN: 'endurance regen', MP: 'mana', END: 'endurance', ATTACK: 'ATK', HASTE: 'haste' }
  return Object.entries(stats)
    .map(([k, v]) => `${v >= 0 ? '+' : ''}${String(v)}${k === 'HASTE' ? '%' : ''} ${words[k as GearStatKey] ?? k.replace('SV_', 'SV ')}`)
    .join(', ')
}

const ROMAN: Readonly<Record<string, number>> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 }
const RANK = /\s+([IVX]+)$/i

/** A worn effect's family: its name, a trailing rank cut ("Flowing Thought I" and II are one). */
export function wornFamily(name: string): string {
  return name.replace(RANK, '').trim().toLowerCase()
}

/** The rank numeral a name ends with, 1 when it states none. */
export function wornRank(name: string): number {
  const m = RANK.exec(name.trim())
  return m === null ? 1 : (ROMAN[m[1].toUpperCase()] ?? 1)
}

/**
 * A gear row's worn effect, read once at build (main `gearIndex.ts`). `stats` absent: the spell list
 * does not have the spell, so it counts nothing ("effect not known"); `{}`: it has it, and no line is
 * a stat (a sight, breath or bash effect).
 */
export interface GearWorn {
  /** the worn effect's name, as the item page writes it */
  name: string
  /** what it adds beside the item's own block (rule 1); absent = effect not known */
  stats?: GearStats
  /** the whole effect, where the block already shows some of it (rule 1): what a socket carries to another item */
  all?: GearStats
  /** the keys the block already shows at the effect's value, left out of `stats` */
  same?: GearStatKey[]
}

/** The effect's stats less what the item's own block states at exactly the same value (rule 1). */
export function wornBeyondOwn(worn: GearStats, own: GearStats): { stats: GearStats; same: GearStatKey[] } {
  const stats: GearStats = {}
  const same: GearStatKey[] = []
  for (const [k, v] of Object.entries(worn) as [GearStatKey, number][]) {
    if (own[k] === v) same.push(k)
    else stats[k] = v
  }
  return { stats, same }
}

/** A row's worn effect from its spell's lines (undefined = the list lacks it), against the row's own base stats. */
export function gearWornOf(name: string, lines: readonly string[] | undefined, own: GearStats, level: number): GearWorn {
  if (lines === undefined) return { name }
  const all = wornStats(lines, level)
  const { stats, same } = wornBeyondOwn(all, own)
  return same.length === 0 ? { name, stats } : { name, stats, all, same }
}

/** The worn effect a row's Worn socket holds: the exaltation's (`exaltation`), none for a stated empty socket (`null`), the row's own when unstated (`undefined`). */
export function wornInSocket(row: Pick<GearRow, 'worn'>, exaltation: Pick<GearRow, 'worn'> | null | undefined): GearWorn | undefined {
  if (exaltation === undefined) return row.worn
  if (exaltation?.worn === undefined) return undefined
  // Moved to another item, the whole effect counts: that item's block does not show it.
  const { name, stats, all } = exaltation.worn
  return stats === undefined ? { name } : { name, stats: all ?? stats }
}

/** The row with its Worn socket's content as its worn effect (see `wornInSocket`). */
export function withWornSocket<T extends Pick<GearRow, 'worn'>>(row: T, exaltation: Pick<GearRow, 'worn'> | null | undefined): T {
  if (exaltation === undefined) return row
  const worn = wornInSocket(row, exaltation)
  const { worn: _old, ...rest } = row
  return (worn === undefined ? rest : { ...rest, worn }) as T
}

const NONE: GearStats = {}

const folded = new WeakMap<object, GearStats>()

/**
 * The row's stats with its worn effect's added (rule 2: haste the higher of the two). The row's own
 * object when the effect adds nothing. Cached per row object: the sheets read it per cell.
 */
export function statsWithWorn(row: Pick<GearRow, 'stats'> & { worn?: GearWorn }): GearStats {
  const add = row.worn?.stats ?? NONE
  const keys = Object.keys(add) as GearStatKey[]
  if (keys.length === 0) return row.stats
  const held = folded.get(row)
  if (held !== undefined) return held
  const out: GearStats = { ...row.stats }
  for (const k of keys) {
    const v = add[k] ?? 0
    out[k] = k === 'HASTE' ? Math.max(out[k] ?? 0, v) : (out[k] ?? 0) + v
  }
  folded.set(row, out)
  return out
}

/** The row without its worn effect: what it gives where the loadout already holds the same effect. */
export function withoutWorn<T extends { worn?: GearWorn }>(row: T): T {
  if (row.worn === undefined) return row
  const { worn: _w, ...rest } = row
  return rest as T
}

/** One source of a worn effect in a loadout: its family, its rank and the size of what it gives (the tie-break). */
export interface WornSource {
  family: string
  rank: number
  size: number
}

/** A row's worn effect as a loadout source; undefined when it adds no stat (or is not known). */
export function wornSource(worn: GearWorn | undefined): WornSource | undefined {
  const stats = worn?.stats
  if (worn === undefined || stats === undefined || Object.keys(stats).length === 0) return undefined
  return { family: wornFamily(worn.name), rank: wornRank(worn.name), size: Object.values(stats).reduce((sum, v) => sum + Math.abs(v ?? 0), 0) }
}

/**
 * The worn effects that count nothing over a loadout (rule 3), as indices into `sources`: per family
 * the highest rank (then the larger effect, then the first listed) counts, every other copy is a repeat.
 */
export function wornRepeats(sources: readonly (WornSource | undefined)[]): Set<number> {
  const best = new Map<string, number>()
  sources.forEach((s, i) => {
    if (s === undefined) return
    const held = best.get(s.family)
    const h = held === undefined ? undefined : sources[held]
    if (h === undefined || s.rank > h.rank || (s.rank === h.rank && s.size > h.size)) best.set(s.family, i)
  })
  const kept = new Set(best.values())
  const out = new Set<number>()
  sources.forEach((s, i) => {
    if (s !== undefined && !kept.has(i)) out.add(i)
  })
  return out
}

/** The line a card or hover draws for a row's worn effect, or undefined when it adds no stat and is known. */
export function wornLine(worn: GearWorn | undefined): string | undefined {
  if (worn === undefined) return undefined
  if (worn.stats === undefined) return `Worn: ${worn.name} (effect not known, counts nothing)`
  const words = wornStatsWords(worn.stats)
  const shown = worn.same !== undefined && worn.same.length > 0 ? `; ${worn.same.map((k) => wornStatsWords({ [k]: worn.all?.[k] ?? 0 })).join(', ')} already in the item's stats` : ''
  if (words === '' && shown === '') return undefined
  return `Worn: ${worn.name}${words === '' ? '' : ` ${words}`}${shown}`
}
