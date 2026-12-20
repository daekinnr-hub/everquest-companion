// shared/chatGroups.ts — the chat panel's phone-chat groups and the chat table's gap bands (owner, 2026-12-07, on
// the mockup he approved: "that chat panel changes are amazing implement now!"). PURE, relative imports only, so
// the node test runner loads it.
//
// A GROUP is a run of consecutive messages one person said on one channel, in one direction: theirs, or yours,
// and for a tell you sent, to the same person. The panel draws it as one header over stacked bubbles. A new group
// starts when the speaker, the direction, the other party or the channel changes, or when two messages are more
// than the gap setting apart; the panel draws a centred divider (the time, "N min later") before a group that
// starts after such a gap, and one at the top.
//
// A BAND is the table's version of that divider: a row "— 45 min gap —" between two rows more than the gap setting
// apart. Only while the table is sorted by time (either way); sorted by name or channel, neighbours in the table
// are not neighbours in time, so no band means anything there.

import { chatKey, type ChatRow } from './chat'

/** The gap setting's choices, in minutes (10 min to start with). */
export const CHAT_GAP_CHOICES = [10, 30, 60] as const
export type ChatGapMinutes = (typeof CHAT_GAP_CHOICES)[number]
export const CHAT_GAP_DEFAULT: ChatGapMinutes = 10

/** The stored gap setting, or the default for anything else. */
export function readChatGap(raw: unknown): ChatGapMinutes {
  return CHAT_GAP_CHOICES.find((m) => m === raw) ?? CHAT_GAP_DEFAULT
}

/** A choice's words: "10 min", "1 hour". */
export function chatGapChoiceLabel(m: ChatGapMinutes): string {
  return m === 60 ? '1 hour' : `${String(m)} min`
}

export const minutesMs = (m: number): number => m * 60_000

/** A gap's length in words: "18 min", "1 h 5 min", "2 h", "3 d 4 h". Under a minute reads "1 min". */
export function gapLabel(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000))
  if (min < 60) return `${String(min)} min`
  const h = Math.floor(min / 60)
  if (h < 24) {
    const rest = min % 60
    return rest === 0 ? `${String(h)} h` : `${String(h)} h ${String(rest)} min`
  }
  const d = Math.floor(h / 24)
  const rest = h % 24
  return rest === 0 ? `${String(d)} d` : `${String(d)} d ${String(rest)} h`
}

export interface ChatGroup {
  /** the first row's id: the group's React key */
  id: number
  rows: ChatRow[]
  /** the player's own lines (drawn on the right) */
  mine: boolean
  /** the channel's chip key (`tell`, `chan:General`) */
  channel: string
  /** the speaker; `You` for yours */
  who: string
  /** a tell you sent: to whom */
  to?: string
  /** a divider goes before this group: the first group, or one that starts after a gap */
  divider: boolean
  /** ms since the previous message, where the divider marks a gap; null for the first group */
  gap: number | null
  /** the previous message's time, where there was one */
  prevT: number | null
}

/** Who a row is from and to, on which channel: rows with the same identity may share a group. */
function identity(r: ChatRow): string {
  return `${chatKey(r)}\u0000${r.w}\u0000${r.to ?? ''}`
}

/**
 * The panel's groups over rows OLDEST FIRST (`panelRows` order). `gapMs`: two messages further apart than this
 * start a new group under a divider.
 */
export function groupChat(rows: readonly ChatRow[], gapMs: number): ChatGroup[] {
  const out: ChatGroup[] = []
  let prev: ChatRow | null = null
  let prevId = ''
  for (const r of rows) {
    const id = identity(r)
    const gap = prev === null ? null : r.t - prev.t
    const big = gap !== null && gap > gapMs
    if (prev === null || big || id !== prevId) {
      out.push({
        id: r.i,
        rows: [r],
        mine: r.w === 'You',
        channel: chatKey(r),
        who: r.w,
        ...(r.to === undefined ? {} : { to: r.to }),
        divider: prev === null || big,
        gap: big ? gap : null,
        prevT: prev === null ? null : prev.t
      })
    } else {
      out[out.length - 1].rows.push(r)
    }
    prev = r
    prevId = id
  }
  return out
}

/** Where one bubble sits in its group, for its joined corners. */
export type BubbleSpot = 'only' | 'first' | 'mid' | 'last'

export function bubbleSpot(index: number, count: number): BubbleSpot {
  if (count <= 1) return 'only'
  if (index === 0) return 'first'
  return index === count - 1 ? 'last' : 'mid'
}

/** One line of the chat table: a message, or a gap band before the message that follows it. */
export type ChatTableItem = { kind: 'row'; row: ChatRow } | { kind: 'gap'; key: string; gap: number; from: number; to: number }

/**
 * The table's lines: the rows as sorted, with a band between two neighbours more than `gapMs` apart. `timeDir` is
 * the table's sort when it is by time ('asc' or 'desc'); null (sorted by another column, or unsorted) gives no
 * bands. A band's `from` is the earlier time, `to` the later, whichever way the table runs.
 */
export function chatTableItems(rows: readonly ChatRow[], gapMs: number, timeDir: 'asc' | 'desc' | null): ChatTableItem[] {
  const out: ChatTableItem[] = []
  for (let k = 0; k < rows.length; k++) {
    const r = rows[k]
    if (timeDir !== null && k > 0) {
      const p = rows[k - 1]
      const gap = Math.abs(r.t - p.t)
      if (gap > gapMs) out.push({ kind: 'gap', key: `gap:${String(r.i)}`, gap, from: Math.min(r.t, p.t), to: Math.max(r.t, p.t) })
    }
    out.push({ kind: 'row', row: r })
  }
  return out
}
