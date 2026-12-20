// pets/petBestSet.ts: the best set of up to N items for a pet from a big pool (the whole game's items:
// petSheet.ts), by the pets' own scores (petScore.ts). Exact, where the storage plan's climb
// (petPlan.ts) moves one or two items at a time and can stop short of a set that needs three.
//
// THE PREFILTER LOSES NOTHING (`rankSlots`). The scores only rise with an item's numbers (ratio,
// damage percent, haste, backstab; tank points), so an item that at least N others of its wear slot
// match or beat in every number is never needed: one of those is outside the set and can take its
// place. That leaves about 200 to 400 of some 3,000 usable items.
//
// THE SEARCH (`bestPetSet`). Damage is the hands' round times the set's percent times its HIGHEST
// haste. So: take each item that could bring the haste (or none), fill the other wear slots with the
// highest percents (`fillFor`), and try that under every pair of hands. Tank is plain addition: the
// same with no haste. A weapon worn in Hands (Celestial Fists) swings in an empty hand (handsWeapon.ts),
// so every pair of hands with an empty, open hand is also tried with it pinned in Hands (`handSets`).

import { EQUIP_SLOTS, PAIRED_SLOTS, type EquipSlot } from '../planner/types'
import type { GearRow } from '../planner/gear'
import type { PetCandidate, PetPick } from './petPlan'
import { isHandsWeapon } from '../planner/handsWeapon'
import { damageOf, damagePercent, isTwoHand, itemValue, meleeRatio, roundHit, tankValue, type PetMode, type PetScoreContext, type Placed } from './petScore'

const EPS = 1e-9

/** What a set is for: how many items, which score, which pets. */
export interface SetAsk {
  slots: number
  mode: PetMode
  ctx: PetScoreContext
}

// ---- the prefilter -------------------------------------------------------------------------

/** The numbers an item's score in a wear slot rises with. */
function strengths(row: GearRow, slot: EquipSlot, mode: PetMode, ctx: PetScoreContext): number[] {
  if (mode === 'tank') return [itemValue(row, 'tank', ctx)]
  const armor = [damagePercent(row), row.stats.HASTE ?? 0]
  if (slot === 'SECONDARY') return [meleeRatio(row), ...armor]
  // A weapon worn in Hands swings in an empty hand (handsWeapon.ts): its ratio is a number its score rises with.
  if (slot === 'HANDS') return [isHandsWeapon(row) ? meleeRatio(row) : 0, ...armor]
  return slot === 'PRIMARY' ? [meleeRatio(row), ...armor, ctx.backstab === undefined ? 0 : (row.stats.BACKSTAB ?? 0)] : armor
}

/** An item and how many others of its wear slot match or beat it in every number. */
export interface Ranked {
  cand: PetCandidate
  behind: number
}

/**
 * The items of one group that fewer than `keep` others match or beat in every number. Sorted by those
 * numbers (a tie keeps the pool's order, the copy at hand first), so whatever beats an item stands
 * before it; counting the kept ones is enough, since what beats a dropped item beats all it beats.
 */
function strongest(group: readonly PetCandidate[], strengthOf: (row: GearRow) => number[], keep: number): Ranked[] {
  const list = group.map((cand) => ({ cand, s: strengthOf(cand.row) })).filter((x) => x.s.some((v) => v > EPS))
  list.sort((a, b) => {
    const i = a.s.findIndex((v, j) => v !== b.s[j])
    return i < 0 ? 0 : b.s[i] - a.s[i]
  })
  const kept: (Ranked & { s: number[] })[] = []
  for (const x of list) {
    let behind = 0
    for (const k of kept) if (k.s.every((v, i) => v >= x.s[i]) && ++behind >= keep) break
    if (behind < keep) kept.push({ cand: x.cand, s: x.s, behind })
  }
  return kept
}

/** The strongest items per wear slot: the main hand's one-handers and two-handers apart, since a two-hander closes the off hand. */
function strongestFor(slot: EquipSlot, cands: readonly PetCandidate[], ask: SetAsk, keep: number): Ranked[] {
  const here = cands.filter((c) => c.row.slots.includes(slot))
  const of = (group: readonly PetCandidate[]): Ranked[] => strongest(group, (r) => strengths(r, slot, ask.mode, ask.ctx), keep)
  if (slot !== 'PRIMARY') return of(here)
  return [...of(here.filter((c) => !isTwoHand(c.row))), ...of(here.filter((c) => isTwoHand(c.row)))]
}

/** Every wear slot's strongest items, as many as fewer than `keep` others beat, strongest numbers first. */
export function rankSlots(cands: readonly PetCandidate[], ask: SetAsk, keep: number): ReadonlyMap<EquipSlot, readonly Ranked[]> {
  return new Map(EQUIP_SLOTS.map((s) => [s, strongestFor(s, cands, ask, keep)]))
}

// ---- the wear slots beside the hands -------------------------------------------------------

const isHand = (slot: EquipSlot): boolean => slot === 'PRIMARY' || slot === 'SECONDARY'
const fitsBeside = (c: PetCandidate): boolean => c.row.slots.some((s) => !isHand(s))
const hasteOf = (c: PetCandidate | null): number => c?.row.stats.HASTE ?? 0

type Seats = Map<EquipSlot, PetCandidate[]>

/** The hands' weapon worn in Hands, seated before the fill and never moved out of Hands (it swings only from there). */
function pinnedSeats(pinned: PetCandidate | null): Seats {
  return new Map(pinned === null ? [] : [['HANDS', [pinned]]])
}

/** Seat an item in one of its wear slots, moving others (never `pinned`) to another of theirs when that makes room. False when it cannot sit. */
function seat(seats: Seats, cand: PetCandidate, tried = new Set<EquipSlot>(), pinned: PetCandidate | null = null): boolean {
  for (const slot of cand.row.slots) {
    if (isHand(slot) || tried.has(slot)) continue
    tried.add(slot)
    const here = seats.get(slot) ?? []
    if (here.length < ((PAIRED_SLOTS as readonly string[]).includes(slot) ? 2 : 1)) {
      seats.set(slot, [...here, cand])
      return true
    }
    const moved = here.find((other) => other !== pinned && seat(seats, other, tried, pinned))
    if (moved === undefined) continue
    seats.set(slot, [...here.filter((x) => x !== moved), cand])
    return true
  }
  return false
}

/** The items beside the hands, best first, and what the first k of them add up to. */
interface Fill {
  items: PetCandidate[]
  sums: number[]
  haste: number
}

/** The wear slots filled with the highest worths, `carrier` (the haste) seated first whatever it is worth. */
/** How a fill is made: each item's worth, how many items at most, and the Hands weapon whose seat is taken (null: none). */
interface FillAsk {
  worth: (row: GearRow) => number
  slots: number
  pinned: PetCandidate | null
}

function fillFor(carrier: PetCandidate | null, list: readonly PetCandidate[], { worth, slots, pinned }: FillAsk): Fill {
  const seats = pinnedSeats(pinned)
  const items: PetCandidate[] = []
  const sums = [0]
  const add = (c: PetCandidate): boolean => {
    if (!seat(seats, c, undefined, pinned)) return false
    items.push(c)
    sums.push(sums[sums.length - 1] + worth(c.row))
    return true
  }
  // A carrier that cannot sit (Hands held by the pinned weapon) brings no haste: this fill is then the no-haste one.
  const carried = carrier !== null && add(carrier)
  for (const c of list) {
    if (items.length >= slots) break
    if (c !== carrier && worth(c.row) > EPS) add(c)
  }
  return { items, sums, haste: carried ? hasteOf(carrier) : 0 }
}

// ---- the search ----------------------------------------------------------------------------

/** What is in the hands. */
interface Hands {
  held: PetCandidate[]
  placed: Placed[]
  /** one of them also fits beside the hands, so a fill may hold it too */
  shared: boolean
  /** a weapon worn in Hands swinging in an empty hand (handsWeapon.ts): held, placed in HANDS, and the fill's Hands seat taken */
  pinned: PetCandidate | null
}

/**
 * Every way to fill the hands: none, one, or both (a two-hander closes the off hand). With `fists` (weapons
 * worn in Hands, Damage only), each way that leaves a hand empty and open is also tried with each of them in
 * Hands swinging there (Malkil, 2026-12-18; handsWeapon.ts): the one coupling between Hands and the hands.
 */
function handSets(mains: readonly PetCandidate[], offs: readonly PetCandidate[], slots: number, fists: readonly PetCandidate[] = []): Hands[] {
  const out: Hands[] = []
  for (const main of [null, ...mains]) {
    for (const off of [null, ...offs]) {
      if (main !== null && off !== null && (off.id === main.id || isTwoHand(main.row))) continue
      const held = [main, off].filter((c) => c !== null)
      if (held.length > slots) continue
      const placed: Placed[] = [...(main ? [{ slot: 'PRIMARY' as const, row: main.row }] : []), ...(off ? [{ slot: 'SECONDARY' as const, row: off.row }] : [])]
      const hands: Hands = { held, placed, shared: held.some(fitsBeside), pinned: null }
      out.push(hands, ...withFists(hands, main === null || (off === null && !isTwoHand(main.row)), fists, slots))
    }
  }
  return out
}

/** These hands again with each Hands weapon pinned in Hands, when a hand is empty and open and a slot is left for it. */
function withFists(hands: Hands, openHand: boolean, fists: readonly PetCandidate[], slots: number): Hands[] {
  if (!openHand || hands.held.length + 1 > slots) return []
  return fists.map((f) => ({ held: [...hands.held, f], placed: [...hands.placed, { slot: 'HANDS' as const, row: f.row }], shared: true, pinned: f }))
}

/** The score of these hands with `sum` and `haste` from the rest of the set. */
function scorer(hands: Hands, { mode, ctx }: SetAsk): (sum: number, haste: number) => number {
  if (mode === 'tank') {
    const own = tankValue(hands.placed)
    return (sum) => own + sum
  }
  const round = roundHit(hands.placed, ctx)
  const pct = hands.held.reduce((s, c) => s + damagePercent(c.row), 0)
  const own = Math.max(0, ...hands.held.map(hasteOf))
  return (sum, haste) => damageOf(round, pct + sum, Math.max(own, haste), ctx)
}

/** The picks in their wear slots, hands first, then head to feet. */
function placedPicks(hands: Hands, beside: readonly PetCandidate[]): PetPick[] {
  const seats = pinnedSeats(hands.pinned)
  for (const c of beside) seat(seats, c, undefined, hands.pinned)
  const inHands = hands.held.flatMap((cand, i) => (isHand(hands.placed[i].slot) ? [{ cand, slot: hands.placed[i].slot }] : []))
  return [...inHands, ...EQUIP_SLOTS.filter((s) => !isHand(s)).flatMap((slot) => (seats.get(slot) ?? []).map((cand) => ({ cand, slot })))]
}

/** The best set of up to `slots` items. `cands` stand in order of preference: of two equal sets the earlier items win. */
export function bestPetSet(cands: readonly PetCandidate[], ranked: ReadonlyMap<EquipSlot, readonly Ranked[]>, ask: SetAsk): PetPick[] {
  const { slots, mode, ctx } = ask
  const needed = (slot: EquipSlot): PetCandidate[] => (ranked.get(slot) ?? []).filter((r) => r.behind < slots).map((r) => r.cand)
  const worth = (row: GearRow): number => (mode === 'tank' ? itemValue(row, 'tank', ctx) : damagePercent(row))
  const keep = new Set(EQUIP_SLOTS.filter((s) => !isHand(s)).flatMap(needed))
  const beside = cands.filter((c) => keep.has(c)).sort((a, b) => worth(b.row) - worth(a.row))
  const carriers = [null, ...(mode === 'damage' ? beside.filter((c) => hasteOf(c) > 0) : [])]
  const fills = carriers.map((c) => fillFor(c, beside, { worth, slots, pinned: null }))
  let best: { value: number; hands: Hands; items: PetCandidate[] } | null = null
  const fists = mode === 'damage' ? needed('HANDS').filter((c) => isHandsWeapon(c.row)) : []
  for (const hands of handSets(needed('PRIMARY'), needed('SECONDARY'), slots, fists)) {
    const score = scorer(hands, ask)
    const room = slots - hands.held.length
    fills.forEach((fill, i) => {
      if (fill.haste > 0 && room === 0) return
      const bar = (best?.value ?? -Infinity) + EPS
      const valueOf = (f: Fill): number => score(f.sums[Math.min(room, f.items.length)], room > 0 ? f.haste : 0)
      if (valueOf(fill) <= bar) return
      // The hands' own item may be in the fill as well: fill again without it (the sum above was then at least the true one).
      const carrier = carriers[i]
      if (hands.shared && carrier !== null && hands.held.includes(carrier)) return
      const own = hands.shared ? fillFor(carrier, beside.filter((c) => !hands.held.includes(c)), { worth, slots, pinned: hands.pinned }) : fill
      const value = valueOf(own)
      if (value > bar) best = { value, hands, items: own.items.slice(0, room) }
    })
  }
  const found = best as { hands: Hands; items: PetCandidate[] } | null
  return found === null ? [] : placedPicks(found.hands, found.items)
}
