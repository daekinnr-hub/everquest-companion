/**
 * One line of a quest page as the step reader sees it: its links pulled out and replaced by
 * numbered marks, so the grammar rules (questStepLine.ts) match plain words around them and never
 * the words inside a page title. PURE.
 *
 * Here in `shared/` since 2026-12-07: the item page parser reads its `|soldby` rows with it
 * (main/itemSoldByParse.ts) as well as the quest scripts (scripts/sources/questLine.ts re-exports it).
 *
 *   Turn in 4x [[Drom's Champagne]] to [[Tykar Renlin]] (to receive [[Bunker Cell #1]])
 *   -> "Turn in 4x \uE0000\uE001 to \uE0001\uE001 (to receive \uE0002\uE001)" + three links
 */
import type { QuestLoc } from './quests/types'

export interface LineLink {
  /** the page the link names, `_` read as a space */
  target: string
  /** what the page shows for it */
  label: string
}

export interface LineTokens {
  /** the line with each link replaced by its mark */
  t: string
  links: LineLink[]
}

const OPEN = '\uE000'
const CLOSE = '\uE001'
/** One link mark; group 1 is the link's index. */
export const MARK = String.raw`\uE000(\d+)\uE001`
const MARK_RE = new RegExp(MARK, 'g')

const NAMESPACED = /^(file|image|category|template|help|user|special|talk|media|mediawiki)\s*:/i
const LINK_RE = /\[\[\s*:?\s*([^\]|]+?)\s*(?:\|([^\]]*))?\]\]/g

/**
 * Markup that is not a link, taken off: an item box `{{:X}}` becomes the link it stands for, a
 * `{{Loc|Zone|y, x}}` its numbers, struck text goes, other templates and tags go.
 */
export function normalizeLine(raw: string): string {
  return raw
    .replace(/<s>[\s\S]*?<\/s>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<nowiki>\s*\[\[([^\]|]*)\]\]\s*<\/nowiki>/gi, '$1')
    .replace(/\{\{\s*:\s*([^{}|]+?)\s*\}\}/g, '[[$1]]')
    // `{{Loc|Zone|y, x}}` and `{{Loc|Zone|y, x|(+y, +x)}}` (a shown label): the numbers either way
    .replace(/\(?\{\{\s*loc\s*\|[^{}|]*\|\s*([^{}|]*?)\s*(?:\|[^{}]*)?\}\}\)?/gi, '($1)')
    .replace(/\{\{[^{}]*\}\}/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[https?:\/\/\S+\s+([^\]]*)\]/g, '$1')
    .replace(/'''?/g, '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/** A link's page: `_` is a space; a `#` stays in the name unless a section link (`Plane of Sky#Keys`). */
function linkTarget(inner: string): string {
  const t = inner.replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
  const hash = t.indexOf('#')
  // `[[Bunker Cell #1]]` is an item's name; `[[Plane of Sky#Bard Tests]]` a section of a page.
  return hash > 0 && !/\s#\d/.test(t) ? t.slice(0, hash).trim() : t
}

/** Pull the links out of an already normalized line. A namespaced link (File:, Category:) is dropped. */
export function tokenize(line: string): LineTokens {
  const links: LineLink[] = []
  const t = line.replace(LINK_RE, (_all, inner: string, label: string | undefined) => {
    const target = linkTarget(inner)
    if (!target || NAMESPACED.test(target)) return ' '
    links.push({ target, label: (label ?? '').trim() || target })
    return `${OPEN}${String(links.length - 1)}${CLOSE}`
  })
  return { t: t.replace(/\s+/g, ' ').trim(), links }
}

/** A stretch of marked text as the page shows it. */
export function display(text: string, links: readonly LineLink[]): string {
  return text
    .replace(MARK_RE, (_m, n: string) => links[Number(n)]?.label ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The links a stretch of marked text holds, in order. */
export function linksIn(text: string, links: readonly LineLink[]): LineLink[] {
  return [...text.matchAll(MARK_RE)].map((m) => links[Number(m[1])])
}

/** A stretch of marked text with its marks taken out (the plain words only). */
export function withoutMarks(text: string): string {
  return text.replace(MARK_RE, ' ').replace(/\s+/g, ' ').trim()
}

const NUMBER_WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']

/** `two` -> 2, `10` -> 10; undefined for anything else. */
export function numberOf(word: string): number | undefined {
  const at = NUMBER_WORDS.indexOf(word.toLowerCase())
  if (at >= 0) return at + 2
  return /^\d{1,4}$/.test(word) ? Number(word) : undefined
}

/** A number that labels the thing instead of counting it: `ring 9 [[Coldain Hero's Insignia Ring]]`, `page 24`, `#2`. */
const LABEL = String.raw`(?<!\b(?:ring|page|pg\.?|part|step|level|lvl|island|isle|shawl|badge|tier|rank|number|no\.?|room|floor|test|quest|book)\s)(?<![#.\d])`
const COUNT_BEFORE_RE = new RegExp(
  String.raw`(?:^|[\s(])${LABEL}(\d{1,4})\s*x?\s*$|\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:\(\d+\))?\s*(?:(?:pieces|stacks|bottles|flasks|vials)\s+)?(?:of\s+)?(?:the\s+)?$`,
  'i'
)
const COUNT_AFTER_RE = /^s?\s*\(?\s*x\s*(\d{1,4})\b/i

/** How many of an item a line states: `4x [[X]]`, `two [[X]]s`, `[[X]] x2`. Undefined when 1 or unstated. */
export function countAround(before: string, after: string): number | undefined {
  const b = COUNT_BEFORE_RE.exec(before)
  const a = COUNT_AFTER_RE.exec(after)
  const n = b ? numberOf(b[1] ?? b[2]) : a ? Number(a[1]) : undefined
  return n !== undefined && n > 1 ? n : undefined
}

const NUM = String.raw`([+-]?\d+(?:\.\d+)?)`
const LOC_RES = [
  new RegExp(String.raw`\(\s*${NUM}\s*,\s*${NUM}(?:\s*,\s*${NUM})?\s*[)\w]`),
  new RegExp(String.raw`\b(?:loc(?:ation)?s?(?: is)?|at)\b[:\s]*\(?\s*${NUM}\s*,\s*${NUM}(?:\s*,\s*${NUM})?`, 'i')
]

/** The position a line states, in the wiki's (y, x) order: `(75, -220)`, `at location -119, 35, -6`. */
export function locIn(text: string): QuestLoc | undefined {
  for (const re of LOC_RES) {
    const m = re.exec(text)
    if (!m) continue
    const loc: QuestLoc = { y: Number(m[1]), x: Number(m[2]) }
    if (m[3] !== undefined) loc.z = Number(m[3])
    return loc
  }
  return undefined
}
