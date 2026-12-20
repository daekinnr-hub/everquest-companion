// pets/petProcs.ts: which proc a copy carries, and which owned Proc Exaltations the pet can fire.
//
// A proc is per copy and can be swapped (owner, 2026-12-04): an item's own proc is its
// "<Item> (Exaltation)", and the live proc is whatever exaltation sits in the copy's Proc socket.
// The inventory dump lists a socketed exaltation under its host as `<host location>-Slot10` (socket index
// 10 is Proc, planner/inventorySlots.ts SOCKET_TYPE_OF_INDEX), so for the player's own copies the
// live proc is known. `/pet inventory check` prints names and +N only, so a copy on the pet keeps
// its base proc, worded as such. The owner's use case: "That's the reason i switch it out, because
// my pet is only 46".

import type { CarryRow } from '../carryAll'
import { itemBaseName } from '../itemStats'
import { parseItemName } from '../outputs/inventory'
import { SOCKET_TYPE_OF_INDEX } from '../planner/inventorySlots'
import type { GearRow } from '../planner/gear'
import { compareProcs, type ProcWorthOf } from './petProcWorth'

/** A copy's proc: the effect, its level, and whether it is the socketed (known) one. */
export interface PetProc {
  /** the exaltation's item name ("Earthen Blade"), or the item's own name for a base proc */
  exaltation: string
  effect: string
  reqLevel: number | undefined
  socketed: boolean
}

const PROC_SOCKET = Number(Object.entries(SOCKET_TYPE_OF_INDEX).find(([, t]) => t === 'Proc')?.[0] ?? 10)
const SOCKET_RE = /^(.*)-Slot(\d+)$/

function combatEffect(row: GearRow | undefined): { effect: string; reqLevel: number | undefined } | null {
  const e = row?.effects.find((x) => x.kind === 'combat')
  return e === undefined ? null : { effect: e.name, reqLevel: e.reqLevel }
}

const rowOfExaltation = (name: string, byKey: ReadonlyMap<string, GearRow>): GearRow | undefined => byKey.get(itemBaseName(parseItemName(name).base).toLowerCase())

// ---- which item an exaltation row sits in --------------------------------------------------------------

/** A socketed exaltation's seat: the host item's dump row, its location token and the socket index. */
export interface SocketSeat {
  location: string
  index: number
  host: CarryRow
}

/**
 * The rows that can carry sockets, by location: an item the gear index places in a slot. A bag is
 * not one, so a loose exaltation in bag slot 7 to 10 (`Bank1-Slot8`) is not read as that bag's socket,
 * which a bare `-SlotN` test would do. A location can name two cells (the dump writes `Ear`,
 * `Wrist`, `Fingers` and `Any Slot` twice), so each keeps its rows in dump order.
 */
function hostRows(carry: readonly CarryRow[], byKey: ReadonlyMap<string, GearRow>): Map<string, CarryRow[]> {
  const out = new Map<string, CarryRow[]>()
  for (const c of carry) {
    if (parseItemName(c.name).exaltation || (rowOfExaltation(c.name, byKey)?.slots.length ?? 0) === 0) continue
    out.set(c.location, [...(out.get(c.location) ?? []), c])
  }
  return out
}

/** A socket row follows its host in the dump: the nearest host row above it with that location. */
function hostAbove(rows: readonly CarryRow[] | undefined, line: number): CarryRow | undefined {
  let best: CarryRow | undefined
  for (const r of rows ?? []) if (r.line < line && (best === undefined || r.line > best.line)) best = r
  return best
}

/**
 * The seat finder for one dump: a row's host item and socket, or null when the row sits in no item
 * (loose in a bag slot, the bank, Exaltations storage). Only an exaltation nested under an item is socketed.
 */
export function socketSeats(carry: readonly CarryRow[], byKey: ReadonlyMap<string, GearRow>): (c: CarryRow) => SocketSeat | null {
  const hosts = hostRows(carry, byKey)
  return (c) => {
    const m = SOCKET_RE.exec(c.location)
    const host = m ? hostAbove(hosts.get(m[1]), c.line) : undefined
    return m && host ? { location: m[1], index: Number(m[2]), host } : null
  }
}

/** Host dump line -> the proc exaltation socketed in it, from the dump's `-Slot10` rows under an item. */
export function socketedProcExaltations(carry: readonly CarryRow[], byKey: ReadonlyMap<string, GearRow>): Map<number, string> {
  const seatOf = socketSeats(carry, byKey)
  const out = new Map<number, string>()
  for (const c of carry) {
    const p = parseItemName(c.name)
    const seat = p.exaltation ? seatOf(c) : null
    if (seat !== null && seat.index === PROC_SOCKET) out.set(seat.host.line, p.base)
  }
  return out
}

/** The live proc when an exaltation is socketed, else the item's own (base) proc, else null. */
export function procOfCopy(row: GearRow, exaltation: string | undefined, byKey: ReadonlyMap<string, GearRow>): PetProc | null {
  if (exaltation !== undefined) {
    const e = combatEffect(rowOfExaltation(exaltation, byKey))
    if (e !== null) return { exaltation, ...e, socketed: true }
  }
  const own = combatEffect(row)
  return own === null ? null : { exaltation: row.name, ...own, socketed: false }
}

/** One owned Proc Exaltation: what it fires, at what level, and where it is. */
export interface OwnedProcExaltation {
  name: string
  effect: string
  reqLevel: number | undefined
  location: string
  lane: string
  /** socketed in another item (moving it means taking it out there); a loose exaltation in a bag slot is free */
  inUse: boolean
}

/** Every `(Exaltation)` copy in storage whose donor item has a combat proc. */
export function ownedProcExaltations(carry: readonly CarryRow[], byKey: ReadonlyMap<string, GearRow>): OwnedProcExaltation[] {
  const seatOf = socketSeats(carry, byKey)
  const out: OwnedProcExaltation[] = []
  for (const c of carry) {
    const p = parseItemName(c.name)
    if (!p.exaltation) continue
    const e = combatEffect(rowOfExaltation(c.name, byKey))
    if (e === null) continue
    out.push({ name: p.base, ...e, location: c.location, lane: c.lane, inUse: seatOf(c) !== null })
  }
  return out
}

/**
 * The exaltations the pet can fire (required level at or under the pet's), best first: by what the proc
 * does for the pet (petProcWorth.ts), then the higher required level, then spare before in use, then name.
 */
export function procSwapsFor(exaltations: readonly OwnedProcExaltation[], petLevel: number, worthOf: ProcWorthOf): OwnedProcExaltation[] {
  return exaltations
    .filter((g) => (g.reqLevel ?? 0) <= petLevel)
    .sort((a, b) => compareProcs(worthOf, { name: a.effect, reqLevel: a.reqLevel }, { name: b.effect, reqLevel: b.reqLevel }) || Number(a.inUse) - Number(b.inUse) || a.name.localeCompare(b.name))
}

/** A proc the pet is too low for. */
export function procTooHigh(proc: PetProc | null, petLevel: number | null): boolean {
  return proc?.reqLevel !== undefined && petLevel !== null && proc.reqLevel > petLevel
}

/** A pet copy as the refusal reader needs it: where it is worn, its proc. */
interface WornWeapon {
  slot: string | null
  candidate: { id: string; proc: PetProc | null } | null
}

/**
 * The pet's weapons the game's `Your pet's will is not sufficient to command its weapon.` is about
 * (engine `pet_gear.rs`, `refusedAt`: its first such line since the newest check or summon), or none
 * when the game said nothing since the check (`checkAt`). The line names no weapon: a weapon whose
 * proc our data says is too high is the one; when none is, every pet weapon with a proc is (a swapped
 * proc, or data the game does not agree with).
 */
export function refusedProcIds(worn: readonly WornWeapon[], petLevel: number | null, refusedAt: number | undefined, checkAt: number | null): Set<string> {
  const out = new Set<string>()
  if (refusedAt === undefined || checkAt === null || refusedAt < checkAt) return out
  const weapons = worn.flatMap((w) => (w.candidate !== null && w.candidate.proc !== null && (w.slot === 'PRIMARY' || w.slot === 'SECONDARY') ? [w.candidate] : []))
  const high = weapons.filter((c) => procTooHigh(c.proc, petLevel))
  for (const c of high.length > 0 ? high : weapons) out.add(c.id)
  return out
}
