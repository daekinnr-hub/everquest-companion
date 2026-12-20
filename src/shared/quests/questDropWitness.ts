// shared/quests/questDropWitness.ts — WHICH DROPPER A STEP NAMES (owner, 2026-12-08: "WHY DOES IT SAY A RHINO HOOF
// DROPS FROM A SUCCULENT?"; then, in play, "THE SUCCULENT DROPPED SAP"). Pure. ONE RULE for the step's headline
// (questZone `assignZones`, the overlay's NEXT and every step line built from the node's `from`), the step card's
// "At:" (questItemFallback `itemStepSource`) and the "Dropped by" lists (questKillSources):
//
//   a dropper both witnesses name (`witness: 'both'`: the item page lists the mob AND the mob page's loot lists the
//   item) is the headline whenever one exists, an in-era one first; a one-sided dropper (only the item page, or only
//   the mob page, names it) stays in the lists, marked, after the confirmed ones, and is never the headline while a
//   confirmed one exists. With no confirmed dropper nothing changes.
//
// Rhino Hoof: its page lists A Kunark rhino and a thorny succulent; the rhino's page lists the hoof, the succulent's
// does not. The rhino is the headline, the succulent reads "listed only on the item page".

import type { QuestItemInfo, QuestItemSourceRow } from './types'
import { questRankRows, questRowOutOfEra } from './questSourceEra'

const confirmed = (r: QuestItemSourceRow): boolean => r.witness === 'both'

/** A dropper only one witness names (`itemPage` or `mobPage`). */
export const questOneSided = (r: Pick<QuestItemSourceRow, 'witness'>): boolean => r.witness === 'itemPage' || r.witness === 'mobPage'

/**
 * The drop rows a step's headline may name, or undefined when none is confirmed (the caller keeps its own rule): the
 * confirmed in-era rows, else the confirmed out-of-era ones (an out-of-era confirmed dropper still beats a one-sided
 * one: the one-sided row escaped the era verdict only because no mob page of it lists the item).
 */
export function questConfirmedDrops(info: QuestItemInfo | undefined): QuestItemSourceRow[] | undefined {
  const rows = (info?.sources ?? []).filter((r) => r.kind === 'dropped' && confirmed(r))
  if (rows.length === 0) return undefined
  const inEra = rows.filter((r) => !questRowOutOfEra(r))
  return inEra.length > 0 ? inEra : rows
}

/**
 * The drop rows a "Dropped by" list draws: the in-era rows, plus the confirmed out-of-era ones when no in-era row is
 * confirmed (so the dropper the headline names is in its own list).
 */
export function questListedDrops(info: QuestItemInfo): QuestItemSourceRow[] {
  const drops = info.sources.filter((r) => r.kind === 'dropped')
  // Ranked at today's era: a dropper the build flagged and the launch lifted moves up beside the in-era ones.
  const inEra = questRankRows(drops.filter((r) => !questRowOutOfEra(r)))
  if (inEra.some(confirmed)) return inEra
  const extra = drops.filter((r) => questRowOutOfEra(r) && confirmed(r))
  return [...extra, ...inEra]
}

/** The words a one-sided dropper carries in a list ("listed only on the item page"), else undefined. */
export function questWitnessNote(r: Pick<QuestItemSourceRow, 'witness'>): string | undefined {
  if (r.witness === 'itemPage') return 'listed only on the item page'
  if (r.witness === 'mobPage') return "listed only on the mob's page"
  return undefined
}

/** The tooltip under that note: what disagrees, so the wiki can be fixed. */
export function questWitnessTitle(r: Pick<QuestItemSourceRow, 'witness'>): string | undefined {
  if (r.witness === 'itemPage') return "The item's wiki page names this mob as a dropper, but the mob's own page does not list the item. Likely a wiki error; the confirmed droppers come first."
  if (r.witness === 'mobPage') return "The mob's wiki page lists this item, but the item's page names other droppers and not this one."
  return undefined
}
