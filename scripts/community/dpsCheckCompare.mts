// dpsCheckCompare.mts — dps-check.mts's comparison: the meter's Fight DPS against the reference's
// SDPS, its Active DPS against the reference's DPS, per fight and per row, with every difference split
// into the known definition differences so each one over 3% has a cause and a size.
//
// The split (each a factor on reference rate / our rate; their product is the whole time part):
//   T  totals:  the reference's damage over ours for the same rows (a counting or grouping difference).
//   E  edges:   our clock over the plain first-to-last span of the reference's facts. The Fight clock
//               is the fight's first to last attack aimed at its mobs, by anyone: hits, misses and
//               resists (since 2026-12-13; before, first to last damage line of anyone, hits on you
//               included). The reference's facts are hits and misses, not resists. The Active clock
//               is first to last swing, miss or resist of the row, at least 1 s.
//   B  gaps:    EQLogParser leaves out silences over 6 s between runs (review letter B).
//   C  +1 s:    EQLogParser counts each run as end - begin + 1 (review letter C).
//   A  sum:     Active "You + pet" adds two rates on two clocks (review letter A); Fight never does.
// "Fight grouping" is reported apart: the reference's whole EQLogParser rows (30 s gap, slain line)
// against the same rows clipped to our fight's window.

import { selection, timeRange, type Fact, type RangeSum, type RefSelection, type Row } from './dpsCheckRef.mjs'
import { fightSecOf, logKeyOf, ownerKeyOf, panelOf, rowsOf, type OurFight } from './dpsCheckOurs.mjs'
import type { SourceView } from '../../src/shared/combat'

/** One compared figure: ours, the reference's, and the factors that explain the gap. */
export interface Cmp {
  fight: string
  fightName: string
  who: string
  what: 'fight-headline' | 'fight-row' | 'active-row' | 'fight-you+pet' | 'active-you+pet'
  ours: number
  ref: number
  /** ref / ours - 1 */
  diff: number
  factors: Record<string, number>
  /** what is left once the DEFINITION factors (B, C, A) are taken out: ref / (ours x their product) - 1.
   *  Totals (T) and clock edges (E) stay in it. */
  residual: number
  /** the factor algebra's own check: ref / (ours x every factor) - 1, which is 0 unless a factor is wrong */
  unexplained: number
  cause: string
}

/** The factors that are definition differences between the two meters (the review's letters). */
const DEFINITIONS = new Set(['B', 'C', 'A', 'Pd'])

/** The reference's view of one fight: the same-window selection and the whole-row (grouping) one. */
export interface RefFight {
  window: RefSelection
  grouped: RefSelection
  /** each attacker's damage in the fight's first second (the second of `startTs`) */
  opening: Map<string, number>
}

/** Facts tagged with their EQLogParser row, in time order, and each row's fight by majority. */
export interface Tagged {
  facts: { f: Fact; row: number }[]
  rowFight: Map<number, string>
}

/** Tag every outgoing fact with its row, and give each row to the fight holding most of its facts. */
export function tagRows(rows: readonly Row[], fights: readonly OurFight[]): Tagged {
  const facts = rows.flatMap((r) => r.facts.map((f) => ({ f, row: r.id }))).sort((a, b) => a.f.t - b.f.t)
  const rowFight = new Map<number, string>()
  for (const r of rows) {
    const votes = new Map<string, number>()
    for (const f of r.facts) {
      const fight = fightAt(fights, f.t)
      if (fight) votes.set(fight.id, (votes.get(fight.id) ?? 0) + 1)
    }
    const best = [...votes].sort((a, b) => b[1] - a[1])[0]
    if (best) rowFight.set(r.id, best[0])
  }
  return { facts, rowFight }
}

/** The fight whose window holds `t` (fights are sorted and do not overlap). */
function fightAt(fights: readonly OurFight[], t: number): OurFight | null {
  let lo = 0
  let hi = fights.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const f = fights[mid]
    if (t < f.startTs) hi = mid - 1
    else if (t > f.endTs) lo = mid + 1
    else return f
  }
  return null
}

/** The reference's two selections for one fight. */
export function refFight(f: OurFight, tagged: Tagged): RefFight {
  const inWindow = tagged.facts.filter((x) => x.f.t >= f.startTs && x.f.t <= f.endTs)
  const grouped = tagged.facts.filter((x) => tagged.rowFight.get(x.row) === f.id)
  const opening = new Map<string, number>()
  for (const { f: x } of inWindow) if (x.hit && x.t === f.startTs) opening.set(x.att, (opening.get(x.att) ?? 0) + x.amt)
  return { window: selection(inWindow), grouped: selection(grouped), opening }
}

const pct = (a: number, b: number): number => (b > 0 ? a / b - 1 : 0)

/** The time factors of a reference clock against ours (see the file header). */
function timeFactors(oursSec: number, r: RangeSum): Record<string, number> {
  const plain = Math.max(1, r.plainSec)
  const noGap = Math.max(1, r.plainSec - r.droppedGapSec)
  return { E: pct(oursSec, plain), B: pct(plain, noGap), C: pct(noGap, Math.max(1, r.sec)) }
}

/** The figure, its factors, the residual and the cause; `tCause` says why totals differ, when they do. */
function compare(base: Omit<Cmp, 'diff' | 'residual' | 'unexplained' | 'cause'>, tCause = ''): Cmp {
  const diff = pct(base.ref, base.ours)
  const of = (keep: (k: string) => boolean): number =>
    Object.entries(base.factors).reduce((n, [k, x]) => (keep(k) ? n * (1 + x) : n), 1)
  const left = (p: number): number => (base.ours > 0 ? base.ref / (base.ours * p) - 1 : 0)
  const residual = left(of((k) => DEFINITIONS.has(k)))
  const unexplained = left(of(() => true))
  return { ...base, diff, residual, unexplained, cause: causeOf(diff, base.factors, unexplained, tCause) }
}

const NAMES: Record<string, string> = {
  T: 'totals differ (other)',
  E: 'clock edges: swings outside the damage span',
  B: 'gaps over 6 s (B)',
  C: '+1 s per run (C)',
  A: 'rates added on two clocks (A)',
  Pd: "its parts' +1 s and gaps (B, C)",
  P: 'its parts differ otherwise (see their rows)'
}

/** The biggest factor names the cause; a gap the factors do not account for is unexplained. */
function causeOf(diff: number, factors: Record<string, number>, unexplained: number, tCause: string): string {
  if (Math.abs(diff) <= 0.03) return 'within 3%'
  if (Math.abs(unexplained) > 0.01) return 'UNEXPLAINED'
  const [k] = Object.entries(factors).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]
  return k === 'T' && tCause ? tCause : (NAMES[k] ?? k)
}

/**
 * Why a row's totals differ, from the lines: the reference has more and the difference is the row's
 * damage in the fight's FIRST SECOND (lines before the line that opened the fight, by an attacker not
 * yet attributed: a mate's pet, a pet not yet known as yours); or ours has more (damage booked into
 * the fight outside its span). Within 1% of each other is no cause.
 */
function totalsCause(ours: number, ref: number, opening: number): string {
  const tol = Math.max(1, 0.01 * Math.max(ours, ref))
  if (Math.abs(ref - ours) <= tol) return ''
  if (ref > ours && Math.abs(ref - ours - opening) <= tol) return 'totals: opening-second lines not in the fight'
  if (ref > ours && ref - ours <= opening) return 'totals: opening-second lines not in the fight (part)'
  return ours > ref ? 'totals: ours counts damage outside the fight span' : 'totals: reference reads more (other)'
}

/** Every comparison of one fight: the headline, each row in Fight and Active, and You + pet. */
export function compareFight(f: OurFight, ref: RefFight): Cmp[] {
  const out: Cmp[] = []
  const sec = fightSecOf(f.seg)
  const w = ref.window
  const head = { fight: f.id, fightName: f.name }
  const refHead = w.raid.sec > 0 ? w.total / w.raid.sec : 0
  const factors = { T: pct(w.total, f.seg.outTotal), ...timeFactors(sec, w.raid) }
  const opening = [...ref.opening.values()].reduce((n, x) => n + x, 0)
  const why = totalsCause(f.seg.outTotal, w.total, opening)
  out.push(compare({ ...head, who: '(fight)', what: 'fight-headline', ours: f.seg.outDps, ref: refHead, factors }, why))
  const fightRows = rowsOf(panelOf(f.seg, 'fight', 'separate'))
  for (const [key, es] of byLogName(f.seg.entities)) {
    const a = w.byAttacker.get(key)
    if (!a) continue
    // One log name on two engine rows (a pet summoned again under its old name, an owner-unknown
    // pet beside its guessed owner): EQLogParser keys by name, so the rows are compared summed.
    const who = es.map((e) => e.name).join(' + ')
    const total = es.reduce((n, e) => n + e.total, 0)
    const fightDps = es.reduce((n, e) => n + (fightRows.find((r) => r.id === e.id)?.dps ?? 0), 0)
    const T = pct(a.total, total)
    const why = totalsCause(total, a.total, ref.opening.get(key) ?? 0)
    const sdps = w.raid.sec > 0 ? a.total / w.raid.sec : 0
    out.push(compare({ ...head, who, what: 'fight-row', ours: fightDps, ref: sdps, factors: { T, ...timeFactors(sec, w.raid) } }, why))
    const own = timeRange(a.spans)
    const dps = own.sec > 0 ? a.total / own.sec : 0
    const ours = es.reduce((n, e) => n + e.dps, 0)
    const ownSec = es.length === 1 ? (es[0].ownSec ?? 0) : total / Math.max(1e-9, ours)
    out.push(compare({ ...head, who, what: 'active-row', ours, ref: dps, factors: { T, ...timeFactors(ownSec, own) } }, why))
  }
  out.push(...compareSelfPlusPet(f, ref))
  return out
}

/** The fight's rows by the name their lines carry in the log. */
function byLogName(entities: readonly SourceView[]): Map<string, SourceView[]> {
  const by = new Map<string, SourceView[]>()
  for (const e of entities) by.set(logKeyOf(e), [...(by.get(logKeyOf(e)) ?? []), e])
  return by
}

/** "You + pet": the nested bar in Fight and Active against EQLogParser's "+Pets" row. */
function compareSelfPlusPet(f: OurFight, ref: RefFight): Cmp[] {
  const mine = f.seg.entities.filter((e) => ownerKeyOf(e) === 'you' || e.kind === 'you')
  if (!mine.some((e) => e.kind === 'pet') || !mine.some((e) => e.kind === 'you')) return []
  const w = ref.window
  const parts = mine.map((e) => w.byAttacker.get(logKeyOf(e))).filter((a) => a !== undefined)
  const total = parts.reduce((n, a) => n + a.total, 0)
  const ourTotal = mine.reduce((n, e) => n + e.total, 0)
  const union = timeRange(parts.flatMap((a) => a.spans))
  const head = { fight: f.id, fightName: f.name, who: 'You + pet' }
  const fight = rowsOf(panelOf(f.seg, 'fight', 'nested')).find((r) => r.kind === 'you')
  const active = rowsOf(panelOf(f.seg, 'active', 'nested')).find((r) => r.kind === 'you')
  const T = pct(total, ourTotal)
  const opening = mine.reduce((n, e) => n + (ref.opening.get(logKeyOf(e)) ?? 0), 0)
  const sdps = w.raid.sec > 0 ? total / w.raid.sec : 0
  const factors = { T, ...timeFactors(fightSecOf(f.seg), w.raid) }
  const out = [compare({ ...head, what: 'fight-you+pet', ours: fight?.dps ?? 0, ref: sdps, factors }, totalsCause(ourTotal, total, opening))]
  // Active: ours is the parts' rates added (A). The reference's parts on their own clocks, added,
  // over the reference's one "+Pets" clock is A's size; the parts' own differences are in E, B, C.
  // Pd is the parts' own B and C (their EQLogParser clocks against their plain spans); P is the rest.
  const refParts = parts.reduce((n, a) => n + (a.spans.length ? a.total / timeRange(a.spans).sec : 0), 0)
  const plainParts = parts.reduce((n, a) => n + (a.spans.length ? a.total / Math.max(1, timeRange(a.spans).plainSec) : 0), 0)
  const dps = union.sec > 0 ? total / union.sec : 0
  const factors2 = { A: pct(dps, refParts), Pd: pct(refParts, plainParts), P: pct(plainParts, active?.dps ?? 0) }
  out.push(compare({ ...head, what: 'active-you+pet', ours: active?.dps ?? 0, ref: dps, factors: factors2 }))
  return out
}

/** How the reference's whole EQLogParser rows move a fight's headline against the same-window rows. */
export function groupingEffect(f: OurFight, ref: RefFight): { fight: string; name: string; window: number; grouped: number; diff: number } {
  const rate = (s: RefSelection): number => (s.raid.sec > 0 ? s.total / s.raid.sec : 0)
  const window = rate(ref.window)
  const grouped = rate(ref.grouped)
  return { fight: f.id, name: f.name, window, grouped, diff: pct(grouped, window) }
}

/** Counts within 1%, 3%, 10% and over, of |diff| (raw) or |residual| (after the definitions). */
export function bands(xs: readonly number[]): { n: number; le1: number; le3: number; le10: number; over10: number } {
  const a = xs.map(Math.abs)
  return {
    n: a.length,
    le1: a.filter((x) => x <= 0.01).length,
    le3: a.filter((x) => x <= 0.03).length,
    le10: a.filter((x) => x <= 0.1).length,
    over10: a.filter((x) => x > 0.1).length
  }
}
