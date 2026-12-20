// PetSplitToggle — the Combat tab meter's "Split pets" toggle (owner, 2026-12-14: "automatically
// roll all pets owned by a player up into 1, with an option/button/toggle to split pets to separate
// lines"; requirements/meter-pet-split.md). The damage overlay's tools row carries the same toggle
// (overlay/meterDpsTools.tsx); Preferences > Combat holds the three layouts behind it.
//
// IN THE METER PANEL'S HEADER, beside the copy button, not on the tab's lens line: that line never
// wraps from md up and was already measured full at the 900px minimum window (BRANCH_NOTES, "TRAP,
// Combat lens line width"). So it takes the roster button's shape (an icon button with a hover
// line), the one small control this tab already wears, lit in the view switch's gold while pets are
// split.
//
// ONE SETTING EVERYWHERE: a press writes the pet layout key through `usePetSplit`, so the overlays,
// the Overview card and Preferences follow it in every window (useCombatPrefs.ts).

import { IconButton } from '@mui/material'
import PetsIcon from '@mui/icons-material/Pets'
import { Tooltip } from '../../lib/Tooltip'
import { usePetSplit } from './useCombatPrefs'

const ON = { bgcolor: 'rgba(217,178,95,0.20)', color: 'primary.main' } as const

export function PetSplitToggle(): React.JSX.Element {
  const [split, toggle] = usePetSplit()
  return (
    <Tooltip title={split ? 'Split pets: each pet has a line of its own. Click to put every pet inside its owner’s bar.' : 'Split pets: every pet is inside its owner’s bar. Click to give each pet a line of its own.'}>
      <IconButton
        size="small"
        data-testid="meter-pet-split"
        aria-label="Split pets"
        aria-pressed={split}
        onClick={toggle}
        sx={{ p: 0.25, alignSelf: 'center', color: 'text.secondary', ...(split ? ON : null), '&:hover': split ? ON : undefined }}
      >
        <PetsIcon sx={{ fontSize: 14 }} />
      </IconButton>
    </Tooltip>
  )
}
