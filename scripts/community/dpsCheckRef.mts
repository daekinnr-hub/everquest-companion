// dpsCheckRef.mts — the REFERENCE side of dps-check.mts: an independent reading of the damage lines
// and EQLogParser's time rules, written from its source (github.com/kauffman12/EQLogParser, read as
// data, nothing run). Nothing here imports the app or the engine: the regexes, the fight rows and the
// clocks are this file's own, so an agreement with the meter is two codes agreeing.
//
// EQLogParser's rules, with the file each comes from:
//   * A fight row is one NPC name's engagement: a new row when the same name is hit again more than
//     30 s after its last fact (`FightProjection.EngagementGapS`), or after a strictly later line
//     follows its slain line. Facts are hits AND misses aimed at the NPC (`FightSummarySource.AddDamage`).
//   * A row's span is its first to last fact; a player's span in a row is that player's first to last
//     fact on it (`StatsUtil.UpdateTimeSegments`).
//   * Spans are summed with `TimeRange`: spans 6 s or less apart merge, and each merged span counts
//     `end - begin + 1` seconds (`TimeRange.cs`, `Offset = 6`, `TimeSegment.Total`).
//   * DPS = total / the player's own TimeRange; SDPS = total / the selection's TimeRange of row spans
//     (`StatsUtil.CalculateRates`, `DamageStatsBuilder` `_raidTotals.Ranges`). A player with pets
//     ("+Pets") uses the union of the player's and the pets' spans (`DamageStatsBuilder`, children).
//
// Which names are players and which pet is whose is NOT re-derived here: EQLogParser learns that from
// /who, group lines and its own pet rules, which have no EQ Legends equivalent in the log. The names
// come from the engine's rows (`sideOf` in dps-check.mts), and the report counts damage by names the
// engine lists nowhere, so a row missing from the meter still shows.

/** One parsed damage-side line: who hit (or swung at) whom, when, and for how much. */
export interface Fact {
  /** epoch ms of the line's second */
  t: number
  att: string
  def: string
  amt: number
  /** a landed hit (counts damage); false for a miss, dodge, parry and the like (counts time only) */
  hit: boolean
  kind: 'melee' | 'dd' | 'dot' | 'ds' | 'miss'
}

/** A resist on one of a player's spells: no damage and no EQLogParser fact, but our own clock counts it. */
export interface Resist {
  t: number
  att: string
  def: string
}

export interface Parsed {
  facts: Fact[]
  resists: Resist[]
  deaths: { t: number; who: string }[]
  /** `X has taken N damage by Spell.` lines: no caster named, so nobody's damage here. */
  casterless: number
  /** damage-shaped lines no pattern read, by shape (digits as N), for the report. */
  unread: Map<string, number>
}

const MONTHS: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11
}

/** `[Sun Dec 13 02:26:43 2026] ...` to epoch ms in the host's zone (as the engine's parity reads it), else null. */
export function lineTs(line: string): number | null {
  const m = /^\[\w{3} (\w{3}) (\d\d) (\d\d):(\d\d):(\d\d) (\d{4})\]/.exec(line)
  if (!m) return null
  const mon = MONTHS[m[1]]
  if (mon === undefined) return null
  return new Date(+m[6], mon, +m[2], +m[3], +m[4], +m[5]).getTime()
}

/** A name as a key: lower case, `You`/`YOU` as `you`. */
export function nameKey(s: string): string {
  const k = s.trim().toLowerCase()
  return k === 'yourself' ? 'you' : k
}

const VERBS =
  'hits|hit|slashes|slash|crushes|crush|pierces|pierce|kicks|kick|bashes|bash|punches|punch|strikes|strike|' +
  'backstabs|backstab|bites|bite|claws|claw|mauls|maul|gores|gore|stings|sting|slices|slice|smashes|smash|' +
  'rends|rend|shoots|shoot|frenzies on|frenzy on|slams|slam|sweeps|sweep|burns|burn|learns|learn|' +
  'cleaves|cleave|reaves|reave|smites|smite|stabs|stab'

const RX = {
  // `You punch X for 12 points of damage.`, `Malkil hit X for 2881 points of fire damage by Sunstrike X.`
  hit: new RegExp(`^(.+?) (${VERBS}) (.+) for (\\d+) points? of (?:([a-z-]+) )?damage(?: by (.+))?\\.$`),
  dotYour: /^(.+) has taken (\d+) damage from your (.+)\.$/,
  dotBy: /^(.+) has taken (\d+) damage from (.+) by (.+)\.$/,
  dotNone: /^(.+) has taken (\d+) damage by (.+)\.$/,
  dsYour: /^(.+) is \w+ by YOUR \w+ for (\d+) points of non-melee damage\.$/,
  dsBy: /^(.+) is \w+ by (.+)'s \w+ for (\d+) points of non-melee damage\.$/,
  dsOnYou: /^YOU are \w+ by (.+)'s \w+ for (\d+) points of non-melee damage!$/,
  missYou: /^You try to (\w+(?: on)?) (.+), but (.+)!$/,
  missBy: /^(.+?) tries to (\w+(?: on)?) (.+), but (.+)!$/,
  resistYour: /^(.+) resisted your (.+)!$/,
  slainBy: /^(.+) has been slain by (.+)!$/,
  slainYou: /^You have slain (.+)!$/
}

/** The line's text after the timestamp, with trailing `(Critical)` / `(Riposte)` style tags removed. */
function body(line: string): string {
  let s = line.slice(27).trimEnd()
  for (let m = /\s\([^()]*\)$/.exec(s); m; m = /\s\([^()]*\)$/.exec(s)) s = s.slice(0, m.index)
  return s
}

/** The hit and miss shapes; null when the line is neither. */
function readSwing(s: string, t: number): Fact | null {
  let m = RX.hit.exec(s)
  if (m) {
    const kind = m[5] || m[6] ? 'dd' : 'melee'
    return { t, att: nameKey(m[1]), def: nameKey(m[3]), amt: +m[4], hit: true, kind }
  }
  if ((m = RX.missYou.exec(s))) return { t, att: 'you', def: nameKey(m[2]), amt: 0, hit: false, kind: 'miss' }
  if ((m = RX.missBy.exec(s))) return { t, att: nameKey(m[1]), def: nameKey(m[3]), amt: 0, hit: false, kind: 'miss' }
  return null
}

/** The DoT and damage-shield shapes; `'casterless'` for a DoT tick that names no caster. */
function readTick(s: string, t: number): Fact | 'casterless' | null {
  let m = RX.dotYour.exec(s)
  if (m) return { t, att: 'you', def: nameKey(m[1]), amt: +m[2], hit: true, kind: 'dot' }
  if ((m = RX.dotBy.exec(s))) return { t, att: nameKey(m[4]), def: nameKey(m[1]), amt: +m[2], hit: true, kind: 'dot' }
  if (RX.dotNone.test(s)) return 'casterless'
  if ((m = RX.dsYour.exec(s))) return { t, att: 'you', def: nameKey(m[1]), amt: +m[2], hit: true, kind: 'ds' }
  if ((m = RX.dsOnYou.exec(s))) return { t, att: nameKey(m[1]), def: 'you', amt: +m[2], hit: true, kind: 'ds' }
  if ((m = RX.dsBy.exec(s))) return { t, att: nameKey(m[2]), def: nameKey(m[1]), amt: +m[3], hit: true, kind: 'ds' }
  return null
}

/** Read every damage, miss, resist and death line of `lines` at or after `fromMs`. */
export function parseLines(lines: readonly string[], fromMs: number): Parsed {
  const out: Parsed = { facts: [], resists: [], deaths: [], casterless: 0, unread: new Map() }
  for (const line of lines) {
    const t = lineTs(line)
    if (t === null || t < fromMs) continue
    const s = body(line)
    const swing = readSwing(s, t)
    if (swing) {
      out.facts.push(swing)
      continue
    }
    const tick = readTick(s, t)
    if (tick === 'casterless') out.casterless++
    else if (tick) out.facts.push(tick)
    else readOther(s, t, out)
  }
  return out
}

/** Resists, deaths, and the audit of damage-shaped lines nothing read. */
function readOther(s: string, t: number, out: Parsed): void {
  let m = RX.resistYour.exec(s)
  if (m) {
    out.resists.push({ t, att: 'you', def: nameKey(m[1]) })
    return
  }
  if ((m = RX.slainBy.exec(s))) {
    out.deaths.push({ t, who: nameKey(m[1]) })
    return
  }
  if ((m = RX.slainYou.exec(s))) {
    out.deaths.push({ t, who: nameKey(m[1]) })
    return
  }
  if (/points? of (?:[a-z-]+ )?damage|tries to|try to/.test(s)) {
    const shape = s.replace(/\d+/g, 'N')
    out.unread.set(shape, (out.unread.get(shape) ?? 0) + 1)
  }
}

// ---------------------------------------------------------------------------------------------------
// EQLogParser's fight rows and clocks.
// ---------------------------------------------------------------------------------------------------

/** EQLogParser `FightProjection.EngagementGapS`. */
export const ENGAGEMENT_GAP_MS = 30_000
/** EQLogParser `TimeRange.Offset`: spans this many seconds apart or less merge. */
export const RANGE_OFFSET_S = 6

/** One EQLogParser fight row: one NPC name's engagement, and the facts aimed at it. */
export interface Row {
  id: number
  npc: string
  first: number
  last: number
  facts: Fact[]
}

/**
 * The fight rows over outgoing facts (`isPlayer(att)` and not `isPlayer(def)`), in time order. A row
 * closes on a gap over 30 s, or once a strictly later fact follows the NPC's slain line.
 */
export function buildRows(parsed: Parsed, isPlayer: (k: string) => boolean): Row[] {
  const rows: Row[] = []
  const open = new Map<string, Row & { deadAt?: number }>()
  const deaths = [...parsed.deaths].sort((a, b) => a.t - b.t)
  let d = 0
  for (const f of parsed.facts) {
    if (!isPlayer(f.att) || isPlayer(f.def)) continue
    for (; d < deaths.length && deaths[d].t <= f.t; d++) {
      const r = open.get(deaths[d].who)
      if (r) r.deadAt = deaths[d].t
    }
    let row = open.get(f.def)
    const dead = row?.deadAt !== undefined && f.t > row.deadAt
    if (!row || dead || f.t - row.last > ENGAGEMENT_GAP_MS) {
      row = { id: rows.length, npc: f.def, first: f.t, last: f.t, facts: [] }
      rows.push(row)
      open.set(f.def, row)
    }
    row.last = Math.max(row.last, f.t)
    row.facts.push(f)
  }
  return rows
}

/** A span in seconds, inclusive of both ends' seconds the way `TimeSegment` reads them. */
export interface Span {
  begin: number
  end: number
}

/** `TimeRange` over spans: what it totals, how many runs it kept, and the silences it dropped. */
export interface RangeSum {
  /** EQLogParser's seconds: each run counts end - begin + 1 */
  sec: number
  runs: number
  /** seconds of silence between runs (each over 6 s), which the total leaves out */
  droppedGapSec: number
  /** last end minus first begin over all spans: the plain span with no +1 and no gap dropped */
  plainSec: number
}

export function timeRange(spans: readonly Span[]): RangeSum {
  if (spans.length === 0) return { sec: 0, runs: 0, droppedGapSec: 0, plainSec: 0 }
  const sorted = [...spans].sort((a, b) => a.begin - b.begin)
  const runs: Span[] = []
  for (const s of sorted) {
    const cur = runs[runs.length - 1]
    if (cur && s.begin <= cur.end + RANGE_OFFSET_S) cur.end = Math.max(cur.end, s.end)
    else runs.push({ ...s })
  }
  let sec = 0
  let gaps = 0
  runs.forEach((r, i) => {
    sec += r.end - r.begin + 1
    if (i > 0) gaps += r.begin - runs[i - 1].end
  })
  return { sec, runs: runs.length, droppedGapSec: gaps, plainSec: runs[runs.length - 1].end - runs[0].begin }
}

/** One attacker's part of a selection: its damage and its per-row spans. */
export interface RefAttacker {
  total: number
  hits: number
  spans: Span[]
}

/** EQLogParser's figures for a selection of facts grouped by row. */
export interface RefSelection {
  raid: RangeSum
  total: number
  byAttacker: Map<string, RefAttacker>
}

/** The selection's raid clock and every attacker's damage and spans, from facts tagged with their row. */
export function selection(facts: readonly { f: Fact; row: number }[]): RefSelection {
  const rowSpan = new Map<number, Span>()
  const attRow = new Map<string, Map<number, Span>>()
  const byAttacker = new Map<string, RefAttacker>()
  let total = 0
  for (const { f, row } of facts) {
    const sec = f.t / 1000
    widen(rowSpan, row, sec)
    let per = attRow.get(f.att)
    if (!per) attRow.set(f.att, (per = new Map<number, Span>()))
    widen(per, row, sec)
    let a = byAttacker.get(f.att)
    if (!a) byAttacker.set(f.att, (a = { total: 0, hits: 0, spans: [] }))
    if (f.hit) {
      a.total += f.amt
      a.hits++
      total += f.amt
    }
  }
  for (const [att, a] of byAttacker) a.spans = [...(attRow.get(att)?.values() ?? [])]
  return { raid: timeRange([...rowSpan.values()]), total, byAttacker }
}

function widen(map: Map<number, Span>, key: number, sec: number): void {
  const s = map.get(key)
  if (!s) map.set(key, { begin: sec, end: sec })
  else {
    s.begin = Math.min(s.begin, sec)
    s.end = Math.max(s.end, sec)
  }
}
