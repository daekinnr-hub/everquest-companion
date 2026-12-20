// Steps of tests/e2e/quests.e2e.mts that round 3 added (2026-12-02), and the two helpers they share
// with it (opening a quest, a picture), kept apart so the spec stays under the file-length rule: the
// plan button on a browse row, Hide complete carrying across pages, a step's note, the folding fact
// panels; and a crafted item's door to the Tradeskills tab and back (2026-12-03).

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'
import type { FixtureLog } from './logFixture.mjs'

export const QUEST = "Zimel's Blades (SoulFire)"
export const SEARCH = 'input[data-testid="quests-search"]'
export const NODE = '[data-testid="quest-node"]'
export const nodeSel = (key: string): string => `${NODE}[data-key="${key}"]`

export async function openQuest(page: Page, name: string): Promise<boolean> {
  if (await page.$('[data-testid="quests-to-list"]')) await page.click('[data-testid="quests-to-list"]')
  await page.fill(SEARCH, name)
  const page_ = await settle(
    () => page.evaluate((n) => document.querySelector(`[data-testid="quests-row"][data-page="${n.replace(/"/g, '\\"')}"]`) !== null, name),
    (found) => found,
    { timeoutMs: 15_000 }
  )
  if (!page_) return false
  await page.evaluate((n) => {
    const row = document.querySelector(`[data-testid="quests-row"][data-page="${n.replace(/"/g, '\\"')}"]`)
    ;(row?.querySelector('button.MuiButtonBase-root:not([data-testid])') as HTMLElement | null)?.click()
  }, name)
  return page.waitForSelector('[data-testid="quests-page"]', { timeout: 15_000 }).then(
    () => true,
    () => false
  )
}

/** A screenshot for a person to look at, only when `EQ_E2E_SHOTS` names a folder (never asserted on). */
export async function shoot(page: Page, name: string, selector?: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '') return
  mkdirSync(dir, { recursive: true })
  // a clip of the element's box, not an element shot: that waits for the element to be still, and
  // the graph pane re-measures its width for a while after it mounts
  const el = selector === undefined ? null : await page.$(selector)
  await el?.scrollIntoViewIfNeeded().catch(() => undefined)
  const box = (await el?.boundingBox()) ?? undefined
  const clip = box === undefined ? undefined : { x: Math.max(0, box.x), y: Math.max(0, box.y), width: box.width, height: box.height }
  const take = (): Promise<unknown> => page.screenshot({ path: join(dir, `${name}.png`), timeout: 15_000, ...(clip === undefined ? {} : { clip }) })
  // a hidden window now and then misses a frame: one more try before giving up on a picture
  await take().catch(() => take()).catch((err: unknown) => console.log(`shot ${name}: ${String(err)}`))
}

const ROW_PLAN = '[data-testid="quests-row-plan"]'
const ROW_QUEST = 'Rain Caller Quest'
const planCount = (page: Page): Promise<number> =>
  page.evaluate(() => Number(/Plan \((\d+)\)/.exec(document.querySelector('[data-testid="quests-open-plan"]')?.textContent ?? '')?.[1] ?? '0'))
const rowPlanned = (page: Page, quest: string): Promise<string | null> =>
  page.evaluate(([q, b]) => document.querySelector(`[data-testid="quests-row"][data-page="${q.replace(/"/g, '\\"')}"] ${b}`)?.getAttribute('data-planned') ?? null, [quest, ROW_PLAN] as const)

/** Owner, relayed 2026-12-02: add a quest to the plan straight from its row (the star is the pin, not
 *  the plan): the header's count rises, the quest page's button reads "In plan", and the row takes it
 *  back out. Pictures of a few rows (one planned, one pinned, one neither). */
export async function stepRowPlan(page: Page): Promise<void> {
  await page.fill(SEARCH, ROW_QUEST.split(' ')[0] ?? '')
  const there = await settle(() => rowPlanned(page, ROW_QUEST), (v) => v !== null, { timeoutMs: 15_000 })
  if (!check('a browse row carries the plan button, not planned', there === 'false', String(there))) return
  const before = await planCount(page)
  await page.click(`[data-testid="quests-row"][data-page="${ROW_QUEST}"] ${ROW_PLAN}`)
  const on = await settle(() => rowPlanned(page, ROW_QUEST), (v) => v === 'true', { timeoutMs: 10_000 })
  const after = await settle(() => planCount(page), (n) => n === before + 1, { timeoutMs: 10_000 })
  const stayed = (await page.$('[data-testid="quests-browse"]')) !== null
  check("the row's plan button adds the quest without opening it, and the header's Plan count rises", on === 'true' && after === before + 1 && stayed, `${String(before)} -> ${String(after)}, still on the list ${String(stayed)}`)
  const label = await page.getAttribute(`[data-testid="quests-row"][data-page="${ROW_QUEST}"] ${ROW_PLAN}`, 'aria-label')
  check("the button's accessible name names the quest", (label ?? '').includes(ROW_QUEST), String(label))
  // a second row pinned, for the picture: one planned, one pinned, one neither
  const other = await page.evaluate((q) => [...document.querySelectorAll('[data-testid="quests-row"]')].map((r) => r.getAttribute('data-page')).find((x) => x !== null && x !== q) ?? null, ROW_QUEST)
  if (other !== null) await page.click(`[data-testid="quests-row"][data-page="${other.replace(/"/g, '\\"')}"] [data-testid="quests-pin"]`)
  await page.mouse.move(0, 0)
  await shoot(page, 'browse-rows-plan-pin', '[data-testid="quests-list"]')
  if (other !== null) await page.click(`[data-testid="quests-row"][data-page="${other.replace(/"/g, '\\"')}"] [data-testid="quests-pin"]`)
  if (await openQuest(page, ROW_QUEST)) {
    const btn = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-plan-toggle"]')?.textContent ?? ''), (t) => t.includes('In plan'), { timeoutMs: 10_000 })
    check(`the quest page's own button reads "In plan"`,btn.includes('In plan'), btn)
    await page.click('[data-testid="quests-to-list"]')
  }
  await page.fill(SEARCH, ROW_QUEST.split(' ')[0] ?? '')
  await settle(() => rowPlanned(page, ROW_QUEST), (v) => v === 'true', { timeoutMs: 10_000 })
  await page.click(`[data-testid="quests-row"][data-page="${ROW_QUEST}"] ${ROW_PLAN}`)
  const off = await settle(() => rowPlanned(page, ROW_QUEST), (v) => v === 'false', { timeoutMs: 10_000 })
  const back = await settle(() => planCount(page), (n) => n === before, { timeoutMs: 10_000 })
  check('the row takes it back out of the plan and the count falls', off === 'false' && back === before, `${String(back)}`)
}

const hideOn = (page: Page): Promise<string | null> => page.evaluate(() => document.querySelector('[data-testid="quest-hide-done"]')?.getAttribute('aria-pressed') ?? null)

/** Owner, relayed 2026-12-02: Hide complete stays on for every quest page once switched on (one
 *  app-wide choice): another quest's page and the plan page open with it on. */
export async function stepHideCarries(page: Page): Promise<void> {
  const other = await openQuest(page, 'The Torrid Corruptor')
  const there = other ? await settle(() => hideOn(page), (v) => v !== null, { timeoutMs: 15_000 }) : null
  check('Hide complete carries from one quest page to another', there === 'true', String(there))
  await page.click('[data-testid="quests-nav-plan"]')
  const plan = await settle(() => hideOn(page), (v) => v !== null, { timeoutMs: 15_000 })
  check('…and to the plan page', plan === 'true', String(plan))
}

const noteNode = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.querySelector('[data-testid="quest-node-marks"] [data-mark="note"]')?.closest('[data-testid="quest-node"]')?.getAttribute('data-key') ?? null)

/** A step's quiet note (round 3): the small "i" on the node, its words in the node's hover, a "Note"
 *  line in the step's panel, the legend names it. The quest is picked from the shipped pack at run time
 *  (questNotePick.mts); loaded here only, so the many specs that import this file do not read the pack. */
export async function stepNote(page: Page): Promise<void> {
  const { firstNotedQuest } = await import('./questNotePick.mjs')
  const quest = firstNotedQuest()
  if (!check('the shipped quest pack has a listed quest whose graph carries a step note', quest !== null)) return
  const opened = await openQuest(page, quest ?? '')
  const key = opened ? await settle(() => noteNode(page), (k) => k !== null, { timeoutMs: 5_000 }) : null
  if (!check('a quest with a step note draws the small "i" on that node', key !== null, `${String(quest)}${opened ? '' : ' (did not open)'}`)) return
  const title = await page.getAttribute(nodeSel(key ?? ''), 'data-tip')
  check("the note's words are in the node's hover", (title ?? '').includes('Note: '), String(title))
  check('the note mark is in the legend', (await page.$('[data-testid="quest-legend-entry"][data-mark="note"]')) !== null)
  // the node is highlighted only for a faction it lowers or a danger, never for its note
  const loud = await page.evaluate((s) => {
    const box = document.querySelector(s)?.closest('[data-testid="quest-node-box"]')
    const other = box?.querySelector('[data-testid="quest-node-marks"] [data-mark="hurts"]:not([data-quiet]), [data-testid="quest-node-marks"] [data-mark="danger"]') ?? null
    return { loud: box?.getAttribute('data-loud') ?? null, other: other !== null }
  }, nodeSel(key ?? ''))
  check('the note never highlights the node (only a lowered faction or a danger does)', (loud.loud === 'true') === loud.other, JSON.stringify(loud))
  await page.mouse.move(0, 0)
  await shoot(page, 'node-note-mark', '[data-testid="quest-steps"]')
  await page.click(nodeSel(key ?? ''))
  const line = await page.waitForSelector('[data-testid="quest-focus-note"]', { timeout: 10_000 }).then(() => true, () => false)
  check(`the step's focus block says the note as secondary text`, line)
  await shoot(page, 'node-note-panel', '[data-testid="quests-view"]')
  await page.keyboard.press('Escape')
}

const foldOpen = (page: Page, id: string): Promise<string | null> => page.evaluate((t) => document.querySelector(`[data-testid="${t}"]`)?.getAttribute('data-open') ?? null, id)

/** Owner, relayed 2026-12-02: Factions, Related zones and NPCs start collapsed, Start here open; a
 *  panel opened stays open on every quest page. */
export async function stepFold(page: Page): Promise<void> {
  if (!(await openQuest(page, 'The Torrid Corruptor'))) return
  const folded = await Promise.all(['quests-factions', 'quests-zones', 'quests-npcs'].map((t) => foldOpen(page, t)))
  const start = (await page.$('[data-testid="quests-start"]')) !== null
  check('Factions, Related zones and NPCs start collapsed; Start here is open', folded.every((f) => f === 'false') && start, folded.join(','))
  const summary = await page.evaluate(() => document.querySelector('[data-testid="quests-factions-summary"]')?.textContent ?? '')
  const npcs = await page.evaluate(() => document.querySelector('[data-testid="quests-npcs-summary"]')?.textContent ?? '')
  check('a collapsed header still says what is in it', summary !== '' && /\d/.test(npcs), `factions "${summary}", npcs "${npcs}"`)
  await page.mouse.move(0, 0)
  await shoot(page, 'quest-page-folded', '[data-testid="quests-page"]')
  await page.focus('[data-testid="quests-factions-toggle"]')
  await page.keyboard.press('Enter')
  const open = await settle(() => foldOpen(page, 'quests-factions'), (v) => v === 'true', { timeoutMs: 5_000 })
  const expanded = await page.getAttribute('[data-testid="quests-factions-toggle"]', 'aria-expanded')
  const rows = await page.evaluate(() => document.querySelectorAll('[data-testid="quests-receipt"], [data-testid="quests-gate"]').length)
  check('the keyboard opens Factions in place and it shows its list', open === 'true' && expanded === 'true' && rows > 0, `rows ${String(rows)}`)
  await shoot(page, 'quest-page-factions-open', '[data-testid="quests-page"]')
  await openQuest(page, QUEST)
  const kept = await settle(() => foldOpen(page, 'quests-factions'), (v) => v !== null, { timeoutMs: 10_000 })
  check('the choice holds on another quest page', kept === 'true' && (await foldOpen(page, 'quests-npcs')) === 'false', String(kept))
  await page.click('[data-testid="quests-factions-toggle"]')
}

const TORRID = 'The Torrid Corruptor'
const navPlan = (page: Page): Promise<string> => page.evaluate(() => document.querySelector('[data-testid="quests-nav-plan"]')?.textContent ?? '')
/** The Plan page's quest chips, counted. */
const planHeader = (page: Page): Promise<string> => page.evaluate(() => String(document.querySelectorAll('[data-testid="quest-plan-chip"]').length))

/** Owner, relayed 2026-12-02: "I have the SoulFire quest in my plan ... it doesn't show the Torrid
 *  Corrupter etc."; "I shouldn't have to exit the plan to go look at the next quest in the chain".
 *  With SoulFire planned alone, the Plan page offers The Torrid Corruptor after SoulFire's final step;
 *  adding it from there joins it to the plan and its steps to the graph without leaving the page. */
export async function stepNextInChain(page: Page): Promise<void> {
  // stepPlan leaves the tab on the Plan page (whose nav row has no Plan button)
  if ((await page.$('[data-testid="quest-plan"]')) === null) await page.click('[data-testid="quests-nav-plan"]')
  const box = `[data-testid="quest-used-by"][data-page="${TORRID}"]`
  const offered = await page.waitForSelector(box, { timeout: 15_000 }).then(() => true, () => false)
  if (!check('the Plan page offers The Torrid Corruptor after SoulFire\'s final step', offered)) return
  const before = await page.evaluate((s) => document.querySelectorAll(s).length, NODE)
  await page.mouse.move(0, 0)
  await shoot(page, 'plan-next-in-chain', '[data-testid="quest-steps"]')
  await page.click(`${box} [data-testid="quest-used-by-plan"]`)
  const count = await settle(() => planHeader(page), (t) => t.includes('2'), { timeoutMs: 10_000 })
  const after = await settle(() => page.evaluate((s) => document.querySelectorAll(s).length, NODE), (n) => n > before, { timeoutMs: 15_000 })
  const still = (await page.$('[data-testid="quest-plan"]')) !== null
  check('adding it there makes the plan 2 and its steps join the graph, on the same page', count === '2' && after > before && still, `${count}; nodes ${String(before)} -> ${String(after)}; on the plan ${String(still)}`)
  await shoot(page, 'plan-next-added', '[data-testid="quest-steps"]')
  // back to SoulFire alone for the steps after this one
  if (await openQuest(page, TORRID)) {
    await page.click('[data-testid="quests-plan-toggle"]')
    await settle(() => navPlan(page), (t) => t.includes('(1)'), { timeoutMs: 10_000 })
  }
}

const GONE = 'Become PvP (Qeynos)'
const BARE = 'Qeynos Badge Quests'
const CHIP = '[data-testid="quests-chip-not-in-game"]'
const rowText = (page: Page, quest: string): Promise<string | null> =>
  page.evaluate((g) => {
    const row = document.querySelector(`[data-testid="quests-row"][data-page="${g.replace(/"/g, '\\"')}"]`)
    return row === null ? null : (row.textContent ?? '')
  }, quest)

/** Reload the window and come back to the Quests list. */
async function reloadToList(page: Page): Promise<void> {
  await page.reload()
  await page.waitForSelector('[data-testid="nav-quests"]', { timeout: 60_000 })
  await page.click('[data-testid="nav-quests"]')
  await page.waitForSelector('[data-testid="quests-view"]', { timeout: 60_000 })
  if (await page.$('[data-testid="quests-to-list"]')) await page.click('[data-testid="quests-to-list"]')
  await page.waitForSelector(SEARCH, { timeout: 30_000 })
}

/** Owner, relayed 2026-12-02: pages the wiki tags {{Delete}} are hidden by default, "as long as there
 *  is a (show not in game) or something so they can toggle them on". On the shipped data: a tag with a
 *  reason (Become PvP (Qeynos)) is hidden until the chip is on; a bare tag (Qeynos Badge Quests) stays
 *  listed with its mark (owner 2026-12-18: "The wiki has this page marked for deletion" on every one); the chip names how
 *  many it hides; the choice survives a reload. */
export async function stepNotInGame(page: Page): Promise<void> {
  if (await page.$('[data-testid="quests-to-list"]')) await page.click('[data-testid="quests-to-list"]')
  await page.fill(SEARCH, 'Qeynos')
  const bare = await settle(() => rowText(page, BARE), (t) => t !== null, { timeoutMs: 15_000 })
  const hidden = await rowText(page, GONE)
  const chip = (await page.textContent(CHIP)) ?? ''
  check('by default a reasoned {{Delete}} page is hidden and the chip says how many; a bare tag stays, marked', hidden === null && /Show not in game \(\d+\)/.test(chip) && (bare ?? '').includes('The wiki has this page marked for deletion'), `chip "${chip}"; bare "${String(bare)}"`)
  await page.click(CHIP)
  const shown = await settle(() => rowText(page, GONE), (t) => t !== null, { timeoutMs: 10_000 })
  check('"Show not in game" lists it with its "No longer in game (the wiki has this page marked for deletion)" mark', (shown ?? '').includes('No longer in game (the wiki has this page marked for deletion)'), String(shown))
  await page.mouse.move(0, 0)
  await shoot(page, 'browse-not-in-game', '[data-testid="quests-list"]')
  await reloadToList(page)
  const kept = await settle(() => rowText(page, GONE), (t) => t !== null, { timeoutMs: 15_000 })
  check('the choice survives a reload', kept !== null && (await page.getAttribute(CHIP, 'aria-pressed')) === 'true', String(kept))
  await page.click(CHIP)
}

/** A quest to do first that is not planned carries the plan button on its node (owner, relayed
 *  2026-12-02): on The Torrid Corruptor's page, the SoulFire quest node (with SoulFire not planned). */
export async function stepQuestFirstNode(page: Page): Promise<void> {
  if (!(await openQuest(page, 'The Torrid Corruptor'))) return
  const btn = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-node-plan"]')?.getAttribute('data-planned') ?? null), (v) => v !== null, { timeoutMs: 10_000 })
  check('a quest-first node carries the plan button', btn !== null, String(btn))
  if (btn !== 'false') {
    await page.click('[data-testid="quests-to-list"]')
    return
  }
  await page.click('[data-testid="quest-node-plan"]')
  const on = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-node-plan"]')?.getAttribute('data-planned') ?? null), (v) => v === 'true', { timeoutMs: 10_000 })
  const still = (await page.$('[data-testid="quests-page"]')) !== null
  check('…and adds that quest to the plan without leaving the page', on === 'true' && still, String(on))
  await page.click('[data-testid="quest-node-plan"]')
  await settle(() => page.evaluate(() => document.querySelector('[data-testid="quest-node-plan"]')?.getAttribute('data-planned') ?? null), (v) => v === 'false', { timeoutMs: 10_000 })
  await page.click('[data-testid="quests-to-list"]')
  await page.waitForSelector(SEARCH, { timeout: 15_000 })
}

const CRAFTED = 'Bog Juice'
const PANEL = '[data-testid="quests-panel"]'
const DOOR = `${PANEL} [data-testid="quests-open-tradeskills"]`
const textOf = (page: Page, s: string): Promise<string> => page.evaluate((x) => (document.querySelector(x) as HTMLElement | null)?.innerText.trim() ?? '', s)

/** Owner, 2026-12-03, on the item panel for Bog Juice: "crafted items should take us to the tradeskill
 *  crafting or have a link for it". On SoulFire's page: Bog Juice's panel carries "Open in Tradeskills";
 *  it opens the Brewing workbench on Bog Juice's recipe with a Back to Quests; Back finds the same quest
 *  with the same panel open. */
export async function stepCraftLink(page: Page): Promise<void> {
  if (!(await openQuest(page, QUEST))) return
  const clicked = await settle(
    () =>
      page.evaluate((name) => {
        const btn = [...document.querySelectorAll('[data-testid="quests-item"]')].find((b) => (b.querySelector('.qname')?.textContent ?? '').trim().startsWith(name))
        ;(btn as HTMLElement | undefined)?.click()
        return btn !== undefined
      }, CRAFTED),
    (c) => c,
    { timeoutMs: 15_000 }
  )
  if (!check(`SoulFire's page names ${CRAFTED} as an item to open`, clicked)) return
  const door = await page.waitForSelector(DOOR, { timeout: 20_000 }).then(() => true, () => false)
  const label = await page.getAttribute(PANEL, 'aria-label')
  if (!check(`${CRAFTED}'s panel carries "Open in Tradeskills"`, door && label === CRAFTED, String(label))) return
  await page.mouse.move(0, 0)
  await shoot(page, 'craft-link-panel', PANEL)
  await page.click(DOOR)
  const bench = await settle(() => textOf(page, '[data-testid="tradeskill-name"]'), (t) => t === 'Brewing', { timeoutMs: 20_000 })
  const picked = await settle(() => textOf(page, '[data-testid="tradeskill-picked"] [data-testid="planner-donor-name"]'), (t) => t === CRAFTED, { timeoutMs: 15_000 })
  check(`…that opens the Brewing workbench on ${CRAFTED}'s recipe`, bench === 'Brewing' && picked === CRAFTED, `${bench} / ${picked}`)
  const back = await textOf(page, '[data-testid="tradeskills-back"]')
  check('…with a Back to Quests', /^back to quests$/i.test(back), back)
  // the whole window: a clip of the section's full-height box comes out torn in the hidden window
  await shoot(page, 'craft-link-tradeskills')
  await page.click('[data-testid="tradeskills-back"]')
  const onQuest = await page.waitForSelector(`[data-testid="quests-page"][data-page="${QUEST}"]`, { timeout: 20_000 }).then(() => true, () => false)
  const again = await settle(() => page.evaluate((p) => document.querySelector(p)?.getAttribute('aria-label') ?? null, PANEL), (l) => l === CRAFTED, { timeoutMs: 10_000 })
  check('…and Back returns to the same quest with the same panel open', onQuest && again === CRAFTED, `quest ${String(onQuest)}, panel ${String(again)}`)
  await page.keyboard.press('Escape')
}

const HERE_CHIP = '[data-testid="quests-chip-here"]'
const chipState = (page: Page): Promise<{ label: string; disabled: boolean; on: string | null }> =>
  page.evaluate((c) => {
    const el = document.querySelector(c)
    return { label: el?.textContent ?? '', disabled: el?.classList.contains('Mui-disabled') === true, on: el?.getAttribute('aria-pressed') ?? null }
  }, HERE_CHIP)

/** "Zone I'm in" before any zone line: disabled (the hover says why). */
export async function stepZoneChipUnknown(page: Page): Promise<void> {
  const s = await chipState(page)
  check('"Zone I\'m in" is disabled while the app does not know the zone', s.disabled && s.label === "Zone I'm in", JSON.stringify(s))
}

/** Owner, relayed 2026-12-02: "you can add a 'zone I'm in' to the app's Quests tab". The chip narrows the
 *  list to quests with something in the player's zone, names the zone, follows zoning, is remembered. */
export async function stepZoneChip(page: Page, log: FixtureLog): Promise<void> {
  await reloadToList(page)
  await page.fill(SEARCH, '')
  const all = await page.evaluate(() => document.querySelector('[data-testid="quests-count"]')?.textContent ?? '')
  log.append('You have entered North Freeport.')
  const known = await settle(() => chipState(page), (s) => !s.disabled, { timeoutMs: 20_000 })
  if (!check('the chip is on offer once the app knows the zone', !known.disabled, JSON.stringify(known))) return
  await page.click(HERE_CHIP)
  const on = await settle(() => chipState(page), (s) => s.label === 'In North Freeport', { timeoutMs: 10_000 })
  // the list follows the filters a frame later (a deferred value): wait for the rows to say why
  const whyOf = (): Promise<boolean[]> => page.evaluate(() => [...document.querySelectorAll('[data-testid="quests-row"]')].slice(0, 5).map((r) => /starts here|steps? here|items? drops? or sells? here|NPCs? here/.test(r.textContent ?? '')))
  const why = await settle(whyOf, (w) => w.length > 0 && w.every(Boolean), { timeoutMs: 15_000 })
  const count = await page.evaluate(() => document.querySelector('[data-testid="quests-count"]')?.textContent ?? '')
  check('on, it names the zone and narrows the list to quests with something there, each saying why', on.label === 'In North Freeport' && count !== all && why.length > 0 && why.every(Boolean), `${all} -> ${count}; ${JSON.stringify(why)}`)
  await page.mouse.move(0, 0)
  await shoot(page, 'zone-chip-north-freeport', '[data-testid="quests-browse"]')
  log.append('You have entered West Freeport.')
  const moved = await settle(() => chipState(page), (s) => s.label === 'In West Freeport', { timeoutMs: 20_000 })
  const count2 = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-count"]')?.textContent ?? ''), (t) => t !== count, { timeoutMs: 15_000 })
  check('zoning changes the list without a click', moved.label === 'In West Freeport' && count2 !== count, `${count} -> ${count2}`)
  await page.fill(SEARCH, 'zzzz no quest has this')
  const empty = await settle(() => page.evaluate(() => document.querySelector('[data-testid="quests-no-match"]')?.textContent ?? ''), (t) => t !== '', { timeoutMs: 10_000 })
  check('an empty result says no quest has anything in the zone', empty.includes('West Freeport'), empty)
  await page.fill(SEARCH, '')
  await reloadToList(page)
  log.append('You have entered West Freeport.')
  const kept = await settle(() => chipState(page), (s) => s.on === 'true', { timeoutMs: 20_000 })
  check('the choice is remembered across a reload', kept.on === 'true', JSON.stringify(kept))
  await shoot(page, 'zone-chip-after-reload', '[data-testid="quests-browse"]')
  await page.click(HERE_CHIP)
}
