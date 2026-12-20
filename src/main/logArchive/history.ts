// main/logArchive/history.ts — ARCHIVED HISTORY ON THE READ PATH (step 1.7).
//
// `serveModuleSnapshot` hands every served module snapshot through `mergeHistory`. With the switch
// off, with no character attached, with no merge rule for the module, or with no eligible segment,
// the served state comes back as the same object: nothing is read and nothing is copied. Only with
// the switch on does the archive folder get opened at all.
//
// DECIDED ONCE PER CHARACTER PER LAUNCH. The segment list and the live log's head are read on the
// first merge for a character and kept. That is what keeps the eligibility rule honest: the engine
// folded the log as it was at attach, so a log cleared by hand mid-session must not make its
// sealed segment eligible while the engine's memory still holds the same lines. The cost is the
// safe one: such history appears from the next launch. `forgetHistoryContext` is the reset for
// the steps that change what is on disk (phase 2).
//
// CACHED PER MODULE AND ENGINE SEQ, so a busy surface re-reading the same snapshot does not
// re-merge it. AND THE ARCHIVED SIDE IS FOLDED ONCE PER CONTEXT (efficiency review 2026-12-03 #3):
// the segments cannot change inside a context, so a new engine seq joins the live state to the fold
// already held (`foldArchived` / `joinArchived`) instead of re-joining every segment. Measured on
// the owner's segments: progression 14-52 ms a cursor move before. Respawn and combo read the live
// state to build their archived side, so they still fold it per seq; kills fold theirs once and
// carry the live log's first zone line in per seq.
//
// `archived` hands out the eligible archived states of one module, unmerged, for a read that is not
// a module snapshot (one mob's drops, step 4.1). The same switch and the same eligibility apply.
//
// KILLS ALSO NEED THE LIVE LOG'S FIRST ZONE LINE (step 3.8, `carryZone.ts`), which only the live
// `progression` states. The caller asks `wantsLiveZone` and hands that snapshot to
// `noteLiveProgression` before the kills merge. Once the line is known it is kept for the context:
// it cannot move, so the snapshot is not asked for again.
//
// LOOT TAKES THE ZONE EACH ARCHIVE ENDED IN (`carryZone.ts carryZoneIntoLoot`): a row looted before
// a stretch's first zone line names no zone, and read as one log it was in the zone the stretch
// before it ended in. The archived side is carried once per context; the live rows per seq.
//
// COMBO ALSO NEEDS TODAY'S CORRECTIONS (step 4.12, `mergeCombo.ts withCorrections`): the engine
// applies a correction only to its own log, so the archived intervals take it here. A correction
// moves the engine's combo revision, so the cache below is never stale on one. RESPAWN ALSO TAKES
// EACH SEGMENT'S `respawnHistory` (step 4.14, `mergeRespawn.ts withHistoryRows`); a watch edit moves
// the respawn revision the same way.
//
// `archivedFights` is the same for the fight summaries a segment keeps beside its modules (step
// 4.7), already re-named and sorted, and built once per context: the picker polls it.

import { createHash } from 'node:crypto'
import { closeSync, openSync, readSync } from 'node:fs'
import { basename } from 'node:path'
import { eligibleSegments, putBackInLive, type Held } from '../../shared/logArchive/eligible'
import { carryZoneIntoKills, carryZoneIntoLoot, firstZoneLine, lootWithZone } from '../../shared/logArchive/carryZone'
import type { SegmentSummary } from '../../shared/combat'
import { archivedFightRows } from '../../shared/logArchive/mergeFights'
import { foldArchived, hasMergeRule, joinArchived, mergeModule, shapeKey, type FoldedArchive } from '../../shared/logArchive/mergeRules'
import { MET_MODULE, metFromModules, type MetSnap } from '../../shared/metNames'
import { firstStart, withCorrections } from '../../shared/logArchive/mergeCombo'
import { standingAcross, withCurrentWiki, withHistoryRows, type RespawnWikiNow } from '../../shared/logArchive/mergeRespawn'
import type { ComboCorrection } from '../../shared/classCombo'
import { HEAD_BYTES, logStampKey, type Segment } from '../../shared/logArchive/segment'
import { listSegments, type SkippedFile } from './segmentStore'

export interface HistoryDeps {
  /** The switch. Asked before anything else, on every read. */
  on: () => boolean
  /** The folder segments live in. */
  dir: () => string
  /** The attached character's id (`characterId`) and live log, or null; `priorLogs` are its other
   *  names' logs the engine folds with it (aliases), which the eligibility rule reads too. */
  attached: () => { character: string; logPath: string; priorLogs?: readonly string[] } | null
  /** Up to `n` bytes from the start of `path`, or null when it cannot be read. */
  readHead: (path: string, n: number) => Buffer | null
  note: (line: string) => void
  /** The attached character's class-loadout corrections; none when absent. */
  comboCorrections?: () => readonly ComboCorrection[]
  /** What each mob's page says of its respawn today; absent, archived learned evidence keeps its own. */
  respawnWiki?: RespawnWikiNow
  /** Start reading the segments ahead of the attach (segmentStore.ts `prewarmSegments`). */
  prewarm?: () => void
}

interface Context {
  key: string
  shown: Segment[]
  held: Held[]
  skipped: SkippedFile[]
  /** The live log's first zone line: `firstZoneLine` of the last live progression noted. */
  firstZone?: number | null
  /** `archivedFights`, built on first ask. */
  fights?: SegmentSummary[]
  /** The archived loot with each stretch's zone carried, and the zone the newest ended in; built on first ask. */
  lootCarry?: ReturnType<typeof carryZoneIntoLoot>
}

export interface HistoryStatus {
  shown: string[]
  held: Held[]
  skipped: SkippedFile[]
}

function sha256(b: Buffer): string {
  return createHash('sha256').update(b).digest('hex')
}

/** A log's file name for rule 3 (eligible.ts `LiveLog.name`), when it is a game log's (`eqlog_…`): a log
 *  named anything else (an `EQ_LOG_PATH` override) is every segment's own, as before aliases. */
function logName(path: string): { name?: string } {
  const name = basename(path)
  return /^eqlog_/i.test(name) ? { name } : {}
}

function firstStamp(head: Buffer): string | null {
  for (const line of head.toString('latin1').split('\n')) {
    const key = logStampKey(line)
    if (key !== null) return key
  }
  return null
}

export interface HistoryMerge {
  mergeHistory: (moduleId: string, seq: number, state: unknown) => unknown
  /** The eligible archived states of `moduleId`, oldest first; empty with the switch off. */
  archived: (moduleId: string) => unknown[]
  /** True when a merge of `moduleId` would read the live progression and has not got its answer. */
  wantsLiveZone: (moduleId: string) => boolean
  noteLiveProgression: (state: unknown) => void
  /** Every eligible segment's fight summaries, newest first; empty with the switch off. */
  archivedFights: () => SegmentSummary[]
  status: () => HistoryStatus | null
  noteSealedThisAttach: (id: string) => void
  /**
   * The engine is about to fold a log from byte zero. Returns the call to make once that attach is
   * accepted: an archive sealed before now had its lines moved out first, so the new fold cannot
   * hold them and the archive may be shown again.
   */
  engineAttaching: () => () => void
  forgetHistoryContext: () => void
}

/** The modules whose archived states are built from the live state (`archivedFor`): their
 *  archived side cannot be folded once and kept, so each new seq folds it again. */
const ARCHIVED_READS_LIVE: ReadonlySet<string> = new Set(['respawn', 'combo'])

/** `met` rebuilt from one segment's modules, kept per segment: the parsed segment is one object
 *  until its file changes (segmentStore.ts), and a context rebuilt on a character switch reuses it. */
const metBySegment = new WeakMap<Segment['modules'], MetSnap>()

function metOf(s: Segment): MetSnap {
  const held = metBySegment.get(s.modules)
  if (held !== undefined) return held
  const met = metFromModules(s.modules)
  metBySegment.set(s.modules, met)
  return met
}

/**
 * A module's archived states as the merge takes them: combo's with today's corrections on, and
 * respawn's with the history rows of the mobs watched today (step 4.14) and what the wiki says today.
 */
function archivedFor(shown: readonly Segment[], moduleId: string, live: unknown, deps: HistoryDeps): unknown[] {
  // No segment captures `met`: its evidence is rebuilt from the modules each one did capture.
  if (moduleId === MET_MODULE) return shown.map(metOf)
  const kept = shown.filter((s) => Object.hasOwn(s.modules, moduleId))
  if (moduleId === 'respawn') {
    const wikiNow = deps.respawnWiki
    const standing = standingAcross(kept.map((s) => s.modules.respawn.state), live)
    const states = kept.map((s) => withHistoryRows(s.modules.respawn.state, s.respawnHistory ?? [], live, standing))
    return wikiNow === undefined ? states : states.map((s) => withCurrentWiki(s, wikiNow))
  }
  const states = kept.map((s) => s.modules[moduleId].state)
  if (moduleId !== 'combo') return states
  const corrections = deps.comboCorrections?.() ?? []
  // Each archive's open interval ends where the NEXT stretch begins (the next archive, or the live
  // log for the newest), so a correction placed in a later stretch cannot reach back into it.
  const nextStarts = [...states.slice(1).map(firstStart), firstStart(live)]
  return states.map((s, i) => withCorrections(s, corrections, nextStarts[i]))
}

type Folds = ReturnType<typeof createFolds>

const stateOf = (s: Segment, id: string): unknown => (Object.hasOwn(s.modules, id) ? s.modules[id].state : undefined)

/** The loot merge: each stretch's rows from before its first zone line given the zone the stretch
 *  before it ended in (`carryZoneIntoLoot`). The archived carry is built once per context. */
function mergeLoot(c: Context, state: unknown, folds: Folds): unknown {
  c.lootCarry ??= carryZoneIntoLoot(c.shown.map((s) => ({ loot: stateOf(s, 'loot'), progression: stateOf(s, 'progression') })))
  const archived = c.lootCarry.archived.filter((l) => l !== undefined)
  const live = lootWithZone(state, c.lootCarry.endZone)
  return joinArchived('loot', folds.foldedFor('loot', live, () => archived), live).state
}

/** The kills merge: each stretch's runs from before its first zone line carried (step 3.8). The
 *  archived stretches' carry reads nothing of the live side, so their fold is kept. */
function mergeKills(c: Context, state: unknown, folds: Folds): unknown {
  const stretches = c.shown.map((s) => ({ kills: stateOf(s, 'kills'), progression: stateOf(s, 'progression') }))
  const carried = carryZoneIntoKills(stretches, { kills: state, firstZone: c.firstZone })
  const folded = folds.foldedFor('kills', carried.live, () => carried.archived.filter((k) => k !== undefined))
  return joinArchived('kills', folded, carried.live).state
}

/** Every module but kills: the archived fold kept, except where it is built from the live state. */
function mergeOne(c: Context, moduleId: string, state: unknown, on: { folds: Folds; deps: HistoryDeps }): unknown {
  const states = (): unknown[] => archivedFor(c.shown, moduleId, state, on.deps)
  if (ARCHIVED_READS_LIVE.has(moduleId)) return mergeModule(moduleId, states(), state).state
  return joinArchived(moduleId, on.folds.foldedFor(moduleId, state, states), state).state
}

/** Per module, the archived side folded for one live shape (`shapeKey`). Cleared with the context. */
function createFolds(): { foldedFor: (moduleId: string, live: unknown, states: () => unknown[]) => FoldedArchive; clear: () => void } {
  const folds = new Map<string, { shape: string; folded: FoldedArchive }>()
  return {
    /** The archived side of `moduleId` for a live state of `live`'s shape, folded on first ask. */
    foldedFor(moduleId, live, states) {
      const shape = shapeKey(live)
      const held = folds.get(moduleId)
      if (held?.shape === shape) return held.folded
      const folded = foldArchived(moduleId, states(), live)
      folds.set(moduleId, { shape, folded })
      return folded
    },
    clear: () => {
      folds.clear()
    }
  }
}

export function createHistoryMerge(deps: HistoryDeps): HistoryMerge {
  let ctx: Context | null = null
  const sealedThisAttach = new Set<string>()
  const cache = new Map<string, { seq: number; state: unknown }>()
  const folds = createFolds()

  function forgetMerges(): void {
    cache.clear()
    folds.clear()
  }

  function build(character: string, logPath: string, priorLogs: readonly string[], key: string): Context {
    const listing = listSegments(deps.dir(), character)
    const paths = [logPath, ...priorLogs]
    const heads = paths.map((path) => deps.readHead(path, HEAD_BYTES))
    // AN UNREADABLE LOG DECIDES NOTHING. Without its head there is no proof the engine's memory
    // does not already hold a segment's lines, so nothing is shown this launch. That holds for every
    // log the engine folds: the live one and, for a character with several names, the others.
    if (heads.some((head) => head === null)) {
      deps.note('log archive: a log the engine reads could not be read; archived history is not shown')
      return { key, shown: [], held: [], skipped: listing.skipped }
    }
    // Each log says its file name: rule 3 compares a segment's times only with its own name's log (eligible.ts).
    const [live, ...also] = (heads as Buffer[]).map((head, i) => ({
      headSha256: (n: number) => (head.length < n ? null : sha256(head.subarray(0, n))),
      firstStamp: firstStamp(head),
      ...logName(paths[i])
    }))
    const { shown, held } = eligibleSegments({ segments: listing.segments, character, live, alsoFolded: also, sealedThisAttach })
    for (const s of listing.skipped) deps.note(`log archive: skipped ${s.file}: ${s.reason}`)
    for (const h of held) deps.note(`log archive: holding back ${h.id}: ${h.reason}`)
    return { key, shown, held, skipped: listing.skipped }
  }

  function context(): Context | null {
    const a = deps.attached()
    if (a === null) return null
    const priorLogs = a.priorLogs ?? []
    const key = [a.character, a.logPath, ...priorLogs].join('|')
    if (ctx?.key !== key) {
      ctx = build(a.character, a.logPath, priorLogs, key)
      forgetMerges()
    }
    return ctx
  }

  function statesOf(c: Context, moduleId: string): unknown[] {
    return c.shown.flatMap((s) => (Object.hasOwn(s.modules, moduleId) ? [s.modules[moduleId].state] : []))
  }

  function archived(moduleId: string): unknown[] {
    if (!deps.on()) return []
    const c = context()
    return c === null ? [] : statesOf(c, moduleId)
  }

  function archivedFights(): SegmentSummary[] {
    if (!deps.on()) return []
    const c = context()
    if (c === null) return []
    c.fights ??= archivedFightRows(c.shown)
    return c.fights
  }

  function shownContext(): Context | null {
    if (!deps.on()) return null
    const c = context()
    return c === null || c.shown.length === 0 ? null : c
  }

  function wantsLiveZone(moduleId: string): boolean {
    return moduleId === 'kills' && typeof shownContext()?.firstZone !== 'number'
  }

  function noteLiveProgression(state: unknown): void {
    const c = shownContext()
    if (c === null) return
    const first = firstZoneLine(state)
    if (first === c.firstZone) return
    c.firstZone = first
    cache.delete('kills')
  }

  function mergeHistory(moduleId: string, seq: number, state: unknown): unknown {
    if (!hasMergeRule(moduleId)) return state
    const c = shownContext()
    if (c === null) return state
    const hit = cache.get(moduleId)
    if (hit?.seq === seq) return hit.state
    const merged =
      moduleId === 'kills' ? mergeKills(c, state, folds) : moduleId === 'loot' ? mergeLoot(c, state, folds) : mergeOne(c, moduleId, state, { folds, deps })
    cache.set(moduleId, { seq, state: merged })
    return merged
  }

  return {
    mergeHistory,
    archived,
    wantsLiveZone,
    noteLiveProgression,
    archivedFights,
    status: () => (ctx === null ? null : { shown: ctx.shown.map((s) => s.id), held: ctx.held, skipped: ctx.skipped }),
    noteSealedThisAttach: (id) => {
      sealedThisAttach.add(id)
      ctx = null
      forgetMerges()
    },
    engineAttaching: () => {
      // The context is rebuilt after this attach; the files it will list are read now, off main.
      deps.prewarm?.()
      const before = [...sealedThisAttach]
      return () => {
        for (const id of before) sealedThisAttach.delete(id)
        ctx = null
        forgetMerges()
      }
    },
    forgetHistoryContext: () => {
      ctx = null
      forgetMerges()
    }
  }
}

/** The player put this log back (`putBackInLive`), read off the folder and the log's head. An
 *  unreadable log decides nothing. */
export function logWasPutBack(dir: string, character: string, logPath: string): boolean {
  const head = readHeadBytes(logPath, HEAD_BYTES)
  if (head === null) return false
  const live = { headSha256: (n: number) => (head.length < n ? null : sha256(head.subarray(0, n))), firstStamp: firstStamp(head) }
  return putBackInLive(listSegments(dir, character).segments, character, live)
}

/** Up to `n` bytes from the start of a file, read without holding it. Null when unreadable. */
export function readHeadBytes(path: string, n: number): Buffer | null {
  let fd: number | null = null
  try {
    fd = openSync(path, 'r')
    const buf = Buffer.alloc(n)
    const got = readSync(fd, buf, 0, n, 0)
    return buf.subarray(0, got)
  } catch {
    return null
  } finally {
    if (fd !== null) closeSync(fd)
  }
}
