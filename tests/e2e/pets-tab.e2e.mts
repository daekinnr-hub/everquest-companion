/**
 * Headless Electron spec for RESEARCH > PETS, the Pet Den (fork #18, owner 2026-12-04).
 *
 * The values are pinned without a window in tests/petPlan.test.mts (pet scoring, the class rule,
 * the plan, procs, the search) and engine `pet_gear.rs` (the `/pet inventory check` block). This
 * spec proves only the WIRING a real app adds:
 *   - the nav row opens the tab (a lazy chunk);
 *   - a `/pet inventory check` block appended to the log reaches "Pets Gear" (the command as a chip,
 *     the stamp in the hover), and the loadout line names the loadout with /who as a chip;
 *   - the `/outputfile inventory` dump reaches the storage table, and the search narrows it;
 *   - the plan card draws, and the pet picker reaches it;
 *   - the check survives a reload;
 *   - the gear index reaches the pet wishlist;
 *   - an out-link opens its tab (Pet buffs to Buffs) and the nav brings the Pet Den back;
 *   - the Pet facts section draws, and its level slider changes the pet spell;
 *   - the Exaltations section draws what the PET wears first (owner, 2026-12-06: it showed Best
 *     gear's picks), their sockets (the dump's socket rows reach it), Best gear's picks apart when
 *     there are any, the proc, to-go-get and worn cards (no "Tests to run": owner, 2026-12-05), and
 *     its link opens Best gear (and Best gear's proc swap link opens it, when shown);
 *   - a claimed pet (`/pet leader`) is named under Your pets, and the nav row carries "(beta)";
 *   - "Read my pet's sockets" (owner, 2026-12-05): a rewritten inventory export with the pet's items
 *     in one bag reaches the readout, Read the bag records their sockets (Exaltations and Best gear's
 *     proc line stop saying unknown), a note by hand is marked "noted by you", both survive a reload;
 *     an export with every pet item alone in one bag is read by itself (owner, 2026-12-06);
 *   - the game's "Your pet's will is not sufficient to command its weapon." reaches the weapon's proc
 *     line as a definite "the game says so" (engine `pet_gear.rs`, owner 2026-12-06).
 *
 * Run: `npm run test:e2e -- pets-tab`. Set `EQ_E2E_SHOTS=<folder>` for pictures.
 */
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, stageFixture, type FixtureLog } from './logFixture.mjs'

const NAV = '[data-testid="nav-pets"]'
const VIEW = '[data-testid="pets-view"]'
const WORN_ROW = '[data-testid="pets-worn-row"]'
const STORAGE_ROW = '[data-testid="pets-storage-row"]'
const PLAN_ROW = '[data-testid="pets-plan-row"]'
const SEARCH = '[data-testid="pets-search"]'

let APP: ElectronApplication | null = null

/** A picture of the hidden window (capturePage, as collections-tab.e2e.mts takes them). */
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
      return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
  } catch (err) {
    console.log(`shot ${name}: ${String(err)}`)
  }
}

const appears = (p: Page, sel: string, ms = 30_000): Promise<boolean> =>
  p.waitForSelector(sel, { timeout: ms }).then(
    () => true,
    () => false
  )

async function openTab(p: Page): Promise<boolean> {
  if (!check('the app lands on the nav', await appears(p, NAV, 60_000))) return false
  await p.click(NAV, { timeout: 30_000 })
  return check('Research > Pets opens the Pet Den', await appears(p, VIEW))
}

async function stepCheckReachesWearing(p: Page, log: FixtureLog): Promise<void> {
  check('before a check the tab says how to get one', await appears(p, '[data-testid="pets-no-check"]', 15_000))
  const at = new Date()
  log.appendAt(new Date(at.getTime() - 2_000), "Zenektik says, 'My leader is Primitive.'")
  log.appendAt(at, 'Your pet has the following items equipped:', 'Primary: Fangol +10', 'Chest: Red Dragonscale Armor +6', 'Shoulders: Sode of Empowerment +6')
  log.appendAt(new Date(at.getTime() + 2_000), 'You say, \'done\'')
  const rows = await settle(() => countOf(p, WORN_ROW), (n) => n === 3, { timeoutMs: 30_000 })
  check('the /pet inventory check block reaches Pets Gear', rows === 3, `rows ${String(rows)}`)
  const head = await p.$eval('[data-testid="pets-checked"]', (el) => (el as HTMLElement).innerText).catch(() => '')
  check('Pets Gear says how to update, the command as a chip', head.includes('/pet inventory check') && (await countOf(p, '[data-testid="pets-checked"] [data-testid="game-command"]')) === 1, head)
  check('a fresh check wears no stale chip', (await countOf(p, '[data-testid="pets-check-stale"]')) === 0)
  await p.hover('[data-testid="pets-gear-head"]')
  const tip = await settle(() => p.$eval('[role="tooltip"]', (el) => (el as HTMLElement).innerText).catch(() => ''), (t) => t.startsWith('Last checked '), { timeoutMs: 5_000 })
  check("Pets Gear's hover says when it was checked", tip.startsWith('Last checked '), tip)
  const loadout = await p.$eval('[data-testid="pets-classes"]', (el) => (el as HTMLElement).innerText).catch(() => '')
  check('the loadout line: Your loadout, To update type /who (a chip)', loadout.includes('Your loadout:') && loadout.includes('To update type') && (await countOf(p, '[data-testid="pets-classes"] [data-testid="game-command"]')) === 1, loadout)
  const slots = await p.$eval('[data-testid="pets-slots"]', (el) => (el as HTMLElement).innerText).catch(() => '')
  check('the slot line no longer says "any item in any slot"', !slots.includes('any item'), slots)
  await p.mouse.move(0, 0)
  await shoot(p, 'pets-gear-your-pets')
  const named = await settle(() => p.$eval('[data-testid="pets-names"]', (el) => (el as HTMLElement).innerText).catch(() => ''), (t) => t.includes('Zenektik'), { timeoutMs: 15_000 })
  check('the claimed pet is named under Your pets', named.includes('Zenektik'), named)
  check('the nav row carries the beta mark', (await countOf(p, '[data-testid="nav-pets-beta"]')) === 1)
  log.appendAt(new Date(at.getTime() + 4_000), "Your pet's will is not sufficient to command its weapon.")
  const refused = await settle(() => p.$eval(`${WORN_ROW}:has-text("Fangol +10") [data-testid="pets-proc-high"]`, (el) => (el as HTMLElement).innerText).catch(() => ''), (t) => t.includes('the game says so'), { timeoutMs: 15_000 })
  check("the game's refusal reaches the weapon's proc line, definite", refused.includes('Your pet cannot fire it: the game says so.'), refused)
  await shoot(p, 'pets-proc-refused')
  // A new check starts over: what the game said was of the gear before it.
  log.appendAt(new Date(at.getTime() + 6_000), 'Your pet has the following items equipped:', 'Primary: Fangol +10', 'Chest: Red Dragonscale Armor +6', 'Shoulders: Sode of Empowerment +6')
  log.appendAt(new Date(at.getTime() + 8_000), "You say, 'again'")
  const after = await settle(() => p.$eval(`${WORN_ROW}:has-text("Fangol +10")`, (el) => (el as HTMLElement).innerText).catch(() => 'the game says so'), (t) => !t.includes('the game says so'), { timeoutMs: 15_000 })
  check('a new check clears it', !after.includes('the game says so'), after)
}

async function stepDumpReachesStorage(p: Page): Promise<void> {
  const n = await settle(() => countOf(p, STORAGE_ROW), (c) => c > 0, { timeoutMs: 30_000 })
  check('the inventory dump reaches the storage table', n > 0, `rows ${String(n)}`)
  await p.fill(SEARCH, 'zzzz-no-such-item')
  check('the search narrows the table', (await settle(() => countOf(p, STORAGE_ROW), (c) => c === 0, { timeoutMs: 8_000 })) === 0)
  await p.fill(SEARCH, '')
  check('clearing the search brings the rows back', (await settle(() => countOf(p, STORAGE_ROW), (c) => c === n, { timeoutMs: 8_000 })) === n)
}

async function stepPlanAndPicker(p: Page): Promise<void> {
  await p.click('[data-testid="pets-type-magWater"]')
  const listed = await settle(() => p.$eval('[data-testid="pets-list"]', (el) => (el as HTMLElement).innerText).catch(() => ''), (t) => t.includes('Magician water'), { timeoutMs: 8_000 })
  check('a picked pet type is listed under Your pets', listed.includes('Magician water'), listed)
  // Picks, or the plain word that the pet's gear is already the best (never a worse set).
  const planOrBest = async (): Promise<number> => (await countOf(p, PLAN_ROW)) + (await countOf(p, '[data-testid="pets-plan-best"]'))
  const plan = await settle(planOrBest, (c) => c > 0, { timeoutMs: 15_000 })
  check('the plan card lists picks or says the gear is the best', plan > 0, `rows ${String(plan)}`)
  const change = await p.$eval('[data-testid="pets-score-change"]', (el) => (el as HTMLElement).innerText).catch(() => '')
  check('the change is never negative', !change.startsWith('-'), change)
  await p.click('[data-testid="pets-mode-tank"]')
  check('Tank mode still draws the plan', (await settle(planOrBest, (c) => c > 0, { timeoutMs: 8_000 })) > 0)
}

async function stepSurvivesReload(p: Page): Promise<void> {
  await p.reload()
  if (!(await openTab(p))) return
  const rows = await settle(() => countOf(p, WORN_ROW), (n) => n === 3, { timeoutMs: 30_000 })
  check('the check survives a reload', rows === 3, `rows ${String(rows)}`)
}

async function stepWishAndLinks(p: Page): Promise<void> {
  const wish = await settle(() => countOf(p, '[data-testid="pets-wish-row"]'), (c) => c > 0, { timeoutMs: 30_000 })
  check('the gear index reaches the pet wishlist', wish > 0, `rows ${String(wish)}`)
  await p.click('[data-testid="pets-out-links"] >> text=Pet buffs')
  check('Pet buffs opens the Buffs tab', await appears(p, '[data-testid="buffs-allow-mode"]', 15_000))
  await p.click(NAV)
  check('the nav brings the Pet Den back', await appears(p, VIEW, 15_000))
  await p.click('[data-testid="pets-section-facts"]')
  check('the Pet facts section draws the pet table', await appears(p, '[data-testid="pets-facts"]', 10_000))
  const shamanSpell = (): Promise<string> =>
    p.$$eval('[data-testid="pets-facts-row"]', (rows) => rows.map((r) => (r as HTMLElement).innerText).find((t) => t.startsWith('Shaman spirit')) ?? '').catch(() => '')
  await p.focus('[data-testid="pets-facts-level"] input')
  await p.keyboard.press('End')
  const high = await settle(shamanSpell, (t) => t.includes('Frenzied Spirit'), { timeoutMs: 8_000 })
  await p.keyboard.press('Home')
  const low = await settle(shamanSpell, (t) => t.includes('Companion Spirit'), { timeoutMs: 8_000 })
  check('the level slider moves the table to another pet spell', high.includes('Frenzied Spirit') && low.includes('Companion Spirit'), `${high} / ${low}`)
  await p.keyboard.press('End')
  // the rules show as a closed plain-sentence fold, never the old evidence table (owner 2026-12-06: developer notes)
  const fold = await p.$eval('[data-testid="pets-how-it-works"]', (d) => ({ open: (d as HTMLDetailsElement).open, text: (d as HTMLElement).innerText })).catch(() => null)
  check('the rules are a closed "How this tab works" fold, no evidence table', fold !== null && !fold.open && fold.text.includes('How this tab works') && (await p.$('[data-testid="pets-rules"]')) === null, JSON.stringify(fold))
  await shoot(p, 'pets-facts')
  await p.click('[data-testid="pets-section-gear"]')
  check('Gear comes back', await appears(p, '[data-testid="pets-your"]', 10_000))
}

async function stepExaltations(p: Page): Promise<void> {
  await p.click('[data-testid="pets-section-exalt"]')
  const rows = await settle(() => countOf(p, '[data-testid="pets-exalt-sockets"] [data-testid="pets-exalt-row"]'), (c) => c > 0, { timeoutMs: 15_000 })
  check("the Exaltations section lists the pet's own items with their sockets", rows > 0, `rows ${String(rows)}`)
  check('no view switch hides them behind the recommendations', (await countOf(p, '[data-testid="pets-exalt-view-best"]')) === 0)
  check('the proc card draws', await appears(p, '[data-testid="pets-exalt-procs"]', 5_000))
  check('the worn card draws (the worn effects looked up)', await appears(p, '[data-testid="pets-exalt-worn"]', 5_000))
  check('the Proc Exaltations to go get card draws (the gear index reaches it)', await appears(p, '[data-testid="pets-exalt-wish"]', 5_000))
  check("no 'Tests to run' on the player's screen", (await countOf(p, '[data-testid="pets-exalt-tests"]')) === 0)
  const wornCap = await p.$eval('[data-testid="pets-exalt-worn"]', (el) => (el as HTMLElement).innerText).catch(() => '')
  check('the worn card sends nobody to a tests list', !/tests to run/i.test(wornCap), wornCap.slice(0, 160))
  await p.$eval('[data-testid="pets-exalt-worn"]', (el) => el.scrollIntoView({ block: 'end' })).catch(() => undefined)
  await shoot(p, 'pets-exaltations-bottom')
  // The check of stepCheckReachesWearing is on the pet: its items' sockets are unknown.
  const unknown = await settle(() => p.$$eval('[data-testid="pets-exalt-sockets"] [data-testid="pets-exalt-row"]', (els) => els.map((e) => (e as HTMLElement).innerText).join(' ')).catch(() => ''), (t) => t.includes('unknown'), { timeoutMs: 8_000 })
  check("the pet's items come first, their sockets unknown", unknown.includes('On your pet') && unknown.includes('unknown'), unknown.slice(0, 120))
  const recs = await p.$$eval('[data-testid="pets-exalt-recommended-sockets"] [data-testid="pets-exalt-row"]', (els) => els.map((e) => (e as HTMLElement).innerText).join(' ')).catch(() => '')
  check("Best gear's picks, when shown, are apart and none is on the pet", !recs.includes('On your pet'), recs.slice(0, 120))
  await p.$eval('[data-testid="pets-exaltations"]', (el) => el.scrollIntoView({ block: 'start' })).catch(() => undefined)
  await shoot(p, 'pets-exaltations-on-pet')
  // The pet's Fangol +10 is a weapon, so the proc card carries its link to Best gear.
  await p.click('[data-testid="pets-exalt-procs"] >> text=Best gear lists the swap too')
  check("the proc card's link opens Best gear", await appears(p, '[data-testid="pets-best"]', 5_000))
  // Best gear's proc swap list shows only when a picked weapon's proc is above the pet; its link goes back.
  if ((await countOf(p, '[data-testid="pets-open-exalt"]')) > 0) {
    await p.click('[data-testid="pets-open-exalt"] >> text=Exaltations')
    check("Best gear's proc swap link opens Exaltations", await appears(p, '[data-testid="pets-exaltations"]', 5_000))
    await p.click('[data-testid="pets-section-gear"]')
  }
}

const FIXTURE_DUMP = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'Primitive_freeport-Inventory.txt')

/**
 * Step 2 of "Read my pet's sockets", as the game would write it: the staged export with the pet's
 * Fangol +10 (Razing Sword of Skarlon in Worn, Earthen Blade in Proc) and Sode of Empowerment +6 in
 * the empty General 9, beside a Rusty Short Sword that is not the pet's. Stamped now, as the
 * player typing the command would.
 */
function writeBagDump(installDir: string, alone = false): void {
  // `alone`: the pet's three items and nothing else, the trick beyond doubt, which the app reads by itself.
  const bag = [
    'General 9\tLarge Bag\t17003\t1\t8',
    'General 9-Slot1\tFangol +10\t11621\t1\t10',
    'General 9-Slot1-Slot7\tEmpty\t0\t0\t0',
    'General 9-Slot1-Slot8\tEmpty\t0\t0\t0',
    'General 9-Slot1-Slot9\tRazing Sword of Skarlon (Exaltation)\t11634\t1\t10',
    'General 9-Slot1-Slot10\tEarthen Blade (Exaltation)\t11602\t1\t10',
    'General 9-Slot2\tSode of Empowerment +6\t4930\t1\t10',
    'General 9-Slot2-Slot8\tRefugee Shroud (Exaltation)\t4909\t1\t10',
    alone ? 'General 9-Slot3\tRed Dragonscale Armor +6\t11623\t1\t10' : 'General 9-Slot3\tRusty Short Sword\t5013\t1\t10'
  ].join('\n')
  const text = readFileSync(FIXTURE_DUMP, 'utf8').replace(/^General 9\tEmpty\t0\t0\t0\r?$/m, bag)
  const at = join(installDir, 'Primitive_freeport-Inventory.txt')
  writeFileSync(at, text)
  const now = new Date()
  utimesSync(at, now, now)
}

const FANGOL_ROW = '[data-testid="pets-exalt-row"]:has-text("Fangol +10")'
const cellText = (p: Page, sel: string): Promise<string> => p.$eval(sel, (el) => (el as HTMLElement).innerText).catch(() => '')

async function stepPetSockets(p: Page, log: FixtureLog): Promise<void> {
  await p.click('[data-testid="pets-section-exalt"]')
  const before = await settle(() => cellText(p, '[data-testid="pets-sockets-status"]'), (t) => t.length > 0, { timeoutMs: 10_000 })
  check("before a readout the pet's sockets are unknown", before.includes('unknown'), before)
  await p.click('[data-testid="pets-sockets-read-open"]')
  check('the four steps show', (await countOf(p, '[data-testid="pets-sockets-steps"] li')) === 4)
  writeBagDump(log.installDir)
  const preview = await settle(() => cellText(p, '[data-testid="pets-sockets-preview"]'), (t) => t.includes('Bag 9'), { timeoutMs: 30_000 })
  check("the rewritten export reaches the readout: the bag with the pet's items is found", preview.includes("Bag 9 holds 2 of your pet's 3 items"), preview)
  await p.click('[data-testid="pets-sockets-read-bag"]')
  const status = await settle(() => cellText(p, '[data-testid="pets-sockets-status"]'), (t) => t.startsWith('Sockets read'), { timeoutMs: 8_000 })
  check('Read the bag records the sockets, with the bag and what it did not hold', status.startsWith('Sockets read') && status.includes('Bag 9') && status.includes('Red Dragonscale Armor +6'), status)
  const proc = await settle(() => cellText(p, `${FANGOL_ROW} [data-testid="pets-exalt-socket-Proc"]`), (t) => t.includes('Earthen Blade'), { timeoutMs: 8_000 })
  check("the pet's Fangol +10 reads Earthen Blade in its Proc socket, not unknown", proc.includes('Earthen Blade: Haste') && proc.includes('sockets read') && !proc.includes('unknown'), proc)
  // Until the next export the bag copies are the pet's own: never storage, never a gem to offer it.
  const procCard = await cellText(p, '[data-testid="pets-exalt-procs"]')
  check("the pet's own gems are not offered back to it", procCard.includes('Fangol +10') && !procCard.includes('Bag 9'), procCard.slice(0, 200))
  await p.click(`${FANGOL_ROW} [data-testid="pets-socket-note-Focus"]`)
  await p.fill('[data-testid="pets-socket-note-input"]', 'Test Gem')
  await p.click('[data-testid="pets-socket-note-save"]')
  const focus = await settle(() => cellText(p, `${FANGOL_ROW} [data-testid="pets-exalt-socket-Focus"]`), (t) => t.includes('Test Gem'), { timeoutMs: 8_000 })
  check('a note by hand fills the socket, marked noted by you', focus.includes('Test Gem') && focus.includes('noted by you'), focus)
  await p.reload()
  if (!(await openTab(p))) return
  const kept = await settle(() => cellText(p, `${FANGOL_ROW} [data-testid="pets-exalt-socket-Focus"]`), (t) => t.includes('Test Gem'), { timeoutMs: 30_000 })
  check('the readout and the note survive a reload', kept.includes('noted by you') && (await cellText(p, '[data-testid="pets-sockets-status"]')).startsWith('Sockets read'), kept)
  await p.click('[data-testid="pets-section-gear"]')
  const line = await settle(() => cellText(p, `${WORN_ROW}:has-text("Fangol +10") [data-testid="pets-proc"]`), (t) => t.includes('Earthen Blade'), { timeoutMs: 15_000 })
  check("Wearing now's proc line uses the readout", line.includes('Haste (Earthen Blade)') && line.includes('sockets read'), line)
  // The trick beyond doubt: every pet item alone in one bag. No click: the app reads it by itself.
  writeBagDump(log.installDir, true)
  await p.click('[data-testid="pets-section-exalt"]')
  const auto = await settle(() => cellText(p, '[data-testid="pets-sockets-status"]'), (t) => t.includes('by itself'), { timeoutMs: 30_000 })
  check('an export with every pet item alone in one bag is read by itself', auto.includes('found in your inventory export by itself') && !auto.includes('left unknown'), auto)
  await p.$eval('[data-testid="pets-exaltations"]', (el) => el.scrollIntoView({ block: 'start' })).catch(() => undefined)
  await shoot(p, 'pets-exaltations-read-by-itself')
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-copy.log', { inventory: 'Primitive_freeport-Inventory.txt' })
  try {
    const launched = await launchOnFixture(log, { inventory: 'Primitive_freeport-Inventory.txt' })
    APP = launched.app
    try {
      const page = await mainWindow(launched.app)
      const errors: string[] = []
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      page.on('pageerror', (e) => errors.push(String(e)))
      if (await openTab(page)) {
        await stepCheckReachesWearing(page, log)
        await stepDumpReachesStorage(page)
        await stepPlanAndPicker(page)
        await stepSurvivesReload(page)
        await stepWishAndLinks(page)
        await stepExaltations(page)
        await stepPetSockets(page, log)
      }
      check('no renderer console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
      await dumpArtifacts(page, failures.length ? 'pets-tab-FAIL' : 'pets-tab-pass')
    } finally {
      await launched.close()
    }
  } finally {
    await log.dispose()
  }
  reportRun()
}

void main()
