// itemDelevel.ts — a `+N` item window's statsblock taken back to +0 with the app's own upgrade rules
// (itemUpgrade.ts: the wiki slider's port plus what was read off the game), run backwards. Owner,
// 2026-10-21 (D3): "can't we use that same function/logic to 'delevel' an item to +0?"; 2026-10-25:
// "uses the same formulas in reverse to find the +0 stats, so that we can paste ANY item in (+5, +10,
// +4 with 16/32, etc) and it will figure out the +0 value for us".
//
//   THE STATE. The name states the tier; the window's Tier bar (`Tier 5  16/32`) states the merge
//   progress toward the next one, which the rules for stats over ten, DMG, Backstab, Weight and a
//   weapon's Accuracy read (itemUpgrade.ts `effectiveLevel`, `totalProgression`). Read, the state is
//   one; unread, every fraction the tier allows is tried, and a melee weapon's Accuracy (the upgrade's
//   own, a function of the state alone) keeps only the states that give it.
//   THE INVERSE. Every number with a rule is run back through THAT rule (never a copy of it): its +0
//   values are the bases the rule takes to the number read. One state must explain every number at
//   once, so the states are narrowed together. A number with one base over the states left is taken
//   back; one with several (Weight's ceiling, a penalty the cap wipes out) or none (a misread) is
//   written `?` and named, for the player to fill. Never a guess, never a +N number as a base.
//   THE PROOF. The +0 block is scaled forward again (`scaleStatBlock`) at the state found and must give
//   the window's numbers back; a number that does not is left to the player too.

import { AMPLIFIED_VOID_SAVE, amplification, amplifiedStatState, isAmmoOnly, isPlus11, otherReading, scaleBackstab, scaleDamage, scaleFlat, scalePrimary, scaleRange, scaleWeight, syntheticVoidSave, upgradeStatClass, voidTriggered, weaponAccuracy, type ItemUpgradeState } from './itemUpgrade'
import { ITEM_MERGE_MAX_TIER } from './itemStats'
import { itemMaxTierNow } from './eraScope'
import { roundTripMisses } from './itemDelevelCheck'

export interface Delevel {
  /** The +0 statsblock: every number taken back, those that cannot be written `?`. */
  block?: string
  /** True when every number took back to one +0 value and the block scales forward to the window's numbers. */
  exact: boolean
  /** The numbers left for the player (`WT: 0.4`), as the window shows them. */
  inexact: string[]
  /** Why each was left, and what the state came to, in words. */
  notes: string[]
  /** The numbers taken back whose +0 value is one lower under the window fix's other reading (`windowFixNote`). */
  oneLower: string[]
}

type Rule = (base: number, s: ItemUpgradeState) => number

/**
 * The Rulers of Kunark patch (2026-12-08 notes, Item Display window): "Fixed ... upgraded stats showing one
 * point low". From launch the rules follow the fix (itemUpgrade.ts THE ROUNDING: a stat over ten takes the
 * merge curve between tiers, read off the owner's post-launch windows), so a window read since then is worked
 * back with the corrected rule. DMG takes the same fix; Backstab is not re-measured (owner question Q3):
 * `oneLower` names a Backstab whose +0 value is one lower if the fixed window takes it on the merge curve too
 * (itemUpgrade.ts `otherReading`), and the player is told which. Retire once a post-launch window settles it.
 */
export function windowFixNote(oneLower: readonly string[]): string {
  return `The Dec 8 patch fixed upgraded stats the game window showed one point low. If the fixed window takes Backstab between tiers on the merge curve, as it does other stats, the +0 value of ${oneLower.join(', ')} is one lower than worked out here: check it against the item at +0.`
}

/** The forward rule of each kind of number (itemUpgrade.ts `upgradeStatClass`); a kind without one is copied. */
const RULES: Partial<Record<ReturnType<typeof upgradeStatClass>, Rule>> = {
  primary: scalePrimary,
  flat: scaleFlat,
  damage: scaleDamage,
  weight: scaleWeight,
  range: scaleRange,
  backstab: scaleBackstab
}

/** A primary stat of an item new since the Kunark launch, penalties growing (itemUpgrade.ts PENALTIES). */
const GROWING_PRIMARY: Rule = (base, s) => scalePrimary(base, s, true)

/**
 * The forward rule a key takes on this item: `penaltiesGrow` swaps only the primary stats' penalty rows. An
 * amplified +11 adds its share of the +0 value on top (itemUpgrade.ts `amplification`, nothing at any other state),
 * so a base is the one whose rule plus its amplification gives the number read.
 */
function ruleFor(key: string, penaltiesGrow: boolean, ammo = false): Rule | undefined {
  const cls = upgradeStatClass(key)
  const rule = cls === 'primary' && penaltiesGrow ? GROWING_PRIMARY : RULES[cls]
  // Ammunition's amplification is its Void alone (itemUpgrade.ts "AMMO"): its numbers take no share.
  return rule === undefined ? undefined : (b, s) => rule(b, s) + amplification(key, b, amplifiedStatState(s, ammo), penaltiesGrow)
}

/** A window whose `Slot:` line names only Ammo (itemUpgrade.ts `isAmmoOnly`). */
const SLOT_LINE = /(?:^|\s)Slot:\s*([A-Za-z][A-Za-z ]*?)\s*$/i
const ammoWindow = (lines: readonly string[]): boolean => lines.some((l) => isAmmoOnly(SLOT_LINE.exec(l)?.[1]))

/** The states the window can be in: the read fraction, else every one the tier allows (none from +10, the merge cap). */
export function statesAt(tier: number, fraction?: number): ItemUpgradeState[] {
  const full = Math.min(itemMaxTierNow(), Math.max(0, tier))
  if (full === 0 || full >= ITEM_MERGE_MAX_TIER) return [{ full, fraction: 0 }]
  if (fraction !== undefined && Number.isInteger(fraction) && fraction >= 0 && fraction < 2 ** full) return [{ full, fraction }]
  return Array.from({ length: 2 ** full }, (_, f) => ({ full, fraction: f }))
}

/** Every base the rule takes to `read` at state `s`: whole numbers, or tenths for Weight. */
function basesAt(rule: Rule, read: number, s: ItemUpgradeState, tenths: boolean): number[] {
  const step = tenths ? 0.1 : 1
  // An upgrade only adds (Weight only takes off): a positive base is at most the number, a penalty at most it.
  const lo = read > 0 ? (tenths ? read : step) : read - 300 * step
  const hi = tenths ? Math.max(read, 0) * 12 + step : Math.max(read, 0) + step
  const out: number[] = []
  for (let i = Math.round(lo / step); i * step <= hi + 1e-9; i++) {
    const b = Number((i * step).toFixed(tenths ? 1 : 0))
    if (rule(b, s) === read) out.push(b)
  }
  return out
}

/**
 * `KEY: number` as the statsblock writes it; a two-word key only with its known first word (`SV MAGIC`, `HP Regen`,
 * `Cold DMG`: an elemental damage line is its own key, never read as the weapon's DMG; no rule moves it).
 */
// A number that opens a list (`Range: 5 / 25 / 50`) is not one value: the rules leave such a line as it is.
const PAIR = /(?<![A-Za-z])((?:(?:SV|HP|Mana|End|Atk|Dmg|Bane|Fire|Cold|Poison|Magic|Disease|Heal|Spell|Damage|Combat|Stun|DoT) )?[A-Za-z]+):\s*([+-]?\d+(?:\.\d+)?)(%?)(?!\s*\/|[\d.])/g

/** One number of the window that a rule scales. */
interface Read {
  key: string
  num: string
  pct: string
  rule: Rule
  tenths: boolean
}

const readsOf = (line: string, penaltiesGrow: boolean, ammo = false): Read[] =>
  [...line.matchAll(PAIR)].flatMap((m) => {
    const rule = ruleFor(m[1], penaltiesGrow, ammo)
    return rule === undefined ? [] : [{ key: m[1], num: m[2], pct: m[3], rule, tenths: upgradeStatClass(m[1]) === 'weight' }]
  })

/**
 * Whether the block earns the upgrade's synthetic SV VOID: the forward rule's own test (itemUpgrade.ts `voidTriggered`),
 * on the bonuses only (a penalty, or one shrunk to 0, is no trigger).
 */
function earnsVoid(lines: readonly string[]): boolean {
  return voidTriggered(lines.flatMap((l) => [...l.matchAll(PAIR)].filter((m) => Number(m[2]) > 0).map((m) => m[1])))
}

const ACCURACY = /(^|\s+)Accuracy: \+?([\d.]+)%/

/**
 * `STR: +16 +1`: an attribute with its amplified part drawn apart, in yellow (itemUpgrade.ts `amplifiedParts`); a
 * growing penalty's part is negative (Rod of Annihilation, 2026-12-15: `INT: -420 -40`).
 */
const APART = /(?<![A-Za-z])(STR|STA|AGI|DEX|WIS|INT|CHA):\s*([+-]?)(\d+)\s+([+-])(\d+)(?=\s|$)/g
/** A line with each attribute's part drawn apart joined to its number: `STR: +16 +1` is `STR: +17`, `INT: -420 -40` is `INT: -460`. */
function joinedApart(line: string): string {
  return line.replace(APART, (...m: string[]) => {
    const [key, sign, a, partSign, b] = m.slice(1, 6)
    const n = (sign === '-' ? -Number(a) : Number(a)) + (partSign === '-' ? -Number(b) : Number(b))
    return `${key}: ${n < 0 ? '-' : '+'}${String(Math.abs(n))}`
  })
}
const VOID_READ = /(^|\s)SV VOID: \+?(\d+)(?=\s|$)/

/**
 * Is a +11 window AMPLIFIED (an exaltation in its Amplification slot, itemUpgrade.ts THE AMPLIFIED +11)? Its
 * witnesses: an attribute's part drawn apart, or the SV VOID the slot gives (+2 over the synthetic line, or +2
 * alone on an item without one). The synthetic line alone, or no Void line at all, says it is not; a Void line
 * with another number (the item's own) says neither, and both readings are tried. `lines`: apart parts joined.
 */
function amplifiedWindow(raw: readonly string[], lines: readonly string[], full: number): { amplified: boolean | undefined; voidRead?: number } {
  if (!isPlus11({ full, fraction: 0 })) return { amplified: false }
  const m = lines.map((l) => VOID_READ.exec(l)).find((x) => x !== null)
  const voidRead = m === undefined || m === null ? undefined : Number(m[2])
  const synth = syntheticVoidSave({ full, fraction: 0 })
  const ampVoid = voidRead === synth + AMPLIFIED_VOID_SAVE || (voidRead === AMPLIFIED_VOID_SAVE && !earnsVoid(lines))
  if (raw.some((l) => new RegExp(APART.source).test(l)) || ampVoid) return { amplified: true, ...(ampVoid ? { voidRead } : {}) }
  return { amplified: voidRead === undefined || voidRead === synth ? false : undefined }
}
/**
 * A weapon's Accuracy is the upgrade's own when some state gives exactly it (2.5% a tier on the merge
 * curve, none at +0: itemUpgrade.ts `weaponAccuracy`, read off the game): those states are the window's.
 * A value no state gives is the item's own and stays.
 */
function byAccuracy(lines: readonly string[], states: readonly ItemUpgradeState[]): { states: readonly ItemUpgradeState[]; own: boolean; note?: string } {
  const weapon = lines.some((l) => /(^|\s)DMG: \d/.test(l))
  const m = weapon ? lines.map((l) => ACCURACY.exec(l)).find((x) => x !== null) : undefined
  if (m === undefined || m === null || states[0].full === 0) return { states, own: false }
  const fit = states.filter((s) => weaponAccuracy(s) === Number(m[2]))
  if (fit.length > 0) return { states: fit, own: true }
  return { states, own: false, note: `Accuracy +${m[2]}% is not what the upgrade gives at +${String(states[0].full)}: kept as the item's own; check it.` }
}

/** The states in which every number has a base; all of them when none explains them all (a misread). */
function jointStates(reads: readonly Read[], states: readonly ItemUpgradeState[]): readonly ItemUpgradeState[] {
  const fit = states.filter((s) => reads.every((r) => basesAt(r.rule, Number(r.num), s, r.tenths).length > 0))
  return fit.length === 0 ? states : fit
}

/** The numbers with one +0 value that the window fix's other reading would take one lower (itemUpgrade.ts `otherReading`). */
function oneLowerOtherwise(reads: readonly Read[], states: readonly ItemUpgradeState[]): string[] {
  return reads.flatMap((r) => {
    const bases = basesOver(r, states)
    return bases.length === 1 && states.some((s) => otherReading(r.key, bases[0] - 1, s) === Number(r.num)) ? [r.key.trim()] : []
  })
}

/** One number's +0 values over the states left, best known first. */
function basesOver(r: Read, states: readonly ItemUpgradeState[]): number[] {
  const all = new Set<number>()
  for (const s of states) for (const b of basesAt(r.rule, Number(r.num), s, r.tenths)) all.add(b)
  return [...all].sort((a, b) => a - b)
}

const shown = (b: number, r: Read): string => (r.tenths ? b.toFixed(1) : `${r.num.startsWith('+') && b > 0 ? '+' : ''}${String(b)}`)

/** Why a number is left for the player, in words. */
function leftNote(r: Read, bases: readonly number[], tier: number): string {
  const read = `${r.key.trim()} ${r.num}${r.pct} at +${String(tier)}`
  if (bases.length === 0) return `${read}: no +0 value gives it (a misread?): fill it from the item at +0.`
  const list = bases.length <= 4 ? bases.map((b) => shown(b, r)).join(', ') : `${shown(bases[0], r)} to ${shown(bases[bases.length - 1], r)}`
  return `${read}: any of ${list} at +0 gives it, so it is left as ? for you to fill.`
}

/** One line back to +0: each number its one base, else `?` and a note (`out`, which also says the item's penalty rule). */
function lineBack(line: string, states: readonly ItemUpgradeState[], tier: number, out: { inexact: string[]; notes: string[]; penaltiesGrow: boolean; ammo: boolean }): string {
  return line.replace(PAIR, (whole, key: string, num: string, pct: string) => {
    const r = readsOf(whole, out.penaltiesGrow, out.ammo)[0]
    if (r === undefined) return whole
    const bases = basesOver(r, states)
    if (bases.length === 1) return `${key}: ${shown(bases[0], r)}${pct}`
    out.inexact.push(`${key.trim()}: ${num}${pct}`)
    out.notes.push(leftNote(r, bases, tier))
    return `${key}: ?`
  })
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** What the state came to, for the player: the merge progress read, worked out, or open. */
function stateNote(states: readonly ItemUpgradeState[], tier: number, fraction: number | undefined): string[] {
  if (tier >= ITEM_MERGE_MAX_TIER || states.length === 0) return []
  const y = String(2 ** tier)
  if (fraction !== undefined && states.length === 1) return [`Merge progress ${String(fraction)}/${y} from the Tier bar.`]
  if (states.length === 1) return [`Merge progress worked out from the numbers: ${String(states[0].fraction)}/${y}.`]
  return []
}

/** What a window's numbers are taken back from: its lines, the numbers with a rule, and the states it can be in. */
function prepare(statsblock: string, tier: number, fraction: number | undefined, penaltiesGrow: boolean): { raw: string[]; lines: string[]; full: number; kept: string[]; reads: Read[]; states: readonly ItemUpgradeState[]; amp: ReturnType<typeof amplifiedWindow>; acc: ReturnType<typeof byAccuracy>; ammo: boolean } {
  const raw = statsblock.split('\n').map((l) => l.replace(/<br>$/, ''))
  // An attribute's amplified part drawn apart is part of its number: `STR: +16 +1` is 17.
  const lines = raw.map(joinedApart)
  const full = statesAt(tier)[0].full
  // The upgrade's own SV VOID is +full exactly; a native one scales past it (itemUpgrade.ts). An SV VOID
  // of exactly the tier is the upgrade's whatever else the item states (owner, 2026-10-24: Bloodsoaked
  // Gauntlets +1, only AC HP MANA END, read SV VOID 1).
  // A +11 window is worked back with the forward rules at +11: every one at level 11 (itemUpgrade.ts "ALL OF +11").
  // An amplified +11's Void is the slot's +2 over that line (or alone): taken off the same way (`amplifiedWindow`).
  const amp = amplifiedWindow(raw, lines, full)
  const upgradeVoid = amp.voidRead ?? syntheticVoidSave({ full, fraction: 0 })
  const voidLine = new RegExp(`(^|\\s)SV VOID: \\+${String(upgradeVoid)}(?=\\s|$)`)
  const synthetic = full > 0 && (amp.voidRead !== undefined || earnsVoid(lines) || lines.some((l) => voidLine.test(l)))
  const acc = byAccuracy(lines, statesAt(tier, fraction))
  const kept = lines.map((l) => (acc.own ? l.replace(ACCURACY, '') : l)).map((l) => (synthetic ? l.replace(voidLine, '') : l).trim())
  const ammo = ammoWindow(lines)
  const reads = kept.flatMap((l) => readsOf(l, penaltiesGrow, ammo))
  const amplified = (s: ItemUpgradeState): ItemUpgradeState => ({ ...s, amplified: true })
  const read = amp.amplified === true ? acc.states.map(amplified) : amp.amplified === false ? acc.states : [...acc.states, ...acc.states.map(amplified)]
  const states = jointStates(reads, read)
  return { raw, lines, full, kept, reads, states, amp, acc, ammo }
}

/**
 * The `+N` window's statsblock at +0 (D3). `fraction`: the merge progress the Tier bar showed (`16` of
 * `Tier 5  16/32`), when it was read. `penaltiesGrow`: the item is new since the Kunark launch (main
 * `itemLaunchClass.penaltiesGrowFor`, `ItemKnowledge.penaltiesGrow`), so its penalties are taken back by the growing
 * rule; the caller knows the item, this file does not.
 */
export function delevel(statsblock: string, tier: number, fraction?: number, penaltiesGrow = false): Delevel {
  const { lines, full, kept, reads, states, amp, acc, ammo } = prepare(statsblock, tier, fraction, penaltiesGrow)
  const out = { inexact: [] as string[], notes: [] as string[], penaltiesGrow, ammo }
  const back = kept.map((l) => lineBack(l, states, full, out))
  const block = back
    .map((l, i) => (lines[i] === '' ? '' : l === '' ? null : `${l}<br>`))
    .filter((l): l is string => l !== null)
    .join('\n')
  const missed = roundTripMisses(block, kept.join('\n'), states, penaltiesGrow)
  // A number the forward rules do not give back is the player's too (a key read as another's rule).
  const proven = missed.reduce((b, label) => b.replace(new RegExp(`(^|\\s)(${escaped(label)}):\\s*[+-]?\\d+(?:\\.\\d+)?%?`, 'g'), '$1$2: ?'), block)
  const ampNote = amp.amplified === true ? ['Amplified +11 (the Amplification slot holds an exaltation): taken back through its 20% of each +0 value, its +2 SV Void dropped.'] : amp.amplified === undefined ? ['The window does not say whether its Amplification slot is filled (the SV Void line is the item\'s own): a number the two readings take back apart is left for you.'] : []
  const notes = [...stateNote(states, full, fraction), ...ampNote, ...(acc.note === undefined ? [] : [acc.note]), ...out.notes, ...missed.map((k) => `${k}: the +0 value does not scale back to the window's number: check it.`)]
  const oneLower = oneLowerOtherwise(reads, states).filter((k) => !missed.includes(k))
  return { block: proven, exact: out.inexact.length === 0 && missed.length === 0, inexact: [...out.inexact, ...missed], notes, oneLower }
}

/**
 * The Tier bar beside Merge Item: `Tier 5  16/32` (OCR: `Tier5 16/32`, `Tier0 0/1`, `lier8 43/256` from
 * Bloodstar Pendant +8, 2026-11-28); at the cap `Tier: 10/10`. Its numbers must still fit the name's tier.
 */
const TIER_BAR = /\b[Tl]ier\W{0,2}\s*(\d{1,2})\s+(\d{1,4})\s*\/\s*(\d{1,4})\b/i

/** The bar on its own, for a reader with no name to hold it to (moteScreen.ts): the tier and progress when they agree,
 *  `y` being that tier's `2^N`; null when no line is one. At +10 it counts to 1,024. */
export function tierBar(lines: readonly string[]): { tier: number; fraction: number } | null {
  for (const l of lines) {
    const m = TIER_BAR.exec(l)
    if (m === null) continue
    const [tier, fraction, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
    if (tier <= ITEM_MERGE_MAX_TIER && y === 2 ** tier && fraction < y) return { tier, fraction }
  }
  return null
}

/**
 * The merge progress the window's Tier bar shows, when its numbers hold together: its tier the name's,
 * its `y` that tier's `2^N` and its `x` below it. A bar that does not is not used, and the player is told.
 */
export function tierBarFraction(lines: readonly string[], tier: number): { fraction?: number; note?: string } {
  const m = lines.map((l) => TIER_BAR.exec(l)).find((x) => x !== null)
  if (m === undefined || m === null || tier <= 0 || tier >= ITEM_MERGE_MAX_TIER) return {}
  const [n, x, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (n === tier && y === 2 ** tier && x < y) return { fraction: x }
  return { note: `The Tier bar read "${m[0]}", which does not fit +${String(tier)} (Tier ${String(tier)} counts to ${String(2 ** tier)}): every merge progress was tried.` }
}

/** One number of a window with a rule: its key, and a +0 value as the block writes it. */
export interface BaseKey {
  key: string
  show: (n: number) => string
}

/** A window taken back state by state: for each merge state it can be in, every number's +0 values. */
export interface StateBases {
  keys: BaseKey[]
  /** One entry per state left: the +0 values (low to high) that give each key's number in that state. */
  states: Map<string, number[]>[]
}

/**
 * Every number of a `+N` window with a rule, and the +0 values that give it in each state the window can be
 * in: windows of other tiers are checked against each other state by state (itemTiers.ts), since one state
 * explains every number of its window at once.
 */
export function stateBases(statsblock: string, tier: number, fraction?: number, penaltiesGrow = false): StateBases {
  const { reads, states } = prepare(statsblock, tier, fraction, penaltiesGrow)
  const keys = new Map<string, BaseKey>()
  for (const r of reads) keys.set(r.key.trim(), { key: r.key.trim(), show: (n) => shown(n, r) })
  return { keys: [...keys.values()], states: states.map((s) => new Map(reads.map((r) => [r.key.trim(), basesAt(r.rule, Number(r.num), s, r.tenths)]))) }
}
