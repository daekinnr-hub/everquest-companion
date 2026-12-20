/**
 * Headless Electron integration test for the QUESTS TAB'S DOORS to and from the other tabs (audit
 * docs/community/audits/2026-12-03-new-tabs-cross-links.md; owner, 2026-12-03: "make sure we
 * integrated and cross linked things between these new pages correctly").
 *
 * WIRING ONLY (WORKFLOW.md, "What belongs in e2e"): a faction on a quest page opens the Factions tab on
 * that faction and its Back returns to the same quest; the Start card's Map opens Maps and its Back
 * returns; the NPC panel's Show on map opens the Zone map with the NPC's pin ringed and its Back returns
 * (owner, 2026-12-04: "sure why not"); the NPC panel's "View <name> on wiki" links the giver's page (owner, 2026-12-05); the NPC
 * panel's Open in Mobs opens the mob and its Back returns; a quest chip on a mob page
 * opens the Quests tab on that quest with a Back to Mobs; a quest line in the item card (hovered on a
 * mob page's drop) opens the Quests tab; the owner's walk (2026-12-05: a quest -> a faction -> an item
 * reward -> Back) finds the Factions search and the open faction again, and the mouse's Forward
 * returns to the item; Alt+Right / Alt+Left walk the same history; the left menu keeps the search and
 * Clear filters resets it; a mob page's search comes back the same way; no renderer console error on the way. Which spelling the
 * Factions search gets and which mob quests count as catalog are unit-tested
 * (tests/questsFactionLink.test.mts, tests/mobQuestCatalog.test.mts).
 *
 * Names come from the committed data: Zimel's Blades (SoulFire), its giver Kalatrina Plossen, and
 * Xicotl, whose wiki page links the quest and who drops its Glowing Sword Hilt.
 *
 * Run: `npm run test:e2e -- quests-crosslinks`.
 */
import { copyFileSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, note, reportRun, settle, settleStable } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture, type FixtureLog } from './logFixture.mjs'
import { hoverAt } from './settle.mjs'
import { QUEST, openQuest } from './questsSteps.mjs'
import { pressMouseButton } from './mouseButtons.mjs'

const MOB = 'Xicotl'
/** a mob the quest catalog itself names (Aegis of Life Quest lists it under Related NPCs) */
const NAMED_MOB = 'Lord Grimrot'
const QUEST_PAGE = `[data-testid="quests-page"][data-page="${QUEST.replace(/"/g, '\\"')}"]`

function appears(page: Page, sel: string, ms = 20_000): Promise<boolean> {
  return page.waitForSelector(sel, { timeout: ms }).then(
    () => true,
    () => false
  )
}

/** Click the first match by the DOM (no pointer travel: the claim is where the click goes). */
async function clickFirst(page: Page, sel: string): Promise<boolean> {
  return page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement | null
    el?.click()
    return el !== null
  }, sel)
}

async function backToQuest(page: Page, backSel: string, what: string): Promise<void> {
  if (!check(`${what} shows a Back`, await appears(page, backSel, 15_000))) return
  await page.click(backSel)
  check(`${what}: Back returns to the same quest page`, await appears(page, QUEST_PAGE, 15_000))
}

async function stepFaction(page: Page): Promise<void> {
  if ((await page.getAttribute('[data-testid="quests-factions"]', 'data-open')) !== 'true') await page.click('[data-testid="quests-factions-toggle"]')
  const link = '[data-testid="quests-receipt"] [data-testid="faction-link"] [role="button"]'
  if (!check('a faction on the quest page is a link', await appears(page, link, 10_000))) return
  const name = (await page.textContent(link)) ?? ''
  await page.click(link)
  const search = await settle(
    () => page.evaluate(() => (document.querySelector('input[data-testid="factions-search"]') as HTMLInputElement | null)?.value ?? null),
    (v) => v !== null && v !== '',
    { timeoutMs: 20_000 }
  )
  check('it opens the Factions tab searching that faction', search !== null && search !== '', `${name} -> ${String(search)}`)
  await backToQuest(page, '[data-testid="factions-back"]', 'the Factions tab')
}

async function stepMap(page: Page): Promise<void> {
  const map = await page.evaluate(() => {
    const el = [...document.querySelectorAll('[data-testid="quests-start"] [role="button"]')].find((b) => b.textContent === 'Map') as HTMLElement | undefined
    el?.click()
    return el !== undefined
  })
  if (!check("the Start card offers the zone's Map", map)) return
  await backToQuest(page, '[data-testid="maps-back"]', 'the Maps tab')
}

/** The Start card's giver, in the NPC panel; true once the panel is up. */
async function openGiverPanel(page: Page): Promise<boolean> {
  const giver = await page.evaluate(() => {
    const dd = [...document.querySelectorAll('[data-testid="quests-start"] dt')].find((d) => d.textContent === 'Giver')?.nextElementSibling
    const el = dd?.querySelector('[role="button"]') as HTMLElement | null
    el?.click()
    return el?.textContent ?? null
  })
  return check("the Start card's giver opens the NPC panel", giver !== null && (await appears(page, '[data-testid="quests-panel"]', 10_000)), String(giver))
}

/** What the Zone map drew: the map, its no-map panel (`MapsView` draws that only once the packs and the
 *  fetch have answered), or nothing yet. A panel must hold still before it counts as the answer. */
async function mapOrPanel(page: Page): Promise<'map' | 'panel' | 'none'> {
  const read = (): Promise<'map' | 'panel' | 'none'> =>
    page.evaluate(() =>
      document.querySelector('[data-testid="maps-surface"]') !== null
        ? 'map'
        : document.querySelector('[data-testid="maps-empty"]') !== null
          ? 'panel'
          : 'none'
    )
  const first = await settle(read, (s) => s !== 'none', { timeoutMs: 20_000 })
  return first === 'map' ? first : settleStable(read, { timeoutMs: 5_000, stable: 4 })
}

/** The NPC panel's Show on map rings the giver's own pin on the Zone map (unit: tests/zoneLinkOpener.test.mts). */
async function stepNpcMap(page: Page): Promise<void> {
  if (!(await openGiverPanel(page))) return
  const button = '[data-testid="quests-panel"] [data-testid="quests-npc-map"]'
  if (!check('the NPC panel offers Show on map', await appears(page, button, 10_000))) return
  check("…for the giver's own pin", (await page.getAttribute(button, 'data-pin')) === 'npc')
  await page.click(button)
  const back = await settle(() => page.textContent('[data-testid="maps-back"]').catch(() => null), (t) => t !== null, { timeoutMs: 20_000 })
  check('Show on map opens the Maps tab with a Back to Quests', /^back to quests$/i.test(back ?? ''), String(back))
  // The ring needs the zone's map: a machine with no map pack for it shows the no-map panel instead.
  // Either one is the answer, so the wait is for whichever draws; it used to wait for the map alone
  // and ran out its 20 s on every run, with no packs staged (audit 2026-12-14, row 4).
  if ((await mapOrPanel(page)) === 'map') {
    const ring = await settle(() => countOf(page, '[data-testid="maps-pane-marker"]'), (n) => n === 1, { timeoutMs: 20_000 })
    check("…with the giver's pin ringed", ring === 1)
  } else note("no map is installed for the giver's zone: the ring was not checked")
  await backToQuest(page, '[data-testid="maps-back"]', 'the Maps tab from the NPC panel')
}

async function stepMobs(page: Page): Promise<void> {
  if (!(await openGiverPanel(page))) return
  // "View <name> on wiki" under the doors (owner, 2026-12-05); which page is unit-tested (tests/questsWikiPage.test.mts).
  const wiki = await page.evaluate(() => {
    const a = document.querySelector('[data-testid="quests-panel"] [data-testid="quests-npc-wiki"]')
    return a === null ? null : { text: a.textContent, href: a.getAttribute('href'), target: a.getAttribute('target') }
  })
  check('the NPC panel links the NPC\'s wiki page as "View <name> on wiki"', wiki?.text === 'View Kalatrina Plossen on wiki' && wiki.href === 'https://eqlwiki.com/Kalatrina_Plossen' && wiki.target === '_blank', JSON.stringify(wiki))
  const opened = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[data-testid="quests-panel"] button')].find((x) => x.textContent === 'Open in Mobs') as HTMLElement | undefined
    b?.click()
    return b !== undefined
  })
  if (!check('the NPC panel offers Open in Mobs', opened)) return
  await backToQuest(page, '[data-testid="mobs-back"]', 'the Mobs tab')
}

/** The Mobs tab on one mob's page (from its list: a page left open is closed first). */
async function openMob(page: Page, mob: string): Promise<boolean> {
  await page.click('[data-testid="nav-mobs"]')
  if (!(await appears(page, '[data-testid="mobs-search"]', 5_000))) {
    if ((await page.$('[data-testid="mobs-back"]')) !== null) await page.click('[data-testid="mobs-back"]')
    if (!(await appears(page, '[data-testid="mobs-search"]'))) return false
  }
  await page.fill('[data-testid="mobs-search"]', mob)
  if (!(await appears(page, '[data-testid="mobs-result-row"]'))) return false
  await page.click('[data-testid="mobs-result-row"]')
  return appears(page, 'text=Quests that name it', 20_000)
}

async function stepMobQuestChip(page: Page): Promise<void> {
  if (!check(`the Mobs tab opens ${NAMED_MOB}`, await openMob(page, NAMED_MOB))) return
  const chip = `[data-testid="mob-quest-open"]`
  if (!check(`${NAMED_MOB}'s page draws its quest as a Quests tab door`, await appears(page, chip, 15_000))) return
  await page.click(chip)
  const landed = await appears(page, '[data-testid="quests-page"]', 15_000)
  check("the mob page's quest opens the Quests tab on that quest", landed && (await page.$('[data-testid="quests-missing"]')) === null)
  const back = (await page.textContent('[data-testid="quests-origin-back"]').catch(() => null)) ?? ''
  check('the Quests tab offers Back to Mobs', /Mobs/.test(back), back)
  await page.click('[data-testid="quests-origin-back"]')
  check('Back returns to the mob page', await appears(page, '[data-testid="mob-drop-row"]', 15_000))
}

/** A faction in the NPC panel (Aegis of Life Quest's giver, Capt Linarius, lists two) opens Factions; Back returns (audit A8). */
async function stepNpcFaction(page: Page): Promise<void> {
  const quest = 'Aegis of Life Quest'
  await page.click('[data-testid="nav-quests"]')
  if (!check('the Aegis of Life quest page opens', await openQuest(page, quest))) return
  await page.evaluate(() => {
    const dd = [...document.querySelectorAll('[data-testid="quests-start"] dt')].find((d) => d.textContent === 'Giver')?.nextElementSibling
    ;(dd?.querySelector('[role="button"]') as HTMLElement | null)?.click()
  })
  const link = '[data-testid="quests-panel"] [data-testid="quests-npc-factions"] [data-testid="faction-link"] [role="button"]'
  if (!check("the NPC panel's factions are links", await appears(page, link, 10_000))) return
  await page.click(link)
  check('it opens the Factions tab', await appears(page, 'input[data-testid="factions-search"]', 20_000))
  if (!check('the Factions tab shows a Back', await appears(page, '[data-testid="factions-back"]', 15_000))) return
  await page.click('[data-testid="factions-back"]')
  check('Back returns to the same quest page', await appears(page, `[data-testid="quests-page"][data-page="${quest}"]`, 15_000))
}

async function stepItemCard(page: Page): Promise<void> {
  if (!check(`the Mobs tab opens ${MOB}`, await openMob(page, MOB))) return
  const name = '[data-testid="mob-drop-row"] [role="button"]'
  await hoverAt(page, name, 0.3, 0.5)
  const link = '[data-testid="item-card"] [data-testid="item-card-quest-link"] [role="button"]'
  if (!check("the drop's item card names a catalog quest as a Quests tab door", await appears(page, link, 15_000))) return
  await clickFirst(page, link)
  check("the item card's quest opens the Quests tab on a quest page", await appears(page, '[data-testid="quests-page"]', 15_000))
}

const FACTIONS_SEARCH = 'input[data-testid="factions-search"]'
const searchValue = (page: Page): Promise<string | null> =>
  page.evaluate((sel) => (document.querySelector(sel) as HTMLInputElement | null)?.value ?? null, FACTIONS_SEARCH)

/** Opens Factions rows one by one until one's quests name an item reward; that row's test id, or null. */
async function openRowWithReward(page: Page): Promise<string | null> {
  const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="factions-row-"]')].map((r) => r.getAttribute('data-testid') ?? '').slice(0, 8))
  for (const id of ids) {
    await page.click(`[data-testid="${id}"]`)
    if (!(await appears(page, `[data-testid="${id}"][data-open="true"]`, 5_000))) continue
    // the quest list is under All or Quests (the switch opens on Best ways since 2026-12-07)
    if ((await page.$('[data-testid="factions-work"]')) === null) await clickFirst(page, '[data-testid="factions-raise-all"]')
    const found = await settle(() => countOf(page, '[data-testid="factions-work"] [data-testid="factions-item-name"]'), (n) => n > 0, { timeoutMs: 8_000 })
    if (found > 0) return id
    await page.click(`[data-testid="${id}"]`)
  }
  return null
}

/** Factions as the owner left it: the same search, the same faction open. */
async function factionsAsLeft(page: Page, query: string, rowId: string, what: string): Promise<void> {
  const back = await settle(() => searchValue(page), (v) => v !== null, { timeoutMs: 20_000 })
  check(`${what}: the Factions search is back`, back === query, `${String(back)} (left "${query}")`)
  check(`${what}: the faction the owner had open is open again`, await appears(page, `[data-testid="${rowId}"][data-open="true"]`, 10_000))
}

/** The owner's walk (2026-12-05): "i went from a quest to a faction to an item reward and when i pressed back to the factions, my query filter was gone". */
async function stepOwnerWalk(page: Page, app: ElectronApplication): Promise<void> {
  await page.click('[data-testid="nav-quests"]')
  if (!check('the quest page opens for the walk', await openQuest(page, QUEST))) return
  if ((await page.getAttribute('[data-testid="quests-factions"]', 'data-open')) !== 'true') await page.click('[data-testid="quests-factions-toggle"]')
  await page.click('[data-testid="quests-receipt"] [data-testid="faction-link"] [role="button"]')
  const linked = await settle(() => searchValue(page), (v) => v !== null && v !== '', { timeoutMs: 20_000 })
  if (!check('walk: the faction link opens Factions', linked !== null && linked !== '')) return
  // the owner's own query: narrowed by hand, so what comes back is not the link's
  const query = linked.slice(0, Math.max(4, linked.length - 2))
  await page.fill(FACTIONS_SEARCH, query)
  const rowId = await openRowWithReward(page)
  if (rowId === null) {
    note(`walk: no faction matching "${query}" names an item reward in this data; the item leg was not driven`)
    return
  }
  const item = (await page.textContent(`[data-testid="factions-work"] [data-testid="factions-item-name"]`)) ?? ''
  await page.click('[data-testid="factions-work"] [data-testid="factions-item-name"]')
  if (!check('walk: an item reward opens its Loot page', await appears(page, '[data-testid="loot-detail"]', 20_000), item)) return
  await page.click('[data-testid="loot-back"]')
  await factionsAsLeft(page, query, rowId, 'Back from the item')
  check('walk: Factions still offers Back to Quests', /quests/i.test((await page.textContent('[data-testid="factions-back"]').catch(() => null)) ?? ''))
  check("walk: the mouse's Forward is accepted", await pressMouseButton(app, 'forward'))
  const title = await settle(() => page.textContent('[data-testid="loot-detail-title"]').catch(() => null), (t) => t !== null, { timeoutMs: 20_000 })
  check('walk: Forward returns to the item page the Back left', title !== null && item.replace(/\*+$/, '').trim().length > 0 && title.includes(item.replace(/\*+$/, '').trim()), `${String(title)} / ${item}`)
  await pressMouseButton(app, 'back')
  await factionsAsLeft(page, query, rowId, "the mouse's Back after Forward")
  await page.click('[data-testid="factions-back"]')
  check('walk: Back from Factions returns to the same quest page', await appears(page, QUEST_PAGE, 15_000))
  await stepKeysAndKeptFilters(page, query)
}

/** Alt+Right / Alt+Left walk the same history (owner: "ALT+LEFT and ALT+RIGHT sure"); the left menu keeps the
 *  search, and the shared Clear filters button resets it ("as long as they have a clear or reset button"). */
async function stepKeysAndKeptFilters(page: Page, query: string): Promise<void> {
  await page.keyboard.press('Alt+ArrowRight')
  const ahead = await settle(() => searchValue(page), (v) => v !== null, { timeoutMs: 15_000 })
  check('Alt+Right goes Forward to Factions as it was left', ahead === query, String(ahead))
  await page.keyboard.press('Alt+ArrowLeft')
  check('Alt+Left goes Back to the quest page', await appears(page, QUEST_PAGE, 15_000))
  await page.click('[data-testid="nav-mobs"]')
  await page.click('[data-testid="nav-factions"]')
  const kept = await settle(() => searchValue(page), (v) => v !== null, { timeoutMs: 15_000 })
  check('the left menu opens Factions with the search it was left with', kept === query, String(kept))
  if (!check('…and offers Clear filters', await appears(page, '[data-testid="factions-clear-filters"]', 10_000))) return
  await page.click('[data-testid="factions-clear-filters"]')
  const cleared = await settle(() => searchValue(page), (v) => v === '', { timeoutMs: 10_000 })
  check('Clear filters empties the search', cleared === '', String(cleared))
  check('…and goes away once nothing is set', (await settle(() => countOf(page, '[data-testid="factions-clear-filters"]'), (n) => n === 0, { timeoutMs: 10_000 })) === 0)
}

/** A mob page's search and page come back after a trip to Loot and Back (the same mechanism, another tab). */
async function stepMobsRoundTrip(page: Page): Promise<void> {
  if (!check(`round trip: the Mobs tab opens ${MOB}`, await openMob(page, MOB))) return
  await page.click('[data-testid="mob-drop-row"] [role="button"]')
  const opened = await settle(
    () =>
      page.evaluate(() => {
        const b = [...document.querySelectorAll('.MuiDialog-root button')].find((x) => x.textContent === 'Open in Loot') as HTMLElement | undefined
        b?.click()
        return b !== undefined
      }),
    (v) => v,
    { timeoutMs: 10_000 }
  )
  if (!check("round trip: a drop's item card offers Open in Loot", opened)) return
  if (!check('round trip: it opens the Loot page', await appears(page, '[data-testid="loot-detail"]', 20_000))) return
  await page.click('[data-testid="loot-back"]')
  check('round trip: Back returns to the mob page', await appears(page, '[data-testid="mob-drop-row"]', 15_000))
  await page.click('[data-testid="mobs-back"]')
  const q = await settle(() => page.evaluate(() => (document.querySelector('[data-testid="mobs-search"]') as HTMLInputElement | null)?.value ?? null), (v) => v !== null, { timeoutMs: 10_000 })
  check("round trip: the mob page's own Back finds the Mobs search as it was typed", q === MOB, String(q))
}

/** The committed faction dump, staged as this character's (quests.e2e.mts does the same). */
function stageFactionDump(log: FixtureLog): void {
  const at = join(log.installDir, 'Primitive_freeport-WAR-Factions.txt')
  copyFileSync(join(import.meta.dirname, '..', 'fixtures', 'Drywrought_oggok-WAR-Factions.txt'), at)
  const now = new Date()
  utimesSync(at, now, now)
}

async function main(): Promise<void> {
  buildIfStale()
  // The map packs junctioned in from the real install (as world-map and table-fit do), so Show on
  // map draws the giver's zone and the ring check runs; a machine with none takes the note branch.
  const log = stageFixture('e2e-copy.log', { maps: true })
  stageFactionDump(log)
  const userData = makeUserData()
  try {
    const run = await launchOnFixture(log, { userData })
    try {
      const page = await mainWindow(run.app)
      const errors: string[] = []
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      page.on('pageerror', (e) => errors.push(String(e)))
      await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60_000 })
      await page.click('[data-testid="nav-quests"]', { timeout: 30_000 })
      await page.waitForSelector('[data-testid="quests-browse"]', { timeout: 60_000 })
      if (!check('a quest page opens', await openQuest(page, QUEST))) throw new Error('no quest page - nothing below can be asserted')
      await stepFaction(page)
      await stepMap(page)
      await stepNpcMap(page)
      await stepMobs(page)
      await stepMobQuestChip(page)
      await stepItemCard(page)
      await stepNpcFaction(page)
      await stepOwnerWalk(page, run.app)
      await stepMobsRoundTrip(page)
      check('no renderer console errors on the way', errors.length === 0, errors.slice(0, 3).join(' | '))
      if (failures.length) await dumpArtifacts(page, 'quests-crosslinks-FAIL')
    } finally {
      await run.close()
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
