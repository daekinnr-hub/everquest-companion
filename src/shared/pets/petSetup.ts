// pets/petSetup.ts: the Pets tab's inputs put together: your loadout's classes, the pets you run
// (1 now, up to 3 from Kunark), each pet's tier, rank and level, and the one scoring context the
// shared pet inventory is judged with (from Kunark one inventory is copied to every pet, so gear
// has to suit all of them).

import type { ClassAbbr, ComboSnap } from '../classCombo'
import type { PetGearRead, PetSpellCast } from '../characterTypes'
import { MAX_PETS, PET_CLEAVE_PER_SWING, PET_FAMILIES, newestPetCasts, ownTierNeeds, petBackstab, petBaseHit, petCleave, petDualWield, petFamily, petLevelOf, petRankOf, petTierAt, type PetFamily, type PetFamilyId, type PetTier } from './petFacts'
import { effectiveSpellLevel } from '../spellRankLevel'
import type { PetScoreContext } from './petScore'
import type { PetWearRule } from './petPlan'

/** When the loadout those classes come from began (the class detection's current interval), or null. */
export function loadoutSince(combo: ComboSnap | null | undefined): number | null {
  return combo?.current?.startTs ?? null
}

/**
 * The pets a loadout summons by default: one per pet class. The magician's is the element of your
 * newest magician summon in the log (`casts`, engine `pet_summons.rs`: Malkil runs air pets); with
 * none seen, earth from 46 and water below (the guide: water to 45, earth after).
 */
export function defaultPetTypes(classes: readonly ClassAbbr[], level: number | null, casts: readonly PetSpellCast[] = []): PetFamilyId[] {
  const out: PetFamilyId[] = []
  const seen = [...newestPetCasts(casts, classes).values()].sort((a, b) => b.ts - a.ts)
  const mage = seen.find((c) => c.family.who === 'MAG')?.family.id
  for (const c of classes) {
    const id: PetFamilyId | null =
      c === 'MAG' ? (mage ?? ((level ?? 0) >= 46 ? 'magEarth' : 'magWater')) : (PET_FAMILIES.find((f) => f.who === c && !f.id.startsWith('mag'))?.id ?? null)
    if (id !== null && !out.includes(id)) out.push(id)
  }
  return out.slice(0, MAX_PETS)
}

/** A stored pick list read back: known ids only, no repeats, at most `MAX_PETS`. */
export function sanitizePetTypes(raw: unknown): PetFamilyId[] | null {
  if (!Array.isArray(raw)) return null
  const out: PetFamilyId[] = []
  for (const v of raw) {
    const f = typeof v === 'string' ? petFamily(v) : undefined
    if (f !== undefined && !out.includes(f.id)) out.push(f.id)
  }
  return out.length ? out.slice(0, MAX_PETS) : null
}

/** Toggle one pet type in a pick list, keeping at least one and at most `MAX_PETS` (the oldest pick drops). */
export function togglePetType(list: readonly PetFamilyId[], id: PetFamilyId): PetFamilyId[] {
  if (list.includes(id)) return list.length > 1 ? list.filter((x) => x !== id) : [...list]
  return [...list, id].slice(-MAX_PETS)
}

/** One pet you run: its family, its tier (your newest summon of it, else the one your level casts), its rank, its level. */
export interface PetRun {
  family: PetFamily
  tier: PetTier
  rank: number
  /** true when the log has seen the spell cast at a rank, or your summon of it (its rank is then known, none included) */
  rankSeen: boolean
  level: number
  /** the LOG time of your newest summon of this pet, when the tier and rank come from it */
  castAt?: number
}

export interface PetSetup {
  pets: PetRun[]
  ctx: PetScoreContext
  rule: PetWearRule
  /** the lowest pet level: a proc must fire on every pet */
  petLevel: number | null
}

/** What the log saw of your pet spells: the observed rank number of a spell line (or undefined), and your pet summon casts. */
export interface PetSpellsSeen {
  rankOf: (spell: string) => number | undefined
  casts?: readonly PetSpellCast[]
  /** read off-hand swings from the logs' measures where they have one (petFacts `MEASURED_DUAL_WIELD`), else the guide's */
  measuredDw?: boolean
}

/**
 * Put the picks together. `seen.rankOf` answers the observed rank number of a spell line, or
 * undefined (a bare function is read as `rankOf`). `seen.casts` are your pet summon casts (engine `pet_summons.rs`): a picked pet you have summoned takes
 * the tier and rank of your newest summon of it, because the log's level is the loadout's LOWEST
 * class and says nothing of the pet class's (a shaman at 50 with another class at 23 read as a level
 * 23 Companion Spirit, not Frenzied Spirit X). Its level is the spell's pet level plus its rank, up
 * to your current level (`level`, the newest ding or /who; owner, 2026-12-06, petFacts `petLevelOf`).
 * A summon's cap is never below the level its spell is cast at: the class that cast it is at least
 * that high, whatever lower class the log states. Cleave is the pet kind's measured rate, and the off
 * hand the guide's Dual Wield % unless `seen.measuredDw` asks for the logs' measure.
 */
export function petSetup(ids: readonly PetFamilyId[], mine: readonly ClassAbbr[], level: number | null, seen: PetSpellsSeen | PetSpellsSeen['rankOf']): PetSetup {
  const { rankOf, casts = [], measuredDw = false } = typeof seen === 'function' ? { rankOf: seen } : seen
  const pets: PetRun[] = []
  const summoned = newestPetCasts(casts, mine)
  for (const id of ids) {
    const family = petFamily(id)
    if (family === undefined) continue
    const cast = summoned.get(family.id)
    if (cast !== undefined) {
      const rank = petRankOf(cast.rank)
      // The caster is at least the level the spell needs: its stated level, lowered by the cast's own
      // rank from Rulers of Kunark (`spellRankLevel.ts`).
      const cap = level === null ? null : Math.max(level, effectiveSpellLevel(cast.tier.at, cast.rank))
      pets.push({ family, tier: cast.tier, rank, rankSeen: true, level: petLevelOf(cast.tier, rank, cap), castAt: cast.ts })
      continue
    }
    const tier = petTierAt(family, level, ownTierNeeds(rankOf))
    const seen = rankOf(tier.spell)
    const rank = petRankOf(seen)
    pets.push({ family, tier, rank, rankSeen: seen !== undefined, level: petLevelOf(tier, rank, level) })
  }
  const n = Math.max(1, pets.length)
  // The fist and the off hand average over the pets whose damage a source states: the epic pet's is
  // unknown, so it neither drags the fist to 0 nor counts; with no such pet the weapon is judged alone.
  const hits = pets.flatMap((p) => {
    const hit = petBaseHit(p.tier, p.rank)
    return hit === null ? [] : [{ p, hit }]
  })
  const known = Math.max(1, hits.length)
  const ctx: PetScoreContext = {
    baseHit: hits.reduce((a, h) => a + h.hit, 0) / known,
    dw: hits.reduce((a, h) => a + petDualWield(h.p.family, h.p.tier, h.p.level, { rank: h.p.rank, measured: measuredDw }), 0) / known,
    cleave: pets.length ? pets.reduce((a, p) => a + petCleave(p.level, p.family), 0) / n : PET_CLEAVE_PER_SWING
  }
  // Backstab: only the picked pets with Rogue in their classes (the water pet, the epic pet); its rate
  // shared over every picked pet like cleave, its fist the backstabbers' own (a weapon's Backstab counts
  // only above it). A backstabber whose fist is unknown adds no fist; with none known, no backstab is
  // judged, since a weapon's gain over an unknown fist cannot be told.
  const stabbers = pets.filter((p) => petBackstab(p.family) > 0)
  const fists = hits.filter((h) => petBackstab(h.p.family) > 0)
  if (fists.length) {
    ctx.backstab = {
      perSwing: stabbers.reduce((a, p) => a + petBackstab(p.family), 0) / n,
      fist: fists.reduce((a, h) => a + h.hit, 0) / fists.length
    }
  }
  const petLevel = pets.length ? Math.min(...pets.map((p) => p.level)) : null
  // No pet picked yet: every summoned pet is a Warrior (the guide), so WAR gear still lists.
  const pairs = pets.length ? pets.map((p) => p.family.pair) : [['WAR'] as const]
  return { pets, ctx, rule: { pairs, mine }, petLevel }
}

/** A `/pet inventory check` older than this wears a warning chip (owner, 2026-12-05: "last checked 1 week ago"). */
export const PET_CHECK_STALE_MS = 7 * 24 * 3600 * 1000

/** Is the check over a week old? False when there is none (that state has its own words). */
export function petCheckStale(gear: PetGearRead | null, now: number): boolean {
  return gear !== null && now - gear.ts > PET_CHECK_STALE_MS
}

/**
 * The newer of the stored check and the log's: the log can lose an old check to an archive. The same
 * check in both answers the stored one, which keeps its identity while the character module's every
 * zone or /loc hands over a fresh copy of the same check (the Pets tab would climb its plan again).
 */
export function newerPetGear(stored: PetGearRead | null, live: PetGearRead | null | undefined): PetGearRead | null {
  if (live == null) return stored
  if (stored === null || live.ts > stored.ts) return live
  return stored
}

/** Where one character's check is kept (renderer localStorage): `eq.pets.gear.<server>.<name>`, the name the primary's (characterAliases `aliasKeys`). */
export const petGearKey = (server: string, name: string): string => `eq.pets.gear.${server}.${name}`

/** A stored check read back, or null when it is not one. */
export function sanitizePetGear(raw: unknown): PetGearRead | null {
  if (raw === null || typeof raw !== 'object') return null
  const o = raw as { ts?: unknown; items?: unknown }
  if (typeof o.ts !== 'number' || !Array.isArray(o.items)) return null
  const items: PetGearRead['items'] = []
  for (const it of o.items as unknown[]) {
    const r = it as { slot?: unknown; name?: unknown }
    if (typeof r.slot === 'string' && typeof r.name === 'string') items.push({ slot: r.slot, name: r.name })
  }
  return { ts: o.ts, items }
}
