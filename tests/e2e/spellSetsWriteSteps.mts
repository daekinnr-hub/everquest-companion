/**
 * spellSetsWriteSteps.mts — the writing steps of spell-sets.e2e.mts (fork #13, P2, beta): the Saved Set
 * Workbench's staged edits and "Send to game", "Restore this copy", and the Spell set (beta) overlay's
 * Rank button.
 *
 * Every write goes to the staged install `stageFixture` made in the temp folder; `guardFolder`
 * proves that before the first click that can write. The file is then read from disk by this spec,
 * line by line, without the app's own parser: wiring from the click to the bytes. Which slot a name
 * lands in and the writer's byte rules are pinned by tests/spellSetsWrite.test.mts.
 */

import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type { ElectronApplication, Page } from 'playwright-core'
import { SPELL_SET_OVERLAY_KEY, SPELL_SET_OVERLAY_RANKS_KEY } from '../../src/shared/spellSetOverlay'
import { check, countOf, note, settle } from './appHarness.mjs'
import { overlayWindow } from './appWindow.mjs'
import { AFTER_SECTION, allCrlf, BEFORE_SECTION, CHAR_FILE, idOfName, LONG_NAME, readSlots, sectionOf } from './spellSetsFixture.mjs'
import { attrs, reveal, shoot } from './spellSetsSteps.mjs'

const SET = '[data-testid="spell-sets-set"]'
const SLOT = '[data-testid="spell-sets-slot"]'
const NEW_NAME = 'Omega Buffs'
/** What a set made from the Heals palette for a Cleric is called by default (spellSetsEdit.ts suggestedSetName). */
const FILLED_NAME = 'CL:Heal'

/**
 * THE SAFETY GATE before any write: main's userData is a temp folder, and the game folder main
 * lists holds exactly the staged character file. A real game folder would list the owner's own.
 */
export async function guardFolder(app: ElectronApplication, page: Page, installDir: string): Promise<boolean> {
  const userData = await app.evaluate(({ app: a }) => a.getPath('userData'))
  const temp = tmpdir().toLowerCase()
  check('safety: the app runs on a temp userData', userData.toLowerCase().startsWith(temp), userData)
  check('safety: the staged install is under temp', installDir.toLowerCase().startsWith(temp), installDir)
  const files = await page.evaluate(async () => {
    const eq = (window as unknown as { eq: { spellSetFiles: () => Promise<{ files: { file: string }[] }> } }).eq
    return (await eq.spellSetFiles()).files.map((f) => f.file)
  })
  check('safety: main lists only the staged character file', files.join('|') === CHAR_FILE, files.join('|'))
  return userData.toLowerCase().startsWith(temp) && installDir.toLowerCase().startsWith(temp) && files.join('|') === CHAR_FILE
}

/** The picked gem's index on the workbench, and what each gem holds. */
async function slots(page: Page): Promise<{ picked: number; spells: string[] }> {
  const spells = await attrs(page, SLOT, 'data-spell')
  const on = await attrs(page, SLOT, 'data-selected')
  return { picked: on.indexOf('1'), spells }
}

/**
 * Click an empty gem of the renamed set, then a Heals spell in the palette: it lands there and the
 * pick moves to the next empty gem (owner, 2026-12-01: click a slot, then a spell). Undo takes it back.
 */
async function clickToPlace(page: Page): Promise<void> {
  await page.click(`${SLOT}[data-gem="3"]`)
  await page.click('[data-testid="spell-sets-palette-heal"]')
  const chip = '[data-testid="spell-sets-palette-spell"]:not([disabled])'
  const usable = await settle(() => countOf(page, chip), (n) => n > 0, { timeoutMs: 10_000 })
  check('4. the Heals palette offers spells found in spells_us.txt', usable > 0, `${String(usable)} usable`)
  if (usable === 0) return
  const name = await page.$eval(chip, (el) => el.getAttribute('data-spell') ?? '').catch(() => '')
  await page.click(chip)
  const after = await settle(() => slots(page), (s) => s.spells[3] === name, { timeoutMs: 5_000 })
  check('4. click a gem, then a palette spell: the spell lands in that gem', after.spells[3] === name, after.spells.join(', '))
  check('4. …and the pick moves to the next empty gem', after.picked === 4, `picked ${String(after.picked)}`)
  const faded = await page.$eval(`[data-testid="spell-sets-palette-spell"][data-spell="${name}"]`, (el) => el.getAttribute('data-has')).catch(() => null)
  check('4. …the placed spell is faded in the palette (already in this set)', faded === '1', String(faded))
  await page.click('[data-testid="spell-sets-undo"]')
  const undone = await settle(() => slots(page), (s) => s.spells[3] === '', { timeoutMs: 5_000 })
  check('4. Undo takes it back', undone.spells[3] === '', undone.spells.join(', '))
}

/** Rename the first set, place a spell and undo it, delete the second (a set in the middle), make a new one from Heals. */
async function editSets(app: ElectronApplication, page: Page): Promise<boolean> {
  await page.click(`${SET}[data-set="Alpha Buffs"]`)
  await page.fill('[data-testid="spell-sets-name"]', NEW_NAME)
  await clickToPlace(page)
  await page.click(`${SET}[data-set="Beta Damage"]`)
  await settle(() => attrs(page, `${SET}[data-selected="1"]`, 'data-set'), (n) => n[0] === 'Beta Damage', { timeoutMs: 5_000 })
  await page.click('[data-testid="spell-sets-delete"]')
  const after = await settle(() => attrs(page, SET, 'data-set'), (n) => n.includes(NEW_NAME) && !n.includes('Beta Damage'), { timeoutMs: 5_000 })
  check('4. rename and delete are staged', after.includes(NEW_NAME) && !after.includes('Beta Damage'), after.join('|'))
  await settle(() => page.isEnabled('[data-testid="spell-sets-palette-new"]'), (on) => on, { timeoutMs: 10_000 })
  await page.click('[data-testid="spell-sets-palette-new"]')
  const filled = await settle(() => attrs(page, SET, 'data-set'), (n) => n.includes(FILLED_NAME), { timeoutMs: 10_000 })
  check(`4. "New set from it" on Suggested Heals adds "${FILLED_NAME}"`, filled.includes(FILLED_NAME), filled.join('|'))
  const count = await page.$eval(`${SET}[data-set="${FILLED_NAME}"]`, (el) => el.getAttribute('data-count') ?? '').catch(() => '')
  check('4. …holding spells (ids found in spells_us.txt)', Number(count) > 0, count)
  const bar = await page.$eval('[data-testid="spell-sets-status"]', (el) => el.textContent ?? '').catch(() => '')
  check('4. the bar counts the unsent changes', bar === '3 unsent changes', bar)
  const problems = await countOf(page, '[data-testid="spell-set-edit-problems"]')
  check(`4. the long name the game wrote is not a problem ("${LONG_NAME}")`, problems === 0)
  await shoot(app, page, '4a-workbench-edited')
  return filled.includes(FILLED_NAME)
}

/** Send and confirm; the pane's answer, or the refusal's words. */
async function send(app: ElectronApplication, page: Page): Promise<boolean> {
  const enabled = await page.isEnabled('[data-testid="spell-set-edit-send"]')
  check('4. Send to game is enabled with changes and no problem', enabled)
  if (!enabled) return false
  await page.click('[data-testid="spell-set-edit-send"]')
  await settle(() => countOf(page, '[data-testid="spell-set-edit-send-dialog"]'), (n) => n === 1, { timeoutMs: 5_000 })
  await shoot(app, page, '4b-send-confirm')
  await page.click('[data-testid="spell-set-edit-send-confirm"]')
  const answer = await settle(
    () =>
      page.evaluate(() => {
        const ok = document.querySelector('[data-testid="spell-sets-written"]')?.textContent ?? ''
        const no = document.querySelector('[data-testid="spell-set-edit-result"]')?.textContent ?? ''
        return ok !== '' ? `ok: ${ok}` : no !== '' ? `refused: ${no}` : ''
      }),
    (t) => t !== '',
    { timeoutMs: 30_000 }
  )
  await shoot(app, page, '4c-after-send')
  check('4. the send is done (not refused)', answer.startsWith('ok: '), answer)
  return answer.startsWith('ok: ')
}

/** What the file on disk holds after the send. */
function checkSentFile(installDir: string, path: string, healFirst: string | undefined): void {
  const text = readFileSync(path, 'latin1')
  const slots = readSlots(text)
  const used = [...slots.inuse.entries()].filter(([, v]) => v === '1').map(([n]) => n)
  check('4. file: 60 inuse lines, the used ones slots 1..n with no gap', slots.inuse.size === 60 && used.join(',') === '1,2,3,4', used.join(','))
  const names = used.map((n) => slots.names.get(n) ?? '')
  check(`4. file: "${NEW_NAME}" renamed, "Beta Damage" gone, "${FILLED_NAME}" added`, names.includes(NEW_NAME) && !names.includes('Beta Damage') && !names.includes('Alpha Buffs') && names.includes(FILLED_NAME), names.join('|'))
  check('4. file: the long name the game wrote is kept whole', names.includes(LONG_NAME), names.join('|'))
  check('4. file: no name or gems written for an unused slot', [...slots.names.keys()].every((n) => used.includes(n)))
  const filled = used.find((n) => slots.names.get(n) === FILLED_NAME)
  const firstGem = filled === undefined ? undefined : slots.gems.get(filled)?.[0]
  const wantId = healFirst === undefined ? null : idOfName(installDir, healFirst)
  check('4. file: the filled set\'s gem 1 is the first Heals spell\'s id', wantId !== null && firstGem === wantId, `gem 1 ${String(firstGem)}, ${String(healFirst)} is ${String(wantId)}`)
  check('4. file: every line still ends CRLF', allCrlf(text))
  check('4. file: the sections before and after are unchanged', text.startsWith(BEFORE_SECTION + '[SpellLoadouts]') && text.endsWith(AFTER_SECTION))
}

/** STEP 4: the workbench end to end, then the file on disk. */
export async function stepEditAndSend(
  app: ElectronApplication,
  page: Page,
  staged: { installDir: string; path: string },
  heals: readonly string[]
): Promise<boolean> {
  if (!(await editSets(app, page))) return false
  if (!(await send(app, page))) return false
  checkSentFile(staged.installDir, staged.path, heals[0])
  const listed = await settle(() => attrs(page, '[data-testid="spell-sets-set"]', 'data-set'), (n) => n.includes(NEW_NAME), { timeoutMs: 15_000 })
  check('4. the workbench reads the file again and lists the sent sets', listed.includes(NEW_NAME) && listed.includes(FILLED_NAME), listed.join('|'))
  const bar = await settle(() => page.$eval('[data-testid="spell-sets-status"]', (el) => el.textContent ?? '').catch(() => ''), (t) => t.startsWith('All'), { timeoutMs: 10_000 })
  check('4. …and nothing is left unsent', bar === 'All sets match the game file.', bar)
  return true
}

/** STEP 5: "Restore this copy" on the first copy puts the original sets back. */
export async function stepRestore(app: ElectronApplication, page: Page, path: string, original: Buffer): Promise<void> {
  // The send's "Sent." is still on the bar, in the restore's own words: close it first (the Copies
  // dialog covers the bar), so the answer read below is the restore's.
  await page.click('[data-testid="spell-sets-written"] button[aria-label="Close"]').catch(() => undefined)
  await settle(() => countOf(page, '[data-testid="spell-sets-written"]'), (n) => n === 0, { timeoutMs: 5_000 })
  await page.click('[data-testid="spell-sets-copies"]')
  const row = '[data-testid="spell-sets-backup"][data-copy*="companion-original"]'
  const found = await settle(() => countOf(page, row), (n) => n === 1, { timeoutMs: 10_000 })
  const copies = await attrs(page, '[data-testid="spell-sets-backup"]', 'data-copy')
  check('5. the Copies dialog lists the first copy (from before the send)', found === 1, copies.join(' | '))
  if (found !== 1) return
  await page.click(`${row} [data-testid="spell-sets-restore"]`)
  await settle(() => countOf(page, '[data-testid="spell-sets-restore-dialog"]'), (n) => n === 1, { timeoutMs: 5_000 })
  await shoot(app, page, '5a-restore-confirm')
  // A copy is named by the second, and the send above kept one: a restore in that same second is refused (nothing
  // written, by design). No player is that fast, this spec is (2026-12-17).
  await new Promise((r) => setTimeout(r, 1_100))
  await page.click('[data-testid="spell-sets-restore-confirm"]')
  const answer = await settle(
    () =>
      page.evaluate(() => {
        const ok = document.querySelector('[data-testid="spell-sets-written"]')?.textContent ?? ''
        const no = document.querySelector('[data-testid="spell-sets-restore-refused"]')?.textContent ?? ''
        return ok !== '' ? `ok: ${ok}` : no !== '' ? `refused: ${no}` : ''
      }),
    (t) => t !== '',
    { timeoutMs: 30_000 }
  )
  check('5. the restore is done (not refused)', answer.startsWith('ok: '), answer)
  const text = readFileSync(path, 'latin1')
  const want = original.toString('latin1')
  check('5. file: its [SpellLoadouts] section is the copy\'s, line for line', sectionOf(text) === sectionOf(want))
  check('5. file: …and the whole file is the original byte for byte (other sections untouched)', text === want)
  const listed = await settle(() => attrs(page, SET, 'data-set'), (n) => n.includes('Beta Damage'), { timeoutMs: 15_000 })
  check('5. the workbench lists the restored sets', listed.includes('Beta Damage') && listed.includes('Alpha Buffs'), listed.join('|'))
  // The restore kept a copy of the file as sent first ("so this can be undone"): the list shows it.
  const kept = await page.evaluate(async (f) => {
    const eq = (window as unknown as { eq: { spellSetBackups: (file: string) => Promise<{ entries: unknown[] }> } }).eq
    return (await eq.spellSetBackups(f)).entries.length
  }, CHAR_FILE)
  const shown = await settle(() => countOf(page, '[data-testid="spell-sets-backup"]'), (n) => n === kept, { timeoutMs: 5_000 })
  check('5. the copies list shows the copy the restore kept first', kept > copies.length && shown === kept, `${String(copies.length)} before, ${String(kept)} kept, ${String(shown)} shown`)
  await page.click('[data-testid="spell-sets-copies-close"]')
  await settle(() => countOf(page, '[data-testid="spell-sets-copies-dialog"]'), (n) => n === 0, { timeoutMs: 5_000 })
  await reveal(page, '[data-testid="spell-sets-view"]')
  await shoot(app, page, '5b-after-restore')
}

/** STEP 6: the Spell set (beta) overlay opens, draws the tab's set, and its footer Rank button is the tab's setting. */
export async function stepOverlay(app: ElectronApplication, page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { eq: { toggleOverlay: (k: string) => Promise<boolean> } }).eq.toggleOverlay('spellSet'))
  const overlay = await overlayWindow(app, 'spellSet')
  check('6. the Spell set overlay opens a ?kind=spellSet window', overlay !== null)
  if (overlay === null) return
  const mounted = await settle(() => countOf(overlay, '[data-testid="spell-set-overlay"]'), (n) => n === 1, { timeoutMs: 20_000 })
  check('6. the overlay draws', mounted === 1)
  const gems = await settle(() => countOf(overlay, '[data-testid="spell-set-overlay-gem"]'), (n) => n > 0, { timeoutMs: 20_000 })
  check('6. the tab\'s suggested set reaches the overlay (Cleric 50)', gems > 0, `${String(gems)} gems`)
  if (gems === 0) {
    const read = (p: Page): Promise<string> => p.evaluate((k) => (localStorage.getItem(k) ?? 'null').slice(0, 160), SPELL_SET_OVERLAY_KEY).catch((e: unknown) => String(e))
    note(`overlay payload in the main window: ${await read(page)}`)
    note(`overlay payload in the overlay window: ${await read(overlay)}`)
    note(`overlay says: ${await overlay.$eval('[data-testid="spell-set-overlay"]', (el) => el.textContent ?? '').catch(() => '')}`)
  }
  const rank = '[data-testid="spell-set-overlay-ranks"]'
  check('6. unlocked, the footer has the Rank button', (await countOf(overlay, rank)) === 1)
  const pressed = await overlay.getAttribute(rank, 'aria-pressed').catch(() => null)
  check('6. …showing the setting the tab\'s Show ranks box left (off)', pressed === 'false', String(pressed))
  await shoot(app, overlay, '6-spell-set-overlay')
  await overlay.click(rank)
  const after = await settle(() => overlay.getAttribute(rank, 'aria-pressed').catch(() => null), (v) => v === 'true', { timeoutMs: 5_000 })
  check('6. clicking Rank turns ranks on', after === 'true', String(after))
  const tab = await settle(
    () => page.evaluate((k) => localStorage.getItem(k), SPELL_SET_OVERLAY_RANKS_KEY),
    (v) => v === 'on',
    { timeoutMs: 5_000 }
  )
  if (tab !== 'on') note(`the main window's stored rank setting reads ${String(tab)} after the overlay's click`)
  check('6. …and the main window sees the same setting', tab === 'on', String(tab))
}
