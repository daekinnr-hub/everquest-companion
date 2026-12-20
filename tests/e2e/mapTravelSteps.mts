/**
 * mapTravelSteps.mts — THE TRAVEL CARD IS A ROW ABOVE THE MAP, AND IT FOLDS (owner, 2026-11-28:
 * "No it should be a row/panel instead above it, they can collapse").
 *
 * Next door to maps.e2e.mts for the reason every *Steps file in this directory exists: the spec
 * sits near the `max-lines` factoring ceiling, and the rule is SPLIT, never ratchet.
 *
 * WIRING ONLY (BRANCH_NOTES.md, "Test hygiene: what e2e checks"). What the card SAYS (the band,
 * the landings, the walk) is unit-tested over `zoneLevels` and `zoneTravel`; what needs a real
 * window is where the row sits and that its fold reaches the map: folding gives the row's height
 * to the map, opening takes it back. That the row's height never moves while its facts arrive is
 * the spec's own anti-bounce recording (JOS-205), which samples the map row from the first paint.
 */
import type { Page } from 'playwright-core'
import { check, note, settleStable } from './appHarness.mjs'

const TRAVEL = '[data-testid="map-travel-card"]'
const TRAVEL_TOGGLE = '[data-testid="map-travel-toggle"]'
const SURFACE = '[data-testid="maps-surface"]'

/** Top and bottom of an element in CSS pixels, or null when it is not in the page. */
function edgesOf(page: Page, sel: string): Promise<{ top: number; bottom: number; hidden: boolean } | null> {
  return page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), hidden: getComputedStyle(el).visibility === 'hidden' }
  }, sel)
}

/** Click the fold and wait until the map row has stopped moving; returns the map's top edge. */
async function foldAndSettle(page: Page): Promise<number | null> {
  await page.click(TRAVEL_TOGGLE, { timeout: 10_000 })
  const map = await settleStable(() => edgesOf(page, SURFACE), { timeoutMs: 5_000 })
  return map?.top ?? null
}

/** The travel row: above the drawn map, not over it, and its fold moves the map's top edge. */
export async function stepTravelRow(page: Page): Promise<void> {
  const card = await edgesOf(page, TRAVEL)
  const map = await edgesOf(page, SURFACE)
  if (card == null || map == null) {
    note('no travel row or no drawn map on this machine — the travel-row check has no subject')
    return
  }
  check(
    'the travel card is a row above the map, not floated over it',
    card.bottom <= map.top,
    `card bottom ${String(card.bottom)} vs map top ${String(map.top)}`
  )
  if (card.hidden) {
    note('nothing is known about this zone’s travel — the row holds its space, hidden, and is not folded')
    return
  }
  const folded = await foldAndSettle(page)
  const opened = await foldAndSettle(page)
  check(
    'folding the travel row gives its height to the map, and opening it takes it back',
    folded != null && opened != null && folded !== map.top && opened === map.top,
    `map top ${String(map.top)} → folded ${String(folded)} → opened ${String(opened)}`
  )
  // One hover per name (owner, 2026-12-14: "Tolan's Darkwood Breastplate (you hold it)" drew as a browser tooltip
  // over the item's own card): the item chip carries no native title, and a caster pill, whose levels wear spell
  // cards, an EMPTY one (it also stops the route line's title from drawing over those cards).
  const titles = await page.evaluate(() => [...document.querySelectorAll('[data-testid="map-travel-items"]')].map((e) => e.getAttribute('title')))
  if (titles.length === 0) note('no item port lands near this zone — the item chip title check has no subject')
  else check('an item port chip carries no native title over its item card', titles.every((t) => t === null), `titles: ${titles.join(' | ')}`)
  const pills = await page.evaluate(() => [...document.querySelectorAll('[data-testid="map-travel-card"] [data-testid="map-travel-caster"]')].map((e) => e.getAttribute('title')))
  if (pills.length === 0) note('no caster port lands near this zone — the caster pill title check has no subject')
  else check('a caster pill draws no browser tooltip over its levels` spell cards', pills.every((t) => t === ''), `titles: ${pills.join(' | ')}`)
}
