// quests/QuestRaiseFold.tsx — "How to raise <faction>" on a step a faction gate holds back (owner, 2026-12-04:
// "the user can look this up most of the time by going into the faction section. It wouldn't hurt to have
// maybe a drop down potentially or expandable list or something, but again, we don't want to overwhelm them.
// They can always go to that page"). Folded by default (`stepRaise`, one remembered choice): open, it lists the
// few best kills the mob pages say raise the faction (shared/quests/questFactionRaise.ts), each with its level,
// zone, copyable spot and its losses on factions the plan needs, then how many quests raise it and the link to
// the faction on the Factions tab. The mob catalog loads only once the fold is opened. Above the kills, the best
// repeatable turn-ins for the faction (FactionRepeatPointer.tsx, the Factions panel's "Raise it:", 2026-12-05).

import { type JSX, useEffect, useMemo, useSyncExternalStore } from 'react'
import { Box } from '@mui/material'
import { factionNameKey } from '@shared/outputs/factions'
import { questRaiseKills, questRaiseSideWords, type QuestRaiseRow } from '@shared/quests/questFactionRaise'
import { graphNeeds } from '@shared/quests/questMarks'
import { factionSearchName, standingPointsFor } from '@shared/quests/questPageView'
import { questCountKey } from '@shared/quests/questEvidence'
import type { QuestGraphNode } from '@shared/quests/questGraphTypes'
import { CopyLoc } from '../../components/CopyLoc'
import { FactionLink } from '../../lib/factionLink'
import { factionWorkIndex } from '../factions/factionQuests'
import { FactionRepeatPointer } from '../factions/FactionRepeatPointer'
import { useQuestStepView } from './questStepContext'
import { loadMobCatalog, loadedMobCatalog, mobCatalogLoaded, subscribeMobCatalog } from '../mobs/mobCatalog'
import type { QuestLinks } from './questPlaces'
import { QuestFoldCard } from './QuestFoldCard'
import { NameLink, ZoneNameLink } from './questUi'

const dim = { color: 'text.secondary' }

export interface QuestRaiseFoldProps {
  faction: string
  byKey: ReadonlyMap<string, QuestGraphNode>
  standings: Readonly<Record<string, string>>
  links: QuestLinks
}

/** One kill: the mob (a click opens it), level, zone, its spot (copies a /waypoint), the gain, and its cost. */
function KillRow({ r, links }: { r: QuestRaiseRow; links: QuestLinks }): JSX.Element {
  const open = links.onOpenMob ?? links.onOpenNpc
  const zone = r.zone
  const others = r.others > 0 ? `moves ${String(r.others)} other faction${r.others === 1 ? '' : 's'} too` : undefined
  return (
    <Box data-testid="quest-raise-row" title={others} sx={{ fontSize: 13, my: 0.25 }}>
      <Box component="span" sx={{ fontWeight: 600, color: 'success.light', mr: 0.75 }}>
        {r.gain}
      </Box>
      <NameLink text={r.mob} onOpen={() => open(r.mob)} />
      <Box component="span" sx={dim}>
        {r.level === undefined ? '' : ` · L${r.level}`}
        {zone === undefined ? '' : ' · '}
      </Box>
      {zone !== undefined && <ZoneNameLink zone={zone} onOpen={() => links.onOpenZone(zone)} />}
      {r.loc !== undefined && (
        <Box component="span" sx={dim}>
          {' · '}
          <CopyLoc loc={r.loc} mob={r.mob} {...(zone === undefined ? {} : { zone })} testId="quest-raise-loc" />
        </Box>
      )}
      {r.sides.length > 0 && (
        <Box data-testid="quest-raise-cost" sx={{ fontSize: 12, color: 'warning.main', pl: 1.5 }}>
          {questRaiseSideWords(r.sides)}
        </Box>
      )}
    </Box>
  )
}

/** The fold's body, drawn only while it is open: the catalog is asked for here. */
function RaiseBody({ faction, byKey, standings, links }: QuestRaiseFoldProps): JSX.Element {
  const ready = useSyncExternalStore(subscribeMobCatalog, mobCatalogLoaded)
  useEffect(() => {
    void loadMobCatalog()
  }, [])
  const list = useMemo(() => {
    const mobs = ready ? loadedMobCatalog() : null
    return mobs === null ? null : questRaiseKills(faction, mobs, graphNeeds({ nodes: [...byKey.values()] }))
  }, [ready, faction, byKey])
  const quests = factionWorkIndex().get(factionNameKey(faction))?.raise.length ?? 0
  const { held, standingPoints } = useQuestStepView().evidence
  const heldOf = useMemo(() => (item: string): number => held[questCountKey(item)] ?? 0, [held])
  const need = useMemo(() => graphNeeds({ nodes: [...byKey.values()] }).get(factionNameKey(faction)), [byKey, faction])
  return (
    <Box sx={{ fontSize: 13 }} data-testid="quest-raise-body">
      {/* the best repeatable turn-ins first, the Factions panel's own pointer (owner, 2026-12-05) */}
      {need !== undefined && (
        <Box sx={{ mb: 0.5 }}>
          <FactionRepeatPointer faction={faction} standing={need} points={standingPointsFor(standingPoints, faction)} held={heldOf} onOpenQuest={links.onOpenQuest} inset={false} />
        </Box>
      )}
      {list === null && <Box sx={dim}>Reading the mob pages…</Box>}
      {list !== null && list.rows.length === 0 && <Box sx={dim}>No mob page on record says a kill raises it.</Box>}
      {list !== null && list.rows.length > 0 && (
        <>
          <Box sx={{ ...dim, fontSize: 12, mb: 0.25 }}>
            {`Kills that raise it (${String(list.rows.length)} of ${String(list.total)}, fewest side costs first)`}
          </Box>
          {list.rows.map((r) => (
            <KillRow key={r.page} r={r} links={links} />
          ))}
        </>
      )}
      <Box data-testid="quest-raise-more" sx={{ ...dim, fontSize: 12, mt: 0.5 }}>
        {quests > 0 ? `${String(quests)} quest${quests === 1 ? '' : 's'} raise it. ` : ''}
        <FactionLink name={faction} openAs={factionSearchName(standings, faction)} text="All of it on the Factions tab" />
      </Box>
    </Box>
  )
}

/** The fold (its body is mounted only while it is open, QuestFoldCard.tsx, so a shut fold never loads the catalog). */
export function QuestRaiseFold(p: QuestRaiseFoldProps): JSX.Element {
  return (
    <Box sx={{ mt: 0.75 }}>
      <QuestFoldCard panel="stepRaise" title={`How to raise ${p.faction}`} dense testId="quest-raise" data={{ faction: p.faction }}>
        <RaiseBody {...p} />
      </QuestFoldCard>
    </Box>
  )
}
