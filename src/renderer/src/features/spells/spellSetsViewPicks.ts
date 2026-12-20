// spells/spellSetsViewPicks.ts - WHAT THE SPELL SETS TAB REMEMBERS ACROSS PANES AND TABS (fork #13).
//
// Owner, 2026-12-01: "also when i swtch tabs i'm losing my selections on the Suggested set". The
// tab unmounts a pane when another is picked, and the app unmounts the view when another tab is
// opened (AGENTS.md: a view unmounts on every tab switch, so `useState` in one is a promise you
// cannot keep). So the picks live here, one value for the window, read from localStorage on first
// use and written on every change, the way the group is (spellSetParty.ts): which pane is open, the
// suggested kind, Simulate upgrade, the "Mote up higher spells" box (owner, 2026-12-08), the saved set being compared, whether "Left out, and why" is
// open, whether the diff's "spells already match" line is open, the reference list's "Only spells
// in a line" chip, the character file the Saved Set Workbench shows (and the Suggested pane saves
// into), and the workbench palette's source chip. The staged edits themselves are in memory (spellSetStageStore.ts). The typed level and the Undead box stay where they were (spellLinesPicks.ts, in
// memory, shared with the overlay).
//
// A stored value degrades, never errors (JOS-105): anything unreadable reads as the default.
// Relative imports and no MUI: node-tested in tests/spellSetsViewPicks.test.mts.

import { useSyncExternalStore } from 'react'
import { spellMaxRankNow } from '../../../../shared/eraScope'
import type { SuggestPaneKind } from '../../../../shared/spellSetSuggest'
import { readKey, writeKey } from './spellSetParty'

export const SPELL_SETS_VIEW_KEY = 'eq.spells.setsView'

/** The tab's panes; ids keep their first names (`lines` is the Suggested set, `ref` Spell lines). */
export const SPELL_SETS_PANES = ['lines', 'sets', 'ref'] as const
export type SpellSetsPane = (typeof SPELL_SETS_PANES)[number]

const KINDS = ['buff', 'permanent', 'heal', 'damage', 'pet'] as const satisfies readonly SuggestPaneKind[]

/** The workbench palette's sources: a suggested kind, or every spell the classes cast. */
export const PALETTE_SOURCES = [...KINDS, 'all'] as const
export type PaletteSource = (typeof PALETTE_SOURCES)[number]

export interface SpellSetsViewPicks {
  pane: SpellSetsPane
  /** the suggested kind chip; null shows none */
  kind: SuggestPaneKind | null
  /** Simulate upgrade, 0 = the ranks the log saw */
  tier: number
  /** "Mote up higher spells": offer spells above the level an upgrade makes usable now (spellMoteDown.ts) */
  moteDown: boolean
  /** Compare a saved set: the choice's key (`<file>|<slot>`), '' for none */
  compare: string
  /** "Left out, and why" open */
  leftOut: boolean
  /** the Suggested diff's "K spells already match" line open */
  sameOpen: boolean
  /** the Saved Set Workbench's character file; null = the player's own */
  file: string | null
  /** the reference list's "Only spells in a line" chip */
  linesOnly: boolean
  /** the workbench palette's source chip */
  palette: PaletteSource
}

export const DEFAULT_SPELL_SETS_VIEW: SpellSetsViewPicks = {
  pane: 'lines',
  kind: null,
  tier: 0,
  moteDown: false,
  compare: '',
  leftOut: false,
  sameOpen: false,
  file: null,
  linesOnly: false,
  palette: 'buff'
}

function oneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === 'string' && (list as readonly string[]).includes(v)
}

/** Simulate upgrade's top rank is today's cap (`spellMaxRankNow`); a stored tier past it reads as 0. */
function isTier(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= spellMaxRankNow()
}

function isFile(v: unknown): v is string {
  return typeof v === 'string' && v !== ''
}

function readObject(raw: string | null): Record<string, unknown> | null {
  try {
    const o: unknown = raw === null ? null : JSON.parse(raw)
    return typeof o === 'object' && o !== null && !Array.isArray(o) ? (o as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** The stored text read back; any field that is missing or wrong is the default. */
export function parseSpellSetsView(raw: string | null): SpellSetsViewPicks {
  const r = readObject(raw)
  if (r === null) return DEFAULT_SPELL_SETS_VIEW
  const d = DEFAULT_SPELL_SETS_VIEW
  return {
    pane: oneOf(SPELL_SETS_PANES, r.pane) ? r.pane : d.pane,
    kind: oneOf(KINDS, r.kind) ? r.kind : d.kind,
    tier: isTier(r.tier) ? r.tier : d.tier,
    moteDown: typeof r.moteDown === 'boolean' ? r.moteDown : d.moteDown,
    compare: typeof r.compare === 'string' ? r.compare : d.compare,
    leftOut: typeof r.leftOut === 'boolean' ? r.leftOut : d.leftOut,
    sameOpen: typeof r.sameOpen === 'boolean' ? r.sameOpen : d.sameOpen,
    file: isFile(r.file) ? r.file : d.file,
    linesOnly: typeof r.linesOnly === 'boolean' ? r.linesOnly : d.linesOnly,
    palette: oneOf(PALETTE_SOURCES, r.palette) ? r.palette : d.palette
  }
}

let stored: SpellSetsViewPicks | null = null
const listeners = new Set<() => void>()

function picksNow(): SpellSetsViewPicks {
  stored ??= parseSpellSetsView(readKey(SPELL_SETS_VIEW_KEY))
  return stored
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Change some picks, store them, and tell every reader in this window. */
export function setSpellSetsView(change: Partial<SpellSetsViewPicks>): void {
  const now = picksNow()
  const next = { ...now, ...change }
  if ((Object.keys(next) as (keyof SpellSetsViewPicks)[]).every((k) => Object.is(next[k], now[k]))) return
  stored = next
  writeKey(SPELL_SETS_VIEW_KEY, JSON.stringify(next))
  for (const l of listeners) l()
}

/** The picks now, outside React (tests, handlers). */
export function spellSetsViewNow(): SpellSetsViewPicks {
  return picksNow()
}

/** Forget the held value so the next read goes to storage again (tests). */
export function resetSpellSetsViewForTest(): void {
  stored = null
}

/** The tab's remembered picks: the same value in every pane of this window. */
export function useSpellSetsView(): SpellSetsViewPicks {
  return useSyncExternalStore(subscribe, picksNow)
}
