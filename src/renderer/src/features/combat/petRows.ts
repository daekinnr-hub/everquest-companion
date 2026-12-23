// PET NESTING — a PRESENTATION regrouping of the snapshot's existing source rows. No JSX, no
// MUI, no engine involvement: the engine hands us YOU and each PET as separate, authoritative
// `SourceView`s and this module only decides how they are LAID OUT.
//
// IT IS *THE* METER, NOT ONE METER'S HELPER (owner ruling, 2026-08-04): "the overlay is using a
// different source of data — combat has a breakdown with pet appropriately merged and overlay
// does not — this should not be possible, they should be using the same underlying api and
// abstraction — if not, collapse." They were two folds giving two answers: the Combat tab built
// its rows here, while the floating overlay asked the ENGINE for a `combinePets` fold (a
// synthetic "You +pets" source with namespaced skill lanes and no pet line at all). That engine
// fold is now DELETED — not deprecated, deleted, along with its parameter — and `meterPanel`
// below is the single row builder every damage-meter surface calls: the Combat tab's panel, the
// floating overlay, the Overview card. A second builder has nowhere left to live.
//
// MUI-FREE AND JSX-FREE ON PURPOSE. The overlay is its own renderer entry (overlay.html) with no
// theme and no component library, so the shared abstraction has to be plain TS to be importable
// from both bundles. Keep it that way: colors, bar chrome and crumbs stay in each surface.
//
// WHY (owner direction, 2026-08-03): the game is mostly played solo, so "your damage" and "the
// pet's damage" are two rows of a two-row meter and the interesting list is one level down. The
// default view is therefore YOUR breakdown with the pet as ONE line item inside it, drillable to
// the pet's own skills. A preference ('Show your pet inside your damage') turns the nesting off
// and restores the separate sources.
//
// LEVEL 1 IS THE DEFAULT, EVERYWHERE (owner ruling, 2026-08-05 — JOS-35). Every damage meter and
// the Combat tab OPEN on the ranked source list: one bar per combatant. Auto-drilling was the
// solo-play shortcut of 2026-08-03/04 (`defaultDrill`, now deleted), and it stopped being right
// the moment the meters grew group members — a meter that opens inside YOUR breakdown hides the
// four other people in the fight behind a chevron nobody knew to press. A drill the user makes is
// still remembered per surface; the out-of-box level is 1.
//
// THE PREFERENCE IS THE PET'S LAYOUT, AND ONLY THAT. `combine` no longer decides a level; it
// decides where the pet's damage LIVES, at every level:
//   ON  ⇒ the pet is NOT a source row of its own. Its damage rides inside YOUR level-1 bar
//         (`meterSources` below folds it in), and it appears exactly once more: as one named,
//         drillable line item inside your breakdown. Nowhere else — a pet listed both as its own
//         bar and inside your row was the double-count the owner saw (JOS-35).
//   OFF  ⇒ the pet is its own level-1 bar and nothing is nested; your breakdown is yours alone.
// SINCE 2026-12-14 "YOUR" READS "ITS OWNER'S" (owner: "roll all pets owned by a player up into 1"):
// a group mate's pets ride inside the group mate's bar the same way, once the app knows whose they
// are (`combatPetGroups.petsByMaster`), and come back as line items in that player's breakdown.
//
// HONESTY (world-model law 4 — "pet" is presentation, never a data-model class; law 5 —
// aggregates lie, derive from identities):
//   - The pet row is labelled with the pet's REAL display name off its own source row. It is
//     never a coined label ("Pet"), and it is never folded into one of YOUR skill lanes: your
//     per-skill numbers stay exactly the engine's, and the pet's total sits BESIDE them as its
//     own row. Nothing here adds a point of pet damage to a row of yours.
//   - One line item that DRILLS is what the owner asked for, not a merged lane list. The engine's
//     retired `combinePets` fold did the latter, which is why it is gone rather than reused.
//   - `total` here is self + nested pets, which is exactly `SegmentView.outTotal` whenever the
//     only outgoing sources are you and your pets (they are, by construction — the aggregate
//     keys outgoing damage as 'you' or 'pet:<id>'). Every surface that shows a combined headline
//     reads `outTotal`, so the two can't drift.

import { flattenSkills, type SkillRow } from './dashboardData'
import { combinedRate, foldPetsIntoMasters, includeIdleOwners, masterOfPet, petGroupRows, petsByMaster, type PetGroupRow } from '../../../../shared/combatPetGroups'
import { packById, packHolding, packPets, type PackedSources, type PetPackOpts } from '../../../../shared/combatPetPacks'
import { byRate, rankByRate, rateWidth, topRate } from '../../../../shared/meterRank'
import { activeSum, withDpsMode, type DpsClock } from '../../../../shared/meterDpsMode'
import type { SourceView } from '@shared/combat'

/** The synthetic line item that stands for ONE pet inside your breakdown. */
export interface PetRow {
  /** `SourceView.id` of the pet — what a drill hands `setDrill({ kind: 'entity', … })`. */
  id: string
  /** the pet's real display name, straight off its source row. */
  name: string
  total: number
  dps: number
  /** the pet's own-clock rate beside `dps`, in the meter's Both mode only (shared/meterDpsMode.ts). */
  activeDps?: number
  hits: number
  crits: number
  misses: number
  resists: number
}

/**
 * One row of the combined "your damage" list: either a real skill lane of YOURS, or the
 * synthetic aggregate for one pet. `total`/`dps`/`pct` are lifted to the union so the two kinds
 * sort and size against each other without the caller having to know which it is holding. `dps`
 * is the rate the row prints: a lane's `laneDps`, a pet's own rate.
 */
export type OwnRow =
  | { kind: 'skill'; total: number; dps: number; pct: number; skill: SkillRow }
  | { kind: 'pet'; total: number; dps: number; activeDps?: number; pct: number; pet: PetRow }

/**
 * ONE LANE'S RATE — a level-2 row's own DPS, over the SEGMENT's active seconds (owner ruling,
 * 2026-08-05: "every lane shows its own DPS beside its total").
 *
 * The divisor is `SegmentView.activeSec`, which is exactly the denominator behind the segment's
 * shipped `activeDps` (`main/combat/segmentViews.ts` — `outTotal / Math.max(1, activeSec)`), so a
 * drill's lane rates and the fight's headline active rate are the same arithmetic. Wall-clock
 * duration would divide a lane by idle time it wasn't there for; active seconds is the meter
 * convention and the one this app already shipped.
 *
 * One number, stated plainly. There is no caveat prose beside it: the basis is the segment's, it
 * is the same for every lane in the list, and a per-row asterisk would say nothing a reader could
 * act on (AGENTS.md — the tooltip and caveat diet).
 */
export function laneDps(total: number, activeSec: number): number {
  return total / Math.max(1, activeSec)
}

/**
 * THE LEVEL-1 SOURCE LIST every damage meter ranks — the engine's rows, with the combine
 * preference applied: every pet whose owner has a row rides inside that owner's bar, yours and a
 * group mate's alike, so the list is one line per player (owner, 2026-12-14: "roll all pets owned
 * by a player up into 1"; until then only YOUR pets folded). The fold and its sums are
 * `combatPetGroups.foldPetsIntoMasters`: every counter summed from identities, the owner's own
 * skills, categories and rounds left the owner's (a drill lists them with the pets as line items).
 *
 * `combine` off (or nothing to fold) returns the SAME ARRAY BY REFERENCE, so an ungrouped,
 * petless session builds exactly the list it built before and no memo downstream churns — the
 * same invariant `meterScope.scopeSources` keeps.
 *
 * `pct` is re-based over the surviving rows because it is a BAR WIDTH: after the fold your row is
 * usually the longest, and leaving the engine's segment-relative percentages in place would draw
 * a ranking whose top bar stops short for no visible reason. Rows rank by DPS and widths are rates
 * (shared/meterRank.ts; owner, 2026-12-08: "it should not be total damage, it should be by DPS").
 */
export function meterSources(entities: SourceView[], combine: boolean): SourceView[] {
  return combine ? foldPetsIntoMasters(entities) : entities
}

function toPetRow(p: SourceView): PetRow {
  return {
    id: p.id,
    name: p.name,
    total: p.total,
    dps: p.dps,
    ...activeSum([p]),
    hits: p.hits,
    crits: p.crits,
    misses: p.misses,
    resists: p.resists
  }
}

function rowLabel(r: OwnRow): string {
  return r.kind === 'pet' ? r.pet.name : r.skill.name
}

/**
 * ONE LANE AS A ROW, rated by the meter's DPS mode (shared/meterDpsMode.ts). Active (or no clock):
 * `laneDps` over the segment's busy seconds, exactly as before, and the skill row is untouched.
 * Fight and Both: the lane's damage over the fight's length, the divisor every row shares, so a
 * drill's lanes add up to its subject's bar; the rate is put on the skill row too (`SkillRow.dps`),
 * which is what its bar prints.
 *
 * BOTH PRINTS ONE FIGURE ON A LANE (2026-12-13 review). A lane has no clock of its own: a second
 * figure would be the lane over the segment's BUSY seconds (`laneDps`), not the own-clock Active
 * rate the rows around it print under the word "active". So a lane in Both is its fight figure
 * only; a pet line in the same drill keeps both, because a pet has its own clock.
 */
function laneRow(s: SkillRow, activeSec: number, clock: DpsClock | null): OwnRow {
  if (!clock || clock.mode === 'active') return { kind: 'skill', total: s.total, dps: laneDps(s.total, activeSec), pct: 0, skill: s }
  const dps = s.total / Math.max(1, clock.fightSec)
  return { kind: 'skill', total: s.total, dps, pct: 0, skill: { ...s, dps } }
}

/**
 * A MOB DRILL'S LANES (`dashboardData.skillsForTarget`) rated by the DPS mode, through the same
 * `laneRow` the source drill's lanes go through. Active (or no clock) hands the same array back, and
 * the bars print `laneDps` over the busy seconds as before; Fight and Both put each lane's damage
 * over the fight's length on the row. The order stands: one divisor keeps total order.
 */
export function modeLanes(rows: SkillRow[], activeSec: number, clock: DpsClock | null): SkillRow[] {
  if (!clock || clock.mode === 'active') return rows
  return rows.map((s) => {
    const r = laneRow(s, activeSec, clock)
    return r.kind === 'skill' ? r.skill : s
  })
}

/**
 * ONE source's flat skill list with `pets` nested into it as line items, ranked together.
 * Pass no pets and this is exactly `flattenSkills` — which is what a drill into the PET itself
 * (or into any non-self source) uses, so there is one row builder for every level-2 list.
 *
 * RANKED BY THE RATE EACH ROW PRINTS (owner, 2026-12-08: "it should be by DPS"): a lane's
 * `laneDps` over the segment's `activeSec`, a pet's own rate; the total breaks a tie. The lanes
 * share one divisor, so among themselves this is the total order it always was; it is the pets
 * (and a pack's pets, which are the whole list) that move. `activeSec` 0 rates a lane on its total.
 *
 * Bar widths are re-based on the MERGED top rate — the pet is often the largest row, and a list
 * where two rows both render full-width would be lying about the ranking. A grouped row's
 * children keep their own (group-relative) pct: that expansion is its own ranking.
 */
export function nestedRows(source: SourceView | null, pets: SourceView[], activeSec = 0, clock: DpsClock | null = null): OwnRow[] {
  const skills: OwnRow[] = source
    ? flattenSkills(source).map((s) => laneRow(s, activeSec, clock))
    : []
  const petRows: OwnRow[] = pets.map((p) => ({ kind: 'pet' as const, total: p.total, dps: p.dps, ...activeSum([p]), pct: 0, pet: toPetRow(p) }))
  const merged = [...skills, ...petRows].sort((a, b) => byRate(a, b) || rowLabel(a).localeCompare(rowLabel(b)))
  const top = topRate(merged)
  return merged.map((r) => {
    const pct = rateWidth(r.dps, top)
    return r.kind === 'skill' ? { ...r, pct, skill: { ...r.skill, pct } } : { ...r, pct }
  })
}

/**
 * WHAT ONE DAMAGE METER IS SHOWING — the whole answer, for every surface that shows one.
 *
 * Level 1 is the ranked source list AS THE PREFERENCE LAYS IT OUT (`meterSources`): one bar per
 * combatant, with each player's pets folded into that player's bar while combine is on. Level 2 is
 * ONE source's breakdown: its skill lanes, with its pets nested in as line items when the subject
 * owns pets (you, a group mate) and the preference is on. `parent` is the source the subject is
 * currently being shown as a line item OF — non-null only for a nested pet — and it is what lets a
 * Back button return to the view the pet was clicked FROM instead of pretending the pet was ever a
 * top-level bar.
 *
 * A drill id that resolves to nothing (a `pet:<instanceId>` from a past session, a fight that
 * moved on, a 'you' that blinks out between fights) yields LEVEL 1 for this render — the caller's
 * stored value is never touched, so the drill re-applies the moment the entity is back.
 *
 * TWO LEVELS ONLY (JOS-113). JOS-105 added a third — one damage TYPE of a source, reached from a
 * category chip. The owner rejected the grouping: one bar per ability, flat, and a stat-bearing
 * ability's crit/double/triple/miss expand INLINE within this level-2 list (abilityStats.ts /
 * combatShared.SkillBar), never as a level of their own.
 */
export type MeterPanel =
  | {
      level: 1
      sources: SourceView[]
      /** the "With its owner" layout's rows over `sources` (`groupedPanel`), else absent. */
      groups?: PetGroupRow[]
    }
  | {
      level: 2
      subject: SourceView
      /** the source `subject` is nested inside right now (a pet's owner), else null. */
      parent: SourceView | null
      /** the pets nested into `rows` — empty unless `subject` owns pets (you, a group mate) and the
       *  preference is on. */
      pets: SourceView[]
      /**
       * Set only when `subject` is one owner's pets taken together ("Malkil's Pets",
       * shared/combatPetPacks.ts): the pets `rows` lists. Not in `pets`, because `subject`'s own
       * figures are already their sum and the headline adds `pets` to it (`panelTotals`).
       */
      members?: SourceView[]
      rows: OwnRow[]
    }

/**
 * A drill as the builder takes it: a source. It is exactly the shape the overlay persists
 * (`OverlayDrill`), so that surface hands its stored value straight in; the Combat tab and the
 * Overview card translate their richer union with `dashboardData.meterDrill`.
 *
 * `name` is the CROSS-FIGHT identity (JOS-240) and is optional everywhere: the overlay does not
 * persist one, and a token stored by an older build has none. See `resolveSubject`.
 */
export interface MeterDrill {
  entityId: string
  /** the drilled row's display name, when the caller recorded it. */
  name?: string
}

/**
 * WHICH ROW A DRILL IS POINTING AT — by id, then by NAME (JOS-240).
 *
 * The id is tried first and always wins, so nothing about an ordinary in-fight drill changes: the
 * exact row the user clicked is the exact row that opens, even when two same-named entities are
 * both in the segment (a pull that spanned two summons legitimately carries both).
 *
 * The NAME fallback exists because half the ids in this list are WORLD INSTANCES. 'you',
 * `member:<key>` and `heal:<key>` are the same string in every fight; `pet:<instanceId>` is minted
 * per summon and an incoming mob's id per spawn. So "keep my pet's breakdown open while I flip
 * between fights" is an id match in the lucky case and a name match in the real one — and after a
 * restart re-folds the log, always a name match. Matching on the exact display name is the same
 * identity the ability expansions already use (`abilityKey` is `category|name`) and the same one
 * the mob drill has always used.
 *
 * It is a FALLBACK and never a widening: with no name recorded, or no row bearing it, this returns
 * undefined and the panel degrades to level 1 exactly as it did before — the JOS-105 rule, intact.
 * Ties go to the first (highest-ranked) row, which is the one a reader means by the name.
 */
function resolveSubject(entities: SourceView[], drill: MeterDrill): SourceView | undefined {
  const byId = entities.find((e) => e.id === drill.entityId)
  if (byId || drill.name === undefined || drill.name === '') return byId
  return entities.find((e) => e.name === drill.name)
}

/**
 * THE ROW BUILDER. Every damage meter calls exactly this, with exactly its own drill token — the
 * Combat tab and the Overview card through `dashboardData.meterDrill`, the overlay by handing
 * over the value it persisted. `null` means LEVEL 1 on all three: one spelling, one level, so no
 * two surfaces can open on different things. Everything downstream — nesting, ranking, bar
 * widths, the pet's real name, the parent for the crumb, and the category detail — is decided
 * here, once.
 *
 * The drill is resolved against the RAW entity list, never the folded one: a pet that has no
 * level-1 bar of its own while combine is on is still a perfectly good drill subject (it is a
 * line item inside your breakdown, and a persisted drill straight into it must still resolve).
 *
 * A STALE DRILL DEGRADES TO LEVEL 1, never to a blank list: a token that resolves to nothing
 * renders the source list. The caller's stored value is untouched, so the drill re-applies the
 * moment the data is back — which is what lets the Combat tab keep a drill across a fight change
 * (JOS-240) instead of throwing it away: a fight without that subject shows the clean source list
 * and the next fight that HAS it opens drilled again.
 *
 * "Resolves" is `resolveSubject` above: the id, then the recorded name.
 */
/**
 * WHAT THE HEADLINE OVER *THIS* PANEL COVERS — the one derivation every UNLABELLED damage
 * headline in the app reads (JOS-170).
 *
 * THE DEFECT IT FIXES, in the owner's words: "with a fight drilled into the You row, changing the
 * pet preference does not recalculate the You line - the pet was moved out, and the title line for
 * the You drill kept the old combined total (321 in the observed case)."
 *
 * Nothing was memoized wrong and nothing was snapshotted at drill time. The headline was simply
 * the SEGMENT's aggregate at every level — you + your pets + whoever else swung — and while the
 * pet was folded INTO your row that aggregate happened to be exactly what the You drill was
 * showing (`total` there is self + nested pets, which IS `outTotal` for a solo fight; see the
 * header of this file). Turn the preference off and the pet's damage leaves the drill while the
 * headline stays where it was: a number no visible row accounts for, which is the "aggregates
 * lie" failure (world-model law 5) and the exact reason `meterScope.scopeTotals` exists one axis
 * over. The preference did not fail to apply — the rows moved and the headline was never asked to.
 *
 * SO IT IS DERIVED FROM WHAT THE PANEL IS SHOWING, at whichever level it resolved:
 *   level 1 ⇒ the caller's already-scoped pair, unchanged (the ranked list IS the segment, minus
 *             whatever the meter scope filtered — which `scopeTotals` has already accounted for).
 *   level 2 ⇒ the drilled subject plus the pets nested INTO it, which is exactly what
 *             `MeterPanel.rows` sums to. Flip the preference and `pets` empties, so the number
 *             follows in the same render — in both directions and without re-selecting anything.
 *
 * `dps` is SCALED rather than re-derived, which is exact for a rate that shares the segment's
 * divisor: the ACTIVE-time rate, which no source carries at all. A drill's headline rate is
 * `panelRate` below instead, since a source's own `dps` is over its own attacking time.
 *
 * WHAT IT DELIBERATELY DOES NOT TOUCH: the overlay meters' crumb figure, which is LABELLED `all`
 * and states the whole segment on purpose (JOS-158, owner direction with a screenshot —
 * overlay/meterCrumb.tsx says so at length). That is the rule this ticket makes explicit: a
 * headline that SAYS what it covers may cover the segment; an unlabelled one sitting above the
 * rows must describe the rows.
 */
export function panelTotals(panel: MeterPanel, total: number, dps: number): { total: number; dps: number } {
  if (panel.level === 1) return { total, dps }
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-459 cutover ledger item 3: no served view source answers this yet, so the renderer still derives SourceView. Becomes a view descriptor when the source lands.
  const shown = [panel.subject, ...panel.pets].reduce((n, s) => n + s.total, 0)
  return { total: shown, dps: total > 0 ? (dps * shown) / total : 0 }
}

/**
 * THE HEADLINE RATE. Level 1 keeps the scoped rate. A drill states its subject's own rate plus the
 * pets nested into it: each row's DPS is over its own attacking time (`SourceView.dps`), so the
 * number over a drilled row is the one its bar showed, not its share of the fight's rate.
 */
export function panelRate(panel: MeterPanel, dps: number): number {
  return panel.level === 1 ? dps : combinedRate([panel.subject, ...panel.pets])
}

/**
 * THE THIRD LAYOUT, "With its owner" (Malkil, 2026-10-21): level 1 regrouped so each pet whose
 * master is known sits under that master (shared/combatPetGroups.ts). Built over the panel
 * `meterPanel` returns with combine OFF, so drills and headlines are exactly the separate layout's;
 * only the level-1 drawing changes. Any other level, or `on` false, comes back by reference.
 */
export function groupedPanel(panel: MeterPanel, on: boolean): MeterPanel {
  return on && panel.level === 1 ? { ...panel, groups: petGroupRows(includeIdleOwners(panel.sources)) } : panel
}

/** What a panel is built with beyond the rows, the layout and the drill. */
export interface PanelOpts {
  /** the "<Owner>'s Pets" switch; null or absent is off. */
  pack?: PetPackOpts | null
  /** the segment's active seconds; 0 or absent rates a drill's lanes on their totals. */
  activeSec?: number
  /** the meter's DPS mode and the fight's divisor (shared/meterDpsMode.ts); null or absent is
   *  Active, which builds exactly what this built before the setting existed. */
  clock?: DpsClock | null
}

/**
 * `pack` is the "<Owner>'s Pets" switch (shared/combatPetPacks.ts): null is off, and off builds
 * exactly what this built before it existed. On, each owner with two or more pets in the list has
 * them as one row at level 1, in every layout:
 *   - Inside its owner's bar: the pets are already in their owner's bar, so level 1 changes only
 *     for pets whose owner has no row; an owner's drill lists one "Malkil's Pets" line instead of
 *     one line per pet.
 *   - Its own bar: one "Malkil's Pets" bar instead of a bar per pet.
 *   - With its owner (`groupedPanel` over this): the pair's second line is "Malkil's Pets".
 * A pack's drill lists its pets (`members`), and a pet opened from there has the pack as its parent.
 * `activeSec` is the segment's active seconds, the divisor of a drill's lane rates (`nestedRows`).
 */
export function meterPanel(raw: SourceView[], combine: boolean, drill: MeterDrill | null, opts: PanelOpts = {}): MeterPanel {
  const { pack = null, activeSec = 0, clock = null } = opts
  // The mode's rate goes in FIRST, so the pet fold, the packs, the ranking and the drill all sum and
  // order the rate the rows print (Active hands the same array back). The fold is here, where the
  // rows are built, never a sum in a renderer: every surface draws the rows this returns.
  const entities = withDpsMode(raw, clock)
  const packed = packPets(entities, pack)
  const findable = packed.packs.length > 0 ? [...entities, ...packed.packs.map((p) => p.source)] : entities
  const subject = drill ? resolveSubject(findable, drill) : undefined
  // Level 1 folds each owner's pets into the owner's bar FIRST, so the bar sums the pets
  // themselves; packing then finds only the pets still standing as rows of their own.
  // Ranked by DPS last: with nothing folded or packed the list is the engine's, in total order.
  if (!subject) return { level: 1, sources: rankByRate(packPets(meterSources(entities, combine), pack).sources) }
  return drilledPanel(entities, packed, subject, { combine, activeSec, clock })
}

/** Level 2: one source's list, or one pack's pets. */
function drilledPanel(
  entities: SourceView[],
  packed: PackedSources,
  subject: SourceView,
  { combine, activeSec, clock }: { combine: boolean; activeSec: number; clock: DpsClock | null }
): MeterPanel {
  // Pets nest into their OWNER's row (yours, a group mate's), the same pairs the level-1 fold made:
  // a pet inside a pet would be a fiction, and an enemy's row in the Incoming direction owns none.
  const owned = combine ? petsByMaster(packed.sources) : new Map<string, SourceView[]>()
  const master = masterOfPet(owned, subject.id)
  const masterRow = master === null ? null : (entities.find((e) => e.id === master) ?? null)
  const own = packById(packed, subject.id)
  if (own) return { level: 2, subject, parent: masterRow, pets: [], members: own.members, rows: nestedRows(subject, own.members, activeSec, clock) }
  const pets = owned.get(subject.id) ?? []
  const holder = packHolding(packed, subject.id)
  return { level: 2, subject, parent: holder ? holder.source : masterRow, pets, rows: nestedRows(subject, pets, activeSec, clock) }
}
