// pets/usePetClasses.ts: the Pet Den's classes, detected or set by hand for this session, and the
// prompt when detection moves after a pick (owner, 2026-12-18). The rules are in petClassPick.ts.

import { useCallback } from 'react'
import type { ClassAbbr } from '@shared/classCombo'
import { useFollowingClasses } from '../gear/gearData'
import { sanitizeGearClassPins } from '../gear/areaMemory'
import { useRemembered } from '../gear/useAreaMemory'
import { movedTo, pickMeansFollow, seenOf, withSeen, withoutSeen, type ClassMap } from './petClassPick'

export interface PetClasses {
  /** the classes the Pet Den reads for */
  mine: ClassAbbr[]
  /** the loadout the app detects (log or /who) */
  detected: ClassAbbr[]
  /** true while the classes are set by hand */
  byHand: boolean
  /** set the classes by hand; an empty list goes back to detection */
  set: (next: ClassAbbr[]) => void
  /** follow detection again ("Use detected classes", the prompt's "Use detected") */
  follow: () => void
  /** keep the hand-set classes past this detection change (the prompt's "Keep mine") */
  keep: () => void
  /** the newly detected classes to ask about, or null */
  moved: ClassAbbr[] | null
}

export function usePetClasses(): PetClasses {
  const pick = useFollowingClasses('eq.pets.classes')
  const [seen, setSeen] = useRemembered<ClassMap | null>('eq.pets.classesSeen', sanitizeGearClassPins)
  const { detected, keptAs, follow: unpin, set: pin } = pick
  const byHand = !pick.following
  const follow = useCallback(() => {
    unpin()
    setSeen(withoutSeen(seen, keptAs))
  }, [unpin, setSeen, seen, keptAs])
  const set = useCallback(
    (next: ClassAbbr[]) => {
      if (pickMeansFollow(next)) {
        follow()
        return
      }
      pin(next)
      // A first pick remembers what detection said then; editing a pick keeps the earlier record, so
      // an unanswered change is still asked about.
      if (!byHand) setSeen(withSeen(seen, keptAs, detected))
    },
    [follow, pin, byHand, setSeen, seen, keptAs, detected]
  )
  const keep = useCallback(() => setSeen(withSeen(seen, keptAs, detected)), [setSeen, seen, keptAs, detected])
  const moved = movedTo(byHand, seenOf(seen, keptAs), detected)
  return { mine: pick.classes, detected, byHand, set, follow, keep, moved }
}
