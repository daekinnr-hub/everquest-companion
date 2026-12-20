// quests/QuestItemWatcher.tsx — the quest item warning (plan D31, owner 2026-12-02: "some sort of loot
// warning (drops, pickup, vendor offered to buy) so the user doesn't accidently sell somethihng they
// need"; "(fro tracked quests only)"). It renders nothing. It builds the plan's graph exactly as the
// Quests tab does, reads what the plan still needs (shared/quests/questLootWarn.ts) and, for each new
// thing the log says happened to such an item, writes one line for the Event log and the Quests
// overlay's Status section (owner, 2026-12-02: "a message in the Event log"; questItemLogStore.ts) and
// fires one of three app-signal alerts through the Alerts tab's own machinery (its on/off, its banner,
// its history, and a sound only if the player turned one on: they ship silent):
//   a loot, an auto-sale on loot, a destroy   the loot module's new rows (the Sky reconcile's input,
//                                             so the held count already includes them)
//   a merchant's offer                        main's push (main/questLootWatch.ts), before any sale
//   a sale to a merchant                      the launch's sales ledger (useQuestSales.ts), already
//                                             taken off the held count by the evidence
// Only rows newer than the last look and at most two minutes old are news: a replay never warns. An
// item the plan already has enough of is no news at all: no line, no alert (questItemWarning).
//
// THE EPIC KEEP LIST (owner, 2026-12-04: "yes, any epic, configurable"; shared/quests/questEpicKeep.ts)
// warns the same way for an epic's item outside the plan, in the epic list's words. An item the plan's
// open steps need is the plan's alone (one warning, never two); an epic in the plan is the plan's.
//
// AppCelebrations mounts it lazily while the plan holds a quest or the epic keep list is on (the
// default); with an empty plan and the list off nothing loads.
//
// NOTHING IS BUILT UNTIL THERE IS NEWS (efficiency review 2026-12-03, #4). It used to build the Sky
// reconcile, the evidence and the plan graph on every loot push, on any tab, and copy and sort the
// 11k-row ledger to find the new rows. Now it holds only the inputs (window-wide snapshots, so holding
// them costs nothing) and reads the loot ledger from where the last look stopped (`freshTail`). Only
// when a fresh row arrives does it load the quest data (the first time), ask which items the plan can
// need at all (`planItemKeys`, once per plan), and, when the row's item is one of them, build the
// evidence and the plan graph (the window's shared slots: free when the tab or the overlay feed has
// built them for this push) and warn. A loot of an item the plan never takes builds nothing.
// Standings play no part in what the plan still needs (a gate's standing makes it met, never done),
// so it asks main for no faction evidence: it takes whatever report the window already holds.

import { type JSX, useEffect, useRef, useState } from 'react'
import type { LootSnap, TurnInSnap } from '@shared/types'
import { questItemAlertFor, questItemLogEntry } from '@shared/quests/questItemLog'
import { questCountKey } from '@shared/quests/questEvidence'
import { itemNeedOf, type EpicKeepIndex } from '@shared/quests/questEpicKeep'
import {
  freshTail,
  lootItemEvent,
  NO_TAIL,
  questItemAliases,
  questItemWarning,
  questPlanItemNeeds,
  questPlanSellNeeds,
  saleItemEvent,
  QUEST_ITEM_LIVE_MS,
  type QuestItemEvent,
  type QuestItemNeed,
  type TailMark
} from '@shared/quests/questLootWarn'
import { useModule } from '../../lib/useModule'
import { currentDefs, fireAppSignal } from '../alerts/player'
import { factionRowsNow } from '../factions/useFactionRows'
import { useHeldProgress } from '../posky/progressStore'
import { useOwnedProgress } from '../posky/ownedProgress'
import { useCountSource } from '../posky/useCountSource'
import { writeQuestItemLine } from './questItemLogStore'
import { logCharacterNow } from './questItemLogCharacter'
import { loadQuestData, questDataNow, type QuestTabData } from './questData'
import { epicIndexOf } from './questEpicKeepData'
import { questEvidenceOf } from './questEvidenceStore'
import { planItemKeys, planRouteGraph } from './questGraphHooks'
import { questTabEvidenceOf, questTabProgressOf } from './questProgressSeam'
import { useQuestProgress } from './useQuestProgress'
import { useQuestSales } from './useQuestSales'
import { useQuestViewPrefs } from './questViewPrefs'

const NO_LOOT: LootSnap = []
const NO_NEEDS: ReadonlyMap<string, QuestItemNeed> = new Map()
const NO_KEYS: ReadonlySet<string> = new Set()

/** What the moments are judged against: the plan's needs, the epic list, and what is held. */
interface Needs {
  plan: ReadonlyMap<string, QuestItemNeed>
  /** the plan's needs and the ways not shown: what a merchant's offer, a sale or a destroy is judged by */
  sell: ReadonlyMap<string, QuestItemNeed>
  epic: EpicKeepIndex
  held: Readonly<Record<string, number>>
  aliases: ReadonlyMap<string, readonly string[]>
  /** the count source reads the export and tracks forward from it: a looted count is the log's until the next export */
  sinceExport: boolean
}

let seq = 0

function warn(ev: QuestItemEvent, needs: Needs): void {
  const w = questItemWarning(ev, itemNeedOf(ev.item, ev.kind === 'looted' ? needs.plan : needs.sell, needs.epic, needs), { sinceExport: needs.sinceExport })
  if (w === null) return
  // The Alerts tab's switch is the warning's off switch: with no enabled alert, no line either.
  const alert = questItemAlertFor(currentDefs(), w.signal)
  if (alert === null) return
  const now = Date.now()
  writeQuestItemLine(questItemLogEntry(w, alert, now, seq++), logCharacterNow())
  fireAppSignal(w.signal, w.text, w.captures)
}

/** What the plan's needs are built from, as the last render held it. */
interface NeedsInputs {
  stored: ReturnType<typeof useQuestProgress>['state']
  loot: LootSnap | null
  progress: ReturnType<typeof useHeldProgress>[0]
  countSource: ReturnType<typeof useCountSource>
  turnIns: TurnInSnap | null
  sales: ReturnType<typeof useQuestSales>
  epicKeep: ReturnType<typeof useQuestViewPrefs>['epicKeep']
}

/** A moment waiting for the needs, with the time that makes it news. */
interface Pending {
  ev: QuestItemEvent
  ts: number
}

/**
 * What the plan still needs and what the epic list keeps right now, built only for these events'
 * items; null when none can matter. The plan's graph is built only when an item is one it can need.
 */
function needsFor(events: readonly QuestItemEvent[], data: QuestTabData, x: NeedsInputs): Needs | null {
  if (x.stored === null) return null
  const progress = questTabProgressOf(x.stored, { loading: false, details: data.details })
  const planKeys = progress.plan.length > 0 ? planItemKeys(data, progress) : NO_KEYS
  const aliases = questItemAliases(data.items, questCountKey)
  const epic = epicIndexOf(data, x.epicKeep, progress.plan)
  const inPlan = (k: string): boolean => planKeys.has(k) || (aliases.get(k) ?? []).some((a) => planKeys.has(a))
  const keys = events.map((ev) => questCountKey(ev.item))
  if (!keys.some((k) => inPlan(k) || epic.has(k))) return null
  // folded as the tab's own (questProgressSeam.ts): the plan graph's slot is shared, and the game's spellings count
  const raw = questEvidenceOf({ loot: x.loot ?? NO_LOOT, progress: x.progress, countSource: x.countSource, turnIns: x.turnIns, sales: x.sales, factionRows: factionRowsNow() })
  const evidence = questTabEvidenceOf(raw, data.items)
  const rg = keys.some(inPlan) ? planRouteGraph(data, progress, evidence) : null
  const plan = rg === null ? NO_NEEDS : questPlanItemNeeds(rg.graph, rg.plan ?? [], data.items, questCountKey)
  const sell = rg === null ? NO_NEEDS : questPlanSellNeeds(rg.graph, rg.plan ?? [], data.items, questCountKey)
  return { plan, sell, epic, held: evidence.held, aliases, sinceExport: x.countSource === 'inventory' }
}

/** New rows of a list, each handed on once, read from where the last look stopped. */
function useFreshRows<T extends { ts: number }>(rows: readonly T[] | null, toEvent: (r: T) => QuestItemEvent | null, take: (p: Pending[]) => void): void {
  const mark = useRef<TailMark>(NO_TAIL)
  useEffect(() => {
    if (rows === null) return
    const next = freshTail(rows, mark.current, Date.now())
    mark.current = next.mark
    const news: Pending[] = []
    for (const r of next.fresh) {
      const ev = toEvent(r)
      if (ev !== null) news.push({ ev, ts: r.ts })
    }
    if (news.length) take(news)
  }, [rows, toEvent, take])
}

function QuestItemWatcher(): null {
  const loot = useModule<LootSnap>('loot')
  const sales = useQuestSales()
  const stored = useQuestProgress().state
  const [progress] = useOwnedProgress()
  const countSource = useCountSource()
  const turnIns = useModule<TurnInSnap>('turnins')
  const epicKeep = useQuestViewPrefs().epicKeep
  const [data, setData] = useState<QuestTabData | null>(questDataNow)
  const latest = useRef<NeedsInputs>({ stored, loot, progress, countSource, turnIns, sales, epicKeep })
  // Declared before the readers below: an effect run sees the inputs of its own render.
  useEffect(() => {
    latest.current = { stored, loot, progress, countSource, turnIns, sales, epicKeep }
  })
  const pending = useRef<Pending[]>([])
  // Stable for the component's life: the readers' effects must not re-run for it.
  const [take] = useState(() => (news: Pending[]): void => {
    pending.current.push(...news)
    const d = questDataNow()
    if (d === null) {
      // The first news of the session loads the data; the effect below hands the waiting moments on.
      void loadQuestData().then(setData, () => undefined)
      return
    }
    if (latest.current.stored === null) return
    const now = Date.now()
    const due = pending.current.filter((p) => now - p.ts <= QUEST_ITEM_LIVE_MS).map((p) => p.ev)
    pending.current = []
    const needs = needsFor(due, d, latest.current)
    if (needs !== null) for (const ev of due) warn(ev, needs)
  })
  useFreshRows(loot, lootItemEvent, take)
  useFreshRows(sales, saleItemEvent, take)
  // The data landed, or the progress did: what waited for them is news still, if it is fresh. (The
  // data may have come from the Quests tab instead, so `take` reads it again rather than `data`.)
  useEffect(() => {
    if (stored !== null && pending.current.length) take([])
  }, [data, stored, take])
  useEffect(
    () =>
      window.eq.onQuestOffer((o) => {
        if (Date.now() - o.ts > QUEST_ITEM_LIVE_MS) return
        take([{ ev: { kind: 'offered', item: o.item, merchant: o.merchant }, ts: o.ts }])
      }),
    [take]
  )
  return null
}

export default function QuestItemWatcherRoot(): JSX.Element {
  return <QuestItemWatcher />
}
