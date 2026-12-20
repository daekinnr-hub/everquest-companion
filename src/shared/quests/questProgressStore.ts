// shared/quests/questProgressStore.ts — the Quests tab's stored progress: pure edits over
// `QuestProgressState` (types.ts). No Electron, no React: main sanitizes and applies on the way in,
// the renderer reads the same shape on the way out, so neither can disagree about what a tick is.
//
// ONE STATE PER CHARACTER + SERVER is main's business (src/main/questProgress.ts keys by the
// session's character id); every function here edits ONE state and returns a NEW object, so two
// characters can never share one by accident.
//
// A TICK IS NEVER SILENTLY DROPPED. Keys are graph node keys built from a wiki page's steps; a
// page edit can leave a tick whose key matches no step. It stays in the store and `orphanTicks`
// lists it, so the screen can offer "old steps" instead of losing the player's work.

import type { QuestProgressState } from './types'

/** Caps: a hand-edited or corrupted file cannot grow the store without bound. */
export const MAX_QUEST_TICKS = 5000
export const MAX_QUEST_LIST = 500
export const MAX_QUEST_KEY_LENGTH = 300

function cleanKey(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const k = v.trim()
  return k === '' || k.length > MAX_QUEST_KEY_LENGTH ? null : k
}

function cleanList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  for (const v of raw) {
    const k = cleanKey(v)
    if (k !== null && seen.size < MAX_QUEST_LIST) seen.add(k)
  }
  return [...seen]
}

function cleanTicks(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  let n = 0
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = cleanKey(k)
    if (key === null || typeof v !== 'boolean' || n >= MAX_QUEST_TICKS) continue
    out[key] = v
    n++
  }
  return out
}

function cleanSince(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  let n = 0
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = cleanKey(k)
    if (key === null || typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || n >= MAX_QUEST_LIST) continue
    out[key] = v
    n++
  }
  return out
}

/** Whatever the file held (or the renderer sent), as a valid state. Anything unusable reads as empty. */
export function sanitizeQuestProgress(raw: unknown): QuestProgressState {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ticks: {}, plan: [], pins: [] }
  const r = raw as Record<string, unknown>
  const since = cleanSince(r.since)
  return { ticks: cleanTicks(r.ticks), plan: cleanList(r.plan), pins: cleanList(r.pins), ...(Object.keys(since).length ? { since } : {}) }
}

/**
 * Start a quest over: from `at` on, older hand-ins no longer count for its steps, and its hand ticks
 * are cleared. (A repeatable quest, or one begun again.)
 */
export function startQuestOver(state: QuestProgressState, page: string, at: number): QuestProgressState {
  const p = cleanKey(page)
  if (p === null || !Number.isFinite(at) || at <= 0) return { ...state }
  const ticks = Object.fromEntries(Object.entries(state.ticks).filter(([k]) => splitTickKey(k).page !== p))
  return { ...state, ticks, since: { ...state.since, [p]: at } }
}

/** Add a quest to the plan (at the end); a page already there stays where it is. */
export function addToPlan(state: QuestProgressState, page: string): QuestProgressState {
  const p = cleanKey(page)
  if (p === null || state.plan.includes(p) || state.plan.length >= MAX_QUEST_LIST) return { ...state }
  return { ...state, plan: [...state.plan, p] }
}

/**
 * Mark one step. `true` = done by hand, `false` = a log-detected mark taken back (the Sky tab's
 * take-back rule), `null` = clear the tick so the log's evidence speaks again.
 */
export function setTick(state: QuestProgressState, key: string, value: boolean | null): QuestProgressState {
  const k = cleanKey(key)
  if (k === null) return { ...state, ticks: { ...state.ticks } }
  if (value === null) {
    const { [k]: _gone, ...rest } = state.ticks
    return { ...state, ticks: rest }
  }
  if (!(k in state.ticks) && Object.keys(state.ticks).length >= MAX_QUEST_TICKS) return { ...state, ticks: { ...state.ticks } }
  return { ...state, ticks: { ...state.ticks, [k]: value } }
}

/** Mark several steps at once (one node serving several quests writes one tick per quest page). */
export function setTicks(state: QuestProgressState, keys: readonly string[], value: boolean | null): QuestProgressState {
  let s: QuestProgressState = { ...state, ticks: { ...state.ticks } }
  for (const k of keys) s = setTick(s, k, value)
  return s
}

/** True when a new tick would be refused: the store is at its cap. */
export function ticksFull(state: QuestProgressState): boolean {
  return Object.keys(state.ticks).length >= MAX_QUEST_TICKS
}

// ---- tick keys: `<page>|<node key>` ----------------------------------------------------------
// A node key alone is shared by every quest needing that item (380 keys across the catalog), so a
// tick is scoped to a quest page. WRITE: one tick per page whose own steps carry the node (`own`).
// READ: the node is ticked when the tick for any page it serves (`qs`) is set; true wins over false.

const SEP = '|'

export function questTickKey(page: string, key: string): string {
  return page + SEP + key
}

/** The tick keys a Done switch writes for a node (and the sub-quest ticks a planned root stands in for, and in
 *  combined mode the keys of the item nodes split mode draws apart: questYieldSplit.ts). */
export function nodeTickKeys(n: { key: string; own: readonly string[]; alsoTicks?: readonly string[]; notTicks?: readonly string[]; tickWith?: readonly string[] }): string[] {
  const keys = [n.key, ...(n.tickWith ?? [])]
  const own = n.own.flatMap((p) => keys.map((k) => questTickKey(p, k)))
  return [...(n.notTicks === undefined ? own : own.filter((k) => n.notTicks?.includes(k) !== true)), ...(n.alsoTicks ?? [])]
}

/** One page's tick of a combined node: ticked only when its own key and every item key are (one item ticked in split
 *  mode is not the whole step); taken back when its own key is. */
function tickWithOf(ticks: Readonly<Partial<Record<string, boolean>>>, page: string, key: string, also: readonly string[]): boolean | undefined {
  const own = ticks[questTickKey(page, key)]
  if (own === false) return false
  return own === true && also.every((k) => ticks[questTickKey(page, k)] === true) ? true : undefined
}

/** A node's tick: true when any page it serves ticked it, else false when any took it back, else none. */
export function nodeTickOf(n: { key: string; qs: readonly string[]; alsoTicks?: readonly string[]; notTicks?: readonly string[]; tickWith?: readonly string[] }, ticks: Readonly<Partial<Record<string, boolean>>>): boolean | undefined {
  let out: boolean | undefined
  const also = n.tickWith
  const qs = n.notTicks === undefined ? n.qs : n.qs.filter((p) => n.notTicks?.includes(questTickKey(p, n.key)) !== true)
  const per = also === undefined ? qs.map((p) => ticks[questTickKey(p, n.key)]) : qs.map((p) => tickWithOf(ticks, p, n.key, also))
  for (const t of [...per, ...(n.alsoTicks ?? []).map((k) => ticks[k])]) {
    if (t === true) return true
    if (t === false) out = false
  }
  return out
}

/** A tick key split into its page and node key (no page: a key from before ticks were scoped). */
export function splitTickKey(tick: string): { page?: string; key: string } {
  const i = tick.indexOf(SEP)
  return i < 0 ? { key: tick } : { page: tick.slice(0, i), key: tick.slice(i + 1) }
}

function toggled(list: readonly string[], page: string): string[] {
  const p = cleanKey(page)
  if (p === null) return [...list]
  if (list.includes(p)) return list.filter((x) => x !== p)
  return list.length >= MAX_QUEST_LIST ? [...list] : [...list, p]
}

/** Add a quest to the plan (at the end), or take it off when it is already there. */
export function togglePlan(state: QuestProgressState, page: string): QuestProgressState {
  return { ...state, plan: toggled(state.plan, page) }
}

/** Take a quest off the plan; a page that is not there changes nothing. */
export function removeFromPlan(state: QuestProgressState, page: string): QuestProgressState {
  return { ...state, plan: state.plan.filter((x) => x !== page) }
}

/** Pin a quest to the top of the list, or unpin it. */
export function togglePin(state: QuestProgressState, page: string): QuestProgressState {
  return { ...state, pins: toggled(state.pins, page) }
}

/** Ticks whose key no longer matches any step: kept in the store, listed for the "old steps" row. */
export function orphanTicks(state: QuestProgressState, knownKeys: ReadonlySet<string>): string[] {
  return Object.keys(state.ticks).filter((k) => !knownKeys.has(k))
}

/**
 * Rewrite stored keys through a `{ from: to }` map (carrying progress from title keys to page-id keys,
 * plan D19): plan, pins and start-over times by exact key; tick keys by exact key, else by a map entry
 * ending in `|` taken as a prefix. Keys that end up equal merge: a list keeps the first place, a tick
 * true beats false, a start-over keeps the later time. The result is sanitized.
 */
export function rekeyQuestProgress(state: QuestProgressState, mapping: Readonly<Record<string, string>>): QuestProgressState {
  const map = new Map(Object.entries(mapping))
  const prefixes = [...map].filter(([from]) => from.endsWith('|'))
  const one = (k: string): string => map.get(k) ?? k
  const tick = (k: string): string => {
    const exact = map.get(k)
    if (exact !== undefined) return exact
    const hit = prefixes.find(([from]) => k.startsWith(from))
    return hit === undefined ? k : hit[1] + k.slice(hit[0].length)
  }
  const ticks: Record<string, boolean> = {}
  for (const [k, v] of Object.entries(state.ticks)) {
    const to = tick(k)
    ticks[to] = v || (to in ticks && ticks[to])
  }
  const since: Record<string, number> = {}
  for (const [k, at] of Object.entries(state.since ?? {})) since[one(k)] = Math.max(since[one(k)] ?? 0, at)
  return sanitizeQuestProgress({ ticks, plan: state.plan.map(one), pins: state.pins.map(one), since })
}
