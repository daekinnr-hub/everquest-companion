import { resolvedClasses, type ClassAbbr, type ComboInterval, type ComboSnap } from './classCombo'
import { loadoutUncertain } from './comboIndex'
import type { LevelEvent } from './types'
import type { GuideSource } from './levelingGuide'

export interface GuideJourney {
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

function classesOf(interval: ComboInterval): ClassAbbr[] | null {
  const classes = resolvedClasses(interval)
  if (loadoutUncertain(interval) || interval.slots.length !== 3 || new Set(classes).size !== 3) return null
  return classes.sort()
}

function isReset(interval: ComboInterval): boolean {
  return interval.startReason === 'levelDrop' || interval.startAlso?.includes('levelDrop') === true
}

/** Never reconnect a previous use of these classes across a different/unknown loadout or gap. */
function contiguousStart(combo: ComboSnap, current: ComboInterval, key: string): number {
  let first = current
  let index = combo.intervals.findIndex((interval) => interval.id === current.id)
  while (index > 0 && !isReset(first)) {
    const previous = combo.intervals[index - 1]
    if (previous.endTs !== first.startTs || classesOf(previous)?.join('/') !== key) break
    first = previous
    index--
  }
  return Math.max(first.startTs, first.startHi)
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
    reason: first ? null : 'No recorded level-up for the current trio. Start a run to track from now.'
  }
}

function validManual(start: number | null, from: number, now: number): number | null {
  return start !== null && Number.isFinite(start) && start >= from && start <= now ? start : null
}

/** Could this stretch still be `trio`? Every class it resolved is one of the three, and no slot has
 *  ruled all three out: nothing in it says the loadout changed. */
function consistentWith(interval: ComboInterval, trio: readonly ClassAbbr[]): boolean {
  const resolved = resolvedClasses(interval)
  return resolved.every((abbr) => trio.includes(abbr)) && interval.slots.every((slot) => slot.candidates.some((abbr) => trio.includes(abbr)))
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
 *  stretch that knew them; else null. Cheap, so a caller can find a hand-started run's key before
 *  asking for the run itself. */
export function currentTrioKey(combo: ComboSnap): string | null {
  return trioOf(combo)?.classes.join('/') ?? null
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

/** A hand-started run's key: one character on one server, one exact trio. */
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
  const boundary = contiguousStart(combo, anchor, trioKey)
  if (!Number.isFinite(boundary) || boundary > now) return null
  const { recorded, availableFrom } = currentLevels(levels, boundary, now)
  return {
    trioKey, classes, availableFrom,
    ...runStart(recorded, validManual(manualStart, availableFrom, now)),
    ...(lastSeen === undefined ? {} : { lastSeen })
  }
}
