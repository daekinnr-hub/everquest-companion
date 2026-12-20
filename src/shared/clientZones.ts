// Which map stems are zones THIS game client has.
//
// A map pack made for regular EverQuest (Brewall) draws maps for hundreds of zones EQ Legends does
// not have (`chardoktwo`, `kael`, the Planes of Power). The install says which are real: a zone
// ships as `<stem>.s3d` (classic zones) or `<stem>.eqg` (newer ones, e.g. `bazaar.eqg`,
// `freeportwest.eqg`); `_obj`, `_chr` and `_sndbnk` files carry other stems and never match.
// Measured on the owner's install (2026-12-13): 593 map stems, 166 have a zone file, 427 do not.
// The rule is read from the file names, never from a list of zones.
//
// Pure (names in, stems out) so it tests without a disk; main reads the directory.

/** Zone-file extensions, lower-case. */
export const ZONE_FILE_EXTS: readonly string[] = ['.s3d', '.eqg']

/** The stems that have a zone file among `fileNames` (the install root's names, any case). */
export function clientZoneStems(stems: readonly string[], fileNames: Iterable<string>): string[] {
  const have = new Set<string>()
  for (const name of fileNames) have.add(name.toLowerCase())
  return stems.filter((s) => ZONE_FILE_EXTS.some((ext) => have.has(`${s.toLowerCase()}${ext}`)))
}

/**
 * The stems the picker hides by default: not in `client`, minus the ones that must stay (the zone
 * on screen, the zone the log says you are in). `client === null` (root unknown, or the check
 * failed) hides nothing.
 */
export function hiddenZoneStems(
  stems: readonly string[],
  client: readonly string[] | null,
  keep: readonly (string | null)[]
): Set<string> {
  if (client === null) return new Set()
  const have = new Set(client)
  const kept = new Set(keep)
  return new Set(stems.filter((s) => !have.has(s) && !kept.has(s)))
}
