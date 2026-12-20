// shared/weeklyRaids.ts — THE WEEKLY RAID TASKS DONE, off the log's own lines (progression `raid*` and `voidTs`). Pure
// (tests/weeklyRaids.test.mts). The token card and the Currencies table count the week from it.
//
// WHAT THE GAME PRINTS (owner's whole log, 2026-08-17 to 2026-12-16; MEASURED.md "No line says a Kunark void mote was
// given"). An old raid's task: `Your task 'Potential of the Void - <boss> - Weekly' has been updated.` and, the same
// second, `You have been given: Void-Touched Potential` (48 of 48). A Kunark raid's, `Fragment of the Void - <raid> -
// Weekly`: the update alone. So a Kunark task done proves a task, not which mote it gave, and the app counts TASKS.
//
// DONE is the update that finishes the task: the first one, but for a raid whose task updates once per boss
// (`STEPS`). Once done, further updates count for nothing until the game assigns it again. A `given` line within the
// same second or two as a task done is that task's, so the old raids are one each, and Kunark's stay one each should
// the game print the line again.

import { TOKEN_JOIN_MS } from './levelingGuideToken'
import type { ProgressionSnap } from './progressionTypes'

/** Updates a task takes when it is more than one: Veeshan's Peak's counts each of its three dragons (Dec 15, 2026:
 *  Nexona, Hoshkar, Phara Dar). Any other raid is taken as one. */
const STEPS: Readonly<Record<string, number>> = { 'Fragment of the Void - Veeshans Guardians - Weekly': 3 }

/** Each weekly raid task done, epoch ms, time order. */
export function weeklyRaidsDone(p: Pick<ProgressionSnap, 'voidTs' | 'raidTs' | 'raidTask' | 'raidStep'> | null | undefined): number[] {
  const given = p?.voidTs ?? []
  const updates = new Map<string, number>()
  const done: number[] = []
  ;(p?.raidTs ?? []).forEach((ts, i) => {
    const task = p?.raidTask?.[i] ?? ''
    if (p?.raidStep?.[i] === 'assigned') {
      updates.set(task, 0)
      return
    }
    const n = (updates.get(task) ?? 0) + 1
    updates.set(task, n)
    if (n === (STEPS[task] ?? 1)) done.push(ts)
  })
  const silent = done.filter((t) => !given.some((g) => Math.abs(g - t) <= TOKEN_JOIN_MS))
  return [...given, ...silent].sort((a, b) => a - b)
}
