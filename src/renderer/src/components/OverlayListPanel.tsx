// OverlayListPanel.tsx: the overlay on/off list where there is room for it, the sidebar's Overlays page and
// Preferences → Overlays → Show overlays (owner, 2026-12-17, of the page: "that same functionality needs to extend to
// this page and be better flushed out here"). The same rows, stars and folding headers as the title bar's menu
// (OverlayToggleList.tsx), plus what a page has room for: Favorites only as the app's filter chip, Fold all, how many
// are on, what Favorites only leaves out, and the groups side by side when the pane is wide enough for two.

import type { JSX } from 'react'
import { Box, Button, MenuList, Stack, Typography } from '@mui/material'
import { hiddenWords } from '@shared/overlayList'
import { FilterChip } from './FilterChip'
import { HiddenByFiltersNote } from './HiddenByFiltersNote'
import { groupRows, OVERLAY_MENU_ROWS, overlayMenuView, overlayRow, type OverlayToggleProps } from './OverlayToggleList'

/** A group column's least width, px: a name and most of what it is for, on one line. */
const GROUP_MIN_PX = 380

export function OverlayListPanel(props: OverlayToggleProps): JSX.Element {
  const view = overlayMenuView(props)
  const { list, testid } = props
  const on = OVERLAY_MENU_ROWS.filter(([k]) => props.overlayState[k]).length
  const anyOpen = view.groups.some((g) => !g.folded)
  return (
    <Stack spacing={1} data-testid={testid}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <FilterChip
          label="Favorites only"
          count={list.favorites.length}
          on={view.flat !== null}
          disabled={list.favorites.length === 0}
          title={list.favorites.length === 0 ? 'Star an overlay first' : 'List only the overlays you starred, here and nowhere else'}
          testId={`${testid}-favorites-only`}
          onChange={list.setOnly}
        />
        {view.flat === null && (
          <Button size="small" variant="outlined" data-testid={`${testid}-fold-all`} onClick={() => list.foldAll(anyOpen)}>
            {anyOpen ? 'Fold all' : 'Open all'}
          </Button>
        )}
        <HiddenByFiltersNote count={view.hidden} reason={hiddenWords(view.hiddenOn)} onShow={() => list.setOnly(false)} testId={`${testid}-hidden`} />
        <Typography variant="caption" data-testid={`${testid}-on-count`} sx={{ color: 'text.secondary', ml: 'auto' }}>
          {`${String(on)} of ${String(OVERLAY_MENU_ROWS.length)} on`}
        </Typography>
      </Box>
      {view.flat !== null ? (
        <MenuList dense disablePadding data-testid={`${testid}-favorites`}>
          {view.flat.map(overlayRow(props))}
        </MenuList>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${String(GROUP_MIN_PX)}px, 1fr))`, columnGap: 2, alignItems: 'start' }}>
          {view.groups.map((g) => (
            <MenuList key={g.category} dense disablePadding data-testid={`${testid}-groups-${g.category}`}>
              {groupRows(g, props)}
            </MenuList>
          ))}
        </Box>
      )}
    </Stack>
  )
}
