/**
 * THE ERA CHIP, ONE TAB AT A TIME (owner, 2026-12-12: "all tabs that show gear or mobs need an expandable
 * chip for era, so i can limit it"; requirements/expansions-era.md).
 *
 * The wiring only: a tick on one tab's chip reaches that tab's list, no other tab's, and a reload; the
 * menu's foot opens Preferences > Expansions, and a release unticked there is fixed in every menu. Which
 * rows a release holds is `tests/eraView.test.mts`.
 *
 * Run: `npm run test:e2e -- era-filter`. `EQ_E2E_SHOTS=<folder>` keeps pictures of the open menus.
 */
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { closeEraMenu, eraChip, eraRow, openEraMenu, setEraRow } from './eraFilterSteps.mjs'
import { launchOnFixture } from './logFixture.mjs'
import { shootWindow } from './windowShot.mjs'

/** A `{{Kunark Era}}` page (tests/gearEraKunarkLift.test.mts). */
const KUNARK_ITEM = 'Imbued Fighters Staff'
/** Alone in its search: an Old Sebilis raid target. */
const KUNARK_MOB = 'Hierophant Prime Grekal'
const GEAR_ROW = '[data-testid="gear-row"]'
const PREFS_CARD = '[data-testid="pref-expansions"]'

const appears = (p: Page, sel: string, ms = 30_000): Promise<boolean> =>
  p.waitForSelector(sel, { timeout: ms }).then(
    () => true,
    () => false
  )
const textOf = (p: Page, sel: string): Promise<string> => p.$eval(sel, (el) => (el as HTMLElement).innerText.trim()).catch(() => '')
const textIs = (p: Page, sel: string, want: string): Promise<string> => settle(() => textOf(p, sel), (t) => t === want, { timeoutMs: 8_000 })
const counts = (p: Page, sel: string, ok: (n: number) => boolean): Promise<number> => settle(() => countOf(p, sel), ok, { timeoutMs: 15_000 })

async function openGear(p: Page): Promise<boolean> {
  if (!check('the app lands on the nav', await appears(p, '[data-testid="nav-gear"]', 60_000))) return false
  await p.click('[data-testid="nav-gear"]', { timeout: 30_000 })
  await p.click('[data-testid="tab-gear"]', { timeout: 30_000 })
  if (!check('the Gear tab has its Era chip', await appears(p, eraChip('gear')))) return false
  await p.fill('[data-testid="gear-search"] input', KUNARK_ITEM)
  return true
}

async function stepGear(app: ElectronApplication, p: Page): Promise<void> {
  check('a Kunark item is listed', (await counts(p, GEAR_ROW, (n) => n === 1)) === 1)
  check('closed, the chip says nothing is left out', (await textOf(p, eraChip('gear'))) === 'Era: all')
  if (!check('the chip opens its menu', await openEraMenu(p, 'gear'))) return
  check('Unknown era is offered and ticked by default (owner 2026-12-12)', (await p.getAttribute(eraRow('gear', 'unknown'), 'data-checked')) === 'true')
  await shootWindow(app, p, 'gear-open')
  await p.click(eraRow('gear', 'kunark'))
  check('unticking Kunark takes the item off the list', (await counts(p, GEAR_ROW, (n) => n === 0)) === 0)
  await shootWindow(app, p, 'gear-no-kunark')
  await closeEraMenu(p, 'gear')
  const says = await textIs(p, eraChip('gear'), 'Era: Classic, Nektropos')
  check('the chip names what is left', says === 'Era: Classic, Nektropos', says)
}

async function stepOtherTabs(p: Page): Promise<void> {
  for (const tab of ['planner', 'bis', 'plan', 'wishlist']) {
    await p.click(`[data-testid="tab-${tab}"]`, { timeout: 30_000 })
    const says = (await appears(p, eraChip(tab))) ? await textOf(p, eraChip(tab)) : 'absent'
    check(`the ${tab} tab keeps its own choice`, says === 'Era: all', says)
  }
}

async function stepMobs(app: ElectronApplication, p: Page): Promise<void> {
  const row = '[data-testid="mobs-result-row"]'
  await p.click('[data-testid="nav-mobs"]', { timeout: 30_000 })
  if (!check('the Mobs tab has its Era chip', await appears(p, eraChip('mobs')))) return
  await p.fill('[data-testid="mobs-search"]', KUNARK_MOB)
  check('a Kunark mob is found', (await counts(p, row, (n) => n === 1)) === 1)
  await openEraMenu(p, 'mobs')
  await shootWindow(app, p, 'mobs-open')
  await p.click(eraRow('mobs', 'kunark'))
  check('unticking Kunark takes it off the search', (await counts(p, row, (n) => n === 0)) === 0)
  await shootWindow(app, p, 'mobs-no-kunark')
  await closeEraMenu(p, 'mobs')
}

async function stepRaidTargets(p: Page): Promise<void> {
  const panel = '[data-testid="boss-era-panel"][data-era="kunark"]'
  await p.click('[data-testid="nav-bosses"]', { timeout: 30_000 })
  if (!check('Raid Targets has its Era chip', await appears(p, eraChip('bosses')))) return
  check('and the Kunark panel, though the Mobs tab leaves Kunark out', (await counts(p, panel, (n) => n === 1)) === 1)
  await setEraRow(p, 'bosses', 'kunark', false)
  check('unticking Kunark takes its panel away', (await counts(p, panel, (n) => n === 0)) === 0)
}

async function stepMaps(app: ElectronApplication, p: Page): Promise<void> {
  const kunarkRow = '[data-testid="voidling-row"]:has-text("Kunark")'
  await p.click('[data-testid="nav-maps"]', { timeout: 30_000 })
  if (!check('the Maps tab has its Era chip beside the views', await appears(p, eraChip('maps')))) return
  await openEraMenu(p, 'maps')
  await shootWindow(app, p, 'maps-open')
  await closeEraMenu(p, 'maps')
  await p.click('[data-testid="maps-tab-voidlings"]')
  const before = await settle(() => p.locator(kunarkRow).count(), (n) => n > 0, { timeoutMs: 15_000 })
  check('the Kunark voidlings are listed', before > 0, String(before))
  await setEraRow(p, 'maps', 'kunark', false)
  const after = await settle(() => p.locator(kunarkRow).count(), (n) => n === 0, { timeoutMs: 15_000 })
  check('unticking Kunark takes them off', after === 0, String(after))
  await p.click('[data-testid="maps-tab-world"]')
  await appears(p, '[data-testid="world-controls"]')
  await shootWindow(app, p, 'maps-no-kunark')
  await p.click('[data-testid="maps-tab-advice"]')
  const says = (await appears(p, eraChip('advice'))) ? await textOf(p, eraChip('advice')) : 'absent'
  check('Where to level keeps its own choice', says === 'Era: all', says)
  await shootWindow(app, p, 'maps-advice')
}

/** The rest carry the same control, each with its own choice (Achievements and the Pet Den draw theirs only over data this fixture has not got). */
async function stepOtherChips(p: Page): Promise<void> {
  for (const [nav, tab] of [['nav-loot', 'loot'], ['nav-tradeskills', 'tradeskills'], ['nav-quests', 'quests']]) {
    await p.click(`[data-testid="${nav}"]`, { timeout: 30_000 })
    const says = (await appears(p, eraChip(tab), 30_000)) ? await textOf(p, eraChip(tab)) : 'absent'
    check(`${tab} has its own Era chip`, says === 'Era: all', says)
  }
}

async function stepRemembered(p: Page): Promise<void> {
  await p.reload()
  if (!(await openGear(p))) return
  const says = await textIs(p, eraChip('gear'), 'Era: Classic, Nektropos')
  check('the choice survives a reload', says === 'Era: Classic, Nektropos', says)
  await setEraRow(p, 'gear', 'kunark', true)
  check('ticking it again brings the item back', (await counts(p, GEAR_ROW, (n) => n === 1)) === 1)
}

async function stepPreferences(p: Page): Promise<void> {
  await openEraMenu(p, 'gear')
  await p.click(eraRow('gear', 'prefs'))
  if (!check("the menu's foot opens Preferences > Expansions", await appears(p, PREFS_CARD))) return
  const box = `[data-testid="pref-expansion-kunark"] input`
  await p.click(box)
  if (!(await openGear(p))) return
  await openEraMenu(p, 'gear')
  const row = await textOf(p, eraRow('gear', 'kunark'))
  check('a release off in Preferences is listed as off everywhere', row.includes('Off everywhere (Preferences)'), row)
  await p.click(eraRow('gear', 'prefs'))
  await appears(p, PREFS_CARD)
  await p.click(box)
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, close } = await launchOnFixture('e2e-planner.log')
  try {
    const page = await mainWindow(app)
    const errors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(String(e)))
    if (await openGear(page)) {
      await stepGear(app, page)
      await stepOtherTabs(page)
      await stepMobs(app, page)
      await stepRaidTargets(page)
      await stepMaps(app, page)
      await stepOtherChips(page)
      await stepRemembered(page)
      await stepPreferences(page)
    }
    check('no renderer console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
    await dumpArtifacts(page, failures.length ? 'era-filter-FAIL' : 'era-filter-pass')
  } finally {
    await close()
  }
  reportRun()
}

void main()
