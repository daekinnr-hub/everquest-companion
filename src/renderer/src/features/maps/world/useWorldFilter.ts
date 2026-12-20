// maps/world/useWorldFilter.ts — the World map's filters (shared/worldMap/filters.ts): the plan's steps kept
// (none while Plan quests is off), their counts per zone, and the zones set aside. The search is deferred so
// typing stays smooth; the zone level bands are read only while a level range is set.

import { useDeferredValue, useMemo } from 'react'
import { metVersion } from '@shared/metInLog'
import { filterWorld, worldBandsByStem, worldFilterOn, worldKindsPresent, worldZoneTypes, type WorldFilter, type WorldFiltered, type ZoneType } from '@shared/worldMap/filters'
import type { LevelHere, WishHere } from '@shared/worldMap/layers'
import type { PortsHere } from '@shared/worldMap/ports'
import { worldStepCounts, type WorldStep, type WorldStepKind } from '@shared/worldMap/steps'
import { zoneHiddenHere } from '@shared/eraView'
import { useMapsEra } from '../useMapData'
import { zoneBands } from '../zoneBands'
import type { WorldData } from './useWorldData'

const NO_STEPS: readonly WorldStep[] = []

export interface WorldFilterView extends WorldFiltered {
  /** open and ready steps per zone, kept by the filters (what a bubble counts) */
  counts: Map<string, { n: number; ready: number }>
  /** the same over every open step (the layout: bubbles keep their size and spot while filtering) */
  all: Map<string, { n: number; ready: number }>
  /** the step kinds the plan has */
  kinds: WorldStepKind[]
  /** one of the map's own filters is on, so Clear filters has something to clear (the Era chip is not one) */
  own: boolean
  /** the zone types the drawn zones have */
  zoneTypes: ZoneType[]
}

export interface FilterLayers {
  wish?: ReadonlyMap<string, readonly WishHere[]>
  level?: ReadonlyMap<string, LevelHere>
  ports?: ReadonlyMap<string, PortsHere>
}

export function useWorldFilter(d: WorldData, filter: WorldFilter, layers: FilterLayers, planOn: boolean): WorldFilterView {
  const q = useDeferredValue(filter.q)
  const eraOnly = useMapsEra()
  const leftOut = useMemo(() => (eraOnly.off.size === 0 ? undefined : (zone: string) => zoneHiddenHere(zone, eraOnly)), [eraOnly])
  const met = metVersion()
  const ranged = filter.lo !== null || filter.hi !== null
  const bands = useMemo(
    () => (ranged ? worldBandsByStem(zoneBands(eraOnly)) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `met` keys zoneBands' cache of era verdicts
    [ranged, eraOnly, met]
  )
  const steps = planOn ? d.steps : NO_STEPS
  const f = useMemo(() => ({ ...filter, q }), [filter, q])
  const { wish, level, ports } = layers
  const out = useMemo(
    () => filterWorld(steps, f, { plan: d.plan, questName: d.questName, zones: d.net.zones, ...(bands === undefined ? {} : { bands }), ...(wish === undefined ? {} : { wish }), ...(level === undefined ? {} : { levels: level }), ...(ports === undefined ? {} : { ports }), ...(leftOut === undefined ? {} : { leftOut }) }),
    [steps, d.plan, d.questName, d.net, f, bands, wish, level, ports, leftOut]
  )
  const counts = useMemo(() => worldStepCounts(out.steps), [out.steps])
  const all = useMemo(() => worldStepCounts(steps), [steps])
  const kinds = useMemo(() => worldKindsPresent(steps), [steps])
  const zoneTypes = useMemo(() => worldZoneTypes(d.net.zones), [d.net])
  const own = worldFilterOn(f, d.plan, planOn)
  const on = out.on && (leftOut !== undefined || own)
  return { ...out, on, own, counts, all, kinds, zoneTypes }
}
