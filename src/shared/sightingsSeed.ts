// shared/sightingsSeed.ts — WHERE OTHER PLAYERS LOOTED A MOB, as app data, so a new player sees the place chips (open
// world, Dungeon Crawl, raid) before looting anything (owner, 2026-12-16; asked "ship your list, so new players see those
// labels from day one?": "sure but we should be doing wiki updates too right ?"; requirements/loot-place.md).
// `sightingsSeed.json` is written by scripts/community/sightings-seed.mts from the real engine fold of the maintainer's and
// a tester's logs; this file is its shape, the rules that make it, and its lookup, so the script and the tests share one
// definition. The file holds mob names under a place: no player, character, date, zone, item or count.
//
// WHICH SIGHTINGS COUNT. A visit is one stay in one place (`LootEvent.stay`) whose corpse was looted; stays that began
// within an hour of each other are ONE visit, whoever made them (two players in one group, a step out and back in).
//   KEPT     a place with MIN_VISITS visits. One visit is enough for the open world when the wiki lists the mob in that very
//            zone and it is no raid target: two sources then say the same.
//            A lone visit also stays beside a kept raid or crawl when the open world is not kept: left out, the mob would
//            read as dropping ONLY there, against our own logs (a drolvarg sentry: raids, and one Karnor's crawl).
//            Not for a raid target, whose raid the roster states.
//   DROPPED  every other single visit (one odd sighting never labels a mob), and any name that is no mob of the wiki's
//            catalog nor of the raid roster: a looted player's corpse is a name too, and no player's name may ship.
// The player's own loot of the mob always wins: the seed is read only for a mob they have not looted (`seenOrSeed`).
//
// Pure, relative imports; tests/sightingsSeed.test.mts.

import { isAcquisition } from './lootDisposition'
import { lootRowPlace } from './lootPlace'
import type { SeenPlaces } from './mobPlace'
import { mobKey } from './planner/itemSupply'
import { isRewardChest } from './rewardChest'
import seedJson from './sightingsSeed.json'
import type { LootEvent } from './types'
import { zoneBaseName, zoneKey, zoneSpellingsFor } from './zones'

/** A private instance with no crawl completion places nothing (shared/mobPlace.ts), so it is no place here. */
export type SeedPlace = 'open' | 'crawl' | 'raid'
export const SEED_PLACES: readonly SeedPlace[] = ['open', 'crawl', 'raid']

/** The mobs looted in each place, as the log spells them, A to Z. */
export type SightingsSeed = Record<SeedPlace, string[]>

/** One mob looted in one stay: what the script keeps of a log (outside the repo). */
export interface Sighting {
  mob: string
  place: SeedPlace
  /** the zone line's time the stay began at */
  stay: number
  zone: string
}

/** How many separate visits place a mob. */
export const MIN_VISITS = 2

/** Stays that began within this of the visit's first are the same visit. */
export const VISIT_MS = 60 * 60_000

/** The stays of one log that looted each mob, one row per mob, place and stay. A Reward Chest is no mob. */
export function sightingsOf(rows: readonly LootEvent[], crawls: ReadonlySet<number>): Sighting[] {
  const out = new Map<string, Sighting>()
  for (const e of rows) {
    const mob = e.source?.trim() ?? ''
    const place = lootRowPlace(e, crawls)
    if (mob === '' || isRewardChest(mob) || !isAcquisition(e) || place === undefined || place === 'instance' || e.stay === undefined) continue
    const key = `${mobKey(mob)}|${place}|${String(e.stay)}`
    if (!out.has(key)) out.set(key, { mob, place, stay: e.stay, zone: zoneBaseName(e.zone ?? '') })
  }
  return [...out.values()]
}

/** What the wiki and the raid roster say of a name, for the two rules that need them. */
export interface KnownMob {
  /** every zone a page of that name lists */
  zones: readonly string[]
  raidTarget: boolean
}

/** One mob's visits by place, with the zones seen, for the script's report. */
export interface MobVisits {
  mob: string
  visits: Partial<Record<SeedPlace, number>>
  zones: Partial<Record<SeedPlace, string[]>>
}

/** How many visits the stays make: one that begins within VISIT_MS of a visit's first stay is the same visit. */
export function visitCount(stays: readonly number[]): number {
  let n = 0
  let from = -Infinity
  for (const ts of [...stays].sort((a, b) => a - b)) {
    if (ts - from < VISIT_MS) continue
    n += 1
    from = ts
  }
  return n
}

const zoneKeys = (zone: string): string[] => [zone, ...zoneSpellingsFor(zone)].map(zoneKey).filter((k) => k !== '')

/** Is the place kept (header)? */
function kept(place: SeedPlace, v: MobVisits, known: KnownMob): boolean {
  if ((v.visits[place] ?? 0) >= MIN_VISITS) return true
  if (place !== 'open' || v.visits.open === undefined || known.raidTarget) return false
  const wiki = new Set(known.zones.flatMap(zoneKeys))
  return (v.zones.open ?? []).some((z) => zoneKeys(z).some((k) => wiki.has(k)))
}

/** The places a mob is shipped with (header): the kept ones, and with no open world among them every place it was seen in, a raid target's excepted. */
function placesKept(v: MobVisits, known: KnownMob): SeedPlace[] {
  const seen = SEED_PLACES.filter((p) => v.visits[p] !== undefined)
  const strong = seen.filter((p) => kept(p, v, known))
  return strong.length === 0 || strong.includes('open') || known.raidTarget ? strong : seen
}

/** Every mob's visits, keyed by `mobKey` (itemSupply.ts's, as `mobPlaces` keys: a leading article folded), from any number of logs (overlaps allowed: one stay is one stay). */
export function visitsByMob(sightings: readonly Sighting[]): Map<string, MobVisits> {
  const stays = new Map<string, { mob: string; at: Map<SeedPlace, Sighting[]> }>()
  for (const s of sightings) {
    const key = mobKey(s.mob)
    const m = stays.get(key) ?? { mob: s.mob, at: new Map<SeedPlace, Sighting[]>() }
    stays.set(key, m)
    m.at.set(s.place, [...(m.at.get(s.place) ?? []), s])
  }
  const out = new Map<string, MobVisits>()
  for (const [key, { mob, at }] of stays) {
    const v: MobVisits = { mob, visits: {}, zones: {} }
    for (const [place, rows] of at) {
      v.visits[place] = visitCount(rows.map((r) => r.stay))
      v.zones[place] = [...new Set(rows.map((r) => r.zone))]
    }
    out.set(key, v)
  }
  return out
}

/** The seed, and what was left out of it: names nobody knows, and the places one lone visit did not carry. */
export function buildSightings(visits: ReadonlyMap<string, MobVisits>, knownOf: (key: string) => KnownMob | undefined): { seed: SightingsSeed; unknown: MobVisits[]; single: { mob: string; place: SeedPlace }[] } {
  const seed: SightingsSeed = { open: [], crawl: [], raid: [] }
  const unknown: MobVisits[] = []
  const single: { mob: string; place: SeedPlace }[] = []
  for (const [key, v] of visits) {
    const known = knownOf(key)
    if (known === undefined) {
      unknown.push(v)
      continue
    }
    const places = placesKept(v, known)
    for (const place of SEED_PLACES) {
      if (places.includes(place)) seed[place].push(v.mob)
      else if (v.visits[place] !== undefined) single.push({ mob: v.mob, place })
    }
  }
  for (const place of SEED_PLACES) seed[place].sort((a, b) => (mobKey(a) < mobKey(b) ? -1 : 1))
  return { seed, unknown, single }
}

/** The seed as `mobPlaces` reads the player's own loot, keyed by `mobKey`, marked as other players'. */
export function seedPlaces(seed: SightingsSeed): ReadonlyMap<string, SeenPlaces> {
  const out = new Map<string, SeenPlaces>()
  for (const place of SEED_PLACES) {
    for (const mob of seed[place]) {
      const key = mobKey(mob)
      const at = out.get(key) ?? { places: new Set(), tiers: [], others: true }
      at.places.add(place)
      out.set(key, at)
    }
  }
  return out
}

const SEED = seedPlaces(seedJson)

/** Where this mob was looted: by the player when they have (`own`), else by the players whose logs made the seed. */
export function seenOrSeed(mob: string, own: SeenPlaces | undefined): SeenPlaces | undefined {
  return own ?? SEED.get(mobKey(mob))
}
