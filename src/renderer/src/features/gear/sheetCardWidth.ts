// gear/sheetCardWidth.ts: how wide a Best in slot card must be so its item names sit on one line beside their icon,
// score and buttons. Pure; BisParts.tsx `useSheetCardMin` measures in the theme's font and memoises it on the cards.
//
// THE OWNER'S ASK (2026-12-13, names wrapped to two and three lines in a 220 px card, "Enchanted / Dwarven Plate /
// Helm"): "it's like the panel doesn't realize the 2 icons are inside it cause the text to not have enough size".
// So the grid's least card width is the widest line any card draws (its item line, or one of its Next best rows), a
// name counted up to NAME_CAP px (a longer one wraps at its spaces), and never under SHEET_CARD_FLOOR: wider names
// give fewer, wider columns instead of squeezed names.

import type { Measure } from '../../lib/columnFit'

/** The least card width, px, whatever the names (the old flat width). */
export const SHEET_CARD_FLOOR = 220
/** px a name is counted up to; past this it wraps at spaces. */
export const NAME_CAP = 260

/** What one card draws on a line of its own: its item's name, and its Next best rows (name, the worn mark, the "$", the place chip, score). */
export interface CardLines {
  head: readonly string[]
  /**
   * `badge`: the mark after the worn one, the "$" of an item other players can sell (shared/itemTrade.ts); `place`: the
   * item's place chip's word after it (`Raid`, `Dungeon Crawl`: lib/PlaceChips.tsx)
   */
  rows: readonly { name: string; mark?: string; badge?: string; place?: string; score: string }[]
  /** the icon buttons beside each name: 2 (wish list, exclude), 3 with the lock (the Gear tab's sheet) */
  buttons?: number
}

/**
 * The pieces around the text, px (BisParts.tsx): the card's border and padding (1 + 8, or 2 + 7 amber, a side), the
 * 22 px icon, the 16 px icon buttons with 2 px padding, the rows' 6 px spacing, the mark's 4 px margin; MUI's
 * letter spacing (body2 0.01071em, caption 0.03333em); a little slack for the canvas's rounding.
 */
const CARD_SIDES = 18
const ICON = 22
const BUTTON = 20
const SPACE = 6
const MARK_GAP = 4
const SLACK = 4
const HEAD = { size: 14, weight: 600, ls: 0.01071 }
const ROW = { size: 12, weight: 400, ls: 0.03333 }
const MARK = { size: 12, weight: 700, ls: 0.03333 }
/** The place chip (lib/PlaceChips.tsx): 9 px text with the caption's letter spacing, 3 px padding and a 1 px border a side, 4 px before it. */
const PLACE = { size: 9, weight: 400, ls: 0.0444 }
const PLACE_BOX = 2 * 3 + 2 * 1 + MARK_GAP

const width = (measure: Measure, text: string, f: { size: number; weight: number; ls: number }): number => measure(text, f.size, f.weight) + text.length * f.size * f.ls

/** The least card width, px, for these cards. */
export function sheetCardMin(cards: readonly CardLines[], measure: Measure): number {
  let need = 0
  for (const c of cards) {
    const buttons = (c.buttons ?? 2) * (SPACE + BUTTON)
    for (const name of c.head) {
      const text = Math.min(NAME_CAP, width(measure, name, HEAD))
      need = Math.max(need, ICON + SPACE + text + buttons)
    }
    for (const r of c.rows) {
      const mark = r.mark === undefined ? 0 : MARK_GAP + width(measure, r.mark, MARK)
      const badge = r.badge === undefined ? 0 : MARK_GAP + width(measure, r.badge, MARK)
      const place = r.place === undefined ? 0 : PLACE_BOX + width(measure, r.place, PLACE)
      const text = Math.min(NAME_CAP, width(measure, r.name, ROW) + mark + badge + place)
      need = Math.max(need, ICON + SPACE + text + SPACE + width(measure, r.score, ROW) + buttons)
    }
  }
  return Math.max(SHEET_CARD_FLOOR, Math.ceil(need + CARD_SIDES + SLACK))
}
