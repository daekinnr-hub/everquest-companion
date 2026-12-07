import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meleeProcRates, spellBladeRate } from '../src/shared/meleeProcRates.ts'

test('Spell Blade uses only eligible firings and melee time, while Puma and all spells use total melee time', () => {
  const result = meleeProcRates({
    ownMeleeSec: 120, spellBladeMeleeSec: 60,
    lanes: [
      { name: 'Spirit Tap VII', origin: 'spell', count: 12, spellBladeCount: 9 },
      { name: 'Puma Maw V', origin: 'spell', count: 20, spellBladeCount: 4 },
      { name: 'Fire Bolt', origin: 'click', count: 4 }
    ]
  }, 'Spirit Tap')
  assert.equal(result.bladeCount, 9)
  assert.equal(result.bladePpm, 9)
  assert.deepEqual(result.rows.map(({ name, ppm }) => [name, ppm]), [['Puma Maw V', 10], ['Spirit Tap VII', 6]])
})

test('an eligible sample without a proc shows zero; missing exposure and older builds have no rate', () => {
  assert.equal(meleeProcRates({ lanes: [], spellBladeMeleeSec: 20 }, 'Spirit Tap').bladePpm, 0)
  assert.equal(meleeProcRates({ lanes: [], spellBladeMeleeSec: 0 }, 'Spirit Tap').bladePpm, null)
  const legacy = meleeProcRates({ lanes: [{ name: 'Spirit Tap', origin: 'spell', count: 3 }] }, 'Spirit Tap')
  assert.equal(legacy.bladeCount, undefined)
  assert.equal(legacy.bladePpm, null)
  assert.equal(legacy.rows[0].ppm, null)
})

test('the Swings strip and Procs summary use the same selection and estimate', () => {
  const data = { spellBladeMeleeSec: 120, lanes: [
    { name: 'Spirit Tap VII', origin: 'spell' as const, count: 15, spellBladeCount: 12 }
  ] }
  const { bladeCount, bladePpm } = meleeProcRates(data, 'Spirit Tap')
  assert.deepEqual(spellBladeRate(data, 'Spirit Tap VII'), { bladeCount, bladePpm })
  assert.equal(bladePpm, 6)
  assert.equal(spellBladeRate(data, 'Siphon Life').bladePpm, 0)
})
