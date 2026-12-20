// spellSetRankHints.ts - RANKS THE LOG HAS SEEN, IN THE SUGGESTED SPELL SET (fork #13, P1).
//
// A spell the log saw at rank N (`ObservedSpellRanksSnap`, joined by line) is valued at rank N by the
// same readers the Leveling and Loadout tabs use (spellSetSuggest.ts passes the ranks on). This file
// holds what is compared once every spell has its value.
//
// THE RULE (owner, 2026-11-30: "newer spell should always win, they need to upgrade their spells,
// perhaps indicate (that this lower spell has better stats because they haven't upgraded somehow)"):
// the newest rung the player can have ALWAYS takes its line's gem. Where an older rung (one the Lines
// tab hides because a newer rung replaces it), read at the rank the log saw it, is worth STRICTLY more
// than the newer rung (read at the newer rung's own seen rank, or base), that is kept as an UPGRADE
// HINT on the newer rung's gem: "Older Frost Shock at rank IV hits harder: upgrade Ice Shock". The
// value compared: heals and damage in the first table both are in (that table's rank column), buffs
// on the solver's score. The compare names the same hint on a saved older rung. (Until 2026-11-30 the
// older rung took the gem; the owner reversed that.)
//
// Pure: no React, no Electron. Tests: tests/spellSetSuggest.test.mts.

import type { ClassAbbr } from './classCombo'
import type { UnlockSpell } from './levelUnlocks'
import { columnValue, TAB_RANK_COLUMN, type BestSpellTab, type BestSpellsTable } from './bestSpells'
import type { LoadoutCandidate } from './spellLoadout'
import { spellLineReference, type LineRef, type LineRefPick } from './spellLineRef'
import { forwardLadder, rungsAbove, type ForwardRung } from './spellRungs'
import { normalizeObservedRanks, observedRankRow, type ObservedSpellRanksSnap } from './spellRanks'
import { romanRank } from './spellLines'
import { normalizeSpellRank } from './spellScale'

/** What the hint says the older rung does better. */
export type HintSide = 'damage' | 'heal' | 'buff'

/** An older rung of a gem's line that, at the rank the log saw it, is worth more than the gem. */
export interface UpgradeHint {
  older: string
  rank: number
  side: HintSide
}

const VERB: Readonly<Record<HintSide, string>> = { damage: 'hits harder', heal: 'heals more', buff: 'gives more' }

/** "Older Frost Shock at rank IV hits harder: upgrade Ice Shock". */
export function upgradeHintText(gem: string, hint: UpgradeHint): string {
  return `Older ${hint.older} at rank ${romanRank(hint.rank)} ${VERB[hint.side]}: upgrade ${gem}`
}

/** Names are matched case folded: the game's spell file and the wiki do not always agree on case. */
export const fold = (name: string): string => name.toLowerCase()

/**
 * The nearest rung above `name` on its ladder (`forwardLadder`, any class) that the Lines tab lists,
 * or undefined. `rows` is keyed case folded.
 */
export function newerListed(
  name: string,
  ladder: ReadonlyMap<string, readonly ForwardRung[]>,
  rows: ReadonlyMap<string, LineRefPick>
): LineRefPick | undefined {
  const seen = new Set([fold(name)])
  let wave = [fold(name)]
  while (wave.length > 0) {
    const next: string[] = []
    for (const n of wave) next.push(...rungsAbove(ladder, n).map((r) => fold(r.spell.name)).filter((m) => !seen.has(m)))
    for (const m of next) seen.add(m)
    const hit = next.map((m) => rows.get(m)).find((p) => p !== undefined)
    if (hit !== undefined) return hit
    wave = next
  }
  return undefined
}

/** Every spell the Lines tab lists at this level, by name, with its row. */
function listed(ref: LineRef): Map<string, LineRefPick> {
  return new Map(ref.groups.flatMap((g) => g.picks.map((p) => [p.name, p] as const)))
}

/** What every pick is read against: the Lines tab's rows, the ladder up from a hidden rung, the ranks. */
export interface PickContext {
  rows: ReadonlyMap<string, LineRefPick>
  /** The nearest listed rung above a spell the Lines tab hides; undefined when none or no ranks. */
  up: (name: string) => LineRefPick | undefined
  /** Re-keyed by `normalizeObservedRanks`; null when the log has seen none. */
  ranks: ObservedSpellRanksSnap | null
}

export function pickContext(
  spells: readonly UnlockSpell[],
  classes: readonly ClassAbbr[],
  level: number,
  opts: { cap?: number; ranks?: ObservedSpellRanksSnap | null }
): PickContext {
  const rows = listed(spellLineReference(spells, classes, level, { cap: opts.cap }))
  const raw = opts.ranks ?? null
  if (raw === null || Object.keys(raw).length === 0) return { rows, ranks: null, up: () => undefined }
  const ladder = forwardLadder(spells)
  const folded = new Map([...rows].map(([n, p]) => [fold(n), p] as const))
  return { rows, ranks: normalizeObservedRanks(raw), up: (name) => newerListed(name, ladder, folded) }
}

/** The rank the log saw a spell's line at, folded: an observed I is base (0). */
export function seenRank(ranks: ObservedSpellRanksSnap | null, name: string): number {
  return normalizeSpellRank(observedRankRow(ranks, name)?.rank)
}

/** "DD #1", or "DD #1, rank IV seen" when the value was read at a rank the log saw. */
export function withRank(why: string, rank: number): string {
  return rank > 0 ? `${why}, rank ${romanRank(rank)} seen` : why
}

/** `why` less the rank `withRank` added: for a gem read at a rank it needs, not one the log saw. */
export function withoutRank(why: string, rank: number): string {
  const tail = withRank('', rank)
  return tail !== '' && why.endsWith(tail) ? why.slice(0, -tail.length) : why
}

/** One spell's value in one table (or its buff score) and the rank it was read at. */
interface Valued {
  name: string
  value: number | null
  rank: number
}

/** An older rung that beats the listed rung of its line, with its value and seen rank. */
export interface Beat {
  older: string
  newer: LineRefPick
  value: number
  rank: number
  side: HintSide
}

/** The listed rung a hidden, upgraded rung competes with, and that rung's value; undefined when none. */
function rival(i: Valued, ctx: PickContext, values: ReadonlyMap<string, number | null>): { newer: LineRefPick; bar: number } | undefined {
  if (i.rank <= 0 || i.value === null || ctx.rows.has(i.name)) return undefined
  const newer = ctx.up(i.name)
  const bar = newer === undefined ? null : (values.get(newer.name) ?? null)
  return newer === undefined || bar === null ? undefined : { newer, bar }
}

/**
 * Every older rung worth strictly more than its listed rung, in one value domain. A newer rung
 * compared here goes into `decided`, so a later table does not reopen it (the first table both are in
 * decides).
 */
function beatsIn(items: readonly Valued[], ctx: PickContext, decided: Set<string>, side: HintSide): Beat[] {
  const values = new Map(items.map((i) => [i.name, i.value] as const))
  const out: Beat[] = []
  const compared: string[] = []
  for (const i of items) {
    const r = rival(i, ctx, values)
    if (r === undefined || decided.has(r.newer.name) || i.value === null) continue
    compared.push(r.newer.name)
    if (i.value > r.bar) out.push({ older: i.name, newer: r.newer, value: i.value, rank: i.rank, side })
  }
  for (const n of compared) decided.add(n)
  return out
}

const SIDE: Readonly<Record<BestSpellTab, HintSide>> = { dd: 'damage', dot: 'damage', aoe: 'damage', heal: 'heal', hot: 'heal' }

/**
 * The beats over the cast tables, in the order given; each table on its own rank column. A row that
 * hits one kind of creature only is left out unless `admitOnly` lets it in (the Undead box).
 */
export function castBeats(
  tabs: Readonly<Record<BestSpellTab, BestSpellsTable>>,
  which: readonly BestSpellTab[],
  ctx: PickContext,
  admitOnly: (onlyHits: string | undefined) => boolean
): Beat[] {
  if (ctx.ranks === null) return []
  const decided = new Set<string>()
  return which.flatMap((t) => {
    const rows = tabs[t].shown.filter((r) => admitOnly(r.onlyHits))
    const items = rows.map((r) => ({ name: r.name, value: columnValue(r, TAB_RANK_COLUMN[t]), rank: r.observedRank }))
    return beatsIn(items, ctx, decided, SIDE[t])
  })
}

/** The beats over the buff candidates, on the solver's score (already read at each spell's rank). */
export function buffBeats(cands: readonly LoadoutCandidate[], ctx: PickContext): Beat[] {
  if (ctx.ranks === null) return []
  const items = cands.map((c) => ({ name: c.name, value: c.score, rank: seenRank(ctx.ranks, c.name) }))
  return beatsIn(items, ctx, new Set(), 'buff')
}

/** Listed rung -> the hint of the best older rung that beats it. */
export function hintsByNewer(beats: readonly Beat[]): Map<string, UpgradeHint> {
  const best = new Map<string, Beat>()
  for (const b of beats) {
    const held = best.get(b.newer.name)
    if (held === undefined || b.value > held.value) best.set(b.newer.name, b)
  }
  return new Map([...best].map(([newer, b]) => [newer, { older: b.older, rank: b.rank, side: b.side }] as const))
}
