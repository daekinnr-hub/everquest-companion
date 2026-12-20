// pets/petExaltAdvice.ts: which exaltation you own to put in a pet item's socket.
//
// PROC (owner, 2026-12-04: "That's the reason i switch it out, because my pet is only 46"): per weapon
// hand, the exaltations whose proc the pet can fire at its level (the gate), best first: by what the proc
// does for the pet (petProcWorth.ts: damage and haste by size, then debuffs, then the rest; owner's
// choice via the coordinator, 2026-12-05), the higher required level only as a tie-break (the Best
// gear swap list's rule, petProcs `procSwapsFor`), then a loose exaltation before one socketed in another
// item, and one in your own worn gear last. The swap is advised only when the socket's proc does
// not fire at the pet's level or the socket is empty: a proc that fires stays (the owner swaps for
// the pet's level), and the better ones are listed beside it.
//
// THE SOCKET RULES ARE THE EXALTATIONS TAB'S (shared/planner/rules.ts, MEASURED.md "Exaltations"):
// the exaltation's slots must meet the host item's and the wear slot (`slotFits`); socketing narrows the host
// to the classes both share (`narrowedClasses`), and the pets must still be able to use the result
// (the class rule, `petUse`), the item's other known exaltations narrowing it first; a proc only swings in a
// weapon hand (`procSeatSwings`) and counts per weapon, so the same proc may sit in both hands; one
// physical exaltation is offered as the best move once.

import { procSeatSwings, slotFits, socketedClasses } from '../planner/rules'
import type { GearEffect, GearRow } from '../planner/gear'
import type { ClassAbbr } from '../classCombo'
import { petUse, type PetWearRule } from './petPlan'
import { exaltationEffect, socketEffect, type OwnedPetExaltation, type PetExaltItem, type PetSocketKind } from './petExalt'
import { compareProcs, type ProcWorthOf } from './petProcWorth'

export interface AdviceContext {
  petLevel: number | null
  rule: PetWearRule
  /** the pet swings its off hand (dual wield) */
  dualWield: boolean
}

/** One exaltation that fits a socket, with the line it gives there. */
export interface ExaltationOffer {
  exaltation: OwnedPetExaltation
  effect: GearEffect
}

/** The item, with its other known exaltations and this donor socketed, can still be used by the pets. */
export function exaltationKeepsItemUsable(item: PetExaltItem, donor: GearRow, kind: PetSocketKind, rule: PetWearRule): boolean {
  // Each socket is its own R2 step: an empty intersection anywhere is a socket the game refuses,
  // never an "unknown" list for the next step to widen (socketedClasses, rules.ts).
  let classes: readonly ClassAbbr[] | null = item.cand.row.classes
  for (const s of item.sockets) {
    if (s.kind === kind || s.content.state !== 'exaltation' || s.content.exaltation.row === undefined) continue
    classes = socketedClasses(classes, s.content.exaltation.row.classes)
    if (classes === null) return false
  }
  classes = socketedClasses(classes, donor.classes)
  if (classes === null) return false
  return petUse({ ...item.cand.row, classes: [...classes] }, rule) !== null
}

/** The line this exaltation gives in this socket, when it may go there; else null. A proc must also fire at the pet's level. */
export function exaltationFits(exaltation: OwnedPetExaltation, item: PetExaltItem, kind: PetSocketKind, ac: AdviceContext): GearEffect | null {
  const effect = exaltationEffect(exaltation.row, kind)
  if (effect === null || exaltation.row === undefined) return null
  if (kind === 'Proc' && ac.petLevel !== null && (effect.reqLevel ?? 0) > ac.petLevel) return null
  if (!slotFits(exaltation.row.slots, item.cand.row.slots, item.slot)) return null
  return exaltationKeepsItemUsable(item, exaltation.row, kind, ac.rule) ? effect : null
}

/** Where an exaltation is, as a cost: loose 0, in another item 1, in gear you wear 2. */
const moveCost = (g: OwnedPetExaltation): number => (g.host === null ? 0 : g.host.worn ? 2 : 1)

const needOf = (e: GearEffect | null): number => e?.reqLevel ?? 0

/** Best first: what the proc does for the pet, its required level as the tie-break, then the cheaper move, then name. */
const byProcRank =
  (worthOf: ProcWorthOf) =>
  (a: ExaltationOffer, b: ExaltationOffer): number =>
    compareProcs(worthOf, a.effect, b.effect) || moveCost(a.exaltation) - moveCost(b.exaltation) || a.exaltation.name.localeCompare(b.exaltation.name)

/** At most this many exaltations are listed per weapon. */
export const OFFERS_SHOWN = 5

export interface ProcAdvice {
  item: PetExaltItem
  /** what the Proc socket gives now; `sure` is false for the pet's copy (its check names no exaltations) */
  now: { effect: GearEffect | null; sure: boolean }
  /** closed: the item is below +4, its proc is built in; offhand: the pet does not dual wield yet, so this hand does not swing */
  note: 'closed' | 'offhand' | null
  /** the owned exaltations the pet can fire that fit, best first */
  offers: ExaltationOffer[]
  /** the move to make, or null when what is there is as good */
  best: ExaltationOffer | null
  /** the other offers, `best` left out */
  others: ExaltationOffer[]
}

/** A proc that fires at the pet's level. */
export function procFires(effect: GearEffect | null, petLevel: number | null): boolean {
  return effect !== null && (petLevel === null || needOf(effect) <= petLevel)
}

/** The first copy of each exaltation: three Earthshaker exaltations are one choice. Input sorted best and cheapest first. */
function oneOfEach(offers: readonly ExaltationOffer[]): ExaltationOffer[] {
  const seen = new Set<string>()
  const out: ExaltationOffer[] = []
  for (const o of offers) {
    if (seen.has(o.exaltation.name)) continue
    seen.add(o.exaltation.name)
    out.push(o)
  }
  return out
}

function offersFor(item: PetExaltItem, exaltations: readonly OwnedPetExaltation[], ac: AdviceContext, worthOf: ProcWorthOf): ExaltationOffer[] {
  const sock = item.sockets.find((s) => s.kind === 'Proc')
  const inThere = sock?.content.state === 'exaltation' ? sock.content.exaltation : null
  const out: ExaltationOffer[] = []
  for (const exaltation of exaltations) {
    if (exaltation.id === inThere?.id || exaltation.name === inThere?.name) continue
    const effect = exaltationFits(exaltation, item, 'Proc', ac)
    if (effect !== null) out.push({ exaltation, effect })
  }
  return out.sort(byProcRank(worthOf))
}

/** The Proc socket of every pet weapon: what is in it and the owned exaltations to swap in, best for the pet first. */
export function procAdvice(items: readonly PetExaltItem[], exaltations: readonly OwnedPetExaltation[], ac: AdviceContext, worthOf: ProcWorthOf): ProcAdvice[] {
  const taken = new Set<string>()
  const out: ProcAdvice[] = []
  for (const item of items) {
    const sock = item.sockets.find((s) => s.kind === 'Proc')
    if (!procSeatSwings(item.slot) || sock === undefined) continue
    const now = socketEffect(sock)
    if (sock.content.state === 'closed') {
      out.push({ item, now, note: 'closed', offers: [], best: null, others: [] })
      continue
    }
    const offers = oneOfEach(offersFor(item, exaltations, ac, worthOf).filter((o) => !taken.has(o.exaltation.id))).slice(0, OFFERS_SHOWN)
    const top = offers[0] ?? null
    // A proc that fires stays: the owner swaps for the pet's level; the better ones are listed beside it.
    const keep = top === null || procFires(now.effect, ac.petLevel)
    if (!keep) taken.add(top.exaltation.id)
    const note = item.slot === 'SECONDARY' && !ac.dualWield ? 'offhand' : null
    const best = keep ? null : top
    out.push({ item, now, note, offers, best, others: offers.filter((o) => o.exaltation.id !== best?.exaltation.id) })
  }
  return out
}
