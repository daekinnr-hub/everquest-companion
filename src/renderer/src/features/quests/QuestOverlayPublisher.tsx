// quests/QuestOverlayPublisher.tsx — the quest overlay's feed (plan D30). It renders nothing: it
// builds the plan's graph exactly as the Quests tab's plan page does (the tab's data, the progress
// seam, the evidence, `useRouteGraph`), turns its open steps into rows (shared/quests/questOverlay.ts)
// with how many zones away each is (questOverlayZones.ts, over the Maps tab's zone graph) and where each
// happens when the data states a spot (questWay.ts, the row's copy-a-waypoint icon), and writes
// them to the storage the overlay window shares with this one, only when they change.
//
// It also hears the overlay's tick requests (QUEST_OVERLAY_TICK_KEY) and sends each through the
// seam's own write door, so a tick from the overlay is the same stored write as a tick on the tab.
//
// AppCelebrations mounts it lazily, only while the overlay is open: the quest data (1.3 MB packed)
// and the evidence readers (the Sky reconcile, the Factions rows) load in the MAIN window then, never
// in the overlay window, and cost nothing while the overlay is closed.

import { type JSX, useEffect, useMemo, useRef, useState } from 'react'
import type { CharacterRef, CharacterSnap } from '@shared/types'
import { ticksFull } from '@shared/quests/questProgressStore'
import {
  QUEST_OVERLAY_KEY,
  QUEST_OVERLAY_TICK_KEY,
  buildQuestOverlayPayload,
  parseQuestOverlayTick,
  questOverlayRecent,
  questOverlayRows,
  questOverlayTickWrite,
  questWikiDeletedPages,
  type QuestOverlayRow
} from '@shared/quests/questOverlay'
import { questOverlayHere, withQuestOverlayAt, withQuestOverlayHops } from '@shared/quests/questOverlayZones'
import { questOverlayTree } from '@shared/quests/questOverlayTree'
import { questRowWantsLog, withQuestOverlayLogWays, withQuestOverlayWays, type QuestMobLocs } from '@shared/quests/questWay'
import type { GapsSnap } from '@shared/gaps'
import { useHeldModule, useModule } from '../../lib/useModule'
import { useDontCareFactions } from '../factions/useDontCareFactions'
import { useZoneGraph } from '../maps/useZoneTravel'
import { useQuestData } from './questData'
import { useRouteGraph } from './questGraphHooks'
import { useQuestGrab } from './useQuestGrab'
import type { QuestRoute } from './questHistory'
import { useQuestTabProgress } from './questProgressSeam'
import { useQuestEvidenceServed } from './useQuestEvidence'
import { useStillReading } from '../../components/LogReadInline'

const PLAN_ROUTE: QuestRoute = { kind: 'plan' }
const NO_PAGE_STATE: Readonly<Record<string, unknown>> = {}

function write(raw: string): void {
  try {
    if (localStorage.getItem(QUEST_OVERLAY_KEY) !== raw) localStorage.setItem(QUEST_OVERLAY_KEY, raw)
  } catch {
    // Storage refused the write: the overlay keeps the rows it last read.
  }
}

/** The overlay's tick requests, each sent through `apply` against the rows as they stand now. */
function useTickRequests(rows: readonly QuestOverlayRow[], apply: (keys: string[], next: boolean | null, key: string) => void): void {
  const live = useRef({ rows, apply })
  useEffect(() => {
    live.current = { rows, apply }
  })
  useEffect(() => {
    const onStorage = (e: StorageEvent): void => {
      if (e.key !== QUEST_OVERLAY_TICK_KEY) return
      const req = parseQuestOverlayTick(e.newValue)
      if (req === null) return
      const w = questOverlayTickWrite(req, live.current.rows)
      if (w !== null) live.current.apply(w.keys, w.next, req.key)
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
    }
  }, [])
}

/** How often the log's NPC spots are re-read for the overlay at most: the gaps snapshot is large (~1.9 MB
 *  merged) and a spot the player /locs beside an NPC can wait a minute. */
const LOG_LOCS_HOLD_MS = 60_000

/** The player's own /loc beside each mob (the gaps module's `mobLocs`), held: mounted only while a row the
 *  data gives no spot has an NPC the log might have placed. */
function LogLocs({ onLocs }: { onLocs: (locs: QuestMobLocs | undefined) => void }): null {
  const locs = useHeldModule<GapsSnap>('gaps', LOG_LOCS_HOLD_MS)?.mobLocs
  useEffect(() => {
    onLocs(locs)
  }, [locs, onLocs])
  return null
}

function Feed({ character, zone }: { character: string | undefined; zone: string | undefined }): JSX.Element | null {
  const data = useQuestData()
  const prog = useQuestTabProgress(data)
  const graph = useZoneGraph()
  const [recent, setRecent] = useState<readonly string[]>([])
  const rg = useRouteGraph(PLAN_ROUTE, data, prog, NO_PAGE_STATE)
  const grab = useQuestGrab({ page: null, graph: rg?.graph ?? null, data, progress: prog.progress, evidence: prog.evidence })
  const here = questOverlayHere(zone)
  const { progress, loading, evidence, setTick } = prog
  const ignored = useDontCareFactions().keys
  const [mobLocs, setMobLocs] = useState<QuestMobLocs | undefined>(undefined)
  const stated = useMemo(() => {
    if (rg === null) return []
    const gone = questWikiDeletedPages(progress.plan, data.details)
    const questName = (page: string): string | undefined => data.byPage.get(page)?.name
    const built = questOverlayRows({ graph: rg.graph, standings: evidence.standings, ticks: progress.ticks, full: ticksFull(progress), loading, npcs: data.npcs, recent, ignored, gone, details: data.details, questName, items: data.items })
    // each row's spot for the copy-a-waypoint icon (questWay.ts): only what the quest data states
    const ways = { details: data.details, items: data.items, npcs: data.npcs, byPage: data.byPage }
    const near = withQuestOverlayAt(withQuestOverlayHops(built, here, graph), rg.graph, data.items)
    return withQuestOverlayWays(near, rg.graph, ways)
  }, [rg, evidence.standings, progress, loading, data.npcs, data.details, data.items, data.byPage, recent, here, graph, ignored])
  // then the player's own /loc beside an NPC the data gives no spot (questWay.ts `questLogWay`), same zone only
  const wantLog = rg !== null && stated.some((r) => questRowWantsLog(r, rg.graph))
  const rows = useMemo(() => (rg === null || !wantLog ? stated : withQuestOverlayLogWays(stated, rg.graph, mobLocs)), [rg, stated, wantLog, mobLocs])
  // the "Next" sort's tree (questOverlayTree.ts): the List view's tree, open work only
  const tree = useMemo(() => (rg === null ? [] : questOverlayTree({ graph: rg.graph, quests: rg.quests.map((q) => ({ page: q.page, name: q.name })), rows })), [rg, rows])
  useTickRequests(rows, (keys, next, key) => {
    setTick(keys, next)
    setRecent((r) => questOverlayRecent(r, key, next === true))
  })
  // the tab's own note while the log's ticks are still coming, for the overlay's one quiet line
  const logNote = useStillReading(useQuestEvidenceServed())
  const raw = useMemo(
    () => JSON.stringify(buildQuestOverlayPayload({ loaded: !loading && !data.loading, character, zone: here, plan: progress.plan.length, rows, tree, grab, logNote })),
    [loading, data.loading, character, here, progress.plan.length, rows, tree, grab, logNote]
  )
  useEffect(() => {
    write(raw)
  }, [raw])
  return wantLog ? <LogLocs onLocs={setMobLocs} /> : null
}

/** No character: say so at once, without loading the quest data. */
function NoCharacter(): null {
  useEffect(() => {
    write(JSON.stringify(buildQuestOverlayPayload({ loaded: false, noCharacter: true, plan: 0, rows: [] })))
  }, [])
  return null
}

/** Main's active character (the one the stored progress is kept for): undefined while asking. */
function useActiveCharacter(): CharacterRef | null | undefined {
  const [who, setWho] = useState<CharacterRef | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    void window.eq.getCharacter().then((c) => {
      if (alive) setWho(c)
    })
    const off = window.eq.onCharacter((c) => {
      setWho(c)
    })
    return () => {
      alive = false
      off()
    }
  }, [])
  return who
}

export default function QuestOverlayPublisher(): JSX.Element | null {
  const who = useActiveCharacter()
  // The zone comes from the log's character module; the character itself from main, which answers
  // at once (the module waits for the engine's first read).
  const zone = useModule<CharacterSnap>('character')?.zone
  if (who === undefined) return null
  if (who === null) return <NoCharacter />
  // A character switch starts a fresh feed: its recent ticks were the other character's.
  return <Feed key={`${who.name}|${who.server}`} character={who.name} zone={zone} />
}
