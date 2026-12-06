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

import { editDistance } from './itemVocab'
import { MOTE_RULES } from './planner/voidMotes'

const MOTE_RULES_PER_WEEK = MOTE_RULES.perWeek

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

/** The tokens and the void mote, which sit in the bags or bank, so the export holds them. */
export const EXPORT_TOKENS: readonly CurrencyItem[] = [
  'Token of Reincarnation',
  'Dungeon Crawlers Reincarnation Token',
  'Void-Touched Reincarnation Token',
  'Primary Class Unlock Token',
  'Race Unlock Token',
  'Deity Unlock Token',
  VOID_MOTE
].map((item) => ({ item, shown: item, group: 'token' }))

export type CurrencySource = 'screen' | 'ledger' | 'export' | 'estimate' | 'unknown'

export interface CurrencyRow extends CurrencyItem {
  /** null when unknown */
  count: number | null
  source: CurrencySource
  /** when the witness spoke (the read, the export, the ledger's newest move), epoch ms */
  at?: number
  /** one plain line under the count, when it needs one */
  note?: string
}

/** A read of one window row: the game's number at `at`. */
export interface ScreenCount {
  count: number
  at: number
}

/** The ledger's view of one rune (shared/currencyLedger.ts `CurrencyLedgerEntry`): held, and its moves for "since a read". */
export interface RuneMoves {
  held: number
  /** every loot (+) and hand-in or destroy (−), time order */
  moves: readonly { ts: number; n: number }[]
}

export interface CurrencyInputs {
  /** screen reads by item key */
  screen: Readonly<Record<string, ScreenCount>>
  /** the Wind Rune ledger by item key */
  runes: Readonly<Record<string, RuneMoves>>
  /** the export's counts by item key, null when no export is loaded */
  exported: Readonly<Record<string, number>> | null
  /** when the export was written, epoch ms */
  exportAt?: number
  /** each `You have been given: Void-Touched Potential`, epoch ms */
  voidGiven: readonly number[]
  /** the current lockout week's start (bosses/lockout.ts `lockoutWindow`), epoch ms */
  weekStart: number
}

type Key = (name: string) => string

const sinceRead = (r: RuneMoves, at: number): number => r.moves.reduce((s, m) => (m.ts > at ? s + m.n : s), 0)
const newest = (r: RuneMoves): number | undefined => (r.moves.length === 0 ? undefined : r.moves[r.moves.length - 1].ts)

function windowRow(c: CurrencyItem, x: CurrencyInputs, key: Key): CurrencyRow {
  const k = key(c.item)
  const read = x.screen[k]
  const rune = c.group === 'rune' ? x.runes[k] : undefined
  if (read !== undefined) {
    const later = rune === undefined ? 0 : sinceRead(rune, read.at)
    const note = c.group === 'rune' ? undefined : 'Spells and gear upgrades spend these without a log line, so the read stands until the next one.'
    return { ...c, count: Math.max(0, read.count + later), source: 'screen', at: read.at, ...(note === undefined ? {} : { note }) }
  }
  if (c.group === 'rune') {
    const at = rune === undefined ? undefined : newest(rune)
    return { ...c, count: rune?.held ?? 0, source: 'ledger', ...(at === undefined ? {} : { at }) }
  }
  return { ...c, count: null, source: 'unknown' }
}

function tokenRow(c: CurrencyItem, x: CurrencyInputs, key: Key): CurrencyRow {
  if (c.item === VOID_MOTE) return voidMoteRow(c, x, key)
  if (x.exported === null) return { ...c, count: null, source: 'unknown' }
  return { ...c, count: x.exported[key(c.item)] ?? 0, source: 'export', ...(x.exportAt === undefined ? {} : { at: x.exportAt }) }
}

/** The void mote: the export, plus what the log saw given since it, at most three; and the week's count. */
function voidMoteRow(c: CurrencyItem, x: CurrencyInputs, key: Key): CurrencyRow {
  const week = x.voidGiven.filter((t) => t >= x.weekStart).length
  const weekLine = `This week: ${String(week)} of ${String(MOTE_RULES_PER_WEEK)} from the weekly raids.`
  if (x.exported === null) return { ...c, count: null, source: 'unknown', note: weekLine }
  const held = x.exported[key(c.item)] ?? 0
  const since = x.exportAt === undefined ? 0 : x.voidGiven.filter((t) => t > (x.exportAt ?? 0)).length
  if (since === 0) return { ...c, count: held, source: 'export', note: weekLine, ...(x.exportAt === undefined ? {} : { at: x.exportAt }) }
  const count = Math.min(MOTE_RULES_PER_WEEK, held + since)
  const note = `${weekLine} Export ${String(held)}, plus ${String(since)} given since. Spending one prints nothing, so this is an estimate.`
  return { ...c, count, source: 'estimate', note, ...(x.exportAt === undefined ? {} : { at: x.exportAt }) }
}

/** The table, window order first, then the tokens. */
export function currencyRows(x: CurrencyInputs, key: Key): CurrencyRow[] {
  return [...CURRENCY_WINDOW.map((c) => windowRow(c, x, key)), ...EXPORT_TOKENS.map((c) => tokenRow(c, x, key))]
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
