// shared/quests/questGraphView.ts — what the "What to do" section reads off a quest graph beyond the
// graph itself: the page state it keeps (open nodes, view mode, group by zone), the view mode a width
// allows, the done count, the indented list (the mockup's `renderTree`), the used-by column, plan
// dots, the old-steps list, tab order and node naming. Pure; the renderer may not filter or sort the
// graph's own types.

import type { QuestEntry } from '../types'
import type { QuestGraph, QuestGraphNode, QuestNodeMore, QuestNodeState } from './questGraphTypes'
import type { QuestLayout } from './questLayout'
import { questSourcesLine } from './questKillSources'
import { questTickKey, splitTickKey } from './questProgressStore'
import { shortTitle } from './questText'
import { questHiddenByDefault } from './questWikiDeleted'
import type { QuestDetailIndex, QuestItemIndex, QuestProgressState } from './types'

/** Graph or List: the only views (the Wiki guide opens in the side panel, secondary; owner 2026-12-05). */
export type QuestViewMode = 'graph' | 'list'

/** Below this the graph is not offered (a phone); below the narrow width the list is the default. */
export const QUEST_PHONE_WIDTH = 600
export const QUEST_NARROW_WIDTH = 900

/** The section's own part of the page state, which Back / Forward restores. */
export interface QuestGraphPageState {
  open: Record<string, boolean>
  /** absent = the width decides */
  mode?: QuestViewMode
  zones: boolean
  /** "Hide complete": finished steps leave the graph and the list (questHide.ts) */
}

function readOpen(raw: unknown): Record<string, boolean> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, boolean> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (v === true) out[k] = true
  return out
}

/** The page state read back: anything malformed is the default. */
export function readQuestGraphState(ps: Readonly<Record<string, unknown>>): QuestGraphPageState {
  const mode = ps.mode === 'graph' || ps.mode === 'list' ? ps.mode : undefined
  return { open: readOpen(ps.open), zones: ps.zones === true, ...(mode === undefined ? {} : { mode }) }
}

/** `open` with one node folded open or shut (shut nodes leave no key behind). */
export function toggledOpen(open: Readonly<Record<string, boolean>>, key: string): Record<string, boolean> {
  const next = Object.fromEntries(Object.entries(open).filter(([k]) => k !== key))
  if (!open[key]) next[key] = true
  return next
}

/** The view a width shows: the saved pick, else list when narrow; only the list on a phone. 0 = not measured yet. */
export function questViewMode(saved: QuestViewMode | undefined, width: number): { mode: QuestViewMode; graphAllowed: boolean } {
  const w = width > 0 ? width : QUEST_NARROW_WIDTH
  if (w < QUEST_PHONE_WIDTH) return { mode: 'list', graphAllowed: false }
  return { mode: saved ?? (w < QUEST_NARROW_WIDTH ? 'list' : 'graph'), graphAllowed: true }
}

const OPEN_STATES = new Set<QuestNodeState>(['todo', 'ready'])

/** "N of M steps done": nodes neither todo nor ready. */
export function questStepCount(g: QuestGraph): { done: number; total: number } {
  return { done: g.nodes.filter((n) => !OPEN_STATES.has(n.state)).length, total: g.nodes.length }
}

/** A quest counts as done when every one of its roots is (an armour set: every piece). */
export function questDone(g: QuestGraph, page: string): boolean {
  const keys = g.questRootKeys[page] ?? []
  return keys.length > 0 && keys.every((k) => {
    const n = g.byKey.get(k)
    return n !== undefined && !OPEN_STATES.has(n.state)
  })
}

/** One row of the indented list; a node already listed shows again only as "(shown above)". */
export interface QuestTreeItem {
  key: string
  repeat: boolean
  /** how far the row is indented: an only child stays level with its parent, at most QUEST_TREE_MAX_LEVEL */
  level: number
  kids: QuestTreeItem[]
}

/** The deepest indent the list uses (a phone shows the list only, so depth must not run off it). */
export const QUEST_TREE_MAX_LEVEL = 6

/** The graph as an indented tree from its roots (or from `starts`: one quest's root keys, for the
 *  overlay's per-quest tree), each node expanded once; pass one `shown` set across several calls so a
 *  step two quests share is expanded under the first and a "(shown above)" repeat under the next. */
export function questTree(g: Pick<QuestGraph, 'byKey' | 'roots'>, starts: readonly string[] = g.roots, shown = new Set<string>()): QuestTreeItem[] {
  const visit = (key: string, level: number): QuestTreeItem => {
    if (shown.has(key)) return { key, repeat: true, level, kids: [] }
    shown.add(key)
    const kids = g.byKey.get(key)?.kids ?? []
    const next = kids.length > 1 ? Math.min(QUEST_TREE_MAX_LEVEL, level + 1) : level
    return { key, repeat: false, level, kids: kids.map((k) => visit(k, next)) }
  }
  return starts.map((k) => visit(k, 0))
}

const QUEST_USED_BY_MAX = 5

/**
 * Quest pages that need this quest's reward (the item's own list, else the catalog's required items), at
 * most 5. A page the wiki tags {{Delete}} with a reason (`details`, `questHiddenByDefault`) is never offered as the next quest.
 */
export function questUsedBy(quest: QuestEntry, items: QuestItemIndex, quests: readonly QuestEntry[], details: QuestDetailIndex = {}): string[] {
  return usedByUpTo({ quest, items, quests, details, max: QUEST_USED_BY_MAX })
}

/** Every quest page that needs this quest's reward, by the same rule, uncapped: the next-in-chain list
 *  (questNextChain.ts) shows five per quest itself, then "+N more". */
export function questUsedByAll(quest: QuestEntry, items: QuestItemIndex, quests: readonly QuestEntry[], details: QuestDetailIndex = {}): string[] {
  return usedByUpTo({ quest, items, quests, details, max: Number.POSITIVE_INFINITY })
}

function usedByUpTo(x: { quest: QuestEntry; items: QuestItemIndex; quests: readonly QuestEntry[]; details: QuestDetailIndex; max: number }): string[] {
  const out: string[] = []
  const add = (page: string): void => {
    if (page !== x.quest.page && !out.includes(page) && out.length < x.max && !questHiddenByDefault(x.details[page])) out.push(page)
  }
  const needing = (name: string): string[] => x.quests.filter((q) => (q.requiredItems ?? []).some((i) => i.toLowerCase() === name)).map((q) => q.page)
  for (const r of x.quest.rewards ?? []) {
    const listed = x.items[r.name]?.usedBy
    ;(listed?.length ? listed : needing(r.name.toLowerCase())).forEach(add)
  }
  return out
}

/** The plan's quests that the catalog still knows, in plan order. */
export function questPlanEntries(plan: readonly string[], byPage: ReadonlyMap<string, QuestEntry>): QuestEntry[] {
  return plan.flatMap((p) => {
    const q = byPage.get(p)
    return q === undefined ? [] : [q]
  })
}

/** Plan indexes (colour slots) of the plan quests a step serves, in plan order. */
export function planDots(qs: readonly string[], plan: readonly string[] | undefined): number[] {
  if (plan === undefined) return []
  const out: number[] = []
  plan.forEach((p, i) => {
    if (qs.includes(p)) out.push(i)
  })
  return out
}

/**
 * Ticks of the quests on screen that no node on screen honours any more (a page edit moved the steps):
 * the "Old steps" fold. A tick is `<page>|<node key>`; it is old when its page is on screen and no
 * node with that key serves that page, no planned quest's root stands in for it (`alsoTicks`), and no
 * folded recipe holds it (`recipeTicks`).
 */
export function questOldSteps(progress: QuestProgressState, g: QuestGraph, pages: readonly string[]): string[] {
  // a combined node holds the ticks of the item nodes split mode draws (questYieldSplit.ts): none is an Old step
  const combined = g.nodes.flatMap((n) => n.qs.flatMap((p) => (n.tickWith ?? []).map((k) => questTickKey(p, k))))
  const standIns = new Set([...g.nodes.flatMap((n) => n.alsoTicks ?? []), ...combined])
  return Object.keys(progress.ticks).filter((tick) => {
    const { page, key } = splitTickKey(tick)
    if (page === undefined || !pages.includes(page) || standIns.has(tick) || g.recipeTicks?.has(tick) === true) return false
    return !(g.byKey.get(key)?.qs.includes(page) ?? false)
  })
}

/** The step's own line, cut to a readable length. */
function stepLine(details: QuestDetailIndex, page: string, id: string): string | undefined {
  const text = details[page]?.steps?.find((s) => s.id === id)?.text
  return text === undefined ? undefined : shortTitle(text, 60)
}

/** An old tick as a person reads it ("Drom's Champagne", "a step no longer on the page"), never a raw hash. */
export function oldStepLabel(tick: string, details: QuestDetailIndex = {}): string {
  const { page = '', key } = splitTickKey(tick)
  const body = key.slice(2)
  switch (key.slice(0, 2)) {
    case 'i:':
      return body
    case 'r:':
      return 'the final hand-in'
    case 'q:':
      return 'quest ' + body
    case 'c:':
      return 'coin ' + body.slice(body.lastIndexOf(':') + 1)
    case 'g:':
      return 'standing ' + body.replace(/^@[^:]*:/, '').replace(/:/g, ' ')
    case 's:':
      return stepLine(details, page, body.slice(body.lastIndexOf(':') + 1)) ?? 'a step no longer on the page'
    default:
      return 'a step no longer on the page'
  }
}

/** One kid row: the kid, how many, and the item it stands for there (a step yielding two items is one row per item handed over). */
export type QuestBringRow = [node: QuestGraphNode, count: number, item: string | undefined]

/** Every item a node stands for: each item its step yields when it yields several, else its one item. */
export function questNodeYields(k: Pick<QuestGraphNode, 'item' | 'yields'>): string[] {
  if (k.yields !== undefined && k.yields.length > 1) return k.yields
  return k.item === undefined ? [] : [k.item]
}

/** How many of `item` are held, for a node that stands for it (a later yield has its own count). */
export function questYieldHave(k: Pick<QuestGraphNode, 'have' | 'yields' | 'yieldsHave'>, item: string | undefined): number {
  const i = item === undefined ? -1 : (k.yields ?? []).findIndex((y) => y.toLowerCase() === item.toLowerCase())
  return i <= 0 ? k.have : (k.yieldsHave?.[i] ?? 0)
}

/** A node's kids split into what its step hands over (its coin first, then `gives`) and what comes first (the rest). */
export function questBringSplit(n: Pick<QuestGraphNode, 'kids' | 'kidCounts' | 'gives'>, byKey: ReadonlyMap<string, QuestGraphNode>): { bring: QuestBringRow[]; first: QuestBringRow[] } {
  const given = new Map((n.gives ?? []).map((g) => [g.item.toLowerCase(), g.count ?? 1]))
  const bring: QuestBringRow[] = []
  const first: QuestBringRow[] = []
  n.kids.forEach((key, i) => {
    const k = byKey.get(key)
    if (k === undefined) return
    const count = n.kidCounts[i] ?? 1
    // a kill dropping Miragul's Robe and Head, both handed over: a row for each, each with its own count
    const made = k.kind === 'coin' ? [] : questNodeYields(k).filter((item) => given.has(item.toLowerCase()))
    // a hand-in that took X and handed it back is X's producer (questStepTree `handedBack`: Burning Soul of the Pious
    // goes to Lord Grimrot, comes back, goes to Luxio): X is one of this step's inputs, in hand once that hand-in is
    // done (owner, 2026-12-05: Luxio's four read "2 of 2 in hand")
    const handed = made.length > 0 || k.kind !== 'hand' ? made : (k.gives ?? []).map((g) => g.item).filter((item) => given.has(item.toLowerCase()))
    if (k.kind === 'coin') bring.push([k, count, undefined])
    else if (handed.length === 0) first.push([k, count, k.item])
    else if (handed.length === 1) bring.push([k, count, handed[0]])
    else for (const item of handed) bring.push([k, given.get(item.toLowerCase()) ?? 1, item])
  })
  // the coin leads, as in the step's verb ("Give 1000 platinum + Torn, burnt book to ...")
  bring.sort((a, b) => Number(b[0].kind === 'coin') - Number(a[0].kind === 'coin'))
  return { bring, first }
}

/** A click on a node folds it open or shut only for a sub-quest; a recipe opens from the panel's button. */
export function expandsOnClick(n: Pick<QuestGraphNode, 'kind' | 'expandable'> | undefined): boolean {
  return n?.kind === 'quest' && n.expandable
}

/** Where the side panel covers the graph pane, in window pixels; and the clicked node's box in the pane. */
export interface ScrollFit {
  boxX: number
  boxW: number
  scrollLeft: number
  paneLeft: number
  paneRight: number
  /** the panel's left edge, or Infinity when no panel covers the pane */
  panelLeft: number
}

/** The pane's scroll that shows a clicked node clear of the side panel (the pane's own scroll otherwise). */
export function scrollToShow(f: ScrollFit, gap = 12): number {
  const right = Math.min(f.paneRight, f.panelLeft) - gap
  const nodeLeft = f.paneLeft + f.boxX - f.scrollLeft
  const nodeRight = nodeLeft + f.boxW
  if (nodeRight > right) return Math.max(0, f.scrollLeft + (nodeRight - right))
  if (nodeLeft < f.paneLeft + gap) return Math.max(0, f.boxX - gap)
  return f.scrollLeft
}

/** Node keys in reading order for the keyboard: do-first column first, top to bottom. */
export function questTabOrder(lay: QuestLayout): string[] {
  return [...lay.nodes].sort((a, b) => a.col - b.col || a.row - b.row).map((n) => n.key)
}

export const QUEST_STATE_WORD: Record<QuestNodeState, string> = {
  done: 'done',
  held: 'held',
  met: 'met',
  ready: 'ready to do',
  todo: 'to do'
}

/** What a cut node says about the kids it does not show. */
export function nodeMoreText(more: QuestNodeMore | undefined): string {
  if (more === undefined) return ''
  return more.reason === 'fanOut' ? `+${String(more.hidden)} more` : 'more on its own page'
}

/** A node button's accessible name: its three lines, what it hides, and its state. */
export function questNodeName(n: Pick<QuestGraphNode, 'lines' | 'state' | 'more'>): string {
  const parts = [...n.lines, nodeMoreText(n.more), QUEST_STATE_WORD[n.state]]
  return parts.filter((s) => s !== '').join(', ')
}

/** A node's hover text: its three lines in full, the page's own line when the name was cut, and who drops a kill's
 *  item (capped as the side panel lists them: questKillSources.ts). */
export function questNodeTitle(
  n: Pick<QuestGraphNode, 'lines' | 'text'> & Partial<GateNameNode> & Partial<Pick<QuestGraphNode, 'sources' | 'sourceWords'>>
): string {
  // a get step's source line says it in words on the hover: "Dropped by X and 123 other mobs", not "X · 123 more"
  const shown = n.sourceWords === undefined ? n.lines : [n.lines[0], n.lines[1], n.sourceWords]
  const lines = shown.filter((s) => s !== '')
  const full = n.text !== undefined && !lines.some((l) => l.startsWith(n.text ?? '')) ? [n.text] : []
  const from = questGateNameWords(n)
  const drops = questSourcesLine(n.sources)
  return [...lines, ...full, ...(from === undefined ? [] : [from]), ...(drops === undefined ? [] : [drops])].join('\n')
}

type GateNameNode = Pick<QuestGraphNode, 'kind' | 'faction' | 'factionFrom' | 'factionNpc'>

/** Where a gate's faction name came from when its own line names none (scripts/sources/questGateFaction.ts):
 *  the node's hover and the step panel. Undefined for a gate the line names, and for anything else. */
export function questGateNameWords(n: Partial<GateNameNode>): string | undefined {
  if (n.kind !== 'gate' || n.faction === undefined || n.factionFrom === undefined) return undefined
  if (n.factionFrom === 'page') return `Where a line names no faction, the page names ${n.faction} for these turn-ins`
  return `Where a line names no faction, it is inferred from ${n.factionNpc ?? 'the NPC'} (the NPC's primary faction)`
}

/** A name line split from its trailing count ("Drom's Champagne", "×4"), so the count can wear the accent. */
export function splitCount(line: string): [string, string] {
  const m = /^(.*?)( ×\d+)$/.exec(line)
  return m ? [m[1], m[2].trim()] : [line, '']
}

/** A stable colour slot for a zone name, out of `n`. */
export function zoneTintIndex(zone: string, n: number): number {
  let h = 0
  for (const ch of zone) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0
  return n > 0 ? h % n : 0
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

function rgbOf(hex: string): [number, number, number] | null {
  const m = HEX.exec(hex.trim())
  if (!m) return null
  const six = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1]
  const v = Number.parseInt(six, 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

/** `fg` laid over `bg` at opacity `a`, as an opaque hex (bubbles overlap their own bridges without darkening). */
export function mixHex(bg: string, fg: string, a: number): string {
  const b = rgbOf(bg)
  const f = rgbOf(fg)
  if (!b || !f) return fg
  const t = Math.min(1, Math.max(0, a))
  const ch = (i: number): string => Math.round(b[i] + t * (f[i] - b[i])).toString(16).padStart(2, '0')
  return '#' + ch(0) + ch(1) + ch(2)
}
