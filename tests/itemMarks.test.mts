// The list-row marks (2026-10-10): what a loot row needs about an item, read off the committed DB
// in one batched call instead of a full knowledge record per row. Pins the fold from a record to
// its marks, the notability rule on marks, and that the shipped DB answers a known item.
import test from 'node:test'
import assert from 'node:assert/strict'
import { isNotableKnowledge, isNotableMarks, marksOf, type ItemMarks } from '../src/shared/itemKnowledge.ts'
import { buildItemDbIndex, itemKey, knowledgeFromDb } from '../src/main/itemsDb.ts'
import { fetchItemMarks, itemMarksOf, requestItemMarks } from '../src/renderer/src/lib/itemMarks.ts'
import type { ItemDbFile, ItemKnowledge, LootEvent } from '../src/shared/types.ts'
import { buildDropRows } from '../src/renderer/src/features/overview/overviewData.ts'
import itemsJson from '../src/main/data/items.json' with { type: 'json' }

const record = (over: Partial<ItemKnowledge>): Omit<ItemKnowledge, 'cached'> => ({
  name: 'x',
  lore: false,
  quest: false,
  questUses: [],
  ...over
})

test('marksOf keeps the icon, reduces the lists to counts, and names the quests and tradeskills once each', () => {
  const m = marksOf(
    record({
      iconId: 804,
      lore: true,
      questUses: [
        { quest: 'A', page: 'A', source: 'wiki' },
        { quest: 'A', source: 'quests', role: 'required' }
      ],
      recipes: [{ recipe: 'R', tradeskill: 'Baking' }, { recipe: 'S', tradeskill: 'Baking' }, { recipe: 'T' }],
      craftedBy: [{ tradeskill: 'Jewelry Making', ingredients: [] }],
      stats: { flags: ['Magic Item', 'No Drop'], stats: [], saves: [], effects: [], exaltationSlots: [], extras: [] }
    })
  )
  // `madeBy` (the Tradeskills links, 2026-11-20): the tradeskills of the item's OWN recipes only.
  assert.deepEqual(m, { iconId: 804, lore: true, quest: false, questUses: 2, quests: ['A'], recipes: 3, tradeskills: ['Baking', 'Jewelcrafting'], madeBy: ['Jewelcrafting'], noTrade: true })
  assert.deepEqual(marksOf(record({})), { lore: false, quest: false, questUses: 0, quests: [], recipes: 0, tradeskills: [], noTrade: false })
})

test('madeBy names what makes the item, once each in first-named order, and is absent when nothing does', () => {
  const made = marksOf(
    record({
      recipes: [{ recipe: 'R', tradeskill: 'Baking' }],
      craftedBy: [
        { tradeskill: 'Jewelry Making', ingredients: [] },
        { tradeskill: 'Jewelcrafting', ingredients: [] },
        { tradeskill: 'Non-Tradeskill', ingredients: [] },
        { tradeskill: 'Tailoring', ingredients: [] }
      ]
    })
  )
  assert.deepEqual(made.madeBy, ['Jewelcrafting', 'Tailoring'], 'two spellings fold to one; a word that names no tradeskill is left out')
  assert.deepEqual(made.tradeskills, ['Baking', 'Jewelcrafting', 'Tailoring'], 'the wider list still holds what it is used in')
  // An ingredient that nothing makes: used in a tradeskill, made by none.
  assert.equal('madeBy' in marksOf(record({ recipes: [{ recipe: 'R', tradeskill: 'Baking' }] })), false)
  assert.equal('madeBy' in marksOf(record({ craftedBy: [{ tradeskill: 'Non-Tradeskill', ingredients: [] }] })), false)
})

test('crafted is the page\'s own recipe flag, and absent otherwise', () => {
  assert.equal(marksOf(record({ playerCrafted: true })).crafted, true)
  assert.equal('crafted' in marksOf(record({ playerCrafted: false })), false)
  assert.equal('crafted' in marksOf(record({})), false)
})

test('notability on marks is the same rule as on records', () => {
  for (const over of [{}, { lore: true }, { quest: true }, { questUses: [{ quest: 'A', page: 'A', source: 'wiki' as const }] }, { recipes: [{ recipe: 'R' }] }]) {
    const k = record(over)
    assert.equal(isNotableMarks(marksOf(k)), isNotableKnowledge({ ...k, cached: true }), JSON.stringify(over))
  }
})

test('the shipped DB answers a known item with its icon', () => {
  const index = buildItemDbIndex(itemsJson as unknown as ItemDbFile)
  const entry = index.get('bone chips')
  assert.ok(entry, 'bone chips is in the DB')
  const m = marksOf(knowledgeFromDb(entry))
  assert.equal(m.iconId, 804)
  assert.equal(m.noTrade, false)
})

/** A `window.eq` whose `itemMarks` answers off the shipped DB the way main does (by `itemKey`,
 *  which folds a ` +N` tier onto its base), recording every batch it is asked. */
function dbBridge(): string[][] {
  const index = buildItemDbIndex(itemsJson as unknown as ItemDbFile)
  const asked: string[][] = []
  const eq = {
    itemMarks(names: readonly string[]): Promise<Record<string, ItemMarks>> {
      asked.push([...names])
      const out: Record<string, ItemMarks> = {}
      for (const n of names) {
        const entry = index.get(itemKey(n))
        if (entry) out[n] = marksOf(knowledgeFromDb(entry))
      }
      return Promise.resolve(out)
    }
  }
  ;(globalThis as unknown as { window: unknown }).window = { eq }
  return asked
}

test('a non-notable item the probe asked for reads back with its icon, synchronously', async () => {
  // The notable-pickups probe asks `fetchItemMarks` for every recent item and fetches a record
  // only for the notable ones; the Overview's rows take the icon off the store by name, so an
  // ordinary drop (a potion: no lore, no quest) must be readable there with its id once the
  // batch lands (owner, 2026-10-12: the Recent drops card showed Arrow without one).
  const asked = dbBridge()
  const name = '10 Dose Adrenaline Tap'
  assert.equal(itemMarksOf(name), undefined, 'nothing is known before the batch')
  const got = await fetchItemMarks([name, 'Not An Item'])
  assert.equal(isNotableMarks(got[name]), false, 'ordinary: the probe fetches no record for it')
  assert.equal(itemMarksOf(name)?.iconId, 697)
  assert.equal(itemMarksOf('Not An Item'), undefined)
  assert.deepEqual(asked, [[name, 'Not An Item']], 'one batch, asked once')
  // A second ask of the same names is answered off the store, not main.
  await fetchItemMarks([name])
  assert.equal(asked.length, 1)
})

test('a `+N` tier the probe never sent still gets its icon once the surface asks its own spelling', async () => {
  // The probe sends ONE spelling per counting key (`Arrow +1` and `Arrow` fold to `arrow`) and
  // the store keys by raw name, so the Overview asks for the raw names of the rows it shows, as
  // every mounted Loot row does (owner, 2026-10-12: `Arrow +1` iconless beside an iconed `Arrow`).
  const asked = dbBridge()
  await fetchItemMarks(['Arrow']) // what the probe sent
  const history: LootEvent[] = [
    { ts: 1, item: 'Arrow' },
    { ts: 2, item: 'Arrow +1' }
  ]
  const iconOf = (item: string): number | undefined => itemMarksOf(item)?.iconId
  const before = buildDropRows(history, new Set(), new Map(), iconOf)
  assert.equal(before[1].iconId, 598)
  assert.equal(before[0].iconId, undefined, 'the tier was never asked, so the store has nothing')
  // The surface's own ask: only the spelling the store lacks goes to main.
  await fetchItemMarks(['Arrow', 'Arrow +1'])
  assert.deepEqual(asked, [['Arrow'], ['Arrow +1']])
  const after = buildDropRows(history, new Set(), new Map(), iconOf)
  assert.deepEqual(
    after.map((r) => [r.item, r.iconId]),
    [
      ['Arrow +1', 598],
      ['Arrow', 598]
    ]
  )
})

const LORE: ItemMarks = { lore: true, quest: false, questUses: 0, quests: [], recipes: 0, tradeskills: [], noTrade: false }

/** A `window.eq` whose `itemMarks` calls every name lore, recording every batch it is asked. */
function loreBridge(): string[][] {
  const asked: string[][] = []
  const eq = {
    itemMarks(names: readonly string[]): Promise<Record<string, ItemMarks>> {
      asked.push([...names])
      return Promise.resolve(Object.fromEntries(names.map((n) => [n, LORE])))
    }
  }
  ;(globalThis as unknown as { window: unknown }).window = { eq }
  return asked
}

test('a probe waits for a name a row already asked for, instead of reading it as unknown', async () => {
  // A mounted Loot row asks first: React runs the row's effect before the Loot view's probe in
  // the same commit. The row's placeholder used to read as "answered, unknown", so the probe
  // resolved empty at once and a lore or quest pickup never got its Notable pickups callout.
  const asked = loreBridge()
  const name = 'Row First Lore Idol'
  requestItemMarks(name) // the row: its batch goes to main 30 ms on
  const got = await fetchItemMarks([name]) // the probe, in the same tick
  assert.ok(got[name], 'the probe has the marks the row asked for')
  assert.equal(isNotableMarks(got[name]), true)
  assert.deepEqual(asked, [[name]], 'main was asked once, by the row batch')
})

test('a probe with its own names to send still waits for the ones a row asked for', async () => {
  const asked = loreBridge()
  const rowName = 'Row First Lore Totem'
  const probeName = 'Probe Only Lore Totem'
  requestItemMarks(rowName)
  const got = await fetchItemMarks([rowName, probeName])
  assert.deepEqual(Object.keys(got).sort(), [probeName, rowName].sort())
  assert.deepEqual(asked, [[probeName], [rowName]], 'the probe sends only what nobody asked for yet')
})

test('two probes for one name both get its marks, from one ask', async () => {
  const asked = loreBridge()
  const name = 'Twice Probed Lore Ring'
  const [first, second] = await Promise.all([fetchItemMarks([name]), fetchItemMarks([name])])
  assert.ok(first[name])
  assert.ok(second[name], 'the second probe waited for the first one\'s answer')
  assert.deepEqual(asked, [[name]])
})

test('a probe waiting on a row batch that fails resolves empty, and does not hang', async () => {
  const eq = { itemMarks: (): Promise<Record<string, ItemMarks>> => Promise.reject(new Error('main is gone')) }
  ;(globalThis as unknown as { window: unknown }).window = { eq }
  const name = 'Row First Failed Idol'
  requestItemMarks(name)
  assert.deepEqual(await fetchItemMarks([name]), {})
  assert.equal(itemMarksOf(name), undefined)
})

test('the settled read tells an item the DB does not know from one still on its way (the Loot Era chip)', async () => {
  const { itemMarksSettled } = await import('../src/renderer/src/lib/itemMarks.ts')
  const { marksReleases, releaseRowFilter } = await import('../src/shared/itemEra.ts')
  const { eraView } = await import('../src/shared/eraView.ts')
  dbBridge()
  const unknown = 'Settled Unknown Trinket'
  assert.equal(itemMarksSettled(unknown), undefined, 'never asked: pending')
  requestItemMarks(unknown)
  assert.equal(itemMarksSettled(unknown), undefined, 'asked, not answered: still pending')
  await fetchItemMarks([unknown, 'Bone Chips'])
  assert.equal(itemMarksSettled(unknown), null, 'answered: the DB does not know it')
  assert.ok(itemMarksSettled('Bone Chips'))
  // Kunark unticked, Unknown era ticked: the unknown item stays, a pending one waits.
  const inEra = releaseRowFilter(eraView(false, ['kunark']), (item) => marksReleases(itemMarksSettled(item)))!
  assert.equal(inEra(unknown), true, 'settled unknown is the Unknown era, which is ticked')
  assert.equal(inEra('Never Asked Thing'), false, 'pending stays out until it lands')
  assert.deepEqual(marksReleases(null), [])
  assert.equal(marksReleases(undefined), undefined)
})

test("main's item marks read layer 3's opening step, as the Gear tab does (one release per item on both tabs)", async () => {
  const { itemMarks } = await import('../src/main/itemLookup.ts')
  const { eraDerivations } = await import('../src/main/planner/indexCurrent.ts')
  const { readCorpus } = await import('../src/main/data/corpusFiles.ts')
  const { expansionOfEra } = await import('../src/shared/planner/era.ts')
  const file = readCorpus('items') as ItemDbFile
  itemMarks(['Bone Chips']) // its first ask loads what the era scope reads, which may move it: take the map after
  const opens = (eraDerivations() as unknown as { opens: ReadonlyMap<string, string> }).opens
  const pages = new Map(Object.values(file.items ?? {}).map((e) => [itemKey(e.page), e]))
  // By the item's own page: a name two pages share (an `|itemname` alias) is the name's page's answer on the Loot tab.
  const sample = [...opens].map(([k, era]) => ({ k, name: pages.get(k)?.name ?? pages.get(k)?.page ?? k, era })).filter((s) => itemKey(s.name) === s.k).slice(0, 200)
  assert.ok(sample.length > 0, 'the corpus has items only layer 3 places')
  const marks = itemMarks(sample.map((s) => s.name))
  const missing = sample.filter((s) => marks[s.name] !== undefined && !(marks[s.name].releases ?? []).includes(expansionOfEra(s.era as never)!))
  assert.deepEqual(missing.slice(0, 5), [])
})
