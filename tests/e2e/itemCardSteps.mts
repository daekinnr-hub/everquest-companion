// itemCardSteps.mts - the shared item card on the Quests tab, for the specs that read it (item-card-sellers, seed-places):
// open a quest, hover one of its items, wait for the card; and its picture when `EQ_E2E_SHOTS` names a folder.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { settle } from './appHarness.mjs'
import { openQuest } from './questsSteps.mjs'
import { hoverAt, settleStable } from './settle.mjs'

export const CARD = '.MuiTooltip-popper [data-testid="item-card"]'
export const textOf = (page: Page, sel: string): Promise<string> => page.evaluate((s) => document.querySelector<HTMLElement>(s)?.innerText ?? '', sel)

/** The open card's pixels, only when `EQ_E2E_SHOTS` names a folder (WORKFLOW.md, "Screenshots of the hidden app"). */
export async function shootCard(app: ElectronApplication, page: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '') return
  const r = await page.evaluate((s) => {
    const b = document.querySelector(s)?.closest('.MuiTooltip-tooltip')?.getBoundingClientRect()
    return b === undefined ? null : { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }
  }, CARD)
  if (r === null) return
  const png = await app.evaluate(async ({ BrowserWindow }, rect) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html')) ?? BrowserWindow.getAllWindows()[0]
    if (w === undefined) return ''
    await w.webContents.capturePage(rect, { stayHidden: true })
    w.webContents.invalidate()
    return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
  }, r)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${name}.png`), Buffer.from(png, 'base64'))
  console.log(`shot ${name}: ${String(r.width)} x ${String(r.height)}`)
}

/** Opens a quest that uses the item, hovers the item's name and waits for the card's lookup to land. */
export async function cardOf(page: Page, quest: string, item: string): Promise<string> {
  await page.mouse.move(0, 0)
  if (!(await openQuest(page, quest))) return ''
  if ((await page.$('[data-testid="quest-mode-list"]')) !== null) await page.click('[data-testid="quest-mode-list"]')
  const name = `[data-testid="quests-page"] [data-testid="quest-item-name"][data-item="${item}"]`
  await page.waitForSelector(name, { timeout: 15_000 })
  await page.$eval(name, (e) => e.scrollIntoView({ block: 'start' }))
  if (!(await hoverAt(page, name, 0.3, 0.5))) return ''
  await settle(() => textOf(page, CARD), (t) => t.includes('Used in'), { timeoutMs: 10_000 })
  return settleStable(() => textOf(page, CARD), { timeoutMs: 6_000, stable: 4, pollMs: 120 })
}
