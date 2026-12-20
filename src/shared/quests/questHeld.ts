// shared/quests/questHeld.ts — where a held count comes from, said where the count is shown (plan D25:
// "include the COUNT of the item from our last inventory export"). Pure.
//
// THE HELD COUNT ALREADY FOLDS THE EXPORT (questEvidence.ts `heldFromRows`, the Sky tab's reconcile):
// under a count source that reads it, an item the export holds at least as many of as the log reads
// the export's number, less hand-ins the log shows after it was written. So this module adds no second
// number: it names the witness behind the one number (`heldFrom`), the export's date, and the export's
// own count only when the shown number is not it (the log holds more, or hand-ins came after it).

import { INVENTORY_EXPORT_COMMAND, INVENTORY_EXPORT_WINDOWS, lootedSinceExport, type AcquiredRow } from '../outputs/heldExport'
import type { LootEvent } from '../types'
import type { QuestGraphNode } from './questGraphTypes'
import type { QuestEvidence, QuestInventoryExport } from './types'

export type QuestHeldWitness =
  /** the number is the export's (less hand-ins after it) */
  | 'export'
  /** the number is the log's (loot less hand-ins); the export holds fewer, none, or is not read */
  | 'log'
  /** nothing held, and no export says otherwise */
  | 'none'

export interface QuestHeldSource {
  have: number
  witness: QuestHeldWitness
  /** the export's own count, when an export is loaded */
  exportCount?: number
  /** the export's date */
  exportAt?: number
  /** hand-ins the log shows after the export took this many off its count */
  lessSince: number
  /** loot (or another arrival) the log shows after the export added this many: counted until the next export
   *  (owner, 2026-12-06: "it should attempt to track from inventory export to next one") */
  plusSince?: number
  /** the export saw the bank (absent: the record does not say) */
  bank?: boolean
  /** an export is loaded but the count source ignores it */
  ignored: boolean
  /** the count source reads the export alone (the default since 2026-12-06) */
  only?: boolean
}

/** The fields every source carries: the count, and what the export record says of itself. */
function heldBase(have: number, inv: QuestInventoryExport | undefined): Pick<QuestHeldSource, 'have' | 'lessSince' | 'bank' | 'ignored' | 'only'> {
  if (inv === undefined) return { have, lessSince: 0, ignored: false }
  return { have, lessSince: 0, ...(inv.bank === undefined ? {} : { bank: inv.bank }), ignored: !inv.counted, ...(inv.only === true ? { only: true } : {}) }
}

/** The source behind `have` for one item key. */
export function questHeldSource(key: string, have: number, ev: Pick<QuestEvidence, 'heldFrom' | 'inventory'>): QuestHeldSource {
  const inv: QuestInventoryExport | undefined = ev.inventory
  const from = ev.heldFrom?.[key]
  const base = heldBase(have, inv)
  const exp = inv === undefined ? {} : { exportCount: inv.counts[key] ?? 0, ...(inv.at === undefined ? {} : { exportAt: inv.at }) }
  if (from === 'inventory' && inv !== undefined) {
    const own = inv.counts[key] ?? 0
    const plus = Math.max(0, have - own)
    return { ...base, ...exp, witness: 'export', lessSince: Math.max(0, own - have), ...(plus > 0 ? { plusSince: plus } : {}) }
  }
  if (have > 0) return { ...base, ...exp, witness: 'log' }
  return { ...base, ...exp, witness: 'none' }
}

/**
 * The items a quest still takes or holds (rows not settled, or held) that the log shows looted, bought or made after the export: under
 * the export-only source they count from the log until the player exports again (owner, 2026-12-06).
 */
export function questLootedSince(
  rows: readonly { item: string; left: number; settled: boolean; have?: number }[],
  since: { loot: readonly LootEvent[]; at: number | undefined; acquired?: readonly AcquiredRow[] },
  key: (item: string) => string
): string[] {
  // every item the quest still takes, and every held one: what arrived after the export now counts from the log, so a
  // row it settled (held) is still named, as the item to export again for
  const open = new Set(rows.filter((r) => !r.settled || (r.have ?? 0) > 0).map((r) => key(r.item)))
  return open.size === 0 ? [] : lootedSinceExport(since.loot, since.at, (item) => open.has(key(item)), since.acquired)
}

/** The export witness's words: its date, the hand-ins after it, and what the log added after it. */
function exportCaption(s: QuestHeldSource, date: (ms: number) => string): string {
  const since = (s.plusSince ?? 0) > 0 ? `, plus ${String(s.plusSince)} since (counted from your log until you type ${INVENTORY_EXPORT_COMMAND})` : ''
  return `inventory export${s.exportAt === undefined ? '' : ', ' + date(s.exportAt)}${s.lessSince > 0 ? `, less ${String(s.lessSince)} handed in since` : ''}${since}`
}

/** "inventory export, Dec 1" style words for a source; `date` formats an epoch ms (the renderer's locale). */
export function questHeldCaption(s: QuestHeldSource, date: (ms: number) => string): string {
  const when = s.exportAt === undefined ? '' : ` of ${date(s.exportAt)}`
  if (s.witness === 'export') return exportCaption(s, date)
  if (s.exportCount === undefined) return s.witness === 'log' ? 'from your log' : ''
  if (s.ignored) return `from your log (the export${when} is not counted: see Count items from)`
  // export only: the log answers just for what no export holds (a currency-tab Wind Rune)
  if (s.only === true && s.witness === 'log') return 'from your log, in less out: currency items are never in an export'
  if (s.witness === 'log') return s.exportCount > 0 ? `from your log; the export${when} counted ${String(s.exportCount)}` : `from your log; not in the export${when}`
  return `none in the export${when}`
}

/** The short tag under a count in a table cell: "export, Dec 1" or "log", or ''. */
export function questHeldTag(s: QuestHeldSource, date: (ms: number) => string): string {
  if (s.witness === 'export') return `${s.exportAt === undefined ? 'export' : `export, ${date(s.exportAt)}`}${(s.plusSince ?? 0) > 0 ? ' + since' : ''}`
  return s.witness === 'log' ? 'log' : ''
}

/** The page's one line about the export (said once, never per row): none loaded, or which one counts. */
export function questExportLine(inv: QuestInventoryExport | undefined, date: (ms: number) => string): string {
  if (inv === undefined) return `No inventory export yet: type ${INVENTORY_EXPORT_COMMAND} in game with ${INVENTORY_EXPORT_WINDOWS} open.`
  const when = inv.at === undefined ? '' : ` of ${date(inv.at)}`
  if (!inv.counted) return `Your inventory export${when} is not counted under your Count items from pick (Plane of Sky tab).`
  const what = inv.bank === undefined ? '' : inv.bank ? ' (bags and bank)' : ' (bags; the bank was closed)'
  if (inv.only === true) return `Have counts your inventory export${when}${what}, plus what your log shows you get after it, until you type ${INVENTORY_EXPORT_COMMAND} again.`
  return `Have counts your inventory export${when}${what} and your log.`
}

/** How many of a node's item must be held for it to read held: its need, or, for one of several steps a hand-in takes
 *  the same item from (`sameItemNeed`: the two Metal Pipes), the hand-in's whole count (one pipe proves neither kill). */
export const questHeldNeed = (n: { need: number; needLeft?: number; sameItemNeed?: number }): number => Math.max(questNeedLeft(n), n.sameItemNeed ?? 0)

/** How many the steps still open ask for (questGraphNeeds.ts): a copy a done step used up is not asked again. */
export const questNeedLeft = (n: { need: number; needLeft?: number }): number => n.needLeft ?? n.need

/**
 * Enough of `k`'s item is held for ONE step taking `count` of it, though other steps want more: the first of Totemic
 * Armor's eight Dufrenite makes the boots ready. Not for a step one hand-in shares with others (`sameItemNeed`: one pipe
 * proves neither kill), a step yielding several items, or one the player unticked.
 */
export function questEnoughFor(k: Partial<Pick<QuestGraphNode, 'item' | 'kind' | 'have' | 'yields' | 'sameItemNeed' | 'undone'>>, count: number): boolean {
  if (k.item === undefined || k.kind === 'gate' || k.kind === 'coin' || k.undone === true || (k.yields?.length ?? 0) > 1 || (k.sameItemNeed ?? 0) > 1) return false
  return count > 0 && (k.have ?? 0) >= count
}

/** How often the step is still to be done. */
export const questRuns = (n: { need?: number; needLeft?: number }): number => n.needLeft ?? n.need ?? 1

/** How many of kid `i` step `n` takes in all: the edge's count times how often the step is still done. */
export const questKidAsks = (n: { kidCounts?: readonly number[]; need?: number; needLeft?: number }, i: number): number => (n.kidCounts?.[i] ?? 0) * questRuns(n)

/** A graph node's "have / need" ("2 / 4"), only where it says something: a count is needed or some is held.
 *  A step yielding several items counts the one held least (its hover names each, `questYieldsLine`). One of several
 *  steps giving a hand-in the same item counts against the hand-in's whole count ("1 / 2" pipes). */
export function questNodeHave(n: { have: number; need: number; needLeft?: number; sameItemNeed?: number; item?: string; kind: string; state: string; yields?: string[]; yieldsHave?: number[] }): string {
  // a done step's items may be handed in already: "0 / 4" there would read as missing
  if (n.item === undefined || n.state === 'done' || n.kind === 'quest' || n.kind === 'gate' || n.kind === 'coin') return ''
  const have = n.yields !== undefined && n.yields.length > 1 ? Math.min(n.have, ...n.yields.slice(1).map((_, i) => n.yieldsHave?.[i + 1] ?? 0)) : n.have
  const need = questHeldNeed(n)
  // none held, one needed here: no count ("0 / 2" on each of the two Metal Pipes read as two of each, owner 2026-12-16)
  if (n.need <= 1 && have <= 0) return ''
  return `${String(have)} / ${String(need)}`
}
