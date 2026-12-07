import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CategoryView, DamageCategory, MissBreakdown, SourceKind } from '../src/shared/combat.ts'
import { formatSwingText, swingRow, swingRows } from '../src/shared/combatSwingRows.ts'

function category(category: DamageCategory, hits: number): CategoryView {
  return { category, hits, total: hits, pct: 0, crits: 0, critPct: 0, max: 1, resists: 0, resistPct: 0, skills: [] }
}

function source([id, name, kind]: [string, string, SourceKind], categories: CategoryView[], outcomes: Partial<MissBreakdown> = {}) {
  return { id, name, kind, categories, ambiguousHits: 0, missBreakdown: { miss: 0, dodge: 0, parry: 0, riposte: 0, block: 0, absorb: 0, ...outcomes } }
}

test('physical hits include Slay once and exclude spells, DoTs and damage shields', () => {
  const actor = source(['you', 'You', 'you'], [
    category('melee', 4), category('slay', 1), category('spell', 20), category('dot', 7), category('ds', 22)
  ], { miss: 2, dodge: 1, parry: 2, riposte: 3, block: 4, absorb: 5 })
  const row = swingRow(actor)
  assert.equal(row.legacy, true)
  assert.deepEqual([row.hits, row.misses, row.defended, row.swings, row.hitRate], [5, 2, 15, 22, '22.7%'])
  assert.equal(row.detail, '1 dodged · 2 parried · 3 riposted · 4 blocked · 5 absorbed')
})

test('pet swings stay separate from the owner and a second pet with the same name', () => {
  const rows = [
    source(['you', 'You', 'you'], [category('melee', 1)]),
    source(['pet:1', 'Skelly', 'pet'], [], { miss: 3, block: 1 }),
    source(['pet:2', 'Skelly', 'pet'], [category('melee', 2)])
  ].map((s, i) => ({ ...s, meleeSwings: { ...s.missBreakdown, hits: [1, 0, 2][i], invulnerable: 0 } }))
  assert.deepEqual(rows.map(swingRow).map((r) => [r.id, r.role, r.hitRate]), [
    ['you', 'Player', '100.0%'], ['pet:1', 'Your pet', '0.0%'], ['pet:2', 'Your pet', '100.0%']
  ])
  const copy = formatSwingText('Test fight', rows)
  assert.match(copy, /Skelly \(Your pet\)\t4\t0\t3\t1\t0\.0%\t1 blocked/)
  assert.match(copy, /Skelly \(Your pet\)\t2\t2\t0\t0\t100\.0%/)
})

test('new engine totals exclude archery on both outcomes and preserve invulnerability as its own defense', () => {
  const older = source(['pet:1', 'Skelly', 'pet'], [category('melee', 14), category('slay', 1)], { miss: 9 })
  const actor = { ...older, meleeSwings: { ...older.missBreakdown, hits: 4, miss: 1, invulnerable: 3 } }
  const row = swingRow(actor)
  assert.equal(row.legacy, false)
  assert.deepEqual([row.swings, row.hits, row.misses, row.defended, row.hitRate], [8, 4, 1, 3, '50.0%'])
  assert.equal(row.detail, '3 invulnerable')
  assert.doesNotMatch(formatSwingText('New', [actor]), /Legacy/)
  assert.match(formatSwingText('Old', [older]), /Legacy estimate/)
})

test('a spell-only source has no physical accuracy denominator', () => {
  const actor = source(['member:spells', 'Caster', 'other'], [category('spell', 8)])
  const row = swingRow(actor)
  assert.equal(row.swings, 0)
  assert.equal(row.hitRate, '—')
  assert.equal(row.role, 'Other combatant')
})

test('Overall pools the six confirmed warder lifetimes and preserves per-fight rows', () => {
  const results = [
    [194, 192, 8, 8, 3], [184, 163, 7, 8, 0], [155, 84, 3, 5, 0],
    [128, 140, 5, 4, 0], [139, 120, 4, 10, 0], [3, 5, 0, 0, 0]
  ]
  const name = 'Bullets\'s warder'
  const warders = results.map(([hits, miss, dodge, parry, absorb], i) => {
    const base = source([`pet:bullets's warder#${i + 1}`, name, 'pet'], [], { miss, dodge, parry, absorb })
    return { ...base, ownSummonedWarder: true, meleeSwings: { ...base.missBreakdown, hits, invulnerable: 0 } }
  })
  const self = source(['you', 'You', 'you'], [])
  const unknown = source(['member:warder', name, 'other'], [])
  const charm = source(['pet:soldier#1', 'Soldier of V Zher', 'pet'], [])
  const ally = source(['allypet:someone:warder', 'Pet (warder) - Someone', 'allyPet'], [])
  const sources = [self, warders[0], unknown, charm, ally, ...warders.slice(1)]
  const rows = swingRows(sources, 'zone')
  assert.deepEqual(rows.map(r => r.id), ['you', 'warder:you', unknown.id, charm.id, ally.id])
  assert.deepEqual([rows[1].swings, rows[1].hits, rows[1].misses, rows[1].defended, rows[1].hitRate],
    [1572, 803, 704, 65, '51.1%'])
  assert.equal(rows[1].detail, '27 dodged · 35 parried · 3 absorbed')
  assert.equal(rows[1].legacy, false)
  assert.deepEqual(swingRows(sources, 'fight').map(r => r.id), sources.map(s => s.id))
  assert.match(formatSwingText('Zone', sources, 'zone'), /Your pet\)\t1572\t803\t704\t65\t51\.1%/)
  assert.equal(warders[0].meleeSwings.hits, 194)
})

test('legacy estimates and ambiguity stay visible; labels alone never grant a grouping key', () => {
  const base = source(['pet:bullets#1', 'Bullets\'s warder', 'pet'], [category('melee', 3)], { parry: 1 })
  const legacy = { ...base, ownSummonedWarder: true, ambiguousHits: 1 }
  const fresh = { ...legacy, id: 'pet:bullets#2', ambiguousHits: 0,
    meleeSwings: { ...base.missBreakdown, parry: 0, hits: 1, invulnerable: 2 } }
  const rows = swingRows([base, legacy, fresh], 'zone')
  assert.deepEqual(rows.map(r => r.id), [base.id, 'warder:you'])
  assert.equal(rows[1].legacy, true)
  assert.equal(rows[1].hitRate, '57.1%')
  assert.equal(rows[1].detail, '1 parried · 2 invulnerable · Pet name has ambiguous matches')
})
