/**
 * Headless Electron test of a quest whose page leads through other quests (owner, 2026-12-16, the Monk Epic Quest): one
 * place per quest, the last box named by what it gives, no "Next" box pointing back; "Expand earlier quests" in the
 * Graph and the List, kept over a relaunch; a hovered box's lines lit; a step beside what it feeds with Group by zone and
 * Hide complete on (owner, the same day); one way to the robe, the other on its box, kept over a relaunch
 * (questWaysSteps.mts); Grab from bank, in the tab and the overlay (owner, the same day). WIRING ONLY; the rules are tests/questsPrereqPlace.test.mts,
 * tests/questsEarlier.test.mts, tests/questsLinks.test.mts and tests/questsRows.test.mts.
 *
 * Run: `npm run test:e2e -- quest-earlier`. Set `EQ_E2E_SHOTS=<folder>` for pictures at 2300 and 1280 px.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture, type FixtureLog } from './logFixture.mjs'
import { nodeSel, openQuest } from './questsSteps.mjs'
import { stepLargest } from './questEarlierLargeSteps.mjs'
import { capture, resize, type App } from './questEarlierShots.mjs'
import { stepOneOf, stepPlanOptional, stepWays } from './questWaysSteps.mjs'
import { stepKaiaren } from './questKaiarenSteps.mjs'
import { stepGrab, stepGrabOverlay } from './questGrabSteps.mjs'

const MONK = 'Monk Epic Quest'
const PLAN = [MONK, 'Monk Headband Quests', 'Monk Sash Quests', 'Monks of The Whistling Fist', 'The Lost Circle', 'Shaman Epic Quest', 'Scaled Mystic Armor Quests']
const BAND = 'q:Monk Headband Quests'
const SASH = 'q:Monk Sash Quests'
const BUTTON = '[data-testid="quest-earlier"]'
const EPICS = '[data-testid="quests-chip-epic"]'

const has = (page: Page, sel: string): Promise<boolean> => page.evaluate((s) => document.querySelector(s) !== null, sel)
const text = (page: Page, sel: string): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel)
const keys = (page: Page, sel = '[data-testid="quest-node"]'): Promise<string[]> => page.evaluate((s) => [...document.querySelectorAll(s)].map((n) => n.getAttribute('data-key') ?? ''), sel)
const comes = (page: Page, sel: string, there: boolean): Promise<boolean> => settle(() => has(page, sel), (h) => h === there, { timeoutMs: 15_000 }).then((h) => h === there)

/** An inventory export like the owner's: some of the way through the headbands, the Idol in the bank. */
function stageInventory(log: FixtureLog): void {
  const row = (...cells: string[]): string => cells.join('\t')
  const items: [string, string, number][] = [['General 1', 'Gnoll Pup Scalp', 2], ['General 2', "Dareb's Skull", 1], ['General 3', 'Head of Shen', 1], ['General 4', 'Head of Ghanex Drah', 1], ['General 5', 'Code of Zan Fi', 1], ['Bank1-Slot2', 'Immortals', 1], ['General 7', 'Charred Scale', 1], ['Bank 1', 'The Idol', 1], ['Bank4', 'Storage Trunk', 1], ['Bank4-Slot44', 'Silk Swatch', 92], ['Bank5', 'Shadow Wolf Pelt', 3], ['Hoard 12', "Song: Jonthan's Whistling Warsong", 1]]
  writeFileSync(join(log.installDir, 'Primitive_freeport-Inventory.txt'), [row('Location', 'Name', 'ID', 'Count', 'Slots'), ...items.map(([at, name, n], i) => row(at, name, String(1000 + i), String(n), '0'))].join('\n'))
}

async function openTab(page: Page): Promise<void> {
  await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
  // the list, or the page the last session left open
  await settle(() => has(page, '[data-testid="quests-row"], [data-testid="quests-to-list"]'), (h) => h, { timeoutMs: 60_000 })
}

/** The list with its Epic quests chip on (epics only) or off. */
async function listWithEpics(page: Page, on: boolean): Promise<void> {
  if (await has(page, '[data-testid="quests-to-list"]')) await page.click('[data-testid="quests-to-list"]')
  await page.waitForSelector(EPICS, { timeout: 15_000 })
  if ((await page.getAttribute(EPICS, 'aria-pressed')) !== String(on)) await page.click(EPICS)
}

async function openEpic(page: Page): Promise<boolean> {
  await listWithEpics(page, true)
  return (await openQuest(page, MONK)) && comes(page, '[data-testid="quest-node"]', true)
}

/** Each quest once, where it is used; the last box; nothing after it. */
async function stepOnePlace(page: Page): Promise<void> {
  const all = await keys(page)
  check('the headband and sash quests are boxes; the two quests the page writes out are not', all.includes(BAND) && all.includes(SASH) && !all.includes('q:The Lost Circle') && !all.includes('q:Monks of The Whistling Fist'), all.filter((k) => k.startsWith('q:')).join(', '))
  check('no bare Purple Headband beside its quest', !all.includes('i:purple headband'))
  const last = await text(page, nodeSel(`r:${MONK}`))
  check('the last box gives the Celestial Fists', last.includes('Celestial Fists') && !last.includes('Robe'), last)
  check('the robe step names the quest it is', (await text(page, nodeSel('i:robe of the lost circle'))).includes('Monks of The Whistling Fist'))
  const other = '[data-testid="quest-node-box"][data-key="i:robe of the lost circle"] [data-testid="quest-way-other"]'
  check('the quicker way is on its box', (await text(page, other)) === 'Show alternative option' && ((await page.getAttribute(other, 'title')) ?? '').startsWith('Alternative: kill Brother Zephyl or Brother Qwinn'), await text(page, other))
  check('no "Next" box leads back to a quest before this one', !(await has(page, '[data-testid="quest-used-by"]')))
}

/** The final box's left edge on screen: it stays while columns come in on the left. */
const finalLeft = (page: Page): Promise<number> => page.evaluate((s) => Math.round(document.querySelector(s)?.getBoundingClientRect().left ?? -1), nodeSel(`r:${MONK}`))

async function stepExpand(page: Page): Promise<void> {
  check('"Expand earlier quests (2)" in the steps bar', (await text(page, `[data-testid="quest-steps-bar"] ${BUTTON}`)) === 'Expand earlier quests (2)')
  const before = await keys(page)
  // the last steps in view, so the growth on the left would push them out
  await page.evaluate(() => document.querySelector('[data-testid="quest-graph"]')?.scrollTo({ left: 99_999 }))
  const at = await finalLeft(page)
  await page.click(BUTTON)
  const open = await comes(page, nodeSel('i:gnoll pup scalp'), true)
  const now = await keys(page)
  check('a press opens both quests in place', open && now.includes('r:Monk Sash Quests') && now.length > before.length, `${String(before.length)} -> ${String(now.length)}`)
  check('every step that was there still is, and none twice', before.every((k) => now.includes(k)) && new Set(now).size === now.length)
  const moved = Math.abs((await finalLeft(page)) - at)
  check('the player\'s place holds as the graph grows on the left', moved <= 2, `${String(moved)} px`)
  check('one set of scalps is asked, with the two held', (await text(page, nodeSel('i:gnoll pup scalp'))).includes('2 / 4'), await text(page, nodeSel('i:gnoll pup scalp')))
  check('the button now folds them', (await text(page, BUTTON)) === 'Fold earlier quests')
}

/** A box shut by hand stays shut and is counted; the List follows the same choice. */
async function stepHandAndList(page: Page): Promise<void> {
  await page.click(nodeSel(BAND))
  const shut = await comes(page, nodeSel('i:gnoll pup scalp'), false)
  check('a box folded by hand folds alone and is counted again', shut && (await text(page, BUTTON)) === 'Expand earlier quests (1)' && (await has(page, nodeSel('r:Monk Sash Quests'))), await text(page, BUTTON))
  await page.keyboard.press('Escape')
  await page.click('[data-testid="quest-mode-list"]')
  const row = '[data-testid="quest-list-row"]'
  check('the List shows the same: the sash quest open, the headband quest shut', (await comes(page, `${row}[data-key="r:Monk Sash Quests"]`, true)) && !(await has(page, `${row}[data-key="i:gnoll pup scalp"]`)))
  await page.click(BUTTON)
  check('the press works in the List', await comes(page, `${row}[data-key="i:gnoll pup scalp"]`, true))
}

interface Lit {
  in: string[]
  out: string[]
  boxesIn: string[]
  boxesOut: string[]
  dim: number
}
/** What is lit now: the lines by way, the boxes at their other ends, and how strong an unlinked box is. */
async function litNow(page: Page): Promise<Lit> {
  const raw = await page.evaluate(() => ({
    lines: [...document.querySelectorAll<SVGPathElement>('[data-testid="quest-lit"] path[data-way]')].map((p) => [p.dataset.way ?? '', (p.dataset.way === 'in' ? p.dataset.from : p.dataset.to) ?? '']),
    boxes: [...document.querySelectorAll<HTMLElement>('[data-link]')].map((b) => [b.dataset.link ?? '', b.dataset.linkKey ?? '']),
    other: [...document.querySelectorAll('[data-lit] [data-link-key]:not([data-link])')].slice(0, 1).map((b) => Number(getComputedStyle(b).opacity))
  }))
  const of = (rows: string[][], way: string): string[] => rows.filter(([w]) => w === way).map(([, k]) => k ?? '').sort()
  return { in: of(raw.lines, 'in'), out: of(raw.lines, 'out'), boxesIn: of(raw.boxes, 'in'), boxesOut: of(raw.boxes, 'out'), dim: raw.other[0] ?? 1 }
}

const ROBE = 'i:robe of the lost circle'
const NEEDS = ['i:needle of the void', 'i:rare robe pattern', 'i:shadow silk', "i:song: jonthan's whistling warsong"]

/** A box hovered, then focused from the keyboard, lights its own lines; the words keep clear of it. */
async function stepHover(app: App, page: Page): Promise<void> {
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'center', inline: 'center' }), nodeSel(ROBE))
  // the kind line: the item's name has its own card
  await page.hover(`${nodeSel(ROBE)} .qn-k`)
  const lit = await settle(() => litNow(page), (l) => l.in.length > 0 && l.dim < 0.7, { timeoutMs: 5_000 })
  check('hover: the lines in come from what the robe needs, the line out goes to what it is for', JSON.stringify([lit.in, lit.out]) === JSON.stringify([NEEDS, ['i:robe of the whistling fists']]), JSON.stringify(lit))
  check('the boxes at their other ends are marked the same way, the rest step back', JSON.stringify(lit.boxesIn) === JSON.stringify(lit.in) && JSON.stringify(lit.boxesOut) === JSON.stringify(lit.out) && lit.dim < 0.7, String(lit.dim))
  const tip = await page.waitForSelector('[data-testid="quest-graph-tip"]', { timeout: 5_000 }).then((t) => t.boundingBox(), () => null)
  const box = await page.evaluate((s) => document.querySelector(s)?.getBoundingClientRect().toJSON() as { top: number; bottom: number }, nodeSel(ROBE))
  check('the hover words stand above or below the box, not on it', tip !== null && (tip.y >= box.bottom || tip.y + tip.height <= box.top), JSON.stringify([tip, box]))
  check('they are the words the box always had', (await text(page, '[data-testid="quest-graph-tip"]')).includes('Combine Shadow Silk, Needle of the Void'))
  await capture(app, page, 'hover-robe-2300', { still: true })
  await page.mouse.move(2, 2)
  const off = await settle(() => litNow(page), (l) => l.in.length === 0, { timeoutMs: 5_000 })
  check('away: everything is back', off.in.length + off.out.length + off.boxesIn.length + off.boxesOut.length === 0 && off.dim === 1 && !(await has(page, '[data-testid="quest-graph-tip"]')))
  await page.evaluate((s) => document.querySelector<HTMLElement>(s)?.focus(), nodeSel(ROBE))
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  const key = await settle(() => litNow(page), (l) => l.in.length + l.out.length > 0, { timeoutMs: 5_000 })
  check('the keyboard\'s focus lights a box too', key.in.length + key.out.length > 0, JSON.stringify(key))
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const ms = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll<HTMLElement>('[data-testid="quest-node"]')]
    const all = boxes.map((b) => {
      const t = performance.now()
      b.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
      // the style and layout a frame would then do
      document.body.getBoundingClientRect()
      return performance.now() - t
    })
    document.querySelector('[data-link-key]')?.parentElement?.dispatchEvent(new PointerEvent('pointerleave'))
    all.sort((a, b) => a - b)
    return { boxes: all.length, median: all[Math.floor(all.length / 2)] ?? 0, worst: all[all.length - 1] ?? 0 }
  })
  console.log(`note: a hover over ${String(ms.boxes)} boxes takes ${ms.median.toFixed(2)} ms (median), ${ms.worst.toFixed(2)} ms at worst, style and layout included`)
}

/** The box whose first line reads `verb`: its place in the graph. */
const boxAt = (page: Page, verb: string): Promise<{ left: number; top: number; right: number } | null> =>
  page.evaluate((v) => {
    const box = [...document.querySelectorAll('[data-testid="quest-node"]')].find((n) => n.querySelector('.qn-k')?.textContent?.includes(v))
    const r = box?.getBoundingClientRect()
    return r === undefined ? null : { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right) }
  }, verb)

/** The owner's view (2026-12-16): Group by zone and Hide complete on, earlier quests open, the Charred Scale looted: "why
 *  stack this step way up at the top instead of directly to the left?" */
async function stepBeside(app: App, page: Page): Promise<void> {
  await page.click('[data-testid="quest-zones"]')
  await page.click('[data-testid="quest-hide-done"]')
  const hidden = await settle(() => boxAt(page, 'Kill Eejag'), (b) => b === null, { timeoutMs: 15_000 })
  const [scale, gwan] = [await boxAt(page, 'Give to a presence'), await boxAt(page, 'Kill Gwan')]
  check('the Charred Scale hand-in stands directly left of Kill Gwan', hidden === null && scale !== null && gwan !== null && Math.abs(scale.top - gwan.top) <= 1 && gwan.left - scale.right < 60, JSON.stringify([hidden, scale, gwan]))
  await resize(app, 1900, 1500)
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'nearest', inline: 'center' }), nodeSel('i:breath of gwan'))
  await capture(app, page, 'monk-owner-view-1900')
  await resize(app, 2300, 1500)
  await page.click('[data-testid="quest-hide-done"]')
  await page.click('[data-testid="quest-zones"]')
  check('both off again: every step is back', await comes(page, nodeSel('i:charred scale'), true))
}

async function shots(app: App, page: Page): Promise<void> {
  for (const [w, h] of [[2300, 1500], [1280, 1300]] as const) {
    await resize(app, w, h)
    for (const mode of ['graph', 'list'] as const) {
      await page.click(`[data-testid="quest-mode-${mode}"]`).catch(() => undefined)
      await capture(app, page, `monk-expanded-${mode}-${String(w)}`)
    }
    await page.click('[data-testid="quest-mode-graph"]').catch(() => undefined)
  }
}

async function firstRun(log: FixtureLog, userData: string): Promise<void> {
  const app = await launchOnFixture(log, { userData })
  try {
    const page = await mainWindow(app.app)
    await resize(app.app, 2300, 1500)
    await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60_000 })
    await openTab(page)
    if (!check('the Monk Epic Quest opens', await openEpic(page))) throw new Error('nothing below can be asserted')
    await stepWays(app.app, page)
    await stepOnePlace(page)
    await stepKaiaren(app.app, page)
    await capture(app.app, page, 'monk-graph-2300')
    await page.click('[data-testid="quest-mode-list"]')
    await capture(app.app, page, 'monk-list-2300')
    await page.click('[data-testid="quest-mode-graph"]')
    await resize(app.app, 1280, 1300)
    await capture(app.app, page, 'monk-graph-1280')
    await resize(app.app, 2300, 1500)
    await stepGrab(app.app, page)
    await stepExpand(page)
    await capture(app.app, page, 'monk-expanded-right-2300')
    await stepBeside(app.app, page)
    await stepHover(app.app, page)
    await stepHandAndList(page)
    await page.click('[data-testid="quest-mode-graph"]')
    await shots(app.app, page)
    await resize(app.app, 2300, 1500)
    await stepLargest(app.app, page, log)
    await listWithEpics(page, true)
    if (await openQuest(page, 'Shaman Epic Quest')) await stepOneOf(app.app, page)
    await openEpic(page)
    await stepGrabOverlay(app.app, page)
    if ((process.env.EQ_E2E_SHOTS ?? '') !== '') await planShots(app.app, page)
    if (failures.length) await dumpArtifacts(page, 'quest-earlier-FAIL')
  } finally {
    await app.close()
  }
}

/** The owner's seven quests in one plan, for a person to look at. */
async function planShots(app: App, page: Page): Promise<void> {
  for (const q of PLAN) {
    await listWithEpics(page, / Epic Quest$/.test(q))
    if (await openQuest(page, q)) await page.click('[data-testid="quests-plan-toggle"]')
  }
  await page.click('[data-testid="quests-nav-plan"]')
  await comes(page, '[data-testid="quest-node"]', true)
  for (const [w, h] of [[2300, 2400], [1280, 1800]] as const) {
    await resize(app, w, h)
    for (const mode of ['graph', 'list'] as const) {
      await page.click(`[data-testid="quest-mode-${mode}"]`).catch(() => undefined)
      await capture(app, page, `plan-${mode}-${String(w)}`)
    }
    await page.click('[data-testid="quest-mode-graph"]').catch(() => undefined)
  }
}

/** A relaunch: the choice is kept, and the button folds what it opened. */
async function secondRun(log: FixtureLog, userData: string): Promise<void> {
  const app = await launchOnFixture(log, { userData })
  try {
    const page = await mainWindow(app.app)
    await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60_000 })
    await openTab(page)
    check('after a relaunch the way picked is kept, and the earlier quests are open again', (await openEpic(page)) && (await comes(page, nodeSel('i:gnoll pup scalp'), true)))
    await page.click(BUTTON)
    check('"Fold earlier quests" shuts them all', (await comes(page, nodeSel('i:gnoll pup scalp'), false)) && !(await has(page, nodeSel('r:Monk Sash Quests'))) && (await text(page, BUTTON)) === 'Expand earlier quests (2)')
    await stepPlanOptional(app.app, page, async () => {
      await listWithEpics(page, false)
      return openQuest(page, 'Monk Headband Quests')
    })
  } finally {
    await app.close()
  }
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log')
  stageInventory(log)
  const userData = makeUserData()
  try {
    await firstRun(log, userData)
    await secondRun(log, userData)
  } finally {
    await log.dispose()
    await removeUserData(userData)
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
