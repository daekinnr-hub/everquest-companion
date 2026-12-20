// quests/QuestPanelMarks.tsx — the node panel's "Faction and danger" section (plan D20): every mark the
// step carries in words with its icon, loud first; on a quest's final step also the hits the quest's
// page states but ties to no step ("At some step of this quest"), never pinned to a guessed step. A
// lowers / raises line is the faction's ignore toggle (plan D32); an ignored loss reads dimmed with
// "(ignored)". A need is never ignored, so its line is no toggle. Each lowers / raises line carries the
// character's own standing at its right (owner 2026-12-07: "can we list our current faction next to
// this?"): the Factions tab's live rows, worded by questFactionYours.ts. A turn-in step that raises a faction
// not at max ends the section with the "To max" box (QuestToMaxBox.tsx).

import type { JSX } from 'react'
import { Box, Typography } from '@mui/material'
import type { QuestGraph, QuestGraphNode } from '@shared/quests/questGraphTypes'
import { graphNeeds, questNodeMarks, questPanelMarkLines, questUnpinnedFor, unpinnedWords, type QuestMarkLine, type QuestNodeMarks } from '@shared/quests/questMarks'
import { questFactionYours, questGraphRaises, questYoursRowFor, type QuestYoursTone } from '@shared/quests/questFactionYours'
import type { QuestEvidence } from '@shared/quests/types'
import { formatAge } from '../../lib/formatDate'
import { useFactionData, type FactionsData } from '../factions/useFactionRows'
import type { QuestTabData } from './questData'
import { FactionCareButton, useIgnoredFactions } from './QuestFactionCare'
import { useQuestMarkColors } from './questMarkColors'
import { QuestMarkChip } from './QuestMarkIcons'
import { QuestToMaxBox } from './QuestToMaxBox'
import { questRepeatsForFaction } from '@shared/quests/questFactionToMax'

const dim = { color: 'text.secondary' }

/** The final step of each quest it ends: the hits its page ties to no step. */
function unpinnedFor(n: QuestGraphNode, g: QuestGraph, data: QuestTabData, ignored: ReadonlySet<string>): { name: string; words: string }[] {
  const pages = Object.entries(g.questRoots).filter(([, key]) => key === n.key).map(([page]) => page)
  return pages.flatMap((page) => {
    const q = data.byPage.get(page)
    // a hit this player's log pinned to a step is on that step's marks, not here (questLogHits.ts)
    const words = q === undefined ? '' : unpinnedWords(questUnpinnedFor(g, q, data.details), ignored)
    return words === '' ? [] : [{ name: q?.name ?? page, words }]
  })
}

/** The theme's good / bad tokens (they follow the colourblind look, goodBad.ts). */
const TONE_COLOR: Record<QuestYoursTone, string> = { good: 'success.main', bad: 'error.main', warn: 'warning.main', plain: 'text.secondary' }

/** "yours -348 / 2000" at the right of a lowers / raises line, its hover the word, the cap and the export's age. */
function YoursValue({ line, marks, graph, factions }: { line: QuestMarkLine; marks: QuestNodeMarks; graph: QuestGraph; factions: FactionsData }): JSX.Element | null {
  const faction = line.faction
  if (faction === undefined || (line.kind !== 'hurts' && line.kind !== 'helps')) return null
  const up = line.kind === 'helps'
  const mark = (up ? marks.helps : marks.hurts).find((x) => x.faction === faction)
  const yours = questFactionYours({
    faction,
    up,
    row: questYoursRowFor(factions.rows, faction),
    hasExport: factions.rows !== null,
    ...(mark?.neededAt === undefined ? {} : { neededAt: mark.neededAt }),
    raisedElsewhere: !up && questGraphRaises(graph, faction),
    ignored: mark?.ignored === true,
    ...(factions.exportAt === null ? {} : { exportAt: factions.exportAt }),
    age: (ts) => formatAge(ts, Date.now(), 'long')
  })
  return (
    <Box component="span" title={yours.title} data-testid="quest-faction-yours" data-state={yours.state} data-tone={yours.tone} sx={{ ml: 'auto', pl: 1.5, whiteSpace: 'nowrap', cursor: 'help', color: TONE_COLOR[yours.tone], fontVariantNumeric: 'tabular-nums' }}>
      {yours.text}
    </Box>
  )
}

/** The page says this step's turn-in repeats for faction (questFactionToMax.ts `questRepeatsForFaction`). */
function repeatsOf(n: QuestGraphNode, data: QuestTabData): boolean {
  const page = n.step?.page ?? n.own[0]
  return questRepeatsForFaction(page === undefined ? undefined : data.byPage.get(page), page === undefined ? undefined : data.details[page], n)
}

export function QuestPanelMarks({ n, graph, evidence, data }: { n: QuestGraphNode; graph: QuestGraph; evidence: QuestEvidence; data: QuestTabData }): JSX.Element | null {
  const m = useQuestMarkColors()
  const care = useIgnoredFactions()
  const factions = useFactionData()
  const marks = questNodeMarks(n, graph, evidence.standings, { needed: graphNeeds(graph), ignored: care.ignored })
  // the note has its own "Note" line in the panel (QuestNodePanel), not one under "Faction and danger"
  const lines = questPanelMarkLines(marks)
  const unpinned = unpinnedFor(n, graph, data, care.ignored)
  if (lines.length === 0 && unpinned.length === 0) return null
  return (
    <Box sx={{ mt: 1.5 }} data-testid="quest-node-marks-panel">
      <Typography variant="caption" component="h4" sx={{ ...dim, fontWeight: 600 }}>
        Faction and danger
      </Typography>
      {lines.map((l, i) => {
        const chip = <QuestMarkChip kind={l.kind} color={m[l.kind]} size={13} fontSize={13} text={l.words} quiet={l.quiet === true} {...(l.need === undefined ? {} : { need: l.need })} />
        return (
          <Box key={`${l.kind}:${String(i)}`} sx={{ fontSize: 13, my: 0.25, display: 'flex', alignItems: 'baseline' }}>
            {l.faction !== undefined && l.kind !== 'needs' ? (
              <FactionCareButton faction={l.faction} care={care}>
                {chip}
              </FactionCareButton>
            ) : (
              chip
            )}
            <YoursValue line={l} marks={marks} graph={graph} factions={factions} />
          </Box>
        )
      })}
      {unpinned.map((u) => (
        <Box key={u.name} sx={{ fontSize: 13, my: 0.25 }} data-testid="quest-node-unpinned">
          <Box component="span" sx={dim}>At some step of {u.name}: </Box>
          {u.words}
        </Box>
      ))}
      <QuestToMaxBox n={n} evidence={evidence} factions={factions} repeats={repeatsOf(n, data)} />
    </Box>
  )
}
