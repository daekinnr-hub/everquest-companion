// THE "Split pets" TOGGLE on the Combat tab's meter (owner, 2026-12-14: "automatically roll all pets
// owned by a player up into 1, with an option/button/toggle to split pets to separate lines";
// requirements/meter-pet-split.md), walked with a mouse.
//
// It runs after the pet steps because only they leave a live fight with a pet of yours in it, and
// after stepPetsTogether, which leaves the layout on Inside its owner's bar (merged).
//
// WIRING ONLY (BRANCH_NOTES "Test hygiene: what e2e checks"): the button writes the one layout key,
// its pressed state follows, and the meter it sits on redraws: split, each pet of yours has a line of
// its own under you; merged, none has. Which pets merge into whom, the sums and the DPS time rules
// are tests/meterPetsMerged.test.mts; the hook's path is tests/petSplitToggle.test.mts.

import type { Page } from 'playwright-core'
import { check, note, settle, snapshot } from './appHarness.mjs'
import { meterRows } from './drill.mjs'

const TOGGLE = '[data-testid="meter-pet-split"]'
const KEY = 'eq.combat.petLayout'
/** A merged list's rows, and a split one's lines (the "With its owner" layout). */
const LINES = '[data-testid="meter-body"] [data-testid="meter-row"], [data-testid="meter-body"] [data-testid="meter-group-line"]'

function layout(page: Page): Promise<string | null> {
  return page.evaluate((k) => localStorage.getItem(k), KEY)
}

function pressed(page: Page): Promise<string | null> {
  return page.getAttribute(TOGGLE, 'aria-pressed')
}

/** How many of the meter's lines are one of these pets on its own (a retired pet's later swings are
 *  nobody's, so a row may name it as `Pet (X) - owner unknown`: that row is not the pet's line). */
async function petLines(page: Page, names: string[]): Promise<number> {
  const lines = await page.$$eval(LINES, (els) => els.map((e) => ((e as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim()))
  return lines.filter((t) => !t.includes('owner unknown') && names.some((n) => t.includes(n))).length
}

export async function stepPetSplit(page: Page): Promise<void> {
  await meterRows(page)
  const pets = (await snapshot(page)).selected?.entities.filter((e) => e.kind === 'pet').map((e) => e.name) ?? []
  if (pets.length === 0) {
    note('the selected fight has no pet of yours; the Split pets toggle is not asserted')
    return
  }
  const before = await layout(page)
  const off = await pressed(page)
  if (!check('the meter carries the Split pets toggle, unpressed while pets ride inside their owner', off === 'false', `${String(off)}, layout ${String(before)}`)) return
  check('merged: no pet of yours has a line of its own', (await petLines(page, pets)) === 0, pets.join(', '))

  await page.click(TOGGLE, { timeout: 15_000 })
  const split = await settle(() => layout(page), (v) => v === 'grouped', { timeoutMs: 8_000 })
  check('a press splits the pets: the layout key reads With its owner', split === 'grouped', String(split))
  check('…the toggle reads pressed', (await settle(() => pressed(page), (v) => v === 'true', { timeoutMs: 8_000 })) === 'true')
  const shown = await settle(() => petLines(page, pets), (n) => n > 0, { timeoutMs: 10_000 })
  check('…and each pet of yours has a line of its own, under you', shown > 0 && (await page.$$('[data-testid="meter-group-list"]')).length === 1, `${String(shown)} pet line(s)`)

  await page.click(TOGGLE, { timeout: 15_000 })
  const merged = await settle(() => layout(page), (v) => v === 'nested', { timeoutMs: 8_000 })
  check('a second press merges them again', merged === 'nested', String(merged))
  check('…and no pet of yours has a line of its own', (await settle(() => petLines(page, pets), (n) => n === 0, { timeoutMs: 10_000 })) === 0)
}

/**
 * …AND THE SAME TOGGLE ON THE DAMAGE OVERLAY'S TOOLS ROW (unlocked only, beside Fight | Active |
 * Both). A press in the overlay window writes the one layout key, so the main window reads it (one
 * origin, one store), and its pressed state follows; a second press puts the meter back as it was.
 */
export async function stepOverlayPetSplit(main: Page, ov: Page): Promise<void> {
  const button = '[data-testid="overlay-pet-split"]'
  if (!check('the fight overlay\'s tools row carries the Split pets toggle', (await ov.$$(button)).length === 1)) return
  const was = await ov.getAttribute(button, 'aria-pressed')
  const want = was === 'true' ? 'nested' : 'grouped'
  await ov.click(button, { timeout: 15_000 })
  const wrote = await settle(() => layout(main), (v) => v === want, { timeoutMs: 8_000 })
  check('a press in the overlay writes the layout every meter reads', wrote === want, `${String(wrote)}, want ${want}`)
  const flipped = await settle(() => ov.getAttribute(button, 'aria-pressed'), (v) => v !== was, { timeoutMs: 8_000 })
  check('…and the overlay\'s toggle follows', flipped !== was, `${String(was)} -> ${String(flipped)}`)
  await ov.click(button, { timeout: 15_000 })
  const back = await settle(() => ov.getAttribute(button, 'aria-pressed'), (v) => v === was, { timeoutMs: 8_000 })
  check('a second press puts the meter back', back === was, `${String(back)}, layout ${String(await layout(main))}`)
}
