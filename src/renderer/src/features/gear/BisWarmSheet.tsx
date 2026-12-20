// gear/BisWarmSheet.tsx — THE BEST IN SLOT SHEET WORKED OUT WITH NOTHING ON SCREEN (owner, 2026-12-15: "best in slot page
// loads REALLY slow"; audits/2026-12-15-bis-speed.md). `BisWarmSheet` is the tab's own inputs and sheet hooks, with the
// stored choices and the same excluded and locked items, so the kept slots (useBisSheet.ts, lib/kept.ts) hold the answer
// the tab asks for and its first open reads it. `BisWarmWatch` decides when: once when the window is ready, then only when
// something the sheet is made of moved, never while the tab is open (bisWarm.tsx). Both draw nothing.

import { useEffect, useRef, useState, type JSX } from 'react'
import type { ProgressionSnap } from '@shared/types'
import type { View } from '../../appViews'
import { useMetVersion } from '../../lib/useMetInLog'
import { useModule } from '../../lib/useModule'
import { useDeity } from '../character/useDeity'
import { EMPTY_PROGRESSION } from '../leveling/progressionDelta'
import { useStatedLevel } from '../leveling/useStatedLevel'
import { useBisInputs, useBisSheet } from './useBisSheet'
import { useBisPrefs, useLoggedSkills } from './useBisData'
import { useExcludedItems } from './excludedItems'
import { useGearIndex, useGearOwnership } from './gearData'
import { useLockedItems } from './lockedItems'

export function BisWarmSheet(): null {
  const [prefs] = useBisPrefs()
  const inputs = useBisInputs(prefs)
  const excluded = useExcludedItems().keys
  const locked = useLockedItems().locks
  const { classes, deity, model, plus, statCaps, outside } = inputs
  useBisSheet(inputs.rows, prefs, { classes: classes.classes, deity, model, state: plus, statCaps, outside, excluded, locked })
  return null
}

/** Quiet this long after an input moved before the sheet is worked out again: a burst of loot is one warm-up. */
const SETTLE_MS = 5_000
/** How long one warm-up keeps the sheet's hooks mounted: the late inputs (spellbook, ownership read) land well inside it. */
const WARM_MS = 10_000

const stored = (key: string): string | null => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/**
 * WHAT THE SHEET IS MADE OF, CHEAPLY: each entry an identity the app already holds stable (the item rows, the ownership
 * map, the logged skills, the excluded and locked items) or a plain value (the stored board, classes, slider and Era
 * menu, read again on every render, and the watch renders on each tab switch; the deity; the stated level; the era
 * evidence). It moves only when one of them does. Inputs left out (AA ranks, the race, the spellbook) are worked out by
 * the tab on its next open, as before: a missed warm-up costs time, never a wrong sheet (the kept slots' own keys).
 */
function useWatchKey(): readonly unknown[] {
  const { rows } = useGearIndex()
  const ownership = useGearOwnership().map
  const skills = useLoggedSkills()
  const excluded = useExcludedItems().keys
  const locked = JSON.stringify(useLockedItems().locks)
  const deity = useDeity()
  const level = useStatedLevel(useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION).level
  const met = useMetVersion()
  return [rows, ownership, skills, excluded, locked, deity, level, met, stored('eq.gear.tiers'), stored('eq.gear.classes'), stored('eq.gear.upgrade'), stored('eq.era.off.bis')]
}

const same = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((k, i) => Object.is(k, b[i]))

/**
 * Warm once now, then again SETTLE_MS after the watched inputs last moved, if they differ from those last warmed (or last
 * seen with the tab open, which worked them out itself). Never while the tab is open. Nothing moved: no work.
 */
export function BisWarmWatch({ view }: { view: View }): JSX.Element | null {
  const next = useWatchKey()
  // The key held while nothing moves; each move counts, and restarts the quiet wait below (a burst of loot is one warm-up).
  const [key, setKey] = useState(next)
  const [moves, setMoves] = useState(0)
  if (!same(key, next)) {
    setKey(next)
    setMoves(moves + 1)
  }
  const latest = useRef(key)
  useEffect(() => {
    latest.current = key
  }, [key])
  const [warmed, setWarmed] = useState<readonly unknown[] | null>(null)
  const [warm, setWarm] = useState(true)
  const open = view === 'bis'
  const stale = warmed === null || !same(warmed, key)
  useEffect(() => {
    // Open, the tab works the sheet out itself: what it shows counts as warmed.
    if (open && stale) setWarmed(latest.current)
  }, [open, stale])
  useEffect(() => {
    if (warm) {
      const t = setTimeout(() => {
        setWarmed(latest.current)
        setWarm(false)
      }, WARM_MS)
      return () => clearTimeout(t)
    }
    if (open || !stale) return undefined
    const t = setTimeout(() => setWarm(true), SETTLE_MS)
    return () => clearTimeout(t)
  }, [warm, open, stale, moves])
  return warm && !open ? <BisWarmSheet /> : null
}
