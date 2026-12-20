/**
 * THE LOOT ITEM PAGE (owner, 2026-12-16, off the clickable mockup; requirements/item-page.md), in a hidden window. The lists
 * are worked out in shared/itemPage.ts (tests/itemPage.test.mts); what only the window proves, over loot, kills and an
 * inventory export this spec writes itself:
 *
 *   1. who drops it is one list: the mobs looted from, the Reward Chest, then the wiki's, the later expansion last; its two
 *      joined choices narrow and reorder it, and "Show all N" opens it;
 *   2. what it is for: five quests and five recipes, the rest behind "Show all N", a Velious quest last and labelled;
 *   3. you have N and where, from the export; sold by, said plainly when the wiki names nobody;
 *   4. a link opens the right place and Back returns to the page as it was: a mob, a zone's map, a quest, a merchant, another
 *      item in place;
 *   5. an item nobody looted and one the wiki does not know read as deliberate pages;
 *   6. the Mobs tab's dialog is the same page, and its Open in Loot goes there;
 *   7. nothing sticks out sideways at 1280 and 900 px;
 *   8. a copy looted after the export counts, live; cut to a zone, a mob that dropped it elsewhere says so, never "none".
 *
 * Run: `npm run test:e2e -- item-page`. EQ_E2E_SHOTS=<dir> keeps pictures.
 */
import { appendFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow, resizeMainWindow } from './appWindow.mjs'
import { launchOnFixture, stageFixture, stamp } from './logFixture.mjs'
import { shootWindow } from './windowShot.mjs'

const id = (s: string): string => `[data-testid="${s}"]`
const ROW = id('item-dropper')

/** A gem with quests, recipes, wiki droppers of later expansions and no merchant. */
const GEM = 'Jacinth'
const UNKNOWN = 'Test Thing Nobody Wrote Down'

const loot = (item: string, mob: string): string => `--You have looted a ${item} from ${mob} corpse.--`
const slain = (mob: string, n: number): string[] => Array.from({ length: n }, () => `You have slain ${mob}!`)

const LINES = [
  'You have gained a level! Welcome to level 55!',
  'You have entered Crushbone.',
  loot(GEM, 'an orc taskmaster'),
  ...slain('a forsaken revenant', 1),
  'You have entered The Plane of Hate.',
  ...slain('a forsaken revenant', 11),
  loot(GEM, 'a forsaken revenant'),
  ...slain('a spite golem', 19),
  loot(GEM, 'a spite golem'),
  ...slain('a spite golem', 1),
  loot(GEM, 'a spite golem'),
  ...slain('a repulsive rat', 3),
  loot(GEM, 'a kiraikuei'),
  loot(GEM, 'a loathling lich'),
  loot(GEM, 'an ire ghast'),
  loot(GEM, 'a haunted chest'),
  `You looted a ${GEM} from Reward Chest and stored it in your tradeskill depot`,
  loot(GEM, 'an ashenbone drake'),
  loot(GEM, 'a scorn banshee'),
  loot('Bone Chips', 'a forsaken revenant'),
  loot('Ruby', 'a forsaken revenant'),
  loot('Bronze Long Sword +2', 'a bandit'),
  loot('Bronze Long Sword', 'a bandit'),
  loot('Jagged Blade of War', 'a forsaken revenant'),
  loot('Spell: Call of the Hero', 'a forsaken revenant'),
  loot('Mote of Major Potential', 'a forsaken revenant'),
  loot(UNKNOWN, 'a forsaken revenant')
]

const DUMP = [
  'Location\tName\tID\tCount\tSlots',
  'General 1\tBackpack\t3\t1\t8',
  `General 1-Slot2\t${GEM}\t10\t2\t0`,
  'General 1-Slot3\tBronze Long Sword +5\t11\t1\t0',
  `Personal-Depot1\t${GEM}\t10\t79\t0`,
  '',
  'KeyRing\tName\tID',
  ''
].join('\r\n')

const textOf = (page: Page, sel: string): Promise<string> => page.evaluate((s) => (document.querySelector<HTMLElement>(s)?.innerText ?? '').replace(/\s+/g, ' ').trim(), sel)
const textsOf = (page: Page, sel: string): Promise<string[]> => page.evaluate((s) => [...document.querySelectorAll<HTMLElement>(s)].map((el) => el.innerText.replace(/\s+/g, ' ').trim()), sel)
const there = (page: Page, sel: string): Promise<boolean> => page.waitForSelector(sel, { timeout: 20_000 }).then(() => true, () => false)

async function openItem(page: Page, name: string): Promise<void> {
  await page.locator(id('loot-item-name'), { hasText: name }).first().click({ timeout: 30_000 })
  await page.waitForSelector(id('loot-detail'), { timeout: 20_000 })
  await settle(() => countOf(page, id('item-uses')), (n) => n === 1, { timeoutMs: 20_000 })
}

/** Back to the list from an item page, whatever it was reached through. */
async function toList(page: Page): Promise<void> {
  await page.click(id('loot-breadcrumb-root'))
  await page.waitForSelector(id('loot-list'), { timeout: 20_000 })
}

/** Press a link inside `sel` and wait for the place it opens, then Back and the page. */
async function roundTrip(page: Page, name: string, link: string, opened: string): Promise<void> {
  await page.locator(link).first().click({ timeout: 15_000 })
  const arrived = await there(page, opened)
  check(`${name} opens`, arrived)
  await page.keyboard.press('Alt+ArrowLeft')
  await there(page, id('loot-detail-title'))
  const title = await textOf(page, id('loot-detail-title'))
  check('…and Back returns to the item', title === GEM, title)
}

/** Nothing on the page is wider than its box. */
const sideways = (page: Page): Promise<number> =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel)
    return el === null ? -1 : el.scrollWidth - el.clientWidth
  }, id('loot-detail-scroll'))

async function droppers(page: Page): Promise<void> {
  const rows = await settle(() => textsOf(page, ROW), (r) => r.length === 8 && r[0].includes('2 times'), { timeoutMs: 30_000 })
  check('the list opens on eight, the most drops first', rows.length === 8 && rows[0].startsWith('a spite golem'), rows.join(' | '))
  check('a mob seen says how often, its chance and when last', /2 times 10% of 20 kills .*The Plane of Hate.*last /.test(rows[0]), rows[0])
  const views = await textOf(page, id('item-droppers-view'))
  check('the choice counts the mobs seen (never the chest) and those only the wiki names', /^All \d+ You saw 9 Only on the wiki \d+$/.test(views), views)
  await page.click(id('item-droppers-all'))
  const all = await textsOf(page, ROW)
  check('"Show all" lists every one', all.length > 30, String(all.length))
  const chest = all.find((r) => r.startsWith('Reward Chest'))
  check('the Reward Chest is a row of its own, not a mob', chest?.startsWith('Reward Chest not a mob once') === true, chest ?? 'none')
  const last = all.at(-1) ?? ''
  check('a later expansion goes last and is named', last.includes('comes with Velious') && !all[0].includes('comes with'), last)
  const rat = all.find((r) => r.startsWith('a repulsive rat'))
  check('a wiki mob you killed says so', rat?.includes('none in 3 kills') === true, rat ?? 'none')
  check('a mob both name is marked', all.find((r) => r.startsWith('a forsaken revenant'))?.includes('on the wiki') === true, all.find((r) => r.startsWith('a forsaken revenant')))
  await page.click(id('item-droppers-sort-chance'))
  const best = await settle(() => textsOf(page, ROW), (r) => r[0].startsWith('a spite golem') && r[1].startsWith('a forsaken revenant'), { timeoutMs: 5_000 })
  check('"Best chance" puts the measured ones first', best[0].includes('10% of 20') && best[1].includes('8.3% of 12'), best.slice(0, 2).join(' | '))
  await page.click(id('item-droppers-view-wiki'))
  const wiki = await settle(() => textsOf(page, ROW), (r) => r.length === 8 && !r.some((x) => x.includes(' times')), { timeoutMs: 5_000 })
  check('"Only on the wiki" leaves yours out', wiki.length === 8 && (await countOf(page, id('item-droppers-sort'))) === 0, wiki[0])
  await page.click(id('item-droppers-view-all'))
}

async function uses(page: Page): Promise<void> {
  const quests = await textsOf(page, id('loot-quest-use'))
  check('the quests say what the item is to them', quests[0]?.includes('Warrior Epic Quest') && quests[0].includes('turn it in') && quests[0].includes('Jagged Blade of War'), quests.join(' | '))
  check('a Velious quest goes last, labelled', quests.at(-1)?.includes('comes with Velious') === true && !quests[0]?.includes('comes with'), quests.at(-1))
  const recipes = await textsOf(page, id('loot-recipe-use'))
  check('five recipes with their skill', recipes.length === 5 && /Jewelcrafting \d+/.test(recipes[0]), recipes.join(' | '))
}

async function left(page: Page): Promise<void> {
  const held = await settle(() => textOf(page, id('item-held')), (t) => t.includes('You have 81'), { timeoutMs: 20_000 })
  check('you have N, and where', held.includes('79 in your tradeskill depot') && held.includes('2 in your bags or worn') && held.includes('General 1-Slot2'), held)
  const sold = await textOf(page, id('item-sellers'))
  check('nobody sells it, said plainly', sold === 'Sold by No merchant the wiki knows of.', sold)
  check('wish list and wiki page are there', (await countOf(page, id('item-detail-wish'))) === 1 && (await countOf(page, id('item-detail-wiki'))) === 1)
}

async function links(page: Page): Promise<void> {
  await page.click(id('item-droppers-all'))
  const opened = await countOf(page, ROW)
  await page.evaluate((s) => document.querySelector(s)?.scrollTo(0, 300), id('loot-detail-scroll'))
  await roundTrip(page, 'a mob', `${id('item-dropper-name')} [role="button"]`, id('mobs-back'))
  const back = await settle(() => countOf(page, ROW), (n) => n === opened, { timeoutMs: 15_000 })
  const top = await settle(() => page.evaluate((s) => document.querySelector(s)?.scrollTop ?? 0, id('loot-detail-scroll')), (n) => n === 300, { timeoutMs: 5_000 })
  check('…with the list still open and the page where it was', back === opened && top === 300, `${String(back)} of ${String(opened)} rows, ${String(top)} px`)
  await page.click(id('item-droppers-all'))
  await roundTrip(page, 'a zone', `${id('item-zone-row')} [role="button"]`, id('maps-header'))
  await roundTrip(page, 'a quest', `${id('loot-quest-use')} [role="button"]`, id('quests-view'))
  await roundTrip(page, "a recipe's skill", `${id('loot-recipe-use')} .MuiTypography-caption [role="button"]`, id('tradeskills-view'))
  // Another item, in place: a reward nobody here looted yet, then Back.
  await page.locator(`${id('loot-quest-reward')} [role="button"]`).nth(1).click()
  const reward = await settle(() => textOf(page, id('loot-detail-title')), (t) => t !== GEM, { timeoutMs: 15_000 })
  const label = await page.getAttribute(id('loot-back'), 'aria-label')
  check('a reward opens its own page, whose Back names this one', reward !== GEM && label === `Back to ${GEM}`, `${reward}; ${String(label)}`)
  await settle(() => countOf(page, id('item-uses')), (n) => n === 1, { timeoutMs: 15_000 })
  const facts = await textOf(page, id('item-facts'))
  check('an item never looted says so', facts === 'You have not looted this yet.', facts)
  check('…with no table or bars of yours', (await countOf(page, id('item-zone-row'))) === 0 && (await countOf(page, id('item-over-time'))) === 0)
  await page.click(id('loot-back'))
  const home = await settle(() => textOf(page, id('loot-detail-title')), (t) => t === GEM, { timeoutMs: 15_000 })
  check('…and Back returns to the item', home === GEM, home)
}

/** Each other kind of item once, with a picture at both widths. */
async function kinds(app: ElectronApplication, page: Page): Promise<void> {
  await toList(page)
  await openItem(page, 'Ruby')
  const sellers = await settle(() => textsOf(page, id('item-seller')), (s) => s.length === 8, { timeoutMs: 15_000 })
  check('a vendor item lists eight merchants, the rest behind "Show all"', sellers.length === 8 && /^Show all \d+ merchants$/.test(await textOf(page, id('item-sellers-all'))), sellers[0])
  check('five quests and five recipes of many', (await countOf(page, id('loot-quest-use'))) === 5 && (await countOf(page, id('loot-recipe-use'))) === 5 && /^Show all \d+ quests$/.test(await textOf(page, id('item-quests-all'))), await textOf(page, id('item-quests-all')))
  const merchant = page.locator(`${id('item-seller')} ${id('tradeskill-merchant-link')} [role="button"]`).first()
  const name = await merchant.textContent()
  await merchant.click()
  check('a merchant opens its page', await there(page, id('mobs-back')), String(name))
  await page.keyboard.press('Alt+ArrowLeft')
  await there(page, id('loot-detail-title'))
  await shootBoth(app, page, 'vendor-gem')

  await toList(page)
  await openItem(page, 'Bronze Long Sword')
  const looted = await textOf(page, id('item-facts'))
  check('every +N of the item counts, and the page says which', looted.startsWith('2 looted (1 at +2)'), looted)
  const sword = await settle(() => textOf(page, id('item-held')), (t) => t.includes('You have 1'), { timeoutMs: 10_000 })
  check('a held +5 is said', sword.includes('1 in your bags or worn (1 at +5)'), sword)
  check('a weapon keeps its slider and Mote cost', (await countOf(page, id('item-detail-mote-cost'))) === 1 && (await countOf(page, id('item-detail-upgrade'))) === 1)
  await shootBoth(app, page, 'weapon')

  for (const [item, shot] of [['Jagged Blade of War', 'epic'], ['Spell: Call of the Hero', 'spell'], ['Bone Chips', 'bone-chips'], ['Mote of Major Potential', 'mote']] as const) {
    await toList(page)
    await openItem(page, item)
    await shootBoth(app, page, shot)
  }

  await toList(page)
  await openItem(page, UNKNOWN)
  const page0 = await textOf(page, id('loot-detail'))
  check('an item the wiki does not know says so', page0.includes('The wiki has no page for it yet.') && page0.includes('the wiki has no page for this item') && page0.includes('No merchant the wiki knows of.'), page0.slice(0, 400))
  check('…and still lists what you saw', (await textsOf(page, ROW)).length === 1 && page0.includes('1 looted'))
  await shootBoth(app, page, 'unknown')
}

/** The same page as a dialog over a mob's page (the second chrome of one body). */
async function dialog(app: ElectronApplication, page: Page): Promise<void> {
  await page.locator(`${id('item-dropper-name')} [role="button"]`).first().click()
  await there(page, id('mobs-back'))
  await page.locator(id('mob-drop-row'), { hasText: GEM }).first().locator('[role="button"], button, a').first().click()
  const open = await there(page, `[role="dialog"] ${id('item-droppers')}`)
  const rows = await settle(() => textsOf(page, `[role="dialog"] ${ROW}`), (r) => r.length === 8, { timeoutMs: 15_000 })
  check("a mob's drop opens the same page in a dialog", open && rows.length === 8, rows[0] ?? 'none')
  const over = await page.evaluate(() => {
    const el = document.querySelector('[role="dialog"] .MuiDialogContent-root')
    return el === null ? -1 : el.scrollWidth - el.clientWidth
  })
  check('…with nothing sticking out', over === 0, `${String(over)} px`)
  await shootWindow(app, page, 'item-page-dialog')
  await page.locator('[role="dialog"] button', { hasText: 'Open in Loot' }).click()
  const title = await settle(() => textOf(page, id('loot-detail-title')), (t) => t === GEM, { timeoutMs: 15_000 })
  check('…and Open in Loot goes to the page', title === GEM, title)
}

/** A copy looted after the export, then the page cut to one zone. */
async function sinceAndPick(app: ElectronApplication, page: Page, logPath: string): Promise<void> {
  appendFileSync(logPath, `${stamp(new Date())} ${loot(GEM, 'a spite golem')}\n`)
  const held = await settle(() => textOf(page, id('item-held')), (t) => t.includes('You have 82'), { timeoutMs: 20_000 })
  check('a copy looted since the export is in the number', held.includes('You have 82') && held.includes('1 more since, by your log'), held)
  const top = await settle(() => textsOf(page, ROW), (r) => r[0].includes('3 times'), { timeoutMs: 10_000 })
  check('…and on its mob', top[0].startsWith('a spite golem') && top[0].includes('3 times'), top[0])

  await toList(page)
  await page.click(`${id('loot-zone')} input`)
  await page.fill(`${id('loot-zone')} input`, 'crushbone')
  await page.locator('[role="option"]', { hasText: 'Crushbone' }).first().click()
  await openItem(page, GEM)
  const facts = await settle(() => textOf(page, id('item-facts')), (t) => t.includes('in Crushbone'), { timeoutMs: 10_000 })
  check('cut to a zone, the totals are that zone’s and say so', facts.startsWith('1 looted 1 mob 1 zone') && facts.includes('as picked on the Loot list'), facts)
  await page.click(id('item-droppers-all'))
  const rows = await textsOf(page, ROW)
  const revenant = rows.find((r) => r.startsWith('a forsaken revenant')) ?? 'none'
  check('a mob that dropped it elsewhere says so', revenant.includes('looted outside this pick') && !revenant.includes('none in'), revenant)
  await shootBoth(app, page, 'picked-zone')
  await page.locator(`${id('loot-quest-reward')} [role="button"]`).nth(1).click()
  const none = await settle(() => textOf(page, id('item-facts')), (t) => t.startsWith('None looted.'), { timeoutMs: 15_000 })
  check('…and an item with nothing in the pick claims no more than that', /^None looted\. Counted over .*Crushbone/.test(none), none)
}

async function shootBoth(app: ElectronApplication, page: Page, name: string): Promise<void> {
  for (const width of [900, 1280]) {
    await resizeMainWindow(app, page, { width, height: 1000 })
    const over = await sideways(page)
    check(`${name}: nothing sticks out at ${String(width)} px`, over <= 0, `${String(over)} px`)
    await shootWindow(app, page, `item-page-${name}-${String(width)}`)
  }
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log', { inventory: 'Primitive_freeport-Inventory.txt' })
  writeFileSync(join(log.installDir, 'Primitive_freeport-Inventory.txt'), DUMP)
  const start = Date.now() - LINES.length * 1000
  appendFileSync(log.logPath, `${LINES.map((l, i) => `${stamp(new Date(start + i * 1000))} ${l}`).join('\n')}\n`)
  const run = await launchOnFixture(log)
  try {
    const page = await mainWindow(run.app)
    await resizeMainWindow(run.app, page, { width: 1280, height: 1000 })
    await page.waitForSelector(id('nav-loot'), { timeout: 60_000 })
    await page.click(id('nav-loot'))
    await openItem(page, GEM)
    await droppers(page)
    await uses(page)
    await left(page)
    await shootBoth(run.app, page, 'gem')
    await links(page)
    await kinds(run.app, page)
    await dialog(run.app, page)
    await sinceAndPick(run.app, page, log.logPath)
    if (failures.length) await dumpArtifacts(page, 'item-page-FAIL')
  } finally {
    await run.close()
    await log.dispose()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
