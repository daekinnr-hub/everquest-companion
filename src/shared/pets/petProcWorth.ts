// pets/petProcWorth.ts: what a proc does for the pet, so every proc list in the Pet Den ranks by
// it (owner's choice via the coordinator, 2026-12-05: "rank proc exaltations by what the proc does,
// not by required level"; before it Dismiss Summoned at 30 ranked above Haste at 25). The order:
//
//   1. DAMAGE and BOOST, by size on one scale, damage per proc. Damage is the spell's own figure at
//      the pet's level, DoT ticks included (`spellMetricsAt`, the reader the spell card uses). A
//      boost is a beneficial proc that lands on the pet and adds melee damage: haste in percent,
//      plus STR, ATK and DEX at the pet's own weights (petScore.ts `PET_WEIGHTS.damagePct`). Its
//      worth is that percent of the pet's melee damage per second over the buff's length, capped at
//      `BOOST_SEC_CAP`. Worn haste is NOT subtracted: whether a haste proc stacks with worn haste on
//      a pet is not measured, and the owner runs a Haste proc beside a hasted belt.
//   2. DEBUFFS: a detrimental proc that lowers the target's AC, a stat, a resist or its attack
//      speed (a slow).
//   3. UTILITY: the rest. A damage proc that hits only one kind of mob (Dismiss Summoned: only
//      Construct/Elemental; the Undead and Animal lines) is utility, with the kind in its words.
//   4. UNKNOWN: the spell list does not have it, or its lookup has not answered yet.
//
// Required level is the GATE (a proc fires at or under the pet's level, petExaltAdvice `procFires`)
// and only a TIE-BREAK in the order; the callers add it after `compareProcWorth`. Pure: the spell
// facts come in from the renderer's lookup (`window.eq.lookupSpell`).

import type { SpellDetail } from '../spellDetail'
import { spellMetricsAt } from '../spellMetrics'
import { parseDurationMs } from '../spellDuration'
import { SPELL_STAT_LABEL, spellStatGrants, type SpellStatGrant, type SpellStatKey } from '../spellStats'
import { bareRound, damageValue, PET_WEIGHTS, type PetScoreContext, type Placed } from './petScore'

export type ProcKind = 'damage' | 'boost' | 'debuff' | 'utility' | 'unknown'

/** The spell facts a proc's worth is read from: the spell lookup's own answer. */
export type ProcSpell = Pick<SpellDetail, 'found' | 'effects' | 'targetType' | 'nature' | 'durationText'>

export interface ProcWorth {
  kind: ProcKind
  /** damage per proc, for damage and boost; 0 for the rest */
  value: number
  /** what it does, in words ("469 damage over 42 s", "haste 33%, 3 ticks", "lowers Magic resist") */
  text: string
}

/** A proc's worth by its effect (spell) name. */
export type ProcWorthOf = (effect: string) => ProcWorth

/** What the worth is read at: the pet's level, and its melee damage per second (what a boost multiplies). */
export interface ProcScale {
  level: number
  hitPerSec: number
}

/**
 * The longest a boost counts per proc. MEASURED.md "Stats, combat, procs": about 0.81 procs a
 * minute over both hands, so one weapon procs about every 150 s; a buff that lasts longer is
 * refreshed before it ends, so the extra length adds nothing per proc (a permanent one included).
 */
export const BOOST_SEC_CAP = 150

/** The Pet Guide's attack delay for most pet tiers, in tenths of a second; used when no pet is picked. */
const DEFAULT_DELAY = 30

/** No pet level known: the worn reader's level (petExaltWorn). */
const DEFAULT_LEVEL = 50

/** The targets a damage proc hits any mob through. Others name one kind (Undead, Summoned, Animal). */
const ANY_MOB = new Set(['single', 'bolt', 'lifetap', 'targeted ae', 'pb ae', 'line of sight'])

/** What a debuff can lower: the stats, AC and resists, and attack speed (a slow). */
const DEBUFF_KEYS: ReadonlySet<SpellStatKey> = new Set(['AC', 'STR', 'STA', 'AGI', 'DEX', 'ATTACK', 'HASTE', 'SV_FIRE', 'SV_COLD', 'SV_MAGIC', 'SV_POISON', 'SV_DISEASE', 'SV_ALL'])

const KIND_RANK: Readonly<Record<ProcKind, number>> = { damage: 0, boost: 0, debuff: 1, utility: 2, unknown: 3 }

const UNKNOWN: ProcWorth = { kind: 'unknown', value: 0, text: '' }

/** The scale for these pets and their items: the pet level, and damage per main-hand round over the delay. */
export function procScale(level: number | null, ctx: PetScoreContext, delays: readonly (number | null)[], placed: readonly Placed[]): ProcScale {
  // A pet whose delay no source states (the epic pet, null) is left out of the average.
  const known = delays.filter((d): d is number => d !== null)
  const tenths = known.length ? known.reduce((a, b) => a + b, 0) / known.length : DEFAULT_DELAY
  return { level: level ?? DEFAULT_LEVEL, hitPerSec: (bareRound(ctx) + damageValue(placed, ctx)) / (tenths / 10) }
}

const anyMob = (target: string | undefined): boolean => target === undefined || ANY_MOB.has(target.trim().toLowerCase())

function damageOf(spell: ProcSpell, level: number): { total: number; overSec: number | undefined } {
  const m = spellMetricsAt({ effects: spell.effects, targetType: spell.targetType, durationMs: parseDurationMs(spell.durationText) }, level)
  return { total: m?.damage ?? 0, overSec: m?.dot ? m.overSec : undefined }
}

const DAMAGE_PCT: Partial<Record<SpellStatKey, number>> = PET_WEIGHTS.damagePct

/** Percent more melee damage per unit of a grant: haste 1 per percent (petScore's `1 + haste`), STR/ATK/DEX the pet weights. */
function boostWeight(g: SpellStatGrant): number {
  if (g.key === 'HASTE' || g.key === 'HASTE_V2') return g.percent ? 1 : 0
  return g.percent ? 0 : (DAMAGE_PCT[g.key] ?? 0)
}

/** The percent more melee damage a beneficial proc gives the pet, and its grants in words. */
function boostOf(grants: readonly SpellStatGrant[]): { pct: number; words: string[] } {
  let pct = 0
  const words: string[] = []
  for (const g of grants) {
    const w = g.amount > 0 ? boostWeight(g) : 0
    if (w === 0) continue
    pct += g.amount * w
    words.push(g.percent ? `haste ${String(Math.round(g.amount))}%` : `${SPELL_STAT_LABEL[g.key] ?? g.key} +${String(Math.round(g.amount))}`)
  }
  return { pct, words }
}

/** How long a boost counts, in seconds: its length at most `BOOST_SEC_CAP`; a permanent one the cap. */
function boostSec(durationText: string | undefined): number {
  if (/permanent/i.test(durationText ?? '')) return BOOST_SEC_CAP
  return Math.min((parseDurationMs(durationText) ?? 0) / 1000, BOOST_SEC_CAP)
}

function detrimentalWorth(spell: ProcSpell, level: number): ProcWorth {
  const dmg = damageOf(spell, level)
  if (!anyMob(spell.targetType)) {
    const only = `only hits ${spell.targetType ?? ''}`
    return { kind: 'utility', value: 0, text: dmg.total > 0 ? `${String(Math.round(dmg.total))} damage, ${only}` : only }
  }
  if (dmg.total > 0) return { kind: 'damage', value: dmg.total, text: `${String(Math.round(dmg.total))} damage${dmg.overSec ? ` over ${String(dmg.overSec)} s` : ''}` }
  const lowered = spellStatGrants(spell.effects, level).filter((g) => g.amount < 0 && DEBUFF_KEYS.has(g.key))
  if (lowered.length === 0) return { kind: 'utility', value: 0, text: '' }
  const words = lowered.map((g) => (g.key === 'HASTE' ? `slows ${String(Math.round(-g.amount))}%` : `lowers ${SPELL_STAT_LABEL[g.key] ?? g.key}`))
  return { kind: 'debuff', value: 0, text: [...new Set(words)].join(', ') }
}

/** What one proc does for the pet, read at the scale's level. */
export function procWorth(spell: ProcSpell | undefined, scale: ProcScale): ProcWorth {
  if (spell?.found !== true) return UNKNOWN
  if (spell.nature === 'detrimental') return detrimentalWorth(spell, scale.level)
  if (spell.nature !== 'beneficial') return UNKNOWN
  const boost = boostOf(spellStatGrants(spell.effects, scale.level))
  if (boost.pct <= 0) return { kind: 'utility', value: 0, text: '' }
  const sec = boostSec(spell.durationText)
  const said = spell.durationText ?? ''
  const length = said !== '' && !/instant/i.test(said) ? `, ${said}` : ''
  return { kind: 'boost', value: (scale.hitPerSec * sec * boost.pct) / 100, text: `${boost.words.join(', ')}${length}` }
}

/** Better first: damage and boost by size, then debuffs, then utility, then unknown. Ties are the caller's (required level). */
export function compareProcWorth(a: ProcWorth, b: ProcWorth): number {
  return KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.value - a.value
}

/** A proc as the lists hold it: its effect (spell) name and required level. */
export interface ProcRef {
  name: string
  reqLevel?: number
}

/** Two procs in the lists' order: what they do for the pet, then the higher required level (only a tie-break). */
export function compareProcs(worthOf: ProcWorthOf, a: ProcRef, b: ProcRef): number {
  return compareProcWorth(worthOf(a.name), worthOf(b.name)) || (b.reqLevel ?? 0) - (a.reqLevel ?? 0)
}

/** A worth memoized per effect name over one spell lookup and one scale. */
export function procWorthOf(spellOf: (name: string) => ProcSpell | undefined, scale: ProcScale): ProcWorthOf {
  const memo = new Map<string, ProcWorth>()
  return (effect) => {
    let w = memo.get(effect)
    if (w === undefined) {
      w = procWorth(spellOf(effect), scale)
      // A lookup that has not answered is not remembered: the next call may have the facts.
      if (spellOf(effect) !== undefined) memo.set(effect, w)
    }
    return w
  }
}

/** The worth in words beside a proc's name, or '' when there is nothing to say. */
export function worthWords(w: ProcWorth): string {
  return w.text === '' ? '' : ` (${w.text})`
}
