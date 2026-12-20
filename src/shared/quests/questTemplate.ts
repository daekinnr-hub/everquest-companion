// shared/quests/questTemplate.ts — one quest's step tree, derived from its flat steps (the shape the
// mockup's graphs.js hand-authors). The DAG walk in questGraph.ts merges these trees across quests.
//
// Derivation: a step that `receives` X produces X; a step that `gives` X takes X's producer as a kid (else
// a leaf item); `needs` of a step with no node of its own feed the next consuming step of its part; a
// `gate` is a faction node, a `coin` a coin node; the root is the last step yielding a reward (else the
// last step). Steps nobody consumes feed the next step of their part, the last of a part the root.

import type { QuestEntry } from '../types'
import { questItemKinds } from './questItemTags'
import type { QuestNodeHow, QuestNodeKind } from './questGraphTypes'
import type { QuestTakes } from './questWaitTime'
import type { QuestDetail, QuestEndMark, QuestFactionGate, QuestItemIndex, QuestItemNeed, QuestStep, QuestStepFaction } from './types'

export interface TEdge {
  t: TNode
  n: number
  /** the items this edge takes from a step yielding several (each with its count), so split mode can move it to
   *  that item's own node (questYieldSplit.ts), or from a hand-in that gave one back (questCameBack.ts); unset for an order
   *  edge or a one-item producer */
  items?: QuestItemNeed[]
  /** asked once per run of its quest, however often the step over it is repeated there (questGraphNeeds.ts): a step that
   *  only comes before, and a player's own tradeskill kit */
  once?: true
  /** some of it is an item the step took and gave back (questCameBack.ts): the step is done once for all the edge takes */
  back?: true
}

export interface TNode {
  kind: QuestNodeKind
  key: string
  /** the quest whose own steps carry it */
  page: string
  item?: string
  npc?: string
  quest?: string
  faction?: string
  standing?: string
  /** a gate whose line names no faction, named by the pack (`QuestFactionGate.factionFrom`) */
  factionFrom?: QuestFactionGate['factionFrom']
  factionNpc?: string
  coin?: string
  container?: string
  say?: string
  text?: string
  stepId?: string
  optional?: boolean
  zone?: string
  how?: QuestNodeHow
  from?: string
  /** what the step hands over (the hand-in evidence rule) */
  gives?: QuestItemNeed[]
  /** a quest root: the rewards the quest ends in, the final step's own first (questFinalReward.ts) */
  rewards?: string[]
  /** other node keys of this quest whose ticks are this node's too: the box or item it took in (questPrereqPlace.ts) */
  alsoKeys?: string[]
  /** the quests this step, with the steps under it, is the whole of: the page writes them out (questPrereqPlace.ts) */
  folds?: string[]
  /** a quest to do first that gives nothing the page's steps use: its box names its final reward (questGraph.ts) */
  prereq?: boolean
  /** the quicker way the page offers beside written steps ("Kill X and loot Y OR perform the following", questShortcut.ts) */
  shortcut?: boolean
  /** one of a run of kills of which the step with this id asks one (questOneOf.ts) */
  oneOf?: string
  /** page lines folded into this step (notes, travel lines): the panel shows them */
  notes?: string[]
  /** every item the step yields, when it yields more than one (a kill dropping two) */
  yields?: string[]
  /** combined mode: the node keys of the items split mode draws apart (questYieldSplit.ts); their ticks are this
   *  node's too (read as all of them, written to each) */
  tickWith?: string[]
  /** split mode: an item's own node, cut from the step node keyed so (questYieldSplit.ts) */
  splitOf?: string
  /** split mode: the step node whose items were drawn apart, those nodes' keys */
  splitInto?: string[]
  /** the standing changes the step causes, and a danger the page states for it (plan D20) */
  factions?: QuestStepFaction[]
  warn?: string
  /** a plain tip the page states for the step, no danger (`QuestStep.note`) */
  note?: string
  /** the era the page tags the step's part with (`QuestStep.era`) */
  era?: string
  /** a derived last step's mark (`QuestStep.end`) */
  end?: QuestEndMark
  /** steps of one quest sharing this number can be done in any order (`QuestStep.group`) */
  group?: number
  /** the NPCs the step says it spawns that a step of its quest names (questSpawn.ts) */
  spawns?: string[]
  /** the steps that spawn this step's NPC (questSpawn.ts): it waits on them, by an edge or a path */
  spawnedBy?: TNode[]
  /** a talk that starts sub-quests: their pages (questSubQuest.ts `startedSubQuests`) */
  starts?: string[]
  /** a hail step: every NPC it names (questTalk.ts `questHailNpcs`) */
  hails?: string[]
  /** a talk with no words of its own: the walkthrough's say lines to its NPC, in order (questSayChain.ts) */
  sayChain?: string[]
  /** a hand-in's follow-up talk: the walkthrough's short lead-in between the hand-in and the say (questSayChain.ts) */
  afterLead?: string
  /** the walkthrough's WARNING / NOTE / DO NOT sentences that belong to this step (questPageWarns.ts) */
  pageWarns?: string[]
  /** the first talk of a timed run: the walkthrough's minutes and the run's steps (questWaitTime.ts) */
  waitRun?: QuestTakes
  /** the owner's observations for this step (questPageWarns.ts `questAddObserved`) */
  observed?: { note: string; source: string }[]
  /** a quest ending in a swap: the other form of this step's item, all held together (questSwap.ts) */
  swapWith?: string[]
  /** a quest root: the quest's other roots (each piece of an armour set) */
  alsoRoots?: TNode[]
  sparse?: boolean
  kids: TEdge[]
}

export interface TemplateCtx {
  items: QuestItemIndex
  catalog: (page: string) => QuestEntry | undefined
  /** lower-cased reward name -> page, over the quests in view (used only when the item has no data) */
  rewardPages: Map<string, string>
  /** what a quest's own steps hand the player (questPrereqPlace.ts `questGivenItems`), beside its page's Rewards list */
  gives?: (page: string) => readonly string[]
  /** one node for a step's several items (the "One step per source" switch); else one node per item (questYieldSplit.ts) */
  combine?: boolean
}

export const itemKey = (item: string): string => 'i:' + item.toLowerCase()
export const questKey = (page: string): string => 'q:' + page
/** Every quest's own root is keyed by its page, never by its reward (48 rewards are shared). */
export const rootKey = (page: string): string => 'r:' + page

/** A last combine read without what it makes was keyed by its step (Armor of Ro's forge line, until 2026-12-16): its ticks
 *  are the root's too. */
const namelessKey = (t: TNode): string[] => (t.stepId === undefined || (t.yields?.length ?? 0) < 2 ? [] : [`s:${t.page}:${t.stepId}`])

/** Marks a node as quest `q`'s root: keyed by page, carrying the rewards it ends in (`names`, all the page lists unless
 *  told: questFinalReward.ts). A combine was keyed by its item before it was a root: its ticks come along. */
export function markRoot(root: TNode, q: QuestEntry, names: readonly string[] = (q.rewards ?? []).map((r) => r.name)): TNode {
  if (root.kind === 'combine') root.alsoKeys = [...(root.alsoKeys ?? []), root.key, ...namelessKey(root)]
  root.key = rootKey(q.page)
  if (names.length) root.rewards = [...names]
  return root
}

/** `g:<faction>:<standing>`; a gate naming no faction is kept to its quest (`g:@<page>:<standing>`). */
export function gateKey(gate: QuestFactionGate, page: string): string {
  return gate.faction ? 'g:' + gate.faction + ':' + gate.standing : 'g:@' + page + ':' + gate.standing
}

export function gateNode(gate: QuestFactionGate, page: string): TNode {
  return { kind: 'gate', key: gateKey(gate, page), page, faction: gate.faction, standing: gate.standing, text: gate.text, ...gateFrom(gate, {}), kids: [] }
}

const FROM_RANK = { page: 1, npc: 2 } as const

type GateFrom = Pick<TNode, 'factionFrom' | 'factionNpc'>

/** Of two gates on one node, where its faction's name came from: the weaker source says it (an NPC's
 *  faction over the page's other line over the gate's own line), so a guess is never hidden by a merge. */
export function gateFrom(a: GateFrom, b: GateFrom): GateFrom {
  const rank = (g: GateFrom): number => (g.factionFrom === undefined ? 0 : FROM_RANK[g.factionFrom])
  const w = rank(b) > rank(a) ? b : a
  if (w.factionFrom === undefined) return {}
  return w.factionNpc === undefined ? { factionFrom: w.factionFrom } : { factionFrom: w.factionFrom, factionNpc: w.factionNpc }
}

/** What a gate node takes from a second gate of its key: the weaker name source, and the words of a line
 *  that names the faction itself over one that does not ("Warmly Faction Needed with Deepwater Knights"). */
export function gateMerged(a: GateFrom & Pick<TNode, 'text'>, b: GateFrom & Pick<TNode, 'text'>): GateFrom & Pick<TNode, 'text'> {
  const text = a.factionFrom !== undefined && b.factionFrom === undefined && b.text !== undefined ? b.text : a.text
  return { ...gateFrom(a, b), text }
}

export function coinNode(text: string, page: string): TNode {
  return { kind: 'coin', key: 'c:' + page + ':' + text, page, coin: text, kids: [] }
}

/**
 * The quest an item comes from when another quest's reward is its only way in. Never the quest itself,
 * and never a sibling page that hands out the same reward (the Become PvP pages pointed at each other).
 */
export function rewardQuestOf(item: string, page: string, ctx: TemplateCtx): string | undefined {
  const kinds = questItemKinds(ctx.items[item])
  if (!kinds.length) {
    const p = ctx.rewardPages.get(item.toLowerCase())
    return p && p !== page ? p : undefined
  }
  const info = ctx.items[item]
  if (kinds.length !== 1 || kinds[0] !== 'questReward') return undefined
  const from = info.sources.flatMap((s) => (s.kind === 'questReward' && s.from ? [s.from] : []))
  if (from.includes(page)) return undefined
  const own = new Set((ctx.catalog(page)?.rewards ?? []).map((r) => r.name.toLowerCase()))
  return from.find((p) => !(ctx.catalog(p)?.rewards ?? []).some((r) => own.has(r.name.toLowerCase())))
}

/** A leaf for an item: a collapsed quest node when another quest's reward is its only way in. */
export function leafNode(item: string, page: string, ctx: TemplateCtx): TNode {
  const q = rewardQuestOf(item, page, ctx)
  if (q) return { kind: 'quest', key: questKey(q), page, quest: q, item, kids: [] }
  return { kind: 'item', key: itemKey(item), page, item, kids: [] }
}

/** Link a kid; the same item asked for twice sums its counts (a gate or coin is one requirement). */
export function addEdge(parent: TNode, t: TNode, n = 1, sum = true): void {
  if (parent === t) return
  const old = parent.kids.find((e) => e.t.key === t.key)
  if (!old) parent.kids.push({ t, n })
  else if (boxGivesMore(old, t, n)) old.n = Math.max(old.n, n)
  else if (sum && t.kind !== 'gate' && t.kind !== 'coin') old.n += n
}

/**
 * A quest's box asked for another of its rewards: the one box gives them all, each edge saying what it takes (`items`),
 * as a step yielding several does, and the quest is done once (Shadow Knight Epic Quest hands Kurron Ni the Darkforge
 * Breastplate, Greaves and Helm: 2026-12-16, the box asked for five Breastplates and never named the other two).
 */
function boxGivesMore(old: TEdge, t: TNode, n: number): boolean {
  const [box, item] = [old.t, t.item]
  if (t.kind !== 'quest' || n === 0 || item === undefined || box.item === undefined || itemKey(item) === itemKey(box.item)) return false
  const had = (old.items ??= [{ item: box.item, count: old.n }])
  if (had.some((g) => itemKey(g.item) === itemKey(item))) return false
  had.push({ item, count: n })
  addBoxItems(box, t)
  return true
}

/** What box `t` of the same quest gives joins `box`'s. */
export function addBoxItems(box: TNode, t: TNode): void {
  const out = new Map([...boxItems(box), ...boxItems(t)].reverse().map((i) => [itemKey(i), i]))
  if (out.size > 1) box.yields = [...out.values()].reverse()
}

const boxItems = (t: TNode): string[] => t.yields ?? (t.item === undefined ? [] : [t.item])

/** Every item a tree names (its nodes' items, every item a step yields, and the rewards its quest nodes stand for). */
export function questTreeItems(root: TNode): Set<string> {
  const out = new Set<string>()
  const seen = new Set<TNode>()
  const walk = (t: TNode): void => {
    if (seen.has(t)) return
    seen.add(t)
    if (t.item) out.add(t.item.toLowerCase())
    // a kill dropping Miragul's Robe AND Head is the source of both: the Head is no hand-in the tree lacks
    for (const y of t.yields ?? []) out.add(y.toLowerCase())
    for (const e of t.kids) walk(e.t)
  }
  walk(root)
  return out
}

/** Quest-wide kids every root carries: the infobox gates, the page's coin. The quests to do first are placed where what
 *  they give is used (questPrereqPlace.ts). */
export function addQuestExtras(root: TNode, q: QuestEntry, detail: QuestDetail | undefined): void {
  for (const g of detail?.factionGates ?? []) addEdge(root, gateNode(g, q.page))
  const coinOnStep = detail?.steps?.some((s) => s.coin) ?? false
  if (q.coin && !coinOnStep) addEdge(root, coinNode(q.coin, q.page))
}

/** The giver an NPC line names: the first one, its parenthesised position stripped ("Groflah Steadirt (-211, -884)"). */
export function giverName(giver: string | undefined): string | undefined {
  const first = giver?.replace(/\s*\([^)]*\)/g, '').split(/,\s*|\s+or\s+/)[0]?.trim()
  return first === undefined || first === '' ? undefined : first
}

/** What the no-step hand-in takes: the page's hand-ins, else the catalog's items less the ones the page only mentions.
 *  The quest review's bar (scripts/sources/questReviewCompare.ts) reads it too: a reading the fallback already draws needs no override. */
export function sparseGives(q: Pick<QuestEntry, 'requiredItems'>, detail: Pick<QuestDetail, 'handIns' | 'mentioned'> | undefined): QuestItemNeed[] {
  const mentioned = new Set((detail?.mentioned ?? []).map((m) => m.toLowerCase()))
  const listed = (q.requiredItems ?? []).filter((item) => !mentioned.has(item.toLowerCase()))
  return detail?.handIns ?? listed.map((item) => ({ item }))
}

/** With no steps: a hand-in to the giver yielding the first reward, kids = the hand-ins (else the item list). */
export function sparseTemplate(q: QuestEntry, detail: QuestDetail | undefined, ctx: TemplateCtx): TNode {
  const reward = q.rewards?.[0]?.name
  const gives = sparseGives(q, detail)
  const root: TNode = {
    kind: 'hand',
    key: rootKey(q.page),
    page: q.page,
    item: reward,
    npc: giverName(q.giver),
    gives,
    sparse: true,
    kids: []
  }
  for (const g of gives) addEdge(root, leafNode(g.item, q.page, ctx), g.count ?? 1)
  addQuestExtras(root, q, detail)
  return markRoot(root, q)
}

const HOW: Partial<Record<QuestStep['kind'], QuestNodeHow>> = { buy: 'Buy', loot: 'Loot', kill: 'Loot' }

/** The node kind a step draws as; null = a step whose `needs` feed forward and that has no node itself. */
export function stepNodeKind(s: QuestStep): QuestNodeKind | null {
  if (s.kind === 'craft') return 'combine'
  if (s.kind === 'kill') return 'kill'
  if (consumes(s)) return 'hand'
  if (s.kind === 'talk') return 'talk'
  if (s.receives?.length) return 'item'
  if (s.gate && s.kind === 'faction') return 'gate'
  if (s.needs?.length) return null
  return 'other'
}

/** A step that takes items in: a hand-in, a combine, or any step that gives something. */
export function consumes(s: QuestStep): boolean {
  return !!s.gives?.length || s.kind === 'give' || s.kind === 'craft'
}

/** The leaf metadata a "get / buy / loot X" step lends to item X (zone, how, from). */
export function leafMetaFrom(s: QuestStep): Pick<TNode, 'zone' | 'how' | 'from'> {
  return { zone: s.zone, how: HOW[s.kind], from: s.npc }
}

/** The step's faction changes, danger (plan D20), quiet note, its part's own era and a derived last step's mark, only when
 *  stated (questStepTree.ts; moved here at that file's line ceiling). */
export function stepMarks(s: QuestStep): Pick<TNode, 'factions' | 'warn' | 'note' | 'era' | 'end'> {
  return {
    ...(s.factions !== undefined && s.factions.length > 0 ? { factions: s.factions } : {}),
    ...(s.warn !== undefined && s.warn !== '' ? { warn: s.warn } : {}),
    ...(s.note !== undefined && s.note !== '' ? { note: s.note } : {}),
    ...(s.era !== undefined && s.era !== '' ? { era: s.era } : {}),
    ...(s.end === undefined ? {} : { end: s.end })
  }
}

/** A graph node's copy of the step's quiet note, its part's era, its any-order group and a derived last step's mark, only when set. */
export function stepMarkFields(t: TNode): Pick<TNode, 'note' | 'era' | 'group' | 'end'> {
  return {
    ...(t.note === undefined ? {} : { note: t.note }),
    ...(t.era === undefined ? {} : { era: t.era }),
    ...(t.group === undefined ? {} : { group: t.group }),
    ...(t.end === undefined ? {} : { end: t.end })
  }
}
