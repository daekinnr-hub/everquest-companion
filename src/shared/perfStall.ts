// shared/perfStall.ts — WHO HELD MAIN'S EVENT LOOP (fork #20), the pure half: each lag-probe
// tick's split (main's CPU, GC pauses, the whole PC's CPU), the verdict, and the slow-reads.log
// line. Moved out of shared/perf.ts (2026-12-08) when the whole-PC CPU joined the split: perf.ts
// sits at its line ceiling. Like perf.ts it imports types only, so storeMigrations.ts's reach into
// perf.ts stays free of runtime imports. `tests/perf.test.mts` pins every rule here.

import type { PerfLagStats } from './perf'

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/**
 * WHAT HELD THE LOOP, for the window's worst probe interval (fork #20). The lag probe is late only
 * when the main thread could not run its timer: either main itself was busy (its own code, or a
 * garbage-collection pause), or it was waiting on something it does not control (a page of its
 * memory read back from disk, the OS not scheduling it). CPU time tells the two apart: busy
 * costs CPU, waiting does not.
 */
export interface PerfStallStats {
  /** The worst interval's wall length, ms: the probe's due interval plus its lateness. */
  spanMs: number
  /** Main-process CPU time (every thread of it, user + system) inside that interval, ms. */
  cpuMs: number
  /** Garbage-collection pause time inside that interval, ms. */
  gcMs: number
  /** How busy the WHOLE PC's CPU was over that interval, 0 to 100 (every core, every program).
   *  Absent when it was not measured (no per-core times on this runtime). */
  pcBusyPct?: number
}

/** One lag-probe tick as main records it: its lateness, when it ran, and main's CPU since the last. */
export interface PerfLagTick {
  driftMs: number
  /** `performance.now()` when the tick ran. */
  atMs: number
  /** Wall time since the previous tick (or the probe's start), ms. */
  spanMs: number
  /** Main-process CPU time over that span, ms. */
  cpuMs: number
  /** The whole PC's CPU busy share over that span, 0 to 100. Absent when not measured. */
  pcBusyPct?: number
}

/** One garbage-collection pause, as `PerformanceObserver('gc')` reports it. */
export interface PerfGcPause {
  startMs: number
  durationMs: number
}

/**
 * The window's worst tick, split (fork #20): its span, main's CPU in it, and the GC pause time
 * that overlaps it. Null when the window held no tick. Pure, so `tests/perf.test.mts` pins it.
 */
export function stallOf(ticks: readonly PerfLagTick[], gc: readonly PerfGcPause[]): PerfStallStats | null {
  let worst: PerfLagTick | null = null
  for (const t of ticks) if (worst === null || finite(t.driftMs) > finite(worst.driftMs)) worst = t
  if (worst === null) return null
  const end = finite(worst.atMs)
  const start = end - Math.max(0, finite(worst.spanMs))
  let gcMs = 0
  for (const p of gc) {
    const from = Math.max(start, finite(p.startMs))
    const to = Math.min(end, finite(p.startMs) + Math.max(0, finite(p.durationMs)))
    if (to > from) gcMs += to - from
  }
  return {
    spanMs: Math.round(Math.max(0, finite(worst.spanMs))),
    cpuMs: Math.round(Math.max(0, finite(worst.cpuMs))),
    gcMs: Math.round(gcMs),
    ...(worst.pcBusyPct === undefined ? {} : { pcBusyPct: worst.pcBusyPct })
  }
}

/**
 * Who held the loop in the worst interval (fork #20): 'starved' when main used little CPU while
 * the whole PC was at least `STARVED_PC_BUSY_PCT` busy, 'gc' when garbage collection covers half
 * the stall or more, 'busy' when main's own CPU time does, 'waiting' when main used little CPU on a
 * PC that was not full (the disk, memory paged back in, a call that blocks), and 'unknown' when
 * nothing was measured. Main's CPU counts every thread of the process, so 'busy' leans generous.
 *
 * 'starved' comes first because the app runs BELOW NORMAL priority (`yieldToGame`, JOS-366): on a
 * PC whose every core is taken by normal-priority work, Windows gives this app's threads no time
 * at all until its starvation boost, every few seconds. A GC pause then stretches too, so a long
 * GC on little CPU is starved, not collecting. Measured 2026-12-08 on the owner's PC (16 cores,
 * the game and other programs running): a below-normal timer probe ran 703 ms late with 0 ms of
 * CPU in the second the PC read 92 to 96% busy, while the same probe at normal priority beside it
 * was never late; the app's own stalls that day read 0 to 204 ms of CPU in 1 to 8.6 s, one with
 * 2453 ms of "GC" on 204 ms of CPU, and the engine (also below normal) stalled in the same seconds.
 */
export type PerfStallCause = 'starved' | 'gc' | 'busy' | 'waiting' | 'unknown'

/** The whole-PC busy share at and above which a low-CPU stall is the PC's, not a wait (see above). */
export const STARVED_PC_BUSY_PCT = 85

export function stallCause(lag: PerfLagStats, stall: PerfStallStats | undefined): PerfStallCause {
  if (stall === undefined || lag.samples === 0 || lag.maxMs <= 0) return 'unknown'
  const half = lag.maxMs / 2
  if (stall.cpuMs < half && stall.pcBusyPct !== undefined && stall.pcBusyPct >= STARVED_PC_BUSY_PCT) return 'starved'
  if (stall.gcMs >= half) return 'gc'
  if (stall.cpuMs >= half) return 'busy'
  return 'waiting'
}

/** A stall at least this long is written to `slow-reads.log` while the HUD is on (fork #20). */
export const STALL_LOG_MS = 500

const pcClause = (stall: PerfStallStats): string =>
  stall.pcBusyPct === undefined ? '' : `, whole PC CPU ${String(stall.pcBusyPct)}% busy`

/** The log line for one window's worst stall, without the timestamp the writer adds. */
export function stallLine(lag: PerfLagStats, stall: PerfStallStats | undefined): string {
  const split =
    stall === undefined
      ? ''
      : ` (main process CPU ${String(stall.cpuMs)} ms and garbage collection ${String(stall.gcMs)} ms in that ${String(stall.spanMs)} ms${pcClause(stall)}: ${stallCause(lag, stall)})`
  return `main event loop held ${String(lag.maxMs)} ms${split}`
}

/** Busy and total CPU time summed over every core, ms, as `os.cpus()` reports it. */
export interface PcCpuTimes {
  busyMs: number
  totalMs: number
}

/** The slice of `os.cpus()` the sum reads, structurally, so this file stays import-free. */
export interface CoreTimes {
  times: { user: number; nice: number; sys: number; idle: number; irq: number }
}

/** Every core's times summed. Null when the runtime gave no cores (nothing to measure). */
export function pcCpuTimesOf(cores: readonly CoreTimes[]): PcCpuTimes | null {
  if (cores.length === 0) return null
  let busyMs = 0
  let totalMs = 0
  for (const { times: t } of cores) {
    const busy = finite(t.user) + finite(t.nice) + finite(t.sys) + finite(t.irq)
    busyMs += busy
    totalMs += busy + finite(t.idle)
  }
  return { busyMs, totalMs }
}

/** The whole PC's busy share between two readings, 0 to 100, rounded. Undefined when either
 *  reading is missing or no time passed (the counters tick at the OS clock, about 15.6 ms). */
export function pcBusyPercent(prev: PcCpuTimes | null, next: PcCpuTimes | null): number | undefined {
  if (prev === null || next === null) return undefined
  const total = next.totalMs - prev.totalMs
  if (!(total > 0)) return undefined
  return Math.round(Math.min(100, Math.max(0, ((next.busyMs - prev.busyMs) / total) * 100)))
}
