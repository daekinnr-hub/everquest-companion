// The map viewer's FLOOR SLICING (src/renderer/src/features/maps/floorSlice.ts) — the boundary
// between "the file lists these elevations" and "this dungeon has these floors".
//
// WHY THIS BOUNDARY EXISTS. `MapData.zLevels` is the distinct `min(z1,z2)` of every segment, and
// the default set's `crystallos.txt` yields 10,694 of them over 1,059 units. There is no floor
// list in any map file; the bands are INFERRED, and three ways of inferring them are silently
// wrong rather than loudly broken:
//
//   * PEELING OUTLIERS. Splitting at the globally largest gap — textbook single-linkage — puts
//     every cut at the zone's lonely extremes and leaves the fat middle whole. Measured on the
//     real crystallos: eleven slivers plus one band holding 6,737 of the 10,694 levels. It looks
//     like a working stepper right up until you use it. Pinned below by name.
//   * A NON-PARTITION. If bands overlap, or a level falls through the cracks, the render-time
//     predicate quietly shows or hides the same wall twice.
//   * IGNORING THE PACK'S OWN HINT. `Height_Filter:_25/25` is the mapmaker stating the band
//     height they drew for; it must actually change the answer.
//
// Arithmetic only — no React, no DOM, no map file — so this suite NEVER skips.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_BANDS,
  bandLabel,
  bandOfZ,
  bandRange,
  commonBand,
  floorBands,
  inActiveBand,
  mapFloorBands,
  pinBand,
  segmentZ
} from '../src/renderer/src/features/maps/floorSlice'
import type { MapLines } from '../src/shared/maps'

/** `n` levels spread evenly from `lo` to `hi` — a dense, gapless run, as a real dungeon is. */
function ramp(lo: number, hi: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1))
}

test('no z levels means no bands — the caller hides the control rather than showing one entry', () => {
  assert.deepEqual(floorBands([]), [])
})

test('a single elevation is one band covering exactly itself', () => {
  assert.deepEqual(floorBands([12]), [{ lo: 12, hi: 12, levels: 1 }])
})

test('two clusters separated by a void split into exactly those two clusters', () => {
  const bands = floorBands([...ramp(-100, -80, 20), ...ramp(180, 200, 20)])
  assert.equal(bands.length, 2)
  assert.deepEqual(
    bands.map((b) => [b.lo, b.hi, b.levels]),
    [
      [-100, -80, 20],
      [180, 200, 20]
    ]
  )
})

test("crystallos' 10,694 distinct levels collapse to the band cap, not to a picker", () => {
  // The real shape: a dense, essentially gapless ramp across a 1,059-unit z extent.
  const bands = floorBands(ramp(-552, 507, 10694))
  assert.equal(bands.length, MAX_BANDS)
  assert.equal(
    bands.reduce((n, b) => n + b.levels, 0),
    10694
  )
})

test('bands PARTITION the input: ascending, disjoint, and every level in exactly one', () => {
  const z = [...ramp(-300, -260, 400), ...ramp(-50, 120, 900), 700]
  const bands = floorBands(z)
  for (let i = 1; i < bands.length; i += 1) assert.ok(bands[i - 1].hi < bands[i].lo)
  assert.equal(
    bands.reduce((n, b) => n + b.levels, 0),
    z.length
  )
  for (const v of z) {
    const hits = bands.filter((b) => v >= b.lo && v <= b.hi)
    assert.equal(hits.length, 1, `z=${String(v)} landed in ${String(hits.length)} bands`)
  }
})

test('the fat middle gets cut — a dense core plus edge outliers does NOT peel slivers', () => {
  // The measured failure mode: single-linkage splitting at the largest gap put eleven cuts at
  // the extremes and left 63% of crystallos' levels in one band. Balanced bisection must not.
  const z = [-900, -880, -860, ...ramp(-400, 400, 4000), 860, 880, 900]
  const bands = floorBands(z)
  const biggest = Math.max(...bands.map((b) => b.levels))
  assert.ok(biggest < z.length / 2, `largest band holds ${String(biggest)} of ${String(z.length)}`)
})

test("the pack's Height_Filter hint widens the bands — befallen's 25/25 is load-bearing", () => {
  const z = ramp(-86, 0, 1583)
  const plain = floorBands(z)
  const hinted = floorBands(z, { hint: { low: 25, high: 25 } })
  assert.ok(hinted.length < plain.length, `${String(hinted.length)} !< ${String(plain.length)}`)
})

test('maxBands is honoured exactly — a caller can ask for a shorter stepper', () => {
  assert.equal(floorBands(ramp(0, 1000, 5000), { maxBands: 4 }).length, 4)
})

test('band ranges tile the whole axis, meeting at the midpoint of each void', () => {
  const bands = floorBands([...ramp(0, 10, 11), ...ramp(100, 110, 11)])
  assert.equal(bands.length, 2)
  assert.deepEqual(bandRange(bands, 0), { lo: -Infinity, hi: 55 })
  assert.deepEqual(bandRange(bands, 1), { lo: 55, hi: Infinity })
})

test('a z BETWEEN two floors joins the nearer one instead of vanishing from every slice', () => {
  const bands = floorBands([...ramp(0, 10, 11), ...ramp(100, 110, 11)])
  assert.equal(bandOfZ(bands, 10), 0)
  assert.equal(bandOfZ(bands, 40), 0)
  assert.equal(bandOfZ(bands, 90), 1)
  assert.equal(bandOfZ(bands, -9999), 0)
  assert.equal(bandOfZ(bands, 9999), 1)
})

test('All levels shows everything, and an empty band list can never hide anything', () => {
  const bands = floorBands([...ramp(0, 10, 11), ...ramp(100, 110, 11)])
  assert.equal(inActiveBand(bands, null, 5), true)
  assert.equal(inActiveBand(bands, null, 105), true)
  assert.equal(inActiveBand([], 0, 5), true)
  assert.equal(inActiveBand(bands, 0, 5), true)
  assert.equal(inActiveBand(bands, 0, 105), false)
  assert.equal(inActiveBand(bands, 1, 105), true)
})

test("a segment's floor is min(z1,z2) — the same rule the parser clustered on", () => {
  assert.equal(segmentZ(10, -4), -4)
  assert.equal(segmentZ(-4, 10), -4)
})

test('a band states its real z extremes and invents no units', () => {
  assert.equal(bandLabel({ lo: -552.4, hi: -426.2, levels: 85 }), '-552 … -426')
})

// ---- the Faction Planner minimap: the same bands, and the pin's floor GUESS ----------------------

/** Columnar lines from [x1,y1,z1,x2,y2,z2,layer] rows, the parser's shape. */
function lines(rows: readonly (readonly number[])[]): MapLines {
  return {
    coords: Float32Array.from(rows.flatMap((r) => r.slice(0, 6))),
    palette: Uint8Array.from([0, 0, 0]),
    colorIndex: new Uint8Array(rows.length),
    layer: Uint8Array.from(rows.map((r) => r[6] ?? 0)),
    count: rows.length
  }
}

const LAYERS = [true, true, false, true]
const TWO = floorBands([...ramp(0, 10, 11), ...ramp(100, 110, 11)])

test("the minimap's bands are the Maps tab's: floorBands over the z levels, with the pack's hint", () => {
  const z = ramp(0, 120, 121)
  assert.deepEqual(mapFloorBands({ zLevels: z }), floorBands(z))
  const hint = { low: 25, high: 25 }
  assert.deepEqual(mapFloorBands({ zLevels: z, heightHint: hint }), floorBands(z, { hint }))
  assert.notEqual(mapFloorBands({ zLevels: z, heightHint: hint }).length, floorBands(z).length)
})

test("a pin that states its height takes that height's band, whatever the walls say", () => {
  const l = lines([[0, 0, 0, 10, 0, 0]])
  assert.equal(pinBand(l, TWO, { x: 0, y: 0, z: 105 }, { layers: LAYERS }), 1)
})

test('a pin with no height takes the band with the most walls within the radius', () => {
  const l = lines([
    [-5, 3, 0, 5, 3, 0], // floor 0, near
    [-5, -3, 100, 5, -3, 100], // floor 1, near
    [-5, 8, 104, 5, 8, 104], // floor 1, near
    [200, 200, 0, 210, 200, 0], // floor 0, far: does not count
    [200, 210, 0, 210, 210, 0]
  ])
  assert.equal(pinBand(l, TWO, { x: 0, y: 0 }, { layers: LAYERS }), 1)
})

test('a tie goes to the lower band; the legend layer and far walls never count', () => {
  const l = lines([
    [-5, 3, 0, 5, 3, 0],
    [-5, -3, 100, 5, -3, 100],
    [-5, 1, 104, 5, 1, 104, 2] // layer 2, the legend: skipped
  ])
  assert.equal(pinBand(l, TWO, { x: 0, y: 0 }, { layers: LAYERS }), 0)
})

test('no wall that near: the band of the nearest one; no bands at all: -1', () => {
  const l = lines([
    [300, 0, 100, 310, 0, 100],
    [900, 0, 0, 910, 0, 0]
  ])
  assert.equal(pinBand(l, TWO, { x: 0, y: 0 }, { layers: LAYERS }), 1)
  assert.equal(pinBand(l, [], { x: 0, y: 0 }, { layers: LAYERS }), -1)
})

test('the distance is to the segment, not its ends: a long wall passing by counts', () => {
  const l = lines([
    [-1000, 10, 100, 1000, 10, 100],
    [30, 30, 0, 30, 31, 0]
  ])
  assert.equal(pinBand(l, TWO, { x: 0, y: 0 }, { layers: LAYERS, radius: 25 }), 1)
})

test('several spawns open on the band most of them are on, the lower on a tie, -1 for none', () => {
  assert.equal(commonBand([2, 0, 2]), 2)
  assert.equal(commonBand([3, 1]), 1)
  assert.equal(commonBand([-1, 4]), 4)
  assert.equal(commonBand([]), -1)
  assert.equal(commonBand([-1]), -1)
})
