// loot/LootZoneSelect.tsx — THE LOOT TOOLBAR'S ZONE BOX (PR #28, alathon, 2026-12-10): only what
// dropped in one zone, at any tier. Type to find one, as in the Overview widget's Zone box
// (overview/LootSearchForm.tsx); the choices are walked out of the history only while it is open.

import { useState, type JSX } from 'react'
import { Autocomplete, TextField } from '@mui/material'
import type { LootEvent } from '@shared/types'
import { lootPlacesOf } from '@shared/lootSavedSearch'

export interface LootZoneSelectProps {
  /** the zone picked, '' for every zone */
  zone: string
  setZone: (zone: string) => void
  history: readonly LootEvent[]
}

/** What the closed box needs: the zone it shows. A zone this character never looted in stays listed, so it can be read and cleared. */
function choices(open: boolean, zone: string, history: readonly LootEvent[]): readonly string[] {
  const places = open ? lootPlacesOf(history) : []
  return zone === '' || places.includes(zone) ? places : [zone, ...places]
}

export function LootZoneSelect({ zone, setZone, history }: LootZoneSelectProps): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Autocomplete
      size="small"
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      options={choices(open, zone, history)}
      value={zone === '' ? null : zone}
      onChange={(_e, v) => setZone(v ?? '')}
      // A native title, no popper: this toolbar mounts none (LootChrome's JOS-127 rule).
      title="Only what dropped in this zone, at every tier. The time range above still applies."
      sx={{ width: 280 }}
      data-testid="loot-zone"
      renderInput={(params) => <TextField {...params} label="Zone" placeholder="All zones" />}
    />
  )
}
