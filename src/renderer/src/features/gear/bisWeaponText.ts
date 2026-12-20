// gear/bisWeaponText.ts: THE HANDS IN WORDS on the Best in slot tab: the damage bonus, the off hand's weight, the untrained
// weapon (eqlwiki's working model, `planner/meleeModel.ts`). Pure; `bisText.ts` re-exports it.

import { BENCHMARK_HIT, BONUS_FROM_LEVEL, HAND_MODIFIER, type OffHand, type WeaponSkillGap } from '../../../../shared/planner/meleeModel'

/** What the damage bonus adds to a ratio at `level` for a weapon of DMG at most the level and delay at most 50: `hand x level^2 / 4000 / 2`. */
function bonusShare(hand: '1h' | '2h', level: number): string {
  return (level < BONUS_FROM_LEVEL ? 0 : (HAND_MODIFIER[hand] * level * level) / 4000 / BENCHMARK_HIT).toFixed(2)
}

/** The main hand's and a two-hander's damage bonus, in words (eqlwiki's working model). */
export function mainHandText(level: number): string {
  if (level < BONUS_FROM_LEVEL) return `No damage bonus below level ${String(BONUS_FROM_LEVEL)} (eqlwiki's Damage Bonus model).`
  return `Primary and a two-hander add the damage bonus every weapon gets (eqlwiki's working model: 0.8 one-hand, 1.1 two-hand x max(level, DMG) x min(delay, 50)/40 x level/100, weighed at 2 x DMG a hit): at level ${String(level)} about +${bonusShare('1h', level)} to a 1H ratio, +${bonusShare('2h', level)} to a 2H.`
}

const SKILL_SOURCE_TEXT: Readonly<Record<OffHand['source'], string>> = {
  log: 'from your log',
  wiki: 'eqlwiki Skill Dual Wield',
  measured: 'measured in game at level 55',
  unconfirmed: "the wiki's level-50 cap; above 50 it is unconfirmed"
}

/** How much the off hand counts and why: `Off hand counts 52%: dual wield 210/400 at level 50 (eqlwiki Skill Dual Wield), ...`. */
export function offHandText(o: OffHand): string {
  if (o.weight === 0) return 'Off hand counts nothing: no picked class dual wields (eqlwiki Skill Dual Wield).'
  const ambi = o.ambidexterity ? ' x 1.32 Ambidexterity' : ''
  const who = o.from === null ? ', no class picked so a 210 cap is assumed' : ''
  const attacks = o.attacksFromLog ? ', double and triple attack from your log' : ''
  const lost = o.roundFactor < 0.995 ? `, and it never triple attacks (x ${o.roundFactor.toFixed(2)}${attacks})` : ''
  const skill = o.source === 'log' ? `Dual Wield ${String(o.skill)} from your log, /400${ambi}` : `dual wield ${String(o.skill)}/400${ambi} at level ${String(o.level)} (${SKILL_SOURCE_TEXT[o.source]}${who})`
  return `Off hand counts ${String(Math.round(o.weight * 100))}%: ${skill}. It gets no damage bonus${lost}.`
}

/** The untrained-weapon warning (`meleeModel.weaponSkillGap`): it changes no score. */
export function weaponSkillText(gap: WeaponSkillGap): string {
  return `Your ${gap.skill} is ${String(gap.value)} (your best weapon skill is ${String(gap.best)}): you would miss a lot until you train it. Not counted in the score.`
}
