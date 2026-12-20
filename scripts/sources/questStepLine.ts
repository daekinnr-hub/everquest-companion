/**
 * One checklist line -> one step: its kind, who, what is handed over, what comes back. PURE.
 *
 * The lines are the wiki editors' own shorthand. Read on the 165 quests whose page carries a
 * `{{CheckboxList}}` (2026-12-02), 2,327 steps: an item to get 1,221 (most of them a bare
 * `2x [[Enchanted Platinum Bar]]`), a hand-in 385, a kill 197, a talk 79, a combine 49, a place to
 * go 33, a loot 22, a standing 15, a purchase 7, and 319 lines no rule reads. Each reader below
 * takes one shape:
 *
 *   Turn in 4x [[Drom's Champagne]] to [[Tykar Renlin]] in East Freeport (to receive [[Bunker Cell #1]])
 *   Give [[Giz X`Tin]] in [[Kithicor Forest]] Faelin`s Ring to receive a [[Dark Metal Coin]].
 *   Kill [[Xicotl]] in Mistmoore Castle (to loot [[Glowing Sword Hilt]])
 *   Loot [[Putrid Bile]] from a [[a fire drake]] in [[Lavastorm Mountains]].
 *   Say "What Components" to [[Forpar Fizfla]] in [[Steamfont Mountains]], Receive [[Forpar's Note to Himself]].
 *   Combine both hilts and both blades in [[Red Scabbard]] to receive the [[Jagged Blade of War]].
 *
 * A link's place in the sentence decides what it is (questNames.ts says what it can be). A name
 * written short ("Juice", "to Merko") is read through what the checklist named before
 * (questStepMemory.ts) and left out when that is not clear. Nothing is taken from a line the
 * rules do not read: it stays a step of kind `other` with its text.
 */
import type { QuestFactionGate, QuestItemNeed, QuestStepKind } from '../../src/shared/quests/types'
import { countAround, display, linksIn, locIn, normalizeLine, tokenize, withoutMarks } from './questLine'
import type { LineLink } from './questLine'
import { factionGateIn } from './questFactionGate'
import { mobAtStart, splitLead, splitZone } from './questStepLead'
import { coinOf, firstSentence, itemLike, itemPage, known, M, MARK_G, npcLike, prereqIn, re, scope, zoneIn } from './questStepShared'
import type { Fields, Line, LineContext, StepDraft } from './questStepShared'
import { talkWords } from './questStepSaid'

export type { LineContext, StepDraft }

const markAt = (text: string): RegExpExecArray | null => re(`^(?:the\\s+|a\\s+|an\\s+)?${M}`).exec(text)

// ---- the verb ---------------------------------------------------------------------------------

export type Verb = QuestStepKind | 'bare' | 'receive' | 'make'

/** Each act's opening verbs, in the order they are tried (questWalkthrough.ts reads prose sentences that open with one). */
export const VERBS: [RegExp, Verb][] = [
  [/^(?:talk to,? and kill|find and kill|kill|slay|defeat|hunt)\b/i, 'kill'],
  [/^(?:turn in in|turn in|turn|hand in|hand over|hand|give|deliver|bring|take|trade|offer)\b/i, 'give'],
  [/^(?:say|tell|ask|hail|talk to|talk with|talk|speak with|speak to|speak)\b/i, 'talk'],
  [/^(?:loot|pick up|retrieve|grab)\b/i, 'loot'],
  [/^(?:purchase|buy)\b/i, 'buy'],
  [/^combine\b/i, 'craft'],
  [/^receive\b/i, 'receive'],
  [/^(?:brew\/obtain|bake\/obtain|craft\/obtain|obtain|get|acquire|collect|gather|farm|forage|fish for|fish up)\b/i, 'get'],
  [/^(?:craft|create|make(?!\s+sure)|brew|bake|smith|sew|tailor|fletch|forge)\b/i, 'make'],
  [/^(?:go to|head to|travel to|run to|return to|find|locate|enter|zone into)\b/i, 'travel']
]

const NUMBER_TWICE_RE = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*\(\d{1,3}\)/gi
/** `(optional) Hail ...`, and `OR Kill [[Kazen Fecae]]`: another way to do the line before, not a step of the chain. */
export const OPTIONAL_RE = /^\W*(?:optional|or)\b\W*/i
export const FILLER_RE = /^(?:\d{1,2}[.)]\s+)?(?:(?:then|next|now|finally|first|also|afterwards?|lastly)\b[,:]?\s*)?/i
const BARE_RE = re(`^(?:\\d{1,4}\\s*x?\\s+)?(?:(?:[Aa]n?|[Tt]he|[Ss]ome)\\s+)?(?:[A-Z][a-z]+\\s+)?${M}`, '')
const BARE_TAIL_RE = /^\s*(?:$|[(:,.;-]|x\s*\d|from\b|s\b)/i

/** `2x [[Enchanted Platinum Bar]]`, `A [[Star Ruby]] may be purchased ...`: a line that opens with an item. */
function isBare(line: Line, body: string): boolean {
  const m = BARE_RE.exec(body)
  if (!m) return false
  const link = line.tok.links[Number(m[1])]
  const names = line.ctx.names
  if (names.isItem(link.target)) return true
  return !known(names, link.target) && BARE_TAIL_RE.test(body.slice(m[0].length))
}

function verbOf(line: Line, body: string): { verb: Verb; rest: string; word: string } {
  for (const [pattern, verb] of VERBS) {
    const m = pattern.exec(body)
    if (m) return { verb, rest: body.slice(m[0].length).trim(), word: m[0] }
  }
  return { verb: isBare(line, body) ? 'bare' : 'other', rest: body, word: '' }
}

// ---- what a step yields -----------------------------------------------------------------------

const RECEIVE = String.raw`\(?\s*\bto\s+(?:receive|recieve|receieve|get|obtain|loot|yield|make|create|acquire|produce|form)\b|\brewards?\s+you\b(?:\s+with)?|\b(?:will\s+)?results?\s+in\b|\b(?:will\s+)?(?:gets?|earns?|grants?|nets?)\s+you\b|[,.;:–-]["']?\s*(?:and\s+|you\s+|then\s+)?(?:receive|recieve|receieve)s?\b:?|\b(?:and|then|you|you'll|will)\s+(?:receive|recieve|receieve|get back)s?\b|\brec(?:ei|ie)ve:|\bin (?:exchange|return) for\b|\b(?:for|as)\s+(?:your|a|the)\s+(?:final\s+)?reward\b|\b(?:he|she|they|and)\s+(?:will\s+)?(?:give|hand|return)s?\s+(?:you|it|them)\b(?:\s+back)?|\b(?:and\s+)?you(?:'ll| will)?\s+get\b`
const FOR_LINK = String.raw`\bfor\s+(?:a\s+|an\s+|the\s+|your\s+|another\s+)?(?:\w+\s+of\s+)?(?=\uE000)`
const RECEIVE_RE = re(RECEIVE)
const GIVE_RECEIVE_RE = re(String.raw`${RECEIVE}|\band\s+get\b|${FOR_LINK}`)
const KILL_RECEIVE_RE = re(String.raw`${RECEIVE}|(?:,\s*|\band\s+|\bthen\s+)?\bloots?\b|${FOR_LINK}`)
const TALK_RECEIVE_RE = re(String.raw`${RECEIVE}|\b(?:and|to)\s+(?:get|acquire)\b`)
/** Where a combine's result starts: `to craft the [[Iksar Left Hand]]`, `for [[Full Sack for Master]]`, `into a [[Full Satchel]]`. */
const COMBINE_RECEIVE_RE = re(String.raw`${RECEIVE}|\bto\s+(?:craft|forge|fashion|brew|bake)\b|${FOR_LINK}|\binto\b|\b(?:it\s+)?becomes\b`)
/** Where the things a step yields stop: a note in brackets, a spawn, a second sentence. */
const YIELD_STOP_RE = /\(|\bspawn|\bfrom\b|\bcaus|;|\.\s+\S|\bthen\b|\bwhich\b/i

function splitAtReceive(text: string, pattern: RegExp): { head: string; tail?: string } {
  const m = pattern.exec(text)
  return m ? { head: text.slice(0, m.index), tail: text.slice(m.index + m[0].length) } : { head: text }
}

/** The items a stretch names by link, each once. */
function itemsIn(line: Line, text: string | undefined): string[] {
  if (text === undefined) return []
  const stop = text.search(YIELD_STOP_RE)
  const seg = stop < 0 ? text : text.slice(0, stop)
  const out = linksIn(seg, line.tok.links)
    .filter((l) => itemLike(line.ctx.names, l))
    .map((l) => l.target)
  return [...new Set(out)]
}

/** A yield written with no link: the page's own item, spelled out (`for the Symbol of the Apprentice`). */
function plainYield(line: Line, tail: string): string | undefined {
  const stop = tail.search(YIELD_STOP_RE)
  const dash = tail.indexOf(' -- ')
  const seg = (stop < 0 ? tail : tail.slice(0, stop)).slice(0, dash < 0 ? undefined : dash)
  return seg.includes(M[0]) ? undefined : (line.ctx.memory.namedItem(seg) ?? itemPage(line.ctx.names, seg))
}

function yieldsOf(line: Line, tail: string | undefined): string[] {
  const linked = itemsIn(line, tail)
  const plain = linked.length === 0 && tail !== undefined ? plainYield(line, tail) : undefined
  return plain === undefined ? linked : [plain]
}

const PLAIN_FOR_RE = /\bfor\s+(?:a|an|the|your)\s+(?=[A-Z])/

/** `Give the Head to Kazen Fecae for the Symbol of the Apprentice`: cut at "for" only when a page item follows it. */
function plainFor(line: Line, rest: string): { head: string; tail: string } | undefined {
  const m = PLAIN_FOR_RE.exec(rest)
  if (!m) return undefined
  const tail = rest.slice(m.index + m[0].length)
  return plainYield(line, tail) === undefined ? undefined : { head: rest.slice(0, m.index), tail }
}

// ---- what a step takes ------------------------------------------------------------------------

const PIECE_SPLIT_RE = /\s*(?:,\s*(?:and\s+)?|\s+and\s+|\s*&\s*|\s+\+\s+|\s+plus\s+)\s*/i

interface Things {
  items: QuestItemNeed[]
  coin?: string
  /** a piece named nothing known */
  unread?: boolean
}

/** The linked items of one piece, with the count written beside each. */
function linkedItems(line: Line, piece: string): QuestItemNeed[] {
  const out: QuestItemNeed[] = []
  for (const m of piece.matchAll(MARK_G)) {
    const link = line.tok.links[Number(m[1])]
    if (!itemLike(line.ctx.names, link)) continue
    const count = countAround(piece.slice(0, m.index), piece.slice(m.index + m[0].length))
    out.push(count === undefined ? { item: link.target } : { item: link.target, count })
  }
  return out
}

/** A piece that names a thing (`a ruby`, `the two notes`), not a trailing clause (`looted from the bats`). */
const NAMED_THING_RE = /^(?:the|a|an|your|his|her|both|all|this|\d+x?|two|three|four|five|six)\s+(?:[\w`'-]+\s*){1,4}$/i

/** A piece with no link: a short form of what the checklist named, else an item page's title written out. */
function resolved(line: Line, plain: string): QuestItemNeed[] {
  const known = line.ctx.memory.resolveItems(plain, line.ctx.part)
  const page = known.length === 0 ? itemPage(line.ctx.names, plain) : undefined
  return page === undefined ? known : [{ item: page }]
}

/** One piece of a hand-in list: coin, linked items, or a short form the checklist named before. */
function readThing(line: Line, piece: string, into: Things): void {
  const plain = withoutMarks(piece)
  const coin = coinOf(plain)
  if (coin !== undefined) {
    into.coin ??= coin
    return
  }
  const linked = linkedItems(line, piece)
  const found = linked.length > 0 ? linked : resolved(line, plain)
  if (found.length === 0 && NAMED_THING_RE.test(plain.trim())) into.unread = true
  for (const need of found) if (!into.items.some((i) => i.item === need.item)) into.items.push(need)
}

function thingsOf(line: Line, text: string): Things {
  const into: Things = { items: [] }
  // `10,000 gold` is one number, not two pieces; so is `2,000pp`, its unit run on (The Etched Stone).
  const whole = text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
  for (const piece of whole.split(PIECE_SPLIT_RE)) if (piece.trim()) readThing(line, piece.trim(), into)
  return into
}

/** The things of a hand-in: outside brackets first; a bracketed list ("the three items (A, B and C)") when that names none. */
function readThings(line: Line, text: string): Things {
  // "both the chain and key": "both" joins the two and counts neither. Before a plural it counts ("both hilts").
  const seg = text.replace(/\bboth\s+(?=(?:the\s+)?[a-z]+(?<!s)\s+and\b)/i, ' ')
  const outside = thingsOf(line, seg.replace(/\([^)]*\)/g, ' '))
  if (outside.items.length > 0 || outside.coin !== undefined) return outside
  const listed = LISTED_IN_BRACKETS_RE.exec(seg)
  return listed ? thingsOf(line, listed[1]) : outside
}

/** `the three purified items (A, B, and C)`: brackets that spell out a counted or unnamed lot. */
const LISTED_IN_BRACKETS_RE = /\b(?:items|pieces|things|components|parts|following|two|three|four|five|six|all|both)\b[^()]*\(([^)]*)\)/i

// ---- who a step is with -----------------------------------------------------------------------

const TO_RE = re(String.raw`\b(?:to|into)\s+(?:the\s+|a\s+|an\s+|his\s+\w+\s+|your\s+)?(?:${M}|([A-Z][\w\x60']*(?:\s+[A-Z][\w\x60']*){0,3}))`, 'g')
const CLAUSE_END_RE = /\bto spawn\b|\bspawning\b|\bcaus(?:es|ing)\b|\.\s|;|\bthen\b/i

/** A plain name after "to": the longest run of its words that is one known NPC. */
function plainNpc(line: Line, words: string): string | undefined {
  const parts = words.split(/\s+/)
  for (let n = parts.length; n > 0; n--) {
    const npc = line.ctx.memory.resolveNpc(parts.slice(0, n).join(' '))
    if (npc) return npc
  }
  // A name the checklist has not used, written in full: a mob page of exactly that name, and no place.
  return mobAtStart(line, words)
}

/** The first `to <NPC>` of a stretch: the NPC and where the phrase starts. */
function toNpc(line: Line, text: string): { npc: string; at: number } | undefined {
  for (const m of text.matchAll(TO_RE)) {
    const link = m[1] === undefined ? undefined : line.tok.links[Number(m[1])]
    const npc = link ? (npcLike(line.ctx.names, link) ? link.target : undefined) : plainNpc(line, m[2])
    if (npc) return { npc, at: m.index }
  }
  return undefined
}

const THING_START_RE = re(String.raw`^\s*(?:\([^)]*\)\s*)?(?:in\b|the\b|your\b|his\b|her\b|a\b|an\b|both\b|all\b|\d|${M})`)

/** `Give [[NPC]] the [[Item]]`: is the link that opens the hand-in the one who takes it? */
function opensWithNpc(line: Line, link: LineLink, after: string): boolean {
  const names = line.ctx.names
  if (names.isNpc(link.target)) return !names.isItem(link.target) || toNpc(line, after) === undefined
  if (known(names, link.target)) return false
  return THING_START_RE.test(after) && toNpc(line, after) === undefined
}

interface Receiver {
  npc?: string
  things: string
}

const IN_LINK_RE = re(String.raw`^\s*(?:in|at)\s+(?:the\s+)?${M}\s*`)
const IN_PLAIN_RE = /^\s*in\s+(?:the\s+)?(?=[A-Z])/

/**
 * `Give [[NPC]] in North Kaladim the Jade Reaver`, `Give [[Moodoro Finharn]] at [[Crow's Pub &
 * Casino]] 2 gold`: the things start after where the NPC stands. A link there is a place whatever
 * page it is.
 */
function afterPlace(line: Line, text: string): string {
  const linked = IN_LINK_RE.exec(text)
  if (linked) return text.slice(linked[0].length)
  const plain = IN_PLAIN_RE.exec(text)
  const zone = plain ? line.ctx.names.zoneAtStart(text.slice(plain[0].length)) : undefined
  return plain && zone ? text.slice(plain[0].length + zone.length) : text
}

/** Who takes a hand-in and which stretch names the things: `Give [[NPC]] X`, `Give him X`, `Give X to [[NPC]]`. */
function findReceiver(line: Line, head: string): Receiver {
  const h = head.replace(/^\s*to\s+(?=\uE000)/i, '').trim()
  // "Give them the X": them is who takes it. "Turn them in to [[NPC]]": them is what is handed over.
  const pronoun = /^(?:him|her|them(?!\s+(?:to|in|into|back|all)\b))\b\s*/i.exec(h)
  if (pronoun) return { npc: line.leadNpc, things: h.slice(pronoun[0].length) }
  const first = markAt(h)
  if (first) {
    const link = line.tok.links[Number(first[1])]
    const after = h.slice(first[0].length)
    if (opensWithNpc(line, link, after)) return { npc: link.target, things: afterPlace(line, after) }
  } else {
    const plain = line.ctx.memory.npcAtStart(h)
    if (plain && toNpc(line, h) === undefined) return { npc: plain.name, things: afterPlace(line, h.slice(plain.length)) }
  }
  const to = toNpc(line, h)
  return to ? { npc: to.npc, things: h.slice(0, to.at) } : { npc: line.leadNpc, things: h }
}

/** The NPC a kill or a talk names first: a link, else a short name the checklist used before. */
function firstNpc(line: Line, head: string): string | undefined {
  const names = line.ctx.names
  const link = linksIn(head, line.tok.links).find((l) => names.isNpc(l.target) || !known(names, l.target))
  if (link) return link.target
  const plain = head.replace(/^(?:to\s+)?(?:(?:the|a|an|him|her)\s+)*(?:\[\d+\]\s*)?/i, '')
  return line.ctx.memory.npcAtStart(plain)?.name
}

// ---- the readers ------------------------------------------------------------------------------

function clip(text: string): string {
  const end = text.search(CLAUSE_END_RE)
  return end < 0 ? text : text.slice(0, end)
}

function readGive(line: Line, rest: string): Fields {
  const marked = splitAtReceive(rest, GIVE_RECEIVE_RE)
  const cut = marked.tail === undefined ? (plainFor(line, rest) ?? marked) : marked
  const who = findReceiver(line, cut.head)
  const things = readThings(line, clip(who.things))
  const receives = yieldsOf(line, cut.tail)
  if (who.npc === undefined && things.items.length === 0 && things.coin === undefined) return { kind: 'other', receives }
  return { kind: 'give', npc: who.npc, gives: things.items, coin: things.coin, receives, unread: things.unread }
}

const KILLED_RE = re(String.raw`^(?:(?:the|a|an)\s+)*(?:\[\d+\]\s*)?${M}`)

function readKill(line: Line, rest: string): Fields {
  const cut = splitAtReceive(rest, KILL_RECEIVE_RE)
  // The link right after the verb is who dies, whatever else carries the name (`Kill [[Cazic-Thule]]`: a god and a zone).
  const direct = KILLED_RE.exec(cut.head)
  const named = direct ? line.tok.links[Number(direct[1])] : undefined
  const npc = named && !line.ctx.names.isItem(named.target) ? named.target : firstNpc(line, cut.head)
  return { kind: 'kill', npc, receives: itemsIn(line, cut.tail) }
}

function readTalk(line: Line, rest: string, word = ''): Fields {
  const cut = splitAtReceive(rest, TALK_RECEIVE_RE)
  // Who is spoken to stands before what the words set off: `say "..." to spawn [[Eejag]]`.
  const npc = firstNpc(line, clip(cut.head)) ?? line.leadNpc
  const say = talkWords(line, word, rest)
  const receives = itemsIn(line, cut.tail)
  if (npc === undefined && say === undefined) return { kind: 'other', receives }
  return { kind: 'talk', npc, say, receives }
}

const FROM_RE = re(String.raw`\b(?:from|off of|off|dropped by|drops? (?:from|off of|off))\s+(?:either\s+)?(?:(?:the|a|an|any)\s+)*${M}`)
const PLACE_RE = /\b(?:in|at|on|near|inside|under)\b/i

const LAST_MARK_RE = re(`${M}(?!.*${M})`)
/** How far after the item its source may be named: `[[Rune of Clay]] (Top) - From [[Findlegrob]]`. */
const FROM_GAP = 30

/**
 * The mob an item is said to come from: `from [[a fire drake]]`, `Drops off of [[Maugarim]]`. The
 * phrase must follow the item it is about: `Collect [[Juliah's Head]]: kill ... after giving her the
 * Ring from [[Doldigun]]` names the ring's source, not the head's.
 */
function fromNpc(line: Line, text: string): string | undefined {
  const m = FROM_RE.exec(text)
  if (!m) return undefined
  const before = text.slice(0, m.index)
  const item = LAST_MARK_RE.exec(before)
  const gap = item ? before.slice(item.index + item[0].length) : before
  if (gap.length > FROM_GAP || /[:;.]/.test(gap)) return undefined
  const link = line.tok.links[Number(m[1])]
  return line.ctx.names.isNpc(link.target) ? link.target : undefined
}

/** A second act on the same line ends the first: `Loot [[Elixir]] and give to Tain to receive ...`. */
const NEXT_ACT_RE = /\b(?:and|then)\s+(?:immediately\s+)?(?:give|hand|turn|take|bring|right-click|combine)\b/i

function readLoot(line: Line, rest: string): Fields {
  const next = NEXT_ACT_RE.exec(rest)
  const own = next ? rest.slice(0, next.index) : rest
  const from = /\b(?:from|off)\b/i.exec(own)
  const before = from ? own.slice(0, from.index) : own
  const place = PLACE_RE.exec(before)
  const receives = itemsIn(line, place ? before.slice(0, place.index) : before)
  const npc = fromNpc(line, own)
  return { kind: npc === undefined ? 'loot' : 'kill', npc, receives }
}

const NEED_STOP_RE = /\b(?:from|off|via|through|by|in|at|on|as|dropped|drops?|using|with|which|that|for|may|can|is|are)\b|[,(.;:]|\s-\s/i
const KILLING_RE = re(String.raw`(?:\bby killing|[:,]\s*kill)\s+(?:the\s+)?${M}`)

/** The items the opening clause of a line names: `Obtain 2x [[A]] and [[B]] from ...`. */
function needsIn(line: Line, text: string): QuestItemNeed[] {
  const stop = text.search(NEED_STOP_RE)
  return linkedItems(line, stop < 0 ? text : text.slice(0, stop))
}

function readGet(line: Line, rest: string, kind: 'get' | 'buy'): Fields {
  const cut = splitAtReceive(rest, RECEIVE_RE)
  const needs = needsIn(line, cut.head)
  const receives = itemsIn(line, cut.tail)
  const killed = KILLING_RE.exec(cut.head)
  if (killed) {
    return { kind: 'kill', npc: line.tok.links[Number(killed[1])].target, receives: needs.map((n) => n.item) }
  }
  if (/\bcombine\b/i.test(cut.head)) return { kind: 'craft', needs, receives }
  return { kind, npc: fromNpc(line, cut.head), needs, receives }
}

const LEAD_COUNT_RE = /^(\d{1,4})\s*x?\s+/i

/** The note of an item line that says the item is had by handing something over: `(Give 1 [[Bar]] to [[Ostorm]].)`. */
const HOW_GIVE_RE = /[(:–-]\s*(?:(?:obtained|received|acquired|gotten)\s+(?:by|from)\s+)?(?:give|giving|hand|handing|trade|trading|turn in|turning in)\s+(?!in\b)/i
const EACH_RE = /\b(?:for|per)\s+each\b/i

/**
 * `[[Icon of the Reverent]] (Give [[Lianna's Flute]] to [[Lianna]] in the [[Rathe Mountains]] ...)`:
 * the hand-in that yields the line's item. Only with an NPC and a named thing; `for each bar needed`
 * multiplies what is handed over by the number of the item wanted.
 */
function howGiven(line: Line, rest: string, needs: QuestItemNeed[]): Fields | undefined {
  const how = HOW_GIVE_RE.exec(rest)
  if (!how || needs.length !== 1) return undefined
  const note = rest.slice(how.index + how[0].length)
  const g = readGive(line, note)
  if (g.kind !== 'give' || g.npc === undefined || !g.gives?.length || g.gives.some((x) => x.item === needs[0].item)) return undefined
  const times = EACH_RE.test(note) ? (needs[0].count ?? 1) : 1
  const gives = g.gives.map((x) => (times > 1 ? { item: x.item, count: (x.count ?? 1) * times } : x))
  return { kind: 'give', npc: g.npc, gives, coin: g.coin, receives: [needs[0].item], wanted: needs }
}

/** A line that opens with an item: the item is what the step needs. */
function readBare(line: Line, rest: string): Fields {
  const lead = LEAD_COUNT_RE.exec(rest)
  const needs = needsIn(line, rest)
  if (lead && needs.length > 0 && needs[0].count === undefined && Number(lead[1]) > 1) needs[0].count = Number(lead[1])
  return howGiven(line, rest, needs) ?? { kind: 'get', npc: fromNpc(line, rest), needs }
}

/** `in the [[Shiny Tin Bowl]]`; not `in the [[Droga Jail]] Pottery Wheel`, where the link is part of a longer name. */
const CONTAINER_RE = re(String.raw`\bin\s+(?:the\s+|a\s+|an\s+|your\s+)?${M}(?=\s*(?:$|[,.;(]|to\b|and\b))`)

function readCombine(line: Line, rest: string): Fields {
  const cut = splitAtReceive(rest, COMBINE_RECEIVE_RE)
  const inAt = CONTAINER_RE.exec(cut.head)
  const box = inAt ? line.tok.links[Number(inAt[1])] : undefined
  const plainIn = /\bin\b/i.exec(cut.head)
  const inputs = inAt ? cut.head.slice(0, inAt.index) : plainIn ? cut.head.slice(0, plainIn.index) : cut.head
  const container = box && !line.ctx.names.isZone(box.target) ? box.target : undefined
  return { kind: 'craft', container, needs: readThings(line, inputs).items, receives: itemsIn(line, cut.tail) }
}

const MADE_FROM_RE = /\(\s*(?:from|using|with)\b([^)]*)\)/i

/** `Smith a [[Knife]] (from a [[Hide]], [[Rock]], and a [[Horn]])`: the product, and what it is made of. */
function readMake(line: Line, rest: string): Fields {
  const cut = splitAtReceive(rest, RECEIVE_RE)
  const made = needsIn(line, cut.head).map((n) => n.item)
  const from = MADE_FROM_RE.exec(cut.head)
  return { kind: 'craft', needs: from ? linkedItems(line, from[1]) : [], receives: [...new Set([...made, ...itemsIn(line, cut.tail)])] }
}

function readReceive(line: Line, rest: string): Fields {
  return { kind: 'other', receiveOnly: true, receives: yieldsOf(line, rest) }
}

/** The longest line no rule reads whose "to receive" is still taken at its word. */
const MAX_OTHER = 160

/** A line no rule reads keeps what it plainly yields; a long one, or a warning ("do NOT turn in ... to receive"), keeps nothing. */
function readOther(line: Line, rest: string): Fields {
  const cut = splitAtReceive(rest, RECEIVE_RE)
  const plain = rest.length <= MAX_OTHER && !/\b(?:not|never|don't|cannot|can't)\b/i.test(cut.head)
  return { kind: 'other', receives: plain ? itemsIn(line, cut.tail) : [] }
}

/** `Find [[Lord Grimrot]] in ...`: who to go to is named before the line moves on (`Run to Rivervale and buy ... then kill the [[Master Brewer]]` names nobody to go to). */
function readTravel(line: Line, rest: string): Fields {
  const here = rest.search(/,|\bthen\b|\bbuy\b|\bkill\b|\bgive\b/i)
  const npc = linksIn(here < 0 ? rest : rest.slice(0, here), line.tok.links).find((l) => line.ctx.names.isNpc(l.target))
  // `Return to Shazda Asad`: a short name the page used before.
  const plain = npc ? undefined : line.ctx.memory.npcAtStart(rest.replace(/^(?:the|a|an)\s+/i, ''))?.name
  return { kind: 'travel', npc: npc?.target ?? plain, receives: itemsIn(line, splitAtReceive(rest, RECEIVE_RE).tail) }
}

function readByVerb(line: Line, verb: Verb, rest: string, word = ''): Fields {
  switch (verb) {
    case 'give':
      return readGive(line, rest)
    case 'kill':
      return readKill(line, rest)
    case 'talk':
      return readTalk(line, rest, word)
    case 'loot':
      return readLoot(line, rest)
    case 'get':
    case 'buy':
      return readGet(line, rest, verb)
    case 'bare':
      return readBare(line, rest)
    case 'craft':
      return readCombine(line, rest)
    case 'make':
      return readMake(line, rest)
    case 'receive':
      return readReceive(line, rest)
    case 'travel':
      return readTravel(line, rest)
    default:
      return readOther(line, rest)
  }
}

// ---- what every kind shares -------------------------------------------------------------------

/** What the line named, kept for the lines after it. */
function remember(line: Line, f: Fields): void {
  const { names, memory, part } = line.ctx
  const counts = new Map([...(f.needs ?? []), ...(f.wanted ?? [])].map((n) => [n.item, n.count]))
  for (const link of line.tok.links) {
    if (link.target === f.npc || (names.isNpc(link.target) && !names.isItem(link.target))) memory.noteNpc(link.target)
    else if (itemLike(names, link)) memory.noteItem(link.target, part, counts.get(link.target))
  }
  if (f.npc !== undefined) memory.noteNpc(f.npc)
  // What a line yields in plain words is known from here on too ("the Symbol", one line later).
  for (const r of f.receives ?? []) memory.noteItem(r, part, counts.get(r))
  for (const g of f.gives ?? []) memory.markGiven(g.item)
}

const HEADING_KINDS = new Set<QuestStepKind>(['other', 'travel'])

function headingLike(f: Fields): boolean {
  if (f.receiveOnly) return false
  if (HEADING_KINDS.has(f.kind)) return (f.receives ?? []).length === 0
  return f.kind === 'get' && f.npc === undefined && (f.receives ?? []).length === 0
}

/** The standing is said in passing, inside brackets (`Collect 6 reports ... (turn in is KINDLY or better)`): the line is not about it. */
function inBrackets(text: string, gate: QuestFactionGate): boolean {
  const before = text.slice(0, Math.max(0, text.indexOf(gate.text)))
  return (before.match(/\(/g) ?? []).length > (before.match(/\)/g) ?? []).length
}

interface Settled {
  gate: QuestFactionGate | undefined
  verb: Verb
  text: string
}

const isEmpty = (f: Fields): boolean => (f.needs ?? []).length === 0 && f.npc === undefined && (f.receives ?? []).length === 0
const ABOUT_STANDING = new Set<QuestStepKind>(['get', 'other', 'travel'])

/** A line that reads as nothing but a standing to have is a `faction` step. */
function isFactionStep(f: Fields, s: Settled): boolean {
  return s.gate !== undefined && !inBrackets(s.text, s.gate) && isEmpty(f) && ABOUT_STANDING.has(f.kind)
}

function settle(f: Fields, s: Settled): QuestStepKind {
  // A hand-in is a hand-in whatever standing its line asks for; the standing is the step's gate.
  if (s.verb === 'give' && s.gate !== undefined) return 'give'
  // Nobody to kill named: what the line says is what to loot, if anything.
  if (f.kind === 'kill' && f.npc === undefined) return (f.receives ?? []).length > 0 ? 'loot' : 'other'
  if (isFactionStep(f, s)) return 'faction'
  if ((f.kind === 'get' || f.kind === 'buy') && isEmpty(f)) return 'other'
  return f.kind
}

/** Drop the empty lists and unset fields, so the data states only what the line did. */
function tidy(d: StepDraft): StepDraft {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined || (Array.isArray(v) && v.length === 0)) continue
    out[k] = v
  }
  return out as unknown as StepDraft
}

interface Read {
  verb: Verb
  f: Fields
}

function readBody(line: Line, body: string): Read {
  const { verb, rest, word } = verbOf(line, body)
  return { verb, f: readByVerb(line, verb, rest, word) }
}

const LATER_GIVE_RE = /[.!]\s+((?:give|hand in|hand|turn in)\b[^.]*)/i

/**
 * `Go to Duriek. Open trade window ... Give the [[Ghoulbane]], the [[Soul Leech]] ...`: a line whose
 * opening sentence is no act of its own, and which goes on to a hand-in, is that hand-in. Whoever the
 * opening sent the player to is who takes it.
 */
function laterGive(line: Line, whole: string, first: Read): Read | undefined {
  const { f } = first
  const idle = (f.kind === 'other' || f.kind === 'travel') && (f.receives ?? []).length === 0
  const later = idle ? LATER_GIVE_RE.exec(whole) : null
  if (!later) return undefined
  // "him" is whoever the sentences before named: the NPC the opening read, else the last one they link.
  const names = line.ctx.names
  const linked = linksIn(whole.slice(0, later.index), line.tok.links).filter((l) => names.isNpc(l.target) && !names.isItem(l.target) && !names.isZone(l.target))
  line.leadNpc ??= f.npc ?? linked.at(-1)?.target
  line.ledIn = true
  const give = readBody(line, later[1])
  return give.f.kind === 'give' ? give : undefined
}

/** Read one checklist line. `ctx.memory` learns what the line named. */
export function readStepLine(raw: string, ctx: LineContext): StepDraft {
  const asShown = tokenize(normalizeLine(raw))
  // `two(2) [[Rebreather]]s` reads as `two [[Rebreather]]s`; the step's text keeps the page's own.
  const tok = { t: asShown.t.replace(NUMBER_TWICE_RE, '$1'), links: asShown.links }
  const line: Line = { tok, ctx }
  const optional = OPTIONAL_RE.test(tok.t)
  const whole = splitZone(line, tok.t.replace(OPTIONAL_RE, '').replace(FILLER_RE, ''))
  const first = readBody(line, splitLead(line, scope(whole)))
  const { verb, f } = laterGive(line, whole, first) ?? first
  const text = display(asShown.t, asShown.links)
  const gate = factionGateIn(tok, ctx.names)
  const kind = settle(f, { gate, verb, text })
  const prereq = prereqIn(line)
  remember(line, f)
  return tidy({
    ...f,
    kind,
    text,
    zone: line.zoneLead ?? zoneIn(line, f),
    loc: locIn(firstSentence(text)),
    gate,
    prereq,
    optional: optional ? true : undefined,
    ledIn: line.ledIn ? true : undefined,
    headingLike: headingLike({ ...f, kind })
  })
}
