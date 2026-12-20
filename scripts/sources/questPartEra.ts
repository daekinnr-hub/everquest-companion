/**
 * The era of a part of a quest page: `{{Velious Era Inline}}` under a heading says that heading's part is of
 * that expansion, whatever the page's banner (`QuestEntry.eraTag`) says. PURE.
 *
 * Monk Shackle Quests (2026-12-17, owner yes): the page is bannered `{{Kunark Era}}`, and Shackle Quest No. 6
 * (Steel) carries `{{Velious Era Inline}}` under its heading; the Quests tab showed the Steel steps as
 * doable in Kunark. The only inline tag in the quest cache on 2026-12-18 (the item and mob caches hold
 * 77 more, of which 34 Velious).
 *
 * Each step of that part carries the tag's token as `QuestStep.era` ("Velious", the banner's own spelling, read by
 * the app's one era rule, `shared/planner/era.ts eraBadgeOverrides`, at today's era: questStepEra.ts). Nothing is
 * hidden: the step is marked out of era, like a quest whose banner is. Run on the FINAL steps (after an override,
 * which keeps no era of its own) and outside `rulesHash`, like `note`.
 *
 * A step is in the part when its `part` is the part's heading or a heading inside it, else when its text (or its
 * part's name) is written in the part and nowhere else on the page.
 */
import type { QuestDetail, QuestStep } from '../../src/shared/quests/types'
import { shown } from './questChecklist'

const HEADING_RE = /^\s*(={2,6})\s*(.+?)\s*\1\s*(.*)$/
const INLINE_RE = /\{\{\s*([A-Za-z][A-Za-z0-9 _'`-]*?)[ _]+Era[ _]+Inline\s*\}\}/i

export interface EraPart {
  /** the tag's token: `Velious` */
  era: string
  /** the heading over the tag, and every heading inside its part */
  headings: string[]
  /** the part's text as shown, lower case */
  text: string
}

interface Heading {
  level: number
  title: string
  line: number
}

const fold = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim()

/** Each `{{X Era Inline}}` of the page with the part it stands in: from the heading above it to the next heading as high. */
export function eraParts(wikitext: string): { parts: EraPart[]; outside: string } {
  const lines = wikitext.replace(/\r\n/g, '\n').split('\n')
  const heads: Heading[] = []
  lines.forEach((line, i) => {
    const h = HEADING_RE.exec(line)
    if (h) heads.push({ level: h[1].length, title: shown(h[2]), line: i })
  })
  const parts: EraPart[] = []
  const inPart = new Set<number>()
  lines.forEach((line, i) => {
    const m = INLINE_RE.exec(line)
    const over = [...heads].reverse().find((h) => h.line <= i)
    if (!m || over === undefined) return
    const end = heads.find((h) => h.line > over.line && h.level <= over.level)?.line ?? lines.length
    for (let k = over.line; k < end; k++) inPart.add(k)
    const headings = heads.filter((h) => h.line >= over.line && h.line < end).map((h) => h.title)
    parts.push({ era: m[1].replace(/[_\s]+/g, ' ').trim(), headings, text: fold(shown(lines.slice(over.line, end).join('\n'))) })
  })
  const outside = fold(shown(lines.filter((_, i) => !inPart.has(i)).join('\n')))
  return { parts, outside }
}

/** The part a step is in, by its heading, else by words only that part has. */
function partOf(s: QuestStep, parts: readonly EraPart[], outside: string): EraPart | undefined {
  const byHeading = parts.find((p) => s.part !== undefined && p.headings.includes(s.part))
  if (byHeading) return byHeading
  for (const words of [s.text, s.part]) {
    const w = words === undefined ? '' : fold(words)
    if (w.length < 8 || outside.includes(w)) continue
    const own = parts.filter((p) => p.text.includes(w))
    if (own.length === 1) return own[0]
  }
  return undefined
}

/** The detail's steps with `era` set on each step of a part the page tags with an era of its own. */
export function withPartEras(d: QuestDetail, wikitext: string): QuestDetail {
  if (!d.steps || !INLINE_RE.test(wikitext)) return d
  const { parts, outside } = eraParts(wikitext)
  if (parts.length === 0) return d
  let changed = false
  const steps = d.steps.map((s) => {
    const p = partOf(s, parts, outside)
    if (p === undefined || s.era === p.era) return s
    changed = true
    return { ...s, era: p.era }
  })
  return changed ? { ...d, steps } : d
}
