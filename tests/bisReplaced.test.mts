// REPLACED ITEMS AND THE "?" ON THE BEST IN SLOT SHEETS (owner, 2026-12-15, the EAR card: Pearly Sarnak Bangle, hover
// "Source not stated"; Next best Pearly Sarnak Bauble "$"): "if we do not know where to get an item, put a ?" (the "$"
// keeps its meaning, tradeable; an item can carry both) and "also it looks like it was replaced?" (the Bauble's page:
// "Replaces [[Pearly Sarnak Bangle]]."). The parse (main/itemReplacedParse.ts), both ends joined (main/itemReplaced.ts),
// the gear row's field, the sheets' gate (bisSheet.bisAdmits) and the "?" rule (planner/sourceText.sourceUnknown).
// Replaced items are removed data, with no switch and no count (owner, 2026-12-15: "we don't need a filter and we never
// want to see replaced items"); the Deity switch keeps its count (`bisHidden`).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import itemsJson from '../src/main/data/items.json'
import { replacementFields } from '../src/main/itemReplacedParse'
import { replacedByIndex, replacedByOf } from '../src/main/itemReplaced'
import { parseItemWikitext } from '../src/main/itemLookupParse'
import type { ItemDbEntry, ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { bisAdmits, buildBisSheet, isReplaced } from '../src/shared/planner/bisSheet'
import { bisHidden } from '../src/shared/planner/bisHidden'
import { defaultBisPrefs, sanitizeBisPrefs } from '../src/renderer/src/features/gear/bisPrefs'
import type { GearRow } from '../src/shared/planner/gear'
import { SOURCE_NOT_STATED, sourceText, sourceUnknown } from '../src/shared/planner/sourceText'
import { playerMarket } from '../src/shared/itemTrade'
import { BOARD_STATS, uniformBoard } from '../src/shared/planner/tierChips'
import { conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'

const page = (notes: string, head = '{{Kunark Era}}\n\n'): string => `${head}<onlyinclude>{{Itempage\n|notes       = ${notes}\n|itemname    = X\n|statsblock  = \nMAGIC ITEM<br>\nSlot: EAR<br>\n}}</onlyinclude>`

test("the parse reads each way the wiki says it, the Bauble edit's own form first", () => {
  assert.deepEqual(replacementFields(page('Replaces [[Pearly Sarnak Bangle]].'), 'Replaces [[Pearly Sarnak Bangle]].'), { replaces: ['Pearly Sarnak Bangle'] })
  const cases: [string, string, object][] = [
    ['Replaced by [[Pearly Sarnak Bauble]].[https://www.project1999.com/forums/showthread.php?t=321978]', '', { replacedBy: ['Pearly Sarnak Bauble'] }],
    ['Pre-nerf version. Replaced with [[Pliable Goo]].', '', { replacedBy: ['Pliable Goo'] }],
    ['Replaced the [[Warding Star]] which no longer drops.', '', { replaces: ['Warding Star'] }],
    ['This item replaced the no longer dropping [[Totem of the Wizened Spirits]].', '', { replaces: ['Totem of the Wizened Spirits'] }],
    ['Interim drop. It replaces {{:Mrylokar\'s Dagger of Blood}} and then is replaced by {{:Mrylokar\'s Dagger of Vengeance}}.', '', { replaces: ["Mrylokar's Dagger of Blood"], replacedBy: ["Mrylokar's Dagger of Vengeance"] }],
    ['Pre-upgrade PoS quest reward.', '{{Delete}} Replaced with Aegis of the Wind in EQL\n\n', { replacedBy: ['Aegis of the Wind'] }],
    ['', '{{Delete}} Replaced by [[Thelvorn, Blade of Light]]\n{{Velious Era}}\n\n', { replacedBy: ['Thelvorn, Blade of Light'] }],
    ["No longer drops? There's an identical item called [[Silverleaf Belt]] that may have replaced it.", '', {}],
    ['Drops in [[Chardok]].', '', {}]
  ]
  for (const [notes, head, want] of cases) assert.deepEqual(replacementFields(page(notes, head), notes), want, notes || head)
  // the item parser carries it, so the scrape and the delta fold it in
  assert.deepEqual(parseItemWikitext('Pearly Sarnak Bauble', page('Replaces [[Pearly Sarnak Bangle]].')).replaces, ['Pearly Sarnak Bangle'])
})

test('either end of a pair marks the old item; the committed data has the Pearly Sarnak pair', () => {
  const items = {
    'talisen, bow of the trailblazer': { page: 'Talisen, Bow of the Trailblazer', replaces: ["Adarra's bow of the Unseen"] },
    "adarra's bow of the unseen": { page: "Adarra's bow of the Unseen" },
    'old ring': { page: 'Old Ring', replacedBy: ['New Ring'] },
    'new ring': { page: 'New Ring', replaces: ['Old Ring'] }
  } as Record<string, ItemDbEntry>
  const idx = replacedByIndex(items)
  assert.deepEqual(replacedByOf(idx, { page: "Adarra's bow of the Unseen" }), ['Talisen, Bow of the Trailblazer'])
  assert.deepEqual(replacedByOf(idx, { page: 'Old Ring' }), ['New Ring'], 'both ends say it: named once')
  assert.deepEqual(replacedByOf(idx, { page: 'New Ring' }), [])
  const committed = replacedByIndex((itemsJson as unknown as ItemDbFile).items)
  assert.deepEqual(replacedByOf(committed, { page: 'Pearly Sarnak Bangle' }), ['Pearly Sarnak Bauble'])
  assert.deepEqual(replacedByOf(committed, { page: 'Pearly Sarnak Bauble' }), [])
})

const ear = (page: string, extra: object = {}): ItemDbEntry =>
  ({ page, stats: { flags: ['Magic Item'], stats: [{ key: 'STA', value: '+10' }], saves: [], effects: [], exaltationSlots: [], extras: [], slot: 'EAR', ac: 2, classes: ['ALL'], races: ['ALL'] }, ...extra }) as unknown as ItemDbEntry

test('the gear row carries replacedBy, and a merchant or forage road for the "?"', () => {
  const file = {
    scrapedAt: '2026-12-15',
    source: 'tests/bisReplaced.test.mts',
    count: 4,
    items: {
      'test bangle': ear('Test Bangle'),
      'test bauble': ear('Test Bauble', { replaces: ['Test Bangle'], dropsFrom: [{ mob: 'Arch Inspector', zone: 'Chardok' }] }),
      'test sold earring': ear('Test Sold Earring', { soldBy: [{ vendor: 'A Merchant' }] }),
      'test foraged earring': ear('Test Foraged Earring', { foraged: ['Everfrost'] })
    }
  } as unknown as ItemDbFile
  const by = new Map(buildGearIndex(file).rows.map((r) => [r.name, r]))
  assert.deepEqual(by.get('Test Bangle')?.replacedBy, ['Test Bauble'])
  assert.equal(by.get('Test Bauble')?.replacedBy, undefined)
  assert.equal(sourceUnknown(by.get('Test Bangle') ?? ({} as GearRow)), true)
  assert.equal(sourceUnknown(by.get('Test Bauble') ?? ({} as GearRow)), false)
  assert.equal(by.get('Test Sold Earring')?.sold, true)
  assert.equal(sourceText(by.get('Test Sold Earring') ?? ({} as GearRow)), 'Sold by a merchant')
  assert.equal(by.get('Test Foraged Earring')?.foraged, true)
  assert.equal(sourceUnknown(by.get('Test Foraged Earring') ?? ({} as GearRow)), false)
})

test('"?" only when nothing is known, the same test as "Source not stated"; the "$" keeps its own rule, and both can show', () => {
  const none = { playerCrafted: false }
  assert.equal(sourceUnknown(none), true)
  assert.equal(sourceText(none), SOURCE_NOT_STATED)
  for (const known of [{ playerCrafted: true }, { playerCrafted: false, rewardedBy: ['A Quest'] }, { playerCrafted: false, dropMobs: ['a mob'], dropZones: [''] }, { playerCrafted: false, wikiSources: [{ mob: 'a mob' }] }, { playerCrafted: false, sold: true as const }, { playerCrafted: false, foraged: true as const }]) {
    assert.equal(sourceUnknown(known), false, JSON.stringify(known))
  }
  assert.equal(sourceText({ playerCrafted: false, dropMobs: ['a mob'], dropZones: [''], dropLevels: ['30'] }), 'a mob (lvl 30)', 'a mob with no zone is still a source')
  // the "$" (tradeable and a mob drops it) is untouched: the Bauble keeps it, the Bangle (No Drop, no drops) has neither
  assert.notEqual(playerMarket(['Magic Item', 'Lore Item'], 1), null)
  assert.equal(playerMarket(['Magic Item', 'No Drop'], 0), null)
})

function row(name: string, over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['EAR'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: [], ...over }
}

function flatModel(): TierModel {
  const conv = conversionsFor([], 60)
  return { conv, melee: { level: 60, classes: [], ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
}

test('a replaced item is off the sheet and its Next best lists unless held, and then only as many copies as held', () => {
  const bangle = row('Pearly Sarnak Bangle', { flags: ['Magic Item', 'No Drop'], stats: { STR: 20 }, replacedBy: ['Pearly Sarnak Bauble'] })
  const bauble = row('Pearly Sarnak Bauble', { flags: ['Magic Item', 'Lore Item'], stats: { STR: 10 } })
  const plain = row('Plain Earring', { stats: { STR: 5 } })
  const gate = { classes: [], deity: null }
  assert.equal(isReplaced(bangle), true)
  assert.equal(bisAdmits(bangle, gate), false)
  assert.equal(bisAdmits(bangle, { ...gate, held: new Map([['pearly sarnak bangle', 1]]) }), true, 'held, it may still show')
  const board = { board: { ...uniformBoard('Off'), STR: 'S' as const }, step: 4, split: false, caps: {} }
  const names = (held?: ReadonlyMap<string, number>): string[] => {
    const s = buildBisSheet({ rows: [bangle, bauble, plain], setup: board, model: flatModel(), classes: [], ...(held === undefined ? {} : { held }) })
    return s.cells.filter((c) => c.cell === 'EAR' || c.cell === 'EAR2').flatMap((c) => [c.pick?.row.name, ...c.runnersUp.map((r) => r.row.name)])
  }
  assert.ok(!names().includes('Pearly Sarnak Bangle'), 'not held: never offered')
  const held = names(new Map([['pearly sarnak bangle', 1]]))
  assert.equal(held.filter((n) => n === 'Pearly Sarnak Bangle').length, 1, 'held once: placed once, not in both ears')
})

test('the cards tag "?" beside "$" and "replaced by X"; Next best rows carry both marks; the Pet Den the same', () => {
  const read = (rel: string): string => readFileSync(join(import.meta.dirname, '../src/renderer/src/features', rel), 'utf8')
  assert.match(read('gear/BisTags.tsx'), /Where to get it is not known/)
  assert.match(read('gear/BisTags.tsx'), /\[tradeTag\(row\), unknownSourceTag\(row, looted\), replacedTag\(row\)\]/)
  assert.match(read('gear/BisCells.tsx'), /badges=\{nameBadges\(r\.row, looted\)\}/)
  assert.match(read('gear/BisCells.tsx'), /tags.push\(...marksOf\(row, looted\)\)/)
  assert.match(read('pets/PetsBis.tsx'), /unknownSourceTag\(cand\.row, looted\), replacedTag\(cand\.row\)/)
})

// 2026-12-16 review of the Pet Den's sheet: no "$" on its cards or Next best rows, "owned, Lore" where Gear says "Lore,
// owned", and Cloak of Treason (worn by the player) tagged both "owned" and "you wear it" where Gear says "worn" alone.
test('the Pet Den tags as Gear does: Lore before owned, the "$" on cards and Next best rows, and "you wear it" never with "owned"', () => {
  const read = (rel: string): string => readFileSync(join(import.meta.dirname, '../src/renderer/src/features', rel), 'utf8')
  const pets = read('pets/PetsBis.tsx')
  assert.match(pets, /\[tradeTag\(cand\.row\), unknownSourceTag\(cand\.row, looted\), replacedTag\(cand\.row\)\]/, 'the card: "$", "?", "replaced by", as Gear\'s marksOf')
  assert.match(pets, /\[n\.pair\?\.twin === true \? TWIN : null, tradeTag\(n\.cand\.row\), unknownSourceTag\(n\.cand\.row, looted\)\]/, 'Next best: "×2", then "$" and "?", as Gear\'s nameBadges')
  assert.match(pets, /tags\.push\(\{ label: 'Lore'[^\n]*\n\s*if \(owned && !cand\.worn\) tags\.push\(ownedTag/, 'Lore, then owned, and not owned when you wear it')
  assert.match(read('gear/BisCells.tsx'), /'Lore'[^\n]*\n[^\n]*\n\s*if \(!worn && held\)/, "Gear's own order, the one the Pet Den follows")
})

// 2026-12-16 review: at 1280 px the deity note wrapped onto its own line led by a stray "·".
test('the Best in slot count line never leads a line with "·": each piece draws its dot, clipped where a line starts', () => {
  const view = readFileSync(join(import.meta.dirname, '../src/renderer/src/features/gear/BisView.tsx'), 'utf8')
  assert.doesNotMatch(view, /testId="bis-deity-hidden" dot/, 'the note carries no leading dot of its own')
  assert.match(view, /<DotLine>\s*<Typography[^>]*data-testid="bis-summary"/, 'the summary and the notes share one dot line')
  assert.match(view, /overflow: 'hidden'[\s\S]{0,200}ml: `-\$\{String\(DOT_PX\)\}px`/, 'the row stands one dot left of its clipping box')
})

test('the item hover and Details say "Replaced by X", once, after the summary', async () => {
  const { itemFlavor } = await import('../src/shared/itemFlavor')
  assert.equal(itemFlavor({ summary: 'Replaces Pearly Sarnak Bangle.' }), 'Replaces Pearly Sarnak Bangle.')
  assert.equal(itemFlavor({ replacedBy: ['Talisen, Bow of the Trailblazer'] }), 'Replaced by Talisen, Bow of the Trailblazer.')
  assert.equal(itemFlavor({ summary: 'Replaced by Pearly Sarnak Bauble.', replacedBy: ['Pearly Sarnak Bauble'] }), 'Replaced by Pearly Sarnak Bauble.', 'not said twice')
  assert.equal(itemFlavor({ summary: 'A pre-nerf ring.', replacedBy: ['New Ring'] }), 'A pre-nerf ring. Replaced by New Ring.')
  assert.equal(itemFlavor(undefined), undefined)
  const read = (rel: string): string => readFileSync(join(import.meta.dirname, '../src/renderer/src', rel), 'utf8')
  for (const f of ['lib/KnownItemTooltip.tsx', 'features/loot/ItemDetailDialog.tsx', 'overlay/feedHoverCards.tsx']) assert.match(read(f), /flavor=\{itemFlavor\(/, f)
})

// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15), except removed data: the Deity switch has its count, replaced
// items have neither switch nor count ("we don't need a filter and we never want to see replaced items").
test('the deity count leaves replaced items out: they are removed, never counted or offered back', () => {
  const bangle = row('Pearly Sarnak Bangle', { flags: ['Magic Item', 'No Drop'], stats: { STR: 20 }, replacedBy: ['Pearly Sarnak Bauble'] })
  const bauble = row('Pearly Sarnak Bauble', { flags: ['Magic Item', 'Lore Item'], stats: { STR: 10 } })
  const veil = row('Veil of Bertox', { stats: { STR: 30 }, deities: ['BERTOXXULOUS'] })
  const both = row('Old Veil', { stats: { STR: 40 }, deities: ['BERTOXXULOUS'], replacedBy: ['Veil of Bertox'] })
  const rows = [bangle, bauble, veil, both]
  const gate = { classes: [], deity: 'CAZIC THULE' }
  assert.deepEqual(bisHidden(rows, gate), { deity: 1 }, 'the replaced Old Veil is not counted: no switch would bring it back')
  assert.deepEqual(bisHidden(rows, { ...gate, deity: null }), { deity: 0 }, 'switch off: nothing hidden by it')
  assert.equal(bisAdmits(bangle, { ...gate, deity: null }), false, 'no gate option lets an unheld replaced item in')
  const read = (rel: string): string => readFileSync(join(import.meta.dirname, '../src/renderer/src/features', rel), 'utf8')
  for (const f of ['gear/BisView.tsx', 'pets/PetsBis.tsx']) assert.doesNotMatch(read(f), /Hide replaced items|replaced-hidden/, f)
})

test('the Deity switch ships on and an older store reads it on', () => {
  assert.equal(defaultBisPrefs().deityOn, true)
  assert.equal(sanitizeBisPrefs({}).deityOn, true)
  assert.equal(sanitizeBisPrefs({ deityOn: false }).deityOn, false)
  assert.equal('replaced' in sanitizeBisPrefs({ replaced: false }), false, 'an older store\'s replaced switch is dropped')
})

// THE "?" AND THE PLAYER'S OWN LOOT (owner, 2026-12-16: WRIST 1 "Bracer of the Witless" showed Lore · owned · ? though he
// had looted it): the loot names where it dropped, so the item is not source-unknown and the hover says where.
test('a looted item with no data source is not "?", and the hover names where it was looted', async () => {
  const { lootedPlaces, lootedWhereText } = await import('../src/shared/droppedBy')
  const bracer = row('Bracer of the Witless', { slots: ['WRIST'] })
  assert.equal(sourceUnknown(bracer), true, 'no data source: "?"')
  const looted = lootedPlaces([
    { ts: 1, item: 'Bracer of the Witless', source: 'Enraged Pawbuster', zone: "Karnor's Castle" },
    { ts: 2, item: 'Bracer of the Witless', source: 'Enraged Pawbuster', zone: "Karnor's Castle" }
  ])
  assert.equal(sourceUnknown(bracer, looted.length > 0), false, 'looted: not "?"')
  assert.equal(lootedWhereText(looted), "Karnor's Castle · Enraged Pawbuster")
  assert.equal(lootedWhereText(lootedPlaces([])), undefined, 'owned but never looted (bought, a reward, a trade): no loot line, "?" stands')
  const read = (rel: string): string => readFileSync(join(import.meta.dirname, '../src/renderer/src/features', rel), 'utf8')
  assert.match(read('gear/BisTags.tsx'), /sourceUnknown\(row, looted\(row\.name\)\)/)
  assert.match(read('gear/BisParts.tsx'), /`\$\{yours\} \(your loot\)`/)
  assert.match(read('pets/PetsBis.tsx'), /badgesOf\(n, at\.looted\)/)
})
