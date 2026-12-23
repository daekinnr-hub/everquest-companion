// Renderer-local COMBAT view preferences — the same idiom as `eq.combat.scope` in useCombat.ts
// (localStorage, renderer-side, no store/IPC round trip), with one addition it needs and that
// one didn't: these prefs are read by surfaces that never share a mount.
//
// The Preferences tab writes them; the Combat tab, the Overview card AND the floating overlay
// meters read them. App.tsx's `ViewContent` mounts exactly ONE feature view at a time, so a plain
// `useState` initialised from localStorage would already be correct on the next mount — but a
// same-document `localStorage.setItem` fires no 'storage' event, so anything that IS mounted
// alongside the writer (a preference and its own live example, today or tomorrow) would go
// stale. The tiny subscription below closes that: one write notifies every reader in this
// window, so "changing it applies live" is structural instead of incidental.
//
// AND ACROSS WINDOWS, WHICH IS WHY THE OVERLAY MAY READ IT (measured, 2026-08-04). The overlay is
// a second renderer entry in a second BrowserWindow, so the in-window `listeners` set below can
// never reach it. It doesn't have to: every window of this app is ONE ORIGIN, so localStorage is
// literally the same store and the cross-document 'storage' event does the notifying. Verified in
// this Electron rather than assumed, on the case that could plausibly have differed — two
// `file://` documents (the packaged app's `index.html` and `overlay.html`, loaded by path, no
// dev server): both report `location.origin === 'file://'`, a write in one is readable in the
// other, and the other receives a `storage` event carrying the new value. So the overlay reads
// the SAME key by the SAME hook, and no copy of this preference is ever routed over IPC.

import { useCallback, useMemo, useSyncExternalStore } from 'react'
// The vocabulary — defaults, guards and degrades — lives in a DOM-free module beside this one so
// it can be node-tested (combatPrefs.ts says why). This file is the storage half and nothing else.
import {
  COMBAT_TAB_SCOPE_KEY,
  DEFAULT_METER_SCOPE,
  DPS_MODE_KEY,
  HIDDEN_LINES_KEY,
  LEGACY_PET_ROW_KEY,
  METER_SCOPE_KEY,
  PET_LAYOUT_KEY,
  PET_SPLIT_LAYOUT_KEY,
  PETS_TOGETHER_KEY,
  parseHiddenLines,
  petPackOpts,
  petsSplit,
  readCombatTabScope,
  readDpsMode,
  readMeterScope,
  readPetLayout,
  readPetsTogether,
  serializeHiddenLines,
  toggleHiddenLine,
  toggledLayout,
  writeDpsMode,
  writePetsTogether,
  type ChartLineKey,
  type PetLayout
} from './combatPrefs'
import type { MeterScope } from '@shared/roster'
import type { PetPackOpts } from '@shared/combatPetPacks'
import type { DpsMode } from '@shared/meterDpsMode'
import { SELF_METER_NAME_KEY } from './selfMeterLabel'

const listeners = new Set<() => void>()

function notifyAll(): void {
  for (const l of [...listeners]) l()
}

/**
 * One 'storage' listener for the whole module, attached while anything is subscribed. That event
 * fires ONLY for writes made in ANOTHER document of this origin (the spec excludes the writer),
 * which is exactly the cross-window half: Preferences flips the switch in the main window and the
 * floating overlay re-renders without a poll, a patch or an IPC channel of its own.
 */
function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  if (listeners.size === 1) window.addEventListener('storage', notifyAll)
  return () => {
    listeners.delete(cb)
    if (listeners.size === 0) window.removeEventListener('storage', notifyAll)
  }
}

/**
 * Bits a blocked store refused to keep (a renderer without storage). The switch still flips for
 * this session — it just isn't remembered — and a read or a write never throws.
 */
const unsaved = new Map<string, boolean>()

/** '1'/'0' rather than JSON: these are one-bit view prefs and the value should be readable in
 *  devtools at a glance. An absent key is the DEFAULT, never `false` — a user who has never
 *  touched the setting has not turned it off. */
function read(key: string, dflt: boolean): boolean {
  const kept = unsaved.get(key)
  if (kept !== undefined) return kept
  try {
    const v = localStorage.getItem(key)
    return v === null ? dflt : v === '1'
  } catch {
    return dflt
  }
}

/**
 * THE RAW STRING BEHIND ONE KEY, live across every reader in this window and every other window
 * of this origin — the same subscription the boolean prefs use, with no interpretation of its own.
 *
 * It exists for the prefs that are not one bit: today the persisted combat DRILL (JOS-116), whose
 * value is a small JSON blob that `drillMemory.ts` parses and validates. Keeping the storage
 * primitive here and the vocabulary there is what lets the drill's shaping be node-tested without
 * a DOM: this hook is the only part that needs one.
 *
 * `null` means absent — never the empty string, which is a value a writer could legitimately mean.
 */
export function useRawPref(key: string): [string | null, (v: string | null) => void] {
  const value = useSyncExternalStore<string | null>(
    subscribe,
    () => localStorage.getItem(key),
    () => null
  )
  const set = useCallback(
    (v: string | null) => {
      if (v === null) localStorage.removeItem(key)
      else localStorage.setItem(key, v)
      notifyAll()
    },
    [key]
  )
  return [value, set]
}

function write(key: string, v: boolean): void {
  try {
    localStorage.setItem(key, v ? '1' : '0')
    unsaved.delete(key)
  } catch {
    unsaved.set(key, v)
  }
  // The writing document gets no 'storage' event of its own, so notify it directly. Other
  // windows are served by the listener above — hence exactly one notification each, never two.
  notifyAll()
}

/** One persisted boolean view pref, live across every mounted reader in this window. */
export function useBoolPref(key: string, dflt: boolean): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key, dflt),
    () => dflt
  )
  const set = useCallback((v: boolean) => write(key, v), [key])
  return [value, set]
}

/** A layout a blocked store refused to keep: it still applies for this session (see `unsaved`). */
let unsavedLayout: PetLayout | null = null

/** A stored string, or null when the store is absent or refuses the read. */
function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/**
 * WHERE A PET'S DAMAGE SHOWS (combatPrefs.PetLayout). Read by the Combat dashboard, the Overview
 * DPS card AND the floating overlay meters; Preferences > Combat writes it, and so does the meters'
 * Split pets toggle (`usePetSplit` below). It replaced the one-bit `eq.combat.petRow` switch, whose
 * stored answer is still read when this key is absent.
 */
export function usePetLayout(): [PetLayout, (v: PetLayout) => void] {
  const value = useSyncExternalStore<PetLayout>(
    subscribe,
    () => {
      const layout = readRaw(PET_LAYOUT_KEY)
      const legacy = readRaw(LEGACY_PET_ROW_KEY)
      return unsavedLayout ?? (layout === null && legacy === null ? 'grouped' : readPetLayout(layout, legacy))
    },
    () => 'grouped'
  )
  const set = useCallback((v: PetLayout) => {
    try {
      localStorage.setItem(PET_LAYOUT_KEY, v)
      unsavedLayout = null
    } catch {
      unsavedLayout = v
    }
    notifyAll()
  }, [])
  return [value, set]
}

/**
 * THE METERS' "Split pets" TOGGLE (owner, 2026-12-14; combatPrefs.petsSplit): on while the layout
 * gives each pet a line of its own, off while every pet is inside its owner's bar. A press writes
 * the layout key above, so every meter in every window follows (the `storage` event, top of this
 * file); merging remembers which split layout was on (`PET_SPLIT_LAYOUT_KEY`) so the next press
 * brings that one back. Drawn on the damage overlay's tools row and the Combat tab's meter header.
 */
export function usePetSplit(): [boolean, () => void] {
  const [layout, setLayout] = usePetLayout()
  const [remembered, setRemembered] = useRawPref(PET_SPLIT_LAYOUT_KEY)
  const toggle = useCallback(() => {
    if (petsSplit(layout)) setRemembered(layout)
    setLayout(toggledLayout(layout, remembered))
  }, [layout, remembered, setLayout, setRemembered])
  return [petsSplit(layout), toggle]
}

/**
 * ONE OWNER'S PETS IN ONE BAR (combatPrefs.PETS_TOGETHER_KEY). Read by the same three meters as the
 * layout; only Preferences > Combat writes it.
 */
export function usePetsTogether(): [boolean, (v: boolean) => void] {
  const [raw, setRaw] = useRawPref(PETS_TOGETHER_KEY)
  const set = useCallback((v: boolean) => setRaw(writePetsTogether(v)), [setRaw])
  return [readPetsTogether(raw), set]
}

/**
 * WHAT A METER ROW'S DPS DIVIDES BY, Fight | Active | Both (combatPrefs.DPS_MODE_KEY). Read by every
 * damage meter (the Combat tab, the Overview card, the floating overlays). Three places write it, all
 * through this hook: Preferences > Combat, the Combat tab's lens-line switch (DpsModeSwitch.tsx) and
 * the damage overlay's tools row (overlay/meterDpsTools.tsx); every reader in every window follows
 * the write live (the `storage` event, top of this file). Absent is Fight.
 */
export function useDpsMode(): [DpsMode, (m: DpsMode) => void] {
  const [raw, setRaw] = useRawPref(DPS_MODE_KEY)
  const set = useCallback((m: DpsMode) => setRaw(writeDpsMode(m)), [setRaw])
  return [readDpsMode(raw), set]
}

/** The switch as the row builder takes it, with the name your own pets' row goes under.
 *  That name follows "Show my character name instead of You" (SELF_METER_NAME_KEY; owner, relayed
 *  2026-12-03: "Drywrought's Pets" with it on, "Your Pets" with it off), so your pets' row never
 *  names you while your own row reads "You". Memoised so a meter's own `useMemo` over the panel
 *  does not churn. */
export function usePetPack(selfName: string | null): PetPackOpts | null {
  const [on] = usePetsTogether()
  const [showName] = useBoolPref(SELF_METER_NAME_KEY, false)
  const name = showName ? selfName : null
  return useMemo(() => petPackOpts(on, name), [on, name])
}

/**
 * THE DPS CURVE'S HIDDEN LINES (JOS-264) — the legend's own state, live across every reader.
 *
 * The array identity is memoised on the RAW STRING, not rebuilt per render: it is a `useMemo`
 * dependency of the chart geometry downstream, and a fresh array every render would re-derive the
 * whole curve on every snapshot tick — the one thing the memo chain in DpsOverTime exists to
 * prevent. Nothing hidden serializes to an ABSENT key (combatPrefs), so un-hiding the last line
 * leaves the store exactly as a fresh install found it.
 */
export function useHiddenChartLines(): [readonly ChartLineKey[], (k: ChartLineKey) => void] {
  const [raw, setRaw] = useRawPref(HIDDEN_LINES_KEY)
  const hidden = useMemo(() => parseHiddenLines(raw), [raw])
  const toggle = useCallback(
    (k: ChartLineKey) => {
      setRaw(serializeHiddenLines(toggleHiddenLine(hidden, k)))
    },
    [hidden, setRaw]
  )
  return [hidden, toggle]
}

/**
 * THE METER SCOPE — You / Group / Everyone (docs/plans/group-model.md §2).
 *
 * ONE GLOBAL PREFERENCE, ONE KEY (JOS-115, owner: the inline You/Group/Everyone control "is shown
 * INLINE on every combat surface and is too crowded"). It used to be a per-surface value written by
 * a chip on each surface — `eq.combat.meterScope.combat`, `.overlay.fight`, and one per overlay
 * kind — on the theory that a docked meter and a pinned two-inch overlay get asked different
 * questions. In practice that was three controls to find and three answers to keep straight for one
 * question ("whose damage am I looking at"), and the surfaces disagreeing was the common case
 * rather than the useful one. Now every damage and healing meter in the app reads THIS key, and
 * only Preferences > Combat writes it. (The Combat tab may hold a pick of its own over it since
 * 2026-11-17: `useCombatTabScope` below.)
 *
 * The old per-surface keys are INERT, not migrated: they are view state a user can restate in one
 * click, and reading three of them to guess which one the "real" answer was would be a coin flip
 * dressed as a migration.
 *
 * DEFAULT 'everyone' — for a fresh install and for an absent key alike (JOS-229; it was 'group'
 * from JOS-115 until then, and combatPrefs.DEFAULT_METER_SCOPE carries the argument). The short
 * version: an inferred roster can be incomplete as easily as empty, and a meter missing a real
 * group-mate's bars reads as a broken meter. Only the ABSENT key moves — a stored 'group' is an
 * answer the user gave and is handed straight back.
 *
 * A value that is not one of the three — a hand-edited localStorage, a key written by a future
 * build — degrades to the default rather than rendering an empty meter (combatPrefs.readMeterScope).
 */
export function useMeterScope(): [MeterScope, (v: MeterScope) => void] {
  const value = useSyncExternalStore<MeterScope>(
    subscribe,
    () => readMeterScope(localStorage.getItem(METER_SCOPE_KEY)),
    () => DEFAULT_METER_SCOPE
  )
  const set = useCallback((v: MeterScope) => {
    localStorage.setItem(METER_SCOPE_KEY, v)
    // A pick in Preferences sets every meter, so it also drops the Combat tab's own pick.
    localStorage.removeItem(COMBAT_TAB_SCOPE_KEY)
    notifyAll()
  }, [])
  return [value, set]
}

/**
 * THE COMBAT TAB'S SCOPE (fork owner, 2026-11-17): the tab's own pick when it has one, else the
 * preference above. Its setter writes the tab's key alone, so a click on the tab's scope word
 * never moves the overlays or the Overview card.
 */
export function useCombatTabScope(): [MeterScope, (v: MeterScope) => void] {
  const value = useSyncExternalStore<MeterScope>(
    subscribe,
    () => readCombatTabScope(localStorage.getItem(COMBAT_TAB_SCOPE_KEY), readMeterScope(localStorage.getItem(METER_SCOPE_KEY))),
    () => DEFAULT_METER_SCOPE
  )
  const set = useCallback((v: MeterScope) => {
    localStorage.setItem(COMBAT_TAB_SCOPE_KEY, v)
    notifyAll()
  }, [])
  return [value, set]
}
