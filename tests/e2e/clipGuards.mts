/**
 * NO TABLE TEXT IS CUT WITHOUT A WAY TO READ IT, AND NO COLUMN IS SQUEEZED TO A WORD A LINE (owner, 2026-12-12,
 * after a visual review found "ADD" drawn as "ADI", "Level" as "Leve", headers on three lines and pet names
 * one word a line: "just allow things to increase to maximums if they need to (set some max)").
 *
 * The tables now fit their columns to their content (`src/renderer/src/lib/columnFit.ts`). These guards ask
 * the drawn page whether that held, under a root:
 *
 *   - CLIPPED: a box that hides its overflow (`overflow-x: hidden | clip`) and has text wider than itself
 *     (`scrollWidth > clientWidth`), with no `title`, `aria-label` or `data-hover-card` (a hover card that
 *     states it whole, as the Gear row's compare card does) on it, inside it or on an ancestor up to the
 *     root, so its full words are nowhere to read. A scroller (`auto | scroll`) is not a clip.
 *   - SQUEEZED: a text of two or more words drawn one word a line (as many lines as words), in a header or
 *     body cell: the column was narrower than its longest word pair.
 *
 * Hidden things (no box, `visibility: hidden | collapse`, under `aria-hidden`) are not judged. The page does
 * no named helpers (the test loader wraps them in `__name`, which the page does not have). A root that judged
 * nothing fails: a guard that saw nothing proves nothing.
 */
import type { Page } from 'playwright-core'
import { check } from './appHarness.mjs'

export interface CutText {
  /** the nearest `data-testid` up the tree, with the element's tag */
  where: string
  /** the first words of its text */
  text: string
  /** clipped: px hidden; squeezed: lines drawn */
  by: number
  kind: 'clipped' | 'squeezed'
}

/** Every clipped or squeezed text under `root` (all its matches), and how many boxes were judged. */
export function findCutText(page: Page, root: string): Promise<{ judged: number; cut: CutText[] }> {
  // eslint-disable-next-line complexity -- one page body: no named helper may be split out of it (the file header)
  return page.evaluate((rootSel) => {
    // No named helpers in here (the file header): every check is written out where it is used.
    const cut: { where: string; text: string; by: number; kind: 'clipped' | 'squeezed' }[] = []
    let judged = 0
    const hide = '[aria-hidden="true"]'
    const labelled = '[title]:not([title=""]), [aria-label]:not([aria-label=""]), [data-hover-card]'
    for (const top of Array.from(document.querySelectorAll(rootSel))) {
      for (const el of [top, ...Array.from(top.querySelectorAll('*'))]) {
        if (!(el instanceof HTMLElement) || (el.textContent ?? '').trim() === '') continue
        const s = getComputedStyle(el)
        if (s.overflowX !== 'hidden' && s.overflowX !== 'clip') continue
        if (el.closest(hide) !== null || el.getClientRects().length === 0 || s.visibility === 'hidden' || s.visibility === 'collapse') continue
        judged++
        if (el.scrollWidth <= el.clientWidth + 1) continue
        let said = el.matches(labelled) || el.querySelector(labelled) !== null
        for (let up = el.parentElement; !said && up !== null && top.contains(up); up = up.parentElement) said = up.matches(labelled)
        if (said) continue
        const tagged = el.closest('[data-testid]')
        const id = tagged?.getAttribute('data-testid') ?? '(no testid)'
        cut.push({ where: tagged === el ? id : `${id} > ${el.tagName.toLowerCase()}`, text: (el.textContent ?? '').trim().slice(0, 40), by: el.scrollWidth - el.clientWidth, kind: 'clipped' })
      }
      // squeezed: a cell's text of two or more words, drawn one word a line
      const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
        const el = n.parentElement
        const words = (n.nodeValue ?? '').trim().split(/\s+/).filter((w) => w.length > 1)
        if (el === null || words.length < 2 || el.closest('td, th') === null || el.closest(hide) !== null || el.getClientRects().length === 0) continue
        const vis = getComputedStyle(el).visibility
        if (vis === 'hidden' || vis === 'collapse') continue
        const range = document.createRange()
        range.selectNodeContents(n)
        const lines = new Set(Array.from(range.getClientRects()).filter((r) => r.width >= 1).map((r) => Math.round(r.top / 4))).size
        judged++
        if (lines < words.length) continue
        const tagged = el.closest('[data-testid]')
        const id = tagged?.getAttribute('data-testid') ?? '(no testid)'
        cut.push({ where: tagged === el ? id : `${id} > ${el.tagName.toLowerCase()}`, text: words.join(' ').slice(0, 40), by: lines, kind: 'squeezed' })
      }
    }
    return { judged, cut }
  }, root)
}

/** A check that nothing under `root` is clipped unreadably or squeezed to a word a line; the cut ones go in the detail. */
export async function expectNoCutText(page: Page, root: string, label: string): Promise<CutText[]> {
  const { judged, cut } = await findCutText(page, root)
  const listed = cut.slice(0, 10).map((c) => `${c.kind} "${c.text}" in ${c.where} (${String(c.by)}${c.kind === 'clipped' ? 'px' : ' lines'})`)
  const more = cut.length > 10 ? [`${String(cut.length - 10)} more`] : []
  check(`[${label}] no text cut or squeezed`, judged > 0 && cut.length === 0, cut.length === 0 ? `${String(judged)} judged` : [...listed, ...more].join('; '))
  return cut
}
