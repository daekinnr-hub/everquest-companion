// shared/zoneRecommended.ts — the wiki's recommended hunting levels per zone and the ZEM numbers players
// measured, as committed data (owner, 2026-12-09: use the "Recommended Levels and ZEM List" page for a better
// leveling guide). The table is src/shared/zoneRecommended.json, written by scripts/gen-zone-recommended.mts
// from the delta-kept caches (scripts/sources/zoneRecommendedPage.ts says what is read). Not read by any
// surface yet. Pure.

import DATA from './zoneRecommended.json'

export type ZoneLevelFit = 'efficient' | 'inefficient' | 'notRecommended' | 'special'

export interface LevelSpan {
  min: number
  /** absent for an open top ("60+") */
  max?: number
}

/** One row of the list page's hunting tables. */
export interface RecommendedRow {
  /** the zone link's target page */
  page: string
  /** the link's text when it differs from the page ("Western Plains of Karana") */
  label?: string
  /** the `== Region ==` heading the table sits under (Antonica, Odus, Faydwer, Planes, Kunark, Velious) */
  region: string
  /** the Type column (City / Dungeon / Open ...), split on `;`; absent where the table has none */
  type?: string[]
  /** the level range cell as written */
  levelText: string
  /** the range as numbers, one span per `;` part; empty when the cell is */
  levels: LevelSpan[]
  /** the level columns (1, 5, 10 ...) that carry a legend icon */
  marks: { level: number; fit: ZoneLevelFit }[]
  /** the table's `*` note, for a row marked `*` */
  note?: string
}

export interface ZoneZem {
  /** the EQ Legends number as the zone page writes it (75 is classic's 100%) */
  value: number
  /** the percent the page writes beside it */
  percent?: number
  /** the cell as written, the struck classic number removed */
  text: string
}

export interface ZoneRecommendedLevels extends RecommendedRow {
  /** the map stem (`shared/zones.ts`), null where the table has no zone for the page */
  stem: string | null
}

export interface ZoneZemRow extends ZoneZem {
  /** the zone page the number is on */
  page: string
  stem: string | null
}

export interface ZoneRecommendedFile {
  source: { page: string; pageid: number; revid: number }
  levels: ZoneRecommendedLevels[]
  zem: ZoneZemRow[]
}

export const ZONE_RECOMMENDED = DATA as ZoneRecommendedFile
