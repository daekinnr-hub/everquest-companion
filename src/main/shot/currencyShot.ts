// currencyShot.ts — a picture of the game's Storage > Currencies window -> each row's name and quantity (owner,
// 2026-12-06: "if their currencies tab is open we take an inventory of it as best we can, only updating what we see").
//
// HOW (measured on the owner's six window pictures, tests/fixtures/shots/currency-window-*.png): OCR (ocr.ts) finds
// the rows, each `<icon> <Name> EverQuest <Quantity>`, and their names, but slips on the small digits (`Meda Wind
// Runes ... 1` for 11 at 2x on the whole window). The game's own font (fontReader.ts) reads every quantity exactly,
// but only on a crop of the Expansion and Quantity columns: on the whole picture the icons and the art leave it no
// scale on three of the six. So the font reads that crop, and a row's quantity is the exact digit cell on its line,
// right of its `EverQuest`. A row the font did not read exactly is left out (its older read stands); only when the
// font finds no scale at all (another skin or UI scale) does OCR's number stand, marked `exact: false`.
//
// ELECTRON-FREE: the caller hands in the pixels and the font reader.

import { matchCurrencyName, type CurrencyShotReply, type CurrencyShotRow } from '../../shared/currencyWindow'
import { editDistance } from '../../shared/itemVocab'
import { EXACT_FIT } from './fontMerge'
import type { FontRead } from './fontReader'
import { readLines, type OcrLine, type OcrWord } from './ocr'
import { clipBox, cropRgba, type Box, type Rgba } from './pixels'

export type CurrencyShot = Pick<CurrencyShotReply, 'rows' | 'ms'>

/** The Expansion column's word, OCR's slips allowed. */
const isExpansionWord = (t: string): boolean => editDistance(t.toLowerCase().replace(/[^a-z]/g, ''), 'everquest') <= 2

/** Columns right of `EverQuest` the crop takes: the Quantity column and the scrollbar, measured 190-210 px at 1x. */
const RIGHT_PX = 240

interface Row {
  name: string
  ocrCount: number | undefined
  /** the `EverQuest` word's box */
  ev: Box
  line: Box
}

/** One OCR line as a currency row, or null when it has no `EverQuest` word with a name before it. */
function rowOf(l: OcrLine): Row | null {
  const words: OcrWord[] = l.words ?? []
  const at = words.findIndex((w) => isExpansionWord(w.text))
  if (at <= 0) return null
  const name = words
    .slice(0, at)
    .map((w) => w.text)
    .join(' ')
  const after = words.slice(at + 1).find((w) => /^\d+$/.test(w.text))
  return { name, ocrCount: after === undefined ? undefined : Number(after.text), ev: words[at].box, line: l.box }
}

/** A font fit OCR must agree with: the last row sits on the window's bottom frame, whose shading lifts the font's fit
 *  to about 0.06 ("Tokens of Reclamation ... 0" in currency-window-6.png, owner 2026-12-06). */
const AGREED_FIT = 0.15

/** The digits on `row`'s line in the crop, right of its `EverQuest`: the font's exact read, else a looser font read
 *  that OCR's own number agrees with (two readers, one answer); undefined when neither holds. */
function exactCount(row: Row, read: FontRead, crop: Box): number | undefined {
  const mid = row.ev.y + row.ev.h / 2 - crop.y
  const right = row.ev.x + row.ev.w - crop.x
  const onLine = (fit: number) => read.cells.filter((c) => c.fit <= fit && /^\d+$/.test(c.text) && c.box.x >= right && Math.abs(c.box.y + c.box.h / 2 - mid) <= Math.max(4, row.ev.h / 2))
  const exact = onLine(EXACT_FIT)
  if (exact.length === 1) return Number(exact[0].text)
  const loose = onLine(AGREED_FIT)
  return loose.length === 1 && row.ocrCount !== undefined && Number(loose[0].text) === row.ocrCount ? row.ocrCount : undefined
}

/** Enough rows to call it the window: two, or one whose name is a window row (a crop of a single row). */
const isWindow = (rows: readonly Row[]): boolean => rows.length >= 2 || (rows.length === 1 && matchCurrencyName(rows[0].name) !== undefined)

/** The rows of a currency window picture; none when it is not one (no `Name EverQuest` line, or a single one that names
 *  no window row). */
export async function readCurrencyShot(img: Rgba, font: ((img: Rgba) => Promise<FontRead | null>) | undefined): Promise<CurrencyShot> {
  const t0 = performance.now()
  const ms = (): number => Math.round(performance.now() - t0)
  const rows = (await readLines(img)).flatMap((l) => rowOf(l) ?? [])
  if (!isWindow(rows)) return { rows: [], ms: ms() }
  const x0 = Math.min(...rows.map((r) => r.ev.x)) - 4
  const y0 = Math.min(...rows.map((r) => r.line.y)) - 4
  const y1 = Math.max(...rows.map((r) => r.line.y + r.line.h)) + 4
  const crop = clipBox({ x: Math.floor(x0), y: Math.floor(y0), w: RIGHT_PX, h: Math.ceil(y1 - y0) }, img.w, img.h)
  const read = crop === null || font === undefined ? null : await font(cropRgba(img, crop)).catch(() => null)
  const fontFits = read !== null && read.scale > 0
  const out: CurrencyShotRow[] = []
  for (const r of rows) {
    const exact = fontFits && crop !== null ? exactCount(r, read, crop) : undefined
    if (exact !== undefined) out.push({ name: r.name, count: exact, exact: true })
    else if (!fontFits && r.ocrCount !== undefined) out.push({ name: r.name, count: r.ocrCount, exact: false })
  }
  return { rows: out, ms: ms() }
}
