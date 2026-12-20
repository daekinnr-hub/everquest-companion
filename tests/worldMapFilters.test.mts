// The World map's filters (shared/worldMap/filters.ts; owner 2026-12-04: "we need more filter options to
// display stuff on the overlay map", then "the world map filters appear to relate mainly to plan/quests,
// which are useless if they are not planning a quest"): search, zone level range, zone type, expansion, on
// my wish list, good to level now, druid or wizard port; and with Plan quests on, ready only, step kind, plan
// quests.

import test from 'node:test'
import assert from 'node:assert/strict'
import { eraView, zoneHiddenHere } from '../src/shared/eraView'
import type { ExpansionId } from '../src/shared/expansions'
import { NO_WORLD_FILTER, aroundLevel, filterWorld, goodToLevel, levelEnd, readWorldFilter, worldBandsByStem, worldFilterCount, worldFilterOn, worldKindsPresent, worldZoneTypes, type FilterCtx, type WorldFilter } from '../src/shared/worldMap/filters'
import type { LevelHere } from '../src/shared/worldMap/layers'
import { zoneTypeOf } from '../src/shared/worldMap/net'
import { worldPorts } from '../src/shared/worldMap/ports'
import type { WorldStep } from '../src/shared/worldMap/steps'
import { readWorldViewPrefs } from '../src/shared/worldMap/viewPrefs'

const step = (key: string, o: Partial<WorldStep>): WorldStep => ({ key, verb: key, kind: 'other', zone: null, quests: ['QA'], ready: false, lacks: [], blockers: [], hard: false, ...o })

const STEPS: WorldStep[] = [
  step('buy', { verb: 'Buy Drom`s Champagne', kind: 'item', zone: 'highpass', ready: true, quests: ['QA'] }),
  step('kill', { verb: 'Kill a gnoll pup', kind: 'kill', zone: 'qeytoqrg', ready: true, quests: ['QB'], lacks: [] }),
  step('give', { verb: 'Give the Note to Tykar', kind: 'hand', zone: 'qeynos', npc: 'Tykar Renlin', quests: ['QA', 'QB'], lacks: ['Gnoll Fang 0 / 2'] }),
  step('lava', { verb: 'Loot a Fire Opal', kind: 'item', zone: 'lavastorm', quests: ['QB'] }),
  step('anywhere', { verb: 'Combine the parts', kind: 'combine', zone: null, ready: true, quests: ['QA'] })
]

const ZONES = [
  { id: 'highpass', name: 'Highpass Hold', type: 'outdoor' as const, era: 'classic' as const },
  { id: 'qeytoqrg', name: 'Qeynos Hills', type: 'outdoor' as const, era: 'classic' as const },
  { id: 'qeynos', name: 'South Qeynos', type: 'city' as const, era: 'classic' as const },
  { id: 'lavastorm', name: 'Lavastorm Mountains', type: 'outdoor' as const, era: 'classic' as const },
  { id: 'befallen', name: 'Befallen', type: 'dungeon' as const, era: 'classic' as const },
  { id: 'sebilis', name: 'Old Sebilis', type: 'dungeon' as const, era: 'kunark' as const }
]

const band = (lo: number, hi: number) => ({ n: 30, typical: [lo, hi] as const, min: lo, max: hi })

const CTX: FilterCtx = {
  plan: ['QA', 'QB'],
  questName: (p) => (p === 'QA' ? 'The Fiery Avenger' : 'Orc Bounty'),
  zones: ZONES,
  bands: new Map([
    ['highpass', band(15, 25)],
    ['qeytoqrg', band(1, 8)],
    ['lavastorm', band(25, 40)]
  ])
}

const run = (f: Partial<WorldFilter>, ctx: FilterCtx = CTX) => filterWorld(STEPS, { ...NO_WORLD_FILTER, ...f }, ctx)
const keys = (f: Partial<WorldFilter>, ctx?: FilterCtx) => run(f, ctx).steps.map((s) => s.key)

test('no filter keeps every step and dims nothing', () => {
  const r = run({})
  assert.equal(r.on, false)
  assert.equal(r.steps.length, STEPS.length)
  assert.equal(r.dim.size, 0)
})

test('search: every word in the step`s line, NPC, zone, quest or lacks; case-blind', () => {
  assert.deepEqual(keys({ q: 'tykar' }), ['give'])
  assert.deepEqual(keys({ q: 'gnoll' }), ['kill', 'give'], 'the kill line and the hand-in that lacks Gnoll Fangs')
  assert.deepEqual(keys({ q: 'GNOLL fang' }), ['give'], 'every word must match')
  assert.deepEqual(keys({ q: 'fiery avenger' }), ['buy', 'give', 'anywhere'], 'a quest name keeps its steps')
  assert.deepEqual(keys({ q: 'highpass' }), ['buy'], 'a zone name keeps the steps there')
})

test('search dims the zones it does not find; a zone found by name stays even with no step', () => {
  const r = run({ q: 'befallen' })
  assert.equal(r.steps.length, 0)
  assert.ok(!r.dim.has('befallen'))
  assert.ok(r.dim.has('highpass') && r.dim.has('qeynos'))
  const g = run({ q: 'gnoll' })
  assert.deepEqual([...g.dim].sort(), ['befallen', 'highpass', 'lavastorm', 'sebilis'])
})

test('with the Wish list on, a wished item`s name finds the zones it drops in', () => {
  const wish = new Map([['befallen', [{ item: 'Ghoulbane', itemKey: 'ghoulbane', mob: 'a ghoul' }]]])
  const r = run({ q: 'ghoulbane' }, { ...CTX, wish })
  assert.ok(!r.dim.has('befallen'))
  assert.ok(r.dim.has('highpass'))
})

test('ready only, step kinds and plan quests narrow the steps', () => {
  assert.deepEqual(keys({ ready: true }), ['buy', 'kill', 'anywhere'])
  assert.deepEqual(keys({ kinds: ['item'] }), ['buy', 'lava'])
  assert.deepEqual(keys({ kinds: ['kill', 'hand'] }), ['kill', 'give'])
  assert.deepEqual(keys({ quests: ['QB'] }), ['kill', 'give', 'lava'])
  assert.deepEqual(keys({ quests: ['QB'], ready: true }), ['kill'])
  assert.equal(keys({ quests: ['Gone From Plan'] }).length, STEPS.length, 'a quest no longer in the plan narrows nothing')
  assert.equal(run({ kinds: ['kill'] }).dim.size, 0, 'step filters dim no zone')
})

test('level range: zones whose typical band meets it; unknown zones and zoneless steps stay', () => {
  const r = run({ lo: 20, hi: 30 })
  assert.deepEqual(
    r.steps.map((s) => s.key),
    ['buy', 'give', 'lava', 'anywhere']
  )
  assert.ok(r.dim.has('qeytoqrg'), 'Qeynos Hills (1-8) is set aside')
  assert.ok(!r.dim.has('qeynos'), 'a city with no band stays')
  assert.deepEqual(keys({ lo: 30, hi: null }), ['give', 'lava', 'anywhere'], 'an open top end')
  assert.deepEqual(keys({ lo: 30, hi: 20 }), keys({ lo: 20, hi: 30 }), 'ends out of order read in order')
})

test('the badge counts the popover`s filters; the search shows itself; quest filters count only with Plan quests on', () => {
  assert.equal(worldFilterCount(NO_WORLD_FILTER, ['QA'], true), 0)
  const all: WorldFilter = { ...NO_WORLD_FILTER, q: 'x', ready: true, kinds: ['kill'], quests: ['QA'], lo: 5, hi: null, types: ['city'], wish: true, good: true, ports: ['druid'] }
  assert.equal(worldFilterCount(all, ['QA'], true), 8)
  assert.equal(worldFilterCount(all, ['QA'], false), 5, 'Plan quests off: the zone filters only')
  assert.equal(worldFilterCount({ ...NO_WORLD_FILTER, quests: ['Gone'] }, ['QA'], true), 0)
  assert.equal(worldFilterOn({ ...NO_WORLD_FILTER, q: '  ' }, [], true), false)
  assert.equal(worldFilterOn({ ...NO_WORLD_FILTER, q: 'x' }, [], false), true)
  assert.equal(worldFilterOn({ ...NO_WORLD_FILTER, ready: true }, [], false), false, 'a remembered quest filter is off while the plan is not drawn')
})

test('with Plan quests off (no steps) the zone filters and the search still set zones aside', () => {
  const r = filterWorld([], { ...NO_WORLD_FILTER, q: 'qeynos' }, CTX)
  assert.equal(r.steps.length, 0)
  assert.deepEqual([...r.dim].sort(), ['befallen', 'highpass', 'lavastorm', 'sebilis'], 'Qeynos Hills and South Qeynos stay, by name')
  const lv = filterWorld([], { ...NO_WORLD_FILTER, lo: 1, hi: 10 }, CTX)
  assert.deepEqual([...lv.dim].sort(), ['highpass', 'lavastorm'])
})

test('zone type: city, outdoor, dungeon, plane from the map`s own marks; steps in other zones drop, zoneless steps stay', () => {
  assert.equal(zoneTypeOf('qeynos', true), 'city')
  assert.equal(zoneTypeOf('befallen', false), 'dungeon')
  assert.equal(zoneTypeOf('hateplane', false), 'plane')
  assert.equal(zoneTypeOf('oot', false), 'outdoor', 'a water zone is outdoor')
  assert.equal(zoneTypeOf('qeytoqrg', false), 'outdoor')
  const r = run({ types: ['dungeon'] })
  assert.deepEqual([...r.dim].sort(), ['highpass', 'lavastorm', 'qeynos', 'qeytoqrg'])
  assert.deepEqual(r.steps.map((s) => s.key), ['anywhere'])
  assert.deepEqual(keys({ types: ['city', 'dungeon'] }), ['give', 'anywhere'])
})

test("the Maps tab's Era chip: a zone of a release it leaves out is set aside, and its steps with it", () => {
  const only = (off: ExpansionId[]): { leftOut: (zone: string) => boolean } => ({ leftOut: (zone) => zoneHiddenHere(zone, eraView(false, off)) })
  assert.deepEqual([...run({}, { ...CTX, ...only(['kunark']) }).dim], ['sebilis'])
  const kunark = run({}, { ...CTX, ...only(['classic', 'nektropos']) })
  assert.ok(!kunark.dim.has('sebilis'))
  assert.ok(kunark.dim.has('befallen') && kunark.dim.has('qeynos'))
  assert.deepEqual(kunark.steps.map((s) => s.key), ['anywhere'])
  assert.deepEqual(worldZoneTypes(ZONES), ['city', 'outdoor', 'dungeon'])
})

test('on my wish list: only zones where a wished item drops', () => {
  const wish = new Map([['befallen', [{ item: 'Ghoulbane', itemKey: 'ghoulbane', mob: 'a ghoul' }]], ['highpass', []]])
  const r = run({ wish: true }, { ...CTX, wish })
  assert.deepEqual([...ZONES.map((z) => z.id)].filter((z) => !r.dim.has(z)), ['befallen'])
  assert.deepEqual(r.steps.map((s) => s.key), ['anywhere'])
})

test('druid or wizard port: only zones such a port lands in; until the port table arrives it narrows nothing', () => {
  const ports = worldPorts(
    [
      { zone: 'qeytoqrg', zoneName: 'Qeynos Hills', via: 'druid', spell: 'Ring of Karana', level: 15, group: false },
      { zone: 'lavastorm', zoneName: 'Lavastorm Mountains', via: 'wizard', spell: 'Lava Gate', level: 22, group: false },
      { zone: 'highpass', zoneName: 'Highpass Hold', via: 'item', spell: 'Pass Port', group: false }
    ],
    () => true
  )
  const kept = (f: Partial<WorldFilter>): string[] => {
    const r = run(f, { ...CTX, ports })
    return ZONES.map((z) => z.id).filter((z) => !r.dim.has(z))
  }
  assert.deepEqual(kept({ ports: ['druid'] }), ['qeytoqrg'])
  assert.deepEqual(kept({ ports: ['wizard'] }), ['lavastorm'])
  assert.deepEqual(kept({ ports: ['druid', 'wizard'] }), ['qeytoqrg', 'lavastorm'], 'either class picked; an item port is no druid or wizard port')
  assert.deepEqual(run({ ports: ['druid'] }, { ...CTX, ports }).steps.map((s) => s.key), ['kill', 'anywhere'])
  assert.equal(run({ ports: ['druid'] }).dim.size, 0, 'no table yet: nothing set aside')
})

test('good to level now: on your level or a top pick; with no level known it narrows nothing', () => {
  const band = { n: 30, typical: [10, 20] as const, min: 10, max: 20 }
  const lv = (fit: LevelHere['fit'], best?: number): LevelHere => ({ band, fit, ...(best === undefined ? {} : { best }) })
  assert.equal(goodToLevel(lv('even')), true)
  assert.equal(goodToLevel(lv('hard', 2)), true, 'a top pick is good even as a reach')
  assert.equal(goodToLevel(lv('hard')), false)
  assert.equal(goodToLevel(lv('green')), false)
  assert.equal(goodToLevel(undefined), false)
  const levels = new Map([['highpass', lv('even')], ['lavastorm', lv('deadly')]])
  const r = run({ good: true }, { ...CTX, levels })
  assert.deepEqual([...ZONES.map((z) => z.id)].filter((z) => !r.dim.has(z)), ['highpass'])
  assert.deepEqual(keys({ good: true }), STEPS.map((s) => s.key), 'no level yet: nothing set aside')
  assert.equal(run({ good: true }).dim.size, 0)
})

test('kinds present, in the filter`s order; level helpers clamp', () => {
  assert.deepEqual(worldKindsPresent(STEPS), ['hand', 'kill', 'item', 'combine'])
  assert.deepEqual(aroundLevel(3), { lo: 1, hi: 8 })
  assert.deepEqual(aroundLevel(68), { lo: 63, hi: 70 })
  assert.equal(levelEnd(''), null)
  assert.equal(levelEnd('0'), 1)
  assert.equal(levelEnd('99'), 70)
  assert.equal(levelEnd('abc'), null)
})

test('bands fold to map stems and skip zones with too little data', () => {
  const by = worldBandsByStem(new Map([['Befallen', band(5, 15)], ['Lavastorm Mountains', { n: 2, typical: [30, 40] as const, min: 30, max: 40 }]]))
  assert.deepEqual([...by.keys()], ['befallen'])
})

test('read back: junk is off; unknown kinds drop; levels clamp; remembered with the map`s other choices', () => {
  assert.deepEqual(readWorldFilter(null), NO_WORLD_FILTER)
  assert.deepEqual(readWorldFilter('x'), NO_WORLD_FILTER)
  const f = readWorldFilter({ q: 'gnoll', kinds: ['kill', 'fly', 'kill'], ready: 'yes', quests: ['QA', 3], lo: -4, hi: 120.6, types: ['city', 'moon', 'city'], eras: ['kunark', 'luclin'], wish: true, good: 1, ports: ['wizard', 'cleric'] })
  assert.deepEqual(f, { q: 'gnoll', kinds: ['kill'], ready: false, quests: ['QA'], lo: 1, hi: 70, types: ['city'], wish: true, good: false, ports: ['wizard'] })
  assert.deepEqual(readWorldViewPrefs(null).filter, NO_WORLD_FILTER)
  assert.deepEqual(readWorldViewPrefs(JSON.stringify({ style: 'ink', filter: { ready: true } })).filter, { ...NO_WORLD_FILTER, ready: true })
})
