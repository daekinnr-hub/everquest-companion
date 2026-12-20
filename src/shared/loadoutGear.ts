// shared/loadoutGear.ts — WHAT EACH CLASS LOADOUT HAS EQUIPPED (fork #43, manlaan 2026-12-18: "track which
// loadouts have which gear equipped ... I might delete something one of the other loadouts is using";
// requirements/inventory.md). Pure: no fs, no Electron; main stores it, the Inventory tab reads it.
//
// WHERE A LOADOUT'S GEAR COMES FROM. The game keeps no list of it anywhere a program can read: the
// `<Name>_<server>_LO<n>.ini` files hold each loadout's hot buttons, spell sets and auto skills, the `UI_`
// files its window positions, and the inventory export lists only what is worn NOW (checked 2026-12-18 on the
// owner's install). So the app remembers: every `/outputfile inventory` it reads is kept as a PENDING snapshot of
// the worn slots (main, `noteExport`), with the character's own `/who` row nearest before it (classes and race,
// shared/loadoutWho.ts). The app only READS the export and the log; it writes nothing to the game's files.
//
// THE PLAYER FILES EVERY EXPORT (owner, 2026-12-18, "option D"). The log never prints a loadout swap, so no export
// is filed on a guess: the Inventory tab shows each pending export as a card, pre-selects the likeliest loadout
// (`guessLoadout`: the gear that overlaps most, then the `/who` classes and race, else a new loadout named after the
// classes) and files it only on the player's click. Nothing is tagged from an export until then.
//
// A LOADOUT IS THE PLAYER'S: an id and a name ("Tank", "DPS"), with the classes and race of the `/who` behind its
// last filed export shown beside it. Two loadouts with the same classes stay two.
//
// WARNINGS, never silence: a snapshot's age is always shown, and `staleReason` says when it is older than an
// unfiled export of the same classes or older than the character's stale setting (STALE_DAYS until set); a loadout with no
// export filed says so. The whole feature is marked beta (owner, 2026-12-18: "make sure it's listed as in beta").
//
// The guess and the class check are shared/loadoutGuess.ts.

import { isClassAbbr, MAX_COMBO_SLOTS, type ClassAbbr } from './classCombo'
import { SHEET_SLOTS } from './characterSheet'
import { PRIMARY_ITEM_SECTION, type InventoryDump } from './outputs/inventory'

/** One worn slot of an export: the sheet's cell id (`primary`, `ear1`, …) and the name as the export wrote it. */
export interface GearSlot {
  slot: string
  name: string
}

/** One export's worn slots, at the export file's time (epoch ms: when the PLAYER wrote it). */
export interface GearSnapshot {
  at: number
  slots: GearSlot[]
}

/** The character's own `/who` row: when it was printed, its classes in the row's order, and its race. */
export interface WhoStated {
  at: number
  classes: ClassAbbr[]
  race?: string
  /** not a `/who`: the class detection's classes at the export's time (the card's fallback; never stored) */
  guessed?: true
}

/** An export not filed yet, with the `/who` row nearest before it (absent when the log tail had none). */
export interface PendingExport extends GearSnapshot {
  who?: WhoStated
}

/** A loadout the player named. `snapshot` is its last filed export, null until one is filed. */
export interface Loadout {
  id: string
  name: string
  /** the classes of the `/who` behind its last filed export, in the row's order; empty when none was found */
  classes: ClassAbbr[]
  race?: string
  snapshot: GearSnapshot | null
}

/** One character's memory. */
export interface LoadoutGearState {
  loadouts: Loadout[]
  pending: PendingExport[]
  /**
   * The newest export time ever kept. The export file is read again at every startup and character switch, so
   * without it a loadout or pending export the player dismissed came back on the next read (`noteExport`).
   */
  seen?: number
  /** this character's stale setting in days (owner, 2026-12-18: "Each character is separate"); absent = STALE_DAYS */
  staleDays?: number
}

/** Every character's, by main's `characterId`. */
export type LoadoutGearStore = Record<string, LoadoutGearState>

export const EMPTY_LOADOUT_GEAR: LoadoutGearState = { loadouts: [], pending: [] }

/** Exports kept unfiled, newest first; an older one past it is dropped. */
export const PENDING_CAP = 12
/** Loadouts kept per character (the game's own limit is a handful; this only bounds a damaged file). */
export const LOADOUTS_CAP = 40
/** Characters kept; the longest-unseen one goes first. */
export const CHARACTERS_CAP = 30
/** A snapshot older than this many days is called stale, until the player sets their own (the Loadouts list). */
export const STALE_DAYS = 7
/** The stale setting's bounds, in days. */
export const STALE_DAYS_MIN = 1
export const STALE_DAYS_MAX = 365
const DAY_MS = 86_400_000
const SLOTS_CAP = 40
const NAME_MAX = 40

/** A set of classes as one key, order ignored. */
export const classKey = (classes: readonly string[]): string => [...classes].sort().join('/')
/** Classes as the `/who` row spells them. */
export const classLabel = (classes: readonly string[]): string => classes.join('/')

/** An exaltation's or an ornament's name suffix, as the export writes it. */
const SOCKETED = / \((Exaltation|Ornamentation)\)$/

/** A socket slot is `<cell>/<socket index>` (`head/7`); an item slot is the cell id alone. */
export const isSocketSlot = (slot: string): boolean => slot.includes('/')

/**
 * An export's worn slots at its time: every equipment row of the `Location` table that holds something, by the sheet's
 * cell id (`ear1`, `primary`; a token the sheet has no cell for keeps `<token>#<n>`, as `sheetCells` names it), then
 * each exaltation or ornament socketed in it as `<cell>/<socket>` (owner, 2026-12-18: "everything that is specific to
 * that loadout that is an equiped item like gear or exaltations").
 */
export function wornSnapshot(dump: InventoryDump, at: number): GearSnapshot {
  const slots: GearSlot[] = []
  const seen = new Map<string, number>()
  for (const e of dump.items) {
    if (e.section !== PRIMARY_ITEM_SECTION || e.path.length !== 0 || e.place.kind !== 'equip') continue
    const token = e.place.raw
    const nth = seen.get(token) ?? 0
    seen.set(token, nth + 1)
    if (e.empty) continue
    const cell = SHEET_SLOTS.find((c) => c.token === token && c.nth === nth)?.id ?? `${token}#${String(nth)}`
    slots.push({ slot: cell, name: e.name })
    for (const c of e.children) if (!c.empty && SOCKETED.test(c.name)) slots.push({ slot: `${cell}/${String(c.path[c.path.length - 1] ?? 0)}`, name: c.name })
  }
  return { at, slots }
}

// ---- the normalizers (main validates everything the renderer or a hand-edited file hands it) ----------------

function slotsOf(raw: unknown): GearSlot[] | null {
  if (!Array.isArray(raw)) return null
  const out: GearSlot[] = []
  for (const s of raw.slice(0, SLOTS_CAP)) {
    if (s === null || typeof s !== 'object') continue
    const { slot, name } = s as { slot?: unknown; name?: unknown }
    if (typeof slot === 'string' && slot !== '' && typeof name === 'string' && name.trim() !== '') out.push({ slot, name })
  }
  return out
}

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

export function normalizeSnapshot(raw: unknown): GearSnapshot | null {
  if (raw === null || typeof raw !== 'object') return null
  const { at, slots } = raw as { at?: unknown; slots?: unknown }
  const s = slotsOf(slots)
  return isTime(at) && s !== null ? { at, slots: s } : null
}

/** 1-3 distinct class codes, or null; anything else is refused whole. */
export function normalizeClasses(raw: unknown): ClassAbbr[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_COMBO_SLOTS) return null
  if (new Set(raw).size !== raw.length) return null
  return raw.every(isClassAbbr) ? [...raw] : null
}

/** A loadout's name as typed: trimmed, inner runs of space folded, at most NAME_MAX; null for nothing. */
export function normalizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
  return name === '' ? null : name
}

const raceOf = (raw: unknown): string | undefined => (typeof raw === 'string' && raw.trim() !== '' ? raw.trim().slice(0, NAME_MAX) : undefined)

function normalizeWho(raw: unknown): WhoStated | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const { at, classes, race } = raw as { at?: unknown; classes?: unknown; race?: unknown }
  const ok = normalizeClasses(classes)
  if (!isTime(at) || ok === null) return undefined
  const r = raceOf(race)
  return r === undefined ? { at, classes: ok } : { at, classes: ok, race: r }
}

function normalizePending(raw: unknown): PendingExport | null {
  const snap = normalizeSnapshot(raw)
  if (snap === null) return null
  const who = normalizeWho((raw as { who?: unknown }).who)
  return who === undefined ? snap : { ...snap, who }
}

/** A loadout kept by the first build of this branch (classes and a snapshot, no id or name): named by its classes. */
function legacyLoadout(raw: object, classes: ClassAbbr[]): Loadout | null {
  const snapshot = classes.length > 0 ? normalizeSnapshot(raw) : null
  return snapshot === null ? null : { id: `c:${classKey(classes)}`, name: classLabel(classes), classes, snapshot }
}

function normalizeLoadout(raw: unknown): Loadout | null {
  if (raw === null || typeof raw !== 'object') return null
  const r = raw as { id?: unknown; name?: unknown; classes?: unknown; race?: unknown; snapshot?: unknown }
  const classes = normalizeClasses(r.classes) ?? []
  if (r.id === undefined) return legacyLoadout(raw, classes)
  const name = normalizeName(r.name)
  if (typeof r.id !== 'string' || r.id === '' || name === null) return null
  const race = raceOf(r.race)
  return { id: r.id, name, classes, ...(race === undefined ? {} : { race }), snapshot: normalizeSnapshot(r.snapshot) }
}

const newestFirst = <T extends { at: number }>(list: T[]): T[] => list.sort((a, b) => b.at - a.at)

export function normalizeLoadoutGearState(raw: unknown): LoadoutGearState {
  if (raw === null || typeof raw !== 'object') return EMPTY_LOADOUT_GEAR
  const { loadouts, pending, seen: seenAt, staleDays } = raw as { loadouts?: unknown; pending?: unknown; seen?: unknown; staleDays?: unknown }
  const byId = new Map<string, Loadout>()
  for (const l of Array.isArray(loadouts) ? loadouts : []) {
    const ok = normalizeLoadout(l)
    if (ok !== null && !byId.has(ok.id)) byId.set(ok.id, ok)
  }
  const kept = [...byId.values()].slice(0, LOADOUTS_CAP)
  const filedAt = new Set(kept.flatMap((l) => (l.snapshot === null ? [] : [l.snapshot.at])))
  const times = new Set<number>()
  const waiting: PendingExport[] = []
  for (const p of Array.isArray(pending) ? pending : []) {
    const ok = normalizePending(p)
    if (ok === null || filedAt.has(ok.at) || times.has(ok.at)) continue
    times.add(ok.at)
    waiting.push(ok)
  }
  const days = daysOf(staleDays)
  return withSeen({ loadouts: kept, pending: newestFirst(waiting).slice(0, PENDING_CAP), ...(days === null ? {} : { staleDays: days }) }, seenAt)
}

/** A stale setting within its bounds, or null for anything that is not a number of days. */
function daysOf(raw: unknown): number | null {
  const n = typeof raw === 'number' ? Math.round(raw) : typeof raw === 'string' ? Number.parseInt(raw, 10) : Number.NaN
  return Number.isFinite(n) ? Math.min(STALE_DAYS_MAX, Math.max(STALE_DAYS_MIN, n)) : null
}

/** `seen`: the stored one or the newest export kept, whichever is later; absent while nothing was ever kept. */
function withSeen(kept: LoadoutGearState, raw: unknown): LoadoutGearState {
  const stored = isTime(raw) ? raw : 0
  const newest = Math.max(stored, ...kept.loadouts.map((l) => l.snapshot?.at ?? 0), ...kept.pending.map((p) => p.at))
  return newest > 0 ? { ...kept, seen: newest } : kept
}

export function normalizeLoadoutGearStore(raw: unknown): LoadoutGearStore {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: LoadoutGearStore = {}
  const entries = Object.entries(raw as Record<string, unknown>).filter(([who]) => who !== '')
  // Insertion order is last-written last (`withCharacter`), so the cap keeps the newest characters.
  for (const [who, state] of entries.slice(-CHARACTERS_CAP)) out[who] = normalizeLoadoutGearState(state)
  return out
}

/** The store with one character's state replaced and filed last, so the character cap drops the longest-unseen. */
export function withCharacter(store: LoadoutGearStore, who: string, state: LoadoutGearState): LoadoutGearStore {
  const { [who]: _old, ...rest } = store
  return normalizeLoadoutGearStore({ ...rest, [who]: state })
}

// ---- the moves (each returns the same object when nothing changed, so the caller writes only on a change) ----

/** An export was read: keep it as pending, unless it is no newer than the newest export ever kept (`seen`). */
export function noteExport(state: LoadoutGearState, snap: PendingExport): LoadoutGearState {
  if (snap.at <= (state.seen ?? 0) || state.pending.some((p) => p.at === snap.at)) return state
  return normalizeLoadoutGearState({ ...state, pending: [snap, ...state.pending] })
}

/** Where the player files an export: a loadout they have, or a new one by this name. */
export type FileTarget = { id: string } | { name: string }

/** A new loadout's id: unique in the state, readable in the store. */
function newId(state: LoadoutGearState, at: number): string {
  let id = `l${String(at)}`
  while (state.loadouts.some((l) => l.id === id)) id = `${id}x`
  return id
}

/**
 * File a pending export, on the player's click only. Under a loadout they have, it replaces that loadout's snapshot
 * unless the loadout already holds a NEWER one (then nothing changes: the card offers it disabled). Under a new name
 * it makes the loadout. The loadout takes the export's `/who` classes and race. An `at` that is not pending changes
 * nothing.
 */
export function fileExport(state: LoadoutGearState, at: number, target: FileTarget): LoadoutGearState {
  const snap = state.pending.find((p) => p.at === at)
  if (snap === undefined) return state
  const pending = state.pending.filter((p) => p.at !== at)
  const gear: GearSnapshot = { at: snap.at, slots: snap.slots }
  const who = snap.who === undefined ? {} : { classes: snap.who.classes, ...(snap.who.race === undefined ? {} : { race: snap.who.race }) }
  if ('id' in target) {
    const had = state.loadouts.find((l) => l.id === target.id)
    if (had === undefined || (had.snapshot !== null && had.snapshot.at >= at)) return state
    const next: Loadout = { ...had, ...who, snapshot: gear }
    return normalizeLoadoutGearState({ ...state, loadouts: state.loadouts.map((l) => (l === had ? next : l)), pending })
  }
  const name = normalizeName(target.name)
  if (name === null) return state
  const made: Loadout = { id: newId(state, at), name, classes: [], ...who, snapshot: gear }
  return normalizeLoadoutGearState({ ...state, loadouts: [...state.loadouts, made], pending })
}

/** Name a loadout before any export is filed under it (it says so until one is). */
export function addLoadout(state: LoadoutGearState, rawName: unknown, now: number): LoadoutGearState {
  const name = normalizeName(rawName)
  if (name === null) return state
  return normalizeLoadoutGearState({ ...state, loadouts: [...state.loadouts, { id: newId(state, now), name, classes: [], snapshot: null }] })
}

export function renameLoadout(state: LoadoutGearState, id: string, rawName: unknown): LoadoutGearState {
  const name = normalizeName(rawName)
  const had = state.loadouts.find((l) => l.id === id)
  if (name === null || had === undefined || had.name === name) return state
  return normalizeLoadoutGearState({ ...state, loadouts: state.loadouts.map((l) => (l === had ? { ...l, name } : l)) })
}

/** Set this character's stale days (kept within 1-365); the default needs no stored value. */
export function setStaleDays(state: LoadoutGearState, raw: unknown): LoadoutGearState {
  const days = daysOf(raw)
  if (days === null || days === staleDaysOf(state)) return state
  return normalizeLoadoutGearState({ ...state, staleDays: days })
}

/** Forget a loadout (by id) or dismiss a pending export (by its time). */
export function forgetGear(state: LoadoutGearState, what: { loadout?: string; pending?: number }): LoadoutGearState {
  const loadouts = state.loadouts.filter((l) => l.id !== what.loadout)
  const pending = state.pending.filter((p) => p.at !== what.pending)
  if (loadouts.length === state.loadouts.length && pending.length === state.pending.length) return state
  return normalizeLoadoutGearState({ ...state, loadouts, pending })
}

// ---- the guess, the warnings, the tags -----------------------------------------------------------------------

/**
 * The key an item is matched on across the export and the Inventory tab: its name with its ` +N` (` +0` dropped),
 * lowercased, `*` off. An exaltation or ornament KEEPS its suffix: `X (Exaltation)` is the exaltation, never the item
 * `X` it is named after, so a spare exaltation never reads as the worn item (nor the item as the exaltation).
 */
export function gearItemKey(name: string): string {
  let base = name.trim()
  const socketed = SOCKETED.exec(base)
  if (socketed !== null) base = base.slice(0, socketed.index)
  if (base.endsWith('*')) base = base.slice(0, -1)
  const tier = / \+(\d+)$/.exec(base)
  const n = tier === null ? 0 : Number.parseInt(tier[1], 10)
  if (tier !== null) base = base.slice(0, tier.index)
  return `${n === 0 ? base : `${base} +${String(n)}`}${socketed === null ? '' : ` (${socketed[1]})`}`.toLowerCase()
}

/** This character's stale setting in days: its own, else STALE_DAYS. */
export const staleDaysOf = (state: LoadoutGearState): number => state.staleDays ?? STALE_DAYS

/**
 * Why a loadout's snapshot should be checked, or null: an unfiled export of the same classes is newer, or it is as
 * old as this character's stale setting.
 */
export function staleReason(state: LoadoutGearState, l: Loadout, now: number): { kind: 'newer'; at: number } | { kind: 'old'; days: number } | null {
  if (l.snapshot === null) return null
  const at = l.snapshot.at
  const newer = l.classes.length === 0 ? [] : state.pending.filter((p) => p.at > at && p.who !== undefined && classKey(p.who.classes) === classKey(l.classes))
  if (newer.length > 0) return { kind: 'newer', at: Math.max(...newer.map((p) => p.at)) }
  const days = Math.floor((now - at) / DAY_MS)
  return days >= staleDaysOf(state) ? { kind: 'old', days } : null
}

/** One loadout an item is worn in. */
export interface LoadoutTag {
  id: string
  /** the player's name for it */
  label: string
  /** its classes as the `/who` spelled them; '' when none was found */
  classes: string
  /** the snapshot's export time */
  at: number
  /** the slots it is worn in there (`primary`, `ear1`, …) */
  slots: string[]
}

/** The loadouts in name order, as the list and the tags draw them. */
export function loadoutsByName(state: LoadoutGearState): Loadout[] {
  return [...state.loadouts].sort((a, b) => a.name.localeCompare(b.name))
}

/** The loadouts with no export filed yet, in name order: their gear is not checked, and the screen says so. */
export function unfiledLoadouts(state: LoadoutGearState): Loadout[] {
  return loadoutsByName(state).filter((l) => l.snapshot === null)
}

/** item key (`gearItemKey`) -> the loadouts wearing it, in name order. A loadout with no snapshot tags nothing. */
export function loadoutTags(state: LoadoutGearState): ReadonlyMap<string, readonly LoadoutTag[]> {
  const out = new Map<string, LoadoutTag[]>()
  for (const l of loadoutsByName(state)) {
    if (l.snapshot === null) continue
    for (const s of l.snapshot.slots) {
      const item = gearItemKey(s.name)
      const tags = out.get(item) ?? []
      const mine = tags.find((t) => t.id === l.id)
      if (mine === undefined) tags.push({ id: l.id, label: l.name, classes: classLabel(l.classes), at: l.snapshot.at, slots: [s.slot] })
      else mine.slots.push(s.slot)
      out.set(item, tags)
    }
  }
  return out
}

/** Does any loadout hold a filed export? (The Equipped in column is a default from then: the player opted in.) */
export const hasFiledGear = (state: LoadoutGearState): boolean => state.loadouts.some((l) => l.snapshot !== null)
