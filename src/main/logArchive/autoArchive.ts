// main/logArchive/autoArchive.ts — WITH THE SWITCH ON, THE LOG IS KEPT SMALL WITHOUT THE PLAYER.
//
// Owner, 2026-10-06: once Summarize and archive log is on, the player should never have to come
// back to the card. So the switch is the consent, and this archives the log whenever it passes
// AUTO_ARCHIVE_BYTES. It does the same thing the card's button does (`rotateNow`), so every
// preflight rule still holds: it waits while the engine is still reading the log, and it archives
// at most once per app run. One log it leaves alone: the log the player put back, which waits for
// Archive now (`autoArchiveDue`).
//
// When: once at launch, as soon as the engine has caught up on the log, then once a day. A month
// of play wrote ~300 MB (owner, 2026-10-06), so anything more often buys nothing. The check is a
// stat of the live log; the folder is read only once the log is over the limit.
//
// A CHARACTER WITH SEVERAL NAMES (Rulers of Kunark aliases, 2026-12-08; owner: "automatic archiving
// needs to remain in effect somehow"): the same limit, per name's log. Each name's log past it is
// archived on its own (aliasArchive.ts), the other names' first; a log the player put back still
// waits for Archive now. A one-name character's check is the one above, unchanged.

import { statSync } from 'node:fs'
import { engineServeReadiness } from '../dataServer/engineClientHost'
import { logInfo } from '../errorLog'
import { characterId } from '../log/config'
import { getActiveCharacter } from '../session'
import { logArchiveOn } from '../storeLogArchive'
import type { LogArchiveReply } from '../../shared/logArchive/panel'
import { AUTO_ARCHIVE_BYTES, autoArchiveDue } from '../../shared/logArchive/preflight'
import { attachedGroupLogs, attachedLogPutBack, learnEngineModules, putBackLogs, refreshLackingHistories, rotateAutomatically } from './actions'
import { nameOfLog, type GroupLog } from './aliasArchive'
import { liveTooLarge } from './liveTooLarge'

const WAIT_FOR_ENGINE_MS = 30_000
const CHECK_EVERY_MS = 24 * 3600_000

let running = false

function liveBytes(): number {
  const c = getActiveCharacter()
  if (c === null) return 0
  try {
    return statSync(c.logPath).size
  } catch {
    return 0
  }
}

/** One automatic archive at a time; `pick` chooses a several-name character's logs (actions.ts `rotateNow`). */
async function runArchive(pick?: (log: GroupLog) => boolean): Promise<LogArchiveReply> {
  running = true
  try {
    const r = await rotateAutomatically(pick)
    logInfo(`[everquest-companion] log archive (automatic): ${r.message}`)
    return r
  } finally {
    running = false
  }
}

const LINE = '[everquest-companion] log archive (automatic):'

/** A character with several names: each name's log over the limit, on its own; one put back waits for Archive now. */
async function eachLogCheck(group: readonly GroupLog[]): Promise<LogArchiveReply | null> {
  const over = group.filter((l) => l.bytes >= AUTO_ARCHIVE_BYTES)
  if (over.length === 0) return null
  // The folder is read only once a log is over the limit.
  const putBack = new Set(putBackLogs())
  for (const l of over) if (putBack.has(l.path)) logInfo(`${LINE} ${nameOfLog(l.path)}'s log was put back, so it is left until Archive now`)
  const due = over.filter((l) => autoArchiveDue({ on: true, liveBytes: l.bytes, putBack: putBack.has(l.path) })).map((l) => l.path)
  if (running || due.length === 0) return null
  logInfo(`${LINE} this character has several names, so each name's log over the limit is archived on its own (${due.map(nameOfLog).join(', ')})`)
  return runArchive((l) => due.includes(l.path))
}

/** Archive now if the switch is on and the log is over the limit; null when there was nothing to do. */
export async function autoArchiveCheck(): Promise<LogArchiveReply | null> {
  const on = logArchiveOn()
  const group = on ? attachedGroupLogs() : null
  if (group !== null) return eachLogCheck(group)
  const bytes = liveBytes()
  // The folder is read only once the log is over the limit.
  const putBack = on && bytes >= AUTO_ARCHIVE_BYTES && attachedLogPutBack()
  if (putBack) logInfo('[everquest-companion] log archive (automatic): this log was put back, so it is left until Archive now')
  const c = getActiveCharacter()
  // A log already refused as too large is not captured again: that read costs up to a minute.
  const tooLarge = c !== null && (await liveTooLarge.check({ character: characterId(c), logPath: c.logPath }))
  if (on && tooLarge) logInfo('[everquest-companion] log archive (automatic): this log was refused as too large, so it is left alone')
  if (running || !autoArchiveDue({ on, liveBytes: bytes, putBack, tooLarge })) return null
  return runArchive()
}

/** Called once at launch, after the session has started tailing. */
export function startAutoArchive(): void {
  const waiting = setInterval(() => {
    if (!engineServeReadiness().ok) return
    clearInterval(waiting)
    // Archives made before a module existed are filled in first, then the log is checked.
    void learnEngineModules()
      .then(() => refreshLackingHistories((line) => logInfo(`[everquest-companion] ${line}`)))
      .then(() => autoArchiveCheck())
      .catch((err: unknown) => logInfo(`[everquest-companion] log archive: launch check failed: ${(err as Error).message}`))
    setInterval(() => void autoArchiveCheck(), CHECK_EVERY_MS).unref()
  }, WAIT_FOR_ENGINE_MS)
  waiting.unref()
}
