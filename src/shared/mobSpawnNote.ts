// mobSpawnNote.ts — the one short spawn line a mob's location carries wherever the app shows it
// (owner, 2026-12-08, about Brother Balatin: "why doesn't our info say there is a Placeholder?"):
// "Rare spawn (10%) · placeholder: a plaguebone skeleton · respawn 6:40 · despawns after 10 min
// unaggroed". Pure; the renderer's MobSpawnLine draws it with the placeholders as links.
//
// Drawn only for a mob whose page states a spawn share below 100% at its points, or a placeholder.
// A 100% mob, or one whose page states no share, draws nothing extra.

import type { MobEntry } from './mobTypes'
import { parseWikiRespawn } from './respawnWiki'

/** A share at or below this reads "Rare spawn"; above it "Spawns N% of the time" (a shared spawn point). */
const RARE_PCT = 25
/** A respawn field longer than this that is not a duration is prose ("Not sure but ..."), left to the wiki. */
const SHORT_RESPAWN = 20

export interface MobSpawnNote {
  /** the share words: "Rare spawn (10%)", "Spawns 33% of the time", or "Rare spawn" for a placeholder alone */
  share: string
  /** the placeholder page titles, as the page linked them */
  placeholders: string[]
  /** the respawn as the page states it, markup off; absent when it is not a short duration */
  respawn?: string
  /** "despawns after 10 min unaggroed" */
  despawn?: string
}

type SpawnFields = Pick<MobEntry, 'loc' | 'placeholders' | 'respawn' | 'despawn'>

function shareWords(loc: SpawnFields['loc'], hasPlaceholder: boolean): string | null {
  const shares = (loc ?? []).flatMap((l) => (l.pct === undefined ? [] : [l.pct]))
  const hi = shares.length > 0 ? Math.max(...shares) : 100
  if (hi >= 100) return hasPlaceholder ? 'Rare spawn' : null
  const lo = Math.min(...shares)
  const pct = lo === hi ? `${String(hi)}%` : `${String(lo)}-${String(hi)}%`
  return hi <= RARE_PCT ? `Rare spawn (${pct})` : `Spawns ${pct} of the time`
}

/** The respawn field as words: links by their shown text, tags off; prose that is not a duration is dropped. */
function respawnWords(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  const plain = text
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (plain === '') return undefined
  return parseWikiRespawn(text) !== null || plain.length <= SHORT_RESPAWN ? plain : undefined
}

/** "10 min", "2 h", "2 h 30 min". */
function minutesWords(minutes: number): string {
  if (minutes < 120) return `${String(minutes)} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`
}

/** The spawn line's parts for one catalog record, or null when it draws none. */
export function mobSpawnNote(m: SpawnFields): MobSpawnNote | null {
  const placeholders = m.placeholders ?? []
  const share = shareWords(m.loc, placeholders.length > 0)
  if (share === null) return null
  const respawn = respawnWords(m.respawn)
  const despawn = m.despawn === undefined ? undefined : `despawns after ${minutesWords(m.despawn.minutes)}${m.despawn.unaggroed === true ? ' unaggroed' : ''}`
  return { share, placeholders, ...(respawn === undefined ? {} : { respawn }), ...(despawn === undefined ? {} : { despawn }) }
}

/** "placeholder" or "placeholders", by count. */
export function placeholderLabel(n: number): string {
  return n === 1 ? 'placeholder' : 'placeholders'
}

/** The whole line as text; `shown` names a placeholder page as the line shows it (its in-game name). */
export function mobSpawnNoteText(note: MobSpawnNote, shown: (page: string) => string = (p) => p): string {
  const parts = [note.share]
  if (note.placeholders.length > 0) parts.push(`${placeholderLabel(note.placeholders.length)}: ${note.placeholders.map(shown).join(', ')}`)
  if (note.respawn !== undefined) parts.push(`respawn ${note.respawn}`)
  if (note.despawn !== undefined) parts.push(note.despawn)
  return parts.join(' · ')
}
