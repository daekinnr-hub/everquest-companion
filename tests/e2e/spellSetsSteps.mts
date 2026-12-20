/**
 * spellSetsSteps.mts — the Spells > Spell sets steps of spell-sets.e2e.mts (fork #13): the tab and
 * its three panes, the Suggested set's chips and boxes, a saved set beside it, and the Saved Set
 * Workbench with its copies.
 * The workbench's edits and send, the restore and the overlay are in spellSetsWriteSteps.mts.
 *
 * WIRING ONLY (WORKFLOW.md, "What belongs in e2e"): which spells a suggestion picks, how a name
 * sorts, which slots a write uses are pinned by tests/spellSetSuggest.test.mts,
 * tests/spellSetsWrite.test.mts and tests/spellSetsEdit.test.mts. Here: the controls reach the
 * lists, the file in the game folder reaches the pane, and the pane's buttons reach main.
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright-core'
import { SPELL_SET_OVERLAY_RANKS_KEY } from '../../src/shared/spellSetOverlay'
import { ARTIFACTS, check, countOf, note, picturesWanted, settle } from './appHarness.mjs'
import { resizeMainWindow } from './appWindow.mjs'
import { chipOn } from './chips.mjs'
import { expectShownWhole } from './layoutGuards.mjs'
import { FIXTURE_SETS } from './spellSetsFixture.mjs'

/** Where pictures go: EQ_E2E_SHOT_DIR when set, else this run's artifacts folder. */
const SHOT_DIR = process.env.EQ_E2E_SHOT_DIR ?? ARTIFACTS
export const shots: string[] = []

const NO_MOTION = '*,*::before,*::after{transition:none!important;animation:none!important}'

/**
 * A picture of a hidden window (WORKFLOW.md, "Screenshots of the hidden app"): transitions off,
 * invalidate and a thrown-away capture, then invalidate and the kept one, `stayHidden` so the
 * window never shows. Best effort: a failed capture is a note, never a check.
 */
export async function shoot(app: ElectronApplication, page: Page, name: string): Promise<void> {
  try {
    // The style stays whether or not a picture is taken, so every step after the first call runs
    // with motion off exactly as it always has.
    await page.addStyleTag({ content: NO_MOTION }).catch(() => undefined)
    // Only when asked or once the spec is failing (`picturesWanted`, audit 2026-12-14 row 9): 14 of
    // these at 750 ms each were taken on every run and no check reads them.
    if (!picturesWanted()) return
    const win = await app.browserWindow(page)
    const b64 = await win.evaluate(async (w) => {
      const b = w.getContentBounds()
      const rect = { x: 0, y: 0, width: b.width, height: b.height }
      w.webContents.invalidate()
      await new Promise((r) => setTimeout(r, 250))
      await w.webContents.capturePage(rect, { stayHidden: true }).catch(() => undefined)
      await new Promise((r) => setTimeout(r, 250))
      w.webContents.invalidate()
      await new Promise((r) => setTimeout(r, 250))
      return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(SHOT_DIR, { recursive: true })
    const at = join(SHOT_DIR, `${name}.png`)
    writeFileSync(at, Buffer.from(b64, 'base64'))
    shots.push(at)
    console.log(`shot: ${at}`)
  } catch (err) {
    note(`screenshot ${name} failed: ${String(err)}`)
  }
}

/** Scroll an element to the top of its scroller, so a picture shows it. */
export async function reveal(page: Page, sel: string): Promise<void> {
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'start' }), sel).catch(() => undefined)
}

/** The names a list of rows carries in `data-spell` / `data-set`, in order. */
export function attrs(page: Page, sel: string, attr: string): Promise<string[]> {
  return page.$$eval(sel, (els, a) => els.map((e) => e.getAttribute(a) ?? ''), attr).catch(() => [])
}

const GEM = '[data-testid="spell-suggest-gem"]'

/**
 * STEP 1: Spells > Spell sets mounts with its three panes: the suggested set first, the reference
 * ("Newest version of each spell line") on its own "Spell lines" pane (owner, 2026-12-01: "way too
 * much information on 1 tab"), one level for both.
 */
export async function stepLinesTab(app: ElectronApplication, page: Page): Promise<boolean> {
  await page.click('[data-testid="nav-spells"]')
  const tab = await settle(() => countOf(page, '[data-testid="tab-spellLines"]'), (n) => n === 1, { timeoutMs: 15_000 })
  check('1. the Spells area draws a Spell sets tab', tab === 1)
  if (tab !== 1) return false
  const word = await page.$eval('[data-testid="tab-spellLines"]', (el) => el.textContent ?? '').catch(() => '')
  check('1. …labelled "Spell sets" (owner, 2026-11-30)', word.trim() === 'Spell sets', word)
  await page.click('[data-testid="tab-spellLines"]')
  const view = await settle(() => countOf(page, '[data-testid="spell-lines-view"]'), (n) => n === 1, { timeoutMs: 15_000 })
  check('1. the Spell sets view mounts', view === 1)
  const panes = await page.$$eval('[data-testid="spell-lines-panes"] [role="tab"]', (els) => els.map((e) => e.textContent ?? '')).catch(() => [])
  check(
    '1. …with the three panes "Suggested", "Saved Set Workbench" and "Spell Lines" (owner, 2026-12-01)',
    panes.join('|') === 'Suggested|Saved Set Workbench|Spell Lines',
    panes.join('|')
  )
  // Level 50, typed: the log names none, and the suggested set is shared with Fill and the overlay.
  await page.fill('[data-testid="spell-lines-level"]', '50')
  const suggest = await settle(() => countOf(page, '[data-testid="spell-suggest"]'), (n) => n === 1, { timeoutMs: 20_000 })
  check('1. the Suggested set pane holds the suggested set', suggest === 1)
  check('1. …and no longer the reference list under it', (await countOf(page, '[data-testid="spell-lines-heading"]')) === 0)
  await page.click('[data-testid="spell-lines-pane-ref"]')
  const picks = await settle(() => countOf(page, '[data-testid="spell-lines-pick"]'), (n) => n > 0, { timeoutMs: 20_000 })
  check('1. the shipped spell lines reach the Spell lines pane for the pinned class (Cleric 50)', picks > 0, `${String(picks)} rows`)
  const heading = await page.$eval('[data-testid="spell-lines-heading"]', (el) => el.textContent ?? '').catch(() => '')
  check('1. …under "Newest version of each spell line"', heading === 'Newest version of each spell line', heading)
  const level = await page.$eval('[data-testid="spell-lines-level"]', (el) => (el as HTMLInputElement).value).catch(() => '')
  check('1. …at the level typed on the Suggested set pane (one level for both)', level === '50', level)
  await shoot(app, page, '1-spell-lines-pane')
  await page.click('[data-testid="spell-lines-pane-lines"]')
  await settle(() => countOf(page, '[data-testid="spell-suggest"]'), (n) => n === 1, { timeoutMs: 15_000 })
  return picks > 0
}

/** Pick one Suggested set and wait for its list; the gem names, best first. */
async function suggested(page: Page, kind: 'buff' | 'heal' | 'damage'): Promise<string[]> {
  if ((await chipOn(page, `[data-testid="spell-suggest-${kind}"]`)) !== true) await page.click(`[data-testid="spell-suggest-${kind}"]`)
  await settle(() => attrs(page, '[data-testid="spell-suggest-list"]', 'data-kind'), (k) => k[0] === kind, { timeoutMs: 15_000 })
  return attrs(page, GEM, 'data-spell')
}

/** STEP 2a: the sets, in order, and three of them each reach a list. Returns the Heals list (Fill puts the same in). */
async function stepChips(page: Page): Promise<string[]> {
  const chips = await page.$$eval('[aria-label="Suggested set"] button', (els) =>
    els.map((el) => `${el.getAttribute('data-testid') ?? ''}=${(el.textContent ?? '').trim()}`)
  )
  // Fork #15 (2026-12-02): Permanent sits after Buffs when the classes have a permanent buff of
  // their own; a cleric at 50 has Yaulp, so it shows. A cleric has no pet buff, so no Pet chip
  // (it shows for classes that have one). The `damage` kind is the Combat set (owner, 2026-11-30):
  // its id stays, its word is Combat.
  const want = ['spell-suggest-buff=Buffs', 'spell-suggest-permanent=Permanent', 'spell-suggest-heal=Heals', 'spell-suggest-damage=Combat']
  check('2. a cleric\'s Suggested set has exactly Buffs / Permanent / Heals / Combat, in that order', chips.join('|') === want.join('|'), chips.join(', '))
  check('2. …and no Pet chip for a cleric', (await countOf(page, '[data-testid="spell-suggest-pet"]')) === 0)
  const buffs = await suggested(page, 'buff')
  check('2. Buffs reaches a list of gems', buffs.length > 0, buffs.slice(0, 3).join(', '))
  const heals = await suggested(page, 'heal')
  check('2. Heals reaches a list of gems', heals.length > 0, heals.slice(0, 3).join(', '))
  return heals
}

/** STEP 2b: the Undead filter changes Cleric 50's combat list, and is off again after. */
async function stepUndead(app: ElectronApplication, page: Page): Promise<void> {
  const plain = await suggested(page, 'damage')
  check('2. Combat reaches a list of gems', plain.length > 0, plain.join(', '))
  const box = '[data-testid="spell-suggest-undead"]'
  check('2. the Undead filter is there, off by default', (await chipOn(page, box)) === false)
  await page.click(box)
  const undead = await settle(() => attrs(page, GEM, 'data-spell'), (g) => g.join('|') !== plain.join('|'), { timeoutMs: 10_000 })
  check('2. Undead on changes the Cleric 50 combat list', undead.join('|') !== plain.join('|'), `off: ${plain.join(', ')} | on: ${undead.join(', ')}`)
  await reveal(page, '[data-testid="spell-suggest"]')
  await shoot(app, page, '2-suggested-damage-undead')
  await page.click(box)
  const back = await settle(() => attrs(page, GEM, 'data-spell'), (g) => g.join('|') === plain.join('|'), { timeoutMs: 10_000 })
  check('2. …and off again puts the plain list back', back.join('|') === plain.join('|'))
}

/** STEP 2c: Show ranks sits beside Copy as text and writes the setting the overlay shares. */
async function stepShowRanks(page: Page): Promise<void> {
  const beside = await page
    .$eval('[data-testid="spell-suggest-show-ranks"]', (el) => el.parentElement?.querySelector('[data-testid="spell-suggest-copy"]') !== null)
    .catch(() => false)
  check('2. Show ranks sits beside Copy as text', beside)
  const box = '[data-testid="spell-suggest-show-ranks"] input'
  check('2. Show ranks is on by default', await page.isChecked(box).catch(() => false))
  // Not Copy as text itself: it would write the owner's clipboard.
  await page.click(box)
  const stored = await settle(
    () => page.evaluate((k) => localStorage.getItem(k), SPELL_SET_OVERLAY_RANKS_KEY),
    (v) => v === 'off',
    { timeoutMs: 5_000 }
  )
  check('2. Show ranks off stores the shared setting (off)', stored === 'off', String(stored))
}

const SWAP = '[data-testid="spell-suggest-swap"]'

/** One swap row as the screen draws it: its kind, the spell that goes and the one that comes in. */
interface SwapSeen {
  kind: string
  out: string
  in: string
}

function swapsSeen(page: Page): Promise<SwapSeen[]> {
  return page
    .$$eval(SWAP, (els) =>
      els.map((e) => ({
        kind: e.getAttribute('data-kind') ?? '',
        out: e.getAttribute('data-out') ?? '',
        in: e.getAttribute('data-in') ?? ''
      }))
    )
    .catch(() => [])
}

/**
 * STEP 2d: the save box and the difference beside the Heals suggestion (owner, 2026-12-01: "Saved to"
 * a set; "include the DIFF from option C"). Save as new set and Overwrite are there, the name
 * prefilled; the closest saved set is Gamma Heals (Minor Healing, Light Healing, Healing: older
 * rungs of the heal line), and the difference is a list of swaps (owner, 2026-12-01: "highlight the
 * spell that's being recommended to change"): one change a row, an older rung to its newer rung
 * first, no spell on two rows. Which set is closest and how rows pair are unit-tested
 * (spellSetStage.test.mts, spellSetSuggest.test.mts, spellSetSwaps.test.mts).
 */
async function stepCompare(app: ElectronApplication, page: Page): Promise<void> {
  await suggested(page, 'heal')
  const box = await settle(() => countOf(page, '[data-testid="spell-suggest-save"]'), (n) => n === 1, { timeoutMs: 15_000 })
  check('2. the Suggested pane has the save box once the file\'s sets are read', box === 1)
  if (box !== 1) return
  const name = await page.$eval('[data-testid="spell-suggest-save-name"]', (el) => (el as HTMLInputElement).value).catch(() => '')
  check('2. …its name prefilled from the classes and kind', name === 'CL:Heal', name)
  check('2. …with Save as new set and Overwrite', (await countOf(page, '[data-testid="spell-suggest-save-new"]')) === 1 && (await countOf(page, '[data-testid="spell-suggest-overwrite"]')) === 1)
  const shown = await settle(
    () => page.$eval('[data-testid="spell-suggest-compare"] [role="combobox"]', (el) => el.textContent ?? '').catch(() => ''),
    (t) => t !== '',
    { timeoutMs: 15_000 }
  )
  check('2. the closest saved set is picked by default (Gamma Heals, on its older rungs)', shown.startsWith('Gamma Heals'), shown)
  const rows = await settle(() => swapsSeen(page), (r) => r.length > 0, { timeoutMs: 10_000 })
  const brief = rows.map((r) => `${r.kind}:${r.out}|${r.in}`).join('; ')
  check('2. the difference is a list of changes (upgrade, swap, add or drop)', rows.length > 0 && rows.every((r) => ['upgrade', 'swap', 'add', 'drop'].includes(r.kind)), brief)
  const gamma = FIXTURE_SETS[2].gems.length
  const outs = rows.map((r) => r.out).filter((s) => s !== '')
  check('2. …each of the saved set\'s spells at most once', new Set(outs).size === outs.length && outs.length <= gamma, outs.join(', '))
  const named = [...outs, ...rows.map((r) => r.in).filter((s) => s !== '')]
  check('2. …and no spell on two rows', new Set(named).size === named.length, brief)
  check('2. an older rung of the heal line is listed first, as an upgrade to its newer rung', rows[0]?.kind === 'upgrade' && rows[0].in !== '', brief)
  const header = await page.$eval('[data-testid="spell-suggest-swaps-header"]', (el) => el.textContent ?? '').catch(() => '')
  check('2. the header says how many spells to change in which set', /^To match the suggestion, change \d+ spells? in Gamma Heals:$/.test(header), header)
  check('2. one-click "Overwrite Gamma Heals" is offered', (await page.$eval('[data-testid="spell-suggest-closest-overwrite"]', (el) => el.textContent ?? '').catch(() => '')).includes('Gamma Heals'))
  await reveal(page, '[data-testid="spell-suggest"]')
  await shoot(app, page, '2-suggested-save-diff')
}

/**
 * STEP 2e: what the Loadout tab had, on the suggested set (owner, 2026-11-30: "loadout and spell set
 * should be combined into 1"). Buffs: the totals panel beside the list and the stacking line;
 * Combat: a gem's figures; Simulate upgrade on both. Pictures: merged-buffs, merged-combat.
 */
async function stepMerged(app: ElectronApplication, page: Page): Promise<void> {
  await suggested(page, 'buff')
  const panel = await settle(() => countOf(page, '[data-testid="buff-stats"]'), (n) => n === 1, { timeoutMs: 10_000 })
  check('2. Buffs: the "From your buffs" totals sit beside the list', panel === 1, `${String(panel)} panels`)
  const rows = await countOf(page, '[data-testid="buff-stat-row"]')
  check('2. …and add up at least one stat', rows > 0, `${String(rows)} rows`)
  check('2. Buffs: the stacking line says how sure it is', (await countOf(page, '[data-testid="spell-suggest-certainty"]')) === 1)
  check('2. Buffs: Simulate upgrade is there', (await countOf(page, '[data-testid="spell-suggest-tier"]')) === 1)
  const zero = await page.$eval('[data-testid="spell-suggest-tier-label"]', (el) => el.textContent ?? '').catch(() => '')
  check('2. …and at 0 it says "your ranks", not "base ranks"', zero === 'your ranks', zero)
  check('2. Buffs: the group strip is there', (await countOf(page, '[data-testid="loadout-party"]')) === 1)
  await reveal(page, '[data-testid="spell-suggest"]')
  await shoot(app, page, 'merged-buffs')
  await suggested(page, 'damage')
  const figures = await settle(
    () => page.$$eval('[data-testid="spell-suggest-figures"]', (els) => els.map((e) => e.textContent ?? '')).catch(() => [] as string[]),
    (t) => t.length > 0,
    { timeoutMs: 10_000 }
  )
  check('2. Combat: a gem shows its figures (dmg · dps · mana)', figures.some((t) => /\d+ dmg · \d+ dps · \d+ mana/.test(t)), figures.slice(0, 2).join(' | '))
  check('2. Combat: no totals panel beside a cast set', (await countOf(page, '[data-testid="buff-stats"]')) === 0)
  await reveal(page, '[data-testid="spell-suggest"]')
  await shoot(app, page, 'merged-combat')
}

/** STEP 2: the Suggested set. Returns the Heals names for the spell table Fill will read. */
export async function stepSuggested(app: ElectronApplication, page: Page): Promise<string[]> {
  const mounted = await settle(() => countOf(page, '[data-testid="spell-suggest"]'), (n) => n === 1, { timeoutMs: 15_000 })
  check('2. the Suggested set mounts', mounted === 1)
  if (mounted !== 1) return []
  const heals = await stepChips(page)
  await reveal(page, '[data-testid="spell-lines-view"]')
  await shoot(app, page, '2-suggested-heals')
  await stepUndead(app, page)
  await stepShowRanks(page)
  await stepCompare(app, page)
  await stepMerged(app, page)
  return heals
}

const PALETTE_CELL = '[data-testid="spell-sets-palette-cell"]'

/** The open spell card for one name: '' when none is open, else its note line ('-' with no note). */
function cardNote(page: Page, name: string): Promise<string> {
  return page
    .evaluate((n) => {
      const card = [...document.querySelectorAll('[data-testid="spell-hover-card"]')].find((e) => e.getAttribute('data-spell') === n)
      if (card === undefined) return ''
      return card.querySelector('[data-testid="spell-card-note"]')?.textContent ?? '-'
    }, name)
    .catch(() => '')
}

/** Hover the palette cell at `at`; the card's note for its spell once it opens. */
async function hoverCell(page: Page, at: number, name: string): Promise<string> {
  await page.mouse.move(1, 1)
  await settle(() => countOf(page, '[data-testid="spell-hover-card"]'), (n) => n === 0, { timeoutMs: 3_000 })
  await page.locator(PALETTE_CELL).nth(at).hover()
  return settle(() => cardNote(page, name), (t) => t !== '', { timeoutMs: 5_000 })
}

/** The palette's spells: names in order, and which buttons are greyed (disabled). */
async function paletteNow(page: Page): Promise<{ names: string[]; off: boolean[] }> {
  const names = await attrs(page, PALETTE_CELL, 'data-spell')
  const off = await page.$$eval('[data-testid="spell-sets-palette-spell"]', (els) => els.map((e) => (e as HTMLButtonElement).disabled)).catch(() => [])
  return { names, off }
}

/**
 * STEP 3, the palette's spell card (fork #13, 2026-12-05: the reporter asked for the gems' hover on the
 * palette too): a greyed spell (Buffs: not in the fixture's spell file; a disabled button, so the card
 * hangs on its wrapper) and a usable one (Heals, whose names the spec wrote into the file) each open the
 * app's spell card, no palette button keeps a native `title`, and a click on a filled gem's name picks
 * the gem rather than opening the spell page (`link={false}`). The palette is left on Buffs.
 */
async function stepPaletteCard(page: Page): Promise<void> {
  const buffs = await paletteNow(page)
  const titles = await countOf(page, '[data-testid="spell-sets-palette-spell"][title]')
  check('3. no palette spell keeps a native title (the card is the one tip)', titles === 0, `${String(titles)} with a title`)
  const grey = buffs.off.indexOf(true)
  if (grey >= 0) {
    const said = await hoverCell(page, grey, buffs.names[grey] ?? '')
    check('3. hovering a greyed palette spell opens the spell card, saying why', said === 'Not in your EverQuest spell file', `${buffs.names[grey] ?? ''}: ${said}`)
  } else note('3. no greyed palette spell to hover')
  await page.mouse.move(1, 1)
  await page.click('[data-testid="spell-sets-palette-heal"]')
  const heals = await settle(() => paletteNow(page), (p) => p.off.includes(false), { timeoutMs: 10_000 })
  const on = heals.off.indexOf(false)
  if (on >= 0) {
    const said = await hoverCell(page, on, heals.names[on] ?? '')
    check('3. …and a usable one (Heals) opens it too, with no note', said === '-', `${heals.names[on] ?? ''}: ${said}`)
  } else check('3. the Heals palette has a usable spell to hover', false, heals.names.join(', '))
  await page.mouse.move(1, 1)
  await page.click('[data-testid="spell-sets-palette-buff"]')
  await page.locator('[data-testid="spell-sets-slot"][data-gem="1"]').getByText('Center', { exact: true }).click()
  const picked = await settle(() => attrs(page, '[data-testid="spell-sets-slot"][data-selected="1"]', 'data-gem'), (g) => g[0] === '1', { timeoutMs: 5_000 })
  const spellPages = await countOf(page, '[data-testid="spell-page"]')
  check('3. a click on a filled gem\'s name picks that gem, no spell page', picked[0] === '1' && spellPages === 0, `picked ${picked.join(',')}, spell page ${String(spellPages)}`)
}

/** STEP 3: the Saved Set Workbench: the file's sets listed, the first one's gems, the Save Set line, Copies with Back up sets. */
/** A narrow window with the side menu open: the set's name is readable and its buttons are there. */
async function stepWorkbenchWidths(app: ElectronApplication, page: Page): Promise<void> {
  for (const width of [900, 1000, 1280]) {
    const sized = await resizeMainWindow(app, page, { width, height: 1000 })
    const room = await page.$eval('[data-testid="spell-sets-name"]', (el) => el.clientWidth)
    check(`3. at ${String(width)} px the set name box has room for a full name`, sized && room >= 120, `${String(room)} px`)
    await expectShownWhole(page, '[data-testid="spell-sets-name"], [data-testid="spell-sets-duplicate"], [data-testid="spell-sets-delete"]', `the workbench at ${String(width)} px`)
    await shoot(app, page, `3-workbench-${String(width)}`)
  }
}

export async function stepSavedSets(app: ElectronApplication, page: Page): Promise<boolean> {
  await page.click('[data-testid="spell-lines-pane-sets"]')
  const want = FIXTURE_SETS.map((s) => s.name)
  const listed = await settle(() => attrs(page, '[data-testid="spell-sets-set"]', 'data-set'), (n) => n.length === want.length, { timeoutMs: 20_000 })
  check('3. the character file\'s sets are listed, in the file\'s order', listed.join('|') === want.join('|'), listed.join('|'))
  const gems = await attrs(page, '[data-testid="spell-sets-slot"]', 'data-spell')
  check('3. …the first set is picked, its 14 gems with names from the player\'s spells_us.txt', gems.length === 14 && gems.includes('Courage'), gems.join(', '))
  check('3. there is no Edit sets step any more (owner, 2026-12-01)', (await countOf(page, '[data-testid="spell-sets-edit"]')) === 0)
  const status = await page.$eval('[data-testid="spell-sets-status"]', (el) => el.textContent ?? '').catch(() => '')
  check('3. the bar says the sets match the game file', status === 'All sets match the game file.', status)
  const palette = await settle(() => countOf(page, '[data-testid="spell-sets-palette-spell"]'), (n) => n > 0, { timeoutMs: 20_000 })
  check('3. the palette holds the suggested Buffs for Cleric 50', palette > 0, `${String(palette)} spells`)
  if (palette > 0) await stepPaletteCard(page)
  const line =await page.$eval('[data-testid="spell-sets-save-confirm"]', (el) => el.textContent ?? '').catch(() => '')
  check('3. the grey line names Options > Automations > "Save Set"', line.includes('Options > Automations > "Save Set"'), line)
  await shoot(app, page, '3-workbench')
  await stepWorkbenchWidths(app, page)
  await page.click('[data-testid="spell-sets-copies"]')
  await settle(() => countOf(page, '[data-testid="spell-sets-copies-dialog"]'), (n) => n === 1, { timeoutMs: 5_000 })
  await page.click('[data-testid="spell-sets-backup-now"]')
  const said = await settle(() => page.$eval('[data-testid="spell-sets-backup-said"]', (el) => el.textContent ?? '').catch(() => ''), (t) => t !== '', { timeoutMs: 10_000 })
  check('3. Copies: Back up sets answers', said !== '', said)
  const rows = await settle(() => countOf(page, '[data-testid="spell-sets-backup"]'), (n) => n > 0, { timeoutMs: 10_000 })
  check('3. …and the dialog lists a copy', rows > 0, `${String(rows)} rows`)
  await shoot(app, page, '3-saved-sets-copies')
  await page.click('[data-testid="spell-sets-copies-close"]')
  await settle(() => countOf(page, '[data-testid="spell-sets-copies-dialog"]'), (n) => n === 0, { timeoutMs: 5_000 })
  return listed.length === want.length
}

/**
 * STEP 7: the Buffs tab's pointer (fork #19; owner, 2026-12-04: "yes put that pointer on there to
 * redirect them"), a chip in the header row since 2026-12-05 (owner: "more obvious, maybe put it as a
 * chip"). The tab is left on another pane and another chip first, so the chip has to set both.
 */
export async function stepBuffsPointer(page: Page): Promise<void> {
  await page.click('[data-testid="nav-spells"]')
  await page.click('[data-testid="tab-spellLines"]')
  await settle(() => countOf(page, '[data-testid="spell-lines-view"]'), (n) => n === 1, { timeoutMs: 15_000 })
  await page.click('[data-testid="spell-lines-pane-lines"]')
  await suggested(page, 'heal')
  await page.click('[data-testid="spell-lines-pane-ref"]')
  await settle(() => countOf(page, '[data-testid="spell-suggest"]'), (n) => n === 0, { timeoutMs: 15_000 })
  await page.click('[data-testid="nav-buffs"]')
  const chip = await settle(
    () =>
      page
        .$eval('[data-testid="buffs-spellsets-link"]', (el) => ({
          text: el.textContent ?? '',
          chip: el.classList.contains('MuiChip-clickable'),
          // In the header row, beside the "N active · N tracked" chip.
          header: Array.from(el.parentElement?.children ?? []).some((s) => / active · \d+ tracked$/.test(s.textContent ?? ''))
        }))
        .catch(() => ({ text: '', chip: false, header: false })),
    (c) => c.text !== '',
    { timeoutMs: 15_000 }
  )
  check('7. the Buffs tab points to the buff stacking set with a chip in its header row', chip.text === 'Best buffs for your class and level' && chip.chip && chip.header, JSON.stringify(chip))
  await page.click('[data-testid="buffs-spellsets-link"]')
  const view = await settle(() => countOf(page, '[data-testid="spell-suggest"]'), (n) => n === 1, { timeoutMs: 15_000 })
  check('7. …the chip opens Spells > Spell sets on the Suggested pane', view === 1 && (await countOf(page, '[data-testid="spell-lines-view"]')) === 1)
  const on = await chipOn(page, '[data-testid="spell-suggest-buff"]')
  const kinds = await settle(() => attrs(page, '[data-testid="spell-suggest-list"]', 'data-kind'), (k) => k[0] === 'buff', { timeoutMs: 15_000 })
  check('7. …with Buffs picked and its list drawn', on === true && kinds[0] === 'buff', `Buffs pressed: ${String(on)}, list: ${kinds.join(',')}`)
}
