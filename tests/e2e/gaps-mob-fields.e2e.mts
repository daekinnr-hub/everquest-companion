/**
 * Headless Electron spec for AN NPC'S PAGE FIELDS STATED BY HAND (owner, 2026-12-06: "let me add things like class and
 * race etc that we can't get from con/tag/loc/kill").
 *
 * WIRING ONLY. What each field writes into the page (`[[Human]]`, `GM [[Cleric]]`, the template's padding, Still
 * needed) is pinned in tests/gapEdits.test.mts. This proves what only the real app can: a mob the log conned is a
 * Mobs row; its Edit form offers race and class from the wiki's lists; what was typed shows in the details as the
 * player's own and SURVIVES A RELAUNCH (the edits store is localStorage under the app's userData).
 *
 * The Copy button is not clicked: it writes the machine's real clipboard, which the owner may be using while the
 * suite runs. The text it copies is applyEditText's, and that is the unit test's.
 *
 * Run: `npm run test:e2e -- gaps-mob-fields` (or node --import tsx this file).
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, reportRun, settle, waitHydrated } from './appHarness.mjs'
import { makeUserData, mainWindow, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

/** An invented mob, so no wiki page exists for it: conned twice, the way the owner met Verogone Wayfinder. */
const MOB = 'a testing wayfarer'
const LINES = ['You have entered Toxxulia Forest.', `${MOB} regards you as an ally -- You could probably win this fight. (Lvl: 12)`, `${MOB} regards you as an ally -- You could probably win this fight. (Lvl: 12)`] as const

const HAND = '[data-testid="gaps-hand-fields"]'
const textOf = (p: Page, sel: string): Promise<string> => p.$eval(sel, (el) => el.textContent ?? '').catch(() => '')

async function openMob(page: Page): Promise<boolean> {
  await page.click('[data-testid="nav-gaps"]', { timeout: 15_000 })
  await page.click('[data-testid="gaps-domain"] button[value="mob"]', { timeout: 15_000 })
  await page.fill('[data-testid="gaps-search"]', MOB)
  const rows = await settle(() => countOf(page, '[data-testid="gaps-row"]'), (n) => n === 1, { timeoutMs: 60_000 })
  if (!check('the conned mob with no wiki page is one Mobs row', rows === 1, `${String(rows)} rows`)) return false
  await page.click('[data-testid="gaps-row"]')
  return true
}

/** Pick from a field's list: type the start, take the list's option. */
async function pick(page: Page, field: string, typed: string, option: string): Promise<boolean> {
  await page.fill(`[data-testid="gaps-edit-field-${field}"]`, typed)
  const opt = page.locator('li[role="option"]', { hasText: option }).first()
  const shown = await settle(() => opt.count(), (n) => n > 0, { timeoutMs: 10_000 })
  if (shown === 0) return false
  await opt.click()
  return true
}

async function stepEdit(page: Page): Promise<void> {
  await page.click('[data-testid="gaps-details-pane"] [data-testid="gaps-edit"]')
  await page.waitForSelector('[data-testid="gaps-edit-dialog"]', { timeout: 10_000 })
  check('Race offers the wiki spellings', await pick(page, 'race', 'Dark E', 'Dark Elf'))
  check('Class offers the classes and NPC roles', await pick(page, 'class', 'Shadow', 'Shadow Knight'))
  await page.fill('[data-testid="gaps-edit-field-agro_radius"]', '55')
  await page.click('[data-testid="gaps-edit-save"]')
  const line = await settle(() => textOf(page, HAND), (t) => t.includes('Dark Elf'), { timeoutMs: 10_000 })
  check('the details list what was typed, as the player’s own', line.includes('Entered by you: Race Dark Elf · Class Shadow Knight · Aggro radius 55'), line)
}

async function main(): Promise<void> {
  buildIfStale()
  const log = stageFixture('e2e-toast.log')
  const userData = makeUserData()
  try {
    const first = await launchOnFixture(log, { userData })
    const page = await mainWindow(first.app)
    try {
      await waitHydrated(page)
      check('the append driver wrote the cons', log.append(...LINES) === LINES.length)
      if (await openMob(page)) await stepEdit(page)
      if (failures.length > 0) await dumpArtifacts(page, 'gaps-mob-fields-first')
    } finally {
      await first.close()
    }
    const second = await launchOnFixture(log, { userData })
    const again = await mainWindow(second.app)
    try {
      await waitHydrated(again)
      if (await openMob(again)) {
        const line = await settle(() => textOf(again, HAND), (t) => t.includes('Dark Elf'), { timeoutMs: 30_000 })
        check('after a relaunch the hand fields are kept', line.includes('Race Dark Elf · Class Shadow Knight · Aggro radius 55'), line)
      }
      if (failures.length > 0) await dumpArtifacts(again, 'gaps-mob-fields-second')
    } finally {
      await second.close()
    }
  } catch (err) {
    check('the spec ran to completion', false, String(err))
  } finally {
    await log.dispose()
    await removeUserData(userData)
  }
  reportRun()
}

void main()
