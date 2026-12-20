// mobs/MobSpawnLine.tsx — THE spawn line under a mob's location, wherever the app shows one: the mob
// page (Mobs tab), the quest step card's NPC and "Kill" rows, and the quest side panel's NPC and
// "Dropped" rows (owner, 2026-12-08, about Brother Balatin: "why doesn't our info say there is a
// Placeholder?"). "Rare spawn (10%) · placeholder: a plaguebone skeleton · respawn 6:40 · despawns
// after 10 min unaggroed" on its own line under the row, the placeholders as links to their mob page. Nothing for a mob whose page
// states no share below 100% and no placeholder (shared/mobSpawnNote.ts).

import type { JSX } from 'react'
import { Box } from '@mui/material'
import type { MobEntry } from '@shared/types'
import { mobSpawnNote, mobSpawnNoteText, placeholderLabel } from '@shared/mobSpawnNote'
import { CellLink } from '../../lib/CellLink'
import { MOB_CATALOG } from './mobSearch'
import { mobRowFor } from './mobNameIndex'

/** The host's spacing around the line (theme spacing units). */
export interface SpawnLineSpacing {
  mt?: number
  mb?: number
}

/** Show at most this many placeholders; the rest are "+N more" (a zone's whole trash list is not a line). */
const MAX_SHOWN = 3

export function MobSpawnLine({
  name,
  page,
  entry,
  onOpenMob,
  sx
}: {
  /** the mob's name as the surface shows it; resolved against the catalog when `entry` is not given */
  name: string
  /** the wiki page the surface already knows the name is (a quest NPC's `page`) */
  page?: string | undefined
  /** the catalog row itself, when the surface holds it */
  entry?: MobEntry | undefined
  /** opens a placeholder's mob page (its in-game name, and its catalog row when known); absent, plain text */
  onOpenMob?: ((name: string, entry?: MobEntry) => void) | undefined
  /** the host's spacing around the line */
  sx?: SpawnLineSpacing
}): JSX.Element | null {
  const row = entry ?? mobRowFor(name, MOB_CATALOG, page)
  const note = row === undefined ? null : mobSpawnNote(row)
  if (note === null) return null
  const shownName = (p: string): string => mobRowFor(p, MOB_CATALOG)?.name ?? p
  const open = (p: string): void => onOpenMob?.(shownName(p), mobRowFor(p, MOB_CATALOG))
  const shown = note.placeholders.slice(0, MAX_SHOWN)
  const more = note.placeholders.length - shown.length
  const tail = [note.respawn === undefined ? undefined : `respawn ${note.respawn}`, note.despawn].filter((s) => s !== undefined)
  return (
    <Box
      data-testid="mob-spawn-line"
      title={mobSpawnNoteText(note, shownName)}
      sx={{ color: 'text.secondary', fontSize: 12, ...sx }}
    >
      <Box component="span" sx={{ color: 'warning.main' }}>{note.share}</Box>
      {shown.length > 0 && ` · ${placeholderLabel(note.placeholders.length)}: `}
      {shown.map((p, i) => (
        <span key={p}>
          {i > 0 && ', '}
          {onOpenMob === undefined ? shownName(p) : <CellLink text={shownName(p)} onOpen={() => open(p)} />}
        </span>
      ))}
      {more > 0 && ` +${String(more)} more`}
      {tail.length > 0 && ` · ${tail.join(' · ')}`}
    </Box>
  )
}
