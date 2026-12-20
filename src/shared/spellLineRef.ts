// spellLineRef.ts - THE NEWEST SPELL OF EVERY LINE YOU CAN MEMORIZE AT A LEVEL (fork #13).
//
// A player's ask (fork issue #13, 2026-11-29): "with reincarnation, it's time consuming finding
// the most recent buffs, damage spells, etc. ... just a reference with the spell lines showing the
// most recent spells you can memorize". Requirements: docs/community/requirements/spell-sets.md.
// Plan: docs/community/plans/BASICALLY_DONE/2026-11-29-spell-sets.md.
//
// NOTHING NEW IS DECIDED HERE. "The top castable rung of every line" off the shipped ladders
// (`UnlockSpell.replaces` and `UnlockSpell.line`, from `spellLines.json`) is the app's one rule,
// `spellRungs.ts` (the Spellbook's Newest only reads it too), asked here over every category:
//
//   CASTABLE  - a class you play gains it at or under the level asked, and it is in era.
//   TOP RUNG  - no castable rung of the same line replaces it.
//
// TWO DIFFERENCES, both because this is one character's reference rather than a pane:
//
//   * CLASSES MERGE. A spell some class you play has outgrown is hidden even when it is another
//     class's top rung: a cleric / shaman who casts Superior Healing has no use for the shaman's
//     Greater Healing, and a reincarnated character is one person with one spell bar.
//   * EACH ROW SAYS WHAT COMES NEXT: the nearest castable-later rung that replaces it, with the
//     level, so a character climbing back up after a reincarnation sees the next stop.
//
// A successor that is out of era supersedes nothing: out-of-era rows are dropped before the ladder
// is read. The catalog has one row per spell (main's `dedupeByName`), so nothing is folded here.
//
// Pure: no React, no Electron. Tests: tests/spellLineRef.test.mts.

import type { ClassAbbr } from './classCombo'
import type { UnlockSpell } from './levelUnlocks'
import type { UpgradeCategory } from './spellUpgrade'
import { castableVia, forwardLadder, rungsAbove, supersededKeys, type ForwardRung } from './spellRungs'
import { lowestGain } from './spellRankLevel'

/** The job a heading names. Several classifier categories share one (nuke + dot are Damage). */
export type LineRole = 'buff' | 'heal' | 'damage' | 'debuff' | 'cc' | 'pet' | 'other' | 'utility'

/** Headings in draw order, and which of the classifier's categories each one holds. */
export const LINE_ROLES: readonly { role: LineRole; label: string; categories: readonly UpgradeCategory[] }[] = [
  { role: 'buff', label: 'Buffs', categories: ['buff'] },
  { role: 'heal', label: 'Heals', categories: ['heal', 'hot'] },
  { role: 'damage', label: 'Damage', categories: ['nuke', 'dot'] },
  { role: 'debuff', label: 'Debuffs', categories: ['debuff'] },
  { role: 'cc', label: 'Crowd control', categories: ['cc'] },
  { role: 'pet', label: 'Pets', categories: ['pet'] },
  { role: 'other', label: 'Other', categories: ['other'] },
  // SITUATIONAL BUFFS LAST (owner, 2026-11-30): "there is a max of 30 buffs and debuffs on a target
  // ... if you fill it up with useless things like levitate, invis vs animals, invis, invis vs
  // undead, Assiduous Vision, Ultravision, Enduring Breath, Spirit Sight ... buffs will get
  // overwritten" and "no one ever has all that crap in their damage or buff set". A buff
  // of those kinds (`isUtilityBuff`) is listed here, apart from the Buffs heading.
  { role: 'utility', label: 'Utility (situational)', categories: ['buff'] }
]

/** The situational kinds, matched on the spell's name or its line's name. */
const UTILITY_WORDS = /invis|levitat|vision|\bsight\b|breath|camouflage|zomm|magnify|glimpse/i

/**
 * A situational buff: invisibility, levitate, vision and see invisible, water breathing, scrying.
 * Matched on the name and the shipped line's name, not on stats: without the game's spell file most
 * buffs state no stats at all, and a Symbol or a rune would read as useless.
 */
export function isUtilityBuff(s: Pick<UnlockSpell, 'name' | 'line'>): boolean {
  // The line's own name, not its note: "Shrew line (movement + ultravision)" is a run-speed buff.
  return UTILITY_WORDS.test(s.name) || UTILITY_WORDS.test((s.line ?? '').split(' (')[0])
}

/** The rung after this one: who gets it and when. */
export interface LineRefNext {
  name: string
  level: number
  /** From Rulers of Kunark: the stated level, when the player's rank lowered `level` (`spellRankLevel.ts`). */
  baseLevel?: number
  cls: ClassAbbr
}

/** One row: the newest castable spell of its line. */
export interface LineRefPick {
  name: string
  iconId?: number
  /** The shipped ladder's name for the line. Absent for a spell no ladder places (a one-off). */
  line?: string
  category: UpgradeCategory
  /** The lowest level a class you play gains it at (the stated level: picks sort newest first on it). */
  gainedAt: number
  /** From Rulers of Kunark: the level the player's rank lowered the stated level to (`spellRankLevel.ts`). */
  loweredAt?: number
  /** Your classes that can cast it at this level, in your order. */
  classes: ClassAbbr[]
  /** The nearest later rung that replaces it, when one is in era and under the level cap. */
  next?: LineRefNext
  /** A situational buff (`isUtilityBuff`): listed under Utility, not Buffs. */
  utility?: true
}

export interface LineRefGroup {
  role: LineRole
  label: string
  picks: LineRefPick[]
}

export interface LineRef {
  groups: LineRefGroup[]
  /** Every pick across the groups. */
  count: number
  /** How many of your classes the picks come from; one means a class chip would say nothing. */
  casters: number
}

export interface LineRefQuery {
  /** Keep only spells a shipped ladder places, dropping one-offs. Default false: show everything. */
  linesOnly?: boolean
  /** A `next` rung above this level is not offered (the server's cap, `levelCapNow()`). */
  cap?: number
}

/** Is any `name|cls` key for one of your classes in the superseded set? (classes merge) */
function outgrown(s: UnlockSpell, classes: readonly ClassAbbr[], superseded: ReadonlySet<string>): boolean {
  return classes.some((c) => superseded.has(`${s.name}|${c}`))
}

/** What one call reads every row against: built once, passed whole. */
interface RefContext {
  classes: readonly ClassAbbr[]
  level: number
  cap: number
  superseded: ReadonlySet<string>
  /** `forwardLadder`: the catalog states each edge on the LATER rung, a row's `next` is the earlier side. */
  forward: ReadonlyMap<string, readonly ForwardRung[]>
}

/** The nearest rung above `level` that replaces this one for a class you play, at or under `cap`. */
function nextRung(name: string, ctx: RefContext): LineRefNext | undefined {
  let best: LineRefNext | undefined
  for (const { spell, cls } of rungsAbove(ctx.forward, name)) {
    if (!ctx.classes.includes(cls)) continue
    for (const p of spell.at) {
      if (p.cls !== cls || p.level <= ctx.level || p.level > ctx.cap) continue
      if (best === undefined || p.level < best.level || (p.level === best.level && spell.name < best.name)) {
        best = { name: spell.name, level: p.level, ...(p.baseLevel === undefined ? {} : { baseLevel: p.baseLevel }), cls }
      }
    }
  }
  return best
}

/** The row for one spell, or null when no class you play can cast it or one has outgrown it. */
function pickOf(s: UnlockSpell, ctx: RefContext): LineRefPick | null {
  const mine = ctx.classes.filter((c) => castableVia(s, c, ctx.level))
  if (mine.length === 0 || outgrown(s, ctx.classes, ctx.superseded)) return null
  const gain = lowestGain(s.at.filter((p) => mine.includes(p.cls)))
  const next = nextRung(s.name, ctx)
  return {
    name: s.name,
    ...(s.iconId === undefined ? {} : { iconId: s.iconId }),
    ...(s.line === undefined ? {} : { line: s.line }),
    category: s.upgradeCategory ?? 'other',
    ...gain,
    classes: mine,
    ...(next === undefined ? {} : { next }),
    ...(s.upgradeCategory === 'buff' && isUtilityBuff(s) ? { utility: true as const } : {})
  }
}

/**
 * The newest spell of every line the classes can cast at `level`, merged across the classes and
 * grouped by job. Rows in a group arrive newest first, then by name, so one corpus always draws
 * the same list.
 */
export function spellLineReference(
  spells: readonly UnlockSpell[],
  classes: readonly ClassAbbr[],
  level: number,
  query: LineRefQuery = {}
): LineRef {
  if (classes.length === 0) return { groups: [], count: 0, casters: 0 }
  const inEra = spells.filter((s) => s.outOfEra !== true)
  const ctx: RefContext = {
    classes,
    level,
    cap: query.cap ?? Number.POSITIVE_INFINITY,
    superseded: supersededKeys(inEra, classes, level),
    forward: forwardLadder(spells)
  }
  const picks: LineRefPick[] = []
  for (const s of inEra) {
    if (query.linesOnly === true && s.line === undefined) continue
    const pick = pickOf(s, ctx)
    if (pick !== null) picks.push(pick)
  }
  picks.sort((a, b) => b.gainedAt - a.gainedAt || a.name.localeCompare(b.name))
  const groups: LineRefGroup[] = []
  for (const r of LINE_ROLES) {
    const inRole = picks.filter((p) => r.categories.includes(p.category) && (p.utility === true) === (r.role === 'utility'))
    if (inRole.length > 0) groups.push({ role: r.role, label: r.label, picks: inRole })
  }
  return { groups, count: picks.length, casters: new Set(picks.flatMap((p) => p.classes)).size }
}
