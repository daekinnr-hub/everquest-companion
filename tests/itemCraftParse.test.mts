// `|playercrafted` shapes the item parser dropped until 2026-12-04 (src/main/itemCraftParse.ts;
// owner: "fix missing things? yes"): the bulletless layout of eleven pages, a bare tradeskill line
// with nothing under it, a no-skill combine named in words with a recipe under it, and yield and
// container lines in their other spellings. Fixtures are the fields as the 2026-12 item cache
// holds them. Then the committed data: each such page has its recipe, and the recipe book makes it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json' with { type: 'json' }
import { parseCraftRecipes } from '../src/main/itemLookupParse'
import { buildItemDbIndex, type ItemDbFile } from '../src/main/itemsDb'
import { buildTradeskillBook } from '../src/main/tradeskillBook'
import { indexBook } from '../src/shared/tradeskillBook'

const CRYSTALLINE_SILK_CLOAK = `[[:Tailoring]] (108)
:'''Yield:''' ''Crystalline Silk Cloak'' x1
:In: [[Deluxe Sewing Kit]], [[Large Sewing Kit]], [[Loom]]
:*1 x [[Cloak Pattern]]
:*1 x [[Silver Thread]]
:*3 x [[Crystalline Silk Swatch]]`

const HALFLING_STOUTERS = `[[Skill Brewing|Brewing]] (135)
:'''Yield: Halfling Stouters x3'''
:In: [[Brew Barrel]]
:: {{SmIcon|1030}} 1 x [[Shotglass]] - (Returned on Failure)
:: {{SmIcon|585}} 1 x [[Vodka]] - Crafted
:: {{SmIcon|1037}} 1 x [[Berries]] - Foraged
:: {{SmIcon|881}} 1 x [[Spices]] - Bought`

const VODKA = `[[Skill Brewing|Brewing]] (135)
:'''Yield:''' [[Vodka]] x1
:In: [[Brew Barrel]]
:: {{SmIcon|704}} 1 x [[Bottle]] - (Returned on Failure)
:: {{SmIcon|828}} 2 x [[Short Beer]]`

const DARK_GREEN_DYE = `* No Skill Combine
** '''Yield: Dark Green Dye''' x1
** In [[Medium Clay Jar]]:
:: {{SmIcon|1075}} 1 x [[Resin]] - Bought
:: {{SmIcon|1156}} 1 x [[Evergreen Extract]] - Crafted`

const WORDS_OF_WEALTH = `* Non-Tradeskill (Trivial: No-Fail)
** '''Yield: Words of Wealth''' x1
** In [[Book of Mischief]]:
:: {{SmIcon|1004}} 1 x [[Words of Wealth: Bottom Left]] - Dropped
:: {{SmIcon|1004}} 1 x [[Words of Wealth: Top Right]] - Dropped`

test('the bulletless layout: the tradeskill line with its trivial in bare parentheses, then `:` yield, container and ingredient lines', () => {
  assert.deepEqual(parseCraftRecipes(CRYSTALLINE_SILK_CLOAK), {
    recipes: [
      {
        tradeskill: ':Tailoring',
        ingredients: [
          { name: 'Cloak Pattern', qty: 1 },
          { name: 'Silver Thread', qty: 1 },
          { name: 'Crystalline Silk Swatch', qty: 3 }
        ],
        trivial: 108,
        yieldItem: 'Crystalline Silk Cloak',
        yieldQty: 1,
        container: 'Deluxe Sewing Kit'
      }
    ]
  })
  const [stouters] = parseCraftRecipes(HALFLING_STOUTERS).recipes
  assert.deepEqual([stouters.tradeskill, stouters.trivial, stouters.yieldItem, stouters.yieldQty, stouters.container], ['Brewing', 135, 'Halfling Stouters', 3, 'Brew Barrel'])
  assert.deepEqual(stouters.ingredients.map((i) => `${String(i.qty)} ${i.name} - ${(i.sources ?? []).join(', ')}`), [
    '1 Shotglass - (Returned on Failure)',
    '1 Vodka - Crafted',
    '1 Berries - Foraged',
    '1 Spices - Bought'
  ])
  const [vodka] = parseCraftRecipes(VODKA).recipes
  assert.deepEqual([vodka.yieldItem, vodka.yieldQty, vodka.ingredients.length], ['Vodka', 1, 2])
})

test('a bare tradeskill line is a recipe even with nothing under it; a bare line naming no tradeskill is prose', () => {
  assert.deepEqual(parseCraftRecipes('[[Fletching]]'), { recipes: [{ tradeskill: 'Fletching', ingredients: [] }] })
  assert.deepEqual(parseCraftRecipes('[[Patchwork Armor]]'), { recipes: [], note: 'Patchwork Armor' })
})

test('a no-skill combine named in words is a recipe when a yield, container or material follows it, and prose when nothing does', () => {
  const [dye] = parseCraftRecipes(DARK_GREEN_DYE).recipes
  assert.deepEqual([dye.tradeskill, dye.trivial, dye.yieldItem, dye.container, dye.ingredients.map((i) => i.name)], [
    'No Skill Combine',
    undefined,
    'Dark Green Dye',
    'Medium Clay Jar',
    ['Resin', 'Evergreen Extract']
  ])
  const [words] = parseCraftRecipes(WORDS_OF_WEALTH).recipes
  assert.deepEqual([words.tradeskill, words.trivial, words.ingredients.length], ['Non-Tradeskill', undefined, 2])
  // Coin of Tash's shape: the words alone state no recipe (the parser's law), so they stay the note.
  assert.deepEqual(parseCraftRecipes('* Non-Tradeskill (Quest)'), { recipes: [], note: 'Non-Tradeskill (Quest)' })
  assert.deepEqual(parseCraftRecipes('* Non-Tradeskill (Intermediate Quest Result)'), { recipes: [], note: 'Non-Tradeskill (Intermediate Quest Result)' })
  // Any other unlinked bullet is prose, as before.
  assert.deepEqual(parseCraftRecipes('* See the quest page'), { recipes: [], note: 'See the quest page' })
})

// The two parenthetical shapes before a source list in the 2026-12 cache: a size (Rebreather) and
// a note (Halas 10lb Meat Pie, and Cream and the four Filleted pages with the same `(returned)`).
const REBREATHER = `* [[Skill Tinkering|Tinkering]] (Trivial: 175)
** '''Yield: Rebreather''' x1
** In: [[Toolboxes]]
:: {{SmIcon|1023}} 1 x [[Aqualung]] - Crafted
:: {{SmIcon|830}} 1 x [[Firewater]] - Crafted
:: {{SmIcon|1136}} 1 x [[Lime Coated Meshing]] - Bought
:: {{SmIcon|906}} 1 x [[Metal Fastening]] - Bought
:: {{SmIcon|550}} 1 x [[Platemail Helm]] (Med) - Bought
:: {{SmIcon|853}} 1 x [[Sharkskin Tubing]] - Bought`

const HALAS_MEAT_PIE = `* [[Baking]] (Trivial: 226)
** '''Yield: Halas 10lb Meat Pie''' x6
** In [[Oven]]:
**: {{SmIcon|514}} 1 x [[Sage Leaf]] - Bought
**: {{SmIcon|1090}} 2 x [[Clump of Dough]] - Crafted
**: {{SmIcon|1013}} 1 x [[Pie Tin]] (returned) - Crafted`

const MITHRIL_ARROW_SHAFTS = `* [[Skill Blacksmithing|Blacksmithing]] (Trivial: 57)
** '''Yield: Mithril Bundled Arrow Shafts''' x2
** In [[Feir\`Dal Forge]]:
:: {{SmIcon|1035}} 1x [[File]] (Not Consumed)
:: {{SmIcon|1151}} 1x [[Arrow Shaft Mold]]`

test('a parenthetical size or note between the link and the source list keeps the source (Rebreather\'s Platemail Helm (Med) - Bought)', () => {
  const rows = (field: string): string[] =>
    parseCraftRecipes(field).recipes[0].ingredients.map((i) => `${String(i.qty)} ${i.name} - ${(i.sources ?? []).join(', ')}`)
  assert.deepEqual(rows(REBREATHER), [
    '1 Aqualung - Crafted',
    '1 Firewater - Crafted',
    '1 Lime Coated Meshing - Bought',
    '1 Metal Fastening - Bought',
    '1 Platemail Helm - Bought',
    '1 Sharkskin Tubing - Bought'
  ])
  assert.deepEqual(rows(HALAS_MEAT_PIE), ['1 Sage Leaf - Bought', '2 Clump of Dough - Crafted', '1 Pie Tin - Crafted'])
  // A note with no source after it states none, as before.
  assert.deepEqual(rows(MITHRIL_ARROW_SHAFTS), ['1 File - ', '1 Arrow Shaft Mold - '])
})

test('COMMITTED DATA: the seven pages with a parenthetical before a source list carry that source', () => {
  const items = buildItemDbIndex(itemsJson as unknown as ItemDbFile)
  const sourceOf = (page: string, ingredient: string): string[] | undefined =>
    items.get(page.toLowerCase())?.craftedBy?.flatMap((r) => r.ingredients).find((i) => i.name === ingredient)?.sources
  assert.deepEqual(sourceOf('Rebreather', 'Platemail Helm'), ['Bought'])
  assert.deepEqual(sourceOf('Halas 10lb Meat Pie', 'Pie Tin'), ['Crafted'])
  assert.deepEqual(sourceOf('Cream', 'Dairy Spoon'), ['Crafted'])
  for (const animal of ['Bear', 'Lion', 'Mammoth', 'Wolf']) assert.deepEqual(sourceOf(`Filleted ${animal}`, 'Filleting Knife'), ['Crafted'])
})

test('yield lines in their other spellings: markup off, a count alone means the item itself, and `In:` names the first container', () => {
  const one = (field: string): Record<string, unknown> => ({ ...parseCraftRecipes(`* [[Blacksmithing]] (Trivial: 21)\n${field}`).recipes[0], ingredients: undefined, tradeskill: undefined, trivial: undefined })
  assert.deepEqual(one("** '''Yield: Gnome Kabobs''' x2"), { ingredients: undefined, tradeskill: undefined, trivial: undefined, yieldItem: 'Gnome Kabobs', yieldQty: 2 })
  assert.equal(one("** '''Yield: '''Apprentice Rune (Azia)''' x1").yieldItem, 'Apprentice Rune (Azia)')
  assert.equal(one("** '''Yield:''' {{SmIcon|1135}} Small Brick of Ore  x1").yieldItem, 'Small Brick of Ore')
  assert.equal(one("** '''Yield: [[Purified Crystal Weapons|Purified Crystal Weapon]] and a Soul Orb'''").yieldItem, 'Purified Crystal Weapon and a Soul Orb')
  const counted = one("** '''Yield: ''' x 10")
  assert.deepEqual([counted.yieldItem, counted.yieldQty], [undefined, 10])
  assert.equal(one("** '''Yield: ''' x").yieldItem, undefined)
  assert.equal(one('** In: [[Toolboxes]]').container, 'Toolboxes')
  assert.equal(one(': In [[Brew Barrel|Brewing Barrel]]:').container, 'Brewing Barrel')
})

test('COMMITTED DATA: every page the parser used to drop a recipe from has it now, and the recipe book makes the item (its recipe icon)', () => {
  const items = buildItemDbIndex(itemsJson as unknown as ItemDbFile)
  const index = indexBook(buildTradeskillBook(items, new Map()))
  const pages = [
    'Crystalline Silk Cloak', 'Crystalline Silk Collar', 'Crystalline Silk Mantle', 'Crystalline Silk Pantaloons',
    'Crystalline Silk Sash', 'Crystalline Silk Sleeves', 'Crystalline Silk Slippers', 'Crystalline Silk Wristbands',
    'Cured Silk Cloak', 'Halfling Stouters', 'Vodka', 'Blessed Guardian Arrows', 'Steel Guardian Arrows',
    'Dark Green Dye', 'Words of Wealth', 'Greenmist Khukri Blade', 'Keg of Brells Blessed Stout'
  ]
  for (const page of pages) {
    const record = items.get(page.toLowerCase())
    assert.ok((record?.craftedBy ?? []).length > 0, `${page} has its recipe`)
    assert.equal(record?.craftedNote, undefined, `${page} keeps no prose note beside its recipe`)
    assert.ok(index.byItem.has(page.toLowerCase()), `${page} is made by a recipe in the book`)
  }
  // The pages that state only a no-skill word keep it as their note (nothing to read).
  assert.equal(items.get('jeweled skull')?.craftedBy, undefined)
})
