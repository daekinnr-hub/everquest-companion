// loot/currencyReads.ts — WHAT THE SCREEN READS OF THE CURRENCY WINDOW SAID, per item key: the stored shape and the
// one edit. Pure (tests/currencyWindow.test.mts); useCurrencyReads.ts is the localStorage plumbing.
//
// Owner, 2026-12-06: "if their currencies tab is open we take an inventory of it as best we can, only updating what we
// see". So a read MERGES: each row it saw replaces that row (with the read's instant), every row it did not see keeps
// its older read. Nothing here ever deletes a row.

import type { ScreenCount } from '../../../../shared/currencyWindow'

export type CurrencyReads = Record<string, ScreenCount>

const KEY_PREFIX = 'eq.loot.currencyReads'

/** The per-character localStorage key (`<name>_<server>`); no character is one shared bucket. */
export function currencyReadsStorageKey(character: string | null): string {
  return `${KEY_PREFIX}.${character ?? 'unknown'}`
}

/** One stored row, or null when it is not a whole count with a finite instant. */
function screenCountOf(v: unknown): ScreenCount | null {
  const r = v as Partial<ScreenCount> | null
  const count = r?.count
  const at = r?.at
  const ok = typeof count === 'number' && Number.isInteger(count) && count >= 0 && typeof at === 'number' && Number.isFinite(at)
  return ok ? { count, at } : null
}

/** A stored string back to reads; anything malformed is dropped row by row. */
export function parseCurrencyReads(raw: string | null): CurrencyReads {
  if (raw == null) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: CurrencyReads = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const r = screenCountOf(v)
      if (r !== null) out[k] = r
    }
    return out
  } catch {
    return {}
  }
}

/** One read's rows (item key → count) over the stored ones, only the rows it saw, an older read never over a newer. */
export function mergeCurrencyRead(prev: CurrencyReads, seen: Readonly<Record<string, number>>, at: number): CurrencyReads {
  const next: CurrencyReads = { ...prev }
  for (const [k, count] of Object.entries(seen)) {
    const old = prev[k]
    if (old === undefined || old.at <= at) next[k] = { count, at }
  }
  return next
}

/** Reads taken before the character was known, put over that character's stored reads (row by row, the newer read
 *  wins), so a capture on a cold start is not left in the no-character bucket (review of 0.1.66). */
export function joinCurrencyReads(stored: CurrencyReads, early: CurrencyReads): CurrencyReads {
  let out = stored
  for (const [k, r] of Object.entries(early)) out = mergeCurrencyRead(out, { [k]: r.count }, r.at)
  return out
}

/** What the Currencies section's paste line says about the last picture (loot/useCurrencyPaste.ts). */
export type PasteState = { kind: 'idle' } | { kind: 'busy' } | { kind: 'done'; rows: number } | { kind: 'none' } | { kind: 'failed'; text: string }

export const NOT_A_CURRENCY_WINDOW = "Couldn't read a Currencies window in that image"

/** The section's one line about the last picture (owner, 2026-12-06: "image received, processing"). */
export function pasteStateText(s: PasteState): string {
  if (s.kind === 'busy') return 'Image received, processing…'
  if (s.kind === 'done') return `Currencies updated: ${String(s.rows)} ${s.rows === 1 ? 'row' : 'rows'}`
  if (s.kind === 'none') return 'No picture on the clipboard. Snip your Currencies window first.'
  if (s.kind === 'failed') return s.text
  return ''
}
