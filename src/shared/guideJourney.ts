import { resolvedClasses, type ClassAbbr, type ComboInterval, type ComboSnap } from './classCombo'
import { loadoutUncertain } from './comboIndex'
import type { LevelEvent } from './types'

export interface GuideJourney {
  trioKey: string
  classes: ClassAbbr[]
  startTs: number | null
  startLevel: number | null
  source: 'detected' | 'manual' | null
  availableFrom: number
  reason: string | null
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

/** The current trio's key (`ENC/MNK/PAL`) when its three classes are known, else null: cheap, so a
 *  caller can find a hand-started run's key before asking for the run itself. */
export function currentTrioKey(combo: ComboSnap): string | null {
  const current = combo.current
  if (!combo.ready || current?.endTs !== null) return null
  return classesOf(current)?.join('/') ?? null
}

/** A hand-started run's key: one character on one server, one exact trio. */
export function journeyKey(character: string, server: string, trioKey: string): string {
  return `${character}_${server}:${trioKey}`.toLowerCase()
}

/** Detect a run only from recorded level-ups of the trustworthy current trio. */
export function guideJourney({ combo, levels, manualStart, now }: GuideJourneyInput): GuideJourney | null {
  const current = combo.current
  if (!combo.ready || current?.endTs !== null || !Number.isFinite(now)) return null
  const classes = classesOf(current)
  if (!classes || !Number.isFinite(current.startHi) || current.startHi > now) return null
  const trioKey = classes.join('/')
  const boundary = contiguousStart(combo, current, trioKey)
  if (!Number.isFinite(boundary) || boundary > now) return null
  const { recorded, availableFrom } = currentLevels(levels, boundary, now)
  return {
    trioKey, classes, availableFrom,
    ...runStart(recorded, validManual(manualStart, availableFrom, now))
  }
}
