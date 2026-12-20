// maps/zoneAdviceUi - the goal words the "Where to level" bar shows, one place so the bar's picker and
// any hover cannot disagree about what a goal is for.

import type { ZoneGoal } from '@shared/zoneAdvice'

export interface GoalSpec {
  label: string
  /** the one sentence the picker's hover states about what this ranking is for */
  hint: string
}

export const GOALS: Readonly<Record<ZoneGoal, GoalSpec>> = {
  exp: {
    label: 'Experience',
    hint: "Zones that fit your level best, solo, times the zone's experience modifier (ZEM). The wiki's marks lead where it has them."
  },
  motes: {
    label: 'Mote grade',
    hint: 'Harder zones first: the grade floor rises with difficulty, and Superior-and-better come from harder content rather than luckier kills. Which zones offer which instance tier (D0 to D4) is stated in no data this app holds.'
  },
  wish: {
    label: 'Wish list',
    hint: 'Zones by how many different items on your wish list can drop there.'
  }
}

export const GOAL_ORDER: readonly ZoneGoal[] = ['exp', 'motes', 'wish']
