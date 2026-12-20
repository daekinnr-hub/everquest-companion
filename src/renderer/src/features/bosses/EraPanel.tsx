// EraPanel — one expansion's part of the Raid Targets roster, under a header that folds it (owner,
// 2026-12-11: the Classic / Rulers of Kunark tabs hid Kunark, "if i didn't see it, others won't").
// Every era is drawn on the same page, newest first (raidEras.ts, ERA_PANEL_ORDER); the shared toolbar
// above them filters all of them. The header is the app's fold row (chevron, name, count; the same
// look as SuggestSections' SectionShell and the Factions race cards), one size up because it sits
// above the roster's own section headers.

import { type JSX, type ReactNode, useCallback, useState } from 'react'
import { Box, Collapse, IconButton, Stack, Typography } from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import type { RaidEra } from '@shared/types'
import { ERA_LABEL, ERA_PANEL_ORDER, RETIRED_ERA_KEY, eraOpenKey, parseEraOpen } from './raidEras'

/**
 * Each panel's fold, remembered per era. Open is the default and is stored as no key, so a new era
 * opens for everyone. The first read also drops the retired era-tab choice, which nothing reads now.
 */
export function useEraOpen(): { open: Record<RaidEra, boolean>; toggle: (era: RaidEra) => void } {
  const [open, setOpen] = useState<Record<RaidEra, boolean>>(() => {
    localStorage.removeItem(RETIRED_ERA_KEY)
    const out = { classic: true, kunark: true }
    for (const era of ERA_PANEL_ORDER) out[era] = parseEraOpen(localStorage.getItem(eraOpenKey(era)))
    return out
  })
  const toggle = useCallback((era: RaidEra) => {
    setOpen((prev) => {
      const next = !prev[era]
      if (next) localStorage.removeItem(eraOpenKey(era))
      else localStorage.setItem(eraOpenKey(era), '0')
      return { ...prev, [era]: next }
    })
  }, [])
  return { open, toggle }
}

/**
 * @param count  `x/n` for this era's own visible targets, in the toolbar's reading (defeated, or locked
 *               this week); null while the kill records have not answered, so the header never claims 0/0.
 */
export function EraPanel({
  era,
  count,
  open,
  onToggle,
  children
}: {
  era: RaidEra
  count: string | null
  open: boolean
  onToggle: () => void
  children: ReactNode
}): JSX.Element {
  const label = ERA_LABEL[era]
  return (
    <Box data-testid="boss-era-panel" data-era={era} data-open={open ? 'true' : 'false'} sx={{ mb: 1.5 }}>
      <Stack
        direction="row"
        spacing={0.75}
        onClick={onToggle}
        sx={{
          alignItems: 'center',
          borderBottom: 1,
          borderColor: 'divider',
          px: 0.5,
          py: 0.5,
          mb: open ? 1 : 0,
          cursor: 'pointer',
          userSelect: 'none',
          '&:hover': { bgcolor: 'action.hover' }
        }}
      >
        <IconButton
          size="small"
          data-testid="boss-era-toggle"
          aria-expanded={open}
          aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
          onClick={(e) => {
            e.stopPropagation()
            onToggle()
          }}
          sx={{ p: 0.25 }}
        >
          {open ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
        </IconButton>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {label}
          {count !== null && (
            <Typography
              component="span"
              data-testid="boss-era-tally"
              variant="body2"
              sx={{ ml: 0.75, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
            >
              ({count})
            </Typography>
          )}
        </Typography>
      </Stack>
      <Collapse in={open} unmountOnExit>
        {children}
      </Collapse>
    </Box>
  )
}
