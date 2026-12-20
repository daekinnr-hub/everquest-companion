// shared/quests/questTakes.ts — what a step that takes several things takes, and how many are in hand
// (owner, 2026-12-03, on the Graph with Hide complete on: "it was not obvious that i had to turn in 3";
// the held Torn, burnt book had left Rysva To`Biath's hand-in). Hide complete still hides a finished
// input; the step itself says "1 of 3 in hand" and names each input, ticked when done. Pure.
//
// The list is worked out on the FULL graph at build time (`QuestGraphNode.takes`), so the hidden graph
// (questHide.ts drops edges to hidden steps) keeps it. Only what the graph links to the step and the
// step hands over counts: its coin and its own `gives` (`questBringSplit`), never a prerequisite.

import type { QuestGraphNode, QuestNodeInput } from './questGraphTypes'
import { questBringSplit, questYieldHave, type QuestBringRow } from './questGraphView'
import { questNodeFinished } from './questLegend'
import { questEnoughFor, questNeedLeft, questRuns } from './questHeld'
import { questAwaySummary, questAwayTag } from './questAway'

/** " ×4", or whose copy it is where each of several steps gives its own. */
const countFrom = (count: number, from: string | undefined): string => (count > 1 ? ` ×${String(count)}` : '') + (from === undefined ? '' : ` from ${from}`)

/**
 * The step's inputs (coin first, then its `gives`), each done when its own step is finished. One item taken from two
 * or more steps is ONE input (owner 2026-12-08, Monk Epic Quest: Brother Balatin's "A Metal Pipe ×2", from an iksar
 * betrayer and a drolvarg pawbuster), done once its finished steps cover its count (another way to the one copy, an edge
 * of 0, covers one). But where every one of those steps gives its own one copy (the two pipes are two things of one name),
 * each is an input: he takes three things, and with one pipe and the robe the step read "1 of 2" (owner 2026-12-16).
 */
export function questTakes(n: Pick<QuestGraphNode, 'kids' | 'kidCounts' | 'gives'> & Partial<Pick<QuestGraphNode, 'need' | 'needLeft'>>, byKey: ReadonlyMap<string, QuestGraphNode>): QuestNodeInput[] {
  const groups = new Map<string, QuestBringRow[]>()
  const runs = questRuns(n)
  questBringSplit(n, byKey).bring.forEach((row, i) => {
    const [k, , item] = row
    const key = item === undefined || k.kind === 'coin' ? `#${String(i)}` : item.toLowerCase()
    groups.set(key, [...(groups.get(key) ?? []), row])
  })
  const lists = [...groups.values()].flatMap((rows) => (rows.length > 1 && rows.every(([k, c]) => c === 1 && k.kind !== 'coin') ? rows.map((r) => ({ rows: [r], from: r[0].npc })) : [{ rows, from: undefined }]))
  return lists.map(({ rows, from }) => {
    const [k, , item] = rows[0]
    const count = Math.max(rows.length > 1 ? 1 : 0, rows.reduce((t, [, c]) => t + c, 0))
    const covered = rows.reduce((t, [r, c, it]) => t + (questInputDone(r, it) ? Math.max(1, c) : 0), 0)
    const done = rows.length === 1 ? questInputDone(k, item) || questEnoughFor(k, count * runs) : covered >= count
    // held but not on you (questAway.ts): the place, said in yellow instead of the tick
    const away = done ? rows.find(([r]) => r.away !== undefined)?.[0].away?.place : undefined
    return {
      key: item === undefined || item === k.item ? k.key : k.key + '#' + item.toLowerCase(),
      label: (k.coin ?? item ?? k.lines[1]) + countFrom(count, from),
      done,
      ...(away === undefined ? {} : { away })
    }
  })
}

/**
 * One input in hand: its step is finished, or, for a step yielding several items (a kill dropping Miragul's
 * Robe and Head), enough of THAT item is held; the step itself is held only once every item it yields is.
 */
export function questInputDone(k: Pick<QuestGraphNode, 'state' | 'have' | 'need' | 'needLeft' | 'yields' | 'yieldsHave'>, item: string | undefined): boolean {
  if (questNodeFinished(k.state)) return true
  return item !== undefined && (k.yields?.length ?? 0) > 1 && questYieldHave(k, item) >= questNeedLeft(k)
}

/** "1 of 3 in hand" on an open step that takes two or more things, "2 of 3 in hand · 1 in bank" when some are held
 *  but not on you (owner 2026-12-08: "It's not in my hand it's in my bank"); '' otherwise. */
export function questInHand(n: Pick<QuestGraphNode, 'takes' | 'state'>): string {
  const t = n.takes ?? []
  if (t.length < 2 || questNodeFinished(n.state)) return ''
  const away = t.flatMap((x) => (x.done && x.away !== undefined ? [x.away] : []))
  const head = `${String(t.filter((x) => x.done && x.away === undefined).length)} of ${String(t.length)} in hand`
  return away.length === 0 ? head : `${head} · ${questAwaySummary(away)}`
}

/** A step that must be done more than once says so in words ("make 2, 1 held"); '' for one. The node's "0 / 2" beside "0 of
 *  4 in hand" read as two counts of one thing (owner 2026-12-16, "all the number are duplicated lol"). */
export function questMakeWords(n: Pick<QuestGraphNode, 'takes' | 'state' | 'need' | 'have'>): string {
  if (questInHand(n) === '' || n.need < 2) return ''
  return `make ${String(n.need)}` + (n.have > 0 ? `, ${String(n.have)} held` : '')
}

/**
 * The ONE count a graph node shows after its name: on a step taking several things how many of them are in hand, cut
 * shorter until the name keeps its room ("1 of 3 in hand · 1 in bank", "1 of 3 in hand", "1 of 3"; the hover has it all),
 * else `have` (questNodeHave's "2 / 4"), else the count in the name. `room` in characters, the name's included.
 */
export function questNodeTally(n: Pick<QuestGraphNode, 'takes' | 'state'>, x: { name: string; have: string; need: string }, room = NAME_ROOM): { text: string; inHand: boolean } {
  const full = questInHand(n)
  if (full === '') return { text: x.have === '' ? x.need : x.have, inHand: false }
  const bare = full.split(' · ')[0]
  const short = bare.replace(/ in hand$/, '')
  const fits = [full, bare].find((w) => x.name.length + w.length * COUNT_WIDTH <= room)
  return { text: fits ?? short, inHand: true }
}

/** A node's name line holds about this many of the name's bold characters (160 px at 7 px each). */
const NAME_ROOM = 23
/** The count's small characters against the name's bold ones. */
const COUNT_WIDTH = 0.8

/** One input's mark: ✓ on you, ○ not held, or its place ("In bank") when held but not on you. */
export const questInputMark = (x: Pick<QuestNodeInput, 'done' | 'away'>): string => (!x.done ? '○' : x.away === undefined ? '✓' : `▲ ${questAwayTag({ place: x.away })}:`)

/** The hover's lines: "Takes, 1 of 3 in hand:" then each input, ticked when done, its place when stored. */
export function questTakesLines(n: Pick<QuestGraphNode, 'takes' | 'state'>): string[] {
  const head = questInHand(n)
  if (head === '') return []
  return [`Takes, ${head}:`, ...(n.takes ?? []).map((x) => `${questInputMark(x)} ${x.label}`)]
}

/** "Gives: Miragul's Robe 1 / 1, Miragul's Head 0 / 1": each item an open step yielding several makes, with
 *  its own have / need (owner 2026-12-03: one Kill Miragul node for both, each counted); '' otherwise. */
export function questYieldsLine(n: Pick<QuestGraphNode, 'yields' | 'yieldsHave' | 'have' | 'need' | 'state'>): string {
  if (n.yields === undefined || n.yields.length < 2 || n.state === 'done') return ''
  return 'Gives: ' + n.yields.map((y) => `${y} ${String(questYieldHave(n, y))} / ${String(n.need)}`).join(', ')
}

/** One thing a step takes, in words, as the overlay's hover card draws it ("Book of Scale (0 of 1; from: Give
 *  … to Rysva To`Biath)"): questFocus.ts words it, questOverlay.ts carries it. */
export interface QuestHandOver {
  label: string
  done: boolean
  /** held, but not on you: "In bank" (questAway.ts), drawn yellow in place of the tick */
  away?: string
}

/** Kinds whose node is a step that makes its item (an intermediate item is keyed to the step yielding it). */
const MAKER_KINDS = new Set(['hand', 'kill', 'combine', 'talk'])

/** What a step gives: every item it yields, else its one item; [] for a step that yields nothing or a
 *  plain item row (the row is the item). A quest's own root names its rewards. */
export function questStepGives(n: Pick<QuestGraphNode, 'kind' | 'item' | 'yields' | 'rewards'>): string[] {
  if (!MAKER_KINDS.has(n.kind)) return []
  if (n.yields !== undefined && n.yields.length > 0) return [...n.yields]
  if (n.rewards !== undefined && n.rewards.length > 1) return [...n.rewards]
  return n.item === undefined ? [] : [n.item]
}
