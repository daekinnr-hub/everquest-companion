// leveling/guide/GuideZoneBar.tsx — hide zones by any name, the hidden ones as chips, the wishlist
// filter, merged versions (owner, 2026-11-28) and raid zones left out (2026-11-29). The matching is
// shared/levelingGuideZones.ts's.

import { useMemo, useState, type JSX } from 'react'
import { Autocomplete, Box, Button, Chip, Stack, TextField, Typography } from '@mui/material'
import type { GuidePrefs } from '@shared/levelingGuide'
import { resolveZoneText, zoneSuggestions } from '@shared/levelingGuideZones'
import { EraFilterChip } from '../../../components/EraFilterChip'
import { FilterChip, FilterChips } from '../../../components/FilterChip'

interface Props {
  /** every printed and base name in the source's rows, hidden ones included */
  names: readonly string[]
  prefs: GuidePrefs
  set: (patch: Partial<GuidePrefs>) => void
}

function HideBox({ names, prefs, set }: Props): JSX.Element {
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const options = useMemo(() => zoneSuggestions(names).map((s) => s.text), [names])
  const hide = (): void => {
    const m = resolveZoneText(text, names)
    if (m === null) {
      setNote(text.trim() === '' ? '' : `No zone called "${text.trim()}" in these numbers.`)
      return
    }
    if (!prefs.hidden.includes(m.zone)) set({ hidden: [...prefs.hidden, m.zone] })
    setNote(m.via === null ? `Hid ${m.zone}.` : `"${m.via}" is ${m.zone}. Hidden.`)
    setText('')
  }
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <Autocomplete
        freeSolo
        size="small"
        options={options}
        inputValue={text}
        onInputChange={(_e, v) => {
          setText(v)
        }}
        sx={{ width: 260 }}
        renderInput={(params) => (
          <TextField
            {...params}
            label="Hide a zone"
            placeholder="any name"
            onKeyDown={(e) => {
              if (e.key === 'Enter') hide()
            }}
            slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, 'data-testid': 'guide-hide-input' } }}
          />
        )}
      />
      <Button size="small" variant="outlined" onClick={hide} data-testid="guide-hide-button">
        Hide
      </Button>
      <Typography variant="caption" role="status" sx={{ color: 'text.secondary' }} data-testid="guide-hide-note">
        {note}
      </Typography>
    </Stack>
  )
}

export default function GuideZoneBar(props: Props): JSX.Element {
  const { prefs, set } = props
  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1.5} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <HideBox {...props} />
        <FilterChips>
          <EraFilterChip tab="leveling" later={false} />
          <FilterChip
            label="Only zones with my wishlist drops"
            on={prefs.wishOnly}
            onChange={(wishOnly) => {
              set({ wishOnly })
            }}
            testId="guide-wish-only"
          />
          <FilterChip
            label="Merge zone versions"
            on={prefs.merge}
            onChange={(merge) => {
              set({ merge })
            }}
            testId="guide-merge"
          />
          <FilterChip
            label="Exclude raid instances: Vox, Nagafen, Cazic Thule, Innoruuk, Yael, Phinigel"
            on={prefs.excludeRaid}
            onChange={(excludeRaid) => {
              set({ excludeRaid })
            }}
            title="Leave out the raid instances of Lady Vox, Lord Nagafen, Cazic Thule, Innoruuk, Master Yael and Phinigel Autropos (the - Group and - Solo versions of Permafrost, Nagafen's Lair, the Planes of Fear and Hate, Old Paineel and Kedge Keep). Those zones' other versions, the Plane of Sky and Dungeon Crawls stay."
            testId="guide-exclude-raid"
          />
        </FilterChips>
      </Stack>
      {prefs.hidden.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }} data-testid="guide-hidden">
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            Hidden:
          </Typography>
          {prefs.hidden.map((z) => (
            <Chip
              key={z}
              size="small"
              variant="outlined"
              label={z}
              title={`Show ${z} again`}
              onDelete={() => {
                set({ hidden: prefs.hidden.filter((h) => h !== z) })
              }}
            />
          ))}
        </Box>
      )}
    </Stack>
  )
}
