// factions/useRaiseEffort.ts — the effort of each raise in a list (factionRepeatEffort.ts), from the quest steps, the
// player's loot and the kills module. One pass over the loot for the items the list names, per loot or kills snapshot.

import { useMemo } from 'react'
import type { KillsSnap } from '@shared/kills'
import { mobKey } from '@shared/mobKey'
import { useModule } from '../../lib/useModule'
import { useLootHistory } from '../loot/useLootHistory'
import { useQuestData } from '../quests/questData'
import type { FactionQuestRef } from './factionQuests'
import { itemRateKey, itemRates, turnInEffort, wantedItems, type BuyOf } from './factionRepeatEffort'
import type { EffortOf } from './factionRepeatRank'

export function useRaiseEffort(refs: readonly FactionQuestRef[], selfKey: string | undefined, buyOf?: BuyOf): EffortOf | undefined {
  const { details } = useQuestData()
  const loot = useLootHistory()
  const kills = useModule<KillsSnap>('kills')
  const stepsOf = useMemo(() => (page: string) => details[page]?.steps, [details])
  const wanted = useMemo(() => wantedItems(refs, stepsOf), [refs, stepsOf])
  const rates = useMemo(() => {
    const byKey = new Map<string, number>()
    for (const [k, info] of Object.entries(kills?.mobs ?? {})) {
      byKey.set(mobKey(k), info.count)
      if (info.display) byKey.set(mobKey(info.display), info.count)
    }
    return itemRates(wanted, loot, (mob) => byKey.get(mobKey(mob)))
  }, [wanted, loot, kills])
  return useMemo(() => {
    if (selfKey === undefined || selfKey === '') return undefined
    const cache = new Map<FactionQuestRef, ReturnType<EffortOf>>()
    return (ref) => {
      if (cache.has(ref)) return cache.get(ref)
      const e = turnInEffort(ref, selfKey, stepsOf(ref.page), { rateOf: (item) => rates.get(itemRateKey(item)), ...(buyOf === undefined ? {} : { buyOf }) })
      cache.set(ref, e)
      return e
    }
  }, [selfKey, stepsOf, rates, buyOf])
}
