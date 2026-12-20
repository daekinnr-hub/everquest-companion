/**
 * Headless Electron integration test for THE QUESTS TAB (plans/2026-12-01-quests.md, Q1 to Q3).
 *
 * WIRING ONLY (WORKFLOW.md, "What belongs in e2e"): the tab mounts from the nav and lists quests,
 * typing reaches the list, a quest page shows its start card and graph, the plan page shows what was
 * added, a hand tick survives a remount and a relaunch, the Graph / List / Tree switch sits on the left (the List
 * numbered, the final hand-in last; the Tree from the reward down: issue #40), a node's Done box ticks it without
 * opening the panel, the legend's colour editor recolours a mark and
 * puts it back, a faction ignored from a step's panel quiets its node and shows ticked on the Factions
 * tab (one list, plan D32) and unticking it there brings the mark back, an item name opens the app's
 * item card and a node naming no item opens none, a crafted item's "Open in Tradeskills" opens its
 * recipe and Back returns to the quest with its panel, Hide complete hides finished steps (a fresh tick
 * after a wait, an untick within it keeps the step), a log line reaches a graph node, a logged hand-in's
 * faction line reaches its step's panel and pins the page's unplaced hit (questLogHitsSteps.mts), loot from Lord
 * Grimrot's corpse and a bound pet's killing blow tick The Torrid Corruptor's kill steps (questKillSteps.mts), The Fiery Avenger
 * draws one Deepwater Knights gate whose hover and panel say the page named it (questGateNameSteps.mts), its Blessing of
 * Nobility panel opens on the Turn in -> Reward focus block (questFocusSteps.mts), the Plan page's
 * folds and its Graph / List row directly on the graph (questPlanTidySteps.mts), and the item card on
 * next-in-chain names (questNextHoverSteps.mts), the list's Level header sorting and the Monk Epic
 * Quest row naming its final reward (questSortSteps.mts), the quest page's quiet Wiki guide link opening the
 * page's text under its credit line in the side panel beside the graph, its quest links and Back
 * (questWikiGuideSteps.mts), a misspelt item's node showing our record's name under its old key and a
 * "Spell: X" name carrying the spell card (questShownNameSteps.mts), a kill dropping two items drawn as a node per
 * item with the "One step per source" chip combining them, kept across a relaunch (questYieldSplitSteps.mts). What
 * the folds compute (browse order, graph layout, step states) is unit-tested in tests/*.test.mts.
 *
 * Quest and item names come from the committed quest data (Zimel's Blades (SoulFire)); the loot
 * line is the real shape (`--You have looted a X from Y's corpse.--`).
 *
 * Run: `npm run test:e2e -- quests`. Set `EQ_E2E_SHOTS=<folder>` for screenshots of the quest page
 * (graph, list, legend) to look at; nothing asserts on them.
 */
import { copyFileSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture, writeInventoryItems, type FixtureLog } from './logFixture.mjs'
import { NODE, QUEST, SEARCH, nodeSel, openQuest, shoot, stepCraftLink, stepFold, stepHideCarries, stepNextInChain, stepNotInGame, stepNote, stepQuestFirstNode, stepRowPlan, stepZoneChip, stepZoneChipUnknown } from './questsSteps.mjs'
import { stepPlanTidy } from './questPlanTidySteps.mjs'
import { stepNextHover } from './questNextHoverSteps.mjs'
import { stepFinalReward, stepLevelRange, stepLevelSort } from './questSortSteps.mjs'
import { stepStartLocCopy } from './questCopyLocSteps.mjs'
import { stepHandInFactions } from './questLogHitsSteps.mjs'
import { stepKillEvidence } from './questKillSteps.mjs'
import { stepGateName } from './questGateNameSteps.mjs'
import { stepFocusBlock } from './questFocusSteps.mjs'
import { stepWikiGuide } from './questWikiGuideSteps.mjs'
import { stepScrollSpell, stepShownName } from './questShownNameSteps.mjs'
import { stepYieldSplit, stepYieldSplitKept } from './questYieldSplitSteps.mjs'
import { stepItemsSettled } from './questItemsSettledSteps.mjs'

const ROW = '[data-testid="quests-row"]'
const TICK_KEY = 'i:spider venom sac'
const LOOT_KEY = 'i:glowing sword hilt'
const LOOT_LINE = "--You have looted a Glowing Sword Hilt from Xicotl's corpse.--"

const rowCount = (page: Page): Promise<number> => page.evaluate((s) => document.querySelectorAll(s).length, ROW)
const stateOf = (page: Page, key: string): Promise<string | null> =>
  page.evaluate((s) => document.querySelector(s)?.getAttribute('data-state') ?? null, nodeSel(key))
const countText = (page: Page): Promise<string> =>
  page.evaluate(() => document.querySelector('[data-testid="quests-count"]')?.textContent ?? '')

async function openTab(page: Page): Promise<boolean> {
  await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
  const shown = await page.waitForSelector('[data-testid="quests-browse"]', { timeout: 60_000 }).then(
    () => true,
    () => false
  )
  const rows = await settle(() => rowCount(page), (n) => n > 0, { timeoutMs: 30_000 })
  return check('the Quests tab mounts from the nav and lists quests', shown && rows > 0, `rows=${String(rows)}`)
}

async function stepSearch(page: Page): Promise<void> {
  const total = await rowCount(page)
  const totalText = await countText(page)
  await page.fill(SEARCH, 'bone chips')
  const narrowed = await settle(() => countText(page), (t) => t !== totalText, { timeoutMs: 15_000 })
  const rows = await rowCount(page)
  check('typing in the search narrows the list', narrowed !== totalText && rows > 0 && rows < total, `${totalText} -> ${narrowed}`)
}

async function stepPage(page: Page): Promise<void> {
  if (!check('opening a quest shows its page', await openQuest(page, QUEST))) return
  const start = await page.$('[data-testid="quests-start"]')
  const nodes = await settle(() => page.evaluate((s) => document.querySelectorAll(s).length, NODE), (n) => n > 0, { timeoutMs: 15_000 })
  check('the page shows the start card', start !== null)
  check('the page draws at least one graph node', nodes > 0, `nodes=${String(nodes)}`)
}

async function stepPlan(page: Page): Promise<void> {
  await page.click('[data-testid="quests-plan-toggle"]')
  await page.waitForSelector('[data-testid="quests-nav-plan"]', { timeout: 10_000 })
  await page.click('[data-testid="quests-nav-plan"]')
  const chips = await settle(
    () => page.evaluate(() => [...document.querySelectorAll('[data-testid="quest-plan-chip"]')].map((c) => c.getAttribute('data-page'))),
    (c) => c.length > 0,
    { timeoutMs: 15_000 }
  )
  check('adding a quest to the plan shows it on the plan page', chips.includes(QUEST), chips.join(','))
  const nodes = await settle(() => page.evaluate((s) => document.querySelectorAll(s).length, NODE), (n) => n > 0, { timeoutMs: 15_000 })
  check('the plan page draws the merged graph', nodes > 0, `nodes=${String(nodes)}`)
}

/** Open the node's panel on the quest's own page and flip Done. */
async function tickByHand(page: Page): Promise<boolean> {
  await page.evaluate((s) => (document.querySelector(s) as HTMLElement | null)?.click(), nodeSel(TICK_KEY))
  const sw = 'input[data-testid="quest-node-done"]'
  await page.waitForSelector(sw, { timeout: 10_000 })
  await page.evaluate((s) => (document.querySelector(s) as HTMLElement).click(), sw)
  return (await settle(() => stateOf(page, TICK_KEY), (s) => s === 'done', { timeoutMs: 10_000 })) === 'done'
}

async function stepTick(page: Page): Promise<void> {
  if (!check('the quest page opens again from the list', await openQuest(page, QUEST))) return
  await settle(() => page.evaluate((s) => document.querySelectorAll(s).length, NODE), (n) => n > 0, { timeoutMs: 15_000 })
  check('ticking a step Done by hand marks its node done', await tickByHand(page))
  await page.keyboard.press('Escape')
  await page.click('[data-testid="nav-overview"]')
  await page.waitForSelector('[data-testid="nav-quests"]')
  await page.click('[data-testid="nav-quests"]')
  const reopened = await openQuest(page, QUEST)
  const after = reopened ? await settle(() => stateOf(page, TICK_KEY), (s) => s === 'done', { timeoutMs: 10_000 }) : null
  check('the hand tick survives leaving the tab and coming back', after === 'done', String(after))
}

const HELD_EXPORT = '[data-testid="quest-held-export"]'
const exportNotice = (page: Page): Promise<string | null> => page.evaluate((s) => document.querySelector(s)?.getAttribute('data-state') ?? null, HELD_EXPORT)

/** Held items come from the export only (owner, 2026-12-06): the loot line alone leaves the node unheld and the
 *  page asks for the export; the export holding the item marks it held. */
async function stepLog(page: Page, log: FixtureLog): Promise<void> {
  const before = await stateOf(page, LOOT_KEY)
  const none = await settle(() => exportNotice(page), (s) => s === 'none', { timeoutMs: 15_000 })
  check('with no export the quest page asks for /outputfile inventory', none === 'none', String(none))
  await shoot(page, 'held-export-none', HELD_EXPORT)
  log.append(LOOT_LINE)
  // the loot has arrived once the step's From your log names Xicotl's corpse
  await page.click(nodeSel(LOOT_KEY))
  await page.waitForSelector('[data-testid="quest-node-panel"]', { timeout: 10_000 })
  const said = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-node-log"]')?.textContent ?? ''), (t) => t.includes('Xicotl'), { timeoutMs: 30_000 })
  // "did I ever get it?" (owner, 2026-12-06): the panel says the all-time loot even while the export says not held
  const ever = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-node-ever"]')?.textContent ?? ''), (t) => t.startsWith('Looted'), { timeoutMs: 10_000 })
  check('the side panel says the item was looted before ("Looted once · last ...")', /^Looted once · last [A-Z][a-z]{2} \d{1,2}, \d{4}/.test(ever), ever)
  await page.keyboard.press('Escape')
  check('a looted item line alone does not mark its node held (held comes from the export)', said.includes('not in your inventory export') && (await stateOf(page, LOOT_KEY)) !== 'held', said)
  writeInventoryItems(log.installDir, ['Glowing Sword Hilt'])
  const after = await settle(() => stateOf(page, LOOT_KEY), (s) => s === 'held', { timeoutMs: 30_000 })
  check('the export holding it marks its node held', before !== 'held' && after === 'held', `${String(before)} -> ${String(after)}`)
  const fresh = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-held-export-fresh"]') !== null), (f) => f, { timeoutMs: 15_000 })
  check('…and the warning gives way to the quiet line with the export\'s age', fresh && (await exportNotice(page)) === null)
  await page.mouse.move(0, 0)
  await shoot(page, process.env.EQ_E2E_SHOT_TAG === undefined ? 'finished-nodes' : `finished-nodes-${process.env.EQ_E2E_SHOT_TAG}`, '[data-testid="quest-graph"]')
}

const DONE_BOX = '[data-testid="quest-done-box"]'

/** A todo node's Done box (not the keys the other steps use), by its node key. */
const todoBoxKey = (page: Page): Promise<string | null> =>
  page.evaluate(
    ([box, skip]) => {
      for (const b of document.querySelectorAll(box)) {
        const key = b.getAttribute('data-key') ?? ''
        const node = document.querySelector(`[data-testid="quest-node"][data-key="${CSS.escape(key)}"]`)
        if (node?.getAttribute('data-state') === 'todo' && !skip.includes(key)) return key
      }
      return null
    },
    [DONE_BOX, [TICK_KEY, LOOT_KEY]] as const
  )

/** Plan D21 / D22 wiring: the Graph / List switch sits left of the heading, a node's Done box ticks it
 *  without opening the panel, the keyboard reaches it, and list rows carry the box too. */
async function stepDoneBox(page: Page): Promise<void> {
  const left = await page.evaluate(() => {
    const sw = document.querySelector('[data-testid="quest-mode-graph"]')?.getBoundingClientRect()
    const h = document.querySelector('[data-testid="quest-steps"] h2')?.getBoundingClientRect()
    return sw !== undefined && h !== undefined && sw.left < h.left
  })
  check('the Graph / List switch sits left of the steps heading', left)
  const key = await todoBoxKey(page)
  if (!check('a todo graph node carries a Done box', key !== null)) return
  const box = `${DONE_BOX}[data-key="${key ?? ''}"]`
  const label = await page.getAttribute(box, 'aria-label')
  check('the Done box has a name for screen readers', (label ?? '').startsWith('Done: '), String(label))
  await page.click(box)
  const done = await settle(() => stateOf(page, key ?? ''), (s) => s === 'done', { timeoutMs: 10_000 })
  const panel = await page.$('[data-testid="quest-node-panel"]')
  check('ticking the Done box marks the node done without opening the panel', done === 'done' && panel === null, `${String(done)} panel=${String(panel !== null)}`)
  await page.focus(box)
  await page.keyboard.press('Space')
  const back = await settle(() => stateOf(page, key ?? ''), (s) => s === 'todo', { timeoutMs: 10_000 })
  check('the keyboard reaches the Done box and Space unticks it', back === 'todo', String(back))
  await page.click('[data-testid="quest-mode-list"]')
  const rows = await settle(() => page.evaluate((s) => document.querySelectorAll(`[data-testid="quest-list"] ${s}`).length, DONE_BOX), (n) => n > 0, { timeoutMs: 10_000 })
  check('list rows carry the Done box too', rows > 0, `boxes=${String(rows)}`)
  await shoot(page, 'soulfire-list', '[data-testid="quest-steps"]')
  // issue #40: the List reads first step first, numbered, the reward's hand-in last; the Tree from the reward down
  const keysOf = (): Promise<{ view: string; keys: string[]; first: string }> =>
    page.evaluate(() => ({
      view: document.querySelector('[data-testid="quest-list"]')?.getAttribute('data-view') ?? '',
      keys: [...document.querySelectorAll('[data-testid="quest-list"] [data-testid="quest-list-row"]')].map((e) => e.getAttribute('data-key') ?? ''),
      first: document.querySelector('[data-testid="quest-list-num"]')?.textContent ?? ''
    }))
  const list = await keysOf()
  check('the List is numbered and ends on the final hand-in', list.view === 'list' && list.first === '1.' && (list.keys.at(-1) ?? '').startsWith('r:') && !(list.keys[0] ?? '').startsWith('r:'), `${list.view} ${list.first} ${list.keys.join(',')}`)
  await page.click('[data-testid="quest-mode-tree"]')
  const tree = await settle(keysOf, (t) => t.view === 'tree', { timeoutMs: 10_000 })
  check('the Tree starts at the reward, unnumbered', (tree.keys[0] ?? '').startsWith('r:') && tree.first === '', `${tree.view} ${tree.keys.join(',')}`)
  await shoot(page, 'soulfire-tree', '[data-testid="quest-steps"]')
  await page.click('[data-testid="quest-mode-graph"]')
  await page.waitForSelector(NODE, { timeout: 10_000 })
  await shoot(page, 'soulfire-page', '[data-testid="quests-page"]')
}

const LEGEND_KEY = 'eq.questMarkColors'
const hurtsFill = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.querySelector('[data-testid="quest-legend-entry"][data-mark="hurts"] svg polygon')?.getAttribute('fill') ?? null)

/** Plan D20 wiring: the legend names the faction marks, Edit colours opens the picker, a pick recolours
 *  the mark and is kept per install, Back to defaults puts it back. */
async function stepLegend(page: Page): Promise<void> {
  const marks = await page.evaluate(() => [...document.querySelectorAll('[data-testid="quest-legend-entry"]')].map((e) => e.getAttribute('data-mark')))
  check('the legend names the faction and danger marks', ['needs', 'hurts', 'helps', 'danger'].every((m) => marks.includes(m)), marks.join(','))
  const before = await hurtsFill(page)
  await page.click('[data-testid="quest-legend-edit"]')
  const editor = await page.waitForSelector('[data-testid="quest-legend-editor"]', { timeout: 5_000 }).then(() => true, () => false)
  if (!check('Edit colours opens the colour picker', editor)) return
  const pick = await page.evaluate((b) => {
    const sw = [...document.querySelectorAll('[data-testid="quest-legend-swatch"][data-mark="hurts"]')].find((e) => e.getAttribute('data-hex') !== b)
    return sw?.getAttribute('data-hex') ?? null
  }, before)
  await page.click(`[data-testid="quest-legend-swatch"][data-mark="hurts"][data-hex="${pick ?? ''}"]`)
  const after = await settle(() => hurtsFill(page), (f) => f === pick, { timeoutMs: 5_000 })
  const kept = await page.evaluate((k) => localStorage.getItem(k), LEGEND_KEY)
  check('picking a colour recolours the mark and keeps the pick', after === pick && (kept ?? '').includes(pick ?? '#'), `${String(before)} -> ${String(after)}; stored ${String(kept)}`)
  await shoot(page, 'legend-editor', '[data-testid="quest-legend"]')
  await page.click('[data-testid="quest-legend-reset"]')
  const reset = await settle(() => hurtsFill(page), (f) => f === before, { timeoutMs: 5_000 })
  const cleared = await page.evaluate((k) => localStorage.getItem(k), LEGEND_KEY)
  check('Back to defaults puts the colour back', reset === before && cleared === null, `${String(reset)}; stored ${String(cleared)}`)
  await page.click('[data-testid="quest-legend-edit"]')
}

const CARD = '.MuiTooltip-popper [data-testid="item-card"]'
const cardShown = (page: Page): Promise<boolean> => page.evaluate((c) => document.querySelector(c) !== null, CARD)

/** Hover `sel`, then report whether the app's item card opened (the card waits 250 ms to open). */
async function hoverCard(page: Page, sel: string, opens: boolean): Promise<boolean> {
  await page.mouse.move(0, 0)
  await settle(() => cardShown(page), (s) => !s, { timeoutMs: 3_000 })
  await page.hover(sel)
  return settle(() => cardShown(page), (s) => s === opens, { timeoutMs: opens ? 5_000 : 900 })
}

/** Owner, 2026-12-02: the item card opens over an ITEM NAME (in a node, a list row, the tables), and
 *  nowhere else on a node; a node naming no item opens none. */
async function stepItemHover(page: Page): Promise<void> {
  const name = `${NODE} [data-testid="quest-item-name"]`
  await page.waitForSelector(name, { timeout: 15_000 })
  check("hovering an item name in a graph node opens the app's item card", await hoverCard(page, name, true))
  await shoot(page, 'node-item-card', '[data-testid="quests-view"]')
  const gate = `${NODE}[data-kind="gate"]`
  const none = (await page.$(gate)) === null ? true : !(await hoverCard(page, gate, false))
  check('a node naming no item (a faction standing) opens no item card', none)
  const multi = `${NODE} [data-testid="quest-item-name"][data-item="Bog Juice"]`
  if ((await page.$(multi)) !== null) {
    await hoverCard(page, multi, true)
    await shoot(page, 'multi-item-node', '[data-testid="quests-view"]')
  }
  const still = '[data-testid="quest-items-needed"] [data-testid="quests-item"] .qname'
  check('hovering an item in Items needed opens the item card', await hoverCard(page, still, true))
  await shoot(page, 'items-needed-card', '[data-testid="quests-view"]')
  await page.click('[data-testid="quest-mode-list"]')
  const row = '[data-testid="quest-list"] [data-testid="quest-item-name"]'
  check('hovering an item name in a list row opens the item card', await hoverCard(page, row, true))
  await shoot(page, 'list-row-card', '[data-testid="quests-view"]')
  await page.mouse.move(0, 0)
  await page.click('[data-testid="quest-mode-graph"]')
  await page.waitForSelector(NODE, { timeout: 10_000 })
}

const nodeThere = (page: Page, key: string): Promise<boolean> => page.evaluate((s) => document.querySelector(s) !== null, nodeSel(key))
const hiddenCount = (page: Page): Promise<number> =>
  page.evaluate(() => Number(document.querySelector('[data-testid="quest-hidden-line"]')?.getAttribute('data-hidden') ?? '0'))
const clickBox = (page: Page, key: string): Promise<void> => page.click(`${DONE_BOX}[data-key="${key}"]`)

/** Owner, 2026-12-02: "Hide complete" hides finished steps at once when switched on; a step ticked
 *  while it is on stays a few seconds, then leaves; unticked within the wait it stays. */
async function stepHide(page: Page): Promise<void> {
  await page.mouse.move(0, 0)
  await shoot(page, 'hide-off', '[data-testid="quest-graph"]')
  await page.click('[data-testid="quest-hide-done"]')
  const at = await settle(() => hiddenCount(page), (n) => n > 0, { timeoutMs: 5_000 })
  check('Hide complete hides the finished steps at once and says how many', at > 0 && !(await nodeThere(page, TICK_KEY)), `hidden ${String(at)}`)
  const key = await todoBoxKey(page)
  if (!check('an open step to tick is on screen', key !== null)) return
  await clickBox(page, key ?? '')
  const stays = await nodeThere(page, key ?? '')
  const gone = await settle(() => nodeThere(page, key ?? ''), (t) => !t, { timeoutMs: 9_000 })
  const after = await hiddenCount(page)
  check('a step ticked while it is on stays a few seconds, then leaves, and the count follows', stays && !gone && after === at + 1, `stayed ${String(stays)}, hidden ${String(at)} -> ${String(after)}`)
  await shoot(page, 'hide-on', '[data-testid="quest-graph"]')
  const slip = await todoBoxKey(page)
  if (slip !== null) {
    await clickBox(page, slip)
    await clickBox(page, slip)
    await new Promise((r) => setTimeout(r, 5_500))
    check('unticked within the wait, the step stays', await nodeThere(page, slip))
  }
  await stepHideCarries(page)
  if (!(await openQuest(page, QUEST))) return
  await page.waitForSelector('[data-testid="quest-hidden-show"]', { timeout: 10_000 })
  await page.click('[data-testid="quest-hidden-show"]')
  const back = await settle(() => nodeThere(page, key ?? ''), (t) => t, { timeoutMs: 5_000 })
  check('"show" turns Hide complete off and brings the steps back', back && (await hiddenCount(page)) === 0)
  await clickBox(page, key ?? '')
}

async function stepRelaunch(page: Page): Promise<void> {
  await page.waitForSelector('[data-testid="nav-quests"]', { timeout: 60_000 })
  // The tab reopens on the page it was left on (a quest), so it is not necessarily the list.
  await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
  await page.waitForSelector('[data-testid="quests-view"]', { timeout: 60_000 })
  const door = await settle(
    () => page.evaluate(() => (document.querySelector('[data-testid="quests-open-plan"]') ?? document.querySelector('[data-testid="quests-nav-plan"]'))?.textContent ?? ''),
    (t) => t !== '',
    { timeoutMs: 30_000 }
  )
  check('the plan survives a relaunch', door.startsWith('Plan (1)'), door)
  if (!(await openQuest(page, QUEST))) return
  const state = await settle(() => stateOf(page, TICK_KEY), (s) => s === 'done', { timeoutMs: 15_000 })
  check('the hand tick survives a relaunch', state === 'done', String(state))
}

const BAR = '[data-testid="quest-node-hurts-bar"]'
/** The ignored factions are per character since 2026-12-02 (factions-ignore.e2e.mts): Primitive's entry. */
const IGNORED_KEY = 'eq.factionsDontCare.byCharacter'
const IGNORED_WHO = 'primitive_freeport'
const SEARCH_FACTIONS = 'input[data-testid="factions-search"]'

/** The first node wearing the red "lowers a faction" bar, by key. */
const barredKey = (page: Page): Promise<string | null> =>
  page.evaluate((b) => document.querySelector(b)?.closest('[data-testid="quest-node"]')?.getAttribute('data-key') ?? null, BAR)
const hasBar = (page: Page, key: string): Promise<boolean> =>
  page.evaluate(([k, b]) => document.querySelector(`[data-testid="quest-node"][data-key="${CSS.escape(k)}"] ${b}`) !== null, [key, BAR] as const)
const storedIgnored = (page: Page): Promise<string[]> =>
  page.evaluate(([k, who]) => (JSON.parse(localStorage.getItem(k) ?? '{}') as Record<string, string[]>)[who] ?? [], [IGNORED_KEY, IGNORED_WHO] as const)

/** The Factions tab's row test id for a faction (its name, matched past case), or ''. */
const rowIdOf = (page: Page, name: string): Promise<string> =>
  page.evaluate((n) => {
    for (const r of document.querySelectorAll('[data-testid^="factions-row-"]')) {
      if ((r.querySelector('td span')?.textContent?.trim().toLowerCase() ?? '') === n) return r.getAttribute('data-testid') ?? ''
    }
    return ''
  }, name.toLowerCase())

/** That row's Ignore box: ticked, unticked, or null when the row is not drawn. */
async function ignoreBoxOf(page: Page, name: string): Promise<{ id: string; on: boolean } | null> {
  const id = await rowIdOf(page, name)
  if (id === '') return null
  const on = await page.evaluate((s) => document.querySelector(s)?.classList.contains('Mui-checked') === true, `[data-testid="${id}"] [data-testid="factions-dont-care-toggle"]`)
  return { id, on }
}

/** On the step's panel, ignore every faction it lowers; returns the stored keys. */
async function ignoreFromPanel(page: Page, key: string): Promise<string[]> {
  await page.click(`${NODE}[data-key="${key}"]`)
  await page.waitForSelector('[data-testid="quest-node-marks-panel"]', { timeout: 10_000 })
  const care = '[data-testid="quest-node-marks-panel"] [data-testid="quest-faction-care"][data-ignored="false"]:has([data-mark="hurts"])'
  for (let i = 0; i < 6 && (await page.$(care)) !== null; i++) await page.click(care)
  return storedIgnored(page)
}

/** On the Factions tab: is the first faction ticked; then untick every one. */
async function untickOnFactionsTab(page: Page, names: readonly string[]): Promise<boolean> {
  await page.click('[data-testid="nav-factions"]')
  await page.waitForSelector(SEARCH_FACTIONS, { timeout: 30_000 })
  await page.fill(SEARCH_FACTIONS, names[0] ?? '')
  const first = await settle(() => ignoreBoxOf(page, names[0] ?? ''), (b) => b?.on === true, { timeoutMs: 10_000 })
  for (const name of names) {
    await page.fill(SEARCH_FACTIONS, name)
    const b = await settle(() => ignoreBoxOf(page, name), (x) => x !== null, { timeoutMs: 5_000 })
    if (b?.on === true) await page.click(`[data-testid="${b.id}"] [data-testid="factions-dont-care-toggle"] input`)
  }
  return first?.on === true
}

/** Plan D32 wiring: ignore a faction from a step's panel, the node loses its red bar, the Factions tab's
 *  Ignore box shows it ticked (one list), untick it there, the bar comes back. */
async function stepIgnore(page: Page): Promise<void> {
  const key = (await settle(() => barredKey(page), (k) => k !== null, { timeoutMs: 10_000 })) ?? ''
  if (!check('a SoulFire step wears the red bar for a faction it lowers', key !== '')) return
  const stored = await ignoreFromPanel(page, key)
  const quiet = await settle(() => hasBar(page, key), (b) => !b, { timeoutMs: 5_000 })
  check("ignoring the step's factions from its panel takes the red bar off the node", !quiet && stored.length > 0, `stored ${stored.join(', ')}`)
  await shoot(page, 'soulfire-ignored-panel', '[data-testid="quests-view"]')
  await page.keyboard.press('Escape')
  await shoot(page, 'legend-factions', '[data-testid="quest-plan-factions"]')
  const ticked = await untickOnFactionsTab(page, stored)
  check('the Factions tab shows the same faction ignored (one list)', ticked, stored[0] ?? '')
  const left = await storedIgnored(page)
  await page.click('[data-testid="nav-quests"]')
  await openQuest(page, QUEST)
  const back = await settle(() => hasBar(page, key), (b) => b, { timeoutMs: 15_000 })
  check('unticking it on the Factions tab brings the red bar back', back && left.length === 0, `stored after ${left.join(', ') || 'none'}`)
}

/** The committed faction dump, staged as this character's (`<char>_<server>-<CLASS>-Factions.txt`). */
function stageFactionDump(log: FixtureLog): void {
  const at = join(log.installDir, 'Primitive_freeport-WAR-Factions.txt')
  copyFileSync(join(import.meta.dirname, '..', 'fixtures', 'Drywrought_oggok-WAR-Factions.txt'), at)
  const now = new Date()
  utimesSync(at, now, now)
}

/** The folded panels at a narrow width, for a person to look at (one column); only with EQ_E2E_SHOTS. */
async function shootNarrow(app: ElectronApplication, page: Page): Promise<void> {
  if ((process.env.EQ_E2E_SHOTS ?? '') === '') return
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.setContentSize(640, 1100)))
  if (await openQuest(page, 'The Torrid Corruptor')) await shoot(page, 'quest-page-folded-narrow', '[data-testid="quests-page"]')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.setContentSize(1600, 1400)))
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log')
  stageFactionDump(log)
  const userData = makeUserData()
  try {
    const first = await launchOnFixture(log, { userData })
    let page: Page | null = null
    try {
      page = await mainWindow(first.app)
      if ((process.env.EQ_E2E_SHOTS ?? '') !== '') await first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.setContentSize(1600, 1400)))
      await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60_000 })
      if (!(await openTab(page))) throw new Error('the Quests tab never listed quests - nothing below can be asserted')
      await stepZoneChipUnknown(page)
      await stepLevelSort(page)
      await stepLevelRange(page)
      await stepFinalReward(page)
      await stepSearch(page)
      await stepQuestFirstNode(page)
      await stepRowPlan(page)
      await stepPage(page)
      await stepStartLocCopy(first.app, page)
      await stepPlan(page)
      await stepNextInChain(page)
      await stepTick(page)
      await stepDoneBox(page)
      await stepLegend(page)
      await stepIgnore(page)
      await stepItemHover(page)
      await stepCraftLink(page)
      await stepHide(page)
      await stepLog(page, log)
      await stepItemsSettled(page)
      await stepHandInFactions(page, log)
      await stepKillEvidence(page, log)
      await stepGateName(page)
      await stepFocusBlock(page)
      await stepNote(page)
      await stepWikiGuide(page)
      await stepShownName(page)
      await stepScrollSpell(page)
      await stepFold(page)
      await shootNarrow(first.app, page)
      await stepNotInGame(page)
      await stepZoneChip(page, log)
      // last: it sets the page's viewport to the default window size (questPlanTidySteps.mts)
      await stepPlanTidy(page)
      await stepNextHover(page)
      // last: it leaves "One step per source" on for the relaunch (questYieldSplitSteps.mts)
      await stepYieldSplit(page)
      if (failures.length) await dumpArtifacts(page, 'quests-FAIL')
    } finally {
      await first.close()
    }
    const second = await launchOnFixture(log, { userData })
    try {
      page = await mainWindow(second.app)
      await stepRelaunch(page)
      await stepYieldSplitKept(page)
      if (failures.length) await dumpArtifacts(page, 'quests-FAIL-relaunch')
    } finally {
      await second.close()
    }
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
