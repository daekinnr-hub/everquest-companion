// shared/currencyWindow.ts — THE CURRENCIES TABLE: one row per item of the game's Storage > Currencies window, plus the
// tokens the inventory export holds, each with a count and where the count came from. Pure
// (tests/currencyWindow.test.mts); the Loot tab's Currencies section draws it (features/loot/CurrenciesView.tsx).
//
// Owner, 2026-12-06: "we add currencies tab to the loot. This tab lists everything that normally shows up in the
// currencies tab, and also, class/race/reincarnation tokens", updated "by the people using the snapshot button ...
// if their currencies tab is open we take an inventory of it as best we can, only updating what we see", and "there
// should be a way i'd hope to calculate void motes based on completing the weekly raids (3 max per week)".
//
// WHERE A COUNT COMES FROM, newest witness first:
//   screen    a read of the currency window (a screen read, piece 2): the game's own number at that instant. For
//             a Wind Rune the ledger's moves since the read are added; for a mote or fragment nothing is (an
//             upgrade spends them without a line, so the read stands until the next one).
//   ledger    Wind Runes with no read: looted less handed in (shared/currencyLedger.ts).
//   export    the tokens and the void mote: the last `/outputfile inventory`.
//   estimate  the void mote: the export plus the ones the log saw given since, at most three.
//   unknown   a mote, fragment or window item no read has seen, a token with no export loaded. Never a log guess.
//
// TOTAL ACQUIRED (owner, 2026-12-06: "Add total looted or acquired if we can calculate from log, if not leave it with a
// dash or the word unknown"): every one the log shows coming in, all time. A rune, mote or fragment: the ledger's `in`
// (loot, stacks counted). The void mote: its `You have been given` lines. Anything else (Tokens of Reclamation, the
// vouchers, the other tokens): null, drawn as a dash, since no line the app reads says how it is earned. The mote
// condenser's return prints nothing, so it is never added.

import { editDistance } from './itemVocab'
import { VOID_MOTES_PER_WEEK } from './planner/voidMotes'

export type CurrencyGroup = 'rune' | 'mote' | 'fragment' | 'other' | 'token'

export interface CurrencyItem {
  /** the item's own name, the log's spelling (`Wind Rune Azia`, `Mote of Major Potential`) */
  item: string
  /** the currency window's spelling (`Azia Wind Runes`, `Motes of Major Potential`); the item name for a token */
  shown: string
  group: CurrencyGroup
}

const RUNES = ['Azia', 'Beza', 'Caza', 'Dena', 'Ena', 'Fana', 'Geza', 'Heda', 'Izah', 'Jaka', 'Kala', 'Lena', 'Meda', 'Neza', 'Ozah'] as const
/** the window's tiers, as it lists them (alphabetical); '' is the tierless `Mote of Potential` */
const TIERS = ['Ascendant', 'Grand', 'Greater', 'Infinite', 'Infinitesimal', 'Lesser', 'Major', 'Minor', '', 'Superior'] as const
const tiered = (one: 'Mote' | 'Fragment', t: string): CurrencyItem => ({
  item: `${one} of ${t === '' ? '' : t + ' '}Potential`,
  shown: `${one}s of ${t === '' ? '' : t + ' '}Potential`,
  group: one === 'Mote' ? 'mote' : 'fragment'
})

/** Everything the owner's currency window lists with "Show currencies that you don't have" on (screenshots 2026-12-06). */
export const CURRENCY_WINDOW: readonly CurrencyItem[] = [
  ...RUNES.map((r): CurrencyItem => ({ item: `Wind Rune ${r}`, shown: `${r} Wind Runes`, group: 'rune' })),
  ...TIERS.map((t) => tiered('Mote', t)),
  ...TIERS.map((t) => tiered('Fragment', t)),
  { item: 'Token of Reclamation', shown: 'Tokens of Reclamation', group: 'other' },
  { item: 'Expedient Delivery Voucher', shown: 'Expedient Delivery Vouchers', group: 'other' }
]

/** The void mote: an inventory item, the weekly raids' reward. */
export const VOID_MOTE = 'Void-Touched Potential'
/** The void mote of the Kunark raids: the same, and the only way from +10 to +11. No line says one was given (owner's log
 *  to 2026-12-16), so its count is the export's alone, and the week is counted in raid tasks, not motes. */
export const VOID_BEYOND = 'Void Fragment of the Beyond'

/** The tokens and the void motes, which sit in the bags or bank, so the export holds them. */
export const EXPORT_TOKENS: readonly CurrencyItem[] = [
  'Token of Reincarnation',
  'Dungeon Crawlers Reincarnation Token',
  'Void-Touched Reincarnation Token',
  'Primary Class Unlock Token',
  'Race Unlock Token',
  'Deity Unlock Token',
  VOID_MOTE,
  VOID_BEYOND
].map((item) => ({ item, shown: item, group: 'token' }))

export type CurrencySource = 'screen' | 'ledger' | 'export' | 'estimate' | 'unknown'

export interface CurrencyRow extends CurrencyItem {
  /** null when unknown */
  count: number | null
  source: CurrencySource
  /** when the witness spoke (the read, the export, the ledger's newest move), epoch ms */
  at?: number
  /** one short line under the name, when it needs one (the void mote's week) */
  note?: string
  /** the hover on the source, when the source needs one (an estimate's sum) */
  hint?: string
  /** every one the log shows coming in, all time; null when no line the app reads tells (see the header) */
  acquired: number | null
  /** more came in than the log says: raid tasks that print no `given` line (Kunark's) */
  acquiredAtLeast?: boolean
}

/** A read of one window row: the game's number at `at`. */
export interface ScreenCount {
  count: number
  at: number
}

/** The ledger's view of one item (shared/currencyLedger.ts `CurrencyLedgerEntry`): a rune's held count and moves for
 *  "since a read"; for every item, what came in (a mote's or fragment's entry carries only that). */
export interface RuneMoves {
  held: number
  /** every one the log saw come in, all time */
  in: number
  /** every loot (+) and hand-in or destroy (−), time order */
  moves: readonly { ts: number; n: number }[]
}

export interface CurrencyInputs {
  /** screen reads by item key */
  screen: Readonly<Record<string, ScreenCount>>
  /** the currency ledger by item key: the runes' counts, and every rune's, mote's and fragment's total in */
  runes: Readonly<Record<string, RuneMoves>>
  /** the export's counts by item key, null when no export is loaded */
  exported: Readonly<Record<string, number>> | null
  /** when the export was written, epoch ms */
  exportAt?: number
  /** each `You have been given: Void-Touched Potential`, epoch ms */
  voidGiven: readonly number[]
  /** each weekly raid task done (shared/weeklyRaids.ts `weeklyRaidsDone`), epoch ms */
  raidsDone: readonly number[]
  /** the current lockout week's start (bosses/lockout.ts `lockoutWindow`), epoch ms */
  weekStart: number
  /** by item key, every arrival the log shows without a corpse (given, placed in your inventory, a parcel, bought
   *  with a currency: `arrivalMoves`), and every currency a buy spent (negative), time order */
  arrivals?: Readonly<Record<string, readonly Move[]>>
}

/** One move of an item's count: +n in, −n out, at `ts` epoch ms. */
export interface Move {
  ts: number
  n: number
}

/** The columns `arrivalMoves` reads: progression's `got*` and `spend*` (engine since 2026-12-06). */
export interface ArrivalColumns {
  gotTs?: readonly number[]
  gotItem?: readonly string[]
  gotCount?: readonly number[]
  spendTs?: readonly number[]
  spendCurrency?: readonly string[]
  spendAmount?: readonly number[]
}

/** By item key, each arrival (+count) and each currency a buy spent (−amount), time order (owner, 2026-12-06: "Are you
 *  sure you looked in archive for these missing currencies in log messages?": `Token of Reclamation has been placed in
 *  your inventory!`, `You receive Bixie Stinger from Klok Lagnoz for the 1 Token of Reclamation.`). */
export function arrivalMoves(c: ArrivalColumns | null | undefined, key: Key): Record<string, Move[]> {
  const out: Record<string, Move[]> = {}
  if (c == null) return out
  const add = (item: string | undefined, ts: number | undefined, n: number): void => {
    if (item === undefined || ts === undefined || n === 0) return
    ;(out[key(item)] ??= []).push({ ts, n })
  }
  ;(c.gotTs ?? []).forEach((ts, i) => add(c.gotItem?.[i], ts, Math.max(1, c.gotCount?.[i] ?? 1)))
  ;(c.spendTs ?? []).forEach((ts, i) => add(c.spendCurrency?.[i], ts, -Math.max(0, c.spendAmount?.[i] ?? 0)))
  for (const moves of Object.values(out)) moves.sort((a, b) => a.ts - b.ts)
  return out
}

type Key = (name: string) => string

const NO_MOVES: readonly Move[] = []
const movesOf = (x: CurrencyInputs, k: string): readonly Move[] => x.arrivals?.[k] ?? NO_MOVES
/** What came in by arrival lines, all time. */
const arrivedIn = (moves: readonly Move[]): number => moves.reduce((s, m) => (m.n > 0 ? s + m.n : s), 0)
/** The net of the moves after `at`. */
const netAfter = (moves: readonly Move[], at: number): number => moves.reduce((s, m) => (m.ts > at ? s + m.n : s), 0)

const sinceRead = (r: RuneMoves, at: number): number => r.moves.reduce((s, m) => (m.ts > at ? s + m.n : s), 0)
const newest = (r: RuneMoves): number | undefined => (r.moves.length === 0 ? undefined : r.moves[r.moves.length - 1].ts)

/** A window item's total in: the ledger's loot for the kinds the log loots (runes, motes, fragments), plus every
 *  arrival line; for the rest, the arrival lines, or null when the log never shows one arrive. */
function windowAcquired(c: CurrencyItem, x: CurrencyInputs, k: string): number | null {
  const arrived = arrivedIn(movesOf(x, k))
  if (c.group !== 'other') return (x.runes[k]?.in ?? 0) + arrived
  return arrived > 0 ? arrived : null
}

function windowRow(c: CurrencyItem, x: CurrencyInputs, key: Key): CurrencyRow {
  const k = key(c.item)
  const read = x.screen[k]
  const rune = c.group === 'rune' ? x.runes[k] : undefined
  const acquired = windowAcquired(c, x, k)
  const moves = movesOf(x, k)
  if (read !== undefined) {
    const later = (rune === undefined ? 0 : sinceRead(rune, read.at)) + netAfter(moves, read.at)
    return { ...c, count: Math.max(0, read.count + later), source: 'screen', at: read.at, acquired }
  }
  if (c.group === 'rune') {
    const at = rune === undefined ? undefined : newest(rune)
    return { ...c, count: Math.max(0, (rune?.held ?? 0) + netAfter(moves, -Infinity)), source: 'ledger', acquired, ...(at === undefined ? {} : { at }) }
  }
  return { ...c, count: null, source: 'unknown', acquired }
}

function tokenRow(c: CurrencyItem, x: CurrencyInputs, key: Key): CurrencyRow {
  if (c.item === VOID_MOTE) return voidMoteRow(c, x, key)
  if (c.item === VOID_BEYOND) return { ...exportRow(c, x, key), ...raidWeek(x) }
  return exportRow(c, x, key)
}

function exportRow(c: CurrencyItem, x: CurrencyInputs, key: Key): CurrencyRow {
  const arrived = arrivedIn(movesOf(x, key(c.item)))
  const acquired = arrived > 0 ? arrived : null
  if (x.exported === null) return { ...c, count: null, source: 'unknown', acquired }
  return { ...c, count: x.exported[key(c.item)] ?? 0, source: 'export', acquired, ...(x.exportAt === undefined ? {} : { at: x.exportAt }) }
}

/** Both void motes' week: the raid tasks done, for no line says which mote a Kunark task gave; and, over an export older
 *  than a task that printed no mote, the hover that says to write a new one. */
function raidWeek(x: CurrencyInputs): { note: string; hint?: string } {
  const week = x.raidsDone.filter((t) => t >= x.weekStart).length
  const note = `Raid tasks this week: ${String(week)} of ${String(VOID_MOTES_PER_WEEK)}`
  const at = x.exportAt
  const silent = x.exported === null || at === undefined ? 0 : x.raidsDone.filter((t) => t > at).length - x.voidGiven.filter((t) => t > at).length
  if (silent <= 0) return { note }
  return { note, hint: `${String(silent)} raid task${silent === 1 ? '' : 's'} done since this export. Run /outputfile inventory in game to count ${silent === 1 ? 'its' : 'their'} motes.` }
}

/** The void mote: the export, plus what the log saw given since it, at most three; and the week's raid tasks. */
function voidMoteRow(c: CurrencyItem, x: CurrencyInputs, key: Key): CurrencyRow {
  const { note: weekLine, hint: stale } = raidWeek(x)
  const acquired = x.voidGiven.length
  const more = x.raidsDone.length > acquired ? { acquiredAtLeast: true } : {}
  if (x.exported === null) return { ...c, count: null, source: 'unknown', note: weekLine, acquired, ...more }
  const held = x.exported[key(c.item)] ?? 0
  const since = x.exportAt === undefined ? 0 : x.voidGiven.filter((t) => t > (x.exportAt ?? 0)).length
  if (since === 0) return { ...c, count: held, source: 'export', note: weekLine, acquired, ...more, ...(stale === undefined ? {} : { hint: stale }), ...(x.exportAt === undefined ? {} : { at: x.exportAt }) }
  const count = Math.min(VOID_MOTES_PER_WEEK, held + since)
  const hint = `Your export had ${String(held)}, plus ${String(since)} given since. Spending one prints nothing.`
  return { ...c, count, source: 'estimate', note: weekLine, hint, acquired, ...more, ...(x.exportAt === undefined ? {} : { at: x.exportAt }) }
}

/** The table, window order first, then the tokens. */
export function currencyRows(x: CurrencyInputs, key: Key): CurrencyRow[] {
  return [...CURRENCY_WINDOW.map((c) => windowRow(c, x, key)), ...EXPORT_TOKENS.map((c) => tokenRow(c, x, key))]
}

/** One item's row alone (the token card's void-mote count), or undefined for an item the table does not list. */
export function currencyRowFor(item: string, x: CurrencyInputs, key: Key): CurrencyRow | undefined {
  const w = CURRENCY_WINDOW.find((c) => c.item === item)
  if (w !== undefined) return windowRow(w, x, key)
  const t = EXPORT_TOKENS.find((c) => c.item === item)
  return t === undefined ? undefined : tokenRow(t, x, key)
}

/** What a row is for, in a few words (the table's "Used for" column); '' when nothing is known. */
export function currencyUse(c: CurrencyItem): string {
  if (c.group === 'rune') return 'Plane of Sky tests'
  if (c.group === 'mote' || c.group === 'fragment') return 'Spell and gear upgrades'
  if (c.item === VOID_MOTE) return 'Lifts an item a full tier'
  if (c.item === VOID_BEYOND) return 'Lifts an item a full tier, and +10 to +11'
  if (/reincarnation token|token of reincarnation/i.test(c.item)) return 'Reincarnation'
  const unlock = /^(primary class|race|deity) unlock token$/i.exec(c.item)
  if (unlock !== null) return `Unlocks a ${unlock[1].toLowerCase() === 'primary class' ? 'class' : unlock[1].toLowerCase()}`
  return ''
}

/** The rows a search keeps: `match` tests the lower-cased window name, item name and use (shared/searchTerms
 *  `matchWords`); null keeps every row. */
export function searchCurrencyRows(rows: readonly CurrencyRow[], match: ((lowerText: string) => boolean) | null): CurrencyRow[] {
  return match === null ? [...rows] : rows.filter((r) => match(`${r.shown} ${r.item} ${currencyUse(r)}`.toLowerCase()))
}

const SOURCE_TEXT: Record<CurrencySource, string> = {
  screen: 'Screen read',
  ledger: 'From your log',
  export: 'Inventory export',
  estimate: 'Estimate',
  unknown: ''
}

/** Where a row's count came from, in plain words ('' for an unknown row: its count cell says so). */
export function currencySourceText(r: CurrencyRow): string {
  return SOURCE_TEXT[r.source]
}

/** The hover on a dash in "Total acquired". */
export const ACQUIRED_UNKNOWN_HINT = "The log doesn't show how this is earned"

/** The hover on an "at least" total. */
export const ACQUIRED_AT_LEAST_HINT = "Kunark raids give void motes without a log line, so there may be more"

/** The hover on the "Total acquired" header. */
export const ACQUIRED_HEAD_HINT = 'Every one your log shows you looting or being given, all time'

/** The hover that tells the player how to fill in or correct a row, or undefined when it needs none. */
export function currencyHint(r: CurrencyRow): string | undefined {
  if (r.source === 'unknown') {
    return r.group === 'token' ? 'Run /outputfile inventory in game to fill this in' : 'Paste a screenshot of your Currencies window to fill this in'
  }
  if (r.source === 'ledger') return 'Counted from loot and hand-ins. Paste a screenshot to correct it.'
  return r.hint
}

/** Lower-case letters only, `l` read as `i`: OCR reads the window's capital I as l (`lzah`), and no two names differ by it. */
const letters = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, '').replace(/l/g, 'i')

/**
 * The window row a screen read's name stands for, or undefined when none is clearly it. The window cuts long names
 * (`Fragments of Ascendant Potent`), so a read is matched against the start of each name; OCR's slips (`lzah`,
 * `Notes of`) and the icon read as a letter or two in front (`P Motes`, `ESExpedient`) are allowed within a small
 * distance, and the best match must beat the next by one.
 */
export function matchCurrencyName(read: string): CurrencyItem | undefined {
  const words = read.replace(/[^A-Za-z ]/g, ' ').split(/\s+/).filter(Boolean)
  while (words.length > 1 && words[0].length <= 2) words.shift()
  const s = letters(words.join(''))
  if (s.length < 6) return undefined
  const scored = CURRENCY_WINDOW.map((c) => ({ c, d: editDistance(s, letters(c.shown).slice(0, s.length)) })).sort((a, b) => a.d - b.d)
  const [best, next] = scored
  const allowed = Math.max(2, Math.floor(s.length * 0.12))
  return best.d <= allowed && (next === undefined || next.d > best.d) ? best.c : undefined
}

/** One row of a screen read of the currency window (main/shot/currencyShot.ts). */
export interface CurrencyShotRow {
  /** the name as OCR read it, the window's spelling (often cut short: `Fragments of Ascendant Potent`) */
  name: string
  count: number
  /** true when the game's font read the quantity exactly; false when OCR's number stands */
  exact: boolean
}

/** A screen read of the currency window: the rows read, none when the picture is not that window. */
export interface CurrencyShotReply {
  rows: CurrencyShotRow[]
  ms: number
  error?: string
}

/** A read's rows by item key, only those that name one window row; two rows naming one item with two counts drop it. */
export function currencyReadCounts(rows: readonly CurrencyShotRow[], key: Key): Record<string, number> {
  const out: Record<string, number> = {}
  const clash = new Set<string>()
  for (const r of rows) {
    const c = matchCurrencyName(r.name)
    if (c === undefined) continue
    const k = key(c.item)
    if (out[k] !== undefined && out[k] !== r.count) clash.add(k)
    out[k] = r.count
  }
  return Object.fromEntries(Object.entries(out).filter(([k]) => !clash.has(k)))
}

/** Plain OCR lines that look like the currency window: two or more `<a window row's name> EverQuest <n>` lines. */
export function looksLikeCurrencyWindow(lines: readonly string[]): boolean {
  let n = 0
  for (const l of lines) {
    const m = /^(.*?)\s+[EF]ver\s?Q\w*\s+\d+/.exec(l)
    if (m !== null && matchCurrencyName(m[1]) !== undefined) n++
  }
  return n >= 2
}
