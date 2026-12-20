// main/logArchive/chatArchive.ts — AN ARCHIVED LOG'S CHAT, READ ON DEMAND (owner, 2026-12-06: the Chat tab's
// "[Current log | Archive 1 | Archive 2 | etc | All] ... and we can still maintain some sort of performance").
//
// No segment captures chat, so a pick folds that archive's log in a second engine that reads only the `chat` module
// (refold.ts, `only`), the same staging and engine the archive refresh uses. The rows are kept beside the segment as
// `<id>.chat.json` (shared/chatArchive.ts `readChatCache`: for these lines, at this format), so the next pick is a
// file read. One fold per archive at a time; a second ask for the same archive waits on the first.
//
// ONLY THE SHOWN ARCHIVES (history.ts `status().shown`: the attached character's, never one the live log still
// holds, never a copy another archive contains), so "All" never counts a line twice. Chat never leaves the machine.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { archiveList, CHAT_CACHE_V, readChatCache, type ChatArchiveList, type ChatArchiveReply, type ChatCache } from '../../shared/chatArchive'
import { CHAT_MODULE, type ChatRow, type ChatSnap } from '../../shared/chat'
import type { Segment } from '../../shared/logArchive/segment'
import { logArchiveOn } from '../storeLogArchive'
import { writeFileDurable } from '../telemetry/durableWrite'
import { liveHistory, logArchiveDir } from './liveHistory'
import { refoldSegment } from './refold'
import { refoldDeps } from './refoldActions'
import { listSegments } from './segmentStore'

const cachePath = (dir: string, id: string): string => join(dir, `${id}.chat.json`)

/** The attached character's shown archives as segments, or null while the switch is off or nobody is attached. */
function shownSegments(): Segment[] | null {
  if (!logArchiveOn()) return null
  const status = liveHistory.status()
  if (status === null) return null
  const shown = new Set(status.shown)
  return listSegments(logArchiveDir()).segments.filter((s) => shown.has(s.id))
}

export function chatArchives(): ChatArchiveList {
  const segments = shownSegments()
  return segments === null ? { on: false, archives: [] } : { on: true, archives: archiveList(segments) }
}

function readCache(dir: string, segment: Segment): ChatRow[] | null {
  const path = cachePath(dir, segment.id)
  if (!existsSync(path)) return null
  try {
    return readChatCache(JSON.parse(readFileSync(path, 'utf8')) as unknown, segment.log.sha256)
  } catch {
    return null
  }
}

async function foldChat(dir: string, segment: Segment): Promise<ChatArchiveReply> {
  const deps = refoldDeps(false)
  if (typeof deps === 'string') return { ok: false, reason: deps }
  const r = await refoldSegment(segment, deps, [CHAT_MODULE])
  if (!r.ok) return { ok: false, reason: r.reason }
  const state = r.fold.modules[CHAT_MODULE]?.state as ChatSnap | undefined
  if (state === undefined || !Array.isArray(state.rows)) return { ok: false, reason: 'the engine gave no chat for it' }
  const cache: ChatCache = { v: CHAT_CACHE_V, sha256: segment.log.sha256, rows: state.rows }
  try {
    writeFileDurable(dir, cachePath(dir, segment.id), JSON.stringify(cache))
  } catch {
    // Not kept: the next pick folds it again. The rows are still good for this one.
  }
  return { ok: true, rows: state.rows, cached: false }
}

const running = new Map<string, Promise<ChatArchiveReply>>()

/** One shown archive's chat: its cache, or a fold of its log (the first time, or after a parser change). */
export async function chatArchive(id: string): Promise<ChatArchiveReply> {
  const segment = shownSegments()?.find((s) => s.id === id)
  if (segment === undefined) return { ok: false, reason: 'that archive is not shown for this character' }
  const dir = logArchiveDir()
  const cached = readCache(dir, segment)
  if (cached !== null) return { ok: true, rows: cached, cached: true }
  const held = running.get(id)
  if (held !== undefined) return held
  const p = foldChat(dir, segment).finally(() => running.delete(id))
  running.set(id, p)
  return p
}
