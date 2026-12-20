// dpsCheckReport.mts — dps-check.mts's report: the tables the audit quotes, as Markdown.

import { writeFileSync } from 'node:fs'
import { bands, type Cmp } from './dpsCheckCompare.mjs'
import type { Parsed } from './dpsCheckRef.mjs'
import type { Breach, OurFight } from './dpsCheckOurs.mjs'
import type { LiveResult } from './dpsCheckLive.mjs'

export interface ReportCtx {
  args: { logs: string[]; from: number; foldFrom: number; to: number }
  lines: number
  fights: readonly OurFight[]
  parsed: Parsed
  inv: { checked: number; breaches: Breach[] }
  cmps: readonly Cmp[]
  grouping: readonly { fight: string; name: string; window: number; grouped: number; diff: number }[]
  live: LiveResult
  extra: readonly [string, number][]
  /** rows whose own clock runs past the fight's length: [fight, row, kind, own s, fight s] */
  pastSpan: readonly [string, string, string, number, number][]
}

const WHATS: readonly Cmp['what'][] = ['fight-headline', 'fight-row', 'fight-you+pet', 'active-row', 'active-you+pet']
const LABEL: Record<Cmp['what'], string> = {
  'fight-headline': 'Fight headline vs raid SDPS',
  'fight-row': 'Fight DPS per row vs SDPS',
  'fight-you+pet': 'Fight "You + pet" vs +Pets SDPS',
  'active-row': 'Active DPS per row vs DPS',
  'active-you+pet': 'Active "You + pet" vs +Pets DPS'
}

const p = (x: number): string => `${(x * 100).toFixed(1)}%`
const n0 = (x: number): string => (Number.isFinite(x) ? x.toFixed(0) : '-')
const day = (t: number): string => (Number.isFinite(t) ? new Date(t).toLocaleString() : 'end of log')

/** The comparisons worth a ratio: at least one side is not zero. */
function live(c: readonly Cmp[]): Cmp[] {
  return c.filter((x) => x.ours > 0 || x.ref > 0)
}

function bandTable(rows: readonly Cmp[], pick: (c: Cmp) => number): string[] {
  const out = ['| Comparison | n | within 1% | within 3% | within 10% | over 10% |', '| --- | --- | --- | --- | --- | --- |']
  for (const w of WHATS) {
    const b = bands(rows.filter((c) => c.what === w).map(pick))
    out.push(`| ${LABEL[w]} | ${b.n} | ${b.le1} | ${b.le3} | ${b.le10} | ${b.over10} |`)
  }
  return out
}

function causeTable(rows: readonly Cmp[]): string[] {
  const out = ['| Comparison | Cause | Count |', '| --- | --- | --- |']
  for (const w of WHATS) {
    const by = new Map<string, number>()
    for (const c of rows.filter((x) => x.what === w && x.cause !== 'within 3%')) by.set(c.cause, (by.get(c.cause) ?? 0) + 1)
    for (const [k, v] of [...by].sort((a, b) => b[1] - a[1])) out.push(`| ${LABEL[w]} | ${k} | ${v} |`)
  }
  return out
}

/** Median and 90th percentile of each factor over one comparison's rows. */
function factorTable(rows: readonly Cmp[]): string[] {
  const out = ['| Comparison | Factor | median | p10 | p90 |', '| --- | --- | --- | --- | --- |']
  for (const w of WHATS) {
    const these = rows.filter((c) => c.what === w)
    const letters = [...new Set(these.flatMap((c) => Object.keys(c.factors)))]
    for (const k of letters) {
      const xs = these.map((c) => c.factors[k]).sort((a, b) => a - b)
      const q = (f: number): number => xs[Math.min(xs.length - 1, Math.floor(f * xs.length))]
      out.push(`| ${LABEL[w]} | ${k} | ${p(q(0.5))} | ${p(q(0.1))} | ${p(q(0.9))} |`)
    }
  }
  return out
}

function worstTable(rows: readonly Cmp[], what: Cmp['what']): string[] {
  const out = [
    `### ${LABEL[what]}: the ten furthest apart`,
    '',
    '| Fight | Name | Row | Ours | Reference | Diff | Factors | Left after B, C, A | Cause |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |'
  ]
  const worst = rows.filter((c) => c.what === what).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 10)
  for (const c of worst) {
    const f = Object.entries(c.factors).map(([k, v]) => `${k} ${p(v)}`).join(', ')
    out.push(`| ${c.fight} | ${c.fightName} | ${c.who} | ${n0(c.ours)} | ${n0(c.ref)} | ${p(c.diff)} | ${f} | ${p(c.residual)} | ${c.cause} |`)
  }
  return out
}

function groupingLines(ctx: ReportCtx): string[] {
  const g = ctx.grouping.filter((x) => x.window > 0)
  const b = bands(g.map((x) => x.diff))
  const out = [
    '## Fight grouping: EQLogParser\'s whole rows against the same rows clipped to our fight',
    '',
    `${b.n} fights: within 1% ${b.le1}, within 3% ${b.le3}, within 10% ${b.le10}, over 10% ${b.over10}.`,
    '',
    '| Fight | Name | Same window | Whole rows | Diff |',
    '| --- | --- | --- | --- | --- |'
  ]
  for (const x of [...g].sort((a, c) => Math.abs(c.diff) - Math.abs(a.diff)).slice(0, 10))
    out.push(`| ${x.fight} | ${x.name} | ${n0(x.window)} | ${n0(x.grouped)} | ${p(x.diff)} |`)
  return out
}

function breachLines(title: string, checked: string, list: readonly Breach[]): string[] {
  const by = new Map<string, number>()
  for (const b of list) by.set(b.check, (by.get(b.check) ?? 0) + 1)
  const out = [`## ${title}`, '', checked, '', list.length === 0 ? 'No breach.' : `${list.length} breaches:`]
  for (const [k, v] of by) out.push(`- ${k}: ${v}`)
  for (const b of list.slice(0, 20)) out.push(`  - ${b.fight} ${b.check}: ${b.detail}`)
  return out
}

/** Rows whose own clock (swings, misses, resists) runs past the fight's damage span: Fight DPS above Active DPS. */
function pastSpanLines(ctx: ReportCtx): string[] {
  const out = [
    '## Rows whose own clock is longer than the fight',
    '',
    `${ctx.pastSpan.length} rows (their Fight DPS is above their Active DPS).`,
    '',
    '| Fight | Row | Kind | Own clock s | Fight s |',
    '| --- | --- | --- | --- | --- |'
  ]
  for (const [f, r, k, own, sec] of ctx.pastSpan) out.push(`| ${f} | ${r} | ${k} | ${own} | ${sec} |`)
  return out
}

function liveLines(ctx: ReportCtx): string[] {
  const out = breachLines('Live (mid-fight) folds', `${ctx.live.picks.length} fights folded again cut mid-fight, ${ctx.live.readings.length} cuts.`, ctx.live.breaches)
  out.push('', '| Fight | Name | Why | Cuts |', '| --- | --- | --- | --- |')
  for (const x of ctx.live.picks) out.push(`| ${x.fight} | ${x.name} | ${x.why} | ${x.cuts} |`)
  out.push('', 'A pet that died mid-fight, cut by cut:', '', '| Fight | Pet | At | Fight clock s | Pet total | Pet Fight DPS | Pet Active DPS |', '| --- | --- | --- | --- | --- | --- | --- |')
  for (const r of ctx.live.readings.filter((x) => x.pet !== undefined))
    out.push(`| ${r.fight} | ${r.pet} | ${new Date(r.at).toLocaleTimeString()} | ${n0(r.fightSec)} | ${r.petTotal ?? '-'} | ${n0(r.petFight ?? NaN)} | ${n0(r.petActive ?? NaN)} |`)
  const re = ctx.live.relabelled
  out.push('', `Rows named differently live than closed (same name in the log, same figures): ${re.length}.`, ...re.map((x) => `- ${x}`))
  return out
}

function readingLines(ctx: ReportCtx): string[] {
  const unread = [...ctx.parsed.unread].sort((a, b) => b[1] - a[1]).slice(0, 10)
  return [
    `- Logs: ${ctx.args.logs.join(', ')}`,
    `- Fold from ${day(ctx.args.foldFrom)}; fights compared from ${day(ctx.args.from)} to ${day(ctx.args.to)}: ${ctx.fights.length}.`,
    `- Reference: ${ctx.lines} lines, ${ctx.parsed.facts.length} damage and miss lines read, ${ctx.parsed.deaths.length} slain lines, ${ctx.parsed.casterless} DoT ticks naming no caster (nobody's damage on either side).`,
    `- Damage-shaped lines the reference did not read (top shapes):`,
    ...unread.map(([s, k]) => `  - ${k} x \`${s}\``),
    `- Damage on the fights' NPCs by names on no meter row (top):`,
    ...ctx.extra.map(([s, k]) => `  - ${s}: ${k}`)
  ]
}

/** Write the report; true when something failed (an invariant, or a difference over 3% with no cause). */
export function writeReport(path: string, ctx: ReportCtx): boolean {
  const rows = live(ctx.cmps)
  const unexplained = rows.filter((c) => c.cause === 'UNEXPLAINED')
  const md = [
    '# DPS mode check',
    '',
    ...readingLines(ctx),
    '',
    '## Raw agreement, |reference / ours - 1|',
    '',
    ...bandTable(rows, (c) => c.diff),
    '',
    '## Left after taking out the definitions (B gaps over 6 s, C +1 s, A rates added, and B and C inside a combined row\'s parts): totals and clock edges',
    '',
    ...bandTable(rows, (c) => c.residual),
    '',
    '## Damage totals alone (T: the reference\'s damage for the same rows over ours; P for a combined Active row)',
    '',
    ...bandTable(rows, (c) => c.factors.T ?? c.factors.P ?? 0),
    '',
    '## Causes of the differences over 3%',
    '',
    ...causeTable(rows),
    '',
    '## Size of each factor',
    '',
    ...factorTable(rows),
    '',
    ...WHATS.flatMap((w) => [...worstTable(rows, w), '']),
    ...groupingLines(ctx),
    '',
    ...breachLines('Invariants on every fight', `${ctx.inv.checked} fights.`, ctx.inv.breaches),
    '',
    ...pastSpanLines(ctx),
    '',
    ...liveLines(ctx),
    ''
  ]
  writeFileSync(path, md.join('\n'))
  return ctx.inv.breaches.length > 0 || ctx.live.breaches.length > 0 || unexplained.length > 0
}
