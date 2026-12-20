// overviewAddable.ts — the Overview widgets a player can add more than once, each with its own
// saved settings (plan Phase 2, owner ask 2026-11-27: "like bazaar they could put a specific item
// or search with specific settings"). Pure.
//
// A fixed card (Damage, Motes ...) is in the page once and has no settings; it lives in
// overviewLayout.ts's catalog. An ADDABLE widget is a type here: each copy the player adds is its
// own entry in the layout, with its own id and its own settings, read through the type's
// normalizer below (the only door from a stored value). A new type is one row here, a settings
// shape with its normalizer, and one component in the renderer's registry.

import { bazaarSearchLabel, defaultBazaarSavedSearch, normalizeBazaarSavedSearch, type BazaarSavedSearch } from './bazaarSavedSearch'
import { defaultRespawnSavedPick, normalizeRespawnSavedPick, respawnPickLabel, type RespawnSavedPick } from './respawnSavedPick'
import { defaultLootSavedSearch, lootSearchLabel, normalizeLootSavedSearch, type LootSavedSearch } from './lootSavedSearch'
import { defaultFactionSavedPick, factionPickLabel, normalizeFactionSavedPick, type FactionSavedPick } from './factionSavedPick'

/** Each addable type's settings. */
export interface OverviewSettingsByType {
  bazaar: BazaarSavedSearch
  timers: RespawnSavedPick
  loot: LootSavedSearch
  factions: FactionSavedPick
}

export type OverviewAddableType = keyof OverviewSettingsByType

export interface OverviewAddableDef<S> {
  /** The Customize dialog's "Add" name, and the edit bar's name before a widget has its own. */
  label: string
  /** One sentence for the Add button's tooltip. */
  hint: string
  defaultWidth: 1 | 2 | 3 | 4
  minWidth: 1 | 2 | 3 | 4
  /** Live widgets describe "now" and wait out the startup replay; the others are history. */
  live: boolean
  normalize: (raw: unknown) => S
  /** A new copy's settings, before the player changes any. */
  make: () => S
  /** The widget's title, from its settings. */
  describe: (s: S) => string
}

export const OVERVIEW_ADDABLE: { readonly [T in OverviewAddableType]: OverviewAddableDef<OverviewSettingsByType[T]> } = {
  bazaar: {
    label: 'Auction House search',
    hint: 'Prices for one item or search, with its own filters.',
    defaultWidth: 2,
    minWidth: 1,
    live: false,
    normalize: normalizeBazaarSavedSearch,
    make: defaultBazaarSavedSearch,
    describe: bazaarSearchLabel
  },
  timers: {
    label: 'Respawn timers',
    hint: 'Clocks for the watched mobs you pick, in any zone.',
    defaultWidth: 1,
    minWidth: 1,
    live: true,
    normalize: normalizeRespawnSavedPick,
    make: defaultRespawnSavedPick,
    describe: respawnPickLabel
  },
  loot: {
    label: 'Loot search',
    hint: 'One item, zone or mob: how many you looted, and the newest.',
    defaultWidth: 1,
    minWidth: 1,
    live: false,
    normalize: normalizeLootSavedSearch,
    make: defaultLootSavedSearch,
    describe: lootSearchLabel
  },
  factions: {
    label: 'Factions',
    hint: 'Standing with the factions you pick, live from the Factions tab.',
    defaultWidth: 1,
    minWidth: 1,
    live: false,
    normalize: normalizeFactionSavedPick,
    make: defaultFactionSavedPick,
    describe: factionPickLabel
  }
}

export const OVERVIEW_ADDABLE_TYPES = Object.keys(OVERVIEW_ADDABLE) as OverviewAddableType[]

export function isOverviewAddableType(v: unknown): v is OverviewAddableType {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(OVERVIEW_ADDABLE, v)
}

/** How many added widgets one layout keeps; a stored list longer than this is cut. */
export const OVERVIEW_MAX_ADDED = 24
