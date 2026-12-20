// bosses/useRaidListKills.ts — the board's statuses with the game's own raid list folded in, Overall only
// (raidListKills.ts has the rule). The dump is the window's held answer (useAchievementBook), re-asked when the
// player types `/outputfile achievements` again.

import { useMemo } from 'react'
import { useAchievementBook } from '../achievements/useAchievementBook'
import type { TargetStatus } from './bossStatus'
import { raidListKilled, withListKills } from './raidListKills'

export function useRaidListKills(statuses: TargetStatus[], overall: boolean): TargetStatus[] {
  const { book } = useAchievementBook()
  const killed = useMemo(() => raidListKilled(book), [book])
  return useMemo(() => (overall ? withListKills(statuses, killed) : statuses), [overall, statuses, killed])
}
