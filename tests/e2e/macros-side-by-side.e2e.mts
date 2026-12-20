/**
 * Headless Electron spec for THE MACROS TAB'S SIDE BY SIDE (fork #32: "have Loadouts from two different loadouts
 * side-by-side, and drag and drop Macros from one loadout to the other ... I don't see a way to delete Macros").
 *
 * Two loadouts of one character and a third character's are staged. At full width: a click lights up Edit, Duplicate here and
 * Delete over the buttons; each does it, says so and is undone. Side by side: a plain drag moves across, onto a used
 * button swaps, Ctrl copies; the line over the buttons says which while dragging; one Undo takes back both sides; each
 * side counts its own changes and reviews its own file; the second loadout is picked from a list; the same is done from
 * the keyboard's form; a library row on a used button still asks; a narrow window stacks the two. Nothing is sent. What
 * a move does to the library, and the words, are tests/macroButtonMoves.test.mts.
 *
 * Run: `npm run test:e2e -- macros-side-by-side`.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { buildIfStale, check, dumpArtifacts, failures, reportRun, settle } from './appHarness.mjs'
import { mainWindow, resizeMainWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'
import { shootWindow } from './windowShot.mjs'

const LEFT = '[data-testid="macro-side-left"]'
const RIGHT = '[data-testid="macro-side-right"]'
const id = (testid: string): string => `[data-testid="${testid}"]`

/** One character file: its macros as `[page, button, name]`, and the macro buttons its first hotbar points at. */
function writeFileOf(installDir: string, file: string, macros: readonly [number, number, string][], hotbar: readonly number[]): string {
  const path = join(installDir, file)
  const lines = ['[HotButtons]', ...hotbar.map((n, i) => `Page1Button${String(i + 1)}=E${String(n)},@-1,0000000000000000,0,,`), '[Socials]']
  for (const [page, button, name] of macros) {
    const key = `Page${String(page)}Button${String(button)}`
    lines.push(`${key}Name=${name}`, `${key}Color=0`, `${key}Line1=/say ${name}`)
  }
  writeFileSync(path, `${lines.join('\r\n')}\r\n`, 'latin1')
  return path
}

const textOf = (page: Page, selector: string): Promise<string> => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', selector)

/** Waits until the text of `selector` passes; checks it. */
async function says(page: Page, name: string, selector: string, ok: (text: string) => boolean): Promise<void> {
  const text = await settle(() => textOf(page, selector), ok, { timeoutMs: 10_000 })
  check(name, ok(text), text)
}

const slotOf = (side: string, slot: string): string => `${side} [data-slot="${slot}"]`

type DragStep = 'over' | 'drop'

/**
 * A drag from one element to another, dispatched in the page with one DataTransfer (playwright's own does not reach
 * Electron's hidden window). `over` stops with the drag held over the target; `drop` lets go. Two steps of one drag
 * share the DataTransfer through `window`.
 */
async function drag(page: Page, from: string, to: string, opts: { ctrl?: boolean; until?: DragStep } = {}): Promise<void> {
  const ctrlKey = opts.ctrl ?? false
  await page.evaluate(
    ([a, b, ctrl]) => {
      const dataTransfer = new DataTransfer()
      const init = { bubbles: true, cancelable: true, dataTransfer, ctrlKey: ctrl }
      document.querySelector(a)?.dispatchEvent(new DragEvent('dragstart', init))
      ;(window as unknown as { dragged: DataTransfer }).dragged = dataTransfer
      document.querySelector(b)?.dispatchEvent(new DragEvent('dragover', init))
    },
    [from, to, ctrlKey] as const
  )
  // The page marks the drag a moment after it starts; the next dragover is what a real mouse keeps sending.
  await page.waitForTimeout(50)
  await page.evaluate(
    ([b, ctrl]) => {
      const { dragged } = window as unknown as { dragged: DataTransfer }
      document.querySelector(b)?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dragged, ctrlKey: ctrl }))
    },
    [to, ctrlKey] as const
  )
  if (opts.until !== 'over') await letGo(page, from, to, ctrlKey)
}

async function letGo(page: Page, from: string, to: string | null, ctrl = false): Promise<void> {
  await page.evaluate(
    ([a, b, ctrlKey]) => {
      const { dragged } = window as unknown as { dragged: DataTransfer }
      const init = { bubbles: true, cancelable: true, dataTransfer: dragged, ctrlKey }
      if (b !== null) document.querySelector(b)?.dispatchEvent(new DragEvent('drop', init))
      document.querySelector(a)?.dispatchEvent(new DragEvent('dragend', init))
    },
    [from, to, ctrl] as const
  )
}

const has = (word: string) => (text: string): boolean => text.includes(word)
const status = (side: string): string => `${side} ${id('macro-game-status')}`

/** One loadout at full width: the actions over the buttons. */
async function oneLoadout(page: Page): Promise<void> {
  const view = id('macro-file-detail')
  await says(page, 'the line over the buttons says the rules', id('macro-drag-hint'), (t) => t === 'Drag moves. Ctrl + drag copies. Drop on a macro to swap.')
  check('with no button picked, the actions are there and greyed out', await page.evaluate(() => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid="macro-actions"] button')).every((b) => b.disabled)))
  await page.click(slotOf(view, '2:1'))
  await says(page, 'the actions are Edit, Duplicate here and Delete, and no copy across with one loadout open', id('macro-actions'), (t) => t === 'EditDuplicate hereDelete')
  const inSight = await page.evaluate(() => {
    const at = document.querySelector('[data-testid="macro-action-delete"]')?.getBoundingClientRect()
    const box = document.querySelector('[data-testid="macro-game-bar"]')?.getBoundingClientRect()
    return at !== undefined && box !== undefined && at.bottom < box.top
  })
  check('…and they are in sight without scrolling, in a window of the default size', inSight)
  await page.click(id('macro-action-edit'))
  const focused = await settle(() => page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value ?? ''), (v) => v === 'Assist', { timeoutMs: 5000 })
  check('Edit puts the cursor in its name', focused === 'Assist', focused)
  await page.click(id('macro-action-duplicate'))
  await says(page, 'Duplicate here puts a copy on the first empty button of the page', slotOf(view, '2:3'), has('Assist'))
  await says(page, '…and says where', id('macros-toast'), has('Copied Assist to page 2, button 3.'))
  await page.click(slotOf(view, '2:1'))
  await page.click(id('macro-action-delete'))
  await says(page, 'Delete empties the button', slotOf(view, '2:1'), (t) => !t.includes('/say Assist'))
  await says(page, '…says the macro stays in the library, and warns about the hotbar that fires it', id('macros-toast'), (t) => t.includes('Deleted Assist from page 2, button 1. It stays in your library.') && t.includes('1 hotbar button will change'))
  await says(page, '…and both are changes not in the game yet', id('macro-game-status'), has('2 changes'))
  await page.click(id('macros-toast-undo'))
  await says(page, "the message's Undo brings it back", slotOf(view, '2:1'), has('/say Assist'))
  await page.click(id('macro-undo'))
  await says(page, 'Undo takes the duplicate away', id('macro-game-status'), has('Matches the game.'))
}

/** The drags between two loadouts. */
async function dragsAcross(page: Page): Promise<void> {
  await drag(page, slotOf(LEFT, '2:1'), slotOf(RIGHT, '2:5'), { until: 'over' })
  await says(page, 'while dragging, the line says it moves', id('macro-drag-hint'), (t) => t === 'Moving. Hold Ctrl to copy.')
  await letGo(page, slotOf(LEFT, '2:1'), slotOf(RIGHT, '2:5'))
  await says(page, 'a drag to the other loadout puts the macro there', slotOf(RIGHT, '2:5'), has('Assist'))
  await says(page, '…and takes it off the first', slotOf(LEFT, '2:1'), (t) => !t.includes('/say Assist'))
  await says(page, '…the left loadout has its own unsent change', status(LEFT), has('1 change'))
  await says(page, '…and the right one its own', status(RIGHT), has('1 change'))
  await says(page, '…the line is back to the rules', id('macro-drag-hint'), has('Drag moves.'))
  await page.click(id('macro-undo'))
  await says(page, 'one Undo takes it back on the right', status(RIGHT), has('Matches the game.'))
  await says(page, '…and on the left', status(LEFT), has('Matches the game.'))
  check("…and the move's message goes with it, so its Undo cannot take back something else", await settle(() => page.$(id('macros-toast-undo')).then((el) => el === null), (gone) => gone, { timeoutMs: 3000 }))

  await drag(page, slotOf(LEFT, '2:1'), slotOf(RIGHT, '2:1'), { until: 'over' })
  await says(page, 'over a used button the line says the two swap', id('macro-drag-hint'), has('Swapping with Mez.'))
  await letGo(page, slotOf(LEFT, '2:1'), slotOf(RIGHT, '2:1'))
  await says(page, 'the drop swaps them with no question', slotOf(LEFT, '2:1'), has('Mez'))
  await says(page, '…on both sides', slotOf(RIGHT, '2:1'), has('Assist'))
  check('…no Replace or Swap menu opens', (await page.$(id('macro-drop-choice'))) === null)
  await page.click(id('macro-undo'))

  await drag(page, slotOf(LEFT, '2:1'), slotOf(RIGHT, '2:1'), { ctrl: true, until: 'over' })
  await says(page, 'with Ctrl held the line says it copies, over what', id('macro-drag-hint'), (t) => t === 'Copying over Mez. Let go of Ctrl to move.')
  await letGo(page, slotOf(LEFT, '2:1'), slotOf(RIGHT, '2:1'), true)
  await says(page, 'Ctrl + drag replaces the used button', slotOf(RIGHT, '2:1'), has('Assist'))
  await says(page, '…leaves the first loadout as it is', status(LEFT), has('Matches the game.'))
  await says(page, '…and says what happened to the old one', id('macros-toast'), has('Copied Assist over Mez'))
}

/** Each side's own Review and send, the copy button, the list of loadouts and the form for the keyboard. */
async function sidesApart(page: Page): Promise<void> {
  await page.click(`${RIGHT} ${id('macro-file-send')}`)
  await says(page, 'Review and send on the right is for its own file', id('macro-send-dialog'), (t) => t.includes('Primitive_freeport_LO2.ini') && t.includes('Assist') && t.includes('On a hotbar'))
  await page.click(id('macro-send-cancel'))
  await page.waitForSelector(id('macro-send-dialog'), { state: 'detached', timeout: 10_000 })
  check('the left has nothing to send', (await page.$(`${LEFT} ${id('macro-file-send')}`)) === null)
  await page.click(id('macro-undo'))

  await page.click(slotOf(LEFT, '2:2'))
  await page.click(id('macro-action-copy-across'))
  await says(page, 'Copy to other loadout puts it on its first empty button', slotOf(RIGHT, '2:3'), has('Pet'))
  await says(page, '…and it stays on the first', slotOf(LEFT, '2:2'), has('Pet'))
  await page.click(id('macro-undo'))

  await page.click(slotOf(LEFT, '2:2'))
  await page.click(id('macro-slot-move'))
  await page.click(`${id('macro-move-loadout')} [role="combobox"]`)
  await page.click('li[role="option"]:has-text("Loadout 2")')
  await says(page, 'without the mouse: the form picks the other loadout, and says what a used button does', id('macro-move-swap'), has('Rez is there: Move swaps the two, Copy replaces it.'))
  await page.click(id('macro-move-confirm'))
  await says(page, '…and Move swaps across', slotOf(LEFT, '2:2'), has('Rez'))
  await page.click(id('macro-undo'))

  await drag(page, id('macro-shelf-row'), slotOf(RIGHT, '2:1'))
  check('a library row dropped on a used button of the second loadout still asks Replace or Swap', await page.waitForSelector(id('macro-drop-replace'), { timeout: 10_000 }).then(() => true, () => false))
  await page.keyboard.press('Escape')
  await page.waitForSelector(id('macro-drop-choice'), { state: 'detached', timeout: 10_000 })

  await page.click(`${RIGHT} ${id('macro-side-pick')} [role="combobox"]`)
  const options = await settle(() => page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="macro-side-option"]'), (o) => o.textContent ?? '')), (o) => o.length > 0, { timeoutMs: 10_000 })
  check("the second side lists every other loadout, another character's too", options.length === 2, options.join(' | '))
  await page.click(`${id('macro-side-option')}:not(.Mui-selected)`)
  await says(page, 'picking one shows it', slotOf(RIGHT, '2:1'), has('Track'))
}

/** Whether the two sides stand beside each other, and whether the page is wider than its window. */
const placed = (page: Page): Promise<{ beside: boolean; wide: number }> =>
  page.evaluate(
    ([l, r]) => {
      const a = document.querySelector(l)?.getBoundingClientRect()
      const b = document.querySelector(r)?.getBoundingClientRect()
      const scroller = document.querySelector('[data-testid="macro-side-by-side"]')
      return { beside: a !== undefined && b !== undefined && Math.abs(a.top - b.top) < 2 && b.left >= a.right, wide: scroller === null ? -1 : scroller.scrollWidth - scroller.clientWidth }
    },
    [LEFT, RIGHT] as const
  )

async function main(): Promise<void> {
  buildIfStale()
  const launched = await launchOnFixture('e2e-copy.log')
  const { installDir } = launched.log
  const files = [
    writeFileOf(installDir, 'Primitive_freeport_LO1.ini', [[2, 1, 'Assist'], [2, 2, 'Pet'], [3, 1, 'Way 1']], [12]),
    writeFileOf(installDir, 'Primitive_freeport_LO2.ini', [[2, 1, 'Mez'], [2, 2, 'Rez']], [12]),
    writeFileOf(installDir, 'Othertest_oggok_LO1.ini', [[2, 1, 'Track']], [])
  ]
  const before = files.map((f) => readFileSync(f, 'latin1'))
  let page: Page | null = null
  try {
    page = await mainWindow(launched.app)
    await resizeMainWindow(launched.app, page, { width: 1280, height: 860 })
    await page.waitForSelector(id('nav-macros'), { timeout: 60_000 })
    await page.click(id('nav-macros'))
    await page.waitForSelector(id('macro-slot'), { timeout: 30_000 })
    await page.click(`${id('macro-character')}:has-text("Primitive")`)
    await page.click(`${id('macro-loadout')} >> nth=0`)
    await oneLoadout(page)
    await page.click(slotOf(id('macro-file-detail'), '2:1'))
    await shootWindow(launched.app, page, 'macros-one')
    // On a wide window the controls stood at its far right, where nobody saw them (owner, 2026-12-16).
    await resizeMainWindow(launched.app, page, { width: 1920, height: 1040 })
    const far = await settle(() => (page as Page).evaluate(() => {
      const [view, side, tools] = ['macro-file-detail', 'macro-side-toggle', 'macro-select-toggle'].map((t) => document.querySelector(`[data-testid="${t}"]`)?.getBoundingClientRect().left ?? -1)
      const tabs = Array.from(document.querySelectorAll('[data-testid="macro-set-page"]')).at(-1)?.getBoundingClientRect().right ?? -1
      return { side: Math.round(side - view), tools: Math.round(tools - tabs) }
    }), (x) => x.side >= 0 && x.side < 20 && x.tools > 0 && x.tools < 40, { timeoutMs: 5000 })
    check('on a wide window Side by side starts the row and the tools follow the page tabs', far.side >= 0 && far.side < 20 && far.tools > 0 && far.tools < 40, JSON.stringify(far))
    await shootWindow(launched.app, page, 'macros-one-1920')
    await resizeMainWindow(launched.app, page, { width: 1280, height: 860 })
    await page.click(id('macro-side-toggle'))
    check('Side by side opens a second loadout beside the first', await page.waitForSelector(RIGHT, { timeout: 10_000 }).then(() => true, () => false))
    await says(page, '…the other loadout of the same character', `${RIGHT} ${id('macro-side-pick')}`, has('Primitive, Loadout 2'))
    const wide = await placed(page)
    check('the two stand side by side in a window of the default size, with nothing cut off', wide.beside && wide.wide <= 0, JSON.stringify(wide))
    await dragsAcross(page)
    await shootWindow(launched.app, page, 'macros-two')
    await sidesApart(page)
    await resizeMainWindow(launched.app, page, { width: 1920, height: 1040 })
    await page.click(slotOf(LEFT, '2:1'))
    await shootWindow(launched.app, page, 'macros-two-1920')
    await resizeMainWindow(launched.app, page, { width: 900, height: 860 })
    const narrow = await settle(() => placed(page as Page), (p) => !p.beside, { timeoutMs: 10_000 })
    check('a narrow window stacks the two, with nothing cut off', !narrow.beside && narrow.wide <= 0, JSON.stringify(narrow))
    await shootWindow(launched.app, page, 'macros-two-900')
    await page.click(id('macro-side-toggle'))
    check('Close side by side shows one loadout again', await page.waitForSelector(id('macro-file-detail'), { timeout: 10_000 }).then(() => true, () => false) && (await page.$(RIGHT)) === null)
    check('the game files are byte for byte as they were', files.every((f, i) => readFileSync(f, 'latin1') === before[i]))
    if (failures.length) await dumpArtifacts(page, 'macros-side-by-side-FAIL')
  } finally {
    await launched.close()
  }
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error —', err)
  process.exitCode = 1
})
