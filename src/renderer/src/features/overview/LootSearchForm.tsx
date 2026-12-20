// LootSearchForm — a "Loot search" widget's settings: its name, part of an item name (or several,
// as chips, the Loot tab's own search box), part of a mob name, a zone (picked from the zones your
// loot history names, or typed), and how many drops it lists.

import type { JSX } from 'react'
import { useState } from 'react'
import { Autocomplete, MenuItem, Stack, TextField } from '@mui/material'
import type { LootSnap } from '@shared/types'
import { LOOT_SEARCH_ROW_CHOICES, lootSearchLabel, lootTermSearch, lootZonesOf, withTermSearch, type LootSavedSearch } from '@shared/lootSavedSearch'
import { ChipTermSearch } from '../../components/ChipTermSearch'
import { useModule } from '../../lib/useModule'

interface Props {
  value: LootSavedSearch
  onChange: (next: LootSavedSearch) => void
}

const NO_ZONES: readonly string[] = []

/** The zone box: the history's zones, asked for when it opens (one walk of the loot history). */
function ZoneBox({ value, onChange }: Props): JSX.Element {
  const history = useModule<LootSnap>('loot')
  const [open, setOpen] = useState(false)
  return (
    <Autocomplete
      freeSolo
      size="small"
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      options={open && history ? lootZonesOf(history) : NO_ZONES}
      inputValue={value.zone}
      // The names listed here are exact, so another zone typed or picked drops the pin's every-tier match.
      onInputChange={(_e, v) => { if (v !== value.zone) onChange({ ...value, zone: v, everyTier: undefined }) }}
      renderInput={(params) => <TextField {...params} label="Zone" placeholder="Any zone" />}
    />
  )
}

export function LootSearchForm({ value, onChange }: Props): JSX.Element {
  const set = (patch: Partial<LootSavedSearch>): void => {
    onChange({ ...value, ...patch })
  }
  return (
    <Stack spacing={1.5} sx={{ pt: 0.5 }} data-testid="overview-loot-form">
      <Stack direction="row" spacing={1.5}>
        <TextField
          size="small"
          label="Name"
          placeholder={lootSearchLabel({ ...value, title: '' })}
          value={value.title}
          onChange={(e) => set({ title: e.target.value })}
          slotProps={{ htmlInput: { maxLength: 40 } }}
          sx={{ flex: 2 }}
        />
        <TextField select size="small" label="Drops" value={value.rows} onChange={(e) => set({ rows: Number(e.target.value) })} sx={{ flex: 1 }}>
          {LOOT_SEARCH_ROW_CHOICES.some((n) => n === value.rows) ? null : <MenuItem value={value.rows}>{value.rows}</MenuItem>}
          {LOOT_SEARCH_ROW_CHOICES.map((n) => (
            <MenuItem key={n} value={n}>
              {n}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      <ChipTermSearch
        label="Item"
        placeholder="Part of an item name, or blank for any"
        value={lootTermSearch(value)}
        onChange={(t) => onChange(withTermSearch(value, t))}
        maxLength={80}
        fullWidth
        testId="overview-loot-item"
      />
      <TextField
        size="small"
        label="Mob"
        placeholder="Part of a mob name, or blank for any"
        value={value.mob}
        onChange={(e) => set({ mob: e.target.value })}
        slotProps={{ htmlInput: { maxLength: 80 } }}
      />
      <ZoneBox value={value} onChange={onChange} />
    </Stack>
  )
}
