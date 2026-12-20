/**
 * THE GEAR TAB'S ROW HOVER (JOS-338, JOS-344; one card in Best in slot's look since 2026-12-12, owner:
 * "use the same one we have built on the gear best in slot") — hover a search row and the app draws the
 * item against what you wear where it would go, Worn | This item | Diff, WHERE A HUMAN CAN SEE IT.
 *
 * ---------------------------------------------------------------------------
 * THE LESSON THIS FILE EXISTS TO CARRY: DOM PRESENCE IS NOT VISIBILITY
 * ---------------------------------------------------------------------------
 *
 * The first version of this module asserted that the card was in the DOM and what it said, and
 * every one of those assertions was green while the owner's screen showed NOTHING. Measured in a
 * headless run at the default window size: viewport 1268 wide, the anchored full-width `<tr>`
 * ending at x=1251, and the card drawn from x=1265 to x=1520 — three pixels of it inside the
 * glass. A card can be present, correct, readable by `textContent` and completely invisible.
 *
 * So the containment check below is not a nicety, it is the point: at the DEFAULT window size and
 * again at a NARROW one, the card's box must lie inside the viewport. `checkCardOnScreen` is
 * exported because the Exaltations browser's donor rows mount the same card (JOS-344 part 3) and
 * one law wants one instrument.
 *
 * TWO MEASURED TRAPS IN THAT INSTRUMENT, both worth knowing before editing it:
 *
 *   1. THE PAINTED RECT IS NOT THE LAYOUT RECT IN THIS HARNESS. `EQ_E2E=1` never shows the window,
 *      so it is never composited, and MUI's `Grow` transition freezes at its opening
 *      `scale(0.75, 0.5625)` — measured: the tooltip's computed transform stays that matrix
 *      forever, and a card whose layout box is 580px wide paints as 435px centred on the transform
 *      origin. That is a box 25% too SMALL and 37px too far right, which flatters every containment
 *      check ever written against it. So the box is reconstructed from the layout instead: climb
 *      the `offsetParent` chain to the POPPER — the outermost box below `body`, and the only one
 *      here whose transform is a pure TRANSLATE — and add the untransformed `offsetLeft/offsetTop`
 *      of everything below it. That is the geometry the user gets the moment the window paints.
 *      (Measured while writing this: the frozen scale sits on `.MuiTooltip-tooltip`, which is
 *      itself an `offsetParent`, so "the element's own offsetParent" is NOT far enough up.)
 *
 * WHAT ELSE NEEDS A REAL APP, given `tests/gearCompareText.test.mts` owns the join, the rows and every
 * word, and the popper guarantees are source-pinned without a DOM:
 *
 *   1. A REAL POINTER ON A REAL ROW OPENS IT. The anchor, MUI's popper, the `plannerInventory` IPC
 *      and main's parse of the staged dump are four separate parts, and only a running app has all
 *      four.
 *   2. THE WORN LINE IS THE STAGED DUMP'S. The host spec stages the committed
 *      `Primitive_freeport-Inventory.txt` into the throwaway install, so `Primary  Thelvorn, Blade
 *      of Light +5` and `Secondary  Whitened Treant Fists` are facts on disk that have to travel
 *      main's parser, `equippedHosts`' cell assignment, the IPC and the renderer join to reach a
 *      hovered row.
 *   3. THE JOS-143 REGRESSION, WHICH IS THE STANDING RISK OF THE FEATURE. This table has carried
 *      "no popper on these dense rows" since it shipped, because twice (JOS-127, JOS-143) a card
 *      belonging to a row under a dropdown toolbar opened upward across it and ate the clicks aimed
 *      at the controls. So the card is opened and then, WITH IT OPEN, the toolbar's era toggle and
 *      search box, the row's own wish heart (JOS-335) and the item name's Loot link are all
 *      hit-tested — `document.elementFromPoint` skips a `pointer-events: none` node, so this
 *      measures exactly what "the click still lands" means.
 *   4. IT CLOSES WHEN THE POINTER LEAVES (JOS-293's leave discipline, measured rather than trusted).
 *
 * IT LEAVES THE TAB AS IT FOUND IT: search box empty, both pickers cleared, the window back at the
 * size and minimum it arrived with, pointer parked off the table, no card open — the steps after it
 * in `gear.e2e.mts` were written against that state.
 */
import type { ElectronApplication, Page } from 'playwright-core'
import { check, countOf, hoverAt, note, settle, settleGone, settleStable } from './appHarness.mjs'
import { expectNoBrokenWords } from './layoutGuards.mjs'
import { eraChip } from './eraFilterSteps.mjs'
import { pickColumns } from './gearColumnSteps.mjs'
import { clearPicks, pickIn } from './gearFilterSteps.mjs'
import { shootWindow } from './windowShot.mjs'
import type { GearRow } from '../../src/shared/planner/gear'

const ROW = '[data-testid="gear-row"]'
/** The one card the row hover draws (2026-12-12) — exported for the Exaltations side. */
export const CARD = '[data-testid="gear-compare-card"]'
const SEARCH = '[data-testid="gear-search"] input'
const SLOT_PICKER = '[data-testid="gear-slot"]'
const WEAPON_PICKER = '[data-testid="gear-weapon"]'
const COUNT = '[data-testid="gear-count"]'
/** The Source cell, and the card the row's one popper shows there instead of the comparison (owner, 2026-12-12). */
const SOURCE_CELL = '[data-testid="gear-cell-source"]'
export const SOURCE_CARD = '[data-testid="gear-source-card"]'
const WISH = '[data-testid="gear-wish"]'
const NAME_LINK = '[data-testid="planner-donor-name"]'
const TIER_SLIDER = '[data-testid="gear-tier-slider"] input[type="range"]'
const AMPLIFIED = '[data-testid="gear-amplified"] input, input[data-testid="gear-amplified"]'
const UPGRADE_LABEL = '[data-testid="gear-upgrade-label"]'

/** Below the app's own 900px minimum ON PURPOSE — see `stepNarrow`. */
const NARROW_W = 760

const rowOf = (key: string): string => `${ROW}[data-item-key="${key}"]`

const until = (fn: () => Promise<boolean>, ms: number): Promise<boolean> => settle(fn, (ok) => ok, { timeoutMs: ms })

/** `"212 of 6,814 items"` → 212: the readout is the only place the filtered total is stated. */
async function shownCount(page: Page): Promise<number> {
  const text = await page.evaluate((s) => (document.querySelector(s) as HTMLElement | null)?.innerText ?? '', COUNT)
  return Number((/[\d,]+/.exec(text)?.[0] ?? '0').replace(/,/g, ''))
}

/** One worn line of the open card. */
interface WornRead {
  cell: string
  text: string
  /** the dump says the place is bare */
  empty: boolean
}

/** One compare table of the open card: its place(s), headers, and each row's cells. */
interface TableRead {
  cell: string
  heads: string[]
  rows: string[][]
  /** each row's hover title ('' for none): the Both hands row explains itself there */
  titles: string[]
}

interface CardRead {
  present: boolean
  item: string
  worn: WornRead[]
  tables: TableRead[]
  text: string
  /** the slider line, and whether it admits a simulation (the slider past base) */
  slider: string
  simulated: boolean
  twoHand: boolean
  freshness: string
  /** the no-dump hint */
  noDump: boolean
}

const NO_CARD: CardRead = { present: false, item: '', worn: [], tables: [], text: '', slider: '', simulated: false, twoHand: false, freshness: '', noDump: false }

/**
 * Read the open card.
 *
 * NO NAMED FUNCTION BINDINGS inside `page.evaluate` (repo law — tsx/esbuild's `keepNames` wraps
 * `const f = …` in a `__name` helper that lives in the NODE bundle, and the page dies on
 * `ReferenceError: __name is not defined`). Inline callbacks are fine; a `const` one is not.
 */
export function readCard(page: Page): Promise<CardRead> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null
    if (!el) return { present: false, item: '', worn: [], tables: [], text: '', slider: '', simulated: false, twoHand: false, freshness: '', noDump: false }
    const slider = el.querySelector('[data-testid="gear-compare-slider"]')
    return {
      present: true,
      item: el.getAttribute('data-item-key') ?? '',
      worn: Array.from(el.querySelectorAll('[data-testid="gear-compare-worn"]')).map((w) => ({
        cell: w.getAttribute('data-cell') ?? '',
        text: (w.textContent ?? '').trim(),
        empty: w.querySelector('[data-testid="compare-worn-empty"]') !== null
      })),
      tables: Array.from(el.querySelectorAll('[data-testid="gear-compare-table"]')).map((t) => ({
        cell: t.getAttribute('data-cell') ?? '',
        heads: Array.from(t.querySelectorAll('th')).map((h) => (h.textContent ?? '').trim()),
        rows: Array.from(t.querySelectorAll('tbody tr')).map((r) => Array.from(r.querySelectorAll('td')).map((d) => (d.textContent ?? '').trim())),
        titles: Array.from(t.querySelectorAll('tbody tr')).map((r) => r.getAttribute('title') ?? '')
      })),
      text: el.innerText,
      slider: (slider?.textContent ?? '').trim(),
      simulated: slider?.getAttribute('data-simulated') === 'true',
      twoHand: el.querySelector('[data-testid="gear-compare-twohand"]') !== null,
      freshness: (el.querySelector('[data-testid="gear-compare-freshness"]')?.textContent ?? '').trim(),
      noDump: el.querySelector('[data-testid="gear-compare-nodump"]') !== null
    }
  }, CARD)
}

/** One box in viewport coordinates. */
interface Box {
  l: number
  t: number
  r: number
  b: number
}

/** The LAYOUT geometry of the open card — see trap 1 in the header for why not `getBoundingClientRect`. */
function cardGeometry(page: Page): Promise<{ vw: number; vh: number; card: Box | null }> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null
    let card: { l: number; t: number; r: number; b: number } | null = null
    if (el) {
      // Climb the offsetParent chain to the POPPER — the outermost box before `body`, and the only
      // one in this subtree whose own transform is a pure translate, so its client rect is honest.
      // No named `const` function bindings in here: `keepNames` would emit a `__name` helper.
      let node = el
      let dx = 0
      let dy = 0
      while (node.offsetParent instanceof HTMLElement && node.offsetParent !== document.body) {
        dx += node.offsetLeft
        dy += node.offsetTop
        node = node.offsetParent
      }
      const base = node.getBoundingClientRect()
      const l = node === el ? base.left : base.left + dx
      const t = node === el ? base.top : base.top + dy
      card = { l: Math.round(l), t: Math.round(t), r: Math.round(l + el.offsetWidth), b: Math.round(t + el.offsetHeight) }
    }
    return { vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight, card }
  }, CARD)
}

const say = (b: Box | null): string => (b === null ? 'absent' : `x ${String(b.l)}→${String(b.r)}  y ${String(b.t)}→${String(b.b)}`)

/**
 * THE ASSERTION THE OFF-SCREEN DEFECT WOULD HAVE FAILED, and the one the shipped spec never made: the
 * card is inside the window, every edge. The geometry is allowed to STOP MOVING first
 * (`settleStable`) — popper places, then re-places once the modifiers have measured it.
 */
export async function checkCardOnScreen(page: Page, label: string): Promise<void> {
  await settleStable(() => cardGeometry(page).then((g) => JSON.stringify(g)), { timeoutMs: 10_000 })
  const { card, vw, vh } = await cardGeometry(page)
  if (!check(`${label}: the card is drawn`, card !== null, say(card))) return
  if (card === null) return
  check(`${label}: the card is inside the window — every edge of it`, card.l >= 0 && card.t >= 0 && card.r <= vw && card.b <= vh, `${say(card)} in a ${String(vw)}×${String(vh)} viewport`)
}

/**
 * Is the control the thing at its own centre, or has something been drawn over it?
 *
 * BORROWED VERBATIM FROM `levelingLayoutSteps.mts` (JOS-289), where the same question was asked of
 * a spilling panel. Returns a WORD, so a failure names what covered the control instead of just
 * saying false.
 */
export function hitTest(page: Page, s: string): Promise<string> {
  return page.evaluate((q) => {
    const el = document.querySelector(q)
    if (!el) return 'absent'
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return 'collapsed to nothing'
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    if (!top) return 'nothing at its centre'
    if (el.contains(top) || top.contains(el)) return 'hit'
    return `covered by ${top.tagName}.${String(top.className).slice(0, 40)}`
  }, s)
}

/**
 * Resize and WAIT FOR THE CONDITION (wave E3) — the `levelingLayoutSteps.resizeTo` pattern, which
 * reads the renderer's own viewport first because a resize crosses Electron, the OS, Chromium's
 * layout and React before anything measurable moves. Exported: the exalt side narrows too.
 */
export async function resizeTo(app: ElectronApplication, page: Page, width: number, height: number): Promise<number> {
  const win = await app.browserWindow(page)
  await win.evaluate((w, b) => {
    // Below the app's own 900px minimum nothing would move at all; the combat dashboard's narrow
    // step lifts the same floor for the same reason, and the caller puts it back.
    w.setMinimumSize(360, 360)
    w.setBounds({ ...w.getBounds(), width: b.w, height: b.h })
  }, { w: width, h: height })
  return settle(() => page.evaluate(() => document.documentElement.clientWidth), (v) => Math.abs(v - width) <= 24, {
    timeoutMs: 15_000
  })
}

/** Put the app's own window minimum back, so a narrow step cannot leak a 360px app. */
export async function restoreMinimum(app: ElectronApplication, page: Page): Promise<void> {
  const win = await app.browserWindow(page)
  await win.evaluate((w) => {
    w.setMinimumSize(900, 600)
  })
}

/** Point at something and wait for its card to have an ANSWER in it, not merely to be in the DOM. */
export async function openCardOn(page: Page, selector: string, key: string): Promise<CardRead> {
  if (!(await hoverAt(page, selector, 0.5, 0.5))) return NO_CARD
  return settle(() => readCard(page), (c) => c.present && c.item === key, { timeoutMs: 20_000 })
}

/**
 * The same, AFTER A RESIZE — which is a different question and needs a different instrument.
 *
 * `resizeTo` returns as soon as the renderer AGREES about the viewport width, and the layout inside
 * it keeps moving for a few frames after that. A hover aimed at where a row USED to be lands on the
 * row above it and opens nothing. So the anchor's own box is allowed to stop moving first, and the
 * hover is given a second attempt — a lost pointer is not a missing card.
 */
export async function openCardSettled(page: Page, selector: string, key: string): Promise<CardRead> {
  await settleStable(
    () =>
      page.evaluate((q) => {
        const r = document.querySelector(q)?.getBoundingClientRect()
        return r ? `${String(Math.round(r.left))},${String(Math.round(r.top))},${String(Math.round(r.width))}` : 'gone'
      }, selector),
    { timeoutMs: 15_000 }
  )
  const first = await openCardOn(page, selector, key)
  if (first.present) return first
  await closeCard(page)
  return openCardOn(page, selector, key)
}

/** Move the pointer off the list and prove the card went with it. */
export async function closeCard(page: Page): Promise<boolean> {
  await page.mouse.move(4, 4)
  await settleGone(page, CARD, { timeoutMs: 10_000 })
  return (await countOf(page, CARD)) === 0
}

/** The table's columns, left to right as the swap goes: Worn, the item, the Diff (owner, 2026-12-12). */
const HEADS = ['Stat', 'Worn', 'This item', 'Diff']

/**
 * 1. THE CARD, ON THE ROW THE HOST SPEC ALREADY PINS.
 *
 * Thelvorn is a PRIMARY item and the staged dump wears one at +5, so this row proves the whole chain:
 * one worn line naming the dump's copy at its own +N, and since it is the item worn there, no table and
 * Best in slot's "You already wear this item here." The slider is at base, so the slider line admits
 * no simulation, and the dump's age rides the card.
 */
async function stepCardOpens(page: Page, base: GearRow): Promise<boolean> {
  await page.fill(SEARCH, base.name, { timeout: 15_000 })
  const onScreen = await until(async () => (await countOf(page, rowOf(base.key))) === 1, 20_000)
  if (!check('the comparison step has its row on screen', onScreen)) return false
  check('no card is open until something is pointed at', (await countOf(page, CARD)) === 0)

  const card = await openCardOn(page, rowOf(base.key), base.key)
  if (!check('pointing at a gear row opens its comparison card', card.present, JSON.stringify(card).slice(0, 200))) return false
  check('…about the row the pointer is on', card.item === base.key, card.item)
  check(
    'the card names the one place this item would go, and what the staged dump has there at its own +N',
    card.worn.length === 1 && card.worn[0].cell === 'PRIMARY' && card.worn[0].text.includes('Thelvorn, Blade of Light +5'),
    JSON.stringify(card.worn)
  )
  check('the worn line comes first, then the item', card.text.indexOf('Worn:') >= 0 && card.text.indexOf('Worn:') < card.text.indexOf('This item:'), card.text.slice(0, 160))
  check('the same item worn there: no table, and the card says so', card.tables.length === 0 && card.text.includes('You already wear this item here.'), card.text.slice(0, 240))
  check('…and the slider line says both are at base, no simulation', card.slider.startsWith('Both at +0 (the slider)') && !card.simulated, card.slider)
  check('the card says how old the dump making that claim is', card.freshness.includes('inventory dump') && card.freshness.includes('updated'), card.freshness || '(no line)')
  check('…and does not offer the run-the-command hint, because there IS a dump', !card.noDump)
  // The card names the item, so the name carries no native tooltip on top of it (owner, 2026-12-12).
  const nameTitle = await page.evaluate((q) => document.querySelector(q)?.getAttribute('title') ?? null, `${rowOf(base.key)} ${NAME_LINK}`)
  check('the row\'s item name has no native title under the card', nameTitle === null, String(nameTitle))
  await checkCardOnScreen(page, 'default size')
  await expectNoBrokenWords(page, CARD, 'gear row hover card')
  return true
}

/**
 * 2. THE NARROW WINDOW — where "it fits" stops being luck. `NARROW_W` is BELOW the app's own 900px
 * minimum on purpose: the card's natural right edge can land past the glass there, so only
 * `preventOverflow` sliding it keeps it on screen.
 */
async function stepNarrow(app: ElectronApplication, page: Page, key: string): Promise<void> {
  const win = await app.browserWindow(page)
  const wide = await win.evaluate((w) => w.getBounds())
  const got = await resizeTo(app, page, NARROW_W, Math.min(wide.height, 760))
  note(`narrowed the window past the app's own minimum: ${String(got)}px of viewport`)
  const card = await openCardSettled(page, rowOf(key), key)
  if (check('narrow: pointing at the row still opens the card', card.present)) await checkCardOnScreen(page, 'narrow')
  await closeCard(page)
  await resizeTo(app, page, wide.width, wide.height)
  await restoreMinimum(app, page)
}

/**
 * 3. THE JOS-143 REGRESSION, HIT-TESTED WITH THE CARD OPEN: two controls in the toolbar ABOVE the list
 * and two INSIDE the hovered row must still be the thing at their own centre.
 */
async function stepStillClickable(page: Page, key: string): Promise<void> {
  const card = await openCardOn(page, rowOf(key), key)
  if (!check('the card is open for the hit test', card.present)) return
  for (const [what, selector] of [
    ['the era chip in the toolbar above', eraChip('gear')],
    ['the search box', SEARCH],
    ['the row’s own wish heart', `${rowOf(key)} ${WISH}`],
    ['the item name’s Loot link', `${rowOf(key)} ${NAME_LINK}`]
  ] as const) {
    const verdict = await hitTest(page, selector)
    check(`with the card open, ${what} is still the thing a click would reach`, verdict === 'hit', verdict)
  }
  check('the card is still open — the hit test measured a live card, not an absent one', (await countOf(page, CARD)) === 1)
  check('and it closes when the pointer leaves the row', await closeCard(page))
}

/** The first row on screen whose key is not one of `skip`; '' when there is none. */
async function firstRowKey(page: Page, skip: readonly string[] = []): Promise<string> {
  await until(async () => (await countOf(page, ROW)) > 0, 20_000)
  return page.evaluate(
    ({ s, avoid }) => Array.from(document.querySelectorAll(s)).map((r) => r.getAttribute('data-item-key') ?? '').find((k) => k !== '' && !avoid.includes(k)) ?? '',
    { s: ROW, avoid: [...skip] }
  )
}

/**
 * 4. A TWO-HANDER, AGAINST BOTH HANDS. The weapon picker narrows to a two-handed type (no item name is
 * frozen here), and the first row must read against the staged dump's main hand AND off hand in ONE
 * table, Worn | This item | Diff, with the weapon block in it and the two-hander note under it.
 */
async function stepTwoHander(app: ElectronApplication, page: Page): Promise<void> {
  await page.fill(SEARCH, '', { timeout: 15_000 })
  await pickIn(page, WEAPON_PICKER, '2H Slashing')
  const key = await firstRowKey(page)
  if (check('the weapon picker leaves two-handed rows on screen', key !== '')) {
    const card = await openCardOn(page, rowOf(key), key)
    check(`a two-hander's card names both hands (${key})`, card.worn.map((w) => w.cell).join(' ') === 'PRIMARY SECONDARY', JSON.stringify(card.worn))
    const texts = card.worn.map((w) => w.text)
    check('…with what the staged dump has in each, at its own +N', ['Thelvorn, Blade of Light +5', 'Whitened Treant Fists +4'].every((n, i) => (texts[i] ?? '').includes(n)), texts.join(' | '))
    const [t] = card.tables
    check('ONE table against both hands, its columns Worn, This item, Diff', card.tables.length === 1 && t.cell === 'PRIMARY SECONDARY' && t.heads.join('|') === HEADS.join('|'), JSON.stringify(card.tables.map((x) => [x.cell, x.heads])))
    const stats = (t?.rows ?? []).map((r) => r[0])
    check('…with the weapon block in it: DMG, DELAY, Ratio', ['DMG', 'DELAY', 'Ratio'].every((s) => stats.includes(s)), stats.join(', '))
    // The staged off hand (Whitened Treant Fists, 14/28) swings: Both hands right under Ratio, its hover saying how.
    const both = stats.indexOf('Both hands')
    check('…and a Both hands row right under Ratio (the off hand\'s swings)', both > 0 && stats[both - 1] === 'Ratio', stats.join(', '))
    check('…whose hover says how and which dual wield chance', /^Damage per delay of both hands .*Off hand counts \d+%/.test(t?.titles[both] ?? ''), t?.titles[both] ?? '(no title)')
    check('…and the two-hander note under it', card.twoHand)
    await checkCardOnScreen(page, 'two-hander')
    await shootWindow(app, page, 'gear-hover-two-hander')
    await closeCard(page)
  }
  await clearPicks(page, WEAPON_PICKER)
}

/**
 * Several places (a ring, a one-hander for either hand): one table per place, each captioned with the worn copy
 * it replaces and the place (owner, 2026-12-12: "why not just say the item directly at the spot, instead of
 * saying primary and secondary"); no "Worn (…)" lines at the top, the This item line before the first caption.
 * The caption's words are tests/gearCompareText.test.mts's (`placeCaption`).
 */
function checkPlaceCaptions(card: CardRead, what: string, cells: string, captions: readonly string[]): void {
  check(`${what}: a caption per place (${cells})`, card.worn.map((w) => w.cell).join(' ') === cells, JSON.stringify(card.worn))
  check(
    `…each naming the worn copy it replaces from the staged dump, then the place`,
    captions.every((c, i) => card.worn[i]?.text.startsWith(c) === true),
    card.worn.map((w) => w.text).join(' | ')
  )
  check('…no Worn lines at the top, and This item comes before the first caption', !card.text.includes('Worn (') && card.text.indexOf('This item:') >= 0 && card.text.indexOf('This item:') < card.text.indexOf('In place of'), card.text.slice(0, 240))
  check('…and one table per place, each Worn | This item | Diff', card.tables.map((t) => t.cell).join(' ') === cells && card.tables.every((t) => t.heads.join('|') === HEADS.join('|')), JSON.stringify(card.tables.map((t) => [t.cell, t.heads])))
}

/**
 * 5. A RING, AGAINST EACH FINGER. The staged dump wears two rings; a ring that is neither of them reads
 * one captioned table per finger, each against its own ring.
 */
async function stepRing(app: ElectronApplication, page: Page): Promise<void> {
  await page.fill(SEARCH, '', { timeout: 15_000 })
  await pickIn(page, SLOT_PICKER, 'FINGER')
  const key = await firstRowKey(page, ["djarn's amethyst ring", 'ring of pureblood'])
  if (check('the slot picker leaves ring rows on screen', key !== '')) {
    const card = await openCardOn(page, rowOf(key), key)
    checkPlaceCaptions(card, `a ring's card (${key})`, 'FINGER FINGER2', ["In place of Djarn's Amethyst Ring +1 · Finger 1", 'In place of Ring of Pureblood +1 · Finger 2'])
    await checkCardOnScreen(page, 'ring')
    await shootWindow(app, page, 'gear-hover-ring')
    await closeCard(page)
  }
  await clearPicks(page, SLOT_PICKER)
}

/**
 * 6. THE SECOND HAND, and the dedupe. A row is taken OFF THE SCREEN rather than named (AGENTS.md,
 * "frozen numbers rot"): the slot picker is set to SECONDARY, and the card must name `Whitened Treant
 * Fists` for that hand, never a place twice.
 */
async function stepSecondHand(page: Page): Promise<void> {
  await page.fill(SEARCH, '', { timeout: 15_000 })
  const all = await settleStable(() => shownCount(page), { timeoutMs: 15_000 })
  await pickIn(page, SLOT_PICKER, 'SECONDARY')
  // THE SLOT PICKER'S WIRING: the pick reaches the filter memo and the readout. WHICH rows several
  // slots keep (a union) is pinned in tests/gearFilter.test.mts.
  const narrowed = await until(async () => (await shownCount(page)) < all, 15_000)
  check('the slot filter narrows the table to one equipment slot', narrowed && (await shownCount(page)) > 0, `${String(all)} → ${String(await shownCount(page))}`)
  const key = await firstRowKey(page)
  if (!check('the slot picker leaves secondary-hand rows on screen', key !== '')) {
    await clearPicks(page, SLOT_PICKER)
    return
  }
  const card = await openCardOn(page, rowOf(key), key)
  if (check(`pointing at a secondary-slot row opens its card (${key})`, card.present)) {
    const secondary = card.worn.find((w) => w.cell === 'SECONDARY')
    check('the SECONDARY line names what the staged dump has in that hand, at its own +N', secondary?.text.includes('Whitened Treant Fists +4') === true, secondary?.text ?? `(no SECONDARY line; ${card.worn.map((w) => w.cell).join(', ')})`)
    const cells = card.worn.map((w) => w.cell)
    check('no place is named twice', new Set(cells).size === cells.length, cells.join(', '))
  }
  await closeCard(page)
  await clearPicks(page, SLOT_PICKER)
}

/**
 * 6b. A ONE-HANDER FOR EITHER HAND (owner, 2026-12-12, a whip over two Wu's Fists): a 1H Slashing row that goes
 * in the off hand too reads one table per hand, captioned with what the staged dump has in that hand.
 */
async function stepEitherHand(app: ElectronApplication, page: Page): Promise<void> {
  await page.fill(SEARCH, '', { timeout: 15_000 })
  await pickIn(page, WEAPON_PICKER, '1H Slashing')
  await pickIn(page, SLOT_PICKER, 'SECONDARY')
  const key = await firstRowKey(page)
  if (check('the pickers leave either-hand one-handers on screen', key !== '')) {
    const card = await openCardOn(page, rowOf(key), key)
    checkPlaceCaptions(card, `an either-hand card (${key})`, 'PRIMARY SECONDARY', ['In place of Thelvorn, Blade of Light +5 · Primary', 'In place of Whitened Treant Fists +4 · Secondary'])
    await checkCardOnScreen(page, 'either hand')
    await shootWindow(app, page, 'gear-hover-either-hand')
    await closeCard(page)
  }
  await clearPicks(page, SLOT_PICKER)
  await clearPicks(page, WEAPON_PICKER)
}

/** Point at a row's Source cell and read its card; '' when it never opened. */
export async function openSourceOn(page: Page, key: string): Promise<string> {
  if (!(await hoverAt(page, `${rowOf(key)} ${SOURCE_CELL}`, 0.5, 0.5))) return ''
  await until(async () => (await countOf(page, SOURCE_CARD)) === 1, 10_000)
  return settleStable(() => page.evaluate((s) => (document.querySelector(s) as HTMLElement | null)?.innerText ?? '', SOURCE_CARD), {
    timeoutMs: 10_000
  })
}

/**
 * 7. THE SOURCE CELL (owner, 2026-12-12): the row's one popper says where the item comes from there, and
 * the comparison is back on the rest of the row. The words are tests/gearSourceText.test.mts's. The
 * column is hidden by default: the picker puts it on the table here and takes it off again.
 */
async function stepSourceCell(page: Page, key: string): Promise<void> {
  await pickColumns(page, ['source'])
  if (!check('the Columns picker puts Source on the table', await until(async () => (await countOf(page, `${rowOf(key)} ${SOURCE_CELL}`)) === 1, 10_000))) return
  // the comparison open first, on the name (the row's middle is the Source cell itself once the column is on, so a hover
  // there opened the source card and this waited 20 s for a comparison that never came)
  await openCardOn(page, `${rowOf(key)} ${NAME_LINK}`, key)
  await hoverAt(page, `${rowOf(key)} ${SOURCE_CELL}`, 0.5, 0.5)
  const open = await until(async () => (await countOf(page, SOURCE_CARD)) === 1, 10_000)
  check('pointing at the Source cell opens the source card in place of the comparison', open && (await countOf(page, CARD)) === 0)
  check('it names a source', (await openSourceOn(page, key)).includes('Quest reward from'))
  check('the rest of the row still opens the comparison', (await openCardOn(page, `${rowOf(key)} ${NAME_LINK}`, key)).present && (await countOf(page, SOURCE_CARD)) === 0)
  check('and it closes with the pointer', await closeCard(page))
  await pickColumns(page, ['source'])
}

/** The DMG in the open card's This item column, or NaN. */
const itemDmg = (card: CardRead): number => Number(card.tables[0]?.rows.find((r) => r[0] === 'DMG')?.[2] ?? NaN)

/**
 * 8. THE AMPLIFIED +11 ON THE THIS ITEM LINE (owner, 2026-12-12): slider to Tier 11, the Amplified box ticked,
 * and the hovered item says "(amplified)" as the worn line does, its DMG higher than un-amplified (the table
 * rows re-scale on the tick). Hands the slider back at base with the box clear.
 */
async function stepAmplified(app: ElectronApplication, page: Page): Promise<void> {
  await page.fill(SEARCH, '', { timeout: 15_000 })
  await pickIn(page, WEAPON_PICKER, '2H Slashing')
  const key = await firstRowKey(page)
  await page.focus(TIER_SLIDER, { timeout: 15_000 })
  await page.press(TIER_SLIDER, 'End', { timeout: 15_000 })
  const box = page.locator(AMPLIFIED).first()
  if (check('at Tier 11 the Gear slider offers the Amplified box', key !== '' && (await until(async () => (await countOf(page, AMPLIFIED)) === 1, 15_000)))) {
    const plain = await openCardOn(page, rowOf(key), key)
    check('un-amplified, the This item line has no "(amplified)"', plain.present && !/This item:[^\n]*\(amplified\)/.test(plain.text), plain.text.slice(0, 200))
    await closeCard(page)
    await box.check()
    await until(async () => ((await page.textContent(UPGRADE_LABEL)) ?? '').includes('amplified'), 10_000)
    await openCardOn(page, rowOf(key), key)
    const amp = await settle(() => readCard(page), (c) => c.present && /This item:[^\n]*\(amplified\)/.test(c.text), { timeoutMs: 10_000 })
    check('ticked, the This item line says "(amplified)"', /This item:[^\n]*\(amplified\)/.test(amp.text), amp.text.slice(0, 200))
    check('…and its DMG is the amplified one, higher than un-amplified', itemDmg(amp) > itemDmg(plain), `${String(itemDmg(plain))} → ${String(itemDmg(amp))}`)
    await shootWindow(app, page, 'gear-hover-amplified')
    await closeCard(page)
    await box.uncheck()
  }
  await page.focus(TIER_SLIDER, { timeout: 15_000 })
  await page.press(TIER_SLIDER, 'Home', { timeout: 15_000 })
  await until(async () => ((await page.textContent(UPGRADE_LABEL)) ?? '').includes('Tier 0'), 10_000)
  await clearPicks(page, WEAPON_PICKER)
}

/** The whole comparison step. Hands the tab back with nothing narrowed and no card open. */
export async function stepGearCompare(app: ElectronApplication, page: Page, base: GearRow): Promise<void> {
  if (await stepCardOpens(page, base)) {
    await stepStillClickable(page, base.key)
    await stepSourceCell(page, base.key)
    await stepNarrow(app, page, base.key)
  }
  await closeCard(page)
  await stepTwoHander(app, page)
  await stepRing(app, page)
  await stepSecondHand(page)
  await stepEitherHand(app, page)
  await stepAmplified(app, page)
  await page.fill(SEARCH, '', { timeout: 15_000 })
}
