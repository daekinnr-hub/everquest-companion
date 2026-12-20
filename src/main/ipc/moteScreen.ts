// IPC: the mote calculator's "Read screen" (Malkil, relayed by the owner, 2026-12-16; shared/moteScreen.ts). One press,
// in the Motes section or on its overlay, takes one picture of the EverQuest window with the screenshot-to-wiki capture
// (shotCapture.ts), reads it on this machine and answers the window that asked: every item window's name, +N and
// progress. An open Currencies window's rows go where every read of it goes, the Currencies section's own counts.
// Nothing is filed on a Wiki Gaps row, kept as a picture or sent anywhere.

import { ipcMain } from 'electron'
import { isPotentialItem } from '../../shared/currencyLedger'
import { currencyReadCounts } from '../../shared/currencyWindow'
import { IPC } from '../../shared/ipc'
import { moteScreenItems, type MoteScreenReply } from '../../shared/moteScreen'
import type { ShotReaders } from '../shot/readItemShot'
import { readGameOnce } from './shotCapture'
import { READERS } from './shotIpc'

/** The text readers alone: the calculator wants no icon, and the icon index is the slow part of a first read. */
const TEXT_READERS: ShotReaders = { index: () => Promise.resolve(null), cell: () => null, textures: () => [], known: READERS.known, font: READERS.font, words: READERS.words }

async function readScreen(): Promise<MoteScreenReply> {
  const read = await readGameOnce(TEXT_READERS)
  if ('error' in read) return { items: [], error: read.error }
  const items = moteScreenItems(read.windows.map((w) => w.reply))
  if (read.currency === undefined) return { items }
  return { items, currencyRows: Object.keys(currencyReadCounts(read.currency.rows, (n) => n)).filter(isPotentialItem).length }
}

export function registerMoteScreenIpc(): void {
  ipcMain.handle(IPC.moteReadScreen, readScreen)
}
