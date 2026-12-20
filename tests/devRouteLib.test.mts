// devRouteLib.test.mts — the developer route over a log folded in pieces (scripts/community/devRouteLib.mts):
// the pieces are joined by the app's archive merge rules and read once, so a stretch is filed as My
// log files it even where a piece's edge cuts it (2026-12-15, before release 0.1.76). Synthetic lines
// shaped like the owner's Dec 10 Ruins of Sebilis group crawl: at the cap (55) on a login that evening,
// a piece edge at 21:30 mid-crawl, then a login on Dec 12 and a ding to 34 on another loadout.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { joinPieces, routeFromPieces, type FoldedPiece } from '../scripts/community/devRouteLib.mjs'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { LevelEvent, LevelingSnap } from '../src/shared/types'

const dec = (d: number, h: number, mi: number): number => new Date(2026, 11, d, h, mi).getTime()
const MIN = 60_000

/** `n` XP lines (each a kill) one a minute from `from`, each stating `pct` (-1: no percent, the cap's shape). */
const lines = (from: number, n: number, pct: number): { ts: number; pct: number }[] => Array.from({ length: n }, (_v, i) => ({ ts: from + i * MIN, pct }))

/** One piece as `parity --snapshots` folds it: zones and logins of its own lines only. */
function piece(o: { xp: { ts: number; pct: number }[]; zones: [string, number][]; logins: [number, number][]; dings: LevelEvent[] }): FoldedPiece {
  const ts = o.xp.map((x) => x.ts)
  const zoneStart = o.zones.map((z) => z[1])
  const zoneIdx = (t: number): number => zoneStart.filter((s) => s <= t).length - 1
  const progression: ProgressionSnap = {
    expTs: ts,
    expPct: o.xp.map((x) => x.pct),
    expFlag: ts.map(() => 0),
    killTs: ts,
    // a kill before the piece's first zone line has none (-1): the join carries the last piece's in
    killZone: ts.map(zoneIdx),
    killCredit: ts.map(() => 0),
    witnessTs: [],
    recentKills: [],
    lootTs: [],
    zoneStart,
    // each band closes at the next zone line; the last is open (0) until a later piece's first one
    zoneEnd: zoneStart.map((_s, i) => zoneStart[i + 1] ?? 0),
    zoneName: o.zones.map((z) => z[0]),
    offlineStart: o.logins.map((l) => l[0]),
    offlineEnd: o.logins.map((l) => l[1]),
    offlineCamped: o.logins.map(() => 1),
    levelTs: o.dings.map((d) => d.ts),
    levelValue: o.dings.map((d) => d.level),
    aaGainTs: [],
    aaGainAmount: [],
    lastTs: Math.max(...ts, ...o.dings.map((d) => d.ts)),
    windowStart: 0,
    dropped: 0
  }
  const leveling: LevelingSnap = { levels: o.dings, aaGains: [], aaSpends: [], aaPotions: [] }
  return { progression, leveling, loot: [] }
}

const SEB = 'The Ruins of Sebilis - Group'
const KEDGE = 'Kedge Keep'

// Piece 1: ding 55 on Dec 9, a logout, the Dec 10 21:00 login, the crawl from 21:06 on lines that state
// no percent (the cap), the piece's edge after 21:29.
const one = piece({
  xp: lines(dec(10, 21, 6), 24, -1),
  zones: [[SEB, dec(10, 21, 0)]],
  logins: [[dec(9, 22, 0), dec(10, 21, 0)]],
  dings: [{ ts: dec(9, 20, 0), level: 55 }]
})
// Piece 2: the crawl's last ten minutes (no zone line: still Sebilis), a logout, the Dec 12 19:00 login
// on a level-33 loadout in Kedge Keep, 40 lines at 1.5% each, ding 34.
const two = piece({
  xp: [...lines(dec(10, 21, 30), 11, -1), ...lines(dec(12, 19, 1), 40, 1.5)],
  zones: [[KEDGE, dec(12, 19, 0)]],
  logins: [[dec(10, 22, 0), dec(12, 19, 0)]],
  dings: [{ ts: dec(12, 19, 45), level: 34 }]
})

test('a stretch split by a later login across a piece edge: the Dec 10 crawl is at the cap, as My log files it', () => {
  // Read alone, piece 1 saw the Dec 10 login as the last one before the ding to 34, split the
  // swap there and filed the crawl at 33. Joined, the Dec 12 login and its first stated percent are seen.
  const r = routeFromPieces([one, two])
  const seb = r.gold.filter((g) => g[0] === SEB)
  assert.deepEqual(
    seb.map((g) => [g[1], g[2]]),
    [[55, 'S']],
    'every crawl minute at 55, none at 33'
  )
  // 21:06 to 21:40, one gap a minute, across the edge at 21:29/21:30
  assert.ok(Math.abs((seb[0]?.[3] ?? 0) - 34 / 60) < 0.001, `crawl hours ${String(seb[0]?.[3])}`)
  const kedge = r.gold.filter((g) => g[0] === KEDGE)
  assert.deepEqual(
    kedge.map((g) => g[1]),
    [33],
    'the Dec 12 play on the lower loadout stays at 33'
  )
})

test('pieces join as the app joins archive segments: kills before a piece’s first zone line are in the zone the last one ended in', () => {
  const { snap, leveling } = joinPieces([one, two])
  assert.equal(snap.expTs.length, 24 + 11 + 40)
  assert.deepEqual(snap.zoneName, [SEB, KEDGE])
  assert.equal(snap.zoneEnd[0], dec(12, 19, 0)) // the open band closed at the next piece's first zone line
  assert.deepEqual(snap.killZone.slice(24, 35), Array.from({ length: 11 }, () => 0))
  assert.deepEqual(
    leveling.levels.map((d) => d.level),
    [55, 34]
  )
})

test('a ding whose stretch crosses a piece edge is measured once, over both pieces', () => {
  const a = piece({ xp: lines(dec(2, 20, 1), 30, 2), zones: [['Befallen 3 (Fused)', dec(2, 19, 59)]], logins: [], dings: [{ ts: dec(2, 20, 0), level: 28 }] })
  const b = piece({ xp: lines(dec(2, 20, 31), 20, 2), zones: [], logins: [], dings: [{ ts: dec(2, 20, 51), level: 29 }] })
  const r = routeFromPieces([a, b])
  assert.deepEqual(
    r.levels.map((l) => [l[0], l[1], l[2], l[3]]),
    [['Befallen 3 (Fused)', 29, 'S', 1]]
  )
  // 20:01 to 20:50, one gap a minute, both pieces' time
  assert.ok(Math.abs((r.levels[0]?.[4] ?? 0) - 49 / 60) < 0.001, `hours ${String(r.levels[0]?.[4])}`)
  assert.equal(r.from, dec(2, 19, 59))
  assert.equal(r.to, dec(2, 20, 51))
})
