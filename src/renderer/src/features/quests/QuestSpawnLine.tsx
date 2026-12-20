// quests/QuestSpawnLine.tsx — the shared spawn line (mobs/MobSpawnLine.tsx) under a quest NPC or a
// dropper, resolved through the page the quest pack names for it; a placeholder opens in the Mobs tab
// (owner, 2026-12-08, Brother Balatin: "why doesn't our info say there is a Placeholder?").

import type { JSX } from 'react'
import { mobSpawnNote, mobSpawnNoteText } from '@shared/mobSpawnNote'
import { MobSpawnLine, type SpawnLineSpacing } from '../mobs/MobSpawnLine'
import { mobRowFor } from '../mobs/mobNameIndex'
import { MOB_CATALOG } from '../mobs/mobSearch'
import type { QuestTabData } from './questData'
import type { QuestLinks } from './questPlaces'

export function QuestSpawnLine({ name, data, links, sx }: { name: string; data: QuestTabData; links: QuestLinks; sx?: SpawnLineSpacing }): JSX.Element | null {
  const info = data.npcs[name]
  // The pack found no mob page for this name: a catalog row by the bare name would be a guess.
  if (info?.noPage === true) return null
  return <MobSpawnLine name={name} page={info?.page} onOpenMob={links.onOpenMob ?? links.onOpenNpc} {...(sx === undefined ? {} : { sx })} />
}

/** The same line as plain words, the mob's name first, where a card names several ("Brother Qwinn: Rare spawn ..."). */
export function QuestSpawnWords({ names }: { names: readonly string[] }): JSX.Element {
  return (
    <>
      {names.map((name) => {
        const row = mobRowFor(name, MOB_CATALOG)
        const note = row === undefined ? null : mobSpawnNote(row)
        return note === null ? null : <div key={name} data-testid="quest-next-spawn">{`${name}: ${mobSpawnNoteText(note, (p) => mobRowFor(p, MOB_CATALOG)?.name ?? p)}`}</div>
      })}
    </>
  )
}
