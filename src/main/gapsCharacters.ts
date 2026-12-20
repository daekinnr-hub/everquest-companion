// main/gapsCharacters.ts — EVERY CHARACTER'S GAPS INPUTS, KEPT APART (owner, 2026-10-19;
// shared/gapsAllCharacters.ts has the why and the join).
//
// SAVE. While a character is attached and the engine is live on its log, its raw `gaps`, `loot` and
// `kills` (the live log only, no archive merged) go to one file of its own in the app's data folder,
// `gaps-characters/<characterId>.json`, with the log's head fingerprint, so the archive's
// eligibility rule can later tell which of its segments that snapshot already holds. Nothing is read
// from another character's log and no log is copied, joined or touched: the files are each
// character's results alone.
//
// CHEAP WHEN NOTHING MOVED, RARE WHEN EVERYTHING DOES (perf audit, 2026-10-20). The save used to
// pull all three whole snapshots (about 2 MB on a long log) every two minutes and compare seqs
// after the fetch, then write with a blocking fsync on main; during play that was a 2 MB read
// queued in front of every Combat poll, and the gaps snapshot's own suggestion pass ran on the
// engine's fold thread. Now: the first save comes a minute after launch, then one every ten
// minutes, each skipped without asking the engine unless a cursor moved (gapSourceMoves.ts) or the
// last attempt did not land (gapsCharacterSave.ts). The file is a cache of what the character's own
// log says, rebuilt the next time that character is attached.
//
// ONLY WHAT CHANGED GOES TO DISK (2026-12-05, gapsSavedFile.ts). The first save of an attach writes
// the file whole (durable: temp, flush, rename); every later save appends what changed to the
// journal beside it, `<characterId>.json.journal`, a few KB instead of the whole 2 MB (13-16 MB an
// hour of play before). Every reader reads the file through its journal (`readSavedGapsFile`).
//
// A SAVE ON THE WAY OUT (bug hunt, 2026-11-19). The timers alone left another character's rows up
// to ten minutes behind its play, and a character left before its first save absent until it was
// attached again. So one more save runs before a switch (`switchController.ts leaveLog`, awaited in
// session.ts `tailCharacter`) and when the last window closes (index.ts), while the engine still
// answers for that character. It is bounded by LEAVING_SAVE_MS and can only be lost, never hold up
// the switch or the quit past that. A quit that never closes a window (the updater's install, an OS
// logoff) makes no such save: those have about a second before they are killed.
//
// SERVE. `gaps:allCharacters` answers every OTHER character's inputs (the attached one's the tab
// already has, served live): its saved snapshot with its eligible archive segments folded in when
// Summarize and archive log is on, each cut to the player's day window by whole segments. The
// listing is remembered until a file in either folder changes or the window moves. The attached
// character's own saved files (the file, its journal, a write's temp file) are left out of that key
// and are not read: the answer never holds that character, and its ten-minute save changed the key
// and re-joined everyone (efficiency review, 2026-12-03).

import { app, ipcMain } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { IPC } from '../shared/ipc'
import {
  othersGaps,
  type CharacterGaps,
  type GapSourceModule,
  type SavedGaps,
  type SavedLog
} from '../shared/gapsAllCharacters'
import { HEAD_BYTES, logStampKey, type Segment } from '../shared/logArchive/segment'
import { aliasNamesOf, characterId } from './log/config'
import { getActiveCharacter } from './session'
import { setBeforeSwitch } from './switchController'
import { engineRequest, engineServeReadiness } from './dataServer/engineClientHost'
import { engineGapsWithSamples } from './gapKillFactionSamples'
import { readHeadBytes } from './logArchive/history'
import { logArchiveDir } from './logArchive/liveHistory'
import { listSegments, prewarmSegments } from './logArchive/segmentStore'
import { logArchiveOn } from './storeLogArchive'
import { ownedPayloadFor } from './owned/ownedFor'
import { readProgress } from './store'
import type { OwnershipPayload } from '../shared/planner/ownership'
import { isOwnExport } from '../shared/gapHeld'
import { readSavedGapsFile, savedGapsWriter } from './gapsSavedFile'
import { gapsSaver } from './gapsCharacterSave'
import { logInfo } from './errorLog'
import { withoutNowKnown, type KnownNow } from '../shared/gapsRecheck'
import { inItemDb, itemDb } from './itemLookup'
import { itemKey } from './itemsDb'
import { localMobEntry } from './mobLookupLocal'
import { pagesToday } from './gapsToday'

const FIRST_SAVE_MS = 60 * 1000
const SAVE_EVERY_MS = 10 * 60 * 1000
/** The most a switch or a quit waits for the save of the character being left. */
const LEAVING_SAVE_MS = 2000

/** Where each character's Gaps inputs are saved (the Zone & loot overlay's rare cons read them too: rareSpawnCons.ts). */
export function savedDir(): string {
  return join(app.getPath('userData'), 'gaps-characters')
}

/** The log's identity as the archive's eligibility rule reads it. */
function logIdentity(path: string): SavedLog | null {
  const head = readHeadBytes(path, HEAD_BYTES)
  if (head === null) return null
  let firstStamp: string | null = null
  for (const line of head.toString('latin1').split('\n')) {
    firstStamp = logStampKey(line)
    if (firstStamp !== null) break
  }
  return { headBytes: head.length, headSha256: createHash('sha256').update(head).digest('hex'), firstStamp }
}

/** One module's raw live state, or null when the engine cannot serve it now. */
async function rawModule(module: GapSourceModule): Promise<{ seq: number; state: unknown } | null> {
  try {
    const r = await engineRequest('module.snapshot', { module })
    if (r.module !== module) return null
    // A saved file keeps `gaps` with its kill-faction proof lines: another character's rows show them.
    return { seq: r.seq, state: module === 'gaps' ? await engineGapsWithSamples(r.state) : r.state }
  } catch {
    return null
  }
}

/** The one writer of the saved files: whole at an attach's first save, then the journal (gapsSavedFile.ts). */
let writer: ReturnType<typeof savedGapsWriter> | null = null

/** Save the attached character's Gaps inputs when the engine is live on its log and something moved (gapsCharacterSave.ts). */
export const saveAttachedGaps = gapsSaver({
  ready: () => engineServeReadiness().ok,
  active: getActiveCharacter,
  idOf: characterId,
  readModule: rawModule,
  logIdentity,
  write: async (saved) => {
    writer ??= savedGapsWriter(savedDir())
    await writer.write(saved)
    folderMarks.delete(savedDir())
  },
  log: logInfo
})

/**
 * Every saved character but `except` (the attached one, whose files the answer never uses), each
 * through its journal, read without blocking: a synchronous read here froze the window behind the
 * tab's spinner. An unreadable or foreign file is skipped, never repaired.
 */
async function readSaved(except: string | null): Promise<SavedGaps[]> {
  const dir = savedDir()
  if (!existsSync(dir)) return []
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json') && (except === null || f !== `${except}.json`))
  const read = await Promise.all(
    files.map(async (file) => {
      const s = await readSavedGapsFile(join(dir, file))
      return s !== null && `${s.character}.json` === file ? s : null
    })
  )
  return read.filter((s): s is SavedGaps => s !== null)
}

/**
 * The archive's segments, through `segmentStore`'s parse cache (one parse per file, mtime and
 * size, shared with the history merge): the prewarm reads only a file the cache does not hold,
 * off the main thread, and the listing then only stats. Reading them here ourselves re-parsed
 * ~32 MB on every miss (efficiency review, 2026-12-03).
 */
const readSegments = async (): Promise<Segment[]> => {
  const dir = logArchiveDir()
  await prewarmSegments(dir)
  return listSegments(dir).segments
}

/**
 * What the listing depends on: each file's name, size and time in both folders. The sweep (one
 * readdir plus a stat per file) ran on every ask (audit item 13); it is now taken at most once per
 * `FOLDER_MARK_TTL_MS` per folder, and dropped outright when this process writes a save, so a
 * change of our own is seen at once and an outside change within a few seconds.
 */
const FOLDER_MARK_TTL_MS = 5_000
interface FileMark {
  file: string
  mark: string
}
const folderMarks = new Map<string, { at: number; marks: FileMark[] }>()

/** The folder's mark, with every file whose name starts with `skip` left out of it. */
function folderMark(dir: string, skip: string | null = null): string {
  let known = folderMarks.get(dir)
  const now = Date.now()
  if (known === undefined || now - known.at >= FOLDER_MARK_TTL_MS) {
    known = { at: now, marks: sweepFolder(dir) }
    folderMarks.set(dir, known)
  }
  return known.marks
    .filter((m) => skip === null || !m.file.startsWith(skip))
    .map((m) => m.mark)
    .join('|')
}

function sweepFolder(dir: string): FileMark[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).map((file) => {
    try {
      const s = statSync(join(dir, file))
      return { file, mark: `${file}:${s.size}:${s.mtimeMs}` }
    } catch {
      return { file, mark: file }
    }
  })
}

let cache: { key: string; value: CharacterGaps[] } | null = null

/** Today's committed data, asked of a saved row (shared/gapsRecheck.ts has why). */
const knownNow: KnownNow = (domain, name) => (domain === 'item' ? inItemDb(name) : localMobEntry(name) !== null)
/** Today's catalogs, asked of a saved row about a page the wiki has (shared/gapsRecheckPages.ts). */
const pagesNow = pagesToday((name) => itemDb().get(itemKey(name)) ?? null)

/**
 * The character's OWN inventory export folded as the Gear tab folds it, for "held by" (owner,
 * 2026-10-19). The loader falls back to another character's newest export; that one is refused.
 * Read on every ask: a file the player rewrites is picked up, and it is one small text file each.
 */
function ownInventory(c: CharacterGaps): OwnershipPayload | null {
  try {
    // With that character's collection book in it (main/owned/ownedFor.ts): a collected piece is held.
    const payload = ownedPayloadFor(c.name, c.server, readProgress(characterId(c)).inventoryStorages)
    return isOwnExport(payload.path, aliasNamesOf(c), c.server) ? payload : null
  } catch {
    return null
  }
}

/** Every other character's Gaps inputs, archives folded in when the archive is on, cut at `sinceStamp`. */
export async function allCharacterGaps(sinceStamp: string | null): Promise<CharacterGaps[]> {
  const active = getActiveCharacter()
  const except = active === null ? null : characterId(active)
  const archiveOn = logArchiveOn()
  // The attached character's own saved files (`<id>.json`, its journal, a temp file) are not in the
  // key: `othersGaps` never answers for it.
  const savedMark = folderMark(savedDir(), except === null ? null : `${except}.json`)
  const key = [sinceStamp, except, archiveOn, savedMark, archiveOn ? folderMark(logArchiveDir()) : ''].join('\n')
  if (cache?.key === key) return cache.value.map((c) => ({ ...c, inventory: ownInventory(c) }))
  const [saved, segments] = await Promise.all([readSaved(except), archiveOn ? readSegments() : Promise.resolve([])])
  const unreadable = (id: string, err: unknown): void => logInfo(`[everquest-companion] gaps characters: ${id} could not be joined: ${(err as Error).message}`)
  // A saved list is re-checked against today's data: a page the wiki gained since stops showing.
  const value = othersGaps({ saved, segments }, except, sinceStamp, unreadable).map((one) => ({ ...one, gaps: withoutNowKnown(one.gaps, knownNow, pagesNow) }))
  cache = { key, value }
  return value.map((c) => ({ ...c, inventory: ownInventory(c) }))
}

/** Called once at launch, after the session has started tailing. */
export function startGapsCharacterSaves(): void {
  setTimeout(() => void saveAttachedGaps(), FIRST_SAVE_MS).unref()
  setInterval(() => void saveAttachedGaps(), SAVE_EVERY_MS).unref()
  setBeforeSwitch(saveGapsOnLeaving)
}

/** The bounded save of the attached character, before a switch or a quit. Never rejects. */
export function saveGapsOnLeaving(): Promise<void> {
  return saveAttachedGaps.leaving(LEAVING_SAVE_MS)
}

export function registerGapsCharactersIpc(): void {
  // A failed read is logged here and still rejects: the tab says the read failed (gapsOthersLine.ts).
  ipcMain.handle(IPC.gapsAllCharacters, (_e, sinceStamp: unknown) =>
    allCharacterGaps(typeof sinceStamp === 'string' && sinceStamp.length <= 19 ? sinceStamp : null).catch((err: unknown) => {
      logInfo(`[everquest-companion] gaps characters: read failed: ${(err as Error).message}`)
      throw err
    })
  )
}
