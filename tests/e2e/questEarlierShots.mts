// The pictures of tests/e2e/quest-earlier.e2e.mts: the hidden window's own pixels, taken in main (WORKFLOW.md,
// "Screenshots of the hidden app": page.screenshot can hang there). Only when EQ_E2E_SHOTS names a folder.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'

export type App = ElectronApplication

/** The window's content size, then a moment for the pane to measure itself. */
export async function resize(app: App, width: number, height: number): Promise<void> {
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows().forEach((w) => w.setContentSize(s.width, s.height)), { width, height })
  await new Promise((r) => setTimeout(r, 400))
}

/** A picture of the whole window, named `<name>.png`, with the steps scrolled to the top unless it is to stay `still`. */
export async function capture(app: App, page: Page, name: string, o: { still?: boolean } = {}): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '') return
  mkdirSync(dir, { recursive: true })
  if (o.still !== true) await page.evaluate(() => document.querySelector('[data-testid="quest-steps-bar"]')?.scrollIntoView({ block: 'start' }))
  await new Promise((r) => setTimeout(r, 500))
  const png = await app.evaluate(async ({ BrowserWindow }, url) => {
    // by its page, never by order: the app has other hidden windows
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL() === url)
    if (w === undefined) return ''
    w.webContents.invalidate()
    await w.webContents.capturePage(undefined, { stayHidden: true })
    await new Promise((r) => setTimeout(r, 250))
    w.webContents.invalidate()
    return (await w.webContents.capturePage(undefined, { stayHidden: true })).toPNG().toString('base64')
  }, page.url())
  writeFileSync(join(dir, `${name}.png`), Buffer.from(png, 'base64'))
}
