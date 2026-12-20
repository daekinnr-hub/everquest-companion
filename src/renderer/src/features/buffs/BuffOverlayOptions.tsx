// BuffOverlayOptions — the Buffs tab's two saved options for the Buffs overlay (fork PR #37).
//
// "Show checked buffs when missing" and "Only show my buffs" ride the tracking allow-list's own
// preference (`shared/buffAllow.ts`, one store, one broadcast), so the overlay follows a press here
// at once and a press is never announced there as a buff dropping (BuffsOverlay's change epoch).
// The overlay applies them in `shared/buffOverlayOptions.ts`. Both ship off.
//
// The same switch, caption and hover sentence as the two switches in the header above it
// (UnknownSourceSwitch, AllowModeSwitch). "Missing" needs the opt-in mode, since only a checked
// buff can be missing, so it is greyed while the mode is off and its hover says why.

import type { JSX } from 'react'
import { FormControlLabel, Stack, Switch, Typography } from '@mui/material'
import { Tooltip } from '../../lib/Tooltip'
import { useBuffAllow } from './useBuffAllow'

function OptionSwitch({
  testId,
  label,
  tip,
  checked,
  disabled = false,
  onChange
}: {
  testId: string
  label: string
  tip: string
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}): JSX.Element {
  return (
    <Tooltip title={tip}>
      {/* A span, so the hover still opens while the switch is greyed (MUI gives a disabled child no events). */}
      <span>
        <FormControlLabel
          disabled={disabled}
          control={
            <Switch
              size="small"
              checked={checked}
              data-testid={testId}
              data-on={checked ? 'true' : 'false'}
              slotProps={{ input: { 'aria-label': label } }}
              onChange={(e) => {
                onChange(e.target.checked)
              }}
            />
          }
          label={
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {label}
            </Typography>
          }
          sx={{ ml: 0 }}
        />
      </span>
    </Tooltip>
  )
}

export function BuffOverlayOptions(): JSX.Element {
  const { prefs, setShowMissing, setSelfOnly } = useBuffAllow(window.eq)
  return (
    <Stack
      direction="row"
      data-testid="buffs-overlay-options"
      sx={{ alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', columnGap: 1 }}
    >
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        Buffs overlay:
      </Typography>
      <OptionSwitch
        testId="buffs-overlay-show-missing"
        label="Show checked buffs when missing"
        tip={
          prefs.optIn
            ? 'A checked buff that is not on you stays in the Buffs overlay, in red at 0s, until you recast it.'
            : 'Turn on "Only track buffs and debuffs I check" first: only a checked buff can be missing.'
        }
        checked={prefs.showMissing === true}
        disabled={!prefs.optIn}
        onChange={setShowMissing}
      />
      <OptionSwitch
        testId="buffs-overlay-self-only"
        label="Only show my buffs"
        tip="The Buffs overlay leaves out buffs on your pet and on other players."
        checked={prefs.selfOnly === true}
        onChange={setSelfOnly}
      />
    </Stack>
  )
}
