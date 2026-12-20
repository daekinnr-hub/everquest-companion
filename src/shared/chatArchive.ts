// shared/chatArchive.ts — the Chat tab's source picker over the archived logs (owner, 2026-12-06: "Have a thing at
// the top that says [Current log | Archive 1 | Archive 2 | etc | All] So they can select what they want, and we can
// still maintain some sort of performance."). PURE, relative imports only.
//
// No segment captures chat (a General channel would swell every archive's file, read at every launch), so an
// archive's chat is read ON DEMAND: the first pick folds that archive's log in a second engine reading only the
// `chat` module, and the rows are kept beside the segment as `<id>.chat.json` (main/logArchive/chatArchive.ts), so
// the next pick is a file read. The cache names the archive's lines (its SHA-256) and this file's CHAT_CACHE_V: a
// parser change bumps the number and every cache is read again.

import type { ChatRow } from './chat'

/** Bump when the chat parser or the row shape changes: every archive's cache is then folded again. */
export const CHAT_CACHE_V = 1

export interface ChatArchive {
  id: string
  /** `Archive 1` is the newest. */
  label: string
  /** ms, the first and last line */
  from: number | null
  to: number | null
}

export interface ChatArchiveList {
  /** false while Summarize and archive log is off, or no character is attached */
  on: boolean
  /** newest first */
  archives: ChatArchive[]
}

export type ChatArchiveReply = { ok: true; rows: ChatRow[]; cached: boolean } | { ok: false; reason: string }

export interface ChatCache {
  v: number
  sha256: string
  rows: ChatRow[]
}

/** A `logStampKey` (`2026-08-12 19:02:18`) as local ms, or null. */
export function stampMs(key: string | undefined): number | null {
  if (key === undefined) return null
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(key)
  if (m === null) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime()
}

/** The shown archives, newest first, numbered from the newest. */
export function archiveList(segments: readonly { id: string; log: { firstStamp: string; lastStamp: string } }[]): ChatArchive[] {
  return [...segments]
    .sort((a, b) => b.log.lastStamp.localeCompare(a.log.lastStamp))
    .map((s, i) => ({ id: s.id, label: `Archive ${String(i + 1)}`, from: stampMs(s.log.firstStamp), to: stampMs(s.log.lastStamp) }))
}

/** A cache file's rows when it is for these lines and this format; null when it must be folded again. */
export function readChatCache(raw: unknown, sha256: string): ChatRow[] | null {
  if (typeof raw !== 'object' || raw === null) return null
  const c = raw as Partial<ChatCache>
  if (c.v !== CHAT_CACHE_V || c.sha256 !== sha256 || !Array.isArray(c.rows)) return null
  return c.rows
}

/**
 * An archive's rows with ids no other source uses: each fold numbers its lines from 1, so archive k's ids become
 * `-(k+1)·1e9 + i` (the current log's own sequence numbers are never negative).
 */
export function renumber(rows: readonly ChatRow[], k: number): ChatRow[] {
  const base = -(k + 1) * 1e9
  return rows.map((r) => ({ ...r, i: base + r.i }))
}

/** The archive ids a source needs read. */
export function sourceArchives(source: string, list: readonly ChatArchive[]): string[] {
  if (source === 'all') return list.map((a) => a.id)
  if (source.startsWith('archive:')) {
    const id = source.slice('archive:'.length)
    return list.some((a) => a.id === id) ? [id] : []
  }
  return []
}

/**
 * The source to show once the character's archive list has loaded. The picked source is remembered per view, not per
 * character, so a restored `archive:<id>` can name another character's archive; and with the archive switch off (or
 * no archive) the picker is not drawn at all. Either way the pick falls back to the current log rather than an empty
 * table with no picker to leave it (review of 0.1.66).
 */
export function keptSource(source: string, list: ChatArchiveList): string {
  if (source === 'live') return source
  if (!list.on || list.archives.length === 0) return 'live'
  if (source.startsWith('archive:') && sourceArchives(source, list.archives).length === 0) return 'live'
  return source
}
