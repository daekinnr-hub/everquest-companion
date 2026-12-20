// shared/lootHere.ts — "LOOT HERE": every drop of every mob in one zone, ranked for the current character (owner,
// 2026-12-14, the Zone page: "what loots are important that drop here, what mobs drop, etc ... a suggested loot here
// based on the mobs"; requirements/map-improvements.md).
//
// THE INPUT IS THE ZONE & LOOT OVERLAY'S PACK (`shared/zoneLootBuild.ts`, built by main from the committed catalogs):
// every mob of the zone, sectioned raid / rare / placeholder / trash, each with its drops (wiki drop groups opened into
// their members, each item once per mob). Nothing here re-reads a catalog; the pack is the one zone-to-drops join.
//
// THREE SECTIONS, each item in the first one it qualifies for, with all its marks on the row:
//   1. Upgrades for you — Best in slot's score against what is worn (`planner/bisUpgrade.ts`), the biggest gain first.
//   2. On your lists — the wish list, then a quest in your plan, then a collection piece; by name within each.
//   3. Notable drops — THE CHEAP RULE: a magic item (the overlay's own "magic gear = rare", `isMagicItem`; no drop
//      rates are committed) dropped by a raid or a named mob (the pack's sections). Raid first, then by the highest
//      level among its droppers, then name.
// A drop whose every mob the Era chip hides is off the list and counted in `hidden`; one whose every mob the Raid /
// Normal choice leaves out, in `viewHidden` (each "N hidden: <reason> · Show").
//
// The same pass answers the mob card and the mob list: `marks` (item key -> its marks) and `mobUpgrade` (mob key ->
// the best upgrade it drops). One walk per zone and character; the hover reads maps.
//
// PURE, relative imports, node-tested (tests/lootHere.test.mts).

import type { ZoneLootDrop, ZoneLootMob, ZoneLootSection } from './zoneLoot'

/** An item beats what is worn: by how much, in which slot (its words), and what it replaces. */
export interface LootUpgrade {
  gain: number
  slot: string
  worn?: string
}

/** Why an item matters to this character. Absent fields say nothing. */
export interface LootMarks {
  upgrade?: LootUpgrade
  wish?: true
  quest?: true
  collection?: true
}

export interface LootHereMob {
  key: string
  name: string
  level: string
  hi: number | null
  section: ZoneLootSection
  /** this mob drops the row's item as common loot (the page's `|common_loot`), with the line's rarity when stated */
  common?: CommonLoot
}

/** An item off a mob's common loot: a shared table, often ultra rare. */
export interface CommonLoot {
  /** the line's rarity and chance as the page states them ("Ultra Rare · 1%") */
  rarity?: string
}

/** The best upgrade one mob drops; `common` when it comes off that mob's common loot. */
export interface MobUpgrade {
  item: string
  upgrade: LootUpgrade
  common?: CommonLoot
}

export interface LootHereRow {
  key: string
  name: string
  /** the item's slot word as the data writes it ("BACK", "PRIMARY SECONDARY"), when it has one */
  slot?: string
  marks: LootMarks
  /** the Notable rule's reason: a raid mob's, or a named mob's magic item */
  notable?: 'raid' | 'named'
  /** the zone's mobs that drop it (in era), raid and named first, then the highest level */
  mobs: LootHereMob[]
}

export interface LootHere {
  upgrades: LootHereRow[]
  lists: LootHereRow[]
  notable: LootHereRow[]
  /** distinct drops off the list because the Era chip hides every mob that drops them */
  hidden: number
  /** distinct drops off the list because the Raid / Normal choice leaves out every mob that drops them */
  viewHidden: number
  /** item key -> its marks, for every listed drop that has one */
  marks: ReadonlyMap<string, LootMarks>
  /** mob key -> the best upgrade among its drops */
  mobUpgrade: ReadonlyMap<string, MobUpgrade>
}

/** What the ranking asks of the character. Each lookup takes the pack's item key (`sourceItemKey`). */
export interface LootHereLookups {
  upgrade: (key: string, name: string) => LootUpgrade | undefined
  wished: ReadonlySet<string>
  quest?: ReadonlySet<string>
  collection?: ReadonlySet<string>
}

export const EMPTY_LOOT_HERE: LootHere = { upgrades: [], lists: [], notable: [], hidden: 0, viewHidden: 0, marks: new Map(), mobUpgrade: new Map() }

const SECTION_ORDER: Readonly<Record<ZoneLootSection, number>> = { raid: 0, rare: 1, ph: 2, trash: 3 }

/** Raid, named, placeholder, trash; then the highest level first. */
function mobOrder(a: LootHereMob, b: LootHereMob): number {
  return SECTION_ORDER[a.section] - SECTION_ORDER[b.section] || (b.hi ?? -1) - (a.hi ?? -1) || a.name.localeCompare(b.name)
}

/** The marks an item earns from the lookups; empty when none. */
export function marksOf(key: string, name: string, look: LootHereLookups): LootMarks {
  const marks: LootMarks = {}
  const upgrade = look.upgrade(key, name)
  if (upgrade !== undefined) marks.upgrade = upgrade
  if (look.wished.has(key)) marks.wish = true
  if (look.quest?.has(key) === true) marks.quest = true
  if (look.collection?.has(key) === true) marks.collection = true
  return marks
}

const hasMark = (m: LootMarks): boolean => m.upgrade !== undefined || m.wish === true || m.quest === true || m.collection === true

/** The Notable rule (file header): a magic item of a raid or named mob. */
export function notableOf(drop: Pick<ZoneLootDrop, 'magic'>, mobs: readonly Pick<LootHereMob, 'section'>[]): LootHereRow['notable'] {
  if (!drop.magic) return undefined
  if (mobs.some((m) => m.section === 'raid')) return 'raid'
  return mobs.some((m) => m.section === 'rare') ? 'named' : undefined
}

/** Wish list, then quest, then collection. */
function listRank(m: LootMarks): number {
  if (m.wish === true) return 0
  return m.quest === true ? 1 : 2
}

const highest = (r: LootHereRow): number => r.mobs.reduce((n, m) => Math.max(n, m.hi ?? -1), -1)

/** Distinct keys of `off` that no listed drop carries. */
function offList(off: ReadonlySet<string>, listed: ReadonlyMap<string, unknown>): number {
  let n = 0
  for (const k of off) if (!listed.has(k)) n += 1
  return n
}

/** Every in-era drop once, with its droppers; and how many drops only hidden mobs carry, by the Era chip and by the view. */
function gather(mobs: readonly ZoneLootMob[], shown: (m: ZoneLootMob) => boolean, inView: (m: ZoneLootMob) => boolean): { drops: Map<string, { drop: ZoneLootDrop; mobs: LootHereMob[] }>; hidden: number; viewHidden: number } {
  const drops = new Map<string, { drop: ZoneLootDrop; mobs: LootHereMob[] }>()
  const hiddenKeys = new Set<string>()
  const viewKeys = new Set<string>()
  for (const m of mobs) {
    // A mob the Raid / Normal choice leaves out (shared/zonePlace.ts) is counted on its own line, not as the Era chip's.
    const on = shown(m)
    const off = !inView(m) ? viewKeys : on ? null : hiddenKeys
    const mob: LootHereMob = { key: m.key, name: m.name, level: m.level, hi: m.hi, section: m.section }
    for (const d of m.drops) {
      if (off !== null) {
        off.add(d.key)
        continue
      }
      const by = d.common === true ? { ...mob, common: d.rarity === undefined ? {} : { rarity: d.rarity } } : mob
      const at = drops.get(d.key)
      if (at === undefined) drops.set(d.key, { drop: d, mobs: [by] })
      else if (!at.mobs.some((x) => x.key === mob.key)) at.mobs.push(by)
    }
  }
  return { drops, hidden: offList(hiddenKeys, drops), viewHidden: offList(viewKeys, drops) }
}

/** The best upgrade each mob drops (mob key -> item and gain). */
function bestPerMob(upgrades: readonly LootHereRow[]): Map<string, MobUpgrade> {
  const out = new Map<string, MobUpgrade>()
  for (const r of upgrades) {
    const up = r.marks.upgrade
    if (up === undefined) continue
    for (const m of r.mobs) {
      const was = out.get(m.key)
      if (was === undefined || up.gain > was.upgrade.gain) out.set(m.key, { item: r.name, upgrade: up, ...(m.common === undefined ? {} : { common: m.common }) })
    }
  }
  return out
}

/** The zone's loot, ranked (file header). `shown` is the Era chip's verdict on a mob, `inView` the Raid / Normal choice's. */
export function buildLootHere(mobs: readonly ZoneLootMob[], shown: (m: ZoneLootMob) => boolean, look: LootHereLookups, inView: (m: ZoneLootMob) => boolean = () => true): LootHere {
  const { drops, hidden, viewHidden } = gather(mobs, shown, inView)
  const upgrades: LootHereRow[] = []
  const lists: LootHereRow[] = []
  const notable: LootHereRow[] = []
  const marks = new Map<string, LootMarks>()
  for (const { drop, mobs: by } of drops.values()) {
    by.sort(mobOrder)
    const m = marksOf(drop.key, drop.name, look)
    const row: LootHereRow = { key: drop.key, name: drop.name, ...(drop.slot === undefined ? {} : { slot: drop.slot }), marks: m, mobs: by }
    const why = notableOf(drop, by)
    if (why !== undefined) row.notable = why
    if (hasMark(m)) marks.set(drop.key, m)
    if (m.upgrade !== undefined) upgrades.push(row)
    else if (hasMark(m)) lists.push(row)
    else if (why !== undefined) notable.push(row)
  }
  upgrades.sort((a, b) => (b.marks.upgrade?.gain ?? 0) - (a.marks.upgrade?.gain ?? 0) || a.name.localeCompare(b.name))
  lists.sort((a, b) => listRank(a.marks) - listRank(b.marks) || a.name.localeCompare(b.name))
  notable.sort((a, b) => (a.notable === 'raid' ? 0 : 1) - (b.notable === 'raid' ? 0 : 1) || highest(b) - highest(a) || a.name.localeCompare(b.name))
  return { upgrades, lists, notable, hidden, viewHidden, marks, mobUpgrade: bestPerMob(upgrades) }
}

/** "+12.3 Chest" — an upgrade's gain to one place, and its slot. */
export function upgradeText(up: LootUpgrade): string {
  return `+${up.gain.toFixed(1)} ${up.slot}`
}

/** "common loot, Ultra Rare 1%": where a mob's upgrade comes from when it is off its common loot. */
export function commonLootText(common: CommonLoot): string {
  return common.rarity === undefined ? 'common loot' : `common loot, ${common.rarity.replace(/ · /g, ' ')}`
}

/** The hover for an upgrade: what it replaces and that the number is Best in slot's score; off a mob's common loot, it says so. */
export function upgradeTitle(item: string, up: LootUpgrade, common?: CommonLoot): string {
  const over = up.worn === undefined ? `your empty ${up.slot} slot` : `your ${up.worn} (${up.slot})`
  const from = common === undefined ? '' : ` (${commonLootText(common)})`
  return `${item}${from} scores ${up.gain.toFixed(1)} more than ${over} on your Best in slot board.`
}
