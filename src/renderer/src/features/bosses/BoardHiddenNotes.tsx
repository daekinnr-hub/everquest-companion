// BoardHiddenNotes.tsx — the Raid Targets board says what its default rules keep off it (owner, 2026-12-15: "we need
// to make sure nothing is ever hidden if we don't have a filter to bring it back"): "N hidden: mini bosses · Show"
// beside the "Show mini bosses" switch, and "N hidden: unticked releases · Show" for the era panels the Era menu
// leaves out. The counts are rosterFilter.ts `boardHidden`; the line is the shared HiddenByFiltersNote.

import { useMemo, type JSX } from 'react'
import type { RaidEra } from '@shared/types'
import { expansionInPlay } from '@shared/eraScope'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { useEraShowAll } from '../../lib/useEraFilter'
import type { TargetStatus } from './bossStatus'
import { erasInPlay, targetEra } from './raidEras'
import { boardHidden, type RosterFilter } from './rosterFilter'

export function BoardHiddenNotes({ statuses, filter, panels, onShowMinis }: {
  statuses: TargetStatus[]
  /** the toolbar's filters, as the board applies them */
  filter: RosterFilter
  /** the era panels the board draws */
  panels: readonly RaidEra[]
  onShowMinis: () => void
}): JSX.Element {
  const showAllEras = useEraShowAll('bosses')
  const { query, defeatedOnly, defeated, hidden, showHidden, showMinis } = filter
  const shownKey = panels.join()
  const counts = useMemo(() => {
    const inPlay = erasInPlay(expansionInPlay)
    const era = { shown: (s: TargetStatus) => panels.includes(targetEra(s.target)), inPlay: (s: TargetStatus) => inPlay.includes(targetEra(s.target)) }
    return boardHidden(statuses, { query, defeatedOnly, defeated, hidden, showHidden, showMinis }, era)
  }, [statuses, query, defeatedOnly, defeated, hidden, showHidden, showMinis, shownKey]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <HiddenByFiltersNote count={counts.minis} reason="mini bosses" onShow={onShowMinis} testId="boss-minis-hidden" title="Show turns on Show mini bosses" />
      <HiddenByFiltersNote count={counts.eras} reason="unticked releases" onShow={showAllEras} testId="boss-era-hidden" title="Show ticks every release in the Era chip" />
    </>
  )
}
