// gear/gearOwnership.ts — THE JOIN (JOS-285, phase 4): do I own this, where is it, at what +N.
//
// This is the phase the feature exists for. A wiki tab can tell you a Cloak of Flames has AC 10;
// only this app can tell you there is one on your back at +2 and another in your bank at base.
// Phase 3 left the seam and named it: `row.key` is `itemKey(name)`, which IS `ownershipKey`, which
// IS the loot history's `itemCountKey` (ownership.ts pins all three together). So the join is a
// map lookup and nothing else — no name matching, no normalising, no second opinion about what a
// ` +N` suffix is.
//
// PURE AND NODE-TESTED (`tests/gearOwnership.test.mts`), the `gearFilter.ts` precedent: relative
// value imports, no React, no IPC. Every WORD this feature puts on screen about ownership is
// decided here, so the wording can be pinned without a DOM — and the wording is most of the work.
//
// ---------------------------------------------------------------------------
// FOUR HONESTY RULES, EACH OF THEM A DECISION THIS FILE MAKES ON PURPOSE
// ---------------------------------------------------------------------------
//
// 1. `+N` IS A FACT, NOT A SUMMARY. Phase 1's design decision — a `+2` in the bank and a base copy
//    equipped are two ROWS under one key — survives all the way to the cell. `ownedFacts` groups
//    by (place, +N) and NEVER folds two plus-states into "you have 2". `Equipped · Bank +2` is
//    what the dump said; "2 owned" is a different, worse sentence that no reader can undo. A place
//    with no stated `+N` renders as the bare place name, because an unsuffixed name said NOTHING
//    and printing `+0` would be this file inventing a plus-state (phase 1, `tier` is optional).
//
// 2. AN `(Exaltation)` ROW IS NOT A COPY. The client files a socketed exaltation under the NAME OF
//    THE ITEM IT CAME FROM: `Feet-Slot7  Golden Efreeti Boots (Exaltation)` is an exaltation socketed into
//    whatever is on your feet, not a pair of boots. Counting those rows as ownership would tell a
//    player they own an item they consumed to make the exaltation — the owner's own dump has four of
//    them, one of which (Golden Efreeti Boots) he owns in NO other form. So exaltation rows are
//    counted separately and reported as what they are. `heldCountsFromDump` counts them because
//    its question is "how many rows name this"; this file's question is "can you wear one".
//
// 3. "NOT COUNTED" IS NOT "NOT OWNED". The fold inherits `HELD_KEYRING_CATEGORIES`, so an item
//    sitting only on an `Activated` key ring reads as not-owned here — and the exclusion is stated
//    where the join RENDERS, over the player's own file (`uncountedNote`), rather than being left
//    in a module header the player will never see. The roster is not re-decided here and no second
//    one is written: the day `Activated` graduates in `shared/outputs/inventory.ts`, this note
//    stops appearing on its own.
//
// 4. LOOTED-BUT-NOT-IN-THE-DUMP IS ITS OWN ANSWER, AND IT DOES NOT RESTATE THE DUMP'S AGE. The log
//    is a second witness the dump cannot contradict: it says the item passed through your hands.
//    It may have been sold, traded, consumed into an exaltation — or the dump may simply predate
//    it. That last possibility is REAL and it is already answered on screen by the `/outputfile`
//    freshness line (JOS-253/268, `OutputKindLine`), which knows both instants. So the wording
//    here points AT that line and never states an age of its own; two clocks on one surface is how
//    a surface starts disagreeing with itself.

import type { GearRow } from '../../../../shared/planner/gear'
import { scaleGearStat } from '../../../../shared/planner/gearScale'
import { upgradeStateForTier } from '../../../../shared/itemUpgrade'
import { AMPLIFICATION_SOCKET_INDEX } from '../../../../shared/planner/inventorySlots'
import { IN_COLLECTION, ownedNote } from '../../../../shared/owned'
import {
  ownershipForLootName,
  ownershipIndexFrom,
  type OwnershipEntry,
  type OwnershipPlace,
  type OwnershipRow,
  type UncountedKeyRing
} from '../../../../shared/planner/ownership'

// ---- the facts ------------------------------------------------------------------------------

/** One (place, +N) pair the dump states, and how many copies it states there. */
export interface OwnedFact {
  place: OwnershipPlace
  /** the ` +N` the name stated. ABSENT means it stated none — never `+0` (phase 1's rule). */
  tier?: number
  count: number
  /** an EQUIPPED copy sitting in a client cell that names no wiki slot — `Any Slot` / `Held`
   *  (`OwnershipRow.slot === null`). It is worn (its haste is haste you have) but it does not
   *  OCCUPY its native slot, so it must not set that slot's bar (fork report, kaltinril
   *  2026-09-04: a resist shield parked in Any Slot barred the offhand it was not in). */
  wildcard?: true
  /** an EQUIPPED +11 whose Amplification slot holds an exaltation (its `-Slot11` row, `amplifiedLines`): it reads
   *  amplified (itemUpgrade.ts "THE AMPLIFIED +11"; its worn haste, `wornHasteAt`) */
  amplified?: true
}

/** Everything this app can say about one candidate item. */
export interface GearOwnership {
  /** the WEARABLE copies, grouped — exaltation rows are not among them (rule 2) */
  facts: readonly OwnedFact[]
  /** how many `<Item> (Exaltation)` rows the dump names — the exaltation, not the item (rule 2) */
  exaltations: number
  /** the dump names at least one wearable copy */
  owned: boolean
  /** the log says this item was looted at some point this epoch */
  looted: boolean
  /** looted per the log, and the dump names no copy of it — rule 4 */
  lootedNotInDump: boolean
}

/** Nobody's answer: no dump row, no loot line. Shared so every miss is the same object. */
const NOTHING: GearOwnership = {
  facts: [],
  exaltations: 0,
  owned: false,
  looted: false,
  lootedNotInDump: false
}

export type GearOwnershipMap = ReadonlyMap<string, GearOwnership>

/**
 * The order places are read in, and it is the order a player asks in: what is on me, what is on
 * my person, then the three stores, then the keyring, then the token we could not classify.
 */
const PLACE_ORDER: readonly OwnershipPlace[] = [
  'equipped',
  'inventory',
  'bank',
  'sharedBank',
  'personalDepot',
  'collection',
  'keyring',
  'unknown'
]

/** The words for a place. `unknown` is NAMED as unrecognised rather than folded into a neighbour. */
const PLACE_LABEL: Record<OwnershipPlace, string> = {
  equipped: 'Equipped',
  inventory: 'Inventory',
  bank: 'Bank',
  sharedBank: 'Shared bank',
  personalDepot: 'Depot',
  collection: IN_COLLECTION,
  keyring: 'Keyring',
  unknown: 'Unfiled'
}

export function placeLabel(place: OwnershipPlace): string {
  return PLACE_LABEL[place]
}

/**
 * Rows → the (place, +N) facts they state, ordered and deduped. Exaltation rows are EXCLUDED here
 * and counted by `gearOwnershipOf` instead — rule 2.
 *
 * The grouping key joins on `|`, which no member of the closed `OwnershipPlace` union contains.
 * (Not a NUL: this repo has spelled that byte into a source file twice and had to respell it.)
 */
export function ownedFacts(rows: readonly OwnershipRow[], amplified: ReadonlySet<number> = NO_LINES): OwnedFact[] {
  const groups = new Map<string, OwnedFact>()
  for (const row of rows) {
    if (row.exaltation) continue
    const wildcard = row.place === 'equipped' && row.slot === null ? true : undefined
    const amp = amplified.has(row.line) ? true : undefined
    const key = `${row.place}|${row.tier === undefined ? '' : String(row.tier)}|${wildcard === undefined ? '' : 'any'}|${amp === undefined ? '' : 'amp'}`
    const seen = groups.get(key)
    if (seen) seen.count += row.count
    else groups.set(key, factOf(row, wildcard, amp))
  }
  // Place first (the reading order above), then plus-state ascending with "stated nothing" first:
  // the row that says least is the weakest claim and belongs at the front of the sentence.
  return [...groups.values()].sort(
    (a, b) => PLACE_ORDER.indexOf(a.place) - PLACE_ORDER.indexOf(b.place) || (a.tier ?? -1) - (b.tier ?? -1)
  )
}

const NO_LINES: ReadonlySet<number> = new Set()

/** A new fact for the first row of its group. */
function factOf(row: OwnershipRow, wildcard: true | undefined, amplified: true | undefined): OwnedFact {
  const fact: OwnedFact = { place: row.place, count: row.count }
  if (row.tier !== undefined) fact.tier = row.tier
  if (wildcard) fact.wildcard = true
  if (amplified) fact.amplified = true
  return fact
}

/** One key's whole answer, from its dump rows and whether the log ever saw it looted (`amplified`: `amplifiedLines`). */
export function gearOwnershipOf(rows: readonly OwnershipRow[], looted: boolean, amplified: ReadonlySet<number> = NO_LINES): GearOwnership {
  const facts = ownedFacts(rows, amplified)
  return {
    facts,
    // eslint-disable-next-line eqc/no-domain-munging -- JOS-459 cutover ledger item 8: OwnershipRow comes from a corpus still bundled in the renderer (mobs/posky/bosses JSON). Moves behind knowledge queries when that surface cuts over.
    exaltations: rows.reduce((n, r) => n + (r.exaltation ? 1 : 0), 0),
    owned: facts.length > 0,
    looted,
    lootedNotInDump: looted && facts.length === 0
  }
}

/**
 * THE MAP THE TABLE READS, keyed by `row.key`.
 *
 * Both inputs go through `shared/planner/ownership.ts`: the dump half through
 * `ownershipIndexFrom`, and the LOG half through `ownershipForLootName`, which is the surface
 * phase 1 wrote for exactly this — it spells the key with the same `itemTierKey` the index is
 * filed under, so a loot line and a dump row land on one key without this file owning a rule.
 *
 * Built ONCE per (dump, loot history) change, never per keystroke and never per row: ownership
 * moves when the player types `/outputfile inventory` or loots something, and nothing else.
 */
export function gearOwnershipMap(
  entries: readonly OwnershipEntry[],
  lootedNames: Iterable<string>
): GearOwnershipMap {
  const index = ownershipIndexFrom(entries)
  const looted = new Set<string>()
  for (const name of lootedNames) looted.add(ownershipForLootName(index, name).key)

  const amplified = amplifiedLines(entries)
  const out = new Map<string, GearOwnership>()
  for (const [key, rows] of index) out.set(key, gearOwnershipOf(rows, looted.has(key), amplified))
  // A looted key the dump never names has no entry above — and it is the whole point of rule 4.
  for (const key of looted) if (!out.has(key)) out.set(key, gearOwnershipOf([], true))
  return out
}

/** Held ONLY in the collection book (shared/owned.ts): the advice says to take it out first. */
export function collectionOnly(o: GearOwnership): boolean {
  return o.facts.length > 0 && o.facts.every((fact) => fact.place === 'collection')
}

/** Every key held only in the collection book. */
export function collectionOnlyKeys(map: GearOwnershipMap | null): Set<string> {
  const out = new Set<string>()
  for (const [key, o] of map ?? []) if (collectionOnly(o)) out.add(key)
  return out
}

/**
 * One row's answer, or the shared nothing.
 *
 * It takes `{ key }` rather than a whole `GearRow` since JOS-286: a SET CELL asks the same
 * question about an item it holds by key alone (the corpus row may be gone), and the widening
 * keeps that question going through this file instead of tempting a second `map.get` with its own
 * idea of what a miss means.
 */
export function ownershipFor(map: GearOwnershipMap, row: Pick<GearRow, 'key'>): GearOwnership {
  return map.get(row.key) ?? NOTHING
}

// ---- the haste this character wears (fork decision, kaltinril 2026-08-25) ------------------

/** A worn effect's haste, unscaled: a spell does not grow with the item (owner, 2026-12-14; `wornEffect.ts`). */
const wornHaste = (row: GearRow | undefined): number => row?.worn?.stats?.HASTE ?? 0

/**
 * THE BEST HASTE PERCENTAGE ON AN EQUIPPED ROW, or 0 when nothing worn states one — the number
 * the derived scores credit an item's haste only above (`gearScale.GearDerivedOpts.ownedHaste`;
 * worn haste does not stack).
 *
 * EQUIPPED ROWS ONLY. A haste sword in the bank or a bag is worn by nobody, so it counts for
 * nothing here (fork ruling, kaltinril: *haste should only be EQUIPPED items*) — the `place`
 * classification the fold already makes is the whole gate, and the six other places are simply
 * not read. The row is joined to the corpus BY KEY (phase 3's seam) to read its stated HASTE, and
 * that number is scaled to the ` +N` the dump printed (`scaleGearStat`, the flat rule — the same
 * floor `itemUpgrade.ts upgradeStateForTier` takes: the tier its name states, no banked fraction). A worn
 * item the corpus does not know, or one stating no haste line, contributes nothing (law 1).
 * A worn effect's haste counts too (`wornHaste`). A worn +11 whose Amplification slot holds an exaltation (its
 * `-Slot11` socket row, `amplifiedLines`) reads amplified: Belt of the Four Winds +11 is 57%, not 52% (itemUpgrade.ts
 * "HASTE TAKES 10% OF ITS +11 VALUE").
 */
export function equippedHaste(entries: readonly OwnershipEntry[], byKey: ReadonlyMap<string, GearRow>): number {
  const amplified = amplifiedLines(entries)
  let best = 0
  for (const [key, rows] of entries) {
    const item = byKey.get(key)
    if (item?.stats.HASTE === undefined && wornHaste(item) <= 0) continue
    for (const row of rows) {
      if (row.place !== 'equipped') continue
      best = Math.max(best, wornHasteAt(item, row.tier, amplified.has(row.line)))
    }
  }
  return best
}

/**
 * One worn copy's haste: the item's stated HASTE at the copy's ` +N` (the flat rule) and amplification, or its worn
 * effect's (unscaled), the higher. 0 for an item the corpus does not know. `equippedHaste` and the Plan tab's owned
 * haste (`planOwned.ts ownedSide`) both read it, so the two agree (Belt of the Four Winds +11 amplified: 57%).
 */
export function wornHasteAt(item: GearRow | undefined, tier: number | undefined, amplified: boolean): number {
  const fixed = item?.notUpgradeable === true
  const haste = item?.stats.HASTE
  const scaled = haste === undefined ? 0 : scaleGearStat('HASTE', haste, upgradeStateForTier(fixed ? 0 : tier, !fixed && amplified))
  return Math.max(scaled, wornHaste(item))
}

/**
 * The dump lines of the EQUIPPED items whose Amplification slot holds an exaltation: an exaltation row at
 * `<location>-Slot11` (inventorySlots.ts `AMPLIFICATION_SOCKET_INDEX`) belongs to the nearest equipped row above it at
 * `<location>` (two worn rings share one location; the dump prints a socket under its item). Empty slots are no row.
 */
export function amplifiedLines(entries: readonly OwnershipEntry[]): Set<number> {
  const suffix = `-Slot${String(AMPLIFICATION_SOCKET_INDEX)}`
  const all: OwnershipRow[] = []
  for (const [, rows] of entries) all.push(...rows)
  const out = new Set<number>()
  for (const socket of all) {
    if (!socket.exaltation || socket.containment !== 'socket' || !socket.location.endsWith(suffix)) continue
    const host = socket.location.slice(0, -suffix.length)
    let parent: OwnershipRow | undefined
    for (const r of all) if (r.place === 'equipped' && r.location === host && r.line < socket.line && (parent === undefined || r.line > parent.line)) parent = r
    if (parent !== undefined) out.add(parent.line)
  }
  return out
}

// ---- the words ------------------------------------------------------------------------------

/** `Bank +2`, or `Bank` when the name stated no plus, or `Keyring +1 x2` for two of them. */
export function factText(fact: OwnedFact): string {
  const tier = fact.tier === undefined ? '' : ` +${String(fact.tier)}`
  const many = fact.count > 1 ? ` x${String(fact.count)}` : ''
  return `${placeLabel(fact.place)}${tier}${many}`
}

/**
 * THE CELL. `Equipped +5`, `Equipped · Bank +2`, `Exaltation only`, `Looted`, or nothing at all.
 *
 * The precedence is the strength of the claim: a copy you can wear beats an exaltation made from one,
 * which beats a line in the log. An empty string is a row the app knows nothing about — which is
 * most of a 6,814-row corpus, and a blank cell is what "nothing to say" looks like (the same rule
 * `statText` applies to an absent stat).
 */
export function ownedCellText(o: GearOwnership): string {
  if (o.facts.length > 0) return o.facts.map(factText).join(' · ')
  if (o.exaltations > 0) return 'Exaltation only'
  if (o.looted) return 'Looted'
  return ''
}

/**
 * The full sentence, as the cell's native `title` (no MUI Tooltip anywhere in this table — JOS-143).
 *
 * The looted arm says WHY it might be missing and points at the `/outputfile` line for the age
 * rather than restating one (rule 4). `''` for a row with nothing to say, so no empty tooltip
 * appears on five thousand rows.
 */
export function ownedCellTitle(o: GearOwnership): string {
  const parts: string[] = []
  const book = o.facts.filter((f) => f.place === 'collection')
  const dumped = o.facts.filter((f) => f.place !== 'collection')
  if (dumped.length > 0) {
    parts.push(`Your dump names ${dumped.map(factText).join(', ')}. Each +N is its own copy, never a total.`)
  }
  // A piece in the collection book (shared/owned.ts): owned though the dump never names it, and how to use it.
  if (book.length > 0) parts.push(ownedNote('collection')?.why ?? '')
  if (o.exaltations > 0) {
    parts.push(
      o.exaltations === 1
        ? 'One (Exaltation) row names this item - that is the exaltation socketed into something, not a copy you can wear.'
        : `${String(o.exaltations)} (Exaltation) rows name this item - those are exaltations socketed into other items, not copies you can wear.`
    )
  }
  if (o.lootedNotInDump) {
    parts.push(
      'The log says you looted this and your dump names no copy: sold, traded, consumed into an exaltation - or the dump was written before you looted it. The line above says when it was written and when this app read it.'
    )
  } else if (o.looted && o.facts.length > 0) {
    parts.push('The log also saw you loot it.')
  }
  return parts.join(' ')
}

// ---- the exclusion (rule 3) -----------------------------------------------------------------

/**
 * The Activated sentence, said over the PLAYER'S OWN FILE — `null` when their dump has no rows in
 * an uncounted category, which is the common case and deserves no chrome at all.
 *
 * It never names a category this app decided to exclude in the abstract: the list arrives from the
 * fold, which read their dump, so the count is theirs and the wording can be specific.
 */
export function uncountedNote(uncounted: readonly UncountedKeyRing[]): string | null {
  if (uncounted.length === 0) return null
  const parts = uncounted.map((u) => `${String(u.rows)} on ${u.category}`)
  return `Not counted: ${parts.join(', ')}. Those key rings are left out until a dump proves whether they hold copies or receipts - so an item only there reads as not owned here, which is not the same as you not having it.`
}
