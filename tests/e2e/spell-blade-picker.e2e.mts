import assert from 'node:assert/strict'
import { buildIfStale } from './appHarness.mjs'
import { mainWindow, overlayWindow } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

buildIfStale()
const log = stageFixture('w2-priming.log')
try {
  // Separate finished fights in one zone. Each contributes just one spell to Overall.
  const first = new Date(Date.now() - 240_000)
  const second = new Date(first.getTime() + 120_000)
  log.appendAt(first,
    'You have entered The Plane of Fear.',
    'You begin reciting the spellblade invocation.',
    'You slash a gorgon for 70 points of damage.',
    'You hit a gorgon for 200 points of magic damage by Puma Maw V.',
    'You have slain a gorgon!')
  log.appendAt(second,
    'You slash a scareling for 70 points of damage.',
    'You hit a scareling for 350 points of magic damage by Spirit Tap VII.',
    'You have slain a scareling!')
  const { app, close } = await launchOnFixture(log)
  try {
    const main = await mainWindow(app)
    await main.evaluate(() => window.eq.toggleOverlay('meleeAccuracy'))
    const overlay = await overlayWindow(app, 'meleeAccuracy')
    assert.ok(overlay)
    await overlay.getByRole('button', { name: 'Procs', exact: true }).click()
    await overlay.getByRole('button', { name: 'Overall', exact: true }).click()
    const picker = overlay.getByRole('combobox', { name: 'Spell Blade spell' })
    const summary = overlay.getByTestId('spellblade-summary')
    const selected = () => picker.locator('option:checked').innerText()
    await overlay.getByRole('rowheader', { name: 'Puma Maw V', exact: true }).waitFor()
    assert.equal(await selected(), 'Choose a spell')
    assert.match(await summary.innerText(), /— PPM/)
    await picker.click()
    assert.ok(await picker.evaluate((el) => el.matches(':open')), 'the first click opens the spell list')
    await picker.press('Escape')
    assert.ok((await picker.locator('option').allTextContents()).includes('Puma Maw V'))

    // Upgrade from the old text field. Its saved name is absent from the ranked proc list.
    await overlay.evaluate(() => localStorage.setItem('eq.overlay.meleeAccuracy.spellBlade.freeport.primitive', 'Spirit Tap'))
    await overlay.reload()
    await summary.getByText('Spirit Tap', { exact: true }).waitFor()
    assert.equal(await selected(), 'Spirit Tap')
    await picker.selectOption({ label: 'Puma Maw V' })
    await summary.getByText('Puma Maw V', { exact: true }).waitFor()
    await overlay.reload()
    await summary.getByText('Puma Maw V', { exact: true }).waitFor()
    assert.equal(await selected(), 'Puma Maw V')
    await picker.selectOption({ label: 'Choose a spell' })
    await overlay.reload()
    assert.equal(await selected(), 'Choose a spell')
    assert.match(await summary.innerText(), /— PPM/)

    await picker.selectOption({ label: 'Spirit Tap VII' })
    await summary.getByText('Spirit Tap VII', { exact: true }).waitFor()
    await picker.click()
    await picker.press('Escape')
    assert.ok((await picker.locator('option').allTextContents()).includes('Puma Maw V'))

    await overlay.getByRole('button', { name: 'Fight', exact: true }).click()
    await overlay.getByRole('rowheader', { name: 'Puma Maw V', exact: true }).waitFor({ state: 'detached' })
    await overlay.getByRole('rowheader', { name: 'Spirit Tap VII', exact: true }).waitFor()
    assert.ok(!(await picker.locator('option').allTextContents()).includes('Puma Maw V'))
    assert.equal(await selected(), 'Spirit Tap VII')

    await picker.selectOption({ label: 'Enter spell name…' })
    const manual = overlay.getByRole('textbox', { name: 'Spell name', exact: true })
    await manual.fill('Blaze')
    await manual.press('Enter')
    await summary.getByText('Blaze', { exact: true }).waitFor()
    await overlay.reload()
    await summary.getByText('Blaze', { exact: true }).waitFor()
    assert.equal(await selected(), 'Blaze')
    console.log('Spell Blade picker passed for a new character, a saved Spirit Tap, reset, two combat views, and a custom spell.')
  } finally {
    await close()
  }
} finally {
  await log.dispose()
}
