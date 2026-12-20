// pets/petSockets.ts: what sits in the sockets of the PET's items. `/pet inventory check` prints only
// names and +N, and `/outputfile inventory` has no pet location, so the app cannot see them by
// itself. Two ways in (owner, 2026-12-05: "Let the app note them, or ask them to put them in the
// same bag, and do the output before/after they are in the bag?"):
//
// 1. THE BAG READOUT. The player takes the pet's items back into one empty bag, types /outputfile
//    inventory, gives them back, types /pet inventory check. The items in that bag are matched by
//    name and +N against the pet's last check, and each match's socket rows (the dump writes an exaltation
//    under its host as `<bag>-Slot<n>-Slot7..10`, an Empty row for an empty socket, which carryAll
//    drops) are recorded as the pet's, stamped with the export's time. Other items in the bag are
//    ignored; a pet item not found stays unknown. A readout replaces the whole record.
// 2. A NOTE BY HAND, per socket ("noted by you"), until a later readout replaces it.
//
// The readout also happens BY ITSELF (owner, 2026-12-06: "If the user does the trick to figure out
// the exaltation on the item, use it"; he did the four steps and nothing was recorded, because the
// record waited for a click on "Read the bag"). `autoReadoutDue`: the newest export has one bag that
// holds every item of the pet's check and nothing else, newer than the record and every note.
//
// The record is kept per character by the renderer (`eq.pets.sockets.<server>.<name>`). petPlan's
// `petWornRows` puts it on the pet's copies, so Exaltations and Best gear's proc lines use it. Until
// the next export, the readout's export still shows the pet's items in the bag: `withoutPetCopies`
// keeps them out of storage and the exaltations you own, so the pet's own exaltation is never offered to itself.

import type { CarryRow } from '../carryAll'
import type { PetGearRead } from '../characterTypes'
import { EXALTATION_SLOT_TYPES, itemBaseName } from '../itemStats'
import { parseItemName } from '../outputs/inventory'
import { SOCKET_TYPE_OF_INDEX } from '../planner/inventorySlots'
import { socketTypeOf } from '../planner/normalize'
import type { GearRow } from '../planner/gear'
import type { PetSocketKind } from './petExalt'
import { procOfCopy, type PetProc } from './petProcs'

export type SocketSource = 'bag' | 'you'

/** One socket of one pet item, as read from a bag or noted by hand. */
export interface PetSocketEntry {
  /** the pet item as the check names it, +N kept ("Fangol +10") */
  item: string
  /** which copy of that name in the check, 0 for the first (two of one ring) */
  nth: number
  kind: PetSocketKind
  /**
   * the exaltation's donor name ("Earthen Blade"), or null: the socket is empty. STORED NAME, kept as `exaltation`: saved
   * records (`eq.pets.sockets.<server>.<name>`) carry it, so the 2026-12-18 rename to "exaltation" left it alone.
   */
  gem: string | null
  by: SocketSource
  /** the readout's export time, or when the note was made (ms) */
  at: number
}

/** What the app knows of the pet's sockets, for one character. */
export interface PetSocketRecord {
  /** the newest bag readout's export time, or null when there are only notes */
  readAt: number | null
  /** the bag that readout read, as the dump names it ("General 9") */
  bag: string | null
  /** the check's items that bag did not hold: left unknown */
  missing: string[]
  /** the bag copies the readout matched (the pet's own items, given back in step 3) */
  took: TookCopy[]
  entries: PetSocketEntry[]
  /** the app read the bag by itself from your export, without a click (`autoReadoutDue`) */
  auto?: boolean
}

/** A bag copy a readout matched to a pet item: its dump location and the pet item's name. */
export interface TookCopy {
  location: string
  item: string
}

const KINDS: readonly PetSocketKind[] = ['Focus', 'Click', 'Worn', 'Proc']
const isKind = (k: unknown): k is PetSocketKind => typeof k === 'string' && (KINDS as readonly string[]).includes(k)

function sanitizeEntry(raw: unknown): PetSocketEntry | null {
  if (raw === null || typeof raw !== 'object') return null
  const e = raw as Record<string, unknown>
  const ok = typeof e.item === 'string' && typeof e.nth === 'number' && isKind(e.kind) && (e.gem === null || typeof e.gem === 'string') && (e.by === 'bag' || e.by === 'you') && typeof e.at === 'number'
  return ok ? { item: e.item as string, nth: e.nth as number, kind: e.kind as PetSocketKind, gem: e.gem as string | null, by: e.by as SocketSource, at: e.at as number } : null
}

const isTook = (t: unknown): t is TookCopy => typeof t === 'object' && t !== null && typeof (t as TookCopy).location === 'string' && typeof (t as TookCopy).item === 'string'

/** Where one character's socket record is kept (renderer localStorage): `eq.pets.sockets.<server>.<name>`, the name the primary's (characterAliases `aliasKeys`). */
export const petSocketsKey = (server: string, name: string): string => `eq.pets.sockets.${server}.${name}`

/** A stored record, or null when it is missing or not one. */
export function sanitizePetSockets(raw: unknown): PetSocketRecord | null {
  if (raw === null || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (!Array.isArray(o.entries)) return null
  const entries = (o.entries as unknown[]).flatMap((e) => sanitizeEntry(e) ?? [])
  const missing = Array.isArray(o.missing) ? (o.missing as unknown[]).filter((m): m is string => typeof m === 'string') : []
  const took = Array.isArray(o.took) ? (o.took as unknown[]).filter(isTook) : []
  const rec: PetSocketRecord = { readAt: typeof o.readAt === 'number' ? o.readAt : null, bag: typeof o.bag === 'string' ? o.bag : null, missing, took, entries }
  return o.auto === true ? { ...rec, auto: true } : rec
}

// ---- the bag readout ---------------------------------------------------------------------------

/** Name and +N, the way a check row and a dump row are matched ("fangol|10"). */
export function copyKey(name: string): string {
  const p = parseItemName(name.trim())
  return `${itemBaseName(p.base).toLowerCase()}|${String(p.tier ?? 0)}`
}

/** An item in a bag slot: `General 9-Slot1`, `Bank3-Slot12`, `SharedBank1-Slot2`. */
const IN_BAG = /^((?:General |Bank|SharedBank)\d+)-Slot\d+$/
const SOCKET_UNDER = /^(.*)-Slot(\d+)$/

const opensAt = (kind: PetSocketKind): number => EXALTATION_SLOT_TYPES.find((s) => s.type === kind)?.unlocksAt ?? 4

/** The bag a dump names in words ("Bag 9", "Bank 3", "Shared bank 1"). */
export function bagWords(bag: string): string {
  const m = /^(General |Bank|SharedBank)(\d+)$/.exec(bag)
  if (m === null) return bag
  return `${m[1] === 'General ' ? 'Bag' : m[1] === 'Bank' ? 'Bank' : 'Shared bank'} ${m[2]}`
}

/** Each bag's items (not exaltations), in dump order. */
function bagItems(carry: readonly CarryRow[]): Map<string, CarryRow[]> {
  const out = new Map<string, CarryRow[]>()
  for (const c of carry) {
    const m = IN_BAG.exec(c.location)
    if (m === null || parseItemName(c.name).exaltation) continue
    out.set(m[1], [...(out.get(m[1]) ?? []), c])
  }
  return out
}

/** One check row with its copy number among rows of the same name. */
interface CheckCopy {
  item: string
  nth: number
  key: string
}

function checkCopies(check: PetGearRead): CheckCopy[] {
  const seen = new Map<string, number>()
  return check.items.map((it) => {
    const key = copyKey(it.name)
    const nth = seen.get(key) ?? 0
    seen.set(key, nth + 1)
    return { item: it.name, nth, key }
  })
}

/** The check's copies matched to a bag's items: the n-th of a name to the n-th in the bag. */
function matchBag(copies: readonly CheckCopy[], items: readonly CarryRow[]): Map<CheckCopy, CarryRow> {
  const free = [...items]
  const out = new Map<CheckCopy, CarryRow>()
  for (const c of copies) {
    const i = free.findIndex((r) => copyKey(r.name) === c.key)
    if (i < 0) continue
    out.set(c, free[i])
    free.splice(i, 1)
  }
  return out
}

/** The bag holding most of the pet's items; on a tie the one with fewer other items ("one empty bag"), then the first. */
function pickBag(copies: readonly CheckCopy[], bags: ReadonlyMap<string, CarryRow[]>): { bag: string; hits: Map<CheckCopy, CarryRow>; others: number } | null {
  let best: { bag: string; hits: Map<CheckCopy, CarryRow>; others: number } | null = null
  for (const [bag, items] of bags) {
    const hits = matchBag(copies, items)
    const others = items.length - hits.size
    if (hits.size === 0) continue
    if (best === null || hits.size > best.hits.size || (hits.size === best.hits.size && others < best.others)) best = { bag, hits, others }
  }
  return best
}

/** The exaltations under one bag item, by socket kind (a socket with no row is empty). */
function exaltationsUnder(host: CarryRow, carry: readonly CarryRow[]): Map<PetSocketKind, string> {
  const out = new Map<PetSocketKind, string>()
  for (const c of carry) {
    const m = SOCKET_UNDER.exec(c.location)
    const kind = m?.[1] === host.location ? SOCKET_TYPE_OF_INDEX[Number(m[2])] : undefined
    const p = parseItemName(c.name)
    if (kind !== undefined && p.exaltation) out.set(kind, p.base)
  }
  return out
}

/** What a readout of the newest export would record, or did. */
export interface BagReadout {
  /** the bag read, as the dump names it, or null when no bag holds a pet item */
  bag: string | null
  /** the check's items found in that bag */
  found: string[]
  /** the check's items not in it: left unknown */
  missing: string[]
  /** the bag copies matched to the pet's items */
  took: TookCopy[]
  entries: PetSocketEntry[]
  /** the bag's items that are none of the pet's */
  others: number
}

/**
 * Match the pet's last check against the bags of the newest inventory export (`at`: the export's
 * time). Every open socket of a matched item is recorded: its exaltation, or empty. A closed socket (the
 * item's +N below it) is left out: its effect is built in.
 */
export function bagReadout(check: PetGearRead | null, carry: readonly CarryRow[], at: number): BagReadout {
  const copies = check === null ? [] : checkCopies(check)
  const got = pickBag(copies, bagItems(carry))
  if (got === null) return { bag: null, found: [], missing: copies.map((c) => c.item), took: [], entries: [], others: 0 }
  const entries: PetSocketEntry[] = []
  for (const [copy, host] of got.hits) {
    const tier = parseItemName(host.name).tier ?? 0
    const exaltations = exaltationsUnder(host, carry)
    for (const kind of KINDS) if (tier >= opensAt(kind)) entries.push({ item: copy.item, nth: copy.nth, kind, gem: exaltations.get(kind) ?? null, by: 'bag', at })
  }
  const took = [...got.hits].map(([copy, host]) => ({ location: host.location, item: copy.item }))
  return { bag: got.bag, found: copies.filter((c) => got.hits.has(c)).map((c) => c.item), missing: copies.filter((c) => !got.hits.has(c)).map((c) => c.item), took, entries, others: got.others }
}

/** A readout as the record: it replaces whatever was there, notes by hand included. `auto`: read without a click. */
export function recordOfReadout(r: BagReadout, at: number, auto = false): PetSocketRecord {
  const rec: PetSocketRecord = { readAt: at, bag: r.bag, missing: r.missing, took: r.took, entries: r.entries }
  return auto ? { ...rec, auto: true } : rec
}

/**
 * Should the app keep this readout of the newest export by itself? Only when it is the guided trick
 * beyond doubt: one bag holds EVERY item of the pet's check and nothing else (step 1's "one empty
 * bag"), and the export is newer than the record's readout and every note by hand, so a player's
 * later note is never overwritten. A spare copy of one pet item sitting in a bag among other things
 * is not read.
 */
export function autoReadoutDue(rec: PetSocketRecord | null, r: BagReadout, exportAt: number | null): boolean {
  if (exportAt === null || r.bag === null || r.found.length === 0 || r.missing.length > 0 || r.others > 0) return false
  if (rec === null) return true
  return exportAt > (rec.readAt ?? -Infinity) && rec.entries.every((e) => e.at < exportAt)
}

/**
 * The export's rows without the pet's own items. While the newest export is the readout's own
 * (`exportAt` equals `readAt`), the copies it matched in the bag are the pet's (given back in step 3),
 * not storage, as long as the pet's check still names them; their socket rows go with them. Any
 * other export is returned as it is.
 */
export function withoutPetCopies(carry: readonly CarryRow[], rec: PetSocketRecord | null, exportAt: number | null, check: PetGearRead | null): readonly CarryRow[] {
  if (exportAt === null || rec?.readAt !== exportAt) return carry
  const onPet = new Set((check?.items ?? []).map((i) => copyKey(i.name)))
  const gone = rec.took.filter((t) => onPet.has(copyKey(t.item))).map((t) => t.location)
  if (gone.length === 0) return carry
  return carry.filter((c) => !gone.some((g) => c.location === g || c.location.startsWith(`${g}-Slot`)))
}

// ---- notes by hand -----------------------------------------------------------------------------

/** One socket of one pet copy. */
export interface SocketRef {
  item: string
  nth: number
  kind: PetSocketKind
}

const sameSocket = (e: SocketRef, r: SocketRef): boolean => e.kind === r.kind && e.nth === r.nth && copyKey(e.item) === copyKey(r.item)

/** Note what sits in one socket (`exaltation` null: empty), in place of what the record said there. */
export function noteSocket(rec: PetSocketRecord | null, ref: SocketRef, exaltation: string | null, at: number): PetSocketRecord {
  const base = rec ?? { readAt: null, bag: null, missing: [], took: [], entries: [] }
  const name = exaltation === null ? null : exaltation.replace(/\s*\(Exaltation\)\s*$/i, '').trim()
  return { ...base, entries: [...base.entries.filter((e) => !sameSocket(e, ref)), { ...ref, gem: name === '' ? null : name, by: 'you', at }] }
}

/** Forget what the record says of one socket: it reads unknown again. */
export function forgetSocket(rec: PetSocketRecord | null, ref: SocketRef): PetSocketRecord | null {
  if (rec === null) return null
  return { ...rec, entries: rec.entries.filter((e) => !sameSocket(e, ref)) }
}

// ---- the record on a pet copy ------------------------------------------------------------------

/** One socket the record knows, with the exaltation's item data when ours has it. */
export interface NotedSocket {
  exaltation: string | null
  row: GearRow | undefined
  by: SocketSource
  at: number
}

export type NotedSockets = Partial<Record<PetSocketKind, NotedSocket>>

/** A pet copy's place in the record: which copy of its name, and what the record knows of its sockets. */
export interface PetCopySockets {
  nth: number
  noted: NotedSockets
}

/** What the record knows of one pet copy's sockets. */
export function notedSocketsFor(rec: PetSocketRecord | null, item: string, nth: number, byKey: ReadonlyMap<string, GearRow>): NotedSockets {
  const out: NotedSockets = {}
  if (rec === null) return out
  const key = copyKey(item)
  for (const e of rec.entries) {
    if (e.nth !== nth || copyKey(e.item) !== key) continue
    out[e.kind] = { exaltation: e.gem, row: e.gem === null ? undefined : byKey.get(itemBaseName(e.gem).toLowerCase()), by: e.by, at: e.at }
  }
  return out
}

/**
 * The proc a pet copy fires when the record knows its Proc socket: the exaltation's, none when the socket
 * is empty, or a name ours does not know. Undefined when the record says nothing of it.
 */
export function notedProc(row: GearRow, noted: NotedSockets | undefined, byKey: ReadonlyMap<string, GearRow>): PetProc | null | undefined {
  const s = noted?.Proc
  if (s === undefined) return undefined
  if (s.exaltation === null) return null
  const fires = s.row?.effects.some((e) => e.kind === 'combat') ?? false
  return fires ? procOfCopy(row, s.exaltation, byKey) : { exaltation: s.exaltation, effect: 'not in the item data', reqLevel: undefined, socketed: true }
}

/**
 * The record says this copy's Proc socket is empty while the item has a proc of its own: the line
 * that says "none" replaces the base proc it would otherwise show. An item with no proc of its own
 * says nothing (a shoulder's empty Proc socket is no news).
 */
export function procEmptied(cand: { row: GearRow; sockets?: PetCopySockets }): boolean {
  return cand.sockets?.noted.Proc?.exaltation === null && cand.row.effects.some((e) => e.kind === 'combat')
}

/** The donor names our item data has for one socket kind, for the note's pick list. */
export function exaltNamesFor(rows: readonly GearRow[], kind: PetSocketKind): string[] {
  const want = kind.toLowerCase()
  const names = new Set<string>()
  for (const r of rows) if (r.effects.some((e) => socketTypeOf(e.kind) === want)) names.add(r.name)
  return [...names].sort((a, b) => a.localeCompare(b))
}
