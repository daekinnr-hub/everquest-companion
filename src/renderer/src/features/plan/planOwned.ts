// plan/planOwned.ts — WHAT THE CHARACTER ALREADY HAS, folded the two ways the route reads it
// (docs/plans/gear-progression-planner.md §2.3, §2.4; `progressionPlan.ts` rules 8 and 12).
//
// PURE, with RELATIVE value imports — the `maps/mobPins.ts` precedent — so `tests/planOwned.test.mts`
// drives it under plain node. `planData.ts` is the React half and only wires these into memos.
//
// TWO READINGS OF ONE OWNERSHIP MAP, AND THEY ARE DIFFERENT SETS ON PURPOSE (corrected 2026-08-25;
// the first cut used one set for both, and it was the wider one):
//
//   * HELD is what the route must not send you to farm: a copy the dump names, or an exaltation —
//     proof a copy is in your possession right now, melted included. NOT a bare loot line (the
//     2026-09-05 ruling on `ownedKeysOf`). That is the fold's `owned` set, the EXCLUSION (rule 8).
//   * WORN is what sets a slot's BAR and states the haste you have: copies the dump files at an
//     EQUIPPED location, and nothing else. Owner ruling, 2026-08-25: *"haste should only be
//     EQUIPPED items"* — haste and bars come from what is EQUIPPED, and a haste blade in the bank is
//     not haste you have. A looted item the dump does not name is not on your character at all
//     (sold, banked on another, melted), and a copy in a bag or the bank is not on your character
//     EITHER for this question — a bar it set would be a bar for something you are not wearing,
//     hiding every real upgrade under it, and a banked haste blade would zero the haste credit of
//     every glove in the game. The place is READ, never re-derived: `gearOwnership.ts` already
//     classified every dump row into `OwnedFact.place` off `ownership.ts placeOfLocation`, and
//     `'equipped'` is that vocabulary's own word.
//
// THE BAR AND THE CANDIDATE ARE SCORED UNDER ONE HASTE RULE (rule 12, the corrected reading): a
// row's haste is credited only above the haste you would still own with THAT slot swapped out
// (`ownedHasteOutside`), on both sides. The haste weapon's own bar therefore keeps full credit for
// its haste — swapping its slot is what loses it — and its replacement is scored with the same
// full credit, so a better haste weapon clears the bar and a hasteless one with a slightly better
// ratio does not.

import { isTemporary, type GearRow } from '../../../../shared/planner/gear'
import { PAIRED_SLOTS, type EquipSlot } from '../../../../shared/planner/types'
import {
  ownedHasteOutside,
  ownedWornOf,
  roleValue,
  wearable,
  wornHeldOutside,
  type OwnedHaste,
  type OwnedWorn,
  type PlanScope
} from '../../../../shared/planner/progressionPlan'
import { statsWithWorn } from '../../../../shared/planner/wornEffect'
import { ROLE_WEAPON_POLICY, gearHandedness, policyAdmits } from '../../../../shared/planner/roleWeights'
import { handSwingRow, isHandsWeapon } from '../../../../shared/planner/handsWeapon'
import { isLoreRow } from '../../../../shared/planner/bisSheet'
import { collectionOnly, wornHasteAt, type GearOwnershipMap, type OwnedFact } from '../gear/gearOwnership'
import { ownedNote, type OwnedNote } from '../../../../shared/owned'

/** The two sets — see the header for why they differ. */
export interface OwnedKeys {
  /** excluded as targets: you do not farm what has passed through your hands */
  held: ReadonlySet<string>
  /** sets the bars and states the owned haste: what the dump files as EQUIPPED in a real cell */
  worn: ReadonlySet<string>
  /** EQUIPPED only in a wildcard cell (`Any Slot` / `Held`): worn — its haste is haste you have —
   *  but occupying no wiki slot, so it sets NO bar (fork report, kaltinril 2026-09-04: a resist
   *  shield parked in Any Slot barred the offhand it was not in). A key worn in a real cell TOO
   *  stays in `worn`. */
  wornAny: ReadonlySet<string>
  /** how many copies of each `worn` key the dump files in real cells: two identical rings are two
   *  FINGER copies, which a paired slot's bar needs (`ownedSide`). A key it does not name is one. */
  wornCopies?: ReadonlyMap<string, number>
  /** each `worn`/`wornAny` key's EQUIPPED facts (+N, amplified): what its owned haste is read at (`ownedSide`,
   *  `wornHasteAt`). A key it does not name reads its base haste. */
  wornFacts?: ReadonlyMap<string, readonly OwnedFact[]>
  /** held ONLY in the collection book (shared/owned.ts): the advice says to take it out first */
  collected?: ReadonlySet<string>
  /** held ONLY as a melted exaltation: HELD (not a farm target) but no copy you can put on — the
   *  donor is a gem socketed into other gear (`gearOwnership.ts` rule 2), so never "equip it" */
  meltedOnly?: ReadonlySet<string>
  /** copies of a `worn` key the dump files OFF the character (bag, bank, collection...): a spare a
   *  PAIRED slot's second cell can take (`ownedUpgrades`). A key it does not name has none. */
  spare?: ReadonlyMap<string, number>
}

/**
 * One pass over the ownership map, both sets. `null` (no dump, no loot) is two empty sets.
 * A key is WORN when any of its dump facts sits at an equipped location — a copy worn AND a copy
 * banked is still worn — and HELD when the DUMP names a copy or an exaltation row proves one was
 * melted in.
 *
 * A LOOT LINE ALONE IS NOT HELD (fork ruling, kaltinril 2026-09-05: *"Looted once doesn't mean i
 * didn't accidently destroy, sell, or give it to a friend, so you can't count looted alone, i have
 * to own it"*) — the log proves a copy passed THROUGH your hands, the dump proves one is IN them,
 * and only the second is a reason to stop recommending the farm. This reverses the 2026-08-25
 * reading, which hid the Bow of the Underfoot from the very player who had lost his.
 */
export function ownedKeysOf(map: GearOwnershipMap | null): OwnedKeys {
  const held = new Set<string>()
  const worn = new Set<string>()
  const wornAny = new Set<string>()
  const wornCopies = new Map<string, number>()
  const wornFacts = new Map<string, readonly OwnedFact[]>()
  const collected = new Set<string>()
  const meltedOnly = new Set<string>()
  const spare = new Map<string, number>()
  if (map !== null) {
    for (const [key, o] of map) {
      fileWorn(key, o.facts, { worn, wornAny, wornCopies, spare })
      const equipped = o.facts.filter((fact) => fact.place === 'equipped')
      if (equipped.length > 0) wornFacts.set(key, equipped)
      if (o.owned || o.exaltations > 0) held.add(key)
      if (!o.owned && o.exaltations > 0) meltedOnly.add(key)
      if (collectionOnly(o)) collected.add(key)
    }
  }
  return {
    held,
    worn,
    wornAny,
    wornCopies,
    ...(wornFacts.size > 0 ? { wornFacts } : {}),
    ...(collected.size > 0 ? { collected } : {}),
    ...(meltedOnly.size > 0 ? { meltedOnly } : {}),
    ...(spare.size > 0 ? { spare } : {})
  }
}

/** The worn half of one key: equipped in a real cell (and how many copies, and how many spares off the
 *  character), else equipped only in a wildcard cell. */
function fileWorn(
  key: string,
  facts: readonly OwnedFact[],
  out: { worn: Set<string>; wornAny: Set<string>; wornCopies: Map<string, number>; spare: Map<string, number> }
): void {
  const inCells = facts.filter((fact) => fact.place === 'equipped' && fact.wildcard === undefined)
  if (inCells.length === 0) {
    if (facts.some((fact) => fact.place === 'equipped' && fact.wildcard === true)) out.wornAny.add(key)
    return
  }
  out.worn.add(key)
  out.wornCopies.set(key, inCells.reduce((sum, fact) => sum + fact.count, 0))
  const off = facts.reduce((sum, fact) => sum + (fact.place === 'equipped' ? 0 : fact.count), 0)
  if (off > 0) out.spare.set(key, off)
}

/** The owned side of the gap test, as the fold's two corpora fields. */
export interface OwnedSide {
  /** `PlanCorpora.ownedBestBySlot` */
  bars: ReadonlyMap<EquipSlot, number>
  /** `PlanCorpora.ownedHaste` */
  haste: readonly OwnedHaste[]
  /** `PlanCorpora.ownedWorn`: the worn effects the worn items give (one effect counts once) */
  worn?: readonly OwnedWorn[]
}

/**
 * THE BAR EACH SLOT HAS TO BEAT, AND THE HASTE YOU OWN — the half of the plan that makes it "look
 * at what I have" (owner, 2026-08-15: *"i should be able to gear my guy up, so it needs to look at
 * what I have and the best in slot"*), and the production side of `PlanCorpora.ownedBestBySlot`
 * and `PlanCorpora.ownedHaste`.
 *
 * ONE OWNED ITEM RAISES EVERY SLOT IT FITS, and the bar is the MAX rather than a sum or an average:
 * the question the fold asks is "would this beat what I would actually wear there", and what you
 * would wear there is your best. A PAIRED slot is two cells, so its bar is the weaker of the two
 * worn copies (`barsOf`). The same reading places a haste source in every slot it fits
 * (`OwnedHaste.slots`).
 *
 * BASE STATS, LIKE THE TARGETS THEY ARE COMPARED AGAINST (fold rule 6, the owner's *"base stats can
 * be used, that's fine, because we can upgrade"*). `useGearIndex` hands out the UNSCALED corpus, so
 * this is base-against-base by construction — and it has to be, because the owned copy's real `+N`
 * is a fact off the dump while a drop's tier is a thing you have not earned yet. Scoring the owned
 * side at its merged tier would raise every bar past every drop and empty the route. HASTE is apart: the owned
 * haste is the haste you wear, so it is read at the worn copy's `+N` and amplification (`wornHasteAt`, the Gear
 * tab's `equippedHaste` rule; +1 a tier, and an amplified +11 adds 10% of its +11 value).
 *
 * THE SAME CLASS GATE THE CANDIDATES ARE READ THROUGH (fold rule 13) — a bar and the item measured
 * against it must agree on which stats are live, or a warrior's INT glove would set a bar its own
 * replacement is not allowed to clear. The same survivability dial too, for the same reason: a bar
 * scored glass-cannon against candidates scored wooden would clear or block on taste alone.
 *
 * A KEY THE CORPUS HAS NO ROW FOR CONTRIBUTES NOTHING (law 1). The dump names items this scrape may
 * not describe; a row we cannot score is not a bar of zero, it is a slot this map declines to speak
 * for — which the fold then reads as a gap and keeps offering upgrades into. That is the honest
 * failure direction.
 *
 * ONE WALK OF THE WORN SET: the rows are resolved and the haste sources collected in the same pass,
 * and the bars are scored afterwards because a bar's haste term needs every source known first.
 */
export function ownedSide(
  keys: Pick<OwnedKeys, 'worn' | 'wornAny' | 'wornCopies' | 'wornFacts'>,
  byKey: ReadonlyMap<string, GearRow>,
  scope: Pick<PlanScope, 'role' | 'classes' | 'manaStat' | 'survivability'>
): OwnedSide {
  const rows: WornRow[] = []
  const haste: OwnedHaste[] = []
  const effects: GearRow[] = []
  for (const key of [...keys.worn, ...keys.wornAny]) {
    const row = byKey.get(key)
    if (row === undefined) continue
    effects.push(row)
    // A wildcard resident is worn for HASTE (it is on the character) and absent for BARS (it
    // occupies no wiki slot) — the fork report above.
    if (keys.worn.has(key)) rows.push({ row, copies: keys.wornCopies?.get(key) ?? 1 })
    // A haste WEAPON's percentage is still haste you own — swapped out of the hand, it keeps
    // granting from an Any Slot (fork ruling, 2026-09-05: "i could still toss the monsoon in one
    // of the two ANY slots to gain the haste") — so every worn source counts here, weapons
    // included. What changed is the other side: `roleValue` prices haste at NOTHING on a weapon
    // row, so a blade never wins or loses the HAND comparison on a stat the loadout keeps anyway.
    // The worn effect's haste is the item's haste too (owner, 2026-12-14; `wornEffect.ts`).
    // Read at the worn copy's +N and amplification, as the Gear tab's `equippedHaste` reads it (`wornHasteAt`):
    // Belt of the Four Winds +11 amplified is 57%. A key with no equipped facts given reads its base haste.
    const facts = keys.wornFacts?.get(key)
    const h = facts === undefined ? (statsWithWorn(row).HASTE ?? 0) : Math.max(0, ...facts.map((fact) => wornHasteAt(row, fact.tier, fact.amplified === true)))
    if (h > 0) haste.push({ haste: h, slots: row.slots })
  }
  return { bars: barsOf(rows, haste, scope), haste, worn: ownedWornOf(effects) }
}

/** A worn row and how many copies of it the dump files in real cells. */
interface WornRow {
  row: GearRow
  copies: number
}

/**
 * THE BARS, scored once every haste source is known. A single slot's bar is its best worn score. A
 * PAIRED slot (EAR, WRIST, FINGER) is two cells, and an upgrade over EITHER is one you would wear,
 * so its bar is the WEAKER of the top two worn copies — and absent, a gap, when fewer than two are
 * worn: an empty second cell takes anything. Read as the best copy, rings of AC 30 and AC 2 worn
 * and an AC 15 ring in the bank drew no advice, because the bar was the AC 30 one.
 */
function barsOf(
  rows: readonly WornRow[],
  haste: readonly OwnedHaste[],
  scope: Pick<PlanScope, 'role' | 'classes' | 'manaStat' | 'survivability'>
): Map<EquipSlot, number> {
  const tops = new Map<EquipSlot, number[]>()
  const ctx = { classes: scope.classes, manaStat: scope.manaStat, survivability: scope.survivability }
  const scoreIn = (row: GearRow, slot: EquipSlot): number => roleValue(statsWithWorn(row), scope.role, { ...ctx, slot, ownedHaste: ownedHasteOutside(haste, slot), skillMods: row.skillMods, skill: row.skill })
  for (const { row, copies } of rows) {
    for (const slot of row.slots) {
      const kept = [...(tops.get(slot) ?? []), ...Array<number>(Math.min(copies, 2)).fill(scoreIn(row, slot))]
      tops.set(slot, kept.sort((a, b) => b - a).slice(0, 2))
    }
  }
  handsWeaponBars(rows, tops, scoreIn)
  const bars = new Map<EquipSlot, number>()
  for (const [slot, [best, second]] of tops) {
    if (!isPaired(slot)) bars.set(slot, best)
    else if (second !== undefined) bars.set(slot, second)
  }
  const offhand = tops.get('SECONDARY')?.[1]
  if (wornBothHands(rows) >= 2 && offhand !== undefined) bars.set('SECONDARY', offhand)
  return bars
}

/**
 * A bare hand swings the weapon worn in Hands (Malkil, 2026-12-18; Celestial Fists, handsWeapon.ts): its swing is that
 * hand's bar. The mirror: an item in place of it in HANDS takes those swings away, so HANDS's bar is the weapon's own
 * score plus them (else gloves with a little more STR were "equip it" advice that leaves both hands with nothing).
 */
function handsWeaponBars(rows: readonly WornRow[], tops: Map<EquipSlot, number[]>, scoreIn: (row: GearRow, slot: EquipSlot) => number): void {
  const fists = rows.find(({ row }) => isHandsWeapon(row))?.row
  if (fists === undefined) return
  const swings = bareHands(rows).map((slot) => [slot, scoreIn(handSwingRow(fists), slot)] as const)
  for (const [slot, score] of swings) tops.set(slot, [score])
  const withSwings = scoreIn(fists, 'HANDS') + swings.reduce((sum, [, score]) => sum + score, 0)
  tops.set('HANDS', [Math.max(tops.get('HANDS')?.[0] ?? 0, withSwings)])
}

/**
 * THE HANDS THE DUMP LEAVES BARE, as far as it can tell (it names no hand per copy): no worn item fits a hand, both; one
 * that is not a two-hander, the hand it does not take (the main hand when it fits there, else the off hand).
 */
function bareHands(rows: readonly WornRow[]): EquipSlot[] {
  const held = rows.filter(({ row }) => row.slots.includes('PRIMARY') || row.slots.includes('SECONDARY'))
  const count = held.reduce((sum, { copies }) => sum + Math.min(copies, 2), 0)
  if (count === 0) return ['PRIMARY', 'SECONDARY']
  const [one] = held
  if (count > 1 || gearHandedness(one.row.skill) === '2h') return []
  return one.row.slots.includes('PRIMARY') ? ['SECONDARY'] : ['PRIMARY']
}

/**
 * HOW MANY WORN COPIES STATE BOTH HANDS (hunt 2026-12-11). The dump names no hand per copy, so two
 * worn weapons that each fit either hand ARE the two hands: the best one is the main hand and bars
 * PRIMARY, the second bars SECONDARY. Read as the best copy, a dual wielder's main-hand blade hid
 * every off-hand upgrade. One such weapon keeps the plain best reading (a blade and a shield, or the
 * vacra case), which is all the dump can tell.
 */
function wornBothHands(rows: readonly WornRow[]): number {
  return rows
    .filter(({ row }) => row.slots.includes('PRIMARY') && row.slots.includes('SECONDARY'))
    .reduce((sum, { copies }) => sum + Math.min(copies, 2), 0)
}

/** One thing you already own that beats what you wear — the "equip it, you idiot" advisory. */
export interface OwnedUpgrade {
  key: string
  name: string
  /** the slot it clears, at its highest-clearing score */
  slot: EquipSlot
  /** held only in the collection book: "In collection", "take it out of the collection window" (shared/owned.ts) */
  note?: OwnedNote
}

/** One owned upgrade, with the collection's words when the book is its only copy. */
function upgradeOf(keys: OwnedKeys, key: string, name: string, slot: EquipSlot): OwnedUpgrade {
  const note = keys.collected?.has(key) === true ? ownedNote('collection') : null
  return note === null ? { key, name, slot } : { key, name, slot, note }
}

/**
 * WHAT YOU OWN BUT DO NOT WEAR THAT BEATS WHAT YOU WEAR (fork ruling, kaltinril 2026-09-05: *"if i
 * have it in a bank slot and i'm an idiot it needs to tell me to equip it"*). The route excludes
 * everything HELD as a farm target — correctly, you do not farm what you have — but a banked
 * upgrade was falling into the silence between "go get" and "already worn". Same math as the gap
 * test on candidates: the held row's score in a slot, against that slot's bar, base against base,
 * through the same dial — AND THROUGH THE SAME WEAPON-SLOT POLICY (fork report, minutes after it
 * shipped without one: "it's recommending my 2h for 1h dps" — a banked two-hander is not advice a
 * 1H focus may give about the main hand, exactly as the route may not suggest one). A slot with NO
 * bar is a gap and the held item fills it. Sorted best first.
 *
 * AND THROUGH THE SAME CLASS AND DEITY GATE (fork report, kaltinril 2026-09-27: a WAR/MNK/SHM trio was told
 * to equip Windstriker, RNG only, and a PAL and an SHD shield). What sits in the bank is not what
 * the trio can wear, and the route's own `wearable` is the question, asked the route's way: a row
 * that states no classes, or a trio nobody stated, gates nothing. The deity too (hunt 2026-12-11): a
 * banked item stating `Dieties:` the character does not follow is not advised; an unknown deity passes.
 *
 * A DONOR HELD ONLY AS A MELTED EXALTATION IS NOT ADVISED (hunt 2026-12-11): it is held, so the route
 * does not send you to farm it, but there is no copy to put on (`OwnedKeys.meltedOnly`).
 *
 * NOR A TEMPORARY ITEM OR A CLASS: NONE ROW, held or not (owner, 2026-11-25, BRANCH_NOTES "Temporary
 * items" and "Class: NONE"): gone at the next camp, or worn by nobody; `bisAdmits` drops both always
 * and the route skips both. NOT `isRecommendable` whole: its unobtainable gate does not apply to a
 * copy you hold (an owned item is owned).
 *
 * A WORN ITEM IS SILENT, EXCEPT ITS SPARE IN A PAIRED SLOT (hunt 2026-12-11): a second copy off the
 * character (`OwnedKeys.spare`) can go in the other EAR, WRIST or FINGER cell, so it is read against
 * that slot's bar (the weaker worn copy) like any held row. A Lore row has no second copy to wear
 * (`isLoreRow`, the sheet's own cap), and a single slot holds one copy, so neither is advised.
 */
export function ownedUpgrades(
  keys: OwnedKeys,
  byKey: ReadonlyMap<string, GearRow>,
  side: OwnedSide,
  scope: Pick<PlanScope, 'role' | 'classes' | 'manaStat' | 'survivability' | 'deity'>
): OwnedUpgrade[] {
  const out: { up: OwnedUpgrade; score: number }[] = []
  for (const key of keys.held) {
    const found = advisableRow(keys, key, byKey, scope)
    if (found === undefined) continue
    const slots = found.spare ? found.row.slots.filter(isPaired) : found.row.slots
    const best = bestClearedSlot(found.row, slots, side, scope)
    if (best !== undefined) out.push({ up: upgradeOf(keys, key, found.row.name, best.slot), score: best.score })
  }
  return out.sort((a, b) => b.score - a.score || a.up.name.localeCompare(b.up.name)).map((o) => o.up)
}

const isPaired = (slot: EquipSlot): boolean => (PAIRED_SLOTS as readonly EquipSlot[]).includes(slot)

/** The held row the advisory may speak about, and whether it is a worn key's SPARE; undefined when silent. */
function advisableRow(
  keys: OwnedKeys,
  key: string,
  byKey: ReadonlyMap<string, GearRow>,
  who: Pick<PlanScope, 'classes' | 'deity'>
): { row: GearRow; spare: boolean } | undefined {
  const spare = keys.worn.has(key) && (keys.spare?.get(key) ?? 0) > 0
  if ((keys.worn.has(key) && !spare) || keys.wornAny.has(key) || keys.meltedOnly?.has(key) === true) return undefined
  const row = byKey.get(key)
  if (row === undefined || !heldWearable(row, who) || (spare && isLoreRow(row))) return undefined
  return { row, spare }
}

/** The route's class and deity gate, and never a Temporary or a Class: NONE row (but an unobtainable one, held, is owned). */
function heldWearable(row: GearRow, who: Pick<PlanScope, 'classes' | 'deity'>): boolean {
  return wearable(row, who.classes, who.deity) && !isTemporary(row) && row.noClass !== true
}

/** The slot a held row clears by the most, through the weapon-slot policy; undefined when it clears none. */
function bestClearedSlot(
  row: GearRow,
  slots: readonly EquipSlot[],
  side: OwnedSide,
  scope: Pick<PlanScope, 'role' | 'classes' | 'manaStat' | 'survivability'>
): { slot: EquipSlot; score: number } | undefined {
  const ctx = { classes: scope.classes, manaStat: scope.manaStat, survivability: scope.survivability }
  const policy = ROLE_WEAPON_POLICY[scope.role]
  let best: { slot: EquipSlot; score: number } | undefined
  for (const slot of slots) {
    if (!policyAdmits(policy, slot, row)) continue
    const stats = wornHeldOutside(side.worn, row, slot) ? row.stats : statsWithWorn(row)
    const score = roleValue(stats, scope.role, { ...ctx, slot, ownedHaste: ownedHasteOutside(side.haste, slot), skillMods: row.skillMods, skill: row.skill })
    const bar = side.bars.get(slot)
    if (bar !== undefined && score <= bar) continue
    if (best === undefined || score > best.score) best = { slot, score }
  }
  return best
}
