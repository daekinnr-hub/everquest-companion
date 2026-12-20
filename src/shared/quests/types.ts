// shared/quests/types.ts — the Quests tab's data contract (plan: docs/community/plans/2026-12-01-quests.md).
//
// Three renderer data files hold what the tab shows beyond `QuestEntry` (quests.json is an engine
// input and keeps its shape): questDetails.json, questItems.json, questNpcs.json under
// `src/renderer/src/data/eqlegends/`. All three are built offline from the committed wiki caches
// (`scripts/build-quest-pack.mts`, zero wiki requests) and are read only by the Quests tab.
//
// Types only: no value import, so the node runner, main and the renderer can all load it.

import type { ConsiderFaction } from '../considerFaction'
import type { QuestReadRow } from '../questReads'
import type { NpcTalkRow } from '../npcTalk'
import type { HailRow } from '../hails'
import type { WhereIndex } from '../outputs/heldWhere'
import type { DropWitness } from '../itemSources'

/** A position as the wiki writes it, in the game's `/loc` order (y, x). */
export interface QuestLoc {
  y: number
  x: number
  z?: number
}

/** Where a set of steps came from; the screen says so (plan D6). */
export type QuestStepsFrom =
  /** the page's own `{{CheckboxList}}` / Checklist section */
  | 'checklist'
  /** rule-read from the walkthrough (numbered lists, `;Heading` parts, hand-in sentences) */
  | 'walkthrough'
  /** an AI reading of the page at `pageRev` (plan Q4); never shown against a newer revision */
  | 'ai'
  /** a hand-written override (plan D15), keyed to `reviewRev` like an AI one */
  | 'owner'
  /** read from the player's own game log at data-build time (plan D17) */
  | 'log'

export type QuestStepKind =
  | 'talk' // say something to an NPC
  | 'give' // hand items (or coin) to an NPC
  | 'kill' // kill a named mob (usually to loot `receives`)
  | 'loot' // loot or pick up from a place, no named mob
  | 'get' // obtain an item any way (the page says only "obtain X")
  | 'buy'
  | 'craft' // a combine
  | 'faction' // reach a standing
  | 'travel'
  | 'other'

export interface QuestItemNeed {
  item: string
  /** absent means 1 */
  count?: number
}

/** A standing a step or the whole quest requires, in the game's words. */
export interface QuestFactionGate {
  /** absent when the page names no faction ("requires Amiable") */
  faction?: string
  /** Ally, Warmly, Kindly, Amiable, Indifferent, Apprehensive, Dubious, Threatening, Scowls */
  standing: string
  /** the page's own words for the requirement */
  text: string
  /** the line names no faction and the pack named it (scripts/sources/questGateFaction.ts): 'page' the
   *  same page names this one faction for a required standing; 'npc' the primary faction of `factionNpc` */
  factionFrom?: 'page' | 'npc'
  /** the NPC whose faction it is, with `factionFrom: 'npc'` */
  factionNpc?: string
}

/** A standing change one step causes (plan D20): a hand-in's receipt line, or the hit for killing the step's mob. */
export interface QuestStepFaction {
  /** the faction as the page (or the mob's page) names it */
  faction: string
  /** raised (true) or lowered */
  up: boolean
  /** the signed change, only when stated */
  amount?: number
  /** absent: the quest page states it at this step; 'mob': it comes from the killed mob's own data */
  from?: 'mob'
}

/** One thing to do. Flat on purpose: the graph links a step that `receives` X to the step that `gives` X. */
export interface QuestStep {
  /** stable across page edits that only reorder: a short hash of `part` + normalized `text` */
  id: string
  /** the checklist's top level or the walkthrough's `;Heading` ("The Hilt") */
  part?: string
  /** position on the page, 0-based */
  order: number
  /** steps sharing a number can be done in any order; absent when the page does not say */
  group?: number
  optional?: boolean
  kind: QuestStepKind
  /** the page's line, markup stripped */
  text: string
  /** the NPC handed to, spoken to or killed (the wiki page title form) */
  npc?: string
  zone?: string
  loc?: QuestLoc
  /** items handed over at this step */
  gives?: QuestItemNeed[]
  /** items this step yields ("to receive", "to loot") */
  receives?: string[]
  /** items the step tells the player to obtain, with no hand-in ("Obtain Cloth Shirt") */
  needs?: QuestItemNeed[]
  /** items to have with you for this step and keep, which no step of the quest takes ("You'll need your Key to Charasis"):
   *  scripts/sources/questStatedCounts.ts rule f */
  carry?: string[]
  gate?: QuestFactionGate
  /** standing changes this step causes (plan D20). A change the page states for the quest but ties
   *  to no step stays on `QuestEntry.factions` only, and the screen says "at some step". */
  factions?: QuestStepFaction[]
  /** a danger the page states for this step, in a few of the page's own words ("kills anyone in
   *  wolf form"); never advice, never a guess (plan D20). Only what can hurt the player: an attack,
   *  items lost, a turn-in that fails, becoming attackable, an enemy spawned
   *  (scripts/sources/questWarnTriage.ts) */
  warn?: string
  /** a plain tip the page states for this step that is no danger ("Duggin Scumber is a fast runner.",
   *  "large Qeynos faction hits"), or a fact an AI reading took out of the page's story ("inside the Lion's
   *  Mane", "at night only"): shown quietly, never with the danger mark */
  note?: string
  /** what to say at this step, without quotes */
  say?: string
  /** a coin cost stated in the step, as words ("50 platinum") */
  coin?: string
  /** a container the combine happens in, for `craft` */
  container?: string
  /** a line with nothing to link: something the player does (`action`), a caution or tip (`advice`,
   *  shown as a step's quiet note, never a step), or only the page's story (`story`: no step, no note).
   *  Stated only by an AI reading (plan Q4); absent, the app's rules decide (questStepRole.ts). Outside
   *  `rulesHash`, like `note`. */
  role?: 'action' | 'advice' | 'story'
  /** the era token of the page part the step is in, when the page tags that part with its own era (`{{Velious Era
   *  Inline}}` under Monk Shackle Quests' Steel heading: `Velious`), the banner's spelling; read at today's era by
   *  questStepEra.ts (scripts/sources/questPartEra.ts). Outside `rulesHash`, like `note`. */
  era?: string
  /** the quest's end: drawn after every other step, its root (questStepTree.ts `pickRoots`). Only a step the loader
   *  derives carries it (a Trial of Cabilis's "Currently Unknown", questTrials.ts); never in the pack. */
  end?: QuestEndMark
}

/** A derived last step's mark (questTrials.ts): the reward it ends in. The step is done only by a tick or by the log
 *  showing the reward received after the quest's last Start over (questState.ts `endVerdict`, owner 2026-12-18:
 *  "possession doesn't mean their current quest adventure is complete always"). */
export interface QuestEndMark {
  reward: string
}

/** One exchange of the start conversation. */
export interface QuestSayLine {
  /** the NPC spoken to, when the page names one before the line */
  npc?: string
  /** the player's words, without quotes */
  say: string
  /** the NPC's reply, markup stripped, cut to one or two sentences */
  reply?: string
  /** a line said after a hand-in: the walkthrough's hand-in line between it and the say line before it, markup
   *  stripped (`Give Bondl the "Tiny Gem".`; scripts/sources/questSay.ts) */
  gave?: string
  /** with `gave`: the short bold instruction lines between the hand-in and this line, in order (`Next, wait for him to
   *  move and follow him out of the sewers. There he will stop and speak to you.`) */
  lead?: string[]
  /** with `gave`: the first plain-prose instruction after the hand-in, its first sentences (`Follow Ooglyn. She will swim
   *  past a ruined boat ... at location -1600, +4200. If you accidentally lose her, just go to the location.`) */
  go?: string
  /** the walkthrough's WARNING / NOTE / DO NOT sentences that belong to this line's step (nearest after it in page order,
   *  or after the hand-in before it; questPageWarns.ts) */
  warn?: string[]
  /** with `gave`: the warnings after a part's heading and before the hand-in line: the hand-in step's */
  giveWarn?: string[]
  /** what places each warning, in `warn` then `giveWarn` order ('' for none): the hand-in line it follows (or, after a
   *  part's heading, the one it comes before), else its own paragraph (`You receive a booklet ... (NOTE: ...)`);
   *  questPageWarns.ts reads the item or NPC it names */
  near?: string[]
  /** the walkthrough's timed waits before this line (`Three minutes after Srafen appears, Dillon the Drowned will
   *  appear.`): a talk split there is a new step, and they sum to the run's time (questWaitTime.ts) */
  wait?: string[]
  /** timed waits before this line where an NPC leaves asking you along (`3 minutes after Srafen speaks, he will say this
   *  and depart.`): a "DON'T follow" on the step before */
  left?: string[]
  /** the NPC a repeat "Hail" just before this line greeted (the parser keeps that line once, so it is not here) */
  greet?: string
}

/** Everything the tab shows for one quest page beyond its `QuestEntry`. Every field optional. */
/** What the owner saw in his own log, on the step it is about (scripts/sources/quest-observations/, questPageWarns.ts `questAddObserved`):
 *  kept through wiki updates until the wiki page says it. */
export interface QuestObservation {
  /** the step, stable across wiki edits: its NPC, and its kind and item when the NPC has several steps */
  step: { npc: string; kind?: string; item?: string }
  /** what to show on the step (`On EQL, answer "no" to "are you an illusion?"`) */
  note?: string
  /** a measured time for the step's timed run, minutes */
  minutes?: number
  /** where it was seen (`owner log 2026-12-08 20:13:57-21:12:44`) */
  source: string
}

export interface QuestDetail {
  /** the wiki's page id: the stable key for stored progress (a page rename keeps it) */
  pageId?: number
  /** wiki page revision the detail was read from */
  pageRev?: number
  /** era tag Epics / EpicQuests, or a `<Class> Epic Quest` page */
  epic?: boolean
  /** the giver's position when the infobox or the page states one */
  giverLoc?: QuestLoc
  sayLines?: QuestSayLine[]
  /** the owner's observations from his log (scripts/sources/questObservations.ts): outside the review's hash */
  observed?: QuestObservation[]
  /** the NPC's bracketed `[keywords]`, shown apart as "the NPC reacts to" */
  keywords?: string[]
  /** quest-wide gates (the infobox's Required / Minimum Faction rows) */
  factionGates?: QuestFactionGate[]
  steps?: QuestStep[]
  stepsFrom?: QuestStepsFrom
  /** the page revision an applied review override was read from (plan Q4: scripts/sources/quest-review/) */
  reviewRev?: number
  /** required items that are really handed over (a subset of `QuestEntry.requiredItems`) */
  handIns?: QuestItemNeed[]
  /** items the page only mentions (ingredients, tips): shown under "Also mentioned" */
  mentioned?: string[]
  /** the wiki's own checklist lines as [depth, text], depth 1 = a part */
  checklist?: [number, string][]
  /** quests this one needs first, by wiki page title */
  prereqQuests?: string[]
  /** the page is a list of options, not steps (an owner override, owner 2026-12-11, Bard Lambent Gems): its roots are
   *  independent, no hand-in takes an item back from another, and the quest is done when any root is */
  options?: true
  /** passages of the page's wikitext, whole and verbatim, that the Wiki guide leaves out (an owner override; owner
   *  2026-12-14 on Rogue Epic's Vilnius rapier chain: "those are not required to spawn Stanos", "we need to do a patch
   *  to fix this until someone fixes the walkthrough"). Set only while the override applies, at its revision, so a
   *  page edit retires it with the override (scripts/vite/questGuidePlugin.ts, shared/quests/questGuide.ts). */
  guideCuts?: string[]
  /** items the catalog lists for this page (`QuestEntry.requiredItems`, the page's links) that the quest does not need:
   *  an owner override's game fact (owner 2026-12-14 on Rogue Epic's rapiers: "those are not required to spawn
   *  Stanos"). The epic keep list leaves them off while the override stands (questEpicKeep.ts). */
  notNeeded?: string[]
  /** the page carries `{{Unsolved}}` */
  unsolved?: boolean
  /** the walkthrough names more hand-ins than the steps cover */
  stepsPartial?: true
  /** the page carries the wiki's {{Delete}} template: its reason as the page writes it, trimmed; `'Marked for deletion on the wiki'` when the template gives none */
  wikiDeleted?: string
  /** BUILD TIME ONLY, never in the committed files: names the page misspells and the record each means.
   *  The pack's last name step writes `means` in the page's place and drops the list (questPack.ts
   *  `withFixedNames`); the review's corpus keeps it, unwritten, to compare a reading's claims with. */
  spellings?: QuestSpelling[]
}

/** A name a quest page misspells and the record of our data it means: questResolve.ts's spelling step
 *  (`Sleepers Key` is `Sleeper's Key`) or a review reading's claim that passed validation (READER.md). */
export interface QuestSpelling {
  kind: 'item' | 'npc' | 'zone'
  /** as the page writes it */
  page: string
  /** the record's name in our data */
  means: string
}

/** questDetails.json: keyed by `QuestEntry.page`. A quest with nothing extra has no key. */
export type QuestDetailIndex = Record<string, QuestDetail>

export type QuestItemSourceKind = 'dropped' | 'purchased' | 'crafted' | 'questReward' | 'foraged' | 'groundSpawn'

/** The fixed order sources are listed and tagged in. */
export const QUEST_ITEM_SOURCE_ORDER: readonly QuestItemSourceKind[] = [
  'dropped',
  'purchased',
  'crafted',
  'questReward',
  'foraged',
  'groundSpawn'
]

/** One place an item comes from, exactly as our data states it. */
export interface QuestItemSourceRow {
  kind: QuestItemSourceKind
  /** the mob, the vendor, the tradeskill, or the quest page */
  from?: string
  /** as stated: one zone, or the page's own word for many ("Various") */
  zone?: string
  /** every zone the mob's page names, when `zone` does not say it all (a mob of several zones, or "Various" with the
   *  zones its page is filed under). Read both through questZone.ts `questSourceZones` */
  zones?: string[]
  /** a mob's level text as stated ("36-40") */
  level?: string
  loc?: QuestLoc
  /** price, drop note, trivial: short, as stated */
  detail?: string
  /** the DATA BUILD's era verdict on the row's mob (`MobEntry.outOfEra`, at `DATA_BUILD_ERA`): read it through
   *  questSourceEra.ts `questRowOutOfEra`, never raw, or Kunark droppers stay out after Dec 8 */
  outOfEra?: true
  /** the mob's banner (`MobEntry.eraTag`), carried with the flag so the runtime lift can re-read it */
  eraTag?: string
  /** a drop row's witnesses (shared/itemSources.ts `DropWitness`): `both` (the item page names the mob AND the
   *  mob page's loot lists the item: a confirmed dropper), or one side only. Absent: the item page names no
   *  dropper at all, so nothing disagrees (owner, 2026-12-08: "WHY DOES IT SAY A RHINO HOOF DROPS FROM A
   *  SUCCULENT?") */
  witness?: DropWitness
}

export interface QuestItemRecipe {
  tradeskill?: string
  container?: string
  trivial?: number
  ingredients: QuestItemNeed[]
}

/** What the tab knows about one item a quest names. */
export interface QuestItemInfo {
  /** at most a handful per kind, in `QUEST_ITEM_SOURCE_ORDER`; `counts` holds the real totals */
  sources: QuestItemSourceRow[]
  counts?: Partial<Record<QuestItemSourceKind, number>>
  recipe?: QuestItemRecipe
  /** quest pages that need this item */
  usedBy?: string[]
  /** the name is not an item page in our data (a Wiki Gaps row) */
  noPage?: true
  /** NO DROP / LORE and the like, as the item page states them */
  flags?: string[]
  /** the item's wiki page when the name as the quest writes it is no page title: a link with a
   *  `#fragment` (`Bunker Cell #1` is page `Bunker Cell`, a redirect to `Bunker Cell No 1`), or a
   *  looser spelling (`bandage` is `Bandages`: scripts/sources/questResolve.ts). Link to this. */
  page?: string
  /** `page` is the item's REAL NAME and the tab shows it in place of the quest's words
   *  (questItemShownName; owner, 2026-12-05: "I prefer the REAL item names, and not shortcuts"): the one
   *  record a misspelling, a plural, an article, a bare kill-drop word or a reader's accepted claim stands
   *  for (scripts/sources/questItemPack.ts `recordFor`). Never for a `#fragment` link (`Pen Key # 5` lands
   *  on page `Pen Key No. 7`). The key stays the quest's words, so no step id, graph node key or saved tick
   *  moves. */
  realName?: true
  /** the game's own name for the item (the page's `|itemname`) when it is neither the quest's words nor `page`:
   *  what the inventory export and the loot lines write (`A Sarnak War Braid` is `Sarnak War Braid` in game).
   *  Only matched, never shown (questItemSpelling.ts `questItemGameSpelling`). */
  gameName?: string
}

/** questItems.json: keyed by the item name as quest pages write it. */
export type QuestItemIndex = Record<string, QuestItemInfo>

/** What the tab knows about one NPC a quest names (giver, related NPC, step NPC). */
export interface QuestNpcInfo {
  /** home zones from the mob page, first is the main one */
  zones?: string[]
  /** level text as stated */
  level?: string
  loc?: QuestLoc
  class?: string
  factions?: string[]
  /** the name has no mob page in our data */
  noPage?: true
  /** the mob page the name stands for when the quest spells it otherwise (`barkeep`, `gnolls`: a
   *  leading article or a plural, scripts/sources/questResolve.ts). Link to this. */
  page?: string
  /** the mob page is in the wiki's Raid Encounters category (`MobEntry.raidTarget`): a raid target (owner Q50, 2026-12-08) */
  raid?: true
}

/** questNpcs.json: keyed by the NPC name as quest pages write it. */
export type QuestNpcIndex = Record<string, QuestNpcInfo>

// ---------------------------------------------------------------------------------------------
// Progress: what the player has done. Stored per character + server; evidence is read from the log.
// ---------------------------------------------------------------------------------------------

/** What the app stores per character + server for the Quests tab. */
export interface QuestProgressState {
  /** graph node key -> true (done by hand) or false (a detected mark taken back) */
  ticks: Record<string, boolean>
  /** quest pages in the plan, in the order added */
  plan: string[]
  /** quest pages pinned to the top of the list */
  pins: string[]
  /** quest page -> epoch ms of its last "Start over": older hand-ins do not count for its steps */
  since?: Record<string, number>
}

export const EMPTY_QUEST_PROGRESS: QuestProgressState = { ticks: {}, plan: [], pins: [] }

/** One faction a logged hand-in moved (`TurnInEvent.factions`): `amount` absent for a cap line
 *  ("could not possibly get any better" says the way, not how far). */
export interface QuestLogFaction {
  faction: string
  up: boolean
  amount?: number
}

/** One hand-in the log proved: `You complete the trade with <NPC>.` and what the trade took. */
export interface QuestHandInEvidence {
  ts: number
  npc: string
  item: string
  count: number
  /** the faction lines of the trade (one array per trade, shared by its items) */
  factions?: readonly QuestLogFaction[]
}

/** The newest loot of an item, for the "From your log" line. */
export interface QuestLootEvidence {
  ts: number
  source?: string
  zone?: string
  /** how many the log ever shows looted, archives included (stacks counted); information only, never a held count */
  count?: number
}

/** The newest loot from an NPC's corpse: the log's word that it died and that the player could loot it
 *  (owner 2026-12-05), so a kill step of that NPC is done (questState.ts `corpseVerdict`). */
export interface QuestCorpseEvidence {
  ts: number
  /** the NPC as the log names it */
  npc: string
  /** the item taken, as the log names it */
  item: string
  zone?: string
}

/** The newest kill of an NPC the log credits to the player: their own killing blow or their bound pet's
 *  (the progression module's credit, progression.rs `on_death`), so a kill step of that NPC is done. */
export interface QuestKillEvidence {
  ts: number
  /** the NPC as the log names it */
  npc: string
  /** the blow was the player's bound pet's (bound by a Master tell, `/pet leader` or a pet buff landing) */
  pet: boolean
}

/** What the log and the dumps say, already folded; keys are `itemCountKey` item names and lower-cased NPC names. */
export interface QuestEvidence {
  /** held now: loot history minus sold / destroyed / handed in, or the inventory dump when newer */
  held: Record<string, number>
  /** where each held count came from, for the evidence line */
  heldFrom?: Record<string, 'loot' | 'inventory'>
  handIns: QuestHandInEvidence[]
  looted: Record<string, QuestLootEvidence>
  /** item key -> the newest instant the log shows it arriving by a road other than loot: an NPC handing it over
   *  (`You have been given:`), placed in the inventory, a parcel, bought, crafted (questEverAcquired.ts roads). With
   *  `looted`, when the log last shows the item RECEIVED (questState.ts `receivedAt`) */
  arrived?: Record<string, number>
  /** NPC (`mobKey`) -> the newest loot from its corpse (`--You have looted a X from <NPC>'s corpse.--`) */
  corpses?: Record<string, QuestCorpseEvidence>
  /** NPC (`mobKey`) -> the newest kill credited to the player or their bound pet (the Leveling tab's kills) */
  kills?: Record<string, QuestKillEvidence>
  /** faction name -> standing word, from the faction dump and consider lines */
  standings: Record<string, string>
  /** faction name (`factionNameKey`) -> the export's RAW points (log receipts since folded in), before
   *  the game's race, class, deity and illusion adjustments (owner, 2026-12-04): the word above is an
   *  estimate from these */
  standingPoints?: Record<string, number>
  /** NPC (`mobKey`) -> the player's newest /con of it in the log: the game's own tier (questFactionCon.ts) */
  cons?: Record<string, QuestCon>
  /** the last `/outputfile inventory` export, when one is loaded (plan D25) */
  inventory?: QuestInventoryExport
  /** each time the log showed the whole text of an item a quest step says to read (the engine's
   *  `questReads`, oldest first): a right-click, so the read step ticks itself (questState.ts `readVerdict`) */
  reads?: readonly QuestReadRow[]
  /** each NPC line that answered the player's say (the engine's `npcTalk`, oldest first): a talk ticks itself from
   *  the NPC's answer (questTalk.ts, owner 2026-12-06) */
  talks?: readonly NpcTalkRow[]
  /** each NPC the player hailed, its newest hail (the engine's `hails`, oldest first): a hail step ticks itself from
   *  it (questTalk.ts, owner 2026-12-08) */
  hails?: readonly HailRow[]
}

/** One /con of an NPC from the log (the consider ring, one row per NPC, the newest con wins). */
export interface QuestCon {
  /** the NPC as the log names it */
  npc: string
  /** the rung the game printed: the tier after race, class, deity and illusion */
  tier: ConsiderFaction
  /** when (epoch ms) */
  ts: number
}

/** What the tab knows of the last inventory export: its own count per item and when it was written. */
export interface QuestInventoryExport {
  /** when the game wrote it (epoch ms); absent when the app could not date it */
  at?: number
  /** the export saw the bank (the bank window was open when it was written); absent when the stored
   *  record does not say (an export loaded before the app noted what it covered) */
  bank?: boolean
  /** the count source reads the export ("Count items from" is not a log-only pick) */
  counted: boolean
  /** the count source reads the export alone (the default since 2026-12-06): loot after it is not
   *  counted until the next export, except currency-tab items no export holds */
  only?: boolean
  /** the export's own count per `itemCountKey` item key (bags, and the bank when it saw it) */
  counts: Record<string, number>
  /** where the copies are, per storage, by `questCountKey` (owner 2026-12-07: "can we say on hover where they are") */
  where?: WhereIndex
}

export const EMPTY_QUEST_EVIDENCE: QuestEvidence = { held: {}, handIns: [], looted: {}, standings: {} }
