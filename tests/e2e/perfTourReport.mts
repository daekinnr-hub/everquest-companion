/**
 * perfTourReport.mts — the version benchmark's tables (perfTour.mts `report`): one JSON per launch in
 * the results folder, read back as median and spread per version.
 *
 * A cell is `median ±h` where h is half the range of that version's runs, so the noise reads beside
 * the number. A tab a version does not have reads "n/a (not in this version)", never 0. The "after"
 * column is compared with each base: a change above 10% is flagged REGRESSION when it is also larger
 * than the sum of the two half-ranges and than a floor (50 ms for a click, 2% of a core for CPU),
 * else "within noise". Launch, fold and idle totals are a separate table from the tabs, with how many
 * tabs, stops and windows each version had, so a slower total can be read fairly.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

interface Stop { stop: string; label: string; visit: number; ms: number | null; capped: boolean }
interface ProcRow { type: string; count: number; cpuPct: number; wsMb: number; writeMb: number }
interface Run {
  label: string
  round: number
  gameRunning: boolean
  build: { commit?: string } | null
  launch: Record<string, number | undefined>
  phases: Record<string, number | undefined>
  fold: { scanMs: number; spellDbMs: number | null; scanBytes: number | null } | null
  foldEvents: number | null
  enginePeakMb: number
  tour: { stops: Stop[]; nav: { key: string; label: string }[] }
  tourMs: number
  windows: string[]
  idle: ProcRow[]
  filesWritten: { path: string; moments: number; bytes: number; size: number }[]
  blockedFetches: string[]
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const half = (xs: number[]): number => (Math.max(...xs) - Math.min(...xs)) / 2

interface Stat { med: number; h: number; n: number }
function stat(xs: (number | null | undefined)[]): Stat | null {
  const v = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
  return v.length === 0 ? null : { med: median(v), h: half(v), n: v.length }
}

const fmt = (s: Stat | null, digits = 0): string => (s === null ? 'n/a (not in this version)' : `${s.med.toFixed(digits)} ±${s.h.toFixed(digits)}`)

/** after against base: '' when either is missing. */
function verdict(after: Stat | null, base: Stat | null, floor: number): string {
  if (after === null || base === null) return ''
  if (Math.max(after.med, base.med) < floor) return 'both negligible'
  const pct = (100 * (after.med - base.med)) / base.med
  const sign = pct >= 0 ? '+' : ''
  const big = pct > 10 && after.med - base.med > Math.max(floor, after.h + base.h)
  const tag = big ? ' **REGRESSION**' : pct > 10 ? ' (within noise)' : ''
  return `${sign}${pct.toFixed(0)}%${tag}`
}

function loadRuns(dir: string): Map<string, Run[]> {
  const by = new Map<string, Run[]>()
  for (const f of readdirSync(dir).filter((n) => /-run\d+\.json$/.test(n))) {
    const r = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Run
    by.set(r.label, [...(by.get(r.label) ?? []), r])
  }
  return by
}

interface Metric { name: string; get: (r: Run) => number | null | undefined; digits?: number; floor: number }

const gap = (a: number | undefined, b: number | undefined): number | null => (a === undefined || b === undefined ? null : a - b)
const visitMs = (r: Run, stop: string, visit: number): number => r.tour.stops.find((x) => x.stop === stop && x.visit === visit)?.ms ?? 0

/** The stops every run of every version measured: the fair base for a tour total across versions. */
function commonStops(by: Map<string, Run[]>, visit: number): string[] {
  const runs = [...by.values()].flat()
  const first = runs[0]?.tour.stops.filter((x) => x.visit === visit).map((x) => x.stop) ?? []
  return first.filter((stop) => runs.every((r) => r.tour.stops.some((x) => x.stop === stop && x.visit === visit)))
}

function commonTotals(by: Map<string, Run[]>): Metric[] {
  return [1, 2].map((visit) => {
    const stops = commonStops(by, visit)
    return { name: `Tour, the ${String(stops.length)} stops every version has, visit ${String(visit)} (sum ms)`, get: (r: Run) => stops.reduce((n, st) => n + visitMs(r, st, visit), 0), floor: 500 }
  })
}

const idleOf = (r: Run, type: string, k: 'cpuPct' | 'wsMb' | 'writeMb'): number => r.idle.filter((p) => p.type === type).reduce((n, p) => n + p[k], 0)
const idleAll = (r: Run, k: 'cpuPct' | 'wsMb' | 'writeMb'): number => r.idle.reduce((n, p) => n + p[k], 0)
const stateFiles = (r: Run): { n: number; mb: number } => {
  const f = r.filesWritten.filter((x) => x.path.startsWith('<userData>'))
  return { n: f.reduce((s, x) => s + x.moments, 0), mb: f.reduce((s, x) => s + x.bytes, 0) / 1048576 }
}

const TOTALS: Metric[] = [
  { name: 'Launch: first window (ms)', get: (r) => r.launch.firstWindow, floor: 200 },
  { name: 'Launch: main window bridge (ms)', get: (r) => r.launch.bridge, floor: 200 },
  { name: 'Startup profile: window created (main ms)', get: (r) => r.phases.windowCreated, floor: 100 },
  { name: 'Startup profile: renderer hydrated (main ms)', get: (r) => r.phases.rendererHydrated, floor: 200 },
  { name: 'Launch: engine process started (ms)', get: (r) => r.launch.engineStarted, floor: 500 },
  { name: 'Launch: fold landed (ms)', get: (r) => r.launch.foldLanded, floor: 1000 },
  { name: 'Launch: serving (ms)', get: (r) => r.launch.serving, floor: 1000 },
  { name: 'Launch: Overview ready (ms)', get: (r) => r.launch.overviewReady, floor: 1000 },
  { name: 'Overview ready after serving (ms)', get: (r) => gap(r.launch.overviewReady, r.launch.serving), floor: 1000 },
  { name: 'Engine scan, its own clock (ms)', get: (r) => r.fold?.scanMs, floor: 500 },
  { name: 'Engine spell DB (ms)', get: (r) => r.fold?.spellDbMs, floor: 100 },
  { name: 'Engine peak working set (MB)', get: (r) => r.enginePeakMb, floor: 20 },
  { name: 'Tour, whole walk (ms)', get: (r) => r.tourMs, floor: 2000 },
  { name: 'Idle CPU, all app processes (% of a core)', get: (r) => idleAll(r, 'cpuPct'), digits: 2, floor: 2 },
  { name: 'Idle CPU, main (%)', get: (r) => idleOf(r, 'main', 'cpuPct'), digits: 2, floor: 2 },
  { name: 'Idle CPU, renderers (%)', get: (r) => idleOf(r, 'renderer', 'cpuPct'), digits: 2, floor: 2 },
  { name: 'Idle CPU, GPU process (%)', get: (r) => idleOf(r, 'gpu-process', 'cpuPct'), digits: 2, floor: 2 },
  { name: 'Idle CPU, engine (%)', get: (r) => idleOf(r, 'engine', 'cpuPct'), digits: 2, floor: 2 },
  { name: 'Memory after idle, all processes (MB)', get: (r) => idleAll(r, 'wsMb'), floor: 50 },
  { name: 'Memory after idle, main (MB)', get: (r) => idleOf(r, 'main', 'wsMb'), floor: 20 },
  { name: 'Memory after idle, renderers (MB)', get: (r) => idleOf(r, 'renderer', 'wsMb'), floor: 20 },
  { name: 'Memory after idle, engine (MB)', get: (r) => idleOf(r, 'engine', 'wsMb'), floor: 20 },
  { name: 'Idle I/O written, engine (MB)', get: (r) => idleOf(r, 'engine', 'writeMb'), digits: 2, floor: 1 },
  { name: 'Idle I/O written, main (MB, pipes included)', get: (r) => idleOf(r, 'main', 'writeMb'), digits: 2, floor: 1 },
  { name: 'Idle userData writes (file write moments)', get: (r) => stateFiles(r).n, floor: 2 },
  { name: 'Idle userData writes (MB at those moments)', get: (r) => stateFiles(r).mb, digits: 2, floor: 1 }
]

const COUNTS: { name: string; get: (r: Run) => number }[] = [
  { name: 'Left-nav tabs', get: (r) => r.tour.nav.length },
  { name: 'Stops measured in the tour', get: (r) => r.tour.stops.length },
  { name: 'Windows open (main + overlays + cursor ring)', get: (r) => r.windows.length },
  { name: 'Fold events (engine)', get: (r) => r.foldEvents ?? 0 },
  { name: 'Blocked network attempts', get: (r) => r.blockedFetches.length },
  { name: 'Runs where the archive refresh still ran', get: (r) => (r.launch.archiveRefresh !== undefined ? 1 : 0) },
  { name: 'Runs with EverQuest running', get: (r) => (r.gameRunning ? 1 : 0) }
]

function header(labels: string[], extra: string[]): string[] {
  return [`| Metric | ${[...labels, ...extra].join(' | ')} |`, `|---|${[...labels, ...extra].map(() => '---').join('|')}|`]
}

function totalsTable(by: Map<string, Run[]>, labels: string[], after: string, bases: string[]): string[] {
  const out = header(labels, bases.map((b) => `${after} vs ${b}`))
  for (const m of [...TOTALS, ...commonTotals(by)]) {
    const s = new Map(labels.map((l) => [l, stat((by.get(l) ?? []).map(m.get))]))
    const cells = labels.map((l) => fmt(s.get(l) ?? null, m.digits))
    const vs = bases.map((b) => verdict(s.get(after) ?? null, s.get(b) ?? null, m.floor))
    out.push(`| ${m.name} | ${[...cells, ...vs].join(' | ')} |`)
  }
  for (const c of COUNTS) {
    const cells = labels.map((l) => {
      const xs = (by.get(l) ?? []).map(c.get)
      return xs.length ? `${String(Math.min(...xs))}${Math.max(...xs) !== Math.min(...xs) ? `-${String(Math.max(...xs))}` : ''}` : 'n/a'
    })
    out.push(`| ${c.name} | ${[...cells, ...bases.map(() => '')].join(' | ')} |`)
  }
  return out
}

/** Every stop any version has, in the order the "after" version walks them (then the rest). */
function stopOrder(by: Map<string, Run[]>, after: string): Map<string, string> {
  const names = new Map<string, string>()
  const runs = [...(by.get(after) ?? []), ...[...by.values()].flat()]
  for (const r of runs) for (const s of r.tour.stops) if (!names.has(s.stop)) names.set(s.stop, s.label)
  return names
}

/** What every table is drawn from: the runs by version, the column order, the after and base labels. */
interface Cols { by: Map<string, Run[]>; labels: string[]; after: string; bases: string[] }

function tabTable({ by, labels, after, bases }: Cols, visit: number): string[] {
  const out = header(labels, bases.map((b) => `${after} vs ${b}`))
  out[0] = out[0].replace('| Metric |', '| Tab (testid, label) |')
  for (const [stop, label] of stopOrder(by, after)) {
    const s = new Map(labels.map((l) => [l, stat((by.get(l) ?? []).map((r) => r.tour.stops.find((x) => x.stop === stop && x.visit === visit)?.ms))]))
    if ([...s.values()].every((x) => x === null)) continue
    const cells = labels.map((l) => fmt(s.get(l) ?? null))
    const vs = bases.map((b) => verdict(s.get(after) ?? null, s.get(b) ?? null, 50))
    out.push(`| \`${stop}\` ${label.slice(0, 28)} | ${[...cells, ...vs].join(' | ')} |`)
  }
  return out
}

/** Labels whose name changed between versions, for the same testid. */
function renames(by: Map<string, Run[]>, labels: string[]): string[] {
  const seen = new Map<string, Map<string, string>>()
  for (const l of labels) {
    for (const s of (by.get(l) ?? [])[0]?.tour.stops ?? []) {
      const m = seen.get(s.stop) ?? new Map<string, string>()
      m.set(l, s.label.replace(/[\d/()]+/g, ' ').replace(/\s+/g, ' ').trim())
      seen.set(s.stop, m)
    }
  }
  return [...seen].filter(([, m]) => new Set(m.values()).size > 1).map(([stop, m]) => `- \`${stop}\`: ${[...m].map(([l, n]) => `${l} "${n}"`).join(', ')}`)
}

export function writeReport(dir: string, after: string, bases: string[], mdPath: string): void {
  const by = loadRuns(dir)
  const labels = [...by.keys()].sort((a, b) => (a === after ? 1 : b === after ? -1 : a.localeCompare(b, undefined, { numeric: true })))
  const lines = [
    `Runs per version: ${labels.map((l) => `${l} ${String(by.get(l)?.length ?? 0)} (${(by.get(l) ?? [])[0]?.build?.commit ?? '?'})`).join(', ')}.`,
    'Cells: median ±half the range over the runs. Times in ms from just before the launch unless named otherwise.',
    '',
    '### Launch, fold and idle totals',
    '',
    ...totalsTable(by, labels, after, bases),
    '',
    '### Tabs, first visit (click to ready, ms)',
    '',
    ...tabTable({ by, labels, after, bases }, 1),
    '',
    '### Tabs, second visit (click to ready, ms)',
    '',
    ...tabTable({ by, labels, after, bases }, 2),
    '',
    '### Tab labels that differ between versions (same testid)',
    '',
    ...(renames(by, labels).length ? renames(by, labels) : ['- none']),
    ''
  ]
  const md = lines.join('\n')
  if (mdPath !== '') writeFileSync(mdPath, md)
  console.log(md)
}
