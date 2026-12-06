/**
 * resourceProbeSignals.mts — the counters `resourceProbe.mts` installs in a launched app: pushes and
 * invoke replies main sends the windows (with their size), localStorage writes and animation-frame
 * requests in each window, a sampling profile of main's JS, and a browser-wide trace that names
 * what each renderer painted. Its own file for the factoring ceiling; a probe helper, never product.
 *
 * NO NAMED FUNCTIONS INSIDE `evaluate`: tsx wraps them in an esbuild `__name` helper that exists
 * only in this process (buffTimerSteps.mts records the trap).
 */
import { execFile, execFileSync } from 'node:child_process'
import { statSync, watch } from 'node:fs'
import { join } from 'node:path'
import type { CDPSession, ElectronApplication, Page } from 'playwright-core'
import { sleep } from './appHarness.mjs'

/** Count localStorage writes (a leveldb write each) and requestAnimationFrame callers in a window. */
export async function countPageSignals(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = globalThis as unknown as { __lsWrites?: Record<string, [number, number]>; __raf: Record<string, number> }
    if (g.__lsWrites) return
    g.__lsWrites = {}
    g.__raf = {}
    const origRaf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
      const at = (new Error().stack ?? '').split(String.fromCharCode(10))[2]?.trim() ?? '?'
      g.__raf[at] = (g.__raf[at] ?? 0) + 1
      return origRaf(cb)
    }
    const orig = Storage.prototype.setItem
    Storage.prototype.setItem = function (key: string, value: string): void {
      const w = g.__lsWrites!
      const prev = w[key] ?? [0, 0]
      w[key] = [prev[0] + 1, prev[1] + String(value).length]
      orig.call(this, key, value)
    }
  })
}

/** Take (and reset) a window's localStorage writes (key: [writes, chars]) and rAF callers. */
export async function takePageSignals(page: Page): Promise<{ ls: Record<string, [number, number]>; raf: Record<string, number> }> {
  return page
    .evaluate(() => {
      const g = globalThis as unknown as { __lsWrites?: Record<string, [number, number]>; __raf?: Record<string, number> }
      const out = { ls: g.__lsWrites ?? {}, raf: g.__raf ?? {} }
      g.__lsWrites = {}
      g.__raf = {}
      return out
    })
    .catch(() => ({ ls: {}, raf: {} }))
}

/**
 * Count every main → window push (by window pid and channel) and the JSON size of every push and
 * invoke reply (by channel). Those replies are main's pipe writes, which Windows counts in the
 * process's "I/O write bytes" beside its disk writes. The reply half reaches into Electron's
 * internal handler map; a probe may, a product never does.
 */
export async function countMainTraffic(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ app: a, webContents, ipcMain }) => {
    const g = globalThis as unknown as { __pushes: Record<string, number>; __ipcBytes: Record<string, number>; __patchSends?: () => void }
    g.__pushes = {}
    g.__ipcBytes = {}
    const all = [...webContents.getAllWebContents()]
    a.on('web-contents-created', (_e, wc) => {
      all.push(wc)
    })
    g.__patchSends = (): void => {
      for (const wc of all) {
        const w = wc as unknown as { __counted?: boolean; send: (ch: string, ...x: unknown[]) => void }
        if (w.__counted === true) continue
        w.__counted = true
        const orig = wc.send.bind(wc)
        w.send = (channel: string, ...args: unknown[]): void => {
          const k = `${String(wc.getOSProcessId())} ${channel}`
          g.__pushes[k] = (g.__pushes[k] ?? 0) + 1
          g.__ipcBytes[`send ${channel}`] = (g.__ipcBytes[`send ${channel}`] ?? 0) + (JSON.stringify(args)?.length ?? 0)
          orig(channel, ...args)
        }
      }
    }
    g.__patchSends()
    const handlers = (ipcMain as unknown as { _invokeHandlers?: Map<string, (...x: unknown[]) => unknown> })._invokeHandlers
    for (const [channel, fn] of [...(handlers ?? [])]) {
      handlers?.set(channel, async (...x: unknown[]) => {
        const r = await fn(...x)
        g.__ipcBytes[`reply ${channel}`] = (g.__ipcBytes[`reply ${channel}`] ?? 0) + (r === undefined ? 0 : (JSON.stringify(r)?.length ?? 0))
        return r
      })
    }
  })
}

/** Take (and reset) the pushes and IPC sizes counted since the last take. */
export async function takeMainTraffic(app: ElectronApplication): Promise<{ pushes: Record<string, number>; bytes: Record<string, number> }> {
  return app.evaluate(() => {
    const g = globalThis as unknown as { __pushes?: Record<string, number>; __ipcBytes?: Record<string, number>; __patchSends?: () => void }
    g.__patchSends?.()
    const out = { pushes: g.__pushes ?? {}, bytes: g.__ipcBytes ?? {} }
    g.__pushes = {}
    g.__ipcBytes = {}
    return out
  })
}

/** Start sampling main's JS (node:inspector inside main, 0.5 ms interval). */
export async function startMainProfile(app: ElectronApplication): Promise<void> {
  await app.evaluate(() => {
    const req = (process as unknown as { mainModule?: { require: (m: string) => unknown } }).mainModule?.require
    if (!req) return
    const { Session } = req('node:inspector') as typeof import('node:inspector')
    const g = globalThis as unknown as { __prof?: InstanceType<typeof Session> }
    const s = g.__prof ?? new Session()
    if (!g.__prof) s.connect()
    g.__prof = s
    s.post('Profiler.enable', () => s.post('Profiler.setSamplingInterval', { interval: 500 }, () => s.post('Profiler.start')))
  })
}

interface Profile { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[]; samples: number[]; timeDeltas: number[] }

/** Stop the profile; the top self-time functions as `ms fn file:line`. */
export async function stopMainProfile(app: ElectronApplication): Promise<string[]> {
  const profile = await app.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const g = globalThis as unknown as { __prof?: { post: (m: string, cb: (e: unknown, r: { profile: unknown }) => void) => void } }
        if (!g.__prof) return resolve(null)
        g.__prof.post('Profiler.stop', (_e, r) => resolve(r.profile))
      })
  )
  if (profile === null) return []
  const p = profile as Profile
  const self = new Map<number, number>()
  p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (p.timeDeltas[i] ?? 0)))
  const byFn = new Map<string, number>()
  for (const n of p.nodes) {
    const f = n.callFrame
    if (f.functionName === '(idle)' || f.functionName === '(program)') continue
    const key = `${f.functionName || '(anon)'} ${f.url.split(/[\\/]/).pop() ?? ''}:${String(f.lineNumber + 1)}`
    byFn.set(key, (byFn.get(key) ?? 0) + (self.get(n.id) ?? 0))
  }
  return [...byFn].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, us]) => `${(us / 1000).toFixed(0)} ms ${k}`)
}

interface TraceEvent { name: string; pid: number; args?: { data?: { nodeName?: string } } }

/**
 * A browser-wide trace over `ms`, from any page's session: per window, what it painted most (node
 * and class), and how many frames the GPU process drew. In a shown window every paint is a frame;
 * the stand-in for the GPU this hidden harness cannot see.
 */
export async function tracePaints(cdp: CDPSession, kindOf: Map<number, string>, ms: number): Promise<string[]> {
  const events: TraceEvent[] = []
  cdp.on('Tracing.dataCollected', (e: { value: TraceEvent[] }) => events.push(...e.value))
  const done = new Promise<void>((r) => cdp.once('Tracing.tracingComplete', () => r()))
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,viz', transferMode: 'ReportEvents' })
  await sleep(ms)
  await cdp.send('Tracing.end')
  await done
  const paints = new Map<string, number>()
  let draws = 0
  for (const e of events) {
    if (e.name === 'Graphics.Pipeline.DrawAndSwap' || e.name === 'Display::DrawAndSwap') draws += 1
    if (e.name !== 'Paint') continue
    const k = `${kindOf.get(e.pid) ?? `pid ${String(e.pid)}`}: ${(e.args?.data?.nodeName ?? '?').slice(0, 120)}`
    paints.set(k, (paints.get(k) ?? 0) + 1)
  }
  const secs = ms / 1000
  return [
    `GPU process frames drawn: ${(draws / secs).toFixed(1)}/s`,
    ...[...paints].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `paints ${(n / secs).toFixed(1)}/s ${k}`)
  ]
}

/** One process under the app's main pid: CPU seconds, I/O bytes written, working set and its peak
 *  (bytes), and its kind (`main`, a Chromium `--type`, or `engine`). */
export interface TreeProc { name: string; cpu: number; wbytes: number; ws: number; peakWs: number; type: string }

/** CPU seconds, bytes written and memory for every process under the app's main pid (engine included). */
export function treeCounters(rootPid: number): Map<number, TreeProc> {
  const json = execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,KernelModeTime,UserModeTime,WriteTransferCount,WorkingSetSize,PeakWorkingSetSize | ConvertTo-Json -Compress'
  ], { encoding: 'utf8', maxBuffer: 64 * 1048576 })
  const all = JSON.parse(json) as { ProcessId: number; ParentProcessId: number; Name: string; CommandLine: string | null; KernelModeTime: number; UserModeTime: number; WriteTransferCount: number; WorkingSetSize: number; PeakWorkingSetSize: number }[]
  const ids = new Set([rootPid])
  for (let grew = true; grew; ) {
    grew = false
    for (const p of all) if (ids.has(p.ParentProcessId) && !ids.has(p.ProcessId)) { ids.add(p.ProcessId); grew = true }
  }
  const out = new Map<number, TreeProc>()
  for (const p of all) {
    if (!ids.has(p.ProcessId)) continue
    const type = p.Name === 'engined.exe' ? 'engine' : (/--type=([a-z-]+)/.exec(p.CommandLine ?? '')?.[1] ?? 'main')
    // Win32_Process states the peak in KB and the working set in bytes.
    out.set(p.ProcessId, { name: p.Name, cpu: (p.KernelModeTime + p.UserModeTime) / 1e7, wbytes: p.WriteTransferCount, ws: p.WorkingSetSize, peakWs: p.PeakWorkingSetSize * 1024, type })
  }
  return out
}

/**
 * Average GPU utilisation (%) per pid over about `samples` seconds, all engines summed, from Windows'
 * own `\GPU Engine(*)\Utilization Percentage` counters (the audit's live-app instrument). Runs beside
 * a phase: start it, do the phase, await it.
 */
export function gpuByPid(samples: number): Promise<Map<number, number>> {
  const ps = [
    `$s = @(Get-Counter '\\GPU Engine(*)\\Utilization Percentage' -SampleInterval 1 -MaxSamples ${String(samples)} -ErrorAction SilentlyContinue)`,
    '$t = @{}',
    "foreach ($set in $s) { foreach ($c in $set.CounterSamples) { if ($c.InstanceName -match 'pid_(\\d+)_') { $p = [int]$Matches[1]; $t[$p] = $t[$p] + $c.CookedValue } } }",
    '$n = [math]::Max(1, $s.Count)',
    '$t.GetEnumerator() | ForEach-Object { "$($_.Key) $([math]::Round($_.Value / $n, 3))" }'
  ].join('; ')
  return new Promise((resolve) => {
    execFile('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 16 * 1048576 }, (_err, out) => {
      const m = new Map<number, number>()
      for (const line of String(out).split(/\r?\n/)) {
        const [pid, pct] = line.trim().split(' ')
        if (pid && pct) m.set(Number(pid), Number(pct))
      }
      resolve(m)
    })
  })
}

/** Writes per file under `roots` while `run` runs: rewrite moments (1 s apart) and bytes. */
export async function watchWrites<T>(roots: string[], run: () => Promise<T>): Promise<{ result: T; files: Map<string, { moments: number; bytes: number; size: number }> }> {
  const files = new Map<string, { moments: number; bytes: number; size: number; last: number }>()
  const watchers = roots.map((root) =>
    watch(root, { recursive: true }, (_e, name) => {
      if (!name) return
      const p = join(root, name)
      let size = 0
      try {
        const s = statSync(p)
        if (!s.isFile()) return
        size = s.size
      } catch {
        return
      }
      const f = files.get(p) ?? { moments: 0, bytes: 0, size, last: 0 }
      const now = Date.now()
      if (now - f.last > 1000) {
        f.moments += 1
        f.bytes += size
      }
      f.size = size
      f.last = now
      files.set(p, f)
    })
  )
  try {
    return { result: await run(), files }
  } finally {
    for (const w of watchers) w.close()
  }
}
