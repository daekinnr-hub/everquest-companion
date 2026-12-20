// shared/zoneLootBuild.ts — one zone's mobs, sectioned, with their drops (the Zone & loot overlay,
// owner 2026-11-28). PURE: main hands in the committed catalogs as lookups (main/zoneLootPack.ts),
// a test hands in fixtures.
//
// Sections (owner's mockup, revision 7): Raid is the boss roster or a respawn of a day or more;
// Rare / Named is `isNamed`, used as it stands (shared/planner/itemSupply.ts); a Placeholder is a
// common mob that shares a spawn spot with a rare or raid mob IN THE CATALOG, never a guess; the
// rest is Trash.

import type { DropGroups } from './gapDrops'
import { sourceItemKey } from './itemSources'
import type { ItemStatBlock } from './itemStats'
import type { MobEntry, MobLoc } from './types'
import { isNamed, mobKey } from './planner/itemSupply'
import { mobSpawnNote, mobSpawnNoteText } from './mobSpawnNote'
import { isJunkItem } from './junkItem'
import { zoneKey, zoneSpellingsFor } from './zones'
import type { ZoneLootDrop, ZoneLootMob, ZoneLootPack, ZoneLootSection, ZoneLootStat } from './zoneLoot'

/** What the builder needs to know of an item. */
export interface ZoneLootItemFacts {
  stats?: ItemStatBlock
  /** Used in at least one tradeskill recipe. */
  recipes?: boolean
  /** A quest asks for it. */
  quest?: boolean
  /** Lore on its record. */
  lore?: boolean
}

export interface ZoneLootSources {
  item: (name: string) => ZoneLootItemFacts | null
  respawn: (name: string) => { seconds?: number; text: string } | null
  /** The raid roster's names, `mobKey`-folded (`raidFactsOf(targets).mobs`). */
  raidMobs: ReadonlySet<string>
  groups: DropGroups
  outOfEra: (m: MobEntry) => boolean
  /** The mobs that alone drop some piece of gear: named whatever their name's shape (`isNamed`). */
  soleDroppers?: ReadonlySet<string>
}

/** A respawn this long or longer is a raid target's, roster or not. */
export const RAID_RESPAWN_SEC = 86_400

/**
 * Every catalog mob whose home zone is `zoneRaw`. The same join as the Mobs tab's `mobsInZone`
 * (renderer features/mobs/mobZone.ts): the zone fold on both sides, or a verified rename from the
 * zone table. Repeated here because main cannot import renderer code.
 */
export function zoneCatalogMobs(zoneRaw: string, catalog: readonly MobEntry[]): MobEntry[] {
  const key = zoneKey(zoneRaw)
  if (key === '') return []
  const aliases = new Set(zoneSpellingsFor(zoneRaw).map(zoneKey).filter((k) => k !== ''))
  return catalog.filter((m) => m.zones?.some((z) => zoneKey(z) === key || aliases.has(zoneKey(z))) === true)
}

/** The ends of a catalog level ("36-40", "~53", "50+"); null when it has no digits. */
export function levelEnds(level: string | undefined): { lo: number | null; hi: number | null } {
  const nums = (level ?? '').match(/\d+/g)?.map(Number) ?? []
  if (nums.length === 0) return { lo: null, hi: null }
  return { lo: Math.min(...nums), hi: Math.max(...nums) }
}

/**
 * RARE ONLY HAS NO DROP RATES TO READ. The committed data carries none (the wiki lists none; a
 * per-drop rarity exists only on a live wiki answer, and the app reads the wiki only on Copy). So
 * "rare" here is "magic gear": the item says MAGIC ITEM, or it is worn gear with stats.
 */
export function isMagicItem(stats: ItemStatBlock | undefined): boolean {
  if (!stats) return false
  if (stats.flags.some((f) => /magic item/i.test(f))) return true
  return stats.slot !== undefined && stats.slot !== '' && stats.stats.some((s) => s.key !== 'CHARGES')
}

/** AC first, then the stats (charges are not a stat), then the saves. */
export function statsOf(stats: ItemStatBlock | undefined): ZoneLootStat[] {
  if (!stats) return []
  const out: ZoneLootStat[] = []
  if (stats.ac !== undefined && stats.ac !== 0) out.push({ key: 'AC', value: String(stats.ac) })
  for (const s of stats.stats) if (s.key !== 'CHARGES') out.push({ key: s.key, value: s.value })
  for (const s of stats.saves) out.push({ key: s.key, value: s.value })
  return out
}

/** The classic gems a mob drops for coin and quests. */
const GEMS = new Set(
  ['jade', 'topaz', 'opal', 'peridot', 'emerald', 'black pearl', 'amber', 'ivory', 'pearl', 'flame agate', 'fire opal', 'star ruby', 'fire emerald', 'sapphire', 'black sapphire', 'ruby', 'diamond', 'jacinth', 'bloodstone', 'carnelian', 'malachite', 'turquoise', 'lapis lazuli', 'hematite', 'jasper', "wolf's eye agate", 'onyx', 'cat\'s eye agate', 'blue diamond', 'raw diamond', 'raw amber', 'raw crypt pearl']
)
const SPELL_RESEARCH = /^(?:Words of|Rune of|Runes of|Part of|Nilitim's Grimoire|Salil's Writ|Faded Salil's Writ|Essence of Rathe|Torn Page of|Page \d+ of)/i

/**
 * THE APP'S GUESSED GROUPS (owner, mockup revision 6): gems, spell research, tradeskill reagents and
 * quest parts. Shown with a "guess" tag, because no wiki page files them so. Gear is never guessed.
 */
export function guessGroupOf(name: string, facts: ZoneLootItemFacts | null): string | undefined {
  if (GEMS.has(name.toLowerCase())) return 'Gems'
  if (SPELL_RESEARCH.test(name)) return 'Spell research'
  if (facts === null || isWorn(facts.stats)) return undefined
  if (facts.recipes === true) return 'Tradeskill reagents'
  const questFlag = facts.stats?.flags.some((f) => /quest item/i.test(f)) === true
  return facts.quest === true || questFlag ? 'Quest parts' : undefined
}

/** Worn gear: an item with a slot. */
const isWorn = (stats: ItemStatBlock | undefined): boolean => stats?.slot !== undefined && stats.slot !== ''

/** A wiki drop group's members, keyed by member item. */
function groupIndex(groups: DropGroups): Map<string, string> {
  const by = new Map<string, string>()
  for (const [g, items] of Object.entries(groups)) for (const i of items) if (!by.has(sourceItemKey(i))) by.set(sourceItemKey(i), g)
  return by
}

function dropOf(name: string, src: ZoneLootSources, wikiGroup: string | undefined): ZoneLootDrop {
  const facts = src.item(name)
  const stats = facts?.stats
  const drop: ZoneLootDrop = { name, key: sourceItemKey(name), stats: statsOf(stats), magic: isMagicItem(stats) }
  if (stats?.slot) drop.slot = stats.slot
  if (facts === null) drop.missing = true
  if (isJunkItem(name, facts)) drop.junk = true
  const guess = wikiGroup === undefined ? guessGroupOf(name, facts) : undefined
  if (wikiGroup !== undefined) drop.group = wikiGroup
  else if (guess !== undefined) {
    drop.group = guess
    drop.guess = true
  }
  return drop
}

/** A mob's drops: its own loot and its common loot, a named group opened into its members, each item once. */
export function dropsOf(m: MobEntry, src: ZoneLootSources, byItem: ReadonlyMap<string, string>): ZoneLootDrop[] {
  const out: ZoneLootDrop[] = []
  const seen = new Set<string>()
  // A common loot line marks its drop (and a group's members) common, with the line's rarity; known loot wins a tie.
  const add = (name: string, group: string | undefined, common: { rarity: string } | undefined): void => {
    const key = sourceItemKey(name)
    if (key === '' || seen.has(key)) return
    seen.add(key)
    const drop = dropOf(name, src, group)
    if (common !== undefined) {
      drop.common = true
      if (common.rarity !== '') drop.rarity = common.rarity
    }
    out.push(drop)
  }
  const line = (name: string, common: { rarity: string } | undefined): void => {
    const members = src.groups[name] as readonly string[] | undefined
    if (members) for (const i of members) add(i, name, common)
    else add(name, byItem.get(sourceItemKey(name)), common)
  }
  for (const name of m.drops ?? []) line(name, undefined)
  const commons = m.commonDrops ?? []
  for (let i = 0; i < commons.length; i++) line(commons[i], { rarity: m.commonRarity?.[i] ?? '' })
  return out
}

/** Round a spawn spot to whole units: two pages give one camp the same numbers. */
const spotKey = (l: MobLoc): string => `${String(Math.round(l.ns))},${String(Math.round(l.ew))}`

/**
 * PLACEHOLDERS FROM THE CATALOG ALONE: a common mob that shares a spawn spot with a rare or raid
 * mob is that mob's placeholder. Returns common mob key → the rare names it stands in for. Two
 * common mobs at one spot are nothing to each other.
 */
export function placeholderPairs(mobs: readonly { key: string; name: string; locs: readonly MobLoc[]; rare: boolean }[]): Map<string, string[]> {
  const bySpot = new Map<string, { key: string; name: string; rare: boolean }[]>()
  for (const m of mobs) {
    for (const l of m.locs) {
      const k = spotKey(l)
      const at = bySpot.get(k) ?? []
      if (!at.some((x) => x.key === m.key)) at.push(m)
      bySpot.set(k, at)
    }
  }
  const out = new Map<string, string[]>()
  for (const at of bySpot.values()) {
    const rares = at.filter((x) => x.rare).map((x) => x.name)
    if (rares.length === 0) continue
    for (const x of at) {
      if (x.rare) continue
      const was = out.get(x.key) ?? []
      out.set(x.key, [...was, ...rares.filter((r) => !was.includes(r))])
    }
  }
  return out
}

/** Raid, then rare, then placeholder, then trash. */
export function sectionOf(
  m: { key: string; name: string; respawnSec?: number },
  src: Pick<ZoneLootSources, 'raidMobs' | 'soleDroppers'>,
  ph: boolean
): ZoneLootSection {
  if (src.raidMobs.has(m.key) || (m.respawnSec ?? 0) >= RAID_RESPAWN_SEC) return 'raid'
  if (isNamed(m.name, src.soleDroppers)) return 'rare'
  return ph ? 'ph' : 'trash'
}

/** One entry per mob key: the page with the longest loot list wins (two pages of one mob, `(35)`/`(37)`). */
function onePerMob(mobs: readonly MobEntry[]): MobEntry[] {
  const by = new Map<string, MobEntry>()
  for (const m of mobs) {
    const k = mobKey(m.name)
    const prev = by.get(k)
    if (!prev || (m.drops?.length ?? 0) > (prev.drops?.length ?? 0)) by.set(k, m)
  }
  return [...by.values()]
}

/** The page's own placeholders and the shared spawn line's words (shared/mobSpawnNote.ts), when it has them. */
function withSpawnFacts(mob: ZoneLootMob, m: MobEntry): ZoneLootMob {
  if (m.placeholders !== undefined && m.placeholders.length > 0) mob.placeholders = m.placeholders
  const spawn = mobSpawnNote(m)
  if (spawn !== null) mob.spawn = mobSpawnNoteText(spawn)
  return mob
}

/** The pack for one zone: every mob of it, sectioned, with its drops. */
export function buildZoneLootPack(zoneRaw: string, zoneMobs: readonly MobEntry[], src: ZoneLootSources): ZoneLootPack {
  const mobs = onePerMob(zoneMobs)
  const byItem = groupIndex(src.groups)
  const base = mobs.map((m) => {
    const key = mobKey(m.name.split(' / ')[0])
    const r = src.respawn(m.name)
    const respawnSec = r?.seconds !== undefined && r.seconds > 0 ? r.seconds : undefined
    const rare = sectionOf({ key, name: m.name, respawnSec }, src, false) !== 'trash'
    return { m, key, name: m.name, r, respawnSec, rare, locs: m.loc ?? [] }
  })
  const ph = placeholderPairs(base)
  const out: ZoneLootMob[] = base.map(({ m, key, r, respawnSec }) => {
    const phFor = ph.get(key)
    // One page writes two names with a slash ("a greater kobold / greater kobold"): the first is shown.
    const [shown = m.name, ...also] = m.name.split(' / ').map((n) => n.trim())
    const mob: ZoneLootMob = {
      key,
      name: shown,
      aliases: [...also, ...(m.otherNames ?? [])].map(mobKey).filter((a) => a !== key),
      level: (m.level ?? '').replace(/\s+/g, ''),
      ...levelEnds(m.level),
      section: sectionOf({ key, name: m.name, respawnSec }, src, phFor !== undefined),
      outOfEra: src.outOfEra(m),
      drops: dropsOf(m, src, byItem)
    }
    if (mob.section === 'ph' && phFor) mob.phFor = phFor
    if (m.eraTag !== undefined) mob.era = m.eraTag
    if (respawnSec !== undefined) mob.respawnSec = respawnSec
    else if (r && r.text !== '') mob.respawnText = r.text
    if (m.loc?.[0]) mob.loc = m.loc[0]
    if (m.merchant === true) mob.merchant = true
    return withSpawnFacts(mob, m)
  })
  return { zone: zoneRaw, mobs: out }
}
