// log/aliasFollow.ts - another NAME of the attached character is being played: follow it, silently.
//
// Rulers of Kunark aliases (shared/characterAliases.ts): one character per server, several names,
// each writing its own log. Switching name at Character Select is not switching character, so the
// "another character's log is active - switch?" card (quietSwitch.ts) must never ask about a name of
// the attached character's group: the owner closed the dev app on launch day because that card kept
// asking (2026-12-08). The owner's never-auto-follow ruling (2026-08-21) is about two CHARACTERS
// (two accounts on one PC); a name of the same character on the same server is the same character,
// and the engine folds every one of its logs as one history either way (`priorLogs`), so following
// the name in play moves nothing but which log is tailed live.
//
// THE RULE. While the attached log has been silent for ALIAS_QUIET_MS, a name of its group whose log
// grew between two polls is the name in play. One character cannot be in the world under two names
// at once, so growth there means the player switched. There is no once-per-session memory here (a
// player may switch back and forth all evening); the baseline is dropped on every line the attached
// log writes and on every switch, so each follow needs fresh growth seen by two polls.
//
// Pure: switchNudge.ts gives it the clock and the Logs folder's sizes.

import type { SiblingSample } from './quietSwitch'

/** The silence on the attached log that lets a growing name of its group be followed. */
export const ALIAS_QUIET_MS = 10_000

export interface AliasFollowObservation {
  now: number
  activeLogPath: string
  lastLineAt: number
  /** The group's OTHER names' logs, with this poll's sizes. */
  logs: readonly SiblingSample[]
}

const key = (path: string): string => path.toLowerCase()

export class AliasFollower {
  private active: string | null = null
  private baseline: ReadonlyMap<string, number> | null = null

  constructor(private readonly quietMs: number = ALIAS_QUIET_MS) {}

  /** The log to follow now, or null. */
  observe(o: AliasFollowObservation): string | null {
    const active = key(o.activeLogPath)
    if (this.active !== active) {
      this.active = active
      this.baseline = null
    }
    if (o.now - o.lastLineAt < this.quietMs) {
      this.baseline = null
      return null
    }
    const before = this.baseline
    this.baseline = new Map(o.logs.map((log) => [key(log.path), log.size]))
    if (before === null) return null
    let best: { path: string; grewBy: number } | null = null
    for (const log of o.logs) {
      const was = before.get(key(log.path))
      if (was === undefined || key(log.path) === active) continue
      const grewBy = log.size - was
      if (grewBy > 0 && (best === null || grewBy > best.grewBy)) best = { path: log.path, grewBy }
    }
    if (best === null) return null
    this.baseline = null
    return best.path
  }
}

/** Is `logPath` the log of another name of `attached`'s alias group (same server, a listed name)? */
export function isGroupSibling(
  attached: { server: string; logPath: string; aliases?: readonly string[] },
  logPath: string,
  parse: (path: string) => { name: string; server: string } | null
): boolean {
  if (!attached.aliases || key(logPath) === key(attached.logPath)) return false
  const c = parse(logPath)
  if (c?.server.toLowerCase() !== attached.server.toLowerCase()) return false
  return attached.aliases.some((n) => n.toLowerCase() === c.name.toLowerCase())
}
