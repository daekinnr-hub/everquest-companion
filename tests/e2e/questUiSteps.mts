// Steps of tests/e2e/quests-ui.e2e.mts (owner, 2026-12-05, one batch): the Kunark epics banner on the list and
// its button to the epic quests; the list's foot linking eqlwiki.com; the ONE Factions panel on the quest page
// (no run-on "lowers these factions ... Needs:" line; "Needs" a section of its own, a need per line) and on the
// Plan; the side panel's header doors ("Read full Wiki guide", "View on wiki"), its edge dragged wider and
// remembered, full width, docked below, and the other panels keeping their own layout; an item shown by its real
// name. WIRING ONLY: what the panels compute is unit-tested (questsFactionPanel, dockPanel, questPackSpelling).
//
// No named inner functions in a page.evaluate: the test bundler wraps them in __name (BRANCH_NOTES, Quests tab traps).

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import { NODE, openQuest, shoot } from './questsSteps.mjs'

const FIERY = 'The Fiery Avenger'
const TORRID = 'The Torrid Corruptor'
const FRAME = '[data-testid="quests-panel-frame"]'

const toList = async (page: Page): Promise<void> => {
  if (await page.$('[data-testid="quests-to-list"]')) await page.click('[data-testid="quests-to-list"]')
  await page.waitForSelector('[data-testid="quests-browse"]', { timeout: 15_000 })
}

/** The banner, its button to the epics (the list's own chip), and its remembered close. */
export async function stepEpicsBanner(page: Page): Promise<void> {
  await toList(page)
  const b = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="quests-epics-banner"]')
    const title = el?.querySelector('.MuiAlertTitle-root')
    return { phase: el?.getAttribute('data-phase') ?? '', text: el?.textContent ?? '', titleSize: title === null || title === undefined ? 0 : parseFloat(getComputedStyle(title).fontSize), hint: parseFloat(getComputedStyle(document.querySelector('[data-testid="quests-browse"] h1 + p') ?? document.body).fontSize) }
  })
  check('the list opens on the Kunark epics banner, larger than the hint text', b.text.includes('Kunark epics') && b.text.includes('validated') && b.titleSize > b.hint, JSON.stringify(b))
  // Kunark is live from its release date (KUNARK_LAUNCH, 2026-12-08) in a profile that never touched the box,
  // so the banner a fresh profile opens on is the reminder ("are here"), not the "get ready" one.
  check('…in its Kunark-is-here words, Kunark being in play by its date', b.phase === 'after', b.phase)
  await page.mouse.move(0, 0)
  await shoot(page, 'epics-banner', '[data-testid="quests-browse"]')
  await page.click('[data-testid="quests-epics-banner-show"]')
  const epics = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-epics-note"]') !== null || document.querySelectorAll('[data-testid="quests-row"]').length > 0), (v) => v, { timeoutMs: 5_000 })
  const gone = (await page.$('[data-testid="quests-epics-banner-show"]')) === null
  check('its button turns on the Epic quests chip (and goes)', epics && gone)
  await page.click('[data-testid="quests-chip-epic"]')
  await page.click('[data-testid="quests-epics-banner"] button[aria-label="Close"]')
  await openQuest(page, FIERY)
  await toList(page)
  check('closed, it stays closed', (await page.$('[data-testid="quests-epics-banner"]')) === null)
}

/** The list's foot links the wiki the way every wiki link opens (owner: "link the eqlwiki.com on this comment"). */
export async function stepFootLink(page: Page): Promise<void> {
  await toList(page)
  const href = await page.evaluate(() => document.querySelector('[data-testid="quests-foot-wiki"]')?.getAttribute('href') ?? '')
  check('the foot links eqlwiki.com', href === 'https://eqlwiki.com/', href)
}

interface PanelLines {
  runOn: boolean
  label: boolean
  needs: number
  ownLines: boolean
  belowReceipt: boolean
  receipt: number
}

/** The Factions panel's lines: the receipt rows, then the Needs label, then one need per line under it. */
const panelLines = (page: Page, sel: string): Promise<PanelLines> =>
  page.evaluate((s) => {
    const root = document.querySelector(s)
    const label = root?.querySelector('[data-testid="quest-faction-needs-label"]')
    const needs = [...(root?.querySelectorAll('[data-testid="quest-faction-needs-section"] [data-testid="quests-gate"]') ?? [])].map((e) => e.getBoundingClientRect())
    const receipt = [...(root?.querySelectorAll('[data-testid="quests-receipt"] > span') ?? [])].map((e) => e.getBoundingClientRect())
    const lb = label?.getBoundingClientRect()
    const tops = needs.map((r) => Math.round(r.top))
    return {
      runOn: (document.querySelector('[data-testid="quests-view"]')?.textContent ?? '').includes('lowers these factions'),
      label: lb !== undefined,
      needs: needs.length,
      // each need starts its own line, under the label: never beside the label or another need
      ownLines: lb !== undefined && new Set(tops).size === tops.length && needs.every((r) => r.top >= lb.bottom - 1),
      belowReceipt: lb !== undefined && receipt.every((r) => r.bottom <= lb.top + 1),
      receipt: receipt.length
    }
  }, sel)

async function openFold(page: Page, testId: string): Promise<void> {
  const open = await page.evaluate((t) => document.querySelector(`[data-testid="${t}"]`)?.getAttribute('data-open'), testId)
  if (open !== 'true') await page.click(`[data-testid="${testId}-toggle"]`)
  await page.waitForSelector(`[data-testid="${testId}"] [data-testid="quest-factions-body"]`, { timeout: 5_000 })
}

/** The quest page: one Factions panel in its top row, "Needs" on lines of its own; the run-on line is gone. */
export async function stepFactionPanel(page: Page): Promise<void> {
  if (!check('The Torrid Corruptor opens for its Factions panel', await openQuest(page, TORRID))) return
  await settle(() => page.evaluate((s) => document.querySelectorAll(s).length, NODE), (n) => n > 0, { timeoutMs: 15_000 })
  await openFold(page, 'quests-factions')
  const l = await panelLines(page, '[data-testid="quests-factions"]')
  check('no run-on "lowers these factions ... Needs:" line on the quest page', !l.runOn, JSON.stringify(l))
  check('"Needs" is its own section under the receipt rows, each need on its own line', l.label && l.needs > 0 && l.ownLines && l.belowReceipt && l.receipt > 0, JSON.stringify(l))
  await page.mouse.move(0, 0)
  await shoot(page, 'quest-page-factions', '[data-testid="quests-page"]')
}

async function plan(page: Page, name: string): Promise<void> {
  if (!(await openQuest(page, name))) return
  const now = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-plan-toggle"]')?.textContent ?? ''), (t) => t !== '', { timeoutMs: 10_000 })
  if (!now.includes('In plan')) await page.click('[data-testid="quests-plan-toggle"]')
  await settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-plan-toggle"]')?.textContent ?? ''), (t) => t.includes('In plan'), { timeoutMs: 10_000 })
}

/** The Plan draws the same panel: its quests' receipts as one list, each need saying which quest asks it. */
export async function stepPlanFactionPanel(page: Page): Promise<void> {
  await plan(page, TORRID)
  await plan(page, FIERY)
  const door = (await page.$('[data-testid="quests-nav-plan"]')) === null ? '[data-testid="quests-open-plan"]' : '[data-testid="quests-nav-plan"]'
  await page.click(door)
  await page.waitForSelector('[data-testid="quest-plan"]', { timeout: 15_000 })
  await settle(() => page.evaluate((s) => document.querySelectorAll(s).length, NODE), (n) => n > 0, { timeoutMs: 15_000 })
  await openFold(page, 'quest-faction-fold')
  const l = await panelLines(page, '[data-testid="quest-faction-fold"]')
  const forWho = await page.evaluate(() => [...document.querySelectorAll('[data-testid="quest-faction-fold"] [data-testid="quests-gate"]')].some((e) => (e.textContent ?? '').includes(' for ')))
  check('the Plan has the same panel: receipt rows, then "Needs" a need per line, each saying which quest asks it', l.label && l.ownLines && l.belowReceipt && l.receipt > 0 && forWho, JSON.stringify({ ...l, forWho }))
  await page.mouse.move(0, 0)
  await shoot(page, 'plan-page-factions', '[data-testid="quest-plan"]')
}

const frame = (page: Page): Promise<{ mode: string; width: number; left: number; right: number; bottom: number; view: number; winW: number; winH: number } | null> =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (el === null) return null
    const r = el.getBoundingClientRect()
    return { mode: el.getAttribute('data-mode') ?? '', width: Math.round(r.width), left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), view: Math.round(document.querySelector('[data-testid="quests-view"]')?.getBoundingClientRect().width ?? 0), winW: window.innerWidth, winH: window.innerHeight }
  }, FRAME)

/** Drag the panel's left edge by `dx` px. */
async function dragEdge(page: Page, dx: number): Promise<void> {
  const box = await (await page.$('[data-testid="quests-panel-resize"]'))?.boundingBox()
  if (box === undefined || box === null) return
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y, { steps: 4 })
  await page.mouse.move(x + dx, y, { steps: 4 })
  await page.mouse.up()
}

async function openGuide(page: Page): Promise<boolean> {
  await page.click('[data-testid="quests-guide"]')
  return page.waitForSelector('[data-testid="quests-panel"] [data-testid="quest-wiki-text"]', { timeout: 15_000 }).then(() => true).catch(() => false)
}

type Frame = NonNullable<Awaited<ReturnType<typeof frame>>>
const NO_FRAME: Frame = { mode: '', width: -1, left: -1, right: -1, bottom: -1, view: -1, winW: -1, winH: -1 }
const near = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol
const frameNow = async (page: Page, ok: (f: Frame) => boolean = () => true): Promise<Frame> => (await settle(() => frame(page), (f) => f !== null && ok(f), { timeoutMs: 5_000 })) ?? NO_FRAME

/** The quest page header: "Read full Wiki guide", then "View on wiki", once (the steps header has none). */
async function checkDoors(page: Page): Promise<void> {
  const doors = await page.evaluate(() => {
    const guide = document.querySelector('[data-testid="quests-guide"]')
    const wiki = document.querySelector('[data-testid="quests-wiki"]')
    return {
      guide: guide?.textContent,
      wiki: wiki?.textContent,
      order: guide !== null && wiki !== null && (guide.compareDocumentPosition(wiki) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      steps: document.querySelector('[data-testid="quest-steps-guide"], [data-testid="quest-steps-wiki"]') !== null
    }
  })
  check('the quest page header reads "Read full Wiki guide" and next to it "View on wiki", once', doors.guide === 'Read full Wiki guide' && doors.wiki === 'View on wiki' && doors.order && !doors.steps, JSON.stringify(doors))
}

/** Default on the right at its old width; its edge dragged wider, and the width kept for the next opening. */
async function checkResize(page: Page): Promise<void> {
  const top = await page.evaluate(() => document.querySelector('[data-testid="quests-panel"] [data-testid="quest-guide-view-wiki"]')?.getAttribute('href'))
  check('the top of the panel has "View on wiki"', top === 'https://eqlwiki.com/The_Fiery_Avenger', String(top))
  const start = await frameNow(page)
  check('by default the guide sits on the right at its old width', start.mode === 'side' && near(start.width, 380, 2), JSON.stringify(start))
  await page.mouse.move(0, 0)
  await shoot(page, 'guide-default', '[data-testid="quests-view"]')
  await dragEdge(page, -300)
  const wider = await frameNow(page, (f) => f.width > 600)
  check('dragging its edge makes it wider', near(wider.width, 680, 6), JSON.stringify(wider))
  await page.keyboard.press('Escape')
  await openGuide(page)
  const again = await frameNow(page)
  check('closed and opened again, it keeps the width it was left at', near(again.width, wider.width, 2), JSON.stringify(again))
  await page.mouse.move(0, 0)
  await shoot(page, 'guide-resized', '[data-testid="quests-view"]')
}

/** Full width over the window, then docked below across the page. */
async function checkModes(page: Page): Promise<void> {
  await page.click('[data-testid="quests-panel-dock-full"]')
  const full = await frameNow(page, (f) => f.mode === 'full')
  check('"Full width" opens it over the window', full.mode === 'full' && full.width >= full.winW - 48, JSON.stringify(full))
  await page.mouse.move(0, 0)
  await shoot(page, 'guide-full')
  await page.click('[data-testid="quests-panel-dock-below"]')
  const below = await frameNow(page, (f) => f.mode === 'below')
  check('"Dock below" puts it across the page at the bottom of the window', below.mode === 'below' && near(below.width, below.view, 4) && below.bottom <= below.winH, JSON.stringify(below))
  await page.mouse.move(0, 0)
  await shoot(page, 'guide-below')
}

/** The header's two doors, then the guide panel: default, dragged wider (remembered), full width, docked below;
 *  a step's panel keeps its own layout. */
export async function stepGuideDock(page: Page): Promise<void> {
  if (!check('The Fiery Avenger opens for its guide', await openQuest(page, FIERY))) return
  await settle(() => page.evaluate((s) => document.querySelectorAll(s).length, NODE), (n) => n > 0, { timeoutMs: 15_000 })
  await checkDoors(page)
  if (!check('the guide opens in the side panel', await openGuide(page))) return
  await checkResize(page)
  await checkModes(page)
  await page.click('[data-testid="quests-panel-dock-full"]')
  await page.keyboard.press('Escape')
  await page.locator(NODE).first().click()
  const step = await frameNow(page)
  check("a step's panel keeps its own place while the guide is left full width", step.mode === 'side' && near(step.width, 380, 2), JSON.stringify(step))
  await page.keyboard.press('Escape')
}

/** An item the page names by a short word is shown by its real name (Rogue Errands: "badge" is Stald's Badge). */
export async function stepRealNames(page: Page): Promise<void> {
  if (!check('Rogue Errands opens', await openQuest(page, 'Rogue Errands'))) return
  const text = await settle(() => page.evaluate((s) => [...document.querySelectorAll(s)].map((n) => n.textContent ?? '').join(' | '), NODE), (t) => t !== '', { timeoutMs: 15_000 })
  check("the step says Stald's Badge, never the bare word", text.includes("Stald's Badge") && !/\bbadge\b/.test(text), text)
  await page.mouse.move(0, 0)
  await shoot(page, 'real-names', '[data-testid="quest-graph"]')
}

/** Needs already met are one "and N met" line whose hover names them (Armor of Ro Quests meets some with the fixture). */
export async function stepMetNeeds(page: Page): Promise<void> {
  if (!check('Armor of Ro Quests opens', await openQuest(page, 'Armor of Ro Quests'))) return
  await openFold(page, 'quests-factions')
  const m = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="quests-factions"]')
    return {
      met: Number(root?.querySelector('[data-testid="quest-faction-met"]')?.getAttribute('data-count') ?? '0'),
      text: root?.querySelector('[data-testid="quest-faction-met"]')?.textContent ?? '',
      listedMet: root?.querySelectorAll('[data-testid="quest-faction-needs-section"] [data-testid="quests-gate"][data-met="true"]').length ?? -1,
      listed: root?.querySelectorAll('[data-testid="quest-faction-needs-section"] [data-testid="quests-gate"]').length ?? -1
    }
  })
  check('a need already met is not listed; one "and N met" line stands for them', m.met > 0 && m.listedMet === 0 && m.text.includes(`${String(m.met)} met`), JSON.stringify(m))
  await page.hover('[data-testid="quest-faction-met"]')
  const lines = await settle(() => page.evaluate(() => document.querySelectorAll('[data-testid="quest-faction-met-list"] > div').length), (n) => n > 0, { timeoutMs: 5_000 })
  check('its hover names each met need', lines === m.met, `${String(lines)} of ${String(m.met)}`)
  await shoot(page, 'met-needs', '[data-testid="quests-page"]')
  await page.mouse.move(0, 0)
}

/** A redirect to the same item spelled fuller shows the fuller name (Shield of the Devout: Enchanted Platinum Bar). */
export async function stepFullerRedirect(page: Page): Promise<void> {
  if (!check('Shield of the Devout Quest opens', await openQuest(page, 'Shield of the Devout Quest'))) return
  const text = await settle(() => page.evaluate((s) => [...document.querySelectorAll(s)].map((n) => n.textContent ?? '').join(' | '), NODE), (t) => t !== '', { timeoutMs: 15_000 })
  check('the step says Enchanted Platinum Bar, never the short "enchanted platinum"', text.includes('Enchanted Platinum Bar') && !text.includes('enchanted platinum'), text)
  await page.mouse.move(0, 0)
  await shoot(page, 'fuller-redirect', '[data-testid="quest-graph"]')
}

/** Sets the Kunark box in Preferences > Expansions (the throwaway profile), then back to the Quests list; the
 *  banner's phase there, '' when it is closed. */
async function setKunark(page: Page, on: boolean): Promise<string> {
  await page.click('[data-testid="nav-preferences"]', { timeout: 30_000 })
  await page.click('[data-testid="prefs-rail-expansions"]', { timeout: 20_000 })
  const box = '[data-testid="pref-expansion-kunark"] input[type="checkbox"]'
  await page.waitForSelector(box, { timeout: 20_000 })
  if ((await page.isChecked(box)) !== on) await page.click(box)
  await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
  await toList(page)
  const want = on ? '' : 'before'
  return settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-epics-banner"]')?.getAttribute('data-phase') ?? ''), (p) => p === want, { timeoutMs: 10_000 })
}

/** Each banner phase has its own remembered close. Since Kunark went live (2026-12-08) the list opens on the
 *  reminder, which stepEpicsBanner closed; so untick Kunark: the "get ready" banner shows, its own close not yet
 *  used. Tick it again: the reminder stays closed, and the Kunark quests list. Then Warrior Pike Quests: the give
 *  names the head twice and lists it once, counted. Since 2026-12-08 (questSameItem.ts) the hand-in takes one copy
 *  from each step getting it: Footman Moglok's note, the froglok outlander and the rare one, "Froglok Head ×3", as
 *  the page's "Turn in the three heads" says. */
export async function stepKunarkGiveMerge(page: Page): Promise<void> {
  const off = await setKunark(page, false)
  check('with Kunark unticked the banner turns to its "get ready" words, its own close not yet used', off === 'before', off)
  await page.mouse.move(0, 0)
  await shoot(page, 'epics-banner-before', '[data-testid="quests-browse"]')
  const on = await setKunark(page, true)
  check('ticked again, the reminder keeps the close it was given', on === '', on)
  if (!check('Warrior Pike Quests opens with Kunark in play', await openQuest(page, 'Warrior Pike Quests'))) return
  // the turn-in to Warlord Hikyg (the Tree view's "Trooper Head Plans" row; the List names a step by its verb since issue
  // #40): its Turn in names the head once, counted
  await page.click('[data-testid="quest-mode-tree"]')
  const row = page.locator('[data-testid="quest-list-row"]', { hasText: 'Trooper Head Plans' }).first()
  if (!check('the turn-in to Warlord Hikyg is listed', await row.waitFor({ timeout: 15_000 }).then(() => true).catch(() => false))) return
  await row.click()
  const inputs = await settle(() => page.evaluate(() => [...document.querySelectorAll('[data-testid="quests-panel"] [data-testid="quest-focus-input"]')].map((e) => e.textContent ?? '')), (l) => l.length > 0, { timeoutMs: 5_000 })
  check('the head the give names twice is listed once, one copy from each of its three steps: "Froglok Head ×3"', inputs.filter((t) => t.includes('Froglok Head')).length === 1 && inputs.some((t) => t.includes('Froglok Head ×3')), inputs.join(' | '))
  await page.mouse.move(0, 0)
  await shoot(page, 'give-merge-panel', '[data-testid="quests-view"]')
  await page.keyboard.press('Escape')
  await page.click('[data-testid="quest-mode-graph"]')
}
