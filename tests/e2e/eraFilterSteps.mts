/**
 * THE ONE ERA CONTROL, DRIVEN (`components/EraFilterChip.tsx`): every tab's chip is the same component,
 * so every spec opens, ticks and reads it here.
 */
import type { Page } from 'playwright-core'
import { countOf, settle } from './appHarness.mjs'

export const eraChip = (tab: string): string => `[data-testid="${tab}-era"]`
const menuOf = (tab: string): string => `[data-testid="${tab}-era-menu"]`
export const eraRow = (tab: string, row: string): string => `[data-testid="${tab}-era-${row}"]`

/** Open the chip's menu; false when it never shows. */
export async function openEraMenu(page: Page, tab: string): Promise<boolean> {
  if ((await countOf(page, menuOf(tab))) === 0) await page.click(eraChip(tab), { timeout: 15_000 })
  return settle(() => countOf(page, eraRow(tab, 'classic')), (n) => n === 1, { timeoutMs: 8_000 }).then((n) => n === 1)
}

export async function closeEraMenu(page: Page, tab: string): Promise<void> {
  if ((await countOf(page, menuOf(tab))) > 0) await page.keyboard.press('Escape')
  await settle(() => countOf(page, menuOf(tab)), (n) => n === 0, { timeoutMs: 8_000 })
}

/** Put one row of the menu (a release's id, or `later`) into a state and close the menu. */
export async function setEraRow(page: Page, tab: string, row: string, on: boolean): Promise<void> {
  await openEraMenu(page, tab)
  const ticked = async (): Promise<boolean> => (await page.getAttribute(eraRow(tab, row), 'data-checked')) === 'true'
  if ((await ticked()) !== on) await page.click(eraRow(tab, row), { timeout: 15_000 })
  await settle(ticked, (t) => t === on, { timeoutMs: 8_000 })
  await closeEraMenu(page, tab)
}

/** "Also show what is not out yet": `on` while the tab lists it, read off the closed chip. */
export async function eraLater(page: Page, tab: string): Promise<string> {
  if ((await countOf(page, eraChip(tab))) === 0) return 'absent'
  return (await page.getAttribute(eraChip(tab), 'data-later')) === 'true' ? 'on' : 'off'
}
