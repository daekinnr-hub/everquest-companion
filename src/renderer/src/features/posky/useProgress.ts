import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  CountSource,
  ItemCountOverride,
  LootEvent,
  LootSnap,
  PoskyQuest,
  ProgressionSnap,
  ProgressState,
  TurnInEvent,
  TurnInSnap
} from '@shared/types'
import { getPoskyData } from '../../data'
import { itemCountKey } from '../../lib/itemName'
import { useModule } from '../../lib/useModule'
import { characterEpoch, heldNow, holdFor, type Held } from '../../lib/characterEpoch'
import { onHistorySwapped } from '../../lib/historySwapped'
import type { InventoryRow } from '../inventory/reconcile'
import { setCountSource, useCountSource } from './useCountSource'
import { questKey } from './keys'
import { ambiguousQuestNames, computeSharedItems, type SharedItemsMap } from './sharedItems'
import { skyDroppersFor, type DropperMob } from './poskyDroppers'
import { newlyCompletedTurnIns } from './turnInCelebration'
import { questDropRecency } from './questSort'
import { useDerivedCompletions } from './derivedCompletions'
import { useHeldProgress } from './progressStore'
import { useOwnedProgress } from './ownedProgress'
import { heldItemsOf, itemOverridesOf, turnInLedgerOf, type HeldItems } from './progressFolds'
// The turn-in ledger (JOS-131) — the ONE place a turn-in count is decided, shared with main's
// store so the renderer and the persisted file cannot disagree about what a count means.
// Relative value import, per the repo's node-tested-module rule.
import {
  turnInsToPersist,
  undoRejections,
  type DerivedEvidence,
  type QuestTurnIns,
  type TurnInInstants
} from '../../../../shared/questTurnIns'
import { useTurnInActions, type TurnInActions } from './turnInActions'
// The hand-stated held counts (JOS-186) — same deal, same relative-import rule: the fold that
// turns a stored list into the counting path's inputs is shared with main's store, so the two
// cannot disagree about what a statement is.
import { itemOverridesByKey } from '../../../../shared/itemOverrides'
import { CRAFTING_MODULE, type CraftingSnap } from '../../../../shared/crafting'

const EMPTY_LOOT: LootEvent[] = []

const posky = getPoskyData()

// "Shared items with" (Task #44): which OTHER quests contend for each quest's
// required items (normalized, Wind Runes excluded). The quest set is static bundled
// data, so this is derived ONCE at module load, not per render.
const sharedItemsMap: SharedItemsMap = computeSharedItems(posky.quests)
const ambiguousNames = ambiguousQuestNames(posky.quests)

// questKey → quest, derived once (static bundled data). Used by the live turn-in
// celebration to resolve a matched key back to its quest for the callback (Task #46).
const questByKey = new Map<string, PoskyQuest>(posky.quests.map((q) => [questKey(q), q]))

export { questKey }


export interface ItemProgress {
  name: string
  /** the posky scrape's RAW source strings (site abbreviations — see poskyDroppers.ts) */
  who: string[]
  where: string
  /**
   * The kill target: every Plane of Sky mob the committed data says drops this item, resolved
   * from the scrape's own naming first and the mob catalog's inverted loot lists second
   * (poskyDroppers.ts). EMPTY when nothing is known — the UI then shows `who` verbatim or
   * nothing at all, never a guess.
   */
  droppers: DropperMob[]
  need: number
  have: number
  /**
   * What the app counts you as HOLDING of this item, UNCAPPED (JOS-186). `have` is that number
   * clamped to `need` for the progress bar; this is the one the hand-correction control edits and
   * pre-fills, because clamping it would turn "I hold seven" into "I hold five" the moment the
   * user opened the box.
   */
  held: number
  stats?: string
  page?: string
  /** epoch ms this item last dropped (computeLastLootedAt); absent = never seen dropping. */
  lastLootedAt?: number
  /**
   * The hand-stated count in force for this item, when there is one (JOS-186). Present is what
   * makes the correction VISIBLY manual on the row — the ticket's first design constraint — and it
   * carries the instant, so the row can say when the statement was made.
   */
  override?: ItemCountOverride
}

export interface QuestProgress {
  key: string
  className: string
  name: string
  giver?: string
  rune?: string
  reward?: string
  rewardStats?: string
  items: ItemProgress[]
  haveCount: number
  needCount: number
  ratio: number
  missing: string[]
  /**
   * HOW MANY TIMES this quest has been turned in (JOS-131). Zero is "never". It is a count and
   * not a flag because a Sky quest can be run again: the turn-in subtracts what it consumed, so
   * the quest drops back to 0/N and this number is the only thing that remembers you did it.
   */
  turnIns: number
  /**
   * How many of those the LOG itself accounts for. The difference (`turnIns - logTurnIns`) is
   * what the user stated by hand or an older log showed. It does not say which one an undo takes
   * back: `undoTakesLogTurnIn` does.
   */
  logTurnIns: number
  /** The newest turn-in is one the log shows, so an undo rejects it for good (`undoRejectsDetection`). */
  undoTakesLogTurnIn?: boolean
  /** turned in at least once. Kept as the one-bit reading of `turnIns` for the surfaces that
   *  only need the badge (the Ignored list) and for sorts that predate the count. */
  completed: boolean
  /**
   * WHICH DERIVED SOURCE SPEAKS FOR THIS ROW (issue #27, extended by JOS-429 and JOS-441). Present
   * only when the ledger said nothing — any ledger evidence wins and leaves this absent — so the UI
   * can say where the reading came from and the undo control can say why there is nothing to take
   * back (the classUnlocks.ts observed-vs-derived precedent). Derived on every read, never persisted.
   *
   * IT NO LONGER IMPLIES THE COUNT ABOVE IS ONE. Two of the three rungs floor `turnIns` at 1;
   * `'class-unlock'` deliberately does not, so a row can carry this name with a count of zero and
   * `completed: false`. `DERIVED_EVIDENCE_FLOORS` is the one place that difference is decided.
   *
   * It is a NAME rather than a boolean because the sources are not equally strong: `'achievement'`
   * is the server's own answer about THIS QUEST out of `/outputfile achievements`, `'reward'` is the
   * inference from the reward sitting in your inventory export, and `'class-unlock'` is the same
   * achievements row under a class whose unlock was granted rather than earned — the server's answer
   * to a different question, which proves nothing here. The ranking, and why a reader has to be told
   * which one spoke, live in shared/questTurnIns.ts.
   */
  completionEvidence?: DerivedEvidence
  /**
   * epoch ms of the NEWEST drop among this quest's required items — the "most recent drop"
   * sort key. Absent when nothing it needs has ever dropped; recency is then unknown, not old.
   * Read from the loot log regardless of the count source: a drop is a log fact, and an
   * inventory export carries no timestamps at all.
   */
  lastDropAt?: number
}

/** Per-quest turn-in counts, as `computeQuestProgress` needs them: the total, and the log's share. */
export interface QuestTurnInCounts {
  all: Record<string, number>
  log: Record<string, number>
  /** quest key → an undo would take back a log turn-in (`undoRejections`); absent reads as no */
  undoesLog?: Record<string, boolean>
}

/**
 * The per-item facts that are NOT the held count — recency and the hand statements. One bag rather
 * than two more positional parameters, which is also what keeps this function inside the measured
 * `max-params 4`.
 */
export interface QuestItemFacts {
  /** counting key → epoch ms that item last dropped (`computeLastLootedAt`) */
  lastLootedAt?: Record<string, number>
  /** counting key → the hand-stated count in force (JOS-186) */
  overrides?: Record<string, ItemCountOverride>
}

export function computeQuestProgress(
  quest: PoskyQuest,
  held: Record<string, number>,
  turnIns: QuestTurnInCounts,
  facts: QuestItemFacts = {}
): QuestProgress {
  const key = questKey(quest)
  const items: ItemProgress[] = quest.items.map((it) => {
    const need = it.count > 0 ? it.count : 1
    const countKey = itemCountKey(it.name)
    const holding = held[countKey] ?? 0
    const have = Math.min(need, holding)
    return {
      name: it.name,
      who: it.who,
      where: it.where,
      // Committed data, so this is a couple of Map lookups against a lazily-built index — no
      // reason to memoize it per item on top of the memo this whole list already sits behind.
      droppers: skyDroppersFor(it.name, it.who),
      need,
      have,
      held: holding,
      stats: it.stats,
      page: it.page,
      lastLootedAt: facts.lastLootedAt?.[countKey],
      override: facts.overrides?.[countKey]
    }
  })
  const needCount = items.reduce((s, i) => s + i.need, 0)
  const haveCount = items.reduce((s, i) => s + i.have, 0)
  const count = turnIns.all[key] ?? 0
  return {
    key,
    className: quest.className,
    name: quest.name,
    giver: quest.giver,
    rune: quest.rune,
    reward: quest.reward,
    rewardStats: quest.rewardStats,
    items,
    haveCount,
    needCount,
    // NO LONGER PINNED AT 1 BY COMPLETION (JOS-131). The ratio is what you are holding for this
    // quest right now, and a turn-in gives those items back to the grind — so a quest you just
    // handed in reads 0%, which is the true answer to "how close am I to running it again".
    ratio: needCount === 0 ? 0 : haveCount / needCount,
    missing: items.filter((i) => i.have < i.need).map((i) => i.name),
    turnIns: count,
    logTurnIns: turnIns.log[key] ?? 0,
    undoTakesLogTurnIn: turnIns.undoesLog?.[key] === true,
    completed: count > 0,
    lastDropAt: questDropRecency(items)
  }
}

export interface UseProgress {
  character: string | null
  quests: QuestProgress[]
  classes: string[]
  progress: ProgressState | null
  lootHistory: LootEvent[]
  inventoryRows: InventoryRow[]
  countSource: CountSource
  setCountSource: (s: CountSource) => void
  reloadInventory: () => Promise<string>
  /** Record one more turn-in of this quest, dated now (JOS-131). Multiple turn-ins are the norm. */
  recordTurnIn: (key: string) => Promise<void>
  /**
   * Take back the most recent turn-in, whoever recorded it. A hand-recorded instant is simply
   * dropped; a LOG-DETECTED one is dropped AND remembered as rejected (`rejectedTurnIns`, upstream
   * issue #72), because the next snapshot would otherwise re-assert it. Until that key existed a
   * count that was entirely log-detected could not be undone at all, and a wrong detection — an
   * abandoned offer folded into the next trade, a trade the NPC handed back — was permanent.
   */
  undoTurnIn: (key: string) => Promise<void>
  /**
   * Take back EVERY turn-in of every quest, the Sky tab's reset (upstream issue #72: "there is no
   * current working way to reset progress"). Each detection the log knows today is rejected, so
   * the store does not refill on the next snapshot; a trade the log shows AFTER this is a new
   * event and counts. Derived completions (the achievements dump, a reward in your bags) are not
   * turn-ins and are untouched: they say what your files say.
   */
  resetTurnIns: () => Promise<void>
  /**
   * Has the log's turn-in list loaded? Until it has, undo and reset cannot tell a log-detected
   * turn-in from a hand-recorded one, so the tab holds both disabled (see `turnInActions.ts`).
   */
  turnInsReady: boolean
  /** Has the log's loot loaded? Until it has, `lootHistory` is empty and the held counts lack it. */
  lootReady: boolean
  /**
   * STATE ONE ITEM'S HELD COUNT BY HAND, or take the statement back with `count: null` (JOS-186).
   * Takes the item's DISPLAY name — the counting key is this module's business, not a control's —
   * and the statement is dated in main at the instant it lands.
   */
  setItemOverride: (name: string, count: number | null) => Promise<void>
  /** Every statement in force, oldest first — what the tab's status line counts. */
  itemOverrides: ItemCountOverride[]
  inventoryInfo: ProgressState['inventorySource']
  /** what we know about the last achievements dump we read (JOS-429) — the freshness line's input */
  achievementsInfo: ProgressState['achievementsSource']
  /** questKey → contested items (other quests sharing each required item). */
  sharedItems: SharedItemsMap
  /** quest names that occur under >1 class (chips class-prefix only these). */
  ambiguousQuestNames: Set<string>
}

export interface UseProgressOptions {
  /**
   * Fired ONCE PER TURN-IN, the instant a LIVE one is detected (the giver received every
   * required item while the app is open). Mirrors the boss-defeat celebration contract
   * (Task #46 / #24): the historical baseline (quests already turned in on load, and turn-ins
   * found in the initial log scan) is seeded SILENTLY on the first snapshot and NEVER fires;
   * only a transition observed after that baseline fires. A manually recorded turn-in
   * (`recordTurnIn`) does NOT route through here, so it never celebrates.
   *
   * `count` is which turn-in this was for that quest (1 the first time, 2 the second). Repeat
   * turn-ins celebrate, on the boss watch's precedent: every time is worth celebrating.
   */
  onQuestComplete?: (quest: PoskyQuest, count: number) => void
}


/** What the turn-in ledger hands back: the counts the tab reads, and the two ways to change them. */
interface TurnInLedger extends TurnInActions {
  turnIns: QuestTurnIns
  /**
   * THE LOG'S OWN INSTANTS, unmerged (JOS-409). `turnIns.instants` is these plus the hand-recorded
   * ones, and the difference matters to exactly one reader: the dump's turn-in window, which
   * compares an instant against a file's generation stamp. A hand-recorded instant is `Date.now()`
   * at the moment of the CLICK (`recordTurnIn` below says so), so it can postdate a dump that
   * already reflects the turn-in — and windowing it would double-subtract. This list is the half
   * that is an EVENT time.
   */
  detected: TurnInInstants
  /** quest key → how many of its turn-ins the LOG accounts for */
  logCounts: Record<string, number>
  /** the turn-ins module has loaded, so `detected` is the log's list rather than a placeholder */
  turnInsReady: boolean
  /** the module's rows as they came: every completed trade, quest or not */
  trades: readonly TurnInEvent[]
}


/** The log's turn-in writes in flight, quest key → the instants sent (joined by `,`), one map per window. */
const persisting = new Map<string, string>()

/** Write one quest's detected turn-ins, marked in flight until main answers. */
function persistTurnIns(key: string, instants: number[]): Promise<ProgressState> {
  const sent = instants.join(',')
  persisting.set(key, sent)
  return window.eq.setQuestTurnIns(key, instants).finally(() => {
    if (persisting.get(key) === sent) persisting.delete(key)
  })
}

/**
 * THE TURN-IN LEDGER (JOS-131), split out of `useProgress` because that hook was at its measured
 * factoring ceiling and because this is one subject: where turn-in counts come from, when they
 * celebrate, when they are written down, and how a user states one by hand.
 */
function useTurnInLedger(
  progress: ProgressState | null,
  setProgress: (p: ProgressState) => void,
  opts: { onQuestComplete?: (quest: PoskyQuest, count: number) => void; persist: boolean }
): TurnInLedger {
  const { onQuestComplete, persist } = opts
  // Raw (nullable) turn-in snapshot: null until the module hydrates. We gate the
  // celebration baseline on hydration so the historical turn-ins that arrive WITH the
  // snapshot seed the baseline silently instead of looking like live transitions.
  const turnInsRaw = useModule<TurnInSnap>('turnins')

  // Baseline of per-quest turn-in COUNTS — seeded silently on the FIRST observation so
  // historical turn-ins (in the initial log scan) never celebrate. A count that GROWS after the
  // baseline is a live transition → celebrate, including the second run of a quest you had
  // already done. Kept in a ref (not state) so it never triggers a re-render,
  // mirroring useBossKills' prevRef. Reset on character switch (state re-hydrates from scratch).
  const matchedBaselineRef = useRef<Record<string, number> | null>(null)
  const onQuestCompleteRef = useRef(onQuestComplete)
  onQuestCompleteRef.current = onQuestComplete
  // Also reset on the world-changed frame (archived history shown or refreshed). The snapshot held
  // at that moment is the old world's, so the baseline waits for the next one rather than seeding
  // from it: a `progress` push in between would otherwise seed the old counts.
  const rawRef = useRef(turnInsRaw)
  rawRef.current = turnInsRaw
  const staleRawRef = useRef<TurnInSnap | null>(null)

  useEffect(() => {
    return onHistorySwapped(() => {
      matchedBaselineRef.current = null
      staleRawRef.current = rawRef.current
    })
  }, [])

  const { rejected, trades, detected, turnIns, logCounts } = turnInLedgerOf(progress, turnInsRaw)

  // Persist the turn-ins the log knows about and celebrate ONLY genuine live transitions (never
  // the historical baseline). Gated on the turn-in snapshot being HYDRATED (turnInsRaw != null)
  // so the historical turn-ins that arrive with the first snapshot seed the baseline silently
  // rather than firing.
  useEffect(() => {
    if (!progress || turnInsRaw == null) return
    if (matchedBaselineRef.current === null && turnInsRaw === staleRawRef.current) return

    // Celebrate every quest whose count GREW since the last observation — but seed the
    // baseline SILENTLY on the first hydrated run so the initial log scan's historical
    // turn-ins (and already-persisted ones) never fire. This is the boss-defeat baseline rule
    // applied to turn-ins (Task #46), now counting rather than latching (JOS-131).
    for (const t of newlyCompletedTurnIns(matchedBaselineRef.current, turnIns.all)) {
      const quest = questByKey.get(t.key)
      if (quest) onQuestCompleteRef.current?.(quest, t.count)
    }
    matchedBaselineRef.current = turnIns.all
    // One reader writes (the app's always-mounted watch below): every other instance would send
    // the same idempotent writes again, once per mounted tab.
    if (!persist) return

    // A detected turn-in is written to the store, the way the old auto-complete wrote a
    // completion: the log is re-scanned per character epoch and logs get truncated, and a
    // turn-in the log can no longer show still happened. The write settles because the merge is
    // idempotent — once stored, `turnInsToPersist` has nothing left to say.
    // Each write's push re-runs this effect before the rest of the batch lands; a write already in
    // flight is not sent again (version benchmark 2026-12-06: N quests cost N + (N-1) + ... writes).
    const pending = turnInsToPersist(progress, turnIns.instants, persisting)
    if (pending.length === 0) return
    void Promise.all(pending.map((p) => persistTurnIns(p.key, p.instants))).then(
      (results) => {
        if (results.length) setProgress(results[results.length - 1])
      }
    )
  }, [turnInsRaw, progress, turnIns, setProgress, persist])

  // The statements — record, undo, reset — live in turnInActions.ts (upstream issue #72 added the
  // reset and this file crossed its ceiling). They restate a quest from the ledger derived above.
  const turnInsReady = turnInsRaw != null
  const actions = useTurnInActions(turnIns, turnInsReady ? detected : null, rejected, setProgress)
  return { turnIns, detected, logCounts, turnInsReady, trades, ...actions }
}

/**
 * The turn-in ledger alone: celebrate a live turn-in and write the log's turn-ins down. The app's
 * always-mounted watch, which reads no loot (perf review 2026-10-20 #1: `useProgress` there kept the
 * 1.4 MB loot ledger fetched on every loot line, on every tab, for counts nothing on screen drew).
 */
export function useQuestTurnInWatch(opts: UseProgressOptions): void {
  const [progress, setProgress] = useHeldProgress()
  useTurnInLedger(progress, setProgress, { onQuestComplete: opts.onQuestComplete, persist: true })
}

/** The character name this window last heard (lib/characterEpoch.ts), so a remount starts from it instead of re-rendering on the ask. */
let heldCharacter: Held<string | null> | null = null

/** What the Loot ledger reads of the progress model: the reconciled inventory and its sources,
 *  with no quest in it. `useProgress` is this plus the character and the quest fold. */
export type InventoryRowsState = Pick<
  UseProgress,
  'lootHistory' | 'inventoryRows' | 'countSource' | 'setCountSource' | 'reloadInventory' | 'inventoryInfo'
>

/** The reconcile and everything it is built from — the half of `useProgress` both readers share. */
interface ProgressCore extends InventoryRowsState {
  progress: ProgressState | null
  ledger: TurnInLedger
  lootReady: boolean
  itemOverrides: ItemCountOverride[]
  setItemOverride: UseProgress['setItemOverride']
  net: Record<string, number>
  lastLootedAt: Record<string, number>
  currency: HeldItems['currency']
}

/**
 * THE RECONCILE, WITHOUT THE QUESTS (the 2026-11-06 renderer pass). The Loot tab shows no quest,
 * but it read `useProgress`, which folds every Sky quest over the held counts on every mount and
 * every loot push. `useInventoryRows` below is this core alone; `useProgress` adds the character
 * and the quest fold for the Plane of Sky tab, which is the one surface that wants them.
 */
function useProgressCore(opts?: UseProgressOptions): ProgressCore {
  // One held copy per window (progressStore.ts): asked on mount, inventory reload and character
  // switch, kept current by main's pushes, dropped on a switch. With the collection book's pieces in
  // the held counts (ownedProgress.ts): a Sky item or reward in the book is still held.
  const [progress, setProgress] = useOwnedProgress()
  // One pick per window (useCountSource.ts), so every instance of this hook follows the tab's.
  const countSource = useCountSource()
  const loot = useModule<LootSnap>('loot')
  // what reached the bags with no loot line, counted after the export (tracking between exports, 2026-12-06)
  const crafting = useModule<CraftingSnap>(CRAFTING_MODULE)
  const progression = useModule<ProgressionSnap>('progression')
  const lootHistory = loot ?? EMPTY_LOOT
  const ledger = useTurnInLedger(progress, setProgress, { onQuestComplete: opts?.onQuestComplete, persist: false })

  const reloadInventory = useCallback(async (): Promise<string> => {
    const res = await window.eq.reloadInventory()
    if (res.ok && res.progress) {
      setProgress(res.progress)
      return `Loaded ${res.path}`
    }
    return res.error ?? 'Failed to load inventory'
  }, [setProgress])

  const itemOverrides = itemOverridesOf(progress)

  /**
   * State (or take back) one item's held count. The counting key is derived HERE — a control hands
   * over the name it drew, and `itemCountKey` is the same normalization the counts themselves are
   * keyed by, so a statement about `Sphinx Claw +1` lands on the row that counts Sphinx Claws.
   */
  const setItemOverride = useCallback(
    async (name: string, count: number | null): Promise<void> => {
      setProgress(await window.eq.setItemOverride(itemCountKey(name), name, count))
    },
    [setProgress]
  )

  const { net, inventoryRows, lastLootedAt, currency } = heldItemsOf({
    lootHistory,
    progress,
    countSource,
    turnIns: ledger.turnIns,
    detectedTurnIns: ledger.detected,
    trades: ledger.trades,
    overrides: itemOverrides,
    acquired: { crafting, arrivals: progression }
  })

  return {
    progress,
    ledger,
    lootReady: loot != null,
    lootHistory,
    inventoryRows,
    countSource,
    setCountSource,
    reloadInventory,
    inventoryInfo: progress?.inventorySource,
    itemOverrides,
    setItemOverride,
    net,
    lastLootedAt,
    currency
  }
}

/** What the Inventory tab's Currencies read: the held counts' own currency ledger (not a second fold) and the progress store. */
export function useCurrencyInputs(): { currency: ProgressCore['currency']; progress: ProgressState | null } {
  const { currency, progress } = useProgressCore()
  return { currency, progress }
}

/** The reconciled inventory for a surface that shows no quest (the Loot ledger). */
export function useInventoryRows(): InventoryRowsState {
  const { lootHistory, inventoryRows, countSource, setCountSource, reloadInventory, inventoryInfo } = useProgressCore()
  return { lootHistory, inventoryRows, countSource, setCountSource, reloadInventory, inventoryInfo }
}

export function useProgress(opts?: UseProgressOptions): UseProgress {
  const core = useProgressCore(opts)
  const { progress, ledger, itemOverrides, net, lastLootedAt } = core
  const { turnIns, detected, logCounts, recordTurnIn, undoTurnIn, resetTurnIns, turnInsReady } = ledger
  const [character, setHeard] = useState<string | null>(() => heldNow(heldCharacter) ?? null)
  const setCharacter = useCallback((name: string | null, asked = characterEpoch()) => {
    heldCharacter = holdFor(asked, name)
    setHeard(name)
  }, [])

  useEffect(() => {
    const asked = characterEpoch()
    void window.eq.getCharacter().then((c) => setCharacter(c?.name ?? null, asked))
    return window.eq.onCharacter((c) => {
      setCharacter(c?.name ?? null)
    })
  }, [setCharacter])

  const overridesByKey = useMemo(() => itemOverridesByKey(itemOverrides), [itemOverrides])
  // The DERIVED completion floor — the reward in your inventory export (issue #27) and the
  // achievements dump's own answer (JOS-429), ranked. One hook, because with two sources it is one
  // subject; derivedCompletions.ts carries the reasoning and the never-persisted promise.
  const derived = useDerivedCompletions(posky.quests, progress)
  const quests = useMemo<QuestProgress[]>(() => {
    if (!progress) return []
    const counts = { all: turnIns.all, log: logCounts, undoesLog: undoRejections(turnIns.instants, detected) }
    const facts = { lastLootedAt, overrides: overridesByKey }
    return posky.quests.map((q) => derived(computeQuestProgress(q, net, counts, facts)))
  }, [progress, net, lastLootedAt, turnIns, detected, logCounts, overridesByKey, derived])

  const classes = useMemo(() => [...new Set(posky.quests.map((q) => q.className))].sort(), [])

  return {
    character,
    quests,
    classes,
    progress,
    lootHistory: core.lootHistory,
    inventoryRows: core.inventoryRows,
    countSource: core.countSource,
    setCountSource: core.setCountSource,
    reloadInventory: core.reloadInventory,
    recordTurnIn,
    undoTurnIn,
    resetTurnIns,
    turnInsReady,
    lootReady: core.lootReady,
    setItemOverride: core.setItemOverride,
    itemOverrides,
    inventoryInfo: core.inventoryInfo,
    achievementsInfo: progress?.achievementsSource,
    sharedItems: sharedItemsMap,
    ambiguousQuestNames: ambiguousNames
  }
}
