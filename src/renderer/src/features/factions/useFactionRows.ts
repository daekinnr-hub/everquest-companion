// factions/useFactionRows.ts — everything the Factions tab reads, joined into its row model.
//
// THREE SOURCES, ONE ROW. The dump's standings arrive through `ProgressState` (session.ts loads
// and follows the file; `onProgress` is the delivery). The LOG's receipts since that dump arrive
// through `factions:evidence` (main/factionsEvidence.ts) and are applied here per row — the
// numeric `adjusted by N` lines sum onto the dump's number, and a cap line PINS the value at the
// faction's own ceiling or the scale floor whatever the old file said (shared/factionLog.ts
// carries the algebra and its exactness rules). The quest work joins by name (factionQuests.ts).
//
// So the STANDING THE TAB SHOWS IS LIVE: dump + log, not dump alone — with `drift` and `exact`
// carried on the row so the view can say what was corrected and how confidently. Split out of
// FactionsView.tsx at the 400-code-line file ceiling (split, never ratchet).

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { factionNameKey, type FactionStanding } from '@shared/outputs/factions'
import type { RaceUnlockClaim } from '@shared/outputs/achievements'
import type { HeldCounts, ProgressState } from '@shared/types'
import {
  applyEvidence,
  type FactionEvidence,
  type FactionEvidenceReport,
  type FactionRecent
} from '@shared/factionLog'
import { CONSIDER_FACTION_COLOR, CONSIDER_FACTION_LABEL } from '@shared/considerFaction'
import { rulesOf } from '@shared/unlocks/unlockGraph'
import { FACTION_TIER_FLOORS, factionTier } from './factionTiers'
import { factionWorkIndex, type FactionWork } from './factionQuests'
import { factionEvidenceStore } from './factionEvidenceStore'
import { kept, type Kept } from '../../lib/kept'
import { heldProgressNow } from '../posky/progressStore'
import { useOwnedProgress } from '../posky/ownedProgress'
import { useModule } from '../../lib/useModule'
import { foldInventory } from '../../lib/itemName'
import { ACHIEVEMENT_LOG_MODULE, withLoggedRaceUnlocks, type AchievementLogSnap } from '@shared/achievementLog'

/** The dump's floor — the far end every bar is measured from (measured ±2000, factions.ts). */
const SCALE_FLOOR = -2000

export interface FactionRowVm {
  id: number
  name: string
  /** `factionNameKey(name)` — the key quest receipts and the don't-care marks use */
  key: string
  /** the LIVE standing: the dump's number corrected by the log's receipts since the dump */
  standing: number
  /** what the file itself said — the hover's "dump said N" half */
  dumpStanding: number
  /** standing − dumpStanding: what the log moved since the file was written */
  drift: number
  /** false when the log window could not reach back to the dump AND nothing pinned this row */
  exact: boolean
  /** the faction's own ceiling (`dump standing + toMax` — the file's fact, never hardcoded) */
  cap: number
  /** distance from the LIVE standing to the cap — what the maxed filter reads */
  toMax: number
  label: string
  color: string
  /** the rung's position on the ladder, friendliest first (0 = ally) — the Regard sort's axis */
  tierRank: number
  /** the bar, 0–100 from the scale floor to this faction's cap */
  pct: number
  /** everything a search may match, lowercased: the name plus every quest name, giver, zone,
   *  turn-in and reward on this faction's work — "Talisman of Kejaar" finds Kerra Isle */
  searchText: string
  /** the rewards-only haystack: just what this faction's quests GRANT (plus the name) */
  rewardText: string
  /** the quests on record that move this faction (factionQuests.ts), null when none name it */
  work: FactionWork | null
  raiseCount: number
  /**
   * EVERY race this faction gates — from the achievements dump's race-unlock requirements
   * ("Get maximum faction with <this>"). A gate is a fact about the FACTION, so it stays on the
   * row after you have earned it (`done`) — a friend's Kerran still runs through Kerra Isle
   * whatever your own achievements say. Empty without an achievements dump ("we don't know").
   */
  unlocks: RaceGate[]
  /** the log's lines for this faction inside the recent window, null when it has none */
  recent: FactionRecent | null
}

/** One race a faction gates, and whether YOUR side of it is already settled (the race is open,
 *  or this faction's requirement is marked complete). `null` when an achievements dump exists and
 *  says nothing about it — the window's Show filters drop `C` rows, so silence is not "pending". */
export interface RaceGate {
  race: string
  done: boolean | null
}

function addGate(m: Map<string, RaceGate[]>, faction: string, gate: RaceGate): void {
  const key = factionNameKey(faction)
  const list = m.get(key)
  if (list === undefined) m.set(key, [gate])
  else list.push(gate)
}

/**
 * Faction join key (factionNameKey) → every race gated on it, done or still pending.
 *
 * THE GATES ARE THE RULEBOOK'S (shared/unlocks/unlockGraph.ts), so a faction says which race it
 * opens for a player who has never exported achievements; the dump adds only what it alone
 * knows, whether THIS character has settled the gate. A race the dump names and the rulebook
 * does not is still read off the dump.
 */
function unlockNeeds(races: readonly RaceUnlockClaim[] | undefined): Map<string, RaceGate[]> {
  const m = new Map<string, RaceGate[]>()
  const claims = new Map((races ?? []).map((c) => [c.race, c]))
  const dumped = races !== undefined
  for (const rule of rulesOf('race')) {
    const claim = claims.get(rule.name)
    claims.delete(rule.name)
    for (const need of rule.needs) {
      if (need.kind === 'faction') addGate(m, need.subject, { race: rule.name, done: settled(claim, need.subject, dumped) })
    }
  }
  for (const claim of claims.values()) {
    for (const f of claim.factions) {
      addGate(m, f.name, { race: claim.race, done: claim.complete || f.complete })
    }
  }
  return m
}

/** Whether the dump says this gate is settled: the race is open, or that faction line is `C`.
 *  With a dump that left the race or the line out, unknown (null); with no dump, not settled. */
function settled(claim: RaceUnlockClaim | undefined, faction: string, dumped: boolean): boolean | null {
  if (claim === undefined) return dumped ? null : false
  if (claim.complete) return true
  const key = factionNameKey(faction)
  return claim.factions.find((f) => factionNameKey(f.name) === key)?.complete ?? null
}

/** Everything a row is joined against, bundled once per fold (max-params, and it IS one thing). */
interface RowJoins {
  work: Map<string, FactionWork>
  evidence: Map<string, FactionEvidence>
  recent: Map<string, FactionRecent>
  windowComplete: boolean
  unlocksByName: Map<string, RaceGate[]>
}

/** The ladder as ranks, friendliest first — computed once from the one tier table. */
const TIER_RANK = new Map(FACTION_TIER_FLOORS.map((t, i) => [t.faction, i]))

/** The two search haystacks: everything the work panel would draw, and the rewards alone. */
function haystacksOf(name: string, w: FactionWork | null): { searchText: string; rewardText: string } {
  const parts = [name]
  const rewardParts = [name]
  for (const q of [...(w?.raise ?? []), ...(w?.nearby ?? []), ...(w?.lower ?? [])]) {
    parts.push(q.name, q.giver ?? '', q.startZone ?? '')
    for (const n of q.items) parts.push(n)
    for (const n of q.rewards) {
      parts.push(n)
      rewardParts.push(n)
    }
  }
  return { searchText: parts.join('\n').toLowerCase(), rewardText: rewardParts.join('\n').toLowerCase() }
}

function toRowVm(r: FactionStanding, joins: RowJoins): FactionRowVm {
  const key = factionNameKey(r.name)
  const ev = joins.evidence.get(key)
  const cap = r.standing + r.toMax
  const live =
    ev === undefined
      ? { value: r.standing, drift: 0, exact: true }
      : applyEvidence(r.standing, cap, ev, joins.windowComplete)
  const tier = factionTier(live.value)
  const w = joins.work.get(key) ?? null
  return {
    id: r.id,
    name: r.name,
    key,
    standing: live.value,
    dumpStanding: r.standing,
    drift: live.drift,
    exact: live.exact,
    cap,
    toMax: cap - live.value,
    label: CONSIDER_FACTION_LABEL[tier],
    color: CONSIDER_FACTION_COLOR[tier],
    tierRank: TIER_RANK.get(tier) ?? FACTION_TIER_FLOORS.length,
    pct: Math.max(0, Math.min(100, ((live.value - SCALE_FLOOR) / (cap - SCALE_FLOOR)) * 100)),
    ...haystacksOf(r.name, w),
    work: w,
    raiseCount: w?.raise.length ?? 0,
    unlocks: joins.unlocksByName.get(key) ?? [],
    recent: joins.recent.get(key) ?? null
  }
}

export interface FactionsData {
  /** null until the first read lands AND while no dump has ever been loaded for this character */
  rows: FactionRowVm[] | null
  /** when this app last read the dump — `OutputKindLine`'s second slot */
  readAt: number | null
  /** when the game wrote the dump (its file time, epoch ms): the Quests panel's "yours" hover */
  exportAt: number | null
  /** the dump's held counts, for the work panel's "you have N" beside each turn-in item */
  held: HeldCounts
  /** the achievements dump's race unlocks, for the race panel; undefined until one is loaded. A race
   *  the LOG completed after the dump reads complete (`withLoggedRaceUnlocks`, the dump's C OR the log) */
  raceUnlocks?: RaceUnlockClaim[]
}

/**
 * The log-evidence report, re-asked when the dump reloads (that resets the window) and, while the
 * tab is open, after the log moves or the window regains focus — a quest hand-in's "standing
 * adjusted" line reaches the row without a tab revisit. The live asks are coalesced
 * (evidenceRefresh.ts) because each one reads the log tail, and every reader in the window shares
 * one report and one ask (factionEvidenceStore.ts).
 */
function useFactionEvidence(progress: ProgressState | null, recentMinutes: number): FactionEvidenceReport | null {
  const loadedAt = progress?.factionsSource?.loadedAt
  const subscribe = useCallback((onChange: () => void) => factionEvidenceStore().subscribe(recentMinutes, onChange), [recentMinutes])
  const report = useSyncExternalStore(subscribe, () => factionEvidenceStore().current(recentMinutes))
  useEffect(() => {
    factionEvidenceStore().wanted(recentMinutes, loadedAt)
  }, [loadedAt, recentMinutes])
  return report
}

/** One slot per recent window (the Factions tab may ask for a longer one than the 30 minutes the
 *  other readers take), so the readers of one window share the rows built on its report. */
const ROWS = new Map<number, Kept<FactionRowVm[] | null>>()

/** The rows from the dump's standings and the log's report, one answer per window and recent window.
 *  `races` is the race unlocks the gates read: the dump's, with the log's completions when the caller has them. */
function factionRowsOf(
  progress: ProgressState | null,
  evidence: FactionEvidenceReport | null,
  recentMinutes: number,
  races: RaceUnlockClaim[] | undefined
): FactionRowVm[] | null {
  const standings = progress?.factionStandings
  let slot = ROWS.get(recentMinutes)
  if (slot === undefined) {
    slot = { last: null }
    ROWS.set(recentMinutes, slot)
  }
  return kept(slot, [standings, evidence, races], () => {
    if (standings === undefined) return null
    const byName = new Map<string, FactionEvidence>()
    for (const ev of evidence?.rows ?? []) byName.set(factionNameKey(ev.name), ev)
    const recent = new Map((evidence?.recent ?? []).map((r) => [factionNameKey(r.name), r]))
    const joins: RowJoins = {
      work: factionWorkIndex(),
      evidence: byName,
      recent,
      windowComplete: evidence?.complete ?? false,
      unlocksByName: unlockNeeds(races)
    }
    return standings.map((r) => toRowVm(r, joins))
  })
}

/**
 * The rows as they stand, for a reader that must not ask main for anything (the quest item warning):
 * the held progress and whatever report the window's readers last took, none at all when nobody
 * reads factions. The same objects `useFactionData` hands out when the inputs agree.
 */
export function factionRowsNow(recentMinutes = 30): FactionRowVm[] | null {
  const progress = heldProgressNow()
  return factionRowsOf(progress, factionEvidenceStore().current(recentMinutes), recentMinutes, raceUnlocksNow(progress?.raceUnlocks))
}

const RACES: Kept<RaceUnlockClaim[] | undefined> = { last: null }

/** The dump's race unlocks with the log's completions: the same array until either moves. */
function raceUnlocksOf(dumped: RaceUnlockClaim[] | undefined, logged: AchievementLogSnap | null): RaceUnlockClaim[] | undefined {
  return kept(RACES, [dumped, logged], () => (dumped === undefined ? undefined : withLoggedRaceUnlocks(dumped, logged)))
}

/** For a reader with no hook: the races a window reader last joined with the log, for this same dump;
 *  the dump's own when none has (as `factionEvidenceStore().current` hands over the last report). */
function raceUnlocksNow(dumped: RaceUnlockClaim[] | undefined): RaceUnlockClaim[] | undefined {
  const last = RACES.last
  return last !== null && last.key[0] === dumped ? last.value : dumped
}

/** The dump's file time as epoch ms; null when absent or unreadable. */
function exportTime(iso: string | undefined): number | null {
  const ms = iso === undefined ? NaN : Date.parse(iso)
  return Number.isFinite(ms) ? ms : null
}

/** Everything the tab draws, live on the same push every progress consumer rides. `recentMinutes`
 *  sizes each row's recent tally (the "moved recently" filter's window). */
export function useFactionData(recentMinutes = 30): FactionsData {
  // THE WINDOW'S ONE HELD PROGRESS (posky/progressStore.ts; the 2026-11-06 renderer pass): the tab
  // used to ask main for the whole state on every mount and render once empty and once filled.
  // With the collection book's pieces in the held counts (posky/ownedProgress.ts).
  const [progress] = useOwnedProgress()
  const evidence = useFactionEvidence(progress, recentMinutes)
  // A race the log completed after the dump was written is open (owner's screenshot 2026-12-07: Gnome).
  const logged = useModule<AchievementLogSnap>(ACHIEVEMENT_LOG_MODULE)
  const races = raceUnlocksOf(progress?.raceUnlocks, logged)
  const rows = factionRowsOf(progress, evidence, recentMinutes, races)
  const inventory = progress?.inventory
  // folded onto the counting key (`+N` and a trailing `*` dropped), so a lookup by item name finds the row
  const held = useMemo(() => foldInventory(inventory ?? {}), [inventory])
  return {
    rows,
    readAt: progress?.factionsSource?.readAt ?? null,
    exportAt: exportTime(progress?.factionsSource?.loadedAt),
    held,
    ...(races === undefined ? {} : { raceUnlocks: races })
  }
}
