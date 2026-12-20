// factions/useLogRaiseIndex.ts — every faction's raising kills in the player's OWN log, for the Ways list
// (shared/factionLogWays.ts; owner, 2026-12-17: a kill whose faction line raised a faction, or said it "could not
// possibly get any better", is a way to raise it). The pairs are Wiki Gaps' (the engine's `killFactions` in the
// `gaps` module, the archive merged in), the newest kill's date the kills module's: nothing reads the log again.
//
// Taken at most once every few seconds (`useHeldModule`): the gaps module moves on every hail, con, loot and kill,
// and only a new kill-faction pair changes a way. The index is rebuilt only when the pairs' count or their kills
// moved, so a push that changed nothing here hands every row the same map.

import type { GapsSnap } from '@shared/gaps'
import { killIndex, killsFor, type KillsSnap } from '@shared/kills'
import { logRaiseIndex, type LogKill } from '@shared/factionLogWays'
import { memoLast } from '@shared/gapMemo'
import { useHeldModule } from '../../lib/useModule'

/** How often the Factions tab takes a moved gaps or kills module. */
const LOG_WAYS_HOLD_MS = 10_000

const lastIndex = memoLast<Map<string, LogKill[]>>()

/** What changes a way: how many pairs, and how many kills they count. */
function pairsSignature(pairs: GapsSnap['killFactions']): string {
  let kills = 0
  for (const p of pairs ?? []) kills += p.n
  return `${String(pairs?.length ?? 0)}:${String(kills)}`
}

export function useLogRaiseIndex(): ReadonlyMap<string, LogKill[]> {
  // 'gaps' is GAPS_MODULE_ID, written out so the Factions chunk does not take shared/gaps.ts's values.
  const pairs = useHeldModule<GapsSnap>('gaps', LOG_WAYS_HOLD_MS)?.killFactions
  const kills = useHeldModule<KillsSnap>('kills', LOG_WAYS_HOLD_MS)
  return lastIndex([pairsSignature(pairs), kills === null], () => {
    const index = killIndex(kills?.mobs ?? {})
    return logRaiseIndex(pairs ?? [], (mob) => killsFor(index, mob)?.lastTs)
  })
}
