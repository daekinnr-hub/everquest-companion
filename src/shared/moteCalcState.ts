// moteCalcState.ts — WHAT THE MOTE CALCULATOR REMEMBERS, and how the tab and the overlay share it (Malkil, relayed by
// the owner, 2026-12-16; requirements/mote-calculator.md). Pure; the stores are features/loot/motes/moteStore.ts.
//
// TWO KEYS in the storage both windows share (the Spell set overlay's arrangement, spellSetOverlay.ts):
//   MOTE_CALC_KEY   the player's choices. Either window writes it and both follow, so the Motes section and the overlay
//                   are one calculator.
//   MOTE_FEED_KEY   what only the main window can know: the character, their motes and fragments from the currency
//                   window's screen reads (the Currencies section's own counts; motes are never counted from the log,
//                   currencyLedger.ts), the void motes held (the inventory export), and each grade's points from the
//                   item data.
//
// TYPED COUNTS are a what-if over the read ones, kept beside them and never written into them: "Put back" drops them.
// They belong to the character they were typed for (EQ Legends allows one per server), so another's are not shown.

import { ITEM_MERGE_MAX_TIER } from './itemStats'
import { BEYOND_LEVEL, GRADE_COUNT, voidPlaces, type MoteFamily, type MotePoints, type MoteQuery, type MoteTable, type MoteTarget } from './moteCalc'

export const MOTE_CALC_KEY = 'eq.moteCalc.state'
export const MOTE_FEED_KEY = 'eq.moteCalc.feed'

/** The most void motes of a kind offered: a week's worth (`planner/voidMotes.ts VOID_MOTES_PER_WEEK`). */
export const MOTE_VOIDS_MAX = 3
export const MOTE_COUNT_MAX = 99_999

/** Spare copies of the item: `n` at +`tier`. */
export interface SpareCopies {
  tier: number
  n: number
}

/** Counts typed over the read ones, by grade, and whose. */
export interface TypedCounts {
  who: string | null
  m: Record<number, number>
  f: Record<number, number>
}

export interface MoteCalcState {
  kind: MoteTarget
  /** the item the numbers came from (the screen, an item page); empty when set by hand */
  name: string
  cur: number
  /** points banked toward the next level */
  x: number
  want: number
  fam: MoteFamily
  condense: boolean
  /** Void-Touched Potentials to spend */
  voids: number
  /** Void Fragments of the Beyond to spend */
  beyonds: number
  copies: SpareCopies[]
  /** the player's grade for a step, by the step's level */
  picks: Record<number, number>
  typed: TypedCounts
}

const NO_TYPED: TypedCounts = { who: null, m: {}, f: {} }

export const MOTE_CALC_DEFAULT: MoteCalcState = { kind: 'item', name: '', cur: 0, x: 0, want: 10, fam: 'm', condense: false, voids: 0, beyonds: 0, copies: [], picks: {}, typed: NO_TYPED }

const whole = (v: unknown, lo: number, hi: number, fallback = lo): number => {
  const n = typeof v === 'number' ? Math.floor(v) : NaN
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback
}

/** The most the bar can hold at `cur`. At +10 an item's counts to 1,024 and opens +11; a spell's is not known to. */
export function barMax(kind: MoteTarget, cur: number): number {
  if (cur <= 0 || (cur >= ITEM_MERGE_MAX_TIER && kind !== 'item')) return 0
  return 2 ** cur - 1
}

/** The state with every number inside what the others allow: want past now, the bar inside its level, voids inside the steps. */
export function settleMoteCalc(s: MoteCalcState): MoteCalcState {
  const cur = whole(s.cur, 0, ITEM_MERGE_MAX_TIER)
  const want = whole(s.want, cur + 1, BEYOND_LEVEL)
  const x = whole(s.x, 0, barMax(s.kind, cur))
  const voids = whole(s.voids, 0, voidRoom({ cur, x, want }))
  return { ...s, cur, want, x, voids, beyonds: whole(s.beyonds, 0, beyondRoom({ cur, x, want, voids })) }
}

interface Climb {
  cur: number
  x: number
  want: number
}

/** How many Void-Touched Potentials the steps have room for: one a step to +10, one for half the +10 bar. */
export function voidRoom(s: Climb): number {
  const p = voidPlaces(s)
  return Math.min(MOTE_VOIDS_MAX, p.steps + p.half)
}

/** And how many Void Fragments of the Beyond beside them: the same places, and the crossing to +11. */
export function beyondRoom(s: Climb & { voids: number }): number {
  const p = voidPlaces(s)
  return Math.min(MOTE_VOIDS_MAX, Math.max(0, p.steps + p.half + p.cross - s.voids))
}

/** Start over on one item (a window read off the screen, an item's page): its level and bar, one step up. */
export function moteCalcFor(s: MoteCalcState, item: { name: string; tier: number; fraction?: number }): MoteCalcState {
  return settleMoteCalc({ ...s, kind: 'item', name: item.name, cur: item.tier, x: item.fraction ?? 0, want: item.tier + 1, voids: 0, beyonds: 0, copies: [], picks: {} })
}

/** Another kind: the item's name goes, and the grades picked for it. */
export const withKind = (s: MoteCalcState, kind: MoteTarget): MoteCalcState => (kind === s.kind ? s : settleMoteCalc({ ...s, kind, name: '', picks: {} }))

/** Without its `i`th pile of spare copies. */
export const withoutCopies = (s: MoteCalcState, i: number): MoteCalcState => ({ ...s, copies: s.copies.filter((_c, k) => k !== i) })

/** The sums' question for this state. */
export function moteQuery(s: MoteCalcState, fam: MoteFamily = s.fam): MoteQuery {
  const item = s.kind === 'item'
  return {
    item,
    cur: s.cur,
    x: s.x,
    want: s.want,
    fam,
    voids: s.voids,
    beyonds: s.beyonds,
    copyPoints: item ? s.copies.reduce((a, c) => a + c.n * 2 ** c.tier, 0) : 0,
    picks: fam === s.fam ? s.picks : {}
  }
}

// ---- the stored state ---------------------------------------------------------------------------

const asObject = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

function parsed(raw: string | null): Record<string, unknown> {
  if (raw === null) return {}
  try {
    return asObject(JSON.parse(raw))
  } catch {
    return {}
  }
}

/** A number map whose keys are whole and in range; anything else is dropped entry by entry. */
function numberMap(v: unknown, keys: number, hi: number): Record<number, number> {
  const out: Record<number, number> = {}
  for (const [k, n] of Object.entries(asObject(v))) {
    const key = Number(k)
    if (Number.isInteger(key) && key >= 0 && key < keys && typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= hi) out[key] = n
  }
  return out
}

function copiesOf(v: unknown): SpareCopies[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, 10).map((c) => ({ tier: whole(asObject(c).tier, 0, ITEM_MERGE_MAX_TIER - 1), n: whole(asObject(c).n, 0, MOTE_COUNT_MAX) }))
}

/** The stored choices; a part that cannot be read is its default. */
export function parseMoteCalc(raw: string | null): MoteCalcState {
  const o = parsed(raw)
  const typed = asObject(o.typed)
  const d = MOTE_CALC_DEFAULT
  return settleMoteCalc({
    kind: o.kind === 'spell' || o.kind === 'disc' ? o.kind : 'item',
    name: typeof o.name === 'string' ? o.name.slice(0, 120) : '',
    cur: whole(o.cur, 0, ITEM_MERGE_MAX_TIER, d.cur),
    x: whole(o.x, 0, 2 ** ITEM_MERGE_MAX_TIER, d.x),
    want: whole(o.want, 1, BEYOND_LEVEL, d.want),
    fam: o.fam === 'f' ? 'f' : 'm',
    condense: o.condense === true,
    voids: whole(o.voids, 0, MOTE_VOIDS_MAX, d.voids),
    beyonds: whole(o.beyonds, 0, MOTE_VOIDS_MAX, d.beyonds),
    copies: copiesOf(o.copies),
    picks: numberMap(o.picks, ITEM_MERGE_MAX_TIER, GRADE_COUNT - 1),
    typed: { who: typeof typed.who === 'string' ? typed.who : null, m: numberMap(typed.m, GRADE_COUNT, MOTE_COUNT_MAX), f: numberMap(typed.f, GRADE_COUNT, MOTE_COUNT_MAX) }
  })
}

// ---- the feed and what the player holds ---------------------------------------------------------

/** The void motes held, off the inventory export; null where no export says. */
export interface VoidHeld {
  touched: number | null
  beyond: number | null
}
export const NO_VOID_HELD: VoidHeld = { touched: null, beyond: null }

export interface MoteFeed {
  who: string | null
  /** read counts by grade; null where no screen read has seen the row */
  m: (number | null)[]
  f: (number | null)[]
  /** the newest of those reads, epoch ms */
  at?: number
  voidHeld: VoidHeld
  table: MoteTable | null
}

const UNREAD: (number | null)[] = Array.from({ length: GRADE_COUNT }, () => null)
export const EMPTY_MOTE_FEED: MoteFeed = { who: null, m: UNREAD, f: UNREAD, voidHeld: NO_VOID_HELD, table: null }

const countsOf = (v: unknown): (number | null)[] => {
  const a: unknown[] = Array.isArray(v) ? v : []
  return UNREAD.map((_n, i) => (typeof a[i] === 'number' ? whole(a[i], 0, Number.MAX_SAFE_INTEGER) : null))
}

function pointsList(v: unknown): MotePoints[] {
  const a: unknown[] = Array.isArray(v) ? v : []
  return a.flatMap((e) => {
    const { item, spell, max } = asObject(e)
    return typeof item === 'number' && typeof spell === 'number' && typeof max === 'number' && item > 0 && spell > 0 && max > 0 ? [{ item, spell, max }] : []
  })
}

export function parseMoteFeed(raw: string | null): MoteFeed {
  const o = parsed(raw)
  const t = asObject(o.table)
  const table = { m: pointsList(t.m), f: pointsList(t.f) }
  const v = asObject(o.voidHeld)
  const held = (n: unknown): number | null => (typeof n === 'number' ? whole(n, 0, MOTE_COUNT_MAX) : null)
  return {
    who: typeof o.who === 'string' ? o.who : null,
    m: countsOf(o.m),
    f: countsOf(o.f),
    ...(typeof o.at === 'number' ? { at: o.at } : {}),
    voidHeld: { touched: held(v.touched), beyond: held(v.beyond) },
    table: table.m.length === GRADE_COUNT && table.f.length === GRADE_COUNT ? table : null
  }
}

/** The counts in force for a family: the typed ones over the read ones. */
export interface HeldCounts {
  /** by grade, 0 where nothing is known */
  counts: number[]
  /** null where nothing is known */
  known: (number | null)[]
  /** some grade is typed over */
  typed: boolean
  /** no read and nothing typed: "enough" and "short" would be guesses */
  blank: boolean
}

export function heldCounts(s: MoteCalcState, feed: MoteFeed, fam: MoteFamily = s.fam): HeldCounts {
  const own = s.typed.who === feed.who ? s.typed[fam] : {}
  const known = feed[fam].map((n, g) => own[g] ?? n)
  return { counts: known.map((n) => n ?? 0), known, typed: Object.keys(own).length > 0, blank: known.every((n) => n === null) }
}

/** A count typed for the feed's character; null takes the typed one back. */
export function typeCount(s: MoteCalcState, feed: MoteFeed, grade: number, n: number | null): MoteCalcState {
  const base = s.typed.who === feed.who ? s.typed : { ...NO_TYPED, who: feed.who }
  const own = Object.fromEntries(Object.entries(base[s.fam]).filter(([g]) => Number(g) !== grade))
  if (n !== null) own[grade] = whole(n, 0, MOTE_COUNT_MAX)
  return { ...s, typed: { ...base, [s.fam]: own } }
}

/** Every family typed as 0 (the Convert view's "Clear all"), or one press back to the read counts. */
export const clearCounts = (s: MoteCalcState, feed: MoteFeed): MoteCalcState => UNREAD.reduce((a: MoteCalcState, _n, g) => typeCount(a, feed, g, 0), s)
export const putBackCounts = (s: MoteCalcState): MoteCalcState => ({ ...s, typed: NO_TYPED })
