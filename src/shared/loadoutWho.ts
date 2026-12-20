// shared/loadoutWho.ts — the character's own `/who` row nearest before an inventory export (fork #43): its classes and
// race, the one line in the log that names the loadout in play. The pending card shows it and guesses from it
// (shared/loadoutGear.ts `guessLoadout`); it never files anything by itself.
//
// The row, as the game prints it (tests/fixtures/e2e-copy.log; engine `eqlog/src/parse/who.rs`, whose regex this
// follows): `[Tue Jul 28 20:16:48 2026] [17 PAL/MNK/ENC] Primitive (Dark Elf)  ZONE: The City of Guk (guktop)`, with an
// optional `* RIP *` or `AFK` before the bracket and a `<Guild>` after the race. The engine reads the race too but the
// class-combo module keeps only the classes, so the race is read here from the log's own text. Pure: the caller
// hands the log's tail (main/loadoutGear.ts).

import { parseEqTimestamp } from './spellKey'
import { normalizeClasses, type WhoStated } from './loadoutGear'

const ROW = /^\s*(?:\* RIP \*\s*)?(?:AFK\s+)?\[\d+ ([A-Z]{3}(?:\/[A-Z]{3})*)\] (\S+?)(?: \(([^)]*)\))?(?: <[^>]*>)?\s+ZONE: /

/** A row printed this long after the export still counts as its `/who` (the log stamps whole seconds). */
const AFTER_MS = 2_000

/** One log line (timestamp included) as the named character's own `/who` row, or null. */
export function ownWhoRow(line: string, names: ReadonlySet<string>): WhoStated | null {
  if (line.length < 28 || !line.startsWith('[')) return null
  const close = line.indexOf('] ')
  if (close < 0) return null
  const m = ROW.exec(line.slice(close + 2))
  if (m === null || !names.has(m[2].toLowerCase())) return null
  const at = parseEqTimestamp(line.slice(1, close))
  const classes = normalizeClasses(m[1].split('/'))
  if (at === 0 || classes === null) return null
  const race = m[3]?.trim()
  return race === undefined || race === '' ? { at, classes } : { at, classes, race }
}

/** The newest of the character's own `/who` rows printed at or before `at` (a moment after is allowed), or null. */
export function ownWhoBefore(text: string, names: readonly string[], at: number): WhoStated | null {
  const want = new Set(names.map((n) => n.toLowerCase()))
  let best: WhoStated | null = null
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes('ZONE: ')) continue
    const row = ownWhoRow(line, want)
    if (row !== null && row.at <= at + AFTER_MS && (best === null || row.at >= best.at)) best = row
  }
  return best
}
