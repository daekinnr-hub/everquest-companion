// OverlaysView — the sidebar's Config → Overlays page (owner, 2026-11-28: "I don't see the overlay
// as a tab/page in the sidebar under config as a 2ndary location?").
//
// A SECOND HOME, BUILT ONLY FROM PARTS THAT ALREADY EXIST, so no copy can drift:
//   - the on/off list and the rows under it (keep running in the tray, bring to front, reset all)
//     are components/OverlayToggleList.tsx, the same rows as the title bar's Overlay menu and
//     Preferences → Overlays → Show overlays;
//   - the settings below are the Preferences cards themselves: the same `PrefItem` descriptors,
//     drawn by the same `PrefSectionBlock`, inside the same `PrefsGate`. A change made here is the
//     change made there (one store, one warm snapshot), and a new card added to Preferences →
//     Overlays shows up here by itself.
// Embedding was chosen over a "settings" link per row because the overlays' settings are not per
// row: the per-overlay size and transparency live in ONE card (Preferences → Appearance →
// Overlays) with a row per window, and the rest (hide automatically, recover key, font, toast,
// banner, con card) apply to all of them. Links would have sent every row to the same two cards.

import { type JSX, useMemo } from 'react'
import { Box, Button, MenuList, Stack, Typography } from '@mui/material'
import type { OverlayKind } from '@shared/types'
import { overlayActionItems, useCloseToTrayMirror } from '../../components/OverlayToggleList'
import { OverlayListPanel } from '../../components/OverlayListPanel'
import { useOverlayList } from '../../components/useOverlayList'
import { OverlayResetDialog, useOverlayReset } from '../../components/OverlayResetDialog'
import { AreaTitle } from '../../components/AreaTitle'
import { PrefsGate } from '../preferences/prefsHydration'
import PrefSectionBlock from '../preferences/PrefSectionBlock'
import { useOverlayOpenAll } from '../preferences/OverlaysAppearanceSetting'
import { overlaysAppearanceItem } from '../preferences/TextSizeSetting'
import { overlayListItem } from '../preferences/OverlayListSetting'
import { overlaysSection, type PrefSection } from '../preferences/PreferencesView'

/** Every row's test id starts with this, so it never shares one with the menu or Preferences. */
export const OVERLAYS_PAGE_LIST = 'overlays-page-list'

const toggle = (kind: OverlayKind): void => {
  void window.eq.toggleOverlay(kind)
}

/** The grouped on/off rows with the action rows under them, as in the title bar's menu. */
function OverlaysPageList(): JSX.Element {
  // Seeded from the warm snapshot and kept current by main's push, so a window opened from the
  // title bar while this page is up ticks here too.
  const open = useOverlayOpenAll()
  const reset = useOverlayReset(() => undefined)
  const [tray, setTray] = useCloseToTrayMirror()
  const list = useOverlayList('page')
  return (
    <Stack spacing={0.5}>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        The same list as the title bar&apos;s Overlay menu and Preferences → Overlays. A star there is a star here; the
        menu folds and filters on its own.
      </Typography>
      <OverlayListPanel overlayState={open} onToggle={toggle} reset={reset} testid={OVERLAYS_PAGE_LIST} list={list} />
      <MenuList dense disablePadding data-testid={`${OVERLAYS_PAGE_LIST}-actions`}>
        {overlayActionItems({ tray, setTray, reset, testid: OVERLAYS_PAGE_LIST })}
      </MenuList>
      <OverlayResetDialog reset={reset} />
    </Stack>
  )
}

/**
 * The page's three blocks, in order: the list, then how the windows look (the per-overlay card),
 * then the rules that apply to all of them (Preferences → Overlays without its list, which is the
 * first block here already). Built once per mount: the cards are the descriptors' own elements.
 */
export function overlaysPageSections(): PrefSection[] {
  const rules = overlaysSection()
  return [
    {
      id: 'overlays-page-show',
      label: 'On and off',
      icon: rules.icon,
      items: [
        {
          id: 'overlays-page-show-list',
          label: 'Show overlays',
          content: <OverlaysPageList />
        }
      ]
    },
    { id: 'overlays-page-look', label: 'Appearance', icon: rules.icon, items: [overlaysAppearanceItem] },
    {
      id: 'overlays-page-rules',
      label: 'Behaviour',
      icon: rules.icon,
      items: rules.items.filter((i) => i.id !== overlayListItem.id)
    }
  ]
}

export default function OverlaysView({
  onOpenPrefs
}: {
  /** Opens a Preferences section: the meters' Combat choices live there and not here. */
  onOpenPrefs: (section: string) => void
}): JSX.Element {
  const sections = useMemo(overlaysPageSections, [])
  return (
    <Box data-testid="overlays-view" sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 960 }}>
      <AreaTitle title="Overlays" />
      {/* The gate the Preferences pane sits behind (JOS-340): no card paints a value it does not
          know. The snapshot is warm after the first read, so a return to this page has no wait. */}
      <PrefsGate>
        <Stack spacing={2.5}>
          {sections.map((s) => (
            <PrefSectionBlock key={s.id} section={s} />
          ))}
        </Stack>
      </PrefsGate>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Whose damage the meters show and where pet damage sits:
        </Typography>
        <Button size="small" data-testid="overlays-page-open-combat" onClick={() => onOpenPrefs('combat')}>
          Preferences → Combat
        </Button>
      </Box>
    </Box>
  )
}
