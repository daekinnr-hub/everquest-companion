// shared/quests/questFocus.ts — what one step takes and gives, in a few words: the step panel's focus
// block and the overlay hover card's first line (owner, 2026-12-03, on the Blessing of Nobility panel:
// "i need also a quick way to know what's the INPUT and OUTPUT here. TURN IN and REWARD. so much here
// it's hard to focus on what i need to do"). Pure: the panel and the overlay only draw it.
//
// A give step: "Turn in" (its coin and its own `gives`, as `questBringSplit` counts them, each with have /
// need and, while unmet, where it comes from) -> "Reward" (`questStepGives`). An input NAMES THE ITEM, not
// the node: a sub-quest's reward reads "SoulFire" with "from: Zimel's Blades", never "Quest: Zimel's
// Blades (SoulFire)". Other kinds take their own verbs: kill -> loot, loot / buy from X, say a phrase to X,
// go to a zone, reach a standing, bring coin, combine -> makes, do a quest -> its reward.
//
// The status is ONE line: done, "Ready", "Can't yet: <the first thing it lacks>" (+N more), or "Ready if:"
// for what the app cannot see (coin, a standing with no faction dump). The lacks are questReady.ts's, so
// the panel, the graph's ready state and the overlay's Ready agree.
//
// SPAWNS (owner 2026-12-03, The Fiery Avenger's Kill Miragul: "it's not obvious that you need to turn something
// in to get him to fight you"; questSpawn.ts): a step whose NPC another step spawns carries `spawnFirst`
// ("Spawn first: give Miragul's Phylactery to Lich of Miragul (spawns Miragul)") until that step is done, and
// its status reads that line when nothing else comes first; the spawn step carries `spawns` ("Spawns:
// Miragul") with the caution its own line carries after the act (`spawnsNote`, questStepRole.ts's split), unless
// the step's note already says it.
//
// THE PAGE'S CAUTIONS (owner 2026-12-04: "we should show information to the person so that they can make educated
// decisions about what they want to do"): the step's quiet note (`note`: despawn timers, "he attacks", "the one
// with charges", questStepRole.ts) and the faction losses on a faction a gate of the same graph needs
// (`factionCost`: Kill Inte Akera lowers Deepwater Knights -750 while The Fiery Avenger needs it Warmly). Each is
// secondary text under the status, never a step of its own.

import type { QuestGraphNode } from './questGraphTypes'
import { questEnoughFor, questHeldNeed, questNeedLeft, questRuns } from './questHeld'
import { questBringSplit, questYieldHave, type QuestBringRow } from './questGraphView'
import { questItemShownName } from './questItemCard'
import { itemStepSource } from './questItemFallback'
import { questStepPlace } from './questZone'
import { questZoneList, questZonesOf, questZonesShort, type QuestZoneNames } from './questZoneWords'
import { questNodeFinished } from './questLegend'
import { factionWords, gateNeedState, graphNeeds, needState, QUEST_NO_FACTION_NAMED, questNodeMarks } from './questMarks'
import { QUEST_FACTION_NOTE, questConLine, questConWord, questGateNpcs, questGateSure, questGateYou, questOldConLine, questPointsWords } from './questFactionCon'
import { standingFor } from './questPageView'
import { questKidLack, questSpawnFirstLine, questSpawnLacks } from './questReady'
import { questSpawnsLine } from './questSpawn'
import { questLineRole } from './questStepRole'
import { questNpcQualifier } from './questNpcQualifier'
import { questInHand, questInputDone, questStepGives } from './questTakes'
import { questAwayTag, questAwayWords, questFetchWords, type QuestAway } from './questAway'
import { shortTitle } from './questText'
import type { QuestDetailIndex, QuestItemIndex, QuestNpcIndex, QuestStepKind } from './types'

/** One thing a step takes (or the one target it acts on). */
export interface QuestFocusInput {
  /** what to show: the item, the coin, the NPC, the phrase, the zone, the standing */
  name: string
  /** set when `name` is an item (the item card, a click opens it) */
  item?: string
  /** how many the step takes, when more than one (`name` then ends " ×2") */
  count?: number
  /** "0 of 1", "done" (its step is done but no count shows it), "ticked" (a coin), "you: Kindly" (a standing) */
  tally?: string
  /** where an unmet input comes from: a sub-quest ("Zimel's Blades"), the step that makes it ("Give … to
   *  Rysva To`Biath"), the mob or vendor of a plain item ("Lord Nagafen") */
  from?: string
  done: boolean
  /** held, but not on you: where (questAway.ts; owner 2026-12-08, "It's not in my hand it's in my bank"), drawn in
   *  yellow with its place ("In bank") instead of the green tick */
  away?: QuestAway
}

/** `fetch`: every input is held, but one is not on you ("Get from bank first"), in yellow; ahead of blocked */
export type QuestFocusTone = 'done' | 'ready' | 'fetch' | 'blocked' | 'unknown'

export interface QuestFocusStatus {
  tone: QuestFocusTone
  /** "Ready", "Can't yet: needs Deepwater Knights Warmly (you: Kindly) · +2 more", "Done" */
  text: string
  /** every lack in words (the hover of the status line); [] when none */
  all: string[]
}

export interface QuestFocus {
  /** "Turn in", "Kill", "Loot", "Buy", "Get", "Say", "Talk to", "Go to", "Reach", "Bring", "Combine", "Do quest", "Do" */
  inVerb: string
  inputs: QuestFocusInput[]
  /** "1 of 3 in hand" on an open step taking two or more things; '' otherwise */
  inHand: string
  /** what follows the inputs on the same line: "from Lord Nagafen", "to Inte Akera", "in a Forge" */
  tail?: string
  /** "Reward", "Loot", "Makes"; '' when the step yields nothing to name */
  outVerb: string
  outputs: string[]
  /** each output's have / need ("1 of 1"), parallel to `outputs`, on an open step yielding several items
   *  (Kill Miragul: Loot Miragul's Robe 1 of 1 + Miragul's Head 0 of 1); absent otherwise */
  outTallies?: string[]
  /** where to go: "To: Inte Akera · The Plane of Sky" */
  to?: QuestZoneNames & { word: 'To' | 'At' | 'For'; who?: string; /** "mad Kaiaren": the page's word for which of two NPCs of one name (questNpcQualifier.ts) */ whoShown?: string }
  status: QuestFocusStatus
  /** "Spawn first: give … (spawns Miragul)" while a step spawning this step's NPC is open (questSpawn.ts) */
  spawnFirst?: string
  /** "Spawns: Miragul" on a step that spawns the NPC of another step of its quest */
  spawns?: string
  /** the spawn step's caution, the advice tail of its own line (questStepRole.ts: "Be quick, he will eventually despawn"),
   *  only when the step's `note` does not already say it */
  spawnsNote?: string
  /** the page's caution for the step (`QuestStep.note`, questStepRole.ts): secondary text, never a step */
  note?: string
  /** "Lowers Deepwater Knights (-750) (the mob's faction); Warmly with it is needed at another step": each faction
   *  the step lowers that a gate in the same graph needs, while the step is open */
  factionCost?: string[]
  /** an open step needing faction (or a gate): the plain note (QUEST_FACTION_NOTE, owner 2026-12-04) */
  factionNote?: string
  /** the player's newest /con of the gated NPC: "Your /con: Inte Akera regards you indifferently (Dec 3 22:22) · below Warmly: not ready" */
  cons?: string[]
  /** the factions a gate of this step still needs (not met): each gets a folded "How to raise" (questFactionRaise.ts) */
  raise?: string[]
}

export interface QuestFocusCtx {
  byKey: ReadonlyMap<string, QuestGraphNode>
  standings: Readonly<Record<string, string>>
  npcs?: QuestNpcIndex
  /** the quest data's details: a plain step's own kind (travel) */
  details?: QuestDetailIndex
  /** a quest page's name, when the catalog has it */
  questName?: (page: string) => string | undefined
  /** `graphNeeds` of the graph, when the caller has it (else it is read from `byKey`) */
  needed?: ReadonlyMap<string, string>
  /** the quest items: an item is named by its real name, our record's (questItemShownName; owner,
   *  2026-12-05: "I prefer the REAL item names, and not shortcuts"); absent: as the quest writes it */
  items?: QuestItemIndex
}

/** An item's words in the focus lines: its real name where the quest items know one. */
const shownItem = (items: QuestItemIndex | undefined, name: string): string => questItemShownName(name, items?.[name])

/** A quest's name as an input's source: the catalog's name, its trailing "(<item>)" dropped when it only
 *  repeats the item ("Zimel's Blades (SoulFire)" for SoulFire reads "Zimel's Blades"). */
export function questSourceName(page: string, item: string | undefined, name?: string): string {
  const full = name ?? page
  if (item === undefined) return full
  const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(full)
  return m !== null && m[2]?.trim().toLowerCase() === item.toLowerCase() && m[1] !== undefined ? m[1] : full
}

/** The step a made item comes from, shortly: "Give … to Rysva To`Biath" (a long hand-in), "Kill Lady Vox". */
export function questMakerWords(k: Pick<QuestGraphNode, 'kind' | 'npc' | 'verb' | 'container'>): string {
  if (k.kind === 'kill' && k.npc !== undefined) return 'Kill ' + k.npc
  if (k.kind === 'talk' && k.npc !== undefined) return 'Talk to ' + k.npc
  if (k.kind === 'combine') return 'Combine' + (k.container === undefined ? '' : ' in ' + k.container)
  if (k.kind === 'hand' && k.npc !== undefined && k.verb.length > 40) return 'Give … to ' + k.npc
  return shortTitle(k.verb, 48)
}

/** Kinds whose node is the step that makes its item (questTakes.ts's rule). */
const MAKERS = new Set(['hand', 'kill', 'combine', 'talk'])

/** Where an unmet input comes from; nothing once it is done. */
function sourceOf(k: QuestGraphNode, ctx: QuestFocusCtx): string | undefined {
  if (questNodeFinished(k.state)) return undefined
  if (k.kind === 'quest' && k.quest !== undefined) return questSourceName(k.quest, k.item, ctx.questName?.(k.quest))
  if (MAKERS.has(k.kind) && k.verb !== '') return questMakerWords(k)
  return k.from
}

/** "0 of 1" (the input's own have / need, summed over every step taking it; `item` one of several a step
 *  yields, with its own count); "done" when its step is done but no count shows it (a hand-in the log saw
 *  before an export). */
function tallyOf(k: QuestGraphNode, item: string | undefined = k.item): string {
  const have = questYieldHave(k, item)
  const need = item === k.item ? questHeldNeed(k) : questNeedLeft(k)
  return questNodeFinished(k.state) && have < need ? 'done' : `${String(Math.min(have, need))} of ${String(need)}`
}

/** "1 of 1" for a step with enough for itself of an item other steps want more of (never "1 of 8"). */
const enoughTally = (k: QuestGraphNode, item: string | undefined, asks: number): string | undefined =>
  !questInputDone(k, item) && questEnoughFor(k, asks) ? `${String(asks)} of ${String(asks)}` : undefined

const isDone = (k: QuestGraphNode, item: string | undefined, enough: string | undefined): boolean => enough !== undefined || questInputDone(k, item)

/** One input of a step: a coin (no count: the app cannot see coin), an item (have / need, from), else its
 *  line. `item` is the item the row stands for: one kill dropping Miragul's Robe and Head is two inputs. */
function inputOf([k, count, item]: QuestBringRow, ctx: QuestFocusCtx, asks: number): QuestFocusInput {
  const enough = enoughTally(k, item, asks)
  const done = isDone(k, item, enough)
  if (k.kind === 'coin') return { name: k.coin ?? k.lines[1], done, ...(done ? { tally: 'ticked' } : {}) }
  const from = done ? undefined : sourceOf(k, ctx)
  if (item === undefined) return { name: k.quest === undefined ? k.lines[1] : questSourceName(k.quest, undefined, ctx.questName?.(k.quest)), done, ...(from === undefined ? {} : { from }) }
  const name = shownItem(ctx.items, item) + (count > 1 ? ` ×${String(count)}` : '')
  return { name, item, ...(count > 1 ? { count } : {}), tally: enough ?? tallyOf(k, item), done, ...(from === undefined ? {} : { from }), ...awayOf(k, done, item) }
}

/** The input's place when it is held but not on you (questAway.ts); nothing otherwise. */
function awayOf(k: Pick<QuestGraphNode, 'away' | 'item'>, done: boolean, item: string | undefined = k.item): Pick<QuestFocusInput, 'away'> {
  return done && k.away !== undefined && item?.toLowerCase() === k.item?.toLowerCase() ? { away: k.away } : {}
}

/** Rows naming ONE item by two of the page's names (shown by the same real name: `A Froglok Head` and `Froglok
 *  Head`) as one input: "Froglok Head ×2", their have / need summed, each "from" said once (owner, 2026-12-05). */
function mergedInput(rows: readonly QuestBringRow[], ctx: QuestFocusCtx, runs: number): QuestFocusInput {
  const [, , item0] = rows[0]
  if (rows.length === 1 || item0 === undefined) return inputOf(rows[0], ctx, rows[0][1] * runs)
  const count = Math.max(1, rows.reduce((t, [, c]) => t + c, 0))
  // the steps a hand-in takes the SAME item from share one held count (`sameItemNeed`: the two Metal Pipes, "1 of 2")
  const shared = rows.every(([k, , item]) => k.sameItemNeed !== undefined && item?.toLowerCase() === k.item?.toLowerCase())
  const need = shared ? Math.max(...rows.map(([k]) => questHeldNeed(k))) : rows.reduce((t, [k]) => t + k.need, 0)
  const have = shared ? Math.min(need, Math.max(...rows.map(([k, , item]) => questYieldHave(k, item)))) : rows.reduce((t, [k, , item]) => t + Math.min(questYieldHave(k, item), k.need), 0)
  const covered = rows.reduce((t, [k, c, item]) => t + (questInputDone(k, item) ? Math.max(1, c) : 0), 0)
  const done = shared ? covered >= count : rows.every(([k, , item]) => questInputDone(k, item))
  const from = [...new Set(done ? [] : rows.flatMap(([k, , item]) => (questInputDone(k, item) ? [] : (sourceOf(k, ctx) ?? []))))].join('; ')
  const away = rows.find(([k, , item]) => awayOf(k, done, item).away !== undefined)
  return { name: shownItem(ctx.items, item0) + (count > 1 ? ` ×${String(count)}` : ''), item: item0, count, tally: `${String(have)} of ${String(need)}`, done, ...(from === '' ? {} : { from }), ...(away === undefined ? {} : awayOf(away[0], done, away[2])) }
}

/** What a step hands over (or a combine uses): its coin and `gives`; a combine with no `gives`, its item kids. */
function handInputs(n: QuestGraphNode, ctx: QuestFocusCtx): QuestFocusInput[] {
  const { bring, first } = questBringSplit(n, ctx.byKey)
  const used = bring.length === 0 && n.kind === 'combine' ? first.filter(([k]) => k.item !== undefined) : bring
  const groups = new Map<string, QuestBringRow[]>()
  used.forEach((row, i) => {
    const [k, , item] = row
    const key = item === undefined || k.kind === 'coin' ? `#${String(i)}` : shownItem(ctx.items, item).toLowerCase()
    groups.set(key, [...(groups.get(key) ?? []), row])
  })
  return [...groups.values()].map((rows) => mergedInput(rows, ctx, questRuns(n)))
}

/** Each output's "have of need" on an open step yielding several items (all of them its outputs). */
function yieldTallies(n: QuestGraphNode, outputs: readonly string[]): Pick<QuestFocus, 'outTallies'> {
  const ys = (n.yields ?? []).map((y) => y.toLowerCase())
  if (ys.length < 2 || questNodeFinished(n.state) || outputs.length < 2 || !outputs.every((o) => ys.includes(o.toLowerCase()))) return {}
  return { outTallies: outputs.map((o) => tallyOf(n, o)) }
}

/** The step's other kids, what comes first ("Before that"): never an input the focus block already lists. */
export function questFocusBefore(n: Pick<QuestGraphNode, 'kind' | 'kids' | 'kidCounts' | 'gives'>, byKey: ReadonlyMap<string, QuestGraphNode>): QuestBringRow[] {
  if (n.kind === 'quest') return []
  const { bring, first } = questBringSplit(n, byKey)
  return bring.length === 0 && n.kind === 'combine' ? first.filter(([k]) => k.item === undefined) : first
}

/**
 * A "Before that" row for a step with no item (an order: do it first), labelled with whose step it is (owner, 2026-12-08,
 * on the Ooglyn hand-in showing Bondl Felligan's follow-up as a bare "You can buy booze."): a talk reads as the talk
 * ("Talk to Bondl Felligan · North Freeport"), its say lines being its own step's; another step keeps its line, with its
 * NPC when the line does not name it.
 */
export function questBeforeStepWords(k: Pick<QuestGraphNode, 'kind' | 'lines' | 'npc' | 'zone' | 'zones' | 'zonesMore'>): string {
  const [head, line] = k.lines
  const zone = questZonesShort(k)
  if (k.kind === 'talk') return zone === '' ? head : `${head} · ${zone}`
  if (k.npc === undefined || line.toLowerCase().includes(k.npc.toLowerCase())) return line
  return `${line} (${k.npc})`
}

/** The step's zones, its NPC's home when it names none. */
const zoneOf = (n: QuestGraphNode, ctx: QuestFocusCtx): QuestZoneNames => questStepPlace(n, ctx.npcs ?? {})

function toOf(word: 'To' | 'At' | 'For', who: string | undefined, at: QuestZoneNames, qualifier?: string): Pick<QuestFocus, 'to'> {
  if (who === undefined && questZoneList(at).length === 0) return {}
  const shown = who === undefined || qualifier === undefined ? {} : { whoShown: `${qualifier} ${who}` }
  return { to: { word, ...(who === undefined ? {} : { who }), ...shown, ...questZonesOf(at) } }
}

/** The word the page puts before the step's NPC to tell it from another of that name ("mad", "sane"), if any. */
const qualifierOf = (n: QuestGraphNode, ctx: QuestFocusCtx): string | undefined => (n.step === undefined ? undefined : questNpcQualifier(ctx.details, n.step.page, n.step.id))

/** A plain step's own kind in the quest data (a travel line draws a plain `other` node). */
export function questNodeStepKind(n: Pick<QuestGraphNode, 'step'>, details: QuestDetailIndex | undefined): QuestStepKind | undefined {
  if (n.step === undefined || details === undefined) return undefined
  const id = n.step.id
  return details[n.step.page]?.steps?.find((s) => s.id === id)?.kind
}

type Shape = Omit<QuestFocus, 'status' | 'inHand'>

const self = (n: QuestGraphNode, name: string): QuestFocusInput => ({ name, done: questNodeFinished(n.state) })

function handShape(n: QuestGraphNode, ctx: QuestFocusCtx): Shape {
  const outputs = questStepGives(n)
  return { inVerb: 'Turn in', inputs: handInputs(n, ctx), outVerb: outputs.length > 0 ? 'Reward' : '', outputs, ...toOf('To', n.npc, zoneOf(n, ctx), qualifierOf(n, ctx)) }
}

function killShape(n: QuestGraphNode, ctx: QuestFocusCtx): Shape {
  const outputs = questStepGives(n)
  return { inVerb: 'Kill', inputs: [self(n, n.npc ?? shortTitle(n.text ?? 'the mob', 60))], outVerb: outputs.length > 0 ? 'Loot' : '', outputs, ...toOf('At', undefined, zoneOf(n, ctx)) }
}

function itemShape(n: QuestGraphNode, ctx: QuestFocusCtx): Shape {
  const verb = n.how ?? 'Get'
  const name = n.item === undefined ? shortTitle(n.text ?? '', 60) : shownItem(ctx.items, n.item)
  const done = questNodeFinished(n.state)
  const input: QuestFocusInput = { name, done, ...(n.item === undefined ? {} : { item: n.item, tally: tallyOf(n) }), ...awayOf(n, done) }
  // the card's "At:" names the step's own source, else the item data's first of the step's kind, and the zone
  // (owner, 2026-12-06, on "BUY / Keg of Vox Tail Ale": "why do we not list anywhere to get it, not even one place?")
  const at = ctx.items === undefined ? { ...(n.from === undefined ? {} : { who: n.from }), ...questZonesOf(n) } : itemStepSource(n, ctx.items, ctx.npcs ?? {})
  return { inVerb: verb, inputs: [input], ...(n.from === undefined ? {} : { tail: 'from ' + n.from }), outVerb: '', outputs: [], ...toOf('At', at.who, at) }
}

function talkShape(n: QuestGraphNode, ctx: QuestFocusCtx): Shape {
  const outputs = questStepGives(n)
  const out = { outVerb: outputs.length > 0 ? 'Reward' : '', outputs, ...toOf('To', n.npc, zoneOf(n, ctx), qualifierOf(n, ctx)) }
  if (n.say !== undefined) return { inVerb: 'Say', inputs: [self(n, `'${n.say}'`)], ...(n.npc === undefined ? {} : { tail: 'to ' + n.npc }), ...out }
  return { inVerb: 'Talk to', inputs: [self(n, n.npc ?? shortTitle(n.text ?? 'the NPC', 60))], ...out }
}

function gateShape(n: QuestGraphNode, ctx: QuestFocusCtx): Shape {
  const mine = standingFor(ctx.standings, n.faction)
  const name = `${n.faction ?? 'the faction'} ${n.standing ?? ''}`.trim()
  return { inVerb: 'Reach', inputs: [{ name, tally: questGateYou(n.evidence, mine), done: questNodeFinished(n.state) }], outVerb: '', outputs: [] }
}

function coinShape(n: QuestGraphNode, ctx: QuestFocusCtx): Shape {
  const parent = n.parents.map((k) => ctx.byKey.get(k)).find((p) => p?.npc !== undefined)
  return { inVerb: 'Bring', inputs: [self(n, n.coin ?? n.lines[1])], outVerb: '', outputs: [], ...toOf('For', parent?.npc, parent === undefined ? {} : zoneOf(parent, ctx)) }
}

function combineShape(n: QuestGraphNode, ctx: QuestFocusCtx): Shape {
  return { inVerb: 'Combine', inputs: handInputs(n, ctx), ...(n.container === undefined ? {} : { tail: 'in ' + n.container }), outVerb: n.item === undefined ? '' : 'Makes', outputs: n.item === undefined ? [] : [n.item], ...toOf('At', undefined, n) }
}

function questShape(n: QuestGraphNode, ctx: QuestFocusCtx): Shape {
  const page = n.quest ?? ''
  return { inVerb: 'Do quest', inputs: [self(n, questSourceName(page, n.item, ctx.questName?.(page)))], outVerb: n.item === undefined ? '' : 'Reward', outputs: n.item === undefined ? [] : [n.item] }
}

function otherShape(n: QuestGraphNode, ctx: QuestFocusCtx): Shape {
  if (questNodeStepKind(n, ctx.details) === 'travel') return { inVerb: 'Go to', inputs: [self(n, n.zone ?? shortTitle(n.text ?? '', 90))], outVerb: '', outputs: [] }
  return { inVerb: 'Do', inputs: [self(n, shortTitle(n.text ?? '', 90))], outVerb: '', outputs: [], ...toOf('At', undefined, n) }
}

const SHAPES: Record<QuestGraphNode['kind'], (n: QuestGraphNode, ctx: QuestFocusCtx) => Shape> = {
  hand: handShape,
  kill: killShape,
  item: itemShape,
  talk: talkShape,
  gate: gateShape,
  coin: coinShape,
  combine: combineShape,
  quest: questShape,
  other: otherShape
}

/** One lack in words: "needs Deepwater Knights Warmly (you: Kindly)", "needs Book of Scale from: Give … to
 *  Rysva To`Biath", "needs Torn, burnt book (0 of 1)", "do first: Give 500 platinum to Dason Goldblade". */
function lackWords(kid: QuestGraphNode, ctx: QuestFocusCtx, label: string): string {
  if (kid.kind === 'gate') return 'needs ' + label
  if (kid.kind === 'coin') return 'bring ' + (kid.coin ?? label)
  const from = sourceOf(kid, ctx)
  if (kid.item !== undefined) return `needs ${shownItem(ctx.items, kid.item)}` + (from !== undefined && kid.kind !== 'item' ? ` from: ${from}` : ` (${tallyOf(kid)})`)
  return 'do first: ' + (kid.kind === 'quest' ? 'quest ' + (from ?? label) : shortTitle(kid.verb || label, 60))
}

/** What the app cannot see, as a condition: "you bring 1000 platinum", "you have Deepwater Knights Warmly
 *  (no faction export to check)". */
function unknownWords(kid: QuestGraphNode, label: string, ctx: QuestFocusCtx): string {
  if (kid.kind === 'coin') return `you bring ${kid.coin ?? label}`
  if (questGateSure(kid) === 'likely') return `your /con${conWho(kid, ctx)} shows ${kid.standing ?? 'the standing'} or better (${kid.faction ?? 'faction'}: ${questPointsWords(kid.evidence?.points, standingFor(ctx.standings, kid.faction))})`
  return `you have ${kid.faction ?? 'the faction'} ${kid.standing ?? ''} (${unknownWhy(kid, ctx)})`
}

/** Why a gate's standing cannot be read (owner 2026-12-07: "no faction dump" read wrong with an export
 *  loaded): the page names no faction, the export lacks it, or no export is loaded. */
function unknownWhy(kid: Pick<QuestGraphNode, 'faction'>, ctx: Pick<QuestFocusCtx, 'standings'>): string {
  if (kid.faction === undefined) return QUEST_NO_FACTION_NAMED
  return Object.keys(ctx.standings).length > 0 ? 'your faction export has no row for it' : 'no faction export to check'
}

/** A gate's own "Can't check" reason: the page names no faction, the export lacks it, or none is loaded. */
function cantCheckWhy(n: Pick<QuestGraphNode, 'faction'>, ctx: Pick<QuestFocusCtx, 'standings'>): string {
  if (n.faction === undefined) return `${QUEST_NO_FACTION_NAMED}: tick it when you have it`
  return Object.keys(ctx.standings).length > 0 ? 'your faction export has no row for it (/outputfile faction)' : 'load a faction dump (/outputfile faction)'
}

const DONE_WORDS: Partial<Record<QuestGraphNode['state'], string>> = { done: 'Done', held: 'In hand', met: 'Met' }

/** " of Inte Akera": the NPC a gate's step is for, when the graph names one. */
function conWho(kid: QuestGraphNode, ctx: QuestFocusCtx): string {
  const npc = questGateNpcs(kid, kid.parents.flatMap((k) => ctx.byKey.get(k) ?? []))[0]
  return npc === undefined ? ' of the NPC' : ` of ${npc}`
}

/** A gate's own status: met (by a /con, or likely by points), short of it, or no dump to tell. */
function gateStatus(n: QuestGraphNode, ctx: QuestFocusCtx): QuestFocusStatus {
  const mine = standingFor(ctx.standings, n.faction)
  const sure = questGateSure(n)
  if (sure === 'confirmed') return { tone: 'done', text: 'Met (your /con)', all: [] }
  if (sure === 'likely') {
    const text = `Likely met: ${questPointsWords(n.evidence?.points, mine)}; /con${conWho(n, ctx).replace(/^ of /, ' ')} to confirm`
    return { tone: 'unknown', text, all: [text] }
  }
  if (n.evidence?.con !== undefined) {
    const text = `Can't yet: your /con is ${questConWord(n.evidence.con)}, it needs ${n.standing ?? ''}`
    return { tone: 'blocked', text, all: [text] }
  }
  const st = needState(n.standing ?? '', mine, n.faction !== undefined)
  if (st === 'met') return { tone: 'done', text: 'Met', all: [] }
  if (st === 'unknown') {
    return { tone: 'unknown', text: `Can't check: ${cantCheckWhy(n, ctx)}`, all: [] }
  }
  const text = `Can't yet: you are ${mine ?? '?'}, it needs ${n.standing ?? ''}`
  return { tone: 'blocked', text, all: [text] }
}

/** A gate's status (a met one says how sure), or a finished step's word; undefined for an open step. */
function ownStatus(n: QuestGraphNode, ctx: QuestFocusCtx): QuestFocusStatus | undefined {
  if (n.kind === 'gate' && n.state === 'met') return gateStatus(n, ctx)
  // held, but not on you: its place in yellow, never "In hand" (owner 2026-12-08)
  if (n.state === 'held' && n.away !== undefined) {
    const text = `${questAwayTag(n.away)}: ${questAwayWords(n.away).replace(/^[^:]*: /, '')}`
    return { tone: 'fetch', text, all: [text] }
  }
  const finished = DONE_WORDS[n.state]
  if (finished !== undefined) return { tone: 'done', text: finished, all: [] }
  return n.kind === 'gate' ? gateStatus(n, ctx) : undefined
}

/** The one status line under the focus block. */
export function questFocusStatus(n: QuestGraphNode, ctx: QuestFocusCtx): QuestFocusStatus {
  const own = ownStatus(n, ctx)
  if (own !== undefined) return own
  const known: string[] = []
  const unknown: string[] = []
  const spawners = new Set(n.spawnedBy ?? [])
  for (const key of n.kids) {
    const kid = ctx.byKey.get(key)
    // a spawn step among the kids is said once, as "Spawn first" (below)
    const lack = kid === undefined || spawners.has(key) ? null : questKidLack(kid, ctx.standings)
    if (kid === undefined || lack === null) continue
    // a standing first: it is the one thing no amount of farming today fixes
    const words = lack.unknown === true ? unknownWords(kid, lack.label, ctx) : lackWords(kid, ctx, lack.label)
    if (lack.unknown === true) unknown.push(words)
    else if (lack.kind === 'standing') known.unshift(words)
    else known.push(words)
  }
  return fetchStatus(n, ctx) ?? statusOf(known, unknown, questSpawnLacks(n, ctx.byKey).map((l) => questSpawnFirstLine(l.label)))
}

/** A ready step one of whose inputs is held but not on you: "Get from bank first: Block of Permafrost" (owner
 *  2026-12-08: "It's not in my hand it's in my bank"). Only for a ready step: anything missing still says so. */
function fetchStatus(n: QuestGraphNode, ctx: QuestFocusCtx): QuestFocusStatus | undefined {
  if (n.state !== 'ready' || n.fetch === undefined) return undefined
  const stored = n.kids.flatMap((k) => ctx.byKey.get(k) ?? []).filter((k) => k.away !== undefined && k.item !== undefined)
  const all = stored.flatMap((k) => (k.away === undefined ? [] : [`${shownItem(ctx.items, k.item ?? '')}: ${questAwayWords(k.away)}`]))
  const names = [...new Set(stored.filter((k) => k.away?.place === n.fetch).map((k) => shownItem(ctx.items, k.item ?? '')))]
  return { tone: 'fetch', text: `${questFetchWords(n.fetch)}${names.length === 0 ? '' : ': ' + names.join(', ')}`, all }
}

/** The status from the lacks in words: the first known one (a spawn says "Spawn first: …" on its own), else
 *  the unknowns as a condition, else Ready. */
function statusOf(known: readonly string[], unknown: readonly string[], spawnLines: readonly string[]): QuestFocusStatus {
  const all = [...known, ...spawnLines]
  const [first] = all
  const more = all.length > 1 ? ` · +${String(all.length - 1)} more` : ''
  if (first !== undefined) return { tone: 'blocked', text: (known.length === 0 ? first : `Can't yet: ${first}`) + more, all: [...all, ...unknown] }
  if (unknown.length > 0) return { tone: 'unknown', text: `Ready if: ${unknown.join('; ')}`, all: [...unknown] }
  return { tone: 'ready', text: 'Ready', all: [] }
}

/** The focus block of one step: what it takes, what it gives, where, and whether it can be done now. */
export function questFocus(n: QuestGraphNode, ctx: QuestFocusCtx): QuestFocus {
  const shape = SHAPES[n.kind](n, ctx)
  return { ...shape, ...yieldTallies(n, shape.outputs), inHand: questInHand(n), status: questFocusStatus(n, ctx), ...spawnOf(n, ctx), ...factionOf(n, ctx), ...cautionOf(n, ctx) }
}

/** The page's note for the step, and the losses on a faction the graph needs (only while the step is open). */
function cautionOf(n: QuestGraphNode, ctx: QuestFocusCtx): Pick<QuestFocus, 'note' | 'factionCost'> {
  const note = n.note !== undefined && n.note !== '' ? { note: n.note } : {}
  if (questNodeFinished(n.state) || (n.factions ?? []).every((f) => f.up)) return note
  const needed = ctx.needed ?? graphNeeds({ nodes: [...ctx.byKey.values()] })
  const cost = questNodeMarks(n, ctx, ctx.standings, { needed }).hurts.filter((h) => h.neededAt !== undefined)
  return cost.length === 0 ? note : { ...note, factionCost: cost.map((h) => factionWords(h, false)) }
}

/** The faction note and the /con lines of an open step that needs faction, or of a gate (owner, 2026-12-04). */
function factionOf(n: QuestGraphNode, ctx: QuestFocusCtx): Pick<QuestFocus, 'factionNote' | 'cons' | 'raise'> {
  const gates = n.kind === 'gate' ? [n] : n.kids.flatMap((k) => ctx.byKey.get(k) ?? []).filter((k) => k.kind === 'gate')
  if (gates.length === 0 || (n.kind !== 'gate' && questNodeFinished(n.state))) return {}
  // the /con that read each gate; a /con set aside because the faction moved since, said as such (questFactionCon.ts)
  const conOf = (g: QuestGraphNode): string[] => (g.evidence?.con !== undefined ? [questConLine(g.evidence.con, g.standing)] : g.evidence?.oldCon !== undefined ? [questOldConLine(g.evidence.oldCon, g.faction)] : [])
  const cons = [...new Set(gates.flatMap(conOf))]
  const raise = [...new Set(gates.flatMap((g) => (g.faction !== undefined && gateNeedState(g, standingFor(ctx.standings, g.faction)) !== 'met' ? [g.faction] : [])))]
  return { factionNote: QUEST_FACTION_NOTE, ...(cons.length === 0 ? {} : { cons }), ...(raise.length === 0 ? {} : { raise }) }
}

/** The spawn lines of a step: what spawns its NPC (while open), and whom it spawns. */
function spawnOf(n: QuestGraphNode, ctx: QuestFocusCtx): Pick<QuestFocus, 'spawnFirst' | 'spawns' | 'spawnsNote'> {
  const first = questNodeFinished(n.state) ? [] : questSpawnLacks(n, ctx.byKey).map((l) => questSpawnFirstLine(l.label))
  const spawns = questSpawnsLine(n)
  // the caution on the spawn step's OWN line ("- be quick, he will eventually despawn"), never a neighbour's tip;
  // said once: not here when the step's note (questStepRole.ts) already carries it
  const own = n.text === undefined ? undefined : questLineRole(n.text).advice
  const note = own !== undefined && n.note?.includes(own) === true ? undefined : own
  return {
    ...(first.length === 0 ? {} : { spawnFirst: first.join(' · ') }),
    ...(spawns === '' ? {} : { spawns }),
    ...(spawns === '' || note === undefined ? {} : { spawnsNote: shortTitle(note, 120) })
  }
}

/** The outputs in words: "Miragul's Robe (1 of 1) + Miragul's Head (0 of 1)" when each has its own count. */
export function questFocusOutWords(f: Pick<QuestFocus, 'outputs' | 'outTallies'>, items?: QuestItemIndex): string[] {
  return f.outputs.map((o, i) => (f.outTallies?.[i] === undefined ? shownItem(items, o) : `${shownItem(items, o)} (${f.outTallies[i]})`))
}

/** "SoulFire (0 of 1; from: Zimel's Blades)", "1000 platinum (ticked)", "Deepwater Knights Warmly (you: Kindly)". */
export function questFocusInputWords(i: QuestFocusInput): string {
  const bits = [...(i.tally === undefined ? [] : [i.tally]), ...(i.away === undefined ? [] : [questAwayWords(i.away)]), ...(i.from === undefined ? [] : [`from: ${i.from}`])]
  return bits.length === 0 ? i.name : `${i.name} (${bits.join('; ')})`
}

/** The inputs side in words: "Turn in: SoulFire (0 of 1; from: Zimel's Blades)", "Loot: Ghoulbane (0 of 1)
 *  from The froglok shin lord"; several inputs are ticked ("○ 1000 platinum, ✓ Torn, burnt book (1 of 1)")
 *  under "Turn in, 1 of 3 in hand:". */
export function questFocusInWords(f: Pick<QuestFocus, 'inVerb' | 'inputs' | 'inHand' | 'tail'>): string {
  const several = f.inputs.length > 1
  const list = f.inputs.map((i) => (several ? `${!i.done ? '○' : i.away === undefined ? '✓' : '▲'} ` : '') + questFocusInputWords(i)).join(', ')
  const head = f.inHand === '' ? f.inVerb : `${f.inVerb}, ${f.inHand}`
  return `${head}: ${list === '' ? 'nothing named' : list}` + (f.tail === undefined ? '' : ` ${f.tail}`)
}

/** The whole focus in one line: "Turn in: SoulFire (0 of 1; from: Zimel's Blades) → Reward: Blessing of Nobility". */
export function questFocusLine(f: Pick<QuestFocus, 'inVerb' | 'inputs' | 'inHand' | 'tail' | 'outVerb' | 'outputs' | 'outTallies'>): string {
  const out = f.outVerb === '' || f.outputs.length === 0 ? '' : ` → ${f.outVerb}: ${questFocusOutWords(f).join(' + ')}`
  return questFocusInWords(f) + out
}

/** "To: Inte Akera · The Plane of Sky", or '' when the step names neither. */
export function questFocusToWords(f: Pick<QuestFocus, 'to'>): string {
  if (f.to === undefined) return ''
  return `${f.to.word}: ` + [f.to.whoShown ?? f.to.who, questZonesShort(f.to)].filter((x) => x !== undefined && x !== '').join(' · ')
}
