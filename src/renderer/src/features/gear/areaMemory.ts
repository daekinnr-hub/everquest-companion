// gear/areaMemory.ts — WHAT THE GEAR AREA REMEMBERS ABOUT ITS OWN FORMS, and for how long
// (JOS-329, owner report 2026-08-13, verbatim: *we're losing everything right now*).
//
// ============================================================================
// THE BUG THIS FILE EXISTS FOR
// ============================================================================
// A VIEW UNMOUNTS ON EVERY TAB SWITCH, so `useState` in one is a promise you cannot keep — the
// standing law (JOS-90, JOS-97, JOS-116, AGENTS.md), now reported for a FOURTH time over a whole
// area at once. The gear area is four tabs (`appViews.GEAR_AREA_VIEWS`) and App renders exactly one
// view at a time, so leaving Gear for Loot — or drilling into Loot from a wish row and pressing
// Back — destroyed every filter, every pick and every search box on the way out. Only the JOS-297
// chips survived, because they were the only state anybody had written down.
//
// ============================================================================
// THE RULE, WRITTEN DOWN ONCE, FOR ALL FOUR TABS
// ============================================================================
//   WHAT YOU **TYPED** IS SESSION-SCOPED.   WHAT YOU **CHOSE** IS RESTART-SCOPED.
//
// Both tiers survive the thing the ticket is actually about — leaving the area and coming back —
// because both are STORAGE and the view re-reads them on mount. They differ only in how long they
// outlive the process:
//
//   * RESTART tier (`localStorage`) — every closed-vocabulary pick and toggle. Classes, slots,
//     weapon types, effect kind, era, owned, the sort, the simulate-upgrade slider, the socket tab,
//     the donor slot, "usable by these classes", the grouping axis, the wish list's era toggle.
//     These are a SHAPE you gave the corpus: you chose them deliberately, they are visible as chips
//     and lit controls whenever the tab is up, and wanting them back next launch is the whole
//     reason the JOS-297 columns picker was persisted in the first place.
//
//   * SESSION tier (`sessionStorage`) — every free-text search box, plus the two narrowings you
//     reach BY typing or by poking the list: the Exaltations item picker, and which effect groups
//     are expanded. A week-old search string greeting a fresh launch is a worse surface, not a
//     better one — which is not a new opinion here, it is the argument `CarryAll.tsx` has carried
//     since JOS-327 and this file only generalises it.
//
//   * SINCE 2026-12-05 (owner: "on a restart of the app, it should NOT be retaining search criteria")
//     the filter picks on the restart tier are cleared at each launch too: Gear's slots, weapon types,
//     zones and effect, and Exaltations' donor slot and class switch. They stay on this tier for the
//     session (one store every mount re-reads); lib/searchReset.ts takes them out once per launch. The
//     sort, the class pins, the slider, Ignore haste, Gear's era and owned chips (owner, same day: "no
//     keep those as they were") and the socket tab still outlive it.
//
// AND THE SPLIT IS DATA, NOT DISCIPLINE. `AREA_FORM_TIER` below maps every key to its tier and
// `useRemembered` looks the tier up from the key it was handed, so a call site CANNOT accidentally
// park a search box on the restart tier. That is the difference between a rule and a convention:
// the only way to move a field between tiers is to edit the table, in one place, on purpose.
//
// WHY `sessionStorage` RATHER THAN A MODULE-LEVEL `Map` for the session tier (the ticket offered
// both): it makes the two tiers ONE code path with ONE parameter — same reader, same writer, same
// sanitizers, the tier chosen by a lookup — so "one pattern applied uniformly" is literally true
// rather than aspirational. It also survives a renderer reload, which an in-memory map does not,
// so an HMR save in dev does not silently reproduce the bug this ticket fixes.
//
// ============================================================================
// A STORED VALUE DEGRADES, IT NEVER ERRORS (JOS-105, gearPrefs.ts's rule)
// ============================================================================
// Storage is a string somebody else's build wrote, and on this machine it is a file the user can
// edit. Every sanitizer below takes `unknown`, drops what it does not recognise and returns the
// caller's default for anything unusable — truncated JSON, an object where a list was, a slot this
// version dropped, a class abbreviation that never existed, a tier the slider cannot reach. There
// is no throw path and no `as` cast that is not preceded by a membership test.
//
// PURE AND NODE-TESTABLE, the `gearPrefs.ts` / `gearFilter.ts` precedent: value imports are
// RELATIVE (the house law), nothing here touches React, `window`, storage or IPC. The hooks that
// DO are next door in `useAreaMemory.ts`, and `tests/areaMemory.test.mts` drives every branch of
// this file without a DOM.

import { CLASS_ABBRS, MAX_COMBO_SLOTS, type ClassAbbr } from '../../../../shared/classCombo'
// TYPE-ONLY, deliberately: `progressionPlan.ts` reaches the gear scaler and the era table, and
// nothing here needs a line of that at runtime. The two vocabularies below are re-declared as
// values from these types, so the words are checked against their unions without this module
// pulling the fold in behind them.
import type { GearRole, PlanInputs } from '../../../../shared/planner/progressionPlan'
import { ITEM_UPGRADE_BASE, normalizeUpgradeState, type ItemUpgradeState } from '../../../../shared/itemUpgrade'
import { EQUIP_SLOTS, type EquipSlot, type SocketType } from '../../../../shared/planner/types'
import { PICKABLE_COLUMNS } from './gearColumns'
import {
  DEFAULT_GEAR_FILTERS,
  DEFAULT_GEAR_SORT,
  GEAR_WEAPON_PICKS,
  type EffectFilter,
  type GearFilters,
  type GearSort,
  type GearSortKey,
  type GearWeaponPick
} from './gearFilter'
import { GEAR_ZONE_STEMS } from './gearZones'
import { savedName, type AliasAware } from '../../../../shared/characterAliases'
import { sameClasses } from '../planner/plannerClasses'

// ---- the tier table ---------------------------------------------------------------------------

/** Which storage a remembered field lives in — see THE RULE in the header. */
export type MemoryTier = 'restart' | 'session'

/**
 * EVERY FIELD THE GEAR AREA REMEMBERS, AND ITS TIER. This table IS the restart split.
 *
 * The keys keep the prefixes their surfaces already established, so a reader of `localStorage`
 * finds one namespace per tab rather than a new one per ticket: `eq.gear.*` (JOS-297's columns and
 * controls, JOS-324's tab), `eq.planner.*` (the era/non-equippable/group-by/classes keys the
 * browser has had since V4), `eq.wishlist.*` and `eq.character.*` (JOS-327's carry lane).
 *
 * WHAT IS DELIBERATELY NOT HERE, because it already persists and this ticket does not rebuild it:
 * `eq.gear.columns` / `eq.gear.controls` (JOS-297, useGearPrefs.ts), `eq.gear.tab` (JOS-324,
 * appViews.ts), `eq.planner.era` / `eq.planner.nonequip` / `eq.planner.groupBy.<socket>`
 * (plannerData.ts) and `eq.character.carryLane` (CarryAll.tsx). All of them are already on the
 * restart tier and already validated on load; re-homing them here would be churn that changes
 * nothing a user can see. (`eq.planner.classes` / `eq.planner.classesFrom` were on that list until
 * 2026-11-27; the Exaltations class filter now lives under `eq.planner.classPins` below, and the two
 * old keys are only read once, by `legacyBrowseClassPins`.)
 */
export const AREA_FORM_TIER = {
  // ---- the Gear tab ----
  /** slots, weapon types, effect kind, era, owned — the five structural fields of `GearFilters`. Slots,
   *  weapon types, zones and effect are search criteria: a launch clears them (owner, 2026-12-05;
   *  lib/searchReset.ts). Era, owned and Ignore haste outlive it */
  'eq.gear.filters': 'restart',
  'eq.gear.sort': 'restart',
  /** the PINNED class trio, or absent while the filter is still following detection */
  'eq.gear.classes': 'restart',
  /** the simulate-upgrade slider — persisted by owner ruling, see `sanitizeUpgrade` */
  'eq.gear.upgrade': 'restart',
  'eq.gear.search': 'session',
  // ---- the Exaltations tab ----
  /** socket tab, donor slot, "usable by these classes" — the three fields of `DonorFilters`. The slot
   *  and the class switch are search criteria: a launch clears them (lib/searchReset.ts) */
  'eq.planner.filters': 'restart',
  'eq.planner.item': 'session',
  'eq.planner.open': 'session',
  'eq.planner.search': 'session',
  /**
   * The Exaltations browser's (and the Wish list's) PINNED class trio per character, or absent
   * while it follows detection - `useFollowingClasses`' shape, since 2026-11-27. Replaces the one
   * machine-wide `eq.planner.classes` / `eq.planner.classesFrom` pair, which reads once as the
   * `'*'` fallback (`legacyBrowseClassPins`) until this key is first written.
   */
  'eq.planner.classPins': 'restart',
  // ---- the Recommended tab (view id `plan`) ----
  // BOTH ARE PICKS, so both are restart-scoped by THE RULE above — "what you CHOSE is
  // restart-scoped". Neither is typed, neither is a narrowing you poke out of a list: the role is a
  // closed-list statement about what you are gearing FOR (`PLAN_ROLES`, ten of them since the
  // weapon and caster builds arrived), and the reach is a two-option statement about who you fight
  // with. They are the shape you gave the route, they are lit controls whenever
  // the tab is up, and a player who plans as a tank plans as a tank next launch too.
  //
  // THE ERA TOGGLE IS NOT HERE, and its absence is the same decision the table's header records for
  // the other nine already-persisted keys: the Recommended tab shares `eq.planner.era` with the
  // Exaltations tab ON PURPOSE (plannerData.useEraOnly), one answer to "is this server open yet",
  // and re-homing it would give this area two.
  'eq.plan.role': 'restart',
  'eq.plan.reach': 'restart',
  /** the dps focuses' Glass cannon ↔ Wooden sword defense dial — a pick like the two above */
  'eq.plan.survivability': 'restart',
  // ---- the Spells tab ----
  /**
   * The Spellbook's PINNED class trio, or absent while the filter is still following detection.
   *
   * ITS OWN KEY, not the Gear tab's, and that is the same ruling `useGearClasses` already makes
   * about `eq.planner.classPins`: two surfaces, two questions. "Who am I reading the gear table for"
   * and "whose spells am I looking at" are different, and one key would make a click on either tab
   * silently re-filter the other. The SHAPE is shared (`useFollowingClasses`) - the state is not.
   */
  'eq.spells.classes': 'restart',
  // ---- the Pet Den ----
  /**
   * The Pet Den's classes SET BY HAND per character, or absent while it follows detection (Malkil,
   * 2026-12-18: "allow the user to override their character's classes by selecting them manually").
   * Its own key: the Pet Den's slot count, class rule and pet spells read it, and nothing else does,
   * so a pick here never re-filters Gear or the Spellbook. The SHAPE is `useFollowingClasses`'.
   * SESSION-SCOPED (owner, 2026-12-18: "manually set values should override for that session"): a
   * restart comes back to the detected loadout.
   */
  'eq.pets.classes': 'session',
  /**
   * The DETECTED loadout per character at the moment the classes were set by hand, or last kept by
   * "Keep mine": the Pet Den asks again when detection moves off it (owner, 2026-12-18: "always prompt
   * if we detect something different after that point"). Same shape as the pins; same session.
   */
  'eq.pets.classesSeen': 'session',
  // ---- the Alt. Advancement tab ----
  /**
   * The class combo the tab is PLANNING for, or absent while it follows detection. Session-scoped:
   * a plan is a look at another combo, so a restart comes back to the classes the log shows.
   */
  'eq.aa.classes': 'session',
  // ---- the Wish list tab ----
  'eq.wishlist.search': 'session',
  // ---- the Character tab ----
  'eq.character.search': 'session'
} as const satisfies Record<string, MemoryTier>

/** A key this area knows how to remember. Anything else is a typo, caught at compile time. */
export type AreaFormKey = keyof typeof AREA_FORM_TIER

/** Which storage this key lives in. The ONE place a field's lifetime is decided. */
export function tierOf(key: AreaFormKey): MemoryTier {
  return AREA_FORM_TIER[key]
}

/**
 * The remembered fields that are DISPLAY CHOICES, not filters: they ride Back and Forward like the
 * rest, but the shared "Clear filters" button (lib/ClearFilters.tsx) neither resets them nor shows
 * for them. A sort is a display choice, as on every other tab (owner, 2026-12-05: Gear's Clear
 * filters keeps the sort), and so are the Exaltations groups a player has opened.
 */
export const AREA_DISPLAY_CHOICES: ReadonlySet<AreaFormKey> = new Set<AreaFormKey>(['eq.gear.sort', 'eq.planner.open'])

/** Does the shared "Clear filters" button reset this field? Looked up from the key, like the tier. */
export function clearedByClearFilters(key: AreaFormKey): boolean {
  return !AREA_DISPLAY_CHOICES.has(key)
}

// ---- the primitives every sanitizer is built from ----------------------------------------------

/**
 * The longest search string we will read back. Storage is user-editable and a search box is the one
 * field with no vocabulary to check against, so the only honest bound is a length — long enough
 * that no real query is ever clipped, short enough that a pathological value cannot reach the
 * filter memo.
 */
export const MAX_REMEMBERED_SEARCH = 120

/** A stored string, capped. Anything that is not a string is "nobody typed anything". */
export function sanitizeSearch(raw: unknown): string {
  return typeof raw === 'string' ? raw.slice(0, MAX_REMEMBERED_SEARCH) : ''
}

/** A stored boolean. Anything else is the caller's default — absent is NOT `false`. */
export function sanitizeFlag(raw: unknown, fallback: boolean): boolean {
  return typeof raw === 'boolean' ? raw : fallback
}

/**
 * A stored list, filtered to a closed vocabulary, deduped, capped, and IN THE ORDER IT WAS STORED —
 * the same degradation `gearPrefs.sanitizeColumns` performs and for the same reason: a vocabulary
 * change should shrink a list, never blank a tab.
 *
 * Returns `[]` for a non-array, which is every list field's inert value in this area.
 */
function sanitizeList<T extends string>(raw: unknown, vocab: readonly T[], max = Infinity): T[] {
  if (!Array.isArray(raw)) return []
  const out: T[] = []
  for (const value of raw as unknown[]) {
    if (typeof value !== 'string' || out.length >= max) continue
    const hit = vocab.find((v) => v === value)
    if (hit !== undefined && !out.includes(hit)) out.push(hit)
  }
  return out
}

/** A stored object, or `null` for anything that is not one (arrays included — those are lists). */
function asRecord(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

/** One member of a closed vocabulary, or the caller's default. */
function sanitizeOne<T extends string>(raw: unknown, vocab: readonly T[], fallback: T): T {
  if (typeof raw !== 'string') return fallback
  return vocab.find((v) => v === raw) ?? fallback
}

/**
 * A slot, or `null` for "All slots" — the one field in this file whose vocabulary has a legal
 * non-string member, which is why it cannot go through `sanitizeOne`. A stored `null` SURVIVES as
 * `null` (it is an answer, not a failure to parse); anything unrecognised falls back.
 */
function sanitizeSlot(raw: unknown, fallback: EquipSlot | null): EquipSlot | null {
  if (raw === null) return null
  if (typeof raw !== 'string') return fallback
  return EQUIP_SLOTS.find((s) => s === raw) ?? fallback
}

// ---- the Gear tab ------------------------------------------------------------------------------

/**
 * THE FIVE STRUCTURAL FIELDS OF THE GEAR FILTER BAR — and note which two are NOT here.
 *
 * `text` is on the session tier under its own key, and `classes` is on the restart tier under its
 * own key because it carries a PROVENANCE the other fields do not have (following detection is not
 * the same statement as picking nobody — `sanitizeGearClasses`). Both are absent from this object
 * on purpose: `GearView` keeps its `own` filters as a whole `GearFilters` and re-derives those two
 * fields over it on every render, so writing them here would persist a value that is overwritten
 * before anything reads it.
 */
export type GearFormMemory = Pick<
  GearFilters,
  'slots' | 'weaponTypes' | 'zones' | 'effect' | 'eraOnly' | 'ownedOnly' | 'ignoreHaste' | 'deityOn'
>

/** What the bar opens on when nothing is stored — the shipped defaults, projected. */
export const DEFAULT_GEAR_FORM: GearFormMemory = {
  slots: DEFAULT_GEAR_FILTERS.slots,
  weaponTypes: DEFAULT_GEAR_FILTERS.weaponTypes,
  zones: DEFAULT_GEAR_FILTERS.zones,
  effect: DEFAULT_GEAR_FILTERS.effect,
  eraOnly: DEFAULT_GEAR_FILTERS.eraOnly,
  ownedOnly: DEFAULT_GEAR_FILTERS.ownedOnly,
  ignoreHaste: DEFAULT_GEAR_FILTERS.ignoreHaste,
  deityOn: DEFAULT_GEAR_FILTERS.deityOn
}

const EFFECT_FILTERS: readonly EffectFilter[] = ['any', 'has', 'proc', 'worn', 'focus', 'click']

/**
 * The stored gear form. FIELD BY FIELD, never wholesale: a stored object missing one key keeps its
 * four siblings rather than throwing the form away, which is what makes adding a sixth control a
 * non-event for anybody who already has a fifth stored.
 */
export function sanitizeGearForm(raw: unknown): GearFormMemory {
  const o = asRecord(raw)
  if (o === null) return DEFAULT_GEAR_FORM
  return {
    slots: sanitizeList<EquipSlot>(o.slots, EQUIP_SLOTS),
    weaponTypes: sanitizeList<GearWeaponPick>(o.weaponTypes, GEAR_WEAPON_PICKS),
    // The zone picks (2026-09-26) are checked against the zone TABLE, not against the corpus this
    // file may not load: a stem the table dropped is gone, and one whose zone merely has no gear
    // left stays a chip the user can take off (`gearZones.zoneOptionsWith`).
    zones: sanitizeList(o.zones, GEAR_ZONE_STEMS),
    effect: sanitizeOne<EffectFilter>(o.effect, EFFECT_FILTERS, DEFAULT_GEAR_FORM.effect),
    // Era ships ON, so an unreadable value must come back ON — `sanitizeFlag`'s fallback, never a
    // bare `=== true`, which would silently turn the default filter off for a corrupted store.
    eraOnly: sanitizeFlag(o.eraOnly, DEFAULT_GEAR_FORM.eraOnly),
    ownedOnly: sanitizeFlag(o.ownedOnly, DEFAULT_GEAR_FORM.ownedOnly),
    ignoreHaste: sanitizeFlag(o.ignoreHaste, DEFAULT_GEAR_FORM.ignoreHaste),
    // Ships ON, so an unreadable value comes back ON, as Era does.
    deityOn: sanitizeFlag(o.deityOn, DEFAULT_GEAR_FORM.deityOn)
  }
}

/** Every axis the table can sort on: the item column, the drop trio, the identity columns, plus every pickable column. */
const SORT_KEYS: readonly GearSortKey[] = ['name', 'zone', 'zoneLevel', 'mob', 'wish', 'source', 'slot', 'classes', 'owned', ...PICKABLE_COLUMNS]

/**
 * The stored sort. Both halves are checked independently, so a build that renamed a stat key gives
 * back the DEFAULT sort rather than a lit header on a column that no longer exists.
 */
export function sanitizeGearSort(raw: unknown): GearSort {
  const o = asRecord(raw)
  if (o === null) return DEFAULT_GEAR_SORT
  return {
    key: sanitizeOne<GearSortKey>(o.key, SORT_KEYS, DEFAULT_GEAR_SORT.key),
    dir: sanitizeOne<'asc' | 'desc'>(o.dir, ['asc', 'desc'], DEFAULT_GEAR_SORT.dir)
  }
}

/**
 * THE GEAR TAB'S CLASS FILTER, AND WHY IT IS ITS OWN KEY: `null` IS A THIRD ANSWER.
 *
 * `useGearClasses` has two states with the same shape and different meanings — FOLLOWING live
 * class-combo inference (a loadout switch rewrites the filter, silently and correctly, because
 * nobody has said otherwise yet) and PINNED (the user picked by hand; detection may only offer).
 * A pinned EMPTY trio is a real statement — "read the whole corpus, for every class" — and folding
 * it together with "nobody has said anything yet" would make it unexpressible, which is exactly the
 * absent-is-not-empty bug `gearPrefs.ts` is shaped to prevent.
 *
 * So: `null` here means FOLLOWING (the key is removed rather than written), and `{ classes: [...] }`
 * means PINNED to that list — including `{ classes: [] }`. The closed allowlist and the
 * `MAX_COMBO_SLOTS` cap are the ones a stored exaltation plan gets (`src/main/planner/validate.ts`),
 * applied here because `localStorage` is a file the user can edit and this build is the only thing
 * checking it.
 */
// It sanitises ONE trio. `sanitizeGearClassPins` is what the two stored keys actually go through
// (the Gear tab's and, since 2026-09-10, the Spellbook's), and it calls this per character.
export function sanitizeGearClasses(raw: unknown): ClassAbbr[] | null {
  const o = asRecord(raw)
  if (o === null || !Array.isArray(o.classes)) return null
  return sanitizeList<ClassAbbr>(o.classes, CLASS_ABBRS, MAX_COMBO_SLOTS)
}

/** Pins BY CHARACTER NAME, with `'*'` the every-character fallback the legacy shape becomes. */
export type GearClassPins = Partial<Record<string, ClassAbbr[]>>

/**
 * PER-CHARACTER PINS (fork ask, kaltinril 2026-09-04: *"i have to keep manually changing it back
 * to SHM since i'm on a twink DRU"*). One shared pin made every character switch a hand edit; the
 * stored shape is now a map keyed by character name, and the legacy single-pin `{ classes: [...] }`
 * reads as the `'*'` fallback so nobody's standing pin is lost by upgrading. Every list still goes
 * through `sanitizeGearClasses`' own allowlist reasoning — localStorage is a file the user can edit.
 */
export function sanitizeGearClassPins(raw: unknown): GearClassPins | null {
  const o = asRecord(raw)
  if (o === null) return null
  if (Array.isArray(o.classes)) {
    const legacy = sanitizeGearClasses(raw)
    return legacy === null ? null : { '*': legacy }
  }
  const out: GearClassPins = {}
  for (const [who, list] of Object.entries(o)) {
    if (Array.isArray(list)) out[who] = sanitizeList<ClassAbbr>(list, CLASS_ABBRS, MAX_COMBO_SLOTS)
  }
  return Object.keys(out).length > 0 ? out : null
}

/**
 * THE EXALTATIONS BROWSER'S OLD MACHINE-WIDE PIN, READ ONCE AS THE `'*'` FALLBACK (2026-11-27).
 *
 * Until then the browse (and the Wish list beside it) kept ONE trio for the whole machine: a comma
 * string under `eq.planner.classes` and its provenance (`user` or `detected`) under
 * `eq.planner.classesFrom`. Both now run `useFollowingClasses` under `eq.planner.classPins`, the
 * per-character map the 2026-09-04 ask gave the Gear tab. So nobody's standing pin resets on the
 * upgrade, a PINNED old trio (including a pinned-empty one, "every class") becomes the every-
 * character `'*'` fallback; each character keeps it until it picks its own. A FOLLOWING old trio
 * was only the last detection written down, so it reads as no pin at all and detection runs live.
 *
 * Pure: the caller reads the two raw strings (gearData `useFollowingClasses`), and only while the
 * new key is still absent.
 */
export function legacyBrowseClassPins(classes: string | null, from: string | null): GearClassPins | null {
  if (from !== 'user') return null
  const list = (classes ?? '').split(',').map((t) => t.trim()).filter((t) => t !== '')
  return { '*': sanitizeList<ClassAbbr>(list, CLASS_ABBRS, MAX_COMBO_SLOTS) }
}

/**
 * What `useFollowingClasses` reads its pins through: the stored map, or, for the Exaltations key
 * only and only while that key is ABSENT (`raw` null), the old machine-wide pin. Once the new key
 * has been written the old pair is never consulted again, so a later re-pick always wins.
 */
export function readClassPins(
  key: AreaFormKey,
  raw: unknown,
  readLegacy: () => GearClassPins | null
): GearClassPins | null {
  if (raw === null && key === 'eq.planner.classPins') return readLegacy()
  return sanitizeGearClassPins(raw)
}

/** What one surface's class pick reads for one character (`useFollowingClasses`). */
export interface ClassPinRead {
  /** the classes the surface reads for: the pin, else detection */
  classes: ClassAbbr[]
  /** true while no pin applies, so detection is read live */
  following: boolean
  /** the detected classes, when pinned to a different list and detection knows any */
  offer: ClassAbbr[] | null
}

/**
 * THE RESOLUTION, PURE: the character's own pin (read under `savedName`, so an alias's older pin
 * still reads), else the `'*'` every-character fallback, else detection. A pinned EMPTY list is a
 * pin (the absent-is-not-empty rule above); `who` null reads the `'*'` entry only.
 */
export function readClassPin(pins: GearClassPins | null, who: AliasAware | null, detected: ClassAbbr[]): ClassPinRead {
  const pinned = pins === null ? null : (pins[who === null ? '*' : savedName(pins, who)] ?? pins['*'] ?? null)
  const classes = pinned ?? detected
  const offer = pinned !== null && detected.length > 0 && !sameClasses(pinned, detected) ? detected : null
  return { classes, following: pinned === null, offer }
}

/** The pins with one character's list set; `me` is the name pins are written under (`primaryName`, or `'*'`). */
export function withClassPin(pins: GearClassPins | null, me: string, next: ClassAbbr[]): GearClassPins {
  return { ...(pins ?? {}), [me]: next }
}

/**
 * The pins with this character's own list gone, so it follows detection again: the entry under its
 * primary and the one an alias saved under its own name. `who` null drops the `'*'` entry. Another
 * character's pin is kept; `null` (the key removed) when nothing is left. A `'*'` fallback still
 * applies to a named character after this, which is why the Pet Den writes no pin without a name.
 */
export function withoutClassPin(pins: GearClassPins | null, who: AliasAware | null, me: string): GearClassPins | null {
  if (pins === null) return null
  const drop = new Set(who === null ? ['*'] : [me, who.name])
  const out: GearClassPins = {}
  for (const [k, v] of Object.entries(pins)) if (!drop.has(k)) out[k] = v
  return Object.keys(out).length > 0 ? out : null
}

/**
 * THE SIMULATE-UPGRADE SLIDER — AND THE LAW THIS OVERRULES.
 *
 * THE OLD LAW (JOS-284, `gearData.useUpgradeState`): the plus-state was the ONE gear preference
 * deliberately not persisted. Its argument was that every other preference is a way of READING the
 * corpus while this one changes what the corpus SAYS — at +5 the table states numbers no item in
 * your bags has — so "a tab that silently reopened at +5 would be lying quietly, and the lie would
 * be invisible precisely because the slider is the thing you stopped looking at."
 *
 * THE OWNER OVERRULED IT ON 2026-08-13 (JOS-329): the slider is named in the list of form state
 * that must survive, alongside the filters and the sort. The ruling stands on its own, but the old
 * argument is answerable rather than merely outvoted, and it is worth writing down which premise
 * failed: **the lie was never quiet.** `UpgradeSlider` draws a permanent label stating exactly what
 * is being simulated in the item window's own words — `Tier 2  3/4  +27.5%`, the string
 * `gear-upgrade-label` and the e2e both read — and that label is on screen from the first paint of
 * every mount. A restored plus-state announces itself; it does not hide. What the old law was
 * really protecting against was state you could not see, and this control is the opposite of that.
 *
 * THE VALIDATION IS `normalizeUpgradeState`, NOT A SECOND OPINION. That function already owns the
 * only legal spelling of a state (full 0..10, fraction 0..2^full - 1, forced to 0 at both ends) and
 * is pinned by `tests/itemUpgrade.test.mts` — so a stored `{full: 99, fraction: -3}` comes back as
 * the cap with nothing banked, and a stored `{full: 3, fraction: 900}` comes back at that tier's
 * real maximum. Non-numbers fall through to base, which is the state the data is actually in.
 */
export function sanitizeUpgrade(raw: unknown): ItemUpgradeState {
  const o = asRecord(raw)
  if (o === null || typeof o.full !== 'number' || typeof o.fraction !== 'number') return ITEM_UPGRADE_BASE
  if (!Number.isFinite(o.full) || !Number.isFinite(o.fraction)) return ITEM_UPGRADE_BASE
  const state = normalizeUpgradeState({ full: o.full, fraction: o.fraction })
  // The slider's Amplified box (UpgradeSlider.tsx) is kept at any tier so it comes back ticked; it counts at +11 only.
  return o.amplified === true ? { ...state, amplified: true } : state
}

// ---- the Recommended tab (view id `plan`) ------------------------------------------------------

/** The con gate the route is read at — `PlanInputs.reach`, spelled once for the two consumers. */
export type PlanReach = PlanInputs['reach']

/**
 * THE TWO CLOSED VOCABULARIES, AS VALUES, AND WHY THEY ARE `Record`s RATHER THAN LISTS.
 *
 * Both unions live in `shared/planner/progressionPlan.ts`, which exports no runtime spelling of
 * either — so a list here would be a second copy that an eleventh role added to the fold would silently
 * leave behind, and the sanitizer would answer `balanced` for a value the plan understands
 * perfectly. `Record<GearRole, true>` is the `VIEW_LABELS` trick from `appViews.ts`: adding a member
 * to the union without naming it HERE is a type error, which is the one moment anyone would
 * remember to. The picker draws these same arrays, so the control and the validator can never offer
 * different words.
 */
// ORDER IS THE PICKER'S ORDER, because `PLAN_ROLES` is what draws it: the three broad answers
// first, then the generic DPS the stored pick already holds, then the four builds that narrow it.
// `dps` KEEPS ITS SPELLING through the 2026-08-15 widening on purpose — it is a value already in
// this machine's `eq.plan.role`, and dropping it from the vocabulary would have had the sanitizer
// silently reset the owner's own pick to `balanced`.
const PLAN_ROLE_KEYS: Record<GearRole, true> = {
  balanced: true,
  tank: true,
  healer: true,
  dps: true,
  dps1h: true,
  dps2h: true,
  dualwield: true,
  range: true,
  dd: true,
  dot: true
}
const PLAN_REACH_KEYS: Record<PlanReach, true> = { solo: true, group: true }

export const PLAN_ROLES = Object.keys(PLAN_ROLE_KEYS) as GearRole[]
export const PLAN_REACHES = Object.keys(PLAN_REACH_KEYS) as PlanReach[]

/** The stored role. `balanced` is the fold's own middle, so an unreadable value costs no opinion. */
export function sanitizePlanRole(raw: unknown): GearRole {
  return sanitizeOne<GearRole>(raw, PLAN_ROLES, 'balanced')
}

/** The stored reach. SOLO is the default because it is the ask's own words (plan §8). */
export function sanitizePlanReach(raw: unknown): PlanReach {
  return sanitizeOne<PlanReach>(raw, PLAN_REACHES, 'solo')
}

/**
 * The stored survivability dial (`roleWeights.RoleContext.survivability`), 0 "Glass cannon" to 1
 * "Wooden sword". A one-field record rather than a bare number for `sanitizeUpgrade`'s own shape
 * reason: a stray number in the store reads as garbage, never as a coincidental dial position.
 */
export interface PlanSurvivability {
  dial: number
}

/** The default leans damage by ruling — `roleWeights.SURVIVABILITY_DEFAULT` argues the number, and
 *  it is SPELLED here rather than imported because this file reads `progressionPlan` type-only (the
 *  import comment above); `tests/areaMemory.test.mts` pins the two spellings together. An
 *  unreadable value costs no NEW opinion, it re-states the shipped one. */
export const PLAN_SURVIVABILITY_BASE: PlanSurvivability = { dial: 0.3 }

export function sanitizePlanSurvivability(raw: unknown): PlanSurvivability {
  const o = asRecord(raw)
  if (o === null || typeof o.dial !== 'number' || !Number.isFinite(o.dial)) return PLAN_SURVIVABILITY_BASE
  return { dial: Math.min(1, Math.max(0, o.dial)) }
}

// ---- the Exaltations tab -----------------------------------------------------------------------

/** The three fields of `DonorFilters` that are not the search text — the browser's own form. */
export interface BrowseFormMemory {
  socket: SocketType
  slot: EquipSlot | null
  trioOnly: boolean
}

const SOCKETS: readonly SocketType[] = ['proc', 'worn', 'focus', 'click']

/**
 * The stored browse form.
 *
 * IT TAKES ITS FALLBACK RATHER THAN IMPORTING ONE, and that is deliberate: the default lives in
 * `plannerData.DEFAULT_FILTERS`, which is a React/IPC module this node-tested file must not pull in
 * at runtime. Passing it keeps ONE copy of the default (the caller's) instead of a second spelling
 * of "proc leads" drifting quietly out of step with it.
 *
 * `slot` IS THREE-VALUED and the `null` arm is load-bearing: `null` means "All slots", which is not
 * the absence of an answer but the answer most people want. A stored `null` therefore survives as
 * `null` rather than being read as "unparseable, use the default".
 */
export function sanitizeBrowseForm(raw: unknown, fallback: BrowseFormMemory): BrowseFormMemory {
  const o = asRecord(raw)
  if (o === null) return fallback
  return {
    socket: sanitizeOne<SocketType>(o.socket, SOCKETS, fallback.socket),
    slot: sanitizeSlot(o.slot, fallback.slot),
    trioOnly: sanitizeFlag(o.trioOnly, fallback.trioOnly)
  }
}

/**
 * THE ITEM NARROWING (JOS-210's picker), on the SESSION tier — and this is the one classification
 * in the whole table that is a judgement call rather than a reading of the rule, so it is argued
 * here rather than asserted.
 *
 * It is a PICK, which would make it structural; but the vocabulary is eleven thousand items and the
 * only way to reach one is to TYPE into the picker's search box, which makes the gesture a search.
 * The tie is broken by what the value IS: every other restart-tier field describes a SHAPE you gave
 * the corpus ("one-handers a Paladin can wear"), and this one names a single item you were looking
 * at. "What can go in this helm" is a question you finish, not a lens you keep — the same reason
 * the search boxes are session-scoped.
 *
 * A SESSION-TIER PICK ALSO CANNOT GO STALE, which is a real safety property rather than a
 * convenience: `slots` and `classes` here are a SNAPSHOT of what the corpus said, and `itemFits`
 * filters on them. Within one run the corpus cannot change (it is compiled-in bytes fetched once
 * per window), so the snapshot is exact. Across a restart a rescrape could have moved it, and the
 * narrowing would quietly answer for an item the DB no longer describes that way.
 */
export interface ItemFocusMemory {
  key: string
  name: string
  slots: EquipSlot[]
  classes: ClassAbbr[]
}

export function sanitizeItemFocus(raw: unknown): ItemFocusMemory | null {
  const o = asRecord(raw)
  if (o === null || typeof o.key !== 'string' || typeof o.name !== 'string') return null
  if (o.key === '' || o.name === '') return null
  return {
    key: o.key.slice(0, MAX_REMEMBERED_SEARCH),
    name: o.name.slice(0, MAX_REMEMBERED_SEARCH),
    // Both empties are legal and mean "unknown, which filters nothing" (plannerPreset.ItemFocus) —
    // so an unrecognised slot or class DROPS OUT and the narrowing widens, never errors.
    slots: sanitizeList<EquipSlot>(o.slots, EQUIP_SLOTS),
    classes: sanitizeList<ClassAbbr>(o.classes, CLASS_ABBRS)
  }
}

/**
 * WHICH EFFECT GROUPS ARE EXPANDED — the ticket's "expanded state if cheap", and it is cheap
 * exactly because it is on the session tier.
 *
 * There is no vocabulary to validate a group id against: the ids are derived from whatever axis is
 * in force (`plannerGroups`), so the only honest checks are "is it a string" and "how many". A
 * restart-tier version would have to defend against ids from a build that grouped differently;
 * within one session the axis and the corpus are the same ones that produced them, so a stored id
 * either matches a group on screen or is silently ignored by `browserRows`, which is already how an
 * expanded set behaves when the axis changes.
 */
export const MAX_REMEMBERED_GROUPS = 400

export function sanitizeOpenGroups(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const value of raw as unknown[]) {
    if (typeof value !== 'string' || value === '' || out.length >= MAX_REMEMBERED_GROUPS) continue
    if (!out.includes(value)) out.push(value)
  }
  return out
}
