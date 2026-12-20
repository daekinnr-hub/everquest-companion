// Succor points (fork issue #42): the wiki's Succor/Evacuate row read into a point per zone, the committed file
// matching the page cache, and the route estimate taking Pick Difficulty where it saves running.

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildSuccor, parseEvacTable, parseSuccor, succorPointOf, succorSpot, succorStepText, succorWhere, whoName, type SuccorPoint } from '../src/shared/succor'
import { castUnits, clampMinSave, hopSavingText, landingEstimate, PICK_COST_UNITS, TRICK_MIN_SAVE_UNITS, type SuccorAt, type SuccorTricks } from '../src/shared/routeTime'
import { SUCCOR_SPELLS, type SuccorSpell } from '../src/shared/succorSpells'
import { rankLandings, routeLine, tripWhy, walkChain } from '../src/shared/travelRoute'
import { landings, nearestPorts, type ZoneExit, type ZoneGraph, type ZonePort } from '../src/shared/zoneTravel'
import { succorJson, succorSources } from '../scripts/community/gen-succor-points.mts'

const page = (rows: string): string => `{|\n! ''' Name in /who: '''\n| burningwood\n|-\n! '''Succor/Evacuate:'''\n${rows}\n|-\n! ZEM\n|100\n|}`

test('the Succor/Evacuate row reads as a /loc with its words', () => {
  assert.deepEqual(parseSuccor(page('| 1362, -417 (Zone line to Field of Bone)')), [{ label: '', loc: [1362, -417], note: 'Zone line to Field of Bone' }])
  assert.deepEqual(parseSuccor(page('| (-4942, -821, 200) (Zone line to Dreadlands)')), [{ label: '', loc: [-4942, -821, 200], note: 'Zone line to Dreadlands' }])
  assert.deepEqual(parseSuccor(page('| -1140 , -4290 (Zone line to Overthere)')), [{ label: '', loc: [-1140, -4290], note: 'Zone line to Overthere' }])
  assert.deepEqual(parseSuccor(page('| 8, 90 (Zone line to [[Warsliks Woods]])'))[0].note, 'Zone line to Warsliks Woods', 'a wiki link is flattened')
  assert.deepEqual(parseSuccor(page('| -1201, --259 (Southeast of the bridge)'))[0].loc, [-1201, -259], "the wiki's doubled minus")
  assert.equal(whoName(page('| 0, 0')), 'burningwood')
})

test('the axes named are put in /loc order, Y first', () => {
  assert.deepEqual(parseSuccor(page('| X (1800) Y (1319) Z (-13) - East of the teleporter to/from [[Surefall Glade]]')), [
    { label: '', loc: [1319, 1800, -13], note: 'East of the teleporter to/from Surefall Glade' }
  ])
})

test('a page for several zones names each, and a row with no numbers gives no point', () => {
  const rows = parseSuccor(page("| ''North Felwithe'' -25, 94 (Zone line to Greater Faydark<br>\n''South Felwithe'' 320, -790 (Zone line to Northern Felwithe)"))
  assert.deepEqual(rows, [
    { label: 'North Felwithe', loc: [-25, 94], note: 'Zone line to Greater Faydark' },
    { label: 'South Felwithe', loc: [320, -790], note: 'Zone line to Northern Felwithe' }
  ])
  assert.deepEqual(parseSuccor(page('| ?')), [{ label: '', loc: null, note: '?' }])
  assert.deepEqual(parseSuccor('no infobox here'), [])
})

test("a sub-zone resolves under its page's name: Neriak's Commons is not the Commonlands", () => {
  const text = page("| ''Foreign Quarter'' -3, 157 (Zone line to Nektulos Forest)<br>\n''Commons'' 3, -500 (x)<br>\n''Third Gate'' 892, -969 (y)")
  const b = buildSuccor([{ title: 'Neriak', text }])
  assert.deepEqual(b.points.map((p) => p.zone), ['neriaka', 'neriakb', 'neriakc'])
  const q = buildSuccor([{ title: 'Qeynos', text: page("| ''North Qeynos'' 678, 114 (Outside city gates)<br>\n''South Qeynos'' 14, 186 (Northern pier)") }])
  assert.deepEqual(q.points.map((p) => p.zone), ['qeynos', 'qeynos2'])
})

test('the committed succor points are what the caches give today (re-run gen-succor-points.mts after a delta)', () => {
  const committed = readFileSync(new URL('../src/shared/succorPoints.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const src = succorSources()
  assert.equal(committed, succorJson(buildSuccor(src.pages, src.kept)))
})

test("the wiki's numbers are a /loc: the map spot is (-second, -first), beside the zone line they name", () => {
  const sky = succorPointOf('skyfire')
  assert.ok(sky !== undefined)
  // skyfire.txt places to_The_Overthere at (4260.0, 1144.3); the wiki says "Zone line to Overthere"
  const s = succorSpot(sky)
  assert.deepEqual(s, { x: 4290, y: 1140 })
  assert.ok(Math.hypot(s.x - 4260.0288, s.y - 1144.28) < 50)
  assert.ok((succorPointOf('burningwood')?.note ?? '').includes('Dreadlands'))
})

// ---- the route ----------------------------------------------------------------------------------

const walk = (zone: string, name: string, x: number, y: number): ZoneExit => ({ zone, name, kind: 'walk', label: `to_${name.replace(/ /g, '_')}`, at: [{ x, y }] })

/** The zone lines as the owner's default pack places them (dreadlands.txt, skyfire.txt, burningwood.txt, karnor.txt). */
const GRAPH: ZoneGraph = new Map([
  ['dreadlands', [walk('burningwood', 'The Burning Woods', 748.1314, -3150.6938), walk('karnor', "Karnor's Castle", 1864.5841, -599.1642)]],
  ['skyfire', [walk('burningwood', 'The Burning Woods', -1701.5132, 5540.1533)]],
  ['burningwood', [walk('dreadlands', 'The Dreadlands', 766.6312, 4606.4272), walk('skyfire', 'Skyfire Mountains', -1735.2186, -5039.7461)]],
  ['karnor', [walk('dreadlands', 'The Dreadlands', -370.0889, -117.9271)]]
])

const port = (zone: string, spell: string, level: number, at: { x: number; y: number }): ZonePort => ({ zone, zoneName: zone, via: 'druid', spell, level, group: true, at })

/** The druid ring into The Dreadlands and Wind of the North into Skyfire, at their spells' landing spots. */
const PORTS: ZonePort[] = [port('dreadlands', 'Ring of the Combines', 24, { x: -7717, y: -2484 }), port('skyfire', 'Wind of the North', 39, { x: -2732, y: 3186 })]

const into = (succor?: SuccorAt): ReturnType<typeof landings> =>
  landings(nearestPorts(GRAPH, PORTS, 'karnor', { eraOnly: false })).map((l) => ({ ...l, estimate: landingEstimate(l, GRAPH, succor === undefined ? undefined : { at: succor, pick: true, spells: [] }) }))

test("issue #42's route: Skyfire, The Burning Wood, Pick Difficulty, The Dreadlands, Karnor's Castle beats the Dreadlands port", () => {
  const plain = into()
  const dl = plain.find((l) => l.zone === 'dreadlands')
  const sky = plain.find((l) => l.zone === 'skyfire')
  assert.ok(dl?.estimate && sky?.estimate)
  assert.ok(sky.estimate.units > dl.estimate.units, 'walking all of The Burning Wood, Skyfire is the slower route')
  assert.ok(sky.estimate.legs.every((l) => l.hop === undefined), 'no succor points given: no Pick Difficulty')

  const picked = into(succorPointOf)
  const sky2 = picked.find((l) => l.zone === 'skyfire')
  const dl2 = picked.find((l) => l.zone === 'dreadlands')
  assert.ok(sky2?.estimate && dl2?.estimate)
  const bw = sky2.estimate.legs.find((l) => l.zone === 'burningwood')
  assert.equal(bw?.hop?.point.zone, 'burningwood', 'The Burning Wood leg starts at its succor point')
  // succor (821, 4942) to the Dreadlands line (766.6, 4606.4), plus the load
  assert.ok(Math.abs((bw?.units ?? 0) - (Math.hypot(821 - 766.6312, 4942 - 4606.4272) + PICK_COST_UNITS)) < 1)
  assert.ok(sky2.estimate.units < dl2.estimate.units, 'with Pick Difficulty, Skyfire is the quicker route')

  const ranked = rankLandings(picked, { classes: ['DRU'] })
  assert.equal(ranked[0].landing.zone, 'skyfire', 'and it ranks first')
})

test('the route says the step in plain words', () => {
  const sky = into(succorPointOf).find((l) => l.zone === 'skyfire')
  assert.ok(sky?.estimate)
  assert.equal(walkChain(sky.path, sky.estimate.legs), "walk to The Burning Wood → Pick Difficulty → walk to The Dreadlands → walk to Karnor's Castle")
  assert.match(routeLine(sky), /The Burning Wood → Pick Difficulty → walk to The Dreadlands/)
  assert.match(tripWhy(sky, { ups: 39, measured: false }), /Pick Difficulty first: you land at the succor point \(by the zone line to Dreadlands\)\. Saves about \d+:\d\d: \d+:\d\d of running cut to 0:\d\d after a 20 s difficulty change\)/)
  const bw = succorPointOf('burningwood')
  assert.ok(bw !== undefined)
  assert.equal(succorStepText(bw), 'Pick Difficulty: you land at the succor point (by the zone line to Dreadlands)')
})

test("a note that names its zone first keeps the zone's capital", () => {
  const at = (note: string): SuccorPoint => ({ zone: 'x', loc: [0, 0], note, page: 'x' })
  assert.equal(succorWhere(at('Lake Rathetear zone line')), 'by the Lake Rathetear zone line')
  assert.equal(succorWhere(at('Frontier Mountains Zoneline')), 'by the Frontier Mountains zone line')
  assert.equal(succorWhere(at('East Commonlands zoneline')), 'by the East Commonlands zone line')
  assert.equal(succorWhere(at('Zone line to Field of Bone')), 'by the zone line to Field of Bone')
  assert.equal(succorWhere(at('Outside the gates')), 'outside the gates')
  assert.equal(succorWhere(at('')), '')
})

test('Pick Difficulty is not taken where it saves less than its load', () => {
  // a succor point 100 units from where you came in: walking from the entry is as good
  const near: SuccorPoint = { zone: 'dreadlands', loc: [3150, -700], note: 'x', page: 'x' }
  const est = into((z) => (z === 'dreadlands' ? near : undefined)).find((l) => l.zone === 'skyfire')?.estimate
  assert.ok(est)
  assert.ok(est.legs.every((l) => l.hop === undefined))
})

test('a route takes one trick at most (a pick waits five minutes; a chain of tricks is hard to read): the one that saves the most', () => {
  // a made-up point in The Dreadlands beside the Karnor line, saving less than The Burning Wood's
  const dl: SuccorPoint = { zone: 'dreadlands', loc: [599, -1800], note: "Zone line to Karnor's Castle", page: 'x' }
  const est = into((z) => (z === 'dreadlands' ? dl : succorPointOf(z))).find((l) => l.zone === 'skyfire')?.estimate
  assert.ok(est)
  assert.deepEqual(
    est.legs.filter((l) => l.hop !== undefined).map((l) => l.zone),
    ['burningwood']
  )
})

// ---- succor spells (round 2: "or the user can cast lesser succur") ------------------------------

const LESSER: SuccorSpell = SUCCOR_SPELLS.find((s) => s.name === 'Lesser Succor') as SuccorSpell
const DL_POINT: SuccorPoint = { zone: 'dreadlands', loc: [599, -1800], note: "Zone line to Karnor's Castle", page: 'x' }
const withDl: SuccorAt = (z) => (z === 'dreadlands' ? DL_POINT : succorPointOf(z))
const tricked = (tricks: SuccorTricks | undefined): ReturnType<typeof landings> =>
  landings(nearestPorts(GRAPH, PORTS, 'karnor', { eraOnly: false })).map((l) => ({ ...l, estimate: landingEstimate(l, GRAPH, tricks) }))

test('a succor spell beats the pick (10.5 s against 20), its cast time the cost; still one trick a route', () => {
  const est = tricked({ at: withDl, pick: true, spells: [LESSER] }).find((l) => l.zone === 'skyfire')?.estimate
  assert.ok(est)
  const hops = est.legs.filter((l) => l.hop !== undefined)
  assert.deepEqual(hops.map((l) => [l.zone, l.hop?.spell?.name]), [['burningwood', 'Lesser Succor']], 'The Dreadlands leg would save too, less: one trick only')
  const bw = hops[0]
  assert.ok(Math.abs(bw.units - (Math.hypot(821 - 766.6312, 4942 - 4606.4272) + castUnits(LESSER))) < 1)
})

test('the spell step says the spell: "Cast Lesser Succor"', () => {
  const sky = tricked({ at: succorPointOf, pick: true, spells: [LESSER] }).find((l) => l.zone === 'skyfire')
  assert.ok(sky?.estimate)
  assert.equal(walkChain(sky.path, sky.estimate.legs), "walk to The Burning Wood → Cast Lesser Succor → walk to The Dreadlands → walk to Karnor's Castle")
  assert.match(tripWhy(sky, { ups: 39, measured: false }), /Cast Lesser Succor first: you land at the succor point \(by the zone line to Dreadlands\)\. Saves about \d+:\d\d: \d+:\d\d of running cut to 0:\d\d after a 10\.5 s Lesser Succor cast\)/)
  const bw = succorPointOf('burningwood')
  assert.ok(bw !== undefined)
  const egress = SUCCOR_SPELLS.find((s) => s.name === 'Egress')
  assert.equal(succorStepText(bw, egress), 'Cast Egress: you land at the succor point (by the zone line to Dreadlands) (you alone, not your group)')
})

test('succor tricks off: the routes as before the feature; on with no pick and no spell: the same', () => {
  const off = tricked(undefined).find((l) => l.zone === 'skyfire')?.estimate
  const none = tricked({ at: succorPointOf, pick: false, spells: [] }).find((l) => l.zone === 'skyfire')?.estimate
  assert.ok(off && none)
  assert.ok(off.legs.every((l) => l.hop === undefined) && none.legs.every((l) => l.hop === undefined))
  assert.equal(off.units, none.units)
})

test('a trick that saves under 30 s at run speed is left out', () => {
  // 1,500 units from the Karnor line: 1,500 + the load (780) against walking 2,785 from the Burning Wood seam saves 505 (13 s)
  const est = tricked({ at: (z) => (z === 'dreadlands' ? { zone: 'dreadlands', loc: [2099.1642, -1864.5841], note: 'x', page: 'x' } : undefined), pick: true, spells: [] }).find((l) => l.zone === 'skyfire')?.estimate
  assert.ok(est)
  assert.ok(est.legs.every((l) => l.hop === undefined))
  assert.equal(TRICK_MIN_SAVE_UNITS, 30 * 39)
})

test("a trick's hover says how its saving was worked out: running before, running after, and the hop's own seconds", () => {
  const point = succorPointOf('burningwood') as SuccorPoint
  // 4:20 of running (260 s at 39/s) cut to 0:14 (14 s) after a 20 s difficulty change: 226 s saved
  const pick = { point, walk: 260 * 39, run: 14 * 39 }
  assert.equal(hopSavingText(pick, 39), 'Saves about 3:46: 4:20 of running cut to 0:14 after a 20 s difficulty change')
  assert.equal(hopSavingText({ ...pick, spell: LESSER }, 39), 'Saves about 3:56: 4:20 of running cut to 0:14 after a 10.5 s Lesser Succor cast')
  // at a measured 64/s the same walk is shorter, and so is the saving; the hop's seconds stay
  assert.equal(hopSavingText(pick, 64), 'Saves about 2:10: 2:38 of running cut to 0:09 after a 20 s difficulty change')
})

test("the player's cutoff is honoured: a trick shows only when it saves at least that many seconds (5 to 600)", () => {
  // The Burning Wood trick saves about 227 s at run speed (9,965 units walked against 340 + the 20 s pick)
  const at = (min: number): ReturnType<typeof tricked>[number]['estimate'] => tricked({ at: succorPointOf, pick: true, spells: [], minSaveSeconds: min }).find((l) => l.zone === 'skyfire')?.estimate
  assert.equal(at(200)?.legs.filter((l) => l.hop !== undefined).length, 1)
  assert.equal(at(300)?.legs.filter((l) => l.hop !== undefined).length, 0)
  assert.equal(clampMinSave(1), 5)
  assert.equal(clampMinSave(10000), 600)
  assert.equal(clampMinSave(Number.NaN), 30)
  assert.equal(clampMinSave(44.6), 45)
})

test("the Travel Guide's Evacuate Locations table fills the zones no zone page states; a zone page wins where both do", () => {
  const guide = `== Travel ==\n=== Evacuate Locations ===\n{| class="eoTable3"\n|-\n| Antonica || [[Befallen]] || {{Loc | Befallen | -75, 35}} || Zone line to West Commons\n|-\n| Antonica || [[Burning Wood]] || {{Loc | Burning Wood | 1, 2}} || Somewhere else\n|-\n| Velious || [[Crystal Caverns]] || {{Loc | Crystal Caverns | 487, 303}} || [[Eastern Wastes]] zone line\n|}`
  assert.deepEqual(parseEvacTable(guide)[0], { zone: 'Befallen', loc: [-75, 35], note: 'Zone line to West Commons' })
  assert.equal(parseEvacTable(guide)[2].note, 'Eastern Wastes zone line', 'a wiki link is flattened')
  const b = buildSuccor([{ title: 'Travel Guide', text: guide }, { title: 'Burning Wood', text: page('| (-4942, -821, 200) (Zone line to Dreadlands)') }])
  const byZone = new Map(b.points.map((p) => [p.zone, p]))
  assert.deepEqual(byZone.get('befallen'), { zone: 'befallen', loc: [-75, 35], note: 'Zone line to West Commons', page: 'Travel Guide' })
  assert.equal(byZone.get('burningwood')?.page, 'Burning Wood', "the zone page's own row wins")
  assert.deepEqual(byZone.get('burningwood')?.loc, [-4942, -821, 200])
  assert.equal(succorPointOf('cabwest')?.page, 'Travel Guide', 'Cabilis West has a point from the guide alone')
})

test('an exact 0, 0 is a wiki placeholder, no data: the other source\'s real point wins, and a zone with only 0, 0 has none', () => {
  const guide = `=== Evacuate Locations ===\n| A || [[Surefall Glade]] || {{Loc | Surefall Glade | -66, 137}} || Zone line\n| A || [[Eastern Plains of Karana]] || {{Loc | Eastern Plains of Karana | 0, 0}} || East of the bridge\n| A || [[Misty Thicket]] || {{Loc | Misty Thicket | 0, 0}} || Just outside the wall\n`
  const b = buildSuccor([
    { title: 'Surefall Glade', text: page('| 0, 0 (Outside the tunnel to Qeynos Hills)').replace('burningwood', 'qrg') },
    { title: 'Eastern Plains of Karana', text: page('| 15, 865 (On the bridge to North Karana)').replace('burningwood', 'eastkarana') },
    { title: 'Travel Guide', text: guide }
  ])
  const byZone = new Map(b.points.map((p) => [p.zone, p]))
  assert.deepEqual([byZone.get('qrg')?.loc, byZone.get('qrg')?.page], [[-66, 137], 'Travel Guide'], "the zone page's 0, 0 gives way to the guide's real point")
  assert.deepEqual(byZone.get('eastkarana')?.loc, [15, 865], "the guide's 0, 0 never replaces the zone page's real point")
  assert.equal(byZone.has('misty'), false, 'only 0, 0: no point')
  assert.ok(b.skipped.some((s) => /0, 0: a wiki placeholder/.test(s.why)))
  assert.equal(succorPointOf('qrg')?.page, 'Travel Guide')
  assert.equal(succorPointOf('halas'), undefined)
})
