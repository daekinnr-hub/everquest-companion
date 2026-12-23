// PET GROUPS — the damage meter's third pet layout, "With its owner" (Malkil, 2026-10-20/21;
// docs/community/plans/DONE/2026-10-20-meter-pet-split.md). Each pet whose master is known shares a row
// with that master: the master on the first line, the pet beneath, both over one shared bar at the
// pair's length. Everything else stays a row of one.
//
// A LEVEL-1 PRESENTATION over the separate source list (`petRows.meterPanel` with combine off). It
// regroups rows the engine already attributed and re-ranks the groups by DPS (shared/meterRank.ts);
// it never moves a point of
// damage between sources, so every number a row shows is the number that source already had.
//
// IN SHARED, NOT THE RENDERER, because pairing and ranking is list derivation over domain rows, which
// the renderer may not do (config/eslint/eslint.domainMunging.mjs). The renderer maps the finished
// rows to pixels.

import type { SourceView } from './combat'
import { byRate, rankByRate, rateWidth, topRate } from './meterRank'
import { activeSum } from './meterDpsMode'

/** The canonical roster key behind a `member:<key>` source id, or null for any other row. Both the
 *  `'member'` and the `'other'` kind carry this id shape (JOS-430) — one person, one row, whether
 *  or not the roster has learned their name yet. */
export function memberKeyOf(id: string): string | null {
  return id.startsWith('member:') ? id.slice('member:'.length) : null
}

/**
 * The CHARMER's canonical key behind an ally-pet row id (JOS-250). The id is
 * `allypet:<charmerKey>:<petKey>` — the charmer sits in the middle because the pet's own key may
 * itself contain a colon-free but space-bearing mob name, and because the ROW is about the person.
 */
export function charmerKeyOf(id: string): string | null {
  if (!id.startsWith('allypet:')) return null
  const rest = id.slice('allypet:'.length)
  const cut = rest.indexOf(':')
  return cut <= 0 ? null : rest.slice(0, cut)
}

/** The row id of "<you>'s Pets", your pets taken together (shared/combatPetPacks.ts). */
export const OWN_PETS_ID = 'pets:you'
const ALLY_PETS = 'allypets:'

/** The row id of a group mate's pets taken together, keyed by the charmer like an ally-pet row. */
export function allyPetsId(charmerKey: string): string {
  return `${ALLY_PETS}${charmerKey}`
}

/** Whether a row id is one owner's pets taken together, rather than one source. */
export function isPetPackId(id: string): boolean {
  return id === OWN_PETS_ID || id.startsWith(ALLY_PETS)
}

/** The charmer behind an ally-pet row or a group mate's pets taken together. */
function ownerKeyOf(id: string): string | null {
  if (!id.startsWith(ALLY_PETS)) return charmerKeyOf(id)
  return id.length > ALLY_PETS.length ? id.slice(ALLY_PETS.length) : null
}

/** One line of a group row: a source, the name it shows there, and its own bar width. */
export interface PetGroupLine {
  source: SourceView
  /** the source's name, or a paired ally pet's own name without the `Pet (…) - Owner` wrapper. */
  label: string
  /** this source's rate against the top ROW's rate, as a bar width (0..100). */
  pct: number
}

/** One level-1 row: the master (or a lone source) first, its pets beneath, ranked by DPS. */
export interface PetGroupRow {
  /** the first line's source id. */
  id: string
  lines: PetGroupLine[]
  /** every line's damage; it breaks a tie in `dps`. */
  total: number
  /** every line's rate summed (each over its own attacking time); the row ranks on this. */
  dps: number
  /** the lines' own-clock rates summed, set only in the meter's Both mode (shared/meterDpsMode.ts). */
  activeDps?: number
  /** the shared bar's width: this row's rate against the top row's (0..100). */
  pct: number
}

/** The source id a pet's damage belongs with: your pet to your row, an ally pet to its charmer's. */
function masterIdOf(s: SourceView, sources: readonly SourceView[], selfId: string | null): string | null {
  if (s.kind === 'pet') return selfId
  if (s.kind !== 'allyPet') return null
  const key = ownerKeyOf(s.id)
  if (key === null) return null
  const master = sources.find((m) => (m.kind === 'member' || m.kind === 'other') && memberKeyOf(m.id) === key)
  return master?.id ?? null
}

/**
 * EACH PET UNDER THE ROW IT BELONGS WITH, keyed by that row's id, the pets in list order: your pets
 * (and "<you>'s Pets", the pack) under your row, a group mate's or another player's under theirs,
 * matched by the charmer key in the pet's id. Only a pet whose master HAS a row in this list is
 * listed: an unbound pet, or one whose master dealt nothing or was scoped out, is in no entry and
 * keeps a row of its own wherever this is read ("With its owner", "Inside its owner's bar").
 */
export function petsByMaster(sources: readonly SourceView[]): Map<string, SourceView[]> {
  const selfId = sources.find((s) => s.kind === 'you')?.id ?? null
  const out = new Map<string, SourceView[]>()
  for (const s of sources) {
    const master = masterIdOf(s, sources, selfId)
    if (master !== null) out.set(master, [...(out.get(master) ?? []), s])
  }
  return out
}

/** The master row id a pet sits under in `petsByMaster`'s answer, or null when it sits under none. */
export function masterOfPet(owned: ReadonlyMap<string, readonly SourceView[]>, petId: string): string | null {
  for (const [master, pets] of owned) if (pets.some((p) => p.id === petId)) return master
  return null
}

/** Landed detrimental spell/dot hits: the resist rate's denominator less the resists
 *  (`main/combat/sourceViews.ts`: melee, slay and ds hits cannot be resisted). */
function spellHits(s: SourceView): number {
  return s.categories.reduce((n, c) => n + (c.category === 'spell' || c.category === 'dot' ? c.hits : 0), 0)
}

function sumOf(rows: readonly SourceView[], pick: (s: SourceView) => number): number {
  return rows.reduce((n, s) => n + pick(s), 0)
}

/** The figures a row carries that several rows can be added into. */
export type SummedFigures = Pick<
  SourceView,
  'total' | 'dps' | 'activeDps' | 'hits' | 'crits' | 'critPct' | 'ambiguousHits' | 'ambiguousTotal' | 'misses' | 'hitPct' | 'missBreakdown' | 'resists' | 'resistPct'
>

/**
 * SEVERAL ROWS' FIGURES AS ONE: an owner's bar with the pets inside it, and one owner's pets taken
 * together (combatPetPacks.ts). Every counter is SUMMED FROM IDENTITIES (law 5: a pet's hits are
 * hits, its crits are crits) and the three percentages are re-derived from those sums by the
 * engine's own formulas, never blended from the rows' percentages. The name-ambiguity travels with
 * the damage: folding a pet must not fold away the badge that says some hits may be a hostile twin's.
 *
 * `dps` is the rows' rates added, which under the meter's DPS mode is the rule the meter uses for
 * any row (shared/meterDpsMode.ts): in Fight every row is over the one fight clock, so the sum is the
 * combined damage over that clock; in Active it is a sum of own-clock rates, as "You + pet" always
 * was; Both adds the own-clock figures as `activeDps` beside it.
 */
export function summedFigures(rows: readonly SourceView[]): SummedFigures {
  const hits = sumOf(rows, (s) => s.hits)
  const misses = sumOf(rows, (s) => s.misses)
  const crits = sumOf(rows, (s) => s.crits)
  const resists = sumOf(rows, (s) => s.resists)
  const swings = hits + misses
  const casts = sumOf(rows, spellHits) + resists
  return {
    total: sumOf(rows, (s) => s.total),
    dps: sumOf(rows, (s) => s.dps),
    ...activeSum(rows),
    hits,
    crits,
    critPct: hits ? (crits / hits) * 100 : 0,
    ambiguousHits: sumOf(rows, (s) => s.ambiguousHits),
    ambiguousTotal: sumOf(rows, (s) => s.ambiguousTotal),
    misses,
    hitPct: swings ? (hits / swings) * 100 : 100,
    missBreakdown: {
      miss: sumOf(rows, (s) => s.missBreakdown.miss),
      dodge: sumOf(rows, (s) => s.missBreakdown.dodge),
      parry: sumOf(rows, (s) => s.missBreakdown.parry),
      riposte: sumOf(rows, (s) => s.missBreakdown.riposte),
      block: sumOf(rows, (s) => s.missBreakdown.block),
      absorb: sumOf(rows, (s) => s.missBreakdown.absorb),
      invulnerable: sumOf(rows, (s) => s.missBreakdown.invulnerable ?? 0)
    },
    resists,
    resistPct: casts ? (resists / casts) * 100 : 0
  }
}

/**
 * EVERY PLAYER'S PETS INSIDE THAT PLAYER'S BAR, one line per player (owner, 2026-12-14: "roll all
 * pets owned by a player up into 1"; requirements/meter-pet-split.md). The "Inside its owner's bar"
 * layout's level 1, which until then folded only YOUR pets.
 *
 * The master keeps its own id, name, kind, skills and categories (its drill lists its own lanes with
 * the pets as line items, petRows.meterPanel); only the figures are the master's and its pets'
 * summed (`summedFigures`). A pet with no master row in the list (`petsByMaster`) keeps its own row.
 * Nothing folded hands back the input BY REFERENCE; otherwise the list is re-ranked and its bar
 * widths re-based on the top row's rate (shared/meterRank.ts).
 */
export function foldPetsIntoMasters(sources: SourceView[]): SourceView[] {
  const owned = petsByMaster(sources)
  if (owned.size === 0) return sources
  const folded = new Set([...owned.values()].flat().map((p) => p.id))
  const kept = sources
    .filter((s) => !folded.has(s.id))
    .map((s) => {
      const pets = owned.get(s.id)
      return pets ? { ...s, ...summedFigures([s, ...pets]) } : s
    })
  return rankByRate(kept)
}

/**
 * A paired ally pet's own name. The engine names the row `Pet (<pet>) - <Charmer>`
 * (`routing.rs ally_pet_source`); beside its master that wrapper repeats what the row already says
 * (Malkil: "we already know it's a pet when it's on the same line as a player"). Only that exact
 * shape is unwrapped; anything else keeps its full name.
 */
export function pairedPetLabel(pet: SourceView, master: SourceView): string {
  if (pet.kind !== 'allyPet') return pet.name
  const head = 'Pet ('
  const tail = `) - ${master.name}`
  const tag = / \((?:guessed|pet spell|manual)\)$/.exec(pet.name)?.[0] ?? ''
  const n = pet.name.slice(0, pet.name.length - tag.length)
  const fits = n.startsWith(head) && n.length > head.length + tail.length
  return fits && n.slice(n.length - tail.length).toLowerCase() === tail.toLowerCase()
    ? n.slice(head.length, n.length - tail.length) + tag
    : pet.name
}

/**
 * Several rows' rates taken together: a drilled subject and the pets nested into it. Each row's
 * `dps` is over its own attacking time, so this is a sum of rates, as a combined bar's is.
 */
export function combinedRate(sources: readonly SourceView[]): number {
  return sources.reduce((n, s) => n + s.dps, 0)
}

function idleOwner(pet: SourceView): { id: string; name: string } | null {
  if (pet.kind === 'pet') return { id: 'you', name: 'You' }
  if (pet.kind !== 'allyPet') return null
  const key = ownerKeyOf(pet.id)
  const name = /\) - ([a-z]+)(?: \(.+\))?$/i.exec(pet.name)?.[1] ?? /^([a-z]+)'s Pets$/i.exec(pet.name)?.[1]
  if (!name) return null
  return name.toLowerCase() === key ? { id: 'member:' + key, name } : null
}

/** For the grouped display only. A pet can fight while its owner deals no damage.
 * Add one zero line for that owner without changing the sources used for totals or drills. */
export function includeIdleOwners(sources: SourceView[]): SourceView[] {
  const seen = new Set(sources.map((row) => row.id))
  const extra: SourceView[] = []
  for (const pet of sources) {
    const owner = idleOwner(pet)
    if (!owner || seen.has(owner.id)) continue
    seen.add(owner.id)
    extra.push({ ...owner, kind: owner.id === 'you' ? 'you' : 'other', pct: 0, ...summedFigures([]),
      ...(pet.activeDps === undefined ? {} : { activeDps: 0 }), skills: [], categories: [] })
  }
  return extra.length ? [...sources, ...extra] : sources
}

/** One printed line of the grouped list: a source (a row's first line has the rank), or a pair's total. */
export type PetGroupPrintLine =
  | { kind: 'source'; source: SourceView; rank: number | null }
  | { kind: 'pair'; total: number; dps: number; activeDps?: number }

/**
 * The grouped rows in reading order, for a surface that prints lines instead of drawing bars (the
 * Combat tab's paste): each master with its rank, its pets beneath, then the pair's own figures.
 */
export function petGroupPrintLines(groups: readonly PetGroupRow[]): PetGroupPrintLine[] {
  return groups.flatMap((g, i) => {
    const lines: PetGroupPrintLine[] = g.lines.map((l, at) => ({ kind: 'source', source: l.source, rank: at === 0 ? i + 1 : null }))
    return g.lines.length > 1 ? [...lines, { kind: 'pair', total: g.total, dps: g.dps, ...activeSum([g]) }] : lines
  })
}

/**
 * The grouped level-1 list. A pet joins its master only when the master has a row in this list: an
 * unbound pet, or one whose master dealt nothing (or was scoped out), stays a row of its own with
 * its full name. Rows rank by their combined DPS, the combined total breaking a tie, and a row's pets
 * rank the same way (owner, 2026-12-08: "it should not be total damage, it should be by DPS"); every
 * bar width is a rate against the top row's, so the longest bar is the first row.
 */
export function petGroupRows(sources: SourceView[]): PetGroupRow[] {
  const petsOf = petsByMaster(sources)
  const paired = new Set([...petsOf.values()].flat().map((p) => p.id))
  const rows = sources
    .filter((s) => !paired.has(s.id))
    .map((lead) => {
      const pets = [...(petsOf.get(lead.id) ?? [])].sort(byRate)
      const all = [lead, ...pets]
      return {
        lead,
        pets,
        total: all.reduce((n, s) => n + s.total, 0),
        dps: all.reduce((n, s) => n + s.dps, 0),
        ...activeSum(all)
      }
    })
    .sort(byRate)
  const top = topRate(rows)
  const width = (dps: number): number => rateWidth(dps, top)
  return rows.map((r) => ({
    id: r.lead.id,
    lines: [
      { source: r.lead, label: r.lead.name, pct: width(r.lead.dps) },
      ...r.pets.map((p) => ({ source: p, label: pairedPetLabel(p, r.lead), pct: width(p.dps) }))
    ],
    total: r.total,
    dps: r.dps,
    ...activeSum([r]),
    pct: width(r.dps)
  }))
}
