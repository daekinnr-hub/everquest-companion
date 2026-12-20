/**
 * A reading against the rule-read `QuestDetail`, field by field (plan Q4 revised, D10, D18).
 * Text-only differences do not count (`text`, `part`, casing, the leading article); order counts
 * only between steps both sides have. Each difference is ADDITIVE (the reading has a step,
 * hand-in, gate, prereq, count or NPC the rules lack, or drops a rule step that carried no fact)
 * or CONTRADICTING (a different NPC, item, count or order, or the reading drops something the
 * rules state). An absent field is no claim.
 * A misspelling claim (`spellings`) the rules lack is additive; one the rules read as another record
 * contradicts; a rule-found spelling the reading leaves out is no claim.
 *
 * Each difference also has its weight on THE BAR (audit 2026-12-05 section D; owner, the same day: "the AI
 * review override only if it finds serious issues in our attempted step/node extraction"):
 * - SERIOUS: a step the player needs missing or extra; a wrong NPC, handed item, count, coin or zone; acts in
 *   another order; a kind change between hand-in, kill and combine; where the rules read no step that states
 *   anything, a reading the no-step fallback (`sparseTemplate`) does not draw; on a step no rule step pairs with,
 *   words to say, a standing or a danger the rules state nowhere (it would have no step to ride on), or a step the
 *   page ties a task, a spawn or the only working source to (questReviewNeeded.ts, from the wikitext). Only these keep
 *   an AI override's steps.
 * - FACT: a quest-wide gate, a prereq, a misspelling, a hand-in no rule step carries; on a paired step its gate,
 *   faction hits, say, optional, a danger, a source NPC, an item it yields that a later step uses. They ride as field
 *   patches over the rule steps (`factPatch`, questReviewStore.ts), never replacing one.
 * - MINOR: a hail to an NPC the rules already name; a step that only says where a handed item comes from; a
 *   split or a merge; a reward named; a warn that is no danger, the giver's position, say lines. No reason for an
 *   override.
 * Only a SERIOUS or FACT contradiction goes to the Sonnet judge (questReviewDecide.ts).
 * Also `rulesHash`, the key that sends a page back for review when the parser changes (D11). PURE.
 */
import { createHash } from 'node:crypto'
import type { QuestDetail, QuestFactionGate, QuestItemNeed, QuestSpelling, QuestStep, QuestStepKind } from '../../src/shared/quests/types'
import type { QuestEntry } from '../../src/shared/types'
import type { ReaderStep, ReadingFields } from './questReviewSchema'
import { giverName, sparseGives } from '../../src/shared/quests/questTemplate'
import { zoneEntryFromCatalog } from '../../src/shared/zones'
import { nameCore } from './questReviewText'
import { dangerShape } from './questWarnTriage'
import { neededWhy, pageNeeds } from './questReviewNeeded'
import type { PageNeeds } from './questReviewNeeded'

export type DiffField = 'steps' | 'handIns' | 'factionGates' | 'prereqQuests' | 'giverLoc' | 'sayLines' | 'spellings'
export type Severity = 'serious' | 'fact' | 'minor'

export interface Difference {
  field: DiffField
  change: 'missing' | 'extra' | 'different' | 'order'
  additive: boolean
  /** its weight on the bar (header) */
  severity: Severity
  /** the bar's rule, a few words ("a hail to a known NPC"): MINOR ones feed "Patterns worth a parser rule" */
  rule: string
  what: string
}

export interface Comparison {
  differences: Difference[]
  /** reading step index -> the rule step it is the same step as */
  pairs: Map<number, number>
}

/** What the bar reads of the page beyond its rule-read detail: the giver and the catalog's items (the no-step hand-in),
 *  and the wikitext (the steps the page ties a task, a spawn or the only source to: questReviewNeeded.ts). */
export type ComparePage = Pick<QuestEntry, 'giver' | 'requiredItems'> & { wikitext?: string }

type Step = ReaderStep | QuestStep
type Out = Difference[]
type Weight = readonly [Severity, string]
/** A list difference's weight from its change, the item's key and the reading's count. */
type Weigh = (change: Difference['change'], key: string, count?: number) => Weight
interface Where {
  field: DiffField
  label: string
  weigh: Weigh
}
/** One value of a paired step: its label and its weight. */
interface Mark {
  label: string
  weight: Weight
}

const k = (s: string | undefined): string => (s === undefined ? '' : nameCore(s))
/** A faction's key: spaces and punctuation ignored, so the pack's spelling (`Temple of Solusek Ro`,
 *  questResolve.ts) meets a reading's run-together one (`TempleofSolusekRo`). */
const fk = (s: string | undefined): string => k(s).replace(/[^a-z0-9]/g, '')
const add = (out: Out, d: Omit<Difference, 'severity' | 'rule'>, [severity, rule]: Weight): void => {
  out.push({ ...d, severity, rule })
}
const always =
  (w: Weight): Weigh =>
  () =>
    w

export function describeDiff(d: Difference): string {
  return `${d.additive ? 'adds' : 'CONTRADICTS'} ${d.field}: ${d.what}`
}

/** A difference as the store lists a MINOR one: the bar's rule, then what differs. */
export const barLine = (d: Difference): string => `${d.rule}: ${d.what}`

// ---- named lists ------------------------------------------------------------------------------

function needMap(list: readonly QuestItemNeed[]): Map<string, { item: string; count?: number }> {
  const m = new Map<string, { item: string; count?: number }>()
  for (const n of list) {
    const prev = m.get(k(n.item))
    const count = prev ? (prev.count ?? 1) + (n.count ?? 1) : n.count
    m.set(k(n.item), count === undefined ? { item: n.item } : { item: n.item, count })
  }
  return m
}

const sameNeeds = (a: ReadonlyMap<string, { count?: number }>, b: ReadonlyMap<string, { count?: number }>): boolean => a.size === b.size && [...a].every(([key, n]) => b.get(key)?.count === n.count && b.has(key))

/** Item lists with counts (`handIns`, a step's `gives` / `needs`). */
function compareNeeds(at: Where, read: readonly QuestItemNeed[], rules: readonly QuestItemNeed[], out: Out): void {
  const { field, label, weigh } = at
  const a = needMap(read)
  const b = needMap(rules)
  for (const [key, n] of a) {
    const r = b.get(key)
    if (!r) add(out, { field, change: 'extra', additive: true, what: `${label}${n.item}${n.count ? ` x${String(n.count)}` : ''} the rules lack` }, weigh('extra', key, n.count))
    else if (n.count !== r.count) {
      const additive = r.count === undefined
      // a count the reading leaves unstated is no claim (validation drops one the page does not state; a recipe's count)
      const w: Weight = n.count === undefined ? ['minor', 'a count left unstated'] : weigh('different', key, n.count)
      add(out, { field, change: 'different', additive, what: `${label}${n.item}: count ${String(n.count ?? 'unstated')} against the rules' ${String(r.count ?? 'unstated')}` }, w)
    }
  }
  for (const [key, r] of b) if (!a.has(key)) add(out, { field, change: 'missing', additive: false, what: `${label}drops ${r.item}` }, weigh('missing', key))
}

function compareNames(at: Where, read: readonly string[], rules: readonly string[], out: Out): void {
  const { field, label, weigh } = at
  const a = new Map(read.map((n) => [k(n), n]))
  const b = new Map(rules.map((n) => [k(n), n]))
  for (const [key, n] of a) if (!b.has(key)) add(out, { field, change: 'extra', additive: true, what: `${label}${n} the rules lack` }, weigh('extra', key))
  for (const [key, n] of b) if (!a.has(key)) add(out, { field, change: 'missing', additive: false, what: `${label}drops ${n}` }, weigh('missing', key))
}

const gateText = (g: QuestFactionGate): string => `${g.standing}${g.faction ? ` with ${g.faction}` : ''}`
/** A gate as compareValue sees it: the faction by its key, so a spelling alone is no difference. */
const gateKey = (g: QuestFactionGate): string => `${g.standing}${g.faction ? ` with ${fk(g.faction)}` : ''}`

const GATE: Weight = ['fact', 'a quest gate']

function compareGates(read: readonly QuestFactionGate[], rules: readonly QuestFactionGate[], out: Out): void {
  const a = new Map(read.map((g) => [fk(g.faction), g]))
  const b = new Map(rules.map((g) => [fk(g.faction), g]))
  for (const [key, g] of a) {
    const r = b.get(key)
    if (!r) add(out, { field: 'factionGates', change: 'extra', additive: true, what: `gate ${gateText(g)} the rules lack` }, GATE)
    else if (g.standing.toLowerCase() !== r.standing.toLowerCase()) add(out, { field: 'factionGates', change: 'different', additive: false, what: `gate ${gateText(g)} against the rules' ${gateText(r)}` }, GATE)
  }
  for (const [key, r] of b) if (!a.has(key)) add(out, { field: 'factionGates', change: 'missing', additive: false, what: `drops gate ${gateText(r)}` }, GATE)
}

const SPELLING: Weight = ['fact', 'a misspelling']

/** Misspelling claims, by kind and the page's spelling: the rules' (questResolve.ts spelling step) against the reading's. */
function compareSpellings(read: readonly QuestSpelling[], rules: readonly QuestSpelling[], out: Out): void {
  const key = (x: QuestSpelling): string => `${x.kind}|${k(x.page)}`
  const b = new Map(rules.map((x) => [key(x), x]))
  for (const x of read) {
    const r = b.get(key(x))
    if (!r) add(out, { field: 'spellings', change: 'extra', additive: true, what: `${x.kind} "${x.page}" is a misspelling of ${x.means}, which the rules lack` }, SPELLING)
    else if (k(r.means) !== k(x.means)) add(out, { field: 'spellings', change: 'different', additive: false, what: `${x.kind} "${x.page}" means ${x.means} against the rules' ${r.means}` }, SPELLING)
  }
}

const LOC: Weight = ['minor', 'the giver position']

function compareLoc(read: ReadingFields['giverLoc'], rules: QuestDetail['giverLoc'], out: Out): void {
  if (!read) return
  if (!rules) add(out, { field: 'giverLoc', change: 'extra', additive: true, what: `giver at ${String(read.y)}, ${String(read.x)} the rules lack` }, LOC)
  else if (Math.abs(read.y - rules.y) > 1 || Math.abs(read.x - rules.x) > 1) add(out, { field: 'giverLoc', change: 'different', additive: false, what: `giver at ${String(read.y)}, ${String(read.x)} against the rules' ${String(rules.y)}, ${String(rules.x)}` }, LOC)
}

// ---- steps ------------------------------------------------------------------------------------

function itemsOf(s: Step): string[] {
  return [...new Set([...(s.gives ?? []), ...(s.needs ?? [])].map((n) => k(n.item)).concat((s.receives ?? []).map(k)))].sort()
}

const signature = (s: Step): string => `${s.kind}|${k(s.npc)}|${itemsOf(s).join(',')}`

/** A step that states nothing but its text: dropping it loses no fact. */
export function isBareStep(s: Step): boolean {
  return s.kind === 'other' && !s.npc && itemsOf(s).length === 0 && !s.gate && !s.say && !s.coin && !s.warn && pageFactions(s).length === 0
}

type StepFaction = NonNullable<ReaderStep['factions']>[number]

/** The changes a step states from the page: a kill's hits from our mob data (`from: 'mob'`) are no reading of the page. */
export function pageFactions(s: Step): StepFaction[] {
  return (s.factions ?? []).filter((f) => !('from' in f) || f.from !== 'mob')
}

const hitText = (f: StepFaction): string => `${f.faction} ${f.up ? 'up' : 'down'}${f.amount === undefined ? '' : ` ${String(f.amount)}`}`

/** The reading's faction changes that the rule step lacks or states otherwise (an amount the rules leave unstated counts). */
export function newHits(s: Step, r: Step): StepFaction[] {
  const rules = new Map(pageFactions(r).map((f) => [fk(f.faction), f]))
  return pageFactions(s).filter((f) => {
    const g = rules.get(fk(f.faction))
    return g?.up !== f.up || (f.amount !== undefined && f.amount !== g.amount)
  })
}

const HIT: Weight = ['fact', 'a faction hit']

/**
 * A paired step's faction changes (plan D20). A reading that states none makes no claim. One it
 * states that the rules lack, or an amount the rules leave unstated, is additive; the other
 * direction or another amount, or a rule change it leaves out while stating others, contradicts.
 */
function compareFactions(label: string, s: Step, r: Step, out: Out): void {
  const read = pageFactions(s)
  if (read.length === 0) return
  const rules = new Map(pageFactions(r).map((f) => [fk(f.faction), f]))
  for (const f of read) {
    const g = rules.get(fk(f.faction))
    if (!g) add(out, { field: 'steps', change: 'extra', additive: true, what: `${label}faction ${hitText(f)} the rules lack` }, HIT)
    else if (f.up !== g.up || (f.amount !== undefined && g.amount !== undefined && f.amount !== g.amount)) add(out, { field: 'steps', change: 'different', additive: false, what: `${label}faction ${hitText(f)} against the rules' ${hitText(g)}` }, HIT)
    else if (f.amount !== undefined && g.amount === undefined) add(out, { field: 'steps', change: 'different', additive: true, what: `${label}faction ${hitText(f)}: an amount the rules lack` }, HIT)
  }
  const stated = new Set(read.map((f) => fk(f.faction)))
  for (const [key, g] of rules) if (!stated.has(key)) add(out, { field: 'steps', change: 'missing', additive: false, what: `${label}drops faction ${hitText(g)}` }, HIT)
}

function stepLabel(s: Step): string {
  const items = [...(s.gives ?? []), ...(s.needs ?? [])].map((n) => n.item).concat(s.receives ?? [])
  return `${s.kind}${s.npc ? ` ${s.npc}` : ''}${items.length > 0 ? ` [${items.join(', ')}]` : ''} ("${s.text.slice(0, 60)}")`
}

function loosely(a: Step, b: Step): boolean {
  if (k(a.npc) !== '' && k(a.npc) === k(b.npc)) return true
  const items = new Set(itemsOf(b))
  return itemsOf(a).some((i) => items.has(i))
}

/** How alike two steps are that share an NPC or an item: the NPC first, then what is handed over. */
function likeness(a: Step, b: Step): number {
  if (!loosely(a, b)) return 0
  const items = new Set(itemsOf(b))
  const gives = new Set((b.gives ?? []).map((n) => k(n.item)))
  const sameNpc = k(a.npc) !== '' && k(a.npc) === k(b.npc)
  return (sameNpc ? 4 : 0) + 2 * (a.gives ?? []).filter((n) => gives.has(k(n.item))).length + itemsOf(a).filter((i) => items.has(i)).length + (a.kind === b.kind ? 1 : 0)
}

/** Same signature first, in page order; then the most alike pairs of what is left. */
function pairSteps(read: readonly Step[], rules: readonly Step[]): Map<number, number> {
  const pairs = new Map<number, number>()
  const used = new Set<number>()
  read.forEach((s, i) => {
    const j = rules.findIndex((r, n) => !used.has(n) && signature(s) === signature(r))
    if (j < 0) return
    pairs.set(i, j)
    used.add(j)
  })
  const cands: [number, number, number][] = []
  read.forEach((s, i) => {
    if (!pairs.has(i)) rules.forEach((r, j) => (used.has(j) ? undefined : cands.push([likeness(s, r), i, j])))
  })
  for (const [score, i, j] of cands.sort((x, y) => y[0] - x[0] || Math.abs(x[1] - x[2]) - Math.abs(y[1] - y[2]))) {
    if (score === 0 || pairs.has(i) || used.has(j)) continue
    pairs.set(i, j)
    used.add(j)
  }
  return pairs
}

/** One optional value of a paired step: added, changed or dropped. */
function compareValue(at: Mark, read: string | undefined, rules: string | undefined, out: Out): void {
  if (k(read) === k(rules)) return
  const change = rules === undefined ? 'extra' : read === undefined ? 'missing' : 'different'
  add(out, { field: 'steps', change, additive: rules === undefined, what: `${at.label}${read ?? '(none)'} against the rules' ${rules ?? '(none)'}` }, at.weight)
}

const LOOSE_KINDS = new Set(['get', 'other'])

/** A zone as the zone table names it, any spelling it knows (`East Karana` is `Eastern Plains of Karana`): the pack folds step zones so (questResolve.ts). */
const zoneName = (z: string): string => k(zoneEntryFromCatalog(z)?.name ?? z)

/** A zone counts only when both sides state one and neither name holds the other ("Freeport" / "East Freeport"), by the zone table's names. */
function zonesDiffer(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false
  const [x, y] = [zoneName(a), zoneName(b)]
  return !x.includes(y) && !y.includes(x)
}

// ---- the bar: what the page already knows -------------------------------------------------------

/** The rules read no step that states anything: the app draws one hand-in to the giver (`sparseTemplate`). */
interface Sparse {
  items: Map<string, { item: string; count?: number }>
  /** the reading steps that say the quest is more than, or other than, that hand-in */
  beyond: Set<number>
}

interface Bar {
  rules: readonly Step[]
  read: readonly Step[]
  /** items on rule steps or in the rules' hand-ins */
  ruleItems: Set<string>
  ruleStepItems: Set<string>
  ruleGives: Map<string, { item: string; count?: number }>
  ruleReceives: Set<string>
  /** NPCs a rule step, a say line or the giver names */
  known: Set<string>
  /** what the rules' say lines and steps tell the player to say */
  ruleSays: Set<string>
  /** the standings the rules' steps and quest gates require (`gateKey`, lower case) */
  ruleGates: Set<string>
  readItems: Set<string>
  /** items a reading step hands over or needs */
  readConsumed: Set<string>
  giver: string
  sparse?: Sparse
  /** what the page ties to a step beyond its words and items (no wikitext: nothing) */
  needs?: PageNeeds
  /** the NPCs of both sides' steps, for `neededWhy`'s short names */
  npcs: string[]
}

/** Why the page needs a reading step beyond its words and items (questReviewNeeded.ts), or undefined. */
const pageNeed = (s: Step, bar: Bar): string | undefined => neededWhy(s, bar.needs, bar.npcs)

const SOURCE_KINDS: ReadonlySet<QuestStepKind> = new Set(['get', 'buy', 'loot', 'kill'])
const ACTS: ReadonlySet<QuestStepKind> = new Set(['give', 'kill', 'talk', 'craft'])

/** Words to say that no rule say line or step states: the player needs them to go on, on whatever step they stand. */
const newSay = (s: Step, bar: Bar): boolean => k(s.say) !== '' && !bar.ruleSays.has(k(s.say))
/** A standing no rule step or quest gate requires: on a step no rule step pairs with it has nowhere to ride. */
const newGate = (s: Step, bar: Bar): boolean => s.gate !== undefined && !bar.ruleGates.has(gateKey(s.gate).toLowerCase())
/** A danger (questWarnTriage.ts's shapes) no rule step warns of: the danger mark is something that can hurt the player. */
function newDanger(s: Step, bar: Bar): boolean {
  const shape = s.warn === undefined ? undefined : dangerShape(s.warn)
  return shape !== undefined && !bar.rules.some((r) => r.warn !== undefined && dangerShape(r.warn) === shape)
}
/** What a step says the player must know whatever step it stands on: words to say, a standing, a danger. */
const ownFacts = (s: Step, bar: Bar): boolean => newSay(s, bar) || newGate(s, bar) || newDanger(s, bar)

/** A talk that counts: it yields an item no rule step yields, or it is to an NPC the page's rules never name. */
function talkCounts(s: Step, bar: Bar): boolean {
  return (s.receives ?? []).some((x) => !bar.ruleReceives.has(k(x))) || (k(s.npc) !== '' && !bar.known.has(k(s.npc)))
}

/** A reading step the no-step fallback's one hand-in does not stand for. */
function beyondFallback(s: Step, items: ReadonlyMap<string, unknown>, bar: Bar): boolean {
  if (isBareStep(s)) return false
  if (ownFacts(s, bar) || pageNeed(s, bar) !== undefined) return true
  if (s.kind === 'talk') return talkCounts(s, bar)
  if (s.kind === 'travel') return k(s.npc) !== ''
  if (!SOURCE_KINDS.has(s.kind)) return true
  const its = itemsOf(s)
  return its.length === 0 || its.some((i) => !items.has(i))
}

/** The fallback draws this step: one hand-in to the giver of exactly its items and counts, no coin, no words or standing of its own. */
function drawnByFallback(s: Step, items: Sparse['items'], bar: Bar): boolean {
  const plain = !s.coin && !ownFacts(s, bar)
  return plain && s.kind === 'give' && bar.giver !== '' && k(s.npc) === bar.giver && (s.gives ?? []).length > 0 && sameNeeds(needMap(s.gives ?? []), items)
}

function sparseOf(rules: QuestDetail, page: ComparePage | undefined, bar: Bar): Sparse {
  const items = needMap(sparseGives(page ?? {}, rules))
  const beyond = bar.read.flatMap((s, i) => (beyondFallback(s, items, bar) ? [i] : []))
  if (beyond.length === 1 && drawnByFallback(bar.read[beyond[0]], items, bar)) return { items, beyond: new Set() }
  // no step stands out: every step that states anything says the quest is other than the fallback's hand-in
  return { items, beyond: new Set(beyond.length > 0 ? beyond : bar.read.flatMap((s, i) => (isBareStep(s) ? [] : [i]))) }
}

function barOf(f: ReadingFields, rules: QuestDetail, page: ComparePage | undefined): Bar {
  const R = rules.steps ?? []
  const A = f.steps ?? []
  const ruleStepItems = new Set(R.flatMap(itemsOf))
  const giver = k(giverName(page?.giver))
  const bar: Bar = {
    rules: R,
    read: A,
    ruleStepItems,
    ruleItems: new Set([...ruleStepItems, ...(rules.handIns ?? []).map((n) => k(n.item))]),
    ruleGives: needMap(R.flatMap((s) => s.gives ?? [])),
    ruleReceives: new Set(R.flatMap((s) => (s.receives ?? []).map(k))),
    known: new Set([...R.map((s) => k(s.npc)), ...(rules.sayLines ?? []).map((l) => k(l.npc)), giver].filter((n) => n !== '')),
    ruleSays: new Set([...R.map((s) => k(s.say)), ...(rules.sayLines ?? []).map((l) => k(l.say))].filter((n) => n !== '')),
    ruleGates: new Set([...R.flatMap((s) => (s.gate ? [s.gate] : [])), ...(rules.factionGates ?? [])].map((g) => gateKey(g).toLowerCase())),
    readItems: new Set(A.flatMap(itemsOf)),
    readConsumed: new Set(A.flatMap((s) => [...(s.gives ?? []), ...(s.needs ?? [])].map((n) => k(n.item)))),
    giver,
    needs: page?.wikitext === undefined ? undefined : pageNeeds(page.wikitext),
    npcs: [...new Set([...R, ...A].flatMap((s) => (s.npc ? [s.npc] : [])))]
  }
  if (R.every(isBareStep)) bar.sparse = sparseOf(rules, page, bar)
  return bar
}

// ---- the bar: what one difference weighs ----------------------------------------------------------

const SPLIT: Weight = ['minor', 'a split of a rule step']
const SOURCE: Weight = ['minor', 'where a handed item comes from']

const sourceWeight = (s: Step, bar: Bar, what: string): Weight => {
  const its = itemsOf(s)
  return its.length > 0 && its.every((i) => bar.ruleItems.has(i)) ? SOURCE : ['serious', what]
}

/** A hand-in a rule step with the same NPC already makes. */
const splitGive = (s: Step, bar: Bar): boolean => (s.gives ?? []).length > 0 && bar.rules.some((r) => k(r.npc) !== '' && k(r.npc) === k(s.npc) && (s.gives ?? []).every((g) => (r.gives ?? []).some((h) => k(h.item) === k(g.item))))
const splitCraft = (s: Step, bar: Bar): boolean => (s.receives ?? []).some((x) => bar.rules.some((r) => r.kind === 'craft' && (r.receives ?? []).some((y) => k(y) === k(x))))

/** A reading step the rules lack, by its kind (audit D rule 2). */
const EXTRA: Partial<Record<QuestStepKind, (s: Step, bar: Bar) => Weight>> = {
  give: (s, bar) => (splitGive(s, bar) ? SPLIT : ['serious', 'a hand-in the rules lack']),
  talk: (s, bar) => (talkCounts(s, bar) ? ['serious', 'a talk the rules lack'] : ['minor', 'a hail to a known NPC']),
  kill: (s, bar) => (bar.rules.some((r) => r.kind === 'kill' && k(r.npc) === k(s.npc)) ? SPLIT : sourceWeight(s, bar, 'a kill the rules lack')),
  craft: (s, bar) => (splitCraft(s, bar) ? SPLIT : ['serious', 'a combine the rules lack']),
  get: (s, bar) => sourceWeight(s, bar, 'an item the rules lack'),
  loot: (s, bar) => sourceWeight(s, bar, 'an item the rules lack'),
  buy: (s, bar) => sourceWeight(s, bar, 'an item the rules lack'),
  travel: () => ['serious', 'a travel the rules lack'],
  // its standing is one the rules state already (a new one counts before the kind: `newGate`)
  faction: () => ['minor', 'a gate step the rules state']
}

function extraWeight(s: Step, i: number, bar: Bar): Weight {
  if (bar.sparse) return bar.sparse.beyond.has(i) ? ['serious', 'no rule steps, and the fallback does not draw it'] : ['minor', 'the no-step fallback draws it']
  if (isBareStep(s)) return ['minor', 'a bare line']
  if (newSay(s, bar)) return ['serious', 'words to say the rules lack']
  if (newGate(s, bar)) return ['serious', 'a standing the rules lack']
  if (newDanger(s, bar)) return ['serious', 'a danger the rules lack']
  // a hail, talk or item source the page ties a task, a spawn or the only working source to (owner 2026-12-05)
  const need = pageNeed(s, bar)
  if (need !== undefined) return ['serious', need]
  const byKind = EXTRA[s.kind]
  if (byKind) return byKind(s, bar)
  return (k(s.npc) === '' || bar.known.has(k(s.npc))) && itemsOf(s).every((x) => bar.ruleItems.has(x)) ? ['minor', 'a plain line'] : ['serious', 'a plain step the rules lack']
}

/** A rule step no reading step pairs with (audit D rule 3). */
function droppedWeight(r: Step, bar: Bar): Weight {
  if (isBareStep(r)) return ['minor', 'a bare line']
  const its = itemsOf(r)
  const merged = bar.read.some((s) => (k(r.npc) === '' || k(s.npc) === k(r.npc)) && (its.length > 0 || k(r.npc) !== '') && its.every((x) => itemsOf(s).includes(x)))
  if (merged) return ['minor', 'merged into another step']
  return its.length > 0 && its.every((x) => bar.readItems.has(x)) ? ['minor', 'its items on other steps'] : ['serious', 'a rule step dropped']
}

/** What a kind is for: a change within one, or to or from a plain step, refines it (audit D rule 4). */
const CLASS: Record<QuestStepKind, string> = { give: 'hand', kill: 'fight', get: 'get', loot: 'get', buy: 'get', craft: 'combine', talk: 'speak', travel: 'move', faction: 'stand', other: 'other' }

function kindWeight(read: QuestStepKind, rule: QuestStepKind): Weight {
  const both = new Set([CLASS[read], CLASS[rule]])
  const refine = both.size === 1 || both.has('other') || (both.has('speak') && both.has('move'))
  return refine ? ['minor', 'a kind refined'] : ['serious', 'another kind']
}

function npcWeight(s: Step, r: Step): Weight {
  if (s.npc && r.npc) return ['serious', 'another NPC']
  if (!s.npc) return ['serious', 'an NPC dropped']
  return ACTS.has(s.kind) && s.kind !== 'craft' ? ['serious', 'an NPC added'] : ['fact', 'a source NPC']
}

/** Out-of-order pairs: SERIOUS when two acts (give, kill, talk, combine) swap (audit D rule 5). */
function orderWeight(read: readonly Step[], pairs: ReadonlyMap<number, number>): Weight {
  const entries = [...pairs.entries()].sort((a, b) => a[0] - b[0])
  const acts = (i: number): boolean => ACTS.has(read[i].kind)
  const swapped = entries.some(([i, j], x) => acts(i) && entries.slice(x + 1).some(([i2, j2]) => j2 < j && acts(i2)))
  return swapped ? ['serious', 'acts in another order'] : ['minor', 'another order']
}

function handInWeigh(f: ReadingFields, bar: Bar): Weigh {
  if (bar.sparse) return always(sameNeeds(needMap(f.handIns ?? []), bar.sparse.items) ? ['minor', 'the hand-ins the fallback draws'] : ['serious', 'no rule steps, and the fallback hands in other items'])
  return (change, key, count) => {
    if (change === 'missing') return ['fact', 'a hand-in dropped']
    if (change === 'extra') return bar.ruleStepItems.has(key) ? ['minor', 'a hand-in a rule step carries'] : ['fact', 'a hand-in no rule step carries']
    return bar.ruleGives.get(key)?.count === count && bar.ruleGives.has(key) ? ['minor', 'a hand-in a rule step carries'] : ['fact', 'a hand-in count']
  }
}

// ---- paired steps -------------------------------------------------------------------------------

interface Cx {
  out: Out
  bar: Bar
}

function compareStepItems(cx: Cx, label: string, s: Step, r: Step): void {
  const { bar, out } = cx
  const needs: Weigh = (change, key) => {
    if (change === 'extra') return bar.ruleItems.has(key) ? ['minor', 'a need a rule step names'] : ['serious', 'a need the rules lack']
    if (change === 'missing') return bar.readItems.has(key) ? ['minor', 'a need on another step'] : ['serious', 'a need dropped']
    return ['serious', 'a count']
  }
  const receives: Weigh = (change, key) => {
    if (change === 'missing') return ['fact', 'a yield dropped']
    if (bar.ruleReceives.has(key)) return ['minor', 'a yield a rule step names']
    return bar.readConsumed.has(key) ? ['fact', 'a yield a later step uses'] : ['minor', 'a reward on a step']
  }
  compareNeeds({ field: 'steps', label: `${label}gives `, weigh: always(['serious', 'a handed item']) }, s.gives ?? [], r.gives ?? [], out)
  // a combine that states no ingredients makes no claim about them (the briefs asked for none before 2026-12-05)
  if (s.kind !== 'craft' || (s.needs ?? []).length > 0) compareNeeds({ field: 'steps', label: `${label}needs `, weigh: needs }, s.needs ?? [], r.needs ?? [], out)
  compareNames({ field: 'steps', label: `${label}receives `, weigh: receives }, s.receives ?? [], r.receives ?? [], out)
}

/** A paired step's gate: the faction by its key, so a spelling alone is no difference. */
function compareGate(label: string, s: Step, r: Step, out: Out): void {
  if ((s.gate ? gateKey(s.gate) : undefined)?.toLowerCase() === (r.gate ? gateKey(r.gate) : undefined)?.toLowerCase()) return
  compareValue({ label: `${label}gate `, weight: ['fact', 'a step gate'] }, s.gate ? gateText(s.gate) : undefined, r.gate ? gateText(r.gate) : undefined, out)
}

/** A danger's words are text: only a warn the rules lack counts (additive); a rule step's `note` is a warn the triage moved.
 *  One the triage keeps as a danger (questWarnTriage.ts) is FACT: it rides onto the rule step; a tip is MINOR. */
function compareWarn(label: string, s: Step, r: Step, out: Out): void {
  if (s.warn === undefined || r.warn !== undefined || ('note' in r && r.note !== undefined)) return
  add(out, { field: 'steps', change: 'extra', additive: true, what: `${label}warn "${s.warn}" the rules lack` }, dangerShape(s.warn) ? ['fact', 'a danger'] : ['minor', 'a warn'])
}

function comparePair(cx: Cx, s: Step, r: Step): void {
  const { out } = cx
  const label = `step "${r.text.slice(0, 50)}": `
  if (s.kind !== r.kind) add(out, { field: 'steps', change: 'different', additive: LOOSE_KINDS.has(r.kind), what: `${label}kind ${s.kind} against the rules' ${r.kind}` }, kindWeight(s.kind, r.kind))
  compareValue({ label: `${label}npc `, weight: npcWeight(s, r) }, s.npc, r.npc, out)
  compareGate(label, s, r, out)
  compareValue({ label: `${label}say `, weight: ['fact', 'a say'] }, s.say, r.say, out)
  compareValue({ label: `${label}coin `, weight: ['serious', 'a coin cost'] }, s.coin, r.coin, out)
  compareStepItems(cx, label, s, r)
  if (zonesDiffer(s.zone, r.zone)) compareValue({ label: `${label}zone `, weight: ['serious', 'another zone'] }, s.zone, r.zone, out)
  compareFactions(label, s, r, out)
  compareWarn(label, s, r, out)
  const opt = s.optional === true
  if (opt !== (r.optional === true)) add(out, { field: 'steps', change: 'different', additive: opt, what: `${label}optional ${String(opt)}` }, ['fact', 'optional'])
  // an any-order group: counted so an owner override can state it (Call for Aid), MINOR so it alone makes no AI override
  if (s.group !== r.group) add(out, { field: 'steps', change: 'different', additive: r.group === undefined, what: `${label}group ${String(s.group)}` }, ['minor', 'an any-order group'])
}

function compareSteps(cx: Cx, read: readonly Step[], rules: readonly Step[]): Map<number, number> {
  const { bar, out } = cx
  const pairs = pairSteps(read, rules)
  const paired = new Set(pairs.values())
  read.forEach((s, i) => {
    const j = pairs.get(i)
    if (j === undefined) add(out, { field: 'steps', change: 'extra', additive: true, what: `a step the rules lack: ${stepLabel(s)}` }, extraWeight(s, i, bar))
    else comparePair(cx, s, rules[j])
  })
  rules.forEach((r, j) => {
    if (!paired.has(j)) add(out, { field: 'steps', change: 'missing', additive: isBareStep(r), what: `drops the rule step ${stepLabel(r)}` }, droppedWeight(r, bar))
  })
  const order = [...pairs.entries()].sort((a, b) => a[0] - b[0]).map(([, j]) => j)
  if (order.some((j, n) => n > 0 && j < order[n - 1])) add(out, { field: 'steps', change: 'order', additive: false, what: 'the steps both sides have stand in a different order' }, orderWeight(read, pairs))
  return pairs
}

/**
 * Every real difference between a reading and the rules, each weighed on the bar; none means the reading
 * agrees. `page` (the catalog's giver and items) lets the bar see the no-step fallback and the giver;
 * without it (a pairing or a retire check) the weights are rougher, the differences the same.
 */
export function compareReading(f: ReadingFields, rules: QuestDetail, page?: ComparePage): Comparison {
  const out: Out = []
  const bar = barOf(f, rules, page)
  const pairs = f.steps ? compareSteps({ out, bar }, f.steps, rules.steps ?? []) : new Map<number, number>()
  if (f.handIns) compareNeeds({ field: 'handIns', label: 'hand-in ', weigh: handInWeigh(f, bar) }, f.handIns, rules.handIns ?? [], out)
  if (f.factionGates) compareGates(f.factionGates, rules.factionGates ?? [], out)
  if (f.prereqQuests) compareNames({ field: 'prereqQuests', label: 'prereq ', weigh: always(['fact', 'a prereq']) }, f.prereqQuests, rules.prereqQuests ?? [], out)
  compareLoc(f.giverLoc, rules.giverLoc, out)
  if (f.sayLines) compareNames({ field: 'sayLines', label: 'say ', weigh: always(['minor', 'a say line']) }, f.sayLines.map((l) => l.say), (rules.sayLines ?? []).map((l) => l.say), out)
  if (f.spellings) compareSpellings(f.spellings, rules.spellings ?? [], out)
  return { differences: out, pairs }
}

export const allAdditive = (c: Comparison): boolean => c.differences.every((d) => d.additive)

/** The differences the bar counts: a MINOR one is no reason for an override, nor for a judge. */
export const countedDiffs = (c: Comparison): Difference[] => c.differences.filter((d) => d.severity !== 'minor')
export const hasSerious = (c: Comparison): boolean => c.differences.some((d) => d.severity === 'serious')

/** The contradictions the bar counts, as stable lines ("<field>: <what>", sorted): what a judge ruled on. A rule
 *  change that leaves these the same raises nothing new for a judge (`ruled`, questReviewDecide.ts carriedRuling). */
export const contradictionKeys = (c: Comparison): string[] => [...new Set(countedDiffs(c).filter((d) => !d.additive).map((d) => `${d.field}: ${d.what}`))].sort()

/** The fields a difference touches: an override holds only these (D10). */
export function differingFields(c: Comparison): DiffField[] {
  return [...new Set(c.differences.map((d) => d.field))]
}

// ---- the rules' key ---------------------------------------------------------------------------

function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable)
  if (typeof v !== 'object' || v === null) return v
  const rec = v as Record<string, unknown>
  return Object.fromEntries(Object.keys(rec).sort().map((key) => [key, stable(rec[key])]))
}

/**
 * A short stable hash of what the rules READ from the page: sorted keys, and none of the derived
 * or volatile fields (`pageId`, `pageRev`, `reviewRev`, `wikiDeleted`, a step's `id` and `order`), so a change to
 * how the files store the detail does not send every page back for review. Changing this
 * definition: run `quest-review.sh rehash` once (it re-stamps the store with no model).
 */
export function rulesHash(detail: QuestDetail): string {
  // `wikiDeleted` (the wiki's {{Delete}} tag) is no reading of the quest: outside it like `pageRev`, so adding it moved no hash.
  // `spellings` (build time, questResolve.ts's spelling step) is how the rules resolve names in our data, like an
  // item's `page`, not a reading of the page: outside it too, so adding it moved no stored hash (2026-12-05).
  // A say line's `gave` and `lead` (the hand-in before it and the bold lines after that, questSay.ts, 2026-12-08) are
  // display for the hand-in step, not a reading the review compares: outside it, so adding them moved no stored hash.
  // The owner's observations (questObservations.ts, 2026-12-08) are his log's, not a reading of the page: outside it too.
  const { pageRev: _p, reviewRev: _r, pageId: _i, wikiDeleted: _d, spellings: _sp, observed: _ob, steps, ...said } = detail
  // So are its `go`, `warn`, `giveWarn`, `near`, `wait`, `left`, `greet` (travel, warnings, timed waits; questSay.ts, 2026-12-08).
  const rest = said.sayLines ? { ...said, sayLines: said.sayLines.map(({ gave: _g, lead: _l, go: _o, warn: _w, giveWarn: _gw, near: _n, wait: _wt, left: _lf, greet: _gr, ...l }) => l) } : said
  // A step's `factions` and `warn` are settled on the final steps whoever read them (questStepFacts.ts),
  // so they never make an override stale: outside the hash (2026-12-02; the hash of every page without them is unchanged).
  // A step's `note` is a `warn` the triage moved (questWarnTriage.ts): outside it the same way.
  // A step's `role` (an AI reading's action / advice label, 2026-12-03) is no reading of the rules: outside
  // it too. No rule-read step states one, so leaving it out moved no stored hash (no `rehash`).
  // A step's `era` (a part's own `{{X Era Inline}}`, questPartEra.ts, 2026-12-18) is set on the final steps: outside it too.
  const read = steps ? { ...rest, steps: steps.map(({ id: _id, order: _o, factions: _f, warn: _w, note: _n, role: _ro, era: _e, ...s }) => s) } : rest
  return createHash('sha1').update(JSON.stringify(stable(read))).digest('hex').slice(0, 12)
}

export function sortedJson(v: unknown): string {
  return JSON.stringify(stable(v), null, 2)
}
