// quests/QuestDropSources.tsx — the side panel's Kill section for a kill yielding one item: who drops it, the page's own
// mobs first, at most a handful (shared/quests/questKillSources.ts, owner 2026-12-06: "we don't want to see 500 ways to
// get an item in that little node or the side panel"), each with its zone and level, then "+N more sources" on the
// item's own card, which lists them all (KnownItemTooltip: no second list here).

import type { JSX } from 'react'
import { Box } from '@mui/material'
import type { QuestGraphNode } from '@shared/quests/questGraphTypes'
import { questSourcesRest, type QuestKillSources } from '@shared/quests/questKillSources'
import { formatQuestLoc, questLocNumbers } from '@shared/quests/questPageView'
import { questNpcPage } from '@shared/quests/questWikiPage'
import type { QuestLoc } from '@shared/quests/types'
import { CopyLoc } from '../../components/CopyLoc'
import type { QuestTabData } from './questData'
import { QuestItemCardOn } from './QuestItemText'
import type { QuestLinks } from './questPlaces'
import { NameLink, QuestWikiLink, WitnessNote, ZoneNameLinks } from './questUi'
import { QuestSpawnLine } from './QuestSpawnLine'

const dim = { color: 'text.secondary' }

/** The step's own NPC keeps its stated spot, as the panel's NPC line gives it (a click copies its /waypoint). */
function NpcLoc({ npc, zone, data }: { npc: string; zone: string | undefined; data: QuestTabData }): JSX.Element | null {
  const at = data.npcs[npc]?.loc
  const loc = formatQuestLoc(at)
  if (at === undefined || loc === undefined) return null
  return (
    <Box component="span" sx={dim}>
      {' · loc '}
      <CopyLoc loc={questLocNumbers(at)} mob={npc} {...(zone === undefined ? {} : { zone })} testId="quest-node-npc-loc">
        {loc}
      </CopyLoc>
    </Box>
  )
}

/** A source's spot as the item's data states it (a merchant's `|soldby` row): a click copies its /waypoint. */
function RowLoc({ name, zone, at }: { name: string; zone: string | undefined; at: QuestLoc }): JSX.Element | null {
  const loc = formatQuestLoc(at)
  if (loc === undefined) return null
  return (
    <Box component="span" sx={dim}>
      {' · loc '}
      <CopyLoc loc={questLocNumbers(at)} mob={name} {...(zone === undefined ? {} : { zone })} testId="quest-node-source-loc">
        {loc}
      </CopyLoc>
    </Box>
  )
}

export function QuestDropSources({ n, sources, data, links }: { n: QuestGraphNode; sources: QuestKillSources; data: QuestTabData; links: QuestLinks }): JSX.Element {
  const rest = questSourcesRest(sources)
  const item = n.item
  return (
    <Box data-testid="quest-node-sources">
      {sources.shown.map((s) => {
        const zone = s.zone
        return (
          <Box key={s.name} data-testid="quest-node-source" data-named={s.named ? 'true' : undefined}>
            <NameLink text={s.name} onOpen={() => links.onOpenNpc(s.name)} />
            <QuestWikiLink page={questNpcPage(s.name, data.npcs[s.name])} what={s.name} />
            {zone !== undefined && (
              <>
                {' · '}
                <ZoneNameLinks at={s} onOpen={links.onOpenZone} />
              </>
            )}
            {s.level !== undefined && <Box component="span" sx={dim}>{` · L${s.level}`}</Box>}
            <WitnessNote row={s} />
            {s.name === n.npc ? <NpcLoc npc={s.name} zone={zone} data={data} /> : s.loc !== undefined && <RowLoc name={s.name} zone={zone} at={s.loc} />}
            <QuestSpawnLine name={s.name} data={data} links={links} />
          </Box>
        )
      })}
      {rest > 0 && item !== undefined && (
        <Box sx={{ mt: 0.25 }}>
          <QuestItemCardOn item={item}>
            <Box component="span" data-testid="quest-node-sources-more" title="">
              <NameLink text={`${String(rest)} more sources`} onOpen={() => links.onOpenItem(item)} />
            </Box>
          </QuestItemCardOn>
        </Box>
      )}
    </Box>
  )
}
