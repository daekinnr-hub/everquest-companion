// buffCastOn.ts — WHERE EACH CHECKED BUFF WAS LAST CAST, for the Buffs overlay's missing reminder.
//
// The owner, 2026-12-17: "it should remember where we cast it, unless it was quick buff or group
// buff right?" Avatar cast on the pet read missing on you, because Avatar CAN land on you. So the
// reminder of "Show checked buffs when missing" (shared/buffOverlayOptions.ts) asks this module
// where the buff belongs:
//
// - On you, on your pet, or on one other player: the target your last own cast of it landed on,
//   read from the model's live instances (`buffs.active`, the engine's landings). A pet is
//   remembered as "your pet", not by name, so a re-summoned pet with a new name inherits it.
// - A GROUP BUFF (`BuffStat.landsOnGroup`, the catalog's group or area target) is never remembered:
//   one cast covers you, so it is judged on you.
// - A QUICK BUFF is the Quick Buff ability: one activation lands a buff on you, your group and your
//   pets in the same second (JOS-85), so a landing that reached a second target within
//   `BURST_MS` of it moves nothing. A self-only buff (the catalog's `Self` target, the short instant
//   self buffs) can only land on you, so it is always remembered on you.
// - A buff never seen cast keeps the first rule: on you, or on your pet when it is pet-only.
//
// Only YOUR casts count: an instance with a `caster` (a friend's, a stranger's, `Unknown source`)
// says where someone else put it. A family instance (`candidates`) and a several-of-one-name landing
// (`count`) are bursts too.
//
// KEPT PER CHARACTER in the settings store beside the overlay options (`buffCastOn`, keyed by main's
// character id: main/storeBuffAllow.ts), so it survives a restart. The overlay notes a newer cast
// over IPC (`buffCastOn:note`); main files it under the character it is tailing. Each memory carries
// the landing's time, and only a newer landing replaces it, so an older instance still up (the pet's
// Avatar while you recast it on a friend) can never put it back.
//
// Pure: no React, no Electron. Imported by main (the store accessor and IPC) and the overlay.

import { spellCanonKey } from './spellKey'
import type { ActiveBuff, BuffsSnap } from './buffTypes'

/** Where a buff was last cast. `name` only for another player. `ts` is the landing's time. */
export type CastOn = { on: 'self'; ts: number } | { on: 'pet'; ts: number } | { on: 'other'; name: string; ts: number }

/** One character's memory: spell line key → where. */
export type CastOnMap = Record<string, CastOn>

/** Landings this close to each other on different targets are one burst (Quick Buff). */
export const BURST_MS = 3_000

/** Bounds against a hand-edited file: lines per character, characters kept, name length. */
export const MAX_CAST_ON_LINES = 500
export const MAX_CAST_ON_CHARACTERS = 50
const MAX_NAME_CHARS = 64

function cleanOne(raw: unknown): CastOn | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as { on?: unknown; name?: unknown; ts?: unknown }
  if (typeof r.ts !== 'number' || !Number.isFinite(r.ts)) return null
  if (r.on === 'self' || r.on === 'pet') return { on: r.on, ts: r.ts }
  if (r.on !== 'other' || typeof r.name !== 'string') return null
  const name = r.name.trim()
  return name.length === 0 || name.length > MAX_NAME_CHARS ? null : { on: 'other', name, ts: r.ts }
}

/** One character's map, rebuilt: unreadable entries are left out, never a throw. */
export function normalizeCastOnMap(raw: unknown): CastOnMap {
  const out: CastOnMap = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw).slice(0, MAX_CAST_ON_LINES)) {
    const key = spellCanonKey(k)
    const one = cleanOne(v)
    if (key.length > 0 && key.length <= MAX_NAME_CHARS && one) out[key] = one
  }
  return out
}

/** The whole stored record, character id → map. */
export function normalizeCastOnStore(raw: unknown): Record<string, CastOnMap> {
  const out: Record<string, CastOnMap> = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  for (const [id, map] of Object.entries(raw).slice(-MAX_CAST_ON_CHARACTERS)) out[id] = normalizeCastOnMap(map)
  return out
}

/** `prev` with each newer note taken; `prev` itself when none is newer. */
export function mergeCastOn(prev: CastOnMap, notes: unknown): CastOnMap {
  const clean = normalizeCastOnMap(notes)
  let next: CastOnMap | null = null
  for (const [k, v] of Object.entries(clean)) {
    if (prev[k] !== undefined && prev[k].ts >= v.ts) continue
    next ??= { ...prev }
    next[k] = v
  }
  if (next === null) return prev
  const keys = Object.keys(next)
  return keys.length <= MAX_CAST_ON_LINES ? next : Object.fromEntries(keys.slice(-MAX_CAST_ON_LINES).map((k) => [k, next[k]]))
}

/** Whose this instance is, as a memory. Null: not your own cast on one target. */
function whereOf(buff: ActiveBuff, petOnly: boolean): CastOn | null {
  if (buff.self) return { on: 'self', ts: buff.startedTs }
  if (buff.target == null) return null
  const pet = petOnly || buff.disposition === 'summoned' || buff.disposition === 'charmed'
  return pet ? { on: 'pet', ts: buff.startedTs } : { on: 'other', name: buff.target, ts: buff.startedTs }
}

const entity = (b: ActiveBuff): string => (b.self ? '' : (b.target ?? '').trim().toLowerCase())

interface LineFacts {
  petOnly: boolean
  group: boolean
}

/** Your own exact landings of each checked line that is not a group buff, by line key. */
function ownLandings(buffs: BuffsSnap, isChecked: (key: string) => boolean, facts: Map<string, LineFacts>): Map<string, ActiveBuff[]> {
  const byLine = new Map<string, ActiveBuff[]>()
  for (const b of buffs.active) {
    if (b.cls !== 'buff' || b.caster !== undefined || b.candidates !== undefined) continue
    const key = spellCanonKey(b.spell)
    if (!isChecked(key) || facts.get(key)?.group === true) continue
    byLine.set(key, [...(byLine.get(key) ?? []), b])
  }
  return byLine
}

/** The newest landing of one line as a memory: null when it is not newer, or is a burst. */
function newestCast(list: ActiveBuff[], known: CastOn | undefined, petOnly: boolean): CastOn | null {
  const newest = list.reduce((a, b) => (b.startedTs > a.startedTs ? b : a))
  if ((known?.ts ?? -Infinity) >= newest.startedTs || (newest.count ?? 1) > 1) return null
  const burst = list.some((b) => entity(b) !== entity(newest) && Math.abs(b.startedTs - newest.startedTs) <= BURST_MS)
  return burst ? null : whereOf(newest, petOnly)
}

/**
 * The newer casts the model shows for the checked lines (`isChecked`, by line key), against what is
 * remembered (`known`). Empty when nothing moved, which is every snapshot but a landing's.
 */
export function noteCastTargets(buffs: BuffsSnap, isChecked: (key: string) => boolean, known: CastOnMap): CastOnMap {
  const facts = new Map<string, LineFacts>()
  for (const s of Object.values(buffs.stats)) {
    facts.set(spellCanonKey(s.spell), { petOnly: s.petOnly === true, group: s.landsOnGroup === true })
  }
  const out: CastOnMap = {}
  for (const [key, list] of ownLandings(buffs, isChecked, facts)) {
    const where = newestCast(list, known[key], facts.get(key)?.petOnly === true)
    if (where) out[key] = where
  }
  return out
}
