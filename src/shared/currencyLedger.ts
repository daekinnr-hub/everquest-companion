// shared/currencyLedger.ts — THE CURRENCY LEDGER: what the log saw come in, less what it saw go, for the
// items no `/outputfile inventory` export ever holds. Pure (tests/currencyLedger.test.mts).
//
// Owner, 2026-12-06: "currency items that don't show up need to be LEDGER counted (INCOMING vs OUTGOING)".
// The currency window's items (Wind Runes, Motes of Potential, Fragments of Potential) are never in the
// export (MEASURED.md "What /outputfile inventory holds"), so under the export-only count source they are
// counted here, and the Plane of Sky tab, the Quests tab and the Loot ledger read this one fold through the
// reconcile (features/inventory/reconcile.ts).
//
// THE LINE KINDS, measured on the owner's and Malkil's logs and archives (BRANCH_NOTES "Currency ledger"):
//   in   `--You have looted a Wind Rune Kala from ...--` and `You looted a Wind Rune Jaka from ... and stored it in
//        your currency`: the engine's loot rows.
//   out  `You offered 2 Wind Rune Ozah to Holwin.` then `You complete the trade with Holwin.`: the engine's
//        `turnins` rows (`given`, refusals settled). A destroy (`You successfully destroyed N X.`), none
//        seen for a currency item yet, is a loot row with `disposition: 'destroyed'`.
// Not seen in either log: a currency reward line, a merchant price in currency, a trade to a player, a
// printed currency total.
//
// MOTES AND FRAGMENTS OF POTENTIAL ARE NOT IN THE LEDGER (owner, 2026-12-06, after 0.1.65 said 1,057 Mote of
// Major Potential and his currency window said 0: "spell and gear upgrades"). The game spends them on upgrades
// and prints nothing, so in less out only ever grows; no log count of them is shown anywhere
// (`isSilentlySpentCurrency`). Their count is a screen read of the currency window or unknown. Wind Runes have
// no silent spend: the ledger matched the owner's window on 13 of 15 runes, total 170 against 172 (MEASURED.md).
//
// WHAT CAME IN IS STILL KNOWN for motes and fragments (owner, 2026-12-06: "Add total looted or acquired if we can
// calculate from log"): the same loot loop keeps a `silent` entry per tier with `in` only, its `held` 0 and no moves.
// `currencyHeld` and every held count skip it, so it feeds the Currencies table's "Total acquired" and nothing else.

import type { LootEvent } from './types'
import type { TurnInEvent } from './turnInEvent'
import { isWindRuneName } from './itemDisplayName'

const POTENTIAL = /^(mote|fragment) of (?:([a-z]+) )?potential$/i

/** A trailing ` +N` off (a currency item has none, a key may). */
const bare = (name: string): string => name.trim().replace(/ \+\d+$/, '')

/** A Mote or a Fragment of Potential, any tier (`Mote of Major Potential`): THE one test for them, app-wide. */
export function isPotentialItem(name: string): boolean {
  return POTENTIAL.test(bare(name))
}

/** An item of the currency window, by name: a Wind Rune (itemDisplayName.ts `isWindRuneName`, the one rune test), a Mote or
 *  a Fragment of Potential. */
export function isCurrencyWindowItem(name: string): boolean {
  return isWindRuneName(bare(name)) || isPotentialItem(name)
}

/** A currency the game spends without a log line (upgrades take motes and fragments): never counted from the log. */
export function isSilentlySpentCurrency(name: string): boolean {
  return isPotentialItem(name)
}

/** The loot rows a held count may read: every row but a silently spent currency's (see the header). */
export function withoutSilentCurrency<T extends { item: string }>(loot: readonly T[]): T[] {
  return loot.filter((e) => !isSilentlySpentCurrency(e.item))
}

export interface CurrencyLedgerEntry {
  /** the name as the log last spelled it */
  name: string
  /** everything that came in: loot */
  in: number
  /** everything that went: hand-ins (to any NPC) and destroys */
  out: number
  /** in less out, run in time order and floored at 0 (a hand-in can only take what the log saw you hold) */
  held: number
  /** what the hand-ins and destroys took beyond what the log had seen come in: stock from before the oldest
   *  line, or an incoming line the log never prints */
  short: number
  /** every move, time order: a loot (+n), a hand-in or destroy (−n); the Currencies table adds those after a screen read */
  moves: { ts: number; n: number }[]
  /** a silently spent currency (motes, fragments): only `in` is kept; never a held count (see the header) */
  silent?: true
}

type Key = (name: string) => string

interface Step {
  ts: number
  /** 0 = loot (folds first at the same instant, as `computeLogOnlyCounts` does), 1 = trade */
  order: 0 | 1
  apply: () => void
}

/** A silently spent currency's loot: what came in only, no step, no held count (the header's "WHAT CAME IN"). */
function cameIn(out: Record<string, CurrencyLedgerEntry>, e: LootEvent, keyOf: Key): void {
  if (e.disposition === 'destroyed') return
  const r = (out[keyOf(e.item)] ??= { name: e.item, in: 0, out: 0, held: 0, short: 0, moves: [], silent: true })
  r.name = e.item
  r.in += e.count ?? 1
}

/**
 * The ledger, per item key (`keyOf`, the reconcile's `itemCountKey`). Counts only currency items: those
 * `isCurrencyWindowItem` names, plus any item the log stored "in your currency" (a future currency), less the
 * silently spent ones (motes and fragments: `isSilentlySpentCurrency`).
 */
export function currencyLedger(loot: readonly LootEvent[], trades: readonly TurnInEvent[], keyOf: Key): Record<string, CurrencyLedgerEntry> {
  const stored = new Set(loot.flatMap((e) => (e.disposition === 'currency' ? [keyOf(e.item)] : [])))
  const isCurrency = (name: string): boolean => !isSilentlySpentCurrency(name) && (isCurrencyWindowItem(name) || stored.has(keyOf(name)))
  const out: Record<string, CurrencyLedgerEntry> = {}
  const row = (name: string): CurrencyLedgerEntry => (out[keyOf(name)] ??= { name, in: 0, out: 0, held: 0, short: 0, moves: [] })
  const add = (name: string, n: number, ts: number): void => {
    const r = row(name)
    r.name = name
    r.in += n
    r.held += n
    r.moves.push({ ts, n })
  }
  const take = (name: string, n: number, ts: number): void => {
    const r = row(name)
    r.out += n
    r.moves.push({ ts, n: -n })
    r.short += Math.max(0, n - r.held)
    r.held = Math.max(0, r.held - n)
  }
  const steps: Step[] = []
  for (const e of loot) {
    if (e.disposition === 'sold' || e.disposition === 'combined') continue
    if (isSilentlySpentCurrency(e.item)) {
      cameIn(out, e, keyOf)
      continue
    }
    if (!isCurrency(e.item)) continue
    const n = e.count ?? 1
    steps.push({ ts: e.ts, order: 0, apply: () => (e.disposition === 'destroyed' ? take(e.item, n, e.ts) : add(e.item, n, e.ts)) })
  }
  for (const t of trades) {
    const given = (t.given ?? t.items.map((item) => ({ item, count: 1 }))).filter((g) => isCurrency(g.item))
    if (given.length === 0) continue
    steps.push({ ts: t.ts, order: 1, apply: () => given.forEach((g) => take(g.item, g.count, t.ts)) })
  }
  steps.sort((a, b) => a.ts - b.ts || a.order - b.order)
  for (const s of steps) s.apply()
  return out
}

/** The held count per key, for a reader that needs only the number; a silent entry (motes, fragments) has none. */
export function currencyHeld(ledger: Readonly<Record<string, CurrencyLedgerEntry>>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, r] of Object.entries(ledger)) if (r.silent !== true) out[k] = r.held
  return out
}
