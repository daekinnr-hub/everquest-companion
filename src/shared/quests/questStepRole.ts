// shared/quests/questStepRole.ts — a page line with nothing to link: an ACTION (something the player does)
// or ADVICE (a caution, tip, condition or explanation). PURE.
//
// Owner, 2026-12-03 (The Torrid Corruptor's graph: a column of "Step" boxes on the final hand-in): "the
// app only needs to show ACTION items to users." An action line stays a step; an advice line is no step,
// its words become the quiet "i" note of a step beside it (`QuestStep.note`). A line can be both
// ("Right-click X he hands you back - make sure it has no text; if it does, your turn-in did not work"):
// the action part stays the step's words, the advice tail becomes its note. A line the rules cannot tell
// is an ACTION: never hide something the player must do.
//
// A step's own `role` (an AI reading's label, plan Q4) wins over these rules (`foldAdvice`).
//
// Story is no note (owner, 2026-12-04: "filter them out"): every note this fold makes goes through
// questStoryNote.ts first; a sentence that only tells the story ("She sends you to Nomsoe Jusagta" when the
// next step talks to her) is dropped, and its words stay in the step's page lines. An AI reading's own label
// wins on a line it labelled (READER.md tells story from advice since 2026-12-04): `role: 'story'` drops the
// whole line, `role: 'advice'` keeps the whole line as its note, unsifted.

import { stepNodeKind } from './questTemplate'
import { restates, storyCover, withoutStory } from './questStoryNote'
import type { StoryCover } from './questStoryNote'
import type { QuestStep } from './types'

export type QuestLineRole = 'action' | 'advice'

export interface QuestLineSplit {
  role: QuestLineRole
  /** an action: the words that stay the step's line (the whole line unless an advice tail was cut) */
  action?: string
  /** the advice: the whole line, or the tail cut from an action */
  advice?: string
  /** advice that looks ahead (a check before acting, a lead-in ending "..."): it goes on the next step */
  ahead?: boolean
  /** an AI reading said the line only tells the story (`role: 'story'`): no note, its words stay on the page lines */
  story?: boolean
  /** an AI reading said the line is advice (`role: 'advice'`): the reader told it from story, so its note is not sifted */
  stated?: boolean
}

type ClauseRole = 'act' | 'advice' | 'ahead'

/** Verbs a line starts with when it tells the player to do something. */
const VERBS = new Set(
  (
    'right-click rightclick click loot kill slay hunt camp farm say hail give hand turn go head travel run walk swim climb jump ' +
    'invis sneak hide wait find locate search look get obtain acquire buy purchase collect gather forage fish mine take bring ' +
    'return deliver talk speak tell ask escort follow protect guard defend open close combine craft make brew bake forge sew ' +
    'use cast summon scribe memorize spawn track read examine inspect pick put place drop destroy equip wear hold attack fight ' +
    'punch interrogate lubricate exchange trade sell have repeat complete finish do quest win enter exit leave dive cross port ' +
    'gate bind zone visit reach raise lower check listen call shout yell pull kite help assist start begin continue proceed ' +
    'target type hit stand sit kneel stay move fill empty cause perform receive show offer steal pickpocket lure swap keep save ' +
    'then also now'
  ).split(' ')
)

/** A word that opens a caution or tip ("Note: ...", "Beware ...", "SUPER DUPER IMPORTANT: ..."). */
const ADVICE_WORD = /^(?:(?:notes?|n\.?b\.?|tips?|hints?|(?:(?:super|duper|very)\s+)*important|fyi|reminder)\s*[:!.-]|(?:warning|caution|beware)\b)/i
/** A check before acting: it looks ahead to the next step. */
const CHECK = /^(?:make sure|be sure|ensure|remember|keep in mind|double[- ]check)\b/i
/** "Do not", "never", "be quick", "be a Rogue", "MUST BE THE LIVING VERSION", "Only to whoever turned in": a caution
 *  or a condition, not an act. */
const CAUTION = /^(?:do not|don'?t|never|avoid|careful|be\s|must be\b|only (?:to|for|if|when|works|drops|spawns)\b)/i
/** "Warmly Faction Needed": the page restating a standing (the step's gate says it), a condition, not an act. */
const REQUIRES = /^(?:\w+\s+)?faction\s+(?:is\s+)?(?:needed|required)\b/i
/** "the one with charges": a tail that only describes a thing named before it (read after the line's first clause only). */
const DESCRIBES_THING = /^(?:the|a|an)\s/i
/** Something the page itself says is no part of the quest. */
const NOT_NEEDED = /\bnot (?:required|needed|necessary)\b|\(narrative\b|\bflavou?r text\b/i
/** "Save this until the final turn in", "Bring a few friends", "Lots of running around": tips and summaries. */
const TIP = /^(?:(?:save|keep|hold on to|hang on to)\b.*\b(?:until|for later|later)\b|bring (?:some |a few |a |lots of )?(?:friends|group|help|backup)\b|(?:lots|a lot|plenty) of\b)/i
const HEDGE = /^(?:probably|possibly|perhaps|maybe|apparently|usually|generally|typically|sometimes|often|it seems)\b/i
/** A sentence whose subject is a pronoun, or "you" with a modal: it explains, it does not ask. */
const STATEMENT = /^(?:it|it's|its|this|that|these|those|they|he|she|there|which|who|whose|one can|you(?:'ll| will| can| may| might| could| should| would))\b/i
/** A first word that describes a thing ("roams in", "found behind", "used later"). */
const DESCRIBES = new Set(
  'is are was were has will can may might should could would does did roams spawns respawns despawns pops paths wanders drops sells appears sits stands lives found located seen sold dropped given made used needed required works costs'.split(' ')
)
const TIMER = /\b(?:respawns?|despawns?|spawn time|timer|repops?|pop time)\b/i
const SEE = /\bsee (?:above|below|the (?:list|map|table|page|notes?)\b|page\b|list\b|map\b|notes?\b)|^see\b.*\bfor\b/i
/** A finite verb of a statement ("does not work", "will spawn", "did not work"). */
const FINITE = /\b(?:is|are|was|were|will|won't|does|doesn't|did|didn't|can|cannot|can't|may|might|has|had)\b/i
const CONDITION = /^(?:if|unless|in case)\b/i
const WHEN = /^(?:when|whenever|once|after|upon|as soon as|while|before)\b/i
/** "hit me for 197": the page writer's own story. A lone capital I counts only before a lower-case word ("I got"), not "Bayle List I". */
const FIRST_PERSON = /\b(?:me|my|mine|we|us|our)\b|\bI (?=[a-z])/
/** A short label before the line's words: "Optional:", "START HERE:", "Frontier Mountains:", "128:". */
const LABEL = /^(?:\(\s*optional\s*\)\s*|[^:()"]{1,40}:\s+)/i

/** The line with its quoted words and its brackets blanked, so a said phrase or an aside is never read as the line's verb. */
function bare(s: string): string {
  return s
    .replace(/"[^"]*"/g, ' ')
    .replace(/(^|\s)'[^']*'(?=[\s.,!?;:)]|$)/g, '$1 ')
    .replace(/\([^()]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const firstWord = (s: string): string => (/^[a-z][a-z'-]*/i.exec(s)?.[0] ?? '').toLowerCase()

const startsWithVerb = (s: string): boolean => VERBS.has(firstWord(s))

/** Leading list marks and quote marks off ("** Note:", "'Interrogate'"). */
const unmarked = (s: string): string => s.replace(/^[\s*#\u2022\u2013\u2014-]+/, '').replace(/^['"`]+(?=\w)/, '')

/** A label off the front unless the label itself is advice ("Note:"). */
function unlabelled(s: string): string {
  if (ADVICE_WORD.test(s)) return s
  const m = LABEL.exec(s)
  // "Kill Xicotl: he drops it" keeps its verb: a label never starts with one
  return m && !startsWithVerb(m[0]) ? s.slice(m[0].length) : s
}

/** "If it does, your turn-in did not work": a condition is an act only when its main clause tells the player to do something. */
function conditionRole(b: string, cond: boolean): ClauseRole | undefined {
  const comma = b.indexOf(',')
  const main = comma < 0 ? '' : b.slice(comma + 1).trim()
  if (main !== '') {
    if (startsWithVerb(main)) return 'act'
    if (FIRST_PERSON.test(main) || FINITE.test(main) || STATEMENT.test(main)) return 'advice'
  }
  return cond ? 'advice' : undefined
}

/** What the clause's own words say before any reading of its verb: "Note:", "Make sure", "not required". */
function markedRole(c: string): ClauseRole | undefined {
  if (ADVICE_WORD.test(c) || NOT_NEEDED.test(c)) return 'advice'
  return CHECK.test(c) ? 'ahead' : undefined
}

/** A clause that names no act of its own: it explains, hedges, describes, points elsewhere. */
const explains = (b: string, c: string): boolean =>
  HEDGE.test(b) || STATEMENT.test(b) || DESCRIBES.has(firstWord(b)) || TIMER.test(b) || SEE.test(c) || FINITE.test(b)

/** One clause of a line: something to do, advice, or advice that looks ahead. Unsure is an act. */
function clauseRole(raw: string): ClauseRole {
  const c = unlabelled(unmarked(raw))
  const marked = markedRole(c)
  if (marked) return marked
  const b = bare(c)
  if (TIP.test(b) || CAUTION.test(b) || REQUIRES.test(b) || FIRST_PERSON.test(b)) return 'advice'
  if (startsWithVerb(b)) return 'act'
  const cond = CONDITION.test(b) || WHEN.test(b) ? conditionRole(b, CONDITION.test(b)) : undefined
  if (cond) return cond
  return explains(b, c) ? 'advice' : 'act'
}

/** A clause's role where it sits: past the first, one that only describes a thing ("the one with charges") is advice. */
function tailRole(raw: string, at: number): ClauseRole {
  const role = clauseRole(raw)
  if (role !== 'act' || at === 0) return role
  const b = bare(unlabelled(unmarked(raw)))
  return DESCRIBES_THING.test(b) && !startsWithVerb(b.replace(DESCRIBES_THING, '')) ? 'advice' : 'act'
}

interface Clause {
  start: number
  text: string
}

/**
 * The line cut where a clause ends: a sentence end, a spaced dash, a semicolon, a "**" mark. Never
 * inside brackets or double quotes (a said phrase holds full stops).
 */
/** The separator starting at the head of `rest`, if one does. */
const SEPARATORS = [/^[.!?]+\s+(?=[^a-z])/, /^\s+(?:-{1,2}|\u2013|\u2014)\s+/, /^-\s+(?=[A-Z])/, /^;\s*/, /^\s*\*\*\s*/]
const separatorAt = (rest: string): string | undefined => SEPARATORS.map((re) => re.exec(rest)?.[0]).find((m) => m !== undefined)

/** Bracket depth and quote state after one character. */
function nesting(ch: string, at: { depth: number; quoted: boolean }, quotes: boolean): void {
  if (ch === '"' && quotes) at.quoted = !at.quoted
  else if (ch === '(' || ch === '[') at.depth++
  else if ((ch === ')' || ch === ']') && at.depth > 0) at.depth--
}

function clauses(line: string): Clause[] {
  const cuts: number[] = []
  const at = { depth: 0, quoted: false }
  const quotes = (line.match(/"/g) ?? []).length % 2 === 0
  for (let i = 0; i < line.length; i++) {
    nesting(line[i], at, quotes)
    if (at.quoted || at.depth > 0 || i === 0) continue
    const sep = separatorAt(line.slice(i))
    if (sep === undefined) continue
    cuts.push(i + sep.length)
    i += sep.length - 1
  }
  const starts = [0, ...cuts]
  return starts
    .map((start, n) => ({ start, text: line.slice(start, n + 1 < starts.length ? starts[n + 1] : line.length) }))
    .filter((c) => /[a-z0-9]/i.test(c.text))
}

/** A line's action words with the separators after them off. */
const actionWords = (s: string): string => s.replace(/[\s\u2013\u2014;,:*-]+$/, '').trim()

/** Advice words as a note: list marks and a "Note:" label off, the first letter a capital. */
function adviceWords(s: string): string {
  const t = s
    .replace(/^[\s\u2013\u2014;,:*-]+/, '')
    .replace(/^(?:notes?|n\.?b\.?|tips?|hints?)\s*:\s*/i, '')
    // "he will eventually despawn ." / "(probably due to faction) !": no space before a stop
    .replace(/\s+([.!?,;])(?=\s|$)/g, '$1')
    .trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** The role of one page line, and where an action line's advice tail starts. */
export function questLineRole(text: string): QuestLineSplit {
  const line = text.trim()
  // "Quest for the Soulfire first, ending with...": a lead-in to the next line
  if (/[^.]\.\.\.$/.test(line)) return { role: 'advice', advice: adviceWords(line), ahead: true }
  const parts = clauses(line)
  const roles = parts.map((c, i) => tailRole(c.text, i))
  let tail = roles.length
  while (tail > 0 && roles[tail - 1] !== 'act') tail--
  if (tail === 0) return { role: 'advice', advice: adviceWords(line), ahead: roles[0] === 'ahead' }
  if (tail === roles.length) return { role: 'action', action: line }
  const cut = parts[tail].start
  const action = actionWords(line.slice(0, cut))
  const advice = adviceWords(line.slice(cut))
  return action === '' || advice === '' ? { role: 'action', action: line } : { role: 'action', action, advice }
}

/** The role a step's line takes: its own stated `role` first (an AI reading), else the rules above. */
export function questStepLineRole(s: Pick<QuestStep, 'text' | 'role'>): QuestLineSplit {
  if (s.role === 'story') return { role: 'advice', advice: adviceWords(s.text), story: true }
  const ruled = questLineRole(s.text)
  if (s.role === 'advice') return { role: 'advice', advice: adviceWords(s.text), ahead: ruled.role === 'advice' ? ruled.ahead : false, stated: true }
  if (s.role === 'action' && ruled.role === 'advice') return { role: 'action', action: s.text }
  return ruled
}

/** A step with nothing to link: it would draw a plain "Step" node. */
export const isUnlinkedStep = (s: QuestStep): boolean => stepNodeKind(s) === 'other'

/** "Right-click the Burning Soul of the Pious to get the text.": the act of a line that reads an item, and the item. */
const READ_ACT = /^(?:right[- ]?click|click on|click|read|examine|inspect)\s+(?:the\s+|your\s+)?(.+?)(?=\s+(?:to\s+(?:get|see|read|receive)\b|(?:he|she|they)\s+(?:hands?|gives?)\s+you\s+back\b)|\s+-\s|[.;!]|$)/i
/** The line is about the item's words: "to get the text", "make sure it does not have any text", "read". */
const READ_WORDS = /\b(?:text|message|read)\b/i

/** The item a line reads ("Right-click the Burning Soul of the Pious to get the text" -> "Burning Soul of the Pious";
 *  "... he hands you back - make sure it does not have any text" -> the same), or undefined: the line is not a read. */
export function questReadItem(text: string): string | undefined {
  const line = unmarked(text.trim())
  if (!READ_WORDS.test(line)) return undefined
  const item = READ_ACT.exec(line)?.[1]?.trim()
  return item === undefined || item === '' ? undefined : item
}

/** The item a graph node reads: a plain step whose line is a read (a required one: the others fold to advice and draw
 *  no node). The log ticks it once the item's text is seen (questState.ts `readVerdict`, the engine's `questReads`). */
export function questNodeReads(n: { kind: string; text?: string }): string | undefined {
  return n.kind === 'other' && n.text !== undefined ? questReadItem(n.text) : undefined
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** "must", "required", "in order to progress": the line itself says the read is needed. */
const READ_NEEDED = /\b(?:must|required|needed|in order to)\b/i

/** The page makes reading `item` required: the line says so, or a later step hands over "the clicked <item>" (The
 *  Torrid Corruptor: "Give Lord Grimrot Dark Reaver and the clicked Burning Soul of the Pious"; its walkthrough: "you
 *  must right-click the soul in order to progress the quest"). Clicking it changes the item the next NPC takes. */
export function questReadRequired(s: Pick<QuestStep, 'text' | 'order'>, item: string, steps: readonly Pick<QuestStep, 'text' | 'order' | 'gives'>[]): boolean {
  if (READ_NEEDED.test(s.text)) return true
  const clicked = new RegExp(`\\b(?:right[- ]?)?clicked\\s+(?:the\\s+)?${escaped(item)}`, 'i')
  return steps.some((t) => t.order > s.order && (t.gives ?? []).some((g) => g.item.toLowerCase() === item.toLowerCase()) && clicked.test(t.text))
}

/**
 * A line that only reads an item is no step of its own (owner, 2026-12-05, on the Quests overlay: "is it obvious what
 * i need to do next from this?" — three "Right-click X" rows among the real acts): it is ADVICE, its words the note of
 * the step before it in its part (the one that got the item, or the hand-in that handed it back). Unless the page
 * makes the read required (`questReadRequired`): then it stays a step, an act the player must not skip. An AI
 * reading's own `role` wins, as everywhere in this file. undefined: not a read line, or a required one.
 */
export function questReadFold(s: Pick<QuestStep, 'text' | 'order' | 'role'>, steps: readonly Pick<QuestStep, 'text' | 'order' | 'gives'>[]): QuestLineSplit | undefined {
  if (s.role !== undefined) return undefined
  const item = questReadItem(s.text)
  if (item === undefined || questReadRequired(s, item, steps)) return undefined
  return { role: 'advice', advice: adviceWords(s.text), ahead: false, stated: true }
}

/** A step a note can ride on: it draws its own node, and not a faction gate (gates are shared across quests). */
function carriesNote(s: QuestStep): boolean {
  const kind = stepNodeKind(s)
  return kind !== null && kind !== 'gate'
}

/** A sentence's words for a containment test: lower case, no end punctuation. */
const sentenceKey = (s: string): string => s.toLowerCase().replace(/[.!?…:;,\s]+$/u, '').trim()

/** `text` less each sentence `other` already holds whole (a sentence of 3 words or more). */
function withoutSentencesIn(text: string, other: string): string {
  if (text === '' || other === '') return text
  const held = other.toLowerCase()
  const sentences = text.split(/(?<=[.!?…])\s+/u)
  const kept = sentences.filter((s) => {
    const k = sentenceKey(s)
    return k.split(/\s+/u).length < 3 || !held.includes(k)
  })
  return kept.length === sentences.length ? text : kept.join(' ').trim()
}

/** Two notes as one: a sentence end between them, and a fact one already says (its words, or `restates`) not said twice. */
export function joinNotes(a: string | undefined, b: string): string {
  const second = b.trim()
  // a sentence the other note already holds whole is not said twice (2026-12-10: the Enchanter Epic's "It is
  // strongly recommended not to kill this" beside the page's "It is strongly recommended not to kill this, see
  // page for details" made a 252-character note, over NOTE_MAX)
  const first = withoutSentencesIn((a ?? '').trim(), second)
  if (first === '') return second
  if (second === '' || first.includes(second)) return first
  if (second.includes(first)) return second
  // one fact said once in other words: the note that says more stays (a reader's note beside the page's own tail)
  if (restates(first, second)) return first
  if (restates(second, first)) return second
  return first + (/[.!?…:;]$/.test(first) ? ' ' : '. ') + second
}

/** A step's own words for the player: its quiet note and its danger (`QuestStep.note`, `warn`). */
export type QuestWordMarks = Pick<QuestStep, 'note' | 'warn'>

/** `b`'s note and danger said after `a`'s, each fact once (`joinNotes`); a field neither states stays unset. */
export function joinWordMarks(a: QuestWordMarks, b: QuestWordMarks): QuestWordMarks {
  const note = joinNotes(a.note, b.note ?? '')
  const warn = joinNotes(a.warn, b.warn ?? '')
  return { ...(note === '' ? {} : { note }), ...(warn === '' ? {} : { warn }) }
}

/** Whether a step states a note or a danger of its own. */
export const hasWordMarks = (s: QuestWordMarks): boolean => (s.note ?? '') !== '' || (s.warn ?? '') !== ''

interface Held {
  at: number
  part: string | undefined
  /** the note's words, story off ('' when the line only told the story) */
  words: string
  /** the page's words the note leaves out, kept on the home step's page lines */
  dropped?: string
  ahead: boolean
  /** the line's own note and danger (`QuestStep.note`, `warn`): said on the home step after its words */
  marks: QuestWordMarks
}

const lastOf = <T,>(xs: readonly T[]): T | undefined => xs[xs.length - 1]
const anyAfter = (kept: readonly QuestStep[], order: number): QuestStep | undefined => kept.find((s) => carriesNote(s) && s.order > order)

/** The kept step an advice line's words go on: the step it follows in its part (the next one when it looks ahead or none precedes). */
function noteHome(kept: readonly QuestStep[], h: Held, all: readonly QuestStep[]): QuestStep | undefined {
  const order = all[h.at].order
  const inPart = kept.filter((s) => s.part === h.part && carriesNote(s))
  const before = inPart.filter((s) => s.order < order)
  const after = inPart.filter((s) => s.order > order)
  const prev = lastOf(before)
  const next = after[0] as QuestStep | undefined
  return (h.ahead ? (next ?? prev) : (prev ?? next)) ?? anyAfter(kept, order) ?? lastOf(kept.filter(carriesNote))
}

export interface FoldedAdvice {
  steps: QuestStep[]
  /** step id -> the folded page lines (questProse.ts) it carries, an advice line's moved onto its note's step */
  notes: Map<string, string[]>
}

/** "Warmly Faction Needed with Deepwater Knights (Highly recommend ...)": a standing the step's gate already
 *  says, off the front of its note; what is left (the tip in the brackets) stays. '' when only the echo was there. */
const GATE_ECHO = /^(?:\w+\s+)?faction\s+(?:is\s+)?(?:needed|required)(?:\s+(?:with|from|for|by)\s+[^(.;!]+?)?(?=\s*(?:[(.;!]|$))[\s.;!]*/i

export function withoutGateEcho(advice: string, s: Pick<QuestStep, 'gate'>): string {
  if (s.gate === undefined) return advice
  const left = advice.replace(GATE_ECHO, '').trim()
  if (left === advice.trim()) return advice
  const inner = left.startsWith('(') ? left.slice(1).replace(/\)\s*[.!]?$/, '').trim() : left
  return inner === '' ? '' : inner.charAt(0).toUpperCase() + inner.slice(1)
}

/** A step that draws its own node keeps its words whole (they name what it links); the advice tail of its
 *  line ("- be quick, he will eventually despawn") is also said as its note (owner, 2026-12-04: "we should
 *  show information to the person so that they can make educated decisions"). */
function withOwnTail(s: QuestStep, cover: () => StoryCover): QuestStep {
  if (!carriesNote(s)) return s
  const r = questStepLineRole(s)
  if (r.role !== 'action' || r.advice === undefined) return s
  // the story off ("He gives you a Sealed Note": the Reward says it; "she sends you to X" when the next step does)
  const advice = withoutStory(withoutGateEcho(r.advice, s), cover()).kept
  return advice === '' ? s : { ...s, note: joinNotes(s.note, advice) }
}

/** The advice a folded page line carries (questProse.ts: a "Note:" line, a travel line): a "Note:" line
 *  whole, else what `questLineRole` reads as advice ("Find Lord Grimrot in Southern Karana - MUST BE THE
 *  LIVING VERSION!" says "MUST BE THE LIVING VERSION!"). */
export function proseAdvice(line: string): string | undefined {
  if (ADVICE_WORD.test(unmarked(line).trim())) return adviceWords(unmarked(line))
  const r = questLineRole(line)
  return r.advice === undefined || r.advice === '' ? undefined : r.advice
}

/** The step a folded line's advice is said on: its own step when that draws a node, else the next one of
 *  its part that does (a gate is shared across quests), else the one before it, else any. */
function proseHome(steps: readonly QuestStep[], at: number): number {
  if (carriesNote(steps[at])) return at
  const part = steps[at].part
  const ok = (i: number): boolean => carriesNote(steps[i])
  const idx = steps.map((_, i) => i)
  return (
    idx.find((i) => i > at && steps[i].part === part && ok(i)) ??
    [...idx].reverse().find((i) => i < at && steps[i].part === part && ok(i)) ??
    idx.find((i) => i > at && ok(i)) ??
    [...idx].reverse().find(ok) ??
    -1
  )
}

/** The folded page lines' advice onto the note of the step they came before (they precede its own words); the
 *  story off (the line stays in the page lines). */
function withProseAdvice(steps: QuestStep[], notes: ReadonlyMap<string, string[]>): QuestStep[] {
  const out = [...steps]
  for (const [id, lines] of notes) {
    const at = out.findIndex((s) => s.id === id)
    if (at < 0) continue
    const cover = storyCover(out, at, notes, at)
    const words = lines.flatMap((l) => {
      const advice = proseAdvice(l)
      const kept = advice === undefined ? '' : withoutStory(advice, cover).kept
      return kept === '' ? [] : [kept]
    })
    if (words.length === 0) continue
    const home = proseHome(out, at)
    if (home < 0) continue
    const s = out[home]
    out[home] = { ...s, note: joinNotes(words.reduce<string>((a, w) => joinNotes(a, w), ''), s.note ?? '') }
  }
  return out
}

/**
 * Advice lines out of the steps, their words onto a step's `note`; an action line's advice tail cut off
 * onto its own note. A step with nothing to link (`isUnlinkedStep`) is read whole: an advice line leaves
 * the steps, an action line keeps only its act as its words. A step that links something keeps its words,
 * and the advice tail of its line is said as its note too (`withOwnTail`). The folded page lines
 * (questProse.ts's `notes`: "Note:" lines, travel lines) say their advice on the step they came before
 * (`withProseAdvice`). Each piece of advice is said on ONE step. Ids never change, so a tick on a kept step
 * still finds it. An advice line with no step to ride on stays a step: nothing the page says is lost.
 * `notes` of an advice line move with its words.
 */
/** An advice line's note with its story off: the kept words, and the page's words the note leaves out. A line
 *  an AI reading labelled is not sifted: `story` drops it whole, `advice` keeps it whole. */
function heldWords(s: QuestStep, r: QuestLineSplit, cover: () => StoryCover): Pick<Held, 'words' | 'dropped'> {
  const advice = r.advice ?? s.text
  if (r.stated === true) return { words: advice }
  const split = r.story === true ? { kept: '', dropped: [advice] } : withoutStory(advice, cover())
  if (split.dropped.length === 0) return { words: advice }
  return { words: split.kept, dropped: split.kept === '' ? s.text : split.dropped.join(' ') }
}

const addLines = (m: Map<string, string[]>, id: string, lines: readonly string[]): void => {
  if (lines.length) m.set(id, [...(m.get(id) ?? []), ...lines])
}

export function foldAdvice(steps: readonly QuestStep[], notes: ReadonlyMap<string, string[]> = new Map()): FoldedAdvice {
  const held: Held[] = []
  const kept: QuestStep[] = []
  const outNotes = new Map(notes)
  steps.forEach((s, at) => {
    // what the steps after the line say, read only when the line has advice to sift
    const cover = (): StoryCover => storyCover(steps, at, notes)
    if (!isUnlinkedStep(s)) {
      kept.push(withOwnTail(s, cover))
      return
    }
    // a line that only reads an item is advice unless the page makes the read required (questReadFold)
    const r = questReadFold(s, steps) ?? questStepLineRole(s)
    if (r.role === 'advice') held.push({ at, part: s.part, ...heldWords(s, r, cover), ahead: r.ahead === true, marks: { note: s.note, warn: s.warn } })
    else if (r.advice !== undefined && r.action !== undefined) {
      // the act is the step's words; a story tail leaves the note and stays on its page lines
      const split = withoutStory(r.advice, cover())
      addLines(outNotes, s.id, split.dropped)
      kept.push(split.kept === '' ? { ...s, text: r.action } : { ...s, text: r.action, note: joinNotes(s.note, split.kept) })
    } else kept.push(s)
  })
  const out = new Map<QuestStep, QuestStep>(kept.map((s) => [s, s]))
  for (const h of held) {
    const s = steps[h.at]
    const home = noteHome(kept, h, steps)
    if (!home) {
      out.set(s, s)
      continue
    }
    const now = out.get(home) ?? home
    // the line's words, then its own note and danger (2026-12-15: Beguile Plants' "Sarnak Fort is a heavily camped
    // location" went with its advice line, on no node)
    if (h.words !== '' || hasWordMarks(h.marks)) out.set(home, { ...now, ...joinWordMarks(joinWordMarks(now, { note: h.words }), h.marks) })
    const lines = outNotes.get(s.id)
    if (lines) {
      addLines(outNotes, home.id, lines)
      outNotes.delete(s.id)
    }
    if (h.dropped !== undefined) addLines(outNotes, home.id, [h.dropped])
  }
  const sorted = [...out.keys()].sort((a, b) => a.order - b.order).map((s) => out.get(s) ?? s)
  return { steps: withGateMarks(withProseAdvice(sorted, outNotes)), notes: outNotes }
}

/** A faction gate step's own note and danger onto the step a note rides on after it (`proseHome`): its node is the
 *  shared gate, which says neither (2026-12-15: Shadow Knight Epic's "DO NOT HAND IN ITEMS W/O indifferent status or
 *  better" was on no node). Said on that ONE step, so the gate step keeps neither. */
function withGateMarks(steps: QuestStep[]): QuestStep[] {
  const out = [...steps]
  out.forEach((s, at) => {
    if (stepNodeKind(s) !== 'gate' || !hasWordMarks(s)) return
    const home = proseHome(out, at)
    if (home < 0) return
    const { note: _note, warn: _warn, ...gate } = s
    out[at] = gate
    out[home] = { ...out[home], ...joinWordMarks(s, out[home]) }
  })
  return out
}
