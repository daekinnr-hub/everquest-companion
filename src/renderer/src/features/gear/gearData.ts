// gear/gearData.ts — the candidate index in the renderer: fetched once, widened, and the two
// pieces of state the Gear tab keeps beside it (the global plus-state, and the class combo).
//
// ONE FETCH PER WINDOW, the `plannerData.ts` precedent and for the same reasons: `items.json` is
// 8.6 MB and stays in MAIN, the gear index is built there once and arrives over ONE IPC call, and
// the corpus is committed data that cannot change while the app runs. The promise is cached too,
// so two mounts in the same frame share one round trip.
//
// THE PAYLOAD IS VERSIONED, AND A VERSION WE DO NOT KNOW IS REFUSED (gear.ts states the contract).
// A renderer that met a `GEAR_INDEX_VERSION` from the future would be drawing a vector whose keys
// or units mean something else — so it draws nothing and says so, which is the only honest
// failure. In practice both halves ship together; this is what makes that assumption checkable.
//
// THE SEARCH KEY IS WIDENED HERE, ONCE PER DATA CHANGE. The index's own `searchKey` is the item
// NAME (gear.ts, pinned by tests/gearIndex.test.mts) because that is the only haystack a shared
// index can commit to. A player searching this table means "Improved Healing" as often as they
// mean "Blade of Light", so the table's copy folds the effect names in — the exact widening
// `plannerData.toRow` performs for donor rows, computed once here rather than per keystroke per
// row (the standing search law).

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ClassAbbr } from '@shared/classCombo'
import type { ItemUpgradeState } from '@shared/itemUpgrade'
import { GEAR_INDEX_VERSION, type GearBuildStats, type GearRow } from '@shared/planner/gear'
import { skillModSearchText } from '@shared/planner/skillMod'
import type { OffHand } from '@shared/planner/meleeModel'
import { useCurrentClasses } from '../profiles/ClassComboData'
import { type Kept, kept } from '../../lib/kept'
import { useModule } from '../../lib/useModule'
import { useAliasAware } from '../../lib/activeAliases'
import { primaryName } from '@shared/characterAliases'
import type { CharacterSnap } from '@shared/characterTypes'
// JOS-338: the caller `features/planner/plannerInventory.ts` has been asking for since JOS-326 —
// see `useGearCompare` for why this channel and not the ownership payload beside it.
import { usePlannerInventory } from '../planner/plannerInventory'
import { outputUpdatedMillis } from '../../lib/outputFreshness'
import { useMetVersion } from '../../lib/useMetInLog'
import { scopeGeneration } from '@shared/eraScope'
import { versionedMemo } from '@shared/versionedMemo'
import { equippedIndex, type EquippedIndex } from './gearCompare'
// ONE era verdict for the whole app: the exaltation browser's, reached through the same three
// witnesses (mob catalog ∪ the page's own drop list ∪ the era banner). A `GearRow` carries `key`,
// `wikiSources` and `eraTag`, which is exactly what an `EraSubject` is — so this is a call, never
// a second copy of the rule.
import { eraHides, eraUnconfirmed, leftOutHere } from '../planner/plannerData'
import type { EraView } from '@shared/eraView'
import { sourceIndex } from '../planner/sourceIndex'
import { ownershipFor, type GearOwnershipMap } from './gearOwnership'
// JOS-329: the two pieces of state below survive a tab switch now — see each one's own comment.
import { legacyBrowseClassPins, readClassPin, readClassPins, sanitizeUpgrade, withClassPin, withoutClassPin, type GearClassPins } from './areaMemory'
import { useRemembered } from './useAreaMemory'
import type { ZoneShort } from '@shared/maps'
import { gearZoneOptions } from './gearZones'

/**
 * The index row as the TABLE reads it: the drop trio's four arrays REQUIRED rather than optional
 * (the wire omits them for a row nobody names; the cells want `[]`), and the wider search key.
 *
 * THE TRIO ARRIVES ON THE WIRE since 2026-08-25 (fork decision, kaltinril — data-server ruling 4,
 * *the renderer never munges domain data*): `src/main/planner/gearIndex.ts` folds both witnesses
 * through `shared/itemSources.dropDetails` at build. From 2026-08-15 to then this file ran that
 * merge itself, 6,814 rows per window, over a catalog inversion only the renderer could load. What
 * this type still ADDS is the search key, so it stays.
 */
export interface GearViewRow extends GearRow {
  dropMobs: string[]
  dropZones: string[]
  dropLevels: string[]
  /** `dropMobs[i]`'s catalog page title, `''` when the witness stated none — the link's pin. */
  dropPages: string[]
}

// ---- the fetch ----------------------------------------------------------------------

/** The effect text a search should reach: the name, and the parenthetical the wiki wrote after it. */
function effectHaystack(row: GearRow): string {
  return row.effects.map((e) => `${e.name} ${e.detail ?? ''}`).join(' ')
}

/**
 * The index row with the table's own, wider search key. Same type — only the haystack grew.
 *
 * WHAT THE HAYSTACK HOLDS: the name, the effects, the slots, the classes, the weapon skill, the
 * drop mobs and zones, `shield` for a row the index flagged, and `skill mod <skill>` for each skill
 * mod (2026-11-20; its percent is a threshold's, `skillmod>0`). WHAT IT DOES NOT HOLD, since
 * 2026-08-25 (fork review): the STAT VECTOR and the drop LEVELS. `ac 13 cha 15 …` folded into
 * every key made typing `10` or `ac` match most of the corpus - a number is a threshold's question
 * (`ac>=20`, gearFilter.ts), never a substring's, and a level text like `36-40` is the same kind
 * of number wearing a dash.
 */
function toRow(row: GearRow): GearViewRow {
  const dropMobs = row.dropMobs ?? []
  const dropZones = row.dropZones ?? []
  const searchParts = [
    row.name,
    effectHaystack(row),
    row.slots.join(' '),
    row.classes.join(' '),
    row.skill ?? '',
    dropMobs.join(' '),
    dropZones.join(' '),
    row.shield === true ? 'shield' : '',
    // The Source word (EPIC / DROP / QUEST), so typing `epic` finds the epic rewards.
    row.source ?? '',
    skillModSearchText(row.skillMods)
  ]
  return {
    ...row,
    dropMobs,
    dropZones,
    dropLevels: row.dropLevels ?? [],
    dropPages: row.dropPages ?? [],
    searchKey: searchParts.join(' ').toLowerCase()
  }
}

export interface GearIndexState {
  rows: GearViewRow[]
  /** the zones the Zones picker offers (`gearZoneOptions`) — built with the rows, once per window */
  zones: ZoneShort[]
  /** false until the first fetch settles */
  ready: boolean
  /** the corpus's own `scrapedAt` — WHEN the data is from */
  scrapedAt: string | null
  stats: GearBuildStats | null
  /** the payload stated a version this build does not know — nothing is drawn */
  refused: boolean
}

const EMPTY: GearIndexState = { rows: [], zones: [], ready: false, scrapedAt: null, stats: null, refused: false }

/** The last index that landed, painted at once by a mount (and kept on screen while a refetch runs). */
let CACHE: GearIndexState | null = null
/** One fetch per era scope (2026-11-29): main's layer 3 follows Preferences > Expansions and the
 *  release dates (`main/planner/indexCurrent.ts`), and main's push moves this window's scope too. */
const INDEX = versionedMemo<Promise<GearIndexState>>(scopeGeneration)

async function fetchIndex(): Promise<GearIndexState> {
  const payload = await window.eq.gearIndex()
  CACHE =
    payload.version === GEAR_INDEX_VERSION
      ? {
          rows: payload.rows.map(toRow),
          zones: gearZoneOptions(payload.rows),
          ready: true,
          scrapedAt: payload.scrapedAt,
          stats: payload.stats,
          refused: false
        }
      : { ...EMPTY, ready: true, refused: true }
  return CACHE
}

/** The whole index, fetched at most once per window and era scope. */
export function useGearIndex(): GearIndexState {
  const [state, setState] = useState<GearIndexState>(() => CACHE ?? EMPTY)
  // Re-renders when the era scope moves; the memo below refetches only then (not on log evidence).
  const met = useMetVersion()

  useEffect(() => {
    let alive = true
    const asked = INDEX.get(fetchIndex)
    void asked.then((next) => {
      if (alive) setState(next)
    }).catch(() => {
      /* main never rejects; an empty index renders the honest empty state */
      INDEX.forget(asked)
      if (alive) setState({ ...EMPTY, ready: true })
    })
    return () => {
      alive = false
    }
  }, [met])

  // Warm the mob-catalog inversion AFTER mount, not on the render path: the first row to ask the
  // era join for a source would otherwise pay the whole ~33k-link build inside a paint (the
  // EffectBrowser precedent).
  useEffect(() => {
    sourceIndex()
  }, [])

  return state
}

/** The era verdict as the pure filter model wants it — a stable identity, so the memo can key on it.
 *  ONE for the window since the lag sweep (2026-10-11), not one per mount: the Gear tab's kept
 *  filter answer (`lib/kept.ts`) keys on this identity, and a per-mount closure would miss on
 *  every re-open. A NEW identity whenever the player's log meets more (lib/useMetInLog), because
 *  the verdict moved: the window's one slot is keyed by the evidence's version. */
interface EraGates {
  /** the lists' gate: a positive out-of-era hides (`eraHides`) */
  eraHidden: (row: GearRow) => boolean
  /** the recommenders' gate: anything but a positive in-era (`eraUnconfirmed`) */
  eraUnconfirmed: (row: GearRow) => boolean
}
const ERA_HIDDEN: Kept<EraGates> = { last: null }
export function useEraHidden(): EraGates {
  const met = useMetVersion()
  return kept(ERA_HIDDEN, [met], () => ({
    eraHidden: (row: GearRow): boolean => eraHides(row, true),
    eraUnconfirmed: (row: GearRow): boolean => eraUnconfirmed(row, true)
  }))
}

const LEFT_OUT: Kept<((row: GearRow) => boolean) | undefined> = { last: null }
/** What a tab's Era menu leaves out (`leftOutHere`: looted, held and worn copies too), one identity per choice; undefined while every box is ticked. */
export function useLeftOut(view: EraView): ((row: GearRow) => boolean) | undefined {
  const met = useMetVersion()
  return kept(LEFT_OUT, [met, view.off], () => (view.off.size === 0 ? undefined : (row: GearRow): boolean => leftOutHere(row, view)))
}

// ---- the ownership join (JOS-285, phase 4) --------------------------------------------

// In its own file (its header says why); the Gear tab's readers take it from here as before.
export { useGearOwnership, type GearOwnershipState } from './useGearOwnership'

// ---- the comparison join (JOS-338) ------------------------------------------------------

/**
 * WHAT THE HOVER CARD IS HANDED: what you are WEARING, the corpus by key, and when you exported.
 *
 * THE SEAM IS `plannerInventory`, AND IT IS THE ONE THIS FEATURE WANTED. Two channels could have
 * answered "what is in that slot": this one, and `gearOwnership`'s payload, whose `OwnershipRow`
 * carries an equipped row's `slot` too. The ownership payload is keyed BY ITEM (itemKey → rows), so
 * reading it by slot means inverting the whole index in the renderer — and it stops at the SLOT,
 * deliberately ("cell assignment is `equippedHosts`' job and is not repeated here"), which is
 * exactly the half this card needs: two ears are two comparisons. `plannerInventory` already
 * answers in CELLS, already carries `itemKey` (main's definition, applied in the handler) and
 * already carries the dump's mtime for the freshness line, so it is one call and no new rule.
 *
 * AND IT WAS CALLER-LESS. `features/planner/plannerInventory.ts` has said in writing since JOS-326
 * that its whole channel — the hook, `IPC.plannerInventory`, the handler and the preload method —
 * had no reader left and wanted either a caller or a four-file retirement. This is the caller.
 *
 * COST: one IPC per mount and one per `inventory:autoReloaded`, which is one parse of a ~300-line
 * file in main (the handler declines to cache on purpose — its header says why). Nothing here is
 * per row, per keystroke or per slider tick: the two maps are memos over data that moves only when
 * the corpus arrives or the player re-exports.
 */
export interface GearCompareData {
  /** cell → the item worn in it, from the newest dump; empty when there is no dump */
  equipped: EquippedIndex
  /** the whole corpus by `itemKey`, so a WORN item's numbers are read in the same vocabulary */
  byKey: ReadonlyMap<string, GearRow>
  /** the dump's own mtime in epoch ms — when the PLAYER exported. Absent when they never have */
  exportedAt: number | undefined
  /** this character has a dump at all. `false` is the run-the-command hint, never "wearing nothing" */
  hasDump: boolean
  /** false until the first read settles — the card draws neither half rather than guessing */
  ready: boolean
  /** the plus-state the TABLE is simulating, so the card can admit that its item half is one */
  state: ItemUpgradeState
  /** the Best in slot board's off hand (`tierWeights.modelOffHand`): a two-hander's Both hands row; absent on a surface with no board */
  offHand?: OffHand
}

const BY_KEY: Kept<Map<string, GearRow>> = { last: null }

export function useGearCompare(rows: readonly GearRow[], state: ItemUpgradeState, offHand?: OffHand): GearCompareData {
  const { inventory, ready } = usePlannerInventory()
  // Keyed on the ARRAY identity, which `useGearIndex` holds stable for the life of the window (the
  // fetch is cached), so this 6,766-entry map is built once per window and never per hover — nor
  // per re-open of the tab, since the lag sweep (2026-10-11): the slot outlives the mount.
  const byKey = kept(BY_KEY, [rows], () => new Map(rows.map((row) => [row.key, row])))
  const equipped = useMemo(() => equippedIndex(inventory?.hosts ?? []), [inventory])
  // ONE OBJECT, MEMOIZED, because `GearLine` is `memo`'d and this is one of its props: a fresh
  // literal per render would defeat the memo on every keystroke of the search box, across a whole
  // screenful of rows (the `handlers` object in GearTable.tsx is the same bargain).
  return useMemo(
    () => ({
      equipped,
      byKey,
      exportedAt: outputUpdatedMillis(inventory?.loadedAt),
      hasDump: inventory !== null,
      ready,
      state,
      ...(offHand === undefined ? {} : { offHand })
    }),
    [equipped, byKey, inventory, ready, state, offHand]
  )
}

/**
 * The owned filter as the pure model wants it — the same injected-predicate shape `useEraHidden`
 * returns, and stable while the join is, so `filterGearRows`' memo can key on it.
 */
export function useOwnedOrLooted(map: GearOwnershipMap | null): { ownedOrLooted: (row: GearRow) => boolean } {
  return useMemo(
    () => ({
      ownedOrLooted: (row: GearRow): boolean => {
        if (map === null) return false
        const o = ownershipFor(map, row)
        // An exaltation counts: it is proof a copy passed through this character's hands, which is
        // exactly what the checkbox asks (gearOwnership.ts, rule 2).
        return o.owned || o.looted || o.exaltations > 0
      }
    }),
    [map]
  )
}

// ---- the global plus-state ------------------------------------------------------------

/**
 * THE UPGRADE SIMULATION'S STATE — AND THE ONE DESIGN DECISION IN IT, NOW REVERSED BY THE OWNER.
 *
 * THE OLD LAW (JOS-284, and it stood until 2026-08-13): IT IS NOT PERSISTED. Every other planner
 * preference is remembered machine-side (`eq.planner.*`) because every other one is a way of
 * READING the corpus. This one changes what the corpus SAYS — at `+5` the table states numbers no
 * item in your bags has — so a tab that silently reopened at +5 would be lying quietly, and the lie
 * would be invisible precisely because the slider is the thing you stopped looking at. It reset to
 * base on every mount, which is the state the data is actually in.
 *
 * THE OWNER RULING OF 2026-08-13 (JOS-329) OVERRIDES THAT LAW. The report named the slider in the
 * same breath as the filters and the sort — *we're losing everything right now* — and the slider
 * was losing its position on every tab switch along with them, which is the half of the old law
 * nobody had priced: the argument above is about what a NEW SESSION should open on, and it was
 * being paid for by a control that also forgot itself when you glanced at the Loot tab.
 *
 * THE OLD ARGUMENT IS ANSWERED, NOT MERELY OUTVOTED, and it is worth writing down which premise
 * failed: **the lie was never quiet.** `UpgradeSlider` renders a permanent label saying exactly what
 * is being simulated, in the item window's own words — `Tier 2  3/4  +27.5%` — and it is on screen
 * from the first paint of every mount (`gear-upgrade-label`, which the e2e reads). A restored
 * plus-state ANNOUNCES itself. What the old law was really defending against was state you could
 * not see, and this control is the opposite of that; the two remaining ways to be at a non-base
 * plus without knowing are both closed already, because hiding the control via the JOS-297 filters
 * picker puts the corpus back at base (`GearView`'s `visible.has('upgrade')` clamp) and the value
 * is validated back to a legal state on every read.
 *
 * SO IT JOINS THE REST OF THE FORM, on the RESTART tier (`areaMemory.ts` states the split and
 * `sanitizeUpgrade` states the validation, which is `normalizeUpgradeState` and never a second
 * opinion).
 */
export function useUpgradeState(): {
  state: ItemUpgradeState
  /** the value the CONTROL echoes — see GearView on why the table reads a deferred copy */
  set: (next: ItemUpgradeState) => void
} {
  const [state, set] = useRemembered<ItemUpgradeState>('eq.gear.upgrade', sanitizeUpgrade)
  return { state, set }
}

// ---- the class combo -------------------------------------------------------------------

/**
 * THE CLASS FILTER, AND ITS PROVENANCE (V2's rule, `plannerClasses.ts` — a trio is a FILTER and
 * never a rule).
 *
 * `detected` is the default: the table reads for whatever the app currently believes this
 * character is running, and a loadout switch rewrites it silently and correctly, because nobody
 * has said otherwise yet. The moment the user edits the selection it PINS (`user`), and detection
 * may never overwrite it again — it can only offer, which is what the toolbar's "detected: …" chip
 * does here and on every other tab that runs this hook.
 *
 * WHAT IT DOES TO THE TABLE CHANGED ON 2026-08-13 (owner ruling, JOS-302). It used to enforce
 * nothing: a row outside the filter was hidden only while a companion "Usable by these" toggle was
 * on, and a row shown despite a mismatch was CHIPPED rather than removed. The owner overruled that
 * for THIS surface — the picks now NARROW the corpus, the toggle is gone and so is the chip. The
 * provenance rule above is untouched, and so is the planner build pane's own mismatch chip, which
 * is a different surface answering a different question (`gearFilter.ts GearFilters.classes`).
 *
 * ONE CONSEQUENCE WORTH SAYING OUT LOUD, because this hook is what causes it: `detected` is the
 * default, so an untouched Gear tab opens NARROWED to the classes the app infers you are running.
 * That is the reading a gear planner wants, and it is visible in three places at once — the chips
 * in the picker, the "N of 6,814 items" count line, and `GearView.emptyText` when it goes to zero.
 *
 * AND SINCE JOS-329 THE PIN SURVIVES THE TAB SWITCH THAT USED TO ERASE IT. `pinned` was `useState`,
 * so every visit to another module handed the filter back to detection — silently, and looking
 * exactly like the app changing its mind about your loadout. It is on the RESTART tier now
 * (`eq.gear.classes`), and the THREE-VALUED shape is what needed the care: `null` is FOLLOWING and
 * an empty list is PINNED TO NOTHING, which are different statements and are stored differently
 * (the key is absent for the first). `sanitizeGearClasses` owns that distinction and the closed
 * allowlist; this hook only decides what to write.
 *
 * IT IS DELIBERATELY *NOT* SHARED WITH `eq.planner.classPins`, the Exaltations browser's own pins.
 * Two surfaces, two questions: the browse filter is "who am I collecting exaltations for" and this
 * one is "who am I reading the gear table for", and JOS-302 made this one NARROW the corpus while
 * that one still only lights chips. Folding them onto one key would make a click on either tab
 * silently re-filter the other. Since 2026-11-27 the browse runs this same hook under its own key
 * (it had a machine-wide copy of it, `useBrowseClasses`): the SHAPE is shared, the state is not.
 */
export interface GearClasses {
  /** the classes the filter is reading for */
  classes: ClassAbbr[]
  /** what the app currently infers, whether or not the filter follows it */
  detected: ClassAbbr[]
  /** true while the filter is following detection */
  following: boolean
  /** the detected trio, when it is worth offering (pinned, resolved, and different) */
  offer: ClassAbbr[] | null
  /** the user picking classes by hand — this PINS the filter */
  set: (next: ClassAbbr[]) => void
  /** take the detected trio and stay pinned to it (the offer chip) */
  adopt: () => void
  /** drop this character's own pin, so the surface follows detection again (the Pet Den's "Use detected classes") */
  follow: () => void
  /** the name this character's pin is written under (the alias group's primary), `'*'` with no character */
  keptAs: string
}

/**
 * The Exaltations browser's old machine-wide pin, read from storage for `legacyBrowseClassPins`
 * (areaMemory.ts states the migration). Only called while `eq.planner.classPins` is absent.
 */
function readLegacyBrowsePin(): GearClassPins | null {
  try {
    const store = window.localStorage
    return legacyBrowseClassPins(store.getItem('eq.planner.classes'), store.getItem('eq.planner.classesFrom'))
  } catch {
    return null
  }
}

export function useGearClasses(): GearClasses {
  return useFollowingClasses('eq.gear.classes')
}

/**
 * THE SAME CONTROL'S STATE, FOR ANY TAB THAT ASKS "WHICH CLASSES AM I READING FOR".
 *
 * Lifted out of `useGearClasses` on 2026-09-10, when the owner pointed at the Spellbook's class
 * filter and said it plainly: *"the class thing isn't letting me pick and chose like the gear is,
 * this should be shared control so we don't reinvent the wheel"*. He was right, and the Spellbook's
 * version was not a variant of this - it was a chip that replaced the whole selection at once, so
 * there were no pills to remove and no way to ask "what can a Shaman cast" without hand-building
 * the list. Now both tabs run this hook and draw the same `ChipMultiSelect` plus the same offer
 * chip, so the pills, the narrowing and the detected-trio handshake behave identically.
 *
 * THE KEY IS THE PARAMETER, AND THAT IS THE WHOLE POINT OF PASSING IT. The shape is shared; the
 * STATE deliberately is not, which is the ruling this hook's own header already makes about
 * `eq.planner.classPins` and applies unchanged to `eq.spells.classes`. Two surfaces asking two
 * questions must not answer each other: narrowing the gear table to your Warrior should not also
 * hide every Shaman spell in the Spellbook.
 */
export function useFollowingClasses(
  key: 'eq.gear.classes' | 'eq.spells.classes' | 'eq.aa.classes' | 'eq.planner.classPins' | 'eq.pets.classes'
): GearClasses {
  // An unresolved slot contributes nothing, so a half-known combo yields the classes it does know
  // and nothing it does not (law 1).
  const detected = useCurrentClasses()
  // THE PIN IS PER CHARACTER (fork ask, kaltinril 2026-09-04): a twink druid and a WAR/MNK/SHM
  // main each keep their own, keyed by name, so a character switch stops resetting the trio by
  // hand. A character with no pin of its own reads the legacy `'*'` fallback, then detection.
  //
  // AND PER SURFACE, since the Spellbook joined (2026-09-10): the per-character map lives under the
  // CALLER'S key, so each tab keeps its own set of per-character pins. Both halves of that matter -
  // a character switch must not reset either tab, and a pick on one tab must not re-filter the
  // other.
  //
  // THE EXALTATIONS KEY CARRIES A MIGRATION (2026-11-27): until its first write, the browse's old
  // machine-wide pin reads as the `'*'` fallback, so it applies to every character until each one
  // picks its own (`legacyBrowseClassPins`).
  //
  // KEYED BY THE ALIAS GROUP'S PRIMARY (Rulers of Kunark aliases, BRANCH_NOTES "Character aliases"): an
  // alias is the same character. A pin an alias saved under its own name still reads (`savedName`).
  const live = useAliasAware(useModule<CharacterSnap>('character')?.character ?? null)
  // THE SAME OBJECT WHILE THE NAMES STAY THE SAME: every character snapshot (a zone, a /loc) hands a
  // fresh copy, and `follow` keyed on a fresh `who` would hand callers a new function each time (the
  // Pet Den memoizes its whole data object on these setters).
  const whoKey = live === null ? '' : [live.name, live.server, live.primary ?? '', ...(live.aliases ?? [])].join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key is the content
  const who = useMemo(() => live, [whoKey])
  const me = who === null ? '*' : primaryName(who)
  const [pins, setPins] = useRemembered<GearClassPins | null>(key, (raw) =>
    readClassPins(key, raw, readLegacyBrowsePin)
  )
  const set = useCallback(
    (next: ClassAbbr[]) => {
      setPins(withClassPin(pins, me, next))
    },
    [pins, setPins, me]
  )
  // ADOPTING THE OFFER PINS, and always did: taking today's detection is accepting one answer, not
  // handing the filter back to inference forever (V2's rule, `plannerClasses.ts`).
  const adopt = useCallback(() => {
    setPins(withClassPin(pins, me, detected))
  }, [pins, detected, setPins, me])
  // FOLLOWING AGAIN is the one way back to live detection (the Pet Den's reset, 2026-12-18): the pin
  // is removed, not set to today's trio, so a later loadout swap is read again.
  const follow = useCallback(() => {
    setPins(withoutClassPin(pins, who, me))
  }, [pins, setPins, who, me])

  const { classes, following, offer } = readClassPin(pins, who, detected)
  return { classes, detected, following, offer, set, adopt, follow, keptAs: me }
}
