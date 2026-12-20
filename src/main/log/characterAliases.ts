// main/log/characterAliases.ts - the alias groups of this install, read from the disk
// (shared/characterAliases.ts has the rule and the why: one character per server).
//
// WHAT IS READ, all by name except two small account files:
//   <Logs>/eqlog_<Name>_<server>.txt                      a name in play (created: first seen)
//   <Logs>/companion-archive/eqlog_<Name>_<server>_<from>_to_<to>*.log.gz   an archived name (first day)
//   <root>/<Name>_<server>_LO<n>.ini, UI_<Name>_<server>[_LO<n>].ini        the game's settings files,
//   <root>/userdata/LF_<Name>_<server>.ini                                   kept under the ORIGINAL name
//   <root>/<Name>_<server>-<Kind>.txt                      an /outputfile export (a name in play)
//   <root>/<Account>_characters.ini                        each account's CharacterN=<Name>,<server>
// plus the store's character ids (a name the app already keeps progress for).
//
// KEPT FOR A FEW SECONDS. `characterId` asks on every per-character read, so the answer is held for
// ALIAS_TTL_MS per folder pair; an alias made mid-session is seen within that, and at the latest when
// its log is attached (the switch re-reads, `forgetAliasGroups`).

import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { groupAliases, groupOf, parseAccountCharacters, type AccountCharacters, type AliasGroup, type AliasSighting } from '../../shared/characterAliases'
import { charactersIn } from './characterLogs'

/** A folder's entry names, none when it cannot be read. */
function namesIn(dir: string): string[] {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

function createdAt(path: string): number | undefined {
  try {
    const s = statSync(path)
    // birthtime is 0 on a filesystem that keeps none; then the last write is the best there is.
    return s.birthtimeMs > 0 ? s.birthtimeMs : s.mtimeMs
  } catch {
    return undefined
  }
}

// EQ character names are letters only; a server name letters, digits and '-'.
const NAME = '([A-Za-z]+)'
const SERVER = '([A-Za-z0-9-]+)'
const ARCHIVE_RE = new RegExp(`^eqlog_${NAME}_${SERVER}_(\\d{4}-\\d{2}-\\d{2})_to_.*\\.log\\.gz$`, 'i')
const LOADOUT_RE = new RegExp(`^${NAME}_${SERVER}_LO\\d+\\.ini$`, 'i')
const UI_RE = new RegExp(`^UI_${NAME}_${SERVER}(?:_LO\\d+)?\\.ini$`, 'i')
const LOOT_FILTER_RE = new RegExp(`^LF_${NAME}_${SERVER}\\.ini$`, 'i')
// An export is `<Name>_<server>-<Kind>.txt` or `<Name>_<server>-<CLS>-<Kind>.txt` (`Drywrought_oggok-WAR-Spellbook.txt`):
// the server ends at the FIRST dash, or the class would be read as part of it (`oggok-WAR`).
const EXPORT_RE = new RegExp(`^${NAME}_([A-Za-z0-9]+)-.+\\.txt$`, 'i')
const ACCOUNT_RE = /^(.+)_characters\.ini$/i

export interface AliasFolders {
  /** The game folder (settings files, exports, account files). */
  root: string
  /** `<root>/Logs` or the override's logs folder. */
  logsDir: string
  /** The log archive folder (`<Logs>/companion-archive`). */
  archiveDir: string
  /** The store's character ids (`name_server`, lower-cased). */
  storedIds: readonly string[]
}

/** What the folders say: every name sighted, and every account file. Never throws. */
export function aliasEvidence(f: AliasFolders): { sightings: AliasSighting[]; accounts: AccountCharacters[] } {
  const stored = new Set(f.storedIds)
  const sightings: AliasSighting[] = []
  const add = (s: AliasSighting): void => {
    sightings.push({ ...s, stored: stored.has(`${s.name}_${s.server}`.toLowerCase()) })
  }
  for (const c of charactersIn(f.logsDir)) add({ name: c.name, server: c.server, firstSeen: createdAt(c.logPath) })
  for (const n of namesIn(f.archiveDir)) {
    const m = ARCHIVE_RE.exec(n)
    if (m) add({ name: m[1], server: m[2], firstSeen: Date.parse(`${m[3]}T00:00:00`) })
  }
  const accounts: AccountCharacters[] = []
  for (const n of namesIn(f.root)) {
    const files = LOADOUT_RE.exec(n) ?? UI_RE.exec(n)
    if (files) {
      add({ name: files[1], server: files[2], characterFiles: true })
      continue
    }
    const exp = EXPORT_RE.exec(n)
    if (exp) {
      add({ name: exp[1], server: exp[2] })
      continue
    }
    const acct = ACCOUNT_RE.exec(n)
    if (acct) {
      try {
        accounts.push(parseAccountCharacters(acct[1], readFileSync(join(f.root, n), 'latin1')))
      } catch {
        // An account file that cannot be read confirms nothing; the server rule still groups.
      }
    }
  }
  for (const n of namesIn(join(f.root, 'userdata'))) {
    const m = LOOT_FILTER_RE.exec(n)
    if (m) add({ name: m[1], server: m[2], characterFiles: true })
  }
  return { sightings, accounts }
}

/** The groups these folders show. */
export function aliasGroupsIn(f: AliasFolders): AliasGroup[] {
  const { sightings, accounts } = aliasEvidence(f)
  return groupAliases(sightings, accounts)
}

export const ALIAS_TTL_MS = 10_000

let kept: { key: string; at: number; groups: AliasGroup[] } | null = null

/** The groups for the folders `folders()` names, read at most once per ALIAS_TTL_MS. */
export function aliasGroupsCached(folders: () => AliasFolders, now: number = Date.now()): AliasGroup[] {
  const f = folders()
  const key = `${f.root}\u0000${f.logsDir}\u0000${f.archiveDir}`
  if (kept !== null && kept.key === key && now - kept.at >= 0 && now - kept.at < ALIAS_TTL_MS) return kept.groups
  const groups = aliasGroupsIn(f)
  kept = { key, at: now, groups }
  return groups
}

/** The next ask reads the disk again (a switch, a dir change). */
export function forgetAliasGroups(): void {
  kept = null
}

/** The primary name of `name` on `server` in these groups: its own name when it has no group. */
export function primaryIn(groups: readonly AliasGroup[], name: string, server: string): string {
  return groupOf(groups, name, server)?.primary ?? name
}
