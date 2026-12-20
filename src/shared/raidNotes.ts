// raidNotes.ts — the player's own free-text note per raid boss (the Raid Targets notepad; owner-approved
// mockup, 2026-12-11). ONE NOTE PER BOSS FOR THE WHOLE INSTALL, shared by every character (owner's
// default: strategy and who-to-bring are about the boss, not the character), so it lives in the settings
// store beside the Overview layout (main/ipc/raidNotes.ts), never in per-origin localStorage. Not part of
// the shared settings profile: it is the player's writing, not a setting a friend would import.
//
// Pure: the one normalizer every read and write passes through (the value crosses IPC from the renderer).

/** Lowercased boss name → the note. Absent = no note; an empty note is never stored. */
export type RaidNotes = Readonly<Record<string, string>>

/** A note's longest kept form (characters): a page of strategy, not a document. */
export const RAID_NOTE_MAX_CHARS = 4000
/** The most notes kept: far past any roster, a bound on what a renderer may write. */
export const RAID_NOTES_MAX = 500

/** A boss name's longest kept form (characters): roster names are under 40; past this it is not a name. */
export const RAID_NOTE_KEY_MAX_CHARS = 120

/**
 * The key: the boss's roster name, trimmed and lowercased (the hidden-targets set's casing armour). A name
 * past `RAID_NOTE_KEY_MAX_CHARS` is REJECTED ('' - no note is read or kept under it), never cut: two long
 * names sharing a prefix must not share a note.
 */
export function raidNoteKey(name: string): string {
  const key = name.trim().toLowerCase()
  return key.length > RAID_NOTE_KEY_MAX_CHARS ? '' : key
}

/** A stored value, read safely: only string notes under string keys, bounded, blanks dropped. */
export function normalizeRaidNotes(v: unknown): RaidNotes {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return {}
  const out: Record<string, string> = {}
  for (const [k, text] of Object.entries(v as Record<string, unknown>)) {
    if (Object.keys(out).length >= RAID_NOTES_MAX) break
    const key = raidNoteKey(k)
    if (key === '' || typeof text !== 'string' || text.trim() === '') continue
    out[key] = text.slice(0, RAID_NOTE_MAX_CHARS)
  }
  return out
}

/** The notes with one boss's note set; a blank text removes it. A new identity only when something changed. */
export function withRaidNote(notes: RaidNotes, name: string, text: string): RaidNotes {
  const key = raidNoteKey(name)
  if (key === '') return notes
  const kept = text.slice(0, RAID_NOTE_MAX_CHARS)
  if (kept.trim() === '') {
    if (!(key in notes)) return notes
    const { [key]: _gone, ...rest } = notes
    return rest
  }
  if (notes[key] === kept) return notes
  if (!(key in notes) && Object.keys(notes).length >= RAID_NOTES_MAX) return notes
  return { ...notes, [key]: kept }
}

/** One boss's note, '' when it has none. */
export function raidNoteOf(notes: RaidNotes, name: string): string {
  const key = raidNoteKey(name)
  return key === '' ? '' : (notes[key] ?? '')
}

/** The note's first written line: the icon's hover and the Comfortable row's line. */
export function noteFirstLine(text: string): string {
  return (text.split('\n').find((l) => l.trim() !== '') ?? '').trim()
}
