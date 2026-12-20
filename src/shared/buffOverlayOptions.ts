// buffOverlayOptions.ts — the Buffs overlay's two saved options (fork PR #37), one pure step after
// the permanent and allow-list filters (BuffsOverlay.tsx `drawnRows`).
//
// "Only show my buffs" (`selfOnly`) drops every row on another target (a pet, a group mate).
// "Show checked buffs when missing" (`showMissing`) adds a reminder row, red at 0s, for each spell
// line checked on the Buffs tab that is not where it can land. It needs the allow-list's opt-in
// mode: with the mode off nothing is checked, so nothing can be missing.
//
// WHERE A BUFF CAN LAND decides where it is missing from. A buff that can land on you is missing
// when it is not on you (the same buff on your pet does not count). A buff the catalog lands only on
// a pet (`BuffStat.petOnly`, the engine's read of the `Pet` / `Summoned Pet` target: Burnout) is
// missing from each pet of yours that does not have it, drawn in that pet's block; with no pet of
// yours in the model it is not missing from anything, and it is never missing on you. A pet is in the
// model while the engine binds it (`buffs.pets`), so one whose last buff wore off still has a block.
//
// WHERE IT WAS LAST CAST decides it first (owner, 2026-12-17: "it should remember where we cast
// it, unless it was quick buff or group buff right?"; shared/buffCastOn.ts). A buff last cast on
// your pet is missing from your pet (from nothing with no pet), one last cast on another player is
// missing from that player (hidden, like their rows, by "Only show my buffs"), one last cast on you
// from you. A group buff, and a buff never seen cast, keep the rule above.
//
// Like the permanent and allow-list filters this is DISPLAY only: it reads the model's snapshot and
// never writes to it, so the tracked buffs and the learned durations are untouched.
import { buffAllowAllowed, type BuffAllowPrefs } from './buffAllow'
import type { ActiveBuff, BuffsSnap } from './buffTypes'
import { entityKeyOf, timerNameKey, type BuffTimerRow } from './buffTimers'
import type { CastOnMap } from './buffCastOn'

/** The spell lines one active instance could be: a family counts for each of its candidates. */
function linesOf(buff: ActiveBuff): string[] {
  return (buff.candidates ?? [buff.spell]).map(timerNameKey)
}

interface Holder {
  target: string
  lines: Set<string>
}

/** On a target bound as your pet, or carrying a pet-only buff (only a pet can). */
function isPetBuff(buff: ActiveBuff, lines: string[], petOnly: ReadonlySet<string>): boolean {
  return buff.disposition === 'summoned' || buff.disposition === 'charmed' || lines.some((k) => petOnly.has(k))
}

/**
 * Who holds what: you, each pet of yours, and every other target by its entity key. A pet is one the
 * engine has bound as yours (`buffs.pets`, there whether or not it carries a buff), a target the model
 * bound as summoned or charmed, or one carrying a pet-only buff (only a pet can).
 */
function holders(
  buffs: BuffsSnap,
  petOnly: ReadonlySet<string>
): { self: Set<string>; pets: Map<string, Holder>; others: Map<string, Set<string>> } {
  const self = new Set<string>()
  const pets = new Map<string, Holder>()
  const others = new Map<string, Set<string>>()
  for (const pet of buffs.pets ?? []) pets.set(entityKeyOf(pet.name), { target: pet.name, lines: new Set<string>() })
  for (const buff of buffs.active) {
    const lines = linesOf(buff)
    if (buff.self) {
      for (const k of lines) self.add(k)
      continue
    }
    if (buff.target == null) continue
    const key = entityKeyOf(buff.target)
    const held = others.get(key) ?? new Set<string>()
    for (const k of lines) held.add(k)
    others.set(key, held)
    if (!isPetBuff(buff, lines, petOnly)) continue
    const pet = pets.get(key) ?? { target: buff.target, lines: new Set<string>() }
    for (const k of lines) pet.lines.add(k)
    pets.set(key, pet)
  }
  return { self, pets, others }
}

function reminder(key: string, name: string, on?: { targetKey: string; target: string }): BuffTimerRow {
  const where = on ? { group: 'target' as const, target: on.target, targetKey: on.targetKey } : { group: 'self' as const }
  return {
    id: `missing:${on?.targetKey ?? 'self'}:${key}`, name, kind: 'buff', ...where,
    missing: true, mode: 'countdown', startedTs: 0, durationMs: 0
  }
}

interface Checked {
  name: string
  petOnly: boolean
  group: boolean
}

/** Where one checked line belongs: its remembered cast (not for a group buff), else pet-only or you. */
function placeOf(key: string, c: Checked, castOn: CastOnMap): 'self' | 'pet' | { other: string } {
  const last = c.group ? undefined : castOn[key]
  if (last?.on === 'other') return { other: last.name }
  if (last) return last.on
  return c.petOnly ? 'pet' : 'self'
}

/** One checked line's reminders at its place: none when it is there. */
function remindersOf(
  key: string,
  name: string,
  place: ReturnType<typeof placeOf>,
  held: ReturnType<typeof holders>
): BuffTimerRow[] {
  if (place === 'self') return held.self.has(key) ? [] : [reminder(key, name)]
  if (place === 'pet') {
    return [...held.pets]
      .filter(([, pet]) => !pet.lines.has(key))
      .map(([targetKey, pet]) => reminder(key, name, { targetKey, target: pet.target }))
  }
  const targetKey = entityKeyOf(place.other)
  return held.others.get(targetKey)?.has(key) ? [] : [reminder(key, name, { targetKey, target: place.other })]
}

/**
 * The reminder rows, one per checked beneficial line of this character's roster (`buffs.stats`) and
 * per place it belongs and is not. Presence is read from the model (`buffs.active`), not from
 * `shown`, so a buff hidden for display (a permanent one, with the perm chip off) is never missing.
 */
function missingRows(buffs: BuffsSnap, prefs: BuffAllowPrefs, castOn: CastOnMap): BuffTimerRow[] {
  const checked = new Map<string, Checked>()
  for (const stat of Object.values(buffs.stats)) {
    const key = timerNameKey(stat.spell)
    if (stat.cls !== 'buff' || checked.has(key) || !buffAllowAllowed(prefs, key)) continue
    checked.set(key, { name: stat.spell, petOnly: stat.petOnly === true, group: stat.landsOnGroup === true })
  }
  const petOnly = new Set([...checked].filter(([, c]) => c.petOnly).map(([k]) => k))
  const held = holders(buffs, petOnly)
  const out: BuffTimerRow[] = []
  for (const [key, c] of checked) out.push(...remindersOf(key, c.name, placeOf(key, c, castOn), held))
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Put each reminder at the head of its own block: yours ahead of your rows, a pet's ahead of that
 * pet's first row (or after the last target row when the pet has none drawn). A buff that is already
 * gone is the soonest to need a recast, which is where the flat "time left" sort (`compareRows`,
 * ends at 0) puts them too, so both arrangements read the same.
 */
function placeReminders(rows: BuffTimerRow[], missing: BuffTimerRow[]): BuffTimerRow[] {
  const out = [...missing.filter((r) => r.group === 'self'), ...rows]
  for (const r of missing) {
    if (r.group !== 'target') continue
    const at = out.findIndex((row) => row.group === 'target' && row.targetKey === r.targetKey && row.missing !== true)
    if (at < 0) out.push(r)
    else out.splice(at, 0, r)
  }
  return out
}

/**
 * `shown` with the two options applied. Both off (the shipped answer) returns `shown` itself.
 * `castOn` is this character's remembered casts (shared/buffCastOn.ts); none keeps the first rule.
 */
export function applyBuffOverlayOptions(
  shown: BuffTimerRow[],
  buffs: BuffsSnap,
  prefs: BuffAllowPrefs,
  castOn: CastOnMap = {}
): BuffTimerRow[] {
  const selfOnly = prefs.selfOnly === true
  const rows = selfOnly ? shown.filter((row) => row.group === 'self') : shown
  if (!prefs.optIn || prefs.showMissing !== true) return rows
  const missing = missingRows(buffs, prefs, castOn).filter((r) => !selfOnly || r.group === 'self')
  if (missing.length === 0) return rows
  return placeReminders(rows, missing)
}

/** The rows that are running: the overlay header's count, which leaves the reminders out. */
export function runningRowCount(rows: readonly BuffTimerRow[]): number {
  return rows.reduce((n, row) => (row.missing === true ? n : n + 1), 0)
}
