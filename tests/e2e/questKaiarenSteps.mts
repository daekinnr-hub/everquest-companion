// Monk Epic Quest's two NPCs named Kaiaren on the step card (owner, 2026-12-17): the mad one in the undead ruins, the sane
// one at the lake hut. Each hand-in's card says which ("To: mad Kaiaren", shared/quests/questNpcQualifier.ts) and its own
// spot, and the walkthrough's "Do NOT hand this book in yet" note is on the sane hand-in only. Used by quest-earlier.e2e.mts.

import type { Page } from 'playwright-core'
import questDetailsJson from '../../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../../src/renderer/src/data/eqlegends/quests.json'
import { hydrateQuestPack, type QuestPackFiles } from '../../src/shared/quests/questPackCodec'
import { check } from './appHarness.mjs'
import { nodeSel } from './questsSteps.mjs'
import { capture, type App } from './questEarlierShots.mjs'

/**
 * The mad hand-in's step, found in the shipped pack: the give to Kaiaren the page calls mad. A step id moves when the
 * quest review rewrites the step (8f2c2bb0 became be45bdb4 on 2026-12-18), so it is not pinned here.
 */
function madStepKey(): string {
  const files: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
  const steps = hydrateQuestPack(files).details['Monk Epic Quest']?.steps ?? []
  const mad = steps.filter((x) => x.kind === 'give' && x.npc === 'Kaiaren' && /\bmad Kaiaren\b/.test(x.text))
  if (mad.length !== 1) throw new Error(`Monk Epic Quest: ${String(mad.length)} give steps to mad Kaiaren, want 1`)
  return `s:Monk Epic Quest:${mad[0].id}`
}

const MAD = madStepKey()
const SANE = 'i:book of celestial fists'
const FINAL = 'r:Monk Epic Quest'

const text = (page: Page, sel: string): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel)

/** The card of one Kaiaren step: its To line and the panel's whole text. */
async function card(app: App, page: Page, key: string, shot: string): Promise<{ to: string; all: string }> {
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'center', inline: 'center' }), nodeSel(key))
  await page.click(nodeSel(key))
  await page.waitForSelector('[data-testid="quest-node-panel"] [data-testid="quest-focus-to"]', { timeout: 10_000 })
  // the page's own lines and warnings, unfolded, so the picture shows where each note sits
  const fold = '[data-testid="quest-node-page"] [aria-expanded="false"]'
  if (await page.$(fold)) await page.click(fold)
  await capture(app, page, shot, { still: true })
  return { to: await text(page, '[data-testid="quest-focus-to"]'), all: await text(page, '[data-testid="quest-node-panel"]') }
}

export async function stepKaiaren(app: App, page: Page): Promise<void> {
  const mad = await card(app, page, MAD, 'monk-kaiaren-1-mad')
  check('the first book hand-in goes to mad Kaiaren in the ruins', mad.to.includes('To: mad Kaiaren') && mad.to.includes('-1609, -2679'), mad.to)
  check('the mad hand-in carries no "Do NOT hand this book in yet", nor the lake hut\'s spot', !mad.all.includes('Do NOT hand this book in yet') && !mad.all.includes('305, 2470'))
  const sane = await card(app, page, SANE, 'monk-kaiaren-2-sane')
  check('the second goes to sane Kaiaren at the lake hut', sane.to.includes('To: sane Kaiaren') && sane.to.includes('305, 2470'), sane.to)
  check('the sane hand-in says not to hand the new book in yet', sane.all.includes('Do NOT hand this book in yet'))
  const last = await card(app, page, FINAL, 'monk-kaiaren-3-final')
  check('the final hand-in takes the Book of Celestial Fists and the Demon Fangs, to sane Kaiaren', last.to.includes('To: sane Kaiaren') && last.all.includes('Demon Fangs') && last.all.includes('Book of Celestial Fists'), last.to)
  await page.keyboard.press('Escape')
}
