// The nested PET row — one line item inside your damage breakdown, drillable to the pet's own
// skills. Shared by the Combat tab's meter panel and the Overview DPS card so the pet reads the
// same on both (one look, one source of truth — the same rule combatShared exists for).
//
// It is deliberately a `Bar` like every other row in that list, in the pet KIND color rather
// than a damage-category color: it is not a lane of yours, it is another source, and the color
// says so. The name is the pet's REAL name (law 4 — display raw); the caption says "pet" so the
// row can never be mistaken for one of your abilities.

import type { JSX } from 'react'
import { Typography } from '@mui/material'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { Bar, KIND_COLOR } from './combatShared'
import { rateTotal } from './BothCols'
import type { PetRow } from './petRows'
import { isPetPackId } from '@shared/combatPetGroups'
// The quiet link to the Pet Den (owner, 2026-12-04: a link from where the pets already show).
import { PetsLink } from '../../lib/petsLink'

export function PetBar({
  pet,
  pct,
  onDrill
}: {
  pet: PetRow
  pct: number
  /** Present ⇒ the row drills into the pet's own skill breakdown. */
  onDrill?: () => void
}): JSX.Element {
  return (
    <Bar
      color={KIND_COLOR.pet}
      accent={KIND_COLOR.pet}
      pct={pct}
      onClick={onDrill}
      name={
        <>
          {pet.name}
          <Typography component="span" variant="caption" sx={{ ml: 0.75, color: 'text.secondary', fontWeight: 400 }}>
            {/* One owner's pets taken together carry no word: the name already says pets. */}
            {[isPetPackId(pet.id) ? null : 'pet', pet.hits > 0 ? `${String(pet.hits)} hits` : null].filter(Boolean).join(' · ')}
          </Typography>
          {onDrill && (
            <ChevronRightIcon sx={{ fontSize: 13, ml: 0.25, mb: '-2px', color: 'text.disabled' }} />
          )}
          <PetsLink testid="pet-bar-pets-link" />
        </>
      }
      // `rate · total`, the SAME right end every other row of a drill now carries (JOS-35): the
      // pet's dps used to ride in the stat run, which left it as the one line in the list whose
      // rate was somewhere else.
      // In Both, the three columns under the panel's header line (BothCols.tsx).
      right={rateTotal(pet)}
    />
  )
}
