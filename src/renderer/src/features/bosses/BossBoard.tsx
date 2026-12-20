// BossBoard — the roster's scroll area and the detail panel, a fixed column on its right in BOTH layouts
// (owner, 2026-12-12: "make it so hovering also shows the details on the right"). The roster reflows into
// the width the panel leaves; List's column is a little narrower than Tile's (raidBoard.DETAIL_PANEL_WIDTH).
// The board owns the detail store (detailStore.ts) and hands it down by context, so a hover re-renders the
// panel and the one row it lights, never the roster. It reads every boss once too (useBossFacts.ts) and
// hands the readings down the same way.

import { type JSX, type ReactNode, useEffect, useMemo } from 'react'
import { Box, Paper, Stack } from '@mui/material'
import { BossDetailContent, type PanelProps } from './BossDetailPanel'
import { DetailContext } from './BossInfo'
import { createDetailStore, shownBoss } from './detailStore'
import { BossReadingsContext, useBossReadings } from './useBossFacts'
import { DETAIL_PANEL_WIDTH, type BossLayout } from './raidBoard'

export function BossBoard({ layout, panel, children }: { layout: BossLayout; panel: PanelProps; children: ReactNode }): JSX.Element {
  const store = useMemo(() => createDetailStore(), [])
  // Escape: the panel back to the summary (a pin included), as its close does.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && shownBoss(store.get()) !== null) store.close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store])
  const value = useMemo(() => ({ store }), [store])
  const readings = useBossReadings()
  return (
    <DetailContext.Provider value={value}>
      <BossReadingsContext.Provider value={readings}>
        {/* THE FRAME'S WIDTH, NEVER THE ROSTER'S (owner 2026-12-12: at ~2300px the panel and the tally ran off the
            window's right edge). The roster column is `flex: 1 1 0` with `width: 0`, so its content (a zone box's
            one-line row of tiles, a long name) adds nothing to the board's own width: it wraps or scrolls inside,
            and the panel keeps its fixed column at the right edge. */}
        <Stack direction="row" spacing={1.75} sx={{ flexGrow: 1, minHeight: 0, width: '100%', minWidth: 0 }}>
          {/* SIZE CONTAINMENT: the column takes its size from the frame alone, so a panel that grows or shrinks with
              the hovered boss does not make the browser lay out the List's columns again to ask how tall they are. */}
          {/* overflowX auto: a List column never narrower than its longest name (BossView `useListWidth`) scrolls
              sideways inside the roster when the roster is narrower than it. */}
          <Box data-testid="boss-roster" sx={{ flex: '1 1 0', width: 0, minWidth: 0, overflowX: 'auto', overflowY: 'auto', contain: 'size layout' }}>
            {children}
          </Box>
          <Paper
            variant="outlined"
            data-testid="boss-detail-panel"
            data-layout={layout}
            sx={{ width: DETAIL_PANEL_WIDTH[layout], flexShrink: 0, alignSelf: 'flex-start', maxHeight: '100%', overflow: 'auto', p: 1.5 }}
          >
            <BossDetailContent props={panel} />
          </Paper>
        </Stack>
      </BossReadingsContext.Provider>
    </DetailContext.Provider>
  )
}
