import { resolvedClasses, type ClassAbbr, type ComboInterval, type ComboSnap } from './classCombo'
import { loadoutUncertain } from './comboIndex'
import type { LevelEvent } from './types'
import type { GuideSource } from './levelingGuide'

export interface GuideJourney {
  /** the run's classes, sorted and joined (`ENC/MNK/PAL`); two of them below level 10, before the
   *  tertiary unlocks (`ENC/MNK`) */
  trioKey: string
  classes: ClassAbbr[]
  startTs: number | null
  startLevel: number | null
  source: 'detected' | 'manual' | null
  availableFrom: number
  reason: string | null
  /** set when the trio is the LAST one the log resolved, carried into a current stretch that has not
   *  restated all three: the end of that resolved stretch, so the Guide can say "last seen" */
  lastSeen?: number
}

interface GuideJourneyInput {
  combo: ComboSnap
  levels: readonly LevelEvent[]
  manualStart: number | null
  now: number
}

/** The classes a stretch names, sorted: all three of a trio, or both of a 2-class loadout (below
 *  level 10 the tertiary is not unlocked yet: `ComboInterval.expectedSlots` 2, two slots). Null when
 *  a slot is still open, two slots name one class, or the stretch itself is in doubt. */
function classesOf(interval: ComboInterval): ClassAbbr[] | null {
  const classes = resolvedClasses(interval)
  const arity = interval.slots.length
  const shaped = arity === 3 || (arity === 2 && interval.expectedSlots === 2)
  if (loadoutUncertain(interval) || !shaped || new Set(classes).size !== arity) return null
  return classes.sort()
}

/** Both classes of a 2-class stretch are in the trio: the loadout the trio grew from at 10. */
function grewInto(pair: readonly ClassAbbr[], trio: readonly ClassAbbr[]): boolean {
  return trio.length === 3 && pair.length === 2 && pair.every((abbr) => trio.includes(abbr))
}

function isReset(interval: ComboInterval): boolean {
  return interval.startReason === 'levelDrop' || interval.startAlso?.includes('levelDrop') === true
}

interface RunReach {
  /** where the run's time may begin */
  start: number
  /** the key of the 2-class stretch the trio continues, when it reaches back over one */
  joined: string | null
}

/**
 * Never reconnect a previous use of these classes across a different/unknown loadout or gap. A TRIO
 * CONTINUES ITS 2-CLASS RUN (owner, 2026-12-07): the tertiary unlocks at 10, so a trio also reaches
 * back over the 2-class stretch directly before it when both of its classes are in the trio, under
 * the same rules (touching, no reset between). Levels 1 to 9 then stay in the run's time.
 */
function contiguousStart(combo: ComboSnap, current: ComboInterval, classes: readonly ClassAbbr[]): RunReach {
  const key = classes.join('/')
  let first = current
  let joined: string | null = null
  let index = combo.intervals.findIndex((interval) => interval.id === current.id)
  while (index > 0 && !isReset(first)) {
    const previous = combo.intervals[index - 1]
    const named = classesOf(previous)
    if (previous.endTs !== first.startTs || named === null) break
    const name = named.join('/')
    if (joined === null ? name !== key && !grewInto(named, classes) : name !== joined) break
    if (name !== key) joined = name
    first = previous
    index--
  }
  return { start: Math.max(first.startTs, first.startHi), joined }
}

function currentLevels(levels: readonly LevelEvent[], from: number, now: number): { recorded: LevelEvent[]; availableFrom: number } {
  const recorded = levels.filter((event) => Number.isFinite(event.ts) && Number.isInteger(event.level) &&
    event.level > 0 && event.ts >= from && event.ts <= now).sort((a, b) => a.ts - b.ts)
  let reset = 0
  for (let i = 1; i < recorded.length; i++) {
    if (recorded[i].level < recorded[i - 1].level) reset = i
  }
  return { recorded: recorded.slice(reset), availableFrom: reset > 0 ? recorded[reset].ts : from }
}

function runStart(recorded: LevelEvent[], manualStart: number | null): Pick<GuideJourney, 'startTs' | 'startLevel' | 'source' | 'reason'> {
  const first = recorded[0]
  if (manualStart !== null) {
    const knownLevel = [...recorded].reverse().find((event) => event.ts <= manualStart)
    return { startTs: manualStart, startLevel: knownLevel?.level ?? null, source: 'manual', reason: null }
  }
  return {
    startTs: first?.ts ?? null, startLevel: first?.level ?? null,
    source: first ? 'detected' : null,
    reason: first ? null : 'No recorded level-up for the current classes. Start a run to track from now.'
  }
}

function validManual(start: number | null, from: number, now: number): number | null {
  return start !== null && Number.isFinite(start) && start >= from && start <= now ? start : null
}

/** Could this stretch still be `trio`? Every class it resolved is one of the three, and no slot has
 *  ruled all three out: nothing in it says the loadout changed. */
function consistentWith(interval: ComboInterval, trio: readonly ClassAbbr[]): boolean {
  const resolved = resolvedClasses(interval)
  // a stretch with more slots than the loadout has classes is a later loadout (the trio after a pair)
  return interval.slots.length <= trio.length && resolved.every((abbr) => trio.includes(abbr)) && interval.slots.every((slot) => slot.candidates.some((abbr) => trio.includes(abbr)))
}

interface Trio {
  classes: ClassAbbr[]
  /** the stretch the run counts back from: the current one when it resolves, else the last that did */
  anchor: ComboInterval
  lastSeen?: number
}

/**
 * THE TRIO, OR THE LAST INDICATION OF IT (owner, 2026-12-06: "use the standard way we do it, ask them
 * to do /who or use the last indication of their classes/race?"). The current stretch's trio when
 * it resolves all three; else the newest stretch that did, as long as nothing since says the loadout
 * changed (no level drop, no class outside the three, no slot that rules all three out). Null when
 * neither holds: the Guide then asks for a /who.
 */
function trioOf(combo: ComboSnap): Trio | null {
  const current = combo.current
  if (!combo.ready || current?.endTs !== null) return null
  const now = classesOf(current)
  if (now) return { classes: now, anchor: current }
  for (let i = combo.intervals.length - 2; i >= 0; i--) {
    const classes = classesOf(combo.intervals[i])
    if (!classes) continue
    const since = combo.intervals.slice(i + 1)
    if (since.some((interval) => isReset(interval) || !consistentWith(interval, classes))) return null
    return { classes, anchor: combo.intervals[i], lastSeen: combo.intervals[i].endTs ?? undefined }
  }
  return null
}

/** The current trio's key (`ENC/MNK/PAL`) when its three classes are known, or carried from the last
 *  stretch that knew them; else null. Below level 10 a 2-class key (`ENC/MNK`). Cheap, so a caller
 *  can find a hand-started run's key before asking for the run itself. */
export function currentTrioKey(combo: ComboSnap): string | null {
  return trioOf(combo)?.classes.join('/') ?? null
}

/** The class keys a hand start of the current run may be stored under, its own first, then the
 *  2-class stretch it continues: a run started before the tertiary unlocked still applies once the
 *  trio arrives. Empty when no run can be named. */
export function runStartKeys(combo: ComboSnap): string[] {
  const trio = trioOf(combo)
  if (trio === null) return []
  const { joined } = contiguousStart(combo, trio.anchor, trio.classes)
  const key = trio.classes.join('/')
  return joined === null ? [key] : [key, joined]
}

/** The hand start that applies: the one stored under the first of `keys` (run keys, own first). */
export function manualRunStart(starts: Readonly<Record<string, number>>, keys: readonly string[]): number | null {
  for (const key of keys) {
    const start = starts[key] as number | undefined
    if (start !== undefined) return start
  }
  return null
}

/**
 * Does the Guide show My log (true) or the developer's route (false)? My log when picked, or under
 * "auto" when it has rows or a run is on (a run's empty scope stays My log, so its checkbox never
 * vanishes). THE RUN IS MY LOG'S ONLY (owner, 2026-12-06: "remove current trio from developers that
 * makes no sense"): the developer's route never shows the run's controls nor takes its scope.
 */
export function guideShowsOwnLog(source: GuideSource, hasLog: boolean, journey: boolean): boolean {
  return source === 'log' || (source === 'auto' && (hasLog || journey))
}

/** A hand-started run's key: one character on one server, one exact trio (or pair, below 10). */
export function journeyKey(character: string, server: string, trioKey: string): string {
  return `${character}_${server}:${trioKey}`.toLowerCase()
}

/** Detect a run only from recorded level-ups of the trustworthy current trio (or the last one the
 *  log resolved, carried as long as nothing since says it changed). */
export function guideJourney({ combo, levels, manualStart, now }: GuideJourneyInput): GuideJourney | null {
  const trio = Number.isFinite(now) ? trioOf(combo) : null
  if (trio === null) return null
  const { classes, anchor, lastSeen } = trio
  if (!Number.isFinite(anchor.startHi) || anchor.startHi > now) return null
  const trioKey = classes.join('/')
  const boundary = contiguousStart(combo, anchor, classes).start
  if (!Number.isFinite(boundary) || boundary > now) return null
  const { recorded, availableFrom } = currentLevels(levels, boundary, now)
  return {
    trioKey, classes, availableFrom,
    ...runStart(recorded, validManual(manualStart, availableFrom, now)),
    ...(lastSeen === undefined ? {} : { lastSeen })
  }
}
