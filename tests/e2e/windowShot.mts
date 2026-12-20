/** A picture of the hidden window into `EQ_E2E_SHOTS`, when that folder is set (capturePage: WORKFLOW.md, "Screenshots of the hidden app"). */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'

export async function shootWindow(app: ElectronApplication, page: Page, name: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '') return
  try {
    await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' })
    const win = await app.browserWindow(page)
    const b64 = await win.evaluate(async (w) => {
      const b = w.getContentBounds()
      const rect = { x: 0, y: 0, width: b.width, height: b.height }
      w.webContents.invalidate()
      await w.webContents.capturePage(rect, { stayHidden: true })
      await new Promise((r) => setTimeout(r, 300))
      w.webContents.invalidate()
      return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
  } catch (err) {
    console.log(`shot ${name}: ${String(err)}`)
  }
}
