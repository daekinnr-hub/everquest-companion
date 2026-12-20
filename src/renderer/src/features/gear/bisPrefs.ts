// gear/bisPrefs.ts — THE BEST IN SLOT BOARD AS STORED: one `localStorage` key, `eq.gear.tiers`, validated
// on every read (plans/2026-11-24-bis-sheet.md, "Where it lives and how it looks").
//
// `board: null` means "follow the default": the board the preset gives the classes picked right now,
// so picking another class re-deals it until the player drags a chip (then the board is theirs and
// is stored). The Gear tab's BEST column reads the same answer (`activeSetup`), so the column and the
// tab can never rank one item two ways.

import type { ClassAbbr } from '../../../../shared/classCombo'
import {
  BOARD_STATS,
  CHIP_KEYS,
  DEFAULT_STEP,
  SKILL_MOD_DEFAULT_TIER,
  SPLIT_RESISTS,
  TIERS,
  TIER_STEPS,
  boardFromText,
  isManaChip,
  isRatioChip,
  laneOf,
  uniformBoard,
  type AimStat,
  type BoardStat,
  type SplitResistChip,
  type Tier,
  type TierBoard,
  type TierChip,
  type TierSetup,
  type TierStep
} from '../../../../shared/planner/tierChips'
import { ATTRIBUTES, ATTRIBUTE_HARD_CAP, LEVEL_CAP } from '../../../../shared/planner/statCaps'
import { aimStats, type AimTargets } from '../../../../shared/planner/aimStats'
import { TIER_PRESETS, defaultBoard, type TierPreset } from '../../../../shared/planner/tierDefaults'
import { OBTAINABLE_MARGIN, clampObtainableMargin } from '../../../../shared/planner/bisObtainable'
import { sanitizeArrangement, type BisArrangement } from '../../../../shared/planner/bisArrange'

export const BIS_KEY = 'eq.gear.tiers'

/** What the sheet looks for: the best by the tier board, or the loadout closest to the player's own numbers. */
export type BisMode = 'tier' | 'aims'

export interface BisPrefs {
  preset: TierPreset
  /** the player's own board, or null while it follows the preset's default */
  board: TierBoard | null
  step: TierStep
  split: boolean
  caps: Partial<Record<BoardStat, number>>
  /** the level the HP and mana conversions read */
  level: number
  /** hide out-of-era items (the Gear tab's own "Current era" verdict) */
  era: boolean
  /** best from what this character owns, not best overall */
  owned: boolean
  /** the saved tier list in force (its name), or null for a preset; both are picked in the one Start from menu */
  list: string | null
  /** the totals table's Target column is open (off by default; owner: *"default off and if they click a button they can assign targets"*) */
  targets: boolean
  /** the attribute cap the "attributes at cap" fill uses: 510 published, raised by reincarnation AAs (no published numbers) */
  statCap: number
  /** the spell haste percent the character reliably has; item haste counts only up to the cap less this */
  spellHaste: number
  /**
   * Obtainable: only items a character of `level` can reach some source of (`planner/bisObtainable`;
   * owner, 2026-11-29: *"someone who's never been higher than level 10, doesn't care about best in
   * slot level 50 items"*). Off by default; a store written before it reads as off.
   */
  obtainable: boolean
  /**
   * How many levels above the reach level (the Level box, or the highest level the character ever
   * reached) a source may sit and still count, 0 to 10 (owner, 2026-11-29: *"3-10 levels above is
   * obtainable while leveling the first time"*). A store written before it reads the default.
   */
  obtainableMargin: number
  /**
   * "I have Ambidexterity" (2026-12-12): the AA raises the dual wield chance by 32% (eqlwiki Alternate
   * Advancement; `meleeModel.AMBIDEXTERITY_FACTOR`), so an off-hand weapon counts more. Off by default;
   * the Alt. Advancement tab's ranks turn it on by themselves when they show the AA (`useAmbidexterity`).
   */
  ambidexterity: boolean
  /**
   * "Count my buffs" (owner, 2026-12-12: *"take into account the recommended buffs for my trio into the
   * stats"*): the suggested Buffs and Permanent sets fill the attribute caps before gear does
   * (`planner/statOutside.ts`). On by default; a store written before it reads as on.
   */
  countBuffs: boolean
  /** "Best by tier" / "Hit my targets" (owner, 2026-12-12); a store written before it reads as by tier */
  mode: BisMode
  /** the numbers "Hit my targets" aims for, apart from `caps` so switching back finds the board as it was */
  aims: AimTargets
  /**
   * the player's own arrangement of the picks (owner, 2026-12-13: swap the Any slots' picks with each other and with
   * their own slots; `planner/bisArrange.ts`), kept against the sheet it was made on: a changed recommendation falls
   * back to the sheet's layout. Null = the sheet's own; a store written before it reads as none.
   */
  arrangement: BisArrangement | null
  /** The "Deity" switch: leave out items for deities the character does not follow, while the deity is known. On by default. */
  deityOn: boolean
}

/** Legends' published attribute cap (agent/MEASURED.md, "BiS sheet research"; eqlwiki's Statistics page). */
export const LEGENDS_STAT_CAP = ATTRIBUTE_HARD_CAP

/**
 * The board as a new player gets it. The level is the cap, 55 (Rulers of Kunark; Kunark plan item 6).
 */
export function defaultBisPrefs(): BisPrefs {
  return { preset: 'classes', board: null, step: DEFAULT_STEP, split: false, caps: {}, level: LEVEL_CAP, era: true, owned: false, list: null, targets: false, statCap: LEGENDS_STAT_CAP, spellHaste: 0, obtainable: false, obtainableMargin: OBTAINABLE_MARGIN, ambidexterity: false, countBuffs: true, mode: 'tier', aims: {}, arrangement: null, deityOn: true }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * A stored board, or null when it is not one. A chip added after the board was saved takes its starting
 * tier, so a new chip never wipes the player's lanes (the Skill mods chip, owner 2026-12-13: it starts in
 * `SKILL_MOD_DEFAULT_TIER` on every board saved before it). A board from before Mana was two chips (2026-12-16) holds
 * one `MANA` lane: both chips take it, which scores as the one chip did.
 */
function sanitizeBoard(raw: unknown): TierBoard | null {
  if (!isRecord(raw)) return null
  const board = {} as Record<TierChip, Tier>
  for (const chip of CHIP_KEYS) {
    const t = raw[chip] ?? (isManaChip(chip) ? raw.MANA : chip === 'SKILL_MOD' ? SKILL_MOD_DEFAULT_TIER : undefined)
    if (typeof t !== 'string' || !(TIERS as readonly string[]).includes(t)) return null
    board[chip] = t as Tier
  }
  return board
}

/** A board as stored: with the one `MANA` lane an app from before the two Mana chips needs to read it at all. */
const storedBoard = (board: TierBoard): TierBoard & { MANA: Tier } => ({ ...board, MANA: laneOf(board, 'MANA') })

/** The numbers a stored record gives for `keys`; anything else is dropped. */
function sanitizeNumbers<K extends string>(raw: unknown, keys: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {}
  if (!isRecord(raw)) return out
  for (const key of keys) {
    const v = raw[key]
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = v
  }
  return out
}

const CAP_KEYS = BOARD_STATS.filter((c) => !isRatioChip(c) && c !== 'SKILL_MOD')
const AIM_KEYS: readonly AimStat[] = [...new Set([...aimStats(false), ...aimStats(true)])]
const sanitizeCaps = (raw: unknown): Partial<Record<BoardStat, number>> => sanitizeNumbers(raw, CAP_KEYS)

/** 1 to the level cap (55); a stored level above it comes down. */
export function clampLevel(n: number): number {
  return Number.isFinite(n) ? Math.min(LEVEL_CAP, Math.max(1, Math.round(n))) : LEVEL_CAP
}

/**
 * What the Level box stores for the text in it: the number, clamped as `clampLevel`; nothing while the
 * box is empty (or not a number), so clearing it to retype keeps the stored level and does not put a 1
 * under the digits typed next (audit 2026-11-27 gear-4).
 */
export function typedLevel(text: string): number | undefined {
  const n = Number(text)
  return text.trim() === '' || !Number.isFinite(n) ? undefined : clampLevel(n)
}

/** A box's text as a value through `clamp`; nothing while the box is empty or not a number (as `typedLevel`). */
export function typedNumber(text: string, clamp: (n: number) => number): number | undefined {
  const n = Number(text)
  return text.trim() === '' || !Number.isFinite(n) ? undefined : clamp(n)
}

/** A spell haste percent, 0 to 100, whole; anything odd is 0. */
export function clampSpellHaste(n: number): number {
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0
}

/** Whatever the store held, as a usable choice: every field checked, anything odd its default. */
export function sanitizeBisPrefs(raw: unknown): BisPrefs {
  const defaults = defaultBisPrefs()
  if (!isRecord(raw)) return defaults
  const preset = TIER_PRESETS.find((p) => p === raw.preset) ?? defaults.preset
  const step = TIER_STEPS.find((s) => s === raw.step) ?? DEFAULT_STEP
  return {
    preset,
    board: sanitizeBoard(raw.board),
    step,
    split: raw.split === true,
    caps: sanitizeCaps(raw.caps),
    level: typeof raw.level === 'number' ? clampLevel(raw.level) : defaults.level,
    era: raw.era !== false,
    owned: raw.owned === true,
    list: typeof raw.list === 'string' && raw.list.trim() !== '' ? raw.list : null,
    targets: raw.targets === true,
    statCap: typeof raw.statCap === 'number' && Number.isFinite(raw.statCap) && raw.statCap > 0 ? Math.round(raw.statCap) : LEGENDS_STAT_CAP,
    spellHaste: typeof raw.spellHaste === 'number' ? clampSpellHaste(raw.spellHaste) : 0,
    obtainable: raw.obtainable === true,
    obtainableMargin: clampObtainableMargin(raw.obtainableMargin),
    ambidexterity: raw.ambidexterity === true,
    countBuffs: raw.countBuffs !== false,
    mode: raw.mode === 'aims' ? 'aims' : 'tier',
    aims: sanitizeNumbers(raw.aims, AIM_KEYS),
    arrangement: sanitizeArrangement(raw.arrangement),
    deityOn: raw.deityOn !== false
  }
}

/**
 * Several targets at once (a target IS the board's cap: the stat counts only up to it across the
 * loadout). `undefined` clears one. The board becomes the player's own, as a single cap does.
 */
export function withCaps(prefs: BisPrefs, setup: TierSetup, change: Partial<Record<BoardStat, number | undefined>>): BisPrefs {
  const touched = new Set(Object.keys(change))
  const caps: Partial<Record<BoardStat, number>> = Object.fromEntries(Object.entries(prefs.caps).filter(([k]) => !touched.has(k)))
  for (const [chip, v] of Object.entries(change) as [BoardStat, number | undefined][]) {
    if (v !== undefined && Number.isFinite(v) && !isRatioChip(chip)) caps[chip] = v
  }
  return { ...prefs, caps, board: { ...setup.board } }
}

/** The tanking resist target (owner, 2026-11-24: *"resist gear should have a target of about 200 if you're going to be tanking"*). */
export const TANK_RESIST_TARGET = 200

/** Resists to the tanking target: the joined average, or each of the five when split. */
export const tankResistTargets = (split: boolean): ReturnType<typeof resistTargets> => resistTargets(split, TANK_RESIST_TARGET)

/** One number on the joined average, or on each of the five when split. */
function resistTargets(split: boolean, value: number): Partial<Record<'RESISTS' | SplitResistChip, number>> {
  return split ? Object.fromEntries(SPLIT_RESISTS.map((c) => [c, value])) : { RESISTS: value }
}

/** The attribute cap the fills use: the number the player typed, else the one in force. */
export const statCapFor = (prefs: Pick<BisPrefs, 'statCap'>, inForce: number): number => (prefs.statCap === LEGENDS_STAT_CAP ? inForce : prefs.statCap)

// ---- "Hit my targets" ----------------------------------------------------------------------------

const isResistAim = (k: string): boolean => k === 'RESISTS' || (SPLIT_RESISTS as readonly string[]).includes(k)

/** The targets other than resists. */
const withoutResists = (aims: Readonly<Partial<Record<AimStat, number | undefined>>>): Partial<Record<AimStat, number | undefined>> =>
  Object.fromEntries(Object.entries(aims).filter(([k]) => !isResistAim(k)))

/**
 * The targets as the board reads its resists: one average, or the five. Split, a Resists target holds each
 * of the five; joined, the five targets set are their average, since the one chip is. A READING: the stored
 * targets stay as the player typed them (`withAims`), so a split and a join and a split again give them back.
 */
export function aimsFor(aims: AimTargets, split: boolean): AimTargets {
  const rest = withoutResists(aims) as AimTargets
  const five = SPLIT_RESISTS.flatMap((c) => aims[c] ?? [])
  if (five.length === 0 && aims.RESISTS === undefined) return rest
  if (split) return { ...rest, ...(five.length > 0 ? sanitizeNumbers(aims, SPLIT_RESISTS) : resistTargets(split, aims.RESISTS ?? 0)) }
  return { ...rest, RESISTS: aims.RESISTS ?? Math.round(five.reduce((a, b) => a + b, 0) / five.length) }
}

/**
 * Some targets changed; `undefined` clears one. The board, its caps and its lanes are not touched. Stored as
 * typed, never as the reading: a joined Resists target replaces the five, one of the five typed while split
 * keeps the other four the board showed, and any other target leaves the resists as they were stored.
 */
export function withAims(prefs: BisPrefs, change: Readonly<Partial<Record<AimStat, number | undefined>>>): BisPrefs {
  let base: Partial<Record<AimStat, number | undefined>> = prefs.aims
  if ('RESISTS' in change) base = withoutResists(base)
  else if (SPLIT_RESISTS.some((c) => c in change)) base = { ...withoutResists(base), ...sanitizeNumbers(aimsFor(prefs.aims, true), SPLIT_RESISTS) }
  return { ...prefs, aims: sanitizeNumbers({ ...base, ...change }, AIM_KEYS) }
}

export type AimPreset = 'everything' | 'melee' | 'tank'

/** The sets of targets one click fills in (the numbers are the owner's, 2026-12-12: "553 all stats and 500 all resists and 800 ac and 1000 extra hp"). */
export const AIM_PRESETS: readonly { preset: AimPreset; label: string; title: string }[] = [
  { preset: 'everything', label: 'Max everything', title: 'Every attribute to your stat cap, resists 500, AC 800, HP 1000. No gear reaches all of it: the sheet gets as close as it can.' },
  { preset: 'melee', label: 'Max melee', title: 'STR, STA, AGI and DEX to your stat cap, AC 800, HP 1000' },
  { preset: 'tank', label: 'Tank', title: 'Resists 200, AC 800, HP 1000, STA and AGI to your stat cap' }
]

const PRESET_ATTRIBUTES: Readonly<Record<AimPreset, readonly AimStat[]>> = { everything: ATTRIBUTES, melee: ['STR', 'STA', 'AGI', 'DEX'], tank: ['STA', 'AGI'] }

/** A preset's targets, in place of all the others. */
export function presetAims(preset: AimPreset, { cap, split }: { cap: number; split: boolean }): AimTargets {
  const attributes = Object.fromEntries(PRESET_ATTRIBUTES[preset].map((a) => [a, cap]))
  const resists = preset === 'melee' ? {} : preset === 'tank' ? tankResistTargets(split) : resistTargets(split, 500)
  return { ...attributes, ...resists, AC: 800, HP: 1000 }
}

/** The attributes the board shows as their own stats; STA lives inside HP and INT/WIS inside Mana, so they cannot take one. */
export const CAPPED_ATTRIBUTES: readonly BoardStat[] = ['STR', 'DEX', 'AGI', 'CHA']

/** The board in force: the player's own, or the preset's default for the classes picked. */
export function activeSetup(prefs: Pick<BisPrefs, 'preset' | 'board' | 'step' | 'split' | 'caps'>, classes: readonly ClassAbbr[]): TierSetup {
  return { board: prefs.board ?? defaultBoard(prefs.preset, classes), step: prefs.step, split: prefs.split, caps: prefs.caps }
}

/**
 * Split or join the resists on the board in force. Split: the five take the RESISTS lane. Joined:
 * RESISTS takes the best lane any of the five held. A board that follows the default stays null.
 */
export function withSplit(prefs: BisPrefs): BisPrefs {
  const split = !prefs.split
  if (prefs.board === null) return { ...prefs, split }
  const board = { ...prefs.board }
  if (split) for (const c of SPLIT_RESISTS) board[c] = board.RESISTS
  else board.RESISTS = SPLIT_RESISTS.map((c) => board[c]).sort((a, b) => TIERS.indexOf(a) - TIERS.indexOf(b))[0]
  return { ...prefs, split, board }
}

/** A pasted board laid over the board in force; undefined when the text is not a board. */
export function withPasted(prefs: BisPrefs, classes: readonly ClassAbbr[], text: string): BisPrefs | undefined {
  const parsed = boardFromText(text)
  if (parsed === undefined) return undefined
  const board = { ...activeSetup(prefs, classes).board, ...parsed.lanes }
  return { ...prefs, board, step: parsed.step, split: parsed.split, caps: parsed.caps }
}

/** Every stat in the Unassigned lane, caps cleared (owner, 2026-11-24: *"a clear tier button so all stats drop to the "unassigned" section"*). */
export function withCleared(prefs: BisPrefs): BisPrefs {
  return { ...prefs, board: uniformBoard('Off'), caps: {} }
}

// ---- saved tier lists (owner, 2026-11-24: *"should be able to save the users Teir list settings, let them NAME them too"*) ----

export const SAVED_KEY = 'eq.gear.tierLists'

/** A named board: what the board text carries (lanes, step, split, caps), resolved, never "follow the default". */
export interface SavedBoard {
  name: string
  board: TierBoard
  step: TierStep
  split: boolean
  caps: Partial<Record<BoardStat, number>>
}

export const SAVED_NAME_MAX = 40

export function sanitizeSaved(raw: unknown): SavedBoard[] {
  if (!Array.isArray(raw)) return []
  const out: SavedBoard[] = []
  for (const r of raw) {
    if (!isRecord(r) || typeof r.name !== 'string' || r.name.trim() === '') continue
    const board = sanitizeBoard(r.board)
    if (board === null) continue
    out.push({ name: r.name.trim().slice(0, SAVED_NAME_MAX), board, step: TIER_STEPS.find((s) => s === r.step) ?? DEFAULT_STEP, split: r.split === true, caps: sanitizeCaps(r.caps) })
  }
  return out
}

/** Save the board in force under a name: same name (any case) is replaced, the list kept in name order. */
export function withSavedBoard(list: readonly SavedBoard[], name: string, setup: TierSetup): SavedBoard[] {
  const clean = name.trim().slice(0, SAVED_NAME_MAX)
  if (clean === '') return [...list]
  const entry: SavedBoard = { name: clean, board: { ...setup.board }, step: setup.step, split: setup.split, caps: { ...setup.caps } }
  return [...list.filter((s) => s.name.toLowerCase() !== clean.toLowerCase()), entry].sort((a, b) => a.name.localeCompare(b.name))
}

/** A saved board put in force. */
export function withLoadedBoard(prefs: BisPrefs, saved: SavedBoard): BisPrefs {
  return { ...prefs, board: { ...saved.board }, step: saved.step, split: saved.split, caps: { ...saved.caps }, list: saved.name }
}

/** Is the board in force still the saved one, lane for lane, with its step, split and caps? */
export function matchesSaved(saved: SavedBoard, setup: TierSetup): boolean {
  return saved.step === setup.step && saved.split === setup.split && CHIP_KEYS.every((c) => saved.board[c] === setup.board[c]) && BOARD_STATS.every((c) => saved.caps[c] === setup.caps[c])
}

export function readSavedBoards(): SavedBoard[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY)
    return sanitizeSaved(raw === null || raw === '' ? null : JSON.parse(raw))
  } catch {
    return []
  }
}

export function writeSavedBoards(list: readonly SavedBoard[]): void {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list.map((s) => ({ ...s, board: storedBoard(s.board) }))))
  } catch {
    // Kept for this session only.
  }
}

export function readBisPrefs(): BisPrefs {
  try {
    const raw = localStorage.getItem(BIS_KEY)
    return sanitizeBisPrefs(raw === null || raw === '' ? null : JSON.parse(raw))
  } catch {
    return defaultBisPrefs()
  }
}

export function writeBisPrefs(prefs: BisPrefs): void {
  try {
    localStorage.setItem(BIS_KEY, JSON.stringify(prefs.board === null ? prefs : { ...prefs, board: storedBoard(prefs.board) }))
  } catch {
    // A choice that cannot be persisted still applies to this session.
  }
}
