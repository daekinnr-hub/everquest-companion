/**
 * Layout guards a spec runs on an open screen (owner, 2026-12-12/13, Best in slot):
 *
 *  - `expectAlignedCards`: a card grid (lib/AlignedGrid.tsx) stands in aligned rows, and an open card pushes only its
 *    own column down ("ewwww ugly" / "no longer aligned" on staggered tops; "some sort of stretch panel grid").
 *  - `expectNamesOnOneLine`: Best in slot's item names sit on one line beside their icon, score and buttons.
 *  - `expectNoSidewaysScroll`: the page and its scrollers never scroll sideways (a wide window showed the Best in
 *    slot page shifted left, "EST BY TIER"); a failure names the elements that stick out past the scroller.
 *  - `expectNoForcedSidewaysScroll`: nothing in or around a root can be scrolled sideways even with no scrollbar
 *    (`scrollLeft` set on each box, `overflow: hidden` ones too: a drag-select scrolls those).
 *
 * The page does no named helpers (tsx's keepNames adds `__name()`, which the page lacks; WORKFLOW.md, e2e traps).
 */
import type { Page } from 'playwright-core'
import { check } from './appHarness.mjs'

export interface CardBox {
  key: string
  left: number
  top: number
  height: number
  /** px the drawn card (the item's first child) is shorter than its grid item: 0 when it fills it */
  short: number
}

/** Every item of the card grid under `root` (lib/AlignedGrid.tsx, `[data-grid-item]`), in DOM order. */
export function cardBoxes(page: Page, root: string): Promise<CardBox[]> {
  return page.evaluate((root) => {
    const out: { key: string; left: number; top: number; height: number; short: number }[] = []
    for (const r of Array.from(document.querySelectorAll(root))) {
      for (const el of Array.from(r.querySelectorAll<HTMLElement>('[data-grid-item]'))) {
        const box = el.getBoundingClientRect()
        if (box.width === 0) continue
        const kid = el.firstElementChild?.getBoundingClientRect()
        out.push({ key: el.getAttribute('data-grid-item') ?? '', left: Math.round(box.left), top: box.top, height: box.height, short: kid === undefined ? 0 : box.height - kid.height })
      }
    }
    return out
  }, root)
}

interface RowFaults {
  level: string[]
  tall: string[]
  pushed: number[]
  /** px the open card reaches past its row (null: none open, or alone in its row) */
  hang: number | null
}

/** Row by row: tops off the row's level, cards not as tall as the row, and how far each card under `at` was pushed. */
function rowFaults(boxes: readonly CardBox[], cols: number, at: number): RowFaults {
  const down = (i: number): boolean => at >= 0 && i > at && i % cols === at % cols
  const out: RowFaults = { level: [], tall: [], pushed: [], hang: null }
  for (let start = 0; start < boxes.length; start += cols) {
    const row = boxes.slice(start, start + cols).map((b, j) => ({ b, i: start + j }))
    const still = row.filter((x) => !down(x.i))
    const top = still.length > 0 ? still[0].b.top : 0
    for (const x of still) if (Math.abs(x.b.top - top) > 1) out.level.push(`${x.b.key} ${(x.b.top - top).toFixed(1)}px`)
    const shut = row.filter((x) => x.i !== at)
    const height = shut.length > 0 ? shut[0].b.height : 0
    for (const x of shut) if (Math.abs(x.b.height - height) > 1) out.tall.push(`${x.b.key} ${(x.b.height - height).toFixed(1)}px`)
    if (shut.length > 0 && row.some((x) => x.i === at)) out.hang = boxes[at].height - height
    // A row of only pushed cards (the last, short row) has no level of its own to measure from: the spec compares those with the closed grid.
    if (still.length > 0) out.pushed.push(...row.filter((x) => down(x.i)).map((x) => x.b.top - top))
  }
  return out
}

/**
 * The cards stand in aligned rows (owner, 2026-12-13, on staggered card tops: "ewwww ugly", "no longer aligned"): in
 * each row every card's top is level (1 px) and every card is as tall as the row, its drawn card filling it. With
 * `open` (a card's key), that card grows and only the cards under it in its column move down, all by the same px it
 * reaches past its row; no other card stretches (2026-12-12: "some sort of stretch panel grid").
 */
export async function expectAlignedCards(page: Page, root: string, label: string, opts: { open?: string } = {}): Promise<CardBox[]> {
  const boxes = await cardBoxes(page, root)
  const lefts = [...new Set(boxes.map((b) => b.left))].sort((x, y) => x - y)
  const cols = Math.max(1, lefts.length)
  const order = boxes.filter((b, i) => lefts.indexOf(b.left) !== i % cols).map((b) => b.key)
  check(`[${label}] the cards fill the rows in order`, boxes.length > 0 && order.length === 0, order.length === 0 ? `${String(boxes.length)} cards, ${String(cols)} columns` : order.join(' '))
  const open = opts.open ?? ''
  const at = open === '' ? -1 : boxes.findIndex((b) => b.key === open)
  if (open !== '') check(`[${label}] the open card ${open} is drawn`, at >= 0)
  const f = rowFaults(boxes, cols, at)
  check(`[${label}] card tops are level in every row`, f.level.length === 0, f.level.join('; '))
  check(`[${label}] every card is as tall as its row${at >= 0 ? `, ${open} aside` : ''}`, f.tall.length === 0, f.tall.join('; '))
  const hollow = boxes.filter((b) => Math.abs(b.short) > 1).map((b) => `${b.key} ${b.short.toFixed(1)}px`)
  check(`[${label}] each drawn card fills its place`, hollow.length === 0, hollow.join('; '))
  if (f.hang !== null) {
    const h = f.hang
    const off = f.pushed.filter((p) => Math.abs(p - Math.max(0, h)) > 1)
    check(`[${label}] the cards under ${open} move down by what it reaches past its row (${h.toFixed(0)} px), and only those`, h >= -1 && off.length === 0, f.pushed.map((p) => p.toFixed(1)).join(' '))
  }
  return boxes
}

/**
 * Every item name in a card's item line and in its Next best rows (`bis-cell-item`, `bis-next-name-text`) sits on one
 * line beside its icon, score and buttons (owner, 2026-12-13, "Enchanted / Dwarven Plate / Helm": "it's like the panel
 * doesn't realize the 2 icons are inside it"). A name wider than `cap` px may wrap at its spaces. A Next best name never
 * wraps (it ellipsises), so for it "on one line" means drawn whole: not cut short by the ellipsis (2026-12-16, names
 * with their Raid chip wrapped to three lines). The name alone is judged: its marks and place chip are smaller type on
 * the same line, whose boxes start at another height.
 */
export async function expectNamesOnOneLine(page: Page, root: string, label: string, cap = 260): Promise<{ seen: number; widest: string; px: number }> {
  const r = await page.evaluate(
    ({ root, cap }) => {
      const els = Array.from(document.querySelectorAll<HTMLElement>(`${root} [data-testid="bis-cell-item"], ${root} [data-testid="bis-next-name-text"]`))
      const ctx = document.createElement('canvas').getContext('2d')
      const bad: string[] = []
      let seen = 0
      let widest = ''
      let px = 0
      for (const el of els) {
        if (el.getBoundingClientRect().width === 0) continue
        seen++
        const cs = getComputedStyle(el)
        const text = (el.textContent ?? '').trim()
        if (ctx !== null) {
          ctx.font = cs.font
          const w = ctx.measureText(text).width + text.length * (parseFloat(cs.letterSpacing) || 0)
          if (w > px) {
            px = w
            widest = text
          }
          if (w > cap) continue
        }
        const range = document.createRange()
        range.selectNodeContents(el)
        const lines = new Set(Array.from(range.getClientRects()).filter((q) => q.width > 0).map((q) => Math.round(q.top)))
        if (lines.size > 1) bad.push(`${text} (${String(lines.size)} lines, ${String(Math.round(el.getBoundingClientRect().width))} px)`)
        else if (el.scrollWidth > el.clientWidth + 1) bad.push(`${text} (cut short: ${String(el.scrollWidth)} px in ${String(el.clientWidth)} px)`)
      }
      return { bad, seen, widest, px }
    },
    { root, cap }
  )
  check(`[${label}] every item name sits on one line`, r.seen > 0 && r.bad.length === 0, r.bad.length === 0 ? `${String(r.seen)} names` : r.bad.join('; '))
  return { seen: r.seen, widest: r.widest, px: r.px }
}

/** The document, the app's content scroller and each `roots` scroller scroll no further sideways than they are wide. */
export async function expectNoSidewaysScroll(page: Page, roots: readonly string[], label: string): Promise<void> {
  const found = await page.evaluate((roots) => {
    const els: { name: string; el: Element | null }[] = [
      { name: 'document', el: document.scrollingElement },
      { name: 'app-content', el: document.querySelector('[data-testid="app-content"]') },
      ...roots.map((q) => ({ name: q, el: document.querySelector(q) }))
    ]
    return els
      .filter((s) => s.el !== null)
      .map((s) => {
        const el = s.el as Element
        const over = el.scrollWidth - el.clientWidth
        const edge = el.getBoundingClientRect().right
        const out: string[] = []
        if (over > 1) {
          for (const k of Array.from(el.querySelectorAll<HTMLElement>('*'))) {
            const r = k.getBoundingClientRect()
            if (r.width === 0 || r.right <= edge + 1) continue
            const kidsOut = Array.from(k.children).some((c) => c.getBoundingClientRect().right > edge + 1)
            if (kidsOut) continue
            const id = k.closest('[data-testid]')?.getAttribute('data-testid') ?? ''
            out.push(`${k.tagName.toLowerCase()}${id === '' ? '' : ` in ${id}`} "${(k.textContent ?? '').trim().slice(0, 30)}" +${String(Math.round(r.right - edge))}px`)
            if (out.length >= 6) break
          }
        }
        return { name: s.name, over, out }
      })
  }, roots)
  for (const f of found) check(`[${label}] ${f.name} does not scroll sideways`, f.over <= 1, f.over <= 1 ? '' : `${String(f.over)}px over: ${f.out.join('; ')}`)
}

/**
 * Nothing under `root`, and none of its ancestors, can be scrolled sideways at all (owner, 2026-12-13: text
 * drag-selected in a Best in slot card). A box with `overflow: hidden` shows no scrollbar but a drag-select, a focus
 * or `scrollIntoView` still scrolls it, so this sets `scrollLeft` far right on `root`, each ancestor up to the
 * document, and each box inside `root` 100 px or wider with `overflow-x: hidden` (a Switch's 40 px track scrolls its
 * own thumb), names every one that moved, and puts each back. A box inside `root` that scrolls with its own scrollbar
 * (`auto`, a wide table's box under the tables ruling) is meant to, and is left out.
 */
export async function expectNoForcedSidewaysScroll(page: Page, root: string, label: string): Promise<void> {
  const moved = await page.evaluate((q) => {
    const top = document.querySelector<HTMLElement>(q)
    if (top === null) return [`${q} missing`]
    const boxes: HTMLElement[] = []
    for (let p: HTMLElement | null = top; p !== null; p = p.parentElement) boxes.push(p)
    boxes.push(...Array.from(top.querySelectorAll<HTMLElement>('*')).filter((el) => el.clientWidth >= 100 && getComputedStyle(el).overflowX === 'hidden'))
    const out: string[] = []
    for (const el of boxes) {
      const was = el.scrollLeft
      el.scrollLeft = 99_999
      if (el.scrollLeft > was) out.push(`${el.tagName.toLowerCase()}${el.getAttribute('data-testid') === null ? '' : ` ${el.getAttribute('data-testid') ?? ''}`} (overflow-x ${getComputedStyle(el).overflowX}) moves ${String(el.scrollLeft - was)} px`)
      el.scrollLeft = was
    }
    return out
  }, root)
  check(`[${label}] nothing in or around ${root} can be scrolled sideways`, moved.length === 0, moved.join('; '))
}
