// pets/petPlan.ts: the Pets tab's derivations: what in the character's own storage a pet can
// wear, which of it to give the pet for its slot count, and the storage table's search.
//
// Storage is ONE character's own `/outputfile inventory` (owner, 2026-12-04: one character per
// server, never alts): worn, bags, bank, shared bank, key rings. The pet's own gear is not in that
// file; it comes from `/pet inventory check` (CharacterSnap.petGear).
//
// THE CLASS RULE (owner's test, 2026-12-04, the in-game Pet window): a pet uses an item its own two
// classes can wear OR one your CURRENT loadout's classes can wear. Sode of Empowerment +6 (MNK only)
// applied on Zenektik with MNK in the loadout (STR 222, STA 177, AGI 149, DEX 134) and sat red and
// unused on Gebeker without MNK (each exactly 13 lower). An item neither can wear stays in the pet
// inventory unused, so the tab warns about it.

import type { CarryRow } from '../carryAll'
import type { ClassAbbr } from '../classCombo'
import { itemBaseName } from '../itemStats'
import { scaleGearRow } from '../planner/gearScale'
import type { GearRow } from '../planner/gear'
import type { EquipSlot } from '../planner/types'
import { parseItemName } from '../outputs/inventory'
import { upgradeStateForTier } from '../itemUpgrade'
import type { PetGearRead } from '../characterTypes'
import { carryCopy, COLLECTION_LANE, IN_COLLECTION, ownedNote, type OwnedNote } from '../owned'
import { isTwoHand, itemValue, meleeRatio, setValue, type PetMode, type PetScoreContext, type Placed } from './petScore'
import { procOfCopy, procTooHigh, socketedProcExaltations, type PetProc } from './petProcs'
import { copyKey, notedProc, notedSocketsFor, type PetCopySockets, type PetSocketRecord } from './petSockets'

/** One copy of an item the pet could be given: on the pet now, or somewhere in storage. */
export interface PetCandidate {
  /** unique per copy */
  id: string
  /** the name as the game spells it, ` +N` kept */
  label: string
  /** the row at this copy's +N */
  row: GearRow
  /** where it is, in words ("Bank 9, slot 1", "On pet: Primary") */
  where: string
  onPet: boolean
  /** worn by the player now */
  worn: boolean
  /** the proc this copy fires: the socketed exaltation's when the dump shows one, else the item's own */
  proc: PetProc | null
  /** a pet weapon the game refused its proc since the newest check (petProcs `refusedProcIds`) */
  refused?: boolean
  /** a pet copy's sockets as a bag readout or a note by hand recorded them (petSockets.ts) */
  sockets?: PetCopySockets
  /** a piece from a place with words of its own (shared/owned.ts `ownedNote`): "In collection", "take it out of the collection window" */
  note?: OwnedNote
}

export type PetUse = 'pet' | 'you' | null

/** What decides the class rule: each chosen pet's class pair, and your current classes. */
export interface PetWearRule {
  pairs: readonly (readonly ClassAbbr[])[]
  mine: readonly ClassAbbr[]
}

/** 'pet' when every chosen pet's own classes can wear it; 'you' when some pet uses it through your classes; else null (unused). */
export function petUse(row: GearRow, rule: PetWearRule): PetUse {
  if (row.classes.length === 0 || rule.pairs.length === 0) return null
  let viaYou = false
  for (const pair of rule.pairs) {
    if (row.classes.some((c) => pair.includes(c))) continue
    if (!row.classes.some((c) => rule.mine.includes(c))) return null
    viaYou = true
  }
  return viaYou ? 'you' : 'pet'
}

/** Why an item on the pet goes unused: the classes that would make it count. */
export function unusedText(row: GearRow): string {
  const cls = row.classes.length > 4 ? `one of ${row.classes.join(' ')}` : row.classes.join(' or ')
  return row.classes.length === 0 ? 'not used: the item states no classes' : `not used: needs ${cls} in your loadout`
}

// ---- where a copy is -----------------------------------------------------------------------

const PLACE_RULES: readonly [RegExp, (m: RegExpExecArray) => string][] = [
  [/^General (\d+)-Slot(\d+)$/, (m) => `Bag ${m[1]}, slot ${m[2]}`],
  [/^General (\d+)$/, (m) => `General slot ${m[1]}`],
  [/^Bank(\d+)-Slot(\d+)$/, (m) => `Bank ${m[1]}, slot ${m[2]}`],
  [/^Bank(\d+)$/, (m) => `Bank slot ${m[1]}`],
  [/^SharedBank(\d+)-Slot(\d+)$/, (m) => `Shared bank ${m[1]}, slot ${m[2]}`],
  [/^SharedBank(\d+)$/, (m) => `Shared bank slot ${m[1]}`]
]

/** A dump location in words. A key ring row reads as its ring ("Equipment key ring"). */
export function placeText(row: Pick<CarryRow, 'location' | 'lane'>): string {
  if (row.lane === COLLECTION_LANE) return IN_COLLECTION
  if (row.lane === 'keyring') {
    const ring = row.location.split(' / ').pop() ?? ''
    return ring === 'Augmentation' ? 'Exaltations storage' : `${ring} key ring`.trim()
  }
  const socket = /^(.*)-Slot(7|8|9|10)$/.exec(row.location)
  if (socket) return `${placeText({ location: socket[1], lane: row.lane })}, ${SOCKET_WORDS[socket[2]]} socket`
  for (const [re, say] of PLACE_RULES) {
    const m = re.exec(row.location)
    if (m) return say(m)
  }
  return row.lane === 'worn' ? `Worn: ${row.location}` : row.location
}

const SOCKET_WORDS: Readonly<Record<string, string>> = { '7': 'focus', '8': 'click', '9': 'worn', '10': 'proc' }

/** The lanes that are this character's own storage. */
const STORAGE_LANES = new Set(['worn', 'bags', 'bank', 'keyring', COLLECTION_LANE])

/** The gear index keyed the way a dump name joins it (`itemKey`: base name, lowercased). */
export function gearByKey(rows: readonly GearRow[]): Map<string, GearRow> {
  const out = new Map<string, GearRow>()
  for (const r of rows) out.set(r.key, r)
  return out
}

function scaledCopy(name: string, byKey: ReadonlyMap<string, GearRow>): GearRow | null {
  const p = parseItemName(name)
  if (p.exaltation) return null
  const row = byKey.get(itemBaseName(p.base).toLowerCase())
  if (row === undefined || row.slots.length === 0) return null
  return scaleGearRow(row, upgradeStateForTier(p.tier))
}

/** Every equippable copy in the character's storage, at its +N. */
export function storageCandidates(carry: readonly CarryRow[], byKey: ReadonlyMap<string, GearRow>): PetCandidate[] {
  const out: PetCandidate[] = []
  const exaltations = socketedProcExaltations(carry, byKey)
  for (const c of carry) {
    if (!STORAGE_LANES.has(c.lane) || c.name.endsWith(' (Ornamentation)') || /-Slot\d+-Slot\d+$/.test(c.location)) continue
    if (c.lane === 'worn' && c.location.includes('-Slot')) continue
    const row = scaledCopy(c.name, byKey)
    if (row === null) continue
    const proc = procOfCopy(row, exaltations.get(c.line), byKey)
    const note = ownedNote(c.lane, carryCopy(c))
    out.push({ id: `inv:${String(c.line)}`, label: c.name, row, where: placeText(c), onPet: false, worn: c.lane === 'worn', proc, ...(note === null ? {} : { note }) })
  }
  return out
}

/** The collection book's pieces (shared/owned.ts `collectionCarryRows`) less any the pet's check shows it
 *  wearing: a piece on the pet is not in the export either, so the book's rule alone would call it collected. */
export function collectedNotOnPet(rows: readonly CarryRow[], gear: PetGearRead | null): CarryRow[] {
  if (gear === null || gear.items.length === 0) return [...rows]
  const onPet = new Set(gear.items.map((it) => copyKey(it.name).split('|')[0]))
  return rows.filter((r) => !onPet.has(copyKey(r.name).split('|')[0]))
}

// ---- the pet's own gear ---------------------------------------------------------------------

/** The game's slot word in `/pet inventory check` to the item slot. */
const PET_SLOT_WORDS: Readonly<Record<string, EquipSlot>> = {
  primary: 'PRIMARY', secondary: 'SECONDARY', range: 'RANGE', ammo: 'AMMO', head: 'HEAD', face: 'FACE',
  ear: 'EAR', neck: 'NECK', shoulders: 'SHOULDERS', back: 'BACK', chest: 'CHEST', arms: 'ARMS',
  wrist: 'WRIST', hands: 'HANDS', fingers: 'FINGER', finger: 'FINGER', waist: 'WAIST', legs: 'LEGS', feet: 'FEET'
}

export function petSlotOfWord(word: string): EquipSlot | null {
  return PET_SLOT_WORDS[word.trim().toLowerCase()] ?? null
}

/** One row of the pet's check, joined to the item data when the name is known. */
export interface PetWornRow {
  slotWord: string
  slot: EquipSlot | null
  label: string
  candidate: PetCandidate | null
}

/**
 * The check's rows joined to the item data. The check names no exaltations, so a copy on the pet carries its
 * base proc unless the socket record (a bag readout or a note, petSockets.ts) says what is in it.
 */
export function petWornRows(gear: PetGearRead | null, byKey: ReadonlyMap<string, GearRow>, sockets: PetSocketRecord | null = null): PetWornRow[] {
  if (gear === null) return []
  const copies = new Map<string, number>()
  return gear.items.map((it, i) => {
    const row = scaledCopy(it.name, byKey)
    const key = copyKey(it.name)
    const nth = copies.get(key) ?? 0
    copies.set(key, nth + 1)
    const noted = notedSocketsFor(sockets, it.name, nth, byKey)
    const proc = row === null ? null : notedProc(row, noted, byKey)
    const candidate = row === null ? null : { id: `pet:${String(i)}`, label: it.name, row, where: `On pet: ${it.slot}`, onPet: true, worn: false, proc: proc === undefined ? procOfCopy(row, undefined, byKey) : proc, sockets: { nth, noted } }
    return { slotWord: it.slot, slot: petSlotOfWord(it.slot), label: it.name, candidate }
  })
}

/** The pet's current copies, for the plan's pool. */
export function wornCandidates(rows: readonly PetWornRow[]): PetCandidate[] {
  const out: PetCandidate[] = []
  for (const r of rows) if (r.candidate !== null) out.push(r.candidate)
  return out
}

// ---- the plan ------------------------------------------------------------------------------

const PAIRED: ReadonlySet<EquipSlot> = new Set<EquipSlot>(['EAR', 'WRIST', 'FINGER'])

/**
 * Pets never use the Range or Ammo slot: they do not shoot (Malkil, 2026-12-08: Best gear gave the
 * pet Bow of the Underfoot +10 for Range on its stats, taking one of its few slots). The plan never
 * fills either, the storage table and the wishlist leave items that fit only there out, and a bow
 * the pet holds now is a Take out.
 */
const NO_PET_SLOTS: ReadonlySet<EquipSlot> = new Set<EquipSlot>(['RANGE', 'AMMO'])

/** The wear slots a pet can use an item in: its own slots without Range and Ammo. */
export const petSlots = (row: GearRow): EquipSlot[] => row.slots.filter((s) => !NO_PET_SLOTS.has(s))

function slotFree(slot: EquipSlot, picks: readonly Placed[]): boolean {
  const used = picks.filter((p) => p.slot === slot).length
  if (used >= (PAIRED.has(slot) ? 2 : 1)) return false
  const main = picks.find((p) => p.slot === 'PRIMARY')
  if (slot === 'SECONDARY' && main !== undefined && isTwoHand(main.row)) return false
  return true
}

/** One pick: the copy and the wear slot it goes in. */
export interface PetPick {
  cand: PetCandidate
  slot: EquipSlot
}

export interface PetPlanInput {
  pool: readonly PetCandidate[]
  slots: number
  mode: PetMode
  ctx: PetScoreContext
  /** what the pet wears now and uses (`currentPicks`): always a candidate answer, so the plan never scores below it */
  current?: readonly PetPick[]
}

/** The picks as items placed in pet slots: what the scorers take. */
export const placedOfPicks = (picks: readonly PetPick[]): Placed[] => picks.map((p) => ({ slot: p.slot, row: p.cand.row }))
const valueOfPicks = (picks: readonly PetPick[], input: PetPlanInput): number => setValue(placedOfPicks(picks), input.mode, input.ctx)
const EPS = 1e-9
/** A ceiling on improving moves; each one raises the score, so a plan settles long before it. */
const MAX_STEPS = 40
/**
 * A swap must raise the set's score by this share at least: trading Sode of Empowerment (13 STA,
 * AGI, AC 16) for a pendant worth 0.7 damage a round (0.5%) is no advice (the owner's set,
 * 2026-12-04). Adding into an empty pet slot loses nothing, so any real gain counts there.
 */
const MIN_SWAP_SHARE = 0.01

/** Lore Equipped: the pet wears one copy at most (patch 2026-09-15, "pets respect Lore Equipped"). */
const loreEquipped = (row: GearRow): boolean => row.flags.some((f) => f.toLowerCase() === 'lore equipped')

/** May `cand` join `picks` in this wear slot: one a pet uses, free, no second copy of a Lore Equipped item, the hands not blocked. */
export function canPlace(picks: readonly PetPick[], cand: PetCandidate, slot: EquipSlot): boolean {
  if (NO_PET_SLOTS.has(slot)) return false
  const placed = placedOfPicks(picks)
  if (!slotFree(slot, placed)) return false
  if (loreEquipped(cand.row) && picks.some((p) => p.cand.row.key === cand.row.key)) return false
  // A two-hander needs the off hand empty.
  return !(slot === 'PRIMARY' && isTwoHand(cand.row) && placed.some((p) => p.slot === 'SECONDARY'))
}

/** A set one move away, and whether the move takes something out (a swap) or only adds. */
interface Move {
  set: PetPick[]
  swap: boolean
}

/** The sets one move away that put `cand` in `slot`: into a free pet slot, or in place of one pick (a two-hander also frees the off hand). */
function movesFor(picks: readonly PetPick[], cand: PetCandidate, slot: EquipSlot, slots: number): Move[] {
  const out: Move[] = []
  const pick: PetPick = { cand, slot }
  if (picks.length < slots && canPlace(picks, cand, slot)) out.push({ set: [...picks, pick], swap: false })
  const twoHand = slot === 'PRIMARY' && isTwoHand(cand.row)
  for (let i = 0; i < picks.length; i++) {
    const rest = picks.filter((p, j) => j !== i && !(twoHand && p.slot === 'SECONDARY'))
    if (canPlace(rest, cand, slot)) out.push({ set: [...rest, pick], swap: true })
  }
  return out
}

/** The pool's one-hand melee weapons that go in this hand. */
const handWeapons = (pool: readonly PetCandidate[], slot: EquipSlot): PetCandidate[] =>
  pool.filter((c) => c.row.slots.includes(slot) && !isTwoHand(c.row) && meleeRatio(c.row) > 0)

/**
 * The sets one move away that fill BOTH hands with one-hand weapons at once (`main` in Primary,
 * `off` in Secondary): what held the hands comes out and, past the slot count, one or two other
 * picks. One item at a time cannot get there from a two-hander: a fist alone in the main hand scores
 * below Fangol +10, so the climb stopped at Fangol while two Wu's Fist of Mastery +10 do more (the
 * owner, 2026-12-05: "wouldn't giving my 2 wu fists be better??").
 */
function pairMoves(picks: readonly PetPick[], main: PetCandidate, off: PetCandidate, slots: number): Move[] {
  const hands: PetPick[] = [{ cand: main, slot: 'PRIMARY' }, { cand: off, slot: 'SECONDARY' }]
  if (loreEquipped(main.row) && main.row.key === off.row.key) return []
  const rest = picks.filter((p) => p.slot !== 'PRIMARY' && p.slot !== 'SECONDARY' && p.cand.id !== main.id && p.cand.id !== off.id)
  const drops: number[][] = [[]]
  const over = rest.length + hands.length - slots
  if (over === 1) rest.forEach((_, i) => drops.push([i]))
  if (over === 2) rest.forEach((_, i) => rest.forEach((__, j) => j > i && drops.push([i, j])))
  const out: Move[] = []
  for (const d of over > 0 ? drops.slice(1) : drops) {
    const set = [...rest.filter((_, i) => !d.includes(i)), ...hands]
    const kept = picks.every((p) => set.some((q) => q.cand.id === p.cand.id && q.slot === p.slot))
    out.push({ set, swap: !kept })
  }
  return out
}

/** The best improving move from `picks`, or null when none raises the score. */
function bestMove(picks: readonly PetPick[], value: number, input: PetPlanInput): { picks: PetPick[]; value: number } | null {
  let best: { picks: PetPick[]; value: number } | null = null
  const used = new Set(picks.map((p) => p.cand.id))
  const swapBar = value + Math.max(EPS, MIN_SWAP_SHARE * value)
  const consider = (m: Move): void => {
    const v = valueOfPicks(m.set, input)
    if (v > (m.swap ? swapBar : value + EPS) && v > (best?.value ?? -Infinity)) best = { picks: m.set, value: v }
  }
  for (const cand of input.pool) {
    if (used.has(cand.id)) continue
    for (const m of cand.row.slots.flatMap((slot) => movesFor(picks, cand, slot, input.slots))) consider(m)
  }
  if (input.slots >= 2) for (const m of allPairMoves(picks, input)) consider(m)
  return best
}

/** Every both-hands move: each one-hand main weapon with each other one-hand off-hand weapon. */
function allPairMoves(picks: readonly PetPick[], input: PetPlanInput): Move[] {
  const offs = handWeapons(input.pool, 'SECONDARY')
  return handWeapons(input.pool, 'PRIMARY').flatMap((main) => offs.flatMap((off) => (off.id === main.id ? [] : pairMoves(picks, main, off, input.slots))))
}

/** Climb from a starting set by the best move until none helps. The whole set is scored each time, so haste that does not stack is never counted twice. */
function climb(seed: readonly PetPick[], input: PetPlanInput): { picks: PetPick[]; value: number } {
  let at = { picks: [...seed], value: valueOfPicks(seed, input) }
  for (let step = 0; step < MAX_STEPS; step++) {
    const next = bestMove(at.picks, at.value, input)
    if (next === null) break
    at = next
  }
  return at
}

/** The one item that adds most to `picks` in a free pet slot, or null when none adds anything. */
function bestAdd(picks: readonly PetPick[], input: PetPlanInput): PetPick | null {
  const base = valueOfPicks(picks, input)
  const used = new Set(picks.map((p) => p.cand.id))
  let best: { pick: PetPick; value: number } | null = null
  for (const cand of input.pool) {
    if (used.has(cand.id)) continue
    for (const slot of cand.row.slots) {
      const v = canPlace(picks, cand, slot) ? valueOfPicks([...picks, { cand, slot }], input) : -Infinity
      if (v > (best?.value ?? base) + EPS) best = { pick: { cand, slot }, value: v }
    }
  }
  return best?.pick ?? null
}

/** A first guess to climb from: the best single item each time, until nothing adds. */
function greedySeed(input: PetPlanInput): PetPick[] {
  const picks: PetPick[] = []
  while (picks.length < input.slots) {
    const next = bestAdd(picks, input)
    if (next === null) break
    picks.push(next)
  }
  return picks
}

const GIVE_ORDER: Partial<Record<EquipSlot, number>> = { PRIMARY: 0, SECONDARY: 1 }

/**
 * The plan: the best set of up to `slots` items for the mode, from the pet's gear and your storage.
 * It climbs from the pet's current gear and from a greedy guess and keeps the better, so it never
 * scores below what the pet wears now (owner, 2026-12-04: "why is it recommending gear that gives
 * me WORSE pet damage"). Items that add nothing are never added; a pet slot with nothing better is
 * left as it is. Weapons come first in the list: the pet must get its Primary first.
 */
export function petPlan(input: PetPlanInput): PetPick[] {
  // An off-hand weapon scores nothing alone (no main hand), so it is kept for the pair moves.
  const offHand = (c: PetCandidate): boolean => input.mode === 'damage' && handWeapons([c], 'SECONDARY').length > 0
  const pool = input.pool.filter((c) => itemValue(c.row, input.mode, input.ctx) > EPS || c.onPet || offHand(c))
  const scoped = { ...input, pool }
  const current = climb((input.current ?? []).slice(0, input.slots), scoped)
  const guess = climb(greedySeed(scoped), scoped)
  const best = guess.value > current.value + Math.max(EPS, MIN_SWAP_SHARE * current.value) ? guess : current
  return [...best.picks].sort((a, b) => (GIVE_ORDER[a.slot] ?? 2) - (GIVE_ORDER[b.slot] ?? 2))
}

/** The plan's score in `mode`. */
export function planValue(picks: readonly PetPick[], mode: PetMode, ctx: PetScoreContext): number {
  return setValue(placedOfPicks(picks), mode, ctx)
}

/** What the pet wears now and uses, as picks, in check order and within your slot count. */
export function currentPicks(rows: readonly PetWornRow[], rule: PetWearRule, slots: number): PetPick[] {
  const out: PetPick[] = []
  for (const r of rows) {
    if (out.length >= slots || r.slot === null || r.candidate === null || petUse(r.candidate.row, rule) === null) continue
    if (canPlace(out, r.candidate, r.slot)) out.push({ cand: r.candidate, slot: r.slot })
  }
  return out
}

// ---- notes on a copy ----------------------------------------------------------------------

export interface PetNote {
  kind: 'unused' | 'viaYou' | 'worn' | 'deity'
  text: string
  tip: string
}

/** The chips a copy carries: unused, used through your classes, deity, worn by you. The proc has its own line (`procLine`). */
export function petNotes(cand: PetCandidate, use: PetUse): PetNote[] {
  const out: PetNote[] = []
  if (use === null) out.push({ kind: 'unused', text: unusedText(cand.row), tip: `Classes: ${cand.row.classes.join(' ') || 'none stated'}. The pet window draws it red.` })
  if (use === 'you') out.push({ kind: 'viaYou', text: 'your class', tip: `Used through your loadout (${cand.row.classes.join(' ')}); swap that class out and it goes unused` })
  if (cand.row.deities !== undefined) out.push({ kind: 'deity', text: 'deity', tip: 'Deity items on pets are not tested on EQ Legends' })
  if (cand.worn) out.push({ kind: 'worn', text: 'you wear it', tip: 'Worn by you now' })
  return out
}

/**
 * The proc's own line under an item, never a mark on the item (owner, 2026-12-04: the mockup's
 * badge "was indicating the ITEM not the PROC"). The item's score never counts the proc.
 */
export function procLine(proc: PetProc | null, petLevel: number | null, refused = false): { text: string; tooHigh: boolean } | null {
  if (proc === null) return null
  const name = proc.socketed ? `${proc.effect} (${proc.exaltation})` : `${proc.effect} (base)`
  const lvl = proc.reqLevel === undefined ? '' : ` needs ${String(proc.reqLevel)}`
  const tooHigh = procTooHigh(proc, petLevel)
  const pet = (tooHigh || refused) && petLevel !== null ? `, pet ${String(petLevel)}` : ''
  // The game said so (owner, 2026-12-06: "change it to a more definite message"): no hedge, no count.
  if (refused) return { text: `Proc: ${name}${lvl}${pet}. Your pet cannot fire it: the game says so.`, tooHigh: true }
  const maybe = proc.socketed ? '' : '; a swapped proc may differ'
  return { text: `Proc: ${name}${lvl}${pet}${maybe}`, tooHigh }
}

// ---- the storage table --------------------------------------------------------------------

/** A storage table row: the copy, its class reading, its two scores. */
export interface PetTableRow {
  cand: PetCandidate
  use: PetUse
  tank: number
  damage: number
  /** lowercase name, slots, skill and stat words, for the search box */
  hay: string
}

const STAT_WORDS: readonly [keyof GearRow['stats'], string][] = [
  ['AC', 'ac'], ['HP', 'hp'], ['STR', 'str strength'], ['STA', 'sta stamina'], ['AGI', 'agi agility'], ['DEX', 'dex dexterity'],
  ['ATTACK', 'atk attack'], ['HASTE', 'haste'], ['INT', 'int'], ['WIS', 'wis'], ['MP', 'mana']
]

function hayOf(c: PetCandidate): string {
  const words = [c.label, c.where, c.row.slots.join(' '), c.row.skill ?? '', c.row.effects.map((e) => e.name).join(' ')]
  for (const [k, w] of STAT_WORDS) if ((c.row.stats[k] ?? 0) !== 0) words.push(w)
  if ((c.row.stats.DMG ?? 0) > 0) words.push('weapon ratio')
  return words.join(' ').toLowerCase()
}

export function petTableRows(pool: readonly PetCandidate[], rule: PetWearRule, ctx: PetScoreContext): PetTableRow[] {
  return pool.map((cand) => ({
    cand,
    use: petUse(cand.row, rule),
    tank: itemValue(cand.row, 'tank', ctx),
    damage: itemValue(cand.row, 'damage', ctx),
    hay: hayOf(cand)
  }))
}

/** What the storage table is asked for: the tab's slot and search, the pet's worn switch, and the table's own. */
export interface PetTableAsk {
  slot: EquipSlot | 'ALL'
  query: string
  includeWorn: boolean
  /** list what the pets cannot wear too (the "N hidden: your pets cannot wear · Show" switch) */
  all?: boolean
}

/** Can the pets wear it in this slot (any of theirs for 'ALL'): a class fits (`petUse`), and it is not Range or Ammo only. */
export function petTableWears(r: PetTableRow, slot: EquipSlot | 'ALL'): boolean {
  const slots = petSlots(r.cand.row)
  return r.use !== null && (slot === 'ALL' ? slots.length > 0 : slots.includes(slot))
}

/**
 * The table's rows: in the slot, matching every word typed, and wearable by the pets unless `all`. Nothing is hidden
 * without a way back (owner, 2026-12-15): `cannotWear` is how many of the rows the other filters list the pets cannot
 * wear, kept off unless `all` and marked when listed.
 */
export function petTableView(rows: readonly PetTableRow[], ask: PetTableAsk): { rows: PetTableRow[]; cannotWear: number } {
  const { slot, includeWorn, all = false } = ask
  const words = ask.query.toLowerCase().split(/\s+/).filter(Boolean)
  const out: PetTableRow[] = []
  let cannotWear = 0
  for (const r of rows) {
    if ((!includeWorn && r.cand.worn) || (slot !== 'ALL' && !r.cand.row.slots.includes(slot)) || !words.every((w) => r.hay.includes(w))) continue
    const wears = petTableWears(r, slot)
    if (!wears) cannotWear++
    if (wears || all) out.push(r)
  }
  return { rows: out, cannotWear }
}

/** The table's filter: wearable by the pets, in the slot, matching every word typed. */
export function filterPetTable(rows: readonly PetTableRow[], slot: EquipSlot | 'ALL', query: string, includeWorn: boolean): PetTableRow[] {
  return petTableView(rows, { slot, query, includeWorn }).rows
}

/** The plan's pool: the pet's gear and the storage copies the pets can wear. */
export function planPool(onPet: readonly PetCandidate[], storage: readonly PetCandidate[], rule: PetWearRule, includeWorn: boolean): PetCandidate[] {
  return [...onPet, ...storage.filter((c) => includeWorn || !c.worn)].filter((c) => petUse(c.row, rule) !== null)
}
