// bosses/bossReadings.ts — one boss as every surface of the board reads it: the catalog facts (raidIntel.ts),
// the drops it shows (bossDrops.ts), the marks they make for YOU - the quests that need it, the ones offered to
// one of your classes (the gold i), the drops on your wish list (the gold star) - and its voidling. One
// reading, so a row, a tile, the panel and the summary say the same thing. A boss's reading is the SAME
// OBJECT until something it says changes, so a memoized row (BossSections.tsx) redraws only for its own news.
// useBossFacts.ts feeds it. No hooks here, so tests/raidBoardRows.test.mts runs it over the real data.

import type { RaidTarget, RaidVoidling } from '@shared/types'
import type { ZoneShort } from '@shared/maps'
import type { ClassAbbr } from '@shared/classCombo'
import type { VoidlingSpot } from '@shared/voidlings'
import { kept, type Kept } from '../../lib/kept'
import { landedDrops, shownDrops, type ShownDrops } from './bossDrops'
import { raidVoidlingFor } from './raidEras'
import { bossFacts, type BossFacts, type BossIntel } from './raidIntel'
import type { RaidIntel } from './useRaidIntel'
import type { EraView } from '@shared/eraView'

export interface BossView {
  raid: RaidIntel
  intel: BossIntel
  drops: ShownDrops
  facts: BossFacts
}

/** A raid target's voidling (raidEras.raidVoidlingFor, with the same-zone fallback) and its map stem. */
export interface BossVoidling {
  v: RaidVoidling | undefined
  short: ZoneShort | undefined
}

/** One boss as the board reads it; `view` is null until the catalogs have loaded. */
export interface BossReading extends BossVoidling {
  view: BossView | null
}

export type BossReadings = ReadonlyMap<string, BossReading>

/** What the readings are made of. `met`: the era verdicts' version, which the shown drops read. */
export interface ReadingInputs {
  raid: RaidIntel | null
  mine: readonly ClassAbbr[]
  isWished: (item: string) => boolean
  spots: readonly VoidlingSpot[]
  met: number
  /** the tab's Era menu (`lib/useEraFilter.ts`); absent is the current era */
  era?: EraView
}

/** One boss's last answers (lib/kept.ts), each reused while what it says is unchanged. */
interface Slots {
  split: Kept<ShownDrops>
  drops: Kept<ShownDrops>
  facts: Kept<BossFacts>
  view: Kept<BossView>
  voidling: Kept<BossVoidling>
  reading: Kept<BossReading>
}
export type ReadingSlots = Map<string, Slots>

const newSlots = (): Slots => ({ split: { last: null }, drops: { last: null }, facts: { last: null }, view: { last: null }, voidling: { last: null }, reading: { last: null } })
const lines = (list: readonly string[]): string => list.join('\n')

function viewOf(slots: Slots, target: RaidTarget, { raid, mine, isWished, met, era }: ReadingInputs & { raid: RaidIntel }): BossView {
  const intel = raid.of(target)
  const got = landedDrops(intel.page)
  const split = kept(slots.split, [got, intel.drops, met, era], () => shownDrops(got, intel.drops, era))
  const drops = kept(slots.drops, [lines(split.shown), lines(split.out)], () => split)
  const now = bossFacts(intel, drops.shown, { byItem: raid.byItem, classesOf: raid.classesOf, mine, isWished })
  const facts = kept(slots.facts, [lines(now.quests), lines(now.classQuests), lines(now.wished)], () => now)
  return kept(slots.view, [raid, intel, drops, facts], () => ({ raid, intel, drops, facts }))
}

function voidlingOf(target: RaidTarget, spots: readonly VoidlingSpot[], roster: readonly RaidTarget[]): BossVoidling {
  const v = raidVoidlingFor(target, spots, roster)
  return { v, short: v === undefined ? undefined : spots.find((s) => s.zone === v.zone)?.short }
}

/** Every target's reading (`roster` whole, for the voidlings' same-zone rule), each the same object as last time while it says the same. */
export function readBosses(roster: readonly RaidTarget[], inputs: ReadingInputs, kepts: ReadingSlots): BossReadings {
  const { raid, spots } = inputs
  return new Map(
    roster.map((target) => {
      const slots = kepts.get(target.name) ?? newSlots()
      kepts.set(target.name, slots)
      const view = raid === null ? null : viewOf(slots, target, { ...inputs, raid })
      const voidling = kept(slots.voidling, [spots], () => voidlingOf(target, spots, roster))
      return [target.name, kept(slots.reading, [view, voidling], () => ({ view, ...voidling }))]
    })
  )
}

const UNREAD: BossReading = { view: null, v: undefined, short: undefined }

export const readingOf = (readings: BossReadings, name: string): BossReading => readings.get(name) ?? UNREAD
