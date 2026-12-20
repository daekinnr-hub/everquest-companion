// gear/gearFilter.ts — THE GEAR TABLE'S MODEL: scale, then filter, then sort (JOS-284, phase 3).
//
// THE ORDER IS THE WHOLE DESIGN, and it is not negotiable. The global plus-state selector changes
// what every row IS — a weapon's ratio improves with every tier because DMG scales and DELAY does
// not (phase 0's rule, `gearScale.ts`'s header) — so a sort that ran on BASE numbers under a `+5`
// slider would be answering a question nobody asked. Everything below reads the SCALED vector:
//
//     scaleAll(rows, state) → filterGearRows(…) → sortGearRows(…)
//
// `scaleAll` is measured at ~18 ms for the whole 6,814-row index (tests/gearIndex.test.mts prints
// it every run), which is what lets the selector be a live slider rather than an Apply button.
//
// PURE AND NODE-TESTABLE (`tests/gearFilter.test.mts`), the plannerGroups/plannerClasses precedent:
// value imports are RELATIVE, nothing here touches React, storage, IPC or the corpus. The one rule
// this file does NOT own is the ERA verdict — that lives in `plannerData.eraHides`, which reaches
// the renderer's mob-catalog inversion and cannot be imported under the node runner. So it arrives
// as an injected predicate (`GearFilterDeps.eraHidden`) rather than being restated here, which is
// also what keeps the gear table and the exaltation browser from ever disagreeing about an era.
//
// ABSENT IS NOT ZERO, AND THE SORT IS WHERE THAT NOW LIVES. `GearStats` omits a key the item never
// stated (gear.ts, law 1), so a SORT puts absent LAST in both directions — ascending by haste must
// not rank six thousand plain items above the sixty-four that state one, and descending must not
// either. `gearRatio` is `undefined` for anything that is not a weapon, so a ratio sort never ranks
// 5,000 non-weapons at zero. `gearEffectiveHp` (JOS-336) obeys the same rule from the other side: a
// row stating NEITHER HP nor STA reads `undefined`, while a row stating just one reads that one —
// silence is not a zero, and a stated number is not silence.
//
// THE NUMERIC FILTER LEFT THIS FILE ONCE AND CAME BACK BY A DIFFERENT DOOR. JOS-302 (owner ruling
// 2026-08-13, fourth ask: *drop the min-ratio and stat-at-least filters completely - sorting
// services that need without spending toolbar real estate*) deleted the toolbar's stat-threshold
// chips and `minRatio` box outright. On 2026-08-15 kaltinril (the fork) asked to be able to FILTER BY ANY
// COLUMN, which partially overrules that — and the shape of the return honours what the ruling was
// actually about, which was TOOLBAR REAL ESTATE: thresholds now ride the search box as tokens
// (`ac>=20`, `str>5`, `ratio>=1`, `bis>40` — `parseGearQuery` below), so they cost no toolbar
// control at all. They read the SCALED vector through `sortValue`, the same derivation every cell
// and every sort reads, so "ratio>=1 at +5" means at +5. A word that is not a threshold token is
// search text exactly as before, and the two compose in one box. The threshold's OLD other job —
// conjuring the stat's column — stays with the columns picker (JOS-297, gearColumns.ts).
//
// THE STRUCTURED FILTERS ARE STILL CLOSED QUESTIONS ABOUT WHO A ROW IS — its name, its slots, its
// weapon kind, its classes, its effect kind, and (2026-08-15) whether it reads as a shield — plus
// the two injected verdicts (era, ownership). Every one of them is a set membership rather than a
// number; the numbers live in the search text.

import type { ClassAbbr } from '../../../../shared/classCombo'
import type { ItemUpgradeState } from '../../../../shared/itemUpgrade'
import { GEAR_STAT_KEYS, type GearRow, type GearStatKey } from '../../../../shared/planner/gear'
import {
  gearBisValue,
  gearEffectiveDamage,
  gearEffectiveHp,
  gearRatio,
  scaleGearRow,
  type GearDerivedOpts
} from '../../../../shared/planner/gearScale'
import { tierScore } from '../../../../shared/planner/tierWeights'
import { statsWithWorn } from '../../../../shared/planner/wornEffect'
import { WEAPON_PICKS, weaponPicksMatch, type WeaponPick } from '../../../../shared/planner/weaponType'
import { isShieldLike } from '../../../../shared/planner/shield'
import { deityFits } from '../../../../shared/planner/deity'
import { benefitsClasses } from '../../../../shared/planner/usability'
import { skillModPercent } from '../../../../shared/planner/skillMod'
import type { EquipSlot, SocketType } from '../../../../shared/planner/types'
import type { ZoneShort } from '../../../../shared/maps'
import { gearZoneOf } from './gearZones'
import { correctWords, wordCounts } from '../../../../shared/fuzzy'

// ---- the filter model ---------------------------------------------------------------------

/**
 * The effect filter, in the DONOR vocabulary (`SocketType`) plus the two answers a socket cannot
 * give. `any` does not filter; `has` is "states any effect line at all", which is the question a
 * player asks before they know which kind they want.
 */
export type EffectFilter = 'any' | 'has' | SocketType

/**
 * Everything the table filters on, combinable — every field is ANDed, and each is INERT at its
 * empty value (`''`, `[]`, `'any'`, `false`). That is what makes "a slot, and a weapon kind, and a
 * class combo, and an effect kind, and an era" one object rather than five modes.
 *
 * THE LIST-VALUED FIELDS ARE UNIONS INSIDE AND AN AND BETWEEN (JOS-302). `slots` and `weaponTypes`
 * each keep a row that matches ANY of their entries, and the two narrowings then AND with each
 * other and with everything else — "a PRIMARY or SECONDARY, that is a one-hander, that a Paladin
 * can wear" is one question, not three modes.
 */
export interface GearFilters {
  /**
   * The DEFERRED search text (the standing search law — the view owns the `useDeferredValue`).
   * Since 2026-08-15 it carries the numeric filter too: threshold tokens (`ac>=20`) are lifted out
   * by `parseGearQuery` and the rest matches the search key as it always did.
   */
  text: string
  /**
   * The equip slots asked for. `[]` = every slot; several = the UNION (JOS-302, the owner's second
   * ask: *multiple slots can be chosen at once, e.g. PRIMARY + SECONDARY*). A row occupies several
   * slots of its own, so the test is "do the two lists intersect", never "is this THE slot".
   */
  slots: EquipSlot[]
  /**
   * THE CLASS COMBO THE TABLE IS READING FOR — AND ON THIS SURFACE IT NARROWS THE CORPUS
   * (owner ruling 2026-08-13, JOS-302, verbatim: *gear that does not match the class filter is
   * tagged with an off-filter chip instead of being filtered out - obviously wrong, it should just
   * be removed*).
   *
   * That OVERRULES the V2 "a filter and never a rule" law FOR THE GEAR SEARCH TABLE, and only for
   * it. The rest of V2 stands and is untouched: the planner build pane still CHIPS a donor whose
   * class list has drifted out of the plan's trio (`PlannerChips.MismatchChip`, drawn by PlanCell
   * and FarmList), because there the row is work you already planned and removing it would delete
   * a decision. Here the row is a candidate you have not chosen yet, and a candidate your character
   * cannot equip is not a candidate.
   *
   * TWO EMPTIES ARE STILL UNKNOWNS, and neither is a mismatch (`classMismatch`): an empty filter
   * asks for no class filter at all, and a page that stated NO class list is KEPT — silence is not
   * a refusal (law 1).
   */
  classes: ClassAbbr[]
  /**
   * Weapon skills, the categories that union several of them (JOS-302, the owner's third ask), and
   * — since 2026-08-15, a fork decision (kaltinril) — `'shield'` as one more pick in the same dropdown: a
   * shield is a kind of held item, so it lives beside the weapon kinds rather than as its own
   * toggle. `[]` = every kind, non-weapons included; anything picked keeps only rows matching ANY
   * pick — the skill fold for weapon picks (`shared/planner/weaponType.ts`), `isShieldLike` for the
   * shield pick, ORed inside the one control exactly as the categories already union.
   */
  weaponTypes: GearWeaponPick[]
  /**
   * The zones asked for, as map stems (fork decision, kaltinril 2026-09-26). `[]` = every zone, rows
   * that state no source included; several = the UNION, the slot picker's rule. A row drops in
   * several zones of its own, so the test is an intersection — and it is made on the ZONE a
   * spelling resolves to, never on the spelling (gearZones.ts holds the measurement).
   */
  zones: ZoneShort[]
  effect: EffectFilter
  /** hide rows the era join places outside the current expansion */
  eraOnly: boolean
  /**
   * LEAVE WORN HASTE OUT OF THE DERIVED SCORES (fork decision, kaltinril 2026-08-15): haste items do not stack
   * in this game, so for a player who already wears one, a second haste item's EFF DMG credit is a
   * lie. When true, `sortValue` computes EFF DMG and BIS with the HASTE term dropped — the HASTE
   * column itself still shows the stated number, because the item does state it (law 1).
   */
  ignoreHaste: boolean
  /**
   * THE OWNER'S CHECKBOX (JOS-285): keep only what this character owns or has looted.
   *
   * "Or looted" is not a softening — it is the second witness. The dump is one instant and the log
   * is a history, and an item you looted last week and put in a bag the dump does not cover is
   * still an item you have handled. `gearOwnership.ts` decides what qualifies (a wearable copy, an
   * exaltation made from one, or a loot line); this flag only says whether to apply it.
   */
  ownedOnly: boolean
  /**
   * APPLY THE CHARACTER'S DEITY (owner, 2026-12-15: "we need to make sure nothing is ever hidden if we don't have a
   * filter to bring it back"). ON by default; it narrows only while the deity is known (`GearFilterDeps.deity`), and
   * the toolbar's "Deity: X" chip shows it and switches it off. The count line says how many it hides.
   */
  deityOn: boolean
}

export const DEFAULT_GEAR_FILTERS: GearFilters = {
  text: '',
  slots: [],
  // EMPTY, and it stays empty until something says otherwise — but note that the VIEW merges the
  // detected class combo into this field (`useGearClasses`), so an untouched Gear tab opens reading
  // for the character the app believes you are running. Since JOS-302 that is a NARROWING rather
  // than a decoration, which is why `GearView.emptyText` names the class picks when they are the
  // reason the table is empty, and why the picker's own chips sit in the toolbar saying so.
  classes: [],
  weaponTypes: [],
  zones: [],
  effect: 'any',
  // ON by default — the same argument the exaltation browser's era toggle carries: more than half
  // the corpus drops in expansions this server has not opened, and a plan built on them is a wish
  // list. `plannerData.eraHides` is the one verdict; this flag only says whether to apply it.
  eraOnly: true,
  // OFF by default: the first haste item IS a real upgrade, so the score credits haste until the
  // player says they already have one.
  ignoreHaste: false,
  // OFF by default, and that is the search-first ruling again: the tab opens on the CORPUS, which
  // is the question a planner asks first ("what is out there"). "What do I already have" is the
  // second question and it is one click away.
  ownedOnly: false,
  // ON by default: an item your god forbids is not a candidate. The chip that says so is always drawn while it narrows.
  deityOn: true
}

/**
 * DOES THIS ROW READ AS A SHIELD? (fork decision, kaltinril 2026-08-15: *filter by shields
 * specifically*.) The rule lives in `shared/planner/shield.ts` since 2026-08-25, because the gear
 * INDEX answers it at build now (`GearRow.shield`) and main cannot import this file; it is
 * re-exported here so the filter's own test path and the Weapon-type pick below read one rule.
 */
export { isShieldLike }

/**
 * The Weapon type control's pick vocabulary ON THIS SURFACE: the shared weapon picks, plus
 * `'shield'` (fork decision, kaltinril 2026-08-15 — a shield belongs in the held-kind dropdown, not its own
 * toggle). It is a GEAR type rather than a widening of `WeaponPick` because the shared fold cannot
 * answer it: a shield is read off the slot and the name (`isShieldLike`), not off a `Skill:` line —
 * the corpus states `SHIELD` as a skill on exactly ONE page (weaponType.ts's census, point 4).
 */
export type GearWeaponPick = WeaponPick | 'shield'

/**
 * The whole pick vocabulary, stated ONCE beside the type it enumerates: the dropdown's options
 * (GearFilterBar) and the sanitizer's allowlist (areaMemory) both read this list, so a future pick
 * cannot be offered by one and silently dropped on load by the other.
 */
export const GEAR_WEAPON_PICKS: readonly GearWeaponPick[] = [...WEAPON_PICKS, 'shield']

/** Does the row match ANY pick — the control's union, with the shield pick answered its own way. */
export function matchesHeldKind(row: GearRow, picks: readonly GearWeaponPick[]): boolean {
  if (picks.length === 0) return true
  const weapon = picks.filter((p): p is WeaponPick => p !== 'shield')
  if (weapon.length > 0 && weaponPicksMatch(row.skill, weapon)) return true
  return picks.includes('shield') && isShieldLike(row)
}

/** What the pure model cannot answer for itself — see the header. */
export interface GearFilterDeps {
  /** `plannerData.eraHides(row, true)`, injected. Default: nothing is ever hidden by era. */
  eraHidden?: (row: GearRow) => boolean
  /** `plannerData.leftOutHere` for the tab's Era menu, injected. Absent while every release is ticked. */
  leftOut?: (row: GearRow) => boolean
  /**
   * Does this character own or have they looted this row (`gearOwnership.ts`)? Injected for the
   * same reason `eraHidden` is: the answer comes from a live dump and the loot module, neither of
   * which a pure filter may reach.
   *
   * DEFAULT: NOTHING QUALIFIES — so a caller that turns `ownedOnly` on without supplying an
   * answer gets an EMPTY table rather than a filter that silently did nothing. An empty table is
   * visible and the view names the toggle responsible for it (the JOS-67 law); a no-op filter is
   * a control that lies about being on.
   */
  ownedOrLooted?: (row: GearRow) => boolean
  /**
   * The haste percentage this character already WEARS (`gearOwnership.equippedHaste`, off the
   * dump's equipped rows — fork ruling, kaltinril 2026-08-25). The derived scores credit an item's
   * haste only above it, and a threshold (`eff>40`) must read the same number the cells and the
   * sort do, so it rides here beside the other two facts the dump supplies. Absent is 0: nothing
   * worn, the first haste item a real upgrade.
   */
  ownedHaste?: number
  /**
   * The character's FOLDED deity key (`useDeity`): a row naming deities this one is not among is out, as on Plan and
   * Best in slot (`deity.deityFits`). Null or absent is unknown and keeps every row.
   */
  deity?: string | null
  /** the Best in slot board BEST reads (`useTierScoring`); absent = the old balanced score */
  tier?: GearDerivedOpts['tier']
}

// ---- the search text, parsed (the 2026-08-15 numeric-filter return — see the header) --------

export interface StatThreshold {
  key: GearSortKey
  op: '>=' | '<=' | '>' | '<' | '='
  value: number
}

/** The search box's text, split into its two jobs: words to match, and numbers to reach. */
export interface GearQuery {
  /** what is left after the threshold tokens are lifted out: each contiguous RUN of words is one
   *  substring to match (a lone run is the whole text, as before), so a threshold typed between
   *  words never fuses the words around it into a phrase nothing spells */
  needles: string[]
  thresholds: StatThreshold[]
}

/**
 * Every spelling a threshold token may name a key by: the key itself and its underscore-free
 * fold (`sv_magic` and `svmagic`), case-insensitive, plus the derived keys — a threshold may ask
 * for a ratio, an effective HP, the damage score or the BIS score exactly as it asks for a stat.
 */
const THRESHOLD_KEYS: ReadonlyMap<string, GearSortKey> = new Map([
  ...(['RATIO', 'EFF_HP', 'EFF_DMG', 'BIS', 'SKILL_MOD', ...GEAR_STAT_KEYS] as const).flatMap(
    (key): [string, GearSortKey][] => [
      [key.toLowerCase(), key],
      [key.toLowerCase().replace(/_/g, ''), key]
    ]
  ),
  // The column's DISPLAYED word (columnLabel spells `BIS` as `BEST` — fork decision (kaltinril, 2026-08-15)), so
  // the token a reader types off the header they can see is a real spelling too.
  ['best', 'BIS']
])

/** `key op number`, NO SPACES — `ac>=20`, `str>5`, `weight<2.5`. The search hint states the shape. */
const THRESHOLD_TOKEN = /^([a-z_]+)(>=|<=|>|<|=)(-?\d+(?:\.\d+)?)$/

/**
 * Split the search text into words and thresholds. A token that LOOKS like a threshold but names
 * no known key stays a WORD — `foo>=3` searches for the string `foo>=3` rather than silently
 * filtering on nothing, so a typo shows an empty table with the typo visible in the box.
 */
export function parseGearQuery(text: string): GearQuery {
  const thresholds: StatThreshold[] = []
  const needles: string[] = []
  let run: string[] = []
  const flush = (): void => {
    if (run.length > 0) {
      needles.push(run.join(' '))
      run = []
    }
  }
  for (const token of queryTokens(text)) {
    const t = thresholdOf(token)
    if (t !== undefined) {
      thresholds.push(t)
      flush()
    } else {
      run.push(token)
    }
  }
  flush()
  return { needles, thresholds }
}

/** The search text's tokens, lowercased, blanks dropped. */
function queryTokens(text: string): string[] {
  return text.trim().toLowerCase().split(/\s+/).filter((t) => t !== '')
}

/** A token as a threshold, or `undefined` when it is a word (a known key is what makes it one). */
function thresholdOf(token: string): StatThreshold | undefined {
  const m = THRESHOLD_TOKEN.exec(token)
  const key = m === null ? undefined : THRESHOLD_KEYS.get(m[1])
  return m === null || key === undefined ? undefined : { key, op: m[2] as StatThreshold['op'], value: Number(m[3]) }
}

/**
 * THE TYPO-FORGIVING SEARCH (owner, 2026-12-08: "sure, with a 'searched for <> instead'"): the
 * search text with its misspelt words swapped for the nearest word of an item NAME (`vocab`, from
 * `wordCounts` over the names), thresholds kept as typed, or `null` when no word changed. A word
 * `known` already matches (it is in some row's search key: a zone, a mob, a slot) is never
 * changed. The view asks only when the typed text matched nothing, so exact results always win.
 */
export function correctedGearText(text: string, vocab: ReadonlyMap<string, number>, known: (word: string) => boolean): string | null {
  const tokens = queryTokens(text)
  const wordAt = tokens.flatMap((t, i) => (thresholdOf(t) === undefined ? [i] : []))
  const fixed = correctWords(
    wordAt.map((i) => tokens[i]),
    vocab,
    known
  )
  if (fixed === null) return null
  const out = [...tokens]
  wordAt.forEach((at, n) => (out[at] = fixed[n]))
  return out.join(' ')
}

// ONE-ENTRY CACHE, not a memo library: the filter asks the same question 6,814 times per keystroke
// and the text only changes between keystrokes. Pure in effect — same text, same answer. Exported
// for the view's per-render reads (the haste-chip gate), which want the cache for the same reason.
let lastQueryText: string | null = null
let lastQuery: GearQuery = { needles: [], thresholds: [] }
export function queryOf(text: string): GearQuery {
  if (text !== lastQueryText) {
    lastQueryText = text
    lastQuery = parseGearQuery(text)
  }
  return lastQuery
}

/**
 * Does the row's number reach the threshold? Reads `sortValue`, so a threshold on a derived key
 * and a threshold on a vector key are the same code path — and reads the SCALED vector, because
 * the pipeline filters after it scales. ABSENT FAILS EVERY OPERATOR, `<` included: an item that
 * states no HASTE line is not an item with less than 41% haste, it is an item that said nothing
 * (law 1), and a filter question about a number it never stated has no yes in it.
 */
function meetsThreshold(row: GearRow, t: StatThreshold, opts: GearDerivedOpts): boolean {
  const v = sortValue(row, t.key, opts)
  if (v === undefined) return false
  if (t.op === '>=') return v >= t.value
  if (t.op === '<=') return v <= t.value
  if (t.op === '>') return v > t.value
  if (t.op === '<') return v < t.value
  return v === t.value
}

// ONE-ENTRY CACHE, the `queryOf` shape: the filter asks per row, the inputs change per click. The
// IDENTITY is stable while the filters are, which is also what lets React trees depend on it.
let lastOptsHaste: boolean | null = null
let lastOptsOwned: number | null = null
let lastOptsClasses: readonly ClassAbbr[] | null = null
let lastOptsTier: GearDerivedOpts['tier'] | null = null
let lastOpts: GearDerivedOpts = {}

/**
 * The derived-score knobs a filter object implies: the haste knob, WHO is asking (the class picks —
 * the role model's class gate reads them so a casting stat nobody picked can use scores nothing),
 * and — since 2026-08-25 — the haste this character already WEARS (`ownedHaste`, 0 when nothing
 * equipped states one), which the scores credit an item's haste only above. The view reads it off
 * the ownership join (`gearOwnership.equippedHaste`); the pure callers pass nothing and get the
 * class-blind, nothing-worn reading. Since 2026-11-24 also the Best in slot board BEST reads (`tier`).
 */
export function derivedOpts(filters: Pick<GearFilters, 'ignoreHaste' | 'classes'>, ownedHaste = 0, tier?: GearDerivedOpts['tier']): GearDerivedOpts {
  if (filters.ignoreHaste !== lastOptsHaste || filters.classes !== lastOptsClasses || ownedHaste !== lastOptsOwned || tier !== lastOptsTier) {
    lastOptsHaste = filters.ignoreHaste
    lastOptsOwned = ownedHaste
    lastOptsClasses = filters.classes
    lastOptsTier = tier
    lastOpts = {}
    if (filters.ignoreHaste) lastOpts.ignoreHaste = true
    if (ownedHaste > 0) lastOpts.ownedHaste = ownedHaste
    if (filters.classes.length > 0) lastOpts.classes = filters.classes
    if (tier !== undefined) lastOpts.tier = tier
  }
  return lastOpts
}

/**
 * BEST: the player's tier board when one is handed in (slot-free, so a weapon's ratio counts; haste
 * by the worn-haste rule, and the Ignore haste chip drops it), else the old balanced score.
 */
function bestValue(row: GearRow, opts: GearDerivedOpts): number | undefined {
  // The worn effect's stats count like the item's own (owner, 2026-12-14; `wornEffect.ts`).
  if (opts.tier === undefined) return gearBisValue(statsWithWorn(row), opts, row.skill)
  const ownedHaste = opts.ignoreHaste === true ? Number.POSITIVE_INFINITY : opts.ownedHaste
  const v = tierScore(row, { model: opts.tier.model, setup: opts.tier.setup, classes: opts.classes, ownedHaste })
  return v === 0 ? undefined : v
}

// ---- the predicates ------------------------------------------------------------------------

/**
 * R2's class half, three-valued — the SAME rule `plannerData.classFit` reads, restated here in the
 * one direction this table needs. Both empties are unknowns and neither is a mismatch: an empty
 * filter asks for no filter, and a page that stated no class list stayed silent (law 1).
 *
 * SINCE JOS-302 THIS IS WHAT REMOVES A ROW rather than what chips one — see `GearFilters.classes`.
 * The three-valued shape is unchanged and is the reason the change is safe to make: the only rows
 * it can remove are rows that STATED a class list and stated one that excludes every class asked
 * for. A page the wiki left silent about is never removed by a guess.
 */
export function classMismatch(rowClasses: readonly ClassAbbr[], filter: readonly ClassAbbr[]): boolean {
  if (rowClasses.length === 0 || filter.length === 0) return false
  return !rowClasses.some((c) => filter.includes(c))
}

/**
 * WEARABLE BUT USELESS TO THESE CLASSES (owner, 2026-10-27: "if they didn't select ALL for the
 * classes, an ALL item that doesn't BENEFIT them is useless for them"). Every instrument states
 * ALL, so the class half above keeps an Unfinished Brass Trumpet for a Warrior; its one line is a
 * bard focus. A row goes only when ALL of it is beyond doubt: classes are chosen, it states at
 * least one effect, every effect is proven to help none of them (`usability.benefitsClasses`, the
 * Character tab's own rule), and it states no number but its weight and no weapon skill. Any stat,
 * save or weapon block is a benefit, and keeps it.
 */
export function benefitMismatch(row: GearRow, filter: readonly ClassAbbr[]): boolean {
  if (filter.length === 0 || row.effects.length === 0 || row.skill !== undefined) return false
  if (row.effects.some((e) => benefitsClasses(e.benefit, filter))) return false
  return Object.entries(row.stats).every(([k, v]) => k === 'WEIGHT' || v === undefined)
}

/**
 * Does this row sit in ANY of the slots asked for? Empty asks for no slot filter (JOS-302).
 *
 * Two lists meet here — the slots the item can occupy and the slots the player asked about — so the
 * question is an intersection, and a two-handed sword that the corpus places in PRIMARY answers
 * "PRIMARY or SECONDARY" the same way a dagger does.
 */
export function slotMatches(row: GearRow, slots: readonly EquipSlot[]): boolean {
  if (slots.length === 0) return true
  return slots.some((s) => row.slots.includes(s))
}

/**
 * Does this row drop in ANY of the zones asked for? Empty asks for no zone filter.
 *
 * A ROW THAT STATES NO SOURCE FAILS EVERY PICK, the threshold's rule for an absent number: an item
 * nobody has placed is not an item that drops in Unrest, and a zone question about it has no yes
 * in it (law 1). So does a row whose only zones are spellings the table refuses.
 */
export function zoneMatches(row: Pick<GearRow, 'dropZones'>, zones: readonly ZoneShort[]): boolean {
  if (zones.length === 0) return true
  return (row.dropZones ?? []).some((spelling) => {
    const stem = gearZoneOf(spelling)
    return stem !== null && zones.includes(stem)
  })
}

/**
 * Does this row state an effect of the kind asked for - one that can help the chosen classes? A
 * bard focus is not a focus to a Warrior (`benefitMismatch`); with no class chosen, any counts.
 */
export function effectMatches(row: GearRow, effect: EffectFilter, classes: readonly ClassAbbr[] = []): boolean {
  if (effect === 'any') return true
  return row.effects.some((e) => (effect === 'has' || e.socket === effect) && benefitsClasses(e.benefit, classes))
}

/**
 * WHO THIS ROW IS — the local half of the filter: the search words, the thresholds those words
 * carried (2026-08-15 — see the header), the slots, the kind of weapon, the zones it drops in
 * (2026-09-26), the class combo and the effect kind.
 *
 * Everything ANDs, and everything is inert while empty — see `GearFilters`. Two are UNIONS inside
 * (slots, weapon types), which is the JOS-302 shape: several answers to one question, ANDed against
 * the answers to the others.
 *
 * THE THRESHOLDS ARE THE ONE PART THAT READS THE SCALED VECTOR — the pipeline scales before it
 * filters, so `ratio>=1` under a +5 slider keeps the weapons that reach 1.0 AT +5, which is the
 * question the token exists to ask. The word half still never reads a number.
 */
function matchesIdentity(row: GearRow, filters: GearFilters, deps: GearFilterDeps): boolean {
  const query = queryOf(filters.text)
  if (!query.needles.every((n) => row.searchKey.includes(n))) return false
  const opts = derivedOpts(filters, deps.ownedHaste, deps.tier)
  if (!query.thresholds.every((t) => meetsThreshold(row, t, opts))) return false
  if (!slotMatches(row, filters.slots)) return false
  if (!matchesHeldKind(row, filters.weaponTypes)) return false
  if (!zoneMatches(row, filters.zones)) return false
  if (!effectMatches(row, filters.effect, filters.classes)) return false
  if (filters.deityOn && !deityFits(row.deities ?? [], deps.deity ?? null)) return false
  return !classMismatch(row.classes, filters.classes) && !benefitMismatch(row, filters.classes)
}

/**
 * The whole filter for one row — the local predicates above, ANDed, and the two injected verdicts.
 *
 * The two injected ones are LAST on purpose: both reach data outside this module (the mob-catalog
 * inversion, a parsed dump), and a row rejected by a cheap local predicate never pays for them.
 */
export function matchesGear(row: GearRow, filters: GearFilters, deps: GearFilterDeps = {}): boolean {
  if (!matchesIdentity(row, filters, deps)) return false
  if (filters.ownedOnly && !(deps.ownedOrLooted?.(row) ?? false)) return false
  if (deps.leftOut?.(row) === true) return false
  return !(filters.eraOnly && (deps.eraHidden?.(row) ?? false))
}

/** The filtered rows, in the input's order — SORTING is the next stage's job, never this one's. */
export function filterGearRows<T extends GearRow>(
  rows: readonly T[],
  filters: GearFilters,
  deps: GearFilterDeps = {}
): T[] {
  return rows.filter((r) => matchesGear(r, filters, deps))
}

/**
 * HOW MANY OF YOUR OWN ITEMS THE ERA MENU ALONE KEEPS OFF THE LIST (owner, 2026-12-14: "just say N items hidden
 * by filters or something"). Since the same day an unticked release hides a held or looted copy too, so a
 * player's own item can leave the table without a word. Counted: rows you own or looted that the Era menu
 * leaves out and every other filter would list. 0 while the menu leaves nothing out or ownership is unknown.
 * Only your own rows are matched against the other filters, so the cost is one ownership pass over the index.
 */
export function ownedHiddenByEra(rows: readonly GearRow[], filters: GearFilters, deps: GearFilterDeps): number {
  const { leftOut, ownedOrLooted } = deps
  if (leftOut === undefined || ownedOrLooted === undefined) return 0
  const noMenu: GearFilterDeps = { ...deps, leftOut: undefined }
  let n = 0
  for (const r of rows) if (ownedOrLooted(r) && leftOut(r) && matchesGear(r, filters, noMenu)) n++
  return n
}

/**
 * HOW MANY ROWS THE DEITY RULE ALONE KEEPS OFF THE LIST (owner, 2026-12-15: nothing is hidden without a control to
 * bring it back). Counted: rows naming deities this character does not follow that every other filter would list.
 * 0 while the rule is off or the deity unknown. Only deity-restricted rows (a few hundred) pay the full match.
 */
export function hiddenByDeity(rows: readonly GearRow[], filters: GearFilters, deps: GearFilterDeps): number {
  const deity = deps.deity ?? null
  if (!filters.deityOn || deity === null) return 0
  const off: GearFilters = { ...filters, deityOn: false }
  let n = 0
  for (const r of rows) if (!deityFits(r.deities ?? [], deity) && matchesGear(r, off, deps)) n++
  return n
}

/** The rows the typo-forgiving search found, and the text it searched for instead. */
export interface GearSearchFix<T extends GearRow> {
  /** the text as typed, trimmed */
  typed: string
  /** the corrected text the rows match */
  text: string
  rows: T[]
}

/** Item-name words → how many names hold them, once per row array (the index changes per data load). */
const NAME_WORDS = new WeakMap<readonly GearRow[], Map<string, number>>()
function nameWords(rows: readonly GearRow[]): Map<string, number> {
  let words = NAME_WORDS.get(rows)
  if (words === undefined) {
    words = wordCounts(rows.map((r) => r.name))
    NAME_WORDS.set(rows, words)
  }
  return words
}

/**
 * The rows under the same filters with the search's misspelt words corrected (`correctedGearText`),
 * or `null` when the text has no words, nothing was corrected, or the corrected text matches
 * nothing either. The caller asks only when the typed text matched nothing: exact results win.
 */
export function gearSearchFix<T extends GearRow>(rows: readonly T[], filters: GearFilters, deps: GearFilterDeps = {}): GearSearchFix<T> | null {
  if (queryOf(filters.text).needles.length === 0) return null
  const text = correctedGearText(filters.text, nameWords(rows), (w) => rows.some((r) => r.searchKey.includes(w)))
  if (text === null) return null
  const hit = filterGearRows(rows, { ...filters, text }, deps)
  return hit.length > 0 ? { typed: filters.text.trim(), text, rows: hit } : null
}

// ---- the sort ------------------------------------------------------------------------------

/**
 * Any numeric column, plus the DERIVED ones. `RATIO` is `gearRatio` (never a second opinion on
 * DMG/DELAY), `EFF_HP` is `gearEffectiveHp` (JOS-336 — raw HP plus raw STA, likewise never a second
 * opinion), and `name` is the only non-numeric axis.
 *
 * A DERIVED KEY IS NOT A VECTOR KEY, and the union says so: `GearStats` has no `EFF_HP` field and
 * never will. Nothing indexes it, nothing scales it, and nothing stores it — it is computed from the
 * vector at the moment somebody asks, which is exactly why the plus-state moves it for free.
 *
 * `SKILL_MOD` (owner, 2026-11-20) reads the row's `skillMods`, not the vector: its number is the
 * largest percent the item states, and its cell is words (`gearColumns.gearCellText`).
 */
export type GearSortKey = 'name' | GearDropSortKey | GearListSortKey | 'RATIO' | 'EFF_HP' | 'EFF_DMG' | 'BIS' | 'SKILL_MOD' | GearStatKey

/** The identity columns between Item and the numbers, sortable since 2026-12-03 (owner: every column sorts). */
export type GearListSortKey = 'wish' | 'source' | 'slot' | 'classes' | 'owned'

/** Every column but Item that is no stat: what the Columns picker hides by name (gearColumns.HIDEABLE_COLUMNS). */
export type GearHideableKey = GearListSortKey | GearDropSortKey

export function isListSortKey(key: GearSortKey): key is GearListSortKey {
  return key === 'wish' || key === 'source' || key === 'slot' || key === 'classes' || key === 'owned'
}

/** Sixteen classes is `Class: ALL`, and sixteen chips would be the widest cell in the table. */
export function classesCellText(classes: readonly string[]): string {
  if (classes.length === 0) return ''
  if (classes.length >= 16) return 'ALL'
  return classes.join(' ')
}

/** What the Wish list and Owned columns sort by, which the rows do not carry: the host's own answers. */
export interface GearSortMarks {
  wished?: ReadonlySet<string>
  /** the Owned cell's text for a row, '' when it shows nothing */
  ownedText?: (row: GearRow) => string
}

/**
 * The drop trio's own axes (fork decision, kaltinril 2026-08-18: *I'd be in a zone like Unrest and want to see
 * all gear in there* — the word filter answers that, and the sort is how the answer reads as a
 * roster). Named by the trio's COLUMN ids (gearColumnIds), so the stored widths, the `data-col`
 * handles and the sort key are one vocabulary.
 */
export type GearDropSortKey = 'zone' | 'zoneLevel' | 'mob'

export function isDropSortKey(key: GearSortKey): key is GearDropSortKey {
  return key === 'zone' || key === 'zoneLevel' || key === 'mob'
}

/**
 * What the drop sorts read. Optional on purpose: `sortGearRows` stays callable on a bare
 * `GearRow` (the planner's rows carry no drop columns), where a drop sort simply files
 * everything as unstated. `GearViewRow` carries all three.
 */
interface DropSortFields {
  dropZones?: readonly string[]
  dropMobs?: readonly string[]
  dropLevels?: readonly string[]
}

export interface GearSort {
  key: GearSortKey
  dir: 'asc' | 'desc'
}

/** The table opens on the highest AC — a ranking, so the first screen says something. */
export const DEFAULT_GEAR_SORT: GearSort = { key: 'AC', dir: 'desc' }

/**
 * The number a sort reads, or `undefined` when the row states none (which sorts LAST, both ways).
 *
 * THE DERIVED ARMS COME FIRST AND EACH DELEGATES. `gearRatio` and `gearEffectiveHp` both live in
 * `shared/planner/gearScale.ts` beside the scaler, so the cell the table DRAWS and the number the
 * sort RANKS by are one function call rather than two agreeing implementations — which is the
 * property that lets `GearTable` render every column with `statText(sortValue(row, key), key)` and
 * never learn that two of the keys are not vector fields.
 */
export function sortValue(row: GearRow, key: GearSortKey, opts: GearDerivedOpts = {}): number | undefined {
  if (key === 'name' || isDropSortKey(key) || isListSortKey(key)) return undefined
  if (key === 'RATIO') return gearRatio(row.stats)
  if (key === 'EFF_HP') return gearEffectiveHp(row.stats)
  if (key === 'EFF_DMG') return gearEffectiveDamage(row.stats, opts, row.skill)
  if (key === 'BIS') return bestValue(row, opts)
  if (key === 'SKILL_MOD') return skillModPercent(row.skillMods)
  return row.stats[key]
}

/**
 * Does this key READ the derived-score knobs — is it one of the two arms above that take `opts`?
 * Exported so the view's "is anything on screen reading the scores" question (the Ignore-haste
 * chip's honest-hide gate) states the set HERE, beside the dispatch that makes it true, instead of
 * restating the two keys as literals a third arm would silently miss.
 */
export function readsDerivedOpts(key: GearSortKey): boolean {
  return key === 'EFF_DMG' || key === 'BIS'
}

/**
 * A new, sorted array — never a mutation of the caller's, because the filtered array is a memo
 * another render still holds.
 *
 * NAME IS THE TIEBREAK EVERYWHERE, so the order is TOTAL: four hundred rows sharing `AC 20` would
 * otherwise re-shuffle on every re-sort (`Array.prototype.sort` is stable, but the array reaching
 * it is a fresh filter each time), and a windowed list whose rows swap under the scrollbar is the
 * bug that looks like a rendering fault.
 *
 * THE VALUE IS COMPUTED ONCE PER ROW, NEVER PER COMPARISON. A vector key is a field read, but the
 * derived keys are not: BIS walks the whole stat vector (gearScale.ts), and a comparator that
 * called it n·log n times paid ~25 evaluations per row per keystroke on the 6,814-row corpus.
 * Decorating first makes every key one evaluation per row, and the comparator a number compare.
 */
export function sortGearRows<T extends GearRow & DropSortFields>(
  rows: readonly T[],
  sort: GearSort,
  opts: GearDerivedOpts = {},
  marks: GearSortMarks = {}
): T[] {
  const sign = sort.dir === 'asc' ? 1 : -1
  if (sort.key === 'name') return [...rows].sort((a, b) => sign * a.name.localeCompare(b.name))
  if (sort.key === 'zone' || sort.key === 'mob') return sortByText(rows, (r) => (sort.key === 'zone' ? r.dropZones?.[0] : r.dropMobs?.[0]), sign)
  if (sort.key === 'source') return sortByText(rows, (r) => r.source, sign)
  if (sort.key === 'slot') return sortByText(rows, (r) => r.slots.join(' '), sign)
  if (sort.key === 'classes') return sortByText(rows, (r) => classesCellText(r.classes), sign)
  if (sort.key === 'owned') return sortByText(rows, (r) => marks.ownedText?.(r), sign)
  if (sort.key === 'wish') return sortGearRowsBy(rows, (r) => (marks.wished?.has(r.key) === true ? 1 : 0), sign)
  // `zoneLevel` decorates like the numeric keys — the value is just read from the trio, not the
  // vector — so the once-per-row rule and the unstated-sorts-last rule hold without restatement.
  return sortGearRowsBy(rows, (row) => (sort.key === 'zoneLevel' ? dropLevelMin(row) : sortValue(row, sort.key, opts)), sign)
}

/** Decorated once per row (the rule above): unstated last both ways, the name settling ties. */
function sortGearRowsBy<T extends GearRow>(rows: readonly T[], valueOf: (row: T) => number | undefined, sign: number): T[] {
  const decorated = rows.map((row) => ({ row, value: valueOf(row) }))
  decorated.sort(({ row: a, value: av }, { row: b, value: bv }) => {
    if (av === undefined || bv === undefined) {
      if (av === bv) return a.name.localeCompare(b.name)
      return av === undefined ? 1 : -1
    }
    return av === bv ? a.name.localeCompare(b.name) : sign * (av - bv)
  })
  return decorated.map(({ row }) => row)
}

/**
 * The TEXT axes: the two of the trio by the FIRST entry — the name the cell actually shows (the rest
 * live on hover, and ranking by an invisible value would make the order look broken) — and the
 * Slot, Classes and Owned cells by their text. A row with nothing stated sorts last both ways, the
 * same rule the numeric path applies to `undefined`.
 */
function sortByText<T extends GearRow>(rows: readonly T[], textOf: (row: T) => string | undefined, sign: number): T[] {
  const decorated = rows.map((row) => {
    const v = textOf(row)
    return { row, value: v === '' ? undefined : v }
  })
  decorated.sort(({ row: a, value: av }, { row: b, value: bv }) => {
    if (av === undefined || bv === undefined) {
      if (av === bv) return a.name.localeCompare(b.name)
      return av === undefined ? 1 : -1
    }
    return av === bv ? a.name.localeCompare(b.name) : sign * av.localeCompare(bv)
  })
  return decorated.map(({ row }) => row)
}

/**
 * The first stated drop level's LOW end — "36-40" ranks as 36, "~53" as 53. The level cell shows
 * the FIRST mob's text verbatim, so the rank reads off the same mob; a range ranks by where it
 * starts because "gear you could start camping at your level" is the question a level sort asks.
 * Unstated (`''`) is `undefined`, which files the row last both ways (absent is not a value).
 */
function dropLevelMin(row: DropSortFields): number | undefined {
  const m = /\d+/.exec(row.dropLevels?.[0] ?? '')
  return m === null ? undefined : Number(m[0])
}

// ---- the plus-state stage -------------------------------------------------------------------

/**
 * Every row at `state`, as a PURE MAP — `scaleGearRow`'s own answer, kept in the caller's row type
 * so a renderer row that carries extra fields (the widened `searchKey`, and the ownership join
 * phase 4 will hang off `row.key`) survives the scaling.
 *
 * The base rows are never mutated: the next slider position starts from the same numbers, which is
 * what makes dragging the selector reversible rather than cumulative.
 */
export function scaleAll<T extends GearRow>(rows: readonly T[], state: ItemUpgradeState): T[] {
  return rows.map((r) => ({ ...r, stats: scaleGearRow(r, state).stats }))
}

/**
 * The three stages composed, for callers that want the answer in one call (the unit test, and any
 * future consumer that is not a React tree). THE VIEW DOES NOT USE THIS: it runs the stages in
 * separate memos so a keystroke re-filters without re-scaling 6,814 rows, and a header click
 * re-sorts without re-filtering them.
 */
export function gearTableRows<T extends GearRow>(
  rows: readonly T[],
  state: ItemUpgradeState,
  opts: { filters: GearFilters; sort?: GearSort; deps?: GearFilterDeps }
): T[] {
  const scaled = scaleAll(rows, state)
  return sortGearRows(
    filterGearRows(scaled, opts.filters, opts.deps),
    opts.sort ?? DEFAULT_GEAR_SORT,
    derivedOpts(opts.filters, opts.deps?.ownedHaste, opts.deps?.tier)
  )
}
