// overlayList.ts: WHAT THE OVERLAY ON/OFF LISTS DRAW (owner, 2026-12-17: "collapsable headers now for this
// drop down overlay thing", "so they can favorite an overlay and a option to only show favoriates"; "that same
// functionality needs to extend to this page"). Pure: the stored values read back, and the groups with what
// each header says. Drawn by components/OverlayToggleList.tsx (the title bar's menu) and OverlayListPanel.tsx
// (the Overlays page and Preferences).
//
// THE STARS ARE ONE LIST, everywhere. FAVORITES ONLY and THE FOLDS are each place's own: a short menu over the
// game and a whole page to set things up on are the point of having both.
//
// FAVORITES ONLY IS FLAT. Its rows are few and picked by hand, so they need no headers, and a folded header
// could never hide a favorite. With no star it has nothing to list, so it reads as off.

import type { OverlayKind } from './types'
import { OVERLAY_CATEGORY_ORDER, groupByCategory, type OverlayCategory } from './overlayCategories'

/** Where a list is drawn, for what it keeps of its own. Preferences and the Overlays page share `page`. */
export type OverlayListPlace = 'menu' | 'page'

export const OVERLAY_FAVORITES_KEY = 'eq.overlays.favorites'
export const overlayFavoritesOnlyKey = (place: OverlayListPlace): string => `eq.overlays.${place}.favoritesOnly`
export const overlayFoldsKey = (place: OverlayListPlace): string => `eq.overlays.${place}.folded`

/** A stored JSON list read back as the ids in `known`, in that order; anything else is an empty list. */
export function readStoredIds<T extends string>(raw: string | null, known: readonly T[]): T[] {
  try {
    const v: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(v) ? known.filter((id) => v.includes(id)) : []
  } catch {
    return []
  }
}

/** The list with `id` put in or taken out, as stored; null (no key) when nothing is left. */
export function toggledIds<T extends string>(ids: readonly T[], id: T): string | null {
  const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
  return next.length === 0 ? null : JSON.stringify(next)
}

export const readFolds = (raw: string | null): OverlayCategory[] => readStoredIds(raw, OVERLAY_CATEGORY_ORDER)

export interface OverlayListGroup<T> {
  category: OverlayCategory
  label: string
  items: T[]
  folded: boolean
  /** the kinds of it that are open */
  on: OverlayKind[]
}

export interface OverlayListView<T> {
  /** favorites only: the rows, no headers; null when the groups are drawn */
  flat: T[] | null
  groups: OverlayListGroup<T>[]
  /** rows favorites only leaves out, and how many of those are open */
  hidden: number
  hiddenOn: number
}

export interface OverlayListInput {
  open: Readonly<Record<OverlayKind, boolean>>
  favorites: readonly OverlayKind[]
  only: boolean
  folded: readonly OverlayCategory[]
}

export function overlayListView<T>(rows: readonly T[], kindOf: (row: T) => OverlayKind, s: OverlayListInput): OverlayListView<T> {
  const starred = rows.filter((r) => s.favorites.includes(kindOf(r)))
  if (s.only && starred.length > 0) {
    const out = rows.filter((r) => !s.favorites.includes(kindOf(r)))
    return { flat: starred, groups: [], hidden: out.length, hiddenOn: out.filter((r) => s.open[kindOf(r)]).length }
  }
  const groups = groupByCategory(rows, kindOf).map((g) => ({
    ...g,
    folded: s.folded.includes(g.category),
    on: g.items.map(kindOf).filter((k) => s.open[k])
  }))
  return { flat: null, groups, hidden: 0, hiddenOn: 0 }
}

/** A header's count: "2 of 5 on", "none on". */
export const onWords = (on: number, of: number): string => (on === 0 ? 'none on' : `${String(on)} of ${String(of)} on`)

/** What favorites only leaves out, for the line under it: "not favorites, 2 of them on". */
export const hiddenWords = (hiddenOn: number): string => (hiddenOn === 0 ? 'not favorites' : `not favorites, ${String(hiddenOn)} of them on`)
