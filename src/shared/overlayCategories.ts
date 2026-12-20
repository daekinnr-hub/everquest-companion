// overlayCategories.ts — WHICH GROUP EACH OVERLAY IS LISTED UNDER (owner, 2026-11-28: "too many
// overlays, can we group them into categories with headers?").
//
// One map for every surface that lists the overlay on/off switches: the title bar's Overlay menu
// and Preferences → Overlays → Show overlays (components/OverlayToggleList.tsx draws both). Keyed
// by the whole `OverlayKind` union, so a new kind does not compile until it picks a group, and
// tests/overlayCategories.test.mts says so again at run time.

import type { OverlayKind } from './types'

export type OverlayCategory = 'combat' | 'timers' | 'world' | 'info'

/** The groups in the order a list shows them. */
export const OVERLAY_CATEGORY_ORDER: readonly OverlayCategory[] = ['combat', 'timers', 'world', 'info']

/** Each group's header. */
export const OVERLAY_CATEGORY_LABEL: Record<OverlayCategory, string> = {
  combat: 'Combat',
  timers: 'Timers & buffs',
  world: 'World & loot',
  info: 'Progress & info'
}

/** The group of every kind. The toast and the alert banner are not in the on/off list (they
 *  appear by themselves), but they still carry a group so the map stays whole. */
export const OVERLAY_KIND_CATEGORY: Record<OverlayKind, OverlayCategory> = {
  fight: 'combat',
  overall: 'combat',
  'heal-fight': 'combat',
  'heal-overall': 'combat',
  swing: 'combat',
  meleeAccuracy: 'combat',
  buffs: 'timers',
  debuffs: 'timers',
  respawn: 'timers',
  mapPins: 'world',
  skyQuests: 'world',
  quests: 'world',
  crawl: 'world',
  zoneLoot: 'world',
  conCard: 'world',
  xp: 'info',
  statLine: 'info',
  events: 'info',
  gaps: 'info',
  spellSet: 'info',
  motes: 'info',
  toast: 'info',
  alertBanner: 'info'
}

export interface OverlayGroup<T> {
  category: OverlayCategory
  label: string
  items: T[]
}

/** `items` cut into groups, in group order; each group keeps the items' own order, and a group
 *  with no item is left out. */
export function groupByCategory<T>(items: readonly T[], kindOf: (item: T) => OverlayKind): OverlayGroup<T>[] {
  return OVERLAY_CATEGORY_ORDER.map((category) => ({
    category,
    label: OVERLAY_CATEGORY_LABEL[category],
    items: items.filter((item) => OVERLAY_KIND_CATEGORY[kindOf(item)] === category)
  })).filter((g) => g.items.length > 0)
}
