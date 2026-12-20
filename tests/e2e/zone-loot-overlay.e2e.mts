/**
 * Headless Electron spec for the ZONE & LOOT OVERLAY (owner, 2026-11-28).
 *
 * WIRING ONLY. Sections, placeholders, groups, the tier filter, the reveal and the hidden list are
 * pinned over their pure functions in tests/zoneLoot.test.mts. This proves what only the real app
 * can: the Overlay menu's bridge opens a `?kind=zoneLoot` window, the log's zone reaches it and
 * main's pack fills it, the chip pill fits the default width on one line, a pill section, Categories
 * off (one flat list, Hidden still its own fold), the sort and the eye round-trip through main's
 * store, a /con and a
 * kill appended to the log light their rows without scrolling or opening anything (owner,
 * 2026-11-28: no jump on any interaction), the kill and a hail reach the Interaction sort, Watch reaches the
 * Timers tab's watch list, the heart reaches the Wish list, and pinning hides the tools. The sort
 * ORDER is pinned over `sortZoneMobs` and `interactionMap`, the flat list and the Hide trash → Trash
 * migration over `zoneLootView` and `normalizeZoneLootConfig`, in tests/zoneLoot.test.mts.
 *
 * Run: `npm run test:e2e -- zone-loot-overlay` (or node --import tsx this file).
 */
import type { Page } from 'playwright-core'
import { buildIfStale, check, countOf, dumpArtifacts, failures, note, reportRun, settle } from './appHarness.mjs'
import { mainWindow, overlayWindow } from './appWindow.mjs'
import { launchOnFixture, type FixtureLog } from './logFixture.mjs'

const OVERLAY = '[data-testid="zone-loot-overlay"]'
const LIST = '[data-testid="zone-loot-list"]'
const MOB = '[data-testid="zone-loot-mob"]'
const SECTION = '[data-testid="zone-loot-section"]'

interface Bridge {
  toggleOverlay: (k: string) => Promise<boolean>
  getRespawn: () => Promise<{ watches: { key: string }[] }>
}
interface OverlayBridge {
  getConfig: () => Promise<{ zoneLoot?: { showTrash?: boolean; categories?: boolean; hidden?: string[]; sort?: string; levelAsc?: boolean } }>
  getWishKeys: () => Promise<string[]>
}

const sections = (p: Page): Promise<string[]> => p.$$eval(SECTION, (els) => els.map((e) => e.getAttribute('data-section') ?? '')).catch(() => [])
const mobKeys = (p: Page): Promise<string[]> => p.$$eval(MOB, (els) => els.map((e) => e.getAttribute('data-k') ?? '')).catch(() => [])
const attr = (p: Page, sel: string, name: string): Promise<string> => p.$eval(sel, (el, n) => el.getAttribute(n) ?? '', name).catch(() => '')
const config = (p: Page): ReturnType<OverlayBridge['getConfig']> => p.evaluate(() => (window as unknown as { eqOverlay: OverlayBridge }).eqOverlay.getConfig())
const scrollTop = (p: Page): Promise<number> => p.$eval(LIST, (el) => el.scrollTop).catch(() => -1)
/** Whether a mob's row is the first row of its section. */
const firstInSection = (p: Page, key: string): Promise<boolean> =>
  p.$eval(`${MOB}[data-k="${key}"]`, (el) => el.parentElement?.querySelector('[data-testid="zone-loot-mob"]') === el).catch(() => false)

async function stepOpen(page: Page, app: Parameters<typeof overlayWindow>[0]): Promise<Page | null> {
  await page.evaluate(() => (window as unknown as { eq: Bridge }).eq.toggleOverlay('zoneLoot'))
  const overlay = await overlayWindow(app, 'zoneLoot')
  check('the Overlay menu opens a ?kind=zoneLoot window', overlay !== null)
  if (!overlay) return null
  check('the window draws the overlay', (await settle(() => countOf(overlay, OVERLAY), (n) => n === 1, { timeoutMs: 20_000 })) === 1)
  const rows = await settle(() => mobKeys(overlay), (k) => k.includes('lord nagafen'), { timeoutMs: 30_000 })
  check("log and engine data reach it: the log's zone is Nagafen's Lair and its mobs are listed", rows.includes('lord nagafen'), `${String(rows.length)} rows`)
  const secs = await sections(overlay)
  check('the sections are drawn in order, Raid first', secs[0] === 'raid' && secs.includes('trash'), secs.join(','))
  return overlay
}

/** The pill's six sections at the default width: their tops, the pill's right edge and the tools row's inner width. */
const pillGeometry = (p: Page): Promise<{ tops: number[]; right: number; inner: number; width: number; win: number; joined: boolean }> =>
  p.$eval('[data-testid="zone-loot-pill"]', (pill) => {
    const segs = ['showRaid', 'showRare', 'showTrash', 'showDrops', 'categories', 'stats'].map((k) => pill.querySelector(`[data-testid="zone-loot-chip-${k}"]`))
    const tools = pill.parentElement as HTMLElement
    const cs = getComputedStyle(tools)
    const left = segs[0]?.getBoundingClientRect().left ?? 0
    const right = segs[5]?.getBoundingClientRect().right ?? 0
    return {
      tops: segs.map((b) => Math.round(b?.getBoundingClientRect().top ?? -1)),
      right,
      inner: tools.getBoundingClientRect().right - parseFloat(cs.paddingRight),
      width: Math.round(right - left),
      win: window.innerWidth,
      // The two halves drawn as one pill: the second half's left corners square.
      joined: getComputedStyle(pill.querySelector('.zl-pill-b') as Element).borderTopLeftRadius === '0px'
    }
  })

async function stepPill(overlay: Page): Promise<void> {
  const g = await pillGeometry(overlay)
  check(
    'the chip pill fits the default width as one joined pill on one line (no wrap, nothing cut)',
    g.win <= 340 && g.joined && new Set(g.tops).size === 1 && !g.tops.includes(-1) && g.right <= g.inner + 0.5,
    `window ${String(g.win)}px, pill ${String(g.width)}px, joined ${String(g.joined)}, tops ${g.tops.join(',')}`
  )
  check('Trash starts pressed: trash shown, as before the pill', (await attr(overlay, '[data-testid="zone-loot-chip-showTrash"]', 'aria-pressed')) === 'true')
  // A narrow tools row (the container query, which needs a real layout): the second half wraps as its own rounded pill.
  const narrow = await overlay.$eval('.zl-tools', async (tools) => {
    const el = tools as HTMLElement
    el.style.width = '200px'
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    // No named helper in here: tsx would wrap it in a `__name` call the page does not have.
    const [trash, drops] = ['showTrash', 'showDrops'].map((k) => tools.querySelector(`[data-testid="zone-loot-chip-${k}"]`)?.getBoundingClientRect().top ?? -1)
    const b = tools.querySelector('.zl-pill-b')
    const w = ['.zl-tools', '.zl-chips', '.zl-pill-a', '.zl-pill-b'].map((q) => Math.round(tools.parentElement?.querySelector(q)?.getBoundingClientRect().width ?? -1)).join('/')
    const out = { wrapped: drops > trash, radius: b ? getComputedStyle(b).borderTopLeftRadius : '', w, trash, drops }
    el.style.width = ''
    return out
  })
  check('narrower, the pill wraps to a second rounded pill (no smaller text)', narrow.wrapped && narrow.radius === '4px', JSON.stringify(narrow))
}

async function stepCategories(overlay: Page): Promise<void> {
  await overlay.click('[data-testid="zone-loot-chip-categories"]')
  const flat = await settle(() => sections(overlay), (s) => s[0] === 'all', { timeoutMs: 10_000 })
  check('Categories off draws one flat list, the Hidden fold still apart', flat.join(',') === 'all,hidden', flat.join(','))
  check('…the rows carry their kind as a tag', (await countOf(overlay, `${MOB} [data-testid="zone-loot-kind"]`)) > 0)
  check('…and Categories is saved in main', (await config(overlay)).zoneLoot?.categories === false)
  await overlay.click('[data-testid="zone-loot-chip-categories"]')
  const back = await settle(() => sections(overlay), (s) => s[0] === 'raid', { timeoutMs: 10_000 })
  check('Categories on brings the sections back', back[0] === 'raid' && back.includes('trash'), back.join(','))
}

async function stepControls(overlay: Page): Promise<void> {
  await overlay.click('[data-testid="zone-loot-chip-showTrash"]')
  const noTrash = await settle(() => sections(overlay), (s) => !s.includes('trash'), { timeoutMs: 10_000 })
  check('Trash off takes the Trash section away', !noTrash.includes('trash'), noTrash.join(','))
  check('…and the pill section is saved in main', (await config(overlay)).zoneLoot?.showTrash === false)
  await overlay.click('[data-testid="zone-loot-chip-showTrash"]')
  await overlay.fill('[data-testid="zone-loot-filter"]', 'cloak of flames')
  const filtered = await settle(() => mobKeys(overlay), (k) => k.length > 0 && !k.includes('kobold guardian'), { timeoutMs: 10_000 })
  check('the filter narrows the list to mobs dropping the item', filtered.includes('lord nagafen'), filtered.join(','))
  await overlay.fill('[data-testid="zone-loot-filter"]', '')
  // The list reads a DEFERRED query (the house search pattern, 2026-12-13): the cleared box redraws
  // the whole list a render later, so wait for it rather than reading the filtered one.
  const all = await settle(() => mobKeys(overlay), (k) => k.some((x) => x.includes('beetle')), { timeoutMs: 10_000 })
  const victim = all.find((k) => k.includes('beetle')) ?? ''
  if (!check('clearing the filter brings the whole list back', victim !== '', all.join(','))) return
  await overlay.click(`${MOB}[data-k="${victim}"] button[data-act="hide"]`)
  const hidden = await settle(() => sections(overlay), (s) => s.includes('hidden'), { timeoutMs: 10_000 })
  check('the eye moves a mob under Hidden', hidden.includes('hidden') && victim !== '', victim)
  check('…and the hidden list is saved in main', ((await config(overlay)).zoneLoot?.hidden ?? []).includes(victim))
  await stepCategories(overlay)
}

async function stepSort(overlay: Page): Promise<void> {
  const before = await mobKeys(overlay)
  await overlay.click('[data-testid="zone-loot-sort-name"]')
  const byName = await settle(() => mobKeys(overlay), (k) => k.join() !== before.join(), { timeoutMs: 10_000 })
  check('picking Name reorders the list', byName.join() !== before.join())
  check('…and the sort is saved in main', (await config(overlay)).zoneLoot?.sort === 'name')
  await overlay.click('[data-testid="zone-loot-sort-level"]')
  await overlay.click('[data-testid="zone-loot-sort-level"]')
  const flipped = await settle(() => config(overlay).then((c) => c.zoneLoot), (z) => z?.levelAsc === true, { timeoutMs: 10_000 })
  check('Lvl again flips the level direction, saved', flipped?.sort === 'level' && flipped.levelAsc === true, JSON.stringify(flipped))
  await overlay.click('[data-testid="zone-loot-sort-level"]')
  await overlay.click('[data-testid="zone-loot-sort-interaction"]')
  const pressed = await settle(() => attr(overlay, '[data-testid="zone-loot-sort-interaction"]', 'aria-pressed'), (v) => v === 'true', { timeoutMs: 10_000 })
  check('Interaction can be picked', pressed === 'true' && (await config(overlay)).zoneLoot?.sort === 'interaction')
}

async function stepEvents(overlay: Page, log: FixtureLog): Promise<void> {
  await overlay.$eval(LIST, (el) => {
    el.scrollTop = 0
  })
  log.append('King Tranix scowls at you, ready to attack -- looks kind of dangerous. (Lvl: 48)')
  const lit = await settle(() => attr(overlay, `${MOB}[data-k="king tranix"]`, 'data-hit'), (h) => h !== '', { timeoutMs: 20_000 })
  check('a /con appended to the log lights its row in its con colour', lit === 'lightBlue', lit)
  check('…and neither opens it nor scrolls the list', (await countOf(overlay, `${MOB}[data-k="king tranix"] [data-testid="zone-loot-meta"]`)) === 0 && (await scrollTop(overlay)) === 0)
  log.append('You have slain a fire giant warrior!')
  const tag = await settle(
    () => overlay.$eval(`${MOB}[data-k="fire giant warrior"] [data-testid="zone-loot-tag"]`, (el) => el.textContent ?? '').catch(() => ''),
    (t) => t === 'slain' || t.startsWith('back in'),
    { timeoutMs: 20_000 }
  )
  check('a kill marks its row slain or counts its respawn down', tag === 'slain' || tag.startsWith('back in'), tag)
  check('…and neither opens it nor scrolls the list', (await countOf(overlay, `${MOB}[data-k="fire giant warrior"] [data-testid="zone-loot-meta"]`)) === 0 && (await scrollTop(overlay)) === 0)
  const first = await settle(() => firstInSection(overlay, 'fire giant warrior'), (f) => f, { timeoutMs: 10_000 })
  check('the kill reaches the Interaction sort: the mob leads its section', first)
  // A second later, so the hail is newer than the kill even when the two share a section.
  log.appendAt(new Date(Date.now() + 1500), "You say, 'Hail, kobold priest'")
  const hailed = await settle(() => firstInSection(overlay, 'kobold priest'), (f) => f, { timeoutMs: 20_000 })
  check('a hail reaches the Interaction sort through the hails module: the mob leads its section', hailed)
}

async function stepWatchAndWish(page: Page, overlay: Page): Promise<void> {
  await overlay.click(`${MOB}[data-k="king tranix"] button[data-act="watch"]`)
  const watches = await settle(
    () => page.evaluate(() => (window as unknown as { eq: Bridge }).eq.getRespawn()).then((p) => p.watches.map((w) => w.key)),
    (k) => k.includes('king tranix'),
    { timeoutMs: 10_000 }
  )
  check("Watch adds the mob to the Timers tab's watch list", watches.includes('king tranix'), watches.join(','))
  // No event opens a row any more: the player's click does.
  await overlay.click(`${MOB}[data-k="king tranix"] [aria-expanded]`)
  const opened = await settle(() => countOf(overlay, `${MOB}[data-k="king tranix"] [data-testid="zone-loot-meta"]`), (n) => n === 1, { timeoutMs: 10_000 })
  check('a click on the title row opens it', opened === 1)
  const heart = `${MOB}[data-k="king tranix"] [data-testid="zone-loot-drop"] button[data-act="wish"]`
  const item = await attr(overlay, `${MOB}[data-k="king tranix"] [data-testid="zone-loot-drop"]`, 'data-item')
  await overlay.click(heart)
  const wished = await settle(() => overlay.evaluate(() => (window as unknown as { eqOverlay: OverlayBridge }).eqOverlay.getWishKeys()), (k) => k.includes(item), { timeoutMs: 10_000 })
  check('the heart puts the drop on the Wish list', item !== '' && wished.includes(item), item)
  const pressed = await settle(() => attr(overlay, heart, 'aria-pressed'), (v) => v === 'true', { timeoutMs: 10_000 })
  check('…and the heart shows it', pressed === 'true', pressed)
}

/** The OS clipboard, read (and first written, when `write` is given) in main, the only side that sees it (copy.e2e.mts). */
async function mainClipboard(app: Parameters<typeof overlayWindow>[0], write?: string): Promise<string> {
  return app.evaluate(async ({ clipboard }, w: string | undefined): Promise<string> => {
    if (w !== undefined) clipboard.writeText(w)
    return clipboard.readText()
  }, write)
}

/** The open row's spawn spot is a click that copies its /waypoint (owner, 2026-12-03). The user's clipboard goes back after. */
async function stepSpotCopy(app: Parameters<typeof overlayWindow>[0], overlay: Page): Promise<void> {
  const spot = `${MOB}[data-k="king tranix"] [data-testid="zone-loot-spot"]`
  const shown = await attr(overlay, spot, 'aria-label')
  check("the open row's spot is a copy control named Copy /waypoint", shown.startsWith('Copy /waypoint ('), shown)
  const userText = await mainClipboard(app)
  const sentinel = `e2e-nothing-was-copied-${String(Date.now())}`
  const usable = (await mainClipboard(app, sentinel)) === sentinel
  await overlay.click(spot)
  const after = await settle(() => mainClipboard(app), (t) => t !== sentinel, { timeoutMs: 10_000 })
  if (userText) await mainClipboard(app, userText)
  // King Tranix's wiki spot is /loc (-1552, -385) with no height; the log may give one.
  if (usable) check('…and a click puts its /waypoint line on the OS clipboard', /^\/waypoint -1552, -385(, -?\d+)?$/.test(after), after)
  else note('the OS clipboard does not hold this spec’s own write (a locked workstation?): the copy was not read back')
}

async function stepPin(overlay: Page): Promise<void> {
  await overlay.click('button[aria-label^="Lock"]')
  const gone = await settle(() => countOf(overlay, '[data-testid="zone-loot-filter"]'), (n) => n === 0, { timeoutMs: 10_000 })
  check('pinned, the filter and chips go (the list is click-through)', gone === 0)
  check('…and the list still shows', (await countOf(overlay, MOB)) > 0)
}

async function main(): Promise<void> {
  buildIfStale()
  const { app, close, log } = await launchOnFixture('e2e-leveling.log')
  const page = await mainWindow(app)
  const consoleErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  try {
    const overlay = await stepOpen(page, app)
    if (overlay) {
      overlay.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(`zone loot: ${m.text()}`)
      })
      await stepPill(overlay)
      await stepControls(overlay)
      await stepSort(overlay)
      await stepEvents(overlay, log)
      await stepWatchAndWish(page, overlay)
      await stepSpotCopy(app, overlay)
      await stepPin(overlay)
    }
    check('no renderer console errors in either window', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  } catch (err) {
    check('the spec ran to completion', false, String(err))
  } finally {
    if (failures.length > 0) await dumpArtifacts(page, 'zone-loot-overlay')
    await close()
  }
  reportRun()
}

void main()
