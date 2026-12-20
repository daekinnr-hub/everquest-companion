// lib/useEraFilter.ts — ONE TAB'S ERA CHOICE, remembered per tab (owner, 2026-12-12;
// requirements/expansions-era.md). The rule is `shared/eraView.ts`, the control
// `components/EraFilterChip.tsx`. Both read this one store, so a tab's filter and its chip never differ.

import { useCallback, useMemo } from 'react'
import { eraView, parseEraOff, toggleEraOff, type EraOff, type EraView } from '../../../shared/eraView'
import { useRawPref } from '../features/combat/useCombatPrefs'
import { useMetVersion } from './useMetInLog'

/** Each tab's own choice (a storage key: never renamed). */
export type EraTab = 'gear' | 'bis' | 'plan' | 'planner' | 'wishlist' | 'pets' | 'mobs' | 'bosses' | 'maps' | 'advice' | 'leveling' | 'loot' | 'quests' | 'tradeskills' | 'slayer'

/** Where to level keeps the key its own expansion chips stored under (owner, 2026-12-09). */
const offKey = (tab: EraTab): string => (tab === 'advice' ? 'eq.maps.adviceErasOff' : `eq.era.off.${tab}`)

/** The tabs that can list Kunark alone, as their own era controls could before the chip. */
const BASE_TABS: ReadonlySet<EraTab> = new Set<EraTab>(['advice', 'maps', 'loot'])

export const eraBaseMoves = (tab: EraTab): boolean => BASE_TABS.has(tab)

/** The releases unticked on this tab, and the write for one box. */
export function useEraOff(tab: EraTab): [EraOff[], (id: EraOff, on: boolean) => void] {
  const [raw, setRaw] = useRawPref(offKey(tab))
  const off = useMemo(() => parseEraOff(raw, eraBaseMoves(tab)), [raw, tab])
  const set = useCallback((id: EraOff, on: boolean) => setRaw(toggleEraOff(off, id, on)), [off, setRaw])
  return [off, set]
}

/** What this tab's lists filter by. `later`: also what is not out yet (the tab's "Current era" switch, off). One object per choice. */
export function useEraView(tab: EraTab, later: boolean): EraView {
  // Preferences > Expansions and the release dates decide which unticked releases are in play at all.
  useMetVersion()
  const [off] = useEraOff(tab)
  return eraView(later, off)
}

/** Ticks every release (and Unknown era) on this tab: the "Show" of a list's "N hidden: unticked releases" line. */
export function useEraShowAll(tab: EraTab): () => void {
  const [, setRaw] = useRawPref(offKey(tab))
  return useCallback(() => setRaw(null), [setRaw])
}
