// "Grab from bank" (owner 2026-12-16: "i think we need a Grab from bank button to see all the items i need to go snag from
// bank or dragon horde or whatever"), on the Monk Epic Quest page and in the Quest overlay. Steps of
// tests/e2e/quest-earlier.e2e.mts, over its staged export; what is on the list is tests/questsGrab.test.mts. The Copy
// button is drawn, never pressed: it would write over the clipboard of whoever runs this.

import type { Page } from 'playwright-core'
import { overlayWindow } from './appWindow.mjs'
import { check, settle } from './appHarness.mjs'
import { capture, resize, type App } from './questEarlierShots.mjs'

const BUTTON = '[data-testid="quest-grab"]'
const ROW = '[data-testid="quest-grab-row"]'
const SWATCH = 'bank|silk swatch'

const text = (page: Page, sel: string): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel)
/** Every row as its place and key, its words, and whether it is ticked. */
const rows = (page: Page, sel: string): Promise<{ key: string; words: string; done: string }[]> =>
  page.evaluate((s) => [...document.querySelectorAll<HTMLElement>(s)].map((r) => ({ key: r.dataset.key ?? '', words: r.textContent ?? '', done: r.dataset.done ?? '' })), sel)

export async function stepGrab(app: App, page: Page): Promise<void> {
  await resize(app, 1300, 900)
  const label = await settle(() => text(page, BUTTON), (t) => t !== '', { timeoutMs: 15_000 })
  const left = Number(/^Grab from bank \((\d+)\)$/.exec(label)?.[1] ?? '0')
  check('"Grab from bank (N)" in the steps bar, with the earlier quests still folded', left > 0 && (await text(page, '[data-testid="quest-earlier"]')).startsWith('Expand'), label)
  await capture(app, page, 'grab-button-1300')
  await page.click(BUTTON)
  const list = await settle(() => rows(page, ROW), (r) => r.length > 0, { timeoutMs: 10_000 })
  const of = (key: string): string => list.find((r) => r.key === key)?.words ?? ''
  check('N is how many items are on it', list.length === left, list.map((r) => `${r.key}: ${r.words}`).join(' | '))
  check('one swatch of the 92, with its slot', of(SWATCH).startsWith('1 ×Silk Swatch') && of(SWATCH).includes('Bank 4, slot 44'), of(SWATCH))
  check("an earlier quest's pelt, and what is in the Hoard", of('bank|shadow wolf pelt') !== '' && of('hoard|jonthans whistling warsong') !== '')
  check('the book makes its hand-in ready, the swatch does not', of('bank|immortals').endsWith('Ready after this') && !of(SWATCH).includes('Ready'), of('bank|immortals'))
  check('it says which export it is from, and how to refresh it', (await text(page, '[data-testid="quest-grab-export"]')).includes('/outputfile inventory'), await text(page, '[data-testid="quest-grab-export"]'))
  await page.click(`${ROW}[data-key="${SWATCH}"] input`)
  const ticked = await settle(() => rows(page, ROW), (r) => r.some((x) => x.done === 'true'), { timeoutMs: 5_000 })
  check('a tick strikes its row and no other', ticked.filter((r) => r.done === 'true').map((r) => r.key).join() === SWATCH)
  await page.mouse.move(2, 2)
  await capture(app, page, 'grab-list-1300', { still: true })
  await page.click('[data-testid="quest-grab-ready-now"]')
  check('Ready now leaves only what makes a step ready', (await settle(() => rows(page, ROW), (r) => r.length < list.length, { timeoutMs: 5_000 })).every((r) => r.words.endsWith('Ready after this')))
  await page.click('[data-testid="quest-grab-close"]')
  check('and takes one off the button', (await settle(() => text(page, BUTTON), (t) => t.includes(String(left - 1)), { timeoutMs: 5_000 })) === `Grab from bank (${String(left - 1)})`)
  await page.waitForSelector('[data-testid="quest-grab-dialog"]', { state: 'detached', timeout: 10_000 })
  await resize(app, 2300, 1500)
}

/** The same list in the Quest overlay, for the plan, with the same ticks both ways. */
export async function stepGrabOverlay(app: App, page: Page): Promise<void> {
  await page.click('[data-testid="quests-plan-toggle"]')
  await page.evaluate(() => (window as unknown as { eq: { toggleOverlay: (k: string) => Promise<boolean> } }).eq.toggleOverlay('quests'))
  const overlay = await overlayWindow(app, 'quests')
  if (!check('the Quest overlay opens', overlay !== null) || overlay === null) return
  const seg = '[data-testid="quest-overlay-grab"]'
  const label = await settle(() => text(overlay, seg), (t) => t !== '', { timeoutMs: 60_000 })
  check('it has a small Grab switch with the count', /^Grab \(\d+\)$/.test(label), label)
  await overlay.click(seg)
  const oRow = '[data-testid="quest-overlay-grab-row"]'
  const list = await settle(() => rows(overlay, oRow), (r) => r.length > 0, { timeoutMs: 10_000 })
  check('the list stands in place of the steps, the tab\'s tick on it', list.find((r) => r.key === SWATCH)?.done === 'true' && (await text(overlay, '[data-testid="quest-overlay-row"]')) === '', list.map((r) => `${r.key} ${r.done}`).join(' | '))
  await capture(app, overlay, 'grab-overlay', { still: true })
  await overlay.click(`${oRow}[data-key="${SWATCH}"] input`)
  await page.click(BUTTON)
  const back = await settle(() => rows(page, ROW), (r) => r.length > 0 && r.every((x) => x.done === 'false'), { timeoutMs: 10_000 })
  check('a tick cleared in the overlay is cleared in the tab', back.length > 0 && back.every((r) => r.done === 'false'))
  await page.click('[data-testid="quest-grab-close"]')
  await overlay.click(seg)
  check('the switch brings the steps back', (await settle(() => text(overlay, '[data-testid="quest-overlay-row"]'), (t) => t !== '', { timeoutMs: 10_000 })) !== '')
  await page.evaluate(() => (window as unknown as { eq: { toggleOverlay: (k: string) => Promise<boolean> } }).eq.toggleOverlay('quests'))
  await page.waitForSelector('[data-testid="quest-grab-dialog"]', { state: 'detached', timeout: 10_000 })
  await page.click('[data-testid="quests-plan-toggle"]')
}
