// aaBoard.ts — the Alt. Advancement tab's rows for a class combination: which AAs the combo can use,
// their top rank for it, what they do and cost, and the lists each sub-tab shows (owner, 2026-11-25:
// "someone may want to look at other class combinations"; "what if i want to look at aa's i can't
// use, just to see what they are??"). Pure.
//
// USABLE: General and Special always; an Archetype AA by `archetypeFit`; a Class AA by its class. The
// game gives only the combo in force its Archetype and Class AAs (MEASURED.md, "Alternate
// advancement"), so a log rank on a row these classes lack was bought under another loadout: kept
// (THE LOG WINS for what was bought), flagged `elsewhere`, and like every row the combo cannot use
// left out of every total and recommendation. Only with no classes known does a held rank count.

import { AA_GROUPS, type AaGroup } from './aaEffectTable'
import { aaEffect, type AaEffect } from './aaEffects'
import { aaCostSum, aaRowCost, type AaCostSum, type AaRowCost } from './aaCost'
import { ARCHETYPE_BY_CLASS, IN_EVERY_RUN, archetypeFit, type ArchetypeFit } from './aaArchetypeClasses'
import { aaRequirements } from './aaGranted'
import { aaRowClasses } from './aaOfficial'
import type { AaRanked } from './aaRanks'
import type { AaSection } from './aaTable.generated'
import type { ClassAbbr } from './classCombo'
import { classDisplayName } from './spellLevels'
import { compareSortValues, type SortValue } from './tableSort'

export type AaFit = ArchetypeFit

export interface AaBoardRow {
  r: AaRanked
  fit: AaFit
  usable: boolean
  /** The top rank for this combo (never below a held rank). */
  max: number
  effect: AaEffect
  cost: AaRowCost | null
  /** Usable, bought with points, not removed, below its top rank, and not `unknown`. */
  buyable: boolean
  /** The character's own combo lacks the row, but the log bought ranks in it: another loadout's. */
  elsewhere: boolean
}

export interface AaCombo {
  classes: readonly ClassAbbr[]
  /** The classes are the character's own (detected), not a planned combo. */
  own: boolean
}

/**
 * Top ranks a class decides (the rows' own text, Daybreak's notes, the game's window): [classes, top]
 * pairs, then the rest's top. Fear Resistance (2026-12-01): 4/4 on the owner's WAR/MNK combos (rank 4
 * bought as WAR/MNK/ENC; every `/alt list` on WAR + MNK + each other class prints rank 4), 3/3 on
 * Malkil's RNG/WIZ/MAG (relayed by the owner). Every measured 4 had both WAR and MNK, so which of the
 * two gives rank 4 is not separated, and the other classes are unmeasured (MEASURED.md).
 */
const CLASS_TOPS: Readonly<Record<string, { by: readonly [readonly ClassAbbr[], number][]; rest: number }>> = {
  'Steadfast Will': { by: [[['WAR', 'PAL', 'SHD'], 8], [['RNG', 'MNK'], 7]], rest: 6 },
  // Rank 2 for WAR and BER (Daybreak's 2026-10-22 notes); 4 since the Kunark patch (the owner's WAR
  // window, 2026-12-08: 2/4, rank 3 at level 50, rank 4 at 55). A Berserker's 4 is not measured.
  Rampage: { by: [[['WAR', 'BER'], 4]], rest: 1 },
  'Fear Resistance': { by: [[['WAR', 'MNK'], 4]], rest: 3 }
}

/** Whether these classes can use the row. */
export function aaFit(r: AaRanked, combo: AaCombo): AaFit {
  const { section } = r.row
  if (section === 'general' || section === 'special') return 'mine'
  // No classes known: nothing tells another loadout's rank from this one's, so the log's counts.
  if (combo.classes.length === 0) return combo.own && r.rank > 0 ? 'mine' : 'mayApply'
  if (section === 'archetype') return archetypeFit(r.row.name, combo.classes)
  // An unsplit row (`Warrior/Monk/Shaman`, aaOfficial.ts KUNARK_UNSPLIT_CLASS) is one of its classes':
  // the combo's own when it has them all, maybe when it has some.
  const own = aaRowClasses(r.row.class)
  const has = own.filter((c) => combo.classes.includes(c))
  if (has.length === 0) return 'other'
  return has.length === own.length ? 'mine' : 'mayApply'
}

/** The row's top rank for these classes: a class-decided top where the row has one, never below the held rank. */
export function aaComboMax(r: AaRanked, classes: readonly ClassAbbr[]): number {
  const tops = CLASS_TOPS[r.row.name]
  if (tops === undefined || classes.length === 0) return r.max
  const top = Math.max(tops.rest, ...tops.by.filter(([who]) => who.some((c) => classes.includes(c))).map(([, n]) => n))
  return Math.max(r.rank, Math.min(r.max, top))
}

/** Every ranked row, read for this combo. */
export function aaBoard(ranked: readonly AaRanked[], combo: AaCombo): AaBoardRow[] {
  return ranked.map((r) => {
    const fit = aaFit(r, combo)
    const usable = fit === 'mine'
    const max = aaComboMax(r, combo.classes)
    const cost = aaRowCost(r.row, r.rank, max)
    // A rank the log cannot settle (aaRanks.ts `unknown`) is never sold to the player.
    const buyable = usable && cost !== null && r.rank < max && r.unknown !== true
    const elsewhere = combo.own && fit === 'other' && (r.logRank ?? 0) > 0
    return { r, fit, usable, max, effect: aaEffect(r.row), cost, buyable, elsewhere }
  })
}

const fold = (s: string): string => s.toLowerCase().replace(/['’]/g, '')

/** Whether a row matches a search: its name, the wiki's name, what it does, its class, its text. */
export function aaMatches(b: AaBoardRow, query: string): boolean {
  const q = fold(query.trim())
  if (q === '') return true
  const { r, effect } = b
  return fold([r.key, r.wikiName ?? '', effect.label, r.row.class ?? '', r.row.text, r.row.hk ?? ''].join(' ')).includes(q)
}

export type AaScope = 'usable' | 'all'

/** The level a row's first rank asks for, as the wiki's text states it; null when that text cannot be read. */
export function aaStartLevel(b: AaBoardRow): number | null {
  const req = aaRequirements(b.r.row)
  const first = req?.levels[0]
  // A `?` (a rank whose level no source states, the Kunark AAs' past rank 1) is unknown, never 0 or 1.
  return first === undefined || Number.isNaN(first) ? null : first
}

/**
 * Whether a row is in reach by `maxLevel` (null: no level filter). The level is the wiki's, and the wiki
 * can be wrong (owner, 2026-11-26: fix the wiki when a row is found wrong); a requirement the text does
 * not state clearly stays in, so the filter never hides a row it cannot rule out.
 */
export function aaWithinLevel(b: AaBoardRow, maxLevel: number | null): boolean {
  if (maxLevel === null) return true
  const level = aaStartLevel(b)
  return level === null || level <= maxLevel
}

/** How a list's rows are ordered inside each group: the wiki's order, or by name or level. */
/** Every list column sorts (owner, 2026-12-03); `wiki` is the source order. */
export type AaSortKey = 'wiki' | 'name' | 'level' | 'ranks' | 'have' | 'effect' | 'points' | 'next'
export const AA_SORT_KEYS: readonly AaSortKey[] = ['wiki', 'name', 'level', 'ranks', 'have', 'effect', 'points', 'next']

export interface AaSort {
  key: AaSortKey
  dir: 'asc' | 'desc'
}

export const AA_WIKI_ORDER: AaSort = { key: 'wiki', dir: 'asc' }

/** What a list column shows for a row: Have is the rank held (unknown on a '-', '?' or removed row),
 *  Points the cost's total, Next the next rank's price while one can be bought. */
const AA_SORT_VALUE: Record<Exclude<AaSortKey, 'wiki'>, (b: AaBoardRow) => SortValue> = {
  name: (b) => b.r.key,
  level: (b) => aaStartLevel(b),
  ranks: (b) => b.max,
  have: (b) => ((b.usable || b.elsewhere) && b.r.row.removed === undefined && b.r.unknown !== true ? b.r.rank : null),
  effect: (b) => b.effect.label,
  points: (b) => (b.cost !== null && b.usable ? b.cost.total : null),
  next: (b) => (b.buyable ? b.cost?.next : null)
}

/**
 * Each group's rows in the sort's order; the groups themselves stay where they are (a class stays a
 * class). A row whose value the list does not state (a level the wiki does not state clearly) sorts
 * after every stated one, either way; ties keep the wiki's order.
 */
export function aaSortGroups(groups: readonly AaListGroup[], sort: AaSort): AaListGroup[] {
  const key = sort.key
  if (key === 'wiki') return [...groups]
  const sign = sort.dir === 'asc' ? 1 : -1
  const unknown = (v: SortValue): boolean => v === null || v === undefined
  const cmp = (a: AaBoardRow, b: AaBoardRow): number => {
    const va = AA_SORT_VALUE[key](a)
    const vb = AA_SORT_VALUE[key](b)
    if (unknown(va) || unknown(vb)) return Number(unknown(va)) - Number(unknown(vb))
    return sign * compareSortValues(va, vb)
  }
  return groups.map((g) => ({ ...g, rows: [...g.rows].sort(cmp) }))
}

/** What a list shows: the scope, the search and the level filter. */
export interface AaFilter {
  scope: AaScope
  query: string
  maxLevel?: number | null
}

const shown = (b: AaBoardRow, query: string, maxLevel: number | null | undefined): boolean => aaMatches(b, query) && aaWithinLevel(b, maxLevel ?? null)

export interface AaListGroup {
  /** Null for a list with one group. */
  title: string | null
  kind: 'mine' | 'may' | 'other'
  rows: AaBoardRow[]
}

const comboText = (classes: readonly ClassAbbr[]): string => classes.join('/')

/** What a row's "not for" note and an unusable group's title say. */
export function aaNotFor(classes: readonly ClassAbbr[]): string {
  return classes.length === 0 ? 'not for your classes' : `not for ${comboText(classes)}`
}

function classGroups(rows: readonly AaBoardRow[], classes: readonly ClassAbbr[], scope: AaScope): AaListGroup[] {
  const byClass = new Map<string, AaBoardRow[]>()
  for (const b of rows) byClass.set(b.r.row.class ?? '', [...(byClass.get(b.r.row.class ?? '') ?? []), b])
  const own = classes.map(classDisplayName).filter((c) => byClass.has(c))
  const out: AaListGroup[] = own.map((c) => ({ title: c, kind: 'mine' as const, rows: byClass.get(c) ?? [] }))
  // A usable row of a class outside the combo (held, with no classes known) shows under its class.
  for (const [cls, list] of byClass) {
    if (own.includes(cls)) continue
    const held = list.filter((b) => b.usable)
    if (held.length > 0) out.push({ title: cls, kind: 'mine', rows: held })
    // An unsplit row only some of the classes list: shown, not counted, as the Archetype tab's.
    const may = list.filter((b) => !b.usable && b.fit === 'mayApply' && classes.length > 0)
    if (may.length > 0) out.push({ title: `${cls} · may apply, not confirmed for your classes`, kind: 'may', rows: may })
    const rest = list.filter((b) => !b.usable && !may.includes(b))
    if (scope === 'all' && rest.length > 0) out.push({ title: `${cls} · ${aaNotFor(classes)}`, kind: 'other', rows: rest })
  }
  return out
}

/** One sub-tab's list: the combo's rows, then (Archetype) the ones that may apply, then with `all` the rest. */
export function aaTabGroups(board: readonly AaBoardRow[], section: AaSection, classes: readonly ClassAbbr[], view: AaFilter): AaListGroup[] {
  const rows = board.filter((b) => b.r.row.section === section && shown(b, view.query, view.maxLevel))
  if (section === 'class') return classGroups(rows, classes, view.scope).filter((g) => g.rows.length > 0)
  const groups: AaListGroup[] = [
    { title: null, kind: 'mine', rows: rows.filter((b) => b.usable) },
    { title: 'May apply · not confirmed for your classes', kind: 'may', rows: rows.filter((b) => b.fit === 'mayApply') },
    { title: `${aaNotFor(classes)} · shown to read, not counted`, kind: 'other', rows: view.scope === 'all' ? rows.filter((b) => b.fit === 'other') : [] }
  ]
  return groups.filter((g) => g.rows.length > 0)
}

const SECTIONS: readonly { id: AaSection; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'archetype', label: 'Archetype' },
  { id: 'class', label: 'Class' },
  { id: 'special', label: 'Special' }
]

/** A search across every tab: the matching rows the scope shows, one group a section. */
export function aaSearchGroups(board: readonly AaBoardRow[], scope: AaScope, query: string, maxLevel: number | null = null): AaListGroup[] {
  const rows = board.filter((b) => (b.usable || scope === 'all') && shown(b, query, maxLevel))
  return SECTIONS.map((s) => ({ title: s.label, kind: 'mine' as const, rows: rows.filter((b) => b.r.row.section === s.id) })).filter((g) => g.rows.length > 0)
}

/** How many rows a search across every tab finds. */
export function aaSearchCount(board: readonly AaBoardRow[], scope: AaScope, query: string, maxLevel: number | null = null): number {
  return aaSearchGroups(board, scope, query, maxLevel).reduce((n, g) => n + g.rows.length, 0)
}

/**
 * How many rows "Usable by these classes" keeps off a sub-tab's list (`section`), or with no section off the
 * search across every tab: the rows All AAs would add under the same search and level filter, for the list's
 * "N hidden: not for <classes> · Show" line (owner, 2026-12-15: nothing hidden without a way back). 0 with All.
 */
export function aaScopeHidden(board: readonly AaBoardRow[], classes: readonly ClassAbbr[], view: AaFilter, section?: AaSection): number {
  if (view.scope === 'all') return 0
  const count = (scope: AaScope): number =>
    section === undefined ? aaSearchCount(board, scope, view.query, view.maxLevel ?? null) : aaTabGroups(board, section, classes, { ...view, scope }).reduce((n, g) => n + g.rows.length, 0)
  return count('all') - count('usable')
}

export interface AaTabCount {
  maxed: number
  of: number
  points: AaCostSum
  /** Rows matching the search the scope shows; null with no search. */
  matches: number | null
}

/** The first row of each key: an AA two classes list (Quick Evacuation: Druid, Wizard) is one AA in a total. */
export function aaOnePerKey(rows: readonly AaBoardRow[]): AaBoardRow[] {
  const seen = new Set<string>()
  return rows.filter((b) => !seen.has(b.r.key) && seen.add(b.r.key))
}

/** A sub-tab's count: maxed of usable (within the level filter; a row the log cannot settle left out), their points, and the search's matches. */
export function aaTabCount(board: readonly AaBoardRow[], section: AaSection, { scope, query, maxLevel = null }: AaFilter): AaTabCount {
  const mine = aaOnePerKey(board.filter((b) => b.r.row.section === section && b.usable && b.r.unknown !== true && aaWithinLevel(b, maxLevel)))
  const matches = query.trim() === '' ? null : board.filter((b) => b.r.row.section === section && (b.usable || scope === 'all') && shown(b, query, maxLevel)).length
  return { maxed: mine.filter((b) => b.r.rank >= b.max).length, of: mine.length, points: aaCostSum(mine.map((b) => b.cost)), matches }
}

export interface AaLeft {
  /** Buyable rows. */
  count: number
  /** Points to the top rank of every buyable row. */
  points: number
  unknown: boolean
}

/** Usable rows the log cannot settle (a one-rank AA `/alt list` prints the same owned or not). */
export function aaCantTell(board: readonly AaBoardRow[]): AaBoardRow[] {
  return board.filter((b) => b.usable && b.r.unknown === true && b.r.row.removed === undefined)
}

/** What the combo has left to buy. */
export function aaLeft(board: readonly AaBoardRow[]): AaLeft {
  const left = aaOnePerKey(board.filter((b) => b.buyable))
  const sum = aaCostSum(left.map((b) => b.cost))
  return { count: left.length, points: sum.total - sum.spent, unknown: sum.unknown }
}

export interface AaPlanDelta {
  /** Rows another combo can use that the character's own cannot. */
  adds: number
  /** Points to max what it adds, with the ranks carried over. */
  points: number
  unknown: boolean
  /** The character's own rows that combo cannot use. */
  drops: number
}

/**
 * What planning another combo changes against the character's own. Rows are compared by key, one AA a
 * key: the two boards are ranked apart (a free rank makes a new row object), and Quick Evacuation's
 * Druid and Wizard rows are one AA, so a DRU/WIZ plan adds it once and a Druid planning Wizard keeps it.
 */
export function aaPlanDelta(planned: readonly AaBoardRow[], own: readonly AaBoardRow[]): AaPlanDelta {
  const ownUsable = new Set(own.filter((b) => b.usable).map((b) => b.r.key))
  const added = aaOnePerKey(planned.filter((b) => b.usable && !ownUsable.has(b.r.key) && b.cost !== null))
  const sum = aaCostSum(added.map((b) => b.cost))
  const plannedUsable = new Set(planned.filter((b) => b.usable).map((b) => b.r.key))
  return { adds: added.length, points: sum.total - sum.spent, unknown: sum.unknown, drops: [...ownUsable].filter((k) => !plannedUsable.has(k)).length }
}

/** The groups in "what it does" order, each with its rows; empty groups left out. */
export function aaByGroup<T>(items: readonly T[], groupOf: (t: T) => AaGroup): { group: AaGroup; label: string; items: T[] }[] {
  return AA_GROUPS.map((g) => ({ group: g.id, label: g.label, items: items.filter((t) => groupOf(t) === g.id) })).filter((g) => g.items.length > 0)
}

/** Whether two class lists hold the same classes. */
export function aaSameClasses(a: readonly ClassAbbr[], b: readonly ClassAbbr[]): boolean {
  return a.length === b.length && a.every((c) => b.includes(c))
}

/** Points the usable rows' held ranks cost, at the corrected prices. */
export function aaSpent(board: readonly AaBoardRow[]): AaCostSum {
  return aaCostSum(aaOnePerKey(board.filter((b) => b.usable)).map((b) => b.cost))
}

/** Which of the classes bring a row: "Every class has it.", "From your Warrior and Monk.", "A Monk AA."; null for General and Special. */
export function aaBroughtBy(r: AaRanked, classes: readonly ClassAbbr[]): string | null {
  if (r.row.section === 'class') return r.row.class === undefined ? null : `A ${r.row.class} AA.`
  if (r.row.section !== 'archetype') return null
  if (IN_EVERY_RUN.includes(r.row.name)) return 'Every class has it.'
  const who = classes.filter((c) => ARCHETYPE_BY_CLASS[c].includes(r.row.name)).map(classDisplayName)
  return who.length === 0 ? null : `From your ${who.join(' and ')}.`
}

export interface AaJumpView {
  scope: AaScope
  maxLevel: number | null
}

/**
 * The scope and level filter a jump to row `b` (a Spend card, Recommendations or Can't tell entry) opens
 * its sub-tab with: as they are while `board` shows the row there, else the level filter cleared when
 * the row is past it, then all AAs when the scope still hides it. Special is not level-gated or scoped.
 */
export function aaJumpView(board: readonly AaBoardRow[], b: AaBoardRow, classes: readonly ClassAbbr[], view: AaJumpView): AaJumpView {
  const { section } = b.r.row
  const same = (x: AaBoardRow): boolean => x.r.row.section === section && x.r.row.class === b.r.row.class && x.r.key === b.r.key
  const visible = (v: AaJumpView): boolean => aaTabGroups(board, section, classes, { ...v, query: '' }).some((g) => g.rows.some(same))
  if (section === 'special' || visible(view)) return view
  const level = aaWithinLevel(b, view.maxLevel) ? view : { ...view, maxLevel: null }
  return visible(level) ? level : { ...level, scope: 'all' }
}
