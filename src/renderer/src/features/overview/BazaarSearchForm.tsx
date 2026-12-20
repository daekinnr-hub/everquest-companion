// BazaarSearchForm — a saved Auction House search's settings, in the Overview widget's settings dialog:
// the tab's own filters (shared/bazaarSavedSearch.ts), the order, the name and how many
// items to list. Controlled: the dialog holds the draft and saves it.

import type { JSX } from 'react'
import { FormControlLabel, MenuItem, Stack, Switch, TextField } from '@mui/material'
import { dirUnder, ledgerDirsOf } from '@shared/auctionLedger'
import type { BazaarSort, TradeDir } from '@shared/bazaar'
import { ITEM_KINDS, ITEM_KIND_LABEL, type ItemKind } from '@shared/bazaarFacts'
import {
  BAZAAR_MAX_PRICE_TIER,
  BAZAAR_SEARCH_ROW_CHOICES,
  BAZAAR_SHOW_LABEL,
  MIN_PRICES,
  SINCE_DAYS,
  TRADE_SOURCE_LABEL,
  bazaarSearchLabel,
  type BazaarSavedSearch,
  type BazaarShow,
  type TradeSource
} from '@shared/bazaarSavedSearch'
import { CLASS_ABBRS } from '@shared/classCombo'
import { classDisplayName } from '@shared/spellLevels'
import { TRADESKILLS } from '@shared/tradeskills'

/** The orders a widget offers, as `key:a|d`. */
const SORTS: { value: string; label: string }[] = [
  { value: 'lastDay:d', label: 'Newest seen first' },
  { value: 'asking:a', label: 'Cheapest asking first' },
  { value: 'asking:d', label: 'Dearest asking first' },
  { value: 'move:d', label: 'Biggest price rise first' },
  { value: 'volume:d', label: 'Most traded first' },
  { value: 'offers:d', label: 'Most offers first' },
  { value: 'item:a', label: 'By name' }
]

const sortValue = (s: BazaarSort): string => `${s.key}:${s.desc ? 'd' : 'a'}`

function sortOf(value: string): BazaarSort {
  const [key, dir] = value.split(':')
  return { key: key as BazaarSort['key'], desc: dir === 'd' }
}

interface Props {
  value: BazaarSavedSearch
  onChange: (next: BazaarSavedSearch) => void
}

/** Which items: the search, the side read, direction, Show, price floor, what it is for and who can use it. */
function WhichItems({ value, onChange }: Props): JSX.Element {
  const set = (patch: Partial<BazaarSavedSearch>): void => {
    onChange({ ...value, ...patch })
  }
  const onSource = (src: TradeSource): void => set({ src, dir: dirUnder(value.dir, src) })
  return (
    <>
      <TextField
        size="small"
        label="Item or search"
        placeholder="Part of an item name"
        value={value.text}
        onChange={(e) => set({ text: e.target.value })}
        slotProps={{ htmlInput: { 'data-testid': 'overview-bazaar-text', maxLength: 80 } }}
      />
      <Stack direction="row" spacing={1.5}>
        <TextField select size="small" label="Read" value={value.src} onChange={(e) => onSource(e.target.value as TradeSource)} sx={{ flex: 1 }}>
          {(Object.keys(TRADE_SOURCE_LABEL) as TradeSource[]).map((s) => (
            <MenuItem key={s} value={s}>
              {TRADE_SOURCE_LABEL[s]}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Direction" value={value.dir} onChange={(e) => set({ dir: e.target.value as TradeDir | 'all' })} sx={{ flex: 1 }}>
          <MenuItem value="all">All</MenuItem>
          {ledgerDirsOf(value.src).map((d) => (
            <MenuItem key={d.dir} value={d.dir}>
              {d.label}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      <Stack direction="row" spacing={1.5}>
        <TextField select size="small" label="Show" value={value.show} onChange={(e) => set({ show: e.target.value as BazaarShow })} sx={{ flex: 1 }}>
          {(Object.keys(BAZAAR_SHOW_LABEL) as BazaarShow[]).map((k) => (
            <MenuItem key={k} value={k}>
              {BAZAAR_SHOW_LABEL[k]}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Price" value={value.minPrice} onChange={(e) => set({ minPrice: Number(e.target.value) })} sx={{ flex: 1 }}>
          {MIN_PRICES.map((m) => (
            <MenuItem key={m.pp} value={m.pp}>
              {m.label}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      <Stack direction="row" spacing={1.5}>
        <TextField select size="small" label="Tradeskill" value={value.tradeskill} onChange={(e) => set({ tradeskill: e.target.value })} sx={{ flex: 1 }}>
          <MenuItem value="">Any</MenuItem>
          {TRADESKILLS.map((t) => (
            <MenuItem key={t} value={t}>
              {t}
            </MenuItem>
          ))}
        </TextField>
        <TextField size="small" label="Quest" placeholder="Part of a quest name" value={value.quest} onChange={(e) => set({ quest: e.target.value })} sx={{ flex: 1 }} />
      </Stack>
      <Stack direction="row" spacing={1.5}>
        <TextField select size="small" label="Class" value={value.cls} onChange={(e) => set({ cls: e.target.value })} sx={{ flex: 1 }}>
          <MenuItem value="">Any class</MenuItem>
          {CLASS_ABBRS.map((c) => (
            <MenuItem key={c} value={c}>
              {classDisplayName(c)}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Item type" value={value.kind} onChange={(e) => set({ kind: e.target.value as ItemKind | '' })} sx={{ flex: 1 }}>
          <MenuItem value="">Any type</MenuItem>
          {ITEM_KINDS.map((k) => (
            <MenuItem key={k} value={k}>
              {ITEM_KIND_LABEL[k]}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
    </>
  )
}

/** How prices are read: days, All tiers as one with its tier, Ignore outliers, Hide No Drop. */
function HowPriced({ value, onChange }: Props): JSX.Element {
  const set = (patch: Partial<BazaarSavedSearch>): void => {
    onChange({ ...value, ...patch })
  }
  return (
    <>
      <Stack direction="row" spacing={1.5}>
        <TextField select size="small" label="Days" value={value.sinceDays} onChange={(e) => set({ sinceDays: Number(e.target.value) })} sx={{ flex: 1 }}>
          {SINCE_DAYS.some((d) => d.days === value.sinceDays) ? null : <MenuItem value={value.sinceDays}>Last {value.sinceDays} days</MenuItem>}
          {SINCE_DAYS.map((d) => (
            <MenuItem key={d.days} value={d.days}>
              {d.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          size="small"
          label="Price at"
          disabled={!value.combineTiers}
          value={value.priceTier}
          onChange={(e) => set({ priceTier: Number(e.target.value) })}
          sx={{ flex: 1 }}
        >
          {Array.from({ length: BAZAAR_MAX_PRICE_TIER + 1 }, (_v, t) => (
            <MenuItem key={t} value={t}>
              +{t}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      <Stack direction="row" sx={{ flexWrap: 'wrap' }}>
        <FormControlLabel control={<Switch size="small" checked={value.combineTiers} onChange={(_e, on) => set({ combineTiers: on })} />} label="All tiers as one" />
        <FormControlLabel control={<Switch size="small" checked={value.ignoreOutliers} onChange={(_e, on) => set({ ignoreOutliers: on })} />} label="Ignore outliers" />
        <FormControlLabel control={<Switch size="small" checked={value.hideNoTrade} onChange={(_e, on) => set({ hideNoTrade: on })} />} label="Hide No Drop" />
      </Stack>
    </>
  )
}

/** The widget itself: its name, order and length. */
function HowListed({ value, onChange }: Props): JSX.Element {
  const set = (patch: Partial<BazaarSavedSearch>): void => {
    onChange({ ...value, ...patch })
  }
  const current = sortValue(value.sort)
  const sorts = SORTS.some((s) => s.value === current) ? SORTS : [{ value: current, label: 'As pinned from the tab' }, ...SORTS]
  return (
    <>
      <TextField
        size="small"
        label="Name"
        placeholder={bazaarSearchLabel({ ...value, title: '' })}
        value={value.title}
        onChange={(e) => set({ title: e.target.value })}
        slotProps={{ htmlInput: { 'data-testid': 'overview-bazaar-title', maxLength: 40 } }}
      />
      <Stack direction="row" spacing={1.5}>
        <TextField select size="small" label="Order" value={current} onChange={(e) => set({ sort: sortOf(e.target.value) })} sx={{ flex: 2 }}>
          {sorts.map((s) => (
            <MenuItem key={s.value} value={s.value}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Items" value={value.rows} onChange={(e) => set({ rows: Number(e.target.value) })} sx={{ flex: 1 }}>
          {BAZAAR_SEARCH_ROW_CHOICES.some((n) => n === value.rows) ? null : <MenuItem value={value.rows}>{value.rows}</MenuItem>}
          {BAZAAR_SEARCH_ROW_CHOICES.map((n) => (
            <MenuItem key={n} value={n}>
              {n}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
    </>
  )
}

export function BazaarSearchForm({ value, onChange }: Props): JSX.Element {
  return (
    <Stack spacing={1.5} sx={{ pt: 0.5 }} data-testid="overview-bazaar-form">
      <HowListed value={value} onChange={onChange} />
      <WhichItems value={value} onChange={onChange} />
      <HowPriced value={value} onChange={onChange} />
    </Stack>
  )
}
