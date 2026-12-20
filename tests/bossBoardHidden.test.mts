// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15) on the Raid Targets board: the "Show mini bosses" switch,
// off, and the Era menu's unticked releases each say how many targets they keep off ("N hidden: mini bosses",
// "N hidden: unticked releases"), counted alone, and switching the rule off lists them.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { BossData, KillMap } from '../src/shared/types.ts'
import { allStatuses, type TargetStatus } from '../src/renderer/src/features/bosses/bossStatus.ts'
import { targetEra } from '../src/renderer/src/features/bosses/raidEras.ts'
import { isMini } from '../src/renderer/src/features/bosses/raidBoard.ts'
import { boardHidden, everDefeated, filterRoster, type RosterFilter } from '../src/renderer/src/features/bosses/rosterFilter.ts'

const data = JSON.parse(readFileSync(new URL('../src/renderer/src/data/eqlegends/bosses.json', import.meta.url), 'utf8')) as BossData
const statuses = allStatuses(data.targets, {} as KillMap)
const base: RosterFilter = { query: '', defeatedOnly: false, defeated: everDefeated, showMinis: false }
const onPanels = (eras: readonly string[]) => ({ shown: (s: TargetStatus) => eras.includes(targetEra(s.target)), inPlay: (s: TargetStatus) => ['classic', 'kunark'].includes(targetEra(s.target)) })
const BOTH = onPanels(['classic', 'kunark'])
const CLASSIC = onPanels(['classic'])
const count = (rows: TargetStatus[], keep: (s: TargetStatus) => boolean): number => rows.filter(keep).length

test('mini bosses: the count is every mini on the drawn panels, and the switch on lists them all', () => {
  const minis = count(statuses, (s) => isMini(s.target) && BOTH.shown(s))
  assert.ok(minis > 0, 'the data has minis')
  assert.equal(boardHidden(statuses, base, BOTH).minis, minis)
  const on = { ...base, showMinis: true }
  assert.equal(boardHidden(statuses, on, BOTH).minis, 0, 'switched on: nothing hidden')
  assert.equal(count(filterRoster(statuses, on), (s) => isMini(s.target) && BOTH.shown(s)), minis, 'switched on: every one listed')
  // Only the panels drawn: a Kunark mini under an unticked Kunark is the Era menu's, not the switch's.
  assert.equal(boardHidden(statuses, base, CLASSIC).minis, count(statuses, (s) => isMini(s.target) && targetEra(s.target) === 'classic'))
  // A search that names a mini finds it: nothing hidden then.
  const mini = statuses.find((s) => isMini(s.target))!
  assert.equal(boardHidden(statuses, { ...base, query: mini.target.name }, BOTH).minis, 0)
})

test('era panels: the count is the targets of the unticked releases the other filters list', () => {
  const kunark = filterRoster(statuses, base).filter((s) => targetEra(s.target) === 'kunark').length
  assert.ok(kunark > 0, 'Kunark has raid bosses')
  assert.equal(boardHidden(statuses, base, CLASSIC).eras, kunark, 'Kunark unticked: its bosses (minis already off) counted')
  assert.equal(boardHidden(statuses, base, BOTH).eras, 0, 'every release ticked: nothing hidden')
  assert.equal(boardHidden(statuses, { ...base, query: 'zzz no such boss' }, CLASSIC).eras, 0, 'a search miss is not counted')
  // An era out of play (Preferences) is not this menu's to count.
  assert.equal(boardHidden(statuses, base, { shown: CLASSIC.shown, inPlay: (s) => targetEra(s.target) === 'classic' }).eras, 0)
})
