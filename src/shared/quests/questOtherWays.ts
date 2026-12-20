// shared/quests/questOtherWays.ts - where a quest page offers two ways to the same item, ONE is drawn and the other is
// offered on its box (owner 2026-12-16, the Monk Epic Quest: "we need to have optional questlines to get an item be not
// shown unless someone wants to do optional questlines"; "we just wasted time questing for the robe of the lost circle,
// only to find out, it's optional and we could have just killed some dude for it"). Pure; questGraphTrim.ts cuts.
//
// WHAT IS A CHOICE. A step takes an item that two or more steps under it give, one of them counted (the copy it asks for)
// and the rest only another way to that copy (questSameItem.ts): worded so by the page ("Or kill ...", "Alternate: ...",
// "Easy way", "instead of"), the quicker way of a heading (questShortcut.ts), or marked optional and from a named NPC. Two
// steps the page does not word as ways stay side by side, and so does a reminder ("If not done already, buy the Pick").
//
// WHICH ONE SHOWS, in this order:
//   1. the one the player picked (`PICK`, a tick of its own, so it is kept per character and quest);
//   2. one already done: its item was had;
//   3. one without a huge faction loss ("unless it has a huge faction hit"): `QUEST_HUGE_LOSS`, or any loss with a faction
//      the quest or the plan needs a standing with; a faction the player marked don't care does not count;
//   4. a kill or a loot before a run of steps; 5. the fewest steps still to do; 6. the one the page writes out.
// Progress on a way not shown never switches to it: its control's hover says how far it is.

import { factionSquash, graphNeeds, isIgnored, NO_IGNORED } from './questMarks'
import type { QuestLinks } from './questGraphTrim'
import type { QuestGraph, QuestGraphNode, QuestNodeFaction, QuestNodeWays, QuestOtherWay } from './questGraphTypes'
import { questNodeYields } from './questGraphView'
import { questKillWhom } from './questKillSources'
import { questNodeFinished } from './questLegend'
import { nodeTickKeys, questTickKey, splitTickKey } from './questProgressStore'
import { givenLabel } from './questText'
import { questSecondReminder, questWordedOtherWay } from './questSameItem'
import type { QuestDetailIndex, QuestNpcIndex, QuestProgressState } from './types'

/** A loss this big is huge. Of the 703 losses with a figure on the quests' kill steps 64% are exactly 30 and 84% at most
 *  30; from 100 up are 6%, with next to nothing between 60 and 100 (measured 2026-12-16). */
export const QUEST_HUGE_LOSS = 100

/** What a pick is stored as: the tick key of the way's own step, marked. */
const PICK = 'w:'
export const isQuestPick = (nodeKey: string): boolean => nodeKey.startsWith(PICK)

const pickKeys = (n: QuestGraphNode): string[] =>
  nodeTickKeys(n).map((k) => {
    const { page, key } = splitTickKey(k)
    return page === undefined ? PICK + key : questTickKey(page, PICK + key)
  })

/** Takes one way: its pick set, the others' taken back. */
export function questTakeWay(w: Pick<QuestOtherWay, 'pick'>, setTick: (keys: readonly string[], value: boolean | null) => void): void {
  if (w.pick.clear.length > 0) setTick(w.pick.clear, null)
  setTick(w.pick.set, true)
}

export interface QuestWaysInput {
  npcs: QuestNpcIndex
  details: QuestDetailIndex
  progress: QuestProgressState
  ignored?: ReadonlySet<string>
}

/** What was picked: the words for the box each way shown stands on, and every way taken off. */
export interface QuestWaysPicked {
  ways: Map<string, QuestNodeWays>
  /** each way not shown: the steps under it (the quests among them are optional now), its own steps (those only it
   *  needs: what "Optional steps" brings back), and the way shown, in words */
  hidden: { under: ReadonlySet<string>; own: readonly string[]; instead: string }[]
}

interface Way {
  n: QuestGraphNode
  /** the page's own count on it: the copy the step asks for */
  main: boolean
  /** its steps: those under it that nothing else needs */
  own: QuestGraphNode[]
  /** it stays whatever is picked: the step takes another item from it too */
  stays: boolean
  /** the item, as the page spells it */
  item: string
  /** the steps beside it that only serve it */
  help: string[]
  /** one of the ways gives more than the item: the words name which */
  more: boolean
  loss: Loss | undefined
}

interface Loss {
  words: string
  huge: boolean
}

const lower = (s: string): string => s.toLowerCase()
const finished = (n: Pick<QuestGraphNode, 'state'>): boolean => questNodeFinished(n.state)

/** Another way by the page's words, its heading, or the pack's optional mark on a step with its own NPC. */
const wordedWay = (n: QuestGraphNode): boolean => n.text !== undefined && questWordedOtherWay(n.text) && !questSecondReminder(n.text)
const otherWay = (n: QuestGraphNode): boolean => n.shortcut === true || wordedWay(n) || (n.optional === true && n.npc !== undefined && n.step !== undefined)

/** The ways under `p`: to one copy of an item, or one of a run of kills (questOneOf.ts). */
const waysTo = (p: QuestGraphNode, links: QuestLinks): { item: string; nodes: QuestGraphNode[] }[] => [...waysToItems(p, links), ...waysOfOne(p, links)]

function waysOfOne(p: QuestGraphNode, links: QuestLinks): { item: string; nodes: QuestGraphNode[] }[] {
  const nodes = links.kids(p.key).flatMap(([k]) => links.node(k) ?? []).filter((n) => n.oneOf !== undefined)
  return nodes.length < 2 ? [] : [{ item: '', nodes }]
}

/** The steps giving one item `p` takes, when they are ways to one copy: the page's own first. */
function waysToItems(p: QuestGraphNode, links: QuestLinks): { item: string; nodes: QuestGraphNode[] }[] {
  const by = new Map<string, QuestGraphNode[]>()
  for (const [key] of links.kids(p.key)) {
    const k = links.node(key)
    if (k === undefined || k.kind === 'gate' || k.kind === 'coin') continue
    for (const item of new Set(questNodeYields(k).map(lower))) by.set(item, [...(by.get(item) ?? []), k])
  }
  // the step's own item given by a step under it is no choice of that step's (Geozite Tool Quest: three warlords in one line)
  const taken = new Set((p.gives ?? []).map((g) => lower(g.item)))
  const own = new Set(questNodeYields(p).map(lower).filter((y) => !taken.has(y)))
  return [...by].flatMap(([item, list]) => {
    if (own.has(item)) return []
    const counted = list.filter((n) => links.count(p.key, n.key) > 0)
    const mains = counted.length === 1 ? counted : counted.filter((n) => !otherWay(n))
    if (mains.length !== 1) return []
    const [main] = mains
    // a list where the page marks every one optional is a list of ways ("Get Koalindl Fish": three)
    const anyOf = list.every((n) => n.optional === true)
    const others = list.filter((n) => n !== main && (anyOf || otherWay(n) || wordedWay(main)))
    return others.length === 0 ? [] : [{ item, nodes: [main, ...others] }]
  })
}

/** Takes another of the node's items too: a kill dropping the pouch AND the quill stays, whatever gives the quill. */
const takesMore = (p: QuestGraphNode, n: QuestGraphNode, item: string): boolean => {
  const more = questNodeYields(n).map(lower).filter((y) => y !== item)
  return more.length > 0 && (p.gives === undefined || p.gives.some((g) => more.includes(lower(g.item))))
}

/** Steps beside a way that only serve it: "Or bake a Rat Ear Pie", where one of the ways takes the pie. */
function helpers(p: QuestGraphNode, n: QuestGraphNode, links: QuestLinks): string[] {
  const under = links.under([n.key])
  return links.kids(p.key).flatMap(([k]) => {
    const s = links.node(k)
    const kids = links.kids(k)
    return s !== undefined && s.item === undefined && wordedWay(s) && kids.length > 0 && kids.every(([x]) => under.has(x)) ? [k] : []
  })
}

/** A step the page order alone put under a way, with another NPC and nothing the way takes, is no part of it ("Agree to
 *  help gather the components", under the Dread Diamond): it hangs on `p`, so no way takes it along. */
function looseOut(p: QuestGraphNode, n: QuestGraphNode, links: QuestLinks): void {
  for (const key of links.under([n.key])) {
    const at = links.node(key)
    for (const [k] of links.kids(key)) {
      const kid = links.node(k)
      if (at === undefined || kid?.step === undefined || kid.item !== undefined || kid.npc === undefined || kid.npc === at.npc || at.spawnedBy?.includes(k) === true) continue
      links.cut(key, k)
      links.link(p.key, k, 1)
    }
  }
}

// ---- what a way costs in faction ---------------------------------------------------------------

/** Every faction a standing is needed with: the quests in view, and the rest of the player's plan. */
function neededFactions(full: QuestGraph, x: QuestWaysInput): Set<string> {
  const out = new Set([...graphNeeds(full).keys()].map(factionSquash))
  for (const page of x.progress.plan) {
    const d = x.details[page]
    for (const g of [...(d?.factionGates ?? []), ...(d?.steps ?? []).flatMap((s) => s.gate ?? [])]) if (g.faction !== undefined) out.add(factionSquash(g.faction))
  }
  return out
}

/** A lone kill's losses the wiki does not state (Brother Zephyl, Brother Qwinn): said, never taken for none. */
export const QUEST_LOSS_UNKNOWN = 'faction hit unknown, /con first'

/** The page's own warning on the step, where the wiki's mob page has no figure: "taking the severe faction hit" (Frostbite's
 *  Fish: the Koalindl fish is no mob page at all). */
const SEVERE = /\b(?:severe|brutal|huge|massive|large|big|heavy)\b[^.]{0,30}\bfaction\b/i
const NOT_SEVERE = /\b(?:no|without|avoid\w*)\b[^.]{0,30}\bfaction\b/i
export const QUEST_LOSS_SEVERE = 'severe faction hit, the page says'
const saysSevere = (n: QuestGraphNode): boolean => [n.text, n.note, n.warn].some((t) => t !== undefined && SEVERE.test(t) && !NOT_SEVERE.test(t))

const size = (f: QuestNodeFaction): number => Math.abs(f.amount ?? 0)

/** A way's worst loss in words, a needed faction before a bigger one; a lone kill whose losses the wiki does not state (no
 *  faction list, or one without a figure or a way) says so, never that there is none. */
function lossOf(own: readonly QuestGraphNode[], n: QuestGraphNode, x: { in: QuestWaysInput; needed: ReadonlySet<string> }): Loss | undefined {
  const needs = (f: QuestNodeFaction): boolean => x.needed.has(factionSquash(f.faction))
  const lost = [...new Set([n, ...own])].flatMap((s) => (s.factions ?? []).filter((f) => !f.up && !isIgnored(x.in.ignored ?? NO_IGNORED, f.faction)))
  const [worst] = [...lost].sort((a, b) => Number(needs(b)) - Number(needs(a)) || size(b) - size(a))
  if (worst !== undefined) {
    const by = worst.amount === undefined ? '' : ` by ${String(size(worst))}`
    return { words: `lowers ${worst.faction}${by}${needs(worst) ? ', a faction you need' : ''}`, huge: needs(worst) || size(worst) >= QUEST_HUGE_LOSS }
  }
  if (n.kind === 'kill' && saysSevere(n)) return { words: QUEST_LOSS_SEVERE, huge: true }
  if (n.kind !== 'kill' || (n.factions ?? []).some((f) => f.amount !== undefined || !f.up)) return undefined
  return { words: QUEST_LOSS_UNKNOWN, huge: false }
}

// ---- the words ----------------------------------------------------------------------------------

/** The quest a step's line sends the player to do ("Or complete The Clothspinner Sisters (good) quest to ..."). */
const asksQuest = (n: QuestGraphNode): string | undefined => (n.kind === 'quest' ? n.quest : /\bcomplete (.+?) quest\b/i.exec(n.text ?? '')?.[1])

/** A way in a few words: "kill Brother Zephyl or Brother Qwinn", "do The Regurgitonic quest", "hand in to Jyle Windshot".
 *  `named`: the item said in place of "it" ("make Robe of the Lost Circle"), for a step named apart from its box. */
function shortWords(n: QuestGraphNode, named = false): string {
  const quest = asksQuest(n)
  if (quest !== undefined) return `do ${quest}${/quests?\b/i.test(quest) ? '' : ' quest'}`
  const it = itWords(n, named)
  if (n.kind === 'combine') return `make ${it}`
  const who = n.npc ?? n.from
  if (n.kind === 'kill') return killWords(n, who ?? 'for it')
  const to = who ?? 'the NPC'
  if (n.kind === 'talk') return `talk to ${to}`
  if (n.kind === 'hand') return `give ${givenWords(n)} to ${to}`
  return `${lower(n.how ?? 'get')} ${it}${who === undefined ? '' : ` from ${who}`}`
}

/** "it", or named apart from its box, the step's item. */
const itWords = (n: QuestGraphNode, named: boolean): string => (named ? (n.item ?? 'it') : 'it')

/** The mobs the page's heading names, else the step's own and its zone; its other droppers are in the panel. */
const killWords = (n: QuestGraphNode, who: string): string =>
  n.shortcut === true ? `kill ${questKillWhom(n).join(' or ')}` : `kill ${who}${n.zone === undefined ? '' : ` in ${n.zone}`}`

/** What a hand-in takes, when it is short enough for a line. */
function givenWords(n: QuestGraphNode): string {
  const many = n.gives?.length ?? 0
  return many > 0 && many < 3 ? givenLabel(n, false) : 'items'
}

/** A way's first step: the one deepest under it, the first met of those. */
function firstStep(w: Way): QuestGraphNode | undefined {
  const before = w.own.filter((n) => n !== w.n)
  return before.reduce<QuestGraphNode | undefined>((a, n) => (a === undefined || n.depth > a.depth ? n : a), undefined)
}

/** What a hand-in takes, every item with its count ("Keg of Vox Tail Ale + Rebreather ×2"). */
const handItems = (n: QuestGraphNode): string => ((n.gives?.length ?? 0) === 0 ? 'items' : givenLabel(n, true))

/** The route a way takes, by name (owner 2026-12-18: the rebreather way was only "do the quest"): the hand-in it ends in
 *  with its items, else its first and last step. */
function routeWords(w: Way): string {
  const n = w.n
  if (n.kind === 'hand' && asksQuest(n) === undefined) return `give ${handItems(n)} to ${n.npc ?? n.from ?? 'the NPC'}`
  const first = firstStep(w)
  const [from, to] = [first === undefined ? '' : shortWords(first, true), shortWords(n, true)]
  // two talks to one NPC are one in a few words (Lion Meat Shipment Quest)
  if (from === '' || from === to) return to
  return `${from}${w.own.length > 2 ? ' … ' : ', then '}${to}`
}

/** How an other way's words start, in the control's hover (owner 2026-12-18: "i should have a blue option below it,
 *  saying alternative or something"). */
export const QUEST_ALTERNATIVE = 'Alternative: '

/** "Alternative: kill Mammoth in Surefall Glade"; a way of steps: its route and how far it is, "Alternative: give Keg of
 *  Vox Tail Ale + Rebreather ×2 + Block of Permafrost to Denken Strongpick (4 steps)", "(1 of 4 steps done)". Said in the
 *  hover of the control that takes it. */
function optionWords(w: Way): string {
  const total = w.own.length
  if (total < 2) return QUEST_ALTERNATIVE + shortWords(w.n)
  const done = w.own.filter(finished).length
  const count = done === 0 ? `${String(total)} steps` : `${String(done)} of ${String(total)} steps done`
  return `${QUEST_ALTERNATIVE}${routeWords(w)}${w.more ? ` for ${w.item}` : ''} (${count})`
}

// ---- the choice ---------------------------------------------------------------------------------

/** A kill or a loot and nothing before it. */
const plain = (w: Way): boolean => w.own.length <= 1 && (w.n.kind === 'kill' || w.n.kind === 'item') && asksQuest(w.n) === undefined

/** The order the ways are tried in (the header). */
function firstOf(ways: readonly Way[], ticks: Readonly<Partial<Record<string, boolean>>>): Way {
  const rank = (w: Way): number[] => [
    pickKeys(w.n).some((k) => ticks[k] === true) ? 0 : 1,
    finished(w.n) ? 0 : 1,
    w.loss?.huge === true ? 1 : 0,
    plain(w) ? 0 : 1,
    w.own.filter((n) => !finished(n)).length,
    w.main ? 0 : 1
  ]
  const before = (a: number[], b: number[]): number => a.reduce((r, v, i) => (r === 0 ? v - b[i] : r), 0)
  return [...ways].sort((a, b) => before(rank(a), rank(b)))[0]
}

/** What the box of the way shown says, and each other way with the pick that takes it. The others start after the way
 *  shown, in the page's order, so taking the first of them each time goes round every way and back (several ways: one
 *  control, each press the next). */
function wordsOf(shown: Way, ways: readonly Way[], ticks: Readonly<Partial<Record<string, boolean>>>): QuestNodeWays {
  const at = ways.indexOf(shown)
  const rest = [...ways.slice(at + 1), ...ways.slice(0, at)]
  const replaces = plain(shown) && !shown.stays ? Math.max(0, ...rest.filter((w) => w.own.length > 1).map((w) => w.own.length)) : 0
  const others = rest.map((w): QuestOtherWay => {
    const set = pickKeys(w.n)
    const loss = w.loss === undefined || !(w.loss.huge || w.n.kind === 'kill') ? {} : { loss: w.loss.words }
    return { key: w.n.key, words: optionWords(w), ...loss, pick: { set, clear: ways.flatMap((o) => (o === w ? [] : pickKeys(o.n))).filter((k) => ticks[k] === true && !set.includes(k)) } }
  })
  return { item: shown.item, ...(replaces > 0 ? { replaces } : {}), ...(shown.loss === undefined || shown.n.kind !== 'kill' ? {} : { loss: shown.loss.words }), others }
}

interface Choice {
  p: QuestGraphNode
  item: string
  nodes: QuestGraphNode[]
}

/** The ways of one choice, each with its own steps: those nothing else the quests of `c.p` need takes. */
function measure(c: Choice, links: QuestLinks, x: { in: QuestWaysInput; needed: ReadonlySet<string>; roots: readonly string[] }): Way[] {
  const { p, item, nodes } = c
  for (const n of nodes) looseOut(p, n, links)
  const help = nodes.map((n) => helpers(p, n, links))
  const stays = nodes.map((n) => takesMore(p, n, item))
  const rest = links.copy()
  nodes.forEach((n, i) => [...(stays[i] ? [] : [n.key]), ...help[i]].forEach((k) => rest.cut(p.key, k)))
  const kept = rest.under(x.roots)
  return nodes.map((n, i): Way => {
    const own = [...links.under([n.key, ...help[i]], true)].flatMap((k) => (kept.has(k) ? [] : (links.node(k) ?? [])))
    // the same mob elsewhere: the wiki's one faction list for it says nothing of either place
    const twin = nodes.some((o) => o !== n && n.npc !== undefined && o.kind === n.kind && o.npc === n.npc)
    return { n, main: i === 0, own, stays: stays[i], item: questNodeYields(n).find((y) => lower(y) === item) ?? item, help: help[i], more: stays.includes(true), loss: twin ? undefined : lossOf(own, n, x) }
  })
}

/** Cuts the ways not shown off the step, which then asks the one shown for its copy. */
function cutOthers(p: QuestGraphNode, shown: Way, ways: readonly Way[], links: QuestLinks): void {
  const n = links.count(p.key, ways[0].n.key)
  for (const w of ways) if (w !== shown && !w.stays) for (const k of [w.n.key, ...w.help]) links.cut(p.key, k)
  // the page's own stays beside another for its other item: it still asks for the copy, so the other asks for none
  if (!ways[0].stays || shown === ways[0]) links.link(p.key, shown.n.key, n)
}

/**
 * Picks a way wherever `full` has a choice, and cuts the others off `links`. A choice inside a way is picked before the
 * choice it is in (the steps that feed first), so a way is measured as it would be drawn.
 */
export function questPickWays(full: QuestGraph, links: QuestLinks, x: QuestWaysInput): QuestWaysPicked {
  const out: QuestWaysPicked = { ways: new Map(), hidden: [] }
  const needed = neededFactions(full, x)
  const choices = [...full.nodes].reverse().flatMap((p) => waysTo(p, links).map((w): Choice => ({ p, ...w })))
  for (const c of choices) {
    const ways = measure(c, links, { in: x, needed, roots: c.p.qs.flatMap((q) => full.questRootKeys[q] ?? []) })
    const shown = firstOf(ways, x.progress.ticks)
    for (const w of ways) if (w !== shown && !w.stays) out.hidden.push({ under: links.under([w.n.key]), own: w.own.map((n) => n.key), instead: shortWords(shown.n) })
    cutOthers(c.p, shown, ways, links)
    out.ways.set(shown.n.key, wordsOf(shown, ways, x.progress.ticks))
  }
  return out
}

// ---- what the box says ----------------------------------------------------------------------------

/** One extra line under a box's own three. */
export interface QuestWayLine {
  kind: 'optional' | 'replaces' | 'loss' | 'other'
  text: string
  /** about another way: on a graph box, drawn under the box as a blue chip, not in it */
  below?: true
  /** the way a press shows (`kind` other): the next one */
  other?: QuestOtherWay
  /** the hover (`kind` other): every other way by its route, with its loss, and what a press does */
  tip?: string
}

/** The control's words (owner 2026-12-18, the steps bar's "4 quest steps hidden: ..." line: "This is confusing it doesn't
 *  make sense, just put something on that step that says, show alternative option"): the route is in its hover. */
export const questAlternativeWords = (count: number): string => (count === 1 ? 'Show alternative option' : `Show alternative options (${String(count)})`)

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** The hover: each other way by its route, in the order presses show them, its loss under it, and what a press does. */
function alternativeTip(others: readonly QuestOtherWay[]): string {
  const loss = (o: QuestOtherWay): string[] => (o.loss === undefined ? [] : [`    ${capital(o.loss)}`])
  if (others.length === 1) return [others[0].words, ...loss(others[0]), 'Click to show that way; this step then offers this way back.'].join('\n')
  const ways = others.flatMap((o, i) => [`${String(i + 1)}. ${o.words.slice(QUEST_ALTERNATIVE.length)}`, ...loss(o)])
  return ['Alternatives, in the order clicks show them:', ...ways, 'Each click shows the next; the last brings this one back.'].join('\n')
}

/** The lines a step with ways adds: "Replaces 12 quest steps", "Faction hit unknown, /con first", "Show alternative option"
 *  (a press takes it; the route and its loss are in the hover); and what makes a planned quest optional. A loss the wiki
 *  states is the step's own mark already. Several other ways are one control, "Show alternative options (3)", each press
 *  the next way. `keepDone`: finished steps are drawn (Hide complete off), so a done or had step still offers its other ways
 *  (owner 2026-12-18, the Warrior Epic done: "right but i have completed steps enabled"); with Hide complete on, had or done
 *  leaves nothing to choose (owner 2026-12-16, the robe looted and its box still asking). */
export function questWayLines(n: Pick<QuestGraphNode, 'ways' | 'optionalFor'> & Partial<Pick<QuestGraphNode, 'state'>>, keepDone = false): QuestWayLine[] {
  const optional: QuestWayLine[] = n.optionalFor === undefined ? [] : [{ kind: 'optional', text: `Optional for ${n.optionalFor.page}` }]
  const closed = !keepDone && n.state !== undefined && questNodeFinished(n.state)
  return n.ways === undefined || closed ? optional : [...optional, ...ownLines(n.ways), ...otherLine(n.ways.others)]
}

/** A graph box's lines split: those in the box, and the other ways' chip under it. */
export function questWayBoxSplit(lines: readonly QuestWayLine[]): { inside: QuestWayLine[]; below: QuestWayLine[] } {
  return { inside: lines.filter((l) => l.below !== true), below: lines.filter((l) => l.below === true) }
}

function ownLines(w: QuestNodeWays): QuestWayLine[] {
  return [
    ...(w.replaces === undefined ? [] : [{ kind: 'replaces' as const, text: `Replaces ${String(w.replaces)} quest steps` }]),
    ...(w.loss === QUEST_LOSS_UNKNOWN ? [{ kind: 'loss' as const, text: capital(w.loss) }] : [])
  ]
}

function otherLine(others: readonly QuestOtherWay[]): QuestWayLine[] {
  const [next] = others
  return next === undefined ? [] : [{ kind: 'other', text: questAlternativeWords(others.length), other: next, tip: alternativeTip(others), below: true }]
}

/** The overlay's one line of it: "Replaces 12 quest steps · Faction hit unknown, /con first". */
export function questWayNote(n: Pick<QuestGraphNode, 'ways'>): string[] {
  const own = n.ways === undefined ? [] : ownLines(n.ways)
  return own.length === 0 ? [] : [own.map((l) => l.text).join(' · ')]
}

/** "Optional for Monk Epic Quest: kill Brother Zephyl or Brother Qwinn instead". */
export const questOptionalWords = (o: { page: string; instead: string }): string => `Optional for ${o.page}: ${o.instead} instead`

/** The step, or where it is not drawn the way to the same item that is: the panel stays open over a swap. */
export function questStepOrWay(g: QuestGraph, key: string): QuestGraphNode | undefined {
  return g.byKey.get(key) ?? g.nodes.find((n) => n.ways?.others.some((o) => o.key === key) === true)
}

/** Why a step the panel was opened on is not on the graph. */
export const questStepGoneWords = (g: QuestGraph, key: string): string =>
  g.full?.byKey.has(key) === true ? 'This step is not shown: it is on another way to its item, or the page calls it optional.' : 'This step is folded away. Expand its quest to see it.'
