// updater.ts — TRANSPARENT auto-update via electron-updater
// (Task #27; UX rework #55; the invisible-update rework is Task #60).
//
// GOAL (user's words): "transparent upgrades where you can click a button to
// restart to automatically use the new version. silent background download and
// install, transparently cleanly … they don't put the installer in your face
// over and over." That is the Discord / VS Code / Claude Code model, and on
// Windows it is achievable ONLY because of the installer shape we already ship
// (per-user one-click NSIS). See the research block below for why.
//
// SHAPE OF THE FLOW
//   1. Check on a lazy cadence (shared/update.ts: ~45s after launch, then every
//      4h +/- 25% jitter, exponential backoff on failure). Never a modal.
//   2. On `update-available` we start the download OURSELVES (autoDownload is
//      off — see "why autoDownload is off" below) into electron-updater's cache.
//   3. On `update-downloaded` the build is STAGED, not installed. The left-nav
//      chip lights up gold; a single 8s toast fires once. Nothing else happens.
//   4. Either the user clicks the chip -> `update:install` -> quitAndInstall,
//      or they never do and `autoInstallOnAppQuit` applies it silently the next
//      time they close the app. Both paths are UI-less.
//
// DEV GUARD: electron-updater throws ("app-update.yml not found") when the app
// is not packaged. We skip the machinery in that case (`npm run dev` stays
// quiet) but still answer the read/no-op IPCs so the UI renders identically.
//
// ===========================================================================
// RESEARCH (Task #60) — verified against the INSTALLED electron-updater@6.8.9
// and app-builder-lib sources in node_modules, not against the docs site. The
// published docs describe a newer API (`quitAndInstall(…, waitUntilNextLaunch)`,
// `autoInstallEvent`) that DOES NOT EXIST in 6.8.9
// (electron-updater/out/BaseUpdater.d.ts:9 declares only
// `quitAndInstall(isSilent?, isForceRunAfter?)`). Re-verify on upgrade.
//
// --- 1. Does an installer window EVER appear for us? -----------------------
// YES — but only on one code path, and we do not take it.
//
// electron-updater/out/NsisUpdater.js:101-149 builds the installer argv:
//     args = ["--updated"]
//     if (isSilent)        args.push("/S")
//     if (isForceRunAfter) args.push("--force-run")
//
// app-builder-lib/templates/nsis/installSection.nsh:14-33, inside `!ifdef
// ONE_CLICK` (which our `oneClick: true` defines — NsisTarget.js:380):
//     ${IfNot} ${Silent}
//       SpiderBanner::Show /MODERN /ICON …
//       SendMessage $0 ${WM_SETTEXT} 0 "STR:$(installing)"
//     ${endif}
// `${Silent}` is NSIS's own built-in, set by `/S`. So:
//
//   quitAndInstall()          -> `--updated --force-run`   VISIBLE installer
//                                (isSilent=false makes isForceRunAfter default
//                                to autoRunAppAfterInstall — BaseUpdater.js:13-27)
//   quitAndInstall(true,true) -> `--updated /S --force-run`  NO UI, relaunches
//   autoInstallOnAppQuit      -> `--updated /S`              NO UI, no relaunch
//                                (BaseUpdater.js:69-90, `this.install(true,false)`)
//
// => MITIGATION, and it is the whole ballgame: NEVER call bare quitAndInstall().
//    We call quitAndInstall(true, true). Both of our paths are UI-less.
//
// `--updated` is the second suppressor. allowOnlyOneInstallerInstance.nsh:50-79:
// if the app is still running, the installer shows a MessageBox — UNLESS
// ${isUpdated}, in which case it sleeps 1s and taskkills quietly. The process
// probe uses nsExec (windowless), so no console flash either.
// NOTE: the relaunched app receives `--updated` in process.argv
// (common.nsh:123-132) — our argv handling must tolerate it (it does; we read
// env, not flags).
//
// --- 2. Elevation: none, and structurally so ------------------------------
// `perMachine: false` means NsisTarget.js:412-419 never defines
// INSTALL_MODE_PER_ALL_USERS, so installer.nsi:19-21 compiles
// `RequestExecutionLevel user` — no UAC manifest exists in the exe at all.
// Separately NsisTarget.js:290-292 only writes `isAdminRightsRequired` into
// latest.yml `if (isPerMachine && …)`, so the flag is absent, DownloadedUpdate-
// Helper.js:61 records false, and NsisUpdater.js:126-130's elevate.exe branch is
// never taken. The ONLY residual elevation path is the spawn-failure fallback
// (NsisUpdater.js:131-147: UNKNOWN/EACCES -> elevate.exe -> UAC). This is why
// AGENTS.md says never flip perMachine — it would turn every update into a UAC
// prompt AND make oneClick installs elevate.
//
// --- 3. Staged vs installed ----------------------------------------------
// "Downloaded" means an exe is sitting in
// %LOCALAPPDATA%\<updaterCacheDirName>\pending\ next to update-info.json
// (AppUpdater.js:545-554 + AppAdapter.js:11-12; DownloadedUpdateHelper.js:30-65).
// The install dir is untouched until that exe is spawned. The staged file
// survives app restarts — which is what makes "ignore the chip forever" safe.
//
// --- 4. Differential/blockmap downloads ----------------------------------
// On by default; reuses blocks from %LOCALAPPDATA%\<cache>\installer.exe against
// the previous release's .blockmap (AppUpdater.js:643-712). Every failure mode
// (missing old release, size mismatch, blockmap version mismatch) is caught at
// AppUpdater.js:704-711 -> "fallback to full download". So a broken differential
// costs bandwidth, never correctness. GitHub forces one sequential Range request
// per op (GitHubProvider.js:14-17, "because GitHib uses S3").
//
// --- 5. GitHub feed cost + rate limiting ----------------------------------
// GitHubProvider deliberately AVOIDS api.github.com ("do not use API for GitHub
// to avoid limit" — GitHubProvider.js:158-175). One check = 3 plain github.com
// GETs: releases.atom, (only when allowPrerelease=false) releases/latest, and
// releases/download/<tag>/latest.yml. So the documented 60/hr unauthenticated
// API limit does not apply; undocumented abuse-detection limits do, which is
// exactly what the jittered multi-hour cadence is for. Asset downloads 302 to
// objects.githubusercontent.com and are CDN-cacheable (util.js:18-28 skips the
// no-cache query for GitHub).
//
// --- 6. The trap that bit the old code -----------------------------------
// (a) SETTING autoUpdater.channel SILENTLY FORCES allowDowngrade = true
//     (AppUpdater.js:44). We set `channel` on every launch, so downgrades were
//     enabled the whole time — a re-published/rolled-back release could have
//     walked an install BACKWARDS. `applyChannel` now resets it to false.
// (b) `update-downloaded` IS RE-EMITTED on every check that resolves to an
//     already-staged file (DownloadedUpdateHelper.js:33-52 -> BaseUpdater.js:
//     31-35 always calls dispatchUpdateDownloaded + addQuitHandler). Any UI that
//     fires on that event re-fires on every poll — that is precisely the
//     "installer in your face over and over" the user complained about. Ours is
//     state-driven, the toast dedupes per version, and we stop checking once
//     ready.
// (c) Re-validating a staged file RE-HASHES the whole installer (sha512,
//     DownloadedUpdateHelper.js:88-131) on every check. Another reason to stop
//     polling once ready, and to poll in hours not minutes.
// (d) checkForUpdatesAndNotify() pops a native OS toast (AppUpdater.js:286-313).
//     Never use it.
// (e) disableWebInstaller defaults to false and logs a nag on EVERY download
//     (NsisUpdater.js:44-46). We ship an NSIS target, so set it true.
// (f) A failed download retry calls removeFileIfAny -> emptyDir(pending)
//     (AppUpdater.js:609-616) — it DESTROYS a previously staged update. One more
//     reason the retry count is bounded rather than infinite.
//
// --- 7. What the "invisible" apps actually do ----------------------------
// Squirrel.Windows (Discord's lineage) makes the same two bets we do: per-user
// install under %LocalAppData% so there is no UAC, and apply-on-next-launch so
// the user never watches an installer. VS Code's cadence
// (abstractUpdateService.ts) is a first check 30s after startup then hourly;
// Chrome/Omaha wakes hourly and compares against a configured minimum period.
// Ours is deliberately lazier than all of them — see shared/update.ts.
// Failure modes they all share, and how we cover them: partial download (sha512
// + temp-file rename, then our bounded retry), version skew (our isStaleVersion
// guard + we never persist a 'ready' state across restarts), update loops (the
// bounded attempt counter; electron-updater's own quitAndInstallCalled latch is
// per-process and gives no cross-restart protection), rate limiting (jittered
// backoff).

import { app, ipcMain, powerMonitor, type BrowserWindow } from 'electron'
// TYPES ONLY at the top: the library is required by `loadLibrary`, on first need.
import type * as ElectronUpdater from 'electron-updater'
import type { AppUpdater } from 'electron-updater'
import { IPC } from '../shared/ipc'
import { PERSONAL_BUILD } from './channel'
import type { UpdateChannel, UpdateStatus } from '../shared/types'
import {
  MAX_DOWNLOAD_ATTEMPTS,
  SIGNATURE_BLOCKED_PAUSED_MESSAGE,
  checkFollowUpPhase,
  describeUpdateFailure,
  isInterruptedFailure,
  isNewerVersion,
  isStaleVersion,
  nextCheckDelayMs,
  rescheduleAfterUpdateError,
  shouldRearmStagedBuild,
  shouldRetryCheck
} from '../shared/update'
import { logError, logInfo, logWarn } from './errorLog'
import {
  UPDATER_LIBRARY_SOURCE,
  UPDATER_LOG_PREFIX,
  logUpdateFailure,
  routeUpdaterLibraryError,
  type UpdateLogSinks,
  type UpdateStep
} from './updateLog'
import { getUpdateChannel, getUpdateLastCheckedAt, setUpdateLastCheckedAt } from './store'
import { clearInstalledPendingUpdate, updaterCacheDir } from './updateCacheCleanup'
import {
  getAutoUpdateOff,
  getUpdateStagedVersion,
  setAutoUpdateOff,
  setUpdateStagedVersion
} from './storeAutoUpdate'

/**
 * electron-updater, REQUIRED ON FIRST NEED (efficiency review 2026-12-03, Startup). A top-level
 * import loaded it, and its dependency tree, during main's evaluation: 130-190 ms warm and up to
 * ~1.9 s cold, before the window, on every launch, dev included, where it never runs. It is now
 * required by `initUpdater`'s packaged path when the first check is about to run (the startup check
 * waits ~45 s anyway), and every use below is reached only after that.
 */
let autoUpdater: AppUpdater
/** Set once `loadLibrary` has required and configured it. */
let libraryLoaded = false

/**
 * THE TWO SINKS `updateLog.ts` ROUTES THROUGH (JOS-295). They are handed over rather than
 * imported there so the whole routing rule stays drivable from a node test with no Electron in
 * the process; this is the one place that knows they are `errorLog`'s.
 */
const LOG_SINKS: UpdateLogSinks = { error: logError, warn: logWarn }

/**
 * electron-updater's own narration, mapped onto our sinks (JOS-295). Its default logger is
 * `console` (AppUpdater.js:179), which in a packaged app prints full stacks to a stdout nobody
 * captures. `updateLog.ts` carries the whole argument for the mapping — including why `debug` is
 * deliberately absent and why the constructor's error ECHO is dropped rather than filed twice.
 */
const LIBRARY_LOGGER = {
  info: (message?: unknown): void => {
    logInfo(UPDATER_LOG_PREFIX, message)
  },
  warn: (message?: unknown): void => {
    logWarn(UPDATER_LOG_PREFIX, message)
  },
  error: (message?: unknown): void => {
    switch (routeUpdaterLibraryError(message)) {
      case 'drop':
        return
      case 'warn':
        logWarn(UPDATER_LOG_PREFIX, message)
        return
      default:
        logError(UPDATER_LIBRARY_SOURCE, message)
    }
  }
}

let timer: ReturnType<typeof setTimeout> | null = null
/** "Update automatically" is off: no background checks, downloads or apply-on-quit. */
let autoUpdateOff = false
/** Re-applies the switch to the live machinery; set only in a packaged build. */
let applyAutoUpdate: (() => void) | null = null

/** The last status pushed — the single source of truth behind `update:getStatus`. */
let lastStatus: UpdateStatus = { state: 'idle' }
/** Epoch millis of the last COMPLETED check (available / not-available / error). */
let lastCheckedAt: number | undefined
/** Checks that ended in an error since the last successful one — drives the backoff. */
let consecutiveFailures = 0
/** Automatic download attempts per version — the anti-loop guard (see below). */
const downloadAttempts = new Map<string, number>()
/** The version we asked electron-updater to download, while it is in flight. */
let downloading: string | null = null
/**
 * Set once this session's downloads have been failing on THIS PC'S POWERSHELL (JOS-421) — the
 * code-signature check that answers nothing (shared/update.ts's block reads the source).
 *
 * It exists to change ONE sentence: when the bounded automatic retries are spent, the paused
 * message otherwise says `Download of v1.5.0 failed 3 times - paused`, which is true and tells a
 * user with an over-eager antivirus nothing they can act on. Sticky rather than per-failure,
 * because the state it describes is "this session's downloads keep dying that way"; cleared by a
 * download that actually lands and by a manual check.
 */
let downloadBlocked = false
/**
 * Set when we start a check, cleared by `checkDone` (the verdict) — it both stops
 * two checks overlapping and tells the `catch` in `runCheck` whether the 'error'
 * event already accounted for this failure, so one failure counts exactly once.
 */
let checkInFlight = false
/**
 * Attempts the CURRENT check has already burned (JOS-211). A malformed/empty feed
 * body buys exactly one more — `shouldRetryCheck` owns that policy.
 */
let checkAttempts = 0
/**
 * Set when a failure has been classified as retryable and swallowed: no verdict was
 * pushed, no failure was counted, and `runCheck`'s loop is expected to go round again.
 * It is the handshake between the 'error' EVENT and the `checkForUpdates()` REJECTION,
 * which both fire for the same failure — exactly like `checkInFlight`.
 */
let retryPending = false
/**
 * The newer version a finished download left on disk, REMEMBERED ACROSS LAUNCHES. 'ready' itself
 * is never persisted (a check in this session has to re-arm it, see `initUpdater`), so without
 * this a launch with the switch off, where no check runs, forgot the build and the app read as up
 * to date. It rides on every status as `stagedVersion`; the words are shared/update.ts's.
 */
let stagedVersion: string | undefined

/** Set or clear the remembered build. Written only on a change; a failed write holds for the session. */
function rememberStaged(version: string | undefined): void {
  if (version === stagedVersion) return
  stagedVersion = version
  try {
    setUpdateStagedVersion(version)
  } catch {
    // A store write must never break the update flow.
  }
}

/**
 * Checks and downloads cut short since the last check that completed. It bounds the short retry
 * (shared/update.ts `checkFollowUpPhase`), so a network that keeps changing is not polled forever.
 */
let interruptedInARow = 0
/**
 * True once a download has landed in this session with install-on-close ON, which is the only
 * moment electron-updater registers its quit handler (BaseUpdater.js `addQuitHandler`).
 */
let quitArmed = false

/**
 * THE SWITCH WAS TURNED ON WITH A BUILD ALREADY DOWNLOADED. That build landed while
 * `autoInstallOnAppQuit` was false, so no quit handler exists, and the check the switch starts
 * returns at once on 'ready'. `downloadUpdate()` re-resolves the cached file (no network: it
 * validates the file on disk) and runs the callback that registers the handler. `downloading`
 * stays unset, so the re-emitted 'update-downloaded' counts nothing and re-pushes 'ready'.
 * The caller sets the flag first.
 */
function rearmApplyOnQuit(): void {
  if (!shouldRearmStagedBuild({ quitArmed, autoUpdateOff, state: lastStatus.state })) return
  void autoUpdater.downloadUpdate().catch(() => undefined)
}

/** Launch: read the remembered build back, and drop it once this build is that version or newer. */
/**
 * After a SUCCESSFUL update only: drop the second installer copy in the updater's `pending` folder
 * (updateCacheCleanup.ts has the rule and why it is safe). Runs before any check is scheduled.
 */
function clearInstalledPending(currentVersion: string): void {
  const cacheDir = updaterCacheDir(process.resourcesPath)
  if (!cacheDir) return
  const result = clearInstalledPendingUpdate(cacheDir, currentVersion)
  if (result.action === 'cleared') {
    logInfo(`${UPDATER_LOG_PREFIX} removed the installed ${result.version} installer from ${cacheDir}\\pending`)
  } else if (result.action === 'kept') {
    logInfo(`${UPDATER_LOG_PREFIX} kept ${cacheDir}\\pending: ${result.why}`)
  }
}

function restoreStaged(currentVersion: string): void {
  stagedVersion = getUpdateStagedVersion()
  if (!isNewerVersion(stagedVersion, currentVersion)) rememberStaged(undefined)
  if (stagedVersion) lastStatus = { ...lastStatus, stagedVersion }
}

/**
 * Map our channel choice onto electron-updater's settings — which since the tags-only
 * release rework (2026-08-03) means: STABLE RESOLUTION, ALWAYS, for both stored values.
 *
 * WHY 'main' can no longer be a custom electron-updater channel: GitHubProvider's
 * allowPrerelease branch (out/providers/GitHubProvider.js getLatestVersion) resolves the
 * tag by SHAPE, not by channel file. With a custom channel set, `shouldFetchVersion`
 * (`!currentChannel || ['alpha','beta'].includes(currentChannel)`) is false, so the ONLY
 * acceptable feed entries are tags whose semver prerelease component equals the channel —
 * i.e. `vX.Y.Z-main.N`. The moment the per-push `-main.N` prereleases were purged and
 * releases became stable `vX.Y.Z` tags, every 'main'-channel install threw "No published
 * versions on GitHub": stable tags have NO prerelease component and can never match. The
 * main.yml bridge never helped — the channel FILE is fetched only after a tag resolves.
 * (Builds 0.1.1–0.1.4 shipped that dead loop; the v0.1.5-main.1 rescue prerelease is the
 *  one tag their filter accepts, and it carries this fix.)
 *
 * So: `channel` stays UNSET (default 'latest' → latest.yml) and allowPrerelease stays
 * false, giving the provider its simplest, atomic-under-our-CI path: releases/latest →
 * latest.yml. The stored 'main'/'stable' pref is retained but both now mean stable; if
 * real prerelease channels ever return, re-read the provider source FIRST (Trap 6a).
 */
function applyChannel(_channel: UpdateChannel): void {
  autoUpdater.allowPrerelease = false
  // MUST come AFTER any channel assignment: `set channel()` silently forces
  // allowDowngrade = true (electron-updater/out/AppUpdater.js:44). We no longer set a
  // channel at all, but the guard stays — a future edit that reintroduces one must not
  // quietly re-enable downgrades (a rolled-back release would walk installs BACKWARDS,
  // invisibly, via apply-on-quit).
  autoUpdater.allowDowngrade = false
}

/**
 * The dev-mode `update:install` handler. Nothing is ever staged when the app is not
 * packaged, so there is nothing to install — but the IPC still has to answer, because the
 * whole point of registering it in dev is that the renderer never special-cases dev.
 */
const noInstallInDev = (): void => {
  /* nothing staged in dev — deliberately does nothing */
}

/** The status sinks the electron-updater event handlers write through. */
interface StatusSinks {
  /** Record + broadcast a status. */
  push: (status: UpdateStatus) => void
  /** A check finished (whatever the verdict) — stamp + PERSIST the time, then push. */
  checkDone: (status: UpdateStatus) => void
  /**
   * A check DID NOT finish because the machine suspended (JOS-307) — re-anchor the cadence to a
   * short post-wake delay. Deliberately NOT `checkDone`: stamping `lastCheckedAt` here would make
   * the chip claim a check that never completed, which is the exact dishonesty this ticket is
   * about at the other end of the same wire.
   */
  retryOnResume: () => void
  /** Re-arm the poll now, so a failure counted after the loop re-armed still gets its backoff. */
  retrySoon: () => void
}

/**
 * AN INTERRUPTED REQUEST IS NOT A FAILED CHECK (JOS-307, owner ruling 2026-08-14).
 *
 * Chromium tears down network IO when the host suspends or its interface changes, and whatever was
 * in flight rejects; treating that as a verdict was costing three separate lies at once — a fleet
 * error report about a laptop's lid, a `consecutiveFailures` tick that walked the backoff out to
 * four hours, and a `checkedAt` stamp for a check that never completed.
 *
 * THREE THINGS HAPPEN, AND THE ONES THAT DO NOT ARE THE POINT:
 *   * `logUpdateFailure` routes it — warn once per code per session, NEVER errors.log;
 *   * the resting status is re-pushed so the chip leaves 'checking' — carrying the OLD `checkedAt`,
 *     which keeps ageing and is the honest thing for it to say;
 *   * `retryOnResume` re-anchors the cadence.
 *   * `consecutiveFailures` is NOT touched, and `checkDone` is NOT called.
 *
 * Clearing `checkInFlight` is what marks the failure ACCOUNTED, so `runCheck`'s catch leaves it
 * alone — the same handshake `checkDone` performs on every other path. ONE function for both call
 * sites (the event and the rejection), because they are one ruling.
 */
function noteInterrupted(step: UpdateStep, err: unknown, sinks: StatusSinks): void {
  logUpdateFailure(step, 'final', err, LOG_SINKS)
  checkInFlight = false
  interruptedInARow++
  // `interrupted` is what stops the chip reading "up to date" about a check that never finished.
  sinks.push({ state: 'idle', interrupted: step })
  sinks.retryOnResume()
}

/**
 * ROUTE A `checkForUpdates()` REJECTION THAT THE 'error' EVENT DID NOT ALREADY ACCOUNT FOR.
 *
 * Both paths fire for the same failure, so only an UNACCOUNTED one may be routed here — the caller
 * owns that test. Everything below mirrors the event handler's three verdicts in the same order,
 * and the RAW-FIRST rule (JOS-295) holds on every one of them: `describeUpdateFailure` is a one-way
 * door and nothing durable may be taken after it opens.
 */
function routeCheckRejection(err: unknown, sinks: StatusSinks): void {
  if (isInterruptedFailure(err)) {
    noteInterrupted('check', err, sinks)
    return
  }
  if (shouldRetryCheck(err, checkAttempts)) {
    logUpdateFailure('check', 'retrying', err, LOG_SINKS)
    retryPending = true
    return
  }
  logUpdateFailure('check', 'final', err, LOG_SINKS)
  consecutiveFailures++
  sinks.checkDone({ state: 'error', message: describeUpdateFailure(err) })
}

/**
 * HAND THE PROCESS TO THE INSTALLER. Lifted out of `initUpdater` for size only.
 *
 * quitAndInstall(isSilent=TRUE, isForceRunAfter=TRUE) is NOT optional styling: `/S` is the only
 * thing standing between the user and a visible NSIS SpiderBanner + INSTFILES window (research §1),
 * and `--force-run` is what relaunches us into the new build. Bare quitAndInstall() shows the
 * installer. The single-instance lock in index.ts makes the relaunch focus cleanly.
 *
 * THE STORE SETTLES FIRST, AND THE ORDER IS THE POINT (JOS-272). `quitAndInstall(true, true)` does
 * not merely quit: it SPAWNS the installer and then quits, and the installer — because we pass
 * `--updated` — sleeps about a second and taskkills whatever is still running (research §1,
 * allowOnlyOneInstallerInstance.nsh:50-79). Everything this process still owes the settings file
 * therefore used to be written INSIDE that window, from `before-quit`, racing a kill. A store write
 * torn by that kill is unparseable on the next boot, which is a quarantine-and-defaults launch:
 * every alert, preference and character gone, in the one launch a user most associates with the app
 * having changed something. Doing the writes here makes the race unnecessary rather than
 * survivable; `before-quit` still runs them a moment later, idempotently.
 *
 * A FAILING SETTLE MAY NOT VETO THE UPDATE. Each step inside `flushStore` already has its own
 * try/catch (index.ts `teardownStep`); this one is for anything the list itself could throw.
 */
function applyStagedUpdate(flushStore: () => void): void {
  try {
    flushStore()
  } catch (err) {
    logError('main:updateSettle', err)
  }
  autoUpdater.quitAndInstall(true, true)
}

/**
 * Wire up the electron-updater events. Lifted out of `initUpdater` for size only — every
 * handler below is unchanged, and they all read/write the module-level counters.
 */
function registerUpdaterEvents(
  currentVersion: string,
  { push, checkDone, retryOnResume, retrySoon }: StatusSinks
): void {
  autoUpdater.on('checking-for-update', () => push({ state: 'checking' }))

  autoUpdater.on('update-available', (info) => {
    const version: string | undefined = info?.version
    consecutiveFailures = 0 // the CHECK succeeded, whatever happens to the download
    // The feed moved on from the remembered build: its file is about to be replaced.
    if (version !== stagedVersion) rememberStaged(undefined)
    // UPDATED-AWAY: the feed names a build we already are. Nothing to offer.
    if (isStaleVersion(version, currentVersion)) {
      checkDone({ state: 'idle' })
      return
    }
    checkDone({ state: 'available', version })

    const key = version ?? 'unknown'
    const attempts = downloadAttempts.get(key) ?? 0
    if (attempts >= MAX_DOWNLOAD_ATTEMPTS) {
      // ANTI-LOOP: a corrupt asset / a proxy that truncates would otherwise make
      // us re-download the same file every cycle forever. Stop pulling it
      // automatically and say so quietly (the chip renders errors as the muted
      // resting line; the text lives in Preferences). A MANUAL check resets this.
      push({
        state: 'error',
        version,
        // JOS-421: when the reason is this PC's PowerShell, say THAT — the attempt count is the
        // symptom and the security software is the thing the user can do something about.
        message: downloadBlocked
          ? SIGNATURE_BLOCKED_PAUSED_MESSAGE
          : `Download of v${key} failed ${attempts} times - paused. Use "Check for updates" to retry.`
      })
      return
    }
    downloadAttempts.set(key, attempts + 1)
    downloading = key
    // Rejections also surface as an 'error' event, which does the accounting —
    // swallow here so nothing becomes an unhandled rejection.
    void autoUpdater.downloadUpdate().catch(() => undefined)
  })

  autoUpdater.on('update-not-available', () => {
    consecutiveFailures = 0
    downloading = null
    rememberStaged(undefined)
    checkDone({ state: 'idle' })
  })

  autoUpdater.on('download-progress', (p) =>
    // Carry the known version forward so the progress row can name the build.
    push({
      state: 'downloading',
      percent: Math.round(p?.percent ?? 0),
      version: downloading ?? lastStatus.version
    })
  )

  autoUpdater.on('update-downloaded', (info) => {
    const version: string | undefined = info?.version
    // The library adds its quit handler right after this event, and only when this flag is on.
    if (autoUpdater.autoInstallOnAppQuit) quitArmed = true
    // Research §6b: this event is RE-EMITTED on every check that re-resolves an already-staged
    // file. `downloading` is set only where we call `downloadUpdate()`.
    downloading = null
    // A build that landed proves the verification step ran, so the blocked sentence is no longer
    // the true one (JOS-421).
    downloadBlocked = false
    if (version) downloadAttempts.delete(version)
    // Belt and braces: a staged build that isn't newer than us is not an offer.
    if (isStaleVersion(version, currentVersion)) {
      push({ state: 'idle' })
      return
    }
    // TERMINAL state. We stop checking from here (see `runCheck`): the download
    // is staged, apply-on-quit will use it, a further check would re-hash the
    // whole installer for nothing, and this very event would be RE-EMITTED
    // (research §6b) — which is how "restart to update" prompts turn into a nag
    // in other apps. Pushing an idempotent state instead of firing an event is
    // what makes re-emission harmless here.
    rememberStaged(version)
    push({ state: 'ready', version })
  })

  autoUpdater.on('error', (err) => {
    // Every failure mode lands here: no network (ENOTFOUND/ETIMEDOUT), GitHub
    // 403 rate-limit or 5xx, a truncated/corrupt download, a checksum mismatch.
    // NONE of them are shown loudly — the chip keeps rendering "checked …" and
    // only Preferences carries the text. The backoff below stops us from
    // hammering a feed that is refusing us.
    //
    // WHICH STEP FAILED is `downloading`: electron-updater funnels a failed download through the
    // same 'error' event as a failed check, and the only thing that tells them apart is whether
    // we had a download in flight. Getting it wrong would put CDN failures in the check row.
    const step = downloading !== null ? 'download' : 'check'
    downloading = null
    // A download only runs when no valid file is cached, so its failure leaves nothing staged.
    if (step === 'download') rememberStaged(undefined)
    if (isInterruptedFailure(err)) {
      noteInterrupted(step, err, { push, checkDone, retryOnResume, retrySoon })
      return
    }
    // JOS-211: an unreadable feed body is swallowed ONCE — no verdict, no telemetry, no
    // backoff tick, because one logical check must produce exactly one of each. `runCheck`
    // reads `retryPending` and goes round again; the second failure takes the path below.
    // Downloads are untouched: they have their own bounded retry (MAX_DOWNLOAD_ATTEMPTS).
    // `checkInFlight` is what makes the swallow safe: only a failure `runCheck` is
    // waiting on may be withheld, so a stray 'error' can never leave a verdict unpushed.
    if (step === 'check' && checkInFlight && !retryPending && shouldRetryCheck(err, checkAttempts)) {
      // THE SWALLOWED ATTEMPT IS LOGGED ANYWAY (JOS-295), and it is logged as `retrying`. No
      // verdict, no telemetry and no backoff tick belong to it — but the RAW error does, or the
      // store would describe a single-shot check and could never answer whether the retry helps.
      logUpdateFailure(step, 'retrying', err, LOG_SINKS)
      retryPending = true
      return
    }
    // RAW FIRST, SANITIZED SECOND, AND THE ORDER IS THE TICKET (JOS-295). `describeUpdateFailure`
    // below is a one-way door: it replaces the parse-masked failure with a sentence for the chip
    // and throws away the status, the URL and the stack. Everything durable has to be taken from
    // `err` before it is called. `logUpdateFailure` decides where it goes — an answer from GitHub
    // is always filed, an unreachable network is bounded to one console line per code per session
    // (updateLog.ts's header argues both).
    const kind = logUpdateFailure(step, 'final', err, LOG_SINKS)
    // A BLOCKED POWERSHELL IS NOT A REASON TO BACK OFF THE FEED (JOS-421). The check itself
    // succeeded — GitHub answered, the installer downloaded, and the failure happened afterwards in
    // a child process on this PC. Counting it in `consecutiveFailures` would punish the feed for
    // the antivirus, so the poll stays on its healthy spacing. The download side stays bounded by
    // `MAX_DOWNLOAD_ATTEMPTS`, which is what stops a hostile environment re-pulling the same
    // installer forever; the sentence the user reads when that bound is reached names the cause
    // (see `downloadBlocked` above).
    if (kind === 'blocked') downloadBlocked = true
    else consecutiveFailures++
    checkDone({ state: 'error', message: describeUpdateFailure(err) })
    // A FAILED DOWNLOAD RE-ARMS THE POLL ITSELF. The download runs after its check has returned,
    // so the loop re-armed at the healthy spacing while `consecutiveFailures` was still 0, and the
    // count above would never be read: the next check resets it before any delay is computed.
    // Re-arming here, after the count, is what gives a failed download the 15 minute backoff.
    if (rescheduleAfterUpdateError({ step, kind })) retrySoon()
  })
}

/**
 * The "Update automatically" switch. Registered in dev too, so Preferences can flip and keep it
 * there; the machinery it steers exists only in a packaged build (`applyAutoUpdate`).
 */
function registerAutoUpdateSwitch(): void {
  autoUpdateOff = getAutoUpdateOff()
  lastStatus = { ...lastStatus, autoUpdateOff }
  ipcMain.handle(IPC.setAutoUpdate, (_e, enabled: unknown): UpdateStatus => {
    autoUpdateOff = enabled === false
    try {
      setAutoUpdateOff(autoUpdateOff)
    } catch {
      // A store write must never break the update flow; the switch holds for this session.
    }
    lastStatus = { ...lastStatus, autoUpdateOff }
    applyAutoUpdate?.()
    return lastStatus
  })
}

/**
 * Initialize the auto-updater. `getMainWindow` is called lazily on each status
 * push so we always target the current window (it can be recreated). The update
 * machinery is skipped (and logged) when the app isn't packaged; the IPC surface
 * stays registered so the renderer never has to special-case dev.
 *
 * `flushStore` IS THE LAST STORE WRITE, HANDED IN (JOS-272). The composition root owns the list of
 * things this process still owes the settings file (the tail mark, the window's geometry) and runs
 * it from `before-quit`; this module needs to run the SAME list one step earlier — see the install
 * handler. It arrives as a callback rather than an import because index.ts imports this file, and a
 * `updater → index` edge would close that circle around the composition root.
 */
export function initUpdater(
  getMainWindow: () => BrowserWindow | null,
  flushStore: () => void
): void {
  // PERSISTED "last checked" (Task #60): read before anything else so the very
  // first status the renderer pulls already carries a truthful age. An
  // in-memory-only stamp read "never" for the first minute of every launch —
  // and forever for a user who quits before the first check.
  lastCheckedAt = getUpdateLastCheckedAt()
  lastStatus = lastCheckedAt ? { state: 'idle', checkedAt: lastCheckedAt } : { state: 'idle' }
  registerAutoUpdateSwitch()

  // Registered in dev too: Preferences shows the version + a (benign) status there.
  ipcMain.handle(IPC.getAppVersion, () => app.getVersion())
  ipcMain.handle(IPC.getUpdateStatus, () => lastStatus)

  // A packaged TEST build updates too (since test.20): its electron-builder.yml points the feed
  // at the fork's own releases, never the creator's, so the official app can never replace it.
  if (!app.isPackaged || PERSONAL_BUILD) {
    // Say so in the status itself: without the flag the chip renders "not checked yet"
    // forever (dev never checks), which reads as a broken updater rather than an absent one.
    // No checkedAt — a stamp inherited from the store would claim a check this process
    // never made.
    lastStatus = { state: 'idle', disabled: true, autoUpdateOff }
    ipcMain.handle(IPC.installUpdate, noInstallInDev)
    ipcMain.handle(IPC.checkForUpdates, () => lastStatus)
    logInfo('[everquest-companion] Auto-update disabled for this local build.')
    return
  }

  const currentVersion = app.getVersion()
  restoreStaged(currentVersion)
  clearInstalledPending(currentVersion)

  /** Record + broadcast a status. `checkedAt` rides along on every push once known. */
  const push = (status: UpdateStatus): void => {
    lastStatus = lastCheckedAt
      ? { ...status, checkedAt: lastCheckedAt, autoUpdateOff }
      : { ...status, autoUpdateOff }
    if (stagedVersion) lastStatus.stagedVersion = stagedVersion
    const win = getMainWindow()
    if (win && !win.isDestroyed()) win.webContents.send(IPC.onUpdateStatus, lastStatus)
  }

  /** A check finished (whatever the verdict) — stamp + PERSIST the time, then push. */
  const checkDone = (status: UpdateStatus): void => {
    lastCheckedAt = Date.now()
    checkInFlight = false
    interruptedInARow = 0
    try {
      setUpdateLastCheckedAt(lastCheckedAt)
    } catch {
      // A store write must never break the update flow; the in-memory stamp stands.
    }
    push(status)
  }

  // THE SINKS, BUILT ONCE. Both the event handlers and `runCheck`'s rejection path route through
  // the same four, which is what makes "one failure counts exactly once" checkable rather than
  // remembered. `schedule` is a `const` further down and is only ever REACHED from a timer, an IPC
  // call or an updater event — all of them after this function has finished running — so the arrow
  // closing over it can never observe the temporal dead zone.
  const sinks: StatusSinks = {
    push,
    checkDone,
    retryOnResume: () => schedule('resume'),
    retrySoon: () => schedule('periodic')
  }

  // renderer -> main: apply the downloaded update NOW. Guarded on 'ready' because BaseUpdater
  // latches `quitAndInstallCalled` on the first call and ignores every later one — we get exactly
  // one shot, so we do not spend it on a stale click.
  ipcMain.handle(IPC.installUpdate, () => {
    if (lastStatus.state !== 'ready') return
    applyStagedUpdate(flushStore)
  })

  /**
   * Run one check. `manual` = the user pressed the button in Preferences: it
   * bypasses the "already ready" short-circuit's silence by returning the ready
   * status, and it RESETS the failure/attempt counters so an explicit retry
   * genuinely retries.
   */
  const runCheck = async (manual: boolean): Promise<UpdateStatus> => {
    loadLibrary(currentVersion, sinks)
    if (manual) {
      consecutiveFailures = 0
      interruptedInARow = 0
      downloadAttempts.clear()
      // The user may have just allowed PowerShell and come back to press the button — an explicit
      // retry re-asks the environment rather than repeating this session's verdict about it.
      downloadBlocked = false
    }
    // A staged update is terminal — re-checking cannot improve on it, and the
    // cached download emits no fresh 'update-downloaded', so a check would only
    // reset the chip to "checking" and then to idle. Leave it be.
    if (lastStatus.state === 'ready') return lastStatus
    if (checkInFlight) return lastStatus
    // ONE logical check, up to two attempts (JOS-211). The loop is bounded by
    // `shouldRetryCheck`, which only ever says yes on the FIRST attempt.
    checkAttempts = 0
    for (;;) {
      retryPending = false
      checkInFlight = true
      try {
        await autoUpdater.checkForUpdates()
      } catch (err) {
        // checkForUpdates rejects AND emits 'error'. `checkDone` clears the flag,
        // so a still-set flag here means the event handler did NOT run and this
        // failure is uncounted — that way one failure counts exactly once.
        // `retryPending` is the same idea for the case where it DID run and
        // deliberately withheld the verdict. An ACCOUNTED failure was already routed by the
        // 'error' handler, from the same error, so routing here too would file it twice.
        const unaccounted = checkInFlight && !retryPending
        if (unaccounted) routeCheckRejection(err, sinks)
      }
      checkInFlight = false
      checkAttempts++
      if (!retryPending) break
    }
    retryPending = false
    return lastStatus
  }

  /** Self-rescheduling poll loop — a setInterval can't carry jitter or backoff. */
  const schedule = (phase: 'startup' | 'periodic' | 'resume'): void => {
    if (timer) clearTimeout(timer)
    timer = null
    // Automatic updates off: no background check. The manual "Check for updates" still runs.
    if (autoUpdateOff) return
    timer = setTimeout(() => {
      // From the verdict, not a fixed 'periodic': that overwrote an interrupted check's short retry.
      void runCheck(false).finally(() => schedule(checkFollowUpPhase(lastStatus, interruptedInARow)))
    }, nextCheckDelayMs({ phase, consecutiveFailures }))
  }

  // renderer -> main: explicit "Check for updates".
  ipcMain.handle(IPC.checkForUpdates, async (): Promise<UpdateStatus> => {
    const res = await runCheck(true)
    // Re-anchor the background cadence off the manual check so we don't poll
    // again three seconds later. An interrupted check keeps its short retry instead.
    schedule(checkFollowUpPhase(res, interruptedInARow))
    return res
  })

  schedule('startup')

  // The switch flipped: re-arm or stop apply-on-quit, and the poll (switching on checks soon).
  applyAutoUpdate = () => {
    // Before the library is loaded there is nothing to steer: `loadLibrary` reads the switch itself.
    if (libraryLoaded) {
      autoUpdater.autoInstallOnAppQuit = !autoUpdateOff
      rearmApplyOnQuit()
    }
    schedule('resume')
    push(lastStatus)
  }

  // THE OTHER HALF OF "RETRY ON RESUME" (JOS-307), and it is the half that covers the common case.
  //
  // The error handler above only learns about a suspend when a request happened to be IN FLIGHT as
  // the machine went down — which is a few seconds out of every four hours, so most sleeps produce
  // no error at all. What they DO produce is a frozen `setTimeout`: a machine that sleeps at the
  // 3h55m mark wakes with five minutes left on paper, but Windows does not credit the sleep, so the
  // remaining wait is the whole of what is left of a four-hour timer measured in a clock that
  // stopped. A laptop that is closed every night therefore checks far less often than the cadence
  // says it does, and the chip's "checked Nh ago" is the only place that shows it.
  //
  // Waking RE-ANCHORS the poll: ~20s (jittered) and then the ordinary cadence resumes from there.
  // It is one extra feed request per wake — three plain github.com GETs, on a machine whose user
  // has just sat down — against a poll that could otherwise sleep through a whole release.
  // Registered here rather than in the composition root because it belongs to the cadence, and it
  // is inside the packaged-only path for the same reason everything else here is.
  powerMonitor.on('resume', () => schedule('resume'))

  app.on('will-quit', () => {
    if (timer) clearTimeout(timer)
    timer = null
  })
}

// --- electron-updater configuration -------------------------------------
//
// Lifted out of `initUpdater` for size, and run on first need (see `autoUpdater`).
//
// WHY autoDownload IS OFF (it was on before Task #60): with autoDownload the
// download starts inside checkForUpdates(), BEFORE our `update-available`
// handler can veto it. We need that veto for two cases:
//   (a) the anti-loop guard — a version whose download has already failed
//       MAX_DOWNLOAD_ATTEMPTS times must stop being re-pulled every cycle;
//   (b) the updated-away guard — never pull a build we already run.
// Behaviour is otherwise identical: we call downloadUpdate() immediately, so
// downloads are still fully automatic and silent.
// WHERE THE LIBRARY'S OWN DIAGNOSTICS GO (JOS-295). Set before anything else can make it talk:
// until now electron-updater logged its whole life — including a full stack for every error
// event — to its default logger, which is `console`, which in a packaged app is a stdout nobody
// reads. Assigned HERE rather than above the dev guard because that guard is what keeps the
// machinery off in dev: nothing runs to narrate.
//
// ALL OF IT RUNS ONCE, from `runCheck`, before the first check, automatic or manual. Nothing that
// uses the library can be reached earlier: a status of 'ready', the only way to the install and
// re-arm paths, comes from the events registered here.
function loadLibrary(currentVersion: string, sinks: StatusSinks): void {
  if (libraryLoaded) return
  libraryLoaded = true
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  autoUpdater = (require('electron-updater') as typeof ElectronUpdater).autoUpdater
  autoUpdater.logger = LIBRARY_LOGGER
  autoUpdater.autoDownload = false
  // THE load-bearing flag for "transparent": a staged update is applied when the
  // app quits, with no window, no prompt and no UAC (it spawns `--updated /S`).
  // Ignoring the chip forever still gets you updated.
  //
  // Caveat that shapes the flow below: the quit handler is registered from
  // executeDownload's `done` callback (BaseUpdater.js:28-37, :69-90), so it only
  // exists once a download RESOLVES IN THIS PROCESS. A build staged during a
  // previous session therefore needs this session's first check to re-resolve it
  // (which costs no network — it validates the cached file) before apply-on-quit
  // is armed. That is why we never persist a 'ready' state across restarts: the
  // startup check must be allowed to run and re-arm it. Also why a non-zero exit
  // code skips the install — a crash never installs anything.
  // Off when the user switched automatic updates off; electron-updater reads it again at quit,
  // so a build staged before the switch is not applied either. Switching back ON needs more than
  // the flag: see `rearmApplyOnQuit`.
  autoUpdater.autoInstallOnAppQuit = !autoUpdateOff
  // We ship an NSIS target, never the web installer. Left at its default (false)
  // electron-updater logs a deprecation nag on EVERY download
  // (NsisUpdater.js:44-46).
  autoUpdater.disableWebInstaller = true
  applyChannel(getUpdateChannel())
  registerUpdaterEvents(currentVersion, sinks)
}
