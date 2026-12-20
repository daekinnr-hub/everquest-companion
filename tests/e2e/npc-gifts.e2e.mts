/**
 * Headless Electron spec for ITEMS AN NPC HANDS OVER FOR A KEYWORD (owner, 2026-12-04: "i just talked
 * to an NPC and said specific names and got books but the app doesn't know that"; "you can get the rest
 * from my log and my SAY messages").
 *
 * WIRING ONLY. Which say each book pairs with, the lead-in and the page's dropsfrom text are pinned in
 * tests/gapNpcGifts.test.mts over the owner's real lines. This proves what only the real app can: the
 * engine's NPC visits and its item rows, read from a visit in Librarian Kesler's shape appended live,
 * reach the Gaps tab's details as the giver, and its one-click Remove round-trips through the edits store.
 *
 * And a KNOWN item handed over by a give line (owner, 2026-12-05: "sure"): the engine's `given` proof
 * row and main's answer of what the item's page names under dropsfrom meet in the tab as a Drops
 * "Add giver to page" row, its giver in the details. The row's Copy reads the wiki, so it is not clicked
 * here (tests/gapGiftUpdates.test.mts pins the merge and the diff).
 *
 * And the Drops tab's door to Loot to the wiki (fork issue #41, 2026-12-17): its line is there and its link opens that
 * Preferences section.
 *
 * Run: `npm run test:e2e -- npc-gifts` (or node --import tsx this file).
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle, waitHydrated } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'
import { shootWindow } from './windowShot.mjs'

const GIFT = '[data-testid="gaps-npc-gift"]'

/**
 * Encoded Missive (a known item whose page names no giver), handed over the way the owner's log of
 * 2026-10-22 shows it (gaps_quests.rs header): the player's words, the NPC's hand-over, the give line.
 * Her lines are shortened here; the `[keyword]`s make the one-word name an NPC.
 */
const MISSIVE_LINES = [
  'You have entered Neriak - Foreign Quarter.',
  "Ty`Klerr says, 'You were sent by [Dorian]?'",
  "You say, 'Dorian'",
  "Ty`Klerr says, 'Are you [ready]?'",
  "You say, 'ready'",
  "Ty`Klerr says, 'Then hear my [report].'",
  "You say, 'report'",
  "Ty`Klerr says, 'Take this back to Dorian, and implore him to exercise caution.'",
  'You have been given: Encoded Missive'
] as const
const textOf = (p: Page, sel: string): Promise<string> => p.$eval(sel, (el) => el.textContent ?? '').catch(() => '')

/** An invented book in the shape of Librarian Kesler's visit (tests/npcGiftLines.mts): the step needs
 *  an item the wiki has no page for, and all four of the owner's real books gained theirs on
 *  2026-12-05, so their lines would show no Items row at all. The pairing over the real lines is pinned
 *  in tests/gapNpcGifts.test.mts. */
const BOOK = 'Folio of the Testing Halls'
const SAID = 'the testing halls'
const FOLIO_LINES = [
  'You have entered Paineel.',
  "You say, 'Hail, Librarian Kesler'",
  "Librarian Kesler says, 'Hello, researcher!  Would you [care for any books]?'",
  "You say, 'care for any books'",
  "Librarian Kesler says, 'What subject would you like to research? My most interesting topic today would have to be the testing halls.'",
  `You say, '${SAID}'`,
  "Librarian Kesler says, 'Here you are, Primitive.  The book has old bindings and is worthless to most, but the value of knowledge is priceless.'",
  `Dannis Faleet told you, 'I'll give you 1 copper for the ${BOOK}.'`
] as const

async function openBook(page: Page): Promise<boolean> {
  await page.click('[data-testid="nav-gaps"]', { timeout: 15_000 })
  await page.fill('[data-testid="gaps-search"]', BOOK)
  const rows = await settle(() => countOf(page, '[data-testid="gaps-row"]'), (n) => n === 1, { timeoutMs: 60_000 })
  if (!check('the book the log only saw in an offer is an Items row', rows === 1, `${String(rows)} rows`)) return false
  await page.click('[data-testid="gaps-row"]')
  return true
}

async function stepGiver(page: Page): Promise<void> {
  const line = await settle(() => textOf(page, GIFT), (t) => t.includes('Librarian Kesler'), { timeoutMs: 30_000 })
  check('engine data reaches the details: the giver, its zone and the says that got it', line.includes(`Given by Librarian Kesler in Paineel when you said "care for any books", then "${SAID}"`), line)
  check('…marked as read from the log', line.includes('From your log, check before saving.'), line)
  await page.click('[data-testid="gaps-npc-gift-remove"]')
  const left = await settle(() => countOf(page, '[data-testid="gaps-npc-gift-restore"]'), (n) => n === 1, { timeoutMs: 10_000 })
  check('one click leaves it out of the page', left === 1 && (await textOf(page, GIFT)).includes('Left out of the page.'))
  await page.click('[data-testid="gaps-npc-gift-restore"]')
  const back = await settle(() => countOf(page, '[data-testid="gaps-npc-gift-remove"]'), (n) => n === 1, { timeoutMs: 10_000 })
  check('Put back returns it', back === 1)
}

async function stepKnownGiver(page: Page): Promise<void> {
  await page.click('[data-testid="gaps-domain"] button[value="drop"]', { timeout: 15_000 })
  await page.fill('[data-testid="gaps-search"]', 'Encoded Missive')
  const rows = await settle(() => countOf(page, '[data-testid="gaps-row"]'), (n) => n === 1, { timeoutMs: 60_000 })
  if (!check('a known item handed over, its page naming no giver, is one Drops row', rows === 1, `${String(rows)} rows`)) return
  const row = await textOf(page, '[data-testid="gaps-row"]')
  check('…an Update row that asks for the giver', row.includes('Add giver to page'), row)
  await page.click('[data-testid="gaps-row"]')
  const line = await settle(() => textOf(page, GIFT), (t) => t.includes('Ty`Klerr'), { timeoutMs: 30_000 })
  check('the give line reaches the details: the giver, its zone and the words said', line.includes('Given by Ty`Klerr in Neriak - Foreign Quarter when you said "Dorian", then "ready", then "report"'), line)
  check('…marked as read from the log, with Remove', line.includes('From your log, check before saving.') && (await countOf(page, '[data-testid="gaps-npc-gift-remove"]')) === 1, line)
}

/** Fork issue #41: the Drops tab says Loot to the wiki sends this loot for you, and its link opens that section. */
async function stepLootToWiki(app: Parameters<typeof shootWindow>[0], page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await page.fill('[data-testid="gaps-search"]', '')
  const line = await settle(() => textOf(page, '[data-testid="gaps-loot-to-wiki"]'), (t) => t !== '', { timeoutMs: 10_000 })
  check('the Drops tab points at Loot to the wiki', line.includes("drop database") && line.includes('Preferences > Loot to the wiki'), line)
  await shootWindow(app, page, 'gaps-drops-loot-to-wiki')
  await page.click('[data-testid="gaps-loot-to-wiki-open"]')
  const card = await page.waitForSelector('[data-testid="drop-obs-user"]', { timeout: 15_000 }).then(() => true, () => false)
  check('…and its link opens Preferences at Loot to the wiki', card)
  await shootWindow(app, page, 'prefs-loot-to-wiki')
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-toast.log')
  const { app, close } = await launchOnFixture(log)
  const page = await mainWindow(app)
  const consoleErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  try {
    await waitHydrated(page)
    // The give line first: the engine takes the player's says of the minute before it as its words,
    // whoever they were said to, so the book's topics must come after.
    const given = log.append(...MISSIVE_LINES)
    check('the append driver wrote the give line', given === MISSIVE_LINES.length)
    const wrote = log.append(...FOLIO_LINES)
    check('the append driver wrote the conversation and the offers', wrote === FOLIO_LINES.length)
    if (await openBook(page)) await stepGiver(page)
    await stepKnownGiver(page)
    await stepLootToWiki(app, page)
    check('no renderer console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  } catch (err) {
    check('the spec ran to completion', false, String(err))
  } finally {
    if (failures.length > 0) await dumpArtifacts(page, 'npc-gifts')
    await close()
    await log.dispose()
  }
  reportRun()
}

void main()
