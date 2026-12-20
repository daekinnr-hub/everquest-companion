/**
 * Headless Electron spec for THE CHAT TAB (owner, 2026-12-06, after upstream PR #42's idea; requirements/chat-tab.md).
 * Chat lines written to the log reach the table through the engine's `chat` module; an NPC's speech and a merchant's
 * "told you" never do. The default noise rules hide trade spam and a repeat (and the button says how many); switched
 * off in the Noise filter, the trade line comes back. The search narrows and marks its hits as text; a name filters
 * to that player; a channel chip hides its channel; the profanity switch masks a word. The docked panel shows tells,
 * group and guild, not General, until General is picked; it closes and opens again. An item name in a message is a
 * link (T1). A message holding markup is
 * drawn as its text. The toolbar and the panel's head stay at the top (sticky); a left-out chip reads struck through;
 * Hide mine drops your own lines; the panel searches by itself; a channel takes the game's colour (stock here: the
 * fixture install has no eqclient.ini). The rules are tests/chatNoise.test.mts; the parser is the engine's chat_parse_tests.
 *
 * Run: `npm run test:e2e -- chat-tab`.
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle, shotsAsked } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'

const NAV_OVERVIEW = '[data-testid="nav-overview"]'
const NAV_CHAT = '[data-testid="nav-chat"]'
const VIEW = '[data-testid="chat-view"]'

/** Every message the table draws (it is windowed; these few all fit). */
function tableMessages(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll('[data-testid="chat-row"] [data-testid="chat-message"]')].map((td) => td.textContent ?? ''))
}

function panelMessages(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll('[data-testid="chat-panel-message"]')].map((m) => m.textContent ?? ''))
}

/** The panel's phone-chat groups: each one's header and its bubbles' text. */
function panelGroups(page: Page): Promise<{ head: string; bubbles: string[]; mine: boolean }[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="chat-panel-group"]')].map((g) => ({
      head: g.querySelector('[data-testid="chat-panel-group-head"]')?.textContent ?? '',
      bubbles: [...g.querySelectorAll('[data-testid="chat-panel-message"]')].map((m) => m.textContent ?? ''),
      mine: g.getAttribute('data-mine') === 'true'
    }))
  )
}

const has = (list: readonly string[], text: string): boolean => list.some((m) => m.includes(text))

async function noiseAndSearch(page: Page): Promise<void> {
  const rows = await tableMessages(page)
  check('trade spam is hidden by the default noise rules', !has(rows, 'WTS Fleeting Quiver'), JSON.stringify(rows))
  check('…and so is the same message said again', rows.filter((m) => m.includes('free quiver giveaway')).length === 1, JSON.stringify(rows))
  const button = await page.textContent('[data-testid="chat-noise-open"]')
  check('the Noise filter button says how many it hid', /hidden\)/.test(String(button)), String(button))
  await page.click('[data-testid="chat-noise-open"]')
  await page.click('[data-testid="chat-noise-switch-trade"] input')
  await page.click('[data-testid="chat-noise-done"]')
  const back = await settle(
    () => tableMessages(page),
    (m) => has(m, 'WTS Fleeting Quiver'),
    { timeoutMs: 10_000 }
  )
  check('switched off in the Noise filter, the trade line comes back', has(back ?? [], 'WTS Fleeting Quiver'), JSON.stringify(back))

  await page.fill('[data-testid="chat-search"] input', 'kedge')
  const found = await settle(
    () => tableMessages(page),
    (m) => m.length > 0 && m.every((x) => x.toLowerCase().includes('kedge')),
    { timeoutMs: 10_000 }
  )
  check('the search keeps only the messages with the word', (found ?? []).length >= 2, JSON.stringify(found))
  const marks = await page.evaluate(() => document.querySelectorAll('[data-testid="chat-message"] mark').length)
  check('…and marks each hit', marks >= 2, String(marks))
  await page.click('[data-testid="chat-search-clear"]')
}

async function whoChannelsAndProfanity(page: Page): Promise<void> {
  await page.click('[data-testid="chat-row"] [data-testid="chat-who"] >> text=Ragan')
  const ragan = await settle(
    () => tableMessages(page),
    (m) => m.length > 0 && m.every((x) => x.includes('Kedge D0') || x.includes('fucking gnolls')),
    { timeoutMs: 10_000 }
  )
  check('a name filters the table to that player', (ragan ?? []).length === 2, JSON.stringify(ragan))
  check('…with a Who chip', await page.isVisible('[data-testid="chat-who-chip"]'))
  await page.click('[data-testid="chat-who-chip"] .MuiChip-deleteIcon')
  await page.click('[data-testid="chat-profanity"] input')
  const clean = await settle(
    () => tableMessages(page),
    (m) => has(m, 'f****** gnolls'),
    { timeoutMs: 10_000 }
  )
  check('the profanity switch masks the word, first letter kept', has(clean ?? [], 'f****** gnolls') && !has(clean ?? [], 'fucking'), JSON.stringify(clean))
  await page.click('[data-testid="chat-channel-chan:General"]')
  const noGeneral = await settle(
    () => tableMessages(page),
    (m) => !has(m, 'Kedge D0'),
    { timeoutMs: 10_000 }
  )
  check('a channel chip hides that channel', !has(noGeneral ?? [], 'Kedge D0') && has(noGeneral ?? [], 'omw, 2 min'), JSON.stringify(noGeneral))
  await page.click('[data-testid="chat-channel-chan:General"]')
}

const sticky = (page: Page, sel: string): Promise<string> =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    return el === null ? 'missing' : getComputedStyle(el).position
  }, sel)

async function polish(page: Page): Promise<void> {
  check('the toolbar stays at the top (sticky)', (await sticky(page, '[data-testid="chat-toolbar"]')) === 'sticky')
  await page.click('[data-testid="chat-channel-chan:General"]')
  const struck = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="chat-channel-chan:General"]')
    return el === null ? null : { text: el.textContent ?? '', deco: getComputedStyle(el).textDecorationLine }
  })
  check('a left-out channel reads "not": a minus, struck through', struck !== null && struck.text.startsWith('−') && struck.deco.includes('line-through'), JSON.stringify(struck))
  await page.click('[data-testid="chat-channel-chan:General"]')
  await page.click('[data-testid="chat-hide-mine"]')
  const notMine = await settle(
    () => tableMessages(page),
    (m) => !has(m, 'omw, 2 min') && has(m, 'want a port?'),
    { timeoutMs: 10_000 }
  )
  check('Hide mine drops the lines you wrote and keeps the rest', !has(notMine ?? [], 'omw, 2 min') && has(notMine ?? [], 'want a port?'), JSON.stringify(notMine))
  await page.click('[data-testid="chat-hide-mine"]')
  const groupColor = await page.evaluate(() => {
    const td = document.querySelector('[data-testid="chat-row"][data-channel="group"] td:nth-child(2)')
    return td === null ? null : getComputedStyle(td).color
  })
  check('a channel takes the game’s colour (stock group cyan)', groupColor === 'rgb(0, 255, 255)', String(groupColor))
}

/** The labelled rows and the quick filters (owner, 2026-12-06: "Channels: (Tells: 0) (Group 0) etc.... Quick Filters:
 *  (Mentions Item) (Mentions NPC) (Mentions Zone) etc?"). */
async function quickFilters(page: Page): Promise<void> {
  const labels = await page.evaluate(() => document.querySelector('[data-testid="chat-toolbar"]')?.textContent ?? '')
  check('the chip rows are labelled Channels: and Quick filters:', labels.includes('Channels:') && labels.includes('Quick filters:'), labels.slice(0, 200))
  const before = await page.textContent('[data-testid="chat-quick-zone"]')
  check('a name chip shows no count before it is switched on (nothing asked of main yet)', (before ?? '').trim() === 'Mentions zone', String(before))
  await page.click('[data-testid="chat-quick-zone"]')
  const zoned = await settle(
    () => tableMessages(page),
    (m) => has(m, 'Kedge D0') && !has(m, 'pull to the wall'),
    { timeoutMs: 15_000 }
  )
  check('Mentions zone keeps the messages naming a zone (Kedge), drops the rest', has(zoned ?? [], 'Kedge D0') && has(zoned ?? [], 'port to Kedge') && !has(zoned ?? [], 'pull to the wall'), JSON.stringify(zoned))
  check('a one-word zone short form needs its capital ("is kedge worth it" is not kept)', !has(zoned ?? [], 'is kedge worth it'), JSON.stringify(zoned))
  const marked = await page.evaluate(() => [...document.querySelectorAll('[data-testid="chat-mention"][data-kind="zone"]')].map((m) => m.textContent ?? ''))
  check('the zone name is marked in the message', marked.includes('Kedge'), JSON.stringify(marked))
  const counted = await settle(
    () => page.textContent('[data-testid="chat-quick-zone"]'),
    (t) => /Mentions zone \d+$/.test((t ?? '').trim()),
    { timeoutMs: 10_000 }
  )
  check('once main has answered, the chip shows its count', /Mentions zone \d+$/.test((counted ?? '').trim()), String(counted))
  await page.click('[data-testid="chat-quick-zone"]')
  await page.click('[data-testid="chat-quick-loc"]')
  const located = await settle(
    () => tableMessages(page),
    (m) => m.length === 1 && has(m, '+2513, +920'),
    { timeoutMs: 10_000 }
  )
  check('Has a location keeps only the message with a /loc spot', (located ?? []).length === 1 && has(located ?? [], '+2513, +920'), JSON.stringify(located))
  await page.click('[data-testid="chat-clear-filters"]')
  const cleared = await settle(
    () => page.getAttribute('[data-testid="chat-quick-loc"]', 'aria-pressed'),
    (v) => v === 'false',
    { timeoutMs: 10_000 }
  )
  check('Clear filters switches the quick filters off', cleared === 'false', String(cleared))
}

async function panelHeadAndSearch(page: Page): Promise<void> {
  check('the panel’s chips and search stay at the top (sticky)', (await sticky(page, '[data-testid="chat-panel-head"]')) === 'sticky')
  await page.fill('[data-testid="chat-panel-search"] input', 'port')
  const found = await settle(
    () => panelMessages(page),
    (m) => m.length > 0 && !has(m, 'pull to the wall'),
    { timeoutMs: 10_000 }
  )
  check('the panel searches by itself', has(found ?? [], 'want a port?') && has(found ?? [], 'port to Kedge') && !has(found ?? [], 'pull to the wall'), JSON.stringify(found))
  await page.click('[data-testid="chat-panel-search-clear"]')
}

/** The phone-chat groups and the gap (owner, 2026-12-07, the grouping mockup): Kamas's two guild lines 25 minutes
 *  before the rest are one group under the top divider; the next group starts under a "25 min later" divider; a tell
 *  you sent is your group, on the right, headed "You → Kamas · Tells"; a bubble's time shows on a click; the table,
 *  sorted by time, has a band at the gap, and none at a 1 hour setting. */
async function grouping(page: Page): Promise<void> {
  const groups = await panelGroups(page)
  const morning = groups.find((g) => g.bubbles.some((b) => b.includes('morning all')))
  check('one person’s run of lines on one channel is one group', morning !== undefined && morning.bubbles.length === 2 && morning.head.includes('Kamas') && morning.head.includes('Guild'), JSON.stringify(groups))
  const mine = groups.find((g) => g.bubbles.some((b) => b.includes('omw, 2 min')))
  check('…a tell you sent is your group, headed "You → Kamas · Tells"', mine !== undefined && mine.mine && mine.head.includes('You → Kamas') && mine.head.includes('Tells'), JSON.stringify(mine))
  const dividers = await page.evaluate(() => [...document.querySelectorAll('[data-testid="chat-panel-divider"]')].map((d) => d.textContent ?? ''))
  check('a divider at the top, and one after the 25 minute pause', dividers.length === 2 && dividers[1].includes('25 min later'), JSON.stringify(dividers))
  check('no time on a bubble until it is clicked', (await page.$$('[data-testid="chat-panel-time"]')).length === 0)
  await page.click('[data-testid="chat-panel-message"] >> text=omw, 2 min')
  const shown = await page.$$('[data-testid="chat-panel-time"]')
  check('…a click shows the bubble’s time under it', shown.length === 1)
  const bands = await page.evaluate(() => [...document.querySelectorAll('[data-testid="chat-gap-band"]')].map((b) => b.textContent ?? ''))
  check('the table, sorted by time, has a band at the gap', bands.length === 1 && bands[0].includes('25 min gap'), JSON.stringify(bands))
  await page.click('[data-testid="chat-gap-60"]')
  const none = await settle(
    () => page.evaluate(() => document.querySelectorAll('[data-testid="chat-gap-band"], [data-testid="chat-panel-divider"]').length),
    (n) => n === 1,
    { timeoutMs: 10_000 }
  )
  check('at a 1 hour setting the band and the gap divider go (the top divider stays)', none === 1, String(none))
  await page.click('[data-testid="chat-gap-10"]')
}

/** People markers (owner, 2026-12-07, the grouping mockup): a name in the panel opens the popover; the marker set
 *  there shows on that name in the panel and the table; it is removed from the popover's list. */
async function peopleMarkers(page: Page): Promise<void> {
  await page.click('[data-testid="chat-panel-group-head"] [data-testid="chat-name"] >> text=Gudor')
  check(
    'a name in the panel opens the people markers popover',
    await page.waitForSelector('[data-testid="chat-people"]', { timeout: 5_000 }).then(
      () => true,
      () => false
    )
  )
  const name = await page.inputValue('[data-testid="chat-people-name"]')
  check('…with that name in the form', name === 'Gudor', name)
  await page.click('[data-testid="chat-people-icon-heart"]')
  await page.click('[data-testid="chat-people-color-3"]')
  await page.click('[data-testid="chat-people-tag-friend"]')
  await page.click('[data-testid="chat-people-save"]')
  const marked = await settle(
    () =>
      page.evaluate(() => ({
        panel: [...document.querySelectorAll('[data-testid="chat-name"][data-marked]')].map((n) => `${n.textContent ?? ''}:${n.getAttribute('data-marked') ?? ''}`),
        table: document.querySelectorAll('[data-testid="chat-row"] [data-testid="chat-marker"][data-marked="friend"]').length
      })),
    (m) => m.panel.length > 0 && m.table > 0,
    { timeoutMs: 10_000 }
  )
  check('the marker shows on the name in the panel and the table', marked !== null && marked.panel.includes('Gudor:friend') && marked.table === 1, JSON.stringify(marked))
  const listed = await page.textContent('[data-testid="chat-people-list"]')
  check('…and in the popover’s list, with its tag', (listed ?? '').includes('Gudor') && (listed ?? '').includes('Friend'), String(listed))
  await page.click('[data-testid="chat-people-remove"]')
  const gone = await settle(
    () => page.evaluate(() => document.querySelectorAll('[data-testid="chat-name"][data-marked], [data-testid="chat-marker"][data-marked]').length),
    (n) => n === 0,
    { timeoutMs: 10_000 }
  )
  check('removed from the list, the marker goes from both', gone === 0, String(gone))
  await page.click('[data-testid="chat-people-close"]')
}

async function thePanel(page: Page): Promise<void> {
  const feed = await settle(
    () => panelMessages(page),
    (m) => has(m, 'omw, 2 min') && has(m, 'pull to the wall') && has(m, 'port to Kedge'),
    { timeoutMs: 15_000 }
  )
  check('the docked panel shows tells, group and guild', has(feed ?? [], 'omw, 2 min') && has(feed ?? [], 'pull to the wall') && has(feed ?? [], 'port to Kedge'), JSON.stringify(feed))
  check('…and not General', !has(feed ?? [], 'Kedge D0'), JSON.stringify(feed))
  await grouping(page)
  await peopleMarkers(page)
  await panelHeadAndSearch(page)
  await page.click('[data-testid="chat-panel-channel-chan:General"]')
  const withGeneral = await settle(
    () => panelMessages(page),
    (m) => has(m, 'Kedge D0'),
    { timeoutMs: 10_000 }
  )
  check('picking General in the panel adds it', has(withGeneral ?? [], 'Kedge D0'), JSON.stringify(withGeneral))
  const frame = await page.getAttribute('[data-testid="chat-panel-frame"]', 'data-mode')
  check('the panel is the Quests tab’s DockPanel, docked on the right', frame === 'side', String(frame))
  await page.click('[data-testid="chat-panel-close"]')
  check(
    'the panel closes',
    await page
      .waitForSelector('[data-testid="chat-panel"]', {
        state: 'detached',
        timeout: 5_000
      })
      .then(
        () => true,
        () => false
      )
  )
  await page.click('[data-testid="chat-panel-open"]')
  check(
    '…and opens again',
    await page.waitForSelector('[data-testid="chat-panel"]', { timeout: 5_000 }).then(
      () => true,
      () => false
    )
  )
}

async function arrival(page: Page): Promise<void> {
  const rows = await settle(
    () => tableMessages(page),
    (m) => has(m, 'pull to the wall') && has(m, '<b>bold</b>'),
    { timeoutMs: 45_000 }
  )
  check('chat written to the log reaches the table', has(rows ?? [], 'Kedge D0') && has(rows ?? [], 'omw, 2 min') && has(rows ?? [], 'port to Kedge'), JSON.stringify(rows))
  check('an NPC’s speech and a merchant’s "told you" are not chat', !has(rows ?? [], 'test of tranquility') && !has(rows ?? [], '4 platinum'), JSON.stringify(rows))
  const bold = await page.evaluate(() => document.querySelectorAll('[data-testid="chat-message"] b').length)
  check('a message holding markup is drawn as its text', has(rows ?? [], '<b>bold</b>') && bold === 0, String(bold))
  // T1 (owner, 2026-12-06: "attempt to link all, but only do it for actively shown text"): an item name in a drawn
  // message is a link, matched by main for the rows on screen only
  const links = await settle(
    () => page.evaluate(() => [...document.querySelectorAll('[data-testid="chat-item-link"]')].map((a) => a.textContent ?? '')),
    (l) => l.includes('quiver'),
    { timeoutMs: 10_000 }
  )
  // "free quiver giveaway!": the item Quiver, linked as the message spells it (the WTS line is hidden as noise)
  check('an item name in a message is a link', (links ?? []).includes('quiver'), JSON.stringify(links))
}

async function sortByTime(page: Page): Promise<void> {
  await page.click('[data-testid="chat-sort-t"]')
  const sorted = await tableMessages(page)
  check('the Time header flips the table to oldest first', sorted[0]?.includes('morning all') === true && sorted.at(-1)?.includes('<b>bold</b>') === true, JSON.stringify(sorted))
  const band = await page.evaluate(() => {
    const trs = [...document.querySelectorAll('[data-testid="chat-table"] tbody tr')]
    const at = trs.findIndex((r) => r.getAttribute('data-testid') === 'chat-gap-band')
    return at < 0 ? null : (trs[at + 1]?.textContent ?? '')
  })
  check('…and the gap band still sits at the gap, before the first line after it', band?.includes('Kedge D0') === true, String(band))
  await page.click('[data-testid="chat-sort-w"]')
  const byName = await page.$$('[data-testid="chat-gap-band"]')
  check('sorted by name, no bands', byName.length === 0)
}

async function main(): Promise<void> {
  buildIfStale()
  const launched = await launchOnFixture('e2e-copy.log')
  let page: Page | null = null
  try {
    page = await mainWindow(launched.app)
    await page.waitForSelector(NAV_OVERVIEW, { timeout: 60_000 })
    const at = Date.now()
    const t = (s: number): Date => new Date(at + s * 1000)
    // 25 minutes before the rest: one guild group, then a gap (the panel's divider, the table's band)
    launched.log.appendAt(t(-1500), "Kamas tells the guild, 'morning all'", "Kamas tells the guild, 'anyone up for a camp later?'")
    launched.log.appendAt(t(0), "Ragan tells General:1, 'Kedge D0 is the fastest loop'", "Leric tells General:1, 'WTS Fleeting Quiver 6k'", "Goodly tells General:1, 'free quiver giveaway!'")
    launched.log.appendAt(t(1), "Goodly tells General:1, 'free quiver giveaway!'", "Ragan tells General:1, 'these fucking gnolls'", "Udar tells General:1, 'is kedge worth it at 34?'", "Udar tells General:1, 'my corpse is at +2513, +920'")
    launched.log.appendAt(t(2), "Kamas tells you, 'want a port?'", "You told Kamas, 'omw, 2 min'", "Gudor tells the group, 'pull to the wall'", "Kamas tells the guild, 'port to Kedge?'")
    launched.log.appendAt(t(3), "Choppa tells General:1, 'look: <b>bold</b>'", "Holwin says, 'Ah, the test of tranquility.'", "Islan Hetston told you, 'That'll be 4 platinum for the Dagger.'")
    await page.click(NAV_CHAT, { timeout: 30_000 })
    check(
      'the Chat tab opens',
      await page.waitForSelector(VIEW, { timeout: 30_000 }).then(
        () => true,
        () => false
      )
    )
    await arrival(page)
    await noiseAndSearch(page)
    await whoChannelsAndProfanity(page)
    await polish(page)
    await quickFilters(page)
    await thePanel(page)
    await sortByTime(page)
    if (shotsAsked()) await page.screenshot({ path: 'test-results/chat-tab.png' }) // for a person; a failure dump below has its own
    if (failures.length) await dumpArtifacts(page, 'chat-tab-FAIL')
  } finally {
    await launched.close()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error', err)
  process.exitCode = 1
})
