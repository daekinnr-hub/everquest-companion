// shared/quests/questGraphTypes.ts — the Quests graph's output shapes (one DAG for a quest or a plan).
// Types only; the builder is questGraph.ts, the geometry questLayout.ts.

import type { QuestEntry } from '../types'
import type { QuestKillSources } from './questKillSources'
import type {
  QuestCon,
  QuestDetailIndex,
  QuestEvidence,
  QuestItemNeed,
  QuestItemIndex,
  QuestNpcIndex,
  QuestLogFaction,
  QuestProgressState,
  QuestStepFaction
} from './types'

/** hand = give to an NPC, kill, item = get it, gate = a faction standing, quest = a sub-quest, coin, combine;
 *  talk / other = a step with no item. */
export type QuestNodeKind = 'hand' | 'kill' | 'item' | 'gate' | 'quest' | 'coin' | 'combine' | 'talk' | 'other'

export type QuestNodeState = 'done' | 'held' | 'met' | 'ready' | 'todo'

/** Why a node is not todo: a tick, a logged hand-in, a held count, a standing, a done parent, or (ready) its kids. */
export type QuestNodeWhy = 'tick' | 'handIn' | 'read' | 'talk' | 'held' | 'standing' | 'parent' | 'kids' | 'kill' | 'corpse' | 'loot'

/** A step's standing change on a graph node: the data's (`QuestStepFaction`), or `from: 'log'` for a
 *  catalog hit this player's logged hand-in tied to the step (questLogHits.ts). */
export type QuestNodeFaction = Omit<QuestStepFaction, 'from'> & { from?: QuestStepFaction['from'] | 'log' }

/** The "From your log" line behind a state. */
export interface QuestNodeEvidence {
  ts?: number
  npc?: string
  /** a loot's mob, or 'inventory' / 'loot' for a held count, or 'faction' for a standing, or 'you' / 'pet' for a kill's blow */
  source?: string
  zone?: string
  count?: number
  standing?: string
  /** a held parent's item that covers this step (source 'held'); a kill's: the item looted from the corpse; a read
   *  step's item (why 'read'); a kill for its loot (why 'loot'): the drops held, "X and Y" (a trigger kill's: with the
   *  NPC it spawns that drops them in `npc`, and how many in `count`) */
  item?: string
  /** a talk (why 'talk'): what the NPC said back, its line in the log (questTalk.ts) */
  reply?: string
  /** a hand-in: the faction lines its trade printed (turnins.rs `factions`) */
  factions?: readonly QuestLogFaction[]
  /** a gate: the export's raw points (the word in `standing` is an estimate from them, source 'faction') */
  points?: number
  /** a gate: the player's newest /con of the NPC the gate is for (set only when it decided the state, source 'con') */
  con?: QuestCon
  /** a gate: a /con of its NPC set aside, taken before the log last showed the faction move (questFactionCon.ts) */
  oldCon?: QuestCon
  /** a kill for an item, still to do: the log's kill ('kill': `source` says you or pet) or corpse loot ('corpse') that
   *  was seen without the item (questState.ts `questKillWants`, owner 2026-12-06) */
  killedBy?: 'kill' | 'corpse'
  /** a kill for an item, still to do: the items it is for, not yet had, "X and Y" */
  wants?: string
}

/** How a leaf item is got where the node's zone came from. */
export type QuestNodeHow = 'Loot' | 'Buy'

/** Kids left out of a node: past the depth limit (sub-quest / recipe recursion) or the fan-out cap. */
export interface QuestNodeMore {
  reason: 'depth' | 'fanOut'
  /** how many kids were cut (0 when a depth cut stopped an expansion before its kids were known) */
  hidden: number
}

/** One thing a step takes (its coin, or an item it hands over), done when that thing's step is finished. */
export interface QuestNodeInput {
  key: string
  /** "1000 platinum", "Torn Papers ×2" */
  label: string
  done: boolean
}

export interface QuestGraphNode {
  key: string
  kind: QuestNodeKind
  /** the item the node yields (hand / kill / combine / talk) or is (item); the reward a quest node gives */
  item?: string
  npc?: string
  /** quest node: the sub-quest's page */
  quest?: string
  faction?: string
  standing?: string
  /** a gate whose line names no faction, named by the pack: 'page' (the page names this faction for
   *  its turn-ins) or 'npc' (`factionNpc`'s primary faction). Merged gates keep the weaker source. */
  factionFrom?: 'page' | 'npc'
  factionNpc?: string
  coin?: string
  container?: string
  say?: string
  /** the step's own line, when the node came from a step */
  text?: string
  /** what the step hands over (a hand node); its other kids are things to do first, not hand-ins */
  gives?: QuestItemNeed[]
  /** a quest root: the quest's reward names, the first is its name line ("+N more" for the rest) */
  rewards?: string[]
  /** page lines folded into this step ("Note: ...", "Go to X in Y"): shown in the panel, never as nodes */
  notes?: string[]
  /** every item the step yields, when it yields more than one (a kill dropping two) */
  yields?: string[]
  /** held count of each of `yields`, parallel to it */
  yieldsHave?: number[]
  /** combined mode ("One step per source"): the keys of the item nodes split mode draws apart; their ticks are this
   *  node's too, read as all of them and written to each (questYieldSplit.ts, questProgressStore.ts `nodeTickOf`) */
  tickWith?: string[]
  /** split mode: an item's own node, cut from the step node with this key (questYieldSplit.ts) */
  splitOf?: string
  /** split mode: the step node whose items were drawn apart, those nodes' keys (questYieldSplit.ts) */
  splitInto?: string[]
  /** a kill yielding one item: the mobs that drop it, the page's own first, capped (questKillSources.ts) */
  sources?: QuestKillSources
  /** the standing changes the step causes (plan D20): marks via questMarks.ts; a catalog hit this
   *  player's log tied to the step is added with `from: 'log'` (questLogHits.ts) */
  factions?: QuestNodeFaction[]
  /** a danger the page states for the step, in the page's words (plan D20) */
  warn?: string
  /** a plain tip the page states for the step, no danger (`QuestStep.note`): said quietly, never marked */
  note?: string
  /** the page numbers this step with others of its quest that can be done in any order (`QuestStep.group`) */
  group?: number
  /** the NPCs this step says it spawns that a step of its quest names ("to spawn Miragul", questSpawn.ts) */
  spawns?: string[]
  /** keys of the steps that spawn this step's NPC: it is not ready until they are done (questSpawn.ts) */
  spawnedBy?: string[]
  /** a talk that starts sub-quests (questSubQuest.ts `startedSubQuests`): their pages; it is heard when each one's
   *  start talk is (questTalk.ts) */
  starts?: string[]
  /** the quest step this node was built from (page + id), for the side card */
  step?: { page: string; id: string }
  optional?: boolean
  state: QuestNodeState
  why?: QuestNodeWhy
  evidence?: QuestNodeEvidence
  /** 0 = a root; longest path from a root */
  depth: number
  /** maxDepth - depth: 0 is the leftmost column (do first) */
  col: number
  /** summed over every parent edge (SoulFire x2 in a plan of Fiery Avenger + Torrid Corruptor) */
  need: number
  /** held count of the item (items and producers), from evidence */
  have: number
  zone?: string
  how?: QuestNodeHow
  from?: string
  /** quest pages this node serves (its own and every ancestor's), in the order the quests were given */
  qs: string[]
  /** quest pages whose own steps carry it */
  own: string[]
  /**
   * In a plan, the tick keys (`<page>|q:<quest>`) of the sub-quest nodes this quest's root replaced
   * (a planned quest merges inline): read and written with the node's own ticks.
   */
  alsoTicks?: string[]
  kids: string[]
  /** how many of each kid this node takes, parallel to `kids` (Drom's Champagne x4) */
  kidCounts: number[]
  parents: string[]
  /** kids still todo (ready kids do not count) */
  missing: number
  more?: QuestNodeMore
  /** a quest node or a crafted item that can expand in place */
  expandable: boolean
  /** expanded now (`open[key]`) */
  open: boolean
  /** built from the page's item list only (no steps) */
  sparse?: boolean
  /** the three display lines: kind line, the name line, the place line */
  lines: [string, string, string]
  /** the hover's words for a get step's source when other mobs or merchants have it too: "Dropped by X and 123 other
   *  mobs" (the node's own line says "X · 123 more"; owner 2026-12-06 read "+123" as 123 looted) */
  sourceWords?: string
  /** the list view's verb line ("Give Note + Testimony to Brother Hayle") */
  verb: string
  /** a step taking two or more things: each of them, from the FULL graph (questTakes.ts); Hide complete
   *  hides a finished input, never this list */
  takes?: QuestNodeInput[]
}

export interface QuestGraph {
  /** parents first (a topological order from the roots) */
  nodes: QuestGraphNode[]
  byKey: Map<string, QuestGraphNode>
  roots: string[]
  /** each quest's own root node key, by page */
  questRoots: Record<string, string>
  /** every root of each quest (an armour set has one per piece; the first is `questRoots`) */
  questRootKeys: Record<string, string[]>
  maxDepth: number
  /** true when any quest in view was built from its item list only */
  sparse: boolean
  sparseQuests: string[]
  /**
   * Tick keys (`<page>|<ingredient key>`) of the ingredients under every crafted node's recipe, at any
   * depth: a tick made while a recipe was open is no Old step once it is folded.
   */
  recipeTicks?: ReadonlySet<string>
  /** steps yielding several items that the "One step per source" switch draws as one node or one per item */
  combinable: number
}

export interface QuestGraphOptions {
  /** nested sub-quest / recipe expansions allowed below a quest (default 3) */
  depthLimit?: number
  /** most kids one node shows (default 16) */
  fanOut?: number
  /** the held / hand-in key for an item name; pass the renderer's `itemCountKey` (the default matches it) */
  countKey?: (name: string) => string
  /** one node for a step's several items (the "One step per source" switch, owner 2026-12-06); default one per item */
  combineYields?: boolean
}

export interface QuestGraphInput {
  /** the quests in view: one for a quest page, the plan's quests for the plan */
  quests: readonly QuestEntry[]
  /** any catalog quest by page (sub-quests the graph opens) */
  catalog: (page: string) => QuestEntry | undefined
  details: QuestDetailIndex
  items: QuestItemIndex
  npcs: QuestNpcIndex
  /** node key -> expanded (sub-quests, recipes) */
  open?: Record<string, boolean>
  /** quest pages in the plan: a sub-quest node for one of them merges inline */
  inPlan?: ReadonlySet<string>
  progress?: QuestProgressState
  evidence?: QuestEvidence
  options?: QuestGraphOptions
}
