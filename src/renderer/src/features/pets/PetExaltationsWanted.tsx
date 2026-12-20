// pets/PetExaltationsWanted.tsx: the Pet Den's wanted focus effects (owner, 2026-12-17, "uh sure"
// to the Pets tab getting the Character tab's wanted-focus picker and priority, per character, for
// the pet's sockets). The same picker, notes and steps as the Exaltation cleanup
// (character/ExaltPlanSteps.tsx `WantedSection`); the plan is pets/petWanted.ts over the pet's open
// Focus sockets; the list is the character's own pet list (`useWantedFocus('pet')`). Classes set by
// hand on the Pet Den are read here too (owner, 2026-12-18, so the whole Pet Den agrees), your own
// board's plan beside it (`spentByYou`) included; the Character tab itself stays on the detected loadout.

import { useContext, useMemo, type JSX } from 'react'
import { Paper, Stack, Typography } from '@mui/material'
import { socketVerdict } from '@shared/pets/petExalt'
import { useGearIndex } from '../gear/gearData'
import { presetPlannerFocusSearch } from '../gear/useAreaMemory'
import { effectSays, WantedSection, type WantedProps } from '../character/ExaltPlanSteps'
import { useExaltLocks, useWantedFocus } from '../character/exaltPrefs'
import { wantedWarning } from '../character/socketWanted'
import { useDoesOf, useExaltLoadout, useFocusFamilies, useSocketAdvice } from '../character/useSocketAdvice'
import { useCharacterSheet } from '../character/useCharacterSheet'
import { useWantedWish } from '../character/useWantedWish'
import { PetsNavContext } from './petsBits'
import { petWantedSteps } from './petWanted'
import type { PetExaltData } from './PetExaltationsData'
import type { ClassAbbr } from '@shared/classCombo'
import { withClasses } from './petClassPick'

/** The focus verdict on pet gear, as each socket cell says it. */
const FOCUS_ON_PET = socketVerdict('Focus', { name: '', kind: 'focus' }, null)?.text ?? ''

/** `classes`: the Pet Den's classes set by hand, or null while it follows detection. */
export function PetExaltationsWanted({ x, classes }: { x: PetExaltData; classes: ClassAbbr[] | null }): JSX.Element {
  const gear = useGearIndex()
  const detected = useExaltLoadout()
  const loadout = useMemo(() => withClasses(detected, classes), [detected, classes])
  const families = useFocusFamilies(gear.rows, loadout)
  const wanted = useWantedFocus('pet')
  const nav = useContext(PetsNavContext)
  const wish = useWantedWish(gear.rows, loadout)
  const say = effectSays(useDoesOf(gear.rows))
  // Your own board's plan, so an exaltation it puts in your gear is not offered to the pet too; read for the
  // Pet Den's classes (the hand-set ones while set), like everything else on the tab.
  const { sheet } = useCharacterSheet()
  const yours = useSocketAdvice(sheet, useExaltLocks(), useWantedFocus('you').list, classes === null ? undefined : loadout).plan
  const spentByYou = useMemo(() => (yours?.placements ?? []).map((p) => p.exaltationName), [yours])
  const steps = useMemo(
    () => petWantedSteps({ items: x.items, exaltations: x.exaltations, rows: gear.rows, loadout, wanted: wanted.list, spentByYou }),
    [x.items, x.exaltations, gear.rows, loadout, wanted.list, spentByYou]
  )
  const props: WantedProps = {
    families,
    list: wanted.list,
    canEdit: wanted.canEdit,
    onChange: wanted.set,
    steps,
    onFind: (family) => {
      presetPlannerFocusSearch(family)
      nav.openView?.('planner')
    },
    warn: (why, family) => wantedWarning(why, family, loadout, 'pet'),
    wish
  }
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-exalt-wanted">
      <Stack spacing={0.75}>
        <Stack direction="row" sx={{ gap: 1.5, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Wanted focus effects on your pet&apos;s gear</Typography>
          <Typography variant="caption" color="text.secondary">{`A focus there ${FOCUS_ON_PET}.`}</Typography>
        </Stack>
        <WantedSection wanted={props} say={say} />
      </Stack>
    </Paper>
  )
}
