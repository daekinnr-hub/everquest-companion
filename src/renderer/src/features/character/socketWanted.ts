// character/socketWanted.ts — what became of each WANTED focus family in a board plan (2026-12-17,
// a player relayed by the owner: "I would like these X different focus effects ... tell me what to
// equip where"). socketOptimize.ts seats them first; this names, per wanted family in the player's
// order, where it went or why it did not: seated, benched by an earlier wanted family, no socket
// fits, owned but unusable, or not owned. Pure (tests/socketWanted.test.mts).
//
// ONE EXACT REASON, NEVER "OR" (owner, 2026-12-17, his screenshot of "Wanted, not placed: Bloodmoon
// (Improved Vampirism III) - this character cannot use it, or it helps no class you play": "why is it
// not more obvious that i can't use this on this screen?"). Each outcome that did not seat carries
// `why`, the one rule that kept it out, read from the same `unusableReasons` the Exaltations browser
// marks its rows with: the exaltation's classes, what its focus can help, or its deity. The family table
// (`familyBlocks`) is the same rule over every donor in the corpus: a family none of whose donors
// this character can use is greyed in the picker, and a wanted family owned by no copy says so
// instead of offering a Wish list item nobody here can use.

import type { ClassAbbr } from '../../../../shared/classCombo'
import type { GearRow } from '../../../../shared/planner/gear'
import type { OwnedExaltation } from '../../../../shared/characterSheet'
import { deityName, unusableReasons, type UnusableKind } from '../../../../shared/planner/usability'
import { bestEffectFor, type KindEffect, type Loadout } from './exaltationAudit'
import type { ContestedFamily, Placement, WantedOutcome } from './socketOptimize'

/** The four transferable socket types, as the sheet spells them. */
export const SOCKET_TYPES = ['Focus', 'Click', 'Worn', 'Proc']
const TYPES = SOCKET_TYPES

/** Why an exaltation or a whole family is out for this character: the first rule it fails. */
export type BlockKind = Exclude<UnusableKind, 'level'>

/** A family none of whose donors this character can use, and the one rule every donor fails. */
export interface FamilyBlock {
  /** 'mixed': its donors fail different rules (some class, some deity) */
  kind: BlockKind | 'mixed'
  /** what the focus can help, for 'benefit' ("BRD", "a class with a pet spell") */
  needs?: string
}

/** Why one wanted family is not seated: exactly one of these, never two. */
export type WantedWhy =
  | { kind: 'class'; exaltationName: string; only: readonly ClassAbbr[] }
  | { kind: 'benefit'; exaltationName: string; needs: string }
  | { kind: 'deity'; exaltationName: string; only: readonly string[] }
  | { kind: 'noDonor'; block: FamilyBlock }
  | { kind: 'noSeat'; exaltationName: string }
  | { kind: 'benched'; exaltationName: string }
  /** owned and usable, yet the plan put it nowhere (a lock, say): stated as no more than that */
  | { kind: 'unplaced'; exaltationName: string }
  /** the pet's board: your only copies go into your own gear by your own board's plan */
  | { kind: 'yours'; exaltationName: string }

const wearer = (loadout: Loadout): { classes: readonly ClassAbbr[]; deity: string | null; level: null } => ({
  classes: loadout.classes,
  deity: loadout.deity,
  level: null
})

/** The first rule this character fails for one donor's focus, or null when it can use it. */
function firstBlock(row: GearRow, eff: KindEffect, loadout: Loadout): { kind: BlockKind; needs?: string } | null {
  const r = unusableReasons({ classes: row.classes, deities: row.deities, benefit: eff.benefit }, wearer(loadout))[0]
  if (r === undefined || r.kind === 'level') return null
  return r.kind === 'benefit' && eff.benefit !== undefined ? { kind: 'benefit', needs: eff.benefit.needs } : { kind: r.kind }
}

/**
 * Every focus family NONE of whose donors this character can use, with the rule they fail. A
 * family with one usable donor is not here; with no class and no deity known nothing is (law 1).
 */
export function familyBlocks(rows: readonly GearRow[], loadout: Loadout): Map<string, FamilyBlock> {
  const seen = new Map<string, FamilyBlock | null>()
  for (const row of rows) {
    const eff = bestEffectFor(row, 'Focus')
    if (eff === null || seen.get(eff.family) === null) continue
    const block = firstBlock(row, eff, loadout)
    const held = seen.get(eff.family)
    if (block === null) seen.set(eff.family, null)
    else if (held === undefined) seen.set(eff.family, block)
    else if (held !== null && held.kind !== block.kind) seen.set(eff.family, { kind: 'mixed' })
  }
  const out = new Map<string, FamilyBlock>()
  for (const [family, block] of seen) if (block !== null) out.set(family, block)
  return out
}

/** The picker's short mark for a blocked family: "not for WAR/MNK/SHM". */
export function blockLabel(block: FamilyBlock, loadout: Loadout): string {
  const classes = loadout.classes.join('/')
  const deity = loadout.deity === null ? '' : deityName(loadout.deity)
  if (block.kind === 'deity') return `not for followers of ${deity}`
  if (block.kind === 'mixed' && deity !== '') return `not for a ${classes} of ${deity}`
  return `not for ${classes}`
}

/** The best owned tier of one family over everything owned, ignoring who can use it: for the
 *  "you own it but cannot use it" line. */
function ownedFamilyExaltation(owned: readonly OwnedExaltation[], rowByKey: ReadonlyMap<string, GearRow>, family: string): (KindEffect & { exaltationName: string; row: GearRow }) | null {
  let best: (KindEffect & { exaltationName: string; row: GearRow }) | null = null
  for (const o of owned) {
    const row = rowByKey.get(o.key)
    for (const type of TYPES) {
      const eff = bestEffectFor(row, type)
      if (row === undefined || eff?.family !== family) continue
      if (best === null || eff.tier > best.tier) best = { ...eff, exaltationName: row.name, row }
    }
  }
  return best
}

/** Why an owned exaltation of a wanted family is out: its classes, what it helps, or its deity. */
function ownedWhy(exaltation: KindEffect & { exaltationName: string; row: GearRow }, loadout: Loadout): WantedWhy {
  const block = firstBlock(exaltation.row, exaltation, loadout)
  if (block === null) return { kind: 'unplaced', exaltationName: exaltation.exaltationName }
  if (block.kind === 'class') return { kind: 'class', exaltationName: exaltation.exaltationName, only: exaltation.row.classes }
  if (block.kind === 'deity') return { kind: 'deity', exaltationName: exaltation.exaltationName, only: exaltation.row.deities ?? [] }
  return { kind: 'benefit', exaltationName: exaltation.exaltationName, needs: block.needs ?? '' }
}

/** What the outcomes read: everything owned, the corpus by key, and who is asking. */
export interface WantedContext {
  list: readonly OwnedExaltation[]
  rowByKey: ReadonlyMap<string, GearRow>
  loadout: Loadout
}

/** What became of each wanted family (see `WantedOutcome`), each miss with its one reason. */
export function wantedOutcomes(
  wanted: readonly string[],
  placements: readonly Placement[],
  contested: readonly ContestedFamily[],
  owned: WantedContext
): WantedOutcome[] {
  const blocks = wanted.length === 0 ? new Map<string, FamilyBlock>() : familyBlocks([...owned.rowByKey.values()], owned.loadout)
  return wanted.map((family): WantedOutcome => {
    const placement = placements
      .filter((p) => p.family === family)
      .reduce<Placement | undefined>((a, p) => (a === undefined || p.tier > a.tier ? p : a), undefined)
    if (placement !== undefined) {
      return { family, status: 'seated', placement, exaltationName: placement.exaltationName, effect: placement.effect }
    }
    const c = contested.find((x) => x.family === family)
    if (c !== undefined) {
      const status = c.noSeat ? 'noSeat' : 'benched'
      return { family, status, exaltationName: c.exaltationName, effect: c.effect, why: { kind: status, exaltationName: c.exaltationName } }
    }
    const exaltation = ownedFamilyExaltation(owned.list, owned.rowByKey, family)
    if (exaltation === null) {
      const block = blocks.get(family)
      return block === undefined ? { family, status: 'none' } : { family, status: 'none', why: { kind: 'noDonor', block } }
    }
    return { family, status: 'unusable', exaltationName: exaltation.exaltationName, effect: exaltation.effect, why: ownedWhy(exaltation, owned.loadout) }
  })
}

/** Whose board a warning speaks of: the player's own, or the pet's. */
export type Board = 'you' | 'pet'

/**
 * THE ONE SENTENCE a wanted family that did not seat gets (owner, 2026-12-17: one exact reason,
 * plainly, never "or"). `family` is the family as the corpus spells it ("Improved Vampirism").
 */
export function wantedWarning(why: WantedWhy, family: string, loadout: Loadout, board: Board = 'you'): string {
  const play = loadout.classes.join('/')
  const wears = board === 'pet' ? 'your pet wears' : 'you wear'
  switch (why.kind) {
    case 'class':
      return `Can't use: ${why.exaltationName} is for ${why.only.join('/')} only, and you play ${play}`
    case 'benefit':
      return `Can't use: ${family} only helps ${why.needs}, and you play ${play}`
    case 'deity':
      return `Can't use: ${why.exaltationName} is for followers of ${why.only.map(deityName).join('/')} only, and you follow ${deityName(loadout.deity ?? '')}`
    case 'noDonor':
      return `Can't use: no item with ${family} is ${blockLabel(why.block, loadout).replace(/^not /, '')}`
    case 'noSeat':
      return `No socket fits: nothing ${wears} has a socket that takes ${why.exaltationName}`
    case 'benched':
      return `Not placed: every socket ${why.exaltationName} fits holds an effect you want more`
    case 'unplaced':
      return `Not placed: ${why.exaltationName} has no free socket it fits`
    case 'yours':
      return `Not placed: your own layout puts ${why.exaltationName} in your gear`
  }
}

/** Every focus donor in the corpus by family key: what the Wish list pick chooses among. */
export function focusDonorsByFamily(rows: readonly GearRow[]): Map<string, GearRow[]> {
  const out = new Map<string, GearRow[]>()
  for (const row of rows) {
    const family = bestEffectFor(row, 'Focus')?.family
    if (family === undefined) continue
    const list = out.get(family)
    if (list === undefined) out.set(family, [row])
    else list.push(row)
  }
  return out
}

/**
 * THE WISH LIST PICK for a wanted family you own none of (owner, 2026-12-17: "sure"): among the
 * family's donors (`focusDonorsByFamily`), one this character can use and that helps a class it
 * plays, never a Temporary one (a summoned item fades). Ranked: out in the game today (`released`,
 * the current era) first, then the BEST rank, then the one already on the Wish list, then A to Z.
 * Null when no donor qualifies (a blocked family's line says so instead).
 */
export function wishPick(
  donors: readonly GearRow[],
  loadout: Loadout,
  wished: ReadonlySet<string> = new Set(),
  released: (row: GearRow) => boolean = () => true
): GearRow | null {
  let best: WishCandidate | null = null
  for (const row of donors) {
    const eff = bestEffectFor(row, 'Focus')
    if (eff === null || row.flags.includes('Temporary') || firstBlock(row, eff, loadout) !== null) continue
    const c = { row, tier: eff.tier, out: released(row), wished: wished.has(row.key) }
    if (best === null || better(c, best)) best = c
  }
  return best?.row ?? null
}

interface WishCandidate {
  row: GearRow
  tier: number
  out: boolean
  wished: boolean
}

function better(a: WishCandidate, b: WishCandidate): boolean {
  if (a.out !== b.out) return a.out
  if (a.tier !== b.tier) return a.tier > b.tier
  if (a.wished !== b.wished) return a.wished
  return a.row.name.localeCompare(b.row.name) < 0
}
