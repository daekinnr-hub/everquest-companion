/**
 * NO WORD IS EVER BROKEN ACROSS LINES (owner, 2026-12-12, on a Best in slot card whose Next best names
 * broke letter by letter, "Shiss / ar / Fangs": "we need to make sure this type of thing NEVER happens
 * again!").
 *
 * The class of bug: a text column squeezed to a few characters by its row (`flex: 1, minWidth: 0`)
 * with `overflowWrap: 'anywhere'` (or `wordBreak: 'break-all'`) breaks words mid-word instead of
 * at spaces. This guard asks the page itself: for every visible text node under a root, every word
 * (two or more letters; split on whitespace, hyphens, slashes and explicit break points) is put in
 * a DOM Range, and its line boxes (`getClientRects`) must all sit on one line. Any word drawn on two
 * lines is reported with its element's `data-testid` path.
 *
 * A hyphen is a break point for words, but not inside a token that must read whole: a date or a number
 * pair (`2026-11-28`, `p25-p75`: every part holds a digit) and a hyphenated label in capitals
 * (`TURN-INS`, written in capitals or drawn so by `text-transform: uppercase`). Those are judged as one
 * word too (2026-12-12: "copy of 2026-" / "11-28" and "RESET TURN-" / "INS" passed the guard).
 *
 * A word is measured from its first letter or digit to its last, so a break between punctuation marks is not a
 * broken word (Chromium breaks `("` / `(Tailoring` in What's new; "Tailoring" is whole). Every word under the root
 * is judged: no cap (a 30,000-word cap left most of What's new unjudged).
 * `viewportOnly` judges only text drawn inside the window, for a screen too long to judge whole.
 *
 * Not judged: monospace text (file paths, log lines, the macro text, where `break-all` is the
 * point), and a long path or URL-like word (one containing `/ \ : .` and over 25 characters).
 *
 * The page does no named helpers: the test loader wraps them in `__name`, which the page does not
 * have (BRANCH_NOTES, e2e traps). Run from any spec that has a screen open:
 * `await expectNoBrokenWords(page, '[data-testid="bis-view"]', 'Best in slot cards')`.
 */
import type { Page } from 'playwright-core'
import { check } from './appHarness.mjs'

export interface BrokenWord {
  word: string
  /** the nearest `data-testid` up the tree, with the element's tag: `bis-next-row > span` */
  where: string
  /** how many lines the word was drawn on */
  lines: number
}

export interface BrokenWordOpts {
  /** the most words to judge; default every word */
  maxWords?: number
  /** judge only text whose element is drawn inside the window; default false (the whole root) */
  viewportOnly?: boolean
  /** vertical slack between two line boxes of one line, px; default 2 */
  slack?: number
}

/** A word: a run between spaces, hyphens and dashes, slashes, zero-width spaces and soft hyphens (all real break points). */
const WORD = '[^\\s\\-\\u2010-\\u2014/\\u200b\\u00ad]+'
/** A hyphenated token (`2026-11-28`, `p25-p75`, `TURN-INS`); the page keeps the ones that must read whole. */
const JOINED = '[\\p{L}\\p{N}]+(?:[\\-\\u2010\\u2011][\\p{L}\\p{N}]+)+'
/** Fonts whose text is a path, a log line or code, where breaking anywhere is the point. */
const MONO = 'monospace|consolas|cascadia mono|courier|menlo'

interface Seen {
  word: string
  where: string
  tops: number[]
}

/** How many lines a word's line boxes sit on, boxes within `slack` px of each other counted as one. */
export function linesOf(tops: readonly number[], slack: number): number {
  const sorted = [...tops].sort((a, b) => a - b)
  return sorted.reduce((n, t, i) => (i > 0 && t - sorted[i - 1] > slack ? n + 1 : n), 1)
}

/** Does a hyphenated token read as one word: every part a number (a date, `p25-p75`), or a label in capitals. */
export function mustReadWhole(token: string, drawnInCaps: boolean): boolean {
  const parts = token.split(/[-‐‑]/)
  if (parts.length < 2) return false
  return parts.every((p) => /\d/.test(p)) || parts.every((p) => /^\p{Lu}{2,}$/u.test(p)) || (drawnInCaps && parts.every((p) => /^\p{L}{2,}$/u.test(p)))
}

interface Candidate {
  word: string
  where: string
  tops: number[]
  /** a hyphenated token, judged by `mustReadWhole` here */
  joined: boolean
  caps: boolean
}

/**
 * Every word under `root` (all its matches) with its line boxes, when it has more than one. The page only reads
 * (no named helpers: the test loader wraps them in `__name`); the judging is `linesOf` and `mustReadWhole`, here.
 */
async function wordBoxes(page: Page, root: string, maxWords: number, viewportOnly: boolean): Promise<{ judged: number; seen: Seen[] }> {
  const { judged, seen } = await page.evaluate(
    ({ root, maxWords, viewportOnly, wordRe, joinedRe, monoRe }) => {
      const nodes: Text[] = []
      for (const top of Array.from(document.querySelectorAll(root))) {
        const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT)
        for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) nodes.push(n as Text)
      }
      const mono = new RegExp(monoRe)
      const judged = nodes.filter((n) => {
        const el = n.parentElement
        if (el === null || (n.nodeValue ?? '').trim().length < 2 || el.getClientRects().length === 0) return false
        if (viewportOnly) {
          const r = el.getBoundingClientRect()
          if (r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) return false
        }
        const s = getComputedStyle(el)
        return s.visibility !== 'hidden' && !mono.test(s.fontFamily.toLowerCase())
      })
      const words = judged
        .flatMap((n) => {
          const text = n.nodeValue ?? ''
          const caps = n.parentElement !== null && getComputedStyle(n.parentElement).textTransform === 'uppercase'
          // a word is judged from its first letter or digit to its last: a line may break between `"` and `(`
          // (What's new's `("(Tailoring Supplies)")`), which breaks no word
          const plain = Array.from(text.matchAll(new RegExp(wordRe, 'g')))
            .map((m) => {
              const lead = m[0].length - m[0].replace(/^[^\p{L}\p{N}]+/u, '').length
              return { n, at: (m.index ?? 0) + lead, word: m[0].slice(lead).replace(/[^\p{L}\p{N}]+$/u, ''), joined: false, caps }
            })
            .filter((w) => (w.word.match(/\p{L}/gu) ?? []).length >= 2 && !(w.word.length > 25 && /[\\:.]/.test(w.word)))
          const joined = Array.from(text.matchAll(new RegExp(joinedRe, 'gu'))).map((m) => ({ n, at: m.index ?? 0, word: m[0], joined: true, caps }))
          return [...plain, ...joined]
        })
        .slice(0, maxWords)
      const seen = words
        .map((w) => {
          const range = document.createRange()
          range.setStart(w.n, w.at)
          range.setEnd(w.n, w.at + w.word.length)
          const tops = Array.from(range.getClientRects()).filter((r) => r.width >= 1 && r.height >= 1).map((r) => r.top)
          const el = w.n.parentElement
          const tagged = el?.closest('[data-testid]') ?? null
          const id = tagged?.getAttribute('data-testid') ?? '(no testid)'
          return { word: w.word, where: tagged === el ? id : `${id} > ${el?.tagName.toLowerCase() ?? '?'}`, tops, joined: w.joined, caps: w.caps }
        })
        .filter((w) => w.tops.length > 1)
      return { judged: words.length, seen }
    },
    { root, maxWords, viewportOnly, wordRe: WORD, joinedRe: JOINED, monoRe: MONO }
  )
  const kept = (seen as Candidate[]).filter((w) => !w.joined || mustReadWhole(w.word, w.caps))
  return { judged, seen: kept.map((w) => ({ word: w.word, where: w.where, tops: w.tops })) }
}

/** Every word under `root` (all its matches) drawn on more than one line, and how many words were judged. */
export async function findBrokenWords(page: Page, root: string, opts: BrokenWordOpts = {}): Promise<{ judged: number; broken: BrokenWord[] }> {
  const slack = opts.slack ?? 2
  const { judged, seen } = await wordBoxes(page, root, opts.maxWords ?? Number.MAX_SAFE_INTEGER, opts.viewportOnly === true)
  return { judged, broken: seen.map((w) => ({ word: w.word, where: w.where, lines: linesOf(w.tops, slack) })).filter((w) => w.lines > 1) }
}

/**
 * A check that no word under `root` breaks across lines; the broken ones go in the failure's detail. A root with no
 * words at all fails too: a guard that judged nothing proves nothing.
 */
export async function expectNoBrokenWords(page: Page, root: string, label: string, opts: BrokenWordOpts = {}): Promise<BrokenWord[]> {
  const { judged, broken } = await findBrokenWords(page, root, opts)
  const listed = broken.slice(0, 12).map((b) => `"${b.word}" in ${b.where} (${String(b.lines)} lines)`)
  const more = broken.length > 12 ? [`${String(broken.length - 12)} more`] : []
  const detail = broken.length === 0 ? `${String(judged)} words judged` : [...listed, ...more].join('; ')
  check(`[${label}] no word breaks across lines`, judged > 0 && broken.length === 0, detail)
  return broken
}

/**
 * Every match of `selector` is drawn whole across: nothing that clips it (a card, a scroller, the window) cuts its left
 * or right side, no box around it scrolls sideways, and a text box shows its whole text. A box that ends its text in dots
 * (`text-overflow: ellipsis`) cuts inside its padding, so it is judged there. Asked of the few things a screen must never
 * lose at a narrow width (2026-12-16: Motes' "How many", the spell set's name and the Auction House ledger at 900 px).
 */
export async function expectShownWhole(page: Page, selector: string, label: string): Promise<void> {
  const { n, cut } = await page.evaluate((sel) => {
    const els = Array.from(document.querySelectorAll(sel))
    const cut = els.flatMap((el) => {
      const r = el.getBoundingClientRect()
      const name = `${el.getAttribute('data-testid') ?? el.tagName.toLowerCase()} "${(el instanceof HTMLInputElement ? el.value : (el.textContent ?? '')).slice(0, 24)}"`
      if (r.width < 1) return [`${name} is not drawn`]
      const why: string[] = []
      if (Math.max(-r.left, r.right - window.innerWidth) > 1) why.push(`${name} is past the window`)
      if (el instanceof HTMLInputElement && el.scrollWidth > el.clientWidth + 1) why.push(`${name} shows ${String(el.clientWidth)} of ${String(el.scrollWidth)} px`)
      // every box around it that clips or scrolls (no named helper in here: the loader wraps one in `__name`)
      for (const p of Array.from(document.querySelectorAll('*')).filter((b) => b !== el && b.contains(el) && getComputedStyle(b).overflowX !== 'visible')) {
        const b = p.getBoundingClientRect()
        const where = p.getAttribute('data-testid') ?? p.tagName.toLowerCase()
        if (Math.max(b.left - r.left, r.right - b.right) > 1) why.push(`${name} is cut by ${where}`)
        if (p.scrollWidth > p.clientWidth + 1) why.push(`${where} scrolls sideways`)
      }
      const dots = Array.from(document.querySelectorAll('*')).filter((b) => b !== el && b.contains(el) && getComputedStyle(b).textOverflow === 'ellipsis')
      const ends = dots.filter((p) => {
        const s = getComputedStyle(p)
        const b = p.getBoundingClientRect()
        return Math.max(b.left + parseFloat(s.paddingLeft) - r.left, r.right - b.right + parseFloat(s.paddingRight)) > 0.5
      })
      return [...why, ...ends.map((p) => `${name} ends in dots in ${p.getAttribute('data-testid') ?? p.tagName.toLowerCase()}`)]
    })
    return { n: els.length, cut: [...new Set(cut)] }
  }, selector)
  check(`[${label}] shown whole`, n > 0 && cut.length === 0, cut.length === 0 ? `${String(n)} judged` : cut.slice(0, 6).join('; '))
}
