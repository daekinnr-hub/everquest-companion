// ipc/bazaarWatch.ts — the Auction House tab's channels: the watchlist (shared/bazaarWatch.ts), what its
// filters read of an item (itemTradeFacts.ts), and saving its ledger as a CSV (shared/auctionLedger.ts
// builds the text; this only asks where and writes it).

import { app, dialog, ipcMain } from 'electron'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { IPC } from '../../shared/ipc'
import { logError } from '../errorLog'
import { itemTradeFacts } from '../itemTradeFacts'
import { getBazaarWatch, setBazaarWatch } from '../storeBazaarWatch'
import { getMainWindow } from '../windows'

async function saveCsv(text: unknown, name: unknown): Promise<string | null> {
  if (typeof text !== 'string') return null
  const base = typeof name === 'string' && /^[\w .-]{1,80}\.csv$/.test(name) ? name : 'auction-house.csv'
  const opts = {
    title: 'Export the Auction House ledger',
    defaultPath: join(app.getPath('documents'), base),
    filters: [{ name: 'CSV (opens in Excel)', extensions: ['csv'] }]
  }
  const win = getMainWindow()
  const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (res.canceled || !res.filePath) return null
  try {
    writeFileSync(res.filePath, text, 'utf8')
    return res.filePath
  } catch (err) {
    logError('main:bazaarSaveCsv', err)
    return null
  }
}

export function registerBazaarWatchIpc(): void {
  ipcMain.handle(IPC.bazaarWatchGet, () => getBazaarWatch())
  ipcMain.handle(IPC.bazaarWatchSet, (_e, value: unknown) => setBazaarWatch(value))
  ipcMain.handle(IPC.bazaarSaveCsv, (_e, text: unknown, name: unknown) => saveCsv(text, name))
  ipcMain.handle(IPC.bazaarItemFacts, (_e, names: unknown) => itemTradeFacts(names))
}
