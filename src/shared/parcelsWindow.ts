// shared/parcelsWindow.ts — THE GAME'S MERCHANT > PARCELS WINDOW, read from a picture (owner, 2026-12-18: "also if
// someone shows the auction window it will help us with items sold when offline"). Pure; main reads the picture
// (main/shot/parcelsShot.ts), the Auction House ledger takes the rows (shared/auctionParcels.ts).
//
// THE WINDOW (the owner's picture, 2026-12-18): tabs `Purchase/Sell | Auction House | Recover | Parcels [21]`, a line
// `Total Parcel Count: 21`, then the columns `Item Name | Qty | From | Sent | Note`, one parcel a row:
//   `Money (1662p) | 166 | Auction Ho | Thu Dec 17 12:08:16 2026 | Sold Spell: Forlorn Deeds x1`
//   `Spell: Sha's Ferocit | 3 | Auction Ho | Thu Dec 17 19:08:28 2026 | Purchased`
// The columns cut what does not fit: Qty keeps the first digits of a money amount (`166` of 1662), the name loses its
// end (`Spell: Greater Vocar`), From reads `Auction Ho`. So a money parcel's amount is the name's `(Np)`, never Qty,
// and a sale's item and count are the Note's `Sold <item> xN`. A parcel waits there until it is retrieved: what the
// window shows has not been picked up yet.

import { parseEqTimestamp } from './spellKey'

/** One row's cells as the window draws them (a transcription, or the reader's split of a line). */
export interface ParcelCells {
  name: string
  qty: string
  from: string
  sent: string
  note: string
}

/** What a parcel is: a sale's money, an item bought, or anything else (a take-down, another player's parcel). */
export type ParcelKind = 'sold' | 'bought' | 'other'

export interface ParcelRow {
  kind: ParcelKind
  /** The Item Name cell, cut or not, OCR's icon junk off. */
  name: string
  /** The Qty cell; null when it read no digits. A money parcel's is cut: its amount is `plat`. */
  qty: number | null
  from: string
  /** The Sent cell as the log writes its own times: `2026-12-17`, `12:08:16`, and the local epoch of them. */
  day: string
  at: string
  ts: number
  note: string
  /** A money parcel: platinum, from the name's `Money (Np)`. */
  plat?: number
  /** A sale's item from the Note (` +N` and all), or a purchase's from the name, cut as the column cut it. */
  item?: string
  /** A sale's `xN`, a purchase's Qty. */
  count?: number
}

export interface ParcelsShotReply {
  rows: ParcelRow[]
  ms: number
  error?: string
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
/** `Dec 17 12:08:16 2026`, the weekday before it optional (OCR glues it to From: `HoThu`). */
const SENT_RE = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})\s+(\d{4})/
const WEEKDAY_END = /\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/

const pad2 = (n: number | string): string => String(n).padStart(2, '0')

/** The Sent cell as a day, a time and a local epoch; null when it holds no date. */
export function sentOf(cell: string): Pick<ParcelRow, 'day' | 'at' | 'ts'> | null {
  const m = SENT_RE.exec(cell)
  if (m === null) return null
  const [, mon, d, hh, mm, ss, year] = m
  const day = `${year}-${pad2(MONTHS.indexOf(mon as (typeof MONTHS)[number]) + 1)}-${pad2(d)}`
  const at = `${pad2(hh)}:${mm}:${ss}`
  // The game writes the player's own clock, as the log does (spellKey.ts): the same zone, so the two compare.
  const ts = parseEqTimestamp(`Xxx ${mon} ${pad2(d)} ${at} ${year}`)
  return ts === 0 ? null : { day, at, ts }
}

/** OCR's readings of the leading `Spell:` (`spelt`, `Spel:`), and the icon's junk before a name (`#`, `®`). */
export function cleanName(cell: string): string {
  const s = cell.replace(/^[^A-Za-z0-9(]+/, '').trim()
  return s.replace(/^spe(?:lt|l[:;.]|ll[:;.])\s*/i, 'Spell: ')
}

/** The Qty cell's number: OCR reads a 1 as `I`, `l` or `|`, and the column's edge as `'`. */
export function qtyOf(cell: string): number | null {
  const digits = cell.replace(/[Il|]/g, '1').replace(/[^0-9]/g, '')
  return digits === '' ? null : Number(digits)
}

/** `Money (1662p)` → 1662; `Money (1,662p)` too. */
export function moneyOf(name: string): number | undefined {
  const m = /\((\d[\d,]*)\s*p\)/i.exec(name)
  return m === null ? undefined : Number(m[1].replace(/,/g, ''))
}

/** `Sold Spell: Forlorn Deeds x1` → the item and the count; a Note with no `xN` sold one. */
export function soldOf(note: string): { item: string; count: number } | null {
  const m = /^Sold\s+(.+?)(?:\s+x\s*(\d+))?$/i.exec(note.trim())
  if (m === null || m[1].trim() === '') return null
  return { item: m[1].trim(), count: m[2] === undefined ? 1 : Number(m[2]) }
}

/** One row from its cells; null without a date in Sent (a header, a cut-off last row). */
export function parcelRowOf(c: ParcelCells): ParcelRow | null {
  const sent = sentOf(c.sent)
  if (sent === null) return null
  const name = cleanName(c.name)
  const note = c.note.trim()
  const qty = qtyOf(c.qty)
  const base = { name, qty, from: c.from.trim(), ...sent, note }
  const plat = moneyOf(name)
  const sold = soldOf(note)
  if (plat !== undefined && sold !== null) return { ...base, kind: 'sold', plat, item: sold.item, count: sold.count }
  if (plat === undefined && /^Purchased\b/i.test(note) && name !== '') return { ...base, kind: 'bought', item: name, count: qty ?? 1 }
  return { ...base, kind: 'other', ...(plat === undefined ? {} : { plat }) }
}

/** A line's trailing junk: the scrollbar's arrows read as one letter or mark (`x1 t`, `Purchased :`). */
const tailJunk = (s: string): string => s.replace(/(?:\s+[^\s0-9])+$/, '').trim()

/**
 * One read line split into its cells: Sent is the date, Note what follows it, and before it the name, Qty and From.
 * Qty is the last token there that is a number (`166`, OCR's `I66` and `'50`); From follows it, the name precedes it.
 * Null when the line holds no date.
 */
export function parcelCellsOf(line: string): ParcelCells | null {
  const m = SENT_RE.exec(line)
  if (m === null) return null
  const before = line.slice(0, m.index).trim().replace(WEEKDAY_END, '').trim()
  const note = tailJunk(line.slice(m.index + m[0].length))
  const tokens = before.split(/\s+/).filter((t) => t !== '')
  let q = -1
  for (let i = tokens.length - 1; i > 0; i--) {
    if (/^[^A-Za-z0-9]?[0-9Il|]*[0-9][0-9Il|]*$/.test(tokens[i])) {
      q = i
      break
    }
  }
  if (q < 0) return { name: tokens.join(' '), qty: '', from: '', sent: m[0], note }
  return { name: tokens.slice(0, q).join(' '), qty: tokens[q], from: tokens.slice(q + 1).join(' '), sent: m[0], note }
}

/** Whether a line is the column header: `Item Name Qty From Sent Note`. */
export function isParcelsHeader(line: string): boolean {
  const w = line.toLowerCase()
  return /\bqty\b/.test(w) && /\bfrom\b/.test(w) && /\bsent\b/.test(w) && /\bnote\b/.test(w)
}

/** Whether a picture's text lines are the Parcels window: its header, or its `Total Parcel Count` line. */
export function looksLikeParcelsWindow(lines: readonly string[]): boolean {
  return lines.some((l) => isParcelsHeader(l) || /total\s+parcel\s+count/i.test(l))
}

/** The rows of a read window's lines; none when no header or count line says it is the window. */
export function parcelRowsOf(lines: readonly string[]): ParcelRow[] {
  if (!looksLikeParcelsWindow(lines)) return []
  return lines.flatMap((l) => {
    const cells = parcelCellsOf(l)
    const row = cells === null ? null : parcelRowOf(cells)
    return row === null ? [] : [row]
  })
}

/** Letters and digits only, lower case: how a cut or OCR-spaced name is compared. */
export const squashName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** What tells one parcel from another across reads of the same window: kind, time, money or count, and name. */
export function parcelKey(r: Pick<ParcelRow, 'kind' | 'day' | 'at' | 'plat' | 'qty' | 'item' | 'name'>): string {
  return `${r.kind}|${r.day} ${r.at}|${String(r.plat ?? r.qty ?? '')}|${squashName(r.item ?? r.name).slice(0, 10)}`
}
