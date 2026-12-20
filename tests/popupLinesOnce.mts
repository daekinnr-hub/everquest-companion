// popupLinesOnce: one real OCR read per picture for a test file. A popup read is two tesseract.js
// passes over a picture upscaled to about 3 MP (2.5 to 3.2 s each, 2026-12-14), and pasteRoute and
// questPopup ask for the same pictures up to four times. The read is the app's own
// (`readPopupLines`); each call gets its own copy, so no test sees what another did to it, and a read
// that failed is not kept, so the next call reads again as before.

import { join } from 'node:path'
import { readPopupLines } from '../src/main/shot/popupLines.ts'
import { readPng } from './shotPng.mts'

export type PopupLines = Awaited<ReturnType<typeof readPopupLines>>

export function popupLinesOnce(dir: string): (file: string) => Promise<PopupLines> {
  const reads = new Map<string, Promise<PopupLines>>()
  return async (file) => {
    let read = reads.get(file)
    if (read === undefined) {
      read = readPopupLines(readPng(join(dir, file)))
      reads.set(file, read)
      read.catch(() => reads.delete(file))
    }
    return structuredClone(await read)
  }
}
