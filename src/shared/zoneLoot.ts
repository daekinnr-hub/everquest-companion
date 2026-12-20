// shared/zoneLoot.ts — the Zone & loot overlay's shapes and its own knobs (owner, 2026-11-28: "and
// then, build it", after seven mockup revisions; docs/community/requirements/zone-loot-overlay.md).
//
// The pack is what main sends for one zone (main/zoneLootPack.ts builds it with
// shared/zoneLootBuild.ts): every mob of the zone, its section, its drops with their stats. The
// config rides `overlays.zoneLoot` like the respawn overlay's knobs ride theirs: the chips, the
// folded sections, and the mobs the player hid or pinned, kept per install. Type-only imports, so
// shared/types.ts can name the config without a cycle.

import type { MobLoc, OverlayConfig, OverlayKind } from './types'

/** The four sections a zone's mobs fall in, in screen order. Hidden is drawn after them. */
export const ZONE_LOOT_SECTIONS = ['raid', 'rare', 'ph', 'trash'] as const
export type ZoneLootSection = (typeof ZONE_LOOT_SECTIONS)[number]
/**
 * A list the overlay draws under a header: the four sections, or, with Categories off, the one flat
 * list `all` (owner, 2026-11-28: "it will just lump it all together in a single category").
 */
export type ZoneLootListId = ZoneLootSection | 'all'
/** A header the player can fold: the four sections, the flat list, and the Hidden list at the bottom. */
export type ZoneLootFold = ZoneLootListId | 'hidden'

export const ZONE_LOOT_SECTION_LABEL: Readonly<Record<ZoneLootFold, string>> = {
  raid: 'Raid',
  rare: 'Rare / Named',
  ph: 'Placeholders',
  trash: 'Trash',
  all: 'All mobs',
  hidden: 'Hidden'
}

export interface ZoneLootStat {
  key: string
  value: string
}

export interface ZoneLootDrop {
  name: string
  /** `sourceItemKey(name)`: the loot ledger's and the wish list's key. */
  key: string
  /** The item's slot word as the data writes it ("BACK", "PRIMARY SECONDARY"), when it has one. */
  slot?: string
  /** AC, the stats and the saves, in the data's order. */
  stats: ZoneLootStat[]
  /** No drop-rate data is committed, so a magic item counts as rare (zoneLootBuild.ts isMagicItem). */
  magic: boolean
  /** The loot group it is shown under, when it has one. */
  group?: string
  /** True when that group is the app's guess, not a wiki drop group. */
  guess?: boolean
  /** The item has no record in the committed data. */
  missing?: boolean
  /** Plain merchant-quality gear (shared/junkItem.ts): the Maps mob card and zone lists hide it under "Hide junk". */
  junk?: true
  /** From the page's `|common_loot` (a shared table, often ultra rare), not its known loot. */
  common?: true
  /** That common loot line's rarity and chance as the page states them ("Ultra Rare · 1%"). */
  rarity?: string
}

export interface ZoneLootMob {
  /** `mobKey(name)`: article, case and quotes folded. The hidden and pinned lists, and the event match. */
  key: string
  name: string
  /** Other keys a log line may name it by (the catalog's other names). */
  aliases: string[]
  /** The level as the catalog writes it ("36-40"), and its ends when it has digits. */
  level: string
  lo: number | null
  hi: number | null
  section: ZoneLootSection
  /** The rare or named mobs it shares a spawn spot with in the catalog (placeholders only). */
  phFor?: string[]
  outOfEra: boolean
  era?: string
  respawnSec?: number
  /** The wiki's respawn words, when they are not a plain duration. */
  respawnText?: string
  /** The catalog's first spawn spot. */
  loc?: MobLoc
  merchant?: boolean
  /** A con of the player's called it "a rare creature" in this zone (shared/zoneLootRare.ts): shown in Rare / Named with a "rare" tag. */
  rareSpawn?: true
  /** The placeholders its own wiki page names (mobs.json `placeholders`): the wiki calls it a rare spawn (the Dungeon Crawl's Rares list, shared/crawlRares.ts). */
  placeholders?: string[]
  /** The shared spawn line's words (shared/mobSpawnNote.ts), when its page draws one. */
  spawn?: string
  drops: ZoneLootDrop[]
}

export interface ZoneLootPack {
  /** The zone as the log names it (the request), and the mobs the catalog places there. */
  zone: string
  mobs: ZoneLootMob[]
}

export const EMPTY_ZONE_LOOT_PACK: ZoneLootPack = { zone: '', mobs: [] }

/** How the rows inside each section are ordered (owner, 2026-11-28): by name, level, or the newest interaction (a con, kill, trade). */
export const ZONE_LOOT_SORTS = ['name', 'level', 'interaction'] as const
export type ZoneLootSort = (typeof ZONE_LOOT_SORTS)[number]

/** The S..F letters the stat slider spans. */
export const ZONE_LOOT_TIERS = ['S', 'A', 'B', 'C', 'D', 'F'] as const

export interface ZoneLootConfig {
  /** Mob keys the eye hid: under Hidden, kept across zone-ins (per install). */
  hidden: string[]
  /** Mob keys kept shown through every filter. */
  pins: string[]
  /** Folded section headers. Hidden starts folded. */
  closed: ZoneLootFold[]
  /** Raid targets shown (the pill's Raid, pressed = shown). Replaced `raidOnly` on 2026-11-28: `migrateZoneLootBlob`. */
  showRaid: boolean
  /** Rare / Named mobs shown (the pill's Rare, pressed = shown). Replaced `rareOnly` (rare drops only) on 2026-11-28. */
  showRare: boolean
  /** Trash mobs shown (the pill's Trash, pressed = shown). Replaced `hideTrash`, its inverse, on 2026-11-28: `migrateZoneLootBlob`. */
  showTrash: boolean
  showOoe: boolean
  showDrops: boolean
  stats: boolean
  /** The mobs in their sections (on), or one flat list in the chosen sort (off). Hidden stays its own fold either way. */
  categories: boolean
  /** The worst tier the stats show: 0 = S only .. 5 = down to F. */
  tierMax: number
  /** The order inside each section; the section order never changes. */
  sort: ZoneLootSort
  /** Level sort lowest first; off (the default) is highest first. */
  levelAsc: boolean
}

export const DEFAULT_ZONE_LOOT_CONFIG: ZoneLootConfig = {
  hidden: [],
  pins: [],
  closed: ['hidden'],
  // Raid, Rare and Trash are inclusive, all shown (owner, 2026-11-28: "enabled means show raid or show rare").
  showRaid: true,
  showRare: true,
  // Trash shown: what `hideTrash: false` meant before the pill.
  showTrash: true,
  showOoe: false,
  showDrops: true,
  // On, as the approved mockup opens.
  stats: true,
  // The sections, as the overlay opened before the toggle.
  categories: true,
  tierMax: 1,
  // Level, highest first: the order the overlay had before the sort choice.
  sort: 'level',
  levelAsc: false
}

/** A list of mob keys, made safe: strings only, quotes folded as `mobKey` folds them (a list saved before the fold
 *  holds `innoruuk`s chosen`), each once, at most 500. */
function keyList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const v of raw) {
    if (typeof v !== 'string' || v === '' || v.length > 128) continue
    const k = v.replace(/[`’´]/g, "'")
    if (!out.includes(k)) out.push(k)
  }
  return out.slice(0, 500)
}

const FOLDS: readonly ZoneLootFold[] = [...ZONE_LOOT_SECTIONS, 'all', 'hidden']

/**
 * THE CONFIG MIGRATION (owner, 2026-11-28: the chips became one pill, `[ Raid | Rare | Trash | Drops
 * | Categories | Stats ]`). Two changes to the stored blob, both made here so nobody's setting flips:
 *
 *   - `hideTrash` became `showTrash`, its inverse (the Trash segment pressed = trash shown). A stored
 *     `hideTrash: true` reads as `showTrash: false`, `false` as `true`; a blob that already has
 *     `showTrash` keeps it, and `hideTrash` is dropped either way.
 *   - `categories` is new: absent reads as on, the sections the overlay always had.
 *   - `raidOnly` and `rareOnly` became `showRaid` and `showRare` (owner, 2026-11-28: "I feel like
 *     this should be inclusive ... enabled means show raid or show rare"). The three list segments
 *     now each show their own section. The old keys are dropped and the new ones start on, so a
 *     stored Raid only or Rare only (rare drops only) comes back as everything shown.
 *
 * NO STORE SCHEMA STEP. The overlay's blob is per kind and re-normalized on every read (the overlay)
 * and every write (main's `applyZoneLootKnobs`), so the first write after an upgrade stores the new
 * shape; the retired `topN` is retired the same way (store.ts `getOverlayConfig`). Keep the
 * `hideTrash` read: a store that was never written since still carries it.
 */
export function migrateZoneLootBlob(o: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...o }
  if (typeof out.showTrash !== 'boolean' && typeof o.hideTrash === 'boolean') out.showTrash = !o.hideTrash
  delete out.hideTrash
  delete out.raidOnly
  delete out.rareOnly
  if (typeof out.categories !== 'boolean') out.categories = DEFAULT_ZONE_LOOT_CONFIG.categories
  return out
}

/** A stored blob, read back as a config: an unknown or missing field takes the default, an old shape is migrated first. */
export function normalizeZoneLootConfig(raw: unknown): ZoneLootConfig {
  const o = migrateZoneLootBlob(typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {})
  const d = DEFAULT_ZONE_LOOT_CONFIG
  const flag = (k: keyof ZoneLootConfig, def: boolean): boolean => (typeof o[k] === 'boolean' ? o[k] : def)
  const tier = typeof o.tierMax === 'number' && Number.isFinite(o.tierMax) ? Math.round(o.tierMax) : d.tierMax
  return {
    hidden: keyList(o.hidden),
    pins: keyList(o.pins),
    closed: Array.isArray(o.closed) ? FOLDS.filter((f) => (o.closed as unknown[]).includes(f)) : [...d.closed],
    showRaid: flag('showRaid', d.showRaid),
    showRare: flag('showRare', d.showRare),
    showTrash: flag('showTrash', d.showTrash),
    showOoe: flag('showOoe', d.showOoe),
    showDrops: flag('showDrops', d.showDrops),
    stats: flag('stats', d.stats),
    categories: flag('categories', d.categories),
    tierMax: Math.max(0, Math.min(ZONE_LOOT_TIERS.length - 1, tier)),
    sort: ZONE_LOOT_SORTS.find((v) => v === o.sort) ?? d.sort,
    levelAsc: flag('levelAsc', d.levelAsc)
  }
}

/** The store's reader and writer: the zoneLoot kind carries the blob, normalized; no other kind grows one. */
export function applyZoneLootKnobs(kind: OverlayKind, cfg: OverlayConfig): void {
  if (kind === 'zoneLoot') cfg.zoneLoot = normalizeZoneLootConfig(cfg.zoneLoot)
  else delete cfg.zoneLoot
}

/** Add a key to a list or take it off. */
export function toggleKey(list: readonly string[], key: string): string[] {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key]
}

/** Hide or un-hide a mob. Hiding also drops its pin, so the two never fight. */
export function toggleHidden(cfg: ZoneLootConfig, key: string): ZoneLootConfig {
  const hiding = !cfg.hidden.includes(key)
  return { ...cfg, hidden: toggleKey(cfg.hidden, key), pins: hiding ? cfg.pins.filter((k) => k !== key) : cfg.pins }
}
