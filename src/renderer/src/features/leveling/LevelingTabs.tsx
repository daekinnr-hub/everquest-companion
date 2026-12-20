// leveling/LevelingTabs.tsx — the Leveling tab's sections, "Stats | Guide | Where to level" (owner, 2026-11-28;
// the third 2026-12-09). Stats is LevelingView, unchanged; Guide is guide/LevelingGuide. "Where to level" is
// not a section: it is a door to Maps > Where to level (owner, 2026-12-09: "put a tab on the leveling called
// where to level, and point it at the maps tab"), so there is one table, kept in one place.
//
// ITS OWN COMPONENT FOR THE CEILINGS, like maps/MapsTabs: LevelingView sits at the complexity and
// line ceilings, so the tab state lives here and App mounts this in its place with the same props.
//
// A LEVEL DEEP LINK OPENS STATS. A toast's "what's new at this level" arrives as a new nonce; the
// level panel it targets is on Stats, so a nonce seen while Guide is open switches back first.
// The section picked last is remembered for the session (the view unmounts on every tab switch).

import { useState, type JSX } from 'react'
import { Stack, Tab } from '@mui/material'
import { SectionTabs } from '../../components/SectionTabs'
import LevelingView, { type LevelingViewProps } from './LevelingView'
import LevelingGuide from './guide/LevelingGuide'
import { useHistoryState } from '../../lib/useViewHistory'
import { lastLevelingSection, setLevelingSection, type LevelingSection } from './levelingSection'

export interface LevelingTabsProps extends LevelingViewProps {
  /** Maps > Where to level (the "Where to level" tab is a link there, not a section) */
  onOpenWhereToLevel?: () => void
}

export default function LevelingTabs({ onOpenWhereToLevel, ...props }: LevelingTabsProps): JSX.Element {
  const nonce = props.focusNonce ?? 0
  // the section rides the history entry a link leaves (lib/viewHistory.ts); else the session's last
  const [section, setSection] = useHistoryState<LevelingSection>('leveling', 'section', () => ((props.focusLevel ?? null) !== null ? 'stats' : lastLevelingSection()))
  const [seenNonce, setSeenNonce] = useState(nonce)
  if (nonce !== seenNonce) {
    setSeenNonce(nonce)
    setLevelingSection('stats')
    if (section !== 'stats') setSection('stats')
  }
  return (
    <Stack spacing={1.5} sx={{ minWidth: 0 }}>
      <SectionTabs
        value={section}
        onChange={(_e, v: LevelingSection | 'where') => {
          if (v === 'where') {
            onOpenWhereToLevel?.()
            return
          }
          setLevelingSection(v)
          setSection(v)
        }}
      >
        <Tab value="stats" label="Stats" data-testid="leveling-tab-stats" />
        <Tab value="guide" label="Guide" data-testid="leveling-tab-guide" />
        {onOpenWhereToLevel !== undefined && (
          <Tab value="where" label="Where to level ↗" title="Opens Maps > Where to level" data-testid="leveling-tab-where" />
        )}
      </SectionTabs>
      {section === 'guide' ? <LevelingGuide /> : <LevelingView {...props} />}
    </Stack>
  )
}
