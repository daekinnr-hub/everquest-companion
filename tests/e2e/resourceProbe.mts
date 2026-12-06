/**
 * resourceProbe.mts — A DIAGNOSTIC PROBE, NOT A SPEC (2026-12-05 resource diet,
 * docs/community/audits/2026-12-05-resource-diet.md).
 *
 * What the app costs the PC while it sits beside the game: CPU per process (main, every window,
 * the GPU process, the engine), what each window's renderer did (script, style, layout), how many
 * pushes main sent each window, and which files it wrote. Two phases over one launch: IDLE (the
 * log quiet) and BUSY (a real stretch of the source log replayed at its own pace with fresh
 * timestamps). It asserts nothing; it prints a table.
 *
 *   node --import tsx tests/e2e/resourceProbe.mts --log <eqlog_Name_server.txt> [--tail-mb 30]
 *        [--seconds 60] [--overlays toast,fight,respawn,xp,events,alertBanner,conCard,gaps,quests]
 *        [--tab overview] [--minimized] [--main-profile] [--trace] [--out <file>]
 *
 *   --main-profile  samples main's JS in each phase and prints its top self-time functions.
 *   --trace         a 4 s browser-wide trace in the middle of BUSY: what each window painted and how
 *                   many frames the GPU process drew (it adds its own cost to that phase's numbers).
 *
 * The name has no `.e2e.` in it, so `run-all.mts` never picks it up (levelingScrollProbe's rule).
 *
 * WHAT IT CANNOT SEE: GPU. Every window of an EQ_E2E launch is hidden, and a hidden window makes
 * no frames. Style recalcs and layouts per second are the stand-in: in the real (shown) app each
 * one is a frame the GPU process composites. Measure GPU on the live app with Windows' own
 * `\GPU Engine(*)\Utilization Percentage` counters instead (the audit says how).
 *
 * The log is COPIED (its last `--tail-mb` megabytes, cut at a line) into a temp install; the
 * source file is only read.
 */
import { closeSync, mkdirSync, mkdtempSync, openSync, readSync, statSync, writeFileSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import type { CDPSession, ElectronApplication, Page } from 'playwright-core'
import { buildEngineIfStale, buildIfStale, sleep } from './appHarness.mjs'
import { launchApp, mainWindow, removeUserData } from './appWindow.mjs'
import { stamp } from './logFixture.mjs'
import {
  countMainTraffic,
  countPageSignals,
  startMainProfile,
  stopMainProfile,
  takeMainTraffic,
  takePageSignals,
  tracePaints,
  treeCounters,
  watchWrites
} from './resourceProbeSignals.mjs'

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback
}
const SOURCE = arg('log', '')
const TAIL_MB = Number(arg('tail-mb', '30'))
const SECONDS = Number(arg('seconds', '60'))
const OVERLAYS = arg('overlays', 'toast,fight,respawn,xp,events,alertBanner,conCard,gaps,quests').split(',').filter(Boolean)
const TAB = arg('tab', 'overview')
const MINIMIZE = process.argv.includes('--minimized')
const MAIN_PROFILE = process.argv.includes('--main-profile')
const TRACE = process.argv.includes('--trace')

/** The last `mb` megabytes of the source, from its first whole line. */
function tailOf(path: string, mb: number): Buffer {
  const size = statSync(path).size
  const len = Math.min(size, Math.round(mb * 1048576))
  const buf = Buffer.alloc(len)
  const fd = openSync(path, 'r')
  try {
    readSync(fd, buf, 0, len, size - len)
  } finally {
    closeSync(fd)
  }
  return len === size ? buf : buf.subarray(buf.indexOf(10) + 1)
}

const TS = /^\[\w{3} (\w{3}) (\d{2}) (\d{2}):(\d{2}):(\d{2}) (\d{4})\] (.*)$/
const MONTHS = 'JanFebMarAprMayJunJulAugSepOctNovDec'

/** The busiest `seconds`-long stretch of the tail: each line's offset (s) and message. */
function busiestStretch(text: string, seconds: number): { at: number; msg: string }[] {
  const lines: { t: number; msg: string }[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = TS.exec(line)
    if (!m) continue
    const t = new Date(+m[6], MONTHS.indexOf(m[1]) / 3, +m[2], +m[3], +m[4], +m[5]).getTime() / 1000
    lines.push({ t, msg: m[7] })
  }
  let best = 0
  let bestCount = 0
  for (let i = 0, j = 0; i < lines.length; i++) {
    while (lines[j].t < lines[i].t - seconds) j++
    if (i - j > bestCount) {
      bestCount = i - j
      best = j
    }
  }
  const t0 = lines[best]?.t ?? 0
  return lines.slice(best, best + bestCount).map((l) => ({ at: l.t - t0, msg: l.msg }))
}

interface Win { pid: number; kind: string }

async function windowsOf(app: ElectronApplication): Promise<Win[]> {
  return app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((w) => {
      const url = w.webContents.getURL()
      const kind = /cursor\.html/.test(url) ? 'cursor' : (/[?&]kind=([^&]+)/.exec(url)?.[1] ?? 'main-window')
      return { pid: w.webContents.getOSProcessId(), kind }
    })
  )
}

type Metrics = Record<string, number>
async function perfMetrics(s: CDPSession): Promise<Metrics> {
  const r = (await s.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] }
  return Object.fromEntries(r.metrics.map((m) => [m.name, m.value]))
}

const NL = String.fromCharCode(10)
type Pages = Map<number, { kind: string; cdp: CDPSession; page: Page }>
interface PhaseCtx { app: ElectronApplication; rootPid: number; pages: Pages; roots: string[] }

/** One row per process: CPU, and for a window its renderer's script, style and layout rates. */
async function processRows(ctx: PhaseCtx, before: { c0: ReturnType<typeof treeCounters>; m0: Map<number, Metrics> }, pushBy: Map<number, number>, secs: number): Promise<[number, string][]> {
  const { c0, m0 } = before
  const c1 = treeCounters(ctx.rootPid)
  const lines: [number, string][] = []
  for (const [pid, b] of c1) {
    const a = c0.get(pid)
    if (!a) continue
    const p = ctx.pages.get(pid)
    const cpu = (100 * (b.cpu - a.cpu)) / secs
    const x = m0.get(pid) ?? {}
    const y = p ? await perfMetrics(p.cdp) : {}
    const rate = (k: string, scale = 1): string => (p ? ((scale * ((y[k] ?? 0) - (x[k] ?? 0))) / secs).toFixed(scale === 1 ? 2 : 1) : '')
    const push = pushBy.has(pid) ? ((pushBy.get(pid) ?? 0) / secs).toFixed(2) : ''
    const wkb = (((b.wbytes - a.wbytes) / 1024 / secs) * 60).toFixed(0)
    const name = p?.kind ?? b.type
    lines.push([cpu, `${name.padEnd(18)} ${cpu.toFixed(2).padStart(8)}  ${rate('ScriptDuration', 1000).padStart(10)}  ${rate('RecalcStyleCount').padStart(8)}  ${rate('LayoutCount').padStart(9)}  ${push.padStart(8)}  ${wkb.padStart(11)}`])
  }
  return lines.sort((l, r) => r[0] - l[0])
}

/** localStorage writes and frequent animation-frame callers per window since the last take. */
async function pageLines(pages: Pages): Promise<string[]> {
  const ls: string[] = []
  const raf: string[] = []
  for (const [, p] of pages) {
    const got = await takePageSignals(p.page)
    for (const [k, [n, chars]] of Object.entries(got.ls)) ls.push(`${p.kind} ${k}: ${String(n)} writes, ${(chars / 1024).toFixed(1)} KB`)
    for (const [k, n] of Object.entries(got.raf).sort((x, y) => y[1] - x[1]).slice(0, 4)) if (n >= 20) raf.push(`${p.kind} ${String(n)}x ${k}`)
  }
  return [`localStorage writes: ${ls.length ? ls.join('; ') : 'none'}`, `rAF callers (20+ in the phase): ${raf.length ? raf.join('; ') : 'none'}`]
}

/** The IPC lines: pushes per window and channel, and what crossed IPC from main, by channel. */
function trafficLines(t: { pushes: Record<string, number>; bytes: Record<string, number> }, kindOf: Map<number, string>, secs: number): string[] {
  const top = Object.entries(t.pushes).sort((x, y) => y[1] - x[1]).slice(0, 12)
  const total = Object.values(t.bytes).reduce((n, b) => n + b, 0)
  const perMin = (b: number): string => ((b / 1024 / secs) * 60).toFixed(0)
  return [
    'top pushes (window channel: per s): ' + top.map(([k, n]) => `${kindOf.get(+k.split(' ')[0]) ?? k.split(' ')[0]} ${k.split(' ')[1]}: ${(n / secs).toFixed(2)}`).join('; '),
    `main to windows over IPC (JSON KB/min): ${perMin(total)}; ` + Object.entries(t.bytes).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, b]) => `${k} ${perMin(b)}`).join('; ')
  ]
}

async function phase(label: string, ctx: PhaseCtx, during: (stopAt: number) => Promise<void>, trace = false): Promise<string> {
  const c0 = treeCounters(ctx.rootPid)
  const m0 = new Map<number, Metrics>()
  for (const [pid, p] of ctx.pages) {
    m0.set(pid, await perfMetrics(p.cdp))
    await takePageSignals(p.page)
  }
  await takeMainTraffic(ctx.app)
  if (MAIN_PROFILE) await startMainProfile(ctx.app)
  const began = Date.now()
  const stopAt = began + SECONDS * 1000
  const kindOf = new Map([...ctx.pages].map(([pid, p]) => [pid, p.kind]))
  const first = [...ctx.pages.values()][0]
  const traced = trace && first ? (async (): Promise<string[]> => {
    await sleep((SECONDS * 1000) / 2 - 2000)
    return tracePaints(first.cdp, kindOf, 4000)
  })() : Promise.resolve([] as string[])
  const { files } = await watchWrites(ctx.roots, () => during(stopAt))
  const secs = (Date.now() - began) / 1000
  const traffic = await takeMainTraffic(ctx.app)
  const pushBy = new Map<number, number>()
  for (const [k, n] of Object.entries(traffic.pushes)) pushBy.set(+k.split(' ')[0], (pushBy.get(+k.split(' ')[0]) ?? 0) + n)
  const lines = await processRows(ctx, { c0, m0 }, pushBy, secs)
  const rows = [`${NL}## ${label} (${secs.toFixed(0)} s)`, 'process            CPU%core  scriptMs/s  styles/s  layouts/s  pushes/s  write KB/min']
  rows.push(...lines.map((l) => l[1]), `total CPU%core ${lines.reduce((s, l) => s + l[0], 0).toFixed(2)}`)
  rows.push(...trafficLines(traffic, kindOf, secs), ...(await traced))
  if (MAIN_PROFILE) rows.push(`main JS self time: ${(await stopMainProfile(ctx.app)).join('; ')}`)
  rows.push(...(await pageLines(ctx.pages)), 'files written (rewrites, KB written in phase, size):')
  const fl = [...files].sort((x, y) => y[1].bytes - x[1].bytes)
  for (const [p, f] of fl.slice(0, 15)) rows.push(`  ${String(f.moments).padStart(3)}  ${(f.bytes / 1024).toFixed(0).padStart(8)} KB  ${String(f.size).padStart(10)}  ${p}`)
  return rows.join(NL)
}

/** Wait until the engine answers a module read (its "serving" line can come before any tap). */
async function waitServing(page: Page): Promise<void> {
  const t0 = Date.now()
  while (Date.now() - t0 < 240_000) {
    const snap = await page
      .evaluate(() => (window as unknown as { eq: { getModuleSnapshot: (m: string) => Promise<unknown> } }).eq.getModuleSnapshot('progression'))
      .catch(() => null)
    if (snap !== null) break
    await sleep(500)
  }
  console.log(`probe: engine serving after ${((Date.now() - t0) / 1000).toFixed(1)} s`)
}

/** Open the overlays asked for, go to the tab, minimize the main window when asked. */
async function arrange(app: ElectronApplication, page: Page): Promise<void> {
  for (const k of OVERLAYS) {
    await page.evaluate(async (kind) => {
      const eq = (window as unknown as { eq: { getOverlayState: () => Promise<Record<string, boolean>>; toggleOverlay: (k: string) => Promise<boolean> } }).eq
      if (!(await eq.getOverlayState())[kind]) await eq.toggleOverlay(kind)
    }, k)
  }
  await page.click(`[data-testid="nav-${TAB}"]`).catch(() => console.log(`no nav-${TAB}; staying on the first tab`))
  if (MINIMIZE) await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) if (!/kind=|cursor/.test(w.webContents.getURL())) w.minimize() })
}

/** A CDP session per window, keyed by its renderer pid, with the page counters installed. */
async function attachPages(app: ElectronApplication): Promise<Pages> {
  const pages: Pages = new Map()
  const wins = await windowsOf(app)
  for (const w of app.windows()) {
    const url = w.url()
    const kind = /cursor\.html/.test(url) ? 'cursor' : (/[?&]kind=([^&]+)/.exec(url)?.[1] ?? 'main-window')
    const pid = wins.find((x) => x.kind === kind)?.pid
    if (pid === undefined) continue
    const cdp = await w.context().newCDPSession(w)
    await cdp.send('Performance.enable')
    await countPageSignals(w)
    pages.set(pid, { kind, cdp, page: w })
  }
  return pages
}

/** Replay `script` into the log at its own pace, stamped now, until `stopAt`. */
async function replay(logPath: string, script: { at: number; msg: string }[], stopAt: number): Promise<void> {
  const t0 = Date.now()
  let i = 0
  while (Date.now() < stopAt && i < script.length) {
    const due = t0 + script[i].at * 1000
    if (due > Date.now()) await sleep(due - Date.now())
    const batch: string[] = []
    const now = new Date()
    while (i < script.length && t0 + script[i].at * 1000 <= Date.now()) batch.push(`${stamp(now)} ${script[i++].msg}`)
    if (batch.length) appendFileSync(logPath, `${batch.join(NL)}${NL}`)
  }
  while (Date.now() < stopAt) await sleep(250)
}

async function main(): Promise<void> {
  if (!SOURCE) throw new Error('resourceProbe: --log <path to an eqlog_Name_server.txt> is required')
  buildIfStale()
  buildEngineIfStale()
  const installDir = mkdtempSync(join(tmpdir(), 'eqc-resource-probe-'))
  mkdirSync(join(installDir, 'Logs'))
  const logPath = join(installDir, 'Logs', basename(SOURCE))
  const tail = tailOf(SOURCE, TAIL_MB)
  writeFileSync(logPath, tail)
  const script = busiestStretch(tail.toString('utf8'), SECONDS)
  console.log(`staged ${(tail.length / 1048576).toFixed(1)} MB; busy stretch ${String(script.length)} lines over ${String(SECONDS)} s`)

  const launched = await launchApp({ installDir })
  const { app } = launched
  try {
    const page: Page = await mainWindow(app)
    await waitServing(page)
    await arrange(app, page)
    await sleep(20_000)
    const rootPid = await app.evaluate(() => process.pid)
    const pages = await attachPages(app)
    await countMainTraffic(app)
    const ctx = { app, rootPid, pages, roots: [launched.userData, installDir] }
    const idle = await phase('IDLE: log quiet', ctx, async (stopAt) => {
      while (Date.now() < stopAt) await sleep(500)
    })
    const busy = await phase('BUSY: the busiest stretch of the log replayed', ctx, (stopAt) => replay(logPath, script, stopAt), TRACE)
    const report = `# resourceProbe ${new Date().toISOString()} tab=${TAB} minimized=${String(MINIMIZE)} overlays=${OVERLAYS.join(',')}${NL}${idle}${NL}${busy}${NL}`
    console.log(report)
    const out = arg('out', '')
    if (out) writeFileSync(out, report)
  } finally {
    await launched.close()
    await removeUserData(installDir)
  }
}

await main()
