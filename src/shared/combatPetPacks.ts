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
import { OWN_PETS_ID, allyPetsId, charmerKeyOf, memberKeyOf } from './combatPetGroups'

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
  const owner = label.slice(cut + ') - '.length).replace(/ \(guessed\)$/, '').trim()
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

function sum(sources: readonly SourceView[], pick: (s: SourceView) => number): number {
  return sources.reduce((n, s) => n + pick(s), 0)
}

/** Landed detrimental spell/dot hits: the resist rate's denominator less the resists (petRows'). */
function spellHits(s: SourceView): number {
  return s.categories.reduce((n, c) => n + (c.category === 'spell' || c.category === 'dot' ? c.hits : 0), 0)
}

/**
 * The pack's row: every counter summed from the members, the three percentages re-derived from
 * those sums (the same arithmetic as your bar with the pet inside it, petRows.combinedSelf). It has
 * no skills of its own: what it holds is pets, and its drill lists them.
 */
function packSource(owner: Owner, kind: SourceView['kind'], members: SourceView[]): SourceView {
  const hits = sum(members, (s) => s.hits)
  const misses = sum(members, (s) => s.misses)
  const crits = sum(members, (s) => s.crits)
  const resists = sum(members, (s) => s.resists)
  const swings = hits + misses
  const casts = sum(members, spellHits) + resists
  return {
    id: owner.id,
    name: owner.label,
    kind,
    total: sum(members, (s) => s.total),
    dps: sum(members, (s) => s.dps),
    pct: 0,
    hits,
    crits,
    critPct: hits ? (crits / hits) * 100 : 0,
    ambiguousHits: sum(members, (s) => s.ambiguousHits),
    ambiguousTotal: sum(members, (s) => s.ambiguousTotal),
    misses,
    hitPct: swings ? (hits / swings) * 100 : 100,
    missBreakdown: {
      miss: sum(members, (s) => s.missBreakdown.miss),
      dodge: sum(members, (s) => s.missBreakdown.dodge),
      parry: sum(members, (s) => s.missBreakdown.parry),
      riposte: sum(members, (s) => s.missBreakdown.riposte),
      block: sum(members, (s) => s.missBreakdown.block),
      absorb: sum(members, (s) => s.missBreakdown.absorb),
      invulnerable: sum(members, (s) => s.missBreakdown.invulnerable ?? 0)
    },
    resists,
    resistPct: casts ? (resists / casts) * 100 : 0,
    skills: [],
    categories: []
  }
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
 * exactly the rows it built before. A pack ranks by its summed total; every bar width is re-based
 * on the top row, as `petRows.meterSources` does after its fold.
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
    const members = [...g.members].sort((a, b) => b.total - a.total)
    return { source: packSource(g.owner, members[0].kind, members), members }
  })
  const kept = [...sources.filter((s) => !packed.has(s.id)), ...made.map((p) => p.source)].sort((a, b) => b.total - a.total)
  const max = Math.max(1, ...kept.map((s) => s.total))
  const rebased = kept.map((s) => ({ ...s, pct: (s.total / max) * 100 }))
  const byId = new Map(rebased.map((s) => [s.id, s]))
  return { sources: rebased, packs: made.map((p) => ({ source: byId.get(p.source.id) ?? p.source, members: p.members })) }
}
