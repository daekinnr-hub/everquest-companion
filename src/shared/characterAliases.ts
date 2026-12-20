// characterAliases.ts - ONE CHARACTER PER SERVER, HOWEVER MANY NAMES (Rulers of Kunark, 2026-12-08).
//
// The patch added aliases: one character, several names, picked at Character Select. EQ Legends allows
// one character per server, so every name seen on one server is the same character (owner, 2026-12-08:
// "all characters on the same server should share the same items etc"). Measured on launch day: an alias
// writes its OWN log (`eqlog_<Alias>_<server>.txt`) and its own `/outputfile` exports
// (`<Alias>_<server>-Inventory.txt`), while the game's settings files stay under the ORIGINAL name
// (`<Name>_<server>_LO*.ini`, `UI_<Name>_<server>_LO1.ini`, `userdata/LF_<Name>_<server>.ini`).
//
// So the app keeps one id per character: every name of a group maps to the group's PRIMARY, and the
// per-character key (`characterId`, `name_server` lower-cased) is the primary's. An existing user's
// stored state is the primary's key already, so nothing moves.
//
// THE GROUP. Names are grouped by server. The account file `<Account>_characters.ini` lists each
// account's characters as `CharacterN=<Name>,<server>`; when one lists a server, the group is the names
// that same file lists there (two accounts on one PC can each have a character on one server), and a
// name no account file lists on that server (a deleted character's old log) keeps a group of its own.
// A server no account file mentions groups every name seen on it.
//
// THE PRIMARY, in order: a name with the game's settings files (the original name: the game keeps
// those under it); a name the app already stores progress for; the name seen first; then by name, so
// the answer never depends on listing order. Pure: main reads the disk (`main/log/characterAliases.ts`).

/** What the disk says about one name on one server. */
export interface AliasSighting {
  name: string
  server: string
  /** The game's settings files exist under this name (`<Name>_<server>_LO*.ini`, `UI_`, `LF_`). */
  characterFiles?: boolean
  /** The app's store already holds progress under this name's key. */
  stored?: boolean
  /** The earliest time this name was seen (ms): a log's creation, an archive's first day. */
  firstSeen?: number
}

/** One account file's characters (`<Account>_characters.ini`). */
export interface AccountCharacters {
  account: string
  characters: readonly { name: string; server: string }[]
}

/** One character: its server, its primary name and every name it has (the primary included). */
export interface AliasGroup {
  server: string
  primary: string
  names: string[]
}

const fold = (s: string): string => s.toLowerCase()

/** `CharacterN=<Name>,<server>` rows of an account file. Anything else is skipped. */
export function parseAccountCharacters(account: string, text: string): AccountCharacters {
  const characters: { name: string; server: string }[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*Character\d+\s*=\s*([^,\s]+)\s*,\s*([^,\s]+)\s*$/i.exec(line)
    if (m) characters.push({ name: m[1], server: m[2] })
  }
  return { account, characters }
}

/** The account a name was listed under on a server, or null when no account file lists it there. */
function accountOf(accounts: readonly AccountCharacters[], name: string, server: string): string | null {
  for (const a of accounts) {
    if (a.characters.some((c) => fold(c.name) === fold(name) && fold(c.server) === fold(server))) return fold(a.account)
  }
  return null
}

/** Does any account file list a character on this server? */
function serverListed(accounts: readonly AccountCharacters[], server: string): boolean {
  return accounts.some((a) => a.characters.some((c) => fold(c.server) === fold(server)))
}

/** Merge the sightings of one name (case folded) into one, keeping the strongest evidence. */
function mergeSightings(sightings: readonly AliasSighting[]): Map<string, AliasSighting> {
  const byKey = new Map<string, AliasSighting>()
  for (const s of sightings) {
    const key = `${fold(s.server)}\u0000${fold(s.name)}`
    const had = byKey.get(key)
    if (had === undefined) {
      byKey.set(key, { ...s })
      continue
    }
    had.characterFiles = had.characterFiles === true || s.characterFiles === true
    had.stored = had.stored === true || s.stored === true
    const seen = [had.firstSeen, s.firstSeen].filter((t): t is number => typeof t === 'number' && Number.isFinite(t))
    had.firstSeen = seen.length === 0 ? undefined : Math.min(...seen)
  }
  return byKey
}

/** The primary's order: settings files, stored progress, seen first, then by name. */
function primaryFirst(a: AliasSighting, b: AliasSighting): number {
  if (Boolean(a.characterFiles) !== Boolean(b.characterFiles)) return a.characterFiles ? -1 : 1
  if (Boolean(a.stored) !== Boolean(b.stored)) return a.stored ? -1 : 1
  const at = a.firstSeen ?? Number.POSITIVE_INFINITY
  const bt = b.firstSeen ?? Number.POSITIVE_INFINITY
  if (at !== bt) return at - bt
  return fold(a.name) < fold(b.name) ? -1 : fold(a.name) > fold(b.name) ? 1 : 0
}

/** Every character the sightings show, one group per character. */
export function groupAliases(sightings: readonly AliasSighting[], accounts: readonly AccountCharacters[] = []): AliasGroup[] {
  const groups = new Map<string, AliasSighting[]>()
  for (const s of mergeSightings(sightings).values()) {
    // A listed server groups by account; a name no account lists there stands alone.
    const key = serverListed(accounts, s.server)
      ? `${fold(s.server)}\u0000${accountOf(accounts, s.name, s.server) ?? `name:${fold(s.name)}`}`
      : fold(s.server)
    const members = groups.get(key) ?? []
    members.push(s)
    groups.set(key, members)
  }
  return [...groups.values()].map((members) => {
    const ordered = [...members].sort(primaryFirst)
    return { server: ordered[0].server, primary: ordered[0].name, names: ordered.map((m) => m.name) }
  })
}

/** The group holding `name` on `server`, or null when none does. */
export function groupOf(groups: readonly AliasGroup[], name: string, server: string): AliasGroup | null {
  return groups.find((g) => fold(g.server) === fold(server) && g.names.some((n) => fold(n) === fold(name))) ?? null
}

/** A character as the app hands it around: the name in play, and its group when it has one. */
export interface AliasAware {
  name: string
  server: string
  /** The group's primary name; absent means the name is its own primary. */
  primary?: string
  /** Every name of the group, the primary included; absent means the name alone. */
  aliases?: readonly string[]
}

/** The name per-character state is kept under: the primary's. */
export function primaryName(c: AliasAware): string {
  return c.primary ?? c.name
}

const has = (all: object, k: string): boolean => Object.prototype.hasOwnProperty.call(all, k)

/**
 * The name the character's entry in a by-name record is READ under: the primary's when the record
 * holds one, else the name in play's (state an alias saved under its own name before its key
 * followed the primary), else the primary's. Writes go under `primaryName`; nothing is moved.
 */
export function savedName(all: object, c: AliasAware): string {
  const primary = primaryName(c)
  return has(all, primary) || !has(all, c.name) ? primary : c.name
}

/** `all` with the primary's entry copied from the name in play's when only that one exists, so a write under the primary keeps what the alias saved. */
export function seededForPrimary<T>(all: Readonly<Record<string, T>>, c: AliasAware): Readonly<Record<string, T>> {
  const from = savedName(all, c)
  const primary = primaryName(c)
  return from === primary ? all : { ...all, [primary]: all[from] }
}

/** For state kept under one storage key per name: `key` (the primary's, written) and `fallback` (the name in play's, read when `key` holds nothing). */
export function aliasKeys(c: AliasAware, keyOf: (name: string) => string): { key: string; fallback: string } {
  return { key: keyOf(primaryName(c)), fallback: keyOf(c.name) }
}

/**
 * Whether `active` (main's attached character) is `c`'s character, so `withActiveGroup` gave `c` its
 * whole group. An automatic write keyed on `c` waits for this: before main's group arrives, an
 * alias's key would be its own name.
 */
export function activeGroupKnown(c: AliasAware, active: AliasAware | null | undefined): boolean {
  if (!active || fold(active.server) !== fold(c.server)) return false
  return groupNames(active).some((n) => fold(n) === fold(c.name))
}

/** Every name the character has (its own first when there is no group). */
export function groupNames(c: AliasAware): readonly string[] {
  return c.aliases && c.aliases.length > 0 ? c.aliases : [c.name]
}

/** main's `characterId` for a character the app already resolved: `<primary>_<server>`, lower-cased. */
export function characterKey(c: AliasAware): string {
  return `${primaryName(c)}_${c.server}`.toLowerCase()
}

/**
 * The character's OTHER logs among the listed ones: same server, a name of its group, not its own
 * log. What an attach hands the engine as `priorLogs`, so one character's names fold as one history.
 */
export function priorLogsOf(c: AliasAware & { logPath: string }, listed: readonly { name: string; server: string; logPath: string }[]): string[] {
  const names = new Set(groupNames(c).map(fold))
  return listed
    .filter((l) => fold(l.server) === fold(c.server) && names.has(fold(l.name)) && fold(l.logPath) !== fold(c.logPath))
    .map((l) => l.logPath)
}

/** The name to show: the name in play, with the primary beside it when they differ ("Xyz (Primitive)"). */
export function shownCharacterName(c: AliasAware): string {
  const primary = primaryName(c)
  return fold(primary) === fold(c.name) ? c.name : `${c.name} (${primary})`
}

/** `c` with its group's primary and names, or `c` unchanged when it has no group of several names. */
export function withGroup<T extends { name: string; server: string }>(c: T, group: AliasGroup | null): T & AliasAware {
  if (group === null || group.names.length < 2) return c
  return { ...c, primary: group.primary, aliases: [...group.names] }
}

/**
 * `c` given the group `active` (the attached character, as main resolved it) carries, when `c` is one
 * of its names; else `c` as it is. For a reader that holds a bare name and server (the engine's
 * character snapshot) and needs the key the attached character's state is kept under.
 */
export function withActiveGroup<T extends { name: string; server: string }>(c: T, active: AliasAware | null | undefined): T & AliasAware {
  if (!active?.aliases || fold(active.server) !== fold(c.server)) return c
  if (!active.aliases.some((n) => fold(n) === fold(c.name))) return c
  return { ...c, primary: primaryName(active), aliases: active.aliases }
}
