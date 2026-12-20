/**
 * The `{{CheckboxList}}` blocks of a quest page, as the wiki lays them out. PURE.
 *
 * Measured on the cached quest pages (2026-12-02): the template is used 207 times on 171 pages,
 * `{{End}}` 177 times. This reader finds 2,859 list lines in 203 blocks on 169 pages (depth 1:
 * 1,416, depth 2: 1,270, deeper: 173). A block runs from `{{CheckboxList}}` to `{{End}}`; one with
 * no `{{End}}` runs to the next `==` section. Inside a block:
 *
 *   * [[A Sealed Note]]                      a list line: `*`, `**`, or the same depth written
 *   ** Brew/obtain [[Bog Juice]]              `:*`, `::*`; `<li>` inside nested `<ul>` on one page
 *   ==== Mystical Lute Head ====             a heading, a `;Heading` or a bold-only line names the
 *   '''Orb of Frozen Water'''                part the lines under it belong to
 *   : Joyce says '...'                       anything else is not a checklist line
 */
import { normalizeLine, tokenize, display } from './questLine'

export interface ChecklistLine {
  /** 1 = top of the block */
  depth: number
  /** the line's wikitext, list marks off */
  raw: string
  /** the heading the line stands under inside its block, when the block has one */
  heading?: string
  /** `heading` is the one above the block, not one inside it */
  above?: true
  /** the block's lead-in says its lines are things to hand in (`Turn-ins to [[Ulkar Jollkarek]]`) */
  turnIn?: true
  /** that lead-in's own wikitext: who takes the things, and where */
  intro?: string
  /** the block the line is in, 0-based */
  block: number
}

const OPEN_RE = /\{\{\s*CheckboxList\s*\}\}/i
const END_RE = /\{\{\s*End\s*\}\}/i
const HEADING_RE = /^\s*(={2,6})\s*(.+?)\s*\1\s*(.*)$/
const LIST_RE = /^\s*([*#:]*[*#])\s*(.*)$/
const LI_RE = /^\s*<li[^>]*>\s*(.*?)\s*(?:<\/li>.*)?$/i
/** Headings that say what the block is, not which part of the quest it lists. */
const GENERIC_HEADING_RE = /^(?:quick\s+)?(?:check\s*(?:list|box(?:es)?)|quest\s+check\s*list|walkthrough|items?(?:\s+needed)?|requirements?|required\s+items?|shopping\s+list|summary|steps?|overview|quick\s+(?:guide|steps)|tl;?dr)\b/i

/** A line's text as the page shows it. */
export function shown(raw: string): string {
  const tok = tokenize(normalizeLine(raw))
  return display(tok.t, tok.links)
}

/** What follows a bold title on its line: a short tail is part of it, a bracketed note is not, a sentence means it was no title. */
function boldTitle(bold: string, tail: string): string | undefined {
  const rest = shown(tail)
  if (rest.startsWith('(')) return bold
  return rest.length <= 40 ? `${bold} ${tail}` : undefined
}

/** A line that opens in bold, or a `;Heading`: the name of a part. An indent (`:'''Tools:'''`) is still one. */
function partTitle(line: string): string | undefined {
  const t = line.trim().replace(/^:+\s*/, '')
  const term = /^;\s*(.+)$/.exec(t)
  // `'''Faydwer` with its closing quotes forgotten is bold to the line's end all the same.
  const bold = /^'''\s*(.+?)\s*'''(.*)$/.exec(t) ?? /^'''\s*([^']+?)\s*()$/.exec(t)
  const text = term ? term[1] : bold ? boldTitle(bold[1], bold[2]) : undefined
  if (text === undefined) return undefined
  const title = shown(text).replace(/:$/, '').trim()
  return title.length > 0 && title.length <= 80 ? title : undefined
}

interface Scan {
  open: boolean
  block: number
  heading?: string
  /** `heading` was taken from above the block */
  fromAbove: boolean
  /** the nearest heading above a block, taken as its first part when it names one */
  above?: string
  /** `above` is a heading under the `==` section, not the section itself */
  aboveSub: boolean
  /** the `==` section the scan is in */
  section?: string
  /** the last line of text before the one being read, as wikitext */
  before: string
  /** the block's lines are things to hand in (its lead-in said so) */
  turnIn: boolean
  intro?: string
  ul: number
  /** lines of text read since the last block closed: its closing sentence stands right under it */
  since: number
  out: ChecklistLine[]
}

/**
 * The sentence that leads into a list of things to hand in: `Turn-ins to [[Ulkar Jollkarek]] in
 * [[Kael Drakkal]].`, `Turn the following in to [[Blaize the Radiant]]`, `She wants the following
 * four items:`, `Obtain the following items and return them to Vilissia:`, `Requires:`.
 */
const TURN_IN_INTRO_RE = /^\W*turn[- ]?ins?\s+to\b|\b(?:turn|hand|give|bring|wants?|needs?|requires?)\b[^.\n]{0,30}\bfollowing\b|\bfollowing\b[^.\n]{0,40}\b(?:return|turn|hand|give|bring)\b|^\W*requires:?\W*$/i
/** A lead-in is one short sentence; a paragraph that happens to use the words is not one. */
const MAX_INTRO = 100

const isTurnInIntro = (text: string): boolean => text.length <= MAX_INTRO && TURN_IN_INTRO_RE.test(text)

/**
 * The sentence that closes a list of things to obtain by saying they are all handed in: `Hand in all
 * four items`, `Hand the four Runes in and receive a [[Clay Bracelet]]`, `Upon turning these 4 items
 * in to Miadera:`. It does for the block above it what a lead-in does for the block below.
 */
const CLOSING_RE = /\b(?:hand|turn|bring|give)(?:ing)?\b[^.\n]{0,20}\b(?:all|the|these|those)\s+(?:(?:\d+|two|three|four|five|six|seven|eight)\s+)?(?:items|runes|pieces|parts|components|things)\b/i
const SPEECH_RE = /\b(?:says?|shouts?|tells you)\b,?\s*['"]/i
/** How far under a block its closing sentence may stand, in lines of text. */
const CLOSING_WITHIN = 3

function onClosing(s: Scan, line: string): void {
  const text = shown(line)
  if (s.since > CLOSING_WITHIN || text.length > MAX_INTRO + 40 || SPEECH_RE.test(text) || !CLOSING_RE.test(text)) return
  const block = s.out.filter((l) => l.block === s.block)
  if (block.some((l) => l.turnIn)) return
  for (const l of block) {
    l.turnIn = true
    l.intro = line.trim()
  }
}

function openBlock(s: Scan, intro: string): void {
  if (!s.open) {
    s.block += 1
    s.ul = 0
    s.heading = headingAbove(s)
    s.fromAbove = true
    s.turnIn = false
    s.intro = undefined
  }
  s.open = true
  if (isTurnInIntro(shown(intro))) leadIn(s, intro)
}

/**
 * The part the heading above a block names: the heading, else, when it is a generic `=== Checklist ===` or
 * `=== Checkbox ===` under a `==` section, the section's own name (Monk Shackle Quests: `== Shackle Quest No. 2 (Stone) ==`).
 */
function headingAbove(s: Scan): string | undefined {
  if (s.above === undefined) return undefined
  if (!GENERIC_HEADING_RE.test(s.above)) return s.above
  return s.aboveSub && s.section !== undefined && !GENERIC_HEADING_RE.test(s.section) ? s.section : undefined
}

function leadIn(s: Scan, intro: string): void {
  s.turnIn = true
  s.intro = intro.trim()
}

function onHeading(s: Scan, h: RegExpExecArray): void {
  const title = shown(h[2])
  // A `==` section ends a block that was never closed; a deeper heading names a part of it.
  if (s.open && h[1].length === 2 && !OPEN_RE.test(h[3])) s.open = false
  s.above = title
  s.aboveSub = h[1].length > 2
  if (h[1].length === 2) s.section = title
  if (!s.open) return
  s.heading = GENERIC_HEADING_RE.test(title) ? undefined : title
  s.fromAbove = false
}

function onListLine(s: Scan, depth: number, raw: string): void {
  if (shown(raw) === '') return
  const line: ChecklistLine = { depth, raw, block: s.block }
  if (s.heading !== undefined) line.heading = s.heading
  if (s.heading !== undefined && s.fromAbove) line.above = true
  if (s.turnIn) line.turnIn = true
  if (s.turnIn && s.intro !== undefined) line.intro = s.intro
  s.out.push(line)
}

function onBlockLine(s: Scan, line: string): void {
  s.ul += (line.match(/<ul\b/gi) ?? []).length - (line.match(/<\/ul>/gi) ?? []).length
  const li = LI_RE.exec(line)
  const list = LIST_RE.exec(line)
  if (li && s.ul > 0) onListLine(s, Math.max(1, s.ul), li[1])
  else if (list) onListLine(s, list[1].length, list[2])
  else if (isTurnInIntro(shown(line))) leadIn(s, line)
  else {
    const title = partTitle(line)
    if (title === undefined) return
    s.heading = title
    s.fromAbove = false
  }
}

/** Every checklist line of the page, in page order. */
export function checklistLines(wikitext: string): ChecklistLine[] {
  const s: Scan = { open: false, block: -1, fromAbove: false, aboveSub: false, before: '', turnIn: false, ul: 0, since: 99, out: [] }
  for (const line of wikitext.replace(/\r\n/g, '\n').split('\n')) {
    const h = HEADING_RE.exec(line)
    if (h) onHeading(s, h)
    // `{{End}}` may close the block on its last line's own row.
    const ends = END_RE.exec(line)
    const text = (ends ? line.slice(0, ends.index) : line).replace(OPEN_RE, '')
    // The lead-in stands on the opener's own line, or on the line of text above it.
    if (OPEN_RE.test(line)) openBlock(s, h ? '' : shown(text) !== '' ? text : s.before)
    if (!h && s.open && text.trim() !== '') onBlockLine(s, text)
    afterLine(s, line, ends !== null)
  }
  return relativeDepths(s.out)
}

/** What a line leaves behind for the next: a block closed, the text a lead-in may be, the sentence that may close a list. */
function afterLine(s: Scan, line: string, ends: boolean): void {
  const text = shown(line) !== ''
  if (ends) {
    s.open = false
    s.since = 0
  } else if (!s.open && text) {
    s.since += 1
    onClosing(s, line)
  }
  if (text) s.before = line
}

/**
 * Depths counted from each block's shallowest line, so a block written with `**` only starts at
 * 1. The heading above a block names its lines only on a page with several blocks (one per armour
 * piece); above a page's one block it is "Checklist" under another name ("Highlights").
 */
function relativeDepths(lines: ChecklistLine[]): ChecklistLine[] {
  const min = new Map<number, number>()
  for (const l of lines) min.set(l.block, Math.min(min.get(l.block) ?? l.depth, l.depth))
  const single = min.size === 1
  return lines.map((l) => {
    const { above, heading, ...rest } = l
    const line: ChecklistLine = { ...rest, depth: l.depth - (min.get(l.block) ?? 1) + 1 }
    if (heading !== undefined && !(single && above)) line.heading = heading
    return line
  })
}

/** The whole line is bold (a title the editor set off), a trailing bracketed note aside. */
export function isBoldLine(raw: string): boolean {
  return /^\s*'''[^']+(?:'[^']+)*'''\s*(?:\(.*\))?\s*:?\s*$/.test(raw.trim())
}
