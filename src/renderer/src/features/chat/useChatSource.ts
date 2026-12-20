// chat/useChatSource.ts — the rows the Chat tab's source picker names (owner, 2026-12-06: "[Current log | Archive 1 |
// Archive 2 | etc | All] So they can select what they want, and we can still maintain some sort of performance").
// The current log is the engine's live `chat` module; an archive is read only when picked (main/logArchive/
// chatArchive.ts: its cache, or a fold of its log the first time), and kept for the session once read.

import { useEffect, useMemo, useState } from 'react'
import type { ChatRow } from '@shared/chat'
import { keptSource, renumber, sourceArchives, type ChatArchive, type ChatArchiveList } from '@shared/chatArchive'

/** Every archive read this session, by id (raw ids; `renumber` makes them unique when they are joined). */
const read = new Map<string, ChatRow[]>()

const NO_LIST: ChatArchiveList = { on: false, archives: [] }

export interface ChatSourceState {
  list: ChatArchiveList
  rows: ChatRow[]
  /** the labels of the archives still being read */
  reading: string[]
  /** why an archive could not be read, by label */
  failed: { label: string; reason: string }[]
}

/** The archives in the order their rows are joined: oldest first, each renumbered by its place in the list. */
function joined(list: readonly ChatArchive[], ids: readonly string[]): ChatRow[] {
  const out: ChatRow[] = []
  for (let k = list.length - 1; k >= 0; k--) {
    const a = list[k]
    const rows = ids.includes(a.id) ? read.get(a.id) : undefined
    if (rows !== undefined) out.push(...renumber(rows, k))
  }
  return out
}

/** `onSource` takes the fallback when the picked source is one this character's list cannot show. */
export function useChatSource(source: string, live: readonly ChatRow[], onSource: (next: string) => void): ChatSourceState {
  const [list, setList] = useState<ChatArchiveList>(NO_LIST)
  const [loaded, setLoaded] = useState(false)
  // moves when an archive's rows land, so the join is built again
  const [tick, setTick] = useState(0)
  const [reading, setReading] = useState<string[]>([])
  const [failed, setFailed] = useState<{ label: string; reason: string }[]>([])

  useEffect(() => {
    let alive = true
    void window.eq.chatArchives().then((l) => {
      if (!alive) return
      setList(l)
      setLoaded(true)
    })
    return () => {
      alive = false
    }
  }, [])

  // a restored pick this character's list cannot show (another character's archive, or the archive switch off) goes
  // back to the current log once the list is in, rather than an empty table with no picker to leave it
  useEffect(() => {
    const kept = loaded ? keptSource(source, list) : source
    if (kept !== source) onSource(kept)
  }, [loaded, source, list, onSource])

  const ids = useMemo(() => sourceArchives(source, list.archives), [source, list])

  useEffect(() => {
    let alive = true
    const label = (id: string): string => list.archives.find((a) => a.id === id)?.label ?? id
    const missing = ids.filter((id) => !read.has(id))
    if (missing.length === 0) {
      // a switch away mid-read: the read still lands in `read`, but its status line belongs to the old pick
      setReading((r) => (r.length === 0 ? r : []))
      setFailed((f) => (f.length === 0 ? f : []))
      return
    }
    setReading(missing.map(label))
    setFailed([])
    void Promise.all(
      missing.map(async (id) => {
        const r = await window.eq.chatArchive(id)
        if (r.ok) read.set(id, r.rows)
        return r.ok ? null : { label: label(id), reason: r.reason }
      })
    ).then((results) => {
      if (!alive) return
      setFailed(results.filter((f): f is { label: string; reason: string } => f !== null))
      setReading([])
      setTick((t) => t + 1)
    })
    return () => {
      alive = false
    }
  }, [ids, list])

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `tick` is the signal that `read` (outside React) gained rows
  const archived = useMemo(() => joined(list.archives, ids), [list, ids, tick])
  const rows = useMemo(() => (source === 'live' ? [...live] : source === 'all' ? [...archived, ...live] : archived), [source, live, archived])
  return { list, rows, reading, failed }
}
