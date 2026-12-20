// pets/petExaltWish.ts: Proc Exaltations to go get (owner, 2026-12-04: "exaltations the player
// doesn't own that would be the best pet proc for their level"). Items whose proc the pet can fire
// at its level, that fit one of the pet's weapons by the socket rules, whose exaltation you do not
// own, and that do at least as much for the pet as the best one you own for those weapons (ties
// listed); best first by what the proc does (petProcWorth.ts, the order the proc advice uses;
// required level only a tie-break), with where they drop. Era-gated like the Gear tab.
// Two steps, because the order needs each proc's spell: `procWishCandidates` (the cheap filters;
// the renderer looks up their effects), then `procWish` (the floor and the order).
// A donor you own as an item says so: its proc comes out as an exaltation from +4 (R1,
// planner/rules.ts extractionTier).

import type { GearEffect, GearRow } from '../planner/gear'
import { extractionTier, procSeatSwings } from '../planner/rules'
import { parseItemName } from '../outputs/inventory'
import { petUse, type PetCandidate } from './petPlan'
import type { PetWishSource } from './petWish'
import { exaltationEffect, type OwnedPetExaltation, type PetExaltItem } from './petExalt'
import { exaltationFits, procFires, type AdviceContext } from './petExaltAdvice'
import { compareProcs, compareProcWorth, type ProcWorth, type ProcWorthOf } from './petProcWorth'

/** An unowned donor the pet could use, before the floor and the order. */
export interface ProcWishCandidate {
  row: PetWishSource
  effect: GearEffect
  /** the pet slot numbers whose Proc socket it fits (empty when the pet has no weapon to fit) */
  fits: number[]
  /** you own the donor item itself: where, at what +N */
  ownedItem: { where: string; tier: number } | null
}

export interface ProcWishRow extends ProcWishCandidate {
  /** what the proc does for the pet */
  worth: ProcWorth
}

export interface ProcWishInput {
  index: readonly PetWishSource[]
  exaltations: readonly OwnedPetExaltation[]
  storage: readonly PetCandidate[]
  items: readonly PetExaltItem[]
  ac: AdviceContext
  /** the era gate: true hides the row (gearData `eraHidden`) */
  hidden: (row: GearRow) => boolean
}

/** The most rows listed: a short list of what to go get. */
export const PROC_WISH_LIMIT = 20

/** The +N a donor's proc comes out at. */
export const PROC_EXTRACT_TIER = extractionTier('proc')

const asExaltation = (row: GearRow): OwnedPetExaltation => ({ id: `wish:${row.key}`, name: row.name, row, where: '', host: null })

/** The pet weapons whose Proc socket an exaltation could go in. */
function petWeapons(items: readonly PetExaltItem[]): PetExaltItem[] {
  return items.filter((it) => procSeatSwings(it.slot) && it.sockets.some((s) => s.kind === 'Proc' && s.content.state !== 'closed'))
}

/** The best proc you own that fires and fits one of the pet's weapons (the lists' order); null when none. */
function bestOwnedProc(weapons: readonly PetExaltItem[], exaltations: readonly OwnedPetExaltation[], ac: AdviceContext, worthOf: ProcWorthOf): BestOwned | null {
  let best: BestOwned | null = null
  for (const g of exaltations) for (const w of weapons) {
    const e = exaltationFits(g, w, 'Proc', ac)
    if (e !== null && (best === null || compareProcs(worthOf, e, best.effect) < 0)) best = { exaltation: g.name, effect: e, worth: worthOf(e.name) }
  }
  return best
}

/** The pet slots a donor fits; with no pet weapon, whether the pets could use it in a weapon hand at all. */
function fitsOf(row: GearRow, weapons: readonly PetExaltItem[], ac: AdviceContext): number[] | null {
  if (weapons.length === 0) return row.slots.some(procSeatSwings) && petUse(row, ac.rule) !== null ? [] : null
  const fits = weapons.filter((w) => exaltationFits(asExaltation(row), w, 'Proc', ac) !== null).map((w) => w.order)
  return fits.length ? fits : null
}

function ownedItemOf(row: GearRow, storage: readonly PetCandidate[]): ProcWishRow['ownedItem'] {
  let best: ProcWishRow['ownedItem'] = null
  for (const c of storage) {
    if (c.row.key !== row.key) continue
    const tier = parseItemName(c.label).tier ?? 0
    if (best === null || tier > best.tier) best = { where: c.where, tier }
  }
  return best
}

/** The best proc you own for the pet's weapons: the floor of the list. */
export interface BestOwned {
  exaltation: string
  effect: GearEffect
  worth: ProcWorth
}

export interface ProcWish {
  rows: ProcWishRow[]
  /** the best proc you own for the pet's weapons; null when none */
  bestOwned: BestOwned | null
}

/** Step 1: every unowned, era-shown donor whose proc fires at the pet's level and fits a pet weapon (no floor, no order). */
export function procWishCandidates(input: ProcWishInput): ProcWishCandidate[] {
  const { ac } = input
  const weapons = petWeapons(input.items)
  const ownedPetExaltations = new Set(input.exaltations.map((g) => g.name.toLowerCase()))
  const out: ProcWishCandidate[] = []
  for (const row of input.index) {
    const effect = exaltationEffect(row, 'Proc')
    if (effect === null || !procFires(effect, ac.petLevel)) continue
    if (ownedPetExaltations.has(row.name.toLowerCase()) || input.hidden(row)) continue
    const fits = fitsOf(row, weapons, ac)
    if (fits === null) continue
    out.push({ row, effect, fits, ownedItem: ownedItemOf(row, input.storage) })
  }
  return out
}

/** Step 2: the candidates that do at least as much for the pet as the best you own (ties listed), best first, `PROC_WISH_LIMIT` at most. */
export function procWish(cands: readonly ProcWishCandidate[], input: ProcWishInput, worthOf: ProcWorthOf): ProcWish {
  const best = bestOwnedProc(petWeapons(input.items), input.exaltations, input.ac, worthOf)
  const rows = cands
    .map((c) => ({ ...c, worth: worthOf(c.effect.name) }))
    .filter((r) => best === null || compareProcWorth(r.worth, best.worth) <= 0)
    .sort((a, b) => compareProcs(worthOf, a.effect, b.effect) || a.row.name.localeCompare(b.row.name))
    .slice(0, PROC_WISH_LIMIT)
  return { rows, bestOwned: best }
}

/** The proc spells the order needs: the candidates' and the owned exaltations' Proc effects. */
export function procSpellNames(cands: readonly ProcWishCandidate[], exaltations: readonly OwnedPetExaltation[]): string[] {
  const names = new Set(cands.map((c) => c.effect.name))
  for (const g of exaltations) {
    const e = exaltationEffect(g.row, 'Proc')
    if (e !== null) names.add(e.name)
  }
  return [...names].sort()
}

/** What the "you own it" note says. */
export function ownedItemText(o: NonNullable<ProcWishRow['ownedItem']>): string {
  const at = `You own the item (${o.where}) at +${String(o.tier)}`
  return o.tier >= PROC_EXTRACT_TIER ? `${at}: its proc can come out as an exaltation` : `${at}: its proc comes out as an exaltation from +${String(PROC_EXTRACT_TIER)}`
}
