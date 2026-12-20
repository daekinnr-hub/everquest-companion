/** Spells to share (PR #35 and the owner's expansion, 2026-12-16): the real inventory reader, the message for each channel and
 *  form, and another player's offer in the live log reaching the Event log, then the alert once it is turned on. The Copy
 *  button is not pressed: it writes the PC's own clipboard, and a spec runs while its owner works. */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { buildIfStale } from './appHarness.mjs'
import { mainWindow, overlayWindow } from './appWindow.mjs'
import { launchOnFixture, writeInventoryItems } from './logFixture.mjs'
import { settle } from './settle.mjs'
import { shootWindow } from './windowShot.mjs'

const message = (page: Page): Promise<string[]> => page.locator('[data-testid="spell-offer-line"]').allInnerTexts()
const logged = (page: Page): Promise<string[]> =>
  page.evaluate(() => ((JSON.parse(localStorage.getItem('eq.questItemLog') ?? '{}') as { entries?: { signal: string; line: string }[] }).entries ?? []).filter((e) => e.signal === 'spellOffer').map((e) => e.line))

/** One row of the game's own spell file, Enchanter 60, for a spell the wiki's list lacks. */
const ownFileRow = (id: number, name: string): string => [String(id), name, ...Array.from({ length: 34 }, () => '0'), ...Array.from({ length: 16 }, (_, i) => (i === 13 ? '60' : '255')), ...Array.from({ length: 140 }, () => '0')].join('^')

async function main(): Promise<void> {
  buildIfStale()
  const { app, close, log } = await launchOnFixture('e2e-planner.log')
  writeInventoryItems(log.installDir, ['Spell: Gate', 'Spell: Minor Healing', 'Spell: Gate', 'Song: Selo’s Accelerando', 'Spell: Wind of Tashanian'])
  writeFileSync(join(log.installDir, 'spells_us.txt'), [ownFileRow(1704, 'Wind of Tashanian'), ownFileRow(90001, 'Breath of Testing')].join('\n'))
  try {
    const page = await mainWindow(app)
    await page.locator('[data-testid="nav-spells"]').click({ timeout: 60_000 })
    await page.locator('[data-testid="tab-spellCopytext"]').click()
    const rows = page.locator('[data-testid="spell-copytext-row"]')
    assert.equal(await settle(() => rows.count(), (n) => n === 3, { timeoutMs: 15_000 }), 3, 'three spells, the song left out')
    assert.match(await rows.first().innerText(), /Gate[\s\S]*2 carried/)
    assert.match(await rows.last().innerText(), /Wind of Tashanian[\s\S]*ENC 60/, "classes from the player's own spell file")
    await rows.last().click()
    await settle(() => message(page), (m) => m[0]?.includes('Tashanian') === false)
    assert.deepEqual(await message(page), ['/guild Spells available: Gate, Minor Healing'])
    await page.locator('[data-testid="spell-offer-channel-text"]').click()
    assert.deepEqual(await settle(() => message(page), (m) => m[0]?.startsWith('Spells') === true), ['Spells available: Gate, Minor Healing'])
    await rows.first().click()
    assert.deepEqual(await settle(() => message(page), (m) => m[0]?.includes('Gate') === false), ['Spells available: Minor Healing'], 'an unticked spell leaves the message')
    // Typing 10 asks once, when it pauses: the list goes from three to what 10 leaves, never through 1's list or a blank.
    const max = page.locator('[data-testid="spell-copytext-max"]')
    const seen = await page.evaluateHandle(() => {
      const list = document.querySelector('[data-testid="spell-copytext-row"]')?.parentElement
      const counts: number[] = []
      if (list) new MutationObserver(() => counts.push(list.childElementCount)).observe(list, { childList: true })
      return counts
    })
    await max.pressSequentially('10', { delay: 60 })
    assert.equal(await settle(() => rows.count(), (n) => n === 2), 2, 'up to level 10: Gate and Minor Healing')
    assert.deepEqual([...new Set(await seen.jsonValue())], [2], 'the list went straight from the old to the new')
    // A minimum over the maximum: said in words, with the last list still up.
    const min = page.locator('[data-testid="spell-copytext-min"]')
    await min.fill('20')
    await page.getByText('The minimum level is above the maximum.').waitFor({ timeout: 10_000 })
    assert.equal(await rows.count(), 2, 'the last list stays')
    await shootWindow(app, page, 'spell-copytext-reversed')
    await min.fill('')
    await max.fill('1')
    assert.equal(await settle(() => rows.count(), (n) => n === 1), 1, 'the level range narrows the list')

    // The filter outlives a tab switch, and the one Clear filters button empties it.
    await page.locator('[data-testid="tab-spells"]').click()
    await page.locator('[data-testid="tab-spellCopytext"]').click()
    assert.equal(await settle(() => rows.count(), (n) => n === 1, { timeoutMs: 10_000 }), 1, 'the level filter is kept')
    await page.locator('[data-testid="spellCopytext-clear-filters"]').click()
    assert.equal(await settle(() => rows.count(), (n) => n === 3, { timeoutMs: 10_000 }), 3, 'Clear filters empties it')

    // Another player's offer, live. Gate is held, so only the other one is news.
    const alertBox = page.locator('[data-testid="spell-wants-alert"]')
    assert.equal(await settle(() => alertBox.isEnabled(), (on) => on, { timeoutMs: 10_000 }), true)
    assert.equal(await alertBox.isChecked(), false, 'the alert ships off')
    log.append("Genektik tells the guild, 'Spells available: Gate, Torpor, Not A Real Spell'")
    const first = await settle(() => logged(page), (l) => l.length > 0, { timeoutMs: 20_000 })
    assert.deepEqual(first, ['Genektik has Spell: Torpor (SHM 60) that you want (guild)'])
    log.append("Genektik tells General:1, 'Spells available: Gate, Torpor'")
    log.append("Xarann says, 'Spells available: Malo'")
    const second = await settle(() => logged(page), (l) => l.length > 1, { timeoutMs: 20_000 })
    assert.equal(second.length, 2, `the repeat is no news: ${second.join(' | ')}`)
    assert.match(second[1], /^Xarann has Spell: Malo \(.+\) that you want \(say\)$/)

    // Offers in a player's own words: the engine's trade reader says which lines are one. The want, the bare link and the
    // merchant come first, so a line of theirs would be in the log by the time the sale is.
    log.append("Xarann tells General:1, 'WTB Spell: Torpor 5k'")
    log.append("Xarann tells General:1, 'anyone selling Spell: Torpor?'")
    log.append("Xarann tells General:1, 'woot! Spell: Torpor'")
    log.append("Kramf says, 'Greetings, Genektik. You look like you could use a Spell: Torpor.'")
    log.append("Xarann tells General:1, 'WTS Rain Caller +2 11k / Spell: Torpor 9k'")
    const sale = await settle(() => logged(page), (l) => l.length > 2, { timeoutMs: 20_000 })
    assert.deepEqual(sale.slice(2), ['Xarann has Spell: Torpor (SHM 60) for sale at 9k that you want (General)'])
    log.append("Xarann tells General:1, 'WTS Spell: Torpor 8k'")
    log.append("Xarann tells the guild, 'FREE Spell: Avatar'")
    const free = await settle(() => logged(page), (l) => l.length > 3, { timeoutMs: 20_000 })
    assert.equal(free.length, 4, `the ad again is no news: ${free.join(' | ')}`)
    assert.match(free[3], /^Xarann has Spell: Avatar \(.+\) for free that you want \(guild\)$/)
    await shootWindow(app, page, 'spell-offers')
    await page.evaluate(() => (window as unknown as { eq: { toggleOverlay: (id: string) => Promise<unknown> } }).eq.toggleOverlay('events'))
    const events = await overlayWindow(app, 'events')
    assert.ok(events !== null, 'the Event log overlay opens')
    const feed = await settle(() => events.locator('[data-testid="feed-quest-item"][data-signal="spellOffer"]').allInnerTexts(), (t) => t.length >= 4, { timeoutMs: 20_000 })
    assert.ok(feed.some((t) => t.includes('Spell: Avatar') && t.includes('for free')), feed.join(' | '))
    await shootWindow(app, events, 'spell-offers-event-log')
    // Off: ordinary chat is passed over, a message made by the app is not.
    const chatBox = page.locator('[data-testid="spell-wants-chat"]')
    assert.equal(await chatBox.isChecked(), true, 'ordinary chat ships on')
    await chatBox.click()
    log.append("Genektik shouts, 'FREE Spell: Banishment'")
    log.append("Genektik shouts, 'Spells available: Harvest'")
    const off = await settle(() => logged(page), (l) => l.length > 4, { timeoutMs: 20_000 })
    assert.match(off[4], /^Genektik has Spell: Harvest/)
    await chatBox.click()
    log.append("Xarann tells General:1, 'WTS Spell: Breath of Testing 5k / Spell: Nobody Knows This 1k'")
    const own = await settle(() => logged(page), (l) => l.length > 5, { timeoutMs: 20_000 })
    assert.equal(own[5], 'Xarann has Spell: Breath of Testing (ENC 60) for sale at 5k that you want (General)')

    await alertBox.click()
    await settle(() => page.evaluate(async () => (await (window as unknown as { eq: { listAlerts: () => Promise<{ id: string; enabled: boolean }[]> } }).eq.listAlerts()).some((a) => a.id === 'spell-offer' && a.enabled)), (on) => on, { timeoutMs: 10_000 })
    log.append("Genektik shouts, 'FREE Spell: Avatar'")
    const fired = await settle(
      () => page.evaluate(async () => JSON.stringify(await (window as unknown as { eq: { getAppFires: () => Promise<unknown> } }).eq.getAppFires())),
      (f) => f.includes('spell-offer'),
      { timeoutMs: 20_000 }
    )
    assert.ok(fired.includes('spell-offer') && fired.includes('Avatar') && fired.includes('for free'), fired)
    console.log('e2e: all checks passed')
  } finally {
    await close()
  }
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1 })
