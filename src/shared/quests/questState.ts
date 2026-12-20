// shared/quests/questState.ts — a graph node's live state from ticks and log evidence (pure).
//
// Order: a tick (true = done, false = forced todo, a detected mark taken back; scoped per quest page,
// questProgressStore.ts `nodeTickOf`); every parent done (or a
// held producer) = done; a gate whose standing is reached = met; a give step whose hand-ins the log
// shows = done; a read step whose item's text the log shows = done (a right-click, owner 2026-12-05);
// an item held at its need = held; a kill the log credits to you or your bound pet, or one
// whose NPC's corpse it shows looted = done; a kill for its loot whose loot is had = done (owner
// 2026-12-05), unless the kill triggers something.
// Then, kids first: a hand / kill / combine / talk whose every kid is done, held or met = ready.

import { CONSIDER_FACTION_RUNGS } from '../considerFaction'
import { mobKey } from '../mobKey'
import type { QuestGraphNode, QuestNodeEvidence, QuestNodeState, QuestNodeWhy } from './questGraphTypes'
import { questItemShownName } from './questItemCard'
import { questEnoughFor, questHeldNeed, questKidAsks, questNeedLeft } from './questHeld'
import { rewardProvesQuest } from './questItemTags'
import { questGateEvidence, questGateNpcs, questGateReading, type QuestGateReading } from './questFactionCon'
import { questSameNpc } from './questSpawn'
import { questNodeReads } from './questStepRole'
import { talkVerdict } from './questTalk'
import { nodeTickOf, questTickKey } from './questProgressStore'
import type { QuestEvidence, QuestHandInEvidence, QuestItemIndex, QuestItemNeed, QuestSayLine } from './types'

/** Rank of a standing word, 0 = Scowls .. 8 = Ally; -1 unknown. Takes the game's words ("Amiable", "Kindly"). */
export function standingRank(word: string | undefined): number {
  if (!word) return -1
  const w = word.trim().toLowerCase().slice(0, 4)
  const i = CONSIDER_FACTION_RUNGS.findIndex((r) => r.faction.startsWith(w))
  return i < 0 ? -1 : CONSIDER_FACTION_RUNGS.length - 1 - i
}

export interface StateCtx {
  ticks: Partial<Record<string, boolean>>
  evidence: QuestEvidence
  countKey: (name: string) => string
  /** item data, for the reward-proof rule */
  items: QuestItemIndex
  /** a quest's root node key -> its page */
  rootOf: Map<string, string>
  /** quest page -> its last "Start over": hand-ins before it do not count for its steps */
  since: Readonly<Record<string, number>>
  /** a sub-quest's final hand-in (its step tree's root: the NPC and what it takes), for the piece yielding `item` */
  subQuestFinal?: (page: string, item: string | undefined) => SubQuestFinal | undefined
  /** a quest page's say lines (its Start card), which the talk rule reads (questTalk.ts) */
  talkLines?: (page: string) => readonly QuestSayLine[] | undefined
}

/** The hand-in that finishes a quest: whom it goes to and what it takes. */
export type SubQuestFinal = Pick<QuestGraphNode, 'npc' | 'gives'>

export interface StateInput {
  ticks: Record<string, boolean>
  evidence: QuestEvidence
  countKey: (name: string) => string
  items?: QuestItemIndex
  rootOf?: Map<string, string>
  since?: Readonly<Record<string, number>>
  subQuestFinal?: StateCtx['subQuestFinal']
  talkLines?: StateCtx['talkLines']
}

export function makeStateCtx(x: StateInput): StateCtx {
  return {
    ticks: x.ticks,
    evidence: x.evidence,
    countKey: x.countKey,
    items: x.items ?? {},
    rootOf: x.rootOf ?? new Map<string, string>(),
    since: x.since ?? {},
    ...(x.subQuestFinal === undefined ? {} : { subQuestFinal: x.subQuestFinal }),
    ...(x.talkLines === undefined ? {} : { talkLines: x.talkLines })
  }
}

interface Verdict {
  state: QuestNodeState
  why?: QuestNodeWhy
  evidence?: QuestNodeEvidence
}

/** A gate's reading (questFactionCon.ts `questGateReading`, THE rule): the node's state and its "You:" line read it. */
export function gateReading(n: QuestGraphNode, parents: readonly QuestGraphNode[], ctx: StateCtx): QuestGateReading {
  return questGateReading(n, questGateNpcs(n, parents), ctx.evidence)
}

/**
 * A gate: the newest /con of its NPC decides it when there is one taken since the faction last moved (the game's own
 * tier, after race, class, deity and illusion: at or above the need it is met, below it is not, whatever the points
 * say); else the export's points, read as an estimate (met by points = likely). Owner, 2026-12-04 and 2026-12-05.
 */
function gateVerdict(n: QuestGraphNode, parents: readonly QuestGraphNode[], ctx: StateCtx): Verdict | undefined {
  if (standingRank(n.standing) < 0) return undefined
  const r = gateReading(n, parents, ctx)
  const evidence = questGateEvidence(r)
  return r.state === 'met' ? { state: 'met', why: 'standing', evidence } : { state: 'todo', evidence }
}

/** The newest "Start over" of the quests whose own steps carry the node (0 = never). */
export function sinceOf(own: readonly string[], ctx: StateCtx): number {
  return Math.max(0, ...own.map((p) => ctx.since[p] ?? 0))
}

/**
 * A handed item's key with a leading article off: the page's "A Broom" is the game's "Broom +4" (Malkil's log,
 * 2026-12-05: "You offered 1 Broom +4 to Vira", "You offered 1 Shovel to Vira" for the pages' A Broom, A Shovel). Only
 * for a hand-in: the NPC took that item in a completed trade (handed-back items are off the row), so it is the one
 * the step asks for. Held counts keep the full key: `A Ruby` and `Ruby` are two items (questEvidence.ts).
 */
const handKey = (key: string): string => key.replace(/^(?:a|an|the) /, '')

/**
 * Every item the step gives was handed to its NPC, in the count it needs (times the node's own need: a
 * plan needing SoulFire twice needs each of its hand-ins twice), after the quest's last Start over.
 */
export function handInVerdict(n: Pick<QuestGraphNode, 'npc' | 'own' | 'need'>, gives: readonly QuestItemNeed[] | undefined, ctx: StateCtx): Verdict | undefined {
  const npc = n.npc
  if (!npc || !gives?.length) return undefined
  const who = npc.toLowerCase()
  const after = sinceOf(n.own, ctx)
  let ts = 0
  let factions: QuestHandInEvidence['factions']
  for (const g of gives) {
    const key = handKey(ctx.countKey(g.item))
    const hits = ctx.evidence.handIns.filter((h) => h.ts > after && h.npc.toLowerCase() === who && handKey(ctx.countKey(h.item)) === key)
    if (hits.reduce((s, h) => s + h.count, 0) < (g.count ?? 1) * Math.max(1, n.need)) return undefined
    // the newest trade's faction lines (questLogHits.ts): what this hand-in moved
    for (const h of hits) if (h.ts > ts || (h.ts === ts && factions === undefined)) [ts, factions] = [h.ts, h.factions]
  }
  return { state: 'done', why: 'handIn', evidence: { ts, npc, ...(factions === undefined ? {} : { factions }) } }
}

/**
 * A read step (`questNodeReads`: "Right-click the Burning Soul of the Pious to get the text.") whose item's whole
 * text the log showed after the quest's last Start over: the engine's `questReads` rows (owner, 2026-12-05, asked
 * whether the app should tick it: "sure tick it"). The newest read is the evidence. A tick of false, the player's
 * own untick, is checked before this and stays.
 */
export function readVerdict(n: Pick<QuestGraphNode, 'kind' | 'text' | 'own'>, ctx: StateCtx): Verdict | undefined {
  const item = questNodeReads(n)
  if (item === undefined) return undefined
  const key = ctx.countKey(item)
  const after = sinceOf(n.own, ctx)
  let ts = 0
  for (const r of ctx.evidence.reads ?? []) if (r.ts > after && r.ts > ts && ctx.countKey(r.item) === key) ts = r.ts
  return ts === 0 ? undefined : { state: 'done', why: 'read', evidence: { ts, item } }
}

/**
 * A kill step the log shows done, after the quest's last Start over: the newest kill of its NPC credited
 * to the player (their blow or their bound pet's: the progression module's credit, the Leveling tab's),
 * else the newest loot from its corpse (owner 2026-12-05: "it should show i looted stuff from the corpse..
 * only way i can do that is if i was in the group that killed the guy"), which proves the NPC died and the
 * player could loot it, whoever landed the blow. One kill does the step, as one talk does a talk step.
 */
export function killVerdict(n: Pick<QuestGraphNode, 'kind' | 'npc' | 'own'>, ctx: StateCtx): Verdict | undefined {
  if (n.kind !== 'kill' || !n.npc) return undefined
  const key = mobKey(n.npc)
  const after = sinceOf(n.own, ctx)
  const kill = ctx.evidence.kills?.[key]
  if (kill !== undefined && kill.ts > after) return { state: 'done', why: 'kill', evidence: { ts: kill.ts, npc: kill.npc, source: kill.pet ? 'pet' : 'you' } }
  const c = ctx.evidence.corpses?.[key]
  if (c === undefined || c.ts <= after) return undefined
  return { state: 'done', why: 'corpse', evidence: { ts: c.ts, npc: c.npc, item: c.item, ...(c.zone ? { zone: c.zone } : {}) } }
}

/** When the log last shows the item RECEIVED: its newest loot, or arrival by another road (`You have been given:`, placed
 *  in your inventory, a parcel, bought, crafted). */
export function receivedAt(item: string, ctx: StateCtx): number | undefined {
  const k = ctx.countKey(item)
  const t = Math.max(ctx.evidence.looted[k]?.ts ?? -Infinity, ctx.evidence.arrived?.[k] ?? -Infinity)
  return Number.isFinite(t) ? t : undefined
}

/**
 * A trial's derived "Currently Unknown" last step (questTrials.ts): never done by holding the reward (owner 2026-12-18:
 * "Someone could do a quest twice to get a 2nd item for a pet, so possession doesn't mean their current quest adventure
 * is complete always"). Done only when the log shows the reward received after the quest's last Start over; a tick (read
 * before) closes it too.
 */
function endVerdict(n: QuestGraphNode, ctx: StateCtx): Verdict {
  const end = n.end
  if (end === undefined) return { state: 'todo' }
  const got = receivedAt(end.reward, ctx)
  if (got === undefined || got <= sinceOf(n.own, ctx)) return { state: 'todo' }
  return { state: 'done', why: 'received', evidence: { ts: got, item: end.reward } }
}

/** A tick (true = done, false = forced todo), else a trial's end step's own rule; undefined for the rest. */
function ownVerdict(n: QuestGraphNode, ctx: StateCtx): Verdict | undefined {
  const tick = nodeTickOf(n, ctx.ticks)
  if (tick === true) return { state: 'done', why: 'tick' }
  if (tick === false) return { state: 'todo' }
  return n.end === undefined ? undefined : endVerdict(n, ctx)
}

/** The held count of a node's item (0 when the node yields no item). */
export function heldCount(item: string | undefined, ctx: StateCtx): number {
  return item ? (ctx.evidence.held[ctx.countKey(item)] ?? 0) : 0
}

/** A quest's own top root held: only a reward that proves the quest (rewardProvesQuest) counts. */
function rootHeldProves(n: QuestGraphNode, parents: readonly QuestGraphNode[], ctx: StateCtx): boolean {
  const page = ctx.rootOf.get(n.key)
  if (page === undefined || parents.length > 0 || !n.item) return true
  // A quest ending in a swap (questSwap.ts): its rewards are one reward in two forms, and either form held proves it.
  if (swapCoversRewards(n)) return (allYieldsHeld(n) ? [n.item] : (n.swapWith ?? [])).every((i) => rewardProvesQuest(ctx.items[i], page))
  // A quest that ends in a combine has no turn-in left: what it makes, held, is all there is to do (questStepTree.ts
  // `combineEnds`). The step reads held, the word for it, never done.
  if (n.kind === 'combine' && n.rewards?.length === 1) return true
  // One root standing for several rewards (an armour set drawn as one quest): one piece proves nothing.
  if ((n.rewards?.length ?? 1) > 1) return false
  return rewardProvesQuest(ctx.items[n.item], page)
}

/** Every reward of the root is its item or the swap's other form. */
function swapCoversRewards(n: QuestGraphNode): boolean {
  if (n.swapWith === undefined) return false
  const forms = new Set([n.item ?? '', ...n.swapWith].map((i) => i.toLowerCase()))
  return (n.rewards ?? []).every((r) => forms.has(r.toLowerCase()))
}

/** Enough of the node's item held; a step yielding several items (Miragul's Robe and Head) needs every one of them. */
function allYieldsHeld(n: QuestGraphNode): boolean {
  if (n.have < questHeldNeed(n)) return false
  return (n.yields ?? []).every((_, i) => i === 0 || (n.yieldsHave?.[i] ?? 0) >= questNeedLeft(n))
}

/** A swap's other form held instead (Blade of Strategy and Blade of Tactics for the Jagged Blade of War): all of it. */
function swapFormHeld(n: QuestGraphNode): boolean {
  return (n.swapWith?.length ?? 0) > 0 && (n.swapWith ?? []).every((_, i) => (n.swapHave?.[i] ?? 0) >= n.need)
}

/**
 * AFTER A START OVER, POSSESSION ALONE PROVES NOTHING (owner 2026-12-18, on a quest done again for a second copy, a pet's:
 * "If they restart the quest, and they have one, maybe just only complete it when it sees the next message or the user
 * clicks it"). Once a quest the node serves was started over, a held item counts for its steps only when the log shows
 * a copy received since (looted, given, placed, bought, crafted: `receivedAt`). Before any Start over: as before, so a
 * first run loses nothing. A tick and the log's own events (hand-in, kill, read, talk) are read apart and stand.
 */
export function heldSinceStart(item: string, own: readonly string[], ctx: StateCtx): boolean {
  const since = sinceOf(own, ctx)
  if (since <= 0) return true
  const got = receivedAt(item, ctx)
  return got !== undefined && got > since
}

/** The items a held node stands on: its swap's other forms when those are what is held, else its own item. */
const heldItemsOf = (n: QuestGraphNode): string[] => (allYieldsHeld(n) ? [n.item ?? ''] : (n.swapWith ?? []))

/** The node's item (or its swap's other form) held at its need: possession, before the Start over rule. */
const heldAtNeed = (n: QuestGraphNode): boolean => !!n.item && n.kind !== 'gate' && n.kind !== 'coin' && (allYieldsHeld(n) || swapFormHeld(n))

/** Held at its need, but the quest was started over and no copy has been received since (`heldSinceStart`). */
const heldBeforeRestart = (n: QuestGraphNode, ctx: StateCtx): boolean => heldAtNeed(n) && !heldItemsOf(n).every((i) => heldSinceStart(i, n.own, ctx))

function heldVerdict(n: QuestGraphNode, parents: readonly QuestGraphNode[], ctx: StateCtx): Verdict | undefined {
  if (!heldAtNeed(n) || heldBeforeRestart(n, ctx) || !n.item) return undefined
  if (!rootHeldProves(n, parents, ctx)) return undefined
  const key = ctx.countKey(n.item)
  const loot = ctx.evidence.looted[key]
  const from = ctx.evidence.heldFrom?.[key]
  return {
    state: 'held',
    why: 'held',
    evidence: { count: n.have, ts: loot?.ts, source: from === 'inventory' ? 'inventory' : (loot?.source ?? from), zone: loot?.zone }
  }
}

/**
 * A kill that triggers something (owner 2026-12-05: "Exception would be if it required a kill to trigger something"):
 * its words say it spawns an NPC a step of its quest acts on (`spawns`, questSpawn.ts: "Kill Shmendrik Lavawalker to
 * spawn A Spirit of Flame", "Kill The Sister of the Spire; Sirran the Lunatic spawns on island seven"). The pack has no
 * other trigger mark, and no kill step in it says it triggers or updates anything else (measured 2026-12-05).
 */
export const questKillTriggers = (n: Pick<QuestGraphNode, 'kind' | 'spawns'>): boolean => n.kind === 'kill' && (n.spawns?.length ?? 0) > 0

/** A kill step that loots its own item ("Loot Damaged Goblin Crown from A Spirit of Flame" read as a kill with
 *  `receives`): after a trigger kill it is the spawned NPC's drop, as a plain item with that `from` is. A reader may
 *  write the line either way (READER.md: a kill with its drops is ONE step); the 2026-12-07 Cleric Epic Quest review did. */
export const questKillLoots = (p: Pick<QuestGraphNode, 'kind' | 'item'>): boolean => p.kind === 'kill' && p.item !== undefined

/** Who a drop comes from: a plain item's `from`, a looting kill's own NPC. */
export const questDropFrom = (p: Pick<QuestGraphNode, 'kind' | 'from' | 'npc'>): string | undefined => (p.kind === 'kill' ? p.npc : p.from)

/**
 * A KILL FOR ITS LOOT is done once the loot is had, whatever the log shows of the kill (owner 2026-12-05: "if the point
 * of a kill is for a loot, and they already have the loot, mark it complete, no?"; the loot could be from long ago).
 * The kill yields nothing itself and every parent is a plain item the graph puts after it, its drops (Kill Lord
 * Grimrot -> Pestilence Scythe + Burning Soul of the Pestilent), each held at its need or already used (done), one at
 * least held (all used is `parentVerdict`'s). This overrules `settles` for these kills only (a held plain item does not
 * cover the step under it elsewhere: it could have come from a trade). A kill with no drop after it (the kill is the
 * point) still needs the log's kill or corpse (`killVerdict`) or a tick. A kill yielding its own item is that item's
 * node: `heldVerdict` reads it held.
 *
 * A TRIGGER KILL (`questKillTriggers`) is done this way only when every drop after it is one the graph ties to an NPC it
 * spawns (the drop's `from`): the spawned NPC died, so the kill that spawns it happened (coordinator's call 2026-12-05,
 * Cleric Epic Quest: Damaged Goblin Crown from A Spirit of Flame, spawned by killing Shmendrik Lavawalker). ONE such
 * drop held proves the spawn, whatever the graph's need for it (the crown is needed 3 times; its hand-in still counts
 * 3). The panel then names that NPC. Otherwise it still needs the log.
 */
export function lootKillVerdict(
  n: Pick<QuestGraphNode, 'kind' | 'item' | 'spawns'>,
  parents: readonly Pick<QuestGraphNode, 'kind' | 'item' | 'state' | 'from' | 'have' | 'npc'>[],
  items: QuestItemIndex = {},
  /** a held drop counts (`heldSinceStart`: after a Start over only a copy the log shows received since); absent: all do */
  counts?: (item: string) => boolean
): Verdict | undefined {
  if (n.kind !== 'kill' || n.item !== undefined || parents.length === 0) return undefined
  const spawned = questKillTriggers(n) ? (n.spawns ?? []) : undefined
  if (!parents.every((p) => p.item !== undefined && (p.kind === 'item' || (spawned !== undefined && questKillLoots(p))))) return undefined
  const droppers = spawned === undefined ? [] : parents.map((p) => spawned.find((s) => questSameNpc(questDropFrom(p), s)))
  if (droppers.some((d) => d === undefined)) return undefined
  // a loot kill's drop is had at its need (the held rule); one drop of a spawned NPC proves the spawn
  const had = (p: (typeof parents)[number]): boolean => (spawned === undefined ? p.state === 'held' : p.have >= 1 && (counts?.(p.item ?? '') ?? true))
  if (!parents.every((p) => p.state === 'done' || had(p))) return undefined
  const held = parents.flatMap((p, i) => (had(p) && p.item !== undefined ? [{ item: p.item, npc: droppers[i] }] : []))
  if (held.length === 0) return undefined
  // each drop by its real name, as the panel names items (questItemShownName)
  const item = held.map((h) => questItemShownName(h.item, items[h.item])).join(' and ')
  const npc = [...new Set(held.flatMap((h) => (h.npc === undefined ? [] : [h.npc])))].join(' and ')
  return { state: 'done', why: 'loot', evidence: { item, ...(npc === '' ? {} : { npc, count: held.length }) } }
}

/** A parent that covers the step under it. A talk the NPC's answer marked (why 'talk') does not: an NPC answers its
 *  keywords whatever the player has done before (the owner's hail of Bait Masterson would have marked four Fisherman
 *  Convert steps he never did; questTalk.ts). */
export const settles = (p: QuestGraphNode): boolean => (p.state === 'done' && p.why !== 'talk') || (p.state === 'held' && p.kind !== 'item')

/** Every parent done or held: covered. A held parent is named, so the panel can say what covers it. */
function parentVerdict(parents: readonly QuestGraphNode[]): Verdict {
  const held = parents.find((p) => p.state === 'held')
  return held?.item ? { state: 'done', why: 'parent', evidence: { source: 'held', item: held.item } } : { state: 'done', why: 'parent' }
}

/** A sub-quest node whose quest the player ticked done on its own page (its root's tick), owner 2026-12-03:
 *  "a sub-quest input is satisfied when the item it gives is held or when the sub-quest is done". Holding
 *  the item is `heldVerdict`'s; a tick of false on the node itself still wins (checked before). */
function subQuestTicked(n: Pick<QuestGraphNode, 'kind' | 'quest'>, ctx: StateCtx): boolean {
  return n.kind === 'quest' && n.quest !== undefined && ctx.ticks[questTickKey(n.quest, `r:${n.quest}`)] === true
}

/**
 * A sub-quest node whose quest's final hand-in the log shows, after that quest's own Start over: the sub-quest is done
 * (owner 2026-12-03, "a sub-quest input is satisfied when the item it gives is held or when the sub-quest is done";
 * Malkil 2026-12-05: the Quest for Broom of Trilon step stayed open after his Vira hand-in, the reward printing no loot
 * line until the next inventory export). The panel says "Handed in to Vira" with the trade's time.
 */
function subQuestHandedIn(n: Pick<QuestGraphNode, 'kind' | 'quest' | 'item'>, ctx: StateCtx): Verdict | undefined {
  if (n.kind !== 'quest' || n.quest === undefined) return undefined
  const final = ctx.subQuestFinal?.(n.quest, n.item)
  return final === undefined ? undefined : handInVerdict({ npc: final.npc, own: [n.quest], need: 1 }, final.gives, ctx)
}

/** A sub-quest node done on its own: ticked on its page, or its final hand-in in the log. */
const subQuestVerdict = (n: QuestGraphNode, ctx: StateCtx): Verdict | undefined =>
  subQuestTicked(n, ctx) ? { state: 'done', why: 'tick' } : subQuestHandedIn(n, ctx)

/**
 * The items a kill is FOR, not yet had, or undefined when the kill itself is the point (owner, 2026-12-06, on Malkil's
 * report: "Yes, you can't use an item you auto sold or auto destroyed"; his Blazing Wands were auto-sold and "Kill
 * Undertow for Blazing Wand" read done from the kill alone). A kill yielding its own item (its yields not held at the
 * need), and a kill for its loot (`lootKillVerdict`'s shape: every step after it a plain item it drops; those not held
 * or used). A trigger kill (`questKillTriggers`) is for its spawn: the log's kill still does it. Each by its real name.
 */
export function questKillWants(
  n: Pick<QuestGraphNode, 'kind' | 'item' | 'yields' | 'yieldsHave' | 'have' | 'need' | 'sameItemNeed' | 'spawns'>,
  parents: readonly Pick<QuestGraphNode, 'kind' | 'item' | 'state'>[],
  items: QuestItemIndex = {}
): string[] | undefined {
  if (n.kind !== 'kill') return undefined
  const shown = (item: string): string => questItemShownName(item, items[item])
  if (n.item !== undefined) {
    const all = n.yields ?? [n.item]
    const short = all.filter((y, i) => (i === 0 ? n.have : (n.yieldsHave?.[i] ?? 0)) < (i === 0 ? questHeldNeed(n) : n.need))
    return (short.length > 0 ? short : [n.item]).map(shown)
  }
  if (questKillTriggers(n) || parents.length === 0 || !parents.every((p) => p.kind === 'item' && p.item !== undefined)) return undefined
  return parents.flatMap((p) => (p.state === 'held' || p.state === 'done' || p.item === undefined ? [] : [shown(p.item)]))
}

/**
 * A kill step's own verdict. A kill that is the point (or a trigger kill): the log's kill or corpse, else a held drop of
 * the NPC it spawns. A kill for an item (`questKillWants`): done only when the item is had (held, or used by a later step:
 * `heldVerdict`, `parentVerdict`, `lootKillVerdict`), then the log's line speaks first when there is one (it has a time);
 * a kill the log shows without the item stays to do, the kill kept as evidence ("Killed by you ..., but X is not in your
 * inventory export"), owner 2026-12-06.
 */
function killStepVerdict(n: QuestGraphNode, parents: readonly QuestGraphNode[], ctx: StateCtx): Verdict | undefined {
  const kill = killVerdict(n, ctx)
  const wants = questKillWants(n, parents, ctx.items)
  const counts = (item: string): boolean => heldSinceStart(item, n.own, ctx)
  if (wants === undefined) return kill ?? lootKillVerdict(n, parents, ctx.items, counts)
  const loot = lootKillVerdict(n, parents, ctx.items, counts)
  if (loot !== undefined) return kill ?? loot
  if (kill === undefined) return { state: 'todo', evidence: { wants: wants.join(' and ') } }
  const killedBy = kill.why === 'corpse' ? 'corpse' : 'kill'
  return { state: 'todo', evidence: { ...kill.evidence, killedBy, wants: wants.join(' and ') } }
}

/** A node's state before the ready pass; its parents are already decided. */
export function nodeVerdict(
  n: QuestGraphNode,
  parents: readonly QuestGraphNode[],
  gives: readonly QuestItemNeed[] | undefined,
  ctx: StateCtx
): Verdict {
  const own = ownVerdict(n, ctx)
  if (own) return own
  const sub = subQuestVerdict(n, ctx)
  if (sub) return sub
  if (parents.length && parents.every(settles)) return parentVerdict(parents)
  if (n.kind === 'gate') return gateVerdict(n, parents, ctx) ?? { state: 'todo' }
  const handIn = n.kind === 'hand' ? handInVerdict(n, gives, ctx) : undefined
  // a kill, or a talk the NPC's answer shows (questTalk.ts, owner 2026-12-06), or a hail step's hails (owner 2026-12-08)
  const logged = (): Verdict | undefined =>
    killStepVerdict(n, parents, ctx) ?? talkVerdict(n, { talks: ctx.evidence.talks, hails: ctx.evidence.hails, linesOf: ctx.talkLines, after: sinceOf(n.own, ctx) })
  return handIn ?? readVerdict(n, ctx) ?? heldVerdict(n, parents, ctx) ?? logged() ?? todoVerdict(n, ctx)
}

/** Nothing marks the node: plain to do, or held at its need but set aside by a Start over (`heldSinceStart`), said. */
function todoVerdict(n: QuestGraphNode, ctx: StateCtx): Verdict {
  return heldBeforeRestart(n, ctx) ? { state: 'todo', evidence: { heldBeforeRestart: true } } : { state: 'todo' }
}

const READY_KINDS = new Set(['hand', 'kill', 'combine', 'talk'])

/** `k` yields, or hands over and gets back, an item `n` hands over. */
function feedsHandIn(k: Pick<QuestGraphNode, 'item' | 'yields' | 'gives'>, n: Pick<QuestGraphNode, 'gives'>): boolean {
  const given = new Set((n.gives ?? []).map((g) => g.item.toLowerCase()))
  return [k.item, ...(k.yields ?? []), ...(k.gives ?? []).map((g) => g.item)].some((i) => i !== undefined && given.has(i.toLowerCase()))
}
const SATISFIED = new Set<QuestNodeState>(['done', 'held', 'met'])

/**
 * The kids that are only another way to an item a sibling kid gives with a count: an edge of 0 beside it
 * (questSameItem.ts: "Or kill Vin Moltor", "Alternate: kill Tektite", "Easy way", optional, "If not done already", or a
 * second source when the hand-in asks for one). They never hold the step back (coordinator 2026-12-08, after the Monk
 * Epic Quest's Metal Pipes); the item held from any source reads them held too (one held count, `sameItemNeed`). A run
 * of loots after one kill also waits on it with 0 (questStepTree `chainLoose`), but no sibling gives the kill's item:
 * that kid still counts.
 */
export function questOtherWayKeys(n: Pick<QuestGraphNode, 'kids'> & Partial<Pick<QuestGraphNode, 'kidCounts'>>, get: (key: string) => Pick<QuestGraphNode, 'item'> | undefined): Set<string> {
  const counts = n.kidCounts ?? []
  const items = n.kids.map((k) => get(k)?.item?.toLowerCase())
  const counted = new Set(items.filter((item, i) => item !== undefined && (counts[i] ?? 1) > 0))
  return new Set(n.kids.filter((k, i) => counts[i] === 0 && items[i] !== undefined && counted.has(items[i])))
}

/** Kids first: a todo step whose every kid is satisfied is ready; `missing` counts todo kids. `spawners`
 *  (the steps that spawn its NPC, questSpawn.ts) must be satisfied too, kids or not. An OPTIONAL kid does not hold a
 *  required step back (Malkil 2026-12-05: "the 'Talk to Vira' steps are optional"), unless it stands for an item the
 *  step hands over (yields it, or hands it over first and gets it back: Blessed Oil's key, Monk Epic's Trunt's Head);
 *  inside an optional run (the page's "(Optional)" part) every kid still counts. Another way to an item a sibling kid
 *  gives (`questOtherWayKeys`) never counts. */
export function readyPass(n: QuestGraphNode, kids: readonly QuestGraphNode[], spawners: readonly QuestGraphNode[] = []): void {
  const other = questOtherWayKeys(n, (key) => kids.find((k) => k.key === key))
  const needed = kids.filter((k) => !other.has(k.key) && (k.optional !== true || n.optional === true || feedsHandIn(k, n)))
  // enough held for this step, though others want more of it
  const had = (k: QuestGraphNode): boolean => SATISFIED.has(k.state) || questEnoughFor(k, questKidAsks(n, n.kids.indexOf(k.key)))
  n.missing = needed.filter((k) => k.state === 'todo' && !had(k)).length
  if (n.state !== 'todo' || !READY_KINDS.has(n.kind) || !kids.length) return
  if (needed.every(had) && spawners.every((k) => SATISFIED.has(k.state))) {
    n.state = 'ready'
    n.why = 'kids'
  }
}
