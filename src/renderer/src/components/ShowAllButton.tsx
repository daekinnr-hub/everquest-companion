// ShowAllButton — a long list's one control: it draws its first rows, this shows the rest and puts them away again.
// The Factions tab's, shared since the Loot item page (2026-12-16). Nothing is drawn when every row already is.

import type { JSX } from 'react'
import { Button } from '@mui/material'

/** The cap's toggle under a list: "Show all N <noun>" / "Show the best N" (`less` where the list is not a ranking). */
export function ShowAllButton({
  all,
  total,
  cap,
  noun,
  less = `Show the best ${String(cap)}`,
  onToggle,
  testId
}: {
  all: boolean
  total: number
  cap: number
  noun: string
  less?: string
  onToggle: () => void
  testId: string
}): JSX.Element | null {
  if (total <= cap) return null
  return (
    <Button
      size="small"
      variant="text"
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
      sx={{ alignSelf: 'flex-start', textTransform: 'none', px: 0, minWidth: 0 }}
    >
      {all ? less : `Show all ${String(total)} ${noun}`}
    </Button>
  )
}
