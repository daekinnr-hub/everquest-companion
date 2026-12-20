// SectionTabs — the ONE tab bar look (owner, 2026-12-12: "do what you think to fix the issues" of the visual review that
// found UPPERCASE tabs on Loot, Leveling, Maps, Pets, Plane of Sky, Macros and Alt. Adv., mixed case on Gear and Spells,
// and four heights, 28 to 40 px). Every area's tab bar draws this, so a tab is the same object on every page (RULES.md 21):
// MUI's own tab text (UPPERCASE, the style most areas already had, so the least churn), 36 px tall, a divider under it.
// AreaTabs (Gear, Spells) takes the same geometry through `SECTION_TABS_SX`.
//
// Only the look lives here. A caller keeps its own `value`, `onChange`, testids and children; text-transform changes only
// how a label is drawn, so a tab's accessible name (what the e2e finds by role and name) is unchanged.
//
// A bar that shares its row with other controls (Maps' era chip, Alt. Adv.'s search) passes `divider={false}` and puts
// `SECTION_ROW_SX` on the row, so the line runs under the whole row.

import type { JSX } from 'react'
import { Tabs, type TabsProps } from '@mui/material'
import type { SxProps, Theme } from '@mui/material/styles'

/** One height for every tab bar. */
export const SECTION_TAB_HEIGHT = 36

/** The bar's geometry: the height, and each tab's own height, padding and text size. MUI's default text (UPPERCASE) is
 *  kept, a size down (13 px, the small toggle buttons' size) and with 12 px sides, so Gear's seven tabs still fit a
 *  1000 px window as they did in mixed case. */
export const SECTION_TABS_SX = {
  minHeight: SECTION_TAB_HEIGHT,
  flexShrink: 0,
  '& .MuiTab-root': { minHeight: SECTION_TAB_HEIGHT, minWidth: 0, py: 0.5, px: 1.5, fontSize: 13 }
} as const

/** The line under a bar, or under the row a bar shares with other controls. */
export const SECTION_ROW_SX = { borderBottom: 1, borderColor: 'divider' } as const

export type SectionTabsProps = TabsProps & {
  /** Draw the line under the bar (default). Off when the bar sits in a row that draws `SECTION_ROW_SX` itself. */
  divider?: boolean
}

/** MUI Tabs in the app's one tab bar look; the caller's `sx` lays on top. */
export function SectionTabs({ divider = true, sx, children, ...rest }: SectionTabsProps): JSX.Element {
  const own = divider ? { ...SECTION_TABS_SX, ...SECTION_ROW_SX } : SECTION_TABS_SX
  return (
    <Tabs {...rest} sx={[own, ...(Array.isArray(sx) ? (sx as unknown[]) : [sx])] as SxProps<Theme>}>
      {children}
    </Tabs>
  )
}
