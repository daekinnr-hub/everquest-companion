/**
 * WHAT THE ITEM PAGE SAYS OF A DROPPER'S PLACE AND OF A WEAPON'S DAMAGE BONUS (owner, 2026-12-16), in a hidden window.
 * The rules are unit-tested (tests/mobPlace.test.mts, tests/meleeModel.test.mts); what only the window proves, over lines
 * this spec writes to the log itself:
 *
 *   1. "Who drops it", on the wiki's mobs: a mob only the wiki places reads `Open world ?`, its hover says it is a guess; one you looted in the
 *      open world, or other players did by the shipped list, keeps the plain chip; and the mob you looted this item from
 *      says where you did;
 *   2. the item window of a weapon whose page states no damage bonus shows the calculated one in italics, at the level
 *      the log states, its hover "Calculated, missing from the wiki".
 *
 * Run: `npm run test:e2e -- loot-place`. EQ_E2E_SHOTS=<dir> keeps a picture.
 */
import { appendFileSync } from 'node:fs'
import type { ElectronApplication, Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, stamp } from './logFixture.mjs'
import { shootWindow } from './windowShot.mjs'

const id = (s: string): string => `[data-testid="${s}"]`
/** Dropped by mobs of many zones, the bandit of Western Karana first; its page states no damage bonus. */
const SWORD = 'Bronze Long Sword'
const LINES = [
  'You have gained a level! Welcome to level 55!',
  'You have entered Western Karana.',
  '--You have looted a Bone Chips from a bandit corpse.--',
  `--You have looted a ${SWORD} from an unlisted stranger corpse.--`
]

interface Chip {
  source: string
  text: string
  guess: boolean
  title: string
}

const chips = (page: Page): Promise<Chip[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="item-dropper"]')].flatMap((row) =>
      [...row.querySelectorAll('[data-testid="place-chip"]')].map((c) => ({
        source: row.textContent ?? '',
        text: c.textContent ?? '',
        guess: c.getAttribute('data-guess') === 'true',
        title: c.getAttribute('title') ?? ''
      }))
    )
  )

async function steps(app: ElectronApplication, page: Page): Promise<void> {
  await page.waitForSelector(id('nav-loot'), { timeout: 60_000 })
  await page.click(id('nav-loot'))
  await page.locator(id('loot-item-name'), { hasText: SWORD }).first().click({ timeout: 30_000 })
  await page.waitForSelector(id('item-dropper'), { timeout: 20_000 })
  await page.click(id('item-droppers-all'))

  const all = await settle(() => chips(page), (c) => c.some((x) => x.title.includes(': you looted it')), { timeoutMs: 20_000 })
  const proven = all.filter((c) => c.source.startsWith('a bandit'))
  check('the mob you looted in the open world keeps the plain chip', proven.length === 1 && proven[0].text === 'Open world' && !proven[0].guess, JSON.stringify(proven))
  // The shipped sightings (shared/sightingsSeed.ts) prove a mob other players looted there; their chips are checked in seed-places.
  const others = all.filter((c) => c.title.includes('other players looted it'))
  check('a mob other players looted is no guess', others.length > 0 && others.every((c) => !c.guess), JSON.stringify(others.slice(0, 2)))
  const mine = all.filter((c) => c.source.startsWith('an unlisted stranger'))
  check('the mob this item came from says where it dropped', mine.length === 1 && mine[0].text === 'Open world' && !mine[0].guess, JSON.stringify(mine))
  const guessed = all.filter((c) => !c.source.startsWith('a bandit') && !others.includes(c) && !mine.includes(c))
  check('a mob only the wiki places reads "Open world ?"', guessed.length > 0 && guessed.every((c) => c.text === 'Open world ?' && c.guess), JSON.stringify(guessed.slice(0, 2)))
  check('its hover says it is a guess and why', guessed[0]?.title.includes('a guess') && guessed[0].title.includes('nothing marks it as a raid mob'), guessed[0]?.title)

  const bonus = await settle(
    () =>
      page.evaluate((sel) => {
        const el = document.querySelector(sel)
        const value = el?.lastElementChild
        return { text: el?.textContent ?? '', title: el?.getAttribute('title') ?? '', style: value ? getComputedStyle(value).fontStyle : '' }
      }, `${id('loot-detail')} ${id('item-calculated')}`),
    (b) => b.text !== '',
    { timeoutMs: 15_000 }
  )
  // 0.8 x 55 x 32/40 x 0.55 = 19.36.
  check('the item window shows the calculated damage bonus, in italics', bonus.text === 'Dmg Bonus19' && bonus.style === 'italic', JSON.stringify(bonus))
  check('its hover says it is calculated', bonus.title.startsWith('Calculated, missing from the wiki'), bonus.title)
  await shootWindow(app, page, 'loot-place')
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, log, close } = await launchOnFixture('e2e-deep-link.log')
  try {
    const page = await mainWindow(app)
    appendFileSync(log.logPath, `${LINES.map((l) => `${stamp(new Date())} ${l}`).join('\n')}\n`)
    await steps(app, page)
    if (failures.length) await dumpArtifacts(page, 'loot-place-FAIL')
  } finally {
    await close()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error -', err)
  process.exitCode = 1
})
