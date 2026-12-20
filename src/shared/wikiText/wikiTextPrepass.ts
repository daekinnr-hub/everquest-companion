// wikiText/wikiTextPrepass.ts — the first pass over a page's wikitext before wikiTextBlocks.ts reads it:
// what only the wiki can draw (comments, templates, images, categories, references, galleries) goes or
// becomes plain wikitext, HTML tables and lists become the wiki's own table and list lines, and a
// `<nowiki>` span is kept literal. The result is still wikitext, so it can be stored and shipped as text
// (the Quests tab ships it, scripts/vite/questGuidePlugin.ts), and a second pass changes nothing.
// Entities are NOT decoded here (that is the inline reader's job), or a second pass would read
// `&lt;nowiki&gt;` as a tag.

import { expandTemplate } from './wikiTextTemplates'
import type { WikiTextOptions } from './wikiTextTypes'

/** The characters a `<nowiki>` span keeps literal, each swapped for a private-use stand-in until the
 *  text is drawn (`restoreLiteral`, in the inline reader). */
const LITERAL = "[]{}'|<>*#:;=!-~&_"
const PUA = 0xe000
const PROTECT = /[[\]{}'|<>*#:;=!\-~&_]/g
const STAND_IN = /[\ue000-\ue011]/g

export function protectLiteral(s: string): string {
  return s.replace(PROTECT, (c) => String.fromCharCode(PUA + LITERAL.indexOf(c)))
}

export function restoreLiteral(s: string): string {
  return s.replace(STAND_IN, (c) => LITERAL[c.charCodeAt(0) - PUA] ?? c)
}

/** The index just past the `}}` that closes the `{{` at `at`, or -1 when it never closes. */
export function closeBraces(s: string, at: number): number {
  let depth = 0
  for (let i = at; i < s.length - 1; i++) {
    const two = s.slice(i, i + 2)
    if (two === '{{') depth++
    else if (two === '}}') depth--
    else continue
    i++
    if (depth === 0) return i + 1
  }
  return -1
}

/** Every template expanded, innermost first; an unclosed `{{` is dropped, and so is a stray `}}`. */
export function expandTemplates(s: string): string {
  let out = ''
  let i = 0
  for (;;) {
    const at = s.indexOf('{{', i)
    if (at < 0) break
    out += s.slice(i, at)
    const end = closeBraces(s, at)
    if (end < 0) {
      i = at + 2
      continue
    }
    out += expandTemplate(expandTemplates(s.slice(at + 2, end - 2)))
    i = end
  }
  return (out + s.slice(i)).replace(/\}\}/g, '')
}

/** The index just past the `]]` that closes the `[[` at `at` (captions nest links), or -1. */
function closeBrackets(s: string, at: number): number {
  let depth = 0
  for (let i = at; i < s.length - 1; i++) {
    const two = s.slice(i, i + 2)
    if (two === '[[') depth++
    else if (two === ']]') depth--
    else continue
    i++
    if (depth === 0) return i + 1
  }
  return -1
}

const MEDIA = /^\[\[\s*(?:file|image|media|category)\s*:/i

/** `[[File:...]]`, `[[Image:...]]` and `[[Category:...]]` left out (a `[[:Category:X]]` is a link and stays). */
export function dropMedia(s: string): string {
  let out = ''
  let i = 0
  for (;;) {
    const at = s.indexOf('[[', i)
    if (at < 0) break
    const end = MEDIA.test(s.slice(at, at + 40)) ? closeBrackets(s, at) : -1
    out += s.slice(i, end < 0 ? at + 2 : at)
    i = end < 0 ? at + 2 : end
  }
  return out + s.slice(i)
}

/** Lines that start with `: ` for a `<blockquote>`'s text. */
const quoteLines = (inner: string): string => `\n\n${inner.split('\n').filter((l) => l.trim() !== '').map((l) => `: ${l.trim()}`).join('\n')}\n\n`

/** HTML tables, lists and block boxes as the wiki's own lines. */
export function htmlBlocks(s: string): string {
  return s
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote\s*>/gi, (_m, inner: string) => quoteLines(inner))
    .replace(/<ol\b[^>]*>([\s\S]*?)<\/ol\s*>/gi, (_m, inner: string) => `\n${inner.replace(/<li\b[^>]*>/gi, '\n# ')}\n`)
    .replace(/<li\b[^>]*>/gi, '\n* ')
    .replace(/<\/li\s*>|<\/?ul\b[^>]*>|<\/?ol\b[^>]*>/gi, '\n')
    .replace(/<table\b[^>]*>/gi, '\n{|\n')
    .replace(/<\/table\s*>/gi, '\n|}\n')
    .replace(/<tr\b[^>]*>/gi, '\n|-\n')
    .replace(/<caption\b[^>]*>/gi, '\n|+ ')
    .replace(/<th\b[^>]*>/gi, '\n! ')
    .replace(/<td\b[^>]*>/gi, '\n| ')
    .replace(/<\/(?:tr|td|th|caption)\s*>|<\/?(?:tbody|thead|tfoot)\b[^>]*>/gi, '')
    .replace(/<\/?(?:div|center|p)\b[^>]*>/gi, '\n\n')
}

/** What the wiki keeps out of a page view, or shows only in its own boxes. */
function dropHidden(s: string): string {
  return s
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<nowiki\s*\/>/gi, '')
    .replace(/<nowiki>([\s\S]*?)<\/nowiki>/gi, (_m, inner: string) => protectLiteral(inner))
    .replace(/<includeonly>[\s\S]*?(?:<\/includeonly>|$)/gi, '')
    .replace(/<ref\b[^>/]*\/>|<ref\b[^>]*>[\s\S]*?<\/ref\s*>|<references\s*\/?>/gi, '')
    .replace(/<gallery\b[^>]*>[\s\S]*?(?:<\/gallery\s*>|$)/gi, '')
    .replace(/<\/?(?:noinclude|onlyinclude|pre)\b[^>]*>/gi, '')
    .replace(/__[A-Z]+__/g, '')
}

/** A table whose opening line matches `skip` left out, its nested tables with it. One left open ends at
 *  the next heading, so a missing `|}` never takes the rest of the page with it. */
export function dropTables(s: string, skip: RegExp | undefined): string {
  if (skip === undefined) return s
  const lines = s.split('\n')
  const out: string[] = []
  let depth = 0
  for (const line of lines) {
    const t = line.trim()
    if (depth > 0 && t.startsWith('==')) depth = 0
    if (depth === 0 && t.startsWith('{|') && skip.test(t)) depth = 1
    else if (depth > 0 && t.startsWith('{|')) depth++
    else if (depth > 0 && t.startsWith('|}')) depth--
    else if (depth === 0) out.push(line)
  }
  return out.join('\n')
}

/** The page's own checkbox list (`{{CheckboxList}}` ... `{{End}}`: the wiki draws its lines as boxes to tick)
 *  kept as a line of one private-use character each, open and close, which every later pass leaves alone,
 *  so the block reader can mark what lies between (WikiBlock `check`). Outside the literal stand-ins' range. */
export const CHECK_OPEN = ''
export const CHECK_CLOSE = ''

function checkMarks(s: string): string {
  return s.replace(/\{\{\s*checkbox\s*list\s*\}\}/gi, `\n${CHECK_OPEN}\n`).replace(/\{\{\s*end\s*\}\}/gi, `\n${CHECK_CLOSE}\n`)
}

/** The page's text as the block reader takes it (header comment above). Idempotent. */
export function wikiTextSource(text: string, opts: WikiTextOptions = {}): string {
  const s = checkMarks(dropHidden(text.replace(/\r\n?/g, '\n')))
  return dropTables(htmlBlocks(dropMedia(expandTemplates(s))), opts.skipTable)
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
