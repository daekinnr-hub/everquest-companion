// planner/skillMod.ts - an item's SKILL MODS, read out of its stat block's flag phrases (owner,
// 2026-11-20: "things that improve fishing skill, baking skill, etc ... searchable on the gear tab").
//
// The wiki states a skill mod as prose, and the scrape leaves it among the flags. Every shape the
// committed corpus holds (2026-11-20, seven pages):
//   Skill Mod: Fishing 5%            Skill Mod: Fishing +2% (4 Max)     Skill Mod: Baking +5%
//   Skill Mod: Pick Lock +2% (8 Max) Skill Mod: Fishing +5% (10 Max)    Skill Mod: ?
// `Skill Mod: ?` names no skill and no number, so it reads as nothing (law 1: absent, never zero), and so
// does `Skill Mod: 0` (Guard Captain's Mallet, 2026-12-10 delta): a number with no skill. The same delta
// brought the skill BEFORE the colon (`Skill Mod Channeling: 3%`, Boots of Concentration; `Skill Mod
// Block: 3%`, Chardoki Golem Frame): the same fact with its colon moved, read the same way.
// PURE: the gear index calls it once per row at build, and the Gear tab reads the answer.

/** One skill mod as the item states it. */
export interface SkillMod {
  /** the skill as written ("Fishing", "Pick Lock") - any skill, not only tradeskills */
  skill: string
  /** the percent, signed ("+5%" and a bare "5%" are both 5) */
  percent: number
  /** the "(10 Max)" part; absent when the item states none */
  cap?: number
}

// A flag entry can hold several facts in one string, so the phrase is found wherever it sits. The
// skill name must hold a letter and may not cross a ':' - that is where the next fact's key ends. The
// skill stands after the colon (group 1) or, in the second spelling, between `Skill Mod` and the colon (group 2).
const SKILL_MOD =
  /Skill\s*Mod(?:\s*:\s*([^:%()]*?[A-Za-z][^:%()]*?)\s*|\s+([A-Za-z][^:%()]*?)\s*:\s*)([+-]?\d+(?:\.\d+)?)\s*%(?:\s*\(\s*(\d+)\s*Max\s*\))?/gi

/** Every skill mod the flags state, in source order. A mod with no readable percent is left out. */
export function parseSkillMods(flags: readonly string[]): SkillMod[] {
  const out: SkillMod[] = []
  for (const flag of flags) {
    for (const m of flag.matchAll(SKILL_MOD)) {
      const skill = (m[1] ?? m[2]).trim().replace(/\s+/g, ' ')
      const cap = m[4] as string | undefined
      out.push({ skill, percent: Number(m[3]), ...(cap === undefined ? {} : { cap: Number(cap) }) })
    }
  }
  return out
}

/** `Fishing +5%` - the cell's words for one mod. */
export function skillModText(mod: SkillMod): string {
  return `${mod.skill} ${mod.percent < 0 ? '' : '+'}${String(mod.percent)}%`
}

/** The cell's words for a row: every mod, comma separated; `''` when the row states none. */
export function skillModsText(mods: readonly SkillMod[] | undefined): string {
  return (mods ?? []).map(skillModText).join(', ')
}

/** The hover's words: the same, with each cap as the wiki writes it (`Fishing +5% (10 Max)`). */
export function skillModsTitle(mods: readonly SkillMod[] | undefined): string {
  return (mods ?? []).map((m) => `${skillModText(m)}${m.cap === undefined ? '' : ` (${String(m.cap)} Max)`}`).join(', ')
}

/** The number a sort or a threshold reads: the largest percent, `undefined` when the row states none. */
export function skillModPercent(mods: readonly SkillMod[] | undefined): number | undefined {
  if (mods === undefined || mods.length === 0) return undefined
  return Math.max(...mods.map((m) => m.percent))
}

/** What a search reaches: `skill mod fishing`. The NAME only - a number is a threshold's question. */
export function skillModSearchText(mods: readonly SkillMod[] | undefined): string {
  return (mods ?? []).map((m) => `skill mod ${m.skill}`).join(' ').toLowerCase()
}

const SKILL_MOD_FLAG = /^\s*Skill\s*Mod\b/i

/**
 * The item window's split (owner, 2026-12-09, Pawbusting Gloves `Skill Mod: Offense 5 %`): the game draws a
 * skill mod on its own line under the saves, while the stat block parser leaves it among the flags. A flag
 * that IS a readable skill mod comes out as a mod; everything else, `Skill Mod: ?` included, stays a flag.
 */
export function splitSkillModFlags(flags: readonly string[]): { flags: string[]; mods: SkillMod[] } {
  const kept: string[] = []
  const mods: SkillMod[] = []
  for (const flag of flags) {
    const read = SKILL_MOD_FLAG.test(flag) ? parseSkillMods([flag]) : []
    if (read.length > 0) mods.push(...read)
    else kept.push(flag)
  }
  return { flags: kept, mods }
}
