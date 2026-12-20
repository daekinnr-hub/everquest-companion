// pets/petSheet.ts: the Pet Den's Best in slot sheet (Malkil, 2026-12-12: "Include a BiS tab as
// well, structured similar to the Gear BiS tab"): the best set for the pets' slot count from EVERY
// item in the game they can use, by the Pet Den's own Damage / Tank scores (petScore.ts).
//
// Rows pass the Gear sheet's own gate first (`bisAdmits`: excluded, Temporary, unobtainable, the era
// gate, a held copy passes), then the pets' class rule (`petUse`), and every item, the pet's own too,
// is scored at one upgrade tier. The set is picked as a whole (petBestSet.ts), never item by item.

import { bisAdmits, isLoreRow, type BisGate } from '../planner/bisSheet'
import type { GearRow } from '../planner/gear'
import { scaleGearRow } from '../planner/gearScale'
import { PAIRED_SLOTS, type EquipSlot } from '../planner/types'
import { isAmplified, type ItemUpgradeState } from '../itemUpgrade'
import { bestPetSet, rankSlots, type Ranked } from './petBestSet'
import { canPlace, currentPicks, petSlots, petUse, planValue, type PetCandidate, type PetPick, type PetWearRule, type PetWornRow } from './petPlan'
import { planRows, takeOuts, type PlanRow } from './petPlanView'
import { isTwoHand, type PetMode, type PetScoreContext } from './petScore'

/** How many next-best items a card lists: the Gear sheet's five. */
const RUNNERS_UP = 5
/** How many stronger copies may stand before an item still worth ranking for them: the set, and two copies of each better runner-up and of the pick. */
const RUNNERS_REACH = 2 * RUNNERS_UP + 1
const EPS = 1e-9

export interface PetSheetInput {
  /** every gear index row, at base */
  rows: readonly GearRow[]
  /** the tier every item is scored at, the pet's own too */
  state: ItemUpgradeState
  worn: readonly PetWornRow[]
  storage: readonly PetCandidate[]
  rule: PetWearRule
  /** how many items the pets hold (`petSlotCount`) */
  slots: number
  mode: PetMode
  ctx: PetScoreContext
  /** the era gate (gearData `eraUnconfirmed`, negated); a held copy passes it */
  admit: (row: GearRow) => boolean
  /** the tab's Era menu (`bisAdmits`' `listed`): false for a row of a release left out, a held or worn copy too; absent while every box is ticked */
  listed?: (row: GearRow) => boolean
  /** item keys the player took off this sheet */
  excluded: ReadonlySet<string>
}

/**
 * What the sheet is worked out from, as a one-entry cache's key (pets/usePetSheet.ts): every input, the tier as
 * the three things that move a stat (an amplified +11 is not the plain +11, `isAmplified`).
 */
export function petSheetKey(i: PetSheetInput): readonly unknown[] {
  return [i.rows, i.state.full, i.state.fraction, isAmplified(i.state), i.worn, i.storage, i.rule, i.slots, i.mode, i.ctx, i.admit, i.listed, i.excluded]
}

/** An item in a card: what it adds to the set in that place. */
export interface PetSheetItem {
  cand: PetCandidate
  /** you hold a copy (in storage, or worn by you); its place in words is `cand.where` */
  owned: boolean
  score: number
  /** the highest worn haste among the set's other items: this one's counts only above it */
  otherHaste: number
  /**
   * A one-hander offered in place of a two-hander comes with its best off hand (`score` is the pair's): another copy
   * of itself (`twin`) or another item, and, when the set has no pet slot free for the second hand, the set's item
   * that gives way (`displaces`). Absent on every other row.
   */
  pair?: PetSheetPair
}

/** The off hand that goes with a one-hand next best on a two-hander's card, and what makes room for it. */
export interface PetSheetPair {
  off: { cand: PetCandidate; owned: boolean }
  /** the off hand is a second copy of the main hand's item */
  twin: boolean
  /** the set's item left out to free a pet slot for the second hand; absent when a slot was free */
  displaces?: PetCandidate
}

/** What the pet wears in a card's wear slot now. */
export interface PetSheetWorn {
  /** as its check printed it */
  label: string
  /** the item at the sheet's tier and what it would add in the pick's place; absent when the data does not know it or the pet cannot use it */
  item?: { cand: PetCandidate; score: number }
}

export interface PetSheetCard {
  /** the pet slot's number, 1 up */
  order: number
  /** the wear slot and the item; absent when nothing more adds to the score */
  slot?: EquipSlot
  pick?: PetSheetItem
  worn?: PetSheetWorn
  /** the next best items for the same wear slot, the rest of the set kept */
  next: PetSheetItem[]
}

export interface PetSheet {
  cards: PetSheetCard[]
  /** the set's score, and that of what the pet wears now at the same tier */
  total: number
  now: number
  /** what the pet wears now that the set leaves out, by name */
  leftOut: string[]
  /** items a pet could wear that the Current era gate alone keeps off (`admit`: not out yet, or undated) */
  hiddenEra: number
  /** items a pet could wear that the Era menu alone keeps off (`listed`: a release unticked there) */
  hiddenReleases: number
}

/** One copy's id: the sheet knows items by key, a second copy of the same one by number. */
const copyId = (key: string, nth: number): string => `${key}#${String(nth)}`

/** The row at the sheet's tier, in the wear slots a pet can use it in (a two-hander never goes in the off hand). */
function sheetRow(row: GearRow, state: ItemUpgradeState): GearRow {
  const scaled = scaleGearRow(row, state)
  const slots = petSlots(row)
  return { ...scaled, slots: isTwoHand(row) ? slots.filter((s) => s !== 'SECONDARY') : slots }
}

/** What the pet wears, each item the data knows at the sheet's tier under its copy id. */
function wornAtTier(input: PetSheetInput): PetWornRow[] {
  const keys = new Set(input.worn.flatMap((w) => (w.candidate === null ? [] : [w.candidate.row.key])))
  const base = new Map(input.rows.filter((r) => keys.has(r.key)).map((r) => [r.key, r]))
  const copies = new Map<string, number>()
  return input.worn.map((w) => {
    const row = w.candidate === null ? undefined : base.get(w.candidate.row.key)
    if (w.candidate === null || row === undefined) return { ...w, candidate: null }
    const nth = (copies.get(row.key) ?? 0) + 1
    copies.set(row.key, nth)
    return { ...w, candidate: { ...w.candidate, id: copyId(row.key, nth), row: sheetRow(row, input.state) } }
  })
}

/** Could the set hold two of it: not Lore, and it fits two places (a paired slot, or more than one wear slot). */
function canDouble(row: GearRow): boolean {
  return !isLoreRow(row) && (row.slots.length > 1 || (PAIRED_SLOTS as readonly string[]).includes(row.slots[0]))
}

/** The copies at hand: how many the pet wears and where yours are, by item key. */
interface Holdings {
  onPet: ReadonlyMap<string, number>
  stored: ReadonlyMap<string, readonly PetCandidate[]>
  /** all of them counted: what the gate reads as held */
  held: ReadonlyMap<string, number>
}

function holdingsOf(storage: readonly PetCandidate[], worn: readonly PetWornRow[]): Holdings {
  const onPet = new Map<string, number>()
  for (const w of worn) if (w.candidate) onPet.set(w.candidate.row.key, (onPet.get(w.candidate.row.key) ?? 0) + 1)
  const stored = new Map<string, PetCandidate[]>()
  for (const c of storage) stored.set(c.row.key, [...(stored.get(c.row.key) ?? []), c])
  const held = new Map<string, number>(onPet)
  for (const [key, copies] of stored) held.set(key, (held.get(key) ?? 0) + copies.length)
  return { onPet, stored, held }
}

/** The copies of an item a set could use: the pet's, then yours, then one to go get. */
function copiesOf(row: GearRow, { onPet, stored }: Holdings): { cand: PetCandidate; owned: boolean }[] {
  const worn = onPet.get(row.key) ?? 0
  return (canDouble(row) ? [1, 2] : [1]).map((nth) => {
    const copy = nth > worn ? stored.get(row.key)?.[nth - worn - 1] : undefined
    const at = copy === undefined ? { where: '', worn: false } : { where: copy.where, worn: copy.worn, ...(copy.note === undefined ? {} : { note: copy.note }) }
    return { cand: { id: copyId(row.key, nth), label: row.name, row, onPet: nth <= worn, proc: null, ...at }, owned: copy !== undefined }
  })
}

/** What each switchable rule alone keeps off the sheet: the counts beside its control. */
type Hidden = Pick<PetSheet, 'hiddenEra' | 'hiddenReleases'>

interface Pool extends Hidden {
  cands: PetCandidate[]
  owned: ReadonlySet<string>
}

/**
 * Nothing is hidden without a way back (owner, 2026-12-15): the wearable rows the gate refuses that it admits with one
 * rule switched off. A row two rules refuse comes back by neither switch, so it is counted under neither (`bisHidden`).
 * Replaced items are removed data, never counted (owner, 2026-12-15: "we never want to see replaced items").
 */
function hiddenBy(wearable: readonly GearRow[], gate: BisGate): Hidden {
  const era = gate.admit === undefined ? null : { ...gate, admit: undefined }
  const menu = gate.listed === undefined ? null : { ...gate, listed: undefined }
  let hiddenEra = 0
  let hiddenReleases = 0
  if (era !== null || menu !== null) {
    for (const r of wearable) {
      if (bisAdmits(r, gate)) continue
      if (era !== null && bisAdmits(r, era)) hiddenEra++
      if (menu !== null && bisAdmits(r, menu)) hiddenReleases++
    }
  }
  return { hiddenEra, hiddenReleases }
}

/** Every item the sheet may use, at its tier: the pet's own first, then what you hold, so a tie goes to the copy at hand. */
function sheetPool(input: PetSheetInput, worn: readonly PetWornRow[]): Pool {
  const at = holdingsOf(input.storage, worn)
  const gate = { classes: [], deity: null, admit: input.admit, listed: input.listed, held: at.held, excluded: input.excluded }
  const wearable = input.rows.filter((r) => petUse(r, input.rule) !== null && petSlots(r).length > 0)
  const copies = wearable.filter((r) => bisAdmits(r, gate)).flatMap((r) => copiesOf(sheetRow(r, input.state), at))
  const rank = (c: { cand: PetCandidate; owned: boolean }): number => (c.cand.onPet ? 0 : c.owned ? 1 : 2)
  copies.sort((a, b) => rank(a) - rank(b))
  return { cands: copies.map((c) => c.cand), owned: new Set(copies.filter((c) => c.owned).map((c) => c.cand.id)), ...hiddenBy(wearable, gate) }
}

const hasteOf = (picks: readonly PetPick[]): number => picks.reduce((h, p) => Math.max(h, p.cand.row.stats.HASTE ?? 0), 0)

interface NextAsk {
  input: PetSheetInput
  owned: ReadonlySet<string>
  /** the off hand's ranked items, for a two-hander's card */
  offHands: readonly Ranked[]
}

/**
 * A one-hander in a two-hander's place with its best off hand (owner, 2026-12-15: Wu's Fist of Mastery scored ~50 alone
 * on the Bo Staff's card where a pair of them scores ~95, read as "never considered for Secondary"). THE SCORE IS THE
 * SET'S, like every other on the card: what the set scores with the pair in the two-hander's place, less what it scores
 * without the two-hander (`base`), so the pick's score less the pair's is what the whole set loses by taking the pair.
 * The pair holds two pet slots where the two-hander held one: when the set has no slot free, the set's item whose
 * leaving costs least gives way (each is tried, with this pair) and is named. Nothing else is moved, so the pair's
 * score is never above what the best re-built set around it would give, and never above the pick's.
 */
function bestPair(main: PetCandidate, rest: readonly PetPick[], base: number, { input, owned, offHands }: NextAsk): { score: number; pair: PetSheetPair; otherHaste: number } | null {
  const { mode, ctx, slots } = input
  // A free pet slot keeps the whole rest; otherwise one item of it leaves (none would mean no room at all).
  const rests: { kept: readonly PetPick[]; out?: PetCandidate }[] = rest.length + 2 <= slots ? [{ kept: rest }] : rest.map((p) => ({ kept: rest.filter((q) => q !== p), out: p.cand }))
  let best: { score: number; pair: PetSheetPair; otherHaste: number } | null = null
  for (const { kept, out } of rests) {
    const withMain = [...kept, { cand: main, slot: 'PRIMARY' as const }]
    const used = new Set(withMain.map((p) => p.cand.id))
    for (const { cand: off } of offHands) {
      // The pool holds a second copy only where one may be worn (`canDouble`); `canPlace` refuses a Lore Equipped twin.
      if (used.has(off.id) || !canPlace(withMain, off, 'SECONDARY')) continue
      const score = planValue([...withMain, { cand: off, slot: 'SECONDARY' }], mode, ctx) - base
      if (best !== null && score <= best.score + EPS) continue
      const pair: PetSheetPair = { off: { cand: off, owned: owned.has(off.id) }, twin: off.row.key === main.row.key, ...(out === undefined ? {} : { displaces: out }) }
      best = { score, pair, otherHaste: hasteOf([...kept, { cand: off, slot: 'SECONDARY' }]) }
    }
  }
  return best
}

/** The five best other items for a pick's wear slot, the rest of the set kept; on a two-hander's card a one-hander may bring its off hand (`bestPair`). */
function nextBest(pick: PetPick, rest: readonly PetPick[], ranked: readonly Ranked[], ask: NextAsk): PetSheetItem[] {
  const { input, owned } = ask
  const base = planValue(rest, input.mode, input.ctx)
  const used = new Set(rest.map((p) => p.cand.id))
  const otherHaste = hasteOf(rest)
  const twoHanded = pick.slot === 'PRIMARY' && isTwoHand(pick.cand.row)
  const seen = new Set([pick.cand.row.key])
  const out: PetSheetItem[] = []
  for (const { cand } of ranked) {
    if (seen.has(cand.row.key) || used.has(cand.id) || !canPlace(rest, cand, pick.slot)) continue
    seen.add(cand.row.key)
    const score = planValue([...rest, { cand, slot: pick.slot }], input.mode, input.ctx) - base
    const paired = twoHanded && !isTwoHand(cand.row) ? bestPair(cand, rest, base, ask) : null
    if (paired !== null && paired.score > Math.max(score, 0) + EPS) out.push({ cand, owned: owned.has(cand.id), score: paired.score, otherHaste: paired.otherHaste, pair: paired.pair })
    else if (score > EPS) out.push({ cand, owned: owned.has(cand.id), score, otherHaste })
  }
  // The same two items with the hands swapped are one choice: the better way round is listed.
  const pairs = new Set<string>()
  const once = (n: PetSheetItem): boolean => {
    if (n.pair === undefined) return true
    const both = [n.cand.row.key, n.pair.off.cand.row.key].sort().join('\n')
    if (pairs.has(both)) return false
    pairs.add(both)
    return true
  }
  return out
    .sort((a, b) => b.score - a.score)
    .filter(once)
    .slice(0, RUNNERS_UP)
}

/** What the pet wears where this item goes: the item itself, the one it replaces, or one that gives nothing (unknown, or unused). */
function wornIn({ pick, score, vsNow, was }: PlanRow, worn: readonly PetWornRow[], rule: PetWearRule): PetSheetWorn | undefined {
  const own = worn.find((w) => w.candidate?.id === pick.cand.id)
  if (own !== undefined) return { label: own.label, item: { cand: pick.cand, score } }
  if (was?.candidate) return { label: was.label, item: { cand: was.candidate, score: score - (vsNow ?? 0) } }
  const idle = worn.find((w) => w.slot === pick.slot && (w.candidate === null || petUse(w.candidate.row, rule) === null))
  return idle === undefined ? undefined : { label: idle.label }
}

/** The sheet: the best set for the pets' slots, each item against what the pet wears there, and the next five. */
export function petSheet(input: PetSheetInput): PetSheet {
  const { slots, mode, ctx, rule } = input
  const worn = wornAtTier(input)
  const { cands, owned, ...hidden } = sheetPool(input, worn)
  const ask = { slots, mode, ctx }
  const ranked = rankSlots(cands, ask, slots + RUNNERS_REACH)
  const picks = bestPetSet(cands, ranked, ask)
  const current = currentPicks(worn, rule, slots)
  const cards = planRows(picks, worn, { mode, ctx, rule }).map((r): PetSheetCard => {
    const { order, pick, score } = r
    const rest = picks.filter((p) => p !== pick)
    const now = wornIn(r, worn, rule)
    return {
      order,
      slot: pick.slot,
      pick: { cand: pick.cand, owned: owned.has(pick.cand.id), score, otherHaste: hasteOf(rest) },
      ...(now === undefined ? {} : { worn: now }),
      next: nextBest(pick, rest, ranked.get(pick.slot) ?? [], { input, owned, offHands: ranked.get('SECONDARY') ?? [] })
    }
  })
  for (let order = cards.length + 1; order <= slots; order++) cards.push({ order, next: [] })
  return { cards, total: planValue(picks, mode, ctx), now: planValue(current, mode, ctx), leftOut: takeOuts(picks, worn).map((w) => w.label), ...hidden }
}
