// ============================================================================
// shared/outputs/spellbook.ts — THE `/outputfile spellbook` FORMAT, characterized from a real dump,
// and the projection this app reads out of it.
// ============================================================================
//
// THE FOURTH GRADUATED KIND (2026-12-04), for the World map's route (owner, 2026-12-04: "with EQL any port
// spell you can use on all your class combination loadouts from the Rituals tab"). The Rituals tab is a
// game window the app cannot read; the book is the same knowledge as a file.
//
// ---------------------------------------------------------------------------
// THE FORMAT, MEASURED — a real dump from the Legends server, 2026-09-10.
// ---------------------------------------------------------------------------
// `<EQ root>\Drywrought_oggok-WAR-Spellbook.txt`, 6,501 bytes, CRLF throughout, 352 rows, NO header,
// trailing newline, committed verbatim as `tests/fixtures/Drywrought_oggok-WAR-Spellbook.txt`.
//
// TAB-SEPARATED, one row per spell in the book:
//
//   <level> <TAB> <name>
//   5 <TAB> Gate
//   255 <TAB> Ring of Lavastorm
//
// What the audit of that file established:
//
//   * The level is the CURRENT loadout's: the lowest level any of its classes gets the spell at (1 to
//     50 in that file, about three spells a level). `255` marks a spell in the book that NO class of the
//     current loadout casts: 197 rows, among them every druid ring and circle while the loadout was
//     a WAR one. So the dump is the CHARACTER's book across all its loadouts, not the current class's
//     slice, which is what the Rituals tab needs (agent/MEASURED.md, "Rituals").
//   * A name appears once; names are the client's own spelling (`Ring of Misty Thicket`, not the
//     classic `Ring of Misty`), so a join goes through `spellCanonKey`.
//   * The file is as fresh as the last time the player typed the command: a spell scribed after it
//     is missing (the 2026-09-10 file has none of the wizard gates the owner cast in late November).
//     A surface that reads it says its date.
//   * The file name carries the class token the factions dump has (`<Character>_<server>-<CLASS>-
//     Spellbook.txt`); `preferredOutputFile` already resolves that shape.
//
// THE PARSER IS STRICT, on the factions parser's argument: the real file had no irregular row, so a row
// that is not `<integer 1..255> <TAB> <non-empty name>` is DROPPED rather than guessed at. Blank lines
// are skipped and CR is stripped.
//
// THE NAME IS THE SECOND COLUMN ONLY (2026-12-15 patch: "The Spells section of the Actions window now has
// a Source column"). If the dump grows a column after the name, it is ignored rather than read into the
// name: `5 <TAB> Gate <TAB> Granted` is Gate. Before this, everything after the first tab was the name, so
// a third column would have left every row unjoined and every spell "missing". Whatever a new column holds
// is not read until a real dump shows it (plans/2026-12-15-patch-check.md).

/** The level the dump writes for a spell no class of the current loadout casts. */
export const OTHER_LOADOUT_LEVEL = 255

/** One spell in the book. */
export interface SpellbookEntry {
  /** the spell's name, verbatim */
  name: string
  /** the current loadout's level for it; null = no class of the current loadout casts it (the dump's 255) */
  level: number | null
}

const ROW = /^(\d{1,3})\t([^\t]*\S[^\t]*)(?:\t.*)?$/

/** Every regular row of a spellbook dump, in file order. */
export function parseSpellbookDump(text: string): SpellbookEntry[] {
  const out: SpellbookEntry[] = []
  for (const raw of text.split('\n')) {
    const m = ROW.exec(raw.replace(/\r$/, ''))
    if (m === null) continue
    const level = Number(m[1])
    if (level < 1 || level > OTHER_LOADOUT_LEVEL) continue
    out.push({ name: m[2].trim(), level: level === OTHER_LOADOUT_LEVEL ? null : level })
  }
  return out
}

/** What main hands the renderer: the book's spell names and when the player wrote the file. */
export interface SpellbookSnapshot {
  names: string[]
  /** the file's mtime (ISO): when the player typed the command */
  at: string
}
