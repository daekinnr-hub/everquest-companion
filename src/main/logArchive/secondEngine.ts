// main/logArchive/secondEngine.ts — FOLD ONE LOG WITH A SECOND ENGINE PROCESS (step 5.4).
//
// The app's supervisor is written for one engine: it restarts it, watches its health and hands its
// port to every reader. A refold needs none of that, so this file starts the same binary on its own,
// by the same contract (token as the first line on stdin, the port announced on stdout, closing
// stdin is the shutdown), folds one log, reads every module's snapshot and stops it. Nothing here
// touches the app's engine, its client or its files.
//
// NO STATE FOLDER BY DEFAULT. The attach carries no `stateDir`, so the second engine reads and writes
// neither the resist ledger nor the message register (the schema's "absent means no persistence").
//
// THE APP'S KNOWLEDGE GOES FIRST, as the app's own client does it (`pushAllDefines`): alert
// definitions, buff trust, respawn watches and the character's combo and roster edits change what a
// fold produces, so they are handed over before the attach.
//
// FIGHTS (step 4.15): asked for, every fight's summary is read after the modules, as the capture
// reads it, so a refresh brings an archive's fight list up to this build too.
//
// RESPAWN HISTORY (step 4.14): asked for, the fold's learned respawn rows of every remembered mob
// are read after the modules, as the capture reads them (`respawnHistory.ts`, `respawn.history`).
//
// A STATE FOLDER ONLY WHEN ASKED (2026-12-08, aliases): the archive of one name's log gives this engine a
// temp state folder of its own and reads its resist and message buckets after its first write
// (`stateDir`, `beforeStop`); that folder is the temp install's, never the app's `userData`.
//
// Electron-free: the caller names the binary and the defines, and hands in the spawn, which is
// `engineHost.ts spawnEngineProcess` (the one module that launches the engine).

import { constants, setPriority } from 'node:os'
import { createEngineClient, type EngineClient } from '../../shared/dataServer/client'
import { createNdjsonTransport } from '../../shared/dataServer/ndjson'
import type { ClientMessage, EngineMessage, HealthResult } from '../../shared/dataServer/protocol.generated'
import type { ParamsFor } from '../../shared/dataServer/ops'
import type { SegmentModule } from '../../shared/logArchive/segment'
import { parseAnnounce } from '../dataServer/engineProtocol'
import { connectToEngine } from '../dataServer/socketChannel'
import { readLines, type SupervisedStream } from '../dataServer/supervisorChild'
import { mintToken } from '../dataServer/token'
import type { DefineOp } from '../dataServer/definePush'
import type { RespawnRow } from '../../shared/respawn'
import { historyKeys, historyRowsOf, readRespawnHistory } from './respawnHistory'
import type { SegmentSummary } from '../../shared/combat'
import { ALL_FIGHTS, capturedFights } from '../../shared/logArchive/mergeFights'
import { capturedState } from '../../shared/logArchive/capturedShape'

/** What this file needs of a child process; Node's `ChildProcess` is one. */
export interface EngineProcess {
  readonly pid?: number
  readonly exitCode: number | null
  readonly signalCode: string | null
  readonly stdin: { write(chunk: string): unknown; end(): unknown } | null
  readonly stdout: SupervisedStream | null
  readonly stderr: SupervisedStream | null
  on(event: 'exit', listener: (code: number | null) => void): unknown
  on(event: 'error', listener: (err: Error) => void): unknown
  once(event: 'exit', listener: () => void): unknown
  removeAllListeners(event: 'exit'): unknown
  kill(): unknown
}

export interface SecondFoldRequest {
  /** The engine binary: the one the app is running, so both folds come from the same build. */
  bin: string
  spawn: (bin: string) => EngineProcess
  /** The log to fold. */
  logPath: string
  /** Its length; the fold is done when the engine has read to here and gone live. */
  bytes: number
  modules: readonly string[]
  /** The app's knowledge, each as its define command, in the order the app sends them. */
  defines: readonly { op: DefineOp; params: unknown }[]
  clock: ParamsFor<'session.attach'>['clock']
  /** How long the whole fold may take before it is given up. */
  timeoutMs: number
  /** Also read every remembered mob's learned respawn rows (step 4.14). */
  respawnHistory?: boolean
  /** Also read every fight's summary (step 4.15). */
  fights?: boolean
  /** A state folder of its own (the attach's `stateDir`), its buckets filed under `characterKey`: the
   *  archive of one name's log takes that log's resist and message buckets from it (refold.ts
   *  `foldLogAlone`). Absent: no state folder, nothing read or written, as before. */
  stateDir?: string
  characterKey?: string
  /** Awaited with what was read, while the engine still runs (refold.ts `foldLogAlone`: the archive's move, then
   *  its first state write). */
  beforeStop?: (fold: SecondFold) => Promise<unknown>
}

export interface SecondFold {
  modules: Record<string, SegmentModule>
  /** From the attach to the engine going live on the whole log. */
  foldMs: number
  events: number
  /** Present when asked for: the learned rows, or null when they could not be read. */
  respawnHistory?: RespawnRow[] | null
  /** Present when asked for: every fight's summary, or null when the list could not be read. */
  fights?: SegmentSummary[] | null
}

const ANNOUNCE_MS = 10_000
const POLL_MS = 250

/** Start the binary and wait for its port. */
function launch(req: SecondFoldRequest, token: string): Promise<{ child: EngineProcess; port: number }> {
  const child = req.spawn(req.bin)
  return new Promise((resolve, reject) => {
    // A launch that fails never reaches foldWithSecondEngine's `finally`, so it stops the child here.
    const fail = (err: Error): void => {
      clearTimeout(timer)
      child.stdin?.end()
      child.kill()
      reject(err)
    }
    const timer = setTimeout(() => fail(new Error('the second engine did not announce a port')), ANNOUNCE_MS)
    child.on('error', fail)
    child.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`the second engine exited early (code ${String(code)})`))
    })
    readLines(child.stdout, (line) => {
      const a = parseAnnounce(line)
      if (a === null) return
      clearTimeout(timer)
      resolve({ child, port: a.port })
    })
    // Its own drain, so a chatty stderr can never fill the pipe and stall the fold.
    readLines(child.stderr, () => undefined)
    child.stdin?.write(`${token}\n`)
  })
}

/** Below normal, as the app's own engine runs: a refold must not compete with the game. */
function lowerPriority(child: EngineProcess): void {
  try {
    if (child.pid !== undefined) setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL)
  } catch {
    // Best effort; the fold is the same at any priority.
  }
}

function done(h: HealthResult, req: SecondFoldRequest): boolean {
  return h.status === 'live' && (h.mark?.offset ?? 0) >= req.bytes
}

async function waitLive(client: EngineClient, req: SecondFoldRequest, began: number): Promise<HealthResult> {
  for (;;) {
    const h = await client.request('session.health', {})
    if (done(h, req)) return h
    if (Date.now() - began > req.timeoutMs) throw new Error(`the refold did not finish in ${String(Math.round(req.timeoutMs / 1000))} s`)
    await new Promise((r) => setTimeout(r, POLL_MS))
  }
}

async function snapshotAll(client: EngineClient, modules: readonly string[]): Promise<Record<string, SegmentModule>> {
  const out: Record<string, SegmentModule> = {}
  for (const module of modules) {
    try {
      const r = await client.request('module.snapshot', { module })
      if (r.module !== module) continue
      // Kept as the app's own capture keeps it (actions.ts): what is served apart put back in place.
      const read = async (m: string): Promise<unknown> => (await client.request('module.snapshot', { module: m })).state
      out[module] = { seq: r.seq, state: await capturedState(module, r.state, read) }
    } catch {
      // A module this build does not have; the capture skips it the same way.
    }
  }
  return out
}

async function foldOn(client: EngineClient, req: SecondFoldRequest): Promise<SecondFold> {
  for (const d of req.defines) {
    try {
      await client.request(d.op, d.params as never)
    } catch {
      // Refused here exactly as the app's own engine refuses it (`pushDefine` notes it and goes
      // on), so both folds run under the same rules.
    }
  }
  const began = Date.now()
  const state = req.stateDir === undefined ? {} : { stateDir: req.stateDir, ...(req.characterKey === undefined ? {} : { characterKey: req.characterKey }) }
  await client.request('session.attach', { logPath: req.logPath, clock: req.clock, ...state })
  const h = await waitLive(client, req, began)
  const foldMs = Date.now() - began
  const modules = await snapshotAll(client, req.modules)
  const out: SecondFold = { modules, foldMs, events: h.events ?? 0 }
  if (req.fights === true) out.fights = await foldFights(client)
  if (req.respawnHistory === true) out.respawnHistory = await foldRespawnHistory(client, modules)
  await req.beforeStop?.(out)
  return out
}

/** Step 4.15: every fight's summary, as the capture takes it. */
async function foldFights(client: EngineClient): Promise<SegmentSummary[] | null> {
  try {
    const r = await client.request('combat.snapshot', { opts: { maxSegments: ALL_FIGHTS } })
    return capturedFights((r.snapshot as { segments?: unknown }).segments)
  } catch {
    return null
  }
}

/** Step 4.14 on this engine: the same read as the capture's. */
function foldRespawnHistory(client: EngineClient, modules: Record<string, SegmentModule>): Promise<RespawnRow[] | null> {
  return readRespawnHistory(historyKeys(modules.kills?.state, modules.respawn?.state), {
    rows: async (keys) => historyRowsOf(await client.request('respawn.history', { keys }))
  })
}

/** Close stdin (the shutdown signal); kill it if it has not gone within two seconds. Resolves once
 *  it has exited, so the caller can remove the folder the engine had open. */
function stop(child: EngineProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve()
  return new Promise((resolve) => {
    const kill = setTimeout(() => child.kill(), 2_000)
    child.once('exit', () => {
      clearTimeout(kill)
      resolve()
    })
    child.stdin?.end()
  })
}

/** Fold `req.logPath` in a fresh engine process and read every module back. Always stops it. */
export async function foldWithSecondEngine(req: SecondFoldRequest): Promise<SecondFold> {
  const token = mintToken()
  const { child, port } = await launch(req, token)
  child.removeAllListeners('exit')
  lowerPriority(child)
  const client = createEngineClient({ token })
  try {
    const channel = await connectToEngine(port, 5_000)
    client.attach(createNdjsonTransport<ClientMessage, EngineMessage>(channel))
    return await foldOn(client, req)
  } finally {
    client.close()
    await stop(child)
  }
}
