// bosses/useRaidIntel.ts — the board's per-boss facts (raidIntel.ts) behind one load: the mob catalog
// (mobCatalog.ts, the window's one copy) and the quest catalog, both dynamic imports so the Raid Targets
// chunk parses neither until the tab is open. Null until both are in; every reader shares one answer
// per target for the window's life (the data is committed, nothing the log does moves it).

import { useEffect, useState } from 'react'
import type { MobEntry, QuestData, RaidTarget } from '@shared/types'
import type { ClassAbbr } from '@shared/classCombo'
import { questClassSet } from '@shared/quests/questBrowse'
import { loadMobCatalog } from '../mobs/mobCatalog'
import { bossIntel, questsByItem, type BossIntel, type QuestsByItem } from './raidIntel'

export interface RaidIntel {
  of: (target: RaidTarget) => BossIntel
  byItem: QuestsByItem
  /** a quest's `classes` as class codes; null = open to all, unreadable, or unknown quest */
  classesOf: (quest: string) => ReadonlySet<ClassAbbr> | null
}

let LOADED: RaidIntel | null = null
let LOADING: Promise<RaidIntel> | null = null

function build(catalog: readonly MobEntry[], quests: QuestData['quests']): RaidIntel {
  const byItem = questsByItem(quests)
  const cache = new Map<string, BossIntel>()
  const classes = new Map<string, Set<ClassAbbr> | null>(quests.map((q) => [q.name, questClassSet(q.classes)]))
  return {
    byItem,
    classesOf: (quest) => classes.get(quest) ?? null,
    of: (target) => {
      const hit = cache.get(target.name)
      if (hit) return hit
      const intel = bossIntel(target, catalog)
      cache.set(target.name, intel)
      return intel
    }
  }
}

function load(): Promise<RaidIntel> {
  LOADING ??= Promise.all([loadMobCatalog(), import('../../data/eqlegends/quests.json')]).then(([catalog, q]) => {
    LOADED = build(catalog, (q.default as unknown as QuestData).quests)
    return LOADED
  })
  return LOADING
}

/** The board's facts, or null until the two catalogs have loaded. */
export function useRaidIntel(): RaidIntel | null {
  const [intel, setIntel] = useState<RaidIntel | null>(LOADED)
  useEffect(() => {
    if (intel) return
    let alive = true
    load()
      .then((v) => {
        if (alive) setIntel(v)
      })
      .catch(() => {
        // a failed load is asked again on the next mount; the board draws without the facts meanwhile
        LOADING = null
      })
    return () => {
      alive = false
    }
  }, [intel])
  return intel
}
