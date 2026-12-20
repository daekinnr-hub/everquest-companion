// gear/useBisData.ts — THE BEST IN SLOT TAB'S STATE AND MODEL, and the Gear tab's BEST column's door to
// the same board (plans/2026-11-24-bis-sheet.md; owner, 2026-11-24: the feature *"will also
// correct/tie in to our existing BEST stat"*).

import { useCallback, useMemo, useState } from 'react'
import type { ClassAbbr } from '@shared/classCombo'
import type { GearRow } from '@shared/planner/gear'
import type { TierSetup } from '@shared/planner/tierChips'
import { buildTierModel, withMana, type TierModel } from '@shared/planner/tierWeights'
import {
  catalogDrops,
  highestLevelReached,
  judgedLevel,
  obtainableAdmit,
  obtainableAt,
  obtainableReach,
  type LevelLookups,
  type ObtainableDrops,
  type ObtainNote,
  type ObtainableReach
} from '@shared/planner/bisObtainable'
import { levelCapNow } from '@shared/eraScope'
import { eraVersion } from '@shared/metInLog'
import { ownershipKey } from '@shared/planner/ownership'
import { zoneLevelKey } from '@shared/planner/zoneLevels'
import { reincarnations } from '@shared/reincarnationClimbs'
import type { CharacterSnap, LevelingSnap } from '@shared/types'
import { sourceItemKey, sourcesFor } from '../../lib/itemSources'
import { kept, type Kept } from '../../lib/kept'
import { useModule } from '../../lib/useModule'
import { aaRankOf } from '@shared/aaRanks'
import type { LoggedSkills } from '@shared/planner/meleeModel'
import { SKILLS_MODULE, loggedSkillsOf, type SkillsSnap } from '@shared/skills'
import { useAaRanks } from '../aa/useAaRanks'
import { poskyItemDrops, questSourcesOf, zoneProfiles } from '../plan/planData'
import { activeSetup, clampLevel, readBisPrefs, writeBisPrefs, type BisPrefs } from './bisPrefs'
import { useEraHidden } from './gearData'
import { useManaSide } from './manaSide'
import { useClassPools } from './useClassPools'

/** The tab's choices, stored at `eq.gear.tiers` on every change. */
export function useBisPrefs(): [BisPrefs, (next: BisPrefs) => void] {
  const [prefs, setState] = useState<BisPrefs>(readBisPrefs)
  const set = useCallback((next: BisPrefs) => {
    setState(next)
    writeBisPrefs(next)
  }, [])
  return [prefs, set]
}

/**
 * The model for the classes and level: units and budgets measured over the IN-ERA rows whatever the
 * tab's era toggle says, so the meaning of "S" does not move when the player shows old items. HP and
 * Mana a point read the install's basedata.txt once main has answered (`useClassPools`).
 */
export function useTierModel(rows: readonly GearRow[], classes: readonly ClassAbbr[], level: number, melee: { ambidexterity?: boolean; skills?: LoggedSkills } = {}): TierModel {
  const { eraHidden } = useEraHidden()
  const pools = useClassPools()
  const key = classes.join(' ')
  const { ambidexterity = false, skills } = melee
  // Kept across remounts (lib/kept.ts; owner, 2026-12-15: "best in slot page loads REALLY slow"): every input is held
  // stable for the window, so re-opening Best in slot, Gear or a Maps zone page with nothing moved builds no model.
  return kept(TIER_MODEL, [rows, eraHidden, key, level, ambidexterity, skills, pools], () =>
    buildTierModel(rows, key === '' ? [] : (key.split(' ') as ClassAbbr[]), level, { admit: (r) => !eraHidden(r as GearRow), ambidexterity, skills, pools })
  )
}

const TIER_MODEL: Kept<TierModel> = { last: null }
const LOGGED_SKILLS: Kept<LoggedSkills | undefined> = { last: null }

/**
 * THE CHARACTER'S LOGGED SKILLS (owner, 2026-12-12: use the player's real skills, the largest the log
 * ever stated, never re-read for it): the engine `skills` module's `best` per skill, for the melee
 * model's Dual Wield, Double Attack, Triple Attack and the weapon-skill warning. Undefined before the
 * module is served; a skill the log never raised is simply absent.
 */
export function useLoggedSkills(): LoggedSkills | undefined {
  const snap = useModule<SkillsSnap>(SKILLS_MODULE)
  // One answer per snapshot, kept across remounts so the model above keeps its identity too.
  return kept(LOGGED_SKILLS, [snap], () => (snap === null ? undefined : loggedSkillsOf(snap.rows)))
}

/** The AA's name in the wiki's AA table and the game's `/alt list`. */
const AMBIDEXTERITY_AA = 'Ambidexterity'

/**
 * DOES THE CHARACTER HAVE AMBIDEXTERITY (dual wield chance x 1.32, `meleeModel.ts`)? The Alt.
 * Advancement tab's ranks first (the log's `/alt list`, purchases, uses, or the player's own pick
 * there); when they show no rank, the board's own "Ambidexterity" box. `fromAas` says the
 * ranks decided it, so the box can say so instead of asking.
 */
export function useAmbidexterity(pref: boolean): { on: boolean; fromAas: boolean } {
  const { ranked } = useAaRanks()
  const fromAas = aaRankOf(ranked, AMBIDEXTERITY_AA) > 0
  return { on: fromAas || pref, fromAas }
}

/** The Obtainable filter's gate (undefined while it is off), the card's note, and the reach in use. */
export interface ObtainableGate {
  admit: ((row: GearRow) => boolean) | undefined
  note: (row: GearRow) => ObtainNote | null
  reach: ObtainableReach
}

/** The Obtainable choices the gate reads. */
export interface ObtainableAsk {
  on: boolean
  /** the Level box */
  level: number
  margin: number
  eraOnly: boolean
}

const NO_LEVELS: LevelingSnap['levels'] = []
const NO_SPENDS: LevelingSnap['aaSpends'] = []

/**
 * THE HIGHEST LEVEL THE CHARACTER EVER REACHED (owner, 2026-11-29: *"Once they've hit 50 the first
 * time, it should always include gear up to that level"*), from the log of the character it reads:
 * the `leveling` snapshot's dings (uncapped, joined across archived logs), the cap on the day of each
 * reincarnation it shows, and the level the `character` module last stated. Null before any.
 */
export function usePeakLevel(): number | null {
  const snap = useModule<LevelingSnap>('leveling')
  const stated = useModule<CharacterSnap>('character')?.level?.level ?? null
  const levels = snap?.levels ?? NO_LEVELS
  const spends = snap?.aaSpends ?? NO_SPENDS
  const reborn = useMemo(() => reincarnations(levels, spends).map((r) => r.ts), [levels, spends])
  return useMemo(() => {
    const peak = highestLevelReached({ dings: levels, reincarnations: reborn, stated })
    return peak === null ? null : clampLevel(peak)
  }, [levels, reborn, stated])
}

/**
 * A required item's drops, for a quest whose level its items decide: the gear row's own (both
 * witnesses merged) when it is gear that names a dropper, else the mob catalog's (out-of-era mobs left out under the era
 * chip), else a Plane of Sky test's own witness for it (`poskyItemDrops`).
 */
function itemDropsLookup(rows: readonly GearRow[], eraOnly: boolean): (name: string) => ObtainableDrops | undefined {
  const byKey = new Map(rows.map((r) => [r.key, r]))
  return (name) => {
    const row = byKey.get(ownershipKey(name))
    if (row !== undefined && (row.dropLevels?.length ?? 0) > 0) return row
    return catalogDrops(sourcesFor(sourceItemKey(name)), eraOnly) ?? poskyItemDrops(name, eraOnly)
  }
}

/**
 * THE OBTAINABLE CHECKBOX (owner, 2026-11-29; `planner/bisObtainable`): the stand-in levels come from
 * the Recommended tab's own catalog folds (zone profiles, the quest fold), the zones read with the
 * era chip as the route reads them; the reach is the Level box or the highest level ever reached,
 * whichever is higher, plus the margin the player set; at the level cap every source counts.
 */
export function useObtainableGate(rows: readonly GearRow[], ask: ObtainableAsk): ObtainableGate {
  const { on, level, margin, eraOnly } = ask
  const peak = usePeakLevel()
  // The lookups and the gate are kept across remounts (lib/kept.ts): the sheet's own cache (useBisSheet.ts) is keyed
  // on the gate's identity, so a re-opened tab with nothing moved reuses the sheet. The era version is in the key
  // because the zone profiles inside are the era's (`eraCached`).
  const lookups = kept(OBTAIN_LOOKUPS, [eraOnly, rows, eraVersion()], (): LevelLookups => {
    const profiles = zoneProfiles(eraOnly)
    return { zoneLow: (zone) => profiles.get(zoneLevelKey(zone))?.low, quests: questSourcesOf, itemDrops: itemDropsLookup(rows, eraOnly) }
  })
  const reach = useMemo(() => obtainableReach(level, peak, levelCapNow()), [level, peak])
  const gated = on && !reach.atCap
  const judgedNow = judgedLevel(reach)
  const admit = kept(OBTAIN_ADMIT, [gated, judgedNow, lookups, margin], () => (gated ? obtainableAdmit(judgedNow, lookups, margin) : undefined))
  return useMemo(() => {
    const judged = judgedLevel(reach)
    const verdict = (row: GearRow): ReturnType<typeof obtainableAt> => obtainableAt(row, judged, lookups, margin)
    return {
      admit,
      note: (row: GearRow) => {
        if (!on || reach.atCap) return null
        const v = verdict(row)
        return v === 'unknown' || v === 'crafted' ? v : null
      },
      reach
    }
  }, [on, reach, lookups, margin, admit])
}

const OBTAIN_LOOKUPS: Kept<LevelLookups> = { last: null }
const OBTAIN_ADMIT: Kept<((row: GearRow) => boolean) | undefined> = { last: null }

/** What the Gear tab's BEST column scores by: the board in force and its model. */
export interface TierScoring {
  model: TierModel
  setup: TierSetup
}

/**
 * THE BEST COLUMN'S BOARD: the one the Best in slot tab stores, or the default for the classes picked
 * when the player has never touched it. Read once per mount (the two tabs are never on screen
 * together, and each tab switch remounts the view).
 */
export function useTierScoring(rows: readonly GearRow[], classes: readonly ClassAbbr[]): TierScoring {
  const [prefs] = useState<BisPrefs>(readBisPrefs)
  const ambidexterity = useAmbidexterity(prefs.ambidexterity).on
  const skills = useLoggedSkills()
  const anySide = useTierModel(rows, classes, prefs.level, { ambidexterity, skills })
  // Classes that cast from both INT and WIS: the one the Best in slot sheet found to give the mana (`manaSide.ts`).
  const side = useManaSide(classes)
  const model = side === undefined ? anySide : withMana(anySide, side)
  const key = classes.join(' ')
  return useMemo(() => ({ model, setup: activeSetup(prefs, key === '' ? [] : (key.split(' ') as ClassAbbr[])) }), [model, prefs, key])
}
