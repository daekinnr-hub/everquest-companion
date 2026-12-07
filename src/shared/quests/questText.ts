// shared/quests/questText.ts — a graph node's three display lines and its list verb (the mockup's
// `nodeText` and `stepVerb`). Pure. An item is printed by the words it is SHOWN by (questItemShownName:
// its real name, our record's, owner 2026-12-05); its key, and so the node's, never changes.

import { questItemShownName } from './questItemCard'
import { itemStepZone } from './questItemFallback'
import { questItemSourceCount, questItemSourceLine } from './questItemTags'
import { questSourcesMore } from './questKillSources'
import { zoneDisplay } from './questZone'
import type { QuestGraphNode, QuestNodeKind } from './questGraphTypes'
import type { QuestItemIndex, QuestNpcIndex } from './types'

export interface TextCtx {
  items: QuestItemIndex
  npcs: QuestNpcIndex
  /** a gate's player side, "You: Ally" or "Your /con: Dubious": the reading its state came from (questFactionCon.ts) */
  gateYou: (n: QuestGraphNode) => string
}

type Lines = [string, string, string]

const times = (n: number): string => (n > 1 ? ` ×${n}` : '')

/** An item name as it is shown: its real name (the record's) where the pack found one, else as written. */
const shownIn = (items: QuestItemIndex | undefined, name: string): string => questItemShownName(name, items?.[name])
/** The same for a name that may be absent. */
const shownOr = (items: QuestItemIndex | undefined, name: string | undefined): string | undefined => (name === undefined ? undefined : shownIn(items, name))

/** A long line cut at a word to at most `max` characters, with an ellipsis; short lines as they are. */
export function shortTitle(text: string, max = 48): string {
  const t = text.trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const at = cut.lastIndexOf(' ')
  return (at > max / 2 ? cut.slice(0, at) : cut).replace(/[\s,;:.]+$/, '') + '…'
}

/** The place line: the node's unified zone (+ the NPC's level for a kill). */
function place(n: QuestGraphNode, ctx: TextCtx, withLevel: boolean): string {
  const npc = n.npc ? ctx.npcs[n.npc] : undefined
  const zone = n.zone ?? zoneDisplay(npc?.zones?.[0]) ?? ''
  return zone + (withLevel && npc?.level ? ' · L' + npc.level : '')
}

const HOW_LABEL = { Buy: 'Purchased', Loot: 'Dropped' }

/**
 * "Dropped · Xicotl +2". ONE RULE for how an item is got: the pick the node carries (a step's own vendor
 * or mob, or the zone rule's vendor in a zone the route visits) wins, so the node, the Next tile, the
 * list verb and the panel agree; the item's first source otherwise. The other sources are one click
 * away in the item panel.
 */
export function itemSourceLine(n: QuestGraphNode, items: QuestItemIndex): string {
  if (!n.from) return questItemSourceLine(n.item ? items[n.item] : undefined)
  const more = itemSourceMore(n, items)
  // "· 123 more", never "+123": the owner read "+123" as 123 looted (2026-12-06)
  return (n.how ? HOW_LABEL[n.how] : 'Get') + ' · ' + n.from + (more > 0 ? ` · ${String(more)} more` : '')
}

/** How many OTHER mobs (or merchants, for a buy) the item's data names besides the step's own source. */
function itemSourceMore(n: QuestGraphNode, items: QuestItemIndex): number {
  const info = n.item ? items[n.item] : undefined
  return info && n.from ? questItemSourceCount(info, n.how === 'Buy' ? 'purchased' : 'dropped') - 1 : 0
}

/** The longest place line an item node prints: past it the source's name is cut, never the zone. */
export const ITEM_PLACE_MAX = 34

/** An item node's place line in full and as printed: the source ("A desecrated clerk · 123 more") and the step's zone
 *  (the quest page's, else the item data's: questItemFallback.ts). */
function itemPlace(n: QuestGraphNode, items: QuestItemIndex, npcs: QuestNpcIndex): { full: string; shown: string } {
  const parts = itemSourceLine(n, items).split(' · ')
  // the step's zone when one is known (the quest page's, else the one zone the item's answering rows agree on): a
  // first-of-124 dropper's zone is no step's zone
  const zone = itemStepZone(n, items, npcs) ?? ''
  const source = parts.slice(1).join(' · ')
  // owner, 2026-12-06, on "Get / Giant Sized Monocle / A mountain giant patriarch": "why does this not say the zone?"
  // The zone is always on the line when the step has one; a ground spawn with no source name says only its zone.
  if (source === '' || zone === '' || source.includes(zone)) {
    const full = source || zone
    return { full, shown: full }
  }
  const full = `${source} · ${zone}`
  if (full.length <= ITEM_PLACE_MAX) return { full, shown: full }
  const rest = parts.slice(2)
  const budget = ITEM_PLACE_MAX - [...rest, zone].reduce((sum, s) => sum + s.length + 3, 0)
  return { full, shown: [shortTitle(parts[1], Math.max(budget, 10)), ...rest, zone].join(' · ') }
}

/** The hover's words for that source: "Dropped by A desecrated clerk and 123 other mobs · Permafrost", or the full
 *  place line when the node had to cut it; undefined when the node's own line already says it all. */
export function itemSourceWords(n: QuestGraphNode, items: QuestItemIndex, npcs: QuestNpcIndex = {}): string | undefined {
  const more = itemSourceMore(n, items)
  const { full, shown } = itemPlace(n, items, npcs)
  if (more <= 0 || !n.from) return full === shown ? undefined : full
  const buy = n.how === 'Buy'
  const noun = buy ? (more === 1 ? 'merchant' : 'merchants') : more === 1 ? 'mob' : 'mobs'
  const zone = itemStepZone(n, items, npcs)
  return `${buy ? 'Sold' : 'Dropped'} by ${n.from} and ${String(more)} other ${noun}` + (zone ? ` · ${zone}` : '')
}

function itemLines(n: QuestGraphNode, ctx: TextCtx): Lines {
  const parts = itemSourceLine(n, ctx.items).split(' · ')
  const recipe = n.expandable ? (n.open ? '  ▾ recipe' : '  ▸ recipe') : ''
  return [parts[0] + recipe, shownIn(ctx.items, n.item ?? '') + times(n.need), itemPlace(n, ctx.items, ctx.npcs).shown]
}

/** A quest root's name: its reward, "+N more" when the quest gives several. */
export function rewardName(n: Pick<QuestGraphNode, 'rewards' | 'item'>, items?: QuestItemIndex): string | undefined {
  const r = n.rewards ?? []
  if (!r.length) return shownOr(items, n.item)
  return shownIn(items, r[0]) + (r.length > 1 ? ` +${String(r.length - 1)} more` : '')
}

/** What the step hands over, by the step's own `gives` (its other kids are things to do first). Two names the
 *  page wrote for ONE item (shown by the same real name: `A Froglok Head` and `Froglok Head`) are said once, their
 *  counts summed: "Froglok Head ×2" (owner, 2026-12-05). */
export function givenLabel(n: Pick<QuestGraphNode, 'gives'>, withCounts: boolean, items?: QuestItemIndex): string {
  const merged: { name: string; count: number }[] = []
  for (const g of n.gives ?? []) {
    const name = shownIn(items, g.item)
    const had = merged.find((m) => m.name.toLowerCase() === name.toLowerCase())
    if (had === undefined) merged.push({ name, count: g.count ?? 1 })
    else had.count += g.count ?? 1
  }
  return merged.map((m) => m.name + (withCounts ? times(m.count) : '')).join(' + ')
}

const FINAL_MAX = 26

/** A root with no reward, hand-in or line: "Talk to <giver>", else the quest's page. */
function rootFallback(n: QuestGraphNode): string {
  if (n.npc) return 'Talk to ' + n.npc
  return n.key.startsWith('r:') ? n.key.slice(2) : ''
}

function handLines(n: QuestGraphNode, ctx: TextCtx): Lines {
  const final = n.depth === 0 || n.rewards !== undefined
  const head = final ? (n.npc && n.npc.length <= FINAL_MAX - 7 ? 'Final: ' + n.npc : 'Final hand-in') : n.npc ? 'Give to ' + n.npc : 'Hand in'
  const name = (final ? rewardName(n, ctx.items) : undefined) ?? shownOr(ctx.items, n.item) ?? (givenLabel(n, false, ctx.items) || n.text) ?? rootFallback(n)
  return [head, shortTitle(name) + times(n.need), place(n, ctx, false)]
}

/** A kill's name line: every item it drops ("Miragul's Robe + Miragul's Head"), else the step's line. */
const killName = (n: QuestGraphNode, items: QuestItemIndex): string =>
  n.yields && n.yields.length > 1 ? shortTitle(n.yields.map((y) => shownIn(items, y)).join(' + ')) + times(n.need) : nameOf(n, items)

const nameOf = (n: QuestGraphNode, items: QuestItemIndex): string => shortTitle(shownOr(items, n.item) ?? n.text ?? '') + times(n.need)

/** A kill's kind line: its NPC (else the first mob the item's data names), and "· N more" when others drop its item
 *  (questKillSources.ts: never the whole list on the node). */
function killHead(n: QuestGraphNode): string {
  const who = n.npc ?? n.sources?.shown[0]?.name
  return (who === undefined ? 'Kill' : 'Kill ' + who) + questSourcesMore(n.sources)
}

/** One of the nodes a step yielding several items is drawn as (split mode, questYieldSplit.ts). */
const splitPart = (n: Pick<QuestGraphNode, 'splitOf' | 'splitInto'>): boolean => n.splitOf !== undefined || n.splitInto !== undefined

const LINES: Record<QuestNodeKind, (n: QuestGraphNode, ctx: TextCtx, kids: readonly QuestGraphNode[]) => Lines> = {
  hand: handLines,
  kill: (n, ctx) => [killHead(n), killName(n, ctx.items), place(n, ctx, true)],
  combine: (n, ctx) => ['Combine' + (n.container ? ' in ' + n.container : ''), nameOf(n, ctx.items), n.zone ?? ''],
  gate: (n, ctx) => ['Faction', (n.faction ?? 'Standing') + ': ' + (n.standing ?? ''), ctx.gateYou(n)],
  quest: (n, ctx) => ['Quest · ' + (n.open ? 'click to fold' : 'click to expand'), n.quest ?? '', n.item ? 'gives ' + shownIn(ctx.items, n.item) : 'do it first'],
  coin: (n) => ['Coin', n.coin ?? '', ''],
  // a talk split into one node per item it gives is named by its item (each node says which), else by what to say
  talk: (n, ctx) => ['Talk to ' + (n.npc ?? ''), n.say && !splitPart(n) ? '"' + n.say + '"' : nameOf(n, ctx.items), place(n, ctx, false)],
  other: (n) => ['Step', shortTitle(n.text ?? ''), n.zone ?? ''],
  item: itemLines
}

/** The three lines a graph node shows: what kind of step, the name, the place. */
export function nodeLines(n: QuestGraphNode, ctx: TextCtx, kids: readonly QuestGraphNode[]): Lines {
  return LINES[n.kind](n, ctx, kids)
}

const talkVerb = (n: QuestGraphNode): string => 'Talk to ' + (n.npc ?? 'the NPC') + (n.say ? ' (say "' + n.say + '")' : '')

/** The coin a hand-in takes: its coin kids' words ("1000 platinum"), the graph's separate Coin nodes. */
const coinsOf = (kids: readonly QuestGraphNode[]): string[] => kids.flatMap((k) => (k.kind === 'coin' && k.coin ? [k.coin] : []))

/** "Give 1000 platinum + Torn, burnt book to Rysva To`Biath": the coin first, then the step's own `gives`. */
function giveVerb(n: QuestGraphNode, kids: readonly QuestGraphNode[], _parents: readonly QuestGraphNode[], items?: QuestItemIndex): string {
  const given_ = givenLabel(n, true, items)
  const given = [...coinsOf(kids), ...(given_ ? [given_] : [])].join(' + ')
  const reward = !given_ && n.rewards !== undefined && n.item ? ' for ' + shownIn(items, n.item) : ''
  if (given) return 'Give ' + given + ' to ' + (n.npc ?? 'the NPC') + reward
  if (n.rewards !== undefined && n.npc) return 'Hand in to ' + n.npc + (n.item ? ' for ' + shownIn(items, n.item) : '')
  return talkVerb(n)
}

/** Who a coin is for: the NPC of the step it feeds (else that step's item), "+N more" past the first; a bare line names none. */
function coinFor(parents: readonly QuestGraphNode[], items?: QuestItemIndex): string {
  const names = [...new Set(parents.flatMap((p) => p.npc ?? shownOr(items, p.item) ?? []))]
  if (!names.length) return ''
  return ' for ' + names[0] + (names.length > 1 ? ` +${String(names.length - 1)} more` : '')
}

type Verb = (n: QuestGraphNode, kids: readonly QuestGraphNode[], parents: readonly QuestGraphNode[], items?: QuestItemIndex) => string

const VERBS: Record<QuestNodeKind, Verb> = {
  hand: giveVerb,
  talk: talkVerb,
  kill: (n, _k, _p, items) => (n.npc ? 'Kill ' + n.npc : shortTitle(n.text ?? 'Kill', 90)) + (n.yields?.length ? ' for ' + n.yields.map((y) => shownIn(items, y)).join(' + ') : n.item ? ' for ' + shownIn(items, n.item) : ''),
  combine: (n, _k, _p, items) => 'Combine' + (n.container ? ' in ' + n.container : '') + ' → ' + shownIn(items, n.item ?? ''),
  gate: (n) => 'Raise ' + (n.faction ?? 'the faction') + ' to ' + (n.standing ?? ''),
  coin: (n, _kids, parents, items) => 'Bring ' + (n.coin ?? '') + coinFor(parents, items),
  quest: (n) => 'Quest: ' + (n.quest ?? ''),
  other: (n) => shortTitle(n.text ?? '', 90),
  item: (n, _k, _p, items) => (n.how ?? 'Get') + ' ' + shownIn(items, n.item ?? '') + times(n.need) + (n.from ? ' from ' + n.from : '')
}

/**
 * The list view's one line for a node ("Give Note + Testimony to Brother Hayle", "Buy Cloth Shirt from X").
 * A hand-in names the coin it takes; a coin names the step it is for (`parents`: the nodes it feeds).
 * `items`: the quest items, so an item is shown by its real name (our record's).
 */
export function nodeVerb(n: QuestGraphNode, kids: readonly QuestGraphNode[], parents: readonly QuestGraphNode[] = [], items?: QuestItemIndex): string {
  return VERBS[n.kind](n, kids, parents, items)
}
