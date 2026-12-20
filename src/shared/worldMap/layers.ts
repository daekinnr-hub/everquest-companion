// shared/worldMap/layers.ts — the World map's two optional layers, each off by default (plan D10). Pure.
//
// WISH LIST (owner, 2026-12-04: "anything they've wishlisted could optionally show up on it also"): the
// wished items each zone's mobs drop, from the mob catalog the Maps tab already joins on (the Where to
// level tab's `wishedByZone` count, with the names kept). Drops only: vendors and ground spawns are not
// in the catalog's zone join yet.
//
// WHERE TO LEVEL (owner, 2026-12-04: "could possibly pull in where to level information as well as an
// optional thing for users"): the Leveling tab's own zone bands (`maps/zoneBands`) judged against the
// character's level by `zoneFit` (the same words: on level, a reach, easy, deadly), and the Where to level
// list's own top picks (`rankZones`, experience goal).

import type { MobEntry } from '../mobTypes'
import { sourceItemKey } from '../itemSources'
import { mobCountsInEra, zoneFit, type ZoneFit, type ZoneLevelBand } from '../zoneLevels'
import { rankZones } from '../zoneAdvice'
import { eraNow } from '../eraScope'
import { eraViewOf, zoneHiddenHere, type EraAsk } from '../eraView'
import { zoneEntryFromCatalog, zoneRetiredSpelling } from '../zones'

export interface WishHere {
  item: string
  itemKey: string
  mob: string
  mobPage?: string
}

/** Zone stem -> the wished items its mobs drop (one line per item, its first mob), item names A to Z. */
function addWish(out: Map<string, WishHere[]>, zones: readonly string[], w: WishHere): void {
  const now = eraNow()
  for (const z of zones) {
    // A rebuilt zone's old name (Firiona Vie) drops nothing in the new zone: the Where to level count's rule.
    if (zoneRetiredSpelling(z, now)) continue
    const stem = zoneEntryFromCatalog(z)?.short
    if (stem === undefined) continue
    const list = out.get(stem) ?? []
    if (!list.some((x) => x.itemKey === w.itemKey)) list.push(w)
    out.set(stem, list)
  }
}

export function worldWishes(wished: ReadonlyMap<string, string>, catalog: readonly MobEntry[], eraOnly: EraAsk): Map<string, WishHere[]> {
  const out = new Map<string, WishHere[]>()
  if (wished.size === 0) return out
  const era = eraViewOf(eraOnly)
  for (const mob of catalog) {
    if (!mobCountsInEra(mob, era)) continue
    for (const drop of mob.drops ?? []) {
      const key = sourceItemKey(drop)
      const item = wished.get(key)
      if (item !== undefined) addWish(out, (mob.zones ?? []).filter((z) => !zoneHiddenHere(z, era)), { item, itemKey: key, mob: mob.name, ...(mob.page === undefined ? {} : { mobPage: mob.page }) })
    }
  }
  for (const list of out.values()) list.sort((a, b) => a.item.localeCompare(b.item))
  return out
}

export interface LevelHere {
  band: ZoneLevelBand
  fit: ZoneFit
  /** 1-based place on the Where to level list (experience) when in its top picks */
  best?: number
}

/** How many of the Where to level list's top picks wear a badge. */
export const WORLD_BEST_PICKS = 3

/** Zones the catalog knows through fewer mobs than this are held back (the Where to level tab's floor). */
export const WORLD_MIN_EVIDENCE = 8

/** Zone stem -> its band, how it fits `level`, and its place among the top picks. */
export function worldLevels(bands: ReadonlyMap<string, ZoneLevelBand>, level: number, eraOnly: EraAsk): Map<string, LevelHere> {
  const out = new Map<string, LevelHere>()
  if (!Number.isFinite(level) || level <= 0) return out
  for (const [name, band] of bands) {
    const stem = zoneEntryFromCatalog(name)?.short
    if (stem === undefined || band.n < WORLD_MIN_EVIDENCE) continue
    out.set(stem, { band, fit: zoneFit(band, level) })
  }
  rankZones(bands, level, { goal: 'exp', min: WORLD_MIN_EVIDENCE, eraOnly })
    .slice(0, WORLD_BEST_PICKS)
    .forEach((a, i) => {
      const stem = zoneEntryFromCatalog(a.zone)?.short
      const held = stem === undefined ? undefined : out.get(stem)
      if (held !== undefined) held.best = i + 1
    })
  return out
}

/** How a fit reads (the Where to level table's words). */
export const FIT_WORDS: Readonly<Record<ZoneFit, string>> = { even: 'on level', hard: 'a reach', green: 'easy', deadly: 'deadly' }

/** "Leveling here: L22-31, on level" */
export function levelLine(l: LevelHere): string {
  return `Leveling here: L${String(l.band.typical[0])}-${String(l.band.typical[1])}, ${FIT_WORDS[l.fit]}${l.best === undefined ? '' : ` (best pick ${String(l.best)} for your level)`}`
}
