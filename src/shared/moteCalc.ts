// moteCalc.ts — THE MOTE AND FRAGMENT CALCULATOR'S SUMS (Malkil, relayed by the owner, 2026-12-16;
// docs/community/requirements/mote-calculator.md). Pure: what each step from +N to +N+1 takes in one grade of mote
// or fragment, what of it the player holds, and what condensing makes. The words are moteCalcText.ts, the remembered
// choices moteCalcState.ts.
//
// THE COST OF A STEP is the tier curve the item window prints, 2^N points from +N to +N+1 (`itemStats.expToNextTier`),
// the same for an item, a spell and a discipline (wiki Item Upgrade System, Spell Upgrade System), less what its bar
// already holds. So +a to +b is 2^b - 2^a, less that.
//
// WHAT A MOTE GIVES is read from the item data, never typed here: each mote's and fragment's own window says
// `Item Upgrade: 5`, `Item Max Tier: 5`, `Spell Upgrade: 16` (`motePointsOf`). An item takes a grade only up to its
// max tier: a Major (5) does the +4 to +5 step and no later one. A spell or a discipline takes any grade at any rank
// (wiki Mote Guide).
//
// EXTRA POINTS CARRY OVER (owner, in game, 2026-12-16: "yes if you are at 15/16 on a +4 and you put 1 major in at +5,
// it goes to 4/32 as a +5"). Four Majors are 20 points on a 16 point step, so the next one starts at 4.
//
// THE VOID MOTES (both windows: `Upgrade: +1 Tier`, `Max Upgrade: 512`, `Max Tier: 10` and `11`). One gives the whole
// step it is used on, 2^N points, and at most 512. What is banked STAYS (measured: Bloodstar Pendant +7 took one on
// 2026-11-25 and its window read +8 at 43/256). So 512 is all of +9 to +10 and HALF of the +10 bar's 1,024.
//
// +10 TO +11 is no ordinary mote's step: the bar is first filled to 512, by one void mote or spare copies, and a Void
// Fragment of the Beyond then crosses (`PLUS11_HOW_TO`; the owner's log, 2026-12-12: Engineer's Ring and Wu's Fist each
// took one use that left them +10 and a second that made +11). A Void-Touched Potential never crosses (its max tier is
// 10). Assumed, nothing has shown it: a Fragment fills the half as a Potential does, and a spell works as an item does.

import { expToNextTier, ITEM_MERGE_MAX_TIER } from './itemStats'

/** `m` motes, `f` fragments. */
export type MoteFamily = 'm' | 'f'
/** What is being upgraded. A discipline is summed as a spell is. */
export type MoteTarget = 'item' | 'spell' | 'disc'

/** The ten grades, low to high: a grade's index + 1 is its Item Max Tier (tests/moteCalc.test.mts holds the item data to
 *  it). `Plain` is the one with no grade word, `Mote of Potential`. */
export const MOTE_GRADES = ['Infinitesimal', 'Minor', 'Lesser', 'Plain', 'Major', 'Greater', 'Superior', 'Grand', 'Ascendant', 'Infinite'] as const
export const GRADE_COUNT = MOTE_GRADES.length
/** The last grade the Constructed Potential makes: it takes up to Grand (wiki Mote Guide, "Needs Confirmed"). */
export const CONDENSE_TOP = 8
/** The level no mote reaches: the Void Fragment of the Beyond's. */
export const BEYOND_LEVEL = ITEM_MERGE_MAX_TIER + 1
/** The +10 bar an item needs before the Beyond fragment works: 512 of 1,024. */
export const BEYOND_HALF = 2 ** (ITEM_MERGE_MAX_TIER - 1)
/** Below this level a void mote is wasted (owner, 2026-11-19: "almost never below +7"). */
export const VOID_WORTH_FROM = 7

/** The item a family and grade is: `Mote of Major Potential`, `Fragment of Potential`. */
export function moteItemName(fam: MoteFamily, grade: number): string {
  const g = MOTE_GRADES[grade]
  return `${fam === 'm' ? 'Mote' : 'Fragment'} of ${g === 'Plain' ? '' : `${g} `}Potential`
}

/** What one mote or fragment gives, off its own window. */
export interface MotePoints {
  item: number
  spell: number
  /** the highest tier it raises an item to */
  max: number
}

/** Every grade's points, low to high, for both families. */
export type MoteTable = Readonly<Record<MoteFamily, readonly MotePoints[]>>

/** The three numbers off an item's flag lines; null when one is missing. */
export function motePointsOf(flags: readonly string[] | undefined): MotePoints | null {
  const read = (label: string): number => {
    const line = flags?.find((f) => f.startsWith(`${label}:`))
    const n = Number(line?.slice(label.length + 1).trim())
    return Number.isInteger(n) && n > 0 ? n : 0
  }
  const p = { item: read('Item Upgrade'), spell: read('Spell Upgrade'), max: read('Item Max Tier') }
  return p.item > 0 && p.spell > 0 && p.max > 0 ? p : null
}

/** The whole table from an item lookup; null when any of the twenty has no numbers (a half table would sum wrong). */
export function moteTable(flagsOf: (item: string) => readonly string[] | undefined): MoteTable | null {
  const all = (fam: MoteFamily): MotePoints[] => MOTE_GRADES.flatMap((_g, i) => motePointsOf(flagsOf(moteItemName(fam, i))) ?? [])
  const out = { m: all('m'), f: all('f') }
  return out.m.length === GRADE_COUNT && out.f.length === GRADE_COUNT ? out : null
}

/** What is asked: from `cur` (with `x` points banked) to `want`. */
export interface MoteQuery {
  item: boolean
  cur: number
  x: number
  want: number
  fam: MoteFamily
  /** Void-Touched Potentials to spend: half the +10 bar takes the first, then the last steps */
  voids?: number
  /** Void Fragments of the Beyond to spend: the +10 to +11 step takes the first, the rest are spent as Potentials are */
  beyonds?: number
  /** points in spare copies of the item (a +N copy is 2^N) */
  copyPoints?: number
  /** the player's own grade for a step, by the step's level */
  picks?: Readonly<Record<number, number>>
}

export interface MoteStep {
  kind: 'mote'
  /** the level the step starts from */
  from: number
  /** the step's points, less what the bar holds */
  need: number
  /** of those, what spare copies cover */
  covered: number
  grade: number
  /** points each */
  each: number
  /** how many the step takes, the points left over from the step before counted */
  count: number
  /** points the step before leaves for this one */
  carried: number
}
/** Which void mote: the Void-Touched Potential, or the Void Fragment of the Beyond. */
export type VoidMote = 'touched' | 'beyond'
export interface PlainStep {
  /** `beyond` is the crossing from a half full +10 bar to +11 */
  kind: 'copies' | 'beyond'
  from: number
  need: number
  /** the first half of the +10 bar */
  half?: true
}
/** One void mote for the whole step, or for the first half of the +10 bar. */
export interface VoidStep {
  kind: 'void'
  from: number
  need: number
  by: VoidMote
  half?: true
}
export type CalcStep = MoteStep | PlainStep | VoidStep
/** A step's own key in a list: +10 has two, the half bar and the crossing. */
export const stepKey = (r: CalcStep): string => `${String(r.from)}${'half' in r && r.half === true ? '-half' : ''}`

const pointsOf = (t: MoteTable, q: Pick<MoteQuery, 'item' | 'fam'>, g: number): number => (q.item ? t[q.fam][g].item : t[q.fam][g].spell)

/** Whether a grade works on the step from `from`: an item has the grade's max tier, a spell takes any. */
export const gradeWorks = (t: MoteTable, q: Pick<MoteQuery, 'item' | 'fam'>, grade: number, from: number): boolean => !q.item || t[q.fam][grade].max > from

/**
 * The grade a step is shown with. An item: the lowest that still works there, the small ones first. A spell or a
 * discipline, where every grade works: the biggest that wastes nothing, the smaller on a tie, and never Infinite, which
 * two players' logs never show dropping.
 */
export function bestGrade(t: MoteTable, q: Pick<MoteQuery, 'item' | 'fam'>, from: number): number {
  if (q.item) return Math.max(0, t[q.fam].findIndex((p) => p.max > from))
  let best = 0
  for (let g = 1; g <= CONDENSE_TOP; g++) {
    const p = pointsOf(t, q, g)
    if (p <= 2 ** from && p > pointsOf(t, q, best)) best = g
  }
  return best
}

/** Spare copies go on the last mote steps, where motes are scarce: the points each step takes from them. */
function coverSteps(q: MoteQuery, end: number, needOf: (s: number) => number): Map<number, number> {
  const out = new Map<number, number>()
  let left = q.copyPoints ?? 0
  for (let s = end - 1; s >= q.cur; s--) {
    const take = Math.min(left, needOf(s))
    out.set(s, take)
    left -= take
  }
  return out
}

/** How many steps a void mote can go on: the whole steps to +10, half the +10 bar, and the crossing (a Fragment's). */
export function voidPlaces(q: Pick<MoteQuery, 'cur' | 'x' | 'want'>): { steps: number; half: number; cross: number } {
  const cross = q.want >= BEYOND_LEVEL ? 1 : 0
  const half = cross === 1 && (q.cur < ITEM_MERGE_MAX_TIER || q.x < BEYOND_HALF) ? 1 : 0
  return { steps: Math.max(0, Math.min(ITEM_MERGE_MAX_TIER, q.want) - q.cur), half, cross }
}

/** The void motes to spend in the order the steps take them, the top one first, the Fragment that crosses left out. */
function voidQueue(q: MoteQuery, cross: number): VoidMote[] {
  const beyond = Math.max(0, (q.beyonds ?? 0) - cross)
  return [...Array.from({ length: q.voids ?? 0 }, (): VoidMote => 'touched'), ...Array.from({ length: beyond }, (): VoidMote => 'beyond')]
}

/** The +10 bar's first half, when the points so far leave it short: spare copies when they do all of it and no void mote
 *  is set aside for it, else one void mote. `by`: the void mote set aside. */
function halfStep(have: number, by: VoidMote | undefined, copyPoints: number): CalcStep[] {
  const need = BEYOND_HALF - have
  if (need <= 0) return []
  if (by === undefined && copyPoints >= need) return [{ kind: 'copies', from: ITEM_MERGE_MAX_TIER, need, half: true }]
  return [{ kind: 'void', from: ITEM_MERGE_MAX_TIER, need, by: by ?? 'touched', half: true }]
}

/** The climb laid out: which steps motes do, which void mote takes which of the rest, and what spare copies cover. */
interface Climb {
  q: MoteQuery
  /** the first step a void mote takes; `top` for none */
  end: number
  top: number
  /** the void motes on the steps from `end`, the top one first */
  queue: VoidMote[]
  cross: boolean
  /** the void mote set aside for half the +10 bar, and the copy points set aside when none is */
  forHalf: VoidMote | undefined
  halfCopies: number
  needOf: (s: number) => number
  covered: Map<number, number>
}

function layClimb(q: MoteQuery): Climb {
  const places = voidPlaces(q)
  const copies = q.copyPoints ?? 0
  const queue = voidQueue(q, places.cross)
  const forHalf = places.half === 1 ? queue.shift() : undefined
  const halfNeed = q.cur === ITEM_MERGE_MAX_TIER ? BEYOND_HALF - q.x : BEYOND_HALF
  const halfCopies = forHalf === undefined && places.half === 1 && copies >= halfNeed ? halfNeed : 0
  const top = Math.min(ITEM_MERGE_MAX_TIER, q.want)
  const end = Math.max(q.cur, top - queue.length)
  const needOf = (s: number): number => (expToNextTier(s) ?? 0) - (s === q.cur ? q.x : 0)
  const covered = coverSteps({ ...q, copyPoints: copies - halfCopies }, end, needOf)
  return { q, end, top, queue, cross: places.cross === 1, forHalf, halfCopies, needOf, covered }
}

/** The steps motes and spare copies do, and the points left over after the last. */
function moteRows(t: MoteTable, { q, end, needOf, covered }: Climb): { rows: CalcStep[]; carry: number } {
  const rows: CalcStep[] = []
  let carry = 0
  for (let s = q.cur; s < end; s++) {
    const need = needOf(s)
    const cov = covered.get(s) ?? 0
    if (need - cov <= 0) {
      rows.push({ kind: 'copies', from: s, need })
      continue
    }
    const pick = q.picks?.[s]
    const grade = pick !== undefined && pick < GRADE_COUNT && gradeWorks(t, q, pick, s) ? pick : bestGrade(t, q, s)
    const each = pointsOf(t, q, grade)
    const count = Math.ceil(Math.max(0, need - cov - carry) / each)
    rows.push({ kind: 'mote', from: s, need, covered: cov, grade, each, count, carried: carry })
    carry += count * each - (need - cov)
  }
  return { rows, carry }
}

/** One row per step, +cur to +want; the way to +11 is two, half the +10 bar and the crossing. */
export function moteSteps(t: MoteTable, q: MoteQuery): CalcStep[] {
  const c = layClimb(q)
  const { rows, carry } = moteRows(t, c)
  for (let s = c.end; s < c.top; s++) rows.push({ kind: 'void', from: s, need: c.needOf(s), by: c.queue[c.top - 1 - s] })
  if (!c.cross) return rows
  // What the +10 bar starts with: its own points, else what was left over, the points a void mote jumped past included.
  const jumped = c.end === q.cur && c.end < c.top ? q.x : 0
  const have = q.cur === ITEM_MERGE_MAX_TIER ? q.x : carry + jumped
  return [...rows, ...halfStep(have, c.forHalf, c.halfCopies), { kind: 'beyond', from: ITEM_MERGE_MAX_TIER, need: 0 }]
}

/** What the steps the void motes take would cost in motes: the points, and how many of each grade. */
export function voidSavings(t: MoteTable, q: MoteQuery, rows: readonly CalcStep[]): { motes: number; points: number; takes: { grade: number; n: number }[] } {
  const on = new Set(rows.flatMap((r) => (r.kind === 'void' && r.half !== true ? [r.from] : [])))
  const plain = moteSteps(t, { ...q, voids: 0, beyonds: 0, copyPoints: 0 }).filter((r): r is MoteStep => r.kind === 'mote' && on.has(r.from))
  return { motes: on.size, points: plain.reduce((a, r) => a + r.need, 0), takes: byGrade(plain, (r) => r.count) }
}

/** How many of `grade` the step takes on its own, for the grade picker. */
export function countWith(t: MoteTable, q: MoteQuery, step: MoteStep, grade: number): number {
  return Math.ceil(Math.max(0, step.need - step.covered - step.carried) / pointsOf(t, q, grade))
}

/** One condensing done first: `n` of `grade` into `made` of the next. */
export interface Condensed {
  grade: number
  n: number
  made: number
}

/** What the player's own motes do for one step. */
export interface StepHeld {
  /** held of the step's grade when the step is reached */
  have: number
  /** what is spent on it, by grade, the step's own grade first */
  use: { grade: number; n: number }[]
  condense: Condensed[]
  /** how many of the step's grade are still missing */
  short: number
  /** how many of the step's grade it takes after the player's own motes on the steps before; `count` unless theirs leave
   *  more or less over than the table's */
  count: number
}

/** The player's motes while the steps spend them. */
interface Purse {
  inv: number[]
  each: (g: number) => number
  left: number
  out: StepHeld
}

function spend(p: Purse, grade: number, n: number): void {
  if (n <= 0) return
  p.inv[grade] -= n
  p.left -= n * p.each(grade)
  const seen = p.out.use.find((u) => u.grade === grade)
  if (seen) seen.n += n
  else p.out.use.push({ grade, n })
}

/** Condense lower grades up into `want` of `grade`, as far as they go; how many were made. */
function condenseInto(p: Purse, grade: number, want: number): number {
  if (grade < 1 || want <= 0) return 0
  const low = grade - 1
  const reach = (g: number): number => (g < 0 ? 0 : p.inv[g] + Math.floor(reach(g - 1) / 2))
  const made = Math.min(want, Math.floor(reach(low) / 2))
  if (made === 0) return 0
  condenseInto(p, low, 2 * made - p.inv[low])
  p.inv[low] -= 2 * made
  p.inv[grade] += made
  p.out.condense.push({ grade: low, n: 2 * made, made })
  return made
}

/** Other grades of the player's that finish the step: one that does it alone, the small ones first, else several. */
function substitute(p: Purse, order: readonly number[], spare: (g: number) => number): void {
  const alone = order.find((g) => spare(g) * p.each(g) >= p.left)
  if (alone !== undefined) {
    spend(p, alone, Math.ceil(p.left / p.each(alone)))
    return
  }
  if (order.reduce((a, g) => a + spare(g) * p.each(g), 0) < p.left) return
  const up = [...order].sort((a, b) => a - b)
  for (const g of [...up].reverse()) if (p.left > 0) spend(p, g, Math.min(spare(g), Math.floor(p.left / p.each(g))))
  for (const g of up) if (p.left > 0) spend(p, g, Math.min(spare(g), Math.ceil(p.left / p.each(g))))
}

/**
 * What the player spends at each step, from what they hold of the family: the step's own grade, then (an item, and only
 * when asked) smaller ones condensed into it, then other grades that work, leaving alone what a later step is shown
 * with. Points left over carry to the next step as the game carries them; a short step is taken as bought in its own
 * grade, so the steps after it start where that leaves them.
 */
export function planHeld(t: MoteTable, q: MoteQuery, rows: readonly CalcStep[], own: { counts: readonly number[]; condense: boolean }): StepHeld[] {
  const inv = own.counts.slice(0, GRADE_COUNT)
  const each = (g: number): number => pointsOf(t, q, g)
  let bank = 0
  return rows.map((r, i) => {
    const out: StepHeld = { have: 0, use: [], condense: [], short: 0, count: 0 }
    if (r.kind !== 'mote') return out
    const later = (g: number): number => rows.slice(i + 1).reduce((a, y) => a + (y.kind === 'mote' && y.grade === g ? y.count : 0), 0)
    const spare = (g: number): number => Math.max(0, inv[g] - later(g))
    const toGo = (): number => Math.ceil(Math.max(0, p.left) / r.each)
    const p: Purse = { inv, each, left: r.need - r.covered - bank, out }
    out.have = inv[r.grade]
    out.count = toGo()
    spend(p, r.grade, Math.min(inv[r.grade], toGo()))
    if (q.item && own.condense && p.left > 0 && r.grade <= CONDENSE_TOP) spend(p, r.grade, condenseInto(p, r.grade, toGo()))
    if (p.left > 0) {
      const order = [
        ...Array.from({ length: r.grade }, (_, k) => r.grade - 1 - k),
        ...Array.from({ length: GRADE_COUNT - r.grade - 1 }, (_, k) => r.grade + 1 + k)
      ].filter((g) => gradeWorks(t, q, g, r.from))
      substitute(p, order, spare)
    }
    out.short = toGo()
    bank = out.short * r.each - p.left
    return out
  })
}

/** Everything up to `grade` condensed two into one: what it makes, and the one or none left of each grade below. */
export function condenseAll(held: readonly number[], grade: number): { made: number; left: number[] } {
  const left: number[] = []
  let up = 0
  for (let g = 0; g < grade; g++) {
    const n = (held[g] ?? 0) + up
    left.push(n % 2)
    up = Math.floor(n / 2)
  }
  return { made: (held[grade] ?? 0) + up, left }
}

/** The points a pile gives, before and after condensing it all up to `grade`. */
export function condensePoints(t: MoteTable, q: Pick<MoteQuery, 'item' | 'fam'>, held: readonly number[], grade: number): { before: number; after: number } {
  const r = condenseAll(held, grade)
  const sum = (ns: readonly number[]): number => ns.reduce((a, n, g) => a + n * pointsOf(t, q, g), 0)
  return { before: sum(held.slice(0, grade + 1)), after: sum(r.left) + r.made * pointsOf(t, q, grade) }
}

/** The steps together: the points motes are asked for, how many of each grade, what is missing, and the void motes of
 *  each kind. */
export interface StepTotals {
  points: number
  takes: { grade: number; n: number }[]
  short: { grade: number; n: number }[]
  voids: number
  beyonds: number
}

/** `plan` null: no count is known, so nothing is short. */
export function stepTotals(rows: readonly CalcStep[], plan: readonly StepHeld[] | null): StepTotals {
  return {
    points: rows.reduce((a, r) => a + (r.kind === 'mote' ? r.need - r.covered : 0), 0),
    takes: byGrade(rows, (r) => r.count),
    short: plan === null ? [] : byGrade(rows, (_r, i) => plan[i].short),
    voids: rows.filter((r) => r.kind === 'void' && r.by === 'touched').length,
    beyonds: rows.filter((r) => r.kind === 'beyond' || (r.kind === 'void' && r.by === 'beyond')).length
  }
}

/** Per grade, a total over the mote steps (what they take, or what is missing), the grades with none left out. */
export function byGrade(rows: readonly CalcStep[], n: (step: MoteStep, i: number) => number): { grade: number; n: number }[] {
  const sums = new Map<number, number>()
  rows.forEach((r, i) => {
    if (r.kind === 'mote') sums.set(r.grade, (sums.get(r.grade) ?? 0) + n(r, i))
  })
  return [...sums].filter(([, k]) => k > 0).sort(([a], [b]) => a - b).map(([grade, k]) => ({ grade, n: k }))
}
