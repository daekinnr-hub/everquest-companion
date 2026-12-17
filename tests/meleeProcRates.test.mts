import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupProcRates, meleeProcRates, petProcRates, spellBladeRate } from '../src/shared/meleeProcRates.ts'
import { EMPTY_ROSTER, type RosterMember } from '../src/shared/roster.ts'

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

test('the picker lists only spell procs recorded in this view, even with a different saved choice', () => {
  const sample = meleeProcRates({
    lanes: [
      { name: 'Blaze', origin: 'spell', count: 10 },
      { name: 'Lifedraw', origin: 'spell', count: 4 },
      { name: 'Finishing Blow', origin: 'aa', count: 8 },
      { name: 'Fire Bolt', origin: 'click', count: 5 },
      { name: 'Lifebite', origin: 'spell', count: 0 }
    ]
  }, 'Spirit Tap')
  assert.deepEqual(sample.spellChoices, ['Blaze', 'Lifedraw'])
  assert.deepEqual(meleeProcRates(undefined, 'Blaze').spellChoices, [])
})

test('before a spell is selected the estimate is unknown and observed procs are available', () => {
  const sample = meleeProcRates({
    spellBladeMeleeSec: 60, ownMeleeSec: 120,
    lanes: [{ name: 'Blaze', origin: 'spell', count: 10, spellBladeCount: 5 }]
  }, '')
  assert.equal(sample.bladeCount, undefined)
  assert.equal(sample.bladePpm, null)
  assert.deepEqual(sample.spellChoices, ['Blaze'])
  assert.equal(sample.rows[0].ppm, 5)
})

test('the character picker and rates use only attributed counts, including personal poison hits', () => {
  const data = {
    ownMeleeSec: 60, spellBladeMeleeSec: 30,
    lanes: [
      { name: 'Concussive Strike', origin: 'poison' as const, count: 9 },
      { name: 'Cobra Venom Strike III', origin: 'spell' as const, count: 6, spellBladeCount: 5 }
    ],
    personalLanes: [{ name: 'Cobra Venom Strike III', origin: 'spell' as const, count: 1, spellBladeCount: 1 }]
  }
  const own = meleeProcRates(data, 'Cobra Venom Strike')
  assert.deepEqual(own.spellChoices, ['Cobra Venom Strike III'])
  assert.deepEqual(own.rows.map((r) => [r.count, r.ppm]), [[1, 1]])
  assert.equal(own.bladePpm, 2)
  assert.deepEqual(meleeProcRates({ ...data, personalLanes: [] }, '').rows, [])
  assert.deepEqual(meleeProcRates({ lanes: [data.lanes[0]] }, '').rows, [])
})

const member = (name: string, stale = false): RosterMember => ({
  key: name.toLowerCase(), name, source: 'joined', sinceTs: 1, lastConfirmedTs: 1, stale
})

test('Group requires current members even on a past fight and gives each player their own clock', () => {
  const roster = { members: [member('Malkil'), member('Former', true), member('Ayla')], seen: true, lastSignalTs: 1 }
  const lanes = [{ name: 'Earthquake', count: 2, origin: 'spell' as const }]
  const data = { groupProcs: [
    { key: 'malkil', meleeSec: 30, lanes },
    { key: 'ayla', meleeSec: 120, lanes },
    { key: 'former', meleeSec: 10, lanes },
    { key: 'nearby', meleeSec: 60, lanes }
  ] }
  assert.deepEqual(groupProcRates(data, roster).map((m) => [m.name, m.rows[0].ppm]), [['Ayla', 1], ['Malkil', 4]])
  assert.deepEqual(groupProcRates(data, EMPTY_ROSTER), [])
  assert.deepEqual(groupProcRates(data, { ...roster, members: [] }), [])
  assert.deepEqual(groupProcRates(data, undefined), [])
})

test('Pets keeps each pet’s clock and owner separate, even for identical names and spells', () => {
  const roster = { ...EMPTY_ROSTER, members: [member('Ayla'), member('Former', true)], seen: true }
  const lanes = [{ name: 'Lifedraw', count: 2, origin: 'spell' as const }]
  const data = {
    ownMeleeSec: 120, personalLanes: [],
    groupProcs: [{ key: 'ayla', meleeSec: 90, lanes: [] }],
    petProcs: [
      { key: 'ally-1', name: 'Kasobtik', ownerKey: 'ayla', meleeSec: 30, lanes },
      { key: 'own-1', name: 'Kasobtik', ownerKey: 'you', meleeSec: 60, lanes },
      { key: 'ally-2', name: 'Zarartik', ownerKey: 'former', meleeSec: 10, lanes },
      { key: 'ally-3', name: 'Vebarn', ownerKey: 'nearby', meleeSec: 30, lanes }
    ]
  }
  assert.deepEqual(petProcRates(data, roster).map((p) => [p.key, p.owner, p.name, p.rows[0].ppm]), [
    ['own-1', 'You', 'Kasobtik', 2], ['ally-1', 'Ayla', 'Kasobtik', 4]
  ])
  assert.deepEqual(petProcRates(data).map((p) => p.key), ['own-1'])
  assert.deepEqual(petProcRates(data, EMPTY_ROSTER).map((p) => p.key), ['own-1'])
  assert.deepEqual(groupProcRates(data, roster), [])
  assert.deepEqual(meleeProcRates(data, '').spellChoices, [])
})

test('Pets distinguishes no pet activity, melee without procs, and procs without measurable melee time', () => {
  assert.deepEqual(petProcRates(), [])
  assert.deepEqual(petProcRates({}), [])
  const pets = petProcRates({ petProcs: [
    { key: 'a', name: 'Jeber', ownerKey: 'you', meleeSec: 60, lanes: [] },
    { key: 'b', name: 'Zarartik', ownerKey: 'you', meleeSec: 0, lanes: [
      { name: 'Puma Maw V', count: 3, origin: 'spell' },
      { name: 'Cobra Venom Strike III', count: 4, origin: 'poison' },
      { name: 'Fire Bolt', count: 2, origin: 'click' }
    ] }
  ] })
  assert.deepEqual(pets.map((p) => [p.key, p.meleeSec, p.rows.map((r) => [r.name, r.count, r.ppm])]), [
    ['a', 60, []], ['b', 0, [['Puma Maw V', 3, null]]]
  ])
})
