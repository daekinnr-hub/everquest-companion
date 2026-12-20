// shared/crawlRares.ts — the Dungeon Crawl tracker's Rares list: the zone's rare creatures, each
// ticked once the log shows it slain this run (owner, 2026-12-08: players can't tell "which rare am
// I missing", a Sebilis crawl at 100% kill progress with one rare unfound; "sure" to listing the
// zone's rares and ticking off the ones killed this run, from his log).
//
// WHERE THE NAMES COME FROM, never invented (requirements/dungeon-crawl-kills.md):
// - the game prints NO crawl progress and no rare count in the log (the tracker window shows them,
//   the log does not: MEASURED.md "Dungeon Crawl rares"), so there is no rare total to check against;
// - `con`: a con of any of the player's characters called it "<mob> - a rare creature - ..." in this
//   zone (any tier). The game's own word (planner/namedVerdict.ts has the measurements);
// - `wiki`: the mob's own wiki page names a placeholder for it (mobs.json `placeholders`), so the wiki
//   calls it a rare spawn. Its spawn line (shared/mobSpawnNote.ts) rides along.
// A wiki "named" alone is NOT a rare: New Sebilis Expedition's named list holds its guards and its
// friendly hub NPCs (Trooper Axyl, the Kloks), which the crawl never asks for.
//
// Measured on the owner's 39 New Sebilis 4 (Refined) runs: the four rares the two sources give
// (A Vitrified Skeleton, Abomination of Ro, Flaming Wraith, Spirit of Dessication) are the only
// named mobs those runs killed (guard and player deaths aside); runs finished with all four slain in 14 (three in 16, two in
// 8, one in 1), so a placeholder rare may not be up in a given instance.
//
// Pure, relative imports; tests/crawlRares.test.mts.

import type { CrawlRun } from './crawlKills'
import type { KillMap } from './kills'
// The pack's own key (article dropped), so a slain line's name meets the pack's row.
import { mobKey } from './planner/itemSupply'
import type { MobLoc } from './types'
import type { ZoneLootMob, ZoneLootPack } from './zoneLoot'

/** Why a mob is on the list: the game's con said so, or the wiki names its placeholder. */
export type CrawlRareSource = 'con' | 'wiki'

export interface CrawlRare {
  key: string
  name: string
  /** Other keys a slain line may name it by. */
  aliases: string[]
  sources: CrawlRareSource[]
  /** The wiki's spawn line ("Rare spawn · placeholder: a burnt scalebone · respawn 6:40"). */
  spawn?: string
  /** The catalog's first spawn spot. */
  loc?: MobLoc
}

export interface CrawlRareRow extends CrawlRare {
  /** Slain in this run's zone since the run began. */
  killed: boolean
}

export interface CrawlRareTally {
  rows: CrawlRareRow[]
  killed: number
  total: number
  /** `Rares 3 of 4`. */
  text: string
}

function sourcesOf(m: ZoneLootMob): CrawlRareSource[] {
  const out: CrawlRareSource[] = []
  if (m.rareSpawn === true) out.push('con')
  if ((m.placeholders?.length ?? 0) > 0) out.push('wiki')
  return out
}

/** The zone's rares from its Zone & loot pack (main/zoneLootPack.ts, rare cons marked): by name. */
export function crawlRares(pack: ZoneLootPack): CrawlRare[] {
  const out: CrawlRare[] = []
  for (const m of pack.mobs) {
    const sources = sourcesOf(m)
    if (sources.length === 0) continue
    out.push({
      key: m.key,
      name: m.name,
      aliases: m.aliases,
      sources,
      ...(m.spawn === undefined ? {} : { spawn: m.spawn }),
      ...(m.loc === undefined ? {} : { loc: m.loc })
    })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The mobs (as the pack's keys) slain in `run`: the kills module's newest kill of the mob is at or after the
 * run's start, and the mob has kills in the run's zone line (when the record keeps zones). Kills by
 * you, your pet and the group all land in the kills module, as they count for the crawl.
 */
export function slainThisRun(kills: KillMap | null | undefined, run: Pick<CrawlRun, 'zone' | 'startTs'>): ReadonlySet<string> {
  const out = new Set<string>()
  for (const [key, info] of Object.entries(kills ?? {})) {
    if (info.lastTs < run.startTs) continue
    if (info.zones !== undefined && (info.zones[run.zone] ?? 0) === 0) continue
    out.add(mobKey(key))
    if (info.display) out.add(mobKey(info.display))
  }
  return out
}

/** The list with this run's ticks and its `Rares 3 of 4` count. */
export function crawlRareTally(rares: readonly CrawlRare[], slain: ReadonlySet<string>): CrawlRareTally {
  const rows = rares.map((r) => ({ ...r, killed: slain.has(r.key) || r.aliases.some((a) => slain.has(a)) }))
  const killed = rows.filter((r) => r.killed).length
  return { rows, killed, total: rows.length, text: `Rares ${String(killed)} of ${String(rows.length)}` }
}

/** The row's small line: where the name came from and the wiki's spawn line (the spot is the
 *  window's to draw, in the Maps tab's own form). */
export function crawlRareNote(r: CrawlRare): string {
  const parts: string[] = []
  if (r.sources.includes('con')) parts.push('your con: a rare creature')
  if (r.spawn !== undefined) parts.push(`wiki: ${r.spawn}`)
  else if (r.sources.includes('wiki')) parts.push('wiki: rare spawn')
  return parts.join(' · ')
}

/** Shown under the list while a wiki rare is unticked: it may not be up in this instance. */
export const CRAWL_RARE_MAYBE_NOTE = 'A rare with a placeholder may not be up in every run.'

/** The empty list's line. */
export const CRAWL_RARES_NONE = 'No rares known here yet: a con that says "a rare creature" adds one.'
