// parcelsShot.ts — a picture of the game's Merchant > Parcels window -> each parcel's row (owner, 2026-12-18: "also if
// someone shows the auction window it will help us with items sold when offline"). The rows are parsed in
// shared/parcelsWindow.ts; this reads the text.
//
// HOW (measured on the owner's picture of 2026-12-18, 916x773, UI at 1.5x): OCR alone reads every row's money, time and
// note, but slips in the words (`spelt` for `Spell:`, `Forlom` for `Forlorn`, `FistofKaran`). The game's own font
// (fontReader.ts) fits that window at 1.5x and reads every name and note exactly, so its cells replace OCR's words
// (fontMerge.ts, as the item window's read does). Where the font finds no scale, OCR's words stand, cleaned of the
// `spelt` slip; a name OCR spaced wrong still matches the ledger, which compares letters only. A name the column cut
// (`Spell: Greater Vocar`) stays cut: four spells start so, and the log's purchase line has the whole name anyway.
//
// ELECTRON-FREE: the caller hands in the pixels and the readers.

import { parcelRowsOf, type ParcelsShotReply } from '../../shared/parcelsWindow'
import { mergeFont } from './fontMerge'
import type { FontRead } from './fontReader'
import { readLines } from './ocr'
import type { Rgba } from './pixels'

export type ParcelsShot = Pick<ParcelsShotReply, 'rows' | 'ms'>

export interface ParcelsReaders {
  font?: (img: Rgba) => Promise<FontRead | null>
  /** The catalog's words, for the font reader's `I` or `l` (fontWords.ts). */
  words?: () => ReadonlyMap<string, number>
}

/** The rows of a Parcels window picture; none when it is not one (no column header or parcel count line). */
export async function readParcelsShot(img: Rgba, readers: ParcelsReaders): Promise<ParcelsShot> {
  const t0 = performance.now()
  const ms = (): number => Math.round(performance.now() - t0)
  const ocr = await readLines(img)
  if (parcelRowsOf(ocr.map((l) => l.text)).length === 0) return { rows: [], ms: ms() }
  const read = readers.font === undefined ? null : await readers.font(img).catch(() => null)
  const lines = read !== null && read.scale > 0 ? mergeFont(ocr, read, readers.words?.() ?? new Map<string, number>()) : ocr
  return { rows: parcelRowsOf(lines.map((l) => l.text)), ms: ms() }
}
