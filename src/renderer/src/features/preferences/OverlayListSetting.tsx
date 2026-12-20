// OverlayListSetting — Preferences → Overlays → Show overlays: every overlay's on/off switch under
// its group, the same list as the title bar's Overlay menu (owner, 2026-11-28: "make the overlay a
// tab under config also, just so it's consistent on where to find it, but also leave it from the
// drop down title bar area"). Both draw components/OverlayToggleList.tsx, so they cannot drift.
// The item names itself here, as PerfSetting's does, because PreferencesView.tsx sits at its ceiling.

import type { JSX } from 'react'
import { Stack, Typography } from '@mui/material'
import type { OverlayKind } from '@shared/types'
import { OVERLAY_KIND_LABEL } from '@shared/overlayLabels'
import { OVERLAY_MENU_ROWS } from '../../components/OverlayToggleList'
import { OverlayListPanel } from '../../components/OverlayListPanel'
import { useOverlayList } from '../../components/useOverlayList'
import { OverlayResetDialog, useOverlayReset } from '../../components/OverlayResetDialog'
import { useOverlayOpenAll } from './OverlaysAppearanceSetting'
import type { PrefItem } from './PreferencesView'

const toggle = (kind: OverlayKind): void => {
  void window.eq.toggleOverlay(kind)
}

function OverlayListSetting(): JSX.Element {
  // Seeded from the pane's snapshot and kept current by main's push, so a window opened from the
  // title bar while this pane is up ticks here too.
  const open = useOverlayOpenAll()
  const reset = useOverlayReset(() => undefined)
  const list = useOverlayList('page')
  return (
    <Stack spacing={0.5}>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        Also in the title bar&apos;s Overlay menu.
      </Typography>
      <OverlayListPanel overlayState={open} onToggle={toggle} reset={reset} testid="pref-overlay-list" list={list} />
      <OverlayResetDialog reset={reset} />
    </Stack>
  )
}

/** Every overlay's own name is a search word, so typing "swing" or "zone & loot" finds the list. */
export const overlayListItem: PrefItem = {
  id: 'overlay-list',
  label: 'Show overlays',
  keywords: `overlay overlays list show hide open close turn on off toggle enable window menu favorite favorites star fold ${OVERLAY_MENU_ROWS.map(([kind]) => OVERLAY_KIND_LABEL[kind]).join(' ')}`,
  content: <OverlayListSetting />
}
