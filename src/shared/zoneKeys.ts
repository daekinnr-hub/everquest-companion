// shared/zoneKeys.ts — the app's lookup of the zones that need a key to enter: the key's name and how to get it
// (owner, 2026-12-08). The table is src/shared/zoneKeys.json, written by scripts/gen-zone-keys.mts from the
// wiki's own key pages (shared/zoneKeysParse.ts says what is read and what is not). Pure.

import type { ZoneKeySeller } from './zoneKeysParse'
import DATA from './zoneKeys.json'

/** A quest that gives the key: its wiki page, and whether the Quests tab has it. */
export interface ZoneKeyQuest {
  page: string
  /** the Quests tab's catalog holds this page, so a link can open it there */
  catalog: boolean
}

/** One zone that needs a key. */
export interface ZoneKey {
  /** the zone's wiki page title */
  zone: string
  /** the zone's map stem (`shared/zones.ts`) */
  stem: string
  /** the key item's name */
  key: string
  quests: ZoneKeyQuest[]
  soldBy: ZoneKeySeller[]
  /** the items its key quests link as needed for this key (shared/zoneKeysParse.ts `keyQuestPieces`), page order */
  pieces: string[]
}

export interface ZoneKeysFile {
  keys: ZoneKey[]
}

const BY_STEM: ReadonlyMap<string, ZoneKey> = new Map((DATA as ZoneKeysFile).keys.map((k) => [k.stem, k]))

const BY_PIECE: ReadonlyMap<string, ZoneKey[]> = (() => {
  const m = new Map<string, ZoneKey[]>()
  for (const k of (DATA as ZoneKeysFile).keys) {
    for (const p of k.pieces) {
      const at = p.toLowerCase()
      const list = m.get(at) ?? []
      if (!list.includes(k)) list.push(k)
      m.set(at, list)
    }
  }
  return m
})()

/**
 * The zone keys an item is a piece of, as the wiki's key quests state (owner, 2026-12-08: "if we know yes"):
 * Medallion of the Kunzar is a piece of the Trakanon Idol, which opens Old Sebilis. Case-insensitive; empty when
 * no key quest links the item.
 */
export function keyPiecesOf(item: string | null | undefined): readonly ZoneKey[] {
  if (item == null) return []
  return BY_PIECE.get(item.toLowerCase()) ?? []
}

/** The key a zone needs, by its map stem, or null when the wiki states none. */
export function zoneKeyFor(stem: string | null | undefined): ZoneKey | null {
  if (stem == null) return null
  return BY_STEM.get(stem) ?? null
}
