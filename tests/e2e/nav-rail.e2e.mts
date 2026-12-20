/**
 * Headless Electron spec for the left menu's BETA MARKS and its ICON RAIL (owner, 2026-12-02: "mark
 * quests and the new collections tabs with the (beta) next to them on the side panel"; "also make
 * the sidebar colapsable to the icons with over text").
 *
 * The naming rules and the fold rule are pinned in tests/navRail.test.mts. This proves what only a
 * real window can: the two marks draw on one line beside their names, the collapse button leaves a
 * narrow rail of icons and hands the width to the content, a hover or a keyboard focus shows the
 * tab's name, a click still navigates, a folded group is one "more" mark that reads selected while
 * its hidden row is on screen, the choice survives a reload, and expanding restores the folds.
 * Then hiding (owner, 2026-12-02): the eye hides a row without navigating, a group of hidden rows
 * loses its heading, the tab on screen keeps its row marked, a link still opens a hidden tab, the
 * rail draws no hidden icon and no eye, the list survives a reload, and the foot's "Show hidden (N)"
 * and Preferences > Appearance > Left menu both bring tabs back.
 *
 * Run: `npm run test:e2e -- nav-rail`. Set `EQ_E2E_SHOTS=<folder>` for pictures of each state.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'
import { hoverAt } from './settle.mjs'

const PAPER = '.MuiDrawer-paper'
const TOGGLE = '[data-testid="nav-rail-toggle"]'
const TIP = '.MuiTooltip-tooltip'
const nav = (id: string): string => `[data-testid="nav-${id}"]`

let APP: ElectronApplication | null = null

/** A picture of the hidden window (capturePage, as quest-overlay.e2e.mts takes them). */
async function shoot(p: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '' || APP === null) return
  try {
    const win = await APP.browserWindow(p)
    const b64 = await win.evaluate(async (w) => {
      const b = w.getContentBounds()
      const rect = { x: 0, y: 0, width: b.width, height: b.height }
      w.webContents.invalidate()
      await new Promise((r) => setTimeout(r, 300))
      await w.webContents.capturePage(rect, { stayHidden: true }).catch(() => undefined)
      await new Promise((r) => setTimeout(r, 300))
      return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
  } catch (err) {
    console.log(`shot ${name}: ${String(err)}`)
  }
}

const attr = (p: Page, sel: string, name: string): Promise<string | null> =>
  p.$eval(sel, (el, n) => el.getAttribute(n), name).catch(() => null)
const width = (p: Page, sel: string): Promise<number> =>
  p.$eval(sel, (el) => el.getBoundingClientRect().width).catch(() => -1)
const height = (p: Page, sel: string): Promise<number> =>
  p.$eval(sel, (el) => el.getBoundingClientRect().height).catch(() => -1)
const selected = (p: Page, sel: string): Promise<boolean> =>
  p.$eval(sel, (el) => el.classList.contains('Mui-selected')).catch(() => false)
const tipText = (p: Page): Promise<string> =>
  p.$$eval(TIP, (els) => els.map((e) => (e as HTMLElement).innerText).join(' | ')).catch(() => '')
const railOn = (p: Page): Promise<string | null> => attr(p, '.MuiDrawer-root', 'data-rail')

async function pointerAway(p: Page): Promise<void> {
  await p.mouse.move(600, 400)
  await settle(() => countOf(p, TIP), (n) => n === 0, { timeoutMs: 5_000 })
}

async function stepBeta(page: Page): Promise<void> {
  await page.waitForSelector(nav('quests'), { timeout: 60_000 })
  for (const [id, name] of [['quests', 'Quests'], ['collections', 'Collections'], ['chat', 'Chat']] as const) {
    const mark = await page.$eval(nav(`${id}-beta`), (el) => (el as HTMLElement).innerText).catch(() => '')
    check(`the ${name} row carries "(beta)"`, mark === '(beta)', mark)
    check(`…and is named "${name}, beta"`, (await attr(page, nav(id), 'aria-label')) === `${name}, beta`)
    const sizes = await page.$eval(nav(`${id}-beta`), (el) => ({
      mark: parseFloat(getComputedStyle(el).fontSize),
      name: parseFloat(getComputedStyle(el.previousElementSibling as Element).fontSize)
    })).catch(() => ({ mark: 0, name: 0 }))
    check(`…smaller than the name`, sizes.mark > 0 && sizes.mark < sizes.name, JSON.stringify(sizes))
    const one = Math.abs((await height(page, nav(id))) - (await height(page, nav('maps'))))
    check(`…on one line: the row is as tall as the Maps row`, one < 0.5, String(one))
  }
  // Quests, Collections and Pets (2026-12-04, appViews.ts BETA_VIEWS) carry the mark; pets-tab.e2e checks Pets' own.
  // Quests, Collections, Pets and Chat carry the mark; Gear and Spells do not
  check('Gear and Spells stay unmarked', (await countOf(page, '[data-testid$="-beta"]')) === 4)
  check('the menu is a nav landmark', (await countOf(page, 'nav[aria-label="Main menu"]')) === 1)
  check('the collapse button says what it does', (await attr(page, TOGGLE, 'aria-label')) === 'Collapse menu to icons' && (await attr(page, TOGGLE, 'aria-expanded')) === 'true')
  await shoot(page, '1-expanded-beta')
}

/** Where the collapse button is, and whether it is inside the title bar. */
function toggleBox(p: Page): Promise<{ x: number; w: number; inBar: boolean } | null> {
  return p.$eval(TOGGLE, (el) => {
    const r = el.getBoundingClientRect()
    return { x: r.left, w: r.width, inBar: el.closest('[data-testid="title-bar"]') !== null }
  }).catch(() => null)
}

let expandedToggle: { x: number; w: number; inBar: boolean } | null = null

async function stepCollapse(page: Page): Promise<void> {
  expandedToggle = await toggleBox(page)
  check('the collapse button is in the title bar, not a sidebar row', expandedToggle?.inBar === true && (await countOf(page, `${PAPER} ${TOGGLE}`)) === 0)
  const before = await width(page, '[data-testid="app-content"]')
  await page.click(TOGGLE)
  await pointerAway(page)
  const on = await settle(() => railOn(page), (v) => v === 'true', { timeoutMs: 10_000 })
  check('the collapse button turns the menu into the rail', on === 'true')
  const rail = await width(page, PAPER)
  check('the rail is narrow: an icon and its gutters', rail > 40 && rail < 70, String(rail))
  const centred = await page.$eval(`${nav('quests')} svg`, (svg) => {
    const paper = svg.closest('.MuiDrawer-paper')?.getBoundingClientRect()
    const r = svg.getBoundingClientRect()
    return paper === undefined ? 99 : Math.abs(r.left - paper.left - (paper.right - r.right))
  }).catch(() => 99)
  check('…with the icons centred in it, scrollbar or not', centred <= 1.5, String(centred))
  const toggleAt = await toggleBox(page)
  check('the collapse button stays where it was, in the title bar, over the rail', toggleAt !== null && expandedToggle !== null &&
    Math.abs(toggleAt.x - expandedToggle.x) < 0.5 && toggleAt.inBar && toggleAt.x + toggleAt.w / 2 < rail, JSON.stringify({ toggleAt, expandedToggle }))
  const after = await width(page, '[data-testid="app-content"]')
  check('the content takes the freed width at once', after - before > 140, `${String(before)} -> ${String(after)}`)
  check('no row shows its text in the rail', (await countOf(page, `${PAPER} .MuiListItemText-root`)) === 0)
  const icons = await page.$$eval(`${PAPER} [data-testid^="nav-"]:not([data-testid^="nav-group-"])`, (rows) =>
    rows.filter((r) => r.querySelector('svg') === null).map((r) => r.getAttribute('data-testid')))
  check('every row keeps an icon', icons.length === 0, icons.join(', '))
  check('a row keeps its accessible name', (await attr(page, nav('quests'), 'aria-label')) === 'Quests, beta')
  check('the button now says it expands', (await attr(page, TOGGLE, 'aria-label')) === 'Expand menu' && (await attr(page, TOGGLE, 'aria-expanded')) === 'false')
  check('the current tab stays selected', await selected(page, nav('overview')))
  await shoot(page, '2-rail')
}

async function stepHover(page: Page): Promise<void> {
  const hovered = await hoverAt(page, nav('quests'), 0.5, 0.5)
  const tip = await settle(() => tipText(page), (t) => t.includes('Quests (beta)'), { timeoutMs: 5_000 })
  check('hovering an icon shows its name, with "(beta)"', hovered && tip === 'Quests (beta)', tip)
  await shoot(page, '3-rail-tooltip')
  await pointerAway(page)
  await page.focus(nav('mobs'))
  await page.keyboard.press('Tab')
  const focused = await settle(() => tipText(page), (t) => t === 'Gear', { timeoutMs: 5_000 })
  check('a keyboard focus shows the name too', focused === 'Gear', focused)
  await page.keyboard.press('Escape')
  await pointerAway(page)
}

async function stepNavigate(page: Page): Promise<void> {
  await page.click(nav('maps'))
  const on = await settle(() => selected(page, nav('maps')), (v) => v, { timeoutMs: 10_000 })
  check('clicking an icon navigates, and the icon reads selected', on)
  await page.click(nav('timers'))
  check('…to another tab too', await settle(() => selected(page, nav('timers')), (v) => v, { timeoutMs: 10_000 }))
}

async function stepFold(page: Page): Promise<void> {
  await page.click(nav('group-config'))
  const folded = await settle(() => attr(page, nav('group-config'), 'aria-expanded'), (v) => v === 'false', { timeoutMs: 5_000 })
  check('a press on the group divider folds the group in the rail', folded === 'false')
  const shut = (): Promise<number> =>
    page.$eval(nav('timers'), (el) => el.closest('.MuiCollapse-root')?.getBoundingClientRect().height ?? -1).catch(() => -1)
  const left = await settle(shut, (h) => h >= 0 && h <= 0.5, { timeoutMs: 5_000 })
  check('…its rows hide', left >= 0 && left <= 0.5, String(left))
  check('…and the folded group is one "more" mark that reads selected for the hidden tab', (await countOf(page, `${nav('group-config')} svg`)) === 1 && (await selected(page, nav('group-config'))))
  await pointerAway(page)
  await shoot(page, '4-rail-folded')
}

async function stepReload(page: Page): Promise<void> {
  await page.reload()
  await page.waitForSelector(nav('overview'), { timeout: 60_000 })
  check('the rail survives a reload', (await settle(() => railOn(page), (v) => v === 'true', { timeoutMs: 10_000 })) === 'true')
  check('…and so does the fold', (await attr(page, nav('group-config'), 'aria-expanded')) === 'false')
}

async function stepExpand(page: Page): Promise<void> {
  await page.click(TOGGLE)
  await pointerAway(page)
  check('the button expands the menu again', (await settle(() => railOn(page), (v) => v === 'false', { timeoutMs: 10_000 })) === 'false')
  check('…to its full width', Math.abs((await width(page, PAPER)) - 220) < 0.5)
  check('…with the folded group still folded', (await attr(page, nav('group-config'), 'aria-expanded')) === 'false')
  check('…and the open groups open', (await attr(page, nav('group-stats'), 'aria-expanded')) === 'true')
  check('…and the text back', (await countOf(page, `${PAPER} .MuiListItemText-root`)) > 20)
  await page.click(nav('group-config'))
  await settle(() => attr(page, nav('group-config'), 'aria-expanded'), (v) => v === 'true', { timeoutMs: 5_000 })
}

// ---- hiding tabs (owner, 2026-12-02: "add a tab to IGNORE (eye icon)") ----------------------------

const FOOT = '[data-testid="nav-hidden-open"]'
const opacity = (p: Page, sel: string): Promise<number> =>
  p.$eval(sel, (el) => Number(getComputedStyle(el).opacity)).catch(() => -1)
const text = (p: Page, sel: string): Promise<string> =>
  p.$eval(sel, (el) => (el as HTMLElement).innerText).catch(() => '')
const gone = (p: Page, sel: string): Promise<boolean> => settle(() => countOf(p, sel), (n) => n === 0, { timeoutMs: 5_000 }).then((n) => n === 0)
const back = (p: Page, sel: string): Promise<boolean> => settle(() => countOf(p, sel), (n) => n === 1, { timeoutMs: 5_000 }).then((n) => n === 1)

async function hideRow(p: Page, id: string): Promise<void> {
  await hoverAt(p, nav(id), 0.5, 0.5)
  await p.click(`[data-testid="nav-hide-${id}"]`)
}

async function stepHide(page: Page): Promise<void> {
  await page.click(nav('overview'))
  check('the eye is out of sight until a row is hovered', (await opacity(page, '[data-testid="nav-hide-mobs"]')) === 0)
  await hoverAt(page, nav('maps'), 0.5, 0.5)
  const shown = await settle(() => opacity(page, '[data-testid="nav-hide-maps"]'), (o) => o === 1, { timeoutMs: 5_000 })
  check('hovering a row shows its eye', shown === 1, String(shown))
  check('Preferences has no eye: it can never be hidden', (await countOf(page, '[data-testid="nav-hide-preferences"]')) === 0)
  check('no row shows a "Show hidden" control while nothing is hidden', (await countOf(page, FOOT)) === 0)
  await shoot(page, '5-eye-on-hover')
  await page.click('[data-testid="nav-hide-maps"]')
  check('the eye hides the Maps row', await gone(page, nav('maps')))
  check('…without navigating', await selected(page, nav('overview')))
  check('…and the foot says "Show hidden (1)"', (await text(page, FOOT)).includes('Show hidden (1)'), await text(page, FOOT))
  for (const id of ['motes', 'alerts', 'macros', 'overlays', 'timers']) await hideRow(page, id)
  check('a group with every tab hidden loses its heading', await gone(page, nav('group-config')))
  await page.click('[data-testid="overview-open-leveling"]')
  await hideRow(page, 'leveling')
  check('hiding the tab on screen keeps its row, marked hidden', (await attr(page, nav('leveling'), 'data-hidden')) === 'true' &&
    (await attr(page, '[data-testid="nav-hide-leveling"]', 'data-pinned')) === 'true' && (await selected(page, nav('leveling'))))
  await page.click(nav('overview'))
  check('…and it goes once the player leaves the tab', await gone(page, nav('leveling')))
  await page.click('[data-testid="overview-open-leveling"]')
  check('a hidden tab still opens from a link, its row back while it is on screen', await back(page, nav('leveling')) && (await selected(page, nav('leveling'))))
  await page.click(nav('overview'))
  await pointerAway(page)
  await shoot(page, '6-expanded-hidden')
}

async function stepHiddenInRail(page: Page): Promise<void> {
  await page.click(TOGGLE)
  await pointerAway(page)
  await settle(() => railOn(page), (v) => v === 'true', { timeoutMs: 10_000 })
  check('in the rail a hidden tab has no icon', (await countOf(page, nav('maps'))) === 0 && (await countOf(page, nav('group-config'))) === 0)
  check('…the rail has no eye', (await countOf(page, '[data-testid^="nav-hide-"]')) === 0)
  check('…and the foot keeps a "Show hidden" icon', (await attr(page, FOOT, 'aria-label')) === 'Show hidden (7)', String(await attr(page, FOOT, 'aria-label')))
  await shoot(page, '7-rail-hidden')
  await page.reload()
  await page.waitForSelector(nav('overview'), { timeout: 60_000 })
  check('the hidden tabs survive a reload', (await countOf(page, nav('maps'))) === 0 && (await countOf(page, FOOT)) === 1)
  await page.click(TOGGLE)
  await pointerAway(page)
  await settle(() => railOn(page), (v) => v === 'false', { timeoutMs: 10_000 })
}

async function stepRestore(page: Page): Promise<void> {
  await page.click(FOOT)
  await settle(() => countOf(page, '[data-testid="nav-hidden-show-maps"]'), (n) => n === 1, { timeoutMs: 5_000 })
  await shoot(page, '8-show-hidden-menu')
  await page.click('[data-testid="nav-hidden-show-maps"]')
  check('the foot list shows a tab again', await back(page, nav('maps')))
  check('…and counts down', (await text(page, FOOT)).includes('Show hidden (6)'))
  await page.click('[data-testid="nav-hidden-show-all"]')
  check('"Show all" brings every tab back', await back(page, nav('group-config')) && (await countOf(page, nav('timers'))) === 1)
  check('…and the foot control goes', await gone(page, FOOT))
  await page.keyboard.press('Escape')
}

async function stepPrefs(page: Page): Promise<void> {
  await hideRow(page, 'maps')
  await page.click(nav('preferences'))
  await page.click('[data-testid="prefs-rail-textsize"]', { timeout: 15_000 })
  const box = '[data-testid="pref-nav-show-maps"]'
  await page.waitForSelector(box, { timeout: 15_000 })
  const ticked = (id: string): Promise<boolean> =>
    page.$eval(`[data-testid="pref-nav-show-${id}"] input`, (el) => (el as HTMLInputElement).checked).catch(() => true)
  check('Preferences lists the hidden tab unticked', !(await ticked('maps')) && (await ticked('quests')))
  check('…and lists no Preferences box', (await countOf(page, '[data-testid="pref-nav-show-preferences"]')) === 0)
  await page.locator('[data-testid="pref-nav-tabs"]').scrollIntoViewIfNeeded().catch(() => undefined)
  await shoot(page, '9-prefs-tabs')
  await page.click(box)
  check('ticking it shows the tab in the menu again', await back(page, nav('maps')))
  await page.click('[data-testid="pref-nav-show-quests"]')
  check('unticking one hides it from the menu', await gone(page, nav('quests')))
  await page.click('[data-testid="pref-nav-show-quests"]')
  check('…and ticking brings it back', await back(page, nav('quests')))
}

// ---- the eye's size and gap; where the app opens (owner, 2026-12-02, round 3) --------------------

interface EyeGeo { gap: number; size: number; markRight: number; eyeLeft: number; scrolls: boolean }

/** The eye on `id`'s row: its gap from the menu's content edge (its scrollbar, when it scrolls), its
 *  drawn icon size, and where "(beta)" ends against where the eye starts. */
function eyeGeo(p: Page, id: string): Promise<EyeGeo | null> {
  return p.evaluate((rowId) => {
    const paper = document.querySelector<HTMLElement>('.MuiDrawer-paper')
    const eye = document.querySelector(`[data-testid="nav-hide-${rowId}"]`)
    if (paper === null || eye === null) return null
    const box = paper.getBoundingClientRect()
    const e = eye.getBoundingClientRect()
    const svg = eye.querySelector('svg')?.getBoundingClientRect()
    const mark = document.querySelector(`[data-testid="nav-${rowId}-beta"]`)?.getBoundingClientRect()
    return {
      gap: box.left + paper.clientLeft + paper.clientWidth - e.right,
      size: svg?.width ?? 0,
      markRight: mark?.right ?? 0,
      eyeLeft: e.left,
      scrolls: paper.scrollHeight > paper.clientHeight
    }
  }, id)
}

async function menuSizes(p: Page, textPx: number | null, rowPx: number | null): Promise<void> {
  await p.evaluate(([t, r]) => {
    for (const [k, v] of [['eq.nav.textPx', t], ['eq.nav.rowPx', r]] as const) {
      if (v === null) localStorage.removeItem(k)
      else localStorage.setItem(k, String(v))
    }
  }, [textPx, rowPx] as const)
  await p.reload()
  await p.waitForSelector(nav('quests'), { timeout: 60_000 })
}

/** One menu size: the eye's size, gap and clearance on the Quests row. Returns whether it scrolled. */
async function checkEyeAt(page: Page, textPx: number, rowPx: number): Promise<boolean | null> {
  await menuSizes(page, textPx, rowPx)
  const g = await eyeGeo(page, 'quests')
  const want = Math.round(Math.round(textPx * 1.5) * 0.75)
  const tag = `${String(textPx)}px text, ${String(rowPx)}px rows (${g?.scrolls === true ? 'scrolling' : 'not scrolling'})`
  const geo = JSON.stringify(g)
  check(`${tag}: the eye is sized like the row (${String(want)}px)`, g !== null && Math.abs(g.size - want) < 0.5, geo)
  check(`${tag}: …with a gap from the menu edge or its scrollbar`, g !== null && g.gap >= 3, geo)
  check(`${tag}: …and clear of "(beta)"`, g !== null && g.markRight > 0 && g.eyeLeft >= g.markRight, geo)
  return g?.scrolls ?? null
}

/** The crossed eye pinned on the tab on screen, at the largest menu. */
async function checkPinnedEye(page: Page, want: number): Promise<void> {
  await page.click(nav('quests'))
  await hideRow(page, 'quests')
  const pinned = await eyeGeo(page, 'quests')
  check('the pinned crossed eye keeps the same size and gap', pinned !== null && Math.abs(pinned.size - want) < 0.5 && pinned.gap >= 3, JSON.stringify(pinned))
  await hoverAt(page, nav('mobs'), 0.5, 0.5)
  await shoot(page, '11-eye-16px-scrolling-pinned')
  await page.click('[data-testid="nav-hide-quests"]')
  await page.click(nav('overview'))
}

async function stepEyeSizes(page: Page): Promise<void> {
  const seen = new Set<boolean | null>()
  // The smallest menu must fit without scrolling: the window grows for that one measurement, so a new
  // tab row (Chat, 2026-12-06) cannot turn the non-scrolling case into a scrolling one.
  const win = APP === null ? null : await APP.browserWindow(page)
  const before = win === null ? null : await win.evaluate((w) => { const s = w.getContentSize(); w.setContentSize(s[0] ?? 1280, 1400); return s })
  seen.add(await checkEyeAt(page, 12, 24))
  if (win !== null && before !== null) await win.evaluate((w, s) => { w.setContentSize(s[0] ?? 1280, s[1] ?? 800) }, before)
  await hoverAt(page, nav('mobs'), 0.5, 0.5)
  await shoot(page, '10-eye-12px-not-scrolling')
  seen.add(await checkEyeAt(page, 16, 24))
  seen.add(await checkEyeAt(page, 12, 48))
  seen.add(await checkEyeAt(page, 16, 48))
  await checkPinnedEye(page, Math.round(Math.round(16 * 1.5) * 0.75))
  check('both a scrolling and a non-scrolling menu were measured', seen.has(true) && seen.has(false), [...seen].join(','))
  await menuSizes(page, null, null)
}

async function stepLanding(page: Page): Promise<void> {
  await page.click(nav('overview'))
  await hideRow(page, 'overview')
  await page.click(nav('maps'))
  check('Overview hidden: its row goes once the player leaves it', await gone(page, nav('overview')))
  await page.reload()
  await page.waitForSelector(nav('maps'), { timeout: 60_000 })
  check('…and a relaunch opens on the last page, with no Overview row', (await settle(() => selected(page, nav('maps')), (v) => v, { timeoutMs: 10_000 })) &&
    (await countOf(page, nav('overview'))) === 0)
  await pointerAway(page)
  await shoot(page, '12-landing-last-page')
  await hideRow(page, 'maps')
  await page.reload()
  await page.waitForSelector(nav('combat'), { timeout: 60_000 })
  check('the last page hidden too: a relaunch opens the first visible tab', (await settle(() => selected(page, nav('combat')), (v) => v, { timeoutMs: 10_000 })) &&
    (await countOf(page, nav('maps'))) === 0 && (await countOf(page, nav('overview'))) === 0)
  await pointerAway(page)
  await shoot(page, '13-landing-first-visible')
  await page.click(FOOT)
  await page.click('[data-testid="nav-hidden-show-all"]')
  check('Show all brings Overview back', await back(page, nav('overview')))
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, close } = await launchOnFixture('e2e-leveling.log')
  APP = app
  const page = await mainWindow(app)
  const consoleErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  try {
    await stepBeta(page)
    await stepCollapse(page)
    await stepHover(page)
    await stepNavigate(page)
    await stepFold(page)
    await stepReload(page)
    await stepExpand(page)
    await stepHide(page)
    await stepHiddenInRail(page)
    await stepRestore(page)
    await stepPrefs(page)
    await stepEyeSizes(page)
    await stepLanding(page)
    check('no renderer console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  } catch (err) {
    check('the spec ran to completion', false, String(err))
  } finally {
    if (failures.length > 0) await dumpArtifacts(page, 'nav-rail')
    await close()
  }
  reportRun()
}

void main()
