/**
 * Headless Electron integration test for THE WORLD MAP (plans/2026-12-03-quest-map.md): the Maps tab's
 * landing view.
 *
 * WIRING ONLY (WORKFLOW.md, "What belongs in e2e"): the Maps tab lands on a plain World map (Plan quests
 * off by default, no route controls, the plain side panel, the Filters popover with the zone group only, a
 * zone type filter dims zones); the Quests plan page's "World map" opens Maps on the World view with Plan
 * quests turned on and the plan's steps as bubbles; turning Plan quests off empties the bubbles and the
 * route and hides the quest filters; the Ports chip (off by default) marks druid and wizard landings with a
 * hover naming the spells, a zone's panel lists them, and the Druid port filter dims the other zones; the
 * Clickables and Consumables chips (off by default) each mark only their own kind of item port, the hover
 * naming the items; with a spellbook dump staged, Use my ports reads it and a port leg is drawn and worded; the log's bind line (staged
 * before launch, the owner's Dagnor's Cauldron bind of tests/fixtures/bind-point.log) reaches the side panel, and with Gate in the
 * staged book the route panel says Gate takes you there; with the map packs junctioned in (`maps: true`) the zone
 * links and the route draw with numbered stops; each of the four styles draws its underlay (Painted
 * first, the default); the line settings change the route live and reset; a step opens its panel on the
 * Quests tab and "Back to Maps" returns to the World map; a zone's "Zone map" jumps to the Zone view and
 * "World map" comes back; the search and the Filters popover narrow the bubbles, stay on screen and are
 * remembered for the session; a SECOND LAUNCH over the same userData keeps Plan quests on and opens with the
 * search and the filters empty (owner, 2026-12-05: "on a restart of the app, it should NOT be retaining
 * search criteria"); no renderer console errors. What the route, the layout and the readers compute
 * is unit-tested (tests/worldMap*.test.mts; the launch reset: tests/searchReset.test.mts).
 *
 * Run: `npm run test:e2e -- world-map`. Set `EQ_E2E_SHOTS=<folder>` for a capture of each style.
 */
import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, note, reportRun, settle } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'
import { openQuest } from './questsSteps.mjs'

const QUEST = 'The Fiery Avenger'
const PARKED_SEARCH = 'warrens'
const sel = (id: string): string => `[data-testid="${id}"]`
const count = (page: Page, s: string): Promise<number> => page.evaluate((x) => document.querySelectorAll(x).length, s)
const attr = (page: Page, s: string, a: string): Promise<string | null> => page.evaluate(([x, n]) => document.querySelector(x)?.getAttribute(n) ?? null, [s, a] as const)

async function planQuest(page: Page): Promise<boolean> {
  await page.click(sel('nav-quests'), { timeout: 30_000 })
  await page.waitForSelector(sel('quests-browse'), { timeout: 60_000 })
  if (!(await openQuest(page, QUEST))) return false
  const label = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-plan-toggle"]')?.textContent ?? ''), (t) => t !== '', { timeoutMs: 15_000 })
  if (!label.includes('In plan')) await page.click(sel('quests-plan-toggle'))
  await page.click(sel('quests-nav-plan'))
  return page.waitForSelector(sel('quest-plan-world'), { timeout: 20_000 }).then(
    () => true,
    () => false
  )
}

/** The Filters popover's groups: [zone group shown, quest group shown]. */
async function filterGroups(page: Page): Promise<[boolean, boolean]> {
  await page.click(sel('world-filters'))
  await page.waitForSelector(sel('world-filter-panel'), { timeout: 10_000 })
  return [(await count(page, sel('world-filter-zones'))) === 1, (await count(page, sel('world-filter-quests'))) === 1]
}

/** Before any plan: the Maps tab lands on a plain World map, and the zone filters work on their own. */
async function stepPlain(page: Page): Promise<void> {
  await page.click(sel('nav-maps'), { timeout: 30_000 })
  const shown = await page.waitForSelector(sel('world-plain-panel'), { timeout: 30_000 }).then(
    () => true,
    () => false
  )
  const off = await attr(page, sel('world-layer-plan'), 'aria-pressed')
  const planControls = await count(page, sel('world-plan-controls'))
  check('the Maps tab lands on a plain World map: Plan quests off, no route controls', shown && off === 'false' && planControls === 0, `panel=${String(shown)} pressed=${String(off)} controls=${String(planControls)}`)
  const [zones, quests] = await filterGroups(page)
  check('with Plan quests off the Filters popover shows the zone filters only', zones && !quests)
  if ((await count(page, sel('world-filter-type-dungeon'))) === 1) {
    await page.click(sel('world-filter-type-dungeon'))
    const dimmed = await settle(() => count(page, '[data-testid="world-zone"][data-dim="1"]'), (n) => n > 0, { timeoutMs: 10_000 })
    const kept = await attr(page, sel('world-filter-note'), 'data-shown')
    check('a zone type filter dims the other zones with no plan, and the panel counts the zones kept', dimmed > 0 && kept !== null && kept !== '0', `dimmed=${String(dimmed)} kept=${String(kept)}`)
    await page.click(sel('world-filter-clear'))
  } else note('no Dungeon chip: the zone type filter was not checked')
  await page.keyboard.press('Escape')
}

/** The bind point (owner 2026-12-04, M3): the bind line staged before launch reaches the plain side panel. */
async function stepBind(page: Page): Promise<void> {
  const zone = await settle(() => attr(page, sel('world-bind'), 'data-zone'), (v) => v === 'cauldron', { timeoutMs: 15_000 })
  const text = await page.evaluate(() => document.querySelector('[data-testid="world-bind"]')?.textContent ?? '')
  check('the log`s bind line reaches the side panel', zone === 'cauldron' && text.includes("Bind: Dagnor's Cauldron, set "), `zone=${String(zone)} text=${text}`)
}

async function stepOpen(page: Page): Promise<boolean> {
  await page.click(sel('quest-plan-world'))
  const shown = await page.waitForSelector(sel('world-map'), { timeout: 30_000 }).then(
    () => true,
    () => false
  )
  if (!check('the plan page`s World map opens the Maps tab on the World view', shown)) return false
  check('the plan page`s World map turns Plan quests on', (await attr(page, sel('world-layer-plan'), 'aria-pressed')) === 'true')
  const zones = await settle(() => count(page, sel('world-zone')), (n) => n > 20, { timeoutMs: 30_000 })
  const bubbles = await settle(() => count(page, '[data-testid="world-zone"]:not([data-steps="0"])'), (n) => n > 0, { timeoutMs: 30_000 })
  check('every zone is drawn, the plan`s zones as bubbles', zones > 20 && bubbles > 0, `zones=${String(zones)} bubbles=${String(bubbles)}`)
  return true
}

async function stepRoute(page: Page): Promise<boolean> {
  const links = await settle(() => count(page, '[data-testid="world-links"] .world-link'), (n) => n > 0, { timeoutMs: 30_000 })
  if (links === 0) {
    note('no zone links: this machine has no map packs to junction in, so the route checks are skipped')
    return false
  }
  const route = await settle(() => count(page, `${sel('world-route')} path`), (n) => n > 0, { timeoutMs: 15_000 })
  const stops = await count(page, sel('world-stop'))
  check('with the map packs, the zone links and the route draw, with numbered stops in the panel', route > 0 && stops > 0, `links=${String(links)} stops=${String(stops)}`)
  return true
}

/** Use my ports (owner 2026-12-04, K1): with a spellbook dump staged beside the executable, the route reads
 *  it (the chip in use, the panel naming the export); a port leg, when the route takes one, is drawn and worded. */
async function stepRoutePorts(page: Page, installDir: string): Promise<void> {
  check('Use my ports sits with the route controls', (await count(page, sel('world-route-ports'))) === 1)
  copyFileSync(join(import.meta.dirname, '..', 'fixtures', 'Drywrought_oggok-WAR-Spellbook.txt'), join(installDir, 'Primitive_freeport-WAR-Spellbook.txt'))
  // the dump is read fresh each time the route asks: turn the option off and on, as a player who just typed it would.
  // The chip shows unpressed while no port is known even with the option on, so the stored choice decides.
  const stored = await page.evaluate(() => (JSON.parse(localStorage.getItem('eq.maps.world') ?? '{}') as { myPorts?: boolean }).myPorts)
  if (stored !== false) await page.click(sel('world-route-ports'))
  await page.click(sel('world-route-ports'))
  const source = await settle(() => attr(page, sel('world-route-ports-source'), 'data-source'), (v) => v === 'book', { timeoutMs: 15_000 })
  const pressed = await settle(() => attr(page, sel('world-route-ports'), 'aria-pressed'), (v) => v === 'true', { timeoutMs: 10_000 })
  check('with a spellbook export the route takes its ports and the panel says where they come from', source === 'book' && pressed === 'true', `source=${String(source)} pressed=${String(pressed)}`)
  check('with Gate in the book and the bind known, the route may take Gate to the bind', (await attr(page, sel('world-route-gate'), 'data-gate')) === 'leg')
  const legs = await count(page, sel('world-port-leg'))
  const worded = await page.evaluate(() => [...document.querySelectorAll('[data-testid="world-stop-travel"]')].filter((e) => e.getAttribute('data-ports') !== '0').map((e) => e.textContent ?? ''))
  if (legs === 0) note('the route took no port on this plan (every stop is a short walk), so the port leg drawing was not checked')
  else check('a port leg is drawn with its mark and worded in the stop list', worded.length > 0 && worded.every((t) => t.includes('Port: ')), `legs=${String(legs)} words=${worded[0] ?? ''}`)
  await page.click(sel('world-route-ports'))
  const off = await settle(() => count(page, sel('world-port-leg')), (n) => n === 0, { timeoutMs: 10_000 })
  check('turning Use my ports off walks the whole route again', off === 0 && (await attr(page, sel('world-route-ports'), 'aria-pressed')) === 'false')
  await page.click(sel('world-route-ports'))
}

async function shot(app: ElectronApplication, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS ?? ''
  if (dir === '') return
  const png = await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html') || x.webContents.getURL().includes('5173'))
    if (w === undefined) return ''
    w.webContents.invalidate()
    await w.webContents.capturePage(undefined, { stayHidden: true })
    await new Promise((r) => setTimeout(r, 300))
    w.webContents.invalidate()
    return (await w.webContents.capturePage(undefined, { stayHidden: true })).toPNG().toString('base64')
  })
  if (png !== '') writeFileSync(join(dir, `world-${name}.png`), Buffer.from(png, 'base64'))
}

async function stepStyles(app: ElectronApplication, page: Page): Promise<void> {
  check('Painted is the default style', (await attr(page, sel('world-figure'), 'data-style')) === 'paint')
  for (const style of ['paint', 'dark', 'parch', 'ink']) {
    await page.click(sel(`world-style-${style}`))
    const drawn = await settle(() => attr(page, sel('world-underlay'), 'data-drawn'), (d) => d === style, { timeoutMs: 30_000 })
    check(`the ${style} style draws its underlay`, drawn === style, String(drawn))
    await shot(app, style)
  }
  await page.click(sel('world-style-paint'))
}

async function stepSettings(page: Page): Promise<void> {
  const width = (): Promise<string | null> => page.evaluate(() => document.querySelectorAll('[data-testid="world-route"] path')[2]?.getAttribute('stroke-width') ?? null)
  const before = await width()
  await page.click(sel('world-settings'))
  await page.waitForSelector(sel('world-line-settings'), { timeout: 10_000 })
  await page.focus('[data-testid="world-line-route-width"] input')
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight')
  const after = await settle(width, (w) => w !== before, { timeoutMs: 10_000 })
  check('the route width setting changes the drawn route live', before !== null && after !== before, `${String(before)} -> ${String(after)}`)
  await page.click(sel('world-line-reset'))
  const reset = await settle(width, (w) => w === before, { timeoutMs: 10_000 })
  check('Reset to style defaults puts it back', reset === before, String(reset))
  await page.keyboard.press('Escape')
}

async function stepLayers(app: ElectronApplication, page: Page): Promise<void> {
  const off = (await attr(page, sel('world-layer-wish'), 'aria-pressed')) === 'false' && (await attr(page, sel('world-layer-level'), 'aria-pressed')) === 'false'
  check('both optional layers start off', off)
  await page.click(sel('world-layer-level'))
  await page.click(sel('world-layer-wish'))
  // `main` stages a level line, so the layer has a level to ring zones by
  const rings = await settle(() => count(page, sel('world-level-ring')), (n) => n > 0, { timeoutMs: 10_000 })
  check('Where to level rings zones by the character level', rings > 0, `rings=${String(rings)}`)
  await shot(app, 'layers')
  await page.click(sel('world-layer-level'))
  await page.click(sel('world-layer-wish'))
  const gone = await settle(() => count(page, sel('world-level-ring')), (n) => n === 0, { timeoutMs: 10_000 })
  check('the layers switch off again', gone === 0)
}

/** The Ports layer: off by default; on marks the landings (hover names the spells) and the zone panel lists them. */
async function stepPorts(page: Page): Promise<void> {
  check('the Ports layer starts off', (await attr(page, sel('world-layer-ports'), 'aria-pressed')) === 'false')
  await page.click(sel('world-layer-ports'))
  const marks = await settle(() => count(page, sel('world-port-mark')), (n) => n > 0, { timeoutMs: 15_000 })
  if (marks === 0) {
    note('no port marks: the port table is empty on this machine, so the Ports checks are skipped')
    await page.click(sel('world-layer-ports'))
    return
  }
  const title = await page.evaluate(() => document.querySelector('[data-testid="world-port-mark"] title')?.textContent ?? '')
  check('Ports marks the druid and wizard landings, the hover naming the spells', /^(Druid|Wizard): /.test(title), `marks=${String(marks)} title=${title.slice(0, 80)}`)
  await page.click('[data-testid="world-zone"]:has([data-testid="world-port-mark"])', { force: true })
  const listed = await page.waitForSelector(sel('world-ports-here'), { timeout: 10_000 }).then(
    () => true,
    () => false
  )
  check('a zone with a port lists its ports in the zone panel', listed)
  if (listed) await page.click(sel('world-zone-back'))
  await page.click(sel('world-filters'))
  await page.waitForSelector(sel('world-filter-panel'), { timeout: 10_000 })
  await page.click(sel('world-filter-port-druid'))
  const dimmed = await settle(() => count(page, '[data-testid="world-zone"][data-dim="1"]'), (n) => n > 0, { timeoutMs: 10_000 })
  check('the Druid port filter dims the zones no druid port lands in', dimmed > 0, `dimmed=${String(dimmed)}`)
  await page.click(sel('world-filter-clear'))
  await page.keyboard.press('Escape')
  await page.click(sel('world-layer-ports'))
  const gone = await settle(() => count(page, sel('world-port-mark')), (n) => n === 0, { timeoutMs: 10_000 })
  check('the Ports layer switches off again', gone === 0)
}

/** The Clickables and Consumables layers: off by default; each marks its own kind (C, P), the hover naming the
 *  items, and switches off again. */
async function stepItemPorts(page: Page): Promise<void> {
  for (const [chip, kind, letter] of [
    ['world-layer-clicks', 'click', 'C'],
    ['world-layer-consumables', 'consumable', 'P']
  ] as const) {
    check(`the ${kind} item port layer starts off`, (await attr(page, sel(chip), 'aria-pressed')) === 'false')
    await page.click(sel(chip))
    const mark = `[data-testid="world-item-mark"][data-port="${kind}"]`
    const marks = await settle(() => count(page, mark), (n) => n > 0, { timeoutMs: 15_000 })
    if (marks === 0) {
      note(`no ${kind} item port marks: the port table is empty on this machine, so the check is skipped`)
    } else {
      const title = await page.evaluate((q) => document.querySelector(`${q} title`)?.textContent ?? '', mark)
      const other = await count(page, `[data-testid="world-item-mark"]:not([data-port="${kind}"])`)
      check(`the ${kind} layer marks its landings (${letter}), the hover naming the items, and only its own kind`, title.includes('(') && other === 0, `marks=${String(marks)} other=${String(other)} title=${title.slice(0, 80)}`)
    }
    await page.click(sel(chip))
    const gone = await settle(() => count(page, mark), (n) => n === 0, { timeoutMs: 10_000 })
    check(`the ${kind} layer switches off again`, gone === 0)
  }
}

async function stepFilters(page: Page): Promise<void> {
  const bubbles = (): Promise<number> => count(page, '[data-testid="world-zone"]:not([data-steps="0"])')
  const before = await bubbles()
  await page.fill(sel('world-search'), 'zzqx no such thing')
  const none = await settle(bubbles, (n) => n === 0, { timeoutMs: 10_000 })
  const dimmed = await count(page, '[data-testid="world-zone"][data-dim="1"]')
  const note = await attr(page, sel('world-filter-note'), 'data-shown')
  check('a search that finds nothing empties the bubbles, dims the zones and says so', none === 0 && dimmed > 0 && note === '0', `bubbles=${String(none)} dimmed=${String(dimmed)} note=${String(note)}`)
  await page.click(sel('world-search-clear'))
  const back = await settle(bubbles, (n) => n === before, { timeoutMs: 10_000 })
  check('clearing the search brings the bubbles back', back === before, `${String(before)} -> ${String(back)}`)
  await page.click(sel('world-filters'))
  await page.waitForSelector(sel('world-filter-panel'), { timeout: 10_000 })
  const inside = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="world-filter-panel"]')?.getBoundingClientRect()
    return b !== undefined && b.left >= 0 && b.top >= 0 && b.right <= window.innerWidth && b.bottom <= window.innerHeight
  })
  check('the Filters popover stays on screen', inside)
  await page.click(sel('world-filter-ready'))
  const shown = await settle(() => attr(page, sel('world-filter-note'), 'data-shown'), (v) => v !== null, { timeoutMs: 10_000 })
  const kept = await page.evaluate(() => (JSON.parse(localStorage.getItem('eq.maps.world') ?? '{}') as { filter?: { ready?: boolean } }).filter?.ready === true)
  check('Ready now only narrows the plan`s steps and is remembered', shown !== null && kept, `shown=${String(shown)}`)
  await page.click(sel('world-filter-clear'))
  const cleared = await settle(() => count(page, sel('world-filter-note')), (n) => n === 0, { timeoutMs: 10_000 })
  check('Clear all turns the filters off', cleared === 0)
  await page.keyboard.press('Escape')
}

/** Plan quests off empties the bubbles and the route and hides the quest filters; on brings them back. */
async function stepPlanToggle(page: Page): Promise<void> {
  const bubbles = (): Promise<number> => count(page, '[data-testid="world-zone"]:not([data-steps="0"])')
  const before = await bubbles()
  await page.click(sel('world-layer-plan'))
  const none = await settle(bubbles, (n) => n === 0, { timeoutMs: 10_000 })
  const route = await count(page, `${sel('world-route')} path`)
  const plain = await count(page, sel('world-plain-panel'))
  check('Plan quests off: no bubbles, no route, the plain panel', none === 0 && route === 0 && plain === 1, `bubbles=${String(none)} route=${String(route)} plain=${String(plain)}`)
  const [zones, quests] = await filterGroups(page)
  check('Plan quests off hides the quest filters', zones && !quests)
  await page.keyboard.press('Escape')
  await page.click(sel('world-layer-plan'))
  const back = await settle(bubbles, (n) => n === before, { timeoutMs: 10_000 })
  const kept = await page.evaluate(() => (JSON.parse(localStorage.getItem('eq.maps.world') ?? '{}') as { plan?: boolean }).plan === true)
  check('Plan quests on brings the bubbles back and is remembered', back === before && kept, `${String(before)} -> ${String(back)}`)
}

/** Leaves a search and a filter on, with Plan quests on, for the second launch to drop. */
async function stepParkSearch(page: Page): Promise<boolean> {
  await page.click(sel('nav-maps'), { timeout: 30_000 })
  await page.waitForSelector(sel('world-search'), { timeout: 30_000 })
  if ((await attr(page, sel('world-layer-plan'), 'aria-pressed')) !== 'true') await page.click(sel('world-layer-plan'))
  await page.fill(sel('world-search'), PARKED_SEARCH)
  await page.click(sel('world-filters'))
  await page.waitForSelector(sel('world-filter-panel'), { timeout: 10_000 })
  await page.click(sel('world-filter-ready'))
  await page.keyboard.press('Escape')
  const parked = await settle(() => page.evaluate(() => localStorage.getItem('eq.maps.world') ?? ''), (t) => t.includes('"ready":true') && t.includes('"plan":true'), { timeoutMs: 10_000 })
  return check('a search and Ready now only are left on, Plan quests on, for the relaunch', parked.includes(PARKED_SEARCH) && parked.includes('"ready":true') && parked.includes('"plan":true'), parked)
}

/** The second launch: Plan quests is still on; the search box and the filters start empty. */
async function stepRelaunched(page: Page): Promise<void> {
  await page.click(sel('nav-maps'), { timeout: 30_000 })
  await page.waitForSelector(sel('world-search'), { timeout: 60_000 })
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('eq.maps.world') ?? '{}') as { plan?: boolean; filter?: { q?: string; ready?: boolean } })
  check('a restart keeps Plan quests on', stored.plan === true && (await attr(page, sel('world-layer-plan'), 'aria-pressed')) === 'true', JSON.stringify(stored))
  const box = await page.inputValue(sel('world-search'))
  // the launch takes the filter out; a later write of the map's choices may store the empty one back
  const empty = stored.filter === undefined || (stored.filter.q === '' && stored.filter.ready !== true)
  check('a restart opens the World map with an empty search box and no filter', box === '' && empty, `box="${box}" filter=${JSON.stringify(stored.filter)}`)
  check('…and no filter note', (await count(page, sel('world-filter-note'))) === 0)
}

async function stepStepDoor(page: Page): Promise<void> {
  const key = await attr(page, sel('world-step'), 'data-key')
  if (key === null) {
    note('no step row in the panel: the step door was not checked')
    return
  }
  await page.click(sel('world-step'))
  const panel = await page.waitForSelector(sel('quests-panel'), { timeout: 20_000 }).then(
    () => true,
    () => false
  )
  check('a step on the World map opens its panel on the Quests tab', panel, key)
  await page.click(sel('quests-origin-back'), { timeout: 10_000 }).catch(() => undefined)
  const back = await page.waitForSelector(sel('world-map'), { timeout: 20_000 }).then(
    () => true,
    () => false
  )
  check('Back to Maps returns to the World map', back)
}

async function stepZoneJump(page: Page, routed: boolean): Promise<void> {
  if (routed) await page.click(`${sel('world-stop')} > div`)
  else await page.click('[data-testid="world-zone"]:not([data-steps="0"])', { force: true })
  const panel = await page.waitForSelector(sel('world-zone-panel'), { timeout: 15_000 }).then(
    () => true,
    () => false
  )
  if (!check('picking a zone shows its panel', panel)) return
  const zone = await attr(page, sel('world-zone-panel'), 'data-zone')
  await page.click(sel('world-zone-map'))
  const chip = await settle(() => page.evaluate(() => document.querySelector('[data-testid="maps-zone-chip"]')?.textContent ?? ''), (t) => t !== '', { timeoutMs: 30_000 })
  check('Zone map jumps to the Zone view on that zone', chip === zone, `${String(zone)} -> ${chip}`)
  await page.click(sel('maps-world-back'))
  const world = await page.waitForSelector(sel('world-map'), { timeout: 20_000 }).then(
    () => true,
    () => false
  )
  check('World map returns from the Zone view', world)
}

/** The second launch over the first one's userData. */
async function relaunch(log: Parameters<typeof launchOnFixture>[0], userData: string): Promise<void> {
  const second = await launchOnFixture(log, { userData })
  try {
    const page = await mainWindow(second.app)
    await page.waitForSelector(sel('nav-overview'), { timeout: 60_000 })
    await stepRelaunched(page)
    if (failures.length) await dumpArtifacts(page, 'world-map-relaunch-FAIL')
  } finally {
    await second.close()
  }
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-maps.log', { maps: true })
  // the owner's bind of Nov 28 (tests/fixtures/bind-point.log), after the fixture's last line, then back where it ends
  log.appendAt(new Date(2026, 7, 5, 20, 53, 30), "You have entered Dagnor's Cauldron.", 'You feel yourself bind to the area.', 'You have entered The Southern Desert of Ro.')
  // a level the log states, so Where to level has a level to ring zones by (without one its check never ran and its
  // wait ran out every run); the ports read the spellbook export staged later, never the level
  log.appendAt(new Date(2026, 7, 5, 20, 53, 40), 'You have gained a level! Welcome to level 30!')
  // two launches over one userData dir: the second proves what a restart keeps and what it drops
  const userData = makeUserData()
  const { app, close } = await launchOnFixture(log, { userData })
  let page: Page | null = null
  let parked = false
  try {
    page = await mainWindow(app)
    const errors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(String(e)))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.setContentSize(1500, 950)))
    await page.waitForSelector(sel('nav-overview'), { timeout: 60_000 })
    await stepPlain(page)
    await stepBind(page)
    if (!check('a quest is planned and the plan page shows World map', await planQuest(page))) throw new Error('no plan page')
    if (await stepOpen(page)) {
      const routed = await stepRoute(page)
      await stepStyles(app, page)
      if (routed) await stepSettings(page)
      if (routed) await stepRoutePorts(page, log.installDir)
      await stepLayers(app, page)
      await stepPorts(page)
      await stepItemPorts(page)
      await stepFilters(page)
      await stepPlanToggle(page)
      await stepStepDoor(page)
      await stepZoneJump(page, routed)
      parked = await stepParkSearch(page)
    }
    check('no renderer console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
    if (failures.length) await dumpArtifacts(page, 'world-map-FAIL')
  } finally {
    await close()
  }
  try {
    if (parked) await relaunch(log, userData)
  } finally {
    await removeUserData(userData)
    await log.dispose()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error —', err)
  process.exitCode = 1
})
