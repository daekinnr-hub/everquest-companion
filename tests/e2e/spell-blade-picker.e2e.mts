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
    "Kasobtik says, 'My leader is Primitive.'",
    'Kasobtik crushes a gorgon for 220 points of damage.',
    'Kasobtik hit a gorgon for 105 points of magic damage by Lifedraw.',
    'You hit a gorgon for 200 points of magic damage by Puma Maw V.',
    'You have slain a gorgon!')
  log.appendAt(second,
    'Malkil has joined the group.',
    'You slash a scareling for 70 points of damage.',
    'You hit a scareling for 350 points of magic damage by Spirit Tap VII.',
    'Malkil slashes a scareling for 55 points of damage.',
    'Kasobtik crushes a scareling for 242 points of damage.',
    'Kasobtik hit a scareling for 105 points of magic damage by Lifedraw.',
    'Kasobtik healed itself for 105 hit points by Lifedraw.',
    'Kasobtik begins casting Water Elemental Attack.',
    'Kasobtik hit a scareling for 39 points of cold damage by Water Elemental Attack.',
    "Varober says, 'My leader is Malkil.'",
    'Varober crushes a scareling for 50 points of damage.',
    'Varober hit a scareling for 200 points of prismatic damage by Puma Maw V.',
    'Zobn`s warder bites a scareling for 40 points of damage.',
    'Malkil hit a scareling for 84 points of poison damage by Cobra Venom Strike III.',
    'A scareling screams as poison burns their veins!',
    'Zobn slashes a scareling for 48 points of damage.',
    'Zobn hit a scareling for 55 points of poison damage by Cobra Venom Strike III.',
    'A scareling screams as poison burns their veins!',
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
    const chooseScope = (name: string) => overlay.getByRole('button', { name, exact: true })
    const rates = overlay.getByTestId('proc-rate-row')
    assert.equal(await chooseScope('You').getAttribute('aria-pressed'), 'true')
    assert.equal(await rates.count(), 1)
    await chooseScope('Group').click()
    const ally = overlay.getByRole('table', { name: 'Proc rates for Malkil' })
    await ally.waitFor()
    assert.match(await ally.innerText(), /Cobra Venom Strike III\s+1\s+60\.0/)
    assert.equal(await rates.count(), 2)
    assert.equal(await overlay.getByText('Zobn', { exact: false }).count(), 0)
    assert.ok(!(await picker.locator('option').allTextContents()).includes('Cobra Venom Strike III'))
    await overlay.reload()
    await ally.waitFor()
    await chooseScope('Pets').click()
    const pet = overlay.getByRole('table', { name: 'Proc rates for Kasobtik (You)' })
    const groupPet = overlay.getByRole('table', { name: 'Proc rates for Varober (Malkil)' })
    await pet.waitFor()
    assert.match(await pet.innerText(), /Lifedraw\s+1\s+60\.0/)
    assert.match(await groupPet.innerText(), /Puma Maw V/)
    assert.equal(await rates.count(), 2)
    assert.equal(await overlay.getByRole('table').count(), 2)
    assert.equal(await picker.count(), 0)
    await overlay.reload()
    await pet.waitFor()
    assert.equal(await chooseScope('Pets').getAttribute('aria-pressed'), 'true')
    await chooseScope('Overall').click()
    await pet.getByRole('cell', { name: '2', exact: true }).waitFor()
    await chooseScope('Group').click()
    await pet.waitFor({ state: 'detached' })
    await overlay.getByRole('rowheader', { name: 'Puma Maw V', exact: true }).waitFor()
    assert.equal(await rates.count(), 3)
    await chooseScope('You').click()
    await ally.waitFor({ state: 'detached' })
    assert.equal(await rates.count(), 2)
    await chooseScope('Fight').click()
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
    console.log('Proc Rates passed for You, Group, Pets, Fight, Overall, reload and Spell Blade selection.')
  } finally {
    await close()
  }
} finally {
  await log.dispose()
}
