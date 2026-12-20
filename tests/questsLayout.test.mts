// QUESTS LAYOUT — pure geometry for the quest graph (src/shared/quests/questLayout.ts, questBubbles.ts).
//
// Pins: do-first on the left and the reward on the right (which row: tests/questsRows.test.mts); the used-by
// column; and, over many random DAGs, the v4 bubble rules: no two nodes overlap, no two bubbles
// intersect, no bubble covers a foreign node, every zoned node sits in exactly one bubble, each label in
// its own band. Grouped mode keeps a zone's run in one bubble where the dependency order allows (owner
// 2026-12-04, the Tenal Redblade chain of the Warrior Epic Quest): the real-file cases below, and the
// same laws over every quest page.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import { layoutQuestGraph, type LayoutGraph, type QuestLayout, type Rect } from '../src/shared/quests/questLayout'
import { rectsHit, zoneBubbles } from '../src/shared/quests/questBubbles'
import { questHideGraph } from '../src/shared/quests/questHide'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import type { QuestGraph } from '../src/shared/quests/questGraphTypes'
import type { QuestEntry } from '../src/shared/types'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { RZ, input, zimel } from './questsGraphFixtures.mts'

const box = (n: { x: number; y: number; w: number; h: number }): Rect => ({ x1: n.x, y1: n.y, x2: n.x + n.w, y2: n.y + n.h })

test("Zimel's Blades: reward on the right, leaves on the left, an only kid on its step's row", () => {
  const g = buildQuestGraph(input([zimel]))
  const l = layoutQuestGraph(g, { availWidth: 1200 })
  const at = (k: string) => l.byKey.get(k)!
  const root = at(RZ)
  assert.ok(l.nodes.every((n) => n.x <= root.x))
  assert.equal(at("i:drom's champagne").col, 0)
  assert.ok(at("i:drom's champagne").x < at('i:bunker cell #1').x)
  // a single-kid parent sits on its kid's row
  assert.equal(at('i:sealed note').row, at('i:h. k. 102').row)
  // edges run kid right-middle -> parent left-middle
  const e = l.edges.find((x) => x.from === 'i:note' && x.to === RZ)!
  assert.deepEqual([e.x1, e.y1, e.x2, e.y2], [at('i:note').x + 176, at('i:note').y + 33, root.x, root.y + 33])
  assert.equal(l.edges.length, g.nodes.reduce((s, n) => s + n.kids.length, 0))
  assert.ok(l.width >= root.x + 176 && l.height >= Math.max(...l.nodes.map((n) => n.y + n.h)))
  assert.deepEqual(l.bubbles, [])
})

test('the used-by column sits right of the root and never stacks two boxes', () => {
  const g = buildQuestGraph(input([zimel]))
  const l = layoutQuestGraph(g, { usedBy: ['The Fiery Avenger', 'The Torrid Corruptor', 'Third', 'Fourth'] })
  const root = l.byKey.get(RZ)!
  assert.equal(l.usedBy.length, 4)
  for (const u of l.usedBy) assert.ok(u.x > root.x + root.w)
  assert.equal(new Set(l.usedBy.map((u) => u.y)).size, 4)
  assert.equal(l.edges.filter((e) => e.kind === 'usedBy').length, 4)
  const tiny = layoutQuestGraph({ nodes: [{ key: 'r', kids: [], col: 0 }], roots: ['r'], maxDepth: 0 }, { usedBy: ['A', 'B', 'C'] })
  assert.deepEqual(tiny.usedBy.map((u) => u.y), [14, 92, 170])
  assert.ok(tiny.height >= 170 + 66)
})

test('grouped: Zimel draws labelled bubbles with the label inside its band', () => {
  const g = buildQuestGraph(input([zimel]))
  const l = layoutQuestGraph(g, { grouped: true })
  assert.ok(l.bubbles.length > 0)
  const zoned = g.nodes.filter((n) => n.zone)
  assert.equal(l.bubbles.reduce((s, b) => s + b.keys.length, 0), zoned.length)
  // Merko Quetalis (Testimony, Token of Bravery) and Guard Willia are all West Freeport and adjacent
  const wfp = l.bubbles.find((b) => b.keys.includes('i:testimony'))!
  assert.equal(wfp.zone, 'West Freeport')
  assert.ok(wfp.keys.includes('i:token of truth'))
  checkLayout(l, new Map(g.nodes.map((n) => [n.key, n.zone])))
})

test('the bridge guards: no bridge across a foreign node or a foreign bubble', () => {
  // The layout's spacing already keeps bridges apart; these hand-placed boxes test the guards themselves.
  const m = { NW: 176, NH: 66, BP: 8, BT: 22 }
  const A = { key: 'a', x: 0, y: 30, w: 176, h: 66, col: 0, row: 0 }
  const B = { key: 'b', x: 200, y: 30, w: 176, h: 66, col: 1, row: 0 }
  const z = (o: Record<string, string>) => new Map(Object.entries(o))
  assert.equal(zoneBubbles([A, B], z({ a: 'Z', b: 'Z' }), [], m).length, 1)
  const inGap = { key: 'f', x: 150, y: 40, w: 40, h: 20, col: 9, row: 9 }
  assert.equal(zoneBubbles([A, B, inGap], z({ a: 'Z', b: 'Z' }), [], m).filter((b) => b.zone === 'Z').length, 2)
  assert.equal(zoneBubbles([A, B], z({ a: 'Z', b: 'Z' }), [{ x: 150, y: 40, w: 40, h: 20 }], m).length, 2)
  const below = { key: 'y', x: 20, y: 121, w: 176, h: 66, col: 0, row: 1 }
  const out = zoneBubbles([A, B, below], z({ a: 'Z', b: 'Z', y: 'Y' }), [], m)
  assert.equal(out.filter((b) => b.zone === 'Z').length, 2)
})

test('the same column bridges up to two rows apart, never across a foreign node, never three rows', () => {
  const m = { NW: 176, NH: 66, BP: 8, BT: 22 }
  const at = (key: string, row: number) => ({ key, x: 14, y: 30 + row * 102, w: 176, h: 66, col: 0, row })
  const z = (o: Record<string, string>) => new Map(Object.entries(o))
  assert.equal(zoneBubbles([at('a', 0), at('b', 2)], z({ a: 'Z', b: 'Z' }), [], m).length, 1, 'one empty slot between: one bubble')
  assert.equal(zoneBubbles([at('a', 0), at('b', 1.5)], z({ a: 'Z', b: 'Z' }), [], m).length, 1)
  assert.equal(zoneBubbles([at('a', 0), at('f', 1), at('b', 2)], z({ a: 'Z', b: 'Z' }), [], m).filter((b) => b.zone === 'Z').length, 2, 'a zoneless node between')
  assert.equal(zoneBubbles([at('a', 0), at('y', 1), at('b', 2)], z({ a: 'Z', y: 'Y', b: 'Z' }), [], m).filter((b) => b.zone === 'Z').length, 2, 'another zone between')
  assert.equal(zoneBubbles([at('a', 0), at('b', 3)], z({ a: 'Z', b: 'Z' }), [], m).length, 2, 'no tall empty stripe')
})

test('grouped: a same-zone feeder sits on the row of the step it feeds, even when its column is taken above', () => {
  // Acquire a Mark of Karana's shape: the root takes a zoneless gate and a Surefall step, which takes
  // another Surefall step. The old layout laid the gate first, the leaf on row 0 and its parent on row 1:
  // the zone broke in two. Now the zone's kids go first and the chain stays level.
  const g: LayoutGraph = {
    nodes: [
      { key: 'r', kids: ['gate', 's1'], col: 2, zone: 'Surefall Glade' },
      { key: 'gate', kids: [], col: 1 },
      { key: 's1', kids: ['s0'], col: 1, zone: 'Surefall Glade' },
      { key: 's0', kids: [], col: 0, zone: 'Surefall Glade' }
    ],
    roots: ['r'],
    maxDepth: 2
  }
  const l = layoutQuestGraph(g, { grouped: true })
  const row = (k: string) => l.byKey.get(k)!.row
  assert.equal(row('s0'), row('s1'))
  assert.equal(row('s1'), row('r'))
  assert.equal(l.bubbles.length, 1)
  checkLayout(l, new Map(g.nodes.map((n) => [n.key, n.zone])))
  // a parent pushed down by its column's next free row takes its own zone's feeder with it: x and y
  // fill rows 0 and 1 of column 1, so p lands on row 2 while q was laid level with y on row 1
  const pushed: LayoutGraph = {
    nodes: [
      { key: 'r', kids: ['x', 'y', 'p'], col: 2, zone: 'A' },
      { key: 'x', kids: ['x0'], col: 1, zone: 'B' },
      { key: 'x0', kids: [], col: 0, zone: 'B' },
      { key: 'y', kids: [], col: 1, zone: 'D' },
      { key: 'p', kids: ['q'], col: 1, zone: 'Z' },
      { key: 'q', kids: [], col: 0, zone: 'Z' }
    ],
    roots: ['r'],
    maxDepth: 2
  }
  const lp = layoutQuestGraph(pushed, { grouped: true })
  assert.equal(lp.byKey.get('p')!.row, lp.byKey.get('q')!.row)
  assert.equal(lp.byKey.get('p')!.row, 2)
  assert.deepEqual(lp.bubbles.map((b) => b.zone).sort(), ['A', 'B', 'D', 'Z'])
  checkLayout(lp, new Map(pushed.nodes.map((n) => [n.key, n.zone])))
})

test('rows are as many as the tallest column, not the leaf count; the top row is 0', () => {
  // a chain: one row
  const chain: LayoutGraph = {
    nodes: [
      { key: 'r', kids: ['a'], col: 3 },
      { key: 'a', kids: ['b'], col: 2 },
      { key: 'b', kids: ['c'], col: 1 },
      { key: 'c', kids: [], col: 0 }
    ],
    roots: ['r'],
    maxDepth: 3
  }
  const lc = layoutQuestGraph(chain)
  assert.deepEqual(lc.nodes.map((n) => n.row), [0, 0, 0, 0])
  // two quests: Y takes five leaves, X takes one step that takes five leaves (the Druid Epic band)
  const leaves = (p: string, col: number) => Array.from({ length: 5 }, (_, i) => ({ key: p + i, kids: [], col }))
  const two: LayoutGraph = {
    nodes: [
      { key: 'Y', kids: ['y0', 'y1', 'y2', 'y3', 'y4'], col: 2 },
      { key: 'X', kids: ['a'], col: 2 },
      { key: 'a', kids: ['x0', 'x1', 'x2', 'x3', 'x4'], col: 1 },
      ...leaves('y', 1),
      ...leaves('x', 0)
    ],
    roots: ['Y', 'X'],
    maxDepth: 2
  }
  const l = layoutQuestGraph(two)
  const tallest = Math.max(...[0, 1, 2].map((c) => two.nodes.filter((n) => n.col === c).length))
  const rows = Math.max(...l.nodes.map((n) => n.row)) + 1
  assert.ok(rows <= tallest, `rows ${String(rows)} within the tallest column ${String(tallest)}`)
  // the step fed by the first column is the last of its own, so the column stands beside it, not at the top (owner
  // 2026-12-16: "why stack this step way up at the top instead of directly to the left?")
  const fed = l.byKey.get('a')!.row
  assert.ok(l.nodes.filter((n) => n.col === 0).some((n) => n.row === fed), 'a box of the first column is level with the step it feeds')
  assert.ok(l.height <= 14 + tallest * 78 + 14)
})

/** Seeded PRNG (mulberry32), so a failure replays. */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const ZONES = ['North Freeport', 'West Freeport', 'Highpass Hold', 'Lake Rathetear', undefined]

/** A random DAG: node i may feed any j > i; columns from the longest path to a root. */
function randomGraph(r: () => number): LayoutGraph & { zones: Map<string, string | undefined> } {
  const n = 1 + Math.floor(r() * 28)
  const kids: string[][] = Array.from({ length: n }, () => [])
  const parents = new Array<number>(n).fill(0)
  for (let j = 1; j < n; j++) {
    const p = Math.floor(r() * j)
    kids[p].push('n' + j)
    parents[j]++
    for (let i = 0; i < j; i++) {
      if (i !== p && r() < 0.06) {
        kids[i].push('n' + j)
        parents[j]++
      }
    }
  }
  const depth = new Array<number>(n).fill(0)
  for (let i = 0; i < n; i++) for (const k of kids[i]) depth[+k.slice(1)] = Math.max(depth[+k.slice(1)], depth[i] + 1)
  const maxDepth = Math.max(...depth)
  const zones = new Map<string, string | undefined>()
  const nodes = kids.map((ks, i) => {
    const zone = ZONES[Math.floor(r() * ZONES.length)]
    zones.set('n' + i, zone)
    return { key: 'n' + i, kids: ks, col: maxDepth - depth[i], zone }
  })
  return { nodes, roots: nodes.filter((_, i) => parents[i] === 0).map((x) => x.key), maxDepth, zones }
}

function checkLayout(l: QuestLayout, zones: Map<string, string | undefined>): void {
  const solid = [...l.nodes.map((n) => ({ key: n.key, r: box(n) })), ...l.usedBy.map((u) => ({ key: 'used:' + u.page, r: box(u) }))]
  for (let i = 0; i < solid.length; i++) {
    for (let j = i + 1; j < solid.length; j++) assert.ok(!rectsHit(solid[i].r, solid[j].r), `nodes ${solid[i].key} and ${solid[j].key} overlap`)
  }
  for (let i = 0; i < l.bubbles.length; i++) {
    const b = l.bubbles[i]
    assert.ok(b.keys.every((k) => zones.get(k) === b.zone), 'a bubble holds one zone')
    for (const o of l.bubbles.slice(i + 1)) {
      for (const r of b.rects) assert.ok(!o.rects.some((q) => rectsHit(r, q)), `bubbles ${b.zone} and ${o.zone} intersect`)
    }
    for (const s of solid) {
      if (b.keys.includes(s.key)) continue
      assert.ok(!b.rects.some((r) => rectsHit(r, s.r)), `bubble ${b.zone} covers foreign node ${s.key}`)
    }
    const band = { x1: b.label.x, y1: b.label.y, x2: b.label.x + b.label.maxWidth, y2: b.label.y + 15 }
    assert.ok(b.rects.some((r) => r.node && band.x1 >= r.x1 && band.x2 <= r.x2 && band.y1 >= r.y1 && band.y2 <= r.y1 + 22), 'label in its band')
    assert.ok(!solid.some((s) => rectsHit(s.r, band)), 'nothing sits on a label')
  }
  const inBubble = l.bubbles.flatMap((b) => b.keys)
  assert.equal(new Set(inBubble).size, inBubble.length, 'a node sits in one bubble')
  assert.deepEqual(new Set(inBubble), new Set([...zones].filter(([, z]) => z).map(([k]) => k)))
  for (const s of solid) assert.ok(s.r.x2 <= l.width && s.r.y2 <= l.height && s.r.x1 >= 0 && s.r.y1 >= 0, `${s.key} inside the canvas`)
}

test('property: over 400 random DAGs, nodes never overlap and bubbles never intersect or cover a foreign node', () => {
  const r = rng(20261202)
  let bridged = 0
  for (let i = 0; i < 400; i++) {
    const g = randomGraph(r)
    const used = Array.from({ length: Math.floor(r() * 4) }, (_, k) => 'Q' + k)
    const l = layoutQuestGraph(g, { grouped: true, usedBy: used, availWidth: 300 + Math.floor(r() * 1400) })
    checkLayout(l, g.zones)
    bridged += l.bubbles.filter((b) => b.rects.some((x) => !x.node)).length
    const flat = layoutQuestGraph(g, { usedBy: used })
    checkLayout(flat, new Map())
  }
  assert.ok(bridged > 50, 'the generator exercises merged bubbles')
})

const REAL: QuestPackFiles = {
  details: questDetailsJson as unknown as QuestPackFiles['details'],
  items: questItemsJson as unknown as QuestPackFiles['items'],
  npcs: questNpcsJson as unknown as QuestPackFiles['npcs'],
  quests: questsJson.quests
}
const full = hydrateQuestPack(REAL)
const catalog = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const realGraph = (page: string): QuestGraph => {
  const quest = catalog.get(page)
  assert.ok(quest, page)
  return buildQuestGraph({ quests: [quest], catalog: (p) => catalog.get(p), details: full.details, items: full.items, npcs: full.npcs })
}
/** a node and everything under it, as a finished sub-tree that Hide complete takes away */
const subTree = (g: QuestGraph, key: string): Set<string> => {
  const out = new Set<string>()
  const walk = (k: string): void => {
    if (out.has(k)) return
    out.add(k)
    for (const c of g.byKey.get(k)?.kids ?? []) walk(c)
  }
  walk(key)
  return out
}
const piecesOf = (l: QuestLayout, zone: string): QuestLayout['bubbles'] => l.bubbles.filter((b) => b.zone === zone)

test('the real Warrior Epic Quest: the Tenal Redblade chain is one East Karana bubble, done steps hidden or not', () => {
  const EK = 'The Eastern Plains of Karana'
  const tenal = ['i:totem of the freezing war', 'i:totem of fiery war', 'i:mark of the sword', 'i:tenal`s note to kargek']
  const g = realGraph('Warrior Epic Quest')
  for (const k of tenal) assert.equal(g.byKey.get(k)?.zone, EK, k)
  // Before 2026-12-04, hiding Heart of Frost or Red Dragon Scales (Hide complete) broke the chain in two:
  // the freezing-war hand-in a row (or six) off the fiery-war one.
  for (const hidden of [[], ['i:heart of frost'], ['i:red dragon scales'], ['i:green dragon scales', 'i:hand of the maestro']]) {
    const shown = hidden.length ? questHideGraph(g, new Set(hidden.flatMap((k) => [...subTree(g, k)]))) : g
    const l = layoutQuestGraph(shown, { grouped: true, availWidth: 1000 })
    const ek = piecesOf(l, EK)
    assert.equal(ek.length, 1, `hidden ${hidden.join(', ') || 'nothing'}: one East Karana bubble`)
    assert.deepEqual([...ek[0].keys].sort(), [...tenal].sort())
    assert.equal(new Set(tenal.map((k) => l.byKey.get(k)!.row)).size, 1, 'the chain is level')
    checkLayout(l, new Map(shown.nodes.map((n) => [n.key, n.zone])))
  }
  // The Kargek Redblade hail feeds the Jeweled Dragon Head Hilt hand-in to Wenden, both East Freeport: one
  // bubble now (before: the hail a row below, two pieces). East Freeport still shows several pieces,
  // each a separate visit between other zones' steps.
  const l = layoutQuestGraph(g, { grouped: true, availWidth: 1000 })
  const hail = g.nodes.find((n) => n.text?.startsWith('Hail Kargek Redblade and Wenden'))
  assert.ok(hail)
  const ef = piecesOf(l, 'East Freeport').find((b) => b.keys.includes('i:jeweled dragon head hilt'))
  assert.ok(ef?.keys.includes(hail.key), 'the hail sits in the hilt hand-in\'s bubble')
})

test('the real files: every quest page keeps the bubble laws, and most zones draw as one bubble', () => {
  let zones = 0
  let extra = 0
  for (const page of catalog.keys()) {
    const g = realGraph(page)
    const l = layoutQuestGraph(g, { grouped: true, availWidth: 1000 })
    checkLayout(l, new Map(g.nodes.map((n) => [n.key, n.zone])))
    const per = new Map<string, number>()
    for (const b of l.bubbles) per.set(b.zone, (per.get(b.zone) ?? 0) + 1)
    zones += per.size
    for (const v of per.values()) extra += v - 1
  }
  // 2026-12-04: 2213 zones, 998 extra pieces before, 418 after; what is left is mostly a zone visited
  // twice with another zone's step between (same colour and name on each piece)
  assert.ok(zones > 1000)
  assert.ok(extra / zones < 0.25, `extra pieces ${String(extra)} of ${String(zones)} zones`)
})
