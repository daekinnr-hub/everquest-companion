// character/WantedPicker.tsx — THE WANTED FOCUS EFFECTS PICKER, the Character tab's Exaltation
// cleanup and the Pets tab's alike (2026-12-17).
//
//   ADD - a searchable list of focus families, by name or by what they do ("spell damage", "mana").
//         A family no donor of which this character can use is greyed at the bottom with its mark,
//         "not for WAR/MNK/SHM", and can still be picked (owner: "why is it not more obvious that i
//         can't use this on this screen?").
//   ORDER - the picks as numbered chips, first = wanted most. Drag a chip to reorder, or focus one
//         and use the arrow keys (owner: "drag"); x removes it. `lib/useChipReorder.ts`.

import { useState, type JSX } from 'react'
import { Autocomplete, Box, Chip, Stack, TextField, Typography } from '@mui/material'
import { useChipReorder } from '../../lib/useChipReorder'
import type { FocusFamilyOption } from './socketPlanSteps'

export interface WantedPickerProps {
  families: readonly FocusFamilyOption[]
  value: readonly string[]
  onChange: (next: string[]) => void
  disabled: boolean
}

const labelOf = (f: FocusFamilyOption): string => (f.does === '' ? f.name : `${f.name}: ${f.does}`)

/** One option in the list: what it does, and its mark when this character cannot use it. */
function Option({ f }: { f: FocusFamilyOption }): JSX.Element {
  return (
    <Box sx={{ minWidth: 0, color: f.cant === undefined ? 'text.primary' : 'text.disabled' }} data-testid="exalt-wanted-option" data-cant={f.cant !== undefined}>
      <Typography variant="body2" component="span">
        {labelOf(f)}
      </Typography>
      {f.cant !== undefined && (
        <Typography variant="caption" component="span" sx={{ ml: 1, fontStyle: 'italic' }}>
          {f.cant}
        </Typography>
      )}
    </Box>
  )
}

/** The picks, numbered in the order they count, reordered by drag or arrow keys. */
function PickedChips({ families, value, onChange, disabled }: WantedPickerProps): JSX.Element | null {
  const byKey = new Map(families.map((f) => [f.key, f]))
  const { chipProps } = useChipReorder(value, onChange)
  if (value.length === 0) return null
  return (
    <Box>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }} data-testid="exalt-wanted-chips">
        {value.map((k, i) => {
          const f = byKey.get(k)
          const cant = f?.cant !== undefined
          return (
            <Chip
              key={k}
              size="small"
              label={`${String(i + 1)}. ${f?.name ?? k}`}
              variant={cant ? 'outlined' : 'filled'}
              onDelete={disabled ? undefined : () => onChange(value.filter((x) => x !== k))}
              data-testid="exalt-wanted-chip"
              data-cant={cant}
              {...(disabled ? {} : chipProps(i))}
              sx={{
                cursor: disabled ? 'default' : 'grab',
                color: cant ? 'text.disabled' : undefined,
                '&[data-dragging="true"]': { opacity: 0.4 },
                '&[data-drop-over="true"]': { outline: 2, outlineStyle: 'dashed', outlineColor: 'primary.main' }
              }}
            />
          )
        })}
      </Stack>
      {value.length > 1 && !disabled && (
        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
          Drag a pick, or focus it and use the arrow keys, to change its place.
        </Typography>
      )}
    </Box>
  )
}

/** The wanted focus families: add one at a time from a searchable list, order them as chips. */
export function WantedPicker({ families, value, onChange, disabled }: WantedPickerProps): JSX.Element {
  const [input, setInput] = useState('')
  const byKey = new Map(families.map((f) => [f.key, f]))
  const picked = new Set(value)
  const options = families.filter((f) => !picked.has(f.key)).map((f) => f.key)
  return (
    <Stack spacing={0.5}>
      <Autocomplete
        size="small"
        disabled={disabled}
        options={options}
        value={null}
        inputValue={input}
        onInputChange={(_e, v, reason) => setInput(reason === 'reset' ? '' : v)}
        onChange={(_e, k) => {
          if (k !== null) onChange([...value, k])
          setInput('')
        }}
        getOptionLabel={(k) => {
          const f = byKey.get(k)
          return f === undefined ? k : labelOf(f)
        }}
        renderOption={(props, k) => {
          const { key, ...rest } = props
          const f = byKey.get(k)
          return (
            <li key={key} {...rest}>
              {f === undefined ? k : <Option f={f} />}
            </li>
          )
        }}
        data-testid="exalt-wanted-picker"
        renderInput={(params) => (
          <TextField
            {...params}
            label="Wanted focus effects"
            placeholder={value.length === 0 ? 'None picked: the layout seats as many effects as it can' : 'Add another'}
          />
        )}
      />
      <PickedChips families={families} value={value} onChange={onChange} disabled={disabled} />
    </Stack>
  )
}
