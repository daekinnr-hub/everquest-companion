// A quest from a later-era zone stays out of era whatever its banner says (2026-12-12, a tester's
// report relayed by the owner). Essence Lens Quest starts in Western Wastes, a Velious zone. At
// community-0.1.71 the wiki bannered the Essence Lens item Kunark, and Best in slot picked it while
// the server was on Kunark; the quest page is still bannered Kunark in quests.json, so the Quests tab
// counted the quest and its rewards in era. These pin both the quest rule (`questStartsLater`, read
// by `planner/era.ts questOutOfEra` and `questEra.ts questOutOfEra`) and the item verdict
// (`eraDerive.deriveEra`'s `overTag`, read by `plannerData.donorEra`), with the tags forced to an
// earlier era so a mis-tag cannot put either back in.

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { itemKey, type ItemDbEntry, type ItemDbFile } from '../src/main/itemsDb'
import { deriveEra } from '../src/main/planner/eraDerive'
import { questOutOfEra, questStartsLater } from '../src/shared/planner/era'
import { questOutOfEra as sharedQuestOutOfEra } from '../src/shared/questEra'
import { currentEra, setEraClock, setExpansionPrefs } from '../src/shared/eraScope'
import { setMet } from '../src/shared/metInLog'
import { donorEra } from '../src/renderer/src/features/planner/plannerData'
import type { QuestData, QuestEntry } from '../src/shared/types'

const DEC_12 = new Date(2026, 11, 12, 12, 0, 0)

before(() => {
  setEraClock(() => new Date(DEC_12.getTime()))
  setExpansionPrefs({ excluded: [] })
})
after(() => {
  setMet('zones', [])
  setMet('items', [])
  setEraClock(null)
})

const file = itemsJson as unknown as ItemDbFile
const corpus = new Map<string, ItemDbEntry>(Object.values(file.items).map((e) => [itemKey(e.page), e]))
const quests = (questsJson as unknown as QuestData).quests

function quest(name: string): QuestEntry {
  const found = quests.find((q) => q.name === name)
  assert.ok(found, `${name} is in the quest catalog`)
  return found
}

test('the server is on Kunark for these', () => {
  assert.equal(currentEra(), 'kunark')
})

test('Essence Lens Quest is out of era on Kunark, with its banner as it is and forced to Kunark or Classic', () => {
  const q = quest('Essence Lens Quest')
  assert.equal(q.startZone, 'Western Wastes')
  for (const eraTag of [q.eraTag, 'Kunark', 'Classic', undefined]) {
    const forced = { ...q, eraTag }
    assert.equal(questOutOfEra(forced), true, `era.ts, tag ${String(eraTag)}`)
    assert.equal(sharedQuestOutOfEra(forced), true, `questEra.ts, tag ${String(eraTag)}`)
  }
  assert.equal(questStartsLater(q, 'velious'), false, 'in once the server opens Velious')
})

test('a start zone the log entered stays in, and early or register-in start zones are untouched', () => {
  setMet('zones', ['Western Wastes'])
  try {
    assert.equal(questOutOfEra({ eraTag: 'Kunark', startZone: 'Western Wastes' }), false, 'the log outranks the table')
  } finally {
    setMet('zones', [])
  }
  assert.equal(questOutOfEra({ eraTag: 'Classic', startZone: 'North Qeynos' }), false)
  assert.equal(questOutOfEra({ eraTag: 'Kunark', startZone: 'East Cabilis' }), false, 'a Kunark city on Kunark')
  assert.equal(questOutOfEra({ eraTag: 'Classic', startZone: 'Hub Of Nowhere' }), false, 'a zone the table does not know says nothing')
  // Bucketed velious in the zone table for their drops, but the wiki's register calls both in.
  assert.equal(questOutOfEra(quest('Catman Alliance')), false, 'The Warrens')
  assert.equal(questOutOfEra(quest('Yuio\'s Illness')), false, 'Stonebrunt Mountains')
  // A Classic-bannered quest whose giver stands in Kael Drakkel is the same mis-tag.
  assert.equal(questOutOfEra(quest('Mask of War Quest')), true, 'Kael Drakkel')
})

test('the Essence Lens item stays out of era on Kunark, even bannered Kunark as at community-0.1.71', () => {
  const lens = corpus.get('essence lens')
  assert.ok(lens, 'the corpus has the Essence Lens page')
  for (const eraTag of [lens.eraTag, 'Kunark', 'Classic']) {
    const entry: ItemDbEntry = { ...lens, eraTag }
    const derived = deriveEra(entry, corpus)
    assert.ok(derived, `a derivation, tag ${String(eraTag)}`)
    assert.equal(derived.verdict, 'out-of-era')
    assert.equal(derived.basis, 'quest')
    assert.equal(derived.detail, 'Western Wastes')
    assert.equal(derived.overTag, true, 'quests are its only way in')
    const verdict = donorEra({ key: 'essence lens', eraTag, eraDerived: derived }).verdict
    assert.equal(verdict, 'out-of-era', `donorEra, tag ${String(eraTag)}`)
  }
})

test('an overTag edge never outranks a drop zone, and the log still outranks it', () => {
  const derived = { basis: 'quest', verdict: 'out-of-era', target: 'Essence Lens Quest', detail: 'Western Wastes', overTag: true } as const
  const zoned = donorEra({ key: 'a dropped lens', eraTag: 'Kunark', eraDerived: derived, zones: ['North Qeynos'] })
  assert.equal(zoned.verdict, 'in-era', 'a drop zone you can walk to wins')
  setMet('items', ['a looted lens'])
  try {
    assert.equal(donorEra({ key: 'a looted lens', eraTag: 'Kunark', eraDerived: derived }).verdict, 'in-era')
  } finally {
    setMet('items', [])
  }
})

test("a start zone the log entered takes the overTag edge back, as the Quests tab's rule does (main never sees the log)", () => {
  // Main builds the edge with no log behind it (indexCurrent.ts: main feeds no log evidence), so the renderer,
  // which holds the met zones, is where `questStartsLater`'s "a zone the log entered stays in" is honoured.
  const derived = { basis: 'quest', verdict: 'out-of-era', target: 'Essence Lens Quest', detail: 'Western Wastes', overTag: true } as const
  assert.equal(donorEra({ key: 'a met lens', eraTag: 'Kunark', eraDerived: derived }).verdict, 'out-of-era')
  setMet('zones', ['Western Wastes'])
  try {
    assert.equal(donorEra({ key: 'a met lens', eraTag: 'Kunark', eraDerived: derived }).verdict, 'in-era', 'the banner speaks again')
  } finally {
    setMet('zones', [])
  }
})
