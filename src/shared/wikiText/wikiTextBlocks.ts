// wikiText/wikiTextBlocks.ts — a wiki page's text as blocks a screen can draw (wikiTextTypes.ts): headings,
// paragraphs, nested lists (`*`, `#`, `:`, `;`, as the wiki nests them), tables (the wiki's own and HTML
// ones, simplified to rows of cells) and rules. First wikiTextPrepass.ts takes out what only the wiki can
// draw, so nothing raw (`{{...}}`, `[[File:...]]`, `{|`) ever reaches the screen. Pure; any tab may use it
// (lib/WikiTextView.tsx draws the result). Not the wiki's renderer: a reading of the shapes eqlwiki's pages
// use, measured on the cached quest pages (2026-12-05).

import { wikiTextInline } from './wikiTextInline'
import { CHECK_CLOSE, CHECK_OPEN, wikiTextSource } from './wikiTextPrepass'
import type { WikiBlock, WikiCell, WikiItem, WikiList, WikiRun, WikiTextOptions } from './wikiTextTypes'

const HEADING = /^(={1,6})\s*(.*?)\s*\1\s*$/
const LIST = /^([*#:;]+)\s*(.*)$/
const RULE = /^-{4,}\s*$/

/** Runs with the first run's leading space and the last run's trailing space dropped, and no break at
 *  either end. */
export function trimRuns(runs: readonly WikiRun[]): WikiRun[] {
  const out = [...runs]
  while (out[0]?.t === 'br') out.shift()
  while (out.at(-1)?.t === 'br') out.pop()
  const first = out[0]
  if (first !== undefined && first.t !== 'br') out[0] = { ...first, s: first.s.trimStart() }
  const last = out.at(-1)
  if (last !== undefined && last.t !== 'br') out[out.length - 1] = { ...last, s: last.s.trimEnd() }
  return out.filter((r) => r.t === 'br' || r.s !== '')
}

/** Several lines' runs as one, a space between lines (the wiki joins a paragraph's lines). */
function joinLines(lines: readonly string[]): WikiRun[] {
  const out: WikiRun[] = []
  lines.forEach((line, n) => {
    if (n > 0) out.push({ t: 'text', s: ' ' })
    out.push(...wikiTextInline(line))
  })
  return trimRuns(out)
}

const isBlockStart = (line: string): boolean => {
  const t = line.trim()
  return t === '' || t === CHECK_OPEN || t === CHECK_CLOSE || HEADING.test(t) || t.startsWith('{|') || LIST.test(t) || RULE.test(t)
}

function readParagraph(lines: readonly string[], at: number, out: WikiBlock[]): number {
  let i = at
  while (i < lines.length && (i === at || !isBlockStart(lines[i] ?? ''))) i++
  const runs = joinLines(lines.slice(at, i).map((l) => l.trim()))
  if (runs.length > 0) out.push({ k: 'p', runs })
  return i
}

// ---- lists ---------------------------------------------------------------------------------------

const KIND: Readonly<Record<string, WikiList['kind']>> = { '*': 'ul', '#': 'ol', ':': 'dl', ';': 'dl' }
const sameLevel = (a: string, b: string): boolean => KIND[a] === KIND[b]

interface Open {
  list: WikiList
  ch: string
}

/** The item a deeper list hangs from: the last one of `list`, an empty one when it has none. */
function hangFrom(list: WikiList): WikiItem {
  const last = list.items.at(-1)
  if (last !== undefined) return last
  const empty: WikiItem = { runs: [], sub: [] }
  list.items.push(empty)
  return empty
}

/** Consecutive list lines as nested lists, as the wiki nests them: the prefix the line shares with the
 *  open lists stays, the rest of its prefix opens new ones. */
export function nestList(lines: readonly { prefix: string; runs: WikiRun[] }[]): WikiList[] {
  const roots: WikiList[] = []
  const stack: Open[] = []
  for (const { prefix, runs } of lines) {
    stack.length = sharedDepth(stack, prefix)
    for (const ch of prefix.slice(stack.length)) openList(stack, roots, ch)
    const item: WikiItem = { runs, sub: [], ...(prefix.endsWith(';') ? { term: true as const } : {}) }
    stack.at(-1)?.list.items.push(item)
  }
  return roots
}

/** How many of the open lists a line's prefix keeps. */
function sharedDepth(stack: readonly Open[], prefix: string): number {
  let n = 0
  while (n < stack.length && n < prefix.length && sameLevel(stack[n]?.ch ?? '', prefix[n] ?? '')) n++
  return n
}

/** A new list for one prefix character, under the open one's last item (or at the top). */
function openList(stack: Open[], roots: WikiList[], ch: string): void {
  const list: WikiList = { kind: KIND[ch] ?? 'ul', items: [] }
  const parent = stack.at(-1)
  if (parent === undefined) roots.push(list)
  else hangFrom(parent.list).sub.push(list)
  stack.push({ list, ch })
}

/** A list with its empty items (nothing said, nothing under them) left out; undefined when none is left. */
function pruneList(list: WikiList): WikiList | undefined {
  const items: WikiItem[] = []
  for (const it of list.items) {
    const sub = it.sub.map(pruneList).filter((l): l is WikiList => l !== undefined)
    if (it.runs.length > 0 || sub.length > 0) items.push({ ...it, sub })
  }
  return items.length === 0 ? undefined : { ...list, items }
}

function readList(lines: readonly string[], at: number, out: WikiBlock[]): number {
  const read: { prefix: string; runs: WikiRun[] }[] = []
  let i = at
  for (; i < lines.length; i++) {
    const m = LIST.exec((lines[i] ?? '').trim())
    if (m === null) break
    read.push({ prefix: m[1] ?? '*', runs: trimRuns(wikiTextInline(m[2] ?? '')) })
  }
  for (const list of nestList(read)) {
    const kept = pruneList(list)
    if (kept !== undefined) out.push({ k: 'list', list: kept })
  }
  return i
}

// ---- tables --------------------------------------------------------------------------------------

/** A cell's text without its attributes (`style="..." | text`: the part before a lone `|` that reads as attributes). */
export function cellText(cell: string): string {
  const bar = /^([^[|]*?)\|(?!\|)/.exec(cell)
  return bar !== null && /^\s*[a-zA-Z-]+\s*=/.test(bar[1] ?? '') ? cell.slice(bar[0].length) : cell
}

/** A cell's lines as runs: a list line inside a cell reads "• text", lines are broken apart. */
function cellRuns(lines: readonly string[]): WikiRun[] {
  const out: WikiRun[] = []
  for (const line of lines) {
    const t = line.trim()
    if (t === '') continue
    if (out.length > 0) out.push({ t: 'br', s: '' })
    const m = LIST.exec(t)
    out.push(...(m === null ? wikiTextInline(t) : [{ t: 'text' as const, s: '• ' }, ...wikiTextInline(m[2] ?? '')]))
  }
  return trimRuns(out)
}

interface RawCell {
  head: boolean
  lines: string[]
}

/** The cells a `|` or `!` line opens (`||` and `!!` part them). */
function lineCells(t: string): RawCell[] {
  const head = t.startsWith('!')
  const parts = t.slice(1).split(head ? /!!|\|\|/ : /\|\|/)
  return parts.map((p) => ({ head, lines: [cellText(p)] }))
}

function finishRow(cells: readonly RawCell[]): WikiCell[] {
  const row = cells.map((c) => ({ runs: cellRuns(c.lines), ...(c.head ? { head: true as const } : {}) }))
  return row.some((c) => c.runs.length > 0) ? row : []
}

/** `{| ... |}` from `at`: rows of cells. A table inside a cell is read into the same rows (nesting is
 *  rare and drawing it flat says the same). */
function readTable(lines: readonly string[], at: number, out: WikiBlock[]): number {
  const rows: WikiCell[][] = []
  let cells: RawCell[] = []
  let caption: WikiRun[] = []
  let depth = 0
  let i = at
  for (; i < lines.length; i++) {
    const t = (lines[i] ?? '').trim()
    if (t.startsWith('{|')) depth++
    else if (t.startsWith('|}')) {
      if (--depth === 0) break
    } else if (t.startsWith('|+')) caption = cellRuns([cellText(t.slice(2))])
    else if (t.startsWith('|-')) cells = pushRow(rows, cells)
    else if (t.startsWith('|') || t.startsWith('!')) cells.push(...lineCells(t))
    else cells.at(-1)?.lines.push(t)
  }
  pushRow(rows, cells)
  if (rows.length > 0) out.push({ k: 'table', rows, ...(caption.length > 0 ? { caption } : {}) })
  return i + 1
}

function pushRow(rows: WikiCell[][], cells: readonly RawCell[]): RawCell[] {
  const row = finishRow(cells)
  if (row.length > 0) rows.push(row)
  return []
}

// ---- the page ------------------------------------------------------------------------------------

function readBlock(lines: readonly string[], at: number, out: WikiBlock[]): number {
  const t = (lines[at] ?? '').trim()
  if (t === '') return at + 1
  const h = HEADING.exec(t)
  if (h !== null) {
    const runs = trimRuns(wikiTextInline(h[2] ?? ''))
    if (runs.length > 0) out.push({ k: 'h', level: (h[1] ?? '==').length, runs })
    return at + 1
  }
  if (t.startsWith('{|')) return readTable(lines, at, out)
  if (LIST.test(t)) return readList(lines, at, out)
  if (RULE.test(t)) {
    out.push({ k: 'hr' })
    return at + 1
  }
  return readParagraph(lines, at, out)
}

/** A heading with nothing under it before the next heading of its level or higher is left out (a section
 *  whose only content the wiki alone could draw). */
function dropEmptySections(blocks: readonly WikiBlock[]): WikiBlock[] {
  const out: WikiBlock[] = []
  // the level of the nearest heading below with no text between; the page's end counts as level 0
  let next = 0
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i]
    if (b === undefined) continue
    if (b.k !== 'h') {
      out.push(b)
      next = Number.POSITIVE_INFINITY
      continue
    }
    if (next > b.level) out.push(b)
    next = Math.min(next, b.level)
  }
  return out.reverse()
}

/** The checkbox list opened at `at` is closed (a close mark comes before the next open, or the page's end). */
function closedAt(lines: readonly string[], at: number): boolean {
  for (let i = at + 1; i < lines.length; i++) {
    const t = (lines[i] ?? '').trim()
    if (t === CHECK_CLOSE) return true
    if (t === CHECK_OPEN) return false
  }
  return false
}

/** The checkbox list state while the page is read: the open list (the heading level it opened under, as an
 *  unclosed one ends at the next heading of that level or higher, as its section does; whether the page closes
 *  it; whether it has marked a list yet) and the level of the last heading. An unclosed list that has marked no
 *  list when its section ends runs on to the page's end, as the wiki draws it (Totemic Armor Quests opens
 *  it at the end of its lead, Necromancer Skullcap Quests over a paragraph). */
interface CheckState {
  open?: { level: number; closed: boolean; lists: boolean }
  headLevel: number
}

/** A heading while a checkbox list is open: an unclosed one ends with its section, or, holding no list yet,
 *  runs on to the page's end. */
function checkAtHeading(st: CheckState, level: number): void {
  const open = st.open
  if (open === undefined || open.closed || level > open.level) return
  if (open.lists) delete st.open
  // as the wiki draws a box it is never told to close: to the page's end
  else open.level = 0
}

/** The blocks read since `from` marked `check` while a checkbox list is open; a heading may end an unclosed one. */
function markChecks(out: WikiBlock[], from: number, st: CheckState): void {
  for (let n = from; n < out.length; n++) {
    const b = out[n]
    if (b?.k === 'h') {
      st.headLevel = b.level
      checkAtHeading(st, b.level)
    } else if (st.open !== undefined && (b?.k === 'list' || b?.k === 'p')) {
      out[n] = { ...b, check: true }
      if (b.k === 'list') st.open.lists = true
    }
  }
}

/** The page's text as blocks. `text` may be the raw wikitext or what `wikiTextSource` made of it (the
 *  same blocks either way). Paragraphs and lists inside the page's own checkbox list are marked `check`. */
export function wikiTextBlocks(text: string, opts: WikiTextOptions = {}): WikiBlock[] {
  const lines = wikiTextSource(text, opts).split('\n')
  const out: WikiBlock[] = []
  const st: CheckState = { headLevel: Number.POSITIVE_INFINITY }
  let i = 0
  while (i < lines.length) {
    const t = (lines[i] ?? '').trim()
    if (t === CHECK_OPEN) st.open = { level: st.headLevel, closed: closedAt(lines, i), lists: false }
    else if (t === CHECK_CLOSE) delete st.open
    if (t === CHECK_OPEN || t === CHECK_CLOSE) {
      i++
      continue
    }
    const from = out.length
    i = readBlock(lines, i, out)
    markChecks(out, from, st)
  }
  return dropEmptySections(out)
}
