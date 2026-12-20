// shared/quests/questEvidence.ts — the log's and the dumps' evidence for the Quests tab, folded into
// `QuestEvidence` (types.ts). Pure: the renderer hook (features/quests/useQuestEvidence.ts) feeds it
// what the app already folds and the graph logic reads the result.
//
// Held numbers start from the Sky tab's own reconcile (features/inventory/reconcile.ts rows), which
// subtracts destroys, auto-sold loot and PLANE OF SKY turn-ins only. Every other hand-in the log
// proved is taken off here (`heldAfterHandIns`), minus what the Sky ledger already took, so nothing
// is subtracted twice. A Sky item therefore reads the same in both tabs; a quest item handed in
// elsewhere stops reading held.
//
// SALES TO A MERCHANT (plan D31) come off too (`sales`): the launch's sale lines that main books
// (questLootLines.ts), all of them under the loot witness, those after the export under the dump
// witness. Before them an item sold away still read held. The ledger is the launch's only, so a sale
// from before a restart is still not seen until the next inventory export.

import type { LootEvent, TurnInEvent } from '../types'
import type { ConsiderFaction } from '../considerFaction'
import { mobKey } from '../mobKey'
import { isAcquisition } from '../lootDisposition'
import { factionNameKey } from '../outputs/factions'
import type { QuestCon, QuestCorpseEvidence, QuestEvidence, QuestHandInEvidence, QuestInventoryExport, QuestKillEvidence, QuestLootEvidence } from './types'
import type { CraftingSnap } from '../crafting'
import { otherAcquiredFrom, type ArrivalRoads } from './questEverAcquired'

interface Counted {
  item: string
  count: number
}

/** The repo's counting key (renderer/lib/itemName.ts `itemCountKey`), passed in: shared cannot import the renderer. */
export type ItemKey = (name: string) => string

/**
 * The Quests tab's join key between a quest's item name (the wiki's spelling) and the game's (log,
 * inventory export): `itemCountKey`'s rule (a trailing ` +N` off, lower case) with the spelling the two
 * write differently folded away: quotes (` ' ’ ´) dropped, `-` `,` `.` read as spaces, spaces
 * collapsed (owner, 2026-12-03: the bank's "Torn, Frost-Covered Book" did not count for the wiki's
 * "Torn, Frost covered book"; the engine's gaps fold, `gaps_keys.rs loose_key`, reads names the same
 * way). Used only inside the Quests tab and never stored: the Sky reconcile, the hand-set counts and
 * the turn-in ledger keep `itemCountKey`, and the evidence is re-keyed here (`heldFromRows` `fold`).
 * Measured 2026-12-03: no two distinct items share a key (`items.json`'s 20 shared keys are each one
 * item's two page spellings; the owner's 2,952 game spellings share none).
 *
 * A scroll's `Spell: ` / `Song: ` is folded away too (2026-12-04, the epic keep list): pages write
 * the scroll by its spell's name ("Give ... the Resurrection spell scroll", "1 Gather Shadows scroll"),
 * the game and the inventory as `Spell: Resurrection`. Measured over `items.json`'s 11,877 item pages:
 * the fold joins no two distinct items (no page is named both `X` and `Spell: X`). A leading a / an /
 * the is NOT folded here: 22 page pairs are distinct items (`A Ruby` and `Ruby`, `A note` and `Note`);
 * the pack's own resolution (`QuestItemInfo.page`, `questItemAliases`) answers those per name.
 */
export function questCountKey(name: string): string {
  return name
    .replace(/ \+\d+$/, '')
    .toLowerCase()
    .replace(/^(?:spell|song):\s*/, '')
    .replace(/[`'’´]/g, '')
    .replace(/[-,.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** `given` minus `back`, per item key; falls back to `items` (one each) on a row folded before `given` existed. */
function netGiven(t: TurnInEvent, itemCountKey: ItemKey): Map<string, { item: string; count: number }> {
  const out = new Map<string, Counted>()
  const add = (item: string, count: number): void => {
    const k = itemCountKey(item)
    const prev = out.get(k)
    out.set(k, { item: prev?.item ?? item, count: (prev?.count ?? 0) + count })
  }
  if (t.given) {
    for (const g of t.given) add(g.item, g.count)
    for (const b of t.back ?? []) add(b.item, -b.count)
  } else {
    for (const i of t.items) add(i, 1)
  }
  return out
}

/** One entry per item really handed over in each trade (items the NPC handed back are netted out). */
export function handInsFrom(turnIns: readonly TurnInEvent[], itemCountKey: ItemKey): QuestHandInEvidence[] {
  const out: QuestHandInEvidence[] = []
  for (const t of turnIns) {
    const npc = t.npc.trim().toLowerCase()
    const factions = t.factions !== undefined && t.factions.length > 0 ? { factions: t.factions } : {}
    for (const { item, count } of netGiven(t, itemCountKey).values()) {
      if (count > 0) out.push({ ts: t.ts, npc, item, count, ...factions })
    }
  }
  return out
}

/** The newest loot of each item, by counting key, and how many the log ever shows looted (stacks counted: the side
 *  panel's "Looted 3 times", questEverAcquired.ts, owner 2026-12-06). A sold line still proves it was looted; a destroy
 *  row (`You successfully destroyed N X.`) is the item leaving the bags, not a loot, so it is skipped (lootDisposition.ts,
 *  answer 2; review of 0.1.66). */
export function lootedFrom(loot: readonly LootEvent[], itemCountKey: ItemKey): Record<string, QuestLootEvidence> {
  const out: Record<string, QuestLootEvidence> = {}
  for (const e of loot) {
    if (!isAcquisition(e)) continue
    const k = itemCountKey(e.item)
    const prev = out[k]
    const count = (prev?.count ?? 0) + Math.max(1, e.count ?? 1)
    if (prev !== undefined && prev.ts >= e.ts) {
      prev.count = count
      continue
    }
    out[k] = { ts: e.ts, count, ...(e.source ? { source: e.source } : {}), ...(e.zone ? { zone: e.zone } : {}) }
  }
  return out
}

/** The newest arrival per item key by any road but loot (bought, crafted, given, received: questEverAcquired.ts
 *  `otherAcquiredFrom`, the side panel's own fold): with the loot, when the log last shows the item received. */
export function arrivedFrom(crafting: CraftingSnap | null | undefined, arrivals: ArrivalRoads | null | undefined, key: ItemKey): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, roads] of Object.entries(otherAcquiredFrom(crafting, arrivals, key))) {
    out[k] = Math.max(...Object.values(roads).map((r) => r.ts))
  }
  return out
}

/** A loot `source` that names no corpse: a Dungeon Crawl pays from its Reward Chest (world.rs `item_and_source`). */
const NOT_A_CORPSE = new Set(['reward chest'])

/**
 * The newest loot from each NPC's corpse, by `mobKey` (owner 2026-12-05: "it should show i looted stuff
 * from the corpse.. only way i can do that is if i was in the group that killed the guy"). The engine's
 * loot rows name the corpse (`--You have looted a X from <NPC>'s corpse.--`), so this reads no new line.
 * Sold and stored lines still name the corpse they came from.
 */
export function corpsesFrom(loot: readonly LootEvent[]): Record<string, QuestCorpseEvidence> {
  const out: Record<string, QuestCorpseEvidence> = {}
  for (const e of loot) {
    if (!e.source) continue
    const k = mobKey(e.source)
    if (k === '' || NOT_A_CORPSE.has(k)) continue
    const prev = out[k]
    if (prev !== undefined && prev.ts >= e.ts) continue
    out[k] = { ts: e.ts, npc: e.source, item: e.item, ...(e.zone ? { zone: e.zone } : {}) }
  }
  return out
}

/** The progression snapshot's credited-kill columns (shared/progressionTypes.ts), aligned with `killTs`. */
export interface CreditedKillColumns {
  killTs: readonly number[]
  killCredit: readonly number[]
  killName?: readonly number[]
  killNames?: readonly string[]
}

/**
 * The newest credited kill of each NPC, by `mobKey`: the progression module's own credit (your killing
 * blow, or a bound pet's: progression.rs `on_death`), the kills the Leveling tab counts and the drop
 * upload sends (dropObs/killRows.ts). One rule for "your kill"; nothing here binds a pet. A kill folded
 * before names were kept (-1) names no NPC.
 */
export function creditedKillsFrom(c: CreditedKillColumns): Record<string, QuestKillEvidence> {
  const out: Record<string, QuestKillEvidence> = {}
  const names = c.killNames ?? []
  const nameAt = c.killName ?? []
  for (let i = 0; i < c.killTs.length; i++) {
    const npc = names[nameAt[i] ?? -1]
    if (npc === undefined || npc === '') continue
    const k = mobKey(npc)
    const ts = c.killTs[i]
    const prev = out[k]
    if (prev !== undefined && prev.ts >= ts) continue
    out[k] = { ts, npc, pet: c.killCredit[i] === 1 }
  }
  return out
}

/** The reconcile row fields this module reads (a structural slice of `InventoryRow`). */
export interface HeldRow {
  key: string
  log: number
  inv: number
  net: number
  /** what the Sky ledger's turn-ins already took off this row (`InventoryRow.consumed`) */
  consumed?: number
  /** the number is the currency ledger's, which already took every hand-in off (`InventoryRow.ledger`) */
  ledger?: boolean
  /** how many of `net` the log credited after the export (`InventoryRow.sinceExport`, owner 2026-12-06) */
  sinceExport?: number
}

/** The hand-ins the log holds, for taking off what the Sky ledger did not already discount. */
export interface HeldHandIns {
  handIns: readonly QuestHandInEvidence[]
  itemKey: ItemKey
  /** the count source already subtracts every hand-over (`handins`): nothing more to take */
  counted?: boolean
  /** when the inventory dump was generated; hand-ins before it are already in the dump */
  dumpAt?: number
  /** items sold to a merchant this launch (plan D31): taken off under every count source */
  sales?: readonly { item: string; count: number; ts: number }[]
  /** the key the result is filed under (`questCountKey`): rows it joins are summed; each row's
   *  hand-ins and sales still match by `itemKey`, the row's own */
  fold?: ItemKey
}

interface Totals {
  all: Map<string, number>
  after: Map<string, number>
}

/** Counts per item key: all of them, and those after the dump. */
function totalsOf(rows: readonly { item: string; count: number; ts: number }[], itemKey: ItemKey, dumpAt: number | undefined): Totals {
  const all = new Map<string, number>()
  const after = new Map<string, number>()
  for (const h of rows) {
    const k = itemKey(h.item)
    all.set(k, (all.get(k) ?? 0) + h.count)
    if (dumpAt !== undefined && h.ts > dumpAt) after.set(k, (after.get(k) ?? 0) + h.count)
  }
  return { all, after }
}

/**
 * One row's count after the hand-ins the Sky ledger did not discount (it subtracts only Plane of Sky
 * turn-ins). The loot witness owes every such hand-in; the dump witness owes only those after it was
 * written, so a dump newer than a hand-in stands as it is. Never more than the reconcile's own `net`.
 */
export function heldAfterHandIns(
  r: HeldRow,
  from: 'loot' | 'inventory',
  given: { all: number; after: number; counted: boolean; dumpKnown: boolean; soldAll?: number; soldAfter?: number }
): number {
  const sky = r.consumed ?? 0
  const soldAll = given.soldAll ?? 0
  const soldAfter = given.soldAfter ?? 0
  const afterDump = Math.max(0, given.after - sky)
  if (from === 'inventory') return Math.max(0, r.net - afterDump - soldAfter)
  const fromLoot = (given.counted ? r.net : r.net - Math.max(0, given.all - sky)) - soldAll
  const fromDump = given.dumpKnown && r.inv > 0 ? r.inv - afterDump - soldAfter : 0
  return Math.max(0, Math.min(r.net, Math.max(fromLoot, fromDump)))
}

const NO_TOTALS: Totals = { all: new Map(), after: new Map() }

/** One row's hand-in and sale counts, as `heldAfterHandIns` takes them. */
function rowGiven(key: string, given: Totals, sold: Totals, dumpAt: number | undefined): { all: number; after: number; soldAll: number; soldAfter: number } {
  const soldAll = sold.all.get(key) ?? 0
  // with no dump date, every sale this launch is after whatever the dump holds
  const soldAfter = dumpAt === undefined ? soldAll : (sold.after.get(key) ?? 0)
  return { all: given.all.get(key) ?? 0, after: given.after.get(key) ?? 0, soldAll, soldAfter }
}

/** One row's count filed under `key`; two spellings joined sum, and the log stands behind the sum when it stands behind either. */
function fileHeld(out: HeldOut, key: string, net: number, from: 'loot' | 'inventory'): void {
  out.held[key] = (out.held[key] ?? 0) + net
  out.heldFrom[key] = out.heldFrom[key] === 'loot' ? 'loot' : from
}

interface HeldOut {
  held: Record<string, number>
  heldFrom: Record<string, 'loot' | 'inventory'>
}

const asIs: ItemKey = (k) => k

/** The hand-ins' and sales' totals per row key, and the key the result is filed under. */
function handTotals(hand: HeldHandIns | undefined): { given: Totals; sold: Totals; counted: boolean; dumpAt: number | undefined; fold: ItemKey } {
  if (hand === undefined) return { given: NO_TOTALS, sold: NO_TOTALS, counted: false, dumpAt: undefined, fold: asIs }
  return {
    given: totalsOf(hand.handIns, hand.itemKey, hand.dumpAt),
    sold: hand.sales ? totalsOf(hand.sales, hand.itemKey, hand.dumpAt) : NO_TOTALS,
    counted: hand.counted === true,
    dumpAt: hand.dumpAt,
    fold: hand.fold ?? asIs
  }
}

/**
 * Held counts from the Sky tab's reconcile rows, less the hand-ins it does not see (`heldAfterHandIns`).
 * `from` says which witness stands behind it: the inventory dump when the count source reads the
 * dump and the dump holds at least what the log does (or, `'only'`, the export alone: the default
 * since 2026-12-06), otherwise the loot history.
 */
export function heldFromRows(
  rows: readonly HeldRow[],
  readsDump: boolean | 'only',
  hand?: HeldHandIns
): HeldOut {
  const out: HeldOut = { held: {}, heldFrom: {} }
  const h = handTotals(hand)
  const dumpKnown = readsDump !== false && h.dumpAt !== undefined
  for (const r of rows) {
    // export only: a row the log credited after the export (tracking between exports, 2026-12-06) is still the export
    // witness's own count, so it owes only the hand-ins and sales after the export, never the older ones
    const since = readsDump === 'only' && (r.sinceExport ?? 0) > 0
    const from = since || (readsDump !== false && r.inv > 0 && (readsDump === 'only' || r.inv >= r.log)) ? 'inventory' : 'loot'
    const net = heldAfterHandIns(r, from, { ...rowGiven(r.key, h.given, h.sold, h.dumpAt), counted: h.counted || r.ledger === true, dumpKnown })
    if (net > 0) fileHeld(out, h.fold(r.key), net, from)
  }
  return out
}

const STANDING_WORD: Record<ConsiderFaction, string> = {
  ally: 'Ally',
  warmly: 'Warmly',
  kindly: 'Kindly',
  amiably: 'Amiable',
  indifferent: 'Indifferent',
  apprehensive: 'Apprehensive',
  dubious: 'Dubious',
  threatening: 'Threatening',
  scowls: 'Scowls'
}

/** The gate word for a /con rung, the words `QuestFactionGate.standing` uses. */
export function standingWord(tier: ConsiderFaction): string {
  return STANDING_WORD[tier]
}

/** Faction rows (name + the rung the Factions tab resolved) to `QuestEvidence.standings`, keyed by `factionNameKey`. */
export function standingsFrom(rows: readonly { name: string; tier: ConsiderFaction }[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const r of rows) out[factionNameKey(r.name)] = standingWord(r.tier)
  return out
}

/** The stored record of the last inventory export (a structural slice of `InventorySource`). */
export interface InventoryExportInfo {
  loadedAt?: string
  generatedAt?: number
  storagesCovered?: readonly string[]
}

/**
 * The export as the Quests tab says it (plan D25): its own count per item key (the reconcile rows'
 * `inv`), its date (when the game wrote it, else the file's time) and whether it saw the bank. Undefined
 * when no export is loaded, so the page can say so once. `counted` is `'only'` when the count source
 * reads the export alone (the default since 2026-12-06).
 */
export function inventoryExportFrom(rows: readonly Pick<HeldRow, 'key' | 'inv'>[], info: InventoryExportInfo | undefined, counted: boolean | 'only', fold?: ItemKey): QuestInventoryExport | undefined {
  if (info === undefined) return undefined
  const counts: Record<string, number> = {}
  for (const r of rows) {
    if (r.inv <= 0) continue
    const key = fold ? fold(r.key) : r.key
    counts[key] = (counts[key] ?? 0) + r.inv
  }
  const file = info.loadedAt === undefined ? Number.NaN : Date.parse(info.loadedAt)
  const at = info.generatedAt ?? (Number.isFinite(file) ? file : undefined)
  const bank = info.storagesCovered === undefined ? {} : { bank: info.storagesCovered.includes('bank') }
  return { counted: counted !== false, ...(counted === 'only' ? { only: true } : {}), counts, ...(at === undefined ? {} : { at }), ...bank }
}

export interface QuestEvidenceInput {
  held: Record<string, number>
  heldFrom?: Record<string, 'loot' | 'inventory'>
  turnIns: readonly TurnInEvent[]
  /** `handInsFrom(turnIns)` already folded, when the caller holds it (so a rebuild keeps its identity) */
  handIns?: QuestHandInEvidence[]
  loot: readonly LootEvent[]
  /** `arrivedFrom(crafting, progression)` (the caller keeps it while those columns stand still) */
  arrived?: Record<string, number>
  standings: Record<string, string>
  standingPoints?: Record<string, number>
  cons?: Record<string, QuestCon>
  /** `creditedKillsFrom` already folded (the caller keeps it while the kill columns stand still) */
  kills?: Record<string, QuestKillEvidence>
  itemKey: ItemKey
  inventory?: QuestInventoryExport
  /** the engine's `questReads` rows: each time the log showed a read item's text (shared/questReads.ts) */
  reads?: QuestEvidence['reads']
  /** the engine's `npcTalk` rows: each NPC line that answered the player's say (shared/npcTalk.ts) */
  talks?: QuestEvidence['talks']
  /** the engine's `hails` rows: each NPC the player hailed (shared/hails.ts) */
  hails?: QuestEvidence['hails']
}

export function buildQuestEvidence(x: QuestEvidenceInput): QuestEvidence {
  return {
    held: x.held,
    ...(x.heldFrom ? { heldFrom: x.heldFrom } : {}),
    handIns: x.handIns ?? handInsFrom(x.turnIns, x.itemKey),
    looted: lootedFrom(x.loot, x.itemKey),
    ...(x.arrived === undefined ? {} : { arrived: x.arrived }),
    corpses: corpsesFrom(x.loot),
    standings: x.standings,
    ...(x.standingPoints === undefined ? {} : { standingPoints: x.standingPoints }),
    ...(x.cons === undefined ? {} : { cons: x.cons }),
    ...(x.kills === undefined ? {} : { kills: x.kills }),
    ...(x.inventory === undefined ? {} : { inventory: x.inventory }),
    ...(x.reads === undefined ? {} : { reads: x.reads }),
    ...(x.talks === undefined ? {} : { talks: x.talks }),
    ...(x.hails === undefined ? {} : { hails: x.hails })
  }
}
