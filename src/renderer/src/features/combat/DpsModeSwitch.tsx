// DpsModeSwitch — Fight | Active | Both on the Combat tab's lens line, beside Outgoing | Incoming |
// Healing and You | Group | Everyone (owner, 2026-12-13: "WHERE do i change it, i don't see, i
// expected buttons like on our other overlays like the quest overlay"; requirements/
// meter-dps-clock.md). Until then the mode was set only in Preferences > Combat.
//
// THE LINE'S OWN SEGMENTED LOOK (segmented.ts), the direction filter's `text` weight: the lens line
// never wraps from md up (CombatHeader.tsx), and at the 900px minimum window this weight is the one
// that leaves the line room for a third switch.
//
// ONE SETTING EVERYWHERE: the press writes `eq.combat.dpsMode` through `useDpsMode`, the key every
// damage meter reads (this tab's rows and caption, the Overview card, the floating damage overlays
// and their own switch, Preferences), and every other window follows through the DOM's `storage`
// event (useCombatPrefs.ts).

import { Divider, ToggleButton, ToggleButtonGroup } from '@mui/material'
import { DPS_MODES, DPS_MODE_HINT, DPS_MODE_LABEL, type DpsMode } from '@shared/meterDpsMode'
import { segmented } from './segmented'
import { useDpsMode } from './useCombatPrefs'

export function DpsModeSwitch(): React.JSX.Element {
  const [mode, setMode] = useDpsMode()
  return (
    <>
      <Divider orientation="vertical" flexItem sx={{ my: 0.25 }} />
      <ToggleButtonGroup
        size="small"
        exclusive
        value={mode}
        data-testid="meter-dps-switch"
        title={`How DPS is timed: ${DPS_MODE_HINT[mode]}`}
        // `exclusive` hands back null when the lit button is pressed again; the mode has no "off".
        onChange={(_e: unknown, v: DpsMode | null) => v && setMode(v)}
        sx={segmented('text')}
      >
        {DPS_MODES.map((m) => (
          <ToggleButton key={m} value={m} data-testid={`meter-dps-switch-${m}`}>
            {DPS_MODE_LABEL[m]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </>
  )
}
