/**
 * THE "$" ON A CARD (owner, 2026-12-14: "can we add a dollar sign to indicate the item is purchaseable from bazaar or
 * other players and dropable?"): the steps bis-sheet.e2e.mts runs, kept here so the spec stays under the size ceiling.
 * What is proven is the wiring: a pick players can trade that a mob drops carries the "$" chip, and its hover says what
 * it means. The rule itself (No Trade, Attunable, drops) is unit-tested over the real item data (tests/itemTrade.test.mts).
 */
import type { Page } from 'playwright-core'
import { check, settle } from './appHarness.mjs'

const PICK_DOLLAR = '[data-testid="bis-cell"] [data-testid="bis-tradeable"]'

/** At least one card's pick carries the "$" chip, and its hover reads as the rule's own sentence. */
export async function stepTradeable(page: Page): Promise<void> {
  const said = await settle(
    () => page.evaluate((q) => [...document.querySelectorAll(q)].map((el) => `${el.closest('[data-testid="bis-cell"]')?.getAttribute('data-cell') ?? '?'}: ${el.getAttribute('title') ?? ''}`), PICK_DOLLAR),
    (list) => list.length > 0,
    { timeoutMs: 15_000 }
  )
  check('a tradeable pick a mob drops carries the "$" chip', said.length > 0, said.slice(0, 3).join(' | '))
  check('…and its hover says it can be bought from other players or the Bazaar', said.length > 0 && said.every((s) => s.includes('$ Tradeable: drops from mobs and can be bought from other players or the Bazaar')), said[0] ?? 'none')
}
