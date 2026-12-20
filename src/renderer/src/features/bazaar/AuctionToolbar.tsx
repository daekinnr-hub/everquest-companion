// AuctionToolbar — ONE QUIET ROW (owner, 2026-12-16, of the first mockup: "that's a LOT of noise ... anyway to clean
// this up"): search, which side to read, how many days, a Filters button that says how many are on, and a menu for
// what is done now and then. Everything else is in the panel behind Filters, closed as the tab opens
// (AuctionFilterPanel.tsx). Each filter that is on shows under the row as a chip that takes it off.

import { type JSX, useState } from 'react'
import { Badge, Button, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Stack, Typography } from '@mui/material'
import FileDownloadIcon from '@mui/icons-material/FileDownload'
import FilterListIcon from '@mui/icons-material/FilterList'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import PushPinIcon from '@mui/icons-material/PushPin'
import { dirUnder } from '@shared/auctionLedger'
import { SINCE_DAYS, TRADE_SOURCE_LABEL, type BazaarSavedSearch, type TradeSource } from '@shared/bazaarSavedSearch'
import { FilterChip, FilterChips } from '../../components/FilterChip'
import { ViewToggle } from '../../components/ViewToggle'
import { ClearFilters } from '../../lib/ClearFilters'
import { SearchField } from '../../lib/SearchField'
import { usePinToOverview } from '../overview/PinToOverview'
import { activeFilters, withoutFilter, type AuctionControlState } from './auctionFilters'
import { AuctionFilterPanel, type QuestOptions } from './AuctionFilterPanel'

const SOURCE_TITLE: Partial<Record<TradeSource, string>> = {
  ah: 'Only your own sales, purchases and take-downs',
  chat: 'Only what players asked and offered in trade chat'
}

interface Props {
  state: AuctionControlState
  set: (patch: Partial<AuctionControlState>) => void
  onClear: () => void
  quests: QuestOptions
  onExport: () => void
  /** The tab's search as an Overview widget stores it. */
  search: () => BazaarSavedSearch
}

function MoreMenu({ onExport, search }: Pick<Props, 'onExport' | 'search'>): JSX.Element {
  const [at, setAt] = useState<HTMLElement | null>(null)
  const { pin, disabled, title, said } = usePinToOverview({ type: 'bazaar', settings: search, hint: 'Add this search, with its filters, as a widget on Overview.' })
  const close = (): void => setAt(null)
  return (
    <>
      <IconButton size="small" aria-label="More actions" title="More actions" aria-haspopup="menu" onClick={(e) => setAt(e.currentTarget)} data-testid="bazaar-more">
        <MoreHorizIcon />
      </IconButton>
      <Menu anchorEl={at} open={at !== null} onClose={close}>
        <MenuItem
          onClick={() => {
            close()
            onExport()
          }}
          data-testid="bazaar-export"
        >
          <ListItemIcon>
            <FileDownloadIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Export CSV</ListItemText>
        </MenuItem>
        <MenuItem
          disabled={disabled}
          title={title}
          onClick={() => {
            close()
            pin()
          }}
          data-testid="bazaar-pin-overview"
        >
          <ListItemIcon>
            <PushPinIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Pin to Overview</ListItemText>
        </MenuItem>
      </Menu>
      {said}
    </>
  )
}

/** The filters that are on, each a chip that takes itself off. Nothing at all while none is. */
function ActiveChips({ state, set, onClear }: Pick<Props, 'state' | 'set' | 'onClear'>): JSX.Element | null {
  const on = activeFilters(state)
  if (on.length === 0) return null
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }} data-testid="bazaar-active-filters">
      <FilterChips label="Filters that are on">
        {on.map((f) => (
          <FilterChip key={f.field} label={`${f.label} ×`} on onChange={() => set(withoutFilter(f.field))} title="Take this filter off" testId={`bazaar-active-${f.field}`} />
        ))}
      </FilterChips>
      <ClearFilters view="bazaar" label="Clear all" onClear={onClear} />
    </Stack>
  )
}

export default function AuctionToolbar({ state, set, onClear, quests, onExport, search }: Props): JSX.Element {
  const [open, setOpen] = useState(false)
  const count = activeFilters(state).length
  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap data-testid="bazaar-toolbar">
        <SearchField query={state.text} onChange={(text) => set({ text })} placeholder="Search items" testid="bazaar-search" clearTestid="bazaar-search-clear" ariaLabel="Search items" clearLabel="Clear the search" sx={{ flex: '1 1 170px', maxWidth: 340 }} />
        <ViewToggle
          label="What to read"
          value={state.src}
          options={(Object.keys(TRADE_SOURCE_LABEL) as TradeSource[]).map((value) => ({ value, label: TRADE_SOURCE_LABEL[value], title: SOURCE_TITLE[value], testId: `bazaar-source-${value}` }))}
          onChange={(src) => set({ src, dir: dirUnder(state.dir, src) })}
        />
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Days
          </Typography>
          <ViewToggle
            label="Days"
            value={SINCE_DAYS.some((d) => d.days === state.sinceDays) ? String(state.sinceDays) : null}
            options={SINCE_DAYS.map((d) => ({ value: String(d.days), label: d.short, title: d.label, testId: `bazaar-days-${String(d.days)}` }))}
            onChange={(v) => set({ sinceDays: Number(v) })}
          />
        </Stack>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
          <Badge badgeContent={count} color="secondary" data-testid="bazaar-filter-count">
            <Button size="small" variant="outlined" startIcon={<FilterListIcon />} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="bazaar-filters">
              Filters
            </Button>
          </Badge>
          <MoreMenu onExport={onExport} search={search} />
        </Stack>
      </Stack>
      {open && <AuctionFilterPanel state={state} set={set} quests={quests} />}
      <ActiveChips state={state} set={set} onClear={onClear} />
    </Stack>
  )
}
