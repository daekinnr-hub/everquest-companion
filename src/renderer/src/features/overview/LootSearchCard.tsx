// LootSearchCard — an Overview widget following one saved loot search: an item, a zone, a mob, or
// any mix (plan Phase 2: "Loot filtered to one zone"). The `loot` module's whole history;
// `lootSearchView` (shared/lootSavedSearch.ts) counts the matches and picks the newest.

import type { JSX } from 'react'
import { useMemo } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import type { LootSnap } from '@shared/types'
import { lootSearchLabel, lootSearchView, type LootSavedSearch, type LootSearchRow } from '@shared/lootSavedSearch'
import { useModule } from '../../lib/useModule'
import { formatTime } from '../../lib/formatDate'
import { ItemIcon } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { DashCard, QuietNote } from '../combat/combatShared'
import { OpenTabButton } from './OpenTabButton'
import { WidgetSettingsButton } from './WidgetSettingsButton'

const NO_LOOT: LootSnap = []

function Row({ row, onOpenLoot }: { row: LootSearchRow; onOpenLoot: (item?: string) => void }): JSX.Element {
  const where = [row.source, row.zone].filter((s): s is string => !!s).join(' · ')
  const open = (): void => {
    onOpenLoot(row.item)
  }
  return (
    <KnownItemTooltip name={row.item}>
      <Stack
        direction="row"
        spacing={0.75}
        role="button"
        tabIndex={0}
        data-testid="overview-loot-row"
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') open()
        }}
        sx={{ alignItems: 'baseline', minWidth: 0, py: 0.3, cursor: 'pointer', borderRadius: 0.5, '&:hover': { bgcolor: 'action.hover' } }}
      >
        <ItemIcon name={row.item} sx={{ alignSelf: 'center' }} />
        <Box sx={{ minWidth: 0, overflow: 'hidden' }}>
          <Typography variant="body2" noWrap sx={{ textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>
            {row.count > 1 && `${String(row.count)}× `}
            {row.item}
          </Typography>
          {where !== '' && (
            <Typography variant="caption" component="div" noWrap sx={{ color: 'text.secondary', lineHeight: 1.2 }}>
              {where}
            </Typography>
          )}
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <Typography variant="caption" sx={{ color: 'text.disabled', flexShrink: 0 }}>
          {formatTime(row.ts)}
        </Typography>
      </Stack>
    </KnownItemTooltip>
  )
}

export interface LootSearchCardProps {
  id: string
  settings: LootSavedSearch
  onOpenLoot: (item?: string) => void
  onEditSettings: () => void
}

export function LootSearchCard({ id, settings, onOpenLoot, onEditSettings }: LootSearchCardProps): JSX.Element {
  const history = useModule<LootSnap>('loot') ?? NO_LOOT
  const view = useMemo(() => lootSearchView(history, settings), [history, settings])
  return (
    <DashCard
      title={lootSearchLabel(settings)}
      testId={`overview-widget-${id}`}
      right={
        <Stack direction="row" sx={{ alignItems: 'center', flexShrink: 0 }}>
          <WidgetSettingsButton testId={`overview-settings-${id}`} onOpen={onEditSettings} />
          <OpenTabButton label="Open Loot" testId={`overview-open-loot-${id}`} onOpen={() => onOpenLoot()} />
        </Stack>
      }
    >
      {view.rows.length === 0 ? (
        <QuietNote>Nothing looted matches this search yet.</QuietNote>
      ) : (
        <>
          <Typography variant="h6" component="div" data-testid={`overview-loot-count-${id}`} sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.3 }}>
            {view.looted.toLocaleString()}
            <Typography component="span" variant="caption" sx={{ color: 'text.secondary', ml: 0.75 }}>
              looted in your log
            </Typography>
          </Typography>
          {view.rows.map((row) => (
            <Row key={row.id} row={row} onOpenLoot={onOpenLoot} />
          ))}
        </>
      )}
    </DashCard>
  )
}
