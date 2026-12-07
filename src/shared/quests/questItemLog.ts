// shared/quests/questItemLog.ts — the quest item warning's moments as lines a player reads (owner,
// relayed 2026-12-02: the warning is "a message in the Event log", with an optional audible alert;
// "Possibly a STATUS section in the Quests overlay showing the last N events (max ~2), which the
// player can enable/disable"). Pure.
//
// ONE LIST, TWO READERS. The main window's quest item watcher (features/quests/QuestItemWatcher.tsx)
// appends each moment it warns about to one localStorage key; the Event log overlay merges those lines
// into its feed by time, and the Quests overlay's Status section shows the newest two of the last ten
// minutes. The engine's event feed has no door for a renderer-made row (main/ipc/alerts.ts names the
// gap), and both overlays already share the main window's storage (the quest overlay's rows ride it).
//
// A LINE FOLLOWS ITS ALERT'S SWITCH. A moment is written only while an enabled alert listens for its
// signal (the Alerts tab's switch is the warning's one off switch, plan D31), in that alert's banner
// colour, so "coloured as the alerts are" holds when the player recolours one. Its sound is a separate,
// opt-in matter (the alert's volume, 0 by default).
//
// The list is this launch's and this character's: the watcher empties it when the main window starts
// and when the character changes (the engine's feed resets the same way).

import { ALERT_BANNER_COLOR_HEX } from '../alertBanner'
import type { AlertDef, FeedEvent } from '../types'
import type { QuestItemSignal, QuestItemWarning } from './questLootWarn'

export const QUEST_ITEM_LOG_KEY = 'eq.questItemLog'

/** Lines kept: the Event log shows them all, the Status section the newest two. */
export const QUEST_ITEM_LOG_MAX = 30

/** The Status section's size and how long a line stays in it before the section empties rather than goes stale. */
export const QUEST_STATUS_MAX = 2
export const QUEST_STATUS_MAX_AGE_MS = 10 * 60_000

export interface QuestItemLogEntry {
  /** unique within the list: the React key */
  id: string
  ts: number
  signal: QuestItemSignal
  /** "Keep: Bat Wing, 2 of 4" / "Needed: Bat Wing offered to a merchant" / "Sold: Bat Wing, now 1 of 4" */
  line: string
  /** the plan quests it serves ("Bat Wing Soup", "X and 2 more") */
  quest: string
  /** `#rrggbb`: the alert's banner colour */
  color: string
  /** an epic keep list line (2026-12-04): the epic's quest page, which the Event log links */
  page?: string
}

export interface QuestItemLog {
  /** `name|server` of the character the lines belong to; absent before one is known */
  character?: string
  /** oldest first */
  entries: QuestItemLogEntry[]
}

export const EMPTY_QUEST_ITEM_LOG: QuestItemLog = { entries: [] }

/** Each signal's colour when its alert names none: the colour it was seeded with. */
const SIGNAL_COLOR: Record<QuestItemSignal, keyof typeof ALERT_BANNER_COLOR_HEX> = { questItemKeep: 'orange', questItemOffer: 'red', questItemLost: 'red' }

/** The enabled alert that listens for the signal, or null: no enabled alert, no line (and no fire). */
export function questItemAlertFor(defs: readonly Pick<AlertDef, 'enabled' | 'trigger' | 'bannerColor'>[], signal: QuestItemSignal): Pick<AlertDef, 'bannerColor'> | null {
  return defs.find((d) => d.enabled && d.trigger.type === 'app' && d.trigger.signal === signal) ?? null
}

/** The line a warning writes, in its alert's colour. `seq` keeps two lines of one millisecond apart. */
export function questItemLogEntry(w: Pick<QuestItemWarning, 'signal' | 'short' | 'quest' | 'page'>, alert: Pick<AlertDef, 'bannerColor'>, ts: number, seq: number): QuestItemLogEntry {
  const named = alert.bannerColor !== undefined && alert.bannerColor !== 'default' ? alert.bannerColor : SIGNAL_COLOR[w.signal]
  return { id: `${String(ts)}:${String(seq)}`, ts, signal: w.signal, line: w.short, quest: w.quest, color: ALERT_BANNER_COLOR_HEX[named], ...(w.page === undefined ? {} : { page: w.page }) }
}

/** The list with one more line, the oldest dropped past the cap; another character's lines go first. */
export function appendQuestItemLog(log: QuestItemLog, entry: QuestItemLogEntry, character: string | undefined): QuestItemLog {
  const mine = log.character === character ? log.entries : []
  return { ...(character === undefined ? {} : { character }), entries: [...mine, entry].slice(-QUEST_ITEM_LOG_MAX) }
}

/** The empty list for a character (a start, a character switch). */
export const freshQuestItemLog = (character: string | undefined): QuestItemLog => (character === undefined ? EMPTY_QUEST_ITEM_LOG : { character, entries: [] })

const SIGNALS = new Set<string>(['questItemKeep', 'questItemOffer', 'questItemLost'])
const HEX = /^#[0-9a-f]{6}$/i

/** An epic line's page, when the stored line has one. */
const pageOf = (v: unknown): { page?: string } => (typeof v === 'string' && v !== '' ? { page: v } : {})

function readEntry(v: unknown): QuestItemLogEntry | null {
  if (typeof v !== 'object' || v === null) return null
  const o = v as Record<string, unknown>
  if (typeof o.id !== 'string' || typeof o.ts !== 'number' || !Number.isFinite(o.ts) || typeof o.line !== 'string' || o.line === '') return null
  if (typeof o.signal !== 'string' || !SIGNALS.has(o.signal)) return null
  const signal = o.signal as QuestItemSignal
  const color = typeof o.color === 'string' && HEX.test(o.color) ? o.color : ALERT_BANNER_COLOR_HEX[SIGNAL_COLOR[signal]]
  return { id: o.id, ts: o.ts, signal, line: o.line, quest: typeof o.quest === 'string' ? o.quest : '', color, ...pageOf(o.page) }
}

/** What the main window last wrote; anything unreadable is the empty list. */
export function parseQuestItemLog(raw: string | null): QuestItemLog {
  if (raw === null || raw === '') return EMPTY_QUEST_ITEM_LOG
  try {
    const o: unknown = JSON.parse(raw)
    if (typeof o !== 'object' || o === null || Array.isArray(o)) return EMPTY_QUEST_ITEM_LOG
    const r = o as Record<string, unknown>
    const entries = (Array.isArray(r.entries) ? (r.entries as unknown[]) : []).map(readEntry).filter((e): e is QuestItemLogEntry => e !== null)
    return { ...(typeof r.character === 'string' && r.character !== '' ? { character: r.character } : {}), entries: entries.slice(-QUEST_ITEM_LOG_MAX) }
  } catch {
    return EMPTY_QUEST_ITEM_LOG
  }
}

// ---- the Quests overlay's Status section -------------------------------------------------------

/** The Status section's lines, newest first: at most `max`, none older than `maxAgeMs` (empty, never stale). */
export function questStatusLines(log: QuestItemLog, now: number, o: { max?: number; maxAgeMs?: number } = {}): QuestItemLogEntry[] {
  const max = o.max ?? QUEST_STATUS_MAX
  const age = o.maxAgeMs ?? QUEST_STATUS_MAX_AGE_MS
  return log.entries
    .filter((e) => now - e.ts <= age && e.ts <= now + 60_000)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, max)
}

/** When the section next changes by age alone: the moment its oldest shown line drops out, or null. */
export function questStatusChangeAt(lines: readonly QuestItemLogEntry[], maxAgeMs = QUEST_STATUS_MAX_AGE_MS): number | null {
  if (lines.length === 0) return null
  return Math.min(...lines.map((e) => e.ts)) + maxAgeMs + 1
}

// ---- the Event log -------------------------------------------------------------------------------

export type EventLogRow = { kind: 'feed'; e: FeedEvent } | { kind: 'quest'; q: QuestItemLogEntry }

/** The Event log's rows, newest first: the engine's feed (already newest first) with the quest item lines merged in by time. */
export function eventLogRows(feed: readonly FeedEvent[], log: QuestItemLog): EventLogRow[] {
  const quest = [...log.entries].sort((a, b) => b.ts - a.ts)
  const out: EventLogRow[] = []
  let i = 0
  for (const e of feed) {
    for (; i < quest.length && quest[i].ts > e.ts; i++) out.push({ kind: 'quest', q: quest[i] })
    out.push({ kind: 'feed', e })
  }
  for (; i < quest.length; i++) out.push({ kind: 'quest', q: quest[i] })
  return out
}
