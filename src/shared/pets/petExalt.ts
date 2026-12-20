// pets/petExalt.ts: the Pets tab's Exaltations section: each pet item's sockets, what sits in them
// where the app can know it, and the exaltations (exaltations) the character owns, with where each is.
// The advice over them is petExaltAdvice.ts; the exaltations to go get, petExaltWish.ts.
//
// GAME FACTS (the owner's tests and item windows, 2026-12-04):
// - An item's proc lives in its Proc Exaltation socket and is itself an item: "Fangol (Exaltation)",
//   Combat Effect Fangol's Breath, Req Level 50. The owner swapped "Earthen Blade (Exaltation)"
//   (Haste, Req Level 25) into Fangol +10 because the pet is level 46. Fangol +10 also holds the Worn
//   Exaltation "Razing Sword of Skarlon"; Sode of Empowerment +6 shows "Click Exaltation: Refugee
//   Shroud" and "3 empty slots".
// - Sockets open with the item's +N (itemStats EXALTATION_SLOT_TYPES, wiki "Exaltations"): Focus +1,
//   Click +2, Worn +3, Proc +4. From then on an item's own effect sits in its socket as an exaltation: the
//   owner's dump has Razing Sword of Skarlon +3 holding its own exaltation in Worn and Eye of Innoruuk +7
//   its own in Click. Below that +N the effect is built in and cannot be swapped.
// - What sits in each socket of the PLAYER's copies is in `/outputfile inventory`: an exaltation row under
//   its host, `<host location>-Slot7..10` (7 Focus, 8 Click, 9 Worn, 10 Proc), an Empty row when the
//   socket is empty (carryAll drops Empty rows, so no exaltation row means empty). `/pet inventory check`
//   prints only names and +N, so the pet's sockets are unknown until a bag readout or a note by hand
//   records them (petSockets.ts; the pet's copies carry that record as `cand.sockets`).
// - Procs need the pet's level. Pet stats count except CHA (petScore.ts). NOT VERIFIED: whether worn,
//   focus or click exaltations on pet gear help the pet. Shown (owner's ruling): worn stat effects as
//   helping, focus as "likely helps you, not the pet (unverified)", click as no use on a pet unless
//   proven. The in-game checks that settle each are in plans/2026-12-04-pets-tab.md "Open tests".

import type { CarryRow } from '../carryAll'
import { EXALTATION_SLOT_TYPES, itemBaseName } from '../itemStats'
import { parseItemName } from '../outputs/inventory'
import { SOCKET_TYPE_OF_INDEX } from '../planner/inventorySlots'
import { socketTypeOf } from '../planner/normalize'
import type { GearEffect, GearRow } from '../planner/gear'
import type { EquipSlot } from '../planner/types'
import { currentPicks, petPlan, planPool, placeText, wornCandidates, type PetCandidate, type PetPick, type PetWearRule, type PetWornRow } from './petPlan'
import { socketSeats, type SocketSeat } from './petProcs'
import type { PetMode, PetScoreContext } from './petScore'
import type { NotedSocket } from './petSockets'

export type PetSocketKind = 'Focus' | 'Click' | 'Worn' | 'Proc'

/** The item window's order. */
export const PET_SOCKET_KINDS: readonly PetSocketKind[] = ['Focus', 'Click', 'Worn', 'Proc']

const KIND_OF_INDEX = new Map<number, PetSocketKind>(Object.entries(SOCKET_TYPE_OF_INDEX).map(([i, k]) => [Number(i), k]))

/** The +N a socket opens at (Focus +1, Click +2, Worn +3, Proc +4). */
export function socketOpensAt(kind: PetSocketKind): number {
  return EXALTATION_SLOT_TYPES.find((s) => s.type === kind)?.unlocksAt ?? 4
}

/** The donor's effect for one socket kind: an exaltation gives the line of the socket it sits in. */
export function exaltationEffect(row: GearRow | undefined, kind: PetSocketKind): GearEffect | null {
  const want = kind.toLowerCase()
  return row?.effects.find((e) => socketTypeOf(e.kind) === want) ?? null
}

const rowOf = (name: string, byKey: ReadonlyMap<string, GearRow>): GearRow | undefined => byKey.get(itemBaseName(parseItemName(name).base).toLowerCase())

// ---- the exaltations you own ------------------------------------------------------------------------

/** The item a socketed exaltation sits in. */
export interface ExaltationHost {
  location: string
  /** the host's dump line: two cells can share a location token (`Ear`, `Any Slot`) */
  line: number
  item: string
  kind: PetSocketKind
  /** the host is gear you wear now: moving the exaltation takes it off you */
  worn: boolean
}

/** One physical exaltation in the character's own storage. */
export interface OwnedPetExaltation {
  /** unique per copy (`exaltation:<dump line>`) */
  id: string
  /** the donor item's name ("Earthen Blade") */
  name: string
  row: GearRow | undefined
  /** where it is, in words */
  where: string
  /** null when loose: a bag, the bank, Exaltations storage */
  host: ExaltationHost | null
}

const BAG_ROW = /^(General |Bank|SharedBank)(\d+)-Slot(\d+)$/
const BAG_WORD: Readonly<Record<string, string>> = { 'General ': 'Bag', Bank: 'Bank', SharedBank: 'Shared bank' }
/** The lanes that are the character's own storage (petPlan's storage lanes). */
const OWN_LANES = new Set(['worn', 'bags', 'bank', 'keyring'])

/** The item an exaltation sits in (petProcs `socketSeats`: a bag is no host), or null when it is loose. */
function exaltationHost(seat: SocketSeat | null): ExaltationHost | null {
  const kind = seat ? KIND_OF_INDEX.get(seat.index) : undefined
  if (seat === null || kind === undefined) return null
  return { location: seat.location, line: seat.host.line, item: seat.host.name, kind, worn: seat.host.lane === 'worn' }
}

function exaltationWhere(c: CarryRow, host: ExaltationHost | null): string {
  if (host) return `${placeText({ location: host.location, lane: c.lane })}, ${host.kind.toLowerCase()} socket of ${host.item}`
  const bag = BAG_ROW.exec(c.location)
  return bag ? `${BAG_WORD[bag[1]]} ${bag[2]}, slot ${bag[3]}` : placeText(c)
}

/** Every `(Exaltation)` copy in the character's own storage, socketed or loose. */
export function ownedPetExaltations(carry: readonly CarryRow[], byKey: ReadonlyMap<string, GearRow>): OwnedPetExaltation[] {
  const seatOf = socketSeats(carry, byKey)
  const out: OwnedPetExaltation[] = []
  for (const c of carry) {
    const p = parseItemName(c.name)
    if (!p.exaltation || !OWN_LANES.has(c.lane)) continue
    const host = exaltationHost(seatOf(c))
    out.push({ id: `gem:${String(c.line)}`, name: p.base, row: rowOf(c.name, byKey), where: exaltationWhere(c, host), host })
  }
  return out
}

/** The exaltations not in force on you: loose, or socketed in gear you do not wear (the pet's wanted
 *  focus spends only these, pets/petWanted.ts). */
export function exaltationsOffYou(exaltations: readonly OwnedPetExaltation[]): OwnedPetExaltation[] {
  return exaltations.filter((g) => g.host?.worn !== true)
}

// ---- each pet item's sockets -------------------------------------------------------------------

export type SocketContent =
  | { state: 'exaltation'; exaltation: OwnedPetExaltation }
  | { state: 'empty' }
  /** the pet's copy (its check names no exaltations), or a key ring copy (the dump lists no sockets there) */
  | { state: 'unknown' }
  /** the pet's copy, as a bag readout or a note by hand recorded it (`exaltation` null: empty) */
  | ({ state: 'noted' } & NotedSocket)
  /** the item's +N is below the socket's: its own effect, if any, is built in */
  | { state: 'closed'; opensAt: number }

export interface PetSocket {
  kind: PetSocketKind
  content: SocketContent
  /** the item's own effect of this kind: what an unknown socket holds unless swapped, or a closed one's built-in effect */
  own: GearEffect | null
}

/** One pet item with its four sockets. */
export interface PetExaltItem {
  /** the pet slot number, as Best gear numbers them */
  order: number
  slot: EquipSlot
  cand: PetCandidate
  tier: number
  sockets: PetSocket[]
  /** the sockets come from your inventory dump (false: the pet's copy or a key ring copy) */
  known: boolean
}

function socketOf(kind: PetSocketKind, tier: number, here: readonly OwnedPetExaltation[] | null, cand: PetCandidate): PetSocket {
  const own = exaltationEffect(cand.row, kind)
  const opensAt = socketOpensAt(kind)
  if (tier < opensAt) return { kind, content: { state: 'closed', opensAt }, own }
  const noted = cand.onPet ? cand.sockets?.noted[kind] : undefined
  if (here === null) return { kind, content: noted ? { state: 'noted', ...noted } : { state: 'unknown' }, own }
  const g = here.find((x) => x.host?.kind === kind)
  return { kind, content: g ? { state: 'exaltation', exaltation: g } : { state: 'empty' }, own }
}

/** The pet items with their sockets, read from the dump where it can say. */
export function petExaltItems(picks: readonly PetPick[], carry: readonly CarryRow[], exaltations: readonly OwnedPetExaltation[]): PetExaltItem[] {
  const byId = new Map(carry.map((c) => [`inv:${String(c.line)}`, c]))
  const inHost = new Map<number, OwnedPetExaltation[]>()
  for (const g of exaltations) if (g.host) inHost.set(g.host.line, [...(inHost.get(g.host.line) ?? []), g])
  return picks.map((p, i) => {
    const c = byId.get(p.cand.id)
    const known = c !== undefined && c.lane !== 'keyring'
    const tier = parseItemName(p.cand.label).tier ?? 0
    const here = known ? (inHost.get(c.line) ?? []) : null
    return { order: i + 1, slot: p.slot, cand: p.cand, tier, sockets: PET_SOCKET_KINDS.map((k) => socketOf(k, tier, here, p.cand)), known }
  })
}

/** What a socket gives now: the exaltation's line, or the item's own; `sure` is false where the app cannot see the socket. */
export function socketEffect(s: PetSocket): { effect: GearEffect | null; sure: boolean } {
  switch (s.content.state) {
    case 'exaltation':
      return { effect: exaltationEffect(s.content.exaltation.row, s.kind), sure: true }
    case 'empty':
      return { effect: null, sure: true }
    case 'unknown':
      return { effect: s.own, sure: false }
    case 'noted':
      // A name our item data lacks: something is there, what it does is not known.
      return { effect: exaltationEffect(s.content.row, s.kind), sure: s.content.exaltation === null || s.content.row !== undefined }
    case 'closed':
      return { effect: s.own, sure: true }
  }
}

// ---- which pet items: what the pet wears, and Best gear's picks ---------------------------------

export interface PetPicksInput {
  worn: readonly PetWornRow[]
  storage: readonly PetCandidate[]
  rule: PetWearRule
  includeWorn: boolean
  slots: number
  mode: PetMode
  ctx: PetScoreContext
}

/** The pet's current used items and Best gear's picks: the one plan PetsPlan draws and Exaltations reads. */
export interface BestGearPlan {
  current: PetPick[]
  picks: PetPick[]
}

/** Best gear's picks the pet does not wear yet: the Exaltations section's recommendations, shown apart. */
export function picksToGive(picks: readonly PetPick[]): PetPick[] {
  return picks.filter((p) => !p.cand.onPet)
}

/** Best gear's plan: the climb from the pet's current gear over everything the pet can use. */
export function bestGearPlan(input: PetPicksInput): BestGearPlan {
  const current = currentPicks(input.worn, input.rule, input.slots)
  const pool = planPool(wornCandidates(input.worn), input.storage, input.rule, input.includeWorn)
  return { current, picks: petPlan({ pool, slots: input.slots, mode: input.mode, ctx: input.ctx, current }) }
}

// ---- what each socket kind does on a pet --------------------------------------------------------

export type SocketTone = 'good' | 'bad' | 'muted'

export interface SocketVerdict {
  tone: SocketTone
  text: string
  tip: string
}

/** The words beside a socket's effect: whether it helps the pet (owner's ruling for the unverified kinds). */
export function socketVerdict(kind: PetSocketKind, effect: GearEffect | null, petLevel: number | null): SocketVerdict | null {
  if (effect === null) return null
  if (kind === 'Proc') {
    const need = effect.reqLevel
    if (need === undefined || petLevel === null) return { tone: 'good', text: 'fires', tip: 'A proc fires when the pet is at or above its required level' }
    return need <= petLevel
      ? { tone: 'good', text: `fires (needs ${String(need)}, pet ${String(petLevel)})`, tip: 'A proc fires when the pet is at or above its required level' }
      : { tone: 'bad', text: `needs ${String(need)}, pet ${String(petLevel)}: does not fire`, tip: 'Swap in a proc the pet can fire (below)' }
  }
  if (kind === 'Worn') return { tone: 'good', text: 'helps if it gives stats', tip: 'Stats count on pets (CHA does not)' }
  if (kind === 'Focus') return { tone: 'muted', text: 'likely helps you, not the pet (unverified)', tip: 'A focus works on your own spells; on pet gear it likely does nothing for the pet' }
  return { tone: 'muted', text: 'no use on a pet (unless proven)', tip: 'A pet does not click items' }
}

/** A socket in words, for its table cell and its sort. */
export function socketText(s: PetSocket): string {
  switch (s.content.state) {
    case 'exaltation': {
      const e = exaltationEffect(s.content.exaltation.row, s.kind)
      return e ? `${s.content.exaltation.name}: ${e.name}` : s.content.exaltation.name
    }
    case 'empty':
      return 'empty'
    case 'unknown':
      return s.own ? `unknown (its own ${s.own.name}, unless swapped)` : 'unknown'
    case 'noted': {
      if (s.content.exaltation === null) return 'empty'
      const e = exaltationEffect(s.content.row, s.kind)
      return e ? `${s.content.exaltation}: ${e.name}` : s.content.exaltation
    }
    case 'closed':
      return s.own ? `built in: ${s.own.name} (socket opens at +${String(s.content.opensAt)})` : `opens at +${String(s.content.opensAt)}`
  }
}
