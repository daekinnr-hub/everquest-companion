// The voidling seed (src/shared/voidlingSeed.json, built by scripts/community/voidling-seed.mts from the real engine
// fold of the maintainer's log history): precedence (your log > a wiki coordinate > the seed), the way-out voidlings
// kept apart, the raid board's lookup, the seed and bosses.json agreeing, and no names in the data.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { VOIDLING_SEED, raidVoidling, voidlingSpots, voidlingSummary, type VoidlingVisit, type VoidlingWikiNote } from '../src/shared/voidlings'
import { buildSeed, type VoidlingSeedEntry } from '../src/shared/voidlingSeed'

const at = (s: string): number => new Date(s).getTime()

const seed: VoidlingSeedEntry[] = [
  { zone: 'The Dreadlands', raid: 'Drusella Sathir', instance: "Karnor's Castle", loc: [483.52, -1854.5, 26.51], first: '2026-12-09', last: '2026-12-10', visits: 3 },
  { zone: "Nagafen's Lair", raid: 'Lord Nagafen', instance: "Nagafen's Lair", first: '2026-08-20', last: '2026-12-01', visits: 9 },
  { zone: "Nagafen's Lair", inside: true, first: '2026-11-24', last: '2026-11-24', visits: 1 }
]
const mine: VoidlingVisit = { zone: 'The Dreadlands', ts: at('2026-12-11T09:00:00'), last: at('2026-12-11T09:00:05'), n: 2, loc: [100, 200, 3], locTs: at('2026-12-11T09:00:10'), raid: 'Drusella Sathir' }
const wikiLoc: VoidlingWikiNote = { zone: 'The Dreadlands', page: 'Test page', pageId: 1, note: 'at the gate', raid: 'Drusella Sathir', loc: [1, 2, 3] }

test('the seed spot shows when the log has none, with its source in player words', () => {
  const [spot] = voidlingSpots([], [], seed).filter((s) => s.zone === 'The Dreadlands')
  assert.deepEqual(spot.loc, [483.52, -1854.5, 26.51])
  assert.equal(spot.locSource, 'seed')
  assert.equal(spot.visits, 0, 'a seed row is never your visit')
  assert.equal(spot.lastTs, undefined)
  assert.deepEqual(spot.raids, ['Drusella Sathir'])
  assert.match(voidlingSummary(spot), /^Voidling here \(seen by the app's maintainer, last 2026-12-10\) · \/loc \(484, -1854\) \(seen by the app's maintainer\) · opens Drusella Sathir$/)
  assert.deepEqual(raidVoidling([spot], 'Drusella Sathir'), { zone: 'The Dreadlands', loc: [483.52, -1854.5, 26.51], source: 'seed' })
})

test("the player's own log beats the seed, per zone and per raid", () => {
  const spot = voidlingSpots([mine], [], seed).find((s) => s.zone === 'The Dreadlands')!
  assert.deepEqual(spot.loc, [100, 200, 3])
  assert.equal(spot.locSource, 'log')
  assert.equal(spot.visits, 1)
  assert.equal(raidVoidling([spot], 'Drusella Sathir')?.source, 'log')
  assert.deepEqual(raidVoidling([spot], 'Drusella Sathir')?.loc, [100, 200, 3])
  assert.match(voidlingSummary(spot), /^Voidling seen here 2026-12-11 \(your log, 1 visit\) · \/loc \(100, 200\)/)
})

test('a log visit with no loc leaves the seed loc standing', () => {
  const noLoc: VoidlingVisit = { zone: 'The Dreadlands', ts: mine.ts, last: mine.last, n: 1 }
  const spot = voidlingSpots([noLoc], [], seed).find((s) => s.zone === 'The Dreadlands')!
  assert.deepEqual(spot.loc, [483.52, -1854.5, 26.51])
  assert.equal(spot.locSource, 'seed')
  assert.equal(spot.visits, 1)
})

test('a wiki coordinate beats the seed, and your log beats the wiki', () => {
  const w = voidlingSpots([], [wikiLoc], seed).find((s) => s.zone === 'The Dreadlands')!
  assert.deepEqual(w.loc, [1, 2, 3])
  assert.equal(w.locSource, 'wiki')
  assert.equal(raidVoidling([w], 'Drusella Sathir')?.source, 'wiki')
  const l = voidlingSpots([mine], [wikiLoc], seed).find((s) => s.zone === 'The Dreadlands')!
  assert.equal(l.locSource, 'log')
  // a wiki note with words only does not outrank the seed's loc
  const words = voidlingSpots([], [{ ...wikiLoc, loc: undefined }], seed).find((s) => s.zone === 'The Dreadlands')!
  assert.equal(words.locSource, 'seed')
  assert.equal(words.wiki.length, 1)
})

test('the way-out voidlings inside an instance are kept apart from the entrance ones', () => {
  const nag = voidlingSpots([], [], seed).find((s) => s.zone === "Nagafen's Lair")!
  assert.equal(nag.seed.length, 1)
  assert.equal(nag.seed[0].inside, undefined)
  assert.equal(nag.seed.some((e) => e.inside === true), false, "the way-out row is not a place to look for")
  assert.equal(voidlingSpots([], [], [seed[2]]).length, 0, "an inside row alone makes no spot")
  assert.equal(nag.loc, undefined, 'an inside row never gives the entrance a loc')
  const built = buildSeed(
    [
      { zone: "Nagafen's Lair", ts: at('2026-11-24T21:30:00'), last: at('2026-11-24T21:30:05'), n: 4, raid: 'Lord Nagafen', instance: "Nagafen's Lair - Group" },
      { zone: "Nagafen's Lair - Group 4 (Refined)", ts: at('2026-11-24T22:40:00'), last: at('2026-11-24T22:40:00'), n: 1, inside: true }
    ],
    'UTC'
  )
  assert.deepEqual(
    built.entries.map((e) => [e.zone, e.raid, e.inside]),
    [
      ["Nagafen's Lair", undefined, true],
      ["Nagafen's Lair", 'Lord Nagafen', undefined]
    ]
  )
})

test('buildSeed: overlapping files dedupe, the newest loc and instance win, dates only', () => {
  const a: VoidlingVisit = { zone: 'Paineel', ts: Date.UTC(2026, 10, 1, 12), last: Date.UTC(2026, 10, 1, 12), n: 2, raid: 'Master Yael', instance: 'The Ruins of Old Paineel - Group', loc: [1, 2, 3], locTs: Date.UTC(2026, 10, 1, 12) }
  const b: VoidlingVisit = { ...a, ts: Date.UTC(2026, 11, 1, 12), last: Date.UTC(2026, 11, 1, 12), loc: [4, 5, 6], locTs: Date.UTC(2026, 11, 1, 12) }
  const s = buildSeed([b, a, a], 'UTC')
  assert.equal(s.visits, 2)
  assert.deepEqual(s.entries, [{ zone: 'Paineel', raid: 'Master Yael', instance: 'The Ruins of Old Paineel', loc: [4, 5, 6], first: '2026-11-01', last: '2026-12-01', visits: 2 }])
  assert.equal(s.through, '2026-12-01')
})

test('the shipped seed has no names, chat or log lines: only zones, bosses, instances, locs and dates', () => {
  const raw = readFileSync(new URL('../src/shared/voidlingSeed.json', import.meta.url), 'utf8')
  const data = JSON.parse(raw) as { through: string; visits: number; entries: Record<string, unknown>[] }
  assert.deepEqual(Object.keys(data).sort(), ['entries', 'through', 'visits'])
  const allowed = new Set(['zone', 'raid', 'instance', 'inside', 'loc', 'first', 'last', 'visits'])
  for (const e of data.entries) {
    for (const k of Object.keys(e)) assert.ok(allowed.has(k), `field ${k}`)
    assert.match(String(e.first), /^\d{4}-\d\d-\d\d$/)
    assert.match(String(e.last), /^\d{4}-\d\d-\d\d$/)
    assert.ok(typeof e.visits === 'number' && e.visits > 0)
    assert.ok(e.loc === undefined || (Array.isArray(e.loc) && e.loc.length === 3 && e.loc.every((n) => typeof n === 'number')))
  }
  // the keys are the only free text a row can carry: zone, raid and instance must also read as place or boss names (no sentence, no timestamp, no bracket)
  for (const e of data.entries) for (const k of ['zone', 'raid', 'instance']) assert.ok(e[k] === undefined || /^[A-Za-z' `-]{3,40}$/.test(String(e[k])), `${k}: ${String(e[k])}`)
  assert.ok(VOIDLING_SEED.length > 0)
})

test('bosses.json voidlings agree with the seed: one source of truth for a loc', () => {
  const bosses = JSON.parse(readFileSync(new URL('../src/renderer/src/data/eqlegends/bosses.json', import.meta.url), 'utf8')) as { targets: { name: string; category: string; voidling?: { zone: string; loc?: number[] } }[] }
  for (const t of bosses.targets) {
    if (t.voidling?.loc === undefined) continue
    const rows = VOIDLING_SEED.filter((e) => e.zone === t.voidling?.zone && !e.inside && e.loc !== undefined)
    if (rows.length === 0) continue
    // the board's own loc is one of the seed's for that zone (a zone can hold several voidlings, one per raid)
    assert.ok(rows.some((e) => JSON.stringify(e.loc) === JSON.stringify(t.voidling?.loc)), `${t.name}: bosses.json loc is not among the seed's for ${t.voidling.zone}`)
  }
})

test('the raid board: a boss with no log or wiki spot gets the seed (by boss or raid group), else its bosses.json entry', async () => {
  const { raidVoidlingFor } = await import('../src/renderer/src/features/bosses/raidEras')
  const spots = voidlingSpots([], [], VOIDLING_SEED)
  const sev = raidVoidlingFor({ name: 'Severilous', category: 'Guardians of the Peak', match: ['Severilous'] }, spots)
  assert.deepEqual(sev, { zone: 'The Skyfire Mountains', loc: [2731.5, 2873.35, -75.41], source: "seen by the app's maintainer" })
  const own = { zone: 'Lake of Ill Omen', loc: [1, 2, 3] as [number, number, number], source: 'owner log, voidling con + /loc' }
  assert.equal(raidVoidlingFor({ name: 'Nobody', category: 'Nowhere', match: ['Nobody'], voidling: own }, spots), own)
  // the player's own log wins on the board too
  const mineSky: VoidlingVisit = { zone: 'The Skyfire Mountains', ts: 1, last: 2, n: 1, loc: [9, 8, 7], locTs: 1, raid: 'Guardians of the Peak' }
  assert.equal(raidVoidlingFor({ name: 'Severilous', category: 'Guardians of the Peak', match: ['Severilous'] }, voidlingSpots([mineSky], [], VOIDLING_SEED))?.source, 'your log')
})

test('the raid board names the zone when a raid has no /loc yet, and sorting by seed date is by time', async () => {
  const { raidVoidlingFor, voidlingLine } = await import('../src/renderer/src/features/bosses/raidEras')
  const spots = voidlingSpots([], [], seed)
  const nag = raidVoidlingFor({ name: 'Lord Nagafen', category: "Nagafen's Lair", match: ['Lord Nagafen'] }, spots)
  assert.equal(voidlingLine(nag!), "Voidling: Nagafen's Lair (no /loc yet)")
  assert.equal(spots.find((s) => s.zone === 'The Dreadlands')?.seedLast, '2026-12-10')
})
