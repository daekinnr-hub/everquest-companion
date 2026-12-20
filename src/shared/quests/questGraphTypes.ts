// shared/quests/questGraphTypes.ts — the Quests graph's output shapes (one DAG for a quest or a plan).
// Types only; the builder is questGraph.ts, the geometry questLayout.ts.

import type { QuestEntry } from '../types'
import type { QuestKillSources } from './questKillSources'
import type { QuestAway, QuestAwayPlace } from './questAway'
import type { QuestEarlier } from './questEarlier'
import type { QuestTakes } from './questWaitTime'
import type {
  QuestCon,
  QuestDetailIndex,
  QuestEndMark,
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
export type QuestNodeWhy = 'tick' | 'handIn' | 'read' | 'talk' | 'held' | 'standing' | 'parent' | 'kids' | 'kill' | 'corpse' | 'loot' | 'received'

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
  /** a hail step (the node's `hails`): the NPCs the log shows hailed, in the step's spelling; done when every one of
   *  `talkTo` is, else "1 of 2 hailed" (questTalk.ts, owner 2026-12-08) */
  talked?: readonly string[]
  /** a hail step: every NPC it names */
  talkTo?: readonly string[]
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
  /** held at the need, but the quest was started over and the log shows no copy received since: possession does not
   *  count (questState.ts `heldSinceStart`, owner 2026-12-18) */
  heldBeforeRestart?: true
}

/** How a leaf item is got where the node's zone came from. */
export type QuestNodeHow = 'Loot' | 'Buy'

/** Another way to the item a step gives, not drawn (questOtherWays.ts, owner 2026-12-16). */
export interface QuestOtherWay {
  /** its step's key in the whole graph (`QuestGraph.full`) */
  key: string
  /** "Alternative: kill Brother Zephyl or Brother Qwinn", "Alternative: give Small Lantern to Jyle Windshot (1 of 2 steps
   *  done)": the hover of the step's "Show alternative option" */
  words: string
  /** "lowers Wolves of the North by 200", "faction hit unknown, /con first" */
  loss?: string
  /** tick keys: the pick that shows this way, and the picks it takes back */
  pick: { set: string[]; clear: string[] }
}

/** A step whose item the page offers another way to: this way is shown, the others are on its box. */
export interface QuestNodeWays {
  item: string
  /** one kill or loot in place of this many quest steps */
  replaces?: number
  /** this way's own faction loss, in words (a kill) */
  loss?: string
  /** the ways not shown, starting after this one in the page's order: the first is the next a press shows */
  others: QuestOtherWay[]
}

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
  /** held, but not on you: where it is (questAway.ts; owner 2026-12-08, "It's not in my hand it's in my bank") */
  away?: QuestAwayPlace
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
  /** a quest root: the rewards the quest ends in (questFinalReward.ts), the first is its name line ("+N more" for the rest) */
  rewards?: string[]
  /** the quests this step, with the steps under it, is the whole of: the page writes them out, so they have no box of
   *  their own here (questPrereqPlace.ts); the step names and links them */
  folds?: string[]
  /** the quicker way the page offers beside written steps, "Or kill X" (questShortcut.ts) */
  shortcut?: boolean
  /** one of a run of kills of which the step with this id asks one (questOneOf.ts) */
  oneOf?: string
  /** the page offers another way to its item: the words and the switch (questOtherWays.ts) */
  ways?: QuestNodeWays
  /** a planned quest's last step that only serves a way not shown: the quest it is optional for, and what is done instead */
  optionalFor?: { page: string; instead: string }
  /** page lines folded into this step ("Note: ...", "Go to X in Y"): shown in the panel, never as nodes */
  notes?: string[]
  /** every item the step yields, when it yields more than one (a kill dropping two) */
  yields?: string[]
  /** held count of each of `yields`, parallel to it */
  yieldsHave?: number[]
  /** how many of each of `yields` the steps taking them use up (one run of the step may give several: a Pick and two
   *  Dwarven Ales in one buy), set where it is not `need` (questYieldSplit.ts `questYieldsAsked`) */
  yieldsNeed?: number[]
  /** a quest ending in a swap: the other form of this step's item, all held together (questSwap.ts) */
  swapWith?: string[]
  /** held count of each of `swapWith`, parallel to it */
  swapHave?: number[]
  /** combined mode ("One step per source"): the keys of the item nodes split mode draws apart; their ticks are this
   *  node's too, read as all of them and written to each (questYieldSplit.ts, questProgressStore.ts `nodeTickOf`) */
  tickWith?: string[]
  /** split mode: an item's own node, cut from the step node with this key (questYieldSplit.ts) */
  splitOf?: string
  /** split mode: the step node whose items were drawn apart, those nodes' keys (questYieldSplit.ts) */
  splitInto?: string[]
  /** a kill yielding one item: the mobs that drop it, the page's own first, capped (questKillSources.ts) */
  sources?: QuestKillSources
  /** the raid targets the step fights, by the wiki's Raid Encounters category (questRaidMark.ts; owner Q50, 2026-12-08) */
  raid?: string[]
  /** the standing changes the step causes (plan D20): marks via questMarks.ts; a catalog hit this
   *  player's log tied to the step is added with `from: 'log'` (questLogHits.ts) */
  factions?: QuestNodeFaction[]
  /** a danger the page states for the step, in the page's words (plan D20) */
  warn?: string
  /** a plain tip the page states for the step, no danger (`QuestStep.note`): said quietly, never marked */
  note?: string
  /** the era the page tags the step's part with (`QuestStep.era`): marked out of era by questStepEra.ts when today's era
   *  has not reached it; never hidden */
  era?: string
  /** a trial's derived "Currently Unknown" last step (`QuestStep.end`): closed only by a tick or the log's receipt of
   *  `reward` after `after` (questState.ts `endVerdict`) */
  end?: QuestEndMark
  /** the page numbers this step with others of its quest that can be done in any order (`QuestStep.group`) */
  group?: number
  /** the NPCs this step says it spawns that a step of its quest names ("to spawn Miragul", questSpawn.ts) */
  spawns?: string[]
  /** keys of the steps that spawn this step's NPC: it is not ready until they are done (questSpawn.ts) */
  spawnedBy?: string[]
  /** a talk that starts sub-quests (questSubQuest.ts `startedSubQuests`): their pages; it is heard when each one's
   *  start talk is (questTalk.ts) */
  starts?: string[]
  /** a talk with no words to say that only says to hail or talk to NPCs ("Hail Kargek Redblade and Wenden Blackhammer
   *  in East Freeport"): every NPC it names, the step's own first; it is done once the log shows each one hailed, or
   *  answering the player (questTalk.ts `questHailNpcs`, owner 2026-12-08) */
  hails?: string[]
  /** a talk whose line gives no words: the walkthrough's `You say` lines to its NPC, in page order, each copyable as
   *  /say (questSayChain.ts, owner 2026-12-08: the Shaman Epic's lesser spirit). Display only: `say` stays the step's. */
  sayChain?: string[]
  /** a hand-in's follow-up talk (its own step right after the hand-in, questSayChain.ts `questStepsWithAfterGives`,
   *  owner 2026-12-08: Bondl Felligan's "You can buy booze."): the walkthrough's short lead-in between the hand-in and
   *  the say ("Wait for him to move and follow him out of the sewers. ..."), shown as visible text */
  afterLead?: string
  /** the walkthrough's WARNING / NOTE / DO NOT sentences nearest after this step's NPC or action in page order
   *  (questPageWarns.ts, owner 2026-12-08: he left Ooglyn's wait spot because no step said not to). Shown visibly. */
  pageWarns?: string[]
  /** the first talk of a timed run (the Shaman Epic's Test of Patience): the walkthrough's minutes for the whole run and
   *  its steps, the starting hand-in first; shown as "WARNING: This step takes about ..." (questWaitTime.ts) */
  waitRun?: QuestTakes
  /** what the owner saw in his own log on this step, with where (questPageWarns.ts `questAddObserved`; kept until the wiki says it) */
  observed?: { note: string; source: string }[]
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
  /** how many of `need` the steps not done yet still ask for, when some are done (questGraphNeeds.ts); absent: all of it */
  needLeft?: number
  /** the player unticked it: never read as held, for any step */
  undone?: true
  /** one of two or more steps a hand-in takes the SAME item from (Monk Epic Quest: A Metal Pipe from an iksar betrayer
   *  and from a drolvarg pawbuster, two pipes): the hand-in's whole count of it. The held count cannot tell the copies
   *  apart, so each such step reads held only once this many are held (`questHeldNeed`) */
  sameItemNeed?: number
  /** held count of the item (items and producers), from evidence */
  have: number
  /** the one zone a bubble or a group header names; absent when no one zone is the step's (questZone.ts) */
  zone?: string
  /** every zone the step can be done in, when there are several (or one known of more), `zone` first */
  zones?: string[]
  /** the data names more places than `zones` lists */
  zonesMore?: true
  /** the item's other sources, beside the one the step names, are in these zones */
  otherZones?: string[]
  how?: QuestNodeHow
  from?: string
  /** quest pages this node serves (its own and every ancestor's), in the order the quests were given */
  qs: string[]
  /** quest pages whose own steps carry it */
  own: string[]
  /**
   * The tick keys (`<page>|<key>`) of the nodes this one took in: a quest's box and the item it gives, one node now
   * (questPrereqPlace.ts), and in a plan what this quest's root stands in for (a planned quest merges inline). Read and
   * written with the node's own ticks.
   */
  alsoTicks?: string[]
  /** tick keys of this node's own key that belong to another step (a page that named another mob's item the same) */
  notTicks?: string[]
  /** parents whose edge reached this node through a stand-in (a planned quest's root), with the page whose step it
   *  was: one page's stand-in edges ask for one completion between them */
  mergedParents?: { parent: string; page: string; via: 'quest' | 'hand' }[]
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
  /** held, but some of the copies the step needs are not on you: in the bank, the hoard, the collection (questAway.ts) */
  away?: QuestAway
  /** a ready step one of whose inputs is held but not on you: where to get it first ("Get from bank first") */
  fetch?: QuestAwayPlace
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
  /** the rewards each quest ends in, by page: what its last step (or each piece of a set) gives (questFinalReward.ts) */
  questFinals: Record<string, string[]>
  /** the quests (pages) that are a list of options: done when any root is, a shared leaf asked the most one root asks */
  questOptions?: string[]
  /** a quest page: the unfinished quests before it, shut and open ("Expand earlier quests", questEarlier.ts) */
  earlier?: QuestEarlier
  maxDepth: number
  /** true when any quest in view was built from its item list only */
  sparse: boolean
  sparseQuests: string[]
  /**
   * Tick keys (`<page>|<ingredient key>`) of the ingredients under every crafted node's recipe, at any
   * depth: a tick made while a recipe was open is no Old step once it is folded.
   */
  recipeTicks?: ReadonlySet<string>
  /** every way and every optional step, when this graph leaves some out (questGraphTrim.ts) */
  full?: QuestGraph
  /** how many steps the "Optional steps" switch brings, drawn or not: those the page calls optional and those of every
   *  way to an item not shown; both are "optional" to the player (owner 2026-12-18) */
  optionalSteps?: number
  /** planned quests that only serve a way not shown, by page (`QuestGraphNode.optionalFor`) */
  optionalQuests?: Record<string, { page: string; instead: string }>
  /** steps yielding several items that the "One step per source" switch draws as one node or one per item */
  combinable: number
}

export interface QuestGraphOptions {
  /** nested sub-quest / recipe expansions allowed below a quest (default 3) */
  depthLimit?: number
  /** most kids one node shows (questGraph.ts DEFAULT_FAN_OUT) */
  fanOut?: number
  /** the held / hand-in key for an item name; pass the renderer's `itemCountKey` (the default matches it) */
  countKey?: (name: string) => string
  /** one node for a step's several items (the "One step per source" switch, owner 2026-12-06); default one per item */
  combineYields?: boolean
  /** the "Optional steps" switch (owner 2026-12-16): draw the steps the page calls optional, and every way to an item
   *  (owner 2026-12-18, the Warrior Epic: "maybe i want to do all the old way"), counted as `optionalSteps` */
  optionalSteps?: boolean
  /** every way to an item and every optional step at once: the graph nothing is left out of */
  everyWay?: boolean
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
  /** the factions the player marked don't care: a loss on one never moves the way shown (questOtherWays.ts) */
  ignored?: ReadonlySet<string>
  options?: QuestGraphOptions
}
