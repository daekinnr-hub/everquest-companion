/**
 * e2e steps: "Make an item" in the Tradeskills section, and the Maps tab opened at a merchant.
 * A STEP MODULE rather than a spec (the tradeskillLogSteps.mts precedent): the launched app, the
 * staged log and the open Tradeskills section are already standing in tradeskills-log.e2e.mts, which
 * calls `stepPlanner` last.
 *
 * What they hold:
 *   - Home draws the Make an item panel; its search finds the item a Home tile names as next, the
 *     result's name is the app's item link, and Plan opens the planner on it;
 *   - the plan names the item, lists the tradeskill it needs with the player's level, and states
 *     no percentage anywhere (no chance is shown);
 *   - the count restates what to gather, and is remembered;
 *   - leaving by the menu and coming back reopens the plan; an item name opens its Loot page and
 *     Back returns to the plan;
 *   - "Plan this item" on a workbench's picked recipe opens the planner on that recipe's item,
 *     and its Back returns to that workbench;
 *   - where a "Show on map" link is drawn, it opens the Maps tab with a Back to Tradeskills, rings
 *     a pin when the zone's map is installed, and Back returns to the plan;
 *   - the recipe button after a made material's name opens that material's recipe as the plan, the
 *     plan's own head has none, and the planner's Back names the plan it came from and returns to it;
 *   - a material a spell makes says so with the spell's name as a link (no gap line, no recipe
 *     button), the link opens that spell's page, and its Back returns to the plan.
 *
 * What the plan COMPUTES is the unit suite's (owner, 2026-11-27: e2e proves wiring): the search's
 * ranking and its empty state, where each skill stands and the way there, the multiplied needs,
 * the guide credit and the make-or-buy rule are tests/tradeskillPlan.test.mts and
 * tests/tradeskillPlanBuy.test.mts.
 *
 * Every claim is a property of what is on screen. The one name taken from the data, Fleeting
 * Quiver (the owner's own example), is searched for softly: when the data no longer holds it the
 * step says so in a note and checks nothing.
 *
 * Written on `tradeskill-planner` (2026-11-20) and NOT yet run.
 */
import type { Page } from 'playwright-core'
import { check, countOf, note, settle, settleGone } from './appHarness.mjs'

const sel = (id: string): string => `[data-testid="${id}"]`
const NAV = sel('nav-tradeskills')
const VIEW = sel('tradeskills-view')
const HOME = sel('tradeskills-home')
const BENCH = sel('tradeskill-workbench')
const PLANNER = sel('tradeskill-planner')
const PLAN = sel('tradeskill-plan')
const HEAD = sel('tradeskill-plan-head')
const SEARCH = sel('tradeskill-plan-search')
const RESULT = sel('tradeskill-plan-result')
const NAME = sel('planner-donor-name')

function textOf(page: Page, selector: string): Promise<string> {
  return page.evaluate((s) => (document.querySelector(s) as HTMLElement | null)?.innerText.trim() ?? '', selector)
}

/** The item a search result row names, row by row. */
function resultNames(page: Page): Promise<string[]> {
  return page.evaluate(([row, name]) => [...document.querySelectorAll(row)].map((r) => r.querySelector(name)?.textContent ?? ''), [RESULT, NAME] as const)
}

/** Types into the planner's search box and picks the result named exactly `item`; false when none is. */
async function planByName(page: Page, item: string): Promise<boolean> {
  await page.fill(SEARCH, item)
  const names = await settle(() => resultNames(page), (ns) => ns.includes(item), { timeoutMs: 15_000 })
  const at = names.indexOf(item)
  if (at < 0) return false
  await page.click(`${RESULT} >> nth=${String(at)} >> ${sel('tradeskill-plan-pick')}`)
  await settle(() => textOf(page, `${HEAD} ${NAME}`), (t) => t === item, { timeoutMs: 20_000 })
  return true
}

/** The Need column of the gather list, top to bottom. */
function gatherNeeds(page: Page): Promise<number[]> {
  return page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => Number(e.textContent)), sel('tradeskill-plan-gather-need'))
}

async function stepHomeSearch(page: Page): Promise<string> {
  if ((await countOf(page, HOME)) === 0) await page.click(sel('tradeskill-home'))
  await settle(() => countOf(page, HOME), (n) => n === 1, { timeoutMs: 15_000 })
  check('Home draws the Make an item panel', (await countOf(page, sel('tradeskill-plan-home'))) === 1)
  check('…with a count of the craftable items it searches', /\d[\d,]* craftable items/.test(await textOf(page, sel('tradeskill-plan-count'))))
  const item = await textOf(page, `${sel('tradeskill-tile-Jewelcrafting')} ${NAME}`)
  await page.fill(SEARCH, item)
  const names = await settle(() => resultNames(page), (ns) => ns.includes(item), { timeoutMs: 15_000 })
  check('the search finds the item a tile names as next', names.includes(item), `${item} in ${names.slice(0, 5).join(' | ')}`)
  check("…each result's name is the app's item link", names.every((n) => n !== ''))
  await page.click(`${RESULT} >> nth=${String(Math.max(0, names.indexOf(item)))} >> ${sel('tradeskill-plan-pick')}`)
  const up = await settle(() => countOf(page, PLANNER), (n) => n === 1, { timeoutMs: 20_000 })
  check('Plan opens the planner', up === 1 && (await countOf(page, HOME)) === 0)
  check('…on that item', (await textOf(page, `${HEAD} ${NAME}`)) === item, item)
  check('…with the search cleared', (await page.inputValue(SEARCH)) === '')
  return item
}

async function stepPlanPanels(page: Page): Promise<void> {
  check('the plan draws What it takes', (await countOf(page, sel('tradeskill-plan-tree'))) === 1)
  const skills = await settle(() => countOf(page, sel('tradeskill-plan-skill')), (n) => n > 0, { timeoutMs: 20_000 })
  check('…and where the player stands in each tradeskill it needs', skills > 0)
  const first = await textOf(page, `${sel('tradeskill-plan-skill')} ${sel('tradeskill-plan-skill-level')}`)
  check("…the item's own tradeskill first, with the log's level", /^Jewelcrafting: \d+$/.test(first), first)
  const panel = await textOf(page, sel('tradeskill-plan-skills'))
  check('no success chance is stated', !panel.includes('%') && (await countOf(page, sel('tradeskill-plan-chance-note'))) === 1)
}

async function stepGather(page: Page, item: string): Promise<void> {
  const heading = await textOf(page, sel('tradeskill-plan-gather-heading'))
  check('What to gather names the count and the item', heading === `What to gather for 1 ${item}`, heading)
  if ((await gatherNeeds(page)).length === 0) {
    note('the planned recipe lists no material: the count was not changed')
    return
  }
  await page.fill(sel('tradeskill-plan-count-input'), '3')
  const restated = await settle(() => textOf(page, sel('tradeskill-plan-gather-heading')), (t) => t.includes('for 3 '), { timeoutMs: 15_000 })
  check('the count restates What to gather', restated === `What to gather for 3 ${item}`, restated)
  check('…and a failed combine is said not to be counted', (await textOf(page, sel('tradeskill-plan-gather-note'))).includes('Fail chance unknown'))
}

async function stepRemembered(page: Page, item: string): Promise<void> {
  await page.click(sel('nav-overview'))
  await settleGone(page, VIEW, { timeoutMs: 15_000 })
  await page.click(NAV)
  const again = await settle(() => textOf(page, `${HEAD} ${NAME}`), (t) => t === item, { timeoutMs: 20_000 })
  check('leaving by the menu and coming back reopens the plan', again === item && (await countOf(page, PLANNER)) === 1, again)
  check('…with the count it was left at', (await textOf(page, sel('tradeskill-plan-gather-heading'))).includes('for 3 ') || (await countOf(page, sel('tradeskill-plan-gather-empty'))) === 1)

  await page.click(`${HEAD} ${NAME}`)
  const drilled = await settle(() => countOf(page, sel('loot-detail')), (n) => n === 1, { timeoutMs: 20_000 })
  check("the planned item's name opens its Loot page", drilled === 1)
  await page.click(sel('loot-back'))
  const back = await settle(() => textOf(page, `${HEAD} ${NAME}`), (t) => t === item, { timeoutMs: 20_000 })
  check('Back returns to the plan, not to Home or a workbench', back === item && (await countOf(page, PLANNER)) === 1, back)
}

async function stepFromWorkbench(page: Page): Promise<void> {
  await page.click(sel('tradeskill-plan-back'))
  await settle(() => countOf(page, HOME), (n) => n === 1, { timeoutMs: 15_000 })
  check('the planner leaves for Home', (await countOf(page, PLANNER)) === 0)
  check('…where the plan is offered again', (await countOf(page, sel('tradeskill-plan-continue'))) === 1)
  // The name beside "Your plan" is the door to the plan, not to the item's Loot page.
  const offered = await textOf(page, `${sel('tradeskill-plan-open')} ${NAME}`)
  await page.click(`${sel('tradeskill-plan-open')} ${NAME}`)
  const reopened = await settle(() => countOf(page, PLANNER), (n) => n === 1, { timeoutMs: 20_000 })
  check("a click on the plan's name opens the plan", reopened === 1 && (await textOf(page, `${HEAD} ${NAME}`)) === offered, offered)
  await page.click(sel('tradeskill-plan-back'))
  await settle(() => countOf(page, HOME), (n) => n === 1, { timeoutMs: 15_000 })
  await page.click(`${sel('tradeskill-tile-Jewelcrafting')} button`)
  await settle(() => countOf(page, BENCH), (n) => n === 1, { timeoutMs: 20_000 })
  await page.click(sel('tradeskill-tab-recipes'))
  const picked = await settle(() => textOf(page, `${sel('tradeskill-picked')} ${NAME}`), (t) => t !== '', { timeoutMs: 20_000 })
  await page.click(sel('tradeskill-plan-this'))
  const planned = await settle(() => textOf(page, `${HEAD} ${NAME}`), (t) => t === picked, { timeoutMs: 20_000 })
  check('Plan this item opens the planner on the picked recipe', planned === picked && (await countOf(page, BENCH)) === 0, `${planned} / ${picked}`)
  const label = await textOf(page, sel('tradeskill-plan-back'))
  check('…whose Back names the workbench it came from', /^back to jewelcrafting$/i.test(label), label)
  await page.click(sel('tradeskill-plan-back'))
  const bench = await settle(() => countOf(page, BENCH), (n) => n === 1, { timeoutMs: 20_000 })
  check('…and returns to it', bench === 1 && (await textOf(page, sel('tradeskill-name'))) === 'Jewelcrafting')
  await page.click(sel('tradeskill-plan-this'))
  await settle(() => countOf(page, PLANNER), (n) => n === 1, { timeoutMs: 20_000 })
}

/**
 * A guide's merchant loc is a click that copies its /waypoint (owner, 2026-12-03: "all locations in
 * the app should be copiable /way commands"), and the Maps tab's own notice states the line. The
 * clipboard itself is read back by zone-loot-overlay.e2e.mts; here the notice, which shows only on
 * main's "written" reply, is the proof.
 */
async function stepGuideLocCopy(page: Page): Promise<void> {
  const loc = `${sel('tradeskill-plan-tree')} ${sel('copy-loc')}`
  if ((await countOf(page, loc)) === 0) {
    note('no guide merchant in the plan states a loc: the loc copy was not clicked')
    return
  }
  const shown = await textOf(page, loc)
  check("a guide merchant's loc is shown as its /loc numbers", /^-?\d+, -?\d+(, -?\d+)?$/.test(shown), shown)
  await page.click(`${loc} >> nth=0`)
  const said = await settle(() => textOf(page, sel('maps-waypoint-copied')), (t) => t !== '', { timeoutMs: 10_000 })
  const [y, x] = shown.split(', ')
  check('…a click copies its /waypoint and the notice states the line', said.startsWith(`Copied /waypoint ${y ?? ''}, ${x ?? ''}`), said)
  // Closed, so it covers nothing the next step clicks.
  if (said !== '') await page.click(`${sel('maps-waypoint-copied')} button`)
}

/** The owner's own example. Soft: a data refresh that drops the item turns this into a note. */
async function stepQuiverAndMap(page: Page): Promise<void> {
  if (!(await planByName(page, 'Fleeting Quiver'))) {
    note('the data holds no craftable Fleeting Quiver: the guide materials and the map link were not checked')
    return
  }
  const nodes = await settle(() => countOf(page, `${PLAN} ${sel('tradeskill-plan-node')}`), (n) => n > 0, { timeoutMs: 20_000 })
  check('Fleeting Quiver lists materials', nodes > 0, String(nodes))
  const sub = `${PLAN} ${sel('tradeskill-plan-sub')}`
  check('…a made one starts folded', (await countOf(page, sub)) === 0)
  await page.click(`${PLAN} ${sel('tradeskill-material-open')} >> nth=0`)
  check('…and its arrow shows its own recipe', (await settle(() => countOf(page, sub), (n) => n > 0, { timeoutMs: 10_000 })) > 0)
  // Nesting moves the name only: Need sits in one column at every depth.
  const needs = await page.evaluate((row) => [...document.querySelectorAll(row)].map((r) => Math.round((r.children[1] as HTMLElement).getBoundingClientRect().left)), `${PLAN} ${sel('tradeskill-plan-node')}`)
  check('…and Need stays in one column at every depth', new Set(needs).size === 1, JSON.stringify(needs))

  await stepGuideLocCopy(page)

  const link = `${sel('tradeskill-plan-tree')} ${sel('tradeskill-map-link')} [role="button"]`
  if ((await countOf(page, link)) === 0) {
    note('no merchant in the plan has a pin on the Maps tab: Show on map was not clicked')
    return
  }
  await page.click(`${link} >> nth=0`)
  const onMaps = await settle(() => countOf(page, sel('maps-back')), (n) => n === 1, { timeoutMs: 20_000 })
  check('Show on map opens the Maps tab with a Back', onMaps === 1)
  check('…that names the Tradeskills tab', /^back to tradeskills$/i.test(await textOf(page, sel('maps-back'))))
  // The ring needs the zone's map: a machine with no map pack for it shows the zone picker instead.
  const drawn = await settle(() => countOf(page, sel('maps-surface')), (n) => n === 1, { timeoutMs: 20_000 })
  if (drawn === 1) {
    const ring = await settle(() => countOf(page, sel('maps-pane-marker')), (n) => n === 1, { timeoutMs: 20_000 })
    check("…with the merchant's pin ringed", ring === 1)
    check('…and the sidebar open, where the pins are drawn', (await countOf(page, sel('maps-pane'))) === 1)
  } else note('no map is installed for the merchant zone: the ring was not checked')
  await page.click(sel('maps-back'))
  const back = await settle(() => textOf(page, `${HEAD} ${NAME}`), (t) => t === 'Fleeting Quiver', { timeoutMs: 20_000 })
  check('Back from Maps returns to the plan', back === 'Fleeting Quiver' && (await countOf(page, PLANNER)) === 1, back)
  await page.click(sel('nav-maps'))
  await settleGone(page, VIEW, { timeoutMs: 15_000 })
  check('the Maps tab reached by the menu has no Back', (await countOf(page, sel('maps-back'))) === 0)
  await page.click(NAV)
  await settle(() => countOf(page, PLANNER), (n) => n === 1, { timeoutMs: 20_000 })
}

/** The name in the plan row the first recipe button of the tree sits in. */
function firstButtonMaterial(page: Page, button: string): Promise<string> {
  return page.evaluate(
    ([b, row, name]) => document.querySelector(b)?.closest(row)?.querySelector(name)?.textContent ?? '',
    [button, sel('tradeskill-plan-node'), NAME] as const
  )
}

/** Rows of the plan tree that say the wiki calls the material Crafted but no recipe makes it: whether each also has a button. */
function craftedGapRows(page: Page): Promise<{ buttons: number; links: number }[]> {
  return page.evaluate(
    ([row, gap, button]) =>
      [...document.querySelectorAll(row)]
        .filter((r) => r.querySelector(gap) !== null)
        .map((r) => ({ buttons: r.querySelectorAll(button).length, links: r.querySelectorAll(`${gap} a[href]`).length })),
    [sel('tradeskill-plan-node'), sel('tradeskill-crafted-no-recipe'), sel('tradeskill-recipe-open')] as const
  )
}

/** Owner, 2026-12-04: "why does Vial of Distilled Mana not show the craft icon?" (a spell makes it; no recipe does). */
async function checkCraftedGap(page: Page, from: string): Promise<void> {
  const rows = await craftedGapRows(page)
  if (rows.length === 0) {
    note(`no material of ${from} is called Crafted without a recipe: the gap line was not checked`)
    return
  }
  check('a material called Crafted that no recipe makes says so, with its wiki page, and has no recipe button', rows.every((r) => r.buttons === 0 && r.links === 1), JSON.stringify(rows))
}

/** Rows of the plan tree with a "Made by spell" line: their spell links, gap lines and recipe buttons. */
function spellMadeRows(page: Page): Promise<{ spells: number; gaps: number; buttons: number }[]> {
  return page.evaluate(
    ([row, line, link, gap, button]) =>
      [...document.querySelectorAll(row)]
        .filter((r) => r.querySelector(line) !== null)
        .map((r) => ({ spells: r.querySelectorAll(`${line} ${link}`).length, gaps: r.querySelectorAll(gap).length, buttons: r.querySelectorAll(button).length })),
    [sel('tradeskill-plan-node'), sel('tradeskill-material-spell'), sel('tradeskill-spell-link'), sel('tradeskill-crafted-no-recipe'), sel('tradeskill-recipe-open')] as const
  )
}

/** Owner, 2026-12-04: "you still haven't fixed the Vial of Distilled Mana, but you tell me it's crafted" (Fleeting Quiver's tree). */
async function checkSpellMade(page: Page, from: string): Promise<void> {
  const rows = await spellMadeRows(page)
  if (rows.length === 0) {
    note(`no material of ${from} is made by a spell: the spell line was not checked`)
    return
  }
  check('a material a spell makes names the spell as a link, with no gap line and no recipe button', rows.every((r) => r.spells > 0 && r.gaps === 0 && r.buttons === 0), JSON.stringify(rows))
  const link = `${sel('tradeskill-plan-tree')} ${sel('tradeskill-material-spell')} ${sel('tradeskill-spell-link')}`
  const spell = await textOf(page, link)
  await page.click(`${link} >> nth=0`)
  const opened = await settle(() => page.evaluate((s) => document.querySelector(s)?.getAttribute('data-spell') ?? '', sel('spell-page')), (n) => n !== '', { timeoutMs: 20_000 })
  check("…the spell's name opens that spell's page", opened.toLowerCase() === spell.toLowerCase(), `${opened} / ${spell}`)
  await page.click(sel('spell-page-back'))
  const back = await settle(() => textOf(page, `${HEAD} ${NAME}`), (t) => t === from, { timeoutMs: 20_000 })
  check('…and its Back returns to the plan', back === from && (await countOf(page, PLANNER)) === 1, back)
}

/**
 * The recipe button after a craftable item's name (owner, 2026-12-04: "Sometimes I want to go to the
 * tradeskill for an item, not to the item page"). Runs on whatever plan the steps before left open
 * (Fleeting Quiver when the data holds it: Aviak Egg Oil is made by Brewing).
 */
async function stepRecipeButton(page: Page): Promise<void> {
  const from = await textOf(page, `${HEAD} ${NAME}`)
  check("the plan's own head has no recipe button: it is that recipe", from !== '' && (await countOf(page, `${HEAD} ${sel('tradeskill-recipe-open')}`)) === 0, from)
  await checkCraftedGap(page, from)
  await checkSpellMade(page, from)
  const button = `${sel('tradeskill-plan-tree')} ${sel('tradeskill-recipe-open')}`
  if ((await countOf(page, button)) === 0) {
    note(`no material of ${from} is made by a recipe: the recipe button was not clicked`)
    return
  }
  const material = await firstButtonMaterial(page, button)
  await page.click(`${button} >> nth=0`)
  const landed = await settle(() => textOf(page, `${HEAD} ${NAME}`), (t) => t.toLowerCase() === material.toLowerCase(), { timeoutMs: 20_000 })
  check("a material's recipe button opens that material's recipe as the plan", material !== '' && landed.toLowerCase() === material.toLowerCase() && (await countOf(page, PLANNER)) === 1, `${landed} / ${material}`)
  const label = await textOf(page, sel('tradeskill-plan-back'))
  check('…whose Back names the plan it came from', label.toLowerCase() === `back to ${from}`.toLowerCase(), label)
  await page.click(sel('tradeskill-plan-back'))
  const back = await settle(() => textOf(page, `${HEAD} ${NAME}`), (t) => t === from, { timeoutMs: 20_000 })
  check('…and Back returns to that plan', back === from && (await countOf(page, PLANNER)) === 1, back)
}

/** Make an item, from Home's search through the plan, the workbench's door, the map link and the recipe button. */
export async function stepPlanner(page: Page): Promise<void> {
  const item = await stepHomeSearch(page)
  await stepPlanPanels(page)
  await stepGather(page, item)
  await stepRemembered(page, item)
  await stepFromWorkbench(page)
  await stepQuiverAndMap(page)
  await stepRecipeButton(page)
}
