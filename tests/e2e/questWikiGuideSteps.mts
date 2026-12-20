// A step of tests/e2e/quests.e2e.mts (owner, 2026-12-05: "please add in a button or tab or section a user can
// see the wiki guide"; Malkil: "as long as it's attributed"; then the owner: "Guide needs to be optional they
// can read, I like my graph and tree list and map options ... just not the primary thing"). Graph / List stay
// the only views; the quiet "Read full Wiki guide" link beside "View on wiki" (the page header) opens the page's own text in the tab's side
// panel, the graph still on screen beside it, under its credit line (page, revision, contributors, licence
// deed); a catalog quest named in the text opens that quest, Back returns with the guide open again, and Esc
// closes it with the graph untouched. WIRING ONLY: the converter is tests/wikiText.test.mts, the shipped
// chunks tests/questGuide.test.mts.
//
// No named inner functions in a page.evaluate: the test bundler wraps them in __name (BRANCH_NOTES, Quests
// tab traps).

import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import { openQuest, shoot } from './questsSteps.mjs'

const FIERY = 'The Fiery Avenger'
const ZIMEL = "Zimel's Blades (SoulFire)"
const PANEL_TEXT = '[data-testid="quests-panel"] [data-testid="quest-wiki-text"]'

const pageOpen = (page: Page): Promise<string | null> => page.evaluate(() => document.querySelector('[data-testid="quests-page"]')?.getAttribute('data-page') ?? null)
const nodeCount = (page: Page): Promise<number> => page.evaluate(() => document.querySelectorAll('[data-testid="quest-node"]').length)

/** What the panel's text and credit say: the Walkthrough heading, no raw wikitext, the credit above the text. */
const guideText = (page: Page): Promise<{ walkthrough: boolean; raw: boolean; credit: string; above: boolean }> =>
  page.evaluate(() => {
    const textEl = document.querySelector('[data-testid="quests-panel"] [data-testid="quest-wiki-text"]')
    const creditEl = document.querySelector('[data-testid="quests-panel"] [data-testid="quest-wiki-credit"]')
    const text = textEl?.textContent ?? ''
    return {
      walkthrough: [...(textEl?.querySelectorAll('h3') ?? [])].some((h) => h.textContent === 'Walkthrough'),
      raw: ['{{', '}}', '[[File:', 'questTopTable'].some((m) => text.includes(m)),
      credit: creditEl?.textContent ?? '',
      above: creditEl !== null && textEl !== null && (creditEl.compareDocumentPosition(textEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    }
  })

/** The panel's kind label, and the graph with its Graph / List chips still on screen beside it. */
const besideGraph = (page: Page): Promise<{ label: string; nodes: number; views: boolean }> =>
  page.evaluate(() => ({
    label: document.querySelector('[data-testid="quests-panel"] .MuiTypography-caption')?.textContent ?? '',
    nodes: document.querySelectorAll('[data-testid="quest-node"]').length,
    views: document.querySelector('[data-testid="quest-mode-graph"]') !== null && document.querySelector('[data-testid="quest-mode-list"]') !== null
  }))

/** The credit's four links: the page, its revision, its contributors, the licence deed. */
async function checkCreditLinks(page: Page): Promise<void> {
  const [pageHref = '', rev = '', history = '', licence = ''] = await page.evaluate(() =>
    ['page', 'rev', 'history', 'licence'].map((k) => document.querySelector(`[data-testid="quest-wiki-credit-${k}"]`)?.getAttribute('href') ?? '')
  )
  check(
    'the credit links the page, its revision, its contributors and the licence deed',
    pageHref === 'https://eqlwiki.com/The_Fiery_Avenger' && rev.startsWith('https://eqlwiki.com/index.php?oldid=') && history.endsWith('title=The_Fiery_Avenger&action=history') && licence === 'https://creativecommons.org/licenses/by-sa/4.0/',
    JSON.stringify({ pageHref, rev, history, licence })
  )
}

/** Scrolled to its end, the panel still shows its name and its buttons, and the close button is on top there. */
async function checkHeaderStays(page: Page): Promise<void> {
  const at = await page.evaluate(() => {
    const panel = document.querySelector('[data-testid="quests-panel"]')
    panel?.scrollTo(0, panel.scrollHeight)
    const box = panel?.getBoundingClientRect()
    const x = document.querySelector('[data-testid="quests-panel-close"]')?.getBoundingClientRect()
    const hit = x === undefined ? null : document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2)
    return { scrolled: panel?.scrollTop ?? 0, below: Math.round((x?.top ?? -999) - (box?.top ?? 0)), onTop: hit?.closest('[data-testid="quests-panel-close"]') !== null && hit !== null }
  })
  check('scrolled down, the panel keeps its title and buttons at the top', at.scrolled > 100 && at.below >= 0 && at.below < 40 && at.onTop, JSON.stringify(at))
  await shoot(page, 'panel-header-scrolled')
  await page.evaluate(() => document.querySelector('[data-testid="quests-panel"]')?.scrollTo(0, 0))
}

/** The text, its credit line above it, and the graph still drawn beside the panel. */
async function checkGuideShown(page: Page): Promise<void> {
  await checkHeaderStays(page)
  const seen = await guideText(page)
  const side = await besideGraph(page)
  check('the guide has the Walkthrough heading and no raw wikitext', seen.walkthrough && !seen.raw, JSON.stringify({ w: seen.walkthrough, raw: seen.raw }))
  await checkCreditLinks(page)
  check('the credit says where the text is from and that it was converted, above the text', seen.above && seen.credit.includes('EverQuest Legends Wiki') && seen.credit.includes('eqlwiki contributors') && seen.credit.includes('Converted from wikitext'), seen.credit)
  check('the panel is the Wiki guide, and the graph and its Graph / List chips stay on screen beside it', side.label === 'Wiki guide' && side.nodes > 0 && side.views, JSON.stringify(side))
}

/** A catalog quest named in the text opens that quest; Back returns to this one with its guide open again. */
async function checkGuideLinks(page: Page): Promise<void> {
  const link = page.locator(`${PANEL_TEXT} [role="button"]`, { hasText: ZIMEL }).first()
  if (!check("the text names Zimel's Blades (SoulFire) as an in-app quest link", (await link.count()) > 0)) return
  await link.click()
  const opened = await settle(() => pageOpen(page), (p) => p === ZIMEL, { timeoutMs: 10_000 })
  const closed = (await page.$('[data-testid="quests-panel"]')) === null
  check("the link opens that quest page, and the guide stays with its own page", opened === ZIMEL && closed, JSON.stringify({ opened, closed }))
  await page.click('[data-testid="quests-hist-back"]')
  const back = await settle(() => pageOpen(page), (p) => p === FIERY, { timeoutMs: 10_000 })
  const still = await page.waitForSelector(PANEL_TEXT, { timeout: 10_000 }).then(() => true).catch(() => false)
  check('Back returns to The Fiery Avenger with its guide open again', back === FIERY && still, String(back))
}

/** The page's hints and checks reach the screen (owner, 2026-12-07: "a wall of text ... steps aren't checked off
 *  ... links are not obvious"): the sections fold (Checklist open, Walkthrough folded on a page with a checklist),
 *  Checklist lines tied to steps carry a check whose click rings that step in the graph with the guide still open,
 *  and the opened Walkthrough draws its faction lines as chips. WIRING ONLY: which lines tie and what the hints
 *  read are tests/questGuideChecklist.test.mts and tests/wikiTextHints.test.mts. */
async function checkGuideFormat(page: Page): Promise<void> {
  const folds = await page.evaluate(() =>
    Object.fromEntries([...document.querySelectorAll('[data-testid="quests-panel"] [data-testid="wiki-text-section"]')].map((s) => [s.getAttribute('data-title') ?? '', s.getAttribute('data-open')]))
  )
  check('the guide folds by section: Checklist open, Walkthrough folded', folds.Checklist === 'true' && folds.Walkthrough === 'false', JSON.stringify(folds))
  // since 2026-12-08 every checklist row has a ring; one the app cannot tie to a step is faint and not a button,
  // so only the tied ones (role="button") are counted and clicked
  const checks = page.locator(`${PANEL_TEXT} [data-testid="wiki-text-check"][role="button"]`)
  const count = await checks.count()
  if (!check('Checklist lines tied to the quest\'s steps carry a check', count > 0, String(count))) return
  await checks.first().click()
  const rung = await settle(() => page.evaluate(() => document.querySelector('[data-guide-focus="true"]') !== null), (r) => r, { timeoutMs: 5_000 })
  const still = (await page.$(PANEL_TEXT)) !== null
  check("a check's click rings its step in the graph; the guide stays open", rung && still, JSON.stringify({ rung, still }))
  await page.click('[data-testid="quests-panel"] [data-testid="wiki-text-section"][data-title="Walkthrough"] [data-testid="wiki-text-section-head"]')
  const chips = await settle(() => page.evaluate(() => document.querySelectorAll('[data-testid="quests-panel"] [data-testid="wiki-text-faction"]').length), (n) => n > 0, { timeoutMs: 5_000 })
  check('the opened Walkthrough draws its faction lines as chips', chips > 0, String(chips))
}

export async function stepWikiGuide(page: Page): Promise<void> {
  if (!check('The Fiery Avenger opens for its wiki guide', await openQuest(page, FIERY))) return
  await settle(() => nodeCount(page), (n) => n > 0, { timeoutMs: 15_000 })
  const bar = await page.evaluate(() => ({
    chip: document.querySelector('[data-testid="quest-mode-guide"]') !== null,
    link: document.querySelector('[data-testid="quests-page"] [data-testid="quests-guide"]') !== null,
    wiki: document.querySelector('[data-testid="quests-page"] [data-testid="quests-wiki"]') !== null
  }))
  check('no Wiki guide chip among the views; a quiet "Read full Wiki guide" link sits beside "View on wiki" in the page header', !bar.chip && bar.link && bar.wiki, JSON.stringify(bar))
  await page.mouse.move(0, 0)
  await shoot(page, 'quest-guide-link')
  await page.click('[data-testid="quests-guide"]')
  const shown = await page.waitForSelector(PANEL_TEXT, { timeout: 15_000 }).then(() => true).catch(() => false)
  if (!check('the link opens the page text in the side panel', shown)) return
  await checkGuideShown(page)
  await shoot(page, 'quest-guide-open')
  await checkGuideFormat(page)
  await checkGuideLinks(page)
  await page.keyboard.press('Escape')
  const gone = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-panel"]') === null), (g) => g, { timeoutMs: 5_000 })
  check('Esc closes the guide; the graph is still there', gone && (await nodeCount(page)) > 0)
}
