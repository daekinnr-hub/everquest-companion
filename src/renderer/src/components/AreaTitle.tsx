// AreaTitle — a page's name row, the one treatment (the visual review, 2026-12-12: Quests' title was a size up, Overlays'
// stood alone in bold, Pet Den's and Macros' carried a caption beside them). The name is an h6 (the size most pages
// already used), its one line of help sits beside it on the same baseline, and whatever the page adds (a Back link, a
// spinner, links or a button pushed right with `ml: 'auto'`) follows in the same wrapping row.
//
// A page whose top is a tab bar (Gear, Spells, Loot, Leveling, Maps, Plane of Sky) has no title row: the bar is its
// header. A page with both (Pet Den, Macros) draws this row, then its SectionTabs.

import type { JSX, ReactNode } from 'react'
import { Stack, Typography } from '@mui/material'

export interface AreaTitleProps {
  title: string
  /** One line of help beside the name. */
  caption?: ReactNode
  /** Drawn before the name (a Back link). */
  start?: ReactNode
  /** Drawn after the caption, in the same row. */
  children?: ReactNode
  testId?: string
}

export function AreaTitle({ title, caption, start, children, testId }: AreaTitleProps): JSX.Element {
  return (
    <Stack direction="row" useFlexGap sx={{ alignItems: 'baseline', columnGap: 1.5, rowGap: 0.5, flexWrap: 'wrap', flexShrink: 0 }} data-testid={testId}>
      {start}
      <Typography variant="h6" component="h1">
        {title}
      </Typography>
      {caption !== undefined && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {caption}
        </Typography>
      )}
      {children}
    </Stack>
  )
}
