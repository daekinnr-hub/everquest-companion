import { existsSync } from 'fs'
import { join } from 'path'
import type { CharacterRef } from '../../shared/types'
import { characterStem } from '../../shared/characterFileName'
import { charactersIn, newestCharacterIn, parseLogName } from './characterLogs'
import { clearEqDiscoveredRoot, getEqDiscoveredRoot, getEqInstallDir, setEqDiscoveredRoot, storedCharacterIds } from '../store'
import { groupNames, groupOf, priorLogsOf, withGroup, type AliasAware, type AliasGroup } from '../../shared/characterAliases'
import { ALIAS_TTL_MS, aliasGroupsCached } from './characterAliases'
import {
  EQ_ROOT,
  NO_DISCOVERY,
  countCharacterLogs,
  dirHasCharacterLogs,
  discoverEqRoot,
  fixedDrives,
  keptRootIsGood,
  logIsUnderLogsDir,
  normalizeEqDirOverride,
  readLogsDir,
  realOverrideProbes,
  recheckDiscoveredRoot,
  registryInstallCandidates,
  rootHasLogs,
  tailSurvivesRootChange,
  type DiscoveryMemo,
  type DiscoveryProbes,
  type LogsDirRead,
  type NormalizedEqDir,
  type OverrideProbes
} from './discovery'

/**
 * EQ install-dir resolution. The pure, store-free discovery core lives in
 * `discovery.ts` (unit-tested); this module binds it to the persisted override
 * (electron-store `eqInstallDir`) and exposes the ONE resolver every path
 * consumer uses (`effectiveEqRoot` / `eqLogsDir`). Do NOT hardcode the Daybreak
 * path anywhere else — route through here so the override + discovery apply
 * uniformly to log listing/tailing AND the inventory scan.
 */

// Re-export the canonical default + pure discovery pieces so existing importers of
// `../log/config` keep working (EQ_ROOT was imported by inventory/parseInventory).
export {
  EQ_ROOT,
  discoverEqRoot,
  dirHasCharacterLogs,
  rootHasLogs,
  countCharacterLogs,
  logIsUnderLogsDir,
  normalizeEqDirOverride,
  readLogsDir,
  tailSurvivesRootChange,
  type DiscoveryProbes,
  type LogsDirRead,
  type NormalizedEqDir,
  type OverrideProbes
}

/**
 * The env escape hatch: an explicit install dir (tests/dev), highest priority.
 *
 * Each value is offered VERBATIM first — that is the shape the e2e harness supplies
 * (`tests/e2e/logFixture.mts` stages `<tmp>\Logs\eqlog_*.txt` and hands over `<tmp>`),
 * and it must keep resolving on the same first probe it always did. The NORMALIZED
 * reading follows as an additional candidate, so `EQ_INSTALL_DIR` pointed at a `Logs`
 * folder or a log file gets the same tolerance the persisted override now has
 * (JOS-53). `discoverEqRoot` dedupes, so when the two agree nothing is probed twice.
 */
function envCandidates(): string[] {
  const out: string[] = []
  const probes = realOverrideProbes()
  const dir = process.env.EQ_INSTALL_DIR
  if (dir) out.push(dir, normalizeEqDirOverride(dir, probes).root)
  // EQ_LOG_PATH points at a log FILE; its grandparent is the install root
  // (<root>\Logs\eqlog_*.txt). Kept for back-compat with the old override — the
  // literal grandparent join stays first so a path that does not exist yet still
  // yields the same candidate it used to.
  const logPath = process.env.EQ_LOG_PATH
  if (logPath) out.push(join(logPath, '..', '..'), normalizeEqDirOverride(logPath, probes).root)
  return out
}

/**
 * The wall-clock CEILING on one discovery sweep (JOS-112). Measured normal cost is ~150 ms; this
 * bounds the config-dependent pathological case (a huge Uninstall hive, an offline mapped network
 * drive) so a miss falls back to "user picks manually" instead of hanging boot. Generous on
 * purpose — it is a hang guard, not a latency target, and a real slow-but-present install must
 * still be found. The registry phase carries the same deadline so it stops reading more keys.
 */
const DISCOVERY_BUDGET_MS = 6000

/** The real-environment discovery probes (env → registry → drive sweep), ceiling-bounded. */
function realProbes(): DiscoveryProbes {
  return {
    hasLogs: rootHasLogs,
    extraCandidates: () => [
      ...envCandidates(),
      ...registryInstallCandidates(Date.now() + DISCOVERY_BUDGET_MS)
    ],
    fixedDrives,
    budgetMs: DISCOVERY_BUDGET_MS
  }
}

/**
 * MEMOIZED DISCOVERY — measured, not a micro-optimization (docs/plans/chunked-replay.md's
 * blocked-main directive; the evidence is in `.bench/replay.jsonl` and the diagnosis below).
 *
 * `discoverEqRoot(realProbes())` reads eight registry trees and then stats six candidate paths on
 * every fixed drive. It used to SPAWN those eight reads as `reg query … /s` subprocesses over the
 * whole Uninstall hive, MEASURED at ~150 ms, synchronously, on the main process — and it SCALED
 * with the machine: a large Uninstall hive made the reg queries slow, and an offline mapped
 * network drive makes the drive walk block on the SMB timeout (the config-dependent 30 s boot
 * hang a user reported). The registry half is now an in-process read (~6 ms, JOS-184), so what
 * is left to memoize is mostly the disk half — the caching below is unchanged either way, since
 * the drive walk was always the part that could stall for tens of seconds. `resolveEqDir()` is
 * not a startup-only call either: `character:list` runs it while the renderer hydrates (the ONE
 * main-loop stall left in an otherwise chunked replay), the Settings pane runs it, and
 * `presence.ts` runs it on every watcher tick.
 *
 * TWO CACHE LAYERS (JOS-112), each with a self-heal:
 *   * IN-PROCESS: `discovery` memoizes the answer for this process. A cached hit is
 *     RE-VALIDATED with `rootHasLogs` — one readdir — so an install that moves or is uninstalled
 *     under us re-probes immediately rather than serving a dead path forever. A root that fails
 *     that re-check is KEPT unless the sweep finds another (fork #9: a drive that drops out for a
 *     moment comes back), and neither its re-check nor the sweep is repeated inside a minute.
 *   * ACROSS LAUNCHES: a POSITIVE result is persisted (`eqDiscoveredRoot` in the store) so the very
 *     next launch skips the whole sweep — `resolveDiscoveredRoot` (discovery.ts) revalidates it
 *     with the same one readdir, drops it if it no longer holds, and NEVER persists a null.
 *
 * `invalidateEqDiscovery()` drops BOTH layers, and is called when the user changes the manual
 * override (session.ts's `applyEqDirChange`) — the one moment a person can tell us that where EQ
 * lives has changed. Nothing else is cached: `countCharacterLogs` still reads the directory on
 * every call, because "how many characters are there" changes while the app runs.
 */
let discovery: DiscoveryMemo = NO_DISCOVERY

/**
 * The discovered root, by `recheckDiscoveredRoot`'s rule (discovery.ts, fork #9): the first look
 * of a run is the cross-launch cache and then the sweep; after that a root that was good in this
 * run is KEPT across a failed re-check, and the sweep is tried again at most once a minute.
 */
function discoverOnce(): string | null {
  discovery = recheckDiscoveredRoot(discovery, {
    persisted: getEqDiscoveredRoot() ?? null,
    hasLogs: rootHasLogs,
    sweep: () => discoverEqRoot(realProbes()),
    persist: setEqDiscoveredRoot,
    dropPersisted: clearEqDiscoveredRoot,
    now: () => Date.now()
  })
  return discovery.root ?? null
}

/** Forget the discovered root — BOTH the in-process memo and the persisted value — so the next
 *  resolution probes the machine again. Called when the manual override changes. */
export function invalidateEqDiscovery(): void {
  discovery = NO_DISCOVERY
  rootsMemo = undefined
  clearEqDiscoveredRoot()
}

/**
 * CHEAP re-discovery, for the idle rescan only (session.ts `watchForFirstLog`).
 *
 * `discoverOnce` memoizes a NULL result too, which is right for the full sweep but
 * wrong for a machine that simply had no `eqlog_*.txt` yet: the player types `/log on`, the log
 * appears, and discovery's own predicate ("a Logs dir with a character log in it") would now
 * succeed — except nothing re-probes. So the idle path re-runs discovery with the FS half only:
 * env candidates + the drive sweep, no registry reads at all. That is a dozen `existsSync`
 * calls, affordable every couple of seconds, and it covers the install that discovery could
 * always have found and simply looked for too early. A manual override needs no discovery at
 * all and returns immediately; a memoized root that still has logs is left alone.
 */
export function refreshEqDiscoveryCheaply(): void {
  if (getEqInstallDir()?.trim()) return
  // Not `rootHasLogs(root)` alone: a root marked bad is not read on every tick (keptRootIsGood).
  if (keptRootIsGood(discovery, rootHasLogs)) return
  const found = discoverEqRoot({
    hasLogs: rootHasLogs,
    extraCandidates: envCandidates,
    fixedDrives,
    budgetMs: DISCOVERY_BUDGET_MS
  })
  // A positive find is persisted too (JOS-112), so the install this rescan finally caught is
  // skipped-to directly on the next launch rather than re-swept.
  if (found) {
    discovery = { root: found, sweptAt: null }
    rootsMemo = undefined
    setEqDiscoveredRoot(found)
  }
}

// ---------------------------------------------------------------------------
// Effective-root resolver — the ONE entry point every path consumer uses.
// ---------------------------------------------------------------------------

export type EqDirSource = 'manual' | 'auto' | 'default'

export interface ResolvedEqDir {
  /** The effective install root in use. */
  root: string
  /** The directory the `eqlog_*.txt` files live in — `<root>\Logs` as the game spells it. */
  logsDir: string
  /** How `root` was chosen: a saved override, auto-discovery, or the fallback. */
  source: EqDirSource
  /** Number of `eqlog_*.txt` character logs found under `logsDir` (0 = none, or unread). */
  characterCount: number
  /** How reading `logsDir` went — a FAILED read is not "no logs" (JOS-82). */
  readable: 'ok' | 'missing' | 'unreadable'
  /** The OS errno when `readable === 'unreadable'` (e.g. 'EPERM'). Undefined otherwise. */
  readError?: string
}

/** Fold one `readLogsDir` answer into the count + verdict every consumer reads. */
function describeLogsDir(logsDir: string): Pick<
  ResolvedEqDir,
  'characterCount' | 'readable' | 'readError'
> {
  const read = readLogsDir(logsDir)
  if (read.ok) return { characterCount: read.count, readable: 'ok' }
  if (read.reason === 'missing') return { characterCount: 0, readable: 'missing' }
  return { characterCount: 0, readable: 'unreadable', readError: read.code }
}

/**
 * Resolve the effective EQ install root: the persisted manual override if set,
 * else auto-discovery, else the canonical default (so the UI always has a path
 * to show even on a machine with no install yet). This is the single source of
 * truth for `effectiveEqRoot()` / `eqLogsDir()` and the Settings panel.
 *
 * THE OVERRIDE IS NORMALIZED, NOT TRUSTED (JOS-53). `normalizeEqDirOverride` decides
 * what the path the user picked actually IS — install root, `Logs` folder, or a log
 * file — because two prod reports proved that "the folder with my log in it" is a
 * reading a reasonable person picks and the old verbatim-as-root reading answered it
 * with a silent `…\Logs\Logs` and "no logs detected". Normalizing HERE, at resolution
 * time rather than at save time, is also what makes an override that is already
 * persisted in a broken shape start working on upgrade with no re-save.
 *
 * Discovery is untouched by this: it returns a root by construction (its predicate IS
 * `<root>\Logs` holding a log), and so does the default.
 */
export function resolveEqDir(): ResolvedEqDir {
  const roots = resolveEqRoots()
  return { ...roots, ...describeLogsDir(roots.logsDir) }
}

type EqRoots = Pick<ResolvedEqDir, 'root' | 'logsDir' | 'source'>

/**
 * The root and logs dir, held for `ROOTS_TTL_MS` per override value.
 *
 * `effectiveEqRoot()` is asked for every spell-gem image the overlays draw, every output-file
 * lookup and every character listing, and each answer cost the override probes or discovery's
 * re-validating `readdir` of the Logs folder (2026-11-06 whole-app review, main item 3). The
 * self-heal that re-validation buys — an install moved or removed under a running app — is kept,
 * at most five seconds late. A changed override is seen at once, since it is the memo's key, and
 * `invalidateEqDiscovery` and the idle rescan drop the memo with the discovery it was built on.
 * The logs-dir read (`describeLogsDir`) is not memoized: its character count is what the Settings
 * pane and `character:list` read fresh.
 */
const ROOTS_TTL_MS = 5_000
let rootsMemo: { at: number; override: string | undefined; roots: EqRoots } | undefined

function resolveEqRoots(): EqRoots {
  const trimmed = getEqInstallDir()?.trim()
  const override = trimmed === undefined || trimmed === '' ? undefined : trimmed
  const now = Date.now()
  if (rootsMemo && rootsMemo.override === override && now - rootsMemo.at < ROOTS_TTL_MS) {
    return rootsMemo.roots
  }
  let roots: EqRoots
  if (override) {
    const { root, logsDir } = normalizeEqDirOverride(override, realOverrideProbes())
    roots = { root, logsDir, source: 'manual' }
  } else {
    const discovered = discoverOnce()
    const root = discovered ?? EQ_ROOT
    const source: EqDirSource = discovered ? 'auto' : 'default'
    roots = { root, logsDir: join(root, 'Logs'), source }
  }
  rootsMemo = { at: now, override, roots }
  return roots
}

/** The effective install root (override ?? discovery ?? default). */
export function effectiveEqRoot(): string {
  return resolveEqRoots().root
}

/** The effective `<root>\Logs` directory every log consumer reads from. */
export function eqLogsDir(): string {
  return resolveEqRoots().logsDir
}

// ---------------------------------------------------------------------------
// Character-log listing / active-character resolution (now dir-resolver-driven).
// ---------------------------------------------------------------------------

// WHICH ENTRIES ARE LOGS, and which is the newest, is `characterLogs.ts` (files only, links
// followed): store-free, so a test can list a temp folder. This file hands it the folder.
export { parseLogName }

/**
 * The install's alias groups: one character per server, however many names (Rulers of Kunark,
 * shared/characterAliases.ts). Read from the game folder, the logs and their archive, kept a few
 * seconds (log/characterAliases.ts).
 */
export function aliasGroups(): AliasGroup[] {
  return aliasGroupsCached(() => {
    const { root, logsDir } = resolveEqRoots()
    return { root, logsDir, archiveDir: join(logsDir, 'companion-archive'), storedIds: storedCharacterIds() }
  })
}

/** `c` with its alias group's primary and names, when the name has a group of several. */
export function withAliases<T extends { name: string; server: string }>(c: T): T & AliasAware {
  const own = c as T & AliasAware
  if (own.aliases !== undefined) return own
  return withGroup(c, groupOf(aliasGroups(), c.name, c.server))
}

/** Every name of `c`'s character (the name alone when it has no group). */
export function aliasNamesOf(c: { name: string; server: string }): readonly string[] {
  return groupNames(withAliases(c))
}

/**
 * Stable id for a character (used to key per-character progress): `<primary>_<server>`, lower-cased.
 * Every name of an alias group gets the PRIMARY's id, so a character's progress, marks, held items
 * and archive are one whichever name is in play. A name with no group is its own primary: the id is
 * what it always was.
 */
export function characterId(c: { name: string; server: string; primary?: string }): string {
  const primary = c.primary ?? withAliases(c).primary ?? c.name
  return characterStem({ name: primary, server: c.server }).toLowerCase()
}

/**
 * What an attach tells the engine about the character's other names (Rulers of Kunark aliases):
 * their logs, folded with this one as one history (`priorLogs`), and the key its ledgers are filed
 * under (`characterKey`, the primary's id). Nothing for a character with one name: the attach is
 * exactly what it always was.
 */
export function attachGroupOf(c: CharacterRef | null): AttachGroup {
  if (c === null) return {}
  const ref = withAliases(c)
  // One name (every player before aliases): no folder read at all.
  if (ref.aliases === undefined) return {}
  const now = Date.now()
  if (groupMemo !== null && groupMemo.logPath === ref.logPath && now - groupMemo.at >= 0 && now - groupMemo.at < ALIAS_TTL_MS) return groupMemo.group
  const priorLogs = priorLogsOf(ref, charactersIn(eqLogsDir()))
  const group = priorLogs.length === 0 ? { characterKey: characterId(ref) } : { priorLogs, characterKey: characterId(ref) }
  groupMemo = { logPath: ref.logPath, at: now, group }
  return group
}

export interface AttachGroup {
  priorLogs?: string[]
  characterKey?: string
}

/** The last answer of `attachGroupOf`: the archive's merge asks on every read (ALIAS_TTL_MS). */
let groupMemo: { logPath: string; at: number; group: AttachGroup } | null = null

/** All detected character logs, most-recently-played first, each with its alias group. */
export function listCharacters(): CharacterRef[] {
  return charactersIn(eqLogsDir()).map((c) => withAliases(c))
}

/**
 * Locate the active character log. Preference order:
 * 1. an explicit override (env EQ_LOG_PATH)
 * 2. the most recently modified eqlog_*.txt in the effective Logs dir
 * Returns null when nothing is found (fresh machine — the UI shows an empty
 * state pointing at the Settings gear rather than erroring).
 */
export function resolveActiveCharacter(): CharacterRef | null {
  const override = process.env.EQ_LOG_PATH
  if (override && existsSync(override)) {
    return parseLogName(override) ?? { name: 'Unknown', server: 'unknown', logPath: override }
  }
  const newest = newestCharacterIn(eqLogsDir())
  return newest === null ? null : withAliases(newest)
}
