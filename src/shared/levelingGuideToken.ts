// shared/levelingGuideToken.ts — the Leveling guide's Dungeon Crawl reincarnation token: the zones
// that count and the fastest five (owner, 2026-11-28; requirements/leveling-zones.md). Moved out of
// levelingGuide.ts whole (2026-11-29) to keep that file under the line ceiling. The list is the Kunark
// FAQ's eight (Kunark plan item 8); the classic eight went with the date flag (2026-12-08).
//
// The 5 crawls are 5 DIFFERENT zones (owner ruling 2026-11-28, MEASURED.md "XP per kill"): the FAQ says
// "5 of 8". So the fastest token is the sum of the 5 fastest zones, never 5 x one zone.

import { baseZoneName, type CrawlRow } from './levelingGuide'
import { zoneEntryFor } from './zones'

// ---- Dungeon Crawl reincarnation token ------------------------------------------------------------

/** How a token task line sits against a crawl's completion: within this of it, in either order. The game prints the
 *  task's `has been updated` line twice per crawl, in the same second (owner's log, 2026-11-19), so this window is
 *  also what makes those two lines one crawl. */
export const TOKEN_JOIN_MS = 2_000

/**
 * THE LIST FROM RULERS OF KUNARK (`KUNARK_LAUNCH`, 2026-12-08 14:00 UTC, the launch downtime's start): the Kunark FAQ's "5 of
 * 8: Chardok, Karnor's Castle, Sebilis, Charasis, Kaesora, City of Mist, Nurga, Droga"
 * (plans/2026-11-28-kunark/sources.md). The eight are a fact; the SPELLING is the zone table's long
 * name (`zones.ts`: Charasis is `Howling Stones`, Sebilis `Old Sebilis`, Nurga `Mines of Nurga`,
 * Droga `Temple of Droga`), not yet seen in a zone line. Check on launch day: the names the log's
 * `You have entered ...` lines give these crawls (every Kunark zone is revamped), whether a New
 * Sebilis crawl counts, and whether the classic eight still count (the same FAQ's other line: "complete
 * a set of Classic or Kunark dungeon crawls"); the task's `has been updated` line settles each. A crawl
 * whose name differs shows here as "not run" until this list matches.
 */
export const KUNARK_TOKEN_CRAWL_ZONES: readonly string[] = [
  'Chardok',
  "Karnor's Castle",
  'Old Sebilis',
  'Howling Stones',
  'Kaesora',
  'City of Mist',
  'Mines of Nurga',
  'Temple of Droga'
]

/** The eight token zones. */
export const tokenCrawlZones = (): readonly string[] => KUNARK_TOKEN_CRAWL_ZONES

export const TOKEN_CRAWLS = 5

/** The token card's rules line: the FAQ's facts. */
export function tokenRulesText(): string {
  const different = `They must be ${String(TOKEN_CRAWLS)} different zones: running the same zone again does not count toward the token (the FAQ: "5 of 8"`
  return `Since Rulers of Kunark (Dec 8), a Dungeon Crawler's Reincarnation Token takes ${String(TOKEN_CRAWLS)} crawls in these Kunark zones (the FAQ's list). No weekly limit, but you must use the token you hold before the next one starts. ${different}).`
}

/** The token card's line on the running task: what the token task counted since the last token, or that one is held.
 *  `toward` is `PlayerCrawls.toward`: one zone per crawl the task's `has been updated` line counted. */
export function towardText(toward: readonly string[], holding: boolean): string {
  if (holding) return "Your log's last token line says you hold a token: crawls count toward the next one only after you use it."
  const n = Math.min(TOKEN_CRAWLS, toward.length)
  const zones = n > 0 ? ` (${[...new Set(toward)].join(', ')})` : ''
  return `Toward your next token: ${String(n)} of ${String(TOKEN_CRAWLS)} crawls counted${zones}, ${String(TOKEN_CRAWLS - n)} to go.`
}

export interface TokenZone {
  zone: string
  runs: number
  /** the fastest version run (D0 or a tier), by average minutes per run */
  fastest: { version: string; minutes: number } | null
  /** one of the fastest five */
  pick: boolean
}

/** A crawl zone's name without its difficulty and its Solo / Group instance mark. */
const crawlBase = (zone: string): string => baseZoneName(zone).replace(/ - (?:Solo|Group)$/, '')

/** A crawl's zone as the token list spells it: the zone table's long name, so the log's `You have entered The City of
 *  Mist.` and `You have entered The Ruins of Sebilis.` (the owner's log, 2026-12-08) are the list's `City of Mist` and
 *  `Old Sebilis`; a zone the table lacks keeps its own name without its tier and instance marks. */
export const tokenZoneOf = (zone: string): string => zoneEntryFor(zone)?.name ?? crawlBase(zone)

/** The eight zones with the runs; a `hidden` zone is listed but never one of the fastest five.
 *  `list` is the eight (`tokenCrawlZones`) unless a caller passes its own. */
export function tokenZones(
  dc: readonly CrawlRow[],
  hidden: (zone: string) => boolean = () => false,
  list: readonly string[] = tokenCrawlZones()
): { zones: TokenZone[]; zonesRun: number; hoursPerToken: number | null } {
  const rows = list.map((zone): TokenZone => {
    let fastest: TokenZone['fastest'] = null
    let runs = 0
    for (const [version, r, minutes] of dc) {
      if (tokenZoneOf(version) !== zone || r < 1) continue
      runs += r
      if (!fastest || minutes < fastest.minutes) fastest = { version, minutes }
    }
    return { zone, runs, fastest, pick: false }
  })
  const run = rows.filter((r) => r.fastest).sort((a, b) => (a.fastest?.minutes ?? 0) - (b.fastest?.minutes ?? 0))
  const five = run.filter((r) => !hidden(r.zone)).slice(0, TOKEN_CRAWLS)
  for (const r of five) r.pick = true
  const minutes = five.reduce((sum, r) => sum + (r.fastest?.minutes ?? 0), 0)
  return {
    zones: [...run, ...rows.filter((r) => !r.fastest)],
    zonesRun: run.length,
    hoursPerToken: five.length === TOKEN_CRAWLS ? minutes / 60 : null
  }
}
