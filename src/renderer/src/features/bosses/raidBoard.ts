// bosses/raidBoard.ts — the Raid Targets board's layout rules (owner approved the List / Tile redesign,
// 2026-12-11, from the clickable mockup): which way the roster is drawn and how that choice is stored, the
// zone sections of one era in progression order, the zone header's count in the mode's reading, and the
// density (Compact / Medium / Comfortable / Large in both layouts since 2026-12-12). Pure, so tests read it; the views
// only draw what it says.

import type { RaidEra } from '@shared/types'
import type { TargetStatus } from './bossStatus'
// RELATIVE value import (node-tested; `@shared` does not resolve there).
import { categoryRank } from './raidEras'

/** LIST: dense rows under zone headers, zones flowing into columns. TILE: portraits in zone boxes with a detail column. */
export type BossLayout = 'list' | 'tile'

/** Stored beside the density (`eq.bossDensity`), and shared in a settings bundle the same way. */
export const BOSS_LAYOUT_KEY = 'eq.bossView'

/**
 * The stored layout. Absent or foreign is TILE: the portrait grid is the look the tab had before the
 * redesign, so an existing user opens on what they knew and chooses List themselves. The switch reads
 * TILE | LIST, the default first (owner, 2026-12-15).
 */
export function parseBossLayout(v: string | null): BossLayout {
  return v === 'list' ? 'list' : 'tile'
}

/** One zone section of an era: its category name and its targets in roster order. */
export interface ZoneSection<T> {
  category: string
  rows: T[]
}

/** An era's targets cut into its zone sections, in the era's progression order (an unlisted zone last). */
export function zoneSections<T extends { target: { category: string } }>(era: RaidEra, list: readonly T[]): ZoneSection<T>[] {
  const map = new Map<string, T[]>()
  for (const s of list) {
    const rows = map.get(s.target.category)
    if (rows) rows.push(s)
    else map.set(s.target.category, [s])
  }
  return [...map.entries()]
    .sort((a, b) => categoryRank(era, a[0]) - categoryRank(era, b[0]))
    .map(([category, rows]) => ({ category, rows }))
}

/**
 * A zone header's `(x/n)`: x in the MODE's reading (owner-approved in the mockup, 2026-12-11) - defeated
 * on Overall, locked this week on This Week, the same reading as the era panels and the tally. It used to
 * count all-time kills even on This Week, so a zone header disagreed with the panel above it.
 */
export function zoneCount(rows: readonly TargetStatus[], lockOf?: (s: TargetStatus) => readonly unknown[]): string {
  const n = lockOf ? rows.filter((s) => lockOf(s).length > 0).length : rows.filter((s) => s.killed).length
  return `${String(n)}/${String(rows.length)}`
}

/**
 * MINI BOSSES (owner, 2026-12-15, on the Kunark panel's 28 tiles: "uh, why are we seeing ALL Mini bosses here? should
 * be a toggle or something"; "mini's should be off and toggle should be "show mini bosses""). A target is a mini when
 * bosses.json says so (`mini`, set by scrape-bosses.ts from its source); the board leaves minis out of the roster,
 * its counts and its sections until the switch is on. Never a list of names here.
 */
export const SHOW_MINIS_LABEL = 'Show mini bosses'

/** The switch's stored word: `'1'` is on; absent or anything else is the default, off (minis hidden). */
export const BOSS_MINIS_KEY = 'eq.bosses.minis'

export const parseShowMinis = (v: string | null): boolean => v === '1'

/** A raid mini, by the data's own mark. */
export const isMini = (t: { mini?: boolean }): boolean => t.mini === true

/** The roster the board counts: every target with the switch on, the raid bosses alone with it off. */
export function rosterOfMinis<T extends { target: { mini?: boolean } }>(list: T[], showMinis: boolean): T[] {
  return showMinis ? list : list.filter((s) => !isMini(s.target))
}

/**
 * The note beside the switch while a search shows minis it would otherwise hide ("Mini bosses hidden: showing a
 * match"), or null when there is nothing to say: the switch is on, or no shown entry is a mini.
 */
export function minisSearchNote(shown: readonly { target: { mini?: boolean } }[], showMinis: boolean): string | null {
  if (showMinis) return null
  const n = shown.filter((s) => isMini(s.target)).length
  if (n === 0) return null
  return `Mini bosses hidden: showing ${n === 1 ? 'a match' : `${String(n)} matches`}`
}

/**
 * How much each boss shows, smallest to biggest, the same four sizes in List and Tile (owner, 2026-12-12:
 * "let's do 4 sizes on each, biggest being LARGE"). One remembered value for both layouts.
 */
export const BOSS_DENSITIES = ['compact', 'medium', 'comfortable', 'large'] as const
export type BossDensity = (typeof BOSS_DENSITIES)[number]

/** Stored as before the redesign, and shared in a settings bundle (the raw word; `replace` merge). */
export const BOSS_DENSITY_KEY = 'eq.bossDensity'

/**
 * The size a player with no saved choice gets: Comfortable, beside the Tile default (owner, 2026-12-15: "also flip
 * the order so tile is before list and default to tile with comfortable"). Compact until then.
 */
export const DEFAULT_BOSS_DENSITY: BossDensity = 'comfortable'

/**
 * The stored density. Every word an earlier build wrote keeps its meaning (compact, comfortable, and the Tile's
 * large of 2026-12-12), so a saved choice stands; absent or foreign is the default.
 */
export function parseBossDensity(v: string | null): BossDensity {
  return (BOSS_DENSITIES as readonly (string | null)[]).includes(v) ? (v as BossDensity) : DEFAULT_BOSS_DENSITY
}

/**
 * The detail panel's column on the right, per layout, and the List's column width per density. Measured at
 * 1280 in the app frame (see BRANCH_NOTES "Raid board redesign" for the counts these give).
 */
export const DETAIL_PANEL_WIDTH: Record<BossLayout, number> = { tile: 340, list: 300 }
export const LIST_COLUMN: Record<BossDensity, number> = { compact: 272, medium: 360, comfortable: 470, large: 560 }
