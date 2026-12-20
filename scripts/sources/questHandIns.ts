/**
 * `QuestEntry.requiredItems` is every item link of a page's body: turn-ins, recipe ingredients
 * and items named in a tip, mixed. This says which is which, where the page does. PURE.
 *
 *   handIns    items the page says to hand over:
 *              - on a page with a checklist: what its steps hand over (`gives`), and the items of
 *                a block whose lead-in says they are handed in (`Turn-ins to [[Ulkar Jollkarek]]`);
 *              - on a page without one: what the walkthrough's instruction lines hand over and the
 *                linked items of any sentence that tells the player to hand them over (`Bring him
 *                some [[Dwarven Ale]].`), questWalkthrough.ts;
 *              - where those name none: a required item an NPC asks for by name in its own line
 *                (`... getted Nanrum three fire beetle eyes ...`), or a bold instruction names
 *                (`Upon handing him a Sabertooth Cub Canine ...`).
 *   mentioned  a required item that is not handed in or part of any step, and is an ingredient
 *              of another item the quest names (Bottle, of Bog Juice). Only that: an item with no
 *              such evidence is in neither list, its role unknown, and the tab shows it with
 *              `requiredItems` as it always did. (Calling the whole remainder "only mentioned" was
 *              measured wrong on 4 of 25 sampled pages, 2026-12-02: a hand-in the page words
 *              without a link, or in a sentence no rule reads, landed there.)
 */
import type { QuestItemNeed, QuestStep } from '../../src/shared/quests/types'
import type { Combine } from './questCombine'
import { numberOf } from './questLine'
import { boldLine, setApartLine, stripMarkup, TIP_RE, titleKey } from './questPage'

const SPEAKER_RE = /^[\s:*]*.{2,60}?\s+(?:says?|shouts?|replies|responds|exclaims)\b,?\s*['"](.*)$/i
/** A word of asking in an NPC's sentence: the item named beside it is what the NPC wants. */
const ASK_RE = /\b(?:bring|return|fetch|get\w*|give|hand|find|collect|retrieve|need|require|deliver|want|seek|obtain|gather)\w*\b/i
/** The clause in which the NPC is the one handing over: `I will hand you the Partisan pack.` What it names is not asked for. */
const TO_PLAYER_RE = /\bI\s+(?:will|shall)\s+(?:hand|give|grant|reward)\s+you\b[^,;.]*?(?=,|;|\.|\b(?:if|when|once)\b|$)/gi
const HAND_OVER_RE = /\b(?:hand(?:ing)?|giv(?:e|ing)|turn(?:ing)?[- ]in|bring(?:ing)?|return(?:ing)?|deliver(?:ing)?)\b/i

/** `Return one of these ...`: any one of several things, none of them a hand-in by itself. */
const ONE_OF_RE = /\bone of\b/i
/**
 * Where an italic line's sentence turns from what to hand over to an aside: what comes back (`for the
 * stackable, not lore, Wooden Shards`, `receive`, `reward`) or an earlier quest (`following the turn in of
 * the [[Aviak Chick Talon]]s`). An italic line is as often a tip as an instruction (`handing [[Captain
 * Rohand]] roughly 20 [[Brandy]]`): its tips are no ask either.
 */
const ITALIC_ASIDE_RE = /\b(?:for the|following|receives?|rewards?)\b/i

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** An item's name as an NPC would say it: any case, a plural `s`, an article dropped. */
function spokenName(item: string): RegExp {
  const bare = item.replace(/^(?:a|an|the)\s+/i, '').replace(/\s*\([^)]*\)\s*$/, '')
  return new RegExp(String.raw`(?:\b(\w+)\s+)?\b${escapeRe(bare)}(?:e?s)?\b`, 'i')
}

/** The sentences that ask for something: an NPC's own lines, and bold or italic instructions to hand something over. */
function askingSentences(wikitext: string): string[] {
  const out: string[] = []
  for (const line of wikitext.replace(/\r\n/g, '\n').split('\n')) {
    const said = SPEAKER_RE.exec(stripMarkup(line))
    const set = setApartLine(line)
    const italic = boldLine(line) === undefined
    if (said) out.push(...said[1].split(/(?<=[.!?])\s+/).map((s) => s.replace(TO_PLAYER_RE, ' ')).filter((s) => ASK_RE.test(s) && !ONE_OF_RE.test(s)))
    else if (set !== undefined) out.push(...stripMarkup(set).split(/(?<=[.!?])\s+/).map((s) => (italic ? s.split(ITALIC_ASIDE_RE)[0] : s)).filter((s) => HAND_OVER_RE.test(s) && !(italic && TIP_RE.test(s))))
  }
  return out
}

/** Required items an NPC's line asks for, or a bold instruction says to hand over, with the number said before the name. */
export function speechHandIns(wikitext: string, required: readonly string[]): QuestItemNeed[] {
  const sentences = askingSentences(wikitext)
  const out: QuestItemNeed[] = []
  for (const item of required) {
    const pattern = spokenName(item)
    // "the full partisan pack" names [[Full Partisan Pack]], not the [[Partisan Pack]] inside its name.
    const longer = required.filter((r) => r !== item && r.toLowerCase().includes(item.toLowerCase())).map(spokenName)
    const hit = sentences.map((s) => pattern.exec(longer.reduce((text, long) => text.replace(new RegExp(long.source, 'gi'), ' '), s))).find((m) => m !== null)
    if (!hit) continue
    const count = hit[1] === undefined ? undefined : numberOf(hit[1])
    out.push(count !== undefined && count > 1 ? { item, count } : { item })
  }
  return out
}

export interface HandInSplit {
  handIns?: QuestItemNeed[]
  mentioned?: string[]
}

/** Several lists as one, each item once with its highest count, in first-seen order and spelling. */
function merged(...lists: readonly (readonly QuestItemNeed[])[]): QuestItemNeed[] {
  const out = new Map<string, QuestItemNeed>()
  for (const n of lists.flat()) {
    const prev = out.get(titleKey(n.item))
    if (!prev || (n.count ?? 1) > (prev.count ?? 1)) out.set(titleKey(n.item), prev ? { ...n, item: prev.item } : n)
  }
  return [...out.values()]
}

/** Every item a step names in any role. */
function namedBySteps(steps: readonly QuestStep[]): Set<string> {
  const out = new Set<string>()
  for (const s of steps) {
    for (const n of [...(s.gives ?? []), ...(s.needs ?? [])]) out.add(titleKey(n.item))
    for (const r of s.receives ?? []) out.add(titleKey(r))
    if (s.container !== undefined) out.add(titleKey(s.container))
  }
  return out
}

export interface HandInSources {
  required: readonly string[]
  steps: readonly QuestStep[]
  /** the steps are the page's own checklist */
  fromChecklist: boolean
  /** on a set page: the steps' hand-ins summed over its parts (questTurnIn.ts) */
  summed?: QuestItemNeed[]
  /** items of checklist blocks whose lead-in says they are handed in */
  turnIns: readonly QuestItemNeed[]
  /** hand-ins the page's own sentences state (questWalkthrough.ts `proseHandIns`) */
  prose: () => QuestItemNeed[]
  /** hand-ins the NPC's lines ask for (`speechHandIns`) */
  speech: () => QuestItemNeed[]
  /** the ingredients of an item's recipes (items.json), [] when it has none */
  ingredientsOf: (item: string) => readonly string[]
  /** combines the page states whose result it says to hand in (questCombine.ts) */
  combines?: () => readonly Combine[]
}

interface HandInsRead {
  list: QuestItemNeed[]
  /** the list is what the NPC's speech asks for, the last resort */
  fromSpeech: boolean
}

/** What the page says is handed over. */
function handInsOf(src: HandInSources): HandInsRead {
  const fromSteps = src.steps.flatMap((s) => s.gives ?? [])
  if (src.summed !== undefined) return { list: merged(src.summed, src.turnIns), fromSpeech: false }
  // A checklist that only lists what to obtain: the hand-in is in the page's own sentences (`Hand Joyce the [[Stone Marker]], ...`).
  const listed = src.fromChecklist ? merged(fromSteps, src.turnIns) : []
  if (src.fromChecklist) return { list: listed.length > 0 ? listed : merged(src.prose()), fromSpeech: false }
  const stated = merged(fromSteps, src.prose())
  return stated.length > 0 ? { list: stated, fromSpeech: false } : { list: merged(src.speech()), fromSpeech: true }
}

/**
 * On a page whose steps hand nothing over (the hand-ins are read from its sentences or the NPC's
 * speech): a combine whose result the page says to hand in makes the result the hand-in, and what it
 * consumed is none (questCombine.ts). Items its line consumes go; with hand-ins read from speech and
 * one such combine on the page, every speech item goes (the NPC lists what goes in the container).
 */
function withCombines(read: HandInsRead, src: HandInSources): QuestItemNeed[] {
  if (src.fromChecklist || src.steps.some((s) => s.kind === 'give')) return read.list
  let list = read.list
  const combines = src.combines?.() ?? []
  // with hand-ins read from speech, the NPC listed what goes in the ONE container the page combines
  const wipe = read.fromSpeech && combines.length === 1
  for (const c of combines) {
    const result = titleKey(c.result)
    list = list.filter((h) => titleKey(h.item) === result || (!c.consumed.has(titleKey(h.item)) && !wipe))
    if (!list.some((h) => titleKey(h.item) === result)) list = [...list, { item: c.result }]
  }
  return list
}

/** Split a quest's required items. */
export function splitHandIns(src: HandInSources): HandInSplit {
  const handIns = withCombines(handInsOf(src), src)
  const taken = new Set([...handIns.map((h) => titleKey(h.item)), ...namedBySteps(src.steps)])
  // What a named item is made of: every required item, hand-in and step item, one recipe level down.
  const parts = new Set([...src.required, ...handIns.map((h) => h.item)].flatMap((item) => src.ingredientsOf(item)).map(titleKey))
  const mentioned = src.required.filter((r) => !taken.has(titleKey(r)) && parts.has(titleKey(r)))
  const out: HandInSplit = {}
  if (handIns.length > 0) out.handIns = handIns
  if (mentioned.length > 0) out.mentioned = mentioned
  return out
}
