/**
 * "SEND MY LOOT TO THE WIKI", THE CARD A PLAYER SETS UP (requirements/drop-db-submit.md, the
 * 2026-11-24 row) — read on screen in the real app, with the network fenced off.
 *
 * `tests/dropObsView.test.mts` pins the words; this spec pins what a unit test cannot see: that the
 * card in Preferences → Game walks a new player through the two setup steps with sending held off,
 * and that once a sign-in has worked the steps fold into one "Signed in as" line, the three ways to
 * send are offered (Off, in the background, only when I press Send), and the reports the wiki
 * refused can be opened as a list. The 2026-11-28 row: the status box carries a progress bar, and the
 * switch under it puts a small copy in the title bar that opens this card when clicked (the words
 * and the states are pinned by the unit test; this checks the wiring). The 2026-12-05 row: the card
 * lists every field that can be sent above How to send, before any sign-in.
 *
 * NOTHING HERE REACHES THE WIKI. The second launch is seeded with a state file whose sign-in has
 * "worked" and whose password is not a real ciphertext; it is in "Only when I press Send" and Send
 * now is never pressed, so the drain never runs; and every launch goes through a dead proxy (WORKFLOW.md, scratch probes), so even a stray
 * request would go nowhere. Save and sign in is never pressed: it would sign in to eqlwiki. The third
 * launch is in "Send in the background" but STOPPED (a blocked account), and the drain sends nothing
 * while it is stopped; Sign in again is never pressed. The fourth launch (the 2026-12-07 row) presses
 * Sign out, then Delete stored credentials: neither reaches the wiki, and the file on disk is read
 * after each. The 2026-12-17 row: the credit switch (the character's name with each report) is on the
 * card, off by default; turning it on only writes the setting (the drain never runs in manual mode).
 *
 * Run: `npm run test:e2e -- drop-obs-card`
 */
import type { ElectronApplication, Page } from 'playwright-core'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CREDIT_NAME_SAID, DROP_OBS_NEVER_SENT, DROP_OBS_SENT } from '../../src/shared/dropObs'
import { buildIfStale, check, reportRun } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'

const DEAD_PROXY = { NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9' }

interface CardText {
  all: string
  status: string
  /** The two ways to send are held off until a sign-in is saved. */
  sendModesDisabled: boolean
  sendNow: string | null
  signedIn: string
  hasSteps: boolean
}

/** A picture of the hidden window, `selector` scrolled into the middle, when `EQ_E2E_SHOTS` names a
 *  folder (docs/community/agent/WORKFLOW.md, "Screenshots of the hidden app"). A gate takes none. */
async function shoot(app: ElectronApplication, page: Page, name: string, selector: string): Promise<void> {
  const dir = process.env.EQ_E2E_SHOTS
  if (dir === undefined || dir === '') return
  try {
    await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'center' }), selector)
    const win = await app.browserWindow(page)
    const b64 = await win.evaluate(async (w) => {
      w.setContentSize(1100, 760)
      const b = w.getContentBounds()
      const rect = { x: 0, y: 0, width: b.width, height: b.height }
      for (const ms of [300, 300]) {
        w.webContents.invalidate()
        await w.webContents.capturePage(rect, { stayHidden: true })
        await new Promise((r) => setTimeout(r, ms))
      }
      w.webContents.invalidate()
      return (await w.webContents.capturePage(rect, { stayHidden: true })).toPNG().toString('base64')
    })
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.png`), Buffer.from(b64, 'base64'))
  } catch (e) {
    console.log(`shot ${name} failed: ${String(e)}`)
  }
}

const creditText = (page: Page): Promise<{ label: string; as: string; on: boolean | null }> =>
  page.evaluate(() => ({
    label: document.querySelector('[data-testid="drop-obs-credit"]')?.textContent ?? '',
    as: document.querySelector('[data-testid="drop-obs-credit-as"]')?.textContent ?? '',
    on: (document.querySelector('input[data-testid="drop-obs-credit-name"]') as HTMLInputElement | null)?.checked ?? null
  }))

async function openCard(page: Page): Promise<void> {
  await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60_000 })
  await page.click('[data-testid="nav-preferences"]', { timeout: 60_000 })
  await page.waitForSelector('[data-testid="prefs-rail-drop-obs"]', { timeout: 20_000 })
  await page.click('[data-testid="prefs-rail-drop-obs"]')
  await page.waitForSelector('[data-testid="drop-obs-status"]', { timeout: 20_000 })
}

function readCard(page: Page): Promise<CardText> {
  // No named local functions inside `evaluate` (esbuild's __name helper is not in the page).
  return page.evaluate(() => ({
    all: document.querySelector('[data-testid="pref-drop-obs"]')?.textContent ?? '',
    status: document.querySelector('[data-testid="drop-obs-status"]')?.textContent ?? '',
    sendModesDisabled:
      (document.querySelector('input[data-testid="drop-obs-mode-background"]') as HTMLInputElement | null)?.disabled !== false &&
      (document.querySelector('input[data-testid="drop-obs-mode-manual"]') as HTMLInputElement | null)?.disabled !== false,
    sendNow: document.querySelector('[data-testid="drop-obs-send-now"]')?.textContent ?? null,
    signedIn: document.querySelector('[data-testid="drop-obs-signed-in"]')?.textContent ?? '',
    hasSteps: document.querySelector('[data-testid="drop-obs-user"]') !== null
  }))
}

/** A state file whose sign-in has worked, in manual mode, with two refused reports. */
function seededState(over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 1,
    enabled: true,
    manual: true,
    username: 'Tester@Companion',
    passwordEnc: 'bm90LWEtcmVhbC1jaXBoZXJ0ZXh0',
    delivered: ['eqc-1', 'eqc-2', 'eqc-3'],
    kept: {
      'eqc-4': { code: 'conflict', observedAt: '2026-11-20T10:00:00Z', npc: 'a skeleton', item: 'Bone Chips' },
      'eqc-5': { code: 'eoz-invalid-batch', observedAt: '2026-11-21T10:00:00Z', npc: 'a gnoll', item: 'Gnoll Fang' }
    },
    inFlight: null,
    nextAttemptAt: 0,
    failures: 0,
    lastError: null,
    lastSuccessAt: Date.now() - 5 * 60_000,
    stopped: null,
    signedInAs: 'Tester',
    ...over
  })
}

async function freshPlayer(): Promise<void> {
  const launched = await launchOnFixture('e2e-overview.log', { env: DEAD_PROXY })
  try {
    const page = await mainWindow(launched.app)
    await openCard(page)
    const c = await readCard(page)
    check('a new player sees the two numbered setup steps', c.hasSteps && c.all.includes('Make a Bot password on the wiki') && c.all.includes('Paste it here'), c.all.slice(0, 300))
    check('…told which grant to tick, by the name the wiki shows', c.all.includes('Submit attributed gameplay observations'))
    check('…the three ways to send are offered, Off chosen', c.all.includes('Send in the background') && c.all.includes('Only when I press Send'))
    check('…and both ways to send are held off until a sign-in is saved', c.sendModesDisabled && c.all.includes('Sign in above first.'))
    check('…with no Send now button outside manual mode', c.sendNow === null)
    check('…while the status box already says what would be sent, in words', /ready to send|No loot( or kill)? reports waiting|Waiting for your log/.test(c.status), c.status)
    check('no wiki code on the card', !/eoz-|eqc-/.test(c.all), c.all)
    // The 2026-12-05 row: every field that can be sent, listed before any sign-in, just above How to
    // send (the words are pinned against events.ts by tests/dropObsSent.test.mts).
    const sent = await page.evaluate(() => {
      const list = document.querySelector('[data-testid="drop-obs-sent"]')
      const mode = document.querySelector('[data-testid="drop-obs-mode"]')
      return { text: list?.textContent ?? '', above: list !== null && mode !== null && (list.compareDocumentPosition(mode) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 }
    })
    const credit = await creditText(page)
    check('the credit switch is on the card, off by default, in one plain sentence', credit.on === false && credit.label.includes(CREDIT_NAME_SAID) && credit.as === 'Off. Your reports go without a name.', JSON.stringify(credit))
    check('…and lists every field that can be sent and what never is, above How to send', sent.above && DROP_OBS_SENT.every((l) => sent.text.includes(l.words)) && sent.text.includes(DROP_OBS_NEVER_SENT), sent.text.slice(0, 300))
  } finally {
    await launched.close()
  }
}

async function signedInPlayer(): Promise<void> {
  const userData = makeUserData()
  writeFileSync(join(userData, 'wiki-observations.json'), seededState(), 'utf8')
  const launched = await launchOnFixture('e2e-overview.log', { env: DEAD_PROXY, userData })
  try {
    const page = await mainWindow(launched.app)
    await openCard(page)
    const c = await readCard(page)
    check('once signed in, the steps fold into one line', !c.hasSteps && c.signedIn.includes('Signed in as Tester'), c.signedIn)
    check('…the ways to send are live', !c.sendModesDisabled)
    check('…and manual mode shows its Send now button, sized to what is waiting', c.sendNow !== null && /^(Send [\d,]+ now|Nothing to send)$/.test(c.sendNow), String(c.sendNow))
    check('…and what went is counted', c.status.includes('3 reports sent so far'), c.status)
    const bar = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="drop-obs-bar"]')
      return { state: el?.getAttribute('data-state') ?? null, count: el?.querySelector('[data-testid="drop-obs-bar-count"]')?.textContent ?? '' }
    })
    check('…on a bar ending in sent / total, idle between Send runs', (bar.state === 'idle' || bar.state === 'done') && /^3 \/ [\d,]+ \(\d+%\)$/.test(bar.count), JSON.stringify(bar))
    await page.click('[data-testid="drop-obs-kept-toggle"]')
    // the list opens on the click's re-render: wait for its line rather than a fixed 1.5 s (code-health review, 2026-12-06)
    await page
      .waitForFunction(() => (document.querySelector('[data-testid="drop-obs-status"]')?.textContent ?? '').includes('Bone Chips from a skeleton'), undefined, { timeout: 10_000 })
      .catch(() => undefined)
    const after = await readCard(page)
    check('the reports the wiki did not take open as a list, with a reason in words', after.status.includes('Bone Chips from a skeleton') && after.status.includes('already reported with different details'), after.status)
    // The 2026-12-17 row: the credit switch turned on says which name goes, and is saved; nothing is sent (manual mode, no Send).
    await page.click('input[data-testid="drop-obs-credit-name"]')
    await page.waitForFunction(() => (document.querySelector('[data-testid="drop-obs-credit-as"]')?.textContent ?? '').startsWith('Sent as'), undefined, { timeout: 10_000 }).catch(() => undefined)
    const credit = await creditText(page)
    check('the credit switch turned on names the character whose name goes', credit.on === true && /^Sent as \S.*\.$/.test(credit.as), JSON.stringify(credit))
    const savedCredit = (JSON.parse(readFileSync(join(userData, 'wiki-observations.json'), 'utf8')) as { creditName?: unknown }).creditName
    check('…and is saved with the other wiki settings', savedCredit === true, String(savedCredit))
    await shoot(launched.app, page, 'drop-obs-credit-on', '[data-testid="drop-obs-credit"]')
    await page.click('text=Change')
    await page.waitForSelector('[data-testid="drop-obs-user"]', { timeout: 5000 })
    const editing = await readCard(page)
    check('Change opens the fields with the saved user name, no step 1 again', editing.all.includes('Change the sign-in') && !editing.all.includes('Make a Bot password'), editing.all.slice(0, 300))
  } finally {
    await launched.close()
    await removeUserData(userData)
  }
}

const chipText = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.querySelector('[data-testid="loot-send-chip"]')?.textContent ?? null)

async function titleBarItem(): Promise<void> {
  const userData = makeUserData()
  // Two reports still to go: the fixture's loot is all booked, so they ride in a batch in flight
  // (the status counts it as left). Stopped, so it is never sent.
  const inFlight = { batchId: 'eqc-b1', events: [{ id: 'eqc-10' }, { id: 'eqc-11' }] }
  const stopped = { manual: false, inFlight, stopped: { code: 'eoz-blocked', message: 'This wiki account is blocked.' } }
  writeFileSync(join(userData, 'wiki-observations.json'), seededState(stopped), 'utf8')
  const launched = await launchOnFixture('e2e-overview.log', { env: DEAD_PROXY, userData })
  try {
    const page = await mainWindow(launched.app)
    await openCard(page)
    await page.waitForSelector('[data-testid="drop-obs-bar"]', { timeout: 20_000 })
    const state = await page.getAttribute('[data-testid="drop-obs-bar"]', 'data-state')
    check('a stopped background send shows a stopped bar', state === 'stopped', String(state))
    check('the title-bar item is off by default', (await chipText(page)) === null)
    await page.click('input[data-testid="drop-obs-title-bar"]')
    await page.waitForSelector('[data-testid="loot-send-chip"]', { timeout: 10_000 })
    check('turned on, the title bar shows how far along it is', /\d+% · stopped/.test((await chipText(page)) ?? ''), String(await chipText(page)))
    await page.click('[data-testid="nav-overview"]')
    await page.waitForSelector('[data-testid="drop-obs-status"]', { state: 'detached', timeout: 10_000 })
    await page.click('[data-testid="loot-send-chip"]')
    await page.waitForSelector('[data-testid="drop-obs-status"]', { timeout: 10_000 })
    check('clicking it opens Loot to the wiki in Preferences', true)
    await page.click('input[data-testid="drop-obs-title-bar"]')
    await page.waitForSelector('[data-testid="loot-send-chip"]', { state: 'detached', timeout: 10_000 })
    check('turned off, it leaves the title bar', (await chipText(page)) === null)
  } finally {
    await launched.close()
    await removeUserData(userData)
  }
}

const signInState = (page: Page): Promise<{ state: string | null; text: string }> =>
  page.evaluate(() => {
    const el = document.querySelector('[data-testid="pref-drop-obs"] [data-testid="wiki-signin-state"]')
    return { state: el?.getAttribute('data-state') ?? null, text: el?.textContent ?? '' }
  })

/** The 2026-12-07 row: Sign out keeps the saved Bot password; Delete stored credentials removes it from disk. */
async function signOutThenDelete(): Promise<void> {
  const userData = makeUserData()
  const saved = join(userData, 'wiki-observations.json')
  writeFileSync(saved, seededState(), 'utf8')
  const launched = await launchOnFixture('e2e-overview.log', { env: DEAD_PROXY, userData })
  try {
    const page = await mainWindow(launched.app)
    await openCard(page)
    const before = await signInState(page)
    check('signed in, the card offers Sign out and Delete stored credentials', before.state === 'signed-in' && before.text.includes('Sign out') && before.text.includes('Delete stored credentials'), before.text)
    await page.click('[data-testid="pref-drop-obs"] [data-testid="wiki-signout"]')
    await page.waitForFunction(() => document.querySelector('[data-testid="pref-drop-obs"] [data-testid="wiki-signin-state"]')?.getAttribute('data-state') === 'saved', undefined, { timeout: 10_000 }).catch(() => undefined)
    const out = await signInState(page)
    const afterOut = JSON.parse(readFileSync(saved, 'utf8')) as Record<string, unknown>
    check('Sign out says "Saved, not signed in"', out.state === 'saved' && out.text.includes('Saved, not signed in'), out.text)
    check('…keeps the Bot user name and password on disk, with sending off', afterOut.username === 'Tester@Companion' && afterOut.passwordEnc !== '' && afterOut.signedInAs === '' && afterOut.enabled === false)
    await page.click('[data-testid="pref-drop-obs"] [data-testid="wiki-forget"]')
    await page.waitForSelector('[data-testid="wiki-forget-confirm"]', { timeout: 5000 })
    await page.click('[data-testid="wiki-forget-confirm"]')
    await page.waitForFunction(() => document.querySelector('[data-testid="pref-drop-obs"] [data-testid="wiki-signin-state"]')?.getAttribute('data-state') === 'none', undefined, { timeout: 10_000 }).catch(() => undefined)
    const gone = await signInState(page)
    const text = readFileSync(saved, 'utf8')
    const afterForget = JSON.parse(text) as Record<string, unknown>
    check('Delete stored credentials, confirmed, says "Nothing saved"', gone.state === 'none' && gone.text.includes('Nothing saved'), gone.text)
    check('…and the file holds no user name, password or account any more', afterForget.username === '' && afterForget.passwordEnc === '' && afterForget.signedInAs === '' && !text.includes('Tester'))
    check('…while what the wiki took stays booked', Array.isArray(afterForget.delivered) && afterForget.delivered.length === 3)
  } finally {
    await launched.close()
    await removeUserData(userData)
  }
}

async function main(): Promise<void> {
  buildIfStale()
  await freshPlayer()
  await signedInPlayer()
  await titleBarItem()
  await signOutThenDelete()
  reportRun()
}

main().catch((err: unknown) => {
  console.error('e2e: harness error —', err)
  process.exitCode = 1
})
