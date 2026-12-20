// pets/useWhileShown.ts: the Pet Den's data as it last stood while a section was in view. A hidden
// section keeps what it had, so a Damage / Tank click pays for the section on screen and not for the
// ones nobody sees; it takes the newest data the moment it is shown again.

import { useState } from 'react'
import type { PetsData } from './usePets'

export function useWhileShown(d: PetsData, on: boolean): PetsData {
  const [shown, setShown] = useState(d)
  if (on && shown !== d) setShown(d)
  return on ? d : shown
}
