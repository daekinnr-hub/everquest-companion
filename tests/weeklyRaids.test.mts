// The weekly raid tasks done (shared/weeklyRaids.ts): the owner's own lines, Dec 1 to Dec 15, 2026, as the engine's
// `raid*` and `voidTs` columns hold them (engine/crates/fold/tests/progression_guide.rs folds the same lines).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { weeklyRaidsDone } from '../src/shared/weeklyRaids'
import { lockoutWindow } from '../src/renderer/src/features/bosses/lockout'

const LOG = `
[Tue Dec 01 20:30:25 2026] You have been assigned the task 'Potential of the Void - Master Yael - Weekly'.
[Tue Dec 01 20:34:34 2026] Your task 'Potential of the Void - Master Yael - Weekly' has been updated.
[Tue Dec 01 20:34:34 2026] You have been given: Void-Touched Potential
[Tue Dec 01 20:41:07 2026] You have been assigned the task 'Potential of the Void - Lord Nagafen - Weekly'.
[Tue Dec 01 20:47:58 2026] Your task 'Potential of the Void - Lord Nagafen - Weekly' has been updated.
[Tue Dec 01 20:47:58 2026] You have been given: Void-Touched Potential
[Tue Dec 01 20:52:24 2026] You have been assigned the task 'Potential of the Void - Innoruuk - Weekly'.
[Tue Dec 01 21:10:14 2026] Your task 'Potential of the Void - Innoruuk - Weekly' has been updated.
[Tue Dec 01 21:10:14 2026] You have been given: Void-Touched Potential
[Wed Dec 09 19:04:03 2026] You have been assigned the task 'Fragment of the Void - Drusella Sathir - Weekly'.
[Wed Dec 09 19:31:53 2026] Your task 'Fragment of the Void - Drusella Sathir - Weekly' has been updated.
[Wed Dec 09 20:51:55 2026] You have been assigned the task 'Fragment of the Void - Guardians of the Peak - Weekly'.
[Wed Dec 09 21:01:20 2026] Your task 'Fragment of the Void - Guardians of the Peak - Weekly' has been updated.
[Thu Dec 10 20:59:04 2026] You have been assigned the task 'Fragment of the Void - Trakanon - Weekly'.
[Thu Dec 10 21:16:58 2026] Your task 'Fragment of the Void - Trakanon - Weekly' has been updated.
[Tue Dec 15 18:25:01 2026] You have been assigned the task 'Fragment of the Void - Veeshans Guardians - Weekly'.
[Tue Dec 15 18:44:35 2026] Your task 'Fragment of the Void - Veeshans Guardians - Weekly' has been updated.
[Tue Dec 15 18:49:12 2026] Your task 'Fragment of the Void - Veeshans Guardians - Weekly' has been updated.
[Tue Dec 15 18:54:46 2026] Your task 'Fragment of the Void - Veeshans Guardians - Weekly' has been updated.
[Tue Dec 15 19:40:02 2026] You have been assigned the task 'Fragment of the Void - Guardians of the Peak - Weekly'.
[Tue Dec 15 19:43:46 2026] Your task 'Fragment of the Void - Guardians of the Peak - Weekly' has been updated.
[Tue Dec 15 22:20:28 2026] You have been assigned the task 'Fragment of the Void - Trakanon - Weekly'.
[Tue Dec 15 22:35:09 2026] Your task 'Fragment of the Void - Trakanon - Weekly' has been updated.`

/** The owner's clock was Alaska time. */
const at = (stamp: string): number => Date.parse(`${stamp} GMT-0900`)

/** The engine's columns over log lines. */
function columns(log: string): { voidTs: number[]; raidTs: number[]; raidTask: string[]; raidStep: string[] } {
  const out = { voidTs: [] as number[], raidTs: [] as number[], raidTask: [] as string[], raidStep: [] as string[] }
  for (const line of log.trim().split('\n')) {
    const [, stamp, text] = /^\[(.+?)\] (.*)$/.exec(line) ?? []
    if (text === 'You have been given: Void-Touched Potential') {
      out.voidTs.push(at(stamp))
      continue
    }
    out.raidTs.push(at(stamp))
    out.raidTask.push(text.split("'")[1])
    out.raidStep.push(text.startsWith('You have been assigned') ? 'assigned' : 'updated')
  }
  return out
}

const inWeekOf = (log: string, when: string): number => {
  const { start, next } = lockoutWindow(at(when))
  return weeklyRaidsDone(columns(log)).filter((t) => t >= start && t < next).length
}

test('the owner: 3 of 3 before Kunark, in its first week and in the week of Dec 15, where the given line alone says 0', () => {
  assert.equal(inWeekOf(LOG, 'Dec 06 2026 12:00:00'), 3)
  assert.equal(inWeekOf(LOG, 'Dec 13 2026 12:00:00'), 3)
  assert.equal(inWeekOf(LOG, 'Dec 16 2026 23:00:00'), 3)
  assert.equal(columns(LOG).voidTs.filter((t) => t >= lockoutWindow(at('Dec 16 2026 23:00:00')).start).length, 0)
})

test("Veeshan's Peak is one task: not done after one or two dragons, done at the third", () => {
  const until = (stamp: string): number => inWeekOf(LOG.slice(0, LOG.indexOf(stamp)), 'Dec 15 2026 20:00:00')
  assert.equal(until('[Tue Dec 15 18:49:12 2026]'), 0, 'Nexona')
  assert.equal(until('[Tue Dec 15 18:54:46 2026]'), 0, 'and Hoshkar')
  assert.equal(until('[Tue Dec 15 19:40:02 2026]'), 1, 'and Phara Dar')
})

test('a Kunark task that prints the given line again still counts once', () => {
  const both = `${LOG}\n[Tue Dec 15 22:35:09 2026] You have been given: Void-Touched Potential`
  assert.equal(inWeekOf(both, 'Dec 16 2026 23:00:00'), 3)
})

test('a given line with no task lines counts (a log read before the columns); more updates of a done task do not', () => {
  assert.deepEqual(weeklyRaidsDone({ voidTs: [5] }), [5])
  assert.deepEqual(weeklyRaidsDone(null), [])
  const task = 'Fragment of the Void - Trakanon - Weekly'
  assert.deepEqual(weeklyRaidsDone({ raidTs: [1, 2, 3], raidTask: [task, task, task], raidStep: ['assigned', 'updated', 'updated'] }), [2])
})
