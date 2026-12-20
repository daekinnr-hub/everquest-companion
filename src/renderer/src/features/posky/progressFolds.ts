// posky/progressFolds.ts — the progress model's folds, one answer per window (efficiency review
// 2026-12-03, #5). Split out of useProgress.ts at its file ceiling (split, never ratchet): the held-item
// fold and reconcile (`heldItemsOf`), the turn-in ledger's numbers (`turnInLedgerOf`) and the hand
// statements in force (`itemOverridesOf`). None of them is a hook, so the Quests evidence can ask them
// outside a render (quests/questEvidenceStore.ts) and still share the Sky and Loot tabs' answers.

import type { CountSource, ItemCountOverride, LootEvent, ProgressState, TurnInEvent, TurnInSnap } from '@shared/types'
import { getPoskyData } from '../../data'
import { itemCountKey, normalizeItemName } from '../../lib/itemName'
import { kept, type Kept } from '../../lib/kept'
import {
  computeDestroyedAfter,
  computeDestroyedAfterPerKey,
  computeHeldCounts,
  computeHeldCountsAfter,
  computeHeldCountsAfterPerKey,
  computeLastLootedAt,
  computeLogOnlyCounts,
  type LogOnlyCounts
} from './heldCounts'
import { reconcile, type InventoryRow } from '../inventory/reconcile'
import { rebaselineInstant } from '../inventory/countSource'
import { countTurnIns, settleRefusals } from './turnInCelebration'
// Relative value imports, per the repo's node-tested-module rule (useProgress.ts says why).
import { rejectedTurnIns, resolveTurnIns, withoutRejected, type QuestTurnIns, type TurnInInstants } from '../../../../shared/questTurnIns'
import { itemOverrideInstants, itemOverridesByKey, sanitizeItemOverrides } from '../../../../shared/itemOverrides'
import { currencyHeld, currencyLedger, isCurrencyWindowItem, withoutSilentCurrency, type CurrencyLedgerEntry } from '../../../../shared/currencyLedger'
import { acquiredCountsAfter } from '../../../../shared/outputs/heldExport'
import type { CraftingSnap } from '../../../../shared/crafting'
import type { ArrivalColumns } from '../../../../shared/currencyWindow'

const EMPTY_TRADES: TurnInEvent[] = []

const posky = getPoskyData()

/**
 * Display names keyed by the SAME normalized counting key logCounts uses, so the
 * reconcile rows (keyed by counting key) resolve a name. We prefer the BASE
 * (un-suffixed) display when we've seen it, so a `Sphinx Claw` + `Sphinx Claw +1`
 * pool reads as "Sphinx Claw" (the quest item), not the variant.
 *
 * A DESTROY ROW IS A NAME LIKE ANY OTHER (JOS-401, the census). This map is about SPELLING, not
 * about holdings — `You successfully destroyed 1 Efreeti Belt.` carries the game's own capitals
 * for that item exactly as a loot line does, which is the only thing being read here.
 */
function deriveLootNames(lootHistory: LootEvent[]): Record<string, string> {
  const m: Record<string, string> = {}
  for (const e of lootHistory) {
    const k = itemCountKey(e.item)
    const base = normalizeItemName(e.item)
    // First writer wins, but a base (un-suffixed) name upgrades a variant one.
    if (m[k] === undefined || (m[k] !== base && base === e.item)) m[k] = base
  }
  return m
}

/** What the held-item fold hands back: the reconciled counts, the table rows, and recency. */
export interface HeldItems {
  net: Record<string, number>
  inventoryRows: InventoryRow[]
  lastLootedAt: Record<string, number>
  /** the currency ledger (Wind Runes; shared/currencyLedger.ts), the one fold the Inventory tab's Currencies read too */
  currency: Readonly<Record<string, CurrencyLedgerEntry>>
}

// ONE ANSWER PER WINDOW (efficiency review 2026-12-03, #5): the folds below and the turn-in ledger's
// derivations were `useMemo`s, so every reader (the Sky and Loot tabs, the Quests tab, its overlay
// feed, the quest item warning) folded the whole loot ledger again on every loot push. They are
// module-scope slots now (lib/kept.ts), keyed on exactly the old dependency lists: the inputs are
// the window's shared snapshots (the loot module, the held progress, the one count source), so the
// first reader of a push computes and every other reader takes the same objects.
const NO_COUNTS: Record<string, number> = {}

/** Two count maps summed; the first as it is when the second is empty (so a kept slot downstream still hits). */
function addCounts(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const keys = Object.keys(b)
  if (keys.length === 0) return a
  const out = { ...a }
  for (const k of keys) out[k] = (out[k] ?? 0) + (b[k] ?? 0)
  return out
}

const HELD = {
  logCounts: { last: null } as Kept<Record<string, number>>,
  logOnly: { last: null } as Kept<LogOnlyCounts | undefined>,
  lootNames: { last: null } as Kept<Record<string, string>>,
  lastLootedAt: { last: null } as Kept<Record<string, number>>,
  sinceRebaseline: { last: null } as Kept<Record<string, number>>,
  acquiredSince: { last: null } as Kept<Record<string, number>>,
  sinceAll: { last: null } as Kept<Record<string, number>>,
  sinceOverride: { last: null } as Kept<Record<string, number>>,
  destroyedSinceDump: { last: null } as Kept<Record<string, number>>,
  destroyedSinceOverride: { last: null } as Kept<Record<string, number>>,
  currency: { last: null } as Kept<Record<string, CurrencyLedgerEntry>>,
  currencyHeld: { last: null } as Kept<Record<string, number>>,
  counted: { last: null } as Kept<LootEvent[]>,
  reconcile: { last: null } as Kept<ReturnType<typeof reconcile>>
}

/**
 * Everything derived from the loot ledger plus the loaded dump — the three folds and the
 * reconcile, kept together because they are one derivation and split out of `useProgress`
 * because that hook was at its factoring ceiling.
 *
 * The disposition → held-vs-gone rule lives in computeHeldCounts (heldCounts.ts, the ONE place
 * counts derive — Tasks #40/#47): sold and combined rows are excluded, everything else
 * (kept/currency/hoard/depot) counts, stacked loots count their stack size. Turn-in subtraction
 * downstream (reconcile) operates on these held counts, so excluding sold there also keeps it
 * from ever subtracting an item that was never held.
 *
 * THE HELD-COUNT FOLD IS NOT WINDOWED BY THE DUMP (JOS-141). JOS-128 folded a SECOND held-count map
 * here, narrowed to loot after `inventorySource.generatedAt`, because a dump load reset the model
 * and the log accumulated from that instant. The owner reverted that after field-testing: a dump
 * only covers what was open when it was written, so the reset was eating banked Sky items. The fold
 * is the all-time one again, and the combination rule (reconcile.ts) is fully additive.
 *
 * WHAT THE DUMP'S INSTANT DOES WINDOW is the two DISCOUNTS reconcile applies to the dump witness
 * itself — the destroys recorded after it (JOS-401) and the turn-ins recorded after it (JOS-403) —
 * and, since JOS-409, the one CREDIT that balances them under `both`: the loot recorded after it.
 * All three are zero without an instant to date the dump, and none of them touches the all-time
 * baseline the reverted ticket was about — `computeHeldCounts` above is still the whole log.
 *
 * THE CREDIT IS NOT A SECOND FOLD: it is `lootSinceRebaseline`, the JOS-186 fold that has been here
 * since the fourth source shipped, asked for under one more mode. The turn-in discount needs no fold
 * at all — `detectedTurnIns` is already the ledger's own list and reconcile windows it.
 *
 * NOT A HOOK: every fold is a window-wide slot (HELD above), so the Quests evidence can ask it from
 * outside a render (quests/questEvidenceStore.ts) and still share the Sky tab's answer.
 */
export function heldItemsOf(x: {
  lootHistory: LootEvent[]
  progress: ProgressState | null
  countSource: CountSource
  turnIns: QuestTurnIns
  /**
   * THE LOG'S OWN TURN-IN INSTANTS (JOS-409) — the subset of `turnIns.instants` that came off a
   * line the game printed, rather than off a click on the hand counter. Only these may window the
   * DUMP; reconcile.ts's `detectedTurnInInstants` argues why, and `useTurnInLedger` is where the
   * two provenances part.
   */
  detectedTurnIns: TurnInInstants
  /** the hand statements in force, already sanitized (JOS-186) */
  overrides: ItemCountOverride[]
  /** every completed trade the log shows, for the `handins` count (fork issue #2) */
  trades: readonly TurnInEvent[]
  /** the crafting module and progression's arrival columns: what reached the bags with no loot line, counted after
   *  the export under `inventory` (tracking between exports, owner 2026-12-06). Absent: loot alone. */
  acquired?: { crafting: CraftingSnap | null | undefined; arrivals: ArrivalColumns | null | undefined }
}): HeldItems {
  const { progress, countSource, turnIns, detectedTurnIns, overrides, trades } = x
  // NO HELD COUNT READS A SILENTLY SPENT CURRENCY'S LOOT (owner, 2026-12-06): motes and fragments go into spell and
  // gear upgrades without a log line, so their loot rows are dropped here for every count source and they read the
  // export (which never holds them) or a screen read. The drop recency below still sees every row.
  const lootHistory = kept(HELD.counted, [x.lootHistory], () => withoutSilentCurrency(x.lootHistory))
  const logCounts = kept(HELD.logCounts, [lootHistory], () => computeHeldCounts(lootHistory))
  const logOnly = kept(HELD.logOnly, [countSource, lootHistory, trades], () =>
    countSource === 'handins' ? computeLogOnlyCounts(lootHistory, trades) : undefined
  )
  const lootNames = kept(HELD.lootNames, [lootHistory], () => deriveLootNames(lootHistory))
  // Per-item drop recency, same counting key as the held counts — the whole plumbing the
  // "most recent drop" sort needs, folded from the loot history that is already here.
  const lastLootedAt = kept(HELD.lastLootedAt, [x.lootHistory], () => computeLastLootedAt(x.lootHistory))
  // THE TWO FORWARD WINDOWS (JOS-186). Each is the same loot fold over fewer rows: what has
  // dropped since the dump was generated, and what has dropped since each hand statement was made.
  //
  // `rebaselineAt` ITSELF IS COMPUTED UNDER EVERY SOURCE and passed unconditionally — it is the
  // DUMP'S instant, and reconcile reads it for the two discounts every dump-reading source owes
  // (JOS-401's destroys, JOS-403's turn-ins), not only for the rebaseline baseline it was named
  // after.
  //
  // AND THE LOOT FOLD IS NO LONGER GATED TO `rebaseline` (JOS-409). `both` reads it too, because
  // its dump witness now earns in the same window it pays in — reconcile.ts carries the whole
  // argument and the rune report behind it. The gate SHRANK rather than vanished: `inventory` is
  // "as dumped" on its own label and `log` never opens the file, so neither pays for this pass, and
  // neither does an install whose dump cannot be dated.
  const rebaselineAt = rebaselineInstant(progress?.inventorySource)
  // `inventory` too, for its currency-tab rows only (reconcile.ts `witnessesFor`, 2026-12-06)
  const readsDumpForward = countSource === 'rebaseline' || countSource === 'both' || countSource === 'inventory'
  const lootSince = kept(HELD.sinceRebaseline, [lootHistory, readsDumpForward, rebaselineAt], () =>
    readsDumpForward && rebaselineAt !== null ? computeHeldCountsAfter(lootHistory, rebaselineAt) : {}
  )
  // TRACKING BETWEEN EXPORTS (owner, 2026-12-06: "it should attempt to track from inventory export to next one"): under
  // `inventory` what arrived with no loot line after the export (given, placed, parcel, bought, made) adds too.
  const crafting = x.acquired?.crafting
  const arrivals = x.acquired?.arrivals
  // kept on the arrival COLUMNS, not the snapshot: a clock tick copies the snapshot but not its columns
  const acquiredSince = kept(HELD.acquiredSince, [countSource, crafting, arrivals?.gotTs, arrivals?.gotItem, arrivals?.gotCount, rebaselineAt], () =>
    countSource === 'inventory' ? acquiredCountsAfter({ snap: crafting, arrivals, at: rebaselineAt, key: itemCountKey, skip: isCurrencyWindowItem }) : NO_COUNTS
  )
  const lootSinceRebaseline = kept(HELD.sinceAll, [lootSince, acquiredSince], () => addCounts(lootSince, acquiredSince))
  const lootSinceOverride = kept(HELD.sinceOverride, [lootHistory, overrides], () =>
    computeHeldCountsAfterPerKey(lootHistory, itemOverrideInstants(overrides))
  )
  // THE DESTROY DISCOUNTS (JOS-401) — what the log says left your bags after each witness spoke.
  // The dump one is computed under EVERY count source, not only `rebaseline`: 'inventory' and
  // 'both' read the file as a witness too, and it is exactly as stale. Undatable dump ⇒ no window
  // ⇒ no discount, which is the same degradation `rebaseline` makes rather than a guessed instant.
  const destroyedSinceDump = kept(HELD.destroyedSinceDump, [lootHistory, rebaselineAt], () =>
    rebaselineAt === null ? {} : computeDestroyedAfter(lootHistory, rebaselineAt)
  )
  const destroyedSinceOverride = kept(HELD.destroyedSinceOverride, [lootHistory, overrides], () =>
    computeDestroyedAfterPerKey(lootHistory, itemOverrideInstants(overrides))
  )
  // THE CURRENCY LEDGER (owner, 2026-12-06: "LEDGER counted (INCOMING vs OUTGOING)"): loot in, completed trades and
  // destroys out (Wind Runes; never motes or fragments, shared/currencyLedger.ts). Read by the reconcile under `inventory` for the items no
  // export holds, so the Sky tab, the Quests tab and the Loot ledger show its one number. It reads EVERY loot row: a
  // mote's or fragment's comes back as a `silent` entry with what came in only (the Currencies table's "Total acquired"),
  // which `currencyHeld` and every held count skip.
  const currency = kept(HELD.currency, [x.lootHistory, trades], () => currencyLedger(x.lootHistory, trades, itemCountKey))
  const currencyHeldNow = kept(HELD.currencyHeld, [currency], () => currencyHeld(currency))
  // Reconcile held items (log + inventory), subtracting anything consumed by quests that have
  // been turned in, and letting a hand statement answer for the items it speaks about.
  const { net, rows: inventoryRows } = kept(
    HELD.reconcile,
    [
      logCounts,
      lootNames,
      progress,
      countSource,
      turnIns,
      detectedTurnIns,
      overrides,
      lootSinceOverride,
      rebaselineAt,
      lootSinceRebaseline,
      destroyedSinceDump,
      destroyedSinceOverride,
      logOnly,
      currencyHeldNow
    ],
    () =>
      reconcile({
        log: logCounts,
        inv: progress?.inventory ?? {},
        lootNames,
        countSource,
        turnIns: turnIns.all,
        turnInInstants: turnIns.instants,
        detectedTurnInInstants: detectedTurnIns,
        quests: posky.quests,
        overrides: itemOverridesByKey(overrides),
        lootSinceOverride,
        rebaselineAt,
        lootSinceRebaseline,
        destroyedSinceDump,
        destroyedSinceOverride,
        logOnly,
        currencyHeld: currencyHeldNow
      })
  )
  return { net, inventoryRows, lastLootedAt, currency }
}

/** The ledger's derivations, without the effects: what `useTurnInLedger` and the Quests evidence read. */
export interface TurnInDerived {
  rejected: ReturnType<typeof rejectedTurnIns>
  /** the module's rows, each refusal settled on the item it really handed back */
  trades: readonly TurnInEvent[]
  detected: TurnInInstants
  turnIns: QuestTurnIns
  logCounts: Record<string, number>
}

const LEDGER = {
  rejected: { last: null } as Kept<ReturnType<typeof rejectedTurnIns>>,
  trades: { last: null } as Kept<TurnInEvent[]>,
  counted: { last: null } as Kept<TurnInInstants>,
  detected: { last: null } as Kept<TurnInInstants>,
  turnIns: { last: null } as Kept<QuestTurnIns>,
  logCounts: { last: null } as Kept<Record<string, number>>
}

const OVERRIDES: Kept<ItemCountOverride[]> = { last: null }

/**
 * The statements in force, cleaned on the way out of the store the same way main cleans them on the
 * way in. Kept on the stored array so the two folds of `heldItemsOf` (and the reconcile they feed)
 * do not see a new list on every render.
 */
export function itemOverridesOf(progress: ProgressState | null): ItemCountOverride[] {
  return kept(OVERRIDES, [progress?.itemOverrides], () => sanitizeItemOverrides(progress?.itemOverrides))
}

/**
 * The turn-in ledger's numbers from the window's held progress and the turn-ins module, one answer
 * per window (the HELD note above): not a hook, so the Quests evidence can ask it outside a render.
 */
export function turnInLedgerOf(progress: ProgressState | null, turnInsRaw: TurnInSnap | null): TurnInDerived {
  // The log's own turn-ins, quest key → instants. Null until the module hydrates; an empty
  // ledger until then, so nothing derived from it has to special-case the gap. MINUS the ones the
  // user took back (upstream issue #72): a rejected detection is absent here, so it neither
  // counts, nor windows the dump, nor charges the items it never spent — the log's own share
  // (`logCounts`, the reconcile window) reads this list and needs no second filter.
  //
  // KEYED ON THE FIELDS READ, NOT THE PROGRESS OBJECT (2026-12-12): the always-mounted turn-in watch reads the
  // progress main keeps and everyone else the copy with the collection book in it (ownedProgress.ts). Keyed on
  // the object, the two took turns at these slots, and each visit to the World map reconciled the held counts and
  // built the Quests evidence twice for the same turn-ins.
  const rejected = kept(LEDGER.rejected, [progress?.rejectedTurnIns], () => rejectedTurnIns(progress))
  // Every reader below takes the trades with each refusal on the item it really handed back.
  const trades = kept(LEDGER.trades, [turnInsRaw], () => settleRefusals(turnInsRaw ?? EMPTY_TRADES, posky.quests))
  // The match itself is keyed on the trades ALONE: `rejected` is rebuilt on every progress push (each
  // turn-in the watch writes down answers with one), and the walk over the whole history ran again
  // for every one of them (version benchmark 2026-12-06). The rejection is applied after, cheaply.
  const counted = kept(LEDGER.counted, [trades], () => countTurnIns(trades, posky.quests))
  const detected = kept(LEDGER.detected, [counted, rejected], () => withoutRejected(counted, rejected))
  // The log's turn-ins merged with the persisted ones, as the all-time count the rest of the tab
  // reads. No since-the-dump count any more (JOS-141): consumption is windowed by SOURCE rather
  // than by instant now, and reconcile.ts argues why.
  const turnIns = kept(LEDGER.turnIns, [progress?.questTurnIns, progress?.completedQuests, progress?.rejectedTurnIns, detected], () => resolveTurnIns(progress, detected))
  // The log's share of each count, for the "can this be undone" question (see UseProgress).
  const logCounts = kept(LEDGER.logCounts, [detected], () => {
    const out: Record<string, number> = {}
    for (const [key, list] of Object.entries(detected)) out[key] = list.length
    return out
  })
  return { rejected, trades, detected, turnIns, logCounts }
}
