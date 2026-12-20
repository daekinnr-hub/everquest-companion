// AuctionFilterPanel — everything behind the Auction House tab's Filters button: what a line did, who can use the
// item and what sort it is, which items to show (all, the wish list, the watchlist), a price floor, the Tradeskill
// picker and the Quest search, and the two rules that are on as the tab opens (Hide No Drop, Ignore outliers).

import { type JSX, type ReactNode, useState } from 'react'
import { Autocomplete, Button, MenuItem, Paper, Stack, TextField } from '@mui/material'
import { ledgerDirsOf } from '@shared/auctionLedger'
import type { TradeDir } from '@shared/bazaar'
import { ITEM_KINDS, ITEM_KIND_LABEL, type ItemKind } from '@shared/bazaarFacts'
import { BAZAAR_SHOW_LABEL, MIN_PRICES, type BazaarShow } from '@shared/bazaarSavedSearch'
import { CLASS_ABBRS } from '@shared/classCombo'
import { classDisplayName } from '@shared/spellLevels'
import { TRADESKILLS, tradeskillOf } from '@shared/tradeskills'
import { FilterChip, FilterChips } from '../../components/FilterChip'
import { useTradeskillLink } from '../../lib/tradeskillLink'
import type { AuctionControlState } from './auctionFilters'

interface Props {
  state: AuctionControlState
  set: (patch: Partial<AuctionControlState>) => void
}

/** The Quest box's choices, asked for when it opens. */
export type QuestOptions = () => readonly string[]

const NO_QUESTS: readonly string[] = []

/** The classes by name, A to Z. */
const CLASSES = CLASS_ABBRS.map((code) => [code, classDisplayName(code)] as const).sort((a, b) => a[1].localeCompare(b[1]))

/** Once a tradeskill is picked: its workbench in the Tradeskills section. */
function WorkbenchButton({ picked }: { picked: string }): JSX.Element | null {
  const open = useTradeskillLink()
  const tradeskill = tradeskillOf(picked === '' ? undefined : picked)
  if (open === null || tradeskill === undefined) return null
  return (
    <Button
      size="small"
      variant="outlined"
      onClick={() => {
        open({ tradeskill })
      }}
      data-testid="bazaar-open-workbench"
    >
      {tradeskill} recipes
    </Button>
  )
}

function Pick({ label, value, onChange, testId, width = 140, children }: { label: string; value: string | number; onChange: (v: string) => void; testId: string; width?: number; children: ReactNode }): JSX.Element {
  return (
    <TextField select size="small" label={label} value={value} onChange={(ev) => onChange(ev.target.value)} sx={{ minWidth: width, flex: `0 1 ${String(width)}px` }} slotProps={{ htmlInput: { 'data-testid': testId }, inputLabel: { shrink: true }, select: { displayEmpty: true } }}>
      {children}
    </TextField>
  )
}

function QuestBox({ state, set, quests }: Props & { quests: QuestOptions }): JSX.Element {
  // THE CHOICES ARE ASKED FOR WHEN THE BOX OPENS (the 2026-11-06 renderer pass): they are every
  // quest the wiki names for ~2k items, re-derived whenever a marks batch landed, and the list was
  // built on every render of the tab for a dropdown that is closed almost all of the time.
  const [open, setOpen] = useState(false)
  return (
    <Autocomplete
      freeSolo
      size="small"
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      options={open ? quests() : NO_QUESTS}
      inputValue={state.quest}
      onInputChange={(_e, v) => set({ quest: v })}
      sx={{ minWidth: 220, flex: '0 1 240px' }}
      renderInput={(params) => <TextField {...params} label="Quest" placeholder="Part of a quest name" slotProps={{ ...params.slotProps, inputLabel: { shrink: true }, htmlInput: { ...params.slotProps.htmlInput, 'data-testid': 'bazaar-quest' } }} />}
    />
  )
}

/** What the line did and what the item is. */
function ItemPicks({ state, set }: Props): JSX.Element {
  return (
    <>
      <Pick label="Direction" value={state.dir} onChange={(v) => set({ dir: v as TradeDir | 'all' })} testId="bazaar-dir">
        <MenuItem value="all">All</MenuItem>
        {ledgerDirsOf(state.src).map((d) => (
          <MenuItem key={d.dir} value={d.dir}>
            {d.label}
          </MenuItem>
        ))}
      </Pick>
      <Pick label="Class" value={state.cls} onChange={(cls) => set({ cls })} testId="bazaar-class">
        <MenuItem value="">Any class</MenuItem>
        {CLASSES.map(([code, name]) => (
          <MenuItem key={code} value={code}>
            {name}
          </MenuItem>
        ))}
      </Pick>
      <Pick label="Item type" value={state.kind} onChange={(v) => set({ kind: v as ItemKind | '' })} testId="bazaar-kind" width={160}>
        <MenuItem value="">Any type</MenuItem>
        {ITEM_KINDS.map((k) => (
          <MenuItem key={k} value={k}>
            {ITEM_KIND_LABEL[k]}
          </MenuItem>
        ))}
      </Pick>
    </>
  )
}

/** Which items, how dear, and what they are for. */
function ListPicks({ state, set }: Props): JSX.Element {
  return (
    <>
      <Pick label="Show" value={state.show} onChange={(v) => set({ show: v as BazaarShow })} testId="bazaar-show" width={160}>
        {(Object.keys(BAZAAR_SHOW_LABEL) as BazaarShow[]).map((k) => (
          <MenuItem key={k} value={k}>
            {BAZAAR_SHOW_LABEL[k]}
          </MenuItem>
        ))}
      </Pick>
      <Pick label="Price" value={state.minPrice} onChange={(v) => set({ minPrice: Number(v) })} testId="bazaar-min-price">
        {MIN_PRICES.map((m) => (
          <MenuItem key={m.pp} value={m.pp}>
            {m.label}
          </MenuItem>
        ))}
      </Pick>
      <Pick label="Tradeskill" value={state.tradeskill} onChange={(tradeskill) => set({ tradeskill })} testId="bazaar-tradeskill" width={150}>
        <MenuItem value="">Any</MenuItem>
        {TRADESKILLS.map((t) => (
          <MenuItem key={t} value={t}>
            {t}
          </MenuItem>
        ))}
      </Pick>
    </>
  )
}

export function AuctionFilterPanel({ state, set, quests }: Props & { quests: QuestOptions }): JSX.Element {
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }} data-testid="bazaar-filter-panel">
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }} useFlexGap>
          <ItemPicks state={state} set={set} />
          <ListPicks state={state} set={set} />
          <QuestBox state={state} set={set} quests={quests} />
        </Stack>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <FilterChips>
            <FilterChip label="Hide No Drop" on={state.hideNoTrade} onChange={(on) => set({ hideNoTrade: on })} title="Leave out items the wiki marks No Drop or No Trade; never one you traded" testId="bazaar-hide-notrade" />
            <FilterChip
              label="Ignore outliers"
              on={state.ignoreOutliers}
              onChange={(on) => set({ ignoreOutliers: on })}
              title="Leave out a chat price more than four times above or below the item's usual one; your own prices always count"
              testId="bazaar-ignore-outliers"
            />
          </FilterChips>
          <WorkbenchButton picked={state.tradeskill} />
        </Stack>
      </Stack>
    </Paper>
  )
}
