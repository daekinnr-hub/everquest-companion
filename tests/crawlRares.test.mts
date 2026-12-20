// The Dungeon Crawl tracker's Rares list (shared/crawlRares.ts; owner, 2026-12-08: "which rare am I
// missing"). Real lines: the fixture is one New Sebilis 4 (Refined) run of the owner's log
// (2026-11-29, instance 2404, scrubbed, the character renamed Primitive), and the zone's mobs are the
// committed catalog. The kills and cons the engine would serve are read off the lines here by the
// lines' own shapes (`You have slain X!`, `X has been slain by Y!`, `X - a rare creature - ...`).

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CRAWL_RARES_NONE, crawlRareNote, crawlRareTally, crawlRares, slainThisRun } from '../src/shared/crawlRares'
import type { KillMap } from '../src/shared/kills'
import { mobKey } from '../src/shared/planner/itemSupply'
import type { ConRow } from '../src/shared/planner/namedVerdict'
import type { MobEntry } from '../src/shared/types'
import { buildZoneLootPack, zoneCatalogMobs, type ZoneLootSources } from '../src/shared/zoneLootBuild'
import { withRareSpawns } from '../src/shared/zoneLootRare'
import mobsJson from '../src/renderer/src/data/eqlegends/mobs.json' with { type: 'json' }

const CATALOG = (mobsJson as unknown as { mobs: MobEntry[] }).mobs
const SOURCES: ZoneLootSources = { item: () => null, respawn: () => null, raidMobs: new Set(), groups: {}, outOfEra: () => false }
const ZONE = 'New Sebilis Expedition'
const RUN_ZONE = 'New Sebilis Expedition 4 (Refined)'
const LINES = readFileSync(join(import.meta.dirname, 'fixtures', 'dc-sebilis-guard-kills.log'), 'utf8').split(/\r?\n/)

const tsOf = (line: string): number => Date.parse(line.slice(1, 25))

/** The kills module's record as far as these helpers read it: newest kill, display, kills per zone line. */
function killsOf(lines: readonly string[]): KillMap {
  const out: KillMap = {}
  let zone = ''
  for (const line of lines) {
    const text = line.slice(27)
    const entered = /^You have entered (.+)\.$/.exec(text)
    if (entered) zone = entered[1]
    const slain = /^You have slain (.+)!$/.exec(text) ?? /^(.+) has been slain by .+!$/.exec(text)
    if (!slain) continue
    const name = slain[1]
    const key = name.toLowerCase()
    const had = out[key] ?? { count: 0, bestTier: 4, firstTs: tsOf(line), lastTs: 0, credited: 0, display: name, tiers: {}, zones: {} }
    out[key] = { ...had, count: had.count + 1, lastTs: tsOf(line), zones: { ...had.zones, [zone]: (had.zones?.[zone] ?? 0) + 1 } }
  }
  return out
}

/** The marked cons, as the Gaps module keeps them (mob, zone line, count). */
function rareConsOf(lines: readonly string[]): ConRow[] {
  let zone = ''
  const out: ConRow[] = []
  for (const line of lines) {
    const text = line.slice(27)
    const entered = /^You have entered (.+)\.$/.exec(text)
    if (entered) zone = entered[1]
    const con = /^(.+?) - a rare creature - /.exec(text)
    if (con) out.push({ mob: con[1], zone, n: 1, rare: true })
  }
  return out
}

const runStart = tsOf(LINES.find((l) => l.includes(`You have entered ${RUN_ZONE}.`)) ?? '')
const RUN = { zone: RUN_ZONE, startTs: runStart }
const packFor = (cons: readonly ConRow[]) => withRareSpawns(buildZoneLootPack(ZONE, zoneCatalogMobs(ZONE, CATALOG), SOURCES), cons)

test('the zone rares: the wiki placeholders and the run\'s own "rare creature" con, never a wiki named alone', () => {
  const rares = crawlRares(packFor(rareConsOf(LINES)))
  assert.deepEqual(
    rares.map((r) => r.name),
    ['A Vitrified Skeleton', 'Abomination of Ro', 'Flaming Wraith', 'Spirit of Dessication']
  )
  const wraith = rares.find((r) => r.name === 'Flaming Wraith')
  assert.deepEqual(wraith?.sources, ['con', 'wiki'], 'conned in the run (line 310) and its page names placeholders')
  assert.match(crawlRareNote(wraith!), /^your con: a rare creature · wiki: Rare spawn · placeholders: an iksar ghost, a sarnak ghost/)
  assert.deepEqual(rares.find((r) => r.name === 'Abomination of Ro')?.sources, ['wiki'])
  // The catalog calls the entrance guards and the hub's NPCs named; the crawl never asks for them.
  assert.ok(!rares.some((r) => /^(Trooper|Crusader|Klok) /.test(r.name)))
})

test('the real run ticks all four, a kill before the run or an NPC pet ticks nothing', () => {
  const rares = crawlRares(packFor(rareConsOf(LINES)))
  const tally = crawlRareTally(rares, slainThisRun(killsOf(LINES), RUN))
  assert.equal(tally.text, 'Rares 4 of 4')
  // `Flaming Wraith pet` was slain too: its own key, never the Wraith's tick.
  assert.ok(LINES.some((l) => l.includes('Flaming Wraith pet has been slain by') || l.includes('You have slain Flaming Wraith pet!')))
  const before = crawlRareTally(rares, slainThisRun(killsOf(LINES), { zone: RUN_ZONE, startTs: Date.parse('2026-11-30T00:00:00') }))
  assert.equal(before.text, 'Rares 0 of 4', 'kills older than the run do not tick')
})

test('mid-run: the rares not slain yet are the ones left unticked (the owner\'s "which rare am I missing")', () => {
  // The run slays Spirit of Dessication 20:24:37, Flaming Wraith 20:24:45, Abomination of Ro 20:25:24
  // and A Vitrified Skeleton 20:26:25; the crawl completes 20:26:36.
  const at = LINES.findIndex((l) => l.includes('] You have slain Abomination of Ro!'))
  assert.ok(at > 0, 'the fixture kills Abomination of Ro')
  const tally = crawlRareTally(crawlRares(packFor(rareConsOf(LINES))), slainThisRun(killsOf(LINES.slice(0, at)), RUN))
  assert.deepEqual(tally.rows.filter((r) => !r.killed).map((r) => r.name), ['A Vitrified Skeleton', 'Abomination of Ro'])
  assert.equal(tally.text, 'Rares 2 of 4')
})

test('a kill of the same name in another zone line does not tick', () => {
  const kills: KillMap = {
    'flaming wraith': { count: 1, bestTier: 0, firstTs: runStart + 1000, lastTs: runStart + 1000, credited: 1, display: 'Flaming Wraith', tiers: {}, zones: { 'New Sebilis Expedition': 1 } }
  }
  assert.equal(slainThisRun(kills, RUN).size, 0)
  assert.ok(slainThisRun({ ...kills, 'flaming wraith': { ...kills['flaming wraith'], zones: undefined } }, RUN).has(mobKey('Flaming Wraith')), 'a record with no zones counts by time alone')
})

test('a zone with no known rare says so instead of an empty list', () => {
  const tally = crawlRareTally(crawlRares({ zone: 'Nowhere', mobs: [] }), new Set())
  assert.equal(tally.text, 'Rares 0 of 0')
  assert.match(CRAWL_RARES_NONE, /a rare creature/)
})
