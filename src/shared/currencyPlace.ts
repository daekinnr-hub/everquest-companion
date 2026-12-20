// shared/currencyPlace.ts — THE CURRENCIES PLACE OF THE INVENTORY TAB (owner, 2026-12-17: "maybe loot currencies should
// move to inventory and incorporated into that ?"; requirements/inventory.md, loot-currencies.md). Pure
// (tests/currencyPlace.test.mts). The rows and their counts are shared/currencyWindow.ts `currencyRows`, unchanged;
// this file only says how one of them sits in the Inventory tab's list: an item row in the place "Currencies", its
// count's words and hover, the note under its name, what the search box looks through, and what its columns sort by.
//
// NEVER READ (owner, 2026-12-17: "if we have NONE Of the currency information (i.e. we've never seen a screenshot of
// their currencies tab) on those rows say 'take sreenshot of currendcies tab and paste here, or click the picture icon
// on event log' or something"): while no read of the currency window has ever been stored for the character, each row
// only a read can fill (a mote, a fragment, the vouchers, the Tokens of Reclamation) says how to make one instead of a
// bare "Unknown". The Event Log overlay's header has that camera (overlay/shotCaptureAction.ts); its capture reads the
// currency window when it is open (main/shot/captureRead.ts). Once any read exists, a row it did not see keeps today's
// "Unknown" and hover. A token (read from the inventory export) never asks for a picture.

import { currencyHint, currencySourceText, currencyUse, type CurrencyRow } from './currencyWindow'

/** The Inventory tab's place for the currency window's items and the tokens. Its id is its label: the place buttons and
 *  the Where column name a place the export does not have by its id (carryAll.ts `laneLabel`). */
export const CURRENCY_LANE = 'Currencies'

/** What a row only a read can fill says while the app has never seen the window. */
export const NEVER_READ_PROMPT = 'Take a screenshot of your Currencies tab and paste it here, or press the camera on the Event Log overlay while the tab is open'

/** Its count cell, short: the whole prompt is its hover and the line over the table. */
export const NEVER_READ_COUNT = 'Not read'

/** The words beside its name: as much of the prompt as a row has room for. */
export const NEVER_READ_NOTE = 'Paste a screenshot of your Currencies tab'

/** No read of the currency window has ever been stored for this character. */
export const neverRead = (reads: Readonly<Record<string, unknown>>): boolean => Object.keys(reads).length === 0

/** Unknown, and a read of the window is what would fill it (a token's count comes from the export instead). */
const wantsRead = (r: CurrencyRow): boolean => r.count === null && r.group !== 'token'

/** The row asks for a first screenshot. */
export const asksForRead = (r: CurrencyRow, never: boolean): boolean => never && wantsRead(r)

/** One currency row as an Inventory row: the window's own spelling, the item it is, in the Currencies place. The count of
 *  an unknown row is 0 here; its cell and its sort read the row's own (`currencyCount`, `currencySortValue`). */
export function currencyHeld(r: CurrencyRow): { id: string; name: string; item: string; lane: string; count: number; spots: string[]; hosts: string[] } {
  return { id: `${CURRENCY_LANE}|${r.item.toLowerCase()}`, name: r.shown, item: r.item, lane: CURRENCY_LANE, count: r.count ?? 0, spots: [], hosts: [] }
}

/** The count cell: the number, or "Unknown", or the never-read word; the hover says where the count came from, when,
 *  and how to fill it in or correct it. `time` formats an instant for the hover (the renderer's own). */
export function currencyCount(r: CurrencyRow, never: boolean, time: (ms: number) => string): { text: string; hint?: string } {
  if (r.count === null) {
    if (asksForRead(r, never)) return { text: NEVER_READ_COUNT, hint: NEVER_READ_PROMPT }
    const hint = currencyHint(r)
    return hint === undefined ? { text: 'Unknown' } : { text: 'Unknown', hint }
  }
  const from = currencySourceText(r)
  const lines = [from === '' ? '' : r.at === undefined ? from : `${from} · ${time(r.at)}`, currencyHint(r) ?? ''].filter((l) => l !== '')
  return lines.length === 0 ? { text: r.count.toLocaleString('en-US') } : { text: r.count.toLocaleString('en-US'), hint: lines.join('\n') }
}

/** The short line beside the name: the row's own note (the void motes' week, a token's), or the never-read ask. */
export function currencyNote(r: CurrencyRow, never: boolean): string | undefined {
  return r.note ?? (asksForRead(r, never) ? NEVER_READ_NOTE : undefined)
}

/** The "From" column: where the count came from, with when; '' for an unknown row (its count cell says so). */
export function currencyFrom(r: CurrencyRow, time: (ms: number) => string): string {
  const from = currencySourceText(r)
  return from === '' || r.at === undefined ? from : `${from} · ${time(r.at)}`
}

/** The "Total acquired" column: every one the log shows coming in, or a dash where no line tells. */
export function currencyAcquired(r: CurrencyRow): string {
  if (r.acquired === null) return '-'
  return `${r.acquiredAtLeast === true ? 'at least ' : ''}${r.acquired.toLocaleString('en-US')}`
}

/** What the search box looks through beside the name: the window's spelling, the item's, and its use. */
export const currencySearchText = (r: CurrencyRow): string => `${r.shown}\n${r.item}\n${currencyUse(r)}`.toLowerCase()

/** What a currency column sorts by: an unknown count or total sorts with the empty cells, not as 0. */
export function currencySortValue(r: CurrencyRow, col: 'count' | 'acquired' | 'from'): number | string | undefined {
  if (col === 'count') return r.count ?? undefined
  if (col === 'acquired') return r.acquired ?? undefined
  return currencySourceText(r) || undefined
}
