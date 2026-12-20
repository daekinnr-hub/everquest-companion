// chat/chatPrefs.ts — the Chat tab's remembered settings: the noise rules, the profanity switch, the tells
// panel (open, which channels it shows, where it docks), the gap setting (the panel's dividers, the table's
// bands: shared/chatGroups.ts) and the people markers (shared/chatPeople.ts, keyed per server and name). Through the app's one JSON pref store
// (lib/useTableSort.ts `useSortPref`: a key, a sanitizer, live across windows), so nothing new is invented.
// The search, the channel chips and the "Who" filter are filters, not settings: they live in the view history
// (ChatView, `useFilterState`) so Clear filters puts them back.

import { DOCK_DEFAULT, readDockLayout, type DockLayout } from '@shared/dockPanel'
import { readNoiseRules, type NoiseRule } from '@shared/chatNoise'
import { readChatGap, type ChatGapMinutes } from '@shared/chatGroups'
import { readPeopleMarkers, type PeopleMarkers } from '@shared/chatPeople'
import { useSortPref } from '../../lib/useTableSort'

/** Never rename a key: an install that wrote it would silently forget. */
export const CHAT_PREF_KEYS = {
  noise: 'eq.chat.noise',
  profanity: 'eq.chat.profanity',
  panel: 'eq.chat.panel',
  gap: 'eq.chat.gap',
  people: 'eq.chat.people'
} as const

export interface ChatPanelPrefs {
  open: boolean
  /** the chip keys the panel shows (owner: "maybe they want tells, group and guild, but no say or general or shout") */
  keys: string[]
  layout: DockLayout
}

/** Tells, group and guild, docked on the right; open, so a new player finds it. */
export const DEFAULT_PANEL: ChatPanelPrefs = {
  open: true,
  keys: ['tell', 'group', 'guild'],
  layout: DOCK_DEFAULT
}

function readPanel(raw: unknown): ChatPanelPrefs {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return DEFAULT_PANEL
  const r = raw as Record<string, unknown>
  const keys = Array.isArray(r.keys) ? r.keys.filter((k): k is string => typeof k === 'string') : DEFAULT_PANEL.keys
  return {
    open: typeof r.open === 'boolean' ? r.open : DEFAULT_PANEL.open,
    keys,
    layout: readDockLayout(r.layout)
  }
}

const readProfanity = (raw: unknown): boolean => raw === true

export function useChatNoise(): [NoiseRule[], (next: NoiseRule[]) => void] {
  return useSortPref(CHAT_PREF_KEYS.noise, readNoiseRules)
}

export function useChatProfanity(): [boolean, (next: boolean) => void] {
  return useSortPref(CHAT_PREF_KEYS.profanity, readProfanity)
}

export function useChatPanel(): [ChatPanelPrefs, (next: ChatPanelPrefs) => void] {
  return useSortPref(CHAT_PREF_KEYS.panel, readPanel)
}

/** The gap setting, in minutes: 10 (the default), 30 or 60 (owner, 2026-12-07, the grouping mockup). */
export function useChatGap(): [ChatGapMinutes, (next: ChatGapMinutes) => void] {
  return useSortPref(CHAT_PREF_KEYS.gap, readChatGap)
}

/** The people markers (owner, 2026-12-07, the grouping mockup): a colour, an icon and a tag per name, per server. */
export function useChatPeopleMarkers(): [PeopleMarkers, (next: PeopleMarkers) => void] {
  return useSortPref(CHAT_PREF_KEYS.people, readPeopleMarkers)
}
