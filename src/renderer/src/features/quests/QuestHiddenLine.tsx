// quests/QuestHiddenLine.tsx — the line under the count that says what the Era chip keeps off the list (owner,
// 2026-12-15: "we need to make sure nothing is ever hidden if we don't have a filter to bring it back"):
// "N hidden: not out yet · Show" (Show = the chip's "Also show what is not out yet"), and the quests of a release
// the chip unticks, its Show ticking every release (review 2026-12-16). Said always,
// not only while searching; a search's out-of-era epics keep their "Turn on Epic quests" link.

import type { JSX } from 'react'
import { Link, Stack } from '@mui/material'
import type { QuestBrowseResult } from '@shared/quests/questBrowse'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'

export interface QuestHiddenLineProps {
  result: QuestBrowseResult
  /** quests of a release the Era chip unticks that the list would otherwise show (`questReleasesHidden`) */
  releases: number
  onShowLater: () => void
  /** ticks every release on the Era chip (useEraShowAll('quests')) */
  onShowReleases: () => void
  onShowEpics: () => void
}

/** A search's hits that wait for their era and are epics: one click lists them locked. */
function EpicsLink({ epics, onShowEpics }: { epics: number; onShowEpics: () => void }): JSX.Element {
  return (
    <Link component="button" type="button" variant="caption" onClick={onShowEpics} color="secondary" sx={{ verticalAlign: 'baseline' }} data-testid="quests-later-epics">
      Turn on Epic quests to see {epics === 1 ? 'the epic' : `the ${String(epics)} epics`}
    </Link>
  )
}

export function QuestHiddenLine({ result, releases, onShowLater, onShowReleases, onShowEpics }: QuestHiddenLineProps): JSX.Element | null {
  const notOut = result.notOutYet ?? 0
  const epics = result.later?.epics ?? 0
  if (notOut === 0 && releases === 0 && epics === 0) return null
  return (
    <Stack direction="row" spacing={1.5} useFlexGap data-testid="quests-later" sx={{ flexWrap: 'wrap', alignItems: 'baseline', mb: 0.75 }}>
      <HiddenByFiltersNote
        count={notOut}
        reason="not out yet"
        onShow={onShowLater}
        title="Show ticks the Era chip's 'Also show what is not out yet'"
        testId="quests-not-out-hidden"
      />
      <HiddenByFiltersNote count={releases} reason="expansion unticked in Era" onShow={onShowReleases} title="Show ticks every release in the Era chip" testId="quests-releases-hidden" />
      {epics > 0 && <EpicsLink epics={epics} onShowEpics={onShowEpics} />}
    </Stack>
  )
}
