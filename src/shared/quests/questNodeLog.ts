// shared/quests/questNodeLog.ts — the node panel's "From your log" line and its Done switch (plan
// question 14: each mark shows its source; a log-proven step can be unticked, the Sky tab's take-back
// rule). Pure.

import { andList } from '../andList'
import type { QuestGraphNode, QuestNodeKind, QuestNodeWhy } from './questGraphTypes'
import { nodeTickKeys, nodeTickOf } from './questProgressStore'
import type { QuestLogFaction } from './types'
import { questConLine, questPointsWords } from './questFactionCon'
import { questNodeReads } from './questStepRole'
import { questTalkTracked } from './questTalk'

export interface QuestNodeLogLine {
  /** ok = a mark stands on it; dim = nothing, or a note */
  tone: 'ok' | 'dim'
  text: string
  /** when the log saw it (the renderer formats the date) */
  ts?: number
  /** a hand-in: the faction lines its trade printed, said as "Faction: X +10, Y -10" (questLogHits.ts) */
  factions?: readonly QuestLogFaction[]
}

/** Kinds no log line can prove: coin, talking, a free-text step. A kill is proved by its credit or its corpse's loot; a
 *  talk the log can tick (`questTalkTracked`) by the NPC's answer, a hail step by the player's hails. */
const UNTRACKED = new Set<QuestNodeKind>(['coin', 'talk', 'other'])

function heldLine(n: Pick<QuestGraphNode, 'evidence' | 'have'>): QuestNodeLogLine {
  const e = n.evidence ?? {}
  const count = e.count ?? n.have
  const head = `Held ×${String(count)}: `
  if (e.source === 'inventory') return { tone: 'ok', text: head + 'in your bags (inventory)' }
  const mob = e.source !== undefined && e.source !== 'loot' ? ', looted from ' + e.source + (e.zone ? ' in ' + e.zone : '') : ''
  return { tone: 'ok', text: head + 'seen in your log' + mob, ...(e.ts ? { ts: e.ts } : {}) }
}

type LogNode = Pick<QuestGraphNode, 'kind' | 'item' | 'why' | 'evidence' | 'have' | 'state'> &
  Partial<Pick<QuestGraphNode, 'npc' | 'say' | 'yields' | 'starts' | 'hails' | 'end'>> & { faction?: string; standing?: string; text?: string }

/** What an NPC said, cut to a line's length for the panel. */
const REPLY_CAP = 90
const shortReply = (s: string): string => (s.length <= REPLY_CAP ? s : s.slice(0, REPLY_CAP - 1).trimEnd() + '…')

/** Names as words: "A", "A and B", "A, B and C". */

/** A hail step's verb, as its line says it: "Hail X" hails, "Talk to X" talks to. */
const hails = (n: LogNode): boolean => /^\s*(?:\([^)]*\)\s*)?hail\b/i.test(n.text ?? '')

/** A hail step done (questTalk.ts "A HAIL STEP", owner 2026-12-08): whom the log shows hailed, and one NPC's answer. */
function hailedLine(n: LogNode, talked: readonly string[]): QuestNodeLogLine {
  const reply = talked.length === 1 && n.evidence?.reply !== undefined && n.evidence.reply !== '' ? `: ${talked[0] ?? ''} said "${shortReply(n.evidence.reply)}"` : ''
  return { tone: 'ok', text: `${hails(n) ? 'Hailed' : 'Talked to'} ${andList(talked)}${reply} (seen in your log)`, ...(n.evidence?.ts ? { ts: n.evidence.ts } : {}) }
}

/** A hail step not done: whom to hail, or how many of them the log shows hailed so far ("1 of 2 hailed"). */
function hailHint(n: LogNode, all: readonly string[]): QuestNodeLogLine {
  const verb = hails(n) ? 'hail' : 'talk to'
  const talked = n.evidence?.talked ?? []
  if (talked.length === 0) return { tone: 'dim', text: `Ticks itself when you ${verb} ${andList(all)} in game (seen in your log); or tick it yourself` }
  const left = all.filter((x) => !talked.includes(x))
  return {
    tone: 'dim',
    text: `${String(talked.length)} of ${String(all.length)} ${hails(n) ? 'hailed' : 'talked to'}: ${andList(talked)} (seen in your log); still to ${verb} ${andList(left)}, or tick it yourself`,
    ...(n.evidence?.ts ? { ts: n.evidence.ts } : {})
  }
}

const BY_WHY: Record<QuestNodeWhy, (n: LogNode) => QuestNodeLogLine> = {
  tick: () => ({ tone: 'ok', text: 'Ticked by hand' }),
  handIn: (n) => ({
    tone: 'ok',
    text: 'Handed in to ' + (n.evidence?.npc ?? 'the NPC'),
    ...(n.evidence?.ts ? { ts: n.evidence.ts } : {}),
    ...(n.evidence?.factions !== undefined && n.evidence.factions.length > 0 ? { factions: n.evidence.factions } : {})
  }),
  read: (n) => ({ tone: 'ok', text: `Read: ${n.evidence?.item ?? 'the item'}'s text seen in your log`, ...(n.evidence?.ts ? { ts: n.evidence.ts } : {}) }),
  // a talk the NPC's answer shows (questTalk.ts, owner 2026-12-06)
  talk: (n) =>
    n.evidence?.talked !== undefined
      ? hailedLine(n, n.evidence.talked)
      : {
          tone: 'ok',
          text: `Talked: ${n.evidence?.npc ?? 'the NPC'} said "${shortReply(n.evidence?.reply ?? '')}" (seen in your log)`,
          ...(n.evidence?.ts ? { ts: n.evidence.ts } : {})
        },
  held: heldLine,
  standing: (n) =>
    n.evidence?.con !== undefined
      ? { tone: 'ok', text: questConLine(n.evidence.con) }
      : { tone: 'ok', text: `Your standing: ${questPointsWords(n.evidence?.points, n.evidence?.standing)} (faction dump); /con the NPC to confirm` },
  parent: (n) =>
    n.evidence?.source === 'held'
      ? { tone: 'ok', text: `Covered: you hold ${n.evidence.item ?? 'the item'}, which this step goes into` }
      : { tone: 'ok', text: 'Done: the step it feeds is done' },
  kids: () => ({ tone: 'ok', text: 'Ready: everything it needs is done or held' }),
  kill: (n) => ({
    tone: 'ok',
    text: `Killed by ${n.evidence?.source === 'pet' ? 'your pet' : 'you'} (seen in your log)`,
    ...(n.evidence?.ts ? { ts: n.evidence.ts } : {})
  }),
  corpse: (n) => ({
    tone: 'ok',
    text: `Killed: you looted ${n.evidence?.item ?? 'an item'} from ${n.evidence?.npc ?? 'its'}'s corpse (seen in your log)`,
    ...(n.evidence?.ts ? { ts: n.evidence.ts } : {})
  }),
  // a kill for its loot, the loot had (questState.ts `lootKillVerdict`, owner 2026-12-05); a trigger kill names the NPC it
  // spawns, whose drop proves it
  loot: (n) => ({
    tone: 'ok',
    text:
      n.evidence?.npc === undefined
        ? `Done: you already have ${n.evidence?.item ?? 'what it drops'}`
        : `Done: you have ${n.evidence.item ?? 'its loot'}, which ${(n.evidence.count ?? 1) > 1 ? 'drop' : 'drops'} from ${n.evidence.npc}`
  }),
  // a trial's end step: the reward received after the reward before it (questState.ts `endVerdict`)
  received: (n) => ({ tone: 'ok', text: `Received ${n.evidence?.item ?? n.end?.reward ?? 'the reward'} (seen in your log)`, ...(n.evidence?.ts ? { ts: n.evidence.ts } : {}) })
}

/**
 * A kill for an item that the log shows killed, without the item (questState.ts `killStepVerdict`, owner 2026-12-06: "you
 * can't use an item you auto sold or auto destroyed"): the kill is said, not marked.
 */
function killedLine(n: LogNode): QuestNodeLogLine {
  const e = n.evidence ?? {}
  const seen = e.killedBy === 'corpse' ? `Killed: you looted ${e.item ?? 'an item'} from ${e.npc ?? 'its'}'s corpse` : `Killed by ${e.source === 'pet' ? 'your pet' : 'you'}`
  const wants = e.wants ?? n.item ?? 'its loot'
  const are = wants.includes(' and ') ? 'are' : 'is'
  return { tone: 'dim', text: `${seen} (seen in your log), but ${wants} ${are} not in your inventory export: done once ${are === 'are' ? 'they are' : 'it is'}, or once the step it goes into is done`, ...(e.ts ? { ts: e.ts } : {}) }
}

/** The "From your log" line for a node; `tick` is its stored tick, if any. */
export function questNodeLog(n: LogNode, tick: boolean | undefined): QuestNodeLogLine {
  if (tick === true) return BY_WHY.tick(n)
  if (tick === false) return { tone: 'dim', text: 'You marked this not done, so the log mark is set aside' }
  if (n.why !== undefined && n.why !== 'kids') return BY_WHY[n.why](n)
  if (n.evidence?.killedBy !== undefined && n.state !== 'done' && n.state !== 'held') return killedLine(n)
  if (n.why !== undefined) return BY_WHY[n.why](n)
  return unmarkedLine(n)
}

/** What marks a kill step: for an item (questState.ts `questKillWants`, owner 2026-12-06) the item, not the kill. */
function killHowLine(n: LogNode): QuestNodeLogLine {
  const wants = n.evidence?.wants
  if (wants !== undefined) return { tone: 'dim', text: `Done once ${wants} ${wants.includes(' and ') ? 'are' : 'is'} in your inventory export, or once the step it goes into is done; or tick it yourself` }
  return { tone: 'dim', text: "Your kill, your pet's, or loot from its corpse marks it done (seen in your log); or tick it yourself" }
}

/** A node no mark stands on: what would mark it. */
function unmarkedLine(n: LogNode): QuestNodeLogLine {
  if (n.kind === 'gate' && n.faction === undefined) return { tone: 'dim', text: 'The page names no faction: tick it when you have the standing' }
  if (n.kind === 'gate' && n.evidence?.con !== undefined) return { tone: 'dim', text: questConLine(n.evidence.con, n.standing) }
  if (n.kind === 'gate') return { tone: 'dim', text: 'Read from your faction dump (type /outputfile faction in game), or tick it yourself' }
  return markHint(n)
}

/** Why a held item does not mark its step after a Start over (owner 2026-12-18), the panel's and the hover's words. */
export const QUEST_HELD_BEFORE_RESTART = "You started this quest over, so the one you already hold doesn't count: it ticks itself when your log shows you get another, or tick it yourself"

/** A node the log has not marked, past the gates: what would mark it, or that nothing can. */
function markHint(n: LogNode): QuestNodeLogLine {
  if (n.evidence?.heldBeforeRestart === true) return { tone: 'dim', text: QUEST_HELD_BEFORE_RESTART }
  if (questNodeReads(n) !== undefined) return { tone: 'dim', text: "Ticks itself when your log shows the item's text: right-click it in game" }
  // holding the reward is not enough (owner 2026-12-18): a second copy can be for a pet
  if (n.end !== undefined) return { tone: 'dim', text: `Ticks itself when your log shows you receiving ${n.end.reward} (holding one is not enough); or tick it yourself` }
  if (n.kind === 'kill') return killHowLine(n)
  if (n.kind === 'talk' && n.hails !== undefined && n.hails.length > 0) return hailHint(n, n.hails)
  if (questTalkTracked(n)) return { tone: 'dim', text: `Ticks itself when ${n.npc ?? 'the NPC'} answers you in game (seen in your log); or tick it yourself` }
  if (UNTRACKED.has(n.kind)) return { tone: 'dim', text: 'Not tracked from the log: tick it yourself' }
  return { tone: 'dim', text: 'Nothing yet' }
}

/** The Done switch: on for done, held or met; turning it on ticks by hand, turning off a hand tick clears
 *  it, turning off a mark the log made takes it back. A faction gate has one too: a gate naming no
 *  faction can only be met by hand, and a dump may be missing or old. */
export function questDoneSwitch(n: Pick<QuestGraphNode, 'kind' | 'state'>, tick: boolean | undefined): { checked: boolean; next: boolean | null } {
  const checked = n.state === 'done' || n.state === 'held' || n.state === 'met'
  if (!checked) return { checked, next: true }
  return { checked, next: tick === true ? null : false }
}

/** The Done box on a graph node or a list row (plan D22): the panel's switch, the same tick law. */
export interface QuestDoneBox {
  checked: boolean
  /** what a click writes to every key: true (tick), null (clear a hand tick), false (take a log mark back) */
  next: boolean | null
  /** the tick keys a click writes (`<page>|<node key>` for each quest whose own steps carry the node) */
  keys: string[]
  /** progress is still loading, or a new tick would be refused (the store is full) */
  disabled: boolean
  /** the box's accessible name */
  label: string
}

/**
 * The Done box a node shows, or null when no hand tick can land on it (no quest's own steps carry it,
 * so a click would write nothing). `ticks` is the stored progress; `full` is `ticksFull(progress)`.
 */
export function questDoneBox(
  n: Pick<QuestGraphNode, 'key' | 'kind' | 'state' | 'own' | 'qs' | 'lines' | 'alsoTicks' | 'notTicks' | 'tickWith'>,
  ticks: Readonly<Partial<Record<string, boolean>>>,
  o: { full: boolean; loading: boolean }
): QuestDoneBox | null {
  const keys = nodeTickKeys(n)
  if (keys.length === 0) return null
  const sw = questDoneSwitch(n, nodeTickOf(n, ticks))
  const name = n.lines[1] !== '' ? n.lines[1] : n.lines[0]
  return { checked: sw.checked, next: sw.next, keys, disabled: o.loading || (sw.next === true && o.full), label: `Done: ${name}` }
}
