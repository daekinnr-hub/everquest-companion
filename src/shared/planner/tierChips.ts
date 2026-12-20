// planner/tierChips.ts — THE BEST IN SLOT BOARD'S VOCABULARY: the tiers, what a tier weighs, the stat
// chips, and a board as a short line of text (plans/2026-11-24-bis-sheet.md, "Version 2 design").
//
// The asks this file answers, word for word: *"assigning each stat a tier using a drag-and-drop S, A,
// B, C, D, F system"*; *"1h melee weapon ratio, 2h melee weapon ratio, and ranged weapon ratio should
// all be considered different stats"* (Malkil, 2026-11-24); the owner's *"cross a stat off"* (the
// `Off` lane) and, after Malkil's first try, *"if ranger is in the classes, and they specifically put
// Dex at s tier that's the most important period"* (the step: each lane weighs `step` times the next).
//
// VERSION 2 CHIPS: INT, WIS and STA are not chips. They are the mana and the HP they give (owner:
// INT and WIS *"Jaut provide mana pool"*), folded into Mana and HP by the game's formulas
// (`tierWeights.ts`). The five classic resists are one chip, their average, unless the board is SPLIT.
//
// MANA IS TWO CHIPS (owner, 2026-12-16: *"let's split Mana (with INT/WIS) into two options: Mana(with INT)
// and Mana(with WIS)"*), each in a lane of its own. An item's plain Mana counts ONCE, at the higher of the
// two; the other chip adds only its attribute. In one lane the two are one stat, `MANA`, scored exactly as
// the one chip before them was. The unit, the cap and the target stay one, on `MANA` (`BoardStat`).
//
// PURE, no imports (the shared/planner house rule), so the node test runner loads it.

/** Six lanes from the reference image, plus `Off`: the lane for a stat that no longer counts. */
export type Tier = 'S' | 'A' | 'B' | 'C' | 'D' | 'F' | 'Off'

export const TIERS: readonly Tier[] = ['S', 'A', 'B', 'C', 'D', 'F', 'Off']

/** The lanes a stat can be RANKED in; `Off` is not one of them, it is the absence of a rank. */
export const RANKED_TIERS: readonly Exclude<Tier, 'Off'>[] = ['S', 'A', 'B', 'C', 'D', 'F']

/** How many times a lane outweighs the next: 2, 4 (the default), or 25 ("S always wins"). */
export type TierStep = 2 | 4 | 25

export const TIER_STEPS: readonly TierStep[] = [2, 4, 25]

export const DEFAULT_STEP: TierStep = 4

/** One typical piece of a stat in this lane is worth `step ^ (3 - lane)` points: C = 1, S = step^3. */
export function tierWeight(tier: Tier, step: TierStep): number {
  if (tier === 'Off') return 0
  return step ** (3 - RANKED_TIERS.indexOf(tier))
}

export type RatioChip = 'RATIO_1H' | 'RATIO_2H' | 'RATIO_RANGED'
export type SplitResistChip = 'SV_FIRE' | 'SV_COLD' | 'SV_MAGIC' | 'SV_DISEASE' | 'SV_POISON'

/** The two Mana chips: each is plain Mana with one attribute's mana (the file header). */
export type ManaChip = 'MANA_INT' | 'MANA_WIS'

/** One draggable stat. HP, Mana and RESISTS are derived (`tierWeights.deriveChips`); the rest are stated. */
export type TierChip =
  | 'AC'
  | 'HP'
  | 'AGI'
  | 'RESISTS'
  | 'SV_VOID'
  | 'STR'
  | 'DEX'
  | 'ATTACK'
  | 'HASTE'
  | 'DMG_BONUS'
  | 'BACKSTAB'
  | RatioChip
  | ManaChip
  | 'MANA_REGEN'
  | 'HP_REGEN'
  | 'END'
  | 'END_REGEN'
  | 'CHA'
  | SplitResistChip
  | 'SKILL_MOD'

/** What has one unit, one cap, one target and one total: a chip, or both Mana chips together as `MANA`. */
export type BoardStat = Exclude<TierChip, ManaChip> | 'MANA'

/** What a score is made of: a chip, or `MANA` while the two Mana chips share a lane (`scoredChips`). */
export type ScoredChip = TierChip | BoardStat

/** The attributes the board folds into a pool: STA into HP, WIS and INT into Mana. */
export type FoldedStat = 'STA' | 'WIS' | 'INT'

/** What the player can set a number of their own on (`aimStats.ts`): the chips but the weapons', and the folded attributes. */
export type AimStat = Exclude<BoardStat, RatioChip | 'DMG_BONUS' | 'SKILL_MOD'> | FoldedStat

export type ChipGroup = 'defense' | 'resists' | 'offense' | 'weapons' | 'pools'

export interface ChipInfo {
  chip: TierChip
  label: string
  group: ChipGroup
}

/** THE CHIPS, in the order a lane draws them. A new chip goes on the end of `TEXT_KEYS` too. */
export const TIER_CHIPS: readonly ChipInfo[] = [
  { chip: 'AC', label: 'AC', group: 'defense' },
  { chip: 'HP', label: 'HP (with STA)', group: 'defense' },
  { chip: 'AGI', label: 'AGI', group: 'defense' },
  { chip: 'RESISTS', label: 'Resists', group: 'resists' },
  { chip: 'SV_VOID', label: 'SV Void', group: 'resists' },
  { chip: 'STR', label: 'STR (melee)', group: 'offense' },
  { chip: 'DEX', label: 'DEX', group: 'offense' },
  { chip: 'ATTACK', label: 'Attack', group: 'offense' },
  { chip: 'HASTE', label: 'Haste', group: 'offense' },
  { chip: 'DMG_BONUS', label: 'DMG bonus', group: 'offense' },
  { chip: 'BACKSTAB', label: 'Backstab', group: 'offense' },
  { chip: 'RATIO_1H', label: '1H ratio', group: 'weapons' },
  { chip: 'RATIO_2H', label: '2H ratio', group: 'weapons' },
  { chip: 'RATIO_RANGED', label: 'Ranged ratio', group: 'weapons' },
  { chip: 'MANA_INT', label: 'Mana (with INT)', group: 'pools' },
  { chip: 'MANA_WIS', label: 'Mana (with WIS)', group: 'pools' },
  { chip: 'MANA_REGEN', label: 'Mana regen', group: 'pools' },
  { chip: 'HP_REGEN', label: 'HP regen', group: 'pools' },
  { chip: 'END', label: 'Endurance', group: 'pools' },
  { chip: 'END_REGEN', label: 'End regen', group: 'pools' },
  { chip: 'CHA', label: 'CHA', group: 'offense' },
  { chip: 'SV_FIRE', label: 'SV Fire', group: 'resists' },
  { chip: 'SV_COLD', label: 'SV Cold', group: 'resists' },
  { chip: 'SV_MAGIC', label: 'SV Magic', group: 'resists' },
  { chip: 'SV_DISEASE', label: 'SV Disease', group: 'resists' },
  { chip: 'SV_POISON', label: 'SV Poison', group: 'resists' },
  { chip: 'SKILL_MOD', label: 'Skill mods', group: 'offense' }
]

/**
 * THE SKILL MODS CHIP (owner, 2026-12-13: *"maybe add it as a item to drag between the tiers? F->S"*):
 * an item's combat skill mods, priced by the Plan tab's estimate (`skillModWorth.ts`) as points of the
 * stat each stands in for, at the board's lane for that stat (`bisSkillMods.ts`). In C (x1) a mod counts
 * exactly as that many points of its stand-in would; each lane up or down scales it as a stat chip's
 * lane does. Unassigned is the sheet without skill mods. No target and no cap: it is no stat of its own.
 */
export const SKILL_MOD_DEFAULT_TIER: Exclude<Tier, 'Off'> = 'C'

export const CHIP_KEYS: readonly TierChip[] = TIER_CHIPS.map((c) => c.chip)

export const RATIO_CHIPS: readonly RatioChip[] = ['RATIO_1H', 'RATIO_2H', 'RATIO_RANGED']

export const SPLIT_RESISTS: readonly SplitResistChip[] = ['SV_FIRE', 'SV_COLD', 'SV_MAGIC', 'SV_DISEASE', 'SV_POISON']

export const MANA_CHIPS: readonly ManaChip[] = ['MANA_INT', 'MANA_WIS']

const RATIO_SET: ReadonlySet<string> = new Set<string>(RATIO_CHIPS)
const SPLIT_SET: ReadonlySet<string> = new Set<string>(SPLIT_RESISTS)

export function isRatioChip(chip: ScoredChip): chip is RatioChip {
  return RATIO_SET.has(chip)
}

export function isSplitResist(chip: ScoredChip): chip is SplitResistChip {
  return SPLIT_SET.has(chip)
}

export function isManaChip(chip: ScoredChip): chip is ManaChip {
  return chip === 'MANA_INT' || chip === 'MANA_WIS'
}

/** The stat a chip's unit, cap, target and total are kept under. */
export const boardStat = (chip: ScoredChip): BoardStat => (isManaChip(chip) ? 'MANA' : chip)

/** The chips with the two Mana ones as their one stat, in the same order. */
export const BOARD_STATS: readonly BoardStat[] = [...new Set(CHIP_KEYS.map(boardStat))]

/** RESISTS, or the five in its place when split. */
function withResists<T extends ScoredChip>(keys: readonly T[], split: boolean): readonly T[] {
  const five = keys.filter(isSplitResist)
  return keys.flatMap((chip) => (chip === 'RESISTS' ? (split ? five : [chip]) : isSplitResist(chip) ? [] : [chip]))
}

const CHIPS = { joined: withResists(CHIP_KEYS, false), split: withResists(CHIP_KEYS, true) }
const STATS = { joined: withResists(BOARD_STATS, false), split: withResists(BOARD_STATS, true) }

/** The chips a board shows: RESISTS, or the five in its place when split. */
export function activeChips(split: boolean): readonly TierChip[] {
  return split ? CHIPS.split : CHIPS.joined
}

/** The same as stats: the two Mana chips as the one `MANA`. */
export function boardStats(split: boolean): readonly BoardStat[] {
  return split ? STATS.split : STATS.joined
}

/** A whole board: every chip in exactly one lane (inactive chips keep a lane too, for un-splitting). */
export type TierBoard = Readonly<Record<TierChip, Tier>>

export type TierCaps = Readonly<Partial<Record<BoardStat, number>>>

/** The higher of two lanes. */
const higherLane = (a: Tier, b: Tier): Tier => (TIERS.indexOf(a) <= TIERS.indexOf(b) ? a : b)

/** The lane a chip is in; `MANA` is in the higher of the two Mana chips', where plain Mana counts. */
export function laneOf(board: TierBoard, chip: ScoredChip): Tier {
  return chip === 'MANA' ? higherLane(board.MANA_INT, board.MANA_WIS) : board[chip]
}

/** The Mana chip in the lower lane: only its attribute counts there. Undefined while the two share a lane. */
export function lowerMana(board: TierBoard): ManaChip | undefined {
  if (board.MANA_INT === board.MANA_WIS) return undefined
  return laneOf(board, 'MANA') === board.MANA_INT ? 'MANA_WIS' : 'MANA_INT'
}

/** The chips as the board scores them: one `MANA` while the two Mana chips share a lane, else each on its own. */
export function scoredChips({ board, split }: { board: TierBoard; split: boolean }): readonly ScoredChip[] {
  return lowerMana(board) === undefined ? boardStats(split) : activeChips(split)
}

/** Everything the player sets on the board. */
export interface TierSetup {
  board: TierBoard
  step: TierStep
  split: boolean
  /** loadout caps: above the cap, more of the stat is worth nothing (never on a ratio chip) */
  caps: TierCaps
}

export function chipLabel(chip: ScoredChip): string {
  return chip === 'MANA' ? 'Mana (with INT/WIS)' : (TIER_CHIPS.find((c) => c.chip === chip)?.label ?? chip)
}

export function chipGroup(chip: TierChip): ChipGroup {
  return TIER_CHIPS.find((c) => c.chip === chip)?.group ?? 'offense'
}

/** A board with every chip in one lane: the base a partial board is laid over. */
export function uniformBoard(tier: Tier): Record<TierChip, Tier> {
  return Object.fromEntries(CHIP_KEYS.map((c) => [c, tier])) as Record<TierChip, Tier>
}

// ---- a board as text -----------------------------------------------------------------------------
//
// `bis2:<step>[s]:<one character per entry of TEXT_KEYS>[;STAT=cap,...]`. Step 25 is written
// `z`; `x` is Off; `s` after the step means split resists. Short enough for a Discord message.

/**
 * THE TEXT'S ORDER IS FIXED: a new chip is APPENDED, never inserted, for a board somebody pasted into Discord
 * last month must still read. `MANA` keeps its old place, the lane of both Mana chips, so a line from before the
 * split gives both that lane, and an app from before it reads our line as it always did (it stops at its own last
 * letter). The two letters on the end are written only when the two lanes differ; once a chip is
 * appended after them they are always written.
 */
const TEXT_KEYS: readonly ScoredChip[] = [
  'AC', 'HP', 'AGI', 'RESISTS', 'SV_VOID', 'STR', 'DEX', 'ATTACK', 'HASTE', 'DMG_BONUS', 'BACKSTAB', 'RATIO_1H', 'RATIO_2H', 'RATIO_RANGED',
  'MANA', 'MANA_REGEN', 'HP_REGEN', 'END', 'END_REGEN', 'CHA', 'SV_FIRE', 'SV_COLD', 'SV_MAGIC', 'SV_DISEASE', 'SV_POISON', 'SKILL_MOD',
  'MANA_INT', 'MANA_WIS'
]

const PREFIX = 'bis2:'
const STEP_CODE: Readonly<Record<TierStep, string>> = { 2: '2', 4: '4', 25: 'z' }
const TIER_CODE: Readonly<Record<Tier, string>> = { S: 'S', A: 'A', B: 'B', C: 'C', D: 'D', F: 'F', Off: 'x' }
const CODE_TIER: ReadonlyMap<string, Tier> = new Map(TIERS.map((t) => [TIER_CODE[t].toLowerCase(), t]))
const STAT_SET: ReadonlySet<string> = new Set<string>(BOARD_STATS)

export function boardToText(setup: TierSetup): string {
  const keys = lowerMana(setup.board) === undefined ? TEXT_KEYS.filter((k) => !isManaChip(k)) : TEXT_KEYS
  const lanes = keys.map((chip) => TIER_CODE[laneOf(setup.board, chip)]).join('')
  const caps = BOARD_STATS.filter((c) => setup.caps[c] !== undefined).map((c) => `${c}=${String(setup.caps[c])}`)
  return `${PREFIX}${STEP_CODE[setup.step]}${setup.split ? 's' : ''}:${lanes}${caps.length > 0 ? `;${caps.join(',')}` : ''}`
}

/** What a pasted line states, or `undefined` when it is not a board. Lanes may be partial (older line). */
export interface ParsedBoard {
  lanes: Partial<Record<TierChip, Tier>>
  step: TierStep
  split: boolean
  caps: Partial<Record<BoardStat, number>>
}

function parseCaps(text: string | undefined): Partial<Record<BoardStat, number>> | undefined {
  const caps: Partial<Record<BoardStat, number>> = {}
  if (text === undefined || text === '') return caps
  for (const pair of text.split(',')) {
    const [stat, value] = pair.split('=')
    const n = Number(value)
    if (!STAT_SET.has(stat) || value === undefined || value === '' || !Number.isFinite(n)) return undefined
    caps[stat as BoardStat] = n
  }
  return caps
}

export function boardFromText(text: string): ParsedBoard | undefined {
  const line = text.trim()
  if (line.slice(0, PREFIX.length).toLowerCase() !== PREFIX) return undefined
  const [head, capText] = line.slice(PREFIX.length).split(';')
  const m = /^([24z])(s?):([A-Za-z]+)$/.exec(head)
  if (m === null) return undefined
  const step = TIER_STEPS.find((s) => STEP_CODE[s] === m[1]) ?? DEFAULT_STEP
  const lanes: Partial<Record<TierChip, Tier>> = {}
  const body = m[3]
  for (let i = 0; i < Math.min(body.length, TEXT_KEYS.length); i++) {
    const tier = CODE_TIER.get(body[i].toLowerCase())
    if (tier === undefined) return undefined
    const key = TEXT_KEYS[i]
    for (const chip of key === 'MANA' ? MANA_CHIPS : [key]) lanes[chip] = tier
  }
  const caps = parseCaps(capText)
  if (caps === undefined) return undefined
  return { lanes, step, split: m[2] === 's', caps }
}
