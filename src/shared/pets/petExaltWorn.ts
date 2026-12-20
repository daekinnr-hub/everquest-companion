// pets/petExaltWorn.ts: worn exaltations for the pet, ranked by what their worn effect adds to the
// pet in its own score (petScore.ts PET_WEIGHTS: Damage through STR, ATK, DEX and haste; Tank
// through AC, HP, STA, AGI, HP regen, resists; CHA, INT, WIS, mana and mana regen nothing).
//
// A Worn Exaltation gives its donor's WORN EFFECT, a spell ("Razing Sword of Skarlon" gives Serpent
// Sight), not the donor's stats. So the value is read off the spell's effect lines (spells.json,
// through the spell lookup) by the one reader the gear sheets share, `planner/wornEffect.wornStats`
// (`spellStatGrants` for the stat lines, the pool reader for `per tick` regen, the `HP regen` /
// `MP regen` spelling). A sight or breath effect adds nothing a pet score counts, so it is left off
// the list. A ramp is read at the pet's level (a worn effect's level is the item's, which no source states).
//
// Owner's ruling (2026-12-04): worn stat exaltations show as helping (stats count on pets), though
// no one has yet checked that a worn exaltation on PET gear counts (plans/2026-12-04-pets-tab.md "Open tests").
// Same-name worn effects do not stack, so a family counts once on the pet (MEASURED.md
// "Exaltations"); one physical exaltation goes in one place.

import type { GearEffect, GearStats } from '../planner/gear'
import { statsText, wornFamily as familyOfName, wornStats } from '../planner/wornEffect'
import { setValue, type PetMode, type PetScoreContext, type Placed } from './petScore'
import { exaltationEffect, socketEffect, type OwnedPetExaltation, type PetExaltItem } from './petExalt'
import { exaltationFits, type AdviceContext, type ExaltationOffer } from './petExaltAdvice'

// The reader and the words live in `planner/wornEffect.ts` (the gear sheets count worn effects too).
export { statsText, wornStats }

/** What the worn scoring needs beside the advice context. */
export interface WornContext extends AdviceContext {
  /** a spell's effect lines by name, or undefined until the lookup answers */
  effectsOf: (spell: string) => readonly string[] | undefined
  mode: PetMode
  ctx: PetScoreContext
  /** the pet's items as placed, the set an effect adds to */
  placed: readonly Placed[]
}

/** What one worn effect adds to the pet's set, in both modes. */
export interface WornValue {
  stats: GearStats
  damage: number
  tank: number
}

const levelOf = (wc: WornContext): number => wc.petLevel ?? 50

/** A worn effect's worth to the pet: its stats added to the pet's set, over the set alone. */
export function wornValue(effect: GearEffect | null, wc: WornContext): WornValue | null {
  if (effect === null) return null
  const lines = wc.effectsOf(effect.name)
  if (lines === undefined) return null
  const stats = wornStats(lines, levelOf(wc))
  const host = wc.placed[0]?.row
  if (host === undefined) return { stats, damage: 0, tank: 0 }
  // The effect as a stats-only item in a non-weapon slot, so it adds to the set and never swings.
  const extra: Placed = { slot: 'NECK', row: { ...host, stats, effects: [], skill: undefined } }
  const gain = (mode: PetMode): number => setValue([...wc.placed, extra], mode, wc.ctx) - setValue(wc.placed, mode, wc.ctx)
  return { stats, damage: gain('damage'), tank: gain('tank') }
}

const scoreIn = (v: WornValue | null, mode: PetMode): number => (v === null ? 0 : mode === 'tank' ? v.tank : v.damage)
const EPS = 1e-6

/** A worn effect's family: its name, a trailing rank cut ("Flowing Thought I" and II are one). */
export function wornFamily(effect: GearEffect | null): string | null {
  return effect === null ? null : familyOfName(effect.name)
}

/** The worn families already on the pet, per item: what each item's Worn socket gives now (or likely gives). */
function familiesOnPet(items: readonly PetExaltItem[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const it of items) {
    const s = it.sockets.find((x) => x.kind === 'Worn')
    const fam = s ? wornFamily(socketEffect(s).effect) : null
    if (fam !== null) out.set(it.cand.id, fam)
  }
  return out
}

/** One owned worn exaltation with its worth to the pet. */
export interface WornOffer extends ExaltationOffer {
  value: WornValue
}

export interface WornAdvice {
  item: PetExaltItem
  now: { effect: GearEffect | null; sure: boolean; value: WornValue | null }
  /** the exaltations that fit this Worn socket and add to the pet, best first in the card's mode */
  offers: WornOffer[]
  best: WornOffer | null
}

function wornOffers(item: PetExaltItem, exaltations: readonly OwnedPetExaltation[], wc: WornContext, blocked: ReadonlySet<string>): WornOffer[] {
  const out: WornOffer[] = []
  const seen = new Set<string>()
  for (const exaltation of exaltations) {
    const effect = exaltationFits(exaltation, item, 'Worn', wc)
    const fam = wornFamily(effect)
    if (effect === null || fam === null || blocked.has(fam) || seen.has(exaltation.name)) continue
    const value = wornValue(effect, wc)
    if (value === null || scoreIn(value, wc.mode) <= EPS) continue
    seen.add(exaltation.name)
    out.push({ exaltation, effect, value })
  }
  const cost = (g: OwnedPetExaltation): number => (g.host === null ? 0 : g.host.worn ? 2 : 1)
  return out.sort((a, b) => scoreIn(b.value, wc.mode) - scoreIn(a.value, wc.mode) || cost(a.exaltation) - cost(b.exaltation) || a.exaltation.name.localeCompare(b.exaltation.name))
}

/** Each pet item's Worn socket: what it gives now and the owned worn exaltation that adds most to the pet. */
export function wornAdvice(items: readonly PetExaltItem[], exaltations: readonly OwnedPetExaltation[], wc: WornContext): WornAdvice[] {
  const onPet = familiesOnPet(items)
  const takenExaltations = new Set<string>()
  const out: WornAdvice[] = []
  for (const item of items) {
    const sock = item.sockets.find((s) => s.kind === 'Worn')
    if (sock === undefined || sock.content.state === 'closed') continue
    const { effect, sure } = socketEffect(sock)
    const value = wornValue(effect, wc)
    // A family already in force in another pet item would not stack.
    const blocked = new Set([...onPet].filter(([id]) => id !== item.cand.id).map(([, f]) => f))
    const offers = wornOffers(item, exaltations, wc, blocked).filter((o) => !takenExaltations.has(o.exaltation.id))
    const top = offers[0] ?? null
    const best = top !== null && scoreIn(top.value, wc.mode) > scoreIn(value, wc.mode) + EPS ? top : null
    if (best) {
      takenExaltations.add(best.exaltation.id)
      onPet.set(item.cand.id, wornFamily(best.effect) ?? '')
    }
    out.push({ item, now: { effect, sure, value }, offers: offers.slice(0, 5), best })
  }
  return out
}

/** One row of the ranked list: an owned worn exaltation (its cheapest copy), its worth, the pet items it fits. */
export interface WornExaltationRow {
  exaltation: OwnedPetExaltation
  effect: GearEffect
  value: WornValue
  /** the pet slot numbers whose Worn socket it may go in */
  fits: number[]
}

/** Every owned worn exaltation that adds to the pet in either mode, best first in the card's mode. */
export function wornExaltationRows(items: readonly PetExaltItem[], exaltations: readonly OwnedPetExaltation[], wc: WornContext): WornExaltationRow[] {
  const out: WornExaltationRow[] = []
  const seen = new Set<string>()
  for (const exaltation of exaltations) {
    const effect = exaltationEffect(exaltation.row, 'Worn')
    if (effect === null || seen.has(exaltation.name)) continue
    const value = wornValue(effect, wc)
    if (value === null || (value.damage <= EPS && value.tank <= EPS)) continue
    seen.add(exaltation.name)
    const fits = items.filter((it) => it.sockets.some((s) => s.kind === 'Worn' && s.content.state !== 'closed') && exaltationFits(exaltation, it, 'Worn', wc) !== null).map((it) => it.order)
    out.push({ exaltation, effect, value, fits })
  }
  return out.sort((a, b) => scoreIn(b.value, wc.mode) - scoreIn(a.value, wc.mode) || a.exaltation.name.localeCompare(b.exaltation.name))
}

/** The worn effect names to look up: every owned exaltation's and every pet item's. */
export function wornSpellNames(items: readonly PetExaltItem[], exaltations: readonly OwnedPetExaltation[]): string[] {
  const names = new Set<string>()
  for (const g of exaltations) {
    const e = exaltationEffect(g.row, 'Worn')
    if (e) names.add(e.name)
  }
  for (const it of items) {
    const s = it.sockets.find((x) => x.kind === 'Worn')
    const e = s ? socketEffect(s).effect : null
    if (e) names.add(e.name)
  }
  return [...names].sort()
}

/** The pet items as placed items, the set a worn effect is weighed against. */
export function placedOfItems(items: readonly PetExaltItem[]): Placed[] {
  return items.map((it) => ({ slot: it.slot, row: it.cand.row }))
}
