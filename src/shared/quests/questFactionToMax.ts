// shared/quests/questFactionToMax.ts — "To max <faction>" on a turn-in step (owner 2026-12-07, the mockup's
// view A "On the quest step"): how many turn-ins of this step take the faction it raises to max, how many of
// the items that is, and what the same run does to every other faction the step moves.
//
//   turn-ins   ceil((cap - standing) / per turn-in); the cap is the faction's own (the export's PointsToMax,
//              never a hard 2000), the standing the Factions tab's live one
//   per        the page's +N, until the log shows a real hit for this hand-in ("Your faction standing with X
//              has been adjusted by N" in a trade with the step's NPC that took the step's item): then the
//              logged N (`questLoggedHits`)
//   no repeat  when the newest whole turn-in of the step's items to its NPC printed no faction line at all (owner
//              2026-12-08, Shaman Epic's Tiny Gem to Bondl Felligan: +100 at 19:49, nothing at 19:58), the log says
//              repeats may not count: no count is projected (`dryAt`), the box says the last turn-in gave none
//   repeats    a count needs proof the turn-in repeats (owner 2026-12-08, Shaman Epic's Opaque Gem to Ooglyn, a one-time
//              quest item: "To max True Spirit: 18 turn-ins · 18 Opaque Gem"; "our steps a bit lacking, no?"): two or
//              more logged turn-ins of it to that NPC each with a faction hit, or the page saying it repeats for faction
//              (`questRepeatsForFaction`: the Tiny Gem's "faction grind" note). Otherwise `once`: no count, "This turn-in
//              gave +100 (Dec 8 20:13). No sign it repeats."
//   items      turn-ins x each item's count on the step
//   on the way each faction the step lowers, from its standing to where the run leaves it (floored at -2000);
//              each other faction it raises: maxes on the Nth turn-in, or already max
//
// ONE BOX: the raised faction furthest from max (most turn-ins); the others ride in its "On the way" line.
// Pure; the panel (QuestPanelMarks.tsx) hands in the rows, the hand-ins, the held counts and the prices.

import { squashFactionName, questFactionName } from './questFactionNames'
import type { QuestHandInEvidence, QuestItemNeed, QuestLogFaction, QuestSayLine, QuestStep } from './types'
import { QUEST_FACTION_FLOOR, questYoursRowFor, questYoursState, type QuestYoursRow } from './questFactionYours'

/** One faction the step moves, with the character's row when the export has one. */
export interface ToMaxSide {
  faction: string
  /** the page's signed change per turn-in, when stated */
  amount?: number
  row?: Pick<QuestYoursRow, 'standing' | 'cap'>
}

export interface ToMaxInput {
  raises: readonly ToMaxSide[]
  lowers: readonly ToMaxSide[]
  /** what the step hands over, per turn-in */
  gives: readonly QuestItemNeed[]
  /** the faction lines of the newest logged trade of this hand-in (`questLoggedHits`); `dryAt`: a newer whole
   *  turn-in of it that printed no faction line (then `factions` may be empty, when no trade ever printed one) */
  logged?: { ts: number; factions: readonly QuestLogFaction[]; dryAt?: number; hits?: number }
  /** the page says this turn-in repeats for faction (`questRepeatsForFaction`) */
  repeats?: boolean
}

export interface ToMaxOther {
  faction: string
  /** raises: the turn-in that takes it to max (1-based), when the run reaches it */
  maxesOn?: number
  /** raises: already at max */
  already?: true
  /** the standing before and after the run, when the export has the faction and the change is known */
  from?: number
  to?: number
  /** the run's whole change, when the change is known but the standing is not */
  total?: number
}

export interface ToMaxPlan {
  faction: string
  standing: number
  cap: number
  /** the change per turn-in used */
  per: number
  /** where `per` came from: the page, or a logged hit at `loggedAt` */
  perFrom: 'page' | 'log'
  loggedAt?: number
  /** the newest whole turn-in printed no faction line (after the hit at `loggedAt`, if any): repeats may not
   *  count, so `turnIns` and `items` are not to be shown as a count */
  dryAt?: number
  /** no proof the turn-in repeats (REPEATS above): `turnIns` and `items` are not to be shown as a count */
  once?: true
  turnIns: number
  /** each item handed over, times the turn-ins */
  items: QuestItemNeed[]
  lowers: ToMaxOther[]
  raises: ToMaxOther[]
}

const sq = (name: string): string => squashFactionName(questFactionName(name))

/** The logged trade's change for `faction` (matched past spelling), when the log shows one with an amount. */
export function questLoggedAmount(faction: string, logged: ToMaxInput['logged']): number | undefined {
  return logged?.factions.find((f) => f.amount !== undefined && sq(f.faction) === sq(faction))?.amount
}

/** The change per turn-in: the logged hit for this faction when the log shows one with an amount, else the page's. */
function perOf(side: ToMaxSide, logged: ToMaxInput['logged']): { per: number | undefined; fromLog: boolean } {
  const hit = questLoggedAmount(side.faction, logged)
  if (hit !== undefined) return { per: hit, fromLog: true }
  return { per: side.amount, fromLog: false }
}

/** Turn-ins to close `gap` points at `per` a turn-in (per > 0). */
const runs = (gap: number, per: number): number => Math.max(0, Math.ceil(gap / per))

/** A lowered faction's standing after `n` turn-ins: floored at -2000 (and never above its cap). */
function after(row: Pick<QuestYoursRow, 'standing' | 'cap'>, per: number, n: number): number {
  return Math.min(row.cap, Math.max(QUEST_FACTION_FLOOR, row.standing + per * n))
}

function lowerOf(side: ToMaxSide, logged: ToMaxInput['logged'], n: number): ToMaxOther {
  const { per } = perOf(side, logged)
  if (per === undefined) return { faction: side.faction }
  if (side.row === undefined) return { faction: side.faction, total: per * n }
  return { faction: side.faction, from: side.row.standing, to: after(side.row, per, n) }
}

function raiseOf(side: ToMaxSide, logged: ToMaxInput['logged'], n: number): ToMaxOther {
  if (side.row !== undefined && questYoursState(side.row) === 'max') return { faction: side.faction, already: true }
  const { per } = perOf(side, logged)
  if (per === undefined || per <= 0) return { faction: side.faction }
  if (side.row === undefined) return { faction: side.faction, total: per * n }
  // the box is the raise needing the most turn-ins, so every other one with a standing maxes within the run
  return { faction: side.faction, maxesOn: Math.max(1, Math.min(n, runs(side.row.cap - side.row.standing, per))) }
}

/** No proof the turn-in repeats (REPEATS above), spread into a plan. */
const onceOf = (x: ToMaxInput): { once?: true } => (x.repeats === true || (x.logged?.hits ?? 0) >= 2 ? {} : { once: true })

/** The logged trade's `dryAt`, spread into a plan. */
const dryOf = (logged: ToMaxInput['logged']): { dryAt?: number } => (logged?.dryAt === undefined ? {} : { dryAt: logged.dryAt })

/**
 * The run to max for the raised faction furthest from it, or null when none can be worked out: no raised
 * faction with a standing below its cap and a known gain per turn-in.
 */
export function questFactionToMax(x: ToMaxInput): ToMaxPlan | null {
  let best: { side: ToMaxSide; row: NonNullable<ToMaxSide['row']>; per: number; fromLog: boolean; n: number } | null = null
  for (const side of x.raises) {
    const row = side.row
    if (row === undefined || questYoursState(row) === 'max') continue
    const { per, fromLog } = perOf(side, x.logged)
    if (per === undefined || per <= 0) continue
    const n = runs(row.cap - row.standing, per)
    if (best === null || n > best.n) best = { side, row, per, fromLog, n }
  }
  if (best === null) return null
  const { side, row, per, fromLog, n } = best
  return {
    faction: side.faction,
    standing: row.standing,
    cap: row.cap,
    per,
    perFrom: fromLog ? 'log' : 'page',
    ...(fromLog && x.logged !== undefined ? { loggedAt: x.logged.ts } : {}),
    ...dryOf(x.logged),
    ...onceOf(x),
    turnIns: n,
    items: x.gives.map((g) => ({ item: g.item, count: (g.count ?? 1) * n })),
    lowers: x.lowers.map((s) => lowerOf(s, x.logged, n)),
    raises: x.raises.filter((s) => s !== side).map((s) => raiseOf(s, x.logged, n))
  }
}

/** A handed item's key with a leading article off, as the hand-in verdict matches (questState.ts `handKey`). */
const handKey = (key: string): string => key.replace(/^(?:a|an|the) /, '')

/**
 * The faction lines of the newest logged trade that is this hand-in: to the step's NPC, taking one of the
 * items the step gives, with at least one faction line. `dryAt` when a newer trade took every item the step
 * gives, as many as it asks, and printed no faction line (the engine pairs a trade with the "Your faction
 * standing with" lines just after it, the "From your log" box's Faction line): the log's word that a repeat
 * may give nothing. Undefined when the log has neither. `countKey` folds item names (`questCountKey`).
 */
export function questLoggedHits(
  handIns: readonly QuestHandInEvidence[],
  step: { npc?: string; gives?: readonly QuestItemNeed[] },
  countKey: (name: string) => string
): ToMaxInput['logged'] | undefined {
  const who = step.npc?.trim().toLowerCase() ?? ''
  const needs = stepNeeds(step.gives, countKey)
  if (who === '' || needs.size === 0) return undefined
  const trades = tradesTo(handIns, who, needs, countKey)
  const { hit, dry } = newestHitAndDry(trades, needs)
  const dryAt = dry !== undefined && (hit === undefined || dry > hit.ts) ? dry : undefined
  if (hit === undefined) return dryAt === undefined ? undefined : { ts: dryAt, factions: [], dryAt }
  // how many of its trades printed a faction line: two or more is the log's proof it repeats
  const hits = [...trades.values()].filter((t) => t.factions !== undefined).length
  return { ...hit, hits, ...(dryAt === undefined ? {} : { dryAt }) }
}

/** How many of each item (by hand-in key) the step asks for. */
function stepNeeds(gives: readonly QuestItemNeed[] | undefined, countKey: (name: string) => string): Map<string, number> {
  const needs = new Map<string, number>()
  for (const g of gives ?? []) {
    const k = handKey(countKey(g.item))
    needs.set(k, (needs.get(k) ?? 0) + (g.count ?? 1))
  }
  return needs
}

/** The newest trade with faction lines, and the newest that took the whole step (`needs`) and printed none. */
function newestHitAndDry(
  trades: ReadonlyMap<number, LoggedTrade>,
  needs: ReadonlyMap<string, number>
): { hit?: { ts: number; factions: readonly QuestLogFaction[] }; dry?: number } {
  const whole = (took: ReadonlyMap<string, number>): boolean => [...needs].every(([k, n]) => (took.get(k) ?? 0) >= n)
  let hit: { ts: number; factions: readonly QuestLogFaction[] } | undefined
  let dry: number | undefined
  for (const [ts, t] of trades) {
    if (t.factions !== undefined) {
      if (hit === undefined || ts > hit.ts) hit = { ts, factions: t.factions }
    } else if (whole(t.took) && (dry === undefined || ts > dry)) dry = ts
  }
  return { ...(hit === undefined ? {} : { hit }), ...(dry === undefined ? {} : { dry }) }
}

interface LoggedTrade {
  took: Map<string, number>
  factions?: readonly QuestLogFaction[]
}

/** Each trade to `who` that took one of the needed items, by time: what it took and its faction lines (a trade's
 *  items share its time and its lines). */
function tradesTo(
  handIns: readonly QuestHandInEvidence[],
  who: string,
  needs: ReadonlyMap<string, number>,
  countKey: (name: string) => string
): Map<number, LoggedTrade> {
  const trades = new Map<number, LoggedTrade>()
  for (const h of handIns) {
    const k = handKey(countKey(h.item))
    if (h.npc.toLowerCase() !== who || !needs.has(k)) continue
    const t = trades.get(h.ts) ?? { took: new Map<string, number>() }
    t.took.set(k, (t.took.get(k) ?? 0) + h.count)
    if (h.factions !== undefined && h.factions.length > 0) t.factions = h.factions
    trades.set(h.ts, t)
  }
  return trades
}

/** A step's standing changes split into raises and lowers, each with the character's row (`questYoursRowFor`). */
export function questToMaxSides(
  factions: readonly { faction: string; up: boolean; amount?: number }[] | undefined,
  rows: readonly QuestYoursRow[] | null | undefined
): Pick<ToMaxInput, 'raises' | 'lowers'> {
  const sides = (factions ?? []).map((f) => {
    const row = questYoursRowFor(rows, f.faction)
    return { up: f.up, side: { faction: f.faction, ...(f.amount === undefined ? {} : { amount: f.amount }), ...(row === undefined ? {} : { row }) } }
  })
  return { raises: sides.filter((x) => x.up).map((x) => x.side), lowers: sides.filter((x) => !x.up).map((x) => x.side) }
}

// ---- words ---------------------------------------------------------------------------------------

const num = (n: number): string => n.toLocaleString('en-US')

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(n: number): string {
  const tens = n % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${num(n)}${suffix}`
}

/** "412 turn-ins · 1,648 Bat Wing" */
export function toMaxHeadline(p: Pick<ToMaxPlan, 'turnIns' | 'items'>): string {
  const turns = `${num(p.turnIns)} turn-in${p.turnIns === 1 ? '' : 's'}`
  return [turns, ...p.items.map((i) => `${num(i.count ?? 1)} ${i.item}`)].join(' · ')
}

/** One "On the way" part: "The Dead goes 35 → -377", "Faydarks Champions maxes on the 1st", "King Tearis Thex already max". */
export function toMaxOtherWords(o: ToMaxOther, up: boolean): string {
  if (o.already === true) return `${o.faction} already max`
  if (o.maxesOn !== undefined) return `${o.faction} maxes on the ${ordinal(o.maxesOn)}`
  if (o.from !== undefined && o.to !== undefined) return `${o.faction} goes ${num(o.from)} → ${o.to <= QUEST_FACTION_FLOOR ? 'min' : num(o.to)}`
  if (o.total !== undefined) return `${o.faction} ${o.total > 0 ? '+' : ''}${num(o.total)} (your standing is not in your export)`
  return `${o.faction} ${up ? 'raised' : 'lowered'} by an amount the page does not state`
}

/** The whole "On the way" line, lowers first; '' when the step moves no other faction. */
export function toMaxOnTheWay(p: Pick<ToMaxPlan, 'lowers' | 'raises'>): string {
  const parts = [...p.lowers.map((o) => toMaxOtherWords(o, false)), ...p.raises.map((o) => toMaxOtherWords(o, true))]
  return parts.length === 0 ? '' : `On the way: ${parts.join(' · ')}`
}

/** "Your last turn-in (Dec 8 19:58) gave no faction: repeats may not count" ('' when it did). */
export function toMaxDryLine(p: Pick<ToMaxPlan, 'dryAt'>, when: (ts: number) => string): string {
  return p.dryAt === undefined ? '' : `Your last turn-in (${when(p.dryAt)}) gave no faction: repeats may not count`
}

/** Under the dry line: the hit before it, if any, and when the count comes back. */
export function toMaxDryNote(p: Pick<ToMaxPlan, 'per' | 'perFrom' | 'loggedAt'>, when: (ts: number) => string): string {
  const per = `${p.per > 0 ? '+' : ''}${String(p.per)}`
  const before = p.perFrom === 'log' ? `The turn-in before it gave ${per}${p.loggedAt === undefined ? '' : ` (${when(p.loggedAt)})`}.` : `The page says ${per} a turn-in.`
  return `${before} No count to max is shown until a later turn-in shows a faction hit.`
}

/** No proof it repeats: "This turn-in gave +100 (Dec 8 20:13). No sign it repeats." (the page's amount before any log). */
export function toMaxOnceLine(p: Pick<ToMaxPlan, 'per' | 'perFrom' | 'loggedAt'>, when: (ts: number) => string): string {
  const per = `${p.per > 0 ? '+' : ''}${String(p.per)}`
  const gave = p.perFrom === 'log' ? `This turn-in gave ${per}${p.loggedAt === undefined ? '' : ` (${when(p.loggedAt)})`}.` : `The page says this turn-in gives ${per}.`
  return `${gave} No sign it repeats.`
}

/** Under the once line: what would bring the count. */
export const TO_MAX_ONCE_NOTE = 'A count to max shows once your log has two turn-ins of it with a faction hit, or the page says it repeats for faction.'

/** Says a turn-in repeats for faction: "faction grind", "repeat ... until it is maxed", "farm ... faction". */
const REPEAT_FACTION_RE = /\bfaction\s+grind|\bgrind\w*\b[^.]*\bfaction|\b(?:repeat|redo|farm)\w*\b[^.]*\b(?:factions?|max\w*)\b|\bfactions?\b[^.]*\b(?:repeat|farm)\w*/i

const sentences = (text: string | undefined): string[] => (text ?? '').split(/(?<=[.!?])\s+/).filter((x) => x.trim() !== '')

/** The quest is marked repeatable, and its repeat step, if named, is this NPC's. */
function markedRepeatable(q: { repeatable?: boolean; repeatStep?: { giver: string } } | undefined, npc: string): boolean {
  return q?.repeatable === true && (q.repeatStep === undefined || q.repeatStep.giver.trim().toLowerCase() === npc)
}

/**
 * Does the page say this turn-in repeats for faction? The quest is marked repeatable (its repeat step, if named, is this
 * NPC's); or a sentence says it repeats for faction (REPEAT_FACTION_RE) on the step itself or a step that gets its item
 * (the Shaman Epic's Tiny Gem: "fast track the faction grind ... for the gem turn in"), or anywhere on the page naming its
 * NPC or the whole item ("repeat the gem quest with Bondl Felligan ... until it is maxed"). A word like "gem" alone is no
 * name: the Opaque Gem is not the Tiny Gem.
 */
export function questRepeatsForFaction(
  q: { repeatable?: boolean; repeatStep?: { giver: string } } | undefined,
  detail: { steps?: readonly QuestStep[]; sayLines?: readonly QuestSayLine[] } | undefined,
  step: { npc?: string; gives?: readonly QuestItemNeed[]; step?: { id: string } }
): boolean {
  const npc = step.npc?.trim().toLowerCase() ?? ''
  if (markedRepeatable(q, npc)) return true
  const items = (step.gives ?? []).map((g) => g.item.trim().toLowerCase()).filter((i) => i !== '')
  if (items.length === 0) return false
  const steps = detail?.steps ?? []
  const said = (s: QuestStep): string[] => [s.text, s.note, s.warn].flatMap(sentences)
  const near = steps.filter((s) => s.id === step.step?.id || (s.receives ?? []).some((r) => items.includes(r.trim().toLowerCase())))
  if (near.flatMap(said).some((x) => REPEAT_FACTION_RE.test(x))) return true
  const page = [...steps.flatMap(said), ...(detail?.sayLines ?? []).flatMap((l) => [...(l.warn ?? []), ...(l.giveWarn ?? [])].flatMap(sentences))]
  const names = (x: string): boolean => {
    const t = x.toLowerCase()
    return (npc !== '' && t.includes(npc)) || items.some((i) => t.includes(i))
  }
  return page.some((x) => REPEAT_FACTION_RE.test(x) && names(x))
}

/** The note on where the count's per turn-in comes from. `when` words a log time ("Dec 6 20:12"). After a turn-in
 *  that gave no faction, the dry line and its note instead. */
export function toMaxPerNote(p: Pick<ToMaxPlan, 'per' | 'perFrom' | 'loggedAt' | 'dryAt'>, when: (ts: number) => string): string {
  if (p.dryAt !== undefined) return `${toMaxDryLine(p, when)}. ${toMaxDryNote(p, when)}`
  const per = `${p.per > 0 ? '+' : ''}${String(p.per)}`
  if (p.perFrom === 'log') return `Counts ${per} a turn-in: the hit your log showed for this hand-in${p.loggedAt === undefined ? '' : ` (${when(p.loggedAt)})`}.`
  return `Counts the page's ${per} a turn-in. Once your log shows this hand-in's real hit ("adjusted by N"), it counts that instead.`
}

/** "About 16.5 pp at Katha Firespinner (your last buy: 100 for 1 pp)": the run's cost from the newest price paid. */
export function toMaxCostWords(count: number, buy: { lastQty: number; lastCopper: number; merchant: string }): string {
  if (buy.lastQty <= 0) return ''
  const pp = (count * buy.lastCopper) / buy.lastQty / 1000
  const shown = pp >= 100 ? num(Math.round(pp)) : String(Number(pp.toFixed(1)))
  const unit = buy.lastCopper / 1000
  return `About ${shown} pp at ${buy.merchant} (your last buy: ${num(buy.lastQty)} for ${String(Number(unit.toFixed(3)))} pp)`
}
