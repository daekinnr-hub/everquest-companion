// shared/quests/questNext.ts — the Next / Then tiles over a quest graph (the mockup's `nextSteps`). Pure.
//
// Ranked: ready hand-ins / kills first (0), then sub-quests to do first (0.5), then leaf gets ranked by
// how close their parent is to ready (1 + todo siblings / 10, deeper first), free-text steps (1.95),
// factions (2), coin (2.5).

import type { QuestGraph, QuestGraphNode, QuestNodeKind } from './questGraphTypes'
import { questItemShownName, questNodeItems } from './questItemCard'
import { questKillWhom } from './questKillSources'
import { itemSourceLine } from './questText'
import { questStepPlace } from './questZone'
import { questZonesShort } from './questZoneWords'
import { questFetchWords } from './questAway'
import { questNodeSays } from './questSay'
import type { QuestItemIndex, QuestLoc, QuestNpcIndex } from './types'

export type QuestNextLabel = 'Hand in' | 'Kill' | 'Combine' | 'Talk' | 'Quest first' | 'Get' | 'Faction' | 'Coin' | 'Do'

export interface QuestNextTile {
  key: string
  label: QuestNextLabel
  /** the tile's main line */
  text: string
  /** where, or how to get it */
  where: string
  rank: number
  /** quest pages the step serves (the plan's dots) */
  qs: string[]
  /** the items the step names (its text's item names show the item card) */
  items: string[]
  /** an NPC tile whose `where` ends in the NPC's loc: the zone part and the loc apart, so the loc can be
   *  drawn as a click that copies its /waypoint (`where` is `${zone} (${y}, ${x})`) */
  at?: { zone: string; loc: QuestLoc; who: string }
  /** a step with words to say: the say lines in order and whom to target (the tile's `/say` copies, questSay.ts) */
  say?: { lines: string[]; npc?: string }
  /** a ready step one of whose inputs is held but not on you: "Get from bank first: Block of Permafrost" (questAway.ts),
   *  ranked after the truly ready steps and ahead of anything missing */
  fetch?: string
  /** one kill in place of a run of steps: "Replaces 12 quest steps · level 61 · faction hit unknown, /con first" */
  way?: string
  /** the mobs that kill can be done on, for their spawn lines */
  whom?: string[]
}

export interface NextCtx {
  items: QuestItemIndex
  npcs: QuestNpcIndex
}

const READY_LABEL: Partial<Record<QuestNodeKind, QuestNextLabel>> = { kill: 'Kill', combine: 'Combine', talk: 'Talk' }

/** The NPC's main zone (else the node's zone) and its loc. */
function npcPlace(n: QuestGraphNode, npcs: QuestNpcIndex): { zone: string; loc?: QuestLoc } {
  const npc = n.npc ? npcs[n.npc] : undefined
  const at = questStepPlace(n, npcs)
  // a stated spot is in the one main zone; with none, every zone it can be in
  return npc?.loc ? { zone: at.zone ?? '', loc: npc.loc } : { zone: questZonesShort(at) }
}

/** "West Freeport (120, -340)": the NPC's main zone and loc, else the node's zone. */
export function npcWhere(n: QuestGraphNode, npcs: QuestNpcIndex): string {
  const p = npcPlace(n, npcs)
  return p.zone + (p.loc ? ` (${p.loc.y}, ${p.loc.x})` : '')
}

/** An NPC tile: its where line, and the loc apart when it has one (`QuestNextTile.at`). */
function npcTile(n: QuestGraphNode, label: QuestNextLabel, rank: number, [text, npcs]: [string, QuestNpcIndex]): QuestNextTile {
  const t = tile(n, label, rank, [text, npcWhere(n, npcs)])
  const p = npcPlace(n, npcs)
  return p.loc === undefined || n.npc === undefined ? t : { ...t, at: { zone: p.zone, loc: p.loc, who: n.npc } }
}

/** A tile: `lines` = [text, where]. */
const tile = (n: QuestGraphNode, label: QuestNextLabel, rank: number, lines: [string, string]): QuestNextTile => ({
  key: n.key,
  label,
  text: lines[0],
  where: lines[1],
  rank,
  qs: n.qs,
  items: questNodeItems(n),
  ...sayOf(n)
})

/** The tile's say lines: the step's own words, else the page's say lines to its NPC (questNodeSays). */
function sayOf(n: QuestGraphNode): Pick<QuestNextTile, 'say'> {
  const lines = questNodeSays(n)
  return lines.length === 0 ? {} : { say: { lines, ...(n.npc === undefined ? {} : { npc: n.npc }) } }
}

const times = (n: number): string => (n > 1 ? ` ×${n}` : '')

/** An item as it is shown (questItemShownName: its real name, our record's). */
const shown = (items: QuestItemIndex, name: string): string => questItemShownName(name, items[name])

/** "Replaces 12 quest steps · level 61 · faction hit unknown, /con first": what one kill saves, and what to know first (owner
 *  2026-12-16, some players cannot do it and want the quest). */
function wayOf(n: QuestGraphNode, npcs: QuestNpcIndex): Pick<QuestNextTile, 'way' | 'whom'> {
  const w = n.ways
  if (w?.replaces === undefined) return {}
  const whom = n.kind === 'kill' ? questKillWhom(n) : []
  const levels = [...new Set(whom.flatMap((x) => npcs[x]?.level ?? []))]
  const words = [`Replaces ${String(w.replaces)} quest steps`, ...(levels.length === 0 ? [] : [`level ${levels.join(' or ')}`]), ...(w.loss === undefined ? [] : [w.loss])]
  return { way: words.join(' · '), ...(whom.length === 0 ? {} : { whom }) }
}

/** A todo leaf's tile; `r` is its closeness rank. */
function leafTile(n: QuestGraphNode, r: number, ctx: NextCtx): QuestNextTile {
  switch (n.kind) {
    case 'gate':
      return tile(n, 'Faction', 2, [n.verb, n.lines[2]])
    case 'coin':
      return tile(n, 'Coin', 2.5, [n.verb, 'Not tracked from the log'])
    case 'kill':
      return npcTile(n, 'Kill', r, [n.item ? `${shown(ctx.items, n.item)}: kill ${n.shortcut === true ? questKillWhom(n).join(' or ') : (n.npc ?? '')}` : n.verb, ctx.npcs])
    case 'hand':
    case 'talk':
      return npcTile(n, n.kind === 'talk' ? 'Talk' : 'Hand in', r, [n.verb, ctx.npcs])
    case 'other':
      // a free-text step ranks below every item, kill and hand-in (it is often prose)
      return tile(n, 'Do', Math.max(r, 1.95), [n.verb, questZonesShort(n)])
    default:
      return tile(n, 'Get', r, [shown(ctx.items, n.item ?? '') + times(n.need), itemSourceLine(n, ctx.items)])
  }
}

/** Todo leaves (no kids, not a sub-quest), ranked by how few todo kids their closest parent has left. */
function leafTiles(g: QuestGraph, ctx: NextCtx): QuestNextTile[] {
  return g.nodes
    .filter((n) => n.state === 'todo' && !n.kids.length && n.kind !== 'quest')
    .map((n) => {
      const miss = Math.min(9, ...n.parents.map((p) => g.byKey.get(p)?.missing ?? 9))
      // one step in place of many comes before the other things to get
      return { ...leafTile(n, n.ways?.replaces === undefined ? 1 + miss / 10 - n.depth / 100 : 0.9, ctx), ...wayOf(n, ctx.npcs) }
    })
}

/** "Get from bank first: Block of Permafrost": the stored inputs of a ready step, by the place it names. */
function fetchLine(n: QuestGraphNode, g: QuestGraph, ctx: NextCtx): string {
  const names = n.kids.flatMap((k) => {
    const kid = g.byKey.get(k)
    return kid?.item !== undefined && kid.away?.place === n.fetch ? [shown(ctx.items, kid.item)] : []
  })
  return n.fetch === undefined ? '' : `${questFetchWords(n.fetch)}${names.length === 0 ? '' : ': ' + [...new Set(names)].join(', ')}`
}

/** The tiles in rank order, at most `max` (the mockup shows 3 for a quest, 4 for a plan). */
export function questNextSteps(g: QuestGraph, ctx: NextCtx, max = 3): QuestNextTile[] {
  const ready = g.nodes
    .filter((n) => n.state === 'ready')
    .map((n) => {
      const t = npcTile(n, READY_LABEL[n.kind] ?? 'Hand in', n.fetch === undefined ? 0 : 0.25, [n.verb, ctx.npcs])
      return n.fetch === undefined ? t : { ...t, fetch: fetchLine(n, g, ctx) }
    })
  const quests = g.nodes
    .filter((n) => n.kind === 'quest' && n.state === 'todo' && !n.open)
    .map((n) => tile(n, 'Quest first', 0.5, [n.quest ?? '', n.item ? 'gives ' + shown(ctx.items, n.item) : 'do it first']))
  return [...ready, ...leafTiles(g, ctx), ...quests].sort((a, b) => a.rank - b.rank).slice(0, max)
}
