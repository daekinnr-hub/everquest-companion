// devRouteLib.mts — dev-route.mts's pure part: the developer route's rows from a log folded in
// pieces, the pieces joined the way "My log" joins the archive segments and the live fold. No
// files, no engine: the entry feeds it each piece's folded states.
//
// ONE READ OVER THE WHOLE, NOT ONE PER PIECE (2026-12-15, before release 0.1.76). Until then each
// piece ran `guideFromLog` on its own, with the whole ding history and `window` = its span. Two reads
// need more than one piece holds:
//   * the split of a silent loadout swap (levelingGuideSpans.ts `splitAt`) reads the stretch's
//     logins and stated percents up to the LOWER ding. On the owner's log the Dec 10 Ruins of
//     Sebilis group crawl (at the cap, 55; the lower ding, 34, on Dec 12) sat in a piece that ended
//     at 21:30 that evening: it saw the Dec 10 login as the last one before the ding, split there,
//     and filed the crawl at 33. My log, which sees the Dec 12 login, files it at 55;
//   * a ding whose stretch crossed a piece's edge was measured in neither piece (Befallen 3 at 29,
//     The Ruins of Old Paineel at 40 and 46, New Sebilis 4 at 8).
// So the pieces are joined by the app's own archive merge rules (`mergeModule` for progression and
// leveling, `carryZoneIntoLoot` for the loot, as main/logArchive/history.ts does) and read ONCE, at
// base rate, with no window: the route is My log over the same lines, by construction.

import { carryZoneIntoLoot, lootWithZone } from '../../src/shared/logArchive/carryZone'
import { mergeModule } from '../../src/shared/logArchive/mergeRules'
import { guideFromLog } from '../../src/shared/levelingGuideLog'
import { playerCrawls } from '../../src/shared/levelingGuideClimbs'
import type { GoldRow, LevelRow, MoteRow } from '../../src/shared/levelingGuide'
import type { ProgressionSnap } from '../../src/shared/progressionTypes'
import type { LevelingSnap, LootEvent } from '../../src/shared/types'

/** One piece's folded states (`parity --snapshots`), as an archive segment keeps them. */
export interface FoldedPiece {
  progression: unknown
  leveling: unknown
  loot: unknown
}

export interface JoinedLog {
  snap: ProgressionSnap
  leveling: LevelingSnap
  loot: LootEvent[]
}

/** One module's pieces joined, the newest as the live side; a piece the rule refuses is an error
 *  here (the app would skip it silently, and the route would lose its rows). */
function joined(moduleId: string, older: readonly unknown[], live: unknown): unknown {
  const m = mergeModule(moduleId, older, live)
  if (older.length > 0 && m.used !== older.length) throw new Error(`${moduleId}: ${String(older.length - m.used)} of ${String(older.length)} pieces could not be joined`)
  return m.state
}

/** The pieces, oldest first, joined as the app joins its archive segments (older) and the live fold
 *  (the newest piece). */
export function joinPieces(pieces: readonly FoldedPiece[]): JoinedLog {
  const live = pieces.at(-1)
  if (live === undefined) throw new Error('no pieces')
  const older = pieces.slice(0, -1)
  const snap = joined('progression', older.map((p) => p.progression), live.progression) as ProgressionSnap
  const leveling = joined('leveling', older.map((p) => p.leveling), live.leveling) as LevelingSnap
  // loot rows from before a piece's first zone line take the zone the piece before it ended in
  const carry = carryZoneIntoLoot(older.map((p) => ({ loot: p.loot, progression: p.progression })))
  const loot = joined('loot', carry.archived, lootWithZone(live.loot, carry.endZone)) as LootEvent[]
  return { snap, leveling, loot }
}

export interface RouteRows {
  levels: LevelRow[]
  gold: GoldRow[]
  motes: MoteRow[]
  /** [zone, runs, average minutes per run] */
  dc: [string, number, number][]
  /** the span the log covers */
  from: number
  to: number
}

const round = (n: number, d: number): number => Math.round(n * 10 ** d) / 10 ** d

/** The route's rows: the joined log read once by `guideFromLog` at base rate (as My log reads it),
 *  rows with no time dropped, and the crawls from the completion column (`playerCrawls`). */
export function routeFromPieces(pieces: readonly FoldedPiece[]): RouteRows {
  const { snap, leveling, loot } = joinPieces(pieces)
  const log = guideFromLog({ snap, dings: leveling.levels, spends: leveling.aaSpends, loot, rate: 'base' })
  return {
    levels: log.data.levels.filter((r) => r[4] > 0).map(([zone, ding, mode, lv, h]) => [zone, ding, mode, round(lv, 3), round(h, 3)]),
    gold: log.data.gold.filter((r) => r[3] > 0).map(([zone, lv, mode, h, coin, kept]) => [zone, lv, mode, round(h, 3), round(coin, 1), round(kept, 1)]),
    motes: [...log.data.motes],
    dc: playerCrawls(snap, loot).rows.map(([zone, runs, avg]) => [zone, runs, round(avg, 1)]),
    from: Math.min(snap.expTs[0] ?? Infinity, snap.zoneStart[0] ?? Infinity),
    to: snap.lastTs
  }
}
