// shared/crawlMark.ts — the Dungeon Crawl "hit 100%" mark, for the devs gathering crawl data (owner,
// 2026-12-08: "We want to accurately calculate the number of mobs in a DC that are required to
// complete it"; "we need a dev mode for the dungeon crawl, so we can hit it to indicate it's hit
// 100% ... he'll give me details via some sort of COPY command to give to you, and same with me").
//
// WHY A MARK: a crawl completes only once it has N kills AND its named mobs; the named count toward
// N. A group that reaches N before the named keeps killing, so the count at the completion line
// overstates N. The game's tracker window shows the kill part reach 100%, the log does not; so a dev
// presses "Crawl hit 100%" at that moment and the app counts the run's kills up to it, then on to the
// completion (the engine's `crawlKills` live run lists each counted kill, `crawl_kills.rs`).
//
// Shown only to the three names below, never behind a setting (owner's change the same day). Pure,
// relative imports; tests/crawlMark.test.mts.

import { groupNames, type AliasAware } from './characterAliases'
import { crawlDuration, crawlPlace, type CrawlRun } from './crawlKills'
// The zone pack's own key (article dropped), as shared/crawlRares.ts matches slain names.
import { mobKey } from './planner/itemSupply'
import type { ZoneLootPack } from './zoneLoot'

/**
 * Who sees the mark button (owner, 2026-12-08: "we want the dungeon crawl calculator to be simple,
 * only if it sees MALKIL or DRYWROUGHT or KALTINRIL; the reason is that we will be gathering data for
 * you"). Matched on the attached log's name and every alias of it, case ignored.
 */
export const CRAWL_MARK_DEVS: readonly string[] = ['Malkil', 'Drywrought', 'Kaltinril']

/** Marked runs kept in `<userData>/crawl-marks.json`, newest first. */
export const CRAWL_MARKS_CAP = 200

/** Does the attached character (any of its names) see the mark button? */
export function isCrawlMarkDev(c: AliasAware | null | undefined): boolean {
  if (c === null || c === undefined) return false
  const devs = new Set(CRAWL_MARK_DEVS.map((n) => n.toLowerCase()))
  return [c.name, ...groupNames(c)].some((n) => devs.has(n.toLowerCase()))
}

/** A mob's kills in one stretch of the run. */
export interface CrawlMarkName {
  name: string
  n: number
  /** The app's mob data calls it named or rare (the zone pack's Rare / Named or raid section, a rare con, a placeholder). */
  named: boolean
}

/** One marked run: what the Copy text says. */
export interface CrawlMark {
  /** `<character>_<server>_<run start>`, lower-cased: one mark per run. */
  id: string
  character: string
  server: string
  /** The zone line as printed. */
  zoneLine: string
  zone: string
  tier: string
  instance?: number
  startTs: number
  markTs: number
  atMark: number
  atMarkNames: CrawlMarkName[]
  doneTs?: number
  afterMark: number
  afterMarkNames: CrawlMarkName[]
  /** Named or rare mobs slain after the mark (each once). */
  namedAfter: string[]
}

/**
 * The zone's named and rare mobs by the app's mob data: the pack's Rare / Named and raid sections, a
 * con that said "a rare creature", or a wiki page naming its placeholder (as crawlRares.ts lists them).
 */
export function crawlNamedTest(pack: ZoneLootPack): (name: string) => boolean {
  const keys = new Set<string>()
  for (const m of pack.mobs) {
    const named = m.section === 'rare' || m.section === 'raid' || m.rareSpawn === true || (m.placeholders?.length ?? 0) > 0
    if (!named) continue
    keys.add(m.key)
    for (const a of m.aliases) keys.add(a)
  }
  return (name) => keys.has(mobKey(name))
}

function tally(kills: NonNullable<CrawlRun['kills']>, isNamed: (name: string) => boolean): CrawlMarkName[] {
  const by = new Map<string, CrawlMarkName>()
  for (const k of kills) {
    const key = k.n.toLowerCase()
    const row = by.get(key)
    if (row) row.n += 1
    else by.set(key, { name: k.n, n: 1, named: isNamed(k.n) })
  }
  return [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
}

/**
 * The mark for `run` pressed at `markTs`: kills up to and in the mark's second at the mark, the rest
 * after it (the engine stops listing kills past the completion's own second). `isNamed` is the app's
 * mob data for the run's zone.
 */
export function crawlMarkOf(
  run: CrawlRun,
  markTs: number,
  who: { character: string; server: string },
  isNamed: (name: string) => boolean
): CrawlMark {
  const kills = run.kills ?? []
  const before = kills.filter((k) => k.t <= markTs)
  const after = kills.filter((k) => k.t > markTs)
  const afterNames = tally(after, isNamed)
  const place = crawlPlace(run.zone)
  return {
    id: `${who.character}_${who.server}_${String(run.startTs)}`.toLowerCase(),
    character: who.character,
    server: who.server,
    zoneLine: run.zone,
    zone: place.zone,
    tier: place.tier,
    ...(run.instance === undefined ? {} : { instance: run.instance }),
    startTs: run.startTs,
    markTs,
    atMark: before.length,
    atMarkNames: tally(before, isNamed),
    ...(run.doneTs === undefined ? {} : { doneTs: run.doneTs }),
    afterMark: after.length,
    afterMarkNames: afterNames,
    namedAfter: afterNames.filter((r) => r.named).map((r) => r.name)
  }
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** `2026-12-08 13:44:53` in the PC's local time, as the log prints it. */
export function localStamp(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function names(rows: readonly CrawlMarkName[]): string {
  return rows.length === 0 ? '  (none)' : rows.map((r) => `  ${r.named ? '* ' : ''}${r.name} x${String(r.n)}`).join('\n')
}

/** The Copy text: compact, one fact a line, for pasting to the coordinator. */
export function crawlMarkText(m: CrawlMark, stamp: (ts: number) => string = localStamp): string {
  const namedAt = m.atMarkNames.filter((r) => r.named).reduce((s, r) => s + r.n, 0)
  const lines = [
    `DC 100% mark: ${m.character} (${m.server})`,
    `Zone: ${m.zone} (${m.tier})${m.instance === undefined ? '' : `, instance ${String(m.instance)}`}`,
    `Run start: ${stamp(m.startTs)}`,
    `100% mark: ${stamp(m.markTs)} (${crawlDuration(m.markTs - m.startTs)} in)`,
    `Kills at mark: ${String(m.atMark)} (named ${String(namedAt)})`,
    names(m.atMarkNames)
  ]
  if (m.doneTs === undefined) {
    lines.push(`Completed: not yet`, `Kills after mark so far: ${String(m.afterMark)}`, names(m.afterMarkNames))
  } else {
    lines.push(
      `Completed: ${stamp(m.doneTs)} (${crawlDuration(m.doneTs - m.markTs)} after mark)`,
      `Kills mark to completion: ${String(m.afterMark)}`,
      names(m.afterMarkNames),
      `Named after mark: ${m.namedAfter.length === 0 ? 'none' : m.namedAfter.join(', ')}`,
      `Duration: ${crawlDuration(m.doneTs - m.startTs)}, total kills ${String(m.atMark + m.afterMark)}`
    )
  }
  lines.push('(* = named or rare in the app data)')
  return lines.join('\n')
}

/** `marks` with `m` in place of its run's older copy, newest first, capped. */
export function withCrawlMark(marks: readonly CrawlMark[], m: CrawlMark): CrawlMark[] {
  return [m, ...marks.filter((x) => x.id !== m.id)].slice(0, CRAWL_MARKS_CAP)
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isStr = (v: unknown): v is string => typeof v === 'string'

function asNames(v: unknown): CrawlMarkName[] | null {
  if (!Array.isArray(v)) return null
  const out: CrawlMarkName[] = []
  for (const r of v as unknown[]) {
    const o = r as Partial<CrawlMarkName> | null
    if (o === null || typeof o !== 'object' || !isStr(o.name) || !isNum(o.n)) return null
    out.push({ name: o.name, n: o.n, named: o.named === true })
  }
  return out
}

const STR_FIELDS = ['id', 'character', 'server', 'zoneLine', 'zone', 'tier'] as const
const NUM_FIELDS = ['startTs', 'markTs', 'atMark', 'afterMark'] as const

/** A stored or renderer-sent mark, checked field by field; null when it is not one. */
export function asCrawlMark(v: unknown): CrawlMark | null {
  const o = v as Partial<CrawlMark> | null
  if (o === null || typeof o !== 'object') return null
  if (!STR_FIELDS.every((k) => isStr(o[k])) || !NUM_FIELDS.every((k) => isNum(o[k]))) return null
  const atMarkNames = asNames(o.atMarkNames)
  const afterMarkNames = asNames(o.afterMarkNames)
  if (atMarkNames === null || afterMarkNames === null) return null
  const m = o as CrawlMark
  return {
    id: m.id,
    character: m.character,
    server: m.server,
    zoneLine: m.zoneLine,
    zone: m.zone,
    tier: m.tier,
    ...(isNum(o.instance) ? { instance: o.instance } : {}),
    startTs: m.startTs,
    markTs: m.markTs,
    atMark: m.atMark,
    atMarkNames,
    ...(isNum(o.doneTs) ? { doneTs: o.doneTs } : {}),
    afterMark: m.afterMark,
    afterMarkNames,
    namedAfter: Array.isArray(o.namedAfter) ? o.namedAfter.filter(isStr) : []
  }
}

/** The stored file's marks: the good ones, newest first, capped. */
export function asCrawlMarks(v: unknown): CrawlMark[] {
  const list = (v as { marks?: unknown } | null)?.marks
  if (!Array.isArray(list)) return []
  return list.map(asCrawlMark).filter((m): m is CrawlMark => m !== null).slice(0, CRAWL_MARKS_CAP)
}
