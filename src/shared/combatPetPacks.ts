// PETS TOGETHER — "<Owner>'s Pets" (owner, 2026-12-02, for Rulers of Kunark's several pets per
// player: "group a player's pets together in a single bar on the meter as "<player's name>'s Pets"
// (for example, Malkil's Pets)"; requirements/meter-pet-split.md). A switch beside the three pet
// layouts, off by default.
//
// WHAT IT DOES: every pet the list ties to one owner becomes ONE source row, named for the owner,
// whose figures are the pets' summed. The pets themselves are not lost: the row drills into a list
// of them (petRows.meterPanel), and each of those drills into its own abilities.
//
// WHICH PETS: the ones whose owner the row id already states. A `pet` row is yours; an `allyPet`
// row (`allypet:<charmer>:<pet>`) is the charmer's. Nothing else is touched: a pet with no known
// owner (`Pet (X) - owner unknown`, a `member:`/`other` row) stays exactly as it is.
//
// ONE PET STAYS ITSELF: an owner with a single pet in the list keeps the pet's own row and name.
// The group name would add nothing, and until Kunark every owner has one pet, so the switch changes
// nothing for anyone before Dec 8.
//
// A PRESENTATION over rows the engine already attributed, like combatPetGroups.ts beside it. In
// shared for the same reason: summing domain rows in the renderer trips eqc/no-domain-munging.

import type { SourceView } from './combat'
import { OWN_PETS_ID, allyPetsId, charmerKeyOf, memberKeyOf, summedFigures } from './combatPetGroups'
import { byRate, rankByRate } from './meterRank'

/** The switch's state as the row builder takes it: on, and whose name your own pets go under. */
export interface PetPackOpts {
  /** your character's name, or null while it is not known yet. */
  selfName: string | null
}

/** One owner's pets taken together. */
export interface PetPack {
  /** the "<Owner>'s Pets" row, its figures the members' summed. */
  source: SourceView
  /** the pets inside it, ranked by damage. */
  members: SourceView[]
}

export interface PackedSources {
  /** the list with each pack in place of its members, re-ranked; the input by reference when
   *  nothing was packed. */
  sources: SourceView[]
  packs: PetPack[]
}

/**
 * "Malkil's Pets". A name ending in s still takes 's (owner, 2026-12-02: keep it simple and
 * consistent). Your own pets before your character's name is known read "Your Pets".
 */
export function petsLabel(owner: string | null | undefined): string {
  const name = (owner ?? '').trim()
  return name ? `${name}'s Pets` : 'Your Pets'
}

/** The owner in an ally pet's row name, `Pet (Jeber) - Malkil` or `... - Malkil (guessed)`. */
function ownerInLabel(label: string): string | null {
  const cut = label.lastIndexOf(') - ')
  if (!label.startsWith('Pet (') || cut < 0) return null
  const owner = label.slice(cut + ') - '.length).replace(/ \((?:guessed|pet spell|manual)\)$/, '').trim()
  return owner || null
}

interface Owner {
  id: string
  label: string
}

/** Whose pet a row is, as the row's id states it, or null for anything that is not a known pet. */
function ownerOf(s: SourceView, sources: SourceView[], selfName: string | null): Owner | null {
  if (s.kind === 'pet') return { id: OWN_PETS_ID, label: petsLabel(selfName) }
  if (s.kind !== 'allyPet') return null
  const key = charmerKeyOf(s.id)
  if (key === null) return null
  const master = sources.find((m) => (m.kind === 'member' || m.kind === 'other') && memberKeyOf(m.id) === key)
  const name = master?.name ?? ownerInLabel(s.name)
  return name ? { id: allyPetsId(key), label: petsLabel(name) } : null
}

/**
 * The pack's row: the members' figures summed, the three percentages re-derived from those sums
 * (`combatPetGroups.summedFigures`, the same arithmetic as an owner's bar with the pets inside it).
 * It has no skills of its own: what it holds is pets, and its drill lists them.
 */
function packSource(owner: Owner, kind: SourceView['kind'], members: SourceView[]): SourceView {
  return { id: owner.id, name: owner.label, kind, pct: 0, ...summedFigures(members), skills: [], categories: [] }
}

/** The pack a row id names, if that row is one. */
export function packById(packed: PackedSources, id: string): PetPack | undefined {
  return packed.packs.find((p) => p.source.id === id)
}

/** The pack a pet sits inside, if it sits inside one. */
export function packHolding(packed: PackedSources, id: string): PetPack | undefined {
  return packed.packs.find((p) => p.members.some((m) => m.id === id))
}

/**
 * The list with each owner's pets taken together. `opts` null (the switch off), or no owner with
 * two pets in the list, hands back the input by reference with no packs, so the switch off builds
 * exactly the rows it built before. A pack ranks by its summed DPS like any row, and its pets by
 * their own (shared/meterRank.ts); every bar width is re-based on the top row's rate, as
 * `combatPetGroups.foldPetsIntoMasters` does after its fold.
 */
export function packPets(sources: SourceView[], opts: PetPackOpts | null): PackedSources {
  if (!opts) return { sources, packs: [] }
  const byOwner = new Map<string, { owner: Owner; members: SourceView[] }>()
  for (const s of sources) {
    const owner = ownerOf(s, sources, opts.selfName)
    if (owner === null) continue
    const group = byOwner.get(owner.id) ?? { owner, members: [] }
    group.members.push(s)
    byOwner.set(owner.id, group)
  }
  const groups = [...byOwner.values()].filter((g) => g.members.length > 1)
  if (groups.length === 0) return { sources, packs: [] }
  const packed = new Set(groups.flatMap((g) => g.members.map((m) => m.id)))
  const made = groups.map((g) => {
    const members = [...g.members].sort(byRate)
    return { source: packSource(g.owner, members[0].kind, members), members }
  })
  const rebased = rankByRate([...sources.filter((s) => !packed.has(s.id)), ...made.map((p) => p.source)])
  const byId = new Map(rebased.map((s) => [s.id, s]))
  return { sources: rebased, packs: made.map((p) => ({ source: byId.get(p.source.id) ?? p.source, members: p.members })) }
}
